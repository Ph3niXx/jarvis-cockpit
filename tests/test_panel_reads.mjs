// Un onglet déjà affiché n'est redessiné que si une de ses tables a changé
// (loadPanel, cockpit/lib/data-loader.js). Une table lue mais absente du
// `return` de readPanel changerait donc sans que l'écran le montre.
//
// Lancement : node tests/test_panel_reads.mjs
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const src = fs.readFileSync(path.join(ROOT, "cockpit/lib/data-loader.js"), "utf8");
const from = src.indexOf("async function readPanel("), to = src.indexOf("async function loadPanel(", from);
let failures = 0;
const check = (name, ok, more = "") => { if (!ok) failures++; console.log((ok ? "ok   " : "FAIL ") + name + (ok || !more ? "" : " : " + more)); };

check("readPanel et loadPanel sont là", from > 0 && to > from);
const cases = src.slice(from, to).split(/\n {6}(?=case "|default:)/).slice(1).filter((c) => c.startsWith("case"));
check("des onglets sont lus", cases.length > 8, String(cases.length));
for (const text of cases) {
  const id = /case "([^"]+)"/.exec(text)[1];
  const read = [...text.matchAll(/const (?:\[([^\]]+)\]|(\w+)) = await/g)].flatMap((m) => (m[1] || m[2]).split(",").map((n) => n.trim())).filter(Boolean);
  const back = [...text.matchAll(/return \{([^}]*)\};/g)].pop();
  const names = (back ? back[1] : "").split(",").map((n) => n.split(":").pop().trim());
  const missing = read.filter((n) => !names.includes(n));
  check(`${id} : chaque table lue est comparée`, read.length > 0 && !missing.length, missing.join(", ") || "aucune lecture reconnue");
}

// Le chargeur, en vrai, sur une base simulée.
globalThis.window = globalThis;
createRequire(import.meta.url)(path.join(ROOT, "cockpit/lib/data-loader.js"));
const DL = window.cockpitDataLoader;
{
  // Deux lectures lancées ensemble après une écriture (retour sur l'onglet, puis
  // bouton) : l'édition avance quand même, sinon l'écran garderait l'ancien état.
  let title = "Une";
  window.IDEAS_DATA = { ideas: [], stages: [] }; window.SIGNALS_DATA = { signals: [] };
  window.sb = { query: async (t) => (t === "business_ideas" ? [{ id: "a", title, status: "seed", created_at: "2026-12-01T10:00:00Z" }] : []) };
  await DL.loadPanel("ideas");
  const first = DL.editionOf("ideas");
  const told = await DL.loadPanel("ideas");
  check("relecture identique : même édition", DL.editionOf("ideas") === first);
  check("loadPanel rend ce numéro : app.jsx le compare pour savoir s'il redessine", first > 0 && told === first, String(told));
  title = "Deux"; DL.invalidateCache("business_ideas"); DL.invalidateCache("ideas");
  await Promise.all([DL.loadPanel("ideas"), DL.loadPanel("ideas")]);
  check("deux relectures ensemble après une écriture : l'édition avance", DL.editionOf("ideas") > first, `${first} puis ${DL.editionOf("ideas")}`);
}
{
  // Le Carnet relit les signaux sans le wiki : leurs fiches restent connues.
  window.sb = { query: async (t) => (t === "signal_tracking" ? [{ term: "RAG", week_start: "2026-12-14", mention_count: 5 }] : t === "wiki_concepts" ? [{ slug: "rag", name: "RAG" }] : []) };
  DL.invalidateCache();
  await DL.loadPanel("signals");
  const slug = () => (window.SIGNALS_DATA.signals[0] || {}).wiki_slug;
  check("signaux : la fiche du wiki est trouvée", slug() === "rag", String(slug()));
  DL.invalidateCache("signal"); await DL.loadPanel("ideas");
  check("signaux relus par le Carnet : la fiche du wiki tient", slug() === "rag", String(slug()));
}

{
  // Une table annexe en panne : l'onglet s'affiche, et la coque sait nommer ce
  // qui manque (« Lecture incomplète »). La table principale, elle, rejette.
  const base = (...down) => ({ query: async (t) => { if (down.includes(t)) throw new Error("panne"); return []; } });
  const warn = console.warn; console.warn = () => {};
  window.sb = base("wiki_concepts"); DL.invalidateCache();
  await DL.loadPanel("signals");
  check("une table annexe en panne est nommée", DL.unread("signals").join() === "les définitions des termes", JSON.stringify(DL.unread("signals")));
  window.sb = base("signal_tracking"); DL.invalidateCache();
  check("la table principale en panne rejette", await DL.loadPanel("signals").then(() => false, () => true));
  window.sb = base(); DL.invalidateCache();
  await DL.loadPanel("signals");
  check("tout est relu : plus rien à nommer", DL.unread("signals").length === 0, JSON.stringify(DL.unread("signals")));
  console.warn = warn;
}

{
  // Une page reste ouverte plusieurs jours : le relevé Steam et les parties, chacun
  // gardé pour la journée, se relisent ensemble le lendemain.
  const Clock = Date, asked = [];
  let ahead = 0;
  globalThis.Date = class extends Clock { constructor(...a) { super(...(a.length ? a : [Clock.now() + ahead])); } static now() { return Clock.now() + ahead; } };
  window.sb = { query: async (t) => { asked.push(t); return []; } }; DL.invalidateCache();
  const read = async (days) => { ahead = days * 864e5; asked.length = 0; await DL.loadPanel("gaming"); return ["steam_games_snapshot", "gaming_stats_daily"].filter((t) => asked.includes(t)).length; };
  const reads = [await read(0), await read(0), await read(1)];
  globalThis.Date = Clock;
  check("Steam : le relevé et les parties se relisent le lendemain, ensemble", reads.join() === "2,0,2", reads.join());
}

{
  // Les signaux sont rangés au lundi : la plus ancienne semaine de l'Historique
  // commence souvent avant son premier jour. On est le mercredi 23 décembre 2026.
  const Clock = Date, at = Clock.UTC(2026, 11, 23, 10), asked = [];
  globalThis.Date = class extends Clock { constructor(...a) { super(...(a.length ? a : [at])); } static now() { return at; } };
  window.HISTORY_DATA = {}; window.sb = { query: async (t, params) => { asked.push(`${t} ${/gte\.([\d-]+)/.exec(params)[1]}`); return []; } }; DL.invalidateCache();
  await DL.loadPanel("history");
  globalThis.Date = Clock;
  check("Historique : les signaux se lisent depuis le lundi de la première semaine", asked.includes("articles 2026-10-24") && asked.includes("signal_tracking 2026-10-19"), asked.join(", "));
}

{
  // Revenir sur un fil dont rien n'a changé garde le même tableau : l'onglet n'a pas à refaire son tri.
  window.sb = { query: async (t, p) => (/is\.null/.test(p) ? [] : [{ id: "a", title: "Une", source: "Alpha", url: "https://exemple.test/a", date_published: new Date().toISOString(), date_fetched: new Date().toISOString() }]) }; DL.invalidateCache();
  await DL.loadPanel("news"); const first = window.NEWS_DATA.feed;
  await DL.loadPanel("news"); const again = window.NEWS_DATA.feed;
  DL.invalidateCache("news_articles"); await DL.loadPanel("news");
  check("fil : le même tant que les lignes sont les mêmes, refait après une relecture", first.length === 1 && first === again && window.NEWS_DATA.feed !== first);
}

// Un texte en cours de saisie retient la recharge de la page après une longue
// absence : il se reconnaît à la frappe, `defaultValue` ne dit rien d'un champ
// que React remplit (cockpit/shell.jsx).
{
  const shell = fs.readFileSync(path.join(ROOT, "cockpit/shell.jsx"), "utf8"), fresh = shell.slice(shell.indexOf("function useFreshStart("), shell.indexOf("useFreshStart();"));
  check("recharge après absence : la frappe la retient", /"input"/.test(fresh) && !/defaultValue/.test(fresh));
  check("Brief : relu à chaque changement d'onglet", /usePilot\(tab\)/.test(shell) && !/pilot\.started/.test(shell));
}

console.log(failures ? `\n${failures} échec(s)` : "\nTous les tests passent");
process.exit(failures ? 1 : 0);
