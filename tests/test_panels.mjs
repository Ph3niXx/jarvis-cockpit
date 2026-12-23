// Chaque onglet de la navigation s'ouvre : déclaré dans PANELS (app.jsx), publié
// sur window par un script que la page charge, coiffé de l'en-tête commun (sans
// lui, l'alerte des sources en panne disparaît), et lu par le chargeur s'il attend
// ses tables. Un oubli ne se voyait qu'en ouvrant l'onglet.
// Lancer : node tests/test_panels.mjs
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = process.argv[2] || path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), "utf8");
let failed = 0;
const none = (name, list) => { console.log((list.length ? "FAIL " : "ok   ") + name + (list.length ? "\n  " + list.join("\n  ") : "")); if (list.length) failed++; };

const w = {};
new Function("window", "module", read("cockpit/nav.js"))(w, undefined);
const nav = w.COCKPIT_NAV.flatMap((g) => g.items.map((it) => it.id));
const app = read("cockpit/app.jsx"), html = read("index.html"), loader = read("cockpit/lib/data-loader.js");

const block = app.slice(app.indexOf("const PANELS = {"), app.indexOf("\n};", app.indexOf("const PANELS = {")));
const panels = new Map([...block.matchAll(/^\s+"?([\w-]+)"?: \["(\w+)"/gm)].map((m) => [m[1], m[2]]));
none("chaque onglet de la navigation est dans PANELS", nav.filter((id) => !panels.has(id)));
none("PANELS n'en connaît pas d'autre", [...panels.keys()].filter((id) => !nav.includes(id)));

const loaded = [...html.matchAll(/src="(cockpit\/[^"?]+\.jsx)/g)].map((m) => m[1]);
const onDisk = fs.readdirSync(path.join(ROOT, "cockpit")).filter((f) => f.endsWith(".jsx")).map((f) => "cockpit/" + f);
none("chaque fichier .jsx est chargé par la page", onDisk.filter((f) => !loaded.includes(f)));
const home = new Map();
for (const f of loaded) for (const m of read(f).matchAll(/\bwindow\.(\w+) = /g)) home.set(m[1], f);
none("chaque onglet est publié par un script chargé", [...panels].filter(([, name]) => !home.has(name)).map(([id, name]) => `${id} : window.${name}`));
none("chaque onglet porte l'en-tête commun (Head)", [...new Set(panels.values())].filter((name) => home.has(name) && !/<(?:UI\.)?Head\b/.test(read(home.get(name)))));

const lazy = [...loader.slice(loader.indexOf("const TIER2_PANELS")).split("]);")[0].matchAll(/"([\w-]+)"/g)].map((m) => m[1]);
const body = loader.slice(loader.indexOf("async function readPanel("), loader.indexOf("async function loadPanel("));
const cases = [...body.matchAll(/case "([\w-]+)":/g)].map((m) => m[1]);
const feeds = new Map([...loader.slice(loader.indexOf("const FEEDS = {"), loader.indexOf("\n  };", loader.indexOf("const FEEDS = {"))).matchAll(/^    (\w+): \{[\s\S]*?into: "(\w+)"/gm)].map((m) => [m[1], m[2]]));
cases.push(...feeds.keys());
const corpus = new Map([...block.matchAll(/"?([\w-]+)"?: \["\w+", \{ corpus: "(\w+)" \}/g)].map((m) => [m[1], m[2]]));
none("chaque fil de veille lit ce que le chargeur remplit", [...new Set([...corpus.keys(), ...feeds.keys()])].filter((id) => corpus.get(id) !== feeds.get(id)));
none("un onglet lu à l'ouverture attend ses tables (TIER2_PANELS)", cases.filter((id) => !lazy.includes(id)));
none("un onglet qui attend ses tables a sa lecture (readPanel)", lazy.filter((id) => !cases.includes(id)));

const quick = [...app.match(/const QUICK_PANELS = \[([^\]]+)\]/)[1].matchAll(/"([\w-]+)"/g)].map((m) => m[1]);
const said = app.match(/label: "Ouvrir ([^"(]+)/)[1].split(/, | ou /).map((s) => s.trim());
const names = quick.map((id) => { const it = w.COCKPIT_NAV.flatMap((g) => g.items).find((x) => x.id === id); return [it.short, it.label]; });
none("l'aide (?) nomme les onglets de Ctrl+1 à 8 dans l'ordre", said.filter((s, i) => !names[i] || !names[i].some((n) => n && (n.startsWith(s) || s.startsWith(n)))));

// Une même chose se dit et se fait pareil dans tous les onglets (design-system.md, 2).
const code = new Map(onDisk.map((f) => [f, read(f).replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|\s)\/\/ .*$/gm, "$1")]));
const lines = (re, except = []) => [...code].filter(([f]) => !except.includes(f.slice(8))).flatMap(([f, src]) => src.split("\n").filter((l) => re.test(l)).map((l) => `${f} : ${l.trim().slice(0, 140)}`));
none("une lecture ratée dit « n'a pas pu être lu », et pourquoi", lines(/illisible|Impossible de (?:lire|rafraîchir)/));
none("« Réessayer » porte partout la même flèche", lines(/<Btn(?:(?!<Btn|icon="refresh").)*>Réessayer</));
none("une écriture passe par sb.write, qui refuse de passer pour faite quand rien n'a changé", lines(/\bsb\.postJSON\(/));
none("les touches se déclarent par UI.useKeys, muettes sous une fenêtre", lines(/window\.addEventListener\("key/, ["app.jsx", "ui.jsx", "panel-gaming.jsx", "components-ticket.jsx"]));
none("un texte venu d'ailleurs passe par UI.safeProse", lines(/DOMPurify\.sanitize\(/, ["panel-jarvis-lab.jsx", "panel-veille-outils.jsx"]));
none("chaque filtre de balises dit lesquelles", [...code].flatMap(([f, src]) => src.split(".sanitize(").slice(1).filter((s) => !/^[\s\S]{0,160}?(?:ALLOWED|FORBID)_TAGS: \["/.test(s)).map((s) => `${f} : ${s.slice(0, 80)}`)));

console.log(failed ? `\n${failed} échec(s)` : `\nTous les tests passent (${nav.length} onglets)`);
process.exit(failed ? 1 : 0);
