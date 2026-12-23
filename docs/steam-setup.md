# Relier Steam

Steam donne ta bibliothèque et tes heures de jeu à l'onglet Mes jeux. Tout se règle dans un navigateur, sur le PC ou le téléphone.

## Remettre en marche

Ouvre le dernier passage de la collecte (dans Santé, fiche Steam). Trois cas :

- **Le passage est vert, mais plus rien n'arrive.** Le journal dit `No games returned` : ton profil Steam est repassé en privé. Sur Steam, ouvre ton profil, « Modifier le profil », puis les paramètres de confidentialité. Mets « Mon profil » et « Détails des jeux » sur Public.
- **Le passage est rouge, avec `Steam a répondu 401` ou `403`.** Steam refuse sans doute la clé. Copie celle qu'affiche https://steamcommunity.com/dev/apikey, ou demandes-en une nouvelle, puis remplace la valeur de `STEAM_API_KEY` sur GitHub, dans [Settings > Secrets and variables > Actions](https://github.com/Ph3niXx/jarvis-cockpit/settings/secrets/actions).
- **Le dernier passage date de plusieurs jours.** GitHub coupe une collecte planifiée quand le dépôt est resté 60 jours sans activité. Ouvre la [page de la collecte](https://github.com/Ph3niXx/jarvis-cockpit/actions/workflows/steam-sync.yml) et clique sur **Enable workflow**.

Ensuite, relance : sur la [page de la collecte](https://github.com/Ph3niXx/jarvis-cockpit/actions/workflows/steam-sync.yml), clique sur **Run workflow**, puis valide. Compte trois minutes. Dans Mes jeux, la phrase sous le titre ne dit plus que le relevé est arrêté. Santé ne change qu'à son prochain contrôle, une fois par jour.

Le total d'heures de chaque jeu est juste tout de suite. Le temps joué jour par jour, lui, reprend le lendemain : celui des jours manqués est perdu.

## Première installation

1. Rends publics ton profil et le détail de tes jeux, comme dans le premier cas ci-dessus.
2. Demande une clé sur https://steamcommunity.com/dev/apikey. Le nom de domaine demandé n'a pas d'importance : `localhost` convient.
3. Trouve ton identifiant sur https://steamid.io/ : colle l'adresse de ton profil et note le steamID64, un nombre de 17 chiffres.
4. Sur GitHub, dans [Settings > Secrets and variables > Actions](https://github.com/Ph3niXx/jarvis-cockpit/settings/secrets/actions), crée deux secrets : `STEAM_API_KEY` avec la clé, `STEAM_ID` avec le steamID64. `SUPABASE_URL` et `SUPABASE_SERVICE_KEY` y sont déjà.
5. Lance la collecte, comme ci-dessus. Le premier passage relève toute la bibliothèque ; le temps joué par jour commence au deuxième, le lendemain.

Tous les secrets du cockpit sont dans [Clés et secrets](secrets.md).

## Si ça ne marche pas

- **`No games returned`, alors que tout est public** : `STEAM_ID` n'est sans doute pas le bon. Il faut le steamID64, pas le pseudo.
- **Les jeux arrivent, mais toutes les heures sont à zéro** : dans les paramètres de confidentialité de Steam, vérifie que ton temps de jeu total n'est pas gardé privé.
- **`Missing required environment variable`** : le secret nommé juste après manque sur GitHub.
- **`No yesterday snapshot`** : c'est normal au premier passage et après une coupure. Le temps d'un jour se calcule par différence avec la veille.
- **Il manque des genres ou des dates de sortie** : la collecte complète vingt jeux au plus par passage, et seulement ceux lancés ces deux dernières semaines.
- **Aucun succès ne s'affiche** : ils ne sont relevés que pour les jeux lancés ces deux dernières semaines. La fin du journal compte ceux qui n'ont rien rendu, avec la raison de Steam. `Profile is not public` se règle comme dans le premier cas ci-dessus ; un jeu sans succès y figure aussi, et c'est normal.

## Bon à savoir

La collecte est prévue à 5 h 30 UTC, soit 7 h 30 à Paris l'été et 6 h 30 l'hiver. GitHub la lance plutôt en début d'après-midi. Santé donne l'alerte au bout de 30 heures sans relevé.
