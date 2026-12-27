-- ============================================================
-- Migration 042: Once Upon a Nerd, relevés sans répétition
--
-- Pourquoi : chaque passage relit tous les posts récents, et six relevés sur
-- dix répètent celui d'avant ET celui d'après. L'onglet les chargeait tous
-- (2,9 Mo).
--
-- compact_creator_readings() retire ces relevés du milieu d'un palier. Le
-- premier et le dernier de chaque palier restent, donc le premier et le dernier
-- de chaque post aussi. L'onglet relie les relevés par des segments
-- (creator-view.js, trace et interpAt) : la courbe ne bouge pas. Vérifié en
-- base le 2026-12-27, Buffer et compteurs publics mêlés : 8 878 lignes
-- concernées sur 14 719, aucun point de courbe déplacé.
--
-- pipelines/creator_sync.py l'appelle à la fin de chaque passage. Sans cette
-- migration, il le signale et continue.
--
-- Les lignes du premier passage sont copiées dans creator_readings_removed :
-- aucune sauvegarde n'existait ce jour-là. À supprimer après une première
-- sauvegarde vérifiée : DROP TABLE creator_readings_removed;
-- ============================================================

CREATE TABLE IF NOT EXISTS creator_readings_removed (
  source     text NOT NULL CHECK (source IN ('buffer', 'public')),
  post_id    text NOT NULL,
  read_at    timestamptz NOT NULL,
  reading    jsonb NOT NULL,
  removed_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (source, post_id, read_at)
);
ALTER TABLE creator_readings_removed ENABLE ROW LEVEL SECURITY;   -- aucune policy : service_role seul
REVOKE ALL ON creator_readings_removed FROM anon, authenticated;

CREATE OR REPLACE FUNCTION compact_creator_readings(keep_copy boolean DEFAULT false)
RETURNS integer
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  from_public integer;
  from_buffer integer;
BEGIN
  WITH same AS (
    SELECT post_id, read_at,
           to_jsonb(r) - 'read_at' = lag(to_jsonb(r) - 'read_at') OVER w
           AND to_jsonb(r) - 'read_at' = lead(to_jsonb(r) - 'read_at') OVER w AS middle
    FROM creator_public_readings r
    WINDOW w AS (PARTITION BY post_id ORDER BY read_at)
  ), gone AS (
    DELETE FROM creator_public_readings p USING same s
    WHERE s.middle AND p.post_id = s.post_id AND p.read_at = s.read_at
    RETURNING p.*
  ), copied AS (
    INSERT INTO creator_readings_removed (source, post_id, read_at, reading)
    SELECT 'public', g.post_id, g.read_at, to_jsonb(g) FROM gone g WHERE keep_copy
    ON CONFLICT DO NOTHING
  )
  SELECT count(*) INTO from_public FROM gone;

  WITH same AS (
    SELECT post_id, read_at,
           to_jsonb(r) - 'read_at' = lag(to_jsonb(r) - 'read_at') OVER w
           AND to_jsonb(r) - 'read_at' = lead(to_jsonb(r) - 'read_at') OVER w AS middle
    FROM creator_post_readings r
    WINDOW w AS (PARTITION BY post_id ORDER BY read_at)
  ), gone AS (
    DELETE FROM creator_post_readings p USING same s
    WHERE s.middle AND p.post_id = s.post_id AND p.read_at = s.read_at
    RETURNING p.*
  ), copied AS (
    INSERT INTO creator_readings_removed (source, post_id, read_at, reading)
    SELECT 'buffer', g.post_id, g.read_at, to_jsonb(g) FROM gone g WHERE keep_copy
    ON CONFLICT DO NOTHING
  )
  SELECT count(*) INTO from_buffer FROM gone;

  RETURN from_public + from_buffer;
END $$;

REVOKE ALL ON FUNCTION compact_creator_readings(boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION compact_creator_readings(boolean) TO service_role;

-- Une fois, à la main, après la migration : SELECT compact_creator_readings(true);
