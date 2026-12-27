# Arborescence du repo

Vue lisible du repo. Source de vérité fonctionnelle : `docs/architecture/pipelines.yaml`, `dependencies.yaml`, `layers.yaml`. Source de vérité de la navigation : `cockpit/nav.js`.

## Top-level

| Chemin | Rôle |
|---|---|
| `main.py` | Pipeline quotidien Gemini (RSS + web search + brief, lancé par GH Actions) |
| `index.html` | Page du cockpit : charge React et `cockpit/*` ; Babel seulement s'il reste un fichier à compiler |
| `mediatheque.html` | Deuxième page d'entrée : la Médiathèque seule, installable à part, sans navigation |
| `requirements.txt` | feedparser, google-genai, requests, pyyaml |
| `manifest.json`, `manifest-mediatheque.json` | Manifestes des deux applications installables (couleurs claires et sombres, icônes ; raccourcis pour le cockpit) |
| `sw.js` | Service worker PWA (cache-first shell, network-only API) |
| `assets/` | Icônes (`icon-*.svg` et leurs PNG), écrans de lancement (`lancement-*.png`), polices (`fonts/`, licence OFL) |
| `README.md` | Présentation du projet, commandes, où lire la suite |
| `CLAUDE.md` | Index minimal pour les sessions Claude Code |
| `.gitmessage` | Template de commit avec checklist "Specs mises à jour" |

## `cockpit/` : l'interface

Règles visuelles, pièces du kit et écrans : [design-system.md](design-system.md).

| Fichier | Rôle |
|---|---|
| `tokens.css` | Couleurs des trois matières, jour et nuit, polices, mesures. Seule feuille où une couleur s'écrit en dur |
| `ui.css`, `ui.jsx` | Le kit : toutes les pièces des onglets (`window.UI`) |
| `shell.css`, `shell.jsx` | La coque : navigation (panneau, rail, colonne du Duo, barre), voyants, thème, bandeau d'une collecte en panne, écrans d'attente et d'échec, fenêtre « En faire une idée » (`window.Shell`) |
| `app.jsx` | Router, raccourcis clavier, chargement des onglets |
| `home.jsx` | Brief du jour (gestes à faire, fiche, soirée, signaux) : l'exemple de référence du kit |
| `panel-*.jsx` | 22 panels (dont `panel-veille.jsx`, mutualisé sur 6 corpus) ; avec `home.jsx` pour le Brief, 28 onglets visibles |
| `styles-*.css` | Une feuille par onglet, sur le kit (sauf l'Atlas), plus celles de la palette et de la fenêtre d'une idée |
| `icons.jsx` | `<Icon name=... />`, le jeu d'icônes commun |
| `nav.js` | Navigation : source unique `window.COCKPIT_NAV` ; recherche d'un onglet, onglets les plus ouverts, reprise du dernier, texte d'une idée (`window.cockpitNav`, `tests/test_nav_view.mjs`) |
| `command-palette.jsx` | Palette Ctrl+K : onglets, articles, fiches du wiki, idées du Carnet ; crée une idée ou poursuit dans la Recherche |
| `components-ticket.jsx` | Fenêtre d'une idée du Carnet, nouvelle ou à modifier |

### `cockpit/lib/`

| Fichier | Rôle |
|---|---|
| `supabase.js` | Client Supabase et session toujours fraîche ; `sb.query` pour lire, `sb.write` pour écrire |
| `jsx-loader.js`, `jsx-worker.js` | Compilent les `.jsx` une fois par version et gardent le résultat ; le second, d'avance et hors de la page, après une mise en ligne (`tests/test_jsx_loader.mjs`) |
| `theme.js` | Jour, nuit ou automatique, posé avant les feuilles de style (`window.cockpitTheme`, `tests/test_theme.mjs`) |
| `mobile-view.js` | Téléphone ou PC pour la télémétrie, libellés du délai de garde du démarrage (`tests/test_mobile_view.mjs`) |
| `auth.js` | Google OAuth overlay + `waitForAuth()` |
| `telemetry.js` | `track()` best-effort → `usage_events` |
| `data-loader.js` | `bootTier1` (Brief, au démarrage), `loadPilot*` (gestes et soirée du Brief, voyants, une fois la page affichée), `loadPanel` (Tier 2, à l'ouverture d'un onglet) |
| `bootstrap.js` | Entrypoint cockpit : auth → Tier 1 → mount React |
| `boot-mediatheque.js` | Entrypoint PWA `mediatheque.html` : auth → Tier 2 seul → mount React (pas de Tier 1) |
| `article-view.js`, `signals-view.js`, `veille-view.js` | Calculs partagés par plusieurs onglets : titre, résumé, source et rubrique d'un article ; termes qui montent ; sujets repris par plusieurs sources |
| `search-words.js` | Comprend une saisie pour la Recherche, l'Historique et la palette : tous les mots, équivalents français et anglais (`window.searchWords`) |
| `*-view.js` (`brief`, `creator`, `games`, `jobs`, `mediatheque`, `sante`) | Logique pure d'un onglet (calculs, libellés), exposée sur `window.briefView`, `creatorView`, `gamesView`, `jobsView`, `mdtView`, `santeView` et testée sous node par `tests/test_*_view.mjs` |
| `anilist.js`, `tmdb.js` | Clients navigateur AniList et TMDB : recherche et liens « Regarder » de la Médiathèque, lien de la soirée du Brief |
| `dialog.js` | Messages brefs, confirmation et saisie sur `<dialog>` natif (remplacent `alert`, `confirm`, `prompt`) |
| `version.js` | Enregistre le service worker ; compile d'avance une version publiée entre-temps, puis propose de la charger |
| `wiki-tooltip.js` | Infobulle des termes du wiki |

## `pipelines/` : collectes, des API vers Supabase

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
| `anime_tracker_sync.py`, `tmdb_tracker_sync.py` | 07:30, 07:45 | `media_entries`, `media_releases`, `media_trailers`, `media_franchises` |
| `jp_vocab_sync.py` | 08:00 | `jp_words` |
| `igdb_tracker_sync.py` | 08:30 | `game_*` |
| `veille_picks.py` | aucun : à la fin de chaque run de `daily_digest` (workflow_run) | `daily_picks`, règles de goût dans `user_profile` |
| `pipeline_health.py` | 09:00 | `pipeline_health` |
| `backup_supabase.py` | dimanche 04:00 | archive chiffrée en artefact de run (aucune table) |
| `media_tracker_common.py`, `igdb_client.py`, `igdb_map.py`, `feed_health.py`, `token_store.py` | aucun | Modules partagés (transport Supabase, appels à Gemini notés en base, client et traduction IGDB, pannes des collectes RSS, jetons tournés) |
| `tmdb_sync.py` | aucun workflow (dormant) | `anime_articles` |
| `requirements-*.txt` | aucun | Dépendances isolées par pipeline |

Les crons font foi dans [`pipelines.yaml`](pipelines.yaml).

## `scripts/`

| Fichier | Rôle |
|---|---|
| `strava_oauth_init.py` | One-shot OAuth Strava (local, pour obtenir le refresh token) |
| `withings_oauth_init.py` | One-shot OAuth Withings |
| `sync-sw.mjs` | Écrit l'empreinte de chaque fichier (`?v=`) dans les deux pages, puis `STATIC[]`, `LIBS` et le nom du cache dans `sw.js` |
| `validate_architecture.py` | CI `validate-arch` |
| `lint_specs_produit.py` | CI `lint-specs` |
| `validate_spec.py` | CI `validate-spec` : mêmes onglets dans `cockpit/nav.js`, `docs/specs/index.json` et `jarvis/spec.json`, descriptions et tables reprises des fiches ; `--fix` les recopie |
| `lint_claude_md.py` | CI `lint-claude-md` |

Les quatre derniers sont les linters bloquants (commande unique dans `CLAUDE.md`).

## `sql/` : migrations Supabase

Les repères parmi les fichiers `005` à `040` :

| Fichier | Rôle |
|---|---|
| `tft_migration.sql` | Migration TFT (tables gardées en base, orphelines depuis ADR-59) |
| `005_rls_lockdown.sql` | RLS : restriction anon (SELECT only) |
| `006_rls_authenticated.sql` | RLS : migration anon → authenticated |
| `011_claude_veille.sql` | Table `claude_veille` |
| `012_claude_ecosystem.sql` | Table `claude_ecosystem` (`history_notes`, en base, n'a pas de migration versionnée) |
| `013_jobs_inherit_status.sql` | Trigger `jobs_inherit_user_status` |
| `037` à `038` | Tables de la chaîne Once Upon a Nerd (`creator_*`) |
| `039_media_date_precision.sql`, `040_pipeline_health_statuts.sql` | Colonne `media_entries.start_date_precision` (ADR-66) ; statuts `degraded` et `paused` de `pipeline_health` (ADR-68). Appliquées le 2026-12-27 |
| `041_media_trailers.sql` | Table `media_trailers`, colonne `media_entries.trailers_checked_at` (ADR-73). Appliquée |
| `042_creator_readings_compact.sql` | Fonction `compact_creator_readings()` et copie des relevés retirés. Appliquée le 2026-12-27 |
| `043_anime_models.sql` | Tables `anime_model_*`, en base depuis le 2026-12-04 sous le nom `039_anime_models` |

D'autres, `001` à `008`, sont dans `jarvis/migrations/`.

## `supabase/functions/` : Edge Functions

| Dossier | Rôle |
|---|---|
| `creator-refresh/` | Lance `creator-sync.yml` depuis l'onglet Chaîne |
| `igdb-proxy/` | Cherche un jeu et lit les sorties d'une licence sur IGDB, qui refuse les navigateurs |

## `.github/workflows/` : collectes planifiées et contrôles

| Fichier | Rôle |
|---|---|
| `daily_digest.yml` | Cron quotidien 00:07 UTC (`main.py`) |
| `veille-picks.yml` | Sélection de la veille, lancée par la fin de `daily_digest.yml` (workflow_run) |
| `strava-sync.yml`, `withings-sync.yml`, `steam-sync.yml` | API perso (Strava en lancement manuel seulement) |
| `sport-sync.yml`, `gaming-sync.yml`, `anime-sync.yml`, `news-sync.yml` | Crons RSS satellites |
| `creator-sync.yml` | Chaîne, 8 passages par jour + `workflow_dispatch` (Edge Function `creator-refresh`) |
| `anime-tracker-sync.yml`, `tmdb-tracker-sync.yml`, `jp-vocab-sync.yml`, `igdb-tracker-sync.yml` | Médiathèque et Mes jeux |
| `pipeline-health.yml`, `backup-supabase.yml` | Contrôle de santé quotidien, sauvegarde chiffrée hebdomadaire (en pause) |
| `validate-arch.yml`, `arch-drift-check.yml` | Garde-fous archi |
| `validate-spec.yml`, `spec-drift-check.yml`, `lint-specs.yml` | Garde-fous specs |
| `lint-claude-md.yml` | Garde-fou de `CLAUDE.md` |
| `sw-sync.yml` | Rattrape un oubli de `sync-sw.mjs`, puis redemande la publication |
| `tests.yml` | Lance tous les `tests/test_*.mjs` (node) et `tests/test_*.py` (python) sur push `main` + PR |

## `tests/`

| Chemin | Rôle |
|---|---|
| `test_*.mjs`, `test_*.py` | Un script par sujet, qui sort en 1 si un contrôle échoue |
| `smoke_*.mjs` | À la main : AniList pour de vrai, onglet Jobs manié en entier |
| `kit.mjs`, `fixtures/` | Nombres et dates du kit pour les tests, jeux de données |
| `banc/` | À la main : photographie chaque onglet sur chaque écran, et peut y essayer tous les gestes, avec une base en mémoire (`design-system.md`, section 8) |

## `jarvis/` : catalogue et migrations

L'assistant local qui donnait son nom au dossier a été retiré le 2026-11-24 (ADR-57), avec `jarvis_data/`. Il reste :

| Chemin | Rôle |
|---|---|
| `spec.json` | Catalogue des onglets, lu par `scripts/validate_spec.py`, `scripts/validate_architecture.py` et Jarvis Lab |
| `migrations/` | Migrations `001` à `008` : tables encore en base, celles de l'assistant gardées orphelines |
| `README.md` | Note sur ce qui reste et pourquoi |

## `docs/` : documentation versionnée

| Sous-dossier | Contenu |
|---|---|
| `specs/` | 28 specs d'onglets actifs (`tab-*.md`) + `_archive/` (onglets retirés) + `index.json` + `_template.md` + [`MAINTENANCE.md`](../specs/MAINTENANCE.md) |
| `architecture/` | `design-system.md`, `layers.yaml`, `pipelines.yaml`, `dependencies.yaml`, `flows/`, `decisions.md`, `repo-structure.md`, `README.md` |
| `veille-claude/`, `prompts/` | Ce qu'écrivaient les routines Cowork de veille, hors service, et un prompt |
| `audits/`, `superpowers/` | Pour mémoire : audits de l'ancien design (avril et mai 2026), plans et conceptions des chantiers passés |
| `cowork-routines/` | Procédures des routines automatisées (Cowork desktop et routines Claude Code distantes, comme Jobs Radar, ADR-19) |
| `*-setup.md` | Procédures de setup pour pipelines Strava / Withings / Steam |
| [`secrets.md`](../secrets.md) | Liste des GitHub Secrets |
| [`telemetry.md`](../telemetry.md) | Events `usage_events` instrumentés |
