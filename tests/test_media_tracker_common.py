"""diff_events est source-agnostique : elle ne lit que des lignes normalisées.
ask_gemini laisse une ligne par appel, avec le vrai motif d'un refus.
Run: python tests/test_media_tracker_common.py
"""
import contextlib
import io
import sys
import types
from pathlib import Path

if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "pipelines"))
import media_tracker_common  # noqa: E402
from media_tracker_common import (ask_gemini, diff_events, release_rows, log_label, short_id,  # noqa: E402
                                  save_trailers, skipped_verdict, trailer_rows, wants_trailers)  # noqa: E402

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

# ── ask_gemini : un appel, une ligne ────────────────────────────
class Model:
    """Un faux Gemini : répond, ou refuse."""

    def __init__(self, answer):
        self.models, self.answer = self, answer

    def generate_content(self, **asked):
        Model.asked = asked
        if isinstance(self.answer, Exception):
            raise self.answer
        return self.answer


rows = []


def base_ok(url, headers, json, timeout):
    rows.append({"url": url, **json})
    return types.SimpleNamespace(raise_for_status=lambda: None)


def base_down(*args, **kw):
    raise media_tracker_common.requests.ConnectionError("coupure")


def base_refuses(*args, **kw):
    return types.SimpleNamespace(raise_for_status=lambda: base_down())


def ask(answer, post=base_ok, **options):
    """(réponse ou erreur, ligne écrite, journal)"""
    saved, media_tracker_common.requests.post = media_tracker_common.requests.post, post
    rows.clear()
    said = io.StringIO()
    try:
        with contextlib.redirect_stdout(said):
            try:
                got = ask_gemini(Model(answer), "https://base", {}, "essai.py", "etape", "modele", "Bonjour", **options)
            except Exception as exc:  # noqa: BLE001
                got = exc
    finally:
        media_tracker_common.requests.post = saved
    return got, rows[0] if rows else None, said.getvalue()


ANSWER = types.SimpleNamespace(text="Salut", usage_metadata=types.SimpleNamespace(
    prompt_token_count=3, candidates_token_count=2, total_token_count=5))
got, line, _ = ask(ANSWER, config="reglages")
check("appel reussi : la demande part entiere, la reponse est rendue",
      (Model.asked, got is ANSWER), ({"model": "modele", "contents": "Bonjour", "config": "reglages"}, True))
check("... et sa ligne a toutes les colonnes de gemini_api_calls",
      {**line, "latency_ms": line["latency_ms"] >= 0},
      {"url": "https://base/rest/v1/gemini_api_calls", "pipeline": "essai.py", "step": "etape", "model": "modele",
       "status": "ok", "prompt_chars": 7, "response_chars": 5, "input_tokens": 3, "output_tokens": 2,
       "total_tokens": 5, "latency_ms": True, "error_message": None})

REFUSALS = {
    "error": [
        "404 NOT_FOUND. models/x is not found for API version v1beta, or is not supported for generateContent.",
        "403 PERMISSION_DENIED. Requests to this API method google.ai.generativelanguage.v1beta."
        "GenerativeService.GenerateContent are blocked.",
        "400 INVALID_ARGUMENT. API key not valid. Please pass a valid API key.",
        "400 INVALID_ARGUMENT. The input token count (142900) exceeds the maximum number of tokens allowed.",
        "503 UNAVAILABLE. This model is currently experiencing high demand.",
    ],
    "rate_limit": [
        "429 RESOURCE_EXHAUSTED. You exceeded your current quota, please check your plan.",
        "Quota exceeded for metric generate_requests_per_minute.",
        "Rate limit reached, retry later.",
    ],
}
for status, messages in REFUSALS.items():
    check(f"refus notes {status}", [ask(Exception(m))[1]["status"] for m in messages], [status] * len(messages))
boom = Exception("503 UNAVAILABLE. " + "x" * 900)
got, line, _ = ask(boom)
check("appel rate : l'erreur de Gemini remonte, sa ligne la garde, coupee",
      (got is boom, line["error_message"], line["response_chars"]), (True, str(boom)[:500], None))
check("une ligne qui ne s'ecrit pas n'arrete rien, et le journal le dit",
      [(ask(a, post)[0] is a, "non noté" in ask(a, post)[2]) for a in (ANSWER, boom) for post in (base_down, base_refuses)],
      [(True, True)] * 4)

# ── Bandes-annonces (sql/041) ─────────────────────────────────
from datetime import datetime, timezone  # noqa: E402

NOW_T = datetime(2026, 12, 23, 8, 0, tzinfo=timezone.utc)
VID = {"site": "YouTube", "video_key": "k1"}
KNOWN = {"trailers_checked_at": "2026-12-22T08:00:00+00:00"}


def trailer(old, video=VID):
    r = trailer_rows("f1", "e1", old, [video], NOW_T)
    return (r[0]["acknowledged"], r[0]["published_at"]) if r else None


check("on cherche pour ce qui est attendu ou en cours, jamais pour un manga",
      [wants_trailers(r) for r in ({"airing_status": "NOT_YET_RELEASED", "kind": "movie"}, {"airing_status": "RELEASING", "kind": "season"},
                                   {"airing_status": "FINISHED", "kind": "movie"}, {"airing_status": "RELEASING", "kind": "manga"})],
      [True, True, False, False])
check("premier passage : deja en ligne, pas une nouvelle, aucune date inventee", trailer({"trailers_checked_at": None}), (True, None))
check("passage suivant : nouvelle, datee du jour ou on l'a vue", trailer(KNOWN), (False, NOW_T.isoformat()))
check("entree decouverte par le sync : sa bande-annonce est une nouvelle", trailer(None), (False, NOW_T.isoformat()))
check("la date de la source prime", trailer(KNOWN, {**VID, "published_at": "2026-12-20T16:00:00.000Z"}), (False, "2026-12-20T16:00:00.000Z"))
check("ajoutee des mois apres sa mise en ligne : affichee, pas annoncee", trailer(KNOWN, {**VID, "published_at": "2026-06-01T16:00:00.000Z"})[0], True)
check("site inconnu ou identifiant absent : ignores", [trailer(KNOWN, {"site": "Ailleurs", "video_key": "k"}), trailer(KNOWN, {"site": "YouTube"})], [None, None])

calls = []
keep = (media_tracker_common.sb_upsert, media_tracker_common.sb_patch)


def refuse(*a, **k):
    raise RuntimeError("base muette")


media_tracker_common.sb_patch = lambda u, h, table, qs, body: calls.append((table, qs, list(body)))
media_tracker_common.sb_upsert = lambda u, h, table, rows, key, ignore_dupes=False: calls.append((table, key, ignore_dupes)) or [{"acknowledged": True}, {"acknowledged": False}]
check("save_trailers compte les nouveautes inserees", save_trailers("u", {}, [{}], ["e1", "e2"]), 1)
check("les videos d'abord, la date de recherche ensuite ; un doublon garde son « vu »", calls,
      [("media_trailers", "entry_id,site,video_key", True), ("media_entries", "id=in.(e1,e2)", ["trailers_checked_at"])])
calls.clear()
media_tracker_common.sb_upsert = refuse
try:
    save_trailers("u", {}, [{}], ["e1"])
except RuntimeError:
    pass
check("ecriture ratee : la recherche n'est pas datee, le prochain passage recommence", calls, [])
media_tracker_common.sb_upsert, media_tracker_common.sb_patch = keep


with contextlib.redirect_stdout(io.StringIO()) as said:
    codes = [skipped_verdict(*c) for c in ((0, 0), (0, 8), (1, 8), (8, 8))]
check("toutes les oeuvres sautees : rouge ; une seule : un avertissement",
      (codes, [line[:9] for line in said.getvalue().splitlines()]), ([0, 0, 0, 1], ["::warning", "::error::"]))

print(f"\n{failures} test(s) en echec" if failures else "\nTous les tests passent")
sys.exit(1 if failures else 0)
