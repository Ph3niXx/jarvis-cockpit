# Veille outils

> Pistes de veille Claude, catalogue des outils qui se branchent à Claude (ou inversement) et panorama du marché IA rangé par usage et par prix : un seul écran, trois vues, chacune datée par son dernier relevé.

## Scope
pro

## Finalité fonctionnelle
Tenir l'utilisateur à jour sur Claude, son écosystème et le marché IA plus large, en trois logiques complémentaires :
1. **Veille Claude** : des pistes d'application (nouveautés de Claude Code et Cowork, skills, MCP, retours d'expérience) classées en 4 rubriques, chacune avec sa recette, pour décider vite ce qu'on applique.
2. **Catalogue écosystème** : un annuaire des outils qui se branchent à Claude (serveurs MCP, skills, plugins Cowork) ou auxquels Claude se branche (SDK, IDE, frameworks), avec la commande d'installation.
3. **Panorama** : le marché IA au-delà de Claude, rangé par cas d'usage et par modèle économique : « qu'est-ce que ça coûte » et « est-ce que ça me concerne directement ».

**État des sources (relevé le 2026-11-21, confirmé le 2026-11-24)** : les deux tâches planifiées qui écrivaient `claude_veille` (dernier relevé le 2026-09-28) et `claude_ecosystem` (2026-09-30) n'existent plus, et `ai_landscape` n'a jamais été rafraîchie après son seed du 2026-08-31. L'écran ne présume donc d'aucune cadence : chaque vue affiche la date de son dernier relevé, lue dans les données, et dit quand ce relevé est ancien. Relancer une source est une décision du propriétaire (voir Limitations).

## Parcours utilisateur
1. Ouvre "Veille outils" depuis la sidebar : l'en-tête nomme la vue, la date de son dernier relevé, et un encadré prévient quand ce relevé est ancien (« il y a 57 jours : lis ce stock comme une archive datée »).
2. Bascule entre **Veille Claude**, **Catalogue écosystème** et **Panorama** via les trois boutons sous le titre ; le choix est mémorisé (le catalogue par défaut).
3. **Sur Veille Claude** : lit la synthèse du dernier relevé, filtre par priorité, parcourt les 4 rubriques ; chaque carte porte la date de son relevé, les plus récentes d'abord. Passe une piste « en cours », « appliquée » ou « écartée », écrit une note enregistrée en quittant le champ.
4. **Sur Catalogue écosystème** : cherche un outil par son nom, son éditeur, sa description ou ses tags ; filtre par type et par tags ; un compteur dit combien de fiches sont affichées sur combien. Les fiches s'affichent par tranches de 40, « Afficher 40 de plus » prolonge chaque colonne.
5. Pour chaque intégration : description, volets « Applicabilité projet » et « Comment l'installer / tester », tags ; épingle ses favoris, pose sa priorité, écarte ou réactive, écrit une note.
6. Ajoute une intégration à la main ("+ Ajouter une intégration") : nom, direction, type, éditeur, source, description, tags. L'identifiant est déduit du nom ; s'il existe déjà, la fenêtre le dit clairement.
7. **Sur Panorama** : outils groupés par cas d'usage (son terrain d'abord, le reste ensuite), chaque famille avec sa phrase de cadrage ; filtre par prix, terrain, cas d'usage et recherche.
8. Chaque geste (statut, épingle, priorité, note) se voit aussitôt à l'écran et tient quand on revient sur l'onglet ; un échec s'affiche sur la carte, et une note non enregistrée reste dans son champ.

## Fonctionnalités
- **Trois vues** : Veille Claude, Catalogue écosystème, Panorama, avec un compteur chacune et le choix mémorisé.
- **Fraîcheur lue dans les données** : chaque vue affiche la date et l'âge de son dernier relevé ; au-delà de deux semaines pour la veille et de six semaines pour le catalogue et le panorama, un encadré le signale. Plus aucune phrase ne décrit une tâche planifiée disparue.
- **Cartes de veille datées** : chaque piste porte la date de son relevé ; les plus récentes passent en premier, puis par priorité et effort.
- **Synthèse du dernier relevé** : encadré en tête de la vue Veille, daté.
- **4 rubriques de veille** : Applicables Jarvis, Claude usage général, Outils complémentaires, Autres nouvelles, chacune avec sa recette d'application repliable.
- **Statut et notes** : quatre états et une note libre par piste ; plusieurs gestes rapides sur une même carte partent l'un après l'autre, aucun n'est perdu.
- **Catalogue complet et cherchable** : toutes les fiches sont chargées (643 au 2026-11-24, contre 500 auparavant), une recherche porte sur le nom, l'éditeur, la description et les tags, et un compteur dit « affichées / correspondantes / au catalogue ».
- **Affichage par tranches** : 40 cartes par colonne, puis « Afficher 40 de plus », pour rester fluide sur téléphone.
- **Carte intégration** : nom cliquable vers la source, direction et type, éditeur, description, volets repliables (applicabilité, installation), tags, épingle, priorité personnelle, écarter / réactiver, note.
- **Ajout manuel** : formulaire complet ; l'identifiant est déduit du nom, un doublon est signalé en clair, un nom sans lettre latine demande un identifiant.
- **Panorama par cas d'usage** : dix-sept familles, le terrain direct d'abord ; prix lisible d'un coup d'œil (pastille pleine, à moitié pleine ou creuse, doublée du détail en clair) ; étiquette « ton terrain » / « au-delà » ; ligne « chez toi » quand elle a quelque chose de spécifique à dire.
- **Écritures fiables** : chaque geste se voit aussitôt, tient au retour sur l'onglet, et un échec est affiché sur la carte au lieu de passer en silence.
- **Table illisible signalée** : si une des trois sources ne répond pas, sa vue le dit (« n'a pas pu être chargé ») au lieu d'afficher une liste vide ; les deux autres restent utilisables.

## Front — structure UI
Panel [cockpit/panel-veille-outils.jsx](cockpit/panel-veille-outils.jsx), exposé sur `window.PanelVeilleOutils`. Styles [cockpit/styles-veille-outils.css](cockpit/styles-veille-outils.css) (préfixe `.vo-*`).

- `<PanelVeilleOutils>` : lit `window.VEILLE_OUTILS_DATA` (`items`, `summary`, `last_run`, `ecosystem`, `eco_last_seen`, `panorama`, `pano_last_seen`, `failed`). Les trois listes sont tenues dans l'état React (`items`, `eco`, `pano`) : une écriture remplace la ligne par une copie (plus de mutation en place sous un `useMemo`). Vue dans `localStorage["vo.tab"]` (`veille` | `catalogue` | `panorama`, valeur inconnue → `catalogue`).
- En-tête : eyebrow par vue, titre, sous-titre, `<VOFreshLine>` (`.vo-fresh`, `.is-stale` au-delà du seuil), boutons de vue `.vo-tabs` (`aria-pressed`), 4 chiffres `.vo-herometa`.
- **Veille Claude** : `<VOSummaryHero>` (synthèse du relevé le plus récent), filtres priorité + « Masquer appliquées et écartées », `<VOSection>` par rubrique, `<VOItemCard>` (badges, `.vo-card-date` « relevé du … », titre lié si http(s), résumé, applicabilité, recette repliable, tendance, menu de statut, note, `.vo-card-err`).
- **Catalogue** : `<CatalogueView>` (filtres type, recherche `.vo-eco-search`, masquer écartés, bouton d'ajout, tags, compteur `.vo-eco-count`), bande « Dans les deux sens » puis colonnes entrants / sortants, `<VOEcoSlice>` (tranches de 40, bouton `.vo-more`), `<VOEcoCard>`.
- **Panorama** : `<PanoramaView>` (prix, terrain, cas d'usage, recherche, masquer), sections par `use_case`, `<VOPanoCard>`, `<VOPricingDot>`.
- `<AddIntegrationModal>` : `role="dialog"`, Échap ferme, identifiant calculé et contrôlé, URL source gardée seulement si http(s).
- Une carte en cours d'envoi s'atténue (`.is-busy`) mais reste cliquable : les gestes suivants passent en file.
- Persistance : `vo.tab`, `vo.priFilter`, `vo.hideDone`, `vo.eco.typeFilter`, `vo.eco.hideDismissed`, `vo.pano.price`, `vo.pano.zone`, `vo.pano.useCase`, `vo.pano.hideDismissed` (accès protégés). Les recherches ne sont pas persistées.

## Front — fonctions JS
| Fonction | Rôle | Fichier |
|----------|------|---------|
| `PanelVeilleOutils` | Racine : vue, filtres, listes en état, file d'écritures par carte, erreurs par carte | `cockpit/panel-veille-outils.jsx` |
| `enqueue(id, fn)` | File par carte : un geste part après le précédent, aucun n'est jeté | `cockpit/panel-veille-outils.jsx` |
| `writeRow({ table, cacheKey, listKey, setList, id, patch, onSuccess })` | `freshHeaders()`, `PATCH`, copie immuable de la liste, mise à jour de `VEILLE_OUTILS_DATA`, `invalidateCache(cacheKey)`, erreur par carte en cas d'échec ; rend `true` / `false` | `cockpit/panel-veille-outils.jsx` |
| `patchItem` / `patchEcoItem` / `patchPanoItem` | Écritures sur `claude_veille` / `claude_ecosystem` / `ai_landscape` + télémétrie après succès | `cockpit/panel-veille-outils.jsx` |
| `addEcoManual(payload)` | `freshHeaders()`, `POST claude_ecosystem`, ajout en tête de liste, invalidation du cache ; 409 → « identifiant déjà pris », 401/403 → session | `cockpit/panel-veille-outils.jsx` |
| `useVONotes(item, field, onPatch)` | Note enregistrée en quittant le champ ; reste « à enregistrer » tant que l'écriture n'a pas réussi | `cockpit/panel-veille-outils.jsx` |
| `voFreshness(iso, max)` / `VOFreshLine` | Âge du relevé via `cockpitDataLoader.veilleFreshness` | `cockpit/panel-veille-outils.jsx` |
| `voSafeHtml(md)` | `marked` + `DOMPurify` ; sans DOMPurify, texte échappé (échec fermé) | `cockpit/panel-veille-outils.jsx` |
| `voSlugify(s)` / `voSafeHref(url)` / `voStoreGet` / `voStoreSet` | Identifiant, liens http(s) seulement, `localStorage` protégé | `cockpit/panel-veille-outils.jsx` |
| `T2.veille_outils()`, `T2.claude_ecosystem()`, `T2.ai_landscape()` | `qAll` (pages de 1000) triés avec `id.asc` en départage ; plus de `limit=500` | `cockpit/lib/data-loader.js` |
| `buildVeilleOutils(rows, ecoRows, panoRows)` | Sépare la synthèse (celle du relevé le plus récent), date chaque piste (`run_date`, sinon `created_at`), calcule `last_run`, `eco_last_seen`, `pano_last_seen` | `cockpit/lib/data-loader.js` |
| `veilleFreshness(iso, maxAgeDays, now)` | `{ date_label, age_days, age_label, stale }` | `cockpit/lib/data-loader.js` |
| `loadPanel("veille-outils")` case | Lecture parallèle des trois tables ; chacune en échec → liste vide marquée dans `failed` et clé de cache retirée ; les trois en échec → erreur du panel | `cockpit/lib/data-loader.js` |

## Back — sources de données

### Table `claude_veille` (veille, 15 colonnes)
RLS authenticated SELECT + UPDATE, INSERT/DELETE service_role.

- Identification : `id` (uuid), `run_date`, `created_at`
- Catégorie : `category` (CHECK : `jarvis_applicable`, `claude_general`, `complementary_tools`, `other_news`, `_summary`)
- Contenu : `title` (NOT NULL), `source_url`, `source_name`, `summary`, `applicability`, `how_to_apply`, `trend_context`
- Tri : `priority` (high/medium/low), `effort` (XS/S/M/L)
- Workflow user : `status` (default `new`, CHECK 4 valeurs), `notes`

Volumétrie (2026-11-21) : 100 lignes dont 10 synthèses ; 10 relevés du 2026-04-25 au 2026-09-28 ; 86 pistes jamais triées. Migration : `sql/011_claude_veille.sql`.

### Table `claude_ecosystem` (catalogue, 17 colonnes)
RLS authenticated SELECT + INSERT + UPDATE. Trigger `updated_at`.

- Identification : `id`, `slug` (UNIQUE), `name`, `created_at`, `updated_at`, `added_date`, `last_seen`
- Classification : `direction` (`inbound`/`outbound`/`both`), `type` (9 valeurs), `vendor`
- Contenu : `source_url`, `description` (NOT NULL), `applicability`, `install_hint`, `tags TEXT[]`
- Workflow user : `status` (`active`/`dismissed`/`archived`), `user_priority`, `is_pinned`, `user_notes`

Volumétrie (2026-11-21) : 643 lignes, toutes actives, dernier relevé (`last_seen`) le 2026-09-30, aucune épinglée ni annotée. Migration : `sql/012_claude_ecosystem.sql`.

### Table `ai_landscape` (panorama, 20 colonnes)
RLS authenticated SELECT + INSERT + UPDATE. Trigger `updated_at`. Séparée de `claude_ecosystem` (ADR-51).

- Identification : `id`, `slug` (UNIQUE), `name`, `created_at`, `updated_at`, `added_date`, `last_seen`
- Classification : `use_case` (17 valeurs), `relevance` (`core`/`context`), `vendor`
- Modèle économique : `pricing_tier` (`free`/`freemium`/`paid`), `pricing_note`
- Contenu : `source_url`, `description`, `applicability` (« chez toi »), `meta_note`, `tags`
- Workflow user : `status`, `user_priority`, `is_pinned`, `user_notes`

Volumétrie : 99 lignes du seed `sql/034_ai_landscape.sql` (2026-08-31), aucune avec `source_url`, `vendor` ni `tags`.

## Back — pipelines qui alimentent
- **Aucun en service** (2026-11-24). Les deux tâches planifiées Cowork qui écrivaient `claude_veille` (veille hebdomadaire) et `claude_ecosystem` (catalogue, prompt `docs/cowork-routines/catalogue-ecosystem.md`, passe 2 censée rafraîchir `ai_landscape`) ne sont plus sur le compte ; aucune ligne `pipeline_health` ne couvre ce panel. Les dates affichées viennent donc des données, jamais d'une cadence supposée.

## Appels externes
- Supabase REST : `GET` paginé des trois tables, `PATCH` (statut, note, épingle, priorité), `POST claude_ecosystem` (ajout manuel), tous précédés de `window.sb.freshHeaders()`.
- Liens externes : http(s) seulement, `target="_blank"` `rel="noopener noreferrer"`.

## Dépendances
- Onglets : aucun lien transverse direct.
- Pipelines : aucun en service (voir ci-dessus).
- Télémétrie : `veille_outils_status_changed`, `veille_outils_notes_saved`, `ecosystem_*`, `panorama_*`, `ecosystem_added_manual`, émis après écriture réussie (`docs/telemetry.md`).

## États & edge cases
- **Loading Tier 2** : `PanelLoader` jusqu'à la fin de la lecture.
- **Une table illisible** : sa vue affiche « n'a pas pu être chargé » ; les autres restent utilisables ; la lecture est retentée à la prochaine visite (promesse rejetée retirée du cache). **Les trois illisibles** : erreur du panel avec Réessayer.
- **Relevé ancien** : encadré daté sous le titre de la vue.
- **Aucune date** : « Aucune date de relevé dans les données … ».
- **Filtres sans résultat** : message pour élargir les filtres ; veille vide : « Aucune piste de veille en base ».
- **Échec d'écriture** (jeton, réseau, droits) : message sur la carte, l'état affiché ne change pas, la note reste à enregistrer ; hors connexion : « rien n'a été enregistré ».
- **Gestes rapides sur une même carte** : envoyés dans l'ordre, l'un après l'autre.
- **Doublon d'identifiant à l'ajout** : « L'identifiant « x » existe déjà : choisis-en un autre. »
- **Contenu Markdown tiers** : assaini par DOMPurify ; sans DOMPurify, affiché en texte.

## Limitations connues / TODO
- [ ] **Aucune source ne réalimente ces tables** : relancer la veille (par exemple un workflow GitHub Actions + Gemini sur les articles de l'onglet Claude), ou acter l'arrêt, est une décision du propriétaire ; à déclarer ensuite dans `docs/architecture/pipelines.yaml` pour que l'onglet Santé la surveille.
- [ ] **Panorama sans liens** : aucune fiche n'a de `source_url` ; 17 recoupent le catalogue par nom ou identifiant (jointure possible au chargement, ou complétion en base avec l'accord du propriétaire).
- [ ] **Catalogue gonflé** : 185 fiches non revues depuis plus de 90 jours, 136 de type `other`, tags en doublon (`skill` / `skills`, `plugin` / `plugins`) : nettoyage en base soumis au propriétaire.
- [ ] **Compteurs du panorama** : les chiffres de l'en-tête portent sur toutes les fiches actives, pas sur le filtre courant.
- [ ] Pas d'ajout manuel côté panorama.
- [ ] `relevance` (`core`/`context`) est un jugement daté, et les prix viennent de comparatifs tiers : ordres de grandeur.
- [x] ~~**`T2.claude_ecosystem()` limité à 500**~~ → **corrigé (2026-11-24)** : pagination, 643 fiches.
- [x] ~~**Écritures invisibles (mutation en place)**~~ → **corrigé (2026-11-24)**.
- [x] ~~**Statuts et notes qui reviennent en arrière au retour sur l'onglet**~~ → **corrigé (2026-11-24)** : cache invalidé après écriture.
- [x] ~~**Échec d'écriture silencieux, note perdue**~~ → **corrigé (2026-11-24)**.
- [x] ~~**Message de doublon jamais affiché**~~ → **corrigé (2026-11-24)** : code 409 reconnu.
- [x] ~~**Textes en dur sur des routines disparues**~~ → **retirés (2026-11-24)** : fraîcheur lue dans les données.
- [x] ~~**Cartes de veille sans date**~~ → **corrigé (2026-11-24)**.

## Dernière MAJ
2026-11-24 : écritures visibles et fiables (listes en état React, copie au lieu de mutation, file par carte, erreur affichée, note gardée tant qu'elle n'est pas enregistrée, cache invalidé, `freshHeaders()` avant écriture) ; catalogue complet (pagination, 643 fiches au lieu de 500) avec recherche, compteur et affichage par tranches ; fraîcheur de chaque vue lue dans les données, encadré si le relevé est ancien, phrases en dur sur des routines disparues supprimées ; cartes de veille datées et triées par relevé ; « Veille hebdo » devient « Veille Claude » ; table illisible signalée ; doublon d'identifiant reconnu (409) ; rendu Markdown fermé sans DOMPurify ; vue par défaut : catalogue.
2026-11-24 : l'axe « ton terrain » ne compte plus l'assistant local, retiré (ADR-57) ; l'aide de la section « Applicables Jarvis » parle du cockpit (« Jarvis » reste son nom de marque).
2026-08-31 : ajout du 3e sous-onglet **Panorama** : table `ai_landscape` (migration 034, seed 99 entrées), rangement par cas d'usage et par modèle économique. ADR-51.
2026-04-25 : ajout du sous-onglet Catalogue écosystème, table `claude_ecosystem` (migration 012), modal d'ajout manuel.
