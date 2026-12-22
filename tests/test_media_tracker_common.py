"""diff_events est source-agnostique : elle ne lit que des lignes normalisées.
Run: python tests/test_media_tracker_common.py
"""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "pipelines"))
from media_tracker_common import diff_events, release_rows, log_label, short_id

failures = 0


def check(name, got, expected):
    global failures
    if got != expected:
        failures += 1
        print(f"FAIL {name}\n  expected: {expected!r}\n  got:      {got!r}")
    else:
        print(f"ok   {name}")


FR = {"id": "f1", "title_english": "Show"}


def row(sid, status, start=None, title="S1", kind="season"):
    # `kind` est obligatoire : diff_events le lit sans .get() sur le chemin
    # new_entry, pour choisir le libellé (saison / film / entrée).
    return {"source_id": sid, "airing_status": status, "start_date": start,
            "title_english": title, "kind": kind}


check("entree inedite => new_entry",
      [e[0] for e in diff_events(FR, {}, [row(1, "NOT_YET_RELEASED")])],
      ["new_entry"])
check("libelle new_entry choisi sur kind — saison",
      diff_events(FR, {}, [row(1, "NOT_YET_RELEASED")])[0][1],
      "Nouvelle saison annoncée : S1")
check("libelle new_entry choisi sur kind — film",
      diff_events(FR, {}, [row(2, "NOT_YET_RELEASED", title="Le film", kind="movie")])[0][1],
      "Nouveau film : Le film")
check("passage a RELEASING => airing_started",
      [e[0] for e in diff_events(FR, {1: row(1, "NOT_YET_RELEASED")}, [row(1, "RELEASING")])],
      ["airing_started"])
check("date qui apparait => date_announced",
      [e[0] for e in diff_events(FR, {1: row(1, "NOT_YET_RELEASED")},
                                 [row(1, "NOT_YET_RELEASED", "2026-10-01")])],
      ["date_announced"])
check("rien ne bouge => aucun evenement",
      diff_events(FR, {1: row(1, "RELEASING")}, [row(1, "RELEASING")]), [])
check("un report de date ne redeclenche rien",
      diff_events(FR, {1: row(1, "NOT_YET_RELEASED", "2026-10-01")},
                  [row(1, "NOT_YET_RELEASED", "2026-11-01")]), [])
# La date vit dans event_date : la recopier dans le titre la faisait
# apparaitre deux fois dans l'encart du Brief.
check("le titre de date_announced ne recopie plus la date ISO",
      diff_events(FR, {1: row(1, "NOT_YET_RELEASED")}, [row(1, "NOT_YET_RELEASED", "2026-10-01")])[0][1],
      "Date annoncée : S1")


def prow(sid, start, precision):
    return {**row(sid, "NOT_YET_RELEASED", start), "start_date_precision": precision}


# ── Précision des dates (sql/039) ───────────────────────────────
check("date floue (annee) qui devient une date au jour => date precisee",
      [(e[0], e[1]) for e in diff_events(FR, {1: prow(1, "2027-01-01", "year")}, [prow(1, "2027-01-09", "day")])],
      [("date_announced", "Date précisée : S1")])
check("mois qui devient jour => date precisee aussi",
      len(diff_events(FR, {1: prow(1, "2027-04-01", "month")}, [prow(1, "2027-04-09", "day")])), 1)
check("premier passage apres la migration (ancienne precision inconnue) => aucun evenement en rafale",
      diff_events(FR, {1: row(1, "NOT_YET_RELEASED", "2027-01-01")}, [prow(1, "2027-01-01", "year")]), [])
check("jour reste jour (report) => toujours rien",
      diff_events(FR, {1: prow(1, "2027-01-09", "day")}, [prow(1, "2027-01-16", "day")]), [])

# ── release_rows : une date precisee doit REAPPARAITRE ──────────
OLD = {1: prow(1, "2027-01-01", "year"), 2: row(2, "NOT_YET_RELEASED")}
EVENTS = [("date_announced", "Date précisée : S1", "2027-01-09", 1),
          ("date_announced", "Date annoncée : S2", "2027-03-01", 2),
          ("new_entry", "Nouvelle saison annoncée : S3", None, 3)]
fresh, refreshed = release_rows("f1", EVENTS, {1: "e1", 2: "e2", 3: "e3"}, OLD, now_iso="2026-11-24T10:00:00+00:00")
check("release_rows: date precisee => lot ecrit en fusion, remise a non acquittee",
      [(r["entry_id"], r["acknowledged"], r["detected_at"]) for r in refreshed],
      [("e1", False, "2026-11-24T10:00:00+00:00")])
check("release_rows: premieres annonces => lot classique (doublons ignores)",
      [r["entry_id"] for r in fresh], ["e2", "e3"])
check("release_rows: entree sans id sauvegarde => ignoree",
      release_rows("f1", EVENTS, {}, OLD), ([], []))

# ── Journaux publics ────────────────────────────────────────────
check("short_id: debut d'uuid sans tirets", short_id("1a2b3c4d-5e6f-0000"), "1a2b3c4d")
check("log_label: pas de titre sans --verbose",
      log_label({"id": "1a2b3c4d-5e6f", "title_english": "Titre"}), "franchise 1a2b3c4d")

print(f"\n{failures} test(s) en echec" if failures else "\nTous les tests passent")
sys.exit(1 if failures else 0)
