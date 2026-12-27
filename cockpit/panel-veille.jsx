// cockpit/panel-veille.jsx
// Six onglets d'actualités servis par un seul composant : Veille IA, Claude,
// Sport, Gaming, Anime et séries, Actualités (props dans cockpit/app.jsx). Tous
// répondent à la même question : qu'est-ce qui est nouveau depuis hier, et que
// lire ?
//
// - Liste (tôle) : une ligne par sujet, jour par jour, sous une seule rangée de
//   périodes chiffrées, les rubriques et ce qui reste à lire.
// - Fiche (papier) : « À lire d'abord » tant que rien n'est choisi, puis
//   l'article. Sur téléphone, « À lire d'abord » ouvre la liste.
//
// Ce qu'il faut lire d'abord sort des données : la sélection du jour (Veille
// IA), les versions qui apportent du neuf (Claude) et, partout ailleurs, les
// sujets que plusieurs rédactions reprennent (findStories).
(function () {
  const { useState, useEffect, useLayoutEffect, useMemo, useRef } = React;
  const {
    cx, fmt, glide, toast, useKept, useRead, useKeys, Page, Band, Split, Head, Glass, Lines, Section, Strips, Strip,
    Seg, Chips, Chip, List, Row, Btn, Rest, Ext, Empty, Sheet, Skeleton,
  } = window.UI;
  const Icon = window.Icon;

  const HOUR = 3600000, DAY = 24 * HOUR, PACK = 40;
  const { capital } = fmt;
  const midnight = (t, shift = 0) => { const d = new Date(t); return new Date(d.getFullYear(), d.getMonth(), d.getDate() + shift).getTime(); };
  const listOf = (l) => (l.length > 1 ? l.slice(0, -1).join(", ") + " et " + l[l.length - 1] : l[0] || "");

  // Titres, résumés, versions : la même mise en ordre que partout (cockpit/lib/article-view.js).
  const A = window.articleView, { tidy, excerpt } = A;
  // Sujets repris et versions : cockpit/lib/veille-view.js.
  const { findStories, findTwins, findVersions, isFrench, newIn, notesOf, productOf } = window.veilleView;

  // ── Ce qui change d'un onglet à l'autre ───────────────────────────────
  // rows : clé du cache du chargeur où sont les lignes d'origine. by : d'où
  // vient la rubrique (sinon celle du fil). first : ce qui passe en tête de
  // « À lire d'abord ». showCat : la rubrique aide à lire la ligne. kinds :
  // bandes-annonces et critiques se filtrent. works : des œuvres, qu'un nom
  // commun suffit à rapprocher. order : l'ordre des rubriques ; cats : leur nom,
  // quand le chargeur ne le donne pas. sort : ce que la collecte range d'après la
  // source seule, et qu'il faut remettre à sa place.
  // Dexerto arrive presque entier sous « E-sport » ; il parle surtout de jeux,
  // et une fois sur deux de tout autre chose.
  const ESPORT = /\be-?sports?\b|\btourna?ments?\b|\btournois?\b/i, DEAL = /\b(?:acqui|fusion|merge|rach[ae]t|investment fund|fonds d['’]investissement)/i;
  const GAME = /^(?![^]*\bNBA\b)[^]*\b(?:codes \(|dlc|fortnite|gam(?:es?|ers?|ing)\b|gta|half-life|league of legends|magic: the gathering|minecraft|multiplayer|nintendo|npc|playable|playstation|pok[eé]mon|ps[1-6]\b|roblox|steam|streamers?|valve|xbox)/i;
  function sortGaming(cat, source, said) {
    const off = source === "Dexerto" && !GAME.test(said);
    if (cat !== "esport") return off ? "Divers" : cat;
    if (/e-?sport/i.test(source)) return cat;
    return DEAL.test(said) ? "industry" : ESPORT.test(said) ? cat : off ? "Divers" : "releases";
  }
  const TABS = {
    VEILLE_DATA: {
      name: "Veille IA", rows: "veille_articles", by: "section", first: "picks", showCat: true, catLabel: "Rubrique",
      cats: A.SECTIONS,
      sort: (cat, source) => (A.ANALYSES.test(source) ? "Analyses" : cat),
    },
    CLAUDE_DATA: { name: "Claude", catLabel: "Source", rows: "claude_articles", by: "source", first: "versions", order: ["Claude Code", "Blog de Claude", "Agent SDK", "SDK Python", "SDK TypeScript", "Skills"] },
    SPORT_DATA: { name: "Sport", catLabel: "Discipline", rows: "sport_articles", showCat: true, order: ["foot", "rugby", "cyclisme", "tennis", "natation", "esport"] },
    GAMING_DATA: { name: "Gaming", catLabel: "Rubrique", rows: "gaming_articles", kinds: true, order: ["releases", "upcoming", "industry", "esport"], sort: sortGaming },
    ANIME_DATA: { name: "Anime et séries", catLabel: "Rubrique", rows: "anime_articles", kinds: true, works: true, order: ["released", "upcoming", "industry"] },
    NEWS_DATA: { name: "Actualités", catLabel: "Zone", rows: "news_articles", showCat: false, order: ["france", "international", "paris"] },
  };
  // « Critique » est aussi un verbe et un adjectif : le mot ne vaut qu'en tête, après une
  // ponctuation ou un article. Deux formats se lisent sûrement dans un titre ; « annonce », « test » ou
  // « note » y disent trop de choses. La bande-annonce se cherche d'abord.
  const KINDS = [
    { id: "trailer", one: "Bande-annonce", many: "Bandes-annonces", find: /\b(?:bandes?[- ]annonces?|teasers?|trailers?|promo video)\b/i },
    { id: "review", one: "Critique", many: "Critiques", find: /(?<!year in )\breviews?(?=\s*[:(]|$)|(?:^|[:,(|–-]\s*|\b(?:la|notre|ma|une)\s+)critique\b|\bcritique(?=\s*[:(])|\bpremiers avis\b|^test\b/i },
  ];
  // ── Du corpus chargé à ce qu'on affiche ───────────────────────────────
  // Beaucoup de flux français oublient l'espace devant « : », « ? » ou dans les
  // guillemets : on la pose, insécable, dans les textes des sources françaises.
  const typo = (s) => (s || "")
    .replace(/«\s*/g, "«\u00a0").replace(/\s*»/g, "\u00a0»")
    .replace(/([\p{L}\p{N})»”"'’])\s?([:;]|[!?]+)(?=[\s»”)…]|$)/gu, "$1\u00a0$2").replace(/(\p{N})\s?([%€])/gu, "$1\u00a0$2");
  // Une œuvre annoncée arrive parmi les articles, son genre en tête : « [TV] Titre »,
  // « [Music] Titre ». Sa source la distingue ; le crochet ne suffit pas, une
  // rédaction écrit aussi « [EXCLU] ».
  const RELEASE_KIND = { TV: "Série", MOVIE: "Film", OVA: "OVA", ONA: "ONA", SPECIAL: "Épisode spécial", "TV SPECIAL": "Épisode spécial", MUSIC: "Clip", PV: "Bande-annonce" };
  function toRelease(f, r) {
    const named = /^(?:AniList|MyAnimeList|TMDB)$/.test(f.actor) && /^\[([^\]]+)\]\s*(.+)/.exec(f.title);
    if (!named) return null;
    const { summary, date_published, date_fetched, fetch_date } = r || {}, loose = f.actor !== "TMDB";
    // « Studio : X · Synopsis ». D'anciennes lignes y mettent aussi la date, en
    // anglais, et coupent le synopsis à 320 signes : sans point final, en plein mot.
    const m = /^(?:Studio|Producteur)\s*:\s*(.*?)(?:\s*\u2014\s*Diffusion[^·]*)?(?:\s*·\s*(.*))?$/s.exec(summary || ""), said = (m ? m[2] : summary) || "";
    const out = {
      id: f.id, url: f.url, site: f.actor, title: tidy(named[2]), kind: RELEASE_KIND[named[1].toUpperCase()] || "Anime",
      seen: loose ? Date.parse(fetch_date) || null : null, studio: m && !/inconnu/i.test(m[1]) ? tidy(m[1]) : null, text: tidy(/^.{319}[^.!?…]$/su.test(said) ? said.replace(/[\s,;:.]*\S*$/, "") + "…" : said),
    };
    // Sans date connue, elle ferme la marche ; d'anciennes lignes portent à la place
    // l'heure de leur collecte.
    const due = Date.parse(date_published);
    if (!due || (loose && Math.abs(due - Date.parse(date_fetched)) < HOUR)) return { ...out, at: Infinity, until: Infinity, exact: false };
    // Quand AniList ne donne que le mois, la collecte l'écrit au 1er : on n'invente pas le
    // jour, et l'œuvre reste annoncée jusqu'à la fin de ce mois. Au 1er janvier,
    // c'est le plus souvent l'année seule : elle le reste toute l'année, après
    // celles dont on sait le mois.
    const day = new Date(due), date = day.getUTCDate(), exact = !(loose && date === 1);
    const local = (d, months = 0) => new Date(day.getUTCFullYear(), day.getUTCMonth() + months, d).getTime();
    if (!exact && !day.getUTCMonth()) return { ...out, at: local(1, 12) - 1, until: local(1, 12), exact, year: day.getUTCFullYear() };
    return { ...out, at: local(date), until: exact ? local(date + 1) : local(1, 1), exact };
  }
  // Quand vient la première des sorties annoncées.
  function dueFrom({ at, exact, year }, now) {
    if (at === Infinity) return "date inconnue";
    if (year) return `en ${year}`;
    if (at <= now) return exact ? "dès aujourd'hui" : "dès ce mois-ci";
    return "dès " + (exact ? "le " + fmt.dayShort(at) : new Date(at).toLocaleDateString("fr-FR", { month: "long", year: at - now > 300 * DAY ? "numeric" : undefined }));
  }
  function buildModel(v, rows, tab, now) {
    const raw = new Map((rows || []).map((r) => [r.id, r]));
    const known = new Map((v.categories || []).map((c) => [c.id, c.label]));
    const items = [], told = new Set();
    let releases = [];
    for (const f of v.feed || []) {
      const r = raw.get(f.id), out = toRelease(f, r);
      if (out) { if (out.until > now) releases.push(out); continue; }
      const published = r && Date.parse(r.date_published), fetched = r && Date.parse(r.date_fetched);
      let at = published || fetched || now - (f.date_h || 0) * HOUR;
      // Événement daté du futur : il compte à son arrivée.
      if (at > now) at = Math.min(fetched || now, now);
      const a = A.read({ title: f.title, source: f.actor, url: f.url, summary: r && r.summary });
      const source = a.source || "Source inconnue", { title, text, release: version, notes } = a;
      const cat = tab.by === "section" ? r && r.section : tab.by === "source" ? source : f.category;
      const shelf = tab.sort ? tab.sort(cat, source, title + " " + text) : cat;
      items.push({
        id: f.id, at, url: f.url, source, title, text, version, notes,
        cat: shelf || null, catLabel: (tab.cats && tab.cats[shelf]) || capital(known.get(shelf) || shelf) || null,
        kind: (tab.kinds && (KINDS.find((k) => k.find.test(title)) || {}).id) || null,
      });
    }
    items.sort((a, b) => b.at - a.at);
    // Avant AniList, les annonces venaient de MyAnimeList : plus rien ne les tient à jour.
    if (releases.some((r) => r.site === "AniList")) releases = releases.filter((r) => r.site !== "MyAnimeList");
    releases.sort((a, b) => a.at - b.at || a.title.localeCompare(b.title, "fr"));
    // Le même article republié par la même source : le dernier suffit.
    const list = items.filter((x) => { const k = x.source + "\n" + x.title.toLowerCase(); return !told.has(k) && told.add(k); });
    // Une source écrit dans une seule langue : la sienne se lit sur l'ensemble.
    const french = new Map();
    list.forEach((x) => french.set(x.source, (french.get(x.source) || 0) + (isFrench(x) ? 1 : -1)));
    list.forEach((x) => { x.fr = french.get(x.source) > 0; x.title = x.title.replace(/\s[-–]\s/g, "\u00a0– "); if (x.fr) { x.title = typo(x.title); x.text = typo(x.text); } });
    const versions = tab.first === "versions", stories = findTwins(list).concat(versions ? [] : findStories(list.filter((x) => !x.version), now, tab.works));
    const storyOf = new Map();
    stories.forEach((s) => s.list.forEach((x) => storyOf.set(x.id, s)));
    const oldest = list.length ? list[list.length - 1].at : now, depth = (now - oldest) / DAY;
    // Rubriques dans un ordre qui ne bouge jamais ; une nouvelle se range au bout.
    const order = tab.order || Object.keys(tab.cats), place = (c) => { const i = order.indexOf(c); return i < 0 ? order.length : i; };
    const cats = [...new Map(list.filter((x) => x.cat).map((x) => [x.cat, x.catLabel]))].sort((a, b) => place(a[0]) - place(b[0]) || a[1].localeCompare(b[1], "fr"));
    return {
      now, items: list, releases, stories, storyOf, depth, byId: new Map(list.map((x) => [x.id, x])),
      cats: cats.map(([id, label]) => ({ id, label })), busy: findBusy(list, now, depth), spans: spansOf(depth, oldest, now),
      versions: versions ? findVersions(list, now, tab.order || [], storyOf) : { heads: [], quiet: [] },
    };
  }
  // Revenir sur l'onglet ne refait pas le tri : il dépend des lignes et de l'heure.
  const models = new WeakMap();
  function modelOf(v, rows, tab) {
    const now = Date.now(), hour = Math.floor(now / HOUR), key = v.feed || v, old = models.get(key);
    if (old && old.rows === rows && old.hour === hour) return old.m;
    const m = buildModel(v, rows, tab, now);
    models.set(key, { rows, hour, m });
    return m;
  }
  // La source ou la rubrique au moins deux fois plus active que d'habitude, s'il
  // y en a une. Sous cinq jours chargés, il n'y a pas d'habitude à invoquer. line,
  // title : des articles des deux côtés ; la liste, elle, montre des sujets.
  function findBusy(items, now, depth) {
    const days = Math.min(7, Math.floor(depth) - 1), out = [];
    if (days < 4) return null;
    for (const by of ["source", "cat"]) {
      const count = new Map();
      items.forEach((x) => {
        const age = now - x.at;
        if (!x[by] || age > (days + 1) * DAY) return;
        const c = count.get(x[by]) || { name: by === "cat" ? x.catLabel : x.source, n: 0, before: 0, filter: by === "cat" ? { cats: [x.cat] } : { source: x.source } };
        if (age <= DAY) c.n++; else c.before++;
        count.set(x[by], c);
      });
      out.push(...count.values());
    }
    const best = out.map((c) => ({ ...c, usual: c.before / days })).filter((c) => c.n >= c.usual * 2 && c.n - c.usual >= 5).sort((a, b) => b.n - b.usual - (a.n - a.usual))[0];
    if (!best) return null;
    const { name, n, filter } = best, usual = best.usual < 1 ? "moins d'un" : fmt.n(best.usual);
    return { filter, line: `${name}, ${fmt.n(n)} contre ${usual}`, title: `${fmt.plural(n, "article")} depuis hier, ${usual} par jour d'habitude` };
  }
  // Les périodes suivent ce qui est vraiment chargé : « 7 jours » ne s'affiche
  // pas quand le corpus n'en couvre que trois. Pas de « 24 h » : suivi de son nombre, il se lirait
  // comme une heure, « 24 h 46 ».
  function spansOf(depth, oldest, now) {
    const week = depth > 7.5, from = depth > 6 ? "le " + fmt.dayShort(oldest) : oldest < midnight(now, -1) ? new Date(oldest).toLocaleDateString("fr-FR", { weekday: "long" }) : "hier";
    return [from !== "hier" && { value: "1", label: "1 jour", ms: DAY }, week && { value: "7", label: "7 jours", ms: 7 * DAY }, { value: "all", label: "Tout", from, ms: Infinity }].filter(Boolean);
  }

  // Les lignes d'origine, déjà lues par le chargeur pour cet onglet : elles
  // portent l'heure exacte et le résumé entier, que le fil arrondit et coupe.
  // Aucune requête ici : sans elles, on s'en tient au fil.
  const settled = new WeakMap(), NO_ROWS = [];
  function useRows(key) {
    const cache = window.cockpitDataLoader && window.cockpitDataLoader.cache;
    const promise = (cache && key && cache[key]) || null;
    const [rows, setRows] = useState(() => (promise ? settled.get(promise) || null : NO_ROWS));
    useLayoutEffect(() => {
      if (!promise) return;
      let live = true;
      Promise.resolve(promise).then((r) => { settled.set(promise, r || NO_ROWS); if (live) setRows(r || NO_ROWS); }, () => { if (live) setRows(NO_ROWS); });
      return () => { live = false; };
    }, [promise]);
    return rows;
  }

  // ── État de lecture ───────────────────────────────────────────────────
  // Une seule clé, « read-articles » (UI.useRead) : id → { ts, archived, kept,
  // item }, plus ce que la Revue y note (action). ts vaut 0 quand la date de
  // lecture n'est pas connue.
  // De quoi relire un article gardé une fois sorti de la liste.
  const keepsake = (corpus, { at, url, source, title, text, cat, catLabel }) => ({ corpus, at, url, source, title, text, cat, catLabel });
  // D'anciens articles gardés n'ont que leur identifiant : on relit leur titre.
  // Ils viennent tous de la veille, que Claude partage avec Veille IA. Une même
  // liste ne se demande qu'une fois, même si l'onglet est remonté entre-temps.
  const reread = new Map();
  function useOldKept(corpus, m, read, mark) {
    const bare = m && /^(?:VEILLE|CLAUDE)_DATA$/.test(corpus) ? Object.keys(read).filter((id) => read[id] && read[id].kept && !read[id].item && /^[\da-f-]{36}$/i.test(id)) : [];
    const wanted = bare.slice(0, 120).join(","), latest = useRef(read);
    latest.current = read;
    useEffect(() => {
      if (!wanted || !window.sb) return;
      let live = true;
      if (!reread.has(wanted)) reread.set(wanted, window.sb.query("articles", `select=id,title,url,source,section,summary,date_published,date_fetched&id=in.(${wanted})`));
      reread.get(wanted).then((rows) => {
        if (live) (rows || []).forEach((r) => {
          const [x] = buildModel({ feed: [{ id: r.id, title: r.title, actor: r.source, url: r.url }] }, [r], TABS.VEILLE_DATA, Date.now()).items, now = latest.current[r.id];
          if (x && now && now.kept) mark(r.id, { ...now, item: keepsake(r.section === "claude" ? "CLAUDE_DATA" : "VEILLE_DATA", x) });
        });
      }, () => reread.delete(wanted));
      return () => { live = false; };
    }, [wanted]);
  }

  // ── Dates ─────────────────────────────────────────────────────────────
  const { when } = fmt;
  // La même, au milieu d'une phrase : « à 16 h 07 », « le 4 déc. »
  const whenIn = (at, now) => (at >= midnight(now) ? "à " : at < midnight(now, -6) ? "le " : "") + when(at, now);
  // Le nom d'une version dit déjà sa source.
  const byline = (x, now) => (x.version ? capital(when(x.at, now)) : x.source + ", " + when(x.at, now));
  const dayName = (at, now) => (at >= midnight(now) ? "Aujourd'hui" : at >= midnight(now, -1) ? "Hier" : capital(fmt.day(at)) + (at < midnight(now, -300) ? " " + new Date(at).getFullYear() : ""));
  function byDay(list, now) {
    const days = [];
    list.forEach((x) => {
      const label = dayName(x.at, now), last = days[days.length - 1];
      if (last && last.label === label) last.list.push(x); else days.push({ label, list: [x] });
    });
    return days;
  }

  // ── À lire d'abord ────────────────────────────────────────────────────
  // Des blocs { key, title, brief, foot, entries: [{ item, title, text, points,
  // later, meta, at }] } ; brief : des lignes, sans extrait. more, others : ce que
  // le premier article montre en plus sur un grand écran, son résumé ou les titres
  // des autres sources. Calculés avec les lectures connues à l'arrivée : ce qu'on
  // ouvre ne s'en va pas sous les yeux, il n'est simplement plus proposé à la
  // visite suivante.
  // Un extrait va jusqu'à most plutôt que de couper une phrase, et s'il faut la
  // couper, c'est à une virgule.
  function whole(s, max, most = max * 1.6) {
    if (s.length <= max) return s;
    const stops = (re, a, b) => [...s.matchAll(re)].map((m) => m.index).filter((n) => n > max * a && n < b), ends = (a, b) => stops(/[.!?]$|(?<!\s\d\d?)[.!?](?=\s)/g, a, b);
    const end = ends(.5, max).pop() || ends(1, most)[0] || ends(.4, max).pop(), pause = end ? 0 : stops(/[,;:](?=\s)/g, .6, max * 1.2).pop();
    return end ? s.slice(0, end + 1) : pause ? s.slice(0, pause).trimEnd() + "…" : excerpt(s, max);
  }
  const others = (n) => (n > 1 ? `Voir les ${n} autres` : "Voir l'autre");
  const gist = (x, max, most) => (x.version
    ? whole((newIn(x).length ? newIn(x) : notesOf(x)).map((s) => s.replace(/\.$/, "")).join(". "), max, most) || "Version publiée sans notes."
    : whole(A.ended(x.text, 60), max, most));
  // La raison d'un choix, en bref : sans le rappel de l'objectif qui l'ouvre
  // (« Tu veux apprendre à dessiner, et cet article montre… ») ni celui qui la
  // ferme (« …, ce qui t'aidera à progresser »). L'article ouvert la donne entière.
  const VERBS = "aborde|aide|annonce|apporte|détaille|donne|explique|explore|illustre|introduit|montre|offre|parle|permet|pose|présente|propose";
  const inShort = (why) => typo(capital(why.replace(/^[^.]{5,170}?(?:,| ;| et)(?: et)? (?=cet article )/i, "")
    .replace(new RegExp(`^cet article (?:te |t['’])?(?=(?:${VERBS})(?:ra)?\\s)`, "i"), "")
    .replace(/, (?:ce qui\b|une? [^.,]*?\b(?:toi|ton|ta|tes|tu|te|t['’])\b)[^.]*\.?$/i, ".")));
  function firstReads(m, tab, data, read) {
    const blocks = [], used = new Set();               // used : les sujets déjà proposés
    const stamp = (x) => byline(x, m.now);
    const add = (block) => { if (block.entries.length || block.foot) { blocks.push(block); block.entries.forEach((e) => used.add(keyOf(m, e.item.id))); } };
    const isNew = (x) => !read[x.id] && !used.has(keyOf(m, x.id));
    if (tab.first === "versions") {
      // Ce qui a suivi sans rien apporter : une phrase sur la fiche, trois mots sur une ligne.
      const names = (l) => { const v = l.map((x) => x.version.version).reverse(); return v.length > 2 ? v[0] + " à " + v[v.length - 1] : listOf(v); };
      const noted = (l) => l.some((x) => notesOf(x).length);
      const after = (l) => (!l.length ? null : l.length > 1 ? `Les ${names(l)}, sorties depuis, ${noted(l) ? "n'apportent que des corrections" : "n'ont pas de notes"}.` : `La ${names(l)}, sortie ${whenIn(l[0].at, m.now)}, ${noted(l) ? "n'apporte que des corrections" : "n'a pas de notes"}.`);
      const then = (h) => (h.later.length ? `puis ${names(h.later)}, ${noted(h.later) ? "corrections" : "sans notes"}` : fmt.plural(h.news.length, "nouveauté"));
      const { heads, quiet } = m.versions, left = heads.filter((h) => isNew(h.item));
      add({
        key: "versions", title: "Dernières versions",
        entries: left.map((h) => ({ item: h.item, title: h.title, points: h.news.map((s) => whole(s, 130, 170).replace(/\.$/, "")), text: gist(h.item, 210), later: after(h.later), then: then(h), meta: stamp(h.item) })),
        // Une semaine où rien n'apporte de neuf se dit aussi ; des nouveautés toutes lues, non.
        foot: quiet.length && (left.length || !heads.length) ? "Sans nouveauté\u00a0: " + [...new Set(quiet.map((x) => x.version.product))].map((p) => p + " " + listOf(quiet.filter((x) => x.version.product === p).map(({ version: w }) => (w.part ? w.part + " " : "") + w.version))).join(", ").replace(/ (?=\d)/g, "\u00a0") + "." : null,
      });
      add({ key: "posts", title: "À lire aussi", entries: m.items.filter((x) => !x.version && x.text && isNew(x)).slice(0, 6).map((x) => ({ item: x, text: gist(x, 180), meta: stamp(x) })) });
      return blocks;
    }
    if (tab.first === "picks") {
      const label = (data && data.selection) || {};
      add({
        key: "picks", title: capital(label.label || "Sélection"),
        entries: ((data && data.top) || []).filter((t) => t && t.picked && t._id && !read[t._id]).map((t) => {
          const why = tidy(t.why) || null, a = A.read({ title: t.title, source: t.source, summary: t.summary });
          const item = m.byId.get(t._id) || { ...a, id: t._id, at: Date.parse(t.fetch_iso) || m.now, url: t._url, source: a.source || "Source inconnue", cat: null, catLabel: null, kind: null };
          return { item: { ...item, why }, text: why ? inShort(why) : gist(item, 180), told: !!why, more: why && gist(item, 400), meta: stamp(item) };
        }),
      });
    }
    const lone = !blocks.length;
    const labs = () => add({ key: "labs", title: "Chez les labos", brief: true, entries: oneEach(m, m.items.filter((x) => x.cat === "updates" && m.now - x.at < 7 * DAY && isNew(x))).slice(0, 6).map((x) => ({ item: x, meta: stamp(x) })) });
    if (!lone) labs();
    const within = (days) => m.stories.filter((s) => s.shared && m.now - s.at < days * DAY && s.list.every(isNew));
    const elsewhere = (s) => s.list.filter((y, i) => y.source !== s.lead.source && s.list.findIndex((z) => z.source === y.source) === i).slice(0, 4).map((y) => ({ item: y, meta: stamp(y) }));
    // L'heure et la première source sont celles de l'article qu'on ouvrira.
    const names = (s) => [s.lead.source, ...s.sources.filter((n) => n !== s.lead.source)].map((n) => n.replace(/ /g, "\u00a0"));
    const asEntries = (list, big) => list.map((s, i) => ({
      item: s.lead, others: elsewhere(s), text: gist(s.lead, big && !i ? 330 : 170), short: big && !i ? gist(s.lead, 125, 240) : null,
      meta: `${capital(when(s.lead.at, m.now))}, ${fmt.plural(s.sources.length, "source")}\u00a0: ${names(s).slice(0, 5).join(", ")}${s.sources.length > 5 ? "…" : ""}`,
    }));
    const recent = within(2), shown = asEntries(recent.slice(0, lone ? 9 : 6), lone);
    // Anime et séries : trois sujets, les prochaines sorties, puis le reste.
    const cut = tab.works && m.releases.length ? 3 : 9;
    add({ key: "stories", title: lone ? "À lire d'abord" : "Repris par plusieurs sources", entries: shown.slice(0, cut) });
    add({ key: "stories-2", title: "Autres sujets", entries: shown.slice(cut) });
    if (tab.first === "picks" && lone) labs();
    if (!recent.length) add({ key: "week", title: "Cette semaine", entries: asEntries(within(7).slice(0, 6)) });
    if (used.size < 3) {
      const seen = new Set();
      add({ key: "late", title: "Derniers arrivés", entries: oneEach(m, m.items.filter((x) => isNew(x) && x.text)).filter((x) => !seen.has(x.source) && seen.add(x.source)).slice(0, 9).map((x, i) => ({ item: x, text: gist(x, i ? 170 : 330), short: i ? null : gist(x, 125, 240), meta: stamp(x) })) });
    }
    return blocks;
  }
  // Une ligne par sujet : son article le plus récent parmi ceux qu'on montre.
  const titleOf = (m, x) => (m.storyOf.get(x.id) || {}).title || x.title;
  const keyOf = (m, id) => { const s = m.storyOf.get(id); return s ? s.id : id; };
  const oneEach = (m, list) => { const seen = new Set(); return list.filter((x) => { const k = keyOf(m, x.id); return !seen.has(k) && seen.add(k); }); };

  // La nouvelle, en une phrase, sous le titre de l'onglet. La sélection du jour
  // passe d'abord : tant qu'elle attend, tout n'est pas lu.
  function newsLine(m, front, read, selection) {
    const fresh = m.items.filter((x) => m.now - x.at <= DAY), last = m.items[0];
    const picks = front.find((b) => b.key === "picks"), left = picks ? picks.entries.filter((e) => !read[e.item.id]).length : 0;
    // Passé hier, le jour suffit.
    const since = (at) => whenIn(at, m.now).replace(at < midnight(m.now, -1) ? / à .*$/ : "", ""), age = selection && selection.age;
    const chosen = age == null ? "" : age > 1 ? " " + since(Date.parse(selection.date + "T12:00")) : age === 1 ? " hier" : " aujourd'hui";
    if (left) return (left < picks.entries.length ? "Encore " : "") + fmt.plural(left, "article choisi pour toi", "articles choisis pour toi") + chosen;
    if (!fresh.length) return "Rien de neuf depuis " + since(last.at);
    if (fresh.every((x) => read[x.id])) return "Tout est lu depuis hier";
    const out = m.versions.heads.find((h) => m.now - h.item.at <= 2 * DAY);
    if (out) return `${out.title} ${out.twin ? "sont sortis" : "est sorti"} ${since(out.item.at)}`;
    const shared = m.stories.filter((s) => s.shared && s.fresh).length;
    if (shared > 1) return fmt.n(shared) + " sujets dans plusieurs sources depuis hier";
    return `Dernier article ${whenIn(last.at, m.now)}, ${last.source}`;
  }

  // ── Pièces ────────────────────────────────────────────────────────────
  // « Annuler » prend la place de ce qu'on vient de toucher : « Tout marquer lu »,
  // ou l'article qu'on vient d'archiver. short : le mot seul, le reste se lit au
  // survol et par un lecteur d'écran ; la rangée garde sa hauteur. Le second clic d'un
  // double clic tombe dessus : il ne défait pas le premier.
  const Undo = ({ onUndo, short, children }) => (
    <p className="vl-undo" role="status"><span className={short ? "u-sr" : undefined}>{children}</span><Btn size="sm" kind="bare" icon="undo" title={short ? children : undefined} autoFocus onClick={(e) => { if (e.detail < 2) onUndo(); }}>Annuler</Btn></p>
  );
  // « claude-opus-5-6 », « GPT-5.2 » ou « Paris-Nice » ne se coupent pas au trait
  // d'union, tant que le mot reste court pour une colonne étroite.
  const ids = (s) => String(s || "").split(/((?<![\p{L}\d-])[\p{L}\d]+(?:-[\p{L}\d.]+)+(?![\p{L}\d-]))/u).map((w, i) => (i % 2 && w.length < 21 ? <span key={i} className="vl-id">{w}</span> : w));
  // Un titre en grand. Le navigateur n'équilibre pas plus de six lignes : dans un
  // titre très long, les deux derniers mots se tiennent, aucun ne finit seul.
  const heads = (s) => <span className="vl-head">{ids(fmt.apos(String(s || "")).replace(/^(.{125,}) (?=\S{1,12}$)/, "$1\u00a0"))}</span>;
  // Une ligne de l'instrument qui mène quelque part le montre : son chevron tient au dernier mot.
  const opens = (value) => { const i = value.lastIndexOf(" ") + 1; return <>{value.slice(0, i)}<span className="vl-id">{value.slice(i)}<Icon name="chevron_right" size={16} className="vl-go-mark" /></span></>; };
  const Kept = () => <span className="vl-kept"><Icon name="bookmark_filled" size={14} /><span className="u-sr">Gardé, </span></span>;

  function Story({ entry, id, big, read, onOpen }) {
    // short : l'extrait du Duo ouvert, où la place manque pour l'autre.
    const { item, points } = entry, dim = !!read[item.id], kept = dim && read[item.id].kept, short = entry.short && entry.short !== entry.text ? entry.short : null;
    return (
      <li className={cx("vl-story", big && "is-big", dim && "is-dim")}>
        <h3><button type="button" data-id={id} onClick={() => onOpen(item.id)}>{heads(entry.title || item.title)}</button></h3>
        {points ? <ul className="vl-points">{points.slice(0, big ? 5 : 3).map((p, i) => <li key={i}>{ids(p)}</li>)}</ul>
          : entry.text ? <p className={cx("u-prose vl-story-text", entry.told && "is-why", short && "is-long")}>{ids(entry.text)}</p> : null}
        {short ? <p className="u-prose vl-story-text is-short">{ids(short)}</p> : null}
        {big && entry.more ? <p className="u-prose vl-story-text vl-wide">{ids(entry.more)}</p> : null}
        <p className="u-note">{kept ? "Gardé. " : dim ? "Lu. " : ""}{entry.meta}{points && points.length > 2 ? `, ${fmt.n(points.length)} nouveautés` : ""}{entry.later ? `. ${entry.later}` : ""}</p>
        {big && entry.others && entry.others.length ? (
          <List className="vl-wide">{entry.others.map((e) => <Row key={e.item.id} title={ids(e.item.title)} meta={e.meta} dim={dim} onClick={() => onOpen(e.item.id)} />)}</List>
        ) : null}
      </li>
    );
  }
  // La fiche tant que rien n'est choisi : une première page.
  function Front({ m, blocks, releases, ahead, read, gone, onOpen }) {
    if (!blocks.length && !releases.length) return <Empty icon="check" title="Rien à lire d'urgence">Le reste est dans la liste.</Empty>;
    const agenda = releases.length ? <Section title="Prochaines sorties" count={releases.length} className="is-side"><Agenda releases={releases} view={ahead} /></Section> : null;
    return (
      <div className="vl-fronts">
        {blocks.map((b, i) => (
          <React.Fragment key={b.key}>
            <Section title={b.title} className={b.brief ? "is-side" : undefined}>
              {b.brief
                ? <List className="vl-brief">{b.entries.map((e) => gone(e.item) || <Brief key={e.item.id} entry={e} id={keyOf(m, e.item.id)} read={read} onOpen={onOpen} />)}</List>
                : b.entries.length ? <ul className="vl-stories">{b.entries.map((e, j) => gone(e.item) || <Story key={e.item.id} entry={e} id={keyOf(m, e.item.id)} big={!i && !j} read={read} onOpen={onOpen} />)}</ul> : null}
              {b.foot ? <p className="u-note vl-foot">{b.foot}</p> : null}
            </Section>
            {i ? null : agenda}
          </React.Fragment>
        ))}
        {blocks.length ? null : agenda}
      </div>
    );
  }
  const Brief = ({ entry, id, read, onOpen }) => <Row title={<span data-id={id}>{ids(entry.item.title)}</span>} meta={entry.meta} dim={!!read[entry.item.id]} onClick={() => onOpen(entry.item.id)} />;

  // Les sorties annoncées, mois par mois ; une ligne se déplie sur le synopsis. view :
  // ce qui est déplié, tenu par l'onglet, car l'agenda passe de la fiche à la fenêtre.
  // `seen` : quand la source des annonces a répondu pour la dernière fois. Figée, elle le dit.
  function Agenda({ releases, view: [{ limit, unfolded }, setView] }) {
    const fold = (id, on) => setView((v) => (v.unfolded.includes(id) === on ? v : { ...v, unfolded: on ? v.unfolded.concat(id) : v.unfolded.filter((x) => x !== id) }));
    const months = [];
    releases.slice(0, limit).forEach((r) => {
      const label = r.at === Infinity ? "Date inconnue" : r.year ? `En ${r.year}, sans mois connu` : capital(new Date(r.at).toLocaleDateString("fr-FR", { month: "long", year: "numeric" })), last = months[months.length - 1];
      if (last && last.label === label) last.list.push(r); else months.push({ label, list: [r] });
    });
    const seen = Math.max(...releases.map((r) => r.seen || 0));
    return (
      <div className="vl-agenda">
        {seen && Date.now() - seen > 3 * DAY ? <p className="u-note">Annonces relevées pour la dernière fois le {fmt.dayShort(seen)}{"\u00a0"}: une date a pu changer depuis.</p> : null}
        {months.map((mo) => (
          <section key={mo.label}>
            <h3 className="u-h3">{mo.label}</h3>
            {mo.list.map((r) => (
              <details key={r.id} className="vl-release" open={unfolded.includes(r.id)} onToggle={(e) => fold(r.id, e.currentTarget.open)}>
                <summary>
                  <span className="vl-release-title">{r.title}</span>
                  <span className="u-note">{[r.exact && fmt.dayShort(r.at), r.kind, r.studio].filter(Boolean).join(", ")}</span>
                  <Icon name="chevron_down" size={18} className="u-fold-mark" />
                </summary>
                <div className="vl-release-body">
                  <p>{r.text || "Pas encore de synopsis."}</p>
                  <Ext href={r.url} className="u-link">Voir la fiche {r.site}</Ext>
                </div>
              </details>
            ))}
          </section>
        ))}
        <Rest left={releases.length - limit} by={PACK} fem onMore={() => setView((v) => ({ ...v, limit: v.limit + PACK }))} />
      </div>
    );
  }

  // Sous le titre, une ligne : rubrique, source, format, heure. La source filtre
  // la liste ; la version d'avant s'ouvre.
  function Article({ x, title, m, tab, opened, after, onOpen, onSource }) {
    const story = m.storyOf.get(x.id), twin = (story && story.twin) || null, rest = story && !twin ? story.list.filter((y) => y.id !== x.id) : [];
    const cat = tab.by === "source" ? null : x.catLabel, kind = x.kind && KINDS.find((k) => k.id === x.kind);
    const prior = x.version ? m.items.find((y) => y.version && y.at < x.at && productOf(y) === productOf(x)) : null;
    const row = (y) => <Row key={y.id} title={ids(titleOf(m, y))} meta={byline(y, m.now)} dim={opened.has(y.id)} onClick={() => onOpen(y.id)} />;
    return (
      <>
        <h2 className="vl-title" tabIndex={-1}>{heads(title)}</h2>
        <p className="vl-from">
          {cat ? cat + ", " : null}
          {x.version ? null : <><button type="button" className="u-link" title={`Ne voir que ${x.source}`} onClick={() => onSource(x.source)}>{x.source}</button>, </>}
          {kind ? (cat || !x.version ? kind.one.toLowerCase() : kind.one) + ", " : null}
          {x.version && !cat && !kind ? capital(when(x.at, m.now)) : when(x.at, m.now)}
          {prior ? <>, après la <button type="button" className="u-link" title={`Version d'avant : ${prior.version.version}`} onClick={() => onOpen(prior.id)}>{prior.version.version}</button></> : null}
        </p>
        <div className="u-prose vl-text">
          {x.why ? <p><strong>Choisi pour toi.</strong> {ids(typo(x.why))}</p> : null}
          {x.notes && x.text ? x.notes.map((g, i) => (
            <React.Fragment key={i}>
              {g.title ? <h3>{g.title}</h3> : null}
              <ul>{g.items.map((n, j) => <li key={j}>{ids(n)}</li>)}</ul>
            </React.Fragment>
          )) : <p>{x.text ? ids(A.ended(x.text, 30)) : x.version ? "Version publiée sans notes." : "La source n'a pas fourni de résumé."}</p>}
        </div>
        {twin ? <Section title="Publiée avec"><List><Row title={twin.title} meta="Presque les mêmes notes, sur GitHub" href={twin.url} trail={<Icon name="external" size={16} />} /></List></Section> : null}
        {rest.length ? <Section title="Aussi traité par"><List className="vl-brief">{rest.map(row)}</List></Section> : null}
        {after.length ? <Section title="À lire ensuite"><List className="vl-brief">{after.map(row)}</List></Section> : null}
      </>
    );
  }

  // Toutes les sources chargées, les plus actives du jour d'abord. Les nombres
  // sont ceux des lignes que la liste montrera.
  function Sources({ m, read, onPick, onClose }) {
    const live = m.items.filter((x) => !(read[x.id] && read[x.id].archived));
    const rows = [...new Set(live.map((x) => x.source))].map((name) => {
      const list = oneEach(m, live.filter((x) => x.source === name));
      return { name, last: list[0].at, total: list.length, fresh: list.filter((x) => m.now - x.at <= DAY).length };
    }).sort((a, b) => b.fresh - a.fresh || b.last - a.last);
    return (
      <Sheet open onClose={onClose} title="Sources" meta={`${fmt.plural(rows.length, "source")}, de la plus active depuis hier à la plus calme`}>
        <List>
          {rows.map((s) => <Row key={s.name} title={s.name} meta={`${s.fresh ? fmt.n(s.fresh) : "Rien"} depuis hier, ${fmt.n(s.total)} en tout`} trail={fmt.ago(s.last)} onClick={() => onPick(s.name)} />)}
        </List>
      </Sheet>
    );
  }

  // ── L'onglet ──────────────────────────────────────────────────────────
  const NO_FILTER = { cats: [], kind: null, source: null, unread: false, shelf: null };
  const SHELVES = { kept: "gardé", archived: "archivé" };
  // Ce que le téléphone met en tête de la liste : le premier bloc de la fiche, et
  // celui qui le complète ; rien si ce sont les derniers arrivés, qu'elle dit déjà.
  // Partout « À lire d'abord », sauf un jour calme, où le titre dit d'où il vient.
  const LEADS = { versions: ["versions", "posts"], stories: ["stories", "stories-2"], late: [] };
  // Le premier élément visible, dans l'ordre des sélecteurs donnés.
  const visible = (css) => [].concat(css).flatMap((c) => [...document.querySelectorAll(c)]).find((el) => el.getClientRects().length);

  function PanelVeille({ data, onNavigate, corpus }) {
    const tab = TABS[corpus], { name, catLabel } = tab, v = window[corpus];
    const [read, mark, unmark] = useRead();
    const rows = useRows(tab.rows);
    const m = useMemo(() => (v && rows ? modelOf(v, rows, tab) : null), [v && v.feed, rows]);
    // Rouvert dans les dix minutes, l'onglet est tel qu'on l'a quitté : ses filtres,
    // sa liste, l'article ouvert, et « À lire d'abord » avec ce qu'on y a lu.
    const useView = (part, start) => useKept(`veille.${corpus}.${part}`, start);
    const [atOpen] = useView("known", read);           // les lectures connues à l'arrivée
    const allBlocks = useMemo(() => (m ? firstReads(m, tab, data, atOpen) : []), [m, data && data.top]);
    useOldKept(corpus, m, read, mark);

    // open : { id, from: "front" ou "list", at }, ou { id: "agenda" }. at : son rang
    // dans la file. last : le même, fiche refermée, pour que J et K reprennent là
    // où l'on en était.
    const [open, setOpen] = useView("open", null);
    const [last] = useView("last", () => ({ current: null }));
    const [opened] = useView("opened", () => new Set());   // ouverts pendant cette visite
    const [seen, setSeen] = useView("seen", []);       // ouverts depuis que « Non lus » est allumé : ils restent en place
    const [span, setSpan] = useView("span", null);
    const [f, setF] = useView("filter", NO_FILTER);
    const [limit, setLimit] = useView("limit", PACK);
    const [undo, setUndo] = useState(null);            // le dernier geste annulable : { where, from, item, n, ids, run }
    const [listing, setListing] = useState(false);     // la fenêtre des sources
    const [allFirst, setAllFirst] = useView("first", false);   // téléphone : tout « À lire d'abord », pas seulement trois
    const ahead = useView("agenda", { limit: PACK, unfolded: [] });   // les prochaines sorties
    const listTop = useRef(null);

    // Ce qui avait le focus vient de disparaître : il va là où l'on continue.
    const aim = useRef(null);
    useLayoutEffect(() => {
      const el = aim.current && document.activeElement === document.body && visible(aim.current);
      aim.current = null;
      if (el) (el.closest("button") || el).focus({ preventScroll: true });
    });
    // Une ligne que « À lire d'abord » montre déjà se retrouve là-haut.
    const PERIOD = [".vl-all .u-seg-btn[tabindex='0']", ".vl-shelf button"], FIRST = ":is(.vl-first, .vl-fronts)";
    const spotOf = (s) => (s ? (s.from === "front" ? [FIRST] : [".vl-all", FIRST]).map((box) => `${box} [data-id="${CSS.escape(s.key)}"]`) : []).concat(PERIOD);

    // Ce qu'on vient de choisir ne reste pas sous le bord : si la première ligne
    // commence trop bas (ou trop haut, touché en bout de liste), la liste monte ;
    // une étagère, souvent courte, reprend la page depuis son titre. « top » : on
    // arrive d'une fenêtre ou de la fiche, la liste monte d'un coup.
    const moved = useRef(false);
    useLayoutEffect(() => {
      const go = moved.current, row = go && listTop.current && visible([".vl-all .u-strip", ".vl-all .u-empty"]);
      moved.current = false;
      if (!row) return;
      const y = row.getBoundingClientRect().top;
      if (go === "top" || y < 0 || y > window.innerHeight * 2 / 3) (f.shelf ? visible(".vl .u-head") : listTop.current).scrollIntoView({ block: "start", behavior: go === "top" ? "instant" : glide() });
    });
    const filter = (next, period) => {
      setF((cur) => ({ ...cur, ...next })); if (period) setSpan(period);
      setLimit(PACK); setSeen([]); setUndo((u) => (u && u.where === "all" ? u : null)); last.current = null; aim.current = PERIOD; moved.current = true;
    };

    // Par défaut les dernières 24 heures ; un onglet muet depuis plus longtemps
    // s'ouvre sur tout ce qu'on a.
    const active = m && m.items.length ? m.spans.find((s) => s.value === span) || (m.now - m.items[0].at <= DAY ? m.spans[0] : m.spans[m.spans.length - 1]) : null;
    const isArchived = (x) => !!(read[x.id] && read[x.id].archived);
    const key = (x) => (m ? keyOf(m, x.id) : x.id), family = (x) => (m.storyOf.get(x.id) || { list: [x] }).list;
    const isGone = (x, from) => !!undo && undo.from === from && undo.where === key(x);
    // « À lire d'abord », moins ce qu'on archive.
    const front = useMemo(() => allBlocks.map((b) => ({ ...b, entries: b.entries.filter((e) => !isArchived(e.item) || isGone(e.item, "front")) })).filter((b) => b.entries.length || b.foot), [allBlocks, read, undo]);
    const entries = useMemo(() => front.flatMap((b) => b.entries.map((e) => e.item)), [front]);
    const shelves = useMemo(() => {
      if (!m) return { kept: [], archived: [] };
      const kept = Object.entries(read).filter(([, e]) => e && e.kept).map(([id, e]) => m.byId.get(id) || (e.item && e.item.corpus === corpus ? { ...e.item, id } : null)).filter(Boolean);
      return { kept: kept.sort((a, b) => b.at - a.at), archived: oneEach(m, m.items.filter(isArchived)) };
    }, [m, read]);
    // Chaque nombre est celui des lignes qu'on verra en le touchant, les autres
    // filtres restant en place : une par sujet, sans les archivés.
    const facets = useMemo(() => {
      if (!active) return null;
      const live = m.items.filter((x) => !isArchived(x));
      const lines = (next) => {
        const g = { ...f, ms: active.ms, ...next };
        return oneEach(m, live.filter((x) => m.now - x.at <= g.ms && (!g.kind || x.kind === g.kind) && (!g.source || x.source === g.source) && (!g.cats.length || g.cats.includes(x.cat))));
      };
      const count = (next) => { const l = lines(next); return f.unread ? l.filter((x) => !read[x.id]).length : l.length; };
      return {
        lines: lines({}), spans: m.spans.map((s) => ({ ...s, count: count({ ms: s.ms }) })),
        cats: m.cats.map((c) => ({ ...c, count: count({ cats: [c.id] }) })), kinds: KINDS.map((k) => ({ ...k, count: count({ kind: k.id }) })),
        source: f.source ? count({}) : 0, busy: m.busy && lines({ ...NO_FILTER, ...m.busy.filter, ms: DAY }).length ? m.busy : null,
      };
    }, [m, read, active, f]);
    const list = useMemo(() => (!facets ? [] : f.shelf ? shelves[f.shelf] : facets.lines.filter((x) => !f.unread || !read[x.id] || seen.includes(key(x)))), [facets, shelves, f, seen]);

    // La fiche ouverte. Un article choisi garde sa raison (why), d'où qu'on l'ouvre.
    const x = open && m ? entries.find((y) => y.id === open.id) || m.byId.get(open.id) || shelves.kept.find((y) => y.id === open.id) || null : null;
    const entry = (x && read[x.id]) || {};
    const queueOf = (from) => (from === "front" ? entries.filter((y) => !isGone(y, from)) : list);
    const rankIn = (queue, k) => queue.findIndex((y) => y.id === k || key(y) === k);
    const step = (by) => {
      const spot = (x && open) || last.current || { from: "list", at: 0 }, queue = queueOf(spot.from), known = spot.key ? rankIn(queue, spot.key) : -1;
      // Archivé, ou pas encore ouvert : le suivant est celui qui tient sa place.
      const to = queue[known >= 0 ? known + by : spot.at + (by > 0 ? 0 : -1)];
      return to ? to.id : null;
    };
    const next = x ? step(1) : null;
    // Sous l'article : ce qui reste à lire de « À lire d'abord », puis de la liste.
    const after = [];
    if (x) for (const y of [...entries, ...list]) if (after.length < 6 && !read[y.id] && key(y) !== key(x) && !after.some((z) => key(z) === key(y))) after.push(y);

    // Ouvrir un article lit son sujet. Relire ce que « Tout marquer lu » vient de
    // passer le garde lu si l'on annule ; un article passé dans la Revue devient lu.
    const show = (id, from = "list") => {
      if (!id) return false;
      const story = m.storyOf.get(id), to = story && story.twin ? story.lead.id : id;      // deux paquets, les mêmes notes : les plus complètes
      const spot = { id: to, from, key: from === "list" && f.shelf === "kept" ? to : keyOf(m, to) };
      const at = rankIn(queueOf(from), spot.key);
      spot.at = Math.max(0, at);
      last.current = spot;
      opened.add(to);
      setOpen(spot);
      const ids = story ? story.list.map((y) => y.id) : [to], fresh = ids.filter((i) => !read[i]), pending = undo && undo.where === "all" ? undo.ids : [];
      if (fresh.length) { mark(fresh); setSeen((s) => s.concat(spot.key)); }
      ids.filter((i) => read[i] && (read[i].action === "skip" || pending.includes(i))).forEach((i) => {
        const { ts, action, ...rest } = read[i];
        mark(i, action && action !== "skip" ? { ...rest, action } : rest);
      });
      if (from === "list" && at >= limit) setLimit(Math.ceil((at + 1) / PACK) * PACK);
      aim.current = ".vl-title";
    };
    const close = () => { aim.current = x ? spotOf(open) : ".vl-dash button"; setOpen(null); };

    const offer = (what, back, focus) => setUndo({ ...what, run: () => { aim.current = focus; back(); setUndo(null); } });
    const waiting = facets ? facets.lines.filter((y) => !read[y.id]) : [];
    const markAll = () => {
      const ids = waiting.flatMap(family).map((y) => y.id).filter((id) => !read[id]);
      setSeen((s) => s.concat(waiting.map(key)));   // sous « Non lus », les lignes restent en place, grisées
      offer({ where: "all", n: waiting.length, ids }, mark(ids), ".vl-mark");
    };
    // Un message à la fois : le précédent s'efface, et son « Annuler » avec lui.
    const canUndo = (message, back) => toast(message, { action: { label: "Annuler", onClick: back }, duration: 6000 });
    const toggleRead = () => {
      if (!x) return false;
      const ids = family(x).map((y) => y.id);
      if (!read[x.id]) { mark(ids.filter((id) => !read[id])); toast("Article marqué lu"); return; }
      // Le reste du sujet redevient à lire avec lui, sauf ce qu'on a rangé à part.
      const back = unmark(ids.filter((id) => id === x.id || !read[id] || !(read[id].kept || (read[id].archived && !entry.archived))));
      if (entry.kept || entry.archived) canUndo(`Article marqué non lu, retiré des ${entry.kept ? "articles gardés" : "archives"}`, back); else toast("Article marqué non lu");
    };
    const toggleKept = () => {
      if (!x) return false;
      const { ts, kept, item, ...rest } = entry, { id } = x;
      if (kept) { canUndo("Article retiré des articles gardés", mark(id, { ...rest, ts })); return; }
      mark(id, { ...rest, kept: true, item: keepsake(corpus, x) });
      toast("Article gardé");
    };
    // Archiver range tout le sujet : sa ligne ne revient pas sous un autre titre.
    const toggleArchived = () => {
      if (!x) return false;
      const was = !!entry.archived, undos = family(x).map((y) => { const { archived, ...e } = read[y.id] || {}; return mark(y.id, was ? e : { ...e, archived: true }); });
      const back = () => undos.forEach((run) => run());
      if (was) { toast("Article désarchivé"); return; }
      // L'article laisse sa place à « Annuler ». Ouvert depuis « À lire ensuite »,
      // il n'en a pas toujours à l'écran : le message bref prend le relais.
      const spot = { from: open.from, key: key(x) }, face = (open.from === "front" ? entries : list.slice(0, limit)).find((y) => key(y) === spot.key);
      if (face) offer({ where: spot.key, from: open.from, item: face }, back, spotOf(spot)); else { setUndo(null); canUndo("Article archivé", back); }
      setOpen(null);
    };
    // Depuis l'instrument ou les sources : pose le filtre, puis montre la liste.
    const pick = (only, period) => { filter({ ...NO_FILTER, ...only }, period); moved.current = "top"; };
    const shelve = (shelf) => { filter({ ...NO_FILTER, shelf }); moved.current = !!shelf; };

    const keys = {
      j: () => show(step(1), (last.current || {}).from),
      k: () => show(step(-1), (last.current || {}).from),
      m: toggleRead, g: toggleKept, e: toggleArchived,
      o: () => { const a = document.querySelector(".vl-go"); if (!a) return false; a.click(); },
    };
    // Dans une fenêtre étroite, l'article s'ouvre par-dessus la liste : ses
    // boutons annoncent ces touches, elles y répondent aussi.
    useKeys({ ...keys, Escape: () => { if (!open || document.querySelector("dialog[open]")) return false; close(); } }, ".vl-act");

    if (!active) {
      const loading = v && !rows;
      return (
        <Page className="vl"><Band>
          <Head title={name} meta={loading ? null : "Aucun article arrivé"} />
          {loading ? <Skeleton rows={6} /> : <Empty icon="paper" title="Rien à lire pour l'instant" action={<Btn onClick={() => onNavigate("sante")}>Voir l'état des sources</Btn>}>La collecte n'a rien ramené, ou elle est en panne.</Empty>}
        </Band></Page>
      );
    }

    const { releases } = m, soon = releases[0];
    // Seuls les choix qui mènent quelque part, et ceux qui sont allumés.
    const cats = facets.cats.filter((c) => c.count || f.cats.includes(c.id)), kinds = facets.kinds.filter((k) => tab.kinds && (k.count || f.kind === k.id));
    // Sur téléphone, « À lire d'abord » passe avant tout le reste.
    const lead = front[0] ? LEADS[front[0].key] || [front[0].key] : [], first = front.filter((b) => lead.includes(b.key)).flatMap((b) => b.entries);
    // Trois sujets sur le téléphone fermé, cinq sur le Duo ouvert en portrait ; la
    // liste, au-dessous, ne les redit pas tant qu'aucun filtre n'est posé.
    const told = f.cats.length || f.kind || f.source || f.unread || f.shelf ? [] : first.slice(0, allFirst ? undefined : 5).map((e) => key(e.item));
    const toldAt = (y) => { const i = told.indexOf(key(y)); return i < 0 ? null : allFirst || i < 3 ? "is-told" : "is-told-wide"; };
    const labs = front.find((b) => b.key === "labs"), firstTitle = front[0] && (/^(?:week|labs)$/.test(front[0].key) ? front[0].title : "À lire d'abord");
    const gone = (y, from) => (isGone(y, from) ? <li key={key(y)} className="vl-gone"><Undo onUndo={undo.run}>Article archivé</Undo></li> : null);
    const strip = (y, from, e) => {
      const story = m.storyOf.get(y.id), k = from === "list" && f.shelf === "kept" ? y.id : key(y), why = from === "front" && (y.version ? gist(y, 130, 170) : e && e.told && e.text);
      const where = y.version ? (from === "front" ? e && e.then : gist(y, 120, 130)) : y.source + (story ? " " + `et ${fmt.plural(story.sources.length - 1, "autre")}`.replace(/ /g, "\u00a0") : "") + (tab.showCat && y.catLabel && from === "list" && !y.source.includes(y.catLabel) ? ", " + y.catLabel.toLowerCase() : "");
      const kept = !f.shelf && family(y).some((z) => read[z.id] && read[z.id].kept);
      return gone(y, from) || (
        <Strip key={k} data-id={k} title={<>{f.shelf || read[y.id] ? null : <span className="u-sr">Non lu : </span>}{ids(titleOf(m, y))}</>}
          dim={!!read[y.id] && !f.shelf} on={from === "list" && !!x && open.from !== "front" && (k === x.id || k === key(x))} className={cx(why ? "vl-pick" : y.version && "vl-version", from === "list" && toldAt(y))}
          meta={why ? <><span className="vl-why">{ids(why)}</span><span>{where}</span></> : y.version ? ids(where) : where} trail={<>{kept ? <Kept /> : null}{from === "front" ? when(y.at, m.now) : fmt.time(y.at)}</>} onClick={() => show(y.id, from)} />
      );
    };
    const link = x && window.cockpitNav && window.cockpitNav.safeExternalUrl(x.url), heading = x && titleOf(m, x);
    // Un article qu'on vient d'archiver garde sa place dans la liste, le temps d'annuler.
    const ghost = !f.shelf && undo && undo.from === "list" ? undo.item : null, at = ghost ? list.findIndex((y) => y.at < ghost.at) : -1;
    const shown = ghost ? (at < 0 ? [...list, ghost] : [...list.slice(0, at), ghost, ...list.slice(at)]) : list;
    // Ce qui publie plus que d'habitude, et la pastille de sa rubrique s'il en a une.
    const { busy } = facets, rising = busy && busy.filter.cats ? busy.filter.cats[0] : null;

    return (
      <Split
        className="vl" title={heading ? heads(heading) : open && open.id === "agenda" ? "Prochaines sorties" : firstTitle || tab.name} itemKey={open && open.id} onClose={close}
        empty={<Front m={m} blocks={front} releases={releases} ahead={ahead} read={read} gone={(y) => gone(y, "front")} onOpen={(id) => show(id, "front")} />}
        detail={open && (x || open.id === "agenda") ? (
          <>
            <Btn kind="bare" size="sm" icon="chevron_left" className="vl-back" onClick={close}>{front[0] ? front[0].title : "Retour"}</Btn>
            {x ? <Article x={x} title={heading} m={m} tab={tab} opened={opened} after={after}
              onOpen={(id) => show(id, keyOf(m, id) === key(x) ? open.from : entries.some((y) => key(y) === keyOf(m, id)) ? "front" : "list")} onSource={(source) => { pick({ source }, "all"); setOpen(null); }} />
              : <><h2 className="vl-title" tabIndex={-1}>Prochaines sorties</h2><Agenda releases={releases} view={ahead} /></>}
          </>
        ) : null}
        foot={x ? (
          <>
            {link ? <Ext href={x.url} className="u-btn is-solid vl-go"><span className="u-btn-text">{x.version ? "Lire les notes" : "Lire l'article"}</span><Icon name="external" size={16} /></Ext> : null}
            <Btn className="vl-act" icon={entry.kept ? "bookmark_filled" : "bookmark"} label={entry.kept ? "Retirer des articles gardés" : "Garder"} title={entry.kept ? "Retirer des articles gardés (G)" : "Garder (G)"} onClick={toggleKept}>{entry.kept ? "Retirer" : "Garder"}</Btn>
            <Btn className="vl-act" label={read[x.id] ? "Marquer non lu" : "Marquer lu"} title={read[x.id] ? "Marquer non lu (M)" : "Marquer lu (M)"} onClick={toggleRead}><Icon name={read[x.id] ? "envelope_open" : "envelope"} size={18} /><span className="vl-word">{read[x.id] ? "Marquer non lu" : "Marquer lu"}</span></Btn>
            <Btn className="vl-act" icon="archive" label={entry.archived ? "Désarchiver" : "Archiver"} title={entry.archived ? "Désarchiver (E)" : "Archiver (E)"} onClick={toggleArchived}>{entry.archived ? "Désarchiver" : "Archiver"}</Btn>
            <Btn className="vl-act" iconEnd="chevron_right" label="Article suivant" title="Article suivant (J)" disabled={!next} onClick={() => show(next, open.from)}>Suivant</Btn>
          </>
        ) : null}
      >
        <Head title={name} meta={newsLine(m, front, read, data && data.selection)}
          actions={shelves.kept.length || f.shelf === "kept" ? <Chip icon="bookmark_filled" className={cx("vl-saved", name.length > 12 && "is-tight")} title="Articles gardés" on={f.shelf === "kept"} count={shelves.kept.length} onClick={() => shelve(f.shelf === "kept" ? null : "kept")}>Gardés</Chip> : null} />
        {tab.first === "picks" && data && (data.failed || []).includes("daily_picks") ? <window.Shell.UnreadNotice what={["la sélection du jour"]} onRetry={() => window.location.reload()} /> : null}

        {first.length && !f.shelf ? (
          <Section title={firstTitle} className="vl-first"
            actions={!allFirst && first.length > 3 ? <Btn size="sm" kind="bare" className={first.length > 5 ? undefined : "is-narrow"} onClick={(e) => { aim.current = `.vl-first li:nth-child(${1 + [...e.currentTarget.closest(".vl-first").querySelectorAll("li")].filter((li) => li.getClientRects().length).length}) > button`; setAllFirst(true); }}>
              <span className="is-narrow">{others(first.length - 3)}</span>{first.length > 5 ? <span className="is-wide">{others(first.length - 5)}</span> : null}</Btn> : null}>
            <Strips label={firstTitle} className={allFirst ? undefined : "is-some"}>{first.slice(0, allFirst ? undefined : 5).map((e) => strip(e.item, "front", e))}</Strips>
          </Section>
        ) : null}
        {labs && !lead.includes("labs") && !f.shelf ? <Section title={labs.title} className="vl-first vl-mid"><List className="vl-brief">{labs.entries.map((e) => gone(e.item, "front") || <Brief key={e.item.id} entry={e} id={key(e.item)} read={read} onOpen={(id) => show(id, "front")} />)}</List></Section> : null}

        {(busy || soon) && !f.shelf ? (
          <Glass label="Repères" className={cx("vl-dash", !busy ? "is-agenda" : rising && "is-echo")}>
            <Lines items={[
              busy ? { key: "busy", label: "En hausse", value: opens(busy.line), title: busy.title, onClick: () => pick(busy.filter, "1") } : null,
              soon ? { key: "agenda", label: "Prochaines sorties", value: opens(`${fmt.n(releases.length)}, ${dueFrom(soon, m.now)}`), onClick: () => setOpen({ id: "agenda" }) } : null,
            ]} />
          </Glass>
        ) : null}

        <section ref={listTop} className="vl-all">
          {f.shelf ? (
            <div className="u-section-head vl-shelf"><h2 className="u-h2">Articles {SHELVES[f.shelf]}s</h2><Btn size="sm" kind="bare" icon="chevron_left" label="Revenir à la liste" onClick={() => shelve(null)}>Revenir<span className="is-wide"> à la liste</span></Btn></div>
          ) : (
            <>
              <h2 className="u-sr">Articles</h2>
              <div className="vl-bar">
                <Seg label="Période" options={facets.spans} value={active.value} onChange={(s) => filter({}, s)} />
                <Btn kind="bare" icon="antenna" label="Sources" title="Ne voir qu'une source" onClick={() => setListing(true)}>Sources</Btn>
              </div>
              <div className="vl-filters">
                <Chips label={`Filtrer par ${catLabel.toLowerCase()}`} className="is-scroll">
                  {f.source ? <Chip on icon="x" count={facets.source} onClick={() => filter({ source: null })}>{f.source}</Chip> : null}
                  {cats.length > 1 || f.cats.length ? cats.map((c) => (
                    <Chip key={c.id} icon={c.id === rising ? "arrow_up" : undefined} title={c.id === rising ? busy.title : undefined} on={f.cats.includes(c.id)} count={c.count} onClick={() => filter({ cats: f.cats.includes(c.id) ? f.cats.filter((d) => d !== c.id) : f.cats.concat(c.id) })}>{c.label}</Chip>
                  )) : null}
                  {kinds.map((k) => <Chip key={k.id} on={f.kind === k.id} count={k.count} onClick={() => filter({ kind: f.kind === k.id ? null : k.id })}>{k.many}</Chip>)}
                </Chips>
                <div className="vl-state">
                  <Chip icon="envelope" on={f.unread} count={waiting.length} onClick={() => filter({ unread: !f.unread })}>Non lus</Chip>
                  {waiting.length ? <Btn size="sm" kind="bare" icon="check" className="vl-mark" onClick={markAll}>Tout marquer lu</Btn>
                    : undo && undo.where === "all" ? <Undo short onUndo={undo.run}>{fmt.plural(undo.n, "article marqué lu", "articles marqués lus")}</Undo> : null}
                </div>
              </div>
            </>
          )}
          {byDay(shown.slice(0, limit), m.now).map((d) => (
            <div key={d.label} className={cx("vl-day", d.list.every(toldAt) && (d.list.every((y) => toldAt(y) === "is-told") ? "is-told" : "is-told-wide"))}>
              <h3 className="u-h3">{d.label}</h3>
              <Strips label={d.label}>{d.list.map((y) => strip(y, "list"))}</Strips>
            </div>
          ))}
          {told.length && shown.length && shown.every(toldAt) ? <p className={cx("u-note vl-rest", shown.every((y) => toldAt(y) === "is-told") && "is-told")}>Rien d'autre {active.value === "1" ? "depuis hier" : "à lire"}.</p> : null}
          <Rest className="vl-more" left={list.length - limit} by={PACK} onMore={() => setLimit(limit + PACK)} />
          {list.length > 8 && list.length <= limit && active.value === "all" && !f.shelf ? <p className="u-note vl-end">Fin de la liste. Rien n'est chargé avant {active.from.replace(/\.$/, "")}.</p> : null}
          {shown.length ? null
            : f.shelf ? <Empty icon={f.shelf === "kept" ? "bookmark" : "archive"} title={`Plus aucun article ${SHELVES[f.shelf]}`} />
            : f.unread && facets.lines.length ? <Empty icon="check" title="Tout est lu" action={<Btn onClick={() => filter({ unread: false })}>Voir les articles lus</Btn>} />
            : <Empty icon="filter" title="Aucun article avec ces filtres" action={<Btn onClick={() => filter(NO_FILTER, "all")}>Effacer les filtres</Btn>} />}
          {shelves.archived.length && !f.shelf ? <Btn kind="bare" icon="archive" className="vl-archived" onClick={() => shelve("archived")}>{fmt.plural(shelves.archived.length, "article archivé", "articles archivés")}</Btn> : null}
        </section>

        {listing ? <Sources m={m} read={read} onClose={() => setListing(false)} onPick={(source) => { setListing(false); pick({ source }, "all"); }} /> : null}
      </Split>
    );
  }

  window.PanelVeille = PanelVeille;
})();
