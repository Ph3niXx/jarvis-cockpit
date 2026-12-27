#!/usr/bin/env python3
"""
Anime / Cinema / Series RSS + AniList upcoming -> Supabase.

Fetches:
- 11 FR+EN news feeds (AlloCiné, Première, Écran Large, Anime News Network,
  MyAnimeList, Deadline, Variety, Hollywood Reporter, IndieWire)
- AniList, the most awaited announced anime (title + studio + air date +
  synopsis + url)

Auto-categorises articles into released / upcoming / industry via
source + title regex. Upserts into anime_articles: an article is written
once, an announced anime is updated at every run.

Usage:
    python pipelines/anime_sync.py
    python pipelines/anime_sync.py --dry-run
"""

import os
import sys
import re
import time
from datetime import datetime, timezone
from html.parser import HTMLParser

import feedparser
import requests

from feed_health import FeedHealth, reason

# ---------------------------------------------------------------------------
# Feed sources
# ---------------------------------------------------------------------------

RSS_FEEDS = [
    # FR — cinéma + séries
    ("AlloCiné News",        "https://www.allocine.fr/rss/news.xml",           "released"),
    ("AlloCiné Cinéma",      "https://www.allocine.fr/rss/news-cine.xml",      "released"),
    ("AlloCiné Séries",      "https://www.allocine.fr/rss/news-series.xml",    "released"),
    ("Première",             "https://www.premiere.fr/rss.xml",                "released"),
    ("Écran Large",          "https://www.ecranlarge.com/feed",                "released"),

    # EN — anime
    ("Anime News Network",   "https://www.animenewsnetwork.com/all/rss.xml",   "released"),
    ("MyAnimeList",          "https://myanimelist.net/rss/news.xml",           "released"),

    # EN — industrie + box office
    ("Deadline",             "https://deadline.com/feed/",                      "industry"),
    ("Variety",              "https://variety.com/feed/",                       "industry"),
    ("Hollywood Reporter",   "https://www.hollywoodreporter.com/feed/",         "industry"),
    ("IndieWire",            "https://www.indiewire.com/feed/",                 "industry"),
]

# AniList, et non plus Jikan (MyAnimeList), que les machines de GitHub ne joignent
# plus depuis juillet 2026 : le suivi de la Médiathèque passe déjà par lui.
ANILIST_URL = "https://graphql.anilist.co"
ANILIST_PAUSES = (5, 15)
UPCOMING_LIMIT = 25  # les plus attendues
ANILIST_QUERY = """query ($n: Int) { Page(perPage: $n) {
  media(type: ANIME, status: NOT_YET_RELEASED, sort: POPULARITY_DESC, isAdult: false) {
    siteUrl format title { romaji english } startDate { year month day }
    description(asHtml: false) studios(isMain: true) { nodes { name } }
  } } }"""
SYNOPSIS_MAX = 320

MAX_ARTICLES_PER_FEED = 12
REQUEST_TIMEOUT = 15
HEALTH = FeedHealth("anime_articles")
USER_AGENT = "Mozilla/5.0 (compatible; AI-Cockpit-Anime/1.0; +https://github.com/)"


# ---------------------------------------------------------------------------
# Category detection (regex on title+summary)
# ---------------------------------------------------------------------------

CATEGORY_PATTERNS = [
    ("industry", re.compile(
        r"\b(acquires?|acquired|acquisition|merger|merges?|"
        r"layoff|layoffs|licenciements?|box office|box-office|"
        r"earnings|revenue|quarterly|ipo|funding|investment|"
        r"disney|warner bros|paramount|universal|a24|netflix|"
        r"crunchyroll|sony pictures|amazon mgm|apple tv|"
        r"ratings?|viewership|streaming wars|"
        r"ceo|executive|resigns?|stepping down|"
        r"racheté|rachat|fusion|fermeture studio|"
        r"audiences?|parts de marché|chiffre d'affaires)\b", re.I)),
    ("upcoming", re.compile(
        r"\b(announced|announcement|reveal(ed|s)?|coming (soon|to|in)|"
        r"release date|premieres? (on|in)|delayed|pushed back|"
        r"first look|trailer|teaser|premier aperçu|"
        r"annonce|annonc(é|ée|és)|sortie prévue|révélé|"
        r"à venir|prévu pour|attendu en|présent(é|e|ation)|"
        r"cast(ing)?|greenlit|green-lit|renewed for|"
        r"season \d+ (premiere|confirmed|announced|renewed)|"
        r"upcoming|set (to|for) release)\b", re.I)),
    ("released", re.compile(
        r"\b(released?|launches?|premiered?|debut(s|ed)?|"
        r"out (now|today)|available now|streaming (now|today)|"
        r"review|critique|our verdict|our take|recap|"
        r"sortie|sorti|disponible|test[é]?|nouvel épisode|"
        r"episode \d+|finale|ending)\b", re.I)),
]


def detect_category(title, summary, default):
    text = (title or "") + " " + (summary or "")
    for cat, pattern in CATEGORY_PATTERNS:
        if pattern.search(text):
            return cat
    return default


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------

class _HTMLStripper(HTMLParser):
    def __init__(self):
        super().__init__()
        self.parts = []

    def handle_data(self, data):
        self.parts.append(data)

    def get_text(self):
        return "".join(self.parts)


def strip_html(text):
    if not text:
        return ""
    s = _HTMLStripper()
    try:
        s.feed(text)
        s.close()   # sans quoi un texte qui finit sur « Q&A » perd sa fin
    except Exception:
        return re.sub(r"<[^>]+>", " ", text).strip()
    return re.sub(r"\s+", " ", s.get_text()).strip()


def parse_date(entry):
    for attr in ("published_parsed", "updated_parsed"):
        val = entry.get(attr)
        if val:
            try:
                return datetime(*val[:6], tzinfo=timezone.utc).isoformat()
            except Exception:
                continue
    return None


def env_required(name):
    value = os.environ.get(name)
    if not value:
        print(f"FATAL: missing env var {name}")
        sys.exit(1)
    return value


# ---------------------------------------------------------------------------
# RSS fetch
# ---------------------------------------------------------------------------

def fetch_rss(source, url, default_cat):
    print(f"  [{default_cat}] {source}...", end=" ", flush=True)
    try:
        resp = requests.get(url, timeout=REQUEST_TIMEOUT, headers={"User-Agent": USER_AGENT})
        resp.raise_for_status()
    except Exception as exc:
        print(f"FAIL ({exc})")
        HEALTH.failed[source] = reason(exc)
        return []

    feed = feedparser.parse(resp.content)
    out = []
    for entry in feed.entries[:MAX_ARTICLES_PER_FEED]:
        link = (entry.get("link") or "").strip()
        title = strip_html(entry.get("title") or "").strip()
        if not link or not title:
            continue
        summary = strip_html(entry.get("summary") or entry.get("description") or "")[:500]
        category = detect_category(title, summary, default_cat)
        out.append({
            "source": source,
            "title": title[:500],
            "url": link,
            "summary": summary,
            "date_published": parse_date(entry),
            "category": category,
            "fetch_date": datetime.now(timezone.utc).date().isoformat(),
        })
    print(f"{len(out)} items")
    if not out:
        HEALTH.failed.setdefault(source, "aucune entrée lisible")
    return out


# ---------------------------------------------------------------------------
# AniList — upcoming anime
# ---------------------------------------------------------------------------

def ask_anilist():
    for pause in (*ANILIST_PAUSES, None):
        try:
            resp = requests.post(ANILIST_URL, json={"query": ANILIST_QUERY, "variables": {"n": UPCOMING_LIMIT}},
                                 timeout=REQUEST_TIMEOUT, headers={"User-Agent": USER_AGENT})
            resp.raise_for_status()
            return resp.json()["data"]["Page"]["media"]
        except Exception as exc:
            status = getattr(getattr(exc, "response", None), "status_code", None)
            # AniList répond parfois 403 quelques minutes (cf. anime_tracker_sync).
            if pause is None or status in (400, 404):
                raise
            print(f"{reason(exc)}, nouvel essai dans {pause} s...", end=" ", flush=True)
            time.sleep(pause)


def fetch_upcoming():
    """Les œuvres annoncées les plus attendues. Rend (lignes, motif de l'échec ou None)."""
    print("  [upcoming] AniList...", end=" ", flush=True)
    try:
        media = ask_anilist()
    except Exception as exc:
        print(f"FAIL ({reason(exc)})")
        return [], reason(exc)

    # Par adresse : la base refuse tout un envoi qui met à jour deux fois la même ligne.
    out = {}
    for m in media:
        names = m.get("title") or {}
        url, title = m.get("siteUrl") or "", (names.get("english") or names.get("romaji") or "").strip()
        if not url or not title:
            continue
        studios = ", ".join(s["name"] for s in (m.get("studios") or {}).get("nodes") or [] if s.get("name")) or "Studio inconnu"
        synopsis = re.sub(r"\(Source:[^)]*\)", "", strip_html(m.get("description") or "")).strip()
        if len(synopsis) > SYNOPSIS_MAX:   # à un mot entier, et le texte le dit
            synopsis = re.sub(r"[\s,;:.]*\S*$", "", synopsis[:SYNOPSIS_MAX]) + "…"
        due = m.get("startDate") or {}
        kind = {"TV_SHORT": "TV"}.get(m.get("format"), m.get("format")) or "Anime"
        out[url] = {
            "source": "AniList",
            "title": f"[{kind}] {title}"[:500],
            "url": url,
            "summary": " · ".join(filter(None, [f"Studio : {studios}", synopsis])),
            # Vide pour une œuvre annoncée sans date. Sinon le mois seul s'écrit au
            # 1er, l'année seule au 1er janvier : l'onglet les relit ainsi.
            "date_published": (f"{due['year']:04}-{due.get('month') or 1:02}-{due.get('day') or 1:02}T00:00:00+00:00"
                               if due.get("year") else None),
            "category": "upcoming",
            "fetch_date": datetime.now(timezone.utc).date().isoformat(),
        }
    print(f"{len(out)} upcoming anime")
    return list(out.values()), None if out else "aucune œuvre rendue"


# ---------------------------------------------------------------------------
# Supabase upsert
# ---------------------------------------------------------------------------

def upsert_batch(rows, supabase_url, supabase_key, duplicates):
    """`duplicates`, pour une adresse déjà en base : « ignore » garde sa ligne,
    « merge » la met à jour."""
    if not rows:
        return 0
    headers = {
        "apikey": supabase_key,
        "Authorization": f"Bearer {supabase_key}",
        "Content-Type": "application/json",
        "Prefer": f"resolution={duplicates}-duplicates,return=minimal",
    }
    url = f"{supabase_url}/rest/v1/anime_articles?on_conflict=url"

    saved = 0
    batch = 50
    for i in range(0, len(rows), batch):
        chunk = rows[i:i + batch]
        resp = requests.post(url, headers=headers, json=chunk, timeout=30)
        if resp.status_code in (200, 201, 204):
            saved += len(chunk)
        else:
            print(f"  WARN: batch {i // batch + 1}: {resp.status_code} {resp.text[:200]}")
            HEALTH.refused.append(f"HTTP {resp.status_code}")
    return saved


# ---------------------------------------------------------------------------
# Main
# ---------------------------------------------------------------------------

def main():
    dry_run = "--dry-run" in sys.argv
    HEALTH.reset()

    if dry_run:
        supabase_url = os.environ.get("SUPABASE_URL", "")
        supabase_key = os.environ.get("SUPABASE_SERVICE_KEY") or os.environ.get("SUPABASE_KEY", "")
    else:
        supabase_url = env_required("SUPABASE_URL")
        supabase_key = os.environ.get("SUPABASE_SERVICE_KEY") or env_required("SUPABASE_SERVICE_KEY")

    print(f"Anime sync starting ({len(RSS_FEEDS)} RSS feeds + AniList upcoming)")
    print(f"  dry_run={dry_run}")

    t0 = time.time()
    articles = []
    for source, url, default_cat in RSS_FEEDS:
        articles.extend(fetch_rss(source, url, default_cat))
        time.sleep(0.2)
    announced, anilist_down = fetch_upcoming()
    all_rows = articles + announced

    print(f"\nFetched {len(all_rows)} items in {time.time() - t0:.1f}s")
    by_cat = {}
    for r in all_rows:
        by_cat[r["category"]] = by_cat.get(r["category"], 0) + 1
    for cat, n in sorted(by_cat.items()):
        print(f"  {cat}: {n}")

    if dry_run:
        print("\n[dry-run] skipping DB write")
        return 0

    print("\nUpserting to Supabase...")
    # Un article ne change plus. Une annonce, si : sa date se précise ou recule,
    # son studio et son synopsis arrivent.
    saved = (upsert_batch(articles, supabase_url, supabase_key, "ignore")
             + upsert_batch(announced, supabase_url, supabase_key, "merge"))
    print(f"  -> {saved}/{len(all_rows)} rows posted (known articles skipped, known announcements updated)")
    if anilist_down:
        try:
            seen = HEALTH.last_seen(supabase_url, supabase_key, "AniList", category="eq.upcoming")
        except Exception:  # noqa: BLE001 (simple précision)
            seen = None
        print(f"::warning::Annonces AniList : {anilist_down}, dernières reçues le {seen or 'jour inconnu'}. "
              "L'agenda « Prochaines sorties » reste figé à ce jour.")
    return HEALTH.verdict(supabase_url, supabase_key, [feed[0] for feed in RSS_FEEDS])


if __name__ == "__main__":
    sys.exit(main())
