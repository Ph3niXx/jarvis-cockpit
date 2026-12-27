// Tests du mapping AniList → lignes media_entries.
// Run: node tests/test_anilist_map.mjs
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const here = dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
const A = require(join(here, "..", "cockpit", "lib", "anilist.js"));

let failures = 0;
function check(name, got, expected) {
  const ok = JSON.stringify(got) === JSON.stringify(expected);
  if (!ok) { failures++; console.log(`FAIL ${name}\n  expected: ${JSON.stringify(expected)}\n  got:      ${JSON.stringify(got)}`); }
  else console.log(`ok   ${name}`);
}

const BUILT = { root_id: 1, entries: [{ source_id: 1, in_main_chain: true, kind: "season", season_number: 1, sort_order: 1 }] };
const MEDIA = {
  1: { id: 1, title: { romaji: "R", english: "E", native: "N" }, format: "TV",
       status: "FINISHED", episodes: 12, duration: 24, genres: [], coverImage: { large: "c" } },
};

check("toEntryRows: duration AniList => runtime_minutes",
  A.toEntryRows(BUILT, MEDIA)[0].runtime_minutes, 24);

const NO_DURATION = { 1: { ...MEDIA[1], duration: null } };
check("toEntryRows: duration absente => null, jamais 0",
  A.toEntryRows(BUILT, NO_DURATION)[0].runtime_minutes, null);

// ── Manga ─────────────────────────────────────────────────────
// AniList rend `volumes` et `chapters` pour un MANGA, et `episodes`/`duration`
// a null. On compte en TOMES : episodes_total <- volumes, jamais chapters.
const MANGA_ROOT = {
  id: 30642, type: "MANGA", format: "MANGA", status: "FINISHED",
  volumes: 29, chapters: 224, episodes: null, duration: null,
  title: { romaji: "Vinland Saga", english: "Vinland Saga", native: "ヴィンランド・サガ" },
  startDate: { year: 2005, month: 4, day: 13 }, endDate: {},
  coverImage: { large: "http://x/c.jpg" }, bannerImage: null,
  genres: ["Adventure"], description: "…", nextAiringEpisode: null,
  relations: { edges: [] },
};
const MANGA_BUILT = {
  root_id: 30642,
  entries: [{ source_id: 30642, in_main_chain: true, kind: "manga",
              season_number: null, sort_order: 0 }],
};
const MANGA_BY_ID = { 30642: MANGA_ROOT };

check("toFranchiseRow: media_type derive du type AniList",
  A.toFranchiseRow(MANGA_BUILT, MANGA_BY_ID).media_type, "manga");
check("toFranchiseRow: source reste anilist (ids uniques, pas de namespace)",
  A.toFranchiseRow(MANGA_BUILT, MANGA_BY_ID).source, "anilist");
check("toEntryRows: episodes_total <- volumes (tomes), pas chapters",
  A.toEntryRows(MANGA_BUILT, MANGA_BY_ID)[0].episodes_total, 29);
check("toEntryRows: manga sans duree",
  A.toEntryRows(MANGA_BUILT, MANGA_BY_ID)[0].runtime_minutes, null);
check("toEntryRows: manga sans calendrier",
  A.toEntryRows(MANGA_BUILT, MANGA_BY_ID)[0].next_episode_airing_at, null);
check("toEntryRows: kind manga preserve",
  A.toEntryRows(MANGA_BUILT, MANGA_BY_ID)[0].kind, "manga");

// volumes null (serie en cours qu'AniList n'a pas comptee) : on n'invente pas
// un total a partir des chapitres.
const ONGOING = { ...MANGA_ROOT, id: 105398, status: "RELEASING",
  volumes: null, chapters: 179 };
check("toEntryRows: volumes null => episodes_total null, pas les chapitres",
  A.toEntryRows({ root_id: 105398, entries: [{ source_id: 105398, in_main_chain: true,
    kind: "manga", season_number: null, sort_order: 0 }] },
    { 105398: ONGOING })[0].episodes_total, null);

// Non-regression : un anime ne bouge pas.
check("toFranchiseRow: un anime reste media_type anime",
  A.toFranchiseRow({ root_id: 1, entries: [] },
    { 1: { id: 1, type: "ANIME", title: {}, genres: [], coverImage: {} } }).media_type,
  "anime");

// ── Walk d'un manga ───────────────────────────────────────────
// Le piege : relTargets filtrait node.type === "ANIME" en dur. Le walk d'un
// manga ne trouvait donc RIEN (ses SEQUEL/PREQUEL sont de type MANGA), et
// Vinland Saga porte deux ADAPTATION -> ANIME qu'il ne faut surtout pas
// aspirer dans la franchise manga.
const MG_GRAPH = {
  100: { id: 100, type: "MANGA", format: "MANGA", status: "FINISHED",
    title: { romaji: "Tome un" }, startDate: { year: 2005 }, relations: { edges: [
      { relationType: "SEQUEL", node: { id: 101, type: "MANGA", format: "MANGA" } },
      { relationType: "ADAPTATION", node: { id: 900, type: "ANIME", format: "TV" } },
    ] } },
  101: { id: 101, type: "MANGA", format: "MANGA", status: "RELEASING",
    title: { romaji: "Tome deux" }, startDate: { year: 2010 }, relations: { edges: [
      { relationType: "PREQUEL", node: { id: 100, type: "MANGA", format: "MANGA" } },
    ] } },
};
check("walk manga: la chaine suit les SEQUEL de type MANGA",
  [...A.chainIds(MG_GRAPH, 100)].sort(), [100, 101]);
check("walk manga: l'adaptation ANIME n'est jamais aspiree",
  [...A.missingIds(MG_GRAPH, 100)], []);
check("walk manga: buildFranchise produit des entrees kind manga",
  A.buildFranchise(MG_GRAPH, 100).entries.map((e) => e.kind), ["manga", "manga"]);

// ── pruneDanglingEdges : n'elague que les TOMBSTONES ───────────
// Le piege qui a cache le bug : les tests ci-dessus appellent chainIds /
// buildFranchise directement, jamais pruneDanglingEdges. Or l'ancienne
// condition `target.type === "ANIME"` prunait TOUTE arete manga->manga (pas
// seulement les tombstones), et fetchFranchiseLive appelle prune AVANT
// buildFranchise : une franchise manga live se serait retrouvee reduite a
// son seul ancrage, en silence.
const PRUNE_GRAPH = {
  200: { id: 200, type: "MANGA", relations: { edges: [
    { relationType: "SEQUEL", node: { id: 201, type: "MANGA" } },
    { relationType: "SIDE_STORY", node: { id: 202, type: "OTHER" } },
  ] } },
  201: { id: 201, type: "MANGA", relations: { edges: [] } },
  202: { id: 202, type: "OTHER" },
  300: { id: 300, type: "ANIME", relations: { edges: [
    { relationType: "SEQUEL", node: { id: 301, type: "OTHER" } },
  ] } },
  301: { id: 301, type: "OTHER" },
};
A.pruneDanglingEdges(PRUNE_GRAPH);
check("pruneDanglingEdges: une arete manga->manga survit",
  PRUNE_GRAPH[200].relations.edges.map((e) => e.node.id), [201]);
check("pruneDanglingEdges: une arete manga->tombstone est elaguee",
  PRUNE_GRAPH[200].relations.edges.some((e) => e.node.id === 202), false);
check("pruneDanglingEdges: une arete anime->tombstone reste elaguee (non-regression)",
  PRUNE_GRAPH[300].relations.edges, []);

// ── Dates floues : ce qui était vraiment connu ─────────────────
// fuzzyDate complete le mois et le jour manquants par 1 (la colonne est une
// date) ; fuzzyPrecision le dit. Jumeau : anime_tracker_sync.fuzzy_precision.
check("fuzzyDate: annee seule completee au 1er janvier (inchange)",
  A.fuzzyDate({ year: 2027, month: null, day: null }), "2027-01-01");
check("fuzzyPrecision: annee seule", A.fuzzyPrecision({ year: 2027, month: null, day: null }), "year");
check("fuzzyPrecision: annee et mois", A.fuzzyPrecision({ year: 2027, month: 4, day: null }), "month");
check("fuzzyPrecision: date complete", A.fuzzyPrecision({ year: 2027, month: 4, day: 9 }), "day");
check("fuzzyPrecision: rien => null", A.fuzzyPrecision({ year: null }), null);

// ── « Regarder » : liens de diffusion ─────────────────────────
// Forme relevée en direct sur un titre public le 2026-11-24 : titres
// « Episode N - … », URLs en http, ordre des épisodes non garanti, services
// mêlés (dont des géo-bloqués en France) et liens INFO/SOCIAL à ignorer.
const STREAM = {
  streamingEpisodes: [
    { title: "Episode 10 - Le retour", url: "http://www.crunchyroll.com/watch/AAA/le-retour", site: "Crunchyroll" },
    { title: "Episode 9 - Le depart", url: "http://www.crunchyroll.com/watch/BBB/le-depart", site: "Crunchyroll" },
    { title: "Episode 9 - Mirror", url: "https://www.hulu.com/watch/zzz", site: "Hulu" },
  ],
  externalLinks: [
    { url: "https://example.jp/", site: "Official Site", type: "INFO", isDisabled: false },
    { url: "http://www.hulu.com/serie", site: "Hulu", type: "STREAMING", isDisabled: false },
    { url: "https://www.netflix.com/title/1", site: "Netflix", type: "STREAMING", isDisabled: false },
    { url: "https://www.crunchyroll.com/series/X", site: "Crunchyroll", type: "STREAMING", isDisabled: false },
  ],
};
check("pickStreamingLink: le lien de l'episode demande, chez un service joignable",
  A.pickStreamingLink(STREAM, 9), { url: "http://www.crunchyroll.com/watch/BBB/le-depart", site: "Crunchyroll", episode: 9 });
check("pickStreamingLink: episode absent => page de la serie, service prefere d'abord",
  A.pickStreamingLink(STREAM, 11), { url: "https://www.crunchyroll.com/series/X", site: "Crunchyroll", episode: null });
check("pickStreamingLink: seulement des services geo-bloques => rien (bouton masque)",
  A.pickStreamingLink({ streamingEpisodes: [STREAM.streamingEpisodes[2]],
    externalLinks: [STREAM.externalLinks[1]] }, 9), null);
check("pickStreamingLink: lien desactive ignore",
  A.pickStreamingLink({ externalLinks: [{ ...STREAM.externalLinks[2], isDisabled: true }] }, 1), null);
check("pickStreamingLink: schema non http(s) refuse (contenu tiers)",
  A.pickStreamingLink({ streamingEpisodes: [{ title: "Episode 1", url: "javascript:alert(1)", site: "Crunchyroll" }],
    externalLinks: [{ url: "data:text/html,x", site: "Netflix", type: "STREAMING" }] }, 1), null);
check("pickStreamingLink: fiche absente => null", A.pickStreamingLink(null, 1), null);
check("safeUrl: https garde, ftp refuse, texte libre refuse",
  [A.safeUrl("https://a.b/c"), A.safeUrl("ftp://a.b"), A.safeUrl("pas une url")], ["https://a.b/c", null, null]);
const COMPACT = A.compactStreaming(STREAM);
check("compactStreaming: ne garde que les services joignables",
  [COMPACT.streamingEpisodes.map((s) => s.site), COMPACT.externalLinks.map((l) => l.site)],
  [["Crunchyroll", "Crunchyroll"], ["Netflix", "Crunchyroll"]]);
check("compactStreaming: la forme reduite rend le meme lien que la forme brute",
  A.pickStreamingLink(COMPACT, 9), A.pickStreamingLink(STREAM, 9));

// ── La file des requêtes, sur un faux réseau et une horloge avancée ──
{
  const real = { fetch: globalThis.fetch, setTimeout: globalThis.setTimeout, now: Date.now, timeout: AbortSignal.timeout };
  let clock = 1e12;
  Date.now = () => clock;
  globalThis.setTimeout = (fn, ms) => real.setTimeout(() => { clock += ms || 0; fn(); }, 0);
  const sent = [], reply = (media) => ({ ok: true, status: 200, headers: { get: () => null }, json: async () => ({ data: { Page: { media } } }) });
  let answer = () => reply([]);
  globalThis.fetch = (url, init) => { const v = JSON.parse(init.body).variables; sent.push(v); return answer(v, init); };

  const all = await Promise.allSettled(["l", "lo", "longue saga"].map((q) => A.searchAnime(q)));
  check("recherche : un mot deja remplace ne part pas", [sent.map((v) => v.q), all.map((r) => r.status)], [["longue saga"], ["rejected", "rejected", "fulfilled"]]);

  answer = () => reply([{ id: 1, format: "MUSIC" }, { id: 2, format: "TV" }]);
  check("recherche : un clip musical n'est pas propose", (await A.searchAnime("clip")).map((m) => m.id), [2]);

  AbortSignal.timeout = () => { const c = new AbortController(); real.setTimeout(() => c.abort(new Error("delai")), 5); return c.signal; };
  answer = (v, init) => (v.q === "muet" ? new Promise((_, no) => init.signal.addEventListener("abort", () => no(init.signal.reason))) : reply([{ id: 3, format: "TV" }]));
  const [mute, next] = await Promise.allSettled([A.searchAnime("muet"), A.searchManga("suivant")]);
  check("une requete sans reponse rend la file a la suivante", [mute.status, (next.value || []).map((m) => m.id)], ["rejected", [3]]);

  // Douze saisons a la file, ouvertes par la premiere.
  const season = (n) => ({ id: n, type: "ANIME", format: "TV", title: { romaji: "S" + n }, startDate: { year: 2000 + n, month: 1, day: 5 },
    relations: { edges: [n > 101 && { relationType: "PREQUEL", node: { id: n - 1, type: "ANIME" } }, n < 112 && { relationType: "SEQUEL", node: { id: n + 1, type: "ANIME" } }].filter(Boolean) } });
  answer = (v) => reply(v.ids.map(season));
  const { built } = await A.fetchFranchiseLive(101);
  check("licence de douze saisons a la file : entiere depuis la premiere", [built.root_id, built.entries.length], [101, 12]);
  Object.assign(globalThis, { fetch: real.fetch, setTimeout: real.setTimeout });
  Date.now = real.now; AbortSignal.timeout = real.timeout;
}

console.log(failures ? `\n${failures} test(s) en echec` : "\nTous les tests passent");
process.exit(failures ? 1 : 0);
