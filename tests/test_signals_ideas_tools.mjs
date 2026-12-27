// Tests des onglets Signaux, Carnet d'idées et Veille outils
// (cockpit/lib/data-loader.js) + garde-fous textuels sur leurs panels.
//
// Ce que ces tests verrouillent :
//   - Signaux : l'axe des semaines se calcule à partir des dates (il était
//     écrit en dur de S06 à S17) ; l'historique suit les semaines du
//     calendrier (zéro pour une semaine sans mention) ; une seule lecture
//     légère du wiki date les termes, dès le Brief ; les sources se lisent
//     par domaine, avec un lien http(s) seulement ; ce qui
//     monte se lit sur quatre semaines pleines, jamais sur la semaine entamée ;
//     un écart de hasard, un pic retombé ou une semaine de panne n'est ni une
//     hausse ni une baisse ; une idée refusée ou ratée garde son texte.
//   - Atlas : son adresse n'est ni dans le code, ni dans un lien suivi ; un profil
//     qui n'a pas été lu ne passe pas pour une adresse absente.
//   - Carnet d'idées : une base vide donne un carnet vide (plus les idées de
//     démonstration) ; « mis à jour » vient des lignes ; aucun score inventé ;
//     une dictée se coupe sans rien perdre ; une ancienne étape garde sa place ;
//     les pistes ne viennent que de termes nouveaux ou en hausse, et une
//     piste traitée laisse sa place à la suivante.
//   - Veille outils : catalogue complet (pagination), fraîcheur lue dans les
//     données, une table en échec ne se fait plus passer pour une liste vide ;
//     la commande à copier est isolée de la prose et complétée ; une recherche
//     parcourt les trois vues, et une demande dite en français y trouve une fiche
//     écrite en anglais ; la ligne d'une bande dit à quoi sert l'outil ; un geste
//     aboutit même si l'onglet est quitté, et un refus ne passe jamais
//     inaperçu ; une synthèse se range avec les nouveautés de son relevé.
//   - Wiki : un terme se reconnaît dans un texte sans se tromper de mot, et les
//     concepts liés se retrouvent sous leurs différentes écritures ; une lecture
//     ratée se refait ; une date à venir n'est jamais « aujourd'hui » ; un lien
//     repart de la liste entière, le geste retour retrouve la sienne.
//   - Radar : sans note, ni axe ni panne ; le jour des notes ne se dit qu'une
//     fois ; le cadran garde un rayon fini.
//   - Forme : sans aucun relevé, une source arrêtée propose encore sa reprise.
//
// Run: node tests/test_signals_ideas_tools.mjs
import { fmtAt } from "./kit.mjs";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const require = createRequire(import.meta.url);

globalThis.window = {};
globalThis.DOMParser = class {
  parseFromString(raw) { return { body: { textContent: String(raw).replace(/<[^>]*>/g, " ") } }; }
};
require(path.join(ROOT, "cockpit", "lib", "article-view.js"));   // titres et sources remis en ordre
require(path.join(ROOT, "cockpit", "lib", "data-loader.js"));
const DL = globalThis.window.cockpitDataLoader;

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

const WT = require(path.join(ROOT, "cockpit", "lib", "wiki-tooltip.js"));

// Mardi 24 novembre 2026, midi UTC : la semaine ISO en cours commence le lundi 23 (S48).
const NOW = Date.parse("2026-11-24T12:00:00Z");
const row = (term, week_start, mention_count, sources = []) => ({ term, week_start, mention_count, sources });

// ── signalWeekAxis : 12 lundis consécutifs, tirés des dates ──
{
  const axis = DL.signalWeekAxis("2026-11-23", 12).map((a) => a.iso);
  check("axe : 12 semaines, jusqu'à celle de référence", [axis.length, axis[0], axis[11]], [12, "2026-09-07", "2026-11-23"]);
  checkTrue("axe : des lundis consécutifs", axis.every((iso, i) => i === 0 || Date.parse(iso) - Date.parse(axis[i - 1]) === 7 * 86400000));
  check("axe : le passage d'année", DL.signalWeekAxis("2027-01-04", 3).map((a) => a.iso), ["2026-12-21", "2026-12-28", "2027-01-04"]);
  check("axe : une date de milieu de semaine se ramène au lundi", DL.signalWeekAxis("2026-11-26", 1)[0].iso, "2026-11-23");
  check("axe : date illisible → vide", DL.signalWeekAxis("n'importe quoi", 12), []);
}

// ── signalSourceView : domaine, lien http(s) seulement, intitulé du slug ──
{
  const a = DL.signalSourceView("https://techcrunch.com/2026/11/24/meta-brings-its-muse-ai-assistant-directly-into-instagram-dms/");
  check("source : domaine sans www", DL.signalSourceView("https://www.langchain.com/blog/series-c").domain, "langchain.com");
  check("source : lien conservé", a.href, "https://techcrunch.com/2026/11/24/meta-brings-its-muse-ai-assistant-directly-into-instagram-dms/");
  check("source : intitulé tiré du slug", a.hint, "Meta brings its muse ai assistant directly into instagram dms");
  check("source : identifiant numérique, pas d'intitulé", DL.signalSourceView("https://arxiv.org/abs/2611.26711").hint, "");
  const js = DL.signalSourceView("javascript:alert(1)");
  check("source : schéma non web → aucun lien", js.href, null);
  check("source : vide → aucun lien", DL.signalSourceView("").href, null);
}

// ── buildSignalsFromDB : semaine de référence, absents, historique calendaire ──
{
  const wiki = [
    { slug: "valuation-de-mod-les", name: "Évaluation de modèles", category: "general", first_seen: "2026-04-06" },
    { slug: "agents-ia", name: "Agents IA", category: "agents", first_seen: "2026-04-04" },
    { slug: "tool-use", name: "Tool use", category: "agents", first_seen: "2026-04-16" },
  ];
  const rows = [
    // Agents IA : présent cette semaine, absent de S46 (trou), en hausse
    row("Agents IA", "2026-11-23", 9, ["https://example.com/a-b-c-d", "https://example.com/x-y-z-w"]),
    row("Agents IA", "2026-11-16", 6),
    row("Agents IA", "2026-11-02", 4),
    // Évaluation de modèles : présent cette semaine (nom accentué → fiche wiki)
    row("Évaluation de modèles", "2026-11-23", 3, ["https://example.com/a-b-c-d", "https://example.com/x-y-z-w"]),
    // Tool use : vu la semaine dernière en « new », absent cette semaine
    row("Tool use", "2026-11-16", 3),
    // Ancien : plus vu depuis l'été, hors fenêtre de 12 semaines
    row("Prompt engineering", "2026-07-27", 2),
  ];
  const built = DL.buildSignalsFromDB(rows, wiki, NOW);
  const by = Object.fromEntries(built.signals.map(s => [s.name, s]));
  check("signaux : semaine de référence = la plus récente en base", built.weeks[11].iso, "2026-11-23");
  check("signaux : semaine en cours détectée", built.week_in_progress, true);
  check("signaux : aucun retard", built.weeks_behind, 0);
  check("signaux : axe joint à la forme", built.weeks.length, 12);
  check("signaux : hors fenêtre → retiré", by["Prompt engineering"], undefined);

  check("absent : 0 mention cette semaine", by["Tool use"].mention_count, 0);
  check("absent : garde sa dernière semaine et ses mentions", [by["Tool use"].last_seen_iso, by["Tool use"].history.slice(-2)], ["2026-11-16", [3, 0]]);

  // Historique calendaire : S46 sans mention vaut 0, elle n'est plus sautée.
  check("historique : semaines calendaires avec zéros", by["Agents IA"].history.slice(-4), [4, 0, 6, 9]);

  check("wiki : catégorie trouvée par le nom accentué", by["Évaluation de modèles"].category, "Fondamentaux");
  check("wiki : première apparition datée par la fiche", by["Agents IA"].first_seen_iso, "2026-04-04");
  check("wiki : slug de la fiche transmis", by["Évaluation de modèles"].wiki_slug, "valuation-de-mod-les");
  check("identifiant stable (watchlist) inchangé", by["Évaluation de modèles"].id, "sg-évaluation-de-modèles");

  check("tri : par mentions de la semaine, absents à la fin", built.signals.map(s => s.mention_count), [9, 3, 0]);
  checkTrue("plus d'alertes de watchlist fabriquées", built.signals.every(s => !("alerts" in s)));

  // Une semaine complète passée : plus « en cours », un retard d'une semaine.
  const old = DL.buildSignalsFromDB([row("Agents IA", "2026-11-02", 5)], wiki, NOW);
  check("ancien : retard compté en semaines", old.weeks_behind, 3);
  check("ancien : pas « en cours »", old.week_in_progress, false);
  check("table vide → null", DL.buildSignalsFromDB([], wiki, NOW), null);
}

// ── signalSourceTitles : une requête par URL et par session, valeurs citées ──
{
  const asked = [];
  globalThis.window.sb = {
    query: async (t, s) => {
      asked.push([t, s]);
      return [{ url: "https://a.example/x,y", title: "Titre A", source: "Blog A" }];
    },
  };
  const urls = ["https://a.example/x,y", "https://b.example/z", "javascript:alert(1)"];
  const first = await DL.signalSourceTitles(urls);
  check("titres : table articles", asked[0] && asked[0][0], "articles");
  const qs = decodeURIComponent(asked[0][1]);
  checkTrue("titres : URL entre guillemets (virgule protégée)", qs.includes('"https://a.example/x,y"'), qs);
  checkTrue("titres : schéma non web jamais envoyé", !qs.includes("javascript"), qs);
  check("titres : titre trouvé", first["https://a.example/x,y"].title, "Titre A");
  check("titres : URL sans article absente", first["https://b.example/z"], undefined);
  await DL.signalSourceTitles(urls);
  check("titres : mis en cache pour la session", asked.length, 1);
}

// ── loadPanel("signals") : base vide → état vide, plus la démonstration ──
{
  globalThis.window.SIGNALS_DATA = { week: "S17", signals: [{ id: "demo", name: "agent memory", trend: "rising" }] };
  globalThis.window.sb = { query: async () => [] };
  DL.invalidateCache();
  await DL.loadPanel("signals");
  check("signaux vides : plus aucun signal de démo", globalThis.window.SIGNALS_DATA.signals, []);
  check("signaux vides : aucune semaine", globalThis.window.SIGNALS_DATA.weeks, []);
}

// ── Le wiki en bref : lu une fois au démarrage, il date les termes partout ──
{
  const W = globalThis.window, V = require(path.join(ROOT, "cockpit", "lib", "signals-view.js"));
  require(path.join(ROOT, "cockpit", "lib", "brief-view.js"));
  const monday = DL.signalWeekAxis(new Date().toISOString().slice(0, 10), 1)[0].iso;
  const concepts = [{ slug: "neuf", name: "Terme neuf", category: "agents", first_seen: monday, summary_beginner: "Une définition." }];
  let asked = [], mute = false;
  const warn = console.warn;
  console.warn = () => {};
  W.sb = { query: async (table, how = "") => {
    if (table === "wiki_concepts") { asked.push(how); if (mute) throw new Error("503"); return concepts; }
    return table === "signal_tracking" ? [row("Terme neuf", monday, 3)] : [];
  } };
  const start = async () => {
    asked = [];
    Object.assign(W, { SIGNALS_DATA: {}, IDEAS_DATA: {}, WIKI_DATA: { _raw: [] } });
    DL.invalidateCache();
    const data = await DL.bootTier1();
    DL.hydrateGlobalsFromTier1();
    return data;
  };
  const trend = () => V.readSignals(W.SIGNALS_DATA).terms[0].trend;

  await start();
  check("wiki en bref : dès le Brief, un terme nouveau l'est", trend(), "new");
  checkTrue("wiki en bref : une lecture légère, 200 lignes au plus", asked.length === 1 && /^select=slug,name,category,first_seen,summary_beginner&/.test(asked[0]) && /limit=200$/.test(asked[0]), asked.join(" | "));
  await DL.T2.wiki_terms(); await DL.loadPanel("signals"); await DL.loadPanel("ideas");
  check("wiki en bref : les définitions soulignées, Signaux et le Carnet s'en servent", [asked.length, trend()], [1, "new"]);
  await DL.loadPanel("wiki");
  check("wiki en bref : l'onglet Wiki garde sa lecture complète", [asked.length, /summary_beginner/.test(asked[1])], [2, false]);

  mute = true;
  const partial = await start();
  check("wiki pas lu : le Brief garde ses signaux et n'en dit rien", [W.SIGNALS_DATA.signals.length, partial.offline, W.briefView.missing(partial.failed)], [1, false, []]);
  await DL.loadPanel("signals"); await DL.loadPanel("ideas");
  check("wiki pas lu : redemandé, et nommé là où il compte", [asked.length, DL.unread("signals"), DL.unread("ideas")], [3, ["les définitions des termes"], []]);
  mute = false;
  await DL.loadPanel("ideas");
  check("wiki pas lu : le Carnet le redemande à la visite suivante", trend(), "new");
  console.warn = warn;

  const tips = fs.readFileSync(path.join(ROOT, "cockpit", "lib", "wiki-tooltip.js"), "utf8");
  checkTrue("wiki en bref : les définitions soulignées n'ont plus de lecture à elles", /T2\.wiki_terms\(\)/.test(tips) && !/sb\.query/.test(tips));
}

// ── Carnet d'idées ──
{
  const empty = DL.buildIdeasFromDB([]);
  check("idées : base vide → liste vide", empty.ideas, []);

  const rows = [
    { id: "a", title: "Idée A", description: "Première phrase. Suite.", sector: "other", status: "promoted", labels: ["x"], created_at: "2026-04-14T05:50:23Z", updated_at: "2026-04-27T07:46:41Z" },
    { id: "b", title: "Idée B", description: "", notes: "Une note", sector: "saas", status: "seed", labels: [], created_at: "2026-11-20T10:00:00Z", updated_at: "2026-11-23T12:00:00Z" },
  ];
  const built = DL.buildIdeasFromDB(rows);
  const a = built.ideas.find(i => i.id === "a");
  check("idées : aucun impact inventé", a.impact, null);
  check("idées : aucun effort inventé", a.effort, null);
  checkTrue("idées : plus de compteur « touchée » ni d'alignement", !("touched_count" in a) && !("alignment" in a));
  check("idées : notes et description séparées", [built.ideas.find(i => i.id === "b").body, built.ideas.find(i => i.id === "b").notes], ["", "Une note"]);
  check("idées : ideaFromRow exposé pour le panel", DL.ideaFromRow(rows[1]).title, "Idée B");

  // loadPanel("ideas") sur une base vide : les idées de démonstration partent.
  globalThis.window.IDEAS_DATA = { ideas: [{ id: "id5", title: "Démo" }], stages: [{ id: "seed" }] };
  globalThis.window.SIGNALS_DATA = { signals: [] };
  globalThis.window.sb = { query: async () => [] };
  DL.invalidateCache();
  await DL.loadPanel("ideas");
  check("carnet vide : plus d'idée de démo", globalThis.window.IDEAS_DATA.ideas, []);
  check("carnet vide : le cadre (étapes) reste", globalThis.window.IDEAS_DATA.stages, [{ id: "seed" }]);
}

// ── Veille outils ──
{
  const built = DL.buildVeilleOutils(
    [
      { id: 1, category: "_summary", run_date: "2026-05-11", title: "Ancienne" },
      { id: 2, category: "_summary", run_date: "2026-09-28", title: "Récente" },
      { id: 3, category: "jarvis_applicable", run_date: null, created_at: "2026-09-28T08:00:00Z", title: "Piste" },
      { id: 4, category: "other_news", run_date: "2026-04-25", title: "Vieille piste" },
    ],
    [{ id: "e1", last_seen: "2026-09-30", added_date: "2026-04-25" }, { id: "e2", last_seen: null, added_date: "2026-10-02" }],
    [{ id: "p1", last_seen: "2026-08-31" }]
  );
  check("veille : synthèse du relevé le plus récent", built.summary.title, "Récente");
  check("veille : date de relevé reprise de created_at", built.items.find(i => i.id === 3).run_date, "2026-09-28");
  check("veille : dernier relevé", built.last_run, "2026-09-28");
  check("catalogue : dernier relevé (last_seen ou ajout)", built.eco_last_seen, "2026-10-02");
  check("panorama : dernier relevé", built.pano_last_seen, "2026-08-31");

  const f = DL.veilleFreshness("2026-09-28", 14, NOW);
  check("fraîcheur : le jour du relevé, ancien au-delà du seuil", f, { iso: "2026-09-28", stale: true });
  check("fraîcheur : récent sous le seuil", DL.veilleFreshness("2026-11-20", 14, NOW).stale, false);
  check("fraîcheur : sans date, on ne présume rien", DL.veilleFreshness(null, 14, NOW), { iso: null, stale: false });

  // Catalogue complet : la lecture suit les pages (plus de plafond à 500),
  // et une table illisible est signalée au lieu de passer pour vide.
  const pages = [];
  globalThis.window.VEILLE_OUTILS_DATA = {};
  globalThis.window.sb = {
    query: async (t, s) => {
      pages.push([t, s]);
      if (t === "ai_landscape") throw new Error("503");
      if (t === "claude_ecosystem") {
        const off = Number((s.match(/offset=(\d+)/) || [])[1] || 0);
        const n = off === 0 ? 1000 : 143;
        return Array.from({ length: n }, (_, i) => ({ id: "e" + (off + i), name: "Outil " + (off + i), status: "active" }));
      }
      return [];
    },
  };
  DL.invalidateCache();
  await DL.loadPanel("veille-outils");
  const VO = globalThis.window.VEILLE_OUTILS_DATA;
  check("catalogue : toutes les pages lues", VO.ecosystem.length, 1143);
  checkTrue("catalogue : ordre stable pour paginer", pages.some(([t, s]) => t === "claude_ecosystem" && s.includes("id.asc") && s.includes("offset=1000")));
  check("panorama en échec : signalé", VO.failed, { veille: false, ecosystem: false, panorama: true });
  check("panorama en échec : promesse rejetée retirée du cache", "ai_landscape" in DL.cache, false);
}

// ── Termes du wiki : reconnaître un concept dans un texte, sans se tromper ──
{
  const concepts = [
    { slug: "agents", name: "Agents IA" }, { slug: "multi", name: "Systèmes multi-agents" },
    { slug: "rag", name: "RAG (Retrieval-Augmented Generation)" }, { slug: "moe", name: "MoE (Mixture of Experts)" },
    { slug: "transformer", name: "Transformer" }, { slug: "eval", name: "Évaluation de modèles" },
    { slug: "act", name: "AI Act (Règlement européen)" },
  ];
  const { find } = WT.matcher(concepts);
  const said = (text, seen) => find(text, seen).map((m) => text.slice(m.start, m.end) + " > " + m.slug);
  check("terme : accents, petits mots et pluriels", said("Une evaluation des modèles récente."), ["evaluation des modèles > eval"]);
  check("terme : le nom le plus long gagne", said("Des systèmes multi-agents, puis des agents IA."), ["systèmes multi-agents > multi", "agents IA > agents"]);
  check("terme : un seul emploi par concept", said("RAG ici, RAG là."), ["RAG > rag"]);
  check("terme : pas la fiche qu'on est en train de lire", said("Un RAG et un MoE.", new Set(["rag"])), ["MoE > moe"]);
  check("terme : un sigle garde ses majuscules", said("Un rag, un moe."), []);
  check("terme : une précision ne compte que si c'est un vrai nom", said("Mixture of experts, selon le règlement européen."), ["Mixture of experts > moe"]);
  check("terme : « transformer » en tête de phrase est un verbe", find("Transformer un texte. Un Transformer le lit.").map((m) => m.start), [25]);
  check("terme : jamais au milieu d'un mot", said("Des agents IArmy, un RAGtime."), []);
  check("article : un sigle est cité en mot entier, majuscules ou pas", ["Cloud storage, leverage.", "Run rag add.", "Retrieval-augmented generation explained."].map(WT.mentions("RAG (Retrieval-Augmented Generation)")), [false, true, true]);
  check("terme : un nom sans vrai mot ne se cherche pas", ["C++", "De la", "???", "Agents IA"].map((name) => WT.matcher([{ slug: "s", name }]).find("c'est ici, de la part des agents IA").length), [0, 0, 0, 1]);
  check("terme : aucun concept, rien à trouver", WT.matcher([]).find("RAG"), []);
  check("concepts liés : une seule clé pour plusieurs écritures", ["modele-frontier", "Modèles frontier"].map(WT.key), ["modele frontier", "modele frontier"]);
  check("concepts liés : orthographe anglaise ou française", WT.key("quantization"), WT.key("Quantisation"));
  check("première phrase : seule, entière", WT.firstSentence("Une IA qui agit. Elle planifie."), "Une IA qui agit.");
  check("première phrase : coupée au mot si elle est trop longue", WT.firstSentence("Un deux trois quatre cinq.", 15), "Un deux trois…");

  const brief = (name, text) => WT.brief(text, name);
  check("définition : ne redit pas le nom écrit au-dessus", [
    brief("Boussoles", "Une boussole est un outil de marin. Elle guide."), brief("Mirages", "Les mirages en IA sont quand on voit de travers."),
    brief("Demi-tour", "Demi-tour = revenir sur ses pas."), brief("Grand large", "Le Grand large, c'est la haute mer."),
    brief("Phare", "C'est une tour allumée la nuit."), brief("Élingue (Sling)", "L'élingue (Sling) est l'amie des grues."),
  ], ["Un outil de marin.", "Quand on voit de travers.", "Revenir sur ses pas.", "La haute mer.", "Une tour allumée la nuit.", "L'amie des grues."]);
  check("définition : une élision oubliée est remise", [WT.elide("Tous ensemble plutôt que un par un, pour que elle tienne. Que un seul manque !"), WT.elide("Que uni soit le mot."), brief("Rameurs", "Avancer plutôt que un par un. Ensemble.")],
    ["Tous ensemble plutôt qu'un par un, pour qu'elle tienne. Qu'un seul manque !", "Que uni soit le mot.", "Avancer plutôt qu'un par un."]);
  check("définition : reste entière quand le nom n'en est pas le sujet", [
    brief("Tandem (Duo)", "Avec deux selles, un tandem en vaut deux."), brief("Phare", "Un phare est devenu rare."),
    brief("Boussole", "Une boussole permet de s'orienter."), brief("Navigation", "Un marin est un homme de mer."), brief("Vide", ""),
  ], ["Avec deux selles, un tandem en vaut deux.", "Un phare est devenu rare.", "Une boussole permet de s'orienter.", "Un marin est un homme de mer.", ""]);

  // Le réseau manque au réveil du téléphone, puis revient.
  let tries = 0;
  const warn = console.warn;
  console.warn = () => {};
  const ask = WT.once(async () => { tries += 1; if (tries < 3) throw new Error("503"); return ["lu"]; }, 30000);
  const got = [await ask(0), await ask(29999), await ask(30000), await ask(59999), await ask(60000), await ask(60001)];
  console.warn = warn;
  check("termes : une lecture ratée se refait trente secondes après, une bonne se garde", [got, tries], [[null, null, null, null, ["lu"], ["lu"]], 3]);
}

// ── Wiki et Radar : phrases et mise en forme ──
// Ces fonctions précèdent le premier JSX des deux panels : on exécute ces
// morceaux tels quels, un mardi à midi.
class Noon extends Date {
  constructor(...given) { if (given.length) super(...given); else super(NOW); }
  static now() { return NOW; }
}
const pureOf = (file, from, to, out, ...given) => {
  const src = fs.readFileSync(path.join(ROOT, "cockpit", file), "utf8"), a = src.indexOf(from), b = src.indexOf(to);
  checkTrue(`${file} : le morceau testé est là`, a > 0 && b > a);
  return new Function("Date", "fmt", src.slice(a, b) + `\nreturn { ${out} };`)(Noon, ...given);
};
const plain = (s) => (typeof s === "string" ? s.replace(/\u00a0/g, " ") : s);
{
  const P = pureOf("panel-wiki.jsx", "// ── Dates et phrases", "// ── Les concepts", "when, cited, past, news", fmtAt(Noon));
  const when = (d, inText) => plain(P.when(d, inText)), cited = (c) => plain(P.cited(c));
  check("date : aujourd'hui, hier, puis le jour", ["2026-11-24", "2026-11-23", "2026-11-12", "2025-04-01"].map((d) => when(d)), ["aujourd'hui", "hier", "12 nov.", "1er avr. 2025"]);
  check("date : dans une phrase, en toutes lettres", when("2026-11-12", true), "le 12 novembre");
  check("date : à venir, ce n'est pas aujourd'hui", when("2026-11-26"), "26 nov.");
  check("date : absente ou illisible, rien", [null, "", "bientôt"].map((d) => when(d)), [null, null, null]);
  check("article : une date à venir est écartée", ["2026-11-24", "2026-11-20T09:00:00+00:00", "2026-12-03", null].map(P.past), ["2026-11-24", "2026-11-20T09:00:00+00:00", null, null]);
  check("citations : jamais, une fois, plusieurs", [cited({ count: 0 }), cited({ count: 1, last: "2026-11-23" }), cited({ count: 12, since: "2026-04-03", last: "2026-11-12" }), cited({ count: 3 })],
    ["Pas encore cité.", "Cité une fois, hier.", "Cité 12 fois depuis avril 2026, la dernière le 12 novembre.", "Cité 3 fois."]);
  const c = (short, since, last) => ({ short, since, last }), old = c("Ancien", "2026-04-01", "2026-10-02");
  const news = (list) => P.news(list).filter(Boolean).map(plain);
  check("nouvelle : ce que la semaine a cité", news([old, c("Un", "2026-04-01", "2026-11-24"), c("Deux", "2026-04-01", "2026-11-19")]), ["3 concepts, 2 cités en 7 jours"]);
  check("nouvelle : un concept arrive", news([old, c("Neuf", "2026-11-22", "2026-11-24")]), ["2 concepts, 1 cité en 7 jours", "Nouveau : Neuf"]);
  check("nouvelle : rien de récent, le dernier jour connu", news([old]), ["1 concept, aucun cité depuis le 2 octobre"]);
  check("nouvelle : aucune date, aucun jour inventé", news([c("Muet", null, null)]), ["1 concept, aucun cité pour l'instant"]);
}
{
  const P = pureOf("panel-radar.jsx", "// ── Les axes", "  const at = (m, r)", "readAxes, news, layout", fmtAt(Noon));
  const line = (axis, label, score, assessed, history = [], more = {}) => ({ axis, axis_label: label, score, last_assessed: assessed, history, ...more });
  const read = (rows) => P.readAxes(DL.buildRadar(rows), rows), news = (rows) => P.news(read(rows).axes).map(plain);
  const day = "2025-03-08", later = "2025-06-20";
  const eight = ["Agents & automation", "Code & intégration", "Éthique", "Fondamentaux LLM", "MLOps", "Prompt", "RAG", "Business"].map((label, i) => line("a" + i, label, i === 2 ? 3 : i ? 1 : 0, day));

  check("radar : une table vide ne donne aucun axe", read([]).axes, []);
  check("radar : le meilleur et le plus bas, puis l'âge des notes", news(eight), ["Éthique à 60, Agents & automation à zéro", "Notes figées depuis mars 2025"]);
  check("radar : plusieurs axes à égalité se comptent", [news(eight.map((r, i) => (i > 6 ? { ...r, score: 0 } : r))), news(eight.map((r) => ({ ...r, score: 0 })))],
    [["Éthique à 60, 2 axes à zéro", "Notes figées depuis mars 2025"], ["Tous les axes sont à zéro", "Notes figées depuis mars 2025"]]);
  check("radar : des notes prises sur deux mois", news([...eight.slice(1), line("a8", "Vision", 2, later)]), ["Éthique à 60, 6 axes à 20", "Notes prises entre mars 2025 et juin 2025, figées depuis"]);
  check("radar : un seul axe, sans date", news([line("a0", "Agents", 2, null)]), ["Agents à 40"]);
  check("radar : seul l'axe noté à part donne sa date", read([...eight, line("a8", "Vision", 1, later)]).axes.filter((a) => a.apart).map((a) => a.label), ["Vision"]);
  const past = [{ date: "2025-03-08", score: 1, reason: "première note" }, { date: "2025-03-29", score: 1.5, reason: 'challenge "Les bases" (+0.5)' }];
  check("radar : l'historique, du plus récent au plus ancien, sans le gain compté sur cinq",
    [past, JSON.stringify(past)].map((h) => read([line("a0", "Agents", 1.5, day, h)]).axes[0].history.map((x) => [x.date, x.score, plain(x.reason)])),
    Array(2).fill([["2025-03-29", 30, "défi « Les bases »"], ["2025-03-08", 20, "première note"]]));

  const drawn = [1, 2, 3, 8].map((n) => P.layout(read(eight.slice(0, n)).axes, 360));
  checkTrue("cadran : un rayon fini, quel que soit le nombre d'axes", drawn.every((d) => d.r >= 40 && d.r <= 180 && Number.isFinite(d.height)), JSON.stringify(drawn.map((d) => [d.r, d.height])));
  const inside = (d, width) => d.marks.every((m) => {
    const wide = Math.max(...m.lines.map((s) => s.length)) * 8.3, left = m.side === "end" ? m.x - wide : m.side === "start" ? m.x : m.x - wide / 2;
    return left >= -width / 2 - 1 && left + wide <= width / 2 + 1;
  });
  const long = (at) => eight.map((r, i) => (i === at ? { ...r, axis_label: "Anticonstitutionnellement" } : r));
  checkTrue("cadran : aucune étiquette ne sort de sa place", inside(drawn[3], 360));
  checkTrue("cadran : un nom interminable se coupe, où qu'il soit", [0, 1, 2, 5].every((at) => inside(P.layout(read(long(at)).axes, 320), 320)));
}

// ── Signaux : ce qui monte, sur quatre semaines pleines contre les quatre d'avant ──
const dayShort = (iso) => new Date(String(iso).slice(0, 10) + "T12:00:00").toLocaleDateString("fr-FR", { day: "numeric", month: "short" });
{
  const src = fs.readFileSync(path.join(ROOT, "cockpit", "panel-signals.jsx"), "utf8");
  const P = require(path.join(ROOT, "cockpit", "lib", "signals-view.js"));

  // Le 24 novembre est un mardi : la semaine du 23 est entamée, les huit d'avant sont pleines.
  const mondays = DL.signalWeekAxis("2026-11-23", 9).map((w) => w.iso);
  const series = (term, counts, weeks = mondays) => counts.map((n, i) => n && row(term, weeks[i], n)).filter(Boolean);
  const wiki = [
    { slug: "agents", name: "Agents IA", first_seen: "2026-04-01" }, { slug: "bench", name: "Benchmarks", first_seen: "2026-04-01" },
    { slug: "neuf", name: "Terme neuf", first_seen: "2026-11-24" },
  ];
  const lens = (rows, at = NOW, health) => P.readSignals({ ...DL.buildSignalsFromDB(rows, wiki, at), _raw: rows }, { health, now: at });
  const flat = series("Agents IA", [10, 10, 10, 10, 10, 10, 10, 10, 1]);
  const rows = [
    ...flat,
    ...series("Benchmarks", [2, 2, 2, 2, 5, 5, 5, 5, 0]),
    ...series("GraphRAG", [1, 1, 1, 1, 6, 6, 6, 6, 0]),
    ...series("LangChain", [5, 5, 5, 5, 2, 1, 1, 1, 0]),
    ...series("MCP", [1, 0, 1, 0, 0, 1, 0, 0, 0]),
    ...series("Quantisation", [4, 4, 4, 4, 5, 5, 5, 5, 0]),
    ...series("Inférence", [10, 10, 10, 10, 12, 12, 11, 11, 0]),
    ...series("Model serving", [5, 5, 5, 5, 8, 8, 6, 6, 0]),
    ...series("Distillation", [2, 2, 2, 2, 14, 6, 3, 1, 0]),
    ...series("Tokenisation", [6, 6, 6, 6, 0, 1, 1, 9, 0]),
    ...series("Terme neuf", [0, 0, 0, 0, 0, 0, 0, 0, 3]),
    ...series("Terme sans fiche", [0, 0, 0, 0, 0, 0, 0, 0, 3]),
  ];
  const seen = lens(rows), t = Object.fromEntries(seen.terms.map((x) => [x.name, x]));
  check("tendance : la semaine entamée ne compte pas", [t["Agents IA"].now, t["Agents IA"].before, t["Agents IA"].trend], [40, 40, "steady"]);
  check("tendance : monte, avec le nombre d'avant", [t["Benchmarks"].trend, t["Benchmarks"].now, P.gap(t["Benchmarks"])], ["up", 20, "contre 8 avant"]);
  check("tendance : baisse, avec le nombre d'avant", [t["LangChain"].trend, t["LangChain"].now, P.gap(t["LangChain"])], ["down", 5, "contre 20 avant"]);
  check("tendance : rien n'a changé", P.gap(t["Agents IA"]), "autant qu'avant");
  check("tendance : quatre de plus, c'est trop peu", [t["Quantisation"].delta, t["Quantisation"].trend], [4, "steady"]);
  check("tendance : six de plus sur quarante, c'est stable", [t["Inférence"].delta, t["Inférence"].trend], [6, "steady"]);
  check("tendance : huit de plus sur vingt, c'est encore du hasard", [t["Model serving"].delta, t["Model serving"].trend], [8, "steady"]);
  check("tendance : un pic retombé n'est pas une hausse", [t["Distillation"].delta, t["Distillation"].trend, t["Distillation"].back], [16, "steady", true]);
  check("tendance : un creux remonté n'est pas une baisse", [t["Tokenisation"].delta, t["Tokenisation"].trend, t["Tokenisation"].back], [-13, "steady", true]);
  check("tendance : moins d'une mention par semaine, c'est rare", t["MCP"].trend, "rare");
  check("tendance : nouveau, daté par le wiki, compté dès la semaine entamée", [t["Terme neuf"].trend, t["Terme neuf"].now, t["Terme neuf"].over, P.gap(t["Terme neuf"])], ["new", 3, "depuis le 23 nov.", "nouveau"]);
  check("tendance : sans fiche datée, jamais « nouveau »", t["Terme sans fiche"].trend, "rare");
  check("ordre : nouveau d'abord, puis la plus forte hausse", seen.rising.map((x) => x.name), ["Terme neuf", "GraphRAG", "Benchmarks"]);
  check("en-tête : seul dans son cas, un terme est nommé", P.headline(seen), "Terme neuf apparaît, 2\u00a0termes montent, LangChain baisse");
  check("en-tête : rien ne monte", P.headline(lens([...flat, ...series("LangChain", [5, 5, 5, 5, 2, 1, 1, 1, 0])])), "Rien ne monte, LangChain baisse");
  check("en-tête : rien ne bouge", P.headline(lens(flat)), "Rien ne bouge nettement en ce moment");

  // Trois semaines d'encore avant suffisent à dire si un terme sort d'un creux ou d'un pic.
  const twelve = DL.signalWeekAxis("2026-11-23", 12).map((w) => w.iso), long = (term, counts) => series(term, counts, twelve);
  const hollow = long("Agents IA", [20, 22, 21, 12, 13, 12, 13, 20, 21, 22, 22, 2]), climb = long("Benchmarks", [2, 1, 2, 2, 2, 1, 2, 6, 7, 6, 7, 1]);
  const wave = lens([...hollow, ...long("LangChain", [3, 3, 2, 9, 8, 8, 8, 3, 2, 3, 2, 0])]);
  check("en-tête : revenu au niveau d'avant son creux, un terme « remonte »", [P.headline(wave), wave.rising[0].again, wave.down[0].again], ["Agents IA remonte, LangChain baisse", true, true]);
  check("en-tête : plus haut que tout ce qu'on lui connaît, il « monte »", [P.headline(lens(climb)), lens(climb).rising[0].again], ["Benchmarks monte", false]);
  check("en-tête : au pluriel, « remontent » vaut pour tous", [[...hollow, ...long("MCP", [9, 8, 9, 2, 2, 3, 2, 8, 9, 8, 9, 0])], [...hollow, ...climb]].map((list) => P.headline(lens(list))), ["2\u00a0termes remontent", "2\u00a0termes montent"]);
  check("en-tête : tombé plus bas que jamais, il ne revient à rien", lens(long("LangChain", [6, 7, 6, 6, 7, 6, 7, 1, 1, 0, 1, 0])).down[0].again, false);
  const aside = new Function("fmt", "gap", "state", src.slice(src.indexOf("function aside("), src.indexOf("function Term(")) + "\nreturn aside;")({ n: String, dayShort }, P.gap, (x) => (x.delta > 0 ? "retombé" : "remonté"));
  check("fiche : à côté du nombre, celui d'avant et ce qu'il était", [wave.rising[0], wave.down[0], t["Distillation"], t["Quantisation"], t["Agents IA"], t["Terme neuf"]].map((x) => aside(x, x.history.length === 12 ? wave : seen)),
    ["contre 50 avant, dans un creux", "contre 33 avant, lors d'un pic", "contre 8 avant, déjà retombé", "contre 16 avant", "autant qu'avant", "nouveau dans la veille"]);

  // La veille passe chaque jour : un mardi sans relevé, elle est arrêtée. Un lundi, son premier passage est peut-être à venir.
  const read = (day) => [{ pipeline_id: "daily_digest", status: "failing", data_last_seen: day + "T00:00:00+00:00" }];
  const monday = Date.parse("2026-11-30T12:00:00Z"), tuesday = Date.parse("2026-12-01T12:00:00Z");
  check("lundi matin : la semaine finie compte, rien n'est arrêté", [lens(flat, monday).stale, lens(flat, monday).terms[0].now, lens(flat, monday, read("2026-11-29")).stale], [false, 31, false]);
  check("lundi après une panne : la semaine coupée ne compte pas", [lens(flat, monday, read("2026-11-24")).stale, lens(flat, monday, read("2026-11-24")).terms[0].now], [true, 40]);
  check("mardi sans relevé : arrêté", lens(flat, tuesday).stale, true);
  const halted = lens(flat, Date.parse("2026-12-15T12:00:00Z"));
  check("relevé arrêté : dit, et sa dernière semaine ne compte pas", [P.headline(halted), halted.terms[0].now, halted.last], ["Relevé arrêté depuis la semaine du 23 nov.", 40, "23 nov."]);

  // Le chargeur lit douze semaines depuis aujourd'hui : après un arrêt, l'axe commence avant ses lignes.
  check("relevé arrêté : une semaine non lue n'est pas un zéro", [halted.weeks[0].iso, halted.terms[0].history], [mondays[0], [10, 10, 10, 10, 10, 10, 10, 10, 1]]);
  const ten = DL.signalWeekAxis("2026-11-23", 10).map((w) => w.iso), hole = lens(series("Agents IA", [10, 10, 10, 10, 0, 10, 10, 10, 10, 1], ten));
  check("une semaine de panne : sautée, ni zéro ni baisse", [hole.terms[0].history[4], hole.terms[0].now, hole.terms[0].before, hole.terms[0].trend], [null, 40, 40, "steady"]);
  const short = lens(series("Agents IA", [0, 0, 0, 10, 10, 10, 10, 10, 1]));
  check("moins de huit semaines pleines : aucune fausse hausse", [P.headline(short), short.rising.length, short.terms[0].trend, P.gap(short.terms[0])], ["Trop peu de semaines pour comparer", 0, "steady", ""]);
  const young = lens(series("Agents IA", [0, 0, 0, 0, 0, 0, 10, 10, 1]));
  check("moins de quatre semaines pleines : le nombre dit combien", [young.over, young.terms[0].now], ["en 2 semaines", 20]);

  // Une semaine lue trois jours sur sept n'est pas une semaine creuse.
  const cutAt = (at, share, base = 60) => lens([...mondays.map((w, i) => row("Agents IA", w, i === at ? Math.round(base * share) : base)), ...series("Benchmarks", [2, 2, 2, 2, 9, 9, 9, 9, 0])]);
  const thin = cutAt(6, 0.4), told = (l) => [l.partial, l.terms.find((x) => x.name === "Agents IA").trend];
  check("semaine lue en partie : écartée et dite, aucune fausse baisse", [told(thin), thin.over, thin.terms[0].history[6]], [[[mondays[6]], "steady"], "en 4 semaines", 24]);
  check("semaine un peu creuse, ou trop peu de mentions pour en juger : elle compte", [cutAt(6, 0.75).partial, cutAt(6, 0.4, 20).partial], [[], []]);

  // Les semaines se comptent en temps universel, quel que soit le fuseau de l'appareil.
  check("lundi 23 h 30 UTC : encore lundi ; mardi 0 h 30 UTC : arrêté", [Date.UTC(2026, 10, 30, 23, 30), Date.UTC(2026, 11, 1, 0, 30)].map((at) => lens(flat, at).stale), [false, true]);

  // Ancien comptage : plus de mentions que d'articles relevés, sous le plafond de dix.
  const counted = (olds) => lens(mondays.map((w, i) => row("RAG", w, i <= olds ? 20 : 2, ["https://a.fr/1", "https://a.fr/2"])));
  check("comptage plus strict : daté de la semaine qui suit la dernière ancienne", [counted(5).stricter, counted(5).loose], [mondays[6], false]);
  check("comptage large : encore en service, c'est dit", [counted(8).stricter, counted(8).loose, counted(7).loose], [null, true, true]);
  check("comptage plus strict : toutes les semaines comparées suivent la nouvelle règle", [counted(-1).stricter, counted(-1).loose], [null, false]);

  // Une source annonce ses webinaires à la date où ils auront lieu.
  const { datedArticles, articleRows } = new Function("WEEK", "fmt", src.slice(src.indexOf("function datedArticles("), src.indexOf("// Le wiki explique le terme")) + "\nreturn { datedArticles, articleRows };")(7 * 86400000, fmtAt(Noon));
  const news = datedArticles([{ href: "a", week: "2026-11-16" }, { href: "b", week: "2026-11-23" }, { href: "c", week: "2026-11-23" }],
    { a: { title: "Webinaire", date: "2027-01-28T00:00:00+00:00" }, b: { title: "Article", date: "2026-11-29T20:00:00+00:00" } });
  check("articles : une date d'après la semaine de lecture cède la place à cette semaine", news.map((a) => [a.title || a.href, a.date || a.week]),
    [["Article", "2026-11-29T20:00:00+00:00"], ["c", "2026-11-23"], ["Webinaire", "2026-11-16"]]);
  const shown = (...list) => articleRows(list).map((a) => [a.href, a.title, a.meta]);
  check("articles : les versions d'un produit sur une ligne, qui ouvre la dernière",
    shown({ href: "3", source: "Outil Releases", title: "v1.2.3", date: "2026-11-24" }, { href: "x", source: "Arxiv CS.AI", title: "\u{1F680} Un article", date: "2026-11-23" }, { href: "2", source: "Outil Releases", title: "sdk-v1.2.2", date: "2026-11-20" }),
    [["3", "Outil, 2 versions", "Dernière\u00a0: 1.2.3, aujourd'hui"], ["x", "Un article", "arXiv CS.AI, hier"]]);
  check("articles : une version porte le nom de son produit",
    shown({ href: "1", source: "Outil Releases", title: "v1.2.3", date: "2026-11-24" }, { href: "2", source: "Outil Releases", title: "Outil Atelier v0.9.1", date: "2026-11-22" }, { href: "3", source: "Un carnet", title: "paquet 0.4a1", date: "2026-11-21" }),
    [["1", "Outil 1.2.3", "aujourd'hui"], ["2", "Outil Atelier 0.9.1", "dimanche"], ["3", "paquet 0.4a1", "Un carnet, samedi"]]);
  check("articles : republié sous une autre adresse, un article ne paraît qu'une fois, à sa dernière date",
    shown({ href: "2", source: "Un carnet", title: "Un grand tour", date: "2026-11-24" }, { href: "x", source: "Un autre", title: "Un grand tour", date: "2026-11-23" }, { href: "1", source: "Un carnet", title: "Un Grand Tour", date: "2026-11-20" }),
    [["2", "Un grand tour", "Un carnet, aujourd'hui"], ["x", "Un grand tour", "Un autre, hier"]]);
  check("articles : sans titre, deux adresses d'une même source restent deux lignes",
    shown({ href: "1", source: "Un carnet", title: "", hint: "Une adresse", week: "2026-11-16" }, { href: "2", source: "Un carnet", title: "", hint: "Une autre", week: "2026-11-16" }).map((r) => r[1]), ["Une adresse", "Une autre"]);
  check("articles : deux phrases qui finissent par un numéro restent deux articles",
    shown(...["3.15", "3.14"].map((n) => ({ href: n, source: "Un carnet", title: `Ce qui change dans Python ${n}`, date: "2026-11-21" }))).map((r) => r[1]), ["Ce qui change dans Python 3.15", "Ce qui change dans Python 3.14"]);
  check("articles : sans titre, l'adresse et la semaine", shown({ href: "1", domain: "exemple.fr", hint: "Un titre lisible", week: "2026-11-16" }, { href: "2", domain: "exemple.fr", hint: "", week: "2026-11-16" }),
    [["1", "Un titre lisible", "exemple.fr, semaine du 16 nov."], ["2", "Article sur exemple.fr", "semaine du 16 nov."]]);

  check("nom : le sigle, puis ce qu'il abrège", P.splitName("RAG (Retrieval-Augmented Generation)"), { short: "RAG", long: "Retrieval-Augmented Generation" });
  check("nom : sans parenthèse, entier", P.splitName("Agents IA"), { short: "Agents IA", long: null });

  // En faire une idée, depuis Signaux ou depuis la Revue : la même fenêtre
  // (Shell.IdeaSheet), et la ligne garde son origine.
  require(path.join(ROOT, "cockpit", "nav.js"));
  const { linkedIdea } = globalThis.window.cockpitNav, term = { labels: ["rag"], related_trends: ["RAG (Retrieval-Augmented Generation)"] };
  const made = linkedIdea("Un test maison #veille", term, "2026-11-24T12:00:00Z");
  check("idée : reliée au terme, avec les libellés écrits en plus", [made.title, made.labels, made.related_trends, made.status, made.created_at], ["Un test maison", ["rag", "veille"], ["RAG (Retrieval-Augmented Generation)"], "seed", "2026-11-24T12:00:00Z"]);
  check("idée : le début proposé, laissé tel quel, fait un titre", linkedIdea("RAG : ", term).title, "RAG");
  check("idée : l'article d'origine reste dans la description", linkedIdea("À creuser", { description: "Vu dans la revue" }).description, "Vu dans la revue");
  check("idée : des libellés seuls, ou rien, n'en font pas une", [linkedIdea("#veille", term), linkedIdea("  ", {})], [null, null]);
}

// ── Carnet d'idées : lire ce qu'on écrit, ranger, proposer ──
// Ces fonctions précèdent le premier JSX du panel : on exécute ce morceau tel quel.
{
  require(path.join(ROOT, "cockpit", "nav.js"));
  const src = fs.readFileSync(path.join(ROOT, "cockpit", "panel-ideas.jsx"), "utf8");
  const from = src.indexOf("// ── Lire"), to = src.indexOf("// ── Écrire");
  checkTrue("carnet : le morceau testé est là", from > 0 && to > from);
  class Clock extends Date { constructor(...a) { super(...(a.length ? a : [NOW])); } static now() { return NOW; } }
  const P = new Function("fmt", "TITLE_LONG", "Date", src.slice(from, to) + "\nreturn { readNote, seat, news, when, excerpt, leadsFrom };")(fmtAt(Clock), 110, Clock);

  check("noter : un titre et ses libellés", P.readNote("Un minuteur pour le thé #Cuisine"), { title: "Un minuteur pour le thé", body: "", labels: ["cuisine"] });
  check("noter : la deuxième ligne est la description", P.readNote("Un minuteur\nQui sonne deux fois"), { title: "Un minuteur", body: "Qui sonne deux fois", labels: [] });
  check("noter : des libellés seuls ne font pas une idée", P.readNote("#cuisine #voix").title, "");
  const said = "Il attend la fin de chaque étape avant de passer à la suivante, et on lui répond sans toucher l'écran.";
  check("dicter : la première phrase fait le titre, le reste suit", P.readNote(`Un minuteur qui lit la recette à voix haute. ${said} #cuisine`),
    { title: "Un minuteur qui lit la recette à voix haute", body: said, labels: ["cuisine"] });
  const flow = "un minuteur qui lit la recette à voix haute et qui attend la fin de chaque étape avant de passer à la suivante sans qu'on ait à toucher l'écran";
  const cut = P.readNote(flow);
  checkTrue("dicter sans phrase : titre coupé au mot, texte entier gardé", cut.body === flow && cut.title.endsWith("…") && flow.startsWith(cut.title.slice(0, -1) + " "), JSON.stringify(cut));

  const stages = ["seed", "incubating", "maturing", "ready_to_promote", "parked"].map((id) => ({ id }));
  const idea = (o) => ({ id: "a", title: "Idée A", labels: [], signals: [], status: "seed", created_iso: "2026-11-20T10:00:00Z", updated_iso: "2026-11-23T12:00:00Z", ...o });
  const seat = (o, target) => { const s = P.seat(idea(o), stages, target); return [s.status, s.status_db]; };
  check("ranger : une ancienne idée promue va avec les prêtes, son statut est gardé", seat({ status: "promoted" }), ["ready_to_promote", "promoted"]);
  check("ranger : un statut inconnu va avec les parquées", seat({ status: "autre" }), ["parked", "autre"]);
  check("ranger : l'étape visée s'affiche pendant l'écriture", seat({ status: "seed" }, "maturing"), ["maturing", "seed"]);
  check("ranger : le secteur par défaut n'est pas un libellé", P.seat(idea({ labels: ["other", "voix"] }), stages).labels, ["voix"]);

  const say = (...list) => P.news(list.map((o) => P.seat(idea(o), stages)));
  const ready = { status: "ready_to_promote" }, parked = { status: "parked" };
  check("en-tête : carnet vide", say(), "Rien de noté pour l'instant");
  check("en-tête : une idée", say({ updated_iso: "2026-11-20T10:00:00Z" }), "1 idée, notée le 20\u00a0novembre");
  check("en-tête : une idée reprise depuis", say({}), "1 idée, retouchée hier");
  check("en-tête : une idée parquée n'attend plus rien", say(parked), "1 idée, parquée");
  check("en-tête : rien de prêt, la plus récente", say({ updated_iso: "2026-11-20T10:00:00Z" }, {}), "2 idées, la dernière retouchée hier");
  check("en-tête : les prêtes d'abord", say({}, ready), "2 idées, dont 1 prête");
  check("en-tête : prêtes et parquées", say({}, ready, ready, parked), "4 idées, dont 2 prêtes et 1 parquée");
  check("en-tête : toutes parquées", say(parked, parked), "2 idées, toutes parquées");
  check("date : le premier du mois, et l'année si elle change", [P.when("2026-05-01T12:00:00Z"), P.when("2025-12-30T12:00:00Z"), P.when(null)], ["le 1er\u00a0mai", "le 30\u00a0décembre\u00a02025", null]);

  const line = (o) => P.excerpt(idea({ body: "", notes: "", ...o }));
  check("bande : le texte, sinon les notes, les libellés, l'origine", [line({ body: "Un\n\ntexte", notes: "n" }), line({ notes: "n", labels: ["voix"] }), line({ labels: ["voix", "jeux"] }), line({ signals: ["Terme lié"] }), line({})],
    ["Un texte", "n", "voix, jeux", "Repéré dans les signaux", ""]);

  globalThis.window.signalsView = { readSignals: () => ({ terms: [], rising: ["Terme lié", "Terme écarté", "Terme en hausse", "Terme neuf"].map((name) => ({ name })) }) };
  const leads = P.leadsFrom([idea({ signals: ["Terme lié"] })], ["sig:Terme écarté"]);
  check("pistes : ce que Signaux dit en hausse, ni lié ni écarté", leads.map((l) => l.key), ["sig:Terme en hausse", "sig:Terme neuf"]);
  check("pistes : reliées à leur terme, sans phrase à effacer ni libellé qui ne servirait qu'une fois",
    [leads[1].title, "body" in leads[1], leads[1].labels, leads[1].signals], ["Terme neuf", false, [], ["Terme neuf"]]);
  check("pistes : un terme déjà noté à la main n'est plus proposé",
    P.leadsFrom([idea({ title: "terme neuf" }), idea({ title: "Signal Terme lié" })], []).map((l) => l.name), ["Terme écarté", "Terme en hausse"]);

  globalThis.window.signalsView = { readSignals: () => ({ terms: [], rising: ["Un", "Deux", "Trois", "Quatre", "Cinq", "Six", "Sept"].map((name) => ({ name })) }) };
  check("pistes : deux à la fois, et quatre pistes traitées laissent la place aux suivantes", [P.leadsFrom([], []), P.leadsFrom([idea({ signals: ["Deux"] })], ["sig:Un", "sig:Trois", "sig:Quatre"])].map((list) => list.map((l) => l.name)), [["Un", "Deux"], ["Cinq", "Six"]]);

  // Changer d'étape : une idée parquée reprend où elle en était. La base ne retient que « parquée ».
  const c = src.indexOf("  // Les écritures d'une même idée passent"), d = src.indexOf("  // Enregistre les notes tapées");
  checkTrue("étapes : le morceau testé est là", c > 0 && d > c);
  const shelf = {}, book = { ideas: [{ id: "a", status: "maturing" }] };
  let mute = false, gate = null;
  const start = () => new Function("window", "seat", "parsed", "write", "patchIdea", "onScreen", "track", "redraw", "toast", "typo", "why", "brief", "sleep", "PAUSE", "console",
    src.slice(c, d) + "\nreturn { handleMoveStatus, handleResume };")(
    { IDEAS_DATA: book }, (i, stages, to) => ({ ...i, status: to || i.status, status_db: i.status }),
    (key, none) => (key in shelf ? JSON.parse(shelf[key]) : none), (key, value) => { shelf[key] = value; },
    async (id, fields) => { await gate; if (mute) throw new Error("503"); Object.assign(book.ideas[0], fields); },
    {}, () => {}, () => {}, () => {}, String, String, String, async () => {}, 0, { error() {} });
  const now = () => [book.ideas[0].status, JSON.parse(shelf["idea.parkedFrom"]).a];
  await start().handleMoveStatus("a", "parked");
  check("parquer : l'étape quittée est gardée par l'appareil", now(), ["parked", "maturing"]);
  const M = start();                 // l'application rechargée
  await M.handleResume("a");
  check("reprendre : elle retrouve son étape, même après un rechargement", now(), ["maturing", undefined]);
  await M.handleMoveStatus("a", "parked");
  let open;
  gate = new Promise((done) => { open = done; });
  const back = M.handleResume("a");
  await new Promise((done) => setTimeout(done, 0));      // l'écriture est partie
  const again = M.handleMoveStatus("a", "parked");
  open();
  await Promise.all([back, again]);
  check("reprendre : reparquée avant la réponse de la base, son étape n'est pas perdue", now(), ["parked", "maturing"]);
  mute = true;
  check("reprendre : refusée par la base, elle reste parquée et garde son étape", [await M.handleResume("a"), ...now()], [false, "parked", "maturing"]);

  // Les notes restées sur l'appareil : elles repartent seules, sauf si la base a changé depuis.
  const n0 = src.indexOf("  // Les notes tapées dans une fiche"), n1 = src.indexOf("  // L'idée à ouvrir en arrivant"), s1 = src.indexOf("  // Les pistes écartées");
  checkTrue("notes : les morceaux testés sont là", n0 > 0 && n1 > n0 && s1 > d);
  const kit = fs.readFileSync(path.join(ROOT, "cockpit", "ui.jsx"), "utf8"), k0 = kit.indexOf("    follow({ text, from }, now)"), k1 = kit.indexOf("  };", k0);
  const follow = new Function("return {" + kit.slice(k0, k1) + "}")().follow;
  const desk = (held, base) => {
    const sent = [], book = { ideas: [{ id: "a", notes: base, status: "seed" }] }, shelf = { "idea.notes": JSON.stringify({ a: held }) };
    let during = null;
    const M = new Function("window", "seat", "parsed", "write", "patchIdea", "onScreen", "track", "redraw", "toast", "typo", "why", "brief", "sleep", "PAUSE", "console",
      src.slice(n0, n1) + src.slice(c, s1) + "\nreturn { saveNotes, holdNotes, notes, heldNotes };")(
      { IDEAS_DATA: book, UI: { drafts: { follow } } }, (i) => ({ ...i, status_db: i.status }), (key, none) => (key in shelf ? JSON.parse(shelf[key]) : none), (key, value) => { shelf[key] = value; },
      async (id, fields) => { sent.push(fields.notes); if (during) during(); Object.assign(book.ideas[0], fields); }, {}, () => {}, () => {}, () => {}, String, String, String, async () => {}, 0, { error() {} });
    return { ...M, sent, base: () => book.ideas[0].notes, type: (fn) => { during = fn; } };
  };
  const same1 = desk({ text: "Lundi", from: "" }, ""), changed = desk({ text: "Lundi", from: "" }, "Plus complet"), before = desk("Lundi", "Plus complet");
  for (const one of [same1, changed, before]) await one.saveNotes("a");
  check("notes : envoi raté, elles repartent seules si la base n'a pas bougé", [same1.sent, same1.notes], [["Lundi"], {}]);
  check("notes : écrites ailleurs depuis, rien ne part sans geste, et c'est dit", [changed, before].map((one) => [one.sent, one.base(), !!one.heldNotes({ id: "a", notes: "Plus complet" }).moved]), [[[], "Plus complet", true], [[], "Plus complet", true]]);
  await changed.saveNotes("a", true);
  check("notes : « Enregistrer » remplace pour de bon", [changed.base(), changed.notes], ["Lundi", {}]);
  const quick = desk({ text: "Un", from: "" }, "");
  quick.type(() => { quick.holdNotes("a", "Un, deux", quick.notes.a.from); quick.type(null); });
  await quick.saveNotes("a"); await quick.saveNotes("a");
  check("notes : ce qu'on tape pendant l'envoi part ensuite, sans se croire en conflit", [quick.sent, quick.notes], [["Un", "Un, deux"], {}]);

  // La fenêtre d'édition : un texte quitté sans l'enregistrer attend sa réouverture.
  const win = fs.readFileSync(path.join(ROOT, "cockpit", "components-ticket.jsx"), "utf8");
  const a = win.indexOf("const cloneTicket"), b = win.indexOf("// ── Les champs");
  checkTrue("fenêtre d'une idée : le morceau testé est là", a > 0 && b > a);
  const store = {};
  const D = new Function("localStorage", win.slice(a, b) + "\nreturn { readDraft, writeDraft, resume };")(
    { getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = v; } });
  const text = (title) => ({ title, description: "", labels: ["voix"], notes: "" });
  check("texte quitté : rien de gardé au départ", D.readDraft("edit:1"), null);
  D.writeDraft("edit:1", text("Un")); D.writeDraft("new", text("Deux"));
  check("texte quitté : chaque fenêtre retrouve le sien", [D.readDraft("edit:1").title, D.readDraft("new")], ["Un", text("Deux")]);
  D.writeDraft("edit:1", null);
  check("texte quitté : enregistré ou abandonné, il disparaît", [D.readDraft("edit:1"), D.readDraft("new").title], [null, "Deux"]);
  for (let i = 2; i < 8; i++) D.writeDraft("edit:" + i, text("Idée " + i));
  check("texte quitté : les cinq derniers seulement", Object.keys(JSON.parse(store["ticket.drafts"])), ["edit:3", "edit:4", "edit:5", "edit:6", "edit:7"]);
  store["ticket.drafts"] = "{}";
  const now1 = { title: "Titre", description: "", labels: [], notes: "Écrites depuis" };
  D.writeDraft("edit:9", { title: "Titre retouché", description: "", labels: [], notes: "", from: { title: "Titre", description: "", labels: [], notes: "" } });
  const again1 = D.resume(D.readDraft("edit:9"), now1);
  check("texte repris : un champ laissé intact suit la base, un champ retouché reste", [again1.ticket.title, again1.ticket.notes, again1.moved], ["Titre retouché", "Écrites depuis", false]);
  const clash = D.resume(D.readDraft("edit:9"), { ...now1, title: "Changé ailleurs" });
  check("texte repris : un champ changé des deux côtés le dit, et s'en souvient", [clash.ticket.title, clash.moved, clash.base.title], ["Titre retouché", true, "Titre"]);
  check("texte repris : un brouillon d'avant, sans version de départ, revient entier", D.resume(text("Vieux"), now1).ticket, text("Vieux"));
  store["ticket.drafts"] = "{abîmé";
  check("texte quitté : un stock illisible n'empêche rien", [D.readDraft("new"), (D.writeDraft("new", text("Neuf")), D.readDraft("new").title)], [null, "Neuf"]);
}

// ── Veille outils : la commande à copier, la recherche, la date du relevé ──
// Ces morceaux du panel n'ont pas de JSX : on les exécute tels quels.
{
  const src = fs.readFileSync(path.join(ROOT, "cockpit", "panel-veille-outils.jsx"), "utf8");
  const cut = (from, to) => {
    const a = src.indexOf(from), b = src.indexOf(to, a);
    checkTrue(`veille outils : le morceau « ${from} » est là`, a > 0 && b > a);
    return src.slice(a, b);
  };
  const P = new Function([
    cut("// ── Vocabulaire", "// ── Réglages"), cut("// ── Textes", "// Markdown écrit"),
    cut("// ── Comment l'installer", "// ── Fiches"), cut("function surveyDay(", "const invalidate ="),
  ].join("\n") + "\nreturn { placed, installOf, wordsOf, findAll, firstViews, excerpt, gist, priceOf, asideOf, tagsOf, capital, name, plain, isAside, surveyDay };")();

  const how = (hint) => { const i = P.installOf(hint); return i && [i.command || null, i.note || null]; };
  check("installer : la commande d'un côté, la remarque de l'autre", how("npx -y @exemple/serveur (clé requise)"), ["npx -y @exemple/serveur", "Clé requise"]);
  check("installer : un raccourci du relevé devient une vraie commande", how("mcp add exemple https://exemple.fr/mcp"), ["claude mcp add --transport http exemple https://exemple.fr/mcp", null]);
  check("installer : un dépôt abrégé retrouve son adresse", how("git clone exemple/outil puis copier le dossier"), ["git clone https://github.com/exemple/outil", "Puis copier le dossier"]);
  check("installer : l'étape à la main n'est pas copiée", how("npm install exemple && ouvrir le menu"), ["npm install exemple", "Ouvrir le menu"]);
  check("installer : un chemin de menu n'est pas une commande", how("Réglages > Connecteurs > Exemple"), [null, "Réglages > Connecteurs > Exemple"]);
  check("installer : une commande sans son argument n'en est pas une", how("git clone"), [null, "git clone"]);
  check("installer : rien de renseigné", ["\u2014", "n/a", "", null].map(how), [null, null, null, null]);
  check("installer : où la coller", ["/plugin install exemple@catalogue", "npx exemple"].map((h) => P.installOf(h).where), ["Dans Claude Code", "Dans un terminal"]);
  const server = { type: "mcp_server", name: "Exemple MCP Server", slug: "exemple-mcp-server" };
  check("installer : un serveur MCP se déclare dans Claude", ["npx -y @exemple/serveur", "npm install exemple-mcp", "uvx exemple-mcp"].map((h) => P.installOf(h, server).command),
    ["claude mcp add exemple -- npx -y @exemple/serveur", "claude mcp add exemple -- npx -y exemple-mcp", "claude mcp add exemple -- uvx exemple-mcp"]);
  check("installer : ce qui ne se déclare pas tout seul le dit", [P.installOf("pip install exemple", server), P.installOf("npx exemple", { ...server, type: "skill" })].map((i) => [i.command, i.note]),
    [["pip install exemple", "Déclare-le ensuite dans Claude, avec claude mcp add."], ["npx exemple", null]]);

  const two = (hint) => { const i = P.installOf(hint); return [i.command, i.other || null, i.note || null]; };
  check("installer : une seconde commande se lit comme la première", [two("npx -y exemple-cli OR pip install exemple"), two("npm install -g exemple ou pipx selon la version"), two("pip install exemple ou git clone")],
    [["npx -y exemple-cli", "pip install exemple", null], ["npm install -g exemple", null, "Ou pipx selon la version"], ["pip install exemple", null, "Ou git clone"]]);
  check("installer : une remarque coupée par le relevé se tait", two("pip install exemple, exemple..."), ["pip install exemple", null, null]);

  const tool = (id, name, description, more) => ({ id, name, description, tags: [], type: "mcp_server", ...more });
  const tools = [
    tool("pdf", "Feuilles", "Découpe et fusionne des PDF."), tool("lire", "Liseuse", "Pour lire des livres numériques."),
    tool("web", "Web Pilot", "Browser automation for tests."), tool("base", "Tiroir", "Query a database in plain words."),
    tool("carnet", "Notes Pro", "Range tout."), tool("classeur", "Classeur", "Range des dossiers, avec des notes."), tool("vue", "Visionneuse", "Pour lire un PDF page à page."),
  ];
  const lines = { catalogue: tools, panorama: [], veille: [] };
  const ask = (q, view = "catalogue", rows = lines) => P.findAll(rows, P.wordsOf(q))[view].map((r) => r.id);
  check("chercher : comme on le demande ; « lire » départage, sans rien amener", [ask("un outil pour lire des PDF"), ask("lire")], [["vue", "pdf"], ["lire", "vue"]]);
  check("chercher : une demande en français trouve une fiche en anglais", [ask("piloter un navigateur"), ask("automatiser"), ask("BASES DE DONNÉES")], [["web"], ["web"], ["base"]]);
  check("chercher : le nom passe avant la description", ask("notes"), ["carnet", "classeur"]);
  check("chercher : tant que rien ne dit quoi, on ne cherche pas encore", P.wordsOf("un outil pour"), []);
  check("chercher : rien ne correspond", ask("zzz"), []);
  const more = {
    catalogue: [tool("depot", "GitDepot", "Des dépôts."), tool("hub", "Depot Hub", "Un annuaire."), tool("goog", "Google Truc", "Autre chose."), tool("voix", "Brand Voice", "Le ton d'une marque.")],
    panorama: [{ id: "dictee", name: "Scribe", use_case: "voix", description: "Dictée partout." }, { id: "nord", name: "Boussole Nord", use_case: "other", description: "Un cap." }, { id: "sud", name: "Boussole Sud", use_case: "other", description: "Un autre cap." }],
    veille: [{ id: "neuf", title: "Une boussole de plus", summary: "Rien de tel." }],
  };
  check("chercher : les trois vues à la fois", ["catalogue", "panorama", "veille"].map((view) => ask("boussole", view, more)), [[], ["nord", "sud"], ["neuf"]]);
  check("chercher : un outil appelé par son nom complet, et lui seul", ["panorama", "veille"].map((view) => ask("boussole nord", view, more)), [["nord"], []]);
  check("chercher : un morceau de nom compte, moins qu'un mot entier", ask("depot", "catalogue", more), ["hub", "depot"]);
  check("chercher : une ou deux lettres font un mot entier", ask("go", "catalogue", more), []);
  const glued = { catalogue: [tool("boite", "Mailbox Protocol", "Entre agents."), tool("courrier", "Courrier", "Trie tes mails."), tool("agenda", "Agenda", "Fait ton planning."), tool("neuf", "New Relic", "A new tool."), tool("coffre", "Coffre", "A password manager."), tool("gazette", "Gazette", "Daily news.")], panorama: [], veille: [] };
  check("chercher : les dérivés d'un mot, pas un autre mot collé derrière", [ask("mail", "catalogue", glued), ask("plan", "catalogue", glued)], [["courrier", "boite"], ["agenda"]]);
  check("chercher : une tournure et son équivalent anglais", [ask("gérer mes mots de passe", "catalogue", glued), ask("suivre l'actualité", "catalogue", glued)], [["coffre"], ["gazette"]]);
  check("chercher : le mot demandé avant son équivalent", ask("dicter", "panorama", { ...more, panorama: [{ id: "voix", name: "Voix Pro", description: "Un ton." }, ...more.panorama] }), ["dictee", "voix"]);
  const near = { catalogue: [tool("annuaire", "Annuaire Tiroir Extra", "Une liste."), tool("tiroir", "Tiroir MCP Server", "Le vrai."), tool("pose", "Modèles prêts-à-l'emploi", "Candidat sérieux."), tool("offres", "Offres", "Suit tes candidatures.")], panorama: [], veille: [] };
  check("chercher : le nom qui ne dit que ça passe devant", ask("tiroir", "catalogue", near), ["tiroir", "annuaire"]);
  const named = { catalogue: [tool("relais", "Relais", "Branche le placard et dix autres services."), tool("placard", "Placard MCP Server", "Range."), ...Array.from({ length: 12 }, (_, i) => tool("x" + i, "Rien " + i, i % 3 ? "Autre chose." : "Se branche ailleurs."))], panorama: [], veille: [{ id: "titre", title: "Brancher le placard partout", summary: "Une nouvelle." }] };
  check("chercher : l'outil nommé passe devant celui qui décrit le geste", ask("brancher le placard à Claude", "catalogue", named), ["placard", "relais"]);
  check("chercher : ni « prêt à l'emploi » ni « candidat » ne parlent de travail", [ask("chercher un emploi", "catalogue", near), ask("candidature", "catalogue", near)], [["offres"], ["offres"]]);
  const ways = {
    catalogue: [
      tool("parcours", "Resume Builder", "Met en page un parcours."), tool("reprise", "Reprise", "Pause a session, then resume it."), tool("bref", "Bref", "Daily summary of a page."),
      tool("chantier", "Chantier", "Suit les étapes.", { tags: ["project-management"] }), tool("loi", "Projet Loi", "Des jugements."),
      tool("journal", "Journal", "Lit les logs."), tool("sigle", "Sigle", "Dessine un logo."), tool("manette", "Manette", "Pour créer un jeu."), tool("cartes", "Cartes", "Un jeu de données."), tool("montage", "Montage", "Monte une vidéo."),
      tool("remarque", "Aube", "Autre chose.", { applicability: "Utile pour les horaires." }), tool("horaires", "Zénith", "Donne les horaires."),
      tool("maison", "Assistant Maison", "Répond à tout."), tool("droit", "Greffe", "Un outil juridique."),
      tool("colis", "Colis", "Livré en deux jours, concurrent de Bref."), tool("canevas", "Canevas", "Framework for agents."), tool("dormeur", "Dormeur", "Un agent qui dort."), tool("heures", "Heures", "A shared calendar."),
    ],
    panorama: [{ id: "proces", name: "Procès", use_case: "metier_rte", description: "Transcrit ce qui se dit." }, { id: "dictee", name: "Dictée", use_case: "voix", description: "Transcrit la voix." }, { id: "cap", name: "Cap", use_case: "other", description: "Un enjeu de taille." }, { id: "foyer", name: "Foyer", use_case: "other", description: "Domotique ouverte." }],
    veille: [],
  };
  check("chercher : un usage se trouve par le mot qu'on tape, pas par son intitulé", ask("transcrire une réunion", "panorama", ways)[0], "proces");
  check("chercher : « resume », en anglais, est un CV, jamais un résumé", [ask("résumer une page", "catalogue", ways), ask("mon cv", "catalogue", ways)], [["bref"], ["parcours"]]);
  check("chercher : gérer un projet, c'est de la gestion de projet", ask("gérer un projet", "catalogue", ways)[0], "chantier");
  check("chercher : trois lettres font un mot entier, au pluriel près", [ask("logs", "catalogue", ways), ask("jeux vidéo", "catalogue", ways), ask("jeu", "panorama", ways)], [["journal"], ["manette"], []]);
  check("chercher : ce que l'outil fait passe avant ce qu'on en ferait", ask("horaires", "catalogue", ways), ["horaires", "remarque"]);
  check("chercher : un verbe passe-partout n'amène rien, sauf s'il est seul", [ask("créer un organigramme", "catalogue", ways), ask("créer", "catalogue", ways)], [[], ["manette"]]);
  check("chercher : « livré » n'est pas un livre, ni « concurrent de » un concurrent", [ask("résumer un livre", "catalogue", ways), ask("mes concurrents", "catalogue", ways)], [["bref"], []]);
  check("chercher : un rendez-vous, un agent à créer, la lumière", [ask("prendre un rendez-vous", "catalogue", ways), ask("créer un agent", "catalogue", ways), ask("contrôler la lumière", "panorama", ways)], [["heures"], ["canevas"], ["foyer"]]);
  check("chercher : la télé n'est pas la télémétrie, la voix se commande", [ask("piloter la télé", "panorama", ways), ask("télé", "catalogue", { ...ways, catalogue: [tool("mesure", "Mesure", "Telemetry for stateless agents.")] }), ask("commande vocale", "panorama", ways)], [["foyer"], [], ["dictee"]]);
  check("chercher : « assistant » compte peu, sauf s'il est seul", [ask("assistant juridique", "catalogue", ways)[0], ask("assistant", "catalogue", ways)], ["droit", ["maison"]]);

  // Partout, par quelle vue commencer.
  const lead = (q, rows) => {
    const words = P.wordsOf(q), found = P.findAll(rows, words);
    return P.firstViews(Object.fromEntries(Object.keys(found).map((view) => [view, { live: found[view] }])), rows, words);
  };
  const filler = (n) => Array.from({ length: n }, (_, i) => tool("r" + i, "Rien " + i, "Autre chose."));
  const images = { catalogue: [tool("a", "Un", "Crée des images."), tool("b", "Deux", "Trie des images."), ...filler(18)], panorama: [{ id: "c", name: "Trois", description: "Dessine des images." }, { id: "d", name: "Quatre", description: "Un cap." }], veille: [{ id: "e", title: "Des images", summary: "Une nouvelle." }] };
  check("partout : d'abord la vue qui y répond le plus, à proportion", lead("générer des images", images), ["panorama", "catalogue", "veille"]);
  const twins = { ...images, catalogue: [...images.catalogue, tool("t", "Tiroir MCP Server", "Range.")], panorama: [{ id: "u", name: "Tiroir", description: "Range." }] };
  check("partout : l'outil qui porte exactement ce nom", lead("tiroir", twins), ["panorama", "catalogue"]);
  check("partout : le même outil deux fois, d'abord celui qu'on sait installer", lead("tiroir", { ...twins, panorama: [{ id: "u", name: "Tiroir MCP", description: "Range." }] }), ["catalogue", "panorama"]);
  check("partout : une vue sans réponse n'est pas citée", lead("zzz", images), []);
  const hours = { catalogue: [tool("a", "Un", "Donne les horaires."), ...filler(18)], panorama: [{ id: "c", name: "Trois", description: "Un cap.", applicability: "Utile pour les horaires." }], veille: [] };
  check("partout : une simple remarque ne fait pas passer une vue devant", lead("horaires", hours), ["catalogue", "panorama"]);

  const bill = P.wordsOf("facture"), long = "Une longue phrase qui commence loin du mot cherché, et qui prend son temps avant d'arriver, puis parle de facture.";
  check("extrait : la phrase reprend juste avant le mot trouvé", [P.excerpt("Range les factures.", bill), P.excerpt(long, bill), P.excerpt("Rien de tel.", bill)], ["Range les factures.", "Puis parle de facture.", null]);
  check("extrait : une liste garde son début", P.excerpt("Réunit au même endroit les gestes de plusieurs services connus de tout le monde : agenda, notes, facture, sous une seule clé.", bill), "Agenda, notes, facture, sous une seule clé.");
  check("extrait : une tournure en plusieurs mots se voit aussi", P.excerpt(long.replace("facture", "VS Code"), P.wordsOf("vscode")), "Puis parle de VS Code.");
  const line = (text) => P.gist(text, { name: "Exemple MCP", vendor: "Exemple", slug: "exemple-mcp" });
  check("ligne : à quoi il sert, pas ce que la bande dit déjà", [
    line("Serveur MCP officiel Exemple lancé en avril 2026 qui expose les notes et les bases."),
    line("Plugin Exemple permettant de relire un contrat."),
    line("Découpe des fichiers audio."),
  ], ["Expose les notes et les bases.", "Relire un contrat.", "Découpe des fichiers audio."]);
  check("ligne : une phrase qui apprend quelque chose reste entière", line("Tableur collaboratif qui calcule tout seul."), "Tableur collaboratif qui calcule tout seul.");
  check("casse : une commande garde la sienne", ["exemple mcp add", "exemple/outil", "une phrase", "lecture/écriture", "envoi/réception"].map(P.capital), ["exemple mcp add", "exemple/outil", "Une phrase", "Lecture/écriture", "Envoi/réception"]);
  check("prix : en une phrase, ou le palier si la remarque n'en est pas un", [P.priceOf({ pricing_tier: "freemium", pricing_note: "gratuit (BYOK) → 200 $" }), P.priceOf({ pricing_tier: "free", pricing_note: "sur Mac seulement" }), P.asideOf({ pricing_note: "sur Mac seulement" })],
    ["Gratuit avec ta propre clé, jusqu'à 200\u00a0$", "Gratuit", "sur Mac seulement"]);
  check("prix : un montant ne se coupe pas en fin de ligne", P.plain("2 000 mots offerts, Pro 15 $, 20 % de moins"), "2\u202f000 mots offerts, Pro 15\u00a0$, 20\u00a0% de moins");
  check("prix : une formule garde son montant", P.priceOf({ pricing_tier: "freemium", pricing_note: "2 000 mots offerts, Pro 15 $" }), "2\u202f000 mots offerts, Pro\u00a015\u00a0$");
  check("étiquettes : un usage, au singulier, jamais le type ni la provenance", [...P.tagsOf({ tags: ["mcp", "official", "contracts", "contract", "canvas", "2026-09"] }).keys()], ["contract", "canvas"]);

  const seen = (day, n) => Array(n).fill({ last_seen: day });
  check("date du relevé : un ajout à la main n'est pas un relevé", P.surveyDay([...seen("2026-09-30", 6), ...seen("2026-12-22", 1)]), "2026-09-30");

  const run = (id, run_date) => ({ id, run_date }), news = [run("a", "2026-11-20"), run("b", "2026-11-06"), run("c", "2026-11-06"), run("d", "2026-10-23")];
  check("synthèse : devant les nouveautés de son relevé, jamais devant de plus récentes",
    ["2026-11-20", "2026-11-06", "2026-10-30", "2026-10-09"].map((day) => P.placed(news, run("s", day)).map((r) => r.id).join("")), ["sabcd", "asbcd", "abcsd", "abcds"]);

  // Les écritures, face à une base qui répond quand on le lui dit. Elles se suivent
  // hors de l'écran : `screen` est l'onglet ouvert, ou rien s'il a été quitté.
  const sent = [], answers = [], said = [], emptied = [], kept = {};
  const base = {
    VEILLE_OUTILS_DATA: { ecosystem: [{ id: "a", name: "Exemple" }, { id: "b", name: "Autre" }], panorama: [], items: [] },
    sb: { write: (method, path, body) => { sent.push(body); return new Promise((done, fail) => answers.push((status) => (status < 400 ? done([{ id: "a" }]) : fail(new Error("PATCH " + status))))); } },
    cockpitDataLoader: { invalidateCache: (key) => emptied.push(key) },
  };
  const network = { onLine: true };
  const W = new Function("window", "navigator", "toast", "track", "BLANK", "console", "drafts", [
    cut("// ── Vocabulaire", "// ── Réglages"), cut("// ── Textes", "// Markdown écrit"), "const source = () => window.VEILLE_OUTILS_DATA;",
    cut("const invalidate =", "function PanelVeilleOutils("),
  ].join("\n") + "\nreturn { desk, holdNote, patchRow, saveNote, view: VIEW.catalogue };")(base, network, (text) => { said.push(text); return () => {}; }, () => {}, {}, { error() {} },
    { under: () => ({}), keep: (key, value) => { if (value === null) delete kept[key]; else kept[key] = value; } });
  const [toolA] = base.VEILLE_OUTILS_DATA.ecosystem, now = () => base.VEILLE_OUTILS_DATA.ecosystem[0];
  const reply = async (status) => { answers.shift()(status); await new Promise((done) => setTimeout(done)); };
  const settle = () => new Promise((done) => setTimeout(done));

  W.patchRow(toolA, { is_pinned: true }, W.view);
  W.patchRow(toolA, { user_priority: "high" }, W.view);
  await settle();
  check("écrire : le second geste d'une fiche attend la réponse au premier", [sent.length, W.desk.pending.a.length], [1, 2]);
  await reply(200); await reply(200);
  check("écrire : onglet quitté, les deux gestes sont dans ses données et le cache est vidé",
    [now().is_pinned, now().user_priority, toolA.is_pinned, W.desk.pending, emptied], [true, "high", undefined, {}, ["claude_ecosystem", "claude_ecosystem"]]);

  const drawn = [];
  W.desk.screen = { shown: "a", draw: () => {}, setRows: (change) => drawn.push(change({ catalogue: [{ id: "a", name: "Exemple" }] }).catalogue[0].is_pinned) };
  W.patchRow(toolA, { is_pinned: false }, W.view); await settle();
  W.desk.screen.shown = null; await reply(200);
  check("écrire : l'onglet rouvert avant la réponse la reçoit", [drawn, now().is_pinned], [[false], false]);

  W.desk.screen.shown = "a";
  W.patchRow(toolA, { user_priority: "low" }, W.view); await settle(); await reply(500);
  check("écrire : un refus se lit sur la fiche ouverte, sans message en double", [said, W.desk.errors.a.text, now().user_priority], [[], "Échec de l'enregistrement : rien n'a changé, réessaie.", "high"]);
  network.onLine = false;
  W.patchRow(toolA, { user_priority: "low" }, W.view); await settle(); await reply(500);
  check("écrire : sans réseau, c'est ce qu'on lit", W.desk.errors.a.text, "Hors connexion : rien n'a été enregistré.");
  network.onLine = true;
  W.desk.screen.shown = "b";
  W.patchRow(toolA, { user_priority: "low" }, W.view); await settle(); await reply(500);
  W.desk.screen = null; W.holdNote("a", "Ma note");
  W.saveNote(toolA, "Ma note", W.view); W.saveNote(toolA, "Ma note", W.view); await settle();
  await reply(500);
  const notes = sent.filter((body) => body.user_notes).length;
  check("écrire : un refus se dit même quand la fiche n'est plus là", said,
    ["« Exemple » : rien n'a été enregistré.", "Ta note sur « Exemple » n'est pas enregistrée : elle t'attend sur sa fiche."]);
  check("écrire : une note refusée garde son texte, et ne part pas deux fois", [W.desk.drafts.a, kept, notes], ["Ma note", { "outils.note:a": "Ma note" }, 1]);
  W.patchRow(toolA, { is_pinned: true }, W.view); await settle(); await reply(200);
  check("écrire : une épingle enregistrée ne fait pas taire une note refusée", [now().is_pinned, (W.desk.errors.a || {}).note], [true, true]);
  W.saveNote(toolA, "Ma note", W.view); await settle(); await reply(200);
  check("écrire : une note enregistrée n'a plus de brouillon, ni d'échec", [now().user_notes, W.desk.drafts, kept, W.desk.errors], ["Ma note", {}, {}, {}]);
  check("mis de côté : écarté, archivé ou appliqué", ["active", "new", "in_progress", "dismissed", "archived", "applied", null].map((status) => P.isAside({ status })), [false, false, false, true, true, true, false]);
  check("noms et textes : ni tiret cadratin, ni flèche, ni marque de Markdown", [P.name("Outil \u2014 `exemple` → suite"), P.plain("Un **mot** \u2014 et `code`")], ["Outil\u00a0: exemple vers suite", "Un mot, et code"]);
}

// ── Garde-fous textuels sur les panels ──
const read = (p) => fs.readFileSync(path.join(ROOT, p), "utf8");
const codeOnly = (src) => src.replace(/\/\*[\s\S]*?\*\//g, " ").split("\n").filter(l => !/^\s*\/\//.test(l)).join("\n");
{
  const sig = codeOnly(read("cockpit/panel-signals.jsx"));
  checkTrue("signaux : plus d'axe écrit en dur (17 - fenêtre)", !/17\s*-\s*windowWeeks/.test(sig) && !/startWeek/.test(sig));
  checkTrue("signaux : plus d'alertes de watchlist", !/\.alerts\b/.test(sig) && !/Alertes récentes/.test(sig));
  checkTrue("signaux : plus de panneau de maquette", !/__activate_edit_mode/.test(sig) && !/TweaksPanelSig/.test(sig));

  // Dépôt public : l'adresse d'Atlas vient du profil, et le suivi des liens ne doit pas la voir.
  const atlas = read("cockpit/panel-atlas.jsx") + read("docs/specs/tab-atlas.md");
  checkTrue("atlas : aucune adresse dans le code ni dans la spec", !/https?:\/\/[a-z0-9]/i.test(atlas) && !/vercel\.app/i.test(atlas));
  check("atlas : la séance du jour, puis les trois autres pages", [...read("cockpit/panel-atlas.jsx").matchAll(/(?:open\(|hash: )"(#\/[a-z]*)"/g)].map((m) => m[1]).sort(), ["#/", "#/profile", "#/progress", "#/subjects"]);
  checkTrue("atlas : des boutons, pas des liens suivis", !/href=|<UI\.Ext|<Ext\b/.test(codeOnly(read("cockpit/panel-atlas.jsx"))) && /noopener,noreferrer/.test(atlas));
  const { isUnread } = pureOf("panel-atlas.jsx", "  // Le profil n'a pas été lu", "  function PanelAtlas", "isUnread");
  check("atlas : un profil pas lu, seul ou avec tout le démarrage, n'est pas une adresse absente",
    [DL.assembleTier1({}, ["user_profile"]), { ...DL.assembleTier1({}, ["tier1"]), offline: true }, DL.assembleTier1({}, [])].map(isUnread), [true, true, false]);

  const ideas = codeOnly(read("cockpit/panel-ideas.jsx"));
  checkTrue("idées : idea_moved au format du Miroir du soir", /track\("idea_moved",\s*\{\s*id,\s*from_status:[^}]*to_status:/.test(ideas));
  checkTrue("idées : cache invalidé après écriture", /invalidateCache\("ideas"\)/.test(ideas));
  checkTrue("idées : une écriture sans ligne touchée échoue (sb.write)", /sb\.write\("PATCH", `business_ideas\?id=eq\./.test(ideas) && !/patchJSON|postJSON/.test(ideas));
  checkTrue("idées : la description n'est plus remplacée par les notes", !/description:\s*idea\.notes/.test(ideas) && !/notes:\s*ticket\.description/.test(ideas));
  checkTrue("idées : le texte en cours est gardé sur l'appareil", /"idea\.draft"/.test(ideas) && /keep\(value\)/.test(ideas));
  checkTrue("idées : chaque fenêtre d'édition a un nom, pour reprendre son texte", (ideas.match(/draftKey:/g) || []).length === 2);
  // Les fenêtres viennent du kit : le geste retour et Échap les ferment.
  const windows = codeOnly(read("cockpit/components-ticket.jsx")) + codeOnly(read("cockpit/command-palette.jsx"));
  checkTrue("idées et palette : fenêtres du kit", (windows.match(/<Sheet open/g) || []).length === 2 && !/createPortal|<dialog|showModal/.test(windows));

  checkTrue("plus aucun fichier de démonstration", !fs.readdirSync(path.join(ROOT, "cockpit")).some((f) => /^data-.*\.js$/.test(f)));

  // Une fiche montrée d'office et déjà lue ne se referme pas quand on plie.
  check("fiche d'office : retenue dès qu'elle est lue, dans les trois onglets", ["panel-signals.jsx", "panel-ideas.jsx", "panel-veille-outils.jsx"].filter((f) => !/<Split\b[^\n]*\bonHold=/.test(read("cockpit/" + f))), []);

  const vo = codeOnly(read("cockpit/panel-veille-outils.jsx"));
  checkTrue("veille outils : un ajout sans réseau le dit", /navigator\.onLine === false \? "Hors connexion : l'intégration n'a pas été ajoutée\."/.test(vo));
  checkTrue("veille outils : une table en panne se dit comme ailleurs", (vo.match(/lost: "[^"]+ n'ont pas pu être lue?s"/g) || []).length === 3);
  checkTrue("veille outils : la synthèse prend sa place parmi les nouveautés", /withSummary \? placed\(lists\[tab\]\.live, summary\)/.test(vo));
  checkTrue("veille outils : plus de routine décrite en dur", !/samedi matin/i.test(vo) && !/mensuellement/i.test(vo) && !/passe 2/i.test(vo));
  checkTrue("veille outils : plus de mutation en place", !/allItems\[idx\]|allEco\[idx\]|allPano\[idx\]|\.unshift\(/.test(vo));
  checkTrue("veille outils : deux écritures vérifiées (sb.write), cache vidé après", (vo.match(/sb\.write\(/g) || []).length === 2 && !/patchJSON|postJSON/.test(vo) && /invalidate\(view\.cacheKey\)/.test(vo) && /invalidate\("claude_ecosystem"\)/.test(vo));
  checkTrue("veille outils : les trois tables s'écrivent", ["claude_veille", "claude_ecosystem", "ai_landscape"].every((t) => vo.includes(`table: "${t}"`)));
  checkTrue("veille outils : un bouton du pied ne sert jamais à la fiche suivante", (vo.match(/<React\.Fragment key=\{item\.id\}>/g) || []).length === 2);

  const wikiPanel = codeOnly(read("cockpit/panel-wiki.jsx"));
  checkTrue("wiki : « lu N× » remplacé par des mentions", !/\blu \$?\{/.test(wikiPanel) && /count: Number\(e\.read_count\)/.test(wikiPanel) && /`Cité \$\{fmt\.n\(c\.count\)\} fois`/.test(wikiPanel));
  checkTrue("wiki : une fiche est du texte, jamais du HTML", !/innerHTML/i.test(wikiPanel) && !/marked/.test(wikiPanel));
  // Ce que l'application a rangé pour l'onglet, et l'adresse au moment où il s'ouvre.
  const asks = new Function("localStorage", "location", wikiPanel.slice(wikiPanel.indexOf("  function slugHere()"), wikiPanel.indexOf("  function setAddress(")) + "\nreturn request();");
  check("wiki : un lien repart de la liste entière, même vers la fiche affichée ; une adresse seule garde celle qu'on a laissée", [["rag", "#wiki"], ["rag", "#wiki/rag"], [null, "#wiki/m%C3%A9moire"], [null, "#wiki"]].map(([slug, hash]) => asks({ getItem: () => slug, removeItem() {} }, { hash })),
    [{ slug: "rag", linked: true }, { slug: "rag", linked: true }, { slug: "mémoire", linked: false }, { slug: null, linked: false }]);

  check("wiki, radar et forme : rouverts dans les dix minutes, ils retrouvent leur vue (UI.useKept)", ["wiki", "radar", "forme"].map((id) => [...read(`cockpit/panel-${id}.jsx`).matchAll(/useKept\("([^"]+)"/g)].map((m) => m[1]).join(", ")),
    ["wiki.articles., wiki.open, wiki.view, wiki.limit", "radar.open", "forme.period, forme.shown, forme.open"]);

  const radar = codeOnly(read("cockpit/panel-radar.jsx"));
  checkTrue("radar : plus de phrase vide", !/assez d'historique/.test(radar) && !/pts 30j/.test(radar) && !/Pas encore de mouvement/.test(radar));
  checkTrue("radar : lecture seule", !/sb\.write|patchJSON|postJSON|deleteRequest/.test(radar));
  const conceptsFor = new Function("fold", radar.slice(radar.indexOf("  const TOPICS = {"), radar.indexOf("  function Detail(")) + "\nreturn conceptsFor;")(WT.fold);
  const fiche = (slug, name, category, summary_beginner = "Une définition.") => ({ slug, name, category, summary_beginner });
  check("radar : à lire, le concept qui porte le nom de l'axe puis l'ordre du wiki, trois au plus et jamais sans définition",
    conceptsFor({ id: "agents", label: "Agents" }, [fiche("mcp", "MCP", "tools"), fiche("rag", "RAG", "data"), fiche("vide", "Mémoire", "agents", null), fiche("outils", "Appel d'outils", "agents"), fiche("agents", "Agents IA", "agents"), fiche("plan", "Planification", "agents")]).map((r) => r.slug), ["agents", "mcp", "outils"]);
  checkTrue("radar : une table vide n'est pas une panne, la coque dit les siennes", !/n'ont pas pu être lues|data\.failed/.test(radar));

  // Rien en base et une pause déclarée : sans phrase d'en-tête, pas de lien « Reprendre » ; l'écran vide le porte.
  const now = new Noon(), { readForme } = pureOf("panel-forme.jsx", "  // ── Dates et mesures", "  // ── Pièces d'un enregistreur", "readForme");
  const { newsOf } = pureOf("panel-forme.jsx", "  function newsOf(", "  function PanelForme(", "newsOf");
  const mute = readForme({ _raw: [], _withings: [], _sources_paused: [{ source: "Strava", depuis: "2026-09-01" }] }, [], now);
  check("forme : sans aucun relevé, la source arrêtée reste à reprendre", [mute.stopped.map((s) => s.id), newsOf(mute, now)], [["strava"], []]);
  checkTrue("forme : … et l'écran vide le propose", /action=\{!news\.length && f\.stopped\.length \?/.test(read("cockpit/panel-forme.jsx")));

  // Aucun tiret cadratin dans les fichiers réécrits.
  for (const f of ["cockpit/panel-signals.jsx", "cockpit/panel-atlas.jsx", "cockpit/panel-ideas.jsx", "cockpit/panel-veille-outils.jsx",
                   "cockpit/components-ticket.jsx", "cockpit/command-palette.jsx",
                   "cockpit/styles-signals.css", "cockpit/styles-ideas.css", "cockpit/styles-ticket.css", "cockpit/styles-palette.css",
                   "cockpit/panel-wiki.jsx", "cockpit/lib/wiki-tooltip.js", "cockpit/styles-wiki.css",
                   "cockpit/panel-radar.jsx", "cockpit/styles-radar.css", "cockpit/styles-veille-outils.css"]) {
    checkTrue(`pas de tiret cadratin : ${f}`, !read(f).includes(String.fromCharCode(0x2014)));
  }

  // Tout événement émis par ces panels est déclaré dans docs/telemetry.md.
  const telemetry = read("docs/telemetry.md");
  const emitted = new Set();
  for (const f of ["cockpit/panel-ideas.jsx", "cockpit/command-palette.jsx", "cockpit/panel-signals.jsx", "cockpit/panel-veille-outils.jsx", "cockpit/panel-wiki.jsx"]) {
    const src = read(f);
    for (const m of src.matchAll(/track\(\s*"([a-z_]+)"/g)) emitted.add(m[1]);
    for (const m of src.matchAll(/"((?:ecosystem|panorama)_[a-z_]+)"/g)) emitted.add(m[1]);
  }
  for (const evt of emitted) checkTrue(`télémétrie déclarée : ${evt}`, telemetry.includes("`" + evt + "`"));
}

if (failures) { console.log(`\n${failures} échec(s)`); process.exit(1); }
console.log("\ntous les tests passent");
