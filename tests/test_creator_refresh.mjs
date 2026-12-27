// « Rafraîchir les chiffres » et l'ouverture de l'onglet Chaîne (ADR-56) : le vrai code
// de la relance, sur une horloge et une base de papier. Une collecte écrit les posts,
// lit les pages publiques une à une, puis écrit leurs compteurs : rechargé entre les
// deux, l'onglet dirait « À jour » avec les anciens.
// Lancer : node tests/test_creator_refresh.mjs
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const ROOT = process.argv[2] || path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const V = createRequire(import.meta.url)(path.join(ROOT, "cockpit/lib/creator-view.js"));
const src = fs.readFileSync(path.join(ROOT, "cockpit/panel-creator.jsx"), "utf8");
const from = src.indexOf("  const bus = {"), to = src.indexOf("  // Clic sur Rafraîchir.");
if (from < 0 || to < from) { console.log("FAIL repère introuvable dans panel-creator.jsx"); process.exit(1); }
let failed = 0;
const check = (name, got, want) => { const ok = JSON.stringify(got) === JSON.stringify(want); console.log((ok ? "ok   " : "FAIL ") + name + (ok ? "" : `\n  attendu : ${JSON.stringify(want)}\n  obtenu  : ${JSON.stringify(got)}`)); if (!ok) failed++; };

const S = 1000, MIN = 60 * S, T0 = Date.parse("2026-11-20T10:00:00Z"), BEFORE = T0 - 5 * 60 * MIN;
const iso = (t) => new Date(t).toISOString();
// `run` : l'heure de départ d'un passage, celle qu'il écrit partout ; `posts`, `live` et
// `followers` : quand il écrit chaque table (jamais, si aucune page publique ne répond).
// `readAt` : quand la page a lu ses tables. `skew` : l'avance de l'horloge de l'appareil.
function stage(pass, { sick = () => false, readAt = BEFORE, skew = 0, call } = {}) {
  let now = T0;
  const timers = [], loads = [], asked = [];
  class Clock extends Date { constructor(...a) { super(...(a.length ? a : [now + skew])); } static now() { return now + skew; } }
  const idle = async () => { for (let i = 0; i < 30; i++) await null; };
  const until = async (t) => {
    for (await idle(); timers.sort((a, b) => a.at - b.at).length && timers[0].at <= t; await idle()) { const next = timers.shift(); now = Math.max(now, next.at); next.fn(); }
    now = t;
  };
  const tables = (t) => ({ posts: [{ updated_at: iso(t >= pass.posts ? pass.run : BEFORE) }], live: [{ read_at: iso(t >= pass.live ? pass.run : BEFORE) }] });
  const window = {
    SUPABASE_URL: "https://base.test", CREATOR_DATA: tables(readAt),
    sb: {
      fetch: call || (async () => ({ ok: true, json: async () => ({ dispatched_at: iso(now) }) })),
      query: async (table, qs) => { asked.push(qs); if (sick(now)) throw new Error("503"); return tables(now)[table === "creator_posts" ? "posts" : "live"]; },
    },
    cockpitDataLoader: {
      invalidateCache() {},
      loadPanel: async () => { loads.push({ at: now, fresh: ["posts", "live", "followers"].filter((k) => now >= pass[k]).join(" ") }); window.CREATOR_DATA = tables(now); },
    },
  };
  const store = {}, localStorage = { getItem: (k) => store[k] ?? null, setItem: (k, v) => { store[k] = v; } };
  const tab = new Function("window", "localStorage", "track", "V", "Date", "setTimeout", "clearTimeout", src.slice(from, to) + "\nreturn { bus, crRunRefresh, crOnOpen, lastLaunch };")(
    window, localStorage, () => {}, V, Clock, (fn, ms) => { timers.push({ at: now + ms, fn }); }, (id) => {});
  return { ...tab, until, loads, asked };
}
// Un passage parti `start` s après T0 : Buffer en `buffer` s, puis 28 pages publiques de
// `page` s, une demi-seconde de pause entre deux, et les abonnés trois secondes après.
const passOf = (start, buffer, page) => { const run = T0 + start * S, posts = run + buffer * S, live = posts + 28 * (500 + page * S); return { run, posts, live, followers: live + 3 * S }; };

const all = [];
for (const start of [20, 30, 40, 50, 60, 70]) for (const buffer of [3, 6, 10]) for (const page of [0.2, 0.7, 1.2]) {
  const pass = passOf(start, buffer, page), tab = stage(pass);
  tab.crRunRefresh();
  await tab.until(T0 + 5 * MIN);
  all.push({ loads: tab.loads.length, fresh: tab.loads[0]?.fresh, late: (tab.loads[0]?.at - pass.live) / S, phase: tab.bus.state.refresh.phase, light: tab.asked.every((qs) => qs.endsWith("&limit=1")), asked: tab.asked.length });
}
check("clic : un seul rechargement, avec les compteurs publics et les abonnés du même passage",
  [all.length, all.filter((a) => a.loads === 1 && a.fresh === "posts live followers" && a.phase === "idle").length], [54, 54]);
check("clic : rechargé dans les dix secondes qui suivent leur écriture", all.filter((a) => !(a.late <= 10)), []);
check("clic : rien que des lectures d'une ligne, une vingtaine au plus", [all.every((a) => a.light), all.filter((a) => a.asked > 20)], [true, []]);

{
  const pass = { ...passOf(40, 6, 0.7), live: Infinity, followers: Infinity }, tab = stage(pass);
  tab.crRunRefresh();
  await tab.until(T0 + 8 * MIN);
  check("aucune page publique ne répond : rechargé quand même, au bout de deux minutes",
    [tab.loads.map((l) => l.fresh), Math.floor((tab.loads[0]?.at - pass.posts) / MIN)], [["posts"], 2]);
}
{
  const fresh = [];
  for (const skew of [-10, -3, 3, 10]) { const tab = stage(passOf(40, 6, 0.7), { skew: skew * MIN }); tab.crRunRefresh(); await tab.until(T0 + 5 * MIN); fresh.push(...tab.loads.map((l) => l.fresh)); }
  check("l'appareil n'est pas à l'heure : il attend quand même les compteurs", fresh, Array(4).fill("posts live followers"));
}
{
  const pass = passOf(40, 6, 0.7), tab = stage(pass, { sick: (now) => now < T0 + 20 * S || (now > T0 + 61 * S && now < pass.live) });
  tab.crRunRefresh();
  await tab.until(T0 + 5 * MIN);
  check("une base muette avant, puis après les nouveaux posts : l'attente continue", tab.loads.map((l) => l.fresh), ["posts live followers"]);
}
{
  const fresh = [];
  for (const readAt of [BEFORE, T0]) { const tab = stage(passOf(-20, 6, 0.7), { readAt }); tab.crOnOpen(); await tab.until(T0 + 5 * MIN); fresh.push(tab.loads.map((l) => l.fresh).join()); }
  check("onglet ouvert pendant un passage, page lue avant ou au milieu : il en attend la fin", fresh, ["posts live followers", "posts live followers"]);
}
{
  const at = [];
  for (const readAt of [BEFORE, T0]) { const tab = stage({ run: T0 - 60 * MIN, posts: T0 - 59 * MIN, live: Infinity, followers: Infinity }, { readAt }); tab.crOnOpen(); await tab.until(T0 + 5 * MIN); at.push(tab.loads.map((l) => (l.at - T0) / S)); }
  check("une heure après un passage sans compteur public : rechargé sans attendre, ou pas du tout si la page a déjà ses posts", at, [[0], []]);
}

{
  const calls = [], tab = stage(passOf(40, 6, 0.7), { call: () => { calls.push(1); return new Promise(() => {}); } });
  tab.crRunRefresh();
  await tab.until(T0 + 31 * S);
  const { phase, text } = tab.bus.state.refresh;
  tab.crRunRefresh();
  await tab.until(T0 + 32 * S);
  check("une fonction muette : dit au bout de 30 s, et un nouveau clic repart", [phase, text, calls.length], ["error", "Le relevé n'a pas pu partir\u00a0: pas de réponse en 30 s. Réessaie.", 2]);
}
{
  const said = [];
  console.warn = () => {};
  for (const [status, error] of [[502, "github 401"], [502, "github 503"], [403, "authentification requise"], [500, "secret absent"], [0]]) {
    const tab = stage(passOf(40, 6, 0.7), { call: async () => { if (!status) throw new TypeError("Failed to fetch"); return { ok: false, status, json: async () => ({ error }) }; } });
    tab.crRunRefresh();
    await tab.until(T0 + 5 * S);
    said.push([/: (.*?)[.,]/.exec(tab.bus.state.refresh.text)[1], tab.lastLaunch() > 0]);
  }
  check("un refus dit le sien, et ne compte pas pour un lancement", said,
    ["GitHub refuse le jeton de relance", "GitHub ne répond pas", "ta session a expiré", "la demande a été refusée", "pas de réseau"].map((x) => [x, false]));
}
{
  const tab = stage(passOf(8 * 60, 6, 0.7));
  tab.crRunRefresh();
  await tab.until(T0 + 7 * MIN);
  const before = tab.bus.state.refresh.phase;
  await tab.until(T0 + 12 * MIN);
  tab.crOnOpen();
  await tab.until(T0 + 13 * MIN);
  check("un relevé arrivé après l'attente efface la ligne rouge", [before, tab.bus.state.refresh.phase, tab.loads.at(-1)?.fresh], ["error", "idle", "posts live followers"]);
}

console.log(failed ? `\n${failed} échec(s)` : "\nTous les tests passent");
process.exit(failed ? 1 : 0);
