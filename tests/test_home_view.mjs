// Tests des builders du Brief (cockpit/lib/data-loader.js) et du poste de
// pilotage, plus un garde-fou textuel sur cockpit/home.jsx.
//
// Raison d'etre : un pipeline en panne ne vide pas sa table, il cesse de
// l'ecrire, et un pipeline en retard ecrit l'apres-midi ce que l'ecran
// promettait pour 06:00. Les jeux d'essai suivent la FORME REELLE de la base
// (brief sans h1/h2 avec sa liste « user-list », signal_tracking sans
// colonnes history/delta/category, brief en erreur Gemini, matin sans
// article du jour) : les anciens jeux portaient des colonnes inexistantes et
// laissaient passer chacun de ces defauts.
//
// La regle verrouillee : AUCUNE formulation temporelle ecrite en dur dans le
// rendu. Elle se derive de la date portee par la donnee ou n'est pas affichee.
//
// Les instants de reference sont construits en heure LOCALE (midi) : les
// libelles « hier », « d'hier » se comptent dans le jour du lecteur, et le
// test passe quel que soit le fuseau de la machine.
//
// Run: node tests/test_home_view.mjs
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const require = createRequire(import.meta.url);

// data-loader.js est un script navigateur (IIFE qui pose window.cockpitDataLoader).
// Deux bouchons suffisent a le charger sous node : `window` pour recuperer
// l'API, `DOMParser` pour stripHtml(). Le bouchon DOM reste volontairement
// naif : aucun test ici ne juge la qualite du strip HTML.
globalThis.window = {};
globalThis.DOMParser = class {
  parseFromString(raw) {
    return { body: { textContent: String(raw).replace(/<[^>]*>/g, " ") } };
  }
};
require(path.join(ROOT, "cockpit", "lib", "data-loader.js"));
// La carte « Ce soir » passe par les fonctions de l'onglet Mediatheque.
require(path.join(ROOT, "cockpit", "lib", "mediatheque-view.js"));
const DL = globalThis.window.cockpitDataLoader;

const HOME = fs.readFileSync(path.join(ROOT, "cockpit", "home.jsx"), "utf8");
// Le garde-fou textuel porte sur ce qui est RENDU, pas sur ce qui est
// commente : les commentaires citent volontairement les formulations
// supprimees pour expliquer pourquoi elles l'ont ete.
const HOME_CODE = HOME
  .replace(/\/\*[\s\S]*?\*\//g, " ")
  .split("\n").filter(l => !/^\s*\/\//.test(l)).join("\n");

let failures = 0;
function check(name, got, expected) {
  const ok = JSON.stringify(got) === JSON.stringify(expected);
  if (!ok) { failures++; console.log(`FAIL ${name}\n  expected: ${JSON.stringify(expected)}\n  got:      ${JSON.stringify(got)}`); }
  else console.log(`ok   ${name}`);
}
function checkTrue(name, ok, detail) {
  if (ok) { console.log(`ok   ${name}`); return; }
  failures++;
  console.log(`FAIL ${name}${detail ? "\n  " + detail : ""}`);
}

const H = 3600000, D = 86400000;
const p2 = (n) => String(n).padStart(2, "0");
const localIso = (t) => { const d = new Date(t); return `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`; };
// Mardi 24 novembre 2026, midi heure locale. Le lundi de la semaine est le 23.
const NOW = new Date(2026, 10, 24, 12, 0).getTime();
const TODAY = localIso(NOW), YESTERDAY = localIso(NOW - D), DAY_MINUS_4 = localIso(NOW - 4 * D);
const MORNING = new Date(2026, 10, 24, 9, 0).getTime();
const EVENING = new Date(2026, 10, 24, 19, 0).getTime();

// Brief a la forme reelle : pas de h1/h2, un paragraphe « macro-text » de plus
// de 420 caracteres, puis la liste « Ce qui change pour toi », en Markdown.
const LONG_PARA = "La journee du jour met en lumiere une acceleration notable de l'industrialisation de l'IA. "
  + "Les infrastructures de donnees et leur consommation deviennent une preoccupation majeure. ".repeat(6)
  + "Phrase finale qui ne doit jamais etre coupee.";
const briefHtml = (para) => `<div class="macro-block">\n<p class="macro-text">${para}</p>\n</div>\n\n`
  + `<div class="user-block">\n<div class="user-title">Ce qui change pour toi aujourd'hui</div>\n<ul class="user-list">\n`
  + `<li>**Nouvelle capacite des agents :** Un outil d'exemple ameliore l'integration du code.</li>\n`
  + `<li>**Gouvernance :** Les regles avancent, avec **un mot en gras** au milieu.</li>\n`
  + `<li>Un point sans chapeau.</li>\n</ul>\n</div>\n\n<div class="top5-label">Top 5 incontournables du jour</div>\n`
  + `<div class="top-card"><p class="top-desc">Ne doit pas entrer dans la synthese.</p></div>`;
const briefRow = (date, para) => ({ date, brief_html: briefHtml(para || LONG_PARA), article_count: 67, created_at: date + "T15:04:00Z" });
const ERROR_ROW = (date) => ({ date, brief_html: "<p>Erreur de génération : 503 UNAVAILABLE. {'error': {'code': 503}}</p>", article_count: 70, created_at: date + "T15:21:00Z" });

// ── loadDailyBrief : la derniere ligne VALIDE, et les rates plus recents ──
{
  let asked = null;
  globalThis.window.sb = { query: async (t, s) => { asked = [t, s]; return [briefRow("2026-11-20")]; } };
  const row = await DL.loadDailyBrief();
  check("loadDailyBrief interroge daily_briefs", asked && asked[0], "daily_briefs");
  check("loadDailyBrief lit plusieurs lignes pour sauter un rate", /limit=5/.test(asked[1]), true);
  check("loadDailyBrief remonte la date", row && row.date, "2026-11-20");
  check("loadDailyBrief remonte article_count", row && row.article_count, 67);
  check("une ligne valide => pas de failed_dates", row && row.failed_dates, undefined);

  globalThis.window.sb = { query: async () => [ERROR_ROW(TODAY), briefRow(YESTERDAY)] };
  const skipped = await DL.loadDailyBrief();
  check("brief en erreur => le dernier brief valide est servi", skipped && skipped.date, YESTERDAY);
  check("brief en erreur => sa date est notee", skipped && skipped.failed_dates, [TODAY]);

  globalThis.window.sb = { query: async () => [ERROR_ROW(TODAY), ERROR_ROW(YESTERDAY)] };
  const none = await DL.loadDailyBrief();
  check("que des rates => all_failed", none && none.all_failed, true);
  check("que des rates => aucun HTML d'erreur ne remonte", none && none.brief_html, "");

  globalThis.window.sb = { query: async () => [] };
  check("table vide => null", await DL.loadDailyBrief(), null);
  check("isBriefError reconnait le message Gemini", DL.isBriefError(ERROR_ROW(TODAY).brief_html), true);
  check("isBriefError laisse passer un vrai brief", DL.isBriefError(briefHtml("Texte.")), false);
}

// ── Matin sans article du jour : la derniere journee disponible ──
{
  const calls = [];
  globalThis.window.sb = { query: async (t, s) => {
    calls.push(s);
    if (/fetch_date=eq\./.test(s)) return [];
    return [
      { id: "y1", fetch_date: "2026-11-23", title: "A" }, { id: "y2", fetch_date: "2026-11-23", title: "B" },
      { id: "o1", fetch_date: "2026-11-22", title: "C" },
    ];
  } };
  const rows = await DL.loadArticlesToday();
  check("articles : rien aujourd'hui => la veille seulement", rows.map(a => a.id), ["y1", "y2"]);
  checkTrue("articles : 2e requete bornee avant aujourd'hui", calls.length === 2 && /fetch_date=lt\./.test(calls[1]), calls.join(" | "));

  let pickQs = null;
  globalThis.window.sb = { query: async (t, s) => { pickQs = s; return [
    { pick_date: "2026-11-23", rank: 1, articles: { id: "y1" } },
    { pick_date: "2026-11-23", rank: 2, articles: { id: "y2" } },
    { pick_date: "2026-11-22", rank: 1, articles: { id: "o1" } },
  ]; } };
  const picks = await DL.loadDailyPicks();
  check("picks : seule la sélection la plus récente", picks.map(p => p.articles.id), ["y1", "y2"]);
  checkTrue("picks : fenetre de deux jours, tri decroissant", /pick_date=gte\./.test(pickQs) && /order=pick_date\.desc/.test(pickQs), pickQs);

  const sel = DL.buildSelection(picks, MORNING);
  check("selection d'hier le matin => libelle date", sel.label, "Sélection d'hier");
  check("selection d'hier le matin => la nouvelle arrive", sel.note, "la nouvelle arrive dans la journée");
  check("selection d'hier le soir => constat, pas promesse", DL.buildSelection(picks, EVENING).note, "celle du jour n'est pas encore arrivée");
  const today = DL.buildSelection([{ pick_date: TODAY, rank: 1, articles: { id: "t1" } }], EVENING);
  check("selection du jour => libelle", today.label, "Sélection du jour");
  check("selection du jour => pas de note", today.note, null);
  check("aucune selection => picked false", DL.buildSelection([], MORNING).picked, false);

  const top = DL.buildTop(rows, picks);
  check("top : la selection d'hier, datee carte par carte", top.map(t => [t._id, t.picked, t.pick_date]), [["y1", true, "2026-11-23"], ["y2", true, "2026-11-23"]]);
  const fallback = DL.buildTop(rows, []);
  check("top sans selection : derniers articles, sans score", fallback.map(t => [t._id, t.picked]), [["y1", false], ["y2", false]]);
}

// ── buildMacro : hero fidele au brief genere ─────────────────
{
  const fresh = DL.buildMacro([{ id: "a" }], briefRow(TODAY), NOW);
  check("brief du jour => aucun ecart", fresh.stale_days, 0);
  check("brief du jour => pas de dateline", fresh.dateline, null);
  check("brief du jour => chapeau", fresh.kicker, "Synthèse du jour");
  check("sans h1/h2 => titre = date du brief", fresh.title, "Mardi 24 novembre");
  check("paragraphe entier, jamais coupe a 420", fresh.body, LONG_PARA);
  checkTrue("le paragraphe depasse bien 420 caracteres", fresh.body.length > 420, String(fresh.body.length));
  check("liste « Ce qui change » lue, chapeaux en gras separes", fresh.points, [
    { lead: "Nouvelle capacite des agents", text: "Un outil d'exemple ameliore l'integration du code." },
    { lead: "Gouvernance", text: "Les regles avancent, avec un mot en gras au milieu." },
    { lead: null, text: "Un point sans chapeau." },
  ]);
  check("titre de liste repris du brief du jour", fresh.points_title, "Ce qui change pour toi aujourd'hui");
  check("compteur = article_count du brief", fresh.articles_summarized, 67);
  check("temps de lecture calcule sur le texte reel", fresh.reading_time, "1 min");
  checkTrue("le Top 5 du brief n'entre pas dans la synthese", !/Ne doit pas/.test(fresh.body), fresh.body);

  const longer = DL.buildMacro([], briefRow(TODAY, "mot ".repeat(700).trim()), NOW);
  check("temps de lecture : 700 mots + liste => 3 min", longer.reading_time, "3 min");

  const hier = DL.buildMacro([], briefRow(YESTERDAY), NOW);
  check("brief d'hier => dateline", hier.dateline, "Brief d'hier");
  check("brief d'hier => le chapeau porte la date", hier.kicker, "Brief d'hier");
  check("brief d'hier => « aujourd'hui » retire de la liste", hier.points_title, "Ce qui change pour toi");

  const old = DL.buildMacro([], briefRow(DAY_MINUS_4), NOW);
  check("brief de 4 jours => dateline explicite", old.dateline, "Brief du vendredi 20 novembre");
  check("brief de 4 jours => ecart", old.stale_days, 4);

  const skipped = DL.buildMacro([], Object.assign(briefRow(YESTERDAY), { failed_dates: [TODAY] }), NOW);
  check("rate saute => l'ecran le dit", skipped.failed_note, "le brief du mardi 24 novembre a échoué");
  check("rate saute => le contenu reste celui du dernier valide", skipped.body, LONG_PARA);

  const errDirect = DL.buildMacro([{ id: "a" }], ERROR_ROW(TODAY), NOW);
  checkTrue("un brief en erreur n'est jamais affiche comme synthese", !/Erreur de g/.test(errDirect.body + errDirect.title), errDirect.body);
  const allFailed = DL.buildMacro([], { date: TODAY, brief_html: "", all_failed: true, failed_dates: [TODAY, YESTERDAY] }, NOW);
  check("que des rates => titre explicite", allFailed.title, "Synthèse indisponible");

  const none = DL.buildMacro([], null, NOW);
  check("aucun brief => etat vide", none.title, "Pas encore de synthèse");
  check("aucun brief => pas de dateline", none.dateline, null);
  check("aucun brief => pas d'ecart", none.stale_days, null);
  checkTrue("aucun brief => plus de promesse 06:00", !/06:00/.test(none.body), none.body);
}

// ── buildStats : plus de « Prochain brief : demain 06:00 » ───
{
  const sigRows = [
    { term: "a", week_start: "2026-11-23", trend: "new" },
    { term: "b", week_start: "2026-11-23", trend: "stable" },
    { term: "a", week_start: "2026-11-16", trend: "rising" },
    { term: "c", week_start: "2026-11-16", trend: "rising" },
  ];
  const created = new Date(2026, 10, 24, 10, 4).getTime();
  const s = DL.buildStats([{ id: "y1", fetch_date: YESTERDAY }], sigRows, { date: TODAY, created_at: new Date(created).toISOString() }, NOW);
  check("articles de la veille => libelle date", s.articles_label, "articles d'hier non lus");
  check("signaux en hausse comptes sur la derniere semaine seulement", s.signals_rising, 1);
  check("heure reelle d'arrivee du brief", s.brief_received, "aujourd'hui à 10:04");
  checkTrue("plus aucune promesse d'horaire", !JSON.stringify(s).includes("06:00"), JSON.stringify(s));
  check("aucun brief => constat", DL.buildStats([], [], null, NOW).brief_received, "aucun");
}

// ── buildSignals : semaine courante, historique et delta reels ──
// signal_tracking n'a QUE term, week_start, mention_count, sources, trend.
{
  const rows = [
    { term: "Agents", week_start: "2026-11-23", mention_count: 8, trend: "declining" },
    { term: "Agents", week_start: "2026-11-16", mention_count: 25, trend: "stable" },
    { term: "Agents", week_start: "2026-11-02", mention_count: 30, trend: "rising" },
    { term: "MCP", week_start: "2026-11-23", mention_count: 2, trend: "new" },
    { term: "RAG", week_start: "2026-11-23", mention_count: 5, trend: "rising" },
    { term: "RAG", week_start: "2026-11-16", mention_count: 3, trend: "stable" },
    { term: "Ancien", week_start: "2026-10-05", mention_count: 40, trend: "rising" },
  ];
  const built = DL.buildSignals(rows, NOW);
  check("tri : nouveau, puis en hausse, puis le reste", built.map(s => s.name), ["MCP", "RAG", "Agents"]);
  checkTrue("un terme absent de la semaine n'est pas un signal de la semaine", !built.some(s => s.name === "Ancien"));
  const agents = built.find(s => s.name === "Agents");
  // Lundis du 5 octobre au 23 novembre ; le 9 novembre n'a aucune ligne.
  check("historique hebdomadaire reconstruit sur 8 semaines", agents.history, [0, 0, 0, 0, 30, 0, 25, 8]);
  check("delta reel : semaine N moins N-1", agents.delta, -17);
  check("libelle de semaine derive de la ligne", agents.week_label, "semaine du 23 novembre");
  check("semaine courante => marquee courante et partielle", [agents.current, agents.partial], [true, true]);
  check("plus de categorie inventee", agents.category, undefined);
  const past = DL.buildSignals(rows.filter(r => r.week_start !== "2026-11-23"), NOW);
  check("semaine passee => ni courante ni partielle", [past[0].current, past[0].partial], [false, false]);
  const demo = DL.buildSignals([{ term: "sans-date", mention_count: 3, trend: "stable" }], NOW);
  check("ligne sans week_start => aucun libelle invente", demo[0].week_label, null);
  check("ligne sans week_start => pas d'historique invente", demo[0].history, [3]);

  let qs = null;
  globalThis.window.sb = { query: async (t, s) => { qs = s; return []; } };
  await DL.loadSignals();
  checkTrue("loadSignals lit une fenetre de semaines, pas un top 60", /week_start=gte\./.test(qs) && !/limit=60\b/.test(qs), qs);
}

// ── buildSignalsWeek : l'en-tete de section ──────────────────
{
  const W = Date.parse("2026-08-21T09:00:00Z");
  const current = DL.buildSignalsWeek([{ term: "a", week_start: "2026-08-17" }], W);
  check("semaine courante => numero derive", current.week, "S34");
  check("semaine courante => present", current.verb, "Ce qui émerge");
  check("semaine courante => adverbe autorise car source", current.when, "cette semaine");
  const old = DL.buildSignalsWeek([{ term: "a", week_start: "2026-08-10" }], W);
  check("semaine passee => imparfait", old.verb, "Ce qui émergeait");
  check("semaine passee => date explicite", old.when, "semaine du 10 août");
  const empty = DL.buildSignalsWeek([], W);
  check("aucun signal => pas de numero", empty.week, null);
}

// ── buildMorningCard ─────────────────────────────────────────
{
  const signals = DL.buildSignals([{ term: "agents", mention_count: 12, trend: "rising", week_start: "2026-11-16" }], NOW);
  const items = DL.buildMorningCard({
    top: [{ title: "Un article", source: "Src", section: "IA", _url: "https://example.org/a" }],
    signals,
    radar: { next_gap: { axis: "Agents & outils", reason: "Score bas" } },
  });
  check("morning card : l'article puis le signal, rien d'autre", items.map(i => i.kind), ["article", "signal"]);
  check("raison du signal datee par sa semaine", items[1].reason, "12 mentions, semaine du 16 novembre");
}

// ── computeStreak : jours civils locaux ───────────────────────
{
  const store = {};
  globalThis.localStorage = { getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); } };
  const at = (dayOffset, h, m) => { const d = new Date(NOW); return new Date(d.getFullYear(), d.getMonth(), d.getDate() + dayOffset, h, m).getTime(); };
  store["read-articles"] = JSON.stringify({ a: { ts: at(0, 0, 30) }, b: { ts: at(-1, 23, 0) }, c: { ts: at(-3, 12, 0) } });
  check("lecture a 00:30 heure locale => le jour compte", DL.computeStreak(NOW), 2);
  store["read-articles"] = JSON.stringify({});
  check("aucune lecture => 0", DL.computeStreak(NOW), 0);
  delete globalThis.localStorage;
}

// ── Poste de pilotage : chaine ───────────────────────────────
const post = (o) => Object.assign({ creator_post_readings: [], creator_public_readings: [], updated_at: new Date(NOW - H).toISOString() }, o);
const iso = (t) => new Date(t).toISOString();
const rd = (sent, hours, views) => ({ read_at: iso(sent + hours * H), views });
function channelFixture() {
  const s10 = NOW - 90 * H, s11 = NOW - 66 * H, s12 = NOW - 42 * H, s13 = NOW - 18.5 * H, y13 = NOW - 17 * H;
  return [
    post({ post_id: "p9i", episode: "e9", network: "instagram", status: "error", due_at: iso(NOW - 100 * H), creator_episodes: { number: 9, title: "Neuf" } }),
    post({ post_id: "p10t", episode: "e10", network: "tiktok", status: "sent", due_at: iso(s10), sent_at: iso(s10), creator_episodes: { number: 10, title: "Dix" },
           creator_public_readings: [rd(s10, 12, 300), rd(s10, 30, 500)] }),
    post({ post_id: "p11t", episode: "e11", network: "tiktok", status: "sent", due_at: iso(s11), sent_at: iso(s11), creator_episodes: { number: 11, title: "Onze" },
           creator_post_readings: [rd(s11, 10, 200)], creator_public_readings: [rd(s11, 26, 400)] }),
    post({ post_id: "p11y-old", episode: "e11", network: "youtube", status: "error", due_at: iso(s11), creator_episodes: { number: 11, title: "Onze" } }),
    post({ post_id: "p11y", episode: "e11", network: "youtube", status: "sent", due_at: iso(s11 + H), sent_at: iso(s11 + H), creator_episodes: { number: 11, title: "Onze" } }),
    post({ post_id: "p12t", episode: "e12", network: "tiktok", status: "sent", due_at: iso(s12), sent_at: iso(s12), creator_episodes: { number: 12, title: "Douze" },
           creator_public_readings: [rd(s12, 8, 150), rd(s12, 28, 450)] }),
    post({ post_id: "p12y", episode: "e12", network: "youtube", status: "error", due_at: iso(s12 + 1.5 * H), creator_episodes: { number: 12, title: "Douze" } }),
    post({ post_id: "p13t", episode: "e13", network: "tiktok", status: "sent", due_at: iso(s13), sent_at: iso(s13), creator_episodes: { number: 13, title: "Treize" },
           creator_public_readings: [rd(s13, 6, 100), rd(s13, 18, 160)] }),
    post({ post_id: "p13y", episode: "e13", network: "youtube", status: "sent", due_at: iso(y13), sent_at: iso(y13), creator_episodes: { number: 13, title: "Treize" },
           creator_public_readings: [rd(y13, 13, 0)] }),
    post({ post_id: "p13i", episode: "e13", network: "instagram", status: "missing", due_at: iso(NOW - 13 * H), creator_episodes: { number: 13, title: "Treize" } }),
    post({ post_id: "p14t", episode: "e14", network: "tiktok", status: "scheduled", due_at: iso(NOW + 5.5 * H), creator_episodes: { number: 14, title: "Quatorze" } }),
    post({ post_id: "p15t", episode: "e15", network: "tiktok", status: "scheduled", due_at: iso(NOW + 29.5 * H), creator_episodes: { number: 15, title: "Quinze" } }),
    post({ post_id: "p16t", episode: "e16", network: "tiktok", status: "scheduled", due_at: iso(NOW + 53.5 * H), creator_episodes: { number: 16, title: "Seize" } }),
  ];
}
{
  const view = DL.buildPilotChannel(channelFixture(), NOW);
  check("verdict : le dernier episode publie depuis 12 h", [view.verdict.label, view.verdict.when], ["#13", "hier"]);
  const tt = view.verdict.nets.find(n => n.id === "tiktok");
  check("moins de 24 h : vues a l'instant, fenetre dite", [tt.views, tt.window, tt.partial], [160, "en 19 h", true]);
  check("moins de 24 h : pas de verdict premature", tt.trend, null);
  const yt = view.verdict.nets.find(n => n.id === "youtube");
  check("0 vue constatee 13 h apres => drapeau", yt.zero, true);
  const ig = view.verdict.nets.find(n => n.id === "instagram");
  check("statut d'un post non publie", ig.status_label, "supprimé de Buffer");
  const texts = view.alerts.map(a => a.text);
  checkTrue("alerte : echec de publication recent", texts.includes("#12 sur YouTube : échec de publication"), texts.join(" | "));
  checkTrue("alerte : post supprime", texts.includes("#13 sur Instagram : supprimé de Buffer"), texts.join(" | "));
  checkTrue("alerte : 0 vue", texts.includes("#13 sur YouTube : 0 vue après 13 h"), texts.join(" | "));
  checkTrue("pas d'alerte pour un echec de plus de 3 jours", !texts.some(t => t.startsWith("#9 ")), texts.join(" | "));
  checkTrue("pas d'alerte pour un echec reprogramme puis publie", !texts.some(t => t.startsWith("#11 ")), texts.join(" | "));
  check("stock : episodes programmes", view.queue.episodes, 3);
  check("stock : date du dernier post", view.queue.ahead_days, 2);
  checkTrue("stock court => alerte de programmation", texts.some(t => /il faut programmer la suite/.test(t)), texts.join(" | "));

  // Dix heures plus tard, le J+1 de #13 est mesurable : verdict face aux trois precedents.
  const later = NOW + 10 * H;
  const rows = channelFixture();
  rows.find(p => p.post_id === "p13t").creator_public_readings.push(rd(NOW - 18.5 * H, 30, 300));
  const v2 = DL.buildPilotChannel(rows, later).verdict.nets.find(n => n.id === "tiktok");
  check("J+1 interpole entre deux releves", [v2.views, v2.window], [230, "à J+1"]);
  check("repere : mediane du J+1 des 3 precedents", v2.median, 390);
  check("verdict : nettement sous la mediane", v2.trend, "down");

  check("aucun post => carte masquee", DL.buildPilotChannel([], NOW), null);
  const stale = DL.buildPilotChannel(channelFixture().map(p => Object.assign({}, p, { updated_at: iso(NOW - 50 * H) })), NOW);
  checkTrue("collecte de plus de 36 h => avertissement", stale.alerts.some(a => /les chiffres sont figés/.test(a.text)));
  const series = DL.pilotSeries(post({ sent_at: iso(NOW - 10 * H), creator_post_readings: [rd(NOW - 10 * H, 2, 50)], creator_public_readings: [rd(NOW - 10 * H, 1, 80)] }));
  check("serie : un compteur ne recule jamais", series.map(x => x[1]), [0, 80, 80]);
  const sent = NOW - 30 * H;
  const near = DL.pilotSeries(post({ sent_at: iso(sent), creator_public_readings: [rd(sent, 5, 300), rd(sent, 23, 610)] }));
  check("J+1 : un releve a moins de 2 h vaut le J+1", DL.pilotViewsAt(near, sent + D), { views: 610, partial: false, at: sent + 23 * H });
  const far = DL.pilotSeries(post({ sent_at: iso(sent), creator_public_readings: [rd(sent, 12, 400)] }));
  check("J+1 : un releve a 12 h reste partiel", DL.pilotViewsAt(far, sent + D).partial, true);
  check("sans releve : pas de chiffre invente", DL.pilotViewsAt(DL.pilotSeries(post({ sent_at: iso(sent) })), sent + D), null);
}

// ── Poste de pilotage : Jobs ─────────────────────────────────
{
  const view = DL.buildPilotJobs({ decide: 3, stale: 28, scan: { scan_date: YESTERDAY }, since: NOW - 2 * D, fallback: false }, NOW);
  check("jobs : offres a trancher", view.decide, 3);
  checkTrue("jobs : depuis la derniere visite, datee", /^depuis ta dernière visite, /.test(view.since_label), view.since_label);
  check("jobs : date du dernier scan", view.scan_label, "Dernier scan hier");
  check("jobs : repli 7 jours", DL.buildPilotJobs({ decide: 2, stale: 0, scan: null, fallback: true }, NOW).since_label, "sur 7 jours");
  check("jobs : rien a faire => carte masquee", DL.buildPilotJobs({ decide: 0, stale: 0, scan: { scan_date: TODAY } }, NOW), null);
  check("jobs : comptages en erreur => carte masquee", DL.buildPilotJobs({ decide: null, stale: null, scan: null }, NOW), null);
  check("content-range : total apres la barre", [DL.parseContentRange("0-9/42"), DL.parseContentRange("*/0"), DL.parseContentRange(null)], [42, 0, null]);

  const calls = [];
  globalThis.window.SUPABASE_URL = "https://exemple.supabase.co";
  globalThis.window.sb = {
    freshHeaders: async () => ({ apikey: "k", Authorization: "Bearer t" }),
    fetch: async (url, init) => {
      calls.push([url, init]);
      const n = calls.length;
      return { ok: true, headers: { get: (h) => (h.toLowerCase() === "content-range" ? "*/" + n : null) } };
    },
    query: async () => [{ scan_date: YESTERDAY }],
  };
  const since = Date.now() - 2 * D;
  const raw = await DL.loadPilotJobs(since);
  check("loadPilotJobs : deux comptages sans charger d'offre", calls.map(c => c[1].method), ["HEAD", "HEAD"]);
  check("loadPilotJobs : Prefer count=exact", calls[0][1].headers.Prefer, "count=exact");
  checkTrue("loadPilotJobs : zone « A decider » (statuts new, to_apply et hot, score 7, fenetre)",
    /status=in\.\(new,to_apply,hot\)/.test(calls[0][0]) && /score_total=gte\.7/.test(calls[0][0]) && /first_seen_date=gte\./.test(calls[0][0]), calls[0][0]);
  checkTrue("loadPilotJobs : depuis la derniere visite", calls[0][0].includes("created_at=gt." + new Date(since).toISOString()), calls[0][0]);
  checkTrue("loadPilotJobs : candidatures de plus de 30 jours sans relance", /status=eq\.applied/.test(calls[1][0]) && /last_followup_at\.is\.null/.test(calls[1][0]), calls[1][0]);
  check("loadPilotJobs : forme brute", [raw.decide, raw.stale, raw.scan.scan_date, raw.fallback], [1, 2, YESTERDAY, false]);
  const old = await DL.loadPilotJobs(Date.now() - 30 * D);
  check("loadPilotJobs : visite trop ancienne => fenetre de 7 jours", old.fallback, true);
  delete globalThis.window.SUPABASE_URL;
  const offline = await DL.loadPilotJobs(Date.now() - 3 * D);
  check("loadPilotJobs : sans base (demo), comptages nuls, carte masquee", DL.buildPilotJobs(offline, NOW), null);
}

// ── Poste de pilotage : ce soir ──────────────────────────────
{
  const media = {
    franchises: [
      { id: "f1", media_type: "anime", title_english: "Serie A", added_at: iso(NOW - 40 * D), shelved: false },
      { id: "f2", media_type: "anime", title_english: "Serie B", added_at: iso(NOW - 10 * D), shelved: true },
    ],
    entries: [
      { id: "e1", franchise_id: "f1", in_main_chain: true, kind: "season", season_number: 2, airing_status: "FINISHED", episodes_total: 12, sort_order: 1, runtime_minutes: 24 },
      { id: "e2", franchise_id: "f2", in_main_chain: true, kind: "season", season_number: 1, airing_status: "FINISHED", episodes_total: 12, sort_order: 1, runtime_minutes: 24 },
    ],
    progress: [
      { entry_id: "e1", episodes_watched: 3, updated_at: iso(NOW - D) },
      { entry_id: "e2", episodes_watched: 5, updated_at: iso(NOW - D) },
    ],
  };
  check("ce soir : masque avant 17 h", DL.buildPilotTonight(media, NOW, 60), null);
  const night = DL.buildPilotTonight(media, new Date(2026, 10, 24, 21, 0).getTime(), 60);
  check("ce soir : la reprise de la Mediatheque", night && night.picks.map(p => [p.role, p.title]), [["resume", "Serie A"]]);
  checkTrue("ce soir : episode suivant et duree", night && /ép\. 4 sur 12/.test(night.picks[0].sub) && /24 min/.test(night.picks[0].sub), night && night.picks[0].sub);
  check("ce soir : rien a proposer => carte masquee", DL.buildPilotTonight({ franchises: [], entries: [], progress: [] }, new Date(2026, 10, 24, 21, 0).getTime(), 60), null);
}

// ── Poste de pilotage : agenda des sorties ───────────────────
{
  const t = (days, h, m) => { const d = new Date(NOW); return new Date(d.getFullYear(), d.getMonth(), d.getDate() + days, h || 0, m || 0).getTime(); };
  const src = {
    franchises: [
      { id: "fa", media_type: "anime", title_english: "Anime A", shelved: false },
      { id: "fb", media_type: "anime", title_english: "Anime B", shelved: false },
      { id: "fs", media_type: "anime", title_english: "Rangee", shelved: true },
      { id: "fm", media_type: "manga", title_english: "Manga M", shelved: false },
      { id: "ft", media_type: "tv", title_english: "Serie T", shelved: false },
    ],
    entries: [
      { id: "a2", franchise_id: "fa", kind: "season", season_number: 2, airing_status: "RELEASING", next_episode_number: 6, next_episode_airing_at: iso(t(1, 18, 30)), source: "anilist" },
      { id: "b1", franchise_id: "fb", kind: "season", season_number: 1, airing_status: "NOT_YET_RELEASED", start_date: localIso(t(20)), source: "anilist" },
      { id: "b2", franchise_id: "fb", kind: "season", season_number: 2, airing_status: "NOT_YET_RELEASED", start_date: "2027-01-01", source: "anilist" },
      { id: "s1", franchise_id: "fs", kind: "season", season_number: 1, airing_status: "RELEASING", next_episode_number: 2, next_episode_airing_at: iso(t(2, 20)), source: "anilist" },
      { id: "m1", franchise_id: "fm", kind: "manga", airing_status: "RELEASING", next_episode_airing_at: iso(t(3)), source: "anilist" },
      { id: "t1", franchise_id: "ft", kind: "season", season_number: 3, airing_status: "RETURNING", source: "tmdb" },
    ],
    mediaReleases: [
      { id: "r1", franchise_id: "fb", entry_id: "b1", event_type: "date_announced", title: "Date annoncée : Anime B", event_date: localIso(t(20)) },
      { id: "r2", franchise_id: "fb", entry_id: "b2", event_type: "new_entry", title: "Nouvelle saison : Anime B", event_date: "2027-04-01" },
      { id: "r3", franchise_id: "ft", entry_id: "t1", event_type: "new_entry", title: "Nouvelle saison : Serie T", event_date: "2027-01-01" },
    ],
    gameReleases: [
      { id: "g1", title_id: "gt1", event_type: "announced", title: "Jeu Precis", event_date: localIso(t(40)), game_titles: { name: "Jeu Precis", release_precision: "day" }, game_franchises: { watched: true } },
      { id: "g2", title_id: "gt2", event_type: "announced", title: "Jeu Flou", event_date: localIso(t(41)), game_titles: { name: "Jeu Flou", release_precision: "year" }, game_franchises: { watched: true } },
      { id: "g3", title_id: "gt3", event_type: "date_announced", title: "Jeu Lache", event_date: localIso(t(42)), game_titles: { name: "Jeu Lache", release_precision: "day" }, game_franchises: { watched: false } },
      { id: "g4", title_id: "gt4", event_type: "released", title: "Jeu Sorti", event_date: localIso(t(1)), game_titles: { name: "Jeu Sorti", release_precision: "day" }, game_franchises: { watched: true } },
    ],
  };
  const view = DL.buildPilotAgenda(src, NOW);
  check("agenda : une seule frise triee par date d'evenement", view.items.map(i => i.title), ["Anime A", "Anime B", "Serie T", "Jeu Precis"]);
  const first = view.items[0];
  check("agenda : compte a rebours avec l'heure", first.label, "demain 18:30");
  check("agenda : episode et saison", first.detail, "S2 · ép. 6");
  check("agenda : premiere datee et dedoublonnee avec son evenement", view.items.filter(i => i.title === "Anime B").map(i => [i.label, i.detail]), [["dans 20 j", "première"]]);
  check("agenda : une date TMDB au 1er du mois reste precise", view.items[2].kind, "tv");
  check("agenda : jeu suivi, date au jour", [view.items[3].kind, view.items[3].target, view.items[3].label], ["game", "gaming", "dans 40 j"]);
  checkTrue("agenda : ni date floue, ni licence rangee, ni manga, ni licence plus suivie, ni sortie passee",
    !view.items.some(i => /Rangee|Manga|Flou|Lache|Sorti/.test(i.title)), view.items.map(i => i.title).join(", "));
  check("agenda : rien de date => carte masquee", DL.buildPilotAgenda({ franchises: [], entries: [], mediaReleases: [], gameReleases: [] }, NOW), null);
  check("precision : 1er du mois AniList = flou", DL.pilotDayPrecise("2027-04-01", null), false);
  check("precision : 31 decembre = annee seule", DL.pilotDayPrecise("2026-12-31", null), false);
  check("precision : IGDB dit day", DL.pilotDayPrecise("2027-01-01", "day"), true);
}

// ── Poste de pilotage : miroir de la veille ──────────────────
{
  const row = (date, html) => ({ mirror_date: date, summary_html: html, generated_at: date + "T19:09:00Z" });
  const silent = row(YESTERDAY, "<p>Journée silencieuse côté cockpit. Pas de jugement.</p>");
  check("miroir : gabarit « Journee silencieuse » masque", DL.buildPilotMirror(silent, NOW), null);
  const real = DL.buildPilotMirror(row(YESTERDAY, "<p>Trois passages hier, toujours le meme duo. Le reste suit.</p>"), NOW);
  check("miroir d'hier : libelle", real.label, "Miroir d'hier soir");
  check("miroir : accroche = premiere phrase", real.teaser, "Trois passages hier, toujours le meme duo.");
  check("miroir trop ancien => masque", DL.buildPilotMirror(row(DAY_MINUS_4, "<p>Vieux miroir.</p>"), NOW), null);
  check("pas de miroir => masque", DL.buildPilotMirror(null, NOW), null);
}

// ── home.jsx : aucune formulation temporelle ecrite en dur ───
checkTrue("plus de « cette semaine » en dur dans home.jsx", !/cette semaine/.test(HOME_CODE),
  "la formulation doit venir de signals_week / signal.week_label");
checkTrue("plus de numero de semaine en dur dans home.jsx", !/·\s*S\d{2}/.test(HOME_CODE),
  "le numero de semaine doit venir de signals_week.week");
checkTrue("plus de « brief de demain » en dur dans home.jsx", !/brief de demain/.test(HOME_CODE));
checkTrue("plus d'horaire promis en dur dans home.jsx", !/\b\d{2}:\d{2}\b/.test(HOME_CODE),
  "l'heure d'arrivee du brief doit venir de stats.brief_received");
// Ce qui mentait : idees de demonstration, report qui ne reportait rien,
// bouton « Garder » desactive, bandeau « Ma semaine » cable sur des zeros.
checkTrue("plus d'idees du corpus de demo dans l'etat zero", !/IDEAS_DATA/.test(HOME_CODE));
checkTrue("plus de « Reporter 3 jours »", !/snooze/i.test(HOME_CODE));
checkTrue("plus de bouton « Garder » desactive", !/bookmark/.test(HOME_CODE));
checkTrue("plus de bandeau « Ma semaine »", !/data\.week\b|\bweek\.days\b|total_read/.test(HOME_CODE));
checkTrue("plus de radar fige au 2026-04-04 sur le Brief", !/RadarSVG|radar\.next_gap/.test(HOME_CODE));
checkTrue("plus d'encarts sorties par date de detection", !/GamesBriefCard|MdtBriefCard|media_releases/.test(HOME_CODE));
checkTrue("aucune balise du brief injectee telle quelle", !/__html:\s*macro|__html:\s*p\.|innerHTML\s*=/.test(HOME_CODE));

// Anti-vacuite : les checks ci-dessus passeraient sur un home.jsx qui
// n'afficherait plus rien. On verifie que le rendu lit bien les champs.
checkTrue("home.jsx affiche la dateline du brief", /macro\.dateline/.test(HOME));
checkTrue("home.jsx affiche la liste du brief", /macro\.points/.test(HOME));
checkTrue("home.jsx dit quand le brief est arrive", /stats\.brief_received/.test(HOME));
checkTrue("home.jsx date la selection", /selection\.label/.test(HOME) && /selection\.note/.test(HOME));
checkTrue("home.jsx lit la semaine des signaux", /signals_week/.test(HOME));
checkTrue("home.jsx lit la semaine d'un signal", /signal\.week_label/.test(HOME));
checkTrue("home.jsx garde les signaux de la semaine sous le filtre Recent", /signal\.current/.test(HOME) && /data-recent/.test(HOME));
checkTrue("home.jsx monte le poste de pilotage", /<BriefPilot\b/.test(HOME) && /pilot_card_opened/.test(HOME));
checkTrue("home.jsx filtre le miroir par DOMPurify, texte sinon", /DOMPurify\.sanitize/.test(HOME) && /ALLOWED_ATTR:\s*\[\]/.test(HOME));

console.log(failures ? `\n${failures} test(s) en echec` : "\nTous les tests passent");
process.exit(failures ? 1 : 0);
