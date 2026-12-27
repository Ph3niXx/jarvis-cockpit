# Recherche

> Un champ qui cherche dans les articles, le wiki et les idées, et montre ce qui répond, terme surligné.

## Scope
mixte

## Finalité fonctionnelle
Retrouver quelque chose dont on se souvient à moitié : un article lu il y a trois semaines, une fiche du wiki, une idée notée. La recherche rapide (Ctrl+K, partout dans le cockpit) sert à changer d'onglet ou à ouvrir un titre connu, et renvoie à cet onglet quand un mot a trop de réponses ; ici, on cherche dans toutes les archives, on filtre, on parcourt un sujet entier et on garde une recherche qui revient souvent. Tant que rien n'est tapé, l'onglet propose de vrais points de départ plutôt qu'une page blanche.

## Parcours utilisateur
1. Ouvre « Recherche » depuis la navigation. Sur l'ordinateur, le champ est prêt : il suffit de taper. Sur le téléphone, le champ attend un toucher, pour que le clavier ne cache pas les points de départ.
2. Ou part de ce qui est affiché : une recherche enregistrée, une recherche récente, un concept en vue, une source. Un clic lance la recherche ; une source se cherche par son nom exact, entre guillemets. Un clic sur le nom d'un sujet donne tous ses articles, les plus récents d'abord.
3. Dès deux lettres, en français ou en anglais, les résultats arrivent, terme surligné. Les articles dont le titre répond passent devant, puis ceux dont seul le résumé ou la source répond, avec le passage en cause.
4. Sur un ordinateur ou le Duo ouvert en paysage, lit sous le champ la fiche du wiki qui porte ce nom et ses idées, à droite les articles. Sur une seule colonne, tout se suit : la définition en une ligne, dix articles, les idées.
5. Descend dans les résultats avec Entrée ou la flèche du bas, puis les flèches ; Échap revient au champ, puis le vide.
6. Restreint aux articles, au wiki ou aux idées ; définitions et idées se lisent alors en entier. Pour les articles, choisit un sujet et une période, et affiche la suite par paquets de vingt-cinq.
7. Ouvre un résultat : l'article dans un nouvel onglet (il passe en lu), la fiche dans le Wiki, l'idée dans le Carnet, déjà ouverte. En revenant, la recherche est restée, au même endroit.
8. Enregistre la recherche sous un nom avec le marque-page. Le même bouton la retire.

## Fonctionnalités
- **Champ unique** : cherche dans les titres, résumés et sources des articles, dans les fiches du wiki et dans les idées avec leurs notes. Plusieurs mots sont tous exigés, dans n'importe quel ordre ; des guillemets gardent une expression entière.
- **Le titre d'abord** : les articles se lisent en deux parts, ceux dont le titre répond, puis « Dans le résumé ou la source », chacune du plus récent au plus ancien ; chaque ligne dit la source, la rubrique et le moment de la parution. Un article sur le sujet n'est pas noyé parmi ceux qui le citent en passant.
- **En français comme en anglais** : les articles sont en anglais, le wiki et les idées en français. Les mots les plus courants de la veille se valent, dans les deux sens et dans une phrase : « ia » et « ai », « assurance » et « insurance », « jumeau numérique » et « digital twin ». « Régulation de l'IA » trouve les articles sur « AI regulation ». Le mot tapé reste cherché à côté de ses équivalents. Les autres mots se cherchent au singulier, avec et sans accents.
- **Mots courts et chiffres** : jusqu'à trois lettres, c'est le mot entier, au pluriel près : « ia » ne ramène pas « IAM », ni « rag » « storage ». Quatre lettres se cherchent en début de mot. Un chiffre compte : « gemini 3 » n'est pas « gemini ».
- **Sujets entiers** : quand la recherche est le nom d'un sujet (« régulation », « agents »), un lien ouvre tous ses articles, trouvés ou non par le mot. Taper ensuite cherche dans ce sujet.
- **Fiche du wiki** : celle qui porte le nom cherché passe devant, avec sa définition : entière sur un grand écran, en une ligne au téléphone. Les autres montrent le passage qui répond. Avec le filtre « Wiki », toutes se lisent en entier.
- **Filtres** : articles, wiki ou idées, avec leur nombre ; une nature sans résultat est inactive. Pour les articles, le sujet et la période.
- **Articles lus** : éteints dans la liste ; en ouvrir un le marque lu partout.
- **Recherches enregistrées** : jusqu'à vingt, chacune avec son nom ; au-delà, la plus ancienne s'en va. « Annuler » apparaît à la place de celle qu'on retire.
- **Recherches récentes** : les huit dernières ; la section n'existe pas tant qu'il n'y en a aucune. Une recherche y entre quand on s'en est servi ou qu'elle est restée deux secondes à l'écran, pas à chaque lettre. « Effacer » s'annule au même endroit.
- **Points de départ** : les concepts les plus cités depuis le lundi d'avant, et toutes les sources qui ont publié depuis une semaine, rangées par sujet. Sur un grand écran, les concepts restent sous la main pendant qu'on cherche ; partout, ces points de départ reviennent quand une recherche ne trouve rien.
- **Au téléphone, sur une seule colonne** : dès qu'on tape, tout ce qui n'est ni le champ, ni les filtres, ni les résultats s'efface, et le titre de l'onglet aussi quand le téléphone est fermé ; les premiers résultats restent visibles au-dessus du clavier.
- **Ouverte depuis ailleurs** : Ma semaine y envoie une source, la recherche rapide le mot qu'on vient d'y taper ; la recherche est déjà lancée.

## Front : structure UI
Fichiers : [cockpit/panel-search.jsx](../../cockpit/panel-search.jsx), [cockpit/styles-search.css](../../cockpit/styles-search.css). Pièces du kit : [design-system.md](../architecture/design-system.md).

| Bande | Matière | Au repos | Pendant une recherche |
|---|---|---|---|
| première | tôle | `Head` avec `.search-bar` (champ), `.search-past` (enregistrées, récentes ; `Concepts` côte à côte) | marque-page, `.search-filters` (puces, puis `.search-narrow` : sujet et période quand on regarde les articles) ; côte à côte, `.search-side` (wiki et idées en bandes), puis les récentes et les concepts si la hauteur suffit |
| `.search-results` | fiche | `Concepts` (une colonne), `Sources` (`.search-index`, sur deux colonnes, trois sur un PC, sujets cliquables) | un `Section` par nature (`.search-group` ; `.is-brief` : définition en une ligne, `.is-whole` : textes entiers) ; les articles en deux listes, séparées par `.search-rest` ; encart des lectures en échec, état vide |

- Deux volets dès 800 px (`useRoom() >= 2`) : à droite toujours une seule nature, les articles si rien n'est choisi, donc pas de puce « Tout ». Une colonne en dessous : tout à la suite, sous le nom de chaque nature.
- `.is-asking` (deux lettres au moins, ou un sujet choisi) masque, sur une colonne, le bandeau des sources en panne et les recherches passées. Sous 620 px, le titre aussi, gardé pour les lecteurs d'écran : le premier article commence vers 150 px, 270 px sous une définition.
- `.is-busy` : les résultats précédents restent pendant la recherche et pâlissent si elle dure plus de 300 ms.
- Ctrl+K n'est pas écouté ici : il appartient à la palette, sur cet onglet comme ailleurs.

## Front : fonctions JS
| Fonction | Rôle | Fichier |
|----------|------|---------|
| `PanelSearch({ onNavigate })` | L'onglet : saisie, filtres, résultats, recherches gardées | panel-search.jsx |
| `understand(query)`, `nameOf(query, names)` | La saisie en termes tous exigés, chacun avec ses autres formes : celles de son groupe dans `WORDS`, sinon `spell(word)` ; le sujet que nomme une recherche | lib/search-words.js |
| `started(terms)`, `inFrench(terms)` | Un mot de trois lettres au plus, sans équivalent, pris comme un début ; « ai » retiré pour le wiki et les idées | lib/search-words.js |
| `where(columns, terms, byWord)`, `lacks(column, terms, byWord)` | Les filtres pour la base : `where`, un `or=` par terme, dans l'une ou l'autre des colonnes ; `lacks`, un terme au moins absent de la colonne. Un mot court passe par `imatch`, en début de mot, ou entier quand `isTiny` le dit (trois lettres au plus, et des mots à faux amis : « data », « chine ») ; les autres par `ilike` | lib/search-words.js |
| `finder(terms)`, `pieces(text, find)` | Repère les termes sans accents ni majuscules ; coupe un texte pour les surligner jusqu'au bout du mot | lib/search-words.js |
| `browse(section)`, `narrow(change)` | Tous les articles d'un sujet ; changer de sujet ou de période | panel-search.jsx |
| `askPage(kind, terms, filters, from, sure)` | Une page de résultats, `{ rows, sure, total }` : pour les articles, ceux dont le titre répond (`sure`) puis les autres, rangés par parution dans la page (`latest`) ; sans terme, tout le sujet | panel-search.jsx |
| `ask(kind, terms, filters, offset, part)` | Une lecture : compte exact, 25 lignes, ordre départagé par l'identifiant. Repli sur `ilike` si la base refuse `imatch`. `part` : `title` ou `rest` | panel-search.jsx |
| `loadMore(kind)` | La suite d'une liste, sans ligne en double | panel-search.jsx |
| `Found`, `excerpt(source, find)` | Surligne les termes ; choisit le passage du résumé | panel-search.jsx |
| `telling(find, first, other)` | Des deux textes d'une fiche ou d'une idée, celui qui répond le mieux | panel-search.jsx |
| `settle(used)` | Fait entrer une recherche dans les récentes : ouverte, enregistrée, validée, ou restée deux secondes à l'écran ; appelée aussi quand l'application passe à l'arrière-plan | panel-search.jsx |
| `entire(find, name, first, other)` | Une définition ou une idée en entier, suivie du passage qui répond s'il est dans l'autre texte | panel-search.jsx |
| `openWiki(slug)`, `openIdea(id)` | Ouvrent la fiche du wiki ou l'idée, en gardant la position pour le retour | panel-search.jsx |
| `handleSaveSearch()`, `setGone(one, gone)`, `forget()` | Enregistrer ; retirer et remettre à sa place ; retirer depuis le champ | panel-search.jsx |
| `links()`, `move(step)`, `toFirst()`, `onFieldKey(e)`, `hand(find)` | Clavier : du champ aux résultats et retour ; le focus qui suit un bouton disparu | panel-search.jsx |
| `Concepts({ onPick })`, `Sources({ onPick, onBrowse })`, `recentSources()` | Points de départ, tirés de ce que le chargeur a lu | panel-search.jsx |

`lib/search-words.js` (`window.searchWords`) sert aussi l'Historique et la palette ; `tests/test_search_words.mjs` le vérifie.

## Back : sources de données
| Table | Colonnes lues | Cherché dans | Par lecture |
|-------|--------------|--------------|-------------|
| `articles` | `id, title, source, section, summary, url, fetch_date, date_published` | `title`, puis `title, summary, source` sans ceux dont le titre répond | 25, du plus récent au plus ancien |
| `wiki_concepts` | `slug, name, summary_beginner, summary_intermediate` | `name, slug, summary_beginner, summary_intermediate` | 25, du plus cité au moins cité |
| `business_ideas` | `id, title, description, notes, created_at` | `title, description, notes` | 25, de la plus récente à la plus ancienne |

Les quatre lectures (deux pour les articles) partent ensemble, 220 ms après la dernière frappe ; une réponse dépassée est ignorée. Un sujet parcouru n'en demande qu'une. Quand un mot de trois lettres au plus ne donne rien, il n'est peut-être pas fini : les quatre repartent en début de mot. Les points de départ viennent de deux lectures du chargeur commun : les signaux du démarrage et les articles des sept derniers jours. Aucune écriture en base.

## Back : pipelines qui alimentent
- **Daily pipeline** ([main.py](../../main.py)) : `articles`, compteurs de `signal_tracking`, `wiki_concepts` pour les concepts détectés.
- **Carnet d'idées**, palette, et « En faire une idée » de la Revue et des Signaux : `business_ideas`.

## Appels externes
- **Supabase REST** : `sb.fetch` avec `Prefer: count=exact` ; `where` et `lacks` mettent les valeurs entre guillemets.
- **localStorage** : `search.recent` (dix au plus), `search.saved` (vingt au plus), `read-articles` ; `veille-prefill-query` (recherche demandée par un autre onglet ou par la palette, consommée à l'ouverture) ; `ideas-open-entry` (idée à ouvrir, lue par le Carnet).
- **Télémétrie** : `search_performed` `{query_length, results_count}` (`results_count` : toutes les réponses des trois natures), `search_saved` `{query_length}` ; `link_clicked` par la délégation globale.

## Dépendances
- **Onglets amont** : `week` (une source) ; la palette (un mot).
- **Onglets aval** : `wiki` (la fiche, par `wikiSlug`), `ideas` (l'idée, par `ideas-open-entry`).
- **Variables d'env / secrets** : aucune côté front.

## États & edge cases
- **Moins de deux lettres, ou une élision seule (« l' »)** : pas de lecture, les points de départ restent.
- **Première recherche en cours** : un squelette ; ensuite, les résultats précédents restent affichés. Un lecteur d'écran entend « Recherche en cours », puis le nombre.
- **Entrée tapée avant les résultats** : sur l'ordinateur, le premier résultat prend le focus en arrivant ; au téléphone, le clavier se referme.
- **Une lecture en échec** : les autres s'affichent, « Lecture incomplète » nomme celle qui manque, avec « Réessayer ». Une base muette compte pour un échec au bout de trente secondes. Une nature non lue n'est jamais annoncée vide. **Toutes** : « La recherche n'a pas abouti », avec « Réessayer » aussi.
- **Aucun article, mais une fiche ou une idée** : « Aucun article pour « … » ». **Rien nulle part** : « Rien pour « … » », avec les mêmes points de départ. L'écran rappelle que les articles sont en anglais ; avec un filtre, il propose de chercher sans.
- **Un sujet sans article sur la période** : l'écran le dit et propose toutes les dates.
- **Ponctuation dans la saisie** : `%` et `_` se cherchent tels quels ; une virgule, un point ou un guillemet seul en bout de mot est ignoré, une étoile compte pour une espace, l'apostrophe droite et la courbe se valent. Pour « RAG (Retrieval-Augmented Generation) », l'un des deux noms suffit.
- **Retour dans l'onglet** : la recherche et les filtres sont repris pendant dix minutes (`UI.useKept`) ; la ligne lue aussi (`UI.bookmark`), par le geste retour ou après une fiche du wiki ou une idée.
- **Téléphone plié ou déplié en pleine lecture** : l'article en haut de l'écran y reste. En se pliant, l'onglet passe de « Tout » aux articles seuls, pour que la liste ne s'arrête pas au dixième ; déplié, tout revient.
- **Mémoire de l'appareil pleine** : un message le dit, et la recherche n'est pas enregistrée.
- **Aucune source reçue** (veille arrêtée, ou base muette) : la fiche invite à taper un mot, sans affirmer que rien n'est arrivé.

## Limitations connues / TODO
- [ ] La base cherche avec les accents : hors des mots de `WORDS`, « resume » ne trouve pas une fiche qui écrit « résumé ». Le surlignage, lui, les ignore. À régler par une colonne sans accents ou l'extension `unaccent`.
- [ ] À l'intérieur d'une part, l'ordre est chronologique : aucune autre pertinence.
- [ ] Le sujet et la période ne filtrent que les articles : ni le wiki ni les idées n'en ont.
- [ ] `WORDS` (lib/search-words.js) recopie une partie des mots clés de `main.py` : tests/test_search_words.mjs vérifie que chaque concept se retrouve depuis sa puce.

## Dernière MAJ
2026-12-27 : une source se cherche par son nom exact ; corriger un accent relance la recherche ; le mot tapé reste cherché à côté de ses équivalents ; une base muette le dit au bout de trente secondes.
2026-12-23 : **refonte (ADR-69).** La recherche se fait dans la page, plus dans une fenêtre ouverte par un bouton. Ajoutés : les résultats comptés et groupés, les articles dont le titre répond devant les autres, les filtres, la suite des listes, le surlignage, la recherche en français, les mots courts entiers, les points de départ, un sujet parcouru sans rien taper, l'annulation sur place, l'idée ouverte dans le Carnet. Retirés : la fenêtre, ses rappels de touches et le raccourci affiché dans le bouton.

2026-11-24 : une seule fenêtre pour Ctrl+K, idées enfin cherchées, retrait de l'assistant. Avant : voir l'historique git de ce fichier.
