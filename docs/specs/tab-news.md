# Actualités

> L'actualité générale de Paris, de France et du monde, et les sujets que plusieurs rédactions reprennent.

## Scope
mixte

## Finalité fonctionnelle
Prendre le pouls de l'information en deux minutes : les sujets dont tout le monde parle d'abord, le fil par zone ensuite. L'onglet partage tout avec [Veille IA](tab-updates.md) (liste, fiche, lecture, filtres, clavier) ; cette page ne décrit que ses différences.

## Parcours utilisateur
1. Ouvre « Actus » depuis la navigation. La phrase sous le titre compte les sujets repris par plusieurs sources depuis hier.
2. Lit « À lire d'abord » : jusqu'à neuf sujets et les rédactions qui les traitent, avec un extrait de chacun sur grand écran.
3. Choisit une ou plusieurs zones (France, International, Paris) pour resserrer la liste.
4. Ouvre un article ; « Aussi traité par » donne la version des autres rédactions, et le sujet entier passe en lu.

## Fonctionnalités
- **À lire d'abord** : les sujets des deux derniers jours que le plus de rédactions ont repris depuis hier.
- **Zones** : France, International et Paris, toujours dans cet ordre, selon le flux d'où vient l'article.
- **Sources réunies** : les flux d'une même rédaction (la une, l'international, Paris) comptent pour une seule source.
- **Titres allégés** : « EN DIRECT », « VIDÉO » ou « REPORTAGE » en tête du titre sont retirés.

## Front : structure UI
Composant partagé : [cockpit/panel-veille.jsx](../../cockpit/panel-veille.jsx), structure dans [tab-updates.md](tab-updates.md). Route `news`, `corpus="NEWS_DATA"`. Dans `TABS` : `catLabel: "Zone"`, `order` (l'ordre des zones) et `showCat: false` (la zone n'est pas écrite sur la ligne, les noms des rédactions la disent). L'article ouvert la donne.

## Front : fonctions JS
| Fonction | Rôle | Fichier |
|----------|------|---------|
| `T2.news()`, `NEWS_DATA.categories` | Lecture, noms des zones | lib/data-loader.js |
| `FEEDS.news`, `buildFeed(articles, { source, rest })` | Forme commune du fil, rédactions réunies (`normalizeNewsSource`) | lib/data-loader.js |

## Back : sources de données
| Table | Colonnes lues | Volumétrie |
|-------|--------------|------------|
| `news_articles` | `id, title, summary, source, category, url, date_published, date_fetched` | 200 lignes au plus, plus celles que leur flux ne date pas (Le Parisien), placées à leur heure de collecte : un peu plus de deux jours |

## Back : pipelines qui alimentent
- **News sync** ([pipelines/news_sync.py](../../pipelines/news_sync.py), cron `15 7 * * *` UTC, [news-sync.yml](../../.github/workflows/news-sync.yml)) : douze flux (trois pour Paris, cinq pour la France, quatre pour l'international), douze articles au plus par flux. La zone vient du flux, pas du texte. Un article de plus de six mois est retiré.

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
- [ ] La zone est celle du flux : un article national sur Paris reste en « France ». Présent dans deux flux, il prend la zone du plus précis (Paris, puis International, puis France).
- [ ] Pas de rubrique économie, culture ou société : les flux suivis ne les distinguent pas.

## Dernière MAJ
2026-12-27 : les articles de plus de six mois sont purgés.
2026-12-27 : Le Parisien, dont le flux ne date pas ses articles, apparaît enfin ; un article international mis à la une n'est plus rangé en « France » (pour les prochains articles).
2026-12-23 : **refonte (ADR-69).** Les sujets repris par plusieurs rédactions remplacent le bandeau, les cartes de tendances par zone, les pastilles de couleur et les formats devinés (interview, tribune, analyse). Détail commun dans [tab-updates.md](tab-updates.md).
