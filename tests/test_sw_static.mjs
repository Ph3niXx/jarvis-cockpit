// Verrouille STATIC[] et LIBS de sw.js : bon prefixe, fichiers presents, rien d'oublie.
// Run: node tests/test_sw_static.mjs
import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
import { execFileSync } from "node:child_process";
import os from "node:os";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const BASE = "/jarvis-cockpit/";   // GitHub Pages de projet — voir docs/superpowers/specs/2026-07-27-mediatheque-pwa-ios-design.md
const SW = fs.readFileSync(path.join(ROOT, "sw.js"), "utf8");
const ENTRY_PAGES = ["index.html", "mediatheque.html"];
const HTML_BY_PAGE = new Map(
  ENTRY_PAGES.map((p) => [p, fs.readFileSync(path.join(ROOT, p), "utf8")])
);

let failures = 0;
function check(name, ok, detail) {
  if (ok) { console.log(`ok   ${name}`); return; }
  failures++;
  console.log(`FAIL ${name}${detail ? "\n  " + detail : ""}`);
}

const block = SW.match(/const STATIC = \[([\s\S]*?)\];/);
check("STATIC[] est present dans sw.js", !!block);

const entries = block
  ? [...block[1].matchAll(/"([^"]+)"/g)].map((m) => m[1])
  : [];
check("STATIC[] n'est pas vide", entries.length > 0, `${entries.length} entrees`);

// 1. Toute entree porte le prefixe de base.
const badPrefix = entries.filter((e) => !e.startsWith(BASE));
check("toutes les entrees portent le prefixe de base", badPrefix.length === 0,
  badPrefix.slice(0, 5).join("\n  "));

// 2. Toute entree pointe un fichier reellement present sur le disque.
//    On retire le prefixe et l'empreinte (?v=) avant de resoudre.
const missing = entries.filter((e) => {
  const rel = e.slice(BASE.length).split("?")[0];
  if (rel === "") return false;                       // la racine du site
  return !fs.existsSync(path.join(ROOT, rel));
});
check("toutes les entrees existent sur le disque", missing.length === 0,
  missing.slice(0, 5).join("\n  "));

// 3. Les DEUX pages chargent lib/version.js, qui enregistre le service worker
//    en chemin relatif : un chemin absolu est un 404 sous /jarvis-cockpit/
//    (docs/superpowers/specs/2026-07-27-mediatheque-pwa-ios-design.md, section
//    "Prerequis").
for (const page of ENTRY_PAGES) {
  check(`${page} charge cockpit/lib/version.js`, /<script src="cockpit\/lib\/version\.js\?v=[0-9a-f]{8}">/.test(HTML_BY_PAGE.get(page)));
}
check("version.js enregistre le SW en chemin relatif",
  /\.register\(\s*"\.\/sw\.js"/.test(fs.readFileSync(path.join(ROOT, "cockpit/lib/version.js"), "utf8")),
  "attendu: register(\"./sw.js\")");

// 4. STATIC[] et LIBS doivent correspondre a une RE-DERIVATION INDEPENDANTE
//    depuis les deux pages, sur la meme logique que scripts/sync-sw.mjs mais
//    ECRITE SEPAREMENT ici (pas d'import, pas de helper partage) : deux
//    lectures qui doivent s'accorder, plutot qu'une source unique que le test
//    se contenterait de rejouer. Sans cette assertion, renommer un fichier sans
//    relancer sync-sw.mjs laisse une liste perimee, et l'ouverture hors ligne
//    casse en silence.
const wanted = new Set([BASE, ...ENTRY_PAGES.map((p) => BASE + p)]);
const wantedLibs = new Map();
for (const page of ENTRY_PAGES) {
  for (const tag of HTML_BY_PAGE.get(page).match(/<(?:link|script)\b[^>]*>/g) || []) {
    const url = (tag.match(/\b(?:href|src)="([^"]+)"/) || [])[1];
    if (!url) continue;
    if (/^https:/.test(url)) { if (/^<script/.test(tag)) wantedLibs.set(url, (tag.match(/integrity="([^"]+)"/) || [])[1]); continue; }
    wanted.add(BASE + url);
    if (!/\.css(\?|$)/.test(url)) continue;
    // Les polices appelees par la feuille.
    const file = path.join(ROOT, url.split("?")[0]);
    for (const m of fs.readFileSync(file, "utf8").matchAll(/url\("(\.[^"]+)"\)/g)) {
      wanted.add(BASE + path.relative(ROOT, path.resolve(path.dirname(file), m[1])).replaceAll("\\", "/"));
    }
  }
}
const absent = [...wanted].filter((e) => !entries.includes(e)), extra = entries.filter((e) => !wanted.has(e));
check("STATIC[] correspond aux deux pages et a leurs feuilles de style", absent.length === 0 && extra.length === 0,
  [
    absent.length ? `absent(s) de sw.js (relancer node scripts/sync-sw.mjs ?) : ${absent.join(", ")}` : "",
    extra.length ? `en trop dans sw.js (fichier renomme ou supprime ?) : ${extra.join(", ")}` : "",
  ].filter(Boolean).join("\n  "));

const libBlock = SW.match(/const LIBS = (\{[\s\S]*?\n\});/);
const libs = libBlock ? Object.entries(JSON.parse(libBlock[1].replace(/,(\s*\})/, "$1"))) : [];
check("LIBS porte les bibliotheques des pages et leur empreinte",
  libs.length > 0 && libs.length === wantedLibs.size && libs.every(([url, sri]) => sri && wantedLibs.get(url) === sri),
  `sw.js : ${libs.map(([u]) => u).join(", ") || "aucune"}`);
check("un fichier en echec n'emporte pas les autres", !/\baddAll\(/.test(SW.replace(/\/\/.*$/gm, "")), "addAll echoue en bloc");

// 5. Chaque feuille et chaque script portent l'empreinte de leur contenu, dans
//    les deux pages. Jusqu'au 2026-12-22 ces numeros se tenaient a la main, et
//    neuf fichiers modifies avaient garde celui de la version en ligne.
const stale = [];
for (const page of ENTRY_PAGES) {
  for (const [, rel, v] of HTML_BY_PAGE.get(page).matchAll(/(?:href|src)="(cockpit\/[^"?]+)(?:\?v=([^"]*))?"/g)) {
    const want = createHash("sha256").update(fs.readFileSync(path.join(ROOT, rel), "utf8").replace(/\r\n/g, "\n")).digest("hex").slice(0, 8);
    if (v !== want) stale.push(`${page} : ${rel}`);
  }
}
check("chaque ?v= est l'empreinte du fichier (sinon : node scripts/sync-sw.mjs)", stale.length === 0, stale.slice(0, 8).join("\n  "));

// 6. Le nom du cache change avec le contenu : sans cela, une nouvelle version
//    n'arrive jamais sur un appareil installe. Relancer le script sur une copie
//    doit donc redonner exactement le meme sw.js.
{
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "sync-sw-"));
  try {
    for (const rel of ["scripts/sync-sw.mjs", "sw.js", ...new Set(entries.map((e) => e.slice(BASE.length).split("?")[0]).filter(Boolean))]) {
      fs.mkdirSync(path.join(tmp, path.dirname(rel)), { recursive: true });
      fs.copyFileSync(path.join(ROOT, rel), path.join(tmp, rel));
    }
    const sync = () => { execFileSync(process.execPath, [path.join(tmp, "scripts/sync-sw.mjs")]); return fs.readFileSync(path.join(tmp, "sw.js"), "utf8"); };
    check("sw.js est a jour (sinon : node scripts/sync-sw.mjs)", sync() === SW, "le nom du cache ou les listes ne suivent plus les fichiers");
    fs.appendFileSync(path.join(tmp, "cockpit/lib/version.js"), "\n// essai\n");
    const name = (s) => (s.match(/const CACHE = "([^"]+)"/) || [])[1];
    const next = sync();
    check("un fichier modifie change le nom du cache", !!name(next) && name(next) !== name(SW), name(next));
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
}

console.log(failures ? `\n${failures} test(s) en echec` : "\nTous les tests passent");
process.exit(failures ? 1 : 0);
