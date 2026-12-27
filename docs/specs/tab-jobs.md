# Jobs

> Les offres d'emploi ramenées et notées par un scan trois fois par semaine : lesquelles trancher, ce que vaut chacune, où en sont tes candidatures.

## Scope
pro

## Finalité fonctionnelle
Répondre à deux questions, dans cet ordre : quelles offres dois-je trancher, et que vaut celle-ci ? Un radar automatisé (une routine distante, le lundi, le mercredi et le vendredi matin) cherche des offres à temps plein, les note et tire de chaque annonce les compétences attendues et une estimation de salaire. L'onglet montre d'abord ce qui attend une décision ; le reste se consulte. Lire une annonce n'est pas postuler (ADR-52) : seul un geste explicite change l'état d'une offre, et il s'annule. L'écran ne dit que ce qu'il sait : ni étiquette inventée, ni valeur absente.

## Parcours utilisateur
1. À l'ouverture (navigation, ou Ctrl+3), la phrase sous le titre dit combien d'offres attendent une décision, combien ne sont que des doublons et combien sont ouvertes. Dessous, plus discrète, la date du dernier scan et celle du prochain, ou le nombre de nouvelles offres depuis la dernière visite.
2. Lecture des offres à trancher, la mieux notée d'abord : le score, le poste, l'employeur, le salaire, et le délai avant qu'elle sorte de la liste (« sort dans 3 j »), en gras à trois jours ou moins. Un poste déjà traité sous une autre annonce vient en dernier et le dit à la place du délai (« déjà postulé »).
3. Toucher une offre ouvre sa fiche : à droite sur un grand écran, où la première est déjà ouverte ; par-dessus la liste, en pleine hauteur, sur le téléphone fermé ou tenu ouvert en hauteur. L'en-tête dit alors la place de l'offre (« 2 sur 3, à trancher »), puis la nomme dès que son titre a défilé.
4. Lecture de la fiche : le score en grand, le bandeau (pour toi, fourchette, publiée) et le résumé. « Lire l'annonce » ouvre l'annonce, « Préparer avec Claude » copie un dossier. Dessous, les raisons du score, les compétences attendues, le salaire comparé à celui des autres offres et les candidatures déjà parties chez le même employeur.
5. Décision au pied de la fiche, toujours visible : « J'ai postulé », ou « Pas pour moi », qui demande pourquoi. Une offre déjà traitée propose à la place de la remettre à trancher ou de la rouvrir ; un doublon, de l'écarter. L'offre suivante prend la place, et « Annuler » reste quelques secondes au-dessus des boutons, ou jusqu'au geste suivant, même si on ouvre une autre offre ; si on ferme la fiche ou qu'on change d'onglet, il passe en bas de l'écran. Sur le téléphone, une flèche mène à l'offre suivante sans rien décider.
6. Sous les offres, l'instrument dit ce qui attend encore. « Non tranchées » ouvre la revue des offres bien notées sorties de la liste sans décision : une par une, ou écartées en lot. La case des candidatures (à relancer, sinon sans nouvelle, sinon en cours) mène à « Tes candidatures ».
7. Plus bas, les offres moins bien notées (sous 7), puis « Tes candidatures » et l'archive, repliées.
8. « Filtrer » déplie la recherche et les choix de score, de rôle, de lieu, de date, de statut et de tri ; la liste suit chaque lettre et chaque choix. Une fois ce panneau replié, chaque filtre actif reste affiché et se retire d'un geste ; « Tout effacer » les retire ensemble.
9. Toucher la date du scan, ou « Le radar » en bas de liste, ouvre la page du radar : les derniers scans, les compétences que le marché te reproche, les rôles, tes règles et le bilan de campagne. Toucher une compétence ou un rôle montre ses offres dans la liste.

## Fonctionnalités
- **Phrase d'état** : « 3 offres à trancher, 2 doublons, 90 ouvertes », ou « Rien à trancher » ; avec un filtre, « 10 offres sur 90 ». La date du scan vient du dernier passage réel ; quand un passage prévu n'a rien écrit, la ligne le dit (« Scan en retard, rien depuis mercredi »). « Rafraîchir » relit les offres.
- **Offres à trancher** : les offres notées 7 et plus, sans décision, repérées depuis la dernière visite, et sur sept jours au moins : une offre arrivée pendant une absence ne disparaît pas avant d'avoir été vue, et la visite d'avant compte jusqu'à minuit, même si l'onglet est rouvert dans la journée. Le mot « nouvelle » marque celles arrivées depuis, sauf si elles le sont toutes. Douze d'abord, la suite à la demande.
- **Déjà traité sous une autre annonce** : le même poste, republié ou recopié ailleurs, dit « déjà postulé » ou « déjà écarté » dans la liste. Ce n'est plus une décision : il passe après les offres neuves, se compte à part et ne s'ouvre pas d'office s'il en reste une. Sa fiche mène à la candidature ou à l'autre annonce, et « Écarter le doublon », au pied, le range sans en faire un avis.
- **Fiche d'une offre** : seulement les blocs qui ont du contenu. Le score est détaillé critère par critère (séniorité, secteur, impact, bonus, calibrage), avec les points et ce que disent l'annonce et le profil ; bonus et calibrage donnent une ligne par ajustement. Quand le radar n'a pas gardé le détail d'une note, la fiche le dit et renvoie à l'annonce. Le résumé ne redit ni le poste ni l'employeur, qui sont au-dessus.
- **Les mots du radar** : dans le résumé, les raisons et les compétences, l'écran rend les accents oubliés, dit en clair les codes et les signes de la routine (« rang A », le pilotage ; « = ») et s'adresse au lecteur (« ton métier »). Il ne corrige que ce qui n'a qu'une lecture ; le texte enregistré ne change pas.
- **Même employeur** : la fiche dit combien de candidatures sont déjà parties chez lui, même si son nom est écrit autrement, et les liste, la plus récente d'abord. Un poste republié ne compte qu'une fois. En ouvrir une garde un retour vers l'offre de départ.
- **Compétences attendues** : une check-list, acquises d'abord, puis à acquérir, puis celles que le radar a citées sans les comparer au profil.
- **Salaires comparés** : une fourchette publiée dans l'annonce prime sur l'estimation du radar ; si l'estimation en sort, la liste montre la fourchette et la fiche le dit. Dès que trois fourchettes en euros se comparent, l'offre ouverte se range parmi celles à trancher, doublons exceptés : huit lignes au plus, de la mieux payée à la moins payée, avec un trait sur l'estimation pour toi. Le titre donne la conclusion (« 2e salaire sur 5 offres comparées »). Survoler ou toucher une ligne donne la fourchette et le poste.
- **« J'ai postulé » et « Pas pour moi »** : un geste, et l'offre suivante arrive. « Pas pour moi » propose trois raisons (pas crédible pour moi, trop junior, boîte ou secteur), et une précision facultative, qui part avec la raison ou suffit seule ; elles nourrissent le recalibrage du radar. « Lien mort ou offre fermée » clôture l'offre sans compter comme un avis. Postuler à une offre écartée efface l'avis et sa raison.
- **Annuler** : tous les gestes s'annulent, y compris les gestes en lot. Un lot ne touche pas une offre dont l'état a changé entre-temps sur un autre appareil : le message dit combien ont été laissées. Si l'enregistrement échoue, l'offre reprend son état d'avant, le texte saisi revient et l'écran le dit ; si on est déjà passé à autre chose, « Revoir » ramène à l'offre. Une annulation qui échoue se retente (« Réessayer »). Un double toucher n'agit jamais sur l'offre suivante.
- **Saisies gardées** : une raison, une note, un message de relance ou des règles commencés restent sur l'appareil jusqu'à ce qu'on les enregistre ou qu'on y renonce, même après un autre onglet ou un rechargement ; deux mois au plus. Si la note ou les règles ont changé ailleurs entre-temps, la version enregistrée s'affiche au-dessus de la saisie, avec un avertissement.
- **Préparer avec Claude** : copie un dossier prêt à coller (poste, score et raisons, compétences, salaire, autres postes et candidatures chez l'employeur, objections déjà formulées, note, consignes). Rien n'est envoyé à un service. Si le navigateur refuse la copie, le texte s'affiche, déjà sélectionné.
- **Non tranchées** : les offres notées 7 et plus sorties de la liste sans décision, comptées sans alarme. « Écarter en lot » les coche toutes, on décoche celles à garder ; les autres partent à l'archive sans avis, donc sans fausser le recalibrage du radar.
- **Tes candidatures** : à relancer, en cours, sans nouvelle depuis plus de 30 jours, terminées, puis celles sans date de candidature, situées par le jour où le radar les a vues. Sur un grand écran, la case qui les annonce ouvre aussi la première. La fiche pose l'issue d'un geste (entretien, refus, sans réponse), et la retoucher la retire. « Je n'ai pas postulé » corrige une erreur et envoie l'offre à l'archive ; « Classer sans réponse » range en lot les candidatures muettes.
- **Relance** : proposée entre 7 et 21 jours sans nouvelle, deux fois au plus ; c'est la seule case de l'instrument qui s'allume. Un message à adapter, la recherche du recruteur, puis « J'ai relancé », qui remet l'attente à zéro. En dehors de ces dates, « Relancer » l'ouvre depuis la fiche.
- **Notes, clôture, archive** : une note par offre ; ce que le radar y inscrit pour lui-même reste hors de l'écran et du dossier. « Marquer clôturée » range une offre fermée, sans compter comme un avis. L'archive réunit les offres écartées ou clôturées. Chaque fiche dit qui a sorti l'offre (« écartée », « clôturée », « retirée par le radar », « archivée sans avis »), quand et pourquoi ; « Remettre à trancher » ou « Rouvrir » la ramène.
- **Filtres** : la recherche ignore les accents et la casse ; plusieurs mots se cherchent dans l'intitulé et l'employeur, dans n'importe quel ordre, et la phrase telle quelle dans le résumé aussi. Au doigt, tant qu'un mot est tapé, seuls les choix déjà faits restent sous la recherche. Dès qu'un filtre est posé, une seule liste réunit les résultats. Rôle, lieu et recherche valent aussi pour l'archive ; score, statut et date, pour les résultats seulement. Un filtre ne cache jamais une candidature ni une relance à faire ; seule la recherche trie les candidatures affichées. Les réglages sont gardés d'une visite à l'autre ; la recherche, dix minutes.
- **Derniers scans** : les offres lues, retenues et notées 7 et plus au dernier passage, celles retenues aux sept derniers, et ce qui reste du quota de recherches du mois, quand il est connu.
- **Ce que le marché te reproche** : les cinq compétences qui manquent le plus souvent, sur les annonces qui les exigent. En toucher une montre ses offres, écartées comprises, sans changer les filtres gardés ; si leur lecture échoue, l'écran le dit et propose de réessayer.
- **Offres ouvertes par rôle** : le nombre d'offres de chaque famille. Sans rôle donné par le radar, l'intitulé range l'offre. En toucher une montre ses offres, avec ce seul filtre ; la retoucher le retire.
- **Tes règles** : ce que tu cherches et ce que tu évites, relu par le prochain scan. « Modifier » part de la dernière version enregistrée, même écrite depuis un autre appareil. Dessous, ce que le radar a déduit des « Pas pour moi », en lecture seule.
- **Bilan de campagne** : lu à la demande, de l'offre vue à la réponse, par mois et par famille de rôle. Il dit aussi ce qui n'est pas mesuré.
- **Clavier** : J et K passent d'une offre à l'autre, les flèches parcourent la liste, O ouvre l'annonce, X demande la raison d'un « Pas pour moi ».
- **Plier ou déplier l'iPhone** : l'offre ouverte, la saisie en cours et la place dans la page restent les mêmes.
- **Décisions qui durent** : une offre tranchée ne revient pas en rouvrant l'onglet. Republiée, elle garde sa décision et ne revient pas comme nouvelle.

## Front : structure UI
Fichiers : [cockpit/panel-jobs-radar.jsx](../../cockpit/panel-jobs-radar.jsx) (état, gestes, rendu), [cockpit/lib/jobs-view.js](../../cockpit/lib/jobs-view.js) (logique pure, `window.jobsView`), [cockpit/styles-jobs-radar.css](../../cockpit/styles-jobs-radar.css) (préfixe `jr-`). Route `"jobs"`, onglet de second rang (`TIER2_PANELS`).

`Split` de la boîte à outils : la liste sur la tôle, le détail sur la fiche. À partir de 800 px de zone utile les deux sont côte à côte ; en dessous, le détail s'ouvre dans une fenêtre, pleine hauteur sur un téléphone, dont l'en-tête nomme l'offre une fois son titre défilé (`.jr-passed`). Le détail est un seul élément, porté de l'un à l'autre.

| Zone | Matière | Contenu |
|---|---|---|
| Liste | tôle, instrument en verre (`.jr-dial`) | `Head` et `.jr-scan`, `Filters`, filtres actifs quand le panneau est replié, offres à trancher (`OfferStrip`), instrument (deux cases au plus), « Moins bien notées » (`OfferRow`), `#jr-candidatures`, archive, « Le radar » |
| Revue | tôle | « Non tranchées », à la place des sections de la liste |
| Détail | fiche | `Offer` (conteneur `jr-fiche`, qui se mesure lui-même), ou `Radar` |
| Pied du détail | fiche | `.jr-said` (dernier geste, « Annuler ») puis, selon l'état : la décision ou `WhyNot` ; les issues d'une candidature (`.jr-outcomes`) ; pour une offre traitée ou un doublon, le geste qui en découle et « J'ai postulé » en discret ; en fenêtre, « Offre suivante » (`.jr-next`) |
| Fenêtres | tôle | `Batch` (lot coché), `ManualCopy` |

- Un seul bouton plein par écran : le geste qui découle de l'état de l'offre, l'issue active, « Enregistrer » quand on modifie ses règles, ou la validation d'un lot.
- Une offre s'ouvre par sa zone (`decide`, `catchup`, `list`, `applications`, `archive`) : après un geste, la suivante de la même zone prend la place.
- Les saisies (raison, note, relance, règles) vivent dans l'état de l'onglet (`drafts`) et, dès la première lettre, sur l'appareil (`UI.drafts`) ; note et règles avec le texte dont elles partent, que `UI.drafts.follow` compare à celui de la base. Toucher la fiche ouverte d'office la choisit : plier le téléphone ne perd ni le texte, ni l'offre.

## Front : fonctions JS

| Fonction | Rôle | Fichier |
|----------|------|---------|
| `PanelJobsRadar()` | L'onglet : lit `window.JOBS_DATA` à chaque rendu ; zones, offre ouverte, gestes | panel-jobs-radar.jsx |
| `writeJobs(ids, patch)` | Liste blanche `WRITABLE`, puis `sb.write` : base absente, refus ou aucune ligne touchée, exception. Pose ensuite le geste sur les offres lues et oublie les lectures `jobs_*` du chargeur, qui ramèneraient une offre écartée | panel-jobs-radar.jsx |
| `run(targets, patch, …)`, `undo(…)`, `act(o, patch, …)` | Montré à l'écran, écrit, puis événement et « Annuler » (6 s, 8 s pour un lot, une seule fois) ; un échec retire le geste, rend le texte saisi, et aucun événement ne part. Un lot s'écrit avant de se montrer ; son annulation part en une requête par état d'avant, et seul ce qui a échoué se reprend. `act` ouvre l'offre suivante | panel-jobs-radar.jsx |
| `arm(fn)`, `once(fn)` | Le second toucher d'un double toucher (moins de 450 ms) n'agit pas sur ce qui vient d'arriver sous le doigt ; au clavier, aucun délai | panel-jobs-radar.jsx |
| `focusOn(css, block)`, `setDraft(key, value, css, block)` | Où va le focus quand le bouton touché disparaît ; ouvre, garde ou ferme une saisie | panel-jobs-radar.jsx |
| `markApplied`, `notForMe`, `deadLink`, `setOutcome`, `notApplied`, `followupDone`, `saveNotes`, `closeJob`, `reopenJob`, `dismiss`, `bulk` | Les gestes | panel-jobs-radar.jsx |
| `prepOffer(o, zone)`, `copyFollowup(o, text)` | Le dossier et le message de relance, copiés par `UI.clip` (presse-papiers, sinon ancienne commande), sinon montrés par `ManualCopy` | panel-jobs-radar.jsx |
| `openVisit(nowMs)` | Date `localStorage["jobs-last-visit"]` à chaque ouverture et garde la visite d'avant jusqu'à minuit (`jr.visit.v1`, relue par le Brief avec le même `storedVisit`) | panel-jobs-radar.jsx |
| `patchJobs(ids, patch)`, `loadedOffers()`, `sending` | `sending` : les gestes en route, montrés par-dessus les offres lues. Une relecture finie avant eux ne les défait pas ; un refus de la base n'emporte que le sien | panel-jobs-radar.jsx |
| `pilotCounts(offers, prev, now)` | Les mêmes comptes pour le Brief et le voyant de la navigation, sans ouvrir l'onglet | lib/jobs-view.js |
| `refresh()`, `exploreGap(axe, ids)`, `fetchGap(…)`, `exploreRole(id)`, `visit(o)`, `toggleCampaign(on)`, `loadCampaign()` | Relire, montrer les offres d'un écart ou d'un rôle, ouvrir l'autre annonce d'un poste (`fetchJobsByIds` lit celles qui ne sont pas chargées), lire le bilan | panel-jobs-radar.jsx |
| `Ladder`, `Pay`, `Followup`, `OfferState`, `JrCalibrage`, `Campaign` | Blocs de la fiche et de la page du radar | panel-jobs-radar.jsx |
| `zones(offers, …)`, `headCounts(…)`, `isDouble(…)` | Ce que montre chaque zone selon les filtres, doublons en dernier ; compteurs de l'en-tête, sans filtre, doublons à part | lib/jobs-view.js |
| `whyRows`, `pitchOf`, `skillName`, `leaveLabel`, `plain` | Raisons du score, résumé sans redite, compétence, délai, textes nettoyés. `french` y rend les accents (liste fermée, `ACCENTED`), les codes et le tutoiement | lib/jobs-view.js |
| `payOf`, `payBeyond`, `payLadder` | Rémunération où qu'elle soit écrite, celle de l'annonce d'abord ; l'estimation en sort-elle ; fourchettes comparées | lib/jobs-view.js |
| `companyOf`, `sentToSame`, `decidedRoles`, `twinOf`, `fateOf`, `noteParts` | Même employeur, même poste sous une autre annonce (offres chargées et derniers refus), qui a sorti une offre de la liste, marques du radar dans la note | lib/jobs-view.js |
| `decideWindowDays`, `catchUpLeads`, `applicationBuckets`, `followupDue`, `isStaleApplication`, `scanHealth` | Fenêtre de décision, candidatures, retard d'un scan | lib/jobs-view.js |
| `patch*`, `inversePatch`, `applyPatchList`, `composeReason` | Écriture de chaque geste et son inverse ; raison sérialisée, relue par la routine | lib/jobs-view.js |
| `prepDossier`, `campaignFunnel` | Dossier « Préparer avec Claude », bilan de campagne | lib/jobs-view.js |
| `T2.jobs_all`, `jobs_scans_recent`, `jobs_verdicts`, `jobs_campaign`, `market_skill_gap` | Lectures ; un échec sort du cache | lib/data-loader.js |
| `loadProfile(fresh)`, `saveProfileField(key, value)` | Le profil relu et la règle écrite, par les mêmes fonctions que [Mon profil](tab-profile.md) | lib/data-loader.js |
| `transformJobRow`, `transformJobIntel`, `transformJobRubric`, `transformJobScan` | Lignes de la base vers la forme de l'onglet, écarts au contrat tolérés | lib/data-loader.js |

Tests : [tests/test_jobs_view.mjs](../../tests/test_jobs_view.mjs) (logique pure et chargement), [tests/smoke_jobs_panel.mjs](../../tests/smoke_jobs_panel.mjs) (les vrais panneaux de Jobs et de Mon profil, maniés avec des données inventées, puis la mise en page de Jobs mesurée dans Chrome à trois tailles ; à lancer à la main, hors CI).

## Back : sources de données

| Table | Colonnes lues et écrites | Volumétrie |
|-------|--------------------------|------------|
| `jobs` | **Lues** : toutes. Le front tolère les écarts au contrat : `status` hors liste (« hot », « snoozed ») ramené à `new` ; `role_category` hors liste (`A`, `B`, `VETO`), famille déduite de l'intitulé, sinon « Produit » (`B`) ou « Autre » ; `company_stage` hors liste traduit si possible ; `intel.salary_estimate` et `intel.skills_required` en texte ; `rubric_justif` à clés courtes ou réduit à `veto` ; `score_total` jusqu'à 11. **Écrites** (liste blanche `WRITABLE`) : `status`, `user_notes`, `user_verdict`, `user_verdict_reason`, `user_verdict_at`, `closed_at`, `applied_at`, `last_followup_at`, `followup_count` | 3163 lignes au 2026-11-24, dont 150 non archivées |
| `job_scans` | `scan_date, raw_count, processed_count, hot_leads_count`, et `quota_remaining`, à la racine de `tendances` ou sous `fetch` selon les passages | les 7 derniers scans |
| `user_profile` | **Lues** : `job_pref_rules`, `job_pref_observed`, `target_salary_range` (facultative). **Écrite** : `job_pref_rules` | quelques clés |
| `market_skill_gap` | vue ([sql/031](../../sql/031_market_skill_gap.sql)) qui agrège `intel.skills_required` par compétence | une ligne par compétence |
| `usage_events` | bilan seulement : les ouvertures d'annonce (`jobs_action`, `open`), mesurées depuis le 2026-09-24 | quelques dizaines de lignes |

- « Écarter en lot » et « Écarter le doublon » écrivent `status='archived'` sans verdict ; « Remettre à trancher » écrit `status='new'` et vide `closed_at` et `user_verdict*` ; « J'ai postulé » écrit `status='applied'` et `applied_at`, et vide `user_verdict*` d'une offre refusée ; « Classer sans réponse » écrit `status='ghosted'` ; « Pas pour moi » écrit `archived` et les trois colonnes `user_verdict*` ; « Je n'ai pas postulé » écrit `archived` et vide `applied_at` ; « Lien mort » et « Marquer clôturée » n'écrivent que `closed_at`.
- Le déclencheur `jobs_inherit_user_status` recopie sur la même offre republiée (`logical_key`) la candidature et ses issues, la clôture, la note, et un archivage de moins de 90 jours s'il porte un avis ou un score d'au moins 5, jamais le retrait automatique du radar (migrations 018, 026, 035).
- RLS : `jobs` et `job_scans` réservées à `authenticated` (`sql/028`, `sql/036`).

## Back : pipelines qui alimentent
- **Routine Jobs Radar** (Claude Code distant sur claude.ai, hors GitHub Actions, ADR-19), le lundi, le mercredi et le vendredi à 6 h UTC. Miroir versionné du prompt : [docs/cowork-routines/jobs-radar.md](../../docs/cowork-routines/jobs-radar.md). Elle interroge l'API d'offres JSearch, dédoublonne par `logical_key` (ADR-25, ADR-32), note chaque offre (séniorité, secteur, impact, calibrage : ADR-33, ADR-50), extrait les compétences (ADR-20), estime le salaire (`basis` : `published` ou `inferred`) et écrit `jobs` et une ligne `job_scans` par passage. Elle archive une offre sans décision que treize scans réussis n'ont plus vue, et le marque dans la note (ADR-26, ADR-31). Le lundi, dès trois nouveaux avis, elle recale `job_pref_observed` sur les « Pas pour moi » et les candidatures.
- **Schéma** : [jarvis/migrations/008_jobs_radar.sql](../../jarvis/migrations/008_jobs_radar.sql), complété par les migrations 013 à 018, 026, 028, 030, 031, 035 et 036 de [sql/](../../sql/).

## Appels externes
- **Supabase REST, au chargement** : `jobs` non archivées (plafond 1000) et 300 archivées les mieux notées, `job_scans` (7), `jobs` au verdict négatif (100, toutes colonnes : ils rejoignent l'archive), `market_skill_gap`, `user_profile`. À la demande : tout l'historique en colonnes minimales et `usage_events` pour le bilan, `jobs?id=in.(…)` pour un écart de compétence, l'autre annonce d'un poste ou une offre revenue de l'archive, `user_profile` avant de modifier les règles.
- **Supabase REST, écritures** (`sb.write`, jeton renouvelé) : `PATCH jobs?id=eq.{id}` ou `?id=in.(…)`, `POST user_profile?on_conflict=key`.
- **Liens sortants** : l'annonce (http et https seulement) et la recherche du recruteur sur LinkedIn, dans un nouvel onglet, sans référent.
- **Presse-papiers** de l'appareil : le dossier et le message de relance.
- **localStorage** : `jobs-last-visit` et `jr.visit.v1` (lues aussi par le Brief), `jr.filters.v1`, `jr.apps.open.v1` ; `drafts`, les saisies en cours (`jobs.raison:<id>`, `jobs.note:<id>`, `jobs.relance:<id>`, `jobs.regles`), 60 jours ; `jobs-focus`, posée par le Brief, ouvre « Tes candidatures » puis s'efface.
- **Mesures** : `jobs_action`, `jobs_feedback`, `jobs_prep_copied`, `profile_field_saved` ([telemetry.md](../telemetry.md)) ; un geste qui écrit n'est compté qu'une fois l'écriture faite.

## Dépendances
- **Onglets** : le Brief et le voyant de la navigation disent les mêmes nombres que l'onglet, doublons à part ; le Brief mène ici, aux offres ou aux candidatures. Onglet ouvert, ses comptes remplacent les leurs (`Shell.setJobs`).
- **Pipeline** : la routine Jobs Radar. Sans elle, l'onglet se vide et l'en-tête dit que le scan est en retard.
- **Données partagées** : `PROFILE_DATA._values` (règles, fourchette cible) et `_raw` (vide ou absent : profil non lu).
- **Secrets** : aucun côté front. La routine porte sa clé d'API et son connecteur.

## États & edge cases
- **Lecture des offres en échec** : écran « La base n'a pas répondu », avec « Réessayer » ; déjà affiché, l'onglet garde ses offres et un message le dit. Les autres lectures sont tolérantes : « Lecture incomplète » nomme sous le titre ce qui manque (derniers scans, compétences demandées, décisions passées, profil).
- **Relevé des scans non lu** : « Date du dernier scan inconnue », sans parler de retard. Table vide : « Aucun scan enregistré » et « Le radar n'a encore rien ramené ».
- **Scan en retard** : à 11 h UTC (`SCAN_DUE_UTC`), cinq heures après le départ de la routine, toujours aucune ligne `job_scans` du jour. L'en-tête le dit, le bandeau des sources en panne ne le répète pas (`Head said`).
- **Profil non lu** : « Tes règles » dit qu'elles n'ont pas pu être lues et n'offre pas de les écrire ; un champ vide enregistré effacerait les vraies. Même prudence si la relecture échoue au moment de les modifier.
- **Rien à trancher** : la phrase d'état le dit, la ligne du scan annonce le prochain et, sur un grand écran, la page du radar tient la place de la fiche. S'il ne reste que des doublons, la phrase dit « 1 doublon à écarter ». Avec des filtres, la page propose de les effacer.
- **Champs manquants** : ni bloc vide, ni étiquette par défaut ; seul un score sans détail garde sa section, avec une phrase. Rôle inconnu : « Autre ». Annonce sans lien exploitable : « Lire l'annonce » est désactivé.
- **Écriture impossible** : « Écriture impossible, rien n'a changé. » : l'offre et le texte saisi reviennent. Si une autre offre est déjà ouverte, le message nomme la première et « Revoir » y ramène. La fenêtre d'un lot reste ouverte, cases comprises. « Annulation impossible, le geste reste enregistré. » propose « Réessayer » ; d'un lot en partie rendu, l'écran ne rend que ce qui est revenu.
- **Dernière visite inconnue** (stockage bloqué) : sept jours, sans parler de nouvelles offres.
- **Candidature sans date** : à part, avec le jour où le radar l'a vue, sans relance proposée ni classement en lot. Une candidature clôturée reste dans « Tes candidatures ».
- **Filtres gardés d'une ancienne version** (« Candidaté », « À postuler », « Nouvelles ») : ramenés aux offres ouvertes.
- **Moins de trois fourchettes** : pas de comparaison. Le bandeau dit si la fourchette est annoncée ou estimée ; la section ne reste que si le radar explique son estimation, ou si une fourchette cible existe.
- **Retour dans l'onglet** : pendant dix minutes, la recherche, l'écart de compétence, les listes dépliées et la fiche ouverte sont repris, sauf si le Brief vise autre chose. Une offre tranchée entre-temps ne se rouvre pas.

## Limitations connues / TODO
- [ ] **Archive partielle** : seules les 300 écartées les mieux notées sont chargées ; la section le dit et ne donne pas de total. S'y ajoutent les 100 derniers « Pas pour moi », quelle que soit leur note, qu'on peut donc rouvrir.
- [ ] **Contrat de la routine non garanti** : statuts, rôles, stades et textes hors contrat sont tolérés ici ; reste à normaliser le stock par migration et à faire valider l'écriture en base.
- [ ] **Textes du radar corrigés à l'affichage seulement** : un mot à deux lectures (« a », « adapte ») reste sans accent. La vraie correction est dans la consigne de la routine : français accentué, deuxième personne, ni prénom ni « rang A ».
- [ ] **Remise à trancher d'une offre retirée par le radar** : le scan suivant peut la retirer de nouveau si l'annonce n'est toujours plus vue.
- [ ] **Texte de l'annonce non conservé** : le dossier s'appuie sur ce que le radar en a tiré ; une annonce morte ne se relit plus.
- [ ] **Fourchette cible absente** : « Dans ta fourchette cible » attend une clé `target_salary_range`, qui n'existe pas en base.
- [ ] **Date et avis non transmis** : tant que le déclencheur ne recopie ni `applied_at` ni `user_verdict*`, une candidature republiée tombe dans « Sans date de candidature », une offre écartée se lit « archivée sans avis ».
- [ ] **Score au-delà de 10** : le barème va jusqu'à 10, la routine écrit parfois 11, bonus compris. L'écran affiche donc le score sans « sur 10 ».

## Dernière MAJ
2026-12-27 : une offre sans rôle est rangée d'après son intitulé ; un geste en lot laisse les offres dont l'état a changé ailleurs ; la relance se compte en jours du calendrier ; la raison de certains scans revient dans la fiche.
2026-12-27 : l'archive porte toujours tes cent derniers « Pas pour moi », même mal notés.
2026-12-23 : **refonte (ADR-69).** Une liste et une fiche au lieu d'une pile de cartes : les offres à trancher d'abord, la fiche de l'offre choisie à côté ou par-dessus, la décision toujours au pied, puis l'offre suivante. Ajoutés : les salaires comparés, le délai avant qu'une offre quitte la liste, le même poste reconnu sous une autre annonce, les candidatures déjà envoyées au même employeur, l'archive, « Remettre à trancher », les rôles à toucher, les saisies retrouvées au retour, les textes du radar rendus en bon français, les touches J, K, O et X. Les scans, les écarts de compétences, les règles et le bilan sont réunis dans la page du radar. Retirés : les menus « ⋯ », les pastilles d'initiales, les couleurs de score, les pourcentages, la barre de filtres collante, le filtre « Nouvelles ».

Avant : voir l'historique git de ce fichier.
