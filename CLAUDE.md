# AI Cockpit — CLAUDE.md

> **Maintenance de ce fichier** — 200 lignes max. Contient uniquement des **règles** et des **pointeurs**, jamais d'inventaires (tables, pipelines, secrets, events) qui vivent dans `docs/`. Avant d'ajouter une section : "est-ce que ça pourrait vivre dans un fichier de `docs/` ?" Si oui, déplace-le et garde ici une ligne `Sujet → docs/x.md`. CI `lint-claude-md` ([scripts/lint_claude_md.py](scripts/lint_claude_md.py), [workflow](.github/workflows/lint-claude-md.yml)) — **bloquante** depuis le 2026-08-31. Slim down initial : 611 → 100 lignes (2026-05-18).

## Vue d'ensemble

Cockpit IA personnel pour un manager en transformation digitale :
1. Veille IA quotidienne automatisée + 4 corpus RSS satellites perso (sport, gaming, anime, actualités)
2. Montée en compétence IA (radar, wiki, signaux faibles)
3. Opportunités business (carnet d'idées, Jobs Radar sur les offres JSearch, chaîne Once Upon a Nerd)
4. Vie perso (Strava/Withings, jeux, médiathèque)

« Jarvis » est le nom du cockpit, pas un assistant : l'assistant local, l'analyse hebdo Claude, TFT et Last.fm ont été retirés le 2026-11-24 (ADR-57 à ADR-60).

## Utilisateur

- **Rôle** : Release Train Engineer (RTE) du train Vente chez Malakoff Humanis (mutuelle/assurance), contexte SAFe (équipes CRM, outils d'aide à la vente, portail d'accès)
- **Background** : Manager PwC Digital
- **Ambition** : devenir expert IA, potentiellement créer sa boîte — pas encore d'idée précise
- **Profil complet** : Supabase `user_profile` (key/value)
- **Compétences IA** : Supabase `skill_radar` (8 axes scores + forces + lacunes)

## Stack en une phrase

Front React 18 + Babel standalone via CDN (no build step), GitHub Pages → Supabase Postgres (RLS `authenticated`) + Gemini Flash-Lite (gratuit, seul LLM des pipelines) + routines Claude distantes sur claude.ai (Jobs Radar, Miroir du soir). 28 onglets côté cockpit. Arborescence détaillée : [docs/architecture/repo-structure.md](docs/architecture/repo-structure.md). Topologie déclarative : [docs/architecture/layers.yaml](docs/architecture/layers.yaml). Sidebar canonique : [cockpit/nav.js](cockpit/nav.js).

## Commandes

- **D'abord**, après toute modification de l'interface : `node scripts/sync-sw.mjs` (règle plus bas). Sans lui, `test_sw_static` échoue.
- **Les 4 linters bloquants**, avant tout push :
  `PYTHONUTF8=1 sh -c 'for s in lint_claude_md lint_specs_produit validate_architecture validate_spec; do python scripts/$s.py || exit 1; done'`
  `PYTHONUTF8=1` n'est pas décoratif : sans lui, un `UnicodeEncodeError` cp1252 sur un emoji tue le script **avant** qu'il n'imprime son verdict — ça a masqué un vrai échec le 2026-08-20.
- **Tests** (`tests/test_*.mjs` et `tests/test_*.py`, CI `tests` bloquante ; les `smoke_*.mjs` se lancent à la main). Pas de pytest, pas de runner : chaque fichier est un script qui sort en 1 si un check échoue.
  `for f in tests/test_*.mjs; do node "$f" || break; done` puis `for f in tests/test_*.py; do PYTHONUTF8=1 python "$f" || break; done`

## Périmètre de travail

- Fais ce qui est demandé, pas le voisinage. Un problème adjacent se signale en une ligne, il ne se corrige pas dans le même commit.
- Une instruction porte sur ce qu'elle nomme : ne l'étends pas aux autres onglets, pipelines ou specs sans le dire explicitement.
- **Ce dépôt est public** — tout push y est une publication. Le `.gitignore` bloque les exports bureautiques depuis qu'une branche en a publié deux le 2026-04-28.

## Règles cardinales (toujours dans le même commit que le code)

### Maintenance specs Jarvis Lab
Toute modif fonctionnelle d'un onglet → MAJ `docs/specs/tab-<slug>.md` + bump `last_updated` dans `docs/specs/index.json`. Exemptions : refacto iso-fonctionnel, fix cosmétique, bump deps.
Détails (mapping panel↔spec, règles éditoriales Fonctionnalités/Parcours, garde-fous CI `lint-specs` bloquant) : [docs/specs/MAINTENANCE.md](docs/specs/MAINTENANCE.md).

### Maintenance archi
Toute PR touchant pipeline/panel/migration SQL/cron/Edge Function/routine distante → MAJ correspondante dans `docs/architecture/` (`pipelines.yaml`, `dependencies.yaml`, `layers.yaml`, `flows/`, `decisions.md`).
Checklist par type de modif + garde-fous CI (`validate-arch` bloquant, `arch-drift-check` warning) : [docs/architecture/README.md](docs/architecture/README.md).

### Ajout d'un onglet
La checklist des 6 emplacements fait foi en tête de [cockpit/nav.js](cockpit/nav.js) : la lire avant de commencer, pas après. Un id absent de `nav.js` est traité comme inconnu et renvoie au Brief.

### Service worker
Après modif `index.html`, `mediatheque.html`, `cockpit/**`, `manifest*.json` ou `assets/**` → `node scripts/sync-sw.mjs` avant de pousser. Le robot [sw-sync.yml](.github/workflows/sw-sync.yml) ne rattrape qu'un oubli, et GitHub Pages ne republie pas de lui-même un commit de robot. Le script écrit l'empreinte de chaque fichier (`?v=`) dans les deux pages, puis `STATIC[]`, `LIBS` et `CACHE` : ne jamais les éditer à la main.

### Télémétrie
Tout nouvel `event_type` → entrée dans [docs/telemetry.md](docs/telemetry.md) AVANT le commit + appel `track('type', payload)` dans le code. Schéma `usage_events` ouvert (JSONB), pas de migration.

### Secrets
Tout nouveau secret GitHub Actions → entrée dans [docs/secrets.md](docs/secrets.md) + entrée ADR dans [docs/architecture/decisions.md](docs/architecture/decisions.md) si décision structurante.

## Sécurité

- **Auth obligatoire avant mount** : `cockpit/lib/bootstrap.js` (cockpit) et son équivalent `cockpit/lib/boot-mediatheque.js` (PWA `mediatheque.html`) attendent chacun `cockpitAuth.waitForAuth()` AVANT tout mount React. JWT injecté dans les headers REST, rotation auto sur `TOKEN_REFRESHED` ; depuis ADR-67, les wrappers de `cockpit/lib/supabase.js` (et `window.fetch`, pour les appels REST et Edge Functions du projet) renouvellent un jeton qui expire dans moins d'une minute et rejouent une fois un 401. Pour du code nouveau : `sb.query(table, …)` pour lire, `sb.write(méthode, chemin, corps)` pour écrire (rend les lignes écrites, lève une erreur si une correction n'en touche aucune), `sb.fetch(url, init)` pour le reste.
- **RLS `authenticated`** : toutes les tables exigent un utilisateur connecté pour SELECT (migration `sql/006_rls_authenticated.sql`). Plus d'exception depuis `sql/036` : `jobs` / `job_scans` sont aussi fermées à anon (la routine Jobs Radar écrit via MCP, hors RLS — ADR-53). Les inscriptions Supabase sont fermées : `authenticated` = le propriétaire seul.
- **Pipelines backend = `SUPABASE_SERVICE_KEY` uniquement** (bypass RLS).
- **XSS** : le HTML venu de la base ou d'une routine s'affiche par `UI.safeProse` (mise en forme d'abord, filtre ensuite, aucun attribut) ou en texte ; rien ne le retouche après le filtre (ADR-72). Le Markdown de Jarvis Lab et d'Outils a son propre filtre, et ne se retouche que dans l'arbre déjà filtré. **CSP** : meta tag restrictif, le même dans les deux pages (`index.html` y ajoute les jaquettes d'IGDB) : ni `eval`, ni gestionnaire écrit dans le HTML (`onclick="…"`), ni formulaire vers un autre site.

## Data layer front

- **Tier 1 (bloquant, avant mount)** : `cockpit/lib/data-loader.js::bootTier1()` fetch en parallèle, neuf lectures : `articles` de la dernière journée disponible, `daily_briefs` (5 lignes), `signal_tracking` (la semaine en cours et les douze d'avant), `wiki_concepts` (200 termes), `skill_radar`, `user_profile`, `pipeline_health`, `daily_picks`, `article_feedback`. Les gestes et la soirée du Brief se chargent APRÈS le mount (`loadPilot*`). Construit `window.COCKPIT_DATA` + hydrate `APPRENTISSAGE_DATA.radar`, `PROFILE_DATA`, `SIGNALS_DATA`. Ne concerne que l'entrée cockpit (`bootstrap.js`) : `boot-mediatheque.js` (page `mediatheque.html`) saute Tier 1 et monte directement sur Tier 2 seul.
- **Tier 2 (lazy, à l'ouverture d'un onglet)** : `loadPanel(id)` lit les tables de l'onglet, remplit `window.X_DATA` sur place et rend le numéro d'édition de ses tables, qui n'avance que si l'une d'elles a changé : `app.jsx` le compare à celui d'avant, et redessine sans remonter un onglet déjà touché. Mémoïsé via `once()`, qui n'oublie que les lectures en échec. Les formes vides de ces globales sont en tête du chargeur : aucune donnée de démonstration.

## Conventions code

- React 18 + `@babel/standalone` via unpkg, no build step (pour itérer : un serveur local, la connexion Google refuse `file://`). Composants exposés sur `window.X` (pas d'imports ES modules — incompatible Babel standalone).
- Chaque `<script type="text/babel">` d'`index.html` et de `mediatheque.html` porte `data-presets="react" data-plugins=""` : syntaxe moderne exécutée telle quelle, sans preset env (ADR-67). Conséquence : un nom de premier niveau (`const`, `let`, `class`, `function`) ne peut être déclaré que par un seul fichier, sinon le second script ne s'exécute pas. Garde-fou : [tests/test_global_names.mjs](tests/test_global_names.mjs), qui refuse aussi un script Babel sans ces deux attributs. Entrée : `cockpit/lib/bootstrap.js` → waitForAuth → bootTier1 → `window.__cockpitMount()` (deuxième entrée PWA `mediatheque.html` : `cockpit/lib/boot-mediatheque.js`, sans Tier 1).
- Panels consomment `window.COCKPIT_DATA.*` (Tier 1) et `window.X_DATA` (Tier 2).
- Publishable Supabase key en dur dans `cockpit/lib/supabase.js` (c'est une clé publique).
- **Interface** : pièces dans `cockpit/ui.jsx` (`window.UI`), couleurs et mesures dans `cockpit/tokens.css`, coque dans `cockpit/shell.jsx`. Lire [docs/architecture/design-system.md](docs/architecture/design-system.md) avant de toucher à un onglet ; vérifier sur PC, iPhone Duo fermé et ouvert, jour et nuit : `tests/banc/captures.mjs` les photographie tous (section 8).
- Pas de `max-width` sur le contenu — le cockpit utilise toute la largeur dispo. Seul un paragraphe de lecture se limite à 68 caractères.
- Gemini Flash-Lite (gratuit, 1000 req/jour au dernier plafond connu) est le seul LLM appelé par les pipelines (`main.py`, `pipelines/*`). Plus aucun n'appelle l'API Anthropic depuis ADR-58.

## Décisions de design

- **Profil qualitatif** — le radar stocke des forces/lacunes textuelles en plus des scores
- **Signaux groupés par tendance** : ce qui monte d'abord, puis les termes suivis, ceux qui baissent, les stables (repliés) et les rares
- **Service role pour l'écriture backend** : pipelines bypass RLS via service_role key ; le front lit et écrit avec le JWT Google OAuth, sous RLS
- ADR complet : [docs/architecture/decisions.md](docs/architecture/decisions.md)

## Bugs connus / Améliorations possibles

- Une section RSS à 0 n'est pas un rythme de publication : le 2026-08-21, 17 des 43 flux étaient morts (404/403/XML cassé), tous remplacés depuis. Avant de conclure « ils ne publient pas », lire le journal du dernier run de `main.py` : `[DEAD]` = flux réellement mort (404, 410, autre 4xx, XML invalide), qui rougit le run s'il manque à `KNOWN_DEAD_FEEDS` ; `[INDISPO]` = indisponibilité passagère (401, 403, 429, 5xx, délai, 0 entrée), simple avertissement (ADR-61). Un refus définitif de Gemini (400, 401, 403, 404) rougit aussi le run (ADR-71). `KNOWN_DEAD_FEEDS` ne se calibre que depuis les lignes `[DEAD]` d'un run réel sur le runner.
- Un seuil calibré en local est faux sur le runner (IP datacenter bloquée par certains CDN) — ADR-44
- Le HTML brut dans les summaries est strippé côté JS mais pas toujours côté Python (anciens articles)
- Le radar n'a plus d'écrivain depuis le retrait des Challenges (ADR-58) : ses scores datent d'avril 2026 et ne changent qu'à la main, en base
- La carte des concepts (graphe de relations entre concepts wiki) n'est pas encore implémentée

## Pointeurs vers la doc longue

| Sujet | Fichier |
|---|---|
| Système de design (matières, pièces, écrans, règles d'écriture) | [docs/architecture/design-system.md](docs/architecture/design-system.md) |
| Arborescence repo + rôle des fichiers | [docs/architecture/repo-structure.md](docs/architecture/repo-structure.md) |
| Topologie front/middle/back (source diagramme) | [docs/architecture/layers.yaml](docs/architecture/layers.yaml) |
| Pipelines + crons GitHub Actions | [docs/architecture/pipelines.yaml](docs/architecture/pipelines.yaml) |
| Tables Supabase + matrice panel↔table + RLS | [docs/architecture/dependencies.yaml](docs/architecture/dependencies.yaml) |
| Flows par domaine (veille-ia, perso-jeux, perso-strava…) | [docs/architecture/flows/](docs/architecture/flows/) |
| ADR (décisions versionnées) + grammaire routage diagrammes | [docs/architecture/decisions.md](docs/architecture/decisions.md), [docs/architecture/README.md](docs/architecture/README.md) |
| GitHub Secrets (liste + usage) | [docs/secrets.md](docs/secrets.md) |
| Telemetry events (`usage_events` instrumentés) | [docs/telemetry.md](docs/telemetry.md) |
| Specs onglets (28 fichiers actifs + `_archive/` + index + template) | [docs/specs/](docs/specs/) |
| Règles éditoriales specs + maintenance | [docs/specs/MAINTENANCE.md](docs/specs/MAINTENANCE.md) |
| Sidebar : source canonique nav (6 groupes, 28 onglets) | [cockpit/nav.js](cockpit/nav.js) |
| Setup pipelines API perso | [docs/strava-setup.md](docs/strava-setup.md), [docs/withings-setup.md](docs/withings-setup.md), [docs/steam-setup.md](docs/steam-setup.md) |
