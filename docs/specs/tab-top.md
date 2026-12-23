# Top du jour

> La sélection de la veille en version à lire : pourquoi chaque article a été choisi, son résumé, et le vote qui règle les suivantes.

## Scope
mixte

## Finalité fonctionnelle
Le Brief donne les titres de la sélection ; ici, on la lit. Trois articles par jour au plus, retenus d'après le profil, les votes passés et les articles du jour. L'onglet répond à une question : qu'est-ce qui vaut la peine d'être lu, et pourquoi moi ? Toute date vient de la donnée : le matin, on lit la sélection d'hier et le titre le dit. Quand il n'y a pas de sélection récente, l'onglet le dit aussi, et ne montre les derniers articles arrivés que pour ce qu'ils sont.

## Parcours utilisateur
1. Ouvre « Top » depuis la navigation, la recherche rapide, Ctrl+8, ou le Brief tant que la sélection du jour n'est pas arrivée. Le titre dit de quand date la sélection : « La sélection du jour », « d'hier », « de vendredi ».
2. Lit la ligne sous le titre : ce qu'il reste à lire, puis l'état de la sélection du jour si elle manque : elle n'est pas encore arrivée, n'a pas pu être lue, ou a échoué, avec l'heure.
3. Lit le premier article, le plus grand : le motif du choix, les gestes, puis le résumé entier, en retrait. Les autres suivent, en dessous ou à côté selon la place.
4. Clique le titre ou « Lire l'article » : l'article s'ouvre dans un nouvel onglet et passe en lu. « Marquer lu » le fait sans ouvrir ; le même bouton remet à lire.
5. Donne un pouce haut ou un pouce bas. Le pouce bas demande pourquoi.
6. Une fois tout lu, « Faire la revue » devient l'action principale, avec le nombre d'articles encore à voir. Elle monte alors dans l'en-tête, ou à la visite suivante sur une seule colonne. « Copier la sélection » en donne une version datée, prête à coller.
7. Sans sélection récente, trouve « Faire la revue » dans l'en-tête dès l'ouverture, et dessous les derniers articles arrivés.
8. Dans « Les jours d'avant », choisit un jour : sa sélection prend la place de la fiche, et celle du moment rejoint la liste, où on la retrouve. Sur une seule colonne, le jour s'ouvre par-dessus, et le geste retour ramène à la sélection du moment.

## Fonctionnalités
- **Titre et ligne d'état** : le jour de la sélection dans le titre, le nombre d'articles à lire dessous. Si le choix du jour a échoué, la ligne le dit avec l'heure, et le bandeau des sources en panne ne le répète pas. Une sélection arrivée depuis le démarrage du cockpit s'affiche à l'ouverture de l'onglet.
- **Articles motivés** : chacun porte la raison pour laquelle il a été retenu, puis son résumé débarrassé de ce qui vient du flux (en-tête, renvoi, titre répété). Un résumé coupé finit sur une phrase entière, sinon sur « … ».
- **Gestes sous le motif** : ouvrir et marquer lu d'un côté, voter au bout de la ligne, comme dans le Brief. Sur le téléphone fermé, on décide du premier article sans défiler.
- **Notes d'une version** : quand la sélection retient une nouvelle version d'un outil, ses notes se lisent en liste, et le bouton dit « Lire les notes ».
- **Choix moins sûr** : une étiquette le dit quand la sélection n'était pas sûre d'elle. Rien n'est affiché quand elle l'était.
- **Articles à côté** : sur le Duo ouvert en paysage et sur ordinateur, la liste des articles de la sélection, avec ce qui est lu et le pouce donné. Celui qu'on lit y est marqué ; un clic y mène. Sur un très grand écran, ils sont tous en vue ensemble et la liste laisse sa place aux jours d'avant.
- **Lu et à lire** : ouvrir un article le marque lu, partout dans le cockpit. Un article lu s'éteint ; « Marquer non lu » annule le geste, à l'endroit où il a été fait. Un article gardé, ou devenu une idée, le reste quand on l'ouvre ; remis à lire, il quitte les gardés, et « Annuler » l'y remet.
- **Vote** : pouce haut ou pouce bas, avec quatre motifs de rejet (déjà vu, pas mon sujet, trop superficiel, rien à en tirer). Il règle les sélections suivantes. S'il n'est pas enregistré, l'écran le dit et le bouton revient à son état.
- **Les jours d'avant** : une dizaine de sélections passées, avec leur premier titre et ce qui en a été lu.
- **Plier le téléphone** : la lecture reprend au même paragraphe, pour un jour passé aussi. Quitté puis rouvert dans les dix minutes, l'onglet montre encore ce jour.
- **Copie** : la sélection affichée, avec sa date, titres, motifs, résumés et liens, dans le presse-papiers. Sans sélection récente, « Copier la liste » prend les derniers articles arrivés.
- **Sans sélection récente** : le titre dit depuis quand (« Aucune sélection depuis vendredi »), la ligne dit si la suite a échoué, « Faire la revue » est l'action de l'écran, et la fiche liste les douze derniers articles arrivés, du plus récent au plus ancien, sans classement. Un très grand écran montre aussi la première phrase de leur résumé.

## Front : structure UI
Fichiers : [cockpit/panel-top.jsx](../../cockpit/panel-top.jsx), [cockpit/styles-top.css](../../cockpit/styles-top.css). Pièces du kit : [design-system.md](../architecture/design-system.md).

| Bande | Matière | Contenu |
|---|---|---|
| `.top-head` | tôle | `Head` : titre daté, ligne d'état, alerte des sources en panne posée par la coque |
| `.top-read` | fiche | `.top-articles` : un `<article>` par choix (`.is-lead` pour le premier, `.is-read`), avec le motif, `.top-acts` (lien, `.top-check` pour marquer lu, vote au bout de la ligne), le résumé ou les notes (`.top-text`) ; puis `.top-after` (revue, copie). Sans sélection : la liste des derniers arrivés (`.top-latest`) |
| `.top-days` | tôle | `Strips` des articles de la sélection (`.top-parts`), celui qu'on lit rejoint la fiche ; puis « Les jours d'avant » (« Les autres jours » quand un jour passé est affiché) |

- Une colonne sous 800 px : en-tête, sélection, jours. `.top-parts` est alors masqué, les articles sont juste au-dessus ; un jour passé s'ouvre dans un `Sheet` pleine hauteur, que `UI.useCarried` remplit avec la fiche elle-même.
- Dès 800 px : la tôle à gauche, la fiche à droite avec son propre défilement, et la revue dans l'en-tête une fois tout lu. Sous 800 px, elle n'y entre qu'à la visite suivante (`.top-late`) et quitte alors le bas de la fiche : rien ne se décale sous le doigt, rien n'est écrit deux fois. Sans sélection récente, elle est dans l'en-tête à toutes les largeurs.
- Les articles 2 et 3 sont côte à côte entre 620 et 799 px et dès 1 080 px ; dès 1 500 px ils passent à droite du premier, et `.top-parts`, qui répéterait leurs titres, est masqué.
- `.is-bare` : aucun jour à lister, la fiche va jusqu'au bas de la fenêtre.

## Front : fonctions JS
| Fonction | Rôle | Fichier |
|----------|------|---------|
| `PanelTop({ data, onNavigate })` | L'onglet : sélection affichée, titre, ligne d'état, trois bandes | panel-top.jsx |
| `byDay(rows)` | Lignes de `daily_picks` regroupées par jour, le plus récent d'abord | panel-top.jsx |
| `usePastSelections()` | Relit les derniers jours à l'ouverture, celui du jour compris : il rejoint la sélection chargée au démarrage et la plus récente l'emporte. Écarte le jour le plus ancien si la limite a pu le couper. En échec, garde les jours déjà lus | panel-top.jsx |
| `lateness(broke, unread)` | Où en est la sélection du jour quand c'en est une autre qui s'affiche | panel-top.jsx |
| `useReading(pane, day)` | L'article en cours de lecture dans la fiche, et comment y mener | panel-top.jsx |
| `articleView.read(row)`, `byline`, `opening` | Mise en forme d'un article : source, version, date, résumé sans formules d'arXiv brutes, adresses de liens ni accueil de lettre d'information ; la première phrase qui en dit assez. Partagé par tous les écrans qui montrent un article | lib/article-view.js |
| `UI.ArticleText({ item })` | Le résumé, ou les notes d'une version en liste (`item.notes`), comme dans la Revue | ui.jsx |
| `Latest({ items, … })` | Les derniers articles arrivés, par date, quand il n'y a pas de sélection récente | panel-top.jsx |
| `UI.useVotes(data)`, `UI.Vote` | Votes connus et envoi, communs avec le Brief ; retour en arrière si l'écriture échoue | ui.jsx |
| `UI.useSamePlace()`, `UI.useCarried(…)` | Quand la largeur change, revenir au paragraphe qu'on lisait : dans la sélection du moment ; dans un jour passé, porté de la fiche à la fenêtre | ui.jsx |
| `open(t)`, `toggleRead(t)` | Marquer lu en ouvrant, sans toucher à un article gardé ou devenu une idée ; marquer lu ou remettre à lire dans `read-articles` | panel-top.jsx |
| `pick(day)` | Affiche un autre jour, depuis son début. Dès 800 px, il prend la fiche et le clavier revient au haut de la page ; sinon, il s'ouvre par-dessus | panel-top.jsx |
| `toMarkdown(title, items)` | Texte de la copie | panel-top.jsx |
| `loadDailyPicks()`, `loadArticlesToday()` | Sélection la plus récente des deux derniers jours ; articles du jour ou de la dernière journée connue (14 jours au plus) | lib/data-loader.js |

## Back : sources de données
| Table | Colonnes lues | Volumétrie |
|-------|--------------|------------|
| `daily_picks` (+ `articles` embarqué) | `pick_date, rank, why, confidence, created_at` | au démarrage, la sélection la plus récente (3 lignes) ; à l'ouverture de l'onglet, les 36 dernières lignes |
| `articles` | toutes | déjà chargés au démarrage : ceux du jour (1 000 lignes au plus) ou, si rien n'est arrivé, la dernière journée reçue (100 au plus) |
| `article_feedback` | `article_id, verdict, reason` | 200 derniers votes |
| `pipeline_health` | `status`, `last_run_at` | la ligne `veille_picks`, déjà chargée |

Une seule écriture : le vote, en `article_feedback` (clé `article_id`, avec `verdict`, `reason` et le `pick_date` de la sélection votée).

## Back : pipelines qui alimentent
- **`veille_picks`** ([pipelines/veille_picks.py](../../pipelines/veille_picks.py), [veille-picks.yml](../../.github/workflows/veille-picks.yml)) : démarre à la fin de chaque run du daily, recalcule ses règles à partir des votes (dès huit), puis retient trois articles du jour au plus.
- **Daily pipeline** ([main.py](../../main.py)) : `articles`.

## Appels externes
- **Supabase REST** : `sb.query` pour les jours précédents, `sb.write` pour le vote (fusion sur doublon).
- **Presse-papiers** : `UI.copy`, avec repli par zone de texte.
- **localStorage** : `read-articles`.
- **Télémétrie** : `veille_feedback` après un vote enregistré ; `link_clicked` par la délégation globale.

## Dépendances
- **Onglets aval** : `review` (faire la revue), `sante` (état des sources).
- **Onglets liés** : `brief` (mêmes votes, mêmes articles lus ; il mène ici tant que la sélection du jour manque), `updates` (qui montre aussi la sélection).
- **Variables d'env / secrets** : aucune côté front.

## États & edge cases
- **Sélection d'hier, choix du jour en échec** : la ligne d'état donne l'heure ; `Head` reçoit `said={["veille_picks"]}` et la coque retire cette source du bandeau. Les autres pannes y restent.
- **Dernière sélection vieille de plus de deux jours** : ce n'est plus celle du moment. La fiche montre les derniers articles arrivés, et les jours précédents restent consultables ; côte à côte, la bande « Derniers articles arrivés » y ramène ensuite.
- **Lecture en échec** : « La sélection n'a pas pu être lue », « La base n'a pas répondu », avec « Faire la revue » et « Réessayer ». Si les articles manquent aussi, la fiche le dit ; si seuls les jours précédents manquent, leur section le dit. Déjà lus, ils restent, et la ligne d'état dit que la sélection du jour n'a pas pu être lue.
- **Aucun article depuis deux semaines** : la fiche le dit et mène à l'état des sources.
- **Article sans lien** : titre en texte, pas de bouton. **Sans résumé**, ou version publiée sans notes : l'écran l'écrit.
- **Numéro de version seul** (« v2.3.0 ») : le nom de l'outil passe devant.

## Limitations connues / TODO
- [ ] Un vote se change, il ne se retire pas : la base n'autorise pas la suppression.
- [ ] La base ne garde que 800 caractères de résumé.

## Dernière MAJ
2026-12-23 : **refonte (ADR-69).** Page de lecture sur la fiche au lieu de cartes numérotées : motif, gestes, puis résumé entier. Ajoutés : les articles à côté de la fiche, les sélections des jours précédents, le vote, l'échec du choix du jour et son heure, la reprise de lecture quand on plie le téléphone. Retirés : le filtre par section (trois articles), les grands numéros, le temps de lecture (il ne mesurait que le résumé) et « La suite du classement », toujours vide.

2026-07-26 : la sélection motivée remplace les trois derniers articles arrivés et leur score inventé (`daily_picks`, `article_feedback`). Avant : voir l'historique git de ce fichier.
