// Tests du module de présentation Médiathèque (JS pur, sans DOM).
// Run: node tests/test_mediatheque_view.mjs
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const here = dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
const V = require(join(here, "..", "cockpit", "lib", "mediatheque-view.js"));

let failures = 0;
function check(name, got, expected) {
  const ok = JSON.stringify(got) === JSON.stringify(expected);
  if (!ok) { failures++; console.log(`FAIL ${name}\n  expected: ${JSON.stringify(expected)}\n  got:      ${JSON.stringify(got)}`); }
  else console.log(`ok   ${name}`);
}

// ── released() ────────────────────────────────────────────────
check("released: saison terminee", V.released({ airing_status: "FINISHED", episodes_total: 24 }), 24);
check("released: saison en diffusion (ep 4 a venir => 3 sortis)",
  V.released({ airing_status: "RELEASING", next_episode_number: 4, episodes_total: null }), 3);
check("released: saison annoncee", V.released({ airing_status: "NOT_YET_RELEASED", episodes_total: 12 }), 0);
check("released: annulee compte ses episodes sortis",
  V.released({ airing_status: "CANCELLED", episodes_total: 6 }), 6);

// ── status() ──────────────────────────────────────────────────
// « à jour » vs « vu » se joue sur la présence d'une saison RELEASING,
// pas sur le fait que tout soit FINISHED.
const S = (id, st, total, next) => ({ id, in_main_chain: true, airing_status: st, episodes_total: total, next_episode_number: next });
const P = (pairs) => new Map(pairs);
check("status: rien de vu => a voir",
  V.status([S("a", "FINISHED", 12)], P([])).id, "to_watch");
check("status: retard sur les episodes sortis => en cours",
  V.status([S("a", "FINISHED", 12)], P([["a", 5]])).id, "watching");
check("status: tout vu mais une saison diffuse => a jour",
  V.status([S("a", "FINISHED", 12), S("b", "RELEASING", null, 4)], P([["a", 12], ["b", 3]])).id, "up_to_date");
check("status: tout vu et rien en diffusion => vu",
  V.status([S("a", "FINISHED", 12), S("b", "FINISHED", 10)], P([["a", 12], ["b", 10]])).id, "seen");
check("status: saison annoncee non diffusee ne retient pas en 'a jour'",
  V.status([S("a", "FINISHED", 12), S("b", "NOT_YET_RELEASED", 12)], P([["a", 12]])).id, "seen");
check("status: compteurs vus/sortis agreges sur la chaine",
  (({ watched, released }) => [watched, released])(
    V.status([S("a", "FINISHED", 12), S("b", "RELEASING", null, 4)], P([["a", 12], ["b", 1]]))),
  [13, 15]);

// ── currentEntryOf() ──────────────────────────────────────────
const CHAIN = [
  { id: "c2", in_main_chain: true, sort_order: 2, airing_status: "FINISHED", episodes_total: 12 },
  { id: "c1", in_main_chain: true, sort_order: 1, airing_status: "FINISHED", episodes_total: 24 },
  { id: "bonus", in_main_chain: false, sort_order: 0, airing_status: "FINISHED", episodes_total: 3 },
];
check("currentEntryOf: premiere entree non rattrapee, dans l'ordre de la chaine",
  V.currentEntryOf(CHAIN, P([["c1", 10]])).id, "c1");
check("currentEntryOf: saute les saisons rattrapees",
  V.currentEntryOf(CHAIN, P([["c1", 24], ["c2", 3]])).id, "c2");
check("currentEntryOf: ignore les bonus hors chaine",
  V.currentEntryOf([CHAIN[2]], P([])), null);
check("currentEntryOf: tout rattrape => null",
  V.currentEntryOf(CHAIN, P([["c1", 24], ["c2", 12]])), null);

// ── normalize() / matchesQuery() ──────────────────────────────
check("normalize: accents et casse", V.normalize("Frieren: Au-delà"), "frieren: au-dela");
check("normalize: null tolere", V.normalize(null), "");
check("matchesQuery: apostrophe droite ou courbe, des deux cotes",
  [["Hell\u2019s Kitchen", "hell's"], ["Hell's Kitchen", "hell\u2019s"]].map(([title_english, q]) => V.matchesQuery({ title_english }, q)), [true, true]);

const FR = { title_english: "The Apothecary Diaries", title_romaji: "Kusuriya no Hitorigoto", title_native: "薬屋のひとりごと" };
check("matchesQuery: titre anglais partiel", V.matchesQuery(FR, "apoth"), true);
check("matchesQuery: titre romaji", V.matchesQuery(FR, "kusuriya"), true);
check("matchesQuery: titre natif", V.matchesQuery(FR, "薬屋"), true);
check("matchesQuery: insensible aux accents", V.matchesQuery({ title_english: "Café Terrace" }, "cafe"), true);
check("matchesQuery: aucune correspondance", V.matchesQuery(FR, "naruto"), false);
check("matchesQuery: requete vide = faux", V.matchesQuery(FR, "   "), false);
check("matchesQuery: titres manquants toleres", V.matchesQuery({ title_english: null, title_romaji: null }, "x"), false);

{
  const f = { id: "brume", source: "anilist", source_root_id: 10, title_english: "La Brume" };
  const list = [
    { id: "b1", franchise_id: "brume", source_id: 10, kind: "season", season_number: 1, title_english: "La Brume" },
    { id: "b2", franchise_id: "brume", source_id: 11, kind: "season", season_number: 2, title_english: "La Brume Season 2" },
    { id: "b3", franchise_id: "brume", source_id: 12, kind: "movie", title_english: "La Brume: Le Phare", title_romaji: "Kiri: Toudai" },
  ];
  const found = (q) => (V.matchingEntry(f, list, q) || {}).id || null;
  check("matchingEntry: un film se retrouve par son propre nom, anglais ou romaji", [found("le phare"), found("toudai")], ["b3", "b3"]);
  check("matchingEntry: ni le nom de la licence, ni « season », ni deux lettres", [found("la brume"), found("season"), found("le")], [null, null, null]);

  const serie = { id: "serie", source: "tmdb_tv", source_root_id: 10 }, film = { id: "film", source: "tmdb_movie", source_root_id: 10 };
  const keys = V.ownedKeys([f, serie, film], [...list, { source: "tmdb_season", source_id: 12, franchise_id: "serie" }]);
  check("ownedKeys: une saison retrouve sa franchise, et le meme nombre ne se confond pas d'une source a l'autre",
    [["anilist", 12], ["anilist", 10], ["tmdb_tv", 10], ["tmdb_movie", 10], ["tmdb_tv", 12], [null, 10]].map(([src, id]) => keys.get(V.sourceKey(src, id)) || null),
    ["brume", "brume", "serie", "film", null, "brume"]);

  // Recherche en ligne : lignes telles que le panel les prepare.
  const lib = {
    franchises: [Object.assign({ title_native: "\u9727" }, f), Object.assign({ media_type: "tv", title_english: "Les Quais" }, serie)],
    entries: [Object.assign({ in_main_chain: true, start_date: "2019-04-01" }, list[0]), Object.assign({ in_main_chain: true, start_date: "2022-10-01" }, list[1]),
      Object.assign({ start_date: "2021-07-01" }, list[2]), { franchise_id: "serie", source: "tmdb_season", source_id: 90, kind: "season", start_date: "2020-01-01", title_english: "Les Quais" }],
  };
  lib.owned = V.ownedKeys(lib.franchises, lib.entries);
  const ani = (id, title, year, o) => Object.assign({ src: "anilist", id, type: "anime", movie: false, titles: [title], year }, o);
  const tmdb = (id, title, year, kind) => ({ src: "tmdb", id, kind: kind || "tv", type: kind || "tv", movie: kind === "movie", titles: [title], year });
  const sorted = (rows, q) => { const out = V.sortFound(rows, q, lib); return [out.mine, out.fresh.map((r) => `${r.src} ${r.id}`)]; };
  check("sortFound: l'anime de TMDB est celui d'AniList, meme ecrit autrement, a un an pres",
    sorted([ani(1, "MARE\u0301E: Haute", 2020), tmdb(2, "Maree - Haute", "2021"), tmdb(3, "Mar\u00e9e Haute", "2024")], "maree"), [[], ["anilist 1", "tmdb 3"]]);
  check("sortFound: un film n'est pas une serie, une annee inconnue ne prouve rien",
    sorted([ani(1, "Maree", 2020), tmdb(2, "Maree", "2020", "movie"), tmdb(3, "Maree", null)], "maree"), [[], ["anilist 1", "tmdb 2", "tmdb 3"]]);
  check("sortFound: un film d'animation n'est pas propose deux fois",
    sorted([ani(1, "Maree, le film", 2020, { movie: true }), tmdb(2, "Mar\u00e9e : le film", "2020", "movie")], "maree"), [[], ["anilist 1"]]);
  check("sortFound: deja chez soi, par son numero ou par son double chez TMDB, une fois",
    sorted([ani(10, "La Brume", 2019), ani(11, "La Brume Season 2", 2022), tmdb(5, "La Brume", "2019"), tmdb(6, "La Brume: Le Phare", "2021", "movie"), tmdb(7, "La Brume", "2023")], "brume"),
    [["brume"], ["tmdb 7"]]);
  check("sortFound: une serie suivie chez TMDB se retrouve par son numero, jamais par son titre",
    sorted([tmdb(10, "Les Quais", "2020"), tmdb(12, "Les Quais", "2020")], "quais"), [["serie"], ["tmdb 12"]]);
  check("sortFound: le titre tape d'abord, puis ce qui commence par lui, ce qui le contient, le reste ; une ligne de chaque source a son tour",
    sorted([ani(1, "Haute Maree", 2001), ani(2, "Autre chose", 2002), ani(3, "Marees noires", 2003), ani(4, "Maree basse", 2004),
      ani(5, "Maree", 2005, { type: "manga" }), ani(6, "Maree rouge", 2006, { type: "manga" }), tmdb(7, "Maree blanche", "2007"), tmdb(8, "MAREE", "2008", "movie")], "mar\u00e9e")[1],
    ["anilist 5", "tmdb 8", "anilist 3", "anilist 6", "tmdb 7", "anilist 4", "anilist 1", "anilist 2"]);
  check("sortFound: rien a trier", V.sortFound([], "maree", lib), { mine: [], fresh: [] });
}

// ── pickRail() ────────────────────────────────────────────────
const card = (id, stId, touch, shelved) => ({
  f: { id, shelved: !!shelved, title_english: id }, entries: [],
  st: { id: stId }, lastTouch: touch,
});
const CARDS = [
  card("black-clover", "watching", 300),
  card("apothecary", "watching", 500),
  card("code-geass", "watching", 100),
  card("slime", "up_to_date", 900),
  card("naruto", "seen", 800),
  card("range", "watching", 999, true),
];
check("pickRail: watching seuls, tries par activite, hero exclu, shelved exclu",
  V.pickRail(CARDS, ["apothecary"]).map((c) => c.f.id), ["black-clover", "code-geass"]);
check("pickRail: sans hero connu, tout le watching non range",
  V.pickRail(CARDS, []).map((c) => c.f.id), ["apothecary", "black-clover", "code-geass"]);
check("pickRail: aucune serie en cours => vide",
  V.pickRail([card("slime", "up_to_date", 1)], []), []);

// ── nextAiringOf() / pickHero() ───────────────────────────────
const hcard = (id, stId, touch, opts) => Object.assign({
  f: { id, shelved: false, title_english: id, added_at: "2026-01-01" },
  entries: [], st: { id: stId }, lastTouch: touch,
}, opts || {});
const airingIn = (d) => ({ airing_status: "RELEASING", next_episode_airing_at: new Date(2026, 6, d, 12, 0).toISOString() });
check("nextAiringOf: aucune diffusion connue => null", V.nextAiringOf(hcard("x", "seen", 0)), null);
check("nextAiringOf: retient la plus proche des diffusions annoncees",
  V.nextAiringOf({ entries: [airingIn(30), airingIn(26),
    { airing_status: "NOT_YET_RELEASED", next_episode_airing_at: new Date(2026, 6, 25, 12, 0).toISOString() }] }),
  new Date(2026, 6, 26, 12, 0).getTime());

const heroOf = (cards) => { const h = V.pickHero(cards); return h && [h.card.f.id, h.kind]; };
check("pickHero: bibliotheque vide => null", V.pickHero([]), null);
check("pickHero: uniquement des franchises rangees => null",
  V.pickHero([{ f: { id: "r", shelved: true }, entries: [], st: { id: "watching" }, lastTouch: 9 }]), null);
check("pickHero: regle 1 = la franchise 'en cours' la plus recemment touchee",
  heroOf(CARDS), ["apothecary", "resume"]);
check("pickHero: sans 'en cours', l'a-jour dont l'episode arrive le plus tot",
  heroOf([hcard("slime", "up_to_date", 900, { entries: [airingIn(30)] }),
          hcard("dandadan", "up_to_date", 100, { entries: [airingIn(26)] })]),
  ["dandadan", "next_ep"]);
check("pickHero: a-jour sans date connue => repli sur l'activite",
  heroOf([hcard("slime", "up_to_date", 100), hcard("dandadan", "up_to_date", 900)]),
  ["dandadan", "next_ep"]);
check("pickHero: sinon 'a voir' le plus recemment ajoute",
  heroOf([
    { f: { id: "vieux", shelved: false, added_at: "2026-01-01" }, entries: [], st: { id: "to_watch" }, lastTouch: 0 },
    { f: { id: "neuf", shelved: false, added_at: "2026-07-01" }, entries: [], st: { id: "to_watch" }, lastTouch: 0 },
    hcard("naruto", "seen", 900)]),
  ["neuf", "discover"]);
check("pickHero: en dernier recours, un titre deja vu",
  heroOf([hcard("naruto", "seen", 800), hcard("bleach", "seen", 900)]), ["bleach", "seen"]);

// INVARIANT CENTRAL : hero et rail ne montrent jamais la même franchise.
// pickRail retire la franchise du hero, ce qui ne suffit QUE parce que pickHero
// choisit une franchise « en cours » en règle 1. Réordonner ses règles casserait
// la déduplication en silence : c'est cette assertion qui tient le contrat.
const HERO_PICK = V.pickHero(CARDS);
check("hero ∉ rail : la franchise du hero n'apparait jamais dans le rail",
  V.pickRail(CARDS, [HERO_PICK.card.f.id]).some((c) => c.f.id === HERO_PICK.card.f.id), false);
check("hero ∉ rail : le rail garde les autres 'en cours'",
  V.pickRail(CARDS, [HERO_PICK.card.f.id]).map((c) => c.f.id), ["black-clover", "code-geass"]);

// ── buildWeek() ───────────────────────────────────────────────
// Ancrage : vendredi 24 juillet 2026, 10 h locales (construit en heure locale
// pour rester indépendant du fuseau de la machine de test).
const NOW = new Date(2026, 6, 24, 10, 0, 0).getTime();
const localAt = (y, m, d, h, min) => new Date(y, m, d, h, min, 0).toISOString();

const FRANCHISES = new Map([
  ["f-slime", { id: "f-slime", shelved: false, title_english: "Slime", cover_url: "https://img/slime.jpg" }],
  ["f-rezero", { id: "f-rezero", shelved: false, title_english: "Re:ZERO" }],
  ["f-frieren", { id: "f-frieren", shelved: false, title_english: "Frieren" }],
  ["f-range", { id: "f-range", shelved: true, title_english: "Rangee" }],
]);
const ENTRIES = [
  { id: "e-slime", franchise_id: "f-slime", kind: "season", in_main_chain: true, title_english: "Slime S5",
    airing_status: "RELEASING", next_episode_number: 16, next_episode_airing_at: localAt(2026, 6, 24, 16, 0) },
  { id: "e-rezero", franchise_id: "f-rezero", kind: "season", in_main_chain: true, title_english: "Re:ZERO S5",
    airing_status: "RELEASING", next_episode_number: 12, next_episode_airing_at: localAt(2026, 7, 12, 15, 0) },
  { id: "e-frieren-s3", franchise_id: "f-frieren", kind: "season", in_main_chain: true, title_english: null,
    title_romaji: "Frieren S3", airing_status: "NOT_YET_RELEASED", start_date: "2027-10-01" },
  { id: "e-frieren-bonus", franchise_id: "f-frieren", kind: "other", in_main_chain: false, title_english: null,
    title_romaji: null, airing_status: "RELEASING", next_episode_number: null, next_episode_airing_at: null },
  { id: "e-main-undated", franchise_id: "f-slime", kind: "season", in_main_chain: true, title_english: "Slime S6",
    airing_status: "RELEASING", next_episode_number: null, next_episode_airing_at: null },
  { id: "e-range", franchise_id: "f-range", kind: "season", in_main_chain: true, title_english: "Rangee S2",
    airing_status: "RELEASING", next_episode_number: 3, next_episode_airing_at: localAt(2026, 6, 26, 12, 0) },
];
const W = V.buildWeek(ENTRIES, FRANCHISES, NOW);

check("buildWeek: 7 colonnes", W.days.length, 7);
check("buildWeek: la premiere colonne est aujourd'hui minuit",
  W.days[0].ts, new Date(2026, 6, 24, 0, 0, 0).getTime());
check("buildWeek: diffusion du jour dans la colonne 0",
  W.days[0].items.map((i) => i.entryId), ["e-slime"]);
check("buildWeek: numero d'episode remonte", W.days[0].items[0].ep, 16);
check("buildWeek: franchise rangee exclue de la grille",
  W.days.flatMap((d) => d.items).filter((i) => i.franchiseId === "f-range"), []);
check("buildWeek: un seul item dans la grille", W.count, 1);
check("buildWeek: au-dela de J+6 en 'plus tard'",
  W.later.filter((i) => i.reason === "airing").map((i) => i.entryId), ["e-rezero"]);
check("buildWeek: premiere annoncee en 2027 hors horizon J+90",
  W.later.filter((i) => i.entryId === "e-frieren-s3"), []);
check("buildWeek: bonus hors chaine sans date ignore",
  W.later.filter((i) => i.entryId === "e-frieren-bonus"), []);
check("buildWeek: saison de la chaine sans date => 'date inconnue' en dernier",
  W.later.map((i) => [i.entryId, i.reason]), [["e-rezero", "airing"], ["e-main-undated", "undated"]]);
// Le poster accompagne l'item : l'agenda identifie une serie par sa jaquette,
// pas seulement par un titre tronque.
check("buildWeek: le poster de la franchise voyage avec l'item de grille",
  W.days[0].items[0].cover, "https://img/slime.jpg");
check("buildWeek: franchise sans poster => cover null (jamais undefined)",
  W.later.find((i) => i.entryId === "e-rezero").cover, null);
check("buildWeek: libelle replie sur le titre de la franchise quand l'entree n'a aucun titre",
  V.buildWeek([{ id: "x", franchise_id: "f-slime", kind: "season", in_main_chain: true,
    airing_status: "RELEASING", next_episode_number: 2,
    next_episode_airing_at: localAt(2026, 6, 25, 12, 0) }], FRANCHISES, NOW).days[1].items[0].label,
  "Slime");
check("buildWeek: libelle prend le titre romaji de l'entree avant celui de la franchise",
  V.buildWeek([{ id: "y", franchise_id: "f-slime", kind: "season", in_main_chain: true,
    title_english: null, title_romaji: "Slime S7 (romaji)", airing_status: "RELEASING", next_episode_number: 2,
    next_episode_airing_at: localAt(2026, 6, 25, 12, 0) }], FRANCHISES, NOW).days[1].items[0].label,
  "Slime S7 (romaji)");

// Première annoncée dans la fenêtre => elle entre dans la grille, sans numéro d'épisode.
const W2 = V.buildWeek([{ id: "p", franchise_id: "f-slime", kind: "season", in_main_chain: true,
  title_english: "Slime S6", airing_status: "NOT_YET_RELEASED", start_date: "2026-07-27" }], FRANCHISES, NOW);
check("buildWeek: premiere proche placee dans la grille",
  W2.days.map((d) => d.items.length), [0, 0, 0, 1, 0, 0, 0]);
check("buildWeek: premiere sans numero d'episode", W2.days[3].items[0].ep, null);
check("buildWeek: semaine vide et rien apres => tout a zero",
  V.buildWeek([], FRANCHISES, NOW), { days: W.days.map((d) => ({ ts: d.ts, items: [] })), later: [], count: 0 });

// ── Dates périmées (sync quotidien 07:30 UTC : entre la diffusion et le sync
// du lendemain, next_episode_airing_at pointe dans le passé) ──
const STALE_MAIN = { id: "e-stale", franchise_id: "f-slime", kind: "season", in_main_chain: true,
  title_english: "Slime S5", airing_status: "RELEASING", next_episode_number: 16,
  next_episode_airing_at: localAt(2026, 6, 23, 20, 0) };   // hier 20 h
const WS = V.buildWeek([STALE_MAIN], FRANCHISES, NOW);
check("buildWeek: chaine principale a la date perimee => 'plus tard' sans date, pas de disparition",
  WS.later.map((i) => [i.entryId, i.reason, i.at, i.daysAhead]), [["e-stale", "undated", null, null]]);
check("buildWeek: la chaine a la date perimee ne squatte aucune colonne",
  WS.days.flatMap((d) => d.items).length + WS.count, 0);
const WSB = V.buildWeek([Object.assign({}, STALE_MAIN, { id: "e-stale-bonus", in_main_chain: false })], FRANCHISES, NOW);
check("buildWeek: bonus hors chaine a la date perimee => ecarte (aucun repli)",
  [WSB.later.length, WSB.count], [0, 0]);
check("buildWeek: diffuse plus tot aujourd'hui => reste dans la colonne 0",
  V.buildWeek([Object.assign({}, STALE_MAIN, { next_episode_airing_at: localAt(2026, 6, 24, 8, 0) })],
    FRANCHISES, NOW).days[0].items.map((i) => [i.entryId, i.reason]), [["e-stale", "airing"]]);
// Date au 2 et pas au 1er : depuis le 2026-11-24, un 1er du mois sans précision
// connue se lit comme un MOIS (voir « Précision des dates » plus bas), et
// « juillet 2026 » est encore à venir le 24 juillet. Ce cas-ci teste une date
// exacte déjà passée.
check("buildWeek: premiere annoncee dans le passe reste ecartee (pas de repli 'undated')",
  V.buildWeek([{ id: "e-old-prem", franchise_id: "f-slime", kind: "season", in_main_chain: true,
    title_english: "Slime S0", airing_status: "NOT_YET_RELEASED", start_date: "2026-07-02" }], FRANCHISES, NOW),
  { days: W.days.map((d) => ({ ts: d.ts, items: [] })), later: [], count: 0 });

// ── daysAhead (Finding 1 : plus de division ms/86400000 dans la vue) ──
check("buildWeek: daysAhead d'un item de grille = index de colonne",
  W2.days[3].items[0].daysAhead, 3);
check("buildWeek: daysAhead d'un item 'plus tard' date = ecart calendaire (jamais une division ms)",
  W.later.find((i) => i.entryId === "e-rezero").daysAhead, 19);
check("buildWeek: daysAhead null pour un item 'plus tard' sans date",
  W.later.find((i) => i.entryId === "e-main-undated").daysAhead, null);

// « plus tard » plafonne a LATER_CAP (6).
const LATER_OVERFLOW = Array.from({ length: 9 }, (_, i) => ({
  id: `later-${i}`, franchise_id: "f-slime", kind: "season", in_main_chain: true,
  title_english: `Slime E${i}`, airing_status: "RELEASING", next_episode_number: i + 1,
  next_episode_airing_at: localAt(2026, 7, i + 1, 12, 0),
}));
const W3 = V.buildWeek(LATER_OVERFLOW, FRANCHISES, NOW);
check("buildWeek: 'plus tard' plafonne a 6 items malgre 9 candidats", W3.later.length, 6);

// ── isEvening() / pickTonight() ────────────────────────────────
const at = (h, m = 0) => new Date(2026, 6, 25, h, m, 0).getTime();

check("isEvening: 9 h du matin => non", V.isEvening(at(9)), false);
check("isEvening: 18 h => oui", V.isEvening(at(18)), true);
check("isEvening: 23 h => oui", V.isEvening(at(23)), true);
check("isEvening: 1 h du matin => oui", V.isEvening(at(1)), true);
check("isEvening: 2 h du matin => non", V.isEvening(at(2)), false);

// Fabrique de cartes. `st` est fourni tel que le panel le calcule.
function mkCard(id, stId, entries, opts) {
  const o = opts || {};
  return {
    f: { id, source_root_id: id, title_english: id, shelved: !!o.shelved, added_at: o.added_at || "2026-01-01" },
    entries,
    st: { id: stId },
    lastTouch: o.lastTouch || 0,
  };
}
function mkEntry(id, o) {
  return {
    id, in_main_chain: o.chain !== false, kind: o.kind || "season", season_number: o.season || 1,
    airing_status: o.status || "FINISHED", episodes_total: o.total != null ? o.total : 12,
    next_episode_number: o.nextEp || null, next_episode_airing_at: o.airingAt || null,
    runtime_minutes: o.runtime === undefined ? 24 : o.runtime, sort_order: o.sort || 1,
  };
}
const EMPTY_CTX = { budgetMin: 60 };
const roles = (picks) => picks.map((p) => p.role);
const ids = (picks) => picks.map((p) => p.card.f.id);

check("pickTonight: bibliotheque vide => aucune proposition",
  V.pickTonight([], new Map(), EMPTY_CTX, at(21)), []);

// « Vient de sortir » : la date stockée est AUJOURD'HUI et déjà passée.
const FRESH_E = mkEntry("e1", { status: "RELEASING", total: 24, nextEp: 13, airingAt: new Date(at(18)).toISOString() });
const FRESH = mkCard("fresh", "up_to_date", [FRESH_E]);
check("pickTonight: episode diffuse aujourd'hui non vu => role fresh",
  roles(V.pickTonight([FRESH], new Map([["e1", 12]]), EMPTY_CTX, at(21))), ["fresh"]);
check("pickTonight: episode d'aujourd'hui deja vu => pas de fresh",
  V.pickTonight([FRESH], new Map([["e1", 13]]), EMPTY_CTX, at(21)), []);
check("pickTonight: episode d'aujourd'hui pas encore diffuse => pas de fresh",
  V.pickTonight([FRESH], new Map([["e1", 12]]), EMPTY_CTX, at(12)), []);

// Budget : un film de 120 min ne rentre pas dans 30 minutes.
const FILM = mkCard("film", "to_watch", [mkEntry("f1", { kind: "movie", total: 1, runtime: 120 })]);
check("pickTonight: budget 30 min face a un seul film de 120 min => rien",
  V.pickTonight([FILM], new Map(), { budgetMin: 30 }, at(21)), []);
check("pickTonight: budget 2 h+ (null) => le film passe",
  roles(V.pickTonight([FILM], new Map(), { budgetMin: null }, at(21))), ["discover"]);

// Durée inconnue : acceptée partout, mais classée derrière une durée connue compatible.
const UNK = mkCard("unk", "to_watch", [mkEntry("u1", { runtime: null })], { added_at: "2026-06-01" });
const KNOWN = mkCard("known", "to_watch", [mkEntry("k1", { runtime: 22 })], { added_at: "2026-01-01" });
check("pickTonight: duree inconnue acceptee mais classee apres une duree connue",
  ids(V.pickTonight([UNK, KNOWN], new Map(), { budgetMin: 30 }, at(21))), ["known"]);

// Une franchise ne peut occuper qu'un rôle.
const BOTH_E = mkEntry("b1", { status: "RELEASING", total: 24, nextEp: 13, airingAt: new Date(at(18)).toISOString() });
const BOTH = mkCard("both", "watching", [BOTH_E], { lastTouch: 99 });
check("pickTonight: une franchise eligible a deux roles n'apparait qu'une fois",
  ids(V.pickTonight([BOTH], new Map([["b1", 5]]), EMPTY_CTX, at(21))), ["both"]);

// Mis de côté : jamais proposé.
const SHELVED = mkCard("shelved", "watching", [mkEntry("s1", {})], { shelved: true });
check("pickTonight: franchise mise de cote jamais proposee",
  V.pickTonight([SHELVED], new Map([["s1", 1]]), EMPTY_CTX, at(21)), []);

// Après 23 h, un format long recule derrière un format court.
const LONG = mkCard("long", "to_watch", [mkEntry("l1", { kind: "movie", total: 1, runtime: 118 })], { added_at: "2026-06-01" });
const SHORT = mkCard("short", "to_watch", [mkEntry("sh1", { runtime: 24 })], { added_at: "2026-01-01" });
check("pickTonight: a 21 h, budget illimite => le plus proche du budget d'abord (le long)",
  ids(V.pickTonight([SHORT, LONG], new Map(), { budgetMin: null }, at(21))), ["long"]);
check("pickTonight: a 23 h, le format long recule derriere le court",
  ids(V.pickTonight([SHORT, LONG], new Map(), { budgetMin: null }, at(23, 30))), ["short"]);

// Le tri de nuit est CROISSANT, pas un seuil binaire long/court : sinon trois
// candidats de 76, 139 et 201 min tombent du meme cote et c'est le plus long
// qui sort. Cas constate sur donnees reelles le 2026-07-25.
const L76 = mkCard("l76", "to_watch", [mkEntry("a76", { runtime: 76 })], { added_at: "2026-01-01" });
const L139 = mkCard("l139", "to_watch", [mkEntry("a139", { kind: "movie", total: 1, runtime: 139 })], { added_at: "2026-02-01" });
const L201 = mkCard("l201", "to_watch", [mkEntry("a201", { kind: "movie", total: 1, runtime: 201 })], { added_at: "2026-03-01" });
const LONGS = [L139, L201, L76];
check("pickTonight: a 21 h, budget illimite => le plus long (au plus pres du budget)",
  ids(V.pickTonight(LONGS, new Map(), { budgetMin: null }, at(21))), ["l201"]);
check("pickTonight: a 23 h 30, trois formats longs => le MOINS long l'emporte",
  ids(V.pickTonight(LONGS, new Map(), { budgetMin: null }, at(23, 30))), ["l76"]);

// Rôle sans candidat : la carte se réduit, aucun remplissage.
const ONLY_RESUME = mkCard("r", "watching", [mkEntry("r1", { total: 12 })], { lastTouch: 5 });
check("pickTonight: un seul role servi => une seule proposition, pas de remplissage",
  roles(V.pickTonight([ONLY_RESUME], new Map([["r1", 3]]), EMPTY_CTX, at(21))), ["resume"]);

// Les trois rôles ensemble, dans l'ordre.
const THREE = V.pickTonight([FRESH, ONLY_RESUME, KNOWN],
  new Map([["e1", 12], ["r1", 3]]), EMPTY_CTX, at(21));
check("pickTonight: trois roles servis dans l'ordre fresh, resume, discover",
  roles(THREE), ["fresh", "resume", "discover"]);

// Accroche.
check("tonightHeadline: rien a proposer => null",
  V.tonightHeadline([], at(21)), null);
check("tonightHeadline: apres 23 h",
  V.tonightHeadline(THREE, at(23, 30)), "Il est tard, plutôt un format court");
check("tonightHeadline: avant 23 h",
  V.tonightHeadline(THREE, at(21)), "Ce soir");

// ── pickRail() × pickTonight() ─────────────────────────────────
check("pickRail: liste d'exclusion vide => tout ce qui est en cours",
  V.pickRail([ONLY_RESUME], []).map((c) => c.f.id), ["r"]);
check("pickRail: exclut chaque id fourni",
  V.pickRail([ONLY_RESUME], ["r"]).map((c) => c.f.id), []);

// L'invariant : aucune franchise proposée par « Ce soir » ne réapparaît au rail.
const RAIL_A = mkCard("ra", "watching", [mkEntry("ra1", { total: 12 })], { lastTouch: 9 });
const RAIL_B = mkCard("rb", "watching", [mkEntry("rb1", { total: 12 })], { lastTouch: 8 });
const PROG_RAIL = new Map([["ra1", 3], ["rb1", 3]]);
const T_RAIL = V.pickTonight([RAIL_A, RAIL_B], PROG_RAIL, EMPTY_CTX, at(21));
const RAIL_OUT = V.pickRail([RAIL_A, RAIL_B], T_RAIL.map((p) => p.card.f.id));
check("invariant: tonight ∩ rail = vide",
  RAIL_OUT.filter((c) => T_RAIL.some((p) => p.card.f.id === c.f.id)).length, 0);
check("invariant: le rail garde bien l'autre franchise",
  RAIL_OUT.map((c) => c.f.id), ["rb"]);

// ── Sections (cardsOfSection / countBySection / typeOf) ───────
// Le piege : media_type est NULLABLE. Les 47 franchises anterieures a la
// migration TMDB n'en portent pas et doivent tomber dans « anime », sinon la
// section par defaut s'ouvre vide sur une bibliotheque pleine.
const secCard = (id, mediaType, shelved) => ({
  f: { id, media_type: mediaType, shelved: !!shelved, title_english: id },
  entries: [], st: { id: "watching" }, lastTouch: 1,
});
const SEC_CARDS = [
  secCard("frieren", "anime"),
  secCard("naruto", null),                 // legacy : pas de media_type
  secCard("severance", "tv"),
  secCard("dune", "movie"),
  secCard("shelved-anime", "anime", true),
  secCard("shelved-tv", "tv", true),
];
const SECTION_IDS = ["anime", "tv", "movie"];

check("typeOf: media_type absent => anime (defaut historique)",
  V.typeOf({ id: "x" }), "anime");
check("typeOf: media_type null => anime",
  V.typeOf({ id: "x", media_type: null }), "anime");
check("typeOf: media_type explicite respecte",
  V.typeOf({ id: "x", media_type: "tv" }), "tv");

check("cardsOfSection: anime ramasse les legacy sans media_type",
  V.cardsOfSection(SEC_CARDS, "anime").map((c) => c.f.id),
  ["frieren", "naruto", "shelved-anime"]);
check("cardsOfSection: tv n'attrape que les series",
  V.cardsOfSection(SEC_CARDS, "tv").map((c) => c.f.id), ["severance", "shelved-tv"]);
check("cardsOfSection: movie",
  V.cardsOfSection(SEC_CARDS, "movie").map((c) => c.f.id), ["dune"]);
check("cardsOfSection: section inconnue => vide, jamais un repli silencieux sur anime",
  V.cardsOfSection(SEC_CARDS, "manga"), []);
check("cardsOfSection: liste vide toleree", V.cardsOfSection([], "anime"), []);
// Le filtrage de section ne juge NI le statut NI les mises de cote : ces deux
// regles appartiennent aux chips de la collection. Une section qui les
// appliquerait ferait disparaitre le chip « Mis de cote » de son propre rayon.
check("cardsOfSection: garde les mises de cote (c'est le chip qui tranche)",
  V.cardsOfSection(SEC_CARDS, "tv").filter((c) => c.f.shelved).map((c) => c.f.id),
  ["shelved-tv"]);

check("countBySection: compteurs d'onglet, mises de cote exclues",
  V.countBySection(SEC_CARDS, SECTION_IDS), { anime: 2, tv: 1, movie: 1 });
check("countBySection: une section sans titre affiche 0, pas undefined",
  V.countBySection([secCard("frieren", "anime")], SECTION_IDS),
  { anime: 1, tv: 0, movie: 0 });
check("countBySection: un type hors sections declarees n'invente pas de cle",
  V.countBySection([secCard("berserk", "manga")], SECTION_IDS),
  { anime: 0, tv: 0, movie: 0 });

// Invariant de partition : chaque carte tombe dans exactement une section
// declaree (ou aucune, si son type n'est pas encore une section). Sans ca, une
// franchise deviendrait invisible partout : le mode d'echec le plus couteux ici,
// puisqu'elle reste en base et parait perdue.
check("invariant: les sections partitionnent la bibliotheque, aucune carte perdue",
  SECTION_IDS.reduce((n, s) => n + V.cardsOfSection(SEC_CARDS, s).length, 0),
  SEC_CARDS.length);

// ── Manga : released() / libelles ──────────────────
// Le piege central : un manga RELEASING n'a pas de nextAiringEpisode, donc
// next_episode_number est null, donc la branche RELEASING de released()
// renverrait 0 -> max=0 dans MdtStepper -> stepper DESACTIVE. Un manga en
// cours de publication serait integralement non declarable.
// `in_main_chain` et `sort_order` ne sont pas decoratifs : currentEntryOf()
// fait `entries.filter((e) => e.in_main_chain)` et rendrait null sans eux.
// toEntryRows ecrit toujours ces deux champs, la fixture colle donc au reel.
const mangaOngoing = { id: "mg1", kind: "manga", airing_status: "RELEASING",
  episodes_total: 37, next_episode_number: null, season_number: null,
  in_main_chain: true, sort_order: 0 };
const mangaDone = { id: "mg2", kind: "manga", airing_status: "FINISHED",
  episodes_total: 29, next_episode_number: null, season_number: null,
  in_main_chain: true, sort_order: 0 };
const mangaUnknown = { id: "mg3", kind: "manga", airing_status: "RELEASING",
  episodes_total: null, next_episode_number: null, season_number: null,
  in_main_chain: true, sort_order: 0 };

check("released: manga RELEASING => ses tomes, PAS 0 (sinon stepper mort)",
  V.released(mangaOngoing), 37);
check("released: manga FINISHED => ses tomes", V.released(mangaDone), 29);
// Jamais null : status() fait `s + released(e)` (que null traverse) mais
// currentEntryOf() fait `watched < released(e)`, et `5 < null` est FAUX :
// le manga ne serait alors jamais l'entree courante, sans aucune erreur.
check("released: manga sans volumes => 0, jamais null", V.released(mangaUnknown), 0);
check("released: le type de retour reste un nombre",
  typeof V.released(mangaUnknown), "number");

// unitLongOf rend la forme LONGUE, pour les libelles qui ecrivent le mot en
// entier (boutons "+1 ...", aria-labels, titres).
check("unitLongOf: manga => tome", V.unitLongOf(mangaOngoing), "tome");
check("unitLongOf: saison => episode", V.unitLongOf({ kind: "season" }), "épisode");
check("unitLongOf: film => episode", V.unitLongOf({ kind: "movie" }), "épisode");
check("unitLongOf: entree sans kind => episode (defaut historique)",
  V.unitLongOf({}), "épisode");

// status() et currentEntryOf() doivent continuer de fonctionner sur un manga.
check("status: manga entame => En cours",
  V.status([mangaOngoing], new Map([["mg1", 11]])).id, "watching");
check("status: manga entame sans total connu => En cours, jamais « a jour »",
  V.status([mangaUnknown], new Map([["mg3", 5]])).id, "watching");
check("status: manga sans total connu, pas entame => A lire",
  V.status([mangaUnknown], new Map()).id, "to_watch");
check("status: manga tout lu et termine => Vu",
  V.status([mangaDone], new Map([["mg2", 29]])).id, "seen");

check("currentEntryOf: le manga entame est bien l'entree courante",
  (V.currentEntryOf([mangaOngoing], new Map([["mg1", 11]])) || {}).id, "mg1");

check("currentEntryOf: un manga sans total connu reste l'entree courante, commence ou non",
  [0, 11].map((w) => (V.currentEntryOf([mangaUnknown], new Map([["mg3", w]])) || {}).id), ["mg3", "mg3"]);
check("currentEntryOf: sauf s'il n'est pas encore paru",
  V.currentEntryOf([Object.assign({}, mangaUnknown, { airing_status: "NOT_YET_RELEASED" })], new Map()), null);

// ── « Ce soir » ignore ce qui ne se regarde pas ───────────────
// La bande lit TOUTES les cartes par design (ADR-42) : sans garde, elle
// proposerait de « regarder » un tome. Le test le plus important est le
// dernier, manga SEUL candidat : c'est la ou un filtre absent se voit.
const mgEntry = { id: "mgt1", kind: "manga", airing_status: "RELEASING",
  episodes_total: 37, next_episode_number: null, in_main_chain: true,
  sort_order: 0, runtime_minutes: null };
const animeEntry = { id: "ant1", kind: "season", season_number: 1,
  airing_status: "FINISHED", episodes_total: 12, in_main_chain: true,
  sort_order: 0, runtime_minutes: 24 };
const mgCard = { f: { id: "fmg", media_type: "manga", shelved: false, title_english: "Vagabond" },
  entries: [mgEntry], st: { id: "watching" }, lastTouch: 99 };
const anCard = { f: { id: "fan", media_type: "anime", shelved: false, title_english: "Frieren" },
  entries: [animeEntry], st: { id: "watching" }, lastTouch: 1 };
const PROG_T = new Map([["mgt1", 11], ["ant1", 3]]);
const nightAt = (h) => new Date(2026, 7, 20, h, 30, 0).getTime();

check("pickTonight: le manga n'est jamais propose, l'anime oui",
  V.pickTonight([mgCard, anCard], PROG_T, { budgetMin: 60 }, nightAt(21))
    .map((p) => p.card.f.id), ["fan"]);
check("pickTonight: budget illimite ne le fait pas entrer non plus",
  V.pickTonight([mgCard, anCard], PROG_T, { budgetMin: null }, nightAt(21))
    .map((p) => p.card.f.id), ["fan"]);
check("pickTonight: manga SEUL candidat => zero proposition, pas de remplissage",
  V.pickTonight([mgCard], PROG_T, { budgetMin: null }, nightAt(21)), []);
check("pickTonight: une carte sans media_type reste traitee comme un anime",
  V.pickTonight([{ ...anCard, f: { ...anCard.f, media_type: null } }], PROG_T,
    { budgetMin: 60 }, nightAt(21)).length, 1);

// ── L'agenda exclut le manga, explicitement ───────────────────
// buildWeek() porte une garde `if (e.kind === "manga") continue;` en tete
// de boucle. Elle est volontaire, pas un sous-produit d'une donnee absente :
// sans elle, la branche de repli `RELEASING && in_main_chain` (ajoutee pour
// qu'une saison anime a la date perimee ne s'evapore pas entre deux syncs)
// fabriquerait une ligne « date inconnue » pour CHAQUE manga en cours de
// publication, soit l'etat normal d'un manga suivi, pas un cas rare.
const mgFrById = new Map([["fmg", mgCard.f]]);
const wk = V.buildWeek([mgEntry].map((e) => ({ ...e, franchise_id: "fmg" })),
  mgFrById, nightAt(14));
check("buildWeek: ni aucune ligne « plus tard »", wk.later.length, 0);

// Preuve que la garde est SELECTIVE, pas un blanket "jamais d'agenda pour
// la section manga" : dans le MEME appel, un anime RELEASING avec une vraie
// date doit occuper l'agenda pendant qu'un manga RELEASING sans date reste
// invisible. Sans la garde, le manga ajouterait une ligne « plus tard »
// fantome a cote de l'anime legitime : c'est justement ce que ce test
// detecte.
const animeAiringEntry = { id: "ant2", kind: "season", season_number: 1,
  airing_status: "RELEASING", episodes_total: null, next_episode_number: 5,
  next_episode_airing_at: localAt(2026, 7, 22, 12, 0), in_main_chain: true,
  sort_order: 0, runtime_minutes: 24 };
const mixedFrById = new Map([["fmg", mgCard.f], ["fan", anCard.f]]);
const weekMixed = V.buildWeek(
  [{ ...mgEntry, franchise_id: "fmg" }, { ...animeAiringEntry, franchise_id: "fan" }],
  mixedFrById, nightAt(14));
check("buildWeek: mix manga+anime => seul l'anime occupe l'agenda",
  weekMixed.days.flatMap((d) => d.items).map((i) => i.franchiseId), ["fan"]);
check("buildWeek: mix manga+anime => aucune ligne plus tard (le manga n'y est pas)",
  weekMixed.later.length, 0);
check("buildWeek: mix manga+anime => count vaut 1, pas 2", weekMixed.count, 1);

// ── Quatre sections ──────────────────────────────────────────
const FOUR = ["anime", "tv", "movie", "manga"];
check("cardsOfSection: la section manga isole bien ses cartes",
  V.cardsOfSection([mgCard, anCard], "manga").map((c) => c.f.id), ["fmg"]);
check("cardsOfSection: le manga ne fuit pas dans anime",
  V.cardsOfSection([mgCard, anCard], "anime").map((c) => c.f.id), ["fan"]);
check("countBySection: quatre compteurs, pas trois",
  V.countBySection([mgCard, anCard], FOUR), { anime: 1, tv: 0, movie: 0, manga: 1 });
check("invariant: quatre sections partitionnent toujours la bibliotheque",
  FOUR.reduce((n, s) => n + V.cardsOfSection([mgCard, anCard], s).length, 0), 2);

// ══ 2026-11-24 : épisodes à l'heure ═══════════════════════════
// Le sync quotidien part entre 14 h et 19 h UTC alors que les épisodes suivis
// sortent vers 15 h (Paris) : quand il passe, la date stockée désigne déjà
// l'épisode de la semaine SUIVANTE. Les cas ci-dessous figent les deux
// situations (diffusion avant et après le passage du sync).
const D_AT = (d, h, m = 0) => new Date(2026, 10, d, h, m, 0).getTime();   // novembre 2026, heure locale
const iso = (ms) => new Date(ms).toISOString();
const airing = (id, next, atMs, o = {}) => Object.assign({
  id, kind: "season", season_number: 2, in_main_chain: true, sort_order: 1,
  airing_status: "RELEASING", episodes_total: 12, runtime_minutes: 24,
  next_episode_number: next, next_episode_airing_at: atMs == null ? null : iso(atMs),
}, o);

// released(e, nowMs)
const AFTER_SYNC = airing("w1", 10, D_AT(29, 15, 30));      // ép. 9 diffusé le 22, sync passé ensuite
const BEFORE_SYNC = airing("w2", 9, D_AT(22, 15, 30));      // ép. 9 diffusé le 22, sync passé avant
check("released: diffusion annoncee passee => l'episode compte comme sorti",
  V.released(BEFORE_SYNC, D_AT(22, 21)), 9);
check("released: diffusion annoncee a venir => episode precedent",
  V.released(BEFORE_SYNC, D_AT(22, 12)), 8);
check("released: sans nowMs, comportement historique inchange (next - 1)",
  V.released(BEFORE_SYNC), 8);
check("released: saison RELEASING sans prochain episode => son total, plus 0",
  V.released(airing("w3", null, null, { episodes_total: 12 })), 12);
check("released: RELEASING sans prochain episode ni total => 0 (toujours un nombre)",
  V.released(airing("w4", null, null, { episodes_total: null })), 0);

// lastAired()
check("lastAired: diffusion passee => date exacte",
  V.lastAired(BEFORE_SYNC, D_AT(22, 21)), { ep: 9, at: D_AT(22, 15, 30) });
check("lastAired: date stockee sur l'episode suivant => precedent estime une semaine plus tot",
  V.lastAired(AFTER_SYNC, D_AT(22, 21)), { ep: 9, at: D_AT(22, 15, 30) });
check("lastAired: prochaine diffusion a plus de 7 jours (pause) => rien d'estime",
  V.lastAired(airing("w5", 10, D_AT(30, 15)), D_AT(22, 21)), null);
check("lastAired: premier episode a venir => aucun precedent",
  V.lastAired(airing("w6", 1, D_AT(25, 15)), D_AT(22, 21)), null);
check("lastAired: saison terminee => null", V.lastAired({ airing_status: "FINISHED" }, D_AT(22, 21)), null);
check("lastAired: sans nowMs => null (jamais d'horloge cachee)", V.lastAired(BEFORE_SYNC), null);

// « Ça vient de sortir » dans les deux situations, puis sa péremption à 48 h.
const freshCard = (entry, st) => mkCard("frais", st, [entry], { lastTouch: 1 });
check("pickTonight: episode diffuse avant le sync (date deja sur la semaine suivante) => fresh",
  roles(V.pickTonight([freshCard(AFTER_SYNC, "up_to_date")], new Map([["w1", 8]]), EMPTY_CTX, D_AT(22, 21))),
  ["fresh"]);
check("pickTonight: episode diffuse apres le sync (date passee) => fresh, sans attendre le lendemain",
  roles(V.pickTonight([freshCard(BEFORE_SYNC, "watching")], new Map([["w2", 8]]), EMPTY_CTX, D_AT(22, 21))),
  ["fresh"]);
check("pickTonight: plus de 48 h apres la diffusion => plus fresh (repli sur reprendre)",
  roles(V.pickTonight([freshCard(AFTER_SYNC, "watching")], new Map([["w1", 8]]), EMPTY_CTX, D_AT(24, 21))),
  ["resume"]);
check("pickTonight: episode frais deja vu => pas de fresh",
  V.pickTonight([freshCard(AFTER_SYNC, "up_to_date")], new Map([["w1", 9]]), EMPTY_CTX, D_AT(22, 21)), []);
{
  // La saison 2 passe a la tele, on n'a pas fini la premiere : l'episode du jour
  // n'est pas pour ce soir. Celui de la saison 1, si.
  const s1 = mkEntry("f1", { total: 12, sort: 1 }), s2 = Object.assign({}, BEFORE_SYNC, { id: "f2", season_number: 2, sort_order: 2 });
  const picks = (w1, w2) => V.pickTonight([mkCard("serie", "watching", [s1, s2], { lastTouch: 1 })], new Map([["f1", w1], ["f2", w2]]), EMPTY_CTX, D_AT(22, 21)).map((p) => [p.role, p.entry.id]);
  check("pickTonight: pas d'episode « tout frais » d'une saison qu'on n'a pas atteinte", [picks(4, 0), picks(12, 8)], [[["resume", "f1"]], [["fresh", "f2"]]]);
  const last = BEFORE_SYNC.next_episode_number;
  check("airedInfo: l'episode qu'on va voir, un autre quand on est en retard, rien s'il est vu ou si rien n'est date",
    [V.airedInfo(BEFORE_SYNC, last - 1, D_AT(22, 21)), V.airedInfo(BEFORE_SYNC, 3, D_AT(22, 21)), V.airedInfo(BEFORE_SYNC, last, D_AT(22, 21)), V.airedInfo(s1, 3, D_AT(22, 21))],
    [{ next: true, text: "sorti aujourd'hui" }, { next: false, text: `épisode ${last} sorti aujourd'hui` }, { next: false, text: null }, { next: false, text: null }]);
}
check("freshEpisode: bonus hors chaine jamais frais",
  V.freshEpisode(Object.assign({}, BEFORE_SYNC, { in_main_chain: false }), 0, D_AT(22, 21)), null);

// La soirée court jusqu'à 2 h : une diffusion de 23 h est encore « aujourd'hui » à 1 h 30.
const LATE_AIR = airing("w7", 5, D_AT(22, 23));
check("airedLabel: diffuse a 23 h, il est 1 h 30 le lendemain => encore aujourd'hui",
  V.airedLabel(LATE_AIR, D_AT(23, 1, 30)), "aujourd'hui");
check("airedLabel: le soir suivant => hier", V.airedLabel(LATE_AIR, D_AT(23, 21)), "hier");
check("airedLabel: diffusion estimee de l'apres-midi, le soir meme => aujourd'hui",
  V.airedLabel(AFTER_SYNC, D_AT(22, 21)), "aujourd'hui");

// TMDB : une date nue, ancrée à minuit UTC (1 h à Paris l'hiver).
{
  const show = { id: "tv", source: "tmdb_season", in_main_chain: true, kind: "season", airing_status: "RELEASING", episodes_total: 10, next_episode_number: 6, next_episode_airing_at: "2026-12-29T00:00:00Z" };
  check("airedLabel: serie TMDB datee du 29 => aujourd'hui le 29, hier le 30, avant-hier le 31",
    [[29, 21], [30, 21], [31, 21]].map(([d, h]) => V.airedLabel(show, new Date(2026, 11, d, h).getTime())), ["aujourd'hui", "hier", "avant-hier"]);
}

// status() / currentEntryOf() suivent l'heure quand on la leur donne.
check("status: episode sorti a l'heure et non vu => en cours (sans nowMs : a jour)",
  [V.status([BEFORE_SYNC], new Map([["w2", 8]]), D_AT(22, 21)).id,
   V.status([BEFORE_SYNC], new Map([["w2", 8]])).id],
  ["watching", "up_to_date"]);
check("currentEntryOf: la saison redevient courante des la diffusion",
  (V.currentEntryOf([BEFORE_SYNC], new Map([["w2", 8]]), D_AT(22, 21)) || {}).id, "w2");

// watchWord() : le meme mot partout pour un meme episode.
{
  const s1 = mkEntry("m1", { total: 12, sort: 1 }), s2 = Object.assign({}, BEFORE_SYNC, { id: "m2", sort_order: 2 }), film = mkEntry("m3", { kind: "movie", total: 1, sort: 3 });
  const word = (e, seen) => {
    const prog = new Map(Object.entries(seen));
    return V.watchWord({ st: V.status([s1, s2, film], prog, D_AT(22, 21)) }, e, prog.get(e.id) || 0, D_AT(22, 21));
  };
  check("watchWord: une oeuvre neuve se commence ; entamee, elle se reprend, a la saison suivante aussi",
    [word(s1, {}), word(s1, { m1: 3 }), word(s2, { m1: 12 })], ["Commencer", "Reprendre", "Reprendre"]);
  check("watchWord: l'episode tout juste sorti et le film se regardent ; en retard sur la saison, on la reprend",
    [word(s2, { m1: 12, m2: 8 }), word(film, { m1: 12, m2: 9 }), word(film, {}), word(s2, { m1: 12, m2: 3 })], ["Regarder", "Regarder", "Regarder", "Reprendre"]);
}

// entryFinished() : terminer n'est pas rattraper.
check("entryFinished: saison terminee entierement vue => oui",
  V.entryFinished({ kind: "season", airing_status: "FINISHED", episodes_total: 12 }, 12, D_AT(22, 21)), true);
check("entryFinished: saison en diffusion rattrapee (8/8 sortis, 12 prevus) => non",
  V.entryFinished(AFTER_SYNC, 9, D_AT(22, 21)), false);
check("entryFinished: film vu => oui",
  V.entryFinished({ kind: "movie", airing_status: "FINISHED", episodes_total: 1 }, 1, D_AT(22, 21)), true);
check("entryFinished: total inconnu => non (on ne demande pas de note a l'aveugle)",
  V.entryFinished({ kind: "season", airing_status: "FINISHED", episodes_total: null }, 30, D_AT(22, 21)), false);

check("QUICK_RATINGS: cinq choix croissants sur l'echelle 0-100",
  [V.QUICK_RATINGS.length, V.QUICK_RATINGS.every((r, i, a) => r.value >= 0 && r.value <= 100
    && (i === 0 || r.value > a[i - 1].value))], [5, true]);
check("quickOf: chaque choix rapide allume son propre mot", V.QUICK_RATINGS.every((r) => V.quickOf(r.value) === r), true);
check("quickOf: une note exacte allume le mot de sa tranche",
  [49, 50, 67, 68, 79, 80, 89, 90, 100].map((n) => V.quickOf(n).label),
  ["Bof", "Correct", "Correct", "Bien", "Bien", "Très bien", "Très bien", "Excellent", "Excellent"]);
check("quickOf: de 0 a 10, la note a ete saisie sur 10", [0, 4, 7, 8, 9.5, 10].map((n) => V.quickOf(n).label), ["Bof", "Bof", "Bien", "Très bien", "Excellent", "Excellent"]);
check("quickOf: pas de note, pas de mot", [V.quickOf(null), V.quickOf(undefined)], [null, null]);
check("ratingText: l'echelle ne se dit que si elle n'est pas de 100", [V.ratingText(97), V.ratingText(11), V.ratingText(10), V.ratingText(7), V.ratingScale(7), V.ratingScale(70)],
  ["97", "11", "10 sur 10", "7 sur 10", 10, 100]);

// ══ Précision des dates ═══════════════════════════════════════
// AniList annonce « 2027 » ou « avril 2027 » ; la base stocke 2027-01-01 ou
// 2027-04-01. Afficher « 1 janv. 2027 » inventerait une précision.
check("datePrecisionOf: la colonne explicite prime (jour, meme un 1er)",
  V.datePrecisionOf({ source: "anilist", start_date: "2027-01-01", start_date_precision: "day" }), "day");
check("datePrecisionOf: TMDB date toujours au jour",
  V.datePrecisionOf({ source: "tmdb_season", start_date: "2027-01-01" }), "day");
check("datePrecisionOf: AniList au 1er janvier sans precision connue => annee",
  V.datePrecisionOf({ source: "anilist", start_date: "2027-01-01" }), "year");
check("datePrecisionOf: AniList a un autre 1er => mois",
  V.datePrecisionOf({ source: "anilist", start_date: "2027-04-01", start_date_precision: null }), "month");
check("datePrecisionOf: un autre jour => jour", V.datePrecisionOf({ start_date: "2027-04-09" }), "day");
check("datePrecisionOf: pas de date => null", V.datePrecisionOf({ start_date: null }), null);

const NOV = D_AT(24, 10);
check("dateWords: annee seule", V.dateWords("2027-01-01", "year", NOV), "en 2027");
check("dateWords: mois seul, toujours avec l'annee", V.dateWords("2027-04-01", "month", NOV), "en avril 2027");
check("dateWords: jour de l'annee en cours", V.dateWords("2026-12-09", "day", NOV), "le 9 décembre");
check("dateWords: jour d'une autre annee", V.dateWords("2027-01-09", "day", NOV), "le 9 janvier 2027");
check("dateWords: date illisible => null", V.dateWords("bientot", "day", NOV), null);

const PREM = (id, start, o = {}) => Object.assign({ id, franchise_id: "f-slime", kind: "season",
  in_main_chain: true, title_english: id, airing_status: "NOT_YET_RELEASED", start_date: start, source: "anilist" }, o);
const WP = V.buildWeek([
  PREM("annee", "2027-01-01"),                 // 7 suites de ce genre en base au 2026-11-24
  PREM("mois", "2027-01-01", { start_date_precision: "month" }),
  PREM("jour-1er", "2026-12-01", { start_date_precision: "day" }),
  PREM("mois-en-cours", "2026-11-01"),
], FRANCHISES, NOV);
check("buildWeek: une annee seule n'entre pas dans l'agenda",
  WP.later.concat(...WP.days.map((d) => d.items)).some((i) => i.entryId === "annee"), false);
check("buildWeek: un mois seul va en « plus tard », jamais dans une colonne de jour",
  [WP.later.filter((i) => i.entryId === "mois").map((i) => i.precision),
   WP.days.some((d) => d.items.some((i) => i.entryId === "mois"))], [["month"], false]);
check("buildWeek: un 1er du mois explicitement au jour reste une vraie date",
  WP.later.filter((i) => i.entryId === "jour-1er").map((i) => i.precision), ["day"]);
check("buildWeek: le mois en cours reste a venir tant qu'il n'est pas ecoule",
  WP.later.filter((i) => i.entryId === "mois-en-cours").map((i) => [i.precision, i.daysAhead]), [["month", 0]]);
check("buildWeek: une diffusion TMDB n'a pas d'heure (date seule)",
  V.buildWeek([{ id: "tv", franchise_id: "f-slime", kind: "season", in_main_chain: true, source: "tmdb_season",
    airing_status: "RELEASING", next_episode_number: 3, next_episode_airing_at: "2026-11-25T00:00:00Z" }],
    FRANCHISES, NOV).days.flatMap((d) => d.items).map((i) => i.dateOnly), [true]);

// ══ Vocabulaire japonais : contrôles et révision sans dette ═══
check("jpCheckWord: emprunt tout en katakana rejete", V.jpCheckWord({ word: "ランナー", reading: "らんー" }), null);
check("jpCheckWord: mot tout en kana => la lecture EST le mot en hiragana (celle du modele ignoree)",
  (V.jpCheckWord({ word: "ひとりごと", reading: "ひとりこと" }) || {}).reading, "ひとりごと");
check("jpCheckWord: kanji + kana avec une lecture en romaji => rejete",
  V.jpCheckWord({ word: "やり直し", reading: "x" }), null);
check("jpCheckWord: mot hiragana + katakana => lecture derivee du mot",
  (V.jpCheckWord({ word: "おしキャラ", reading: "おしきゃら?" }) || {}).reading, "おしきゃら");
check("jpCheckWord: lecture en katakana convertie en hiragana",
  (V.jpCheckWord({ word: "転生", reading: "テンセイ" }) || {}).reading, "てんせい");
check("jpCheckWord: kanji sans lecture => rejete", V.jpCheckWord({ word: "転生", reading: "" }), null);
check("jpCheckWord: lecture en romaji => rejete", V.jpCheckWord({ word: "転生", reading: "tensei" }), null);
check("jpCheckWord: caracteres latins dans le mot => rejete", V.jpCheckWord({ word: "Re:ゼロ", reading: "ぜろ" }), null);
check("jpCheckWord: mot valide conserve ses autres champs",
  V.jpCheckWord({ word: "異世界", reading: "いせかい", meaning_fr: "autre monde", franchise_id: "a" }),
  { word: "異世界", reading: "いせかい", meaning_fr: "autre monde", franchise_id: "a" });

const DAY = 86400000;
const NOW_JP = D_AT(24, 21);
const seenAt = (status, n, daysAgo) => ({ status, seen_count: n, updated_at: iso(NOW_JP - daysAgo * DAY) });
check("jpIntervalMs: jamais vu 0, pas encore 12 h, serie 1 => 2 j, serie 3 => 8 j, plafond 64 j",
  [V.jpIntervalMs(null), V.jpIntervalMs(seenAt("new", 0, 0)) / 3600000, V.jpIntervalMs(seenAt("known", 1, 0)) / DAY,
   V.jpIntervalMs(seenAt("known", 3, 0)) / DAY, V.jpIntervalMs(seenAt("known", 12, 0)) / DAY],
  [0, 12, 2, 8, 64]);
check("jpIsDue: jamais vu => du ; su hier (serie 1) => pas du ; su il y a 3 j => du",
  [V.jpIsDue(null, NOW_JP), V.jpIsDue(seenAt("known", 1, 1), NOW_JP), V.jpIsDue(seenAt("known", 1, 3), NOW_JP)],
  [true, false, true]);

{
  // Des soirees, pas des tranches de 24 h (une soiree va jusqu'a 2 h du matin).
  const due = (from, to) => V.jpIsDue({ status: "known", seen_count: 1, updated_at: new Date(...from).toISOString() }, new Date(...to).getTime());
  check("jpIsDue: su a 22 h 40, il revient deux soirees plus tard des 20 h 30, pas la veille",
    [due([2026, 11, 21, 22, 40], [2026, 11, 22, 23, 30]), due([2026, 11, 21, 22, 40], [2026, 11, 23, 20, 30]), due([2027, 2, 27, 22], [2027, 2, 29, 21])], [false, true, true]);
}

const W_ = (word, franchise_id, sort_order, reading = "よみ") => ({ word, reading, meaning_fr: "sens", franchise_id, sort_order });
const JP_WORDS = [
  W_("異世界", "A", 0), W_("転生", "A", 1), W_("本気", "A", 2), W_("無職", "A", 3),
  W_("ランナー", "A", 4),                    // katakana : jamais montre
  W_("勇者", "B", 0), W_("魔王", "B", 1), W_("剣", "C", 0),
];
const JP_SEEN = new Map([
  ["本気", seenAt("new", 0, 1)],            // « pas encore » hier : revient en tete
  ["転生", seenAt("known", 2, 1)],          // su hier, serie 2 : pas du
  ["勇者", seenAt("known", 1, 10)],         // autre titre, tres mur
  ["魔王", seenAt("known", 1, 3)],          // autre titre, mur
]);
check("pickJpWords: titre mis en avant d'abord (pas encore, puis jamais vus), au plus 3",
  V.pickJpWords(JP_WORDS, JP_SEEN, "A", NOW_JP).map((w) => w.word), ["本気", "異世界", "無職"]);
// Titre sans mot : la bande puise dans toute la bibliotheque, parmi les mots
// deja vus et revenus a echeance. Rapport temps ecoule / intervalle : 勇者 5
// (10 j / 2 j), 本気 2 (24 h / 12 h apres un « pas encore »), 魔王 1,5 ; 転生
// (su hier, serie 2 => 4 j) n'est pas du.
check("pickJpWords: complete avec les mots murs de toute la bibliotheque, le plus mur d'abord",
  V.pickJpWords(JP_WORDS, JP_SEEN, "Z", NOW_JP).map((w) => w.word), ["勇者", "本気", "魔王"]);
check("pickJpWords: un mot jamais vu d'un autre titre n'est pas tire",
  V.pickJpWords(JP_WORDS, JP_SEEN, "Z", NOW_JP).some((w) => w.word === "剣"), false);
check("pickJpWords: jamais de katakana, meme sur le titre mis en avant",
  V.pickJpWords(JP_WORDS, new Map(), "A", NOW_JP, 10).some((w) => w.word === "ランナー"), false);
// SANS DETTE : 60 mots a echeance ne produisent ni file ni compteur, trois cartes.
const MANY = Array.from({ length: 60 }, (_, i) => W_("語" + String.fromCharCode(0x4E00 + i), "X" + i, 0));
const MANY_SEEN = new Map(MANY.map((w) => [w.word, seenAt("known", 1, 30)]));
check("pickJpWords: 60 mots a echeance => toujours 3 cartes, rien ne s'accumule",
  V.pickJpWords(MANY, MANY_SEEN, null, NOW_JP).length, 3);
check("pickJpWords: un meme mot dans deux titres n'apparait qu'une fois",
  V.pickJpWords([W_("異世界", "A", 0), W_("異世界", "B", 0)], new Map(), "A", NOW_JP).length, 1);

check("jpReview: premiere reponse « je l'avais » => serie 1",
  (({ status, seen_count }) => [status, seen_count])(V.jpReview(null, "known", NOW_JP)), ["known", 1]);
check("jpReview: « je l'avais » apres une serie de 2 => 3",
  V.jpReview(seenAt("known", 2, 5), "known", NOW_JP).seen_count, 3);
check("jpReview: « pas encore » remet la serie a zero",
  (({ status, seen_count }) => [status, seen_count])(V.jpReview(seenAt("known", 4, 5), "again", NOW_JP)), ["new", 0]);
check("jpReview: horodatage = l'instant de la reponse", V.jpReview(null, "known", NOW_JP).updated_at, iso(NOW_JP));
check("jpNextLabel: annonce le retour sans parler de retard",
  [V.jpNextLabel(seenAt("new", 0, 0)), V.jpNextLabel(seenAt("known", 2, 0))],
  ["Il revient à la prochaine soirée", "Il revient dans 4 jours"]);

// ── pickPage() : aucun titre deux fois ────────────────────────
// Le verre, les autres propositions et « Continuer » se partagent les memes
// titres. Le panel n'a plus a faire la soustraction lui-meme.
{
  const st = (id, stId, o, opts) => mkCard(id, stId, [mkEntry(id + "1", o)], opts);
  const manga = { ...mkCard("tomes", "watching", [{ id: "tomes1", kind: "manga", in_main_chain: true, airing_status: "FINISHED", episodes_total: 20, sort_order: 0 }], { lastTouch: 9 }) };
  manga.f.media_type = "manga";
  const page = (cards, budgetMin, prog) => {
    const p = V.pickPage(cards, new Map(prog || []), { budgetMin }, at(21));
    return [p.tonight.map((x) => x.card.f.id), p.wider, p.hero && p.hero.card.f.id, p.rail.map((c) => c.f.id)];
  };
  const a = st("a", "watching", {}, { lastTouch: 3 }), b = st("b", "watching", {}, { lastTouch: 2 }), long = st("long", "watching", { runtime: 50 }, { lastTouch: 1 });
  check("pickPage: ce que le verre propose quitte « Continuer »", page([a, b, long, manga], 60), [["a"], false, null, ["tomes", "b", "long"]]);
  check("pickPage: seul un manga est en cours => il prend le verre, une seule fois", page([manga], 60), [[], false, "tomes", []]);
  check("pickPage: rien dans le temps choisi => aucun titre dans le verre, tout reste dessous", page([long, manga], 30), [[], true, null, ["tomes", "long"]]);
  check("pickPage: bibliotheque vide", page([], 60), [[], false, null, []]);
  // Un titre annonce, ajoute apres : il n'y a rien a en voir ce soir.
  const annonce = st("annonce", "to_watch", { status: "NOT_YET_RELEASED" }, { added_at: "2026-12-20" });
  const tomes = { ...manga, f: { ...manga.f, id: "a-lire", added_at: "2026-11-02T10:00:00Z" }, st: { id: "to_watch" } };
  check("pickPage: un manga a commencer passe devant un titre pas encore sorti", page([annonce, tomes], 60), [[], false, "a-lire", []]);
  check("pickPage: rien de sorti => le titre annonce garde la place", page([annonce], 60), [[], false, "annonce", []]);
  const twice = [[a, b, long, manga], [manga, long], [manga]].some((cards) => [30, 60, null].some((m) => {
    const p = V.pickPage(cards, new Map(), { budgetMin: m }, at(21));
    const all = [...p.tonight.map((x) => x.card.f.id), ...(p.hero ? [p.hero.card.f.id] : []), ...p.rail.map((c) => c.f.id)];
    return new Set(all).size !== all.length || cards.some((c) => !all.includes(c.f.id));
  }));
  check("pickPage: chaque titre en cours est sur la page, et une seule fois", twice, false);
}

// ── Heure tardive ─────────────────────────────────────────────
// La soiree va jusqu'a 2 h : minuit et demi est plus tard que 23 h. Avant le
// 2026-12-22, seule l'heure 23 comptait et le film long revenait en tete apres
// minuit.
check("isLate: 22 h => non", V.isLate(at(22)), false);
check("isLate: 23 h => oui", V.isLate(at(23)), true);
check("isLate: minuit et demi => oui", V.isLate(at(0, 30)), true);
check("isLate: 2 h => non (la soiree est finie)", V.isLate(at(2)), false);
{
  const film = (id, min) => mkCard(id, "to_watch", [{ id: "e" + id, kind: "movie", in_main_chain: true,
    airing_status: "FINISHED", episodes_total: 1, runtime_minutes: min, sort_order: 1 }]);
  const two = [film("long", 200), film("court", 80)];
  check("pickTonight: a minuit et demi, le plus court l'emporte aussi",
    V.pickTonight(two, new Map(), { budgetMin: null }, at(0, 30)).map((p) => p.card.f.id), ["court"]);
  check("tonightHeadline: apres minuit, toujours « il est tard »",
    /^Il est tard/.test(V.tonightHeadline([{}], at(0, 30))), true);
}

// ── Ce que l'ecran ecrit : en toutes lettres, sans point median ──
check("entryName: une saison, un film, un bonus sans nom connu",
  [V.entryName({ kind: "season", season_number: 3 }), V.entryName({ kind: "movie" }), V.entryName({ kind: "special" }),
   V.entryName({ kind: "other" }), V.entryName({}), V.entryName(null)],
  ["Saison 3", "Film", "Épisode spécial", "Bonus", "Bonus", "Bonus"]);
{
  const own = (kind, n, title) => V.ownName({ kind, season_number: n, title_english: title }, "La Brume");
  check("ownName: rien quand le nom repete la licence ou le numero de saison",
    [own("season", 1, "La Brume"), own("season", 2, "La Brume Season 2"), own("season", 2, "La Brume 2nd Season"),
     own("season", 3, "La Brume III"), own("season", 2, null)], [null, null, null, null, null]);
  check("ownName: chiffre romain au milieu d'un titre long, apostrophe differente",
    V.ownName({ kind: "season", season_number: 2, title_english: "L'Ecole \u2161: L'Hiver" }, "L\u2019Ecole: L\u2019Hiver"), null);
  check("ownName: garde ce qui apprend quelque chose, sans repeter la licence",
    [own("season", 3, "La Brume Season 2 Part 2"), own("movie", null, "La Brume: Le Phare"), own("ova", null, "Hors du port")],
    ["Season 2 Part 2", "Le Phare", "Hors du port"]);
}
// ── Le vrai numero des saisons ────────────────────────────────
// La source coupe une saison en deux et compte ses morceaux : la seconde moitie
// de la saison 3 s'appelait « Saison 4 », et toutes les suivantes glissaient.
{
  const chain = (titles, o) => V.numberSeasons(titles.map((t, i) => Object.assign({ id: "n" + i, kind: "season", in_main_chain: true, sort_order: i, season_number: i + 1, title_english: t }, o)));
  const names = (titles, o) => chain(titles, o).map(V.entryName);
  check("numberSeasons: une seconde partie garde le numero de sa saison, la suite ne glisse pas",
    names(["La Brume", "La Brume Season 2", "La Brume Season 2 Part 2", "La Brume 3rd Season", "La Brume Season 3 Cour 2", "La Brume Final Season"]),
    ["Saison 1", "Saison 2", "Saison 2, partie 2", "Saison 3", "Saison 3, partie 2", "Saison 4"]);
  check("numberSeasons: seconde partie de la premiere saison, chiffres romains",
    [names(["Les Marins", "Les Marins Part 2"]), names(["L'École", "L'École \u2161", "L'École II (Cour 2)"])],
    [["Saison 1", "Saison 1, partie 2"], ["Saison 1", "Saison 2", "Saison 2, partie 2"]]);
  check("numberSeasons: un « 2 » qui ferait reculer ne numerote rien",
    names(["Le Phare", "Le Phare: Nuit", "Le Phare:re", "Le Phare:re 2"]), ["Saison 1", "Saison 2", "Saison 3", "Saison 4"]);
  check("numberSeasons: premiere et seconde moitie dites en japonais",
    V.numberSeasons(["Kiri", "Kiri: Umi - Zenpen", "Kiri: Umi - Kouhen"].map((t, i) => ({ kind: "season", in_main_chain: true, sort_order: i, season_number: i + 1, title_romaji: t }))).map(V.entryName),
    ["Saison 1", "Saison 2", "Saison 2, partie 2"]);
  check("numberSeasons: TMDB numerote deja les siennes",
    V.numberSeasons([1, 2, 5].map((n) => ({ kind: "season", in_main_chain: true, sort_order: n, season_number: n, source: "tmdb_season", title_english: `Season ${n}` }))).map(V.entryName),
    ["Saison 1", "Saison 2", "Saison 5"]);
  const mixed = V.numberSeasons([
    { kind: "season", in_main_chain: true, sort_order: 0, season_number: 1, title_english: "La Brume" },
    { kind: "movie", in_main_chain: true, sort_order: 1, title_english: "La Brume 2" },
    { kind: "other", in_main_chain: true, sort_order: 2, title_romaji: "Kiri 2nd Season" },
    { kind: "other", in_main_chain: false, sort_order: 3, title_romaji: "Kiri 3rd Season" },
  ]);
  check("numberSeasons: une suite annoncee sans format compte, ni un film ni un bonus",
    mixed.map((e) => [V.entryName(e), V.isSeason(e)]), [["Saison 1", true], ["Film", false], ["Saison 2", true], ["Bonus", false]]);
  const cut = chain(["La Brume", "La Brume Season 2", "La Brume Season 2 Part 2"], { airing_status: "FINISHED", episodes_total: 12 });
  check("numberSeasons: repasser dessus ne change rien", V.numberSeasons(cut).map((e) => [e._season, e._part]), [[1, null], [2, null], [2, 2]]);
  check("stepOf et sizeText suivent le vrai numero",
    [V.stepOf(cut[2], 3, at(21)).text, V.sizeText(cut, at(21))], ["Saison 2, partie 2, épisode 4 sur 12", "2 saisons, 36 épisodes"]);
  const own = (e) => V.ownName(e, { title_english: "La Brume", title_romaji: "Kiri" });
  check("ownName: tait le numero et la partie deja ecrits, garde le sous-titre",
    [own(cut[2]), own(chain(["La Brume", "La Brume Season 2: Le Large Part 1", "La Brume Season 2: Le Large Part 2"])[2]), own({ kind: "season", season_number: 2, title_romaji: "Kiri 2nd Season" })],
    [null, "Le Large", null]);
}
check("ownName: « Movie » ou un numero n'est pas un nom",
  [["movie", "La Brume Movie"], ["ova", "La Brume OVAs"], ["movie", "La Brume the Movie: Le Phare"], ["ova", "La Brume 2: Le Quai"], ["movie", "La Brume 0"]]
    .map(([kind, t]) => V.ownName({ kind, title_english: t }, "La Brume")), [null, null, "Le Phare", "Le Quai", "La Brume 0"]);
check("durationText: minutes, heures rondes, heures et minutes",
  [24, 60, 118, 125].map(V.durationText), ["24 min", "1 h", "1 h 58", "2 h 05"]);
check("durationText: duree inconnue => null", [V.durationText(null), V.durationText(0), V.durationText("x")], [null, null, null]);
check("timeText: heure ronde, heure et minutes", [V.timeText(at(15)), V.timeText(at(21, 5))], ["15 h", "21 h 05"]);

const S1 = { kind: "season", season_number: 1, in_main_chain: true, airing_status: "FINISHED", episodes_total: 12 };
const S2 = { kind: "season", season_number: 2, in_main_chain: true, airing_status: "FINISHED", episodes_total: 24 };
const EN_COURS = { kind: "season", season_number: 2, in_main_chain: true, airing_status: "RELEASING", episodes_total: 12, next_episode_number: 9 };
const UN_FILM = { kind: "movie", in_main_chain: true, airing_status: "FINISHED", episodes_total: 1 };
const TOMES = { kind: "manga", in_main_chain: true, airing_status: "FINISHED", episodes_total: 29 };
const TOMES_SANS_FIN = { kind: "manga", in_main_chain: true, airing_status: "RELEASING", episodes_total: null };
const words = (e, w) => V.stepOf(e, w, at(21)).text;
check("stepOf: la saison 1 ne se dit pas, les suivantes si",
  [words(S1, 3), words(S2, 15)], ["Épisode 4 sur 12", "Saison 2, épisode 16 sur 24"]);
check("stepOf: saison finie, saison rattrapee en cours de diffusion",
  [words(S2, 24), words(EN_COURS, 8)], ["Saison 2 terminée", "Saison 2 à jour"]);
check("stepOf: film a voir, film vu", [words(UN_FILM, 0), words(UN_FILM, 1)], ["Film", "Film vu"]);
check("stepOf: manga compte en tomes, meme quand le total est inconnu",
  [words(TOMES, 4), words(TOMES_SANS_FIN, 4), words(TOMES, 29)], ["Tome 5 sur 29", "Tome 5", "Tous les tomes lus"]);
check("stepOf: un bonus d'un seul episode n'est pas numerote",
  [words({ kind: "ova", airing_status: "FINISHED", episodes_total: 1 }, 0), words({ kind: "ova", airing_status: "FINISHED", episodes_total: 3 }, 1)],
  ["OVA", "OVA, épisode 2 sur 3"]);
check("stepOf: un manga sans total connu n'est jamais fini", V.stepOf(TOMES_SANS_FIN, 40, at(21)).done, false);
check("stepOf: rien a declarer sur une saison annoncee", V.stepOf({ kind: "season", season_number: 2, airing_status: "NOT_YET_RELEASED" }, 0, at(21)).done, false);
check("stepOf: entree absente => null", V.stepOf(null, 0, at(21)), null);

{
  const card = (entries, prog, shelved) => {
    const list = entries.map((e, i) => Object.assign({ id: "x" + i, sort_order: i }, e));
    const map = new Map(list.map((e, i) => [e.id, prog[i] || 0]));
    const st = V.status(list, map, at(21));
    return V.stateText({ f: {}, entries: list, st: shelved ? Object.assign({}, st, { id: "shelved" }) : st }, map, at(21));
  };
  check("stateText: a voir, avec ce que ca represente",
    [card([S1, S2], []), card([Object.assign({}, UN_FILM, { runtime_minutes: 95 })], []), card([TOMES], [])],
    ["À voir, 36 épisodes", "À voir, 1 h 35", "À lire, 29 tomes"]);
  check("stateText: en cours => l'etape, un film se dit autrement",
    [card([S1, S2], [12, 15]), card([S1, UN_FILM], [12, 0])], ["Saison 2, épisode 16 sur 24", "Film à voir"]);
  check("stateText: vu, lu, a jour, mis de cote",
    [card([S1], [12]), card([TOMES], [29]), card([EN_COURS], [8]), card([S1], [3], true)], ["Vu", "Lu", "À jour", "Mis de côté"]);
  check("stateText: un manga sans total dit le tome a lire", card([TOMES_SANS_FIN], [5]), "Tome 6");
  const deux = [Object.assign({ id: "s1" }, S1), Object.assign({ id: "s2" }, S2)];
  check("stateText court: la saison et l'episode, sans le total",
    [V.stateText({ st: { id: "watching" }, entries: deux }, new Map([["s1", 12], ["s2", 5]]), at(21), true), V.stepOf(S1, 3, at(21)).short, V.stepOf(S1, 12, at(21)).short],
    ["Saison 2, épisode 6", "Épisode 4", "Saison 1 terminée"]);
  check("stateText: rien n'est encore sorti",
    card([{ kind: "season", season_number: 1, in_main_chain: true, airing_status: "NOT_YET_RELEASED" }], []), "Pas encore sorti");
  check("stateText: aucun libelle ne porte de point median ni de tiret long",
    [card([S1, S2], [12, 15]), card([EN_COURS], [8]), card([TOMES_SANS_FIN], [3])].some((t) => /[\u00B7\u2014]/.test(t)), false);
}

{
  const card = (id, entries, was) => ({ st: { id, was, released: entries.reduce((n, e) => n + V.released(e), 0) }, entries });
  const s1 = Object.assign({ id: "k1", sort_order: 0 }, S1);
  const line = (c, opts) => V.cardLine(c, new Map([["k1", 3]]), at(21), opts);
  check("cardLine: l'etat, et la note quand il y en a une",
    [line(card("seen", [s1]), {}), line(card("seen", [s1]), { rating: 97 }), line(card("watching", [s1]), { rating: 97 }), line(card("to_watch", [s1]))],
    ["Vu", "Vu, noté 97", "Épisode 4", "À voir, 12 épisodes"]);
  check("cardLine: une note saisie sur 10 le dit", line(card("seen", [s1]), { under: "seen", rating: 7 }), "Noté 7 sur 10");
  check("cardLine: ne repete pas l'intertitre ou le filtre",
    [line(card("seen", [s1]), { under: "seen", rating: 97 }), line(card("seen", [s1]), { under: "seen" }), line(card("to_watch", [s1]), { under: "to_watch" })],
    ["Noté 97", "", "12 épisodes"]);
  check("cardLine: mis de cote, dit ou l'on en etait",
    [line(card("shelved", [s1], "watching"), { under: "shelved" }), line(card("shelved", [s1], "watching"), {}), line(card("shelved", [s1]), { under: "shelved" })],
    ["Épisode 4", "Mis de côté", "Mis de côté"]);
  const notes = new Map([["r1", 80], ["r2", 97], ["r4", 60]]);
  const r = (id, sort, chain) => ({ id, sort_order: sort, in_main_chain: chain !== false });
  check("ratingOf: la derniere note le long de la chaine, un bonus seulement a defaut",
    [V.ratingOf([r("r1", 0), r("r2", 1), r("r3", 2), r("r4", 9, false)], notes), V.ratingOf([r("r3", 0), r("r4", 9, false)], notes), V.ratingOf([r("r3", 0)], notes)], [97, 60, null]);
}

{
  const size = (...entries) => V.sizeText(entries, at(21));
  check("sizeText: saisons et episodes, une seule saison, film seul, manga",
    [size(S1, S2), size(S1), size(Object.assign({}, UN_FILM, { runtime_minutes: 155 })), size(TOMES)],
    ["2 saisons, 36 épisodes", "12 épisodes", "2 h 35", "29 tomes"]);
  check("sizeText: ni les bonus ni ce qui n'est pas sorti ne comptent",
    size(S1, UN_FILM, Object.assign({}, S2, { in_main_chain: false }), { kind: "season", season_number: 3, in_main_chain: true, airing_status: "NOT_YET_RELEASED", episodes_total: 12 }),
    "12 épisodes, 1 film");
  check("sizeText: rien de connu => null", size(TOMES_SANS_FIN), null);
}

const DEC = new Date(2026, 11, 22, 17, 35).getTime();
check("dateWords: annee, mois, jour, premier du mois",
  [V.dateWords("2027-01-01", "year", DEC), V.dateWords("2027-10-01", "month", DEC), V.dateWords("2027-04-09", "day", DEC),
   V.dateWords("2026-12-01", "day", DEC), V.dateWords(null, "day", DEC)],
  ["en 2027", "en octobre 2027", "le 9 avril 2027", "le 1er décembre", null]);

{
  const FR_ = new Map([["a", { id: "a", title_english: "Les Marins" }], ["b", { id: "b", title_english: "La Brume" }], ["c", { id: "c", title_english: "Rangé", shelved: true }]]);
  const E_ = [
    { id: "e1", franchise_id: "a", kind: "season", season_number: 2, in_main_chain: true, title_english: "Les Marins, saison 2",
      airing_status: "RELEASING", next_episode_number: 13, next_episode_airing_at: new Date(2026, 11, 26, 15, 0).toISOString() },
    { id: "e2", franchise_id: "b", kind: "movie", in_main_chain: true, title_english: "La Brume, le film",
      airing_status: "NOT_YET_RELEASED", start_date: "2027-03-26" },
    { id: "e3", franchise_id: "b", kind: "season", season_number: 3, in_main_chain: true,
      airing_status: "NOT_YET_RELEASED", start_date: "2027-04-01" },
    { id: "e4", franchise_id: "c", kind: "season", season_number: 1, in_main_chain: true,
      airing_status: "RELEASING", next_episode_number: 2, next_episode_airing_at: new Date(2026, 11, 23, 15, 0).toISOString() },
    { id: "e5", franchise_id: "a", kind: "season", season_number: 1, in_main_chain: true, source: "tmdb_season",
      airing_status: "RELEASING", next_episode_number: 4, next_episode_airing_at: new Date(2026, 11, 23, 1, 0).toISOString() },
    { id: "e6", franchise_id: "b", kind: "season", season_number: 9, in_main_chain: true, airing_status: "NOT_YET_RELEASED", start_date: "2027-09-15" },
  ];
  const rows = V.agendaRows(E_, FR_, DEC);
  check("agendaRows: une ligne par rendez-vous, dans l'ordre, sans titre range ni jour vide",
    rows.map((r) => [r.title, r.what, r.day, r.time]), [
      ["Les Marins", "Épisode 4", "demain", null],
      ["Les Marins", "Saison 2, épisode 13", "samedi", "15 h"],
      ["La Brume, le film", "Film", "ven. 26 mars", null],
      ["La Brume", "Saison 3, première", "avril", null],
    ]);
  const later = V.numberSeasons([["La Brume", "FINISHED"], ["La Brume Season 2", "FINISHED"], ["La Brume Season 2 Part 2", "NOT_YET_RELEASED"]].map(([t, st], i) => (
    { id: "p" + i, franchise_id: "b", kind: "season", in_main_chain: true, sort_order: i, season_number: i + 1, title_english: t, airing_status: st, start_date: i === 2 ? "2027-02-12" : null })));
  check("agendaRows, releaseNews: la seconde moitie d'une saison n'est pas une premiere",
    [V.agendaRows(later, FR_, DEC)[0].what, V.releaseNews({ event_type: "date_announced", title: "x" }, later[2], FR_.get("b"), DEC).text],
    ["Saison 2, partie 2", "Saison 2, partie 2 prévue le 12 février 2027"]);
  check("agendaRows: garde ce dont le clic a besoin", [rows[1].franchiseId, rows[1].daysAhead, rows[1].kind], ["a", 4, "season"]);
  check("buildWeek: horizon et plafond reglables, defauts inchanges",
    [V.buildWeek(E_, FR_, DEC).later.length, V.buildWeek(E_, FR_, DEC, { horizonDays: 300, cap: 2 }).later.length, V.buildWeek(E_, FR_, DEC, { horizonDays: 300, cap: 12 }).later.length],
    [0, 2, 3]);
  // 17 h 35 : sorti a 15 h, l'episode du jour n'est plus a venir ; celui de TMDB, sans heure, attend la fin du jour.
  const today = (h, source) => V.agendaRows([{ ...E_[0], source, next_episode_airing_at: new Date(2026, 11, 22, h, 0).toISOString() }], FR_, DEC).map((r) => [r.day, r.time]);
  check("agendaRows: un episode deja sorti aujourd'hui s'en va", [today(15), today(21), today(1, "tmdb_season")], [[], [["aujourd'hui", "21 h"]], [["aujourd'hui", null]]]);
  check("agendaRows: le premier du mois", V.agendaRows([{ ...E_[0], next_episode_airing_at: new Date(2027, 0, 1, 17, 0).toISOString() }], FR_, DEC)[0].day, "ven. 1er janv.");

  const c = (id, st, shelved) => ({ f: { id, shelved }, st: { id: st }, entries: E_.filter((e) => e.franchise_id === id) });
  const seen = (o) => new Map(Object.entries(o));   // progression par entree
  const E1 = E_.map((e) => (e.id === "e5" ? Object.assign({}, e, { airing_status: "FINISHED", episodes_total: 12, next_episode_number: null, next_episode_airing_at: null }) : Object.assign({ sort_order: 2 }, e)));
  const solo = (st, prog, extra, list) => V.headSentence([{ f: { id: "a" }, st: { id: st }, entries: E1.filter((e) => e.franchise_id === "a") }],
    list || V.agendaRows(E1, FR_, DEC), DEC, Object.assign({ progressById: seen(prog) }, extra));
  check("headSentence: la saison qu'on regarde, son prochain episode", solo("watching", { e5: 12, e1: 11 }), "1 en cours, Les Marins samedi");
  check("headSentence: une oeuvre a jour, a cote d'une autre en cours",
    V.headSentence([{ f: { id: "a" }, st: { id: "up_to_date" }, entries: [] }, c("c", "watching")], V.agendaRows(E1, FR_, DEC), DEC), "1 en cours, Les Marins samedi");
  // Le verre montre deja le prochain rendez-vous, ou l'episode sorti aujourd'hui.
  check("headSentence: tout est vu => la suite est dans le verre", solo("up_to_date", { e5: 12, e1: 12 }, { news: 2 }), "Tout est vu, 2 nouvelles");
  check("headSentence: sorti tout a l'heure => deja dans le verre",
    solo("watching", { e5: 12, e1: 11 }, { news: 3 }, V.agendaRows(E1, FR_, DEC).map((r) => (r.entryId === "e1" ? { ...r, at: DEC - 3600000, daysAhead: 0 } : r))), "1 en cours, 3 nouvelles");
  check("headSentence: la saison 2 passe, on n'en est qu'a la premiere => rien a annoncer", solo("watching", { e5: 4 }), "1 en cours");
  const LONG = V.agendaRows(E1, new Map([["a", { id: "a", title_english: "Les Marins qui ne savaient pas nager" }]]), DEC);
  check("headSentence: titre trop long pour une ligne => les nouvelles, sinon rien de plus",
    [solo("watching", { e5: 12, e1: 11 }, { news: 3 }, LONG), solo("watching", { e5: 12, e1: 11 }, {}, LONG)], ["1 en cours, 3 nouvelles", "1 en cours"]);
  check("headSentence: rien a l'antenne => les nouvelles, si elles tiennent sur la ligne",
    [solo("watching", { e5: 4 }, { news: 3 }), solo("watching", { e5: 4 }, { news: 1 }), V.headSentence([c("a", "to_watch")], [], DEC, { news: 12 })],
    ["1 en cours, 3 nouvelles", "1 en cours, 1 nouvelle", "Rien en cours, 1 titre à commencer"]);
  check("headSentence: une oeuvre annoncee ne se commence pas",
    [V.headSentence([c("b", "to_watch")], rows, DEC), V.headSentence([c("a", "to_watch"), c("b", "to_watch")], rows, DEC)],
    ["Rien n'est encore sorti", "Rien en cours, 1 titre à commencer"]);
  check("headSentence: bibliotheque vide, tout vu, tout mis de cote",
    [V.headSentence([], [], DEC), V.headSentence([c("a", "seen")], [], DEC), V.headSentence([c("a", "watching", true)], rows, DEC)],
    ["Ta bibliothèque est vide", "Tout est vu", "Tout est mis de côté"]);
}

{
  const f = { title_english: "La Brume" };
  const season = (o) => Object.assign({ kind: "season", season_number: 4, title_english: "La Brume 4" }, o);
  const news = (type, title, date, e) => V.releaseNews({ event_type: type, title, event_date: date }, e, f, DEC);
  check("releaseNews: date annoncee, a la precision connue",
    news("date_announced", "Date annoncée : La Brume 4", "2027-10-01", season({ start_date: "2027-10-01" })),
    { title: "La Brume", text: "Saison 4 prévue en octobre 2027" });
  check("releaseNews: la date de l'entree a glisse depuis => c'est elle qui compte",
    news("date_announced", "Date annoncée : La Brume 4", "2027-01-01", season({ start_date: "2027-04-09" })).text, "Saison 4 prévue le 9 avril 2027");
  check("releaseNews: film annonce, saison sans date, diffusion commencee, film deja sorti", [
    news("new_entry", "Nouveau film : La Brume", "2028-01-01", { kind: "movie", start_date: "2028-01-01" }).text,
    news("new_entry", "Nouvelle saison annoncée : La Brume 4", null, season({})).text,
    news("airing_started", "Diffusion commencée : La Brume 4", "2026-10-02", season({ start_date: "2026-10-02" })).text,
    news("airing_started", "Diffusion commencée : La Brume 4", "2026-10-01", season({ start_date: "2026-10-01" })).text,
    news("new_entry", "Nouveau film : La Brume", "2026-12-11", { kind: "movie", start_date: "2026-12-11" }).text,
  ], ["Film annoncé pour 2028", "Saison 4 annoncée, sans date", "Saison 4 en diffusion depuis le 2 octobre", "Saison 4 en diffusion depuis octobre 2026", "Film sorti le 11 décembre"]);
  check("releaseNews: tout est sorti, ni « en diffusion » ni « annonce pour » un mois passe", [
    news("airing_started", "Diffusion commencée : La Brume 4", "2026-10-02", season({ start_date: "2026-10-02", airing_status: "FINISHED" })).text,
    news("new_entry", "Nouveau film : La Brume", "2024-04-01", { kind: "movie", start_date: "2024-04-01", airing_status: "FINISHED" }).text,
  ], ["Saison 4 sortie le 2 octobre", "Film sorti en avril 2024"]);
  const film = { kind: "movie", title_english: "Le Phare", start_date: "2026-12-11" };
  check("releaseNews: un film se lit sous son propre nom",
    news("new_entry", "Nouveau film : Le Phare", "2026-12-11", film), { title: "Le Phare", text: "Film sorti le 11 décembre" });
  check("nameOf: un film garde le sien, une saison prend celui de sa licence ; l'un remplace l'autre qui manque",
    [V.nameOf(film, f), V.nameOf(season(), f), V.nameOf({ kind: "movie" }, f), V.nameOf(season(), null), V.nameOf(null, null)],
    ["Le Phare", "La Brume", "La Brume", "La Brume 4", null]);
  const known = new Map([["a", {}], ["cote", { shelved: true }]]), told = (id, franchise_id, acknowledged) => ({ id, franchise_id, acknowledged });
  check("openNews: ni les nouvelles lues, ni celles d'un titre mis de cote",
    V.openNews([told(1, "a"), told(2, "a", true), told(3, "cote"), told(4, "partie")], known).map((r) => r.id), [1, 4]);
  // Les evenements d'avant le 2026-11-24 portent la date en fin de titre, apres
  // un tiret long : jamais affichee, meme quand l'entree n'existe plus.
  check("releaseNews: entree inconnue => libelle d'origine, sans la date repetee",
    V.releaseNews({ event_type: "date_announced", title: "Date annoncée : La Brume 4 \u2014 2027-01-01", event_date: "2027-01-01" }, null, null, DEC),
    { title: "La Brume 4", text: "Date annoncée" });
}
{
  // Les trois sources, chacune avec des resultats, sans resultat, muette ou en retard.
  const some = { rows: [{}] }, none = { rows: [] }, mute = { mute: true }, late = {};
  const gap = (...state) => V.onlineGap([["les animes"], ["les mangas"], ["les films", "les séries"]].slice(0, state.length).map((names, i) => ({ names, ...state[i] })));
  check("onlineGap: tout a repondu, avec ou sans resultat => rien a dire",
    [gap(some, none, some), gap(none, none, none)], [{ late: null, error: null }, { late: null, error: null }]);
  check("onlineGap: une source muette => ce qui manque, et rien trouve si rien ne l'est", [
    gap(mute, mute, some).error, gap(some, some, mute).error, gap(mute, some, mute).error, gap(none, mute, none).error, gap(mute, mute, mute).error,
  ], ["Les animes et les mangas n'ont pas pu être cherchés.", "Les films et les séries n'ont pas pu être cherchés.", "Les animes, les films et les séries n'ont pas pu être cherchés.",
    "Rien trouvé, mais les mangas n'ont pas pu être cherchés.", "La recherche en ligne n'a pas répondu."]);
  check("onlineGap: une source en retard n'est ni muette ni vide", [
    gap(late, late, some), gap(late, late, none), gap(late, late, late), gap(late, mute, none),
  ], [
    { late: "Les animes et les mangas se font attendre.", error: null }, { late: "Les animes et les mangas se font attendre.", error: null },
    { late: "La recherche en ligne se fait attendre.", error: null }, { late: "Les animes se font attendre.", error: "Les mangas n'ont pas pu être cherchés." },
  ]);
  check("onlineGap: sans cle TMDB, deux sources muettes font tout", gap(mute, mute).error, "La recherche en ligne n'a pas répondu.");
}
check("otherTitles: ni le titre affiche en capitales, ni deux fois le meme", [
  V.otherTitles({ title_english: "La Brume", title_romaji: "LA BRUME", title_native: "La brume !" }),
  V.otherTitles({ title_english: "La Brume", title_romaji: "Kiri", title_native: "\u9727" }),
  V.otherTitles({ title_english: null, title_romaji: "Kiri", title_native: "KIRI" }),
  V.otherTitles({ title_english: "La Brume", title_romaji: null, title_native: null }),
], [[], ["Kiri", "\u9727"], [], []]);
check("titleOf: les capitales se calment, le reste ne bouge pas",
  ["DAN DA DAN", "OSHI NO KO Season 2", "86 EIGHTY-SIX", "MASHLE: MAGIC AND MUSCLES The Final Exam", "SPY x FAMILY", "TSUKIMICHI -Moonlit Fantasy-", "Titan Final Season THE FINAL CHAPTERS Special 1",
    "Hero OVA", "DEMON LORD OVA III", "We REALLY Love You", "Re:ZERO", "Ghoul: [JACK]", "LOST", "La Brume"].map((title_english) => V.titleOf({ title_english })),
  ["Dan Da Dan", "Oshi no Ko Season 2", "86 Eighty-Six", "Mashle: Magic and Muscles The Final Exam", "Spy x Family", "Tsukimichi -Moonlit Fantasy-", "Titan Final Season The Final Chapters Special 1",
    "Hero OVA", "Demon Lord OVA III", "We REALLY Love You", "Re:ZERO", "Ghoul: [JACK]", "LOST", "La Brume"]);
check("ownName: un titre calme se compare encore a celui de sa licence",
  V.ownName({ kind: "movie", title_english: "DAN DA DAN: Evil Eye" }, { title_english: "DAN DA DAN" }), "Evil Eye");
check("synopsisParts: une incise se lit entre tirets courts", V.synopsisParts("Un phare\u2014une \u00eele \u2014 la nuit."), ["Un phare \u2013 une \u00eele \u2013 la nuit."]);
check("synopsisParts: la source et les notes de diffusion s'en vont", [
  V.synopsisParts("Un phare.\n\nUne île.\n\n(Source: Éditeur)\n\n\nNote: diffusé en avance."),
  V.synopsisParts("Un phare. (source : Éditeur, revu)\n\nLes épisodes sont sortis en avance."),
  V.synopsisParts("Un phare.\n\nNotes:\n\n- le premier épisode est plus long."),
  V.synopsisParts("Note: suite directe.\n\nUn phare.\n\nUne note : elle reste."),
  V.synopsisParts(null), V.synopsisParts("  "),
], [["Un phare.", "Une île."], ["Un phare."], ["Un phare."], ["Un phare.", "Une note : elle reste."], [], []]);
check("genreFr: traduit, et rend tel quel un genre inconnu", [V.genreFr("Slice of Life"), V.genreFr("Ecchi")], ["Tranche de vie", "Ecchi"]);

// ── Bandes-annonces ──
{
  const NOW_T = new Date(2026, 11, 23, 15, 0).getTime();
  const ago = (d) => new Date(NOW_T - d * 86400000).toISOString();
  const fr = new Map([["a", { id: "a", title_english: "La Brume", cover_url: "a.jpg" }], ["b", { id: "b", title_english: "Le Phare" }], ["s", { id: "s", title_english: "Rangée", shelved: true }]]);
  const en = new Map([
    ["a3", { id: "a3", franchise_id: "a", kind: "season", season_number: 3, airing_status: "NOT_YET_RELEASED", start_date: "2027-07-01" }],
    ["a2", { id: "a2", franchise_id: "a", kind: "season", season_number: 2, airing_status: "RELEASING", start_date: "2026-10-03" }],
    ["b1", { id: "b1", franchise_id: "b", kind: "movie", title_english: "Le Phare 2", airing_status: "NOT_YET_RELEASED", start_date: "2027-01-10" }],
    ["b0", { id: "b0", franchise_id: "b", kind: "movie", title_english: "Le Phare", airing_status: "FINISHED" }],
    ["s1", { id: "s1", franchise_id: "s", kind: "movie", airing_status: "NOT_YET_RELEASED" }],
  ]);
  const t = (entry_id, video_key, published_at, more) => ({ id: video_key, entry_id, site: "youtube", video_key, kind: "trailer", published_at, acknowledged: true, ...more });
  const rows = (list) => V.trailerRows(list, en, fr, NOW_T);

  check("trailerUrl: un site connu, un identifiant propre, sinon rien", [
    V.trailerUrl({ site: "youtube", video_key: "aB-_9" }), V.trailerUrl({ site: "dailymotion", video_key: "x9" }),
    V.trailerUrl({ site: "ailleurs", video_key: "x" }), V.trailerUrl({ site: "constructor", video_key: "x" }), V.trailerUrl({ site: "youtube", video_key: "x&list=1" }), V.trailerUrl({ site: "youtube" }),
  ], ["https://www.youtube.com/watch?v=aB-_9", "https://www.dailymotion.com/video/x9", null, null, null, null]);
  check("trailerRows: les nouvelles d'abord, puis la plus récente, sans date en dernier",
    rows([t("a3", "vieux", null), t("b1", "hier", ago(1), { acknowledged: false, kind: "teaser" })]).map((r) => [r.title, r.what, r.fresh, r.day]),
    [["Le Phare 2", "Film, teaser", "nouveau", "hier"], ["La Brume", "Saison 3", null, null]]);
  check("trailerRows: une ligne par titre, la dernière vidéo, et l'ouvrir marque toutes celles qu'on n'a pas vues",
    rows([t("a3", "un", ago(9), { acknowledged: false }), t("a3", "deux", ago(2), { acknowledged: false }), t("a3", "zero", null)]).map((r) => [r.url.slice(-4), r.day, r.unseen.length]),
    [["deux", "il y a 2 jours", 2]]);
  check("trailerRows: le même jour, la française d'abord",
    rows([t("b1", "vo", "2026-12-20T18:00:00Z", { lang: "en" }), t("b1", "vf", "2026-12-20T15:00:00Z", { lang: "fr" })])[0].url.slice(-2), "vf");
  check("trailerRows: ni sorti, ni mis de côté, ni inconnu",
    rows([t("b0", "x", ago(1), { acknowledged: false }), t("s1", "y", ago(1), { acknowledged: false }), t("??", "z", ago(1))]), []);
  check("trailerRows: en cours de diffusion, trente jours ou tant qu'elle est neuve",
    [t("a2", "x", ago(10)), t("a2", "x", ago(40)), t("a2", "x", null), t("a2", "x", ago(40), { acknowledged: false })].map((x) => rows([x]).length), [1, 0, 0, 1]);
  check("trailerRows: les jours en toutes lettres",
    [0, 6, 7, 400].map((d) => rows([t("b1", "x", ago(d))])[0].day), ["aujourd'hui", "il y a 6 jours", "16 déc.", "18 nov. 2025"]);
  check("trailerRows: table absente", V.trailerRows(undefined, en, fr, NOW_T), []);
  const lib = [{ f: { id: "a" }, st: { id: "watching" }, entries: [] }];
  check("headSentence: une bande-annonce passe devant les nouvelles",
    [V.headSentence(lib, [], NOW_T, { trailers: 1, news: 3 }), V.headSentence(lib, [], NOW_T, { trailers: 2 })], ["1 en cours, 1 bande-annonce", "1 en cours, 2 bandes-annonces"]);
}

console.log(failures ? `\n${failures} test(s) en echec` : "\nTous les tests passent");
process.exit(failures ? 1 : 0);
