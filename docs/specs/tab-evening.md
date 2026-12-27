# Miroir du soir

> Le retour écrit chaque soir sur la journée passée dans le cockpit, à lire le soir même ou le lendemain.

## Scope
mixte

## Finalité fonctionnelle
Le brief du matin dit ce qui se passe dehors ; le miroir dit ce qui a vraiment occupé la journée : onglets ouverts, articles lus, idées notées, sport. C'est un texte, pas un tableau de bord. L'onglet le montre comme une page de lecture, dit quand il a été écrit, et propose d'agir ensuite.

## Parcours utilisateur
1. Ouvre « Soir » depuis la navigation, ou le miroir depuis le Brief. Le titre dit de quel soir il s'agit : « Miroir d'hier », « de ce soir », « de vendredi ».
2. Lit la ligne sous le titre : le jour et l'heure d'écriture, puis ce qui s'est passé depuis (« Celui de ce soir n'est pas encore écrit », « Depuis, 2 journées silencieuses »).
3. Lit le texte : l'entrée en matière en plus grand, le corps, puis la question pour demain, mise à part, en gras.
4. Enchaîne avec le bouton qui répond à cette question : « Ouvrir le Carnet d'idées » si elle parle d'une idée ou du carnet, sinon « Faire la revue », avec le nombre d'articles encore à voir. L'autre reste à côté.
5. Dans « Soir par soir », choisit un autre soir : son texte prend la place de la fiche. Sur le téléphone, fermé ou ouvert debout, il s'ouvre dans une fenêtre, que le geste retour referme.

## Fonctionnalités
- **Dernier texte écrit** : toujours le plus récent qui dit quelque chose, daté, avec son heure réelle d'écriture. Avant l'écriture du soir, celui de la veille reste affiché et l'écran le précise.
- **Journées silencieuses** : une journée sans activité ne laisse qu'une phrase toute faite. Elle n'est pas affichée comme un texte : l'en-tête et la liste la signalent.
- **Soir par soir** : un mois de miroirs, chacun avec le début de son texte et les onglets ouverts ce jour-là. Les journées silencieuses qui se suivent tiennent sur une ligne.
- **Retour sur l'onglet** : la dernière lecture s'affiche tout de suite, le temps de vérifier s'il y a plus récent. Pendant dix minutes, le soir choisi reste ouvert.
- **Plier le téléphone** : le soir choisi reste ouvert, et la lecture reprend au même paragraphe.
- **La suite** : la revue des articles pas encore vus, s'il en reste, et le Carnet d'idées. Le bouton le plus visible est celui que la question pour demain appelle.
- **Une seule façon d'écrire l'heure** : le texte dit « 8 h 27 », comme la ligne sous le titre, même quand la routine a écrit « 08h27 ».

## Front : structure UI
Fichiers : [cockpit/panel-evening.jsx](../../cockpit/panel-evening.jsx), [cockpit/styles-evening.css](../../cockpit/styles-evening.css). Pièces du kit : [design-system.md](../architecture/design-system.md).

| Bande | Matière | Contenu |
|---|---|---|
| `.evening-head` | tôle | `Head` : quel soir, quand il a été écrit, ce qu'il y a eu depuis |
| `.evening-read` | fiche | `.evening-text` : `.evening-story` (le récit, HTML filtré), puis `.evening-next` (la question pour demain et les deux actions, celle qu'elle appelle en premier) |
| `.evening-past` | tôle | `Strips` « Soir par soir », `.evening-quiet` pour les journées silencieuses |

- Une colonne sous 800 px : en-tête, texte, soirs. Le soir affiché est alors masqué dans la liste, et un soir passé s'ouvre dans une `Sheet` par-dessus le dernier miroir.
- Dès 800 px : la tôle à gauche, la fiche à droite avec son propre défilement. Dès 1 500 px, la question et les actions passent à droite du récit.
- `.is-bare` : chargement, erreur ou aucun miroir ; la fiche va jusqu'au bas de la fenêtre.

## Front : fonctions JS
| Fonction | Rôle | Fichier |
|----------|------|---------|
| `PanelEvening({ onNavigate })` | L'onglet : soir affiché, titre, ligne d'état, trois bandes | panel-evening.jsx |
| `useMirrors()` | Lit les 30 derniers miroirs à l'ouverture ; d'ici là, ou en échec (`failed`), montre la lecture précédente (`kept`) ; `retry` relance, et `unread` tient tant que la base n'a pas répondu | panel-evening.jsx |
| `since(rows, first, unread)` | Ce qui s'est passé depuis le dernier vrai texte ; ne dit rien de ce qu'une relecture ratée n'a pas pu voir | panel-evening.jsx |
| `UI.useSamePlace()`, `UI.useCarried(…)` | Quand la largeur change, revenir au paragraphe qu'on lisait : dans le dernier miroir ; dans un soir passé, porté de la fiche à la fenêtre | ui.jsx |
| `isSilent(row)` | Reconnaît la phrase toute faite d'une journée sans activité | panel-evening.jsx |
| `timeline(rows)`, `quietLabel(line)` | Les soirs, avec les journées silencieuses regroupées | panel-evening.jsx |
| `paragraphs(html)` | Les paragraphes du texte, filtrés par `UI.safeProse` ; en texte seul si le filtre manque | panel-evening.jsx |
| `Text({ html, children })` | Le récit, puis la question pour demain (le dernier paragraphe, dès qu'il y en a trois) et les actions. `children(carnet)` : ce dernier paragraphe parle-t-il d'une idée ou du carnet ? | panel-evening.jsx |
| `actions(carnet)` | Les deux boutons, celui qui répond à la question devant et en plein | panel-evening.jsx |
| `UI.fmt.prose(text)` | Tirets cadratins en virgules, espaces insécables, heures écrites « 8 h 27 » | ui.jsx |
| `opening(html)`, `dayLine(row)` | Début du texte et onglets ouverts, pour la liste | panel-evening.jsx |

## Back : sources de données
| Table | Colonnes lues | Volumétrie |
|-------|--------------|------------|
| `daily_mirror` | `mirror_date, summary_html, stats, generated_at` | 30 dernières lignes, une par jour ; `stats.sections_visited` donne les onglets ouverts |
| `articles` | `id` | la journée déjà chargée au démarrage, pour compter ce qui reste à voir |

Lecture seule. RLS : lecture pour `authenticated`, écriture pour `service_role` (la routine).

## Back : pipelines qui alimentent
- **Routine distante « Miroir du soir cockpit »**, chaque soir vers 19 h 10 UTC (20 h à Paris l'hiver, 21 h l'été) : croise l'usage du cockpit, les articles lus, les idées, le sport et le brief du matin, puis écrit une ligne `daily_mirror`. Doc : [daily-mirror.md](../cowork-routines/daily-mirror.md).
- **Surveillance** : la brique `daily_mirror_routine` la juge en retard après 36 heures et alerte cet onglet.

## Appels externes
- **Supabase REST** : `sb.query("daily_mirror", …)` à l'ouverture de l'onglet.
- **DOMPurify**, par `UI.safeProse` (ADR-72) : `p`, `strong`, `em`, `br`, `ul`, `li`, aucun attribut.
- **localStorage** : `read-articles`, en lecture.

## Dépendances
- **Onglets aval** : `review`, `ideas`, `brief`.
- **Onglets amont** : `brief`, qui en montre la première phrase.
- **Pipelines** : la routine du soir.

## États & edge cases
- **Chargement** : « Chargement » sous le titre et la fiche en attente, sans texte provisoire, à la première ouverture seulement.
- **Miroir du soir pas encore écrit** : à partir de 17 h, l'en-tête le dit ; avant, il n'y a rien à annoncer.
- **Heure d'écriture absente** : la ligne ne parle que de ce qui a suivi.
- **Deux jours ou plus sans ligne** : « Rien d'écrit depuis », ou « Depuis, 5 journées silencieuses, puis plus rien d'écrit » quand la routine s'est arrêtée après des jours sans activité. Le bandeau des sources en panne ne répète pas cet arrêt (`said`).
- **Que des journées silencieuses** : la plus récente est affichée telle quelle.
- **Aucune ligne** : « Pas encore de miroir », et un retour au Brief.
- **Base injoignable** : « Le Miroir n'a pas pu être lu », avec « Réessayer ». Une lecture précédente reste affichée, sous « Lecture incomplète », et l'en-tête n'affirme pas que celui du soir n'est pas écrit, même pendant un nouvel essai.
- **HTML hostile** : tout est retiré sauf six balises ; sans DOMPurify, texte seul.

## Limitations connues / TODO
- [ ] Pas de notification quand le miroir est écrit.
- [ ] La reconnaissance d'une journée silencieuse tient aux premiers mots du gabarit : si la routine le change, ces jours reprennent la forme d'un texte.
- [ ] Les noms d'onglets dans le texte sont ceux que la routine connaît.
- [ ] Le choix du premier bouton tient à deux mots, « carnet » et « idée » : une question qui y mène sans les écrire laisse la revue devant.

## Dernière MAJ
2026-12-27 : après une journée silencieuse, l'en-tête dit aussi que le miroir de ce soir n'est pas encore écrit.
2026-12-23 : **refonte (ADR-69).** Page de lecture sur la fiche. Ajoutés : les soirs précédents, les journées silencieuses regroupées, la question pour demain mise à part, la suite (revue, Carnet). Les tirets cadratins du texte deviennent des virgules à l'affichage. Retirés : le retour au Brief en bas de page (la navigation est toujours là) et l'affichage en retrait des journées silencieuses.

2026-11-24 : l'onglet affiche le dernier miroir écrit, avec son heure réelle. Avant : voir l'historique git de ce fichier.
