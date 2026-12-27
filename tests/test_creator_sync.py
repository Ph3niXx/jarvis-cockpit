#!/usr/bin/env python3
"""Garde-fous du sync Buffer de l'onglet Chaîne (ADR-54).
Run: python tests/test_creator_sync.py
"""
import io
import contextlib
import sys
from datetime import datetime, timezone
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "pipelines"))
import creator_sync  # noqa: E402
from creator_sync import (assign_episodes, episode_in_assets, episode_rows, missing_rows, post_rows, public_rows,
                          reading_row, tally_lines, tiktok_counts, tiktok_followers, whole_number, youtube_counts,
                          youtube_followers)

failures = 0


def check(name, got, expected):
    global failures
    if got != expected:
        failures += 1
        print(f"FAIL {name}\n  expected: {expected!r}\n  got:      {got!r}")
    else:
        print(f"ok   {name}")


NOW = datetime(2026, 10, 9, 21, 40, tzinfo=timezone.utc)
CLOUDINARY = "https://res.cloudinary.com/x/video/upload/v1/onceuponanerd/001-naruto-nine-tails.mp4"
BACKFILL = "https://buffer-updates-media-backfill-bucket.s3.amazonaws.com/a/b/p1_video.mp4"


def node(post_id, network, due, status="scheduled", source=CLOUDINARY, sent=None, metrics=None, read_at=None,
         title=None, duration_ms=None):
    video = {"durationMs": duration_ms} if duration_ms else None
    return {"id": post_id, "channelService": network, "status": status, "dueAt": due, "sentAt": sent,
            "externalLink": None, "error": None, "metricsUpdatedAt": read_at, "metrics": metrics,
            "assets": [{"source": source, "video": video}], "metadata": {"title": title} if title else {}}


# ── L'épisode d'un post ──────────────────────────────────────────
# Le piège constaté le 2026-10-08 : une fois le TikTok publié, Buffer remplace
# l'URL Cloudinary par sa propre copie, et l'épisode n'y est plus lisible.
check("episode lu dans l'URL de la video hebergee",
      episode_in_assets(node("p1", "tiktok", "2026-10-08T16:30:00.000Z")), "001-naruto-nine-tails")
check("URL remplacee par Buffer : plus d'episode",
      episode_in_assets(node("p1", "tiktok", "2026-10-08T16:30:00.000Z", source=BACKFILL)), None)

sent_tiktok = node("p1", "tiktok", "2026-10-08T16:30:00.000Z", status="sent", source=BACKFILL)
youtube = node("p2", "youtube", "2026-10-08T18:00:00.000Z")
instagram = node("p3", "instagram", "2026-10-08T22:30:00.000Z")       # 18:30 a New York, 00:30 a Paris
next_day = node("p4", "tiktok", "2026-10-09T16:30:00.000Z", source=BACKFILL)
check("un post publie herite de l'episode d'un frere du meme jour a New York",
      assign_episodes([sent_tiktok, youtube, instagram, next_day], {}),
      {"p1": "001-naruto-nine-tails", "p2": "001-naruto-nine-tails", "p3": "001-naruto-nine-tails"})
check("ce que la base sait deja l'emporte",
      assign_episodes([sent_tiktok], {"p1": "009-autre"}), {"p1": "009-autre"})

# ── Episodes : une valeur que Buffer ne donne plus ne s'efface pas ──
rows = episode_rows([node("p2", "youtube", "2026-10-08T18:00:00.000Z", source=BACKFILL, title="Kishimoto Didn't Invent")],
                    {"p2": "001-naruto-nine-tails"},
                    {"001-naruto-nine-tails": {"title": "ancien", "video_seconds": 65.8, "first_due_at": "2026-10-08T16:30:00+00:00"}},
                    NOW)
check("titre YouTube repris, duree conservee, premiere date conservee",
      (rows[0]["number"], rows[0]["title"], rows[0]["video_seconds"], rows[0]["first_due_at"]),
      (1, "Kishimoto Didn't Invent", 65.8, "2026-10-08T16:30:00+00:00"))
rows = episode_rows([node("p2", "youtube", "2026-10-08T18:00:00.000Z", duration_ms=65833)],
                    {"p2": "001-naruto-nine-tails"}, {}, NOW)
check("duree lue dans les metadonnees de la video", rows[0]["video_seconds"], 65.8)

# ── Posts : toutes les lignes ont les memes cles (upsert PostgREST groupe) ──
posts = post_rows([youtube, node("x", "twitter", "2026-10-08T18:00:00.000Z")], {"p2": "001-naruto-nine-tails"}, NOW)
check("un reseau hors perimetre est ignore", [p["post_id"] for p in posts], ["p2"])
stored = [{"post_id": "gone", "episode": "001-naruto-nine-tails", "network": "youtube", "status": "error",
           "due_at": "2026-10-08T18:00:00+00:00", "sent_at": None, "url": None, "error": "Video rejected"},
          {"post_id": "old", "episode": "000-x", "network": "tiktok", "status": "sent",
           "due_at": "2026-08-01T16:30:00+00:00", "sent_at": None, "url": None, "error": None},
          {"post_id": "draft", "episode": "000-x", "network": "tiktok", "status": "draft",
           "due_at": None, "sent_at": None, "url": None, "error": None}]
missing = missing_rows(stored, [youtube], datetime(2026, 9, 9, tzinfo=timezone.utc), NOW)
check("un post supprime de Buffer passe en missing ; hors de la fenetre demandee, ou sans date, il reste tel quel",
      [(m["post_id"], m["status"]) for m in missing], [("gone", "missing")])
check("meme jeu de cles pour posts et posts disparus", sorted(missing[0]), sorted(posts[0]))
# Un post publié que Buffer ne liste plus (ménage dans Buffer, vieux posts plus
# renvoyés) reste publié : « supprimé » masquerait ses vues dans l'onglet.
published = [{"post_id": "out", "episode": "002-jjk-sukuna", "network": "tiktok", "status": "sent",
              "due_at": "2026-10-09T16:30:00+00:00", "sent_at": "2026-10-09T16:32:59.658+00:00",
              "url": "https://tiktok.com/@x/video/3", "error": None},
             {"post_id": "queued", "episode": "002-jjk-sukuna", "network": "instagram", "status": "scheduled",
              "due_at": "2026-10-09T22:30:00+00:00", "sent_at": None, "url": None, "error": None}]
check("un post publie absent de Buffer n'est jamais retrograde en missing ; un post programme oui",
      [(m["post_id"], m["status"]) for m in missing_rows(published, [], None, NOW)], [("queued", "missing")])

# ── Releves ──────────────────────────────────────────────────────
SENT = "2026-10-08T16:32:56.860Z"
figures = [{"type": "views", "value": 120.0}, {"type": "reactions", "value": 9.0},
           {"type": "averageTimeWatched", "value": 21.456}, {"type": "engagementRate", "value": 7.5}]
row = reading_row(node("p1", "tiktok", "", status="sent", sent=SENT, metrics=figures,
                       read_at="2026-10-08T20:01:45.221Z"), None)
check("un releve : colonnes typees et brut dans metrics",
      (row["views"], row["reactions"], row["avg_watch_s"], row["engagement_rate"], row["shares"], row["metrics"]["views"]),
      (120, 9, 21.46, 7.5, None, 120.0))
check("un passage de Buffer anterieur a la publication n'est pas un releve",
      reading_row(node("p1", "tiktok", "", status="sent", sent=SENT, metrics=figures,
                       read_at="2026-10-07T20:01:45.221Z"), None), None)
check("le releve deja range n'est pas reecrit",
      reading_row(node("p1", "tiktok", "", status="sent", sent=SENT, metrics=figures, read_at="2026-10-08T20:01:45.221Z"),
                  {"read_at": "2026-10-08T20:01:45.221+00:00", "views": 120}), None)
zeros = [{"type": "views", "value": 0.0}, {"type": "reactions", "value": 0.0}]
check("un releve tout a zero apres de vrais chiffres est ignore",
      reading_row(node("p1", "tiktok", "", status="sent", sent=SENT, metrics=zeros, read_at="2026-10-09T20:01:00.000Z"),
                  {"read_at": "2026-10-08T20:01:45+00:00", "views": 120, "reactions": 9, "comments": 0}), None)
check("un premier releve a zero est garde (0 vue est une vraie mesure)",
      reading_row(node("p1", "tiktok", "", status="sent", sent=SENT, metrics=zeros,
                       read_at="2026-10-08T20:01:45.221Z"), None)["views"], 0)

# ── Abonnes ──────────────────────────────────────────────────────
check("TikTok : abonnes et j'aime du profil",
      tiktok_followers('"stats":{"followerCount":1234,"heart":9,"heartCount":5678}'), {"followers": 1234, "likes": 5678})
check("YouTube : compteur arrondi par YouTube",
      youtube_followers('{"content":"1.2K subscribers"}'), {"followers": 1200, "likes": None})
check("YouTube : l'en-tete de decembre 2026, compteur en toutes lettres",
      [youtube_followers(f'"accessibilityLabel":"{t}"') for t in
       ("49.5 thousand subscribers, 24 videos", "1 subscriber, 3 videos", "1,234 subscribers", "2.1 million subscribers")],
      [{"followers": n, "likes": None} for n in (49500, 1, 1234, 2100000)])
check("YouTube : compteur absent (chaine a zero abonne)", youtube_followers('{"content":"@onceuponan3rd"}'), None)

# ── Compteurs publics (ADR-55) ───────────────────────────────────
# Buffer relit une fois par jour : le 2026-10-08, le Short #1 avait 32 vues
# publiques pendant que Buffer en annonçait 0.
TIKTOK_PAGE = ('<script id="__UNIVERSAL_DATA_FOR_REHYDRATION__" type="application/json">'
               '{"__DEFAULT_SCOPE__":{"webapp.video-detail":{"itemInfo":{"itemStruct":{'
               '"stats":{"diggCount":7,"shareCount":1,"commentCount":2,"playCount":321,"collectCount":"3"},'
               '"authorStats":{"diggCount":0,"followerCount":0}}}}}}</script>')
check("TikTok : les stats de la video, pas celles de l'auteur",
      tiktok_counts(TIKTOK_PAGE), {"views": 321, "likes": 7, "comments": 2, "shares": 1, "saves": 3})
check("TikTok : page sans donnees", tiktok_counts("<html>captcha</html>"), None)
check("YouTube : vues et j'aime du lecteur",
      youtube_counts('{"videoDetails":{"viewCount":"32"}} ... "likeCount":"2"'),
      {"views": 32, "likes": 2, "comments": None, "shares": None, "saves": None})
check("YouTube : page sans compteur", youtube_counts("<html></html>"), None)
# Le piège du 2026-11-24 : la page servie aux runners n'a ni videoDetails ni
# microformat, seulement le compteur formaté de la vue liste. « 953 » passait,
# « 1,022 » non : plus un seul relevé public au-delà de 999 vues.
RUNNER_PAGE = ('{"listItemViewCountViewModel":{"viewCount":"1,022","type":"LIST_ITEM_VIEW_COUNT_TYPE_TOTAL_VIEWS"}},'
               '{"listItemLikeCountViewModel":{"valueIfLiked":"49","valueIfDisliked":"48","valueIfIndifferent":"48"}}')
check("YouTube : compteur formate avec virgule (1,022) et j'aime du bouton",
      youtube_counts(RUNNER_PAGE), {"views": 1022, "likes": 48, "comments": None, "shares": None, "saves": None})
check("YouTube : separateur espace, espace insecable ou point (1 022)",
      [youtube_counts(f'"viewCount":"1{sep}022"')["views"] for sep in (" ", "\u00a0", "\u202f", ".")],
      [1022, 1022, 1022, 1022])
check("YouTube : le chiffre brut de videoDetails donne le meme nombre que le formate",
      youtube_counts('"viewCount":"1022" ... "viewCount":"1,022"')["views"], 1022)
check("YouTube : un compteur abrege (1.2K) n'est pas un chiffre", youtube_counts('"viewCount":"1.2K"'), None)
check("YouTube : j'aime du microformat prioritaire sur le bouton",
      youtube_counts('"viewCount":"12,345" "likeCount":"1,204" "valueIfIndifferent":"1,200"')["likes"], 1204)
check("chiffres et separateurs", [whole_number("1,022"), whole_number("1 022"), whole_number("12"), whole_number("")],
      [1022, 1022, 12, None])

asked = []


def fake_fetch(network, url):
    asked.append(network)
    return {"views": 5, "likes": 1, "comments": None, "shares": None, "saves": None} if network == "youtube" else None


fresh_yt = node("y1", "youtube", "2026-10-08T18:00:00.000Z", status="sent", sent="2026-10-08T18:00:51.740Z")
fresh_yt["externalLink"] = "https://www.youtube.com/shorts/WmR1OtJy6ms"
old_tt = node("t0", "tiktok", "2026-09-01T16:30:00.000Z", status="sent", sent="2026-09-01T16:32:00.000Z")
old_tt["externalLink"] = "https://tiktok.com/@x/video/1"
fresh_tt = node("t1", "tiktok", "2026-10-08T16:30:00.000Z", status="sent", sent="2026-10-08T16:32:56.860Z")
fresh_tt["externalLink"] = "https://tiktok.com/@x/video/2"
ig = node("i1", "instagram", "2026-10-08T22:30:00.000Z", status="sent", sent="2026-10-08T22:31:00.000Z")
ig["externalLink"] = "https://instagram.com/p/x"
tally = {}
rows = public_rows([fresh_yt, old_tt, fresh_tt, ig, youtube], NOW, fetch=fake_fetch, pause=0, tally=tally)
check("compteurs publics : posts publies des 14 derniers jours, TikTok et YouTube seulement",
      asked, ["youtube", "tiktok"])
check("une page illisible ne donne pas de ligne", [r["post_id"] for r in rows], ["y1"])
check("releve date de la collecte", rows[0]["read_at"], NOW.isoformat())
check("pages demandees et illisibles comptees par reseau", tally, {"youtube": [1, 0], "tiktok": [1, 1]})
check("journal : une ligne par reseau", tally_lines(tally),
      ["[public] tiktok : 1 page illisible sur 1", "[public] youtube : 0 page illisible sur 1"])
check("journal : avertissement GitHub quand aucune page d'un reseau n'est lisible",
      tally_lines({"youtube": [14, 14], "tiktok": [14, 3]}), [
          "[public] tiktok : 3 pages illisibles sur 14",
          "[public] youtube : 14 pages illisibles sur 14",
          "::warning title=Compteurs publics youtube::aucune des 14 pages n'a pu être lue, "
          "le format de la page a sans doute changé"])

# ── Portee d'un passage ──────────────────────────────────────────
# Un appel par tranche de 50 posts, huit passages par jour, 3 000 appels par
# 30 jours : relire toute la chaine a chaque fois finissait par tout couper.
asked = []
real_fetch = creator_sync.fetch_posts
creator_sync.fetch_posts = lambda key, since=None: asked.append(since) or []
try:
    window = datetime(2026, 10, 1, tzinfo=timezone.utc)
    check("un passage ne demande que les posts recents, et le dit",
          (creator_sync.fetch_posts_within_plan("k", NOW, window), asked), (([], window), [window]))
    check("la relecture complete reste possible", creator_sync.fetch_posts_within_plan("k", NOW), ([], None))
finally:
    creator_sync.fetch_posts = real_fetch

# ── Un passage coupe ─────────────────────────────────────────────
# Buffer peut refuser la liste des chaines une fois tout le reste lu. Un passage
# entier, sans reseau ni base : ce qui a ete lu est deja ecrit.
written = []


def refused(api_key):
    raise creator_sync.BufferError("refus")


with patch.multiple(creator_sync, env_required=lambda name: name, sb_get_all=lambda *args: [],
                    fetch_posts_within_plan=lambda key, now, since=None: ([fresh_yt], since),
                    public_rows=lambda nodes, now, tally=None: [{"post_id": "y1", "read_at": now.isoformat(), "views": 5}],
                    fetch_channels=refused,
                    sb_upsert=lambda url, key, table, rows: written.append(table)):
    try:
        creator_sync.sync()
    except creator_sync.BufferError as err:
        written.append(str(err))
check("liste des chaines refusee : les compteurs publics sont deja ecrits, apres les lignes de Buffer",
      written, ["creator_episodes", "creator_posts", "creator_post_readings", "creator_public_readings", "refus"])

# ── Les repetitions, retirees en fin de passage ──────────────────
def compact(status):
    out, asked = io.StringIO(), []

    def post(url, **kw):
        asked.append(url)
        resp = creator_sync.requests.Response()
        resp.status_code, resp._content = status, b"12"
        return resp
    with patch.object(creator_sync.requests, "post", post), contextlib.redirect_stdout(out):
        creator_sync.compact_readings("https://base.test", "cle")
    return asked[0].rsplit("/", 1)[-1], out.getvalue().strip()


check("repetitions retirees, et comptees", compact(200), ("compact_creator_readings", "[relevés] 12 répétition(s) retirée(s)"))
check("fonction absente : un avertissement, sans rougir", compact(404)[1],
      "::warning title=Relevés::répétitions non retirées (HTTP 404)")

if failures:
    print(f"\n{failures} echec(s)")
    sys.exit(1)
print("\nTous les tests passent.")
