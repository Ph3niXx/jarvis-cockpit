# Brief du jour

> Écran d'atterrissage : un poste de pilotage (chaîne, Jobs, ce soir, agenda des sorties, miroir de la veille), puis la synthèse IA entière, la dernière sélection datée et les signaux de la semaine.

## Scope
mixte

## Finalité fonctionnelle
C'est le premier écran à l'ouverture du cockpit (route `"brief"`, panel par défaut de [app.jsx](cockpit/app.jsx)) et le seul ouvert tous les jours (272 ouvertures en 90 jours). L'usage réel l'a montré : on y atterrit, puis on part vers la chaîne Once Upon a Nerd (53 départs sur 30 jours), Jobs Radar (8) ou la Médiathèque (2). Le Brief porte donc d'abord un **poste de pilotage** qui résume ces trois univers en cartes cliquables, puis la veille IA : **synthèse** du dernier brief valide (paragraphe entier et liste « Ce qui change pour toi »), **dernière sélection** raisonnée, datée, et **signaux de la semaine** avec leur courbe sur huit semaines. Toute mention de temps (« d'hier », « cette semaine », une heure) vient de la date portée par la donnée : le brief n'arrive pas à heure fixe (GitHub retarde le pipeline de plusieurs heures), et l'écran n'en promet aucune.

## Parcours utilisateur
1. À l'ouverture du cockpit, le Brief du jour s'affiche par défaut ; le poste de pilotage se remplit un instant après, sans retarder la page.
2. Coup d'œil au poste de pilotage, en tête de page. La carte Chaîne dit comment l'épisode d'hier démarre sur chaque réseau (vues à J+1, au-dessus, dans la norme ou en dessous des épisodes précédents), signale ce qui cloche (publication en échec, post supprimé, réseau resté à 0 vue) et jusqu'à quand des posts sont programmés. La carte Jobs Radar compte les offres à trancher depuis la dernière visite de l'onglet et les candidatures restées sans nouvelle. À partir de 17 h, la carte Ce soir reprend la proposition de la Médiathèque. L'agenda aligne les prochaines sorties (épisodes, premières, films, jeux) avec leur compte à rebours. Le miroir de la veille se déplie d'un clic. Un clic sur une carte ouvre l'onglet concerné ; une carte sans rien à dire n'apparaît pas.
3. Lecture de la synthèse : le sur-titre dit de quel jour elle date (« Synthèse du jour », « Brief d'hier ») et combien d'articles elle couvre ; le titre est la date du brief ; le paragraphe est affiché en entier, suivi de la liste « Ce qui change pour toi ». Si le dernier brief a échoué, la synthèse précédente est servie et le sur-titre le dit. Sur téléphone, la synthèse se replie après six lignes derrière « Lire toute la synthèse ».
4. Option : clic sur **Lecture audio** pour entendre la synthèse et sa liste en français, mains libres.
5. Lecture de la sélection : le bloc dit de quand elle date (« Sélection d'hier · la nouvelle arrive dans la journée »). Un clic sur une carte ou sur son titre ouvre l'article dans un nouvel onglet et la marque lue ; pouce haut ou pouce bas, avec le motif du rejet.
6. Quand toute la sélection est lue, le bloc laisse place à « Tu as lu toute la sélection d'hier. », avec « Revoir la sélection » et « Parcourir la veille ».
7. Scan des signaux de la semaine : nouveaux d'abord, puis en hausse, chacun avec sa courbe sur huit semaines et son écart à la semaine précédente.
8. Bouton « Tout marqué lu » pour valider la sélection d'un coup ; un bandeau confirme et propose « Annuler » pendant six secondes.
9. Quand le format plein prend trop de place, le bouton « Compact » du hero le réduit (trois lignes de synthèse) ; la préférence est conservée, « Plein » la rétablit.
10. En visite récurrente (moins de 18 h après la précédente) avec des articles nouveaux, le titre devient « N nouveautés depuis X h », leurs titres sont listés et la synthèse complète reste derrière « Voir la synthèse complète ».

## Fonctionnalités
- **Poste de pilotage** : en tête de page, dans les deux vues, une rangée de cartes qui résume ce qu'on vient chercher après l'atterrissage : la chaîne, Jobs Radar, la soirée, les sorties à venir et le miroir de la veille. Il se remplit juste après l'affichage, sans le retarder ; une carte dont la source est vide ou injoignable ne s'affiche pas, et chaque carte ouvre son onglet d'un clic.
- **Carte Chaîne** : l'épisode publié depuis au moins douze heures (« celui d'hier »), réseau par réseau : ses vues à J+1 (ou « en N h » tant que la journée n'est pas écoulée), un verdict face aux trois épisodes précédents (au-dessus, dans la norme, en dessous) et le statut des posts non publiés. Dessous, les alertes en cours sur trois jours (publication en échec, post supprimé de Buffer, réseau resté à 0 vue, collecte arrêtée) et le stock de posts programmés, avec la date du dernier ; une alerte prévient quand il reste deux jours ou moins.
- **Carte Jobs Radar** : le nombre d'offres à trancher (score de 7 et plus, arrivées depuis la dernière visite de l'onglet, sept jours au plus), les candidatures sans nouvelle depuis plus de 30 jours et la date du dernier scan. Rien à trancher ni à relancer : la carte disparaît.
- **Carte Ce soir** : à partir de 17 h et jusqu'à 2 h, la proposition de la Médiathèque (ce qui vient de sortir, ce qu'il faut reprendre, de quoi sortir du lot), avec l'épisode suivant et sa durée, pour le temps disponible choisi ce soir-là dans la Médiathèque.
- **Agenda des sorties** : une seule frise jeux, anime, films et séries, triée par date d'événement, avec compte à rebours (« demain 18:30 », « dans 17 j ») : prochains épisodes, premières, films et jeux des licences suivies. Seules les dates connues au jour près y entrent ; une licence mise de côté ou plus suivie n'y apparaît pas. Elle remplace les deux anciens encarts de sorties, qui filtraient sur la date de détection et restaient vides.
- **Miroir de la veille** : le dernier miroir du soir, replié sur sa première phrase, se déplie d'un clic et mène au Miroir du soir. Il n'apparaît pas quand le miroir est le texte « Journée silencieuse » ou qu'il a plus de deux jours.
- **Synthèse du brief** : le paragraphe de synthèse du dernier brief, en entier, suivi de la liste « Ce qui change pour toi », chapeau en gras pour chaque point. Le titre est la date du brief, le sur-titre dit s'il s'agit du brief du jour ou d'hier, combien d'articles il couvre et son temps de lecture réel. Sur téléphone et en format compact, la synthèse se replie derrière « Lire toute la synthèse ».
- **Brief en échec** : un brief que la génération a raté (service saturé) n'est jamais affiché comme synthèse ; le Brief sert le dernier brief valide et le dit (« le brief du mardi 24 novembre a échoué »).
- **Dernière sélection, datée** : les articles choisis pour toi, avec leur « pourquoi toi », leur confiance, leur source et leurs tags. Le matin, c'est la sélection d'hier, annoncée comme telle avec « la nouvelle arrive dans la journée » ; après 18 h sans nouvelle sélection, l'écran le constate au lieu de promettre. Sans sélection récente, les derniers articles arrivés, sans score. Un clic sur une carte ou sur son titre ouvre l'article et le replie en une ligne ; un clic droit le repasse en non lu.
- **Vote sur la sélection** : deux boutons pouce haut et pouce bas sur chaque article choisi. Le pouce bas demande pourquoi (déjà vu, pas mon sujet, trop superficiel, rien d'actionnable), parce qu'un rejet sans motif n'apprend presque rien. Le vote est rattaché au jour de la sélection votée et réécrit les règles de sélection des jours suivants.
- **État « à jour »** : seulement quand une sélection existe et qu'elle est entièrement lue, le bloc laisse place à « Tu as lu toute la sélection d'hier. », avec « Revoir la sélection » et « Parcourir la veille ». Plus d'idées de démonstration.
- **Signaux de la semaine** : les quatre signaux de la semaine la plus récente, nouveaux d'abord puis en hausse, chacun avec son nombre de mentions, sa courbe sur huit semaines (point final creux tant que la semaine est en cours) et son écart réel à la semaine précédente. Le compteur du hero ne compte que cette semaine-là.
- **Filtre global « Récent · 24h »** : un bouton qui ne montre que ce qui a changé. Il n'apparaît que sur le Brief et les flux de veille, en bas à gauche du contenu sur ordinateur et dans la bande du haut sur téléphone. Il ne s'active jamais tout seul : seul un clic le change, et ce choix est gardé d'une visite à l'autre, sans expiration. Sur le Brief, il garde visibles les articles de moins de 24 heures et la dernière sélection tant qu'elle n'est pas lue ; il ne masque plus les signaux de la semaine, qui gardent leur courbe. Une ligne sous le hero rappelle que le filtre est actif, avec « Voir tout ».
- **En-tête sur téléphone** : l'en-tête de la page (semaine, titre, date, lecture audio, tout marquer lu) passe sur deux lignes au lieu de déborder.
- **Mode « nouveautés »** : si la dernière visite remonte à moins de 18 h et qu'au moins un nouvel article est arrivé, le titre devient « N nouveautés depuis X h » et liste les premiers articles non vus ; le bouton principal descend sur la sélection, la synthèse complète reste derrière « Voir la synthèse complète ».
- **Lecture audio** : un bouton qui lit le titre, la synthèse et sa liste à voix haute en français, avec une estimation de la durée d'écoute.
- **À lire** : en colonne de droite du hero, le nombre d'articles non lus de la dernière journée arrivée (« articles d'hier non lus »), les signaux à regarder de la semaine, et l'heure réelle d'arrivée du dernier brief (« Dernier brief reçu hier à 17:59 »), à la place de l'ancienne promesse d'un brief à 06:00.
- **Vue Morning Card** : un sélecteur « Morning Card / Brief complet », mémorisé, réduit la page à deux choses numérotées au plus (l'article en tête de sélection et le signal qui monte), chacune avec un seul bouton. Le poste de pilotage reste au-dessus.
- **Tout marquer lu** : un bouton qui marque la sélection lue d'un coup ; un bandeau propose « Annuler » pendant six secondes.
- **Format compact ou plein** : une pastille « Compact / Plein » en haut à droite du hero réduit la synthèse à trois lignes, la liste derrière son bouton ; le choix est mémorisé d'une visite à l'autre.
- **Signature du brief** : en pied de page, le modèle qui rédige le brief quotidien (Gemini Flash-Lite).
- **Série de lecture** : le compteur de jours de veille du pied de barre latérale compte les jours de l'utilisateur, une lecture après minuit comptant pour le jour même ; à zéro, il affiche un message d'amorçage plutôt que « 0 j ».

## Front — structure UI
Fichier : [cockpit/home.jsx](cockpit/home.jsx), monté par le router d'[app.jsx](cockpit/app.jsx). Styles propres au Brief dans [cockpit/styles-brief.css](cockpit/styles-brief.css), chargé juste après `styles.css` (les classes historiques `.hero`, `.top-card`, `.sig-card` restent dans `styles.css`).

Ordre de la page et classes-racines :
- `.home` (wrapper, reçoit `data-theme-vibe={theme.id}`)
- `.ph` : en-tête (semaine, titre, date, Lecture audio, Tout marqué lu)
- `.pilot > .pilot-grid > .pilot-card.pilot-card--{channel,jobs,tonight,agenda,mirror}` : poste de pilotage. Grille `auto-fit` de cartes de 260 px minimum ; le miroir (`<details>` natif) occupe toute la largeur. Liseré coloré à gauche par carte, rouge `--alert` quand la carte porte une alerte (`.is-alert`).
- `.home-toggle` : bascule Morning Card / Brief complet (sous le poste de pilotage, qui reste visible dans les deux vues)
- `.hero > .hero-frame` (`.hero-col-main` / `.hero-col-side`) ; la synthèse vit dans `.brief-synth` (`.brief-synth-body` + `.brief-points` + bouton `.brief-synth-more`)
- `#brief-selection.brief-anchor` : ancre du bloc sélection (cible des boutons « Lire la sélection » et « Voir la sélection », qui menaient à l'onglet Top du jour), `scroll-margin-top` pour l'en-tête collant
- `.block` + `.top-grid` : la sélection ; `.block--zero` pour l'état « à jour »
- `.block` + `.sig-grid.sig-grid--wide` : quatre signaux sur toute la largeur (le bloc à deux colonnes Signaux + Radar a disparu)

L'identifiant de route est `"brief"` (URL hash `#brief`). Les données de la veille sont chargées avant le montage ; le poste de pilotage, lui, est chargé APRÈS (`useBriefPilot`), carte par carte, pour ne jamais retarder l'atterrissage.

**Repli mobile (sous 760 px).** Le poste de pilotage passe en une colonne (marges de 18 px, cibles tactiles de 36 à 44 px), avant le hero. Dans le hero, la synthèse se replie après six lignes et la liste « Ce qui change pour toi » passe derrière « Lire toute la synthèse · N points » (`.brief-synth.is-long:not(.is-open)`). Les deux blocs qui suivent passent par `PanelSection` (`cockpit/components-mobile.jsx`) et se replient en `<details>` natif, fermés par défaut : **Sélection** (résumé daté en court : « d'hier · 3 articles », le titre du bloc n'étant pas rendu sous 760 px) et **Signaux faibles** (« 4 signaux · S48 »). Aucun n'est épinglé, décision éditoriale à revoir si l'usage la contredit. L'état « à jour » ne passe pas par `PanelSection` : c'est un remplacement complet du bloc. Au-dessus de 760 px, `PanelSection` est un passe-plat exact (ADR-46).

**Accessibilité.** Chaque carte du poste a un bouton « Ouvrir » étiqueté (le clic sur la carte entière est un raccourci souris) ; chaque ligne de l'agenda est un bouton dont l'étiquette dit titre, date et destination ; le titre d'un article de la sélection est un vrai lien (`target=_blank`, `rel=noopener noreferrer`), atteignable au clavier ; les courbes des signaux portent un `aria-label` avec leurs valeurs.

## Front — fonctions JS
| Fonction | Rôle | Fichier/ligne |
|----------|------|---------------|
Les fonctions pures (`build*`, `pilot*`) sont dans [cockpit/lib/data-loader.js](cockpit/lib/data-loader.js) et exposées sur `window.cockpitDataLoader` : testées sous node par [tests/test_home_view.mjs](tests/test_home_view.mjs), avec des jeux d'essai à la forme réelle de la base.

| Fonction | Rôle | Fichier |
|----------|------|---------|
| `Home({ theme, data, onNavigate, recentOnly, setRecentOnly })` | Composant racine : en-tête, poste de pilotage, bascule Morning Card, hero, sélection, signaux | home.jsx |
| `BriefPilot` / `useBriefPilot()` | Poste de pilotage : lance les cinq chargeurs après le montage, construit chaque carte dès que sa source répond, n'affiche que les cartes non vides ; `pilot_card_opened` au clic | home.jsx |
| `BriefPilotCard`, `BriefPilotChannel`, `BriefPilotJobs`, `BriefPilotTonight`, `BriefPilotAgenda`, `BriefPilotMirror` | Coquille commune (clic sur la carte et bouton « Ouvrir ») et les cinq cartes. Le miroir passe par DOMPurify (`p`, `strong`, `em`, `br`, aucun attribut) et retombe sur du texte si le filtre manque | home.jsx |
| `briefJobsLastVisit()`, `briefTonightBudget(now)` | Lisent la dernière visite de l'onglet Jobs (clé `jobs-last-visit`, millisecondes ou ISO) et le temps disponible du soir choisi dans la Médiathèque (clé `mdt.tonightBudget`, même règle de soirée avant 2 h) | home.jsx |
| `BriefSynthesis({ macro, open, onToggle, collapsible })` | Paragraphe entier + liste « Ce qui change pour toi », rendue en texte | home.jsx |
| `BriefSparkline({ values, trend, partial })` | Courbe hebdomadaire d'un signal ; ne trace rien sous deux points ; point final creux pour la semaine en cours. Nom propre au Brief : un second `Sparkline` global (onglet Forme) écrasait l'ancien | home.jsx |
| `SignalCard({ signal, rank })` | Carte signal : rang, badge, nombre de mentions daté, courbe, écart à S-1 ; `data-recent="1"` pour la semaine en cours (visible sous le filtre « Récent ») | home.jsx |
| `AudioBriefChip({ macro })` | Lecture Web Speech (fr-FR) du titre, de la synthèse et de la liste ; durée estimée à 150 mots par minute | home.jsx |
| `MorningCard({ items, onNavigate })` | Vue Morning Card ; un lien d'article n'est ouvert que s'il est en http(s) | home.jsx |
| `bootTier1()` | Neuf lectures en parallèle avant le montage (les deux encarts de sorties en sont sortis) ; expose `selection` en plus de `macro`, `top`, `signals`, `stats` | data-loader.js |
| `loadArticlesToday()` | Articles du jour UTC ; s'il n'y en a pas encore, ceux de la dernière journée disponible (14 jours au plus) | data-loader.js |
| `loadDailyPicks()` | Sélection sur les deux derniers jours, tri décroissant, réduite à la date la plus récente | data-loader.js |
| `loadDailyBrief()` / `isBriefError(html)` | Cinq dernières lignes ; rend la dernière valide, avec `failed_dates` pour les ratés plus récents ; `all_failed` si aucune ne l'est | data-loader.js |
| `loadSignals()` | Huit dernières semaines de `signal_tracking` (`term, week_start, mention_count, trend, sources`), au lieu d'un top 60 toutes semaines confondues | data-loader.js |
| `buildMacro(articles, brief, now)` / `extractBriefPoints(html)` | Titre = h1/h2 s'il existe, sinon date du brief ; paragraphe `macro-text` entier ; liste `user-list` en `{ lead, text }` (gras Markdown ou `strong`) ; temps de lecture à 230 mots par minute sur le texte affiché ; compteur = `article_count` du brief ; `dateline` et `failed_note` | data-loader.js |
| `buildSelection(picks, now)` | Libellé (« Sélection du jour », « d'hier », « du lundi 23 novembre ») et note (« la nouvelle arrive dans la journée » avant 18 h, constat après) | data-loader.js |
| `buildTop(articles, picks)` | Cartes de la sélection (avec `pick_date`, utilisé par le vote) ; repli sur les trois derniers articles sans score. La branche du report « 3 jours » est retirée | data-loader.js |
| `buildSignals(rows, now)` | Signaux de la semaine la plus récente : historique sur 8 lundis (0 sans mention), écart à S-1, tri nouveau > en hausse > volume, `current` / `partial` | data-loader.js |
| `buildSignalsWeek(rows, now)` | En-tête de section daté (« S48 », « cette semaine » ou « semaine du … ») | data-loader.js |
| `buildStats(articles, signals, brief, now)` | Non lus de la dernière journée, libellé du jour (`articles_label`), signaux en hausse de la dernière semaine, série de lecture, heure réelle du dernier brief (`brief_received`) | data-loader.js |
| `buildMorningCard(data)` | L'article en tête de sélection et le premier signal nouveau ou en hausse | data-loader.js |
| `computeStreak(now)` | Série de jours de lecture, en jours civils LOCAUX (`localDayIso`) | data-loader.js |
| `loadPilotChannel()` / `buildPilotChannel(posts, now)` | Posts dus sur 5 jours et à venir, avec épisode et relevés embarqués ; verdict de l'épisode publié depuis 12 h (J+1 interpolé, médiane des 3 précédents, seuils 1,3 et 0,7), alertes sur 3 jours, stock programmé | data-loader.js |
| `loadPilotJobs(since)` / `buildPilotJobs(raw, now)` | Deux comptages HEAD `Prefer: count=exact` (zone « À décider » arrivée depuis la visite, candidatures de plus de 30 jours sans relance) et dernier scan | data-loader.js |
| `loadPilotMedia()` / `buildPilotTonight(media, now, budget)` | Les trois tables de la Médiathèque par ses chargeurs mémoïsés ; cartes assemblées comme dans l'onglet, puis `mdtView.pickTonight` et `mdtView.tonightHeadline` ; à partir de 17 h | data-loader.js |
| `loadPilotReleases()` / `buildPilotAgenda(src, now)` / `pilotDayPrecise(iso, hint)` | Sorties à venir (médias et jeux, licence et précision embarquées) ; frise triée, dédoublonnée par entrée et par jour, dates au jour près seulement, 180 jours, 6 lignes | data-loader.js |
| `loadPilotMirror()` / `buildPilotMirror(row, now)` | Dernier miroir ; masqué s'il est le gabarit « Journée silencieuse » ou a plus de deux jours | data-loader.js |
| `onceRetry(key, loader)`, `countRows(table, qs)`, `parseContentRange(v)` | Mémoïsation qui ne garde pas un échec ; comptage sans charger de lignes | data-loader.js |

## Back — sources de données

Lectures avant le montage :

| Table | Colonnes lues | Volumétrie |
|-------|--------------|------------|
| `articles` | toutes | jusqu'à 100 lignes : la journée du jour, ou la dernière disponible |
| `daily_briefs` | `date, brief_html, article_count, created_at` | 5 lignes lues, une servie (la dernière valide) |
| `daily_picks` (+ `articles` embarqué) | `pick_date, rank, why, confidence, created_at` | 2 ou 3 lignes : la sélection la plus récente des deux derniers jours |
| `signal_tracking` | `term, week_start, mention_count, trend, sources` | ~210 lignes (8 semaines). La table n'a ni `history`, ni `delta`, ni `category`, ni `context` |
| `article_feedback` | `article_id, verdict, reason` | 200 derniers votes, pour l'état des boutons |

Lectures du poste de pilotage, après le montage :

| Table | Colonnes lues | Volumétrie |
|-------|--------------|------------|
| `creator_posts` (+ `creator_episodes`, `creator_post_readings`, `creator_public_readings` embarqués) | `post_id, episode, network, status, due_at, sent_at, error, updated_at` ; épisode `number, title` ; relevés `read_at, views` | posts dus depuis 5 jours et à venir (~45) et leurs seuls relevés (quelques centaines), contre plus de 7 000 relevés pour l'onglet |
| `jobs` | aucune ligne : deux comptages | 2 requêtes HEAD |
| `job_scans` | `scan_date, raw_count, hot_leads_count` | 1 ligne |
| `media_franchises`, `media_entries`, `media_progress` | toutes (chargeurs de l'onglet Médiathèque, partagés) | ~60, ~250 et ~180 lignes |
| `media_releases` | `id, franchise_id, entry_id, event_type, title, event_date` | événements datés d'hier ou plus tard, 60 au plus |
| `game_releases` (+ `game_titles`, `game_franchises` embarqués) | `id, franchise_id, title_id, event_type, title, event_date` ; `name, release_precision` ; `watched` | événements datés d'hier ou plus tard, 60 au plus |
| `daily_mirror` | `mirror_date, summary_html, generated_at` | 1 ligne |

Une seule écriture part du Brief : le vote sur la sélection (`article_feedback`, `pick_date` = jour de la sélection votée). Les deux écritures de l'ancien encart Jeux (acquitter, ne plus suivre) vivent désormais dans l'onglet Mes jeux (id `gaming`) seul.

## Bandeau de santé des pipelines

Depuis le 2026-08-17, le Brief affiche **toutes** les pannes de pipeline, pas
seulement celles de son domaine. Les autres onglets gardent le filtrage par
`pipeline_health.panels`.

La raison est un cercle vicieux constaté à l'audit du 2026-08-15 : une alerte
n'atteignait que l'onglet propriétaire du pipeline en panne — c'est-à-dire
exactement l'onglet que la panne avait fait déserter. `strava_sync` et
`withings_sync` alertaient sur `perf` (0 ouverture en 30 jours), `weekly_analysis`
sur `recos` et `challenges` (0 ouverture depuis le 28 avril). L'onglet meurt
parce que la donnée est morte, et l'explication reste enfermée dans l'onglet mort.

Le Brief étant le point de passage quotidien, il porte désormais l'alerte. Le
bandeau reste non-dismissible et disparaît de lui-même quand le pipeline repart.
Canal jumeau hors cockpit : `pipeline_health` tient à jour une issue GitHub
unique (voir ADR-38).

Depuis le 2026-11-24 (ADR-68), le bandeau ne lit que les statuts `failing` et
`stale` (`PipelineHealthBanner`, `cockpit/app.jsx`). Deux statuts n'y figurent
donc pas : `degraded` (dernier run rouge, mais donnée mesurée encore fraîche,
le cas de `daily_digest` dont le run sortait rouge pour un flux muet ou le mail
alors que les articles du jour étaient en base) et `paused` (brique mise en
pause, comme Strava). Ils restent visibles dans l'onglet Santé, avec leur cause
et leur geste.

### Forme : un relevé, pas une pile de bandeaux (2026-08-19)

Porter toutes les pannes sur le Brief a produit son propre effet de bord : six
pannes simultanées donnaient six bandeaux pleine largeur sur fond rouge, chacun
répétant la même phrase (« Ce que tu vois ici est figé »), le lien « voir le
run » passant sous le bouton flottant `.recent-toggle`. Illisible, et quand tout
est rouge plus rien ne l'est.

Le bandeau est désormais une bande unique en tête de `<main>`, calée sur la
même marge que `.ph` :

- **Titre** — compteur en accent (`N sources figées`) : c'est le seul endroit
  qui crie. Laissé court et aligné à gauche parce que `.recent-toggle`
  (`position: fixed`, top 14 / right 60) survolait les ~46 premiers pixels.
  Depuis le 2026-11-24, le bouton est en bas à gauche du contenu
  (`bottom: 16px`) et ne recouvre plus la bande.
- **Chapeau** — la phrase d'explication, dite une fois au lieu de N.
- **Relevé** — une ligne par pipeline, en colonnes alignées : pastille de
  statut, nom, cause en deux mots (`sync en échec` / `run à vide`), âge en
  mono à chiffres tabulaires, lien vers le run en icône. L'œil compare les
  âges verticalement au lieu de relire N phrases.

Tri par **fraîcheur croissante** : la panne la plus récente en haut, c'est la
seule encore actionnable. À âge affiché égal, la panne franche passe devant le
run à vide. La couleur suit deux axes séparés — la teinte dit la nature (rouge
`--alert` pour `failing`, ambre `--neutral` pour `stale`, comme la pastille), la
graisse dit la fraîcheur (< 7 jours). Une source morte depuis 118 jours reste
présente et grise : c'est une décision déjà prise, pas une urgence du jour.

Non-dismissibilité inchangée — aucun repli, aucun état persisté : la bande est
seulement passée de ~340 px de rouge à ~200 px de papier.

## Back — pipelines qui alimentent

- **Daily pipeline** ([main.py](main.py)) — GitHub Actions cron quotidien `23 3 * * *` (03:23 UTC, depuis le 2026-11-24 ; avant : `0 6 * * *`) ([daily_digest.yml](.github/workflows/daily_digest.yml)), dix étapes dans cet ordre :
  - Fetch RSS puis sauvegarde des `articles` AVANT tout appel Gemini (`save_to_supabase`)
  - Compteurs du wiki et `signal_tracking` de la semaine ISO en cours, recalculés depuis `articles` en mot entier (`refresh_week_signals`)
  - `generate_brief()` via Gemini 2.5 Flash-Lite → `daily_briefs`. **Nouvelles tentatives** sur 429 et 5xx : trois, après 5, 15 puis 45 s (ou l'attente demandée par Gemini, plafonnée à 60 s), plus aucun appel après 9 min de run. Le « retry 4× » et le `_fallback_brief_html()` décrits ici jusqu'au 2026-11-24 n'ont jamais existé.
  - **Un brief en échec n'est plus enregistré** : il faut du HTML d'au moins 500 caractères qui ne soit pas un message d'erreur. Sinon rien n'est écrit, un avertissement sort sur le run, et le dernier brief valide reste affiché. Les briefs « Erreur de génération » déjà en base (17 sur les 90 jours avant le 2026-11-24) restent écartés par le front.
  - **Horaire réel** : l'ancien cron de 06:00 UTC démarrait avec 7 à 9 h de retard en novembre 2026 (articles, brief et sélection entre 14 h et 19 h UTC). Le nouveau créneau de 03:23 UTC est fait pour être moins retardé, sans garantie. D'où la dernière journée disponible, datée, au lieu du « jour UTC ».
  - `veille_picks` (sélection) démarre à la fin de chaque run de ce pipeline (workflow_run), et non plus à heure fixe.
- **Sources du poste de pilotage** : `creator-sync` (posts et relevés de la chaîne), la routine distante Jobs Radar (offres et scans, lundi, mercredi et vendredi), `anime_tracker_sync` et `tmdb_tracker_sync` (épisodes, premières et `media_releases`), `igdb_tracker_sync` (`game_releases`), la routine distante du Miroir du soir (`daily_mirror`, vers 19 h UTC). Une source arrêtée vide sa carte ou la fige ; la carte Chaîne le dit quand la dernière collecte a plus de 36 h.
- **Tracker jeux** ([igdb_tracker_sync.py](pipelines/igdb_tracker_sync.py), cron quotidien 08:30 UTC via [igdb-tracker-sync.yml](.github/workflows/igdb-tracker-sync.yml)) : quatre phases (seed bibliothèque Steam vers IGDB, refresh des licences suivies, diff vers `game_releases`, durée de jeu) ; nécessite `TWITCH_CLIENT_ID` / `TWITCH_CLIENT_SECRET`. En service depuis le 2026-08-13. Sans les secrets Twitch, l'agenda n'aurait aucun jeu.

## Appels externes
- **Supabase REST** via `q(table, query)` (`cockpit/lib/supabase.js`) : 9 lectures en parallèle avant le montage (`weekly_analysis` en est sortie le 2026-11-24, ADR-58 ; les deux encarts de sorties aussi), puis, après le montage, les lectures du poste de pilotage : une requête pour la chaîne (relevés embarqués), deux comptages HEAD `Prefer: count=exact` et une ligne de scan pour Jobs, les trois tables de la Médiathèque (mémoïsées, réutilisées par l'onglet), deux requêtes de sorties, une ligne de miroir. Un échec n'est pas mémoïsé (`onceRetry`) : le retour suivant sur le Brief réessaie.
- **DOMPurify** : filtre le résumé du miroir (`p`, `strong`, `em`, `br`, aucun attribut). S'il n'est pas chargé, le miroir est rendu en texte. La liste « Ce qui change pour toi » et la synthèse sont rendues en texte : aucune balise du brief n'atteint le DOM.
- **Web Speech API** native du navigateur, `window.speechSynthesis.speak(...)`, pour la lecture audio. Pas de clé, pas de réseau.
- **Gemini API** : appelée par le pipeline daily côté backend, jamais depuis le front.
- **localStorage** : `read-articles` (map `id → {ts}`, lue et écrite pour la série et le « marqué lu »), `home-view-mode`, `cockpit-hero-compact`, `cockpit-last-visit-ts`. Lues sans écriture : `jobs-last-visit` (posée par l'onglet Jobs : millisecondes ou date ISO ; repli sur 7 jours) et `mdt.tonightBudget` (temps disponible du soir, posé par la Médiathèque). La clé `snoozed-articles` n'est plus lue : le report de 3 jours est retiré.

## Dépendances
- **Onglets aval** : `creator` (carte Chaîne), `jobs` (carte Jobs Radar), `mediatheque` (carte Ce soir, lignes d'agenda des anime, films et séries), `gaming` (lignes d'agenda des jeux), `evening` (carte Miroir), `updates` (« Parcourir les N articles », « Toute la veille »), `signals` (« Voir tous », carte signal de la Morning Card). Les boutons qui menaient à `top` (« Lire les 3 incontournables », « Commencer la revue »), `week`, `radar` et `ideas` ont disparu : la sélection est descendue sur place, les autres blocs sont retirés. Les gestes de l'ancien encart Jeux (acquitter, ne plus suivre) vivent dans le rail « À venir » de l'onglet Mes jeux ([tab-gaming.md](tab-gaming.md)).
- **Onglets amont** : la carte Jobs lit la dernière visite posée par l'onglet Jobs ; la carte Ce soir lit le temps disponible choisi dans la Médiathèque et passe par ses fonctions de sélection (`mdtView.pickTonight`, `mdtView.tonightHeadline`, `cockpit/lib/mediatheque-view.js`).
- **Pipelines** : `daily_digest.yml` (obligatoire pour `articles`, `daily_briefs`, `signal_tracking`), `veille-picks` (sélection), `creator-sync`, la routine Jobs Radar, `anime-tracker-sync` et `tmdb-tracker-sync`, `igdb-tracker-sync.yml`, la routine du Miroir du soir (poste de pilotage).
- **Variables d'env / secrets** : aucune côté front. Pipeline backend requiert `GEMINI_API_KEY`, `SUPABASE_URL`, `SUPABASE_SERVICE_KEY` ; `GMAIL_*` est facultatif depuis le 2026-11-24 (sans lui, l'étape mail est sautée). Le tracker jeux requiert en plus `TWITCH_CLIENT_ID` / `TWITCH_CLIENT_SECRET` — posés le 2026-08-13 à 12h35 UTC, à la fois dans GitHub Actions (pipeline) et dans les secrets Supabase (Edge Function `igdb-proxy`) ([secrets.md](../secrets.md)).

## États & edge cases
- **Loading** : les lectures de la veille bloquent le montage (loader de la phase d'authentification, `cockpit/lib/auth.js`). Le poste de pilotage n'a pas d'état de chargement : ses cartes apparaissent une à une quand leur source répond.
- **Matin, avant l'arrivée du jour** : sélection et articles d'hier, annoncés comme tels (« Sélection d'hier · la nouvelle arrive dans la journée », « articles d'hier non lus »), synthèse d'hier sous « Brief d'hier ». Jamais d'état « à jour » sur une sélection vide.
- **Pas de synthèse** : titre « Pas encore de synthèse » et un texte qui renvoie vers la Veille IA, sans promettre d'heure. Cinq ratés d'affilée : « Synthèse indisponible ».
- **Brief raté** : le dernier brief valide est servi et le sur-titre ajoute « le brief du … a échoué ».
- **Pas de sélection sur deux jours** : les trois derniers articles arrivés, sans score ni vote, sous « Pas de sélection récente ». Aucun article sur deux semaines : une phrase le dit dans le bloc.
- **Sélection entièrement lue** : état « à jour », avec « Revoir la sélection ».
- **Signaux** : aucun sur huit semaines, une phrase le dit ; une seule semaine de données, pas de courbe (deux points au moins).
- **Poste de pilotage** : chaque carte se masque si sa source est vide, en erreur ou sans rien d'actionnable (Jobs sans offre ni relance, Ce soir avant 17 h ou sans proposition, Agenda sans date précise, Miroir « Journée silencieuse » ou de plus de deux jours). Toutes masquées : le poste disparaît, titre compris. En mode démonstration (`file://`, sans base), aucune carte.
- **Morning Card à une seule carte** : le sur-titre dit « Une chose à voir » ; sans aucune carte, la bascule n'apparaît pas.
- **Erreur réseau avant le montage** : chaque lecture retombe sur `[]` ou `null`, la page se monte avec ses états vides.
- **Speech API non supportée** : le bouton ne fait rien ; sans texte, il n'apparaît pas.
- **RLS** : toutes les tables exigent `authenticated`. Les comptages Jobs demandent un jeton frais (`sb.freshHeaders`) et passent par `sb.fetch` quand il existe.

## Limitations connues / TODO
- [ ] **Heure d'arrivée du brief** : le cron est passé à 03:23 UTC le 2026-11-24 (hors de la minute 0, que GitHub retarde le plus) ; reste à mesurer sur les runs suivants si le brief arrive le matin. Seul un déclenchement externe (workflow_dispatch depuis Supabase) donnerait une heure garantie. Hors du front. Le libellé de la sélection annonce encore « la nouvelle arrive dans la journée ».
- [ ] **Semaine des signaux en cours** : la tendance de `main.py` compare désormais aux mêmes jours de la semaine précédente, mais l'écart affiché sur la carte compare encore une semaine entamée à une semaine complète ; la carte le signale (« semaine en cours », point final creux).
- [x] ~~Un 503 Gemini n'est pas retenté~~ : `main.py` fait trois nouvelles tentatives depuis le 2026-11-24, et un brief en échec n'est plus enregistré.
- [ ] **Verdict de la chaîne** : la médiane porte sur trois épisodes au plus (ceux de la fenêtre de 5 jours) ; chaque réseau est bimodal (test initial ou poussé), le verdict reste une indication.
- [ ] **Dates d'agenda** : AniList complète un mois ou un jour inconnu par 01 ; une vraie première un 1er du mois (source AniList) est donc écartée avec les dates floues.
- [ ] **Pas de skeleton** pendant les lectures bloquantes ; l'utilisateur voit le loader d'authentification.
- [ ] **Série de lecture par appareil** : calculée sur le stockage du navigateur, elle diffère entre téléphone et ordinateur.
- [x] ~~Report d'un article (« Reporter 3 jours »)~~ : retiré le 2026-11-24, il ne reportait rien (la carte revenait au rechargement, l'article ne remontait jamais).
- [x] ~~Bouton « Garder » désactivé, bandeau « Ma semaine » sur des zéros, radar figé au 2026-04-04, idées de démonstration de l'état zéro~~ : retirés le 2026-11-24.
- [x] ~~Encarts de sorties Médiathèque et Jeux (non documenté pour le premier)~~ : remplacés le 2026-11-24 par l'agenda des sorties du poste de pilotage.

## Dernière MAJ
2026-11-24 : **filtre, santé et pipeline.** Le filtre « Récent · 24h » ne s'active plus tout seul, garde le choix sans expiration et ne s'affiche que sur le Brief et les flux de veille (en bas à gauche du contenu sur ordinateur, dans la bande du haut sur téléphone) ; il ne masque plus les cartes de signaux. En-tête sur deux lignes sous 760 px. Le bandeau de santé ignore les statuts `degraded` et `paused` (ADR-68). Côté pipeline : cron à 03:23 UTC, trois nouvelles tentatives Gemini, brief en échec jamais enregistré, mail facultatif (ADR-61) ; mention du « retry 4× + `_fallback_brief_html()` », jamais codé, retirée.

2026-11-24 : **poste de pilotage et Brief jamais vide.**
- Nouveau poste de pilotage en tête de page, chargé après le montage : cartes Chaîne (verdict J+1 de l'épisode d'hier par réseau, alertes sur 3 jours, stock programmé), Jobs Radar (offres à trancher depuis la dernière visite de l'onglet, candidatures sans nouvelle depuis 30 jours, dernier scan, par comptages sans charger d'offre), Ce soir (dès 17 h, proposition de la Médiathèque), Agenda des sorties (frise unique datée au jour, qui remplace les encarts Médiathèque et Jeux) et Miroir de la veille (replié, gabarit « Journée silencieuse » masqué). Télémétrie `pilot_card_opened`.
- Brief jamais vide : dernière sélection et dernière journée d'articles disponibles, datées à l'écran ; état « à jour » seulement sur une sélection existante et entièrement lue ; plus de promesse « 06:00 » (heure réelle du dernier brief).
- Hero fidèle : titre = date du brief (aucun brief n'a de h1/h2 : le titre était celui du dernier article inséré), paragraphe entier (coupé à 420 caractères jusqu'ici), liste « Ce qui change pour toi » rendue en texte, compteur et temps de lecture réels ; un brief « Erreur de génération » est écarté au profit du dernier valide, daté.
- Signaux de la semaine : 8 semaines lues au lieu d'un top 60 toutes semaines, historique et écart réels, tri nouveau puis en hausse, compteur sur la dernière semaine, courbe protégée sous deux points ; les signaux de la semaine en cours restent visibles sous le filtre « Récent · 24h ».
- Retirés : idées de démonstration de l'état zéro, bandeau « Ma semaine », « Reporter 3 jours » (bouton et branche du chargeur), bouton « Garder » désactivé, bloc « Radar compétences / prochain gap » (données figées au 2026-04-04), encarts de sorties par date de détection.
- Série de lecture comptée en jours locaux (une lecture à 00:30 comptait pour la veille). Vote rattaché au jour de la sélection votée.

2026-11-24 : **retrait de l'assistant local Jarvis et de l'analyse hebdo (ADR-57, ADR-58).** Les boutons « Demander à Jarvis » des cartes du Top et des cartes signal sont retirés. La Morning Card perd sa carte « Combler … » (elle menait à l'onglet Challenges, retiré) : deux cartes au plus, et le sur-titre compte les cartes réellement affichées. Le bouton du bloc « Prochain gap à combler » s'appelle « Ouvrir le radar » et mène au radar. Le pied de page ne garde que « Brief généré par Gemini Flash-Lite » ; le coût du mois et sa source `weekly_analysis` disparaissent, du Brief comme de la sidebar. `activity_briefs` ne figure plus dans les sources possibles du Brief.

2026-08-21 — **portage mobile (vague 1) : repli progressif sous 760 px.** Le hero et la vue Morning Card restent visibles ; Top du jour, Signaux faibles + Radar compétences et Ma semaine passent chacun par `PanelSection` (`cockpit/components-mobile.jsx`) et se replient en `<details>` natif fermé par défaut, avec un `hint` qui résume le contenu replié. Aucun des trois n'est épinglé — décision éditoriale, à revoir si l'usage la contredit. Au-dessus de 760 px, `PanelSection` ne change rien au DOM. Voir « Front — structure UI » et ADR-46.

2026-08-21 — **le hero date explicitement le brief quand il n'est pas celui du jour.** `loadDailyBrief()` n'avait aucun filtre de fraîcheur : elle prenait la dernière ligne de `daily_briefs` quel que soit son âge, si bien que du 18 au 21 août le Brief a affiché celui du 17 sous la date du jour, sans rien signaler — le bandeau de santé savait, le hero l'ignorait. La ligne complète (`date`, `article_count`, `created_at`) remonte désormais jusqu'au rendu, et un écart non nul produit une dateline (« Brief du lundi 17 août »). Même correction pour les formulations au présent non sourcées : les mentions de signaux dérivent de `week_start` au lieu d'un « cette semaine » codé en dur, et l'annonce du prochain brief tient compte de l'état du pipeline au lieu de promettre « demain 06:00 » alors qu'il est en panne depuis quatre jours. Cf. ADR-44 et ADR-45.

2026-08-13 (addendum, correction de dérive) — quatre affirmations de cette spec, exactes au moment où elles ont été écrites (secrets Twitch pas encore posés), ne l'étaient plus quelques heures plus tard le même jour : l'encart Jeux décrit comme vide/inactif, les secrets Twitch décrits comme non posés, l'encart décrit comme seul point de contact du tracker, et la sonde de survie du lot 1 décrite comme gouvernant encore le lancement du lot 2. Corrigées en « Parcours », « Fonctionnalités » (implicite via États & edge cases), « Dépendances », « États & edge cases » et le TODO correspondant (rouvert puis re-fermé avec l'état réel). Raison : secrets posés le jour même à 12h35 UTC, pipeline exécuté avec succès (451 titres, 86 rattachés Steam, 24 licences, 7 événements en attente), et le lot 2 lancé sans attendre l'échéance de la sonde — cf. ADR-35 dans `docs/architecture/decisions.md`.
2026-08-13 — encart Jeux vidéo (`GamesBriefCard`) ajouté au-dessus du hero, dans les deux vues (Morning Card et Brief complet) : jusqu'à 3 événements de licences suivies (annoncé / daté / sorti / annulé), fenêtre de 30 jours (contre 7 pour la Médiathèque — une annonce de jeu reste pertinente plus longtemps qu'une sortie d'épisode). Deux actions écrivent en base de façon optimiste avec rollback en cas d'échec : acquitter l'événement, ou cesser de suivre la licence (ce qui tarit ses futurs événements). Écritures protégées par un contrôle explicite du code HTTP (`window.sb.patchJSON` ne lève jamais sur 4xx/5xx). Alimenté par le pipeline `igdb_tracker_sync` (cron quotidien 08:30 UTC) — au moment de la rédaction de cette entrée, pas encore en service (secrets Twitch non posés, `game_releases` vide, encart invisible en production). **Mise à jour le même jour** (cf. addendum ci-dessus) : secrets posés à 12h35 UTC, pipeline exécuté avec succès, l'encart s'affiche désormais en production, et le lot 2 a été lancé sans attendre l'issue de la sonde de survie décrite plus haut (Limitations connues / TODO) — cf. ADR-35. Documentation ajoutée en rattrapage — la fonctionnalité (deux actions écrivantes, trois événements de télémétrie) avait été livrée sans mise à jour de spec, en violation de la règle cardinale du projet. Voir aussi [tab-gaming.md](tab-gaming.md), section « Tracker jeux — lot 1 ».

2026-07-26 — le Top du jour affiché ici devient une sélection motivée et votable. Le score de pertinence affiché à côté de chaque carte valait `94 - i * 6` (rang dans la liste, rien d'autre) et a été retiré ; le motif de sélection le remplace. Vote 👍/👎 → `article_feedback` → recalibrage de `user_profile.veille_pref_rules` par `pipelines/veille_picks.py`.

2026-04-30 — toggle compact/plein du hero : pastille discrète en haut à droite du hero, persistante via `localStorage.cockpit-hero-compact`. État compact divise padding et font-size titre/body par ~1.6 (titre passe de clamp(32-54px) à clamp(20-28px), padding outer de 44/32/40px à 20/28/18px). Telemetry : `hero_compact_toggled` `{state}`.
2026-04-30 — sidebar pied de page : état zero du streak — quand le compteur de veille consécutive vaut 0, le « 0 j » est remplacé par un message d'encouragement en italique « Premier jour. Lis 1 article pour démarrer. » (couleur tertiaire, pas d'uppercase, pas de "prochain 06:00"). Dès qu'un article est lu, le compteur reprend sa forme normale.
2026-04-26 — chaque top-card affiche un tag "X min" (temps de lecture estimé à 230 mots/minute) dans la ligne meta, en mono compact `--bg2`/`--tx2`. Tag automatiquement masqué quand la card passe en collapse (parent `.top-meta` en display:none).
2026-04-26 — top-cards lues passent en collapse animé (~56 px au lieu de la pleine carte) avec pastille "✓ Lu" en accent positif et titre tronqué une ligne. Clic-droit / appui long pour repasser en non-lu. Telemetry : `top_card_collapsed`.
2026-04-26 — état "zéro positif" : quand tout est lu/snoozé et que le compteur global d'articles à traiter retombe à zéro, le bloc Top 3 laisse place à un message "Tu as fait le tour. Bravo." + deux idées du carnet en incubation/maturation (les plus anciennes en haut) cliquables vers le Carnet d'idées. Telemetry : `zero_state_shown`.
2026-04-26 — filtre "Récent · 24h" auto-activé en visite récurrente (30 min < dernière visite < 18 h) ; respecte un click toggle explicite des dernières 60 min. Microcopy "Mode récent · seuls les articles < 24h sont visibles. [Voir tout]" sous le hero quand le filtre est actif sans bascule en mode delta. Telemetry : `recent_filter_auto_on`.
2026-04-26 — hero en mode "delta" pour la visite récurrente : si la dernière visite remonte à moins de 18 h et qu'au moins un nouvel article est tombé depuis, le titre macro statique laisse place à "X nouveautés depuis Yh" + liste des premiers articles non vus (max 4 + "+ N plus") + bouton "Lire les X nouveautés". La synthèse éditoriale complète reste accessible derrière un repli "Voir le brief macro complet". Telemetry : `hero_delta_shown`.
2026-04-26 — filtre global "Récent · 24h" en haut à droite du cockpit : masque via CSS les `.top-card` et `.sig-card` qui n'ont pas `data-recent="1"`. Marqueur posé sur top-cards `<24h` (calcul `Date.now()-fetch_iso`) et sig-cards de trend `new`. État persisté en `localStorage.filter-recent-only` + reflété sur `:root[data-filter-recent]`.
2026-04-26 — bouton "Reporter" (horloge) sur chaque top-card : reporte l'article 3 jours, puis réémergence automatique en tête du top le jour J. Stockage local, cleanup auto au-delà de 7j.
2026-04-26 — sur-titre du hero passe en "Depuis ta dernière visite — Xh + N nouveaux articles" quand la dernière visite remonte à plus de 30 minutes ; fallback "Synthèse du matin" inchangé pour la première visite ou les rebonds courts.
2026-04-26 — bouton "Tout marquer lu" : ajout d'un toast d'annulation de 6 s en bas d'écran, l'action redevient réversible le temps de la fenêtre.
2026-04-26 — boutons d'action des cartes (Garder, Demander à Jarvis) visibles en permanence à 55 % d'opacité (100 % au survol et en tactile), avec une cible tactile bumpée à 36×36 desktop / 44×44 mobile.
2026-04-25 — Morning Card : nouvelle vue "3 choses aujourd'hui" (article + signal qui monte + prochain gap), toggle persistant Morning Card/Brief complet en haut de la home.
2026-04-24 — hero stats : 4 KPI remplacés par un seul chiffre dominant "À traiter depuis hier" + bouton "Commencer la revue" + métadonnée prochain brief. Streak retiré du hero (reste en sidebar et bilan semaine).
2026-04-24 — top-cards : bouton "Marquer lu" supprimé (redondant avec le clic carte), bouton "Garder" devient pictogramme visible au survol uniquement.
2026-04-24 — réécriture Parcours utilisateur en vocabulaire produit (retrait Tier 1, bootTier1, paths code, localStorage technique).
2026-04-24 — réécriture Fonctionnalités en vocabulaire produit (retrait chemins code, props, formules, colonnes DB).
2026-04-24 — retry Gemini 4× + fallback HTML construit depuis les articles si toutes les tentatives échouent (plus de brief affichant l'erreur 503 brute dans le hero).
2026-04-23 — d752b79
