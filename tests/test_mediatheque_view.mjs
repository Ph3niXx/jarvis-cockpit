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

// ── nextEpLabel() ─────────────────────────────────────────────
check("nextEpLabel: null si pas de saison courante", V.nextEpLabel(null, 0), null);
check("nextEpLabel: saison terminee, prochain = vus + 1",
  V.nextEpLabel({ kind: "season", season_number: 2, airing_status: "FINISHED", episodes_total: 24 }, 15),
  "S2 · ép. 16 sur 24");
check("nextEpLabel: saison en diffusion sans total => episodes sortis au denominateur",
  V.nextEpLabel({ kind: "season", season_number: 3, airing_status: "RELEASING", next_episode_number: 4, episodes_total: null }, 0),
  "S3 · ép. 1 sur 3");
check("nextEpLabel: film non vu",
  V.nextEpLabel({ kind: "movie", airing_status: "FINISHED", episodes_total: 1 }, 0), "Film · non vu");
check("nextEpLabel: bonus ova",
  V.nextEpLabel({ kind: "ova", airing_status: "FINISHED", episodes_total: 3 }, 1), "OVA · ép. 2 sur 3");

// ── curLabel() ────────────────────────────────────────────────
const PROG = new Map([["s2", 12], ["film", 1], ["ova", 0]]);
check("curLabel: null si pas de saison courante", V.curLabel(null, PROG), null);
check("curLabel: saison en cours de rattrapage",
  V.curLabel({ id: "s2", kind: "season", season_number: 2, airing_status: "FINISHED", episodes_total: 28 }, PROG),
  "S2 · 12/28");
check("curLabel: film",
  V.curLabel({ id: "film", kind: "movie", airing_status: "FINISHED", episodes_total: 1 }, PROG), "Film · 1/1");
check("curLabel: kind manquant durci (pas de .toUpperCase() sur undefined)",
  V.curLabel({ id: "ova", kind: null, airing_status: "FINISHED", episodes_total: 3 }, PROG), "? · 0/3");
check("curLabel: denominateur inconnu quand rien n'est sorti",
  V.curLabel({ id: "ova", kind: "ova", airing_status: "NOT_YET_RELEASED", episodes_total: 12 }, PROG), "OVA · 0/?");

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
check("status: libelles",
  [V.status([S("a", "FINISHED", 12)], P([])).label,
   V.status([S("a", "FINISHED", 12)], P([["a", 5]])).label,
   V.status([S("a", "RELEASING", null, 4)], P([["a", 3]])).label,
   V.status([S("a", "FINISHED", 12)], P([["a", 12]])).label],
  ["À voir", "En cours", "En cours · à jour", "Vu"]);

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

const FR = { title_english: "The Apothecary Diaries", title_romaji: "Kusuriya no Hitorigoto", title_native: "薬屋のひとりごと" };
check("matchesQuery: titre anglais partiel", V.matchesQuery(FR, "apoth"), true);
check("matchesQuery: titre romaji", V.matchesQuery(FR, "kusuriya"), true);
check("matchesQuery: titre natif", V.matchesQuery(FR, "薬屋"), true);
check("matchesQuery: insensible aux accents", V.matchesQuery({ title_english: "Café Terrace" }, "cafe"), true);
check("matchesQuery: aucune correspondance", V.matchesQuery(FR, "naruto"), false);
check("matchesQuery: requete vide = faux", V.matchesQuery(FR, "   "), false);
check("matchesQuery: titres manquants toleres", V.matchesQuery({ title_english: null, title_romaji: null }, "x"), false);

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
// la déduplication en silence — c'est cette assertion qui tient le contrat.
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
  V.buildWeek([], FRANCHISES, NOW), { days: W.days.map((d) => ({ ts: d.ts, items: [] })), later: [], laterTotal: 0, count: 0 });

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
  { days: W.days.map((d) => ({ ts: d.ts, items: [] })), later: [], laterTotal: 0, count: 0 });

// ── daysAhead (Finding 1 : plus de division ms/86400000 dans la vue) ──
check("buildWeek: daysAhead d'un item de grille = index de colonne",
  W2.days[3].items[0].daysAhead, 3);
check("buildWeek: daysAhead d'un item 'plus tard' date = ecart calendaire (jamais une division ms)",
  W.later.find((i) => i.entryId === "e-rezero").daysAhead, 19);
check("buildWeek: daysAhead null pour un item 'plus tard' sans date",
  W.later.find((i) => i.entryId === "e-main-undated").daysAhead, null);

// « plus tard » plafonne a LATER_CAP (6) mais laterTotal garde le vrai compte.
const LATER_OVERFLOW = Array.from({ length: 9 }, (_, i) => ({
  id: `later-${i}`, franchise_id: "f-slime", kind: "season", in_main_chain: true,
  title_english: `Slime E${i}`, airing_status: "RELEASING", next_episode_number: i + 1,
  next_episode_airing_at: localAt(2026, 7, i + 1, 12, 0),
}));
const W3 = V.buildWeek(LATER_OVERFLOW, FRANCHISES, NOW);
check("buildWeek: 'plus tard' plafonne a 6 items malgre 9 candidats", W3.later.length, 6);
check("buildWeek: laterTotal garde le vrai compte avant plafonnage", W3.laterTotal, 9);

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
    st: { id: stId, label: stId },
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
  V.tonightHeadline(THREE, at(23, 30)), "Il est tard — plutôt un format court");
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
// franchise deviendrait invisible partout — le mode d'echec le plus couteux ici,
// puisqu'elle reste en base et parait perdue.
check("invariant: les sections partitionnent la bibliotheque, aucune carte perdue",
  SECTION_IDS.reduce((n, s) => n + V.cardsOfSection(SEC_CARDS, s).length, 0),
  SEC_CARDS.length);

// ── Manga : released() / unitOf() / libelles ──────────────────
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
// currentEntryOf() fait `watched < released(e)`, et `5 < null` est FAUX —
// le manga ne serait alors jamais l'entree courante, sans aucune erreur.
check("released: manga sans volumes => 0, jamais null", V.released(mangaUnknown), 0);
check("released: le type de retour reste un nombre",
  typeof V.released(mangaUnknown), "number");

// unitOf rend la forme EMPLOYEE DANS LES LIBELLES (« ep. » abrege, « tome »
// non), pas un nom canonique : c'est nextEpLabel qui la consomme telle quelle.
check("unitOf: manga => tome", V.unitOf(mangaOngoing), "tome");
check("unitOf: saison => ep.", V.unitOf({ kind: "season" }), "ép.");
check("unitOf: film => ep.", V.unitOf({ kind: "movie" }), "ép.");
check("unitOf: entree sans kind => ep. (defaut historique)",
  V.unitOf({}), "ép.");

// unitLongOf rend la forme LONGUE, pour les libelles qui ecrivent le mot en
// entier (boutons "+1 ...", aria-labels, titres) -- pas interchangeable avec
// unitOf, qui reste la forme abregee des libelles de progression.
check("unitLongOf: manga => tome", V.unitLongOf(mangaOngoing), "tome");
check("unitLongOf: saison => episode", V.unitLongOf({ kind: "season" }), "épisode");
check("unitLongOf: film => episode", V.unitLongOf({ kind: "movie" }), "épisode");
check("unitLongOf: entree sans kind => episode (defaut historique)",
  V.unitLongOf({}), "épisode");

check("nextEpLabel: manga => « tome N sur M », pas « ep. »",
  V.nextEpLabel(mangaOngoing, 11), "tome 12 sur 37");
check("nextEpLabel: manga sans volumes => denominateur inconnu",
  V.nextEpLabel(mangaUnknown, 4), "tome 5");
check("curLabel: manga => « 11/37 » sans etiquette de saison",
  V.curLabel(mangaOngoing, new Map([["mg1", 11]])), "11/37");
check("curLabel: manga jamais lu", V.curLabel(mangaDone, new Map()), "0/29");

// Non-regression : les libelles anime ne bougent pas d'un caractere.
check("nextEpLabel: anime inchange",
  V.nextEpLabel({ kind: "season", season_number: 2, airing_status: "FINISHED", episodes_total: 24 }, 15),
  "S2 · ép. 16 sur 24");

// status() et currentEntryOf() doivent continuer de fonctionner sur un manga.
check("status: manga entame => En cours",
  V.status([mangaOngoing], new Map([["mg1", 11]])).id, "watching");
check("status: manga tout lu et termine => Vu",
  V.status([mangaDone], new Map([["mg2", 29]])).id, "seen");

// Meme forme que "status: libelles" plus haut, sur des fixtures manga :
// seuls les deux poles (rien lu / tout lu et non-diffuse) changent de mot ;
// "En cours" et "En cours · a jour" restent identiques aux deux mediums.
check("status: libelles manga",
  [V.status([mangaOngoing], new Map()).label,
   V.status([mangaOngoing], new Map([["mg1", 11]])).label,
   V.status([mangaOngoing], new Map([["mg1", 37]])).label,
   V.status([mangaDone], new Map([["mg2", 29]])).label],
  ["À lire", "En cours", "En cours · à jour", "Lu"]);
check("currentEntryOf: le manga entame est bien l'entree courante",
  (V.currentEntryOf([mangaOngoing], new Map([["mg1", 11]])) || {}).id, "mg1");

// ── « Ce soir » ignore ce qui ne se regarde pas ───────────────
// La bande lit TOUTES les cartes par design (ADR-42) : sans garde, elle
// proposerait de « regarder » un tome. Le test le plus important est le
// dernier — manga SEUL candidat : c'est la ou un filtre absent se voit.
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
// publication — soit l'etat normal d'un manga suivi, pas un cas rare.
const mgFrById = new Map([["fmg", mgCard.f]]);
const wk = V.buildWeek([mgEntry].map((e) => ({ ...e, franchise_id: "fmg" })),
  mgFrById, nightAt(14));
check("buildWeek: ni aucune ligne « plus tard »", wk.later.length, 0);

// Preuve que la garde est SELECTIVE, pas un blanket "jamais d'agenda pour
// la section manga" : dans le MEME appel, un anime RELEASING avec une vraie
// date doit occuper l'agenda pendant qu'un manga RELEASING sans date reste
// invisible. Sans la garde, le manga ajouterait une ligne « plus tard »
// fantome a cote de l'anime legitime — c'est justement ce que ce test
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
  V.lastAired(BEFORE_SYNC, D_AT(22, 21)), { ep: 9, at: D_AT(22, 15, 30), estimated: false });
check("lastAired: date stockee sur l'episode suivant => precedent estime une semaine plus tot",
  V.lastAired(AFTER_SYNC, D_AT(22, 21)), { ep: 9, at: D_AT(22, 15, 30), estimated: true });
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
check("freshEpisode: bonus hors chaine jamais frais",
  V.freshEpisode(Object.assign({}, BEFORE_SYNC, { in_main_chain: false }), 0, D_AT(22, 21)), null);

// La soirée court jusqu'à 2 h : une diffusion de 23 h est encore « aujourd'hui » à 1 h 30.
const LATE_AIR = airing("w7", 5, D_AT(22, 23));
check("airedToday: diffuse a 23 h, il est 1 h 30 le lendemain => encore aujourd'hui",
  V.airedToday(LATE_AIR, D_AT(23, 1, 30)), true);
check("airedToday: le meme episode le soir suivant => non",
  V.airedToday(LATE_AIR, D_AT(23, 21)), false);
check("airedLabel: le soir suivant => hier", V.airedLabel(LATE_AIR, D_AT(23, 21)), "hier");
check("airedLabel: diffusion estimee de l'apres-midi, le soir meme => aujourd'hui",
  V.airedLabel(AFTER_SYNC, D_AT(22, 21)), "aujourd'hui");

// status() / currentEntryOf() suivent l'heure quand on la leur donne.
check("status: episode sorti a l'heure et non vu => en cours (sans nowMs : a jour)",
  [V.status([BEFORE_SYNC], new Map([["w2", 8]]), D_AT(22, 21)).id,
   V.status([BEFORE_SYNC], new Map([["w2", 8]])).id],
  ["watching", "up_to_date"]);
check("currentEntryOf: la saison redevient courante des la diffusion",
  (V.currentEntryOf([BEFORE_SYNC], new Map([["w2", 8]]), D_AT(22, 21)) || {}).id, "w2");
check("nextEpLabel: le denominateur suit l'heure (total inconnu)",
  V.nextEpLabel(airing("w8", 9, D_AT(22, 15, 30), { episodes_total: null }), 8, D_AT(22, 21)),
  "S2 · ép. 9 sur 9");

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
check("fuzzyDateLabel: annee seule", V.fuzzyDateLabel("2027-01-01", "year", NOV), "2027");
check("fuzzyDateLabel: mois seul, toujours avec l'annee", V.fuzzyDateLabel("2027-04-01", "month", NOV), "avr. 2027");
check("fuzzyDateLabel: jour de l'annee en cours", V.fuzzyDateLabel("2026-12-09", "day", NOV), "9 déc.");
check("fuzzyDateLabel: jour d'une autre annee", V.fuzzyDateLabel("2027-01-09", "day", NOV), "9 janv. 2027");
check("fuzzyDateLabel: date illisible => null", V.fuzzyDateLabel("bientot", "day", NOV), null);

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

console.log(failures ? `\n${failures} test(s) en echec` : "\nTous les tests passent");
process.exit(failures ? 1 : 0);
