# Mon profil

> Centre de contrôle du contexte personnel : 4 zones empilées affichent et éditent 3 tables (user_profile, commitments, user_profile_history), avec score de complétude, export JSON et copie du payload Claude.

## Scope
mixte

## Finalité fonctionnelle
Panel "back-office" du profil utilisateur. `user_profile` est la table clé/valeur du contexte personnel (identité, rôle, ambitions, intérêts…) ; elle sert aussi de magasin de réglages à d'autres onglets (adresse d'Atlas, clé TMDB, relevés `stacks.*`), clés masquées ici.

Qui lit le contexte personnel (hors clés de réglage), au 2026-11-24 :
- la routine distante Jobs Radar, qui croise `user_profile` et `skill_radar` pour le match des compétences des offres (cf. [tab-jobs.md](tab-jobs.md)) ;
- le pipeline quotidien `veille_picks` (06:30 UTC), qui envoie chaque jour 7 champs du profil (`identity`, `ambitions`, `interests`, `what_excites_me`, `what_frustrates_me`, `sectors_of_interest`, `current_projects`) à Gemini pour choisir et justifier les 3 articles du jour (cf. [tab-top.md](tab-top.md)) ;
- l'utilisateur lui-même, via le bouton « Copier le payload Claude » qui met le contexte dans le presse-papiers pour une conversation.

Jusqu'au 2026-11-24, deux consommateurs automatiques s'y ajoutaient : `get_user_context()` de l'analyse hebdo (`weekly_analysis.py`) injectait le profil dans chaque prompt Claude, et le nightly learner de l'assistant local écrivait `profile_facts` et `entities`, que le panel affichait en zones Faits appris, Entités, Triangulation et Questions inconfortables. Les deux sont retirés (ADR-57, ADR-58), et ces quatre zones avec eux. Les tables `profile_facts`, `entities` et `uncomfortable_questions` restent en base, orphelines.

Le panel sert à : (1) **voir** le payload exact que copie le bouton (tokens estimés, fraîcheur par champ, mode « mission » qui écarte les champs opérationnels), (2) **éditer** les champs user_profile avec sauvegarde directe en base + historique append-only, (3) **gérer** une table actionnable `commitments` (objectifs + deadlines + dernier mouvement). Export JSON + copie du payload en un clic.

## Parcours utilisateur
1. Clic sidebar "Mon profil" : le panel charge en parallèle le profil, les commitments et l'historique des modifications.
2. Lecture du header : nom et rôle, date de dernière mise à jour du profil, nombre de commitments, et jauge de complétude du profil.
3. Utilisation de la toolbar : recherche dans les commitments + trois boutons (Éditer mon profil, Copier le payload Claude, Exporter JSON).
4. Si des champs utiles du profil sont manquants, une pastille liste les cinq premiers manquants, cliquables pour ouvrir l'éditeur directement sur le champ concerné.
5. Si l'identité est renseignée, un bandeau « Identité déclarée » la rappelle en haut ; un clic ouvre son édition.
6. Parcours vertical des quatre zones numérotées :
   - **Zone 01 · Ce que Claude voit de toi** : terminal listant tous les champs du profil qui partent dans le payload copié, avec toggle "Général / Mission". Clic sur une ligne pour éditer le champ.
   - **Zone 02 · Commitments** : table d'objectifs avec deadline, prochaine action, dernier mouvement, statut, tri par ancienneté du dernier mouvement ou par deadline. Ajout / édition inline + bouton Archiver.
   - **Zone 03 · Éditeur + Historique** : tous les champs du profil en édition inline + formulaire pour ajouter un champ personnalisé, et à droite les vingt derniers changements avec l'avant / après au clic.
   - **Zone 04 · Préférences UI** : case à cocher pour réafficher le bouton d'aide clavier flottant.

## Fonctionnalités
- **Score de complétude** : pour 10 champs utiles du profil (identité, rôle, contexte entreprise, ambitions, intérêts, projets en cours, motivations, frustrations, secteurs, style d'apprentissage), une jauge en tête affiche le nombre rempli sur dix avec pourcentage, et une pastille liste les premiers champs manquants, cliquables pour ouvrir l'éditeur directement sur le champ.
- **Zone Contexte Claude** : terminal qui liste ce que contient le payload copié par le bouton « Copier le payload Claude », avec un toggle « Général » / « Mission » (le mode mission écarte les champs opérationnels), comptage des tokens estimés et badge fraîcheur (FRESH / STABLE / STALE) par ligne. Clic sur une ligne ouvre l'édition du champ.
- **Zone Commitments** : table d'objectifs actionnables avec deadline, prochaine action, dernier mouvement, statut, triable par ancienneté ou deadline. Ajout / édition inline / archivage.
- **Zone Éditeur + Historique** : tous les champs du profil en édition inline, formulaire pour ajouter un champ personnalisé, et à droite les vingt derniers changements du profil (avant / après au clic) pour tracer l'évolution.
- **Recherche dans les commitments** : un champ qui filtre les commitments sur l'objectif, la prochaine action et les notes.
- **Copier le payload Claude** : bouton qui copie dans le presse-papiers le contexte du profil, prêt à coller dans une conversation, avec un retour « ✓ Copié » temporaire.
- **Export JSON** : bouton qui télécharge le profil, les commitments et l'historique au format JSON daté.
- **Préférences UI · Aide clavier flottante** : zone en bas du panel avec une case à cocher pour réafficher le bouton "?" flottant en bas à droite. Le bouton se masque tout seul après 7 jours d'usage pour réduire la friction visuelle ; la touche "?" du clavier continue toujours d'ouvrir l'aide. La préférence est stockée localement (par machine).

## Front — structure UI
Fichier : [cockpit/panel-profile.jsx](cockpit/panel-profile.jsx), 683 lignes. CSS dédié : [cockpit/styles-profile.css](cockpit/styles-profile.css), scope `pf2-*`. Données de repli : [cockpit/data-profile.js](cockpit/data-profile.js) (shell vide + listes `PROFILE_MISSION_EXCLUDED`, `PROFILE_HIDDEN_KEYS`, libellés).

Structure DOM :
- `.pf2-wrap[data-screen-label="Profil"]`
  - `.pf2-head` : eyebrow (`user_profile · N champs · complétude X%`) + name + role + stats (dernière maj, commits) + `.pf2-head-energy` (score bar)
  - `.pf2-toolbar` : recherche des commitments + 3 CTAs
  - `.pf2-score-hint` (conditionnel si champs manquants)
  - `.pf2-last-uq` « Identité déclarée » (conditionnel si `identity` renseigné ; la classe garde son nom historique)
  - 4 `<section class="pf2-zone">` numérotées 01-04 :
    - Zone 01 : `.pf2-toggle` (2 boutons « Général » / « Mission ») + `.pf2-terminal` avec `.pf2-term-line` cliquables + `.pf2-term-foot`
    - Zone 02 : `<CommitmentTable>` → `.pf2-cm-head` + `.pf2-cm` avec `<CommitmentRow>`
    - Zone 03 : `.pf2-z4` grid 2 cols, drawer `.pf2-drawer` avec `.pf2-field-edit` + `<NewFieldForm>` / `.pf2-history` avec `.pf2-hist-item` expandables
    - Zone 04 : `label.prof-toggle` (case aide clavier flottante)

Retirées le 2026-11-24 (ADR-57) : les zones Faits appris (`.pf2-facts`), Entités (`.pf2-ent-*`), Triangulation (`.pf2-tri*`) et Questions inconfortables (`.pf2-uq-*`, `<UqBlock>`, `<UqItem>`), ainsi que `PROFILE_FACT_TYPE_LABELS`. Les zones restantes ont été renumérotées de 01 à 04.

Route id = `"profile"`. **Panel Tier 2**.

## Front — fonctions JS
| Fonction | Rôle | Fichier/ligne |
|----------|------|---------------|
| `PanelProfile({ data, onNavigate })` | Composant racine : state pour search / drawer / editing / saving / listes locales (profil, commitments) | [panel-profile.jsx:109](cockpit/panel-profile.jsx:109) |
| `pfUpsertField(key, value)` | POST `/rest/v1/user_profile?on_conflict=key` avec `Prefer: resolution=merge-duplicates` | [panel-profile.jsx:71](cockpit/panel-profile.jsx:71) |
| `pfUpsertCommitment(payload, id)` | POST (new) ou PATCH (existing) `/rest/v1/commitments` | [panel-profile.jsx:83](cockpit/panel-profile.jsx:83) |
| `pfBuildClaudePayload(rows, missionMode)` | Concat `key: value\n` filtré hidden + optionnel mission_excluded | [panel-profile.jsx:102](cockpit/panel-profile.jsx:102) |
| `pfEstTokens(v)` / `pfRelTime` / `pfDaysSince` / `pfFreshness` / `pfDaysUntil` | Helpers format | [panel-profile.jsx:28-69](cockpit/panel-profile.jsx:28) |
| `sortedCommits` useMemo | Calc `movement_days` + `days_to_deadline` + tri stale/deadline + filtre recherche | [panel-profile.jsx](cockpit/panel-profile.jsx) |
| `startEditField(key, initialValue)` | Ouvre le drawer, seed l'editing, scroll + focus le textarea | [panel-profile.jsx](cockpit/panel-profile.jsx) |
| `handleSaveField(key)` | `pfUpsertField` + mute localRows + mute `window.PROFILE_DATA._values` + `track("profile_field_saved")` + toast si échec | [panel-profile.jsx](cockpit/panel-profile.jsx) |
| `handleAddField(key, value)` | Crée un nouveau champ via upsert | [panel-profile.jsx](cockpit/panel-profile.jsx) |
| `handleSaveCommit` / `handleDeleteCommit` | Handlers wrappers autour de `pfUpsertCommitment` (archivage = PATCH `archived_at`) | [panel-profile.jsx](cockpit/panel-profile.jsx) |
| `handleExportJSON` | Blob download de `user_profile`, `commitments` et `history` + track | [panel-profile.jsx](cockpit/panel-profile.jsx) |
| `handleCopyPayload` | Payload Claude → clipboard + track + flash "✓ Copié" | [panel-profile.jsx](cockpit/panel-profile.jsx) |
| `CommitmentTable({ commits, onSave, onDelete })` | Table + bouton Ajouter + gestion `creating` | [panel-profile.jsx:538](cockpit/panel-profile.jsx:538) |
| `CommitmentRow({ commit, isNew, onSave, onDelete, onCancel })` | Ligne read + form édition inline | [panel-profile.jsx:576](cockpit/panel-profile.jsx:576) |
| `NewFieldForm({ onSave, existingKeys })` | Ajoute un champ custom au drawer avec validation | [panel-profile.jsx:644](cockpit/panel-profile.jsx:644) |
| `transformProfile(rows)` | DB rows → `{key: value}` map pour `PROFILE_DATA._values` | [data-loader.js](cockpit/lib/data-loader.js) |
| `loadPanel("profile")` case | `Promise.all` de 3 lectures (`user_profile` repris du Tier 1 s'il est là, `user_profile_history`, `commitments`) + assign dans `PROFILE_DATA._values/_raw/_history/_commitments/_lastUpdated`. Ne lit plus `profile_facts`, `entities` ni `uncomfortable_questions` | [data-loader.js](cockpit/lib/data-loader.js) |
| `hydrateGlobalsFromTier1` | Pré-remplit `PROFILE_DATA._values` + `_raw` depuis les Tier 1 profileRows | [data-loader.js](cockpit/lib/data-loader.js) |

Retirés le 2026-11-24 : `pfSupersedeFact`, `pfAnswerUQ`, `pfNormalize`, les mémos `factsByType` / `triangulation`, `handleMarkFactFalse`, `handleAnswerUQ`, `UqBlock`, `UqItem`.

## Back — sources de données

| Table | Colonnes lues / écrites | Volumétrie |
|-------|--------------------------|------------|
| `user_profile` | **Read** : `key, value, updated_at`. **Write (front upsert)** : POST `{key, value, updated_at}` avec `on_conflict=key`. | ~15 lignes de profil, plus des clés de réglage masquées (`PROFILE_HIDDEN_KEYS` : `atlas_url`, `tmdb_api_key`, et `jarvis_tunnel_url`, `lastfm_api_key`, `lastfm_username`, sans lecteur depuis ADR-57 et ADR-60 mais encore en base). PK `key`. RLS : `auth_select`, `auth_insert`, `auth_update`. Trigger `trg_user_profile_history` logue chaque INSERT/UPDATE (sauf si value inchangée). |
| `commitments` | **Read** : `id, label, deadline, next_action, last_movement, last_movement_at, status, notes, archived_at, updated_at` (filtré `archived_at IS NULL`, order by `last_movement_at` asc). **Write (front)** : POST (nouveau) / PATCH (update + champ `notes` éditable) / PATCH `archived_at=now()` (archive). Pas de hard delete. | **4 commitments actifs** (2026-04-24). RLS : `auth_select/insert/update/delete` (la policy DELETE reste installée par cohérence DB mais inutilisée). DDL versionné dans [sql/012_profile_extras.sql](sql/012_profile_extras.sql). |
| `user_profile_history` | **Read** : `id, field_key, value_before, value_after, changed_at, source, trigger_type` (order by changed_at desc, limit 60). **Write** : aucun côté front. | **19 entrées** (2026-04-24), 42 au 2026-11-24, toutes `source = self`. RLS : `auth_select` seule. Writer : **trigger DB** `trg_user_profile_history` via fonction SECURITY DEFINER `log_user_profile_change()`. |

Tables qui ne sont plus lues depuis le 2026-11-24 (ADR-57) : `profile_facts` (87 faits au 2026-04-24, écrits par le nightly learner), `entities` (35 entités, idem), `uncomfortable_questions` (1 question saisie à la main). Elles restent en base, marquées orphelines dans `docs/architecture/dependencies.yaml`.

## Back — pipelines qui alimentent
- **DB trigger** : `trg_user_profile_history` sur `user_profile` → `user_profile_history`. Automatique, pas de code applicatif.
- **Front** : unique writer de `user_profile` pour les champs de profil (upsert) et de `commitments` (CRUD).
- **Routine Jobs Radar** (distante) : lit `user_profile` et `skill_radar` pour le match des compétences ; n'y écrit que sa clé `job_pref_observed`.
- **Pipeline `veille_picks`** ([pipelines/veille_picks.py](pipelines/veille_picks.py), quotidien 06:30 UTC) : lit 7 champs de profil (`PROFILE_KEYS_FOR_PROMPT`) pour le prompt Gemini de la sélection du jour ; quand assez de votes se sont accumulés, réécrit les clés `veille_pref_rules` et `veille_pref_updated_at` (non masquées dans le panel).
- **Daily pipeline** (`main.py`) : aucune interaction.
- **Retirés le 2026-11-24** : le nightly learner de l'assistant local (writer de `profile_facts` / `entities`, ADR-57) et `weekly_analysis.py::get_user_context()` (lecteur de `user_profile`, ADR-58).

## Appels externes
- **Supabase REST (lecture)** : 3 requêtes parallèles en Tier 2 :
  - `GET /rest/v1/user_profile?order=key` (sauté si les lignes Tier 1 sont déjà là)
  - `GET /rest/v1/user_profile_history?order=changed_at.desc&limit=60`
  - `GET /rest/v1/commitments?archived_at=is.null&order=last_movement_at.asc`
- **Supabase REST (écriture)** :
  - `POST /rest/v1/user_profile?on_conflict=key` (upsert merge-duplicates).
  - `POST/PATCH /rest/v1/commitments` + PATCH `archived_at` pour archivage.
- **`navigator.clipboard.writeText`** : copie payload Claude.
- **Blob download** : export JSON via `URL.createObjectURL`.
- **Telemetry** : 3 events côté profil :
  - `profile_field_saved` `{key}`
  - `profile_exported` `{fields}`
  - `profile_payload_copied` `{mission}`

## Dépendances
- **Onglets in** : sidebar "Mon profil". Aucun cross-nav entrant explicite.
- **Onglets out** : aucune navigation vers d'autres panels — le bouton "Éditer mon profil" scroll vers le drawer local.
- **Pipelines obligatoires** : aucun. DB trigger `trg_user_profile_history` pour peupler l'historique (installé une seule fois).
- **Tier 1 dépendances** : `raw.profileRows` pré-hydraté, sinon `loadPanel` refait le `GET user_profile`.
- **Variables d'env / secrets** : front seulement (JWT Google OAuth + publishable key).

## États & edge cases
- **Loading** : `<PanelLoader>` Tier 2 pendant les 3 fetchs. En pratique rapide (tables petites).
- **`user_profile` vide** : zone 01 affiche « Aucun champ user_profile. Remplis le drawer en zone 03. », qui pointe vers la solution.
- **Recherche ne matche rien** : la table des commitments se vide (la recherche ne porte que sur eux).
- **Aucun commitment** : message "Aucun commitment. [+ Ajouter]" centré avec CTA d'amorce.
- **Aucun historique** : "Aucun changement enregistré." — ne devrait jamais arriver si le trigger est installé.
- **Conflit de clé au `NewFieldForm`** : validation côté client ("Clé existe déjà") + normalisation `trim().toLowerCase().replace(/\s+/g, "_")`.
- **Upsert conflict sur update_at trigger** : `updated_at` est envoyé par le front mais le trigger DB ne le touche pas (la colonne pourrait être gérée par un trigger touch séparé, absent ici — la valeur arrive telle quelle depuis le front).
- **`pfDeleteCommitment` jamais appelé** : hard delete disponible en policy DB + fonction JS, mais UI utilise toujours archive (PATCH `archived_at`).
- **Clipboard permission denied** : toast « Impossible de copier : … ».
- **Export JSON ≥100 Mo hypothétique** : blob en mémoire, pas de stream. En pratique le payload reste <1 Mo.
- **Erreur réseau Tier 2** : `PanelError` avec bouton Réessayer.

## Limitations connues / TODO
- [x] ~~UQ auto-générées jamais implémentées~~ → **sans objet (2026-11-24)** : la zone Questions inconfortables est retirée avec l'assistant local (ADR-57).
- [x] ~~Pas de migration SQL pour 3 tables~~ — **fixé** : [sql/012_profile_extras.sql](sql/012_profile_extras.sql) versionne `commitments` + `uncomfortable_questions` + `user_profile_history` + fonction `log_user_profile_change()` + trigger `trg_user_profile_history`. Idempotent.
- [x] ~~`alert()` sans télémétrie~~ — **fixé** : `track("error_shown", { context: "profile:<handler>", message })` systématique dans 6 handlers (`save_field`, `add_field`, `supersede_fact`, `save_commit`, `archive_commit`, `answer_uq`, `copy_payload`).
- [x] ~~Recherche asymétrique~~ — **fixé** : nouveau helper `pfStripAccents(s)` + `matchesSearch` passe les 2 côtés dans le même filtre. "prefere" matche "préfère" (vérifié preview).
- [x] ~~`pfDeleteCommitment` dead code~~ — **fixé** : fonction supprimée. La policy DB `auth_delete` reste (cohérence avec l'état prod, documentée dans 012).
- [x] ~~Champ `notes` jamais éditable~~ — **fixé** : textarea ajoutée dans `CommitmentRow` mode edit, rendu read-only `.pf2-cm-notes` en mode lecture si non-vide.
- [ ] **History limite 60 mais affichage 20** : le fetch récupère 60 entrées, le panel n'en affiche que 20. Pas de pagination "Voir plus". Les 40 autres sont chargées pour rien. Intentionnel si on veut afficher plus au clic future.
- [ ] **`updated_at` envoyé par front** : `pfUpsertField` passe `updated_at: new Date().toISOString()` en même temps que `value`. Pas de trigger DB qui pourrait override. Si le front a un décalage horloge, timestamp faux. Fixable via trigger touch BEFORE UPDATE.
- [ ] **Score complétude hardcodé** : 10 clés dans `PF_SCORE_FIELDS`. Si l'utilisateur ajoute `hobbies` ou `constraints_health` via `NewFieldForm`, ça ne compte pas. Pas de config-driven.
- [ ] **Payload Claude sans section** : juste `key: value\n`, sans en-têtes ni regroupement.
- [x] ~~**Libellés hérités de l'analyse hebdo**~~ → **fixé (2026-11-24)** : la bascule s'appelle « Général » / « Mission » au lieu de `general_context` / `mission · weekly_reflection`, les deux modes de `get_user_context()` de l'analyse hebdo retirée (ADR-58). Le titre « Ce que Claude voit de toi » reste : le payload copié sert à une conversation Claude.
- [ ] **Commitments sans sync temps réel** : contrairement à Jobs Radar, pas de Supabase channel. Une modification faite ailleurs n'apparaît qu'au reload.

## Dernière MAJ
2026-11-24 : bascule de la zone 01 renommée « Général » / « Mission » ; style de la source d'historique `nightly_learner` retiré (aucune ligne ne l'a jamais portée : l'historique n'a que `source = self`) ; `veille_picks` ajouté aux lecteurs du contexte personnel et aux pipelines qui écrivent dans `user_profile`.
2026-11-24 : **retrait de l'assistant local et de l'analyse hebdo (ADR-57, ADR-58).** Les zones Faits appris, Entités, Triangulation et Questions inconfortables, nourries par le nightly learner, sont retirées avec leurs handlers, compteurs, clés d'export et le bloc de question ouverte en tête ; les zones restantes sont renumérotées 01 Contexte, 02 Commitments, 03 Éditeur + historique, 04 Préférences UI. La recherche ne porte plus que sur les commitments, l'export JSON ne contient plus que profil, commitments et historique. `loadPanel("profile")` passe de 6 à 3 lectures. La zone 01 décrit désormais le payload copié par le bouton, plus un contexte injecté par `get_user_context()`. Les clés `jarvis_tunnel_url`, `lastfm_api_key` et `lastfm_username` restent masquées : sans lecteur, mais toujours en base.
2026-04-30 — ajout préférence "Afficher l'aide clavier flottante" (Zone 08). Le FAB "?" se masque automatiquement après 7 jours d'usage ; toggle dans le panel pour le réafficher.
2026-04-24 — réécriture Parcours utilisateur en vocabulaire produit.
2026-04-24 — réécriture Fonctionnalités en vocabulaire produit.
2026-04-24 — rétro-doc + 7 correctifs appliqués (migration 012 versionnée, télémétrie `error_shown` partout, `profile_fact_superseded` tracé, recherche accent-insensitive, `notes` éditable dans commitments, copy UQ corrigée, dead code `pfDeleteCommitment` supprimé) — commit `c456ac9` (base).
