# Miroir du Soir — anomalie 2026-12-10

**Signal** : aucune action créatrice détectée sur les 5 derniers jours (06 → 10 décembre), seuil de 3 jours dépassé.

## Constat (usage_events, TZ Europe/Paris)

| Jour | Events | Types |
|---|---|---|
| 2026-12-10 | 0 | — |
| 2026-12-09 | 3 | section_opened ×2, zero_state_shown ×1 |
| 2026-12-08 | 0 | — |
| 2026-12-07 | 4 | section_opened ×3, zero_state_shown ×1 |
| 2026-12-06 | 6 | section_opened ×2, zero_state_shown ×2, recent_filter_auto_on ×2 |

Dernière occurrence de chaque action créatrice :

| Action | Dernière fois | 30 derniers jours |
|---|---|---|
| challenge_completed | 2026-04-24 | 0 |
| skill_radar_bumped | 2026-04-23 | 0 |
| wiki_shared | 2026-04-23 | 0 |
| idea_moved | 2026-04-23 | 0 |
| search_performed | 2026-04-20 | 0 |
| idée créée (business_ideas) | 2026-04-14 | 0 |
| activité Strava | 2026-06-30 | 0 |
| link_clicked (consommation) | 2026-11-25 | 3 |

## Lecture

Ce n'est pas une rupture récente, c'est un plateau : les actions créatrices s'arrêtent fin avril 2026,
et depuis le cockpit sert presque uniquement de lecteur de brief (ouvertures de section, sans clic
ni recherche). Deux hypothèses à départager avant de conclure à un décrochage :

1. **Usage réel** : les boucles action (challenges, radar, idées) ne sont plus utilisées.
2. **Télémétrie cassée** : les `track()` de ces boucles ne partent plus depuis un refacto du printemps.
   Une chute nette au même moment pour 5 types d'events différents le rend plausible. À vérifier en
   faisant une action à la main puis en regardant `usage_events`.

## Note annexe

Pas de `daily_briefs` ni d'`articles` pour le 2026-12-10 au moment du run (20h07 Paris). Les briefs récents
sont arrivés entre 16h17 et 21h04 Paris, donc ce n'est pas encore un retard anormal.
