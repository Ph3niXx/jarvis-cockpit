// Stratégie de fetch du service worker (sw.js) : réseau seul, sans mise en
// cache, pour les données vivantes (Supabase, API TMDB, AniList) et pour les
// requêtes qui refusent le cache ; cache d'abord pour la coquille et les
// bibliothèques. STATIC et CACHE sont vérifiés par tests/test_sw_static.mjs.
// Run: node tests/test_sw_fetch.mjs
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SRC = fs.readFileSync(path.join(ROOT, "sw.js"), "utf8");

let failures = 0;
function check(name, got, expected) {
  const ok = JSON.stringify(got) === JSON.stringify(expected);
  if (!ok) { failures++; console.log(`FAIL ${name}\n  expected: ${JSON.stringify(expected)}\n  got:      ${JSON.stringify(got)}`); }
  else console.log(`ok   ${name}`);
}

const handlers = {};
const cachePuts = [];
const sandbox = {
  URL,
  console,
  self: {
    addEventListener: (type, fn) => { handlers[type] = fn; },
    skipWaiting: () => Promise.resolve(),
    clients: { claim: () => Promise.resolve() },
  },
  caches: {
    match: async () => undefined,
    open: async () => ({ put: async (req) => { cachePuts.push(req.url); }, addAll: async () => {} }),
    keys: async () => [],
    delete: async () => true,
  },
  fetch: async () => ({ ok: true, type: "basic", clone() { return this; } }),
};
vm.createContext(sandbox);
vm.runInContext(SRC, sandbox, { filename: "sw.js" });
check("le service worker écoute fetch", typeof handlers.fetch, "function");

// Un événement fetch simulé : vrai si le SW prend la main (respondWith).
async function handled(url, opts = {}) {
  let took = false, pending = null;
  handlers.fetch({
    request: { url, method: opts.method || "GET", cache: opts.cache || "default" },
    respondWith: (p) => { took = true; pending = p; },
  });
  if (pending) await pending;
  return took;
}

const BASE = "https://exemple.github.io/jarvis-cockpit/";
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
check("coquille : cache d'abord", await handled(BASE + "cockpit/app.jsx?v=35"), true);
check("bibliothèque du CDN : cache d'abord", await handled("https://unpkg.com/react@18.3.1/umd/react.production.min.js"), true);
check("aucune réponse TMDB ni Supabase mise en cache",
  cachePuts.filter((u) => /themoviedb|anilist|supabase\.co\//.test(u)), []);

console.log(failures ? `\n${failures} test(s) en echec` : "\nTous les tests passent");
process.exit(failures ? 1 : 0);
