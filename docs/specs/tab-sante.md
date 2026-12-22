# Santé

> État de la machinerie du cockpit, section par section : ce qui tourne, ce qui est cassé, ce qui est en pause, depuis quand, ce que ça coûte et le geste qui répare. Et une copie privée de ses données, en un clic.

## Scope
mixte

## Finalité fonctionnelle
Répondre en un écran à « est-ce que ce que je lis est à jour ? ». Le bandeau d'alerte du Brief signale les pannes mais ne dit jamais que tout le reste va bien, et la liste des synchronisations de Stacks & Limits était noyée dans un onglet qui parlait alors d'argent. Cet onglet est le seul endroit où l'état complet se lit, organisé par domaine fonctionnel plutôt que par technologie, et où chaque panne est accompagnée du geste qui la répare.

Il distingue trois choses que l'ancien affichage confondait : une vraie panne (le pipeline échoue et ce qu'on lit est figé), un pipeline qui échoue alors que ses données arrivent encore (à réparer, mais rien n'est faux à l'écran), et une pause décidée (on sait pourquoi, et comment reprendre).

Depuis le 2026-11-24, il porte aussi « Mes données, chez moi » : la sauvegarde automatique est arrêtée, et son ancien canal était public. Un bouton fait une copie complète, privée, de tout ce que rien ne sait refabriquer, et la dépose sur l'appareil.

## Parcours utilisateur
1. Clic sidebar "Santé" (groupe Coulisses) — l'écran s'affiche immédiatement, sans attente de chargement.
2. Lecture du verdict en tête : combien de briques sont en panne ou figées, combien de pipelines échouent alors que leurs données sont à jour, combien sont réellement mesurées sur la fraîcheur de leurs données (le compteur dit « 14 mesurées sur 17 » dès qu'une brique ne l'est pas), combien sont en pause, et à quelle heure remonte le dernier contrôle. Le verdict ne dit « Tout tourne » que si aucun pipeline n'échoue, même ceux dont les données arrivent encore.
3. Si le contrôle lui-même n'a pas tourné depuis plus de 48 heures, un avertissement le dit avant tout le reste : les états affichés en dessous peuvent être faux.
4. Lecture du cadre « Mes données, chez moi » : la date de la dernière copie complète faite depuis cet appareil (ou « aucune »), en ambre au-delà de quatorze jours.
5. Clic sur "Télécharger mes données" : le bouton passe à « Copie en cours… », une barre et un compteur disent combien de tables sont lues ; à la fin, le fichier s'enregistre sur l'appareil et une phrase dit ce qu'il contient (tables, lignes, poids). Si une table est illisible, le fichier est marqué incomplet, la phrase la nomme, et le rappel ne repart pas à zéro. Sans session ouverte, ou en mode démo, le bouton dit pourquoi il ne peut rien faire.
6. Scan des sept sections, toujours dans le même ordre : Veille IA, Apprentissage, Veille satellite, Médiathèque, Vie perso, Business, Socle. Apprentissage revient avec le Miroir du soir, enfin surveillé. Une section ne dit « tout va bien » que si toutes ses briques sont mesurées ; sinon elle compte les briques au repos, non mesurées, en pause ou en échec. Une section qui contient une panne, ou un pipeline en échec, est ouverte d'office ; une pause ne l'ouvre pas.
7. Lecture de la phrase d'effet, qui nomme les onglets affichant encore des données figées : sous le titre de la section quand plusieurs briques sont dégradées, sur la ligne de la brique quand elle est seule à l'être. Jamais aux deux endroits à la fois. Une brique en pause dit à la place que ses onglets montrent les données d'avant la pause.
8. Pour chaque brique à traiter : la cause en une phrase, ce que ça éteint, et la marche à suivre pour réparer. Pour une brique en pause : depuis quand et pourquoi, puis « Pour reprendre ».
9. Clic sur la flèche d'une brique pour ouvrir le détail de sa dernière exécution.
10. Clic sur le titre d'une section pour la plier ou la déplier : toute section répond au clic, y compris dégradée. Une section dégradée se rouvre d'elle-même à chaque visite, quel que soit l'état mémorisé : la mémoire ne peut donc pas enterrer une panne, mais elle n'immobilise pas non plus le chevron. Seul le geste explicite de l'utilisateur est mémorisé d'une visite à l'autre, sur cet appareil.

## Fonctionnalités
- **Verdict global** : nombre de briques en panne et figées, de pipelines en échec dont les données arrivent encore, de briques réellement mesurées sur le total, de briques en pause, et l'heure du dernier contrôle. Répond à "est-ce que je peux faire confiance à ce que je lis ailleurs".
- **Run en échec, données à jour** : un pipeline qui échoue mais dont les données sont encore fraîches n'est plus présenté comme « figé ». Il s'affiche « run en échec » avec un anneau rouge, sa cause dit que les données sont à jour et depuis combien de temps, et son remède reste visible. Il ne déclenche plus le bandeau du Brief : pendant deux mois, la veille quotidienne y apparaissait chaque jour comme « source figée » alors que ses articles étaient du jour.
- **Pauses visibles** : une source mise en pause volontairement (Strava, devenu payant) reste à l'écran, « en pause », avec la date et la raison de la pause, l'âge de sa dernière donnée et le geste de reprise. Elle n'est comptée ni comme panne ni comme brique surveillée.
- **Le non-mesuré ne se déguise pas en vert** : les briques sans sonde de fraîcheur ne sont comptées ni comme saines ni comme dégradées. Le verdict annonce « 14 mesurées sur 17 » et le dit en toutes lettres ; le compteur de section les affiche à part, comme les briques au repos. Sans ça, la section Socle, dont les deux briques sont sans sonde, annoncerait "tout va bien" tous les jours de l'année, repliée par défaut.
- **Routines distantes surveillées** : Jobs Radar et, depuis le 2026-11-24, le Miroir du soir. Un soir sauté se voit le lendemain, au lieu de passer inaperçu.
- **Une sauvegarde arrêtée dit pourquoi** : quand un workflow a été désactivé sur GitHub, la brique le dit tel quel (« désactivé à la main », ou « désactivé après 60 jours sans activité ») au lieu de supposer que son déclencheur s'est tu, et le remède dit comment la relancer.
- **Mes données, chez moi** : un bouton télécharge sur l'appareil une copie complète de tout ce que rien ne sait refabriquer (candidatures et verdicts, médiathèque, jeux, profil, idées, notes, chiffres de la chaîne, historique d'usage, archives des onglets retirés). La copie est lue avec la session de l'utilisateur, rien n'est envoyé ailleurs, et les clés d'API et jetons sont retirés du fichier. Une table lue à moitié rend la copie « incomplète », jamais faussement complète.
- **Rappel de la dernière copie** : « dernière copie complète il y a N jours », propre à l'appareil, qui passe à l'ambre au-delà de quatorze jours.
- **Alerte sur le surveillant** : si le contrôle de santé n'a pas tourné depuis plus de 48 heures, l'écran le dit en premier, parce qu'un "tout va bien" périmé est pire qu'un écran vide.
- **Sections par domaine, ordre fixe** : les sections ne changent jamais de place, ce qui rend la page mémorisable. L'urgence est portée par les pastilles et le verdict, jamais par un tri mouvant. Un domaine sans aucune brique n'a pas de section.
- **Repli automatique du sain** : un jour normal, la page tient en quelques lignes. Une section qui contient une panne ou un pipeline en échec s'ouvre d'elle-même à chaque visite, même si elle avait été repliée, mais elle reste repliable pendant la session.
- **Phrase d'effet, dite une seule fois** : elle nomme les onglets du cockpit qui affichent encore des données figées, pour traduire une panne technique en conséquence concrète. Portée par la section quand elle agrège plusieurs briques dégradées, par la ligne quand une seule l'est : le même texte ne s'affiche jamais deux fois à l'écran.
- **Huit états lisibles** : à jour, au repos (une source pilotée par l'activité qui n'a rien à dire), fraîcheur inconnue (aucune mesure possible), en panne, figé, run en échec (données à jour), en pause, inconnu. Un vert non mesuré ne ressemble jamais à un vert mesuré.
- **Le geste qui répare** : chaque brique à traiter affiche la marche à suivre, écrite d'avance à côté de la source qu'elle répare ; une brique en pause affiche le geste de reprise.
- **Lien vers la dernière exécution** : une flèche par brique, pour aller lire le détail technique quand la phrase ne suffit pas.
- **État vide honnête** : si aucun relevé ne remonte, l'écran dit qu'il n'a rien pu lire — sans trancher entre une table encore vide et une lecture en échec, que le front ne peut pas distinguer — au lieu d'afficher un faux "tout va bien".

## Front — structure UI
Hero (accroche + sous-titre), bandeau de verdict global, cadre « Mes données, chez moi », puis une section repliable par domaine. Chaque section : bouton de titre (chevron + libellé + compteur), phrase d'effet, corps déplié. Chaque ligne : pastille de couleur (pleine pour ok / panne / figé, anneau rouge pour `degraded`, anneau neutre pour `paused`), libellé, état, âge, lien externe ; puis, si elle demande un geste, cause, effet et remède (préfixé « Pour reprendre » pour une pause). L'état de pli est amorcé au montage (les sections avec alarme ou run rouge ouvertes, les autres selon la mémoire), puis piloté par les clics de la session. Seuls les clics explicites sont persistés, dans `localStorage` sous la clé `cockpit-sante-open` : l'ouverture d'office d'une panne n'y est jamais écrite, sinon une section réparée resterait dépliée pour toujours.

Cadre d'export : `.sa-export` (`.is-none` / `.is-ok` / `.is-due` selon le rappel), titre `.sa-export-title`, texte `.sa-export-lede`, rappel `.sa-export-last`, bouton `.sa-export-btn` (44 px de haut sous 760 px), statut `.sa-export-status` (`role="status"`, `aria-live="polite"`, classes `is-running` / `is-done` / `is-partial` / `is-error`), barre `.sa-export-bar > .sa-export-fill` pendant la lecture. La dernière copie COMPLÈTE est retenue dans `localStorage` sous `cockpit-export-last` (`{at, bytes, rows, tables}`), lue avec garde (navigation privée, stockage bloqué : le rappel dit alors « aucune copie »).

## Front — fonctions JS
| Fonction | Rôle | Fichier/ligne |
|----------|------|---------------|
| `PanelSante()` | Composant racine, assemble verdict + export + sections | `cockpit/panel-sante.jsx` |
| `SaVerdict()` | Bandeau de verdict global + garde 48 h + phrase des runs rouges | `cockpit/panel-sante.jsx` |
| `SaSection()` | Section repliable d'un domaine (`is-degraded`, `is-watch`) | `cockpit/panel-sante.jsx` |
| `SaRow()` | Ligne d'une brique, dans ses huit rendus | `cockpit/panel-sante.jsx` |
| `SaExport()` | Cadre « Mes données, chez moi » : rappel, bouton, progression, résumé, télémétrie | `cockpit/panel-sante.jsx` |
| `saExportReady()` | Session présente et jeton renouvelé, sinon la raison du refus | `cockpit/panel-sante.jsx` |
| `saFetchExportTable(table, order)` | Une table entière, page par page, total vérifié (`Prefer: count=exact`) | `cockpit/panel-sante.jsx` |
| `saExportAll(onProgress)` | Les tables du périmètre, trois en parallèle, secrets retirés | `cockpit/panel-sante.jsx` |
| `saDownload(text, name)` | Enregistre le fichier sur l'appareil (Blob), rend sa taille | `cockpit/panel-sante.jsx` |
| `santeView.renderOf()` | Statut en base → rendu à l'écran (huit rendus) | `cockpit/lib/sante-view.js` |
| `santeView.isDegraded()` / `isRedRun()` / `isPaused()` | Alarme (panne, figé) / run rouge à données fraîches / pause | `cockpit/lib/sante-view.js` |
| `santeView.rowDetail()` | Cause, geste et libellé du geste d'une ligne | `cockpit/lib/sante-view.js` |
| `santeView.effectSentence()` / `pausedEffectSentence()` | Gabarits uniques des phrases d'effet | `cockpit/lib/sante-view.js` |
| `santeView.sectionSummary()` | Phrase d'effet de section — `null` sous 2 briques dégradées | `cockpit/lib/sante-view.js` |
| `santeView.rowSummary()` | Phrase d'effet de ligne, `null` quand la section l'agrège ; phrase de pause | `cockpit/lib/sante-view.js` |
| `santeView.sectionStateLabel()` | Compteur du bouton de section, réutilisé en `aria-label` | `cockpit/lib/sante-view.js` |
| `santeView.groupByDomain()` / `sectionNeedsOpen()` | Sections en ordre fixe + compteurs ; ouverture d'office | `cockpit/lib/sante-view.js` |
| `santeView.globalVerdict()` | Compteurs (`measured` / `unmeasured` / `paused` / `redRuns` / `watched`) + garde sur `checked_at` | `cockpit/lib/sante-view.js` |
| `santeView.verdictKicker()` / `verdictTone()` / `verdictCount()` | Titre, ton et compteur du verdict | `cockpit/lib/sante-view.js` |
| `santeView.EXPORT_TABLES` | Périmètre de l'export, identique à la sauvegarde (test croisé) | `cockpit/lib/sante-view.js` |
| `santeView.isSecretKey()` / `redactRows()` | Retire les clés d'API et jetons du profil et de son historique | `cockpit/lib/sante-view.js` |
| `santeView.exportPageQuery()` / `parseContentRange()` / `pageIsLast()` | Pagination déterministe, total annoncé par le serveur | `cockpit/lib/sante-view.js` |
| `santeView.exportReminder()` / `exportFileName()` / `buildExportEnvelope()` / `exportSummary()` | Rappel, nom du fichier, enveloppe JSON, phrase de fin | `cockpit/lib/sante-view.js` |

## Back — sources de données
Table `pipeline_health`, chargée en entier et sans filtre par le Tier 1 (`cockpit/lib/data-loader.js::bootTier1`). Aucun fetch au montage. La table est écrite par l'observateur externe `pipelines/pipeline_health.py` (cron quotidien 09:00 UTC, parti en pratique l'après-midi), qui lit le contrat `health` de chaque brique dans `docs/architecture/pipelines.yaml`. Statuts : `ok`, `failing` (run rouge, donnée périmée ou non mesurée), `degraded` (run rouge, donnée à jour sous `max_age_hours`), `stale`, `paused` (brique `status: paused` du catalogue, cause = « En pause depuis le … : raison »), `unknown`. Les deux nouveaux exigent la migration `sql/040_pipeline_health_statuts.sql` ; sans elle, le contrôle réécrit dans l'ancien vocabulaire (`degraded` → `failing`, pauses écartées) et l'écran reste tel qu'avant. Pour une brique figée, le contrôle lit aussi l'état GitHub du workflow (`disabled_manually`, `disabled_inactivity`).

Export, à la demande seulement : `GET /rest/v1/<table>?select=*&order=<clé>.asc&limit=1000&offset=N` avec le jeton de l'utilisateur (RLS `authenticated`) et `Prefer: count=exact`, pour les 61 tables de `pipelines/backup_supabase.py::TABLES` (même liste dans `santeView.EXPORT_TABLES`, vérifiée par `tests/test_sante_view.mjs`). Lignes de `user_profile` (colonne `key`) et `user_profile_history` (colonne `field_key`) dont le nom désigne un identifiant retirées ; leurs noms vont dans `redacted_keys`. Fichier `cockpit-mes-donnees-AAAA-MM-JJ.json` (`-incomplet` si une table manque) : `{format, version, exported_at, complete, tables_count, rows_total, counts, failed, redacted_keys, note, tables}`. Télémétrie : `data_export_downloaded` (compteurs seulement, cf. `docs/telemetry.md`).

## Limitations
- Les statuts « run en échec » et « en pause » ne s'affichent qu'une fois la migration `sql/040` appliquée en base ; avant, la veille quotidienne reste « en panne » et Strava reste absent, comme avant le 2026-11-24.
- La fraîcheur de la veille quotidienne ne se mesure que sur ses articles : un brief non écrit le jour même alors que les articles le sont donnerait « run en échec, données à jour ». En pratique le brief est écrit dans la foulée, même en cas d'erreur de génération (avec le message d'erreur à la place du texte), ce que la sonde ne voit pas non plus.
- Le rappel de la dernière copie est propre à l'appareil et au navigateur : une copie faite depuis le PC ne rassure pas le téléphone, et vider les données du site l'efface.
- Le fichier exporté est en clair (la sauvegarde automatique, elle, chiffre) : le garder hors du dépôt public. Il pèse une vingtaine de mégaoctets ; sur téléphone, la lecture prend plusieurs dizaines de secondes.
- Le rappel n'apparaît pas encore dans le Brief au-delà de quatorze jours : seul l'onglet Santé le montre.
- Trois briques sur dix-sept surveillées ne sont mesurées sur aucune fraîcheur et s'affichent « fraîcheur inconnue » : `igdb_tracker_sync` (le cockpit écrit lui aussi dans ses tables, une mesure y serait fausse), `backup_supabase` et `pipeline_health` (surveillées sur leur seul verdict de run). La page le dit au lieu de les verdir, mais elle ne les mesure pas pour autant.
- Les quotas d'API et les garde-fous de développement sont hors périmètre : les quotas restent dans Stacks & Limits.

## Dernière MAJ
2026-11-24 (soir) : **Santé dit vrai, et garde une copie.** (1) Nouveau statut « run en échec » (`degraded`) : un run rouge dont les données sont à jour sous leur seuil n'est plus « en panne » ; il reste visible ici, sort du bandeau du Brief et de l'issue d'alerte. (2) Les briques en pause (`paused`, Strava) s'affichent avec leur raison et leur geste de reprise au lieu d'être élaguées. (3) Le Miroir du soir (routine distante, table `daily_mirror`, seuil 36 h) entre au catalogue, dans la section Apprentissage, qui revient. (4) L'issue d'alerte distingue « repassés au vert » de « sortis du catalogue », « mis en pause » et « run rouge, données à jour ». (5) Une brique figée dit si GitHub a désactivé son workflow. (6) Le remède de la veille quotidienne ne renvoie plus d'office au quota Gemini. (7) Cadre « Mes données, chez moi » : export complet, paginé et vérifié, secrets retirés, rappel de la dernière copie. Migration `sql/040` à appliquer.

2026-11-24 : le catalogue surveillé de `docs/architecture/pipelines.yaml` passe de 18 à 16 briques actives : `weekly_analysis` (ADR-58) et `lastfm_sync` (ADR-60) en sortent, et leurs lignes sont élaguées au contrôle suivant par `prune_health` ; `tft_sync` (ADR-59), déjà en manuel et élagué depuis le 2026-08-21, disparaît du catalogue. Le verdict dit désormais « 13 mesurées sur 16 ». La section Apprentissage, qui ne contenait que l'analyse hebdo, n'est plus affichée : la page compte six sections. Le code de l'onglet ne change pas.

2026-08-21 — trois changements visibles. (1) **L'alerte notifie enfin** : l'issue GitHub « Pipelines dégradés » était réécrite chaque jour sans jamais être commentée, or GitHub ne notifie que sur création et sur commentaire — quatre jours de panne n'ont prévenu personne. Un commentaire unique est désormais posté quand l'ensemble des pipelines dégradés CHANGE, pas à chaque contrôle. (2) **Une nouvelle cause de dégradation** apparaît : « Aucun run depuis X h » (`max_run_age_hours`), qui surveille le DÉCLENCHEMENT et non la sortie — seul signal possible pour la sauvegarde, qui n'écrit aucune table. (3) **La table est élaguée** : un pipeline sorti du catalogue actif disparaît du relevé au lieu d'y rester « en panne » indéfiniment — sans quoi `tft_sync`, passé en manuel le même jour, serait resté rouge pour toujours. Corollaire : le compteur d'échecs ne renvoie plus `last_success_at` à vide quand la fenêtre d'inspection est saturée. Cf. ADR-45.
