# Jarvis Lab

> Documentation vivante du cockpit : catalogue des onglets + architecture en 4 vues + **lecteur Markdown des specs détaillées** (`docs/specs/*.md`). Le panel agrège quatre sources : `jarvis/spec.json` (catalogue), `docs/architecture/*.yaml` (architecture), `docs/specs/index.json` (sommaire specs) et `docs/specs/tab-<slug>.md` (corps de la spec, rendu à la demande).

## Scope
perso

## Finalité fonctionnelle
Panel **méta** : comprendre l'architecture du cockpit et lire la doc de chaque onglet sans quitter l'app. « Jarvis » est ici le nom de marque du cockpit, pas l'assistant local retiré le 2026-11-24.

Le fichier `jarvis/spec.json` (éditable à la main par Claude Code) contient le catalogue **`cockpit_tabs.groups[]`** : les onglets du cockpit par groupe, avec `panel_file`, `data_sources`, `frequency`, `update_details`. Il contenait aussi, jusqu'au 2026-11-24, une roadmap `phases[]` des phases de build de l'assistant local (inférence locale, RAG, mémoire, observers…), que le panel affichait en tête (chips de phase, grille de features filtrable, tiroir de détail). L'assistant est retiré (ADR-57) et la roadmap avec lui : `phases` reste une liste vide, parce que `scripts/validate_spec.py` l'exige, et le panel ne la lit plus.

Le panel fetch chaque source une fois (cache mémoire module-level), affiche le catalogue groupé, l'architecture en 4 vues lues dans les YAML versionnés, puis le lecteur de specs. La validation de `spec.json` (structure, et synchro de ses onglets avec la sidebar et l'index des specs) tourne en CI à chaque push touchant `jarvis/spec.json`, `docs/specs/index.json` ou `cockpit/nav.js` (`.github/workflows/validate-spec.yml`).

## Parcours utilisateur
1. Clic sidebar "Jarvis Lab" (groupe Coulisses) : le panel charge le catalogue des onglets.
2. Lecture du header : source du catalogue + date de dernière mise à jour.
3. Lecture du catalogue des onglets : nombre d'onglets et de groupes, puis les onglets groupés (Aujourd'hui / Veille / Apprentissage / Business / Personnel / Coulisses) avec description, sources de données, fréquence de mise à jour et fichier du panel. Clic sur le corps d'une carte amène au lecteur de spec tout en bas ; clic sur "Ouvrir ↗" quitte Jarvis Lab pour basculer sur le vrai onglet.
4. Scroll vers la section **Architecture** pour explorer l'architecture en 4 vues : Couches, Flux par domaine, Timeline crons, Dépendances. Clic sur un onglet charge la vue correspondante (chaque fichier est chargé à la demande, puis gardé en mémoire).
5. En vue **Couches**, lecture du diagramme en trois bandes horizontales Front / Middle / Back avec le rail orange à droite pour les sauts de couche et les flèches internes dans les couloirs. Légende en pied de diagramme.
6. En vue **Flux par domaine**, clic sur une pastille (veille-ia, perso-strava, perso-withings, perso-steam) pour afficher le diagramme linéaire gauche→droite de ce domaine (source API → pipeline → tables → panels).
7. En vue **Timeline crons**, lecture de la bande 24 heures UTC avec chaque cron quotidien positionné à son heure, libellés étagés sur trois lignes pour éviter le chevauchement, plus un rappel des crons hebdomadaires.
8. En vue **Dépendances**, clic sur un panel à gauche pour voir à droite les tables qu'il lit, écrit, ses RPCs éventuelles, ses appels externes et ses sources statiques, avec pastille RLS (authenticated / service_role / public) sur chaque table.
9. Lecture des specs détaillées en pied de page : colonne gauche avec les onglets groupés par scope (Pro / Perso / Mixte), document central en rendu Markdown riche, table des matières à droite avec scroll fluide vers chaque section au clic. Les specs des onglets retirés n'y figurent pas.
10. Clic sur "Rafraîchir" dans le header pour vider le cache local et recharger le catalogue sans recharger la page.

## Fonctionnalités
- **Catalogue des onglets du cockpit** : section qui liste tous les onglets groupés (Aujourd'hui / Veille / Apprentissage / Business / Personnel / Coulisses), chaque carte indiquant sa description, ses sources de données et sa fréquence de mise à jour. Clic sur le corps amène au lecteur de spec ; bouton « Ouvrir ↗ » navigue vers le vrai onglet.
- **Section Architecture en 4 vues** : un bloc dédié expose l'architecture du projet sous forme de quatre onglets sélectionnables : Couches (diagramme Front / Middle / Back avec rail droit pour les sauts de couche), Flux par domaine (diagrammes linéaires par flux fonctionnel, par exemple veille-ia), Timeline crons (24 h UTC avec les crons quotidiens positionnés), Dépendances (matrice panel ↔ table avec pastille RLS et compteurs lecture/écriture). Les contenus sont lus depuis des fichiers YAML versionnés, donc éditer un fichier recharge la vue au prochain reload sans toucher au code. Les flux des pipelines retirés ne sont plus proposés.
- **Lecteur Markdown des specs** : en bas de page, un lecteur trois colonnes : liste par scope Pro / Perso / Mixte (stubs relégués en fin de groupe), document central (rendu Markdown sécurisé), table des matières collante à droite avec scroll fluide vers chaque section. Les specs archivées des onglets retirés ne sont ni listées, ni comptées, ni ouvrables.
- **Badge de statut des specs** : indique clairement si l'onglet est « documenté » ou si le spec est encore un stub (un message explicite remplace le contenu dans ce dernier cas).
- **Bouton « Rafraîchir »** : en header, vide le cache local et recharge le catalogue pour voir immédiatement les modifications récentes sans recharger la page.

## Front — structure UI
Fichier : [cockpit/panel-jarvis-lab.jsx](cockpit/panel-jarvis-lab.jsx), 1143 lignes. Stylesheet : [cockpit/styles-jarvis-lab.css](cockpit/styles-jarvis-lab.css), préfixe `.jl-*`.

Structure DOM :
- `<section id="jarvis-lab" class="jl-root">` — racine (même container pour états loading/error/ready)
  - `.jl-header` : titre + sub "Source : jarvis/spec.json · Dernière MAJ : {date}" + `.jl-refresh-btn`
  - `.jl-specs` : catalogue cockpit (`JLCockpitSpecs`)
    - `.jl-specs-head` : eyebrow « Specs cockpit » + titre « Catalogue des onglets » + sub « N onglets · M groupes · {summary} »
    - Pour chaque groupe : `.jl-tab-group > .jl-tab-group-header + .jl-tab-grid > .jl-tab-card`
  - `.jl-arch-section#jarvis-lab-architecture` : architecture (`JLArchitectureViewer`), 4 onglets `.jl-arch-tab`
  - `.jl-specs-viewer` : lecteur de specs (`JLSpecsViewer`) avec `.jl-specs-sidebar` (ou `.jl-specs-mobile-select`), `.jl-specs-doc`, `.jl-specs-toc`

Retirés le 2026-11-24 (ADR-57) : la roadmap `.jl-roadmap` (chips de phase `.jl-node`), le résumé de phase `.jl-summary`, la barre de filtres statut × scope `.jl-filter-bar`, la grille `#jarvis-lab-features` / `.jl-features-grid`, le tiroir `.jl-drawer` + `.jl-overlay`, et environ 580 lignes de CSS associées.

**Panel non-Tier 2** : absent de `TIER2_PANELS`. Pas de loader générique : le panel gère son propre loading/error via la logique fetch interne.

## Front — fonctions JS
| Fonction / Composant | Rôle | Fichier/ligne |
|----------------------|------|---------------|
| `__fetchJarvisSpec(force)` | Fetch `./jarvis/spec.json` avec cache module-level + `cache: "no-store"` | [panel-jarvis-lab.jsx:69](cockpit/panel-jarvis-lab.jsx:69) |
| `__fetchSpecsIndex(force)` / `__fetchSpecMd(slug)` / `__parseSpecMd(src)` | Index des specs, corps Markdown d'une spec, rendu `marked` + DOMPurify + TOC H2 | [panel-jarvis-lab.jsx:17-66](cockpit/panel-jarvis-lab.jsx:17) |
| `PanelJarvisLab({ onNavigate })` | Composant racine : fetch du catalogue, refresh, focus d'une spec depuis le catalogue. Ne lit plus `spec.phases` | [panel-jarvis-lab.jsx:1045](cockpit/panel-jarvis-lab.jsx:1045) |
| `JLCockpitTabCard({ tab, onFocusSpec, onNavigate })` | Carte d'onglet : clic corps → spec, bouton « Ouvrir ↗ » → `onNavigate(tab.id)` | [panel-jarvis-lab.jsx:90](cockpit/panel-jarvis-lab.jsx:90) |
| `JLCockpitSpecs({ spec, onFocusSpec, onNavigate })` | Section catalogue (groupes × cards), compte les onglets et les groupes | [panel-jarvis-lab.jsx:141](cockpit/panel-jarvis-lab.jsx:141) |
| `JLSpecsViewer({ onOpenTab, selectedSlug, onSelectSlug, forwardRef })` | Lecteur de specs. Le mémo `tabs` écarte les entrées `status: "archived"` de l'index avant tri : elles ne sont ni listées (sidebar, sélecteur mobile), ni comptées, ni ouvrables | [panel-jarvis-lab.jsx:336](cockpit/panel-jarvis-lab.jsx:336) |
| `JLArchitectureViewer()` | Section Architecture, 4 onglets, YAML chargés à la demande | [panel-jarvis-lab.jsx:987](cockpit/panel-jarvis-lab.jsx:987) |
| `__ARCH_FLOW_SLUGS` | Flows proposés en vue Flux : `veille-ia`, `perso-strava`, `perso-withings`, `perso-steam`. Les flows `status: archived` (`jarvis-rag`, `perso-lastfm`, `tft`, `business-opps`, `activity-briefs`) n'y figurent plus | [panel-jarvis-lab.jsx](cockpit/panel-jarvis-lab.jsx) |
| `ArchTimelineView()` | Timeline 24 h des crons de `pipelines.yaml` : quotidiens positionnés, hebdomadaires en rappel. La mention « toutes les 2 h » (compteur du sous-titre et ligne de note) n'est rendue que s'il en existe, plus aucune depuis le retrait de TFT | [panel-jarvis-lab.jsx:769](cockpit/panel-jarvis-lab.jsx:769) |

Retirés le 2026-11-24 : `JLRoadmapNode`, `JLPhaseSummary`, `JLFeatureCard`, `JLFilterChip`, `JLFilterBar`, `JLFeaturesGrid`, `JLBadges`, `JLDependencyLink`, `JLDrawerContent`, `JLDrawer`, les états de phase / filtres / tiroir et l'auto-sélection de phase.

## Back — sources de données

| Source | Type | Volumétrie |
|--------|------|------------|
| [jarvis/spec.json](jarvis/spec.json) | Fichier JSON statique servi par GitHub Pages / dev server | 28 onglets en 6 groupes, `phases: []` (au 2026-11-24) |
| [docs/specs/index.json](index.json) | Sommaire des specs | 33 entrées dont 5 `archived` (jarvis, recos, challenges, opps, music) |
| `docs/specs/tab-<slug>.md` | Corps des specs | 28 specs actives ; les 5 archivées vivent dans `docs/specs/_archive/` |
| `docs/architecture/*.yaml` | `layers.yaml`, `pipelines.yaml`, `dependencies.yaml`, `flows/*.yaml` | Chargés à la demande par vue |
| Cache navigateur | `__jarvisLabSpecCache`, `__jlSpecsIndexCache`, `__jlSpecsMdCache` module-level | Invalidé au reload (le bouton Rafraîchir ne vide que le catalogue) |

**Aucune table Supabase**. Aucun appel API externe. Le panel est read-only.

Format spec.json (haut niveau) :
```json
{
  "meta": { "version", "updated_at", "description" },
  "phases": [],
  "cockpit_tabs": {
    "summary": "...",  // optionnel
    "groups": [
      {
        "id", "label",
        "tabs": [
          { "id", "label", "icon", "description", "panel_file", "data_sources", "frequency", "update_details" }
        ]
      }
    ]
  }
}
```

## Back — pipelines qui alimentent
- **Aucun pipeline automatique**. Le fichier `jarvis/spec.json` est **édité à la main** (par l'utilisateur ou par Claude Code lors des refactors) ; son `meta.description` le dit.
- **Validation et synchro en CI** : `.github/workflows/validate-spec.yml` lance `scripts/validate_spec.py` sur tout push ou PR modifiant `jarvis/spec.json`, `docs/specs/index.json`, `cockpit/nav.js` ou le script (et, en push, son `.yml`). Le script vérifie :
  - Métadonnées (`version`, `updated_at` ISO)
  - `phases` présent et de type liste (vide depuis le 2026-11-24 ; les contrôles de phases et de features ne portent donc plus sur rien)
  - `cockpit_tabs.groups[]` (si présent) : ids uniques, 6 champs requis par onglet (`id, label, description, data_sources, frequency, panel_file`), `frequency` ∈ enum, `data_sources` non vide
  - Synchro des onglets (depuis le 2026-11-24) : les ids de `cockpit/nav.js`, les `dom_id` des entrées actives de `docs/specs/index.json` et les ids de `cockpit_tabs` forment le même ensemble. Sinon le script échoue en listant chaque écart et la correction attendue (archiver l'entrée, l'ajouter, sortir l'onglet du catalogue)
- **Pipelines backend** : aucun ne touche `spec.json`.

## Appels externes
- `fetch("./jarvis/spec.json", { cache: "no-store" })`, `fetch("./docs/specs/index.json")`, `fetch("./docs/specs/tab-<slug>.md")`, `fetch("./docs/architecture/<fichier>.yaml")` : chacun mis en cache module.
- Aucune écriture. Aucun endpoint Supabase. Aucune télémétrie.

## Dépendances
- **Onglets in** : sidebar group "Coulisses" uniquement.
- **Onglets out** : le catalogue cockpit (bouton « Ouvrir ↗ ») et le lecteur de specs (« Ouvrir l'onglet → ») appellent `onNavigate`, permettant de sauter vers n'importe quel onglet listé. Un id qui n'est plus dans la sidebar ramène au Brief.
- **Pipelines** : aucun requis.
- **Variables d'env / secrets** : aucun — 100% client-side.
- **Fichiers dépendances** : [jarvis/spec.json](jarvis/spec.json) (obligatoire) ; [scripts/validate_spec.py](scripts/validate_spec.py) + workflow CI (pour garantir l'intégrité).

## États & edge cases
- **Loading** : `{!spec}` → `<div class="jl-loading">Chargement de spec.json…</div>`.
- **Erreur fetch** (404, JSON invalide, CORS, etc.) : `setErr(e)` + log `[jarvis-lab] spec load failed` → `<div class="jl-error">Impossible de charger spec.json — vérifie que le fichier existe et que le serveur est en cours d'exécution.</div>`.
- **`cockpit_tabs` absent** : la section catalogue ne rend rien (`return null` dans `JLCockpitSpecs`).
- **Entrée de catalogue incomplète** : une carte sans `data_sources` s'affiche sans sources plutôt que de lever une erreur.
- **Spec archivée** : une entrée `status: "archived"` de l'index est filtrée avant tout rendu ; un focus demandé sur son slug (clic sur une carte du catalogue) ne trouve rien et le lecteur reste sur « Aucune spec sélectionnée ».
- **Unmount pendant fetch** : `cancelled = true` garde bloque le `setSpec` / `setErr`.
- **`meta.updated_at` absent** : header affiche "Dernière MAJ : —".
- **Pas d'auth requise** : `spec.json` est livré avec le build GitHub Pages, accessible sans session.

## Limitations connues / TODO
- [x] ~~**Duplication spec.json ↔ docs/specs/**~~ → **contrôlée (2026-11-24)** : `scripts/validate_spec.py` fait échouer la CI `validate-spec` dès que les ids de `cockpit/nav.js`, les `dom_id` des entrées actives de `docs/specs/index.json` et les ids de `jarvis/spec.json::cockpit_tabs` divergent. La synchro reste manuelle : les scripts `scripts/sync_specs.py` et `scripts/spec_drift_check.py` annoncés le 2026-04-24, et le mode `--strict`, n'ont jamais été versionnés.
- [x] ~~**Spec.json édité à la main**~~ → **sans objet pour la roadmap (2026-11-24)** : la détection de dérive des features (`implementation.files[]`, features *stalled*) portait sur `phases`, désormais vide. Le catalogue reste édité à la main, par design.
- [x] ~~**`cockpit_tabs` tabs non cliquables**~~ → **fixé (2026-04-24)** : `JLCockpitTabCard` est cliquable (`onNavigate(tab.id)`). `PanelJarvisLab` accepte le prop `onNavigate` (cascade via `JLCockpitSpecs`). Focus-visible + hover lift côté CSS.
- [x] ~~**Pas de refresh manuel**~~ → **fixé (2026-04-24)** : bouton "Rafraîchir" dans le header (`.jl-refresh-btn`). Vide `__jarvisLabSpecCache` + refetch + update state. Disabled pendant le fetch, label switch vers "Rechargement…".
- [x] ~~**Drawer nav "back"**, **filtres non persistés**, **aria-live absent sur le drawer**, **télémétrie des `key_decisions`**, **`scope` binaire perso/pro des features**~~ → **sans objet (2026-11-24)** : la roadmap, ses filtres et son tiroir sont retirés (ADR-57).
- [ ] **Pas de recherche / tri** dans le catalogue cockpit : 28 cards, pas de filtre par `frequency` ni par `data_source`.
- [ ] **Cache module-level non invalidable** : `__jarvisLabSpecCache` n'est pas exposé sur `window` — impossible de le vider depuis la console sans reload.
- [ ] **Pas de version check** : si `spec.meta.version` bouge, le panel charge mais ne signale rien.

## Dernière MAJ
2026-11-24 : le sous-titre de la Timeline n'affiche plus « 0 cron(s) toutes les 2 h ». `scripts/validate_spec.py` vérifie désormais la synchro des onglets entre `cockpit/nav.js`, `docs/specs/index.json` et `jarvis/spec.json`, et la CI `validate-spec` se déclenche aussi sur l'index et sur `nav.js` ; la limitation qui donnait cette synchro pour « fixée » le 2026-04-24 citait deux scripts jamais versionnés.
2026-11-24 : **retrait de la roadmap du projet local (ADR-57).** La roadmap des phases de l'assistant local (chips P1-P7, résumé de phase, filtres statut × scope, grille de features, tiroir de détail) disparaît avec lui : `jarvis/spec.json` garde `phases: []` et le panel ne la lit plus. Le panel ne montre plus que le catalogue des onglets, l'architecture et les specs. Le lecteur de specs ignore les entrées `status: "archived"` de l'index (Jarvis, Recommandations, Challenges, Opportunités, Musique, archivées dans `docs/specs/_archive/`). La vue Flux ne propose plus que veille-ia, perso-strava, perso-withings et perso-steam ; les flows jarvis-rag, activity-briefs, perso-lastfm, tft et business-opps passent `status: archived`. Le panel est rangé dans le groupe Coulisses (il l'était déjà ; la spec le plaçait encore « après Jarvis » dans Personnel).
2026-04-30 — hygiène CSS (round 2), fallbacks hex Obsidian-themed retirés des `var(--token, #fallback)` dans la section Architecture (timeline crons, vue Couches, vue Flux, vue Dépendances). Plus de risque qu'un fallback gris-foncé s'affiche en Dawn si une variable manquait. Seul `#8a74ff` (line 771, border-left "weekly" sur les tab-cards) reste hardcodé — orphelin sans équivalent dans le design system.
2026-04-30 — hygiène CSS, hex hardcodés du palette `--jl-*` (lignes 7-17 et 433-443) remplacés par alias vers les tokens globaux (`--bg`, `--bg2`, `--bg3`, `--bd`, `--tx`, `--tx2`, `--tx3`, `--brand`, `--neutral`, `--alert`). Le panel respecte désormais Dawn / Obsidian / Atlas. Hex orphelin conservé : `#8a74ff` (line 771, indicateur catégoriel "weekly" — pas d'équivalent dans le design system).
2026-04-24 — ajout section Architecture (4 vues : Couches / Flux / Timeline / Dépendances) lues depuis docs/architecture/*.yaml.
2026-04-24 — réécriture Parcours utilisateur en vocabulaire produit.
2026-04-24 — réécriture Fonctionnalités en vocabulaire produit.
2026-04-24 — retrodoc initial basé sur HEAD `c456ac9`. Correctifs appliqués le même jour :
- [scripts/sync_specs.py](scripts/sync_specs.py) — sync auto `docs/specs/index.json` ← `jarvis/spec.json::cockpit_tabs` (dry-run / --write / --strict).
- [scripts/spec_drift_check.py](scripts/spec_drift_check.py) — détection dérives (files manquants, features stalled, spec obsolète).
- [.github/workflows/validate-spec.yml](.github/workflows/validate-spec.yml) — nouvelles étapes CI (strict sync + warn drift).
- [cockpit/panel-jarvis-lab.jsx](cockpit/panel-jarvis-lab.jsx) — `JLCockpitTabCard` cliquable (cascade `onNavigate`) + bouton "Rafraîchir" dans le header.
- [cockpit/styles-jarvis-lab.css](cockpit/styles-jarvis-lab.css) — `.jl-refresh-btn`, `.jl-header-main`, reset button pour `.jl-tab-card`.
