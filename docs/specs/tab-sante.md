# Santé

> Ce qui ne se met plus à jour, depuis quand, et comment le réparer. Et une copie complète de tes données.

## Scope
mixte

## Finalité fonctionnelle
Répondre à une seule question : ce que je lis ailleurs dans le cockpit est-il à jour ? Chaque collecte automatique a sa case, rangée par domaine et toujours à la même place. Une case ne s'allume que pour une panne récente, celle qui demande un geste ; une panne ancienne et connue reste teintée ; ce qui va bien est éteint. La fiche d'une case traduit la panne en conséquence (quels onglets montrent de vieilles données) et en geste.

L'onglet surveille aussi son surveillant : si le contrôle quotidien s'arrête, c'est la première chose qu'il dit, parce qu'un « tout va bien » périmé est pire qu'un écran vide. Il porte enfin « Copie de tes données », la copie complète de tout ce que rien ne sait refabriquer : la sauvegarde automatique est en pause.

## Parcours utilisateur
1. Le titre donne la nouvelle : « 1 source en panne », « 4 sources à l'arrêt », « Aucune panne connue » ou « Le contrôle est arrêté ». La ligne dessous compte le reste et dit l'heure du dernier contrôle.
2. Coup d'œil au tableau : une case rouge est à traiter, un chiffre teinté est une panne déjà connue, un nom seul, daté sur un ordinateur, veut dire que tout va bien.
3. Un geste sur une case ouvre sa fiche : à côté du tableau sur PC et sur le téléphone ouvert en largeur, où la panne la plus fraîche est déjà ouverte ; dans une fenêtre sur les autres écrans.
4. La fiche dit l'état et sa date en une ligne, puis le dernier passage et le nombre d'échecs d'affilée.
5. « Pour réparer » donne la cause la plus probable, puis une étape par ligne, avec un bouton pour ouvrir le site en cause, copier la commande ou relancer depuis GitHub. Celui de la première étape attend au pied de la fiche.
6. Quand un mode d'emploi existe, ses étapes sont écrites dans la fiche sur PC ; ailleurs, un bouton y mène. Il s'ouvre en entier dans Jarvis Lab, et « Revenir à Santé » ramène à la même fiche.
7. « Ce qu'elle alimente » liste les onglets concernés ; un geste ouvre l'un d'eux.
8. Sous le tableau, « Télécharger tes données » enregistre une copie complète sur l'appareil : une barre compte les tables lues, puis une phrase dit ce que contient le fichier. Changer d'onglet ne l'arrête pas.

## Fonctionnalités
- **Tableau d'alarmes** : une case par collecte, quatre par rangée sur tous les écrans, toutes de la même hauteur, les domaines dans un ordre fixe. Rien ne bouge quand une panne arrive : une case se retrouve de mémoire. Un domaine sans collecte n'apparaît pas.
- **Allumée, teintée, éteinte** : une panne de moins d'une semaine allume sa case ; au-delà, elle s'éteint et garde son nombre de jours, teinté. Le nombre de cases allumées est celui du Brief et de la navigation.
- **L'état est écrit** : sous le nombre de jours, « en panne » ou « à l'arrêt » ; la couleur ne le dit jamais seule. Une collecte à jour ne garde que son nom. Sur un ordinateur, la place sert à dater ce qui est éteint : l'heure de la dernière collecte, ou le jour de la mise en pause.
- **En échec mais à jour** : une collecte dont le passage échoue alors que ses données sont encore à jour dit « en échec », en ambre et sans s'allumer. Elle est comptée à part : ce n'est pas une panne.
- **Un seul nom par collecte** : celui de sa case, repris en titre de sa fiche et dans Jarvis Lab. Les domaines portent les noms de la navigation.
- **Contrôle arrêté** : au-delà de deux jours sans relevé, le titre le dit et une seule case reste allumée, celle du contrôle. Celles qui allaient bien passent à « – » : on ne sait plus.
- **Fiche d'une collecte** : l'état, dans les mots de sa case (« En panne depuis hier », « À l'arrêt depuis le 23 avril », « En échec, 3 passages de suite »), une phrase d'explication s'il en faut une, puis les dates que cette ligne ne dit pas déjà et le nombre d'échecs d'affilée. Le matin, avant le contrôle du jour, elle date son verdict : « À jour au contrôle d'hier, 17 h 30 ».
- **Le geste qui répare** : la cause probable et des étapes numérotées, écrites d'avance pour chaque collecte ; une étape qui s'ouvre ou se copie porte son bouton, et celui de la première est le seul plein. Sur PC, les étapes du mode d'emploi prennent leur place, commandes à copier comprises, sous la liste des onglets touchés ; s'il ne se lit pas, les étapes courtes restent. Quand tout va bien, la marche à suivre reste repliée. Une collecte en pause montre à la place comment la reprendre.
- **Retour à la fiche** : ouvrir un mode d'emploi ou un onglet, puis revenir dans les dix minutes, rouvre la fiche qu'on lisait.
- **Ce qu'elle alimente** : les onglets à ouvrir d'un geste et, en cas de panne ou de pause, une phrase qui dit que leurs données datent d'avant. Si l'onglet concerné a été retiré du cockpit, la fiche le dit : la réparer ne sert plus à rien ici. Une collecte sans onglet donne à la place « Ce qui en dépend ».
- **Ce qui n'est pas mesuré ne passe pas pour sain** : une collecte dont la fraîcheur ne se mesure pas affiche « inconnu », et sa fiche l'explique. Tant qu'il en reste une, un tableau sans panne s'intitule « Aucune panne connue », ou « État inconnu » quand c'est la majorité, jamais « Tout fonctionne ». Une source qui n'a rien de neuf depuis longtemps, sans délai d'alerte, est dite au repos, pas à jour.
- **Copie de tes données** : une copie de tout ce que rien ne sait refabriquer (candidatures, médiathèque, jeux, profil, idées, chiffres de la chaîne, historique d'usage). Elle est lue avec la session en cours et n'est envoyée nulle part ; les clés et les jetons en sont retirés. S'il manque des tables, le fichier est marqué incomplet et la phrase les nomme : « 2 tables non lues », puis lesquelles. La copie continue quand on change d'onglet : un message dit alors comment elle a fini et, s'il manque quelque chose, ramène à Santé.
- **Rappel de la dernière copie** : sa date et son poids, propres à l'appareil ; au bout de quatorze jours, il est temps d'en refaire une. Seule une copie complète compte. Tant que la sauvegarde automatique est en pause, à l'arrêt ou absente du relevé, la section le rappelle et, au téléphone, sa fiche propose ce bouton dès l'ouverture, avant la réparation.
- **Cet appareil** : le compte connecté, et « Se déconnecter », qui demande confirmation et ne ferme que cette session.
- **Écran honnête sans relevé** : si la base ne répond pas, le titre dit « L'état des collectes n'a pas pu être lu » ; si elle répond sans rien, « Aucun relevé ». Ni l'un ni l'autre ne dit que tout va bien, et « Réessayer » relance la lecture.

## Front : structure UI
Fichiers : [cockpit/panel-sante.jsx](../../cockpit/panel-sante.jsx) (rendu et copie), [cockpit/styles-sante.css](../../cockpit/styles-sante.css) (préfixe `sa-`), [cockpit/lib/sante-view.js](../../cockpit/lib/sante-view.js) (toute la logique, sans DOM). Route `"sante"`.

`UI.Split` : le tableau dans la liste, la fiche dans le volet (dès 800 px de zone utile) ou dans une fenêtre.

| Zone | Matière | Contenu |
|---|---|---|
| liste | tôle | `Head` (titre et ligne de `boardNews` ; sans relevé, « Réessayer », qui recharge la page), `SaBoard`, section `.sa-mine` (copie), section `.sa-session` (compte, sortie) |
| tableau `.sa-board` | verre noir | quatre colonnes ; un `.sa-group` par domaine (rangée entière au-delà de deux cases, demi-rangée sinon) ; une `UI.Lamp` `.sa-tile` par collecte |
| fiche `.sa-sheet` | papier | état, `UI.Lines`, copie (« En attendant », sauvegarde en fenêtre seulement), réparation (`SaFix`), onglets alimentés ; au pied, le premier geste de la réparation, seul bouton plein. Dès 1 080 px, avec un mode d'emploi : onglets alimentés, puis ses étapes (`SaGuide`), et « Ouvrir le mode d'emploi entier » au pied |

- Tons d'une case : `bad` (allumée), `lost` (chiffre teinté, panne ancienne), `known` (ambre, passage en échec et données à jour), `warn` (contrôle arrêté), aucun (éteinte). `value` : nombre de jours ou mot d'état, vide si tout va bien ; `note` : l'état sous le nombre ; `at` : l'heure ou le jour d'une case éteinte, montré dès 1 080 px.
- Hauteur d'une case, la même dans tous les états : 67 px, 72 dès 620 px, 87 dès 1 080 px, puis un dixième de la hauteur utile dès 1 500 px. Au téléphone (Duo fermé), le tableau tient dans le premier écran.
- Sur PC, le tableau prend trois cinquièmes de la largeur ; la fiche, au moins 400 px.
- Dans une fenêtre, le nom de la collecte n'est écrit que dans l'en-tête.

## Front : fonctions JS

| Fonction | Rôle | Fichier |
|----------|------|---------|
| `PanelSante({ data, onNavigate })` | L'onglet ; `data.failed` et `data.offline` distinguent une lecture en échec d'une table vide | panel-sante.jsx |
| `SaBoard`, `SaSheet`, `SaFix`, `buttonOf` | Tableau, fiche, étapes de réparation, bouton d'un geste | panel-sante.jsx |
| `useGuide(name)`, `SaGuide` | La partie « Remettre en marche » d'un mode d'emploi, demandée à `PanelJarvisLab.part` à chaque ouverture et écrite dans la fiche ; absente ou non lue, les étapes du relevé restent | panel-sante.jsx |
| `useBackup()`, `setJob()`, `CopyBtn`, `CopyState` | Une seule copie en cours, gardée hors de l'écran (`copying`) : elle survit au changement d'onglet, et un message bref en dit alors la fin. Montrée sous le tableau et dans la fiche de la sauvegarde ; une seule zone annoncée à voix haute | panel-sante.jsx |
| `whyNot()`, `readTable()`, `readAll()` | Session vérifiée ; tables lues par `sb.fetch` (jeton renouvelé), page par page, trois en parallèle, total contrôlé ; fichier enregistré par `UI.download` | panel-sante.jsx |
| `SaSession` | Le compte connecté et la sortie, par `cockpitAuth.handleLogout` (`lib/auth.js`) : cet appareil seulement | panel-sante.jsx |
| `askedTile()` | La fiche demandée par un autre onglet ; sans demande, `UI.useKept` rouvre celle qu'on lisait il y a moins de dix minutes | panel-sante.jsx |
| `renderOf(row)`, `isFresh(row, now)` | L'état d'une ligne ; un `failing` dont les données étaient à jour au moment du relevé se lit `degraded`, même avant `sql/040` | lib/sante-view.js |
| `boardModel(rows, now)`, `TILE_NAMES` | Le tableau : domaines, cases, tons, valeurs, fiche ouverte d'office ; le nom court de chaque collecte | lib/sante-view.js |
| `fixOf(row, hasGuide)` | La réparation : `{ cause, steps: [{ parts, acts }] }`, depuis un texte en étapes ou un ancien paragraphe | lib/sante-view.js |
| `bannerModel(rows, panelId, now)` | Pannes récentes (moins de 7 jours) et anciennes, contrôle arrêté (48 h). Partagé avec la coque (Brief, navigation, bandeau des onglets) et Mes jeux | lib/sante-view.js |
| `boardNews()`, `storyOf()`, `pauseOf()`, `factsOf()`, `feedsOf()` | Titre et ligne de l'onglet ; état, pause (date et raison), données clés et onglets d'une fiche | lib/sante-view.js |
| `textParts()`, `plainText()`, `whenFr()`, `spanFr()`, `typo()` | Textes du relevé réécrits pour l'écran (commande, site, traitement et document repérés) ; dates et délais en français | lib/sante-view.js |
| `EXPORT_TABLES`, `redactRows()`, `exportPageQuery()`, `buildExportEnvelope()`, `exportReminder()` | Périmètre, filtre des secrets, pagination, fichier et rappel de la copie | lib/sante-view.js |

Tests : `node tests/test_sante_view.mjs` (états, bandeau, tableau, phrases des fiches, réparation, copie).

## Back : sources de données

| Table | Usage | Volumétrie |
|-------|-------|------------|
| `pipeline_health` | lue en entier au démarrage (`lib/data-loader.js`, `bootTier1`) ; aucune lecture à l'ouverture de l'onglet | une ligne par collecte, 18 au 2026-12-22 |
| les 61 tables de `pipelines/backup_supabase.py::TABLES` | lues au clic sur « Télécharger tes données », par pages de 1 000 lignes triées par clé, avec `Prefer: count=exact` | toute la base, plusieurs mégaoctets |

- Statuts en base : `ok`, `failing` (passage en échec, données périmées ou non mesurées ; relu `degraded` si elles étaient à jour), `degraded` (passage en échec, données à jour), `stale` (données figées sans passage en échec), `paused`, `unknown`. `ok` se lit de trois façons : à jour, au repos (sans `max_age_hours`), fraîcheur inconnue (sans `data_last_seen`).
- Fichier de la copie : `cockpit-mes-donnees-AAAA-MM-JJ.json` (`-incomplet` si une table manque), avec `complete`, `counts`, `failed`, `redacted_keys` et `tables`. Même périmètre que la sauvegarde automatique, vérifié par le test.
- `localStorage` : `cockpit-export-last` (dernière copie complète), `sante-open` (fiche demandée par un autre onglet, effacée à la lecture), `jarvis-lab-open` (document demandé à Jarvis Lab, `{ page, from }`).

## Back : pipelines qui alimentent
- **Contrôle** ([pipelines/pipeline_health.py](../../pipelines/pipeline_health.py), chaque jour à 9 h UTC, parti en pratique l'après-midi) : lit le contrat `health` de chaque collecte dans [docs/architecture/pipelines.yaml](../../docs/architecture/pipelines.yaml) (domaine, onglets, délais, réparation), interroge GitHub et la base, écrit le relevé et élague ce qui n'est plus au catalogue. Un passage est daté de son départ (`run_date`) : GitHub réécrit la date de fin quand il purge les journaux.
- **Alerte** : le même contrôle tient une issue GitHub à jour et la commente quand la liste des pannes change (ADR-45).

## Appels externes
- **Supabase REST** : seulement pour la copie, avec le jeton de l'utilisateur (RLS `authenticated`). Aucune écriture.
- **Supabase Auth** : le compte affiché, et la déconnexion.
- **Liens sortants** (`UI.Ext`) : dernier passage et page du traitement sur GitHub, consoles des services cités par la marche à suivre.
- **Télémétrie** : `data_export_downloaded`, compteurs seulement ([docs/telemetry.md](../../docs/telemetry.md)).

## Dépendances
- **Onglets** : tous ceux que cite un relevé ; Jarvis Lab dans les deux sens (mode d'emploi, écrit dans la fiche ou ouvert là-bas ; état d'une collecte). Stacks ouvre ici la fiche de la veille IA, Forme celle de Withings.
- **Pipelines** : `pipeline-health.yml`. Sans lui, l'onglet se déclare périmé au bout de 48 heures.
- **Variables d'env / secrets** : aucune côté front.

## États & edge cases
- **Contrôle arrêté** : les fiches parlent au passé (« En panne au relevé du 18 décembre ») et disent que l'état d'aujourd'hui est inconnu.
- **Aucune panne** : tableau éteint ; le volet invite à toucher une case.
- **Collecte inconnue de `TILE_NAMES`** : elle porte son libellé, raccourci, et se range en fin de domaine ; sans domaine connu, sous « Non classé ».
- **Quinze échecs ou plus** : « au moins 15 », car le contrôle ne relit que les quinze derniers passages. L'arrêt reste daté des dernières données, à défaut du dernier passage réussi.
- **Collecte qui n'a jamais réussi** : sa panne compte comme récente et allume sa case, jusqu'à quinze échecs ; la fiche dit qu'aucun passage réussi n'a été retrouvé au lieu d'inventer une date.
- **GitHub ne répond pas au contrôle** : après trois essais, il s'arrête sans rien écrire (ADR-71). Le relevé d'avant reste ; passé 48 heures, le titre dit « Le contrôle est arrêté ».
- **Mode d'emploi retiré du dépôt** : l'étape se lit sans bouton. S'il est au catalogue mais ne se lit pas, la fiche garde les étapes du relevé et le redemande à l'ouverture suivante.
- **Copie sans session** : refusée avec sa raison. Sinon la base rendrait des tables vides sans erreur, et le fichier se croirait complet.
- **Deux clics rapprochés** : une seule copie part.
- **Table qui ne répond pas** : au bout d'une minute elle est abandonnée, et la copie se termine en « incomplète », avec tout le reste.
- **Stockage du navigateur bloqué** : la copie marche, mais son rappel est perdu au rechargement de la page.
- **Déconnexion sans réseau** : la session reste ouverte, et un message le dit.

## Limitations connues / TODO
- [ ] **Migration `sql/040`** : tant qu'elle n'est pas appliquée, le statut `paused` n'arrive pas : une collecte en pause (Strava, la sauvegarde) sort du tableau au contrôle suivant, et la fiche de la sauvegarde avec elle ; la section de la copie, elle, dit que la sauvegarde ne tourne pas. Le statut `degraded`, lui, est déduit à la lecture.
- [ ] **Anciens textes de réparation** : jusqu'au premier contrôle après la mise en ligne, le relevé garde les textes d'une seule phrase ; la fiche les lit, en moins bien rangés.
- [ ] **Trois collectes sans mesure de fraîcheur** : le suivi des jeux (le cockpit écrit aussi dans ses tables), la sauvegarde et le contrôle. À cause du premier, un tableau sans panne ne s'intitule jamais « Tout fonctionne ».
- [ ] **Fichier en clair** : la copie est à garder hors du dépôt, qui est public.
- [ ] **Rappel de la copie** : propre à l'appareil et au navigateur, et montré ici seulement.
- [ ] **Relancer depuis le cockpit** : la fiche ouvre la page GitHub du traitement ; elle ne le lance pas.

## Dernière MAJ
2026-12-27 : la section de la copie dit que la sauvegarde automatique ne tourne pas, même quand elle manque au relevé ; une table qui ne répond pas n'arrête plus la copie.
2026-12-27 : le rappel de copie compte des jours du calendrier.
2026-12-23 : **refonte (ADR-69).** Un tableau d'annonciateurs sur verre noir remplace les sections à déplier ; la fiche à côté réunit l'état, les dates, la réparation et les onglets touchés. Seules les pannes de moins d'une semaine s'allument. Ajoutés : l'état écrit sous le nombre de jours, la réparation en étapes avec leurs boutons, le mode d'emploi écrit dans la fiche sur PC ou ouvert dans Jarvis Lab, le retour à la fiche, la copie proposée dans la fiche de la sauvegarde et qui continue quand on change d'onglet, la date des cases éteintes sur ordinateur, la déconnexion. Changés : un passage en échec aux données fraîches n'est plus compté comme une panne, une collecte à jour ne montre plus que son nom, et un état non mesuré ne passe plus pour « Tout fonctionne ». Retirés : le compteur « mesurées sur total », le pli mémorisé des sections, les phrases d'effet par section.

Avant : voir l'historique git de ce fichier.
