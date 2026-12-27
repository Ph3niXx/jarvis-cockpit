"""clean_picks est le garde-fou de la sélection de veille.

Un id d'article inventé est indétectable à l'œil et produirait une ligne
orpheline. La contrainte de clé étrangère finirait par la rejeter, mais
l'échec arriverait à l'écriture, loin de sa cause. On tranche ici.

Run: python tests/test_veille_picks.py
"""
import sys

# La console Windows est en cp1252 : sans ca, un caractere hors Latin-1 dans un
# libelle de check fait planter le test au print, alors qu'il est en train de reussir.
if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
import io
import os
import types
from contextlib import redirect_stdout
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "pipelines"))

# On ne veut pas de la dépendance google-genai pour tester de la logique pure.
if "google" not in sys.modules:
    google = types.ModuleType("google")
    genai = types.ModuleType("google.genai")
    genai.Client = object
    google.genai = genai
    sys.modules["google"] = google
    sys.modules["google.genai"] = genai

import veille_picks  # noqa: E402
from veille_picks import clean_picks, safe_json_parse, build_pick_prompt  # noqa: E402

# Chaque appel à Gemini laisse une ligne en base : retenue ici, jamais envoyée.
logged = []


def fake_post(url, json=None, **kw):
    logged.append((url.rsplit("/", 1)[1], json["pipeline"], json["step"], json["status"]))
    return types.SimpleNamespace(raise_for_status=lambda: None)


veille_picks.requests.post = fake_post

failures = 0


def check(name, got, expected):
    global failures
    if got != expected:
        failures += 1
        print(f"FAIL {name}\n  expected: {expected!r}\n  got:      {got!r}")
    else:
        print(f"ok   {name}")


ARTICLES = [
    {"id": "aaa", "title": "A", "summary": "s", "section": "llm", "source": "X"},
    {"id": "bbb", "title": "B", "summary": "s", "section": "agents", "source": "Y"},
    {"id": "ccc", "title": "C", "summary": "s", "section": "llm", "source": "Z"},
    {"id": "ddd", "title": "D", "summary": "s", "section": "reg", "source": "W"},
]


def p(aid, why="parce que", conf="high"):
    return {"id": aid, "why": why, "confidence": conf}


many = [{**ARTICLES[0], "id": f"n{i:02}"} for i in range(60)]
check("les 60 articles d'un jour chargé sont tous proposés",
      [a["id"] for a in many if f"id={a['id']}\n" not in build_pick_prompt([], "", [], many)], [])

# ── Le garde-fou central ────────────────────────────────────────
check("id réel → gardé", [x["article_id"] for x in clean_picks([p("aaa")], ARTICLES)], ["aaa"])
check("id inventé → jeté", clean_picks([p("zzz")], ARTICLES), [])
check("tri dans un lot mixte",
      [x["article_id"] for x in clean_picks([p("aaa"), p("zzz"), p("ccc")], ARTICLES)],
      ["aaa", "ccc"])

# ── Rangs ───────────────────────────────────────────────────────
check("rang recalculé après rejet, sans trou",
      [x["rank"] for x in clean_picks([p("zzz"), p("aaa"), p("bbb")], ARTICLES)],
      [1, 2])
check("rangs séquentiels depuis 1",
      [x["rank"] for x in clean_picks([p("aaa"), p("bbb"), p("ccc")], ARTICLES)],
      [1, 2, 3])

# ── Robustesse ──────────────────────────────────────────────────
check("plafonné à 3 picks",
      len(clean_picks([p("aaa"), p("bbb"), p("ccc"), p("ddd")], ARTICLES)), 3)
check("doublon dédupliqué", len(clean_picks([p("aaa"), p("aaa")], ARTICLES)), 1)
check("why vide → jeté", clean_picks([p("aaa", why="")], ARTICLES), [])
check("entrée non-liste → vide", clean_picks({"id": "aaa"}, ARTICLES), [])
check("entrée None → vide", clean_picks(None, ARTICLES), [])
check("élément non-dict ignoré", len(clean_picks(["aaa", p("bbb")], ARTICLES)), 1)
check("confidence invalide → None",
      clean_picks([p("aaa", conf="énorme")], ARTICLES)[0]["confidence"], None)
check("confidence absente → None",
      clean_picks([{"id": "aaa", "why": "w"}], ARTICLES)[0]["confidence"], None)
check("moins de 3 picks accepté (journée faible)",
      len(clean_picks([p("aaa")], ARTICLES)), 1)

# ── Parsing ─────────────────────────────────────────────────────
check("JSON nu", safe_json_parse('[{"id":"aaa"}]'), [{"id": "aaa"}])
check("bloc ```json", safe_json_parse('```json\n[{"id":"aaa"}]\n```'), [{"id": "aaa"}])
check("JSON invalide → None", safe_json_parse("je ne peux pas"), None)

# ── Prompt : le profil et les votes arrivent bien dedans ────────
prompt = build_pick_prompt(
    [{"key": "ambitions", "value": "devenir expert IA"},
     {"key": "lastfm_api_key", "value": "SECRET_A_NE_PAS_FUIR"}],
    "tu rejettes les levées de fonds",
    [{"verdict": "down", "reason": "shallow", "_title": "Un article creux"}],
    ARTICLES)
check("le profil utile est dans le prompt", "devenir expert IA" in prompt, True)
check("les règles apprises sont dans le prompt", "tu rejettes les levées de fonds" in prompt, True)
check("la raison du vote est traduite en clair", "trop superficiel" in prompt, True)
check("les articles du jour sont dans le prompt", "id=aaa" in prompt, True)
# Les clés du profil sont filtrées par une liste blanche : sans ça, les clés
# d'API stockées dans user_profile (lastfm, tmdb…) partiraient chez Gemini.
check("les secrets du profil ne fuient PAS dans le prompt",
      "SECRET_A_NE_PAS_FUIR" in prompt, False)


# ── Codes de sortie : deux vides qui ne veulent pas dire la même chose ──
# La table `articles` vide, c'est daily_digest qui n'a rien écrit : la sélection
# ne PEUT pas tourner. Sortir 0 sur ce cas a laissé veille_picks vert tous les
# jours à partir du 2026-08-18, alors que son amont était mort ; seule la sonde
# de fraîcheur de pipeline_health l'a vu.


class _FakeResp:
    def __init__(self, text):
        self.text = text


class _FakeModels:
    def __init__(self, text):
        self._text = text

    def generate_content(self, model=None, contents=None):
        return _FakeResp(self._text)


class _FakeClient:
    def __init__(self, text):
        self.models = _FakeModels(text)


def run_main(articles, gemini_text):
    """Exécute main() sans réseau et rend (code de sortie, sortie console).

    main() n'a aucun point d'injection : on substitue les noms importés dans le
    module puis on restaure. C'est le seul moyen de verrouiller un code de
    sortie sans refondre le pipeline.
    """
    saved_argv = sys.argv
    saved_env, saved_get, saved_client = veille_picks.sb_env, veille_picks.sb_get, veille_picks.genai.Client
    saved_key = os.environ.get("GEMINI_API_KEY")

    def fake_sb_get(url, headers, table, qs):
        return articles if table == "articles" else []

    sys.argv = ["veille_picks.py", "--dry-run"]
    veille_picks.sb_env = lambda: ("https://fake.supabase.co", {})
    veille_picks.sb_get = fake_sb_get
    veille_picks.genai.Client = lambda api_key=None, **_: _FakeClient(gemini_text)
    os.environ["GEMINI_API_KEY"] = "fake-key"
    buf = io.StringIO()
    try:
        with redirect_stdout(buf):
            code = veille_picks.main()
    finally:
        sys.argv = saved_argv
        veille_picks.sb_env, veille_picks.sb_get = saved_env, saved_get
        veille_picks.genai.Client = saved_client
        if saved_key is None:
            os.environ.pop("GEMINI_API_KEY", None)
        else:
            os.environ["GEMINI_API_KEY"] = saved_key
    return code, buf.getvalue()


code_amont, out_amont = run_main([], "[]")
check("aucun article du jour → code 1 (l'amont est mort)", code_amont, 1)
check("… et le message nomme la cause probable", "daily_digest" in out_amont, True)

code_sterile, out_sterile = run_main(ARTICLES, "[]")
check("articles présents mais aucun pick → code 1 (sélection stérile)", code_sterile, 1)
check("… sans accuser daily_digest, qui a bien livré",
      "daily_digest" in out_sterile, False)

code_ok, out_ok = run_main(ARTICLES, '[{"id":"aaa","why":"tu suis ce modèle","confidence":"high"}]')
check("journée nominale → code 0", code_ok, 0)
check("le journal, public, ne dit ni la raison ni le titre", "tu suis ce modèle" in out_ok, False)


# ── Nouvelles tentatives sur 503 / 429 ──────────────────────────
# Le 503 « high demand » a laissé le 2026-11-16 sans sélection, faute de
# second essai.
class _Err(Exception):
    def __init__(self, code, msg="UNAVAILABLE"):
        self.code = code
        super().__init__(f"{code} {msg}")


class _ScriptedModels:
    def __init__(self, script):
        self.script, self.calls = list(script), 0

    def generate_content(self, model=None, contents=None):
        self.calls += 1
        item = self.script.pop(0)
        if isinstance(item, Exception):
            raise item
        return _FakeResp(item)


def run_retry(script):
    client = types.SimpleNamespace(models=_ScriptedModels(script))
    waits, saved_sleep = [], veille_picks._sleep
    veille_picks._sleep = waits.append
    out = None
    try:
        with redirect_stdout(io.StringIO()):
            out = veille_picks.generate_with_retry(client, "https://fake.supabase.co", {}, "essai", "prompt").text
    except Exception as exc:  # noqa: BLE001
        out = exc
    finally:
        veille_picks._sleep = saved_sleep
    return out, waits, client.models.calls


check("503 puis succès → réponse après 10 s", run_retry([_Err(503), "ok"]), ("ok", [10], 2))
out, waits, calls = run_retry([_Err(503), _Err(503), _Err(503)])
check("503 trois fois → l'erreur remonte après 10 puis 30 s",
      (isinstance(out, _Err), waits, calls), (True, [10, 30], 3))
out, waits, calls = run_retry([_Err(400, "INVALID_ARGUMENT"), "jamais"])
check("400 → aucune nouvelle tentative", (isinstance(out, _Err), waits, calls), (True, [], 1))
out, waits, calls = run_retry([_Err(429, "RESOURCE_EXHAUSTED GenerateRequestsPerDay"), "jamais"])
check("quota du jour épuisé → aucune nouvelle tentative", (waits, calls), ([], 1))


# ── Un nouveau passage REMPLACE la sélection du jour ────────────
# Depuis que daily_digest déclenche la sélection, chaque relance du digest la
# relance aussi. L'upsert seul sur (pick_date, rank) laissait un rang 3 périmé
# et levait sur la contrainte unique (pick_date, article_id) quand deux
# articles échangeaient leur rang.
def run_main_write(articles, gemini_script, old=(), refuse=0, votes=()):
    saved = (sys.argv, veille_picks.sb_env, veille_picks.sb_get, veille_picks.sb_delete,
             veille_picks.sb_upsert, veille_picks.genai.Client, veille_picks._sleep)
    saved_key = os.environ.get("GEMINI_API_KEY")
    writes = []
    sys.argv = ["veille_picks.py", "--date", "2026-11-24"]
    veille_picks.sb_env = lambda: ("https://fake.supabase.co", {})
    veille_picks.sb_get = lambda url, headers, table, qs: {
        "articles": articles, "daily_picks": list(old), "article_feedback": list(votes)}.get(table, [])
    veille_picks.sb_delete = lambda url, headers, table, qs: writes.append(("delete", table, qs))

    def fake_upsert(url, headers, table, rows, oc):
        nonlocal refuse
        if refuse:
            refuse -= 1
            raise veille_picks.requests.ConnectionError("coupure")
        writes.append(("upsert", table, [(r["pick_date"], r["rank"], r["article_id"]) for r in rows]))

    veille_picks.sb_upsert = fake_upsert
    veille_picks.genai.Client = lambda api_key=None, **_: types.SimpleNamespace(
        models=_ScriptedModels(gemini_script))
    veille_picks._sleep = lambda s: None
    os.environ["GEMINI_API_KEY"] = "fake-key"
    try:
        with redirect_stdout(io.StringIO()):
            try:
                code = veille_picks.main()
            except veille_picks.requests.RequestException:
                code = "levée"
    finally:
        (sys.argv, veille_picks.sb_env, veille_picks.sb_get, veille_picks.sb_delete,
         veille_picks.sb_upsert, veille_picks.genai.Client, veille_picks._sleep) = saved
        if saved_key is None:
            os.environ.pop("GEMINI_API_KEY", None)
        else:
            os.environ["GEMINI_API_KEY"] = saved_key
    return code, writes


PICK_TWO = '[{"id":"bbb","why":"w1","confidence":"high"},{"id":"aaa","why":"w2","confidence":"low"}]'
code_w, writes = run_main_write(ARTICLES, [_Err(503), PICK_TWO])
check("un 503 isolé ne fait plus perdre la journée → code 0", code_w, 0)
check("la sélection du jour est effacée PUIS réécrite",
      writes, [("delete", "daily_picks", "pick_date=eq.2026-11-24"),
               ("upsert", "daily_picks", [("2026-11-24", 1, "bbb"), ("2026-11-24", 2, "aaa")])])
OLD = [{"pick_date": "2026-11-24", "rank": 1, "article_id": "zzz", "why": "avant"}]
code_w, writes = run_main_write(ARTICLES, [PICK_TWO], old=OLD, refuse=1)
check("une coupure à l'écriture est rattrapée", (code_w, writes[-1][2][0][2]), (0, "bbb"))
code_w, writes = run_main_write(ARTICLES, [PICK_TWO], old=OLD, refuse=3)
check("trois coupures : l'ancienne sélection revient, et le passage rougit",
      (code_w, writes[-1]), ("levée", ("upsert", "daily_picks", [("2026-11-24", 1, "zzz")])))


# ── Digest fini avant minuit UTC, sélection lancée après ────────
def run_after_midnight(eve_articles, eve_picks):
    """Sans --date, un matin où la table du jour est encore vide."""
    eve = (veille_picks.date.today() - veille_picks.timedelta(days=1)).isoformat()
    saved = (sys.argv, veille_picks.sb_env, veille_picks.sb_get, veille_picks.sb_delete, veille_picks.sb_upsert, veille_picks.genai.Client)
    wrote = []
    sys.argv = ["veille_picks.py"]
    veille_picks.sb_env = lambda: ("https://fake.supabase.co", {})
    veille_picks.sb_get = lambda url, headers, table, qs: (
        eve_articles if table == "articles" and f"fetch_date=eq.{eve}" in qs else eve_picks if table == "daily_picks" and f"pick_date=eq.{eve}" in qs else [])
    veille_picks.sb_delete = lambda *a: None
    veille_picks.sb_upsert = lambda url, headers, table, rows, oc: wrote.extend(r["pick_date"] == eve for r in rows if table == "daily_picks")
    veille_picks.genai.Client = lambda api_key=None, **_: types.SimpleNamespace(models=_ScriptedModels([PICK_TWO]))
    os.environ["GEMINI_API_KEY"] = "fake-key"
    try:
        with redirect_stdout(io.StringIO()):
            return veille_picks.main(), wrote
    finally:
        (sys.argv, veille_picks.sb_env, veille_picks.sb_get, veille_picks.sb_delete, veille_picks.sb_upsert, veille_picks.genai.Client) = saved
        os.environ.pop("GEMINI_API_KEY", None)


check("la veille sans sélection la reçoit, à toute heure", run_after_midnight(ARTICLES, []), (0, [True, True]))
check("la veille déjà servie garde la sienne, et le vide du jour rougit", run_after_midnight(ARTICLES, [{"rank": 1}]), (1, []))
check("rien ni aujourd'hui ni la veille : le passage rougit", run_after_midnight([], []), (1, []))

VOTES = [{"article_id": "aaa", "verdict": "up", "reason": None}] * veille_picks.MIN_VOTES_TO_RECALIBRATE
logged.clear()
code_w, writes = run_main_write(ARTICLES, [_Err(503), _Err(503), _Err(503), PICK_TWO], votes=VOTES)
check("un recalibrage en échec n'empêche pas la sélection", (code_w, len(writes)), (0, 2))
CALL = ("gemini_api_calls", "veille_picks.py")
check("chaque appel à Gemini est noté, essais compris",
      logged, [(*CALL, "recalibrage", "error")] * 3 + [(*CALL, "selection", "ok")])

print()
if failures:
    print(f"{failures} test(s) en échec")
    sys.exit(1)
print("tous les tests passent")
