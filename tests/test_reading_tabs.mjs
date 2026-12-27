// Revue, Top, Recherche et Miroir : ce que ces onglets affirment, et les marques
// qu'ils posent. Plus le marque-page du kit, qui ramène à la ligne lue.
// Lancer : node tests/test_reading_tabs.mjs
//
// Ce que ces tests verrouillent :
//   - Revue : « Retirer » et « Remettre » partent à la mesure, et l'article retiré
//     devient « passé », de la pile comme de la fenêtre des gardés. Rouverte, elle
//     ne s'arrête pas sur un article lu entre-temps dans le Top.
//   - Top et Miroir : une relecture ratée garde la lecture d'avant, se dit, et ne
//     fait pas dire que rien n'est arrivé, même pendant un nouvel essai.
//   - Recherche : une idée notée tard le soir porte le bon jour.
//   - Marque-page : la liste a changé, la ligne lue revient à la même hauteur ; plié
//     entre-temps, le téléphone la retrouve dans l'Historique et la Recherche.
//
// Ces parties ne contiennent pas de balise : leur texte s'exécute tel quel. On est
// toujours le mardi 22 décembre 2026, à 17 h 35. Titres inventés.
import fs from "node:fs";
import { createRequire } from "node:module";
import { fmtAt } from "./kit.mjs";

process.env.TZ = "Europe/Paris";   // 23 h 30 à Greenwich, c'est déjà demain ici
const NOW = new Date(2026, 11, 22, 17, 35).getTime();
globalThis.Date = class extends Date {
  constructor(...args) { super(...(args.length ? args : [NOW])); }
  static now() { return NOW; }
};
globalThis.window = globalThis;
const lib = createRequire(import.meta.url);
for (const name of ["article-view", "data-loader"]) lib(`../cockpit/lib/${name}.js`);

let failed = 0;
function check(name, got, want) {
  const a = JSON.stringify(got), b = JSON.stringify(want);
  console.log((a === b ? "ok   " : "FAIL ") + name);
  if (a !== b) { failed++; console.log(`  attendu : ${b}\n  obtenu  : ${a}`); }
}

// ── Lire un morceau d'onglet, et jouer ses crochets sans React ──
const source = (name) => fs.readFileSync(new URL(`../cockpit/${name}.jsx`, import.meta.url), "utf8");
function cut(name, from, to) {
  const text = source(name), a = text.indexOf(from), b = text.indexOf(to, a + from.length);
  if (a < 0 || b < 0) throw new Error(`repère introuvable dans ${name}.jsx : ${a < 0 ? from : to}`);
  return text.slice(a, b);
}
let cells = [], at = 0, after = [];
const React = {
  useState(start) { const i = at++; if (!(i in cells)) cells[i] = typeof start === "function" ? start() : start; return [cells[i], (v) => { cells[i] = typeof v === "function" ? v(cells[i]) : v; }]; },
  useEffect(fn, deps) { const i = at++, was = cells[i]; if (!was || deps.some((d, k) => d !== was[k])) { cells[i] = deps; after.push(fn); } },
  useMemo: (fn) => fn(),
};
// Un rendu, ses effets, puis ce que l'onglet montre une fois la base entendue.
async function draw(hook) {
  at = 0; after = []; hook(); after.forEach((fn) => fn());
  await new Promise(setImmediate);
  at = 0; return hook();
}
const open = (hook) => { cells = []; return draw(hook); };   // quitté, puis rouvert
let rows = [], base = "répond";
window.sb = { query: async () => { if (base === "panne") throw new Error("panne"); return base === "traîne" ? new Promise(() => {}) : rows; } };

// ── Revue ──
{
  const sent = [], marks = {};
  const mark = (id, entry) => { marks[id] = entry; };
  const R = new Function("track", "CORPORA", cut("panel-review", "  const resume =", "  // ── Les décisions") + cut("panel-review", "  function decisionOf(entry)", "  // Les articles gardés, du plus récent") + "return { resume, decisionOf, entryFor, settle, release };")(
    (name, { action, id }) => sent.push(`${name} ${action} ${id}`), ["VEILLE_DATA", "CLAUDE_DATA"]);
  const article = { id: "a", title: "Un titre", section: "agents" }, says = () => R.decisionOf(marks.a).label;
  R.settle(mark, "a", R.entryFor(article, null, "save"), "save");
  const kept = marks.a, told = [says()];
  R.release(mark, "a", kept); told.push(says());
  R.settle(mark, "a", kept, "save"); told.push(says());
  check("Revue : gardé, retiré puis remis, l'article dit où il en est", told, ["gardé", "passé", "gardé"]);
  check("Revue : chaque geste part à la mesure, le dernier donne la décision", sent, ["review_action save a", "review_action skip a", "review_action save a"]);
  sent.length = 0; marks.a = R.entryFor(article, kept, "idea");
  R.release(mark, "a", marks.a);
  check("Revue : une idée qu'on ne garde plus reste une idée", [says(), marks.a.kept, sent], ["idée notée", undefined, ["review_action idea a"]]);
  sent.length = 0; marks.a = kept;
  const removeGone = new Function("untitled", "read", "mark", "release", "settle", "toast", cut("panel-review", "    const dropGone =", "    useEffect(() => {") + "dropGone();");
  let cancel = null;
  removeGone(["a"], { ...marks }, mark, R.release, R.settle, (_, { action }) => { cancel = action.onClick; }); told.length = 0; told.push(says()); cancel(); told.push(says());
  check("Revue : retirer d'un coup les articles disparus, puis annuler, se mesure aussi", [told, sent], [["passé", "gardé"], ["review_action skip a", "review_action save a"]]);
  const pile = ["a", "b", "c"].map((id) => ({ id })), seen = (...ids) => Object.fromEntries(ids.map((id) => [id, {}]));
  check("Revue : rouverte, elle reprend à l'article quitté, sauf s'il restait à voir et a été lu ailleurs", [R.resume(pile, {}, { id: "b" }), R.resume(pile, seen("b"), { id: "b", seen: true }), R.resume(pile, seen("a"), { id: "a" })], ["b", "b", "b"]);
  check("Revue : sans article quitté, le premier à voir ; tout vu, la fin", [R.resume(pile, seen("a"), {}), R.resume(pile, seen("a"), { id: "d" }), R.resume(pile, seen("a", "b", "c"), {})], ["b", "b", null]);
}

// ── Miroir ──
{
  const M = new Function("fmt", "React", `const { useState, useEffect } = React;${cut("panel-evening", "  const ROWS = 30;", "  // Le miroir « de ce soir »")}${cut("panel-evening", "  // Les soirs d'après le dernier vrai texte", "  function DayTile(")}${cut("panel-evening", "  let kept = null;", "  function PanelEvening(")}return { since, useMirrors };`)(fmtAt(), React);
  const evening = (day, summary_html = "<p>Un soir.</p>") => ({ mirror_date: "2026-12-" + day, summary_html }), silent = (day) => evening(day, "<p>Journée silencieuse.</p>");
  const says = (list, first, unread) => { const { late, text } = M.since(list, first, unread); return [late, text]; };
  check("Miroir : relu, il dit que celui de ce soir manque, ou que la routine s'est tue", [says([evening(21)], 0, false), says([evening(18)], 0, false)], [[false, "Celui de ce soir n'est pas encore écrit"], [true, "Rien d'écrit depuis"]]);
  check("Miroir : relecture ratée, il n'affirme rien de ce qu'il n'a pas pu lire", [says([evening(21)], 0, true), says([evening(18)], 0, true)], [[false, null], [false, null]]);
  check("Miroir : après une journée silencieuse, il dit encore que celui de ce soir manque", says([silent(21), evening(20)], 1, false), [false, "Depuis, une journée silencieuse. Celui de ce soir n'est pas encore écrit"]);
  check("Miroir : les journées silencieuses déjà lues se disent toujours", says([silent(21), silent(20), evening(19)], 2, true), [false, "Depuis, 2 journées silencieuses"]);

  rows = [evening(21), evening(20)];
  const seen = ({ rows, failed, unread }) => [rows && rows.length, failed, unread], story = [];
  story.push(await open(M.useMirrors));
  for (base of ["panne", "traîne", "répond"]) {
    story.push(await (base === "panne" ? open : draw)(M.useMirrors));
    story[story.length - 1].retry();
  }
  check("Miroir : rouvert en panne, la lecture gardée reste et la panne se dit ; « Réessayer » n'affirme rien avant la réponse", story.map(seen), [[2, false, false], [2, true, true], [2, false, true], [2, false, false]]);
}

// ── Top ──
{
  const T = new Function("fmt", "React", `const { useState, useEffect, useMemo } = React;${cut("panel-top", "  const LATEST = 12;", "  // Le texte copié porte sa date")}
    const says = (days, archive, shown, newest, unread = () => false, unreadable, red, health = {}, read = {}) => { ${cut("panel-top", "    let title, phrases, told;", "    // Un autre jour, c'est une autre page")} return [title].concat(phrases); };
    return { usePastSelections, lateness, says };`)(fmtAt(), React);
  rows = ["21", "20", "20"].map((d, i) => ({ pick_date: "2026-12-" + d, rank: i, articles: { id: "t" + i, title: "Un titre " + i } }));
  const seen = ({ days, failed }) => [days.map((d) => d.items.length), failed];
  const first = seen(await open(T.usePastSelections));
  base = "panne";
  check("Top : rouvert en panne, les jours déjà lus restent, et l'on sait que la relecture a manqué", [first, seen(await open(T.usePastSelections))], [[[1, 2], false], [[1, 2], true]]);
  base = "répond";
  check("Top : pas encore arrivée, pas pu être lue, ou en échec : trois choses différentes", [T.lateness(null, false), T.lateness(null, true), T.lateness("2026-12-22T14:29:00Z", true)],
    ["Celle du jour n'est pas encore arrivée", "Celle du jour n'a pas pu être lue", "Celle du jour a échoué à 15\u00a0h\u00a029"]);
  const old = [{ date: "2026-12-17", items: [] }];
  check("Top : sans sélection récente non plus, une relecture ratée ne passe pas sous silence", [T.says(old, { failed: false }), T.says(old, { failed: true })],
    [["Aucune sélection depuis jeudi", null], ["Aucune sélection depuis jeudi", "Celle du jour n'a pas pu être lue"]]);
}

// ── Recherche ──
{
  const said = (/Notée le \{([^}]+)\}/.exec(source("panel-search")) || [])[1];
  const on = (created_at) => new Function("fmt", "i", `return ${said};`)(fmtAt(), { created_at });
  check("Recherche : une idée notée après minuit porte le jour qu'il est ici", [on("2026-12-21T23:30:00+00:00"), on("2026-07-14T22:10:00+00:00"), on("2025-12-31T23:30:00+00:00")], ["22\u00a0décembre", "15\u00a0juillet", "1er\u00a0janvier"]);
}

// ── Marque-page ──
// Une zone de lignes hautes de 100 px, dans une page qui défile ou dans la liste
// posée à côté de la fiche.
{
  const page = { id: "main-content", addEventListener() {}, scrollTop: 0, clientWidth: 1200, clientHeight: 500, scrollHeight: 500, children: [], querySelectorAll: () => [], getBoundingClientRect: () => ({ top: 0, bottom: 500, height: 500 }) };
  const list = { ...page, id: "" }, room = {};
  let box = null;
  const fill = (names, zone = box) => {
    zone.scrollHeight = names.length * 100;
    zone.children = names.map((textContent, i) => ({ tagName: "LI", textContent, children: [], closest() { return this; }, getClientRects: () => [1], getBoundingClientRect: () => ({ top: i * 100 - zone.scrollTop, bottom: (i + 1) * 100 - zone.scrollTop, height: 100 }) }));
    zone.querySelectorAll = (css) => (css === "LI" ? zone.children : []);
  };
  const K = new Function("room", "scroller", "getComputedStyle", cut("ui", "  const topOf = (box)", "  // Plier ou déplier le téléphone, dans les pages") + "return { bookmark, keepPlace };")(room, () => box, () => ({ position: "static", display: "block", getPropertyValue: () => "" }));
  room.keep = K.keepPlace(page);
  const old = Array.from({ length: 20 }, (_, i) => `Article numéro ${i} de la liste`), fresh = ["Un article arrivé entre-temps", "Et encore un autre arrivé depuis"];
  const comeBack = (zone, now) => { box = zone; fill(old); box.scrollTop = 730; const back = K.bookmark(); fill(now); box.scrollTop = 0; back(); return Math.round(box.scrollTop); };
  check("marque-page : deux lignes de plus au-dessus, la ligne lue revient, page ou liste", [comeBack(page, fresh.concat(old)), comeBack(list, fresh.concat(old))], [930, 930]);
  check("marque-page : la ligne lue n'est plus là, on revient à la même hauteur", [comeBack(page, fresh.concat(old.slice(9))), comeBack(list, old)], [730, 730]);
  const pane = { ...list }, sheet = { ...list, clientWidth: 400 };
  box = page; fill(old, pane); pane.scrollTop = 730; fill(fresh.concat(old), sheet);
  K.bookmark(pane)(sheet);
  check("marque-page : pris dans une zone nommée, il se rend dans une autre, plus étroite", Math.round(sheet.scrollTop), 930);

  // Partir et revenir, le téléphone plié entre-temps : les lignes mêmes des deux onglets.
  const visit = (zone, code, names, values) => { const run = []; box = zone; new Function("useLayoutEffect", "bookmark", ...names, code)((fn) => run.push(fn), K.bookmark, ...values); return run.map((fn) => fn()).filter(Boolean); };
  const trip = (...tab) => { fill(old, pane); pane.scrollTop = 730; sheet.scrollTop = 0; visit(pane, ...tab).forEach((leave) => leave()); visit(sheet, ...tab); return Math.round(sheet.scrollTop); };
  const iso = "2026-12-16", doc = { querySelector: () => ({ parentElement: box }) };
  const histo = trip(cut("panel-history", "    useLayoutEffect(() => { const text = place.iso", "    // La fiche d'à côté suit"), ["place", "shown", "facing", "loading", "document"], [{}, { iso }, { current: iso }, false, doc]);
  const found = trip(cut("panel-search", "    useLayoutEffect(() => { if (place.", "\n") + cut("panel-search", "    const leaveFor =", "\n") + "useLayoutEffect(() => leaveFor);", ["place", "live"], [{}, { current() {} }]);
  check("Historique, Recherche : quittés dans une largeur, rouverts dans une autre, la ligne lue revient", [histo, found], [930, 930]);
}

console.log(failed ? `\n${failed} test(s) en échec` : "\nTous les tests passent");
process.exit(failed ? 1 : 0);
