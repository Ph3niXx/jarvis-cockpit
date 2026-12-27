# Veille IA

> Ce qui est nouveau en IA depuis hier, et quoi lire d'abord, parmi une quarantaine de sources.

## Scope
pro

## Finalité fonctionnelle
L'onglet répond à une question : qu'est-ce qui est nouveau depuis hier, et que lire ? La liste montre tout ce qui est arrivé, jour par jour ; la fiche dit quoi lire d'abord, puis affiche l'article choisi. Le nombre d'un filtre est celui des lignes qu'on verra en le touchant, et aucune période n'est proposée si les articles chargés ne la couvrent pas.

Le même composant sert six onglets : Veille IA, [Claude](tab-claude.md), [Sport](tab-sport.md), [Gaming](tab-gaming-news.md), [Anime et séries](tab-anime.md) et [Actualités](tab-news.md). Cette page décrit ce qu'ils ont en commun ; les cinq autres disent seulement ce qui leur est propre.

## Parcours utilisateur
1. Ouvre « Veille IA » depuis la navigation, la recherche rapide ou Ctrl+5. La phrase sous le titre donne la nouvelle : « 3 articles choisis pour toi hier », ou « Rien de neuf depuis mardi ».
2. Regarde quoi lire d'abord : la sélection avec la raison de chaque choix, les annonces des labos, les sujets repris par plusieurs sources. Sur téléphone, le premier de ces groupes passe avant la liste, qui ne le redit pas : trois lignes, cinq sur le Duo ouvert debout, et « Voir les 4 autres » pour le reste.
3. Parcourt la liste, du plus récent au plus ancien, groupée par jour : une ligne par sujet, avec son titre, sa source, sa rubrique et son heure. Un titre non lu est en gras, et le nom du jour reste en vue.
4. Touche une ligne : l'article passe en lu et s'affiche sur la fiche, à côté de la liste ; sur téléphone, dans une fenêtre en pleine hauteur. « Lire l'article » ouvre la source dans un nouvel onglet.
5. Depuis l'article, le garde, le remet non lu, l'archive ou passe au suivant. « Aussi traité par » montre les autres sources du même sujet, lues avec lui ; « À lire ensuite » propose la suite.
6. Resserre la liste : une période, une ou plusieurs rubriques, les non lus, ou une seule source, choisie dans « Sources » ou en touchant son nom sur un article. La liste remonte d'elle-même à sa première ligne.
7. Touche « Tout marquer lu » une fois le tour fait. « Annuler » prend la place du bouton, et la liste ne bouge pas.

## Fonctionnalités
- **Phrase d'état** : la sélection qui reste à lire, sinon le nombre de sujets repris par plusieurs sources, sinon le dernier article arrivé. Si rien n'est arrivé depuis hier, elle le dit et l'onglet s'ouvre sur tout ce qui est chargé.
- **Périodes** : un jour, sept jours et tout ce qui est chargé, chacun avec son nombre de lignes. Quand les articles chargés ne remontent pas à une semaine, il en reste deux, un jour et tout.
- **Rubriques** : plusieurs à la fois ; en retoucher une la retire. Leurs nombres tiennent compte des autres filtres en place, et une rubrique vide n'est pas proposée. « Analyses » réunit les magazines qui parlent de tout. Sans résultat, un bouton efface les filtres.
- **Sources** : la liste des sources, de la plus active depuis hier à la plus calme, avec l'ancienneté de leur dernier article. En toucher une ne garde qu'elle.
- **En hausse** : la source ou la rubrique qui publie au moins deux fois plus que les jours précédents, avec au moins cinq articles d'écart : « Modèles, 12 contre 3 ». Ces nombres comptent des articles ; un clic les montre, réunis par sujet. Sur grand écran, une rubrique en hausse porte seulement une flèche. Rien ne s'affiche quand rien ne sort du lot.
- **Sélection** : les articles retenus d'après le profil et les votes, chacun avec sa raison, en bref sur la ligne et entière dans l'article. La fiche la date : « Sélection d'hier ». Un article déjà lu n'y revient pas à la visite suivante.
- **Chez les labos** : les annonces des éditeurs de modèles, sur une semaine.
- **Jour calme** : quand les deux derniers jours n'ont plus de sujet repris à lire, « Cette semaine » propose ceux des sept derniers jours.
- **Une ligne par sujet** : les articles qui parlent du même sujet sont réunis, et la ligne compte les autres sources. « À lire d'abord » range ces sujets du plus repris depuis hier au moins repris ; un billet republié tel quel ne compte pas pour une reprise. Deux paquets publiés ensemble avec presque les mêmes notes ne font qu'une ligne.
- **Lu et non lu** : ouvrir un article marque son sujet lu dans tout le cockpit, Brief, Top et Revue compris. Un bouton le remet à lire. Avec « Non lus », l'article qu'on vient d'ouvrir reste en place jusqu'au prochain changement de filtre.
- **Garder** : la ligne porte un signet plein, et « Gardés », à droite du titre avec leur nombre, retrouve les articles mis de côté, même quand ils ont quitté les articles chargés. La marque est la même que dans la Revue. Remettre à lire un article gardé le retire des gardés : le message le dit et permet d'annuler.
- **Archiver** : le sujet quitte la liste et une ligne « Article archivé, Annuler » tient sa place. « 2 articles archivés », en fin de liste, permet de les retrouver et de les désarchiver.
- **Tout marquer lu** : porte sur toute la liste filtrée, au-delà des lignes affichées. « Annuler » ne défait que ce geste : un article ouvert ou gardé depuis reste comme on l'a laissé.
- **Textes nettoyés** : en-têtes et formules d'arXiv, renvois « lire la suite », titres en capitales, mots-clés et sommaires collés au texte. Un extrait finit à la fin d'une phrase, à défaut sur un mot entier et des points de suspension ; les mots restent ceux de la source.
- **Clavier** : J et K pour l'article suivant ou précédent, O pour ouvrir la source, M pour lu ou non lu, G pour garder, E pour archiver, Échap pour refermer. J et K reprennent là où l'on en était. Haut et Bas passent d'une ligne à l'autre.

## Front : structure UI
Fichiers : [cockpit/panel-veille.jsx](../../cockpit/panel-veille.jsx), [cockpit/styles-veille.css](../../cockpit/styles-veille.css) (préfixe `vl-`), calculs purs dans [cockpit/lib/veille-view.js](../../cockpit/lib/veille-view.js). Pièces du kit : [design-system.md](../architecture/design-system.md). Route `updates`, chargée à l'ouverture ; props de la route dans la table `PANELS` de [cockpit/app.jsx](../../cockpit/app.jsx) : `corpus="VEILLE_DATA"`.

L'onglet est un `Split` : la liste sur la tôle, la fiche à côté dès 800 px de zone utile, dans une fenêtre en dessous.

| Zone | Matière | Contenu |
|---|---|---|
| Liste | tôle | `Head` (phrase d'état, `.vl-saved` à droite du titre) ; `.vl-first` (« À lire d'abord » en bandes, sous 800 px) et `.vl-mid` (« Chez les labos », de 620 à 799 px) ; `.vl-dash` (verre noir, seulement s'il a quelque chose à dire) ; `.vl-all` : `.vl-bar` (périodes, « Sources »), `.vl-filters` (rubriques, puis `.vl-state` : non lus et « Tout marquer lu », ou « Annuler »), un `.vl-day` par jour, `.vl-archived` |
| Fiche, rien d'ouvert | fiche | `Front` : un bloc par raison de lire, `.vl-story` avec extrait ou lignes `.vl-brief` |
| Fiche, article ouvert | fiche | `.vl-back` (retour à la première page), puis `Article` : titre, `.vl-from` (rubrique, source à toucher pour ne voir qu'elle, format, heure), raison du choix, texte, « Aussi traité par », « À lire ensuite » ; au pied, « Lire l'article » et les quatre gestes |

- La liste s'allonge par paquets de 40 (`UI.Rest`) ; au bout de « Tout », `.vl-end` dit jusqu'où remontent les articles chargés. Le nom du jour colle en haut ; un titre tient sur cinq lignes au plus, assez pour ne pas être coupé. Après un filtre, la liste remonte si sa première ligne est hors de vue.
- Sous 800 px, une ligne que « À lire d'abord » montre déjà est masquée dans la liste (`.is-told`, et `.is-told-wide` de 620 à 799 px, où cinq sujets tiennent sur deux colonnes). S'il n'en reste aucune, `.vl-rest` dit « Rien d'autre depuis hier ».
- Les gestes du pied sont des pictogrammes nommés sous 1 180 px, avec leur mot au-delà. Un article gardé a le signet plein, un article lu l'enveloppe ouverte.
- Sur la fiche, chaque sujet a son extrait dès 1 080 px ; en dessous, seul le premier le garde, et les bandes du téléphone n'en ont pas. La raison d'un choix et les nouveautés d'une version se lisent à toutes les largeurs.
- « À lire d'abord » passe à deux colonnes dès 1 080 px, à trois dès 1 500 px : le premier sujet montre alors les titres des autres sources ou son résumé, et ce qui se lit en lignes (labos, sorties) prend la troisième colonne.
- Au doigt, les rubriques tiennent sur une rangée qui défile ; à la souris, elles passent à la ligne et l'état de lecture finit la dernière.

## Front : fonctions JS
| Fonction | Rôle | Fichier |
|----------|------|---------|
| `PanelVeille({ data, onNavigate, corpus })` | L'onglet : état (gardé par `UI.useKept`, un nom par corpus), filtres, gestes, `Split` | panel-veille.jsx |
| `TABS` | Ce qui change d'un corpus à l'autre : lignes d'origine, origine, noms et ordre des rubriques, reclassement des sources mal rangées, premier bloc, formats | panel-veille.jsx |
| `useRows(key)` | Lignes d'origine déjà lues par le chargeur (heure exacte, résumé entier). Aucune requête | panel-veille.jsx |
| `modelOf`, `buildModel(v, rows, tab, now)` | Articles nettoyés et triés, sorties à venir, sujets, rubriques, périodes ; gardé en mémoire tant que les lignes et l'heure ne changent pas | panel-veille.jsx |
| `articleView.read(a)`, `tidy`, `excerpt`, `ended`, `sourceName` | La même mise en ordre des titres, des résumés et des versions que dans tous les onglets de lecture | lib/article-view.js |
| `findStories(items, now, works)` | Réunit les articles d'un même sujet par les mots rares de leurs titres | lib/veille-view.js |
| `oneEach`, `keyOf`, `titleOf` | Une ligne par sujet : son article le plus récent parmi ceux qu'on montre | panel-veille.jsx |
| `firstReads(m, tab, data, read)` | Les blocs de « À lire d'abord », avec les lectures connues à l'arrivée | panel-veille.jsx |
| `whole`, `gist`, `inShort` | Extraits qui finissent sur une phrase ; raison d'un choix, en bref | panel-veille.jsx |
| `ids`, `heads` | Un identifiant (« GPT-5.2 ») ne se coupe pas ; un titre en grand ne finit pas sur un mot seul | panel-veille.jsx |
| `findBusy`, `spansOf`, `newsLine` | Ce qui publie plus que d'habitude, articles contre articles ; périodes couvertes ; phrase d'état | panel-veille.jsx |
| `useOldKept()` | Reprise, une fois pour toutes, du texte des articles gardés avant la refonte (l'ancienne clé `veille-read-state` est reprise par le kit, `ui.jsx`) | panel-veille.jsx |
| `Front`, `Story`, `Brief`, `Article`, `Agenda`, `Sources`, `Undo` | Les pièces | panel-veille.jsx |
| `T2.veille()`, `FEEDS`, `buildFeed(articles, { source, rest })` | Lecture des articles et forme commune du fil ; `loadPanel(id)` suit `FEEDS` pour les six onglets | lib/data-loader.js |

## Back : sources de données
| Table | Colonnes lues | Volumétrie |
|-------|--------------|------------|
| `articles` | `id, title, summary, source, section, url, date_published, date_fetched` | 30 jours, 400 lignes au plus : huit à neuf jours au rythme de décembre 2026 |
| `daily_picks` | lue au démarrage pour le Brief (`data.top`, `data.selection`) | trois lignes au plus |

L'onglet n'écrit rien en base.

## Back : pipelines qui alimentent
- **Daily pipeline** ([main.py](../../main.py), cron `23 3 * * *` UTC, [daily_digest.yml](../../.github/workflows/daily_digest.yml)) : 43 flux RSS, quatre articles au plus par flux, parus depuis moins d'une semaine : un billet daté à minuit, ou mis en ligne en retard, n'est plus perdu. La synthèse, elle, ne lit que les 36 dernières heures et ce qui vient d'arriver. La rubrique vient du flux déclaré, pas du texte. Les articles sont enregistrés avant tout appel à Gemini.
- **`veille_picks`** ([veille-picks.yml](../../.github/workflows/veille-picks.yml)) : la sélection, à la fin de chaque run du daily.

## Appels externes
- **Supabase REST** : une lecture, faite par le chargeur et gardée en mémoire (`veille_articles`). Une seconde, par identifiants, seulement s'il reste des articles gardés dont on n'a pas le texte.
- **localStorage** : `read-articles` (`UI.useRead`), par article `{ ts, archived, kept, item }`, plus ce que la Revue y note (`action`). `item` porte de quoi relire un article gardé.
- **Télémétrie** : `link_clicked`, par la délégation globale.

## Dépendances
- **Onglet aval** : `sante` (état des sources, quand rien n'est arrivé).
- **Onglets liés** : `brief`, `evening`, `top`, `review`, `week`, `history` et `search` partagent les articles lus, `review` aussi les articles gardés ; `claude` montre une partie des mêmes articles. `brief` et `wiki` mènent ici.
- **Variables d'env / secrets** : aucune côté front.

## États & edge cases
- **Chargement et échec** : tenus par la coque. « La base n'a pas répondu » remplace l'onglet, avec « Réessayer » ; déjà affiché, il garde ses articles et un message bref le dit.
- **Collecte ou sélection en panne** : la coque la nomme sous le titre et mène à Santé. Les derniers articles restent ; la dernière sélection aussi, pendant deux jours.
- **Aucun article** : « Rien à lire pour l'instant », avec un bouton vers l'état des sources.
- **Rien depuis 24 heures** : la phrase d'état dit depuis quand, et la période passe à la plus longue.
- **Tout ce qui est arrivé est déjà dans « À lire d'abord »** (téléphone) : la liste l'écrit, « Rien d'autre depuis hier ».
- **Sélection qui n'a pas pu être lue** : une alerte le dit sous le titre, avec « Réessayer ».
- **Pas de sélection** : les sujets repris par plusieurs sources passent en tête ; avec moins de trois sujets à proposer, « Derniers arrivés » ajoute le dernier article de chaque source.
- **Tout est lu** : la phrase d'état le dit ; à la visite suivante, la fiche aussi (« Rien à lire d'urgence »). Avec « Non lus », la liste propose de revoir les articles lus.
- **Dernier article gardé ou archivé retiré** : la liste le dit, et « Revenir à la liste » ramène aux articles.
- **Article sans résumé** : l'écran l'écrit. **Sans lien** : pas de bouton « Lire l'article ».
- **Événement daté du futur** : il compte à son arrivée, pas à sa date.
- **Écran plié ou déplié pendant la lecture** : l'article, sa position et la place dans la liste sont gardés.
- **Retour dans l'onglet** : pendant dix minutes, les filtres, la longueur de la liste et l'article ouvert sont repris ; « À lire d'abord » aussi, avec ce qu'on y a lu, grisé.

## Limitations connues / TODO
- [ ] La lecture est bornée à 400 lignes : la profondeur se resserre quand la collecte grossit. Un filtre sur sept jours la rendrait stable.
- [ ] Les sujets sont réunis par les mots des titres : deux titres sans mot commun restent séparés, et deux langues se rejoignent mal.
- [ ] Les états lu, gardé et archivé restent sur l'appareil. Lu et archivé s'effacent après quatre mois, les articles gardés restent. Un article ne peut pas être à la fois gardé et non lu.

## Dernière MAJ
2026-12-27 : un billet daté à minuit ou mis en ligne en retard n'est plus perdu
2026-12-27 : un article gardé depuis plus de dix mois dit son année ; un double clic sur « Tout marquer lu » n'annule plus le geste.
2026-12-23 : **refonte (ADR-69).** Une liste par jour et une fiche au lieu d'un mur de cartes. Ajoutés : une ligne par sujet, la sélection dans l'onglet, les articles gardés, la liste des archivés, l'annulation, le clavier. Retirés : le bandeau de tête et ses chiffres d'exemple, les cartes d'acteurs et de tendances, le groupement par type et les formats devinés, le bouton de densité, le filtre « Récent », et les boutons de chaque ligne (lire, archiver, ouvrir), passés sur la fiche et au clavier. Une seule clé de lecture, partagée avec le reste du cockpit.

Avant : voir l'historique git de ce fichier.
