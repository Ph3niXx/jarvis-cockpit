# Miroir du soir — anomalie 2026-12-06

**Signal** : 9 jours consécutifs (2026-11-28 → 2026-12-06) sans aucune action créatrice dans le cockpit.

| Indicateur (9 jours) | Valeur |
|---|---|
| Sections ouvertes | `brief`, `creator` uniquement |
| `link_clicked` | 0 |
| `search_performed` | 0 |
| `idea_moved` / idées créées | 0 / 0 |
| `challenge_completed` | 0 |
| `skill_radar_bumped` | 0 |
| `wiki_shared` | 0 |

Autres events observés : `section_opened` (1 à 7/jour), `zero_state_shown`, `recent_filter_auto_on`, `hero_delta_shown`.

**Lecture** : le cockpit est consommé comme un fil d'actu (brief) et plus comme outil d'action.

**Hypothèse technique à vérifier** : 0 `link_clicked` sur 9 jours alors que le brief est ouvert tous les jours, c'est suspect. Possible régression de l'instrumentation `track('link_clicked')` côté panel brief — à vérifier avant de conclure à un décrochage.
