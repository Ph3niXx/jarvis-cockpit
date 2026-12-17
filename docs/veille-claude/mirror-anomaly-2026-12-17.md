# Miroir du Soir — anomalie 2026-12-17

## Signal

- **3 jours consécutifs à 0 événement** `usage_events` (15, 16, 17 décembre), sans activité Strava ni Withings.
- **0 action créatrice depuis au moins 15 jours** (`idea_moved`, `challenge_completed`, `skill_radar_bumped`, `wiki_shared`) : le dernier événement de ce type est antérieur au 2026-12-03.
- Sur la fenêtre 03→14 décembre, l'usage est purement consultatif (2 à 22 événements/jour, que de la navigation).

## Fait annexe

- Le brief du matin du 2026-12-17 est une **erreur Gemini 503 UNAVAILABLE** stockée telle quelle dans `daily_briefs.brief_html` (71 articles collectés, brief non généré). Pas de retry visible.
- Le miroir du 2026-12-14 dit « journée silencieuse » alors que 22 événements existent ce jour-là. Hypothèse : événements arrivés après le run de 20h Paris (flush tardif ou usage nocturne). À vérifier si ça se reproduit.

## Lecture

Ce n'est pas forcément un décrochage : la télémétrie peut ne plus remonter (auth expirée, `track()` cassé, cache SW). Avant de conclure à une désaffection, ouvrir le cockpit une fois et vérifier qu'un `section_opened` arrive bien dans `usage_events`.
