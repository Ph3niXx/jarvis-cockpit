"""backup_supabase est le garde-fou d'intégrité de la sauvegarde.

Une sauvegarde partielle qui se croit complète est pire que pas de sauvegarde :
on ne découvre le trou qu'au moment de restaurer. Quatre invariants la protègent.

1. La pagination doit trier. Sans ORDER BY, PostgREST ne garantit pas la stabilité
   des pages entre deux requêtes : un offset peut alors sauter ou dupliquer des
   lignes, silencieusement. Chaque table du périmètre doit donc déclarer sa clef.
2. Une erreur HTTP doit remonter. Si fetch_table avalait un 500 au milieu de la
   pagination, il renverrait les pages déjà lues comme si c'était le total —
   exactement le défaut relevé sur weekly_analysis (run vert, zéro écriture).
3. Le périmètre doit couvrir tout ce que la donnée a d'irremplaçable. On ne
   verrouille pas la liste ligne à ligne (elle bougera), mais la RÈGLE qui la
   produit : toute table que le catalogue d'architecture donne pour saisie par
   l'utilisateur doit être dans TABLES. Sans ce test, une table saisie ajoutée
   demain resterait hors sauvegarde sans que rien ne le signale — c'est
   exactement comme ça qu'usage_events avait été oubliée.
4. Une table vide ne doit pas faire échouer le run. Un périmètre qui grandit
   finit par inclure une table légitimement vide (personne n'a encore rien
   saisi) ; si elle faisait rougir la sauvegarde, la réaction serait de la
   retirer du périmètre — donc d'arrêter de sauvegarder pour faire taire
   l'alerte. Seule la sauvegarde entièrement blanche est un échec.

Trois de plus le 2026-11-24, après la découverte que les archives, en clair,
se téléchargeaient depuis le dépôt public :

5. Les clés d'API et les jetons ne sortent jamais, ni du profil ni de son
   historique (qui recopie les valeurs avant et après chaque modification).
6. Rien ne part en clair : le workflow vérifie la phrase de passe avant toute
   lecture, chiffre avant l'envoi, ne publie que le fichier chiffré, 14 jours.
   Et la procédure de déchiffrement écrite en tête du workflow déchiffre
   vraiment ce que le workflow chiffre (aller-retour openssl réel).
7. Toute table orpheline (plus de producteur) est sauvegardée ou exclue pour
   une raison écrite : c'est là que dort ce que plus rien ne refabrique.

Run: python tests/test_backup_supabase.py
"""
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path
from urllib.parse import unquote

# pyyaml est installé par .github/workflows/tests.yml ; l'invariant de périmètre
# se lit dans le catalogue d'architecture, pas dans une liste recopiée ici.
import yaml

# La console Windows est en cp1252 : sans ça, le premier caractère hors Latin-1
# fait planter le test au print, alors que tous ses checks sont passés.
if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "pipelines"))

import backup_supabase  # noqa: E402
from backup_supabase import TABLES, fetch_table  # noqa: E402

failures = 0


def check(name, got, expected):
    global failures
    if got != expected:
        print(f"  FAIL {name}\n       attendu: {expected!r}\n       obtenu : {got!r}")
        failures += 1
    else:
        print(f"  ok   {name}")


class FakeResponse:
    def __init__(self, payload, status=200):
        self._payload = payload
        self.status = status

    def raise_for_status(self):
        if self.status >= 400:
            raise RuntimeError(f"HTTP {self.status}")

    def json(self):
        return self._payload


class FakeGet:
    """Sert des pages depuis une liste de lignes, et enregistre les URLs vues."""

    def __init__(self, rows, fail_on_call=None):
        self.rows = rows
        self.fail_on_call = fail_on_call
        self.urls = []

    def __call__(self, url, headers=None, timeout=None):
        self.urls.append(url)
        if self.fail_on_call is not None and len(self.urls) == self.fail_on_call:
            return FakeResponse(None, status=500)
        offset = int(url.split("offset=")[1].split("&")[0])
        limit = int(url.split("limit=")[1].split("&")[0])
        return FakeResponse(self.rows[offset:offset + limit])


def with_page_size(size, fn):
    original = backup_supabase.PAGE_SIZE
    backup_supabase.PAGE_SIZE = size
    try:
        return fn()
    finally:
        backup_supabase.PAGE_SIZE = original


print("-- périmètre de sauvegarde")

check(
    "toutes les tables déclarent une colonne de tri",
    sorted(t for t, col in TABLES.items() if not col),
    [],
)
check("jobs est dans le périmètre", "jobs" in TABLES, True)
# music_scrobbles a quitté cette liste le 2026-11-24 : Last.fm n'a plus de
# pipeline (ADR-60), donc plus rien ne refabrique ses écoutes. Elle est
# désormais sauvegardée, avec les autres orphelines (cf. plus bas).
check(
    "les corpus refabricables sont exclus",
    sorted(t for t in ("articles", "news_articles", "memories_vectors") if t in TABLES),
    [],
)
check("la chaîne Once Upon a Nerd est dans le périmètre",
      sorted(t for t in ("creator_episodes", "creator_posts", "creator_post_readings",
                         "creator_public_readings", "creator_audience") if t not in TABLES),
      [])
check("les sources fermées et le temps de jeu du jour y sont",
      sorted(t for t in ("strava_activities", "gaming_stats_daily", "music_scrobbles",
                         "tft_matches", "learning_recommendations", "weekly_challenges")
             if t not in TABLES),
      [])
check("aucune table n'est à la fois sauvegardée et exclue",
      sorted(set(TABLES) & set(backup_supabase.EXCLUDED)), [])
check("chaque exclusion porte sa raison",
      sorted(t for t, why in backup_supabase.EXCLUDED.items() if len(str(why)) < 12), [])

# Le critère est « refabricable À L'IDENTIQUE ». Ces quatre-là sont datées :
# daily_briefs et signal_tracking sortent bien d'un pipeline, mais depuis des
# flux RSS dont les items disparaissent — le relancer aujourd'hui n'écrirait que
# le brief d'aujourd'hui, pas ceux d'avril.
check(
    "les tables datées sont dans le périmètre",
    sorted(
        t
        for t in ("usage_events", "daily_briefs", "signal_tracking", "jarvis_conversations")
        if t not in TABLES
    ),
    [],
)

print("-- invariant : tout ce qui est saisi est sauvegardé")

# Le catalogue attribue à chaque table un owner_pipeline. Trois valeurs
# désignent une donnée que personne ne sait re-produire : `front` (écrite depuis
# le cockpit), `manual` (posée à la main en base) et `db_trigger` (dérivée d'une
# saisie, ici l'historique du profil). Toutes doivent être dans TABLES.
#
# Le second volet du critère — « daté » — n'est PAS vérifiable ici : le
# catalogue ne porte aucun champ disant si une table est horodatée, et le
# deviner depuis owner_pipeline reviendrait à réécrire le jugement à la main.
# Ces tables-là restent donc verrouillées nommément par le check ci-dessus.
SAISIE_UTILISATEUR = ("front", "manual", "db_trigger")

catalogue = yaml.safe_load(
    (Path(__file__).resolve().parents[1] / "docs/architecture/dependencies.yaml").read_text(
        encoding="utf-8"
    )
)
saisies = [
    t["name"]
    for t in catalogue["tables"]
    if t.get("owner_pipeline") in SAISIE_UTILISATEUR
]

check("le catalogue déclare bien des tables saisies", len(saisies) > 5, True)
check(
    "aucune table saisie n'est hors sauvegarde",
    sorted(set(saisies) - set(TABLES)),
    [],
)

print("-- invariant : ce que plus rien ne refabrique est sauvegardé")

# Une table orpheline n'a plus de producteur : c'est le cas extrême du critère
# « refabricable à l'identique ». Elle est soit dans TABLES, soit exclue pour
# une raison écrite ; jamais oubliée.
orphelines = sorted(t["name"] for t in catalogue["tables"] if t.get("status") == "orphan")
check("le catalogue déclare bien des orphelines", len(orphelines) > 10, True)
check("aucune orpheline n'est oubliée",
      sorted(t for t in orphelines if t not in TABLES and t not in backup_supabase.EXCLUDED), [])

check("aucune table du catalogue n'est oubliée (market_skill_gap est une vue)",
      sorted(t["name"] for t in catalogue["tables"] if t["name"] not in TABLES
             and t["name"] not in backup_supabase.EXCLUDED and t["name"] != "market_skill_gap"), [])

# Les routines distantes et les pipelines en pause ne rattrapent pas leur passé.
pipelines_cat = yaml.safe_load(
    (Path(__file__).resolve().parents[1] / "docs/architecture/pipelines.yaml").read_text(
        encoding="utf-8"))
en_pause = {p["id"] for p in pipelines_cat["pipelines"] if p.get("status") == "paused"}
tables_en_pause = sorted({t["name"] for t in catalogue["tables"]
                          if t.get("owner_pipeline") in en_pause})
check("un pipeline en pause a bien des tables", len(tables_en_pause) > 0, True)
check("les tables d'un pipeline en pause sont sauvegardées",
      sorted(t for t in tables_en_pause if t not in TABLES), [])
check("les tables des routines distantes sont sauvegardées",
      sorted(t["name"] for t in catalogue["tables"]
             if t.get("owner_pipeline") == "cowork_external" and t["name"] not in TABLES), [])
noms_catalogue = {t["name"] for t in catalogue["tables"]}
check("chaque table sauvegardée existe au catalogue (pas de faute de frappe)",
      sorted(t for t in TABLES if t not in noms_catalogue), [])

print("-- clés d'API et jetons")

check("les noms de secrets sont reconnus",
      [backup_supabase.is_secret_key(k) for k in
       ("lastfm_api_key", "tmdb_api_key", "strava_refresh_token", "client_secret", "API-KEY")],
      [True] * 5)
check("les champs ordinaires passent",
      [backup_supabase.is_secret_key(k) for k in
       ("identity", "lastfm_username", "job_pref_rules", "atlas_url", None)],
      [False] * 5)
profil = [{"key": "identity", "value": "x"}, {"key": "lastfm_api_key", "value": "s3cr3t"},
          {"key": "tmdb_api_key", "value": "s3cr3t"}]
kept, removed = backup_supabase.redact_rows("user_profile", profil)
check("profil : les clés sortent, le reste reste",
      ([r["key"] for r in kept], removed), (["identity"], ["lastfm_api_key", "tmdb_api_key"]))
historique = [{"field_key": "tmdb_api_key", "value_before": "a", "value_after": "b"},
              {"field_key": "ambitions", "value_before": "a", "value_after": "b"}]
kept, removed = backup_supabase.redact_rows("user_profile_history", historique)
check("historique du profil : filtré sur field_key",
      ([r["field_key"] for r in kept], removed), (["ambitions"], ["tmdb_api_key"]))
check("les autres tables ne sont pas touchées",
      backup_supabase.redact_rows("jobs", [{"key": "api_key"}]), ([{"key": "api_key"}], []))

print("-- tri : clefs composées")

check("clef simple", backup_supabase.order_clause("id"), "id.asc")
check("clef composée", backup_supabase.order_clause("post_id,read_at"), "post_id.asc,read_at.asc")
check("chaque clef de TABLES produit un tri",
      sorted(t for t, col in TABLES.items() if not backup_supabase.order_clause(col)), [])

print("-- pagination")

rows = [{"id": i} for i in range(1, 8)]  # 7 lignes, pages de 3 → 3 requêtes
getter = FakeGet(rows)
backup_supabase.requests.get = getter
got = with_page_size(3, lambda: fetch_table("https://x.test", {}, "jobs", "id"))

check("toutes les lignes sont récupérées", got, rows)
check("le nombre de pages est correct", len(getter.urls), 3)
check("chaque page est triée par la clef", all("order=id.asc" in unquote(u) for u in getter.urls), True)
check("les offsets se suivent", [int(u.split("offset=")[1]) for u in getter.urls], [0, 3, 6])

print("-- page pleine en dernière position")

# 6 lignes en pages de 3 : la 2e page est pleine, il faut une 3e requête pour
# constater la fin. Ne pas la faire reviendrait à s'arrêter au hasard.
getter = FakeGet([{"id": i} for i in range(1, 7)])
backup_supabase.requests.get = getter
got = with_page_size(3, lambda: fetch_table("https://x.test", {}, "jobs", "id"))
check("6 lignes en pages de 3 → 3 requêtes", len(getter.urls), 3)
check("aucune ligne dupliquée", len(got), 6)

print("-- échec HTTP")

getter = FakeGet([{"id": i} for i in range(1, 8)], fail_on_call=2)
backup_supabase.requests.get = getter
raised = False
try:
    with_page_size(3, lambda: fetch_table("https://x.test", {}, "jobs", "id"))
except RuntimeError:
    raised = True
check("un 500 en cours de pagination remonte", raised, True)

print("-- table vide")

getter = FakeGet([])
backup_supabase.requests.get = getter
got = with_page_size(3, lambda: fetch_table("https://x.test", {}, "usage_events", "id"))
check("une table vide rend une liste vide", got, [])
check("une table vide ne coûte qu'une requête", len(getter.urls), 1)


class FakeGetByTable:
    """Sert un jeu de lignes par table ; une table absente du dict rend un 404."""

    def __init__(self, par_table):
        self.par_table = par_table

    def __call__(self, url, headers=None, timeout=None):
        table = url.split("/rest/v1/")[1].split("?")[0]
        if table not in self.par_table:
            return FakeResponse(None, status=404)
        offset = int(url.split("offset=")[1].split("&")[0])
        limit = int(url.split("limit=")[1].split("&")[0])
        return FakeResponse(self.par_table[table][offset:offset + limit])


def run_main(par_table, tables):
    """Joue main() en dry-run sur un périmètre bidon ; rend le code de sortie."""
    original_tables = backup_supabase.TABLES
    original_argv = sys.argv
    backup_supabase.TABLES = tables
    backup_supabase.requests.get = FakeGetByTable(par_table)
    sys.argv = ["backup_supabase.py", "--dry-run"]
    os.environ["SUPABASE_URL"] = "https://x.test"
    os.environ["SUPABASE_SERVICE_KEY"] = "clef-de-test"
    try:
        backup_supabase.main()
        return 0
    except SystemExit as exc:
        return exc.code
    finally:
        backup_supabase.TABLES = original_tables
        sys.argv = original_argv


print("-- une table vide ne fait pas échouer la sauvegarde")

# Le périmètre grandit : il finira par contenir une table que l'utilisateur n'a
# pas encore alimentée. Si zéro ligne faisait rougir le run, la façon la plus
# simple de rétablir le vert serait de la sortir du périmètre — donc d'arrêter
# de la sauvegarder.
check(
    "une table vide parmi des tables pleines → succès",
    run_main(
        {"jobs": [{"id": 1}, {"id": 2}], "jarvis_conversations": []},
        {"jobs": "id", "jarvis_conversations": "id"},
    ),
    0,
)

print("-- sauvegarde blanche et table absente")

check(
    "toutes les tables vides → échec",
    run_main({"jobs": [], "jarvis_conversations": []}, {"jobs": "id", "jarvis_conversations": "id"}),
    1,
)

# Un DROP ou un renommage doit être bruyant : sans ça la sauvegarde rétrécit
# sans que personne ne s'en aperçoive avant d'avoir à restaurer.
check(
    "une table absente (404) → échec",
    run_main({"jobs": [{"id": 1}]}, {"jobs": "id", "table_disparue": "id"}),
    1,
)

print("-- écriture réelle : secrets retirés, manifeste, et jamais dans le dépôt")


def run_main_out(par_table, tables, out):
    """Comme run_main, mais écrit vraiment dans `out`."""
    original_tables = backup_supabase.TABLES
    original_argv = sys.argv
    backup_supabase.TABLES = tables
    backup_supabase.requests.get = FakeGetByTable(par_table)
    sys.argv = ["backup_supabase.py", "--out", str(out)]
    os.environ["SUPABASE_URL"] = "https://x.test"
    os.environ["SUPABASE_SERVICE_KEY"] = "clef-de-test"
    try:
        backup_supabase.main()
        return 0
    except SystemExit as exc:
        return exc.code
    finally:
        backup_supabase.TABLES = original_tables
        sys.argv = original_argv


with tempfile.TemporaryDirectory() as tmp:
    out = Path(tmp) / "bk"
    code = run_main_out(
        {"user_profile": [{"key": "identity", "value": "x"},
                          {"key": "lastfm_api_key", "value": "VALEUR-SECRETE"}],
         "jobs": [{"id": 1}]},
        {"user_profile": "key", "jobs": "id"}, out)
    check("le run réussit", code, 0)
    written = (out / "user_profile.json").read_text(encoding="utf-8")
    check("aucune valeur secrète n'est écrite", "VALEUR-SECRETE" in written, False)
    check("le champ ordinaire est écrit", "identity" in written, True)
    manifest = json.loads((out / "manifest.json").read_text(encoding="utf-8"))
    check("le manifeste nomme la clé retirée (jamais sa valeur)",
          (manifest["redacted_keys"], "VALEUR-SECRETE" in json.dumps(manifest)),
          ({"user_profile": ["lastfm_api_key"]}, False))
    check("le manifeste compte les lignes gardées", manifest["tables"], {"user_profile": 1, "jobs": 1})

dans_le_depot = Path(__file__).resolve().parents[1] / "backup-test-ne-doit-pas-exister"
check("--out dans le dépôt public → refus",
      run_main_out({"jobs": [{"id": 1}]}, {"jobs": "id"}, dans_le_depot), 1)
check("et rien n'a été créé", dans_le_depot.exists(), False)
check("is_inside_repo voit le dépôt et ses sous-dossiers",
      (backup_supabase.is_inside_repo(backup_supabase.REPO_ROOT / "x" / "y"),
       backup_supabase.is_inside_repo(tempfile.gettempdir())),
      (True, False))

print("-- workflow : rien ne part en clair")

WF_PATH = Path(__file__).resolve().parents[1] / ".github/workflows/backup-supabase.yml"
wf_text = WF_PATH.read_text(encoding="utf-8")
wf = yaml.safe_load(wf_text)
steps = wf["jobs"]["backup"]["steps"]


def step_index(pred):
    for i, s in enumerate(steps):
        if pred(s):
            return i
    return -1


i_guard = step_index(lambda s: "BACKUP_PASSPHRASE" in str(s.get("run", ""))
                     and "exit 1" in str(s.get("run", ""))
                     and "openssl enc" not in str(s.get("run", "")))
i_checkout = step_index(lambda s: str(s.get("uses", "")).startswith("actions/checkout"))
i_dump = step_index(lambda s: "backup_supabase.py" in str(s.get("run", "")))
i_encrypt = step_index(lambda s: "openssl enc -aes-256-cbc -pbkdf2 -iter 200000"
                       in str(s.get("run", "")))
i_upload = step_index(lambda s: str(s.get("uses", "")).startswith("actions/upload-artifact"))
check("toutes les étapes clés existent", -1 in (i_guard, i_dump, i_encrypt, i_upload), False)
check("la phrase de passe est vérifiée en tout premier, avant le checkout",
      i_guard < i_checkout and i_guard == 0, True)
check("ordre : garde < lecture < chiffrement < envoi",
      i_guard < i_dump < i_encrypt < i_upload, True)
check("le clair est écrit hors du dépôt ($RUNNER_TEMP)",
      '--out "$RUNNER_TEMP/backup"' in steps[i_dump]["run"], True)
upload = steps[i_upload]["with"]
check("seul le fichier chiffré est publié", str(upload["path"]).endswith(".enc"), True)
check("conservation courte : 14 jours", upload["retention-days"], 14)
check("l'envoi échoue s'il n'y a rien à envoyer", upload["if-no-files-found"], "error")
encrypt_run = steps[i_encrypt]["run"]
check("la phrase de passe passe par l'environnement, jamais en argument",
      ("-pass env:BACKUP_PASSPHRASE" in encrypt_run, "pass:" in encrypt_run.replace("env:", "")),
      (True, False))
check("le clair est effacé avant l'envoi", 'rm -rf "$RUNNER_TEMP/backup"' in encrypt_run, True)
check("l'archive est relue (déchiffrée) avant l'envoi",
      "openssl enc -d -aes-256-cbc -pbkdf2 -iter 200000 -md sha256" in encrypt_run, True)
check("un nettoyage tourne même en cas d'échec",
      any(s.get("if") == "always()" and "rm -rf" in str(s.get("run", "")) for s in steps), True)
fail_step = next((s for s in steps if s.get("if") == "failure()"), {})
check("l'issue d'échec sait trouver le dépôt sans checkout",
      "GH_REPO" in (fail_step.get("env") or {}), True)

# La procédure d'en-tête est lue par un humain, le jour où il en a besoin : elle
# doit déchiffrer EXACTEMENT ce que l'étape chiffre.
header = "\n".join(line[1:].strip() for line in wf_text.splitlines() if line.startswith("#"))
doc_decrypt = re.search(r"(openssl enc -d [^\n]*-in backup\.tar\.gz\.enc -out backup\.tar\.gz)", header)
check("l'en-tête documente la commande de déchiffrement", bool(doc_decrypt), True)
enc_opts = re.search(r"openssl enc (-aes-256-cbc -pbkdf2 -iter \d+ -md \w+)", encrypt_run)
check("chiffrement et procédure utilisent les mêmes options",
      bool(doc_decrypt and enc_opts and enc_opts.group(1) in doc_decrypt.group(1)), True)

openssl = shutil.which("openssl")
if not openssl:
    print("  (aller-retour openssl sauté : openssl introuvable sur cette machine)")
elif doc_decrypt and enc_opts:
    with tempfile.TemporaryDirectory() as tmp:
        tmp = Path(tmp)
        clair = tmp / "backup.tar.gz"
        clair.write_bytes(os.urandom(4096) + "données é".encode("utf-8"))
        env = {**os.environ, "BACKUP_PASSPHRASE": "phrase-de-test-assez-longue-123"}
        enc = subprocess.run(
            [openssl, "enc", *enc_opts.group(1).split(), "-salt",
             "-pass", "env:BACKUP_PASSPHRASE",
             "-in", str(clair), "-out", str(tmp / "backup.tar.gz.enc")],
            env=env, capture_output=True)
        # La commande documentée, telle quelle, avec la phrase passée par
        # l'environnement au lieu de l'invite interactive.
        def doc_command(restored):
            files = {"backup.tar.gz.enc": str(tmp / "backup.tar.gz.enc"),
                     "backup.tar.gz": str(restored)}
            return [files.get(a, a) for a in doc_decrypt.group(1).split()[1:]]

        dec = subprocess.run([openssl, *doc_command(tmp / "restaure.tar.gz"),
                              "-pass", "env:BACKUP_PASSPHRASE"],
                             env=env, capture_output=True)
        check("le chiffrement du workflow passe", enc.returncode, 0)
        check("la procédure documentée déchiffre", dec.returncode, 0)
        check("l'archive restaurée est identique au clair",
              (tmp / "restaure.tar.gz").read_bytes() == clair.read_bytes()
              if dec.returncode == 0 else False, True)
        # Avec CBC, une mauvaise clé donne presque toujours « bad decrypt »,
        # mais un remplissage valide par hasard (1 fois sur 256) sort en 0 avec
        # du bruit : on juge donc sur le contenu, pas seulement le code.
        faux = tmp / "faux.tar.gz"
        mauvaise = subprocess.run(
            [openssl, *doc_command(faux), "-pass", "pass:mauvaise-phrase-de-passe"],
            capture_output=True)
        check("une mauvaise phrase de passe ne rend jamais le clair",
              mauvaise.returncode != 0 or not faux.exists()
              or faux.read_bytes() != clair.read_bytes(), True)
        check("le chiffré ne contient pas le clair",
              "données".encode("utf-8") in (tmp / "backup.tar.gz.enc").read_bytes(), False)

print()
if failures:
    print(f"{failures} échec(s)")
    sys.exit(1)
print("Tous les checks passent.")
