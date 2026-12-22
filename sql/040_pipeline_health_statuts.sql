-- ============================================================
-- Migration 040: pipeline_health accepte `degraded` et `paused`
--
-- Pourquoi : la contrainte CHECK de 023 n'admet que ok | failing | stale |
-- unknown. Deux réalités n'y trouvaient pas de mot :
--
--   degraded : le dernier run a échoué MAIS la donnée est à jour sous son
--              seuil. Le 2026-11-21, daily_digest était `failing` depuis
--              septembre (flux muet, puis mail refusé) alors que ses articles
--              et son brief étaient du jour : le Brief annonçait « 1 source
--              figée » chaque jour, sur douze onglets. Ce statut s'affiche dans
--              l'onglet Santé, pas dans le bandeau du Brief (qui ne lit que
--              failing et stale).
--   paused   : pause déclarée dans docs/architecture/pipelines.yaml. La ligne
--              était élaguée, donc Strava, en pause depuis août, avait
--              disparu de Santé. Elle reste désormais, avec sa raison.
--
-- Sans cette migration, pipelines/pipeline_health.py détecte le refus (code
-- 23514) et réécrit le relevé dans l'ancien vocabulaire : degraded redevient
-- failing, les lignes en pause sont écartées. Rien ne casse, rien ne s'affiche
-- de neuf. Appliquer cette migration suffit à tout allumer au contrôle suivant.
--
-- Écriture : service_role uniquement (inchangé). Aucune donnée réécrite.
-- ============================================================

ALTER TABLE pipeline_health DROP CONSTRAINT IF EXISTS pipeline_health_status_check;

ALTER TABLE pipeline_health ADD CONSTRAINT pipeline_health_status_check
  CHECK (status IN ('ok', 'failing', 'stale', 'unknown', 'degraded', 'paused'));

COMMENT ON COLUMN pipeline_health.status IS
  'ok | failing (run rouge, donnée périmée ou non mesurée) | degraded (run rouge, donnée à jour) | stale (run vert, donnée figée) | paused (pause déclarée) | unknown';
