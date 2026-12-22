// ═══════════════════════════════════════════════════════════════
// PROFILE_DATA — v3 · branché sur Supabase
// ─────────────────────────────────────────────
// Zones (toutes branchées sur vraies tables) :
//  1. Contexte Claude : vraies user_profile rows (avec mission exclusions)
//  2. Commitments : commitments (objectifs, CRUD)
//  3. Éditeur : drawer avec save sur user_profile + historique (user_profile_history)
// ═══════════════════════════════════════════════════════════════

// Clés user_profile barrées en mode « mission » de la zone 01 et retirées du
// payload copié par « Copier le payload Claude ». Liste héritée de
// get_user_context() de l'ancien weekly_analysis.py, retiré (ADR-58).
window.PROFILE_MISSION_EXCLUDED = ["current_role", "company_context", "current_projects"];

// Clés techniques / config que l'utilisateur n'a pas envie de voir en édition.
// jarvis_tunnel_url, lastfm_api_key et lastfm_username n'ont plus aucun lecteur
// depuis le retrait de l'assistant local et de Last.fm (ADR-57, ADR-60), mais
// leurs lignes restent en base (rien n'y est supprimé) : elles restent donc
// masquées, sinon elles réapparaîtraient comme champs de profil dans l'éditeur
// et dans le payload copié.
window.PROFILE_HIDDEN_KEYS = [
  "__audit_test_deleteme__",
  "atlas_url",
  "jarvis_tunnel_url",
  "lastfm_api_key",
  "lastfm_username",
  "tmdb_api_key",
];

// Labels FR pour les champs connus.
window.PROFILE_FIELD_LABELS = {
  identity: "Identité",
  current_role: "Rôle actuel",
  company_context: "Contexte entreprise",
  ambitions: "Ambitions",
  interests: "Intérêts",
  current_projects: "Projets en cours",
  what_excites_me: "Ce qui m'excite",
  what_frustrates_me: "Ce qui me frustre",
  sectors_of_interest: "Secteurs d'intérêt",
  learning_style: "Style d'apprentissage",
  weekly_notes: "Notes hebdo",
  target_salary_range: "Fourchette salaire cible",
};

// Labels FR pour statut commitment
window.PROFILE_COMMITMENT_STATUS_LABELS = {
  "on-track": "En cours",
  "at-risk": "À risque",
  "stale": "Bloqué",
  "done": "Terminé",
  "cancelled": "Abandonné",
};

// Shell minimal — tout le contenu vient de l'hydratation Supabase.
window.PROFILE_DATA = {
  _raw: [],           // rows user_profile
  _values: {},        // {key: value}
  _history: [],       // user_profile_history rows (append-only)
  _commitments: [],   // commitments rows (non archivés)
  _lastUpdated: null,
};
