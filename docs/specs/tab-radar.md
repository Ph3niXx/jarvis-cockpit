# Radar compétences

> Vue 8-axes du niveau IA avec spider chart, narratif calculé depuis les vraies données et détail par axe (score, cible, variation 30 jours, historique 12 semaines). Lecture seule.

## Scope
pro

## Finalité fonctionnelle
Affiche un radar spider à N axes (par défaut 8) représentant le niveau de compétence IA de l'utilisateur sur différents sous-domaines. Chaque axe porte : un **score actuel** (0-100), une **cible 12 mois**, un **delta 30j** calculé depuis l'historique et un **niveau** (Débutant / Intermédiaire / Avancé). Le panel est **consommateur** de `skill_radar` : il ne modifie pas les scores. Depuis le 2026-11-24, plus rien ne les fait bouger automatiquement : les challenges, qui ajoutaient +0,5 pt à l'axe d'un défi réussi, et l'analyse hebdo sont retirés (ADR-58, spec archivée [_archive/tab-challenges.md](_archive/tab-challenges.md)). Les scores restent ceux du dernier diagnostic ; seule une édition manuelle en base les change (pas d'interface front).

## Parcours utilisateur
1. Clic sidebar "Radar compétences" — la vue s'affiche quasi-immédiatement car les axes sont déjà en mémoire.
2. Lecture du hero : moyenne générale + niveau global (exemple : "72/100 · Niveau intermédiaire").
3. Scan de la toolbar en haut : moyenne générale, axe en plus forte progression 30 jours, axe le plus faible.
4. Lecture du spider chart central : polygone coloré = niveau actuel, polygone pointillé = cible 12 mois.
5. Clic sur un point du radar ou sur un axe dans la liste de droite pour basculer en vue détail : score géant, jauge vs cible, variation 30 jours, points restant jusqu'à la cible et mini-courbe 12 semaines. "← Retour à la liste" revient aux huit axes.
6. Lecture de la colonne "Ce que dit ton radar" (à gauche) : quatre pavés calculés — point fort, angle mort, vague qui monte, cap atteint ou alerte régression.

## Fonctionnalités
- **Spider chart central** : un radar circulaire à quatre anneaux de graduation, une branche par axe IA, et deux polygones superposés — niveau actuel rempli et cible 12 mois en pointillé — pour visualiser l'écart au but en un coup d'œil.
- **Narratif « Ce que dit ton radar »** : quatre pavés calculés depuis les vraies données (point fort, angle mort, vague qui monte, cap atteint ou alerte régression) pour raconter le radar sans avoir à comparer les chiffres.
- **Toolbar 3 indicateurs** : moyenne générale, axe qui a le plus progressé sur 30 jours, axe le plus faible, pour situer le radar d'entrée de page.
- **Vue liste des axes** : huit cartes compactes à droite, chacune avec sa barre de progression, un marqueur de cible et la variation 30 jours avec flèche.
- **Vue détail axe** : au clic sur un axe, le panneau droit bascule en vue détail avec score géant, jauge vs cible, delta 30j, points restant jusqu'à la cible et mini-courbe d'historique sur 12 semaines. Vue de lecture : plus de raccourcis vers d'autres onglets, plus de note rédigée par l'assistant.
- **Titres longs sur deux lignes** : les labels « Prompting & RAG » ou « Agents / Orchestration » sont coupés automatiquement pour éviter le chevauchement sur le radar.
- **Message vide** : quand aucun score n'est enregistré, le narratif affiche « Radar vide : aucun score enregistré. »

## Front — structure UI
Fichier : [cockpit/panel-radar.jsx](cockpit/panel-radar.jsx) — 351 lignes, monté par [app.jsx:368](cockpit/app.jsx:368).

Structure DOM :
- `.panel-page > .panel-hero` — eyebrow (semaine ISO) + h1 (`<em class="serif-italic">axe par axe</em>`) + sub
- `.panel-toolbar > .radar-toolbar-stats` — 3 chips (Moyenne / Plus forte progression / Axe le plus faible)
- `<RadarSpider>` :
  - `.radar-wrap.radar-wrap--spider` (3 cols)
  - `.radar-aside--left` — narratif "Ce que dit ton radar" en 4 blocs
  - `.radar-center > svg.radar-svg + .radar-legend`
  - `.radar-aside--right` — `<AxisList>` OU `<AxisDetail>` selon `selectedAxis`

Pas d'id stable. Route id = `"radar"`. **Panel Tier 2** ; les données principales (axes) proviennent cependant de Tier 1.

## Front — fonctions JS
| Fonction | Rôle | Fichier/ligne |
|----------|------|---------------|
| `PanelRadar({ data })` | Composant racine : lit `window.APPRENTISSAGE_DATA.radar` (PAS `data.radar`). Plus de prop `onNavigate` : le panel ne navigue plus nulle part | [panel-radar.jsx:12](cockpit/panel-radar.jsx:12) |
| `RadarSpider({ axes, ... })` | Spider SVG 680×520, 2 polygones + N points + narratif | [panel-radar.jsx:84](cockpit/panel-radar.jsx:84) |
| `AxisList({ axes, onSelect })` | Vue par défaut de la colonne droite : 8 cards compactes | [panel-radar.jsx](cockpit/panel-radar.jsx) |
| `AxisDetail({ axis, onClose })` | Vue drill-down d'un axe : score, jauge vs cible, « Sur 30j », « À la cible », `AxisSparkline`. Les boutons « Voir recos » / « Défi cet axe » et le bloc « Note de Jarvis » sont retirés (ADR-57, ADR-58) | [panel-radar.jsx:323](cockpit/panel-radar.jsx:323) |
| `isoWeekRadar(d)` | Numéro de semaine ISO 8601 pour l'eyebrow | [panel-radar.jsx:4](cockpit/panel-radar.jsx:4) |
| `loadRadar()` | `GET skill_radar?order=axis`, Tier 1 | [data-loader.js](cockpit/lib/data-loader.js) |
| `buildRadar(rows)` | Normalise scores 0-5 → 0-100, calcule `delta_30d` via `history` JSONB, construit `summary` + `next_gap` (`axis`, `reason`). Ne produit plus `axes[].note` ni `next_gap.action` | [data-loader.js](cockpit/lib/data-loader.js) |
| `loadPanel("radar")` case | Aucun fetch : reconstruit `APPRENTISSAGE_DATA.radar` depuis `raw.radarRows` (lu en Tier 1) pour recalculer le delta 30 j au jour courant. N'est plus partagé avec `recos` et ne lit plus `learning_recommendations` | [data-loader.js](cockpit/lib/data-loader.js) |
| `window.APPRENTISSAGE_DATA` (repli de démo) | Réduit au seul radar (`axes` sans `note`, `summary`) : recos, challenges, wiki et signaux de démo retirés de `cockpit/data-apprentissage.js` | [data-apprentissage.js](cockpit/data-apprentissage.js) |

## Back — sources de données

| Table | Colonnes lues | Volumétrie |
|-------|--------------|------------|
| `skill_radar` | `id, axis, axis_label, score (0-5), target (0-100), history (JSONB), strengths, gaps, last_assessed` | 8 lignes (une par axe) |

`buildRadar` normalise `score ≤ 10` par `× 10` (donc 0-5 en DB → 0-100 à l'écran). Le reste est passthrough.

**Historique `history`** : tableau JSONB de `{date: "YYYY-MM-DD", score: 0-5, reason: "..."}`. Utilisé pour calculer `delta_30d` (diff score actuel vs score le plus récent datant de >30j).

## Back — pipelines qui alimentent
- **Daily pipeline** ([main.py](main.py)) : aucune écriture vers `skill_radar`.
- **Aucun écrivain depuis le 2026-11-24.** La seule écriture effective était le bump du panel Challenges (`score += score_reward`, 0,5 par défaut, plafonné à 5, au premier passage ≥ 70 % d'un défi, avec une entrée ajoutée à `history`) ; il est parti avec l'onglet (ADR-58). L'analyse hebdo, retirée elle aussi, lisait `skill_radar` sans l'écrire.

Édition initiale / seeding : manuel en base Supabase (aucune UI dédiée).

## Appels externes
- **Supabase REST (lecture)** : `loadRadar()` via `q("skill_radar", ...)` — Tier 1.
- **Supabase REST (écriture)** : aucune (le `PATCH skill_radar` de `bumpSkillRadar` est parti avec le panel Challenges).
- **localStorage** : aucune. Le panel n'écrit plus `recos-prefill-axis` ni `challenges-prefill-axis`.
- **Telemetry** : aucune propre au panel. `skill_radar_bumped` n'est plus émis (il l'était par le panel Challenges).

## Dépendances
- **Onglets in** : sidebar ; bouton « Ouvrir le radar » du bloc « Prochain gap à combler » du Brief.
- **Onglets out** : aucun (les boutons vers `recos` et `challenges` sont retirés avec ces onglets).
- **Pipelines** : aucun.
- **Variables d'env / secrets** : aucune.

## États & edge cases
- **Loading** : `<PanelLoader>` Tier 2 bref : le case `radar` de `loadPanel` ne fait plus aucun fetch, il reconstruit la forme depuis les lignes Tier 1.
- **Empty (`axes.length === 0`)** : `buildRadar` retourne `axes: []` + `next_gap.axis = "Radar à initialiser"`. Le narratif affiche « Radar vide : aucun score enregistré. »
- **Axe sans `history`** : `delta_30d = 0`. Les 4 narratifs restent corrects ("Pas encore assez d'historique pour détecter une tendance sur 30 jours").
- **Axe avec `delta_30d < 0`** : le bloc "Attention" remplace "Cap atteint" avec l'axe en régression.
- **Score > 100** : `buildRadar` cap à 100 via `Math.min(100, s)`.
- **Score < 50** : marqué `gap: true` — affichage avec point grossi.
- **Corpus introuvable** : `APPRENTISSAGE_DATA` manquant → crash au mount (`window.APPRENTISSAGE_DATA.radar.axes` ne peut pas être lu). À mitiger.

## Limitations connues / TODO
- [x] ~~Claim "Lancer le diagnostic" orphelin~~ → **reformulé** une première fois autour des challenges, puis le 2026-11-24, challenges retirés : le sous-titre ne promet plus rien (« Clique un axe pour le détail et l'historique 12 semaines »), l'état vide dit « Radar vide : aucun score enregistré. ».
- [x] ~~Pas de graphe historique par axe~~ → **ajouté** : `<AxisSparkline>` dans `AxisDetail` rend un SVG polyline des 12 derniers points de `history_12w`. Masqué si < 2 points (pas de signal). `buildRadar` expose désormais `history_12w` : tableau normalisé `{date, score}` trié asc, scores convertis en 0-100.
- [x] ~~CTA "Défi cet axe" sans prefill~~ → **sans objet (2026-11-24)** : les boutons « Défi cet axe » et « Voir recos », et leurs clés `challenges-prefill-axis` / `recos-prefill-axis`, sont retirés avec les onglets Challenges et Recommandations (ADR-58).
- [x] ~~Conversion ×10 vs ×20 incohérente~~ → **unifié en ×20** dans `buildRadar.norm` et `delta30`. Un score DB de 5 affiche maintenant 100/100 (avant : 50/100, bug latent). Les valeurs DB déjà ≥ 6 restent passthrough (forward-compat).
- [ ] **Migration DB future possible** : pour sortir définitivement de la double échelle 0-5 / 0-100, une seule SQL `UPDATE skill_radar SET score = LEAST(score * 20, 100) WHERE score <= 5` (à exécuter une fois) + simplification de `norm` en `Math.min(100, s)`. Non critique, forward-compat OK.
- [ ] **Scores figés** : depuis le retrait des challenges et de l'analyse hebdo (ADR-58), aucun geste ni pipeline ne fait bouger les scores ; le delta 30 jours tend vers 0 et le narratif « vague qui monte » n'a plus de matière.
- [ ] **Pas d'édition `strengths/gaps/goals`** depuis le front : tout est en base.
- [ ] **`next_gap` de `buildRadar` ne tient pas compte de `target`** : l'axe le plus bas en absolu est choisi, même si un autre axe a un plus grand gap vers sa cible.
- [ ] **Hardcoded "8 axes"** : le panel scale au nombre d'axes du DB, mais le titre dans l'admin / docs parle de "8 axes". Si un jour on ajoute "Sécurité IA" ou "Alignment" → doc à mettre à jour.
- [ ] **Pas de persistance de l'axe sélectionné** : reset à la navigation.
- [ ] **Sparkline utilise `history` brut** : si l'historique contient des entrées `{date, score}` avec `score = 0` (ex: reset), la ligne touche le bas. Pas de lissage / détection d'anomalie.
- [ ] **Panel monté sans gate d'auth explicite** : si RLS rejette le fetch, `APPRENTISSAGE_DATA.radar.axes` reste vide et le rendu se dégrade silencieusement. Pas de message d'erreur UI.

## Dernière MAJ
2026-11-24 : retrait des challenges, des recommandations et de l'analyse hebdo (ADR-58) et de l'assistant local (ADR-57). Le détail d'axe perd ses boutons « Voir recos » et « Défi cet axe » et le bloc « Note de Jarvis » (vide) ; le panel n'a plus aucune navigation sortante. Sous-titre et état vide ne parlent plus de challenges. `loadPanel("radar")` ne lit plus `learning_recommendations` et ne fait plus aucun fetch. Plus aucun écrivain de `skill_radar` : les scores affichés sont ceux du dernier diagnostic. Le radar sort de la liste des raccourcis Ctrl/Cmd+1 à 8 (il était Ctrl/Cmd+7).
2026-04-24 — réécriture Parcours utilisateur en vocabulaire produit.
2026-04-24 — réécriture Fonctionnalités en vocabulaire produit.
2026-04-23 — reformuler copy + sparkline 12w + prefill axe + fix conversion (local, non pushé)
