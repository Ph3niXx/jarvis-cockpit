#!/usr/bin/env python3
"""Les pannes des collectes RSS (sport, gaming, anime, actualités) se voient.

Elles sortaient vertes quoi qu'il arrive : toutes les sources en 404, la base qui
refuse tout, IGN muet trois semaines. Aucun accès réseau.

Run: python tests/test_feed_health.py
"""
import contextlib
import io
import os
import sys
import types
from datetime import datetime, timedelta, timezone
from pathlib import Path

if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")

# La CI n'installe que requests et pyyaml.
if "feedparser" not in sys.modules:
    sys.modules["feedparser"] = types.ModuleType("feedparser")

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "pipelines"))
import anime_sync  # noqa: E402
import gaming_sync  # noqa: E402
import news_sync  # noqa: E402
import sport_sync  # noqa: E402

failures = 0


def check(name, got, expected):
    global failures
    if got != expected:
        failures += 1
        print(f"FAIL {name}\n  attendu : {expected!r}\n  obtenu  : {got!r}")
    else:
        print(f"ok   {name}")


requests = anime_sync.requests
os.environ.update(SUPABASE_URL="https://base.test", SUPABASE_SERVICE_KEY="test")
sys.argv = ["collecte"]
sys.modules["feedparser"].parse = lambda content: types.SimpleNamespace(
    entries=[] if content == b"vide" else [{"link": "https://a.test/1", "title": "Un article", "summary": "Texte."}])


class Reply:
    def __init__(self, status=200, body=None, content=b"plein"):
        self.status_code, self.body, self.content, self.text = status, body, content, ""
        self.headers = {"Content-Range": "*/7"}

    def raise_for_status(self):
        if self.status_code >= 400:
            raise requests.HTTPError(f"{self.status_code}", response=self)

    def json(self):
        return self.body


def page(media):
    return {"data": {"Page": {"media": media}}}


def ago(days):
    return (datetime.now(timezone.utc).date() - timedelta(days=days)).isoformat()


PURGED = []


def run(sync, feeds=None, post=201, seen=0, anilist=None, purge=204):
    """Un passage. `feeds` : réponse par source ; `seen` : âge du dernier article en base."""
    names = ("Alpha", "Bêta")
    sync.RSS_FEEDS = [(n, f"https://{n}.test", "released") for n in names]
    asked, pauses = [], []

    def get(url, **kw):
        asked.append(url)
        if "base.test" in url:
            age = seen.get(kw["params"]["source"][3:], 0) if isinstance(seen, dict) else seen
            return Reply(body=[] if age is None else [{"fetch_date": ago(age)}])
        return next(((feeds or {}).get(n) for n in names if n in url), None) or Reply()

    def send(url, **kw):
        if "anilist" not in url:
            return Reply(post)
        asked.append(url)
        return anilist or Reply(body=page([{"siteUrl": "https://anilist.test/1", "title": {"romaji": "Une œuvre"}}]))

    def delete(url, **kw):
        PURGED.append((url.rsplit("/", 1)[-1], kw["params"]))
        return Reply(purge)

    saved = requests.get, requests.post, requests.delete, sync.time.sleep
    requests.get, requests.post, requests.delete, sync.time.sleep = get, send, delete, pauses.append
    out = io.StringIO()
    try:
        with contextlib.redirect_stdout(out):
            code = sync.main()
    finally:
        requests.get, requests.post, requests.delete, sync.time.sleep = saved
    said = [line for line in out.getvalue().splitlines() if line.startswith("::")]
    return code, said, [p for p in pauses if p > 1], sum("anilist" in u for u in asked)


for sync in (anime_sync, gaming_sync, news_sync, sport_sync):
    name = sync.__name__
    check(f"{name} : tout va bien, rien à dire", run(sync)[:2], (0, []))
    check(f"{name} : retire ce qui est reçu et publié il y a plus de six mois, jamais sans borne", PURGED[-1],
          (sync.HEALTH.table, {"fetch_date": f"lt.{ago(180)}", "or": f"(date_published.is.null,date_published.lt.{ago(180)})"}))
    code, said, *_ = run(sync, purge=500)
    check(f"{name} : une purge refusée s'annonce, sans rougir", (code, len(said), "HTTP 500" in said[0]), (0, 1, True))
    code, said, *_ = run(sync, {"Alpha": Reply(403)})
    check(f"{name} : une source refusée s'annonce, sans rougir", (code, len(said), "Alpha : HTTP 403" in said[0]), (0, 1, True))
    code, said, *_ = run(sync, {"Alpha": Reply(404), "Bêta": Reply(content=b"vide")})
    check(f"{name} : aucune source ne répond, rouge", (code, said[-1][:9], "aucune entrée lisible" in said[1]), (1, "::error::", True))
    code, said, *_ = run(sync, post=401)
    check(f"{name} : la base refuse, rouge", (code, "HTTP 401" in said[-1]), (1, True))
    code, said, *_ = run(sync, seen={"Bêta": 20})
    check(f"{name} : une source muette depuis vingt jours s'annonce", (code, len(said), "Bêta : répond, mais rien de neuf" in said[0], "il y a 20 j" in said[0]), (0, 1, True, True))
    check(f"{name} : une source jamais lue aussi", "aucun article en base" in run(sync, seen={"Bêta": None})[1][0], True)

code, said, pauses, tries = run(anime_sync, anilist=Reply(504), seen=0)
check("AniList en panne : trois essais, puis un avertissement qui date l'agenda", (code, tries, pauses, "HTTP 504" in said[0] and ago(0) in said[0]), (0, 3, [5, 15], True))
code, said, pauses, tries = run(anime_sync, anilist=Reply(400))
check("AniList refuse : inutile d'insister", (tries, pauses, "HTTP 400" in said[0]), (1, [], True))
check("AniList ne rend aucune œuvre : cela se dit", "aucune œuvre rendue" in run(anime_sync, anilist=Reply(body=page([])))[1][0], True)

print()
if failures:
    print(f"{failures} echec(s)")
    sys.exit(1)
print("Tous les checks passent.")
