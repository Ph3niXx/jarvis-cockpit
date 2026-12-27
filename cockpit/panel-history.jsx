// cockpit/panel-history.jsx
// Historique : les soixante derniers jours de veille, un par un. À gauche
// l'enregistreur (une barre par jour, un curseur) et les jours en lignes ; à
// droite le jour choisi, tel qu'il était : synthèse, signaux, articles. La note
// s'écrit au pied de la fiche.
//
// Les jours sont recalculés ici à partir des lignes brutes que
// cockpit/lib/data-loader.js laisse dans HISTORY_DATA._raw : dates locales, et
// un trou qui se dit au lieu d'un zéro. La base rend 1 000 lignes au plus par
// réponse, soit une vingtaine de jours : les plus anciens sont demandés au
// montage.
//
// Épingles et notes vivent sur l'appareil, rangées par jour.
(function () {
  const { useState, useEffect, useLayoutEffect, useMemo, useRef, useCallback, useDeferredValue } = React;
  const {
    cx, fmt, scroller, bookmark, toast, track, download, csv, safeProse, useKept, useRead, useRoom, useKeys, HeadSlot, Page, Band, Split, Head, Glass, Section, Lines, Strips, Strip, Search, Chips, Chip, Btn, Rest, List, Row, Ext, Notice, Empty, Skeleton,
  } = window.UI;
  const Icon = window.Icon;

  const SPAN = 60;       // jours montrés, aujourd'hui compris
  const PAGE = 1000;     // lignes par réponse de la base
  const FEW = 3;         // articles montrés par sujet avant « Voir les autres »
  const { SECTIONS, sectionName, byline, titleOf: nameOf, sourceName } = window.articleView;
  const LEVELS = [["pic", "Chargés"], ["calme", "Calmes"]];

  const loader = () => window.cockpitDataLoader || {};
  // Les sources mettent des tirets cadratins, le cockpit n'en écrit pas.
  const tidy = (s) => String(s || "").normalize("NFC").replace(/\s*\u2014\s*/g, ", ");
  const told = (s) => fmt.prose(String(s || "").normalize("NFC"));   // un texte de la synthèse

  // ── Jours civils, à l'heure de l'appareil ─────────────────────────────
  const two = (n) => String(n).padStart(2, "0");
  const isoOf = (d) => `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
  const addDays = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
  const dateOf = (iso) => { const [y, m, d] = iso.split("-").map(Number); return new Date(y, m - 1, d); };
  const mondayOf = (d) => addDays(d, -((d.getDay() + 6) % 7));
  const dayKey = (value) => String(value || "").slice(0, 10);
  const weekNo = (d) => (loader().isoWeek ? loader().isoWeek(d) : null);
  const dayMonth = (d) => fmt.day(d).replace(/^\S+\s/, "");  // « 1er décembre »

  // ── Les archives ──────────────────────────────────────────────────────
  // `since` : le jour à partir duquel tous les articles sont là. Avant lui, on
  // ne sait pas encore. Ce qui est lu une fois le reste pour la session.
  const kept = new Map();
  async function readArticles(from, to) {
    const rows = [];
    for (let page = 0; page < 10; page++) {
      const got = (await window.sb.query("articles", `fetch_date=gte.${from}&fetch_date=lte.${to}&select=id,title,fetch_date,section,source,url&order=fetch_date.desc,id.asc&limit=${PAGE}&offset=${page * PAGE}`)) || [];
      rows.push(...got);
      if (got.length < PAGE) break;
    }
    return rows;
  }
  // Les signaux sont rangés au lundi de leur semaine, qui peut précéder le premier jour.
  async function readAll(from, to) {
    const [articles, briefs, signals] = await Promise.all([
      readArticles(from, to),
      window.sb.query("daily_briefs", `date=gte.${from}&select=date,brief_html,article_count&order=date.desc&limit=100`),
      window.sb.query("signal_tracking", `week_start=gte.${isoOf(mondayOf(dateOf(from)))}&select=term,week_start,mention_count,trend&order=week_start.desc&limit=${PAGE}`),
    ]);
    return { articles, briefs: briefs || [], signals: signals || [] };
  }
  function useArchive(from, to) {
    // Pas un article sur soixante jours, c'est une lecture ratée : on relit tout.
    const shared = window.HISTORY_DATA && window.HISTORY_DATA._raw;
    const raw = shared && shared.arts60.length ? shared : null;
    // Une réponse pleine s'arrête au milieu d'un jour : on relit ce jour-là en entier.
    const oldest = raw && raw.arts60.length >= PAGE ? raw.arts60.reduce((min, a) => (a.fetch_date && dayKey(a.fetch_date) < min ? dayKey(a.fetch_date) : min), to) : null;
    const key = `${from}/${oldest || to}`;
    const join = (rest) => {
      if (!raw) return rest ? { state: "ready", since: from, ...rest } : { state: "loading", since: null, articles: [], briefs: [], signals: [] };
      const base = { articles: raw.arts60, briefs: raw.briefs || [], signals: raw.signalsAll || [] };
      if (!oldest) return { state: "ready", since: from, ...base };
      if (!rest) return { state: "partial", since: isoOf(addDays(dateOf(oldest), 1)), ...base };
      const seen = new Set(base.articles.map((a) => a.id));
      return { state: "ready", since: from, ...base, articles: base.articles.concat(rest.filter((a) => !seen.has(a.id))) };
    };
    const [got, setGot] = useState(() => join(kept.get(key)));
    const [round, setRound] = useState(0);
    useEffect(() => {
      if (got.state === "ready") return undefined;
      let alive = true;
      if (round) setGot(join(null));
      (raw ? readArticles(from, oldest) : readAll(from, to))
        .then((rest) => { kept.set(key, rest); if (alive) setGot(join(rest)); })
        .catch((e) => {
          console.error("[historique]", e);
          if (alive) setGot((v) => ({ ...v, state: raw ? "cut" : "failed" }));
        });
      return () => { alive = false; };
    }, [round]);
    return [got, () => setRound((n) => n + 1)];
  }

  // Certains matins, l'intitulé d'un point est dans son texte : « Offre de Claude : … ».
  // Sinon `head`, le début de la phrase qui dit déjà le sujet, se lit en gras.
  function pointOf(p) {
    const lead = told(p.lead), text = told(p.text), m = lead ? null : /^([^:.!?]{2,40}?)\s*:\s+(?=\S)/.exec(text);
    return m ? { lead: m[1], text: text.slice(m[0].length) } : { lead, text, head: told(p.head) };
  }

  // La synthèse archivée est une page HTML : on en relit les morceaux, en
  // texte. `state` : "ok", "failed" (le service n'a pas su l'écrire), "none".
  const parsed = new WeakMap();
  const textOf = (el) => (el ? tidy(el.textContent.replace(/\s+/g, " ").trim()) : "");
  function readBrief(row) {
    if (!row) return { state: "none", points: [], picks: [] };
    if (parsed.has(row)) return parsed.get(row);
    // Un nom d'élément cité dans une phrase (« <datasette-lite> ») disparaîtrait à la lecture.
    const html = String(row.brief_html || "").replace(/^\s*```(?:html)?\s*/i, "").replace(/```\s*$/, "").replace(/<(\/?[a-z]+-[\w-]*)>/gi, "&lt;$1&gt;").trim();
    let out;
    if (!html) out = { state: "none", points: [], picks: [] };
    else if (loader().isBriefError && loader().isBriefError(html)) out = { state: "failed", points: [], picks: [] };
    else {
      const doc = new DOMParser().parseFromString(html, "text/html");
      out = {
        state: "ok", html,
        macro: told(textOf(doc.querySelector(".macro-text"))),
        points: (loader().extractBriefPoints ? loader().extractBriefPoints(html) : []).map(pointOf),
        picks: [...doc.querySelectorAll(".top-card")].map((card) => {
          const link = card.querySelector("a[href], .top-link");
          const from = textOf(card.querySelector(".src-badge")).split("|")[0].trim(), source = sourceName(from) || "";
          return { title: textOf(link) ? nameOf({ title: textOf(link), source: from }) : "", url: link ? link.getAttribute("href") : null, source, section: textOf(card.querySelector(".top-section")).toLowerCase(), why: told(textOf(card.querySelector(".top-desc"))) };
        }).filter((p) => p.title),
      };
    }
    parsed.set(row, out);
    return out;
  }

  // Un jour porte le nom de l'article que sa synthèse a retenu (`pick`) ; sans
  // synthèse, celui de son premier article ; sans article non plus, il dit ce qui
  // lui manque. Un numéro de version, ou un titre coupé, ne nomme un jour qu'à défaut.
  const tells = (a) => !releaseOf(a) && !/^\S+\s+v?\d+\.\d+\S*$|…$/.test(a.title);
  function titleOf(day, pick) {
    if (pick) return pick.title;
    if (day.brief.state === "ok") return day.brief.macro || "Synthèse du jour";
    const rows = day.articles.slice().sort((a, b) => tells(b) - tells(a) || String(a.source).localeCompare(String(b.source), "fr"));
    const first = Object.keys(SECTIONS).map((key) => rows.find((a) => a.section === key)).find((a) => a && tells(a)) || rows[0];
    return first ? nameOf(first) : day.lack;
  }
  // Pourquoi il n'a pas de synthèse. `mute` : aucune n'a pu être lue, on ne sait
  // donc pas s'il en a une.
  function lackOf(day, mute) {
    if (day.brief.state === "ok") return null;
    if (day.brief.state === "failed") return "La synthèse n'a pas pu être écrite";
    if (mute && day.count !== 0) return "La synthèse n'a pas pu être lue";
    if (day.ago === 0) return day.count ? "La synthèse n'est pas encore écrite" : "Rien d'arrivé pour l'instant";
    return day.count === 0 ? "Rien d'arrivé ce jour-là" : "Pas de synthèse ce jour-là";
  }

  function buildDays({ articles, briefs, since }, today) {
    const rows = new Map();
    articles.forEach((a) => {
      const k = dayKey(a.fetch_date);
      if (!rows.has(k)) rows.set(k, []);
      rows.get(k).push(a);
    });
    const written = new Map(briefs.map((b) => [dayKey(b.date), b]));
    const days = Array.from({ length: SPAN }, (_, ago) => {
      const date = addDays(today, -ago), iso = isoOf(date), list = rows.get(iso) || [];
      return { iso, date, ago, week: isoOf(mondayOf(date)), articles: list, count: since && iso >= since ? list.length : null, brief: readBrief(written.get(iso)) };
    });
    // Un article retenu plusieurs jours ne nomme que le premier : les suivants
    // prennent leur article d'après.
    const named = new Set();
    days.slice().reverse().forEach((d) => {
      const { picks } = d.brief, fresh = picks.filter((p) => !named.has(fold(p.title))), pick = fresh.find(tells) || fresh[0] || picks[0];
      if (pick) named.add(fold(pick.title));
      d.lack = lackOf(d, !briefs.length);
      d.title = titleOf(d, pick);
    });
    // « Pic » : dans le quart le plus chargé. « Calme » : dans le quart le moins chargé.
    const sizes = days.map((d) => d.count).filter((n) => n > 0).sort((a, b) => a - b);
    const quart = (q, fallback) => (sizes.length ? sizes[Math.floor(sizes.length * q)] : fallback);
    const high = Math.max(quart(0.75, 12), 6), low = Math.max(quart(0.25, 2), 1);
    days.forEach((d) => { d.level = !d.count ? null : d.count >= high ? "pic" : d.count <= low ? "calme" : "normal"; });
    return days;
  }

  // Les signaux se comptent à la semaine. L'écart n'est dit que pour une
  // semaine finie, face à celle d'avant.
  function weekSignals(signals, day, thisWeek) {
    const of = (week) => signals.filter((s) => s && s.term && dayKey(s.week_start) === week);
    const before = new Map(of(isoOf(addDays(dateOf(day.week), -7))).map((s) => [s.term, Number(s.mention_count) || 0]));
    const running = day.week === thisWeek, compared = !running && before.size > 0;
    return {
      running, compared,
      list: of(day.week).map((s) => {
        const count = Number(s.mention_count) || 0;
        return { name: s.term, count, delta: compared ? count - (before.get(s.term) || 0) : null };
      }).sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, "fr")),
    };
  }

  // ── Recherche dans les archives ───────────────────────────────────────
  // Comprise comme dans l'onglet Recherche, à partir de deux lettres.
  const { fold, understand, started, pieces } = window.searchWords;
  const finder = (query) => (window.searchWords.enough(query) ? window.searchWords.finder(started(understand(query))) : null);
  const answers = (a, find) => find.test(`${a.title} ${a.source || ""} ${sourceName(a.source) || ""}`);
  const Found = ({ text, find }) => (find ? pieces(tidy(text), find).map((s, i) => (i % 2 ? <mark key={i}>{s}</mark> : s)) : tidy(text) || null);
  // Dans un long texte, le passage qui répond.
  function around(text, find) {
    const m = fold(text).match(new RegExp(find.source, "u"));
    if (!m || m.index < 50) return text;
    return "… " + text.slice(text.indexOf(" ", m.index - 40) + 1);
  }
  // Ce qui répond dans un jour : des articles (par leur titre, ou leur source),
  // sinon un passage de la synthèse. null si rien.
  function searchDay(day, find) {
    const found = day.articles.filter((a) => answers(a, find)), b = day.brief;
    if (found.length) {
      const best = found.find((a) => find.test(a.title)) || found[0], text = nameOf(best);
      return find.test(text) ? { count: found.length, text, where: null } : { count: found.length, text: text.replace(/\.$/, ""), where: sourceName(best.source) };
    }
    const passage = [...b.picks.map((p) => p.title), ...b.points.map((p) => [p.lead, p.text].filter(Boolean).join(" : ")), ...b.picks.map((p) => p.why), b.macro || ""].find((t) => t && find.test(t));
    return passage ? { count: 0, text: around(passage, find), where: "dans la synthèse" } : null;
  }

  // ── Notes, épingles ───────────────────────────────────────────────────
  const NOTES_KEY = "cockpit:history:notes";
  const readNotes = () => { try { return JSON.parse(localStorage.getItem(NOTES_KEY) || "{}") || {}; } catch { return {}; } };
  const readPins = () => (window.cockpitHistoryPins ? window.cockpitHistoryPins.read() : new Set());

  // La saisie change de place quand on plie le téléphone : la nouvelle repart de
  // ce qui était tapé, même pas encore enregistré.
  let draft = null;
  function DayNote({ iso, onSaved, onDone }) {
    const [text, setText] = useState(() => (draft && draft.iso === iso ? draft.text : readNotes()[iso] || ""));
    const [state, setState] = useState(null);
    const area = useRef(null), wait = useRef({ timer: null, text: null });
    // Enregistrée après 400 ms de pause, et sans attendre si on quitte le jour.
    const flush = () => {
      const w = wait.current;
      clearTimeout(w.timer);
      if (w.text === null) return;
      const all = readNotes(), value = w.text.trim();
      if (value) all[iso] = value; else delete all[iso];
      w.text = null;
      try { localStorage.setItem(NOTES_KEY, JSON.stringify(all)); setState("saved"); } catch { setState("failed"); }
      onSaved(all);
    };
    useEffect(() => {
      const el = area.current;
      el.focus({ preventScroll: true });
      el.setSelectionRange(el.value.length, el.value.length);
      window.addEventListener("pagehide", flush);
      return () => { window.removeEventListener("pagehide", flush); flush(); };
    }, []);
    const onChange = (e) => {
      const w = wait.current;
      setText(e.target.value);
      draft = { iso, text: e.target.value };
      w.text = e.target.value;
      clearTimeout(w.timer);
      w.timer = setTimeout(flush, 400);
    };
    // Échap referme la saisie, pas la fiche.
    const onKeyDown = (e) => { if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); onDone(); } };
    return (
      <div className="history-note">
        <textarea ref={area} className="u-area" rows={3} data-autofocus value={text} aria-label="Ta note" placeholder="Ce que tu veux retenir de ce jour" onChange={onChange} onBlur={flush} onKeyDown={onKeyDown} />
        <p className="u-note" role="status">{state === "failed" ? "Note non enregistrée : la mémoire de l'appareil est pleine." : state === "saved" ? "Enregistrée sur cet appareil." : "Elle reste sur cet appareil."}</p>
      </div>
    );
  }

  // ── Emporter un jour, ou la liste ─────────────────────────────────────
  const briefTitle = (day) => `Brief du ${fmt.day(day.date)} ${day.date.getFullYear()}`;
  function dayAsText(day) {
    const b = day.brief;
    return [
      ...b.points.map((p) => "- " + [p.lead, p.text].filter(Boolean).join(" : ")),
      b.macro,
      ...b.picks.map((p) => [p.title, p.why, p.url].filter(Boolean).join("\n")),
    ].filter(Boolean).join("\n\n") || textOf(new DOMParser().parseFromString(b.html, "text/html").body);
  }
  function dayAsPage(day) {
    const esc = (s) => String(s || "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
    const link = (p) => { const url = window.cockpitNav ? window.cockpitNav.safeExternalUrl(p.url) : null; return url ? `<a href="${esc(url)}">${esc(p.title)}</a>` : esc(p.title); };
    const b = day.brief, title = esc(briefTitle(day));
    const body = b.points.length || b.macro || b.picks.length
      ? [b.points.length ? `<ul>${b.points.map((p) => `<li>${p.lead ? `<strong>${esc(p.lead)} : </strong>` : ""}${esc(p.text)}</li>`).join("")}</ul>` : "",
        b.macro ? `<p>${esc(b.macro)}</p>` : "",
        b.picks.length ? `<h2>À retenir</h2>${b.picks.map((p) => `<h3>${link(p)}</h3><p>${esc(p.why)}</p><p class="s">${esc(p.source)}</p>`).join("")}` : ""].join("")
      : safeProse(b.html);
    return `<!doctype html><html lang="fr"><head><meta charset="utf-8"><title>${title}</title><style>body{font:16px/1.55 system-ui,sans-serif;max-width:68ch;margin:40px auto;padding:0 20px;color:#111}h1{font-size:26px;line-height:1.2}h2{font-size:20px;margin-top:2em}h3{font-size:16px;margin:1.4em 0 0}p{margin:.4em 0 0}li{margin:.6em 0}a{color:inherit}.s{color:#555;font-size:14px}</style></head><body><h1>${title}</h1>${body}</body></html>`;
  }
  // Au téléphone, la feuille de partage du système (Notes, Mail, Imprimer) ;
  // sur PC, une fenêtre prête à imprimer.
  const SHARES = !!navigator.share && !!window.matchMedia && window.matchMedia("(pointer: coarse)").matches;
  function takeDay(day) {
    if (SHARES) {
      navigator.share({ title: briefTitle(day), text: `${briefTitle(day)}\n\n${dayAsText(day)}` })
        .catch((e) => { if (e && e.name !== "AbortError") toast("Le partage n'a pas marché.", { kind: "error" }); });
      return;
    }
    // Pas de « noopener » : avec lui, window.open rend null et rien ne
    // s'écrit. Le lien vers cette page est coupé juste après.
    const w = window.open("", "_blank", "width=900,height=900");
    if (!w) { toast("Fenêtre bloquée par le navigateur.", { kind: "error" }); return; }
    try { w.opener = null; } catch {}
    w.document.write(dayAsPage(day));
    w.document.close();
    setTimeout(() => { try { w.focus(); w.print(); } catch {} }, 200);
  }
  function exportCsv(days, signals, pins, notes, older) {
    const rows = days.map((d) => {
      const rising = signals.filter((s) => dayKey(s.week_start) === d.week && (s.trend === "rising" || s.trend === "new")).length;
      return [d.iso, `${fmt.capital(fmt.day(d.date))} ${d.date.getFullYear()}`, "S" + two(weekNo(d.date)), d.count === null ? "" : d.level || "vide", d.count === null ? "" : d.count, rising,
        pins.has(d.iso) ? "oui" : "", d.title, ...[0, 1, 2].map((i) => (d.brief.picks[i] ? d.brief.picks[i].title : "")), notes[d.iso] || ""];
    }).concat(older.map((iso) => { const date = dateOf(iso); return [iso, `${fmt.capital(fmt.day(date))} ${date.getFullYear()}`, "S" + two(weekNo(date)), "", "", "", pins.has(iso) ? "oui" : "", "", "", "", "", notes[iso] || ""]; }));
    download(`cockpit-historique-${isoOf(new Date())}.csv`, csv([["iso", "jour", "semaine", "intensite", "articles", "signaux_rising", "pinned", "macro_titre", "top1", "top2", "top3", "note"], ...rows]));
    toast(fmt.plural(rows.length, "jour exporté", "jours exportés"));
  }

  // ── L'enregistreur ────────────────────────────────────────────────────
  // Une barre par jour, du plus ancien au plus récent. C'est un curseur : on
  // clique, on glisse, ou on le déplace aux flèches (un jour) et avec Page
  // suivante ou précédente (une semaine). `onDone` : le jour où on l'a lâché.
  function Recorder({ days, day, keep, pins, onPick, onDone, onOpen }) {
    const cols = useMemo(() => days.slice().reverse(), [days]);
    const n = cols.length, at = cols.indexOf(day), top = Math.max(1, ...cols.map((d) => d.count || 0));
    const high = cols.findIndex((d) => d.count === top);
    const plot = useRef(null), hold = useRef(null), aimed = useRef(null);
    const pick = (i) => { const d = cols[Math.max(0, Math.min(n - 1, i))]; aimed.current = d.iso; if (d !== day) onPick(d.iso); };
    const done = () => { if (aimed.current) onDone(aimed.current); aimed.current = null; };
    const seek = (e) => { const r = plot.current.getBoundingClientRect(); pick(Math.floor(((e.clientX - r.left) / r.width) * n)); };
    // Au doigt, on attend de savoir si le geste glisse ou fait défiler la page.
    const onPointerDown = (e) => {
      if (e.button) return;
      hold.current = { x: e.clientX, on: e.pointerType === "mouse" };
      try { plot.current.setPointerCapture(e.pointerId); } catch {}
      if (hold.current.on) seek(e);
    };
    const onPointerMove = (e) => {
      const h = hold.current;
      if (!h) return;
      if (!h.on && Math.abs(e.clientX - h.x) > 5) h.on = true;
      if (h.on) seek(e);
    };
    const onPointerUp = (e) => { if (hold.current && !hold.current.on) seek(e); hold.current = null; done(); };
    const onKeyDown = (e) => {
      const step = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1, PageDown: -7, PageUp: 7, Home: -n, End: n }[e.key];
      if (!step) return;
      e.preventDefault();
      pick(at + step);
      done();
    };
    const ticks = cols.map((d, i) => ({ i, d })).filter(({ i, d }) => d.date.getDate() === 1 && i > n * 0.08 && i < n * 0.88)
      .map(({ i, d }) => ({ i, label: d.date.toLocaleDateString("fr-FR", { month: "long" }) }));
    if (!ticks.length || ticks[0].i > n * 0.2) ticks.unshift({ i: 0, label: fmt.dayShort(cols[0].date) });
    ticks.push({ i: n - 1, label: "auj." });
    return (
      <Glass label="Enregistreur : articles arrivés par jour" className="history-dial">
        <p className="history-dial-read">
          <strong>{fmt.capital(fmt.day(day.date))}</strong>
          <span>{day.count === null ? "en cours de lecture" : <><b className="u-value">{fmt.n(day.count)}</b>{day.count >= 2 ? "articles" : "article"}</>}</span>
        </p>
        <div className="u-bars" style={{ "--n": n }}>
          <div ref={plot} className="u-bars-plot history-plot" role="slider" tabIndex={0} aria-label="Jour montré" aria-valuemin={0} aria-valuemax={n - 1} aria-valuenow={at}
            aria-valuetext={[fmt.day(day.date), day.count === null ? null : fmt.plural(day.count, "article")].filter(Boolean).join(", ")}
            onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp} onPointerCancel={() => { hold.current = null; done(); }} onKeyDown={onKeyDown}>
            {cols.map((d, i) => (
              <span key={d.iso} className={cx("u-col", i === at && "is-at", keep && !keep.has(d.iso) && "is-out", pins.has(d.iso) && "is-pin", d.count === null ? "is-wait" : d.count === 0 && d.ago > 0 && "is-none")}>
                {d.count ? <i style={{ "--p": d.count / top }} /> : null}
                {i === high && d.count && i !== at ? <b style={{ "--v": 1 }}>{fmt.n(d.count)}</b> : null}
              </span>
            ))}
          </div>
          <div className="u-bars-axis" aria-hidden="true">{ticks.map((t) => <span key={t.i} style={{ "--x": t.i >= n - 1 ? 1 : t.i ? (t.i + 0.5) / n : 0 }}>{t.label}</span>)}</div>
        </div>
        {onOpen ? <button type="button" className="history-dial-open" onClick={onOpen}><span>{day.title}</span><Icon name="chevron_right" size={18} /></button> : null}
      </Glass>
    );
  }

  // ── La fiche d'un jour ────────────────────────────────────────────────
  function ArticleRow({ a, find, read, onRead }) {
    const name = nameOf(a), source = sourceName(a.source);
    return <Row href={a.url} title={<Found text={name} find={find} />} meta={name.startsWith(source + " ") ? null : <Found text={source} find={find} />} dim={!!read[a.id]} onClick={() => onRead(a.id)} />;
  }
  // Une version publiée n'a qu'un numéro pour titre : [source, numéro], sinon null.
  function releaseOf(a) {
    const from = sourceName(a.source) || "", name = nameOf(a), rest = from && name.startsWith(from + " ") ? name.slice(from.length + 1) : "";
    return /^(?:\S+ )?\S*\d+\.\d+\S*$/.test(rest) ? [from, rest] : null;
  }
  // « Claude Code 2.1.4 et 2.1.5, SDK Python 0.9.1 »
  function releases(rows) {
    const by = new Map();
    rows.forEach((a) => { const [from, version] = releaseOf(a); by.set(from, [...(by.get(from) || []), version]); });
    return [...by].map(([from, numbers]) => [from, numbers.sort((a, b) => a.localeCompare(b, "fr", { numeric: true }))]).map(([from, list]) => `${from} ${list.length > 1 ? list.slice(0, -1).join(", ") + " et " : ""}${list[list.length - 1]}`).join(", ");
  }
  // Les premières lignes, le reste sur demande. `versions` : les numéros de
  // version, dits en une phrase tant que la liste est repliée. `name` : le jour et
  // la liste, pour la retrouver dépliée au retour.
  function Rows({ name, rows, few, versions = [], ...rest }) {
    const [open, setOpen] = useKept("history.rows." + name, false);
    const first = rows.length > few + 1 ? rows.slice(0, few) : rows, left = rows.length + versions.length - first.length;
    return (
      <>
        <List>{(open ? rows.concat(versions) : first).map((a) => <ArticleRow key={a.id} a={a} {...rest} />)}</List>
        {versions.length && !open ? <p className="history-versions">{fmt.plural(versions.length, "version publiée", "versions publiées")} : {releases(versions)}</p> : null}
        {left ? <Rest size="sm" className="history-more" left={left} open={open} onMore={() => setOpen(!open)}>{first.length < rows.length ? null : "Voir les versions"}</Rest> : null}
      </>
    );
  }
  function DayArticles({ day, ...rest }) {
    const shown = new Set(day.brief.picks.map((p) => fold(p.title)));
    const groups = useMemo(() => Object.values(SECTIONS).concat("Analyses", "Autres").map((name) => {
      const rows = day.articles.filter((a) => (sectionName(a) || "Autres") === name).sort((a, b) => String(a.source).localeCompare(String(b.source), "fr"));
      // Trois lignes donnent une idée du sujet : un article de chaque source
      // d'abord, et à la fin ceux qu'« À retenir » vient de montrer.
      const rank = new Map(rows.map((a, i) => [a, (shown.has(fold(nameOf(a))) ? 100 : 0) + rows.slice(0, i).filter((b) => b.source === a.source).length]));
      rows.sort((a, b) => rank.get(a) - rank.get(b));
      const numbers = rows.filter(releaseOf), versions = numbers.length > 1 ? numbers : [];
      return { name, count: rows.length, rows: rows.filter((a) => !versions.includes(a)), versions };
    }).filter((g) => g.count), [day.articles]);
    return (
      <Section title="Tous les articles" count={day.articles.length} className="history-all">
        <div className="history-groups">
          {groups.map((g) => (
            <div key={g.name}>
              <h4 className="u-h3">{g.name}<span className="u-count">{fmt.n(g.count)}</span></h4>
              <Rows name={day.iso + g.name} rows={g.rows} few={FEW} versions={g.versions} {...rest} />
            </div>
          ))}
        </div>
      </Section>
    );
  }

  const DaySheet = React.memo(function DaySheet({ day, titled, signals, find, note, onNote, onSignal }) {
    const [read, mark] = useRead();
    const all = useRef(null);
    const b = day.brief, today = day.ago === 0;
    const ids = new Map(day.articles.map((a) => [a.url, a.id]));
    const sources = new Set(day.articles.map((a) => a.source)).size, done = day.articles.filter((a) => read[a.id] && read[a.id].action !== "skip").length;
    const when = today ? "Aujourd'hui" : day.ago === 1 ? "Hier" : `Il y a ${day.ago} jours`;
    const plain = b.state === "ok" && !b.points.length && !b.macro && !b.picks.length;
    const found = find ? day.articles.filter((a) => answers(a, find)) : [];
    const weekly = signals.list.length ? (
      <Section title="Signaux de la semaine" className="history-signals" note={signals.running ? "Mentions, semaine en cours." : signals.compared ? "Mentions, et l'écart avec la semaine d'avant." : "Mentions dans la semaine."}>
        <Lines items={signals.list.slice(0, 6).map((s) => ({ key: s.name, title: s.name, label: s.name.replace(/\s*\(.+\)$/, ""), value: s.delta === null ? fmt.n(s.count) : `${fmt.n(s.count)} (${fmt.signed(s.delta)})`, onClick: () => onSignal(s.name) }))} />
      </Section>
    ) : null;
    const articles = day.articles.length ? <div ref={all} className="history-articles"><DayArticles key={day.iso} day={day} find={find} read={read} onRead={mark} /></div> : null;
    return (
      <article className={cx("history-day", b.state !== "ok" && "is-bare")}>
        <header className="history-day-head">
          {titled ? <h2 className="u-h2">{fmt.capital(fmt.day(day.date))}</h2> : null}
          <p className="u-note">
            {when}
            {day.count ? <>{" : "}<button type="button" className="u-link" onClick={() => all.current.scrollIntoView({ block: "start" })}>{fmt.plural(day.count, "article")}</button>{" "}<span className="history-tie">de {fmt.plural(sources, "source")}</span>{done ? `, ${fmt.plural(done, "lu")}` : ""}</> : null}
          </p>
        </header>
        {note ? <button type="button" className="history-kept" title="Modifier ta note" onClick={onNote}><Icon name="edit" size={18} /><span>{note}</span></button> : null}
        <div className="history-read">
          {found.length ? <Section title={today ? "Trouvé aujourd'hui" : "Trouvé ce jour-là"} count={found.length}><Rows key={day.iso + find.source} name={day.iso + find.source} rows={found} few={6} find={find} read={read} onRead={mark} /></Section> : null}
          {b.state === "failed" ? <Notice tone="warn" title="La synthèse n'a pas pu être écrite ce jour-là">{day.count ? "Les articles, eux, sont bien arrivés." : null}</Notice> : null}
          {b.state === "none" ? <p>{day.lack}.</p> : null}
          {b.points.length ? (
            <Section title={today ? "Ce qui change pour toi" : "Ce qui changeait pour toi"}>
              <ul className="history-points">{b.points.map((p, i) => <li key={i}>{p.lead ? <h4 className="u-h3"><Found text={p.lead} find={find} /></h4> : null}{!p.text ? null : p.head ? <p><strong><Found text={fmt.capital(p.head)} find={find} /></strong><Found text={p.text.slice(p.head.length)} find={find} /></p> : <p><Found text={fmt.capital(p.text)} find={find} /></p>}</li>)}</ul>
            </Section>
          ) : null}
          {b.macro ? <Section title="La synthèse"><p className="history-macro"><Found text={b.macro} find={find} /></p></Section> : null}
          {plain ? <Section title="La synthèse"><div className="u-prose" dangerouslySetInnerHTML={{ __html: safeProse(b.html) }} /></Section> : null}
          {b.picks.length ? (
            <Section title="À retenir" count={b.picks.length}>
              <ul className="history-picks">
                {b.picks.map((p, i) => {
                  const id = ids.get(p.url);
                  return (
                    <li key={i} className={id && read[id] ? "is-read" : undefined}>
                      <h4 className="u-h3"><Ext href={p.url} onClick={() => mark(id)}><Found text={p.title} find={find} /></Ext></h4>
                      {p.why ? <p><Found text={p.why} find={find} /></p> : null}
                      <p className="u-note">{byline({ ...p, sectionName: sectionName(p) })}</p>
                    </li>
                  );
                })}
              </ul>
            </Section>
          ) : null}
        </div>
        {b.state === "ok" ? <>{weekly}{articles}</> : <>{articles}{weekly}</>}
      </article>
    );
  });

  // ── L'onglet ──────────────────────────────────────────────────────────
  const gave = (d) => d.count > 0 || d.brief.state === "ok";
  // « Mercredi 16 » : la semaine au-dessus dit le mois.
  const dayName = (d) => fmt.capital(fmt.day(d.date).replace(/\s\S+$/, "")) + (d.ago === 0 ? ", aujourd'hui" : d.ago === 1 ? ", hier" : "");
  const reveal = (iso, block) => { const el = document.querySelector(`.history-list [data-day="${iso}"]`); if (el) el.scrollIntoView({ block }); };
  // Où en est la liste : le premier jour entier, à quelle distance du haut, et le
  // jour choisi s'il est en vue. null tant que la liste montre son début. Le haut,
  // c'est l'enregistreur quand il est collé, sinon l'heure posée sur la page.
  function listTop(box) {
    const dial = document.querySelector(".history-stick"), top = box.getBoundingClientRect().top;
    return top + (dial && getComputedStyle(dial).position === "sticky" ? dial.offsetHeight : parseFloat(getComputedStyle(box).scrollPaddingTop) || 0);
  }
  function inView() {
    const box = scroller(), top = listTop(box), end = box.getBoundingClientRect().bottom - 30;
    const lines = [...document.querySelectorAll(".history-list [data-day]")].map((el) => ({ el, y: el.getBoundingClientRect().top })), at = lines.findIndex(({ y }) => y > top - 4);
    if (at < 1) return null;
    const on = lines.slice(at).find(({ el, y }) => y < end && el.classList.contains("is-on"));
    return { first: lines[at].el.dataset.day, gap: lines[at].y - top, on: on ? on.el.dataset.day : null };
  }
  function putBack({ first, gap, on }) {
    const box = scroller(), el = document.querySelector(`.history-list [data-day="${first}"]`);
    if (el) box.scrollTop += el.getBoundingClientRect().top - listTop(box) - gap;
    if (on) reveal(on, "nearest");
  }
  function weekTitle(week, today) {
    const back = Math.round((mondayOf(today) - dateOf(week)) / 604800000);
    return back === 0 ? "Cette semaine" : back === 1 ? "La semaine dernière" : "Semaine du " + dayMonth(dateOf(week));
  }

  // Un autre onglet peut demander un jour (Ma semaine) : il le laisse ici.
  const WANTED_KEY = "cockpit:history:open";
  function wantedDay() {
    let day = null;
    try { day = localStorage.getItem(WANTED_KEY); } catch {}
    return /^\d{4}-\d\d-\d\d$/.test(day) ? day : null;
  }
  // filter : ce qu'on cherche. picked : le jour choisi (null : le plus récent).
  // sought : choisi sur l'enregistreur. open : la fiche, sur petit écran.
  const START = { filter: { query: "", levels: [], pin: false, note: false }, picked: null, sought: false, open: false };
  // Le bouton « Effacer » retire ce qui vide la liste : les puces, quand le mot seul a
  // des réponses. Sinon la recherche, et les puces restent.
  const clearing = (word, hits, list) => (hits && (list.length || !hits.size)
    ? { label: "Effacer la recherche", part: { query: "" }, none: `Aucun jour pour «\u00a0${word}\u00a0»` }
    : { label: "Effacer les filtres", part: { levels: [], pin: false, note: false }, none: "Aucun jour avec ces filtres" });

  function PanelHistory({ onNavigate }) {
    const today = useMemo(() => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), d.getDate()); }, []);
    const [archive, retry] = useArchive(isoOf(addDays(today, 1 - SPAN)), isoOf(today));
    const days = useMemo(() => buildDays(archive, today), [archive]);
    const room = useRoom(), wide = room >= 2;

    // La vue attend le retour, et la ligne qu'on lisait du jour ouvert aussi (`place`).
    // Un jour demandé repart de zéro.
    const [wanted] = useState(wantedDay);
    const [view, setView] = useKept("history", wanted ? { ...START, picked: wanted, open: true } : START, !!wanted);
    const [place] = useKept("history.place", () => ({}), !!wanted);
    const [noting, setNoting] = useState(null);   // le jour dont on écrit la note
    const [pins, setPins] = useState(readPins);
    const [notes, setNotes] = useState(readNotes);
    const { filter, picked } = view, loading = archive.state === "loading";
    useEffect(() => { try { localStorage.removeItem(WANTED_KEY); } catch {} }, []);
    useEffect(() => { if (!loading && wanted) reveal(wanted, "center"); }, [loading]);

    const find = useMemo(() => finder(filter.query), [filter.query]);
    const hits = useMemo(() => (find ? new Map(days.map((d) => [d.iso, searchDay(d, find)]).filter(([, hit]) => hit)) : null), [find, days]);
    const chosen = filter.levels.length > 0 || filter.pin || filter.note, filtering = !!hits || chosen;
    const list = useMemo(() => days.filter((d) =>
      (!hits || hits.has(d.iso)) && (!filter.levels.length || filter.levels.includes(d.level)) && (!filter.pin || pins.has(d.iso)) && (!filter.note || !!notes[d.iso])), [days, hits, filter, pins, notes]);
    const keep = useMemo(() => (filtering ? new Set(list.map((d) => d.iso)) : null), [filtering, list]);

    // Ce que tu as noté ou épinglé ne s'efface pas le soixante et unième jour : la note
    // reste à lire sous la liste, même quand la veille de ce jour n'y est plus.
    const beyond = useMemo(() => (filter.query.trim() || filter.levels.length ? [] : [...new Set([...pins, ...Object.keys(notes)])]
      .filter((iso) => /^\d{4}-\d\d-\d\d$/.test(iso) && iso < days[days.length - 1].iso && (!filter.pin || pins.has(iso)) && (!filter.note || !!notes[iso])).sort().reverse()), [pins, notes, days, filter]);

    // Sans choix : à côté de la fiche, le dernier jour passé qui a donné quelque
    // chose, aujourd'hui étant déjà dans le Brief ; sur une colonne, où rien n'est
    // ouvert, le premier de la liste, que l'enregistreur annonce.
    const asked = days.find((d) => d.iso === picked), stays = asked && (wide || view.open || view.sought || !keep || keep.has(asked.iso));
    const day = (stays && asked) || (wide ? days.find((d) => d.ago > 0 && gave(d)) || days.find(gave) : list[0]) || days[0];
    // La fiche suit le curseur d'un temps : il reste vif sous le doigt.
    const shown = useDeferredValue(day);
    const signals = useMemo(() => weekSignals(archive.signals, shown, isoOf(mondayOf(today))), [archive, shown]);

    const change = (part) => setView((v) => ({ ...v, sought: false, filter: { ...v.filter, ...part } }));
    // Au téléphone, les puces défilent de côté : celle qu'on touche se montre en entier.
    const flip = (e, part) => { const el = e.currentTarget; change(part); requestAnimationFrame(() => el.scrollIntoView({ block: "nearest", inline: "nearest" })); };
    // Split fait défiler la liste jusqu'au jour choisi. Sauf à l'ouverture, pour un
    // jour amené par la recherche, et tant qu'on tient l'enregistreur : il
    // partirait sous le doigt. La liste le rejoint quand on le lâche.
    const hold = useRef(picked ? null : 0);
    const pick = (iso, more) => { hold.current = null; setView((v) => ({ ...v, ...more, picked: iso })); };
    const aim = (iso, more) => { pick(iso, more); hold.current = scroller().scrollTop; };
    const settle = (iso) => { if (!wide) return; hold.current = null; reveal(iso, "nearest"); };
    useLayoutEffect(() => { if (hold.current !== null) scroller().scrollTop = hold.current; }, [shown.iso, loading]);
    useLayoutEffect(() => { const text = place.iso === shown.iso && document.querySelector(".history-day"); if (text) place.back(text.parentElement); }, [loading]);
    useLayoutEffect(() => () => { const text = document.querySelector(".history-day"); Object.assign(place, { iso: text && facing.current, back: text && bookmark(text.parentElement) }); }, []);
    // La fiche d'à côté suit la recherche : le premier jour qui répond. Un jour pris
    // depuis sur l'enregistreur reste.
    useEffect(() => { if (wide && filtering && !view.sought && list.length && !list.includes(day)) aim(list[0].iso); }, [filter, wide]);

    // Un jour choisi à côté de la liste reste ouvert quand on plie le téléphone ;
    // celui qu'on lisait, ou qu'on annotait, aussi. Quand React l'apprend, le volet
    // n'est déjà plus à sa taille : on retient au passage jusqu'où il a défilé.
    // La liste aussi garde sa place : le premier jour en vue, retenu quand elle
    // s'arrête. Le kit y ramène la page en deux images, mais il ne connaît pas
    // l'enregistreur collé : on repasse juste après lui. Ce défilement-là (`put`)
    // n'est pas une lecture : il ne remplace pas le jour retenu.
    const read = useRef(0), spot = useRef(null), calm = useRef(0), put = useRef(null);
    useEffect(() => {
      const onScroll = ({ target: t }) => {
        if (t.classList && t.classList.contains("u-pane-scroll")) { if (t.scrollHeight > t.clientHeight + 1) read.current = t.scrollTop; return; }
        if (put.current !== null && Math.abs(t.scrollTop - put.current) < 2) return;
        put.current = null;
        clearTimeout(calm.current);
        calm.current = setTimeout(() => { spot.current = inView(); }, 120);
      };
      document.addEventListener("scroll", onScroll, { capture: true, passive: true });
      return () => { clearTimeout(calm.current); document.removeEventListener("scroll", onScroll, { capture: true }); };
    }, []);
    const measured = useRef(room);
    useLayoutEffect(() => {
      if (measured.current === room) return undefined;
      measured.current = room;
      clearTimeout(calm.current);
      const at = spot.current;
      let frames = 3, id = 0;
      const settled = () => {
        if (--frames) { id = requestAnimationFrame(settled); return; }
        if (at) putBack(at);
        clearTimeout(calm.current);
        put.current = scroller().scrollTop;
      };
      id = requestAnimationFrame(settled);
      return () => cancelAnimationFrame(id);
    }, [room]);
    const [was, setWas] = useState(wide), facing = useRef(null);
    if (was !== wide) {
      setWas(wide);
      const pane = was && document.querySelector(".history .u-pane"), iso = facing.current;
      if (pane && !view.open && (noting === iso || read.current > 40 || pane.contains(document.activeElement))) setView((v) => ({ ...v, picked: iso, open: true }));
    }
    useEffect(() => { facing.current = shown.iso; }, [shown.iso]);

    const older = list.find((d) => d.ago > day.ago), newer = list.filter((d) => d.ago < day.ago).pop();
    const step = (next) => { if (next) { pick(next.iso, { open: view.open || wide }); requestAnimationFrame(() => reveal(next.iso, "nearest")); } };
    const handleTogglePin = (iso) => {
      if (!window.cockpitHistoryPins) return;
      const pinned = window.cockpitHistoryPins.toggle(iso);
      setPins(readPins());
      track("history_pin_toggled", { iso, pinned });
    };
    // Sur petit écran la fiche est une fenêtre : on y passe encore d'un jour à l'autre.
    useKeys({ j: () => step(older), ArrowDown: () => step(older), k: () => step(newer), ArrowUp: () => step(newer), p: () => { if (wide || view.open) handleTogglePin(day.iso); } }, ".history-day");

    // La note : en tête de la fiche une fois écrite, au pied pendant qu'on l'écrit.
    const toggle = useRef(null);
    const write = useCallback((iso) => {
      setNoting(iso);
      if (!iso) requestAnimationFrame(() => { if (toggle.current && !toggle.current.contains(document.activeElement)) toggle.current.focus({ preventScroll: true }); });
    }, []);
    const editNote = useCallback(() => write(shown.iso), [shown.iso]);

    const openSignal = useCallback((name) => { try { localStorage.setItem("signals-focus-name", name); } catch {} onNavigate("signals"); }, [onNavigate]);

    // Au téléphone, chercher prend toute la place : l'enregistreur et les filtres
    // s'effacent dès que le champ est touché. Ils ne reviennent qu'un instant après
    // l'avoir quitté : la ligne qu'on touche ne bouge pas sous le doigt.
    const [asking, setAsking] = useState(false), rest = useRef(0);
    const ask = (on) => { clearTimeout(rest.current); if (on) setAsking(true); else rest.current = setTimeout(() => setAsking(false), 300); };

    if (loading) return <Split empty={<Skeleton rows={6} />}><Head title="Historique" meta="Lecture des archives" /><Skeleton rows={6} /></Split>;
    // Cet écran dit déjà la panne : la coque n'ajoute rien sous le titre.
    if (archive.state === "failed") {
      return (
        <HeadSlot.Provider value={null}><Page><Band>
          <Head title="Historique" />
          <Empty icon="alert" title="Les archives n'ont pas pu être lues" action={<Btn kind="solid" icon="refresh" onClick={retry}>Réessayer</Btn>}>La base n'a pas répondu.</Empty>
        </Band></Page></HeadSlot.Provider>
      );
    }
    if (!archive.articles.length && !archive.briefs.length) {
      return (
        <Page><Band>
          <Head title="Historique" />
          <Empty title={`Rien d'archivé sur les ${SPAN} derniers jours`} action={<Btn onClick={() => onNavigate("sante")}>Voir l'état des sources</Btn>} />
        </Band></Page>
      );
    }

    const complete = archive.state === "ready", pinned = pins.has(shown.iso), writing = noting === shown.iso;
    const sum = (rows) => rows.reduce((n, d) => n + (d.count || 0), 0);
    const pinnedDays = days.filter((d) => pins.has(d.iso)).length, notedDays = days.filter((d) => notes[d.iso]).length, idle = days.filter((d) => d.ago && d.count === 0).length;
    const found = hits ? list.reduce((n, d) => n + hits.get(d.iso).count, 0) : 0, wipe = clearing(filter.query.trim(), hits, list);
    const weeks = [];
    list.forEach((d) => { const w = weeks[weeks.length - 1]; if (w && w.week === d.week) w.days.push(d); else weeks.push({ week: d.week, days: [d] }); });

    return (
      <Split className={cx("history", (asking || filter.query) && "is-asking", chosen && "is-chosen")} title={fmt.capital(fmt.day(shown.date))} itemKey={shown.iso} onClose={() => setView((v) => ({ ...v, open: false }))}
        detail={wide || view.open ? <DaySheet day={shown} titled={wide} signals={signals} find={find} note={writing ? null : notes[shown.iso]} onNote={editNote} onSignal={openSignal} /> : null}
        foot={<div className="history-foot">
          {writing ? <DayNote key={shown.iso} iso={shown.iso} onSaved={setNotes} onDone={() => write(null)} /> : null}
          <div className="history-acts">
            {wide ? null : <Btn icon="chevron_left" label="Jour précédent" disabled={!older} onClick={() => step(older)} />}
            <Btn icon={pinned ? "pin_filled" : "pin"} label={wide ? undefined : pinned ? "Désépingler" : "Épingler"} title="Raccourci : P" onClick={() => handleTogglePin(shown.iso)}>{!wide ? null : pinned ? "Désépingler" : "Épingler"}</Btn>
            <Btn ref={toggle} icon={writing ? "check" : "edit"} aria-expanded={writing} onClick={() => write(writing ? null : shown.iso)}>{writing ? "Terminé" : "Noter"}</Btn>
            <Btn icon={SHARES ? "share" : "printer"} disabled={shown.brief.state !== "ok"} label={wide ? undefined : SHARES ? "Partager" : "Imprimer"} onClick={() => takeDay(shown)}>{!wide ? null : SHARES ? "Partager" : "Imprimer"}</Btn>
            {wide ? null : <Btn icon="chevron_right" label="Jour suivant" disabled={!newer} onClick={() => step(newer)} />}
          </div>
        </div>}>
        <Head title="Historique" meta={`${SPAN} jours archivés${complete && idle ? `, dont ${idle} sans article` : ""}`} />
        <div className="history-stick">
          <Recorder days={days} day={day} keep={keep} pins={pins} onPick={(iso) => aim(iso, { sought: true, open: view.open || wide })} onDone={settle} onOpen={view.sought ? () => setView((v) => ({ ...v, picked: day.iso, open: true })) : null} />
        </div>
        {archive.state === "cut" ? <window.Shell.UnreadNotice what={[`les articles d'avant le ${dayMonth(dateOf(archive.since))}`]} onRetry={retry} /> : null}
        <div className="history-tools">
          <div className="history-search">
            <Search value={filter.query} onChange={(query) => change({ query })} onFocus={() => ask(true)} onBlur={() => ask(false)} placeholder="Chercher un mot" />
            <Btn icon="download" label={`Exporter ${filtering ? fmt.plural(list.length, "jour") : `les ${SPAN} jours`} en CSV`} disabled={!list.length || archive.state === "partial"} onClick={() => exportCsv(list, archive.signals, pins, notes, beyond)} />
          </div>
          <Chips label="Jours à montrer" className="history-chips is-scroll">
            {pinnedDays || notedDays || filter.pin || filter.note ? (
              <span className="history-pair">
                {pinnedDays || filter.pin ? <Chip on={filter.pin} count={pinnedDays} onClick={(e) => flip(e, { pin: !filter.pin })}>Épinglés</Chip> : null}
                {notedDays || filter.note ? <Chip on={filter.note} count={notedDays} onClick={(e) => flip(e, { note: !filter.note })}>Notés</Chip> : null}
              </span>
            ) : null}
            <span className="history-pair">{LEVELS.map(([key, label]) => <Chip key={key} on={filter.levels.includes(key)} count={complete ? days.filter((d) => d.level === key).length : null} onClick={(e) => flip(e, { levels: filter.levels.includes(key) ? filter.levels.filter((x) => x !== key) : [...filter.levels, key] })}>{label}</Chip>)}</span>
          </Chips>
          <div className={filtering ? "history-found" : "u-sr"} role="status">
            {filtering ? <><span>{!list.length ? wipe.none : `${fmt.plural(list.length, "jour")}, ${!hits ? fmt.plural(sum(list), "article") : found ? fmt.plural(found, "article") : "dans la synthèse"}`}</span><Btn kind="bare" size="sm" onClick={() => change(wipe.part)}>{wipe.label}</Btn></> : null}
          </div>
        </div>
        <div className="history-list">
          {weeks.map((w) => (
            <section key={w.week}>
              <h2 className="u-h3 history-week"><span>{weekTitle(w.week, today)}</span>{!filtering && w.days.every((d) => d.count !== null) ? <span>{fmt.plural(sum(w.days), "article")}</span> : null}</h2>
              <Strips>
                {w.days.map((d) => {
                  const hit = hits && hits.get(d.iso), count = hit ? hit.count : d.count;
                  const marks = [pins.has(d.iso) && ["pin_filled", "épinglé"], notes[d.iso] && ["edit", "avec une note"]].filter(Boolean);
                  return (
                    <Strip key={d.iso} data-day={d.iso} on={d === day} dim={!gave(d)}
                      title={<>
                        <span>{dayName(d)}{marks.map(([icon, word]) => <span key={icon}><Icon name={icon} size={15} /><span className="u-sr">, {word}</span></span>)}</span>
                        <span className="history-n">{count === null ? fmt.none : count ? <>{fmt.n(count)}<span className="u-sr">{count >= 2 ? " articles" : " article"}</span></> : null}</span>
                      </>}
                      meta={hit ? <><Found text={hit.text} find={find} />{hit.where ? <small>, {hit.where}</small> : null}</> : d.title}
                      onClick={() => pick(d.iso, { open: true })} />
                  );
                })}
              </Strips>
            </section>
          ))}
          {beyond.length ? (
            <section>
              <h2 className="u-h3 history-week"><span>Plus anciens, {filter.pin && !filter.note ? "épinglés" : filter.note && !filter.pin ? "notés" : "notés ou épinglés"}</span></h2>
              <List>{beyond.map((iso) => <Row key={iso} title={`${fmt.capital(fmt.day(dateOf(iso)))} ${dateOf(iso).getFullYear()}`} meta={notes[iso] || "Épinglé, sans note"} />)}</List>
            </section>
          ) : null}
        </div>
      </Split>
    );
  }

  window.PanelHistory = PanelHistory;
})();
