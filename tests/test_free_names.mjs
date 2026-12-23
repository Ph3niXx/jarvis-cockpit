// Noms inconnus : tout nom utilisé dans cockpit/ doit être défini quelque part.
// Run: node tests/test_free_names.mjs
//
// Pourquoi : il n'y a pas d'étape de compilation, donc rien ne signale un nom
// oublié après un renommage. L'erreur n'apparaît qu'au rendu de la branche qui
// le contient, souvent un état rare : panne, liste vide, fenêtre peu ouverte.
//
// Le test lit chaque fichier avec Babel (la version déclarée dans index.html,
// gardée dans le dossier temporaire) et relève les noms que rien ne déclare :
// ni le fichier, ni un autre script de la page, ni une affectation à `window`,
// ni le navigateur. Sans réseau et sans copie de Babel, il le dit et s'arrête
// sans échouer.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const TAG = (fs.readFileSync(path.join(ROOT, "index.html"), "utf8").match(/<script[^>]*id="babel-lib"[^>]*>/) || [""])[0];
const [, URL_] = TAG.match(/src="([^"]+)"/) || [], [, SRI] = TAG.match(/integrity="([^"]+)"/) || [];
if (!URL_ || !SRI) { console.log("FAIL adresse et empreinte de Babel introuvables dans index.html (#babel-lib)"); process.exit(1); }

const sri = (buf) => "sha384-" + crypto.createHash("sha384").update(buf).digest("base64");
const copy = path.join(os.tmpdir(), `babel-standalone-${URL_.match(/@([\d.]+)\//)[1]}.min.js`);
if (!fs.existsSync(copy) || sri(fs.readFileSync(copy)) !== SRI) {
  let buf = null;
  try { const res = await fetch(URL_); if (res.ok) buf = Buffer.from(await res.arrayBuffer()); } catch { /* hors ligne */ }
  if (!buf) { console.log("Babel n'a pas pu être téléchargé : test non joué."); process.exit(0); }
  if (sri(buf) !== SRI) { console.log("FAIL Babel téléchargé ne porte pas l'empreinte attendue"); process.exit(1); }
  fs.writeFileSync(copy, buf);
}
const Babel = createRequire(import.meta.url)(copy);

// Ce que le navigateur et les bibliothèques externes fournissent, en plus de ce
// que node connaît déjà. Un nom à ajouter ici est un choix, pas un réflexe.
const BROWSER = new Set([...Object.getOwnPropertyNames(globalThis), ...(`
  window document navigator location localStorage sessionStorage caches self clients screen visualViewport
  matchMedia getComputedStyle requestAnimationFrame cancelAnimationFrame requestIdleCallback cancelIdleCallback
  addEventListener removeEventListener history Node NodeFilter Element HTMLElement Range Highlight DOMParser Image FileReader CSS SpeechSynthesisUtterance speechSynthesis
  Worker ResizeObserver IntersectionObserver MutationObserver React ReactDOM DOMPurify Babel module exports require undefined
  arguments`).split(/\s+/).filter(Boolean)]);

const files = ["sw.js", ...fs.readdirSync(path.join(ROOT, "cockpit"), { recursive: true })
  .map((f) => "cockpit/" + String(f).replace(/\\/g, "/")).filter((f) => /\.jsx?$/.test(f)).sort()];
const shared = new Set(), free = [];
for (const f of files) {
  const code = fs.readFileSync(path.join(ROOT, f), "utf8");
  // Premier niveau d'un script : visible des autres. window.X = … aussi.
  for (const m of code.matchAll(/^(?:async\s+)?(?:function\*?|class|const|let|var)\s+([A-Za-z_$][\w$]*)/gm)) shared.add(m[1]);
  for (const m of code.matchAll(/\b(?:window|root|self|globalThis)\.([A-Za-z_$][\w$]*)\s*=(?!=)/g)) shared.add(m[1]);
  for (const m of code.matchAll(/^const\s*\{([^}]+)\}\s*=/gm)) for (const n of m[1].split(",")) shared.add(n.split(":").pop().split("=")[0].trim());
  const seen = () => ({ visitor: { Program(p) { for (const [name, node] of Object.entries(p.scope.globals)) free.push({ name, at: `${f}:${node.loc ? node.loc.start.line : "?"}` }); } } });
  try { Babel.transform(code, { code: false, sourceType: "script", presets: ["react"], plugins: [seen] }); }
  catch (e) { free.push({ name: String(e.message).split("\n")[0], at: f }); }
}
const unknown = free.filter((x) => !BROWSER.has(x.name) && !shared.has(x.name));
for (const x of unknown) console.log(`FAIL ${x.at} : ${x.name} n'est défini nulle part`);
if (files.length < 40) { console.log(`FAIL ${files.length} fichiers lus seulement : le test ne regarde plus le bon dossier`); process.exit(1); }
console.log(unknown.length ? `\n${unknown.length} nom(s) inconnu(s)` : `ok   ${files.length} fichiers, aucun nom inconnu\n\nTous les tests passent`);
process.exit(unknown.length ? 1 : 0);
