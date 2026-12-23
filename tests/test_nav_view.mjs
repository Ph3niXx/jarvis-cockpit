// Logique pure de la navigation (cockpit/nav.js, window.cockpitNav) :
// recherche d'onglets de la palette, compteur d'ouvertures par appareil,
// onglet à rouvrir en mode installé, raccourcis Ctrl+chiffre, lien externe,
// idée tapée dans la palette.
// Run: node tests/test_nav_view.mjs
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import fs from "node:fs";

const here = dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
// nav.js écrit window.COCKPIT_NAV en premier : on lui donne un window.
globalThis.window = {};
const N = require(join(here, "..", "cockpit", "nav.js"));
const NAV = globalThis.window.COCKPIT_NAV;

let failures = 0;
function check(name, got, expected) {
  const ok = JSON.stringify(got) === JSON.stringify(expected);
  if (!ok) { failures++; console.log(`FAIL ${name}\n  expected: ${JSON.stringify(expected)}\n  got:      ${JSON.stringify(got)}`); }
  else console.log(`ok   ${name}`);
}
const ids = (items) => items.map((it) => it.id);
const first = (q, opts) => (N.searchNav(q, opts)[0] || {}).id || null;

// ── La sidebar elle-même ─────────────────────────────────────
check("window.cockpitNav est posé", typeof globalThis.window.cockpitNav.searchNav, "function");
check("l'onglet perso gaming s'appelle « Mes jeux » (id inchangé)", N.findNavItem("gaming").label, "Mes jeux");
check("l'onglet de veille garde « Gaming »", N.findNavItem("gaming_news").label, "Gaming");
const allItems = N.navItems();
check("chaque onglet a un libellé court de 11 caractères au plus",
  allItems.filter((it) => !it.short || it.short.length > 11).map((it) => it.id), []);
check("les mots-clés sont des listes de chaînes",
  allItems.filter((it) => it.keywords && !(Array.isArray(it.keywords) && it.keywords.every((k) => typeof k === "string"))).map((it) => it.id), []);

// scripts/validate_spec.py relève les « { id: "x" » écrits après
// window.COCKPIT_NAV : la logique ajoutée en bas de nav.js ne doit pas en
// créer de faux (même lecture que read_nav_ids, commentaires retirés).
{
  const src = fs.readFileSync(join(here, "..", "cockpit", "nav.js"), "utf8")
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .split("\n").map((l) => l.replace(/^\s*\/\/.*$/, "")).join("\n");
  const start = src.indexOf("window.COCKPIT_NAV");
  const seen = [...src.slice(start).matchAll(/\{\s*id\s*:\s*["']([^"']+)["']/g)].map((m) => m[1]);
  check("le relevé textuel de validate_spec.py voit exactement les onglets de la sidebar", seen, ids(allItems));
}

// ── foldText ─────────────────────────────────────────────────
check("foldText : accents, majuscules, apostrophe", N.foldText("Carnet d'Idées"), "carnet d idees");
check("foldText : tiret et esperluette", N.foldText("Stacks & Limits / jarvis-lab"), "stacks limits jarvis lab");
check("foldText : null", N.foldText(null), "");

// ── searchNav : libellé, id, groupe, alias, sans accents ──────
check("« médiathèque » trouve la Médiathèque", first("médiathèque"), "mediatheque");
check("« MEDIATHEQUE » sans accents trouve la Médiathèque", first("MEDIATHEQUE"), "mediatheque");
check("« creator » (id) trouve la Chaîne", first("creator"), "creator");
check("« nerd » (alias) trouve la Chaîne", first("nerd"), "creator");
check("« chaîne » (libellé) trouve la Chaîne", first("chaîne"), "creator");
check("« jobs » trouve Jobs", first("jobs"), "jobs");
check("« emploi » (alias) trouve Jobs", first("emploi"), "jobs");
check("« mes jeux » trouve l'onglet perso", first("mes jeux"), "gaming");
check("« steam » (alias) trouve l'onglet perso", first("steam"), "gaming");
check("« idees » trouve le Carnet", first("idees"), "ideas");
check("« sante » trouve Santé", first("sante"), "sante");
check("« veille ia » (deux mots) met Veille IA en tête", first("veille ia"), "updates");
check("« coulisses » (groupe) trouve un onglet des Coulisses",
  ["sante", "stacks", "jarvis-lab"].includes(first("coulisses")), true);
check("requête sans rapport : aucun onglet", N.searchNav("zzzqqq"), []);
check("requête vide : aucun onglet", N.searchNav("   "), []);
check("limite respectée", N.searchNav("e", { limit: 3 }).length <= 3, true);
// « series » : mot-clé de l'onglet Anime ET de la Médiathèque, même score.
check("à score égal, sans historique : l'ordre de la sidebar", ids(N.searchNav("series")).slice(0, 2), ["anime", "mediatheque"]);
check("à score égal, l'onglet le plus ouvert sur l'appareil passe devant",
  ids(N.searchNav("series", { counts: { mediatheque: 5 } })).slice(0, 2), ["mediatheque", "anime"]);

// ── Compteur d'ouvertures (fenêtre glissante) ────────────────
check("dayKey : jour local", N.dayKey(new Date(2026, 10, 24, 23, 30)), "2026-11-24");
check("shiftDay : -1 au 1er mars", N.shiftDay("2026-03-01", -1), "2026-02-28");
check("shiftDay : -29 depuis le 24 nov.", N.shiftDay("2026-11-24", -29), "2026-10-26");
let st = { v: 1, days: {} };
st = N.recordOpen(st, "brief", "2026-11-24");
st = N.recordOpen(st, "brief", "2026-11-24");
st = N.recordOpen(st, "creator", "2026-11-23");
check("recordOpen additionne par jour", st.days["2026-11-24"].brief, 2);
check("countOpens additionne la fenêtre", N.countOpens(st, "2026-11-24"), { brief: 2, creator: 1 });
const old = N.recordOpen({ v: 1, days: { "2026-09-01": { jobs: 50 }, "pas-un-jour": { x: 1 } } }, "brief", "2026-11-24");
check("recordOpen oublie ce qui sort des 30 jours (et les clés invalides)", Object.keys(old.days), ["2026-11-24"]);
check("countOpens ignore le futur et les valeurs absurdes",
  N.countOpens({ days: { "2026-11-25": { brief: 3 }, "2026-11-24": { jobs: -2, creator: "4", wiki: "abc" } } }, "2026-11-24"),
  { creator: 4 });
check("recordOpen ignore un id vide", N.recordOpen({ v: 1, days: {} }, "", "2026-11-24").days, {});
check("countOpens sur un état corrompu", N.countOpens(null, "2026-11-24"), {});

// ── topPanels / barOrder ─────────────────────────────────────
check("sans historique : brief, creator, jobs, mediatheque", N.topPanels({}), ["brief", "creator", "jobs", "mediatheque"]);
check("les plus ouverts d'abord, complétés par les défauts",
  N.topPanels({ wiki: 9, creator: 12, brief: 3 }), ["creator", "wiki", "brief", "jobs"]);
check("un onglet retiré (inconnu de la sidebar) est ignoré",
  N.topPanels({ jarvis: 40, opps: 12 }), ["brief", "creator", "jobs", "mediatheque"]);
check("exclusion (onglet courant de la palette)",
  N.topPanels({}, { n: 3, exclude: ["brief"] }), ["creator", "jobs", "mediatheque"]);
check("fill : complète avec l'ordre de la sidebar",
  N.topPanels({}, { n: 6, fill: true }), ["brief", "creator", "jobs", "mediatheque", "evening", "review"]);
check("égalité de compteurs : l'ordre des défauts départage",
  N.topPanels({ jobs: 2, creator: 2, wiki: 2 }, { n: 3 }), ["creator", "jobs", "wiki"]);
check("barOrder : les défauts gardent leur place, un nouveau venu se range après",
  N.barOrder(["wiki", "jobs", "brief", "creator"]), ["brief", "creator", "jobs", "wiki"]);

// ── panelToRestore (application installée) ───────────────────
check("hors mode installé : rien", N.panelToRestore({ standalone: false, hash: "", stored: "jobs" }), null);
check("adresse déjà ciblée : rien", N.panelToRestore({ standalone: true, hash: "#creator", stored: "jobs" }), null);
check("dièse seul = pas d'adresse", N.panelToRestore({ standalone: true, hash: "#", stored: "jobs" }), "jobs");
check("onglet mémorisé inconnu : rien", N.panelToRestore({ standalone: true, hash: "", stored: "jarvis" }), null);
check("Brief mémorisé : rien (c'est déjà l'atterrissage)", N.panelToRestore({ standalone: true, hash: "", stored: "brief" }), null);
check("cas nominal", N.panelToRestore({ standalone: true, hash: "", stored: "mediatheque" }), "mediatheque");

// ── digitFromCode (Ctrl+1..8, AZERTY) ────────────────────────
check("Digit1 → 1 (touche « & » en AZERTY)", N.digitFromCode("Digit1"), 1);
check("Numpad8 → 8", N.digitFromCode("Numpad8"), 8);
check("Digit0 → rien", N.digitFromCode("Digit0"), null);
check("KeyA → rien", N.digitFromCode("KeyA"), null);
check("undefined → rien", N.digitFromCode(undefined), null);

// ── safeExternalUrl ──────────────────────────────────────────
check("https accepté", N.safeExternalUrl("https://exemple.org/a?b=1"), "https://exemple.org/a?b=1");
check("http accepté", N.safeExternalUrl("http://exemple.org/"), "http://exemple.org/");
check("javascript: refusé", N.safeExternalUrl("javascript:alert(1)"), null);
check("data: refusé", N.safeExternalUrl("data:text/html,<b>x</b>"), null);
check("chemin relatif refusé", N.safeExternalUrl("/rest/v1/articles"), null);
check("vide refusé", N.safeExternalUrl(""), null);

// ── Idée tapée dans la palette ───────────────────────────────
check("ideaFromText : titre et libellés", N.ideaFromText("Lance un LoRA #jarvis #Apprentissage"),
  { title: "Lance un LoRA", labels: ["jarvis", "apprentissage"] });
check("ideaFromText : libellé accentué normalisé, doublon retiré", N.ideaFromText("Test #Idée #idee"),
  { title: "Test", labels: ["idee"] });
check("ideaFromText : rien que des libellés = pas de titre", N.ideaFromText("#seul").title, "");
check("ideaFromText : une adresse avec ancre reste entière", N.ideaFromText("Relire https://exemple.fr/guide#chapitre-3 avant lundi #lecture"),
  { title: "Relire https://exemple.fr/guide#chapitre-3 avant lundi", labels: ["lecture"] });
const row = N.ideaRow({ title: "T", labels: ["a"] }, "2026-11-24T10:00:00.000Z");
check("ideaRow : la forme exacte de la capture du Carnet", Object.keys(row).sort(),
  ["created_at", "description", "labels", "related_trends", "sector", "status", "title", "updated_at"]);
check("ideaRow : statut seed, secteur other", [row.status, row.sector, row.description], ["seed", "other", ""]);

// ── Les idées du carnet, cherchées par la palette ────────────
{
  const src = fs.readFileSync(join(here, "..", "cockpit", "command-palette.jsx"), "utf8");
  const from = src.indexOf("function inBook("), to = src.indexOf("// ── Les lignes");
  check("inBook : le morceau testé est là", from > 0 && to > from, true);
  const search = new Function(src.slice(from, to) + "\nreturn inBook;")(), W = require("../cockpit/lib/search-words.js");
  const inBook = (rows, query) => search(rows, W.finder(W.started(W.understand(query))));
  const book = [
    { id: 1, title: "Un index des recettes", description: "Par ingrédient restant", labels: ["cuisine"] },
    { id: 2, title: "Playlist qui suit l'allure", notes: "Voir la cuisine du voisin" },
    { id: 3, title: "Une cuisine de poche", labels: null },
    { id: 4, title: "" }, null,
  ];
  check("inBook : un titre passe devant un texte qui cite le mot", ids(inBook(book, "CUISINE")), [3, 1, 2]);
  check("inBook : tous les mots, où qu'ils soient, sans accents", ids(inBook(book, "recettes ingredient")), [1]);
  check("inBook : un mot et un libellé", ids(inBook(book, "index cuisine")), [1]);
  check("inBook : rien trouvé, ou carnet pas encore lu", [inBook(book, "voiture"), inBook(null, "cuisine")], [[], []]);
  check("inBook : quatre idées au plus", inBook(Array.from({ length: 9 }, (_, i) => ({ id: i, title: "Cuisine " + i })), "cuisine").length, 4);
}

// ── Stockage absent (navigation privée, stockage bloqué) ─────
check("openCounts sans localStorage : vide, sans lever", N.openCounts(new Date(2026, 10, 24)), {});
check("lastPanel sans localStorage : null", N.lastPanel(), null);
check("noteOpen sans localStorage : ne lève pas", (() => { try { N.noteOpen("brief"); return true; } catch { return false; } })(), true);

// ── Stockage présent ─────────────────────────────────────────
{
  const mem = {};
  globalThis.window.localStorage = { getItem: (k) => (k in mem ? mem[k] : null), setItem: (k, v) => { mem[k] = String(v); } };
  const day = new Date(2026, 10, 24, 9);
  N.noteOpen("creator", day); N.noteOpen("creator", day); N.noteOpen("jobs", day);
  check("noteOpen puis openCounts", N.openCounts(day), { creator: 2, jobs: 1 });
  N.rememberPanel("jobs");
  check("rememberPanel puis lastPanel", N.lastPanel(), "jobs");
  N.rememberPanel("onglet-inconnu");
  check("rememberPanel ignore un onglet inconnu", N.lastPanel(), "jobs");
  mem["cockpit-open-counts"] = "{pas du json";
  check("compteur illisible : repart de zéro", N.openCounts(day), {});
}

console.log(failures ? `\n${failures} test(s) en echec` : "\nTous les tests passent");
process.exit(failures ? 1 : 0);
