"""Un flux RSS mort doit se voir, sans emporter la récolte du jour avec lui,
et une indisponibilité passagère ne doit plus rougir le run.

Trois pièges, l'un après l'autre.

1. `feedparser.parse()` ne lève JAMAIS d'exception sur un 404, un 410, un
   domaine disparu ou une redirection vers une page HTML. Il rend un objet
   parfaitement normal avec `bozo=1` et `entries == []`. Le `try/except` qui
   entourait la boucle de `fetch_recent_articles` était donc inatteignable pour
   le cas le plus fréquent, et un flux qui déménageait disparaissait en silence :
   16 des 43 sources déclarées ne produisaient plus rien le 2026-08-17 sans
   qu'aucun run n'ait jamais signalé quoi que ce soit.

2. Le garde-fou écrit ce jour-là levait au step 2/9 alors que la persistance
   venait plus loin, et son socle (`MAX_DEAD_FEEDS = 16`) avait été mesuré en
   local quand le runner en voyait 17 : il a jeté quatre récoltes complètes,
   dont 53 articles valides le 2026-08-21. Un compteur ne distingue pas non plus
   « 17 morts dont les 17 connus » de « 17 morts dont 3 nouveaux ».

3. Le garde-fou suivant traitait TOUT flux muet comme une régression : un 429
   quotidien de VentureBeat, le « 0 entrée » d'arXiv le week-end, trois jours de
   403 chez Finextra. Les 30 runs du 2026-10-26 au 2026-11-24 sont tous sortis
   rouges, et le rouge ne voulait plus rien dire. Indisponible n'est pas mort.

D'où ce que ce fichier vérifie : la collecte ne lève plus, chaque échec porte
une nature (mort ou indisponible), le verdict est rendu par une fonction pure
(`pipeline_verdict`) que `main()` appelle tout à la fin, et les assertions
portent sur le COMPORTEMENT, jamais sur la valeur du socle : un test qui grave
« la constante vaut 16 » ne détecte rien, il empêche seulement de la corriger.

Aucun accès réseau : feedparser est neutralisé.

Run: python tests/test_rss_dead_feeds.py
"""
import contextlib
import inspect
import io
import os
import socket
import sys
import urllib.error
from datetime import date
from pathlib import Path

if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")

for var in ("GEMINI_API_KEY", "SUPABASE_URL", "SUPABASE_SERVICE_KEY"):
    os.environ.setdefault(var, "test")

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

# main.py tire google.genai et feedparser au chargement. `classify_feed` et
# `pipeline_verdict` sont de la logique pure qui n'a besoin ni de l'un ni de
# l'autre, et la CI n'installe que `requests` pour les tests Python : on
# neutralise les imports plutôt que d'alourdir le job. Même motif que
# tests/test_jp_vocab.py.
import types  # noqa: E402

if "google" not in sys.modules:
    google = types.ModuleType("google")
    genai = types.ModuleType("google.genai")
    genai.Client = object
    # main.py fait aussi `from google.genai import types as genai_types` :
    # le sous-module doit exister dans sys.modules, pas seulement l'attribut.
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

main.ANNOTATE = False  # pas d'annotations GitHub depuis les tests, même en CI

failures = 0


def check(name, got, expected):
    global failures
    if got != expected:
        print(f"  FAIL {name}\n       attendu: {expected!r}\n       obtenu : {got!r}")
        failures += 1
    else:
        print(f"  ok   {name}")


class FakeFeed:
    """Reproduit ce que feedparser rend vraiment, y compris sur un flux mort."""

    def __init__(self, entries=(), status=None, bozo_exception=None):
        self.entries = list(entries)
        if status is not None:
            self.status = status
        if bozo_exception is not None:
            self.bozo_exception = bozo_exception


DEAD, TRANSIENT = main.KIND_DEAD, main.KIND_TRANSIENT

print("-- flux sain")

check("200 avec des entrees => pas d'echec",
      main.classify_feed(FakeFeed(entries=[{"title": "a"}], status=200)), None)
check("un flux sans attribut status mais avec des entrees passe",
      main.feed_failure(FakeFeed(entries=[{"title": "a"}])), None)

print("-- flux reellement mort : le cas que le try/except ne pouvait pas voir")

# feedparser rend un objet NORMAL ici : pas d'exception, juste entries vide.
for status in (404, 410, 400, 402, 451):
    check(f"HTTP {status} => mort",
          main.classify_feed(FakeFeed(entries=[], status=status)), (f"HTTP {status}", DEAD))
check("feed_failure garde son contrat (la raison seule)",
      main.feed_failure(FakeFeed(entries=[], status=404)), "HTTP 404")

why, kind = main.classify_feed(FakeFeed(
    entries=[], status=200,
    bozo_exception="text/html; charset=utf-8 is not an XML media type"))
check("redirection vers du HTML (200, 0 entree) => mort", kind, DEAD)
check("... dite XML invalide, avec le diagnostic",
      why, "XML invalide (text/html; charset=utf-8 is not an XML media type)")
check("XML mal forme => mort",
      main.classify_feed(FakeFeed(entries=[], status=200,
                                  bozo_exception="not well-formed (invalid token)"))[1], DEAD)

# Un flux qui redirige en 404 vers une page d'erreur contenant du XML parasite
# ne doit pas passer pour vivant sous pretexte que feedparser a extrait
# quelque chose : le statut tranche en premier.
check("HTTP 404 prime sur des entrees residuelles",
      main.classify_feed(FakeFeed(entries=[{"title": "404 Not Found"}], status=404)),
      ("HTTP 404", DEAD))

print("-- indisponible aujourd'hui : signale, pas mort")

for status in (429, 500, 502, 503, 504, 520, 401, 403, 408):
    check(f"HTTP {status} => indisponible",
          main.classify_feed(FakeFeed(entries=[], status=status)), (f"HTTP {status}", TRANSIENT))


class FakePage:
    def __init__(self, status):
        self.status_code = status

    def __enter__(self):
        return self

    def __exit__(self, *exc):
        return False


def redirected(status, landing):
    """Flux redirigé : feedparser garde le code de la redirection, pas celui de l'arrivée."""
    feed = FakeFeed(entries=[], status=status, bozo_exception=ValueError("not well-formed"))
    feed.href = "https://exemple.fr/arrivee"

    def get(url, **kw):
        if isinstance(landing, Exception):
            raise landing
        return FakePage(landing)

    saved, main.feedparser.USER_AGENT = main.requests.get, "test"
    main.requests.get = get
    try:
        return main.classify_feed(feed)
    finally:
        main.requests.get = saved


check("redirige vers un 403 => indisponible, pas mort", redirected(301, 403), ("HTTP 403", TRANSIENT))
check("redirige vers un 404 => mort", redirected(302, 404), ("HTTP 404", DEAD))
check("redirige vers une page HTML => mort", redirected(301, 200)[1], DEAD)
check("arrivee injoignable => indisponible", redirected(301, main.requests.ConnectionError("reset"))[1], TRANSIENT)
check("0 entree sans diagnostic (arXiv le week-end) => indisponible",
      main.classify_feed(FakeFeed(entries=[], status=200)), ("0 entrée", TRANSIENT))


class CharacterEncodingOverride(Exception):
    """Simple avis de feedparser : encodage declare different de l'en-tete HTTP."""


check("0 entree avec un simple avis d'encodage => indisponible, pas XML invalide",
      main.classify_feed(FakeFeed(entries=[], status=200,
                                  bozo_exception=CharacterEncodingOverride("document declared as us-ascii"))),
      ("0 entrée", TRANSIENT))
check("delai de connexion (URLError) => indisponible",
      main.classify_feed(FakeFeed(entries=[], bozo_exception=urllib.error.URLError("timed out")))[1],
      TRANSIENT)
check("DNS introuvable => indisponible (un domaine perdu se lit a la date du dernier article)",
      main.classify_feed(FakeFeed(entries=[], bozo_exception=socket.gaierror(-2, "Name or service not known")))[1],
      TRANSIENT)
check("lecture coupee levee par feedparser => indisponible",
      main.exception_issue(TimeoutError("The read operation timed out"))[1], TRANSIENT)
check("exception inattendue levee par feedparser => mort, nommee",
      main.exception_issue(ValueError("bad"))[0].startswith("erreur (ValueError"), True)

print("-- la nature se deduit aussi de la raison seule (tuples a 3 elements)")

for why, kind in (("HTTP 429", TRANSIENT), ("HTTP 503", TRANSIENT), ("HTTP 403", TRANSIENT),
                  ("HTTP 404", DEAD), ("HTTP 410", DEAD), ("0 entrée", TRANSIENT),
                  ("0 entrée (text/html; charset=utf-8 is not an XML media type)", DEAD),
                  ("0 entrée (<urlopen error timed out>)", TRANSIENT),
                  ("réseau (timed out)", TRANSIENT), ("XML invalide (x)", DEAD)):
    check(f"reason_kind({why!r})", main.reason_kind(why), kind)

print("-- la collecte ne leve JAMAIS, quoi qu'elle trouve")

# Le coeur de la regression du 2026-08-21 : `fetch_recent_articles` levait au
# step 2/9 alors que les ecritures Supabase venaient apres. Detecter n'est pas
# avorter : elle doit rendre (articles, problemes) et laisser main() trancher
# apres avoir tout persiste.

seen_timeouts = []


def fake_parse_factory(alive_urls=(), raising_urls=(), status=404):
    """Un feedparser.parse hors-ligne : vivant pour alive_urls, mort sinon."""
    alive, raising = set(alive_urls), set(raising_urls)

    def parse(url, *a, **k):
        seen_timeouts.append(socket.getdefaulttimeout())
        if url in raising:
            raise TimeoutError("The read operation timed out")
        if url in alive:
            return FakeFeed(entries=[{"title": "vivant", "link": "http://x",
                                      "summary": "s"}], status=200)
        return FakeFeed(entries=[], status=status)

    return parse


def collect():
    """Appelle la collecte en avalant ses 43 lignes [DEAD], illisibles ici."""
    with contextlib.redirect_stdout(io.StringIO()):
        return main.fetch_recent_articles()


_real_parse = main.feedparser.parse
_timeout_before = socket.getdefaulttimeout()
try:
    main.feedparser.parse = fake_parse_factory()  # 100 % de flux morts
    raised = None
    try:
        articles, issues = collect()
    except Exception as e:  # noqa: BLE001 (c'est precisement ce qu'on interdit)
        raised = f"{type(e).__name__}: {e}"
        articles, issues = None, None
    check("43 flux morts sur 43 ne font pas lever la collecte", raised, None)
    check("elle rend une liste d'articles vide", articles, [])
    check("elle rend un probleme par flux declare", len(issues or []), len(main.RSS_FEEDS))
    check("chaque probleme est (section, nom, raison, nature)",
          all(isinstance(t, main.FeedIssue) and t.kind in (DEAD, TRANSIENT)
              for t in (issues or [])), True)
    check("un 404 partout => tous morts", {t.kind for t in (issues or [])}, {DEAD})

    # Cas mixte : un seul flux vivant, la collecte doit quand meme rendre ses
    # articles au lieu de tout jeter a cause des 42 autres.
    main.feedparser.parse = fake_parse_factory([main.RSS_FEEDS[0][1]])
    articles, issues = collect()
    check("un flux vivant parmi des morts rend quand meme ses articles",
          len(articles) >= 1, True)
    check("et les morts restent comptes", len(issues), len(main.RSS_FEEDS) - 1)

    # Un flux qui pend : feedparser leve un TimeoutError a la lecture.
    seen_timeouts.clear()
    main.feedparser.parse = fake_parse_factory([u for _, u, _ in main.RSS_FEEDS[1:]],
                                               raising_urls=[main.RSS_FEEDS[0][1]])
    articles, issues = collect()
    check("un flux qui pend ne fait pas lever la collecte", len(articles) > 0, True)
    check("... et il est classe indisponible", [t.kind for t in issues], [TRANSIENT])
    check("la collecte pose un delai par socket", set(seen_timeouts), {main.FEED_TIMEOUT_S})
    check("... et rend le delai d'origine ensuite", socket.getdefaulttimeout(), _timeout_before)
finally:
    main.feedparser.parse = _real_parse

print("-- le verdict : socle nomme, pas compteur")

SOCLE = {"tools/Arize Blog", "energy/Utility Dive"}
DEAD_SOCLE = [("tools", "Arize Blog", "HTTP 404"),
              ("energy", "Utility Dive", "0 entrée")]
OK_COUNT = main.MIN_ARTICLES + 20
TODAY = date(2026, 11, 24)


def verdict(article_count, issues, known=SOCLE, **kw):
    return main.pipeline_verdict(article_count, issues, known=known, today=TODAY, **kw)


code, messages = verdict(OK_COUNT, DEAD_SOCLE)
check("problemes == socle connu => pas d'echec", code, 0)
check("problemes == socle connu => rien a signaler", messages, [])

code, messages = verdict(OK_COUNT, DEAD_SOCLE + [("llm", "Import AI", "HTTP 404")])
check("un mort de plus => echec", code, 1)
check("et le message NOMME le nouveau mort",
      any("llm/Import AI" in m for m in messages), True)
check("avec sa raison, pour ne pas avoir a rouvrir le log",
      any("HTTP 404" in m for m in messages), True)
check("sans accuser les morts deja connus",
      any("tools/Arize Blog" in m for m in messages if m.startswith("[ÉCHEC]")), False)

code, messages = verdict(OK_COUNT, DEAD_SOCLE[:1])
check("problemes == socle - un nom => pas d'echec", code, 0)
check("mais on invite a nettoyer l'ensemble",
      any("KNOWN_DEAD_FEEDS" in m and "energy/Utility Dive" in m for m in messages),
      True)

print("-- le verdict : indisponible n'est pas mort")

code, messages = verdict(OK_COUNT, [main.FeedIssue("biz", "VentureBeat AI", "HTTP 429", TRANSIENT)],
                         known=set())
check("un 429 seul => vert", code, 0)
check("... mais il est dit, en avertissement",
      [m for m in messages if "biz/VentureBeat AI" in m and m.startswith("[AVERT]")] != [], True)
check("... et jamais en echec", any(m.startswith("[ÉCHEC]") for m in messages), False)

code, messages = verdict(OK_COUNT, [main.FeedIssue("biz", "VentureBeat AI", "HTTP 429", TRANSIENT)],
                         known=set(), last_seen={"biz/VentureBeat AI": "2026-08-27"})
check("une indisponibilite chronique reste verte", code, 0)
check("... mais l'avertissement donne la date du dernier article",
      any("2026-08-27" in m and "89 j" in m for m in messages), True)
check("... et invite a remplacer la source",
      any("remplace la source" in m for m in messages), True)

code, messages = verdict(OK_COUNT, [main.FeedIssue("papers", "Arxiv CS.AI", "0 entrée", TRANSIENT)],
                         known=set(), last_seen={"papers/Arxiv CS.AI": "2026-11-21"})
check("un creux de 3 jours n'invite a rien remplacer",
      any("remplace la source" in m for m in messages), False)

code, messages = verdict(OK_COUNT, [main.FeedIssue("biz", "VentureBeat AI", "HTTP 429", TRANSIENT)],
                         known={"biz/VentureBeat AI"})
check("une cle du socle fait taire aussi l'indisponible", (code, messages), (0, []))

code, messages = verdict(OK_COUNT, [main.FeedIssue("biz", "VentureBeat AI", "HTTP 429", TRANSIENT),
                                    main.FeedIssue("llm", "Import AI", "HTTP 404", DEAD)],
                         known=set())
check("mort + indisponible => echec", code, 1)
check("... l'echec ne nomme que le mort",
      [("llm/Import AI" in m, "VentureBeat" in m) for m in messages if m.startswith("[ÉCHEC]")],
      [(True, False)])

# Rejeu des 30 derniers runs du runner (2026-10-26 au 2026-11-24) : tous sont
# sortis rouges pour ces seules raisons. Ils doivent tous sortir verts.
RUNNER_DAYS = [
    [("biz", "VentureBeat AI", "HTTP 429")],
    [("biz", "VentureBeat AI", "HTTP 429"), ("papers", "Arxiv CS.AI", "0 entrée"),
     ("papers", "Arxiv CS.LG", "0 entrée")],
    [("tools", "W&B Fully Connected", "0 entrée"), ("biz", "VentureBeat AI", "HTTP 429")],
    [("finserv", "Finextra AI", "HTTP 403"), ("biz", "VentureBeat AI", "HTTP 429")],
    [("claude", "Anthropic Skills", "HTTP 504"), ("biz", "VentureBeat AI", "HTTP 429")],
]
check("les 30 runs rouges du runner sortent verts",
      [verdict(OK_COUNT, day, known=set())[0] for day in RUNNER_DAYS], [0] * len(RUNNER_DAYS))

print("-- le verdict : plancher de collecte")

code, messages = verdict(main.MIN_ARTICLES - 1, DEAD_SOCLE)
check("moins de MIN_ARTICLES => echec", code, 1)
check("avec le message de panne de collecte",
      any("Panne de collecte" in m for m in messages), True)

check("exactement MIN_ARTICLES passe",
      verdict(main.MIN_ARTICLES, DEAD_SOCLE)[0], 0)

# Les deux causes sont independantes : une collecte a plat le jour ou une source
# meurt doit rapporter les DEUX, pas la premiere rencontree.
code, messages = verdict(0, DEAD_SOCLE + [("llm", "Import AI", "HTTP 404")])
check("panne + regression => echec", code, 1)
check("panne + regression => les deux causes sont dites",
      (any("Panne de collecte" in m for m in messages),
       any("llm/Import AI" in m for m in messages)), (True, True))

print("-- le verdict : etapes")

code, messages = verdict(OK_COUNT, [], failures=[("Sauvegarde des articles", "HTTP 503")])
check("etape bloquante en echec => rouge", code, 1)
check("... et nommee", any("Sauvegarde des articles" in m and m.startswith("[ÉCHEC]")
                           for m in messages), True)

code, messages = verdict(OK_COUNT, [], warnings=[("Mail de notification", "535 refusé"),
                                                 ("Brief du jour", "503 UNAVAILABLE")])
check("etapes non bloquantes en echec => vert", code, 0)
check("... mais dites", any("Mail de notification" in m and "Brief du jour" in m
                            for m in messages if m.startswith("[AVERT]")), True)

print("-- le verdict est imprime, et rendu APRES les ecritures")

# La glue : main() doit propager le code de sortie ET dire pourquoi. Un verdict
# qui rougit sans nommer la cause renvoie a la lecture de 43 lignes de log.
buf = io.StringIO()
with contextlib.redirect_stdout(buf):
    code = main.report_verdict(0, [])
printed = buf.getvalue()
check("report_verdict rend le code de sortie", code, 1)
check("report_verdict imprime la cause", "Panne de collecte" in printed, True)

# L'ordre exact des etapes est verifie en executant main() dans
# tests/test_main_run.py ; ici, un garde-fou de lecture sur le source.
src_main = inspect.getsource(main.main)
check("la sauvegarde suit la collecte",
      src_main.index("fetch_recent_articles") < src_main.index("save_to_supabase"), True)
for gemini_step in ("web_search_ai_news", "generate_brief", "search_rte_articles",
                    "write_wiki_fiches"):
    check(f"la sauvegarde precede {gemini_step}",
          src_main.index("save_to_supabase") < src_main.index(gemini_step), True)
check("le verdict final vient apres le mail",
      src_main.index("send_notification_email") < src_main.rindex("report_verdict("), True)

print("-- le socle par defaut")

check("KNOWN_DEAD_FEEDS est un ensemble de cles",
      isinstance(main.KNOWN_DEAD_FEEDS, set), True)
check("toutes ses cles sont au format section/nom",
      all(isinstance(k, str) and "/" in k for k in main.KNOWN_DEAD_FEEDS), True)
check("MIN_ARTICLES est un entier strictement positif",
      isinstance(main.MIN_ARTICLES, int) and main.MIN_ARTICLES > 0, True)
check("un run parfait (rien de mort, assez d'articles) sort vert",
      main.pipeline_verdict(OK_COUNT, []), (0, []))

# Le socle par defaut ne se remplit QUE depuis le log d'un run reel sur le
# runner (cf. le commentaire de calibration dans main.py). On verifie donc
# seulement qu'il reste coherent avec RSS_FEEDS : une cle qui ne correspond a
# aucun flux declare est un residu qui masquerait une vraie mort.
declared = {main.dead_feed_key(s, n) for n, _, s in main.RSS_FEEDS}
check("aucune cle orpheline dans le socle",
      sorted(main.KNOWN_DEAD_FEEDS - declared), [])

print("-- forme de RSS_FEEDS")

SECTIONS = {"claude", "updates", "llm", "agents", "finserv",
            "papers", "tools", "biz", "reg", "energy"}

check("chaque entree est un triplet de chaines non vides",
      all(isinstance(f, tuple) and len(f) == 3
          and all(isinstance(x, str) and x.strip() for x in f)
          for f in main.RSS_FEEDS), True)

check("toutes les URL sont en https",
      sorted(u for _, u, _ in main.RSS_FEEDS if not u.startswith("https://")), [])

urls = [u for _, u, _ in main.RSS_FEEDS]
check("aucun doublon d'URL",
      sorted(u for u in set(urls) if urls.count(u) > 1), [])

keys = [main.dead_feed_key(s, n) for n, _, s in main.RSS_FEEDS]
check("aucun doublon de cle section/nom",
      sorted(k for k in set(keys) if keys.count(k) > 1), [])

# Une section inconnue n'echoue pas a la collecte : elle traverse jusqu'a
# Supabase puis n'apparait dans aucun onglet, faute d'entree dans FEEDS
# (cockpit/lib/data-loader.js). En ajouter une doit etre delibere, des deux
# cotes.
check("aucune section inconnue du cockpit",
      sorted({s for _, _, s in main.RSS_FEEDS} - SECTIONS), [])

print()
if failures:
    print(f"{failures} echec(s)")
    sys.exit(1)
print("Tous les checks passent.")
