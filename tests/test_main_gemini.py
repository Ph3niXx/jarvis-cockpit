"""Les appels Gemini de main.py : version d'API, nouvelles tentatives, honnêteté.

Trois pannes réelles derrière ces checks.

1. Depuis le 2026-11-06, google-genai 3.x vise l'API v1 par défaut, où l'outil
   Google Search n'existe pas : 100 % des recherches web ancrées répondaient
   « 400 INVALID_ARGUMENT. Search as tool is not enabled for api version v1 ».
   Le client doit demander v1beta, et la version du SDK doit être bornée.
2. Un 503 « model is currently experiencing high demand » faisait enregistrer
   « <p>Erreur de génération : 503… » comme brief du jour (17 fois en 90 jours) :
   aucune nouvelle tentative, et l'erreur devenait le résultat.
3. Le journal annonçait « 5 recherches web complétées » quand les cinq avaient
   échoué, et le message d'erreur partait dans le prompt du brief.

Aucun accès réseau : google.genai et feedparser sont neutralisés, le client
Gemini et l'envoi à la base sont remplacés par des faux.

Run: python tests/test_main_gemini.py
"""
import contextlib
import io
import os
import re
import sys
import types
from pathlib import Path

if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")

for var in ("GEMINI_API_KEY", "SUPABASE_URL", "SUPABASE_SERVICE_KEY"):
    os.environ.setdefault(var, "test")

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

if "google" not in sys.modules:
    google = types.ModuleType("google")
    genai = types.ModuleType("google.genai")
    genai.Client = object
    genai_types = types.ModuleType("google.genai.types")
    genai.types = genai_types
    google.genai = genai
    sys.modules["google"] = google
    sys.modules["google.genai"] = genai
    sys.modules["google.genai.types"] = genai_types

if "feedparser" not in sys.modules:
    feedparser = types.ModuleType("feedparser")
    feedparser.parse = lambda *a, **k: None
    sys.modules["feedparser"] = feedparser

import main  # noqa: E402

main.ANNOTATE = False

failures = 0


def check(name, got, expected):
    global failures
    if got != expected:
        print(f"  FAIL {name}\n       attendu: {expected!r}\n       obtenu : {got!r}")
        failures += 1
    else:
        print(f"  ok   {name}")


class FakeAPIError(Exception):
    """Même forme que google.genai.errors.APIError : code, status, message."""

    def __init__(self, code, status, message, extra=""):
        self.code, self.status, self.message = code, status, message
        super().__init__(f"{code} {status}. {{'error': {{'code': {code}, 'message': "
                         f"'{message}', 'status': '{status}'{extra}}}}}")


class ConnectError(Exception):
    """Nom de classe d'une coupure réseau httpx."""


class FakeResponse:
    def __init__(self, text):
        self.text = text
        self.usage_metadata = None


class FakeModels:
    def __init__(self, script):
        self.script = list(script)
        self.calls = []

    def generate_content(self, model=None, contents=None, config=None):
        self.calls.append({"model": model, "contents": contents, "config": config})
        item = self.script.pop(0)
        if isinstance(item, Exception):
            raise item
        return FakeResponse(item)


class FakeClient:
    def __init__(self, script):
        self.models = FakeModels(script)


logged = []


def fake_post(url, json=None, **kw):
    logged.append((json["pipeline"], json["step"], json["status"]))
    return types.SimpleNamespace(raise_for_status=lambda: None)


main.requests.post = fake_post


def run_call(script, **kw):
    """call_gemini avec un client scripté ; rend (réponse ou exception, attentes, client)."""
    client = FakeClient(script)
    main._genai_client = client
    waits = []
    logged.clear()
    kw.setdefault("pipeline", "test")
    kw.setdefault("step", "test")
    out = None
    with contextlib.redirect_stdout(io.StringIO()):
        try:
            out = main.call_gemini("prompt", sleep=waits.append, **kw)
        except Exception as e:  # noqa: BLE001
            out = e
    return out, waits, client


E503 = lambda: FakeAPIError(503, "UNAVAILABLE", "This model is currently experiencing high demand.")
E400 = lambda: FakeAPIError(400, "INVALID_ARGUMENT",
                            "Search as tool is not enabled for api version v1. Use api version v1beta instead.")

print("-- client : API v1beta explicite")

created = {}
_saved_client, _saved_http = main.genai.Client, getattr(main.genai_types, "HttpOptions", None)
main.genai.Client = lambda **kw: created.update(kw) or "client"
main.genai_types.HttpOptions = lambda **kw: ("HttpOptions", kw)
main._genai_client = None
check("le client est cree", main._get_genai_client(), "client")
check("avec api_version=v1beta (la 3.x vise v1, sans recherche Google)",
      created.get("http_options"),
      ("HttpOptions", {"api_version": "v1beta", "timeout": main.GEMINI_TIMEOUT_MS}))
check("et la cle d'API", created.get("api_key"), main.GEMINI_API_KEY)
main.genai.Client = _saved_client
if _saved_http is not None:
    main.genai_types.HttpOptions = _saved_http
main._genai_client = None

req = (ROOT / "requirements.txt").read_text(encoding="utf-8")
check("requirements.txt borne google-genai a >=2.34,<4",
      bool(re.search(r"^google-genai>=2\.34,<4\s*$", req, re.MULTILINE)), True)
picks_wf = (ROOT / ".github" / "workflows" / "veille-picks.yml").read_text(encoding="utf-8")
check("veille-picks.yml installe la meme borne", '"google-genai>=2.34,<4"' in picks_wf, True)

print("-- nouvelles tentatives")

out, waits, client = run_call([E503(), "ok"])
check("503 puis succes => la reponse", getattr(out, "text", out), "ok")
check("... apres une attente de 5 s", waits, [5])
check("... et chaque tentative laisse sa ligne", logged, [("test", "test", "error"), ("test", "test", "ok")])

saved_config, main._gemini_config = main._gemini_config, lambda *asked: asked
_, _, client = run_call(["ok"], use_grounding=True)
check("la recherche Google demandee part avec l'appel", client.models.calls[0]["config"], (True, False))
main._gemini_config = saved_config

out, waits, client = run_call([E503(), E503(), E503(), E503()])
check("503 quatre fois => l'erreur remonte", isinstance(out, FakeAPIError), True)
check("... apres des attentes croissantes", waits, [5, 15, 45])
check("... et 4 tentatives", len(client.models.calls), 4)

out, waits, client = run_call([E400(), "jamais"])
check("400 => pas de nouvelle tentative", (isinstance(out, FakeAPIError), waits,
                                           len(client.models.calls)), (True, [], 1))

run_call([FakeAPIError(404, "NOT_FOUND", "models/x is not found, or is not supported for generateContent.")])
check("404 : un modele refuse n'est pas un refus de quota", logged, [("test", "test", "error")])

e429 = FakeAPIError(429, "RESOURCE_EXHAUSTED", "Quota exceeded.", extra=", 'retryDelay': '37s'")
out, waits, _ = run_call([e429, "ok"])
check("429 : l'attente demandee par Gemini est respectee", waits, [37.0])
check("... et le refus est note comme un refus de quota", [status for _, _, status in logged], ["rate_limit", "ok"])

e429_long = FakeAPIError(429, "RESOURCE_EXHAUSTED", "Quota exceeded.", extra=", 'retryDelay': '300s'")
out, waits, _ = run_call([e429_long, "ok"])
check("... mais plafonnee", waits, [main.GEMINI_MAX_WAIT_S])

e429_day = FakeAPIError(429, "RESOURCE_EXHAUSTED",
                        "Quota exceeded for quotaId GenerateRequestsPerDayPerProjectPerModel-FreeTier")
out, waits, client = run_call([e429_day, "jamais"])
check("quota du jour epuise => pas de nouvelle tentative",
      (waits, len(client.models.calls)), ([], 1))

out, waits, _ = run_call([ConnectError("connection reset"), "ok"])
check("coupure reseau => nouvelle tentative", (getattr(out, "text", out), waits), ("ok", [5]))

out, waits, client = run_call([E503(), E503(), "jamais"], attempts=2)
check("attempts=2 => une seule nouvelle tentative",
      (isinstance(out, FakeAPIError), len(client.models.calls)), (True, 2))

out, waits, _ = run_call([E503(), E503(), "ok"], max_wait_s=10)
check("max_wait_s borne chaque attente", waits, [5, 10])

print("-- borne de temps du run")

saved_t0 = main._RUN_T0
main._RUN_T0 = saved_t0 - main.GEMINI_DEADLINE_S - 1
out, waits, client = run_call(["jamais"])
check("passe le delai du run, aucun appel ne demarre",
      (isinstance(out, main.GeminiDeadline), len(client.models.calls)), (True, 0))
main._RUN_T0 = saved_t0 - main.GEMINI_DEADLINE_S + 10  # 10 s restantes (le faux sleep ne les use pas)
out, waits, client = run_call([E503(), E503(), "ok"])
check("une attente plus longue que le temps restant n'est pas consentie",
      (isinstance(out, FakeAPIError), waits), (True, [5]))
main._RUN_T0 = saved_t0

print("-- recherche web : seuls les succes comptent")

_real_call = main.call_gemini


def fake_call_factory(outcomes):
    outcomes = list(outcomes)

    def fake(prompt, **kw):
        item = outcomes.pop(0)
        if isinstance(item, Exception):
            raise item
        return FakeResponse(item)

    return fake


main.call_gemini = fake_call_factory([E400() for _ in range(5)])
buf = io.StringIO()
with contextlib.redirect_stdout(buf):
    results, web_failures = main.web_search_ai_news()
log = buf.getvalue()
check("5 echecs => aucun resultat", results, [])
check("... 5 requetes en echec, dont 4 sautees (meme cause)",
      (len(web_failures), sum(1 for _, w in web_failures if "même cause" in w)), (5, 4))
check("... le journal dit 0/5, pas « 5 recherches completees »",
      ("0/5 recherches web réussies" in log, "complétées" in log), (True, False))

main.call_gemini = fake_call_factory([E503(), "  ", "resultat A", "resultat B", "resultat C"])
with contextlib.redirect_stdout(io.StringIO()):
    results, web_failures = main.web_search_ai_news()
check("un 503 isole n'arrete pas les suivantes", [r["result"] for r in results],
      ["resultat A", "resultat B", "resultat C"])
check("une reponse vide n'est pas un resultat", [w for _, w in web_failures][1], "réponse vide")
check("aucun resultat ne contient un message d'erreur",
      any("Erreur" in r["result"] or "503" in r["result"] for r in results), False)
main.call_gemini = _real_call

print("-- brief : jamais un message d'erreur, jamais une reponse vide")

ARTICLES = [{"source": "S", "section": "llm", "title": "T", "date": "24/11 06:00",
             "summary": "resume", "link": "https://example.com/a"}]
prompt = main.build_brief_prompt(ARTICLES, [], "mardi 24 novembre 2026")
check("sans recherche web, le prompt le dit au lieu d'inventer",
      "aucune recherche web disponible" in prompt, True)
check("... et annonce 0 recherche", "+ 0 recherches web" in prompt, True)
prompt = main.build_brief_prompt(ARTICLES, [{"query": "Q1", "result": "R1"}], "mardi")
check("avec une recherche reussie, elle est dans le prompt", "[WEB SEARCH] Q1\nR1" in prompt, True)

VALID = "<div class=\"macro-block\"><p class=\"macro-text\">" + "Analyse. " * 80 + "</p></div>"
check("un brief valide passe tel quel", main.clean_brief_html(VALID), VALID)
check("des backticks autour sont retires", main.clean_brief_html("```html\n" + VALID + "\n```"), VALID)
check("un message d'erreur est rejete",
      main.clean_brief_html("<p>Erreur de génération : 503 UNAVAILABLE. " + "x" * 600 + "</p>"), None)
check("une reponse trop courte est rejetee", main.clean_brief_html("<p>Brief non généré.</p>"), None)
check("une reponse sans HTML est rejetee", main.clean_brief_html("texte " * 200), None)
check("une reponse vide est rejetee", main.clean_brief_html(None), None)

main.call_gemini = fake_call_factory([E503()])
raised = None
try:
    main.generate_brief(ARTICLES, [])
except Exception as e:  # noqa: BLE001
    raised = e
check("Gemini en echec => generate_brief leve (rien a enregistrer)", isinstance(raised, FakeAPIError), True)
main.call_gemini = fake_call_factory(["<p>court</p>"])
raised = None
try:
    main.generate_brief(ARTICLES, [])
except Exception as e:  # noqa: BLE001
    raised = e
check("reponse inexploitable => generate_brief leve", isinstance(raised, ValueError), True)
main.call_gemini = _real_call

print()
if failures:
    print(f"{failures} echec(s)")
    sys.exit(1)
print("Tous les checks passent.")
