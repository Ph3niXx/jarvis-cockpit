# Système de design du cockpit

> L'identité visuelle en un document : l'idée, les matières, les mots, les pièces, les écrans. À lire avant de toucher à un onglet. Décision : ADR-69 dans [decisions.md](decisions.md).

Fichiers : [`cockpit/tokens.css`](../../cockpit/tokens.css) (couleurs, polices, mesures), [`cockpit/ui.css`](../../cockpit/ui.css) et [`cockpit/ui.jsx`](../../cockpit/ui.jsx) (les pièces, `window.UI`), [`cockpit/shell.css`](../../cockpit/shell.css) et [`cockpit/shell.jsx`](../../cockpit/shell.jsx) (la coque, `window.Shell`), une feuille `styles-<onglet>.css` par onglet. Exemple complet : `home.jsx` et `styles-brief.css`.

## 1. L'idée

L'application s'appelle un cockpit : elle en est un. Trois matières, et chaque contenu a la sienne.

| Matière | Classe | Ce qu'elle porte |
|---|---|---|
| Tôle peinte (turquoise des cockpits, profond la nuit) | `.on-panel`, par défaut | l'application : en-tête, commandes, listes, navigation |
| Verre noir | `.on-glass` | les instruments : chiffres et état, rien d'autre |
| Fiche (blanc froid ; sombre et teintée la nuit, texte clair) | `.on-paper` | ce qu'on lit : textes, détail d'une chose choisie, tableaux |

Une classe `.on-*` change d'un coup `--bg --tx --tx2 --line --line-2 --fill --fill-2 --field --bad --warn --good --solid --on-solid --serie-1..3`. Une pièce posée sur une matière prend donc les bonnes couleurs sans rien savoir d'elle, et la nuit ne demande aucune ligne de plus. **Une couleur ne s'écrit en dur que dans `tokens.css`** (`tests/test_design_tokens.mjs`).

**Le cockpit sombre.** Un voyant allumé (fond rouge ou ambre plein) demande un geste, maintenant. Ce qui est connu, ancien ou simplement mauvais reste sur case éteinte, valeur teintée. Quand tout va bien, rien n'est allumé. Un voyant ne décore jamais.

**Une seule chose domine par écran** : la réponse à la question qu'on se pose en ouvrant l'onglet. Un seul grand nombre (48 px), une seule action pleine (`Btn kind="solid"`).

## 2. Écrire

- Le titre, ou la ligne sous le titre, dit la nouvelle en une phrase tirée des données : « 5 offres à trancher », « Rien de prévu cette semaine ». Pas une description de l'onglet.
- Phrases courtes, majuscule en début de phrase seulement, verbe d'action sur les boutons. Un geste garde son nom du bouton jusqu'au message, et d'un onglet à l'autre : Marquer lu, Marquer non lu, Garder, Écarter, Épingler, Désépingler. « Voir les 4 autres » déplie, puis « Replier » ; « Afficher les 40 suivants » charge la suite (`Rest`).
- Le cockpit dit « tu » ; « mon » et « mes » seulement dans le nom d'un onglet. On écrit « choisis » plutôt que « touche » : la souris existe aussi.
- La ligne sous le titre ne prend un point final que si elle porte deux phrases : `Head meta` reçoit une phrase, ou un tableau de phrases dont il pose lui-même les points.
- **Un geste dit ce qu'il va faire**, pas l'état où l'on est : « Épingler », puis « Désépingler ». Un filtre allumé s'éteint en le retouchant : pas de puce « Tout ».
- Une **collecte** est le programme, un **relevé** ce qu'il rapporte, un scan ne se dit que pour Jobs.
- Une lecture ratée se dit partout de la même façon : « Les offres n'ont pas pu être lues », « La base n'a pas répondu. », bouton « Réessayer ». Jamais « illisible » ni de message technique.
- Jamais de tiret cadratin, de suite « A · B · C », d'étiquette en capitales, de surtitre, de numéro décoratif, d'emoji, de mot en couleur dans un titre. Une valeur absente s'écrit « – » (`fmt.none`). Seul un lien qui quitte le cockpit porte une flèche, après ses mots (`Ext`).
- Une source arrêtée n'affiche pas des zéros : elle dit depuis quand, et montre ses dernières données réelles. Quatre vides se distinguent : rien encore, aucun résultat, tout est fait, lecture impossible.
- Nombres et dates par `UI.fmt` ; toute formulation temporelle vient de la donnée. Le moment d'un article s'écrit par `fmt.when` : « 16 h 07 », « hier à 9 h 12 », « samedi à 9 h 12 », « 4 déc. ». Une durée écoulée par `fmt.ago` : « il y a 3 h ». Un jour par `fmt.date` : « 1er octobre », avec l'année si ce n'est pas la nôtre. Un texte écrit par une routine passe par `fmt.prose`, qui en retire les tirets et les « 07h38 ».
- Titre, résumé, source, rubrique et date de parution (`publishedAt`) d'un article viennent de `lib/article-view.js`, partout.
- Apostrophe droite dans le texte courant et dans le code, courbe dans les titres (`fmt.apos` ; `Head` s'en charge). Les articles et le clavier de l'iPhone mélangent les deux : une recherche les confond.
- Une recherche se comprend d'une seule façon (`lib/search-words.js`) : tous les mots, dans n'importe quel ordre, un mot français et son équivalent anglais, un mot court en entier.

## 3. Caractères et mesures

B612, dessinée pour les écrans de cockpit d'Airbus, porte tout le texte. Archivo large (600) porte les titres et les grands nombres, rien d'autre. Les deux sont servies par l'application (`assets/fonts`, licence OFL).

Texte : 16 px, contrôles 15, légendes 14, 13 au plus petit. Ce qu'on lit a ses deux tailles, le nom (`--t-article`, 23 à 28 px) et le texte (`--t-read`, 17 ou 18 px), les mêmes dans la Veille, la Revue, le Top, le Wiki et le Miroir. Espaces `--s-1..7` (4 à 48). Rayons `--r-1..3` (5, 8, 14) : le verre est arrondi, la fiche et la tôle ne le sont pas, rien ne porte d'ombre sauf ce qui flotte. Cibles : 44 px au doigt, 38 à la souris (`--tap`). Une lecture longue se limite à `--measure`, 68 signes en moyenne (dans B612, `68ch` en ferait 96) ; rien d'autre n'a de `max-width`.

## 4. Les pièces (`window.UI`)

| Famille | Pièces |
|---|---|
| Structure | `Page` (variantes `is-split`, `is-list`), `Band on`, `Glass`, `Head` (obligatoire, premier enfant de la première bande), `Section` (`fold`), `Split` (liste et fiche), `Sheet`, `More`, `HeadSlot` (ce que la coque glisse sous le titre) |
| Instruments | `Lamps`, `Lamp`, `Stats`, `Stat`, `Meter`, `Bars`, `Legend`, `Tip` |
| Listes | `Lines` (points de conduite), `Facts` (4 données clés), `Strips`, `Strip`, `List`, `Row`, `Rest` (la suite d'une liste), `Poster`, `ArticleText` (texte d'un article, ses puces et ses noms de code), `Opening` (une phrase dont le sujet se lit en gras) |
| Commandes | `Btn`, `Ext`, `Seg`, `Chips`, `Chip`, `Search`, `Select`, `Field`, `Tag`, `Vote` |
| États | `Empty`, `Notice`, `Skeleton` |
| Outils | `fmt`, `useStored`, `useKept`, `drafts`, `useRead`, `useVotes`, `useSamePlace`, `useCarried`, `useKeys`, `useRoom`, `useWidth`, `useMedia`, `useAway`, `toast`, `dock`, `track`, `clip`, `copy`, `download`, `csv`, `safeProse`, `unfold`, `toTop`, `glide`, `scroller`, `bookmark`, `cx` |

Chaque pièce est décrite au-dessus de sa définition dans `ui.jsx`. Ce qui se décide dans le kit ne se refait pas dans un onglet :

- **`Head`** reçoit de la coque l'alerte des sources en panne de l'onglet : un onglet sans `Head` la perd. Quand la phrase de titre dit déjà la panne, `said={["id de la source"]}` évite de la répéter. Une lecture ratée au démarrage s'annonce de la même façon, « Lecture incomplète » (`Shell.UnreadNotice`), avec un bouton pour réessayer.
- **`Split`** montre liste et fiche côte à côte dès 800 px, et ouvre la fiche en pleine hauteur en dessous. Quand on plie le téléphone, la fiche passe d'une place à l'autre sans être reconstruite (`useCarried`, qui sert aussi aux jours passés du Top et du Miroir) ; si une autre fenêtre est ouverte, elle attend son tour. Une fiche montrée d'office et déjà lue compte comme choisie (`onHold`) : plier ne la ferme pas.
- **Sur PC, la liste défile seule**, sa barre posée contre la fiche ; au doigt, c'est la page. Un onglet remonte par `UI.toTop()` et lit la position sur `UI.scroller()`, jamais sur `#main-content`.
- **Les marges** latérales, celles du volet et la largeur des boutons de son pied viennent du kit : d'un onglet à l'autre, le titre ne bouge pas d'un pixel.
- **`useRead()`** rend `[lus, marquer, démarquer]`, commun à tous les onglets de veille ; chaque geste rend sa fonction d'annulation, qui ne touche que les articles concernés.
- **`Btn busy`** : une action en cours garde sa place, son mot et le focus.
- **Au pied d'une fiche**, l'action principale est la première à gauche.
- **Une barre d'actions collée en bas** porte `data-dock` : le message bref se pose au-dessus. Si elle apparaît après lui, `ref={dock}` le fait remonter.
- **`useKeys(touches, dedans)`** : muet pendant une saisie et sous toute fenêtre, sauf la fiche de l'onglet quand elle s'ouvre par-dessus la liste (`dedans` est son sélecteur). Aucun onglet n'écoute le clavier lui-même, sauf « Classer » (Mes jeux) et la fenêtre d'une idée, qui ont leurs propres touches.
- **Une rangée de filtres** (`Chips className="is-scroll"`) défile au doigt et passe à la ligne à la souris. **Une affiche absente** se remplace par le pictogramme donné à `Poster icon`.
- **Une collecte** porte partout le nom de sa case dans Santé (`briefView.nameOf(row)`).
- **Confirmations, saisies, messages brefs** : `cockpitConfirm`, `cockpitPrompt` et `toast` (`lib/dialog.js`), jamais `alert`. Les fenêtres sont des `<dialog>` natifs : le focus, Échap et le premier plan sont gérés par le navigateur ; dans un `Sheet`, le champ à remplir d'abord porte `data-autofocus`.
- **Une fenêtre où l'on écrit** est une fiche (`on="paper"`) et porte son bouton d'enregistrement en tête (`actions`) : au pied, le clavier du téléphone le couvrirait. Son titre nomme la chose, pas le geste. « En faire une idée » est la même partout (`Shell.IdeaSheet`).
- **Un texte commencé ne se perd pas** : `drafts.keep(clé, texte)` le garde sur l'appareil tant qu'il n'est pas enregistré, `drafts.under(préfixe)` le retrouve. La correction d'un texte de la base garde aussi sa version de départ (`{ text, from }`) : `drafts.follow(brouillon, texte en base)` dit s'il a changé ailleurs entre-temps.
- **Un seul message bref à la fois** : `toast()` remplace le précédent et rend de quoi le fermer ; une erreur ne cède qu'à une autre erreur.
- **Écrire dans la base** : `sb.write(méthode, chemin, corps)` rend les lignes touchées et lève s'il n'y en a aucune ; `sb.query(table, filtres)` lit ; trente secondes au plus dans les deux cas. Un geste s'affiche tout de suite et revient en arrière si l'écriture échoue.
- **Du HTML écrit ailleurs** ne s'affiche que par `safeProse` (ADR-72), un tableur ne reçoit que du `csv`.
- **Un terme du wiki** se souligne tout seul dans les textes d'articles et partout où l'on pose `data-wiki-terms`.

Graphiques : trois séries au plus (`--serie-1..3`, validées sur chaque matière : contraste 3:1 et daltonisme), une seule échelle, la couleur suit la chose (`--tiktok`, `--youtube`, `--instagram`), le titre dit la conclusion, un tableau équivalent pour les lecteurs d'écran.

## 5. La feuille d'un onglet

- Un fichier court, un préfixe de classe par onglet. Il n'est dans aucune couche : il l'emporte sur le kit (`@layer base, ui, shell`). On ne redéfinit pas `.u-*` globalement.
- On mesure la zone de contenu, jamais l'écran : `@container main (min-width: 620px)`, `800px`, `1080px`, `1500px`.
- Colonnes en `minmax(0, 1fr)`, `min-inline-size: 0` sur les enfants flex, aucun débordement horizontal.
- Interdits : `100vh` et ses variantes (une part de `dvh` reste permise pour plafonner une hauteur), `transition: all`, `backdrop-filter`, `!important`, `position: fixed`, animation d'entrée, ombre décorative.
- Un lien peut ouvrir un onglet à un endroit précis (une fiche, un épisode, un jour) : il pose une clé que l'onglet lit et efface en s'affichant. La coque connaît ces clés (`AIMS`, `app.jsx`) et ne remonte pas l'onglet quand ses lignes sont relues.
- Le DOM ne dépend pas de la largeur : plier, déplier ou tourner ne perd ni la position, ni la saisie, ni la sélection. Le kit ramène la page et la fiche ouverte au paragraphe qu'on lisait, la liste à la dernière bande touchée (`keepPlace`, `ui.jsx`). Un onglet quitté puis rouvert dans les dix minutes retrouve son filtre, sa recherche et son choix (`UI.useKept`) ; le geste retour y ramène à la ligne qu'on lisait, téléphone plié entre-temps ou non (`UI.bookmark`).

## 6. Les écrans

| Écran | Zone utile | Navigation |
|---|---|---|
| PC, 1 100 px et plus | fenêtre moins 248 px | panneau à gauche, tous les onglets ; Ctrl+B le réduit |
| Petite fenêtre de PC | fenêtre moins 84 px | rail à gauche |
| iPhone Duo fermé, debout | 382 × 678 | colonne système à droite, ancrée en bas |
| iPhone Duo ouvert, couché | 867 × 669 | colonne système à droite, ancrée en bas |
| iPhone Duo ouvert, debout | 669 × 951, rien à toucher dans les 82 px du haut | barre en bas |
| iPhone Duo fermé, couché | 594 × 466 | barre basse, sur une ligne |
| Autres téléphones | largeur entière | barre en bas |

L'iPhone Duo garde une colonne de 84 px pour l'heure et la caméra, à droite, sur laquelle la page peut peindre (`env(safe-area-inset-right)`). Sous iOS 27.2 cette colonne est hors de la page et l'inset vaut 0 ; la même icône peut s'ouvrir dans les deux géométries. On ne code donc jamais 84 en dur : `shell.jsx` sonde l'inset et pose `<html data-sys>`, le CSS fait le reste.

- **La fenêtre ne défile jamais**, seul `.main` défile (ou, sur PC, la liste d'une page « liste et fiche »). Après une rotation ou un retour d'arrière-plan, iOS peut retirer 82 px à la fenêtre (bugs WebKit [336399](https://bugs.webkit.org/show_bug.cgi?id=336399) et [322083](https://bugs.webkit.org/show_bug.cgi?id=322083)) : tout doit tenir à 587 px de haut. `useScreenRepair` rebascule `viewport-fit` quand l'écart se mesure.
- Ouvert, on montre plus, pas plus gros. Le pli tombe au milieu de l'écran, à 475,5 px sur 951 : les deux bandes s'y partagent (1,2146 pour 1, colonne système comprise ou non), une fenêtre tient sur la moitié droite, aucun bouton ne tombe dessus. Sur un PC, sans pli à respecter, la liste garde 440 px et la fiche prend le reste.
- Pas de `interactive-widget=resizes-content` (défectueux sous 27.3). Clavier ouvert, il reste environ 320 px : le champ et son bouton doivent y tenir. Champs à 16 px au moins, sinon iOS zoome.
- Pas de geste horizontal qui parte d'un bord : le système y prend le retour en arrière.
- Une version publiée pendant que l'application est ouverte se propose dans un message bref (`lib/version.js`), jamais d'office.
- **Le geste retour ferme la fenêtre ouverte**, il ne change pas d'onglet : chaque `Sheet` ouvert compte une étape dans l'historique (`history.state.sheet`, `cockpit/ui.jsx`), rendue quand il se ferme, et que `handleNavigate` remplace quand on part vers un autre onglet.
- Une application restée en mémoire deux heures, ou une demi-heure après un changement de jour, se recharge au retour si la base répond, sauf texte commencé, ou fenêtre ouverte le jour même.

## 7. Thème et installation

Jour ou nuit : réglage « Auto, Jour, Nuit » (`cockpit/lib/theme.js`, bloquant, avant les feuilles de style). En automatique, la nuit suit l'appareil et tombe de toute façon de 22 h à 6 h.

- **Une seule couleur de fond** pour la page, l'en-tête, la barre, les deux manifestes, `theme-color` et les écrans de lancement (`tests/test_theme.mjs`) : c'est elle qu'iOS étend sous l'heure et dans la bande que la page ne peut pas peindre.
- **Pas de balise `apple-mobile-web-app-status-bar-style`** : `black-translucent` décale la page sur le Duo. L'heure prend la couleur qui contraste avec l'élément opaque du haut (`.main-cap`), qui doit rester opaque, plus haut que 10 px et sans flou.
- Icônes : 180 px opaque pour l'iPhone, 192 et 512 arrondies pour le PC, 1024 pleine (`maskable`). Dessins sources : `assets/icon-*.svg`.
- Icône, nom et écrans de lancement ne sont lus que lorsqu'on ajoute l'application à l'écran d'accueil : un changement demande de retirer l'icône et de la remettre. **Cela efface ce que l'appareil est seul à garder** (ADR-69) : session, articles lus et gardés, notes et jours épinglés de l'Historique, épingles du Wiki, termes suivis, recherches gardées, brouillons et filtres. Rien de cela n'est en base ni dans l'export de Santé : relever d'abord ce qui compte, ou garder l'ancienne icône.

Consignes d'Apple : [Designing for iPhone Duo](https://developer.apple.com/design/human-interface-guidelines/designing-for-iphone-duo), [Safari 27.1](https://webkit.org/blog/18486/webkit-features-for-safari-27-1/).

## 8. Avant de publier

Regarder chaque écran du tableau ci-dessus, de jour et de nuit, avec des données réelles, vides, et base en panne. Le banc photographie les 28 onglets en une demi-minute et relève les erreurs, les débordements, les textes superposés, les contrastes et les cibles trop petites :

```
node tests/banc/captures.mjs --sortie=../captures --donnees=../donnees --ecrans=pc,ext,int,intp --theme=nuit
```

Les données (un fichier JSON par table) et les captures restent hors du dépôt, qui est public : le banc refuse d'y toucher. Sans `--donnees`, il montre une base vide ; `--panne` simule une base muette ; `--gestes` appuie ensuite sur tout, écrit dans tous les champs et rend les erreurs avec le geste qui les a causées (une photo ne dit pas qu'une recherche fait tomber l'onglet).

Tests : `test_design_tokens.mjs` (contrastes, couleurs en dur, règles interdites), `test_theme.mjs` (fond unique, têtes de page), `test_panels.mjs` (chaque onglet est branché de bout en bout), `test_ui_kit.mjs` (nombres, dates, articles lus et gardés, pièces citées ici), `test_icons.mjs`, `test_global_names.mjs`, `test_free_names.mjs`.
