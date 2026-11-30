# Miroir du soir — anomalie du 2026-11-30

Note écrite par la routine Miroir du Soir (ÉTAPE 5 : signal fort uniquement).

## Signal 1 — cinq jours consécutifs sans action

Du 26 au 30 novembre, `usage_events` ne contient que des `section_opened`
et des événements d'affichage (`zero_state_shown`, `hero_delta_shown`,
`recent_filter_auto_on`). Aucun `link_clicked`, `search_performed`,
`idea_moved`, `challenge_completed`, `skill_radar_bumped` ni `wiki_shared`,
aucune idée créée. Dernière action : un `link_clicked` le 25 novembre.

| Jour | `section_opened` | Actions |
|---|---|---|
| 26/11 | 2 | 0 |
| 27/11 | 5 | 0 |
| 28/11 | 1 | 0 |
| 29/11 | 3 | 0 |
| 30/11 | 4 (brief ×2, creator ×2) | 0 |

## Signal 2 — le brief « du matin » arrive le soir (cause probable du signal 1)

Le 30/11, les deux visites (09h56 et 11h41, heure de Paris) ont déclenché
`zero_state_shown` : la ligne `daily_briefs` du jour n'a été créée qu'à 19h33.

Constats sur le workflow `daily_digest.yml` (cron `0 6 * * *`) :

- **Démarrage très tardif.** Les 12 derniers runs planifiés ont démarré entre
  14h10 et 18h32 UTC, soit 8 à 12 h après l'heure du cron. Brief créé à
  17h16 (27/11), 16h09 (28/11), 16h12 (29/11), 19h33 (30/11), heure de Paris.
- **Run en échec chaque jour.** Dernier run `success` : 2026-09-03. L'étape
  `Run daily pipeline` sort en 1 sur `send_notification_email`
  (`server.login(GMAIL_ADDRESS, GMAIL_APP_PWD)`, `main.py` ligne 1073). Le brief
  est écrit avant, donc la donnée arrive, mais le run est rouge et le mail de
  notification ne part plus.
- **Warning annexe** dans le même log : `RTE search 'Jira': 400
  INVALID_ARGUMENT — Search as tool is not enabled for api version v1. Use api
  version v1beta instead.`

## Signal 3 — sources perso figées

- `strava_activities` : dernière activité et dernier `synced_at` le 2026-06-30.
- `withings_measurements` : dernière mesure le 2026-04-23.

À vérifier : pipelines arrêtés ou simple absence de mesure.

## Non traité ici

Aucune correction n'a été faite : la routine observe, elle ne répare pas.
