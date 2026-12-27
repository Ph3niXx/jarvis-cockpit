#!/usr/bin/env python3
"""
Sauvegarde des données irremplaçables de Supabase → fichiers JSON.

Audit du 2026-08-15, vague 0 : le projet accumulait quatre mois de données
irremplaçables sans aucune sauvegarde (26 workflows, zéro dump/export).

Critère du périmètre : ce qu'aucun pipeline ne sait refabriquer À L'IDENTIQUE.

Le « à l'identique » a été ajouté le 2026-08-21 parce que la première version du
critère se lisait en regardant QUI produit la donnée (pipeline = refabriquable,
utilisateur = non) sans se demander si le producteur est encore capable de
reproduire la même chose. Il ne l'est pas dès que la donnée est datée : un
pipeline qui relit un flux RSS aujourd'hui n'y retrouve pas les items d'il y a
trois mois, il n'écrirait qu'un brief d'aujourd'hui. Sont donc dans le périmètre
en plus des saisies utilisateur : `daily_briefs`, `signal_tracking` (produites
par main.py, mais depuis des flux dont les items disparaissent),
`usage_events` (seule mesure de ce qui est réellement ouvert, horodatée, et
qu'aucun pipeline ne reconstruit) et `jarvis_conversations`.

Élargi le 2026-11-24 selon le même critère, appliqué jusqu'au bout :
  - la chaîne Once Upon a Nerd (`creator_*`) : les relevés de vues sont une
    série datée que Buffer et les pages publiques ne rendent pas après coup ;
  - les sorties datées des routines et pipelines (miroir du soir, sélection du
    jour, concepts du wiki, vocabulaire japonais, statistiques Steam du jour) ;
  - les sources fermées (Strava : API devenue payante) ;
  - les tables ORPHELINES encore en base (TFT, Last.fm, analyse hebdo,
    assistant local) : plus aucun producteur, donc plus rien ne les refabrique.
    C'est le cas extrême du critère, pas une exception.

Restent exclus, avec leur raison dans EXCLUDED : les corpus RSS bruts, les
snapshots et catalogues que leur source garde (Steam, Withings), les journaux
techniques, l'index vectoriel et l'état machine de l'assistant retiré.

Les clés d'API et les jetons sont RETIRÉS de `user_profile` et de son
historique (cf. is_secret_key) : une sauvegarde porte des données, pas des
identifiants, et les anciennes archives, en clair, se téléchargeaient depuis
le dépôt public. Le nom des clés retirées est noté dans manifest.json, pour
savoir quoi ressaisir après une restauration.

Ce script écrit EN CLAIR dans --out : le chiffrement est fait par le workflow
(.github/workflows/backup-supabase.yml, openssl avant tout envoi), et --out
refuse un dossier situé dans le dépôt, qui est public.

Comportement voulu face aux tables vides ou absentes, à ne pas « corriger » :
une table absente (404 PostgREST) fait échouer le run : un renommage ou un DROP
silencieux doit être bruyant, sinon la sauvegarde rétrécit sans prévenir. Une
table légitimement vide, elle, vaut 0 ligne et n'est pas un échec : le run ne
sort en 1 que si TOUTES les tables sont vides (sauvegarde blanche).

Transport : PostgREST avec la service key. `pg_dump` n'est pas utilisable ici,
faute de mot de passe Postgres dans les secrets du dépôt (docs/secrets.md).

Usage :
    python pipelines/backup_supabase.py                # écrit dans <tmp>/cockpit-backup
    python pipelines/backup_supabase.py --out /tmp/bk  # autre destination (hors dépôt)
    python pipelines/backup_supabase.py --dry-run      # n'écrit aucun fichier
"""

import argparse
import json
import os
import re
import sys
import tempfile
from datetime import datetime, timezone
from pathlib import Path

import requests

PAGE_SIZE = 1000
TIMEOUT = 60
FORMAT_VERSION = 2
REPO_ROOT = Path(__file__).resolve().parent.parent

# table -> colonne(s) de tri, pour une pagination déterministe. Clefs
# primaires relevées en base (le 2026-08-15, puis le 2026-11-24 pour les
# ajouts) ; une clef composée s'écrit "col1,col2". Trier est indispensable :
# sans ORDER BY, PostgREST ne garantit pas la stabilité des pages et un offset
# peut sauter ou dupliquer des lignes.
#
# Ce périmètre est AUSSI celui de la « Copie de tes données » de
# l'onglet Santé (cockpit/lib/sante-view.js::EXPORT_TABLES) : un seul critère,
# deux transports. tests/test_sante_view.mjs vérifie que les deux listes
# restent identiques.
TABLES = {
    # Carrière, le cœur de ce qui n'est pas refabricable
    "jobs": "id",
    "job_scans": "id",
    # Profil et réflexion personnelle
    "user_profile": "key",
    "user_profile_history": "id",
    "profile_facts": "id",
    "skill_radar": "id",
    "business_ideas": "id",
    "commitments": "id",
    "uncomfortable_questions": "id",
    # Médiathèque, saisies et progression
    "media_entries": "id",
    "media_progress": "id",
    "media_franchises": "id",
    "media_releases": "id",
    "jp_seen": "word",
    "jp_words": "id",  # sortie Gemini : relancée, elle ne rendrait pas les mêmes mots
    # Tracker jeux, saisies et progression
    "game_titles": "id",
    "game_progress": "id",
    "game_franchises": "id",
    "game_releases": "id",
    "gaming_wishlist": "id",
    "gaming_stats_daily": "stat_date",  # temps de jeu au jour le jour : Steam ne garde que le total
    # Divers saisis à la main
    "article_feedback": "id",
    "challenge_attempts": "id",
    "history_notes": "iso",
    # Daté, donc non refabricable à l'identique (ajouté le 2026-08-21).
    "usage_events": "id",
    "daily_briefs": "date",  # PK = la date du brief, pas un id
    "signal_tracking": "id",
    "jarvis_conversations": "id",
    # Ajoutées le 2026-11-24. La chaîne Once Upon a Nerd : catalogue, posts et
    # séries de vues (≈ 8 000 relevés, 2,2 Mo de JSON).
    "creator_episodes": "slug",
    "creator_posts": "post_id",
    "creator_post_readings": "post_id,read_at",
    "creator_public_readings": "post_id,read_at",
    "creator_audience": "network,day",
    # Sorties datées de routines et de pipelines.
    "daily_mirror": "mirror_date",
    "daily_picks": "pick_date,rank",
    "wiki_concepts": "id",
    # Veille outils : routines arrêtées, et des notes, épingles et statuts
    # posés à la main dans l'onglet.
    "claude_veille": "id",
    "claude_ecosystem": "id",
    "ai_landscape": "id",
    # Source fermée : l'API Strava est réservée aux abonnés depuis juillet 2026.
    "strava_activities": "id",
    "strava_activities_raw": "id",
    # Orphelines (ADR-57 à ADR-60) : en base, sans producteur ni lecteur.
    "tft_matches": "id",
    "tft_match_lobby": "id",
    "tft_match_traits": "id",
    "tft_match_units": "id",
    "tft_rank_history": "id",
    "music_scrobbles": "id",
    "music_scrobbles_raw": "id",
    "music_artist_tags": "artist_name",
    "music_genre_weekly": "week_start,genre",
    "music_insights_weekly": "week_start",
    "music_loved_tracks": "id",
    "music_stats_daily": "stat_date",
    "music_top_weekly": "id",
    "weekly_analysis": "id",
    "learning_recommendations": "id",
    "weekly_challenges": "id",
    "weekly_opportunities": "id",
    "rte_usecases": "id",
    "entities": "id",
    "activity_briefs": "id",
}

# Hors périmètre, chacune pour une raison écrite. tests/test_backup_supabase.py
# exige que toute table du catalogue soit dans TABLES ou ici : une
# table oubliée ne doit pas pouvoir passer pour une exclusion.
EXCLUDED = {
    "memories_vectors": "index vectoriel de l'assistant retiré : dérivé de textes "
                        "déjà sauvegardés, 16 Mo d'embeddings inutilisables sans l'indexeur",
    "jarvis_status_snapshot": "état machine éphémère de l'assistant retiré",
    "gemini_api_calls": "journal technique des appels Gemini, sans valeur après coup",
    "pipeline_health": "recalculée à chaque contrôle quotidien",
    "rte_articles": "résultats de recherche web qu'aucun écran n'a jamais lus",
    "creator_readings_removed": "relevés répétés, retirés de la chaîne : le premier et le "
                                "dernier de chaque palier sont sauvegardés",
    "anime_model_articles": "corpus public de modèles d'images, vide",
    "anime_model_sources": "réglages d'une veille jamais branchée, invisibles du cockpit "
                           "(la copie de Santé doit lire les mêmes tables)",
    "anime_model_terms": "réglages d'une veille jamais branchée, comme anime_model_sources",
    "articles": "corpus RSS public",
    "sport_articles": "corpus RSS public",
    "gaming_articles": "corpus RSS public",
    "anime_articles": "corpus RSS public",
    "news_articles": "corpus RSS public",
    "media_trailers": "bandes-annonces relues d'AniList et de TMDB à chaque passage ; "
                      "seul le « déjà vu » se perdrait",
    "steam_games_snapshot": "photo quotidienne de la bibliothèque Steam ; le temps de "
                            "jeu par jour est gardé dans gaming_stats_daily",
    "steam_game_details": "fiches du catalogue Steam, relues depuis l'API",
    "steam_achievements": "succès Steam, relus depuis l'API",
    "withings_measurements": "Withings garde l'historique (mode backfill)",
    "withings_measurements_raw": "Withings garde l'historique (mode backfill)",
}

# Tables dont certaines lignes portent un secret, et la colonne qui nomme la
# clé de chaque ligne. L'historique du profil recopie les valeurs avant/après
# de chaque champ : sans ce filtre, une clé retirée du profil survivrait dans
# son historique.
SECRET_KEY_COLUMNS = {
    "user_profile": "key",
    "user_profile_history": "field_key",
}
# Même expression que cockpit/lib/sante-view.js::isSecretKey (tests jumeaux).
SECRET_KEY_PATTERN = re.compile(
    r"(api[_-]?key|token|secret|password|passphrase|passwd|credential|private[_-]?key)",
    re.IGNORECASE,
)


def is_secret_key(name):
    """Vrai pour un nom de clé qui désigne un identifiant (clé d'API, jeton…)."""
    return bool(SECRET_KEY_PATTERN.search(str(name or "")))


def redact_rows(table, rows):
    """Retire les lignes-secrets d'une table. Rend (lignes gardées, noms retirés)."""
    column = SECRET_KEY_COLUMNS.get(table)
    if not column:
        return rows, []
    kept, removed = [], []
    for row in rows:
        name = row.get(column) if isinstance(row, dict) else None
        if is_secret_key(name):
            if name not in removed:
                removed.append(name)
            continue
        kept.append(row)
    return kept, sorted(removed)


def order_clause(order_cols):
    """'post_id,read_at' → 'post_id.asc,read_at.asc' (paramètre `order` de PostgREST)."""
    cols = [c.strip() for c in str(order_cols or "").split(",") if c.strip()]
    return ",".join(f"{c}.asc" for c in cols)


def env_required(name):
    """Read a required environment variable or exit."""
    value = os.environ.get(name)
    if not value:
        print(f"FATAL: Missing required environment variable: {name}")
        sys.exit(1)
    return value


def is_inside_repo(path):
    """Vrai si `path` désigne le dépôt ou un dossier du dépôt (qui est public)."""
    try:
        Path(path).resolve().relative_to(REPO_ROOT)
        return True
    except ValueError:
        return False


def fetch_table(base_url, headers, table, order_col):
    """Fetch every row of a table, page by page, ordered by its primary key."""
    rows = []
    offset = 0
    order = order_clause(order_col)
    while True:
        url = (
            f"{base_url}/rest/v1/{table}"
            f"?select=*&order={order}&limit={PAGE_SIZE}&offset={offset}"
        )
        resp = requests.get(url, headers=headers, timeout=TIMEOUT)
        # Pas de rattrapage silencieux : une sauvegarde partielle qui se croit
        # complète est pire que pas de sauvegarde du tout.
        resp.raise_for_status()
        page = resp.json()
        if not isinstance(page, list):
            raise RuntimeError(f"{table}: réponse inattendue ({type(page).__name__})")
        rows.extend(page)
        if len(page) < PAGE_SIZE:
            return rows
        offset += PAGE_SIZE


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out", default=os.path.join(tempfile.gettempdir(), "cockpit-backup"),
                        help="dossier de destination, hors du dépôt")
    parser.add_argument("--dry-run", action="store_true", help="n'écrit aucun fichier")
    args = parser.parse_args()

    if not args.dry_run and is_inside_repo(args.out):
        # Le dépôt est public : un dump en clair dans l'arbre de travail est à un
        # `git add -A` d'être publié. Le workflow écrit dans $RUNNER_TEMP.
        print(f"FATAL: --out {args.out} est dans le dépôt, qui est public. "
              "Choisir un dossier hors du dépôt.")
        sys.exit(1)

    base_url = env_required("SUPABASE_URL").rstrip("/")
    service_key = env_required("SUPABASE_SERVICE_KEY")
    headers = {
        "apikey": service_key,
        "Authorization": f"Bearer {service_key}",
        "Accept": "application/json",
    }

    if not args.dry_run:
        os.makedirs(args.out, exist_ok=True)

    counts = {}
    failures = []
    redacted = {}

    for table, order_col in TABLES.items():
        try:
            rows = fetch_table(base_url, headers, table, order_col)
        except Exception as exc:  # noqa: BLE001 : on veut le nom de la table dans le rapport
            print(f"   [FAIL] {table}: {exc}")
            failures.append(table)
            continue

        rows, removed = redact_rows(table, rows)
        if removed:
            redacted[table] = removed
        counts[table] = len(rows)
        note = f" ({len(removed)} clé(s) secrète(s) retirée(s))" if removed else ""
        print(f"   [OK]   {table}: {len(rows)} lignes{note}")

        if not args.dry_run:
            path = os.path.join(args.out, f"{table}.json")
            with open(path, "w", encoding="utf-8") as handle:
                json.dump(rows, handle, ensure_ascii=False, indent=1, default=str)

    total = sum(counts.values())
    manifest = {
        "format_version": FORMAT_VERSION,
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "project_url": base_url,
        "tables": counts,
        "failed_tables": failures,
        # Noms des clés retirées (jamais leurs valeurs) : à ressaisir après une
        # restauration, depuis leur console d'origine.
        "redacted_keys": redacted,
        "total_rows": total,
    }

    if not args.dry_run:
        with open(os.path.join(args.out, "manifest.json"), "w", encoding="utf-8") as handle:
            json.dump(manifest, handle, ensure_ascii=False, indent=2)

    print(f"\n{len(counts)}/{len(TABLES)} tables, {total} lignes au total")

    # Échouer bruyamment : c'est précisément le défaut relevé sur weekly_analysis
    # et sur les 4 pipelines RSS, un run vert qui n'a rien produit.
    if failures:
        print(f"FATAL: {len(failures)} table(s) en échec : {', '.join(failures)}")
        sys.exit(1)
    if total == 0:
        print("FATAL: sauvegarde vide, aucune ligne récupérée sur aucune table.")
        sys.exit(1)

    if not args.dry_run:
        print(f"Sauvegarde complète, en clair dans {args.out} (à chiffrer avant tout envoi).")
    else:
        print("Sauvegarde complète (dry-run, rien d'écrit).")


if __name__ == "__main__":
    main()
