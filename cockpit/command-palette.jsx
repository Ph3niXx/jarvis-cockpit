// cockpit/command-palette.jsx
// La palette, ouverte par Ctrl+K ou par la loupe : aller à un onglet, retrouver
// une idée, un concept du wiki ou un article, noter une idée sans changer de
// page. mode "idea" (Alt+Maj+N) : on n'y fait que noter une idée.
//
// La logique pure vit dans cockpit/nav.js (window.cockpitNav) : onglets cherchés
// sans accents, onglets les plus ouverts sur cet appareil, idée et ses
// #libellés (tests/test_nav_view.mjs). Le reste se cherche comme dans l'onglet
// Recherche (lib/search-words.js).
//
// Motif « combobox et listbox » : le curseur reste dans le champ et
// aria-activedescendant désigne la ligne choisie. La fenêtre est celle du kit,
// accrochée en haut de l'écran : au téléphone, le clavier couvre le bas.
(function () {
  const { useState, useEffect, useLayoutEffect, useRef } = React;
  const { cx, fmt, toast, track, Sheet, Notice } = window.UI;
  const Ico = window.Icon;

  const WAIT = 250;    // ms sans frappe avant d'interroger la base
  const MIN_CHARS = 2; // les onglets répondent dès la première lettre
  const FEW = 6;       // articles montrés ; au-delà, l'onglet Recherche
  const NOTHING = { status: "idle", term: "", articles: [], wiki: [] };
  const Words = window.searchWords;
  // Ce qu'on tape, mot par mot : un #libellé compte comme un mot.
  const termsOf = (text) => Words.started(Words.understand(text.replace(/#(?=\p{L})/gu, "")));

  // ── Le carnet ─────────────────────────────────────────────────────────
  // Ses idées sont celles de l'onglet, gardées en mémoire par le chargeur : une
  // fois lues, elles répondent à chaque lettre. null : pas lues, ou en échec.
  async function readBook() {
    const loader = window.cockpitDataLoader;
    try { return (await loader.T2.ideas()) || []; }
    catch (e) { if (loader) loader.invalidateCache("ideas"); return null; }
  }
  // Tous les mots cherchés, où qu'ils soient dans l'idée ; un titre d'abord.
  function inBook(rows, find, max = 4) {
    return (rows || []).filter((r) => r && r.id && r.title)
      .map((r) => ({ r, name: find.test(r.title), any: find.test([r.title, r.description, r.notes, ...(r.labels || [])].join(" ")) }))
      .filter((x) => x.any).sort((a, b) => b.name - a.name).slice(0, max).map((x) => x.r);
  }

  // ── Les lignes ────────────────────────────────────────────────────────
  // Deux-points et guillemets ne restent pas seuls au bord d'une ligne.
  const typo = (s) => fmt.typo(s);
  // Un onglet porte le nom de la navigation, et son nom entier s'il diffère ; un
  // article, le pictogramme de l'onglet où il se lit.
  const stageName = (id) => { // comme l'onglet : une ancienne promue est prête, un statut inconnu parqué
    const stages = (window.IDEAS_DATA || {}).stages || [], named = (x) => (stages.find((s) => s.id === x) || {}).label;
    return named(id === "promoted" ? "ready_to_promote" : id) || named("parked") || "";
  };
  const tabRow = (it) => ({ key: "nav:" + it.id, kind: "nav", icon: it.icon, name: it.short || it.label, hint: it.short !== it.label ? it.label : "", id: it.id });
  const bookRow = (r) => ({ key: "book:" + r.id, kind: "idea_open", icon: "lightbulb", name: typo(r.title), hint: stageName(r.status), id: r.id, row: r });
  const wikiRow = (w) => ({ key: "wiki:" + w.slug, kind: "wiki", icon: "book", name: w.name || w.slug, slug: w.slug });
  const articleRow = (a) => ({
    key: "article:" + a.id, kind: "article", icon: a.section === "claude" ? "terminal" : "antenna", name: typo(window.articleView.titleOf(a) || "Sans titre"),
    hint: [window.articleView.sourceName(a.source), fmt.when(window.articleView.publishedAt(a))].join(", "), url: window.cockpitNav.safeExternalUrl(a.url),
  });

  function Palette({ mode, onClose, activePanel, onNavigate, onIdeaCreated }) {
    const nav = window.cockpitNav;
    const ideaMode = mode === "idea";
    const [query, setQuery] = useState("");
    const [picked, setPicked] = useState(null); // clé choisie aux flèches ou à la souris
    const [book, setBook] = useState(null);
    const [found, setFound] = useState(NOTHING);
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState(null);
    const [counts] = useState(() => nav.openCounts());
    const list = useRef(null);
    const term = query.trim();
    const idea = nav.ideaFromText(query);
    const noting = !!idea.title && idea.labels.length > 0;   // un #libellé dit qu'on note
    const asked = !ideaMode && term.length >= MIN_CHARS && /[\p{L}\p{N}]/u.test(term), abroad = asked && !noting;

    // Le clavier du téléphone couvre la page sans la réduire : la fenêtre se
    // règle sur la hauteur encore visible (--seen, cockpit/styles-palette.css).
    useLayoutEffect(() => {
      const view = window.visualViewport, box = list.current.closest("dialog");
      if (!view) return;
      const fit = () => box.style.setProperty("--seen", Math.round(view.height) + "px");
      fit();
      view.addEventListener("resize", fit);
      return () => view.removeEventListener("resize", fit);
    }, []);

    useEffect(() => {
      if (!asked || book) return;
      let late = false;
      readBook().then((rows) => { if (!late) setBook(rows); });
      return () => { late = true; };
    }, [asked]);

    // Articles et wiki. Une réponse arrivée après une nouvelle frappe est
    // ignorée ; en attendant la sienne, la liste précédente reste affichée.
    useEffect(() => {
      if (!abroad) { setFound(NOTHING); return; }
      const terms = termsOf(term), inArticles = Words.where(["title", "source", "summary"], terms), inWiki = Words.where(["name", "slug", "summary_beginner"], Words.inFrench(terms));
      let late = false;
      setFound((f) => ({ ...f, status: "loading" }));
      const timer = setTimeout(async () => {
        const { sb } = window, base = window.SUPABASE_URL + "/rest/v1/";
        const [articles, wiki] = await Promise.all([
          sb.fetchJSON(`${base}articles?select=id,title,summary,url,source,section,date_published,date_fetched&${inArticles}&order=date_fetched.desc&limit=${FEW}`).catch(() => null),
          sb.fetchJSON(`${base}wiki_concepts?select=slug,name&${inWiki}&order=mention_count.desc&limit=4`).catch(() => null),
        ]);
        if (late) return;
        setFound({ status: articles || wiki ? "done" : navigator.onLine === false ? "offline" : "error", term, articles: articles || [], wiki: wiki || [], lost: !articles ? "Les articles n'ont pas pu être lus." : !wiki ? "Le wiki n'a pas pu être lu." : "" });
      }, WAIT);
      return () => { late = true; clearTimeout(timer); };
    }, [abroad, term]);

    // ── Ce qui s'affiche, regroupé par nature ──
    const groups = [];
    const group = (title, rows) => { if (rows.length) groups.push({ title, rows }); };
    if (!ideaMode) {
      if (!term) group("Onglets fréquents", nav.topPanels(counts, { n: 6, exclude: [activePanel], fill: true }).map((id) => tabRow(nav.findNavItem(id))));
      else group("Onglets", nav.searchNav(query, { counts, limit: 6 }).map(tabRow));
      if (asked) {
        group("Carnet d'idées", inBook(book, Words.finder(Words.inFrench(termsOf(term)))).map(bookRow));
        // Un concept qui porte le mot cherché passe devant les articles qui ne
        // font que le citer.
        const named = (r) => nav.foldText(r.name).includes(nav.foldText(term));
        const wiki = found.wiki.filter((w) => w.slug).map(wikiRow).sort((a, b) => named(b) - named(a));
        const first = wiki.some(named);
        if (first) group("Wiki", wiki);
        const articles = found.articles.map(articleRow).filter((r) => r.url), beyond = found.articles.length === FEW && activePanel !== "search";
        group("Articles", beyond ? [...articles, { key: "search", kind: "search", icon: "search", name: typo(`Tout ce qui parle de « ${found.term} »`), hint: "Recherche", text: found.term }] : articles);
        if (!first) group("Wiki", wiki);
      }
    }
    // Noter reste au pied, à la même place quoi qu'on trouve.
    const note = idea.title ? { key: "idea", kind: "idea", icon: "plus", name: typo(`Noter « ${idea.title} »`), hint: idea.labels.join(", "), idea } : null;
    const answers = groups.flatMap((g) => g.rows), rows = note ? [...answers, note] : answers;

    // La ligne qu'Entrée lancera : celle qu'on a choisie ; « Noter » si l'on
    // note ; sinon la première. Tant que la base cherche, seuls un onglet ou une
    // idée du carnet, déjà en place, sont choisis d'avance : une Entrée trop
    // rapide noterait une idée.
    const settled = ideaMode || (asked && found.term === term && found.status !== "loading");
    const current = rows.find((r) => r.key === picked) || (noting && note) || rows.find((r) => r.kind === "nav" || r.kind === "idea_open") || (settled && rows[0]) || null;
    const at = rows.indexOf(current);
    useEffect(() => {
      const el = at >= 0 && list.current.querySelector('[aria-selected="true"]');
      if (el) el.scrollIntoView({ block: "nearest" });
    }, [current && current.key]);

    // ── Gestes ──
    const createIdea = async (made) => {
      if (saving) return;
      setSaving(true);
      setError(null);
      try {
        const [row] = await window.sb.write("POST", "business_ideas", nav.ideaRow(made, new Date().toISOString()));
        if (!row || !row.id) throw new Error("aucune ligne rendue");
        track("idea_captured", { id: row.id, labels: made.labels.length, source: "palette" });
        track("palette_action", { kind: "idea", query_length: term.length });
        toast("Idée notée");
        // Le Carnet à l'écran l'ajoute lui-même ; sinon, sa liste sera relue.
        if (window.__ideasAdd) window.__ideasAdd(row);
        else if (onIdeaCreated) onIdeaCreated(row);
        onClose();
      } catch (e) {
        // La palette reste ouverte avec son texte : une nouvelle Entrée réessaie.
        console.error(e);
        setError(typo(`${navigator.onLine === false ? "Hors connexion" : "La base n'a pas répondu"} : l'idée n'est pas notée. Réessaie.`));
        setSaving(false);
      }
    };
    const openIdea = (r) => {
      if (window.__ideasShow) { window.__ideasShow(r.id, r.row); onClose(); return; }
      try { localStorage.setItem("ideas-open-entry", r.id); } catch {}   // lue par le Carnet à son arrivée
      onNavigate("ideas");
    };
    const run = (r) => {
      if (saving) return;
      if (r.kind === "idea") { createIdea(r.idea); return; }
      track("palette_action", { kind: r.kind, query_length: term.length });
      if (r.kind === "nav") onNavigate(r.id);
      else if (r.kind === "idea_open") openIdea(r);
      else if (r.kind === "wiki") onNavigate("wiki", { wikiSlug: r.slug });
      else if (r.kind === "search") {
        try { localStorage.setItem("veille-prefill-query", r.text); } catch {}   // lue par la Recherche à son arrivée
        onNavigate("search");
      }
      else {
        track("link_clicked", { url: r.url.slice(0, 200), section: "palette" });
        window.open(r.url, "_blank", "noopener,noreferrer");
        onClose();
      }
    };

    // Tab parcourt la liste comme les flèches ; Échap ferme (la fenêtre du kit).
    const onKeyDown = (e) => {
      // Saisie d'un kana ou d'un kanji en cours : ces touches sont à elle.
      if (e.nativeEvent.isComposing) return;
      const step = e.key === "Tab" ? (e.shiftKey ? -1 : 1) : { ArrowDown: 1, ArrowUp: -1 }[e.key];
      if (step) {
        e.preventDefault();
        const n = rows.length;
        if (n) setPicked((was) => { const i = rows.findIndex((r) => r.key === was); const from = i >= 0 ? i : at; return rows[(Math.max(from, step > 0 ? -1 : 0) + step + n) % n].key; });
      } else if (e.key === "Enter") {
        e.preventDefault();
        if (current) run(current);
      }
    };

    let say = "";
    const alone = `seuls les onglets${book ? " et le carnet" : ""} sont cherchés.`;
    if (saving) say = "Enregistrement…";
    else if (ideaMode && !idea.title) say = "Écris ton idée, puis Entrée. Un #libellé la classe.";
    else if (abroad && found.status === "offline") say = `Hors connexion : ${alone}`;
    else if (abroad && found.status === "error") say = `La base n'a pas répondu : ${alone}`;
    else if (abroad && !settled && !found.articles.length && !found.wiki.length) say = "Recherche dans les articles et le wiki…";
    else if (abroad && settled && found.lost) say = found.lost;
    else if (abroad && !answers.length) say = `Rien pour «\u00a0${term}\u00a0».`;

    const option = (r) => (
      <div key={r.key} id={"pal-" + rows.indexOf(r)} role="option" aria-selected={r === current} className={cx("pal-row", "is-" + r.kind, r === current && "on-glass")}
        onMouseMove={(e) => { if (r !== current && (e.movementX || e.movementY)) setPicked(r.key); }} onClick={() => run(r)}>
        <Ico name={r.icon} size={20} />
        <span className="pal-text"><span className="pal-name">{r.name}</span>{r.hint ? <span className="pal-hint">{r.hint}</span> : null}</span>
        {r.kind === "article" ? <Ico name="external" size={16} /> : null}
      </div>
    );
    // Pendant l'envoi, elle attend la réponse : refusée, l'idée doit retrouver son texte.
    return (
      <Sheet open onClose={() => { if (!saving) onClose(); }} className="pal" title={ideaMode ? "Nouvelle idée" : "Rechercher"}
        actions={(
          // Un doigt posé sur le champ ne tire pas la fenêtre.
          <label className="pal-field" onTouchStart={(e) => e.stopPropagation()}>
            <Ico name={ideaMode ? "lightbulb" : "search"} size={20} />
            <input type="text" data-autofocus="" value={query} readOnly={saving} placeholder={ideaMode ? "Une idée, un #libellé" : "Un onglet, un article, une idée"}
              role="combobox" aria-label={ideaMode ? "Nouvelle idée" : "Chercher un onglet, une idée, un concept, un article, ou noter une idée"}
              aria-expanded={rows.length > 0} aria-controls="pal-list" aria-autocomplete="list" aria-activedescendant={at >= 0 ? "pal-" + at : undefined}
              autoComplete="off" autoCorrect="off" spellCheck={false} enterKeyHint="go"
              onChange={(e) => { setQuery(e.target.value); setPicked(null); setError(null); }} onKeyDown={onKeyDown} />
          </label>
        )}
        footer={note ? <div id="pal-note" onMouseDown={(e) => e.preventDefault()}>{option(note)}</div> : null}>
        {error ? <Notice tone="bad" title={error} /> : null}
        {/* Toucher une ligne laisse le curseur dans le champ, et le clavier ouvert. */}
        <div ref={list} id="pal-list" role="listbox" aria-label="Résultats" aria-owns={note ? "pal-note" : undefined} onMouseDown={(e) => e.preventDefault()}>
          {groups.map((g) => (
            <div key={g.title} className="pal-group" role="group" aria-label={g.title}>
              <p className="pal-title" aria-hidden="true">{g.title}</p>
              {g.rows.map(option)}
            </div>
          ))}
        </div>
        <p className="pal-say" role="status">{typo(say)}</p>
      </Sheet>
    );
  }

  // Une palette neuve à chaque ouverture : ni texte ni choix de la précédente.
  function CommandPalette({ open, mode = "search", ...rest }) {
    return open ? <Palette mode={mode} {...rest} /> : null;
  }

  window.CommandPalette = CommandPalette;
})();
