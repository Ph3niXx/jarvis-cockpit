# Mes jeux

> À quoi tu joues, ce qui sort dans les licences que tu suis, et où en est ta bibliothèque.

## Scope
perso

## Finalité fonctionnelle
Répondre à trois questions, dans cet ordre : à quoi je joue, qu'est-ce qui sort, où en est ma bibliothèque. Steam compte les heures, mais ne sait pas si un jeu est fini, lâché ou encore à faire : l'état d'un jeu se déclare, il n'est jamais deviné. L'onglet n'affiche que ce qui est vraiment relevé : rien pour une console qui n'est branchée sur rien, et pas de zéro à la place d'une donnée absente. Un jeu sans état est un cas normal : rien ne compte ceux qui restent à classer.

## Parcours utilisateur
1. À l'ouverture, la phrase sous le titre donne la nouvelle du relevé Steam : « 12 h de jeu en 14 jours », « Rien joué sur Steam depuis 9 jours », ou le jour où le relevé s'est arrêté.
2. Coup d'œil au cadran : le jeu du moment ou le dernier lancé, les heures en tout, les jeux lancés, et la forme de l'année, semaine par semaine. Au survol ou au toucher d'une barre, la semaine et son jeu principal.
3. Dans « À venir », les prochaines sorties, la plus proche d'abord. « Envie » met un jeu de côté sans quitter la liste.
4. Un clic sur une sortie ouvre sa fiche. « Retirer d'À venir » enlève le jeu, même si sa date est annoncée plus tard ; décocher « Suivre la licence » enlève toutes les sorties de la licence. « Annuler » prend la place de la ligne partie.
5. La bibliothèque commence par ce qui est à jouer. On y cherche un titre, on change l'ordre, on filtre par état ou par plateforme. Les filtres restent en haut de l'écran pendant qu'on descend.
6. Un clic sur une jaquette ouvre la fiche du jeu, où l'on pose son état, sa note et sa plateforme, et où l'on suit sa licence.
7. « Classer » présente les jeux sans état un par un. Une réponse, et le suivant arrive ; on peut passer, revenir, et s'arrêter quand on veut.
8. « Ajouter », à côté du titre de la bibliothèque (un simple « + » quand la place manque), cherche un jeu de console ou un jeu pas encore sorti. Il rejoint les envies, et s'affiche aussi dans « À venir » s'il n'est pas sorti.

## Fonctionnalités
- **Phrase du jour** : les heures des quatorze derniers jours, sinon le temps écoulé depuis la dernière partie. Un relevé vieux de deux jours ou plus ne permet plus d'écrire « rien joué » : la phrase dit alors quand il s'est arrêté.
- **Cadran du temps de jeu** : jusqu'à trois jeux, ceux lancés sur Steam ces quatorze jours puis ceux déclarés « En cours » ; à défaut, le dernier lancé, avec sa date. Dessous, les heures en tout et les jeux lancés sur ceux possédés. Un clic sur un jeu ouvre sa fiche.
- **Heures par semaine** : une phrase, « 40 h depuis mars, jusqu'à 8 h par semaine », puis une barre par semaine depuis le premier jour relevé, sur l'année en cours et au moins trois mois. La semaine en cours est estompée. Une semaine sans relevé est hachurée : on ne sait pas, ce n'est pas « rien joué ». Avec moins de quatre semaines, la phrase suffit.
- **À venir** : un jeu par ligne, avec sa date telle qu'elle est connue (« 27 sept. », « Février 2028 », « 2028 », « Date inconnue »), un compte à rebours à moins de deux mois si le jour est connu, et sa licence quand le titre ne la dit pas. À moins de trente jours, la date est en gras. Un jeu annulé reste en tête trente jours, avec « Annulé », ou jusqu'à ce qu'on le retire. Les jeux retirés, ceux qui sont sortis et ceux des licences qu'on ne suit plus n'y sont pas, ni dans le Brief. Quatre lignes d'abord quand la bibliothèque est dessous, douze quand elle est à côté, et le reste à la demande.
- **Bibliothèque** : une grille de jaquettes. L'état se lit d'un mot posé sur la jaquette, sauf quand un seul état est filtré : la puce allumée le dit déjà. Dessous, le titre, puis les heures (à défaut la plateforme, puis l'année de sortie) et la note. Soixante jeux d'abord, soixante de plus à la demande.
- **Cinq ordres** : « À jouer » d'abord. Viennent les jeux en cours, puis les envies (la dernière posée en tête, celles qui ne sont pas sorties à la fin), puis les jeux sans état, des plus joués aux moins joués. Ceux qu'on a finis ou lâchés et les envies annulées ferment la marche. Les quatre autres : « Heures », « Récents », « Nom » et « Ta note ».
- **Chercher et filtrer** : chaque mot tapé doit être dans le titre, dans n'importe quel ordre. Les accents, les majuscules et la ponctuation ne comptent pas, et « 3 » trouve aussi « III ». Les filtres d'état s'ajoutent entre eux et se croisent avec ceux de plateforme ; retoucher un filtre allumé le retire, et un état qu'aucun jeu ne porte n'en a pas. Le titre dit alors combien de jeux restent, « 3 sur 40 », sauf si « Non classé » est allumé : ceux-là ne se comptent pas. Quand les filtres cachent le jeu cherché, « Chercher dans tous les jeux » les retire. S'il n'est pas dans la bibliothèque, « Le chercher pour l'ajouter » lance la recherche en ligne. « Effacer la recherche » ou « Effacer les filtres » rend la bibliothèque entière.
- **Rien ne glisse sous le doigt** : filtrer ou chercher ne déplace ni les filtres ni le champ, même depuis le milieu de la grille. La liste reprend à son début, juste dessous, et un second appui au même endroit défait le premier.
- **Jeux Steam jamais lancés** : ils entrent dans la bibliothèque à leur première partie. En attendant, leurs noms sont repliés au bas de la grille, et la recherche les trouve.
- **Fiche d'un jeu** : le temps de jeu, la dernière partie, la durée moyenne pour le finir, la date de sortie, le genre, les plateformes où il existe, ses derniers succès s'il y en a, et sa présentation à déplier, déjà dépliée pour un jeu pas encore sorti.
- **État, note et plateforme** : quatre états au pied de la fiche, Envie, En cours, Fini et Lâché. La note sur 100 et la plateforme se remplissent pour un jeu en cours, fini ou lâché ; « 8/10 », « 7,5 » ou « 85 % » conviennent aussi. Une envie ne les montre que si elles sont déjà remplies. « Retirer l'état » efface les trois, et « Annuler » les rend. Un jeu pas encore sorti n'a qu'un choix, Envie.
- **Suivre une licence** : une case dans la fiche. La cocher montre tout de suite ses prochaines sorties, sans attendre la synchronisation du lendemain. La décocher les retire d'« À venir », la recocher les rend.
- **Classer** : un jeu à la fois, avec la question que ses heures suggèrent (« Tu y joues en ce moment ? », « Tu l'as fini ? », « Tu l'as lâché ? ») et la réponse probable mise en avant. D'abord les jeux du moment, puis les dernières parties, puis le reste. Un jeu passé revient en dernier la fois suivante ; un jeu déjà classé ne revient que s'il a été relancé depuis. Au clavier, 1 à 4 répondent, les flèches passent ou reviennent. Quand il n'y a plus rien à classer, le bouton disparaît.
- **Ajouter un jeu** : une recherche dans un catalogue en ligne, lancée par « Chercher » ou par la touche Entrée du clavier. Un résultat déjà dans la bibliothèque affiche son état et s'ouvre ; les autres s'ajoutent d'un geste, qui se défait en appuyant de nouveau. La licence est suivie en même temps si elle est nouvelle, ou si le jeu n'est pas encore sorti.
- **Revenir en arrière** : chaque geste s'annule à l'endroit où l'on vient de toucher. Si l'enregistrement échoue, l'affichage reprend l'état d'avant et un message le dit.
- **Plier ou déplier l'iPhone** : la fiche ouverte, la saisie en cours et la place dans la page restent les mêmes.

## Front : structure UI
Fichiers : [cockpit/panel-gaming.jsx](../../cockpit/panel-gaming.jsx) (gestes et rendu), [cockpit/lib/games-view.js](../../cockpit/lib/games-view.js) (calculs purs, testés par [tests/test_games_view.mjs](../../tests/test_games_view.mjs)), [cockpit/styles-gaming.css](../../cockpit/styles-gaming.css) (placement, préfixe `gm-`). Route `"gaming"`, à ne pas confondre avec `"gaming_news"` (veille Gaming).

| Zone | Matière | Contenu |
|---|---|---|
| `.gm-now` | tôle | `Head` (titre, phrase), `PlayTime` sur un verre (`.gm-dial`), `Upcoming` |
| `.gm-shelf` | fiche | `Library` : « Ajouter » et « Classer », recherche, ordre et filtres (`.gm-tools`), la grille (`.gm-grid`), les jeux Steam jamais lancés (`.gm-steam`) |
| volets | fiche | `GameSheet` (un jeu), `SortSheet` (« Classer »). Au pied des deux, `Answers` : une question (« Où en es-tu ? », ou dans « Classer » celle que les heures suggèrent) et les quatre mêmes réponses |
| fenêtre | fiche | `GmAddGame` (« Ajouter ») |

- Deux colonnes à partir de 800 px de zone utile (PC, Duo ouvert couché) : la tôle à gauche reste en vue pendant que la fiche défile. En dessous, les bandes s'empilent ; de 620 à 799 px (Duo ouvert debout), le cadran et l'agenda sont côte à côte. L'ordre du DOM ne change pas.
- Duo fermé, le cadran tient en 250 px de haut : trois sorties se lisent sans défiler. Fermé et couché, les barres passent à droite des totaux et, dans « Classer », la jaquette passe à gauche du nom.
- La grille se remplit seule : jaquettes de 96 px au moins (trois par ligne au Duo fermé), 108 px sur le Duo ouvert debout, 124 px sur PC.
- Les filtres (`.gm-tools`) sont collés en haut de la zone qui défile ; le champ et l'ordre en sortent, sauf tant qu'on s'en sert. Quand la liste change, `Library` ramène son début sous eux. Tant qu'un filtre ou une recherche est actif, `.gm-shelf` garde la hauteur qu'il faut pour que la page ne remonte pas. Cette bande n'ancre pas le défilement (`overflow-anchor`) : le navigateur défilerait en même temps.
- Une seule action pleine par écran : la réponse suggérée de « Classer », « Chercher » dans l'ajout, « Ajouter un jeu » quand la bibliothèque est vide. Un état posé est plein lui aussi : c'est une réponse, pas un appel. Aucun voyant : rien ici ne demande un geste urgent.
- Un volet se retient par l'identifiant du jeu, pas par sa carte : les cartes sont refaites à chaque écriture. Dès 800 px d'écran, il s'ouvre à droite, sur 480 px ; en dessous, il monte du bas. Il peut s'ouvrir par-dessus l'ajout.
- Quand le bouton qu'on vient d'actionner disparaît, `useRefocus` rend le clavier à ce qui a pris sa place.
- Mesures : `games_library_shown`, `games_search`, `games_add`, `games_status_set`, `games_rate`, `games_watch_toggle`, `games_release_ack`, `games_unwatch_franchise`, `games_upcoming_synced` et `error_shown`, toutes après l'écriture ([telemetry.md](../telemetry.md)). Dans `games_status_set`, `surface` vaut `sheet` (fiche), `card` (« Classer ») ou `upcoming` (« Envie » d'À venir).

## Front : fonctions JS

| Fonction | Rôle | Fichier |
|----------|------|---------|
| `PanelGaming({ data })` | L'onglet ; `data.pipeline_health` dit si la coque signale déjà une panne de Steam | panel-gaming.jsx |
| `useGames(D, today)` | Ce que l'onglet affiche, et tous ses gestes | panel-gaming.jsx |
| `store`, `setRows`, `adopt(D)` | Les lignes du suivi, gardées hors de l'onglet affiché : un enregistrement lent peut finir après qu'on l'a quitté. Chaque changement est rendu à `window.GAMING_PERSO_DATA`, qui sert à redessiner l'onglet au retour | panel-gaming.jsx |
| `writeQueue(show)`, `withGesture(rows, subject, value)` | Une file d'écriture par jeu, par licence et par annonce. Un geste s'affiche aussitôt ; la file vidée, l'écran montre ce que la base a confirmé | lib/games-view.js |
| `write`, `change`, `upsert`, `gmSearchIgdb` | Les appels. Une modification qui ne trouve aucune ligne est un échec, une réponse d'IGDB qui n'est pas une liste aussi | panel-gaming.jsx |
| `writeProgress(id, changes, meta)`, `restore(id, row)` | Pose un état, une note ou une plateforme ; remet la ligne telle qu'elle était, ou la retire | panel-gaming.jsx |
| `ackRelease(it)`, `unwatchFranchise(it)` | « Retirer d'À venir » (toutes les annonces du jeu) et la licence décochée depuis une sortie (sans toucher aux annonces). `leave` tient la ligne et son « Annuler » | panel-gaming.jsx |
| `toggleWatch(id, watched)`, `catchUp(fr)` | La case de la fiche, puis les sorties de la licence : lues sur IGDB, ou celles de la base si la synchronisation l'a déjà parcourue. Ne pose jamais `bootstrapped_at` | panel-gaming.jsx |
| `addConsoleGame(g, again)` | Cherche en base le titre et sa licence, les crée s'ils manquent, pose « Envie », suit la licence d'un jeu pas encore sorti, rend la fonction qui défait l'ajout. `again` : la licence que ce même ajout, défait depuis, avait fait suivre | panel-gaming.jsx |
| `buildLibrary(...)`, `steamOnly`, `statusOf`, `platformOf` | Les jeux de la bibliothèque (relevé Steam, ou état déclaré) parmi tous les titres connus, et ceux de Steam qu'elle n'a pas ; plateforme déclarée, sinon PC pour un jeu Steam | lib/games-view.js |
| `sortLibrary(cards, mode, today)`, `nameMatches(name, q)` | Les cinq ordres ; la recherche mot à mot | lib/games-view.js |
| `buildUpcoming(...)`, `formatRelease`, `releaseLine`, `isNear`, `isUnreleased` | « À venir », ici et dans le Brief : un jeu par ligne, dates selon leur précision (jour, mois, trimestre, année) ; à moins de trente jours ; sûrement pas encore sorti | lib/games-view.js |
| `playHeadline(...)`, `nowPlaying`, `nowLine`, `weeklyPlay`, `weeksLine`, `monthMarks` | La phrase, les jeux du moment et ce qu'on en dit, les heures par semaine, leur résumé et les mois de l'axe | lib/games-view.js |
| `gameFacts`, `coverLine`, `tidyName(name, most)`, `readRating`, `genreNames`, `platformNames` | Les lignes de la fiche, celle sous la jaquette, les titres (un numéro reste avec le mot qu'il suit), la note ramenée sur 100, les mots d'IGDB en français | lib/games-view.js |
| `sortQueue(cards, passed)`, `SUGGESTIONS` | La file de « Classer ». Suggestions : lancé ces 14 jours et pas classé depuis ; joué à 70 % au moins de la durée moyenne ; entre 1 et 10 h sans relance depuis 14 jours | lib/games-view.js |
| `unreadOf(lost)` | Les tables que le chargeur n'a pas pu lire, reconnues à ses propres mots (un test compare les deux) | lib/games-view.js |
| `isUpcoming`, `titleRow`, `announcedRows` | Répliques de [pipelines/igdb_map.py](../../pipelines/igdb_map.py), couvertes par les mêmes cas de test : toucher l'une oblige à toucher l'autre | lib/games-view.js |
| `loadPanel("gaming")`, `unread("gaming")` | Lit les tables ci-dessous et pose `window.GAMING_PERSO_DATA` (`totals`, `snapshot_date`, `games`, `_raw`) ; nomme celles qui n'ont pas répondu | lib/data-loader.js |

## Back : sources de données

| Table | Colonnes utiles | Lecture | Écriture depuis l'onglet |
|-------|-----------------|---------|--------------------------|
| `steam_games_snapshot` | `appid, name, playtime_forever_minutes, playtime_2weeks_minutes, snapshot_date` | le dernier relevé, quel que soit son jour | aucune |
| `gaming_stats_daily` | `stat_date, total_playtime_minutes, top_game_name, top_game_minutes` | depuis le 1er janvier et sur 90 jours au moins, à partir d'un lundi, plus tous les jours joués d'avant : la dernière partie d'un jeu n'a pas d'âge | aucune |
| `steam_achievements` | `appid, achievement_name, achievement_api_name, unlocked_at` | les 50 derniers | aucune |
| `game_titles` | fiche IGDB du jeu, `steam_appid`, `franchise_id`, `time_to_beat_minutes` | tous les titres, y compris ceux des licences suivies | ajout ; mise à jour des prochaines sorties d'une licence qu'on vient de suivre ; suppression du titre qu'un ajout manqué vient de créer |
| `game_franchises` | `name, igdb_collection_id, watched, bootstrapped_at` | toutes | ajout, `watched` |
| `game_progress` | `status, rating, platform, note, updated_at` | toutes | ajout, modification, retrait |
| `game_releases` | `title_id, franchise_id, event_type, event_date, detected_at, acknowledged` | toutes les annonces, retirées comprises (1 000 au plus) | ajout, `acknowledged` |

- Les quatre tables `game_*` viennent de [sql/027_game_tracker.sql](../../sql/027_game_tracker.sql). `game_progress` appartient à l'utilisateur : aucun pipeline n'y modifie un état. La base exige un état par ligne, d'où une note et une plateforme proposées seulement ensuite.
- Les annonces s'écrivent en ignorant celles qui existent déjà : les fusionner ferait ressortir une annonce retirée. Sauf quand on suit de nouveau une licence, ou qu'on ajoute le jeu : c'est alors ce qu'on demande, et toutes les annonces du jeu reviennent. Une seule retirée suffit sinon à le cacher.
- Local : `gm-passed`, les jeux passés dans « Classer » (500 au plus).

## Back : pipelines qui alimentent
- **Relevé Steam** ([pipelines/steam_sync.py](../../pipelines/steam_sync.py), `steam-sync.yml`), prévu chaque jour à 5 h 30 UTC, lancé en pratique entre 5 h et 23 h UTC. Il relève la bibliothèque, en déduit le temps joué par différence avec le relevé d'avant (sept jours au plus : un passage qui glisse après minuit ne perd rien), puis complète fiches et succès.
- **Suivi IGDB** ([pipelines/igdb_tracker_sync.py](../../pipelines/igdb_tracker_sync.py), `igdb-tracker-sync.yml`), chaque jour à 8 h 30 UTC. Il ajoute les jeux Steam lancés au moins une fois, relit les licences suivies, écrit les annonces par différence, puis les durées de jeu. Un jeu qui a déjà dix heures à son entrée en base fait suivre sa licence d'office ; les heures jouées ensuite n'y changent rien.
- Décisions : ADR-34, 35, 36, 40 et 59. Flux : [perso-jeux.yaml](../architecture/flows/perso-jeux.yaml) et [perso-steam.yaml](../architecture/flows/perso-steam.yaml).

## Appels externes
- **Supabase REST** : les lectures en parallèle, puis les écritures ci-dessus. La session est renouvelée quand elle expire dans la minute, et un refus d'authentification est retenté une fois. Les tables écrites sont relues au retour sur l'onglet.
- **Edge Function `igdb-proxy`** : `?q=` (recherche de l'ajout) et `?collection=` (prochaines sorties d'une licence). IGDB refuse les appels directs d'un navigateur.
- **Jaquettes** : images servies par IGDB.

## Dépendances
- **Onglets amont** : navigation, et les lignes de jeux de l'agenda du [Brief](tab-brief.md). **Aval** : [Chaîne](tab-creator.md) lit les noms des licences pour ses idées d'épisodes.
- **Pipelines** : `steam-sync.yml` et `igdb-tracker-sync.yml`, indépendants l'un de l'autre.
- **Variables d'env / secrets** : aucune côté front. Pipelines : `STEAM_API_KEY`, `STEAM_ID`, `TWITCH_CLIENT_ID`, `TWITCH_CLIENT_SECRET`, `SUPABASE_URL`, `SUPABASE_SERVICE_KEY`. Les deux clés Twitch vivent aussi dans les secrets Supabase, pour `igdb-proxy` : les changer aux deux endroits ([secrets.md](../secrets.md)).

## États & edge cases
- **Relevé du jour pas encore écrit** (chaque matin) : celui de la veille, sans le signaler.
- **Relevé arrêté depuis deux jours ou plus** : les chiffres restent, et la phrase dit à quel jour il s'est arrêté. Si la coque signale déjà la panne sous le titre, la phrase donne à la place la dernière partie relevée.
- **Aucun relevé Steam** : la phrase le dit, le cadran disparaît, sauf si un jeu est déclaré « En cours ». La bibliothèque et l'agenda restent utilisables.
- **Lecture incomplète** : la coque nomme sous le titre ce qui manque, avec « Réessayer ». Dans l'onglet, une table qui n'a pas répondu ne passe jamais pour une liste vide. Sans les titres, ni agenda ni bibliothèque. Sans les annonces, l'agenda dit qu'elles n'ont pas pu être lues. Sans Steam, la bibliothèque et l'agenda restent, sans temps de jeu.
- **États et notes non lus** : la bibliothèque s'affiche et le dit, sans compte, ni filtre d'état, ni « Classer ». Ni « Envie » dans l'agenda, ni état, note ou plateforme dans la fiche : on écrirait par-dessus un état qu'on ignore.
- **Retour dans l'onglet** : pendant dix minutes, la recherche, les filtres, l'ordre et la longueur de la grille sont repris, et « À venir » reste déplié.
- **Onglet quitté pendant un enregistrement** : au retour, le geste est là ; s'il a été refusé, l'état d'avant.
- **Deux gestes rapides sur le même jeu** : ils s'écrivent l'un après l'autre. Si l'un est refusé, l'écran finit sur ce que la base a gardé.
- **Sans réseau** : un geste est refusé aussitôt, sans retenir les suivants. Rien ne repart tout seul au retour du réseau : il faut le refaire.
- **Jeu retiré depuis un autre appareil** : noter ou classer ce jeu récrit sa ligne en entier.
- **Rien d'annoncé**, **aucune licence suivie**, **bibliothèque vide** : trois messages différents, qui disent quoi attendre ou quoi faire.
- **Sortie dont le titre est inconnu** : la ligne reste, sans fiche ni « Envie », avec « Retirer » pour seul geste.
- **Jeu annulé** : sa fiche dit « Annulée » ; ouverte depuis « À venir », elle ne propose « Envie » que si elle était posée. S'il est relancé, il redevient un jeu à venir. Un jeu annulé sans avoir été dans « À venir » n'y entre pas.
- **Jour de la sortie** : les quatre états reviennent dès le premier jour possible (« mars » : le 1er mars).
- **Jeu sans licence sur IGDB** : pas de case à cocher, la synchronisation n'aurait rien à parcourir.
- **Jeu de console** : Steam n'en sait rien, donc pas d'heures, et jamais « jamais lancé ».
- **Jeu fini puis relancé** : « Classer » redemande s'il est en cours, une fois. L'état ne change pas tout seul. Une partie datée du lendemain de la réponse ne compte pas : le relevé date une soirée du jour où il passe.
- **Jeu absent du relevé Steam** : sans état, il sortirait de la bibliothèque. Le bouton s'appelle donc « Retirer de la bibliothèque ».
- **Programme Steam qu'IGDB ne connaît pas** : la recherche le trouve et dit qu'il n'a pas été reconnu.
- **Note mal saisie** : elle reste dans le champ, avec ce qui est attendu (« Un nombre de 0 à 100 »). Rien n'est écrit.
- **Recherche en ligne sans réponse** : l'ajout le dit, avec « Réessayer ». Sans résultat, il conseille le titre d'origine ou un seul mot.
- **Double appui** : un seul ajout à la fois, sinon deux licences seraient créées ; dans « Classer », une réponse donnée moins d'un quart de seconde après l'arrivée d'un jeu est ignorée.
- **Ajout interrompu** : le titre que ce geste venait de créer est retiré ; une licence déjà créée sert au nouvel essai.
- **Ajout d'un jeu classé depuis un autre appareil** : rien n'est écrasé, un message le dit.
- **Durée IGDB de plus de 200 h** : écartée, elle ne mesure plus une partie. Masquée aussi quand on a déjà joué deux fois plus longtemps.
- **Nom très long** : trois lignes au plus dans la grille ; dans le cadran, quatre pour le premier jeu, deux pour les autres ; entier dans la fiche.
- **Chargement et panne générale** : gérés par la coque, avec « Réessayer ». Elle repart seule au retour du réseau.

## Limitations connues / TODO
- [ ] **Dernière partie** : le relevé ne garde que le jeu principal de chaque jour. Un jeu qui ne l'a jamais été n'a pas de date.
- [ ] **Succès** : la table est vide depuis le début, le bloc n'apparaît donc jamais.
- [ ] **Licence** : c'est la première collection d'IGDB, parfois une sous-série où un épisode principal ne paraît pas.
- [ ] **Durées** : le pipeline redemande chaque jour les mêmes titres sans durée. « Tu l'as fini ? » ne se pose que pour ceux qui en ont une.
- [ ] **Jeu sorti** : l'annonce est écrite en base, aucun écran ne la dit.
- [ ] **Présentation** : en anglais, telle qu'IGDB la donne.
- [ ] **Tables Steam** : créées à la main, sans migration versionnée.

## Dernière MAJ
2026-12-27 : au changement d'année, un jeu garde sa « Dernière partie » et la première semaine du graphique est entière ; un relevé Steam glissé après minuit ne perd plus le temps joué ; « Annuler » rend la date d'origine ; un jeu fini le soir n'est plus redemandé le lendemain.
2026-12-23 : **refonte (ADR-69).** Le temps de jeu et l'agenda sur la tôle, la bibliothèque sur la fiche. Les quatre boutons d'état de chaque carte sont remplacés par un mot sur la jaquette, une fiche et « Classer », un jeu à la fois. Retirés : les blocs PlayStation et Xbox qui affichaient des zéros, les jalons, les genres sur quatorze jours, le bloc de succès vide, la courbe sur 30 ou 90 jours (remplacée par les heures par semaine) et les titres numérotés. Ajoutés : l'ordre « À jouer », la recherche par mots, les filtres qui restent en haut de l'écran, les jeux Steam jamais lancés, l'annulation à l'endroit du geste, le retrait d'un état, l'ajout depuis une recherche sans résultat, et l'aveu d'une lecture incomplète, qui passait pour une liste vide. Un enregistrement refusé ou lent ne laisse plus à l'écran un état que la base n'a pas.

Avant : voir l'historique git de ce fichier.
