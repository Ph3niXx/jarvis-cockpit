# jarvis/

L'assistant local Jarvis (chat LM Studio, RAG, mémoire, observers, nightly learner, tunnel) a été retiré le 2026-11-24 : voir ADR-57 dans [docs/architecture/decisions.md](../docs/architecture/decisions.md). « Jarvis » reste le nom du cockpit.

Ce dossier ne garde que ce qui sert encore :

- `spec.json` : catalogue des onglets du cockpit, lu par la CI `validate-spec` (`scripts/validate_spec.py`) et par l'onglet Jarvis Lab.
- `migrations/` : historique du schéma de tables encore en base (`usage_events`, `daily_mirror`, `jobs`, et les tables de l'assistant, gardées orphelines).
- `seed/` : jeu d'essai de Jobs Radar (`jobs_radar_mock.sql`).
