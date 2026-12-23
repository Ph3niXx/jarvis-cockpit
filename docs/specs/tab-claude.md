# Claude

> Ce qui change chez Claude : les versions de Claude Code et des SDK, les billets du blog, les skills officiels.

## Scope
pro

## Finalité fonctionnelle
Séparer les sorties de Claude du reste de la veille IA : quelle version vient de sortir, et qu'est-ce qu'elle change ? L'onglet partage tout avec [Veille IA](tab-updates.md) (liste, fiche, lecture, filtres, clavier) ; cette page ne décrit que ses différences.

## Parcours utilisateur
1. Ouvre « Claude » depuis la navigation. La phrase sous le titre nomme la dernière version qui apporte du neuf : « Claude Code 1.2.3 est sorti hier à 20 h 10 ».
2. Lit « Dernières versions » : une par produit, avec ses nouveautés et sa date, puis d'une phrase ce qui l'a suivie. « À lire aussi » reprend les derniers billets et skills non lus.
3. Parcourt la liste, où chaque version montre ses nouveautés en quelques lignes, sans l'ouvrir.
4. Touche une version : ses notes s'affichent en liste sur la fiche, groupées quand la source les groupe. Sous le titre, « après la 1.2.2 » ouvre la version d'avant ; « Lire les notes » mène à la page d'origine.
5. Ne garde qu'un produit en touchant son nom au-dessus de la liste, sur un jour, sept jours ou tout ce qui est chargé.

## Fonctionnalités
- **Dernières versions** : Claude Code, Agent SDK, SDK Python et SDK TypeScript, sur sept jours. De simples corrections ne cachent pas une nouveauté : la fiche montre la dernière version qui apporte du neuf, et une phrase nomme celles qui l'ont suivie. Les produits qui n'ont publié que des corrections tiennent sur une ligne, « Sans nouveauté », chacun avec sa dernière version.
- **Versions jumelles** : deux SDK publiés ensemble avec presque les mêmes notes, même de simples corrections, ne font qu'une ligne, « SDK Python 1.4.0 et TypeScript 1.3.0 ». « Publiée avec » mène à l'autre.
- **Versions nommées** : un numéro seul reçoit le nom de son produit, et la variante quand il y en a une (AWS, Google Cloud).
- **Notes lisibles** : le texte d'un seul bloc redevient une liste, avec ses groupes en français (nouveautés, corrections, ruptures). Les phrases restent celles de la source, en anglais.
- **Billets du blog** : le sommaire collé devant le texte est retiré.
- **Filtre par source** : les rubriques sont ici les six canaux suivis.

## Front : structure UI
Composant partagé : [cockpit/panel-veille.jsx](../../cockpit/panel-veille.jsx), structure dans [tab-updates.md](tab-updates.md). Route `claude`, `corpus="CLAUDE_DATA"`. Dans `TABS` : `catLabel: "Source"`, `by: "source"`, `first: "versions"` et `order` (l'ordre des six canaux).

Dans la liste, la bande d'une version porte `.vl-version` (nouveautés sur cinq lignes au plus). Sur téléphone, versions (`.vl-pick`) et billets se suivent sous « À lire d'abord », sans la ligne « Sans nouveauté ».

## Front : fonctions JS
| Fonction | Rôle | Fichier |
|----------|------|---------|
| `releaseOf(source, title)` | Reconnaît une version publiée et rend produit, variante et numéro | lib/article-view.js |
| `releaseNotes(text)` | Notes d'une version en groupes et en lignes | lib/article-view.js |
| `findVersions(items, now, order, storyOf)` | Sur sept jours, par produit : la dernière version qui apporte du neuf et celles qui l'ont suivie, ou sa dernière version si rien n'est neuf | lib/veille-view.js |
| `findTwins(items)` | Deux paquets publiés à une heure d'écart au plus, avec au moins 60 % de notes communes | lib/veille-view.js |
| `newIn(x)` | Les notes qui annoncent du neuf, sans les corrections ni l'entretien | lib/veille-view.js |
| `dropContents(s)` | Retire le sommaire d'un billet du blog | lib/article-view.js |
| `T2.claude()`, `FEEDS.claude`, `buildFeed(articles, { source, rest })` | Lecture et forme commune du fil | lib/data-loader.js |

## Back : sources de données
| Table | Colonnes lues | Volumétrie |
|-------|--------------|------------|
| `articles` | `id, title, summary, source, section, url, date_published, date_fetched` | section `claude`, 200 lignes au plus : environ deux mois |

## Back : pipelines qui alimentent
- **Daily pipeline** ([main.py](../../main.py), cron `23 3 * * *` UTC) : six flux de section `claude`. Le blog passe par un miroir tiers non officiel de claude.com/blog, car anthropic.com n'expose plus de flux (ADR-44) ; les cinq autres sont les flux GitHub officiels de Claude Code, des deux SDK, de l'Agent SDK et des skills.

## Appels externes
Voir [tab-updates.md](tab-updates.md) : une lecture par le chargeur (`claude_articles`), la même relecture des articles gardés, même clé `read-articles`.

## Dépendances
- **Onglets liés** : `updates`, qui montre aussi ces articles sous la rubrique « Claude » ; `veille-outils`, qui suit les outils et les pratiques.
- **Variables d'env / secrets** : aucune côté front.

## États & edge cases
- **Rien de neuf dans les versions des deux derniers jours** : la phrase d'état passe au dernier article, avec sa date.
- **Aucune nouveauté en sept jours** : « Dernières versions » ne garde que sa ligne « Sans nouveauté ».
- **Version sans notes** : « Version publiée sans notes. »
- **Titre de commit coupé par GitHub** : la première ligne du résumé le complète quand elle le contient.
- Le reste comme dans [tab-updates.md](tab-updates.md).

## Limitations connues / TODO
- [ ] Le blog dépend d'un miroir tiers : s'il s'arrête, les billets ne remontent plus, sans erreur.
- [ ] Les skills arrivent par la liste des commits : un correctif de texte y pèse autant qu'un ajout.
- [ ] Une correction se reconnaît aux mots de ses notes (« Fixed », « Bug fixes ») : rédigée autrement, elle passe pour une nouveauté.

## Dernière MAJ
2026-12-23 : **refonte (ADR-69).** Les versions qui apportent du neuf et leurs notes passent en tête, à la place du bandeau, des cartes par canal et des tendances. Détail commun dans [tab-updates.md](tab-updates.md).

2026-08-21 : le flux d'anthropic.com, mort, est remplacé par un miroir tiers (ADR-44).
