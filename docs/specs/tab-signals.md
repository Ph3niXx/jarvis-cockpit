# Signaux faibles

> Ce qui monte et ce qui baisse dans la veille IA : une soixantaine de termes comparés sur quatre semaines, leur sens et leurs articles.

## Scope
pro

## Finalité fonctionnelle
L'onglet répond à une question : **qu'est-ce qui monte ?** La veille compte chaque jour les articles qui citent un dictionnaire fixe de termes de l'IA. L'onglet compare les quatre dernières semaines pleines aux quatre d'avant, montre d'abord ce qui apparaît ou monte, puis donne sur chaque terme de quoi juger : sa courbe, sa définition, ses articles.

Ces comptes bougent beaucoup par hasard d'une semaine à l'autre. Un terme ne monte donc que si l'écart dépasse ce que le hasard explique, et s'il tient encore la dernière semaine. Rejouée sur les onze dernières semaines, cette règle retient de zéro à cinq hausses, sur une cinquantaine de termes.

La tendance écrite par le relevé n'est pas affichée. Elle compare la semaine entamée aux mêmes jours de la précédente : sur si peu de jours, une seule mention suffit à faire passer un terme pour nouveau ou en hausse.

## Parcours utilisateur
1. À l'ouverture, la phrase sous le titre donne la réponse : « RAG monte, 3 termes baissent », ou « Rien ne bouge nettement en ce moment ».
2. Coup d'œil à « Ce qui monte », sur l'enregistreur noir : une piste par terme, avec ses mentions des quatre dernières semaines, leur nombre d'avant et douze semaines de barres. Un trait marque la moyenne d'avant ; on le retrouve dans la fiche, en grand.
3. Dessous, les autres termes par groupes : ceux qu'on suit, ceux qui baissent, ceux qui ne bougent pas. Ces derniers sont repliés sur un écran étroit ; les termes rares le sont partout.
4. Un clic sur un terme ouvre sa fiche : à droite de la liste quand l'écran est assez large, où celle du premier terme est déjà ouverte ; par-dessus la liste sinon.
5. Dans la fiche : la courbe en grand, ce que le terme veut dire, puis les articles qui en parlent. Un clic sur un article l'ouvre dans un nouvel onglet ; « Voir dans le wiki » mène à la fiche complète.
6. « Suivre » pose un signet sur le terme, sans rien déplacer sous le doigt. Il rejoint le groupe « Suivis » à la prochaine ouverture.
7. « En faire une idée » commence le titre par le nom du terme : on écrit la suite, et l'idée part dans le Carnet, reliée à lui.
8. En bas de la liste, « Exporter en CSV » télécharge tous les termes et leurs douze semaines.
9. Depuis le Brief, le Carnet ou l'Historique, un clic sur un terme ouvre directement sa fiche ici. Si la veille ne le cite plus, l'écran le dit.

## Fonctionnalités
- **Phrase d'état** : sous le titre, ce qui apparaît, monte ou baisse. Un terme seul dans son cas est nommé, plusieurs sont comptés. Si la veille ne compte plus, la phrase le dit et donne la dernière semaine relevée.
- **Monter ou remonter** : un terme qui ne fait que retrouver son niveau d'avant un creux « remonte ». La fiche le dit à côté du nombre : « contre 20 avant, dans un creux », ou « lors d'un pic » pour une baisse qui ramène au niveau habituel. Il faut pour cela trois semaines de plus que les huit comparées.
- **Ce qui monte** : les termes nouveaux d'abord, puis les plus fortes hausses. Les cinq premiers sur l'enregistreur ; les suivants en bandes, juste dessous. Partout, chaque terme a sa propre échelle : les barres montrent une forme, le nombre dit le volume.
- **Une hausse, pas un hasard** : au moins cinq mentions de plus, au moins 30 %, et un écart trop grand pour le hasard. 40 mentions contre 30 ne suffisent pas, 45 contre 25 oui. La dernière semaine doit aussi dépasser la moyenne d'avant : un pic déjà retombé ne monte pas. Une baisse suit les mêmes règles, à l'envers.
- **Semaine en cours à part** : elle est incomplète, donc dessinée en gris, marquée « en cours » et jamais comparée. Le lundi matin, la semaine finie la veille compte déjà.
- **Nouveau** : un terme vu pour la première fois pendant ces quatre semaines, d'après la date de sa fiche du wiki. Lui seul compte aussi la semaine en cours.
- **Liste par tendance** : suivis, en baisse, stables. Chaque ligne donne les mentions, leur nombre d'avant et une petite courbe de douze semaines ; un terme stable tient sur une ligne, sans son nombre d'avant. Exception : un écart net déjà effacé, qui se dit (« contre 12 avant, déjà retombé »).
- **Termes rares** : ceux qui passent moins d'une fois par semaine, repliés en bas de liste et rangés par dernière semaine où ils ont été lus.
- **Fiche d'un terme** : les mentions de chaque semaine, lisibles au survol ou au toucher, et la moyenne d'avant tracée d'un trait ; sa catégorie, sa première apparition et une explication simple quand le wiki connaît le terme ; les derniers articles, avec leur titre, leur source et leur date. Six sont affichés, les autres à la demande. Sur un très grand écran, une explication plus détaillée et tous les articles.
- **Versions réunies** : les versions d'un même produit tiennent sur une ligne, qui dit combien il y en a et ouvre la dernière. Un article republié sous une autre adresse ne paraît qu'une fois, à sa dernière date.
- **Suivi** : un terme suivi porte un signet partout où il apparaît, et passe dans son propre groupe avec sa tendance en un mot. S'il monte, il reste dans « Ce qui monte », sans être répété. La liste est gardée sur l'appareil.
- **En faire une idée** : crée une idée dans le Carnet, étiquetée au nom du terme et reliée à lui. Un mot-dièse dans le titre ajoute une étiquette. Pendant l'envoi, la fenêtre reste ouverte, et dit s'il échoue ; un second appui ne crée pas de doublon. Un texte commencé s'y retrouve plus tard. Une fois l'idée notée, « Voir » l'ouvre dans le Carnet.
- **Export CSV** : tous les termes, leur tendance, leurs dates et leurs douze semaines, dans un fichier qu'Excel range en colonnes.
- **Comptage annoncé** : l'écran dit quand les nombres viennent de l'ancien comptage, qui cherchait des morceaux de mots (« storage » y compte pour RAG) : un écart peut alors n'être qu'apparent, et tous les articles listés ne parlent pas du terme. Quand la comparaison mêle l'ancien et le nouveau, il prévient qu'une baisse peut n'être qu'apparente.

## Front : structure UI
Fichiers : [cockpit/panel-signals.jsx](../../cockpit/panel-signals.jsx) (rendu), [cockpit/lib/signals-view.js](../../cockpit/lib/signals-view.js) (lecture du relevé, partagée avec le Brief et le Carnet), [cockpit/styles-signals.css](../../cockpit/styles-signals.css) (placement, préfixe `sig-` ; `atlas-` pour l'onglet Atlas). Route `"signals"`, raccourci Ctrl+6 ou Cmd+6.

| Zone (`Split`) | Matière | Contenu |
|---|---|---|
| liste | tôle | `Head` et la phrase d'état ; « Ce qui monte » (`Recorder`, sur verre noir) ; une `Section` de bandes par groupe (`Terms`) ; les termes rares (`Rare`) et l'export |
| fiche | fiche | `Term` : courbe sur verre (`Stat big`, `Bars`), « Ce que c'est », « Derniers articles » ; au pied, « En faire une idée » et « Suivre ». `Gone` prend la place si le terme demandé n'est plus cité |

- Sous 800 px de zone utile, la fiche s'ouvre dans un `Sheet` ; au-dessus, elle tient à droite de la liste. Le terme choisi, ses articles dépliés et ses boutons survivent au pliage du Duo ; la fiche montrée d'office aussi, dès qu'on l'a fait défiler (`onHold` de `Split`).
- « Stables » est une `Section` repliable (`fold`) : fermée sous 640 px de fenêtre, sauf si rien ne monte et qu'elle vient en premier. Lue au large, elle reste ouverte une fois le téléphone plié.
- De 620 à 800 px, les bandes passent sur deux colonnes. À partir de 1 500 px, la fiche aussi : courbe et sens à gauche, articles à droite.
- À côté de la fiche, le terme ouvert en prend le blanc, sur l'enregistreur (`on-paper`) comme sur les bandes, où son nombre passe sur une plaque de verre. Les dates ne se lisent alors que sous la grande courbe ; en dessous de 800 px, elles sont sous l'enregistreur.
- Les miniatures (`.sig-mini`) partent de zéro et ont chacune leur échelle. En plein, les semaines comptées. Rien à moins de trois semaines.
- Le trait de la moyenne d'avant (`has-level`) est tracé barre par barre dans une miniature, en creux dans celles qui le dépassent (`is-over`), plein au-dessus des autres. Dans la fiche, il part des quatre semaines dont il est la moyenne et se prolonge sur les semaines comptées : deux pseudo-éléments posés sur le tracé de `Bars`, le second en négatif pour rester visible dans les barres claires. Il manque sans comparaison possible, sur un terme nouveau ou absent des quatre semaines d'avant, et sur les bandes d'une seule ligne.

## Front : fonctions JS
Les fonctions de lecture sont testées sous node par [tests/test_signals_ideas_tools.mjs](../../tests/test_signals_ideas_tools.mjs), avec celles du chargeur.

| Fonction | Rôle | Fichier |
|----------|------|---------|
| `PanelSignals({ data, onNavigate })` | L'onglet : groupes, terme choisi, suivi | panel-signals.jsx |
| `readSignals(SIG, { health, now })` | Semaines comparées (pleines et relevées seulement) et termes rangés par tendance ; `stale` si la veille a cessé de compter, `fair` s'il y a assez de semaines pour comparer, `loose` et `stricter` pour la règle de comptage | lib/signals-view.js |
| `readTerm(signal, weeks, counted, earlier, past)` | Mentions des quatre semaines et des quatre d'avant, écart, tendance (`new`, `up`, `down`, `steady`, `rare`) ; `back` pour un écart net déjà effacé, `again` pour un retour au niveau d'encore avant (`past`), au hasard près | lib/signals-view.js |
| `lastLoose(rows, weeks)` | Dernière semaine comptée par morceaux de mots : moins de dix adresses relevées, et pourtant plus de mentions que d'adresses | lib/signals-view.js |
| `headline(lens)`, `gap(term)` | La phrase d'état ; le nombre d'avant | lib/signals-view.js |
| `state(term)` | La tendance en un mot | panel-signals.jsx |
| `aside(term, lens)` | Ce que la fiche dit à côté du nombre : celui d'avant, et si c'était un creux ou un pic | panel-signals.jsx |
| `articlesOf(SIG, term)`, `useTitles(articles)` | Adresses des cinq dernières lignes du terme, vingt au plus ; leurs titres, lus à l'ouverture de la fiche | panel-signals.jsx |
| `datedArticles(articles, titles)` | Du plus récent au plus ancien ; une date postérieure à la semaine de lecture est remplacée par cette semaine | panel-signals.jsx |
| `articleRows(list)`, `release(source, title)` | Ce que chaque ligne affiche ; un numéro de version prend le nom de son produit, les versions d'un même produit se réunissent, un même titre d'une même source ne passe qu'une fois | panel-signals.jsx |
| `useMeaning(slug, large)` | L'explication simple, lue au démarrage ; la plus détaillée, lue à part, sur un très grand écran seulement | panel-signals.jsx |
| `Shell.IdeaSheet` | La fenêtre « En faire une idée », commune avec la Revue ; le texte reste si l'écriture échoue, et sur l'appareil tant que l'idée n'est pas notée (`UI.drafts`). `cockpitNav.linkedIdea` en fait la ligne à écrire | shell.jsx |
| `exportCsv(lens)` | CSV pour Excel en français : UTF-8 avec BOM, points-virgules (`UI.csv`, `UI.download`) ; identité, catégorie, tendance, mentions, écart, dates, puis une colonne par semaine | panel-signals.jsx |
| `arrival(terms)` | Terme demandé par un autre onglet : `signals-focus-name`, lue et effacée une seule fois, cherchée par nom entier puis par sigle ; un nom inconnu va à `Gone` | panel-signals.jsx |
| `loadSignals()`, `T2.wiki_terms()`, `buildSignalsFromDB(rows, wiki, now)` | Relevés et wiki en bref, lus une fois pour tout le cockpit ; douze semaines du calendrier, zéros compris ; fiche du wiki trouvée par nom exact, puis par slug ; table vide, état vide | lib/data-loader.js |
| `wikiCategoryLabel(cat)` | Le nom d'une catégorie, le même que dans l'onglet Wiki ; un terme sans catégorie est classé « Autres » | lib/data-loader.js |
| `signalSourceView(url)`, `signalSourceTitles(urls)` | Une adresse en domaine et intitulé, lien http(s) seulement ; titres lus une fois par adresse et par session | lib/data-loader.js |

## Back : sources de données

| Table | Colonnes | Volumétrie |
|-------|----------|------------|
| `signal_tracking` | lues : `term, week_start, mention_count, sources`, sur treize semaines | 9 à 35 termes par semaine, dix adresses au plus par ligne |
| `wiki_concepts` | lues au démarrage, en une fois avec les termes soulignés : `slug, name, category, first_seen, summary_beginner` ; sur un très grand écran, `summary_intermediate` aussi, par la lecture de l'onglet Wiki | 200 lignes au plus |
| `articles` | lues à l'ouverture d'une fiche : `url, title, source, summary, date_published` | 20 adresses au plus |
| `pipeline_health` | `data_last_seen` de la veille quotidienne, déjà lue au démarrage | une ligne |
| `business_ideas` | écrites : une ligne par idée, même forme que la capture du Carnet, avec `related_trends` = le terme | à la demande |

La première apparition d'un terme vient de sa fiche du wiki. Sans fiche, seule la plus ancienne semaine chargée est connue : le terme n'est jamais dit nouveau.

## Back : pipelines qui alimentent
- **Daily pipeline** ([main.py](../../main.py), cron `23 3 * * *` UTC, [daily_digest.yml](../../.github/workflows/daily_digest.yml)), après l'enregistrement des articles : `refresh_week_signals()` recompte la semaine en cours depuis `articles` et la réécrit en entier. Un terme vaut le nombre d'articles de la semaine qui le citent en mot entier, casse et accents ignorés. Le dictionnaire `CONCEPT_KEYWORDS` fait correspondre 75 mots-clés à 61 termes.
- Les semaines comptées avant cette règle gardent leurs chiffres, plus généreux : le comptage cherchait des morceaux de mots.

## Appels externes
- **Supabase REST** : les relevés et le wiki en bref se lisent au démarrage, avec le Brief ; les titres, à l'ouverture d'une fiche. Écriture d'une idée.
- **localStorage** : `sig.watch` (termes suivis), `signals-focus-name` (posée par le Brief, le Carnet et l'Historique, lue puis effacée), `drafts` (l'idée en cours de saisie, soixante jours).
- **Télémétrie** : `idea_captured`, avec `source` = `signals`. Les articles ouverts sont comptés par `link_clicked`.

## Dépendances
- **Onglets amont** : Brief (« Ce qui monte »), Carnet d'idées (terme relié à une idée), Historique (signaux de la semaine).
- **Onglets aval** : Wiki (fiche du terme), Carnet d'idées, Santé (si aucun terme n'est relevé).
- **Pipelines** : `main.py`. Sans lui, plus de nouvelle semaine.
- **Variables d'env / secrets** : aucune côté front. Côté pipeline, voir [secrets.md](../secrets.md).

## États & edge cases
- **Chargement** : écran d'attente commun, puis la liste. Dans la fiche, des lignes grises tiennent la place des articles tant que leurs titres arrivent.
- **Relevé qui ne répond pas** : écran d'erreur commun, avec « Réessayer ».
- **Titre introuvable** : l'intitulé tiré de l'adresse, à défaut « Article sur » suivi du domaine, avec la semaine.
- **Article daté après la semaine où il a été lu** (un webinaire annoncé) : cette semaine remplace sa date, il ne passe pas en tête.
- **Rien ne monte** : pas d'enregistreur ; le premier groupe dit alors ce que les nombres comptent.
- **Relevé arrêté** : deux semaines sans relevé, une seule dès le mardi, ou un lundi si la semaine finie n'a pas atteint son samedi. La phrase d'état donne la dernière semaine, qui n'entre plus dans la comparaison : elle est sans doute coupée. Le Carnet ne propose alors plus de piste.
- **Semaine sans aucune mention** : la veille était en panne. Ce n'est pas un zéro : la semaine reste vide sur les courbes et la comparaison la saute.
- **Semaine lue en partie** : sous 60 % de la médiane des autres semaines comptées de la même façon, elle garde ses barres mais la comparaison la saute, et une note la nomme.
- **Moins de huit semaines pleines** (longue panne, table neuve) : aucune comparaison, seul un terme nouveau se distingue. Les autres sont rangés par mentions, et la phrase d'état dit que c'est trop peu.
- **Table vide** : l'écran le dit et mène à l'état des sources. Un relevé arrêté depuis plus de douze semaines garde son dernier état connu, daté.
- **Retour dans l'onglet** : pendant dix minutes, le terme ouvert, ses articles et les groupes dépliés sont repris, sauf si un autre onglet demande un terme.
- **Terme demandé par un autre onglet et plus cité** : « Aucune mention en 12 semaines », avec « Voir ce qui monte ».
- **Terme sans fiche au wiki, ou wiki sans réponse** : ni explication ni lien ; la courbe et les articles restent. Dans le second cas, « Lecture incomplète » le dit sous le titre, et aucun terme ne passe pour nouveau.
- **Terme suivi qui n'est plus cité** : il quitte la liste après douze semaines, et revient avec son suivi si la veille le cite à nouveau.

## Limitations connues / TODO
- [ ] **Deux règles de comptage** : les semaines d'avant le mot entier n'ont pas été recomptées. Pour les sigles (RAG, LoRA), l'ancien chiffre vient surtout d'articles qui n'en parlent pas. À lancer une fois, à la main : workflow « AI Cockpit Pipeline », `recount_weeks` = 12. Puis retirer la note de l'écran (`stricter`, lib/signals-view.js) et cette ligne.
- [ ] **Mots ambigus** : « transformer », « flexibility » ou « serving » comptent aussi des articles hors IA.
- [ ] **Dictionnaire figé** : ajouter un terme demande de modifier `main.py`.
- [ ] **Dix adresses par terme et par semaine** : la fiche d'un terme très cité ne liste pas tous les articles comptés.
- [ ] **Longue panne** : l'onglet lit douze semaines depuis aujourd'hui, pas depuis la dernière relevée. Après cinq semaines d'arrêt, il n'en reste pas huit à comparer.

## Dernière MAJ
2026-12-27 : les semaines d'avant peuvent se recompter depuis le workflow
2026-12-27 : une semaine passée lue en partie (moins de 60 % des mentions habituelles) n'est plus comparée, et l'écran la nomme ; le lundi se compte en temps universel, comme les semaines.
2026-12-23 : **refonte (ADR-69).** Liste et fiche au lieu de trois vues. La tendance se lit sur quatre semaines pleines : la semaine en cours n'est plus comparée, un écart que le hasard explique ou un pic déjà retombé ne compte plus, et un terme qui sort d'un creux « remonte ». Nouveau : le sens du terme, « En faire une idée », les versions d'un produit réunies, les douze semaines dans le CSV. Retirés, d'après les données réelles : le cycle de hype (42 termes sur 49 y étaient « en déclin » parce qu'absents de la semaine), les co-occurrences (trois liens au mieux, aucun la semaine du relevé), « Voir la veille filtrée » (la recherche ne rendait rien pour 30 termes sur 49 ; la fiche liste les articles), la fenêtre de 4, 8 ou 12 semaines, les filtres et la sélection « À surveiller », remplacés par les groupes.

2026-11-24 : comptage au mot entier dans le pipeline, semaines du calendrier, sources par titre et domaine, retrait de l'assistant local et de l'analyse hebdomadaire. Avant : voir l'historique git de ce fichier.
