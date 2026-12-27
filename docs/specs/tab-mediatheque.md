# Médiathèque

> Quoi regarder maintenant, où tu en es, et ce qui arrive : animes, séries, films et mangas suivis au même endroit.

## Scope
perso

## Finalité fonctionnelle
Répondre à une question, surtout le soir au téléphone : « je regarde quoi maintenant, et où j'en suis ? ». Le premier écran porte la réponse et ses deux gestes, ouvrir l'épisode sur son site et le noter vu. Le reste tient le registre : la progression de chaque saison, ce qui arrive, la collection entière. L'usage observé est le rattrapage, plusieurs épisodes notés d'affilée : chaque geste s'annule là où on l'a fait, et rien ne bouge sous le doigt pendant ce temps.

AniList (animes, mangas) et TMDB (séries, films) sont traduits dans un même vocabulaire à l'entrée (ADR-29) : l'écran ne sait pas d'où vient un titre. Les mangas se comptent en tomes et n'ont pas de calendrier (ADR-43). Les livres restent hors périmètre ; un roman qu'AniList range avec les mangas se trouve quand même.

## Parcours utilisateur
1. À l'ouverture, la phrase sous le titre donne la nouvelle : « 2 en cours, Les Marins samedi », « 2 en cours, 5 nouvelles » ou « Rien en cours, 6 titres à commencer ».
2. Dans le verre noir, le titre à reprendre : sa grande image, l'épisode où l'on en est, sa durée et le site qui le diffuse. « Reprendre » l'ouvre sur ce site.
3. Au retour, entre un quart d'heure et six heures plus tard, un message demande « épisode 9 vu ? ». Un appui le note. Si le lien a été suivi depuis le Brief, c'est lui qui demande, et « Le noter » ouvre la fiche.
4. « +1 épisode » note un épisode vu ailleurs. On peut appuyer plusieurs fois de suite : la ligne sous le titre dit « Épisodes 10 à 12 vus » et propose « Annuler ».
5. Quand ce geste termine une saison ou un film, la note se demande au même endroit : cinq choix, ou plus tard. Une fois donnée, elle se change ou s'annule encore quelques secondes.
6. Si la proposition ne convient pas, on dit le temps qu'on a (30 min, 1 h, 2 h et plus), on prend une des lignes du dessous, ou un titre de « Continuer ».
7. Avant un anime, on peut toucher un mot japonais de son titre : sa lecture et son sens apparaissent, et l'on répond « Je l'avais » ou « Pas encore ».
8. « À venir » donne les prochains épisodes et les premières, par ordre de date. « Nouvelles » dit ce qui a changé (une suite annoncée, une date fixée) ; on les marque lues une par une, ou toutes d'un coup.
9. « Bandes-annonces » réunit celles des saisons et des films attendus, les nouvelles d'abord. Un appui ouvre la vidéo sur son site et la marque vue.
10. Dans la collection, on choisit Animes, Séries, Films ou Mangas, puis un état ou un autre ordre. Un clic sur une affiche ouvre sa fiche. Au téléphone, où elle est plus bas, « Collection, 40 titres » y mène tout de suite.
11. On cherche une œuvre dans sa bibliothèque dès la première lettre. À partir de trois, une saison ou un film s'y trouve aussi sous son propre nom, et la recherche continue en ligne. Un résultat en ligne montre sa fiche ; « Ajouter à ta bibliothèque » le range dans sa section.
12. Dans une fiche, on déplie une saison pour corriger son compteur ou sa note. On peut mettre le titre de côté, ou le retirer après confirmation.

## Fonctionnalités
- **Phrase du jour** : le nombre de titres en cours, puis ce que le verre ne montre pas déjà : le prochain épisode de la semaine, s'il concerne la saison qu'on regarde ou un titre à jour ; sinon le nombre de bandes-annonces pas encore ouvertes, sinon le nombre de nouvelles. Sans rien en cours, le nombre de titres à commencer, sinon « Tout est vu », « Rien n'est encore sorti » ou « Tout est mis de côté ».
- **Quoi regarder** : une proposition en grand et deux autres au plus, chacune pour une raison différente : un épisode sorti depuis moins de deux jours, un titre à reprendre, un titre jamais commencé. Un épisode récent ne compte que dans la saison où l'on en est : la saison 2 qui passe à la télévision n'est pas proposée à qui n'a pas fini la première. Elles viennent de toute la bibliothèque, mangas exceptés, à toute heure. Une raison sans candidat ne laisse pas de trou.
- **Quand il n'y a rien à regarder** : le verre montre un manga entamé, sinon, si un titre est à jour, le prochain rendez-vous daté (l'écran le dit quand la suite n'a pas encore de date), sinon un manga à commencer. À défaut, la prochaine date connue, ou l'invitation à chercher un titre.
- **Temps disponible** : trois durées, comparées à celle d'un épisode ou d'un film. Le choix vaut pour la soirée, minuit passé compris, et le Brief en tient compte. Un titre de durée inconnue reste proposé. Si rien ne tient, l'écran le dit et propose de voir au-delà. De 23 h à 2 h, le plus court passe devant, et l'écran l'écrit.
- **Reprendre** : l'épisode suivant sur un site accessible en France, à défaut la page de la série. Le bouton dit « Regarder » pour un film et pour un épisode qui vient de sortir, « Commencer » pour un titre jamais commencé, et le même mot dans le verre, la fiche et le Brief. Pour une série ou un film venu de TMDB, « Où regarder » ouvre la liste des offres en France : une flèche qui sort du cadre, après le mot, au lieu du triangle, et le service nommé dans la ligne. Le dernier lien connu s'affiche tout de suite, puis se vérifie. Les deux boutons gardent toujours leur place : sans site connu, « Voir la fiche » prend celle du lien et « +1 épisode » devient l'action principale.
- **« Vu ? » au retour** : une seule question après un lien suivi, avec la réponse en un appui, même si l'application s'est refermée entre-temps. Noter l'épisode soi-même la rend inutile. Oublier de noter juste après l'épisode était la cause des rattrapages.
- **+1 en rafale** : des appuis rapprochés font un seul enregistrement. Pendant six secondes, la page garde sa disposition et « Annuler » ramène à la valeur d'avant la série d'appuis. Choisir un autre temps disponible ou mettre un titre de côté, en revanche, se voit tout de suite. Le compteur s'arrête à ce qui est sorti.
- **Note de fin de saison** : Bof, Correct, Bien, Très bien ou Excellent, convertis sur 100. La note donnée se lit, se change et s'annule au même endroit, puis la question s'en va d'elle-même. Une note exacte se saisit dans la fiche, où le mot de sa tranche s'allume : Correct à partir de 50, Bien 68, Très bien 80, Excellent 90. Retoucher le mot allumé ou vider le champ la retire, et là aussi « Annuler » rend la note d'avant. Une note de 10 ou moins se lit sur 10.
- **Continuer** : les autres titres entamés, le dernier touché d'abord, avec l'avancée dans la saison, l'épisode suivant, le lien et le « +1 ». Des affiches sur un écran étroit, où toucher l'image ouvre la fiche, des lignes sur un écran large. Six d'abord, le reste à la demande. Un titre n'est jamais à la fois ici et dans le verre.
- **Numéro des saisons** : une saison que la source coupe en deux garde son numéro : « Saison 3, partie 2 », dans l'agenda aussi, qui n'annonce pas une première. Dans une licence, un film s'affiche sous son nom, dans le Brief aussi.
- **Titres** : ceux qu'AniList écrit tout en capitales reprennent la casse d'un titre (« Dan Da Dan »).
- **Avant l'épisode** : trois mots japonais au plus, d'abord ceux du titre de l'anime mis en avant, puis des mots déjà vus qui reviennent. Un mot su revient de plus en plus tard (2, 4, 8 jours, jusqu'à deux mois), un mot manqué à la soirée suivante. Aucun compteur de retard : sauter un soir n'accumule rien. L'écoute n'est proposée que si l'appareil a une voix japonaise.
- **À venir** : une ligne par épisode ou par première, dans l'ordre des dates : les sept prochains jours, puis douze lignes au plus sur six mois. Aucun jour vide. Un épisode quitte la liste à l'heure de sa diffusion. Une date connue au mois près s'écrit « avril », jamais un jour inventé ; une année seule n'y entre pas. L'heure n'apparaît que si la source la donne. Sur le téléphone fermé, trois lignes, puis le reste à la demande.
- **Bandes-annonces** : une ligne par saison ou film attendu, avec la vidéo la plus récente et son jour ; si deux sortent le même jour, la française. « Nouvelle » reste écrit tant qu'on ne l'a pas ouverte, et le titre de la section compte celles-là ; « Tout vu » les éteint d'un coup, et s'annule. Ce qui était déjà en ligne quand le titre est entré dans la bibliothèque s'affiche sans passer pour une nouveauté, et sans date si la source n'en donne pas. Une saison en cours de diffusion garde sa bande-annonce trente jours ; un titre sorti ou mis de côté n'en montre plus. Quatre lignes, le reste à la demande.
- **Nouvelles** : suite annoncée, date fixée, diffusion commencée, une par ligne, pour les trente derniers jours. Une nouvelle marquée lue laisse sa place à « Annuler ».
- **Collection** : toute la bibliothèque en affiches, une section à la fois, avec le nombre de titres de chacune. Les filtres d'état n'apparaissent que s'ils mènent à quelque chose ; retoucher celui qui est allumé le retire, et il s'éteint seul quand son dernier titre le quitte. Quatre ordres : à voir d'abord, dernière activité, date d'ajout, alphabétique. Dans le premier, ce qui est vu passe derrière, après une case de la taille d'une affiche qui le compte : « 30 Vus ». La note d'un titre vu se lit sous son affiche. Sous neuf titres, ceux mis de côté non comptés, une section se lit d'un regard : ni choix de l'ordre, ni case, ni filtres (sauf si un titre y est mis de côté), et l'état s'écrit sous chaque affiche. Le choix de la section reste à l'écran pendant qu'on descend, et chacune garde son filtre. Soixante affiches, puis quarante de plus à la demande. La section ouverte est retenue d'une visite à l'autre.
- **Recherche** : la loupe en haut du téléphone mène au champ. Les titres de la bibliothèque, mis de côté compris, se trouvent sous leur nom anglais, romanisé ou japonais, ou sous celui d'une de leurs saisons, sans tenir compte des accents ni de la forme des apostrophes. Un résultat en ligne qu'on a déjà rejoint la bibliothèque au lieu d'être proposé à l'ajout, et une œuvre que les deux sources connaissent n'est proposée qu'une fois, depuis AniList. Le titre exact vient d'abord, puis ceux qui commencent par les mots cherchés ; huit résultats, le reste à la demande. Dans les résultats, la seule moyenne est celle d'AniList, et la ligne le dit. Si une source ne répond pas ou n'a pas pu être interrogée, l'écran dit ce qui manque (« Les animes et les mangas n'ont pas pu être cherchés »), avec « Réessayer » quand cela peut aider. Une source lente ne retient pas les autres : après quelques secondes, l'écran montre ce qui est arrivé et dit ce qui se fait attendre ; la suite s'ajoute en arrivant.
- **Fiche d'une œuvre** : son état et les mêmes gestes que dans le verre, ses saisons et ses films avec leur date, leur compteur et leur note, les bonus à part, le prochain rendez-vous, le synopsis (sans la mention de sa source), le lien vers AniList ou TMDB. Si la source tarde à rendre une œuvre qu'on n'a pas encore, la fiche le dit au bout de dix secondes. Les autres titres s'affichent sous le nom s'ils disent autre chose que lui. Avant l'ajout, la moyenne de la source aide à choisir. Le compteur d'une saison avance ou recule d'un épisode, se tape au clavier, ou va au bout avec « Tout vu » ; un film se marque vu ou non vu. Une œuvre d'un seul tenant se règle directement, sans ligne à déplier. Sur un écran large, la fiche s'ouvre à droite et laisse la proposition visible.
- **Mettre de côté, retirer** : un titre mis de côté quitte les propositions, « Continuer », l'agenda, les nouvelles et la collection sans rien perdre. Il attend sous le filtre « Mis de côté », la recherche le trouve encore, et « Réactiver » le ramène. Une section qui n'a plus que des titres mis de côté les montre directement. Le retirer efface sa progression et ses notes, après confirmation.
- **Manga** : tout se compte en tomes lus. Le total affiché est celui de l'édition japonaise ; s'il est inconnu, le compteur n'a pas de plafond. Ni agenda ni nouvelle : aucune source ne donne les parutions françaises.
- **Toujours à jour, jamais écrasé** : au retour après cinq minutes, la bibliothèque est relue. Si un autre appareil a noté autre chose, sa valeur est gardée et un message le dit. Un enregistrement qui échoue remet la valeur d'avant et le dit aussi ; pour un compteur, le message propose « Réessayer ».
- **Plier ou déplier l'iPhone** : la fiche ouverte, la recherche en cours et ce qu'on lisait (une affiche, une ligne de l'agenda) restent à l'écran, même en pliant plusieurs fois de suite.
- **Page installée** : le même onglet existe seul, sans la navigation, à poser sur l'écran d'accueil.

## Front : structure UI
Fichiers : [cockpit/panel-mediatheque.jsx](../../cockpit/panel-mediatheque.jsx) (gestes et rendu), [cockpit/lib/mediatheque-view.js](../../cockpit/lib/mediatheque-view.js) (calculs et libellés, purs), [cockpit/styles-mediatheque.css](../../cockpit/styles-mediatheque.css) (placement, préfixe `mdt-`). La forme vide de `window.MEDIATHEQUE_DATA`, avant chargement, est en tête de [cockpit/lib/data-loader.js](../../cockpit/lib/data-loader.js). `window.PanelMediatheque` sert l'onglet (route `"mediatheque"`) et la page installée.

| Zone | Matière | Contenu |
|---|---|---|
| `.mdt-now` | tôle | `Head` et sa loupe ; le verre `.mdt-glass` (`MdtHero` ou `MdtNextDate`, `MdtAsk`, le temps disponible, `MdtOther`) ; `MdtRail` (« Continuer », une `MdtGoOn` par titre) ; `MdtJapanese` ; `.mdt-next` (`MdtWeek`, `MdtTrailers`, `MdtNews`) |
| `.mdt-shelf` | fiche | recherche et ordre ; `MdtCollection` (sections, filtres, `MdtGrid`), ou `MdtResults` pendant une recherche |
| volet | fiche | `MdtFiche` : une ligne `MdtEntry` par saison ou film, réglée par `MdtEdit` (`MdtStepper`, `MdtRating`) |

- **Portée** : la bande de gauche porte sur toute la bibliothèque ; la section ne gouverne que la collection. ADR-42 lui donnait aussi la mise en avant, les titres en cours et l'agenda : la question « je regarde quoi » n'a pas de section, et il fallait ouvrir quatre vues pour y répondre.
- **Largeurs de la zone utile** : une colonne sous 620 px, la collection en dernier. De 620 à 799 px (Duo ouvert debout), l'agenda se place à droite de « Continuer ». À partir de 800 px (Duo ouvert couché, PC), deux bandes, et celle de gauche reste en vue pendant que la collection défile. Affiches par ligne : trois au Duo fermé et sur la moitié droite du Duo couché, cinq debout et sur PC, six à huit sur grand écran. « Continuer » passe d'affiches à lignes à 800 px (`MdtOther` et `MdtGoOn` sont une seule pièce, `MdtItem` : tout est en CSS). Dès 800 px d'écran, la fiche d'une œuvre est un volet de 480 px à droite ; en dessous, elle monte du bas sur toute la hauteur. L'ordre du DOM ne change pas.
- **Rafale de « +1 »** (`useProgress`) : la valeur s'affiche tout de suite, une écriture part 400 ms après le dernier appui, et la sélection du verre et de « Continuer » reste figée six secondes. Les écritures d'une même entrée se suivent, notes comprises. Celle du compteur est conditionnée à l'`updated_at` connu : zéro ligne touchée veut dire qu'un autre appareil a écrit, on relit et on adopte sa valeur. Celle d'une note n'envoie pas le compteur, et n'en écrase donc aucun. Ce qui attend part au masquage de la page ou au changement d'onglet.
- **Fraîcheur** : relecture au retour après cinq minutes, et toutes les six heures sur un onglet resté visible. L'heure avance toutes les cinq minutes, pour les épisodes qui sortent et la bascule du soir.
- **Pliage** : rien de propre à l'onglet, le kit garde la ligne qu'on lisait dans la bande touchée en dernier ([design-system.md](../architecture/design-system.md)).
- **Page installée** : `mediatheque.html` monte le même composant sans navigation ni données du Brief, par [boot-mediatheque.js](../../cockpit/lib/boot-mediatheque.js). [tests/test_mediatheque_entry.mjs](../../tests/test_mediatheque_entry.mjs) vérifie qu'elle charge tout ce que le composant lit.
- **Mesures** : `mediatheque_*` et `jp_*`, avec `surface` (`pwa` ou `cockpit`), voir [telemetry.md](../telemetry.md).

## Front : fonctions JS
Les fonctions pures sont testées par [tests/test_mediatheque_view.mjs](../../tests/test_mediatheque_view.mjs). L'instant courant leur est toujours passé (`now`).

| Fonction | Rôle | Fichier |
|----------|------|---------|
| `PanelMediatheque()` | L'onglet : ce qu'on tire des données, les choix de la page (gardés par `UI.useKept`), les gestes de bibliothèque | panel-mediatheque.jsx |
| `say(text, opts)`, `hush()` | Un message ; le geste suivant referme celui d'une erreur, qui resterait sinon à contredire une réussite | panel-mediatheque.jsx |
| `useProgress({ latest, bump, onFinished, refreshing })` | Rafales, sélection figée, conflits, annulation. Rend `onProgressIntent(entry, value, { origin, pick })`, `undoProgress`, `recent` (le dernier geste annulable sur place), `thaw` (un choix explicite se voit tout de suite) et `release` (la suite prend la place) | panel-mediatheque.jsx |
| `persistProgress(entryId, value)`, `deleteProgress(entryId)` | Écriture conditionnelle ; suppression quand la rafale annulée avait créé la ligne | panel-mediatheque.jsx |
| `refreshFromServer()`, `askIfWatched()` | Relecture ; question « épisode 9 vu ? » de 15 min à 6 h après un lien suivi, à l'ouverture comme au retour | panel-mediatheque.jsx |
| `useWatchLinks(targets, tmdbKey, epoch)` | Liens de diffusion des seuls titres montrés ; en attendant, le dernier connu, même périmé (`knownStreaming`, `knownProvider`) ; après quatre secondes sans rien, l'écran s'en passe | panel-mediatheque.jsx |
| `useOnlineSearch(q, tmdbKey)` | AniList (animes, mangas) et TMDB en parallèle, 400 ms après la dernière lettre. Tout s'affiche d'un coup ; passé 4 s (`PATIENCE`), chaque source se montre dès qu'elle répond. Dit ce qui manque et permet de réessayer | panel-mediatheque.jsx |
| `openPreview(res)`, `addFranchise()` | Fiche avant l'ajout ; ajout d'un bloc (l'œuvre est retirée si ses entrées ne passent pas) | panel-mediatheque.jsx |
| `removeFranchise(id)`, `toggleShelved(id)`, `writeRating(entry, value, origin)`, `ackRelease(rows, at)` | Retrait, mise de côté, note, nouvelles lues (sans `at`, elles reviennent) | panel-mediatheque.jsx |
| `watchTrailer(row)`, `seenTrailers(rows)`, `ackTrailers(list, seen)` | Ouvrir une bande-annonce, les marquer toutes vues, l'écriture commune (retour en arrière si elle échoue) | panel-mediatheque.jsx |
| `reviewWord(word, result)` | Réponse à un mot japonais ; un mot cru neuf s'insère sans écraser l'histoire qu'il aurait en base | panel-mediatheque.jsx |
| `released(e, now)`, `status(chain, progressById, now)`, `currentEntryOf`, `entryFinished` | Épisodes sortis (chacun compte dès son heure de diffusion), état d'une œuvre, entrée en cours, fin de saison | lib/mediatheque-view.js |
| `pickTonight(cards, progressById, { budgetMin }, now)`, `isEvening`, `isLate` | Les propositions `fresh`, `resume`, `discover`, une œuvre au plus une fois ; 30 min en accepte 35, 1 h en accepte 70 ; le soir va de 18 h à 2 h, tard à partir de 23 h | lib/mediatheque-view.js |
| `pickPage(cards, progressById, { budgetMin }, now)`, `pickHero(cards, ready)`, `pickRail(cards, excludeIds)` | Tout ce que la page met en avant, aucun titre deux fois : les propositions, le repli quand il n'y en a pas, les titres en cours | lib/mediatheque-view.js |
| `lastAired`, `freshEpisode`, `airedInfo` | Dernier épisode diffusé (date connue, sinon estimée une semaine avant le suivant), nouveau pendant 48 h, « hier » compté en soirées | lib/mediatheque-view.js |
| `agendaRows(entries, franchiseById, now)`, `buildWeek`, `datePrecisionOf`, `dateWords` | Agenda en lignes, précision d'une date, date en toutes lettres | lib/mediatheque-view.js |
| `numberSeasons(entries)` | Vrai numéro de chaque saison, lu dans les titres officiels ; à appeler sur les entrées d'une œuvre avant tout libellé | lib/mediatheque-view.js |
| `titleOf(x)`, `nameOf(entry, franchise)` | Le nom à montrer (anglais, sinon romanisé, sinon d'origine), sans les capitales criardes ; celui d'une entrée : le sien pour un film, celui de sa licence pour une saison. Lus aussi par le chargeur du Brief | lib/mediatheque-view.js |
| `watchWord(card, entry, watched, now)` | Le mot du bouton de lecture, ici et dans le Brief | lib/mediatheque-view.js |
| `headSentence`, `stepOf`, `stateText`, `cardLine`, `sizeText`, `entryName`, `ownName`, `openNews`, `releaseNews`, `genreFr`, `otherTitles`, `synopsisParts` | Ce que l'écran écrit | lib/mediatheque-view.js |
| `trailerRows(trailers, entryById, franchiseById, now)`, `trailerUrl(t)` | Les bandes-annonces en lignes, et l'adresse d'une vidéo (YouTube, Dailymotion ou Vimeo, rien d'autre) | lib/mediatheque-view.js |
| `quickOf(note)`, `ratingText(note)`, `ratingScale(note)` | Le mot d'une note, et la note en toutes lettres, sur 10 ou sur 100 | lib/mediatheque-view.js |
| `typeOf`, `cardsOfSection`, `countBySection`, `matchesQuery`, `matchingEntry`, `ownedKeys` | Sections (un type absent vaut anime), compteurs sans les titres mis de côté, recherche par œuvre puis par saison, ce qu'on a déjà chez chaque source | lib/mediatheque-view.js |
| `sortFound(rows, q, { franchises, entries, owned })` | Résultats en ligne : ce qu'on suit déjà d'un côté, le reste sans doublon entre AniList et TMDB, titre exact d'abord | lib/mediatheque-view.js |
| `onlineGap(asked)` | Ce qu'une recherche n'a pas encore (`late`) ou n'aura pas (`error`), en toutes lettres | lib/mediatheque-view.js |
| `pickJpWords`, `jpCheckWord`, `jpReview`, `jpNextLabel` | Choix des mots, contrôle (jumeau de `jp_vocab_sync.check_word`), réponse, prochain rappel | lib/mediatheque-view.js |
| `tonightHeadline` | Le titre de la soirée, lu par le chargeur du Brief seulement | lib/mediatheque-view.js |
| `fetchStreamingInfo`, `knownStreaming`, `pickStreamingLink` | Liens d'épisode ou de série chez un service joignable en France, gardés 24 h dans le navigateur | lib/anilist.js |
| `fetchWatchProvider`, `knownProvider`, `pickWatchProvider` | Offre en France (abonnement, gratuit, publicité, location, achat), gardée 3 jours | lib/tmdb.js |
| `fetchFranchiseLive`, `toFranchiseRow`, `toEntryRows` | Une œuvre et ses entrées, dans la forme écrite en base, des deux côtés | lib/anilist.js, lib/tmdb.js |

## Back : sources de données

| Table | Contenu | Écrite par l'onglet |
|-------|---------|---------------------|
| `media_franchises` | Une œuvre suivie : `source`, `source_root_id`, `media_type` (`anime` par défaut), titres, images, genres, synopsis, `shelved` | ajout, mise de côté, retrait |
| `media_entries` | Saisons, films, bonus, ou une série de tomes : `kind`, `in_main_chain`, `airing_status`, `episodes_total`, `next_episode_airing_at`, `runtime_minutes`, `start_date` | à l'ajout seulement, puis les pipelines |
| `media_progress` | `episodes_watched` (épisodes ou tomes), `rating` de 0 à 100 | oui, et par lui seul |
| `media_releases` (30 derniers jours) | Nouvelles détectées, une par entrée et par type | `acknowledged` |
| `media_trailers` | Une vidéo par ligne : `site`, `video_key`, `kind` (`trailer`, `teaser`), `lang`, `published_at` (nul si inconnu) | `acknowledged` |
| `jp_words` | Vocabulaire tiré des titres d'origine | non |
| `jp_seen` | Une réponse par mot, valable pour tous les titres : `status` (dernier résultat), `seen_count` (réussites d'affilée), `updated_at` | oui |

- `loadPanel("mediatheque")` échoue si l'une des trois premières tables ne répond pas : une panne ne passe pas pour une bibliothèque vide. Nouvelles, vocabulaire et profil (la clé TMDB) sont facultatifs : l'onglet s'affiche sans eux, et ce qui manque est dit sous le titre (« Lecture incomplète »).
- Les tableaux de `window.MEDIATHEQUE_DATA` sont ceux du cache : l'onglet les modifie en place, sinon un titre retiré réapparaît au retour.
- Migrations : `sql/020`, `021`, `022`, `024`, `033`. `sql/039` (`start_date_precision`) est écrite, pas appliquée : les pipelines et l'écran s'en servent dès qu'elle existe.
- `sql/041` crée `media_trailers` et `media_entries.trailers_checked_at` : à appliquer AVANT la mise en ligne. Sans elle, les pipelines sautent les bandes-annonces et l'onglet affiche « Lecture incomplète ».
- Sur l'appareil : `mdt.tonightBudget` (temps disponible, daté du jour où la soirée commence), `mdt.section`, `mdt.watching` (dernier lien suivi, d'ici ou du Brief, jusqu'à la réponse à « Vu ? »), `mdt.watch.anilist.v1` et `mdt.watch.tmdb.v1` (liens), `mediatheque-focus` (posé par le Brief, lu une fois : la fiche à ouvrir en arrivant).

## Back : pipelines qui alimentent
- `anime_tracker_sync` (07:30 UTC, lancé en pratique plusieurs heures plus tard) : entrées AniList et nouvelles (`new_entry`, `airing_started`, `date_announced`). Aucune nouvelle pour un manga : un tome paru au Japon n'est pas une sortie française.
- `tmdb_tracker_sync` (07:45 UTC) : le même contrat pour les séries et les films. Sans `TMDB_API_KEY`, il s'arrête sans erreur.
- **Bandes-annonces** : les deux, à chaque passage, pour les seules entrées à venir ou en cours, mangas exceptés. TMDB rend toutes les vidéos datées (films avec leur fiche ; séries, une requête de plus pour la prochaine saison). AniList n'en garde qu'une par fiche : un identifiant qui change est une nouvelle, datée du jour où elle est vue. Une vidéo que TMDB ajoute plus de trente jours après sa mise en ligne s'affiche sans être annoncée. Un échec ici ne coûte rien au reste, et sort en avertissement.
- `jp_vocab_sync` (08:00 UTC) : vocabulaire des titres d'animes, extrait par Gemini puis contrôlé mécaniquement. `--recheck` repasse ces contrôles sur la base, `--force` régénère.
- Leurs journaux sont publics : identifiants et compteurs seulement, titres avec `--verbose` en local.

## Appels externes
- **AniList GraphQL** (`https://graphql.anilist.co`), sans clé, 700 ms au moins entre deux requêtes : recherche, œuvre complète à l'ajout, liens de diffusion en un appel groupé. `Retry-After` respecté, nouvelles tentatives sur 403 et 5xx.
- **TMDB REST v3** (`https://api.themoviedb.org/3`), clé lue dans `user_profile.tmdb_api_key` : recherche, détail, « Où regarder » en France (données JustWatch, citées à l'écran). Textes demandés en anglais, comme AniList.
- **Images** : `s4.anilist.co` et `image.tmdb.org`.
- **Synthèse vocale du navigateur** pour les mots japonais.

## Dépendances
- **Onglets** : le [Brief](tab-brief.md) reprend la proposition du soir, l'agenda et le temps disponible ; [Chaîne](tab-creator.md) lit les noms des œuvres pour ses idées d'épisodes.
- **Pipelines** : `anime_tracker_sync`, `tmdb_tracker_sync`, `jp_vocab_sync`.
- **Variables d'env / secrets** : `SUPABASE_URL`, `SUPABASE_SERVICE_KEY`, `TMDB_API_KEY` et `GEMINI_API_KEY` côté pipelines. La clé TMDB vit à deux endroits (secret GitHub et profil) : la changer aux deux ([secrets.md](../secrets.md)).

## États & edge cases
- **Bibliothèque vide** : le verre invite à chercher un titre, la collection ne garde que son champ de recherche.
- **Section vide** : « Aucun film pour l'instant » et un bouton pour en chercher un ; son compteur affiche 0. Si la section retenue est vide à l'ouverture, la première qui ne l'est pas s'ouvre.
- **Rien ne tient dans le temps choisi** : l'écran le dit et propose de voir au-delà, jamais un titre trop long.
- **Site de diffusion inconnu ou injoignable depuis la France** : pas de lien ; « +1 » devient l'action principale.
- **Changement de section** : la grille reprend à son début, avec le filtre qu'on avait laissé dans cette section. Une recherche ne le perd pas.
- **Retour dans l'onglet** : pendant dix minutes, la recherche, les filtres, l'ordre, les listes dépliées et la fiche ouverte sont repris, sauf si le Brief demande un titre.
- **Titre ajouté** : la collection passe à sa section, sinon il semblerait ne pas avoir été ajouté. Déjà suivi, il ouvre sa fiche.
- **Clé TMDB absente, ou profil non lu** : la recherche dit que les films et les séries ne sont pas cherchés, et pourquoi.
- **Saison annoncée** : sa date ou « sans date », sans compteur. **En diffusion** : compteur limité aux épisodes sortis, avec le total prévu à côté ; sans prochain épisode connu, le total prévu. Une saison dont la date est dépassée reste dans l'agenda, « date inconnue », jusqu'à la relecture du lendemain.
- **« Vu » ou « À jour »** : « Vu » dès que tout ce qui est sorti est vu et qu'aucune saison n'est en diffusion, même si une suite est annoncée ; « À jour » si une saison est en diffusion.
- **Manga et son anime** : deux œuvres distinctes, deux progressions.
- **Type inconnu** : le titre n'apparaît dans aucune section, plutôt que dans la mauvaise.
- **+1 puis −1** : aucun événement de progression, et aucune écriture si le second suit aussitôt. **Annuler après coup** : une ligne créée par la rafale est supprimée, sauf si elle a reçu une note entre-temps : elle revient à zéro.
- **Rafale interrompue** : l'écriture en attente part au masquage de la page.
- **Écriture en échec** : retour à la dernière valeur confirmée, avec un message. Celui d'un compteur porte « Réessayer » ; les autres demandent de refaire le geste.
- **Autre appareil** : rien n'est écrasé, la valeur de la base s'affiche et un message le dit.
- **Chargement en échec** : écran « Réessayer » de la coque, qui repart seule au retour du réseau, ou de la page installée. À la relecture, l'écran garde ce qu'il montrait et propose « Réessayer ».
- **Titre mis en avant sans mot japonais** : des mots déjà vus arrivés à échéance ; s'il n'y en a pas, la section disparaît. Si le titre a des mots mais qu'aucun n'est à revoir, elle reste et le dit. Un mot retourné, les cartes ne changent plus jusqu'à la prochaine visite.
- **Image absente en grande taille** (une affiche AniList sur dix) : la taille de base prend le relais.

## Limitations connues / TODO
- [ ] **Pas de dates de parution française pour les mangas** : aucune source atteignable au 2026-08-21 (détail dans ADR-43). Le total affiché reste japonais.
- [ ] **Précision des dates** : tant que `sql/039` n'est pas appliquée, un 1er du mois se lit comme un mois et un 1er janvier comme une année ; une date qui se précise ne refait pas paraître sa nouvelle.
- [ ] **Numéro d'une saison** : si aucun titre officiel ne dit qu'il s'agit d'une seconde partie, elle prend le numéro suivant.
- [ ] **Bandes-annonces d'animes** : AniList est tenu par des bénévoles, la vidéo peut y arriver après sa sortie, et une seule est gardée par saison. Un titre ajouté aujourd'hui montre les siennes au passage suivant.
- [ ] **Épisode estimé** : sans date passée en base, la diffusion est supposée hebdomadaire ; un rythme irrégulier peut se tromper d'un jour ou deux.
- [ ] **Abonnements inconnus** : « Reprendre » vise la France sans savoir quels services sont payés. Un lien d'épisode suppose que le site numérote comme AniList.
- [ ] **Synopsis en anglais**, comme les titres : les deux sources sont interrogées dans cette langue.
- [ ] **Doublon entre sources** : la recherche reconnaît une même œuvre à son titre et à son année (à un an près), sans confondre un film et une série. Si AniList et TMDB la nomment autrement, elle apparaît deux fois, et l'ajouter des deux côtés fait deux œuvres (ADR-29).
- [ ] **Bonus commun à deux œuvres** : l'ajout de la seconde échoue, une entrée étant unique par source.
- [ ] **Vocabulaire** : un kanji mal lu par le modèle passe les contrôles mécaniques ; seul `jp_vocab_sync.py --force`, qui le redemande au modèle, peut le corriger.
- [ ] Ni note d'ensemble pour une œuvre, ni import d'un historique MAL ou AniList.

## Dernière MAJ
2026-12-27 : une saison dont la première est seulement datée n'est plus « en diffusion ».
2026-12-27 : un film en tournage n'est plus proposé comme sorti ; un épisode TMDB du jour est dit « aujourd'hui » ; les licences longues s'ouvrent ; une recherche remplacée ne fait plus attendre la suivante ; annuler un épisode garde la note.
2026-12-27 : un mot su revient après deux soirées, et non après 48 heures.
2026-12-23 : section « Bandes-annonces » (ADR-73).

2026-12-23 : **refonte (ADR-69).** Une réponse d'abord, en grand et à toute heure, au lieu d'une mise en avant le jour et de trois cartes le soir. La collection sort de son repli et tient sa propre bande, à côté sur le Duo ouvert couché et le PC. L'agenda devient une liste sans jours vides. Chaque geste s'annule à l'endroit où il a été fait, au lieu d'un message en bas d'écran. La section ne gouverne plus que la collection (modifie ADR-42). La recherche trouve aussi une saison par son nom et dit quand TMDB n'a pas pu être interrogé. « Vu ? » se pose aussi après un lien suivi depuis le Brief, et survit à la fermeture de l'application. Une saison coupée en deux par la source garde son numéro. Retirés : le repli de la collection et son état mémorisé, la ligne des jours « rien de prévu », les pastilles d'état sur les affiches, l'accroche de la soirée dans l'onglet (elle reste dans le Brief). « Tard » couvre maintenant minuit à 2 h.

2026-11-24 : écriture par rafale et sans écrasement, « Regarder » et « Vu ? » au retour, note de fin de saison, épisodes comptés à leur heure, dates sans jour inventé, mots japonais en rappel actif. Avant : voir l'historique git de ce fichier.
