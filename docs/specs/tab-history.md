# Historique

> Les soixante derniers jours de veille, un par un : ce qui est arrivé, la synthèse du jour, ses signaux, et une note personnelle.

## Scope
mixte

## Finalité fonctionnelle
Rouvrir un jour passé tel qu'il était. À gauche, un enregistreur (une barre par jour) et les jours en lignes ; à droite, le jour choisi. L'onglet sert à retrouver quand un sujet est apparu, à relire une synthèse et à garder une trace, par une épingle ou une note. Un jour sans article se dit, il ne compte pas comme « calme » ; un jour pas encore chargé ne passe pas pour vide.

## Parcours utilisateur
1. Ouvre « Historique » depuis la navigation. Le dernier jour passé qui a rapporté quelque chose est affiché ; aujourd'hui, déjà dans le Brief, reste en tête de la liste. Sur une seule colonne (téléphone fermé, ou ouvert en portrait), la liste s'ouvre seule, sur son premier jour.
2. Parcourt l'enregistreur : un clic, un glissement ou les flèches du clavier déplacent le curseur ; la date et le nombre d'articles se lisent au-dessus. Sur une seule colonne, une ligne sous les barres ouvre le jour visé.
3. Choisit un jour dans la liste, rangée par semaine : la date et son nombre d'articles, puis l'article qui a marqué ce jour-là, avec l'épingle et la note s'il y en a.
4. Lit la fiche : sa note d'abord, puis ce qui changeait pour lui, la synthèse, les articles retenus avec leur raison, les signaux de la semaine, et tous les articles rangés par sujet.
5. Cherche un mot : la liste ne garde que les jours qui en parlent et montre ce qui répond, terme surligné ; les autres jours pâlissent sur l'enregistreur. La fiche s'ouvre sur « Trouvé ce jour-là ». Au téléphone, la liste prend la place de l'enregistreur et des filtres.
6. Restreint aux jours épinglés, notés, chargés ou calmes, ou combine plusieurs filtres. « Effacer la recherche » laisse les filtres en place ; « Effacer les filtres » les retire.
7. Épingle un jour, écrit une note sans quitter sa lecture, imprime la synthèse ou la partage depuis le téléphone, exporte la liste affichée en CSV.
8. Ouvre un signal de la semaine, ou un autre onglet, puis revient : pendant dix minutes, le même jour, la même recherche, les mêmes filtres et le même endroit de la fiche sont là.

## Fonctionnalités
- **Enregistreur** : soixante barres, une par jour, le jour le plus chargé chiffré, les mois en repère. Un jour sans article est hachuré, un jour épinglé porte un point, les jours écartés par un filtre pâlissent. C'est un curseur : souris, doigt, flèches (un jour), Page précédente et Page suivante (une semaine), Début et Fin. À côté de la fiche, il reste en vue quand la liste défile.
- **Jours en lignes** : rangés par semaine avec leur total. Un article retenu plusieurs jours de suite ne nomme que le premier. Un jour sans synthèse porte le nom de son premier article, et sa fiche dit pourquoi : pas encore écrite, ratée, ou rien d'arrivé. Un numéro de version ou un titre coupé ne nomme un jour qu'à défaut.
- **Fiche du jour** : l'ancienneté, le nombre d'articles (un clic mène à leur liste), de sources et d'articles lus ; puis la synthèse telle qu'elle a été écrite, découpée en points, en texte et en articles retenus ; le début de chaque point, qui dit son sujet, est en gras. Sur un grand écran, la note et les signaux passent à droite de la lecture ; sur un très grand, la liste des articles aussi.
- **Tous les articles** : par sujet, trois d'abord, de sources différentes si possible ; un bouton déplie tous les autres, puis les replie. Les numéros de version publiés le même jour tiennent en une phrase. Un article ouvert passe en lu partout dans le cockpit.
- **Signaux de la semaine** : les six concepts les plus cités la semaine de ce jour, avec l'écart sur la semaine d'avant quand elle est finie. Un clic ouvre ce signal dans Signaux.
- **Recherche** : dans les titres, les sources et les synthèses, comprise comme dans l'onglet Recherche : sans se soucier des accents ni des majuscules, en français comme en anglais (« assurance » trouve « insurance ») ; plusieurs mots sont tous exigés, des guillemets gardent l'expression. Un mot court ne se cherche pas au milieu d'un autre : « rag » ne trouve pas « storage ».
- **Filtres** : jours épinglés et jours avec une note, dès qu'il y en a ; jours chargés (le quart le plus fourni) et jours calmes (le quart le moins fourni). Ils se combinent entre eux et avec la recherche.
- **Épingle et note** : gardées sur l'appareil. La note s'écrit au pied de la fiche et s'enregistre seule ; une fois écrite, elle se lit en tête du jour, et un clic la reprend.
- **Plus anciens** : sous la liste, les notes et les épingles de plus de soixante jours, avec leur date et leur texte ; la fiche de ces jours, elle, n'est plus rejouée.
- **Imprimer ou partager** : la synthèse du jour dans une fenêtre prête à imprimer ; sur le téléphone, la feuille de partage du système.
- **Export CSV** : les jours affichés, filtres compris, avec date, semaine, intensité, nombre d'articles, signaux en hausse, épingle, titre du jour, titres des trois premiers articles retenus et texte de la note ; les notes et épingles plus anciennes suivent.
- **Clavier** : J et K, ou les flèches, passent d'un jour à l'autre, fiche ouverte comprise ; P épingle.
- **Ouvert sur un jour précis** : Ma semaine y mène directement.

## Front : structure UI
Fichiers : [cockpit/panel-history.jsx](../../cockpit/panel-history.jsx), [cockpit/styles-history.css](../../cockpit/styles-history.css). Pièces du kit : [design-system.md](../architecture/design-system.md).

| Zone | Matière | Contenu |
|---|---|---|
| liste | tôle | `Head`, `.history-stick` avec `Recorder` (verre, `.history-dial`), `.history-tools` (`.history-search` : champ et CSV ; `.history-chips`, par paires : épinglés et notés, puis chargés et calmes ; `.history-found` : compte et bouton « Effacer »), `.history-list` (`.history-week`, puis `Strips`) |
| fiche | fiche | `DaySheet` : `.history-day-head`, `.history-kept` (la note), `.history-read`, `.history-signals`, `.history-articles` |
| pied de fiche | fiche | `.history-foot` : `.history-note` pendant qu'on écrit, `.history-acts` (épingler, noter, imprimer ou partager ; jour précédent et suivant quand la liste n'est pas à côté) |

- `Split` du kit : côte à côte dès 800 px ; en dessous, la fiche s'ouvre dans une fenêtre pleine hauteur. Plier ou déplier garde le jour, la note en cours, l'endroit de la lecture et celui de la liste.
- `UI.useKept` garde la vue dix minutes : jour, recherche, filtres, fiche ouverte, listes dépliées, et la ligne qu'on lisait (`UI.bookmark`), même si le téléphone a été plié entre-temps. Un jour demandé par un autre onglet repart de zéro.
- Aux touches J et K, la liste suit le jour. Tant qu'on tient l'enregistreur, elle reste où elle est ; elle rejoint le jour quand on le lâche.
- Sous 800 px, ou sur un écran de moins de 760 px de haut, `.is-asking` (champ touché ou rempli) masque la ligne sous le titre, l'enregistreur et les filtres, sauf si l'un d'eux est actif (`.is-chosen`).
- `.history-day` : une colonne ; dès 1 500 px, la note et les signaux à droite de la lecture et les articles en colonnes ; dès 2 100 px, les articles à côté. `.is-bare` (pas de synthèse) donne aux articles la place de la lecture.

## Front : fonctions JS
| Fonction | Rôle | Fichier |
|----------|------|---------|
| `PanelHistory({ onNavigate })` | L'onglet : filtres, jour choisi, liste et fiche | panel-history.jsx |
| `useArchive(from, to)` | Part de `HISTORY_DATA._raw`, lit les jours manquants, une fois par session ; `state` : `loading`, `partial`, `ready`, `cut`, `failed` | panel-history.jsx |
| `buildDays(archive, today)` | Soixante jours à la date locale, avec articles, synthèse, titre et intensité (`pic`, `normal`, `calme`, ou rien si le jour est vide) | panel-history.jsx |
| `readBrief(row)`, `pointOf(p)` | Relit la page archivée en texte : points avec leur intitulé, ou avec le début de phrase à lire en gras (`head`, trouvé par le chargeur), synthèse, articles retenus, `failed` si la génération avait échoué | panel-history.jsx |
| `titleOf(day, pick)`, `lackOf(day, mute)` | Ce qui nomme un jour ; pourquoi il n'a pas de synthèse | panel-history.jsx |
| `weekSignals(signals, day, thisWeek)` | Signaux de la semaine d'un jour, avec l'écart quand il a un sens | panel-history.jsx |
| `finder(query)`, `searchDay(day, find)`, `Found` | La saisie comprise par `searchWords` (lib/search-words.js), comme dans la Recherche ; meilleur passage d'un jour, surlignage | panel-history.jsx |
| `Recorder` | L'enregistreur : `role="slider"`, pointeur et clavier | panel-history.jsx |
| `DaySheet`, `DayArticles`, `Rows`, `releases(rows)` | La fiche ; la liste complète par sujet, repliée ; les versions publiées en une phrase | panel-history.jsx |
| `DayNote` | La saisie de la note, enregistrée après 400 ms, et aussitôt en quittant le champ, le jour ou la page | panel-history.jsx |
| `inView()`, `putBack(place)` | Où en est la liste, et l'y ramener quand le téléphone se plie | panel-history.jsx |
| `takeDay(day)`, `exportCsv(days, signals, pins)` | Impression ou partage ; CSV à onze colonnes, par `UI.csv` | panel-history.jsx |
| `clearing(word, hits, list)` | Ce que le bouton « Effacer » retire : la recherche seule, ou les filtres quand ce sont eux qui vident la liste | panel-history.jsx |
| `wantedDay()`, `openSignal(name)` | Le jour demandé par un autre onglet ; ouvrir un signal dans Signaux | panel-history.jsx |
| `handleTogglePin(iso)` | Épingle par `cockpitHistoryPins`, puis télémétrie. Les raccourcis passent par `UI.useKeys(map, ".history-day")` : ils valent aussi fiche ouverte | panel-history.jsx |
| `loadPanel("history")` | Lectures avant le montage, déposées dans `HISTORY_DATA._raw` | lib/data-loader.js |

## Back : sources de données
| Table | Colonnes lues | Volumétrie |
|-------|--------------|------------|
| `articles` | `id, title, fetch_date, section, source, url` | soixante jours, ~2 000 lignes. La base rend 1 000 lignes au plus par réponse : les plus anciennes sont lues au montage, par pages |
| `daily_briefs` | `date, brief_html, article_count` | une ligne par jour |
| `signal_tracking` | `term, week_start, mention_count, trend` | neuf ou dix semaines, depuis le lundi de la première, ~250 lignes |

Aucune écriture en base : épingles et notes restent sur l'appareil.

## Back : pipelines qui alimentent
- **Daily pipeline** ([main.py](../../main.py), [daily_digest.yml](../../.github/workflows/daily_digest.yml)) : `articles`, compteurs de `signal_tracking` pour la semaine en cours, puis `daily_briefs`. Une synthèse ratée n'écrase pas les articles du jour.

## Appels externes
- **Supabase REST** : par le chargeur commun, puis `sb.query` pour ce qui manque.
- **DOMPurify**, par `UI.safeProse` : filtre une synthèse d'une forme inconnue, seule à être rendue en HTML ; les autres sont rendues en texte.
- **Partage du système** (`navigator.share`) sur écran tactile, fenêtre d'impression ailleurs.
- **localStorage** : `cockpit:history:pinned` (jours épinglés), `cockpit:history:notes` (notes par jour), `read-articles` ; `cockpit:history:open` (jour demandé par un autre onglet, consommé à l'ouverture) ; `signals-focus-name` (signal à ouvrir, lu par Signaux).
- **Télémétrie** : `history_pin_toggled` `{iso, pinned}` ; `link_clicked` par la délégation globale.

## Dépendances
- **Onglets amont** : `week` (un jour à ouvrir).
- **Onglets aval** : `signals` (un signal, par `signals-focus-name`) ; `sante` si les archives sont vides.
- **Variables d'env / secrets** : aucune côté front.

## États & edge cases
- **Jours anciens en cours de lecture** : leurs barres sont en attente, l'export aussi ; le reste se consulte déjà.
- **Jours anciens non lus** : « Lecture incomplète » dit avant quelle date les articles manquent, avec « Réessayer ». Les synthèses restent consultables.
- **Synthèses non lues** : « Lecture incomplète » le dit en tête ; la fiche de chaque jour dit que la sienne n'a pas pu être lue, et garde ses articles ; la liste ne le répète pas à chaque ligne.
- **Aucune lecture** : « La base n'a pas répondu », avec « Réessayer ». Sans un seul article reçu, l'onglet relit tout ; si cette relecture échoue, « Les archives n'ont pas pu être lues ».
- **Rien d'archivé** : l'onglet le dit et mène à l'état des sources.
- **Synthèse ratée** : la fiche le dit et garde les articles du jour.
- **Recherche ou filtre sans réponse** : « Aucun jour pour « … » », ou « Aucun jour avec ces filtres » quand ce sont eux qui vident la liste, avec de quoi les effacer.
- **Mémoire de l'appareil pleine** : la note prévient qu'elle n'est pas enregistrée.
- **Fenêtre d'impression bloquée** : un message le dit.

## Limitations connues / TODO
- [ ] Les notes et les épingles ne suivent pas d'un appareil à l'autre. La table `history_notes` existe en base, vide : seule la sauvegarde la lit.
- [ ] Les signaux se comptent à la semaine : tous les jours d'une même semaine montrent les mêmes.
- [ ] La recherche d'ici ne lit pas le résumé des articles. L'onglet Recherche, lui, le lit.

## Dernière MAJ
2026-12-27 : un titre retenu dont l'adresse était fausse s'affiche sans lien
2026-12-27 : les notes et les épingles de plus de soixante jours restent lisibles sous la liste, et partent dans l'export.
2026-12-23 : **refonte (ADR-69).** Liste et fiche à la place des chiffres clés, de la carte de chaleur, de la frise et du tiroir. Ajoutés : l'enregistreur, les jours de plus de trois semaines (coupés jusque-là par le plafond de la base), la recherche dans les articles, le filtre des notes, le partage, le signal ouvert dans Signaux. Corrigés : les dates décalées d'un jour et les signaux qui ne s'affichaient jamais. Retirés : les « actions prises » (la télémétrie du cockpit, pas la veille), la série de jours, les cinq sources, le temps de lecture estimé et les jours de démonstration.

2026-11-24 : retrait du comptage des requêtes Jarvis. Avant : voir l'historique git de ce fichier.
