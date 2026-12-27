// cockpit/lib/games-view.js
// Logique de présentation pure de l'onglet Mes jeux : constitution de la
// bibliothèque, états déclarés, tri, recherche locale, file de « Classer »,
// liste « À venir », dates de sortie en français, relevé Steam le plus récent,
// heures par semaine, phrase d'en-tête, et file des écritures en cours.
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
    unqualified: "Non classé",
  };

  // `game_titles` porte DEUX populations : les jeux de l'utilisateur (un
  // steam_appid, ou une ligne game_progress qu'il a créée) et les titres
  // frères remontés des collections par le pipeline, bien plus nombreux.
  // Afficher les seconds rendrait l'onglet illisible.
  //
  // Un steam_appid sans ligne au relevé : soit un achat que le relevé n'a pas
  // encore vu (on garde), soit une envie importée de Steam dont l'état vient
  // d'être retiré. Le titre est alors plus ancien que le relevé, on l'écarte.
  //
  // `stats` (facultatif) : les jours relevés sur Steam. Un jour ne nomme que
  // son jeu principal, `lastDay` est donc la dernière partie CONNUE.
  function buildLibrary(titles, progressRows, snapshotRows, stats) {
    const progByTitle = new Map((progressRows || []).map((p) => [p.title_id, p]));
    const snapByAppid = new Map((snapshotRows || []).map((s) => [s.appid, s]));
    const readOn = latestSnapshot(snapshotRows).date;
    const lastByName = new Map();
    for (const d of playedDays(stats)) {
      if (d.top_game_name && !(lastByName.get(d.top_game_name) > d.stat_date)) lastByName.set(d.top_game_name, d.stat_date);
    }
    const out = [];
    for (const t of titles || []) {
      const prog = progByTitle.get(t.id) || null;
      const snap = t.steam_appid != null ? snapByAppid.get(t.steam_appid) : null;
      if (!prog && !snap && (t.steam_appid == null || (readOn && t.created_at && String(t.created_at).slice(0, 10) < readOn))) continue;
      out.push({
        t,
        prog,
        franchiseId: t.franchise_id,
        minutes: (snap && snap.playtime_forever_minutes) || 0,
        minutes2w: (snap && snap.playtime_2weeks_minutes) || 0,
        // Le relevé Steam contient-il ce jeu ? Une envie importée de Steam porte
        // un steam_appid sans être possédée : on ne dit pas « jamais lancé ».
        owned: !!snap,
        lastDay: (snap && lastByName.get(snap.name)) || null,
      });
    }
    return out;
  }

  // Le statut est DECLARE, jamais deduit. Cent heures sur un jeu ne disent pas
  // s'il est fini ou lâché : aucune API ne le sait, seul l'utilisateur.
  function statusOf(card) {
    return (card && card.prog && card.prog.status) || "unqualified";
  }

  function ratingOf(card) {
    return (card && card.prog && card.prog.rating != null) ? card.prog.rating : null;
  }

  // `today` (AAAA-MM-JJ) ne sert qu'à « À jouer ».
  function sortLibrary(cards, mode, today) {
    const list = (cards || []).slice();
    const byName = (a, b) => String(a.t.name || "").localeCompare(String(b.t.name || ""), "fr");
    if (mode === "name") return list.sort(byName);
    // Ce qui est en cours, puis les envies, la dernière en tête et celles qui ne
    // sont pas sorties après les autres, puis les jeux sans état par heures. Un jeu
    // fini ou lâché n'est plus à jouer, une envie annulée non plus : ils ferment la
    // marche.
    if (mode === "play") {
      const group = (c) => {
        const state = statusOf(c);
        return state === "playing" ? 0 : state === "wishlist" ? (isCancelled(c.t) ? 4 : isUnreleased(c.t, today) ? 2 : 1) : state === "unqualified" ? 3 : 4;
      };
      const wished = (c) => String((c.prog && c.prog.updated_at) || "").slice(0, 10);
      return sortLibrary(list, "recent").sort((a, b) => {
        const g = group(a);
        if (g !== group(b)) return g - group(b);
        if (g === 0) return 0;
        return (g > 2 ? b.minutes - a.minutes : wished(b).localeCompare(wished(a))) || byName(a, b);
      });
    }
    if (mode === "rating") {
      return list.sort((a, b) => {
        const ra = ratingOf(a), rb = ratingOf(b);
        if (ra == null && rb == null) return byName(a, b);
        if (ra == null) return 1;
        if (rb == null) return -1;
        return rb - ra;
      });
    }
    // Les minutes des 14 derniers jours, puis la dernière partie connue : sans
    // elle, « joué récemment » rendait l'ordre alphabétique après une pause.
    if (mode === "recent") {
      return list.sort((a, b) => b.minutes2w - a.minutes2w
        || String(b.lastDay || "").localeCompare(String(a.lastDay || "")) || byName(a, b));
    }
    return list.sort((a, b) => b.minutes - a.minutes || byName(a, b));
  }

  function normalize(s) {
    // ̀-ͯ = diacritiques combinants : « Pokémon » et « Pokemon »
    // doivent se trouver l'un l'autre.
    return String(s == null ? "" : s).normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
  }
  // Steam colle les marques aux noms : « LUNE ROUGE™ ».
  const unmarked = (s) => String(s == null ? "" : s).replace(/[™®©]/g, "");

  // La licence d'un jeu, si son titre ne la dit pas déjà. La base écrit la même
  // licence « Might & Magic » et « Might and Magic ».
  const spelled = (s) => normalize(unmarked(s)).replace(/&/g, " and ").replace(/[^\p{L}\p{N}]+/gu, " ").trim();
  function licenceBeside(name, licence) {
    return licence && !(" " + spelled(name) + " ").includes(" " + spelled(licence) + " ") ? licence : null;
  }

  // Chaque mot tapé doit être dans le titre, dans n'importe quel ordre. Un mot
  // long peut en enjamber deux (« rouevent » trouve « Roue-Vent »), et un numéro
  // s'écrire des deux façons (« 3 » trouve « III »).
  const ROMAN = { ii: "2", iii: "3", iv: "4", v: "5", vi: "6", vii: "7", viii: "8", ix: "9", x: "10", xi: "11", xii: "12", xiii: "13", xiv: "14", xv: "15", xvi: "16" };
  const numbered = (w) => ROMAN[w] || w;
  function nameMatches(name, q) {
    const title = spelled(name), glued = title.replace(/ /g, ""), words = title.split(" ").map(numbered);
    return spelled(q).split(" ").every((w) => title.includes(w) || (w.length > 4 && glued.includes(w)) || words.includes(numbered(w)));
  }
  const matchesQuery = (card, q) => nameMatches(card && card.t && card.t.name, q);

  // Les jeux du relevé Steam que la bibliothèque n'a pas. La synchronisation n'y
  // met que les jeux lancés : ce sont donc ceux qui ne l'ont jamais été, et de
  // rares programmes qu'IGDB ne connaît pas.
  function steamOnly(snapshotRows, cards) {
    const known = new Set((cards || []).map((c) => c.t.steam_appid));
    return latestSnapshot(snapshotRows).rows
      .filter((r) => r && r.name && !known.has(r.appid))
      .map((r) => ({ name: unmarked(r.name).trim(), minutes: Number(r.playtime_forever_minutes) || 0 }))
      .sort((a, b) => a.name.localeCompare(b.name, "fr"));
  }

  // Ou l'utilisateur POSSEDE le jeu, jamais ou le jeu existe.
  // `game_titles.platforms` (IGDB) liste les plateformes de SORTIE : s'en
  // servir classerait sous « Switch » des jeux possedes sur Steam qui sortent
  // aussi sur Switch, une reponse a une question que personne ne pose. La
  // declaration de l'utilisateur en fiche fait foi ; l'appartenance Steam sert
  // de repli, ce qui classe ses jeux Steam sans aucune saisie.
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

  // D'anciennes lignes portent le type d'événement dans leur titre (« À venir :
  // Silksong »). Seuls ces quatre libellés s'enlèvent : un nom de jeu peut contenir
  // un deux-points (« Persona 5 : Royal »).
  const EVENT_LABEL = /^(À venir|Date annoncée|Sorti|Annulé) : /;
  function stripEventLabel(title) {
    return String(title || "").replace(EVENT_LABEL, "");
  }

  // ── Dates : calendrier UTC, précision IGDB, français ─────────
  //
  // IGDB encode une date approximative par UN jour :
  // « Mar 2016 » -> 2016-03-01 (premier jour du mois),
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

  // Moins de trente jours : c'est la date à remarquer. Au mois près, c'est la fin
  // du mois qui compte ; un trimestre ou une année ne disent pas « bientôt ».
  function isNear(item, today) {
    if (item.precision !== "day" && item.precision !== "month") return false;
    const n = daysBetween(today, releasePeriodEnd(item.date, item.precision));
    return n != null && n >= 0 && n <= 30;
  }

  // Sûrement pas encore sorti : on ne peut qu'en avoir envie. Au moindre doute
  // (sorti aujourd'hui, ou « mars » quand mars a commencé), les quatre états
  // restent proposés. Sans date, un jeu d'À venir (`soon`) n'est pas sorti ; annulé,
  // il ne sortira pas.
  function isUnreleased(t, today, soon) {
    const p = parseIso(t && t.first_release_date), precision = t && t.release_precision;
    if (!p || precision === "tbd") return !!soon || isUpcoming(t, today);
    if (TERMINAL_STATUS.indexOf(t.igdb_status) !== -1) return !!soon;
    const month = precision === "year" ? 1 : precision === "quarter" ? Math.ceil(p.m / 3) * 3 - 2 : p.m;
    return isoOf(p.y, month, precision === "day" || !precision ? p.d : 1) > String(today);
  }

  // Quand sort un jeu d'À venir, en une ligne : « Sort aujourd'hui »,
  // « 27 déc., dans 5 jours », « Février 2027 », « Date inconnue », « Annulé ».
  const NO_DATE = "Date inconnue";
  const sentence = (s) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);
  const whole = (s) => s.replace(/ /g, "\u00a0");   // d'un seul tenant : la ligne se coupe avant ou après
  function releaseLine(item, today) {
    if (item.cancelled) return "Annulé";
    if (item.countdown === "aujourd'hui") return "Sort aujourd'hui";
    const when = item.precision === "day" ? shortDay(item.date, today) : sentence(item.when);
    return [when || NO_DATE, item.countdown].filter(Boolean).join(", ");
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

  // « 20 nov. », « 1er nov. », « 30 déc. 2025 » : l'année seulement quand ce
  // n'est pas celle d'aujourd'hui. Espaces insécables : une date ne se coupe pas.
  function shortDay(date, today) {
    const p = parseIso(date), t = parseIso(today);
    if (!p) return null;
    return `${dayFr(p.d)}\u00a0${MONTHS_SHORT[p.m - 1]}${t && p.y !== t.y ? "\u00a0" + p.y : ""}`;
  }

  // Début de la fenêtre de lecture des stats quotidiennes : tout le cumul
  // annuel ET les `days` derniers jours du graphique, quel que soit le jour de
  // l'année.
  function statsWindowStart(today, days) {
    const t = parseIso(today);
    if (!t) return null;
    const jan1 = isoOf(t.y, 1, 1);
    const back = addDays(today, -((days || 90) - 1));
    // Au lundi : une semaine lue en partie ferait une première barre trop courte.
    const from = back < jan1 ? back : jan1, p = parseIso(from);
    return addDays(from, -((new Date(Date.UTC(p.y, p.m - 1, p.d)).getUTCDay() + 6) % 7));
  }

  // ── Ce que Steam dit du temps de jeu ─────────────────────────
  const dayMinutes = (s) => Number(s && s.total_playtime_minutes) || 0;
  function playedDays(stats) {
    return (stats || []).filter((s) => s && s.stat_date && dayMinutes(s) > 0);
  }
  // Le dernier jour joué, avec son jeu principal. null si aucun.
  function lastPlayed(stats) {
    let last = null;
    for (const s of playedDays(stats)) if (!last || s.stat_date > last.stat_date) last = s;
    return last ? { date: last.stat_date, name: last.top_game_name || null, minutes: dayMinutes(last) } : null;
  }

  // La phrase sous le titre. Elle ne dit que ce que le relevé permet d'affirmer :
  // vieux de deux jours ou plus, il ne permet plus d'écrire « rien joué ».
  // `snapshot` : les lignes du dernier relevé ; `stats` : les jours relevés.
  // `stopSaid` : l'arrêt de Steam est déjà signalé à l'écran, on ne le redit pas,
  // on donne le dernier fait connu.
  function playHeadline(snapshot, stats, today, stopSaid) {
    const date = latestSnapshot(snapshot).date;
    const age = daysBetween(date, today);
    const last = lastPlayed(stats);
    if (age == null) return "Pas encore de relevé Steam";
    if (age >= 2) return stopSaid && last ? `Dernière partie relevée le ${shortDay(last.date, today)}` : `Relevé Steam arrêté au ${shortDay(date, today)}`;
    const recent = (snapshot || []).reduce((n, r) => n + ((r && Number(r.playtime_2weeks_minutes)) || 0), 0);
    if (recent > 0) return `${playtimeLabel(recent)} de jeu en 14 jours`;
    if (last) {
      const n = daysBetween(last.date, today);
      return n > 1 ? `Rien joué sur Steam depuis ${n} jours` : `Dernière partie Steam ${n === 1 ? "hier" : "aujourd'hui"}`;
    }
    const first = (stats || []).map((s) => s && s.stat_date).filter(Boolean).sort()[0];
    return first && first < date ? `Aucune partie relevée sur Steam depuis le ${shortDay(first, today)}` : "Rien joué sur Steam ces 14 derniers jours";
  }

  // À quoi je joue : les jeux lancés ces 14 jours, puis ceux déclarés En cours
  // (la console n'a pas de relevé). Sans doublon.
  function nowPlaying(cards) {
    const recent = (cards || []).filter((c) => c.minutes2w > 0).sort((a, b) => b.minutes2w - a.minutes2w);
    return recent.concat(sortLibrary((cards || []).filter((c) => !(c.minutes2w > 0) && statusOf(c) === "playing"), "recent"));
  }

  // Ce que le cadran dit d'un jeu : « 12 h ces 14 jours, 30 h en tout », « En
  // cours sur Switch », « 30 h, dernière partie le 2 oct. ». `short` : le
  // premier fait seulement, au plus court (« Sur Switch »).
  function nowLine(card, today, short) {
    const total = card.minutes > 0 ? playtimeLabel(card.minutes) : null;
    const on = platformOf(card);
    const facts = card.minutes2w > 0
      ? [`${playtimeLabel(card.minutes2w)} ces 14 jours`, card.minutes > card.minutes2w ? whole(`${total} en tout`) : null]
      : [
        statusOf(card) !== "playing" ? null : on && on !== "PC" && on !== "Autre" ? `${short ? "" : "en cours "}sur ${on}` : "en cours",
        total, card.lastDay ? `dernière partie le\u00a0${shortDay(card.lastDay, today)}` : null,
      ];
    return sentence(facts.filter(Boolean).slice(0, short ? 1 : 3).join(", "));
  }

  // Une barre par semaine, du lundi au dimanche, du premier jour relevé à la
  // semaine en cours. `minutes` vaut null sans aucun relevé dans la semaine :
  // « pas de relevé » n'est pas « rien joué ». `game` : le jeu principal.
  function weeklyPlay(stats, today) {
    const days = (stats || []).filter((s) => s && parseIso(s.stat_date));
    if (!days.length) return [];
    const monday = (iso) => {
      const p = parseIso(iso);
      return addDays(iso, -((new Date(Date.UTC(p.y, p.m - 1, p.d)).getUTCDay() + 6) % 7));
    };
    const at = new Map();
    const end = monday(today);
    const first = days.reduce((min, s) => (s.stat_date < min ? s.stat_date : min), days[0].stat_date);
    for (let w = monday(first); w <= end; w = addDays(w, 7)) at.set(w, { from: w, minutes: null, game: null, games: new Map() });
    for (const s of days) {
      const week = at.get(monday(s.stat_date));
      if (!week) continue;
      week.minutes = (week.minutes || 0) + dayMinutes(s);
      if (s.top_game_name) week.games.set(s.top_game_name, (week.games.get(s.top_game_name) || 0) + (Number(s.top_game_minutes) || 0));
    }
    return Array.from(at.values()).map(({ games, ...week }) => ({ ...week, game: games.size ? Array.from(games).sort((a, b) => b[1] - a[1])[0][0] : null }));
  }
  // Ce que disent les barres : « 40 h depuis mars, jusqu'à 8 h par semaine ».
  // null tant que rien n'a été joué.
  function weeksLine(stats, weeks, today) {
    const played = (weeks || []).map((w) => w.minutes || 0), sum = played.reduce((n, m) => n + m, 0);
    const since = parseIso((stats || []).map((s) => s && s.stat_date).filter(Boolean).sort()[0]), now = parseIso(today);
    if (!sum || !since) return null;
    const top = Math.max(...played);
    return `${playtimeLabel(sum)} depuis ${MONTHS_LONG[since.m - 1]}${now && since.y !== now.y ? " " + since.y : ""}, `
      + whole(top === sum ? "en une seule semaine" : `jusqu'à ${playtimeLabel(top)} par semaine`);
  }
  // Repères de l'axe : un mois sur N, en partant du plus récent, cinq au plus.
  // [{ at, label }], `at` étant la première semaine qui commence dans le mois.
  function monthMarks(weeks) {
    const starts = [];
    (weeks || []).forEach((w, i) => { const m = parseIso(w.from).m; if (!i || m !== parseIso(weeks[i - 1].from).m) starts.push({ at: i, label: MONTHS_SHORT[m - 1] }); });
    const step = Math.max(1, Math.ceil(starts.length / 5));
    return starts.filter((_, i) => (starts.length - 1 - i) % step === 0);
  }

  // La règle d'« À venir », la même dans Mes jeux et dans le Brief. La liste porte des
  // JEUX, pas des libellés d'événement : « Lune Rouge » et non « À venir : Lune
  // Rouge ». En sortent :
  // - un jeu retiré : retirer une annonce (`acknowledged`) vaut pour le jeu entier.
  //   La synchronisation en écrit une autre quand une date paraît, puis à la sortie :
  //   il reviendrait à chaque fois ;
  // - les licences qu'on ne suit plus, les jeux retirés de la vente, les serveurs fermés ;
  // - avec `today` (AAAA-MM-JJ, facultatif), une période annoncée qui est passée.
  // Un jeu annulé reste trente jours, en tête et sans date : sinon il s'en irait sans
  // que rien ne le dise. Annulé sans avoir jamais été annoncé ici, il n'y entre pas.
  //
  // Un titre n'apparaît qu'une fois même s'il porte plusieurs événements (« annoncé »
  // puis « daté ») : `eventIds` les liste tous, pour les retirer et les rendre ensemble.
  //
  // La date du TITRE prime sur celle de l'événement : event_date est figée à
  // l'insertion, alors que le pipeline rafraîchit la date du titre chaque nuit. Un jeu
  // qui a perdu la sienne est « tbd » : celle de l'événement ne vaut plus rien.
  const CANCELLED_DAYS = 30;
  function buildUpcoming(releases, titlesById, franchisesById, today) {
    const titlesWith = (test) => new Set((releases || []).filter((r) => r && r.title_id != null && test(r)).map((r) => r.title_id));
    const retired = titlesWith((r) => r.acknowledged), announced = titlesWith((r) => r.event_type === "announced");
    const byKey = new Map();
    for (const r of releases || []) {
      if (!r || r.acknowledged || retired.has(r.title_id)) continue;
      const t = (titlesById || {})[r.title_id] || null;
      const f = (franchisesById || {})[r.franchise_id] || null;
      if (f && f.watched === false) continue;
      // Annulé, un jeu ne garde que cette nouvelle ; relancé depuis, il la perd.
      const cancelled = isCancelled(t), told = String(r.detected_at).slice(0, 10);
      if (cancelled !== (r.event_type === "cancelled")) continue;
      if (cancelled && (!announced.has(r.title_id) || daysBetween(told, today) > CANCELLED_DAYS)) continue;
      if (!cancelled && t && TERMINAL_STATUS.indexOf(t.igdb_status) !== -1) continue;
      const date = cancelled ? null : (t && t.first_release_date) || r.event_date || null;
      const precision = cancelled ? null : (t && t.release_precision) || null;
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
        cancelled,
        date,
        when: formatRelease(date, precision),
        countdown: today ? releaseCountdown(date, precision, today) : null,
        precision,
        hypes: (t && t.hypes) || 0,
        cover: (t && t.cover_url) || null,
        // Fin de la période annoncée : « 24 nov. » passe avant « novembre »,
        // qui passe avant « T4 » et « 2026 ». Une date « tbd » trie sans date.
        sortKey: cancelled ? told : releasePeriodEnd(date, precision),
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
  // Le pipeline ne parcourt les collections qu'une fois par jour : jusqu'à son
  // prochain passage, une licence qu'on vient de suivre n'a aucun événement. Le
  // front refait donc ici, pour elle seule, ce que le pipeline fera pour toutes.
  //
  // Ces trois fonctions RÉPLIQUENT pipelines/igdb_map.py (is_upcoming,
  // to_title_row, upcoming_events). Deux implémentations parce que les deux
  // écrivent dans game_titles et game_releases. Les cas de test sont les mêmes
  // des deux côtés (tests/test_igdb_map.py, tests/test_games_view.mjs) :
  // toucher l'une sans l'autre les fait diverger en silence.
  const TERMINAL_STATUS = ["cancelled", "delisted", "offline"];
  const UPCOMING_MIN_HYPES = 20;
  const isCancelled = (t) => !!t && t.igdb_status === "cancelled";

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

  // Les lignes game_releases des titres pas encore sortis, telles que le pipeline
  // les écrit : `announced`, et le nom du jeu, nu. L'unicité (title_id, event_type)
  // fait que le sync de la nuit retombe sur la même ligne au lieu d'en créer une
  // seconde, et qu'une annonce retirée le reste.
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

  // « 45 min », « 6 h 30 », « 1 200 h » : les minutes comptent sous dix heures, et
  // les milliers s'écartent comme dans le total du cadran.
  function playtimeLabel(minutes) {
    const m = Math.round(Number(minutes) || 0), h = Math.floor(m / 60);
    if (!h) return `${m}\u00a0min`;
    if (h < 10) return `${h}\u00a0h${m % 60 ? "\u00a0" + String(m % 60).padStart(2, "0") : ""}`;
    return `${String(Math.round(m / 60)).replace(/\B(?=(\d{3})+$)/g, "\u202f")}\u00a0h`;
  }

  // Steam sait qu'un jeu a tourné ces 14 jours ; il ne sait pas ce que
  // l'utilisateur en pense. On propose, on n'écrit pas. Un jeu déjà classé n'est
  // redemandé que s'il a été relancé APRÈS : sinon la même question reviendrait
  // à chaque ouverture, réponse donnée ou non.
  function suggestPlaying(cards) {
    return (cards || []).filter((c) => {
      const state = statusOf(c);
      if (!(c.minutes2w > 0) || state === "playing") return false;
      if (state === "unqualified") return true;
      // Le relevé date une soirée du lendemain (il compare deux relevés pris le matin) : une
      // partie datée du lendemain de la réponse peut l'avoir précédée. On ne redemande qu'au-delà.
      const answered = String(c.prog.updated_at || "").slice(0, 10);
      return String(c.lastDay || "") > (addDays(answered, 1) || answered);
    });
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
  //    partie.
  //  - « Lâché ? » : entre 1 et 10 h, pas relancé depuis deux semaines, et pas
  //    déjà « presque fini » : un jeu court bouclé en 6 h n'a pas été lâché.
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

  // Les trois suggestions, dans l'ordre où « Classer » les pose : la question
  // et l'état qu'elle suppose.
  const SUGGESTIONS = [
    { key: "playing", status: "playing", ask: "Tu y joues en ce moment\u00a0?" },
    { key: "almost", status: "finished", ask: "Tu l'as fini\u00a0?" },
    { key: "dropped", status: "dropped", ask: "Tu l'as lâché\u00a0?" },
  ];
  function suggestionCards(cards, kind) {
    if (kind === "playing") return suggestPlaying(cards);
    if (kind === "almost") return suggestAlmostDone(cards);
    if (kind === "dropped") return suggestDropped(cards);
    return [];
  }

  // La file de « Classer », un jeu à la fois : ce qu'on vient de lancer, puis les
  // dernières parties connues (la mémoire est fraîche), puis les questions dont la
  // réponse est presque sûre, puis le reste par heures de jeu. Les jeux passés une
  // autre fois (`passed`) ferment la marche. Jamais de compte : un arriéré affiché
  // produit de la culpabilité, puis de l'évitement.
  function sortQueue(cards, passed) {
    const asked = new Map();
    SUGGESTIONS.forEach((s, rank) => suggestionCards(cards, s.key).forEach((c) => { if (!asked.has(c.t.id)) asked.set(c.t.id, rank); }));
    const late = new Set(passed || []);
    const rankOf = (c) => (asked.has(c.t.id) ? asked.get(c.t.id) : SUGGESTIONS.length);
    const group = (c) => (late.has(c.t.id) ? 9 : rankOf(c) === 0 ? 0 : c.lastDay ? 1 : 2);
    return sortLibrary(cards, "hours")
      .filter((c) => asked.has(c.t.id) || statusOf(c) === "unqualified")
      .sort((a, b) => group(a) - group(b)
        || (group(a) === 1 ? String(b.lastDay).localeCompare(String(a.lastDay)) : rankOf(a) - rankOf(b)))
      .map((c) => ({ id: c.t.id, suggestion: asked.has(c.t.id) ? SUGGESTIONS[asked.get(c.t.id)].key : null }));
  }

  // Le temps de jeu n'est connu que pour Steam. Un jeu console n'a pas
  // « jamais été lancé » : on ne sait pas, donc on ne dit rien.
  // Même silence pour un jeu Steam absent du relevé : il n'est pas possédé.
  function cardHoursLabel(card) {
    if (!(card && card.t && card.t.steam_appid != null) || card.owned === false) return null;
    return card.minutes > 0 ? playtimeLabel(card.minutes) : "jamais lancé";
  }

  // Ce qu'on sait d'un jeu, en lignes : seulement ce qui est connu. La durée pour
  // le finir ne dit plus rien d'un jeu joué deux fois plus longtemps.
  function gameFacts(card, today) {
    const t = card.t, ttb = ttbOf(card);
    return [
      { key: "played", label: "Temps de jeu", value: cardHoursLabel(card) },
      { key: "recent", label: "Ces 14 jours", value: card.minutes2w > 0 ? playtimeLabel(card.minutes2w) : null },
      { key: "last", label: "Dernière partie", value: shortDay(card.lastDay, today) },
      { key: "length", label: "Pour le finir", value: ttb == null || card.minutes >= 2 * ttb ? null : `environ ${Math.max(1, Math.round(ttb / 60))}\u00a0h` },
      { key: "release", label: "Sortie", value: isCancelled(t) ? "Annulée" : formatRelease(t.first_release_date, t.release_precision) || NO_DATE },
    ].filter((f) => f.value);
  }

  // La note tapée, ramenée sur 100 : « 87,6 », « 85 % », « 8/10 », « 16/20 ». Une
  // décimale jusqu'à dix, « 7,5 », est une note sur 10.
  // null : champ vidé. undefined : illisible, à redemander.
  function readRating(text) {
    const s = String(text == null ? "" : text).replace(/\s+/g, "").replace(",", ".");
    if (!s) return null;
    const m = /^(\d+(?:\.\d+)?)(%|\/(?:5|10|20|100))?$/.exec(s);
    if (!m) return undefined;
    const given = Number(m[1]), outOf = m[2] ? Number(m[2].slice(1)) || 100 : given <= 10 && m[1].includes(".") ? 10 : 100;
    return given <= outOf ? Math.round(given * 100 / outOf) : undefined;
  }

  // La ligne sous la jaquette : le temps de jeu, sinon la plateforme déclarée,
  // sinon la sortie (l'année, la date annoncée d'un jeu à venir, « Annulé ») ; puis
  // la note.
  function coverLine(card, today) {
    const t = (card && card.t) || {};
    const date = parseIso(t.first_release_date);
    const end = releasePeriodEnd(t.first_release_date, t.release_precision);
    const release = isCancelled(t) ? "annulé" : end && today && end >= today ? formatRelease(t.first_release_date, t.release_precision) : date && end ? String(date.y) : null;
    const rating = ratingOf(card);
    const main = cardHoursLabel(card) || (card && card.prog && card.prog.platform) || release;
    return sentence([main, rating == null ? null : `${rating}/100`].filter(Boolean).join(", ")) || null;
  }

  // Un titre sur deux ou trois lignes étroites : un numéro ou un signe reste avec le
  // mot qu'il suit, un dernier mot court avec le précédent, et un petit mot composé
  // d'un seul tenant. Plus de `most` signes ensemble risqueraient de ne pas tenir :
  // on les laisse libres. Douze, c'est ce que porte la plus petite jaquette.
  function tidyName(name, most = 12) {
    const words = String(name || "").split(/\s+/).map((w) => (w.length < 11 ? w.replace(/-(?=.)/g, "-\u2060") : w));
    return words.reduce((line, word, i) => {
      const held = /^(?:\d+|[IVX]+|[-:/])(?![\p{L}\p{N}])/u.test(word) || (i === words.length - 1 && word.length < 5);
      const group = line.split(/ |-(?!\u2060)/).pop() + " " + word;
      return line + (held && group.replace(/\u2060/g, "").length <= most ? "\u00a0" : " ") + word;
    });
  }

  // ── Vocabulaire d'IGDB, en français ──────────────────────────
  const GENRES = {
    "Point-and-click": "pointer-cliquer", Fighting: "combat", Shooter: "tir", Music: "musique", Platform: "plateforme",
    Puzzle: "réflexion", Racing: "course", "Real Time Strategy (RTS)": "stratégie en temps réel", "Role-playing (RPG)": "jeu de rôle",
    Simulator: "simulation", Sport: "sport", Strategy: "stratégie", "Turn-based strategy (TBS)": "stratégie au tour par tour", Tactical: "tactique",
    "Hack and slash/Beat 'em up": "action", "Quiz/Trivia": "quiz", Pinball: "flipper", Adventure: "aventure", Indie: "indépendant",
    Arcade: "arcade", "Visual Novel": "roman visuel", "Card & Board Game": "cartes et plateau",
  };
  // Le plus précis suffit : « stratégie au tour par tour » dit déjà « stratégie ».
  function genreNames(list) {
    const names = Array.from(new Set((list || []).map((g) => GENRES[g] || g)));
    return names.filter((g) => !names.some((other) => other.startsWith(g + " ")));
  }
  // Les plateformes où le jeu EXISTE (à ne pas confondre avec platformOf), le PC
  // et les consoles actuelles d'abord ; les autres gardent l'ordre d'IGDB.
  const PLATFORM_ORDER = ["PC", "Switch 2", "Switch", "PlayStation 5", "PlayStation 4", "Xbox Series", "Xbox One"];
  function platformNames(list) {
    const names = Array.from(new Set((list || []).map((p) => String(p).replace(/^PC \(.*\)$/, "PC").replace(/^Nintendo (?=Switch)/, "").replace(/^Xbox Series.*/, "Xbox Series"))));
    const rank = (p) => (PLATFORM_ORDER.indexOf(p) + 1) || 99;
    return names.sort((a, b) => rank(a) - rank(b));
  }

  // ── Écritures en cours ────────────────────────────────────────
  // Une file par sujet, { table, id } : l'état d'un jeu, le suivi d'une licence,
  // une annonce. Un geste s'affiche aussitôt et attend son tour pour s'écrire.
  // Quand le dernier de la file est passé, l'écran montre ce que la base tient
  // vraiment : deux gestes rapides dont un échoue n'y laissent pas un état que
  // personne n'a enregistré.
  // `show(sujet, valeur)` dessine. `save(tenue)` reçoit la dernière valeur que la
  // base a confirmée, écrit, et rend celle qu'elle tient désormais (rien : la
  // valeur demandée).
  function writeQueue(show) {
    const files = new Map();
    const keyOf = (subject) => subject.table + ":" + subject.id;
    function write(subject, before, next, save) {
      const key = keyOf(subject);
      const f = files.get(key) || { saved: before, waiting: 0, lane: Promise.resolve() };
      files.set(key, f);
      f.waiting += 1;
      f.subject = subject;
      f.shown = next;
      show(subject, next);
      const run = f.lane.then(() => save(f.saved)).then((held) => { f.saved = held === undefined ? next : held; });
      const end = () => {
        f.waiting -= 1;
        if (f.waiting) return;
        files.delete(key);
        show(f.subject, f.saved);
      };
      f.lane = run.then(end, end);
      return f.lane.then(() => run);
    }
    // Ce qui est affiché sans être confirmé : [[sujet, valeur]]. À reposer sur des
    // lignes fraîchement lues, qui ne le savent pas encore.
    const pending = () => Array.from(files.values()).map((f) => [f.subject, f.shown]);
    return { write, pending };
  }

  // Les lignes du suivi une fois le geste fait. La valeur : la ligne d'un jeu (null,
  // plus d'état), une licence suivie ou non, des annonces (`ids`) retirées ou non.
  function withGesture(rows, subject, value) {
    const { table, id } = subject;
    const cur = rows[table] || [];
    const next = table === "progress" ? cur.filter((p) => p.title_id !== id).concat(value ? [value] : [])
      : table === "franchises" ? cur.map((f) => (f.id === id ? { ...f, watched: value } : f))
      : cur.map((r) => (subject.ids.includes(r.id) ? { ...r, acknowledged: value } : r));
    return { ...rows, [table]: next };
  }

  // ── Ce que le chargeur n'a pas pu lire ────────────────────────
  // Il le nomme en toutes lettres (data-loader.js, cas "gaming"). Une liste vide
  // parce que la base n'a pas répondu ne veut pas dire « rien ».
  const READS = { steam: "tes jeux Steam", titles: "la bibliothèque", franchises: "les licences suivies", progress: "ta progression", releases: "les sorties" };
  const unreadOf = (lost) => Object.fromEntries(Object.keys(READS).map((k) => [k, (lost || []).indexOf(READS[k]) !== -1]));

  const api = {
    READS, unreadOf,
    STATUS_LABELS, buildLibrary, statusOf, ratingOf, sortLibrary,
    normalize, nameMatches, matchesQuery, steamOnly, filterByStatus, buildUpcoming, stripEventLabel,
    platformOf, filterByPlatform, licenceBeside,
    isUpcoming, isUnreleased, isNear, titleRow, announcedRows, mergeById,
    suggestPlaying,
    daysBetween, releasePeriodEnd, formatRelease, releaseCountdown, releaseLine,
    latestSnapshot, statsWindowStart,
    ttbOf, suggestAlmostDone, suggestDropped, SUGGESTIONS, suggestionCards,
    cardHoursLabel,
    shortDay, playtimeLabel, lastPlayed, playHeadline, nowPlaying, nowLine, weeklyPlay, weeksLine, monthMarks,
    sortQueue, gameFacts, coverLine, tidyName, readRating, genreNames, platformNames,
    writeQueue, withGesture,
  };
  if (typeof window !== "undefined") window.gamesView = Object.assign(window.gamesView || {}, api);
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})();
