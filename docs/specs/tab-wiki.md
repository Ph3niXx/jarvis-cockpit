# Wiki IA

> Les concepts que la veille rencontre, en fiches à lire : une définition d'abord, deux niveaux plus loin ensuite.

## Scope
pro

## Finalité fonctionnelle
Un glossaire qui se tient tout seul. Chaque jour, la veille repère dans ses articles les concepts d'IA et d'énergie qu'ils citent, les compte, puis fait rédiger la fiche de ceux qui n'en ont pas. L'onglet répond à deux besoins : retrouver un mot croisé ailleurs (par la recherche, un lien ou un terme souligné) et creuser un sujet de proche en proche. On n'y écrit rien : seules les épingles se règlent ici, sur l'appareil.

## Parcours utilisateur
1. Ouvrir Wiki depuis le menu : la phrase sous le titre dit combien de concepts sont suivis, combien la veille en a cité en 7 jours, et lesquels viennent d'arriver.
2. Taper un mot : la liste se réduit à chaque lettre, les noms qui répondent passent devant et le mot est surligné, dans la liste comme dans la fiche. Ou toucher une catégorie.
3. Toucher un concept : sa fiche s'ouvre à droite de la liste ou, quand la place manque (téléphone fermé, ou ouvert et tenu debout), par-dessus elle.
4. Lire la définition, puis « Pour aller plus loin » et « En profondeur ». Un terme souligné en pointillé montre sa définition au survol ou au toucher.
5. Passer à un concept lié, puis revenir avec « Retour à » suivi du nom de la fiche quittée.
6. Ouvrir un article qui en parle, dans un nouvel onglet.
7. En haut de la fiche, l'épingler pour la garder en tête de liste, ou la partager : le lien rouvre cette fiche.

## Fonctionnalités
- **Liste des concepts** : une bande par concept, avec son nom, sa précision s'il en a une (le nom entier d'un sigle, par exemple), la première phrase de sa définition sans redire le nom et, au bout de la ligne, le nombre de fois où la veille l'a cité. Au-delà de soixante, la suite s'affiche à la demande.
- **Recherche** : elle porte sur les noms, les catégories et tout le texte des fiches, sans tenir compte des accents ni des majuscules. Quand le mot est dans le corps d'une fiche, la bande montre la phrase qui le contient et la fiche s'ouvre à cet endroit. Côte à côte, une fiche qui ne répond plus laisse sa place à la première de la liste ; quand rien ne répond, la dernière affichée reste.
- **Catégories** : une rangée de filtres avec leur nombre de concepts, recompté pendant la recherche ; ceux qui n'ont rien sont éteints, et la rangée s'efface si rien ne répond nulle part. Retoucher la catégorie choisie la retire. Si elle ne donne rien, un bouton cherche dans les autres.
- **Tri** : les plus cités, les récents (le jour de la dernière citation remplace alors le nombre) ou de A à Z.
- **Fiche** : le nom, une ligne sur ses citations (« Cité 12 fois depuis avril 2026, la dernière hier »), la définition en plus grand, puis deux niveaux plus poussés. Une phrase à étiquette (« Défis », « Par exemple ») ouvre son propre paragraphe. Côte à côte, la première fiche de la liste est déjà ouverte ; la lire, l'épingler ou la partager la retient, comme si on l'avait choisie.
- **Concepts liés** : ceux que la fiche cite et ceux qui la citent, du plus cité au moins cité. Un lien ouvre toute la catégorie.
- **Derniers articles** : les vingt derniers au plus, avec leur source et leur date ; cinq d'abord, les autres à la demande. Sur grand écran, tous ceux dont le titre est connu. Pour un sigle (RAG, LoRA), seulement ceux qui le nomment en mot entier dans leur titre ou leur résumé : les anciens relevés le trouvaient jusque dans d'autres mots. S'il n'en reste aucun, la partie n'apparaît pas.
- **Fiche pas encore écrite** : le concept est dans la liste, en plus léger, et sa fiche le dit ; ses articles sont déjà là.
- **Épingler** : les fiches épinglées passent en tête de liste, tant qu'on ne cherche rien de précis.
- **Partager** : la feuille de partage de l'appareil ou, s'il n'en a pas, la copie du lien. L'adresse suit toujours la fiche ouverte : recharger la page la retrouve. Plier ou déplier le téléphone garde la fiche et le paragraphe en cours.
- **Termes soulignés** : dans les points et la synthèse du Brief, dans les résumés du Top et de la Revue et dans les fiches, le premier emploi de chaque concept déjà défini est souligné en pointillé. Le survoler, le toucher ou le valider au clavier montre sa définition, avec « Lire la fiche ».
- **Nombre de citations** : un article nouveau qui cite le concept en mot entier compte une fois. Ce n'est pas un compteur de lectures. Ce qui a été compté avant cette règle, sans regarder si le mot était entier, est plus généreux.

## Front : structure UI
Fichiers : [cockpit/panel-wiki.jsx](../../cockpit/panel-wiki.jsx) (rendu), [cockpit/styles-wiki.css](../../cockpit/styles-wiki.css), [cockpit/lib/wiki-tooltip.js](../../cockpit/lib/wiki-tooltip.js) (termes et rapprochement des noms). Route `"wiki"`, panel Tier 2. Pièces du kit : [design-system.md](../architecture/design-system.md).

`UI.Split` fait la page : liste sur tôle, fiche sur papier.

| Partie | Contenu |
|---|---|
| Bande de gauche | `Head` et sa phrase (`news`), `.wiki-find` (recherche, tri, catégories), `.wiki-list` (épinglés, puis les autres) |
| Volet ou fenêtre | `Fiche` : `.wiki-head` (retour, nom, citations, épingler et partager), `.wiki-text` (prose, `data-wiki-terms`), `.wiki-related` (concepts liés), `.wiki-articles` |

- Sous 800 px de zone utile, la fiche s'ouvre dans la fenêtre du kit et rien ne s'ouvre tout seul ; au-delà, elle est à côté de la liste. À partir de 1 500 px, les articles ont leur colonne à droite de la lecture.
- Au doigt, ou sous 620 px de zone utile, les catégories tiennent sur une ligne qui défile ; à la souris, elles passent à la ligne.
- L'adresse (`#wiki/identifiant`) est réécrite sans entrée d'historique : le geste retour ferme la fenêtre du téléphone ou, côte à côte, quitte l'onglet, quel que soit le nombre de fiches traversées.
- La fiche venue d'office n'est retenue (`hold`) qu'au premier geste : le doigt posé dessus, la molette, le clavier, l'épingle ou le partage. Sans geste, plier le téléphone ramène à la liste.

## Front : fonctions JS

| Fonction | Rôle | Fichier |
|----------|------|---------|
| `PanelWiki({ onNavigate })` | L'onglet : fiche ouverte, fiches quittées par un lien, recherche, tri, épingles | panel-wiki.jsx |
| `when`, `past`, `cited`, `news` | Dates en français, date à venir écartée, ligne des citations, phrase sous le titre | panel-wiki.jsx |
| `buildConcepts(entries, rows)` | Entrées du chargeur et lignes brutes vers les concepts affichés ; concepts liés dans les deux sens, rapprochés par leur nom | panel-wiki.jsx |
| `select(list, view)`, `rank` | Filtre et tri ; les noms qui répondent d'abord | panel-wiki.jsx |
| `excerpt`, `Found` | Phrase à montrer dans la bande, mots surlignés | panel-wiki.jsx |
| `paragraphs(text)`, `Prose` | Texte brut en paragraphes à étiquette ; jamais de HTML ni de markdown | panel-wiki.jsx |
| `request`, `slugHere`, `setAddress` | Fiche demandée par un lien (`wiki-open-entry`), sinon par l'adresse ; adresse qui suit la fiche | panel-wiki.jsx |
| `readArticles(c)`, `Articles({ c })` | Titres, sources, dates et résumés par `signalSourceTitles`, en une lecture ; liens filtrés par `signalSourceView` ; pour un sigle, le titre et le résumé écartent les faux articles | panel-wiki.jsx |
| `window.wikiTerms` : `fold`, `split`, `key`, `namesOf`, `matcher`, `mentions`, `elide`, `firstSentence`, `brief`, `once` | Partie pure, testée sous node : texte replié sans accents, nom et précision, clé de rapprochement, reconnaissance des termes, texte qui cite un concept, élisions oubliées (« que un »), définition sans son sujet, lecture refaite si elle échoue | lib/wiki-tooltip.js |
| `scan`, `annotate`, `show`, `place` | Annotation des textes affichés après chaque changement de la page, info-bulle au-dessus de tout (`popover`) | lib/wiki-tooltip.js |
| `loadPanel("wiki")`, `buildWikiEntries` | Lecture et forme commune (`WIKI_DATA`, lignes brutes dans `_raw`) | lib/data-loader.js |

**Annoter un autre texte.** Les blocs `.brief-points`, `.brief-synthesis` et tout élément qui porte `data-wiki-terms` sont annotés ; la valeur de l'attribut, facultative, est l'identifiant du concept à laisser de côté. Titres, liens, boutons et code sont ignorés, et un texte que React partage avec d'autres éléments n'est jamais modifié.

**Se tromper le moins possible.** Un sigle garde ses majuscules (RAG, MoE), le nom le plus long gagne, « transformer » en début de phrase reste un verbe, une précision entre parenthèses ne sert que si c'est un vrai nom.

**Ouvrir une fiche depuis un autre onglet** : `onNavigate("wiki", "lien", { wikiSlug })`, ou un lien `#wiki/identifiant`, que l'application suit de la même façon. Si l'onglet est déjà affiché, l'événement `wiki-open`, envoyé par l'info-bulle, change de fiche, avec un retour vers celle qu'on lisait.

Tests : [tests/test_signals_ideas_tools.mjs](../../tests/test_signals_ideas_tools.mjs) ; côté veille, [tests/test_main_signals.py](../../tests/test_main_signals.py) (comptage) et [tests/test_main_wiki.py](../../tests/test_main_wiki.py) (rédaction).

## Back : sources de données

| Table | Colonnes | Usage |
|-------|----------|-------|
| `wiki_concepts` | `slug, name, category, first_seen, last_mentioned, mention_count, sources, related_concepts, summary_beginner, summary_intermediate, summary_advanced` | Lue à l'ouverture de l'onglet, 200 lignes au plus, les plus citées d'abord (une soixantaine aujourd'hui) |
| `wiki_concepts` | `slug, name, category, first_seen, summary_beginner` | Lecture en bref, au démarrage (`T2.wiki_terms()`) : les termes soulignés, les dates et catégories de l'onglet Signaux, ce que le Radar propose à lire |
| `articles` | `url, title, source, summary, date_published` | Articles d'une fiche, à son ouverture, une fois par adresse et par session ; le titre et le résumé disent si un sigle y est vraiment nommé |

Aucune écriture depuis le navigateur.

## Back : pipelines qui alimentent
- **Daily pipeline** ([main.py](../../main.py), cron `23 3 * * *` UTC) :
  - Compteurs : `extract_concepts` cherche les concepts (dictionnaire `CONCEPT_KEYWORDS`, mot entier, sans casse ni accents) dans le titre et le résumé des seuls articles nouveaux ; `update_wiki_mentions` ajoute le nombre d'articles qui les citent, la date et les sources (20 au plus), ou crée le concept.
  - Fiches : `write_wiki_fiches` prend au plus trois concepts sans fiche par jour, les plus cités d'abord, et demande à Gemini 2.5 Flash-Lite les trois niveaux en texte brut et 2 à 5 concepts liés. Aucune donnée de profil n'est envoyée. Une fiche déjà écrite n'est jamais remplacée ; un échec est repris le lendemain.

## Appels externes
- **Supabase REST**, en lecture.
- **localStorage** : `wiki-pinned-ids` (épingles), `wiki-open-entry` (fiche demandée par un autre onglet, lue puis effacée).
- **Partage** : `navigator.share`, sinon le presse-papiers.
- **Télémétrie** : `wiki_pin_toggled`, `wiki_shared`.

## Dépendances
- **Onglets amont** : Signaux, Recherche, Radar compétences et la palette ouvrent une fiche ; le Brief, le Top et la Revue portent des termes soulignés.
- **Onglets aval** : la Veille IA, depuis l'état vide.
- **Pipelines** : `daily_digest.yml`. **Secrets** : `GEMINI_API_KEY` et `SUPABASE_SERVICE_KEY`, côté pipeline seulement.

## États & edge cases
- **Chargement** et **base injoignable** : écrans communs à tous les onglets, le second avec « Réessayer ».
- **Base vide** : « Le wiki se remplit avec la veille ».
- **Aucun résultat** : « Aucun concept pour » suivi du mot, et un bouton qui efface la recherche. S'il y en a dans une autre catégorie, leur nombre et « Chercher partout ».
- **Retour dans l'onglet** : pendant dix minutes, la recherche, la catégorie, le tri, les listes dépliées et la fiche ouverte sont repris ; la fiche repart de son début. Une fiche demandée par un autre onglet ou par la palette s'ouvre sur la liste entière.
- **Identifiant inconnu** dans l'adresse : un message bref le dit, et l'adresse revient à la liste ou à la fiche ouverte.
- **Concept lié absent de la base** : il n'est pas affiché, donc pas de bouton mort.
- **Article sorti de la base** : son titre est tiré des mots de l'adresse, qui disent aussi s'il nomme bien un sigle ; à défaut c'est l'adresse elle-même, en plus léger et en fin de liste, et une remarque prévient que tous n'en parlent pas forcément. Une adresse sans http(s) s'affiche sans lien. Une date à venir (l'article annonce un événement) n'est pas montrée.
- **Articles pas lus** : leurs titres sont tirés des mots de l'adresse, et un sigle garde tous les siens, même ceux qui ne le nomment pas.
- **Lecture des termes en échec** : rien n'est souligné, et elle se refait trente secondes plus tard.
- **Info-bulle dans une fenêtre** : elle s'ouvre dans cette fenêtre, reste dans la zone de contenu et se ferme avec Échap, un appui ailleurs ou un défilement.

## Limitations connues / TODO
- [ ] **Anciennes sources des sigles** : relevées sans regarder si le mot était entier. Tant qu'elles ne sont pas refaites, la fiche d'un sigle court peut n'avoir aucun article à montrer.
- [ ] **Concepts liés perdus** : la rédaction nomme parfois un concept que le wiki ne suit pas ; ce lien est ignoré.
- [ ] **Pas de tolérance aux fautes de frappe** dans la recherche.
- [ ] **Pas de champ « exemple »** : les exemples sont dans le texte, seules les phrases qui s'annoncent comme telles sont mises à part.
- [ ] **Longueurs inégales** : les fiches écrites par Gemini depuis novembre 2026 sont plus brèves que les précédentes.

## Dernière MAJ
2026-12-23 : **refonte (ADR-69).** Liste et fiche côte à côte au lieu de deux écrans : la fiche devient une page de lecture, avec ses concepts liés dans les deux sens et les articles qui en parlent. Les termes soulignés sont réécrits (reconnaissance sans faux amis, toucher et clavier, info-bulle au-dessus de tout). Retirés : la table des matières, les libellés « Synthèse » et « Note perso », les fiches de démonstration et le passage par markdown, sans objet pour des textes bruts. Dans la liste, une ligne ne porte plus la catégorie, la date de mise à jour, le temps de lecture, le nombre de mots ni les étiquettes : le nom et la définition ont la place. Le tri de départ est « Plus cités » au lieu de « Récent ». Le curseur ne se place plus d'office dans la recherche : à l'ouverture, Espace et Page suivante font défiler, et la palette (Ctrl K) cherche un concept de partout.

2026-11-24 : les fiches manquantes sont rédigées chaque jour par Gemini ; un article compte une fois. Avant : voir l'historique git de ce fichier.
