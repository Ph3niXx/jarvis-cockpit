# Miroir du Soir — anomalie du 2026-12-02

Signal tracé hors miroir : la série dépasse largement le seuil « 3 jours consécutifs sans action créatrice ».

## Constat (source : `usage_events`, fenêtre 30 jours glissants, TZ Europe/Paris)

- **Aucune action créatrice tracée sur 30 jours** : 0 `idea_moved`, 0 `challenge_completed`, 0 `skill_radar_bumped`, 0 `wiki_shared`, et aucune ligne créée dans `business_ideas` sur 14 jours.
- **Dernier `link_clicked` : 2026-11-24.** Huit jours de brief ouvert sans qu'un article soit cliqué.
- **Volume en baisse** : 9 à 13 events/jour du 22 au 25 novembre, 3 à 6 depuis le 30 novembre. Le 2 décembre : 3 `section_opened` (brief x2, creator x1), rien d'autre.
- Aucune activité Strava ni mesure Withings synchronisée ce jour.

## Deux lectures possibles, à départager

1. **Décrochage réel** : le cockpit est devenu un coup d'oeil au brief du matin, sans approfondissement.
2. **Angle mort de télémétrie** : sur 30 jours, les seuls `event_type` présents sont `section_opened`, `recent_filter_auto_on`, `zero_state_shown`, `jobs_action`, `mediatheque_*`, `hero_delta_shown`, `link_clicked`, `jp_band_shown`, `jobs_feedback`. Si des idées ont été manipulées ou des challenges faits pendant cette période, les events correspondants ne remontent pas — à vérifier contre [docs/telemetry.md](../telemetry.md) avant de conclure au décrochage.

## Non corrigé ici

Note de constat uniquement. Aucune modification de code ni de données.
