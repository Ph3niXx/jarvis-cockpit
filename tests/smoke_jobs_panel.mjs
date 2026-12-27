// Smoke test de Jobs, et de Mon profil qui écrit les mêmes règles : les vrais
// panneaux, maniés comme on s'en sert.
// Usage manuel, réseau au premier lancement (téléchargement de Babel), hors CI.
// Run: node tests/smoke_jobs_panel.mjs
//
// Transforme cockpit/ui.jsx (la boîte à outils) et les deux panneaux avec
// @babel/standalone (même version qu'index.html, mise en cache dans le dossier
// temporaire), les exécute contre un mini-React dont les états marchent
// vraiment, puis touche, tape et lit comme une personne, sur des données
// inventées. Attrape les exceptions de rendu, les erreurs de répartition et les
// écritures fausses avant de pousser : ce dépôt est public, pousser est une
// publication. La logique pure est dans tests/test_jobs_view.mjs ; la mise en
// page (boutons couverts, rognés ou hors de l'écran) se mesure à la fin dans
// Chrome headless s'il est installé (CHROME_PATH pour l'indiquer).
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import vm from "node:vm";
import { createRequire } from "node:module";
import { fileURLToPath, pathToFileURL } from "node:url";
import { spawnSync } from "node:child_process";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const BABEL_URL = "https://unpkg.com/@babel/standalone@7.29.0/babel.min.js";
const BABEL_CACHE = path.join(os.tmpdir(), "babel-standalone-7.29.0.min.js");
if (!fs.existsSync(BABEL_CACHE)) {
  const res = await fetch(BABEL_URL);
  if (!res.ok) throw new Error(`téléchargement de Babel : HTTP ${res.status}`);
  fs.writeFileSync(BABEL_CACHE, await res.text());
}
const Babel = createRequire(import.meta.url)(BABEL_CACHE);
const read = (file) => fs.readFileSync(path.join(ROOT, "cockpit", file), "utf8");
const PANEL_SRC = read("panel-jobs-radar.jsx");
const SHEET_SRC = read("styles-jobs-radar.css");
const SCRIPTS = [
  read("nav.js"), read("lib/data-loader.js"), read("lib/jobs-view.js"), read("lib/sante-view.js"),
  ...[read("ui.jsx"), PANEL_SRC, read("panel-profile.jsx")].map((source) => Babel.transform(source, { presets: ["react"] }).code),
].map((code) => new vm.Script(code));

// ── Mini-React ────────────────────────────────────────────────────────────
// createElement, états, mémos et effets ; un composant garde ses états tant
// qu'il reste à la même place, comme dans React. Les effets de mise en page de
// la boîte à outils (mesures, <dialog>) attendent un vrai DOM : ils sont muets
// ici, et rejoués dans Chrome plus bas.
const FRAGMENT = Symbol("fragment");
const h = (type, props, ...children) => ({ type, props: { ...props, ...(children.length && { children: children.length > 1 ? children : children[0] }) } });
let owner = null, ids = 0;
const cell = (make) => { const i = owner.at++; if (i >= owner.cells.length) owner.cells.push(make()); return owner.cells[i]; };
const same = (a, b) => !!a && !!b && a.length === b.length && a.every((x, i) => Object.is(x, b[i]));
const React = {
  createElement: h, Fragment: FRAGMENT,
  createContext: (value) => ({ value }), useContext: (context) => context.value,
  forwardRef: (fn) => (props) => fn(props, null),
  Children: { only: (x) => x }, cloneElement: (el, props) => ({ ...el, props: { ...el.props, ...props } }),
  useId: () => cell(() => ({ id: `id${++ids}` })).id,
  useRef: (value = null) => cell(() => ({ current: value })),
  useState: (init) => {
    const app = owner.app;
    const c = cell(() => ({
      value: typeof init === "function" ? init() : init,
      // Comme dans React, l'écran est à jour avant que la requête réponde.
      set(next) {
        if (c.gone) return;   // l'onglet d'avant n'a plus d'écran
        c.value = typeof next === "function" ? next(c.value) : next;
        if (!app.dirty) { app.dirty = true; queueMicrotask(app.draw); }
      },
    }));
    return [c.value, c.set];
  },
  useMemo: (fn, deps) => { const c = cell(() => ({})); if (!same(c.deps, deps)) { c.value = fn(); c.deps = deps; } return c.value; },
  useCallback: (fn) => fn,
  useEffect: (fn, deps) => { const app = owner.app, c = cell(() => ({})); if (!same(c.deps, deps)) { c.deps = deps; app.after.push(() => { if (c.leave) c.leave(); c.leave = fn(); }); } },
  useLayoutEffect: () => {},
  useSyncExternalStore: (subscribe, now) => {
    const [, redraw] = React.useState(0);
    React.useEffect(() => subscribe(() => redraw((n) => n + 1)), []);
    return now();
  },
};
function build(node, at, app) {
  if (node === null || node === undefined || typeof node === "boolean") return [];
  if (Array.isArray(node)) return node.flatMap((x, i) => build(x, `${at}/${x && x.props && x.props.key !== undefined ? x.props.key : i}`, app));
  if (typeof node !== "object") return [String(node)];
  const { type, props } = node;
  if (type === FRAGMENT) return build(props.children, `${at}/f`, app);
  // Seule une zone de texte a son élément : de quoi voir où se pose le curseur.
  if (type === "textarea" && props.ref) props.ref.current = { value: props.value, setSelectionRange(from) { this.at = from; }, select() {}, focus() { app.focus([props["aria-label"], this.at]); }, parentNode: { scrollIntoView() {} } };
  if (typeof type !== "function") return [{ type, props, children: build(props.children, `${at}/${type}`, app) }];
  const id = `${at}:${type.name}#${props.key === undefined ? "" : props.key}`;
  const self = { app, at: 0, cells: app.cells.get(id) || [] };
  app.live.set(id, self.cells);
  const before = owner;
  owner = self;
  let out;
  try { out = type(props); } finally { owner = before; }
  return build(out, id, app);
}

// ── Lire et toucher la page ───────────────────────────────────────────────
const textOf = (n) => (typeof n === "string" ? n : n.children.map(textOf).join("")).replace(/[\u00a0\u202f]/g, " ").replace(/\u2060/g, "");
const classed = (n, name) => ` ${n.props.className || ""} `.includes(` ${name} `);
function* walk(nodes) { for (const n of nodes) if (typeof n === "object") { yield n; yield* walk(n.children); } }
const settle = () => new Promise((resolve) => setImmediate(resolve));

const DAY = 86400000;
// Mardi 24 novembre 2026, 18 h 05 : dernier scan la veille, prochain demain.
const NOW = new Date(2026, 10, 24, 18, 5).getTime();
let clock = NOW;
class Clock extends Date { constructor(...args) { if (args.length) super(...args); else super(clock); } static now() { return clock; } }
const ago = (days) => new Date(NOW - days * DAY - 3600000).toISOString();
const day = (days) => new Date(NOW - days * DAY).toISOString().slice(0, 10);

// Forme produite par transformJobScan (data-loader.js) : le dernier scan réel
// et les derniers scans, du plus ancien au plus récent.
const SCAN = {
  last: { date: "2026-11-23", raw: 90, retained: 26, hot: 1, quota: 68 },
  recent: [
    { date: "2026-11-18", raw: 16, retained: 9, hot: 1, quota: 89 },
    { date: "2026-11-20", raw: 89, retained: 31, hot: 9, quota: null },
    { date: "2026-11-23", raw: 90, retained: 26, hot: 1, quota: 68 },
  ],
};

// Ouvre l'onglet. `width` : la place de la page (382, Duo fermé ; 1180, PC).
// `base` : "ok", "panne" (chaque écriture échoue) ou null (pas de base).
// `loader` : ce qui remplace le vrai chargeur (cockpit/lib/data-loader.js) ;
// `profile` : le profil lu au démarrage (`_raw` vide ou absent : non lu) ;
// `fields` : ses lignes telles que la base les rend ensuite.
// `calls` : les événements ; `sent` : les écritures ; `said` : les messages ;
// `focus` : le dernier élément qui a reçu le focus ; `files` : les fichiers rendus.
function open(offers, { panel = "PanelJobsRadar", storage = {}, jobs, width = 382, base = "ok", copies = true, loader = {}, profile = { _values: {}, _raw: [{ key: "name", value: "x" }] }, fields = () => profile._raw } = {}) {
  clock = Math.max(clock, NOW);
  const store = { ...storage }, calls = [], sent = [], said = [], opened = [], copied = [], keys = [], moves = [], files = [];
  const quiet = () => ({ click() {}, className: "", style: {}, querySelector: () => null, querySelectorAll: () => [], addEventListener() {}, removeEventListener() {}, setAttribute() {}, appendChild() {}, select() {}, remove() {} });
  const main = { ...quiet(), clientWidth: width, scrollTo: (to) => { moves.push(to.top); } };
  const ctx = {
    React, ReactDOM: { createPortal: (node) => h("div", { "data-portal": "" }, node) },
    console, URL, Blob: class extends Blob { constructor(parts, how) { super(parts, how); files.push(parts.join("")); } }, CSS: { escape: (s) => s }, isSecureContext: true, Date: Clock, setTimeout: () => 0, clearTimeout() {}, requestAnimationFrame: () => 0,
    addEventListener: (type, fn) => { if (type === "keydown") keys.push(fn); }, removeEventListener: (type, fn) => { if (keys.includes(fn)) keys.splice(keys.indexOf(fn), 1); },
    history: { state: null, pushState() {}, replaceState() {}, go() {} },
    matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }),
    localStorage: { getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); }, removeItem: (k) => { delete store[k]; } },
    document: {
      getElementById: (id) => (id === "main-content" ? main : null), createElement: quiet,
      querySelector: (css) => (/^[.#]jr/.test(css) ? { focus() { page.focus = css; }, scrollIntoView() {} } : null), querySelectorAll: () => [],
      documentElement: { classList: { toggle() {} } }, addEventListener() {}, removeEventListener() {},
      activeElement: { tagName: "BODY", matches: () => false }, body: quiet(), execCommand: () => false,
    },
    navigator: { clipboard: { writeText: async (text) => { if (!copies) throw new Error("refusé"); copied.push(text); } } },
    open: (url) => { opened.push(url); return null; },
    Icon: ({ name, size = 16 }) => h("svg", { "data-icon": name, width: size, height: size, viewBox: "0 0 24 24", "aria-hidden": "true" }),
    cockpitToast: (text, opts = {}) => { const m = { text, ...opts }; said.push(m); return () => { m.closed = true; }; },
    track: (type, payload) => { calls.push([type, payload]); },
  };
  if (base) {
    ctx.SUPABASE_URL = "https://example.invalid";
    ctx.sb = {
      // Comme cockpit/lib/supabase.js : un refus lève, sinon les lignes touchées.
      write: async (method, path, body) => {
        const r = await ctx.fetch("https://example.invalid/rest/v1/" + path, { method, body: JSON.stringify(body) });
        if (!r.ok) throw new Error(method + " " + r.status);
        // Les offres du chemin, moins celles que la condition sur l'état écarte (`moved`).
        const said = /id=(?:eq\.|in\.\()([^)&]*)/.exec(path), ids = said ? said[1].split(",") : ["x"];
        return ids.filter((id) => !(/&status=/.test(path) && (ctx.moved || []).includes(id))).map((id) => ({ id }));
      },
      query: async () => fields(),
    };
    ctx.fetch = async (url, init) => {
      sent.push({ method: init.method, path: url.split("/rest/v1/")[1].replace("&select=id", ""), body: JSON.parse(init.body) });
      return { ok: base === "ok", status: base === "ok" ? 204 : 500 };
    };
  }
  ctx.window = ctx;
  vm.createContext(ctx);
  SCRIPTS.forEach((script) => script.runInContext(ctx));
  Object.assign(ctx, {
    cockpitDataLoader: { ...ctx.cockpitDataLoader, invalidateCache() {}, loadPanel: async () => {}, fetchJobsByIds: async () => 0, T2: {}, ...loader },
    JOBS_DATA: jobs === undefined ? { offers, scan: SCAN, skillGap: [], verdicts: [] } : jobs,
    PROFILE_DATA: profile,
  });

  const app = { dirty: true, cells: new Map(), live: new Map(), after: [], draw: () => page.tree(), focus: (on) => { page.focus = on; } };
  let tree = [];
  const page = {
    ctx, store, calls, sent, said, opened, copied, moves, files, focus: null,
    tree() {
      for (let turns = 0; app.dirty; turns++) {
        if (turns > 50) throw new Error("rendu sans fin");
        app.dirty = false; app.live = new Map(); app.after = [];
        tree = build(h(ctx[panel], {}), "", app);
        app.cells = app.live;
        app.after.forEach((fn) => fn());
      }
      return tree;
    },
    all: (test, within) => [...walk(within ? within.children : page.tree())].filter(typeof test === "string" ? (n) => classed(n, test) : test),
    one: (test, within) => page.all(test, within)[0] || null,
    text: (test, within) => { const n = test ? page.one(test, within) : { children: page.tree() }; return n ? textOf(n) : ""; },
    // Un bouton, un lien ou un titre dépliable, par son nom : exact, sinon par
    // le début. Le dernier trouvé est le plus au-dessus (pied de fiche, fenêtre).
    named(name, within) {
      const list = page.all((n) => ["button", "a", "summary", "label"].includes(n.type), within);
      const label = (n) => n.props["aria-label"] || textOf(n);
      return list.filter((n) => label(n) === name).pop() || list.filter((n) => label(n).startsWith(name)).pop() || null;
    },
    // Une seconde entre deux touchers. `delay` : 120, le second d'un double
    // toucher (Safari le numérote comme le premier, seul le temps le trahit).
    async click(target, delay = 1000) {
      const n = typeof target === "string" ? page.named(target) : target;
      if (!n) throw new Error(`introuvable : ${target}`);
      if (n.props.disabled) throw new Error(`désactivé : ${textOf(n)}`);
      clock += delay;
      n.props.onClick({ detail: 1, timeStamp: clock, preventDefault() {}, stopPropagation() {} });
      await settle(); await settle();
      page.tree();
    },
    type(node, value) { node.props.onChange({ target: { value } }); page.tree(); },
    // Vrai si l'onglet a pris la touche.
    async press(key) { let taken = false; keys.forEach((fn) => fn({ key, target: { tagName: "BODY" }, preventDefault() { taken = true; } })); await settle(); page.tree(); return taken; },
    // Le réseau : chaque écriture attend `answer()`, puis réussit ou échoue.
    slow(ok) { let answer; const wait = new Promise((resolve) => { answer = resolve; }); ctx.fetch = async (url, init) => { sent.push({ path: url.split("/rest/v1/")[1], body: JSON.parse(init.body) }); await wait; return { ok, status: ok ? 204 : 503 }; }; return async () => { answer(); await settle(); await settle(); page.tree(); }; },
    // Change d'onglet : chaque effet rend ce qu'il a pris.
    leave() { [...app.cells.values()].flat().forEach((c) => { if (c.leave) c.leave(); c.leave = null; }); },
    // Et y revient : l'onglet est monté à neuf.
    back() { page.leave(); [...app.cells.values()].flat().forEach((c) => { c.gone = true; }); app.cells = new Map(); page.redraw(); },
    // L'application redessine l'onglet, par exemple après une relecture.
    redraw() { app.dirty = true; page.tree(); },
    // Les offres d'une liste, dans l'ordre affiché.
    strips: () => page.all("u-strip").map((n) => textOf(page.one("u-strip-title", n))),
    rows: () => page.all("u-row").map((n) => textOf(page.one("u-row-title", n))).filter((t) => t !== "Le radar"),
    fiche: () => page.text("jr-offer-title"),
    event: (action) => (calls.filter((c) => c[0] === "jobs_action" && c[1].action === action).pop() || [])[1],
  };
  page.tree();
  return page;
}

let seq = 0;
function offer(over) {
  seq += 1;
  return {
    id: `job-${seq}`, title: `Poste ${seq}`, company: `Boîte ${seq}`, url: `https://example.com/${seq}`,
    seen_days_ago: 1, posted_days_ago: null, role_category: "produit", company_stage: "scale",
    pitch: "", compensation: "", score_total: 8, score_seniority: 2, score_sector: 3, score_impact: 3,
    score_bonus: 0, rubric_justif: [], intel: null, status: "new",
    first_seen_date: day(1), user_notes: "", user_verdict: null,
    user_verdict_reason: "", user_verdict_at: null, closed_at: null, is_remote: null,
    applied_at: null, last_followup_at: null, followup_count: 0,
    ...over,
  };
}
const FIXTURE = () => [
  offer({ id: "d1", title: "D1 à trancher", company: "Alpha", score_total: 9, seen_days_ago: 0 }),
  offer({ id: "d2", title: "D2 à trancher", company: "Bêta", score_total: 8, seen_days_ago: 3, pitch: "Un pitch utile.",
          rubric_justif: [{ axis: "Séniorité", text: "Écart limité" }] }),
  offer({ id: "d3", title: "D3 à trancher", company: "Gamma", score_total: 7, seen_days_ago: 6 }),
  offer({ id: "l1", title: "L1 bonne mais ancienne", score_total: 8.5, seen_days_ago: 7 }),
  offer({ id: "l2", title: "L2 moyenne", score_total: 6, seen_days_ago: 1 }),
  offer({ id: "a1", title: "A1 déjà postulée", score_total: 9.5, status: "applied", applied_at: ago(3) }),
  offer({ id: "a2", title: "A2 en entretien", score_total: 8, status: "interview", applied_at: ago(20) }),
  offer({ id: "a3", title: "A3 ancienne candidature", score_total: 8, status: "applied", seen_days_ago: 143, first_seen_date: "2026-05-01" }),
  offer({ id: "x1", title: "X1 écartée", score_total: 8, status: "archived", user_verdict: "down", user_verdict_reason: "trop junior" }),
  offer({ id: "c1", title: "C1 clôturée", score_total: 9, closed_at: "2026-09-20T10:00:00Z" }),
];

let failures = 0;
function check(name, ok, detail) {
  if (ok) { console.log(`ok   ${name}`); return; }
  failures++;
  console.log(`FAIL ${name}${detail !== undefined ? "\n  " + (typeof detail === "string" ? detail : JSON.stringify(detail)) : ""}`);
}
const eq = (name, got, expected) => check(name, JSON.stringify(got) === JSON.stringify(expected), `obtenu ${JSON.stringify(got)}\n  attendu ${JSON.stringify(expected)}`);

// ── La liste, téléphone fermé ─────────────────────────────────────────────
{
  const p = open(FIXTURE());
  eq("à trancher : trois bandes, la mieux notée d'abord", p.strips(), ["D1 à trancher", "D2 à trancher", "D3 à trancher"]);
  check("en-tête : ce qui attend une décision, ce qui est ouvert", p.text("u-meta").startsWith("3 offres à trancher, 5 ouvertes"), p.text("u-meta"));
  eq("en-tête : le dernier scan réel, et le prochain", p.text("jr-scan"), "Scan d'hier, prochain demain matin");
  eq("moins bien notées : L2 seule, L1 attend dans la revue et les candidatures ont leur section", [p.rows(), /Moins bien notées\s*1/.test(p.text())], [["L2 moyenne"], true]);
  check("offre clôturée masquée", !p.text().includes("C1 clôturée"));
  eq("délai avant de sortir de la liste, sur chaque bande, en gras à trois jours ou moins",
    p.all("u-strip").map((n) => [p.text("u-strip-trail", n), classed(n, "is-soon")]), [["sort dans 7 j", false], ["sort dans 4 j", false], ["sort demain", true]]);
  check("rien ne s'ouvre tout seul", !p.one((n) => n.type === "dialog"));
  check("plus de « Postuler », de pouces, de « Snoozer » ni de « À postuler »",
    !/Postuler|Snooz|À postuler/.test(p.text()) && !p.one((n) => /^thumbs/.test(n.props["data-icon"] || "")));
  check("pas de logo tiers, jamais de NaN", !p.one((n) => n.type === "img") && !p.text().includes("NaN"));
  check("bouton Rafraîchir", !!p.named("Rafraîchir"));
  await p.click("Filtrer");
  const roles = p.all((n) => n.type === "option").map(textOf);
  check("filtre Rôle : familles en toutes lettres, « Autre » compris", ["Produit", "Programme", "Chief of staff", "Engagement et delivery", "Autre"].every((x) => roles.includes(x)) && !roles.includes("Engineering manager"), roles);
  const status = p.all((n) => n.type === "select").find((n) => n.props["aria-label"] === "Statut");
  eq("filtre Statut : ni « Candidaté » ni « À postuler »", p.all((n) => n.type === "option", status).map(textOf), ["Ouvertes", "Clôturées", "Tous les statuts"]);
}

// ── La source et la feuille ───────────────────────────────────────────────
check("source : plus d'abonnement temps réel", !PANEL_SRC.includes(".channel(") && !PANEL_SRC.includes("jobs_radar_sub"));
check("source : plus de geste snooze", !PANEL_SRC.includes("onSnooze") && !PANEL_SRC.includes('"snoozed"'));
check("feuille : ni largeur maximale en pixels, ni !important, ni couleur en dur",
  !/[;{]\s*max-(?:width|inline-size):\s*\d+px/.test(SHEET_SRC) && !SHEET_SRC.includes("!important") && !/#[0-9a-f]{3,8}\b|rgba?\(|oklch\(/i.test(SHEET_SRC));

// ── La fiche d'une offre ──────────────────────────────────────────────────
{
  const p = open(FIXTURE());
  await p.click(p.all("u-strip")[0]);
  check("toucher une offre ouvre sa fiche, avec sa place dans la liste", p.fiche() === "D1 à trancher" && p.text((n) => n.type === "dialog").startsWith("1 sur 3, à trancher"));
  const seen = [];
  for (let i = 0; i < 3; i++) {
    seen.push([p.fiche(), ["Lire l'annonce", "Préparer avec Claude", "J'ai postulé", "Pas pour moi"].every((x) => p.named(x) && !p.named(x).props.disabled)]);
    if (i < 2) await p.click("Offre suivante");
  }
  eq("chaque offre : Lire, Préparer avec Claude, J'ai postulé, Pas pour moi", seen, [["D1 à trancher", true], ["D2 à trancher", true], ["D3 à trancher", true]]);
  check("dernière offre : pas de suivante", p.named("Offre suivante").props.disabled === true);
  check("l'annonce est un lien sortant, sans référent", p.named("Lire l'annonce").props.href === p.ctx.JOBS_DATA.offers.find((o) => o.id === "d3").url && p.named("Lire l'annonce").props.rel === "noopener noreferrer", p.named("Lire l'annonce").props);
  await p.click("Lire l'annonce");
  check("lire n'est pas postuler : un événement, aucune écriture", p.event("open").value === "decide" && p.sent.length === 0, p.sent);
  await p.click("Fermer");
  check("fermer la fiche ramène à la liste", !p.one((n) => n.type === "dialog") && p.strips().length === 3);
}
{
  const bare = offer({ title: "Nue", score_seniority: 0, score_sector: 0, score_impact: 0, url: "" });
  const p = open([bare, ...FIXTURE()], { width: 1180 });
  await p.click(p.all("u-strip").find((n) => textOf(n).includes("Nue")));
  check("offre sans résumé, sans détail du score, sans salaire : la fiche le dit, sans bloc vide",
    p.text().includes("Pourquoi 8,0Le radar n'a pas gardé le détail de cette note.") && !p.one("jr-pitch") && !p.one("u-facts") && !p.one("jr-pay") && !p.text().includes("Compétences attendues"));
  check("sans lien exploitable : Lire l'annonce est désactivé", p.named("Lire l'annonce").props.disabled === true);
  await p.click(p.all("u-strip").find((n) => textOf(n).includes("D2 à trancher")));
  check("résumé et raisons du score affichés quand ils existent",
    p.text("jr-pitch") === "Un pitch utile." && ["Séniorité", "2 sur 3", "Écart limité"].every((x) => p.text("jr-why").includes(x)), p.text("jr-why"));
}

// ── Pas d'étiquette inventée, valeurs hors vocabulaire lisibles ───────────
{
  const p = open([
    offer({ title: "N1 sans étiquette", company: "Un", role_category: null, company_stage: null }),
    offer({ title: "N2 rang B", company: "Deux", role_category: "B", company_stage: "scale-up-tech", score_total: 8.2 }),
    offer({ title: "N3 rang A Program Manager", company: "Trois", role_category: "A", company_stage: "corp", score_total: 7.4 }),
  ], { width: 1180 });
  const who = {};
  for (const strip of [0, 1, 2]) { await p.click(p.all("u-strip")[strip]); who[p.fiche().slice(0, 2)] = p.text("jr-offer-who"); }
  eq("stade inconnu : rien d'inventé, pas de virgule orpheline ; les autres sont traduits, et la famille de rôle est dite quand l'intitulé ne la dit pas",
    who, { N2: "Deux, scale-up, produit", N1: "Un", N3: "Trois, grand groupe" });
  await p.click(p.one("jr-scan"));
  const roles = p.all("u-section").find((n) => textOf(n).startsWith("Offres ouvertes par rôle"));
  eq("répartition : chaque offre comptée, « Autre » compris", p.all("u-line", roles).map(textOf), ["Produit1", "Programme1", "Autre1"]);
  const calls = p.calls.length;
  await p.click(p.all("u-line", roles)[1]);
  eq("toucher un rôle montre ses offres, le radar reste ouvert à côté", [p.strips(), p.text("u-meta").startsWith("1 offre sur 3"), p.fiche(), p.moves.at(-1), p.calls.length - calls],
    [["N3 rang A Program Manager"], true, "Scan du lundi 23 novembre", 0, 0]);
  await p.click(p.all((n) => n.type === "button" && textOf(n) === "ProgrammeRetirer le filtre")[0]);
  check("le retoucher rend toute la liste", p.strips().length === 3 && JSON.parse(p.store["jr.filters.v1"]).catFilter === "all");
  const both = open([offer({ title: "Chef de produit" })], { width: 1180, storage: { "jr.filters.v1": JSON.stringify({ catFilter: "produit", scoreFilter: "hot" }) } });
  await both.click(both.one("jr-scan"));
  await both.click(both.all((n) => n.type === "button" && textOf(n) === "ProduitRetirer le filtre")[0]);
  const left = both.all("u-chip").map(textOf);
  await both.click(both.all((n) => n.type === "button" && textOf(n) === "Produit1")[0]);
  eq("retirer un rôle laisse les autres filtres ; en choisir un les remplace, pour avoir le nombre annoncé", [left, both.all("u-chip").map(textOf)], [["Score 7 et plus"], ["Produit"]]);
}

// ── Non tranchées : revue et écart en lot ─────────────────────────────────
{
  const p = open([...FIXTURE(), offer({ id: "v1", title: "V1", score_total: 9, seen_days_ago: 12 }), offer({ id: "v2", title: "V2", score_total: 7.5, seen_days_ago: 20 })]);
  const lamp = p.all("u-lamp")[0];
  check("les offres sorties de la liste sans décision : comptées, éteintes", textOf(lamp) === "Non tranchées3de 7 à 20 jours" && classed(lamp, "is-known"), textOf(lamp));
  await p.click(lamp);
  eq("la revue les montre toutes, et elles seules", [p.strips(), p.rows(), p.text().includes("Non tranchées3Sorties de la liste sans décision.")], [["V1", "L1 bonne mais ancienne", "V2"], [], true]);
  await p.click("Fermer la revue");
  eq("entrer dans la revue ou en sortir ramène en haut de la liste", [p.strips()[0], p.moves], ["D1 à trancher", [0, 0]]);
  await p.click(p.all("u-lamp")[0]);
  await p.click("Écarter en lot");
  const boxes = () => p.all((n) => n.type === "input" && n.props.type === "checkbox");
  check("écart en lot : dit que ce n'est pas un avis, tout est coché",
    p.text().includes("Archivées sans avis : le radar n'en tire rien.") && boxes().length === 3 && boxes().every((n) => n.props.checked));
  boxes()[1].props.onChange();
  p.tree();
  const { fetch } = p.ctx;
  p.ctx.fetch = async () => ({ ok: false, status: 503 });
  await p.click("Écarter 2 offres");
  eq("lot impossible à écrire : la fenêtre et les cases restent, l'erreur est dite, aucun événement",
    [boxes().map((n) => n.props.checked), p.said.at(-1).text, p.event("bulk_dismiss")], [[true, false, true], "Écriture impossible, rien n'a changé.", undefined]);
  p.ctx.fetch = fetch;
  await p.click("Écarter 2 offres");
  eq("les exceptions décochées restent, une seule écriture, sans avis", p.sent.map((r) => [r.method, r.path, r.body]), [["PATCH", "jobs?id=in.(v1,v2)&status=not.in.(applied,interview,rejected,ghosted)", { status: "archived" }]]);
  check("l'événement compte le lot", p.event("bulk_dismiss").value === "2");
  eq("la revue garde l'exception, le message propose d'annuler", [p.strips(), p.said.at(-1).text, p.said.at(-1).action.label], [["L1 bonne mais ancienne"], "2 offres écartées sans avis.", "Annuler"]);
  const undo = p.said.at(-1).action.onClick;
  undo(); undo();
  await settle(); await settle(); await settle();
  eq("annuler rend tout le lot ; touché deux fois, il n'écrit qu'une fois",
    [p.strips().length, p.sent.length, p.sent.at(-1).body, p.calls.filter((c) => c[1].action === "undo").map((c) => c[1].value)], [3, 2, { status: "new" }, ["bulk_dismiss"]]);
}

// ── Un lot sur une liste périmée : la candidature notée au téléphone reste ──
{
  const read = [], p = open([offer({ id: "w1", title: "W1", score_total: 9, seen_days_ago: 12 }), offer({ id: "w2", title: "W2", score_total: 7.5, seen_days_ago: 20 })], { loader: { fetchJobsByIds: async (ids) => { read.push(...ids); } } });
  p.ctx.moved = ["w2"];
  await p.click(p.all("u-lamp")[0]);
  await p.click("Écarter en lot");
  await p.click("Écarter 2 offres");
  eq("seules les offres écrites sont dites écartées, l'autre est relue", [p.said.at(-1).text, p.event("bulk_dismiss").value, read],
    ["1 offre écartée sans avis. Une a changé depuis, laissée telle quelle.", "1", ["w2"]]);
  p.said.at(-1).action.onClick();
  await settle(); await settle(); await settle();
  eq("annuler ne touche que l'offre écartée", [p.sent.at(-1).path, p.sent.at(-1).body], ["jobs?id=eq.w1", { status: "new" }]);
}

// ── Rien à trancher, filtres, raison d'un écart ───────────────────────────
{
  const twins = open([offer({ seen_days_ago: 12 }), offer({ seen_days_ago: 12 })]);
  check("plusieurs offres du même âge : un seul nombre de jours", textOf(twins.all("u-lamp")[0]) === "Non tranchées2il y a 12 j", textOf(twins.all("u-lamp")[0]));
  const quiet = open(FIXTURE().filter((o) => !o.id.startsWith("d")));
  check("rien à trancher : la page le dit une seule fois et annonce le prochain scan",
    quiet.text("u-meta").startsWith("Rien à trancher, 2 offres ouvertes") && quiet.text("jr-scan").endsWith("prochain demain matin") && quiet.text().split("Rien à trancher").length === 2 && quiet.rows().length === 1, quiet.text("u-meta"));
  const cos = open(FIXTURE(), { storage: { "jr.filters.v1": JSON.stringify({ catFilter: "cos" }) } });
  eq("filtre mémorisé : appliqué, compté sur « Filtrer », dit par l'en-tête et par un seul état vide, avec un seul bouton pour en sortir",
    [cos.text("u-meta").startsWith("0 offre sur 5"), textOf(cos.named("Filtrer")), cos.text().split("Aucune offre avec ce filtre").length, !!cos.named("Effacer le filtre"), !!cos.named("Tout effacer"), !!cos.named("Retirer le filtre Chief of staff")],
    [true, "Filtrer 1", 2, true, false, true]);
  check("un filtre ne touche pas aux candidatures", cos.text().includes("Tes candidatures 3"));
  await cos.click("Retirer le filtre Chief of staff");
  check("le retirer rend la liste", cos.strips().length === 3 && JSON.parse(cos.store["jr.filters.v1"]).catFilter === "all");
  const open2 = open(FIXTURE(), { storage: { "jr.filters.v1": JSON.stringify({ catFilter: "produit", scoreFilter: "hot" }) } });
  const tags = () => [open2.all("u-chip").map(textOf), !!open2.named("Tout effacer")];
  const folded = tags();
  await open2.click("Filtrer");
  eq("deux filtres : une pastille chacun, panneau replié ; ouvert, ses listes les disent déjà. « Tout effacer » suit la phrase dans les deux cas",
    [folded, tags(), open2.text("u-meta").startsWith("4 offres sur 5Tout effacer")], [[["Score 7 et plus", "Produit"], true], [[], true], true]);
  await open2.click("Tout effacer");
  eq("et les retire tous, tri compris dans ce qui reste", [open2.strips().length, tags(), JSON.parse(open2.store["jr.filters.v1"]).sort], [3, [[], false], "score"]);
  const all = open(FIXTURE(), { storage: { "jr.filters.v1": JSON.stringify({ statusFilter: "all" }) } });
  check("avec un filtre, une seule liste ; une offre écartée le dit", all.strips().length === 6 && all.text("u-strip-trail", all.all("u-strip").find((n) => textOf(n).includes("X1 écartée"))) === "écartée", all.strips());
  const shelf = open(FIXTURE());
  await shelf.click("Archive");
  check("et garde sa raison dans l'archive", shelf.all("u-row").some((n) => textOf(n).includes("X1 écartée") && textOf(n).includes("trop junior")));
  // « Candidaté », « À postuler » et « Nouvelles » n'existent plus : un appareil
  // qui les a mémorisés repart sur les offres ouvertes, sans filtre affiché.
  for (const legacy of ["applied", "to_apply", "new"]) {
    const p = open(FIXTURE(), { storage: { "jr.filters.v1": JSON.stringify({ statusFilter: legacy }) } });
    check(`filtre « ${legacy} » d'une ancienne version ramené aux offres ouvertes`, p.strips().length === 3 && !p.one("jr-active") && p.text().includes("Moins bien notées"));
  }
}

// ── Dernière visite ───────────────────────────────────────────────────────
{
  const before = ago(3);
  const p = open(FIXTURE(), { storage: { "jobs-last-visit": before } });
  check("les nouvelles depuis la dernière visite sont comptées", /^1 nouvelle depuis samedi/.test(p.text("jr-scan")) && textOf(p.all("u-strip")[0]).includes("nouvelle"), p.text("jr-scan"));
  check("la visite est datée à l'ouverture (ISO)", p.store["jobs-last-visit"] !== before && Number.isFinite(Date.parse(p.store["jobs-last-visit"])));
  // Absent quatorze jours : tout ce qui attend revient, et y reste la journée.
  const away = () => [...FIXTURE(), offer({ id: "o1", title: "O1", score_total: 7.5, seen_days_ago: 10 })];
  const back = open(away(), { storage: { "jobs-last-visit": ago(14) } }), again = open(away(), { storage: back.store });
  eq("après une absence, la liste s'élargit ; l'onglet rouvert le même jour montre la même", [back.strips(), again.strips(), again.text("jr-scan")],
    [["D1 à trancher", "L1 bonne mais ancienne", "D2 à trancher", "O1", "D3 à trancher"], back.strips(), back.text("jr-scan")]);
}

// ── Tes candidatures ──────────────────────────────────────────────────────
{
  const p = open(FIXTURE());
  const fold = () => p.all((n) => n.type === "details").find((n) => textOf(n).startsWith("Tes candidatures"));
  check("section candidatures : comptées par état", textOf(fold()) === "Tes candidatures 31 en attente, 1 entretien, 1 sans date", textOf(fold()));
  check("repliée par défaut, son contenu n'est pas construit", fold().props.open === false && !p.text().includes("A1 déjà postulée"));
  await p.click(p.named("Tes candidatures"));
  check("l'état déplié est mémorisé sur l'appareil", p.store["jr.apps.open.v1"] === "1");
  eq("dépliée : l'entretien et l'attente, puis les candidatures sans date à part",
    [p.rows().slice(1), p.text().includes("Sans date de candidature, 1"), textOf(p.all("u-row").find((n) => textOf(n).includes("A3"))).includes("repérée il y a 143 j")],
    [["A2 en entretien", "A1 déjà postulée", "A3 ancienne candidature"], true, true]);
  await p.click(p.one("u-row-main", p.all("u-row").find((n) => textOf(n).includes("A2 en entretien"))));
  check("fiche d'une candidature : l'issue active est marquée, plus de « J'ai postulé »",
    p.named("Entretien").props["aria-pressed"] === true && p.named("Refus").props["aria-pressed"] === false && !p.named("J'ai postulé"));
  await p.click("Refus", 120);
  await p.click("Je n'ai pas postulé", 120);
  eq("le second toucher d'un double toucher, sur une issue ou « Je n'ai pas postulé » : ignoré", p.sent, []);
  await p.click("Refus");
  eq("un toucher : l'issue est écrite et dite", [p.sent[0].body, p.event("status").value, p.text("jr-said")], [{ status: "rejected" }, "rejected", "Issue enregistrée, refus.Annuler"]);
  await p.click("Refus");
  check("retoucher l'issue active la retire", p.sent.at(-1).body.status === "applied" && p.event("status").value === "applied");
  await p.click("Je n'ai pas postulé");
  check("« Je n'ai pas postulé » corrige la candidature", p.event("not_applied").job_id === "a2" && p.sent.at(-1).body.applied_at === null, p.sent.at(-1));
}
{
  const p = open([
    ...FIXTURE(),
    offer({ id: "a4", title: "A4 à relancer", company: "Relance SA", status: "applied", applied_at: ago(10) }),
    offer({ id: "a5", title: "A5 silence", company: "Muet & Cie", status: "applied", applied_at: ago(40) }),
  ], { storage: { "jr.apps.open.v1": "1", "jr.filters.v1": JSON.stringify({ remoteFilter: "remote" }) } });
  const due = () => p.all("u-lamp").find((n) => textOf(n).startsWith("À relancer"));
  const alone = () => !!due() && classed(due(), "is-warn") && p.all("u-lamp").filter((n) => classed(n, "is-warn") || classed(n, "is-bad")).length === 1;
  check("un filtre gardé d'une visite à l'autre n'éteint pas une relance à faire", alone() && p.text().includes("Tes candidatures 5"));
  await p.click("Effacer le filtre");
  check("une relance à faire est la seule case allumée", alone());
  await p.click(due());
  check("la toucher mène aux candidatures", p.focus === "#jr-candidatures > summary");
  const groups = p.all("jr-group").map((n) => textOf(p.one("u-h3", n)));
  eq("groupes : à relancer, en cours, sans nouvelle ; le dernier dit depuis quand et porte son geste en lot", [groups, p.text("u-section-head", p.all("jr-group")[2])],
    [["À relancer 1", "En cours 2", "Sans nouvelle 1"], "Sans nouvelle 1Depuis plus de 30 jours.Classer sans réponse"]);
  check("au téléphone, la case mène à la liste sans ouvrir de fiche", !p.one("jr-offer"));
  const pc = open([...FIXTURE(), offer({ id: "a4", title: "A4 à relancer", company: "Relance SA", status: "applied", applied_at: ago(10) })], { width: 1180 });
  await pc.click(pc.all("u-lamp").find((n) => textOf(n).startsWith("À relancer")));
  eq("à côté de la liste, elle ouvre aussi la candidature annoncée", [pc.text("jr-offer-title"), pc.focus], ["A4 à relancer", "#jr-candidatures > summary"]);
  await p.click(p.one("u-row-main", p.all("u-row").find((n) => textOf(n).includes("A1 déjà postulée"))));
  check("trois jours après l'envoi : aucune relance proposée d'office", !p.one((n) => n.type === "textarea") && !p.text().includes("J'ai relancé"));
  await p.click("Relancer");
  check("« Relancer » ouvre le message à sa place et y mène", !!p.named("J'ai relancé") && !p.named("Relancer") && p.focus.startsWith(".jr-mail"));
  await p.click(p.named("Fermer", p.one("jr-mail")));
  check("« Fermer » le range et rend le focus au bouton", !p.named("J'ai relancé") && !!p.named("Relancer") && p.focus === ".jr-chase");
  await p.click(p.one("u-row-main", p.all("u-row").find((n) => textOf(n).includes("A4 à relancer"))));
  const mail = p.one((n) => n.type === "textarea");
  check("entre J+7 et J+21 : message prêt, recherche du recruteur, « J'ai relancé »",
    !!mail && mail.props.value.includes("Relance SA") && !!p.named("Copier le message") && p.named("Chercher le recruteur").props.href.startsWith("https://") && !!p.named("J'ai relancé"));
  p.type(mail, "Bonjour, un mot à moi.");
  await p.click("Copier le message");
  check("le message copié est celui qu'on a adapté", p.copied[0] === "Bonjour, un mot à moi." && !!p.event("followup_copy"));
  const { fetch } = p.ctx;
  p.ctx.fetch = async () => ({ ok: false, status: 503 });
  await p.click("J'ai relancé");
  check("relance impossible à écrire : le message adapté est toujours là", p.one((n) => n.type === "textarea").props.value === "Bonjour, un mot à moi." && !p.event("followup"));
  p.ctx.fetch = fetch;
  await p.click("J'ai relancé");
  check("la relance est datée et comptée", p.sent[0].body.followup_count === 1 && Number.isFinite(Date.parse(p.sent[0].body.last_followup_at)) && p.event("followup").value === "1", p.sent);
  await p.click("Fermer");
  await p.click("Classer sans réponse");
  check("au-delà de 30 jours : geste en lot, liste cochée", p.text((n) => n.type === "dialog").includes("Muet & Cie") && !!p.named("Classer 1 candidature"));
  await p.click("Classer 1 candidature");
  eq("classée sans réponse", [p.sent.at(-1).path, p.sent.at(-1).body, p.event("bulk_ghosted").value], ["jobs?id=eq.a5&status=eq.applied", { status: "ghosted" }, "1"]);
}

// ── Trancher : J'ai postulé, Pas pour moi, Annuler ────────────────────────
// Le second toucher d'un double toucher tomberait sur l'offre suivante, arrivée
// sous le même bouton : il est ignoré.
{
  const forgot = [];
  const p = open(FIXTURE(), { loader: { invalidateCache: (key) => forgot.push(key) } });
  await p.click(p.all("u-strip")[0]);
  await p.click("J'ai postulé", 120);
  eq("double toucher sur une bande : le second n'écrit rien", [p.sent, p.calls], [[], []]);
  await p.click("J'ai postulé");
  eq("le chargeur oublie les offres lues : l'onglet rouvert ne ramène pas l'offre tranchée", forgot, ["jobs_"]);
  const r = p.sent[0];
  check("un toucher : écriture sur la bonne offre",
    r.method === "PATCH" && r.path === "jobs?id=eq.d1" && r.body.status === "applied" && Number.isFinite(Date.parse(r.body.applied_at)), r);
  check("puis l'événement", p.event("status").value === "applied" && p.event("status").job_id === "d1");
  eq("l'offre suivante prend sa place, le compte baisse, « Annuler » est sous le doigt",
    [p.fiche(), p.text("u-meta").slice(0, 19), p.text("jr-said")], ["D2 à trancher", "2 offres à trancher", "Alpha : candidature enregistrée.Annuler"]);
  await p.click("J'ai postulé", 120);
  check("toucher trop vite la suivante : ignoré", p.sent.length === 1 && p.fiche() === "D2 à trancher");
  await p.click("Annuler");
  eq("Annuler : l'état d'avant est réécrit, l'offre revient, sans un mot de plus à l'écran",
    [p.sent[1].body, p.event("undo").value, p.fiche(), p.strips().length, p.text("jr-said"), p.text("u-sr")], [{ status: "new", applied_at: null }, "applied", "D1 à trancher", 3, "", "Geste annulé."]);
}
{
  const p = open(FIXTURE());
  await p.click(p.all("u-strip")[0]);
  await p.click("J'ai postulé");
  await p.click("Offre suivante");
  eq("ouvrir une autre offre garde « Annuler », et dit de quelle offre il s'agit", [p.fiche(), p.text("jr-said")], ["D3 à trancher", "Alpha : candidature enregistrée.Annuler"]);
  await p.click("Fermer");
  const last = p.said.at(-1);
  eq("fermer la fiche aussi : le message passe en bas de l'écran", [last.text, last.action.label, p.one((n) => n.type === "dialog")], ["Alpha : candidature enregistrée.", "Annuler", null]);
  last.action.onClick();
  await settle(); await settle(); await settle();
  eq("et il annule encore, sans rien rouvrir", [p.strips().length, p.sent.at(-1).body, !!p.one((n) => n.type === "dialog")], [3, { status: "new", applied_at: null }, false]);
  await p.click(p.all("u-strip")[0]);
  await p.click("J'ai postulé");
  const before = p.said.length;
  p.leave();
  eq("onglet quitté : « Annuler » passe en bas de l'écran", [p.said.length - before, p.said.at(-1).text, p.said.at(-1).action.label], [1, "Alpha : candidature enregistrée.", "Annuler"]);
}
{
  const p = open(FIXTURE()), next = async () => { await p.click(p.all("u-strip")[0]); await p.click("J'ai postulé"); };
  await next();
  await p.click("Fermer");
  const low = p.said.at(-1);
  await next();
  eq("un message resté en bas s'efface devant celui du geste suivant", [low.text, low.closed, p.text("jr-said")], ["Alpha : candidature enregistrée.", true, "Bêta : candidature enregistrée.Annuler"]);
  const answer = p.slow(false);
  await p.click("J'ai postulé");   // la dernière : la fiche se ferme
  await answer();
  const bad = p.said.at(-1);
  await p.click(p.all("u-strip")[0]);
  await p.click("Préparer avec Claude");
  eq("une erreur y reste", [bad.kind, bad.closed, p.text("jr-said")], ["error", undefined, "Dossier copié : colle-le dans Claude."]);
}
// Réseau lent : l'échec arrive quand on est déjà sur l'offre suivante.
{
  const p = open(FIXTURE());
  await p.click(p.all("u-strip")[0]);
  const answer = p.slow(false);
  await p.click("J'ai postulé");
  await p.click("Pas pour moi");
  const field = () => p.one((n) => n.type === "input" && n.props["aria-label"] === "Préciser (facultatif)");
  p.type(field(), "je suis en train d'écrire");
  await answer();
  eq("échec tardif : la fiche et la saisie ne bougent pas, le message nomme l'offre et propose de la revoir",
    [p.fiche(), field().props.value, p.text("jr-said"), p.strips().length, p.calls.length], ["D2 à trancher", "je suis en train d'écrire", "Alpha : écriture impossible, l'offre est revenue.Revoir", 3, 0]);
  await p.click("Revoir");
  check("« Revoir » y ramène", p.fiche() === "D1 à trancher");
}
{
  const p = open(FIXTURE());
  await p.click(p.all("u-strip")[0]);
  await p.click("J'ai postulé");
  const { fetch } = p.ctx, answer = p.slow(false);
  await p.click("J'ai postulé");
  p.ctx.fetch = fetch;
  await p.click("Annuler");
  await answer();
  eq("annuler pendant une écriture lente : son échec ne reprend pas l'écran", [p.fiche(), p.strips().length, p.text("jr-said")],
    ["D1 à trancher", 3, "Bêta : écriture impossible, l'offre est revenue.Revoir"]);
}
// Deux gestes en route sur la même offre : l'échec de l'un ne passe pas dans l'autre.
{
  const p = open([offer({ id: "n1", title: "N1", score_total: 9.5, user_notes: "Rappeler" }), ...FIXTURE()], { width: 1180 });
  await p.click("Modifier la note");
  p.type(p.one((n) => n.type === "textarea"), "Rappeler lundi");
  const note = p.slow(false);
  await p.click("Enregistrer");
  const close = p.slow(true);
  await p.click("Marquer clôturée");
  await note(); await close();
  await p.click("Archive");
  await p.click(p.one("u-row-main", p.all("u-row").find((n) => textOf(n).includes("N1"))));
  const kept = p.one((n) => n.type === "textarea").props.value;
  await p.click("Enregistrer");
  eq("la note non enregistrée d'une offre clôturée entre-temps reste à enregistrer", [kept, p.sent.at(-1).body, p.text("jr-note")], ["Rappeler lundi", { user_notes: "Rappeler lundi" }, "Rappeler lundi"]);
}
// Une relecture faite avant « Annuler » a pu laisser l'offre parmi les archivées
// qu'elle ne charge pas.
{
  const p = open(FIXTURE(), { loader: { fetchJobsByIds: async ([id]) => { const { JOBS_DATA } = p.ctx; if (!JOBS_DATA.offers.some((o) => o.id === id)) JOBS_DATA.offers = [...JOBS_DATA.offers, FIXTURE()[0]]; } } });
  await p.click(p.all("u-strip")[0]);
  await p.click("Pas pour moi");
  await p.click("Trop junior");
  await p.click("Fermer");
  p.ctx.JOBS_DATA = { ...p.ctx.JOBS_DATA, offers: FIXTURE().slice(1) };
  p.redraw();
  p.said.at(-1).action.onClick();
  await settle(); await settle(); await settle();
  eq("annuler après cette relecture : l'offre revient aussi à l'écran", [p.sent.at(-1).body.status, p.strips()], ["new", ["D1 à trancher", "D2 à trancher", "D3 à trancher"]]);
}
// Sur grand écran, la fiche de la première offre est ouverte d'office. Y écrire
// la choisit : elle reste, même si la liste change dessous ou si on plie.
{
  const p = open(FIXTURE(), { width: 1180 });
  await p.click("Pas pour moi");
  p.type(p.one((n) => n.type === "input" && n.props["aria-label"] === "Préciser (facultatif)"), "deux ans demandés");
  await p.click("Filtrer");
  p.type(p.one((n) => n.type === "input" && n.props["aria-label"] === "Chercher une offre"), "gamma");
  eq("une saisie garde sa fiche, même quand la liste change dessous", [p.strips(), p.fiche(), p.one((n) => n.type === "input" && n.props["aria-label"] === "Préciser (facultatif)").props.value],
    [["D3 à trancher"], "D1 à trancher", "deux ans demandés"]);
}
{
  const p = open(FIXTURE());
  await p.click(p.all("u-strip")[0]);
  await p.click("Pas pour moi");
  eq("« Pas pour moi » demande pourquoi", ["Pas crédible pour moi", "Trop junior", "Boîte ou secteur", "Lien mort ou offre fermée"].map((x) => !!p.named(x)), [true, true, true, true]);
  await p.click("Trop junior", 120);
  await p.click("Lien mort ou offre fermée", 120);
  eq("double toucher sur « Pas pour moi » : le second ne choisit pas une raison", p.sent, []);
  const field = () => p.one((n) => n.type === "input" && n.props["aria-label"] === "Préciser (facultatif)");
  await p.click("Annuler");
  eq("« Annuler » referme la question et rend le focus au bouton", [field(), p.focus], [null, ".jr-no"]);
  await p.click("Pas pour moi");
  p.type(field(), "deux ans demandés");
  const { fetch } = p.ctx;
  p.ctx.fetch = async () => ({ ok: false, status: 503 });
  await p.click("Trop junior");
  eq("écriture impossible : la question revient avec le texte tapé", [p.fiche(), field().props.value, p.text("jr-said"), p.calls.length], ["D1 à trancher", "deux ans demandés", "Écriture impossible, rien n'a changé.", 0]);
  p.ctx.fetch = fetch;
  await p.click("Trop junior");
  const down = p.calls.find((c) => c[0] === "jobs_feedback");
  check("un toucher : l'avis est écrit avec sa raison, pour le recalibrage",
    p.sent[0].body.status === "archived" && p.sent[0].body.user_verdict === "down" && p.sent[0].body.user_verdict_reason.startsWith("trop junior") && p.sent[0].body.user_verdict_reason.endsWith("deux ans demandés"), p.sent[0]);
  check("et part en télémétrie avec le score du moment", !!down && down[1].score_at_vote === 9 && down[1].job_id === "d1", down);
  check("confirmé avec les mêmes mots", p.text("jr-said").startsWith("Alpha : écartée, trop junior : deux ans demandés."), p.text("jr-said"));
  await p.click("Pas pour moi");
  await p.click("Lien mort ou offre fermée");
  check("lien mort : l'offre est clôturée, ce n'est pas un avis",
    JSON.stringify(Object.keys(p.sent[1].body)) === '["closed_at"]' && p.event("close").value === "dead_link" && p.calls.filter((c) => c[0] === "jobs_feedback").length === 1, p.sent[1]);
  await p.click("J'ai postulé");
  check("la dernière tranchée : la fiche se ferme, la page le dit", !p.one((n) => n.type === "dialog") && p.text("u-meta").startsWith("Rien à trancher") && p.said.at(-1).text === "Gamma : candidature enregistrée.");
}
for (const base of [null, "panne"]) {
  const p = open(FIXTURE(), { base });
  await p.click(p.all("u-strip")[1]);
  await p.click("J'ai postulé");
  eq(`écriture impossible (${base || "sans base"}) : rien ne change, aucun événement fantôme`,
    [p.strips().length, p.fiche(), p.text("jr-said"), p.calls.length], [3, "D2 à trancher", "Écriture impossible, rien n'a changé.", 0]);
}
{
  const p = open(FIXTURE());
  await p.click(p.all("u-strip")[0]);
  await p.click("Pas pour moi");
  p.type(p.one((n) => n.type === "input" && n.props["aria-label"] === "Préciser (facultatif)"), "un titre trompeur");
  await p.click("Écarter");
  check("une précision suffit, sans raison toute faite", p.sent[0].body.user_verdict === "down" && p.sent[0].body.user_verdict_reason.trim().endsWith(" un titre trompeur") && p.text("jr-said").startsWith("Alpha : écartée, un titre trompeur."), p.sent[0]);
}

{
  const p = open(FIXTURE());
  await p.click(p.all("u-strip")[0]);
  await p.click("J'ai postulé");
  const { fetch } = p.ctx;
  p.ctx.fetch = async () => ({ ok: false, status: 500 });
  await p.click("Annuler");
  eq("annulation impossible : dite, le geste reste, sans événement", [p.text("jr-said"), p.strips().length, p.event("undo")], ["Annulation impossible, le geste reste enregistré.Réessayer", 2, undefined]);
  p.ctx.fetch = fetch;
  await p.click("Réessayer");
  eq("réessayer reprend l'annulation où elle en était", [p.strips().length, p.fiche(), p.sent.at(-1).body, p.event("undo").value], [3, "D1 à trancher", { status: "new", applied_at: null }, "applied"]);
}
// Un lot aux états mêlés s'annule en plusieurs requêtes : l'écran ne rend que ce
// qui est vraiment revenu.
{
  const p = open([offer({ id: "m1", seen_days_ago: 12 }), offer({ id: "m2", seen_days_ago: 13, status: "to_apply" })]);
  const waiting = () => p.all("u-lamp").map(textOf);
  await p.click(p.all("u-lamp")[0]);
  await p.click("Écarter en lot");
  await p.click("Écarter 2 offres");
  const { fetch } = p.ctx;
  p.ctx.fetch = async (url, init) => (/m2/.test(url) ? { ok: false, status: 503 } : fetch(url, init));
  p.said.at(-1).action.onClick();
  await settle(); await settle(); await settle();
  eq("annulation d'un lot à moitié passée : seule l'offre revenue revient, le reste se reprend",
    [waiting(), p.said.at(-1).text, p.said.at(-1).action.label, p.event("undo")], [["Non tranchée1il y a 12 j"], "Annulation incomplète, 1 sur 2 à reprendre.", "Réessayer", undefined]);
  p.ctx.fetch = fetch;
  p.said.at(-1).action.onClick();
  await settle(); await settle(); await settle();
  eq("puis tout est revenu, chacune dans son état", [waiting(), p.sent.at(-1).path, p.sent.at(-1).body, p.event("undo").value], [["Non tranchées2de 12 à 13 jours"], "jobs?id=eq.m2", { status: "to_apply" }, "bulk_dismiss"]);
}

// ── Le même poste sous une autre annonce ──────────────────────────────────
{
  const two = () => [
    offer({ id: "t1", title: "Chef de produit data", company: "Boréal AI", score_total: 9 }),
    offer({ id: "t2", title: "Chef de produit Data (H/F)", company: "BorealLabs", status: "applied", applied_at: ago(30) }),
    offer({ id: "t3", title: "Chef de projet", company: "Azimut" }),
    offer({ id: "t4", title: "Chef de projet F/H", company: "Azimut", status: "archived", user_verdict: "down", user_verdict_reason: "trop junior", user_verdict_at: ago(5) }),
  ];
  const p = open(two());
  eq("la bande le dit à la place du délai, l'en-tête les compte comme doublons", [p.all("u-strip").map((n) => p.text("u-strip-trail", n)), p.text("u-meta").startsWith("2 doublons à écarter, 2 offres ouvertes")], [["déjà postulé", "déjà écarté"], true]);
  await p.click(p.all("u-strip")[0]);
  eq("la fiche le dit en premier, sans répéter la ligne des candidatures", [p.text("u-notice").startsWith("Tu as déjà postulé à ce poste"), !!p.one("jr-sent")], [true, false]);
  await p.click("Voir la candidature");
  check("on va la voir", p.fiche().startsWith("Chef de produit Data") && p.text("u-notice").startsWith("Candidature envoyée il y a 30 j"));
  await p.click("Revenir à l'offre");
  check("et on revient", p.fiche() === "Chef de produit data");
  await p.click("Écarter le doublon");
  eq("« Écarter le doublon » : archivée sans avis, la suivante arrive", [p.sent.at(-1).path, p.sent.at(-1).body, p.event("bulk_dismiss").value, p.fiche()], ["jobs?id=eq.t1", { status: "archived" }, "1", "Chef de projet"]);
  check("un poste écarté dit sa raison", p.text("u-notice").startsWith("Tu as déjà écarté ce poste le 19 nov.Trop junior"), p.text("u-notice"));

  // Une vraie décision passe avant : c'est elle qui s'ouvre d'office.
  const q = open([...two(), offer({ id: "t5", title: "Acheteur", company: "Azimut", score_total: 7 }), offer({ id: "t6", title: "Juriste", company: "Cap Sud", score_total: 8, seen_days_ago: 2 }), offer({ id: "t7", title: "JURISTE", company: "Cap Sud", status: "applied", seen_days_ago: 40 })], { width: 1180 });
  eq("les offres neuves d'abord, même moins bien notées ; les doublons comptés à part", [q.strips(), q.fiche(), q.text("u-meta").startsWith("1 offre à trancher, 3 doublons, 4 ouvertes")],
    [["Acheteur", "Chef de produit data", "Chef de projet", "Juriste"], "Acheteur", true]);
  const foot = () => q.all("u-btn", q.one("u-pane-foot")).map((n) => textOf(n) || n.props["aria-label"]).concat(q.all((n) => classed(n, "is-solid"), q.one("u-pane-foot")).map((n) => `plein : ${textOf(n)}`));
  const plain = foot();
  await q.press("j");
  const taken = await q.press("x");
  eq("au pied d'un doublon, « Écarter le doublon » passe devant et « Pas pour moi » disparaît, raccourci compris", [plain, foot(), taken],
    [["J'ai postulé", "Pas pour moi", "Offre suivante", "plein : J'ai postulé"], ["Écarter le doublon", "J'ai postulé", "Offre suivante", "plein : Écarter le doublon"], false]);
  await q.press("j"); await q.press("j");
  eq("sans date d'envoi, l'âge de l'autre annonce la situe", q.text("u-notice"), "Tu as déjà postulé à ce posteAnnonce repérée il y a 40 j, date d'envoi inconnueVoir la candidature");
  const phone = open([...two(), offer({ id: "t5", title: "Acheteur", company: "Azimut", score_total: 7 })]);
  const place = async (i) => { await phone.click(phone.all("u-strip")[i]); const t = phone.text("u-sheet-head"); await phone.click("Fermer"); return t; };
  eq("la fenêtre compte les décisions, pas les doublons", [await place(0), await place(1)], ["1 sur 1, à trancher", "Doublon"]);
}

// Un refus moins bien noté que les archivées chargées est lu à part : son doublon
// se reconnaît aussi, et l'autre annonce se lit quand on la demande.
{
  const far = { id: "loin", title: "Chef de projet H/F", company: "AZIMUT", role_category: "produit", user_verdict: "down", user_verdict_reason: "trop junior", user_verdict_at: ago(5) };
  const p = open([], {
    jobs: { offers: [offer({ id: "t3", title: "Chef de projet", company: "Azimut" })], scan: SCAN, skillGap: [], verdicts: [far] },
    loader: { fetchJobsByIds: async ([id]) => { if (!down) p.ctx.JOBS_DATA.offers = [...p.ctx.JOBS_DATA.offers, offer({ ...far, id, status: "archived" })]; else throw new Error("panne"); } },
  });
  let down = true;
  eq("doublon d'un refus non chargé : compté à part, comme dans le Brief", [p.text("u-meta").startsWith("1 doublon à écarter"), p.text("u-strip-trail")], [true, "déjà écarté"]);
  await p.click(p.all("u-strip")[0]);
  await p.click("Voir l'autre annonce");
  eq("l'autre annonce impossible à lire : dit, la fiche reste", [p.fiche(), p.text("jr-said")], ["Chef de projet", "Lecture impossible : réessaie dans un instant."]);
  down = false;
  await p.click("Voir l'autre annonce");
  check("lue, elle s'ouvre", p.fiche() === "Chef de projet H/F" && p.text("u-notice").startsWith("Écartée le 19 nov."), p.text("u-notice"));
  await p.click("Revenir à l'offre");
  check("et on en revient", p.fiche() === "Chef de projet");
}

// ── Note, clôture, réouverture ────────────────────────────────────────────
{
  const p = open(FIXTURE(), { width: 1180 });
  check("grand écran : la première offre à trancher est déjà ouverte à droite", p.fiche() === "D1 à trancher" && !!p.one("u-pane") && !p.one((n) => n.type === "dialog"));
  await p.click("Ajouter une note");
  p.type(p.one((n) => n.type === "textarea"), "Rappeler lundi");
  const { fetch } = p.ctx;
  p.ctx.fetch = async () => ({ ok: false, status: 503 });
  await p.click("Enregistrer");
  check("note impossible à écrire : le champ garde son texte", p.one((n) => n.type === "textarea").props.value === "Rappeler lundi" && !p.event("user_notes"));
  p.ctx.fetch = fetch;
  await p.click("Enregistrer");
  check("note écrite, sans son texte dans l'événement", p.sent[0].body.user_notes === "Rappeler lundi" && p.event("user_notes").value === "" && p.text("jr-note") === "Rappeler lundi" && p.focus === ".jr-edit");
  await p.click("Marquer clôturée");
  check("clôturer passe à la suivante", !!p.sent[1].body.closed_at && p.event("close").value === "" && p.fiche() === "D2 à trancher");
  await p.click(p.named("Archive"));
  await p.click(p.one("u-row-main", p.all("u-row").find((n) => textOf(n).includes("D1 à trancher"))));
  const foot = () => p.all("u-btn", p.one("u-pane-foot")).filter((n) => !classed(n, "is-icon") && textOf(n) !== "Annuler").map((n) => (classed(n, "is-solid") ? "plein : " : "") + textOf(n));
  eq("offre clôturée : le pied propose d'abord de la rouvrir, sans redemander un avis", foot(), ["plein : Rouvrir", "J'ai postulé"]);
  await p.click("Rouvrir");
  check("rouvrir depuis l'archive la remet à trancher", p.sent.at(-1).body.closed_at === null && !!p.event("reopen") && p.strips().length === 3);
  await p.click(p.one("u-row-main", p.all("u-row").find((n) => textOf(n).includes("X1 écartée"))));
  eq("offre écartée : même pied", foot(), ["plein : Remettre à trancher", "J'ai postulé"]);
  await p.click("Remettre à trancher");
  eq("une offre écartée aussi, son avis effacé", [p.sent.at(-1).body, p.strips().includes("X1 écartée")],
    [{ status: "new", closed_at: null, user_verdict: null, user_verdict_reason: null, user_verdict_at: null }, true]);
}
// Postuler à une offre refusée retire le refus, que le radar relirait.
{
  const p = open(FIXTURE(), { width: 1180 });
  await p.click("Archive");
  await p.click(p.one("u-row-main", p.all("u-row").find((n) => textOf(n).includes("X1 écartée"))));
  await p.click("J'ai postulé");
  await p.click("Annuler");
  eq("« J'ai postulé » sur une offre refusée : l'avis s'efface avec sa raison, « Annuler » le remet",
    p.sent.map((r) => ({ ...r.body, applied_at: !!r.body.applied_at })),
    [{ status: "applied", applied_at: true, user_verdict: null, user_verdict_reason: null, user_verdict_at: null }, { status: "archived", applied_at: false, user_verdict: "down", user_verdict_reason: "trop junior", user_verdict_at: null }]);
}
// Une saisie reprise plus tard : le texte de la base a pu changer sur un autre
// appareil. Les deux se voient, et la phrase dit ce que fera « Enregistrer ».
{
  const kept = (key, text, from) => ({ drafts: JSON.stringify({ [key]: { at: NOW, value: { text, from } } }) });
  const field = (p) => p.one((n) => n.type === "textarea").props.value, warned = (p) => p.text().includes("Ce texte a changé entre-temps : enregistrer le remplacera.");
  const noted = () => [offer({ id: "n1", title: "N1", user_notes: "Rappeler jeudi" })];
  const p = open(noted(), { width: 1180, storage: kept("jobs.note:n1", "Rappeler lundi", "Rappeler") });
  eq("note changée ailleurs : sa version, la saisie et l'avertissement", [p.text("jr-note"), field(p), warned(p)], ["Rappeler jeudi", "Rappeler lundi", true]);
  p.type(p.one((n) => n.type === "textarea"), "Rappeler lundi matin");
  check("taper encore ne fait pas taire l'avertissement", warned(p));
  await p.click("Enregistrer");
  eq("enregistrer remplace, et la saisie gardée s'efface", [p.sent[0].body.user_notes, p.text("jr-note"), JSON.parse(p.store.drafts)], ["Rappeler lundi matin", "Rappeler lundi matin", {}]);
  const drop = open(noted(), { width: 1180, storage: kept("jobs.note:n1", "Rappeler lundi", "Rappeler") });
  await drop.click("Annuler");
  eq("annuler garde la version de la base", [drop.text("jr-note"), drop.sent, JSON.parse(drop.store.drafts)], ["Rappeler jeudi", [], {}]);
  const still = open(noted(), { width: 1180, storage: kept("jobs.note:n1", "Rappeler lundi", "Rappeler jeudi") });
  eq("note restée la même en base : la saisie seule", [!!still.one("jr-note"), field(still), warned(still)], [false, "Rappeler lundi", false]);
  const rules = open(FIXTURE(), { width: 1180, storage: kept("jobs.regles", "Pas de grand groupe.", "Texte du matin"), profile: { _values: { job_pref_rules: "Texte du soir" }, _raw: [{ key: "job_pref_rules", value: "Texte du soir" }] } });
  await rules.click(rules.one("jr-scan"));
  eq("règles changées ailleurs : pareil", [rules.text("jr-note"), field(rules), warned(rules)], ["Texte du soir", "Pas de grand groupe.", true]);
}
// Le radar signe dans la même note : ce n'est pas à la personne de le lire, ni à
// l'écran de l'effacer.
{
  const mark = "[2026-11-20] Auto-archivé : annonce plus vue depuis 13 scans";
  const p = open([offer({ id: "m1", title: "M1", status: "archived", user_notes: `${mark}\nÀ recontacter` }), ...FIXTURE()], { width: 1180 });
  await p.click("Archive");
  await p.click(p.one("u-row-main", p.all("u-row").find((n) => textOf(n).includes("M1"))));
  check("offre retirée par le radar : dit comme tel, pas « écartée »", p.text("u-notice").startsWith("Retirée par le radar") && p.text("jr-note") === "À recontacter", p.text("u-notice"));
  await p.click("Modifier la note");
  p.type(p.one((n) => n.type === "textarea"), "Recontactée");
  await p.click("Enregistrer");
  eq("modifier la note garde la ligne du radar", p.sent[0].body.user_notes, `${mark}\nRecontactée`);
}

// ── Clavier ───────────────────────────────────────────────────────────────
{
  const p = open(FIXTURE(), { width: 1180 });
  await p.press("j"); const down = p.fiche();
  await p.press("k"); const up = p.fiche();
  await p.press("o");
  const taken = await p.press("x");
  eq("j, k : offre suivante, précédente ; o : l'annonce ; x : pas pour moi",
    [down, up, p.opened.length, p.event("open").job_id, taken, !!p.one("jr-whynot")], ["D2 à trancher", "D1 à trancher", 1, "d1", true, true]);
  const field = () => p.one((n) => n.type === "input" && n.props["aria-label"] === "Préciser (facultatif)");
  p.type(field(), "deux ans demandés");
  eq("x, la question déjà ouverte : la précision tapée reste", [await p.press("x"), field().props.value], [false, "deux ans demandés"]);
}

// ── Préparer avec Claude ──────────────────────────────────────────────────
for (const [copies, method] of [[true, "clipboard"], [false, "manual"]]) {
  const p = open(FIXTURE(), { copies });
  await p.click(p.all("u-strip")[0]);
  await p.click("Préparer avec Claude");
  const [, prep] = p.calls.find((c) => c[0] === "jobs_prep_copied") || [];
  check(`dossier ${copies ? "copié" : "affiché quand la copie est refusée"} : événement (zone, taille, méthode)`,
    !!prep && prep.zone === "decide" && prep.chars > 200 && prep.method === method && (copies ? p.copied[0].includes("D1 à trancher") && p.text("jr-said") === "Dossier copié : colle-le dans Claude." : p.one((n) => n.type === "textarea").props.value.includes("D1 à trancher")), prep);
}

// ── Salaires comparés, candidatures chez le même employeur ────────────────
{
  const pay = (min, max, target) => ({ salary_estimate: { min, max, target, currency: "EUR", basis: "published" }, skills_required: [{ name: "Cadrage", on_cv: true }, { name: "SQL", on_cv: false }] });
  const p = open([
    offer({ title: "P1", company: "Un", score_total: 9, intel: pay(60, 80, 70) }),
    offer({ title: "P2", company: "Deux SAS", intel: pay(70, 100, 85) }),
    offer({ title: "P3", company: "Trois", score_total: 7, intel: pay(50, 70, 60) }),
    offer({ title: "P4", company: "DEUX", status: "applied", applied_at: ago(50) }),
  ], { width: 1180 });
  eq("bandeau : estimation, fourchette, âge", p.all("u-fact").map(textOf), ["Pour toi~70 k€", "Fourchette annoncée60 à 80 k€", "Repéréehier"]);
  check("trois fourchettes au moins : une ligne par offre, la conclusion en titre", p.all("jr-rung").length === 3 && p.text("jr-pay").startsWith("2e salaire sur 3 offres comparées"), p.text("jr-pay"));
  check("les mêmes chiffres en tableau pour un lecteur d'écran", p.all((n) => n.type === "tr", p.one("jr-ladder")).length === 4);
  eq("compétences attendues : acquises, à acquérir", p.all("u-line").map(textOf), ["Cadrageacquis", "SQLà acquérir"]);
  await p.click("Filtrer");
  p.type(p.one((n) => n.type === "input" && n.props["aria-label"] === "Chercher une offre"), "trois");
  eq("un filtre n'ôte pas la comparaison : elle porte toujours sur les offres à trancher", [p.strips(), p.fiche(), p.all("jr-rung").length], [["P3"], "P3", 3]);
  await p.click("Tout effacer");
  await p.press("j");
  check("candidatures déjà envoyées au même employeur", p.text("jr-offer-head").includes("Déjà 1 candidature chez eux"), p.text("jr-offer-head"));
}

// L'annonce chiffre moins que le radar : c'est elle qu'on affiche, et l'écart se dit.
{
  const guess = (min, max, target) => ({ salary_estimate: { min, max, target, currency: "EUR", basis: "inferred" } });
  const p = open([
    offer({ title: "S1", company: "Un", score_total: 9, compensation: "62000-68000", intel: guess(60, 80, 72) }),
    offer({ title: "S2", company: "Deux", intel: guess(70, 100, 85) }), offer({ title: "S3", company: "Trois", score_total: 7, intel: guess(50, 70, 60) }),
  ], { width: 1180 });
  eq("fourchette de l'annonce : bande, bandeau et phrase disent la même chose",
    [textOf(p.all("u-strip")[0]).includes("62 à 68 k€"), p.all("u-fact").map(textOf).slice(0, 2), p.all("u-note", p.one("jr-pay")).map(textOf)],
    [true, ["Pour toi~72 k€", "Fourchette annoncée62 à 68 k€"], ["Fourchette publiée dans l'annonce, l'estimation la dépasse."]]);
  await p.press("j");
  eq("sans chiffre dans l'annonce : l'estimation, dite comme telle", p.all("u-fact").map(textOf).slice(0, 2), ["Pour toi~85 k€", "Fourchette estimée70 à 100 k€"]);
  const sent = { title: "S3", company: "Trois", status: "applied", applied_at: ago(40) };
  const q = open([offer({ title: "S1", company: "Un", intel: guess(60, 80, 72) }), offer({ title: "S2", company: "Deux", intel: guess(70, 100, 85) }), offer({ title: "S3", company: "Trois", intel: guess(50, 70, 60) }), offer(sent)], { width: 1180 });
  check("un doublon n'entre pas dans la comparaison : deux offres ne se comparent pas", q.strips().length === 3 && !q.one("jr-ladder"));
}

// ── Le radar : scans, écarts, règles, bilan ───────────────────────────────
{
  const skillGap = [{ axe: "Anglais", offres: 9, manquant: 4, pct_manquant: 44, job_ids_manquants: ["d3", "x1"] }];
  const asked = [];
  let answer = null;
  const rows = [
    { id: "f1", first_seen_date: "2026-10-02", score_total: 8, status: "applied", applied_at: "2026-10-03T10:00:00Z", role_category: "produit", title: "PM" },
    { id: "f2", first_seen_date: "2026-11-02", score_total: 9, status: "interview", applied_at: "2026-11-03T10:00:00Z", role_category: "B", title: "Head of Product" },
  ];
  const p = open(FIXTURE(), {
    jobs: { offers: FIXTURE(), scan: SCAN, skillGap, verdicts: [] },
    loader: { fetchJobsByIds: async (list) => { asked.push(...list); return 0; }, T2: { jobs_campaign: async () => { if (!answer) throw new Error("panne"); return answer; } } },
  });
  await p.click(p.one("jr-scan"));
  check("dernier scan : date et compteurs", p.text("jr-radar").startsWith("Scan du lundi 23 novembre90 offres lues, 26 retenues, 1 notée 7 et plus. Prochain scan demain matin."), p.text("jr-radar").slice(0, 160));
  check("derniers scans : une barre par scan, avec sa date", p.all("u-col").length === 3 && ["mer. 18", "lun. 23", "Vendredi 20 novembre"].every((x) => p.text("jr-radar").includes(x)));

  await p.click(p.named("Bilan de campagne"));
  check("bilan : lecture impossible, Réessayer", !!p.named("Réessayer") && !!p.event("campaign_open"));
  answer = { rows, opens: [{ ts: "2026-10-05T10:00:00Z", job: "f1" }] };
  await p.click("Réessayer");
  const camp = p.text("jr-campaign");
  check("bilan : entonnoir par mois et par famille, sans NaN",
    ["Par mois", "Par famille de rôle", "2 candidatures dont 2 datées", "1 candidature sans issue enregistrée"].every((x) => camp.includes(x)) && !camp.includes("NaN"), camp.slice(0, 300));

  await p.click(p.named("Écrire mes règles"));
  p.type(p.one((n) => n.type === "textarea"), "Pas de grand groupe.");
  await p.click("Enregistrer");
  // Changées depuis un autre appareil : « Modifier » part du texte de la base.
  const known = () => ({ _values: { job_pref_rules: "Ancien texte" }, _raw: [{ key: "job_pref_rules", value: "Ancien texte" }] });
  const modify = async (fields) => {
    const other = open(FIXTURE(), { width: 1180, fields, profile: known() });
    await other.click(other.one("jr-scan"));
    await other.click("Modifier");
    return [(other.one((n) => n.type === "textarea") || { props: {} }).props.value, other.text("jr-radar")];
  };
  eq("modifier ses règles : le texte vient de la base, pas de la page ouverte ce matin", (await modify(() => [{ key: "job_pref_rules", value: "Texte changé ailleurs" }]))[0], "Texte changé ailleurs");
  const cutOff = await modify(() => { throw new Error("panne"); }), nothing = await modify(() => []);
  eq("règles impossibles à relire, ou profil revenu vide : dit, le champ ne s'ouvre pas",
    [cutOff[0], cutOff[1].includes("Tes règles n'ont pas pu être relues"), nothing[0], nothing[1].includes("Elles n'ont pas pu être lues")], [undefined, true, undefined, true]);
  eq("tes règles : écrites dans le profil, relues par le prochain scan",
    [p.sent[0].method, p.sent[0].path, p.sent[0].body[0].key, p.sent[0].body[0].value, p.ctx.PROFILE_DATA._values.job_pref_rules, p.calls.find((c) => c[0] === "profile_field_saved")[1].key],
    ["POST", "user_profile?on_conflict=key", "job_pref_rules", "Pas de grand groupe.", "Pas de grand groupe.", "job_pref_rules"]);

  const blind = open(FIXTURE(), { width: 1180, profile: { identity: {} } });
  await blind.click(blind.one("jr-scan"));
  check("profil non lu : ni règles inventées, ni champ vide à enregistrer par-dessus les vraies",
    blind.text("jr-radar").includes("Elles n'ont pas pu être lues") && !blind.named("Écrire mes règles") && !blind.named("Modifier") && !blind.text("jr-radar").includes("Pas encore assez d'avis"), blind.text("jr-radar").slice(-300));

  const before = p.store["jr.filters.v1"];
  await p.click(p.one((n) => n.type === "button" && classed(n, "u-line")));
  eq("un écart de compétence filtre la liste, écartées comprises, et va lire ses offres", [p.strips(), asked, p.event("skill_gap_filter").value], [["X1 écartée", "D3 à trancher"], ["d3", "x1"], "Anglais"]);
  check("sans toucher aux filtres mémorisés", p.store["jr.filters.v1"] === before);
  await p.click("Retirer le filtre Il manque : Anglais");
  check("et se retire d'un geste", p.strips().length === 3 && p.rows().length === 1);
  const cut = open(FIXTURE(), { width: 1180, jobs: { offers: FIXTURE(), scan: SCAN, skillGap, verdicts: [] }, loader: { fetchJobsByIds: async () => { throw new Error("panne"); } } });
  await cut.click(cut.one("jr-scan"));
  await cut.click(cut.one((n) => n.type === "button" && classed(n, "u-line")));
  check("offres d'un écart impossibles à lire : dit, avec « Réessayer »", cut.text().includes("Offres incomplètes : la lecture a échoué") && !!cut.named("Réessayer"));
}
{
  let read = 0;
  const p = open(FIXTURE(), { width: 1180, loader: { T2: { jobs_campaign: async () => { read += 1; return { rows: [], opens: [] }; } } } }), counts = [];
  const radar = async () => { await p.click(p.one("jr-scan")); counts.push(read); };
  await radar();
  await p.click("Bilan de campagne");
  await p.click(p.all("u-strip")[0]);
  await p.click("J'ai postulé");
  await radar();
  await p.click(p.all("u-strip")[0]);
  await p.click("Annuler");
  await radar();
  eq("le bilan est relu après une candidature, puis après son annulation", counts, [0, 2, 3]);
}

// ── Relire ────────────────────────────────────────────────────────────────
{
  const p = open(FIXTURE(), { loader: { loadPanel: async (id) => { p.ctx.JOBS_DATA = { offers: [offer({ title: "Toute neuve" })], scan: SCAN, skillGap: [], verdicts: [], lu: id }; } } });
  await p.click("Rafraîchir");
  await settle();
  eq("Rafraîchir relit les offres et le dit", [p.ctx.JOBS_DATA.lu, p.strips(), p.said.at(-1).text], ["jobs", ["Toute neuve"], "Offres relues, dernier scan hier."]);
  const down = open(FIXTURE(), { loader: { loadPanel: async () => { throw new Error("panne"); } } });
  await down.click("Rafraîchir");
  eq("relecture impossible : dite, les offres restent", [down.strips().length, down.said.at(-1).text], [3, "Lecture impossible : réessaie dans un instant."]);
}

// ── Une relecture arrive, on part, on revient ─────────────────────────────
// Quand on y touche déjà, l'application redessine l'onglet sans le remonter.
{
  const p = open(FIXTURE(), { width: 1180 });
  const reread = () => { p.ctx.JOBS_DATA = { offers: [offer({ id: "n1", title: "Toute neuve", score_total: 9.5 }), ...FIXTURE()], scan: { ...SCAN, last: { ...SCAN.last, date: "2026-11-24" } }, skillGap: [], verdicts: [] }; p.redraw(); };
  const field = () => p.one((n) => n.type === "input" && n.props["aria-label"] === "Préciser (facultatif)");
  const answer = p.slow(true);
  await p.click("J'ai postulé");
  await p.click("Pas pour moi");
  p.type(field(), "deux ans demandés");
  reread();
  const now = () => [p.strips(), p.fiche(), field().props.value];
  eq("relecture finie pendant un geste : la nouvelle offre arrive avec le nouveau scan, l'offre tranchée ne revient pas, la saisie reste",
    [p.text("jr-scan").startsWith("Scan de ce matin"), ...now()], [true, ["Toute neuve", "D2 à trancher", "D3 à trancher"], "D2 à trancher", "deux ans demandés"]);
  await answer();
  eq("le geste écrit, rien ne bouge", now(), [["Toute neuve", "D2 à trancher", "D3 à trancher"], "D2 à trancher", "deux ans demandés"]);
}
{
  const p = open([offer({ id: "o1", title: "O1", seen_days_ago: 12 }), offer({ id: "o2", title: "O2", seen_days_ago: 13 }), ...FIXTURE()]);
  await p.click(p.all("u-lamp")[0]);
  await p.click("Écarter en lot");
  const answer = p.slow(true), sent = p.click("Écarter 3 offres");
  p.redraw();
  eq("lot en route : sa fenêtre garde ses offres jusqu'à la réponse", p.all((n) => n.type === "input" && n.props.type === "checkbox").length, 3);
  p.back();
  const during = p.strips().length;
  await answer(); await sent;
  eq("onglet rouvert avant la réponse : le lot écarté en sort aussi", [during, p.strips().length, p.said.at(-1).text], [3, 0, "3 offres écartées sans avis."]);
}
{
  const p = open(FIXTURE());
  await p.click(p.all("u-strip")[0]);
  const answer = p.slow(false);
  await p.click("J'ai postulé");
  p.back();
  const during = p.strips();
  await answer();
  eq("onglet rouvert pendant un geste que la base refuse : l'offre y revient", [during, p.strips(), p.said.at(-1).text],
    [["D2 à trancher", "D3 à trancher"], ["D1 à trancher", "D2 à trancher", "D3 à trancher"], "Alpha : écriture impossible, l'offre est revenue."]);
}
// La vue attend qu'on revienne : recherche, listes dépliées, offre ouverte.
{
  const p = open(FIXTURE()), search = () => p.one((n) => n.type === "input" && n.props["aria-label"] === "Chercher une offre");
  await p.click("Archive");
  await p.click("Filtrer");
  p.type(search(), "gamma");
  await p.click(p.all("u-strip")[0]);
  p.back();
  eq("au retour : la recherche, la liste et l'offre ouverte", [search().props.value, p.strips(), p.fiche()], ["gamma", ["D3 à trancher"], "D3 à trancher"]);
  await p.click("Fermer");
  await p.click("Tout effacer");
  check("l'archive est restée dépliée", p.rows().includes("X1 écartée"));
  await p.click(p.all("u-strip")[1]);
  p.leave();
  p.ctx.JOBS_DATA = { ...p.ctx.JOBS_DATA, offers: p.ctx.JOBS_DATA.offers.map((o) => (o.id === "d2" ? { ...o, status: "applied" } : o)) };
  p.back();
  eq("offre tranchée ailleurs entre-temps : comme sans choix", [p.fiche(), p.strips()], ["", ["D1 à trancher", "D3 à trancher"]]);
  await p.click(p.one("u-row-main", p.all("u-row").find((n) => textOf(n).includes("X1 écartée"))));
  p.back();
  check("une offre de l'archive, elle, se rouvre", p.fiche() === "X1 écartée");
  p.store["jobs-focus"] = "decide";
  p.back();
  eq("le Brief mène aux offres à trancher : la vue repart de zéro", [p.fiche(), p.rows().includes("X1 écartée"), p.strips().length], ["", false, 2]);
  clock += 601000;
  await p.click("Archive");
  p.leave(); clock += 601000; p.back();
  check("dix minutes plus tard aussi", !p.rows().includes("X1 écartée"));
}
{
  const p = open(FIXTURE());
  await p.click(p.all("u-strip")[0]);
  await p.click("J'ai postulé");
  p.back();
  const last = p.said.at(-1);
  last.action.onClick();
  await settle(); await settle(); await settle();
  eq("« Annuler » touché après être revenu : l'offre reparaît", [last.text, p.strips().length], ["Alpha : candidature enregistrée.", 3]);
}

// ── Mon profil ────────────────────────────────────────────────────────────
{
  const row = (key, value) => ({ key, value, updated_at: ago(120) });
  const profil = (values, { commitments = [], history = [], ...more } = {}) => open([], { panel: "PanelProfile", width: 1180, profile: { _values: values, _raw: Object.entries(values).map(([key, value]) => row(key, value)), _history: history, _commitments: commitments }, ...more });
  const area = (p, name) => p.one((n) => n.type === "textarea", p.one(name)), dialog = (p) => p.text((n) => n.type === "dialog");
  // Un champ de plus dont le nom est déjà pris : le champ fermé, déjà en
  // correction, ou une règle de tri.
  const twins = [];
  for (const [name, key, first] of [["Identité", "identity"], ["identité", "identity", "Corriger : Identité"], ["Tes règles pour les offres", "job_pref_rules"]]) {
    const p = profil({ identity: "Du matin", job_pref_rules: "Du matin" });
    if (first) { await p.click(first); p.type(area(p, "pf-editor"), "Du soir"); }
    await p.click("Ajouter un champ");
    p.type(p.one((n) => n.type === "input", p.one("pf-new")), name);
    p.type(area(p, "pf-new"), "Et ceci.");
    const told = p.text("pf-new").includes("Ton texte s'y ajoutera.");
    p.one("pf-new").props.onSubmit({ preventDefault() {} });
    await settle(); p.tree();
    twins.push([told, area(p, "pf-editor").props.value, p.focus, Object.entries(JSON.parse(p.store.drafts)).map(([k, d]) => [k, d.value.text, d.value.from])]);
    if (key === "job_pref_rules") {
      await p.click("Enregistrer");
      eq("la règle s'enregistre et reste à sa place dans le profil", [p.sent[0].path, p.sent[0].body[0].value, p.ctx.PROFILE_DATA._raw.map((r) => r.key), p.ctx.PROFILE_DATA._values.job_pref_rules, JSON.parse(p.store.drafts), dialog(p)],
        ["user_profile?on_conflict=key", "Du matin\nEt ceci.", ["identity", "job_pref_rules"], "Du matin\nEt ceci.", {}, ""]);
    }
  }
  const expected = (key, start, label = "Identité") => [true, `${start}\nEt ceci.`, [label, start.length + 9], [[`profil.${key}`, `${start}\nEt ceci.`, "Du matin"]]];
  eq("« Ouvrir ce champ » garde le texte tapé, à l'écran, le curseur au bout, et sur l'appareil, dans les trois cas", twins,
    [expected("identity", "Du matin"), expected("identity", "Du soir"), expected("job_pref_rules", "Du matin", "Tes règles pour les offres")]);

  const moved = profil({ identity: "Du soir" }, { storage: { drafts: JSON.stringify({ "profil.identity": { at: NOW, value: { text: "Ma version", from: "Du matin" } } }) } });
  const warned = () => moved.text("pf-editor").includes("Ce texte a changé entre-temps");
  const atOnce = warned();
  moved.type(area(moved, "pf-editor"), "Ma version, plus longue");
  eq("champ changé ailleurs : dit tout de suite, et encore après une frappe", [atOnce, warned()], [true, true]);

  const cut = profil({ identity: "Du matin" }, { commitments: [{ id: 7, label: "Objectif", status: "on-track" }], history: [{ id: 1, field_key: "identity", value_before: "a", value_after: "b", changed_at: ago(3) }], fields: () => { throw new Error("panne"); } });
  await cut.click("Exporter en JSON");
  const file = JSON.parse(cut.files[0]);
  eq("export, la base coupée : le message et le fichier nomment ce qui n'a pas été relu, les lignes de l'écran partent quand même",
    [cut.said.at(-1).text.replace(/\u00a0/g, " "), cut.said.at(-1).kind, file.missing, file.user_profile.length, file.commitments.length, file.history.length],
    ["Export incomplet : la base n'a pas répondu pour le profil, les engagements et l'historique. Le fichier reprend ce qui est à l'écran.", "error", ["le profil", "les engagements", "l'historique"], 1, 1, 1]);
  const whole = profil({ identity: "Du matin" });
  await whole.click("Exporter en JSON");
  eq("export complet", [whole.said.at(-1).text, "missing" in JSON.parse(whole.files[0])], ["Profil exporté", false]);

  // La vue attend qu'on revienne : champ en correction, recherche, engagement ouvert.
  const pledges = Array.from({ length: 9 }, (_, i) => ({ id: i + 1, label: `Objectif ${i + 1}`, status: "on-track", deadline: `2027-01-0${i + 1}` }));
  const p = profil({ identity: "Du matin" }, { commitments: pledges });
  await p.click("Corriger : Identité");
  p.type(p.one((n) => n.type === "input"), "objectif 3");
  await p.click(p.one("pf-pledge"));
  p.focus = null;
  p.back();
  eq("au retour : le champ en correction, sans le clavier, la recherche et l'engagement ouvert", [!!p.one("pf-editor"), p.all("pf-pledge").length, dialog(p).includes("Objectif 3"), p.focus], [true, 1, true, null]);
  p.leave();
  p.ctx.PROFILE_DATA._commitments = pledges.filter((x) => x.id !== 3);
  p.back();
  eq("engagement parti entre-temps : aucune fenêtre", dialog(p), "");
  const fresh = profil({ identity: "Du matin" });
  await fresh.click("Ajouter un engagement");
  const asked = dialog(fresh).startsWith("Nouvel engagement");
  fresh.back();
  eq("une fenêtre de saisie ne se rouvre pas", [asked, dialog(fresh)], [true, ""]);
}

// ── États dégradés ────────────────────────────────────────────────────────
{
  const none = open([], { jobs: null });
  check("aucune donnée : état vide, pas d'écran blanc", none.text().includes("Le radar n'a encore rien ramené"));
  const empty = open([], { jobs: { offers: [], scan: { last: null, recent: [] }, skillGap: [], verdicts: [] }, width: 1180 });
  check("table vide avec la forme posée par le chargeur", empty.text("jr-scan") === "Aucun scan enregistré" && empty.text("jr-radar").startsWith("Aucun scan enregistré"));
  const old = open(FIXTURE(), { jobs: { offers: FIXTURE(), scan: { date_label: "x", raw_count: 1, tendances: { volumes_7d: [0, 0, 0, 0, 0, 0, 0] } }, skillGap: [] } });
  check("scan illisible : sa date est dite inconnue, sans alerte ni NaN", old.text("jr-scan") === "Date du dernier scan inconnue" && !old.one("is-late") && !old.text().includes("NaN"));
  const zero = open(FIXTURE(), { jobs: { offers: FIXTURE(), scan: { last: { date: "2026-11-23", raw: 0, retained: 0, hot: 0, quota: null }, recent: [{ date: "2026-11-23", raw: 0, retained: 0, hot: 0, quota: null }] } } });
  await zero.click(zero.one("jr-scan"));
  check("scan à zéro : zéro affiché, jamais NaN", zero.text("jr-radar").includes("0 offre lue, 0 retenue, 0 notée 7 et plus") && !zero.text().includes("NaN"), zero.text("jr-radar").slice(0, 120));
  const late = open(FIXTURE(), { jobs: { offers: FIXTURE(), scan: { ...SCAN, last: { ...SCAN.last, date: "2026-11-18" } }, skillGap: [] } });
  check("scan manqué : dit en clair", late.text("jr-scan") === "Scan en retard, rien depuis mercredi" && !!late.one("is-late"), late.text("jr-scan"));
}

// ── Mise en page réelle (Chrome headless) ─────────────────────────────────
// Le balisage ne dit rien de l'empilement ni du rognage. On rend donc les vrais
// écrans avec la vraie CSS, chacun dans un cadre à la taille d'un appareil, puis
// on demande à document.elementFromPoint ce qui reçoit un toucher au centre de
// chaque bouton : il n'est atteignable que si ce point tombe dedans. Revue du
// 2026-09-24 : des menus passaient sous la ligne suivante, d'autres étaient
// rognés, et le geste s'écrivait sur la voisine.
const CHROME = process.env.CHROME_PATH || "C:/Program Files/Google/Chrome/Application/chrome.exe";
if (!fs.existsSync(CHROME)) {
  console.log(`SKIP mise en page : Chrome introuvable (${CHROME}), définir CHROME_PATH`);
} else {
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
  const NAMES = { className: "class", htmlFor: "for", tabIndex: "tabindex", readOnly: "readonly" };
  const markup = (n) => {
    if (typeof n === "string") return esc(n);
    const attrs = Object.entries(n.props).map(([k, v]) => {
      if (["children", "key", "ref", "autoFocus"].includes(k) || typeof v === "function" || v === null || v === undefined) return "";
      if (k === "style") return ` style="${esc(Object.entries(v).map(([name, x]) => `${name}:${x}`).join(";"))}"`;
      if (v === false && !k.startsWith("aria-")) return "";
      return ` ${NAMES[k] || k}="${v === true && !k.startsWith("aria-") ? "" : esc(v)}"`;
    }).join("");
    return ["input", "img"].includes(n.type) ? `<${n.type}${attrs}>` : `<${n.type}${attrs}>${n.type === "textarea" ? esc(n.props.value || "") : n.children.map(markup).join("")}</${n.type}>`;
  };
  // Ce que la boîte à outils fait après le rendu (Split, Sheet) : la fiche
  // rejoint son volet ou sa fenêtre. Puis la sonde.
  const PROBE = `addEventListener("load", () => {
    const body = document.querySelector("[data-portal]"), pane = document.querySelector(".u-pane > i"), head = document.querySelector(".u-sheet-head");
    if (body) { body.className = pane ? "u-pane-scroll" : "u-sheet-body"; (pane || head).after(body); }
    document.querySelectorAll("details").forEach((d) => { d.open = true; });
    document.querySelectorAll("dialog").forEach((d) => d.showModal());
    document.getAnimations().forEach((a) => a.finish());
    const top = [...document.querySelectorAll("dialog")].pop() || document, seen = [], out = [];
    top.querySelectorAll("button, a[href], summary, input, select, textarea").forEach((el) => {
      if (el.disabled || !el.checkVisibility()) return;
      const name = (el.getAttribute("aria-label") || el.textContent).trim().slice(0, 40);
      seen.push(name);
      if (el.closest(".u-pane-foot, .u-sheet-foot")) { const r = el.getBoundingClientRect(); if (r.top < 0 || r.bottom > innerHeight) out.push(name + " hors de l'écran"); }
      else el.scrollIntoView({ block: "center" });
      const r = el.getBoundingClientRect(), hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      if (!hit || !(el.contains(hit) || hit.contains(el) && hit.closest("label"))) out.push(name + " couvert par " + (hit ? hit.className || hit.tagName : "rien"));
    });
    document.querySelectorAll(".main, .u-band, .u-sheet-body, .u-pane-scroll").forEach((el) => { if (el.scrollWidth > el.clientWidth + 1) out.push("débordement de " + (el.scrollWidth - el.clientWidth) + " px"); });
    parent.document.getElementById(window.name).textContent = JSON.stringify({ seen, out });
  });`;
  const css = ["tokens.css", "ui.css", "shell.css", "styles-jobs-radar.css"].map((f) => `<link rel="stylesheet" href="${pathToFileURL(path.join(ROOT, "cockpit", f)).href}">`).join("");
  const screens = [];
  // `must` : le bouton pour lequel l'écran est là, à retrouver sous la sonde.
  const screen = (name, must, [width, height], page) => screens.push({ name, must, width, height, html: `<!doctype html><html lang="fr"><head><meta charset="utf-8">${css}</head><body><div class="app"><main class="main" id="main-content">${page.tree().map(markup).join("")}</main></div><script>${PROBE}</scr` + `ipt></body></html>` });

  const PHONE = [382, 678], OPEN = [867, 669], DESK = [1192, 900];
  const long = (o) => ({ ...o, title: `${o.title}, responsable de la plateforme et de ses intégrations partenaires`, company: "Une entreprise au nom assez long" });
  const applied = (id, status, days) => offer({ id, title: `Candidature ${id}`, status, applied_at: days === null ? null : ago(days) });
  const APPS = () => [applied("i1", "interview", 10), applied("p1", "applied", 2), applied("p2", "applied", 12), applied("r1", "rejected", 5), applied("g1", "ghosted", 6), applied("u1", "applied", null)];
  const onRow = async (p, text) => p.click(p.one("u-row-main", p.all("u-row").find((n) => textOf(n).includes(text))));

  for (const [where, size] of [["téléphone fermé", PHONE], ["Duo ouvert", OPEN], ["PC", DESK]]) {
    const width = size[0];
    const list = open([...FIXTURE().map(long), ...APPS()], { width, storage: { "jr.apps.open.v1": "1" } });
    await list.click("Filtrer");
    screen(`${where} : la liste, ses filtres et ses sections`, "Candidature u1", size, list);
    const why = open(FIXTURE().map(long), { width });
    await why.click(why.all("u-strip")[2]);
    await why.click("Pas pour moi");
    why.type(why.one((n) => n.type === "input" && n.props["aria-label"] === "Préciser (facultatif)"), "trop loin");
    screen(`${where} : « Pas pour moi » sur la dernière offre à trancher`, "Lien mort ou offre fermée", size, why);
    const gone = open(FIXTURE().map(long), { width });
    await gone.click(gone.named("Archive"));
    await onRow(gone, "X1");
    screen(`${where} : pied d'une offre écartée`, "Remettre à trancher", size, gone);
    const echo = open([...FIXTURE(), offer({ id: "e1", title: "Écho", company: "Boréal" }), offer({ id: "e2", title: "Écho", company: "Boréal", status: "applied" })].map(long), { width });
    await echo.click(echo.all("u-strip")[3]);
    screen(`${where} : pied d'un doublon`, "Écarter le doublon", size, echo);
    const app = open(APPS(), { width, storage: { "jr.apps.open.v1": "1" } });
    await onRow(app, "Candidature r1");
    screen(`${where} : issues d'une candidature refusée`, "Sans réponse", size, app);
    await onRow(app, "Candidature p2");
    screen(`${where} : relance d'une candidature`, "J'ai relancé", size, app);
    const said = open(FIXTURE().map(long), { width });
    await said.click(said.all("u-strip")[0]);
    await said.click("J'ai postulé");
    screen(`${where} : « Annuler » après un geste`, "Annuler", size, said);
    const batch = open([...FIXTURE(), ...Array.from({ length: 30 }, () => offer({ seen_days_ago: 15 }))].map(long), { width });
    await batch.click(batch.all("u-lamp")[0]);
    await batch.click("Écarter en lot");
    screen(`${where} : écart en lot, trente et une offres`, "Écarter 31 offres", size, batch);
  }

  const OUT = fs.mkdtempSync(path.join(os.tmpdir(), "jobs-layout-"));
  try {
    const file = path.join(OUT, "ecrans.html");
    fs.writeFileSync(file, `<!doctype html><meta charset="utf-8">${screens.map((s, i) => `<pre id="s${i}"></pre><iframe name="s${i}" width="${s.width}" height="${s.height}" srcdoc="${esc(s.html)}"></iframe>`).join("")}`);
    const run = spawnSync(CHROME, ["--headless=new", "--disable-gpu", "--no-first-run", "--no-default-browser-check",
      `--user-data-dir=${path.join(OUT, "profile")}`, "--window-size=1400,1000", "--virtual-time-budget=8000", "--dump-dom", pathToFileURL(file).href],
      { encoding: "utf8", timeout: 120000, maxBuffer: 64 * 1024 * 1024 });
    screens.forEach((s, i) => {
      const m = new RegExp(`<pre id="s${i}">([\\s\\S]*?)</pre>`).exec(run.stdout || "");
      const res = m && m[1] ? JSON.parse(m[1].replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&")) : null;
      check(`mise en page, ${s.name}`, !!res && res.seen.some((n) => n.includes(s.must)) && !res.out.length, res ? res.out.join(" | ") || `« ${s.must} » introuvable` : "sonde absente");
    });
  } finally { try { fs.rmSync(OUT, { recursive: true, force: true, maxRetries: 3 }); } catch {} }
}

if (failures) { console.log(`\n${failures} échec(s)`); process.exit(1); }
console.log("\nsmoke OK");
