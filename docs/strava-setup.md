# Relier Strava

Strava envoie les sorties et les séances de renforcement de l'onglet Forme. **La collecte est en pause depuis le 25 août 2026** : Strava réserve l'accès à ses données aux comptes abonnés (ADR-48). Tout ce qui a été reçu jusqu'au 30 juin 2026 est gardé.

## Remettre en marche

Sans abonnement, il n'y a rien à réparer : aucun réglage ne rend l'accès. Avec un abonnement, les quatre premières étapes se font dans un navigateur, sur le PC ou le téléphone.

1. **Abonne-toi**, avec le compte Strava qui possède l'application. Regarde d'abord tes mails de juin 2026 : Strava y offrait trois mois aux développeurs actifs cette année-là, avec un code. Il a pu expirer.
2. **Réactive l'application** sur https://www.strava.com/settings/api.
3. **Lance la collecte.** Ouvre sa [page GitHub](https://github.com/Ph3niXx/jarvis-cockpit/actions/workflows/strava-sync.yml), clique sur **Run workflow**, puis valide. Compte quelques minutes.
4. **Vérifie.** Le passage est vert et ta dernière sortie est dans Forme ; le message sur la pause disparaît de lui-même. Un passage relit les 365 derniers jours : si tu reprends avant la fin de juin 2027, il ne manquera rien. S'il dépasse le quota de Strava, il finit en rouge : relance-le un quart d'heure plus tard, il commence par ce qui manque.
5. **Remets le passage quotidien**, une fois la collecte verte. C'est un changement dans le dépôt, à faire en un seul commit :
   - `.github/workflows/strava-sync.yml` : sous `on:`, remettre `schedule:` avec `- cron: '30 4 * * *'` ;
   - `docs/architecture/pipelines.yaml`, bloc `strava_sync` : remettre `cron: "30 4 * * *"`, `human_time: "Quotidien 04:30 UTC"` et `status: active`, retirer `paused_since` et `paused_reason` ;
   - `cockpit/lib/data-loader.js` : retirer Strava de `FORME_SOURCES_EN_PAUSE` ;
   - ce guide, `docs/architecture/flows/perso-strava.yaml`, `docs/architecture/repo-structure.md`, `docs/specs/tab-perf.md` et `docs/specs/tab-sante.md` : retirer la mention de la pause.

**Ne refais pas l'autorisation.** Elle était intacte au moment de la pause, et les trois secrets GitHub aussi. Tant que l'accès est coupé, le script d'autorisation échoue de toute façon.

## Première installation

1. Il faut un compte Strava abonné.
2. Crée une application sur https://www.strava.com/settings/api. Comme domaine de rappel (Authorization Callback Domain), donne `localhost`. Note le Client ID et le Client Secret.
3. Sur le PC, crée un fichier `Config.txt` à la racine du dossier du cockpit. Git l'ignore, il ne part pas en ligne. Sans lui, le script te demandera les deux valeurs.

   ```
   STRAVA_CLIENT_ID=ton_client_id
   STRAVA_CLIENT_SECRET=ton_client_secret
   ```

4. Dans un terminal ouvert sur ce dossier :

   ```bash
   python scripts/strava_oauth_init.py
   ```

   Le navigateur s'ouvre sur Strava : coche toutes les cases et accepte dans les deux minutes. Le terminal affiche ensuite `STRAVA_REFRESH_TOKEN=` suivi du jeton.

5. Sur GitHub, dans [Settings > Secrets and variables > Actions](https://github.com/Ph3niXx/jarvis-cockpit/settings/secrets/actions), crée `STRAVA_CLIENT_ID`, `STRAVA_CLIENT_SECRET` et `STRAVA_REFRESH_TOKEN`. `SUPABASE_URL` et `SUPABASE_SERVICE_KEY` y sont déjà.
6. Lance la collecte et vérifie : étapes 3 et 4 de « Remettre en marche ».

Tous les secrets du cockpit sont dans [Clés et secrets](secrets.md).

## Si ça ne marche pas

Le message est dans le journal du dernier passage, sur la [page GitHub](https://github.com/Ph3niXx/jarvis-cockpit/actions/workflows/strava-sync.yml) de la collecte.

- **`Strava 403 Forbidden`, avec `Inactive`** : l'application est toujours coupée. Vérifie que l'abonnement est bien sur le compte qui la possède, et qu'elle est réactivée (étape 2).
- **`Strava 403 Forbidden`, avec `activity:read_permission`** : une case n'était pas cochée. Retire l'application sur https://www.strava.com/settings/apps, puis refais l'autorisation comme ci-dessous.
- **`Token refresh failed` ou `Strava 401 Unauthorized`** : l'autorisation a été retirée. Refais-la : relance le script (étape 4 de l'installation) et remplace le secret `STRAVA_REFRESH_TOKEN`. Avant de relancer la collecte, efface l'ancien jeton, qu'elle lirait en premier. Dans l'[éditeur SQL de Supabase](https://supabase.com/dashboard/project/mrmgptqpflzyavdfqwwv/sql/new) :

  ```sql
  delete from user_profile where key = 'strava_refresh_token';
  ```

- **`token CANNOT read activities!`, dans le terminal** : tant que l'accès est coupé, c'est attendu, même si le script parle de cases à cocher. Réactive d'abord l'application.
- **`Missing required environment variable`** : le secret nommé juste après manque sur GitHub.
- **Tout est en règle et ça échoue encore, en 2027** : Strava change l'adresse de son API, la nouvelle ouvre le 4 janvier 2027. Elle est annoncée sur https://developers.strava.com/docs/changelog/ et se règle dans `pipelines/strava_sync.py`, ligne `STRAVA_API_BASE`.

## Bon à savoir

- Strava peut changer le jeton d'un passage à l'autre. Le dernier est gardé en base (`user_profile`, clé `strava_refresh_token`) et passe avant le secret GitHub.
- Strava accepte 100 appels par quart d'heure et 1 000 par jour. La collecte en fait un par activité de l'année : au-delà d'une centaine, certaines peuvent être refusées. Le passage reste vert, mais la fin du journal compte alors des `errors`.
