// Panel : Recherche, la recherche complète (articles, wiki, idées) avec
// historique local. Ctrl+K appartient à la palette d'app.jsx, sur tous les
// onglets y compris celui-ci : ce panel ouvre son modal par son bouton (ou
// depuis un signal faible), jamais par raccourci, pour qu'une seule modale
// réponde à Ctrl+K.
const { useState: useStateSearch, useEffect: useEffectSearch, useRef: useRefSearch, useMemo: useMemoSearch } = React;

// ── OS detection ──────────────────────────────────────────────
const OS_INFO = (() => {
  if (typeof navigator === "undefined") return { os: "other", modKey: "Ctrl", modSymbol: "Ctrl", isTouch: false };
  const ua = navigator.userAgent || "";
  const platform = navigator.platform || "";
  const isIOS = /iPad|iPhone|iPod/.test(ua) || (platform === "MacIntel" && navigator.maxTouchPoints > 1);
  const isMac = /Mac/.test(platform) && !isIOS;
  const isAndroid = /Android/.test(ua);
  const isWin = /Win/.test(platform);
  const isTouch = isIOS || isAndroid || (typeof window !== "undefined" && window.matchMedia && window.matchMedia("(hover: none)").matches);
  let os = "other", modKey = "Ctrl", modSymbol = "Ctrl";
  if (isIOS) { os = "ios"; modKey = "Cmd"; modSymbol = "⌘"; }
  else if (isMac) { os = "mac"; modKey = "Cmd"; modSymbol = "⌘"; }
  else if (isAndroid) { os = "android"; modKey = "Ctrl"; modSymbol = "Ctrl"; }
  else if (isWin) { os = "win"; modKey = "Ctrl"; modSymbol = "Ctrl"; }
  return { os, modKey, modSymbol, isTouch, isIOS, isMac, isAndroid, isWin };
})();

// ── Recent queries (localStorage) + saved searches (localStorage) ──
// Live Supabase search runs as soon as you type 2 chars. Short-query
// suggestions use your actual recent searches.
function readRecentQueries(){
  try {
    const raw = localStorage.getItem("search.recent");
    if (!raw) return [];
    const list = JSON.parse(raw);
    return Array.isArray(list) ? list.slice(0, 5) : [];
  } catch { return []; }
}
function pushRecentQuery(q, resultsCount){
  try {
    const prev = readRecentQueries().filter(r => r.q !== q);
    const next = [{ q, ts: new Date().toISOString(), results: resultsCount }, ...prev].slice(0, 10);
    localStorage.setItem("search.recent", JSON.stringify(next));
  } catch {}
}
function relTimeSearch(iso){
  if (!iso) return "";
  const diffMs = Date.now() - new Date(iso).getTime();
  const h = Math.round(diffMs / 3600000);
  if (h < 1) return "à l'instant";
  if (h < 24) return `il y a ${h}h`;
  const d = Math.round(h / 24);
  return d === 1 ? "hier" : `il y a ${d} jours`;
}

function readSavedSearches(){
  try {
    const raw = localStorage.getItem("search.saved");
    if (!raw) return [];
    const list = JSON.parse(raw);
    return Array.isArray(list) ? list : [];
  } catch { return []; }
}

async function saveCurrentSearch(q){
  try {
    const name = ((await cockpitPrompt("Nom de cette recherche :", q)) || "").trim();
    if (!name) return false;
    const prev = readSavedSearches().filter(s => s.name !== name);
    const next = [{ name, query: q, ts: new Date().toISOString() }, ...prev].slice(0, 20);
    localStorage.setItem("search.saved", JSON.stringify(next));
    return true;
  } catch { return false; }
}

function stripSnippet(html){
  // Document inerte : un <div> détaché exécuterait les <img onerror> du HTML RSS.
  const d = new DOMParser().parseFromString(String(html || ""), "text/html");
  return (d.body.textContent || "");
}

// ── Shortcut display helper ─────────────────────────────────
function Kbd({ children }) {
  return <span className="cmdk-kbd">{children}</span>;
}

// ── The search modal content ─────────────────────────────
// Lien d'article : http ou https seulement, sans accès à cet onglet depuis la
// page ouverte. Fiche wiki : ouverte directement (même relais que le lien
// profond #wiki/slug d'app.jsx).
function openResult(r, onClose){
  if (!r) return;
  if (r.url) {
    const safe = window.cockpitNav ? window.cockpitNav.safeExternalUrl(r.url) : null;
    if (safe) window.open(safe, "_blank", "noopener,noreferrer");
    return;
  }
  if (r.navTo) {
    if (r.navTo === "wiki" && r.slug) {
      try { localStorage.setItem("wiki-open-entry", r.slug); } catch {}
    }
    onClose();
    if (window.__cockpitNavigate) window.__cockpitNavigate(r.navTo);
  }
}

function CmdKModal({ query, setQuery, filtered, searching, selectedIdx, setSelectedIdx, onClose, onSaveSearch }) {
  const inputRef = useRefSearch(null);

  useEffectSearch(() => {
    if (inputRef.current) inputRef.current.focus();
  }, []);

  // Keyboard navigation inside modal
  useEffectSearch(() => {
    const handler = (e) => {
      if (e.key === "Escape") { onClose(); return; }
      if (!query) return;
      const items = filtered;
      if (items.length === 0) return;
      if (e.key === "ArrowDown") { e.preventDefault(); setSelectedIdx((i) => Math.min(i + 1, items.length - 1)); }
      if (e.key === "ArrowUp") { e.preventDefault(); setSelectedIdx((i) => Math.max(i - 1, 0)); }
      if (e.key === "Enter") {
        e.preventDefault();
        openResult(items[selectedIdx], onClose);
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [query, filtered, selectedIdx, onClose, setSelectedIdx]);

  const hasQuery = !!query;
  const resultCount = filtered.length;

  return (
    <div className="cmdk-modal" onClick={(e) => e.stopPropagation()}>
      <div className="cmdk-input-row">
        <Icon name="search" size={18} stroke={1.75} />
        <input
          ref={inputRef}
          className="cmdk-input"
          placeholder="Cherche dans articles, wiki, idées…"
          value={query}
          onChange={(e) => { setQuery(e.target.value); setSelectedIdx(0); }}
        />
        {!OS_INFO.isTouch && <span className="cmdk-esc">esc</span>}
        {OS_INFO.isTouch && (
          <button className="cmdk-close-touch" onClick={onClose} aria-label="Fermer">×</button>
        )}
      </div>

      <div className="cmdk-body">
        {!hasQuery && (
          <>
            {(() => {
              const recents = readRecentQueries();
              const saved = readSavedSearches();
              if (recents.length === 0 && saved.length === 0) {
                return (
                  <div className="cmdk-group">
                    <div className="cmdk-group-label">Astuce</div>
                    <div className="cmdk-item" style={{ color: "var(--tx3)", cursor: "default" }}>
                      <Icon name="search" size={14} stroke={1.75} />
                      <span className="cmdk-item-title">Tape 2 caractères ou plus pour chercher dans articles, wiki et idées.</span>
                    </div>
                  </div>
                );
              }
              return <>
                {recents.length > 0 && (
                  <div className="cmdk-group">
                    <div className="cmdk-group-label">Recherches récentes</div>
                    {recents.slice(0, 5).map((r, i) => (
                      <button key={i} className="cmdk-item" onClick={() => setQuery(r.q)}>
                        <Icon name="clock" size={14} stroke={1.75} />
                        <span className="cmdk-item-title">{r.q}</span>
                        <span className="cmdk-item-meta">{r.results} résultats · {relTimeSearch(r.ts)}</span>
                      </button>
                    ))}
                  </div>
                )}
                {saved.length > 0 && (
                  <div className="cmdk-group">
                    <div className="cmdk-group-label">Recherches sauvegardées</div>
                    {saved.slice(0, 5).map((s, i) => (
                      <button key={i} className="cmdk-item" onClick={() => setQuery(s.query || s.q)}>
                        <Icon name="bookmark" size={14} stroke={1.75} />
                        <span className="cmdk-item-title">{s.name}</span>
                        <span className="cmdk-item-meta">{s.query || s.q}</span>
                      </button>
                    ))}
                  </div>
                )}
              </>;
            })()}
            {!OS_INFO.isTouch && (
              <div className="cmdk-group">
                <div className="cmdk-group-label">Raccourcis</div>
                <div className="cmdk-item cmdk-item--shortcut">
                  <Kbd>↑</Kbd><Kbd>↓</Kbd>
                  <span className="cmdk-item-title">Naviguer dans les résultats</span>
                </div>
                <div className="cmdk-item cmdk-item--shortcut">
                  <Kbd>↵</Kbd>
                  <span className="cmdk-item-title">Ouvrir le résultat sélectionné</span>
                </div>
              </div>
            )}
          </>
        )}

        {hasQuery && (
          <div className="cmdk-group">
            <div className="cmdk-group-label" style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
              <span role="status" aria-live="polite">
                {searching ? "Recherche…" : `${resultCount} résultat${resultCount > 1 ? "s" : ""}`}
              </span>
              {resultCount > 0 && (
                <button
                  onClick={() => onSaveSearch(query)}
                  title="Sauvegarder cette recherche"
                  style={{
                    background: "transparent",
                    border: "1px solid var(--bd)",
                    borderRadius: 4,
                    padding: "3px 8px",
                    fontSize: 11,
                    color: "var(--tx2)",
                    cursor: "pointer",
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 4,
                  }}
                >
                  <Icon name="bookmark" size={11} stroke={1.75} /> Sauvegarder
                </button>
              )}
            </div>
            {resultCount === 0 && !searching && (
              <div className="cmdk-noresult">
                Aucun résultat dans ton corpus.
              </div>
            )}
            {filtered.slice(0, 10).map((r, i) => (
              <button
                key={r.id}
                className={`cmdk-item cmdk-item--result ${i === selectedIdx ? "is-selected" : ""}`}
                onClick={() => openResult(r, onClose)}
                onMouseEnter={() => setSelectedIdx(i)}
              >
                <Icon name={r.icon} size={14} stroke={1.75} />
                <div className="cmdk-item-body">
                  <div className="cmdk-item-title-row">
                    <span className="cmdk-item-title">{r.title}</span>
                    <span className="cmdk-item-scope">{r.scope}</span>
                  </div>
                  <div className="cmdk-item-snippet">{r.snippet}</div>
                </div>
                {i === selectedIdx && !OS_INFO.isTouch && <span className="cmdk-item-enter">↵</span>}
              </button>
            ))}
          </div>
        )}
      </div>

      {!OS_INFO.isTouch && (
        <div className="cmdk-footer">
          <div className="cmdk-footer-item"><Kbd>↑</Kbd><Kbd>↓</Kbd><span>naviguer</span></div>
          <div className="cmdk-footer-item"><Kbd>↵</Kbd><span>ouvrir</span></div>
          <div className="cmdk-footer-item" style={{ marginLeft: "auto" }}>
            <span className="cmdk-footer-brand">Cockpit</span>
          </div>
        </div>
      )}
    </div>
  );
}

// ═══════════════════════════════════════════════════════════════
// Main Panel
// ═══════════════════════════════════════════════════════════════
function PanelSearch({ data, onNavigate }) {
  const [open, setOpen] = useStateSearch(false);
  const [query, setQuery] = useStateSearch("");
  const [selectedIdx, setSelectedIdx] = useStateSearch(0);

  // Expose the router so CmdKModal's openResult helper can navigate
  // internally without prop-drilling through every call site.
  useEffectSearch(() => {
    window.__cockpitNavigate = onNavigate;
    return () => { if (window.__cockpitNavigate === onNavigate) delete window.__cockpitNavigate; };
  }, [onNavigate]);

  // Pas de Ctrl+K local : il ouvrait ce modal ET la palette d'app.jsx en même
  // temps. Ctrl+K ouvre la palette partout ; ce modal s'ouvre par son bouton.

  // Prefill depuis d'autres panels (ex: clic sur un signal → recherche)
  useEffectSearch(() => {
    try {
      const stash = localStorage.getItem("veille-prefill-query");
      if (stash) {
        localStorage.removeItem("veille-prefill-query");
        setQuery(stash);
        setOpen(true);
      }
    } catch {}
  }, []);

  // ── Live Supabase search on 3 tables in parallel ──────────
  // Filtres construits par sb.ilikeOr : texte entre guillemets et échappé,
  // donc une virgule ou une parenthèse saisie ne casse plus la requête.
  // business_ideas n'a pas de colonne teaser (la requête échouait et les
  // idées ne remontaient jamais) : on cherche dans notes.
  const [liveResults, setLiveResults] = useStateSearch([]);
  const [searching, setSearching] = useStateSearch(false);
  const searchAbortRef = useRefSearch({ last: null, timer: null });
  useEffectSearch(() => {
    if (!query || query.trim().length < 2) { setLiveResults([]); setSearching(false); return; }
    const q = query.trim();
    const sb = window.sb;
    const orFor = (cols) => (sb && sb.ilikeOr ? sb.ilikeOr(cols, q, 2) : null);
    const artOr = orFor(["title", "summary", "source"]);
    const wikiOr = orFor(["name", "slug", "summary_beginner", "summary_intermediate"]);
    const ideaOr = orFor(["title", "description", "notes"]);
    if (!artOr || !wikiOr || !ideaOr || !window.SUPABASE_URL) { setLiveResults([]); setSearching(false); return; }
    setSearching(true);
    clearTimeout(searchAbortRef.current.timer);
    searchAbortRef.current.timer = setTimeout(async () => {
      const token = Math.random();
      searchAbortRef.current.last = token;
      const base = window.SUPABASE_URL + "/rest/v1/";
      const urls = [
        base + "articles?select=id,title,url,summary,source,section&" + artOr + "&order=date_fetched.desc&limit=10",
        base + "wiki_concepts?select=id,slug,name,category,summary_beginner,summary_intermediate&" + wikiOr + "&order=mention_count.desc&limit=5",
        base + "business_ideas?select=id,title,description,notes&" + ideaOr + "&order=created_at.desc&limit=5",
      ];
      try {
        const [arts, wikis, ideas] = await Promise.all(
          urls.map(u => window.sb.fetchJSON(u).catch(() => []))
        );
        if (searchAbortRef.current.last !== token) return;
        const mapped = [
          ...(arts || []).map((a, i) => ({
            id: "a_" + (a.id || i),
            type: "article",
            scope: (a.section || "Veille IA").toUpperCase(),
            title: a.title || "—",
            snippet: stripSnippet(a.summary).slice(0, 180),
            icon: "sparkles",
            url: a.url,
          })),
          ...(wikis || []).map((w, i) => ({
            id: "w_" + (w.id || w.slug || i),
            type: "wiki",
            scope: "WIKI",
            title: w.name || w.slug || "—",
            snippet: stripSnippet(w.summary_beginner || w.summary_intermediate || "").slice(0, 180) || (w.category || ""),
            icon: "book",
            navTo: "wiki",
            slug: w.slug,
          })),
          ...(ideas || []).map((it, i) => ({
            id: "i_" + (it.id || i),
            type: "idea",
            scope: "IDÉE",
            title: it.title || "(sans titre)",
            snippet: stripSnippet(it.description || it.notes || "").slice(0, 180),
            icon: "lightbulb",
            navTo: "ideas",
          })),
        ];
        setLiveResults(mapped);
        setSearching(false);
        try { window.track && window.track("search_performed", { query_length: q.length, results_count: mapped.length }); } catch {}
        try { pushRecentQuery(q, mapped.length); } catch {}
      } catch (e) {
        if (searchAbortRef.current.last !== token) return;
        console.error("[search]", e);
        setLiveResults([]);
        setSearching(false);
      }
    }, 220);
    return () => clearTimeout(searchAbortRef.current.timer);
  }, [query]);

  const filtered = useMemoSearch(() => {
    if (!query || query.trim().length < 2) return [];
    return liveResults;
  }, [query, liveResults]);

  const close = () => { setOpen(false); setQuery(""); setSelectedIdx(0); setLiveResults([]); setSearching(false); };

  const handleSaveSearch = async (q) => {
    const ok = await saveCurrentSearch(q);
    if (ok) {
      try { window.track && window.track("search_saved", { query_length: q.length }); } catch {}
    }
  };

  return (
    <div className="panel-page">
      <div className="panel-hero">
        <div className="panel-hero-eyebrow">Recherche unifiée · articles + wiki + idées</div>
        <h1 className="panel-hero-title">Retrouve tout ce que tu as lu ou écrit</h1>
        <p className="panel-hero-sub">
          Cherche à la fois dans les articles, les fiches du wiki et les idées du Carnet, avec tes recherches récentes et sauvegardées.
          {OS_INFO.isTouch ? "" : <> Depuis n'importe quel onglet, <strong>{OS_INFO.modKey}+K</strong> ouvre la palette : onglets, articles et wiki.</>}
        </p>
        <button className="cmdk-trigger" onClick={() => setOpen(true)}>
          <Icon name="search" size={16} stroke={1.75} />
          <span className="cmdk-trigger-text">Chercher dans tout ton cockpit…</span>
        </button>
      </div>

      {open && (
        <div className="cmdk-overlay" onClick={close}>
          <CmdKModal
            query={query}
            setQuery={setQuery}
            filtered={filtered}
            searching={searching}
            selectedIdx={selectedIdx}
            setSelectedIdx={setSelectedIdx}
            onClose={close}
            onSaveSearch={handleSaveSearch}
          />
        </div>
      )}
    </div>
  );
}

window.PanelSearch = PanelSearch;
