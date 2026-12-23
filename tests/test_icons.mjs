// Icônes : tout nom écrit en dur dans le code doit exister dans ICON_PATHS
// (cockpit/icons.jsx). Un nom inconnu s'affichait en silence comme une
// pastille pleine : jusqu'au 2026-11-24, refresh, zap, edit, download et
// trending_up n'avaient jamais eu de dessin.
// Run: node tests/test_icons.mjs
//
// Sont relevés : <Icon name="x">, les branches d'un ternaire dans
// name={cond ? "a" : "b"}, et les champs icon: "x" / icon="x" (nav.js,
// données des onglets). Les noms calculés à l'exécution ne sont pas
// vérifiables ici ; Icon les signale une fois dans la console.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

let failures = 0;
function check(name, ok, detail) {
  if (ok) { console.log(`ok   ${name}`); return; }
  failures++;
  console.log(`FAIL ${name}${detail ? "\n  " + detail : ""}`);
}

const iconsSrc = fs.readFileSync(path.join(ROOT, "cockpit", "icons.jsx"), "utf8");
const start = iconsSrc.indexOf("const ICON_PATHS = {");
const end = iconsSrc.indexOf("\n};", start);
check("ICON_PATHS est lisible dans icons.jsx", start !== -1 && end > start);
const known = new Set([...iconsSrc.slice(start, end).matchAll(/^\s{2}([a-z][a-z0-9_]*):/gm)].map((m) => m[1]));
check("ICON_PATHS contient des icônes", known.size > 30, `${known.size} icône(s)`);
check("la pastille de repli existe", known.has("dot"));

const files = [];
for (const dir of ["cockpit", "cockpit/lib"]) {
  for (const f of fs.readdirSync(path.join(ROOT, dir))) {
    if (/\.(jsx|js)$/.test(f)) files.push(dir + "/" + f);
  }
}

const used = new Map();
const add = (name, where) => { if (!used.has(name)) used.set(name, []); used.get(name).push(where); };
for (const file of files) {
  const lines = fs.readFileSync(path.join(ROOT, file), "utf8").split(/\r?\n/);
  lines.forEach((line, i) => {
    const where = `${file}:${i + 1}`;
    for (const m of line.matchAll(/<Icon\b[^>]*?\bname="([a-z][a-z0-9_]*)"/g)) add(m[1], where);
    for (const m of line.matchAll(/<Icon\b[^>]*?\bname=\{([^}]*)\}/g)) {
      const expr = m[1].trim();
      const whole = /^["']([a-z][a-z0-9_]*)["']$/.exec(expr);
      if (whole) { add(whole[1], where); continue; }
      // Branches de ternaire seulement : pas les opérandes d'une comparaison.
      for (const b of expr.matchAll(/[?:]\s*["']([a-z][a-z0-9_]*)["']/g)) add(b[1], where);
    }
    for (const m of line.matchAll(/\bicon\s*[:=]\s*\{?\s*["']([a-z][a-z0-9_]*)["']/g)) add(m[1], where);
  });
}
check("des noms d'icônes sont relevés dans le code", used.size > 20, `${used.size} nom(s)`);

const missing = [...used].filter(([name]) => !known.has(name));
check(`toute icône nommée dans le code existe (${used.size} noms)`, missing.length === 0,
  missing.map(([n, w]) => `${n} ← ${w.slice(0, 3).join(", ")}`).join("\n  ")
  + (missing.length ? "\n  → ajouter le tracé dans cockpit/icons.jsx::ICON_PATHS" : ""));

// La sidebar et la barre mobile lisent l'icône de chaque onglet dans nav.js.
globalThis.window = {};
const navSrc = fs.readFileSync(path.join(ROOT, "cockpit", "nav.js"), "utf8");
new Function("window", "module", navSrc)(globalThis.window, undefined);
const navIcons = (globalThis.window.COCKPIT_NAV || []).flatMap((g) => g.items.map((it) => it.icon));
check("chaque onglet de la sidebar a une icône connue", navIcons.length > 0 && navIcons.every((n) => known.has(n)),
  navIcons.filter((n) => !known.has(n)).join(", "));

// Dans la barre du téléphone, deux onglets au même dessin ne se distinguent
// plus : jusqu'en décembre 2026, Radar et Jobs partageaient une cible, Revue et
// la chaîne un triangle, Top et Anime une étoile.
const twins = navIcons.filter((n, i) => navIcons.indexOf(n) !== i);
check(`chaque onglet a sa propre icône (${navIcons.length} onglets)`, navIcons.length > 20 && twins.length === 0,
  "en double : " + twins.join(", "));

console.log(failures ? `\n${failures} test(s) en echec` : "\nTous les tests passent");
process.exit(failures ? 1 : 0);
