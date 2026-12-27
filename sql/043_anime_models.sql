-- ============================================================
-- Migration 043: veille des modèles de génération d'images d'anime
--
-- DÉJÀ APPLIQUÉE en base le 2026-12-04, sous le nom 039_anime_models, sans
-- fichier dans ce dossier. Recopiée ici le 2026-12-27 pour que le dépôt sache
-- recréer ces tables ; le numéro 039 était pris (039_media_date_precision).
--
-- État au 2026-12-27 : 7 sources et 11 termes réglés, aucun article. Aucun
-- pipeline ni onglet du dépôt ne les lit encore.
-- ============================================================

CREATE TABLE IF NOT EXISTS anime_model_articles (
  id             bigserial PRIMARY KEY,
  source         text NOT NULL,
  title          text NOT NULL,
  url            text NOT NULL UNIQUE,
  summary        text,
  category       text NOT NULL CHECK (category IN ('image','video','outils')),
  kind           text,
  base_model     text,
  popularity     int,
  date_published timestamptz,
  fetch_date     date NOT NULL DEFAULT current_date,
  date_fetched   timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS anime_model_articles_pub_idx
  ON anime_model_articles (date_published DESC NULLS LAST);
ALTER TABLE anime_model_articles ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS anime_model_articles_read ON anime_model_articles;
CREATE POLICY anime_model_articles_read ON anime_model_articles
  FOR SELECT TO authenticated USING (true);

CREATE TABLE IF NOT EXISTS anime_model_sources (
  id         text PRIMARY KEY,
  label      text NOT NULL,
  kind       text NOT NULL CHECK (kind IN ('rss','civitai','hf')),
  params     jsonb NOT NULL DEFAULT '{}'::jsonb,
  filter     boolean NOT NULL DEFAULT false,
  active     boolean NOT NULL DEFAULT true,
  updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE anime_model_sources ENABLE ROW LEVEL SECURITY;

CREATE TABLE IF NOT EXISTS anime_model_terms (
  term   text PRIMARY KEY,
  active boolean NOT NULL DEFAULT true
);
ALTER TABLE anime_model_terms ENABLE ROW LEVEL SECURITY;
