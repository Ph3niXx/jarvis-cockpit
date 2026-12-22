// cockpit/lib/games-view.js
// Logique de présentation pure de l'onglet Gaming : constitution de la
// bibliothèque, statuts déclarés, tri, recherche locale, suggestions de tri,
// rail « À venir », dates de sortie en français, relevé Steam le plus récent.
// Script classique compatible Babel standalone : expose window.gamesView.
// Guard module.exports => testable sous node (tests/test_games_view.mjs).
//
// CONTRAINTE : aucune dépendance au DOM, à React ou à window.GAMING_PERSO_DATA.
(function () {
  const STATUS_LABELS = {
    wishlist: "Envie",
    playing: "En cours",
    finished: "Fini",
    dropped: "Lâché",
    unqualified: "Non qualifié",
  };

  // `game_titles` porte DEUX populations : les jeux de l'utilisateur (un
  // steam_appid, ou une ligne game_progress qu'il a créée) et les titres
  // frères remontés des collections par le pipeline — 357 sur 451 au
  // 2026-08-13. Afficher les seconds rendrait l'onglet illisible.
  function buildLibrary(titles, progressRows, snapshotRows) {
    const progByTitle = new Map((progressRows || []).map((p) => [p.title_id, p]));
    const snapByAppid = new Map((snapshotRows || []).map((s) => [s.appid, s]));
    const out = [];
    for (const t of titles || []) {
      const prog = progByTitle.get(t.id) || null;
      if (t.steam_appid == null && !prog) continue;
      const snap = t.steam_appid != null ? snapByAppid.get(t.steam_appid) : null;
      out.push({
        t,
        prog,
        franchiseId: t.franchise_id,
        minutes: (snap && snap.playtime_forever_minutes) || 0,
        minutes2w: (snap && snap.playtime_2weeks_minutes) || 0,
      });
    }
    return out;
  }

  // Le statut est DECLARE, jamais deduit. 112 h sur un jeu ne disent pas
  // s'il est fini ou lâché — aucune API ne le sait, seul l'utilisateur.
  function statusOf(card) {
    return (card && card.prog && card.prog.status) || "unqualified";
  }

  function ratingOf(card) {
    return (card && card.prog && card.prog.rating != null) ? card.prog.rating : null;
  }

  function sortLibrary(cards, mode) {
    const list = (cards || []).slice();
    const byName = (a, b) => String(a.t.name || "").localeCompare(String(b.t.name || ""), "fr");
    if (mode === "name") return list.sort(byName);
    if (mode === "rating") {
      return list.sort((a, b) => {
        const ra = ratingOf(a), rb = ratingOf(b);
        if (ra == null && rb == null) return byName(a, b);
        if (ra == null) return 1;
        if (rb == null) return -1;
        return rb - ra;
      });
    }
    if (mode === "recent") return list.sort((a, b) => b.minutes2w - a.minutes2w || byName(a, b));
    return list.sort((a, b) => b.minutes - a.minutes || byName(a, b));
  }

  function normalize(s) {
    // ̀-ͯ = diacritiques combinants : « Pokémon » et « Pokemon »
    // doivent matcher. Notation echappee volontaire — les caracteres litteraux
    // ne survivent pas toujours a un copier-coller.
    return String(s == null ? "" : s).normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
  }

  function matchesQuery(card, q) {
    const n = normalize(q).trim();
    if (!n) return true;
    return normalize(card && card.t && card.t.name).includes(n);
  }

  // Ou l'utilisateur POSSEDE le jeu, jamais ou le jeu existe.
  // `game_titles.platforms` (IGDB) liste les plateformes de SORTIE : s'en
  // servir classerait sous « Switch » les 19 jeux possedes sur Steam qui
  // sortent aussi sur Switch — une reponse a une question que personne ne
  // pose. La declaration de l'utilisateur en fiche fait foi ; l'appartenance
  // Steam sert de repli, ce qui classe 86 jeux sans aucune saisie.
  function platformOf(card) {
    const declared = card && card.prog && card.prog.platform;
    if (declared) return declared;
    if (card && card.t && card.t.steam_appid != null) return "PC";
    return null;
  }

  // Un jeu non classe ne ressort sous aucune plateforme : mieux vaut absent
  // que range au mauvais endroit.
  function filterByPlatform(cards, platforms) {
    if (!platforms || !platforms.length) return (cards || []).slice();
    const set = new Set(platforms);
    return (cards || []).filter((c) => set.has(platformOf(c)));
  }

  function filterByStatus(cards, statuses) {
    if (!statuses || !statuses.length) return (cards || []).slice();
    const set = new Set(statuses);
    return (cards || []).filter((c) => set.has(statusOf(c)));
  }

  // Libellés hérités. Jusqu'au 2026-08-19 les deux producteurs (le pipeline
  // et announcedRows ci-dessous) écrivaient le type d'événement DANS `title` :
  // « À venir : Silksong ». Les lignes en base ont été reprises et les deux
  // producteurs corrigés, mais un client qui n'a pas encore rechargé son JS
  // peut encore en écrire une — d'où ce filet, gardé côté lecture.
  //
  // Il retire les quatre libellés CONNUS et eux seuls. Le `^[^:]+ : ` générique
  // d'avant amputait « Persona 5 : Royal » en « Royal » : un nom de jeu a tout
  // à fait le droit de contenir un deux-points.
  const EVENT_LABEL = /^(À venir|Date annoncée|Sorti|Annulé) : /;
  function stripEventLabel(title) {
    return String(title || "").replace(EVENT_LABEL, "");
  }

  // ── Dates : calendrier UTC, précision IGDB, français ─────────
  //
  // IGDB encode une date approximative par UN jour, relevé en base le
  // 2026-11-24 : « Mar 2016 » -> 2016-03-01 (premier jour du mois),
  // « Q1 2023 » -> 2023-03-31 (dernier jour du trimestre), « 2026 » ->
  // 2026-12-31 (ou le 1er janvier quand seule first_release_date est connue,
  // cf. igdb_map.py::_earliest_release). Lire ce jour comme une date exacte
  // afficherait « 31 déc. 2026 » pour un jeu annoncé « 2026 », et sortirait du
  // rail le 2 mars un jeu prévu « mars ». Tout est calculé en dates ISO
  // (AAAA-MM-JJ) et en UTC, comme le pipeline : aucune dépendance au fuseau
  // ni à l'ICU du moteur (les noms de mois sont écrits ici).
  const MONTHS_SHORT = ["janv.", "févr.", "mars", "avr.", "mai", "juin",
                        "juil.", "août", "sept.", "oct.", "nov.", "déc."];
  const MONTHS_LONG = ["janvier", "février", "mars", "avril", "mai", "juin",
                       "juillet", "août", "septembre", "octobre", "novembre", "décembre"];

  function parseIso(value) {
    const m = String(value == null ? "" : value).match(/^(\d{4})-(\d{2})-(\d{2})/);
    return m ? { y: +m[1], m: +m[2], d: +m[3] } : null;
  }
  function isoOf(y, m, d) {
    return `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
  }
  function lastDayOfMonth(y, m) {
    return new Date(Date.UTC(y, m, 0)).getUTCDate();
  }
  function addDays(iso, n) {
    const p = parseIso(iso);
    if (!p) return null;
    return new Date(Date.UTC(p.y, p.m - 1, p.d + n)).toISOString().slice(0, 10);
  }
  // Jours calendaires de a à b (b - a). null si l'une des deux manque :
  // « on ne sait pas » ne doit jamais se confondre avec « 0 jour ».
  function daysBetween(a, b) {
    const pa = parseIso(a), pb = parseIso(b);
    if (!pa || !pb) return null;
    return Math.round((Date.UTC(pb.y, pb.m - 1, pb.d) - Date.UTC(pa.y, pa.m - 1, pa.d)) / 86400000);
  }
  // « 1er » : seul le premier du mois prend l'ordinal en français.
  function dayFr(d) { return d === 1 ? "1er" : String(d); }

  // Dernier jour de la période annoncée : le jour même, la fin du mois, du
  // trimestre ou de l'année. Un jeu annoncé « mars » est à venir jusqu'au
  // 31 mars inclus. « tbd » ou pas de date : null, rien à comparer.
  function releasePeriodEnd(date, precision) {
    const p = parseIso(date);
    if (!p || precision === "tbd") return null;
    if (precision === "year") return isoOf(p.y, 12, 31);
    if (precision === "quarter") {
      const qm = Math.ceil(p.m / 3) * 3;
      return isoOf(p.y, qm, lastDayOfMonth(p.y, qm));
    }
    if (precision === "month") return isoOf(p.y, p.m, lastDayOfMonth(p.y, p.m));
    return isoOf(p.y, p.m, p.d);
  }

  // « 17 sept. 2026 », « mars 2027 », « T1 2027 », « 2027 » : la date telle
  // qu'elle est connue, ni plus ni moins. Remplace release_human, le libellé
  // anglais d'IGDB (« Sep 17, 2026 »). null quand la date est inconnue.
  function formatRelease(date, precision) {
    const p = parseIso(date);
    if (!p || precision === "tbd") return null;
    if (precision === "year") return String(p.y);
    if (precision === "quarter") return `T${Math.ceil(p.m / 3)} ${p.y}`;
    if (precision === "month") return `${MONTHS_LONG[p.m - 1]} ${p.y}`;
    return `${dayFr(p.d)} ${MONTHS_SHORT[p.m - 1]} ${p.y}`;
  }

  // « aujourd'hui », « demain », « dans 12 jours » : seulement quand le JOUR
  // est connu, et pas au-delà de deux mois (plus loin, la date parle mieux
  // qu'un compte). Un jeu annoncé « mars 2027 » n'a pas de compte à rebours.
  const COUNTDOWN_MAX_DAYS = 60;
  function releaseCountdown(date, precision, today) {
    if (precision !== "day") return null;
    const n = daysBetween(today, date);
    if (n == null || n < 0 || n > COUNTDOWN_MAX_DAYS) return null;
    if (n === 0) return "aujourd'hui";
    if (n === 1) return "demain";
    return `dans ${n} jours`;
  }

  // ── Relevé Steam ─────────────────────────────────────────────
  //
  // Le relevé le plus récent, quel que soit son jour. Le cron Steam prévu à
  // 05:30 UTC passe en pratique entre 13 h et 16 h UTC (novembre 2026) : lire
  // « le relevé du jour » vidait l'onglet chaque matin. Filet côté client : si
  // des lignes de plusieurs jours arrivent, seules celles du dernier comptent.
  function latestSnapshot(rows) {
    let date = null;
    for (const r of rows || []) {
      if (r && r.snapshot_date && (!date || String(r.snapshot_date) > date)) date = String(r.snapshot_date);
    }
    if (!date) return { date: null, rows: (rows || []).slice() };
    return { date, rows: (rows || []).filter((r) => r && String(r.snapshot_date) === date) };
  }

  // « relevé du jour », « relevé d'hier », « relevé du 20 nov. » : l'âge des
  // chiffres Steam affichés, dit sans jargon.
  function snapshotLabel(date, today) {
    const n = daysBetween(date, today);
    if (n == null) return null;
    if (n <= 0) return "relevé du jour";
    if (n === 1) return "relevé d'hier";
    const p = parseIso(date), t = parseIso(today);
    return `relevé du ${dayFr(p.d)} ${MONTHS_SHORT[p.m - 1]}${p.y !== t.y ? " " + p.y : ""}`;
  }

  // Début de la fenêtre de lecture des stats quotidiennes : tout le cumul
  // annuel ET les `days` derniers jours du graphique, quel que soit le jour de
  // l'année. Une limite en nombre de lignes (180 jusqu'au 2026-11-24) tronquait
  // le cumul annuel dès que l'historique dépassait 180 jours : 222 jours en
  // base ce jour-là, soit 42 jours d'avril et mai ignorés par « Heures de jeu ».
  function statsWindowStart(today, days) {
    const t = parseIso(today);
    if (!t) return null;
    const jan1 = isoOf(t.y, 1, 1);
    const back = addDays(today, -((days || 90) - 1));
    return back < jan1 ? back : jan1;
  }

  // Le rail affiche des JEUX, pas des libellés d'événement : « Silksong »
  // et non « À venir : Silksong ». En sortent : les acquittés, les annulations
  // (une nouvelle, pas une sortie à venir : le Brief la porte), les titres à
  // statut terminal (annulé, retiré, serveurs fermés) et les licences qu'on ne
  // suit plus. Avec `today` (AAAA-MM-JJ, facultatif) en sortent aussi les jeux
  // dont la période annoncée est passée : au 2026-11-21, 3 cartes sur 6 étaient
  // fausses (deux jeux sortis, un jeu annulé d'une licence plus suivie).
  //
  // Un titre n'apparaît qu'une fois même s'il porte plusieurs événements non
  // acquittés (« annoncé » puis « daté ») : `eventIds` les liste tous, pour que
  // « vu » les acquitte d'un coup.
  //
  // La date du TITRE prime sur celle de l'événement : event_date est figée à
  // l'insertion, alors que le pipeline rafraîchit la date du titre chaque nuit.
  function buildUpcoming(releases, titlesById, franchisesById, today) {
    const byKey = new Map();
    for (const r of releases || []) {
      if (!r || r.acknowledged || r.event_type === "cancelled") continue;
      const t = (titlesById || {})[r.title_id] || null;
      const f = (franchisesById || {})[r.franchise_id] || null;
      if (f && f.watched === false) continue;
      if (t && TERMINAL_STATUS.indexOf(t.igdb_status) !== -1) continue;
      const titleDated = !!(t && t.first_release_date);
      const date = (titleDated ? t.first_release_date : r.event_date) || null;
      const precision = titleDated ? (t.release_precision || null) : null;
      if (today) {
        const end = releasePeriodEnd(date, precision);
        if (end && end < String(today)) continue;
      }
      const key = r.title_id != null ? "t:" + r.title_id : "e:" + r.id;
      const known = byKey.get(key);
      if (known) { known.eventIds.push(r.id); continue; }
      byKey.set(key, {
        id: r.id,
        eventIds: [r.id],
        eventType: r.event_type || null,
        titleId: r.title_id,
        franchiseId: r.franchise_id,
        name: (t && t.name) || stripEventLabel(r.title),
        licence: (f && f.name) || null,
        date,
        when: formatRelease(date, precision) || (t && t.release_human) || null,
        countdown: today ? releaseCountdown(date, precision, today) : null,
        precision,
        hypes: (t && t.hypes) || 0,
        cover: (t && t.cover_url) || null,
        // Fin de la période annoncée : « 24 nov. » passe avant « novembre »,
        // qui passe avant « T4 » et « 2026 ». Une date « tbd » trie sans date.
        sortKey: releasePeriodEnd(date, precision),
      });
    }
    const items = Array.from(byKey.values());
    // Daté d'abord, du plus proche au plus lointain ; sans date ensuite,
    // le plus attendu en tête.
    return items.sort((a, b) => {
      if (a.sortKey && b.sortKey) return a.sortKey < b.sortKey ? -1 : (a.sortKey > b.sortKey ? 1 : 0);
      if (a.sortKey) return -1;
      if (b.sortKey) return 1;
      return b.hypes - a.hypes;
    });
  }

  // ── Boucle « À venir » à l'ajout ─────────────────────────────
  //
  // Le pipeline ne parcourt les collections qu'à 08:30 UTC : jusqu'au sync
  // suivant, une licence qu'on vient de suivre n'a aucun événement et le rail
  // reste vide. Constaté le 2026-08-14 — jeu ajouté, prochaine sortie de la
  // licence invisible jusqu'au lendemain. Le front refait donc ici, pour la
  // seule licence concernée, ce que la phase B fera pour toutes cette nuit.
  //
  // Ces trois fonctions RÉPLIQUENT pipelines/igdb_map.py (is_upcoming,
  // to_title_row, upcoming_events). Deux implémentations parce que les deux
  // écrivent dans game_titles et game_releases. Les cas de test sont les mêmes
  // des deux côtés (tests/test_igdb_map.py, tests/test_games_view.mjs) :
  // toucher l'une sans l'autre les fait diverger en silence.
  const TERMINAL_STATUS = ["cancelled", "delisted", "offline"];
  const UPCOMING_MIN_HYPES = 20;

  // La DATE fait foi, pas `status` : IGDB laisse status à NULL sur la majorité
  // de son catalogue, y compris les jeux à venir, et le mapping retombe alors
  // sur « released ». status ne sert qu'à écarter les impasses (annulé, retiré,
  // serveurs fermés). Sans date, `hypes` sépare les annonces sans calendrier
  // des vieilles fiches mortes.
  function isUpcoming(row, today) {
    if (TERMINAL_STATUS.indexOf(row && row.igdb_status) !== -1) return false;
    const date = row && row.first_release_date;
    if (date) return String(date) > String(today);
    return ((row && row.hypes) || 0) >= UPCOMING_MIN_HYPES;
  }

  // Un résultat de l'Edge Function -> une ligne game_titles. Mêmes colonnes que
  // to_title_row() côté pipeline : le front écrit dans la même table, un run
  // ultérieur doit pouvoir écraser la ligne sans rien perdre ni rien changer.
  function titleRow(g, franchiseId) {
    return {
      franchise_id: franchiseId,
      igdb_id: g.id,
      name: g.name,
      slug: g.slug || null,
      summary: g.summary || null,
      cover_url: g.cover_url || null,
      genres: g.genres || [],
      platforms: g.platforms || [],
      igdb_status: g.igdb_status || null,
      first_release_date: g.first_release_date || null,
      release_human: g.release_human || null,
      release_precision: g.release_precision || null,
      hypes: g.hypes == null ? null : g.hypes,
    };
  }

  // Les lignes game_releases des titres pas encore sortis. `announced` et le
  // libellé « À venir : » sont ceux du pipeline : l'unicité (title_id,
  // event_type) fait que le sync de la nuit retombe sur la même ligne au lieu
  // d'en créer une seconde — et qu'un événement déjà acquitté ne ressuscite pas.
  function announcedRows(savedTitles, today) {
    return (savedTitles || [])
      .filter((t) => t && t.id && t.franchise_id && isUpcoming(t, today))
      .map((t) => ({
        franchise_id: t.franchise_id,
        title_id: t.id,
        event_type: "announced",
        title: t.name || "#" + t.igdb_id,
        event_date: t.first_release_date || null,
      }));
  }

  // Fusion par id pour l'état local du panel : un upsert renvoie aussi bien des
  // lignes inédites que des lignes déjà présentes. Concaténer créerait des
  // doublons dans la bibliothèque et dans le rail.
  function mergeById(current, rows) {
    const byId = new Map((current || []).map((r) => [r.id, r]));
    for (const r of rows || []) {
      if (!r || r.id == null) continue;
      byId.set(r.id, Object.assign({}, byId.get(r.id) || {}, r));
    }
    return Array.from(byId.values());
  }

  function hoursLabel(minutes) {
    const m = minutes || 0;
    if (!m) return "jamais lancé";
    if (m < 60) return `${m} min`;
    return `${Math.round(m / 60)} h`;
  }

  function ttbLabel(minutes) {
    if (!minutes) return null;
    return `≈ ${Math.round(minutes / 60)} h pour finir`;
  }

  // Steam sait qu'un jeu a tourné ces 14 jours ; il ne sait pas ce que
  // l'utilisateur en pense. On propose, on n'écrit pas.
  function suggestPlaying(cards) {
    return (cards || []).filter((c) => c.minutes2w > 0 && statusOf(c) !== "playing");
  }

  // Durée « pour finir » exploitable, ou null. IGDB sert parfois des valeurs
  // aberrantes : un jeu multijoueur porte 90 395 min (« 1 507 h pour finir »).
  // Au-delà de 200 h, la durée ne mesure plus une partie.
  const TTB_MAX_MINUTES = 200 * 60;
  function ttbOf(card) {
    const v = card && card.t && card.t.time_to_beat_minutes;
    return (typeof v === "number" && v > 0 && v <= TTB_MAX_MINUTES) ? v : null;
  }

  // Les deux autres suggestions de tri, calculées depuis ce que la base sait
  // déjà, sur les seuls jeux sans statut. On propose, on n'écrit pas.
  //  - « Presque fini ? » : joué à 70 % au moins de la durée moyenne d'une
  //    partie (8 jeux au 2026-11-24).
  //  - « Lâché ? » : entre 1 et 10 h, pas relancé depuis deux semaines, et pas
  //    déjà « presque fini » : un jeu court bouclé en 6 h n'a pas été lâché
  //    (18 jeux au 2026-11-24, 32 sans cette exclusion).
  const ALMOST_DONE_RATIO = 0.7;
  const DROPPED_MIN_MINUTES = 60;
  const DROPPED_MAX_MINUTES = 600;
  function isAlmostDone(card) {
    const ttb = ttbOf(card);
    return ttb != null && (card.minutes || 0) >= ALMOST_DONE_RATIO * ttb;
  }
  function suggestAlmostDone(cards) {
    return (cards || []).filter((c) => statusOf(c) === "unqualified" && isAlmostDone(c));
  }
  function suggestDropped(cards) {
    return (cards || []).filter((c) => {
      if (statusOf(c) !== "unqualified" || (c.minutes2w || 0) > 0) return false;
      const m = c.minutes || 0;
      return m >= DROPPED_MIN_MINUTES && m <= DROPPED_MAX_MINUTES && !isAlmostDone(c);
    });
  }

  // Les trois suggestions dans l'ordre d'affichage, et leur question.
  const SUGGESTIONS = [
    { key: "playing", label: "En cours ?", hint: "Lancés ces deux dernières semaines, sans le statut En cours." },
    { key: "almost", label: "Presque fini ?", hint: "Joués à 70 % ou plus de la durée moyenne d'une partie, sans statut." },
    { key: "dropped", label: "Lâché ?", hint: "Entre 1 et 10 h de jeu, pas relancés depuis deux semaines, sans statut." },
  ];
  function suggestionCards(cards, kind) {
    if (kind === "playing") return suggestPlaying(cards);
    if (kind === "almost") return suggestAlmostDone(cards);
    if (kind === "dropped") return suggestDropped(cards);
    return [];
  }

  // « 12 h sur ≈ 15 h » : ce qui justifie la question « Presque fini ? ».
  function ttbProgressLabel(card) {
    const ttb = ttbOf(card);
    if (ttb == null || !(card.minutes > 0)) return null;
    return `${hoursLabel(card.minutes)} sur ≈ ${Math.max(1, Math.round(ttb / 60))} h`;
  }

  // Le temps de jeu n'est connu que pour Steam. Un jeu console n'a pas
  // « jamais été lancé » : on ne sait pas, donc on ne dit rien (un jeu marqué
  // Fini sur Switch affichait « Fini · jamais lancé »).
  function cardHoursLabel(card) {
    if (!(card && card.t && card.t.steam_appid != null)) return null;
    return hoursLabel(card.minutes);
  }

  const api = {
    STATUS_LABELS, buildLibrary, statusOf, ratingOf, sortLibrary,
    normalize, matchesQuery, filterByStatus, buildUpcoming, stripEventLabel,
    platformOf, filterByPlatform,
    isUpcoming, titleRow, announcedRows, mergeById,
    hoursLabel, ttbLabel, suggestPlaying,
    daysBetween, releasePeriodEnd, formatRelease, releaseCountdown,
    latestSnapshot, snapshotLabel, statsWindowStart,
    ttbOf, suggestAlmostDone, suggestDropped, SUGGESTIONS, suggestionCards,
    ttbProgressLabel, cardHoursLabel,
  };
  if (typeof window !== "undefined") window.gamesView = Object.assign(window.gamesView || {}, api);
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})();
