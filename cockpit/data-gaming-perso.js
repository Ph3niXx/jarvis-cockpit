// ═══════════════════════════════════════════════════════════════
// GAMING_PERSO_DATA · Steam
// ─────────────────────────────────────────────
// Shell minimal (même modèle que PROFILE_DATA dans data-profile.js) :
// tout le contenu vient de transformGaming() (cockpit/lib/data-loader.js),
// calculé depuis les tables Steam à chaque ouverture de l'onglet.
// Ces clés ne sont que le repli avant hydratation, ou si le snapshot
// Steam est vide (utilisateur console-only).
// ═══════════════════════════════════════════════════════════════

window.GAMING_PERSO_DATA = {
  profiles: [],
  totals: {},
  in_progress: [],
  daily_sessions: [],
  genres_30d: [],
  recent_achievements: [],
  milestones: [],
  // Jour du relevé Steam affiché (le plus récent, pas forcément celui du
  // jour) ; null tant qu'aucun relevé n'est chargé.
  snapshot_date: null,
};
