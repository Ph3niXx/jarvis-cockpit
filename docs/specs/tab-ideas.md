# Carnet d'idées

> Incubateur à backlog sans deadline : capture éclair (barre, formulaire ou palette Ctrl+K) → kanban 5 colonnes (graine → prête → parquée), suggestions tirées des signaux de la semaine, et rien d'inventé quand le carnet est vide.

## Scope
pro

## Finalité fonctionnelle
Stocker les idées de produits, side-projects, contenus et vie perso captées au fil de l'eau, les laisser mûrir sans pression de date, et les ranger par stade de maturité (5 colonnes : graine → incubation → maturation → prête → parquée). C'est l'onglet qui écrit le plus dans Supabase depuis le navigateur (INSERT + UPDATE sur `business_ideas`). La routine Miroir du soir lit la table et l'événement `idea_moved` chaque soir.

Jusqu'au 2026-11-24, une idée mûre pouvait être « promue en opportunité » (`status='promoted'`) pour rejoindre l'onglet Opportunités ; cet onglet est retiré avec l'analyse hebdo qui l'alimentait (ADR-58), et la promotion avec lui. Les idées au statut historique `promoted` s'affichent dans la colonne « Prête ». Le même jour, les 18 idées de démonstration de `data-ideas.js` ont été retirées : elles s'affichaient comme réelles dans le Carnet et sur le Brief.

## Parcours utilisateur
1. Clic sidebar "Carnet d'idées" (ou Ctrl/Cmd+7) : l'en-tête dit quand le carnet a été modifié pour la dernière fois (« mis à jour hier à 11h00 »), ou qu'il est vide.
2. Carnet vide : une phrase explique comment capturer la première idée ; aucune carte d'exemple n'est inventée.
3. Capture éclair dans la barre du haut : un titre suivi de `#libellés`, puis Entrée, et l'idée est enregistrée. Le bouton "Détails" ouvre le formulaire complet prérempli.
4. Depuis n'importe quel écran, Ctrl+K puis « Créer une idée : … » enregistre l'idée sans quitter l'écran en cours ; le Carnet la montre dès qu'on l'ouvre (ou se recharge s'il est déjà affiché).
5. Si des termes sont nouveaux ou en hausse cette semaine dans les Signaux et qu'aucune idée ne les aborde, une section « Suggestions » propose d'en faire des idées ("Ajouter au carnet" ouvre aussitôt la fiche de la nouvelle idée, "Ignorer" la masque).
6. L'idée phare (la prête la plus récemment travaillée, à défaut la plus récente en maturation) apparaît en grande carte : pitch, description, âge, signaux liés, actions Modifier / Parquer.
7. Choix entre la vue **Pipeline** (défaut) et la vue **Galerie**, avec filtres par catégorie et par libellés combinables.
8. En vue **Pipeline**, cinq colonnes (Graine → En incubation → En maturation → Prête → Parquée) ; glisser une carte d'une colonne à l'autre la fait mûrir. Sur téléphone, le déplacement passe par le menu « Déplacer » de la fiche.
9. Clic (ou Entrée au clavier) sur une carte : la fiche s'ouvre avec le titre, la description et les notes, deux champs distincts, les libellés avec autocomplétion, le stade, l'âge, les signaux liés et le menu « Déplacer vers ».
10. Un clic sur une pastille de signal ouvre l'onglet Signaux directement sur ce signal.
11. Après chaque enregistrement, revenir sur l'onglet montre l'état réel de la base : une idée captée ou déplacée ne disparaît plus.
12. Raccourcis : Alt+N, depuis n'importe quel onglet, ouvre le Carnet et place le curseur dans la barre de capture ; Alt+Maj+N ouvre le formulaire complet quand le Carnet est affiché, et ailleurs la palette en mode « nouvelle idée » ; P / G bascule entre Pipeline et Galerie. Ctrl+N n'est plus utilisé : le navigateur le réserve à une nouvelle fenêtre.

## Fonctionnalités
- **Capture éclair avec hashtags** : barre de saisie en tête de page, un titre suivi de `#libellés` puis Entrée crée l'idée ; les hashtags deviennent des libellés réutilisables.
- **Capture depuis la palette** : « Créer une idée : … » dans la palette Ctrl+K enregistre l'idée directement ; le Carnet la montre à l'ouverture suivante.
- **Carnet vide honnête** : sans idée, l'écran le dit et explique comment commencer ; plus aucune idée de démonstration.
- **Date de dernière modification réelle** : l'en-tête affiche la date de la dernière écriture dans le carnet, jamais une date figée.
- **Hero 4 chiffres** : idées, captées cette semaine, en maturation, prêtes (accordés au singulier comme au pluriel).
- **Idée phare** : la prête la plus récemment travaillée mise en avant, avec pitch, description, âge, signaux liés et actions Modifier / Parquer. Les barres Impact et Effort n'apparaissent que si ces valeurs sont renseignées : plus de 3/5 inventé ni de compteur « touchée N fois ».
- **Pipeline kanban 5 colonnes** : Graine → En incubation → En maturation → Prête (« À lancer ou à parquer ») → Parquée, avec glisser-déposer ; les anciennes idées « promues » apparaissent dans la colonne Prête.
- **Vue galerie** : mur de post-its colorés par catégorie, les prêtes en premier.
- **Filtres combinables** : cinq catégories (Business / Side project / Contenu / Jarvisception / Vie perso) et sélection multiple de libellés.
- **Fiche d'édition** : titre, description et notes éditables séparément (enregistrer ne remplace plus jamais la description par les notes), libellés avec autocomplétion, stade et âge en lecture, menu « Déplacer vers », bouton Parquer ; Ctrl+Entrée enregistre.
- **Écritures qui tiennent** : une idée captée, modifiée ou déplacée reste visible quand on quitte l'onglet et qu'on y revient.
- **Suggestions** : termes nouveaux ou en hausse cette semaine (jamais un terme absent de la semaine) pas encore couverts par une idée ; accepter crée l'idée et ouvre sa fiche, ignorer la masque définitivement.
- **Pastilles de signal ciblées** : un clic ouvre l'onglet Signaux sur le signal concerné, détail déplié.
- **Accessible au clavier** : cartes, filtres et vues se manipulent au clavier, avec un focus visible.

## Front — structure UI
Fichier : [cockpit/panel-ideas.jsx](cockpit/panel-ideas.jsx), monté par [app.jsx](cockpit/app.jsx). Cadre (catégories, étapes) : [cockpit/data-ideas.js](cockpit/data-ideas.js), sans idée ni date. Modale : [cockpit/components-ticket.jsx](cockpit/components-ticket.jsx).

Structure DOM :
- `.panel-page[data-screen-label="Carnet d'idées"]`
  - `.panel-hero` : eyebrow `Carnet d'idées · mis à jour {IDEAS_DATA.updated}` (ou « vide pour l'instant »), titre, sous-titre (phrase d'accueil si vide), `.id-herometa` (4 stats, masqué si vide)
  - `.id-capture` : input (`maxLength` 200, `aria-label`), bouton `.id-capture-go`, bouton "Détails", message `.id-capture-msg--ok|--err` (`role="status"` / `"alert"`), aide clavier (masquée sous 600 px)
  - `.id-suggests` (si au moins une suggestion)
  - Carnet vide : `.id-empty` à la place de l'idée phare et des vues
  - Sinon : `.id-flagship` (si une prête ou une en maturation), `.id-viewswitch` (boutons `aria-pressed` + `.id-viewswitch-count`), `.id-cats`, `.id-labfilters` (pastilles cliquables = boutons), puis `.id-pipe > .id-pipe-col × 5` (cartes `role="button"` focusables, `.id-pipe-col-empty`) ou `.id-gallery > .id-note × N`
  - `<TicketModalSlot>` → `window.TicketModal` avec `withNotes`
- Retirés le 2026-11-24 : le détail en ligne `IdeaDetail` (état `openId`, `handleSetLabels`, styles `.id-detail*`, `.id-lab-editor`, `.id-lab-input`), le compteur `×N` / `.id-pipe-card-touched`, les styles en ligne remplacés par des classes.

Catégories frontend (fixes) : `business | side | content | jarvis | life` ; le mapping DB `sector → category` est dans le loader. Les cartes du pipeline affichent le libellé de la catégorie, plus son identifiant anglais.

Route id = `"ideas"`. **Panel Tier 2**.

## Front — fonctions JS
| Fonction | Rôle | Fichier |
|----------|------|---------|
| `PanelIdeas({ data, onNavigate })` | Composant racine : état (vue, catégorie, libellés, capture, modale, pending), carnet vide, idée phare | [panel-ideas.jsx](cockpit/panel-ideas.jsx) |
| `allIdeas` (mémo) | Copie d'affichage de `IDEAS_DATA.ideas` où `promoted` devient `ready_to_promote` avec `status_db: "promoted"` (statut réel gardé pour la télémétrie) | [panel-ideas.jsx](cockpit/panel-ideas.jsx) |
| `FlagshipIdea({ idea, onOpenSignal, onDig, onArchive, pending })` | Grande carte de l'idée phare ; `IdeaScores` n'affiche Impact / Effort que s'ils sont renseignés | [panel-ideas.jsx](cockpit/panel-ideas.jsx) |
| `PipelineView({ ideas, stages, categories, onOpen, onMoveStatus, pending })` | 5 colonnes, glisser-déposer HTML5, cartes focusables (Entrée / Espace) | [panel-ideas.jsx](cockpit/panel-ideas.jsx) |
| `GalleryView({ ideas, onOpen })` | Mur de post-its, prêtes d'abord | [panel-ideas.jsx](cockpit/panel-ideas.jsx) |
| `SuggestionsSection({ allIdeas, onAccept, onDismiss, dismissedIds })` | Termes `new` / `rising` de `SIGNALS_DATA` (les absents ont `trend: "absent"` et n'y entrent pas), max 5 | [panel-ideas.jsx](cockpit/panel-ideas.jsx) |
| `TicketModalSlot(...)` | Injecte stade, âge, scores (s'ils existent), signaux, menu « Déplacer vers », bouton Parquer ; passe `withNotes` | [panel-ideas.jsx](cockpit/panel-ideas.jsx) |
| `IdSignalChip({ name, onClick })` | Pastille de signal (point de tendance) ; le clic pose `signals-focus-name` puis ouvre l'onglet Signaux | [panel-ideas.jsx](cockpit/panel-ideas.jsx) |
| `patchIdea(id, patch)` | `freshHeaders()` puis `PATCH /business_ideas?id=eq.{id}` ; en cas de succès, fusionne le patch dans la ligne brute (`IDEAS_DATA._raw`), rebâtit l'idée par `cockpitDataLoader.ideaFromRow`, puis `afterWrite` | [panel-ideas.jsx](cockpit/panel-ideas.jsx) |
| `createIdea({ title, body, notes, labels, signals })` | `freshHeaders()` puis `POST /business_ideas` ; la ligne rendue devient une idée par `ideaFromRow`, puis `afterWrite` | [panel-ideas.jsx](cockpit/panel-ideas.jsx) |
| `afterWrite(rawRows, ideas)` | Met à jour `IDEAS_DATA._raw`, `.ideas`, `.updated`, `.updated_iso`, puis `cockpitDataLoader.invalidateCache("ideas")` : le retour sur l'onglet relit la base | [panel-ideas.jsx](cockpit/panel-ideas.jsx) |
| `handleMoveStatus(id, next)` | Glisser-déposer, menu « Déplacer » et Parquer : `patchIdea({status, updated_at})` puis `track("idea_moved", { id, from_status, to_status })` | [panel-ideas.jsx](cockpit/panel-ideas.jsx) |
| `handleArchive(id)` | Confirmation, puis `handleMoveStatus(id, "parked")` | [panel-ideas.jsx](cockpit/panel-ideas.jsx) |
| `openEditModal(idea)` / `handleModalSave(ticket)` | Fiche : `description` ← `idea.body`, `notes` ← `idea.notes` (plus de remplacement de l'un par l'autre) ; enregistre `{title, description, notes, labels, updated_at}` puis `track("idea_edited")` ; en création, `track("idea_captured")` | [panel-ideas.jsx](cockpit/panel-ideas.jsx) |
| `handleCapture()` | Analyse les hashtags, `createIdea`, `track("idea_captured", { id, labels })` | [panel-ideas.jsx](cockpit/panel-ideas.jsx) |
| Palette (hors panel) | `cockpit/command-palette.jsx::createIdea()` écrit directement dans `business_ideas` (`idea_captured` avec `source:"palette"`), puis `app.jsx::refreshIdeas` invalide le cache `ideas` et recharge le Carnet s'il est affiché ; le panel n'a plus de clé `ideas-prefill` à lire | [command-palette.jsx](cockpit/command-palette.jsx) |
| `normalizeLabel` / `parseHashtags` / `labelTint` / `daysSince` / `ageLabel` / `idStoreGet` / `idStoreSet` | Utilitaires (libellés, âge, accès `localStorage` protégés) | [panel-ideas.jsx](cockpit/panel-ideas.jsx) |
| `TicketModal({ …, withNotes })` | Modale générique ; avec `withNotes`, un champ Notes distinct de la Description, renvoyé dans `notes` | [components-ticket.jsx](cockpit/components-ticket.jsx) |
| `T2.ideas()` | `GET business_ideas?order=created_at.desc&limit=100`, mémoïsé `ideas` | [data-loader.js](cockpit/lib/data-loader.js) |
| `ideaFromRow(row)` | Ligne → idée : `kicker` (« Idée · date » pour le secteur `other`), `one_liner`, `body`, `notes`, `status`, dates, `impact` / `effort` (null sans donnée), `signals` ; plus de `touched_count`, `alignment`, `origin`, `related_ids` | [data-loader.js](cockpit/lib/data-loader.js) |
| `buildIdeasFromDB(rows, now)` | Toujours une forme complète, même vide : `ideas` triées (prêtes puis récentes), `stats`, `updated_iso` = max(`updated_at`, `created_at`), `updated` = `ideasUpdatedLabel` | [data-loader.js](cockpit/lib/data-loader.js) |
| `ideasUpdatedLabel(iso, now)` | « aujourd'hui à 14h30 », « hier à 09h05 », « le 27 avril » (année si différente), heure locale | [data-loader.js](cockpit/lib/data-loader.js) |
| `loadPanel("ideas")` case | `T2.ideas()` (+ historique des signaux si `SIGNALS_DATA` ne vient que de l'échantillon du démarrage) → remplace toujours `IDEAS_DATA.ideas`, `stats`, `updated`, `updated_iso`, `_raw` | [data-loader.js](cockpit/lib/data-loader.js) |

## Back — sources de données

| Table | Colonnes (schéma live) | Usage |
|-------|------------------------|-------|
| `business_ideas` | `id uuid PK, title text NOT NULL, description text, sector text, related_trends text[], related_concepts text[], status text DEFAULT 'seed', market_size_estimate text, competition_level text, timing_score text, notes text, competitors jsonb DEFAULT '[]', created_at timestamptz DEFAULT now(), updated_at timestamptz DEFAULT now(), labels text[] NOT NULL DEFAULT '{}'` | **Lu** (100 dernières, ordre de création). **Écrit** : INSERT (capture, formulaire, suggestion), PATCH (déplacement, parking, édition). **Jamais DELETE** (aucune policy). `market_size_estimate`, `competition_level`, `timing_score` et `competitors` ne sont écrits par rien aujourd'hui. |
| `signal_tracking` | via l'onglet Signaux | Suggestions et pastilles de tendance (historique de la fenêtre, chargé par le cas `ideas` si besoin). |

Volumétrie (2026-11-24) : **1 ligne**, au statut historique `promoted`, affichée dans la colonne Prête.

**RLS** : 3 politiques sur `authenticated` : `auth_select`, `auth_insert`, `auth_update` ([sql/006_rls_authenticated.sql](sql/006_rls_authenticated.sql)). Aucune politique DELETE : "Parquer" est un UPDATE `status='parked'`.

## Back — pipelines qui alimentent
- **Aucun** : `main.py` n'écrit pas dans `business_ideas`. Les idées viennent de la capture, du formulaire et des suggestions.
- **Lecteurs** : la routine distante Miroir du soir (`docs/cowork-routines/daily-mirror.md`) lit les idées du jour et `idea_moved` (`from_status`, `to_status`) ; la Recherche cherche dans les idées.
- **Retirés le 2026-11-24** : l'indexeur RAG de l'assistant local (ADR-57) et le bouton « Envoyer au Carnet » des Opportunités (ADR-58).

## Appels externes
- **Supabase REST** :
  - `GET /rest/v1/business_ideas?order=created_at.desc&limit=100` (`T2.ideas()`, mémoïsé, invalidé après chaque écriture).
  - `POST /rest/v1/business_ideas` (`createIdea`), `PATCH /rest/v1/business_ideas?id=eq.{id}` (`patchIdea`), précédés de `window.sb.freshHeaders()`.
- **localStorage** : `idea.view`, `idea.cat`, `idea.labels`, `idea.suggestDismissed` (préférences) ; `signals-focus-name` (écrite au clic sur une pastille de signal).
- **Télémétrie** (`docs/telemetry.md`) : `idea_captured` `{id, labels}`, `idea_moved` `{id, from_status, to_status}` (aussi pour Parquer), `idea_edited` `{id}`, `suggestion_accepted` `{key, source}`. `idea_archived` et `idea_promoted` ne sont plus émis.

## Dépendances
- **Onglets in** : sidebar ; Alt+N et Ctrl/Cmd+7 ; palette Ctrl+K (« Créer une idée : … », enregistrée par la palette, ou Alt+Maj+N hors du Carnet). L'état « à jour » du Brief ne renvoie plus vers le Carnet depuis le 2026-11-24 (il propose « Revoir la sélection » et « Parcourir la veille »).
- **Onglets out** : Signaux (pastille ciblée).
- **Globals lus** : `window.IDEAS_DATA` (ideas, stages, categories, stats, updated), `window.SIGNALS_DATA.signals`, `window.TicketModal`, `window.cockpitDataLoader` (`ideaFromRow`, `ideasUpdatedLabel`, `invalidateCache`), `window.sb`, `window.track`, `window.cockpitConfirm`, `window.cockpitToast`.
- **Variables d'env / secrets** : aucun côté front.

## États & edge cases
- **Loading** : `PanelLoader` pendant le chargement Tier 2.
- **Base vide** : carnet vide annoncé (« Aucune idée pour l'instant »), pas de chiffres, pas d'idée phare ni de colonnes ; la barre de capture et les suggestions restent. Plus jamais les idées de démonstration (y compris en mode file://).
- **Hors connexion / client absent** : la capture dit « Hors connexion : l'idée n'a pas été enregistrée. » ; un déplacement en échec affiche « Déplacement impossible, réessaie. ».
- **Échec d'écriture** : rien n'est modifié à l'écran (l'état n'est mis à jour qu'après succès) ; la fiche affiche l'erreur et reste ouverte.
- **Retour sur l'onglet** : l'onglet est monté avec la liste en mémoire (écritures comprises), puis relit la base (cache invalidé) : aucune écriture ne disparaît.
- **Glisser sur sa propre colonne** : rien. Pendant un envoi : la carte n'est plus déplaçable (`pending`).
- **Idée au statut historique `promoted`** : colonne Prête à l'affichage ; la déplacer écrit le nouveau statut et `idea_moved` rapporte `from_status: "promoted"`.
- **Capture sans titre** (« #a #b ») : « Il faut au moins un titre avant les #libellés. »
- **Suggestion ignorée** : masquée pour de bon (préférence locale).

## Limitations connues / TODO
- [ ] **Glisser-déposer inopérant au doigt** : sur téléphone, le déplacement passe par la fiche.
- [ ] **Suggestion ignorée irréversible** sans vider la préférence locale.
- [ ] **Pas de déduplication approchée** à la création (« Launch LoRA » et « Lancer un LoRA » coexistent).
- [ ] **Impact / Effort jamais renseignés** : aucune interface ni pipeline n'écrit `market_size_estimate` / `competition_level` ; les barres n'apparaissent donc pas.
- [ ] **Recherche globale** : `cockpit/panel-search.jsx` interroge une colonne `teaser` qui n'existe pas (signalé au chantier concerné, la recherche d'idées échoue en silence).
- [x] ~~**Brief** : l'état « Tu as fait le tour » annonçait toujours « 2 idées qui dorment »~~ → **retiré (2026-11-24)** : l'état « à jour » du Brief ne montre plus d'idées.
- [x] ~~**`IDEAS_DATA.updated` figé au 21 avril**~~ → **corrigé (2026-11-24)** : date de la dernière écriture des lignes, recalculée après chaque écriture.
- [x] ~~**Écritures écrasées au retour sur l'onglet**~~ → **corrigé (2026-11-24)** : cache invalidé après chaque écriture réussie.
- [x] ~~**La fiche remplaçait la description par les notes**~~ → **corrigé (2026-11-24)** : deux champs distincts.
- [x] ~~**Idées de démonstration servies en production**~~ → **retirées (2026-11-24)**.
- [x] ~~**Scores 3/5 et « touchée 1 fois » inventés**~~ → **retirés (2026-11-24)**.
- [x] ~~**Détail en ligne mort (`IdeaDetail`)**~~ → **supprimé (2026-11-24)** : accepter une suggestion ouvre la fiche. La spec l'annonçait supprimé depuis avril, il ne l'était pas.
- [x] ~~**`idea_moved` au mauvais format**~~ → **corrigé (2026-11-24)** : `{id, from_status, to_status}`, celui que lit le Miroir du soir.
- [x] ~~**Texte de la palette perdu**~~ → **corrigé (2026-11-24)** par la palette elle-même, qui enregistre l'idée et rafraîchit le Carnet.

## Dernière MAJ
2026-11-24 : raccourcis Ctrl+N et Ctrl+Maj+N remplacés par Alt+N (capture rapide, depuis tout onglet) et Alt+Maj+N (formulaire complet dans le Carnet, palette en mode idée ailleurs) ; le Brief ne renvoie plus vers le Carnet depuis son état « à jour ».
2026-11-24 : plus d'idées de démonstration (le cadre seul reste dans `data-ideas.js`) et un carnet vide qui le dit ; date « mis à jour » calculée sur les lignes ; écritures précédées de `freshHeaders()` et suivies de l'invalidation du cache (une idée captée ne disparaît plus au retour) ; fiche avec description et notes séparées ; `idea_moved` au format `{id, from_status, to_status}`, Parquer compris ; événements documentés ; scores et compteur inventés retirés ; détail en ligne supprimé ; pastilles de signal ciblées ; cartes accessibles au clavier ; spec réécrite d'après le code (elle annonçait des correctifs absents : `formatIdeasUpdated`, suppression d'`IdeaDetail`, recherche `teaser`).
2026-11-24 : retrait de l'onglet Opportunités et de l'analyse hebdo (ADR-58) et de l'assistant local (ADR-57) : promotion, branche « opportunités » des suggestions, réception « Envoyer au Carnet », boutons « Demander à Jarvis », champs `jarvis_prompt`, `jarvis_enriched`, `promoted_to_opp`. Raccourci Ctrl/Cmd+7.
2026-04-24 : rétro-doc initiale.
