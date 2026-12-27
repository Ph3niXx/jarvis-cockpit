// La boîte à outils (cockpit/ui.jsx) : nombres et dates, articles lus et gardés.
// 28 onglets l'emploient et aucune étape de compilation ne la relit.
// Lancer : node tests/test_ui_kit.mjs
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = process.argv[2] || path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const src = fs.readFileSync(path.join(ROOT, "cockpit/ui.jsx"), "utf8").replace(/\r\n/g, "\n");
const cut = (from, to) => { const a = src.indexOf(from), b = src.indexOf(to, a); if (a < 0 || b < 0) { console.log(`FAIL repère introuvable : ${a < 0 ? from : to}`); process.exit(1); } return src.slice(a, b); };
let failed = 0;
const check = (name, got, want) => { const ok = JSON.stringify(got) === JSON.stringify(want); console.log((ok ? "ok   " : "FAIL ") + name + (ok ? "" : `\n  attendu : ${JSON.stringify(want)}\n  obtenu  : ${JSON.stringify(got)}`)); if (!ok) failed++; };

// ── fmt ──
const fmt = new Function(cut("const NONE =", "// ── Petits outils d'état") + "\nreturn fmt;")();
const plain = (s) => String(s).replace(/[\u00a0\u202f]/g, " ");
check("nombres", [fmt.n(154500), fmt.n(2.456, 1), fmt.n(null), fmt.n(""), fmt.pct(0.0246, 1), fmt.signed(-12), fmt.signed(0)].map(plain), ["154 500", "2,5", "–", "–", "2,5 %", "−12", "0"]);
check("pluriels : à partir de deux", [0, 1, 2].map((n) => plain(fmt.plural(n, "offre"))), ["0 offre", "1 offre", "2 offres"]);
process.env.TZ = "America/New_York";   // à l'ouest de Greenwich, minuit UTC est la veille
check("une date seule est un jour local", [fmt.day("2026-12-22"), fmt.dayShort("2027-01-01"), fmt.day("illisible")].map(plain), ["mardi 22 décembre", "1er janv.", "–"]);
check("ancienneté", [0, 12, 300, 60 * 24 * 3].map((m) => fmt.ago(Date.parse("2026-12-22T12:00:00Z") - m * 60000, "2026-12-22T12:00:00Z")), ["à l'instant", "il y a 12\u00a0min", "il y a 5\u00a0h", "il y a 3\u00a0j"]);
check("un jour écrit en entier : l'année seulement si ce n'est pas celle en cours, d'un seul tenant",
  [fmt.date(`${new Date().getFullYear()}-12-01`), fmt.date("2019-03-22"), fmt.date(null)], ["1er\u00a0décembre", "22\u00a0mars\u00a02019", "–"]);

check("titres : l'apostrophe courbe entre deux lettres, un titre qui n'est pas du texte passe tel quel",
  [fmt.apos("La sélection d'hier, l'outil 'maison' et 1'30"), fmt.apos(null), fmt.apos(["x"])], ["La sélection d\u2019hier, l\u2019outil 'maison' et 1'30", null, ["x"]]);

// ── Le document du système visuel cite toutes les pièces, et rien d'autre ──
{
  const doc = fs.readFileSync(path.join(ROOT, "docs/architecture/design-system.md"), "utf8"), table = doc.slice(doc.indexOf("| Famille | Pièces |"), doc.indexOf("Chaque pièce est décrite"));
  const cited = [...table.matchAll(/`(\w+)(?: on)?`/g)].map((m) => m[1]), made = src.slice(src.lastIndexOf("window.UI = {") + 13).split("}")[0].match(/\w+/g);
  check("design-system.md : aucune pièce oubliée", made.filter((name) => !cited.includes(name)), []);
  check("design-system.md : aucune pièce disparue", cited.filter((name) => !made.includes(name) && !/^(?:is|fold)$/.test(name)), []);
}

// ── La vue d'un onglet quitté l'attend dix minutes ──
{
  let now = 1000, leave = null;
  const useKept = new Function("useState", "useRef", "useEffect", "Date", cut("const views = new Map()", "  // Un texte commencé, gardé sur l'appareil") + "\nreturn useKept;")(
    (first) => [first()], (current) => ({ current }), (run) => { leave = run(); }, { now: () => now });
  const open = (...args) => useKept(...args)[0];
  open("wiki", () => "filtre RAG"); leave();
  now += 599000;
  check("rouvert à temps : la vue quittée ; un lien qui vise ailleurs, ou un autre onglet : le départ", [open("wiki", "départ"), open("wiki", "départ", true), open("veille", "départ")], ["filtre RAG", "départ", "départ"]);
  now += 2000;
  check("rouvert dix minutes plus tard : le départ", open("wiki", "départ"), "départ");
  check("une section garde son pli dans Fold, monté quand elle devient repliable", ["  function Section(", "  function Fold("].map((from) => cut(from, "\n  }\n").includes("useKept(")), [false, true]);
}

// ── CSV : un titre d'article ne devient pas une formule, un nombre reste un nombre ──
const csv = new Function(cut("const csvCell =", "  // Du HTML écrit ailleurs") + "\nreturn csv;")();
check("csv : séparé par des points-virgules, pour un tableur en français", csv([["a, b", 'dit "oui"', "x;y", "deux\nlignes", null, 0], ["c"]]), 'a, b;"dit ""oui""";"x;y";"deux\nlignes";;0\nc');
check("csv : =, +, - et @ en tête d'un texte sont neutralisés", csv([["=HYPERLINK(1)", "+1", "-3", "@x", -3]]), "'=HYPERLINK(1);'+1;'-3;'@x;-3");

// ── HTML venu d'ailleurs : retouché d'abord, filtré ensuite ──
{
  const seen = [], run = (purify) => new Function("window", "fmt", cut("function safeProse(html)", "  // ── Structure d'un onglet") + "\nreturn safeProse;")({ DOMPurify: purify }, fmt);
  const strict = run({ sanitize: (html, rules) => { seen.push([html, rules]); return "<p>filtré</p>"; } });
  check("texte filtré : ce que rend le filtre s'affiche sans une retouche de plus", strict('<p data-x\u2014onclick="alert(1)">Vu à 07h38</p>'), "<p>filtré</p>");
  check("texte filtré : le filtre voit le texte déjà retouché", plain(seen[0][0]), '<p data-x, onclick="alert(1)">Vu à 7 h 38</p>');
  check("texte filtré : aucun attribut, ni lien, ni image, ni formulaire", [seen[0][1].ALLOWED_ATTR, seen[0][1].ALLOW_DATA_ATTR, seen[0][1].ALLOW_ARIA_ATTR, seen[0][1].ALLOWED_TAGS], [[], false, false, ["p", "strong", "em", "br", "ul", "li"]]);
  check("sans filtre : des paragraphes de texte, jamais de balise", run(null)('<p>Un <b onclick="x">mot</b> &amp; un <img src=x onerror=alert(1)></p><p>Deux < trois</p>'), "<p>Un mot &amp; un</p><p>Deux trois</p>");
}

const DAY = 86400000;

// ── Brouillons ──
{
  const store = {}, memory = { getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); } };
  const make = (localStorage) => new Function("localStorage", cut("const DRAFTS =", "  function useMedia(query)") + "\nreturn drafts;")(localStorage), drafts = make(memory);
  drafts.keep("jobs.a", "Rappeler lundi"); drafts.keep("jobs.b", { text: "x" }); drafts.keep("profil.a", "Autre onglet");
  check("brouillons : chaque onglet relit les siens, après un rechargement aussi", make(memory).under("jobs."), { a: "Rappeler lundi", b: { text: "x" } });
  drafts.keep("jobs.a", null); drafts.keep("jobs.b", "");
  check("brouillons : enregistré ou vidé, il s'efface sans toucher aux autres", [drafts.under("jobs."), drafts.under("profil.")], [{}, { a: "Autre onglet" }]);
  drafts.keep("jobs.c", { text: "Trop loin", from: "Loin" }); drafts.keep("jobs.d", { text: "", from: "Loin" });
  check("brouillons : une correction garde le texte d'où elle part, même quand elle l'efface", drafts.under("jobs."), { c: { text: "Trop loin", from: "Loin" }, d: { text: "", from: "Loin" } });
  drafts.keep("jobs.c", { text: "Loin ", from: "Loin" });
  check("brouillons : revenue au texte de départ, elle s'efface", drafts.under("jobs."), { d: { text: "", from: "Loin" } });
  const follow = (text, from, now) => { const d = drafts.follow({ text, from }, now); return [d.text, d.from, !!d.moved]; };
  check("brouillons : rien n'a changé en base, la saisie reste telle quelle, espace en fin de mot compris", [follow("Loin ", "Loin", "Loin"), follow("Trop loin", "Loin", "Loin")], [["Loin ", "Loin", false], ["Trop loin", "Loin", false]]);
  check("brouillons : le texte a changé ailleurs, une saisie intacte le prend", follow("Loin", "Loin", "À Lyon"), ["À Lyon", "À Lyon", false]);
  check("brouillons : entamée, elle reste et le dit, sauf si les deux textes se valent", [follow("Trop loin", "Loin", "À Lyon"), follow("À Lyon", "Loin", "À Lyon")], [["Trop loin", "Loin", true], ["À Lyon", "Loin", false]]);
  store.drafts = JSON.stringify({ vieux: { at: Date.now() - 61 * DAY, value: "x" }, neuf: { at: Date.now() - 59 * DAY, value: "y" } });
  check("brouillons : oublié deux mois, il s'en va", drafts.under(""), { neuf: "y" });
  store.drafts = "{abîmé";
  drafts.keep("a", "z");
  check("brouillons : une mémoire abîmée repart de zéro", drafts.under(""), { a: "z" });
  const locked = make({ getItem() { throw new Error("fermée"); }, setItem() { throw new Error("fermée"); } });
  locked.keep("a", "z");
  check("brouillons : sans mémoire, rien ne casse", locked.under(""), {});
}

// ── Votes : l'échec tardif d'un premier vote n'efface pas le suivant ──
{
  let votes = {};
  const answers = [], said = [], useState = () => [votes, (fn) => { votes = fn(votes); }];
  const sb = { write: () => new Promise((yes, no) => answers.push({ yes, no })) }, data = {};
  const send = new Function("useState", "window", "track", "toast", cut("function useVotes(", "  // La fenêtre du dessus") + "\nreturn useVotes;")(useState, { sb }, () => {}, (m) => said.push(m))(data)[1];
  const one = send("a", "2026-12-01", "up"), two = send("a", "2026-12-01", "down", "Pas mon sujet");
  answers[1].yes(); await two; answers[0].no(new Error("503")); await one;
  check("vote : le second reste affiché", [votes, said.length], [{ a: { verdict: "down", reason: "Pas mon sujet" } }, 1]);
  const three = send("b", "2026-12-01", "up"); answers[2].no(new Error("503")); await three;
  check("vote : refusé seul, il s'efface", "b" in votes, false);
}

// ── useRead ──
function kit(store) {
  const localStorage = { getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); }, removeItem: (k) => { delete store[k]; } };
  const useState = (init) => [typeof init === "function" ? init() : init, () => {}], nothing = () => {};
  const useRead = new Function("localStorage", "useState", "useLayoutEffect", "useOtherWindow", cut("const READ_KEY =", "  // Le vote sur un article choisi") + "\nreturn useRead;")(localStorage, useState, nothing, nothing);
  return { all: () => JSON.parse(store["read-articles"] || "{}"), use: () => useRead() };
}
{
  const k = kit({}), [, mark, unmark] = k.use();
  const undo = mark("a");
  mark("b", { kept: true });
  undo();
  check("annuler ne touche que son article", Object.keys(k.all()), ["b"]);
  mark("b");
  check("ouvrir un article gardé le laisse gardé", k.all().b.kept, true);
  const back = unmark("b"); back();
  check("démarquer s'annule aussi", k.all().b.kept, true);
}
{
  const old = Date.now() - 200 * DAY, k = kit({ "read-articles": JSON.stringify({ lu: { ts: old }, garde: { ts: old, kept: true }, hier: { ts: Date.now() - DAY } }) });
  k.use()[1]("neuf");
  check("au bout de quatre mois : les lus partent, les gardés restent", Object.keys(k.all()).sort(), ["garde", "hier", "neuf"]);
}
{
  const k = kit({ "veille-read-state": JSON.stringify({ x: "archived", y: "read" }), "read-articles": JSON.stringify({ z: { ts: 5, action: "save" } }) });
  check("les marques d'avant la refonte sont reprises", k.all(), { z: { ts: 5, kept: true }, x: { ts: 0, archived: true }, y: { ts: 0 } });
}
console.log(failed ? `\n${failed} échec(s)` : "\nTous les tests passent");
process.exit(failed ? 1 : 0);
