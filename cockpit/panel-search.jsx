// cockpit/panel-search.jsx
// Recherche : un champ, et ce qui y répond dans les articles, le wiki et les
// idées, groupé par nature. Côte à côte dès qu'il y a la place : sous le champ
// la fiche du wiki et les idées, à droite les articles. Tant qu'on n'a rien
// tapé, l'onglet montre les recherches enregistrées et récentes, et de vrais
// points de départ : les concepts les plus cités et les sources du moment. Un
// sujet se parcourt aussi sans rien taper, les articles récents d'abord.
//
// Ctrl+K appartient à la palette d'app.jsx, sur cet onglet comme ailleurs.
(function () {
  const { useState, useEffect, useLayoutEffect, useMemo, useRef } = React;
  const {
    cx, fmt, toast, toTop, scroller, bookmark, track, useKept, useRead, useRoom, useKeys, Page, Band, Head, Section, Strips, Strip, Search, Chips, Chip, Select, Btn, Rest, List, Row, Empty, Skeleton,
  } = window.UI;
  const Icon = window.Icon;

  const PAUSE = 220;  // ms sans frappe avant de chercher
  const PAGE = 25;    // lignes demandées à la fois
  const KINDS = {
    articles: { label: "Articles", the: "les articles", many: "articles", table: "articles", cols: ["title", "summary", "source"], select: "id,title,source,section,summary,url,fetch_date,date_published", order: "date_fetched.desc,id.asc" },
    wiki: { label: "Wiki", the: "le wiki", many: "fiches", table: "wiki_concepts", cols: ["name", "slug", "summary_beginner", "summary_intermediate"], select: "slug,name,summary_beginner,summary_intermediate", order: "mention_count.desc,slug.asc" },
    ideas: { label: "Idées", the: "les idées", many: "idées", table: "business_ideas", cols: ["title", "description", "notes"], select: "id,title,description,notes,created_at", order: "created_at.desc,id.asc" },
  };
  const NAMES = Object.keys(KINDS);
  const { SECTIONS, sectionName, byline, publishedAt, read: readArticle, tidy, sourceName } = window.articleView;
  const SECTION_CHOICES = [{ value: "", label: "Tous les sujets" }, ...Object.entries(SECTIONS).map(([value, label]) => ({ value, label }))];
  const PERIOD_CHOICES = [{ value: "", label: "Toutes dates" }, { value: "7", label: "7 jours" }, { value: "30", label: "30 jours" }, { value: "90", label: "3 mois" }];
  const NO_FILTER = { section: "", days: "" };
  const ELSEWHERE = "Dans le résumé ou la source";

  const { fold, nameOf, enough, understand, started, inFrench, finder, pieces, where, lacks } = window.searchWords;
  const Found = ({ text, find }) => (find ? pieces(text, find).map((s, i) => (i % 2 ? <mark key={i}>{s}</mark> : s)) : text || null);

  // ── Interroger la base ────────────────────────────────────────────────
  let byWord = true;  // la base sait chercher en début de mot ; sinon, partout
  // `part` : "title", les articles dont le titre répond ; "rest", ceux dont
  // seuls le résumé ou la source répondent.
  async function ask(kind, terms, filters, offset = 0, part = null) {
    const { table, cols, select, order } = KINDS[kind], words = byWord, said = kind === "articles" ? terms : inFrench(terms);
    const parts = ["select=" + select];
    if (said.length) parts.push(where(part === "title" ? ["title"] : cols, said, words));
    if (part === "rest") parts.push(lacks("title", said, words));
    if (kind === "articles" && filters.section) parts.push("section=eq." + filters.section);
    if (kind === "articles" && filters.days) parts.push("fetch_date=gte." + new Date(Date.now() - filters.days * 86400000).toLocaleDateString("sv-SE"));
    parts.push("order=" + order, "limit=" + PAGE, "offset=" + offset);
    const res = await window.sb.fetch(`${window.SUPABASE_URL}/rest/v1/${table}?${parts.join("&")}`, { headers: { Prefer: "count=exact" }, signal: typeof AbortSignal !== "undefined" && AbortSignal.timeout ? AbortSignal.timeout(30000) : undefined });
    if (res.status === 400 && words) { byWord = false; return ask(kind, terms, filters, offset, part); }
    if (!res.ok) throw new Error(`${table} : ${res.status}`);
    const rows = await res.json(), total = Number((res.headers.get("content-range") || "").split("/")[1]);
    return { rows, total: Number.isFinite(total) ? total : rows.length };
  }
  // Une page de résultats, à la suite des `from` premiers. Les articles dont le
  // titre répond passent devant (`sure` : combien ils sont) ; dans chaque part,
  // les plus récents d'abord. Sans terme, tout le sujet choisi. La base range par
  // arrivée, et un relevé arrive d'un bloc : dans une page, la parution départage.
  const outAt = (a) => Date.parse(publishedAt(a)) || 0, latest = (rows) => rows.slice().sort((a, b) => outAt(b) - outAt(a));
  async function askPage(kind, terms, filters, from = 0, sure = 0) {
    if (kind !== "articles") return ask(kind, terms, filters, from);
    if (!terms.length) { const page = await ask(kind, terms, filters, from); return { ...page, rows: latest(page.rows) }; }
    const [titles, rest] = await Promise.all([from && from >= sure ? { rows: [], total: sure } : ask(kind, terms, filters, from, "title"), ask(kind, terms, filters, Math.max(0, from - sure), "rest")]);
    const whole = from + titles.rows.length >= titles.total;
    return { rows: latest(titles.rows).concat(latest(whole ? rest.rows.slice(0, PAGE - titles.rows.length) : [])), sure: titles.total, total: titles.total + rest.total };
  }

  // ── Textes des résultats ──────────────────────────────────────────────
  // Le passage du résumé qui répond, ou son début.
  function excerpt(source, find) {
    const text = String(source || ""), m = find && fold(text).match(new RegExp(find.source, "u"));
    const from = m && m.index > 90 ? text.indexOf(" ", m.index - 70) + 1 : 0, cut = text.slice(from, from + 240);
    return (from ? "… " : "") + (from + 240 < text.length ? cut.replace(/\s+\S*$/, "") + " …" : cut);
  }

  // ── Recherches gardées sur l'appareil ─────────────────────────────────
  const RECENT_KEY = "search.recent", SAVED_KEY = "search.saved";
  const PREFILL_KEY = "veille-prefill-query";  // posée par un autre onglet qui veut une recherche
  const readList = (key) => { try { const v = JSON.parse(localStorage.getItem(key) || "[]"); return Array.isArray(v) ? v.filter(Boolean) : []; } catch { return []; } };
  const writeList = (key, list) => { try { localStorage.setItem(key, JSON.stringify(list)); return true; } catch { return false; } };
  const readRecent = () => readList(RECENT_KEY).filter((r) => r.q);
  const readSaved = () => readList(SAVED_KEY).map((s) => ({ ...s, query: s.query || s.q })).filter((s) => s.query);

  const idOf = (r) => r.id || r.slug;
  const mouse = () => window.matchMedia("(pointer: fine)").matches;

  // ── L'onglet ──────────────────────────────────────────────────────────
  function PanelSearch({ onNavigate }) {
    // La recherche attend le retour, et la ligne d'où l'on est parti lire une fiche du
    // wiki ou une idée aussi (`place`). Demandée par un autre onglet, elle est neuve.
    const [wanted] = useState(() => { try { return (localStorage.getItem(PREFILL_KEY) || "").trim(); } catch { return ""; } });
    const [text, setText] = useKept("search.text", wanted, !!wanted);
    const [scope, setScope] = useKept("search.scope", "all", !!wanted);
    const [filters, setFilters] = useKept("search.filters", NO_FILTER, !!wanted);
    const [found, setFound] = useKept("search.found", null, !!wanted);
    const [place] = useKept("search.place", () => ({}), !!wanted);
    const [busy, setBusy] = useState(false);
    const [more, setMore] = useState(null);       // suite de la liste : "busy", "failed"
    const [round, setRound] = useState(0);
    const [recent, setRecent] = useState(readRecent);
    const [wiped, setWiped] = useState(null);     // récentes effacées à l'instant, pour « Annuler »
    const [saved, setSaved] = useState(readSaved); // `gone` : retirée, encore à sa place pour « Annuler »
    const [read, mark] = useRead();
    const room = useRoom(), wide = room >= 2, filtered = !!(filters.section || filters.days);
    const field = useRef(null), run = useRef(0), entered = useRef(false);
    // Plié en pleine liste, on la garde entière plutôt que les dix articles de
    // « Tout » : la lecture continue au même endroit. Déplié, « Tout » revient,
    // sauf si un sujet ou une période a été choisi entre-temps.
    const [laid, setLaid] = useState({ wide, stay: false });
    if (laid.wide !== wide) {
      const stay = !wide && scope === "all" && !!found && scroller().scrollTop > 100;
      setLaid({ wide, stay });
      if (stay) setScope("articles"); else if (wide && laid.stay && scope === "articles" && !filtered) setScope("all");
    }

    const typed = text.trim(), query = enough(typed) ? typed : "", asking = !!(query || filters.section);
    const total = found ? NAMES.reduce((n, k) => n + (found[k] ? found[k].total : 0), 0) : 0;

    // Une recherche entre dans les récentes quand on s'en est servi (Entrée,
    // résultat ouvert, enregistrement) ou qu'elle est restée deux secondes à
    // l'écran. Pas à chaque lettre.
    const putRecent = (list) => { writeList(RECENT_KEY, list); setRecent(list); };
    const settle = (used) => {
      if (!found || !found.q || !total || (!used && Date.now() - found.at < 2000)) return;
      putRecent([{ q: found.q, ts: Date.now(), results: total }, ...readRecent().filter((r) => fold(r.q) !== fold(found.q))].slice(0, 10));
    };
    const look = (kind) => { setScope(kind); if (kind !== "articles" && filtered) setFilters(NO_FILTER); };
    const type = (value) => { entered.current = false; if (query && value.trim().length < 2) { settle(false); look("all"); } setText(value); };
    // Sans rien de tapé, ôter le sujet ramène aux points de départ.
    const narrow = (change) => { const next = { ...filters, ...change }, stays = !!(query || next.section); setScope(stays ? "articles" : "all"); setFilters(stays ? next : NO_FILTER); };
    // Un bouton qui disparaît quand on le touche rend le focus à ce qui l'a
    // remplacé, sauf si le champ le tient.
    const hand = (find) => requestAnimationFrame(() => { const to = document.querySelector(find); if (to && document.activeElement !== field.current) to.focus({ preventScroll: true }); });
    const launch = (value) => { settle(false); look("all"); setText(value); setSaved(readSaved()); toTop(); hand("#main-content"); };
    const browse = (section) => { settle(false); setScope("articles"); setFilters({ section, days: "" }); setText(""); toTop(); hand("#main-content"); };
    const goTo = (kind) => { look(kind); toTop(); hand(".search-filters .u-chip.is-on"); };

    const live = useRef(null);
    live.current = settle;
    useEffect(() => {
      try { localStorage.removeItem(PREFILL_KEY); } catch {}
      // À la souris, prêt à taper. Au doigt, le clavier cacherait les points de
      // départ : on attend un toucher. Après l'application, qui vient de donner
      // le focus à la page.
      const t = mouse()
        ? setTimeout(() => { if (field.current && !document.querySelector("dialog[open]")) { field.current.focus({ preventScroll: true }); field.current.select(); } }, 0) : 0;
      // Fermer l'application, ou en changer, garde aussi la recherche en cours.
      const leave = () => live.current(false), hide = () => { if (document.visibilityState === "hidden") leave(); };
      window.addEventListener("pagehide", leave);
      document.addEventListener("visibilitychange", hide);
      return () => {
        clearTimeout(t);
        window.removeEventListener("pagehide", leave);
        document.removeEventListener("visibilitychange", hide);
        leave();
      };
    }, []);
    useLayoutEffect(() => { if (place.back) place.back(); place.back = null; }, []);

    useEffect(() => {
      const id = ++run.current;
      setMore(null);
      if (!asking) { setFound(null); setBusy(false); return undefined; }
      const key = JSON.stringify([query, filters, round]);
      if (found && found.key === key) { setBusy(false); return undefined; }
      const fresh = !!query && (!found || found.q !== query);
      setBusy(true);
      const t = setTimeout(async () => {
        const next = { key, q: query, terms: [], failed: [] };
        try {
          const kinds = query ? NAMES : ["articles"], every = (terms) => { next.terms = terms; return Promise.allSettled(kinds.map((k) => askPage(k, terms, filters))); };
          let got = await every(query ? understand(query) : []);
          // Rien pour un mot de trois lettres : il n'est peut-être pas fini, « mis » mène à « Mistral ».
          const wider = started(next.terms);
          if (!filtered && got.every((r) => r.status === "fulfilled" && !r.value.total) && wider.some((forms, i) => forms !== next.terms[i])) got = await every(wider);
          next.find = query ? finder(next.terms) : null;
          got.forEach((r, i) => {
            if (r.status === "rejected") { console.error("[recherche]", kinds[i], r.reason); next.failed.push(kinds[i]); }
            next[kinds[i]] = r.status === "fulfilled" ? r.value : null;
          });
        } catch (e) { console.error("[recherche]", e); next.failed = NAMES; }
        if (run.current !== id) return;
        next.at = Date.now();
        setFound(next);
        setBusy(false);
        if (fresh) track("search_performed", { query_length: query.length, results_count: NAMES.reduce((n, k) => n + (next[k] ? next[k].total : 0), 0) });
      }, fresh ? PAUSE : 0);
      return () => clearTimeout(t);
    }, [text, filters, round]);

    const loadMore = async (kind) => {
      const id = run.current, { rows, sure } = found[kind];
      setMore("busy");
      try {
        const next = await askPage(kind, found.terms, filters, rows.length, sure);
        if (run.current !== id) return;
        setFound((f) => { const seen = new Set(f[kind].rows.map(idOf)); return { ...f, [kind]: { ...next, rows: f[kind].rows.concat(next.rows.filter((r) => !seen.has(idOf(r)))) } }; });
        setMore(null);
      } catch (e) {
        console.error("[recherche]", e);
        if (run.current === id) setMore("failed");
      }
    };

    // ── Recherches enregistrées ─────────────────────────────────────────
    const same = saved.find((s) => !s.gone && fold(s.query) === fold(query));
    const store = (list) => {
      if (writeList(SAVED_KEY, list.filter((s) => !s.gone).map(({ gone, ...s }) => s))) { setSaved(list); return true; }
      toast("La mémoire de l'appareil est pleine.", { kind: "error" });
      return false;
    };
    const handleSaveSearch = async () => {
      const answer = await window.cockpitPrompt("Nom de cette recherche", query);
      if (answer === null || answer === undefined) return;
      const name = String(answer).trim() || query;
      settle(true);
      if (!store([{ name, query, ts: Date.now() }, ...readSaved().filter((s) => s.name !== name)].slice(0, 20))) return;
      track("search_saved", { query_length: query.length });
      toast("Recherche enregistrée");
    };
    const setGone = (one, gone) => store(saved.map((s) => (s.name === one.name ? { ...s, gone } : s)));
    // Depuis le champ, la liste n'est pas sous les yeux : le message la remplace.
    const forget = () => { const before = saved; if (setGone(same, true)) toast("Recherche retirée", { action: { label: "Annuler", onClick: () => store(before) } }); };

    // ── Clavier : le focus passe du champ aux résultats ─────────────────
    // Dans l'ordre où l'on s'en sert : la fiche du wiki qui porte ce nom, les
    // résultats, puis le reste du volet.
    const links = () => [".search-side .u-strip.is-sure", ".search-results :is(a, button).u-row-main", ".search-side .u-strip:not(.is-sure)"].flatMap((css) => [...document.querySelectorAll(css)]);
    const toField = () => { if (field.current) { field.current.focus(); field.current.select(); } };
    const toFirst = () => { const first = links()[0]; if (first) first.focus(); };
    const move = (step) => {
      const all = links(), at = all.indexOf(document.activeElement);
      if (at < 0) return false;
      if (at + step < 0) toField(); else if (all[at + step]) all[at + step].focus();
      return true;
    };
    useKeys({ ArrowDown: () => move(1), ArrowUp: () => move(-1), Escape: () => { if (!asking) return false; toField(); return true; } });
    const onFieldKey = (e) => {
      if (e.nativeEvent.isComposing) return;
      if (e.key === "Escape" && text) { e.preventDefault(); type(""); return; }
      const enter = e.key === "Enter", ready = !busy && !!found && found.q === query;
      if (!enter && e.key !== "ArrowDown") return;
      if (enter) { if (ready) settle(true); else entered.current = true; }
      // Au doigt, « Rechercher » referme le clavier, sans plus.
      if (!mouse()) { if (enter) field.current.blur(); return; }
      e.preventDefault();
      if (ready) toFirst();
    };
    // Entrée tapée avant les résultats : ils prennent le focus en arrivant.
    useEffect(() => {
      if (!entered.current || !found || found.q !== query) return;
      entered.current = false;
      settle(true);
      if (document.activeElement === field.current) toFirst();
    }, [found]);

    // ── Résultats ───────────────────────────────────────────────────────
    const leaveFor = () => { live.current(true); place.back = bookmark(); };
    const openWiki = (slug) => { leaveFor(); onNavigate("wiki", "lien", { wikiSlug: slug }); };
    const openIdea = (id) => { leaveFor(); try { localStorage.setItem("ideas-open-entry", id); } catch {} onNavigate("ideas"); };
    // Le passage qui répond, pris dans celui des deux textes qui répond le mieux.
    const telling = (f, first, other) => excerpt(tidy(f.hits(other) > f.hits(first) ? other : first), f);
    const about = (w, f) => telling(f, w.summary_beginner, w.summary_intermediate), gist = (i, f) => telling(f, i.description, i.notes);
    // Seules sur la fiche, une définition ou une idée s'y lisent en entier, et le
    // passage qui répond suit quand il est dans l'autre texte.
    const entire = (f, name, first, other) => (
      <><span className="search-text"><Found text={tidy(first)} find={f} /></span>{other && !f.test(`${name} ${first}`) ? <span className="search-text is-more"><Found text={excerpt(tidy(other), f)} find={f} /></span> : null}</>
    );
    const rows = {
      articles: (a, f) => {
        const { title: name, text, ...r } = readArticle(a), source = r.release ? null : r.source;
        const sure = !f || f.test(name);   // le titre répond : inutile de surligner aussi la source
        const line = byline({ ...r, source: null, sectionName: filters.section ? null : r.sectionName }, fmt.when(publishedAt(a)));
        return (
          <Row key={a.id} href={a.url} title={<Found text={name} find={f} />} className={sure ? "is-sure" : undefined} dim={!!read[a.id]} onClick={() => { live.current(true); mark(a.id); }}
            meta={<><span className="search-text"><Found text={excerpt(text, f)} find={f} /></span><span>{sure || !source ? source : <Found text={source} find={f} />}{source ? ", " : ""}{line}</span></>} />
        );
      },
      wiki: (w, f, alone) => (
        <Row key={w.slug} title={<Found text={w.name} find={f} />} onClick={() => openWiki(w.slug)}
          meta={alone ? entire(f, w.name, w.summary_beginner, w.summary_intermediate) : <span className="search-text"><Found text={f.test(w.name) ? tidy(w.summary_beginner) : about(w, f)} find={f} /></span>} />
      ),
      ideas: (i, f, alone) => (
        <Row key={i.id} title={<Found text={i.title} find={f} />} onClick={() => openIdea(i.id)}
          meta={<>{alone ? entire(f, i.title, i.description, i.notes) : <span className="search-text"><Found text={gist(i, f)} find={f} /></span>}{i.created_at ? <span>Notée le {fmt.date(i.created_at)}</span> : null}</>} />
      ),
    };
    // Sous le champ, sur grand écran : la fiche du wiki qui porte le nom cherché
    // donne sa définition entière, les autres le passage qui répond.
    const strips = {
      wiki: (w, f, at) => {
        const sure = f.test(w.name);
        return <Strip key={w.slug} className={sure ? "is-sure" : undefined} title={<Found text={w.name} find={f} />} meta={sure && !at ? tidy(w.summary_beginner) : <Found text={about(w, f)} find={f} />} onClick={() => openWiki(w.slug)} />;
      },
      ideas: (i, f) => <Strip key={i.id} title={<Found text={i.title} find={f} />} meta={<Found text={gist(i, f)} find={f} />} onClick={() => openIdea(i.id)} />,
    };
    const has = (k) => !!(found && found[k] && found[k].rows.length);
    // La nature choisie si elle répond encore à ce qui est tapé, sinon tout. Côte
    // à côte, tout est déjà sous les yeux : à droite les articles.
    const held = scope !== "all" && (filtered || has(scope)) ? scope : "all";
    const where = wide && held === "all" ? "articles" : held;
    const { side, groups } = useMemo(() => {
      if (!found) return { side: [], groups: [] };
      const list = (k) => (found[k] ? found[k].rows : []);
      const named = list("wiki").filter((w) => found.find.test(w.name)), wiki = named.concat(list("wiki").filter((w) => !named.includes(w)));
      // Téléphone fermé : une seule définition, les articles tiennent au-dessus du clavier.
      const best = { wiki: (named.length ? named : wiki).slice(0, room || !named.length ? 3 : 1), ideas: list("ideas").slice(0, 3), articles: list("articles").slice(0, 10) };
      // Sur téléphone, tout à la suite : la fiche du wiki qui porte le nom passe devant.
      const order = named.length ? ["wiki", "articles", "ideas"] : ["articles", "wiki", "ideas"];
      const group = (kind, items) => { const { total = 0, sure = 0 } = found[kind] || {}; return { kind, items, total, titles: sure, sure: Math.min(items.length, sure) }; };
      const full = (groups) => groups.filter((g) => g.items.length).map((g) => ({ ...g, rest: g.total - g.items.length }));
      return {
        side: full(wide ? ["wiki", "ideas"].filter((k) => k !== where).map((k) => group(k, best[k])) : []),
        groups: full(where === "all" ? order.map((k) => group(k, best[k])) : [group(where, where === "wiki" ? wiki : list(where))]),
      };
    }, [found, where, room]);
    // Les lignes ne se refont pas à chaque lettre tapée.
    const lines = useMemo(() => groups.map(({ kind, items }) => items.map((r) => rows[kind](r, found.find, where !== "all"))), [groups, read]);
    const cards = useMemo(() => side.map(({ kind, items }) => items.map((r, i) => strips[kind](r, found.find, i))), [side]);
    const shown = groups.concat(side).reduce((n, g) => n + g.total, 0);
    const failed = found ? found.failed : [], retry = () => setRound((n) => n + 1), dead = failed.length === (found && !found.q ? 1 : NAMES.length);
    const seeAll = ({ kind, total: n }) => <Btn kind={kind === "articles" ? "quiet" : "bare"} size={kind === "articles" ? undefined : "sm"} onClick={() => goTo(kind)}>Voir les {fmt.n(n)} {KINDS[kind].many}</Btn>;
    const lost = !!found && !shown && !filtered && !failed.length;   // rien nulle part : on repart des mêmes points de départ
    const browsing = !!found && !found.q, subject = found && found.q && !filters.section ? nameOf(found.q, SECTIONS) : "";
    // Une lecture ratée n'est pas une absence de résultat : le bandeau le dit.
    const none = found && !groups.length && !(where === "all" ? failed.length : failed.includes(where)) ? browsing ? (
      <Empty title={`Aucun article ${filters.days ? "sur cette période" : "sur ce sujet"}`} action={filters.days ? <Btn onClick={() => narrow({ days: "" })}>Toutes les dates</Btn> : null} />
    ) : (
      <Empty title={`${total ? "Aucun article" : "Rien"} pour « ${found.q} »`} action={filtered ? <Btn onClick={() => setFilters(NO_FILTER)}>Effacer les filtres</Btn> : subject ? <Btn onClick={() => browse(subject)}>Voir les articles du sujet {SECTIONS[subject]}</Btn> : null}>
        {filtered ? "Rien avec ce sujet et cette période." : "Les articles sont en anglais : essaie un mot plus court, ou son équivalent anglais."}
      </Empty>
    ) : null;

    return (
      <Page className={cx("is-split search", asking && "is-asking")}>
        <Band>
          <Head title="Recherche">
            <div className="search-bar">
              <Search className="search-field" inputRef={field} value={text} onChange={type} onKeyDown={onFieldKey} label="Chercher dans les articles, le wiki et les idées" placeholder={filters.section ? `Chercher dans ${SECTIONS[filters.section]}` : "Articles, wiki, idées"} />
              {query ? <Btn className="search-keep" icon={same ? "bookmark_filled" : "bookmark"} aria-pressed={!!same} label="Enregistrer cette recherche" title={same ? "Retirer des recherches enregistrées" : "Enregistrer cette recherche"} onClick={same ? forget : handleSaveSearch} /> : null}
            </div>
          </Head>
          {asking && (!found || total || filtered) ? (
            <div className="search-filters">
              <Chips label="Où chercher" className="is-scroll">
                {wide ? null : <Chip on={where === "all"} onClick={() => look("all")}>Tout</Chip>}
                {NAMES.map((k) => {
                  const n = found && found[k] ? found[k].total : null;
                  return <Chip key={k} on={where === k} count={n} disabled={!!found && !n && where !== k} onClick={() => look(k)}>{KINDS[k].label}</Chip>;
                })}
              </Chips>
              {where === "articles" ? (
                <div className="search-narrow">
                  <Select label="Sujet" value={filters.section} options={SECTION_CHOICES} onChange={(section) => narrow({ section })} />
                  <Select label="Période" value={filters.days} options={PERIOD_CHOICES} onChange={(days) => narrow({ days })} />
                </div>
              ) : null}
            </div>
          ) : null}
          {side.map((g, at) => (
            <Section key={g.kind} title={KINDS[g.kind].label} className={cx("search-side", busy && "is-busy")} actions={g.rest > 0 ? seeAll(g) : null}>
              <Strips>{cards[at]}</Strips>
            </Section>
          ))}
          <div className="search-past">
            {saved.length && !asking ? (
              <Section title="Enregistrées">
                <List>{saved.map((s) => (
                  <Row key={s.name} title={s.name} dim={s.gone} meta={s.gone ? "Retirée" : s.query !== s.name ? s.query : null} onClick={s.gone ? undefined : () => launch(s.query)}
                    actions={s.gone ? <Btn kind="bare" size="sm" onClick={() => setGone(s, false)}>Annuler</Btn> : <Btn kind="bare" icon="x" label={`Retirer « ${s.name} »`} onClick={() => setGone(s, true)} />} />
                ))}</List>
              </Section>
            ) : null}
            {recent.length || wiped ? (
              <Section title="Récentes" note={recent.length ? null : "Effacées."}
                actions={recent.length ? <Btn kind="bare" size="sm" onClick={() => { setWiped(recent); putRecent([]); }}>Effacer</Btn> : wiped ? <Btn kind="bare" size="sm" onClick={() => { putRecent(wiped); setWiped(null); }}>Annuler</Btn> : null}>
                {recent.length ? <Chips label="Récentes">{recent.slice(0, 8).map((r) => <Chip key={r.q} aria-pressed={undefined} onClick={() => launch(r.q)}>{r.q}</Chip>)}</Chips> : null}
              </Section>
            ) : null}
            {wide ? <Concepts onPick={launch} /> : null}
          </div>
        </Band>
        <Band on="paper" className={cx("search-results", busy && found && "is-busy")}>
          <p className="u-sr" role="status">{!asking ? "" : busy || !found ? "Recherche en cours" : dead ? "La recherche n'a pas abouti" : shown ? fmt.plural(shown, "résultat") : failed.length ? "Lecture incomplète" : "Aucun résultat"}</p>
          {!asking ? <>{wide ? null : <Concepts onPick={launch} />}<Sources onPick={launch} onBrowse={browse} /></>
            : !found ? <Skeleton rows={6} />
            : dead ? <Empty icon="alert" title="La recherche n'a pas abouti" action={<Btn kind="solid" icon="refresh" onClick={retry}>Réessayer</Btn>}>La base n'a pas répondu.</Empty>
            : (
              <>
                <window.Shell.UnreadNotice what={failed.map((k) => KINDS[k].the)} onRetry={retry} />
                {groups.map((g, at) => {
                  // Côte à côte, les filtres disent déjà « Articles » : la fiche dit où le mot est.
                  const told = wide && g.kind === "articles", alone = where !== "all";
                  const go = g.kind !== "articles" ? (g.rest > 0 && !alone && at ? seeAll(g) : null)
                    : subject && (wide || !alone) ? <Btn kind="bare" size="sm" title="Voir tous les articles de ce sujet" onClick={() => browse(subject)}>Sujet {SECTIONS[subject]}<Icon name="chevron_right" size={16} /></Btn> : null;
                  return (
                    <Section key={g.kind} title={browsing ? SECTIONS[filters.section] : !told ? KINDS[g.kind].label : g.sure ? "Dans le titre" : ELSEWHERE} count={!told ? undefined : g.sure ? g.titles : g.total}
                      className={cx("search-group", groups.length === 1 && !go && "is-one", g.kind !== "articles" && (alone ? "is-whole" : g.kind === "wiki" && "is-brief"))} actions={go}>
                      <List>{g.sure ? lines[at].slice(0, g.sure) : lines[at]}</List>
                      {g.sure && g.sure < lines[at].length ? <><h3 className={cx(wide ? "u-h2" : "u-h3", "search-rest")}>{ELSEWHERE}{wide ? <span className="u-count">{fmt.n(g.total - g.titles)}</span> : null}</h3><List>{lines[at].slice(g.sure)}</List></> : null}
                      {!g.rest ? null : alone ? <Rest busy={more === "busy"} left={g.rest} by={PAGE} fem={g.kind !== "articles"} onMore={() => { loadMore(g.kind); }}>{more === "failed" ? "Pas de réponse, réessayer" : null}</Rest>
                        : g.kind === "articles" ? seeAll(g) : null}
                    </Section>
                  );
                })}
                {none}
                {lost && !wide ? <Concepts onPick={launch} /> : null}
                {none && !filtered ? <Sources onPick={launch} onBrowse={browse} /> : null}
              </>
            )}
        </Band>
      </Page>
    );
  }

  // ── Rien de tapé : par où commencer ───────────────────────────────────
  // Des noms sans nombre : la recherche remonte toutes les archives, elle n'en
  // rendrait pas le même.
  function Concepts({ onPick }) {
    const { signals } = window.__COCKPIT_RAW || {};
    const { names, monday } = useMemo(() => {
      const rows = (signals || []).filter((s) => s && s.term && s.week_start), by = new Map();
      // Depuis le lundi d'avant : un mardi, la semaine n'a encore rien à dire.
      const weeks = [...new Set(rows.map((s) => s.week_start))].sort().slice(-2);
      rows.filter((s) => weeks.includes(s.week_start)).forEach((s) => by.set(s.term, (by.get(s.term) || 0) + (Number(s.mention_count) || 0)));
      const most = [...by].filter(([, n]) => n > 0).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "fr")).slice(0, 24);
      // « RAG (Retrieval-Augmented Generation) » se lit et se cherche « RAG ».
      return { names: most.map(([name]) => name.replace(/\s*\(.+\)$/, "")), monday: weeks[0] };
    }, [signals]);
    if (!names.length) return null;
    return (
      <Section title="Concepts en vue" note={`Les plus cités d'abord, depuis le ${fmt.dayShort(monday)}`} className="search-concepts">
        <Chips label="Concepts en vue">{names.map((name) => <Chip key={name} aria-pressed={undefined} onClick={() => onPick(name)}>{name}</Chip>)}</Chips>
      </Section>
    );
  }
  // Demandées ici et pas au démarrage : seul cet écran s'en sert.
  const recentSources = () => window.cockpitDataLoader.T2.recent_sources();
  function Sources({ onPick, onBrowse }) {
    const [rows, setRows] = useState(null);
    useEffect(() => {
      let on = true;
      recentSources().catch(() => []).then((list) => { if (on) setRows(list); });
      return () => { on = false; };
    }, []);
    const groups = useMemo(() => {
      const by = new Map((rows || []).filter((a) => a && a.source).map((a) => [a.source, sectionName(a) || "Autres"]));
      return Object.entries(SECTIONS).concat([[null, "Analyses"], [null, "Autres"]]).map(([key, name]) => ({
        key, name, list: [...by.keys()].filter((s) => by.get(s) === name).map((s) => [s, sourceName(s) || s]).sort((a, b) => a[1].localeCompare(b[1], "fr")),
      })).filter((g) => g.list.length);
    }, [rows]);
    if (!rows) return null;
    if (!groups.length) return <Empty icon="search" title="Tape un mot">La recherche couvre toutes les archives : articles, wiki et idées.</Empty>;
    return (
      <Section title="Sources actives" count={groups.reduce((n, g) => n + g.list.length, 0)}>
        <div className="search-index">
          {groups.map((g) => (
            <div key={g.name}>
              {groups.length > 1 ? <h3 className="u-h3">{g.key ? <button type="button" onClick={() => onBrowse(g.key)}>{g.name}<Icon name="chevron_right" size={16} /></button> : g.name}</h3> : null}
              <ul>{g.list.map(([source, name]) => <li key={source}><button type="button" onClick={() => onPick(`"${source}"`)}>{name}</button></li>)}</ul>
            </div>
          ))}
        </div>
      </Section>
    );
  }

  window.PanelSearch = PanelSearch;
})();
