// Verrouille le cablage du socle mobile dans les deux pages d'entree.
//
// Deux invariants que seule la production revelerait sinon, a ~3 min par
// iteration :
//   1. l'ordre de chargement (telemetry.js lit window.mobileView ; tout ce
//      qui s'affiche lit window.UI, et la coque precede l'application) ;
//   2. le poids de mediatheque.html : le kit et l'onglet, rien du cockpit.
// Run: node tests/test_mobile_entry.mjs
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const INDEX = fs.readFileSync(path.join(ROOT, "index.html"), "utf8");
const PWA = fs.readFileSync(path.join(ROOT, "mediatheque.html"), "utf8");

let failures = 0;
function check(name, ok, detail) {
  if (ok) { console.log(`ok   ${name}`); return; }
  failures++;
  console.log(`FAIL ${name}${detail ? "\n  " + detail : ""}`);
}

const srcs = (html) => [...html.matchAll(/src="([^"]+)"/g)].map((m) => m[1].split("?")[0]);
const iIndex = srcs(INDEX);
const iPwa = srcs(PWA);

// ── index.html ───────────────────────────────────────────────
const mvIdx = iIndex.indexOf("cockpit/lib/mobile-view.js");
const telIdx = iIndex.indexOf("cockpit/lib/telemetry.js");
check("index.html charge mobile-view.js", mvIdx !== -1);
check("mobile-view.js precede telemetry.js dans index.html",
  mvIdx !== -1 && telIdx !== -1 && mvIdx < telIdx,
  `mobile-view a l'index ${mvIdx}, telemetry a l'index ${telIdx} — track() lit window.mobileView`);

const order = ["cockpit/icons.jsx", "cockpit/ui.jsx", "cockpit/shell.jsx", "cockpit/home.jsx", "cockpit/app.jsx"].map((f) => iIndex.indexOf(f));
check("index.html : icones, kit, coque, onglets, application, dans cet ordre",
  order.every((n, i) => n !== -1 && (i === 0 || n > order[i - 1])), `index : ${order.join(", ")}`);
const panels = iIndex.filter((f) => /^cockpit\/(panel-.*|components-ticket|command-palette)\.jsx$/.test(f)).map((f) => iIndex.indexOf(f));
check("index.html : le kit precede tous les onglets", panels.length > 20 && panels.every((n) => n > order[1]), `${panels.length} fichiers`);
check("index.html : le chargeur JSX precede le premier fichier JSX",
  iIndex.indexOf("cockpit/lib/jsx-loader.js") !== -1 && iIndex.indexOf("cockpit/lib/jsx-loader.js") < order[0]);

// ── mediatheque.html ─────────────────────────────────────────
// mobile-view.js est un script CLASSIQUE : il ne compte pas dans le budget
// Babel, et telemetry.js le lit ici aussi.
const mvPwaIdx = iPwa.indexOf("cockpit/lib/mobile-view.js");
const telPwaIdx = iPwa.indexOf("cockpit/lib/telemetry.js");
check("mediatheque.html charge mobile-view.js",
  mvPwaIdx !== -1,
  "sans lui, track() y perd son champ viewport (le garde evite le crash, pas la perte)");
check("mobile-view.js precede telemetry.js dans mediatheque.html",
  mvPwaIdx !== -1 && telPwaIdx !== -1 && mvPwaIdx < telPwaIdx,
  `mobile-view a l'index ${mvPwaIdx}, telemetry a l'index ${telPwaIdx} — track() lit window.mobileView`);

check("mediatheque.html ne charge ni la coque ni l'application",
  !iPwa.some((f) => /cockpit\/(shell|app|home)\.jsx/.test(f)),
  "cette page n'a pas de navigation : ce serait du code compile pour rien");

// Redondant avec test_mediatheque_entry.mjs, et c'est voulu : l'invariant se
// casse precisement quand on ajoute un composant partage a cette page.
const babelTags = [...PWA.matchAll(/<script\b[^>]*>/g)]
  .map((m) => m[0])
  .filter((tag) => /type="text\/babel"/.test(tag));
check("mediatheque.html transpile exactement 3 fichiers (icones, kit, onglet)",
  babelTags.length === 3, `${babelTags.length} script(s)`);

console.log(failures ? `\n${failures} test(s) en echec` : "\nTous les tests passent");
process.exit(failures ? 1 : 0);
