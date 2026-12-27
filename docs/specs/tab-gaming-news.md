# Gaming

> L'actualité des jeux vidéo : les sujets du moment, puis tout le reste par rubrique.

## Scope
perso

## Finalité fonctionnelle
Savoir de quoi parle la presse du jeu vidéo aujourd'hui, en français et en anglais, sans ouvrir neuf sites. L'onglet partage tout avec [Veille IA](tab-updates.md) (liste, fiche, lecture, filtres, clavier) ; cette page ne décrit que ses différences. Les jeux joués et suivis sont dans [Mes jeux](tab-gaming.md).

## Parcours utilisateur
1. Ouvre « Gaming » depuis la navigation. La phrase sous le titre compte les sujets repris par plusieurs sources depuis hier.
2. Lit « À lire d'abord » : jusqu'à neuf sujets et leurs sources, de préférence en français, avec un extrait de chacun sur grand écran.
3. Choisit une rubrique (jeux, à venir, industrie, e-sport, divers), les bandes-annonces ou les critiques pour resserrer la liste.
4. Ouvre un article ; « Aussi traité par » donne la version des autres sites.

## Fonctionnalités
- **À lire d'abord** : les sujets des deux derniers jours que le plus de sites ont repris depuis hier, avec la liste de ces sites.
- **Rubriques** : jeux, à venir, industrie, e-sport et divers, toujours dans cet ordre. « Jeux » réunit les tests, les sorties et tout ce qui n'entre pas ailleurs. « E-sport » ne garde que les compétitions : le reste des articles de Dexerto, qui y arrivent presque tous, rejoint les jeux, l'industrie ou, s'il ne parle pas de jeux, « Divers ».
- **Bandes-annonces et critiques** : les deux formats qu'un titre annonce sans ambiguïté se filtrent à côté des rubriques.

## Front : structure UI
Composant partagé : [cockpit/panel-veille.jsx](../../cockpit/panel-veille.jsx), structure dans [tab-updates.md](tab-updates.md). Route `gaming_news`, `corpus="GAMING_DATA"`. Dans `TABS` : `kinds` (bandes-annonces et critiques, `KINDS`), l'ordre des rubriques (`order`) et `sort: sortGaming`. Sans `showCat`, la rubrique n'est pas écrite sur la ligne ; l'article ouvert la donne.

## Front : fonctions JS
| Fonction | Rôle | Fichier |
|----------|------|---------|
| `sortGaming(cat, source, said)` | Remet à sa place un article rangé en e-sport d'après sa source seule | panel-veille.jsx |
| `T2.gaming_news()`, `GAMING_DATA.categories` | Lecture, noms des rubriques (`releases` se dit « Jeux ») | lib/data-loader.js |
| `FEEDS.gaming_news`, `buildFeed(articles, { source, rest })` | Forme commune du fil ; un article sans rubrique rejoint `releases` | lib/data-loader.js |

## Back : sources de données
| Table | Colonnes lues | Volumétrie |
|-------|--------------|------------|
| `gaming_articles` | `id, title, summary, source, category, url, date_published, date_fetched` | 200 lignes au plus : environ trois jours |

## Back : pipelines qui alimentent
- **Gaming sync** ([pipelines/gaming_sync.py](../../pipelines/gaming_sync.py), cron `45 6 * * *` UTC, [gaming-sync.yml](../../.github/workflows/gaming-sync.yml)) : huit flux français et anglais, quinze articles au plus par flux ; un article de plus de six mois est retiré. IGN est parti le 2026-12-27 : il refuse les machines de GitHub (403). La rubrique est devinée par mots-clés dans le titre et le résumé, sinon celle du flux.

## Appels externes
Voir [tab-updates.md](tab-updates.md) : une lecture par le chargeur, même clé `read-articles`.

## Dépendances
- **Onglets liés** : les cinq autres onglets d'actualités, par le composant partagé.
- **Variables d'env / secrets** : côté pipeline seulement, voir [secrets.md](../secrets.md).

## États & edge cases
- **Quelques jours chargés seulement** : deux périodes, « 1 jour » et « Tout », et rien n'est comparé au rythme habituel.
- Le reste comme dans [tab-updates.md](tab-updates.md).

## Limitations connues / TODO
- [ ] La lecture est bornée à 200 lignes : pas de vue sur la semaine.
- [ ] Une bande-annonce ou une critique dont le titre ne dit pas le mot n'est pas reconnue.
- [ ] La collecte range par défaut dans `releases` ce qu'elle ne reconnaît pas : une vraie rubrique « sorties » demanderait de revoir ses mots-clés.
- [ ] Les articles de Dexerto sont reclassés par mots-clés, à l'écran : à corriger à la source, dans la collecte.
- [ ] Un sujet traité seulement en anglais garde son titre anglais.

## Dernière MAJ
2026-12-27 : IGN retiré (403 depuis les machines de GitHub), articles de plus de six mois purgés.
2026-12-27 : « critique » employé comme verbe ou adjectif ne range plus un article parmi les Critiques ; « bandes-annonces » au pluriel est reconnu.
2026-12-23 : **refonte (ADR-69).** Les sujets repris par plusieurs sites remplacent le bandeau, les cartes de tendances, les pastilles de couleur et six des huit formats devinés. « Sorties récentes » devient « Jeux » : la plupart de ces articles n'annonçaient aucune sortie. Détail commun dans [tab-updates.md](tab-updates.md).
