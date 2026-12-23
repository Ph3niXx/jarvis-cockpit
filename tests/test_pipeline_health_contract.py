"""Le contrat de surveillance : filtre de fraîcheur, routines distantes, colonnes.

Six extensions, six façons de mal tourner :

1. Une sonde de fraîcheur sur une table à plusieurs écrivains est satisfaite
   par n'importe lequel d'entre eux. `anime_tracker_sync` mesurait
   `media_entries`, que `tmdb_tracker_sync` écrit aussi : AniList pouvait
   mourir sans que la ligne bouge. D'où `filter`.
2. Une routine distante (claude.ai) n'a pas de run GitHub. Le verdict par
   défaut la condamnerait à `unknown` à perpétuité — soit très exactement
   l'angle mort d'ADR-31, trois semaines de quota JSearch saturé non vues.
3. Les colonnes déclaratives doivent arriver en base, sinon la page reste
   muette sur ce qu'une panne coûte.
4. `verdict()` ne regardait que la conclusion du dernier run et la fraîcheur
   d'une table : un pipeline dont le cron cesse d'être déclenché restait `ok`
   pour l'éternité. C'est exactement le cas de backup_supabase — hebdomadaire,
   sans table de sortie (ADR-37) : rien ne le surveillait, et sa panne serait
   la seule irrattrapable. D'où `max_run_age_hours`.
5. `RUNS_TO_INSPECT` est une fenêtre en NOMBRE de runs, donc en durée très
   variable : 30 heures pour un bihoraire, quinze semaines pour un
   hebdomadaire. Saturée d'échecs, elle faisait écrire `last_success_at: null`
   — soit « n'a jamais réussi ». tft_sync affichait NULL alors que son dernier
   succès datait du 2026-04-24.
6. Le catalogue est filtré sur `status: active` À LA LECTURE, mais la ligne
   déjà en base survivait : un pipeline retiré restait `failing` pour toujours
   dans le bandeau, sans plus aucun run pour le repasser au vert.

Quatre de plus le 2026-11-24 :

7. Un run rouge dont les données sont à jour n'est plus `failing` mais
   `degraded` : daily_digest annonçait des « données figées » sur douze
   onglets alors que ses articles étaient du jour.
8. Une pause déclarée (`status: paused`) se montre au lieu de disparaître :
   Strava était absent de Santé depuis août.
9. Tant que la migration sql/040 n'est pas appliquée, la base refuse ces
   deux statuts et un seul refus fait échouer TOUT l'upsert : le contrôle
   doit alors réécrire dans l'ancien vocabulaire, pas geler la table.
10. Une brique figée dit si GitHub a désactivé son workflow, au lieu de
    supposer que « le cron ne se déclenche plus ».

Run: python tests/test_pipeline_health_contract.py
"""
import sys
from pathlib import Path

if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")

REPO = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(REPO / "pipelines"))

import pipeline_health as ph  # noqa: E402

failures = 0


def check(name, got, expected):
    global failures
    if got != expected:
        print(f"  FAIL {name}\n       attendu: {expected!r}\n       obtenu : {got!r}")
        failures += 1
    else:
        print(f"  ok   {name}")


print("-- _filter_params : fragment PostgREST vers params requests")

check("filtre simple", ph._filter_params("source=eq.anilist"), {"source": "eq.anilist"})
check("filtre in.() avec virgules",
      ph._filter_params("source=in.(tmdb_tv,tmdb_movie)"),
      {"source": "in.(tmdb_tv,tmdb_movie)"})
check("deux filtres", ph._filter_params("a=eq.1&b=gt.2"), {"a": "eq.1", "b": "gt.2"})
check("aucun filtre", ph._filter_params(None), {})
check("chaine vide", ph._filter_params(""), {})
check("fragment sans '=' ignore", ph._filter_params("nimportequoi"), {})
check("premier '=' seulement", ph._filter_params("col=eq.a=b"), {"col": "eq.a=b"})


print("-- data_freshness : le filtre atteint la requete")

class FakeResp:
    def __init__(self, rows):
        self._rows = rows
    def raise_for_status(self):
        pass
    def json(self):
        return self._rows


captured = {}

def fake_get(url, headers=None, params=None, timeout=None):
    captured["url"] = url
    captured["params"] = dict(params or {})
    return FakeResp([{"updated_at": "2026-08-19T10:00:00+00:00"}])

real_get = ph.requests.get
ph.requests.get = fake_get
try:
    got = ph.data_freshness("https://sb.test", "key", "media_entries", "updated_at",
                            "source=eq.anilist")
    check("le filtre est passe en params", captured["params"].get("source"), "eq.anilist")
    check("select porte la colonne de date", captured["params"].get("select"), "updated_at")
    check("tri decroissant conserve", captured["params"].get("order"),
          "updated_at.desc.nullslast")
    check("limite a 1 conservee", captured["params"].get("limit"), 1)
    check("la date est parsee", got.isoformat(), "2026-08-19T10:00:00+00:00")

    captured.clear()
    ph.data_freshness("https://sb.test", "key", "articles", "fetch_date")
    check("sans filtre, aucun param parasite",
          sorted(captured["params"].keys()), ["limit", "order", "select"])
finally:
    ph.requests.get = real_get


print("-- verdict : le cas local est inchange")

NO_RUN = {"last_run_at": None, "last_run_conclusion": None, "last_run_url": None,
          "last_success_at": None, "consecutive_failures": 0}
OK_RUN = {"last_run_at": "2026-08-20T06:02:00+00:00", "last_run_conclusion": "success",
          "last_run_url": "https://github.test/run/1",
          "last_success_at": "2026-08-20T06:02:00+00:00", "consecutive_failures": 0}
KO_RUN = {"last_run_at": "2026-08-20T06:04:00+00:00", "last_run_conclusion": "failure",
          "last_run_url": "https://github.test/run/2",
          "last_success_at": "2026-05-01T06:04:00+00:00", "consecutive_failures": 3}

check("aucun run decisif => unknown", ph.verdict(NO_RUN, None, None), "unknown")
check("run en echec, donnee perimee => failing", ph.verdict(KO_RUN, 99.0, 30), "failing")
check("run vert, donnee fraiche => ok", ph.verdict(OK_RUN, 1.0, 30), "ok")
check("run vert, donnee perimee => stale", ph.verdict(OK_RUN, 99.0, 30), "stale")
check("run vert, pas de seuil => ok (jamais sanctionne)",
      ph.verdict(OK_RUN, 900.0, None), "ok")
check("l'echec de run prime sur la peremption", ph.verdict(KO_RUN, 900.0, 30), "failing")


print("-- verdict : routine distante, fraicheur seule")

check("distante, donnee fraiche => ok",
      ph.verdict(NO_RUN, 40.0, 96, remote=True, has_probe=True), "ok")
check("distante, donnee perimee => stale",
      ph.verdict(NO_RUN, 120.0, 96, remote=True, has_probe=True), "stale")
check("distante sans sonde => unknown (on ne sait rien, on ne ment pas)",
      ph.verdict(NO_RUN, None, None, remote=True, has_probe=False), "unknown")
check("distante avec sonde mais table vide => unknown",
      ph.verdict(NO_RUN, None, 96, remote=True, has_probe=True), "unknown")


print("-- load_pipelines : les routines distantes entrent, les archives sortent")

real_yaml = ph.PIPELINES_YAML
ph.PIPELINES_YAML = REPO / "tests" / "fixtures" / "pipelines_health_sample.yaml"
try:
    loaded = ph.load_pipelines()
    ids = sorted(p["id"] for p in loaded)
    check("seuls les actifs porteurs de health", ids,
          ["actif_avec_health", "actif_sans_table", "routine_distante"])
    check("le seuil d'age de run traverse le chargement",
          {p["id"]: p["health"].get("max_run_age_hours") for p in loaded},
          {"actif_avec_health": None, "actif_sans_table": 192, "routine_distante": None})
    by_id = {p["id"]: p for p in loaded}
    check("un pipeline GitHub n'est pas distant", by_id["actif_avec_health"]["remote"], False)
    check("une routine externe est distante", by_id["routine_distante"]["remote"], True)
    check("le contrat health est conserve",
          by_id["routine_distante"]["health"]["domain"], "business")
finally:
    ph.PIPELINES_YAML = real_yaml


print("-- build_row : les colonnes declaratives arrivent en base")

pipe = {
    "id": "demo",
    "name": "Démo",
    "remote": False,
    "health": {
        "domain": "socle",
        "panels": [],
        "impact": "Rien ne le montre.",
        "remediation": "Ouvrir le dernier run.",
    },
}
row = ph.build_row(pipe, OK_RUN, last_seen=None, age_hours=None, status="ok", now="NOW")
check("domain recopie", row["domain"], "socle")
check("remediation recopiee", row["remediation"], "Ouvrir le dernier run.")
check("impact recopie", row["impact"], "Rien ne le montre.")
check("label = name", row["label"], "Démo")
check("panels vide reste une liste", row["panels"], [])
check("checked_at pose", row["checked_at"], "NOW")

row2 = ph.build_row(
    {"id": "x", "name": "X", "remote": True, "health": {"domain": "business", "panels": ["jobs"], "table": "job_scans"}},
    NO_RUN, last_seen=None, age_hours=200.0, status="stale", now="NOW",
)
check("remediation absente => None", row2["remediation"], None)
check("cause d'une routine distante figee (en jours au-dela de 48 h)",
      row2["last_error"], "Aucune écriture dans job_scans depuis 8 j")


print("-- build_row : les cinq champs d'execution transitent integralement")

# Verrou de contrat : summarize_runs() renvoie TOUJOURS ces cinq clés (y
# compris sur une liste de runs vide), donc build_row les recopie par accès
# direct plutôt que .get() — un run_info malformé doit lever bruyamment,
# jamais écrire un NULL silencieux en base. KO_RUN porte une valeur distincte
# par champ pour que ce test ne puisse pas passer par coïncidence.
row3 = ph.build_row(
    {"id": "y", "name": "Y", "remote": False, "health": {"domain": "socle", "panels": []}},
    KO_RUN, last_seen=None, age_hours=None, status="failing", now="NOW",
)
check("last_run_at recopie", row3["last_run_at"], KO_RUN["last_run_at"])
check("last_run_conclusion recopie", row3["last_run_conclusion"], KO_RUN["last_run_conclusion"])
check("last_run_url recopie", row3["last_run_url"], KO_RUN["last_run_url"])
check("last_success_at recopie", row3["last_success_at"], KO_RUN["last_success_at"])
check("consecutive_failures recopie", row3["consecutive_failures"], KO_RUN["consecutive_failures"])


print("-- verdict : le troisieme signal, l'age du DERNIER RUN")

# Sans ce signal, un pipeline dont le cron cesse d'etre declenche reste vert
# indefiniment sur la foi d'un succes vieux de plusieurs mois.
check("run vert mais trop vieux => stale",
      ph.verdict(OK_RUN, None, None, run_age_hours=200.0, max_run_age_hours=192), "stale")
check("run vert dans les clous => ok",
      ph.verdict(OK_RUN, None, None, run_age_hours=100.0, max_run_age_hours=192), "ok")
check("seuil non declare => l'age du run ne sanctionne jamais",
      ph.verdict(OK_RUN, None, None, run_age_hours=5000.0, max_run_age_hours=None), "ok")
check("seuil declare mais aucun run date => unknown, pas stale",
      ph.verdict(NO_RUN, None, None, run_age_hours=None, max_run_age_hours=192), "unknown")
check("un run rouge reste failing, meme tres vieux",
      ph.verdict(KO_RUN, None, None, run_age_hours=5000.0, max_run_age_hours=192), "failing")
check("une routine distante ignore le seuil de run (elle n'a pas de run)",
      ph.verdict(NO_RUN, 40.0, 96, remote=True, has_probe=True,
                 run_age_hours=None, max_run_age_hours=192), "ok")
check("l'age du run prime sur la peremption de la table",
      ph.verdict(OK_RUN, 900.0, 30, run_age_hours=400.0, max_run_age_hours=192), "stale")


print("-- build_row : la cause distingue les trois silences")

SANS_TABLE = {
    "id": "backup_supabase", "name": "Sauvegarde", "remote": False,
    "health": {"domain": "socle", "panels": [], "impact": "Rien ne le montre.",
               "max_run_age_hours": 192},
}
row4 = ph.build_row(SANS_TABLE, OK_RUN, last_seen=None, age_hours=None,
                    status="stale", now="NOW", run_age_hours=400.0)
check("la cause designe le declencheur disparu, pas la table",
      row4["last_error"],
      "Aucun run depuis 16 j (seuil : 8 j) : le cron ne se déclenche plus")
# La colonne n'existe pas dans pipeline_health (migrations 023 + 032) : l'y
# envoyer ferait echouer tout l'upsert en PGRST204. Le seuil sert au verdict
# et a la phrase de cause, il ne transite pas en base.
check("aucune colonne inconnue n'est envoyee a PostgREST",
      "max_run_age_hours" in row4, False)

row5 = ph.build_row(
    {"id": "z", "name": "Z", "remote": False,
     "health": {"domain": "veille_ia", "panels": ["brief"], "table": "articles",
                "max_run_age_hours": 192}},
    OK_RUN, last_seen=None, age_hours=99.0, status="stale", now="NOW",
    run_age_hours=2.0)
check("run recent : la cause reste la table qui ne bouge plus",
      row5["last_error"], "Runs au vert mais articles n'a rien reçu depuis 4 j")


print("-- build_row : le compteur d'echecs ne se fait pas passer pour exact")

PLAFOND = {**KO_RUN, "consecutive_failures": ph.RUNS_TO_INSPECT}
row6 = ph.build_row({"id": "t", "name": "T", "remote": False,
                     "health": {"domain": "perso", "panels": ["gaming"]}},
                    PLAFOND, last_seen=None, age_hours=None, status="failing", now="NOW")
check("au plafond, le libelle dit 'au moins'",
      f"au moins {ph.RUNS_TO_INSPECT}" in row6["last_error"], True)
row7 = ph.build_row({"id": "t", "name": "T", "remote": False,
                     "health": {"domain": "perso", "panels": ["gaming"]}},
                    KO_RUN, last_seen=None, age_hours=None, status="failing", now="NOW")
check("sous le plafond, le chiffre est donne tel quel",
      row7["last_error"], "Dernier run : failure (3 échecs d'affilée)")


print("-- collect_run_info : 15 runs ne valent pas 'n'a jamais reussi'")

QUE_DES_ECHECS = [{"conclusion": "failure", "html_url": "u",
                   "run_started_at": f"2026-08-{d:02d}T06:00:00+00:00"}
                  for d in range(20, 20 - ph.RUNS_TO_INSPECT, -1)]
calls = []
real_runs, real_success = ph.github_runs, ph.github_last_success
ph.github_runs = lambda repo, tok, wf: (calls.append("runs") or QUE_DES_ECHECS)
ph.github_last_success = lambda repo, tok, wf: (calls.append("success")
                                                or "2026-04-24T06:00:00+00:00")
try:
    info = ph.collect_run_info("o/r", "tok", "tft_sync.yml")
    check("la fenetre est saturee", info["consecutive_failures"], ph.RUNS_TO_INSPECT)
    check("le vrai dernier succes est retrouve hors fenetre",
          info["last_success_at"], "2026-04-24T06:00:00+00:00")
    check("un seul appel supplementaire, cible", calls, ["runs", "success"])

    calls.clear()
    ph.github_runs = lambda repo, tok, wf: (
        calls.append("runs") or [{"conclusion": "success",
                                  "run_started_at": "2026-08-20T06:00:00+00:00"}])
    info = ph.collect_run_info("o/r", "tok", "daily.yml")
    check("un succes dans la fenetre => pas d'appel de rattrapage", calls, ["runs"])
    check("le succes de la fenetre est conserve",
          info["last_success_at"], "2026-08-20T06:00:00+00:00")

    calls.clear()
    ph.github_runs = lambda repo, tok, wf: calls.append("runs") or []
    info = ph.collect_run_info("o/r", "tok", "muet.yml")
    check("API muette => aucun rattrapage a l'aveugle", calls, ["runs"])
    check("et last_success_at reste None", info["last_success_at"], None)
finally:
    ph.github_runs, ph.github_last_success = real_runs, real_success


print("-- run_date : la date d'un passage ne bouge plus quand GitHub efface ses journaux")

PURGE = {"conclusion": "success", "html_url": "u", "created_at": "2026-04-24T06:29:30Z",
         "run_started_at": "2026-04-24T06:29:30Z", "updated_at": "2026-11-30T02:47:54Z"}
check("un passage est date de son depart", ph.run_date(PURGE), "2026-04-24T06:29:30Z")
check("a defaut, de sa creation", ph.run_date({"created_at": "2026-04-24T06:29:30Z", "updated_at": "2026-11-30T02:47:54Z"}),
      "2026-04-24T06:29:30Z")
check("dernier succes", ph.summarize_runs([PURGE])["last_success_at"], "2026-04-24T06:29:30Z")
check("dernier passage", ph.summarize_runs([PURGE])["last_run_at"], "2026-04-24T06:29:30Z")
ph.requests.get = lambda url, headers=None, params=None, timeout=None: FakeResp({"workflow_runs": [PURGE]})
try:
    check("dernier succes hors fenetre", ph.github_last_success("o/r", "tok", "withings-sync.yml"), "2026-04-24T06:29:30Z")
finally:
    ph.requests.get = real_get


print("-- previous_degraded : l'etat d'AVANT l'upsert")

captured.clear()

def fake_get_prev(url, headers=None, params=None, timeout=None):
    captured["url"] = url
    captured["params"] = dict(params or {})
    return FakeResp([{"pipeline_id": "tft_sync"}, {"pipeline_id": "weekly_analysis"}])

ph.requests.get = fake_get_prev
try:
    check("les degrades precedents sont lus",
          ph.previous_degraded("https://sb.test", "key"), {"tft_sync", "weekly_analysis"})
    check("seuls failing et stale comptent",
          captured["params"].get("status"), "in.(failing,stale)")
    check("lu sur pipeline_health",
          captured["url"], "https://sb.test/rest/v1/pipeline_health")
finally:
    ph.requests.get = real_get


def boom(*args, **kwargs):
    raise ph.requests.RequestException("Supabase muet")

ph.requests.get = boom
try:
    # « Je ne sais pas » et « rien n'etait degrade » ne mènent pas a la meme
    # conclusion : confondre les deux notifierait chaque brique deja connue.
    check("lecture impossible => None, surtout pas un ensemble vide",
          ph.previous_degraded("https://sb.test", "key"), None)
finally:
    ph.requests.get = real_get


print("-- prune_health : la ligne d'un pipeline retire du catalogue disparait")

deleted = {}
real_delete = ph.requests.delete


def fake_delete(url, headers=None, params=None, timeout=None):
    deleted["url"] = url
    deleted["params"] = dict(params or {})
    return FakeResp([{"pipeline_id": "tft_sync"}])


ph.requests.delete = fake_delete
try:
    removed = ph.prune_health("https://sb.test", "key",
                              ["daily_digest", "backup_supabase"])
    check("la ligne orpheline est effacee et signalee", removed, ["tft_sync"])
    check("le filtre epargne le catalogue actif",
          deleted["params"].get("pipeline_id"),
          'not.in.("backup_supabase","daily_digest")')
    check("efface sur pipeline_health",
          deleted["url"], "https://sb.test/rest/v1/pipeline_health")

    # Garde-fou : YAML illisible ou cle renommee => catalogue vide. Purger
    # serait effacer TOUTE la table sans savoir ce qu'on efface.
    deleted.clear()
    check("catalogue vide => rien n'est supprime",
          ph.prune_health("https://sb.test", "key", []), [])
    check("aucune requete DELETE emise", deleted, {})

    deleted.clear()
    check("catalogue reduit a des ids vides => rien n'est supprime",
          ph.prune_health("https://sb.test", "key", [None, ""]), [])
    check("toujours aucune requete DELETE", deleted, {})

    ph.requests.delete = boom
    check("PostgREST muet => on n'explose pas, on ne ment pas",
          ph.prune_health("https://sb.test", "key", ["daily_digest"]), [])
finally:
    ph.requests.delete = real_delete


print("-- verdict : run rouge, donnees a jour => degraded (le cas daily_digest)")

# Releve du 2026-11-21 : daily_digest rouge depuis septembre (flux muet puis
# mail refuse), articles du jour a 16.6 h pour un seuil de 30 h. La ligne
# disait « failing » et le Brief annoncait « 1 source figee » chaque jour.
check("run rouge, donnee sous le seuil => degraded", ph.verdict(KO_RUN, 16.6, 30), "degraded")
check("run rouge, donnee pile au seuil => degraded (seuil inclus)",
      ph.verdict(KO_RUN, 30.0, 30), "degraded")
check("run rouge, donnee au-dela du seuil => failing", ph.verdict(KO_RUN, 30.1, 30), "failing")
# Sans seuil, « a jour » ne veut rien dire : withings_sync (pilote par
# l'activite, max_age_hours nul) reste une panne franche.
check("run rouge, fraicheur jamais sanctionnee => failing",
      ph.verdict(KO_RUN, 1.0, None), "failing")
check("run rouge, aucune mesure de fraicheur => failing",
      ph.verdict(KO_RUN, None, 30), "failing")
check("run rouge, donnee fraiche, meme tres vieux run => degraded",
      ph.verdict(KO_RUN, 2.0, 30, run_age_hours=5000.0, max_run_age_hours=192), "degraded")
check("data_is_fresh exige seuil ET mesure",
      [ph.data_is_fresh(1.0, 30), ph.data_is_fresh(None, 30), ph.data_is_fresh(1.0, None)],
      [True, False, False])


print("-- verdict : une pause declaree prime sur tout")

check("pause + run rouge => paused, pas failing",
      ph.verdict(KO_RUN, 900.0, None, paused=True), "paused")
check("pause + aucun run => paused, pas unknown",
      ph.verdict(NO_RUN, None, None, paused=True), "paused")
check("routine distante en pause => paused",
      ph.verdict(NO_RUN, None, 96, remote=True, has_probe=True, paused=True), "paused")
check("sans pause, rien ne change", ph.verdict(OK_RUN, 1.0, 30, paused=False), "ok")


print("-- build_row : les phrases des deux nouveaux statuts")

DIGEST = {"id": "daily_digest", "name": "Veille IA quotidienne", "remote": False,
          "health": {"domain": "veille_ia", "panels": ["brief"], "table": "articles",
                     "date_column": "fetch_date", "max_age_hours": 30}}
PLAFOND_KO = {**KO_RUN, "consecutive_failures": ph.RUNS_TO_INSPECT}
row_d = ph.build_row(DIGEST, PLAFOND_KO, last_seen="2026-11-21", age_hours=16.6,
                     status="degraded", now="NOW")
check("degraded : le statut est ecrit tel quel", row_d["status"], "degraded")
check("degraded : la cause garde le compte d'echecs",
      row_d["last_error"].startswith("Dernier run : failure (au moins 15 échecs d'affilée)"), True)
check("degraded : la cause dit que les donnees sont a jour, chiffres compris",
      row_d["last_error"].endswith(
          "Données à jour malgré tout : articles a reçu des lignes il y a 16,6 h (seuil : 30 h)"),
      True)

STRAVA = {"id": "strava_sync", "name": "Strava activités", "remote": False, "paused": True,
          "health": {"domain": "perso", "panels": ["perf"], "table": "strava_activities",
                     "date_column": "start_date", "paused_since": "2026-08-25",
                     "paused_reason": "les appels à l'API Strava sont\n  réservés aux abonnés.",
                     "remediation": "Souscrire un abonnement."}}
row_p = ph.build_row(STRAVA, KO_RUN, last_seen="2026-06-30", age_hours=3500.0,
                     status="paused", now="NOW")
check("paused : depuis quand et pourquoi, sur une ligne",
      row_p["last_error"],
      "En pause depuis le 25 août 2026 : les appels à l'API Strava sont réservés aux abonnés.")
check("paused : le geste de reprise est recopie", row_p["remediation"], "Souscrire un abonnement.")
check("paused : la derniere donnee reste datee", row_p["data_last_seen"], "2026-06-30")
check("pause sans date", ph.pause_sentence({"paused_reason": "Raison."}), "En pause : Raison.")
check("pause sans raison", ph.pause_sentence({}), "En pause (cron retiré, reprise manuelle)")


print("-- build_row : un workflow desactive se nomme")

BACKUP = {"id": "backup_supabase", "name": "Sauvegarde", "remote": False,
          "health": {"domain": "socle", "panels": [], "impact": "x", "max_run_age_hours": 192}}
row_w = ph.build_row(BACKUP, OK_RUN, last_seen=None, age_hours=None, status="stale",
                     now="NOW", run_age_hours=1571.1, workflow_state="disabled_manually")
check("desactive a la main : la vraie cause, pas une supposition",
      row_w["last_error"],
      "Workflow désactivé à la main sur GitHub : aucun run depuis 65 j. "
      "Le réactiver dans l'onglet Actions du dépôt")
row_i = ph.build_row(BACKUP, OK_RUN, last_seen=None, age_hours=None, status="stale",
                     now="NOW", run_age_hours=1571.1, workflow_state="disabled_inactivity")
check("desactive par GitHub pour inactivite : dit comme tel",
      "60 jours sans activité" in row_i["last_error"], True)
row_a = ph.build_row(BACKUP, OK_RUN, last_seen=None, age_hours=None, status="stale",
                     now="NOW", run_age_hours=1571.1, workflow_state="active")
check("workflow actif : la phrase du declencheur reste",
      row_a["last_error"], "Aucun run depuis 65 j (seuil : 8 j) : le cron ne se déclenche plus")
row_r = ph.build_row({"id": "r", "name": "R", "remote": True,
                      "health": {"domain": "business", "panels": ["jobs"], "table": "job_scans"}},
                     NO_RUN, last_seen=None, age_hours=200.0, status="stale", now="NOW",
                     workflow_state="disabled_manually")
check("une routine distante n'a pas de workflow a incriminer",
      row_r["last_error"], "Aucune écriture dans job_scans depuis 8 j")


print("-- fmt_hours / fmt_date_fr")

check("heures entieres sans decimale", ph.fmt_hours(30), "30 h")
check("virgule decimale", ph.fmt_hours(16.6), "16,6 h")
check("jours au-dela de 48 h", ph.fmt_hours(48.0), "2 j")
check("valeur absente", ph.fmt_hours(None), "?")
check("jamais zero heure", ph.fmt_hours(0.2), "moins d'1 h")
check("date lisible", ph.fmt_date_fr("2026-08-25"), "25 août 2026")
check("date illisible rendue telle quelle", ph.fmt_date_fr("bientôt"), "bientôt")


print("-- github_workflow_state")

class FakeJSON:
    def __init__(self, payload):
        self._payload = payload
    def raise_for_status(self):
        pass
    def json(self):
        return self._payload

seen_urls = []
ph.requests.get = lambda url, headers=None, params=None, timeout=None: (
    seen_urls.append(url) or FakeJSON({"state": "disabled_manually"}))
try:
    check("etat lu sur l'API",
          ph.github_workflow_state("o/r", "tok", ".github/workflows/backup-supabase.yml"),
          "disabled_manually")
    check("par le nom de fichier du workflow",
          seen_urls[-1], "https://api.github.com/repos/o/r/actions/workflows/backup-supabase.yml")
    check("sans fichier de workflow, aucun appel",
          (ph.github_workflow_state("o/r", "tok", ""), len(seen_urls)), (None, 1))
    ph.requests.get = boom
    check("API muette => None", ph.github_workflow_state("o/r", "tok", "x.yml"), None)
finally:
    ph.requests.get = real_get


print("-- load_pipelines : la pause entre, le brouillon reste dehors")

import tempfile  # noqa: E402

PAUSE_YAML = """
pipelines:
  - id: en_pause
    status: paused
    workflow_file: ".github/workflows/tests.yml"
    health: {domain: perso, panels: [perf], paused_reason: "Raison."}
  - id: brouillon
    status: draft
    health: {domain: perso, panels: [perf]}
  - id: actif
    status: active
    health: {domain: socle, panels: [], impact: "x"}
external_routines:
  - id: routine_en_pause
    status: paused
    health: {domain: business, panels: [jobs]}
"""
with tempfile.TemporaryDirectory() as tmp:
    path = Path(tmp) / "pipelines.yaml"
    path.write_text(PAUSE_YAML, encoding="utf-8")
    ph.PIPELINES_YAML = path
    try:
        loaded = {p["id"]: p for p in ph.load_pipelines()}
    finally:
        ph.PIPELINES_YAML = real_yaml
check("pause et actif charges, brouillon exclu", sorted(loaded),
      ["actif", "en_pause", "routine_en_pause"])
check("la pause est marquee", (loaded["en_pause"]["paused"], loaded["actif"]["paused"]), (True, False))
check("une routine distante peut etre en pause",
      (loaded["routine_en_pause"]["remote"], loaded["routine_en_pause"]["paused"]), (True, True))


print("-- upsert_health : la contrainte CHECK se reconnait")

class FakePost:
    def __init__(self, status, text):
        self.status_code = status
        self.text = text

real_post = ph.requests.post
try:
    ph.requests.post = lambda *a, **k: FakePost(
        400, '{"code":"23514","message":"new row for relation \\"pipeline_health\\" violates '
             'check constraint \\"pipeline_health_status_check\\""}')
    try:
        ph.upsert_health("https://sb.test", "key", [{"pipeline_id": "x", "status": "degraded"}])
        got = "aucune exception"
    except ph.StatusVocabularyError:
        got = "StatusVocabularyError"
    check("violation de CHECK => StatusVocabularyError", got, "StatusVocabularyError")

    ph.requests.post = lambda *a, **k: FakePost(500, "boom")
    try:
        ph.upsert_health("https://sb.test", "key", [{"pipeline_id": "x", "status": "ok"}])
        got = "aucune exception"
    except ph.StatusVocabularyError:
        got = "StatusVocabularyError"
    except RuntimeError:
        got = "RuntimeError"
    check("toute autre erreur reste une RuntimeError", got, "RuntimeError")
finally:
    ph.requests.post = real_post


print("-- legacy_rows : l'ancien vocabulaire, sans rien inventer")

MIX = [{"pipeline_id": "a", "status": "degraded"}, {"pipeline_id": "b", "status": "paused"},
       {"pipeline_id": "c", "status": "stale"}, {"pipeline_id": "d", "status": "ok"}]
legacy = ph.legacy_rows(MIX)
check("degraded redevient failing, la pause est ecartee",
      [(r["pipeline_id"], r["status"]) for r in legacy],
      [("a", "failing"), ("c", "stale"), ("d", "ok")])
check("les lignes d'origine ne sont pas modifiees", MIX[0]["status"], "degraded")


print("-- main : le repli si la migration 040 manque, et l'alarme sans les nouveaux statuts")

CATALOGUE = [
    {"id": "daily_digest", "name": "Veille", "remote": False, "paused": False,
     "workflow_file": "daily_digest.yml",
     "health": {"domain": "veille_ia", "panels": ["brief"], "table": "articles",
                "date_column": "fetch_date", "max_age_hours": 30}},
    {"id": "strava_sync", "name": "Strava", "remote": False, "paused": True,
     "workflow_file": "strava-sync.yml",
     "health": {"domain": "perso", "panels": ["perf"], "paused_reason": "Raison."}},
    {"id": "withings_sync", "name": "Withings", "remote": False, "paused": False,
     "workflow_file": "withings-sync.yml",
     "health": {"domain": "perso", "panels": ["perf"], "table": "withings_measurements",
                "date_column": "measure_date"}},
]
calls = {"upsert": [], "prune": None, "alert": None}


def fake_upsert(url, key, rows):
    calls["upsert"].append([r["status"] for r in rows])
    if any(r["status"] in ("degraded", "paused") for r in rows):
        raise ph.StatusVocabularyError("23514")


saved = {name: getattr(ph, name) for name in (
    "load_pipelines", "collect_run_info", "data_freshness", "previous_degraded",
    "upsert_health", "prune_health", "sync_alert_issue", "github_workflow_state")}
saved_argv = sys.argv
import os  # noqa: E402
saved_env = {k: os.environ.get(k) for k in
             ("SUPABASE_URL", "SUPABASE_SERVICE_KEY", "GITHUB_TOKEN", "GITHUB_REPOSITORY")}
try:
    ph.load_pipelines = lambda: CATALOGUE
    ph.collect_run_info = lambda repo, tok, wf: KO_RUN
    ph.data_freshness = lambda url, key, table, col, flt=None: (
        ph.datetime.now(ph.timezone.utc) if table == "articles"
        else ph.parse_ts("2026-04-23"))
    ph.previous_degraded = lambda url, key: {"daily_digest", "withings_sync"}
    ph.upsert_health = fake_upsert
    ph.prune_health = lambda url, key, ids: calls.__setitem__("prune", sorted(ids)) or []
    ph.sync_alert_issue = lambda repo, tok, rows, degraded, previously_degraded=None: \
        (calls.__setitem__("alert", (sorted(degraded), {r["pipeline_id"]: r["status"] for r in rows})),
         calls.__setitem__("previously", sorted(previously_degraded or [])))
    ph.github_workflow_state = lambda *a: None
    sys.argv = ["pipeline_health.py"]
    os.environ.update({"SUPABASE_URL": "https://sb.test", "SUPABASE_SERVICE_KEY": "k",
                       "GITHUB_TOKEN": "t", "GITHUB_REPOSITORY": "o/r"})
    code = ph.main()
    # GitHub muet pour une brique : ni verdict, ni ecriture, ni alerte fermee.
    seen = {"upsert": list(calls["upsert"]), "alert": calls["alert"]}
    ph.collect_run_info = lambda repo, tok, wf: {**KO_RUN, "unreadable": wf == "withings-sync.yml"}
    mute_code = ph.main()
    mute = (mute_code, calls["upsert"] == seen["upsert"], calls["alert"] == seen["alert"])
finally:
    for name, fn in saved.items():
        setattr(ph, name, fn)
    sys.argv = saved_argv
    for k, v in saved_env.items():
        if v is None:
            os.environ.pop(k, None)
        else:
            os.environ[k] = v

check("le controle sort en 0", code, 0)
check("GitHub muet pour une brique : sortie en 1, rien d'ecrit, l'alerte reste", mute, (1, True, True))
check("premier essai avec les nouveaux statuts, second dans l'ancien vocabulaire",
      calls["upsert"], [["degraded", "paused", "failing"], ["failing", "failing"]])
check("l'elagage epargne ce qui a ete ecrit, et seulement ca",
      calls["prune"], ["daily_digest", "withings_sync"])
check("l'alarme ne compte que failing et stale", calls["alert"][0], ["withings_sync"])
check("repli : un degraded relu comme failing ne declenche pas de transition",
      calls["previously"], ["withings_sync"])
check("l'alerte voit quand meme les vrais statuts du jour",
      calls["alert"][1], {"daily_digest": "degraded", "strava_sync": "paused",
                          "withings_sync": "failing"})


print("-- github_runs : trois essais, puis un silence qui se distingue de « aucun run »")

real_get, real_sleep, tries = ph.requests.get, ph.time.sleep, []


def flaky(fail_first):
    def get(url, **kwargs):
        tries.append(url)
        if len(tries) <= fail_first:
            raise ph.requests.ConnectionError("502")
        return type("R", (), {"raise_for_status": lambda self: None, "json": lambda self: {"workflow_runs": []}})()
    return get


try:
    ph.time.sleep = lambda s: None
    ph.requests.get = flaky(2)
    check("deux echecs, puis une reponse : un workflow sans run", ph.github_runs("o/r", "tok", "x.yml"), [])
    tries.clear()
    ph.requests.get = flaky(9)
    check("trois echecs : None", (ph.github_runs("o/r", "tok", "x.yml"), len(tries)), (None, 3))
finally:
    ph.requests.get, ph.time.sleep = real_get, real_sleep

print()
if failures:
    print(f"{failures} echec(s)")
    sys.exit(1)
print("Tous les checks passent.")
