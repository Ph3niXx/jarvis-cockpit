# Once Upon a Nerd

> La tour de contrôle de la chaîne : verdict de chaque post TikTok, YouTube et Instagram à J+1, alertes de diffusion, posts à republier, démarrage comparé aux épisodes précédents, franchises qui marchent et idées d'épisodes tirées de l'actualité, à partir des relevés de Buffer et des compteurs publics.

## Scope
perso

## Finalité fonctionnelle
La chaîne publie un épisode par jour sur trois réseaux, programmés dans Buffer. Chaque appli montre ses propres chiffres, post par post, sans jamais dire si la chaîne décolle ni sur quel réseau. Chaque réseau montre d'abord un post à un petit public test, puis le pousse ou le lâche : l'essentiel des vues arrive en 24 h. Cet onglet réunit tout au même endroit pour piloter : le verdict de chaque post dès le lendemain, une panne de diffusion repérée le jour même, ce qui mérite d'être republié, quel épisode démarre mieux que les autres au même âge, sur quelles franchises miser, quelles licences suivies font l'actualité, et si la file de publication arrive au bout.

## Parcours utilisateur
1. Clic sidebar "Once Upon a Nerd" (groupe Business, ou raccourci clavier Ctrl/Cmd+2) : l'en-tête dit de quand datent les derniers chiffres. Si une collecte plus récente a eu lieu entre-temps, l'onglet recharge ses chiffres seul et le dit. Si un post est sorti depuis la dernière collecte, il relance la collecte lui-même et affiche « Collecte lancée automatiquement », au plus une fois toutes les 30 minutes. Sinon, clic sur « Rafraîchir » : la collecte repart et l'onglet se recharge seul quand elle a écrit, en une à deux minutes, même si l'on est passé sur un autre onglet entre-temps.
2. Lecture des alertes, les plus graves d'abord : un post en échec ou supprimé de Buffer, plusieurs posts d'affilée sans diffusion sur un réseau, un post à zéro vue, un post pas parti à l'heure prévue ou absent d'un réseau, des chiffres figés, une collecte qui ne tourne plus, une file de publication qui se termine ; en vert, un post qui décolle. Au-delà de quatre, un lien les déplie.
3. Lecture des chiffres clés : les vues tous réseaux avec leur progression sur 24 h et la courbe des quinze derniers jours, puis une tuile par réseau (vues, part du total, progression, abonnés quand le réseau les affiche, engagement, part regardée).
4. Lecture du verdict à J+1 : pour chaque réseau, combien des 7 derniers posts ont été poussés, contre les 7 précédents, avec une pastille par post ; puis les 7 derniers épisodes, réseau par réseau, avec leur verdict (poussé, test initial, non diffusé, ou en cours avant 24 h), leurs vues à J+1 et le badge « décolle ». Le survol d'une case donne la médiane du réseau et le gain du 2e jour.
5. Lecture de la liste « À republier » : les posts non diffusés, supprimés, en échec, pas partis ou absents d'un réseau sur 60 jours, du plus récent au plus ancien, avec un lien vers le post quand il existe.
6. Choix d'un réseau dans le filtre (Tous, TikTok, YouTube, Instagram) : les graphiques et le tableau se recalculent pour ce réseau seul. Le choix est retenu d'une visite à l'autre.
7. Lecture des vues gagnées par jour, empilées par réseau ; survol d'une colonne pour le détail du jour, ou bascule en tableau.
8. Lecture du démarrage des épisodes : la fenêtre (J+2, J+7 ou J+30) est réglée d'office sur l'âge du dernier épisode et se change en un clic. Le dernier épisode est en couleur, la médiane et la moitié centrale des épisodes précédents en gris, les autres en filigrane ; une phrase donne ses vues, son rang et la médiane au même âge. Survol d'une courbe, ou flèches du clavier, pour son rang ; un épisode viral qui sort de l'échelle est signalé. Bascule en tableau (vues à J+1, J+3, J+7, J+14, J+30, rang à J+1).
9. Tri du tableau des épisodes par colonne (date, total, réseau, engagement, part regardée) ; chaque réseau porte son verdict à J+1. Clic sur un épisode pour déplier le détail de ses trois posts : statut, verdict, chiffres du dernier relevé, lien vers le post.
10. Lecture de « Sur quoi miser » : les franchises de la chaîne classées par part de posts poussés, avec leurs épisodes et la médiane des vues à J+1 par réseau.
11. Lecture des idées d'épisodes : les licences suivies citées dans l'actualité gaming et anime des 14 derniers jours, « jamais traitée » ou « déjà traitée » avec les épisodes concernés ; filtre « Jamais traitées », clic sur un titre pour ouvrir l'article.
12. Lecture de la programmation : les prochains jours, l'heure de chaque post, et la date du dernier épisode programmé.
13. Pour une analyse plus poussée, clic sur « Copier le prompt » dans l'en-tête, puis collage dans une conversation Claude, avec au besoin des captures YouTube Studio ou TikTok Studio.

## Fonctionnalités
- **Fraîcheur affichée** : l'en-tête donne l'heure des derniers compteurs publics, du dernier relevé Buffer et de la dernière collecte, pour savoir si les chiffres sont ceux de la veille ou d'il y a trois jours. Les notes de lecture donnent les heures des collectes des deux derniers jours, lues dans les chiffres eux-mêmes.
- **Rafraîchir à la demande** : un bouton dans l'en-tête relance la collecte sans attendre les passages planifiés, souvent en retard. L'onglet annonce la collecte en cours, puis recharge ses chiffres dès qu'elle a écrit en base ; la collecte continue si l'on change d'onglet, et le résultat attend le retour. Au bout de 6 minutes sans nouvelle collecte, il dit d'aller voir GitHub Actions. Instagram n'en profite pas : ses chiffres viennent de Buffer, qui ne relit qu'une fois par jour. Absent en démo.
- **Relecture à l'ouverture** : à chaque ouverture, l'onglet vérifie si une collecte plus récente que ses chiffres a eu lieu et se recharge seul. Si un post est sorti depuis la dernière collecte, il relance lui-même la collecte et l'annonce (« Collecte lancée automatiquement », avec le post concerné), au plus une fois toutes les 30 minutes depuis le même navigateur.
- **Copier le prompt** : un bouton dans l'en-tête copie un prompt d'analyse prêt à coller dans Claude : consignes (ce qui marche par réseau, les meilleurs démarrages, l'effet du format 2, la tendance, trois actions), la recette de la chaîne et ses formats, la façon de lire les chiffres et les verdicts, puis l'état complet en tableaux : réseaux, alertes en cours, posts poussés 7 contre 7, épisodes en ligne avec J+1, J+3, J+7, détail de chaque post avec ses vues à J+1 et J+2 et son verdict, posts à republier, franchises, posts poussés par jour de la semaine, vues gagnées sur 14 jours, épisodes programmés, et les licences suivies citées dans l'actualité quand la carte des idées est chargée. L'onglet confirme la copie et sa taille.
- **Compteurs publics** : les vues et j'aime des posts TikTok et YouTube des deux dernières semaines sont relus sur leur page à chaque collecte, sans attendre le passage quotidien de Buffer. Pour un même chiffre, l'onglet garde le plus haut des deux sources : un compteur ne recule jamais à l'écran.
- **Alertes** : un post en échec de publication ou supprimé de Buffer dans les trois derniers jours, plusieurs posts d'affilée sans diffusion sur un réseau, un post jugé à zéro, un post pas parti deux heures après l'heure prévue ou absent d'un réseau alors que l'épisode est en ligne ailleurs, des chiffres figés depuis 48 heures, une collecte arrêtée depuis plus de 36 heures, une file de publication qui s'arrête dans deux jours ou moins ; en vert, un post qui décolle. Chacune nomme l'épisode et le réseau concernés et s'efface d'elle-même au bout de trois jours ; le post reste dans la liste à republier.
- **Verdict à J+1** : chaque post est classé d'après ses vues 24 h après sa mise en ligne : « poussé » au-delà du seuil de son réseau, « non diffusé » sous 10 % de la médiane récente du réseau, « test initial » entre les deux, « en cours » avant 24 h. Le badge « décolle » signale un 2e jour hors norme pour le réseau, avant que l'épisode ne devienne viral. Pour chaque réseau, la part de posts poussés sur les 7 derniers contre les 7 précédents montre une chute de diffusion en un chiffre.
- **À republier** : la liste des posts des 60 derniers jours qui méritent une seconde chance (non diffusés, supprimés de Buffer sans être partis, en échec, pas partis, jamais programmés sur un réseau), du plus récent au plus ancien, avec le compte par réseau. Un post republié et diffusé en sort tout seul.
- **Chiffres clés** : vues tous réseaux, gain sur 24 h, courbe des quinze derniers jours, posts en ligne sur le total programmé, engagement, part regardée, j'aime, commentaires, partages et enregistrements.
- **Une tuile par réseau** : vues, part du total, gain sur exactement 24 h, abonnés et leur évolution sur 7 jours quand le réseau les affiche (Instagram ne le permet pas : la ligne n'apparaît pas), engagement, part regardée. Tant qu'un réseau n'a rien publié, la tuile donne l'heure de son premier post.
- **Filtre par réseau** : recalcule graphiques et tableau pour TikTok, YouTube ou Instagram seul, avec la même couleur par réseau partout.
- **Vues gagnées par jour** : colonnes empilées par réseau sur les 30 derniers jours, de minuit à minuit ; les vues sont réparties entre deux relevés au prorata du temps, si bien que la soirée de publication compte pour son jour. Détail au survol, version tableau à un clic.
- **Démarrage des épisodes** : vues cumulées depuis la mise en ligne, pour comparer le dernier épisode à la médiane et à la moitié centrale des épisodes précédents au même âge. Fenêtre J+2, J+7 ou J+30, réglée d'office sur l'âge du dernier épisode ; échelle plafonnée pour qu'un épisode viral n'écrase pas les autres, signalé « hors échelle » ; infobulle qui donne toujours le dernier épisode et la courbe survolée avec leur rang ; une phrase résume le démarrage sans survol, utile au téléphone. Version tableau aux étapes J+1, J+3, J+7, J+14, J+30, avec la médiane et le rang à J+1.
- **Tableau des épisodes** : vues par réseau avec leur verdict à J+1, total avec sa répartition, engagement et part regardée, triable ; un épisode se déplie pour montrer le détail de chacun de ses posts et ouvrir le post sur son réseau.
- **Sur quoi miser** : les franchises de la chaîne (lues dans le nom de chaque épisode), classées par part de posts poussés, lissée pour qu'une franchise jugée sur un seul post ne passe pas devant une série régulière ; nombre d'épisodes, épisodes à venir, posts poussés et médiane des vues à J+1 par réseau, effectifs toujours affichés.
- **Idées d'épisodes** : les licences suivies dans Mes jeux et la Médiathèque citées dans les titres de l'actualité gaming et anime des 14 derniers jours, avec leur nombre d'articles, « jamais traitée » ou « déjà traitée » (et par quels épisodes), et deux titres d'exemple qui ouvrent l'article. Filtre « Jamais traitées ». La carte se charge juste après l'onglet, sans le ralentir.
- **Programmation** : les prochains jours avec l'heure de chaque post, l'état de ceux déjà partis, et le dernier épisode programmé avec le nombre de jours restants.

## Front — structure UI
En-tête (accroche, titre, fraîcheur, boutons Rafraîchir et Copier le prompt avec leur message d'état), bandeau d'alertes (statut, diffusion, bonne nouvelle ; replié au-delà de quatre), rangée de tuiles (une grande tuile globale avec sparkline, trois tuiles réseau avec jauge de part), duo « Verdict à J+1 » (trois encadrés de taux poussés avec une pastille par post, puis une grille épisodes × réseaux en `role="table"` qui passe sur deux lignes par épisode sous 560 px) et « À republier » (liste repliée au-delà de six), filtre segmenté par réseau, deux cartes graphiques côte à côte (colonnes empilées SVG ; démarrage SVG avec sélecteur de fenêtre, bande 25e-75e centile et médiane en pointillé, courbes en filigrane rognées par un `clipPath`, repères hors échelle, curseur clavier gauche/droite pour l'âge et haut/bas pour l'épisode, infobulle épinglant le dernier épisode et la courbe survolée avec leur rang ; bascule tableau sur chacune), carte tableau des épisodes (en-têtes triables, pastilles de verdict sous les vues, lignes dépliables vers trois cartes de détail), carte « Sur quoi miser » (tableau des franchises, replié au-delà de huit), carte « Idées d'épisodes » (filtre segmenté, liste en grille, titres d'actualité rendus en texte, liens http(s) seulement en nouvel onglet `noopener noreferrer`), carte programmation (jours en défilement horizontal), notes de lecture (heures des collectes déduites des relevés publics, seuils lus dans les constantes du module). Pastilles de verdict : texte en `--tx` sur une teinte (`--positive-tint`, `--alert-tint`, `--brand-tint`, `--bg2`), le sens porté par le mot. Les graphiques sont dessinés à la largeur réelle du conteneur (`ResizeObserver`) ; courbes, bande et plafond sont mémoïsés (`useMemo`) pour que le survol ne recalcule rien. Marges latérales du gabarit commun (`--panel-pad-x`), 16 px au téléphone. État partagé au niveau du module (`crBus`, abonnement par `useCrBus`) : collecte en cours, sonde d'ouverture, plan de relance, idées chargées ; il survit au démontage de l'onglet. Clés `localStorage` : `cockpit-creator-net` (filtre) et `cockpit-creator-last-launch` (heure du dernier lancement de collecte depuis ce navigateur, pour le délai de 30 min ; repli en mémoire si le stockage est indisponible). Couleurs de réseau : palette catégorielle validée pour le daltonisme, une valeur claire (Dawn, Atlas) et une valeur sombre (Obsidian), réservées aux marques des graphiques. En mode `file://`, `cockpit/data-creator.js` fournit une démo signalée dans l'en-tête, qui fait vivre chaque bloc (verdicts, décollage, série sans diffusion, posts à republier, collectes, idées d'épisodes inventées) ; ni sonde, ni relance, ni chargement d'idées en démo.

## Front — fonctions JS
| Fonction | Rôle | Fichier/ligne |
|----------|------|---------------|
| `PanelCreator()` | Composant racine : en-tête, alertes, tuiles, verdicts, à republier, filtre, graphiques, tableaux, franchises, idées, programmation, notes ; lance `crOnOpen()` au montage | `cockpit/panel-creator.jsx` |
| `crOnOpen()` | À l'ouverture (une fois par 2 min) : sonde `creator_posts.updated_at` (le plus récent) ; plus récente que la mémoire, recharge l'onglet ; puis `creatorView.autoRefresh()` décide d'une collecte automatique | `cockpit/panel-creator.jsx` |
| `crRunRefresh()` | Collecte manuelle ou automatique, au niveau du module : `window.sb.freshHeaders()`, Edge Function `creator-refresh`, sonde toutes les 15 s, attente de 10 s si la collecte écrit encore, puis vide le cache `creator_` et relance `loadPanel("creator")` ; émet `creator_refresh` ou `creator_auto_refresh` | `cockpit/panel-creator.jsx` |
| `CrRefresh()` | Bouton Rafraîchir et message d'état (collecte en cours ou automatique, échec, rechargement, chiffres à jour) lus sur le bus du module | `cockpit/panel-creator.jsx` |
| `CrCopyPrompt()` | Bouton Copier le prompt : `creatorView.prompt()` plus `creatorView.ideasPrompt()` vers le presse-papiers, repli `execCommand` si l'API est refusée ou absente ; émet `creator_prompt_copied` | `cockpit/panel-creator.jsx` |
| `crBanner()` / `CrAlerts()` | Alertes de statut (`creatorView.alerts()`), de diffusion (`creatorView.diffusionAlerts()`) et décollages des 3 derniers jours, dédoublonnés et triés par gravité | `cockpit/panel-creator.jsx` |
| `CrVerdicts()` | Taux poussés 7 contre 7 (`creatorView.pushRates()`) et grille des 7 derniers épisodes (`creatorView.verdicts()`) | `cockpit/panel-creator.jsx` |
| `CrRepublish()` | Liste « À republier » (`creatorView.toRepublish()`) | `cockpit/panel-creator.jsx` |
| `CrKpis()` | Tuile globale et tuiles réseau (ligne abonnés seulement si le réseau en a) | `cockpit/panel-creator.jsx` |
| `CrDaily()` | Colonnes empilées des vues gagnées par jour | `cockpit/panel-creator.jsx` |
| `CrLaunch()` / `crLaunchSummary()` | Démarrage : fenêtre (`creatorView.startWindow()`), bande (`creatorView.startBand()`), plafond (`creatorView.startCap()`), rang (`creatorView.rankAt()`), curseur clavier et souris ; phrase de résumé | `cockpit/panel-creator.jsx` |
| `CrEpisodes()` | Tableau triable, pastilles de verdict et détail par post | `cockpit/panel-creator.jsx` |
| `CrFranchises()` | Classement des franchises (`creatorView.franchises()`) | `cockpit/panel-creator.jsx` |
| `CrIdeas()` / `crLoadIdeas()` | Idées d'épisodes : `T2.creator_ideas()` 250 ms après le montage, gardées 6 h ; `creatorView.episodeIdeas()` calculé une fois par jeu de données | `cockpit/panel-creator.jsx` |
| `CrProgramme()` | Jours à venir et fin de file | `cockpit/panel-creator.jsx` |
| `CrNotes()` | Notes de lecture : heures des collectes (`creatorView.collections()`), seuils des verdicts | `cockpit/panel-creator.jsx` |
| `T2.creator_ideas()` | Titres des 14 derniers jours de `gaming_articles` et `anime_articles` (quatre colonnes, 3 000 par flux au plus) et noms de `game_franchises` et `media_franchises` ; un échec n'est pas mis en cache | `cockpit/lib/data-loader.js` |
| `creatorView.prompt()` | État de l'onglet → prompt d'analyse Markdown (consignes, recette de la chaîne, verdicts, alertes, à republier, franchises, jours de la semaine, tableaux) | `cockpit/lib/creator-view.js` |
| `creatorView.ideasPrompt()` | Section du prompt : licences suivies citées dans l'actualité, titres annoncés comme contenu tiers | `cockpit/lib/creator-view.js` |
| `creatorView.build()` | Lignes des cinq tables → épisodes avec leurs posts et relevés | `cockpit/lib/creator-view.js` |
| `creatorView.daily()` | Vues gagnées par jour local, interpolées aux minuits | `cockpit/lib/creator-view.js` |
| `creatorView.gain24()` | Gain sur exactement 24 h par réseau, interpolé | `cockpit/lib/creator-view.js` |
| `creatorView.curves()` | Vues cumulées par âge du post, interpolées par quart de jour | `cockpit/lib/creator-view.js` |
| `creatorView.agg()` | Vues, engagement, part regardée pondérée par les vues | `cockpit/lib/creator-view.js` |
| `creatorView.alerts()` | Échecs et posts supprimés des 3 derniers jours, collecte arrêtée, file qui s'épuise | `cockpit/lib/creator-view.js` |
| `creatorView.verdicts()` / `isTakeoff()` / `takeoffs()` / `pushRates()` | Verdict à J+1, décollage, taux poussés 7 contre 7 | `cockpit/lib/creator-view.js` |
| `creatorView.diffusionAlerts()` / `toRepublish()` | Alertes de diffusion, posts à republier | `cockpit/lib/creator-view.js` |
| `creatorView.startBand()` / `startCap()` / `rankAt()` / `startWindow()` | Norme du démarrage, plafond, rang, fenêtre par défaut | `cockpit/lib/creator-view.js` |
| `creatorView.franchises()` / `episodeIdeas()` | Classement des franchises, idées d'épisodes | `cockpit/lib/creator-view.js` |
| `creatorView.collections()` / `dueSince()` / `autoRefresh()` / `byWeekday()` | Collectes déduites des données, posts devenus dus, décision de relance, poussés par jour de semaine | `cockpit/lib/creator-view.js` |

## Back — sources de données
Cinq tables (`sql/037_creator_tower.sql` et `sql/038`, RLS lecture `authenticated`, écriture `service_role`) :
- `creator_episodes` — un épisode par dossier du dépôt youtuber : numéro, titre YouTube, durée de la vidéo.
- `creator_posts` — un post Buffer : réseau, statut, dates prévue et réelle, lien, erreur ; `updated_at` touché à chaque collecte (sonde de fraîcheur).
- `creator_post_readings` — un relevé par passage de Buffer, clé (post, instant du relevé), chiffres cumulés depuis la publication. Le front lit 400 jours, par pages de 1000 lignes.
- `creator_public_readings` — compteurs publics (vues, j'aime ; commentaires, partages et favoris pour TikTok) des posts TikTok et YouTube des 14 derniers jours, un relevé par collecte (`sql/038`). `creatorView.points()` les mêle aux relevés Buffer en gardant le maximum courant, `creatorView.lastReading()` prend le plus haut des deux chiffre par chiffre.
- `creator_audience` — abonnés lus sur les pages publiques, un relevé par jour de Paris et par réseau.

Lectures pour la carte « Idées d'épisodes », en lecture seule et après le montage (`T2.creator_ideas()`, `cockpit/lib/data-loader.js`) : `gaming_articles` et `anime_articles` (titre, lien, source, date de publication des 14 derniers jours), `game_franchises` (nom) et `media_franchises` (titres anglais et romaji). Ce sont les tables des onglets Veille, Gaming et Médiathèque, alimentées par leurs propres pipelines.

La sonde d'ouverture et l'attente d'une collecte lisent seulement le `updated_at` le plus récent de `creator_posts` (une ligne).

## Back — pipelines qui alimentent
- `pipelines/creator_sync.py` (workflow `.github/workflows/creator-sync.yml`, huit passages par jour à minutes creuses : 04:17, 06:43, 11:23, 15:37, 17:53, 19:23, 21:41 et 23:53 UTC, que GitHub lance souvent avec plusieurs heures de retard ; plus les lancements de Rafraîchir et de la relance à l'ouverture) → lit tous les posts Buffer et leurs métriques (API GraphQL), retrouve l'épisode de chaque post (URL de la vidéo hébergée, puis ce que la base sait déjà, puis un post frère du même jour à New York), écrit les cinq tables ; relit les compteurs publics des posts TikTok et YouTube des 14 derniers jours (`creator_public_readings`), compteurs avec séparateurs de milliers compris ; lit les abonnés TikTok et YouTube sur leurs pages publiques. Un post publié n'est jamais rétrogradé en « supprimé » ; le journal compte les pages publiques illisibles par réseau et émet un avertissement GitHub quand aucune n'a pu être lue.

## Appels externes
- Edge Function Supabase `creator-refresh` (bouton Rafraîchir et relance à l'ouverture) → API GitHub `workflow_dispatch` sur `creator-sync.yml`, jeton `GITHUB_DISPATCH_TOKEN` côté Supabase uniquement (ADR-56).
- API GraphQL Buffer (`https://api.buffer.com`), clé `BUFFER_API_KEY`, à chaque collecte (huit planifiées par jour, plus les lancements depuis l'onglet), côté pipeline uniquement.
- Pages publiques TikTok et YouTube de la chaîne et des posts des 14 derniers jours, à chaque collecte, sans authentification.

## Dépendances
- Onglets : aucun.
- Pipelines : `creator_sync`.
- Variables d'env / secrets : `BUFFER_API_KEY`, `SUPABASE_URL`, `SUPABASE_SERVICE_KEY` (GitHub Actions) ; `GITHUB_DISPATCH_TOKEN` (secrets Supabase, Edge Function `creator-refresh`).

## États & edge cases
- Aucune donnée : l'onglet le dit et explique qu'il se remplit à la première collecte.
- Post publié sans relevé : la cellule affiche « … » et le détail annonce les premiers chiffres au prochain relevé.
- Relevé Buffer antérieur à la publication (Buffer garde la date de son dernier passage) : ignoré par le pipeline.
- Relevé tout à zéro après de vrais chiffres (Buffer a cessé de relire le post) : ignoré, pour ne pas dessiner un effondrement qui n'a pas eu lieu.
- Post reprogrammé après un échec : l'ancien reste en base, l'épisode garde le post le plus avancé.
- Abonnés illisibles (Instagram refuse sans connexion, YouTube masque le compteur tant que la chaîne n'en a pas, une IP de runner bloquée) : la ligne abonnés n'apparaît pas dans la tuile.
- Compteur public illisible (page bloquée, format changé) : le post garde ses relevés Buffer, sans erreur.
- Relevé Buffer plus bas qu'un compteur public plus ancien (Buffer a jusqu'à un jour de retard) : la courbe et les totaux gardent le plus haut.
- Rafraîchir pendant une collecte déjà lancée : le workflow n'en fait tourner qu'une à la fois (`concurrency`), la suivante attend son tour.
- Onglet resté ouvert des heures (PC en veille, onglet en arrière-plan) : le jeton de connexion a expiré sans être renouvelé ; le bouton en redemande un avant d'appeler la fonction, au lieu d'échouer en 401.
- Collecte en échec après un clic (clé Buffer invalide, runner en panne) : rien ne s'écrit, l'onglet le dit au bout de 6 minutes. Une sonde ratée pendant l'attente ne l'interrompt pas.
- Rafraîchir puis changement d'onglet : la collecte et son attente continuent ; les chiffres sont rechargés à la fin et le message attend le retour. Un rechargement de la page l'oublie (la collecte, elle, tourne sur GitHub).
- Cockpit resté ouvert des heures, onglet rouvert : la sonde d'ouverture voit la collecte plus récente et recharge, au lieu d'afficher les chiffres du matin et une fausse alerte « le pipeline ne tourne plus ».
- Post sorti depuis la dernière collecte : collecte relancée seule à l'ouverture, une fois toutes les 30 minutes au plus depuis le même navigateur (un clic sur Rafraîchir compte aussi). Dans ce délai, l'onglet dit quel post attend ses premiers chiffres. Un post sorti depuis moins de 5 minutes attend encore (le temps que Buffer le publie).
- Collecte en train d'écrire au moment de la sonde (les posts d'abord, les chiffres quelques secondes après) : relue 10 secondes plus tard.
- Stockage local indisponible (navigation privée) : le délai de 30 minutes est tenu en mémoire pour la session.
- Post de moins de 24 h : verdict « en cours », avec ses vues et son âge en heures. Post sans relevé après J+1 : jugé sur son dernier relevé, signalé au survol.
- Moins de trois posts diffusés sur un réseau : pas de plancher de diffusion ; seul un post à zéro vue est « non diffusé ».
- Moins de trois épisodes précédents : pas de médiane ni de bande ; moins de cinq courbes : pas de plafond d'échelle.
- Épisode viral : il sort par le haut du graphique, avec un repère et la mention « hors échelle » et sa valeur dans la légende ; le dernier épisode n'est jamais hors échelle.
- Actualité injoignable : la carte Idées d'épisodes le dit, avec un bouton Réessayer ; le reste de l'onglet n'en dépend pas. Aucune licence suivie, ou aucune citée en 14 jours : la carte le dit.
- Titre d'article avec du balisage ou un lien hors http(s) : affiché en texte, lien neutralisé.
- Copie refusée par le presse-papiers : repli sur l'ancienne commande de copie, sinon message d'échec.
- Démo en `file://` : chiffres et titres inventés, signalés dans l'en-tête ; ni sonde, ni collecte, ni chargement d'actualité.

## Limitations connues / TODO
- [ ] Buffer relit chaque réseau une fois par jour : les chiffres ont jusqu'à 24 h de retard sur les applis.
- [ ] Offre gratuite de Buffer : statistiques limitées aux 31 derniers jours ; un post plus ancien garde ses derniers chiffres.
- [ ] Pas d'abonnés Instagram.
- [ ] Seuils des verdicts calibrés sur novembre 2026 (poussé au-delà de 600 vues à J+1 sur TikTok et YouTube, 800 sur Instagram ; non diffusé sous 10 % de la médiane ; décollage à +30, +100 et +50 % le 2e jour) : à revoir quand la chaîne grandit, la taille du public test change.
- [ ] Les crons GitHub partent avec plusieurs heures de retard : la collecte relancée par l'onglet ne part qu'à son ouverture.
- [ ] Idées d'épisodes : seules les licences suivies dans Mes jeux et la Médiathèque sont cherchées, par mot entier dans les titres ; une franchise de la chaîne non suivie n'y figure pas, et les sorties datées à venir n'y sont pas encore.
- [ ] La recette de la chaîne et la liste des épisodes en format 2 sont écrites dans le code du prompt (`cockpit/lib/creator-view.js`), la base ne les connaît pas : à mettre à jour quand la chaîne change de recette.
- [ ] Le nombre de pages publiques illisibles n'est que dans le journal du pipeline, pas à l'écran.

## Dernière MAJ
2026-11-24 : l'onglet perso des jeux s'appelle « Mes jeux » (id `gaming`), mentions mises à jour.
2026-11-24 : verdict à J+1 de chaque post (poussé, test initial, non diffusé, décolle) et taux de posts poussés 7 contre 7 ; alertes de diffusion et bonnes nouvelles ; liste « À republier » ; démarrage lisible (fenêtre J+2, J+7 ou J+30, médiane et moitié centrale des épisodes précédents, échelle plafonnée, rang dans l'infobulle, résumé sans survol) ; classement des franchises ; idées d'épisodes tirées de l'actualité gaming et anime ; relecture de la base à l'ouverture et collecte relancée seule quand un post est sorti ; Rafraîchir qui survit au changement d'onglet ; prompt enrichi (verdicts, alertes, à republier, franchises, jours de la semaine, licences dans l'actualité) ; heures de collecte lues dans les données ; ligne abonnés masquée sans donnée ; vues par jour et « en 24 h » interpolés ; huit collectes par jour, compteur public YouTube lisible au-delà de 999 vues ; marges latérales du gabarit. Télémétrie `creator_refresh`, `creator_auto_refresh`, `creator_prompt_copied`.
2026-11-24 : nouveau raccourci Ctrl/Cmd+2 vers l'onglet (liste des raccourcis 1 à 8 refaite après le retrait des onglets Jarvis et Opportunités, ADR-57 et ADR-58).
2026-10-18 — Rafraîchir renouvelle le jeton de connexion avant l'appel : après une veille, il échouait en 401.
2026-10-16 — bouton Copier le prompt : l'état de l'onglet et des consignes d'analyse, à coller dans Claude.
2026-10-11 — bouton Rafraîchir (ADR-56) : relance la collecte via l'Edge Function `creator-refresh` et recharge l'onglet quand elle a écrit.
2026-10-08 — compteurs publics TikTok et YouTube relus à chaque collecte (ADR-55) : le Short #1 avait 32 vues pendant que Buffer en annonçait 0.
2026-10-08 — création de l'onglet (ADR-54) : pipeline Buffer biquotidien, quatre tables, vues par jour, démarrage des épisodes, tableau dépliable, programmation et alertes.
