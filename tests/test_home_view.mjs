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
import { interroge } from "./banc/fausse-base.mjs";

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
require(path.join(ROOT, "cockpit", "lib", "article-view.js"));   // titres et sources remis en ordre
require(path.join(ROOT, "cockpit", "lib", "data-loader.js"));
// Une collecte en panne se reconnait partout pareil (Sante, Brief, navigation).
globalThis.window.santeView = require(path.join(ROOT, "cockpit", "lib", "sante-view.js"));
// Le poste de pilotage juge la chaine par les calculs de l'onglet Chaine.
const CV = require(path.join(ROOT, "cockpit", "lib", "creator-view.js"));
// La carte « Ce soir » passe par les fonctions de l'onglet Mediatheque, les jeux
// de l'agenda par la regle d'« A venir » de Mes jeux.
require(path.join(ROOT, "cockpit", "lib", "mediatheque-view.js"));
require(path.join(ROOT, "cockpit", "lib", "games-view.js"));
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

// ── loadDailyBrief : la derniere ligne VALIDE ──
{
  let asked = null;
  globalThis.window.sb = { query: async (t, s) => { asked = [t, s]; return [briefRow("2026-11-20")]; } };
  const row = await DL.loadDailyBrief();
  check("loadDailyBrief interroge daily_briefs", asked && asked[0], "daily_briefs");
  check("loadDailyBrief lit plusieurs lignes pour sauter un rate", /limit=5/.test(asked[1]), true);
  check("loadDailyBrief remonte la date", row && row.date, "2026-11-20");
  check("loadDailyBrief remonte article_count", row && row.article_count, 67);

  globalThis.window.sb = { query: async () => [ERROR_ROW(TODAY), briefRow(YESTERDAY)] };
  const skipped = await DL.loadDailyBrief();
  check("ligne en erreur => le dernier brief valide est servi", skipped && skipped.date, YESTERDAY);
  globalThis.window.sb = { query: async () => [ERROR_ROW(TODAY), ERROR_ROW(YESTERDAY)] };
  check("que des lignes en erreur => pas de synthese", await DL.loadDailyBrief(), null);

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
  {
    const asked = [], day = Array.from({ length: 113 }, (_, i) => ({ id: "j" + i, fetch_date: "2026-11-23" }));
    const was = globalThis.window.sb;
    globalThis.window.sb = { query: async (t, s) => { asked.push(s); return /fetch_date=eq\.2026-11-23/.test(s) ? day : /fetch_date=eq\./.test(s) ? [] : day.slice(0, 100); } };
    check("articles : une veille de plus de cent articles se lit entiere", [(await DL.loadArticlesToday()).length, asked.length], [113, 3]);
    globalThis.window.sb = was;
  }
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
  check("selection d'hier => un constat, jamais une promesse", sel.note, "celle du jour n'est pas encore arrivée");
  check("selection d'hier le soir => constat, pas promesse", DL.buildSelection(picks, EVENING).note, "celle du jour n'est pas encore arrivée");
  const picked = (status, last_run_at) => DL.buildSelection(picks, EVENING, { pipeline_id: "veille_picks", status, last_run_at }), red = (...run) => picked(...run).note;
  checkTrue("selection du jour en échec => l'heure de l'échec", /^celle du jour a échoué à \d+\u00a0h\u00a0\d\d$/.test(red("failing", new Date(EVENING - 3 * 3600000).toISOString())), red("failing", new Date(EVENING - 3 * 3600000).toISOString()));
  check("échec d'hier => rien de neuf aujourd'hui", red("failing", new Date(EVENING - 26 * 3600000).toISOString()), "celle du jour n'est pas encore arrivée");
  check("collecte saine => constat simple", red("ok", new Date(EVENING - 3 * 3600000).toISOString()), "celle du jour n'est pas encore arrivée");
  check("seul l'échec du jour empêche l'en-tête de dire que tout fonctionne", [["degraded", 3], ["degraded", 26], ["ok", 3]].map(([status, hours]) => picked(status, new Date(EVENING - hours * H).toISOString()).missed), [true, false, false]);
  const today = DL.buildSelection([{ pick_date: TODAY, rank: 1, articles: { id: "t1" } }], EVENING);
  check("selection du jour => libelle", today.label, "Sélection du jour");
  check("selection du jour => pas de note", today.note, null);
  check("aucune selection => picked false", DL.buildSelection([], MORNING).picked, false);

  const top = DL.buildTop(rows, picks);
  check("top : la selection d'hier, datee carte par carte", top.map(t => [t._id, t.picked, t.pick_date]), [["y1", true, "2026-11-23"], ["y2", true, "2026-11-23"]]);
  // Tant que la sélection du jour manque : les articles que le brief résume, s'ils sont en base.
  const card = (url, desc) => `<div class="top-card"><a href="${url}" class="top-link" target="_blank">T</a>\n<p class="top-desc">${desc}</p></div>`;
  const today4 = ["a", "b", "c", "d"].map((id) => ({ id, url: "https://ex.fr/" + id + "?x=1&y=2", title: "Titre " + id }));
  const written = { date: TODAY, brief_html: today4.map((a) => card(a.url.replace("&", "&amp;"), "Résumé " + a.id)).join("") + card("https://ailleurs.fr/z", "Hors base") };
  const five = DL.buildBriefTop(today4, written, picks);
  check("articles du brief : ceux de la base, dans l'ordre, avec leur résumé", five.map((t) => [t._id, t.why, t.picked]), [["a", "Résumé a", false], ["b", "Résumé b", false], ["c", "Résumé c", false], ["d", "Résumé d", false]]);
  check("articles du brief : ils s'effacent devant la sélection du jour", DL.buildBriefTop(today4, written, [{ pick_date: TODAY }]), []);
  check("articles du brief : moins de trois en base, on garde la sélection d'avant", DL.buildBriefTop(today4.slice(0, 2), written, picks), []);

  const fallback = DL.buildTop(rows, []);
  check("top sans selection : derniers articles, sans score", fallback.map(t => [t._id, t.picked]), [["y1", false], ["y2", false]]);
}

// ── Un point sans intitule : sa premiere proposition se lit en gras ──
{
  const heads = (...items) => DL.extractBriefPoints(`<ul class="user-list">${items.map((t) => `<li>${t}</li>`).join("")}</ul>`).map((p) => p.head || null);
  check("accroche : avant une virgule, un deux-points, « pour » ; jamais dans une parenthese ni une citation", heads(
    "Déploiement du nouveau modèle, offrant un contexte plus long.",
    "Les SDK (Python, TS) évoluent pour intégrer de nouveaux accès.",
    'Le concept de "Context Engineering, v2" : une suite.'),
    ["Déploiement du nouveau modèle", "Les SDK (Python, TS) évoluent", 'Le concept de "Context Engineering, v2"']);
  check("accroche : trop courte, introuvable ou deja un intitule, rien", heads("Bref : la suite.", "Un rapport sur l'usage des assistants", "<strong>Un intitulé en gras</strong> : et son texte, long."), [null, null, null]);
  check("accroche : elle est le debut exact du texte", DL.extractBriefPoints('<ul class="user-list"><li>Une nouvelle assez longue, et sa suite.</li></ul>').map((p) => p.text.startsWith(p.head)), [true]);
}

// ── buildMacro : hero fidele au brief genere ─────────────────
{
  const fresh = DL.buildMacro([{ id: "a" }], briefRow(TODAY), NOW);
  check("brief du jour => pas de dateline", fresh.dateline, null);
  check("paragraphe entier, jamais coupe a 420", fresh.body, LONG_PARA);
  checkTrue("le paragraphe depasse bien 420 caracteres", fresh.body.length > 420, String(fresh.body.length));
  check("liste « Ce qui change » lue, chapeaux en gras separes", fresh.points, [
    { lead: "Nouvelle capacite des agents", text: "Un outil d'exemple ameliore l'integration du code." },
    { lead: "Gouvernance", text: "Les regles avancent, avec un mot en gras au milieu." },
    { lead: null, text: "Un point sans chapeau." },
  ]);
  checkTrue("le Top 5 du brief n'entre pas dans la synthese", !/Ne doit pas/.test(fresh.body), fresh.body);

  const hier = DL.buildMacro([], briefRow(YESTERDAY), NOW);
  check("brief d'hier => dateline", hier.dateline, "Brief d'hier");

  const old = DL.buildMacro([], briefRow(DAY_MINUS_4), NOW);
  check("brief de 4 jours => dateline explicite", old.dateline, "Brief du vendredi 20 novembre");

  // Une synthèse ratée laisse la collecte verte (main.py) : c'est le jour de son
  // dernier passage, plus récent que celui du brief, qui le dit.
  const run = (day, more) => ({ pipeline_id: "daily_digest", status: "ok", last_run_at: day + "T08:00:00+00:00", ...more });
  const missed = (date, health) => DL.buildMacro([], briefRow(date), NOW, health).missed;
  check("la collecte du jour n'a pas pu écrire la synthèse : le Brief le dit, et nomme celle qu'il montre",
    [missed(YESTERDAY, run(TODAY)), missed(DAY_MINUS_4, run(YESTERDAY))],
    ["La synthèse d'aujourd'hui n'a pas pu être écrite. Voici celle d'hier.", "La synthèse d'hier n'a pas pu être écrite. Voici celle du vendredi 20 novembre."]);
  check("un passage rouge à données fraîches n'est dit nulle part ailleurs sur le Brief : dit ici", !!missed(YESTERDAY, run(TODAY, { status: "degraded" })), true);
  check("rien à dire : synthèse écrite, même par un passage rouge ; collecte pas encore passée ; état inconnu",
    [missed(TODAY, run(TODAY, { status: "degraded" })), missed(YESTERDAY, run(YESTERDAY)), missed(YESTERDAY, undefined)], [null, null, null]);
  check("une collecte en panne est déjà nommée dans « Sources en panne »", missed(YESTERDAY, run(TODAY, { status: "failing" })), null);
  const utc = (days) => new Date(Date.now() - days * D).toISOString().slice(0, 10);
  check("au démarrage, la synthèse reçoit l'état de sa collecte", !!DL.assembleTier1({ brief: briefRow(utc(2)), pipelineHealth: [run(utc(1))] }, []).macro.missed, true);

  const none = DL.buildMacro([], null, NOW);
  check("aucun brief => etat vide", [none.brief_date, none.points], [null, []]);
  check("aucun brief => pas de dateline", none.dateline, null);
  checkTrue("aucun brief => plus de promesse 06:00", !/06:00/.test(none.body), none.body);
}

// ── buildStats : plus de « Prochain brief : demain 06:00 » ───
{
  const created = new Date(2026, 10, 24, 10, 4).getTime();
  const s = DL.buildStats([{ id: "y1", fetch_date: YESTERDAY }], { date: TODAY, created_at: new Date(created).toISOString() }, NOW);
  check("les articles disent leur jour", [s.articles_today, s.articles_date], [1, YESTERDAY]);
  check("heure reelle d'arrivee du brief", s.brief_received, "aujourd'hui à 10\u00a0h\u00a004");
  checkTrue("plus aucune promesse d'horaire", !JSON.stringify(s).includes("06:00"), JSON.stringify(s));
  check("aucun brief => constat", DL.buildStats([], null, NOW).brief_received, "aucun");
}

// ── Signaux : une seule lecture, douze semaines et celle en cours ──
{
  const asked = [];
  globalThis.window.sb = { query: async (t, s) => { asked.push(s); return /week_start=gte/.test(s) ? [{ term: "RAG" }] : []; } };
  const rows = await DL.loadSignals();
  const from = /week_start=gte\.(\d{4}-\d{2}-\d{2})/.exec(asked[0])[1], weeks = (Date.now() - Date.parse(from)) / (7 * 86400000);
  checkTrue("loadSignals lit la semaine en cours et les douze d'avant", weeks >= 12 && weeks < 13.1 && new Date(from).getUTCDay() === 1, asked[0]);
  checkTrue("une requête suffit quand la base répond", asked.length === 1 && rows.length === 1, asked);
  asked.length = 0;
  globalThis.window.sb = { query: async (t, s) => { asked.push(s); return []; } };
  await DL.loadSignals();
  checkTrue("collecte arrêtée depuis trois mois : les dernières lignes connues", asked.length === 2 && !/week_start=gte/.test(asked[1]) && /limit=400/.test(asked[1]), asked);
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
  const cellOf = (v, id) => v.episode.nets.find(n => n.id === id), said = (v) => v.issues.map(i => [i.kind, i.net, i.eps.join(" ")]);
  check("le dernier episode publie depuis 12 h", [view.episode.label, view.episode.when], ["#13", "hier"]);
  check("moins de 24 h : vues a l'age du releve, rien de juge", cellOf(view, "tiktok"), { id: "tiktok", label: "TikTok", value: 160, note: "vues en 18 h" });
  check("0 vue avant J+1 : pas de verdict premature", cellOf(view, "youtube").note, "vue en 13 h");
  check("un post supprime dit son statut", cellOf(view, "instagram"), { id: "instagram", label: "Instagram", value: "supprimé de Buffer", tone: "lost" });
  checkTrue("geste : echec de publication recent", said(view).some(x => x.join() === "error,youtube,#12"), said(view).join(" | "));
  checkTrue("geste : post supprime", said(view).some(x => x.join() === "missing,instagram,#13"), said(view).join(" | "));
  checkTrue("ni un echec de plus de 3 jours, ni un echec reprogramme puis publie", !said(view).some(x => /#9|#11/.test(x[2]) && x[0] === "error"), said(view).join(" | "));
  check("programmation : le dernier episode a venir", [view.queue.ep, view.queue.days], ["#16", 2]);

  // Dix heures plus tard, le J+1 de #13 est mesurable : juge face a la mediane du reseau.
  const later = NOW + 10 * H, rows = channelFixture();
  rows.find(p => p.post_id === "p13t").creator_public_readings.push(rd(NOW - 18.5 * H, 30, 300));
  const v2 = DL.buildPilotChannel(rows, later);
  check("J+1 interpole entre deux releves, sous la mediane (390)", cellOf(v2, "tiktok"), { id: "tiktok", label: "TikTok", value: 230, note: "test initial" });
  check("0 vue a J+1 : non diffuse", cellOf(v2, "youtube"), { id: "youtube", label: "YouTube", value: 0, note: "non diffusé", tone: "lost" });
  // Reprogrammé dans Buffer, seul : c'est lui la suite, et plus rien n'est à vérifier.
  const alone = rows.filter(p => p.status !== "scheduled"), again = post({ post_id: "p13y-2", episode: "e13", network: "youtube", status: "scheduled", due_at: iso(later + 20 * H), creator_episodes: { number: 13, title: "Treize" } });
  const zeros = (list) => { const v = DL.buildPilotChannel(list, later); return [v.queue, said(v).filter(x => x[0] === "zero").map(x => x.join())]; };
  check("non diffuse, puis reprogramme", [zeros(alone), zeros([...alone, again])], [[null, ["zero,youtube,#13"]], [{ days: 1, ep: "#13", when: "demain" }, []]]);

  // Une panne plus vieille que la semaine : la serie entiere, celle de l'onglet Chaine.
  const long = Array.from({ length: 12 }, (_, i) => { const s = NOW - (12 - i) * D - 2 * H; return post({ post_id: "l" + i, episode: "l" + i, network: "tiktok", status: "sent", due_at: iso(s), sent_at: iso(s),
    creator_episodes: { number: 20 + i, title: "Long" }, creator_public_readings: [rd(s, 6, i < 3 ? 200 : 0), rd(s, 25, i < 3 ? 400 : 0)] }); });
  const mute = DL.buildPilotChannel(long, NOW), run = mute.issues.find(i => i.kind === "streak");
  check("serie sans diffusion : comptee en entier", [run.net, run.eps.length, run.eps[0], run.blank], ["tiktok", 9, "#23", true]);
  const eps = CV.build({ episodes: long.map(p => ({ slug: p.episode, ...p.creator_episodes })), posts: long, readings: [], live: long.flatMap(p => p.creator_public_readings.map(r => ({ ...r, post_id: p.post_id }))) });
  check("les reseaux en cause sont ceux des voyants de l'onglet", [...new Set(mute.issues.map(i => i.net))], CV.lamps(eps, NOW, { updatedAt: NOW - H }).filter(l => l.tone === "bad").map(l => l.net));
  check("plus rien de programme", mute.queue, null);

  check("aucun post => carte masquee", DL.buildPilotChannel([], NOW), null);
  const stale = (hours) => DL.buildPilotChannel(channelFixture().map(p => Object.assign({}, p, { updated_at: iso(NOW - hours * H) })), NOW).stale;
  check("collecte de plus de 36 h => jours de retard, de calendrier : 37 h avant midi, c'etait avant-hier", [stale(50), stale(37), stale(35), view.stale], [2, 2, 0, 0]);
}

// ── Poste de pilotage : Jobs ─────────────────────────────────
{
  const JV = globalThis.window.jobsView = require(path.join(ROOT, "cockpit", "lib", "jobs-view.js"));
  // Ce chargeur lit l'horloge : des jours comptés à partir de maintenant.
  const ago = (days) => new Date(Date.now() - days * D).toISOString(), day = (days) => DL.localDayIso(Date.now() - days * D);
  const row = (id, more) => ({ id, title: "Poste " + id, company: "Boréal", status: "new", score_total: 8, first_seen_date: day(1), closed_at: null, ...more });
  const hot = [row("a"), row("b", { status: "hot" }), row("c", { status: null, first_seen_date: day(0) }), row("double", { title: "Poste z (H/F)", company: "BOREAL" })];
  const decided = [
    row("z", { status: "applied", applied_at: ago(40) }),
    row("y", { status: "applied", applied_at: ago(40), last_followup_at: ago(3), followup_count: 1 }),
    row("w", { status: "archived", user_verdict: "down" }),
  ];
  const asked = [];
  let fail = null;
  globalThis.window.sb = { query: async (table, qs) => { asked.push([table, qs]); if (fail && fail.test(qs)) throw new Error("500"); return /user_verdict\.eq\.down\)/.test(qs) ? decided : /select=\*&or=/.test(qs) ? [...hot, ...decided.slice(0, 2)] : /select=\*&status=eq\.archived/.test(qs) ? decided.slice(2) : table === "jobs" ? hot : []; } };
  const since = ago(1);
  const counts = await DL.loadPilotJobs(since);
  check("jobs : les offres à trancher, le doublon d'une candidature à part", [counts.decide, counts.doubles], [3, 1]);
  check("jobs : les nouvelles depuis la visite d'avant, sept jours au moins", [counts.fresh, counts.days], [1, 7]);
  check("jobs : une candidature relancée il y a trois jours n'est pas sans nouvelle", counts.stale, 1);
  check("jobs : deux lectures courtes, jamais les offres entières", asked.map(([t, qs]) => [t, /select=\*/.test(qs)]), [["jobs", false], ["jobs", false]]);
  checkTrue("jobs : la fenêtre et le seuil de l'onglet", asked[0][1].includes("score_total=gte." + JV.DECIDE_MIN_SCORE) && /first_seen_date=gte\.\d{4}-/.test(asked[0][1]), asked[0][1]);
  await DL.loadPanel("jobs");
  const { offers } = globalThis.window.JOBS_DATA, seen = JV.headCounts(offers, 7);
  check("jobs : l'onglet, qui lit tout, compte pareil", [seen.decide, seen.doubles, JV.applicationBuckets(offers, Date.now()).counts.stale], [counts.decide, counts.doubles, counts.stale]);
  check("jobs : relu seulement après un geste", [await DL.loadPilotJobs(since) === counts, (DL.invalidateCache("jobs_"), await DL.loadPilotJobs(since) === counts)], [true, false]);
  check("jobs : après une absence, la fenêtre de l'onglet", (await DL.loadPilotJobs(ago(30))).days, 31);
  for (const [what, qs] of [["des offres", /status\.not\.in/], ["des décisions", /user_verdict\.eq/]]) {
    fail = qs;
    DL.invalidateCache("jobs_");
    check(`jobs : sans la lecture ${what}, elles sont dites illisibles`, await DL.loadPilotJobs(since).then(() => "lu", () => "en panne"), "en panne");
  }
}

// ── Poste de pilotage : ce soir ──────────────────────────────
{
  const media = {
    franchises: [
      { id: "f1", media_type: "anime", title_english: "Serie A", added_at: iso(NOW - 40 * D), shelved: false },
      { id: "f2", media_type: "anime", title_english: "Serie B", added_at: iso(NOW - 10 * D), shelved: true },
    ],
    entries: [
      { id: "e0", franchise_id: "f1", in_main_chain: true, kind: "season", season_number: 1, airing_status: "FINISHED", episodes_total: 12, sort_order: 0, runtime_minutes: 24 },
      { id: "e1", franchise_id: "f1", in_main_chain: true, kind: "season", season_number: 2, airing_status: "FINISHED", episodes_total: 12, sort_order: 1, runtime_minutes: 24 },
      { id: "e2", franchise_id: "f2", in_main_chain: true, kind: "season", season_number: 1, airing_status: "FINISHED", episodes_total: 12, sort_order: 1, runtime_minutes: 24 },
    ],
    progress: [
      { entry_id: "e0", episodes_watched: 12, updated_at: iso(NOW - 3 * D) },
      { entry_id: "e1", episodes_watched: 3, updated_at: iso(NOW - D) },
      { entry_id: "e2", episodes_watched: 5, updated_at: iso(NOW - D) },
    ],
  };
  check("ce soir : masque avant 17 h", DL.buildPilotTonight(media, NOW, 60), null);
  const left = (h, m) => DL.untilEveningTurns(new Date(2026, 10, 24, h, m).getTime()) / 60000;
  check("ce soir : le temps avant que la soirée commence ou finisse", [left(16, 59), left(17, 0), left(23, 30), left(1, 59), left(2, 0)], [1, 540, 150, 1, 900]);
  const night = DL.buildPilotTonight(media, new Date(2026, 10, 24, 21, 0).getTime(), 60);
  check("ce soir : la reprise de la Mediatheque", night && night.picks.map(p => [p.role, p.title]), [["resume", "Serie A"]]);
  check("ce soir : episode suivant et duree", night && [night.picks[0].watched, night.picks[0].total, night.picks[0].runtime], [3, 12, 24]);
  check("ce soir : l'episode, avec les mots de la Mediatheque", night && night.picks[0].step, "Saison 2, épisode 4 sur 12");
  // La suite d'une licence peut etre un film : il se lit sous son nom.
  const film = { id: "e3", franchise_id: "f1", in_main_chain: true, kind: "movie", title_english: "Le Phare", airing_status: "FINISHED", episodes_total: 1, sort_order: 2, runtime_minutes: 95 };
  const next = DL.buildPilotTonight({ ...media, entries: [...media.entries, film], progress: media.progress.map((p) => ({ ...p, episodes_watched: 12 })) }, new Date(2026, 10, 24, 21, 0).getTime(), 120);
  check("ce soir : le nom et le mot de la Mediatheque", [night, next].map(n => n && n.picks.map(p => [p.word, p.title])), [[["Reprendre", "Serie A"]], [["Regarder", "Le Phare"]]]);
  // AniList coupe une saison en deux : la seconde moitie garde le numero.
  const half = { ...media, entries: media.entries.map((e) => (e.id === "e1" ? { ...e, title_english: "Serie A Part 2" } : e)) };
  check("ce soir : la seconde moitie d'une saison", DL.buildPilotTonight(half, new Date(2026, 10, 24, 21, 0).getTime(), 60).picks[0].step, "Saison 1, partie 2, épisode 4 sur 12");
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
      { id: "g1", franchise_id: "suivie", title_id: "gt1", event_type: "announced", title: "Jeu Precis", event_date: localIso(t(40)), game_titles: { name: "Jeu Precis", release_precision: "day" }, game_franchises: { watched: true } },
      { id: "g2", franchise_id: "suivie", title_id: "gt2", event_type: "announced", title: "Jeu Flou", event_date: localIso(t(41)), game_titles: { name: "Jeu Flou", release_precision: "year" }, game_franchises: { watched: true } },
      { id: "g3", franchise_id: "lachee", title_id: "gt3", event_type: "date_announced", title: "Jeu Lache", event_date: localIso(t(42)), game_titles: { name: "Jeu Lache", release_precision: "day" }, game_franchises: { watched: false } },
      { id: "g4", franchise_id: "suivie", title_id: "gt4", event_type: "released", title: "Jeu Sorti", event_date: localIso(t(-1)), game_titles: { name: "Jeu Sorti", release_precision: "day" }, game_franchises: { watched: true } },
    ],
  };
  const view = DL.buildPilotAgenda(src, NOW);
  check("agenda : une seule frise triee par date d'evenement", view.items.map(i => i.title), ["Anime A", "Anime B", "Serie T", "Jeu Precis"]);
  const first = view.items[0];
  check("agenda : compte a rebours avec l'heure", first.label, "demain 18\u00a0h\u00a030");
  check("agenda : episode et saison", first.detail, "Saison 2, épisode 6");
  check("agenda : premiere datee et dedoublonnee avec son evenement", view.items.filter(i => i.title === "Anime B").map(i => [i.label, i.detail]), [["dans 20 j", "Première"]]);
  check("agenda : une date TMDB au 1er du mois reste precise", view.items[2].detail, "Saison 3, première");
  check("agenda : jeu suivi, date au jour", [view.items[3].target, view.items[3].label], ["gaming", "dans 40 j"]);
  // Un film se lit sous son nom, que sa date vienne de sa fiche ou d'une nouvelle.
  const films = [["f1", "Le Phare", localIso(t(5))], ["f2", "Le Port", null]].map(([id, title_english, start_date]) => ({ id, franchise_id: "fa", kind: "movie", title_english, airing_status: "NOT_YET_RELEASED", start_date, source: "anilist" }));
  const dated = [{ id: "r4", franchise_id: "fa", entry_id: "f2", event_type: "date_announced", title: "Date annoncée : Anime A", event_date: localIso(t(6)) }];
  check("agenda : un film, sous son nom", DL.buildPilotAgenda({ franchises: src.franchises, entries: films, mediaReleases: dated }, NOW).items.map(i => [i.title, i.detail]), [["Le Phare", "Film"], ["Le Port", "Film"]]);
  checkTrue("agenda : ni date floue, ni licence rangee, ni manga, ni licence plus suivie, ni sortie passee",
    !view.items.some(i => /Rangee|Manga|Flou|Lache|Sorti/.test(i.title)), view.items.map(i => i.title).join(", "));
  {
    // Lus comme la base les rend : la requete doit demander de quoi appliquer la regle d'« À venir ».
    const game = (id, name, days, more) => ({ id, name, first_release_date: localIso(t(days)), release_precision: "day", igdb_status: "released", ...more });
    const told = (id, title_id, event_type, more) => ({ id, title_id, franchise_id: "fj", event_type, event_date: localIso(t(30)), detected_at: iso(NOW - D), acknowledged: false, ...more });
    const base = new Map(Object.entries({
      game_franchises: [{ id: "fj", watched: true }],
      game_titles: [game("jr", "Retire", 30), game("ja", "Annule", 30, { igdb_status: "cancelled" }), game("jp", "Repousse", 60)],
      game_releases: [told("1", "jr", "announced", { acknowledged: true }), told("2", "jr", "date_announced"), told("3", "ja", "date_announced"), told("4", "ja", "cancelled", { event_date: null }),
        told("5", "jp", "date_announced", { event_date: localIso(t(-2)) })],
    }));
    globalThis.window.sb = { query: async (table, qs) => interroge(base, table, new URLSearchParams(qs)).lignes };
    DL.invalidateCache();
    const { games } = await DL.loadPilotReleases(), shown = DL.buildPilotAgenda({ gameReleases: games }, NOW);
    check("agenda : ni jeu retire, ni jeu annule ; un jeu repousse a sa nouvelle date", shown && shown.items.map(i => [i.title, i.label]), [["Repousse", "dans 60 j"]]);
  }
  check("agenda : rien de date => carte masquee", DL.buildPilotAgenda({ franchises: [], entries: [], mediaReleases: [], gameReleases: [] }, NOW), null);
  check("precision : 1er du mois AniList = flou", DL.pilotDayPrecise("2027-04-01", null), false);
  check("precision : 31 decembre = annee seule", DL.pilotDayPrecise("2026-12-31", null), false);
  check("precision : IGDB dit day", DL.pilotDayPrecise("2027-01-01", "day"), true);
}

// ── Poste de pilotage : miroir de la veille ──────────────────
{
  const row = (date, html) => ({ mirror_date: date, summary_html: html, generated_at: date + "T19:09:00Z" });
  const silent = row(YESTERDAY, "<p>Journée silencieuse côté cockpit. Pas de jugement.</p>");
  {
    // Le dernier miroir se relit en soirée, tant que celui du soir manque.
    let reads = 0, last = "2026-12-01";
    const was = window.sb;
    window.sb = { query: async () => { reads++; return [{ mirror_date: last }]; } };
    const at = (h, m = 0) => new Date(2026, 11, 2, h, m).getTime(), seen = [];
    for (const [h, m] of [[9], [16, 50], [17, 5], [17, 10], [20, 30]]) { if (h === 20) last = "2026-12-02"; await DL.loadPilotMirror(at(h, m)); seen.push(reads); }
    await DL.loadPilotMirror(at(22)); seen.push(reads);
    await DL.loadPilotMirror(at(25)); seen.push(reads);
    window.sb = was;
    check("miroir : une lecture la journée, relu en soirée jusqu'à celui du soir, puis plus", seen, [1, 1, 2, 2, 3, 3, 3]);
  }
  check("miroir : gabarit « Journee silencieuse » masque", DL.buildPilotMirror(silent, NOW), null);
  const real = DL.buildPilotMirror(row(YESTERDAY, "<p>Trois passages hier, toujours le meme duo. Le reste suit.</p>"), NOW);
  check("miroir d'hier : libelle", real.label, "Miroir d'hier soir");
  check("miroir d'hier : son texte entier", real.html, "<p>Trois passages hier, toujours le meme duo. Le reste suit.</p>");
  check("miroir trop ancien => masque", DL.buildPilotMirror(row(DAY_MINUS_4, "<p>Vieux miroir.</p>"), NOW), null);
  check("pas de miroir => masque", DL.buildPilotMirror(null, NOW), null);
}

// ── Coque : la soirée arrive à l'heure, des sorties lues à moitié se disent ──
{
  const SHELL = fs.readFileSync(path.join(ROOT, "cockpit", "shell.jsx"), "utf8");
  const cut = (from, to) => { const a = SHELL.indexOf(from), b = SHELL.indexOf(to, a); checkTrue(`shell.jsx : « ${from.trim()} » est là`, a > 0 && b > a); return SHELL.slice(a, b); };
  let now = new Date(2026, 10, 24, 16, 30).getTime(), alarm = null, back = null, leave = null, looks = 0;
  const page = { hidden: false, addEventListener: (_, fn) => { back = fn; }, removeEventListener: () => { back = null; } };
  new Function("useEffect", "document", "window", "loadPilot", "setTimeout", "clearTimeout", "Date", cut("  function useEvening() {", "  function useDevice() {") + "\nuseEvening();")(
    (run) => { leave = run(); }, page, globalThis.window, () => { looks++; }, (ring, ms) => (alarm = { ring, at: now + ms }), (old) => { if (old === alarm) alarm = null; }, { now: () => now });
  const at = (day, h) => new Date(2026, 10, day, h).getTime(), ring = () => { now = alarm.at; alarm.ring(); };
  check("un Brief resté ouvert : un seul réveil, à 17 h", [looks, alarm.at === at(24, 17)], [0, true]);
  ring();
  check("à 17 h la soirée est calculée, et le réveil suivant est à 2 h", [looks, alarm.at === at(25, 2)], [1, true]);
  page.hidden = true; ring();
  check("page cachée : rien ne se calcule, le réveil est remis", [looks, alarm.at === at(25, 17)], [1, true]);
  page.hidden = false; now = at(25, 18); back();
  check("au retour sur la page : la soirée est calculée", [looks, alarm.at === at(26, 2)], [2, true]);
  leave();
  check("application fermée : plus de réveil", [alarm, back], [null, null]);
  checkTrue("la coque arme ce réveil", /function useDevice\(\) \{[^}]*\buseEvening\(\);/.test(SHELL));

  const BV = require(path.join(ROOT, "cockpit", "lib", "brief-view.js")), soon = localIso(Date.now() + 10 * D);
  const rows = { game_releases: [{ id: "g", title_id: "t", event_type: "announced", title: "Jeu", event_date: soon, game_titles: { name: "Jeu", release_precision: "day" }, game_franchises: { watched: true } }] };
  let down = [];
  globalThis.window.sb = { query: async (table) => { if (down.includes(table)) throw new Error("503"); return rows[table] || []; } };
  const { pilot, loadPilot } = new Function("window", "localStorage", cut("  const pilot = {", "  function usePilot(") + "\nreturn { pilot, loadPilot };")(globalThis.window, { getItem: () => null });
  const read = async (...tables) => {
    down = tables; DL.invalidateCache(); pilot.state = {}; loadPilot();
    while (["channel", "jobs", "mirror", "tonight", "agenda"].some((key) => !(key in pilot.state))) await new Promise((next) => setTimeout(next, 1));
    const { agenda, failed } = pilot.state;
    return [(agenda ? agenda.items : []).map((i) => i.title), BV.missing(failed)];
  };
  check("sorties de films illisibles : les jeux restent, et le Brief dit qu'il en manque", await read("media_releases"), [["Jeu"], ["une partie des prochaines sorties"]]);
  check("aucune sortie lisible : le Brief ne conclut pas que tout fonctionne", BV.headline([], 0, (await read("media_releases", "game_releases"))[1]), "Lecture incomplète");
  check("Médiathèque illisible : dite une fois", await read("media_franchises"), [["Jeu"], ["la Médiathèque"]]);
  check("tout est lu : rien ne manque", await read(), [["Jeu"], []]);
}

// ── Demarrage : une lecture qui echoue est retenue, jamais tue ─
// Une base en panne rendait des listes vides, et le Brief en concluait « Rien
// ne t'attend, tout fonctionne ».
{
  const boot = async (query) => {
    globalThis.window.sb = { query };
    DL.invalidateCache();
    const warn = console.warn;
    console.warn = () => {};
    try { return await DL.bootTier1(); } finally { console.warn = warn; }
  };
  const down = await boot(() => Promise.reject(new Error("503")));
  check("base en panne : tout est retenu", [down.offline, down.failed.length], [true, 9]);
  const partial = await boot((table) => (table === "daily_briefs" ? Promise.reject(new Error("503")) : Promise.resolve([])));
  check("une seule table en panne : elle seule est nommee", [partial.offline, partial.failed], [false, ["daily_brief"]]);
  const fine = await boot(() => Promise.resolve([]));
  check("une base vide n'est pas une base en panne", [fine.offline, fine.failed], [false, []]);
  checkTrue("une lecture qui a echoue n'est pas gardee en memoire : un onglet pourra la redemander",
    (await boot(() => Promise.reject(new Error("503"))), !Object.keys(DL.cache).length), Object.keys(DL.cache).join(", "));
}

// ── home.jsx : aucune formulation temporelle ecrite en dur ───
checkTrue("plus de « cette semaine » en dur dans home.jsx", !/cette semaine/.test(HOME_CODE));
checkTrue("plus de numero de semaine dans home.jsx", !/·\s*S\d{2}/.test(HOME_CODE));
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
checkTrue("home.jsx affiche la dateline du brief, ou la synthese qui manque", /macro\.dateline/.test(HOME) && /note=\{macro\.missed \|\| /.test(HOME));
checkTrue("home.jsx : l'en-tete sait qu'une synthese ou une selection du jour a echoue", /headline\(.*macro\.missed \|\| \(data\.selection \|\| \{\}\)\.missed\)/.test(HOME));
checkTrue("home.jsx affiche la liste du brief", /macro\.points/.test(HOME));
checkTrue("sans points, la synthese seule souligne aussi les termes du wiki", /className="brief-body" data-wiki-terms=""/.test(HOME));
checkTrue("home.jsx dit quand le brief est arrive", /stats\.brief_received/.test(HOME));
checkTrue("home.jsx date la selection", /selection\.label/.test(HOME) && /selection\.note/.test(HOME));
checkTrue("home.jsx lit les signaux comme l'onglet", /signalsView/.test(HOME) && /V\.readSignals\(window\.SIGNALS_DATA, \{ health \}\)/.test(HOME));
checkTrue("la selection qu'on relit et la suite du miroir attendent qu'on revienne (UI.useKept)", /useKept\("brief\.review", false\)/.test(HOME) && /useKept\("brief\.mirror", false\)/.test(HOME));
checkTrue("la place gardee aux cadrans est remesuree quand la soiree commence ou finit", /setRooms\(.*\[settled, level, !today\.tonight\]\)/.test(HOME));
checkTrue("home.jsx monte les gestes du jour", /<BriefGestures\b/.test(HOME) && /pilot_card_opened/.test(HOME));
checkTrue("home.jsx dit ce qui n'a pas pu etre lu", /today\.missing/.test(HOME) && /data\.failed/.test(HOME));
checkTrue("home.jsx filtre le miroir par le kit (UI.safeProse)", /parseFromString\(safeProse\(html\)/.test(HOME) && /mirrorParts\(mirror\.html\)/.test(HOME) && !/sanitize\(/.test(HOME));

console.log(failures ? `\n${failures} test(s) en echec` : "\nTous les tests passent");
process.exit(failures ? 1 : 0);
