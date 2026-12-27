# Relier Withings

La balance envoie tes pesées à Withings. Une collecte les recopie chaque jour dans l'onglet Forme. Il faut le PC pour refaire l'autorisation ; le reste se fait dans un navigateur, sur le PC ou le téléphone.

## Remettre en marche

### L'autorisation a expiré

C'est la panne habituelle. La collecte est à l'arrêt après plusieurs échecs d'affilée, et le journal de son dernier passage (dans Santé, fiche Withings) contient `invalid refresh_token`.

1. **Refais l'autorisation, sur le PC.** Dans un terminal ouvert sur le dossier du cockpit :

   ```bash
   python scripts/withings_oauth_init.py
   ```

   Le navigateur s'ouvre sur Withings : accepte dans les trois minutes. Le terminal affiche ensuite `WITHINGS_REFRESH_TOKEN=` suivi du nouveau jeton. S'il te demande d'abord un Client ID et un secret, ils sont sur le [portail développeur de Withings](https://developer.withings.com/dashboard/).

2. **Efface l'ancien jeton.** La collecte lit la base avant GitHub : un vieux jeton resté là passerait devant le nouveau. Dans l'[éditeur SQL de Supabase](https://supabase.com/dashboard/project/mrmgptqpflzyavdfqwwv/sql/new) :

   ```sql
   delete from user_profile where key = 'withings_refresh_token';
   ```

   Aucune ligne effacée ? C'est bon aussi : il n'y en avait pas.

3. **Pose le nouveau.** Sur GitHub, dans [Settings > Secrets and variables > Actions](https://github.com/Ph3niXx/jarvis-cockpit/settings/secrets/actions), remplace la valeur de `WITHINGS_REFRESH_TOKEN`.

4. **Relance avec tout l'historique.** Ouvre la [page de la collecte](https://github.com/Ph3niXx/jarvis-cockpit/actions/workflows/withings-sync.yml), clique sur **Run workflow**, remplace `false` par `true` sous « Backfill full history », puis valide. Ou, depuis le terminal :

   ```bash
   gh workflow run withings-sync.yml -f backfill=true
   ```

   Ne saute pas le `true` : un passage normal ne relit que les sept derniers jours, et les pesées d'avant ne reviendraient pas.

5. **Vérifie.** Le passage est vert en une minute environ, et ta dernière pesée est dans Forme. Dans le journal, `nouveau refresh_token enregistré dans user_profile` veut dire que les passages suivants se feront seuls. Santé ne change qu'à son prochain contrôle, une fois par jour.

### La collecte ne part plus

GitHub coupe une collecte planifiée quand le dépôt est resté 60 jours sans activité. Santé ne donne pas l'alerte : elle dit « Au repos », car une semaine sans pesée n'est pas une panne. Un signe ne trompe pas : sur la fiche de Withings, « Dernier passage » date de plusieurs jours.

Ouvre la [page de la collecte](https://github.com/Ph3niXx/jarvis-cockpit/actions/workflows/withings-sync.yml), clique sur **Enable workflow**, puis fais l'étape 4 ci-dessus.

## Première installation

1. Crée une application sur le [portail développeur de Withings](https://developer.withings.com/dashboard/). Comme adresse de rappel (Callback URL), donne exactement `http://localhost:8000/callback`. Note le Client ID et le Consumer Secret.
2. Sur le PC, crée un fichier `Config.txt` à la racine du dossier du cockpit. Git l'ignore, il ne part pas en ligne. Sans lui, le script te demandera les deux valeurs.

   ```
   WITHINGS_CLIENT_ID=ton_client_id
   WITHINGS_CLIENT_SECRET=ton_consumer_secret
   ```

3. Sur GitHub, dans [Settings > Secrets and variables > Actions](https://github.com/Ph3niXx/jarvis-cockpit/settings/secrets/actions), crée deux secrets avec les mêmes noms et les mêmes valeurs : `WITHINGS_CLIENT_ID` et `WITHINGS_CLIENT_SECRET`. `SUPABASE_URL` et `SUPABASE_SERVICE_KEY` y sont déjà.
4. Suis « L'autorisation a expiré », de l'étape 1 à l'étape 5. `WITHINGS_REFRESH_TOKEN` est le troisième secret, à créer en route.

Tous les secrets du cockpit sont dans [Clés et secrets](secrets.md).

## Si ça ne marche pas

Le message est dans le journal : fiche de Withings dans Santé, puis « Ouvrir le dernier passage ».

- **`invalid refresh_token`, alors que l'autorisation vient d'être refaite** : l'ancien jeton était encore en base. Fais l'étape 2, puis la 4. Le nouveau n'a pas servi, il est toujours bon.
- **`lecture du refresh_token refusée` ou `impossible`** : Supabase n'a pas répondu, et la collecte s'est rabattue sur le secret GitHub, déjà périmé. L'autorisation n'y est pour rien. Relance plus tard ; si ça dure, vérifie le secret `SUPABASE_SERVICE_KEY`.
- **`Persistance du refresh_token Withings échouée`** : le nouveau jeton n'a pas pu être gardé, même en trois essais. Relance dans les huit heures, l'ancien peut encore servir. Sinon, refais l'autorisation.
- **`invalid client id/secret`** : `WITHINGS_CLIENT_ID` ou `WITHINGS_CLIENT_SECRET` n'est pas celui du portail développeur.
- **`Missing required environment variable`** : le secret nommé juste après manque sur GitHub.
- **`No authorization code received`, dans le terminal** : les trois minutes sont passées, ou l'adresse de rappel du portail n'est pas la bonne. Relance le script.
- **Passage vert, mais il manque des pesées** : relance avec `true` sous « Backfill full history ». C'est sans risque : chaque jour a une seule ligne, réécrite.

## Bon à savoir

- La collecte est prévue à 4 h 45 UTC, soit 6 h 45 à Paris l'été et 5 h 45 l'hiver. GitHub la lance souvent des heures plus tard.
- Withings donne un nouveau jeton à chaque passage, et la collecte le garde en base (`user_profile`, clé `withings_refresh_token`). Le secret GitHub ne sert donc qu'une fois, juste après une autorisation. Ensuite, il est normal qu'il soit périmé.
- Tant que la collecte marche, ne relance pas le script d'autorisation : tu risquerais de couper le jeton en service.
- L'ancien jeton meurt dès que le nouveau sert, et au plus tard huit heures après. Ce guide a longtemps affirmé qu'il restait valable plusieurs jours : c'est faux. La collecte, écrite sur cette idée, jetait le nouveau jeton, et tous ses passages ont échoué à partir du 24 avril 2026 (ADR-49).
- Sont gardés le poids, le taux de graisse, la masse grasse, le muscle, l'eau et les os. Si tu te pèses plusieurs fois le même jour, la dernière valeur compte.
