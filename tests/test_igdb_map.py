"""igdb_map est pur : aucun reseau, aucun secret.
Run: python tests/test_igdb_map.py
"""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "pipelines"))
from igdb_map import (map_status, map_precision, cover_url, to_title_row,
                      diff_game_events, is_upcoming, upcoming_events,
                      has_come_out)

TODAY = "2026-08-13"
failures = 0


def check(name, got, expected):
    global failures
    if got != expected:
        failures += 1
        print(f"FAIL {name}\n  expected: {expected!r}\n  got:      {got!r}")
    else:
        print(f"ok   {name}")


# ── statut ──────────────────────────────────────────────────
check("status 0 => released", map_status(0), "released")
check("status 6 => cancelled", map_status(6), "cancelled")
check("status 7 => rumored", map_status(7), "rumored")
# IGDB omet status sur la majorite des jeux sortis : l'absence vaut released.
check("status absent => released", map_status(None), "released")
check("status inconnu => released", map_status(99), "released")

# ── precision de date ───────────────────────────────────────
check("format 0 => day", map_precision(0), "day")
check("format 1 => month", map_precision(1), "month")
check("format 2 => year", map_precision(2), "year")
check("format 3 => quarter", map_precision(3), "quarter")
check("format 6 => quarter", map_precision(6), "quarter")
check("format 7 => tbd", map_precision(7), "tbd")
check("format absent => tbd", map_precision(None), "tbd")

# ── jaquette ────────────────────────────────────────────────
check("cover depuis image_id",
      cover_url({"image_id": "co1abc"}),
      "https://images.igdb.com/igdb/image/upload/t_cover_big/co1abc.jpg")
check("cover absente => None", cover_url(None), None)
check("cover sans image_id => None", cover_url({"id": 12}), None)

# ── ligne game_titles ───────────────────────────────────────
GAME = {
    "id": 1020,
    "name": "Hollow Knight: Silksong",
    "slug": "hollow-knight-silksong",
    "summary": "Un metroidvania.",
    "status": 7,
    "hypes": 4200,
    "first_release_date": 1788480000,   # 2026-09-04 UTC
    "cover": {"image_id": "co2xyz"},
    "genres": [{"name": "Platform"}, {"name": "Adventure"}],
    "platforms": [{"name": "PC (Microsoft Windows)"}, {"name": "Nintendo Switch"}],
    "release_dates": [{"date": 1788480000, "human": "Sep 04, 2026", "date_format": 0}],
}
row = to_title_row(GAME)
check("to_title_row igdb_id", row["igdb_id"], 1020)
check("to_title_row name", row["name"], "Hollow Knight: Silksong")
check("to_title_row statut", row["igdb_status"], "rumored")
check("to_title_row date ISO", row["first_release_date"], "2026-09-04")
check("to_title_row human", row["release_human"], "Sep 04, 2026")
check("to_title_row precision", row["release_precision"], "day")
check("to_title_row genres aplatis", row["genres"], ["Platform", "Adventure"])
check("to_title_row plateformes aplaties", row["platforms"],
      ["PC (Microsoft Windows)", "Nintendo Switch"])
check("to_title_row hypes", row["hypes"], 4200)

MINIMAL = {"id": 7, "name": "Jeu nu"}
mrow = to_title_row(MINIMAL)
check("jeu sans date => first_release_date None", mrow["first_release_date"], None)
check("jeu sans date => precision tbd", mrow["release_precision"], "tbd")
check("jeu sans genre => liste vide", mrow["genres"], [])
check("jeu sans cover => None", mrow["cover_url"], None)

# Sans release_dates, la precision est "year" (on ne sait que l'annee).
NO_RELEASE_DATES = {"id": 8, "name": "Sans dates", "first_release_date": 1798761600}
ndrow = to_title_row(NO_RELEASE_DATES)
check("first_release_date sans release_dates => year", ndrow["release_precision"], "year")
check("first_release_date sans release_dates => date non None", ndrow["first_release_date"] is not None, True)

# ── detection d'evenements ──────────────────────────────────
def title(gid, status="rumored", date=None, name="Suite"):
    return {"igdb_id": gid, "igdb_status": status,
            "first_release_date": date, "name": name}


# diff_game_events ne couvre plus que les TRANSITIONS : un titre inedit n'y
# produit rien, qu'il soit a venir ou deja sorti. Ce qui n'est pas encore sorti
# releve de upcoming_events(), qui n'a pas besoin d'etat anterieur pour le dire.
check("titre inedit a venir => aucune transition",
      diff_game_events({}, [title(1, date="2027-05-01")], TODAY), [])
check("titre inedit deja sorti => aucune transition",
      diff_game_events({}, [title(2, status="released", date="2011-05-01")], TODAY), [])

# ── is_upcoming : la DATE fait foi, pas `status` ─────────────
# IGDB laisse status a NULL sur presque tout son catalogue, donc map_status()
# retombe sur « released » — y compris pour un jeu qui sort en 2027. S'y fier
# rendait invisibles Marvel's Wolverine, Trails 2nd Chapter et God of War
# Laufey, constate en production le 2026-08-13.
check("date future + statut released => a venir",
      is_upcoming(title(1, status="released", date="2027-05-01"), TODAY), True)
check("date passee => pas a venir",
      is_upcoming(title(2, status="released", date="2011-05-01"), TODAY), False)
check("date du jour => pas a venir (deja sorti)",
      is_upcoming(title(3, status="released", date=TODAY), TODAY), False)
# Les impasses ne sont jamais « a venir », meme datees dans le futur.
check("cancelled => jamais a venir",
      is_upcoming(title(4, status="cancelled", date="2027-05-01"), TODAY), False)
check("delisted => jamais a venir",
      is_upcoming(title(5, status="delisted"), TODAY), False)
check("offline => jamais a venir",
      is_upcoming(title(6, status="offline"), TODAY), False)
# Sans date, `hypes` separe l'annonce sans calendrier de la vieille fiche morte.
check("sans date + hypes suffisants => a venir",
      is_upcoming({**title(7), "hypes": 64}, TODAY), True)
check("sans date + hypes faibles => pas a venir",
      is_upcoming({**title(8), "hypes": 3}, TODAY), False)
check("sans date + hypes absents => pas a venir",
      is_upcoming(title(9), TODAY), False)

# ── upcoming_events : etat, pas transition ──────────────────
ups = upcoming_events([title(1, status="released", date="2027-05-01", name="Wolverine"),
                       title(2, status="released", date="2011-05-01", name="Vieux"),
                       title(3, status="cancelled", date="2027-01-01", name="Annule")], TODAY)
check("upcoming_events ne retient que ce qui est a venir", [e[3] for e in ups], [1])
check("upcoming_events type d'evenement", ups[0][0], "announced")
check("upcoming_events libelle = le nom nu", ups[0][1], "Wolverine")
check("upcoming_events porte la date", ups[0][2], "2027-05-01")
check("upcoming_events sur liste vide", upcoming_events([], TODAY), [])

check("date qui apparait => date_announced",
      [e[0] for e in diff_game_events({1: title(1)}, [title(1, date="2027-03-01")])],
      ["date_announced"])
# La bascule de statut ne vaut « sorti » que pour un jeu deja jouable (acces
# anticipe, alpha, beta) dont la date est atteinte.
check("acces anticipe qui passe en version finale => released",
      [e[0] for e in diff_game_events({1: title(1, status="early_access", date="2021-07-13")},
                                      [title(1, status="released", date="2021-07-13")], TODAY)],
      ["released"])
# Le faux « sorti » d'avant le 2026-11-24 : IGDB efface le statut d'un jeu a
# venir, map_status() le lit « released », et le Brief annoncait sorti un jeu
# qui sort en 2027.
check("statut efface sur un jeu a venir => aucun « sorti »",
      diff_game_events({1: title(1, date="2027-03-01")},
                       [title(1, status="released", date="2027-03-01")], TODAY),
      [])
check("bascule sur cancelled => cancelled",
      [e[0] for e in diff_game_events({1: title(1)}, [title(1, status="cancelled")])],
      ["cancelled"])
check("rien ne bouge => aucun evenement",
      diff_game_events({1: title(1, date="2027-03-01")}, [title(1, date="2027-03-01")]),
      [])
# Regle explicite de la spec : les reports sont la norme dans le jeu video.
check("report de date => aucun evenement",
      diff_game_events({1: title(1, date="2027-03-01")}, [title(1, date="2027-09-01")]),
      [])

# ── verification des tuples complets (event_type, title, event_date, igdb_id) ──
# L'annonce vient desormais de upcoming_events, pas de diff_game_events.
announced_event = upcoming_events([title(10, name="Premia", date="2027-04-02")], TODAY)[0]
check("announced tuple type", announced_event[0], "announced")
check("announced tuple title", announced_event[1], "Premia")
check("announced tuple date", announced_event[2], "2027-04-02")
check("announced tuple igdb_id", announced_event[3], 10)

date_announced_event = diff_game_events({20: title(20)}, [title(20, date="2027-06-15")])[0]
check("date_announced tuple type", date_announced_event[0], "date_announced")
check("date_announced tuple title", date_announced_event[1], "Suite")
check("date_announced tuple date", date_announced_event[2], "2027-06-15")
check("date_announced tuple igdb_id", date_announced_event[3], 20)

released_event = diff_game_events({30: title(30, status="early_access", date="2021-07-13")},
                                   [title(30, status="released", date="2021-07-13")], TODAY)[0]
check("released tuple type", released_event[0], "released")
check("released tuple title", released_event[1], "Suite")
check("released tuple date", released_event[2], "2021-07-13")
check("released tuple igdb_id", released_event[3], 30)

cancelled_event = diff_game_events({40: title(40)}, [title(40, status="cancelled")])[0]
check("cancelled tuple type", cancelled_event[0], "cancelled")
check("cancelled tuple title", cancelled_event[1], "Suite")
check("cancelled tuple date is None", cancelled_event[2], None)
check("cancelled tuple igdb_id", cancelled_event[3], 40)

# ── `title` ne porte plus le type d'evenement (2026-08-19) ────
# Le type vit dans event_type et la date dans event_date : les repeter en
# francais dans title donnait « Date annoncee : X — 2027-06-15 » a cote d'un
# tag « DATE » et d'une colonne date. Un seul fait, un seul endroit.
LABELS = ("À venir", "Date annoncée", "Sorti", "Annulé")
tous = (upcoming_events([title(50, name="Nom", date="2027-01-01")], TODAY)
        + diff_game_events({51: title(51)}, [title(51, name="Nom", date="2027-06-15")])
        + diff_game_events({52: title(52, status="early_access", date="2021-07-13")},
                           [title(52, name="Nom", status="released", date="2021-07-13")], TODAY)
        + diff_game_events({53: title(53)}, [title(53, name="Nom", status="cancelled")]))
check("les 4 types produisent bien un evenement", len(tous), 4)
check("aucun libelle d'evenement ne fuit dans title",
      [e[1] for e in tous if any(e[1].startswith(l) for l in LABELS)], [])
check("title est exactement le nom du jeu", sorted({e[1] for e in tous}), ["Nom"])

# ── « sorti » quand le jour de sortie tombe (2026-11-24) ─────
# Au 2026-11-21 : 0 evenement released sur 13 lignes de game_releases, alors
# que 4 titres annonces etaient sortis. IGDB laisse `status` vide avant la
# sortie, map_status() le lit deja « released » : aucune bascule a voir. C'est
# la DATE, au jour pres, qui dit qu'un titre connu comme a venir est sorti.
D = "2026-11-24"


def dated(gid, when, precision="day", status="released", name="Suite", **extra):
    return {"igdb_id": gid, "igdb_status": status, "first_release_date": when,
            "release_precision": precision, "name": name, **extra}


check("jour J d'un titre annonce => released (tuple complet)",
      diff_game_events({1: dated(1, D)}, [dated(1, D)], D, known_upcoming={1}),
      [("released", "Suite", D, 1)])
# Sans evenement d'annonce connu, une date stockee aujourd'hui ou plus tard
# suffit : au run precedent, le titre etait encore a venir.
check("jour J sans annonce connue, date encore future au run precedent => released",
      [e[0] for e in diff_game_events({2: dated(2, D)}, [dated(2, D)], D)], ["released"])
check("sortie avancee a aujourd'hui => released",
      [e[0] for e in diff_game_events({3: dated(3, "2027-03-01")}, [dated(3, D)], D)], ["released"])
check("veille de la sortie => rien",
      diff_game_events({4: dated(4, "2026-11-25")}, [dated(4, "2026-11-25")], D, known_upcoming={4}), [])
# Rattrapage d'un run manque, ou des titres sortis avant ce correctif : borne
# a un mois. Le titre sorti le 5 novembre est annonce, celui du 17 septembre non.
check("rattrapage : annonce, sorti il y a 19 jours => released",
      [e[0] for e in diff_game_events({5: dated(5, "2026-11-05")}, [dated(5, "2026-11-05")], D,
                                      known_upcoming={5})], ["released"])
check("rattrapage borne : sorti il y a 68 jours => rien",
      diff_game_events({6: dated(6, "2026-09-17")}, [dated(6, "2026-09-17")], D, known_upcoming={6}), [])
check("frere de collection sorti depuis longtemps, jamais annonce => rien",
      diff_game_events({7: dated(7, "2011-05-01")}, [dated(7, "2011-05-01")], D), [])
check("date deja passee au run precedent et jamais annonce => rien",
      diff_game_events({8: dated(8, "2026-11-20")}, [dated(8, "2026-11-20")], D), [])
# Une date approximative atteinte ne dit jamais « sorti » : « 2026 » est encode
# au 31 decembre, « mars » au 1er mars.
check("annee atteinte (jeu qui glisse) => rien",
      diff_game_events({9: dated(9, "2026-12-31", "year")}, [dated(9, "2026-12-31", "year")],
                       "2027-01-01", known_upcoming={9}), [])
check("mois atteint => rien",
      diff_game_events({10: dated(10, "2026-11-01", "month")}, [dated(10, "2026-11-01", "month")],
                       "2026-11-02", known_upcoming={10}), [])
check("annule le jour de sa sortie => cancelled, pas released",
      [e[0] for e in diff_game_events({11: dated(11, D)}, [dated(11, D, status="cancelled")], D,
                                      known_upcoming={11})], ["cancelled"])
check("deja possede sur Steam => pas de « sorti »",
      diff_game_events({12: dated(12, D, steam_appid=1145360)}, [dated(12, D)], D, known_upcoming={12}), [])
check("date apparue le jour meme de la sortie => un seul « sorti »",
      [e[0] for e in diff_game_events({13: dated(13, None, "tbd")}, [dated(13, D)], D,
                                      known_upcoming={13})], ["released"])
check("acces anticipe qui sort le jour annonce => un seul « sorti »",
      [e[0] for e in diff_game_events({14: dated(14, D, status="early_access")}, [dated(14, D)], D,
                                      known_upcoming={14})], ["released"])
check("rumeur dont le statut s'efface, date passee => rien",
      diff_game_events({15: dated(15, "2025-03-01", status="rumored")}, [dated(15, "2025-03-01")], D), [])
check("appel historique sans known_upcoming toujours valide", diff_game_events({}, [], D), [])

check("has_come_out : jour atteint", has_come_out(dated(20, D), D), True)
check("has_come_out : jour a venir", has_come_out(dated(21, "2026-11-25"), D), False)
check("has_come_out : precision a l'annee", has_come_out(dated(22, "2026-01-01", "year"), D), False)
check("has_come_out : sans date", has_come_out(dated(23, None, "tbd"), D), False)
check("has_come_out : statut terminal", has_come_out(dated(24, D, status="delisted"), D), False)

print(f"\n{failures} test(s) en echec" if failures else "\nTous les tests passent")
sys.exit(1 if failures else 0)
