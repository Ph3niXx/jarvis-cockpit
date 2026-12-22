// Tests des onglets Signaux, Carnet d'idées et Veille outils
// (cockpit/lib/data-loader.js) + garde-fous textuels sur leurs panels.
//
// Ce que ces tests verrouillent :
//   - Signaux : l'axe des semaines se calcule à partir des dates (il était
//     écrit en dur de S06 à S17) ; un terme absent de la semaine de
//     référence n'est plus « nouveau » ni « en hausse » ; l'historique suit
//     les semaines du calendrier (zéro pour une semaine sans mention) ; les
//     sources se lisent par domaine, avec un lien http(s) seulement.
//   - Carnet d'idées : une base vide donne un carnet vide (plus les idées de
//     démonstration) ; « mis à jour » vient des lignes ; aucun score inventé.
//   - Veille outils : catalogue complet (pagination), fraîcheur lue dans les
//     données, une table en échec ne se fait plus passer pour une liste vide.
//
// Run: node tests/test_signals_ideas_tools.mjs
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

// Mardi 24 novembre 2026, midi UTC : la semaine ISO en cours commence le lundi 23 (S48).
const NOW = Date.parse("2026-11-24T12:00:00Z");
const row = (term, week_start, mention_count, trend, sources = [], created_at = week_start + "T15:00:00Z") =>
  ({ term, week_start, mention_count, trend, sources, created_at });

// ── signalWeekAxis : 12 lundis consécutifs, libellés tirés des dates ──
{
  const axis = DL.signalWeekAxis("2026-11-23", 12);
  check("axe : 12 semaines", axis.length, 12);
  check("axe : finit à la semaine de référence", axis[11], { iso: "2026-11-23", label: "S48" });
  check("axe : commence 11 semaines plus tôt", axis[0], { iso: "2026-09-07", label: "S37" });
  checkTrue("axe : des lundis consécutifs", axis.every((a, i) => i === 0 || Date.parse(a.iso) - Date.parse(axis[i - 1].iso) === 7 * 86400000));
  // 2026 compte 53 semaines ISO : le passage d'année est calculé, pas supposé.
  const ny = DL.signalWeekAxis("2027-01-04", 3).map(a => a.label);
  check("axe : passage d'année (S52, S53, S01)", ny, ["S52", "S53", "S01"]);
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
    row("Agents IA", "2026-11-23", 9, "rising", ["https://example.com/a-b-c-d", "https://example.com/x-y-z-w"]),
    row("Agents IA", "2026-11-16", 6, "stable"),
    row("Agents IA", "2026-11-02", 4, "stable"),
    // Évaluation de modèles : présent cette semaine (nom accentué → fiche wiki)
    row("Évaluation de modèles", "2026-11-23", 3, "new", ["https://example.com/a-b-c-d", "https://example.com/x-y-z-w"]),
    // Tool use : vu la semaine dernière en « new », absent cette semaine
    row("Tool use", "2026-11-16", 3, "new"),
    // Ancien : plus vu depuis l'été, hors fenêtre de 12 semaines
    row("Prompt engineering", "2026-07-27", 2, "rising"),
  ];
  const built = DL.buildSignalsFromDB(rows, wiki, NOW);
  const by = Object.fromEntries(built.signals.map(s => [s.name, s]));
  check("signaux : semaine de référence = la plus récente en base", built.week_start, "2026-11-23");
  check("signaux : libellé de semaine calculé", built.week, "S48");
  check("signaux : semaine en cours détectée", built.week_in_progress, true);
  check("signaux : aucun retard", built.weeks_behind, 0);
  check("signaux : axe joint à la forme", built.weeks.length, 12);
  check("signaux : hors fenêtre → retiré", by["Prompt engineering"], undefined);

  check("absent : n'est plus « nouveau »", by["Tool use"].trend, "absent");
  check("absent : présent = false", by["Tool use"].present, false);
  check("absent : 0 mention cette semaine", by["Tool use"].count, 0);
  check("absent : garde sa dernière semaine", by["Tool use"].last_seen, "S47");
  check("absent : garde ses mentions de dernière apparition", by["Tool use"].last_count, 3);
  check("compteurs : 1 absent, 2 présents", [built.present_count, built.absent_count], [2, 1]);

  // Historique calendaire : S46 sans mention vaut 0, elle n'est plus sautée.
  check("historique : semaines calendaires avec zéros", by["Agents IA"].history.slice(-4), [4, 0, 6, 9]);
  check("historique : écart sur 4 semaines consécutives", by["Agents IA"].delta, 19);
  check("nouveau : pas d'écart chiffré", by["Évaluation de modèles"].delta, null);

  check("wiki : catégorie trouvée par le nom accentué", by["Évaluation de modèles"].category, "Fondamentaux");
  check("wiki : première apparition datée par la fiche", by["Agents IA"].first_seen_iso, "2026-04-04");
  check("wiki : première apparition au mois près", by["Agents IA"].first_seen, "avril 2026");
  check("wiki : slug de la fiche transmis", by["Évaluation de modèles"].wiki_slug, "valuation-de-mod-les");
  check("identifiant stable (watchlist) inchangé", by["Évaluation de modèles"].id, "sg-évaluation-de-modèles");

  check("sources : domaine lisible", by["Agents IA"].sources[0].domain, "example.com");
  check("sources : semaine de la dernière apparition", by["Agents IA"].sources[0].when, "S48");
  check("co-occurrence : deux articles partagés", by["Agents IA"].related, [by["Évaluation de modèles"].id]);
  check("tri : présents d'abord", built.signals.map(s => s.present), [true, true, false]);
  checkTrue("plus d'alertes de watchlist fabriquées", built.signals.every(s => !("alerts" in s)));

  // Une semaine complète passée : plus « en cours », un retard d'une semaine.
  const old = DL.buildSignalsFromDB([row("Agents IA", "2026-11-02", 5, "rising")], wiki, NOW);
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
  globalThis.window.SIGNALS_DATA = { week: "S17", signals: [{ id: "demo", name: "agent memory", trend: "rising" }], maturity_positions: { seed: 0.1 } };
  globalThis.window.sb = { query: async () => [] };
  DL.invalidateCache();
  await DL.loadPanel("signals");
  check("signaux vides : plus aucun signal de démo", globalThis.window.SIGNALS_DATA.signals, []);
  check("signaux vides : semaine inconnue", globalThis.window.SIGNALS_DATA.week, null);
}

// ── Carnet d'idées ──
{
  const empty = DL.buildIdeasFromDB([], NOW);
  check("idées : base vide → liste vide", empty.ideas, []);
  check("idées : base vide → pas de date", [empty.updated, empty.updated_iso], [null, null]);
  check("idées : base vide → compteurs à zéro", empty.stats, { total: 0, this_week: 0, ready_count: 0, avg_age_days: 0 });

  const rows = [
    { id: "a", title: "Idée A", description: "Première phrase. Suite.", sector: "other", status: "promoted", labels: ["x"], created_at: "2026-04-14T05:50:23Z", updated_at: "2026-04-27T07:46:41Z" },
    { id: "b", title: "Idée B", description: "", notes: "Une note", sector: "saas", status: "seed", labels: [], created_at: "2026-11-20T10:00:00Z", updated_at: "2026-11-23T12:00:00Z" },
  ];
  const built = DL.buildIdeasFromDB(rows, NOW);
  check("idées : « mis à jour » = dernière écriture des lignes", built.updated_iso, "2026-11-23T12:00:00Z");
  check("idées : libellé de date", built.updated.startsWith("hier à "), true);
  const a = built.ideas.find(i => i.id === "a");
  check("idées : aucun impact inventé", a.impact, null);
  check("idées : aucun effort inventé", a.effort, null);
  checkTrue("idées : plus de compteur « touchée » ni d'alignement", !("touched_count" in a) && !("alignment" in a));
  check("idées : secteur « other » → « Idée »", a.kicker.startsWith("Idée · "), true);
  check("idées : notes et description séparées", [built.ideas.find(i => i.id === "b").body, built.ideas.find(i => i.id === "b").notes], ["", "Une note"]);
  check("idées : une ancienne idée promue compte parmi les prêtes", built.stats.ready_count, 1);
  check("idées : ideaFromRow exposé pour le panel", DL.ideaFromRow(rows[1]).title, "Idée B");

  check("date : aujourd'hui", DL.ideasUpdatedLabel("2026-11-24T10:05:00Z", NOW).startsWith("aujourd'hui à "), true);
  check("date : autre jour de l'année", DL.ideasUpdatedLabel("2026-04-27T12:00:00Z", NOW), "le 27 avril");
  check("date : autre année", DL.ideasUpdatedLabel("2025-12-30T12:00:00Z", NOW), "le 30 décembre 2025");
  check("date : illisible", DL.ideasUpdatedLabel("pas une date", NOW), null);

  // loadPanel("ideas") sur une base vide : les idées de démonstration partent.
  globalThis.window.IDEAS_DATA = { ideas: [{ id: "id5", title: "Démo" }], stages: [{ id: "seed" }], categories: [{ id: "business" }], updated: "Mar 21 avr · 06h14" };
  globalThis.window.SIGNALS_DATA = { signals: [] };
  globalThis.window.sb = { query: async () => [] };
  DL.invalidateCache();
  await DL.loadPanel("ideas");
  check("carnet vide : plus d'idée de démo", globalThis.window.IDEAS_DATA.ideas, []);
  check("carnet vide : plus de date figée", globalThis.window.IDEAS_DATA.updated, null);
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
  check("fraîcheur : âge en jours", f.age_days, 57);
  check("fraîcheur : en clair", f.age_label, "il y a 57 jours");
  check("fraîcheur : date lisible", f.date_label, "28 septembre 2026");
  check("fraîcheur : ancien au-delà du seuil", f.stale, true);
  check("fraîcheur : récent sous le seuil", DL.veilleFreshness("2026-11-20", 14, NOW).stale, false);
  check("fraîcheur : sans date, on ne présume rien", DL.veilleFreshness(null, 14, NOW), { iso: null, date_label: null, age_days: null, age_label: null, stale: false });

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

// ── Garde-fous textuels sur les panels ──
const read = (p) => fs.readFileSync(path.join(ROOT, p), "utf8");
const codeOnly = (src) => src.replace(/\/\*[\s\S]*?\*\//g, " ").split("\n").filter(l => !/^\s*\/\//.test(l)).join("\n");
{
  const sig = codeOnly(read("cockpit/panel-signals.jsx"));
  checkTrue("signaux : plus d'axe écrit en dur (17 - fenêtre)", !/17\s*-\s*windowWeeks/.test(sig) && !/startWeek/.test(sig));
  checkTrue("signaux : plus d'alertes de watchlist", !/\.alerts\b/.test(sig) && !/Alertes récentes/.test(sig));
  checkTrue("signaux : plus de panneau de maquette", !/__activate_edit_mode/.test(sig) && !/TweaksPanelSig/.test(sig));

  const ideas = codeOnly(read("cockpit/panel-ideas.jsx"));
  checkTrue("idées : idea_moved au format du Miroir du soir", /track\("idea_moved",\s*\{\s*id,\s*from_status:[^}]*to_status:/.test(ideas));
  checkTrue("idées : cache invalidé après écriture", /invalidateCache\("ideas"\)/.test(ideas));
  checkTrue("idées : jeton rafraîchi avant écriture", /freshHeaders\(\)/.test(ideas));
  checkTrue("idées : la description n'est plus remplacée par les notes", !/description:\s*idea\.notes/.test(ideas) && !/notes:\s*ticket\.description/.test(ideas));

  const demo = read("cockpit/data-ideas.js");
  checkTrue("démo : aucune idée fictive", /ideas:\s*\[\s*\]/.test(demo) && !/captured_at:\s*"/.test(demo));
  checkTrue("démo : aucune date figée", !/updated:\s*"/.test(demo));

  const vo = codeOnly(read("cockpit/panel-veille-outils.jsx"));
  checkTrue("veille outils : plus de routine décrite en dur", !/samedi matin/i.test(vo) && !/mensuellement/i.test(vo) && !/passe 2/i.test(vo));
  checkTrue("veille outils : plus de mutation en place", !/allItems\[idx\]|allEco\[idx\]|allPano\[idx\]|\.unshift\(/.test(vo));

  const wikiPanel = codeOnly(read("cockpit/panel-wiki.jsx"));
  checkTrue("wiki : « lu N× » remplacé par des mentions", !/lu \{e\.read_count\}/.test(wikiPanel) && /cité \{e\.read_count\} fois/.test(wikiPanel));

  // Aucun tiret cadratin dans les fichiers réécrits.
  for (const f of ["cockpit/panel-signals.jsx", "cockpit/panel-ideas.jsx", "cockpit/panel-veille-outils.jsx",
                   "cockpit/data-ideas.js", "cockpit/data-signals.js", "cockpit/components-ticket.jsx",
                   "cockpit/styles-signals.css", "cockpit/styles-ideas.css"]) {
    checkTrue(`pas de tiret cadratin : ${f}`, !read(f).includes(String.fromCharCode(0x2014)));
  }

  // Tout événement émis par ces panels est déclaré dans docs/telemetry.md.
  const telemetry = read("docs/telemetry.md");
  const emitted = new Set();
  for (const f of ["cockpit/panel-ideas.jsx", "cockpit/panel-signals.jsx", "cockpit/panel-veille-outils.jsx", "cockpit/panel-wiki.jsx"]) {
    const src = read(f);
    for (const m of src.matchAll(/track\(\s*"([a-z_]+)"/g)) emitted.add(m[1]);
    for (const m of src.matchAll(/"((?:ecosystem|panorama)_[a-z_]+)"/g)) emitted.add(m[1]);
  }
  for (const evt of emitted) checkTrue(`télémétrie déclarée : ${evt}`, telemetry.includes("`" + evt + "`"));
}

if (failures) { console.log(`\n${failures} échec(s)`); process.exit(1); }
console.log("\ntous les tests passent");
