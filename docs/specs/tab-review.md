# Revue du jour

> Tous les articles du jour, un par un : passer, garder ou en faire une idée.

## Scope
mixte

## Finalité fonctionnelle
Vider la pile du jour en quelques minutes, sans choisir par quoi commencer. L'écran ne montre qu'un article à la fois et trois décisions, toujours au même endroit : sous le pouce sur le téléphone, sur trois touches au clavier. L'ordre fait le tri : ce qui compte d'abord, les numéros de version à la fin.

## Parcours utilisateur
1. Ouvre « Revue » depuis la navigation, ou par « Faire la revue » dans Top du jour et le Miroir du soir. Le premier article pas encore vu s'affiche ; la ligne sous le titre dit où l'on en est, « 3 sur 48 ».
2. Lit le titre, puis le résumé ; « Lire l'article » est entre les deux. S'il vient de la sélection du jour, le motif du choix passe devant.
3. Décide : « Passer », « Garder » ou « En faire une idée ». L'article est marqué lu et le suivant prend sa place.
4. Pour une idée, une fenêtre s'ouvre avec le titre de l'article déjà écrit : le corrige ou le garde, puis « Noter ». L'idée emporte l'article, sa source et son lien ; « Idée notée » le confirme, et « Voir » l'ouvre dans le Carnet.
5. Revient en arrière avec la flèche pour relire un article ou changer d'avis ; sa décision est rappelée à côté de la source. « Suivant » repart sans rien défaire ; seul « Retirer » enlève un article gardé.
6. Ouvre « Gardés » pour retrouver ce qui a été mis de côté, le relire ou le retirer.
7. À la fin, « Revue terminée » : combien d'articles vus, gardés, et d'idées notées. Ceux qui viennent d'être gardés attendent là, avec le début de leur résumé, pour choisir par lequel commencer. « Revenir au Brief » referme la revue.

## Fonctionnalités
- **Un article à la fois** : titre, source, rubrique, date et résumé en grand. Le lien, juste avant le résumé, ouvre l'article dans un nouvel onglet, sans quitter la revue.
- **Notes d'une version** : quand un outil publie une version, ses notes se lisent en liste, groupées par nature (nouveautés, corrections, documentation).
- **Trois décisions toujours visibles** : passer, garder, en faire une idée, avec un retour en arrière à côté. Une décision se change en revenant sur l'article.
- **Avancer ne défait rien** : sur un article déjà vu, « Passer » devient « Suivant » ; sur un article gardé, « Garder » devient « Retirer ». Le bouton dit toujours ce qu'il fera.
- **Clavier** : J passe un article nouveau, et avance sans rien changer sur un article déjà vu ; K revient à l'article précédent, comme dans la Veille et les Jobs ; G garde, ou retire un article gardé, comme dans la Veille (S marche aussi) ; I pour une idée, O pour ouvrir l'article. Les flèches droite et gauche font comme J et K. Avec une souris et assez de place, la lettre est écrite sur le bouton.
- **Avancement** : « 3 sur 48 » et un trait par article, plein pendant qu'on le lit et une fois vu, plus haut s'il est gardé ou devenu une idée. Au bout, « Gardés » et leur nombre dès le premier.
- **Ordre de la pile** : la sélection du jour, puis les rubriques dans l'ordre du brief, puis les versions publiées. Ce qui a déjà été lu ailleurs est derrière soi.
- **Pile à côté** : sur le Duo ouvert en paysage et sur ordinateur, la liste entière avec la décision prise pour chacun ; un clic va à un article, sans que la liste bouge. Sur un très grand écran, ceux qu'on garde s'ajoutent aussi à droite de la lecture.
- **Idée avec son contexte** : le Carnet reçoit l'idée, et dans sa description l'article, sa source, son lien et la date de la revue. La fenêtre reste ouverte tant que l'enregistrement n'est pas fini ; s'il échoue, le texte est toujours là et l'erreur s'affiche. Un texte modifié mais pas encore noté attend sur l'appareil, même si l'on change d'onglet. Un article gardé devenu une idée reste gardé.
- **Articles gardés** : une seule liste, commune avec Veille IA et Claude, avec « Retirer » sur chaque ligne. Un article retiré reste à sa place tant que la fenêtre est ouverte, avec « Remettre ». Pour les plus anciens, le titre est relu dans la base : l'écran distingue la base qui n'a pas répondu, avec « Réessayer », de l'article qui n'y est plus, qu'on retire d'un geste.
- **Place gardée** : plier ou déplier le téléphone ramène au paragraphe qu'on lisait. Rouvert dans les dix minutes, l'onglet reprend au même article, sauf si on l'a lu ailleurs entre-temps, dans Top du jour par exemple ; sinon au premier pas encore vu.
- **Écran de fin** : le bilan de la revue, les articles gardés avec la première phrase de leur résumé, « Revenir au Brief » et « Revoir le dernier ».

## Front : structure UI
Fichiers : [cockpit/panel-review.jsx](../../cockpit/panel-review.jsx), [cockpit/styles-review.css](../../cockpit/styles-review.css). Pièces du kit : [design-system.md](../architecture/design-system.md).

| Bande | Matière | Contenu |
|---|---|---|
| `.review-head` | tôle | `Head` : titre daté, compteur, puis `.review-progress` : `.review-track` (un trait par article) et « Gardés » au bout ; annonce vocale de l'article affiché |
| `.review-read` | fiche | `.review-article` : `.review-lead` (titre, source, motif, lien) puis `.review-text` ; `.review-side`, les gardés de cette revue ; `.review-keys`, les quatre touches, sur une bande de tôle collée en bas. À la fin, `.review-recap` |
| `.review-pile` | tôle | `Strips` de toute la pile, masquée sous 800 px |

- Sous 800 px, la page défile et les touches restent collées au bas de l'écran.
- Dès 800 px, l'onglet tient dans la fenêtre : la pile et la fiche défilent chacune de leur côté.
- Dès 1 500 px, l'article garde 728 px et `.review-side` s'affiche à sa droite ; à la fin, `.review-recap` met le titre à gauche et le début du résumé à droite.
- Sur un écran très bas (téléphone couché), les touches passent sur une ligne, le compte rejoint le titre et `.review-track` s'efface.
- Un message bref se pose au-dessus des touches (`data-dock`), jamais dessus.
- À la fin, le focus va à « Revenir au Brief » : Entrée suffit. Si l'on revient sur un article, il retourne à la page, et les touches restent actives.

## Front : fonctions JS
| Fonction | Rôle | Fichier |
|----------|------|---------|
| `PanelReview({ data, onNavigate })` | L'onglet : article affiché, décisions, raccourcis, écran de fin | panel-review.jsx |
| `buildPile(read)` | Articles de la dernière journée, dans l'ordre de lecture ; figée à l'ouverture | panel-review.jsx |
| `resume(pile, read, left)` | Où la revue reprend, d'après l'article quitté (`UI.useKept`) | panel-review.jsx |
| `decide(action)`, `goNext()` | Marquer l'article, puis mener au suivant encore à voir | panel-review.jsx |
| `forward()`, `back()`, `keep()` | Passer, ou avancer d'un cran si c'est déjà décidé ; revenir ; garder, ou retirer sans quitter l'article | panel-review.jsx |
| `entryFor(a, before, action)`, `decisionOf(entry)` | Ce qu'une décision écrit dans `read-articles`, et ce qu'on en relit | panel-review.jsx |
| `settle(mark, id, entry, action)`, `release(mark, id, entry)` | Poser une décision et l'envoyer à la mesure ; ne plus garder un article, qui devient « passé », ou reste une idée. La pile et la fenêtre « Gardés » passent par là | panel-review.jsx |
| `keptIn(read)` | Articles gardés de Veille IA et de Claude ; les anciennes marques (`action: "save"`) sont converties une fois par le kit | panel-review.jsx |
| `KeptSheet` | Fenêtre des articles gardés | panel-review.jsx |
| `Shell.IdeaSheet` | Fenêtre « En faire une idée », commune avec Signaux ; `UI.drafts` y garde le texte commencé | shell.jsx |
| `UI.ArticleText({ item })` | Le résumé, ou les notes d'une version en liste (`item.notes`), comme dans le Top | ui.jsx |
| `UI.useSamePlace()` | Retient le paragraphe en cours de lecture et y revient quand la largeur change | ui.jsx |
| `articleView.read(row)`, `byline`, `opening` | Mise en forme d'un article : source, version, date, résumé sans formules d'arXiv brutes, adresses de liens ni accueil de lettre d'information ; la première phrase qui en dit assez. Partagé par tous les écrans qui montrent un article | lib/article-view.js |

## Back : sources de données
| Table | Colonnes lues | Volumétrie |
|-------|--------------|------------|
| `articles` | toutes | déjà chargés au démarrage : ceux du jour (1 000 lignes au plus) ou, si rien n'est arrivé, la dernière journée reçue (100 au plus) ; `id, title, url, source` à la demande pour les anciens articles gardés |
| `daily_picks` | `rank, why`, article embarqué | la sélection la plus récente, déjà chargée |

Une écriture en base : une ligne `business_ideas` par idée (`title`, `description`, `status`, `sector`, `labels`, `related_trends`, dates), comme une saisie au Carnet.

Dans le navigateur, `read-articles` : `{ ts, action: "skip" }`, `{ ts, action: "idea" }`, ou `{ ts, kept: true, item }` pour un article gardé (`item` porte de quoi le relire quand il a quitté la journée). La marque `kept` est celle de panel-veille.jsx ; `item.corpus` y est celui de l'onglet Claude pour un article de cette rubrique, celui de Veille IA pour les autres.

## Back : pipelines qui alimentent
- **Daily pipeline** ([main.py](../../main.py)) : `articles`.
- **`veille_picks`** : la sélection placée en tête, quand elle porte sur la même journée.

## Appels externes
- **Supabase REST** : `sb.write` pour l'idée, `sb.query` pour les anciens articles gardés.
- **localStorage** : `read-articles` ; `drafts` (idée commencée, sous `idee.<titre>`, deux mois au plus) ; `ideas-open-entry` (idée à ouvrir, lue par le Carnet).
- **Télémétrie** : `review_action { action, id }` à chaque décision, avec `skip`, `save` ou `idea`. Retirer un article gardé envoie `skip`, ou `idea` s'il en était aussi devenu une ; le remettre envoie `save`. Avancer sur un article déjà vu n'envoie rien. `idea_captured` avec `source: "revue"` après une idée enregistrée ; `link_clicked` par la délégation globale.

## Dépendances
- **Onglets aval** : `brief`, `ideas`, `sante`.
- **Onglets amont** : `top`, `evening`.
- **Onglets liés** : `updates` et `claude`, qui partagent les articles gardés.
- **Pipelines** : daily, `veille_picks`.

## États & edge cases
- **Articles d'un autre jour** : le titre le dit (« Revue d'hier », « Revue de vendredi »).
- **Tout est déjà vu à l'ouverture** : l'écran de fin, avec « Revoir le dernier ». **Rien de gardé** : il le dit, « Rien de gardé cette fois ».
- **Aucun article depuis deux semaines** : « Rien à passer en revue », et un lien vers l'état des sources.
- **Lecture en échec** : « Les articles n'ont pas pu être lus », « La base n'a pas répondu », avec « Réessayer ».
- **Article sans résumé ou sans lien** : l'écran l'écrit, ou retire le bouton.
- **Ancien article gardé introuvable en base** : la fenêtre en donne le nombre.

## Limitations connues / TODO
- [ ] La pile vient des articles lus au démarrage du cockpit : un article arrivé depuis attend le démarrage suivant.
- [ ] Une idée notée ne se défait qu'au Carnet, et l'article reste ici marqué « idée notée ».
- [ ] Les articles gardés vivent dans le navigateur : ils ne passent pas du téléphone à l'ordinateur.

## Dernière MAJ
2026-12-23 : **refonte (ADR-69).** La revue parcourt vraiment les articles du jour : elle n'en montrait que trois. « Garder » se retrouve (fenêtre « Gardés », liste commune avec Veille IA) et « En faire une idée » crée l'idée avec son article au lieu d'ouvrir le Carnet vide. Ajoutés : la pile à côté sur grand écran, la touche O, la décision rappelée. J et K prennent le sens qu'ils ont ailleurs : J avance, K revient (K passait un article, J revenait). Avancer ne défait plus jamais une décision : c'est « Retirer » qui enlève un article gardé. L'écran de fin propose de lire ce qu'on a gardé. Retirés : « Quitter » (la navigation est toujours là) et les félicitations.

2026-04-25 : création de l'onglet. Avant la refonte : voir l'historique git de ce fichier.
