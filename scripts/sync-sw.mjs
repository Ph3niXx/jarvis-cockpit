// Tient à jour ce que les appareils gardent du site, d'après le contenu des
// fichiers. Rien ne s'y écrit à la main, et relancer ne change rien.
// - dans index.html et mediatheque.html, `?v=` : l'empreinte de chaque fichier ;
// - dans sw.js, STATIC (les fichiers du site), LIBS (les bibliothèques) et le
//   nom du cache. Ce nom change dès qu'un fichier change : c'est ce qui fait
//   arriver une nouvelle version sur le téléphone.
// Run: node scripts/sync-sw.mjs
//
// Le site est un GitHub Pages DE PROJET, servi sous /jarvis-cockpit/ : un
// chemin absolu depuis la racine du domaine est un 404 en production. D'où
// BASE, et d'où tests/test_sw_static.mjs qui verrouille l'invariant.
import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";

const ROOT = path.resolve(import.meta.dirname, "..");
const BASE = "/jarvis-cockpit/";
const PAGES = ["index.html", "mediatheque.html"];
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), "utf8");
const hash = (data) => createHash("sha256").update(data).digest("hex").slice(0, 8);
const stop = (why) => { console.error("[sync-sw] ABANDON : " + why); process.exit(1); };
// Fins de ligne ramenées à LF : même empreinte sous Windows et en CI.
const print = (rel) => {
  const file = path.join(ROOT, rel);
  if (!fs.existsSync(file)) stop("fichier introuvable, " + rel);
  return hash(/\.(js|jsx|css|json|html|svg)$/.test(rel) ? read(rel).replaceAll("\r\n", "\n") : fs.readFileSync(file));
};

// 1. Les pages : l'empreinte de chaque feuille et de chaque script.
const stamped = [];
for (const page of PAGES) {
  const html = read(page);
  const next = html.replace(/\b(href|src)="(cockpit\/[^"?]+)(?:\?[^"]*)?"/g, (_, attr, rel) => `${attr}="${rel}?v=${print(rel)}"`);
  if (next !== html) { fs.writeFileSync(path.join(ROOT, page), next, "utf8"); stamped.push(page); }
}

// 2. Ce que les pages déclarent : feuilles, scripts, icônes, manifestes.
const found = new Set();
const libs = new Map();
for (const page of PAGES) {
  const html = read(page);
  for (const m of html.matchAll(/(?:href|src)="((?:cockpit|assets)\/[^"]+|manifest[^"]*\.json)"/g)) found.add(m[1]);
  // Bibliothèques : l'adresse porte la version, `integrity` l'empreinte. La
  // balise #babel-lib en fait partie (cockpit/lib/jsx-loader.js).
  for (const m of html.matchAll(/<script\b[^>]*\bsrc="(https:\/\/[^"]+)"[^>]*\bintegrity="([^"]+)"/g)) libs.set(m[1], m[2]);
}
// Et ce que les feuilles de style appellent : les polices.
for (const css of [...found].filter((p) => /\.css(\?|$)/.test(p))) {
  const rel = css.split("?")[0];
  for (const m of read(rel).matchAll(/url\(["']?(?!data:|https?:|#)([^"')]+)["']?\)/g)) found.add(path.posix.join(path.posix.dirname(rel), m[1]));
}
// Une entrée absente du disque serait un 404 à chaque installation : print()
// s'arrête dessus.
const STATIC = ["", ...PAGES, ...found].map((p) => BASE + p).sort();
const LIBS = [...libs].sort();
const version = hash(JSON.stringify([LIBS, [...PAGES, ...found].map((p) => p.split("?")[0]).sort().map((rel) => [rel, print(rel)])]));

// 3. sw.js
const before = read("sw.js");
let sw = before;
const swap = (re, text) => {
  if (!re.test(sw)) stop("repère absent de sw.js, " + re);
  sw = sw.replace(re, () => text);
};
swap(/const CACHE = "[^"]+";/, `const CACHE = "cockpit-${version}";`);
swap(/const STATIC = \[[\s\S]*?\n\];/, `const STATIC = [\n${STATIC.map((p) => `  ${JSON.stringify(p)},`).join("\n")}\n];`);
swap(/const LIBS = \{[\s\S]*?\n\};/, `const LIBS = {\n${LIBS.map(([url, sri]) => `  ${JSON.stringify(url)}:\n    ${JSON.stringify(sri)},`).join("\n")}\n};`);
if (sw !== before) { fs.writeFileSync(path.join(ROOT, "sw.js"), sw, "utf8"); stamped.push("sw.js"); }
console.log(`[sync-sw] cockpit-${version}, ${STATIC.length} fichiers, ${LIBS.length} bibliothèques : ${stamped.length ? stamped.join(", ") + " mis à jour" : "rien à changer"}`);
