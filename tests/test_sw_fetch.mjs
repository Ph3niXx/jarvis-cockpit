// Comportement du service worker (sw.js), exécuté avec un faux Cache Storage :
// ce qu'il garde à l'installation, ce qu'il jette à l'activation, et sa
// stratégie de fetch. Réseau seul pour les données vivantes (Supabase, API
// TMDB, AniList) et les requêtes qui refusent le cache ; appareil d'abord pour
// les fichiers du site et les bibliothèques. Les listes STATIC et LIBS sont
// vérifiées par tests/test_sw_static.mjs.
// Run: node tests/test_sw_fetch.mjs
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { webcrypto } from "node:crypto";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SRC = fs.readFileSync(path.join(ROOT, "sw.js"), "utf8");
const ORIGIN = "https://exemple.github.io", BASE = ORIGIN + "/jarvis-cockpit/";

let failures = 0;
function check(name, got, expected) {
  const ok = JSON.stringify(got) === JSON.stringify(expected);
  if (!ok) { failures++; console.log(`FAIL ${name}\n  expected: ${JSON.stringify(expected)}\n  got:      ${JSON.stringify(got)}`); }
  else console.log(`ok   ${name}`);
}

// ── Faux navigateur ─────────────────────────────────────────────────────
const abs = (u) => new URL(u, ORIGIN).href;
const handlers = {}, net = [], stores = new Map();
let down = () => false, gone = () => false;              // adresses coupées, adresses en 404
const pages = new Map(), moved = [];                     // contenu des pages, quand il compte ; pages rouvertes d'office
class Request { constructor(url, init = {}) { this.url = abs(url); this.method = "GET"; this.mode = "cors"; Object.assign(this, init); } }
const answer = (url) => ({ ok: !gone(url), status: gone(url) ? 404 : 200, type: "basic", from: url, clone() { return this; }, text: async () => pages.get(url) || "", arrayBuffer: async () => new TextEncoder().encode(pages.get(url) || "") });
const fetchFake = async (req) => { net.push(req.url); if (down(req.url)) throw new TypeError("Failed to fetch"); return answer(req.url); };
const open = async (name) => {
  if (!stores.has(name)) stores.set(name, new Map());
  const box = stores.get(name);
  return {
    put: async (req) => { box.set(req.url, "gardé"); },
    match: async (req) => (box.has(req.url) ? answer(req.url) : undefined),
    keys: async () => [...box.keys()].map((url) => ({ url })),
    delete: async (req) => box.delete(req.url),
  };
};
const sandbox = {
  URL, Request, crypto: webcrypto, Uint8Array, fetch: fetchFake, console: { ...console, warn() {} },
  self: { addEventListener: (type, fn) => { handlers[type] = fn; }, skipWaiting: async () => {}, clients: { claim: async () => {}, matchAll: async () => [{ url: BASE + "?code=x#jobs", navigate: async (u) => moved.push(u) }] } },
  caches: {
    open, keys: async () => [...stores.keys()], delete: async (k) => stores.delete(k),
    match: async (req, opts = {}) => {
      const cut = (u) => (opts.ignoreSearch ? u.split("?")[0] : u);
      for (const box of stores.values()) for (const url of box.keys()) if (cut(url) === cut(req.url)) return { ...answer(url), kept: true };
      return undefined;
    },
  },
};
vm.createContext(sandbox);
vm.runInContext(SRC, sandbox, { filename: "sw.js" });
const run = async (type) => { const waits = []; handlers[type]({ waitUntil: (p) => waits.push(p) }); await Promise.all(waits); };
const kept = (name) => [...(stores.get(name) || new Map()).keys()];
const [, version] = SRC.match(/const CACHE = "([^"]+)"/);
const STATIC = JSON.parse(SRC.match(/const STATIC = (\[[\s\S]*?\n\]);/)[1].replace(/,(\s*\])/, "$1"));
const LIBS = Object.keys(JSON.parse(SRC.match(/const LIBS = (\{[\s\S]*?\n\});/)[1].replace(/,(\s*\})/, "$1")));

// ── Installation et activation ──────────────────────────────────────────
const broken = abs(STATIC.find((u) => /app\.jsx/.test(u)));
const install = () => run("install").then(() => "faite", () => "refusée");
await (await open("cockpit-v1")).put({ url: LIBS[0] });
gone = (u) => u === broken;
check("installation : un fichier absent du serveur n'emporte pas les autres", [await install(), kept(version).length], ["faite", STATIC.length - 1]);
check("installation : bibliothèques gardées à part, sans redemander celle de la version d'avant", [kept("cockpit-lib").length, net.includes(LIBS[0])], [LIBS.length, false]);
gone = () => false; down = (u) => u === broken;
check("installation : connexion coupée, la version en place reste", await install(), "refusée");
down = () => false; pages.set(BASE + "index.html", '<script src="cockpit/disparu.js?v=1"></script>');
check("installation : page d'une autre version, la version en place reste", await install(), "refusée");
pages.clear();
await (await open("cockpit-v1")).put({ url: BASE + "vieux.js" });
await (await open("cockpit-jsx")).put({ url: BASE + "__jsx/abc.js" });
await (await open("cockpit-lib")).put({ url: "https://unpkg.com/react@17.0.0/umd/react.production.min.js" });
await run("activate");
check("activation : l'ancienne version part, le JSX compilé et les bibliothèques restent", [...stores.keys()].sort(), ["cockpit-jsx", "cockpit-lib", version].sort());
check("activation : une bibliothèque que plus aucune page n'appelle part", kept("cockpit-lib").length, LIBS.length);
check("activation : une page d'avant la refonte passe à la nouvelle version", moved, [BASE]);
await run("activate");
check("activation suivante : la page ouverte ne bouge plus d'office", moved.length, 1);
net.length = 0;
await run("install");
check("version suivante : aucune bibliothèque retéléchargée", net.filter((u) => LIBS.includes(u)), []);
check("version suivante : le fichier manquant est repris", kept(version).includes(broken), true);
// Le contenu gardé répond à son empreinte (fins de ligne ramenées à LF, comme
// sync-sw.mjs) : pas de réseau. Abîmé, il se redemande ; une page aussi, toujours.
const jsx = STATIC.find((u) => /app\.jsx/.test(u)), css = STATIC.find((u) => /tokens\.css/.test(u));
pages.set(abs(jsx), fs.readFileSync(path.join(ROOT, "cockpit", "app.jsx"), "utf8").replaceAll("\r\n", "\n")); pages.set(abs(css), "abîmé");
net.length = 0;
await run("install");
check("version suivante : un fichier inchangé se reprend sur l'appareil, un fichier abîmé se redemande", [jsx, css, STATIC.find((u) => /index\.html/.test(u))].map((u) => net.includes(abs(u))), [false, true, true]);
pages.clear();

// ── Requêtes ────────────────────────────────────────────────────────────
// Rend la réponse si le service worker prend la main (respondWith), null sinon.
async function ask(url, opts = {}) {
  let pending = null;
  const waits = [];
  handlers.fetch({
    request: { url, method: "GET", cache: "default", mode: "cors", ...opts },
    respondWith: (p) => { pending = p; }, waitUntil: (p) => waits.push(p),
  });
  const out = pending ? await pending.catch((e) => String(e.name)) : null;
  await Promise.all(waits);
  return out;
}
const handled = async (url, opts) => (await ask(url, opts)) !== null;

check("API TMDB : réseau seul", await handled("https://api.themoviedb.org/3/search/tv?query=frieren"), false);
check("AniList : réseau seul", await handled("https://graphql.anilist.co/"), false);
check("Supabase, tables : réseau seul", await handled("https://mrmgptqpflzyavdfqwwv.supabase.co/rest/v1/articles"), false);
check("Supabase, fonctions : réseau seul", await handled("https://mrmgptqpflzyavdfqwwv.supabase.co/functions/v1/creator-refresh"), false);
check("Supabase, authentification : réseau seul", await handled("https://mrmgptqpflzyavdfqwwv.supabase.co/auth/v1/token"), false);
check("domaine qui imite supabase.co : pas traité comme Supabase", await handled("https://supabase.co.exemple.org/x.js"), true);
check("requête no-store (specs lues par Jarvis Lab) : réseau seul", await handled(BASE + "docs/specs/index.json", { cache: "no-store" }), false);
check("requête reload : réseau seul", await handled(BASE + "jarvis/spec.json", { cache: "reload" }), false);
check("POST : jamais intercepté", await handled(BASE + "x", { method: "POST" }), false);
check("serveur local : jamais mis en cache", await handled("http://localhost:8000/cockpit/app.jsx"), false);
net.length = 0;
check("fichier du site : servi depuis l'appareil", (await ask(broken)).kept, true);
check("bibliothèque : servie depuis l'appareil", (await ask(LIBS[0])).kept, true);
check("et sans passer par le réseau", net, []);
check("fichier inconnu : réseau, puis gardé", [(await ask(BASE + "assets/neuf.png")).kept, (await ask(BASE + "assets/neuf.png")).kept], [undefined, true]);

const page = { mode: "navigate" };
await ask(BASE + "?code=secret", page);
check("retour de connexion (?code=…) : jamais gardé", kept(version).filter((u) => /code=/.test(u)), []);
down = () => true;
check("hors ligne : la page s'ouvre", (await ask(BASE, page)).kept, true);
check("hors ligne : elle s'ouvre aussi rechargée", (await ask(BASE, { ...page, cache: "no-cache" })).kept, true);
check("hors ligne : elle s'ouvre aussi avec des paramètres", (await ask(BASE + "?x=1", page)).kept, true);
check("hors ligne : une image inconnue échoue normalement", await ask(BASE + "assets/autre.png"), "TypeError");
check("aucune réponse TMDB, AniList ni Supabase gardée",
  [...stores.keys()].flatMap(kept).filter((u) => /themoviedb\.org$|anilist\.co$|supabase\.co$/.test(new URL(u).host)), []);

console.log(failures ? `\n${failures} test(s) en echec` : "\nTous les tests passent");
process.exit(failures ? 1 : 0);
