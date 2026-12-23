// Verrouille le thème jour et nuit, et l'installation sur l'écran d'accueil :
// une seule couleur de fond partout, des icônes aux bonnes tailles, et pas de
// balise qui décale la page sur l'iPhone Duo.
// Run: node tests/test_theme.mjs
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const T = createRequire(import.meta.url)("../cockpit/lib/theme.js");
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), "utf8");

let failures = 0;
function check(name, ok, detail) {
  if (ok) { console.log(`ok   ${name}`); return; }
  failures++;
  console.log(`FAIL ${name}${detail ? "\n  " + detail : ""}`);
}
const same = (name, got, want) => check(name, JSON.stringify(got) === JSON.stringify(want), `attendu : ${JSON.stringify(want)}\n  obtenu  : ${JSON.stringify(got)}`);

// ── Choix du thème ────────────────────────────────────────────
const at = (h) => new Date(2026, 5, 1, h, 0);
same("automatique, en journée : jour", T.resolve("auto", at(12), false), "jour");
same("automatique, appareil sombre : nuit", T.resolve("auto", at(12), true), "nuit");
same("automatique : la nuit tombe à 22 h", [T.resolve("auto", at(21), false), T.resolve("auto", at(22), false)], ["jour", "nuit"]);
same("automatique : le jour se lève à 6 h", [T.resolve("auto", at(5), false), T.resolve("auto", at(6), false)], ["nuit", "jour"]);
same("un choix explicite l'emporte sur l'heure et sur l'appareil", [T.resolve("jour", at(23), true), T.resolve("nuit", at(12), false)], ["jour", "nuit"]);
same("les réglages d'avant la refonte sont compris", ["dawn", "atlas", "obsidian", "nuit", "inconnu"].map(T.normalize), ["jour", "jour", "nuit", "nuit", null]);

// ── Une seule couleur de fond ─────────────────────────────────
const tokens = read("cockpit/tokens.css");
const panel = (sel) => (tokens.slice(tokens.indexOf(sel)).match(/--panel:\s*(#[0-9a-f]{6})/) || [])[1];
same("theme.js reprend le fond de tokens.css", T.BACKGROUNDS, { jour: panel(":root {"), nuit: panel(':root[data-theme="nuit"]') });
for (const page of ["index.html", "mediatheque.html"]) {
  const html = read(page);
  const metas = Object.fromEntries([...html.matchAll(/<meta name="theme-color" media="\(prefers-color-scheme: (light|dark)\)" content="([^"]+)">/g)].map((m) => [m[1], m[2]]));
  same(`${page} : theme-color clair et sombre`, metas, { light: T.BACKGROUNDS.jour, dark: T.BACKGROUNDS.nuit });
  check(`${page} : le thème est posé avant les feuilles de style`, html.indexOf("cockpit/lib/theme.js") > 0 && html.indexOf("cockpit/lib/theme.js") < html.indexOf('rel="stylesheet"'));
  check(`${page} : pas de style de barre d'état`, !/apple-mobile-web-app-status-bar-style/.test(html.replace(/<!--[\s\S]*?-->/g, "")),
    "black-translucent décale la page sur l'iPhone Duo (docs/architecture/design-system.md, section 7)");
  const viewport = (html.match(/<meta name="viewport" content="([^"]+)"/) || [])[1] || "";
  check(`${page} : la page va jusqu'aux bords, sans redimensionnement au clavier`, /viewport-fit=cover/.test(viewport) && !/interactive-widget/.test(viewport), viewport);
  check(`${page} : aucun appel à une police distante`, !/fonts\.(googleapis|gstatic)\.com/.test(html));
}

// ── Manifestes, icônes, écrans de lancement ───────────────────
const png = (rel) => {
  const f = path.join(ROOT, rel);
  if (!fs.existsSync(f)) return null;
  const b = fs.readFileSync(f);
  return { size: `${b.readUInt32BE(16)}x${b.readUInt32BE(20)}`, alpha: b[25] === 4 || b[25] === 6 };
};
for (const [page, file] of [["index.html", "manifest.json"], ["mediatheque.html", "manifest-mediatheque.json"]]) {
  const m = JSON.parse(read(file)), html = read(page);
  check(`${page} charge ${file}`, html.includes(`<link rel="manifest" href="${file}">`));
  same(`${file} : même fond que la page`, [m.background_color, m.theme_color, m.color_scheme_dark], [T.BACKGROUNDS.jour, T.BACKGROUNDS.jour, { background_color: T.BACKGROUNDS.nuit, theme_color: T.BACKGROUNDS.nuit }]);
  const wrong = m.icons.filter((i) => i.type === "image/png").filter((i) => (png(i.src) || {}).size !== i.sizes).map((i) => i.src);
  check(`${file} : les icônes ont la taille annoncée`, !wrong.length, wrong.join(", "));
  const full = m.icons.filter((i) => i.purpose === "maskable" && i.type === "image/png");
  check(`${file} : une icône pleine, sans transparence`, full.length > 0 && full.every((i) => !png(i.src).alpha));
  const touch = (html.match(/<link rel="apple-touch-icon" href="([^"]+)">/) || [])[1];
  same(`${page} : icône de l'iPhone, 180 px, opaque`, touch && png(touch), { size: "180x180", alpha: false });
  const launch = [...html.matchAll(/<link rel="apple-touch-startup-image"[^>]*href="([^"]+)">/g)].map((x) => (png(x[1]) || {}).size);
  same(`${page} : écrans de lancement du Duo, clairs puis sombres`, launch, ["1398x2034", "2853x2007", "1398x2034", "2853x2007"]);
}

console.log(failures ? `\n${failures} test(s) en echec` : "\nTous les tests passent");
process.exit(failures ? 1 : 0);
