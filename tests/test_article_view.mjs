// Verrouille cockpit/lib/article-view.js : ce qu'on retire d'un article venu
// des flux, ce qu'on garde, et comment il se nomme. Textes inventés.
// Run: node tests/test_article_view.mjs
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
globalThis.cockpitDataLoader = { stripHtml: (h) => String(h).replace(/<\/?[a-zA-Z][^>]*>/g, "").replace(/&lt;/g, "<").replace(/&amp;/g, "&").trim() };
const A = require("../cockpit/lib/article-view.js");

let failures = 0;
function check(name, got, want) {
  const a = JSON.stringify(got), b = JSON.stringify(want);
  if (a === b) { console.log(`ok   ${name}`); return; }
  failures++;
  console.log(`FAIL ${name}\n  attendu : ${b}\n  obtenu  : ${a}`);
}
const read = (over) => A.read({ id: 1, source: "Le Journal", title: "Un titre", summary: "", url: "https://exemple.fr/a", ...over });
const DASH = "\u2014", NB = "\u00a0";

// ── Titres ──
check("tiret cadratin et emoji retirés, ponctuation double insécable", read({ title: `🚀 Paris ${DASH} une surprise ?` }).title, `Paris, une surprise${NB}?`);
check("un titre en capitales redevient une phrase, les sigles restent", read({ title: "ACME REPORTS RECORD GROWTH IN THE US MARKET" }).title, "ACME reports record growth in the US market");
check("une étiquette de flux part, un nom sans capitale reste", [read({ title: "NEWS: the grid holds" }).title, read({ title: "xkcd en français" }).title], ["The grid holds", "xkcd en français"]);
check("un mot entre chevrons n'est pas une balise", read({ title: "Essayer <widget-lite> en <em>local</em>" }).title, "Essayer <widget-lite> en local");
check("un titre de commit coupé se complète par son résumé", read({ title: "Update the parser and the reader: new op…", summary: "Update the parser and the reader: new options for tables (#12) Voilà." }).title, "Update the parser and the reader: new options for tables");
check("LaTeX d'arXiv lisible", read({ source: "Arxiv CS.AI", title: "The $k$-server ch\\^ateau problem" }).title, "The k-server château problem");
check("un drapeau part comme un emoji, le nom d'une chronique aussi", [read({ title: "🇫🇷 Le réseau tient" }).title, read({ title: "Game and watch : un jeu à finir" }).title], ["Le réseau tient", "Un jeu à finir"]);
check("un titre interminable finit sur un mot", read({ title: "mot ".repeat(90).trim() }).title.length <= 241, true);
check("étiquette de la collecte retirée d'un ancien titre", read({ title: "OpenAI Blog | updates - A new model" }).title, "A new model");
check("titre absent", read({ title: "" }).title, "Sans titre");

// ── Versions ──
const v = read({ source: "Anthropic SDK TS", title: "aws-sdk-v1.2.3", summary: "Features api: add a thing api: add another thing Bug Fixes client: retry once" });
check("une version porte le nom de son produit et de sa partie", [v.title, v.release.version], ["SDK TypeScript AWS 1.2.3", "1.2.3"]);
check("ses notes redeviennent une liste groupée", v.notes, [{ title: "Nouveautés", items: ["Add a thing", "Add another thing"] }, { title: "Corrections", items: ["Retry once"] }]);
check("les notes de l'Agent SDK aussi, sans l'adresse du paquet", read({ source: "Claude Agent SDK", title: "v0.2.1", summary: "New Features Added a tool Internal/Other Changes Updated bundled files Bug Fixes Fixed a leak PyPI: https://exemple.fr/p/1 pip install paquet==0.2.1" }).notes,
  [{ title: "Nouveautés", items: ["Added a tool"] }, { title: "Entretien", items: ["Updated bundled files"] }, { title: "Corrections", items: ["Fixed a leak"] }]);
check("un nom de code garde sa minuscule en tête de note", read({ source: "Claude Code Releases", title: "v2.1.0", summary: "What's changed on_failure hooks now retry" }).notes, [{ title: null, items: ["on_failure hooks now retry"] }]);
const named = [["AutoGPT Releases", "🚀 AutoGPT Platform v0.12.5"], ["Simon Willison", "llm 0.37.3"]].map(([source, title]) => ({ source, title }));
check("un titre qui dit déjà le nom du produit reste celui d'un article", named.map((x) => [read(x).title, read(x).release]), [["AutoGPT Platform v0.12.5", null], ["llm 0.37.3", null]]);
check("... et sa version se reconnaît quand même", named.map((x) => A.releaseOf(x.source, x.title)),
  [{ product: "AutoGPT Platform", part: null, version: "0.12.5", own: false }, { product: "llm", part: null, version: "0.37.3", own: false }]);
check("un numéro en fin de phrase n'est pas une version", A.releaseOf("OpenAI Blog", "Introducing a model 6.3"), null);
check("un ancien titre, avec l'étiquette de la collecte, est aussi une version", read({ source: "Claude Code Releases", title: "Claude Code | claude - v2.1.322" }).title, "Claude Code 2.1.322");
check("un numéro d'une source inconnue reste un titre", read({ title: "v2.1.0" }).release, null);

// ── Résumés ──
const text = (summary, over) => read({ summary, ...over }).text;
check("en-tête d'arXiv", text("arXiv:2610.01234v1 Announce Type: new Abstract: We study a small problem.", { source: "Arxiv CS.LG" }), "We study a small problem.");
check("renvoi de WordPress et mots-clés", [text("Une phrase entière. The post Un titre appeared first on Le Journal."), text("A plugin that adds files. Tags: python , files")], ["Une phrase entière.", "A plugin that adds files."]);
check("ponctuation double insécable jusqu'au bout", text("Une question se pose : que faire ? On verra."), `Une question se pose${NB}: que faire${NB}? On verra.`);
check("capitale si le début est retiré, sinon le texte tel quel", [text("REPORTAGE. au bord du lac, une usine."), text("datasette-files range des fichiers.")], ["Au bord du lac, une usine.", "datasette-files range des fichiers."]);
check("titre répété en tête du texte", text("Un long titre. La suite du texte.", { title: "Un long titre" }), "La suite du texte.");
check("sommaire collé devant le texte", text("Contents What changes for teams Getting started Today, we are opening the beta to everyone who asked for it.", { source: "Claude Blog (miroir)" }), "Today, we are opening the beta to everyone who asked for it.");
check("légende d'image de Google AI : rien plutôt que ça", text("Colorful banner with abstract shapes", { source: "Google AI Blog" }), "");
check("adresses et « Read more » en fin de texte", text("The grid holds. [https://exemple.fr/longue-adresse] Read more"), "The grid holds.");
const whole = "Première phrase, assez longue pour compter dans le calcul de la moitié. ".repeat(12);
check("coupé par la collecte : dernière phrase entière, et ça se dit", /moitié\. \[…\]$/.test(text(whole.slice(0, 800))), true);
check("la longueur se compte comme la collecte, un emoji pour un signe", /\[…\]$/.test(text("🚀 " + whole.slice(0, 798))), true);
check("un texte complet sans point final garde son dernier mot", text("Un emploi pas tout à fait comme les autres, " + "mot ".repeat(50) + "sous le sapin").endsWith("sous le sapin"), true);
check("les points de suspension de la source restent, une seule fois", text("La source coupe ici [...]"), "La source coupe ici…");

// ── Noms ──
check("noms de sources", ["Claude Blog (miroir)", "Arxiv CS.AI", "OpenAI Blog", "France 24", null, DASH].map(A.sourceName), ["Blog de Claude", "arXiv CS.AI", "OpenAI", "France 24", null, null]);
check("la ligne qui situe un article", [A.byline(read({ source: "Arxiv CS.AI", section: "papers" }), "21 déc."), A.byline(read({ source: "OpenAI Blog", section: "updates" }), "21 déc."), A.byline(v, null)],
  ["arXiv CS.AI, recherche, 21 déc.", "OpenAI, 21 déc.", "Nouvelle version"]);
{
  const now = Date.parse("2026-12-22T12:00:00Z"), at = (date_published, over) => A.publishedAt({ date_published, date_fetched: "2026-12-20T06:00:00Z", ...over }, now);
  check("date d'un article : sa parution, ou son arrivée si la source l'annonce dans le futur ou se tait",
    [at("2026-12-19T08:00:00Z"), at("2027-01-27T00:00:00Z"), at(null), at("bientôt"), at(null, { date_fetched: null, fetch_date: "2026-12-20" }), at(null, { date_fetched: null })],
    ["2026-12-19T08:00:00Z", "2026-12-20T06:00:00Z", "2026-12-20T06:00:00Z", "2026-12-20T06:00:00Z", "2026-12-20", null]);
}
check("un magazine généraliste n'est pas de la régulation", ["MIT Tech Review", "AI Snake Oil", "CNIL"].map((source) => read({ source, section: "reg" }).sectionName), ["Analyses", "Analyses", "Régulation"]);
check("rubrique nommée, ou rien", [read({ section: "papers" }).sectionName, read({ section: "autre" }).sectionName], ["Recherche", null]);
check("un extrait finit sur une phrase, sinon sur un mot", [A.excerpt("Une phrase. Une autre phrase plus longue.", 18), A.excerpt("Des mots sans fin de phrase ici", 18)], ["Une phrase.", "Des mots sans fin…"]);
check("« 4. » ne finit pas une phrase", A.excerpt("Voici la liste numéro 4. Puis la suite du texte", 30), "Voici la liste numéro 4. Puis…");

if (failures) { console.error(`\n${failures} échec(s)`); process.exit(1); }
console.log("\nTout passe.");
