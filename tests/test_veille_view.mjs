// Tests de cockpit/lib/veille-view.js : quels articles parlent du même sujet,
// et quelles versions valent d'être mises en avant. Titres inventés.
import path from "node:path";
import { createRequire } from "node:module";
const ROOT = path.resolve(import.meta.dirname, "..");
const require = createRequire(import.meta.url);
const V = require(path.join(ROOT, "cockpit", "lib", "veille-view.js"));

let failed = 0;
function check(label, got, want) {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  console.log((ok ? "ok   " : "FAIL ") + label);
  if (!ok) { failed += 1; console.log("  attendu :", JSON.stringify(want), "\n  obtenu  :", JSON.stringify(got)); }
}
const HOUR = 3600000, DAY = 24 * HOUR, NOW = new Date(2026, 5, 10, 12).getTime();
let n = 0;
const art = (title, source, hours, more) => ({ id: "a" + ++n, title, source, at: NOW - hours * HOUR, text: "Un résumé.", fr: true, ...more });
const byDate = (list) => [...list].sort((a, b) => b.at - a.at);
// Du remplissage : un mot n'est rare que dans un onglet qui parle d'autre chose.
const noise = () => ["Le Brochet remporte la régate d'Annecy", "Une exposition consacrée aux phares bretons", "Tempête de sable prévue sur le Sahara", "Les pommiers fleurissent avec trois semaines d'avance",
  "Un violon ancien retrouvé dans un grenier", "Record de fréquentation pour le téléphérique", "La recette du pain noir danois", "Nouvelle espèce de scarabée décrite au Pérou",
  "Le phare de Cordouan rouvre ses portes", "Un marathon organisé sous la pluie", "Une comète visible à l'œil nu", "Le musée du sel double sa surface"].map((t, i) => art(t, "Source " + i, 3 + i));

// ── Sujets ──
{
  const a = art("Olympe Marchetti quitte la direction du Grand Aquarium", "Le Hublot", 2), b = art("Grand Aquarium : la directrice Olympe Marchetti s'en va", "Radio Marée", 5);
  const stories = V.findStories(byDate([a, b, ...noise()]), NOW);
  check("deux rédactions, un sujet", stories.map((s) => [s.list.map((x) => x.id), s.sources, s.voices, s.shared]), [[[a.id, b.id], ["Le Hublot", "Radio Marée"], 2, true]]);
  check("son dernier article donne l'heure", stories[0].at, a.at);
}
{
  const a = art("Olympe Marchetti quitte la direction du Grand Aquarium", "Le Hublot", 2), b = art("Grand Aquarium : la directrice Olympe Marchetti s'en va", "Le Hublot", 5);
  check("une seule rédaction ne fait pas un sujet", V.findStories(byDate([a, b, ...noise()]), NOW), []);
}
{
  const a = art("Olympe Marchetti quitte la direction du Grand Aquarium", "Le Hublot", 2), b = art("Grand Aquarium : la directrice Olympe Marchetti s'en va", "Radio Marée", 80);
  check("trois jours d'écart : deux sujets", V.findStories(byDate([a, b, ...noise()]), NOW), []);
}
{
  const label = ["Ski nordique. Coupe de Laponie - Le relais aux Finlandais", "Ski nordique. Coupe de Laponie - Un départ sous la neige", "Ski nordique. Coupe de Laponie - Le bus en panne"];
  check("une rubrique en tête de titre ne réunit pas ses articles", V.findStories(byDate([...label.map((t, i) => art(t, "Sport " + i, i + 1)), ...noise()]), NOW), []);
}
{
  const a = art("Aquarium director Olympe Marchetti steps down", "Deep Blue", 2, { fr: false }), b = art("La directrice Olympe Marchetti quitte l'aquarium", "Radio Marée", 6), c = art("Olympe Marchetti, directrice de l'aquarium, quitte ses fonctions", "Le Hublot", 7, { text: "" });
  const [s] = V.findStories(byDate([a, b, c, ...noise()]), NOW);
  check("l'article mis en avant est en français et résumé", s.lead.id, b.id);
  check("trois rédactions depuis hier", [s.fresh, s.voices], [3, 3]);
}
{
  const a = art("Olympe Marchetti Joins Coral Kingdom Cast", "Variety", 2), b = art("Olympe Marchetti Joins Coral Kingdom Cast", "Deadline", 3);
  const [s] = V.findStories(byDate([a, b, ...noise()]), NOW);
  check("deux titres de la même maison : une seule voix", [s.voices, s.shared], [1, false]);
}
{
  const old = [art("Le tunnel des Aravis inondé après l'orage", "Le Hublot", 40), art("Tunnel des Aravis inondé : la circulation coupée", "Radio Marée", 42), art("Aravis : le tunnel inondé rouvrira jeudi", "Montagne Info", 41)];
  const now = [art("Olympe Marchetti quitte la direction du Grand Aquarium", "Le Hublot", 2), art("Grand Aquarium : la directrice Olympe Marchetti s'en va", "Radio Marée", 5)];
  const stories = V.findStories(byDate([...old, ...now, ...noise()]), NOW);
  check("celui dont on parle aujourd'hui passe devant celui d'avant-hier", stories.map((s) => [s.fresh, s.voices]), [[2, 2], [0, 3]]);
}
check("aucun article, aucun sujet", V.findStories([], NOW), []);

// ── Versions ──
const note = (title, ...items) => ({ title, items });
const rel = (product, version, hours, notes, part = null) => ({ id: product + version, title: `${product}${part ? " " + part : ""} ${version}`, source: product, at: NOW - hours * HOUR, version: { product, part, version }, notes });
{
  const list = byDate([rel("Outil", "2.1.0", 30, [note("Nouveautés", "Un mode hors ligne")]), rel("Outil", "2.1.1", 6, [note("Corrections", "Le mode hors ligne ne plante plus")])]);
  const v = V.findVersions(list, NOW, ["Outil"], new Map());
  check("une version de corrections ne cache pas celle qui apporte du neuf", v.heads.map((h) => [h.title, h.news, h.later.map((x) => x.version.version)]), [["Outil 2.1.0", ["Un mode hors ligne"], ["2.1.1"]]]);
  check("et ne se répète pas parmi les discrètes", v.quiet, []);
}
{
  const v = V.findVersions([rel("Outil", "2.1.1", 6, [note(null, "Fixed a crash", "Bumped a dependency")]), rel("Autre", "0.9", 200, [note("Nouveautés", "Trop ancien")])], NOW, ["Outil"], new Map());
  check("rien de neuf : une version discrète, et l'ancienne se tait", [v.heads, v.quiet.map((x) => x.id)], [[], ["Outil2.1.1"]]);
}
{
  const fix = [note("Corrections", "Une panne de moins")];
  const v = V.findVersions(byDate([rel("Outil", "3.0.0", 150, [note("Nouveautés", "Un mode hors ligne")]), rel("Outil", "3.0.1", 10, fix), rel("Autre", "1.0.1", 140, fix), rel("Autre", "1.0.2", 120, fix)]), NOW, ["Outil", "Autre"], new Map());
  check("une nouveauté reste sept jours, même suivie de corrections", v.heads.map((h) => [h.title, h.later.map((x) => x.version.version)]), [["Outil 3.0.0", ["3.0.1"]]]);
  check("un produit sans rien de neuf ces sept jours est nommé, une fois", v.quiet.map((x) => x.id), ["Autre1.0.2"]);
}
{
  const same = ["Une entrée par lots", "Des essais plus courts"];
  const a = rel("SDK Python", "2.0.0", 90, [note("Nouveautés", ...same, "Un détail de plus")]), b = rel("SDK TypeScript", "1.0.0", 90.2, [note("Nouveautés", ...same)]), c = rel("SDK TypeScript", "1.1.0", 20, [note("Nouveautés", "Un autre outil")]);
  const list = byDate([a, b, c]), [t] = V.findTwins(list);
  check("un paquet qui a eu mieux depuis ne se redit pas à côté de son jumeau", V.findVersions(list, NOW, ["SDK Python", "SDK TypeScript"], new Map([[a.id, t], [b.id, t]])).heads.map((h) => h.title), ["SDK TypeScript 1.1.0", "SDK Python 2.0.0"]);
}
{
  const same = ["Une entrée par lots", "Des essais plus courts"];
  const a = rel("SDK Python", "2.24.0", 5, [note("Nouveautés", ...same, "Un détail de plus")]), b = rel("SDK TypeScript", "1.24.0", 5.2, [note("Nouveautés", ...same)]);
  const [t] = V.findTwins(byDate([a, b]));
  check("deux paquets sortis ensemble avec les mêmes notes", [t.title, t.lead.id, t.twin.id], ["SDK Python 2.24.0 et TypeScript 1.24.0", a.id, b.id]);
  const v = V.findVersions(byDate([a, b]), NOW, ["SDK Python", "SDK TypeScript"], new Map([[a.id, t], [b.id, t]]));
  check("ils ne font qu'une ligne", v.heads.map((h) => h.title), ["SDK Python 2.24.0 et TypeScript 1.24.0"]);
  check("deux heures d'écart : deux nouvelles", V.findTwins(byDate([a, { ...b, at: a.at - 2 * HOUR }])), []);
}

// ── Langue ──
check("langue d'un texte", [V.isFrench({ title: "La directrice quitte le port", text: "Elle part pour les îles." }), V.isFrench({ title: "The director leaves", text: "She sails for the islands." })], [true, false]);

console.log(failed ? `\n${failed} test(s) en échec` : "\nTous les tests passent");
process.exit(failed ? 1 : 0);
