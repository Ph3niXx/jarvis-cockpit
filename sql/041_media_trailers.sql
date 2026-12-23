-- ============================================================
-- Migration 041: Médiathèque, bandes-annonces
--
-- Une ligne par vidéo et par entrée. Table à part de media_releases, dont
-- UNIQUE(entry_id, event_type) n'admettrait qu'une bande-annonce par titre :
-- la deuxième serait ignorée comme un doublon.
--
-- published_at : date de mise en ligne donnée par TMDB. AniList n'en donne
--   pas : jour où le sync l'a vue arriver, NULL si elle était déjà là au
--   premier passage (aucune date inventée).
-- acknowledged : faux tant que la bande-annonce n'a pas été ouverte. Celles
--   déjà en ligne au premier passage sur une entrée naissent à vrai : elles
--   s'affichent, sans passer pour des nouveautés.
-- media_entries.trailers_checked_at : NULL = jamais cherché. C'est ce qui
--   distingue le premier passage d'une première bande-annonce qui sort.
--
-- Écrite par anime_tracker_sync et tmdb_tracker_sync (service_role) ; le front
-- ne modifie que acknowledged. Sans cette migration, les deux syncs sautent
-- les bandes-annonces (has_column) et le reste tourne comme avant.
-- ============================================================

CREATE TABLE IF NOT EXISTS media_trailers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  franchise_id uuid NOT NULL REFERENCES media_franchises(id) ON DELETE CASCADE,
  entry_id uuid NOT NULL REFERENCES media_entries(id) ON DELETE CASCADE,
  site text NOT NULL CHECK (site IN ('youtube','dailymotion','vimeo')),
  video_key text NOT NULL,
  kind text NOT NULL DEFAULT 'trailer' CHECK (kind IN ('trailer','teaser')),
  title text,
  lang text,
  published_at timestamptz,
  detected_at timestamptz NOT NULL DEFAULT now(),
  acknowledged boolean NOT NULL DEFAULT false,
  UNIQUE (entry_id, site, video_key)
);

CREATE INDEX IF NOT EXISTS media_trailers_franchise_idx ON media_trailers (franchise_id);

ALTER TABLE media_trailers ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "auth_select" ON media_trailers;
DROP POLICY IF EXISTS "auth_update" ON media_trailers;
CREATE POLICY "auth_select" ON media_trailers FOR SELECT TO authenticated USING (true);
CREATE POLICY "auth_update" ON media_trailers FOR UPDATE TO authenticated USING (true) WITH CHECK (true);

ALTER TABLE media_entries ADD COLUMN IF NOT EXISTS trailers_checked_at timestamptz;
