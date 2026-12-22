// Jeton toujours frais (cockpit/lib/supabase.js) : chaque appel à l'API du
// projet part avec un jeton valide, un 401 est rejoué une seule fois après
// renouvellement, les fetch() directs des onglets passent par la même porte,
// et les filtres PostgREST construits depuis un texte saisi sont échappés.
// Run: node tests/test_supabase_fetch.mjs
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import fs from "node:fs";
import vm from "node:vm";

const here = dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
const FILE = join(here, "..", "cockpit", "lib", "supabase.js");
const SRC = fs.readFileSync(FILE, "utf8");
const P = require(FILE);               // sans window : seuls les helpers purs
const URL0 = P.SUPABASE_URL;
const KEY = (SRC.match(/SUPABASE_KEY = "([^"]+)"/) || [])[1];

let failures = 0;
function check(name, got, expected) {
  const ok = JSON.stringify(got) === JSON.stringify(expected);
  if (!ok) { failures++; console.log(`FAIL ${name}\n  expected: ${JSON.stringify(expected)}\n  got:      ${JSON.stringify(got)}`); }
  else console.log(`ok   ${name}`);
}
const b64u = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
const jwt = (expSec, tag = "x") => `${b64u({ alg: "HS256" })}.${b64u({ exp: expSec, sub: tag })}.sig`;
const nowSec = () => Math.floor(Date.now() / 1000);

// ── Helpers purs ─────────────────────────────────────────────
check("pgrstQuote entoure de guillemets", P.pgrstQuote("a,b(c)"), '"a,b(c)"');
check("pgrstQuote échappe \\ et \"", P.pgrstQuote('dit "x" \\ y'), '"dit \\"x\\" \\\\ y"');
check("ilikeContains neutralise % et _ , retire *", P.ilikeContains(" 50%_off* "), "*50\\%\\_off*");
{
  const qs = P.ilikeOr(["title", "summary"], "gpt-4.5, (o1)");
  const decoded = decodeURIComponent(qs.slice(3));
  check("ilikeOr : paramètre or= encodé", qs.startsWith("or="), true);
  check("ilikeOr : chaque colonne reçoit la valeur entre guillemets",
    decoded, '(title.ilike."*gpt-4.5, (o1)*",summary.ilike."*gpt-4.5, (o1)*")');
  // Les parenthèses de la grammaire restent en clair (PostgREST les attend
  // ainsi) ; ce qui couperait l'URL elle-même doit être encodé.
  const tricky = P.ilikeOr(["title"], 'R&D #1 a+b="c"');
  check("ilikeOr : & # + = espace et guillemet encodés dans l'URL", /[&#+= "]/.test(tricky.slice(3)), false);
  check("ilikeOr : texte retrouvé intact après décodage",
    decodeURIComponent(tricky.slice(3)), '(title.ilike."*R&D #1 a+b=\\"c\\"*")');
}
check("ilikeOr : texte trop court → null", P.ilikeOr(["title"], "a", 2), null);
check("ilikeOr : rien que des jokers → null", P.ilikeOr(["title"], "***", 1), null);
check("ilikeOr : sans colonnes → null", P.ilikeOr([], "abc"), null);
check("jwtExpiryMs lit exp", P.jwtExpiryMs(jwt(1800000000)), 1800000000 * 1000);
check("jwtExpiryMs : clé publique (pas un JWT) → 0", P.jwtExpiryMs(KEY), 0);
check("jwtExpiryMs : n'importe quoi → 0", P.jwtExpiryMs("a.b.c"), 0);
check("needsRefresh : jeton valide 10 min → non", P.needsRefresh(jwt(nowSec() + 600), Date.now()), false);
check("needsRefresh : expire dans 30 s → oui", P.needsRefresh(jwt(nowSec() + 30), Date.now()), true);
check("needsRefresh : illisible → oui", P.needsRefresh("factice", Date.now()), true);
check("isProjectApi : tables", P.isProjectApi(URL0 + "/rest/v1/jobs?id=eq.1"), true);
check("isProjectApi : fonctions", P.isProjectApi(URL0 + "/functions/v1/creator-refresh"), true);
check("isProjectApi : authentification exclue", P.isProjectApi(URL0 + "/auth/v1/token"), false);
check("isProjectApi : autre domaine", P.isProjectApi("https://api.themoviedb.org/3/search"), false);
check("withAuthHeaders remplace sans doublon de casse",
  P.withAuthHeaders({ authorization: "Bearer vieux", "Content-Type": "application/json" }, { apikey: "k", Authorization: "Bearer neuf" }),
  { "Content-Type": "application/json", apikey: "k", Authorization: "Bearer neuf" });
{
  const h = P.withAuthHeaders(new Headers({ Authorization: "Bearer vieux", Prefer: "x" }), { apikey: "k", Authorization: "Bearer neuf" });
  check("withAuthHeaders accepte un objet Headers", [h.get("authorization"), h.get("prefer"), h.get("apikey")], ["Bearer neuf", "x", "k"]);
}
check("carriesProjectKey : objet simple", P.carriesProjectKey({ apikey: KEY }), true);
check("carriesProjectKey : autre clé", P.carriesProjectKey({ apikey: "autre" }), false);
check("carriesProjectKey : rien", P.carriesProjectKey(undefined), false);

// ── Côté navigateur, avec un supabase-js et un fetch simulés ──
function makeEnv({ session = null, refreshed = null, responses = [] } = {}) {
  const calls = [];
  const stats = { getSession: 0, refresh: 0 };
  let current = session;
  const client = {
    auth: {
      getSession: async () => { stats.getSession++; await new Promise((r) => setTimeout(r, 5)); return { data: { session: current } }; },
      refreshSession: async () => { stats.refresh++; if (refreshed) current = refreshed; return { data: { session: refreshed } }; },
    },
  };
  const nativeFetch = async (url, init) => {
    calls.push({ url: String(url), init: init || {} });
    const r = responses.shift() || { status: 200, body: [] };
    return { status: r.status, ok: r.status >= 200 && r.status < 300, json: async () => r.body };
  };
  const win = { supabase: { createClient: () => client }, fetch: nativeFetch };
  const ctx = vm.createContext({ window: win, atob, Headers, URL, console, setTimeout, clearTimeout });
  vm.runInContext(SRC, ctx, { filename: "supabase.js" });
  return { win, calls, stats, setCurrent: (s) => { current = s; } };
}
const authOf = (call) => {
  const h = call.init.headers || {};
  return typeof h.get === "function" ? h.get("Authorization") : h.Authorization;
};

const T_OLD = jwt(nowSec() - 10, "vieux");
const T_NEW = jwt(nowSec() + 3600, "neuf");
const T_NEWER = jwt(nowSec() + 3600, "renouvele");

{
  // Retour de veille : headers porte un jeton expiré, supabase-js a déjà le neuf.
  const env = makeEnv({ session: { access_token: T_NEW }, responses: [{ status: 200, body: [1] }] });
  env.win.sb.setSession({ access_token: T_OLD });
  const body = await env.win.sb.fetchJSON(URL0 + "/rest/v1/articles?limit=1");
  check("jeton expiré : la session est redemandée avant l'appel", env.stats.getSession, 1);
  check("jeton expiré : l'appel part avec le jeton neuf", authOf(env.calls[0]), "Bearer " + T_NEW);
  check("fetchJSON rend le corps", body, [1]);
}
{
  const env = makeEnv({ session: { access_token: T_NEW } });
  env.win.sb.setSession({ access_token: T_NEW });
  await env.win.sb.fetchJSON(URL0 + "/rest/v1/articles");
  check("jeton valide : pas de session redemandée", env.stats.getSession, 0);
}
{
  // Deux appels simultanés après la veille : une seule demande de session.
  const env = makeEnv({ session: { access_token: T_NEW } });
  env.win.sb.setSession({ access_token: T_OLD });
  await Promise.all([env.win.sb.fetchJSON(URL0 + "/rest/v1/a"), env.win.sb.fetchJSON(URL0 + "/rest/v1/b")]);
  check("appels simultanés : une seule demande de session", env.stats.getSession, 1);
  check("appels simultanés : tous deux avec le jeton neuf", env.calls.map(authOf), ["Bearer " + T_NEW, "Bearer " + T_NEW]);
}
{
  // 401 malgré un jeton jugé valide (horloge décalée, session révoquée).
  const env = makeEnv({ session: { access_token: T_NEW }, refreshed: { access_token: T_NEWER },
    responses: [{ status: 401 }, { status: 201, body: [{ id: 7 }] }] });
  env.win.sb.setSession({ access_token: T_NEW });
  const rows = await env.win.sb.postJSON(URL0 + "/rest/v1/usage_events", { event_type: "x" });
  check("401 : un renouvellement forcé", env.stats.refresh, 1);
  check("401 : la requête est rejouée une fois, avec le jeton renouvelé",
    env.calls.map(authOf), ["Bearer " + T_NEW, "Bearer " + T_NEWER]);
  check("401 : le corps est renvoyé tel quel au second essai", env.calls[1].init.body, env.calls[0].init.body);
  check("401 puis succès : postJSON rend la ligne", rows, [{ id: 7 }]);
}
{
  // Renouvellement impossible : pas de boucle, le 401 remonte.
  const env = makeEnv({ session: { access_token: T_NEW }, refreshed: null, responses: [{ status: 401 }] });
  env.win.sb.setSession({ access_token: T_NEW });
  let err = null;
  try { await env.win.sb.fetchJSON(URL0 + "/rest/v1/jobs"); } catch (e) { err = e.message; }
  check("renouvellement impossible : un seul appel, l'erreur 401 remonte", [env.calls.length, err], [1, "401"]);
}
{
  // Pas connecté (clé publique) : un 401 n'est pas rejoué.
  const env = makeEnv({ session: null, responses: [{ status: 401 }] });
  const r = await env.win.sb.patchJSON(URL0 + "/rest/v1/jobs?id=eq.1", { status: "x" });
  check("sans session : pas de renouvellement ni de nouvel essai", [env.stats.refresh, env.calls.length, r.status], [0, 1, 401]);
}
{
  // fetch() direct d'un onglet avec { ...window.sb.headers } capturé avant la veille.
  const env = makeEnv({ session: { access_token: T_NEW } });
  env.win.sb.setSession({ access_token: T_OLD });
  const stale = { ...env.win.sb.headers, "Content-Type": "application/json", Prefer: "return=representation" };
  await env.win.fetch(URL0 + "/rest/v1/media_entries", { method: "POST", headers: stale, body: "[]" });
  const sent = env.calls[0];
  check("fetch direct vers l'API du projet : jeton rafraîchi", authOf(sent), "Bearer " + T_NEW);
  check("fetch direct : les autres en-têtes et la méthode sont gardés",
    [sent.init.method, sent.init.headers["Content-Type"], sent.init.headers.Prefer, sent.init.body], ["POST", "application/json", "return=representation", "[]"]);
}
{
  const env = makeEnv({ session: { access_token: T_NEW } });
  env.win.sb.setSession({ access_token: T_OLD });
  await env.win.fetch("https://api.themoviedb.org/3/search/tv?query=x", { headers: { Authorization: "Bearer tmdb" } });
  await env.win.fetch(URL0 + "/auth/v1/token?grant_type=refresh_token", { method: "POST", headers: { apikey: KEY } });
  await env.win.fetch(URL0 + "/rest/v1/articles", { headers: { apikey: "une-autre-cle" } });
  await env.win.fetch("./docs/specs/index.json", { cache: "no-store" });
  check("fetch vers un tiers, l'authentification ou sans la clé du projet : intact",
    [env.stats.getSession, authOf(env.calls[0]), env.calls.length], [0, "Bearer tmdb", 4]);
}
{
  // sb.fetch : porte explicite pour les onglets qui veulent la même garantie.
  const env = makeEnv({ session: { access_token: T_NEW } });
  env.win.sb.setSession({ access_token: T_OLD });
  const r = await env.win.sb.fetch(URL0 + "/functions/v1/creator-refresh", { method: "POST" });
  check("sb.fetch : jeton frais et clé posés", [authOf(env.calls[0]), env.calls[0].init.headers.apikey, r.status], ["Bearer " + T_NEW, KEY, 200]);
}
{
  const env = makeEnv();
  check("window.sb expose ilikeOr", typeof env.win.sb.ilikeOr, "function");
  check("window.sb garde ses wrappers historiques",
    ["fetchJSON", "postJSON", "patchJSON", "deleteRequest", "query", "rpc", "freshHeaders", "setSession"].filter((k) => typeof env.win.sb[k] !== "function"), []);
}

console.log(failures ? `\n${failures} test(s) en echec` : "\nTous les tests passent");
process.exit(failures ? 1 : 0);
