# Arborescence du repo

Vue lisible du repo. Source de vérité fonctionnelle : `docs/architecture/pipelines.yaml`, `dependencies.yaml`, `layers.yaml`. Source de vérité de la sidebar : `cockpit/nav.js`.

## Top-level

| Chemin | Rôle |
|---|---|
| `main.py` | Pipeline quotidien Gemini (RSS + web search + brief, lancé par GH Actions) |
| `index.html` | Coquille React — charge React/Babel + `cockpit/*` |
| `mediatheque.html` | Deuxième page d'entrée : médiathèque seule, PWA installable iOS (pas de sidebar, 2 scripts Babel contre 29 pour `index.html`) |
| `requirements.txt` | feedparser, google-genai, requests, pyyaml |
| `manifest.json` | PWA manifest (theme rouille Dawn) |
| `manifest-mediatheque.json` | PWA manifest dédié à `mediatheque.html` (`start_url`, icône, `theme_color` propres) |
| `sw.js` | Service worker PWA (cache-first shell, network-only API) |
| `assets/` | Icônes PWA (`icon-cockpit-180.png`, `icon-mediatheque-180.png` + sources `.svg`) |
| `CLAUDE.md` | Index minimal pour les sessions Claude Code |
| `.gitmessage` | Template de commit avec checklist "Specs mises à jour" |

## `cockpit/` — Handoff React (Dawn / Obsidian / Atlas)

| Fichier | Rôle |
|---|---|
| `app.jsx` | Router + theme switcher + panel keys |
| `sidebar.jsx` | Sidebar collapsible + 6 groupes |
| `home.jsx` | Brief du jour (poste de pilotage, synthèse, dernière sélection, signaux de la semaine) |
| `panel-*.jsx` | 22 panels (dont `panel-veille.jsx`, mutualisé sur 6 corpus) ; avec `home.jsx` pour le Brief, 28 onglets visibles |
| `components-mobile.jsx` | `window.PanelSection` + `window.useIsMobile` — repli `<details>` sous 760px, passe-plat exact au-dessus (portage mobile, ADR-46) |
| `styles.css` + `styles-*.css` | Shell + stylesheets par domaine |
| `themes.js` | `THEMES = {dawn, obsidian, atlas}` |
| `icons.jsx` | `<Icon name=... />` système commun |
| `nav.js` | Sidebar — source unique `window.COCKPIT_NAV` (consommée par data.js + data-loader.js) ; logique pure de la barre d'onglets mobile (`window.cockpitNav`, testée par `tests/test_nav_view.mjs`) |
| `command-palette.jsx` | Palette Ctrl+K : onglets, articles, fiches du wiki, création d'une idée |
| `data.js` + `data-*.js` | Schémas de référence (override à runtime) |

### `cockpit/lib/`

| Fichier | Rôle |
|---|---|
| `supabase.js` | Client + REST wrappers + JWT rotation |
| `mobile-view.js` | Logique pure du portage mobile — palier 760px, libellés du délai de garde du loader (`window.mobileView`, testé par `tests/test_mobile_view.mjs`) |
| `auth.js` | Google OAuth overlay + `waitForAuth()` |
| `telemetry.js` | `track()` best-effort → `usage_events` |
| `data-loader.js` | `bootTier1` (Home sync) + `loadPanel` (Tier 2 lazy) |
| `bootstrap.js` | Entrypoint cockpit : auth → Tier 1 → mount React |
| `boot-mediatheque.js` | Entrypoint PWA `mediatheque.html` : auth → Tier 2 seul → mount React (pas de Tier 1) |
| `*-view.js` (`creator`, `games`, `jobs`, `mediatheque`, `sante`) | Logique pure d'un onglet (calculs, libellés), exposée sur `window.creatorView`, `gamesView`, `jobsView`, `mdtView`, `santeView` et testée sous node par `tests/test_*_view.mjs` |
| `anilist.js` · `tmdb.js` | Clients navigateur AniList et TMDB de la Médiathèque (recherche, liens « Regarder ») |
| `dialog.js` · `wiki-tooltip.js` | Toasts, confirmation et saisie thémés (remplacent `alert`/`confirm`/`prompt`) ; infobulle des termes du wiki |

## `pipelines/` — Pipelines de sync API → Supabase

| Fichier | Cron (UTC) | Cible |
|---|---|---|
| `strava_sync.py` | aucun, en pause depuis le 2026-08-25 (ADR-48) | `strava_activities` (+ raw) |
| `withings_sync.py` | 04:45 | `withings_measurements` (+ raw) |
| `steam_sync.py` | 05:30 | `steam_*`, `gaming_stats_daily` |
| `creator_sync.py` | 8 passages (04:17 à 23:53) | `creator_*` |
| `sport_sync.py` | 06:30 | `sport_articles` |
| `gaming_sync.py` | 06:45 | `gaming_articles` |
| `anime_sync.py` | 07:00 | `anime_articles` |
| `news_sync.py` | 07:15 | `news_articles` |
| `anime_tracker_sync.py` · `tmdb_tracker_sync.py` | 07:30 · 07:45 | `media_entries`, `media_releases`, `media_franchises` |
| `jp_vocab_sync.py` | 08:00 | `jp_words` |
| `igdb_tracker_sync.py` | 08:30 | `game_*` |
| `veille_picks.py` | aucun : à la fin de chaque run de `daily_digest` (workflow_run) | `daily_picks` |
| `pipeline_health.py` | 09:00 | `pipeline_health` |
| `backup_supabase.py` | dimanche 04:00 | archive chiffrée en artefact de run (aucune table) |
| `media_tracker_common.py` · `igdb_client.py` · `igdb_map.py` | — | Modules partagés (transport Supabase, client et traduction IGDB) |
| `tmdb_sync.py` | aucun workflow (dormant) | `anime_articles` |
| `requirements-*.txt` | — | Dépendances isolées par pipeline |

Source canonique des crons : [`pipelines.yaml`](pipelines.yaml).

## `scripts/`

| Fichier | Rôle |
|---|---|
| `strava_oauth_init.py` | One-shot OAuth Strava (local, pour obtenir le refresh token) |
| `withings_oauth_init.py` | One-shot OAuth Withings |
| `sync-sw.mjs` | Régénère `STATIC[]` et bumpe `CACHE` dans `sw.js` |
| `validate_architecture.py` | CI `validate-arch` |
| `lint_specs_produit.py` | CI `lint-specs` |
| `validate_spec.py` | CI `validate-spec` (`jarvis/spec.json`, et synchro de ses onglets avec `docs/specs/index.json` et `cockpit/nav.js`) |
| `lint_claude_md.py` | CI `lint-claude-md` |

Ces quatre scripts sont les linters bloquants (commande unique dans `CLAUDE.md`). `lint_known_sections.py` est parti avec la chaîne signals de l'assistant local (ADR-57).

## `sql/` — Migrations Supabase (root)

| Fichier | Rôle |
|---|---|
| `tft_migration.sql` | Migration TFT (tables gardées en base, orphelines depuis ADR-59) |
| `005_rls_lockdown.sql` | RLS : restriction anon (SELECT only) |
| `006_rls_authenticated.sql` | RLS : migration anon → authenticated |
| `011_claude_veille.sql` | Table `claude_veille` |
| `012_claude_ecosystem.sql` | Table `claude_ecosystem` (la table `history_notes`, en base, n'a pas de migration versionnée : cf. `docs/specs/tab-history.md`) |
| `013_jobs_inherit_status.sql` | Trigger `jobs_inherit_user_status` |
| `037` à `038` | Tables de la chaîne Once Upon a Nerd (`creator_*`) |
| `039_media_date_precision.sql` · `040_pipeline_health_statuts.sql` | Colonne `media_entries.start_date_precision` (ADR-66) ; statuts `degraded` et `paused` de `pipeline_health` (ADR-68). Écrites le 2026-11-24, **non appliquées** au 2026-11-26 : le code tourne sans elles, en mode dégradé |

Migrations 001 à 008 rangées à part : `jarvis/migrations/` (voir plus bas).

## `.github/workflows/` — Crons GitHub Actions

| Fichier | Rôle |
|---|---|
| `daily_digest.yml` | Cron quotidien 03:23 UTC (`main.py`) |
| `veille-picks.yml` | Sélection de la veille, lancée par la fin de `daily_digest.yml` (workflow_run) |
| `strava-sync.yml` · `withings-sync.yml` · `steam-sync.yml` | API perso (Strava en lancement manuel seulement) |
| `sport-sync.yml` · `gaming-sync.yml` · `anime-sync.yml` · `news-sync.yml` | Crons RSS satellites |
| `creator-sync.yml` | Once Upon a Nerd, 8 passages par jour + `workflow_dispatch` (Edge Function `creator-refresh`) |
| `anime-tracker-sync.yml` · `tmdb-tracker-sync.yml` · `jp-vocab-sync.yml` · `igdb-tracker-sync.yml` | Médiathèque et Mes jeux |
| `pipeline-health.yml` · `backup-supabase.yml` | Contrôle de santé quotidien, sauvegarde chiffrée hebdomadaire |
| `validate-arch.yml` · `arch-drift-check.yml` | Garde-fous archi |
| `validate-spec.yml` · `spec-drift-check.yml` · `lint-specs.yml` | Garde-fous specs |
| `lint-claude-md.yml` | Garde-fou de `CLAUDE.md` |
| `sw-sync.yml` | Sync auto du `STATIC[]` dans `sw.js` |
| `tests.yml` | Lance tous les `tests/test_*.mjs` (node) et `tests/test_*.py` (python) sur push `main` + PR |

## `jarvis/` : catalogue, migrations et seed

L'assistant local qui donnait son nom au dossier a été retiré le 2026-11-24 (ADR-57), avec `jarvis_data/`. Il reste :

| Chemin | Rôle |
|---|---|
| `spec.json` | Catalogue des onglets, lu par `scripts/validate_spec.py` (CI `validate-spec`) et par Jarvis Lab |
| `migrations/` | Migrations 001 à 008 : tables encore en base, y compris celles de l'assistant, gardées orphelines |
| `seed/` | Jeu d'essai de Jobs Radar |
| `README.md` | Note sur ce qui reste et pourquoi |

## `docs/` — Documentation versionnée

| Sous-dossier | Contenu |
|---|---|
| `specs/` | 28 specs d'onglets actifs (`tab-*.md`) + `_archive/` (onglets retirés) + `index.json` + `_template.md` + [`MAINTENANCE.md`](../specs/MAINTENANCE.md) |
| `architecture/` | `layers.yaml`, `pipelines.yaml`, `dependencies.yaml`, `flows/`, `decisions.md`, `repo-structure.md`, `README.md` |
| `audits/` · `veille-claude/` · `prompts/` | Outputs des routines Cowork (veille, audits, prompts) |
| `cowork-routines/` | Procédures des routines automatisées (Cowork desktop + routines Claude Code distantes, ex. Jobs Radar — ADR-19). Dossier non renommé `agent-routines/` (trop de refs). |
| `*-setup.md` | Procédures de setup pour pipelines Strava / Withings / Steam |
| [`secrets.md`](../secrets.md) | Liste des GitHub Secrets |
| [`telemetry.md`](../telemetry.md) | Events `usage_events` instrumentés |
