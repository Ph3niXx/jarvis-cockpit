// Panel Wiki IA — Bibliothèque vivante
// États : hub (recherche + liste) → detail (entrée ouverte)
const { useState: useStateWiki, useMemo: useMemoWiki, useEffect: useEffectWiki } = React;

function PanelWiki({ data }) {
  const w = window.WIKI_DATA;
  const [active, setActive] = useStateWiki(null); // entry in detail view
  const [query, setQuery] = useStateWiki("");
  const [category, setCategory] = useStateWiki("all");
  const [sort, setSort] = useStateWiki("recent"); // recent | alpha | popular

  // Consume deep-link stash from app.jsx (#wiki/slug) — single-use.
  useEffectWiki(() => {
    try {
      const slug = localStorage.getItem("wiki-open-entry");
      if (slug) {
        localStorage.removeItem("wiki-open-entry");
        const entry = (w.entries || []).find(e => e.id === slug || e.slug === slug);
        if (entry) setActive(entry);
      }
    } catch {}
  }, []);

  const filtered = useMemoWiki(() => {
    let list = w.entries.slice();
    if (category !== "all") list = list.filter(e => e.category === category);
    if (query.trim()) {
      const q = query.toLowerCase();
      list = list.filter(e =>
        e.title.toLowerCase().includes(q) ||
        e.excerpt.toLowerCase().includes(q) ||
        e.tags.some(t => t.toLowerCase().includes(q))
      );
    }
    if (sort === "recent") {
      const ts = (e) => {
        if (e.updated_iso) { const t = new Date(e.updated_iso).getTime(); if (!isNaN(t)) return t; }
        if (e.updated === "aujourd'hui" || e.updated === "hier") return Date.now();
        return 0;
      };
      list.sort((a, b) => ts(b) - ts(a));
    } else if (sort === "alpha") {
      list.sort((a, b) => a.title.localeCompare(b.title));
    } else if (sort === "popular") {
      list.sort((a, b) => b.read_count - a.read_count);
    }
    return list;
  }, [w.entries, category, query, sort]);

  // Pinned state : combine DB flag + localStorage overrides
  const pinnedIds = getPinnedIds();
  const pinned = w.entries.filter(e => e.pinned || pinnedIds.has(e.id));

  // ─── Detail view ───────────────────
  if (active) {
    return <WikiDetail entry={active} allEntries={w.entries} onBack={() => setActive(null)} onOpen={(e) => setActive(e)} />;
  }

  // ─── HUB ───────────────────────────
  return (
    <div className="panel-page" data-screen-label="Wiki IA">
      {/* Hero compact — bibliothèque vivante */}
      <div className="panel-hero panel-hero--compact">
        <div className="panel-hero-eyebrow">Apprentissage · Wiki IA · Bibliothèque vivante</div>
        <h1 className="panel-hero-title">
          Les concepts de ta veille,<br/>
          <em className="serif-italic">en fiches</em>.
        </h1>
        <p className="panel-hero-sub">
          <strong>{w.stats.total} entrées</strong>, dont <strong>{w.stats.updated_this_week}</strong> mises à jour cette semaine.
        </p>
      </div>

      {/* Search bar — proéminente */}
      <div className="wiki-searchbar">
        <div className="wiki-search-input-wrap">
          <Icon name="search" size={18} stroke={1.5} />
          <input
            type="text"
            className="wiki-search-input"
            placeholder="Recherche une entrée, un terme, un tag…"
            value={query}
            onChange={e => setQuery(e.target.value)}
            autoFocus
          />
          {query && (
            <button className="wiki-search-clear" onClick={() => setQuery("")} aria-label="Effacer la recherche" title="Effacer">×</button>
          )}
          <kbd className="wiki-search-kbd">⌘K</kbd>
        </div>
      </div>

      {/* Filters row */}
      <div className="wiki-filters">
        <div className="wiki-filter-group">
          <span className="wiki-filter-label">Catégorie</span>
          <div className="wiki-filter-pills">
            {w.categories.map(c => (
              <button key={c.id} className={`pill ${category === c.id ? "is-active" : ""}`} onClick={() => setCategory(c.id)}>
                {c.label}
              </button>
            ))}
          </div>
        </div>
        <div className="wiki-filter-row-bottom">
          <div className="wiki-filter-inline">
            <span className="wiki-filter-label">Tri</span>
            <div className="wiki-filter-pills">
              <button className={`pill ${sort === "recent" ? "is-active" : ""}`} onClick={() => setSort("recent")}>Récent</button>
              <button className={`pill ${sort === "popular" ? "is-active" : ""}`} onClick={() => setSort("popular")}>Plus cités</button>
              <button className={`pill ${sort === "alpha" ? "is-active" : ""}`} onClick={() => setSort("alpha")}>A–Z</button>
            </div>
          </div>
          <div className="wiki-result-count">{filtered.length} entrée{filtered.length > 1 ? "s" : ""}</div>
        </div>
      </div>

      {/* Pinned (quick access) — only if no filter */}
      {!query && category === "all" && pinned.length > 0 && (
        <section className="wiki-pinned">
          <div className="section-kicker">Épinglées · accès rapide</div>
          <div className="wiki-pinned-list">
            {pinned.map(e => (
              <button key={e.id} className="wiki-pinned-item" onClick={() => setActive(e)}>
                <span className={`wiki-kind-dot wiki-kind-dot--${e.kind}`} />
                <span className="wiki-pinned-title">{e.title}</span>
                <span className="wiki-pinned-meta">{e.read_time} min · {e.category_label}</span>
              </button>
            ))}
          </div>
        </section>
      )}

      {/* Entry list — éditorial dense */}
      {filtered.length > 0 ? (
        <div className="wiki-list">
          {filtered.map(e => (
            <WikiListItem key={e.id} entry={e} onOpen={() => setActive(e)} query={query} />
          ))}
        </div>
      ) : (
        <div className="wiki-empty">
          <div className="section-kicker">Aucun résultat</div>
          <h3 className="wiki-empty-title">Rien dans la bibliothèque sur <em className="serif-italic">« {query} »</em></h3>
          <p className="wiki-empty-body">Essaie un autre terme ou une autre catégorie.</p>
        </div>
      )}
    </div>
  );
}

// ─────────────────────────────────────────────────────────
// List item — ligne éditoriale
// ─────────────────────────────────────────────────────────
function WikiListItem({ entry: e, onOpen, query }) {
  const highlight = (text) => {
    if (!query || !query.trim()) return text;
    const re = new RegExp(`(${query.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&')})`, 'gi');
    const parts = text.split(re);
    return parts.map((p, i) => re.test(p) ? <mark key={i}>{p}</mark> : p);
  };
  return (
    <article className={`wiki-item wiki-item--${e.kind}`} onClick={onOpen}>
      <header className="wiki-item-head">
        <span className={`wiki-kind-dot wiki-kind-dot--${e.kind}`} />
        <span className="wiki-item-kind">{e.kind === "auto" ? "Synthèse" : "Note perso"}</span>
        <span className="wiki-item-sep">·</span>
        <span className="wiki-item-cat">{e.category_label}</span>
        <span className="wiki-item-sep">·</span>
        <span className="wiki-item-updated">màj {e.updated}</span>
      </header>
      <h3 className="wiki-item-title">{highlight(e.title)}</h3>
      <p className="wiki-item-excerpt">{highlight(e.excerpt)}</p>
      <footer className="wiki-item-foot">
        <span className="wiki-item-time">
          <Icon name="clock" size={11} stroke={1.75} /> {e.read_time} min
        </span>
        <span className="wiki-item-sep">·</span>
        <span className="wiki-item-words">{e.word_count.toLocaleString("fr")} mots</span>
        <span className="wiki-item-sep">·</span>
        {/* Le compteur vient de la veille (mentions dans les articles), pas
            d'un suivi de lecture : le libellé le dit. */}
        <span className="wiki-item-reads" title="Nombre de mentions relevées dans les articles de la veille">
          cité {e.read_count} fois
        </span>
        <div className="wiki-item-tags">
          {e.tags.slice(0, 3).map(t => <span key={t} className="wiki-item-tag">#{t}</span>)}
        </div>
      </footer>
    </article>
  );
}

// ─────────────────────────────────────────────────────────
// Detail view — contenu + sidebar
// ─────────────────────────────────────────────────────────
function wikiPinKey(){ return "wiki-pinned-ids"; }
function getPinnedIds(){
  try { return new Set(JSON.parse(localStorage.getItem(wikiPinKey()) || "[]")); }
  catch { return new Set(); }
}
function togglePinnedId(id){
  const s = getPinnedIds();
  if (s.has(id)) s.delete(id); else s.add(id);
  try { localStorage.setItem(wikiPinKey(), JSON.stringify([...s])); } catch {}
  return s.has(id);
}

function WikiDetail({ entry: e, allEntries, onBack, onOpen }) {
  const related = e.related.map(id => allEntries.find(x => x.id === id)).filter(Boolean);
  const backlinks = e.backlinks.map(id => allEntries.find(x => x.id === id)).filter(Boolean);
  const [pinned, setPinned] = useStateWiki(() => getPinnedIds().has(e.id));
  const [shareState, setShareState] = useStateWiki(""); // "" | "copied"

  const handlePin = () => {
    const nowPinned = togglePinnedId(e.id);
    setPinned(nowPinned);
    try { window.track && window.track("wiki_pin_toggled", { id: e.id, pinned: nowPinned }); } catch {}
  };
  const handleShare = async () => {
    const url = `${location.origin}${location.pathname}#wiki/${encodeURIComponent(e.id)}`;
    try {
      if (navigator.share) {
        await navigator.share({ title: e.title, url });
      } else if (navigator.clipboard) {
        await navigator.clipboard.writeText(url);
        setShareState("copied");
        setTimeout(() => setShareState(""), 2000);
      }
      try { window.track && window.track("wiki_shared", { id: e.id }); } catch {}
    } catch {}
  };

  // Markdown rendering via marked + DOMPurify (both loaded via CDN).
  // Strategy: lex the source to pull heading metadata for the TOC, then
  // feed the same token list to the default parser. After rendering,
  // regex-inject stable ids into the top-level heading tags so the TOC
  // scroll-to works. Avoids overriding the renderer (API quirks in
  // marked v11).
  const { contentHtml, tocItems } = useMemoWiki(() => {
    const src = e.content || "";
    if (typeof window.marked === "undefined") {
      const escaped = src.replace(/[&<>]/g, (c) => ({"&":"&amp;","<":"&lt;",">":"&gt;"}[c]));
      return { contentHtml: `<pre>${escaped}</pre>`, tocItems: [] };
    }
    const slug = (s) => String(s || "").toLowerCase()
      .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-z0-9\s-]/g, "").trim().replace(/\s+/g, "-").slice(0, 80);
    const tokens = window.marked.lexer(src);
    const toc = [];
    const ids = [];  // parallel list of ids for every heading, depth ≤ 3 OR higher
    const seen = new Set();
    tokens.forEach(t => {
      if (t.type === "heading") {
        let id = slug(t.text || t.raw) || `h-${ids.length}`;
        let i = 1;
        while (seen.has(id)) { id = slug(t.text || t.raw) + "-" + i++; }
        seen.add(id);
        ids.push(id);
        if (t.depth <= 3) toc.push({ id, depth: t.depth, text: t.text });
      }
    });
    let html = window.marked.parser(tokens);
    let headingIdx = 0;
    html = html.replace(/<h([1-6])>/g, (_, d) => {
      const id = ids[headingIdx++];
      return id ? `<h${d} id="${id}">` : `<h${d}>`;
    });
    const safeHtml = window.DOMPurify ? window.DOMPurify.sanitize(html, { USE_PROFILES: { html: true } }) : html;
    return { contentHtml: safeHtml, tocItems: toc };
  }, [e.content]);

  return (
    <div className="panel-page panel-page--wiki-detail" data-screen-label="Wiki — détail">
      {/* Top bar */}
      <div className="wiki-topbar wiki-detail-topbar">
        <button className="wiki-topbar-back" onClick={onBack}>
          <Icon name="arrow_left" size={14} stroke={2} /> Retour au Wiki
        </button>
        <div className="wiki-topbar-title">
          <span className={`wiki-kind-badge wiki-kind-badge--${e.kind}`}>
            {e.kind === "auto" ? "Synthèse" : "Note perso"}
          </span>
          <span className="wiki-topbar-sep">·</span>
          <span className="wiki-topbar-cat">{e.category_label}</span>
        </div>
        <div className="wiki-detail-actions">
          <button className={`btn btn--sm ${pinned ? "btn--primary" : "btn--ghost"}`} onClick={handlePin}>
            <Icon name="bookmark" size={12} stroke={1.75} /> {pinned ? "Épinglée" : "Épingler"}
          </button>
          <button className="btn btn--ghost btn--sm" onClick={handleShare}>
            <Icon name="share" size={12} stroke={1.75} /> {shareState === "copied" ? "Lien copié" : "Partager"}
          </button>
        </div>
      </div>

      <div className="wiki-detail-wrap">
        {/* Contenu principal */}
        <article className="wiki-detail-article">
          <header className="wiki-detail-header">
            <div className="section-kicker">{e.category_label} · {e.kind === "auto" ? "Généré automatiquement" : "Tes notes perso"}</div>
            <h1 className="wiki-detail-title">{e.title}</h1>
            <div className="wiki-detail-meta">
              <span>Créé {formatDate(e.created)}</span>
              <span className="wiki-item-sep">·</span>
              <span>Màj {e.updated}</span>
              <span className="wiki-item-sep">·</span>
              <span>{e.read_time} min de lecture</span>
              <span className="wiki-item-sep">·</span>
              <span>{e.word_count.toLocaleString("fr")} mots</span>
            </div>
            <div className="wiki-detail-tags">
              {e.tags.map(t => <span key={t} className="wiki-detail-tag">#{t}</span>)}
            </div>
          </header>

          <div
            className="wiki-detail-content wiki-markdown"
            dangerouslySetInnerHTML={{ __html: contentHtml }}
          />
        </article>

        {/* Sidebar */}
        <aside className="wiki-detail-aside">
          <section className="wiki-aside-section">
            <div className="section-kicker">Dans cette entrée</div>
            <ul className="wiki-toc">
              {tocItems.map((it) => (
                <li key={it.id} className={`wiki-toc-depth-${it.depth}`}>
                  <a
                    href={`#${it.id}`}
                    onClick={ev => {
                      ev.preventDefault();
                      const el = document.getElementById(it.id);
                      if (el) el.scrollIntoView({ behavior: "smooth", block: "start" });
                    }}
                  >
                    {it.text}
                  </a>
                </li>
              ))}
              {tocItems.length === 0 && (
                <li className="wiki-toc-empty">Pas de sous-titres</li>
              )}
            </ul>
          </section>

          {related.length > 0 && (
            <section className="wiki-aside-section">
              <div className="section-kicker">Articles liés</div>
              <ul className="wiki-linked">
                {related.map(r => (
                  <li key={r.id}>
                    <button className="wiki-linked-item" onClick={() => onOpen(r)}>
                      <span className={`wiki-kind-dot wiki-kind-dot--${r.kind}`} />
                      <span className="wiki-linked-title">{r.title}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {backlinks.length > 0 && (
            <section className="wiki-aside-section">
              <div className="section-kicker">Cité par</div>
              <ul className="wiki-linked">
                {backlinks.map(r => (
                  <li key={r.id}>
                    <button className="wiki-linked-item" onClick={() => onOpen(r)}>
                      <span className={`wiki-kind-dot wiki-kind-dot--${r.kind}`} />
                      <span className="wiki-linked-title">{r.title}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </aside>
      </div>
    </div>
  );
}

function formatDate(s) {
  if (!s) return "";
  if (s.match(/^\d{4}-\d{2}-\d{2}$/)) {
    const d = new Date(s);
    return d.toLocaleDateString("fr", { day: "numeric", month: "short", year: "numeric" });
  }
  return s;
}

window.PanelWiki = PanelWiki;
