# Wiki IA

> Bibliothèque vivante 2 états (hub / détail) alimentée automatiquement par la détection de concepts dans les articles ; les fiches déjà rédigées restent lisibles, épinglables et partageables.

## Scope
pro

## Finalité fonctionnelle
Glossaire auto-maintenu du vocabulaire IA qui apparaît dans la veille. Chaque article passé par `main.py` déclenche la détection de concepts (dictionnaire de mots-clés `CONCEPT_KEYWORDS`) qui upsert des slugs dans `wiki_concepts` avec `mention_count`, sources, et `related_concepts`. Le panel front offre une recherche cliente full-text sur le corpus chargé, deux filtres (catégorie / tri), vue détail avec TOC + related/backlinks, épinglage et partage par lien.

Jusqu'au 2026-11-24, l'analyse hebdo (`weekly_analysis.py`) faisait rédiger chaque dimanche 3 niveaux de synthèse par Claude Haiku (`summary_beginner` / `summary_intermediate` / `summary_expert`) pour les concepts sans description, et le panel avait un état « création » (demander une fiche à l'assistant local, ou écrire une note perso). Les deux sont retirés (ADR-57, ADR-58) : les fiches déjà rédigées restent. Depuis le 2026-11-24, c'est le pipeline quotidien qui fait rédiger par Gemini, au même format en trois niveaux, la fiche des concepts qui n'en ont pas (au plus 3 par jour).

## Parcours utilisateur
1. Clic sidebar "Wiki IA" — le panel charge les 200 concepts les plus mentionnés.
2. État **Hub** : hero compact (« Les concepts de ta veille, en fiches. ») avec le nombre d'entrées et combien ont été mises à jour cette semaine, barre de recherche, filtres (catégorie / tri), section "Épinglées" (visible quand aucun filtre n'est actif), liste éditoriale dense des entrées.
3. Saisie dans la barre de recherche — le filtrage est instantané et local sur titre, extrait et tags.
4. Clic sur une entrée pour ouvrir la vue détail : barre du haut avec retour au Wiki et boutons Épingler / Partager, article principal au rendu markdown riche, colonne latérale avec table des matières auto-générée, liens associés et citations retour.
5. Épinglage d'une entrée via le bouton dédié : elle apparaît ensuite en accès rapide en tête de page.
6. Partage d'une entrée via le bouton Partager : l'URL générée, si collée ailleurs, rouvre directement l'entrée à la prochaine visite du cockpit.

## Fonctionnalités
- **Recherche live** : barre de recherche qui filtre instantanément le corpus sur titre, extrait et tags, avec surlignage des termes trouvés dans les résultats.
- **Deux filtres combinables** : catégorie (détectée automatiquement depuis les concepts) et tri (Récent / Plus cités / A-Z).
- **Nombre de citations** : chaque entrée indique combien de fois le concept a été relevé dans les articles de la veille (« cité 40 fois »). Ce n'est pas un compteur de lectures. Depuis le 24 novembre 2026, seul un article nouveau qui cite le concept en mot entier l'augmente, une fois ; le total accumulé avant reste plus généreux.
- **Fiches rédigées automatiquement** : un concept qui apparaît dans la veille reçoit sa fiche en trois niveaux (découverte, pour aller plus loin, en profondeur) dans les jours qui suivent, sans rien demander ; trois nouvelles fiches par jour au plus, une fiche déjà écrite n'est jamais remplacée.
- **Épinglage persistant** : bouton pour épingler une entrée, les épinglées apparaissent en accès rapide en tête de page quand aucun filtre n'est actif.
- **Vue détail avec markdown riche** : rendu propre du contenu — titres, listes, citations, blocs de code, liens, images, tables — pour une lecture agréable.
- **Table des matières auto** : liens cliquables générés automatiquement depuis les titres du document, avec scroll fluide vers la section choisie.
- **Liens associés et citations** : deux sections latérales montrent ce que l'entrée cite et qui la cite, pour naviguer par proximité conceptuelle.
- **Origine de l'entrée** : chaque entrée porte le libellé « Synthèse » (générée automatiquement). Le libellé « Note perso » n'apparaît qu'avec les données de démonstration : aucune note perso n'a jamais pu être enregistrée en base. On ne crée plus d'entrée depuis le panel.
- **Partage d'URL** : bouton Partager qui copie ou partage un lien direct rouvrant l'entrée quand on revient dessus.
- **Tooltip au survol dans le reste du cockpit** : quand un terme du wiki apparaît dans un texte ailleurs dans l'app (brief du jour, contexte des signaux), il est souligné en pointillés. Au survol, un tooltip de 2 lignes affiche la définition courte et un lien direct vers la fiche complète.

## Front — structure UI
Fichier : [cockpit/panel-wiki.jsx](cockpit/panel-wiki.jsx), 390 lignes, monté par [app.jsx:135](cockpit/app.jsx:135).

Structure DOM (hub) :
- `.panel-page[data-screen-label="Wiki IA"] > .panel-hero.panel-hero--compact`
- `.wiki-searchbar` (input focus auto, bouton d'effacement)
- `.wiki-filters > .wiki-filter-group` (catégorie), `.wiki-filter-row-bottom` (sort + count)
- `.wiki-pinned` (conditionnel)
- `.wiki-list > .wiki-item × N` OU `.wiki-empty` (aucun résultat, sans bouton)

Structure DOM (detail) :
- `.panel-page--wiki-detail > .wiki-topbar.wiki-detail-topbar` (back + badges + actions Épingler/Partager). Les classes `.wiki-topbar*` (`-back`, `-title`, `-sep`, `-cat`) remplacent depuis le 2026-11-24 les `.quiz-topbar*` empruntées à `styles-challenges.css`, supprimé avec l'onglet Challenges ; leurs règles vivent dans `styles-wiki.css`.
- `.wiki-detail-wrap` split :
  - `.wiki-detail-article > .wiki-detail-header + .wiki-detail-content`
  - `.wiki-detail-aside > .wiki-aside-section × 3` (TOC, Articles liés, Cité par)

Retirés le 2026-11-24 : l'état de création (`WikiCreate`, `.wiki-create*`, `.wiki-gen*`, `.wiki-review*`), le pied « maintenue par Jarvis » (`.wiki-detail-foot-auto`) et la section « Demander à Jarvis » de la colonne latérale.

Route id = `"wiki"`. **Panel Tier 2**.

## Front — fonctions JS
| Fonction | Rôle | Fichier/ligne |
|----------|------|---------------|
| `PanelWiki({ data })` | Composant racine : 2 états (hub/detail). Plus d'état `creating` ni de filtre `kind` | [panel-wiki.jsx:5](cockpit/panel-wiki.jsx:5) |
| `WikiListItem({ entry, onOpen, query })` | Item de la liste avec highlight de la query ; libellé « Synthèse » ou « Note perso » ; pied « cité {read_count} fois » (`read_count` = `mention_count`, mentions dans la veille ; ex-« lu N× ») | [panel-wiki.jsx](cockpit/panel-wiki.jsx) |
| `WikiDetail({ entry, allEntries, onBack, onOpen })` | Vue détail avec markdown + TOC + related/backlinks. Plus de `onNavigate` | [panel-wiki.jsx](cockpit/panel-wiki.jsx) |
| `wikiPinKey()` / `getPinnedIds()` / `togglePinnedId(id)` | Helpers localStorage `wiki-pinned-ids` | [panel-wiki.jsx:193-203](cockpit/panel-wiki.jsx:193) |
| `formatDate(s)` | ISO date → "21 avril 2026" FR | [panel-wiki.jsx:381](cockpit/panel-wiki.jsx:381) |
| `contentHtml` / `tocItems` (useMemo inline de `WikiDetail`) | Rendu Markdown : `marked.lexer` puis `marked.parser`, ids posés sur les titres, TOC des titres H1 à H3, HTML assaini par DOMPurify ; repli `<pre>` échappé si marked n'est pas chargé. Remplace le parser markdown-lite (`parts`, `renderInline`), supprimé | [panel-wiki.jsx:236-267](cockpit/panel-wiki.jsx:236) |
| `handleShare()` (inline) | navigator.share ou clipboard avec URL `#wiki/{id}` | [panel-wiki.jsx](cockpit/panel-wiki.jsx) |
| `T2.wiki()` | `GET wiki_concepts?order=mention_count.desc&limit=200` mémoïsé | [data-loader.js:1050](cockpit/lib/data-loader.js:1050) |
| `buildWikiFromConcepts(concepts)` | Loader → WIKI_DATA {entries[], categories[], stats} + backlinks calculés. `kind` vaut `perso` si `source_type = 'perso'`, sinon `auto` : la colonne n'existant pas en base, toujours `auto` en production. `stats` = total, créations et mises à jour des 7 derniers jours, entrée la plus citée ; `stats.auto` / `stats.perso`, que plus rien ne lisait, ne sont plus calculés (2026-11-24) | [data-loader.js:505](cockpit/lib/data-loader.js:505) |
| `buildWikiContent(r)` | Compose le contenu markdown depuis les 3 `summary_*` (beginner / intermediate / expert) | [data-loader.js](cockpit/lib/data-loader.js) |
| `wikiCategoryLabel(cat)` | Map slug catégorie → label FR | [data-loader.js](cockpit/lib/data-loader.js) |
| `wikiRelativeUpdated(iso)` | ISO → "aujourd'hui" / "hier" / "il y a N jours" | [data-loader.js](cockpit/lib/data-loader.js) |
| `loadPanel("wiki")` case | Appelle `T2.wiki()` + rebuild `WIKI_DATA` via `buildWikiFromConcepts` | [data-loader.js:3507-3520](cockpit/lib/data-loader.js:3507) |
| `wiki-tooltip.js` (IIFE) | Auto-link contextuel : scanne `.top-summary, .hero-body, .sig-card-context` toutes les 1.5s (`.jv-bubble`, bulles du chat de l'assistant, retiré le 2026-11-24), enveloppe les termes du trie (titres ≤ 30 chars + slug + tags, hors stopwords) dans `<span class="wiki-decorated" data-wiki=…>`. Au mouseover affiche un tooltip 300px avec titre + excerpt 140 chars + lien `#wiki/{slug}` | [cockpit/lib/wiki-tooltip.js](cockpit/lib/wiki-tooltip.js) |

## Back — sources de données

| Table | Colonnes | Usage |
|-------|----------|-------|
| `wiki_concepts` | `id, slug, name, category, first_seen, last_mentioned, mention_count, sources (text[]), related_concepts (text[]), summary_beginner, summary_intermediate, summary_advanced, created_at, updated_at` (schéma relu en base le 2026-11-24 : la colonne est `summary_advanced`, pas `summary_expert`) | **Lu** au mount (limit 200, ordre `mention_count.desc`) |

Le front n'écrit **jamais** dans `wiki_concepts` depuis le retrait du flow « J'écris ma note » (2026-11-24), qui y faisait un upsert `source_type='perso'`. Toutes les créations/mises à jour passent par le pipeline quotidien.

## Back — pipelines qui alimentent
- **Daily pipeline** ([main.py](main.py)), cron `23 3 * * *` (tous les jours, 03:23 UTC depuis le 2026-11-24) :
  - Étape 4/10, compteurs : détection de concepts IA dans le titre et le résumé des seuls articles **nouveaux** du jour (lignes réellement insérées dans `articles`), par dictionnaire de mots-clés en mot entier, insensible à la casse et aux accents (`CONCEPT_KEYWORDS`, `keyword_pattern`, `extract_concepts`). Aucun appel LLM à cette étape. `update_wiki_mentions` : si le slug existe, `mention_count` + nombre d'articles nouveaux qui le citent, `last_mentioned`, `sources` (nouvelles d'abord, 20 au plus) ; sinon insert avec une catégorie déduite du nom. Avant le 2026-11-24 : sous-chaîne (« rag » dans storage) et toutes les mentions du jour ajoutées, y compris celles d'articles déjà comptés la veille ou par un run relancé ; les totaux accumulés ne sont pas recalculés.
  - Étape 9/10, fiches : `write_wiki_fiches` choisit au plus 3 concepts sans fiche (`summary_beginner` nul ou vide, par mentions décroissantes), demande à Gemini 2.5 Flash-Lite (réponse JSON) les 3 niveaux `summary_beginner` / `summary_intermediate` / `summary_advanced` et 2 à 5 `related_concepts` pris parmi les slugs du glossaire. Le prompt ne contient que des slugs et des noms de concepts, aucune donnée de profil. Réponse filtrée par `parse_wiki_fiches` (slug demandé, trois niveaux non vides, texte brut sans balises, longueurs bornées). L'écriture ne vise que les lignes encore sans fiche : une fiche écrite entre-temps n'est jamais écrasée. Un échec Gemini n'est qu'un avertissement : le concept est repris le lendemain.
- **Retiré le 2026-11-24 (ADR-58)** : l'enrichissement hebdo de `weekly_analysis.py`, qui faisait rédiger par Claude Haiku les 3 niveaux des 10 concepts les plus mentionnés encore sans description. Remplacé le même jour par l'étape quotidienne ci-dessus.

## Appels externes
- **Supabase REST** : `T2.wiki()` via `q("wiki_concepts", ...)`. Pas d'écriture front.
- **localStorage** : `wiki-pinned-ids` (persistant), `wiki-open-entry` (consommé au mount, posé par le routeur pour `#wiki/{slug}`). `jarvis-prefill-input` n'est plus écrite.
- **`navigator.share`** / **`navigator.clipboard.writeText`** : partage de l'URL `#wiki/{id}`.
- **Telemetry** : `wiki_pin_toggled`, `wiki_shared`. `wiki_perso_created` n'est plus émis (création retirée).

## Dépendances
- **Onglets in** : sidebar uniquement.
- **Onglets out** : aucun (les boutons « Demander à Jarvis » sont retirés).
- **Pipelines** : `daily_digest.yml` (détection, compteurs, et fiches des concepts qui n'en ont pas).
- **Variables d'env / secrets** : aucune côté front. Backend : `SUPABASE_SERVICE_KEY`, et `GEMINI_API_KEY` pour les fiches.

## États & edge cases
- **Loading** : `<PanelLoader>` Tier 2 pendant `T2.wiki()`.
- **Corpus vide** : `buildWikiFromConcepts([])` retourne `null`, le panel n'hydrate pas `WIKI_DATA` → les données fake (du fichier `cockpit/data-wiki.js`) restent affichées.
- **Concept sans `summary_*`** : `excerpt` fallback sur `r.summary_intermediate || r.summary_beginner`. Si les deux sont null, `excerpt = ""` → item rendu avec une ligne vide sous le titre, le temps que le pipeline écrive sa fiche (3 par jour, les plus cités d'abord ; un échec Gemini repousse au lendemain).
- **Related sur un slug absent** du corpus chargé : filtré via `bySlug.has(s)` dans le loader — pas de lien mort affiché.
- **Aucun résultat de recherche** : bloc `.wiki-empty` avec message "Rien dans la bibliothèque sur « query »" et « Essaie un autre terme ou une autre catégorie. » (plus de bouton vers une création).
- **URL share** : `#wiki/{id}` est parsée par le router (`readPanelHash`, [app.jsx:109](cockpit/app.jsx:109) ; au chargement [app.jsx:366](cockpit/app.jsx:366), sur `hashchange` [app.jsx:545](cockpit/app.jsx:545)) qui stash le slug dans `localStorage.wiki-open-entry`. Le panel consomme ce stash au mount et ouvre directement le détail. Fonctionne aussi sur `hashchange` (navigation back/forward).
- **navigator.share non supporté** : fallback silencieux vers clipboard. Pas d'alerte.
- **Detail view après suppression du concept** : `active` pointe sur l'entrée, mais un reload vide WIKI_DATA et l'utilisateur retombe au hub. Pas de deep-link gardé.
- **Markdown avec blocs de code / images / liens** : rendus par marked (GFM) puis assainis par DOMPurify. Si marked n'est pas chargé (CDN injoignable), le contenu s'affiche en texte brut échappé.
- **Notes perso** : il n'en existe aucune en base. La colonne `source_type` n'a jamais été créée en production (migration [sql/007_wiki_source_type.sql](sql/007_wiki_source_type.sql) non appliquée, vérifié en lecture le 2026-11-24) : l'ancien flow « J'écris ma note » ne pouvait rien enregistrer et toutes les entrées sont des synthèses. Le libellé « Note perso » ne s'affiche qu'avec les données de démo (`data-wiki.js`).

## Limitations connues / TODO
- [x] ~~Filter "Mes notes" (perso) factice~~ → **retiré le 2026-11-24** avec le filtre « Source ». Le correctif annoncé (colonne `source_type`, `sql/007_wiki_source_type.sql`) n'a jamais été appliqué en production : la colonne est absente, `kind` vaut toujours `auto` et le libellé « Note perso » ne sert plus qu'à la démo.
- [x] ~~Create flow dead code~~ → **sans objet (2026-11-24)** : tout l'état de création (`WikiCreate`) est retiré.
- [x] ~~Pas de persistance des entrées perso~~ → **sans objet (2026-11-24)** : le flow « J'écris ma note » (`persistPersoWikiEntry`, `wikiSlugify`) est retiré avec la création. Il n'a jamais pu enregistrer de note : la colonne `source_type` qu'il écrivait n'existe pas en base.
- [x] ~~Partage URL `#wiki/{id}` inactif~~ → **router fixé** : `readPanelHash` ([app.jsx:109-114](cockpit/app.jsx:109)) parse les hashs composés `#wiki/{slug}`, stash dans `localStorage.wiki-open-entry`, et le panel consomme au mount pour ouvrir le détail automatiquement. Marche aussi sur hashchange (navigation back/forward).
- [x] ~~Markdown parser limité~~ → **migré sur marked.js + DOMPurify** (CDN jsdelivr, déjà whitelist CSP). Supporte code blocks, liens, images, tables, blockquotes complets, toute la GFM. Parser custom supprimé (80+ lignes).
- [x] ~~Parser fragile `***`~~ → **réglé** par marked (gestion robuste des emphases).
- [x] ~~**Nouveaux concepts sans description**~~ → **corrigé (2026-11-24)** : le pipeline quotidien rédige la fiche des concepts qui n'en ont pas, 3 par jour (QLoRA, Smart grid, LLMOps et Red teaming étaient vides). Une fiche reste plus brève qu'avec Haiku : Gemini Flash-Lite, palier gratuit.
- [ ] **TOC extraction limité aux H1-H3** : H4+ toujours ignorés (intentionnel pour une TOC lisible).
- [ ] **Pas de recherche fuzzy** : la recherche est stricte `includes`. Une entrée "Fine-tuning" ne matche pas "finetuning".
- [ ] **Backlinks calcul O(N²)** : pour 200 entrées = 40 000 itérations au mount. Scale mal au-delà de 1000 concepts.
- [x] ~~**TOC ne gère pas plus de 2 niveaux**~~ → **sans objet** : depuis le passage à marked, la TOC reprend les titres H1 à H3 (cf. item TOC ci-dessus).
- [x] ~~**`read_count` = `mention_count`**~~ → **libellé corrigé (2026-11-24)** : « cité N fois » (avec une infobulle) au lieu de « lu N× », et le tri « Plus cités » au lieu de « Plus lus ». Le nombre reste celui des mentions relevées par le pipeline.
- [ ] **Catégories hardcoded dans `wikiCategoryLabel`** : ajouter une nouvelle catégorie pipeline → passe dans "(non catégorisé)" si pas dans le map.
- [ ] **Aucun breadcrumb / fil d'Ariane** dans le detail : juste "Retour au Wiki" sans contexte catégorie.
- [x] ~~**Pas de versioning** des `summary_*` réécrits chaque semaine~~ → **sans objet (2026-11-24)** : plus aucune réécriture hebdo depuis ADR-58.

## Dernière MAJ
2026-11-24 : les fiches reviennent. Le pipeline quotidien fait rédiger par Gemini la fiche des concepts qui n'en ont pas (3 par jour, trois niveaux, concepts liés pris dans le glossaire, jamais d'écrasement). Le nombre de citations ne compte plus qu'une fois chaque article nouveau qui cite le concept en mot entier. Colonne `summary_advanced` (et non `summary_expert`) corrigée dans la spec.
2026-11-24 : le pied de chaque entrée dit « cité N fois » (mentions relevées dans la veille) au lieu de « lu N× », et le tri s'appelle « Plus cités ». Aucune autre modification de l'onglet.
2026-11-24 : correction de la spec. Aucune note perso n'existe en base (colonne `source_type` absente, migration 007 jamais appliquée) : le libellé « Note perso » ne concerne que la démo. Le rendu passe par marked et DOMPurify (plus de parser markdown-lite), la détection quotidienne se fait par dictionnaire de mots-clés et le cron du digest tourne tous les jours. `stats.auto` / `stats.perso` ne sont plus calculés. Références de ligne recalées.
2026-11-24 : retrait de l'assistant local (ADR-57) et de l'analyse hebdo (ADR-58). Tout l'état de création part (« Demande à Jarvis » et « J'écris ma note »), avec le filtre Source / « Mes notes », les deux boutons « Demander à Jarvis » (hub et détail), l'état vide qui proposait une création et le pied « Cette synthèse est maintenue par Jarvis ». Libellés : « Synthèse » au lieu de « Synthèse Jarvis », surtitre « Généré automatiquement », hero « Les concepts de ta veille, en fiches. » et « N entrées, dont M mises à jour cette semaine ». La barre du haut de la fiche passe sur des classes `.wiki-topbar*` propres au wiki (les `.quiz-topbar*` vivaient dans `styles-challenges.css`, supprimé). Plus d'enrichissement hebdo des descriptions ; les fiches existantes restent lisibles. Le tooltip wiki ne scanne plus les bulles du chat de l'assistant.
2026-04-26 — ajout tooltip wiki au survol dans Brief / Signaux / chat Jarvis (auto-link `wiki-tooltip.js` + deep-link `#wiki/{slug}`).
2026-04-24 — réécriture Parcours utilisateur en vocabulaire produit.
2026-04-24 — réécriture Fonctionnalités en vocabulaire produit.
2026-04-23 — source_type + marked/DOMPurify + deep-link + flow perso (local, non pushé)
