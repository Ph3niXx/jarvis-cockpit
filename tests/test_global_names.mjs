// Noms globaux : aucun nom de premier niveau ne doit être déclaré par deux
// scripts de la page.
// Run: node tests/test_global_names.mjs
//
// Pourquoi : les scripts text/babel ne sont pas des modules. Babel standalone
// les compile puis les exécute comme des scripts classiques, qui partagent
// TOUS la même portée globale.
//   - Deux `function X` : la dernière chargée gagne, en silence. C'est ainsi
//     que le Sparkline de panel-forme.jsx a remplacé celui de home.jsx et
//     retiré leurs courbes aux cartes de signaux du Brief.
//   - Deux `const X` (ou let, class, ou un mélange avec function/var) : le
//     second script lève « Identifier 'X' has already been declared » et ne
//     s'exécute pas du tout, donc son onglet disparaît. Avec le preset env
//     (défaut de Babel standalone), const devenait var et ce cas restait
//     silencieux ; avec data-presets="react", il devient fatal.
//
// Le test relève les déclarations de premier niveau (colonne 0 : function,
// async function, class, const, let, var, destructuration comprise) de tous
// les cockpit/*.jsx et des scripts classiques locaux chargés par les pages
// d'entrée, puis échoue sur tout nom porté par deux fichiers.
//
// Il vérifie aussi que chaque script Babel des pages d'entrée porte
// data-presets="react" et data-plugins="" : un script compilé avec le preset
// env transformerait ses const en var, et un `var X` face à un `const X`
// d'un autre script est lui aussi une erreur fatale. data-plugins="" évite
// les assistants que Babel déclare en const en tête de chaque fichier
// (`const _excluded = [...]` pour une déstructuration avec reste), qui
// entreraient en collision d'un fichier à l'autre.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const ENTRY_PAGES = ["index.html", "mediatheque.html"];

let failures = 0;
function check(name, ok, detail) {
  if (ok) { console.log(`ok   ${name}`); return; }
  failures++;
  console.log(`FAIL ${name}${detail ? "\n  " + detail : ""}`);
}

// Liste blanche : nom -> raison. Une entrée n'est admise que pour deux
// déclarations `function` (jamais const/let/class/var, fatales sans le
// preset env) dont l'écrasement est voulu et sans effet. Vide aujourd'hui.
const ALLOWED = {};

// ── Déclarations de premier niveau d'un fichier ──────────────────
// Convention du dépôt : le code de premier niveau commence en colonne 0, le
// code imbriqué est indenté. Les gabarits multilignes (`...`) sont sautés
// pour qu'une ligne de texte commençant par « const » ne compte pas.
function topLevelDeclarations(src) {
  const out = [];
  const lines = src.split(/\r?\n/);
  let inTemplate = false;
  let inBlockComment = false;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const startsInside = inTemplate || inBlockComment;
    // Suivi grossier des gabarits et des commentaires de bloc : compte les
    // accents graves hors chaînes simples, les ouvertures/fermetures de /* */.
    for (let j = 0; j < line.length; j++) {
      const two = line.slice(j, j + 2);
      if (!inTemplate && !inBlockComment && two === "//") break;
      if (!inTemplate && two === "/*" && !inBlockComment) { inBlockComment = true; j++; continue; }
      if (inBlockComment && two === "*/") { inBlockComment = false; j++; continue; }
      if (inBlockComment) continue;
      if (line[j] === "\\") { j++; continue; }
      if (line[j] === "`") inTemplate = !inTemplate;
    }
    if (startsInside) continue;
    let m;
    if ((m = /^(?:async\s+)?function\s*\*?\s*([A-Za-z_$][\w$]*)/.exec(line))) {
      out.push({ name: m[1], kind: "function", line: i + 1 });
    } else if ((m = /^class\s+([A-Za-z_$][\w$]*)/.exec(line))) {
      out.push({ name: m[1], kind: "class", line: i + 1 });
    } else if ((m = /^(const|let|var)\s+(.*)$/.exec(line))) {
      const kind = m[1];
      let rest = m[2];
      if (rest.startsWith("{") || rest.startsWith("[")) {
        // Destructuration, éventuellement sur plusieurs lignes : jusqu'au « = ».
        const open = rest[0], close = open === "{" ? "}" : "]";
        let k = i, buf = rest;
        while (!buf.includes(close) && k + 1 < lines.length) buf += " " + lines[++k];
        const inner = buf.slice(1, buf.indexOf(close));
        for (const part of inner.split(",")) {
          const p = part.trim();
          if (!p || p.startsWith("...")) {
            if (p.startsWith("...")) out.push({ name: p.slice(3).trim(), kind, line: i + 1 });
            continue;
          }
          const local = (p.includes(":") ? p.split(":").pop() : p).split("=")[0].trim();
          if (/^[A-Za-z_$][\w$]*$/.test(local)) out.push({ name: local, kind, line: i + 1 });
        }
      } else {
        // const a = 1, b = 2 : seuls les noms en tête de déclaration simple
        // sont relevés (le dépôt n'écrit pas de déclarations multiples en
        // premier niveau).
        const n = /^([A-Za-z_$][\w$]*)/.exec(rest);
        if (n) out.push({ name: n[1], kind, line: i + 1 });
      }
    }
  }
  return out;
}

// Autocontrôle de l'analyseur : il doit voir chaque forme, et ignorer le
// code indenté, les gabarits et les commentaires.
{
  const sample = [
    "const { useState: useStateX, useEffect } = React;",
    "const [a, b] = pair;",
    "function Top() {",
    "  const inner = 1;",
    "}",
    "async function Later() {}",
    "class Box extends React.Component {}",
    "let counter = 0;",
    "var legacy = 1;",
    "const tpl = `",
    "const notReal = 1;",
    "`;",
    "/*",
    "function commented() {}",
    "*/",
    "const {",
    "  multi,",
    "  line: renamed,",
    "} = obj;",
  ].join("\n");
  const names = topLevelDeclarations(sample).map((d) => d.name).sort();
  check("l'analyseur relève toutes les formes de déclaration de premier niveau, et elles seules",
    JSON.stringify(names) === JSON.stringify(["Box", "Later", "Top", "a", "b", "counter", "legacy", "multi", "renamed", "tpl", "useEffect", "useStateX"].sort()),
    `relevé : ${names.join(", ")}`);
}

// ── Fichiers à analyser ──────────────────────────────────────────
const jsxFiles = fs.readdirSync(path.join(ROOT, "cockpit"))
  .filter((f) => f.endsWith(".jsx"))
  .map((f) => "cockpit/" + f);

const pages = ENTRY_PAGES.map((p) => [p, fs.readFileSync(path.join(ROOT, p), "utf8")]);
const scriptTags = pages.flatMap(([page, html]) =>
  [...html.matchAll(/<script\b[^>]*>/g)].map((m) => ({ page, tag: m[0] })));
const localSrc = (tag) => { const m = tag.match(/\bsrc="([^"]+)"/); return m && !/^https?:/.test(m[1]) ? m[1].split("?")[0] : null; };
const classicFiles = [...new Set(scriptTags
  .filter((s) => !/type="text\/babel"/.test(s.tag))
  .map((s) => localSrc(s.tag))
  .filter((f) => f && f.endsWith(".js") && fs.existsSync(path.join(ROOT, f))))];

check("des fichiers .jsx sont trouvés", jsxFiles.length > 10, `${jsxFiles.length} fichier(s)`);
check("des scripts classiques locaux sont trouvés", classicFiles.length > 5, `${classicFiles.length} fichier(s)`);

const byName = new Map();
for (const file of [...jsxFiles, ...classicFiles]) {
  const src = fs.readFileSync(path.join(ROOT, file), "utf8");
  for (const d of topLevelDeclarations(src)) {
    const list = byName.get(d.name) || [];
    list.push({ file, ...d });
    byName.set(d.name, list);
  }
}

const collisions = [];
for (const [name, decls] of byName) {
  const files = new Set(decls.map((d) => d.file));
  if (files.size < 2) continue;
  const allFunctions = decls.every((d) => d.kind === "function");
  if (ALLOWED[name] && allFunctions) continue;
  collisions.push(`${name} : ` + decls.map((d) => `${d.file}:${d.line} (${d.kind})`).join(" | "));
}
check(`aucun nom de premier niveau déclaré par deux fichiers (${byName.size} noms relevés)`,
  collisions.length === 0,
  collisions.join("\n  ") + (collisions.length ? "\n  → renommer avec un préfixe propre à l'onglet (FmSparkline, JR_CAT_LABEL...)" : ""));

for (const [name, reason] of Object.entries(ALLOWED)) {
  check(`liste blanche « ${name} » justifiée`, typeof reason === "string" && reason.length > 20, "raison manquante ou trop courte");
}

// ── Configuration Babel identique pour tous les scripts ──────────
for (const [page] of pages) {
  const babel = scriptTags.filter((s) => s.page === page && /type="text\/babel"/.test(s.tag));
  const bad = babel.filter((s) => !/\bdata-presets="react"/.test(s.tag) || !/\bdata-plugins=""/.test(s.tag));
  check(`${page} : chaque script Babel porte data-presets="react" et data-plugins="" (${babel.length} scripts)`,
    babel.length > 0 && bad.length === 0,
    bad.map((s) => localSrc(s.tag) || s.tag).join("\n  "));
}

console.log(failures ? `\n${failures} test(s) en echec` : "\nTous les tests passent");
process.exit(failures ? 1 : 0);
