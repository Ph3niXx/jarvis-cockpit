# Architecture — source de vérité

Ce dossier contient la description **déclarative** de l'architecture du cockpit. Il est lu par l'onglet Jarvis Lab (rayon « Schémas » et, pour les décisions, rayon « Décisions »), par la surveillance des collectes (`pipelines/pipeline_health.py` lit `pipelines.yaml`) et par la CI (`validate-arch`, `arch-drift-check`).

**Règle cardinale** : toute PR qui touche un chemin à impact architectural (pipeline, panel, workflow cron, migration SQL, Edge Function ou routine distante) **doit** mettre à jour le ou les fichiers de ce dossier dans le **même commit**. La CI `arch-drift-check` émet un warning si elle détecte une dérive (non bloquant). La CI `validate-arch` fail si le schéma des YAML est cassé ou si un ID référencé n'existe pas.

## Fichiers

| Fichier | Rôle | Format |
|---|---|---|
| [layers.yaml](layers.yaml) | Les pièces du cockpit en trois rangées (navigateur, fonctions et routines, services en ligne) et leurs liaisons. Source de « Vue d'ensemble ». | YAML |
| [pipelines.yaml](pipelines.yaml) | Catalogue des crons GitHub Actions : id, cron, workflow, input API, output tables, durée, budget. Source de « Horaires des collectes » et de l'onglet Santé. | YAML |
| [dependencies.yaml](dependencies.yaml) | Matrice panel ↔ table : qui lit quoi, qui écrit quoi, RLS par table. Source de « Tables, qui écrit et qui lit » et de « Tables et appels », sur la fiche de chaque onglet. | YAML |
| [flows/](flows/) | Un YAML par domaine fonctionnel (veille-ia, perso-jeux, perso-strava…). Source de « Le trajet d'une donnée ». | YAML |
| [decisions.md](decisions.md) | ADR léger des décisions d'architecture (Contexte → Décision → Conséquences). | Markdown |

## Dessiner la vue d'ensemble

`layers.yaml` dit quelles pièces existent et qui parle à qui. La place de chacune et le tracé des liaisons sont calculés à l'écran (`Overview` et `route()`, [panel-jarvis-lab.jsx](../../cockpit/panel-jarvis-lab.jsx)) : aucune position ne s'écrit dans le fichier.

**Les pièces.** Une rangée par couche, dans l'ordre du fichier, toutes de la même largeur. Quatre pièces par rangée est un maximum pour un téléphone, avec un `title` de 28 signes au plus.

**Les liaisons.** Chacune part du bas ou du haut d'une pièce, court entre deux rangées sur sa propre ligne et entre dans l'autre à angle droit. Jamais de diagonale.

| Elle relie | Elle passe |
|---|---|
| deux rangées voisines | entre les deux ; tout droit si les pièces sont l'une sous l'autre |
| deux pièces de la même rangée | sous la rangée |
| deux rangées qui ne se touchent pas | par le rail de gauche |

- **Mettre en première colonne les pièces qui parlent à la base** (`panels`, `routines`, `supabase`) : leurs liaisons restent courtes et prennent le rail sans détour.
- **S'en tenir aux liaisons qui comptent.** L'ordre des lignes est choisi pour se croiser le moins possible, mais seulement jusqu'à cinq liaisons coudées entre deux rangées. Au-delà, elles suivent l'ordre du fichier.

**Ce qui se lit, et où.**

| Champ | À l'écran |
|---|---|
| `title` | sur la pièce |
| `subtitle` | sur la pièce si l'écran est large, et toujours une fois la pièce touchée ; sans point final, l'écran l'ajoute |
| `meta` | une fois la pièce touchée |
| `label` d'une liaison | dans la liste « Qui appelle qui », jamais sur le dessin |
| `sublabel` d'une couche | lu par les lecteurs d'écran seulement |

Toucher une pièce éteint ce qui ne la concerne pas. Il n'y a ni légende ni couleur par type : la seule teinte est celle de l'état des collectes, sur `gh_actions` et `routines`. `type` (`adjacent`, `cross_layer`, `intra_layer`) ne change donc rien au dessin ; `validate_architecture.py` le contrôle.

## Checklist : modifier un type d'objet

| Type de modif | Fichiers à éditer dans le même commit |
|---|---|
| Nouveau pipeline (script + workflow + cron) | `pipelines.yaml` + `flows/<domaine>.yaml` + `dependencies.yaml` (si nouvelles tables) + `decisions.md` si choix structurant |
| Nouveau panel | `dependencies.yaml` + `layers.yaml` si impact topologique (rare) + spec `docs/specs/tab-<slug>.md` |
| Nouvelle table Supabase | `dependencies.yaml` (owner_pipeline + RLS) + `flows/<domaine>.yaml` (branche écriture) |
| Nouveau secret / variable d'env | entrée dans `docs/secrets.md` (règle du § Secrets de `CLAUDE.md`) + `decisions.md` si la décision est structurante |
| Nouvelle Edge Function ou routine distante | `layers.yaml` (couche middle) + `decisions.md` |
| Suppression d'un panel ou pipeline | Retirer le panel de `dependencies.yaml` et le pipeline de `pipelines.yaml` ; ses tables restent déclarées en `status: orphan` ; passer le flow concerné en `status: archived` (voir ci-dessous) |
| Colonne renommée ou règle d'onglet changée, sur une table dont les `notes` citent un widget iPhone | Le widget, à reprendre dans une conversation Claude : son code n'est pas dans le dépôt (ADR-74) |
| Refacto cosmétique / iso-fonctionnel | Aucun fichier archi à toucher |

## Retirer une brique : tables orphelines, flows archivés

Conventions appliquées aux retraits du 2026-11-24 (ADR-57 à ADR-60).

- **Tables** : on ne supprime ni table ni ligne. Une table que plus aucun pipeline n'alimente et qu'aucun onglet ne lit reste déclarée dans `dependencies.yaml` avec `status: orphan` ; `owner_pipeline` garde son dernier écrivain connu et `notes` dit ce qui la lit encore hors du cockpit (sauvegarde, routine distante). La convention est définie en tête de `dependencies.yaml`.
- **Flows** : le fichier reste dans `flows/` pour l'historique, avec `status: archived` et un commentaire d'en-tête daté qui cite l'ADR. On en retire la clé `pipeline.workflow`, dont `validate_architecture.py` vérifie que le fichier existe. Les trajets proposés par Jarvis Lab sont une liste écrite en dur (`__ARCH_FLOW_SLUGS`, `cockpit/panel-jarvis-lab.jsx`), en paires `[identifiant, titre]` : y retirer la paire. À l'inverse, un nouveau trajet ne s'affiche qu'une fois sa paire ajoutée.
- **Santé** : retirer le pipeline de `pipelines.yaml` suffit ; `prune_health` (`pipelines/pipeline_health.py`) élague sa ligne de `pipeline_health` au contrôle suivant (ADR-45). Seules sont élaguées les briques sorties du catalogue ou passées en `draft` ou `archived`. Depuis le 2026-11-24 (ADR-68), une brique `paused` qui porte un bloc `health` reste dans `pipeline_health` avec le statut `paused`, sa date et sa raison : Santé l'affiche « en pause », sans alarme dans le Brief ni sous le titre des onglets qu'elle alimente, et hors de l'issue d'alerte.

## Pourquoi pas Mermaid ?

Mermaid gère mal trois contraintes qu'on a ici :
1. Des rangées fixes, dans l'ordre du fichier, qui tiennent sur un téléphone.
2. Des liaisons à angle droit, chacune sur sa ligne, avec un rail pour celles qui sautent une rangée. Mermaid pose les siennes où il veut.
3. Des thèmes jour et nuit par variables CSS. Mermaid dépend de son propre thème.

Les pièces sont donc de simples boutons, et les liaisons un SVG mesuré sur leur place réelle, redessiné quand la largeur change, aux couleurs du cockpit (`--tx`, `--tx2`, `--fill`).
