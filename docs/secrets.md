# GitHub Secrets

Liste des secrets injectés dans les GitHub Actions et utilisés par les pipelines.

> **Écriture côté Supabase** : tous les pipelines backend utilisent `SUPABASE_SERVICE_KEY` pour bypass la RLS. Le front consomme uniquement la publishable key (hardcodée dans `cockpit/lib/supabase.js`).

## Cockpit core

| Secret | Usage |
|---|---|
| `GEMINI_API_KEY` | Google AI Studio (Flash-Lite, palier gratuit) — `main.py` (recherche web, brief, articles RTE, fiches du wiki), `pipelines/veille_picks.py` (sélection et recalibrage) et `pipelines/jp_vocab_sync.py` (vocabulaire japonais) |
| `SUPABASE_URL` | `https://mrmgptqpflzyavdfqwwv.supabase.co` |
| `SUPABASE_KEY` | Publishable key (`sb_publishable_...`), injectée par le seul `daily_digest.yml` : repli de `main.py` si `SUPABASE_SERVICE_KEY` manque. Le front ne lit pas ce secret, il a sa propre copie en dur dans `cockpit/lib/supabase.js` |
| `SUPABASE_SERVICE_KEY` | Service role key : bypass RLS pour les pipelines backend ; aussi utilisée par `pipelines/backup_supabase.py` (sauvegarde hebdo, ADR-37) |
| `GITHUB_TOKEN` | Jeton fourni automatiquement par Actions, rien à créer : `pipelines/pipeline_health.py` (conclusions et état des workflows, issue d'alerte), l'étape d'échec de `backup-supabase.yml` (issue de sauvegarde ratée) et `sw-sync.yml` (pousse les empreintes oubliées, puis redemande la publication du site) |

## Sauvegarde chiffrée (workflow `backup-supabase.yml`)

| Secret | Usage |
|---|---|
| `BACKUP_PASSPHRASE` | Phrase de passe du chiffrement de l'archive hebdomadaire (`openssl enc -aes-256-cbc -pbkdf2 -iter 200000 -md sha256`, passée par l'environnement, jamais en argument). **À créer par le propriétaire** : longue et aléatoire, au moins 20 caractères (`openssl rand -base64 32`). Sans elle, ou trop courte, le run s'arrête à sa première étape, avant toute lecture en base. |

- **La garder ailleurs que dans GitHub** (gestionnaire de mots de passe) : GitHub ne réaffiche jamais un secret, et sans elle aucune archive ne se déchiffre. La procédure de restauration est en tête de [.github/workflows/backup-supabase.yml](../.github/workflows/backup-supabase.yml).
- **Pourquoi elle porte toute la sécurité** : le dépôt est public, donc chaque artefact de run (14 jours de conservation) se télécharge depuis n'importe quel compte GitHub. Jusqu'au 2026-09-20, le dump partait en clair ; les quatre archives encore en ligne ont été supprimées le 2026-11-24.
- **Rotation** : changer le secret ne rechiffre pas les archives existantes. Les deux dernières (14 jours) restent lisibles avec l'ancienne phrase : la garder jusqu'à leur expiration.
- **Identifiants hors des copies** : depuis le 2026-11-24, la sauvegarde et l'export de l'onglet Santé retirent du fichier toute ligne du profil (et de son historique) dont le nom désigne un identifiant : clé d'API, jeton, secret, mot de passe. Seuls leurs noms figurent au manifeste, pour savoir quoi ressaisir après une restauration. Une clé ainsi retirée se régénère depuis sa console d'origine, aux deux endroits quand elle en a deux (cf. TMDB plus bas).
- Le workflow reste **désactivé sur GitHub** jusqu'à ce que le propriétaire pose le secret et le réactive (Actions > Sauvegarde chiffrée des données saisies > Enable workflow).

## Email (facultatif)

| Secret | Usage |
|---|---|
| `GMAIL_ADDRESS` | Email expéditeur (SMTP daily) |
| `GMAIL_APP_PASSWORD` | Mot de passe d'app Gmail |
| `RECIPIENT_EMAIL` | Email destinataire |

Facultatifs depuis le 2026-11-24 (étape 10/10 de `main.py`) : si l'un des trois manque, l'étape mail est sautée ; si Gmail refuse la connexion ou l'envoi (délai de 30 s), c'est un avertissement, le run reste vert.

## Strava (pipeline `pipelines/strava_sync.py`)

Setup : voir [strava-setup.md](strava-setup.md).

| Secret | Usage |
|---|---|
| `STRAVA_CLIENT_ID` | Strava API app client ID |
| `STRAVA_CLIENT_SECRET` | Strava API app client secret |
| `STRAVA_REFRESH_TOKEN` | OAuth2 refresh token (obtenu via `scripts/strava_oauth_init.py`) |

## Withings (pipeline `pipelines/withings_sync.py`)

Setup : voir [withings-setup.md](withings-setup.md).

| Secret | Usage |
|---|---|
| `WITHINGS_CLIENT_ID` | Withings API app client ID |
| `WITHINGS_CLIENT_SECRET` | Withings API app consumer secret |
| `WITHINGS_REFRESH_TOKEN` | OAuth2 refresh token (via `scripts/withings_oauth_init.py`). **Usage unique** : le premier run le consomme, ensuite la source de vérité est `user_profile.withings_refresh_token` — il est normal qu'il devienne périmé (ADR-49) |

## Steam (pipeline `pipelines/steam_sync.py`)

Setup : voir [steam-setup.md](steam-setup.md).

| Secret | Usage |
|---|---|
| `STEAM_API_KEY` | Steam Web API key (https://steamcommunity.com/dev/apikey) |
| `STEAM_ID` | Steam ID 64-bit (17 chiffres) |

## TMDB (pipeline `pipelines/tmdb_tracker_sync.py`)

Clé gratuite à demander sur https://developer.themoviedb.org/ (compte + formulaire, validation immédiate pour un usage perso).

| Secret | Usage |
|---|---|
| `TMDB_API_KEY` | TMDB REST v3 : `pipelines/tmdb_tracker_sync.py` (sync quotidien des films et séries de la médiathèque) et `pipelines/tmdb_sync.py` (sorties de l'onglet Anime et séries, dormant) |

⚠️ **Doublon assumé côté front** : la recherche de la médiathèque interroge TMDB depuis le navigateur et ne peut pas lire un secret GitHub. La même clé est donc **aussi** stockée dans `user_profile.tmdb_api_key`, lue via `window.PROFILE_DATA._values`. Elle est masquée de l'éditeur de profil par la liste `HIDDEN` de [cockpit/panel-profile.jsx](../cockpit/panel-profile.jsx). **Rotation : penser aux deux endroits.**

Sans le secret, `tmdb_tracker_sync.py` sort en `[skip]` avec le code 0, le workflow reste vert. Sans la clé en base, la recherche n'interroge qu'AniList et le dit au-dessus des titres à ajouter : « Sans clé TMDB, les films et les séries ne sont pas cherchés. »

## Twitch / IGDB (pipeline `pipelines/igdb_tracker_sync.py`)

IGDB v4 s'authentifie via OAuth `client_credentials` Twitch (IGDB appartient à Twitch/Amazon). Créer une application sur https://dev.twitch.tv/console/apps (compte Twitch requis) pour obtenir le couple client ID / client secret.

| Secret | Usage |
|---|---|
| `TWITCH_CLIENT_ID` | Twitch Developer Console — `pipelines/igdb_tracker_sync.py` (OAuth `client_credentials` vers IGDB v4) |
| `TWITCH_CLIENT_SECRET` | Twitch Developer Console — idem |

**Posés le 2026-08-13.** Sans ces secrets, `igdb_tracker_sync.py` sort en `[skip]` avec le code 0 dès la première ligne (avant tout appel réseau) : le workflow reste vert, zéro écriture, comportement nominal noté dans `docs/architecture/pipelines.yaml::igdb_tracker_sync.notes`.

**Deux endroits distincts depuis le 2026-08-13** : ces mêmes deux secrets vivent à la fois dans GitHub Actions (pipeline `igdb_tracker_sync.py`, ci-dessus) **et** dans les secrets Supabase du projet (`mrmgptqpflzyavdfqwwv`), posés via `supabase secrets set` pour l'Edge Function `igdb-proxy` (recherche IGDB depuis le front, voir la section dédiée ci-dessous). Une Edge Function ne lit pas les secrets GitHub Actions : la rotation de `TWITCH_CLIENT_ID` / `TWITCH_CLIENT_SECRET` doit donc se faire **aux deux endroits**, sous peine de casser silencieusement l'un des deux consommateurs.

### Edge Function `igdb-proxy`

Proxy IGDB pour l'onglet Mes jeux, id `gaming` ([supabase/functions/igdb-proxy/index.ts](../supabase/functions/igdb-proxy/index.ts)) : IGDB refuse les requêtes navigateur (CORS) et exige un client secret, le front ne peut donc pas l'appeler directement. Deux modes : `?q=<texte>` (recherche, ajout d'un jeu console) et `?collection=<id>` (les titres pas encore sortis d'une licence, pour le rattrapage immédiat de la liste « À venir », ADR-36).

- Secrets lus via `Deno.env.get("TWITCH_CLIENT_ID")` / `Deno.env.get("TWITCH_CLIENT_SECRET")` — jamais en dur dans le source (ce dépôt est public).
- `verify_jwt: true` au déploiement — obligatoire, voir la leçon `jsearch-proxy` ci-dessous. ⚠️ **`verify_jwt` ne suffit pas** : il garantit que la *signature* du jeton a été validée par la passerelle, pas que l'appelant est un utilisateur connecté. La publishable key du projet — publique, en dur dans [cockpit/lib/supabase.js](../cockpit/lib/supabase.js), dans un dépôt public — passe ce filtre. Vérifié en live le 2026-08-14 : elle seule suffisait à obtenir une réponse complète. La fonction contrôle donc elle-même le rôle porté par le jeton (`isAuthenticatedUser()`, refus en 403 si ≠ `authenticated`). Décoder la charge utile sans revalider la signature est sûr **à cet endroit précis** parce que la passerelle l'a déjà fait en amont — un jeton forgé prétendant `role: authenticated` est rejeté en 401 avant d'atteindre le code (vérifié). **Toute future Edge Function doit reprendre ce contrôle** : `verify_jwt` seul laisse la porte ouverte à quiconque lit le dépôt.
- CORS borné à `https://ph3nixx.github.io` (pas `*`).
- Token applicatif Twitch (`client_credentials`) mis en cache en mémoire (~60 j) pour ne pas brûler de quota à chaque requête.
- **Lecture seule** : la fonction n'écrit rien en base et n'utilise aucune clé Supabase. Les insertions déclenchées par le mode `?collection=` sont faites par le front avec le JWT de l'utilisateur, donc soumises à la RLS — la fonction ne détient pas de pouvoir d'écriture à détourner.

### Edge Function `creator-refresh`

Bouton « Rafraîchir les chiffres » de l'onglet Chaîne ([supabase/functions/creator-refresh/index.ts](../supabase/functions/creator-refresh/index.ts)) : déclenche le workflow `creator-sync.yml` par `workflow_dispatch` (ADR-56). L'onglet l'appelle aussi de lui-même à son ouverture, quand un post est devenu dû depuis la dernière collecte (ADR-64).

| Secret Supabase | Usage |
|---|---|
| `GITHUB_DISPATCH_TOKEN` | Jeton GitHub à grain fin, **dépôt `jarvis-cockpit` seul**, permission **Actions : Read and write** (rien d'autre). Posé via `supabase secrets set GITHUB_DISPATCH_TOKEN=…` — ce n'est **pas** un secret GitHub Actions. |

- Mêmes garde-fous que `igdb-proxy` : `verify_jwt: true`, contrôle du rôle `authenticated`, CORS borné à `https://ph3nixx.github.io`, aucune écriture en base.
- Le jeton expire (durée choisie à sa création) : l'onglet écrit alors « Le relevé n'a pas pu partir : la demande a été refusée. », et la console du navigateur en donne la cause, `github 401`. Le régénérer et le reposer dans les secrets Supabase.

## Once Upon a Nerd (pipeline `pipelines/creator_sync.py`)

Clé d'API Buffer de la chaîne Once Upon a Nerd (https://publish.buffer.com/settings/api). La même clé sert au dépôt privé `youtuber`, qui programme les posts : elle vit aussi dans `~/.config/onceuponanerd/secrets.json` sur le PC.

| Secret | Usage |
|---|---|
| `BUFFER_API_KEY` | Buffer GraphQL API — `pipelines/creator_sync.py` lit les posts et leurs métriques (ADR-54) |

⚠️ **La clé a aussi le droit d'écrire** : l'API Buffer n'a pas de clé en lecture seule, celle-ci peut créer et supprimer des posts. Le pipeline n'appelle que des requêtes de lecture (`posts`, `channels`, `account`). Régénérer une clé dans Buffer invalide l'ancienne : mettre à jour **les deux endroits** (secret GitHub et fichier du PC), sinon la publication ou la collecte casse en silence.

## Jobs Radar — routine Claude Code distante (aucun secret GitHub)

La routine Jobs Radar ([cowork-routines/jobs-radar.md](cowork-routines/jobs-radar.md), ADR-19) **ne consomme aucun secret GitHub Actions** — elle tourne en remote sur claude.ai, pas dans un workflow.

- **Clé RapidAPI (JSearch)** : portée **en clair dans le prompt de la routine** (config claude.ai privée), jamais dans `secrets`. Un agent distant ne peut pas lire les secrets GitHub. ⚠️ Si cette clé fuite (transcript, partage), la régénérer sur RapidAPI et mettre à jour le prompt de la routine.
- **Supabase** : accès via le **connecteur MCP Supabase** (auth propre), pas via `SUPABASE_SERVICE_KEY` en env.
- **LLM** : pas d'`ANTHROPIC_API_KEY` — la routine est couverte par le plan Max.

> Ne pas ajouter de secret `RAPIDAPI_KEY` aux GitHub Actions : aucun workflow ne l'utilise (le plan GH Actions + Gemini a été abandonné, cf. ADR-19).

### Edge Function `jsearch-proxy` — supprimée le 2026-08-13

Une Edge Function Supabase `jsearch-proxy` (déployée le 2026-05-28, vestige de la migration JSearch) portait une **seconde copie de la clé RapidAPI en clair dans son source**, en contradiction avec la règle ci-dessus, et tournait en `verify_jwt: false` — donc appelable sans authentification par quiconque devinait son slug, l'URL de base du projet étant publique ([cockpit/lib/supabase.js](../cockpit/lib/supabase.js)). Chaque appel aurait puisé dans le quota de **200 requêtes/mois** qui a déjà mis le radar en panne deux fois (juin 2026, puis 10-27 juillet 2026).

Elle n'avait aucun appelant : rien dans le repo, 0 invocation sur 24 h ; la routine interroge JSearch en `curl` direct. Fonction supprimée plutôt que verrouillée, la clé RapidAPI ne devant vivre qu'à **un** endroit.

**Leçon** : une clé peut avoir des copies hors du repo. `git grep` ne les voit pas — vérifier aussi les Edge Functions (`supabase functions list`) et les prompts de routines distantes.

Une fonction qui porte un secret suit donc toujours la même règle, comme `igdb-proxy` et `creator-refresh` plus haut : secret via `Deno.env.get()`, jamais en dur, `verify_jwt: true`, et le rôle du jeton contrôlé dans le code.

## Secrets sans consommateur, à supprimer dans GitHub

Depuis le 2026-11-24, aucun workflow ni pipeline du dépôt ne lit ces six secrets. Ils existent peut-être encore dans les réglages du dépôt : leur suppression est une action du propriétaire, dans Settings > Secrets and variables > Actions.

| Secret | Ancien usage | Retiré par |
|---|---|---|
| `ANTHROPIC_API_KEY` | Claude API : `weekly_analysis.py` et mode Cloud de l'assistant local (clé refusée en HTTP 401 depuis le 2026-11-02) | ADR-58, ADR-57 |
| `RIOT_API_KEY` | Riot Games API : `tft_pipeline.py` | ADR-59 |
| `RIOT_PUUID` | Identifiant du joueur suivi par `tft_pipeline.py` | ADR-59 |
| `SUPABASE_USER_ID` | Injecté par le seul workflow `tft-sync.yml` | ADR-59 |
| `LASTFM_API_KEY` | Last.fm API : `pipelines/lastfm_sync.py` | ADR-60 |
| `LASTFM_USERNAME` | Compte Last.fm lu par `pipelines/lastfm_sync.py` | ADR-60 |

## Règle de maintenance

Tout nouveau secret ajouté à GitHub Actions doit :

1. Apparaître dans ce fichier sous la section correspondante (existante ou nouvelle)
2. Avoir une entrée dans [architecture/decisions.md](architecture/decisions.md) si son introduction implique une décision structurante (nouveau pipeline, nouveau service)
3. Être consommé dans le workflow correspondant uniquement via `secrets.NOM_DU_SECRET` (jamais en dur)
