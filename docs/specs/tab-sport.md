# Sport

> L'actualité de six disciplines, et les sujets que plusieurs rédactions reprennent.

## Scope
perso

## Finalité fonctionnelle
Suivre le sport en deux minutes : les sujets du moment d'abord, le détail par discipline ensuite. L'onglet partage tout avec [Veille IA](tab-updates.md) (liste, fiche, lecture, filtres, clavier) ; cette page ne décrit que ses différences.

## Parcours utilisateur
1. Ouvre « Sport » depuis la navigation. La phrase sous le titre compte les sujets repris par plusieurs sources depuis hier.
2. Lit « À lire d'abord » : jusqu'à neuf sujets et les sources qui les traitent, avec un extrait de chacun sur grand écran.
3. Choisit une ou plusieurs disciplines pour resserrer la liste.
4. Ouvre un article ; « Aussi traité par » donne la version des autres rédactions.

## Fonctionnalités
- **À lire d'abord** : les sujets des deux derniers jours que le plus de rédactions ont repris depuis hier. S'il n'en reste aucun à lire, ceux de la semaine, sous « Cette semaine » ; s'il en reste moins de trois, « Derniers arrivés » ajoute le dernier article de chaque source.
- **Disciplines** : football, rugby, cyclisme, tennis, natation et e-sport, toujours dans cet ordre. Celles qui n'ont rien sur la période ne sont pas proposées.
- **Sources réunies** : les flux d'une même rédaction, un par discipline, comptent pour une seule source.
- **Titres allégés** : la discipline répétée en tête du titre est retirée, elle est déjà écrite à côté de la source.

## Front : structure UI
Composant partagé : [cockpit/panel-veille.jsx](../../cockpit/panel-veille.jsx), structure dans [tab-updates.md](tab-updates.md). Route `sport`, `corpus="SPORT_DATA"`. Dans `TABS` : `catLabel: "Discipline"`, `showCat` (discipline sur la ligne) et `order` (l'ordre des disciplines).

## Front : fonctions JS
| Fonction | Rôle | Fichier |
|----------|------|---------|
| `T2.sport()`, `SPORT_DATA.categories` | Lecture, noms des disciplines | lib/data-loader.js |
| `FEEDS.sport`, `buildFeed(articles, { source, rest })` | Forme commune du fil, rédactions réunies (`normalizeSportSource`) | lib/data-loader.js |

## Back : sources de données
| Table | Colonnes lues | Volumétrie |
|-------|--------------|------------|
| `sport_articles` | `id, title, summary, source, category, url, date_published, date_fetched` | 200 lignes au plus : environ trois jours |

## Back : pipelines qui alimentent
- **Sport sync** ([pipelines/sport_sync.py](../../pipelines/sport_sync.py), cron `30 6 * * *` UTC, [sport-sync.yml](../../.github/workflows/sport-sync.yml)) : douze flux de L'Équipe, RMC Sport et Cyclism'Actu, quinze articles au plus par flux. La discipline vient du flux. Un article de plus de six mois est retiré.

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
- [ ] Avec trois rédactions, un sujet a rarement plus de deux sources.

## Dernière MAJ
2026-12-27 : les articles de plus de six mois sont purgés.
2026-12-23 : **refonte (ADR-69).** Les sujets repris par plusieurs rédactions remplacent le bandeau, les cartes de tendances par discipline, les pastilles de couleur et les formats devinés (transfert, résultat, blessure). Détail commun dans [tab-updates.md](tab-updates.md).
