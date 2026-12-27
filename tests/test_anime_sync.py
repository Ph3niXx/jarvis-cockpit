#!/usr/bin/env python3
"""Ce que la collecte Anime écrit en base : des articles, et des œuvres annoncées.

Deux façons de faire dans la même table. Un article ne change plus une fois écrit.
Une œuvre annoncée par AniList, si : sa date se précise ou
recule, son synopsis arrive. Et sa date reste vide tant que personne ne la connaît,
sinon l'agenda donnerait l'heure de la collecte pour celle de la sortie.

Aucun accès réseau : les réponses sont inventées, les envois sont relevés.

Run: python tests/test_anime_sync.py
"""
import os
import sys
import types
from pathlib import Path

if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")

# La CI n'installe que requests et pyyaml.
if "feedparser" not in sys.modules:
    sys.modules["feedparser"] = types.ModuleType("feedparser")

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "pipelines"))
import anime_sync as sync  # noqa: E402

failures = 0


def check(name, got, expected):
    global failures
    if got != expected:
        failures += 1
        print(f"FAIL {name}\n  attendu : {expected!r}\n  obtenu  : {got!r}")
    else:
        print(f"ok   {name}")


def anime(ident, title, due=(2027, 7, 4), synopsis="Un synopsis.", kind="TV", studio="Studio Exemple"):
    return {"siteUrl": f"https://anilist.co/anime/{ident}", "title": {"romaji": title, "english": None}, "format": kind,
            "description": synopsis, "studios": {"nodes": [{"name": studio}] if studio else []},
            "startDate": dict(zip(("year", "month", "day"), due))}


ANNOUNCED = [
    anime(1, "Daté"),
    anime(2, "Sans date", due=(None, None, None), synopsis=None, studio=None),
    anime(3, "Synopsis long", synopsis="phare " * 60),
    anime(1, "Daté"),          # deux fois la même œuvre
    anime(4, "Genre inconnu", kind=None),
    anime(5, "Au mois", due=(2027, 7, None), kind="TV_SHORT"),
    anime(6, "À l'année", due=(2027, None, None), synopsis="The <i>third</i> season.<br><br>\n(Source: Exemple)"),
]


class Reply:
    status_code, content, text = 200, b"", ""

    def raise_for_status(self):
        pass

    def json(self):
        return {"data": {"Page": {"media": ANNOUNCED}}}


class Known(Reply):
    def json(self):
        return [{"fetch_date": "2999-01-01"}]


sent = []


def fake_post(url, headers, json, timeout):
    if "anilist" in url:
        return Reply()
    sent.append((headers["Prefer"].split(",")[0], json))
    return Reply()


sync.requests.get = lambda url, **_: Known() if "/rest/v1/" in url else Reply()
sync.requests.post = fake_post
sync.time.sleep = lambda s: None
sync.feedparser.parse = lambda content: types.SimpleNamespace(
    entries=[{"link": "https://exemple.test/article", "title": "[EXCLU] Un article", "summary": "Un texte."}])
sync.RSS_FEEDS = [("Le Journal", "https://exemple.test/rss", "released")]
os.environ.update(SUPABASE_URL="https://base.exemple.test", SUPABASE_SERVICE_KEY="test")
sys.argv = ["anime_sync.py"]
sync.main()

check("deux envois : un article connu ne bouge plus, une annonce connue est mise à jour",
      [(prefer, {row["source"] for row in rows}) for prefer, rows in sent],
      [("resolution=ignore-duplicates", {"Le Journal"}), ("resolution=merge-duplicates", {"AniList"})])

rows = sent[-1][1]
by_title = {row["title"]: row for row in rows}
# La base refuse tout un envoi qui met à jour deux fois la même ligne, ou dont
# les lignes n'ont pas les mêmes colonnes.
check("une œuvre rendue deux fois ne part qu'une fois", len(rows), 6)
check("toutes les lignes ont les mêmes colonnes", len({tuple(row) for row in rows}), 1)
check("une date annoncée est gardée, une date inconnue reste vide",
      (by_title["[TV] Daté"]["date_published"], by_title["[TV] Sans date"]["date_published"]),
      ("2027-07-04T00:00:00+00:00", None))
check("le mois seul s'écrit au 1er, l'année seule au 1er janvier",
      (by_title["[TV] Au mois"]["date_published"], by_title["[TV] À l'année"]["date_published"]),
      ("2027-07-01T00:00:00+00:00", "2027-01-01T00:00:00+00:00"))
check("synopsis sans balises ni mention de source", by_title["[TV] À l'année"]["summary"], "Studio : Studio Exemple · The third season.")
check("studio et synopsis, sans la date en anglais", by_title["[TV] Daté"]["summary"], "Studio : Studio Exemple · Un synopsis.")
check("ni l'un ni l'autre : le studio inconnu, rien de plus", by_title["[TV] Sans date"]["summary"], "Studio : Studio inconnu")
check("un synopsis trop long finit sur un mot entier, et le dit",
      by_title["[TV] Synopsis long"]["summary"], "Studio : Studio Exemple · " + ("phare " * 53).strip() + "…")
check("sans genre, c'est un anime", "[Anime] Genre inconnu" in by_title, True)

print()
if failures:
    print(f"{failures} echec(s)")
    sys.exit(1)
print("Tous les checks passent.")
