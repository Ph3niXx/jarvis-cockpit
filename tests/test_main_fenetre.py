"""Ce que main.py retient d'un flux, et ce qu'il en donne au brief.

Une seule fenêtre de 36 h, comptée depuis la date annoncée, perdait sans un mot
tout billet daté à minuit et mis en ligne dans la journée : au passage du
lendemain midi, il était déjà trop vieux. Le blog de Claude est resté à 0 article
tout novembre, et 115 jours de silence d'AINews ne se voyaient nulle part.

Aucun accès réseau.

Run: python tests/test_main_fenetre.py
"""
import contextlib
import io
import os
import sys
import types
from datetime import date, datetime, timedelta, timezone
from pathlib import Path

if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")

for var in ("GEMINI_API_KEY", "SUPABASE_URL", "SUPABASE_SERVICE_KEY"):
    os.environ.setdefault(var, "test")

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


NOW = datetime.now(timezone.utc)


class Entry(dict):
    __getattr__ = dict.get


def collect(*ages, url="https://ex.test/feed"):
    """Un seul flux dont les billets ont ces âges, en heures. Rend (articles, problèmes, journal)."""
    entries = [Entry(title=f"Billet {i}", link=f"https://ex.test/{age}", summary="",
                     published_parsed=(NOW - timedelta(hours=age)).timetuple()) for i, age in enumerate(ages)]
    saved = main.RSS_FEEDS, main.feedparser.parse
    main.RSS_FEEDS = [("Flux", url, "claude")]
    main.feedparser.parse = lambda *a, **k: types.SimpleNamespace(entries=entries, bozo=0, status=200, href=url, headers={}, get=lambda k, d=None: {"entries": entries, "status": 200}.get(k, d))
    log = io.StringIO()
    try:
        with contextlib.redirect_stdout(log):
            articles, issues = main.fetch_recent_articles()
    finally:
        main.RSS_FEEDS, main.feedparser.parse = saved
    return articles, issues, log.getvalue()


print("-- la fenêtre")
articles, issues, _ = collect(2, 40, 100, 200)
check("un billet de 40 h ou de 4 jours est gardé, pas celui de 8 jours", [a["link"].rsplit("/", 1)[1] for a in articles], ["2", "40", "100"])
check("seul celui de moins de 36 h est « récent »", [a["recent"] for a in articles], [True, False, False])
check("quatre par flux, toujours", len(collect(1, 2, 3, 4, 5, 6)[0]), 4)

print("-- un flux muet")
articles, issues, log = collect(24 * 10, 24 * 20)
check("dix jours sans billet : le journal le dit, le verdict non", ("[MUET] claude/Flux : 2 entrées" in log, issues), (True, []))
articles, issues, log = collect(24 * 115)
code, said = main.pipeline_verdict(40, issues, known=set())
check("115 jours : un avertissement qui nomme le flux, jamais un rouge",
      (code, len(said), f"claude/Flux (dernier billet du {NOW - timedelta(days=115):%Y-%m-%d})" in said[0]), (0, 1, True))
check("une source assumée perdue se tait", main.pipeline_verdict(40, issues, known={"claude/Flux"}), (0, []))
check("arXiv du week-end : pas concerné", collect(24 * 115, url="https://arxiv.test/rss")[1], [])

print("-- le texte des résumés")
strip = main.strip_html
check("un « & » en fin de texte ne coupe rien",
      [strip(t) for t in ("Read the full Q&A", "New funding round for AT&T", "<p>Voir</p> https://ex.test/?a=1&b=2")],
      ["Read the full Q&A", "New funding round for AT&T", "Voir https://ex.test/?a=1&b=2"])
check("la signature WordPress s'en va, en fin de résumé",
      strip("<p>A real summary.</p><p>The post <a href='x'>Title</a> appeared first on <a href='y'>Towards Data Science</a>.</p>"), "A real summary.")
check("une phrase qui commence par « The post » reste", strip("The post office uses AI. It works."), "The post office uses AI. It works.")
check("l'en-tête d'arXiv s'en va", strip("arXiv:2612.01234v1 Announce Type: new Abstract: We show that."), "We show that.")

print("-- les liens du brief")
ARTICLES = [{"link": u} for u in ("https://a.test/un?utm=x&y=1", "https://b.test/deux/", "https://c.test/p?id=1", "https://c.test/p?id=2")]
links = lambda *urls: "".join(f'<a href="{u}" class="top-link" target="_blank">T</a>' for u in urls)
check("exact inchangé, approché réparé",
      main.repair_brief_links(links("https://a.test/un?utm=x&amp;y=1", "https://a.test/un", "https://b.test/deux"), ARTICLES),
      (links("https://a.test/un?utm=x&amp;y=1", "https://a.test/un?utm=x&amp;y=1", "https://b.test/deux/"), 0))
check("inconnu, ambigu ou laissé tel quel : le titre reste, sans lien",
      main.repair_brief_links(links("https://z.test/invente", "https://c.test/p", "URL_EXACTE"), ARTICLES),
      ('<a class="top-link" target="_blank">T</a>' * 3, 3))

print("-- recompter les semaines d'avant")
asked, real = [], main.refresh_week_signals
main.refresh_week_signals = lambda today=None: asked.append(today.isoformat())
try:
    main.recount_signals(3, today=date(2026, 12, 30))
finally:
    main.refresh_week_signals = real
check("les trois dimanches d'avant, du plus ancien au plus récent", asked, ["2026-12-13", "2026-12-20", "2026-12-27"])

print()
if failures:
    print(f"{failures} échec(s)")
    sys.exit(1)
print("Tous les checks passent.")
