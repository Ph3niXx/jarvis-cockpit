// cockpit/lib/signals-view.js
// Lecture du relevé des signaux : ce qui monte, ce qui baisse, ce qui est rare.
// Le même calcul pour l'onglet Signaux et pour le Brief, sur ce que rend
// buildSignalsFromDB (data-loader.js). Testé sous node
// (tests/test_signals_ideas_tools.mjs).
(function (root) {
  "use strict";

  const nf = new Intl.NumberFormat("fr-FR");
  const plural = (n, one, many) => nf.format(n) + " " + (n >= 2 ? many : one);
  const dayShort = (iso) => new Date(String(iso).slice(0, 10) + "T12:00:00").toLocaleDateString("fr-FR", { day: "numeric", month: "short" }).replace(/^1 /, "1er ");

  const SPAN = 4;        // semaines comparées aux SPAN d'avant
  const STEP = 5;        // un écart net fait au moins cinq mentions,
  const SHARE = .3;      // au moins 30 %,
  const NOISE = 2.5;     // et sort du hasard : deux comptes de même fond s'écartent déjà de la racine de leur somme
  const WEEK = 7 * 86400000;

  // « RAG (Retrieval-Augmented Generation) » : le sigle, puis ce qu'il abrège.
  function splitName(name) {
    const m = /^(.+?)\s*\(([^)]+)\)$/.exec(String(name || "").trim());
    return m ? { short: m[1], long: m[2].charAt(0).toUpperCase() + m[2].slice(1) } : { short: String(name || ""), long: null };
  }

  // `counted` et `earlier` : les semaines comptées et les quatre d'avant, par
  // leur place dans `weeks` ; `past` : toutes celles d'encore avant.
  function readTerm(signal, weeks, counted, earlier, past) {
    const sum = (list) => list.reduce((s, i) => s + (Number(signal.history[i]) || 0), 0);
    // La première apparition n'est sûre que datée par le wiki : sans lui, c'est
    // seulement la plus ancienne semaine chargée. Un terme nouveau n'est comparé
    // à rien, la semaine entamée compte donc aussi.
    const born = !!signal.wiki_slug && signal.first_seen_iso >= weeks[counted[0]].iso;
    const lit = born ? weeks.map((w, i) => i).slice(counted[0]) : counted;
    const now = sum(lit), before = sum(earlier), delta = now - before, level = before / SPAN;
    const fair = earlier.length === SPAN;   // sans les quatre d'avant, rien à comparer
    const clear = fair && !born && Math.abs(delta) >= STEP && Math.abs(delta) >= before * SHARE && delta * delta >= NOISE * (now + before);
    // Un pic retombé n'est pas une hausse : la dernière semaine pleine doit être
    // encore du bon côté de la moyenne d'avant.
    const latest = sum(lit.slice(-1)), holds = delta > 0 ? latest > level : latest < level;
    const trend = born ? "new" : clear && holds ? (delta > 0 ? "up" : "down")
      : now + before >= counted.length + earlier.length ? "steady" : "rare";   // rare : moins d'une mention par semaine
    // Revenu où il était encore avant, au hasard près : les quatre semaines
    // d'avant étaient un creux (il remonte) ou un pic (il en redescend).
    const usual = sum(past) * SPAN / past.length, slack = Math.sqrt(usual);
    const again = past.length >= 3 && (trend === "up" ? now <= usual + slack : trend === "down" && now >= usual - slack);
    const over = born ? `depuis le ${dayShort(signal.first_seen_iso)}` : `en ${plural(counted.length, "semaine", "semaines")}`;
    return { ...signal, ...splitName(signal.name), now, before, delta, level, fair, trend, back: clear && !holds, again, lit, prior: earlier, over, top: Math.max(1, ...signal.history) };
  }

  // Le comptage au mot entier (main.py) remplace un comptage par morceaux de
  // mots, plus généreux : « storage » comptait pour RAG. Une ancienne semaine se
  // reconnaît : moins de dix adresses relevées pour un terme, le plafond, et
  // pourtant plus de mentions que d'adresses. Rend la dernière, ou -1.
  function lastLoose(rows, weeks) {
    const old = (rows || []).filter((r) => Array.isArray(r.sources) && r.sources.length < 10 && Number(r.mention_count) > r.sources.length);
    return Math.max(-1, ...old.map((r) => weeks.findIndex((w) => w.iso === String(r.week_start).slice(0, 10))));
  }

  // Une semaine passée lue quelques jours sur sept porte bien moins de mentions que les
  // autres : comptée pleine, elle ferait tout baisser, puis tout remonter. Chacune se juge
  // à la médiane de celles comptées comme elle (avant ou après `old`), s'il y en a trois et
  // assez de mentions pour qu'un creux ne soit pas du hasard.
  const THIN = 0.6, ENOUGH = 40;
  function thinWeeks(signals, axis, full, old) {
    const total = axis.map((w, i) => signals.reduce((s, x) => s + (Number(x.history[i]) || 0), 0));
    return full.filter((i) => {
      const others = full.filter((j) => j !== i && (j <= old) === (i <= old)).map((j) => total[j]).sort((a, b) => a - b), mid = others.length >> 1;
      if (others.length < 3) return false;
      const usual = others.length % 2 ? others[mid] : (others[mid - 1] + others[mid]) / 2;
      return usual >= ENOUGH && total[i] < THIN * usual;
    });
  }

  // health : data.pipeline_health ; now : l'instant de lecture.
  function readSignals(SIG, { health, now = Date.now() } = {}) {
    const axis = SIG.weeks || [], signals = (SIG.signals || []).filter((s) => s && Array.isArray(s.history));
    // Une semaine relevée porte des centaines de mentions. Sans aucune, elle n'a
    // pas été lue (au début de l'axe) ou la veille était en panne : ce n'est pas
    // un zéro, et elle ne se compare pas.
    const read = axis.map((w, i) => signals.some((s) => Number(s.history[i]) > 0)), skip = Math.max(0, read.indexOf(true));
    const weeks = axis.slice(skip), known = read.slice(skip), end = weeks.length - 1;
    // La veille passe chaque jour : dès le mardi, une semaine sans relevé veut
    // dire qu'il s'est arrêté, sans doute au milieu de la dernière. Le lundi, le
    // premier passage de la semaine est peut-être encore à venir : la date des
    // derniers articles tranche. Entamée ou interrompue, une semaine ne se
    // compare pas.
    const behind = Number(SIG.weeks_behind || 0), current = !!SIG.week_in_progress;
    const digest = (health || []).find((p) => p && p.pipeline_id === "daily_digest");
    const cut = end >= 0 && !!digest && Date.parse(digest.data_last_seen) < Date.parse(weeks[end].iso) + WEEK * 5 / 7;
    const stale = behind > 1 || (behind === 1 && (new Date(now).getUTCDay() !== 1 || cut));
    const whole = weeks.map((w, i) => i).filter((i) => known[i] && !(i === end && (current || stale)));
    const old = lastLoose(SIG._raw, weeks), thin = thinWeeks(signals.map((s) => ({ history: s.history.slice(skip) })), weeks, whole, old);
    const full = whole.filter((i) => !thin.includes(i));
    const counted = full.length ? full.slice(-SPAN) : [end], earlier = full.slice(-2 * SPAN, -SPAN), past = full.slice(0, -2 * SPAN);
    const terms = signals.map((s) => readTerm({ ...s, history: s.history.slice(skip).map((n, i) => (known[i] ? Number(n) || 0 : null)) }, weeks, counted, earlier, past));
    const pick = (trend, order) => terms.filter((t) => t.trend === trend).sort(order);
    const byCount = (a, b) => b.now - a.now || b.before - a.before;
    // Les semaines comparées suivent l'ancien comptage (loose), ou l'ont quitté
    // en route (stricter : la première comptée au mot entier).
    const latest = counted[counted.length - 1], oldest = earlier.length ? earlier[0] : counted[0];
    return {
      weeks, current, stale, terms, fair: earlier.length === SPAN,
      over: `en ${plural(counted.length, "semaine", "semaines")}`,
      last: weeks.length && (current ? "en cours" : dayShort(weeks[end].iso)),
      rising: [...pick("new", byCount), ...pick("up", (a, b) => b.delta - a.delta)],
      down: pick("down", (a, b) => a.delta - b.delta),
      steady: pick("steady", byCount),
      rare: pick("rare", (a, b) => String(b.last_seen_iso || "").localeCompare(String(a.last_seen_iso || "")) || b.now - a.now),
      // Les semaines écartées parmi celles que la comparaison enjambe.
      partial: thin.filter((i) => i > oldest).map((i) => weeks[i].iso),
      loose: old >= 0 && old >= latest,
      stricter: old >= 0 && old >= oldest && old < latest ? weeks[old + 1].iso : null,
    };
  }

  // Le nombre d'avant plutôt que l'écart : « 97, contre 111 avant » se juge d'un
  // coup d'œil, « 14 de moins » laisse croire à une chute.
  const gap = (t) => (t.trend === "new" ? "nouveau" : !t.fair ? "" : !t.delta ? "autant qu'avant" : `contre ${nf.format(t.before)} avant`);

  // Seul dans son cas, un terme est nommé.
  function headline(lens) {
    if (lens.stale) return `Relevé arrêté depuis la semaine du ${dayShort(lens.weeks[lens.weeks.length - 1].iso)}`;
    if (!lens.fair) return "Trop peu de semaines pour comparer";
    let told = false;   // « termes » ne se dit qu'une fois
    const say = (list, one, many) => {
      if (list.length < 2) return list.length ? `${list[0].short} ${one}` : null;
      const words = `${nf.format(list.length)}\u00a0${told ? "" : "termes "}${many}`;
      told = true;
      return words;
    };
    const fresh = lens.rising.filter((t) => t.trend === "new"), up = lens.rising.filter((t) => t.trend === "up");
    const re = up.every((t) => t.again) ? "re" : "";   // sorti d'un creux, un terme « remonte »
    const said = [say(fresh, "apparaît", "apparaissent"), say(up, re + "monte", re + "montent"), say(lens.down, "baisse", "baissent")].filter(Boolean).join(", ");
    return lens.rising.length ? said : said ? `Rien ne monte, ${said}` : "Rien ne bouge nettement en ce moment";
  }

  const api = { SPAN, WEEK, readSignals, gap, headline, splitName };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  root.signalsView = api;
})(typeof window !== "undefined" ? window : globalThis);
