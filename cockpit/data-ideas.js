// ═══════════════════════════════════════════════════════════════
// IDEAS_DATA : le cadre du Carnet d'idées (l'incubateur)
// ─────────────────────────────────────────────
// Idées = backlog SANS deadline : je laisse mûrir, je creuse, je lance ou je parque.
//
// Ce fichier ne porte que le cadre : catégories et étapes du pipeline. Aucune
// idée de démonstration (elles finissaient affichées comme réelles sur le
// Brief et dans le Carnet) et aucune date figée : la liste, les compteurs et
// la date « mis à jour » viennent de business_ideas, posés par le loader
// (cockpit/lib/data-loader.js, cas « ideas »). Hors connexion ou en mode
// démo file://, le Carnet s'ouvre vide et le dit.
//
// Champs d'une idée (forme rendue par ideaFromRow dans le loader) :
//   id, title, category (business|side|content|jarvis|life), labels[],
//   kicker, one_liner, body, notes,
//   status : seed | incubating | maturing | ready_to_promote | parked
//   captured_at, last_touched, updated_iso,
//   impact, effort (1-5, ou null tant que rien ne les renseigne),
//   signals[] (signaux faibles liés)
// ═══════════════════════════════════════════════════════════════
window.IDEAS_DATA = {
  updated: null,
  updated_iso: null,
  stats: {
    total: 0,
    this_week: 0,
    ready_count: 0,
    avg_age_days: 0,
  },

  // Catégories du carnet
  categories: [
    { id: "business", label: "Business",     sub: "Produits, SaaS, conseil",     color: "#2f2a24" },
    { id: "side",     label: "Side project", sub: "Outils, extensions, repos",   color: "#5a4634" },
    { id: "content",  label: "Contenu",      sub: "Newsletter, talks, threads",  color: "#8a6e4a" },
    { id: "jarvis",   label: "Jarvisception",sub: "Améliorer le cockpit",        color: "#3a4a3a" },
    { id: "life",     label: "Vie perso",    sub: "Rituels, voyages, idées",     color: "#6a4a3a" },
  ],

  // Pipeline de maturité
  stages: [
    { id: "seed",              label: "Graine",          sub: "Capturée, pas encore creusée" },
    { id: "incubating",        label: "En incubation",   sub: "Je la laisse mijoter" },
    { id: "maturing",          label: "En maturation",   sub: "Je la creuse activement" },
    { id: "ready_to_promote",  label: "Prête",           sub: "À lancer ou à parquer" },
    { id: "parked",            label: "Parquée",         sub: "Pas le moment, à relire plus tard" },
  ],

  ideas: [],
};
