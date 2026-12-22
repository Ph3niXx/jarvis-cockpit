# Recherche

> Recherche complète : articles, fiches wiki et idées du Carnet en une seule saisie, avec l'historique local des recherches.

## Scope
mixte

## Finalité fonctionnelle
Point d'entrée "retrouve-moi ça" le plus complet du cockpit, ouvert depuis l'onglet Recherche (bouton) ou depuis un signal faible. Le modal fait une recherche **ilike** en parallèle sur 3 tables (`articles`, `wiki_concepts`, `business_ideas`) et affiche les résultats unifiés en liste navigable au clavier. Le panel stocke l'historique des recherches (récentes auto, sauvegardées manuellement) en localStorage. `Cmd/Ctrl+K` ouvre, sur **tous** les onglets y compris celui-ci, la palette de commandes d'`app.jsx` (onglets, articles, fiches wiki, création d'idée) : depuis le 2026-11-24, une seule modale répond à ce raccourci. Jusqu'au 2026-11-24, la recherche cherchait aussi dans `jarvis_conversations` et proposait « Demander à Jarvis » (et, avant cela, un « mode IA ») ; les deux sont retirés avec l'assistant local (ADR-57).

## Parcours utilisateur
1. **Entrée 1** (clic sidebar "Recherche") : vue pleine page avec un en-tête qui explique ce que couvre la recherche et un grand bouton « Chercher dans tout ton cockpit… ».
2. **Entrée 2** : clic sur un signal faible depuis le panel Signaux, la recherche s'ouvre déjà pré-remplie avec le terme du signal.
3. **Raccourci Cmd/Ctrl+K**, d'ici comme de n'importe quel onglet : la palette de commandes s'ouvre (une seule fenêtre), qui cherche déjà dans les onglets, les articles et le wiki ; la recherche complète, avec les idées et l'historique, reste celle du bouton.
4. Dans le modal, le champ de saisie est focalisé automatiquement, l'utilisateur tape sa requête.
5. En dessous de deux caractères, le modal affiche les cinq dernières recherches récentes + cinq recherches sauvegardées + quelques raccourcis clavier (desktop uniquement).
6. Dès deux caractères, la mention « Recherche… » s'affiche le temps de la réponse, puis les résultats remontent en parallèle depuis articles, fiches wiki et idées du Carnet. Chaque résultat est tagué par type (section article / WIKI / IDÉE) avec un extrait court. Une virgule, une parenthèse ou des guillemets dans la saisie ne cassent plus la recherche.
7. Navigation au clavier (↑ / ↓ pour parcourir, Entrée pour ouvrir) : un article s'ouvre dans un nouvel onglet, un résultat wiki ouvre directement la fiche du concept, une idée bascule sur le Carnet.
8. Clic sur "⭐ Sauvegarder" dans le header des résultats pour donner un nom à la requête en cours et la garder sous la main.
9. Échap ou clic sur l'arrière-plan ferme le modal et remet la recherche à zéro.

## Fonctionnalités
- **Recherche live multi-sources** : dès deux caractères, la recherche croise en parallèle articles, fiches wiki et idées du Carnet (titre, description et notes), avec un léger délai pour éviter les requêtes à chaque frappe.
- **Recherche en cours affichée** : pendant l'attente, le modal dit « Recherche… » au lieu d'annoncer zéro résultat.
- **Saisie sans piège** : virgules, parenthèses, guillemets ou signes pour cent dans la requête sont cherchés tels quels, sans faire échouer la recherche.
- **Navigation clavier** : flèches ↑ ↓ pour parcourir les résultats, Entrée pour ouvrir, Échap pour fermer.
- **Ouverture contextuelle** : un article s'ouvre dans un nouvel onglet (seulement s'il s'agit d'une vraie adresse web), un résultat wiki ouvre directement sa fiche, une idée bascule sur le Carnet.
- **Recherches récentes** : les cinq dernières requêtes abouties sont rappelées en tête quand la barre est vide, pour rejouer une recherche en un clic.
- **Recherches sauvegardées** : un bouton « ⭐ Sauvegarder » qui donne un nom à la requête en cours et la garde sous la main pour plus tard.
- **Pré-remplissage depuis Signaux** : un clic sur un signal faible ouvre la recherche déjà pré-remplie avec le terme.
- **Une seule fenêtre pour Cmd/Ctrl+K** : le raccourci ouvre la palette de commandes partout ; sur cet onglet, il n'ouvre plus deux fenêtres l'une sur l'autre.
- **Astuces clavier** : en bas du modal, rappel des raccourcis disponibles (↵ ouvrir, ↑↓ naviguer, Esc fermer) sur desktop.
- **Message vide** : quand aucun résultat ne sort, un texte explicite le dit (« Aucun résultat dans ton corpus. »).

## Front — structure UI
Fichier : [cockpit/panel-search.jsx](cockpit/panel-search.jsx), monté par `PanelContent` dans [app.jsx](cockpit/app.jsx).

Structure DOM :
- `.panel-page > .panel-hero` (eyebrow + h1 + sub + `.cmdk-trigger`)
- **Modal** (rendu conditionnel via `open`) :
  - `.cmdk-overlay` (overlay cliquable, ferme au clic)
  - `.cmdk-modal`
    - `.cmdk-input-row` : icon + input + `.cmdk-esc` (ou `.cmdk-close-touch` sur mobile)
    - `.cmdk-body`
      - `.cmdk-group` × N ("Recherches récentes", "Raccourcis", résultats live ; libellé du compteur en `role="status"`)
    - `.cmdk-footer` (desktop only, 3 items de hints)

Retirés le 2026-11-24 : la vitrine de démonstration visible en production (`.cmdk-demos` : « Ouvrir le Command-K », « Démo : rechercher "agents" », « Démo : 0 résultat », OS détecté ; `.cmdk-previews` : deux cartes « Aperçus des états ») et leurs styles ; le rappel `Ctrl K` du bouton d'ouverture. Retirés le 2026-11-24 (ADR-57) : le bouton `.cmdk-ai-toggle` « Demander à Jarvis », la démo et l'aperçu associés, les styles du mode IA (`.cmdk-ai-*`).

Pas d'id HTML stable. Route id = `"search"`. Panel Tier 1 (non listé dans `TIER2_PANELS`) mais ne fait pas de fetch au boot — il fetch **à la frappe**.

## Front — fonctions JS
| Fonction | Rôle | Fichier/ligne |
|----------|------|---------------|
| `PanelSearch({ data, onNavigate })` | Composant racine, state `open / query / selectedIdx / liveResults / searching` | [panel-search.jsx](cockpit/panel-search.jsx) |
| `OS_INFO` (IIFE) | Détecte os / modKey / modSymbol / isTouch au chargement | [panel-search.jsx](cockpit/panel-search.jsx) |
| `CmdKModal({ query, setQuery, filtered, searching, onSaveSearch, ... })` | Modal avec input focusé, navigation clavier, rendu résultats unifiés | [panel-search.jsx](cockpit/panel-search.jsx) |
| `openResult(r, onClose)` | Dispatch ouverture résultat : `window.open(url, "_blank", "noopener,noreferrer")` après `cockpitNav.safeExternalUrl` (http/https seulement), ou `window.__cockpitNavigate(r.navTo)` ; pour un concept wiki, pose `wiki-open-entry` (slug) avant de naviguer | [panel-search.jsx](cockpit/panel-search.jsx) |
| `Kbd({ children })` | Helper d'affichage d'une touche clavier | [panel-search.jsx](cockpit/panel-search.jsx) |
| `readRecentQueries()` | Lit `localStorage.search.recent` avec validation + limit 5 | [panel-search.jsx](cockpit/panel-search.jsx) |
| `pushRecentQuery(q, resultsCount)` | Dédupe + prepend + `slice(0, 10)` → localStorage | [panel-search.jsx](cockpit/panel-search.jsx) |
| `readSavedSearches()` | Lit `localStorage.search.saved` | [panel-search.jsx](cockpit/panel-search.jsx) |
| `saveCurrentSearch(q)` | `cockpitPrompt()` → dédup par nom + prepend + limit 20 → localStorage | [panel-search.jsx](cockpit/panel-search.jsx) |
| `stripSnippet(html)` | Texte d'un extrait HTML via `DOMParser` (document inerte) | [panel-search.jsx](cockpit/panel-search.jsx) |
| `relTimeSearch(iso)` | Formate une date ISO en "il y a Xh / hier / il y a N jours" | [panel-search.jsx](cockpit/panel-search.jsx) |
| Effet "live search 3-tables" (anonyme) | Filtres `or=(...)` construits par `window.sb.ilikeOr(colonnes, texte, 2)` (valeurs entre guillemets, `\` et `"` échappés, jokers `%` `_` neutralisés, `*` retiré), `select=` explicite, debounce 220 ms, 3× `window.sb.fetchJSON().catch(()=>[])` en parallèle + mapping unifié ; `searching` vrai de la frappe à la réponse | [panel-search.jsx](cockpit/panel-search.jsx) |
| Effet "expose navigator" (anonyme) | `window.__cockpitNavigate = onNavigate` pour `openResult` | [panel-search.jsx](cockpit/panel-search.jsx) |
| Effet "prefill signals" (anonyme) | Consomme `localStorage.veille-prefill-query` au mount | [panel-search.jsx](cockpit/panel-search.jsx) |
| `handleSaveSearch(q)` | Wrapper qui appelle `saveCurrentSearch` + émet une télémétrie | [panel-search.jsx](cockpit/panel-search.jsx) |
| `close()` (inline) | Ferme + reset state (query, selectedIdx, liveResults, searching) | [panel-search.jsx](cockpit/panel-search.jsx) |

Retirés le 2026-11-24 : l'effet « Cmd+K local » (il ouvrait ce modal en même temps que la palette d'`app.jsx`), l'effet « flag open-on-mount » (`window.__openSearchOnMount`, qu'aucun fichier ne posait), la constante vide `CORPUS`.

Event listeners globaux : `keydown` navigation ↑↓↵ et Échap (depuis `CmdKModal`, seulement tant que le modal est ouvert). Aucun raccourci d'ouverture : `Cmd/Ctrl+K` appartient à la palette d'`app.jsx`.

## Back — sources de données

| Table | Colonnes lues (`select`) | Filtre ilike sur | Limit |
|-------|--------------------------|------------------|-------|
| `articles` | `id, title, url, summary, source, section` | `title, summary, source` | 10 |
| `wiki_concepts` | `id, slug, name, category, summary_beginner, summary_intermediate` | `name, slug, summary_beginner, summary_intermediate` | 5 |
| `business_ideas` | `id, title, description, notes` | `title, description, notes` | 5 |

Les 3 requêtes partent en parallèle via `Promise.all`, chacune protégée par `.catch(() => [])` : une table inaccessible (RLS 401, etc.) n'empêche pas les autres de remonter. Jusqu'au 2026-11-24, le filtre des idées portait sur une colonne `teaser` qui n'existe pas dans `business_ideas` : PostgREST rejetait la requête, si bien qu'**aucune idée ne remontait jamais** ; il porte désormais sur `notes`. `jarvis_conversations` n'est plus interrogée depuis le 2026-11-24 (ADR-57) : la table reste en base, orpheline.

## Back — pipelines qui alimentent
- **Daily pipeline** ([main.py](main.py)) : nourrit `articles` via RSS → Gemini + `wiki_concepts` via détection de termes IA.
- **Front** : `business_ideas` est écrite depuis le Carnet d'idées et, depuis le 2026-11-24, par « Créer une idée » de la palette Ctrl+K.
- **Retirés le 2026-11-24** : l'analyse hebdo, qui enrichissait les descriptions `wiki_concepts` via Claude Haiku (ADR-58), et le serveur de l'assistant local, qui écrivait `jarvis_conversations` (ADR-57). Les fiches wiki déjà enrichies restent cherchables.

## Appels externes
- **Supabase REST** : 3× `GET /rest/v1/<table>?select=...&or=(...)` via `window.sb.fetchJSON(url)`, en parallèle. Le jeton est vérifié avant chaque appel et un refus 401 est rejoué une fois après renouvellement (`cockpit/lib/supabase.js`).
- **localStorage** : 4 clés utilisées : `search.recent` (auto), `search.saved` (manuel), `veille-prefill-query` (consommée), `wiki-open-entry` (posée à l'ouverture d'un concept, consommée par le Wiki). `jarvis-prefill-input` n'est plus écrite.
- **`window.open(url, "_blank", "noopener,noreferrer")`** : ouverture article externe pour les résultats `article` uniquement, adresse http ou https seulement.
- **`window.track(...)`** : télémétrie `usage_events` via le wrapper telemetry (events `search_performed` et `search_saved`).
- **`window.__cockpitNavigate(panelId)`** : router exposé par le panel pour navigation interne des résultats wiki/ideas.

## Dépendances
- **Onglets in** : `signals` (via `veille-prefill-query`), sidebar et palette de commandes (entrée de navigation). Le raccourci global Cmd+K d'`app.jsx` ouvre la palette, pas ce modal, sur tous les onglets.
- **Onglets out** : `wiki` (fiche ouverte directement), `ideas` selon le type de résultat cliqué.
- **Pipelines** : `daily_digest.yml` (articles + wiki) obligatoire.
- **Variables d'env / secrets** : aucune côté front (utilise `window.SUPABASE_URL` global défini dans `cockpit/lib/supabase.js`).

## États & edge cases
- **Loading** : pas de skeleton. L'input est focusé dès ouverture du modal ; dès deux caractères, le compteur affiche « Recherche… » jusqu'à la réponse.
- **Query < 2 caractères** : `liveResults = []`, pas de requête réseau, bloc "Recherches récentes / sauvegardées / raccourcis" ou astuce selon l'historique.
- **Zéro résultat global** : message `"Aucun résultat dans ton corpus."`, seulement une fois la réponse arrivée.
- **Caractères réservés dans la saisie** (`,` `(` `)` `"` `\` `%` `_` `*`) : échappés par `sb.ilikeOr`. Vérifié contre le PostgREST du projet le 2026-11-24 : 200 pour chaque valeur échappée, 400 `PGRST100` pour la même requête non échappée.
- **Une table 401/500 et pas les autres** : grâce au `.catch(() => [])` par fetch, les résultats des tables accessibles s'affichent quand même.
- **Erreur globale (ex : Supabase down)** : `catch` wrap autour du `Promise.all` → `setLiveResults([])` + `console.error`. Pas de feedback UI au-delà du message vide.
- **Sans client Supabase** (mode démo `file://`) : pas de requête, `searching` reste faux.
- **Race condition** : chaque ensemble de fetches a un `token = Math.random()` ; une réponse stale est ignorée.
- **Mobile / touch** : pas de footer, bouton `×` dans l'input row à la place de `esc`.
- **Save sans nom** : si l'utilisateur annule la saisie du nom ou entre un nom vide, `saveCurrentSearch` retourne `false`, rien n'est écrit.
- **Save dédup** : deux saves avec le même nom écrasent l'ancienne entrée (tri par prepend + filter).
- **`veille-prefill-query` consommé** : le `localStorage.removeItem` est fait avant le `setQuery` — OK en cas de re-mount.
- **Cmd/Ctrl+K sur l'onglet Recherche** : seule la palette de commandes s'ouvre (z-index 300) ; si le modal de recherche est déjà ouvert, la palette passe par-dessus.
- **Cross-panel navigation** : clic sur un résultat wiki/idea ferme le modal puis appelle `window.__cockpitNavigate(panelId)`. Si l'ID panel n'est pas déclaré dans la sidebar, le routeur ramène au Brief (le composant `Stub` « Ce panel reste à designer » est supprimé depuis le 2026-11-24).

## Limitations connues / TODO
- [x] ~~Cmd+K global n'ouvre pas ce modal~~ → **tranché le 2026-11-24** : Cmd/Ctrl+K ouvre la palette de commandes partout (onglets, articles, fiches wiki, création d'idée), y compris ici ; le modal complet s'ouvre par son bouton. Le hero ne promet plus « la recherche s'ouvre partout avec Ctrl+K ».
- [x] ~~Mode IA non fonctionnel~~ → **remplacé** par un bouton "Demander à Jarvis", lui-même **retiré le 2026-11-24** avec l'assistant local (ADR-57) : plus aucune réponse en langage naturel depuis la recherche.
- [x] ~~Recherches sauvegardées read-only~~ → **fixé** : bouton ⭐ Sauvegarder dans le header des résultats, saisie du nom, persisté dans `localStorage.search.saved` (dédup par nom, limit 20).
- [x] ~~Corpus ilike limité à articles~~ → **étendu** aux tables articles, wiki_concepts et business_ideas en `Promise.all` (jarvis_conversations, quatrième table jusqu'au 2026-11-24, retirée avec l'assistant).
- [x] ~~URL construite en string-concat avec `encodeURIComponent(q)`~~ → **fixé le 2026-11-24** : `sb.ilikeOr` met chaque valeur entre guillemets et l'échappe ; une virgule ou une parenthèse saisie faisait échouer la requête.
- [x] ~~Colonne `teaser` inexistante~~ → **fixé le 2026-11-24** : les idées sont cherchées dans `notes` ; elles ne remontaient jamais.
- [x] ~~Pas de feedback "recherche en cours"~~ → **fixé le 2026-11-24** : « Recherche… » à la place de « 0 résultat » pendant l'attente.
- [x] ~~Démos hardcodées dans le hero~~ → **retirées le 2026-11-24** (vitrine visible en production).
- [ ] **Pas de pagination** sur aucune des 3 tables. Fixé à 10 articles + 5/5 pour le reste. Un match massif sur wiki/ideas passe sous le seuil.
- [ ] **Recherche sensible aux accents** : `ilike` ignore la casse mais pas les accents (« medecine » ne trouve pas « médecine »). La palette, elle, cherche les onglets sans accents.
- [ ] **`window.__cockpitNavigate` fuit dans `window`** : exposé pour que `openResult` puisse naviguer sans prop-drilling, mais sale en soi. À nettoyer quand on aura un contexte React.
- [ ] **Pas d'icônes par type distinctes dans les résultats** : les 3 types utilisent `sparkles / book / lightbulb`, ce qui est OK. Les "scopes" affichent le type (WIKI / IDÉE / SECTION ARTICLE).

## Dernière MAJ
2026-11-24 : une seule modale pour Cmd/Ctrl+K (le raccourci local de l'onglet, qui ouvrait ce modal sous la palette, est retiré) ; vitrine de démonstration retirée (pastilles « Démo », aperçus des états) ; idées cherchées dans `notes` au lieu de la colonne inexistante `teaser` (aucune idée ne remontait) ; filtres échappés par `sb.ilikeOr` et colonnes `select` explicites ; « Recherche… » pendant l'attente ; un concept wiki s'ouvre directement sur sa fiche ; lien d'article limité à http/https, ouvert sans accès à l'onglet d'origine ; effet `__openSearchOnMount` inerte et constante `CORPUS` retirés.
2026-11-24 : la grille des aperçus passe à 2 colonnes pour ses 2 cartes. Correction de la spec : Cmd/Ctrl+K ouvre la palette de commandes depuis les autres onglets (le drapeau `__openSearchOnMount`, donné pour posé par app.jsx, ne l'est par aucun fichier), la puce `.cmdk-footer` retrouve sa place dans la structure du modal, références de ligne recalées.
2026-11-24 : retrait de l'assistant local (ADR-57). La recherche n'interroge plus `jarvis_conversations` (3 tables au lieu de 4, plus de résultats USER / ASSISTANT) ; le bouton « Demander à Jarvis » du modal, la démo et l'aperçu associés et la mention du « mode IA » dans le hero sont retirés ; l'état « zéro résultat » ne renvoie plus vers Jarvis. Un identifiant d'onglet inconnu ramène désormais au Brief au lieu de l'écran `Stub`, supprimé.
2026-04-24 — réécriture Parcours utilisateur en vocabulaire produit.
2026-04-24 — réécriture Fonctionnalités en vocabulaire produit.
2026-04-23 — refonte 4-tables + Demander à Jarvis + save + fix Cmd+K (local, non pushé)
