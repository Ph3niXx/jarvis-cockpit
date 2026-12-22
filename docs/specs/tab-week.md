# Ma semaine

> Vue récapitulative de la semaine en cours : dashboard factuel 6-KPIs + ruban 7 jours + lectures, ou version éditoriale racontée.

## Scope
mixte

## Finalité fonctionnelle
Donner un point hebdo unique qui croise **veille IA** (articles lus, streak, signaux) et **vie perso** (sport, gaming, sommeil, notes). Deux modes d'affichage : "Factuel" (dashboard multi-blocs) et "Éditorial" (article en prose adaptatif selon le volume de lecture). Panel Tier 1 : aucun fetch propre, consomme `data.week` construit au boot.

## Parcours utilisateur
1. Clic sidebar "Ma semaine" (ou raccourci "Ouvrir ma semaine" depuis le Brief).
2. La vue apparaît immédiatement avec les données de la semaine en cours déjà chargées.
3. Lecture du titre daté en tête de page : "Ma semaine · semaine S… · Lundi → Dimanche en toutes lettres".
4. Clic en toolbar pour choisir entre le mode **Factuel** (dashboard multi-blocs, par défaut) ou **Éditorial** (article en prose).
5. En mode **Factuel**, l'utilisateur scrolle verticalement à travers : six indicateurs clés en tête (articles lus, temps de lecture, streak, signaux détectés, séances sport, notes), ruban 7 jours avec barres d'activité (veille / sport / gaming), histogramme des lectures + nuage de thèmes, top quatre lectures en pleine largeur, puis trois cartes perso (sport / gaming / sommeil moyen).
6. En mode **Éditorial**, l'utilisateur lit un seul article au ton adaptatif (dense / régulier / léger / calme) selon le volume de veille, avec lede chiffré, pull-quote si la streak dépasse sept jours, liste des temps forts et grille de six chiffres en pied.

## Fonctionnalités
- **Toggle Factuel / Éditorial** : deux modes d'affichage sélectionnables en tête de page — dashboard multi-blocs ou article en prose racontée, selon l'humeur du matin.
- **Titre daté** : "Ma semaine · semaine S… · Lundi → Dimanche en toutes lettres" pour situer le récap.
- **Six indicateurs clés** : articles lus, temps de lecture, streak, signaux détectés, séances sport, notes, chacun avec sa variation vs la semaine précédente.
- **Ruban 7 jours** : une carte par jour Lundi→Dimanche avec trois barres de progression (veille / sport / gaming) normalisées sur la semaine.
- **Histogramme lectures** : un graphique barres 7 jours des articles lus, avec graduation pour repérer les pics et les creux.
- **Nuage de thèmes** : chips colorées des sujets dominants de la semaine, avec une jauge de poids relatif sur chaque.
- **Article éditorial adaptatif** : en mode Éditorial, le titre et le ton changent selon le volume de veille (semaine dense / rythme régulier / plus légère / calme), avec un pull-quote si la streak dépasse sept jours.
- **Top lectures** : les quatre articles les plus creusés de la semaine, en pleine largeur, avec jour, source et temps de lecture.
- **Bloc perso** : trois cartes synthèse côté vie perso (sport / gaming / sommeil moyen) pour un coup d'œil transverse.

## Front — structure UI
Fichier : [cockpit/panel-week.jsx](cockpit/panel-week.jsx) — 360 lignes, monté par [app.jsx:375](cockpit/app.jsx:375).

Structure DOM (mode factuel) :
- `.panel-page > .panel-hero` (eyebrow + h1 + sub)
- `.panel-toolbar` (label + pills mode)
- `.week-wrap`
  - `.week-stats-row` — 6 `.week-stat` (dont `.week-stat--accent` pour "Articles lus")
  - `.week-section` × N avec `.week-section-head` + contenu (Activité quotidienne, Top lectures en pleine largeur, Côté perso)
  - `.week-split` × 1 : container 2-col (Lectures + Thèmes)
  - `.week-perso-grid` : 3 `.week-perso-card` (grille passée de 4 à 3 colonnes ; elle garde ses 3 colonnes jusqu'au palier mobile de 760 px, où les cartes s'empilent)

Retirés le 2026-11-24 : la section « Synthèse auto · Jarvis » (`.week-summary*`, jamais alimentée), le bloc Challenges · Progression (`.week-chal-*`) et la ligne Musique du ruban (`data-color="neutral"`).

Mode éditorial :
- `.week-wrap.week-wrap--edito > .week-edito` (article unique, longue typographie)

Pas d'id HTML stable. Route id = `"week"`, URL hash `#week`, panel Tier 1.

## Front — fonctions JS
| Fonction | Rôle | Fichier/ligne |
|----------|------|---------------|
| `PanelWeek({ data })` | Composant racine : lit `data.week` seulement (plus de `data.challenges`, plus de navigation sortante) | [panel-week.jsx:113](cockpit/panel-week.jsx:113) |
| `StatBig({ label, value, unit, delta, accent })` | Tuile KPI avec delta flèche | [panel-week.jsx:6](cockpit/panel-week.jsx:6) |
| `ReadingChart({ days })` | Barres 7 jours avec grille numérotée | [panel-week.jsx:23](cockpit/panel-week.jsx:23) |
| `DayStrip({ days })` | 7 day-cards avec 3 activités (veille, sport, gaming) normalisées par max | [panel-week.jsx:48](cockpit/panel-week.jsx:48) |
| `ThemeCloud({ themes })` | Chips colorées avec barre de weight | [panel-week.jsx:99](cockpit/panel-week.jsx:99) |
| `isoWeekNum(d)` (inline) | Numéro de semaine ISO 8601 | [panel-week.jsx:120-125](cockpit/panel-week.jsx:120) |
| `buildWeek(recentArticles)` | Construit `data.week` au boot à partir des articles 30 jours | [data-loader.js:1028](cockpit/lib/data-loader.js:1028) |
| `loadRecentArticles(30)` | `GET articles?fetch_date=gte.<d-30>&order=fetch_date.desc&limit=400` | [data-loader.js:96](cockpit/lib/data-loader.js:96) |

Pas d'event listener global, que du React state local.

## Back — sources de données

| Table | Colonnes lues | Volumétrie |
|-------|--------------|------------|
| `articles` | `id, title, source, fetch_date` | 400 lignes / 30j max (limit Tier 1) |

**Tables NON lues malgré affichage** — c'est le cœur de la limitation du panel :
- `strava_activities` : panel affiche `personal.workouts.done/target` → toujours `0/3` car hardcodé dans `buildWeek`.
- `gaming_stats_daily` / `steam_games_snapshot` : `personal.gaming.total_min`, `top_game` → toujours `0` / `"—"`.
- `withings_measurements` (pour sommeil) : `personal.sleep_avg_h` → toujours `0`.

La musique (`music_*`, Last.fm) et les challenges (`weekly_challenges`) ne sont plus affichés depuis le 2026-11-24 (ADR-58, ADR-60) : `buildWeek` ne produit plus `personal.music`, `days[].music_min` ni `ai_summary`.

## Back — pipelines qui alimentent
- **Daily pipeline** ([main.py](main.py)) — nourrit `articles` pour `total_read` / `top_read` / `days[].read`. Le seul signal réel sur ce panel.
- **Strava / Withings / Steam** : syncs (Strava en pause, Withings 04:45, Steam 05:30 UTC) ; ces tables existent mais **ne sont pas jointes** à `buildWeek`.

## Appels externes
- **Supabase REST** : partagé avec la Home via `loadRecentArticles(30)` — aucun appel dédié à Week.
- **localStorage** : `read-articles` lu par `buildWeek` pour calculer `total_read` et `top_read`.
- **Aucune API externe** côté front.

## Dépendances
- **Onglets** : consomme `data.week` (Tier 1). Aucune navigation sortante depuis le retrait du bloc Challenges (2026-11-24).
- **Pipelines** : `daily_digest.yml` strictement obligatoire pour que la heatmap et les stats d'articles ne soient pas à zéro.
- **Variables d'env / secrets** : aucune côté front.

## États & edge cases
- **Loading** : pas de skeleton. Data injectée par Tier 1 avant le mount.
- **Empty (`articles 30j = []`)** : `days[*].read = 0`, `total_read = 0`, `top_read = []`. Mode éditorial bascule sur "Semaine calme — peu de veille" + lede "Pas encore de lecture enregistrée cette semaine."
- **`todayIdx` figé à Mardi** : `DayStrip` utilise `todayIdx = 1` hardcodé ([panel-week.jsx:56](cockpit/panel-week.jsx:56)). Classes `is-today` / `is-past` / `is-future` ne reflètent pas le jour réel.
- **Numéros de jour 14-20 hardcodés** : la day-card affiche `{14 + i}` ([panel-week.jsx:67](cockpit/panel-week.jsx:67)), toujours 14→20 peu importe la vraie date.
- **Perso "Au-dessus de l'objectif (2 min.)"** : texte figé dans la carte Sport ([panel-week.jsx:286](cockpit/panel-week.jsx:286)) peu importe `w.personal.workouts.done` vs `target`.
- **Perso "Stable vs semaine dernière"** : texte figé dans la carte Sommeil ([panel-week.jsx:304](cockpit/panel-week.jsx:304)).
- **Erreur réseau Tier 1** : `loadRecentArticles(30).catch(() => [])` → `buildWeek([])` → tout à zéro, layout OK.
- **Division par zéro** : `ReadingChart` fait `d.read / max` avec `max = Math.max(...days.map(d => d.read))`. Si toutes les valeurs sont 0, `max = 0`, division `0/0 = NaN` → barre invisible (mais pas de crash car React ignore les `height: NaN%`).

## Limitations connues / TODO
- [ ] **Personal block entièrement statique** : `buildWeek` remplit `personal` avec `{ workouts: {done:0,target:3}, gaming: {total_min:0, top_game:"—"}, sleep_avg_h: 0, notes_count: 0 }`. **Aucune intégration** avec Strava/Withings/Steam alors que ces tables existent.
- [x] ~~**`ai_summary` vide en permanence**~~ → **retiré (2026-11-24)** : la section « Synthèse auto · Jarvis » et son « mis à jour il y a 2h » écrit en dur sont supprimés, `buildWeek` ne produit plus `ai_summary` (ADR-57).
- [ ] **`themes: []`** ([data-loader.js:1060](cockpit/lib/data-loader.js:1060)) → `ThemeCloud` rend vide.
- [ ] **`compare_last.*.last = 0`** ([data-loader.js:1074-1078](cockpit/lib/data-loader.js:1074)) pour `signals_spotted` / `workouts` / `notes` → deltas affichés toujours `+N vs 0`.
- [ ] **`todayIdx = 1` (Mardi) hardcodé** dans le DayStrip — lundi ou samedi affiche "Mardi = aujourd'hui".
- [ ] **Numéros de jour 14-20 hardcodés** ([panel-week.jsx:67](cockpit/panel-week.jsx:67)).
- [x] ~~**`data.challenges` non wiré en Tier 1**~~ → **sans objet (2026-11-24)** : le bloc Challenges est retiré avec l'onglet (ADR-58).
- [ ] **`reading_time_min = total_read * 3`** ([data-loader.js:1058](cockpit/lib/data-loader.js:1058)) — heuristique 3 min/article, pas une vraie mesure.
- [ ] **`total_marked = total_read`** ([data-loader.js:1056](cockpit/lib/data-loader.js:1056)) — pas de distinction lu/bookmarké côté backend (cf. même TODO que Brief).
- [ ] **Pas de persistance du mode Factuel/Éditorial** : retour à "factuel" à chaque navigation.
- [ ] **Pas de détection "aujourd'hui"** : `fmtDay(monday)` → `fmtDay(sunday)` affiche la plage mais aucun marqueur visuel "tu es ici" sur `DayStrip`.

## Dernière MAJ
2026-11-24 : le bloc perso garde ses 3 cartes sur une rangée entre 761 et 900 px ; le palier à 2 colonnes, pensé pour 4 cartes, les rangeait en 2 + 1.
2026-11-24 : retrait de la musique (ligne du ruban 7 jours, carte du bloc perso, mention du sous-titre ; ADR-60), du bloc Challenges · Progression et de son « Voir tous » (ADR-58), et de la section « Synthèse auto · Jarvis », jamais alimentée (ADR-57). Top lectures passe en pleine largeur, le bloc perso en trois cartes. Le panel ne lit plus que `data.week`.
2026-04-24 — réécriture Parcours utilisateur en vocabulaire produit.
2026-04-24 — réécriture Fonctionnalités en vocabulaire produit.
2026-04-23 — d752b79
