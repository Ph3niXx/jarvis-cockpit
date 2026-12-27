# Stacks et limites

> Les quotas gratuits qui font tourner le cockpit : lequel est le plus près de lâcher, ce qui le remplit, et où aller voir.

## Scope
mixte

## Finalité fonctionnelle
Le cockpit vit sur trois offres gratuites : Gemini résume la veille, Supabase garde les données, GitHub lance les traitements. L'onglet répond à une question : est-ce qu'un quota va lâcher ? Quand rien n'approche, une phrase suffit et rien n'est allumé. Quand un seuil est franchi, la phrase nomme le service et sa case s'allume.

Un relevé qui manque se dit. Il ne passe ni pour un zéro, ni pour une bonne nouvelle. Et des appels qui échouent sans être refusés ne sont pas une affaire de quota : la phrase le dit aussi, et un bouton mène à Santé.

## Parcours utilisateur
1. Ouvre « Stacks » depuis la navigation ou la recherche rapide. La ligne sous le titre répond : « Aucun quota proche de sa limite », ou par exemple « Supabase est à 92 % de sa limite ».
2. Lit les deux cases, la plus proche de sa limite en tête : la part utilisée, le compte exact et une jauge où l'on voit à partir d'où la case s'allume.
3. Regarde les trente jours d'appels à Gemini, réussis et en échec. Le titre donne la conclusion ; un jour se lit au survol, au toucher ou au clavier. Si la plupart échouent, « Voir dans Santé » ouvre la fiche de la veille IA, la collecte qui en fait le plus.
4. Sur la fiche, voit ce qui prend de la place dans la base, table par table, et ce qu'a consommé Gemini.
5. Ouvre la « Console » d'un service dans un nouvel onglet pour vérifier ou agir.
6. Après un passage dans la console de Google, « Noter un plafond » recopie la cadence par minute, que l'onglet ne peut pas lire seul.
7. L'icône « Rafraîchir », en tête de l'onglet, refait le relevé sans recharger la page ; « Lu à 9 h 30 », au pied des deux cases, en donne l'heure.

## Fonctionnalités
- **Phrase d'état** : sous le titre, ce qui est proche de sa limite, sinon ce qui n'a pas pu être lu, sinon que rien n'approche. Quand la moitié au moins des appels à Gemini échouent, elle le dit : « 7 appels Gemini sur 8 échouent », ou « Aucun appel à Gemini depuis le 10 décembre » s'ils ont cessé.
- **Une case par service mesuré** : la part de la limite utilisée. Ambre à partir de 75 % pour la base et de 70 % pour Gemini, rouge à partir de 90 %. En dessous, rien n'est allumé et les repères de la jauge restent en retrait.
- **Refus du jour** : quand la moitié au moins des appels du jour sont refusés, la case de Gemini les compte à la place de sa part de quota, et dit quand le compteur repart de zéro. Quelques refus parmi des réussites viennent de la limite par minute : la case passe à l'ambre et le dit. Un refus d'avant la remise à zéro, vers 9 h, n'est plus qu'un rappel.
- **Service sans mesure** : une lecture ratée s'écrit « non lu », sans part ni jauge. GitHub ne donne pas son usage : il n'a pas de case, seulement une phrase et sa console sur la fiche.
- **Trente jours d'appels** : une barre par jour, les échecs au-dessus des réussites, et les deux totaux en légende. Un refus est un échec ; un jour sans appel vaut zéro. Le titre dit si les échecs viennent du quota, et si les appels ont cessé.
- **Détail de la base** : les huit plus grosses tables avec leur poids, puis tout le reste ; douze sur un très grand écran. Chaque barre dit la part de toute la base. Les tables d'articles ressortent, et leur part sert de titre à partir de 40 %. Sur un ordinateur, chaque table donne aussi son nombre de lignes.
- **Détail de Gemini** : la limite du jour, la dernière connue, les jetons des trente derniers jours (jour par jour sur un ordinateur), la date du dernier refus, le plafond par minute.
- **Noter un plafond** : modèle, appels par minute, limite par minute, et si la limite est atteinte aujourd'hui. Le modèle et sa limite reviennent d'une fois sur l'autre. Une limite atteinte, ou presque, commande la case le jour même ; atteinte, elle se rappelle ensuite pendant une semaine, sans alarme. Le relevé reste écrit sur la fiche avec sa date.
- **Saisie protégée** : un nombre manquant ou nul est signalé sous son champ, une fermeture avec une saisie en cours demande confirmation, et un échec d'enregistrement laisse la fenêtre ouverte avec son contenu.
- **Rafraîchir** : si la base ne répond pas, les derniers chiffres restent affichés et un message le dit ; l'icône laisse alors place à « Réessayer », sous le titre.

## Front : structure UI
Fichiers : [cockpit/panel-stacks.jsx](../../cockpit/panel-stacks.jsx), [cockpit/styles-stacks.css](../../cockpit/styles-stacks.css) (préfixe `st-`). Pièces du kit : [design-system.md](../architecture/design-system.md). Route `"stacks"`, chargée à l'ouverture (Tier 2).

| Bande | Matière | Contenu |
|---|---|---|
| gauche | tôle | `Head` : la phrase d'état et l'icône « Rafraîchir », absente quand la coque propose déjà « Réessayer » ; `.st-dials` : le verre `Dials` (une `.st-row` par service : `Lamp`, compte, `.st-gauge` ; au pied, l'heure du relevé) puis le verre `Recorder` (`Bars`, `Legend`, renvoi vers Santé) |
| `.st-read` | fiche | une `Section` par service : `.st-supabase` (`.st-tables`), Gemini (`Lines`, `.st-tokens`, `.st-gauge`, bouton), GitHub |

- Une colonne sous 800 px, deux bandes au-dessus (`Page` en `is-split`). De 620 à 799 px, les deux verres sont côte à côte et la fiche sur deux colonnes ; dès 1 080 px, une table tient sur une ligne avec son nombre de lignes, le graphique grandit et les jetons se lisent jour par jour ; dès 1 500 px, douze tables au lieu de huit et un graphique encore plus haut.
- L'arc sous une jauge (`.st-gauge::after`) part des seuils du quota (`--warn-at`, `--bad-at`) : c'est là que la case s'allume. Il ne prend toute sa couleur qu'une fois un seuil franchi (`.is-lit`).
- Les échecs prennent un rouge calme (`--st-failed`) : ils durent des semaines, ils ne doivent pas crier plus fort qu'un voyant.

## Front : fonctions JS
| Fonction | Rôle | Fichier |
|----------|------|---------|
| `PanelStacks({ onNavigate })` | L'onglet. `reload` relit, garde le relevé précédent si une lecture manque et lève une erreur ; `refresh` et `afterNote` l'appellent | panel-stacks.jsx |
| `read()` | Met en forme `window.STACKS_DATA` et ses relevés bruts (`_raw`), à chaque rendu. | panel-stacks.jsx |
| `rowsOf(now)`, `newsOf(rows, failing, told)` | Une ligne par service mesuré, triées par part ; la phrase d'état, qui ne répète pas ce que la coque dit déjà (`told`) | panel-stacks.jsx |
| `levelOf(share, quota)`, `ageOf(date)` | Ambre ou rouge selon les seuils du quota ; l'âge en jours d'un plafond noté | panel-stacks.jsx |
| `daysOf(usage)`, `failingOf(days)`, `conclusionOf(days, touched)` | Trente jours pleins ; « 7 appels Gemini sur 8 échouent » quand c'est le cas, ou depuis quand les appels ont cessé ; le titre du graphique : le mois s'il échoue, sinon le dernier jour où il y a eu des appels | panel-stacks.jsx |
| `Gauge`, `Dials`, `Recorder`, `Console`, `SupabaseDetail`, `GeminiDetail` | Rendu | panel-stacks.jsx |
| `ReadingSheet`, `faultsOf(form)`, `saveReading(reading)` | Fenêtre du plafond ; ce qui manque à la saisie, champ par champ ; une seule requête pour cinq clés, tout s'enregistre ou rien | panel-stacks.jsx |
| `buildStacks({ dbStats, gemUsage, profileRows })` | Services, quotas et seuils ; une mesure absente ne donne aucun quota | lib/data-loader.js |

Les fonctions de lecture et la saisie d'un plafond sont testées avec `buildStacks` par [tests/test_stacks.mjs](../../tests/test_stacks.mjs).

## Back : sources de données
| Table ou RPC | Ce qui est lu | Remarque |
|-------|--------------|------------|
| RPC `get_stack_stats()` | `db_size_bytes`, `top_tables[]` (douze : `table_name`, `size_bytes`, `estimated_rows`), `generated_at` | `generated_at` est l'heure écrite au pied des cases |
| RPC `get_gemini_usage_stats(p_days = 30)` | `series[] {date, calls, errors, rate_limits, tokens}`, `today_calls`, `today_rate_limits`, `total_tokens`, `last_rate_limit_at` | compte les lignes de `gemini_api_calls` |
| `user_profile`, clés `stacks.gemini_*` | `rate_limit_hit`, `peak_rpm`, `peak_rpm_limit`, `model_limited`, `observed_at` | le plafond noté à la main ; lu avec le profil au démarrage |

Une seule écriture : ces cinq clés de `user_profile`, en fusion sur `key`. Les droits des deux RPC sont dans [sql/029](../../sql/029_lock_security_definer_rpcs.sql) ; leur définition, comme celle de `gemini_api_calls`, n'est pas versionnée dans le dépôt.

## Back : pipelines qui alimentent
- **Veille IA** ([main.py](../../main.py)), **sélection du jour** ([veille_picks.py](../../pipelines/veille_picks.py)) et **vocabulaire japonais** ([jp_vocab_sync.py](../../pipelines/jp_vocab_sync.py)) : chaque appel à Gemini passe par `ask_gemini` ([media_tracker_common.py](../../pipelines/media_tracker_common.py)) et laisse une ligne dans `gemini_api_calls`, avec son statut `ok`, `error` ou `rate_limit` (refus de quota), ses jetons et sa durée. Un échec d'écriture n'arrête jamais le traitement.

## Appels externes
- **Supabase REST** : les deux RPC, relues à chaque passage sur l'onglet, et `user_profile` (un plafond noté s'écrit par `sb.write`, puis le profil est relu).
- **Consoles**, dans un nouvel onglet : Google AI Studio, le tableau de bord Supabase, la facturation GitHub. Les adresses viennent de `buildStacks`.
- **Télémétrie** : `link_clicked` par la délégation globale, rien de propre à l'onglet.

## Dépendances
- **Onglets liés** : `sante` dit si un traitement est en panne, cet onglet dit si un quota le menace, et y renvoie quand des appels échouent (`sante-open`, gardée sur l'appareil, nomme la fiche à ouvrir). `profile` range ses champs dans la même table et masque les clés `stacks.*`.
- **Globales** : `window.STACKS_DATA`, `window.cockpitDataLoader` (`loadPanel`, `unread`, `invalidateCache`), `window.sb.write`, `window.cockpitConfirm`.
- **Variables d'env / secrets** : aucune côté front.

## États & edge cases
- **Une lecture en échec** : « Lecture incomplète » la nomme sous le titre ; sa case dit « non lu », sans jauge ni part, et la fiche ne garde que ce qui est connu. Si c'est le profil, le plafond par minute dit « pas lu » et « Noter un plafond » disparaît.
- **Une taille nulle** compte comme une lecture en échec.
- **Rafraîchissement raté** : le relevé précédent reste à l'écran avec son heure. « Réessayer », ou un retour sur l'onglet, relit tout : ce qui manque encore s'écrit « non lu ».
- **Plafond noté sans limite atteinte** : le jour même, la case suit la cadence si elle franchit un seuil (les mêmes que pour le quota du jour), sinon elle garde la part du jour. Une cadence nulle est refusée dès la saisie.
- **Une alarme se dit une fois** : la case s'allume, la fiche garde le détail sans couleur.
- **Limite notée à la main que le compteur n'a pas vue** : le titre du graphique ne dit plus « aucun refus de quota ».
- **Trente barres sur un téléphone** : le doigt glisse sur le graphique et l'info-bulle suit, jour par jour.
- **Pliage du téléphone** : la lecture reste au même endroit (`Page`), la fenêtre ouverte garde sa saisie.

## Limitations connues / TODO
- [ ] GitHub n'est pas mesuré : il faudrait un jeton ayant accès à la facturation.
- [ ] Google ne publie plus la limite du jour de l'offre gratuite. L'onglet compte sur la dernière connue, 1 000 appels (ADR-03) : la vraie se lit dans Google AI Studio, page des limites.
- [ ] La taille de la base n'a pas d'historique : l'onglet ne peut pas dire quand elle sera pleine. Un relevé par semaine suffirait.
- [ ] Pas de relevé automatique : il date du dernier passage sur l'onglet ou de « Rafraîchir ».

## Dernière MAJ
2026-12-27 : un refus isolé, ou d'avant 9 h, n'annonce plus une limite atteinte ; erreurs et refus s'additionnent.
2026-12-23 : **refonte (ADR-69).** Une case par service mesuré, rangées de la plus proche de sa limite à la plus loin, et allumées seulement passé un seuil. Ajoutés : les échecs dans les trente jours d'appels et ce qu'ils disent du quota, le renvoi vers Santé quand ils dominent, la part et le nombre de lignes de chaque table, l'oubli d'un vieux plafond noté. Retirés : la phrase d'intention, les pastilles de marque, les filtres par type et par statut, les compteurs d'alertes, les alertes répétées sous chaque service, les courbes de Supabase et de GitHub (elles n'étaient pas mesurées), l'estimation « articles × 2 ».

2026-11-24 : retrait du service Claude et de tout le volet coût (ADR-58) ; une mesure absente ne s'affiche plus comme un vert. Avant : voir l'historique git de ce fichier.
