# Veille outils

> Trouver l'outil qui fait ce qu'on cherche et savoir l'installer : intégrations de Claude, outils d'IA et nouveautés, derrière une seule recherche.

## Scope
pro

## Finalité fonctionnelle
L'onglet répond à une question : **quel outil existe pour faire telle chose, et comment je l'installe ?** Une recherche, trois vues, une fiche par outil.

1. **Pour Claude** : ce qui se branche à Claude (serveurs MCP, skills, plugins, connecteurs) ou s'en sert (IDE, frameworks, agents, SDK), avec la marche à suivre pour l'installer.
2. **Outils d'IA** : ceux qui existent au-delà de Claude, rangés par usage et par prix.
3. **Nouveautés** : ce qui a changé chez Claude, relevé par relevé, avec la façon de l'appliquer et un suivi.

Une recherche interroge les trois à la fois : la vue **Tout** réunit alors leurs réponses.

Plus rien n'alimente ces tables (voir « Back, pipelines »). L'écran le dit une fois, sous le titre, avec la date du dernier relevé lue dans les données ; il ne promet aucune cadence.

## Parcours utilisateur
1. Ouvre « Outils », qui reprend à la dernière vue consultée. Sous le titre, la date du dernier relevé ; dessous, la recherche, les trois vues avec leur nombre de fiches, puis les filtres de la vue ouverte.
2. Demande un outil comme il le dirait : « un outil pour lire des PDF ». Les premières réponses de chaque vue s'affichent ensemble : la vue qui répond le mieux en tête, la réponse la plus proche d'abord, les nouveautés après les outils. « Voir les 18 autres » ouvre une vue en entier.
3. Sans idée précise, parcourt les derniers ajouts, touche un type, ou ouvre « Filtrer » : le rôle, l'ordre et les étiquettes.
4. Ouvre une fiche : à droite de la liste quand l'écran est assez large, où celle du premier outil est déjà ouverte ; par-dessus la liste sinon.
5. Lit à quoi sert l'outil, copie la commande d'installation ou suit la marche indiquée, voit ce que l'outil peut lui apporter. Toucher une étiquette montre les intégrations qui la portent ; toucher un outil voisin ouvre sa fiche.
6. Pose une priorité, écrit une note, épingle l'outil ou l'écarte. Un outil écarté quitte la liste : sa place garde un bouton « Annuler » jusqu'au geste suivant.
7. Retrouve ce qu'il a écarté avec « Écartés », dans « Filtrer » ou, pour les outils d'IA, dans la liste des usages, et le réactive. Une recherche le montre aussi, à la fin, sous « Mis de côté ».
8. Ajoute une intégration avec le bouton « + » : un nom et une phrase suffisent. Après une recherche sans réponse, le nom est déjà rempli.
9. Dans les outils d'IA, choisit un usage et un prix. Dans les nouveautés, lit la dernière synthèse, puis dit de chaque piste « J'ai appliqué », la commence ou l'écarte.

## Fonctionnalités
- **Recherche en français courant** : sans accents, sans majuscules, sans les mots creux d'une demande. Un mot vaut par sa racine et par ses équivalents français et anglais : « navigateur » trouve « browser », mais « mail » passe avant « mailbox ». Un usage se trouve par le mot qu'on tape : « réunion » mène aux outils de « Métier RTE et cérémonies ». Un verbe passe-partout (« créer », « suivre ») départage les réponses sans en amener : « créer un organigramme » ne ramène pas tout ce qui sert à créer. Un mot rare pèse plus qu'un mot courant, le nom plus que la description, et la description plus que ce qu'on ferait de l'outil ; un nom qui ne dit que ce qu'on demande passe devant. Les notes personnelles sont cherchées aussi. Nommer un outil en entier ne ramène que lui et les fiches qui le citent.
- **Une recherche, trois vues** : « Tout » donne les cinq premières réponses de chaque vue, ou toutes jusqu'à sept, puis ce qui est mis de côté. Il commence par la vue qui a l'outil nommé, sinon par celle dont la plus grande part réunit tous les mots : « générer des images » ouvre sur les outils d'IA, « relire du code » sur les intégrations de Claude. Les filtres posés avant n'y jouent pas, pour qu'un réglage oublié ne cache jamais une réponse ; ils reviennent quand la recherche s'efface. Si aucune fiche ne réunit tous les mots, une phrase le dit et les plus proches s'affichent.
- **Pour Claude** : neuf types à toucher ; dans « Filtrer », le rôle (enrichit Claude ou utilise Claude), l'ordre (par date ou par nom) et les étiquettes les plus portées par les résultats, cumulables. Les outils épinglés ou prioritaires passent devant ; par date, ceux sans marche à suivre passent derrière.
- **Outils d'IA** : seize usages, le terrain direct d'abord, chacun avec le critère qui aide à choisir. « Ton terrain » et « Hors de ton terrain » se choisissent dans la même liste ; à côté, gratuit, freemium ou payant.
- **Nouveautés** : les pistes, relevé par relevé, les plus prioritaires d'abord ; la dernière synthèse ouvre le relevé dont elle parle. Quatre rubriques et un filtre « Priorité haute ». Au pied de la fiche, des gestes : « J'ai appliqué », « Commencer », « Écarter », puis « Reprendre » ou « Remettre » ; l'état, lui, se lit dans la fiche et dans la liste.
- **Commande prête à coller** : séparée de la remarque qui l'accompagne, complétée quand le relevé l'abrège, copiée d'un toucher ; une seconde façon de faire s'affiche dessous. Un serveur MCP reçoit la commande qui le déclare à Claude, pas celle qui le lancerait seul. Sans commande, la marche à suivre en clair. Un outil d'IA qui figure aussi parmi les intégrations en reprend l'installation et le lien.
- **Lignes qui vont au fait** : le nom, l'éditeur et le type quand le nom ne les dit pas déjà, ou le prix pour un outil d'IA, puis une ligne de description sans son préambule, deux dans les outils d'IA, où elle seule départage. Par paquets de 40. Pendant une recherche, deux lignes, autour du mot trouvé.
- **Outils voisins** : dans la fiche d'une intégration, jusqu'à quatre autres qui partagent ses étiquettes les plus rares. Pendant une recherche, et en permanence sur un très grand écran, la fiche d'un outil d'IA met en face les prix de ceux du même usage.
- **Suivi personnel** : priorité, note enregistrée en quittant le champ, épingle, écarter ou réactiver. Chaque geste se voit aussitôt et aboutit même si l'on change d'onglet. S'il ne peut pas être enregistré, la fiche le dit et revient en arrière. Une note pas encore enregistrée attend dans son champ, même si l'application se ferme. Fiche refermée ou onglet quitté entre-temps, un message l'annonce et y ramène d'un toucher.
- **Écartés et traités à part** : ils sortent de la liste et des nombres. Un filtre, présent seulement s'il y en a, ne montre qu'eux.
- **Ajout à la main** : nom, utilité, type, rôle, installation et site ; le reste est replié. Une saisie interrompue se retrouve en rouvrant la fenêtre, même si l'application s'est fermée entre-temps ; « Effacer la saisie » repart de zéro. Un identifiant déjà pris est signalé sous son champ. Une réponse arrivée après la fermeture de la fenêtre s'annonce sans déplacer personne, avec « Voir la fiche », ou « Reprendre » si la base a refusé.
- **Clavier** : Entrée mène de la recherche aux résultats, les flèches parcourent la liste. Fiche ouverte, J et K passent à la suivante ou à la précédente et O ouvre le site. Quand un bouton disparaît après son geste, comme « Annuler », le clavier reprend juste à côté, jamais en haut de la page.

## Front : structure UI
Fichiers : [cockpit/panel-veille-outils.jsx](../../cockpit/panel-veille-outils.jsx) (rendu, recherche, écritures) et [cockpit/styles-veille-outils.css](../../cockpit/styles-veille-outils.css) (placement, préfixe `vo-`). Route `"veille-outils"`.

| Zone (`Split`) | Matière | Contenu |
|---|---|---|
| liste | tôle | `Head` : la date du relevé et, dans Pour Claude et « Tout », le bouton d'ajout ; `.vo-controls` : `Search` et « Filtrer », `Seg` des vues, filtres de la vue ; `Strips`, d'un trait pour Pour Claude et dans une vue pendant une recherche, par `Section` ailleurs (vue, usage ou relevé) |
| fiche | fiche | `EcoFiche`, `PanoFiche`, `NewsFiche` ou `SummaryFiche` : le nom et l'origine (`.vo-from`), ce qui se lit (`.vo-read`), puis ce qui est à soi et les fiches voisines (`.vo-side`) ; au pied, « Ouvrir le site », l'épingle et le statut, ou les seuls gestes de suivi d'une nouveauté, dont le lien est sous le titre |

- Le vocabulaire d'une vue (table, champ de note, filtres, télémétrie, phrases) tient dans `VIEWS`, en tête du fichier, et les usages, avec les mots qui y mènent, dans `USES`. La recherche tient ses équivalents dans `SAME`, ses tournures dans `PHRASES`, ses mots creux dans `EMPTY_WORDS` et ses verbes passe-partout dans `SIDE_WORDS`.
- Filtres : `Chips` et repli `.vo-refine` pour Claude, deux `Select` pour les outils d'IA, `Chips` aux nouveautés. Au doigt ou sur une page étroite, une seule rangée à faire glisser ; à la souris, tous visibles, dix étiquettes au plus. Aucun filtre sur une vue vide ou qui n'a pas répondu.
- Sous 800 px de zone utile, la fiche s'ouvre dans un `Sheet`. De 540 à 800 px, la recherche et les vues se mettent côte à côte, sauf pendant une recherche, où le champ prend toute la largeur. Dès 1 500 px, la liste s'élargit et montre deux lignes de description, la fiche passe sur deux colonnes et compare les prix du même usage même hors recherche.
- La vue ouverte est la dernière consultée ; si elle n'a aucune ligne, la première qui en a, sans que l'autre soit oubliée.
- La recherche, les filtres et la fiche ouverte (`UI.useKept`) survivent au pliage du téléphone et à un détour par un autre onglet. La fiche montrée d'office reste ouverte elle aussi, dès qu'on l'a fait défiler (`onHold` de `Split`). Les gestes en route, leurs échecs, les notes en cours et la saisie d'un ajout vivent à côté, dans `desk` : changer d'onglet ne les perd pas ; `UI.drafts` garde les deux derniers sur l'appareil.
- La bande d'un outil qu'on vient d'écarter reste à sa place, réduite à « Annuler » (`.vo-gone`), jusqu'au prochain changement de vue, de filtre ou de statut. Dans « Tout », il rejoint « Mis de côté » et sa fiche reste ouverte.

## Front : fonctions JS
La recherche, les lignes, l'installation, les prix, les étiquettes, la date du relevé et les écritures sont testés sous node par [tests/test_signals_ideas_tools.mjs](../../tests/test_signals_ideas_tools.mjs), avec le chargeur.

| Fonction | Rôle | Fichier |
|----------|------|---------|
| `PanelVeilleOutils()` | L'onglet : recherche, vues, filtres, fiche ouverte, écritures, clavier | panel-veille-outils.jsx |
| `installOf(hint, row)` | Consigne du relevé en `{ command, other, where, note }`, `{ note }` ou rien ; `other` est une seconde commande. Complète `mcp add`, `skills add` et les dépôts sans adresse ; le paquet d'un serveur MCP devient `claude mcp add` | panel-veille-outils.jsx |
| `wordsOf(q)` | Mots utiles d'une demande : racines, équivalents, poids | panel-veille-outils.jsx |
| `findAll(rows, words)` | Réponses des trois vues, de la plus proche à la moins proche ; `holds` dit si une fiche réunit tous les mots, `fit` si son nom ne dit que ça | panel-veille-outils.jsx |
| `firstViews(lists, rows, words)` | Les vues qui ont une réponse, celle qui répond le mieux d'abord | panel-veille-outils.jsx |
| `gist(text, row)`, `excerpt(text, words)` | Ligne de description : sans ce que le nom dit déjà, ou autour du mot trouvé | panel-veille-outils.jsx |
| `placed(news, summary)` | Les nouveautés dans l'ordre ; la synthèse avant celles de son relevé, jamais avant de plus récentes | panel-veille-outils.jsx |
| `priceOf(row)`, `asideOf(row)` | Le prix en une phrase, et la remarque qui n'en est pas un | panel-veille-outils.jsx |
| `tagsOf(row)` | Étiquettes d'usage, sans doublon, sans type ni provenance ; `near` en tire les fiches voisines | panel-veille-outils.jsx |
| `surveyDay(rows)` | Dernier jour où au moins cinq fiches ont été vues : un ajout à la main n'est pas un relevé | panel-veille-outils.jsx |
| `patchRow(row, patch, view, quiet)` | Une file par fiche : le geste s'affiche tout de suite et part après le précédent | panel-veille-outils.jsx |
| `writeRow(row, patch, view, quiet)` | `sb.write("PATCH", …)`, qui échoue si aucune ligne n'est touchée ; puis copie de la ligne (jamais de mutation), cache du chargeur vidé, télémétrie ; en cas d'échec, retour en arrière et message sur la fiche, ou message bref si elle n'est plus à l'écran | panel-veille-outils.jsx |
| `saveNote(row, text, view)`, `holdNote(id, text)` | Enregistre une note, sans envoyer deux fois le même texte ; garde le brouillon jusqu'à la réponse de la base | panel-veille-outils.jsx |
| `setStatus(status)` | Change le statut, laisse « Annuler » à la place, passe à la fiche suivante | panel-veille-outils.jsx |
| `addEcoManual(payload)` | `POST claude_ecosystem` ; 409 : identifiant pris ; 401 ou 403 : session expirée | panel-veille-outils.jsx |
| `safeHtml(md)` | `marked` puis `DOMPurify` ; une balise du relevé reste du texte, un lien n'en est un que s'il mène au web ; sans bibliothèque, texte échappé | panel-veille-outils.jsx |
| `T2.veille_outils()`, `T2.claude_ecosystem()`, `T2.ai_landscape()` | Lecture paginée des trois tables | lib/data-loader.js |
| `buildVeilleOutils(rows, ecoRows, panoRows)` | Sépare la dernière synthèse, date chaque ligne, calcule la date du dernier relevé de chaque vue | lib/data-loader.js |
| `veilleFreshness(iso, maxAgeDays, now)` | Date d'un relevé ; `stale`, arrêté, au-delà de 14 jours pour les nouveautés, 45 pour les deux autres vues | lib/data-loader.js |

## Back : sources de données

### Table `claude_veille` (Nouveautés, 15 colonnes)
Droits : lecture et mise à jour authentifiées ; ajout et suppression réservés au service. Migration `sql/011_claude_veille.sql`.

- Identité : `id`, `run_date`, `created_at`
- Rubrique : `category` (`jarvis_applicable`, `claude_general`, `complementary_tools`, `other_news`, `_summary` pour la synthèse)
- Contenu : `title`, `source_url`, `source_name`, `summary`, `applicability`, `how_to_apply`, `trend_context`
- Tri : `priority` (`high`, `medium`, `low`), `effort` (`XS` à `L`)
- Suivi : `status` (`new`, `in_progress`, `applied`, `dismissed`), `notes`

100 lignes, dont 10 synthèses ; dix relevés, du 2026-04-25 au 2026-09-28.

### Table `claude_ecosystem` (Pour Claude, 19 colonnes)
Droits : lecture, ajout et mise à jour authentifiés. Migration `sql/012_claude_ecosystem.sql`.

- Identité : `id`, `slug` (unique), `name`, `added_date`, `last_seen`, `created_at`, `updated_at`
- Classement : `direction` (`inbound`, `outbound`, `both`), `type` (neuf valeurs), `vendor`, `tags`
- Contenu : `source_url`, `description`, `applicability`, `install_hint`
- Suivi : `status` (`active`, `dismissed`, `archived`), `user_priority`, `is_pinned`, `user_notes`

643 lignes, dernier relevé le 2026-09-30.

### Table `ai_landscape` (Outils d'IA, 21 colonnes)
Droits : lecture, ajout et mise à jour authentifiés. Séparée de `claude_ecosystem` (ADR-51). Migration `sql/034_ai_landscape.sql`.

- Identité : `id`, `slug` (unique), `name`, `added_date`, `last_seen`, `created_at`, `updated_at`
- Classement : `use_case` (dix-sept valeurs), `relevance` (`core`, `context`), `vendor`, `tags`
- Prix : `pricing_tier` (`free`, `freemium`, `paid`), `pricing_note`
- Contenu : `source_url`, `description`, `applicability`, `meta_note`
- Suivi : `status`, `user_priority`, `is_pinned`, `user_notes`

99 lignes, toutes du 2026-08-31 ; aucune n'a de lien, d'éditeur ni d'étiquette.

## Back : pipelines qui alimentent
**Aucun en service.** Les deux tâches planifiées qui écrivaient les nouveautés et les intégrations ne sont plus sur le compte ; les outils d'IA n'ont jamais été rafraîchis depuis leur création. Aucune ligne de `pipeline_health` ne couvre cet onglet : les dates affichées viennent des données.

## Appels externes
- **Supabase REST** : lecture des trois tables à l'ouverture ; `PATCH` d'une ligne (statut, note, priorité, épingle) ; `POST claude_ecosystem` pour un ajout.
- **Liens** : http(s) seulement, dans un nouvel onglet. Sans adresse connue, « Chercher sur le web » lance une recherche Google sur le nom de l'outil.
- **localStorage** : `vo.tab`, `vo.eco.typeFilter`, `vo.pano.useCase`, `vo.pano.zone`, `vo.pano.price`, `vo.priFilter`. Une valeur inconnue revient au réglage par défaut. La recherche, les autres filtres et la fiche ouverte tiennent dix minutes, en mémoire. Les brouillons sont dans `drafts`, commun à tout le cockpit : `outils.note:<id>` et `outils.ajout`, soixante jours.
- **Télémétrie**, après une écriture réussie : `veille_outils_status_changed`, `veille_outils_notes_saved`, `ecosystem_*`, `panorama_*`, `ecosystem_added_manual` ([docs/telemetry.md](../../docs/telemetry.md)).

## Dépendances
- **Onglets** : aucun lien avec un autre onglet.
- **Pipelines** : aucun en service.
- **Variables d'env / secrets** : aucune.

## États & edge cases
- **Chargement** : écran d'attente commun.
- **Une table sans réponse** : sous le titre, « Lecture incomplète » la nomme et propose « Réessayer ». Sa vue le dit aussi (« Les nouveautés n'ont pas pu être lues »), avec le même bouton, sans filtre ni nombre ; les deux autres restent utilisables. Si c'est `claude_ecosystem`, l'ajout à la main se retire aussi. Aucune des trois ne répond : écran d'erreur commun.
- **Table vide** : une phrase, sans nombre, sans date et sans filtre.
- **Retour dans l'onglet** : la vue est la dernière consultée ; pendant dix minutes, la recherche, les filtres, la longueur de la liste et la fiche ouverte sont repris.
- **Rien ne correspond** : la phrase dit où l'on a cherché, avec le geste utile (« Effacer la recherche », « Revenir à tous les résultats », « Effacer les filtres ») ; sur grand écran, la fiche propose l'ajout à la main.
- **Demande incomplète** (« un outil pour ») : la liste reste entière tant qu'aucun mot ne dit quoi.
- **Écriture refusée, ou réseau absent** : message au bas de la fiche (« Échec de l'enregistrement : rien n'a changé, réessaie. », ou « Hors connexion : rien n'a été enregistré. ») et valeur d'avant rétablie. Une note reste dans son champ, et le message dit qu'elle repartira quand on quittera la fiche.
- **Onglet rouvert avant la réponse de la base** : le geste reste affiché, puis se confirme ou s'annule sous les yeux.
- **Gestes rapprochés sur une fiche** : envoyés l'un après l'autre, aucun n'est perdu. Les boutons du pied appartiennent à leur fiche : un second appui ne touche jamais la suivante.
- **Ajout refusé** : l'écran dit pourquoi (identifiant déjà pris, session expirée, hors connexion, échec, ou ajout non confirmé si la base ne rend pas la ligne) et garde la saisie.
- **Textes du relevé** : tirets cadratins et marques de Markdown sont nettoyés à l'affichage, jamais dans une commande.

## Limitations connues / TODO
- [ ] **Aucune source ne réalimente ces tables.** Relancer une veille ou acter l'arrêt est une décision du propriétaire ; à déclarer ensuite dans `docs/architecture/pipelines.yaml`, pour que Santé la surveille.
- [ ] **Outils d'IA sans liens** : 16 sur 99 reprennent celui d'une intégration, les autres passent par une recherche web.
- [ ] **Commandes non vérifiées** : l'écran complète une écriture abrégée, il ne sait pas si le paquet existe encore. 213 intégrations ont une commande, 419 une simple consigne, 11 rien.
- [ ] **Relevé gonflé** : 136 intégrations de type `other`, dont des partenaires sans rien à installer ; étiquettes en double (`agent` et `agents`), réunies à l'affichage seulement.
- [ ] **Recherche, lignes et voisins calculés** : l'ordre des réponses, les équivalents, la description raccourcie et les outils voisins suivent des règles automatiques, pas une relecture. Un besoin que les fiches ne nomment pas ne trouve rien, ou un outil proche ; 91 intégrations n'ont pas de voisin. La fiche garde toujours le texte entier.
- [ ] **Descriptions en anglais** : une partie du relevé n'est pas traduite.
- [ ] **Outils d'IA** : pas d'ajout à la main ; `relevance` est un jugement daté et les prix sont des ordres de grandeur.

## Dernière MAJ
2026-12-23 : **refonte (ADR-69).** Une liste dense et une fiche, à la place de 643 cartes qui portaient chacune leurs boutons et leur note. Nouveau : la recherche commune aux trois vues, en français courant ; la commande isolée et copiable, `claude mcp add` pour les serveurs ; les outils voisins ; « Annuler » à la place de l'outil écarté ; « Écartés » et « Traitées » comme filtres. Les vues s'appellent maintenant Pour Claude (Catalogue), Outils d'IA (Panorama) et Nouveautés. Retirés : les quatre chiffres par vue, les phrases d'introduction, les colonnes entrants et sortants (devenues un filtre), la case « Masquer » et ses trois réglages gardés, les priorités moyenne et basse comme filtres des nouveautés.

2026-11-24 : écritures fiables, catalogue complet et paginé, dates lues dans les données. Avant : voir l'historique git de ce fichier.
