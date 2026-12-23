# Jarvis Lab

> Le manuel du cockpit : fiches des onglets, schémas, modes d'emploi et décisions.

## Scope
perso

## Finalité fonctionnelle
Comprendre comment le cockpit est fait, et pourquoi, sans ouvrir le dépôt. Rien n'est recopié ni résumé : chaque page est lue dans le fichier du projet qui fait foi, donc corriger le fichier corrige la page. L'affichage le met en page (titres en clair, listes, paragraphes plus courts) sans en changer un mot. Les schémas montrent en plus l'état réel des collectes : on voit à quel endroit une donnée s'arrête. « Jarvis » est ici le nom du cockpit, pas l'assistant local retiré en novembre 2026.

## Parcours utilisateur
1. En tête de liste, « Vue d'ensemble » ; dessous, quatre rayons : Onglets, Schémas, Guides, Décisions. Sur PC et sur le téléphone ouvert en largeur, la vue d'ensemble est déjà ouverte à côté, et sa ligne est allumée.
2. Un geste sur une ligne ouvre sa page, à côté de la liste ou dans une fenêtre selon la place. Avec de la place, changer de rayon ouvre sa première page ; au téléphone, rien ne s'ouvre sans un geste.
3. Dans la liste, chaque onglet dit en une phrase à quoi il sert. Sa fiche dit à quel rythme il se met à jour et comment vont ses collectes, puis son parcours et ses fonctions. Les parties techniques sont repliées.
4. « Ouvrir l'onglet » y mène. « Sommaire » saute à une partie du document ; sur un très grand écran, il reste affiché à droite.
5. Dans la vue d'ensemble, toucher une pièce isole ses liaisons et la décrit. Dans un trajet ou dans les horaires, toucher une collecte ouvre sa fiche dans Santé.
6. Un mot tapé dans la recherche est cherché dans tous les documents. Le résultat choisi s'ouvre au bon passage, mots surlignés.
7. Un renvoi à une décision ou à un autre document s'ouvre sur place, comme les décisions voisines listées à côté ou au bas d'une décision. « Revenir à » ramène à la page d'avant, là où on la lisait.
8. Dans un guide, « Copier » prend une commande d'un geste.
9. L'icône « Relire les documents », en tête de l'onglet, va chercher les dernières versions sans recharger le cockpit.

## Fonctionnalités
- **Fiche d'un onglet** : son rythme, l'état de chaque collecte qui l'alimente, la date de la dernière révision, puis le texte sous des titres en clair (« À quoi il sert », « Comment s'en servir », « Ce qu'il fait », « Ce qui manque »). Tout en bas, les tables lues et écrites et les appels extérieurs. Un onglet retiré du cockpit n'apparaît plus.
- **Fiches vieillies** : la ligne sous le titre compte celles qui ont plus de trois mois de retard sur la dernière revue, et la liste les marque « à revoir ».
- **La phrase de chaque onglet** : écrite en entier dans la liste, sur tous les écrans.
- **La liste suit la page** : ce qui est à lire est allumé dans la liste. Au téléphone, refermer la fenêtre ramène à la ligne de départ.
- **Vue d'ensemble** : les pièces du cockpit et ce qui les relie, avec le nombre de collectes à l'arrêt ou en échec. Toucher une pièce éteint le reste ; la liste « Qui appelle qui » dit comment chaque liaison se fait.
- **Trajet d'une donnée** : sept parcours, de la source à l'onglet qui la montre. Les tuyaux prennent la couleur des collectes : rouge là où ça ne passe plus, ambre quand un passage échoue sans rien figer, vert si toutes sont à jour, gris sinon (au repos, en pause, inconnu). Une table que le parcours ne fait que lire nomme qui l'écrit ; à partir de trois, elles tiennent dans une seule case, et le détail se lit dessous. Ensuite, les étapes, puis ce qu'il faut savoir.
- **Les mots de Santé** : une collecte porte ici le même nom, le même état et le même compte que dans Santé. Celle que le dernier contrôle ne connaît pas le dit, et ne s'ouvre pas.
- **Horaires des collectes** : les passages du jour sur un ruban de 24 heures, l'heure du prochain, puis la liste à l'heure de l'appareil. Celles qui partent sans heure fixe et celles qui ne passent plus sont à part.
- **Tables** : pour chaque table, qui l'écrit et quels onglets la lisent, avec une recherche par table, onglet ou collecte. Les tables hors service sont repliées, avec la raison de leur retrait.
- **Guides** : brancher une source, tenir les routines distantes, faire évoluer le cockpit. Les commandes se copient d'un geste. La fiche d'une panne, dans Santé, ouvre directement le bon guide, et un bouton y ramène.
- **Journal des décisions** : toutes les décisions du projet, de la plus récente à la plus ancienne, par mois. Chacune se lit par parties (contexte, décision, conséquences), ses points numérotés en liste, puis celles qui la citent et celles qu'elle cite. Une décision remplacée est estompée et mène à celle qui la remplace.
- **Recherche** : dans les titres et le texte entier des quatre rayons, noms de tables et de collectes des schémas compris, avec un extrait du passage. Le nombre de pages trouvées s'écrit sous le titre. Six résultats par rayon, le reste à la demande. Chercher une table ouvre la liste des tables déjà filtrée.
- **Reprendre sa lecture** : quitter Jarvis Lab et y revenir dans les dix minutes rend la même recherche et la même page, au même endroit. Plier ou déplier le téléphone les garde aussi.
- **Fichier absent, mal écrit ou non lu** : seule sa page est touchée. Elle nomme le fichier, dit pourquoi, et propose de réessayer.
- **Hors ligne** : un document déjà ouvert sur l'appareil reste lisible.

## Front : structure UI
Fichiers : [cockpit/panel-jarvis-lab.jsx](../../cockpit/panel-jarvis-lab.jsx), [cockpit/styles-jarvis-lab.css](../../cockpit/styles-jarvis-lab.css) (préfixe `jl-`). Route `"jarvis-lab"`.

`UI.Split` : la liste sur la tôle, la page sur papier dans le volet (dès 800 px de zone utile) ou dans une fenêtre. Les schémas (`UI.Glass`) sont en verre noir.

| Zone | Contenu |
|---|---|
| en-tête | `Head` et l'icône « Relire les documents », puis `Search` |
| `.jl-top`, `.jl-rayons` | hors recherche : « Vue d'ensemble », puis le `Seg` des rayons |
| `.jl-list` | `Shelf` (onglets, schémas, guides), `Journal` (décisions), ou `Results` (recherche) |
| `.jl-page` | `.jl-head` (retour, titre, chapeau ou date), `.jl-side` (données clés, sommaire dès 1 500 px ; pour une décision, ses voisines, à droite dès 1 500 px et sous le texte ailleurs), `.jl-body` (texte) ; ou un schéma, dont les blocs de texte passent sur deux colonnes (`.jl-calls` et les horaires dès 1 080 px, `.jl-pair` dès 1 500 px) |
| pied | « Ouvrir l'onglet », et le sommaire en liste déroulante à partir de quatre parties |

- Une page a une clé « rayon:nom » : `tab:jobs`, `map:hours`, `map:flow/veille-ia`, `doc:secrets`, `adr:69`. Un autre onglet peut en demander une par `localStorage["jarvis-lab-open"]`, sous la forme `{ page, from }` pour qu'on puisse y revenir (la clé seule est acceptée) ; Santé reçoit de même `sante-open`.
- État de l'onglet : `open` (page choisie), `view` (rayon), `home` (la vue d'ensemble tient la page tant qu'on n'a touché à rien), `words` (mots à surligner), `trail` (pages quittées par un lien, avec leur position). `UI.useKept` le garde dix minutes quand on quitte l'onglet, avec la recherche, la position de lecture et les listes dépliées ; une page demandée par un autre onglet repart de zéro.
- Les schémas n'allument aucune case : l'alarme se dit une fois, dans Santé. Ils sont seulement teintés, et rien n'est vert qui ne soit à jour et mesuré.
- Une phrase d'onglet a jusqu'à quatre lignes ; sa rangée garde au moins 75 px, pour que la liste ne bouge pas quand les phrases arrivent.
- À l'affichage, `soft()` remplace les tirets longs, les points médians et les dates ISO des documents, et lie un nombre à son unité. `PARTS` traduit les titres du modèle de fiche ; les ancres gardent le titre écrit. Les fichiers ne changent pas.
- Dans la vue d'ensemble, une pièce n'est jamais plus étroite que son nom ; sous 1 080 px, celle des collectes prend plus de place.

## Front : fonctions JS

| Fonction | Rôle | Fichier |
|----------|------|---------|
| `PanelJarvisLab({ data, onNavigate })` | L'onglet : page ouverte, rayon, recherche, relecture | panel-jarvis-lab.jsx |
| `MAPS`, `GUIDES`, `__ARCH_FLOW_SLUGS`, `tabGroups()` | Ce que le Lab range. Les onglets viennent de `COCKPIT_NAV` | panel-jarvis-lab.jsx |
| `read(path)`, `load(path)`, `reread()` | Lire un fichier (une fois par session), tout relire sans effacer ce qui ne répond pas | panel-jarvis-lab.jsx |
| `useFile(path)`, `useData(path)`, `Missing` | Texte, puis YAML ou JSON ; page d'un fichier absent, mal écrit ou non lu | panel-jarvis-lab.jsx |
| `askedPage()`, `startAt(asked)`, `placeOf()`, `putBack()` | Page demandée par un autre onglet ; état de départ ; garder et rendre la position, les parties dépliées et le lien suivi | panel-jarvis-lab.jsx |
| `readDoc(src, kind)` | Markdown (`marked`) filtré par `DOMPurify`, puis découpé par titres : renvois `ADR-NN`, liens entre documents, tableaux à défilement, commandes à copier, parties techniques d'une fiche repliées. `kind` : `"tab"`, `"doc"` ou `"adr"` | panel-jarvis-lab.jsx |
| `soft(text)`, `partName(title)`, `dayOf(iso)` | Ponctuation, nombres et dates à la française ; titre en clair d'une partie de fiche | panel-jarvis-lab.jsx |
| `readDecisions(text)`, `kinOf(d, list)` | Découpe `decisions.md`, une décision par titre `## ADR-NN` ; celles qui la citent et celles qu'elle cite | panel-jarvis-lab.jsx |
| `shaped(body)`, `pointed(text)`, `aired(text)` | Une décision en parties titrées, ses « (1) … (2) … » en liste, ses longs paragraphes coupés en fin de phrase, sans changer un mot | panel-jarvis-lab.jsx |
| `Overview`, `route(host, edges)` | Vue d'ensemble ; tracé des liaisons mesuré sur les pièces, avec le moins de croisements possible | panel-jarvis-lab.jsx |
| `Flow`, `Hours`, `Tables`, `writersOf()` | Trajet, horaires (crons UTC à l'heure de l'appareil), tables ; qui écrit une table, d'après `dependencies.yaml` | panel-jarvis-lab.jsx |
| `healthOf(rows, now)` | État et comptes des collectes, tirés de `santeView.boardModel` et `TILE_NAMES` | panel-jarvis-lab.jsx |
| `find(query)`, `searchable(text, tab)`, `shownIn(path, text)`, `useFound(query, turn)`, `Results`, `useMarks()` | Recherche plein texte ; le texte cherché est celui qu'on lit, titres en clair compris ; ce qu'un schéma montre, tiré de son YAML ; mots surlignés par l'API CSS Highlight | panel-jarvis-lab.jsx |
| `cutAt(total, wanted)` | Où couper une liste : quarante lignes (décisions, tables) ou six résultats par rayon, jamais pour une seule ligne de plus. La suite vient par `UI.Rest` | panel-jarvis-lab.jsx |
| `PanelJarvisLab.guides`, `PanelJarvisLab.part(name, title)` | Les guides que Santé peut ouvrir ; une partie de l'un d'eux en HTML filtré, que Santé écrit dans sa fiche | panel-jarvis-lab.jsx |

Tests : `node tests/test_jarvis_lab.mjs` (mise en page des décisions et des fiches, sur le vrai journal compris, rythme d'un onglet et texte de la recherche).

## Back : sources de données
Aucune table lue par l'onglet : `data.pipeline_health` est déjà chargée au démarrage. Le reste vient de fichiers servis avec le site.

| Fichier | Sert à |
|--------|--------|
| `docs/specs/tab-<slug>.md` | la fiche de chaque onglet (28) |
| [docs/specs/index.json](index.json) | la date de révision des fiches |
| [jarvis/spec.json](../../jarvis/spec.json) | la phrase de chaque onglet (`description`, recopiée de sa fiche) et son rythme (`frequency`) |
| [docs/architecture/layers.yaml](../../docs/architecture/layers.yaml) | la vue d'ensemble |
| [docs/architecture/pipelines.yaml](../../docs/architecture/pipelines.yaml) | les horaires, et la pause d'une collecte que le relevé ne connaît pas |
| [docs/architecture/dependencies.yaml](../../docs/architecture/dependencies.yaml) | les tables, la partie « Tables et appels » d'une fiche, et l'auteur d'une table seulement lue dans un trajet |
| `docs/architecture/flows/*.yaml` | les trajets (7 affichés) |
| [docs/architecture/decisions.md](../../docs/architecture/decisions.md) | le journal des décisions |
| douze documents de `docs/` | les guides (`GUIDES`) |

Lecture à la demande, un fichier par page, en `cache: "no-cache"` : le serveur dit à chaque fois s'il a changé, et la copie du navigateur sert sans réseau. La première recherche lit les 51 documents.

## Back : pipelines qui alimentent
- Aucun. Les fichiers sont écrits à la main ; la CI vérifie leur accord (`validate-spec.yml` pour le catalogue des onglets, `validate-arch.yml` pour l'architecture, `lint-specs.yml` pour le vocabulaire des fiches).

## Appels externes
- Aucun en dehors des fichiers du site. Les liens vers l'extérieur contenus dans un document s'ouvrent dans un nouvel onglet.
- Aucune écriture. Télémétrie : `link_clicked` par la délégation globale, rien de propre à l'onglet.

## Dépendances
- **Onglets** : tous peuvent être ouverts d'ici ; Santé dans les deux sens. Forme y ouvre le mode d'emploi d'une source arrêtée.
- **Bibliothèques** : `marked`, `DOMPurify`, `js-yaml`. Sans les deux premières, un document s'affiche en texte brut ; sans la troisième, un schéma dit pourquoi il ne s'ouvre pas.
- **Variables d'env / secrets** : aucune.

## États & edge cases
- **Fichier absent (404), mal écrit ou non lu** : la page le dit, avec le nom du fichier et la ligne fautive si le YAML la donne. La liste et les autres pages marchent.
- **Sommaire des dates ou catalogue absent** : ni « à revoir » ni phrase dans la liste, pas de rythme sur la fiche ; tout le reste s'affiche.
- **Relecture incomplète** : un message le dit, l'ancien texte reste.
- **Recherche sans résultat** : dite comme telle. Les documents qui n'ont pas pu être lus sont comptés à part.
- **Contrôle de santé arrêté** : ce qui allait bien redevient neutre sur les schémas et le compte dit « état inconnu » ; une panne déjà connue reste teintée. Même mot quand la plupart des collectes n'ont pas pu être mesurées.
- **Collecte absente du relevé** (ajoutée au catalogue depuis le dernier contrôle) : « pas dans le relevé », sans lien vers Santé.
- **Page demandée inconnue** : ignorée, l'onglet s'ouvre normalement. Une décision absente du journal le dit et mène à la liste.
- **Navigateur sans surlignage** : la page s'ouvre en haut, sans mots marqués.

## Limitations connues / TODO
- [ ] **Listes à la main** : un nouveau guide s'ajoute à `GUIDES`, un nouveau trajet à `__ARCH_FLOW_SLUGS`.
- [ ] **Synchro des catalogues** : `cockpit/nav.js`, `docs/specs/index.json` et `jarvis/spec.json` restent accordés à la main, sous contrôle de `scripts/validate_spec.py`.
- [ ] **Dates de révision** : ce sont celles de `docs/specs/index.json`, pas celle écrite dans chaque fiche.
- [ ] **Titres hors modèle** : une partie de fiche qui n'est pas dans `docs/specs/_template.md` garde son titre écrit ; un nouveau titre du modèle s'ajoute à `PARTS`, sinon le test échoue.

## Dernière MAJ
2026-12-23 : **refonte (ADR-69).** Une liste et une page remplacent le catalogue en cartes, le bloc d'architecture et le lecteur empilés. Ajoutés : le journal des décisions, mises en parties et reliées entre elles, les guides et leurs commandes à copier, des titres en clair dans les fiches, la recherche dans tout le texte, les renvois entre documents et le retour à la page d'avant, les liens avec Santé, l'état réel des collectes sur les schémas, trois trajets qui n'étaient pas proposés (Chaîne, Médiathèque, Jeux suivis). Retirés : les cartes du catalogue, que les fiches disaient mieux, le classement par usage (travail ou perso), les étiquettes de droits et les compteurs de la vue des tables.

Avant : voir l'historique git de ce fichier.
