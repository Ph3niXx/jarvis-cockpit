# Brief du jour

> Écran d'atterrissage : ce qui attend un geste aujourd'hui, ce qui change dans la veille, quoi regarder ce soir.

## Scope
mixte

## Finalité fonctionnelle
Premier écran à l'ouverture (route `"brief"`, onglet par défaut d'[app.jsx](../../cockpit/app.jsx) ; l'application installée rouvre plutôt le dernier onglet utilisé) et seul ouvert tous les jours. On y atterrit, on regarde si quelque chose cloche, puis on part vers la chaîne, Jobs ou la Médiathèque. Il répond donc à trois questions, dans cet ordre : **qu'est-ce qui attend un geste** (le tableau), **qu'est-ce qui change** (la fiche), **que faire ce soir** (la soirée et les sorties). Toute mention de temps (« d'hier », « cette semaine », une heure) vient de la date portée par la donnée : le brief n'arrive pas à heure fixe, et l'écran n'en promet aucune.

## Parcours utilisateur
1. À l'ouverture, la phrase sous la date dit l'essentiel : « 4 gestes à faire, 2 sources en panne », ou « Rien ne t'attend, tout fonctionne ».
2. Coup d'œil au tableau noir : chaque ligne allumée est un geste à faire, avec son chiffre, son verbe et sa raison (« Débloquer TikTok, aucune vue sur les 4 derniers »). Un clic ouvre l'onglet où le faire.
3. Dessous, deux instruments : le dernier épisode publié, réseau par réseau, et les sources en panne avec leur ancienneté.
4. Lecture de la fiche : ce qui change pour toi, point par point ; puis la synthèse complète, repliée sur le téléphone fermé. Un terme du wiki, souligné, donne sa définition. Un bouton lit le tout à voix haute.
5. Lecture de la sélection : un clic sur un article l'ouvre dans un nouvel onglet et le marque lu ; pouce haut ou pouce bas, avec le motif du rejet. Si la synthèse du jour arrive avant sa sélection, ce sont les articles qu'elle résume.
6. Quand toute la sélection est lue, le bloc le dit et propose de la revoir ou de parcourir la veille.
7. Le soir, la proposition de la Médiathèque apparaît, avec l'épisode suivant et sa durée. Pour un anime, « Reprendre » ouvre l'épisode chez le diffuseur quand il est connu ; au retour, l'écran demande s'il est vu. Le reste du temps, seules les prochaines sorties.
8. Enfin, les termes qui montent dans la veille et le dernier miroir du soir.
9. Un geste fait ailleurs se voit au retour : une offre tranchée ne compte plus, un épisode noté laisse sa place au suivant.

## Fonctionnalités
- **Phrase d'état** : sous la date, une phrase compte les gestes à faire et les sources tombées en panne cette semaine. Quand rien n'attend, elle dit tout de même combien de sources sont à l'arrêt depuis plus longtemps, ou « collectes non vérifiées » si leur contrôle est arrêté ou si la plupart n'ont jamais été mesurées. Si une partie des données n'a pas pu être lue, elle dit « lecture incomplète » et un encart nomme ce qui manque : l'écran ne conclut jamais que tout va bien sans le savoir, ni un jour où la synthèse ou la sélection a échoué.
- **Gestes du jour** : au plus une ligne par geste. Allumé en rouge, quelque chose est cassé (réseau sans diffusion, épisode non parti) ; en ambre, quelque chose attend (collecte arrêtée, programmation vide ou finie sous deux jours, offres à trancher) ; éteint, c'est connu et peut attendre (candidatures sans nouvelle depuis plus d'un mois). Les offres sont comptées comme dans Jobs, et la ligne dit combien sont nouvelles depuis la dernière visite, sinon de quand elles datent. Un clic mène à l'onglet du geste, à l'endroit concerné.
- **Dernier épisode** : l'épisode publié depuis au moins douze heures, avec ses vues sur chaque réseau et le verdict de l'onglet Chaîne : poussé, test initial ou non diffusé. Sur le téléphone fermé, une ligne donne les seules vues, en couleur selon le verdict. Un clic sur le titre ouvre l'épisode dans Chaîne.
- **Sources en panne** : les sources arrêtées depuis moins d'une semaine sont nommées, avec leur ancienneté, en cases (cinq au plus, les suivantes comptées) ou, faute de place, en une phrase ; les plus anciennes sont comptées à part. Quand il n'y a qu'elles, le bloc s'intitule « Sources à l'arrêt » et les nomme s'il a la place. Un clic ouvre Santé. Rien ne permet de les masquer : elles disparaissent quand la source repart.
- **Ce qui change pour toi** : la liste du dernier brief valide, le sujet d'un point en gras quand il se détache. Sous le titre, le jour du brief s'il n'est pas d'aujourd'hui, l'heure réelle d'arrivée et la durée d'écoute. Si la synthèse du jour n'a pas pu être écrite, une phrase le dit et date celle qui la remplace.
- **Synthèse et lecture audio** : la synthèse entière suit les points ; sur le téléphone fermé, elle se déplie. « Écouter » (un casque quand la place manque) lit les points puis la synthèse en français, jusqu'à « Arrêter ».
- **Termes du wiki** : dans les points comme dans la synthèse, un terme du wiki est souligné en pointillé à son premier emploi ; le survoler ou le toucher montre sa définition, avec un lien vers sa fiche.
- **Sélection du jour** : les articles choisis, avec leur « pourquoi toi » et leur source. D'ici l'arrivée de celle du jour, celle d'hier, annoncée comme telle ; si celle du jour a échoué, l'heure de l'échec est dite. Quand la synthèse du jour arrive la première, « Les articles du brief » : ceux qu'elle résume, avec ce résumé ; la sélection d'hier reste à un clic dans le Top. Sans synthèse ni sélection récente, les trois derniers articles arrivés. « Tout marquer lu » valide la liste d'un coup, puis « Annuler » prend sa place. Dessous, un bouton mène à la Veille IA et compte les articles non lus.
- **Vote sur la sélection** : pouce haut ou pouce bas sur chaque article choisi. Le pouce bas demande pourquoi (déjà vu, pas mon sujet, trop superficiel, rien à en tirer) ; les votes servent à réécrire les règles de sélection des jours suivants. Si l'un n'est pas enregistré, l'écran le dit.
- **Ce soir** : de 17 h à 2 h, la proposition de la Médiathèque pour le temps disponible, avec l'affiche, l'épisode suivant, l'avancement et la durée ; deux autres choix au plus dessous. Pour un anime, un bouton ouvre l'épisode chez son diffuseur, ou à défaut la série (« Reprendre », « Commencer » ou « Regarder », comme dans la Médiathèque), par le dernier lien connu si la source des liens ne répond pas ; « Voir la fiche » mène à la Médiathèque. Sur le téléphone fermé, elle prend la forme d'une ligne du tableau, avec la durée en grand ; ouvert en largeur, de deux lignes au plus.
- **Épisode vu ?** : de retour entre un quart d'heure et six heures après l'avoir ouvert, l'écran le demande une fois ; « Le noter » ouvre sa fiche.
- **Prochaines sorties** : une seule liste pour les épisodes, les films et les jeux d'« À venir », triée par date, six au plus. Chaque ligne dit ce qui sort : « Saison 2, épisode 6 », « Saison 3, première », un film, un jeu ; sur le téléphone fermé, quatre affiches, avec la date et le titre. Seules les dates connues au jour près y entrent. Un clic ouvre la fiche dans la Médiathèque, ou l'onglet Mes jeux pour un jeu.
- **Ce qui monte** : les termes de la veille qui progressent le plus sur quatre semaines pleines, comparées aux quatre d'avant, ou qui viennent d'apparaître ; cinq au plus. Quand ils ne font que retrouver leur niveau d'avant un creux, le titre dit « Ce qui remonte ». Un clic ouvre le terme dans Signaux faibles. C'est le calcul de l'onglet Signaux.
- **Miroir de la veille** : la première phrase du dernier miroir du soir ; « Lire la suite » déplie le reste et mène à son onglet. Absent s'il n'a rien à dire ou s'il a plus de deux jours.

## Front : structure UI
Fichiers : [cockpit/home.jsx](../../cockpit/home.jsx) (rendu), [cockpit/lib/brief-view.js](../../cockpit/lib/brief-view.js) (logique pure), [cockpit/styles-brief.css](../../cockpit/styles-brief.css) (placement). Le Brief est l'exemple de référence du système de design : [design-system.md](../architecture/design-system.md).

Quatre bandes, toujours dans cet ordre dans le DOM ; seule leur place change avec la largeur de la zone de contenu :

| Bande | Matière | Contenu |
|---|---|---|
| `.brief-now` | tôle, avec le tableau en verre noir (`.brief-panel`) | `Head`, `Notice` si une lecture a échoué, `BriefGestures`, `BriefEpisode`, `BriefTonightLine`, `BriefSources` |
| `.brief-read` | fiche | `BriefSheet` (points, synthèse), `BriefSelection` |
| `.brief-evening` | tôle | `BriefTonight` (verre), `BriefAgenda` ; absente si les deux sont vides (`.has-no-evening`) |
| `.brief-more` | tôle | `BriefSignals`, `BriefMirror` |

- Une colonne sous 620 px de zone utile (téléphone fermé) ; dès 620 px (Duo ouvert debout), le tableau en haut, puis la fiche et une colonne étroite ; dès 800 px (Duo ouvert couché, fenêtre moyenne), deux colonnes, la fiche à droite sur toute la hauteur ; trois dès 1 080 px (PC).
- La soirée a deux formes, la feuille de style en montre une : `BriefTonight` de 620 à 799 px et dès 1 080 px, `BriefTonightLine` ailleurs.
- Les gestes et l'épisode se chargent après le montage : le nombre de lignes et la hauteur des instruments du dernier passage, à cette largeur d'écran, réservent la place.
- Pendant que la fiche défile, les signaux et le miroir restent en place dès 620 px, la soirée dès 1 080 px.
- `lib/wiki-tooltip.js` souligne les termes du wiki dans les points et la synthèse : voir [tab-wiki.md](tab-wiki.md).

## Front : fonctions JS
Les fonctions pures sont testées sous node par [tests/test_home_view.mjs](../../tests/test_home_view.mjs) et [tests/test_brief_view.mjs](../../tests/test_brief_view.mjs).

| Fonction | Rôle | Fichier |
|----------|------|---------|
| `Home({ data, onNavigate })` | L'onglet : quatre bandes | home.jsx |
| `Shell.useToday(data, tab)` | Charge la chaîne, les jobs, la soirée, l'agenda et le miroir après le montage, une fois pour le Brief et pour les voyants de la navigation ; relit à chaque changement d'onglet, au retour sur la page, à 17 h et à 2 h (instantané tant que rien n'a été écrit ; le miroir, lui, est redemandé en soirée tant que celui du soir manque) ; rend `gestures`, `health`, `missing`, `alerts` | shell.jsx |
| `useWatchLinks(picks)` | Lien de l'épisode suivant chez le diffuseur, demandé à AniList ; en attendant, le dernier connu, puis au bout de quatre secondes la fiche de la Médiathèque | home.jsx |
| `useWatched(onNote)` | Garde le lien suivi (`mdt.watching`) et pose la question au retour, une fois | home.jsx |
| `gestures(channel, jobs)` | État de la chaîne et des jobs vers une liste de gestes `{ id, tone: bad, warn ou known, value, unit, title, detail, target }` | lib/brief-view.js |
| `headline(list, broken, missing, blind, stopped, missed)`, `missing(keys)` | La phrase sous la date ; les lectures en échec, en mots | lib/brief-view.js |
| `navAlerts(list, broken, checkStopped)` | Voyants de la navigation, par onglet | lib/brief-view.js |
| `bootTier1()` | Neuf lectures en parallèle avant le montage, dont deux pour le Radar et le Profil ; `failed` nomme celles qui ont échoué, `offline` dit que toutes ont échoué | lib/data-loader.js |
| `loadDailyBrief()` / `isBriefError(html)` | Cinq dernières lignes ; rend la dernière valide (d'anciennes portent un message d'erreur) | lib/data-loader.js |
| `buildMacro`, `extractBriefPoints` | Paragraphe `macro-text` entier et liste `user-list` en `{ lead, text, head }` (`head` : à défaut de titre, le début à lire en gras), rendus en texte ; `dateline` ; `missed` si `daily_digest` est passé un jour plus récent que le brief | lib/data-loader.js |
| `buildSelection`, `buildTop` | Libellé daté de la sélection, échec du jour compris (ligne `veille_picks` de `pipeline_health`) ; cartes avec `pick_date` (utilisé par le vote) ; repli sur les trois derniers articles | lib/data-loader.js |
| `buildBriefTop(articles, brief, picks)` | Les articles que la synthèse résume, retrouvés dans la base par leur adresse, avec ce résumé ; vide si la sélection est aussi récente que le brief, ou s'il en reste moins de trois | lib/data-loader.js |
| `signalsView.readSignals(data, { health })` | Termes en hausse sur quatre semaines pleines, le calcul de l'onglet Signaux | lib/signals-view.js |
| `buildPilotChannel(posts, now)` | Ce qui cloche réseau par réseau, fin de la programmation, épisode publié depuis 12 h, par les calculs de l'onglet Chaîne (`cockpit/lib/creator-view.js`) sur les 120 derniers posts | lib/data-loader.js |
| `loadPilotJobs(prev)` | Les comptes de l'onglet Jobs (à trancher, doublons à part, nouvelles, candidatures sans nouvelle), par `jobsView.pilotCounts`, sur deux lectures courtes ; lève une erreur si l'une manque | lib/data-loader.js |
| `buildPilotTonight`, `buildPilotAgenda`, `buildPilotMirror` | Proposition du soir (17 h à 2 h), frise des sorties (dates au jour près, 180 jours, 6 lignes), avec les mots et les saisons de `mediatheque-view.js` et les jeux de `games-view.js` ; dernier miroir | lib/data-loader.js |

## Back : sources de données

Avant le montage :

| Table | Colonnes lues | Volumétrie |
|-------|--------------|------------|
| `articles` | toutes | ceux du jour (1 000 au plus) ou, si rien n'est arrivé, la dernière journée reçue, entière |
| `daily_briefs` | `date, brief_html, article_count, created_at` | 5 lignes lues, une servie (la dernière valide) |
| `daily_picks` (+ `articles` embarqué) | `pick_date, rank, why, confidence, created_at` | 9 lignes au plus, une sélection servie : la plus récente depuis avant-hier |
| `signal_tracking` | `term, week_start, mention_count, sources` | la semaine en cours et les douze d'avant, comme l'onglet Signaux |
| `wiki_concepts` | `slug, name, category, first_seen, summary_beginner` | 200 termes au plus, pour les dater et les définir |
| `article_feedback` | `article_id, verdict, reason` | 200 derniers votes, pour l'état des boutons |
| `pipeline_health` | toutes | une ligne par pipeline |

Après le montage :

| Table | Colonnes lues | Volumétrie |
|-------|--------------|------------|
| `creator_posts` (+ `creator_episodes`, `creator_post_readings`, `creator_public_readings` embarqués) | `post_id, episode, network, status, due_at, sent_at, error, updated_at` ; épisode `number, title` ; relevés `read_at, views` | les 120 derniers posts, passés et à venir, et leurs seuls relevés |
| `jobs` | onze colonnes courtes : intitulé, employeur, statut, note, avis et dates | les offres à trancher (moins d'une dizaine), et celles déjà tranchées, une centaine |
| `media_franchises`, `media_entries`, `media_progress` | toutes (chargeurs de la Médiathèque) | quelques centaines de lignes |
| `media_releases`, `game_releases` (+ `game_titles`, `game_franchises`) | événements datés, licence et précision | saisons et films : d'hier ou plus tard, 60 au plus ; jeux : toutes les annonces |
| `daily_mirror` | `mirror_date, summary_html, generated_at` | 1 ligne |

Une seule écriture part du Brief, télémétrie à part : le vote sur la sélection (`article_feedback`, `pick_date` = jour de la sélection votée).

## Sources en panne : tout remonte au Brief

Le Brief affiche **toutes** les pannes, pas seulement celles de son domaine ; les autres onglets montrent les leurs (`pipeline_health.panels`, bandeau posé par `Head`). Un onglet que la panne a fait déserter ne prévient personne. Canal jumeau hors cockpit : `pipeline_health` tient à jour une issue GitHub unique (ADR-38).

Seuls les statuts `failing` et `stale` comptent : `degraded` (échec, données encore fraîches) et `paused` restent dans Santé (ADR-68).

## Back : pipelines qui alimentent

- **Daily pipeline** ([main.py](../../main.py), cron `23 3 * * *` UTC, [daily_digest.yml](../../.github/workflows/daily_digest.yml)) : `articles`, puis compteurs de `signal_tracking`, puis `generate_brief()` (Gemini Flash-Lite) vers `daily_briefs`. Trois nouvelles tentatives sur 429 et 5xx ; un brief en échec n'est pas enregistré.
- **`veille_picks`** : la sélection, à la fin de chaque run du daily.
- **Chaîne** : `creator-sync`. **Offres** : la routine distante Jobs Radar (lundi, mercredi, vendredi). **Sorties** : `anime_tracker_sync`, `tmdb_tracker_sync`, `igdb_tracker_sync`. **Miroir** : la routine du soir, vers 19 h UTC.

## Appels externes
- **AniList** (`cockpit/lib/anilist.js`), le soir seulement : liens de diffusion de la proposition.
- **Supabase REST** : `sb.query` pour lire, `sb.write` pour le vote (`cockpit/lib/supabase.js`). Un échec n'est pas mémoïsé : un nouvel essai refait la lecture.
- **DOMPurify**, par `UI.safeProse` (ADR-72) : filtre le miroir (`p`, `strong`, `em`, `br`, `ul`, `li`, aucun attribut) ; s'il manque, le miroir est rendu en texte. Aucune balise du brief n'atteint le DOM.
- **Web Speech API** du navigateur pour la lecture audio.
- **localStorage** : `read-articles` (articles lus), `brief-gestures` et `brief-dials` (la place à réserver), `creator-focus`, `jobs-focus`, `mediatheque-focus` et `signals-focus-name` (l'endroit où ouvrir l'onglet, lu une fois par lui), `mdt.watching` (le lien suivi) et `mdt.watch.anilist.v1` (les liens de diffusion), partagés avec la Médiathèque. Lues sans écriture : `jr.visit.v1`, `jobs-last-visit`, `mdt.tonightBudget`.
- **Télémétrie** : `pilot_card_opened`, `zero_state_shown`, `veille_feedback` (le vote).

## Dépendances
- **Onglets aval** : `creator`, `jobs`, `mediatheque`, `gaming`, `evening`, `updates`, `top`, `signals`, `wiki`, `sante`.
- **Onglets amont** : Jobs (dernière visite), Médiathèque (temps disponible du soir, `mdtView.pickTonight`).
- **Variables d'env / secrets** : aucune côté front. Côté pipelines, voir [secrets.md](../secrets.md).

## États & edge cases
- **Chargement** : la veille est chargée avant le montage. En attendant la chaîne et les jobs, « Chargement » sous la date et des voyants éteints.
- **Base injoignable** : écran « La base n'a pas répondu », avec « Réessayer ».
- **Une lecture en échec** : encart « Lecture incomplète », qui la nomme et propose « Réessayer ». Synthèse qui n'a pas pu être lue : le bloc le dit et mène à la Veille IA.
- **Chaîne ou offres muettes** : l'écran dit qu'il ne sait pas si quelque chose attend, jamais « rien à faire ».
- **Rien à faire** : « Épisodes programmés jusqu'à #82, dimanche 27 décembre. Aucune offre à trancher. »
- **Hors ligne à l'ouverture** : « Pas de réseau » en moins d'une seconde, ou « La base n'a pas répondu » si la session est encore valable ; le cockpit s'ouvre tout seul dès que la connexion revient.
- **Retour dans l'onglet** : pendant dix minutes, la synthèse, la suite du miroir et la sélection qu'on relisait restent ouvertes.
- **Retour après une longue absence** : au bout de deux heures, ou d'une demi-heure après un changement de jour, la page se recharge, sauf si un texte est en cours de saisie ; hors ligne, elle attend le réseau.
- **Pas de synthèse** : un texte qui renvoie vers la Veille IA, sans promettre d'heure.
- **Aucun article depuis deux semaines** : le bloc le dit et mène à Santé.
- **Surveillance à l'arrêt** : si l'état des sources n'a pas été relevé depuis 48 heures, le tableau dit depuis quand au lieu d'afficher des âges faux.
- **Ni soirée ni sortie datée** : la bande disparaît et la mise en page se referme.

## Limitations connues / TODO
- [ ] **Heure d'arrivée du brief** : GitHub retarde le pipeline ; seul un déclenchement externe la garantirait.
- [ ] **Synthèse manquante** : dite seulement une fois passé le contrôle quotidien des sources.
- [ ] **Dates d'agenda** : AniList complète un jour inconnu par 01 ; un anime qui commence vraiment un 1er du mois, ou un 31 décembre, est donc écarté avec les dates floues.

## Dernière MAJ
2026-12-27 : la journée d'avant se lit entière, même au-delà de cent articles ; le Miroir de la veille laisse sa place à celui du soir sans recharger ; au-delà de cinq sources tombées cette semaine, toutes sont nommées et les plus anciennes comptées à part ; un vote refusé ne défait plus le suivant.
2026-12-23 : **refonte (ADR-69).** Quatre bandes au lieu d'une pile de cartes : les gestes à faire d'abord, sur un tableau noir, puis la fiche, la soirée, les signaux. Le bandeau de santé rejoint le tableau. Retirés : la vue Morning Card, le format compact, le mode « nouveautés », le filtre « Récent », les courbes des signaux (elles sont dans l'onglet Signaux) et la série de lecture : aucun ne servait, d'après les relevés d'usage. Une base en panne ne passe plus pour une journée calme.

2026-11-24 : poste de pilotage, Brief jamais vide, dates tirées de la donnée, retrait des blocs de démonstration. Avant : voir l'historique git de ce fichier.
