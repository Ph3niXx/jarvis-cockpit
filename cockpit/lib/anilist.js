// cockpit/lib/anilist.js
// Client AniList GraphQL (recherche, et parcours d'une licence), sans clé API.
// Script classique compatible Babel standalone : expose window.anilist.
// Guard module.exports => testable sous node (tests/test_franchise_walk.mjs).
//
// CONTRAT COMMUN avec pipelines/anime_tracker_sync.py (mêmes règles, mêmes
// fixtures tests/fixtures/franchise_graphs.json). Toute modif du walk DOIT
// être répliquée côté Python et couverte par les deux tests.
(function () {
  const CHAIN_RELS = ["SEQUEL", "PREQUEL"];
  const BONUS_RELS = ["SIDE_STORY"];
  const SEASON_FORMATS = ["TV", "TV_SHORT", "ONA"];
  const EXCLUDED_FORMATS = ["MUSIC"];

  function relTargets(media, relTypes) {
    const out = [];
    const edges = (media.relations && media.relations.edges) || [];
    for (const edge of edges) {
      const node = edge.node || {};
      // Le type de l'ANCRE, pas « ANIME » en dur : sinon le walk d'un manga ne
      // trouve rien (ses SEQUEL/PREQUEL sont de type MANGA) et, pire, on
      // risquerait d'aspirer son adaptation anime dans la même franchise.
      if (relTypes.includes(edge.relationType) && node.type === media.type) out.push(node.id);
    }
    return out;
  }

  function chainIds(mediaById, anchorId) {
    const seen = new Set();
    const todo = [anchorId];
    while (todo.length) {
      const mid = todo.pop();
      if (seen.has(mid) || !mediaById[mid]) continue;
      seen.add(mid);
      todo.push(...relTargets(mediaById[mid], CHAIN_RELS));
    }
    return seen;
  }

  function missingIds(mediaById, anchorId) {
    const chain = chainIds(mediaById, anchorId);
    const wanted = new Set();
    for (const mid of chain) {
      relTargets(mediaById[mid], CHAIN_RELS).forEach((t) => wanted.add(t));
      relTargets(mediaById[mid], BONUS_RELS).forEach((t) => wanted.add(t));
    }
    return new Set([...wanted].filter((m) => !mediaById[m]));
  }

  function dateKey(media) {
    const d = media.startDate || {};
    if (!d.year) return 99991231;
    return d.year * 10000 + (d.month || 1) * 100 + (d.day || 1);
  }

  function kindOf(media, inChain) {
    if (media.type === "MANGA") return "manga";
    const f = media.format || "";
    if (inChain && SEASON_FORMATS.includes(f)) return "season";
    if (f === "MOVIE") return "movie";
    if (f === "OVA") return "ova";
    if (f === "SPECIAL") return "special";
    return "other";
  }

  function buildFranchise(mediaById, anchorId) {
    const leftover = missingIds(mediaById, anchorId);
    if (leftover.size) throw new Error("graphe incomplet: " + [...leftover].join(","));
    const chain = chainIds(mediaById, anchorId);
    const bonus = new Set();
    for (const mid of chain) {
      for (const t of relTargets(mediaById[mid], BONUS_RELS)) {
        if (!chain.has(t) && !EXCLUDED_FORMATS.includes(mediaById[t].format || "")) bonus.add(t);
      }
    }
    const sortkey = (mid) => [dateKey(mediaById[mid]), mid];
    const cmp = (a, b) => { const [d1, i1] = sortkey(a), [d2, i2] = sortkey(b); return d1 - d2 || i1 - i2; };
    const chainSorted = [...chain].sort(cmp).filter((m) => !EXCLUDED_FORMATS.includes(mediaById[m].format || ""));
    const bonusSorted = [...bonus].sort(cmp);

    const entries = [];
    let seasonNum = 0, order = 0;
    for (const mid of chainSorted) {
      order += 1;
      const kind = kindOf(mediaById[mid], true);
      if (kind === "season") seasonNum += 1;
      entries.push({ source_id: mid, in_main_chain: true, kind,
        season_number: kind === "season" ? seasonNum : null, sort_order: order });
    }
    for (const mid of bonusSorted) {
      order += 1;
      entries.push({ source_id: mid, in_main_chain: false, kind: kindOf(mediaById[mid], false),
        season_number: null, sort_order: order });
    }
    return { root_id: chainSorted.length ? chainSorted[0] : anchorId, entries };
  }

  // ── Réseau ─────────────────────────────────────────────────────
  const GQL_URL = "https://graphql.anilist.co";
  const MEDIA_FIELDS = `
    id idMal type format status episodes volumes chapters duration averageScore genres
    description(asHtml: false)
    title { romaji english native }
    startDate { year month day } endDate { year month day }
    coverImage { large color } bannerImage
    nextAiringEpisode { episode airingAt }
    relations { edges { relationType node { id type format } } }`;
  // La recherche est bornée par type (on cherche « des animes » ou « des mangas »),
  // le batch ne l'est PAS : les ids AniList sont uniques entre ANIME et MANGA
  // (Media(id:30642, type:ANIME) -> Not Found), donc un
  // même appel rafraîchit les deux et fetchFranchiseLive marche pour les deux
  // sans changer de signature.
  const SEARCH_QUERY = (type) =>
    `query($q:String){Page(page:1,perPage:12){media(search:$q,type:${type},isAdult:false,sort:SEARCH_MATCH){${MEDIA_FIELDS}}}}`;
  const BATCH_QUERY = `query($ids:[Int]){Page(page:1,perPage:25){media(id_in:$ids){${MEDIA_FIELDS}}}}`;

  // File d'attente : 1 requête / 700 ms mini, retry x2 sur 429 (Retry-After).
  // 403 et 5xx sont relancés aussi, avec une attente courte et croissante :
  // AniList les renvoie par vagues (cinq jours de 403 d'affilée côté sync en
  // septembre 2026), et une recherche ne doit pas échouer sur un hoquet. Pas de
  // User-Agent ici : un navigateur n'a pas le droit de le fixer (en-tête
  // interdit) : c'est le sync Python qui s'en charge.
  const RETRY_STATUSES = [403, 500, 502, 503, 504];
  let lastCall = 0;
  let queue = Promise.resolve();
  // `still` : relu quand vient le tour de la requête, pour ne pas envoyer ce que plus
  // personne n'attend.
  function gql(query, variables, still) {
    const run = async () => {
      if (still && !still()) throw new Error("AniList: recherche remplacée");
      let lastStatus = null;
      for (let attempt = 0; attempt < 3; attempt++) {
        const wait = Math.max(0, lastCall + 700 - Date.now());
        if (wait) await new Promise((r) => setTimeout(r, wait));
        lastCall = Date.now();
        const resp = await fetch(GQL_URL, {
          method: "POST",
          headers: { "Content-Type": "application/json", "Accept": "application/json" },
          body: JSON.stringify({ query, variables }),
          // Une réponse qui ne vient jamais fermerait la file à toutes les suivantes.
          signal: typeof AbortSignal !== "undefined" && AbortSignal.timeout ? AbortSignal.timeout(20000) : undefined,
        });
        lastStatus = resp.status;
        if (resp.status === 429) {
          const retryAfter = Number(resp.headers.get("Retry-After")) || 2;
          await new Promise((r) => setTimeout(r, retryAfter * 1000));
          continue;
        }
        if (RETRY_STATUSES.includes(resp.status) && attempt < 2) {
          await new Promise((r) => setTimeout(r, 1500 * (attempt + 1)));
          continue;
        }
        if (!resp.ok) throw new Error("AniList " + resp.status);
        const json = await resp.json();
        if (json.errors && json.errors.length) throw new Error("AniList: " + json.errors[0].message);
        return json.data;
      }
      throw new Error("AniList " + (lastStatus || "429") + " persistant");
    };
    const p = queue.then(run, run);
    queue = p.catch(() => {});
    return p;
  }

  const searchCache = new Map(), wanted = {};   // wanted : la dernière recherche demandée, par type
  async function search(q, type) {
    const key = type + ":" + q.trim().toLowerCase();
    wanted[type] = key;
    if (searchCache.has(key)) return searchCache.get(key);
    const data = await gql(SEARCH_QUERY(type), { q }, () => wanted[type] === key);
    // Un clip musical n'a rien à suivre : la fiche l'écarterait, et s'ajouterait vide.
    const results = ((data.Page && data.Page.media) || []).filter((m) => !EXCLUDED_FORMATS.includes(m.format || ""));
    searchCache.set(key, results);
    return results;
  }
  async function searchAnime(q) { return search(q, "ANIME"); }
  async function searchManga(q) { return search(q, "MANGA"); }

  async function fetchMediaBatch(ids) {
    const out = {};
    for (let i = 0; i < ids.length; i += 25) {
      const data = await gql(BATCH_QUERY, { ids: ids.slice(i, i + 25) });
      for (const m of (data.Page && data.Page.media) || []) out[m.id] = m;
    }
    return out;
  }

  function pruneDanglingEdges(mediaById) {
    for (const m of Object.values(mediaById)) {
      const edges = m.relations && m.relations.edges;
      if (!edges) continue;
      m.relations.edges = edges.filter((edge) => {
        const target = mediaById[(edge.node || {}).id];
        // Seuls les médias disparus partent : « OTHER » n'est écrit que par
        // fetchFranchiseLive, AniList ne connaît que ANIME et MANGA. Filtrer sur
        // ANIME réduirait une licence de mangas à son premier titre.
        return !target || target.type !== "OTHER";
      });
    }
    return mediaById;
  }

  const franchiseCache = new Map();
  async function fetchFranchiseLive(anchorId) {
    if (franchiseCache.has(anchorId)) return franchiseCache.get(anchorId);
    const mediaById = await fetchMediaBatch([anchorId]);
    if (!mediaById[anchorId]) throw new Error("AniList: fiche " + anchorId + " introuvable");
    for (let hop = 0; hop < 30; hop++) {   // une saison par saut au pire ; jumeau dans anime_tracker_sync.py
      const missing = [...missingIds(mediaById, anchorId)];
      if (!missing.length) break;
      const fetched = await fetchMediaBatch(missing);
      // Un id peut disparaître d'AniList : on le neutralise pour ne pas boucler.
      for (const mid of missing) if (!fetched[mid]) fetched[mid] = { id: mid, type: "OTHER" };
      Object.assign(mediaById, fetched);
    }
    pruneDanglingEdges(mediaById);
    const built = buildFranchise(mediaById, anchorId);
    const result = { built, mediaById };
    franchiseCache.set(anchorId, result);
    return result;
  }

  // ── Mapping vers les lignes media_* ────────────────────────────
  // La colonne start_date est une DATE : un mois ou un jour inconnu y est
  // complété par 1 (« 2027 » devient 2027-01-01). fuzzyPrecision() dit ce qui
  // était vraiment connu, pour ne pas afficher la date complétée comme exacte.
  // Jumeau Python : pipelines/anime_tracker_sync.py::fuzzy_precision.
  function fuzzyDate(d) {
    if (!d || !d.year) return null;
    const p2 = (n) => String(n || 1).padStart(2, "0");
    return `${d.year}-${p2(d.month)}-${p2(d.day)}`;
  }

  function fuzzyPrecision(d) {
    if (!d || !d.year) return null;
    if (!d.month) return "year";
    if (!d.day) return "month";
    return "day";
  }

  function stripSynopsis(html) {
    if (!html) return null;
    return html.replace(/<br\s*\/?>/gi, "\n").replace(/<[^>]+>/g, "").trim().slice(0, 2000) || null;
  }

  function toFranchiseRow(built, mediaById) {
    const root = mediaById[built.root_id];
    return {
      media_type: root.type === "MANGA" ? "manga" : "anime",
      source: "anilist",
      source_root_id: built.root_id,
      title_romaji: (root.title && root.title.romaji) || null,
      title_english: (root.title && root.title.english) || null,
      title_native: (root.title && root.title.native) || null,
      synopsis: stripSynopsis(root.description),
      genres: root.genres || [],
      cover_url: (root.coverImage && root.coverImage.large) || null,
      banner_url: root.bannerImage || null,
    };
  }

  function toEntryRows(built, mediaById) {
    return built.entries.map((e) => {
      const m = mediaById[e.source_id];
      const releasing = m.status === "RELEASING" && m.nextAiringEpisode;
      return {
        source: "anilist",
        source_id: e.source_id,
        in_main_chain: e.in_main_chain,
        kind: e.kind,
        season_number: e.season_number,
        title_romaji: (m.title && m.title.romaji) || null,
        title_english: (m.title && m.title.english) || null,
        title_native: (m.title && m.title.native) || null,
        format: m.format || null,
        airing_status: m.status || null,
        // Un manga se compte en TOMES. `chapters` n'est jamais un repli : 224
        // chapitres à la place de 29 tomes rendrait le compteur ininterprétable
        // pour quelqu'un qui achète des volumes reliés.
        episodes_total: m.type === "MANGA"
          ? (m.volumes != null ? m.volumes : null)
          : (m.episodes != null ? m.episodes : (m.format === "MOVIE" ? 1 : null)),
        // Durée d'UN épisode (ou du film). Alimente le filtrage par budget de
        // pickTonight(). null si AniList ne la connaît pas, jamais 0, qui ferait
        // passer l'entrée pour instantanée.
        runtime_minutes: m.duration != null ? m.duration : null,
        start_date: fuzzyDate(m.startDate),
        end_date: fuzzyDate(m.endDate),
        next_episode_number: releasing ? m.nextAiringEpisode.episode : null,
        next_episode_airing_at: releasing && m.nextAiringEpisode.airingAt ? new Date(m.nextAiringEpisode.airingAt * 1000).toISOString() : null,
        cover_url: (m.coverImage && m.coverImage.large) || null,
        sort_order: e.sort_order,
        updated_at: new Date().toISOString(),
      };
    });
  }

  // ── « Regarder » : liens de diffusion, à la demande ────────────
  // Le prochain épisode chez le diffuseur, sinon la page de la série. AniList
  // expose streamingEpisodes (un lien par épisode, titre « Episode 9 - … ») et
  // externalLinks (type STREAMING : la page de la série par service). Rien
  // n'est stocké en base : le front les demande quand il en a besoin, en un
  // seul appel groupé, et les garde 24 h dans le navigateur.
  //
  // Services joignables depuis la France, dans l'ordre de préférence. Les
  // autres (Hulu, Hoopla, plateformes asiatiques…) sont géo-bloqués : mieux
  // vaut pas de bouton qu'un lien vers « indisponible dans votre pays ».
  const FR_STREAMING = ["crunchyroll", "adn", "animation digital network", "netflix",
    "disney plus", "disney+", "amazon prime video", "prime video", "max"];
  function siteRank(site) { return FR_STREAMING.indexOf(String(site || "").trim().toLowerCase()); }

  // Contenu tiers : seuls http et https passent (ni javascript:, ni data:).
  function safeUrl(u) {
    try {
      const x = new URL(String(u));
      return x.protocol === "https:" || x.protocol === "http:" ? x.href : null;
    } catch (_) { return null; }
  }

  const EP_RE = /\b(?:episode|ep)\.?\s*(\d+)/i;

  // Lien pour l'épisode `episode` d'une fiche AniList (forme brute de l'API ou
  // forme réduite du cache, mêmes champs). null si aucun service joignable.
  function pickStreamingLink(media, episode) {
    if (!media) return null;
    for (const s of media.streamingEpisodes || []) {
      if (!s || siteRank(s.site) < 0) continue;
      const m = EP_RE.exec(String(s.title || ""));
      if (!m || Number(m[1]) !== episode) continue;
      const url = safeUrl(s.url);
      if (url) return { url, site: String(s.site), episode };
    }
    const links = (media.externalLinks || [])
      .filter((l) => l && l.type === "STREAMING" && !l.isDisabled && siteRank(l.site) >= 0 && safeUrl(l.url))
      .sort((a, b) => siteRank(a.site) - siteRank(b.site));
    return links.length ? { url: safeUrl(links[0].url), site: String(links[0].site), episode: null } : null;
  }

  // Forme réduite gardée en cache : services joignables seulement, champs
  // utiles seulement (One Piece liste 69 épisodes, presque tous hors sujet).
  function compactStreaming(media) {
    return {
      streamingEpisodes: (media.streamingEpisodes || [])
        .filter((s) => s && siteRank(s.site) >= 0 && EP_RE.test(String(s.title || "")) && safeUrl(s.url))
        .map((s) => ({ title: String(s.title).slice(0, 40), url: s.url, site: s.site })),
      externalLinks: (media.externalLinks || [])
        .filter((l) => l && l.type === "STREAMING" && !l.isDisabled && siteRank(l.site) >= 0 && safeUrl(l.url))
        .map((l) => ({ url: l.url, site: l.site, type: "STREAMING" })),
    };
  }

  const STREAM_QUERY = "query($ids:[Int]){Page(page:1,perPage:25){media(id_in:$ids){"
    + "id streamingEpisodes{title url site} externalLinks{url site type isDisabled}}}}";
  const WATCH_KEY = "mdt.watch.anilist.v1";
  const WATCH_TTL_MS = 24 * 3600 * 1000;       // au-delà, on redemande
  const WATCH_KEEP_MS = 90 * WATCH_TTL_MS;     // au-delà, on oublie

  function readWatchCache() {
    try { return JSON.parse(localStorage.getItem(WATCH_KEY) || "{}") || {}; } catch (_) { return {}; }
  }
  function writeWatchCache(c) {
    try { localStorage.setItem(WATCH_KEY, JSON.stringify(c)); } catch (_) { /* quota, mode privé */ }
  }

  // Les derniers liens connus, même anciens : de quoi montrer le bouton tout de
  // suite, le temps de redemander, ou quand AniList ne répond pas.
  function knownStreaming(ids) {
    const cache = readWatchCache(), out = {};
    for (const id of ids || []) if (cache[id]) out[id] = cache[id].media;
    return out;
  }

  // { [id]: forme réduite } pour les ids demandés. Une fiche sans service
  // joignable est mise en cache aussi (vide) : on ne la redemande pas à chaque
  // rendu. Échec réseau : les derniers liens connus, sans rien mettre en cache.
  async function fetchStreamingInfo(ids) {
    const now = Date.now();
    const cache = readWatchCache();
    const out = {};
    const missing = [];
    for (const id of [...new Set((ids || []).map(Number).filter(Number.isFinite))]) {
      const hit = cache[id];
      if (hit && now - hit.at < WATCH_TTL_MS) out[id] = hit.media;
      else missing.push(id);
    }
    if (!missing.length) return out;
    const fresh = {};
    try {
      for (let i = 0; i < missing.length; i += 25) {
        const data = await gql(STREAM_QUERY, { ids: missing.slice(i, i + 25) });
        for (const m of (data.Page && data.Page.media) || []) fresh[m.id] = compactStreaming(m);
      }
    } catch (_) {
      return Object.assign(knownStreaming(missing), out);
    }
    for (const id of Object.keys(cache)) if (now - cache[id].at >= WATCH_KEEP_MS) delete cache[id];
    for (const id of missing) {
      const media = fresh[id] || { streamingEpisodes: [], externalLinks: [] };
      cache[id] = { at: now, media };
      out[id] = media;
    }
    writeWatchCache(cache);
    return out;
  }

  const api = { chainIds, missingIds, buildFranchise, gql, searchAnime, searchManga,
    fetchFranchiseLive, pruneDanglingEdges, fuzzyDate, fuzzyPrecision, toFranchiseRow, toEntryRows,
    pickStreamingLink, compactStreaming, knownStreaming, fetchStreamingInfo, safeUrl };
  if (typeof window !== "undefined") window.anilist = Object.assign(window.anilist || {}, api);
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})();
