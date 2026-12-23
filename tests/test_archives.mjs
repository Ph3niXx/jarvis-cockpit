// Ma semaine et Historique : ce que ces deux onglets affirment.
// Run: node tests/test_archives.mjs
//
// Ce que ces tests verrouillent :
//   - Ma semaine : la phrase compare à âge égal, met à part un jour reçu d'un
//     seul côté, et ne tire pas d'écart d'un jour sans données ; une panne de
//     plusieurs jours ne passe pas pour une baisse ; le titre des
//     sujets dit une fraction vraie ; un jour hors norme de la semaine d'avant
//     n'écrase pas les barres ; un numéro de version ne passe pas en premier.
//   - Historique : un jour vide n'est ni « calme » ni à zéro tant qu'on n'a pas
//     lu ; un article retenu deux jours de suite n'en nomme qu'un ; un jour sans
//     synthèse porte le nom d'un article et dit ce qui lui manque ; l'écart d'un
//     signal n'est dit que pour une semaine finie, face à une semaine connue.
//   - Historique : sa recherche est celle de l'onglet Recherche, elle répond dès
//     deux lettres ; « Effacer la recherche » laisse les puces allumées ; les
//     signaux se lisent depuis le lundi de la première semaine.
//
// Ces parties des onglets ne contiennent pas de balise : leur texte s'exécute
// tel quel dans un bac à sable, où l'on est le mardi 22 décembre 2026.
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const lib = createRequire(import.meta.url), ARTICLES = lib("../cockpit/lib/article-view.js"), SEARCH = lib("../cockpit/lib/search-words.js");

let failures = 0;
function check(name, got, expected) {
  const ok = JSON.stringify(got) === JSON.stringify(expected);
  if (!ok) { failures++; console.log(`FAIL ${name}\n  expected: ${JSON.stringify(expected)}\n  got:      ${JSON.stringify(got)}`); }
  else console.log(`ok   ${name}`);
}

// ── Lire un onglet ───────────────────────────────────────────
const NOW = new Date(2026, 11, 22, 17, 35).getTime();
// Une date déjà écrite est gardée : des milliers de semaines s'essaient plus bas.
const dates = new Map();
function inWords(d, options) {
  const key = +d + JSON.stringify(options);
  if (!dates.has(key)) dates.set(key, new Date(+d).toLocaleDateString("fr-FR", options));
  return dates.get(key);
}
class Today extends Date {
  constructor(...args) { super(...(args.length ? args : [NOW])); }
  static now() { return NOW; }
  toLocaleDateString(_, options) { return inWords(this, options); }
}
const n = (v) => Number(v).toLocaleString("fr-FR");
const date = (d, options) => inWords(new Date(d), options).replace(/\b1 /, "1er ");
const fmt = {
  n, plural: (v, one, many) => `${n(v)} ${v >= 2 ? many || one + "s" : one}`,
  capital: (s) => s && s[0].toUpperCase() + s.slice(1), day: (d) => date(d, { weekday: "long", day: "numeric", month: "long" }), dayShort: (d) => date(d, { day: "numeric", month: "short" }),
};
const SECTIONS = { claude: "Claude", agents: "Agents", papers: "Recherche", energy: "Énergie", biz: "Business" };
// Les morceaux d'un onglet, de repère à repère, et ce qu'on veut en essayer.
function load(name, cuts, names, more = {}) {
  const text = fs.readFileSync(path.join(ROOT, "cockpit", name), "utf8");
  const code = cuts.map(([a, b]) => {
    const from = text.indexOf(a), to = text.indexOf(b, from + a.length);
    if (from < 0 || to < 0) { check(`${name} : le repère « ${(from < 0 ? a : b).trim()} » existe`, false, true); return ""; }
    return text.slice(from, to);
  }).join("\n");
  const box = { window: { searchWords: SEARCH }, Date: Today, fmt, SECTIONS, ...more };
  vm.createContext(box);
  vm.runInContext(`${code}\nthis.out = { ${names.join(", ")} };`, box);
  return box.out;
}
const day = (iso) => { const [y, m, d] = iso.split("-").map(Number); return new Today(y, m - 1, d); };

// ── Ma semaine ───────────────────────────────────────────────
const W = load("panel-week.jsx", [
  ["  const names = ", "  // ── Les articles ─"], ["  function look(", "  // Les deux semaines d'un graphique"], ["  const NUMBERS = ", "  // Une entrée de « read-articles »"],
  ["  const isRead = ", "\n  // "], ["  const nameOf = ", "  function Subjects("], ["  function scaleOf(", "  function Days("], ["  const VERSION = ", "  // Une ligne s'ouvre"],
], ["look", "sentence", "headline", "isRead", "range", "scaleOf", "latest", "nameOf"], { sectionName: ARTICLES.sectionName, publishedAt: (a) => ARTICLES.publishedAt(a, NOW) });
let id = 0;
const arrived = (counts) => Object.entries(counts).flatMap(([d, k]) => Array.from({ length: k }, () => ({ id: ++id, fetch_date: "2026-12-" + d })));
const said = (counts, monday = "2026-12-21", today = "2026-12-22") => W.sentence(W.look(arrived(counts), day(monday), today)).join(". ");

check("un mardi se compare aux deux mêmes jours de la semaine d'avant",
  said({ 21: 30, 22: 20, 14: 25, 15: 10, 16: 90 }), "50 articles depuis lundi, 15 de plus qu'au même point la semaine d'avant");
check("rien encore aujourd'hui : le même point est hier soir",
  said({ 21: 30, 14: 25, 15: 40 }), "30 articles lundi, 5 de plus que le lundi d'avant");
check("autant n'est ni plus ni moins", said({ 21: 30, 22: 5, 14: 25, 15: 10 }), "35 articles depuis lundi, autant qu'au même point la semaine d'avant");
check("le lundi d'avant était vide : aucun écart n'est annoncé",
  said({ 21: 30, 22: 20, 15: 10 }), "50 articles depuis lundi. Rien n'est arrivé le lundi de la semaine d'avant");
check("un jour vide de chaque côté : chacun est rendu à sa semaine",
  said({ 21: 30, 23: 12, 15: 25, 16: 20 }, "2026-12-21", "2026-12-23"), "42 articles depuis lundi. Rien n'est arrivé mardi, ni le lundi de la semaine d'avant");
check("un jour reçu d'un seul côté est mis à part",
  said({ 21: 30, 22: 20, 23: 10, 14: 25, 16: 15 }, "2026-12-21", "2026-12-23"), "60 articles depuis lundi. Sans compter mardi, autant qu'au même point la semaine d'avant");
check("une semaine finie se compare en entier, même avec un jour sans rien",
  said({ 15: 60, 16: 40, "07": 20, "08": 50 }, "2026-12-14"), "100 articles du 14 au 20 décembre, 30 de plus que la semaine précédente");
const week = (from, ...counts) => Object.fromEntries(counts.map((k, i) => [String(from + i).padStart(2, "0"), k]));
check("une panne de plusieurs jours n'est pas une baisse : la semaine finie ne se compare plus, et dit les jours perdus",
  [said({ ...week(7, 50, 50, 50, 50, 50, 50, 23), ...week(14, 45, 35) }, "2026-12-14"), said({ ...week(7, 50, 0, 0, 50, 50, 50, 23), ...week(14, 45, 35, 40, 40, 40, 5, 5) }, "2026-12-14"),
    said({ ...week(7, 0, 0, 0, 0, 0, 0, 0), ...week(14, 45, 35, 40, 40, 40, 5, 5) }, "2026-12-14")],
  ["80 articles du 14 au 20 décembre. Rien n'est arrivé de mercredi à dimanche", "210 articles du 14 au 20 décembre. Rien n'est arrivé mardi et mercredi de la semaine précédente", "210 articles du 14 au 20 décembre. La semaine précédente, rien n'était arrivé"]);
check("deux jours manqués ensemble des deux côtés se comparent",
  said({ ...week(7, 50, 50, 50, 50, 50, 0, 0), ...week(14, 45, 35, 40, 40, 40, 0, 0) }, "2026-12-14"), "200 articles du 14 au 20 décembre, 50 de moins que la semaine précédente");
check("une semaine finie, face à rien", said({ 15: 60 }, "2026-12-14"), "60 articles du 14 au 20 décembre. La semaine précédente, rien n'était arrivé");

// Tous les jours vides possibles, des deux côtés, d'un lundi à un dimanche, puis
// une semaine finie : chaque semaine nomme les siens, tous, et rien qu'eux.
{
  const DAYS = ["lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi", "dimanche"], wrong = [];
  const listed = (text) => { const m = /de (\S+) à (\S+)/.exec(text); return m ? DAYS.slice(DAYS.indexOf(m[1]), DAYS.indexOf(m[2]) + 1) : DAYS.filter((d) => text.includes(d)); };
  const two = (d) => String(d).padStart(2, "0"), day7 = (first, bits, k) => Object.fromEntries(DAYS.map((_, i) => [two(first + i), bits & (1 << i) ? k : 0]));
  const among = (bits, upto) => DAYS.filter((_, i) => i <= upto && bits & (1 << i));
  // « Rien n'est arrivé mardi, ni le lundi de la semaine d'avant » : [["mardi"], ["lundi"]]
  const told = (more, which) => [false, true].map((before) => String(more).split(", ni ").filter((part) => part.endsWith(` de la semaine ${which}`) === before).flatMap(listed));
  const right = (more, which, ...empty) => /^Rien n'est arrivé /.test(more) && JSON.stringify(told(more, which)) === JSON.stringify(empty);
  let played = 0;
  for (let last = 0; last < 7; last++) for (let n = 1; n < 2 << last; n++) for (let was = 0; was < 2 << last; was++) {
    const upto = n & (1 << last) ? last : last - 1, odd = among(n ^ was, upto), both = among(n & was, upto).length;
    const [, more] = W.sentence(W.look(arrived({ ...day7(14, was, 1), ...day7(21, n, 2) }), day("2026-12-21"), "2026-12-" + (21 + last)));
    const ok = !odd.length ? more === undefined
      : both > 1 ? more === `Sans compter ${odd.join(", ").replace(/, (\S+)$/, " et $1")}, ${both} de plus qu'au même point la semaine d'avant`
      : right(more, "d'avant", among(~n, upto), among(~was, upto));
    played++; if (!ok) wrong.push(`${DAYS[last]} ${n}/${was} : ${more}`);
  }
  check(`une semaine en cours : ${played} combinaisons de jours vides, chacun rendu à sa semaine`, wrong.slice(0, 3), []);
  wrong.length = 0;
  for (let n = 1; n < 128; n++) for (let was = 1; was < 128; was++) {
    const lost = [n & ~was, was & ~n].some((only) => only & (only >> 1));   // deux jours de suite d'un seul côté
    const [, more] = W.sentence(W.look(arrived({ ...day7(7, was, 1), ...day7(14, n, 2) }), day("2026-12-14"), "2026-12-22"));
    if (lost ? !right(more, "précédente", among(~n, 6), among(~was, 6)) : more !== undefined) wrong.push(`${n}/${was} : ${more}`);
  }
  check("une semaine finie : deux jours perdus de suite, et chaque semaine dit les siens", wrong.slice(0, 3), []);
}

check("Ma semaine rouverte : les listes dépliées, les sujets ouverts et la semaine choisie (UI.useKept)",
  [...fs.readFileSync(path.join(ROOT, "cockpit", "panel-week.jsx"), "utf8").matchAll(/useKept\(([^,]+), /g)].map((m) => m[1]), ["name", "s.key", '"week.which"']);

const top = (counts, total) => W.headline(Object.entries(counts).map(([key, k]) => ({ name: SECTIONS[key] || key, n: k })), total);
check("une fraction juste, une fraction approchée, un compte au-delà de cinq",
  [top({ papers: 20, energy: 12 }, 80), top({ energy: 61, papers: 51 }, 323), top({ claude: 26, energy: 20 }, 100), top({ agents: 12, biz: 9 }, 80)],
  ["Un article sur quatre parle de recherche", "Près d'un article sur cinq parle d'énergie", "Plus d'un article sur quatre parle de Claude", "12 articles sur 80 parlent d'agents"]);
check("deux sujets à égalité, ou aucun sujet connu", [top({ energy: 9, agents: 9, biz: 2 }, 20), top({ Autres: 3 }, 3), top({ Analyses: 9, papers: 5 }, 20)], ["Énergie et agents à égalité", "3 articles sans sujet connu", "Un article sur quatre parle de recherche"]);
check("un magazine rangé avec la CNIL par la collecte n'est pas de la régulation", [W.nameOf({ source: "MIT Tech Review", section: "reg" }), W.nameOf({ source: "CNIL", section: "reg" }), W.nameOf({ source: "X", section: "?" })], ["Analyses", "Régulation", "Autres"]);
check("l'échelle des jours : un jour hors norme de la semaine d'avant en sort, le plus haut de cette semaine jamais",
  [W.scaleOf([32, 48], [0, 113, 57, 46]), W.scaleOf([32, 48], [0, 80, 57]), W.scaleOf([32, 113], [0, 57]), W.scaleOf([0, 0], [0, 0])], [57, 80, 113, 1]);
check("dans un sujet : les derniers parus d'abord, les numéros de version à la fin",
  W.latest([["v2.1.0", "22"], ["Un ancien", "20"], ["Claude Code v2.1.0", "21"], ["Un récent, sans date de parution"]].map(([title, d]) => ({ title, fetch_date: "2026-12-21", date_published: d ? `2026-12-${d}` : null }))).map((a) => a.title),
  ["Un récent, sans date de parution", "Un ancien", "v2.1.0", "Claude Code v2.1.0"]);
check("une date que la source met dans le futur ne passe pas devant", W.latest([{ title: "Hier", fetch_date: "2026-12-21", date_published: "2026-12-21" }, { title: "En janvier", fetch_date: "2026-12-20", date_published: "2027-01-27" }]).map((a) => a.title), ["Hier", "En janvier"]);
check("un article passé dans la Revue n'est pas lu", [W.isRead({ ts: 1 }), W.isRead({ ts: 1, action: "skip" }), W.isRead(undefined)], [true, false, false]);

// ── Historique ───────────────────────────────────────────────
const NONE = { state: "none", points: [], picks: [] }, asked = [];
let wish = null;   // le jour qu'un autre onglet a laissé
const H = load("panel-history.jsx", [
  ["  const two = ", "  const weekNo = "], ["  function pointOf(", "  // La synthèse archivée"], ["  const tells = ", "  // ── Recherche dans les archives"], ["  const { fold, understand", "  const answers = "],
  ["  async function readAll(", "  function useArchive("], ["  const WANTED_KEY = ", "  function PanelHistory("],
], ["buildDays", "weekSignals", "finder", "pointOf", "readAll", "wantedDay", "clearing"], { SPAN: 60, PAGE: 1000, readArticles: async () => [], localStorage: { getItem: () => wish },
  window: { searchWords: SEARCH, sb: { query: async (table, params) => { asked.push([table, /gte\.([\d-]+)/.exec(params)[1]]); } } }, readBrief: (row) => (row ? row.read : NONE), tidy: (s) => String(s || ""), told: (s) => String(s || ""), nameOf: (a) => a.title, releaseOf: (a) => /^v?\d+\.\d+/.test(a.title) });
const brief = (iso, ...titles) => ({ date: iso, read: { state: "ok", points: [], macro: "Une synthèse", picks: titles.map((title) => ({ title })) } });
const articles = arrived({ 22: 4, 21: 30, 20: 8, 19: 9, 18: 10, 17: 9 });
const days = H.buildDays({ articles, briefs: [brief("2026-12-21", "Le même", "Un autre"), brief("2026-12-20", "Le même")], since: "2026-12-16" }, day("2026-12-22"));

check("soixante jours, aujourd'hui d'abord", [days.length, days[0].iso, days[59].iso], [60, "2026-12-22", "2026-10-24"]);
check("un jour pas encore lu n'est pas un jour à zéro", [days[5].count, days[6].count, days[7].count], [9, 0, null]);
check("un jour vide n'est ni calme ni chargé", [days[1].level, days[6].level, days[7].level], ["pic", null, null]);
check("un article retenu deux jours de suite ne nomme que le premier", [days[2].title, days[1].title], ["Le même", "Un autre"]);
check("un jour sans synthèse dit pourquoi", [days[0].lack, days[1].lack, days[3].lack, days[6].lack],
  ["La synthèse n'est pas encore écrite", null, "Pas de synthèse ce jour-là", "Rien d'arrivé ce jour-là"]);
check("aucune synthèse lue : on ne prétend pas qu'il n'y en a pas",
  H.buildDays({ articles, briefs: [], since: "2026-12-16" }, day("2026-12-22"))[3].lack, "La synthèse n'a pas pu être lue");
const nameless = (briefs, ...rows) => H.buildDays({ articles: rows.map(([section, title], k) => ({ id: k, section, title, source: "S", fetch_date: "2026-12-21" })), briefs, since: "2026-12-16" }, day("2026-12-22"))[1].title;
check("sans synthèse, un jour porte son premier article, dans l'ordre des sujets",
  [nameless([], ["energy", "Un réseau"], ["claude", "Un modèle"]), nameless([], ["claude", "v2.1.0"], ["energy", "Un réseau"]), nameless([], ["claude", "v2.1.0"])], ["Un modèle", "Un réseau", "v2.1.0"]);
check("un numéro de version ou un titre coupé ne nomme pas un jour s'il y a mieux",
  [nameless([brief("2026-12-21", "v2.1.0", "Un titre coup…", "Un vrai titre")]), nameless([brief("2026-12-21", "v2.1.0")])], ["Un vrai titre", "v2.1.0"]);
check("un point de synthèse retrouve l'intitulé pris dans son texte, et lui seul",
  [["", "Offre de Claude : trois formules"], ["", "Une phrase. Puis : autre chose"], ["Déjà", "Là : inchangé"], ["", "À 10:30, tout est prêt"]].map(([lead, text]) => { const p = H.pointOf({ lead, text }); return [p.lead, p.text]; }),
  [["Offre de Claude", "trois formules"], ["", "Une phrase. Puis : autre chose"], ["Déjà", "Là : inchangé"], ["", "À 10:30, tout est prêt"]]);

check("sinon, le début de la phrase qui dit le sujet se lit en gras", [H.pointOf({ text: "Offre de Claude, trois formules", head: "Offre de Claude" }).head, H.pointOf({ text: "Offre de Claude : trois", head: "Offre de Claude" }).head], ["Offre de Claude", undefined]);

const signals = [["Agents", "2026-12-14", 29], ["RAG", "2026-12-14", 4], ["Agents", "2026-12-07", 23], ["Agents", "2026-12-21", 2]].map(([term, week_start, mention_count]) => ({ term, week_start, mention_count }));
const weekly = (i, rows = signals) => { const w = H.weekSignals(rows, days[i], "2026-12-21"); return [w.running, w.list.map((s) => [s.name, s.count, s.delta])]; };
check("une semaine finie dit l'écart avec celle d'avant", weekly(3), [false, [["Agents", 29, 6], ["RAG", 4, 4]]]);
check("la semaine en cours ne le dit pas", weekly(0), [true, [["Agents", 2, null]]]);
check("sans semaine d'avant connue, aucun écart inventé", weekly(3, signals.slice(0, 2)), [false, [["Agents", 29, null], ["RAG", 4, null]]]);
check("une ligne abîmée n'arrête rien", weekly(0, [null, { week_start: "2026-12-21" }, ...signals]), [true, [["Agents", 2, null]]]);

// ── Recherche dans l'Historique (comprise par lib/search-words.js) ──
const inHistory = (q, text) => { const f = H.finder(q); return !!f && f.test(text); };
check("l'Historique cherche comme la Recherche : mots courts, accents, équivalents anglais", [["rag", "Cold storage"], ["energie", "L'ÉNERGIE"], ["régulation de l'IA", "AI regulation"], ["« claude agent »", "agent Claude"]].map(([q, text]) => inHistory(q, text)), [false, true, true, false]);
check("un mot pas encore fini répond déjà", [inHistory("mis", "Mistral"), inHistory("ia", "IAM roles")], [true, false]);
check("une lettre ne lance pas de recherche", H.finder("a "), null);

const days7 = (k) => new Map(Array.from({ length: k }, (_, i) => [i, {}]));   // les jours qui répondent au mot
const erase = (hits, list) => { const { label, part, none } = H.clearing("mot", hits, list); return [label, Object.keys(part).join(), list.length ? null : none]; };
check("« Effacer la recherche » n'efface qu'elle : les puces restent", [erase(days7(3), [1]), erase(days7(0), [])],
  [["Effacer la recherche", "query", null], ["Effacer la recherche", "query", "Aucun jour pour «\u00a0mot\u00a0»"]]);
check("la puce seule vide la liste, ou elle est seule : le bouton efface les filtres", [erase(days7(3), []), erase(null, [1]), erase(null, [])],
  [["Effacer les filtres", "levels,pin,note", "Aucun jour avec ces filtres"], ["Effacer les filtres", "levels,pin,note", null], ["Effacer les filtres", "levels,pin,note", "Aucun jour avec ces filtres"]]);
check("un jour demandé par Ma semaine s'ouvre, autre chose non", ["2026-12-14", "2026-12", null].map((v) => { wish = v; return H.wantedDay(); }), ["2026-12-14", null, null]);
await H.readAll("2026-10-24", "2026-12-22");
check("les signaux se lisent depuis le lundi de la première semaine, les synthèses depuis le premier jour", asked, [["daily_briefs", "2026-10-24"], ["signal_tracking", "2026-10-19"]]);

console.log(failures ? `\n${failures} test(s) en échec` : "\nTous les tests passent");
process.exit(failures ? 1 : 0);
