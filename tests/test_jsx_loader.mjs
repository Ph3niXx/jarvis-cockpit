// Chargeur JSX (cockpit/lib/jsx-loader.js) : le code compilé est gardé sur
// l'appareil, retrouvé par l'empreinte du source.
// Run: node tests/test_jsx_loader.mjs
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const L = createRequire(import.meta.url)(path.join(ROOT, "cockpit", "lib", "jsx-loader.js"));
const read = (f) => fs.readFileSync(path.join(ROOT, f), "utf8");

let failures = 0;
function check(name, ok, detail) {
  if (ok) { console.log(`ok   ${name}`); return; }
  failures++;
  console.log(`FAIL ${name}${detail ? "\n  " + detail : ""}`);
}

// ── L'empreinte : même source, même clé ; un caractère change tout ──
const src = read("cockpit/app.jsx");
const key = L.keyOf("https://x/babel@1", src);
check("clé stable pour un même source", key === L.keyOf("https://x/babel@1", src), key);
check("un caractère modifié change la clé", key !== L.keyOf("https://x/babel@1", src.replace("A", "a")));
check("une autre version de Babel change la clé", key !== L.keyOf("https://x/babel@2", src));
check("la clé est un chemin sûr", /^\/__jsx\/[a-z0-9]+\.js$/.test(key), key);
const files = fs.readdirSync(path.join(ROOT, "cockpit")).filter((f) => f.endsWith(".jsx"));
check("aucune collision entre les fichiers du dépôt", new Set(files.map((f) => L.keyOf("v", read("cockpit/" + f)))).size === files.length);

// ── Le câblage dans les deux pages ──
for (const page of ["index.html", "mediatheque.html"]) {
  const html = read(page);
  const ref = /<script\b[^>]*\bid="babel-lib"[^>]*>/.exec(html);
  check(`${page} : #babel-lib ne s'exécute pas et porte adresse et SRI`,
    !!ref && /type="text\/plain"/.test(ref[0]) && /src="https:\/\/unpkg\.com\/@babel\/standalone@/.test(ref[0]) && /integrity="sha384-/.test(ref[0]), ref && ref[0]);
  check(`${page} : le compilateur d'avance est déclaré, sans s'exécuter`,
    /<script type="text\/plain" id="jsx-worker" src="cockpit\/lib\/jsx-worker\.js\?v=/.test(html));
  check(`${page} : le chargeur est présent, et Babel n'est plus chargé d'office`,
    /src="cockpit\/lib\/jsx-loader\.js/.test(html) && !/<script src="https:\/\/unpkg\.com\/@babel/.test(html));
}

// ── Le stock survit à une mise en ligne (activation jouée par test_sw_fetch.mjs) ──
const store = /const STORE = "([^"]+)"/.exec(read("cockpit/lib/jsx-loader.js"))[1];
const sw = read("sw.js");
check("sw.js connaît le stock du chargeur", new RegExp(`const JSX_CACHE = "${store}"`).test(sw), store);

// ── Le ménage : la version ouverte a été compilée d'avance, il n'y a rien à compiler ──
{
  const base = "https://x/", old = Array.from({ length: 120 }, (_, i) => `/__jsx/vieux${i}.js`), kept = new Set([...old, L.keyOf("babel", src)]);
  const cache = {
    match: async (k) => (kept.has(k) ? { text: async () => "" } : null), put: async (k) => { kept.add(k); },
    keys: async () => [...kept].map((k) => ({ url: base.slice(0, -1) + k })), delete: async (req) => kept.delete(new URL(req.url).pathname),
  };
  const tag = { getAttribute: () => "app.jsx" }, win = { caches: { open: async () => cache } };
  const document = { readyState: "complete", querySelectorAll: () => [tag], getElementById: () => ({ getAttribute: () => "babel" }),
    createElement: () => ({ remove() {} }), body: { appendChild() {} } };
  vm.runInNewContext(read("cockpit/lib/jsx-loader.js"), { window: win, caches: win.caches, document, location: { protocol: "https:" }, performance, URL, Response, console,
    fetch: async () => ({ ok: true, text: async () => src }) });
  await new Promise((r) => setTimeout(r, 50));
  check("rien à compiler : le stock revient quand même à 90 fichiers", win.__jsxTiming.compiled === 0 && kept.size === 90, String(kept.size));
  check("les plus anciens partent, le fichier de la page reste", kept.has(L.keyOf("babel", src)) && !kept.has(old[0]) && kept.has(old[119]));
}

console.log(failures ? `\n${failures} test(s) en échec` : "\nTous les tests passent");
process.exit(failures ? 1 : 0);
