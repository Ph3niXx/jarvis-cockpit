# Ma semaine

> Ce que la veille a rapporté cette semaine, en une phrase et deux graphiques, face à la semaine d'avant au même point.

## Scope
mixte

## Finalité fonctionnelle
L'onglet répond à trois questions : la semaine est-elle chargée ou calme, sur quels sujets, et qu'est-ce qui en a été lu. Il ne montre que ce qui est mesuré, les articles arrivés et ceux qui ont été ouverts, et compare toujours à âge égal : un mardi, les deux premiers jours de la semaine d'avant. Sport, sommeil, jeux et notes n'y sont pas, faute de données par semaine. Le sport est dans Forme et les jeux dans Mes jeux, avec leurs propres dates.

## Parcours utilisateur
1. Ouvre « Ma semaine » depuis la navigation ou la recherche rapide. La phrase sous le titre dit la nouvelle : « 64 articles depuis lundi, 12 de plus qu'au même point la semaine d'avant ».
2. Regarde les sept jours : une barre par jour, avec la part lue au pied, devant le même jour de la semaine d'avant, en colonne pâle. La barre d'aujourd'hui est ouverte, la journée n'est pas finie.
3. Passe sur un jour, à la souris ou au clavier, pour lire ses chiffres. Un clic ouvre ce jour dans l'Historique.
4. Lit le second graphique. Son titre dit le sujet qui domine : « Un article sur quatre parle de recherche ». Quand les deux semaines se comparent, un trait marque celle d'avant et l'écart est écrit au bout. Un clic sur un sujet montre ses articles, sur place.
5. Retrouve ce qui a été lu cette semaine, et les sources qui ont fourni la moitié des articles. Un clic sur une source ouvre la Recherche sur elle.
6. Passe à « Semaine d'avant » : la même page, pour une semaine finie. Le lundi matin, tant que rien n'est arrivé, c'est elle qui s'ouvre.

## Fonctionnalités
- **Phrase de la semaine** : le nombre d'articles arrivés et l'écart avec la semaine d'avant au même point. Si un jour n'a rien reçu d'un seul côté, la comparaison serait fausse : elle le met à part, ou le dit. Pour une semaine finie, les dates et l'écart avec la précédente ; si deux jours de suite manquent d'un seul côté, une panne passerait pour une baisse : la phrase ne compare plus et dit les jours perdus. Si rien n'est arrivé depuis plus d'une semaine, elle dit depuis quand.
- **Jour par jour** : une barre pleine pour la semaine montrée ; derrière elle, une colonne pâle pour celle d'avant, sur la même échelle, avec son nombre quand elle dépasse. Un jour hors norme de la semaine d'avant sort de l'échelle, en pointillé, pour ne pas écraser les autres. Un jour sans article est hachuré, et son nombre s'écrit « – » : ce n'est pas une petite journée, c'est une journée sans rien.
- **Sujets** : tous les sujets de la semaine montrée, du plus fourni au moins fourni, avec la même règle : la barre, et le trait quand les deux semaines se comparent. Une ligne s'ouvre sur ses articles, les derniers parus d'abord, les numéros de version à la fin. Sur un grand écran ou dans une fenêtre haute, le titre du premier se lit déjà sous la barre. Les magazines qui parlent de tout ont leur ligne, « Analyses », qui ne compte pas comme un sujet.
- **Ce que tu en as lu** : les articles ouverts parmi ceux de la semaine, le dernier lu d'abord ; un bouton déplie la suite, puis la replie. La section n'existe que s'il y a quelque chose à y mettre.
- **Sources** : le titre dit combien font la moitié de la semaine (« 5 sources sur 23 »), et la liste donne celles-là, avec leur nombre d'articles. Un clic lance la recherche sur la source.
- **Deux semaines, un bouton** : « Semaine d'avant » et « Cette semaine ». Rouvert dans les dix minutes, l'onglet retrouve la semaine choisie et les listes dépliées.

## Front : structure UI
Fichiers : [cockpit/panel-week.jsx](../../cockpit/panel-week.jsx), [cockpit/styles-week.css](../../cockpit/styles-week.css). Pièces du kit : [design-system.md](../architecture/design-system.md).

| Bande | Matière | Contenu |
|---|---|---|
| première | tôle | `Head` (phrase, `Seg` des deux semaines), `Glass` avec `Days` ; `Sources` à partir de 800 px |
| seconde | fiche | `.week-paper` : `Subjects`, `.week-read`, puis `Sources` sous 800 px |

- Une colonne sous 800 px ; deux volets au-delà, séparés sur le pli du Duo ouvert. Côte à côte, le graphique des jours prend la hauteur que les sources lui laissent (`--plot` au moins) ; quand elle manque, elles passent sur deux colonnes. Dès 1 080 px, tant qu'aucun article n'est lu, les sujets s'espacent pour remplir l'écran (`--n`).
- `Days` et `Subjects` dessinent leurs barres en CSS (`--p`, `--was` ; `.is-over` pour le jour hors échelle) : les `Bars` du kit n'ont ni repère d'une autre période ni barres cliquables. Chaque jour est un bouton dont le nom dit les deux valeurs ; un jour vide porte `aria-disabled`.

## Front : fonctions JS
| Fonction | Rôle | Fichier |
|----------|------|---------|
| `PanelWeek({ onNavigate })` | L'onglet : semaine choisie, phrase, deux bandes | panel-week.jsx |
| `useArticles(from, today)` | Trois semaines d'articles, gardées dix minutes ; rend `{ rows, failed, retry }` | panel-week.jsx |
| `readArticles(from, to)` | Lecture par pages de 1 000 lignes, le plafond d'une réponse de la base | panel-week.jsx |
| `look(rows, monday, today)` | Une semaine et la précédente en jours ; `pool` (articles de la semaine), `was` (ceux du même point la semaine d'avant), `odd` (jours reçus d'un seul côté), `both` (des deux), `cut` (deux jours de suite manquent d'un seul côté) | panel-week.jsx |
| `sentence(week)`, `span(list)` / `labels(week)` | La phrase sous le titre, et des jours en clair (« de mercredi à dimanche ») ; le nom des deux semaines dans les légendes | panel-week.jsx |
| `Days({ week, read, onOpen })` | Le graphique des jours, sa légende et sa bulle | panel-week.jsx |
| `scaleOf(now, was)` | Le haut de l'échelle des jours, sans un jour hors norme de la semaine d'avant | panel-week.jsx |
| `Subjects({ week, read, onRead })`, `Subject`, `nameOf(a)`, `headline(list, total)` | Le graphique des sujets, une ligne qui s'ouvre, le sujet d'un article (`articleView.sectionName`), le titre | panel-week.jsx |
| `latest(rows)`, `Articles({ name, rows, few, read, onRead, dims })` | Les articles d'un sujet dans l'ordre de lecture ; une liste repliée, ou dépliée (`UI.useKept`) | panel-week.jsx |
| `Sources({ week, onPick })` | Les sources qui font la moitié de la semaine | panel-week.jsx |
| `isRead(entry)` | Lu, au sens de l'onglet : un article passé dans la Revue ne compte pas | panel-week.jsx |

## Back : sources de données
| Table | Colonnes lues | Volumétrie |
|-------|--------------|------------|
| `articles` | `id, title, source, section, url, fetch_date, date_published` | depuis le lundi d'il y a deux semaines : ~700 lignes |

L'onglet fait cette lecture lui-même, à son ouverture ; la semaine d'avant a besoin de la sienne d'avant pour se comparer, d'où trois semaines. Aucune écriture en base.

## Back : pipelines qui alimentent
- **Daily pipeline** ([main.py](../../main.py), [daily_digest.yml](../../.github/workflows/daily_digest.yml)) : `articles`. Un jour sans run est un jour sans barre.

## Appels externes
- **Supabase REST** : `sb.query("articles", …)`.
- **localStorage** : `read-articles` (articles lus, partagés entre onglets) ; `cockpit:history:open` et `veille-prefill-query`, posées avant d'ouvrir l'Historique ou la Recherche, qui les consomment.
- **Télémétrie** : aucun événement propre ; `section_opened` et `link_clicked` par la coque.

## Dépendances
- **Onglets aval** : `history` (un jour), `search` (une source).
- **Onglets amont** : tous ceux qui marquent un article lu.
- **Variables d'env / secrets** : aucune côté front.

## États & edge cases
- **Chargement** : « Lecture des articles » et un squelette, à la première ouverture du jour seulement. En revenant plus de dix minutes après, la semaine déjà lue reste affichée pendant la relecture.
- **Lecture en échec** : « Les articles n'ont pas pu être lus », avec « Réessayer ». Si une semaine est déjà affichée, elle reste, sous « Lecture incomplète ».
- **Rien aujourd'hui pour l'instant** : le même point est hier soir, sinon chaque matin annoncerait une semaine en retard.
- **Lundi** : la phrase parle d'aujourd'hui et se compare au lundi d'avant.
- **Un jour reçu d'un seul côté** : la phrase compte les jours reçus des deux côtés (« Sans compter mardi, 6 de plus… ») ; s'il n'en reste pas deux à comparer, elle dit les jours vides, chaque semaine les siens (« Rien n'est arrivé mardi, ni le lundi de la semaine d'avant ») ; les sujets s'affichent alors sans repère ni écart. Une semaine finie se compare en entier, sauf si deux jours de suite manquent d'un seul côté.
- **Veille arrêtée depuis plus d'une semaine** : la phrase donne le jour du dernier article arrivé, l'alerte de la collecte ne le répète pas, et la fiche mène à l'Historique.
- **Article sans sujet connu** : compté dans « Autres ». **Titre réduit à un numéro de version** : le nom de la source passe devant.

## Limitations connues / TODO
- [ ] Les articles lus sont marqués sur l'appareil : les marques ne passent pas du téléphone au PC.
- [ ] Seules deux semaines se consultent ; pour remonter plus loin, l'Historique couvre soixante jours.

## Dernière MAJ
2026-12-27 : toucher une source montre exactement ses articles.
2026-12-23 : **refonte (ADR-69).** Une phrase et deux graphiques à la place de six chiffres clés, d'un ruban et de trois cartes. Ajoutés : la comparaison au même point, la semaine d'avant, les articles d'un sujet sur place, l'ouverture d'un jour dans l'Historique et d'une source dans la Recherche. Retirés : sport, sommeil, jeux, notes et signaux (toujours à zéro), le temps de lecture (trois minutes inventées par article), la série de lecture, les thèmes (toujours vides) et le mode éditorial, qui répétait les mêmes chiffres en prose.

2026-11-24 : retrait de la musique et des challenges. Avant : voir l'historique git de ce fichier.
