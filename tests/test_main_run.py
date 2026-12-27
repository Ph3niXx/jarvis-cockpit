"""main() de bout en bout, sans réseau : l'ordre des étapes et le verdict.

Ce que le run du 2026-11-24 montrait encore : articles et brief écrits, puis
un login Gmail refusé faisait sortir le process en erreur avant le verdict, et
un 429 quotidien de VentureBeat suffisait à rougir le run. Le bandeau de santé
annonçait des « données figées » sur douze onglets alors qu'elles étaient du jour.

Ce fichier exécute main() avec chaque étape remplacée par un faux et vérifie :
la récolte part en base avant tout appel Gemini ; une panne Gemini ou un mail
refusé laissent le run vert ; un brief en échec n'est jamais enregistré ; une
étape interne en échec (articles, wiki, signaux) rougit le run sans empêcher
les suivantes ; seuls les articles NOUVEAUX nourrissent les compteurs du wiki.

Run: python tests/test_main_run.py
"""
import contextlib
import io
import os
import sys
import types
from pathlib import Path

if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")

for var in ("GEMINI_API_KEY", "SUPABASE_URL", "SUPABASE_SERVICE_KEY"):
    os.environ.setdefault(var, "test")
for var in ("GMAIL_ADDRESS", "GMAIL_APP_PASSWORD", "RECIPIENT_EMAIL"):
    os.environ.pop(var, None)

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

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


def article(i, title="Un article", summary=""):
    return {"source": "S", "title": title, "link": f"https://ex/{i}", "summary": summary,
            "date": "24/11 06:00", "date_iso": None, "section": "llm"}


ARTICLES = [article(1, "RAG in production"), article(2, "MCP servers")] + \
           [article(i) for i in range(3, 12)]
GEMINI_STEPS = {"web", "brief", "rte", "fiches"}


class Boom(Exception):
    def __init__(self, msg="503 UNAVAILABLE. high demand"):
        super().__init__(msg)


def run(**over):
    """Exécute main() avec des faux ; rend (code, journal, ordre des étapes, appels)."""
    calls, order = {}, []

    def step(name, value=None, exc=None):
        def fake(*args, **kw):
            order.append(name)
            calls.setdefault(name, []).append(args)
            if exc is not None:
                raise exc
            return value() if callable(value) else value
        return fake

    fakes = {
        "ping_supabase": step("ping", True),
        "fetch_recent_articles": step("fetch", (ARTICLES, [])),
        "save_to_supabase": step("save", main.SaveResult(len(ARTICLES), {a["link"] for a in ARTICLES}, [])),
        "update_wiki_mentions": step("wiki", 2),
        "refresh_week_signals": step("signals", {"rows": 5, "removed": 0, "articles": 40}),
        "web_search_ai_news": step("web", ([{"query": "q", "result": "r"}], [])),
        "generate_brief": step("brief", "<div>brief</div>"),
        "save_brief": step("save_brief", True),
        "search_rte_articles": step("rte", 3),
        "write_wiki_fiches": step("fiches", (["qlora"], [])),
        "send_notification_email": step("email", True),
        "last_article_dates": step("last_seen", {}),
    }
    for key, value in over.items():
        if key in fakes:
            name = {"ping_supabase": "ping", "fetch_recent_articles": "fetch",
                    "save_to_supabase": "save", "update_wiki_mentions": "wiki",
                    "refresh_week_signals": "signals", "web_search_ai_news": "web",
                    "generate_brief": "brief", "save_brief": "save_brief",
                    "search_rte_articles": "rte", "write_wiki_fiches": "fiches",
                    "send_notification_email": "email", "last_article_dates": "last_seen"}[key]
            fakes[key] = step(name, exc=value) if isinstance(value, Exception) else step(name, value)
    email_env = over.get("email_env", ("", "", ""))
    saved = {k: getattr(main, k) for k in fakes}
    saved_mail = (main.GMAIL_ADDRESS, main.GMAIL_APP_PWD, main.RECIPIENT_EMAIL)
    for k, v in fakes.items():
        setattr(main, k, v)
    main.GMAIL_ADDRESS, main.GMAIL_APP_PWD, main.RECIPIENT_EMAIL = email_env
    buf = io.StringIO()
    try:
        with contextlib.redirect_stdout(buf):
            code = main.main()
    finally:
        for k, v in saved.items():
            setattr(main, k, v)
        main.GMAIL_ADDRESS, main.GMAIL_APP_PWD, main.RECIPIENT_EMAIL = saved_mail
    return code, buf.getvalue(), order, calls


print("-- ce que lit le brief")
_late = {**article(90), "recent": False}
_seen = {**article(91), "recent": False}
_, _, _, calls = run(fetch_recent_articles=([_late, _seen] + ARTICLES, []),
                     save_to_supabase=main.SaveResult(13, {_late["link"]}, []))
check("le recent d'abord, puis le billet arrive en retard ; jamais celui deja servi",
      [a["link"] for a in calls["brief"][0][0]], [a["link"] for a in ARTICLES] + [_late["link"]])
check("le compte enregistre est celui que le brief a lu", calls["save_brief"][0][1], len(ARTICLES) + 1)

print("-- journee nominale")

code, log, order, calls = run()
check("vert", code, 0)
check("la sauvegarde suit immediatement la collecte", order[:3], ["ping", "fetch", "save"])
check("aucune etape Gemini avant la sauvegarde",
      any(s in GEMINI_STEPS for s in order[:order.index("save")]), False)
check("ordre complet (mail non configure => saute)", order,
      ["ping", "fetch", "save", "wiki", "signals", "web", "brief", "save_brief", "rte",
       "fiches", "last_seen"])
check("le saut du mail est dit", "Mail non configuré" in log, True)
check("le verdict est imprime en dernier", log.rstrip().splitlines()[-1], "Verdict : vert.")

print("-- Gemini en panne : le run reste vert, rien de faux n'est ecrit")

code, log, order, calls = run(
    web_search_ai_news=([], [("q1", "503 UNAVAILABLE : high demand"), ("q2", "réponse vide")]),
    generate_brief=Boom(), search_rte_articles=Boom(), write_wiki_fiches=Boom())
check("vert malgre quatre etapes Gemini en echec", code, 0)
check("le brief en echec n'est jamais enregistre", "save_brief" in order, False)
check("le journal dit que le dernier brief valide reste affiche",
      "le dernier brief valide reste affiché" in log, True)
check("les etapes degradees sont nommees dans le verdict",
      all(s in log for s in ("Recherche web", "Brief du jour", "Articles RTE", "Fiches du wiki")), True)
check("aucun « Erreur de generation » n'est produit", "Erreur de génération" in log, False)

print("-- refus definitif de Gemini (version d'API, cle, modele) : rouge, sans rien empecher")

code, log, order, calls = run(web_search_ai_news=(
    [], [("q1", "400 INVALID_ARGUMENT : Search as tool is not enabled"), ("q2", "sautée (même cause)")]))
check("recherches toutes refusees => rouge", (code, "Recherche web" in log), (1, True))
check("... et le brief est ecrit quand meme", "save_brief" in order, True)
code, log, order, calls = run(web_search_ai_news=(
    [{"query": "q", "result": "r"}], [("q2", "400 INVALID_ARGUMENT : trop long")]))
check("une seule recherche refusee => vert", code, 0)
code, log, order, calls = run(search_rte_articles=Boom("403 PERMISSION_DENIED"))
check("une etape refusee => rouge, nommee", (code, "Articles RTE" in log), (1, True))
code, log, order, calls = run(search_rte_articles=Boom("503 UNAVAILABLE"))
check("... mais un 503 reste un avertissement", code, 0)

print("-- mail")

code, log, order, calls = run(email_env=("a@ex", "pwd", "b@ex"),
                              send_notification_email=Boom("(535, b'Username and Password not accepted')"))
check("mail configure mais refuse => vert", code, 0)
check("... dit en avertissement", "[AVERT] Mail de notification" in log, True)
check("... et le verdict tombe quand meme", "Verdict : vert." in log, True)
code, log, order, calls = run(email_env=("a@ex", "pwd", "b@ex"))
check("mail configure et accepte => envoye", ("email" in order, code), (True, 0))

print("-- etapes internes : rouge, sans empecher la suite")

code, log, order, calls = run(save_to_supabase=main.SaveResult(11, set(), ["lot 1 refusé : HTTP 503"]))
check("articles refuses => rouge", code, 1)
check("... cause nommee", "Sauvegarde des articles" in log and "HTTP 503" in log, True)

code, log, order, calls = run(save_to_supabase=Boom("ConnectionError: supabase injoignable"))
check("sauvegarde qui leve => rouge", code, 1)
check("... et les etapes suivantes tournent quand meme", "brief" in order and "fiches" in order, True)

code, log, order, calls = run(refresh_week_signals=Boom("HTTP 500"))
check("signaux en echec => rouge", code, 1)
check("... mais le brief est genere et enregistre", ("brief" in order, "save_brief" in order), (True, True))

print("-- flux")

code, log, order, calls = run(fetch_recent_articles=(
    ARTICLES, [main.FeedIssue("biz", "VentureBeat AI", "HTTP 429", main.KIND_TRANSIENT)]))
check("un 429 => vert, et dit", (code, "VentureBeat AI" in log), (0, True))
check("... avec la date du dernier article cherchee", "last_seen" in order, True)
code, log, order, calls = run(fetch_recent_articles=(
    ARTICLES, [main.FeedIssue("llm", "Import AI", "HTTP 404", main.KIND_DEAD)]))
check("un 404 nouveau => rouge", code, 1)
code, log, order, calls = run(fetch_recent_articles=([], []))
check("aucun article => rouge (panne de collecte), rien n'est ecrit",
      (code, "save" in order), (1, False))

print("-- compteurs du wiki : seulement les articles inseres ce jour")

code, log, order, calls = run(save_to_supabase=main.SaveResult(len(ARTICLES), {"https://ex/1"}, []))
mentions = calls["wiki"][0][0]
check("seul l'article nouveau est compte",
      sorted((v["name"], v["count"]) for v in mentions.values()),
      [("RAG (Retrieval-Augmented Generation)", 1)])


class FakeResp:
    def __init__(self, status=201, payload=None, text=""):
        self.status_code, self._payload, self.text = status, payload, text
        self.ok = status < 400

    def json(self):
        if isinstance(self._payload, Exception):
            raise self._payload
        return self._payload


class FakeRequests:
    def __init__(self, responses):
        self.responses, self.calls = list(responses), []

    def post(self, url, **kw):
        self.calls.append((url, kw))
        return self.responses.pop(0)

    def get(self, url, **kw):
        self.calls.append((url, kw))
        return self.responses.pop(0)


print("-- sauvegarde des articles : ce que la base a vraiment insere")

many = [article(i) for i in range(1, 61)]  # 60 articles => 2 lots
fake = FakeRequests([FakeResp(201, [{"url": "https://ex/1"}, {"url": "https://ex/2"}]),
                     FakeResp(201, [])])
saved_req = main.requests
main.requests = fake
try:
    with contextlib.redirect_stdout(io.StringIO()) as out:
        result = main.save_to_supabase(many)
finally:
    main.requests = saved_req
url0, kw0 = fake.calls[0]
check("insertion sur conflit d'url ignore, lignes inserees rendues",
      (url0.endswith("/rest/v1/articles"), kw0["params"],
       kw0["headers"]["Prefer"]),
      (True, {"on_conflict": "url", "select": "url"},
       "resolution=ignore-duplicates,return=representation"))
check("deux lots de 50 au plus", [len(kw["json"]) for _, kw in fake.calls], [50, 10])
check("les URL inserees sont rendues (les doublons ignores n'y sont pas)",
      (result.sent, sorted(result.inserted), result.errors), (60, ["https://ex/1", "https://ex/2"], []))
check("le journal distingue acceptes et nouveaux", "60/60 articles acceptés par la base, dont 2 nouveau(x)"
      in out.getvalue(), True)
check("fetch_date du jour (UTC) et tags = section",
      (kw0["json"][0]["fetch_date"] == main.today_utc().isoformat(), kw0["json"][0]["tags"]), (True, ["llm"]))

fake = FakeRequests([FakeResp(201, [{"url": "https://ex/1"}]), FakeResp(503, None, "upstream down")])
main.requests = fake
try:
    with contextlib.redirect_stdout(io.StringIO()):
        result = main.save_to_supabase(many)
finally:
    main.requests = saved_req
check("un lot refuse est rapporte, sans perdre ce que l'autre a insere",
      (sorted(result.inserted), len(result.errors), "HTTP 503" in result.errors[0]),
      (["https://ex/1"], 1, True))

print("-- ping honnete")

for resp, expected in ((FakeResp(200, []), True), (FakeResp(401, None), False)):
    main.requests = FakeRequests([resp])
    try:
        with contextlib.redirect_stdout(io.StringIO()) as out:
            got = main.ping_supabase()
    finally:
        main.requests = saved_req
    check(f"ping HTTP {resp.status_code} => {expected}", got, expected)
    check(f"... sans pretendre avoir joint la base si {resp.status_code}",
          ("Supabase joint" in out.getvalue()), expected)

print("-- mail : delai de connexion et identifiants")

sent = {}


class FakeSMTP:
    def __init__(self, host, port, timeout=None):
        sent["conn"] = (host, port, timeout)

    def __enter__(self):
        return self

    def __exit__(self, *a):
        return False

    def login(self, user, pwd):
        sent["login"] = user

    def sendmail(self, frm, to, msg):
        sent["to"] = to


saved_smtp = main.smtplib.SMTP_SSL
saved_mail = (main.GMAIL_ADDRESS, main.GMAIL_APP_PWD, main.RECIPIENT_EMAIL)
main.smtplib.SMTP_SSL = FakeSMTP
main.GMAIL_ADDRESS, main.GMAIL_APP_PWD, main.RECIPIENT_EMAIL = "a@ex", "pwd", "b@ex"
try:
    with contextlib.redirect_stdout(io.StringIO()):
        main.send_notification_email(12, 3, 30)
finally:
    main.smtplib.SMTP_SSL = saved_smtp
    main.GMAIL_ADDRESS, main.GMAIL_APP_PWD, main.RECIPIENT_EMAIL = saved_mail
check("connexion SMTP bornee a 30 s", sent.get("conn"), ("smtp.gmail.com", 465, 30))
check("envoi au destinataire configure", (sent.get("login"), sent.get("to")), ("a@ex", "b@ex"))
check("sans les trois variables, le mail n'est pas configure", main.email_configured(), False)

print()
if failures:
    print(f"{failures} echec(s)")
    sys.exit(1)
print("Tous les checks passent.")
