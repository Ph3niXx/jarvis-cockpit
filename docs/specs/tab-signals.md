# Signaux faibles

> Détecteur éditorial des termes IA en mouvement dans la veille RSS (dictionnaire fixe, comptage quotidien) : semaine de référence calculée, termes absents distingués, 3 vues (éditoriale, hype cycle, co-occurrences), watchlist persistante et renvoi vers la Recherche.

## Scope
pro

## Finalité fonctionnelle
Tracker les termes IA qui **montent ou disparaissent** dans les sources de veille avant que le mainstream ne les reprenne. `main.py` recalcule à chaque run, depuis la table `articles`, le nombre d'articles de la semaine ISO en cours qui citent chacun des ~60 concepts de `CONCEPT_KEYWORDS` en mot entier (titre + résumé), réécrit la semaine dans `signal_tracking`, et pose la tendance (`new` / `rising` / `declining` / `stable`) en comparant aux mêmes jours de la semaine précédente. Le panel transforme ce compteur brut en grille éditoriale priorisée + vue Gartner-ish (maturité × momentum) + graphe de co-occurrences. Objectif : capter les termes entre *émergence* et *pic de hype* pour arbitrer mission RTE, idées business et veille personnelle.

## Parcours utilisateur
1. Clic sidebar "Signaux faibles" (ou raccourci Ctrl/Cmd+6).
2. Lecture du hero : la semaine de référence (« S48, semaine du 23 novembre (en cours) »), le nombre de termes relevés cette semaine et de ceux vus ces 12 dernières semaines mais pas cette semaine, puis quatre stats (En hausse / Nouveaux / En baisse / Watchlist) qui ne comptent que les termes de la semaine. Si les données ont plus d'une semaine de retard, un encadré le dit.
3. Si la watchlist personnelle est non vide, elle apparaît en tête de page : une carte par signal suivi, avec sa tendance, ses mentions de la semaine (ou sa dernière semaine d'apparition s'il est absent) et sa mini-courbe.
4. Grille « À surveiller cette semaine » : jusqu'à quatre termes nouveaux ou en hausse cette semaine (nouveaux en premier, puis plus fortes hausses). Si aucun ne bouge, une phrase le dit. Clic sur une carte pour basculer en vue éditoriale et ouvrir le détail du signal.
5. Choix de la vue via les trois boutons (préférence mémorisée) :
   - **Éditorial** : barre d'outils (tendance, fenêtre d'analyse, export CSV), signaux groupés par catégorie, ligne cliquable (souris ou clavier) qui déroule le détail : grand graphique avec les semaines en abscisse, date de première apparition, liste des articles sources (domaine et titre, lien vers l'article), raccourci "Voir la veille filtrée". Les termes absents de la semaine apparaissent en fin de groupe, atténués, avec leur dernière semaine.
   - **Cycle de hype** : chaque terme de la semaine placé sur une courbe Gartner selon son âge et sa pente, taille modulée par ses mentions, halo autour des signaux suivis.
   - **Co-occurrences** : graphe radial des termes de la semaine, l'angle traduit la catégorie et la distance au centre le volume ; un lien relie deux termes cités par les mêmes articles. Le survol isole un groupe.
6. Clic sur l'icône marque-page d'un signal pour l'ajouter ou le retirer de la watchlist (persistée entre sessions).
7. Clic sur "Exporter CSV" pour télécharger la liste filtrée, encodée pour Excel français.
8. Depuis le détail d'un signal, "Voir la veille filtrée" ouvre la Recherche pré-remplie avec le nom du signal.
9. Depuis une idée du Carnet, un clic sur une pastille de signal ouvre l'onglet directement sur ce signal, détail déplié.

## Fonctionnalités
- **Trois vues switchables** : Éditorial (liste groupée par catégorie), Cycle de hype (positionnement sur courbe Gartner) et Co-occurrences (graphe radial des termes cités par les mêmes articles). La préférence de vue est mémorisée.
- **Semaine de référence datée** : l'en-tête nomme la semaine affichée, précise si elle est en cours et prévient quand les données ont plus d'une semaine de retard, pour ne jamais lire un ancien relevé comme l'actualité.
- **Hero 4 stats** : nombre de termes en hausse, nouveaux, en baisse cette semaine, et taille de la watchlist ; les termes absents de la semaine n'entrent dans aucun compteur.
- **Termes absents distingués** : un terme vu ces 12 dernières semaines mais pas cette semaine n'est plus présenté comme nouveau ou en hausse ; il reste listé, atténué, avec sa dernière semaine d'apparition, et un filtre dédié le retrouve.
- **À surveiller cette semaine** : jusqu'à quatre termes nouveaux ou en hausse cette semaine, les nouveaux d'abord, pour savoir quoi regarder en premier.
- **Détail par signal** : un grand graphique des mentions par semaine (semaines vides comprises), la date de première apparition, les articles sources avec leur domaine et leur titre (lien vers l'article), et un raccourci « Voir la veille filtrée » qui ouvre la Recherche sur le terme.
- **Watchlist persistante** : bouton marque-page sur chaque signal ; les signaux suivis restent en tête de page avec leur courbe et leur état de la semaine.
- **Fenêtre d'analyse 4 / 8 / 12 semaines** : change l'horizon des courbes ; les semaines de l'axe sont tirées des dates réelles. La préférence est mémorisée.
- **Filtres tendance** : cinq pastilles (Tout / En hausse / Nouveaux / En baisse / Absents, « Pas encore vus » quand la semaine est en cours) avec compteurs.
- **Cycle de hype** : chaque terme de la semaine est placé sur une courbe Gartner selon son âge et sa pente sur huit semaines, la taille du point suivant ses mentions.
- **Graphe de co-occurrences** : deux termes de la semaine cités par au moins deux mêmes articles sont reliés ; le survol isole le groupe.
- **Arrivée ciblée** : depuis une idée du Carnet, une pastille de signal ouvre directement ce signal.
- **Export CSV** : télécharge la liste filtrée (encodée pour Excel français), avec les dates de première et de dernière apparition.
- **Un article compte une fois** : le chiffre d'un terme est le nombre d'articles de la semaine qui le citent en mot entier, quelle que soit la casse ou l'accentuation ; un mot qui le contient seulement (« storage » pour RAG) ne compte plus. Ce comptage vaut depuis la semaine du 23 novembre 2026 ; les semaines d'avant gardent leurs anciens chiffres, plus généreux.

## Front — structure UI
Fichier : [cockpit/panel-signals.jsx](cockpit/panel-signals.jsx), monté par [app.jsx](cockpit/app.jsx). Données de démonstration (mode file:// seulement) : [cockpit/data-signals.js](cockpit/data-signals.js), 16 signaux dont l'axe `weeks`, la semaine `week` et les libellés `when` / `first_seen` sont calculés depuis la date du jour (plus de « S17 » écrit en dur, plus d'`alerts`), `maturity_positions` aligné sur le loader. En production, une table vide donne un état vide (« Aucun terme relevé pour l'instant »), plus la démonstration.

Structure DOM principale :
- `.panel-page[data-screen-label="Signaux faibles"]`
  - `.panel-hero` : eyebrow `Signaux faibles · S{N}, semaine du {date} (en cours)` tiré de `week` / `week_start` / `week_in_progress`, titre, sous-titre (termes relevés cette semaine, absents, dictionnaire fixe), `.sig-stale` si `weeks_behind ≥ 2`, `.sig-herometa` 4 stats (termes présents seulement ; watchlist = signaux suivis encore présents dans les données)
  - `<WatchlistPanel>` : `.sig-watch-empty` si aucun signal suivi, sinon `.sig-watch` (en-tête + bouton "Vider" + `.sig-watch-items`). La colonne « Alertes récentes » est retirée (2026-11-24) : `alerts` n'a jamais été alimenté
  - `.sig-priority` : « À surveiller cette semaine », sous-titre « Nouveaux et en hausse · N signaux », `<PriorityCell>` dans `.sig-priority-grid`, ou `.sig-priority-empty`
  - `.sig-viewswitch` : 3 boutons `aria-pressed` (Éditorial / Cycle de hype / Co-occurrences)
  - Branche selon `view` :
    - `editorial` → `.panel-toolbar.sig-toolbar` (5 filtres + Fenêtre + Export CSV) + `.sig-groups > .sig-group > .sig-list > [data-sig-id] > .sig-row` (`.is-absent` pour un terme absent, focus clavier, Entrée / Espace déplient `SignalDetail`)
    - `hype` → `<HypeCycleView>` (termes présents seulement), SVG 1000×540, ou `.sig-view-empty`
    - `graph` → `<CoOccurGraph>` (termes présents seulement), SVG 1000×620, ou `.sig-view-empty` sous deux termes
  - Retirés le 2026-11-24 : `<TweaksPanelSig>`, l'écoute postMessage `__activate_edit_mode` et l'état `density` (`.sig-dense`), inatteignables en production ; les classes mortes `.sig-watchlist-chip`, `.sig-tl-*`, `.sig-watch-alert*`, `.sig-watch-body`.

DOM id `#signals` (via `dom_id` sidebar) : **Panel Tier 2** ET **Panel Quick** (Ctrl+6 depuis le 2026-11-24, 6e entrée de `QUICK_PANELS` dans [app.jsx](cockpit/app.jsx) ; c'était Ctrl+4 avant le retrait des onglets Opportunités et Jarvis).

## Front — fonctions JS
| Fonction | Rôle | Fichier/ligne |
|----------|------|---------------|
| `PanelSignals({ data, onNavigate })` | Composant racine : lit `window.SIGNALS_DATA`, sépare les termes présents (`trend !== "absent"`) pour compteurs, sélection et graphes, branche éditorial/hype/graph ; état vide honnête sans signal | [panel-signals.jsx](cockpit/panel-signals.jsx) |
| `sigAxisLabels(SIG, n)` | Libellés d'axe pris dans `SIG.weeks` (calculés par le loader), complétés à gauche par des vides : plus de `startWeek = 17 - windowWeeks + 1` | [panel-signals.jsx](cockpit/panel-signals.jsx) |
| `SignalGraph({ history, trend, labels })` | SVG 520×140 (aire + ligne + points), libellés S{NN} réels en abscisse, `role="img"` avec un résumé lisible | [panel-signals.jsx](cockpit/panel-signals.jsx) |
| `MiniSpark({ history, trend })` | Sparkline 100×28, couleur par tendance (`absent` en `--tx3`) | [panel-signals.jsx](cockpit/panel-signals.jsx) |
| `DeltaChip({ signal })` | `nouveau` / `↑ +N sur 4 sem.` / `↓ N sur 4 sem.` / `stable` / `vu en S{NN}` pour un absent ; infobulle « 4 dernières semaines comparées aux 4 précédentes » | [panel-signals.jsx](cockpit/panel-signals.jsx) |
| `SignalSource({ source, meta })` | Une source : domaine en gras + titre de l'article (`meta.title`, à défaut l'intitulé tiré de l'URL), lien `target="_blank"` `rel="noopener noreferrer"` seulement si http(s) | [panel-signals.jsx](cockpit/panel-signals.jsx) |
| `SignalDetail({ signal, labels, windowWeeks, inProgress, onNavigate })` | Détail : graphe, première apparition (`first_seen_full`), état de la semaine, articles sources (titres chargés à l'ouverture via `signalSourceTitles`), « Voir la veille filtrée » | [panel-signals.jsx](cockpit/panel-signals.jsx) |
| `SignalRow(...)` | Ligne 5 colonnes, focus clavier (Entrée / Espace), `aria-expanded`, `.is-absent` ; bouton marque-page `aria-pressed` | [panel-signals.jsx](cockpit/panel-signals.jsx) |
| `PriorityCell({ signal, rank, onOpen, inProgress })` | Carte de la grille « À surveiller » (bouton natif) | [panel-signals.jsx](cockpit/panel-signals.jsx) |
| `WatchlistPanel({ signals, watched, onToggle, onOpen, onClear, inProgress })` | Cartes des signaux suivis, sans colonne d'alertes | [panel-signals.jsx](cockpit/panel-signals.jsx) |
| `hypeCurveY(x)` / `HypeCycleView({ signals, positions, onOpen, watched })` | Courbe Gartner lissée ; placement par `maturity` (positions du loader, défaut local) ; vide → message | [panel-signals.jsx](cockpit/panel-signals.jsx) |
| `CoOccurGraph({ signals, onOpen, watched })` | Layout radial par catégorie, liens depuis `related[]` ; moins de deux termes → message | [panel-signals.jsx](cockpit/panel-signals.jsx) |
| `exportSignalsCSV(signals)` | CSV avec BOM UTF-8 : `id, name, category, trend, mention_count, delta_4w, first_seen_iso, last_seen_iso` | [panel-signals.jsx](cockpit/panel-signals.jsx) |
| `openSignal(id)` / effet d'arrivée | Bascule en éditorial, filtre « Tout », déplie et fait défiler ; à l'arrivée, lit `signals-focus-name` (posée par le Carnet) et la garde 5 s au niveau du module (`sigPendingFocus`) pour survivre au second montage du panel | [panel-signals.jsx](cockpit/panel-signals.jsx) |
| `sigStoreGet` / `sigStoreSet` | Accès `localStorage` protégés (navigation privée) | [panel-signals.jsx](cockpit/panel-signals.jsx) |
| `loadSignals()` (Tier 1) | `GET signal_tracking?order=mention_count.desc&limit=60` (échantillon du Brief, hors de ce panel) | [data-loader.js](cockpit/lib/data-loader.js) |
| `buildSignalsFromDB(rows, wikiConcepts, now)` | Semaine de référence = `week_start` le plus récent ; fenêtre de 12 semaines calendaires (`signalWeekAxis`) ; historique par semaine avec zéros ; `delta_4w` sur 4 semaines consécutives ; un terme absent de la semaine de référence prend `trend: "absent"`, `present: false`, `count: 0` et garde `last_seen` / `last_count` ; terme non vu depuis 12 semaines écarté ; fiche wiki trouvée par nom exact puis par slug (plus de rapprochement « commence par ») ; `first_seen` (mois), `first_seen_full`, `first_seen_iso` tirés de `wiki_concepts.first_seen` ; `maturity` par `signalMaturity` (âge + pente) ; co-occurrences entre termes présents ; rend `week`, `week_start`, `week_in_progress`, `weeks_behind`, `weeks`, `present_count`, `absent_count`. Plus de champ `alerts` | [data-loader.js](cockpit/lib/data-loader.js) |
| `signalWeekAxis(refMonday, n)` | n lundis consécutifs finissant à `refMonday`, libellé S{NN} calculé (année à 53 semaines comprise) | [data-loader.js](cockpit/lib/data-loader.js) |
| `signalSourceView(url)` | URL → `{ href, domain, hint }` ; `href` null hors http(s) ; `hint` = intitulé tiré du dernier segment lisible de l'URL | [data-loader.js](cockpit/lib/data-loader.js) |
| `signalSourceTitles(urls)` | Titres des articles cités : `GET articles?select=url,title,source,date_published&url=in.("…")` (valeurs entre guillemets), mémoïsé par URL pour la session | [data-loader.js](cockpit/lib/data-loader.js) |
| `signalMaturity(history, ageWeeks)` | `seed` sous 4 semaines d'âge, `emerging` / `hype` si les 4 dernières semaines dépassent de 30 % les 4 précédentes (`hype` à 40 mentions et plus), `declining` sous 70 %, sinon `plateau` | [data-loader.js](cockpit/lib/data-loader.js) |
| `signalCategoryLabel(cat)` / `asciiSlug(s)` / `slugifySignal(s)` | Libellé FR de catégorie (dont `training`, `deployment`, `energy`) ; slug de `main.py` ; slug historique (identifiants de watchlist inchangés) | [data-loader.js](cockpit/lib/data-loader.js) |
| `loadSignalsHistory(now)` | `qAll` sur `signal_tracking` filtré `week_start ≥ lundi courant − 12 semaines` ; si rien (collecte arrêtée plus longtemps), les 400 dernières lignes ; mémoïsé `signals_full` | [data-loader.js](cockpit/lib/data-loader.js) |
| `hydrateSignalsData(sigRows, wikiRows)` / `emptySignalsShape()` | Remplace `SIGNALS_DATA` par la forme calculée, ou par un état vide quand la table l'est ; marque `_source: "history"` | [data-loader.js](cockpit/lib/data-loader.js) |
| `loadPanel("signals")` case | `loadSignalsHistory()` + `T2.wiki()` → `hydrateSignalsData`. Le second `case "signals"` (inatteignable) est supprimé. Le cas `ideas` charge aussi l'historique si `SIGNALS_DATA` ne vient encore que de l'échantillon du démarrage | [data-loader.js](cockpit/lib/data-loader.js) |
| `hydrateGlobalsFromTier1()` (branche signaux) | Hydratation partielle au démarrage depuis l'échantillon Tier 1, remplacée à la visite | [data-loader.js](cockpit/lib/data-loader.js) |

## Back — sources de données

| Table | Colonnes lues / écrites | Volumétrie observée (2026-04-24) |
|-------|--------------------------|----------------------------------|
| `signal_tracking` | **Read (front)** : `term, week_start, mention_count, trend, sources, created_at` sur la fenêtre (13 semaines). **Write (pipeline daily, étape 5/10)** : upsert `(term, week_start)` en merge-duplicates de `term, week_start, mention_count, sources, trend` pour toute la semaine en cours, recomptée depuis `articles` ; suppression des termes de la semaine qui ne correspondent plus à aucun article. `jarvis_take` et `alerts` ne sont jamais écrits. | Relevé du 2026-11-24 : 915 lignes, 57 termes, 35 semaines (2026-03-30 → 2026-11-23), 25 à 35 termes par semaine. Pas de colonnes `history`, `delta`, `category`, `first_seen`, `last_seen` : tout est calculé côté front. Les colonnes `jarvis_take` et `alerts` existent en base (sans migration dans `sql/`) mais aucune ligne ne les renseigne ; le front ne les lit plus. |
| `wiki_concepts` | **Read (front, cas signals)** : `slug, name, category, first_seen` pour la catégorie et la date de première apparition. | Même vocabulaire que `signal_tracking` : `name` = `term` pour les 57 termes (vérifié le 2026-11-24). |
| `articles` | **Read (front, à l'ouverture d'un détail)** : `url, title, source, date_published` des articles cités par le signal. | Les 751 URL sources des 12 dernières semaines correspondent toutes à une ligne d'`articles` (vérifié le 2026-11-24). |

`weekly_analysis` (dont `signals_summary`, écrit par l'analyse hebdo et jamais affiché) n'est plus alimentée depuis le 2026-11-24 (ADR-58) ; le panel ne la lisait pas.

Schéma réel `signal_tracking` (Postgres) :
```
id uuid NOT NULL
term text NOT NULL
week_start date NOT NULL
mention_count integer NULL
sources text[] NULL            -- URLs d'articles (pas "who — what")
trend text NULL                -- "new" | "rising" | "stable" | "declining"
created_at timestamptz NULL
```

## Back — pipelines qui alimentent
- **Daily pipeline** ([main.py](main.py)), `.github/workflows/daily_digest.yml` cron `23 3 * * *` (tous les jours, 03:23 UTC depuis le 2026-11-24), étape 5/10, après la sauvegarde des articles.
  - `keyword_pattern(keyword)` / `concepts_in_text(text)` : chaque mot-clé de `CONCEPT_KEYWORDS` (~75 clés pour ~60 concepts) devient une expression en **mot entier** sur un texte normalisé (minuscules, accents retirés), tirets et espaces interchangeables (« fine-tuning » = « fine tuning » = « finetuning »), pluriel en -s toléré. Avant : sous-chaîne, « rag » trouvé dans leverage, storage, average (semaine du 2026-11-16 : 23 mentions de RAG pour 2 articles ; « eval » 18 pour 1).
  - `extract_concepts(articles)` : `{slug: {name, count, sources[urls]}}` où `count` = nombre d'**articles** distincts (par URL) qui citent le concept, même s'ils en citent plusieurs mots-clés.
  - `refresh_week_signals()` : lit `articles` de la semaine ISO en cours (`fetch_date` du lundi à aujourd'hui) et de la semaine précédente, compte, puis upsert `(term, week_start)` en `merge-duplicates` : la semaine est **réécrite** (plus de `mention_count += count` à chaque run, qui doublait tout sur un run relancé et recomptait les articles repris par la fenêtre de 36 h). Les lignes de la semaine qui ne correspondent plus à aucun article sont supprimées.
  - `signal_trend(curr, prev_same, prev_full)` : `new` si absent de toute la semaine précédente ; sinon comparaison aux **mêmes jours** de la semaine précédente (un mardi : lundi-mardi contre lundi-mardi), recomptés en mémoire avec la même méthode. Seuils inchangés : `> 1.5×` → `rising`, `< 0.5×` → `declining`, sinon `stable`.
  - Les semaines passées gardent leurs comptes d'origine (sous-chaînes, cumul quotidien) : la série a une rupture à la semaine du 2026-11-23, la première comptée en mot entier.
- **Retirée le 2026-11-24** : l'analyse hebdo (`weekly_analysis.py`, ADR-58), qui résumait les signaux de la semaine dans `weekly_analysis.signals_summary` sans que le cockpit l'affiche. Elle n'écrivait rien dans `signal_tracking` : le comptage quotidien de `main.py` reste la seule source du panel.

## Appels externes
- **Supabase REST (lecture Tier 1)** : `GET /rest/v1/signal_tracking?order=mention_count.desc&limit=60` au boot.
- **Supabase REST (lecture Tier 2)** : `GET /rest/v1/signal_tracking?select=term,week_start,mention_count,trend,sources,created_at&week_start=gte.{lundi − 12 sem.}&order=week_start.desc,mention_count.desc,term.asc` paginé par 1000 (`qAll`), repli sur les 400 dernières lignes si la fenêtre est vide, + `T2.wiki()` ; mémoïsé `signals_full`.
- **Supabase REST (à l'ouverture d'un détail)** : `GET /rest/v1/articles?select=url,title,source,date_published&url=in.(…)` pour les titres des sources, une fois par URL et par session.
- **localStorage** : `sig.window`, `sig.view`, `sig.watch` (lecture + écriture), `veille-prefill-query` (écriture), `signals-focus-name` (lecture puis effacement ; posée par le Carnet d'idées). `sig.density` n'est plus lue (2026-11-24) ; `jarvis-prefill-input` n'est plus écrite.
- **Navigation interne** : `onNavigate("search")`.
- **Téléchargement local** : `Blob + URL.createObjectURL` pour export CSV.
- **Liens externes** : articles sources, `target="_blank"` `rel="noopener noreferrer"`, http(s) seulement (comptés par `link_clicked`, délégation globale de `app.jsx`).
- Plus d'échange postMessage (panneau de maquette retiré le 2026-11-24). Pas d'appel API externe depuis le panel : le pipeline `main.py` consomme les flux RSS côté backend.

## Dépendances
- **Onglets in** :
  - Sidebar principale (groupe "Apprentissage").
  - Raccourci clavier **Ctrl/Cmd+6** (`QUICK_PANELS` dans [app.jsx](cockpit/app.jsx)).
  - Carte signal de la Morning Card du Brief et pastilles de signal du Carnet d'idées (ces dernières ouvrent le signal ciblé, détail déplié).
- **Onglets out** :
  - Search (via `veille-prefill-query`) pour filtrer la veille sur le nom du signal.
- **Pipelines** : `main.py` (obligatoire : sans lui, `signal_tracking` vide → panel `signals: []`).
- **Variables d'env / secrets** : `GEMINI_API_KEY` (pipeline daily, utilisée par `main.py` pour la recherche web, le brief et les fiches du wiki, mais pas par le comptage des signaux, sans modèle), `SUPABASE_URL` + `SUPABASE_KEY` + `SUPABASE_SERVICE_KEY` (pipelines).
- **Table `wiki_concepts`** : résout la catégorie et la date de première apparition (par nom exact, puis par slug). Si le concept n'y est pas : catégorie `"Autres"`, première apparition = plus ancienne semaine chargée.
- **Table `articles`** : titres des sources dans le détail ; sans elle (erreur ou URL inconnue), le détail affiche le domaine et l'intitulé tiré de l'URL.

## États & edge cases
- **Loading** : `PanelLoader` générique pendant `loadPanel("signals")` (Tier 2 gating à [app.jsx:675-679](cockpit/app.jsx:675)).
- **Erreur réseau Tier 2** : `PanelError` avec bouton Réessayer (géré globalement par `app.jsx`).
- **`signal_tracking` vide** : `buildSignalsFromDB` rend `null`, le cas `signals` pose un état vide (`emptySignalsShape`) : l'écran dit « Aucun terme relevé pour l'instant », plus jamais les 16 signaux de démonstration (2026-11-24). La démonstration ne sert qu'en mode file://.
- **Données anciennes** (collecte arrêtée) : la semaine de référence reste la dernière en base, datée dans l'en-tête ; à partir de deux semaines de retard (`weeks_behind ≥ 2`), un encadré le dit.
- **Semaine en cours** : les termes pas encore vus depuis lundi sont « pas encore vus » (et non « absents ») ; la tendance des termes présents vient du pipeline, qui compare la semaine partielle aux mêmes jours de la semaine précédente.
- **Filtre sans résultat** : message « Aucun terme dans ce filtre ». Grille « À surveiller » vide : une phrase le dit. Cycle de hype sans terme, ou co-occurrences sous deux termes : message à la place du graphe.
- **Historique** : semaines calendaires avec zéros ; un terme vu en S45 puis S47 a bien un creux en S46, et l'écart sur 4 semaines compare 4 semaines consécutives (plus des apparitions mises bout à bout).
- **Sources = URL** : `main.py` stocke l'URL de l'article. Le détail affiche le domaine et le titre lu dans `articles` (à défaut l'intitulé tiré de l'URL) ; une valeur qui n'est pas une URL http(s) s'affiche en texte, sans lien.
- **`jarvis_take` et `alerts`** : plus lus ni produits (2026-11-24). La colonne « Alertes récentes » de la watchlist, qui affichait toujours « Pas d'alerte », est retirée.
- **`related[]` souvent vide** : il faut deux articles communs entre deux termes présents pour créer un lien.
- **Watchlist et termes disparus** : un signal suivi qui sort de la fenêtre n'est plus affiché ; le compteur « dans ta watchlist » ne compte que les signaux encore présents dans les données (l'identifiant reste en mémoire locale et réapparaît si le terme revient).
- **Export CSV sur 0 ligne** : bouton `disabled` (`!filtered.length`), no-op.
- **`window.SIGNALS_DATA` non monté au premier render** : le panel est Tier 2, donc App attend `panelStatus[signals] === "done"` avant de mount `PanelSignals` — pas de NPE à redouter.

## Limitations connues / TODO
- [x] ~~**`signals_summary` Claude ignoré par le front**~~ → **sans objet (2026-11-24)** : l'analyse hebdo qui l'écrivait est retirée (ADR-58). Le bloc `.sig-summary` annoncé le 2026-04-24 n'existait plus dans le panel à cette date.
- [x] ~~**`jarvis_take` et `alerts[]` jamais remplis**~~ → **sans objet (2026-11-24)** : le pas `enrich_top_signals()` de l'analyse hebdo, censé remplir les deux, part avec elle (ADR-58), et le bloc « Lecture Jarvis » du détail avec l'assistant (ADR-57). `alerts` reste toujours vide en production (cf. États & edge cases).
- [x] ~~**Sources = URLs brutes**~~ → **affichage corrigé (2026-11-24)** : le détail montre le domaine et le titre de l'article (lu dans `articles`), avec un lien. `main.py` stocke toujours l'URL seule : le correctif « domaine, titre » annoncé le 2026-04-24 n'y a jamais été écrit, et n'est plus nécessaire côté front.
- [x] ~~**Historique tronqué à 4 semaines**~~ → **sans objet** : 35 semaines en base au 2026-11-24.
- [x] ~~**`delta_4w` biaisé**~~ → **corrigé (2026-11-24)** : historique par semaine calendaire, l'écart compare 4 semaines consécutives aux 4 précédentes.
- [ ] **Co-occurrences sur sources (URLs) → graphe quasi-vide** : il faut deux articles communs entre deux termes présents. *Posture : accepté comme limitation (note user 2026-04-24).*
- [x] ~~**Pas d'empty state "pipeline non exécuté"**~~ → **corrigé (2026-11-24)** : table vide = état vide, données anciennes = encadré daté.
- [ ] **`CONCEPT_KEYWORDS` figé côté code** : ajouter un nouveau concept demande un deploy de `main.py`. Pas de table `tracked_terms` éditable depuis le cockpit.
- [x] ~~**Tendance de la semaine en cours calculée par le pipeline sur une semaine partielle**~~ → **corrigé (2026-11-24)** : `main.py` compare désormais aux mêmes jours de la semaine précédente, plus personne ne passe « en baisse » un lundi faute de jours. Reste vrai : « nouveau » veut dire « absent de toute la semaine précédente » (un terme ancien qui a sauté une semaine est « nouveau »).
- [x] ~~**Comptage par sous-chaîne**~~ → **corrigé (2026-11-24)** : mot entier et un article compte une fois. Les semaines antérieures au 2026-11-23 ne sont pas recalculées : leurs chiffres restent plus élevés, d'où une baisse apparente à la jonction sur les courbes longues.
- [ ] **Mots-clés ambigus même en mot entier** : « transformer » (verbe français, et transformateur électrique dans les flux énergie), « flexibility », « serving », « orchestration » ou « grounding » comptent aussi des articles hors IA. Nettoyage du dictionnaire non fait.
- [x] ~~**Tweaks panel accessible uniquement en iframe**~~ → **retiré (2026-11-24)** avec la densité « dense ».
- [x] ~~**Catégorie via slug fuzzy**~~ → **corrigé (2026-11-24)** : rapprochement par nom exact puis par slug ; les termes accentués trouvent enfin leur fiche.
- [x] ~~**`SIGNALS_DATA.maturity_positions` écrasé**~~ → **aligné (2026-11-24)** : la démonstration reprend les positions du loader (creux à 0,78, plateau à 0,92).
- [x] ~~**Axe des semaines écrit en dur (S06 à S17)**~~ → **calculé (2026-11-24)** depuis les dates de la fenêtre.

## Dernière MAJ
2026-11-24 : comptage honnête côté pipeline. Un terme vaut le nombre d'articles de la semaine qui le citent en mot entier (casse et accents ignorés, termes à plusieurs mots et tirets reconnus) : RAG passe de 23 à 2 sur la semaine du 16 novembre. La semaine en cours est recalculée depuis la base à chaque run (un run relancé ne double plus rien) ; les semaines passées gardent l'ancien comptage. Tendance comparée aux mêmes jours de la semaine précédente.
2026-11-24 : fenêtre honnête. Semaine de référence calculée et datée (plus d'axe S06 à S17 écrit en dur, plus de « mis à jour » égal à l'heure de chargement) ; un terme absent de la semaine n'est plus « nouveau » ni « en hausse » et sort des compteurs, de la sélection et des graphes ; historique par semaine calendaire ; sources affichées par domaine et titre d'article, avec lien ; fiche wiki trouvée par nom exact ; alertes de watchlist (jamais alimentées), panneau de maquette et densité retirés ; table vide = état vide au lieu de la démonstration ; arrivée ciblée depuis une pastille du Carnet ; trait du grand graphe sans remplissage parasite. Lecture paginée par date.
2026-11-24 : fin du retrait de la « Lecture Jarvis » (ADR-57). Les lignes et les cartes « À surveiller » ne lisent plus `jarvis_take`, la fake data et ses 16 textes de lecture le perdent aussi, et les grilles `.sig-row` / `.sig-dense` passent de 6 à 5 colonnes. Spec corrigée : le digest tourne tous les jours, le correctif « sources = domaine, titre » du 2026-04-24 n'a jamais été dans `main.py` (item rouvert), références de ligne recalées.
2026-11-24 : retrait de l'assistant local (ADR-57), de l'analyse hebdo et de l'onglet Opportunités (ADR-58). Le détail d'un signal perd le bouton « Demander à Jarvis » et le bloc « Lecture Jarvis » ; le panel ne lit plus `signals-focus-name` (navigation entrante depuis Opportunités) ; le sous-titre du hero et l'astuce du panneau Tweaks ne présentent plus Jarvis comme celui qui extrait ou analyse, et la sélection prioritaire s'intitule « Sélection · 4 signaux ». La fonctionnalité « Synthèse hebdo », qui dépendait de l'analyse hebdo, est retirée de la spec. Raccourci clavier : Ctrl/Cmd+6 au lieu de Ctrl/Cmd+4.
2026-04-24 — réécriture Parcours utilisateur en vocabulaire produit.
2026-04-24 — réécriture Fonctionnalités en vocabulaire produit.
2026-04-24 — retrodoc initial basé sur HEAD `c456ac9`. Correctifs appliqués le même jour :
- migration `sql/011_signal_tracking_enrichment.sql` (jarvis_take + alerts)
- `main.py` enrichissement sources `{domain} — {title}`
- `weekly_analysis.py::enrich_top_signals()` (step 2b du pipeline hebdo)
- `buildSignalsFromDB` lit jarvis_take + alerts, parse nouveau format sources, surface signals_summary
- `panel-signals.jsx` bloc `.sig-summary` markdown collapsible entre hero et watchlist

