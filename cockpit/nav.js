// cockpit/nav.js
// Les onglets, leur seule liste.
//
// Cette structure alimente :
//   - la navigation (cockpit/shell.jsx), par window.COCKPIT_DATA.nav que pose
//     cockpit/lib/data-loader.js
//   - la palette Ctrl+K, la barre d'onglets mobile et la reprise du dernier
//     onglet (logique pure en bas de ce fichier, window.cockpitNav)
// Tous la consomment via window.COCKPIT_NAV. Aucune duplication.
//
// Pour ajouter un panel :
//   1. Ajouter l'entrée { id, label, icon } dans le groupe approprié ci-dessous.
//      Un id absent d'ici est traité comme inconnu : l'app renvoie au Brief.
//      Facultatif : `short` (libellé de la barre d'onglets mobile, 11
//      caractères au plus) et `keywords` (synonymes cherchés par la palette,
//      sans accents ni majuscules nécessaires).
//   2. L'ajouter à la table PANELS de cockpit/app.jsx et, s'il lit la base, à
//      readPanel et TIER2_PANELS de cockpit/lib/data-loader.js.
//   3. Charger le composant dans index.html (<script type="text/babel" data-presets="react" data-plugins="" src="cockpit/panel-x.jsx">).
//      Ses fonctions et constantes de premier niveau partagent la portée
//      globale avec tous les autres scripts : tests/test_global_names.mjs
//      refuse un nom déjà pris.
//   4. Ajouter le spec produit dans docs/specs/tab-<slug>.md (template _template.md).
//   5. Référencer dans docs/specs/index.json + jarvis/spec.json::cockpit_tabs
//      (6 clés exigées par onglet : id, label, description, data_sources,
//      frequency, panel_file ; icon et update_details sont d'usage ;
//      validate-spec.yml bloquant ; vérif : PYTHONUTF8=1 python
//      scripts/validate_spec.py, sans cette variable le script plante en
//      cp1252 AVANT d'imprimer son échec).
//   6. Déclarer le panel dans docs/architecture/dependencies.yaml::panels[].
// ─────────────────────────────────────────────────────────────────────────
window.COCKPIT_NAV = [
  { group: "Aujourd'hui", items: [
    { id: "brief", label: "Brief du jour", short: "Brief", icon: "horizon", keywords: ["accueil", "matin", "journee", "aujourd hui"] },
    { id: "evening", label: "Miroir du soir", short: "Soir", icon: "moon", keywords: ["soir", "bilan"] },
    { id: "review", label: "Revue du jour", short: "Revue", icon: "cards", keywords: ["revue", "lecture"] },
    { id: "top", label: "Top du jour", short: "Top", icon: "star", keywords: ["incontournables", "meilleurs articles"] },
    { id: "week", label: "Ma semaine", short: "Semaine", icon: "calendar", keywords: ["hebdo", "semaine"] },
    { id: "search", label: "Recherche", short: "Recherche", icon: "search", keywords: ["chercher", "retrouver"] },
  ]},
  { group: "Veille", items: [
    { id: "updates", label: "Veille IA", short: "Veille IA", icon: "antenna", keywords: ["ia", "ai", "actus ia", "labos"] },
    { id: "claude", label: "Claude", short: "Claude", icon: "terminal", keywords: ["anthropic", "claude code", "sdk"] },
    { id: "veille-outils", label: "Veille outils", short: "Outils", icon: "toolbox", keywords: ["outils", "catalogue", "panorama"] },
    { id: "sport", label: "Sport", short: "Sport", icon: "ball", keywords: ["foot", "running"] },
    { id: "gaming_news", label: "Gaming", short: "Gaming", icon: "joystick", keywords: ["actus jeux", "jeux video"] },
    { id: "anime", label: "Anime et séries", short: "Anime", icon: "clapper", keywords: ["cine", "series", "films", "sorties"] },
    { id: "news", label: "Actualités", short: "Actus", icon: "paper", keywords: ["infos", "monde", "actus"] },
    { id: "history", label: "Historique", short: "Historique", icon: "history", keywords: ["archives", "deja lu"] },
  ]},
  { group: "Apprentissage", items: [
    { id: "radar", label: "Radar compétences", short: "Radar", icon: "radar", keywords: ["competences", "skills"] },
    { id: "wiki", label: "Wiki IA", short: "Wiki", icon: "book", keywords: ["concepts", "glossaire", "definitions"] },
    { id: "signals", label: "Signaux faibles", short: "Signaux", icon: "wave", keywords: ["tendances", "trends"] },
    { id: "atlas", label: "Atlas", short: "Atlas", icon: "map", keywords: ["carte", "parcours", "revision", "seance", "flashcards", "quiz"] },
  ]},
  { group: "Business", items: [
    { id: "ideas", label: "Carnet d'idées", short: "Idées", icon: "lightbulb", keywords: ["idee", "carnet", "capture"] },
    { id: "jobs", label: "Jobs", short: "Jobs", icon: "briefcase", keywords: ["emploi", "offres", "candidatures", "poste", "linkedin"] },
    { id: "creator", label: "Chaîne", short: "Chaîne", icon: "channel", keywords: ["creator", "once upon a nerd", "shorts", "episodes", "youtube", "tiktok", "instagram", "buffer"] },
  ]},
  { group: "Personnel", items: [
    { id: "profile", label: "Mon profil", short: "Profil", icon: "user", keywords: ["profil", "cv"] },
    { id: "perf", label: "Forme", short: "Forme", icon: "activity", keywords: ["sport perso", "strava", "withings", "course", "poids"] },
    { id: "gaming", label: "Mes jeux", short: "Mes jeux", icon: "gamepad", keywords: ["steam", "bibliotheque", "jeux", "igdb", "consoles"] },
    { id: "mediatheque", label: "Médiathèque", short: "Médiathèque", bar: "Médias", icon: "tv", keywords: ["anime", "series", "films", "manga", "a voir", "anilist", "tmdb", "japonais"] },
  ]},
  // « Coulisses » (ex-« Système ») : la machine (santé, quotas, documentation).
  // Historique en est parti : c'est une archive 60 j de la veille, pas de la
  // machinerie. Jarvis Lab y est entré : c'est du méta (catalogue des onglets,
  // specs, diagrammes), pas une fonctionnalité personnelle.
  { group: "Coulisses", items: [
    { id: "sante", label: "Santé", short: "Santé", icon: "gauge", keywords: ["pipelines", "pannes", "monitoring"] },
    { id: "stacks", label: "Stacks et limites", short: "Stacks", icon: "wallet", keywords: ["quotas", "limites", "couts", "api"] },
    { id: "jarvis-lab", label: "Jarvis Lab", short: "Lab", icon: "flask", keywords: ["specs", "documentation", "diagrammes"] },
  ]},
];

// ─────────────────────────────────────────────────────────────────────────
// LOGIQUE PURE DE LA NAVIGATION : window.cockpitNav
// ─────────────────────────────────────────────────────────────────────────
// Recherche d'onglets de la palette, classement des onglets les plus ouverts
// sur cet appareil (barre d'onglets mobile, liste par défaut de la palette),
// onglet à rouvrir en mode installé, raccourcis Ctrl+chiffre, idée tapée dans
// la palette. Aucun DOM ici : testé sous node (tests/test_nav_view.mjs et
// tests/test_mobile_view.mjs). Double export, même patron que
// lib/mobile-view.js.
//
// ATTENTION au lecteur de scripts/validate_spec.py : il relève tous les
// « { id: "x" » écrits APRÈS window.COCKPIT_NAV. N'écrire ici aucun objet
// littéral dont la première clé est id suivie d'une chaîne.
(function (root) {
  "use strict";

  const OPENS_KEY = "cockpit-open-counts";
  const LAST_PANEL_KEY = "cockpit-last-panel";
  const OPENS_WINDOW_DAYS = 30;
  // Défaut de la barre mobile et de la palette tant que l'appareil n'a pas
  // d'historique : les quatre onglets qui font l'essentiel des ouvertures.
  const DEFAULT_FAVORITES = ["brief", "creator", "jobs", "mediatheque"];

  // Texte comparable : sans accents, minuscules, ponctuation réduite à des
  // espaces. « Carnet d'idées » → « carnet d idees », « jarvis-lab » →
  // « jarvis lab ».
  function foldText(s) {
    return String(s == null ? "" : s)
      .normalize("NFD").replace(/[̀-ͯ]/g, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, " ")
      .trim();
  }

  // Liste à plat des onglets, avec leur groupe et leur rang dans la sidebar.
  function navItems(nav) {
    const out = [];
    (nav || root.COCKPIT_NAV || []).forEach((g) => {
      (g.items || []).forEach((it) => {
        out.push(Object.assign({}, it, { group: g.group, order: out.length }));
      });
    });
    return out;
  }

  function findNavItem(id, nav) {
    return navItems(nav).find((it) => it.id === id) || null;
  }

  function isKnownPanel(id, nav) {
    return !!id && navItems(nav).some((it) => it.id === id);
  }

  // Score d'un onglet pour une requête déjà repliée ; 0 = aucun rapport.
  function scoreItem(it, q) {
    const label = foldText(it.label);
    const id = foldText(it.id);
    const group = foldText(it.group);
    const words = label.split(" ");
    const kws = (it.keywords || []).concat(it.short ? [it.short] : []).map(foldText).filter(Boolean);
    let s = 0;
    if (label === q) s = Math.max(s, 100);
    if (label.startsWith(q)) s = Math.max(s, 90);
    if (id === q) s = Math.max(s, 85);
    if (kws.includes(q)) s = Math.max(s, 80);
    if (words.some((w) => w.startsWith(q))) s = Math.max(s, 70);
    if (id.startsWith(q)) s = Math.max(s, 60);
    if (kws.some((k) => k.startsWith(q))) s = Math.max(s, 55);
    if (label.includes(q)) s = Math.max(s, 50);
    if (kws.some((k) => k.includes(q))) s = Math.max(s, 40);
    if (group.startsWith(q)) s = Math.max(s, 30);
    if (s > 0) return s;
    // Plusieurs mots : chacun doit se retrouver quelque part (« veille ia »).
    const tokens = q.split(" ").filter(Boolean);
    if (tokens.length > 1) {
      const hay = " " + [label, id, group].concat(kws).join(" ") + " ";
      if (tokens.every((t) => hay.includes(" " + t))) return 20;
    }
    return 0;
  }

  // Onglets qui répondent à une requête : libellé, id, groupe, libellé court
  // et mots-clés, sans accents. À score égal, le plus ouvert sur cet appareil
  // passe devant, puis l'ordre de la sidebar.
  function searchNav(query, opts) {
    const o = opts || {};
    const q = foldText(query);
    if (!q) return [];
    const counts = o.counts || {};
    return navItems(o.nav)
      .map((item) => ({ item, score: scoreItem(item, q) }))
      .filter((r) => r.score > 0)
      .sort((a, b) => (b.score - a.score)
        || ((counts[b.item.id] || 0) - (counts[a.item.id] || 0))
        || (a.item.order - b.item.order))
      .slice(0, o.limit || 6)
      .map((r) => r.item);
  }

  // ── Compteur d'ouvertures par appareil (fenêtre glissante de 30 jours) ──
  const pad2 = (n) => String(n).padStart(2, "0");

  // Jour LOCAL au format AAAA-MM-JJ : c'est la journée de l'utilisateur qui
  // compte, pas celle de l'UTC.
  function dayKey(date) {
    const d = date instanceof Date ? date : new Date(date);
    return d.getFullYear() + "-" + pad2(d.getMonth() + 1) + "-" + pad2(d.getDate());
  }

  // Décale un jour AAAA-MM-JJ de `delta` jours (arithmétique de calendrier).
  function shiftDay(key, delta) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(key));
    if (!m) return key;
    const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]) + delta * 86400000);
    return d.getUTCFullYear() + "-" + pad2(d.getUTCMonth() + 1) + "-" + pad2(d.getUTCDate());
  }

  // Ajoute une ouverture du jour et oublie ce qui sort de la fenêtre : le
  // stockage reste borné (30 jours au plus, une poignée d'onglets par jour).
  function recordOpen(state, id, today, keepDays) {
    const days = Object.assign({}, state && typeof state.days === "object" ? state.days : {});
    if (typeof id !== "string" || !id || !/^\d{4}-\d{2}-\d{2}$/.test(String(today))) return { v: 1, days };
    const bucket = Object.assign({}, days[today]);
    bucket[id] = (Number(bucket[id]) || 0) + 1;
    days[today] = bucket;
    const cutoff = shiftDay(today, -((keepDays || OPENS_WINDOW_DAYS) - 1));
    Object.keys(days).forEach((k) => {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(k) || k < cutoff) delete days[k];
    });
    return { v: 1, days };
  }

  // Total des ouvertures par onglet sur les `windowDays` derniers jours.
  function countOpens(state, today, windowDays) {
    const counts = {};
    const days = state && typeof state.days === "object" && state.days ? state.days : {};
    const cutoff = shiftDay(today, -((windowDays || OPENS_WINDOW_DAYS) - 1));
    Object.keys(days).forEach((k) => {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(k) || k < cutoff || k > today) return;
      const bucket = days[k] || {};
      Object.keys(bucket).forEach((id) => {
        const n = Number(bucket[id]);
        if (Number.isFinite(n) && n > 0) counts[id] = (counts[id] || 0) + n;
      });
    });
    return counts;
  }

  // Les `n` onglets les plus ouverts, complétés par les défauts (puis, avec
  // `fill`, par l'ordre de la sidebar). Un id que la sidebar ne connaît plus
  // (onglet retiré) est ignoré.
  function topPanels(counts, opts) {
    const o = opts || {};
    const n = o.n || 4;
    const defaults = o.defaults || DEFAULT_FAVORITES;
    const exclude = o.exclude || [];
    const known = typeof o.known === "function" ? o.known : (id) => isKnownPanel(id, o.nav);
    const ok = (id) => typeof id === "string" && !!id && !exclude.includes(id) && known(id);
    const rankOf = (id) => { const i = defaults.indexOf(id); return i === -1 ? Infinity : i; };
    const c = counts || {};
    const ranked = Object.keys(c)
      .filter((id) => ok(id) && Number(c[id]) > 0)
      .sort((a, b) => (c[b] - c[a]) || (rankOf(a) - rankOf(b)) || (a < b ? -1 : a > b ? 1 : 0));
    const fill = o.fill ? navItems(o.nav).map((it) => it.id) : [];
    const out = [];
    ranked.concat(defaults, fill).forEach((id) => {
      if (out.length < n && ok(id) && !out.includes(id)) out.push(id);
    });
    return out;
  }

  // Ordre d'affichage de la barre : les défauts gardent leur place (le pouce
  // les retrouve au même endroit), un nouveau venu se range après, dans
  // l'ordre de la sidebar.
  function barOrder(ids, opts) {
    const o = opts || {};
    const defaults = o.defaults || DEFAULT_FAVORITES;
    const items = navItems(o.nav);
    const pos = (id) => {
      const d = defaults.indexOf(id);
      if (d !== -1) return d;
      const it = items.find((x) => x.id === id);
      return 100 + (it ? it.order : 999);
    };
    return (ids || []).slice().sort((a, b) => pos(a) - pos(b));
  }

  // ── Reprise du dernier onglet (application installée) ──
  // Rien à reprendre si l'adresse vise déjà un onglet, hors mode installé,
  // ou si l'onglet mémorisé n'existe plus.
  function panelToRestore(o) {
    const opt = o || {};
    if (!opt.standalone) return null;
    if (String(opt.hash || "").replace(/^#/, "").trim()) return null;
    const id = String(opt.stored || "");
    if (!id || id === "brief" || !isKnownPanel(id, opt.nav)) return null;
    return id;
  }

  // ── Raccourcis Ctrl+1..8 ──
  // On lit la touche physique (KeyboardEvent.code) : en AZERTY, Ctrl+1 donne
  // la touche « & », dont `key` ne vaut pas un chiffre.
  function digitFromCode(code) {
    const m = /^(?:Digit|Numpad)([1-9])$/.exec(String(code || ""));
    return m ? Number(m[1]) : null;
  }

  // ── Lien externe ──
  // http ou https seulement : un « javascript: » ou un « data: » venu d'un
  // flux RSS ne doit jamais s'ouvrir.
  function safeExternalUrl(url) {
    try {
      const u = new URL(String(url || ""));
      return (u.protocol === "http:" || u.protocol === "https:") ? u.href : null;
    } catch (e) { return null; }
  }

  // ── Idée tapée ──
  // La même règle dans la palette, le Carnet, la Revue et les Signaux :
  // « Lance un LoRA #jarvis » donne le titre « Lance un LoRA » et le libellé
  // « jarvis ». Un « # » collé à ce qui précède n'en est pas un : l'ancre d'une
  // adresse, « C# ».
  function normalizeIdeaLabel(s) {
    return String(s || "")
      .toLowerCase()
      .normalize("NFD").replace(/[̀-ͯ]/g, "")
      .replace(/^#+/, "")
      .replace(/[^a-z0-9_-]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 32);
  }
  function ideaFromText(text) {
    const labels = [];
    const title = String(text || "").replace(/(?<!\S)#([a-zA-ZÀ-ÿ0-9_-]{2,32})/g, (_m, tag) => {
      const norm = normalizeIdeaLabel(tag);
      if (norm && !labels.includes(norm)) labels.push(norm);
      return "";
    }).replace(/\s+/g, " ").trim();
    return { title, labels };
  }
  // Ligne business_ideas : la forme exacte qu'écrit la capture du Carnet.
  function ideaRow(idea, nowIso) {
    return {
      title: idea.title,
      description: "",
      status: "seed",
      sector: "other",
      labels: idea.labels || [],
      related_trends: [],
      created_at: nowIso,
      updated_at: nowIso,
    };
  }
  // Une idée née hors du Carnet : `from` la rattache à son origine (description,
  // labels, related_trends). Null tant qu'elle n'a pas de titre.
  function linkedIdea(text, from, nowIso) {
    const { title, labels } = ideaFromText(String(text || "").replace(/\s*:\s*$/, ""));
    if (!title) return null;
    const all = [...new Set([...(from.labels || []), ...labels])].filter(Boolean);
    return Object.assign(ideaRow({ title }, nowIso), from, { labels: all });
  }

  // ── Accès au stockage de l'appareil (jamais bloquant) ──
  function storage() {
    try { return root.localStorage || null; } catch (e) { return null; }
  }
  function readOpenState() {
    try {
      const raw = storage() && storage().getItem(OPENS_KEY);
      const parsed = raw ? JSON.parse(raw) : null;
      return parsed && typeof parsed === "object" ? parsed : { v: 1, days: {} };
    } catch (e) { return { v: 1, days: {} }; }
  }
  function noteOpen(id, now) {
    try {
      const next = recordOpen(readOpenState(), id, dayKey(now || new Date()));
      const s = storage();
      if (s) s.setItem(OPENS_KEY, JSON.stringify(next));
    } catch (e) { /* stockage plein ou interdit : on oublie, sans bruit */ }
  }
  function openCounts(now) {
    return countOpens(readOpenState(), dayKey(now || new Date()), OPENS_WINDOW_DAYS);
  }
  function rememberPanel(id) {
    try { const s = storage(); if (s && isKnownPanel(id)) s.setItem(LAST_PANEL_KEY, id); } catch (e) { /* idem */ }
  }
  function lastPanel() {
    try { const s = storage(); return s ? s.getItem(LAST_PANEL_KEY) : null; } catch (e) { return null; }
  }

  const api = {
    DEFAULT_FAVORITES, OPENS_WINDOW_DAYS,
    foldText, navItems, findNavItem, isKnownPanel, searchNav,
    dayKey, shiftDay, recordOpen, countOpens, topPanels, barOrder,
    panelToRestore, digitFromCode, safeExternalUrl,
    normalizeIdeaLabel, ideaFromText, ideaRow, linkedIdea,
    noteOpen, openCounts, rememberPanel, lastPanel,
  };
  root.cockpitNav = Object.assign(root.cockpitNav || {}, api);
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
