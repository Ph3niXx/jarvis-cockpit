# Chaîne

> Où en est la chaîne vidéo, et que faire : ce qui bloque, le verdict de chaque post à J+1, ce qu'il faut republier, sur quoi miser ensuite.

## Scope
perso

## Finalité fonctionnelle
La chaîne publie un épisode par jour sur TikTok, YouTube et Instagram, programmés dans Buffer. Chaque appli montre ses propres chiffres, post par post, sans dire si la chaîne décolle ni sur quel réseau. Chaque réseau montre d'abord un post à un petit public test, puis le pousse ou le lâche : l'essentiel des vues arrive en 24 h. L'onglet, titré « Chaîne » à l'écran, réunit les trois et répond à trois questions, dans cet ordre : **qu'est-ce qui bloque** (la phrase et les voyants), **où en sont les épisodes** (deux instruments), **que faire** (la fiche : republier, programmer, choisir le prochain sujet). C'est l'onglet le plus ouvert après le Brief, surtout au téléphone : la phrase, les voyants et l'enregistreur tiennent dans son premier écran.

## Parcours utilisateur
1. Clic sur « Chaîne » dans la navigation, ou Ctrl/Cmd+2 : la phrase sous le titre dit ce qui bloque et ce qui est prévu (« TikTok ne diffuse plus depuis le 4 mars, prochain post demain à 18 h 30 »). L'heure du relevé est près du titre, avec le bouton « Rafraîchir les chiffres ». Sur grand écran, les voyants, s'il y en a, remplacent la phrase. Une ligne du Brief mène droit à l'épisode ou à la section qu'elle nomme.
2. Si un post est sorti depuis le dernier relevé, un nouveau relevé part seul et le dit à la place de l'heure. Sinon, « Rafraîchir les chiffres » en lance un. Les chiffres se rechargent d'eux-mêmes une à deux minutes plus tard, même après un passage par un autre onglet.
3. Coup d'œil aux voyants : un par réseau concerné, un pour Buffer. Un clic mène à la section qui permet d'agir, déjà filtrée sur ce réseau, ou ouvre l'épisode quand il n'y a rien à republier. Rien d'allumé quand tout va bien.
4. Lecture de l'enregistreur : le total des vues, le gain en 24 h et l'écart d'une semaine à l'autre, puis les vues par jour des trois réseaux sur une même échelle. Toucher un jour, ou les flèches du clavier, écrit la valeur de chaque réseau ce jour-là.
5. Le dernier épisode est situé face à la médiane au même âge, avec son rang. Un clic mène à ses courbes.
6. Lecture du verdict à J+1 des sept derniers épisodes, réseau par réseau. Un clic sur une ligne ouvre le détail de l'épisode.
7. Dans la fiche, « À republier » : un bouton par post perdu, qui ouvre ce post sur son réseau, ou le détail de l'épisode s'il n'est jamais parti.
8. « Programmation » : la date du dernier épisode prévu, puis un tableau des prochains, avec l'heure de chaque post réseau par réseau, et un lien vers Buffer. Un clic sur une ligne ouvre le détail.
9. Tableau des épisodes : tri par colonne, choix du réseau (gardé d'une visite à l'autre), clic sur une ligne pour le détail de ses trois posts.
10. Lecture des vues par jour et du démarrage des épisodes, en graphique ou en tableau ; la fenêtre du démarrage (J+2, J+7, J+30) est réglée d'office sur l'âge du dernier épisode.
11. « La chaîne en chiffres » : abonnés, engagement, part regardée. Pour aller plus loin, « Copier le prompt », puis collage dans une conversation Claude.
12. Pour la suite : les licences sur lesquelles miser, et les idées d'épisodes tirées de l'actualité, à déplier au téléphone.

## Fonctionnalités
- **Phrase d'état** : ce qui bloque d'abord ; sinon ce qui décolle ; sinon, que les derniers posts sont diffusés. Cette dernière phrase se prouve, par un relevé récent et un verdict sur chaque réseau ; à défaut, l'onglet donne la date du dernier post et n'affirme rien. Puis ce qui est prévu.
- **Voyants** : un par réseau concerné, un pour Buffer. Rouge : plusieurs posts d'affilée sans diffusion, un post non diffusé, en échec, supprimé ou pas parti. Ambre : une programmation vide, ou qui s'arrête dans deux jours au plus. Éteint : une bonne nouvelle (un épisode qui décolle) ou un détail à savoir (des chiffres figés) ; un clic ouvre alors l'épisode. Sur grand écran, chacun donne la phrase entière. Une série sans diffusion reste allumée tant qu'elle dure. L'alerte d'un post isolé s'éteint au bout de trois jours, même s'il reste à republier, et tout de suite s'il s'est rattrapé ou s'il est reprogrammé.
- **Relevé à la demande** : « Rafraîchir les chiffres » relance la collecte sans attendre les passages planifiés, souvent en retard. L'heure du relevé laisse la place à « Collecte en cours, 1 à 2 min », puis à « À jour », sans faire bouger la page. Une demande refusée, un réseau coupé, trente secondes sans réponse ou six minutes sans résultat : une ligne dit pourquoi et mène à Santé. Elle s'efface si le relevé finit par arriver. Instagram en profite peu : ses chiffres viennent de Buffer, qui ne relit qu'une fois par jour.
- **Relevé automatique** : à l'ouverture, l'onglet recharge ses chiffres si la base en a de plus récents. Si un post a dû sortir depuis le dernier relevé, il en lance un, au plus une fois par demi-heure ; entre-temps, il nomme l'épisode attendu à côté de l'heure du relevé.
- **Chiffres figés** : sans relevé depuis un jour et demi, une ligne sous le titre le dit (« Chiffres figés depuis 3 jours ») et propose « Relancer la collecte ».
- **Enregistreur** : le total des vues en grand, avec le gain en 24 h et l'écart des sept derniers jours aux sept précédents ; puis une piste par réseau sur trente jours, avec son total, son gain et sa valeur la plus haute. Les trois pistes partagent la même échelle. Une période sans diffusion est soulignée et comptée (« 4 posts à 0 vue »). Un jour que les relevés n'ont pas encore atteint reste vide, un jour relevé en partie est estompé. Un réseau que rien n'a relu depuis un jour et demi donne la date de ses chiffres au lieu d'un gain.
- **Dernier épisode** : ses vues, son âge, son rang et la médiane des épisodes précédents au même âge, sur les seuls réseaux déjà relevés : chacun est compté jusqu'à l'âge de son dernier relevé, pour tous les épisodes. S'il n'a pas encore de chiffres, c'est le dernier mesuré qui est montré, et l'écran le dit.
- **Verdict à J+1** : chaque post est classé d'après ses vues 24 h après sa mise en ligne. En vert, poussé : le seuil de son réseau est atteint ; en rouge, non diffusé, supprimé ou en échec ; en gris, resté au test initial. « Décolle » signale un deuxième jour hors norme. Un post de moins de 24 h montre ses vues et son âge ; un post relevé trop tard, comme les tout premiers, reste sans verdict. En bas, la part de posts poussés sur les sept derniers jugés, contre les sept d'avant.
- **À republier** : les posts des 60 derniers jours qui méritent une seconde chance (non diffusés, supprimés sans être partis, en échec, pas partis, jamais programmés), par épisode, du plus récent au plus ancien, quatre d'abord. Toucher un réseau, affiché avec son compte, filtre la liste ; le retoucher la remontre entière. Un post reprogrammé en sort tout seul, et y revient si le réseau ne le diffuse toujours pas.
- **Programmation** : un tableau, une ligne par épisode du jour ou à venir et une colonne par réseau : l'heure prévue, « parti » une fois en ligne, ou l'échec. Les cinq premiers, puis la suite à la demande. Un post qui part après minuit porte la mention « lendemain » ; un post reprogrammé a sa propre ligne. Un brouillon sans date est nommé (« #12 attend une date dans Buffer »). Quand rien n'est prévu, elle dit après quel épisode la file s'arrête.
- **Épisodes** : ceux déjà sortis, avec leurs vues par réseau (en vert pour un post poussé), le total, l'engagement et la part regardée. Huit d'abord, puis la suite par quarante. Le tri tient quand on change de réseau ; le choix du réseau et les noms des colonnes restent visibles pendant le défilement. Chaque épisode est nommé par son sujet, en quelques mots ; quand un sujet revient, un détail du titre distingue les épisodes (« Halo, Cortana »). Au téléphone, le sujet passe au-dessus de ses nombres ; le titre entier est dans le détail.
- **Détail d'un épisode** : un panneau montre ses trois posts, l'un sous l'autre : statut, nouvelle date s'il est reprogrammé, verdict, chiffres du dernier relevé, heure des relevés et lien vers le post. Un refus de Buffer est dit en français, avec le geste qui le débloque.
- **Vues par jour** : les vues gagnées chaque jour sur trente jours, empilées par réseau, avec la comparaison des sept derniers jours pleins aux sept précédents dans le titre, et leurs dates dessous. Un jour que les relevés n'ont pas atteint est hachuré et ne compte pas pour zéro ; un réseau resté sans relevé sort de la comparaison, et c'est écrit. Valeurs au toucher, au clavier ou en tableau : quatorze jours, puis les trente.
- **Démarrage des épisodes** : vues cumulées depuis la mise en ligne, pour comparer le dernier épisode aux précédents au même âge. Le titre donne la conclusion (« #12 démarre sous la médiane »), sur les seuls réseaux déjà relevés, et la note nomme ceux qui manquent (« sans Instagram ») ; la courbe tracée, elle, reste sous la bande tant qu'un réseau manque. La médiane et la moitié centrale portent sur les mêmes épisodes d'un bout à l'autre de la fenêtre, ceux qui l'ont vécue en entier, et leur nombre est écrit. Un épisode viral qui sort de l'échelle est signalé, avec sa valeur. Sur un graphique étroit, les valeurs se lisent dessous, à la place de la légende. En tableau : J+1, J+3, J+7, J+14, J+30 et le rang à J+1 ; au téléphone, J+1, J+7, J+30 et le rang.
- **La chaîne en chiffres** : abonnés et leur évolution sur sept jours (ou sur le nombre de jours écrit, après un trou de relevés), engagement, part regardée et nombre de posts par réseau, puis les totaux de j'aime, d'enregistrements, de partages et de commentaires.
- **Copier le prompt** : tout l'état de l'onglet, verdicts, alertes, posts à republier et licences compris, avec des consignes d'analyse, prêt à coller dans Claude. L'onglet confirme la copie et sa taille.
- **Sur quoi miser** : les licences de la chaîne, classées par part de posts poussés ; une licence jugée sur un seul post ne passe pas devant une série régulière. Pour chacune, ses épisodes et la médiane des vues à J+1 par réseau.
- **Idées d'épisodes** : les licences suivies dans Mes jeux et celles de la Médiathèque que l'actualité des quatorze derniers jours cite, avec deux titres à ouvrir ; un filtre ne garde que les licences jamais traitées. Au téléphone, repliées au départ.
- **Comment lire ces chiffres** : les règles de calcul, les seuils, les heures des derniers relevés et celle du dernier passage de Buffer, repliés en bas de page.

## Front : structure UI
Fichiers : [cockpit/panel-creator.jsx](../../cockpit/panel-creator.jsx) (rendu et collecte), [cockpit/lib/creator-view.js](../../cockpit/lib/creator-view.js) (logique pure), [cockpit/styles-creator.css](../../cockpit/styles-creator.css) (placement, préfixe `cr-`). Le reste vient du kit : [design-system.md](../architecture/design-system.md).

| Bande | Matière | Contenu |
|---|---|---|
| `.cr-dash` | tôle, avec ses verres noirs | `Head` (phrase, heure du relevé, Rafraîchir, `.cr-status`), `Voyants` (`.cr-lamps`), enregistreur (`.cr-rec` : total, `Tracks`, `LastEpisode`), `Verdicts` (`.cr-verdict`) |
| `.cr-sheet` | fiche | `.cr-todo` (`Republish`, `Plan`), `.cr-log` (choix du réseau, `Episodes`, `Daily`, `Launch`), `Figures`, `.cr-next` (`Franchises`, `Ideas`), `Notes` |

- **Une colonne** sous 800 px de zone utile (téléphone, Duo ouvert debout) ; de 620 à 800 px, le dernier épisode est à côté du total et les verdicts donnent les titres entiers. **Deux volets** au-delà (Duo ouvert couché) : les instruments à gauche, la fiche à droite. **Dès 1 080 px** : les voyants à côté du titre, les deux instruments côte à côte, la fiche dessous sur deux colonnes. **Dès 1 900 px** : les verdicts sur toute la hauteur avec les titres entiers, les courbes à droite du tableau.
- Les tableaux suivent la largeur de leur colonne (conteneur `cr-pane`) : le sujet au-dessus des nombres sous 540 px ; engagement et part regardée dès 660 px, ou dès qu'un seul réseau est choisi ; titres entiers dès 900 px, au survol en dessous.
- **Couleurs** : `--tiktok`, `--youtube`, `--instagram` marquent un réseau, toujours nommé. Une case de verdict reste éteinte et sa valeur porte le rouge ou le vert : le geste à faire est déjà dit, une fois, par le voyant du réseau.
- **Clavier** : les pistes, les colonnes et les courbes se parcourent aux flèches (gauche et droite pour le jour ou l'âge, haut et bas pour l'épisode), Échap pour quitter. Chaque valeur lue est annoncée aux lecteurs d'écran.
- **Stockage local** : `cockpit-creator-net` (réseau choisi), `cockpit-creator-last-launch` (heure du dernier relevé lancé depuis ce navigateur), `creator-focus` (posé par le Brief, lu une fois : l'épisode, le réseau ou la programmation à montrer en arrivant).

## Front : fonctions JS
La logique est testée sous node par [tests/test_creator_view.mjs](../../tests/test_creator_view.mjs), la relance par [tests/test_creator_refresh.mjs](../../tests/test_creator_refresh.mjs).

| Fonction | Rôle | Fichier |
|----------|------|---------|
| `PanelCreator({ onNavigate })` | L'onglet : deux bandes et le détail d'un épisode (`EpisodeSheet`) ; lance `crOnOpen()` au montage | panel-creator.jsx |
| `bus`, `useBus()` | État partagé au niveau du module (collecte, sonde, idées) : il survit au changement d'onglet | panel-creator.jsx |
| `crOnOpen()` | À l'ouverture (une fois par 2 min) : lit le dernier `updated_at`, recharge s'il est plus récent, ou si la page a été lue pendant ce passage, puis suit `autoRefresh()` | panel-creator.jsx |
| `crRunRefresh()` | Collecte manuelle ou automatique : jeton renouvelé, Edge Function `creator-refresh`, sonde toutes les 15 s pendant 6 min, puis rechargement ; émet `creator_refresh` ou `creator_auto_refresh` | panel-creator.jsx |
| `settle(last, from)` | Avant de recharger, attend les compteurs publics du même passage (`read_at` = `updated_at`), deux minutes après `from` au plus | panel-creator.jsx |
| `CrCopyPrompt()` | Met `prompt()` et `ideasPrompt()` dans le presse-papiers ; émet `creator_prompt_copied` | panel-creator.jsx |
| `cellOf()` | L'état d'un post en un nombre ou un mot, pour la grille et le tableau | panel-creator.jsx |
| `build(raw)`, `audience()` | Quatre tables assemblées en épisodes, avec leurs posts et leurs relevés ; les abonnés, à part | lib/creator-view.js |
| `headline()`, `lamps()`, `issues()` | La phrase d'état ; les voyants, avec leur texte court et long ; ce qui se passe réseau par réseau, lu aussi par le Brief | lib/creator-view.js |
| `alerts()`, `diffusionAlerts()`, `silentRuns()`, `toRepublish()` | Échecs et suppressions, posts sans diffusion, séries, posts à republier | lib/creator-view.js |
| `programme()`, `queueEnd()` | Épisodes du jour et à venir ; le dernier en attente, où la file s'arrête. Posts reprogrammés (`ep.again`) compris | lib/creator-view.js |
| `verdicts()`, `takeoffs()`, `pushRates()` | Verdict à J+1, décollage, part de posts poussés, 7 contre 7 | lib/creator-view.js |
| `daily()`, `gain24()` | Vues par jour local (null sans relevé, `part` pour un jour relevé en partie) et gain sur 24 h, interpolés | lib/creator-view.js |
| `weekly()`, `change()`, `trend()`, `daySpan()` | Semaine contre semaine, arrêtée au dernier jour relevé en entier : les deux sommes, l'écart, sa conclusion, ses dates | lib/creator-view.js |
| `latestReading()`, `freshness()` | Heure du dernier relevé, par réseau ou pour tous ; heures de la collecte et de chaque source | lib/creator-view.js |
| `curves()`, `standing()`, `standingText()`, `isNewest()`, `startBand()`, `startCap()`, `rankAt()`, `startWindow()` | Démarrage : courbes par âge, place et conclusion du dernier épisode, norme, plafond d'échelle, rang, fenêtre | lib/creator-view.js |
| `franchises()`, `episodeIdeas()` | Classement des franchises, idées d'épisodes | lib/creator-view.js |
| `subject()`, `subjects()` | Sujet d'un épisode en quelques mots ; ceux de toute la liste, précisés quand ils se répètent | lib/creator-view.js |
| `collections()`, `dueSince()`, `autoRefresh()` | Heures des relevés lues dans les données, posts devenus dus, décision de relance | lib/creator-view.js |
| `prompt()`, `ideasPrompt()`, `byWeekday()` | Le prompt d'analyse ; les titres d'actualité y sont annoncés comme contenu tiers | lib/creator-view.js |
| `errorText()`, `errorAdvice()` | Refus de Buffer vers une raison en français, et le geste qui le débloque | lib/creator-view.js |
| `T2.creator_ideas()` | Titres de 14 jours et noms des licences suivies, après le montage | lib/data-loader.js |

## Back : sources de données
Les cinq tables `creator_*` (`sql/037_creator_tower.sql`, `sql/038`) : lecture `authenticated`, écriture `service_role`. L'onglet n'écrit rien.

| Table | Contenu | Lecture |
|-------|---------|---------|
| `creator_episodes` | numéro, titre, durée de la vidéo | toutes |
| `creator_posts` | un post Buffer : réseau, statut, dates prévue et réelle, lien, erreur ; `updated_at` réécrit à chaque collecte pour les posts des 40 derniers jours et à venir | toutes, par pages de 1 000 |
| `creator_post_readings` | un relevé par passage de Buffer, chiffres cumulés depuis la publication | 400 jours, 40 000 lignes au plus |
| `creator_public_readings` | compteurs publics TikTok et YouTube des posts de moins de 14 jours, un relevé par collecte | 400 jours, 42 000 lignes au plus |
| `creator_audience` | abonnés par jour et par réseau | les 1 000 dernières |
| `gaming_articles`, `anime_articles` | titre, lien, source, date : idées d'épisodes | 14 jours, 3 000 titres par fil au plus |
| `game_franchises`, `media_franchises` | noms des licences : idées d'épisodes | les jeux suivis ; toute la Médiathèque |

- Buffer et les compteurs publics sont mêlés en gardant le plus haut des deux (ADR-55).

## Back : pipelines qui alimentent
- **`creator-sync`** ([creator_sync.py](../../pipelines/creator_sync.py), [creator-sync.yml](../../.github/workflows/creator-sync.yml)) : huit passages par jour à des minutes creuses, que GitHub lance souvent en retard, plus les lancements de l'onglet. Il lit les posts Buffer à venir et ceux des 40 derniers jours, avec leurs chiffres (au-delà, Buffer ne les relit presque plus : YouTube une fois encore, un mois après ; `--all` pour tout relire), retrouve l'épisode de chaque post et écrit les trois premières tables. Il relit ensuite les compteurs publics des 14 derniers jours, puis les abonnés, et les écrit à mesure : une page en panne ne coûte pas ce qui précède. À la fin, `compact_creator_readings()` (`sql/042`) retire les relevés identiques à leurs deux voisins : les courbes ne bougent pas, l'onglet charge moins de la moitié des lignes. Un post publié n'est jamais rétrogradé en « supprimé ».

## Appels externes
- **Edge Function `creator-refresh`** : relance `creator-sync.yml` par l'API GitHub. Le jeton reste côté Supabase (ADR-56).
- **API GraphQL de Buffer** et **pages publiques TikTok et YouTube** : côté pipeline uniquement, sans authentification pour les secondes.
- **Presse-papiers** du navigateur : rien n'est envoyé à un service.

## Dépendances
- **Onglets** : `brief` (mène ici, avec les mêmes calculs) ; `sante` (quand un relevé échoue) ; Mes jeux et la Médiathèque pour leurs licences.
- **Pipelines** : `creator_sync` ; les flux d'actualité jeux et anime pour les idées.
- **Variables d'env / secrets** : `BUFFER_API_KEY`, `SUPABASE_URL`, `SUPABASE_SERVICE_KEY` (GitHub Actions) ; `GITHUB_DISPATCH_TOKEN` (Supabase).

## États & edge cases
- **Aucun épisode** : l'onglet le dit et explique quand il se remplit.
- **Base muette** : l'onglet laisse la place à « La base n'a pas répondu », avec « Réessayer ».
- **Compteurs publics ou abonnés en panne** : l'onglet s'affiche, et « Lecture incomplète », sous le titre, nomme ce qui manque, avec « Réessayer ».
- **Collecte arrêtée** : dite sous le titre ; le bandeau commun des pannes ne la répète pas. Les jours d'après restent vides, et la semaine comparée s'arrête au dernier jour relevé en entier.
- **Buffer ne relit plus ses posts** : les compteurs publics continuent ; Instagram, que Buffer est seul à lire, garde la date de ses chiffres et sort de la semaine comparée. S'il refuse la clé ou ne répond pas, la collecte est arrêtée.
- **Refus de Buffer inconnu** : montré tel quel, sans conseil.
- **Post parti sans relevé** : « en ligne », et un tiret plutôt que « 0 vue ». Relevé antérieur à la publication, ou tombé à zéro après de vrais chiffres : ignoré.
- **Post reprogrammé** : après un échec ou une suppression, le nouveau remplace l'ancien. Après un post non diffusé, il ne le remplace qu'à sa sortie.
- **Post sans relevé après J+1** : jugé sur le dernier connu, le détail le dit.
- **Post relevé pour la première fois plus de 36 h après sa sortie** (les premiers épisodes, sortis avant la collecte) : ses vues à J+1 sont inconnues, il n'a pas de verdict. Sa courbe commence à ce relevé, et il ne compte ni dans les rangs ni dans les médianes des jours d'avant.
- **Moins de trois posts diffusés sur un réseau** : seul un post à zéro vue est « non diffusé ». **Moins de trois épisodes précédents** : ni médiane ni moitié centrale. **Moins de cinq courbes** : pas de plafond d'échelle.
- **Abonnés** : un tiret pour Instagram, qui les cache ; si une page est bloquée, le dernier nombre lu reste.
- **Pages publiques muettes** : l'onglet les attend deux minutes au plus, puis se recharge.
- **Relevé lancé pendant un autre** : un seul tourne à la fois, le suivant attend. Une sonde ratée n'interrompt pas l'attente ; recharger la page l'oublie, la collecte continue.
- **Retour dans l'onglet** : pendant dix minutes, le tri et les listes dépliées sont repris ; le filtre et l'épisode ouvert aussi, sauf si le Brief vise autre chose.
- **Longue absence** (deux heures, ou une demi-heure si le jour a changé) : au retour, tout le cockpit se recharge.
- **Post sorti depuis moins de cinq minutes** : pas encore de relevé automatique, le temps que Buffer le publie.
- **Stockage local indisponible** : le délai d'une demi-heure est tenu en mémoire.
- **Actualité injoignable** : la section des idées le dit, avec « Réessayer ». Titres rendus en texte, liens hors http(s) neutralisés.
- **Copie refusée** : l'onglet dit que rien n'est copié, et pourquoi.

## Limitations connues / TODO
- [ ] Buffer relit chaque réseau une fois par jour : Instagram a jusqu'à 24 h de retard sur l'appli. Passé 40 jours, un post n'est plus relu et garde ses derniers chiffres.
- [ ] Pas d'abonnés Instagram.
- [ ] Seuils calibrés sur novembre 2026 : poussé dès 600 vues à J+1 sur TikTok et YouTube, 800 sur Instagram ; non diffusé sous 10 % de la médiane des 14 derniers posts diffusés ; décollage à +30, +100 et +50 % le deuxième jour, et au moins la moitié du seuil. À revoir quand la chaîne grandit.
- [ ] Le relevé automatique ne part qu'à l'ouverture de l'onglet.
- [ ] L'onglet lit 400 jours de relevés bruts, une lecture qui grossit d'environ 5 700 lignes par mois. Une vue SQL gardant les 32 derniers jours, les 8 premiers jours de chaque post et son dernier relevé d'avant ces 32 jours en couperait plus de la moitié sur un an. Au bout d'un an environ, un post trop vieux pour être lu sort du total des vues.
- [ ] Idées d'épisodes : recherche par mot entier dans les titres ; les sorties à venir n'y sont pas.
- [ ] La recette de la chaîne et la liste des épisodes en format 2 sont écrites dans le code du prompt : à tenir à jour quand la chaîne en change.
- [ ] Le sujet court d'un épisode est deviné d'après son titre anglais.
- [ ] Le nombre de pages publiques illisibles n'est que dans le journal du pipeline.

## Dernière MAJ
2026-12-27 : les relevés qui se répètent sont retirés, 8 878 lignes sur 14 719 ; courbes inchangées.
2026-12-27 : le dernier épisode n'est comparé que sur les réseaux déjà relevés ; un relevé refusé dit pourquoi, au bout de trente secondes au plus ; l'écart d'abonnés dit son nombre de jours.
2026-12-23 : **refonte (ADR-69).** Une phrase et des voyants cliquables au lieu de trois alertes empilées ; un enregistreur à trois pistes et la grille des verdicts sur verre noir ; la fiche en dessous, dans l'ordre des gestes. Ajoutés : la place du dernier épisode dans le premier écran, la comparaison d'une semaine à l'autre, le détail d'un épisode en panneau, les refus de Buffer traduits avec le geste qui les débloque, la relance proposée quand les chiffres sont figés, un sujet propre à chaque épisode. Un jour que les relevés n'ont pas atteint n'est plus compté comme un jour à zéro, un post relevé trop tard n'a plus de verdict, et une table annexe en panne ne ferme plus l'onglet. Retirés : les tuiles par réseau et leur part des vues, la courbe de quinze jours, la frise horizontale de la programmation, devenue un tableau, le mode démo ; « Copier le prompt » quitte l'en-tête.

2026-11-24 : verdicts à J+1, alertes de diffusion, posts à republier, démarrage face à la médiane, franchises, idées d'épisodes, relevé automatique à l'ouverture, huit collectes par jour. Avant : voir l'historique git de ce fichier.
