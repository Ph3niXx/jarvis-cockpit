# Mon profil

> Ce que Claude sait de toi, et ce que tu t'es engagé à faire : à relire, corriger, copier.

## Scope
mixte

## Finalité fonctionnelle
Une douzaine de textes disent qui tu es, ton travail, tes projets et tes envies. Ils servent tous les jours : la veille choisit ses articles avec eux, et on les colle dans une conversation avec Claude. Le tri des offres, lui, suit les règles rangées à côté. L'onglet répond à une question : **est-ce que c'est encore juste ?** Le titre de la fiche dit depuis quand rien n'a changé, et un bouton le confirme d'un geste.

À côté, les engagements : un objectif, une date, la prochaine action. Ceux qui sont en retard passent devant.

## Parcours utilisateur
1. Ouvre « Profil » depuis la navigation ou la recherche rapide. La ligne sous le titre dit ce qui attend, par exemple « 4 champs à relire, 1 engagement en retard ».
2. Lit le titre de la fiche, « Inchangé depuis mars », puis les textes, chacun en entier.
3. Si tout est encore vrai, « Tout est encore juste » remet les dates à jour d'un seul geste. « Annuler » prend sa place.
4. Sinon, le crayon ouvre le texte là où il est ; Ctrl+Entrée enregistre, Échap referme un texte inchangé. Ses anciennes versions s'ouvrent depuis le même endroit.
5. Lit les engagements, le plus en retard d'abord. Un appui ouvre sa fenêtre : l'état sous le nom, puis l'échéance, la prochaine action, où ça en est et les notes. De là, « C'est fait », « Repousser au 21 janvier », « Corriger » ou « Archiver ». Le résultat s'écrit sur la ligne, avec « Annuler ».
6. « Copier » demande quoi : tout, ou tout sauf la mission en cours. Le texte part dans le presse-papiers.
7. Ouvre une règle de tri pour la lire en entier : ce que les outils ont compris de ses goûts, ou ce qu'il leur a imposé.
8. « Exporter en JSON » garde une copie du profil, des engagements et de l'historique sur l'appareil.

## Fonctionnalités
- **Phrase d'état** : combien de champs n'ont pas bougé depuis plus de trois mois, combien d'engagements sont en retard. Sinon, « Profil à jour ».
- **Âge du profil** : il se dit une fois, dans le titre de la fiche. Un champ ne donne sa date que si elle s'écarte des autres.
- **Champs en entier** : rangés dans l'ordre où l'on se présente (qui, le travail, les envies).
- **Champs vides** : dix champs utiles sont attendus. Celui qui manque garde sa ligne, écrite « Vide », avec son crayon.
- **Correction sur place** : un texte ancien et inchangé propose « C'est encore juste » au lieu d'« Enregistrer ». Si l'enregistrement échoue, la saisie reste. Si le texte a changé entre-temps, un message le dit avant de le remplacer.
- **Textes commencés** : une correction, une règle ou un nouveau champ en cours restent sur l'appareil, deux mois au plus. Au retour, la saisie est déjà ouverte (celle d'une règle, dès qu'on rouvre sa fenêtre).
- **Tout confirmer** : un geste pour tous les champs anciens, qui se défait. Seules les dates changent, jamais les textes. Quand une partie a déjà été relue, le bouton dit ce qu'il confirme : « Ces 8 champs sont encore justes ».
- **Ajouter un champ** : un nom et ce que Claude doit savoir. Un nom déjà pris ouvre le champ ou la règle qui le porte, avec ce qui vient d'être écrit à la suite du texte.
- **Anciennes versions** : l'avant et l'après de chaque changement ; pour un long texte, seulement les lignes ajoutées et retirées.
- **Copie pour Claude** : deux choix, avec le nombre de textes, une estimation de la place qu'ils prennent, et le nom des champs laissés de côté.
- **Engagements** : une case par engagement, avec les jours restants ou de retard, puis son état s'il n'est pas « En cours » et la prochaine action. La case s'allume le jour de l'échéance et pendant un mois de retard ; au-delà, le retard est connu et elle s'éteint. Quand rien n'a été noté depuis trois mois, la ligne le dit, ou l'en-tête si c'est le cas de la plupart. Les engagements clos sont repliés ; « Reprendre » les rouvre. La recherche apparaît au-delà de huit et ignore les accents.
- **Gestes qui se défont** : clore, repousser de trente jours ou archiver laisse la ligne en place avec « Annuler », jusqu'à la prochaine visite.
- **Règles de tri** : les règles écrites pour les offres, les goûts relevés par le tri des offres et par la veille, à part parce qu'elles sont longues ; sur un ordinateur, elles se rangent sous les engagements. Leur fenêtre dit qui les écrit, et si un outil peut réécrire une correction.
- **Export** : un fichier daté, relu en base au moment de l'écrire. Ce que la base n'a pas pu rendre est nommé, dans le message (« Export incomplet ») et dans le fichier, qui reprend alors ce qui est à l'écran. Les réglages et les clés d'accès n'y figurent pas, pas plus qu'à l'écran ou dans la copie.

## Front : structure UI
Fichiers : [cockpit/panel-profile.jsx](../../cockpit/panel-profile.jsx), [cockpit/styles-profile.css](../../cockpit/styles-profile.css) (préfixe `pf-`). Pièces du kit : [design-system.md](../architecture/design-system.md). Route `"profile"`, chargée à l'ouverture (Tier 2).

| Bande | Matière | Contenu |
|---|---|---|
| gauche | tôle | `Head` et la phrase d'état ; `Pledges` : un verre avec une `.pf-pledge` par engagement (`Lamp`, texte), les clos dans `More` ; « Règles de tri » (`List`) dès 1 080 px |
| `.pf-read` | fiche | l'âge en titre, « Tout est encore juste » et « Copier » ; `.pf-fields`, un `ProfileField` par champ ; « Règles de tri » sous 1 080 px ; l'export |

- Une colonne sous 800 px, deux bandes au-dessus (`Page` en `is-split`, chacune garde sa place au défilement). De 620 à 799 px, les engagements sont sur deux colonnes ; dès 800 px, chacun montre aussi sa dernière note ; de 620 à 799 px et de 1 080 à 1 499 px, l'intitulé d'un champ passe à gauche de son texte ; dès 1 500 px, les champs sont sur deux colonnes.
- Fenêtres (`Sheet`), sur la fiche sauf la copie : engagement (« Enregistrer » dans l'en-tête), règle de tri (boutons de saisie collés en haut), versions d'un champ, copie.
- Une seule action pleine à la fois : « Tout est encore juste » s'atténue quand un champ est ouvert.
- Plier ou déplier le téléphone garde la lecture au même endroit (`Page`), la fenêtre ouverte et une saisie en cours, ramenée à l'écran si elle en sort.

## Front : fonctions JS
| Fonction | Rôle | Fichier |
|----------|------|---------|
| `PanelProfile()` | L'onglet : lit `window.PROFILE_DATA` à chaque rendu ; gestes `save`, `redate`, `confirm`, `confirmAll`, `savePledge`, `gesture`, `undo`, `copyAll`, `exportAll` | panel-profile.jsx |
| `isTechnical(key)`, `isSecret(key)`, `isRule(key)`, `isNamed(key, name)` | Trient les lignes de `user_profile` : réglages masqués, clés d'accès, règles de tri, nom déjà pris. `isSecret` part de la règle de l'export de Santé | panel-profile.jsx |
| `readRows(rows, history)`, `ageOf(fields)`, `ownAge(row, common)` | Champs datés, titre de la fiche, date d'un champ qui s'écarte des autres | panel-profile.jsx |
| `daysLeft(date)`, `isLate(pledge)`, `byDeadline(a, b)`, `postponed(date)`, `quietSince(pledge)` | Échéances, comptées de minuit à minuit | panel-profile.jsx |
| `partsOf(change)`, `versionsOf(history, key)` | Avant et après, ou lignes ajoutées et retirées | panel-profile.jsx |
| `whereKeys(keys)`, `byDate(rows)` | Confirmer plusieurs champs en une requête, et rendre à chacun sa date | panel-profile.jsx |
| `send(path, method, body)`, `sendPledge(payload, id)` | Dates des champs et engagements, écrits par `sb.write`, puis oubli des lectures du profil ; lèvent si la base refuse ou ne trouve aucune ligne, l'écran garde alors l'ancien état | panel-profile.jsx |
| `held()`, `hold(key, draft)`, `joined(value, back, typed)` | Textes commencés, gardés sur l'appareil avec celui d'où ils partent (`from`, comparé par `UI.drafts.follow`) ; un texte de plus se met à la suite | panel-profile.jsx |
| `notRead(parts)` | Ce que l'export n'a pas pu relire | panel-profile.jsx |
| `useAim()` | Rend le focus au bon élément quand un bouton disparaît avec son geste | panel-profile.jsx |
| `Pledges`, `Pledge`, `PledgeLamp`, `PledgeSheet` | Engagements et leur fenêtre | panel-profile.jsx |
| `ProfileField`, `TextEditor`, `NewField`, `RuleSheet`, `VersionsSheet`, `CopySheet` | Un champ, sa correction, son ajout, une règle, ses versions, la copie | panel-profile.jsx |
| `loadProfile(fresh)`, `saveProfileField(key, value)`, `loadPanel("profile")` | Les textes lus et écrits, pour tous les onglets ; les trois lectures, rangées dans `window.PROFILE_DATA` | lib/data-loader.js |

Les fonctions de lecture sont testées par [tests/test_profile_panel.mjs](../../tests/test_profile_panel.mjs), les gestes par [tests/smoke_jobs_panel.mjs](../../tests/smoke_jobs_panel.mjs) (à lancer à la main).

## Back : sources de données
| Table | Colonnes lues ou écrites | Remarque |
|-------|--------------------------|------------|
| `user_profile` | lit et écrit `key, value, updated_at`, en fusion sur `key` ; confirmer n'écrit que `updated_at` | sert aussi de magasin de réglages (`HIDDEN`, `stacks.*`) et de clés d'accès, masqués ici |
| `commitments` | lit les lignes non archivées ; écrit `label, deadline, status, next_action, last_movement, last_movement_at, notes, archived_at`, seulement ce qui a changé | aucune suppression : archiver date la ligne |
| `user_profile_history` | lit `field_key, value_before, value_after, changed_at` : 60 dernières lignes à l'écran, tout pour l'export | jamais écrite par l'écran |

L'historique est tenu par le déclencheur `trg_user_profile_history` (fonction `log_user_profile_change()`), qui note chaque changement de texte ; confirmer un champ sans le modifier n'y laisse rien. La définition des trois tables et du déclencheur n'est pas dans le dépôt ; seuls les réglages de la fonction y sont ([sql/029](../../sql/029_lock_security_definer_rpcs.sql), [sql/036](../../sql/036_rls_close_jobs_read.sql)).

## Back : pipelines qui alimentent
- **`veille_picks`** ([pipelines/veille_picks.py](../../pipelines/veille_picks.py)) : lit sept champs du profil pour choisir les articles du jour, réécrit `veille_pref_rules` d'après les votes.
- **Routine Jobs Radar** (distante) : lit `job_pref_rules` et `job_pref_observed`, réécrit la seconde le lundi, dès trois nouveaux avis.
- **Onglet Jobs** : corrige aussi `job_pref_rules`, par la même fonction.

## Appels externes
- **Supabase REST** : `user_profile`, `user_profile_history`, `commitments`, relus à chaque passage sur l'onglet.
- **localStorage** : `drafts`, les textes commencés (`profil.<champ>`, `profil.+` pour un nouveau), 60 jours.
- **Presse-papiers** et **téléchargement** : `UI.copy`, `UI.download` (`profile_export_<date>.json`).
- **Télémétrie** : `profile_field_saved` `{key}`, `profile_payload_copied` `{mission}` (`general` ou `mission`), `profile_exported` `{fields}`.

## Dépendances
- **Onglets liés** : `jobs` lit la fourchette de salaire et les règles, `atlas` et `mediatheque` leur réglage ; `stacks` y range les plafonds notés à la main (`stacks.gemini_*`). Chaque enregistrement est reporté dans `window.PROFILE_DATA`, que les trois premiers lisent aussi.
- **Variables d'env / secrets** : aucune côté front.

## États & edge cases
- **Profil vide** : dix lignes « Vide » à remplir, et rien à copier.
- **Aucun engagement** : l'écran le dit et propose d'en ajouter un.
- **Profil non lu** : écran « La base n'a pas répondu », avec « Réessayer » ; déjà affiché, l'onglet garde ses textes et un message le dit.
- **Engagements ou historique non lus** : « Lecture incomplète » les nomme sous le titre, et l'onglet n'affirme rien sur eux.
- **Échec d'écriture** : la saisie reste, ou rien ne change à l'écran, avec un message.
- **Fenêtre fermée avec une saisie** : confirmation demandée ; un engagement commencé n'est pas gardé.
- **Clé d'accès** (nom avec `token` ou `secret`, par exemple, ou finissant par `_key`) et réglages connus (`HIDDEN`) : ni affichés, ni copiés, ni exportés, et refusés comme nom de champ.
- **Règle réécrite par un outil** : sa date vient de l'historique si elle est plus récente que celle de la ligne.
- **Texte effacé** : le champ redevient « Vide » et ses versions gardent l'ancien texte.
- **Date absente ou illisible** : ni âge, ni retard.
- **Retour dans l'onglet** : pendant dix minutes, la recherche, les champs en correction et la fenêtre ouverte (engagement ou règle) sont repris. Un engagement parti entre-temps ne rouvre rien.

## Limitations connues / TODO
- [ ] Les versions d'un champ viennent des 60 derniers changements du profil.
- [ ] Un engagement archivé reste en base, mais ni l'écran, à la visite suivante, ni l'export ne le montrent.
- [ ] La date d'un enregistrement vient de l'horloge de l'appareil.
- [ ] La place estimée (mots × 1,3) est un ordre de grandeur, pas un compte de jetons.
- [ ] Une modification faite sur un autre appareil n'apparaît qu'au prochain passage sur l'onglet.

## Dernière MAJ
2026-12-23 : **refonte (ADR-69).** L'âge du profil est le titre de la fiche, avec le geste qui le confirme ; les champs se lisent en entier et se corrigent sur place ; les engagements en retard passent devant. Ajoutés : « Tout est encore juste » et son annulation, l'état « Vide », les règles de tri à part, les versions par lignes, clore, repousser ou archiver en un geste qui se défait, les textes commencés gardés. Retirés : le terminal, les étiquettes de fraîcheur, les jetons par ligne, la jauge de complétude, le bandeau « Identité déclarée » et le tri au choix des engagements.

2026-11-24 : retrait des faits appris, des entités et des questions, nourris par l'assistant local (ADR-57). Avant : voir l'historique git de ce fichier.
