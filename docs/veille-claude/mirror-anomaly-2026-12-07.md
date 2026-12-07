# Miroir du soir — anomalie 2026-12-07

**Signal** : 16 jours consécutifs (22/11 → 07/12) sans aucune action créatrice dans `usage_events`
(`idea_moved`, `challenge_completed`, `skill_radar_bumped`, `wiki_shared` = 0 ; aucune `business_ideas` créée aujourd'hui).

| Jour | Events | Actions créatrices |
|---|---|---|
| 2026-12-07 | 3 | 0 |
| 2026-12-06 | 6 | 0 |
| 2026-12-05 | 9 | 0 |
| 2026-12-04 | 6 | 0 |
| 2026-12-03 | 9 | 0 |
| 2026-12-02 | 3 | 0 |
| 2026-12-01 | 5 | 0 |
| 2026-11-30 → 11-22 | 1–13/jour | 0 |

**Tendance** : le volume baisse aussi (10–13 events/jour fin novembre → 3–9 début décembre).
Le 07/12 : 2 `section_opened` (brief, creator) + 1 `zero_state_shown`, 0 clic, 0 recherche.

**À vérifier** : soit désengagement réel, soit un trou d'instrumentation (les events créateurs
sont-ils toujours émis par le front ? `zero_state_shown` est le seul type non-navigation vu récemment).
