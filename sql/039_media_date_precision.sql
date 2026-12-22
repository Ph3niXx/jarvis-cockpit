-- ============================================================
-- Migration 039: Médiathèque, précision des dates de sortie
--
-- NON APPLIQUÉE à l'écriture (2026-11-24) : à passer par le propriétaire.
--
-- Pourquoi : AniList annonce souvent une suite avec une date PARTIELLE
-- (« 2027 », « avril 2027 »). start_date est une colonne DATE : les deux
-- mappers (pipelines/anime_tracker_sync.py::fuzzy_date et
-- cockpit/lib/anilist.js::fuzzyDate) complètent le mois et le jour par 1, et
-- « 2027 » devient 2027-01-01. Au 2026-11-24, 11 des 14 sorties à venir
-- tombaient un 1er du mois (7 au 1er janvier 2027) et s'affichaient comme
-- des dates exactes.
--
-- Ce que la colonne change :
--   - le front affiche « 2027 » / « avr. 2027 » au lieu d'une date inventée,
--     et ne place jamais dans une colonne de jour de l'agenda une date qui
--     n'est pas précise au jour (cockpit/lib/mediatheque-view.js) ;
--   - quand AniList précise une date floue (mois ou année → jour), le sync
--     ré-émet date_announced (« Date précisée : … ») et l'événement
--     réapparaît non acquitté (media_tracker_common.diff_events / release_rows).
--
-- Sans cette migration, rien ne casse : les deux syncs sondent la colonne
-- (media_tracker_common.has_column) et ne l'écrivent que si elle existe ; le
-- front lit prudemment un 1er du mois comme un mois (un 1er janvier comme une
-- année) tant que la précision est inconnue.
--
-- Remplissage : NULL jusqu'au sync suivant, qui réécrit toutes les entrées
-- suivies (upsert complet). AniList : day/month/year selon la date brute ;
-- TMDB : toujours 'day'. Aucun script de rattrapage. Le premier passage
-- n'émet aucun événement : diff_events n'en produit que si l'ANCIENNE ligne
-- portait déjà une précision floue.
--
-- RLS : policies authenticated de sql/020, dont la colonne hérite.
-- ============================================================

ALTER TABLE media_entries
  ADD COLUMN IF NOT EXISTS start_date_precision text
  CHECK (start_date_precision IN ('day', 'month', 'year'));

COMMENT ON COLUMN media_entries.start_date_precision IS
  'Ce qui était vraiment connu de start_date : day, month ou year (date complétée au 1er). NULL = inconnu.';
