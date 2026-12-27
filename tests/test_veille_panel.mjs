// La veille, de la ligne en base à ce que l'onglet affirme : ce qui est une sortie
// et ce qui est un article, ce qui passe en tête, ce qui est « en hausse ».
// Lancer : node tests/test_veille_panel.mjs
//
// Le chargeur du site lit une base simulée (tests/banc/fausse-base.mjs). Les calculs
// de cockpit/panel-veille.jsx ne contiennent pas de balise : leur texte s'exécute tel
// quel. On est toujours le mardi 22 décembre 2026, à 17 h 35. Titres inventés.
import fs from "node:fs";
import { createRequire } from "node:module";
import { interroge } from "./banc/fausse-base.mjs";
import { fmtAt } from "./kit.mjs";

const HOUR = 3600000, DAY = 24 * HOUR, NOW = new Date(2026, 11, 22, 17, 35).getTime();
globalThis.Date = class extends Date {
  constructor(...args) { super(...(args.length ? args : [NOW])); }
  static now() { return NOW; }
};
globalThis.window = globalThis;
const lib = createRequire(import.meta.url);
for (const name of ["article-view", "veille-view", "data-loader"]) lib(`../cockpit/lib/${name}.js`);
const DL = window.cockpitDataLoader;

const panel = fs.readFileSync(new URL("../cockpit/panel-veille.jsx", import.meta.url), "utf8");
function cut(from, to) {
  const a = panel.indexOf(from), b = panel.indexOf(to, a);
  if (a < 0 || b < 0) throw new Error(`repère introuvable dans panel-veille.jsx : ${a < 0 ? from : to}`);
  return panel.slice(a, b);
}
const P = new Function("fmt", cut("  const HOUR = 3600000", "  // Les lignes d'origine, déjà lues") + cut("  const { when } = fmt;", "  // ── Pièces")
  + "return { TABS, buildModel, firstReads, dueFrom };")(fmtAt());

let failed = 0;
function check(name, got, want) {
  const a = JSON.stringify(got), b = JSON.stringify(want);
  console.log((a === b ? "ok   " : "FAIL ") + name);
  if (a !== b) { failed++; console.log(`  attendu : ${b}\n  obtenu  : ${a}`); }
}

// ── De quoi remplir la base ──
const iso = (t) => new Date(t).toISOString(), ago = (hours) => iso(NOW - hours * HOUR);
const WORDS = "abricot bateau cerise domino érable fanfare girafe hamac igloo jardin kayak lanterne marteau navire ocarina pélican quartz renard sapin tortue ursuline violon wagon xylophone yourte zèbre".split(" ");
let n = 0;
const row = (source, title, at, more) => ({ id: "l" + ++n, source, title, url: "https://exemple.test/" + n, summary: "Un texte de la source, assez long pour être lu.", category: "released", date_published: at, date_fetched: at, fetch_date: at.slice(0, 10), ...more });
const filler = (source, hours, more) => row(source, `${WORDS[n % 26]} ${WORDS[(n * 7 + 3) % 26]} ${n}`, ago(hours), more);
const announced = (type, title, due, more) => row("AniList", `[${type}] ${title}`, ago(24 * 30), { summary: "Studio : Studio Exemple · Un synopsis.", category: "upcoming", date_published: due, fetch_date: "2026-12-22", ...more });
// Le modèle de l'onglet, comme il le calcule à l'ouverture.
async function open(id, corpus, table, rows) {
  const base = new Map([[table, rows]]);
  window.sb = { query: async (t, params) => interroge(base, t, new URLSearchParams(params)).lignes };
  DL.invalidateCache();
  await DL.loadPanel(id);
  return P.buildModel(window[corpus], await DL.cache[P.TABS[corpus].rows], P.TABS[corpus], NOW);
}
const anime = (rows) => open("anime", "ANIME_DATA", "anime_articles", rows);
const press = Array.from({ length: 220 }, (_, i) => filler(["Alpha", "Bêta", "Gamma", "Delta"][i % 4], 1 + i / 3));   // trois jours, plus que les 200 lignes lues

// ── Une sortie se reconnaît à sa source, un article à la sienne ──
{
  const m = await anime([
    ...press, filler("Alpha", 2, { category: "industry" }), filler("Alpha", 2, { category: "upcoming" }), row("AlloCiné News", "[EXCLU] Une rencontre avec la monteuse", ago(3)), row("AlloCiné News", "[EXCLU] Le bêtisier du tournage", ago(24 * 18)),
    announced("TV", "Le phare englouti", "2027-01-01T00:00:00Z"), announced("TV Special", "Une nuit au phare", "2027-01-09T00:00:00Z"), announced("Music", "La chanson des marées", "2026-12-01T00:00:00Z"),
    announced("PV", "Marée haute", "2027-10-01T00:00:00Z"), announced("CM", "Le gardien", "2027-10-02T00:00:00Z"), announced("Movie", "Le phare, le film", "2026-11-01T00:00:00Z"),
  ]);
  check("chaque œuvre annoncée est une sortie, quel que soit son genre, et porte un nom français", m.releases.map((r) => [r.title, r.kind]),
    [["La chanson des marées", "Clip"], ["Une nuit au phare", "Épisode spécial"], ["Marée haute", "Bande-annonce"], ["Le gardien", "Anime"], ["Le phare englouti", "Série"]]);
  check("aucune n'est prise pour un article", m.items.filter((x) => x.source === "AniList").length, 0);
  check("un article dont le titre s'ouvre sur un crochet reste un article", m.items.filter((x) => /^\[EXCLU\]/.test(x.title)).map((x) => x.title), ["[EXCLU] Une rencontre avec la monteuse"]);
  check("un vieil article ne fait pas croire à trois semaines d'actualités : ni période, ni hausse en trop", [m.spans.map((s) => s.label), m.busy], [["1 jour", "Tout"], null]);
  check("les rubriques ne promettent pas des sorties : la collecte y range tout article qu'elle ne reconnaît pas", m.cats.map((c) => c.label), ["Films et séries", "À venir", "Industrie"]);
}

// ── Annoncée sans date ──
{
  const seen = "2026-12-12T07:04:10Z", same = "2026-12-12T07:04:09Z";
  const m = await anime([
    ...press, announced("TV", "Sans date, revue ce matin", null), announced("TV", "Sans date, disparue des annonces", null, { fetch_date: "2026-12-01" }),
    announced("TV", "Ancienne ligne à l'heure de sa collecte", same, { date_fetched: seen }), announced("OVA", "Daté", "2027-01-01T00:00:00Z"),
    announced("Movie", "Sorti ce matin, lu à minuit", "2026-12-22T00:00:00Z", { source: "TMDB", date_fetched: "2026-12-22T00:20:00Z" }),
  ]);
  check("une œuvre sans date ferme la marche et le dit, l'heure de la collecte n'en est pas une", m.releases.map((r) => [r.title, P.dueFrom(r, NOW)]),
    [["Sorti ce matin, lu à minuit", "dès aujourd'hui"], ["Daté", "en 2027"], ["Ancienne ligne à l'heure de sa collecte", "date inconnue"], ["Sans date, revue ce matin", "date inconnue"]]);
}
{
  const lines = await DL.cache[P.TABS.ANIME_DATA.rows], later = P.buildModel(window.ANIME_DATA, lines, P.TABS.ANIME_DATA, new Date("2027-02-02T09:00").getTime());
  check("un 1er janvier est une année seule : encore annoncé en février", later.releases.some((r) => r.title === "Daté"), true);
}
{
  const m = await anime([...press, announced("TV", "Annonce d'avant", "2027-05-01T00:00:00Z", { source: "MyAnimeList" }), announced("TV", "Annonce tenue à jour", "2027-05-01T00:00:00Z")]);
  const alone = await anime([...press, announced("TV", "Annonce d'avant", "2027-05-01T00:00:00Z", { source: "MyAnimeList" })]);
  check("les annonces d'avant AniList s'effacent devant les siennes", [m, alone].map((x) => x.releases.map((r) => r.title)), [["Annonce tenue à jour"], ["Annonce d'avant"]]);
}
check("quand vient la première sortie", [["2026-12-01", false], ["2026-12-22", true], ["2027-01-09", true], ["2027-10-01", false]].map(([day, exact]) => P.dueFrom({ at: new Date(day + "T00:00").getTime(), exact }, NOW)),
  ["dès ce mois-ci", "dès aujourd'hui", "dès le 9 janv.", "dès octobre"]);

// ── Ce qu'on lit d'une sortie ──
{
  const said = async (summary) => { const [r] = (await anime([announced("TV", "Le phare", "2027-01-01T00:00:00Z", { summary })])).releases; return [r.studio, r.text]; };
  check("studio, puis synopsis", await said("Studio : Studio Exemple · Un synopsis. Deux phrases."), ["Studio Exemple", "Un synopsis. Deux phrases."]);
  check("d'anciennes lignes disent la date en anglais : elle ne se lit pas", [await said("Studio : Studio Exemple \u2014 Diffusion prévue : October 2027 · Un synopsis."), await said("Studio : Studio Exemple \u2014 Diffusion prévue : October 2027")],
    [["Studio Exemple", "Un synopsis."], ["Studio Exemple", ""]]);
  check("ni studio ni synopsis : rien, pas une ligne de service", [await said("Studio : Studio inconnu \u2014 Diffusion prévue : October 2027"), await said("Studio : Studio inconnu")], [[null, ""], [null, ""]]);
  check("un synopsis coupé en plein mot finit sur un mot entier, et le dit", await said("Studio : Studio Exemple · " + "phare ".repeat(60).slice(0, 320)), ["Studio Exemple", "phare ".repeat(53).trim() + "…"]);
  const whole = "phare ".repeat(52) + "éteinte.";
  check("un synopsis de cette longueur qui finit sa phrase reste entier", [whole.length, await said("Studio : Studio Exemple · " + whole)], [320, ["Studio Exemple", whole]]);
}

// ── Un article daté du futur ──
{
  const m = await open("gaming_news", "GAMING_DATA", "gaming_articles", [filler("Alpha", 2, { category: "releases" }), row("Bêta", "Le salon ouvre en janvier", iso(NOW + 20 * DAY), { category: "upcoming", date_fetched: ago(4) })]);
  check("il compte à son arrivée, il ne disparaît pas", m.items.map((x) => [x.source, (NOW - x.at) / HOUR, x.catLabel]), [["Alpha", 2, "Jeux"], ["Bêta", 4, "À venir"]]);
}

// ── Ce qui passe en tête ──
const front = (m, corpus, read = {}) => P.firstReads(m, P.TABS[corpus], {}, read);
{
  const story = ["Alpha", "Bêta", "Gamma"].map((s, i) => row(s, "Zanzibar Quetzal remporte la finale de Kirghizie" + ["", " hier soir", " sans trembler"][i], ago(2 + i), { category: "foot" }));
  const alone = Array.from({ length: 12 }, (_, i) => filler(["Delta", "Epsilon", "Zeta", "Eta"][i % 4], 3 + i, { category: "foot" }));
  const m = await open("sport", "SPORT_DATA", "sport_articles", [...story, ...alone]);
  check("un seul sujet, même repris trois fois, laisse de la place aux derniers arrivés, un par source", front(m, "SPORT_DATA").map((b) => [b.title, b.entries.map((e) => e.meta.replace(/^.*: /, "").replace(/, \d.*$/, ""))]),
    [["À lire d'abord", ["Alpha, Bêta, Gamma"]], ["Derniers arrivés", ["Delta", "Epsilon", "Zeta", "Eta"]]]);
  const three = ["Zanzibar Quetzal", "Kirghizie Wolfram", "Ouagadougou Basalte"].flatMap((name, k) => ["Alpha", "Bêta"].map((s, i) => row(s, name + ["", " hier soir"][i], ago(2 + k + i / 2), { category: "foot" })));
  check("trois sujets se suffisent", front(await open("sport", "SPORT_DATA", "sport_articles", [...three, ...alone]), "SPORT_DATA").map((b) => [b.title, b.entries.length]), [["À lire d'abord", 3]]);
}
{
  const out = (source, title, days, summary) => row(source, title, ago(24 * days), { section: "claude", summary });
  const m = await open("claude", "CLAUDE_DATA", "articles", [
    out("Claude Code Releases", "v9.1.0", 6, "What's changed Added an offline mode"), out("Claude Code Releases", "v9.1.1", 3, "What's changed Fixed a crash"), out("Claude Code Releases", "v9.1.2", 1, "What's changed Fixed a leak"),
    out("Anthropic SDK Python", "v1.4.0", 6, "Features client: add an offline mode"), ...[1, 2, 3].map((i) => out("Anthropic SDK Python", "v1.4." + i, 6 - i, "")),
    out("Claude Agent SDK", "v0.9.1", 5, "What's changed Fixed a typo"), out("Claude Agent SDK", "v0.9.2", 4, ""), out("Anthropic SDK TS", "aws-sdk-v1.2.3", 6, "Bug Fixes client: retry once"),
  ]);
  const [block = { entries: [] }] = front(m, "CLAUDE_DATA");
  check("une nouveauté reste sept jours, avec ce qui l'a suivie ; chaque autre produit est nommé une fois", [block.entries.map((e) => [e.title, e.points, e.later]), block.foot],
    [[["Claude Code 9.1.0", ["Added an offline mode"], "Les 9.1.1 et 9.1.2, sorties depuis, n'apportent que des corrections."], ["SDK Python 1.4.0", ["Add an offline mode"], "Les 1.4.1 à 1.4.3, sorties depuis, n'ont pas de notes."]], "Sans nouveauté\u00a0: Agent SDK\u00a00.9.2, SDK TypeScript AWS\u00a01.2.3."]);
  check("des nouveautés toutes lues ne laissent pas la ligne sans elles", front(m, "CLAUDE_DATA", Object.fromEntries(block.entries.map((e) => [e.item.id, { ts: 1 }]))), []);
  const calm = await open("claude", "CLAUDE_DATA", "articles", [out("Claude Code Releases", "v9.1.1", 3, "What's changed Fixed a crash"), out("Claude Agent SDK", "v0.9.1", 5, ""), out("Anthropic SDK TS", "aws-sdk-v1.2.3", 1, "Bug Fixes client: retry once"), out("Anthropic SDK TS", "sdk-v1.9.1", 4, "")]);
  check("une semaine où rien n'apporte de neuf se dit aussi : aucun produit ne manque", front(calm, "CLAUDE_DATA").map((b) => [b.title, b.entries.length, b.foot]), [["Dernières versions", 0, "Sans nouveauté\u00a0: Claude Code\u00a09.1.1, Agent SDK\u00a00.9.1, SDK TypeScript\u00a01.9.1 et AWS\u00a01.2.3."]]);
}

// ── En hausse ──
{
  const past = Array.from({ length: 24 }, (_, i) => filler("Source " + (i % 3), 25 + i * 8, { section: "llm" })), today = WORDS.slice(0, 12).map((w, i) => row("Source " + i, "Zanzibar Quetzal Kirghizie " + w, ago(1 + i / 2), { section: "llm" }));
  const m = await open("updates", "VEILLE_DATA", "articles", [...today, ...past]);
  check("des articles comparés à des articles, même quand ceux du jour ne font qu'un sujet", [m.busy.line, m.busy.title, m.stories.length], ["Modèles, 12 contre 3", "12 articles depuis hier, 3 par jour d'habitude", 1]);
}

// ── Un flux qui ne date pas ses articles ──
{
  const undated = (hours) => row("Sans date", "Le pont fermé " + WORDS[hours % 26], ago(hours), { category: "paris", date_published: null });
  const m = await open("news", "NEWS_DATA", "news_articles", [...press, undated(5), undated(9), undated(24 * 20)]);
  const shown = m.items.filter((x) => x.source === "Sans date");
  check("il s'affiche, à son heure de collecte ; plus vieux que la page lue, non", shown.map((x) => (NOW - x.at) / HOUR), [5, 9]);
  check("et prend sa place dans la liste", m.items.findIndex((x) => x.source === "Sans date") > 5, true);
}

// ── Formats, jours ──
{
  const kind = async (...titles) => { const m = await open("anime", "ANIME_DATA", "anime_articles", titles.map((t, i) => row("Alpha", t, ago(1 + i)))); return m.items.map((x) => x.kind); };
  check("bandes-annonces, au pluriel aussi", await kind("Les bandes-annonces de la semaine", "New trailers for the season", "Une bande-annonce pour le phare"), ["trailer", "trailer", "trailer"]);
  check("une critique se reconnaît, pas le verbe ni l'adjectif", await kind("Critique du phare", "Le phare : critique d'un naufrage", "Notre critique du phare", "Un ancien développeur critique le studio", "Une situation critique au studio"), ["review", "review", "review", null, null]);
  const dayName = new Function("fmt", cut("  const HOUR = 3600000", "  // Les lignes d'origine, déjà lues") + cut("  const { when } = fmt;", "  function byDay(") + "return dayName;")(fmtAt());
  check("un jour d'il y a plus de dix mois porte son année", [new Date(2025, 11, 20, 9), new Date(2026, 11, 5, 9)].map((d) => dayName(d.getTime(), NOW).replace(/\u00a0/g, " ")), ["Samedi 20 décembre 2025", "Samedi 5 décembre"]);
}

console.log(failed ? `\n${failed} test(s) en échec` : "\nTous les tests passent");
process.exit(failed ? 1 : 0);
