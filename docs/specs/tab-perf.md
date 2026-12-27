# Forme

> Course et composition corporelle : où en est ta forme, d'après les derniers relevés reçus.

## Scope
perso

## Finalité fonctionnelle
Dire d'un coup d'œil où en est la forme : ce qui a été couru cette année, à quel rythme, quelles sont les meilleures sorties, et ce que dit la balance. Les deux sources (Strava, Withings) sont extérieures et peuvent se taire des mois. L'onglet ne confond donc jamais « pas de relevé » et « pas d'activité » : quand une source est muette, ses périodes se comptent à partir de son dernier jour connu, et le disent. Dès qu'une sortie ou une pesée récente arrive, les mêmes calculs repartent d'aujourd'hui, sans retouche.

## Parcours utilisateur
1. À l'ouverture, le titre date ce qu'on regarde : « Forme » quand les relevés arrivent, « Forme au 12 mai » quand plus rien n'arrive. La phrase dessous donne la nouvelle : la dernière sortie, ou ce qui s'est arrêté et depuis quand.
2. Si une source est arrêtée, « Reprendre » explique quoi faire pour chacune et ouvre son mode d'emploi.
3. Coup d'œil au cadran de la course : les kilomètres de l'année, les 26 dernières semaines en kilomètres, en allure et en renforcement, puis les trente derniers jours face aux trente d'avant.
4. Au survol ou au toucher d'une barre ou d'un point, la semaine, la sortie ou la pesée exacte. Au clavier, les flèches passent de l'une à l'autre.
5. Dessous, le cadran du corps : poids, graisse et muscle, avec leur évolution. Dès qu'il y a plus d'un mois de pesées, la période se choisit.
6. Sur la fiche, les meilleures sorties par distance, le journal des sorties et les plus grosses semaines ; un sélecteur passe de la course au renforcement.
7. Un clic sur une sortie, dans le journal ou parmi les meilleures, ouvre son détail : le tracé, les mesures, et le lien vers Strava. Une séance dont on ne connaît que la durée mène droit à Strava.

## Fonctionnalités
- **État daté** : le titre porte la date du dernier relevé quand les deux sources sont muettes. Une source est muette si elle est arrêtée, ou si rien n'en est arrivé depuis trente jours.
- **Reprendre les relevés** : une fenêtre dit, pour chaque source arrêtée, depuis quand (« Strava, rien reçu depuis le 12 mai »), pourquoi, et le geste qui la relance. Le lien disparaît de lui-même quand les données reviennent.
- **Année en cours** : kilomètres courus, nombre de sorties et temps passé. L'année est celle de la dernière sortie. Si les relevés se sont arrêtés avant la fin, les mois couverts sont écrits : « de janvier à mai 2026 ».
- **Vingt-six semaines** : les kilomètres de chaque semaine, l'allure de chaque sortie et le temps de renforcement, sur un même axe de dates. La plus grosse semaine porte sa valeur et, quand la place le permet, dit si c'était un marathon ou un semi. La sortie la plus rapide porte son allure. Une semaine entamée est estompée, et sa bulle le dit. Sans renforcement sur la période, la ligne disparaît.
- **Tendance de l'allure** : une ligne suit la moyenne des sorties voisines. Elle s'interrompt quand plus de deux semaines passent sans courir, et une sortie de plus de 30 km garde son point sans la tirer : un marathon ne se court pas à l'allure d'un footing.
- **Trente jours** : le titre dit combien de sorties, face aux trente jours d'avant. Dessous, la distance, l'allure et le cœur, chacun avec sa valeur d'avant, puis le renforcement. Quand les relevés sont arrêtés, ce sont les trente jours avant le dernier, et le titre donne leurs dates. Si l'on n'a fait que du renforcement, c'est lui que le titre compte.
- **Corps** : la date de la dernière pesée, puis le poids, la graisse et le muscle en courbes, avec leur écart sur la période. Les trois courbes ont la même échelle : un kilo de poids, un kilo de muscle et un point de graisse font la même hauteur. Périodes proposées selon la profondeur des pesées : 30, 90, 180 jours ou un an. La part d'eau se lit dans la bulle de la graisse.
- **Peu de pesées** : à moins de cinq, ou sur moins de deux semaines, aucun écart n'est affiché, il ne dirait rien. Sur une page d'une seule colonne, ou pour une seule pesée, les trois valeurs seules remplacent alors les courbes.
- **Meilleures sorties** : la plus rapide sur 5 km, 10 km, semi-marathon et marathon, avec son temps, son allure, sa longueur réelle et sa date. Seules comptent les sorties qui font vraiment la distance, à la marge du GPS près : 9,5 km ne passent pas pour un 10 km. Le temps est celui passé à courir, comme partout dans l'onglet ; les arrêts se lisent dans le détail. Quand une sortie plus longue a été courue encore plus vite, une remarque le dit. Une distance jamais courue ne s'affiche pas ; la plus longue sortie s'ajoute si aucune ligne ne la montre déjà.
- **Journal** : vingt lignes, puis cinquante de plus à la demande, avec la date, la distance, la durée, l'allure et le cœur, plus le dénivelé sur un grand écran. Quand l'année change, elle s'écrit au-dessus de ses lignes. Sur un écran étroit, la date et la durée passent sous le nom, et le cœur se lit dans le détail. Sur un écran large, les en-têtes et leurs unités restent en vue pendant qu'on descend.
- **Course ou renforcement** : le choix de la liste est gardé d'une visite à l'autre. Sans aucune séance de renforcement, le sélecteur n'apparaît pas.
- **Grosses semaines** : les cinq plus chargées depuis le début des relevés, avec le marathon ou le semi qui les explique.
- **Détail d'une sortie** : distance, durée, allure et tracé du parcours, puis le temps avec les arrêts, le cœur moyen et le plus haut, le dénivelé, la puissance et la dépense quand ils existent.
- **Plier ou déplier l'iPhone** : la fenêtre ouverte, la liste choisie et la place dans la page restent les mêmes.

## Front : structure UI
Fichiers : [cockpit/panel-forme.jsx](../../cockpit/panel-forme.jsx) (calculs et rendu), [cockpit/styles-forme.css](../../cockpit/styles-forme.css) (placement, préfixe `fm-`). Route `"perf"`.

| Zone | Matière | Contenu |
|---|---|---|
| première bande | tôle | `Head`, puis `RunDial` et `BodyDial`, chacun sur un verre (`.fm-dial`) |
| `.fm-paper` | fiche | `Best` (`.fm-best`), `Log` (`.fm-log`), puis les grosses semaines (`.fm-weeks`) |
| volets | fiche | `Outing` (une sortie, tracé sur verre), `Resume` (reprise des relevés) |

- Deux colonnes à partir de 800 px de zone utile (PC, Duo ouvert couché) : la plus courte reste en vue pendant que l'autre défile. Une seule en dessous (Duo fermé ou debout). L'ordre du DOM ne change pas.
- Un cadran est une pile de pistes (`Track`) : l'intitulé et la valeur à gauche, le tracé à droite, un axe des dates commun (`Axis`). Les barres sont celles du kit (`UI.Bars`) ; `Trace` dessine les courbes et les points, avec les mêmes gestes : survol, toucher, flèches, Échap. Chaque tracé a son tableau pour la lecture d'écran.
- Peu de pesées : les voyants (`.fm-now`) et les courbes (`.fm-curves`) sont tous deux dans la page, et le CSS montre les uns ou les autres selon le nombre de colonnes.
- Les tableaux suivent la largeur de la fiche, pas celle de l'écran (conteneur `fiche`). Moins de 540 px : meilleures sorties, journal et grosses semaines l'un sous l'autre. À 540, la date, la durée et le cœur ont leur colonne dans le journal, et l'unité passe dans un en-tête qui reste collé en haut. À 590, meilleures sorties et grosses semaines côte à côte, au-dessus du journal. À 760, le dénivelé. À 1 100, le journal prend la droite sur toute la hauteur. Les mois de l'axe suivent, eux, la largeur du cadran (conteneur `cadran`).
- La coque signale sous le titre les sources en panne. L'onglet lui dit lesquelles sa phrase nomme déjà (`said` de `Head`) ; toute autre panne garde son bandeau.

## Front : fonctions JS

| Fonction | Rôle | Fichier |
|----------|------|---------|
| `PanelForme({ data, onNavigate })` | L'onglet ; `data.pipeline_health` donne l'état des sources | panel-forme.jsx |
| `readForme(forme, health, now)` | Tout le modèle, depuis les lignes brutes : 26 semaines, 30 jours et les 30 d'avant, année, meilleures sorties, grosses semaines, sources arrêtées | panel-forme.jsx |
| `stoppedSources(forme, health, lastBody, now)` | Les sources à l'arrêt, datées de leur dernier relevé ou, si Strava n'en a aucun, de sa coupure. Strava : coupure déclarée par le chargeur, que lève toute activité plus récente, quel que soit le sport, ou une collecte redevenue verte ; à défaut, statut `paused` et rien depuis plus de sept jours. Withings : trois échecs d'affilée ou sept jours sans réussite, ou statut `stale` ou `paused`, et dans tous les cas aucune pesée depuis plus de sept jours | panel-forme.jsx |
| `readActivities(rows)`, `kindOf(type)`, `naming(full, kind)` | Course (tout type contenant `run`) ou renforcement (`Workout`, musculation, crossfit, yoga, pilates), autres sports écartés ; noms automatiques de Strava traduits, pictogrammes retirés des listes | panel-forme.jsx |
| `readBest(runs)` | Par distance, la meilleure allure en temps de mouvement parmi les sorties longues de 98 à 106 % ; `faster`, une sortie plus longue et pourtant plus rapide | panel-forme.jsx |
| `newsOf(f, now)` | La phrase sous le titre | panel-forme.jsx |
| `Trace({ points, trend, flip, crown, span })` | Courbe ou points ; `span` impose une échelle commune, `crown` nomme le meilleur point. Deux étiquettes ne se touchent jamais : la seconde se lit au survol | panel-forme.jsx |
| `tendency(points)` | Moyenne pondérée par la proximité des dates (une dizaine de jours), en tronçons : coupée après 14 jours sans sortie, trois sorties au moins par tronçon | panel-forme.jsx |
| `isBare(a)` | Vrai pour une séance dont on ne connaît que la durée : sa ligne est un lien vers Strava | panel-forme.jsx |
| `decode(line)` | Tracé « polyline » en coordonnées | panel-forme.jsx |
| `loadPanel("perf")` | Lit les deux tables et pose `_raw`, `_withings` et `_sources_paused`, les seuls champs que l'onglet lit | lib/data-loader.js |

Tests : [tests/test_signals_ideas_tools.mjs](../../tests/test_signals_ideas_tools.mjs) (sources arrêtées et phrase de tête quand rien n'est en base).

## Back : sources de données

| Table | Colonnes lues | Volumétrie |
|-------|--------------|------------|
| `strava_activities` | `id, name, sport_type, start_date, distance_m, moving_time_s, elapsed_time_s, total_elevation_gain, average_heartrate, max_heartrate, average_watts, calories, map_summary_polyline` | les 300 plus récentes ; moins de 100 lignes, d'avril 2025 à fin juin 2026 |
| `withings_measurements` | `measure_date, weight_kg, fat_pct, muscle_mass_kg, hydration_kg` | les 365 plus récentes ; 3 lignes, avril 2026 |
| `pipeline_health` | lignes `strava_sync` et `withings_sync` | déjà lues au démarrage |

Écrites par les pipelines et jamais lues ici : `strava_activities_raw` et `withings_measurements_raw` (réponses complètes), `user_profile` (jetons `strava_refresh_token` et `withings_refresh_token`).

## Back : pipelines qui alimentent
- **Strava** ([pipelines/strava_sync.py](../../pipelines/strava_sync.py)) : en pause depuis le 2026-08-25 (ADR-48). Depuis le 2026-07-01, l'API répond 403 aux comptes non abonnés. L'autorisation est intacte : la refaire ne sert à rien. **Reprise** : s'abonner, réactiver l'application sur strava.com/settings/api, lancer `strava-sync.yml` à la main, puis remettre son cron (`30 4 * * *`). Le pipeline relit 365 jours et comble le trou en un passage. Il fait un appel par activité, espacé d'une seconde.
- **Withings** ([pipelines/withings_sync.py](../../pipelines/withings_sync.py)), chaque jour à 4 h 45 UTC : en échec depuis le 2026-04-24, jeton périmé (ADR-49). **Reprise** : lancer [scripts/withings_oauth_init.py](../../scripts/withings_oauth_init.py), effacer le jeton resté en base s'il y en a un (il passerait devant), reposer le secret, puis relancer `withings-sync.yml` avec `backfill=true`. Un passage normal ne relit que sept jours et sauterait le reste. Le jeton change à chaque appel ; il est enregistré avant la lecture des mesures.
- Mise en place : [strava-setup.md](../strava-setup.md), [withings-setup.md](../withings-setup.md).

## Appels externes
- **Supabase REST** : les deux tables, en parallèle, une fois par session. Lecture seule.
- **Strava** : un lien sortant vers chaque activité. Aucun appel depuis le navigateur.
- **localStorage** : `forme.tab` (`course` ou `workout`, texte simple). Écrites pour l'onglet qui s'ouvre : `jarvis-lab-open` (le mode d'emploi et l'onglet où revenir), `sante-open` (la collecte à montrer).
- Aucun événement de télémétrie propre à l'onglet.

## Dépendances
- **Onglets aval** : `jarvis-lab` (les modes d'emploi « Relier Strava » et « Relier Withings », avec un retour vers Forme) ; `sante` quand la collecte des pesées ne tourne plus sans être en échec.
- **Pipelines** : `strava-sync.yml` et `withings-sync.yml`, indépendants l'un de l'autre.
- **Variables d'env / secrets** : aucune côté front. Côté pipelines, voir [secrets.md](../secrets.md).

## États & edge cases
- **Deux sources muettes** (cas du 2026-12-22) : titre daté, une seule phrase (« Strava réserve ses données à ses abonnés, la balance n'envoie plus rien depuis le 12 mai. »), périodes calées sur le dernier jour, axe terminé par sa date.
- **Une seule source arrêtée, l'autre à jour** : titre « Forme ». La phrase donne la dernière sortie puis « La balance n'envoie plus rien depuis le 12 mai. », ou « Strava réserve ses données à ses abonnés, plus aucune sortie reçue depuis le 12 mai. »
- **Tout fonctionne, mais rien depuis trente jours** : les périodes se calent aussi sur le dernier relevé, sans parler de panne (« Ni sortie ni pesée depuis »).
- **Un passage raté de la balance** : l'onglet n'en dit rien, le bandeau de la coque suffit.
- **Reprise d'une source** : rien à changer dans l'onglet. Une activité postérieure à la coupure, même d'un sport qu'il n'affiche pas, ou une pesée de la semaine suffit.
- **Moins de soixante jours d'historique** : pas de comparaison avec les trente jours d'avant.
- **Piste vide sur 26 semaines** : elle disparaît. Le bloc des trente jours, calé au besoin sur la dernière activité, n'est jamais vide.
- **Que du renforcement** : le cadran et la fiche ne montrent que lui.
- **Une seule sortie** : pas de meilleures sorties. **Une seule semaine** : pas de grosses semaines. Un classement d'une ligne ne dit rien.
- **Quatre pesées ou moins** : chaque point porte sa valeur. Au-delà, la courbe seule, et la valeur au survol.
- **Aucune pesée** : pas de cadran du corps. **Aucune sortie ni séance** : la fiche le dit. **Rien du tout** : un seul message, et « Reprendre les relevés » si une source est arrêtée.
- **Mesure absente** : « – » sur la ligne ; une colonne sans aucune valeur ne s'affiche pas.
- **Retour dans l'onglet** : pendant dix minutes, la période du corps, la longueur du journal et la sortie ouverte sont reprises.
- **Nom très long** : deux lignes au plus dans la liste, entier dans le détail.
- **Semaine entamée** : la moyenne par semaine compte les jours écoulés, pas une semaine pleine (et jamais moins d'une semaine).
- **Chargement et erreur de lecture** : gérés par la coque, avec « Réessayer ». Si seules les pesées n'ont pas pu être lues, l'onglet s'affiche sans leur cadran, et la coque dit ce qu'il manque.
- **Activité supprimée dans Strava** : elle reste en base.

## Limitations connues / TODO
- [ ] **Meilleures sorties** : repérées sur la longueur totale d'une sortie. Un 10 km rapide au milieu d'une sortie longue n'est pas vu.
- [ ] **Renforcement** : Strava ne donne ni charges ni répétitions, seule la durée compte.
- [ ] **Autres sports** (vélo, marche) : pas affichés ; ils servent seulement à reconnaître la reprise de Strava.
- [ ] **Pause de Strava** : `FORME_SOURCES_EN_PAUSE` la déclare en dur. La base accepte le statut `paused` depuis le 2026-12-27 (`sql/040`) et l'onglet lit déjà les deux : la liste peut partir.

## Dernière MAJ
2026-12-27 : `sql/040` appliquée, la pause de Strava peut se lire en base.
2026-12-23 : **refonte (ADR-69).** Deux cadrans sur la tôle (course, corps) ; meilleures sorties, journal et grosses semaines sur la fiche. Quand une source se tait, ses périodes se calent sur son dernier relevé : l'onglet affichait des zéros depuis l'arrêt des deux. Ajoutés : le détail d'une sortie avec son tracé, et la reprise des relevés. Les records deviennent « Meilleures sorties » et demandent la vraie distance : 9,5 km passaient pour un 10 km. La course et le renforcement partagent un même axe au lieu de deux sous-onglets aux chiffres en double. Retirés : la bande des sept jours, la série de jours actifs, l'objectif de volume écrit en dur, les étiquettes d'effort, le dénivelé et les calories sur trente jours (ils se lisent dans le détail), la durée moyenne et la discipline principale du renforcement, la courbe de l'eau (elle est dans la bulle de la graisse).

Avant : voir l'historique git de ce fichier.
