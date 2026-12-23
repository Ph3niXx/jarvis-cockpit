# Radar compétences

> Le niveau en IA, axe par axe et sur cent : un cadran, les mêmes axes en lignes, et de quoi lire pour monter.

## Scope
pro

## Finalité fonctionnelle
Voir d'un coup d'œil où l'on en est sur les sous-domaines de l'IA (huit aujourd'hui), lequel est le plus bas, et quoi lire pour avancer. Les notes viennent d'un diagnostic initial. Depuis le retrait des défis et de l'analyse hebdomadaire (ADR-58), plus rien ne les fait évoluer : l'onglet le dit une fois, sous son titre, et ne présente aucune tendance. Il ne modifie rien ; une note se change en base.

## Parcours utilisateur
1. Ouvrir Radar depuis le menu : la phrase sous le titre donne l'axe le plus haut, les plus bas, et l'âge des notes.
2. Regarder le cadran : la surface pleine est le niveau, le trait pointillé la cible ; chaque axe porte son nom et sa note.
3. Parcourir les axes, du plus bas au plus haut. Le plus bas est déjà ouvert.
4. Toucher un axe, sur le cadran ou dans la liste : il s'ouvre et ressort des deux côtés. Sur un téléphone, le toucher sur le cadran fait descendre la page jusqu'à lui.
5. Lire son niveau et la distance à la cible, puis toucher un concept proposé : sa fiche s'ouvre dans le Wiki.

## Fonctionnalités
- **Phrase de tête** : le relief du radar et l'âge des notes, par exemple (inventé) « Éthique à 60, 2 axes à zéro. Notes figées depuis mars 2025. »
- **Cadran** : un radar dessiné à la taille de la place, avec quatre cercles tous les 25 points, le niveau, la cible et la moyenne. L'axe ouvert se lit au bord, par un arc clair, et à son nom. Quand la place manque, les noms se raccourcissent (« Prompt », « LLM ») ; ils sont en entier dans la liste.
- **Axes en lignes** : nom, jauge avec le trait de la cible, note. La cible est écrite une fois, sur la première ligne. Un seul axe ouvert à la fois : ouvrir l'un referme l'autre, et la ligne touchée reste sous le doigt si la page a de quoi défiler.
- **Détail d'un axe** : son niveau (débutant sous 50, intermédiaire sous 75, avancé au-delà), la distance à la cible. La date et l'origine de la note ne sont dites que si elle n'a pas été prise le même jour que la plupart des autres. L'écart sur trente jours n'apparaît que s'il y en a un.
- **Forces, lacunes et objectif** : affichés quand ils sont renseignés ; aucun ne l'est aujourd'hui.
- **Historique** : la liste des dernières notes (douze au plus) avec leur raison, dès qu'il y en a deux.
- **À lire dans le wiki** : jusqu'à trois concepts qui travaillent cet axe, celui qui porte son nom d'abord, puis les plus cités par la veille. Sur un ordinateur, chacun est suivi de sa définition. Le geste retour ramène à l'axe encore ouvert, à la même hauteur.
- **Plier ou déplier le téléphone** garde l'axe ouvert et l'endroit où l'on lisait.

## Front : structure UI
Fichiers : [cockpit/panel-radar.jsx](../../cockpit/panel-radar.jsx), [cockpit/styles-radar.css](../../cockpit/styles-radar.css). Route `"radar"`, panel Tier 2. Pièces du kit : [design-system.md](../architecture/design-system.md).

`Page.is-split`, deux bandes :

| Bande | Contenu |
|---|---|
| Tôle | `Head`, puis `Glass` : `.radar-mean`, le cadran (`Dial`, un SVG), la légende |
| Fiche | `Section` « Du plus bas au plus haut » : une ligne dépliable par axe (`Axis`, un `<details>` piloté), son détail (`Detail`) |

- Côte à côte à partir de 800 px de zone utile ; le cadran prend un peu plus de la moitié de la largeur à partir de 1 080 px. Ouvert en portrait, il reste petit pour que les premiers axes tiennent sous lui.
- Le cadran prend la largeur de sa place, dans la limite de la hauteur libre sous l'en-tête. `layout` calcule le plus grand rayon qui laisse toutes les étiquettes entières (360 px au plus) et passe aux noms courts sous 140 px de rayon.
- Le SVG porte toutes les notes dans son texte alternatif ; le clavier passe par les lignes, le cadran n'est qu'un raccourci au doigt et à la souris.

## Front : fonctions JS

| Fonction | Rôle | Fichier |
|----------|------|---------|
| `PanelRadar({ onNavigate })` | L'onglet : un axe ouvert, choisi des deux côtés et gardé par `UI.useKept` quand on le quitte | panel-radar.jsx |
| `readAxes(built, rows)` | Axes de `APPRENTISSAGE_DATA.radar`, complétés par les lignes brutes (objectif, date, raison de chaque note) ; rien si la base est vide | panel-radar.jsx |
| `news(axes)` | Phrase de tête ; des axes à égalité se comptent au lieu d'en nommer un | panel-radar.jsx |
| `layout(axes, width)`, `Dial` | Géométrie et dessin du cadran, zones à toucher | panel-radar.jsx |
| `TOPICS`, `conceptsFor` | Concepts du wiki par axe, par catégorie et par nom | panel-radar.jsx |
| `loadRadar()`, `buildRadar(rows)` | Lecture au démarrage ; notes de 0 à 5 mises sur cent, cible, niveau, écart sur trente jours, historique | lib/data-loader.js |

Tests : [tests/test_signals_ideas_tools.mjs](../../tests/test_signals_ideas_tools.mjs).

## Back : sources de données

| Table | Colonnes | Usage |
|-------|----------|-------|
| `skill_radar` | `axis, axis_label, score, strengths, gaps, goals, history, last_assessed` | Lue au démarrage de l'application, 8 lignes |
| `wiki_concepts` | `slug, name, category, summary_beginner` | Lecture légère du démarrage (`T2.wiki_terms`), 200 lignes au plus, les plus citées d'abord |

- `score` va de 0 à 5 et s'affiche multiplié par 20 ; une valeur au-delà de 5 est prise pour une note déjà sur cent.
- `history` est un tableau de `{ date, score, reason }`, parfois rangé en texte ; les deux formes sont lues.
- La table n'a pas de cible : le chargeur met 85 partout.

## Back : pipelines qui alimentent
Aucun. Le dernier écrivain, l'onglet Challenges, est parti avec ADR-58 ([spec archivée](_archive/tab-challenges.md)).

## Appels externes
- **Supabase REST**, en lecture. Ni `localStorage`, ni télémétrie propre.

## Dépendances
- **Onglets aval** : Wiki IA (fiche d'un concept). Les fonctions de texte viennent de `lib/wiki-tooltip.js` (`window.wikiTerms`).
- **Pipelines, variables d'env, secrets** : aucun.

## États & edge cases
- **Aucune note** : « Aucun axe noté pour l'instant » sous le titre, et « Le radar se dessine à la première note » à la place du cadran.
- **Lecture en échec** : écran commun à tous les onglets, avec « Réessayer ». Une lecture manquée au démarrage est refaite à l'ouverture de l'onglet.
- **Retour dans l'onglet** : pendant dix minutes, l'axe choisi reste ouvert.
- **Wiki pas lu** : « Le wiki n'a pas pu être lu. » et « Réessayer », dans l'axe ouvert. **Aucun concept pour l'axe** : le bloc de lecture disparaît.
- **Une seule note pour un axe** : pas d'historique ; sa date et sa raison ne sont dites que si elle a été prise un autre jour que la plupart.
- **Cibles différentes selon les axes** : plus de chiffre commun, ni dans la légende ni sur la première ligne ; le trait de chaque jauge suffit.
- **Moins de trois axes** : pas de cadran, les lignes seulement.

## Limitations connues / TODO
- [ ] **Notes figées** : aucun geste dans l'application ne permet de se réévaluer.
- [ ] **Cible unique** : 85 vient du chargeur, pas d'un choix.
- [ ] **Forces, lacunes et objectifs vides** en base.
- [ ] **Correspondance entre axes et concepts écrite dans l'onglet** : un nouvel axe n'a rien à lire tant qu'il n'est pas dans `TOPICS`. « Business & stratégie » n'a pas de concept dans le wiki.

## Dernière MAJ
2026-12-23 : **refonte (ADR-69).** Un cadran lisible sur verre noir et les axes en lignes, à la place du radar étroit entre deux colonnes. Presque chaque axe propose désormais de quoi lire dans le wiki. Retirés : les quatre pavés calculés, les trois indicateurs de tête, l'écart sur trente jours quand il est nul et la mini-courbe, qui ne montraient plus que des zéros. L'âge des notes est dit une fois, sous le titre.

2026-11-24 : retrait des défis, des recommandations et de l'assistant local (ADR-57, ADR-58) ; plus aucun écrivain. Avant : voir l'historique git de ce fichier.
