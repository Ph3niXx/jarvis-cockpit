"""Socle partagé des pipelines : transport Supabase, appels à Gemini notés en
base, et détection d'événements des syncs de la médiathèque (AniList, TMDB).

Ces fonctions ne connaissent AUCUNE source : diff_events compare des lignes
déjà normalisées au contrat commun (source_id, kind, airing_status,
start_date), et les helpers Supabase sont du transport pur. Toute logique
spécifique à une API reste dans le pipeline qui la porte.

Extrait de pipelines/anime_tracker_sync.py sans réécriture — voir
tests/test_media_tracker_common.py qui verrouille le comportement.

CONFIDENTIALITÉ : le dépôt est public, les journaux d'Actions aussi. Les
pipelines n'impriment que des identifiants opaques et des compteurs
(log_label) ; les titres ne sortent qu'avec --verbose, en local.
"""
import os
import re
import sys
import time
from datetime import datetime, timedelta, timezone

import requests


# ── Supabase REST (service key) ─────────────────────────────────
def sb_env():
    url = os.environ.get("SUPABASE_URL")
    key = os.environ.get("SUPABASE_SERVICE_KEY")
    if not url or not key:
        print("FATAL: SUPABASE_URL / SUPABASE_SERVICE_KEY manquants")
        sys.exit(1)
    return url, {"apikey": key, "Authorization": f"Bearer {key}", "Content-Type": "application/json"}


def sb_get(url, headers, table, qs):
    r = requests.get(f"{url}/rest/v1/{table}?{qs}", headers=headers, timeout=30)
    r.raise_for_status()
    return r.json()


def sb_upsert(url, headers, table, rows, on_conflict, ignore_dupes=False):
    if not rows:
        return []
    prefer = "resolution=ignore-duplicates" if ignore_dupes else "resolution=merge-duplicates"
    h = {**headers, "Prefer": f"{prefer},return=representation"}
    r = requests.post(f"{url}/rest/v1/{table}?on_conflict={on_conflict}", headers=h, json=rows, timeout=30)
    r.raise_for_status()
    return r.json()


def sb_patch(url, headers, table, qs, body):
    r = requests.patch(f"{url}/rest/v1/{table}?{qs}", headers=headers, json=body, timeout=30)
    r.raise_for_status()


def sb_delete(url, headers, table, qs):
    r = requests.delete(f"{url}/rest/v1/{table}?{qs}", headers=headers, timeout=30)
    r.raise_for_status()


def has_column(url, headers, table, column):
    """Vrai si `column` existe dans `table`.

    Sert à écrire une colonne ajoutée par une migration pas encore appliquée
    (sql/039_media_date_precision.sql) SANS casser le sync : PostgREST répond
    400 sur une colonne inconnue, et un upsert qui la porterait échouerait en
    entier. Tant que la migration n'est pas là, le sync se comporte comme avant.
    """
    r = requests.get(f"{url}/rest/v1/{table}?select={column}&limit=1", headers=headers, timeout=30)
    if r.status_code == 200:
        return True
    if r.status_code == 400:
        return False
    r.raise_for_status()
    return False


# ── Appels à Gemini ─────────────────────────────────────────────
# Google ne donne pas la consommation de l'offre gratuite : chaque appel laisse
# une ligne dans gemini_api_calls, et l'onglet Stacks les additionne. Un refus
# d'accès ou de modèle cite « generateContent » : « rate » seul n'y dit rien.
QUOTA_REFUSAL = re.compile(r"\b429\b|RESOURCE_EXHAUSTED|quota|\brate.?limit", re.IGNORECASE)


def ask_gemini(client, url, headers, pipeline, step, model, prompt, **options):
    """Un appel à Gemini : rend sa réponse, ou lève son erreur.

    Les deux laissent une ligne, et un nouvel essai est un appel de plus. Une
    ligne qui ne s'écrit pas n'arrête jamais le passage.
    """
    started, response, error = time.monotonic(), None, None
    try:
        response = client.models.generate_content(model=model, contents=prompt, **options)
    except Exception as exc:  # noqa: BLE001 (notée, puis levée)
        error = exc
    latency_ms = int((time.monotonic() - started) * 1000)
    try:
        said = None if error is None else str(error)
        usage = getattr(response, "usage_metadata", None)
        requests.post(f"{url}/rest/v1/gemini_api_calls", headers=headers, timeout=5, json={
            "pipeline": pipeline,
            "step": step,
            "model": model,
            "status": "ok" if error is None else "rate_limit" if QUOTA_REFUSAL.search(said) else "error",
            "prompt_chars": len(prompt),
            "response_chars": len(response.text or "") if error is None else None,
            "input_tokens": getattr(usage, "prompt_token_count", None),
            "output_tokens": getattr(usage, "candidates_token_count", None),
            "total_tokens": getattr(usage, "total_token_count", None),
            "latency_ms": latency_ms,
            "error_message": said and said[:500],
        }).raise_for_status()
    except Exception as exc:  # noqa: BLE001
        print(f"   [WARN] appel à Gemini non noté : {exc}")
    if error is not None:
        raise error
    return response


# ── Journaux publics ────────────────────────────────────────────
def short_id(value):
    """Début d'un uuid : assez pour retrouver la ligne en base, opaque ailleurs."""
    return str(value or "?").replace("-", "")[:8]


def skipped_verdict(skipped, total):
    """Code de sortie d'un passage qui a sauté des œuvres : rouge s'il les a toutes sautées."""
    if not skipped:
        return 0
    if skipped == total:
        print(f"::error::Les {total} œuvre(s) suivies ont toutes échoué : clé refusée, source ou base en panne.")
        return 1
    print(f"::warning::{skipped} œuvre(s) sautée(s) sur {total}, voir les lignes WARN.")
    return 0


def log_label(franchise, verbose=False):
    """Libellé d'une franchise dans les journaux.

    Par défaut un identifiant opaque (début de l'uuid Supabase) : les journaux
    d'Actions d'un dépôt public sont lisibles par tout compte GitHub, et une
    liste de titres y republiait chaque jour la bibliothèque. Le titre ne sort
    qu'avec --verbose, pour un diagnostic local.
    """
    fid = f"franchise {short_id(franchise.get('id'))}"
    if not verbose:
        return fid
    title = franchise.get("title_english") or franchise.get("title_romaji")
    return f"{fid} ({title})" if title else fid


# ── Détection d'événements ──────────────────────────────────────
def diff_events(franchise, old_by_source_id, fresh_rows):
    """Compare l'état DB aux lignes fraîches -> [(event_type, title, event_date, source_id)].

    `date_announced` part quand une date apparaît, et aussi quand une date
    floue (mois ou année seuls) devient une date au jour, à condition que les
    deux lignes portent start_date_precision (sql/039). Sans la colonne, rien
    ne change : un report de date ne redéclenche toujours rien.
    La date n'est plus recopiée en fin de titre (« Date annoncée : X », un tiret, la date ISO) :
    elle vit dans event_date et s'affichait deux fois dans le Brief.
    """
    events = []
    for row in fresh_rows:
        sid = row["source_id"]
        old = old_by_source_id.get(sid)
        label = row.get("title_english") or row.get("title_romaji") or f"#{sid}"
        if old is None:
            what = "Nouvelle saison annoncée" if row["kind"] == "season" else (
                "Nouveau film" if row["kind"] == "movie" else "Nouvelle entrée")
            events.append(("new_entry", f"{what} : {label}", row.get("start_date"), sid))
            continue
        if old.get("airing_status") != "RELEASING" and row.get("airing_status") == "RELEASING":
            events.append(("airing_started", f"Diffusion commencée : {label}", row.get("start_date"), sid))
        if not old.get("start_date") and row.get("start_date"):
            events.append(("date_announced", f"Date annoncée : {label}", row["start_date"], sid))
        elif (row.get("start_date") and row.get("start_date_precision") == "day"
              and old.get("start_date_precision") in ("month", "year")):
            events.append(("date_announced", f"Date précisée : {label}", row["start_date"], sid))
    return events


def release_rows(franchise_id, events, id_by_sid, old_by_source_id, now_iso=None):
    """Lignes media_releases à écrire -> (à insérer, à rafraîchir).

    Une date PRÉCISÉE réutilise le type date_announced, déjà présent pour
    l'entrée (UNIQUE(entry_id, event_type)) : une insertion qui ignore les
    doublons la perdrait. Elle part donc dans le second lot, écrit en fusion,
    avec detected_at remis à maintenant et acknowledged à faux : l'événement
    réapparaît dans le bandeau et dans le Brief.
    """
    now_iso = now_iso or datetime.now(timezone.utc).isoformat()
    fresh, refreshed = [], []
    for (etype, title, edate, sid) in events:
        entry_id = id_by_sid.get(sid)
        if not entry_id:
            continue
        row = {"franchise_id": franchise_id, "entry_id": entry_id, "event_type": etype,
               "title": title, "event_date": edate}
        old = old_by_source_id.get(sid)
        if etype == "date_announced" and old is not None and old.get("start_date"):
            refreshed.append({**row, "detected_at": now_iso, "acknowledged": False})
        else:
            fresh.append(row)
    return fresh, refreshed


# ── Bandes-annonces (sql/041) ───────────────────────────────────
# On ne cherche que pour ce qui n'est pas encore entièrement sorti. Les sites
# sont ceux que l'écran sait ouvrir (mediatheque-view.js::trailerUrl).
TRAILER_STATUSES = {"NOT_YET_RELEASED", "RELEASING"}
TRAILER_SITES = {"youtube", "dailymotion", "vimeo"}
# TMDB ajoute parfois une vidéo des mois après sa mise en ligne : elle
# s'affiche, elle n'est pas une nouvelle.
TRAILER_NEWS_DAYS = 30


def wants_trailers(row):
    return row.get("airing_status") in TRAILER_STATUSES and row.get("kind") != "manga"


def trailer_rows(franchise_id, entry_id, old, videos, now=None):
    """Lignes media_trailers d'une entrée.

    `videos` : [{site, video_key, kind, title, lang, published_at}], normalisées
    par chaque pipeline. `old` : l'entrée telle qu'elle était en base, None si le
    sync vient de la découvrir (sa bande-annonce est alors une vraie nouvelle).
    Une ligne déjà en base n'est jamais réécrite : l'insertion ignore les doublons.
    """
    now = now or datetime.now(timezone.utc)
    first_pass = old is not None and not old.get("trailers_checked_at")
    out = []
    for v in videos:
        site = (v.get("site") or "").lower()
        if site not in TRAILER_SITES or not v.get("video_key"):
            continue
        published = v.get("published_at")
        late = False
        if published:
            late = datetime.fromisoformat(published.replace("Z", "+00:00")) < now - timedelta(days=TRAILER_NEWS_DAYS)
        elif not first_pass:
            published = now.isoformat()
        out.append({
            "franchise_id": franchise_id, "entry_id": entry_id,
            "site": site, "video_key": str(v["video_key"]),
            "kind": v.get("kind") or "trailer", "title": v.get("title"), "lang": v.get("lang"),
            "published_at": published, "acknowledged": first_pass or late,
        })
    return out


def save_trailers(url, headers, rows, checked_entry_ids):
    """Écrit les bandes-annonces, PUIS date la recherche. Dans l'autre ordre, une
    écriture ratée ferait passer d'anciennes vidéos pour des nouveautés.
    Rend le nombre de nouveautés réellement insérées."""
    saved = sb_upsert(url, headers, "media_trailers", rows, "entry_id,site,video_key", ignore_dupes=True)
    if checked_entry_ids:
        sb_patch(url, headers, "media_entries", f"id=in.({','.join(checked_entry_ids)})",
                 {"trailers_checked_at": datetime.now(timezone.utc).isoformat()})
    return sum(1 for r in saved if not r.get("acknowledged"))
