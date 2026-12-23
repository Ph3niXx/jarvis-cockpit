// Verrouille le système de design (docs/architecture/design-system.md) :
//   1. chaque texte se lit sur chaque matière, de jour comme de nuit ;
//   2. une couleur ne s'écrit en dur que dans cockpit/tokens.css ;
//   3. les règles qui cassent l'iPhone Duo ou le thème ne reviennent pas ;
//   4. toute feuille de style est liée, et tout lien pointe un fichier.
// Run: node tests/test_design_tokens.mjs
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), "utf8");
const bare = (css) => css.replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, " "));   // commentaires blanchis, lignes gardées

let failures = 0;
function check(name, ok, detail) {
  if (ok) { console.log(`ok   ${name}`); return; }
  failures++;
  console.log(`FAIL ${name}${detail ? "\n  " + detail : ""}`);
}

// ── 1. Contrastes ─────────────────────────────────────────────
const tokens = bare(read("cockpit/tokens.css"));
function block(selector) {
  const out = {};
  const re = new RegExp("(?:^|\\})\\s*" + selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "\\s*\\{([^}]*)\\}", "g");
  for (const m of tokens.matchAll(re)) for (const d of m[1].matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)) out[d[1]] = d[2].trim();
  return out;
}
const day = block(":root"), night = { ...day, ...block(':root[data-theme="nuit"]') };
check("tokens.css : les deux thèmes sont lus", !!day["--panel"] && night["--panel"] !== day["--panel"]);

const lum = (hex) => {
  const h = hex.replace("#", "");
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };

const TEXT = 4.5, SHAPE = 3;
const pairs = [];
for (const m of ["panel", "glass", "paper"]) {
  pairs.push([`${m}-tx`, m, 7], [`${m}-tx`, `${m}-fill`, TEXT], [`${m}-tx`, `${m}-fill-2`, TEXT], [`${m}-tx`, `${m}-field`, TEXT], [`${m}-tx2`, m, TEXT], [`${m}-tx2`, `${m}-fill`, TEXT]);
  for (const tone of ["bad", "warn", "good"]) pairs.push([`${m}-${tone}`, m, TEXT]);
  for (const n of [1, 2, 3]) pairs.push([`${m}-serie-${n}`, m, SHAPE]);
  pairs.push([`${m}-line-2`, m, SHAPE]);   // le bord d'un champ, d'une case
}
for (const tone of ["bad", "warn", "good"]) pairs.push([`glass-${tone}`, "glass-fill", TEXT]);
pairs.push(["panel-tx", "panel-nav", TEXT], ["on-lamp-bad", "lamp-bad", TEXT], ["on-lamp-warn", "lamp-warn", TEXT], ["lamp-bad", "glass", SHAPE], ["lamp-warn", "glass", SHAPE]);
for (const [name, theme] of [["jour", day], ["nuit", night]]) {
  const low = [];
  for (const [fg, bg, min] of pairs) {
    const a = theme["--" + fg], b = theme["--" + bg];
    if (!a || !b) { low.push(`${fg} sur ${bg} : couleur absente`); continue; }
    const c = contrast(a, b);
    if (c < min) low.push(`${fg} sur ${bg} : ${c.toFixed(2)} (minimum ${min})`);
  }
  check(`${name} : ${pairs.length} paires de couleurs lisibles`, !low.length, low.join("\n  "));
}

// ── 2 et 3. Les feuilles ──────────────────────────────────────
const linked = (page) => [...read(page).matchAll(/<link rel="stylesheet" href="(cockpit\/[^"?]+)/g)].map((m) => m[1]);
const sheets = linked("index.html");
const onDisk = fs.readdirSync(path.join(ROOT, "cockpit")).filter((f) => f.endsWith(".css")).map((f) => "cockpit/" + f);
check("chaque feuille liée existe", sheets.every((s) => onDisk.includes(s)), sheets.filter((s) => !onDisk.includes(s)).join(", "));
check("aucune feuille orpheline dans cockpit/", onDisk.every((s) => sheets.includes(s)), onDisk.filter((s) => !sheets.includes(s)).join(", "));
check("mediatheque.html reprend les fondations dans le même ordre", JSON.stringify(linked("mediatheque.html").slice(0, 3)) === JSON.stringify(sheets.slice(0, 3)), linked("mediatheque.html").join(", "));

function hits(files, re, keep) {
  const out = [];
  for (const f of files) bare(read(f)).split("\n").forEach((line, i) => {
    for (const m of line.matchAll(re)) if (!keep || !keep(line, m)) out.push(`${f}:${i + 1} ${line.trim().slice(0, 110)}`);
  });
  return out;
}
const none = (name, found) => check(name, !found.length, found.slice(0, 12).join("\n  ") + (found.length > 12 ? `\n  et ${found.length - 12} de plus` : ""));
const outside = sheets.filter((s) => s !== "cockpit/tokens.css");
const tabs = outside.filter((s) => /styles-/.test(s));

none("aucune couleur en dur hors de tokens.css", hits(outside, /#[0-9a-f]{3,8}\b|\b(?:rgba?|hsla?|oklch|oklab|lab|lch)\(/gi));
none("pas de hauteur en vh (la fenêtre du Duo change sans prévenir)", hits(sheets, /\b\d+(?:\.\d+)?[sl]?vh\b/g));
none("pas de « transition: all »", hits(sheets, /transition(?:-property)?\s*:\s*all\b/g));
none("pas de flou d'arrière-plan", hits(sheets, /backdrop-filter/g));
none("onglets : pas de !important", hits(tabs, /!important/g));
none("onglets : rien de fixé à la fenêtre", hits(tabs, /position\s*:\s*fixed/g));
none("onglets : on mesure la zone de contenu, pas l'écran", hits(tabs, /@media[^{]*\b(?:max|min)-width/g));
none("onglets : pas de texte sous 13 px", hits(tabs, /font(?:-size)?\s*:[^;{}]*?\b(?:[0-9]|1[0-2])(?:\.\d+)?px(?=[\s/;])/g));
none("onglets : le kit n'est pas redéfini globalement", hits(tabs, /(?:^|\})\s*\.u-[\w-]+[^{]*\{/g));

// Le kit et la coque tiennent les mêmes règles que les onglets ; deux libellés de
// navigation sont à 12 px, sous leur pictogramme.
none("kit et coque : pas de texte sous 12 px", hits(["cockpit/ui.css", "cockpit/shell.css"], /font(?:-size)?\s*:[^;{}]*?\b(?:[0-9]|1[01])(?:\.\d+)?px(?=[\s/;])/g));
none("pas de 100dvh, sauf en repli de --seen (hauteur fausse après un pliage)", hits(sheets, /\b100dvh\b/g, (line) => !/\b100dvh\b/.test(line.replace(/var\(--seen, 100dvh\)/g, ""))));

// Les règles d'une feuille valent aussi pour un style écrit dans le code. La page
// exportée de l'Historique est autonome ; theme.js est comparé par test_theme.mjs.
const code = [...fs.readdirSync(path.join(ROOT, "cockpit")).filter((f) => f.endsWith(".jsx")).map((f) => "cockpit/" + f),
  ...fs.readdirSync(path.join(ROOT, "cockpit/lib")).filter((f) => f.endsWith(".js") && f !== "theme.js").map((f) => "cockpit/lib/" + f)];
none("aucune couleur en dur dans le code", hits(code, /["'\s:(](?:#(?:[0-9a-f]{8}|[0-9a-f]{6}|[0-9a-f]{3,4})(?=["'\s;,)])|(?:rgba?|hsla?|oklch)\()/gi, (line) => /^\s*(?:\/\/|\*)/.test(line) || /<!doctype html>/.test(line)));
none("aucune taille de texte ni position fixe dans le code", hits(code, /fontSize\s*:|position\s*:\s*["']fixed/g));

// Anciens noms de variables (avant la refonte) : ils n'existent plus.
const OLD = /var\(--(?:bg2|bg3|surface|tx3|bd2?|brand(?:-ink|-tint)?|positive(?:-tint)?|alert(?:-tint)?|neutral(?:-tint)?|font-(?:display|body|sans|serif|mono)|radius(?:-lg|-sm)?|shadow-(?:sm|md|lg)|grid-line|space-\d)\b/g;
none("aucun ancien nom de variable", hits(sheets, OLD));

// Toute variable lue est définie quelque part (faute de frappe = règle morte).
const jsx = fs.readdirSync(path.join(ROOT, "cockpit")).filter((f) => f.endsWith(".jsx")).map((f) => read("cockpit/" + f)).join("\n");
const defined = new Set([...sheets.map((s) => bare(read(s))).join("\n").matchAll(/(--[\w-]+)\s*:/g)].map((m) => m[1]));
for (const m of jsx.matchAll(/["'](--[\w-]+)["']/g)) defined.add(m[1]);
const unknown = new Map();
for (const s of sheets) for (const m of bare(read(s)).matchAll(/var\((--[\w-]+)\s*([,)])/g)) if (!defined.has(m[1]) && m[2] !== ",") unknown.set(m[1], s);
check("aucune variable inconnue", !unknown.size, [...unknown].map(([v, s]) => `${v} (${s})`).join("\n  "));

console.log(failures ? `\n${failures} test(s) en echec` : "\nTous les tests passent");
process.exit(failures ? 1 : 0);
