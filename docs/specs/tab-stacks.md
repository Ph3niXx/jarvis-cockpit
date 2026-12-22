# Stacks & Limits

> Tableau de bord quotas + usage des 3 services tech (Gemini, Supabase, GitHub) avec statut réel tiré de `gemini_api_calls`, RPC `get_stack_stats`, volume d'articles et saisie manuelle du rate limit Gemini dans `user_profile.stacks.*`.

## Scope
mixte

## Finalité fonctionnelle
Centraliser en un panel l'état des 3 services tech qui font tourner le cockpit (Gemini pour le pipeline quotidien, Supabase pour la DB, GitHub pour les Actions). Pour chacun : statut safe/warn/critical, quotas, breakdown d'usage, rate limits, série 30j, et console_url direct. Le chiffre qu'aucune API publique n'expose (pic RPM Gemini constaté à chaud) est saisi à la main via un bouton "Mettre à jour" qui POST dans `user_profile.stacks.*` : le loader relit ces clés et en dérive le statut en priorité. Objectif principal : "ne jamais tomber en panne silencieuse parce qu'un quota a claqué la nuit", d'où les alertes consolidées en haut de page et le flag critical piloté par le tracker Python `gemini_api_calls` qui logue chaque appel + chaque rate limit côté pipeline.

Jusqu'au 2026-11-24, un quatrième service, Claude (API Anthropic), portait tout le volet coût du panel : coût du mois et sa projection, budget, solde saisi à la main, tokens par semaine. Il ne venait que de l'analyse hebdo `weekly_analysis.py` ; elle est retirée (ADR-58) et plus aucun pipeline n'appelle l'API Anthropic, donc le service et tous les indicateurs de coût sont partis avec elle.

## Parcours utilisateur
1. Clic sidebar "Stacks & Limits" : le panel charge en parallèle les articles des 30 derniers jours, les stats Supabase et l'usage Gemini détaillé.
2. Lecture du hero : eyebrow "Stacks & Limits · 3 services suivis" + bouton "↻ refresh" qui vide le cache et recharge la situation. Titre coloré selon le nombre d'alertes (rouge / warn / vert), ou « Mesure incomplète » quand un service n'a pas pu être mesuré. Sous-titre avec contexte dynamique (taille de la base Supabase ou « mesure indisponible », Gemini sous pression…).
3. Lecture des deux KPIs hero : nombre d'alertes actives (critiques et warnings), répartition payant/gratuit × safe/warn/critical.
4. Scan des alertes consolidées : bandeau en haut listant toutes les alertes critical et warn de tous les services, les critical en premier.
4bis. Lecture de la ligne de renvoi vers l'onglet Santé : combien de sources sont dégradées sur le total, et un clic pour aller lire le détail. La liste complète des synchronisations vit désormais dans Santé.
5. Utilisation des deux filtres : Type (Tous / Payants / Free tier, chaque type n'apparaissant que s'il compte au moins un service) et Statut (Tous / Critique / Warn / Safe) combinables.
6. Pour chaque service (Gemini, Supabase, GitHub) : lecture du header (logo coloré, nom, plan, point de statut, date de dernière utilisation, lien direct vers la console externe, bouton "Mettre à jour le rate limit" pour Gemini).
7. Clic sur "Mettre à jour le rate limit" (Gemini) ouvre une modal avec toggle rate limit atteint + champs modèle, pic RPM observé, limite RPM.
8. Lecture du corps de chaque bloc service : alertes propres, quotas avec barres de progression colorées, breakdown détaillé (table), rate limits instantanés, graphique 30 jours.

## Fonctionnalités
- **Hero 2 KPIs** : nombre d'alertes actives (dont critiques), répartition payant/gratuit × safe/warn/critical, et le nombre de services sans mesure quand il y en a. Seules les alertes qui demandent un geste se comptent : une simple note d'information n'en est pas une.
- **Une mesure absente n'est jamais un vert** : quand la taille de la base ne peut pas être lue, le service Supabase affiche « mesure indisponible » (statut, sous-titre, quota), sans jauge, sans courbe et sans « 0 MB (sain) » inventé, et le titre du hero ne dit plus « Toutes les stacks dans le vert ». Le compteur d'appels Gemini dit de même s'il compte pour de vrai ou s'il estime.
- **Bouton « ↻ refresh »** : en header, vide le cache et relance les fetchs pour avoir la dernière situation sans recharger la page.
- **Alertes consolidées** : bandeau en haut listant toutes les alertes critical et warn de tous les services, triées avec les critical en premier, pour ne rien rater.
- **Renvoi vers Santé** : une ligne qui résume l'état des sources du cockpit (sources dégradées, pipelines en échec dont les données arrivent encore, sources en pause) et ouvre l'onglet dédié. Stacks & Limits ne parle plus que de quotas.
- **Avertissement sur l'onglet concerné** : quand une synchronisation est en panne ou figée, un bandeau apparaît en haut de l'onglet qui affiche ces données (Forme, Gaming, les corpus de veille) pour dire que le contenu visible est figé. Il n'est pas masquable : un avertissement qu'on peut faire taire est un avertissement qu'on oublie.
- **Deux filtres** : Type (Tous / Payants / Free tier) et Statut (Tous / Critique / Warn / Safe, plus « Sans mesure » quand un service n'a pas pu être mesuré) combinables, avec compteur « N / M services ». Un type sans aucun service n'a pas de pastille, pour ne jamais proposer une liste vide : aujourd'hui « Payants » n'apparaît pas, aucun service suivi n'étant payant.
- **Bloc par service** : Gemini, Supabase, GitHub, chacun avec logo coloré, nom, plan, point de statut coloré, date de dernière utilisation, lien direct vers la console externe.
- **Mise à jour manuelle des rate limits Gemini** : bouton qui ouvre une modal (rate limit atteint oui/non, modèle, pic RPM observé, limite RPM) pour prendre la main quand l'API Gemini a bloqué, avec raccourci Ctrl+Entrée pour sauvegarder.
- **Quotas** : chaque quota affiche usage / limite + barre de progression colorée selon palier (safe / warn / critical / exceeded) et, s'il existe, la date de remise à zéro.
- **Breakdown détaillé** : une table par service (appels du jour du modèle Gemini et volume d'articles du mois, tables les plus lourdes pour Supabase, repère indicatif pour GitHub).
- **Série 30 jours par service** : mini-graphique avec barres + ligne de moyenne mobile 7j pour voir la tendance d'usage.

## Front — structure UI
Fichier : [cockpit/panel-stacks.jsx](cockpit/panel-stacks.jsx).

Structure DOM :
- `.st-wrap`
  - `.st-hero > (texte + .st-hero-kpis > .st-kpi × 2)` avec `.st-refresh-btn` ; `.st-hero-sub` rendu seulement si `hero_sub` existe (plus de phrase de repli « Budget Claude à X % »)
  - `.st-alerts` (conditionnel, liste consolidée critical+warn)
  - `.st-intro` (phrase statique : quotas free-tier et rate limits)
  - `<StHealthLink>` (renvoi vers Santé)
  - `.st-filters > .st-filter-group × 2 + .st-filter-count`
  - `.st-services > StServiceBlock × N` filtré
    - `.st-service-head` : logo + name + provider + plan pill + status dot + last_used + date du relevé rate limit + console link + bouton "Mettre à jour le rate limit" (Gemini seulement)
    - `.st-body > (.st-alerts + .st-section(quotas) + .st-section(breakdown) + .st-section(rate_limits) + .st-section(chart))`
    - `.st-quota` : label + values + bar `.st-quota-fill.is-{level}` + foot (reset seulement)

Retirés le 2026-11-24 (ADR-58) : les KPIs « Coût mois en cours » et « Projeté fin de mois », la modale « Mettre à jour le solde Anthropic », la ligne « Solde relevé », l'affichage « projeté fin de mois » des quotas (`.st-projected`), les colonnes tokens / coût du breakdown, les styles `.st-delta-*`.

Route id = `"stacks"`. **Panel Tier 2**.

## Front — fonctions JS
| Fonction | Rôle | Fichier/ligne |
|----------|------|---------------|
| `PanelStacks({ data, onNavigate })` | Composant racine + 2 filtres en state + refresh/edit | [panel-stacks.jsx:390](cockpit/panel-stacks.jsx:390) |
| `StChart({ series, unit, color })` | SVG 900×90 barres + ligne moving-avg 7j | [panel-stacks.jsx:153](cockpit/panel-stacks.jsx:153) |
| `StQuota({ q })` | Ligne quota avec barre, level dérivé, foot reset | [panel-stacks.jsx:200](cockpit/panel-stacks.jsx:200) |
| `StServiceBlock({ s, onEdit })` | Bloc complet par service | [panel-stacks.jsx:260](cockpit/panel-stacks.jsx:260) |
| `StHealthLink({ onNavigate })` | Renvoi chiffré vers l'onglet Santé | [panel-stacks.jsx:371](cockpit/panel-stacks.jsx:371) |
| `stPct(used, limit)` | % safe (clamp 999, null si types invalides) | [panel-stacks.jsx:9](cockpit/panel-stacks.jsx:9) |
| `stLevelFor(quota)` | exceeded/critical/warn/safe/info selon thresholds + flag `exceeded` | [panel-stacks.jsx:13](cockpit/panel-stacks.jsx:13) |
| `stFmtNum(v)` | Format FR : `1 234` ou `N.NN` selon magnitude | [panel-stacks.jsx:23](cockpit/panel-stacks.jsx:23) |
| `StModal({ title, subtitle, fields, onCancel, onSubmit, submitLabel })` | Modale réutilisable thémable : focus auto sur 1er champ, `Esc` cancel, `Ctrl+Entrée` save, validation inline (`required` + `validate`), erreurs par champ + erreur form-level (`_form`) en cas de throw côté `onSubmit`. Supporte `type: "checkbox"` pour un toggle (remplace `window.confirm`). | [panel-stacks.jsx:32](cockpit/panel-stacks.jsx:32) |
| `stUpsertProfile(key, value)` (async) | `POST user_profile?on_conflict=key` avec `Prefer: resolution=merge-duplicates` (relevé manuel du rate limit Gemini) | [panel-stacks.jsx:237](cockpit/panel-stacks.jsx:237) |
| `stReloadAfterEdit()` (async) | Invalidate `user_profile` + `stacks_`, reload `__COCKPIT_RAW.profileRows`, `loadPanel("stacks")` | [panel-stacks.jsx:250](cockpit/panel-stacks.jsx:250) |
| `openGeminiRateLimitModal()` (inline) | Setter `modalState = { kind: "gemini-rate-limit", initial: {hit, model, peak, limit} }` | [panel-stacks.jsx](cockpit/panel-stacks.jsx) |
| `handleSubmitGeminiRateLimit(values)` (async, inline) | 5 upserts atomiques (toggle hit + 4 champs) → ferme la modale → `stReloadAfterEdit()` | [panel-stacks.jsx](cockpit/panel-stacks.jsx) |
| `showError(message)` (inline) | Toast inline `.st-toast--error` auto-dismiss 3.6s : remplace `window.alert` | [panel-stacks.jsx](cockpit/panel-stacks.jsx) |
| `handleRefresh()` (inline) | invalidate `stacks_` / `articles_today` → `loadPanel("stacks")` (plus de cache `weekly_analysis` à vider) | [panel-stacks.jsx](cockpit/panel-stacks.jsx) |
| `handleEdit(serviceId)` (inline) | Ouvre `openGeminiRateLimitModal()` pour `gemini` ; aucun autre service éditable | [panel-stacks.jsx](cockpit/panel-stacks.jsx) |
| `allAlerts` useMemo (inline) | Consolide alertes critical+warn de tous les services, tri critical first | [panel-stacks.jsx](cockpit/panel-stacks.jsx) |
| `transformStacks({ articles30d, dbStats, todayArts, profileRows, gemUsage })` | Assemble la shape STACKS_DATA : services `gemini`, `supabase`, `github` ; `totals` = compteurs (services, payant/gratuit, critical/warn/safe/`unknown_count`, alertes warn+critical seulement). Supabase passe en `status: "unknown"` (quota `raw_used: "mesure indisponible"`, `type: "info"`, sans ligne « Articles · rows », `series_30d: []`, note `info`) quand `db_size_bytes` manque, vaut 0 ou n'est pas un nombre ; testé par `tests/test_stacks_transform.mjs`. Plus de service `claude` ni de `cost_mtd` / `cost_projected` / `cost_prev_month` / `cost_delta_pct` / `cost_budget`, ni de `day_of_month` / `days_in_month` (lus seulement par le KPI de coût retiré) | [data-loader.js:2366](cockpit/lib/data-loader.js:2366) |
| `buildStacksHeroSub({ supabase, gemini, dbMB, DB_LIMIT_MB })` | Génère le sous-titre hero (taille Supabase ou « Supabase DB : mesure indisponible », pression Gemini). Ne parle plus de Claude | [data-loader.js:2659](cockpit/lib/data-loader.js:2659) |
| `loadPanel("stacks")` case | 4 promesses en parallèle (articles 30 j, RPC `get_stack_stats`, articles du jour, usage Gemini) → assemble shape → `Object.assign(STACKS_DATA, shape)` | [data-loader.js:3654](cockpit/lib/data-loader.js:3654) |

## Back — sources de données

| Table / RPC | Usage | Volume live (2026-04-24) |
|-------------|-------|---------------------------|
| `articles` (proxy Gemini) | Lu via `stacks_articles_30d` (fetch_date >= now-30d, select id+fetch_date, limit=5000). Comptage par date pour série 30j en fallback. | — |
| `articles` (today) | Lu via `articles_today` once. Count pour `gemToday`. | — |
| `gemini_api_calls` | Lu via RPC `get_gemini_usage_stats(p_days=30)`. Retourne `{series[{date,calls,rate_limits}], today_calls, today_rate_limits, total_calls, total_tokens, total_rate_limits, last_rate_limit_at}`. | **80 calls** |
| RPC `get_stack_stats()` | Retourne `{db_size_bytes, top_tables[{table_name, size_bytes, estimated_rows}], row_counts{articles, memories_vectors, …}, generated_at}`. Nécessaire pour Supabase. Le panel n'affiche plus que la ligne « Articles · rows » ; le compte `memories_vectors` (index de l'assistant local, orphelin depuis ADR-57) n'est plus affiché. | : |
| `user_profile` clés `stacks.*` | Lu depuis `__COCKPIT_RAW.profileRows` (Tier 1). 5 clés utilisées : `stacks.gemini_rate_limit_hit`, `_peak_rpm`, `_peak_rpm_limit`, `_model_limited`, `_observed_at`. Les clés `stacks.anthropic_*` (solde, crédit, expiration) ne sont plus lues ni écrites ; d'éventuelles lignes restent en base. | **0 saisies** (2026-04-24) |
| `pipeline_health` | Lu en **Tier 1** (table minuscule, une ligne par brique surveillée), exposé sur `COCKPIT_DATA.pipeline_health`. La source de vérité de l'état des pipelines est désormais l'onglet Santé ; ce panel n'en garde qu'un renvoi chiffré, et le bandeau global de `app.jsx` continue d'alerter comme avant. On charge toutes les lignes, pas seulement les dégradées : sans les lignes saines on ne peut pas distinguer « rien à signaler » de « le contrôle est mort et la table a gelé » (arbitrage via `checked_at`). | **16 briques** au catalogue surveillé le 2026-11-24 (19 lignes au 2026-08-20) ; les lignes des pipelines retirés encore actifs jusque-là (`weekly_analysis`, `lastfm_sync`) sont élaguées au contrôle quotidien suivant |

`weekly_analysis` n'est plus lue depuis le 2026-11-24 (ADR-58) : elle portait le coût Claude (`tokens_used`). La table reste en base, orpheline.

**Colonnes `gemini_api_calls`** : `id bigint, created_at, pipeline, step, model, status, prompt_chars, response_chars, input_tokens, output_tokens, total_tokens, latency_ms, error_message`. Écrit par `main.py::_log_gemini_call()` à chaque appel Gemini (fire-and-forget, jamais levé).

## Back — pipelines qui alimentent
- **Daily pipeline** ([main.py](main.py)) : à chaque `call_gemini()`, insère une ligne dans `gemini_api_calls` via `_log_gemini_call(pipeline, step, model_name, prompt, response, error, latency_ms)` ([main.py:140](main.py:140)). Status `"ok"` ou `"error"` ou `"rate_limit"` — alimente directement `today_rate_limits` et `total_rate_limits` via la RPC.
- **Retiré le 2026-11-24** : l'analyse hebdo `weekly_analysis.py`, qui écrivait `tokens_used` dans `weekly_analysis` (coût Claude, ADR-58).

## Appels externes
- **Supabase REST** :
  - `GET articles?fetch_date=gte.{iso30}&select=id,fetch_date&order=fetch_date.desc&limit=5000` (proxy Gemini)
  - `GET articles` today (dans `loadArticlesToday` once)
  - `POST /rpc/get_stack_stats`
  - `POST /rpc/get_gemini_usage_stats` avec `{p_days: 30}`
  - `POST user_profile?on_conflict=key` (upsert manuel via le bouton Gemini)
  - `GET user_profile?order=key` (refresh après edit)
- **Liens console externes** (target=_blank) : `aistudio.google.com/app/apikey`, `supabase.com/dashboard/project/mrmgptqpflzyavdfqwwv`, `github.com/settings/billing/summary`.
- **Aucun `window.prompt` / `window.confirm` / `window.alert`** : tout passe par le composant `StModal` thémé + un toast inline `st-toast` (Esc/Ctrl+Entrée raccourcis clavier).
- **Aucun appel réseau direct externe** (tout passe par Supabase REST).

## Dépendances
- **Onglets in** : sidebar uniquement.
- **Onglets out** : `sante` via le renvoi `StHealthLink` (les liens consoles pointent vers les vraies consoles externes).
- **Globals lus** : `window.STACKS_DATA`, `window.SUPABASE_URL`, `window.sb.headers`, `window.sb.query`, `window.__COCKPIT_RAW.profileRows` (pour Tier 1 reload après edit), `window.cockpitDataLoader.invalidateCache/loadPanel`.
- **Pas de composant partagé** : JvIcon absent, Icon absent — tout est inline (logo = 1ère lettre colorée, dot = `<span class="st-status-dot">`).
- **Pipelines** : `daily_digest.yml` (Gemini logging).
- **RPCs** : `get_stack_stats()`, `get_gemini_usage_stats(p_days int)`.
- **Variables d'env / secrets** : rien côté front. Backend = secrets Gemini et Supabase existants.

## États & edge cases
- **Loading** : `<PanelLoader>` Tier 2 pendant les 4 fetches.
- **RPC `get_stack_stats` en échec** (404, droit retiré, réseau) : `.catch(() => null)` → Supabase en `unknown` : statut « mesure indisponible » (anneau vide), quota « mesure indisponible » sans jauge, pas de ligne « Articles · rows », pas de tendance, note d'information, sous-titre « Supabase DB : mesure indisponible. », titre « Mesure incomplète » si rien n'est rouge. Jusqu'au 2026-11-24 : `dbMB = 0`, status "safe" et « 0 MB / 500 (sain) ».
- **RPC `get_gemini_usage_stats` en échec** : `.catch(() => null)` → `gemReal = null` → fallback sur proxy articles × 2, désormais annoncé comme tel (« estimation (articles × 2), compteur indisponible ») ; avec le compteur réel, le libellé dit « appels tracés par le pipeline ». `hasRealGem = false` → la tendance affiche "articles/jour" au lieu de "appels/jour".
- **Saisie manuelle absente** (cas actuel, 0 ligne `stacks.*`) : `hasGemManual = false` → status Gemini dérivé du proxy articles. Le bouton "Mettre à jour le rate limit" reste visible et fonctionnel.
- **Saisie manuelle invalide** : `Number("xxx") === NaN` → `Number.isFinite(NaN)` = false → `hasGemManual` = false, le fallback prend le relais silencieusement.
- **Filtre « Payants » masqué** : avec les données réelles, les trois services sont en free tier. La pastille d'un type n'est rendue que si au moins un service est de ce type, ou si c'est le filtre actif (sinon on resterait sur une liste vide sans pastille sélectionnée) ; seule la démo hors connexion, qui déclare GitHub payant, l'affiche encore.
- **Cancel modale** : `Esc`, clic sur backdrop, ou bouton "Annuler" → `setModalState(null)` sans écriture.
- **`stUpsertProfile` échec** : `res.ok === false` → `throw new Error("upsert 4xx")` → `StModal` catch et affiche l'erreur dans `.st-modal-formerror` (rouge tinté), bouton réactivé pour retry. Pas de toast global ni de fermeture forcée.
- **Validation inline** : `required` empty → `Requis` ; `validate(v)` retourne un message → affiché en rouge sous le champ ; `Ctrl+Entrée` ne valide pas tant qu'une erreur est visible.
- **Alert sans `critical`** : le tri `allAlerts.sort((a,b) => a.level === "critical" ? -1 : 1)` n'est pas stable quand aucune n'est critical — mais OK car n'affecte pas l'affichage.
- **Pas de refresh auto** : l'utilisateur doit cliquer "↻ refresh" pour re-fetch. Pas de polling périodique.
- **`st-chart-bar` sans données** (`yMax = 0`) : `yMax = Math.max(...vals) * 1.1 || 1` évite la division par 0 → toutes les barres à hauteur 0, ligne plate en haut.
- **`console_url` sans http://** : `target="_blank" rel="noreferrer"` → ouvert en nouvelle fenêtre, pas de sécurité opener.
- **Boutons Mettre à jour pendant reload** : pas de disabled pendant `handleEdit` — l'utilisateur peut re-cliquer et queue plusieurs flows prompt. Non bloquant mais brouillon.

## Limitations connues / TODO
- [x] ~~**USD→EUR statique**~~ → **sans objet (2026-11-24)** : la conversion ne servait qu'au coût Claude, retiré (ADR-58).
- [x] ~~**Projection précoce dans le mois**~~ → **sans objet (2026-11-24)** : plus aucune projection de coût.
- [x] ~~**Budget Claude fixe à 10 €/mois**~~ → **sans objet (2026-11-24)** : service Claude retiré.
- [x] ~~**Coûts Jarvis cloud non comptés**~~ → **sans objet (2026-11-24)** : l'assistant local et son mode cloud sont retirés (ADR-57).
- [ ] **GitHub 100% indicatif** : pas d'API publique free-tier pour l'usage Actions. Les quotas affichés sont à 0 et l'alerte renvoie vers github.com/settings/billing.
- [ ] **Limite Gemini free tier 1500 req/jour hardcoded** : c'est le tier Flash mais le Pro est 50/j et on mélange les deux en proxy.
- [ ] **Series 30j Supabase = flat proxy** : `{...d, value: dbMB / 30}` → barres identiques. Pas de vraie série (on n'a qu'un snapshot).
- [x] ~~**Prompts natifs**~~ → **fixé** (2026-04-29) : nouveau composant `StModal` (React inline, classes CSS dédiées `st-modal*` + `st-modal-field--toggle` + `st-toast`). Champs `text` / `decimal` / `numeric` / `checkbox` (toggle). `Ctrl+Entrée` save, `Esc` cancel, focus auto, validation inline (`required`, `validate(v)`), erreurs par champ + erreur form-level si `onSubmit` throw. `window.alert` remplacé par un toast `.st-toast--error` auto-dismiss 3.6s.
- [ ] **Aucun feedback intermédiaire** sur les edits : les upserts séquentiels se font sans barre de progression.
- [ ] **Filtres non persistés** : `typeFilter` et `statusFilter` reviennent à "all" à chaque reload.
- [ ] **Pas de polling auto** : nécessite un clic manuel sur "↻ refresh" pour voir les nouveaux appels Gemini.
- [ ] **Pas de seuil de notification navigateur** : quand un service passe en critical, aucune notification. Juste un dot rouge dans l'eyebrow.
- [x] ~~**MAU Supabase hardcoded à 1**~~ → **fixé** : migration [sql/014_get_stack_stats_mau.sql](sql/014_get_stack_stats_mau.sql) étend la RPC avec `mau_30d` (distinct users `last_sign_in_at > now() - 30d`) + `users_total`. Quota affiche `X actifs / Y inscrits`.
- [ ] **Supabase `row_counts` limité** : la RPC ne renvoie que `articles` et `memories_vectors` explicites ; seule la ligne « Articles · rows » est affichée depuis le retrait de « Memories vectors · rows » (2026-11-24), même si d'autres tables grossissent plus.
- [ ] **Pas de dédoublement d'alertes** entre la section propre au service et la bar consolidée en haut : l'utilisateur voit la même alerte 2 fois.
- [ ] **`stacks.*` namespace user_profile** : conventions nommage non documentée en dehors du code. Si quelqu'un modifie les clés, le loader tombe en silence sur ses defaults.

## Dernière MAJ
2026-11-24 (soir) : **une mesure absente n'est plus un vert.** Quand la taille de la base ne peut pas être lue, Supabase affiche « mesure indisponible » (statut `unknown`, sans jauge ni courbe ni « 0 MB (sain) »), le titre dit « Mesure incomplète », le KPI compte les services sans mesure et le filtre Statut gagne « Sans mesure » quand il désigne quelque chose. Le compteur « Alertes actives » ne compte plus que les alertes warn et critical (la note GitHub le maintenait à 1). Le libellé Gemini dit s'il compte ou s'il estime. Le renvoi vers Santé distingue les sources en pause et les runs en échec à données fraîches (nouveaux statuts de Santé). Test : `tests/test_stacks_transform.mjs`.
2026-11-24 : le filtre Type masque la pastille d'un type sans aucun service (« Payants », toujours vide sur les données réelles), sauf si elle est active ; `transformStacks` ne calcule plus `day_of_month` / `days_in_month`, sans lecteur depuis le retrait du KPI de coût.
2026-11-24 : **retrait du service Claude et de tout le volet coût (ADR-58).** Plus aucun pipeline n'appelle l'API Anthropic depuis le retrait de l'analyse hebdo : le bloc Claude, les KPIs « Coût mois en cours » et « Projeté fin de mois », la modale du solde Anthropic, la phrase de repli « Budget Claude », l'affichage « projeté fin de mois » des quotas et les colonnes tokens / coût du breakdown disparaissent. Le panel suit 3 services (Gemini, Supabase, GitHub) et ne lit plus `weekly_analysis`. La ligne Supabase « Memories vectors · rows » part avec l'assistant local (ADR-57). Le seul éditeur manuel restant est le rate limit Gemini.
2026-08-20 — la liste complète des pipelines part dans l'onglet [Santé](tab-sante.md) (groupe Coulisses) : `StPipelineHealth` est remplacée par un renvoi `StHealthLink` (compteur de sources dégradées sur le total, clic vers Santé). Étape 4bis du parcours et section « Fonctionnalités » mises à jour en conséquence. Le bandeau global `PipelineHealthBanner` dans [app.jsx](cockpit/app.jsx) gagne un lien « Tout voir » vers Santé, comportement inchangé sinon (mêmes lignes, même tri, même garde 48 h — désormais partagés avec `cockpit/lib/sante-view.js`). Raison complète : ADR-41 dans `docs/architecture/decisions.md`.
2026-07-26 — ajout de la santé des pipelines : nouvelle table `pipeline_health` (migration [sql/023](sql/023_pipeline_health.sql)), workflow d'observation externe [pipeline-health.yml](.github/workflows/pipeline-health.yml) + [pipelines/pipeline_health.py](pipelines/pipeline_health.py), section `StPipelineHealth` dans ce panel et bandeau global `PipelineHealthBanner` dans [app.jsx](cockpit/app.jsx). Déclenché par le constat que `strava_sync`, `withings_sync` et `tft_sync` échouaient quotidiennement depuis des semaines sans aucune surface pour le dire, et que le run weekly du 19/07 s'est terminé en succès avec 0 token / 0 recommandation. Le contrat de surveillance (`panels`, `table`, `max_age_hours`) est déclaré par pipeline dans [pipelines.yaml](docs/architecture/pipelines.yaml).
2026-04-29 — switch `window.prompt`/`confirm`/`alert` → composant `StModal` thémable + toast inline. Drift spec/code fixé (StEditModal mentionné en avril mais jamais shipé). Versions bumpées : `panel-stacks.jsx?v=2`, `styles-stacks.css?v=2`.
2026-04-24 — réécriture Parcours utilisateur en vocabulaire produit.
2026-04-24 — réécriture Fonctionnalités en vocabulaire produit.
2026-04-24 — rétro-doc + 6 fixes (modal React StEditModal, FX dynamique Frankfurter, budget configurable, coût Jarvis cloud additionné, projection stable 7j-avg, MAU réel via migration 014)
