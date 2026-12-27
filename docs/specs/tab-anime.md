# Anime et séries

> L'actualité des animes, du cinéma et des séries, et l'agenda des prochaines sorties.

## Scope
perso

## Finalité fonctionnelle
Deux questions : de quoi parle-t-on, et qu'est-ce qui arrive ? La liste et la fiche sont celles de [Veille IA](tab-updates.md) ; l'agenda des prochaines sorties est propre à cet onglet. Les œuvres suivies, avec leurs épisodes, sont dans la [Médiathèque](tab-mediatheque.md).

## Parcours utilisateur
1. Ouvre « Anime » depuis la navigation. La phrase sous le titre compte les sujets repris par plusieurs sources depuis hier.
2. Lit « À lire d'abord » : les trois sujets du moment et leurs sources, avec un extrait de chacun sur grand écran. Les autres suivent les prochaines sorties.
3. Consulte les prochaines sorties, à la suite sur la fiche ; sur téléphone, par leur ligne « Prochaines sorties », qui donne leur nombre et la première date.
4. Déplie une sortie pour lire son synopsis et ouvrir sa fiche.
5. Resserre la liste par rubrique (films et séries, à venir, industrie), ou aux bandes-annonces et aux critiques.

## Fonctionnalités
- **Prochaines sorties** : un agenda mois par mois, avec le genre (série, film, épisode spécial, clip) et le studio. Quand la source ne donne que le mois, aucun jour n'est affiché et la sortie reste annoncée jusqu'à la fin de ce mois. Les œuvres annoncées sans date ferment la marche, sous « Date inconnue ».
- **À lire d'abord** : les sujets des deux derniers jours que le plus de rédactions ont repris depuis hier. Un nom d'œuvre d'au moins deux mots, cité par deux titres à un jour d'écart au plus, suffit à les réunir, et les journaux d'une même maison (Variety, Deadline, The Hollywood Reporter, IndieWire) ne font qu'une voix.
- **Rubriques** : films et séries, à venir et industrie, toujours dans cet ordre. « Films et séries » réunit les critiques, les épisodes et tout ce qui n'entre pas ailleurs.
- **Bandes-annonces et critiques** : les deux formats qu'un titre annonce sans ambiguïté se filtrent à côté des rubriques.
- **Sources réunies** : les flux d'AlloCiné comptent pour une seule source.

## Front : structure UI
Composant partagé : [cockpit/panel-veille.jsx](../../cockpit/panel-veille.jsx), structure dans [tab-updates.md](tab-updates.md). Route `anime`, `corpus="ANIME_DATA"`. Dans `TABS` : le nom affiché, `kinds` (bandes-annonces et critiques), `works` (un nom d'œuvre commun réunit deux titres) et l'ordre des rubriques (`order`). Sans `showCat`, la rubrique n'est pas écrite sur la ligne ; l'article ouvert la donne.

L'agenda (`Agenda`, `.vl-agenda`) suit « À lire d'abord » sur la fiche : sur une ou deux colonnes selon la place (280 px au moins chacune), puis dans la troisième colonne dès 1 500 px. Sous 800 px, la ligne « Prochaines sorties » (`.vl-dash`) l'ouvre seul dans la fenêtre. Chaque sortie est un `<details>` ; celles qu'on a dépliées le restent d'un écran à l'autre, et au retour.

## Front : fonctions JS
| Fonction | Rôle | Fichier |
|----------|------|---------|
| `toRelease(f, r)` | Une annonce de la base en sortie, rien pour un article : titre sans préfixe, genre, studio, synopsis, date au jour, au mois ou inconnue, fin de l'annonce | panel-veille.jsx |
| `namesIn(title, rare)`, `HOUSES` | Les noms d'œuvres d'un titre ; les journaux d'une même maison | lib/veille-view.js |
| `Agenda({ releases, view })`, `dueFrom` | Les sorties mois par mois, par paquets de 40 ; quand vient la première | panel-veille.jsx |
| `T2.anime()`, `ANIME_DATA.categories` | Lecture, noms des rubriques | lib/data-loader.js |
| `FEEDS.anime`, `buildFeed(articles, { source, rest })` | Forme commune du fil, sources réunies (`normalizeAnimeSource`) | lib/data-loader.js |

## Back : sources de données
| Table | Colonnes lues | Volumétrie |
|-------|--------------|------------|
| `anime_articles` | `id, title, summary, source, category, url, date_published, date_fetched` | 200 lignes au plus : un peu plus de deux jours d'articles, et les sorties datées du futur. À part, jusqu'à 100 sorties : celles datées depuis le 1er du mois en cours, et celles sans date que la collecte a revues depuis sept jours |

Les sorties n'ont pas de table à elles : ce sont les lignes d'AniList ou de TMDB dont le titre commence par un genre entre crochets (« [TV] »), date à venir ou inconnue. Un crochet ne suffit pas : une rédaction écrit aussi « [EXCLU] ».

## Back : pipelines qui alimentent
- **Anime sync** ([pipelines/anime_sync.py](../../pipelines/anime_sync.py), cron `0 7 * * *` UTC, [anime-sync.yml](../../.github/workflows/anime-sync.yml)) : dix flux français et anglais, douze articles au plus par flux, et les 25 animés les plus attendus d'AniList. Un article s'écrit une fois ; une annonce est mise à jour à chaque passage (date, studio, synopsis). La rubrique est devinée par mots-clés, sinon celle du flux. Un article de plus de six mois est retiré. Première est parti le 2026-12-27 : il refuse les machines de GitHub (403).
- **TMDB sync** ([pipelines/tmdb_sync.py](../../pipelines/tmdb_sync.py)) : écrit, jamais branché (pas de workflow). L'agenda accepterait ses films et ses séries.

## Appels externes
Voir [tab-updates.md](tab-updates.md) : deux lectures par le chargeur (les articles, les sorties du mois), même clé `read-articles`. AniList est appelé par le pipeline, pas par l'onglet.

## Dépendances
- **Onglets liés** : les cinq autres onglets d'actualités, par le composant partagé.
- **Variables d'env / secrets** : côté pipeline seulement, voir [secrets.md](../secrets.md).

## États & edge cases
- **Aucune sortie annoncée** : ni ligne « Prochaines sorties », ni agenda.
- **Date au 1er du mois** : la source ne connaît que le mois. Le jour n'est pas affiché, et pendant ce mois la ligne dit « dès ce mois-ci ».
- **Date au 1er janvier** : elle ne connaît que l'année. La ligne dit « en 2027 », et ferme la marche des œuvres datées.
- **Annonces d'avant décembre 2026** : elles venaient de MyAnimeList, que la collecte ne joint plus. Dès qu'AniList répond, l'agenda ne montre plus que les siennes.
- **Annonce sans date** : elle reste sous « Date inconnue » tant que la collecte la revoit. Une ligne datée de l'heure de sa collecte compte pour sans date.
- **Studio ou synopsis inconnu** : le studio n'est pas affiché ; « Pas encore de synopsis. » tient la place du texte.
- Le reste comme dans [tab-updates.md](tab-updates.md).

## Limitations connues / TODO
- [ ] Chaque sortie annoncée pour plus tard prend la place d'un article parmi les 200 lignes de la lecture ; celles du mois en cours se lisent à part.
- [ ] Les synopsis sont en anglais, et la collecte les coupe au dernier mot entier avant 320 caractères.
- [ ] Une vraie première un 1er du mois perd son jour.
- [ ] Une œuvre qui quitte les 25 plus attendues garde sa dernière date connue, même changée à la source.
- [ ] La collecte range par défaut dans `released` ce qu'elle ne reconnaît pas.

## Dernière MAJ
2026-12-27 : Première retiré (403 depuis les machines de GitHub), articles de plus de six mois purgés.
2026-12-27 : les prochaines sorties viennent d'AniList : MyAnimeList n'était plus joignable depuis juillet, l'agenda était figé.
2026-12-27 : une sortie dont on ne connaît que l'année le dit et reste annoncée toute l'année ; des annonces figées depuis plus de trois jours donnent leur date.
2026-12-27 : « critique » employé comme verbe ou adjectif ne range plus un article parmi les Critiques ; « bandes-annonces » au pluriel est reconnu.
2026-12-23 : **refonte (ADR-69).** Les prochaines sorties deviennent un agenda par mois, à la place du tableau et de ses trois filtres. Les sujets repris par plusieurs sources remplacent le bandeau, les cartes de tendances, les pastilles de couleur et six des huit formats devinés. « Sorties récentes » devient « Films et séries » : la plupart de ces articles n'annonçaient aucune sortie. Détail commun dans [tab-updates.md](tab-updates.md).
