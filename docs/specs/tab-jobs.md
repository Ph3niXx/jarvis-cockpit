# Jobs Radar

> Offres d'emploi scorées par fit (0-10) par un scan automatisé trois fois par semaine (routine Claude Code distante sur une API d'offres structurée), réparties en zones : « À décider » (hot leads non triés depuis la dernière visite, 7 jours au moins), un rattrapage des hot leads plus anciens restés sans décision, « Tes candidatures » (relances, issues, silence) et le reste du scan en liste dense filtrable. Tri en un geste persisté en base, dossier « Préparer avec Claude » copié dans le presse-papiers, bilan de campagne à la demande.

## Scope
pro

## Finalité fonctionnelle
Panel de **tri d'offres d'emploi**. Une **routine Claude Code distante** (claude.ai, lundi, mercredi et vendredi matin) interroge une **API d'offres structurée (JSearch)**, score les offres pertinentes avec une rubric `seniority + sector + impact + bonus` (0-10) puis un **calibrage chiffré** (ADR-33, ADR-50), extrait les **compétences attendues** de chaque annonce et estime le **salaire**. Les résultats arrivent dans la table `jobs`, avec un récapitulatif par passage dans `job_scans`. L'onglet montre d'abord ce qui demande une décision (hot leads à décider, rattrapage, relances et candidatures silencieuses), puis le reste du scan, puis les instruments (derniers scans, répartition par rôle, écart de compétences, calibrage, bilan de campagne). L'utilisateur agit par **gestes de tri** (lire l'annonce, « J'ai postulé », « Pas pour moi » avec une raison, lien mort, clôturer) et par **gestes de suivi** (relance, issue, classement sans réponse), tous annulables ; toutes les autres colonnes appartiennent à la routine. Depuis ADR-52, lire une annonce n'est plus postuler. Depuis l'audit du 2026-11-24, l'écran ne dit que ce qu'il sait : statuts et valeurs hors contrat écrits par la routine chargés et traduits, aucune étiquette inventée, en-tête fondé sur le dernier scan réel, fonctions mortes retirées (temps réel, snooze, filtre « À postuler », logos). Seules les offres **temps plein** sont inscrites (filtre en amont) ; le flag **remote** vient de l'API (ADR-20).

## Parcours utilisateur
1. Clic sidebar "Jobs Radar" (groupe Business, ou raccourci clavier Ctrl/Cmd+3) : l'onglet charge les offres et les derniers scans. Si la lecture échoue, un écran d'erreur propose « Réessayer » au lieu d'une page blanche.
2. Lecture de l'en-tête : « Scan du radar », la date du dernier scan réel et ses compteurs (offres lues, retenues, hot leads), le prochain scan attendu et le quota de recherche restant, ou une alerte « scan en retard » quand un passage prévu n'a rien écrit. À côté : « N à décider · M candidatures en cours · T offres ouvertes » et un bouton « Rafraîchir » qui relit la base.
3. Bandeau « Rattrapage », s'il y a lieu : les hot leads plus anciens que la zone « À décider » et toujours sans décision. « Passer en revue » les déplie en cartes à trier ; « Écarter sans avis… » ouvre une liste cochée où l'on décoche les exceptions avant de valider, avec « Annuler » quelques secondes.
4. Lecture de la zone « À décider » : les offres notées 7 ou plus, pas encore triées, entrées dans le radar depuis la dernière visite (7 jours au moins), avec la ligne « Depuis ta dernière visite : N nouvelles offres à décider ». Chaque carte montre le score (détail au survol ou au clavier), la famille de rôle et le stade quand ils sont connus, une pastille aux initiales de l'employeur, et seulement les blocs qui ont du contenu : résumé, raisons du score, compétences, salaire estimé. Au-delà de 12 cartes, « Afficher les suivantes ».
5. Tri d'une carte en un geste : « Lire l'annonce » ouvre l'annonce sans rien enregistrer ; « J'ai postulé » enregistre la candidature ; « Pas pour moi » propose trois raisons en un clic (pas crédible pour moi, trop junior, boîte ou secteur) avec une précision libre facultative, ou « Lien mort / offre fermée ». La carte quitte la zone et un message permet d'annuler pendant 5 secondes.
6. « Préparer avec Claude » sur une carte, une ligne ou une candidature : le dossier de l'offre est copié et un message en donne la taille ; il se colle dans Claude pour adapter le CV, rédiger le message d'approche et préparer l'entretien. Si l'appareil refuse la copie, le texte s'affiche pour une copie à la main.
7. Dépliage de « Tes candidatures » : entretiens d'abord, puis les attentes. Entre 7 et 21 jours sans nouvelle, « Relancer » ouvre un message prêt à copier (modifiable), la recherche du recruteur, puis « J'ai relancé », annulable. Au-delà de 30 jours sans nouvelle, « Classer sans réponse… » propose le geste en lot, exceptions décochables. Les issues « Entretien » / « Refus » / « Sans réponse » se posent en un clic ; un menu propose Relancer, Préparer avec Claude, Lire l'annonce, Éditer les notes, Pas candidaté en fait. Les candidatures sans date connue sont repliées dessous.
8. Utilisation des filtres : recherche texte, score (hot / moyen / faible), rôle (dont « Autre »), lieu, fraîcheur, statut (Actives, Nouvelles, Clôturées, Tout) et tri (score ou récence). Rôle, lieu et recherche filtrent aussi « À décider » et le rattrapage ; statut et fraîcheur ne filtrent que la liste. Cliquer un axe de « Ce que le marché te reproche » ajoute une étiquette « Écart » retirable, sans changer le filtre de statut mémorisé.
9. Liste dense en dessous : une ligne par offre avec score compact, titre et employeur, étiquettes connues (rôle, stade, remote, clôturée, raison d'un « Pas pour moi »), résumé et raisons du score quand ils existent, les gestes de tri en icônes et un menu ⋯ (Préparer avec Claude, Éditer les notes, Marquer clôturée ou Rouvrir).
10. En bas de page : les 7 derniers scans avec leur date et la répartition des offres ouvertes par rôle, « Ce que le marché te reproche », le calibrage, puis « Bilan de campagne », qui se lit à la demande.

## Fonctionnalités
- **Score sur 10 décomposé** : chaque offre reçoit un score synthèse ; le détail par axe (séniorité, secteur, impact, bonus) s'affiche au survol ou au clavier, avec une ligne « calibrage » quand la somme des axes ne tombe pas juste.
- **Trois bandes de score** : Hot (7 et plus) / Moyen (5-7) / Faible (moins de 5), colorées différemment pour repérer les opportunités d'un coup d'œil.
- **En-tête fondé sur le dernier scan réel** : date du dernier scan, offres lues, retenues et hot leads tels que le radar les a comptés (un zéro reste zéro, un compteur absent s'affiche « ? »), prochain scan attendu et quota de recherche restant ; une alerte « scan en retard » apparaît quand un passage prévu n'a rien écrit. « Rafraîchir » relit la base sans recharger la page.
- **Zone « À décider »** : en tête de page, les offres notées 7 ou plus, pas encore triées, entrées depuis la dernière visite (7 jours au moins) : un hot lead arrivé pendant une absence ne disparaît plus avant d'avoir été vu. Une ligne dit combien sont arrivées depuis la dernière visite. Les filtres rôle, lieu et recherche s'y appliquent ; au-delà de 12 cartes, les suivantes s'affichent à la demande.
- **Rattrapage** : les hot leads plus anciens que la zone, toujours sans décision, sont signalés dans un bandeau ; on les passe en revue en cartes, ou on les écarte en lot sans avis (ils quittent le radar sans fausser son recalibrage), exceptions décochables, geste annulable.
- **Cartes sans bloc vide** : une carte n'affiche que ce qui a du contenu (résumé, raisons du score, compétences, salaire) ; une pastille aux initiales remplace le logo de l'employeur, qui ne s'affichait jamais.
- **Étiquettes honnêtes** : une offre sans famille de rôle ou sans stade connu n'en affiche pas (plus de « Produit » ni de « Série C » par défaut). Les valeurs hors vocabulaire écrites par le radar (rangs, veto, « scale-up tech », « corp »…) sont traduites quand la correspondance est connue, l'intitulé du poste tranchant la famille (program manager, chief of staff, chef de projet…), sinon rangées en « Autre », présent dans le filtre Rôle et dans la répartition.
- **Salaire estimé pour toi** : un encart coloré affiche un montant cible dans la fourchette de l'offre ; la source (fourchette publiée, estimation du marché ou indication du radar) et le texte d'origine se lisent en survolant le petit « i ». Une fourchette écrite en texte par le radar (« 110-150k€ ») est lue elle aussi. L'encart passe en vert ou en gris selon la fourchette cible du profil quand elle existe.
- **Compétences attendues par offre** : extraites de l'annonce et réparties en trois colonnes : « tu as déjà », « à acquérir », et « non évaluées » quand le radar les a citées sans les comparer au profil (elles ne passent plus pour des manques).
- **Badge & filtre Remote** : les offres en télétravail portent un badge « Remote » ; un filtre « lieu » n'affiche que celles-ci.
- **Liste dense filtrable** : une ligne par offre avec recherche texte, filtres score, rôle (dont « Autre »), lieu, fraîcheur et statut (Actives, Nouvelles, Clôturées, Tout), et tri par score ou récence. Les candidatures n'y figurent pas : elles ont leur zone.
- **Barre de filtres collante** : les filtres restent accessibles en faisant défiler ; un bandeau résume les filtres actifs en étiquettes retirables (y compris l'écart de compétences) et se déplie pour tout régler. La fraîcheur se mesure sur la date d'entrée de l'offre dans le radar. Les réglages sont mémorisés d'une visite à l'autre, sauf la recherche texte ; un ancien réglage « Candidaté » ou « À postuler » revient à « Actives ».
- **Tri en un geste** : chaque offre propose « Lire l'annonce » (n'enregistre rien), « J'ai postulé » et « Pas pour moi », plus un menu (Préparer avec Claude, Éditer les notes, Marquer clôturée). Seuls les liens web d'annonce sont ouverts.
- **Préparer avec Claude** : sur une carte, une ligne ou une candidature, un bouton copie un dossier prêt à coller dans Claude : le poste, l'employeur, le score et ses raisons, les compétences tenues, manquantes ou non évaluées, le salaire estimé, les autres postes chez le même employeur, les objections déjà formulées sur des offres voisines, les notes, puis les consignes (adapter le CV, rédiger le message d'approche, préparer l'entretien). Rien n'est envoyé à un service ; un message confirme la copie et sa taille.
- **Tes candidatures** : une section repliable liste les candidatures, entretiens d'abord. Son en-tête ne compte « en cours » que les entretiens et les candidatures de moins de 30 jours, et signale les relances à faire. Une relance n'est proposée qu'entre 7 et 21 jours sans nouvelle, avec un message prêt à copier, la recherche du recruteur et « J'ai relancé » ; au-delà de 30 jours, « Classer sans réponse » range en un geste les candidatures silencieuses, exceptions décochables. Issues en un clic (re-cliquer retire l'issue), correction « Pas candidaté en fait », candidatures sans date repliées à part.
- **Gestes sauvegardés, annulables** : chaque geste (tri, issue, relance, notes, clôture, geste groupé) est sauvegardé en base avec un message qui propose « Annuler » ; si la sauvegarde échoue, l'écran revient à l'état d'avant et un message le dit. Les écritures renouvellent d'abord la session, pour ne pas échouer au retour de veille.
- **Archivage durable face aux republications** : quand une offre déjà écartée réapparaît sous une nouvelle annonce (même titre et même employeur), la décision est conservée et ses notes récupérées. Une candidature, quelle que soit son issue, n'est jamais reproposée comme nouvelle.
- **« Pas pour moi » en un clic** : trois raisons à un clic, avec une précision libre facultative ; l'offre est écartée et sa raison nourrit le recalibrage du radar. « Lien mort / offre fermée » clôture l'offre sans compter comme un avis. Dans la liste, une offre écartée affiche sa raison.
- **Le radar en chiffres** : en bas de page, les 7 derniers scans réels avec leur date et le nombre d'offres retenues, et la répartition des offres ouvertes par famille de rôle, en effectifs et en pourcentages.
- **Bilan de campagne** : à la demande, l'entonnoir de la recherche par mois (offres vues, hot leads, annonces lues, candidatures, réponses) et par famille de rôle, avec les effectifs ; il dit aussi ce que le radar ne sait pas encore, comme les candidatures sans issue enregistrée.
- **Encart calibrage** : un profil de préférences repliable : « Tes règles » (éditable, verrouillé côté scan) et « Observé par le radar » (lecture seule). Permet de voir et de corriger ce que le radar a compris des goûts de l'utilisateur.
- **Masquage des offres clôturées** : une offre marquée clôturée (menu, ou « Pas pour moi › Lien mort ») quitte le feed actif et « À décider » ; le filtre « Clôturées » permet de la revoir et de la rouvrir. Un compteur de l'en-tête indique combien sont masquées.
- **États honnêtes** : une lecture ratée affiche une erreur avec « Réessayer » ; un radar encore vide le dit (« Le radar n'a encore rien ramené ») ; aucun chiffre ne s'affiche en « NaN ».

## Front — structure UI
Fichier : [cockpit/panel-jobs-radar.jsx](cockpit/panel-jobs-radar.jsx), monté par `renderPanel` d'[app.jsx](cockpit/app.jsx) (`id === "jobs"`). Logique pure : [cockpit/lib/jobs-view.js](cockpit/lib/jobs-view.js) (`window.jobsView`). CSS dédié : [cockpit/styles-jobs-radar.css](cockpit/styles-jobs-radar.css), scope `jr-*`, sans `max-width` (convention du cockpit) ; palier 390 px en fin de fichier, le reste du mobile dans `styles-mobile.css`. Tous les noms globaux du panel sont préfixés `jr` / `Jr` / `JR` : Babel standalone partage la portée globale entre panels, et l'ancien `CAT_LABEL` écrasait celui de l'onglet Forme.

Structure DOM (ordre de la page depuis le 2026-11-24 : décisions d'abord, instruments ensuite) :
- `.panel.panel-jobs-radar`
  - `.jr-header` : surtitre + compteurs, `.jr-title-row` (titre « Scan du radar », ligne du dernier scan, bouton `.jr-refresh`) et `.jr-health` (prochain scan et quota, ou `.is-late` si un scan attendu manque)
  - `<JrCatchUp>` → `.jr-catchup` : bandeau de rattrapage ; « Passer en revue » déplie `.jr-catchup-grid` (cartes `zone="catchup"`), « Écarter sans avis… » ouvre `<JrBulkReview>`
  - `<JrFilterBar>` → `.jr-filterbar` (collant) : badge `🔥 N à décider` global, puces `.jr-chip` (dont l'écart de compétences), compteur filtré, panneau `#jr-filterbar-panel` (attribut `hidden` quand replié) avec `<JrFilterGroup>` score / rôle (7 familles dont « Autre ») / lieu / fraîcheur / statut / tri
  - `.jr-hot-section` : « À décider » (titre de fenêtre, ligne `.jr-since`) → `.jr-hot-grid` de `<JrHotLeadCard>` (12 au plus, puis `.jr-more`) ou `.jr-decide-empty`
  - `<JrApplications>` → `.jr-apps` : en-tête (compteurs + `.jr-apps-badge` des relances), `.jr-apps-stale` (geste groupé), `<JrApplicationRow>` (relance `.jr-app-relance` puis `<JrFollowupBox>`, issues, `<JrAppMenu>`), groupe replié `.jr-apps-undated`
  - `.jr-list-section` → `.jr-list` de `<JrOfferRow>` ou `.jr-empty`
  - `.jr-instruments` : `<JrScanBlock>` (`.jr-scan` : barres des derniers scans + répartition), `<JrSkillGap>`, `<JrCalibrage>`, `<JrCampaign>` (`.jr-camp`, tables `.jr-camp-table` dans `.jr-camp-tablewrap` défilant)
  - `<JrCopyDialog>` (copie à la main, `role="dialog"`) et `<JrToast>`

Route id = `"jobs"`. **Panel Tier 2** (`loadPanel("jobs")`, `TIER2_PANELS`).

## Front — fonctions JS
| Fonction | Rôle | Fichier |
|----------|------|---------|
| `PanelJobsRadar({ data, onNavigate })` | Composant racine : état local `offers[]` (miroir de `window.JOBS_DATA.offers`), visite précédente (`jrOpenVisit`), facettes et filtres persistés dans `localStorage["jr.filters.v1"]` (hors recherche), statut effectif « Tout » tant qu'un filtre d'écart est actif, gestes, en-tête, zones | [panel-jobs-radar.jsx](cockpit/panel-jobs-radar.jsx) |
| `jrOpenVisit(nowMs)` | Lit puis pose `localStorage["jobs-last-visit"]` (ISO) à chaque ouverture de l'onglet ; mémo de 15 s car une même ouverture peut monter le panel deux fois. Le Brief lit la même clé | [panel-jobs-radar.jsx](cockpit/panel-jobs-radar.jsx) |
| `jrPatchJob(id, patch)` / `jrPatchJobs(ids, patch)` | Liste blanche stricte `JR_WRITABLE` puis `PATCH /rest/v1/jobs?id=eq.X` ou `id=in.(…)` ; en-têtes renouvelés par `sb.freshHeaders()` ; Supabase absent ou réponse en erreur → exception (le geste est annulé à l'écran) | [panel-jobs-radar.jsx](cockpit/panel-jobs-radar.jsx) |
| `runGesture` / `undoGesture`, `runBulk` / `undoBulk` | Optimiste → écriture → événement + toast « Annuler » (8 s pour un lot) ; échec → inverse appliqué, aucun événement | [panel-jobs-radar.jsx](cockpit/panel-jobs-radar.jsx) |
| `readOffer` / `markApplied` / `notForMe` / `deadLink` / `setOutcome` / `notApplied` | Gestes de tri et d'issue ; `readOffer` n'ouvre qu'un lien http(s) (`jobsView.safeUrl`) et n'écrit rien | [panel-jobs-radar.jsx](cockpit/panel-jobs-radar.jsx) |
| `followupDone` / `copyFollowup` / `bulkGhost` / `bulkDismiss` | « J'ai relancé » (garde `status === "applied"`), copie du message, « Classer sans réponse » et « Écarter sans avis » en lot | [panel-jobs-radar.jsx](cockpit/panel-jobs-radar.jsx) |
| `prepOffer(offer, zone)` / `jrCopy(text)` | Dossier `jobsView.prepDossier` copié (API presse-papiers, sinon `execCommand`, sinon `<JrCopyDialog>`) ; événement `jobs_prep_copied` | [panel-jobs-radar.jsx](cockpit/panel-jobs-radar.jsx) |
| `refresh()` | Invalide les caches `jobs_*` et `market_skill_gap`, relance `loadPanel("jobs")`, remplace l'état local (remplace l'abonnement temps réel) | [panel-jobs-radar.jsx](cockpit/panel-jobs-radar.jsx) |
| `JrHotLeadCard` / `JrOfferRow` | Carte et ligne ; méta construite par `jrMetaParts` (seulement les éléments connus) ; blocs rendus seulement s'ils ont du contenu ; pastille `JrCompanyMark` | [panel-jobs-radar.jsx](cockpit/panel-jobs-radar.jsx) |
| `JrScoreChip` | Score, tooltip au survol et au focus (`tabIndex`), ligne « Calibrage » = total moins les axes (`jobsView.scoreParts`) | [panel-jobs-radar.jsx](cockpit/panel-jobs-radar.jsx) |
| `JrSalaryEstimate` / `JrSkills` / `JrRubricBlock` | Salaire en k€ (`jobsView.salaryK`), trois colonnes de compétences (`skillsSplit`), rubric | [panel-jobs-radar.jsx](cockpit/panel-jobs-radar.jsx) |
| `JrCatchUp` / `JrBulkReview` | Rattrapage, revue groupée cochée par défaut avec exceptions | [panel-jobs-radar.jsx](cockpit/panel-jobs-radar.jsx) |
| `JrApplications` / `JrApplicationRow` / `JrAppMenu` / `JrFollowupBox` | Zone « Tes candidatures » à partir de `jobsView.applicationBuckets` ; état plié mémorisé (`jr.apps.open.v1`) | [panel-jobs-radar.jsx](cockpit/panel-jobs-radar.jsx) |
| `JrScanBlock` / `JrCampaign` / `JrSkillGap` / `JrCalibrage` | Instruments ; `JrCampaign` appelle `T2.jobs_campaign()` au premier dépliage | [panel-jobs-radar.jsx](cockpit/panel-jobs-radar.jsx) |
| `window.jobsView` | Logique pure, testée par `tests/test_jobs_view.mjs` : zones et fenêtre de décision (`inDecideWindow`, `decideWindowDays`, `newSinceVisit`, `catchUpLeads`), familles et stades (`roleFamily`, `familyKey`, `stageKey`, `stageLabel`, `roleDistribution`), candidatures (`applicationBuckets`, `followupDue`, `isStaleApplication`, `followupMessage`, `recruiterSearchUrl`), santé des scans (`scanHealth`, `scanDayLabel`, `scanLongLabel`), gestes et inverses (`patch*`, `inversePatch`, `applyPatch`, `applyPatchList`), raisons, `prepDossier`, `campaignFunnel`, `safeUrl`, `initials`, `scoreParts`, `salaryK`, `salaryText`, `skillsSplit` | [cockpit/lib/jobs-view.js](cockpit/lib/jobs-view.js) |
| `T2.jobs_all()` | Tout sauf archivé (`or=(status.neq.archived,status.is.null)`, plafond 1000) + 300 archivées les mieux notées ; un échec remonte et sort du cache | [data-loader.js](cockpit/lib/data-loader.js) |
| `T2.jobs_scans_recent()` | 7 derniers scans réels : `scan_date, raw_count, processed_count, hot_leads_count, created_at` et `tendances->quota_remaining` | [data-loader.js](cockpit/lib/data-loader.js) |
| `T2.jobs_verdicts()` | 100 derniers « Pas pour moi » (`user_verdict=eq.down`), pour les objections du dossier | [data-loader.js](cockpit/lib/data-loader.js) |
| `T2.jobs_campaign()` | Bilan : toutes les offres en colonnes minimales et les `usage_events` `jobs_action` / `open`, paginés (`qAll`, ordre stable par id) | [data-loader.js](cockpit/lib/data-loader.js) |
| `transformJobRow(row)` | Ligne → forme du panel ; statut hors liste (« hot », « snoozed », inconnu) → `new` ; `role_category` et `company_stage` gardés bruts, NULL compris | [data-loader.js](cockpit/lib/data-loader.js) |
| `transformJobIntel(intel)` | `salary_estimate` objet ou chaîne (`parseSalaryEstimate`, montants ramenés en k€, texte d'origine en `rationale`), `skills_required` en objets ou chaînes (`on_cv` vrai, faux ou null), `skills_source` ; le logo n'est plus lu | [data-loader.js](cockpit/lib/data-loader.js) |
| `transformJobRubric(rubric)` | Tableau ou objet → `[{axis, text}]` ; clés canoniques, FR et courtes (`s`, `sc`, `i`, `b`, `cap`), `plafond`, `penalties`, `veto`, `note` ; listes jointes par « · » | [data-loader.js](cockpit/lib/data-loader.js) |
| `transformJobScan(scans)` | `{ last, recent }` : compteurs `null` quand absents, jamais de repli sur le stock | [data-loader.js](cockpit/lib/data-loader.js) |
| `loadPanel("jobs")` case | `sb.freshHeaders()` puis `Promise.all` (offres sans rattrapage d'erreur ; scans, écart et verdicts tolérants) ; pose toujours `window.JOBS_DATA = { offers, scan, skillGap, verdicts }` | [data-loader.js](cockpit/lib/data-loader.js) |

## Back — sources de données

| Table | Colonnes lues / écrites | Volumétrie |
|-------|--------------------------|------------|
| `jobs` | **Read** : `select=*` sur les lignes non archivées, plus un échantillon d'archivées. Le front tolère les écarts au contrat constatés en novembre 2026 : `status` (« hot », ramené à `new`), `role_category` (`A`, `B`, `VETO` : famille dérivée de l'intitulé, sinon « Autre » ; NULL reste NULL), `company_stage` (`startup`, `scale-up-tech`, `corp`, `other`), `intel.salary_estimate` écrit en chaîne, `intel.skills_required` en chaînes nues ou en une seule chaîne, `rubric_justif` à clés courtes ou réduit à `veto`, `score_total` jusqu'à 11. `intel.employer_logo` n'est plus lu (hôtes refusés par la CSP). **Write (liste blanche `JR_WRITABLE`)** : `status`, `user_notes`, `user_verdict`, `user_verdict_reason`, `user_verdict_at`, `closed_at`, `applied_at`, `last_followup_at`, `followup_count`, par ligne ou en lot (`id=in.(…)`). « Écarter sans avis » écrit `status='archived'` sans verdict ; « Classer sans réponse » écrit `status='ghosted'`. | 3163 lignes au 2026-11-24, dont 150 non archivées. Triggers : `jobs_updated_at` sur UPDATE ; `jobs_inherit_user_status` sur INSERT (hérite d'une décision utilisateur pour la même `logical_key` : verdict, `archived` à score ≥ 5, candidature et ses issues, `closed_at` ; les auto-archivages de vieillissement exclus, migrations 018, 026, 035, ADR-23, ADR-32, ADR-52). Colonne générée `logical_key` (source unique de la dédup). RLS : lecture et mise à jour réservées à `authenticated` (`sql/028`, `sql/036`). |
| `job_scans` | **Read** : les 7 derniers scans (`scan_date, raw_count, processed_count, hot_leads_count, created_at`, et `tendances->quota_remaining` seulement : la forme de `tendances` varie d'un passage à l'autre). `actions`, `dedup_strict_count`, `signal_cv` ne sont plus lus. **Write** : aucun côté front (routine distante, connecteur MCP Supabase). | Un scan lundi, mercredi et vendredi (13 en 30 jours au 2026-11-21). RLS `authenticated`. |
| `user_profile` | **Read** : `job_pref_rules`, `job_pref_observed` (encart calibrage) ; `target_salary_range` facultative (badge de l'encart salaire, absente en base). **Write** : `job_pref_rules` (upsert, en-têtes renouvelés). | Quelques clés. |
| `market_skill_gap` | **Read** (vue `sql/031`) : bloc « Ce que le marché te reproche ». | Vue. |
| `usage_events` | **Read** (bilan de campagne, à la demande) : `ts` et `payload->>job_id` des événements `jobs_action` dont `payload->>action = 'open'`. | Quelques dizaines de lignes (mesure depuis le 2026-09-24). |

Clé locale : `localStorage["jobs-last-visit"]`, ISO de la dernière ouverture de l'onglet, posée par le panel et lue par le Brief.

## Back — pipelines qui alimentent
- **Routine Claude Code distante** (claude.ai, hors repo GitHub Actions, ADR-19), responsable de :
  1. Fetch JSearch (RapidAPI) 3×/semaine : **10 requêtes/run** (socle 6 + rotation 4 par `jour_de_l_année mod 3`), **18 formulations distinctes** couvrant le cap produit IA *et* le socle pilotage en boîte tech (ADR-50 ; catégorie EM depuis ADR-22 ; liste complète dans la routine : `docs/cowork-routines/jobs-radar.md`), `num_pages=1`, `country=fr`
  2. Dédup **logique** via la colonne générée `logical_key` (= `jobs_logical_key(company, title)`), **sans fenêtre temporelle**, `linkedin_job_id` en repli (ADR-25 + ADR-32)
  3. Scoring 10 points + `rubric_justif` à clés plates par axe. Depuis ADR-50 : `seniority` doit **chiffrer les deux compteurs d'expérience** de l'utilisateur (pilotage et produit) face à l'exigence de la JD ; `calibrage` porte le **bonus +1.5 « boîte tech désirable »** et, pour un rôle de pilotage sans angle IA, le **plafond 6.9** qui le laisse visible sans jamais le faire passer hot lead
  4. **Extraction des skills** : en priorité depuis `job_highlights.Qualifications`/`Responsibilities` (sinon `job_description`) + match au profil (`skill_radar` + `user_profile`) → `intel.skills_required [{ name, on_cv }]` (+ `intel.skills_source`), ADR-20
  5. **Estimation salaire calibrée** : `intel.salary_estimate { min, max, target, currency, basis, rationale }`, bornes lues depuis la JD si publiées (`basis: "published"`) ou inférées du marché (`basis: "inferred"`)
  6. Écriture dans `jobs` (`intel_depth = 'light'`, colonne `is_remote`) et `job_scans` (1 ligne/run) via le connecteur **MCP Supabase** (service_role)

  **Constat du 2026-11-24 (audit)** : depuis octobre, la routine ne tient plus son contrat de données (statut « hot », rangs A/B/VETO en `role_category`, stades hors vocabulaire, salaires et compétences en texte, rubric à clés courtes, scores au-delà de 10) et la base l'accepte parce que les contraintes CHECK ont été élargies hors migration. Le front tolère ces formes ; normaliser le stock et rendre le contrat exécutoire relève d'une migration et d'une mise à jour du prompt live (voir Limitations).

  Pré-filtre **FULLTIME** : les offres non temps-plein (`job_employment_types` ≠ FULLTIME) sont écartées avant dédup/scoring, gardées si le champ est absent (ADR-20). Plus de navigateur ni de session LinkedIn ; couverture élargie (liens « Postuler » parfois Indeed/WTTJ). **Abandonnés vs l'ère Cowork** : intel warm, reco CV (`cv_recommended`/`cv_reason`), détection auto de clôture. Pas de workflow `.github/workflows/jobs-*.yml` : l'orchestration tourne sur claude.ai. Le repo ne contient que :
  - Migration DDL : [jarvis/migrations/008_jobs_radar.sql](jarvis/migrations/008_jobs_radar.sql)
  - Seed mock : [jarvis/seed/jobs_radar_mock.sql](jarvis/seed/jobs_radar_mock.sql) (7 offres + 1 scan pour dev local)
  - README : [README-jobs-radar.md](README-jobs-radar.md)
  - Prompt de la routine (miroir versionné) : [docs/cowork-routines/jobs-radar.md](docs/cowork-routines/jobs-radar.md), éditable via le skill `schedule` / l'outil `RemoteTrigger`
- **Daily pipeline** (main.py) : aucune interaction.
- **Front** : seul writer des colonnes de la liste blanche.

## Appels externes
- **Supabase REST (lecture)** :
  - `GET /rest/v1/jobs?select=*&or=(status.neq.archived,status.is.null)&order=score_total.desc.nullslast&limit=1000`
  - `GET /rest/v1/jobs?select=*&status=eq.archived&order=score_total.desc.nullslast&limit=300`
  - `GET /rest/v1/job_scans?select=scan_date,raw_count,processed_count,hot_leads_count,created_at,quota_remaining:tendances->quota_remaining&order=scan_date.desc&limit=7`
  - `GET /rest/v1/jobs?select=id,title,company,role_category,user_verdict_reason,user_verdict_at&user_verdict=eq.down&order=user_verdict_at.desc.nullslast&limit=100`
  - `GET /rest/v1/market_skill_gap?select=*`
  - À la demande (bilan) : `GET /rest/v1/jobs?select=id,title,role_category,first_seen_date,score_total,status,applied_at&order=first_seen_date.asc,id.asc` et `GET /rest/v1/usage_events?event_type=eq.jobs_action&payload->>action=eq.open&select=ts,job:payload->>job_id&order=ts.asc,id.asc`, paginés par 1000
  - À la demande (filtre d'écart) : `GET /rest/v1/jobs?select=*&id=in.(…)` (`fetchJobsByIds`)
- **Supabase REST (écriture)** : `PATCH /rest/v1/jobs?id=eq.{id}` ou `?id=in.(…)` (liste blanche), `POST /rest/v1/user_profile?on_conflict=key` ; chaque écriture passe d'abord par `sb.freshHeaders()`.
- **Plus de Supabase Realtime** : l'abonnement `jobs_radar_sub` est retiré (la publication `supabase_realtime` ne contient aucune table) ; « Rafraîchir » relit à la demande.
- **Presse-papiers de l'appareil** : dossier « Préparer avec Claude » et message de relance (`navigator.clipboard.writeText`, sinon `document.execCommand("copy")`, sinon copie à la main). Aucun service tiers.
- **Liens sortants** (`target="_blank"`, `rel="noopener noreferrer"`) : annonce (http ou https seulement), recherche du recruteur sur LinkedIn construite à partir du nom de l'employeur encodé.
- **Telemetry** : `jobs_action` (`open`, `status`, `close`, `reopen`, `undo`, `followup`, `followup_copy`, `bulk_ghosted`, `bulk_dismiss`, `not_applied`, `user_notes`, `skill_gap_filter`, `campaign_open`), `jobs_feedback` (une décision « Pas pour moi »), `jobs_prep_copied` (`{job_id, zone, chars, method}`), `profile_field_saved`. Détail : `docs/telemetry.md`.

## Dépendances
- **Onglets in** : sidebar "Jobs Radar" (groupe Business, Ctrl/Cmd+3). Le Brief lit `localStorage["jobs-last-visit"]` pour parler des offres arrivées depuis la dernière visite.
- **Onglets out** : aucun.
- **Pipelines obligatoires** : **la routine Jobs Radar distante** (ADR-19). Sans elle, les tables restent vides et l'onglet le dit.
- **Tier 1 dépendances** : aucune ; `PROFILE_DATA._values` (Tier 1) pour le calibrage et la fourchette cible.
- **Variables d'env / secrets** :
  - Front : clé publishable Supabase + JWT Google OAuth (RLS `authenticated`).
  - Backend (routine distante) : connecteur MCP (service_role), clé RapidAPI dans le prompt de la routine.

## États & edge cases
- **Loading** : `<PanelLoader>` pendant `loadPanel("jobs")`.
- **Lecture des offres en échec** (401 après une veille, coupure réseau) : `loadPanel` rejette, `app.jsx` affiche `PanelError` avec « Réessayer » ; l'échec sort du cache, une visite suivante relit. Les lectures annexes (scans, écart, verdicts) restent tolérantes : l'onglet s'affiche sans elles.
- **Table réellement vide** : `JOBS_DATA` est posé avec `offers: []` ; en-tête + « Le radar n'a encore rien ramené ».
- **Aucun scan, ou ancienne forme de `scan`** : « Aucun scan enregistré pour l'instant » et alerte de retard ; jamais de NaN (hauteur des barres sur `max(1, …)`).
- **Scan en retard** : le dernier créneau lundi, mercredi ou vendredi passé de 4 h (07:00 UTC + marge) n'a pas de ligne `job_scans` → alerte dans l'en-tête.
- **Statut hors liste** (« hot », « snoozed », inconnu) : chargé et traité comme `new` ; un geste écrit ensuite une valeur du contrat.
- **Famille ou stade NULL** : pas d'étiquette ; compte en « Autre » dans le filtre et la répartition.
- **Zone « À décider » vide** : « Rien de nouveau à trier sur les N derniers jours. » ou « Rien à décider avec ces filtres. »
- **Dernière visite inconnue ou illisible** (navigation privée, stockage bloqué) : fenêtre de 7 jours, pas de ligne « Depuis ta dernière visite ».
- **Liste vide après filtres** : `.jr-empty` « Aucune offre avec ces filtres ».
- **Écriture refusée** (session expirée malgré le renouvellement, réseau, Supabase absent en `file://`) : l'inverse est réappliqué, message « Écriture impossible : geste annulé », aucun événement ne part. Vaut aussi pour les notes, la clôture, la relance et les gestes groupés.
- **Annuler après un deuxième geste** : seul le dernier geste est annulable ; son inverse est calculé sur l'état juste avant lui.
- **Presse-papiers refusé** (contexte non sécurisé, permission) : `<JrCopyDialog>` affiche le texte sélectionné pour une copie à la main.
- **Candidature clôturée** : reste dans « Tes candidatures ». **Candidature sans date** : repliée à part, ni relance proposée ni geste groupé.
- **Filtres mémorisés « Candidaté » ou « À postuler »** (versions antérieures) : ramenés à « Actives ».
- **Double-clic sur un geste** : le second clic est ignoré (la ligne triée sort, le second clic toucherait la voisine).
- **Menu ouvert sur une ligne atténuée, ou en bas de liste** : la ligne qui porte le menu passe au-dessus de ses voisines, et ni la liste ni « Tes candidatures » ne rognent les menus (vérifié dans Chrome par `tests/smoke_jobs_panel.mjs`).
- **`intel` null ou vide** : pas de bloc compétences ni salaire ; la carte garde score, méta et gestes.
- **`offer.url` absente ou non http(s)** : « Lire l'annonce » désactivé ; « J'ai postulé » reste possible.
- **Republication d'une offre écartée ou candidatée** : le trigger `jobs_inherit_user_status` hérite de la décision (voir Back).

## Écart de compétences et relance (2026-08-17)

Deux ajouts de la vague 2 de l'audit du 2026-08-15 (ADR-39), tous deux dans
Jobs Radar plutôt que dans un nouvel onglet.

### « Ce que le marché te reproche »

Bloc posé sous le ScanBanner. Il agrège `jobs.intel->skills_required`, que la
routine remplit offre par offre avec un drapeau `on_cv`, et que le front
n'affichait jusqu'ici que carte par carte — soit 2 156 paires dont aucun verdict
n'était tiré. L'agrégat vit dans la vue SQL `market_skill_gap`
([sql/031](sql/031_market_skill_gap.sql)), pas côté client.

Verdict au 2026-08-17 : **Profondeur technique ML / MLOps, absente sur 91 des
93 offres qui l'exigent (98 %)**, loin devant tout le reste.

Cliquer un axe filtre la liste sur ses offres, archivées comprises. Depuis le
2026-11-24, le statut effectif devient « Tout » tant que le filtre d'écart est
actif, sans toucher au filtre de statut mémorisé : l'ancien code forçait ce
filtre à « Tout », et cette valeur survivait aux visites suivantes.
Le filtre d'écart n'est **pas** persisté : c'est une exploration ponctuelle ;
il s'affiche en étiquette retirable dans la barre de filtres. Depuis le
2026-11-24 le bloc est rangé en bas de page, avec les autres instruments.

Ce bloc ne ressuscite pas le groupe Apprentissage. Celui-ci reposait sur un
auto-diagnostic déclaratif (`skill_radar` figé au 2026-04-04) et du contenu
poussé que personne n'ouvrait ; ici c'est le marché qui parle, le calcul existe
déjà, et l'affichage est dans un onglet réellement fréquenté.

### Bouton « Relancer »

Remplacé le 2026-11-24 : la relance n'est plus proposée dans un bandeau
« Actions du jour » mais dans « Tes candidatures », entre 7 et 21 jours sans
nouvelle, avec un message prêt à copier ; elle n'est enregistrée qu'au clic
sur « J'ai relancé » (annulable). Au-delà de 30 jours, « Classer sans réponse ».
Les actions écrites par la routine dans `job_scans.actions` ne sont plus lues
(forme jamais contractuelle). Historique de la version du 2026-08-17 :

Le calcul des candidatures en souffrance existait déjà dans `data-loader.js` ;
le bouton qui les affichait n'avait aucun `onClick`, et 30 candidatures sur 32
attendaient depuis plus de dix jours (la plus ancienne : 2026-04-28).

Trois correctifs indissociables :

1. **Le bouton écrit.** `last_followup_at` + `followup_count`, via la whitelist
   de `patchJobSupabase` — qu'il fallait élargir, sinon le patch était avalé
   en silence. L'offre sort alors de la liste : la file se vide au lieu de
   réafficher éternellement les mêmes lignes.
2. **Le plafond passe de 2 à 6**, trié du plus ancien au plus récent. À 2, une
   file de 30 se serait vidée à deux par jour au mieux.
3. **La date de référence ne ment plus.** L'ancien libellé disait « candidaté
   il y a N j » à partir de `last_seen_date`, qui est la dernière fois que
   JSearch a re-listé l'offre. `applied_at` est désormais horodaté au clic sur
   « Postuler », mais reste **NULL sur les 32 candidatures antérieures** : aucune
   date fiable n'existait et `updated_at` bouge à chaque rescan de la routine
   (vérifié le 2026-08-17 sur l'offre Accor). Pour ces lignes-là, le libellé
   dégrade honnêtement en « vue il y a N j — date de candidature inconnue ».

Le schéma `job_scans.actions` écrit par la routine (`{note, job_id, company,
priority}`) est aussi normalisé vers celui que lit le panel (`{id, kind, label,
cta}`) : les deux divergeaient en silence et les lignes se rendaient **vides**
quand la routine en produisait vraiment.

Statuts de funnel ajoutés : `interview`, `rejected`, `ghosted`
([sql/030](sql/030_jobs_followup.sql)). Trois valeurs, pas un CRM.

## Limitations connues / TODO
- [x] **Mock toujours affiché si tables vides** — résolu le 2026-04-29 (commit `5e83774`) : `data-jobs.js` supprimé, le panel utilise désormais l'état vide légitime quand Supabase ne remonte rien.
- [x] **RLS permissive** — résolu : l'écriture anonyme a été fermée par `sql/028` (ADR-37), la lecture anonyme de `jobs` et `job_scans` par `sql/036` (ADR-53, 2026-10-05). Les deux tables exigent désormais `authenticated`.
- [x] **Toast « ok » trompeur si Supabase est absent** : résolu le 2026-11-24, une écriture impossible lève une erreur et le geste est annulé à l'écran.
- [x] **Pas de rollback sur PATCH échoué** : résolu pour tous les gestes le 2026-11-24 (notes et clôture passent par le même mécanisme que le tri).
- [x] **Bouton « Enrichir l'Intel → » retiré** (2026-05-28) — l'enrichissement intel warm est abandonné (migration vers API structurée).
- [ ] **Échantillon d'archivées** : toutes les offres non archivées sont chargées, mais seulement les 300 archivées les mieux notées ; le filtre « Clôturées » et « Tout » ne voient pas les autres (le filtre d'écart les charge à la demande).
- [ ] **Contrat de la routine non exécutoire** : statut « hot », rangs A/B/VETO, stades hors vocabulaire, salaires et compétences en texte, rubric à clés courtes, scores au-delà de 10, contraintes CHECK élargies hors migration. Le front tolère ; reste à normaliser le stock par migration, restaurer les CHECK du dépôt et faire écrire la routine par une fonction d'ingestion qui valide la forme (action du propriétaire pour le prompt live).
- [ ] **`dedup_strict_count` jamais affiché** : colonne calculée par le scan, présente dans `job_scans`, jamais consommée. Info perdue.
- [x] **Reco CV retirée du front** (2026-05-28) — badge CV, `cv_reason` et bloc « Signal CV » du banner supprimés.
- [x] **`status="to_apply"` jamais écrit par le front** : l'option de filtre « À postuler » est retirée le 2026-11-24 ; la valeur reste traitée comme « à décider » par tolérance.
- [ ] **`rubric_justif` legacy non normalisé en base** : le front reconnaît désormais aussi les clés courtes (`s`, `sc`, `i`, `b`, `cap`), `plafond`, `penalties`, `veto`, `note` et les listes ; la migration du stock reste à faire.
- [x] **Realtime reload sans debounce** : sans objet, l'abonnement est retiré le 2026-11-24 (publication vide) ; « Rafraîchir » relit à la demande.
- [x] **Mutation directe de `window.JOBS_DATA.offers[idx]`** : remplacée par `jobsView.applyPatchList`, qui remplace le tableau sans muter les offres.
- [ ] **Texte de l'annonce non conservé** : `jobs` ne stocke pas la description ; le dossier « Préparer avec Claude » s'appuie sur ce que le radar en a tiré, et une annonce morte ne se relit plus.
- [ ] **Fourchette cible absente** : le badge « dans / hors fourchette » de l'encart salaire attend une clé `target_salary_range` qui n'existe pas en base.
- [ ] **Date de candidature non héritée** : une candidature republiée retombe dans « date inconnue » tant que le trigger `jobs_inherit_user_status` n'hérite pas `applied_at`.

## Dernière MAJ
2026-11-24 (audit, chantier Jobs Radar) : **écran honnête** : les offres au statut « hot » (écrit hors contrat par la routine) se chargent enfin, plus aucune étiquette inventée (« Produit », « Série C »), valeurs hors vocabulaire traduites ou rangées en « Autre » (filtre et répartition compris), blocs de carte vides masqués, salaire écrit en texte lu, compétences non comparées au profil marquées « non évaluées », clés courtes de rubric reconnues. **En-tête** fondé sur le dernier scan réel (date, compteurs sans repli, « Scan du radar »), alerte de retard, 7 derniers scans datés, jamais de NaN. **Retraits** : abonnement temps réel (publication vide), « Snoozer 7 jours » (aucun réveil), filtre « À postuler » (aucun écrivain), logos employeurs (refusés par la CSP, remplacés par une pastille aux initiales), bandeau « Actions du jour ». **Fiabilité** : erreur de lecture visible avec « Réessayer », session renouvelée avant chaque écriture, tous les gestes annulables, filtre d'écart sans effet sur le statut mémorisé, plus de largeur maximale. **Suivi** : relance proposée de J+7 à J+21 avec un message prêt à copier, « Classer sans réponse » au-delà de 30 jours, « en cours » limité aux candidatures récentes et aux entretiens. **Nouveautés** : zone « À décider » élargie à la dernière visite et rattrapage des hot leads plus anciens, « Préparer avec Claude », bilan de campagne. Page réordonnée (décisions avant instruments) ; noms globaux préfixés (l'ancien `CAT_LABEL` écrasait celui de l'onglet Forme). Deux lignes de cette spec ne publient plus de détails personnels.
2026-11-24 : nouveau raccourci Ctrl/Cmd+3 vers l'onglet (liste des raccourcis 1 à 8 refaite après le retrait des onglets Jarvis et Opportunités, ADR-57 et ADR-58). Retrait des lignes « Weekly pipeline » et « Jarvis (local) » et des deux TODO sur l'assistant local (renvoi « Demander à Jarvis », indexation RAG), sans objet depuis son retrait.
2026-09-24 — **Zone « Tes candidatures » (ADR-52)** : les candidatures quittent la liste dense pour une section repliable qui pose l'issue en un clic (entretien / refus / sans réponse — statuts ouverts par `sql/030`, jamais écrits jusqu'ici) et corrige les faux positifs (« Pas candidaté en fait »). Les 30 candidatures d'avant le 2026-08-17 (sans date de candidature) y sont repliées ; aucune donnée corrigée automatiquement. Les relances d'« Actions du jour » ne portent plus que sur les candidatures datées. En-tête : « N à décider · N candidatures en cours ». L'option de filtre « Candidaté » disparaît.
2026-09-24 — **Lire ≠ postuler, tri en un geste (ADR-52)** : « Postuler sur LinkedIn » était le seul moyen de lire l'annonce et marquait l'offre `applied` — le statut voulait dire « ouvert ». Remplacé par « Lire l'annonce » (aucune écriture) + « J'ai postulé ». Le vote 👍/👎 et « Archiver » cèdent la place à « Pas pour moi » : trois raisons à un clic + précision libre, ou « Lien mort » (clôture, pas un avis). Toast « Annuler » 5 s, rollback local si l'écriture échoue. La zone du haut devient « À décider » : hot leads non triés entrés depuis moins de 7 jours (8 cartes au lieu de 82 le 2026-09-24). Logique pure dans `cockpit/lib/jobs-view.js`, testée par `tests/test_jobs_view.mjs` ; smoke de rendu `tests/smoke_jobs_panel.mjs`.
2026-09-24 — **Les issues de candidature survivent aux republications (ADR-52)** : le trigger `jobs_inherit_user_status` hérite désormais `interview`, `rejected` et `ghosted` comme `applied` — sans péremption, jamais forcés en `archived` par une clôture. Migration `sql/035_jobs_inherit_outcomes.sql`, vérifiée par un bloc `DO` qui lève son verdict. Prépare la zone « Tes candidatures ».
2026-08-27 — **Le pilotage devient une cible de premier rang (ADR-50)** : sur 60 jours, `produit` sortait 77 offres en `new` quand `pgm` en sortait 12, `em` 3 et `pjm` **0** — le pilotage était collecté puis systématiquement enterré, et alimenté par du conseil et de l'industrie (Safran, Capgemini, Wavestone, Accenture) plutôt que par des boîtes tech. Sourcing porté à **10 requêtes/run / 18 distinctes** (les variantes `in France` remplacées par leurs variantes Paris, validées contre JSearch avant écriture) ; rubric refondue — deux rangs de rôles cibles, bonus **+1.5 « boîte tech désirable »**, **plafond 6.9** pour un pilotage sans angle IA, `score_seniority` sur deux compteurs, pénalité TPM relue sur la substance. Le feed devrait donc faire remonter du PgM/TPM/CoS en scale-up et GAFAM en bande **Moyen (5-7)**, les hot leads restant réservés aux rôles à angle IA. **Aucun re-scoring du stock** : la routine ne re-score jamais une offre connue et `jobs` ne stocke pas la description de l'annonce.
2026-06-26 — **Filtre « fraîcheur » + tri « récence » réparés (base = entrée radar)** : la fraîcheur se mesurait sur `posted_date` (date de publication LinkedIn, antidatée et NULL ~30 % du temps) — le filtre « < 7j » ne remontait qu'1 offre sur 158 actives. Bascule sur `first_seen_date` (date d'entrée dans le radar, jamais NULL) : nouveau champ `seen_days_ago` dans `transformJobRow`, `posted_days_ago` devient strict (NULL si pas de date LinkedIn) et n'alimente plus que l'affichage secondaire « publiée il y a Yj ». Âge affiché « Repérée il y a Xj ». Borne « < 7j » gardée stricte. Iso-archi (pas d'ADR). NB : le symptôme dominant était la **panne du fetch JSearch** (`raw_count` 110→0 depuis le 21/06, cf. ADR-21) — hors périmètre front.
2026-05-31 — **Barre de filtres collante + filtre fraîcheur + persistance** : les filtres remontent dans un bandeau collant (étiquettes des filtres actifs + dépliage à la demande), un nouveau filtre « fraîcheur » isole les offres de moins de 24 h / moins d'une semaine, et les réglages sont mémorisés entre visites (hors recherche). Iso-archi (pas d'ADR).
2026-05-31 — **Trigger d'héritage de statut corrigé (ADR-23)** : `jobs_inherit_user_status` n'hérite plus que des décisions utilisateur (snooze, verdict 👎, ou archived à score ≥ 5) ; les archivages automatiques (score < 5) n'enterrent plus une offre re-scorée à la hausse lors d'une republication (cas AI6 « Head of Delivery » re-scoré 9.5 puis re-archivé à tort). Migration `sql/018_jobs_inherit_status_userdriven.sql`.
2026-05-31 — **Filtres appliqués au hero « hot leads »** : le bloc hot leads (offres ≥ 7) suit désormais les filtres catégorie/lieu/statut/score/recherche (avant : toujours toutes catégories) et se masque s'il ne reste aucune offre correspondante. Compteur « hot leads » du header gardé global. Fix UX iso-archi (pas d'ADR).
2026-05-31 — **Engagement Manager = rôle cible (ADR-22)** : la routine suit désormais les postes d'engagement / delivery / transformation manager en boîte tech/produit/IA crédible — 2 requêtes ajoutées, scoring qui ne les pénalise plus comme du « RUN », nouvelle catégorie « EM » (filtre + répartition du scan banner). Exclusion conseil/ESN inchangée. Migration `sql/017_jobs_em_category.sql`. Voir ADR-22.
2026-05-29 : **réorientation IA (ADR-21)** : routine passe à 8 requêtes-rôles (+ `AI product manager`, `AI program manager`, `head of AI product`, `generative AI product manager`) ; ÉTAPE 3 « Roles cibles »/« Secteurs chauds » réorientées IA ; `user_profile.job_pref_rules` créée en base (règles de recherche de l'utilisateur : cap IA, type de contrat, plancher de rémunération, exclusions). Prompt live mis à jour via `RemoteTrigger`. Voir ADR-21.
2026-05-28 — **Jobs Radar v2.1 (ADR-20)** : exploitation des champs JSearch — filtre FULLTIME pré-scoring, skills extraits en priorité de `job_highlights` (provenance `intel.skills_source`), nouvelle colonne `is_remote` (badge « Remote » + filtre lieu), logo employeur (`intel.employer_logo`). Migration `sql/016_jobs_is_remote.sql`. Front : carte (logo + badge Remote), filtre lieu, label « d'après l'annonce » sur les skills.
2026-05-28 — **réconciliation back/routine (le « plan 2 »)** : le moteur est désormais une **routine Claude Code distante** (JSearch + Sonnet 4.6 + connecteur MCP Supabase, 4×/sem — ADR-19) en remplacement de l'agent Cowork LinkedIn. MAJ Finalité + sections back (pipeline, écriture via MCP, `intel_depth` none/light, `closed_at` front-only) + suppression des mentions intel warm / reco CV / détection auto de clôture. Routine activée (`enabled: true`) après test concluant. Voir ADR-19 + docs/cowork-routines/jobs-radar.md.
2026-05-28 — refonte carte (fiche éditoriale) : bloc skills attendus « tu as déjà » / « à acquérir » (`intel.skills_required[{name,on_cv}]`, normalisé dans `transformJobIntel`) ; abandon de l'intel warm (signaux boîte/lead/réseau/angle/SAFe) et de la reco CV (badge CV, `cv_reason`, bloc « Signal CV » du banner → 3 colonnes). Les sections back/routine seront réconciliées au plan 2 (migration API structurée). Voir docs/superpowers/plans/2026-05-27-jobs-radar-front-card.md.
2026-05-27 — fiabilisation Tier 1 : bouton « Marquer clôturée »/« Rouvrir » (le front écrit `closed_at`, ADR-18) ; affichage de l'axe `calibrage` dans la rubric. Côté routine (v3.2, hors repo) : schéma `rubric_justif` figé, passe de clôture re-priorisée, fenêtre de scan dynamique. Voir docs/superpowers/plans/2026-05-27-jobs-radar-routine-hardening.md.
2026-05-21 — masquage des offres clôturées : colonne `closed_at` (migration 015) posée par Cowork, masquage front + filtre « Clôturées » + compteur. Voir docs/superpowers/plans/2026-05-21-jobs-radar-closed-offers.md.
2026-05-21 — redesign UI de vote : popover multi-sélection des raisons + alignement sur les tokens du thème (fix contraste du champ custom). Voir docs/superpowers/plans/2026-05-21-jobs-radar-vote-ui-redesign.md.
2026-05-21 — encart calibrage (Lot 2) : profil de préférences éditable (job_pref_rules) + observé (job_pref_observed) en haut du Jobs Radar.
2026-05-21 — ajout du vote 👍/👎 + raison (calibrage par feedback, Lot 1). Colonnes user_verdict* + héritage 180j (migration 014, sql/014_jobs_feedback.sql). Event jobs_feedback. Voir docs/superpowers/plans/2026-05-21-jobs-radar-calibrage-feedback.md.
2026-05-12 — fix crash React "Objects are not valid as a React child (keys {max, just, score})". Cause : la routine Cowork upstream a fait dériver `rubric_justif` vers 17 formes distinctes en DB (formes courtes `sen/sec/imp`, FR `seniorite/secteur`, single-line `redflag/reason/note/gap/reject`, structurée `{max, just, score}` par axe, hybride `{total, reason, verdict}`, etc.). Le code initial faisait `text: rubric.seniority || ""` — quand `rubric.seniority` est devenu un objet `{max, just, score}`, il était assigné tel quel à `r.text` et React crashait au render. Refonte de `transformJobRubric` en normalizer défensif qui aplatit toutes les formes vers `[{axis: string, text: string}]` strictement (extraction `just/justification/reason/note` + préfixe `score/max` quand dispo). Garde anti-crash en ceinture-bretelles : `safeRubricText()` coerce tout au render dans `RubricBlock` + `OfferRow`. Validé sur les 17 formes observées (+ edge cases null/undefined/array). À surveiller : aligner la routine Cowork sur une forme stable et documentée pour ne plus dépendre de cette normalisation.
2026-05-01 — sync spec ↔ code après audit : retire les mentions du mock `data-jobs.js` (Dépendances, États & edge cases, Limitations) — le fichier a été supprimé le 2026-04-29 (commit `5e83774`), `data-loader.js` n'initialise plus `JOBS_DATA` en fallback. Le panel affiche désormais un état vide légitime quand Supabase ne remonte rien.
2026-04-30 — fix "offres archivées qui réapparaissent le lendemain". Cause : LinkedIn republie certaines offres avec un nouveau `linkedin_job_id` tous les 1-3 jours, donc la dédup unique sur cette clé ne tient pas. Ajout d'un trigger Postgres `BEFORE INSERT` (`jobs_inherit_user_status`, migration `sql/013_jobs_inherit_status.sql`) qui hérite du `status` archived (≤30j) ou snoozed (≤7j) et des `user_notes` quand une paire `(lower(trim(title)), lower(trim(company)))` matche une ligne précédente.
2026-04-26 — tooltip CSS custom au hover du `(i)` (au lieu du `title=` natif lent et non stylable). Affiche source + rationale sur fond `--tx`, flèche pointant vers le bouton, 300px max. Pattern réutilisé depuis `.jr-score-tip`.
2026-04-26 — encart "Salaire estimé pour toi" : refonte UX sur retour user. Code couleur orange brand-tint en mode neutral (au lieu d'un gris discret) pour que le chiffre ressorte. Le `rationale` part dans un tooltip natif via un bouton `(i)` au lieu d'un paragraphe — encart 2x plus compact. Backfill manuel de 30 hot leads existants en DB via UPDATE jsonb_set (la routine Cowork V3.1 ne re-traite pas le stock historique).
2026-04-26 — ajout encart "Salaire estimé pour toi" sur les hot leads. Nouveau composant `<SalaryEstimate>` consomme `intel.salary_estimate` (alimenté par l'Étape 4.5 de la routine Cowork versionnée dans [docs/cowork-routines/jobs-radar.md](docs/cowork-routines/jobs-radar.md)). Lit `user_profile.target_salary_range` pour basculer le badge in/out. Mock data-jobs.js enrichi sur les 3 hot leads.
2026-04-24 — réécriture Parcours utilisateur en vocabulaire produit.
2026-04-24 — réécriture Fonctionnalités en vocabulaire produit.
2026-04-24 — rétro-doc depuis code réel — commit `c456ac9` (feature shippée le `1bd0fb0`)
