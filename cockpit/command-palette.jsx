// Command Palette (Ctrl+K) : onglets, articles, wiki, création d'idée.
//
// La seule palette du cockpit : l'onglet Recherche n'a plus son propre
// Ctrl+K. La logique pure (recherche d'onglets sans accents, onglets les plus
// ouverts sur cet appareil, idée tapée avec ses #libellés) vit dans
// cockpit/nav.js (window.cockpitNav) ; l'échappement des filtres PostgREST
// dans lib/supabase.js (sb.ilikeOr). Les deux sont testés sous node.
//
// Accessibilité : motif « combobox + listbox ». Le focus reste dans le champ,
// aria-activedescendant désigne l'option choisie aux flèches ; Entrée
// l'exécute, Échap ferme et rend le focus à l'élément d'origine.

const CP_SEARCH_DELAY_MS = 250;
const CP_MIN_CHARS = 2;

function cpLabelsHint(labels) {
  return labels && labels.length ? labels.map((l) => "#" + l).join(" ") : "";
}

function CommandPalette({ open, mode = "search", onClose, data, activePanel, onNavigate, onIdeaCreated }) {
  const [query, setQuery] = React.useState("");
  const [sel, setSel] = React.useState(0);
  const [remote, setRemote] = React.useState({ status: "idle", term: "", articles: [], wiki: [] });
  const [creating, setCreating] = React.useState(false);
  const inputRef = React.useRef(null);
  const bodyRef = React.useRef(null);
  const returnFocusRef = React.useRef(null);
  const ideaMode = mode === "idea";
  const cn = window.cockpitNav || null;
  const term = query.trim();

  // Ouverture : on retient l'élément qui avait le focus et on repart d'une
  // saisie vide. Fermeture : le focus revient d'où il venait.
  React.useEffect(() => {
    if (open) {
      returnFocusRef.current = document.activeElement;
      setQuery("");
      setSel(0);
      setRemote({ status: "idle", term: "", articles: [], wiki: [] });
      const t = setTimeout(() => { if (inputRef.current) inputRef.current.focus(); }, 20);
      return () => clearTimeout(t);
    }
    const el = returnFocusRef.current;
    returnFocusRef.current = null;
    if (el && typeof el.focus === "function" && document.contains(el)) {
      try { el.focus({ preventScroll: true }); } catch {}
    }
  }, [open]);

  // Compteur d'ouvertures lu à l'ouverture (onglets fréquents, et départage
  // des onglets à score égal).
  const counts = React.useMemo(() => (open && cn ? cn.openCounts() : {}), [open]);

  // Recherche live dans les articles et le wiki : à partir de 2 caractères,
  // 250 ms après la dernière frappe, en-tête rafraîchi par sb.fetchJSON.
  // Une réponse arrivée après une nouvelle frappe est ignorée.
  React.useEffect(() => {
    if (!open || ideaMode) return;
    const sb = window.sb;
    if (!sb || !sb.fetchJSON || !sb.ilikeOr || !window.SUPABASE_URL) {
      setRemote({ status: term.length >= CP_MIN_CHARS ? "offline" : "idle", term, articles: [], wiki: [] });
      return;
    }
    const artOr = sb.ilikeOr(["title", "source", "summary"], term, CP_MIN_CHARS);
    const wikiOr = sb.ilikeOr(["name", "slug", "summary_beginner"], term, CP_MIN_CHARS);
    if (!artOr || !wikiOr) { setRemote({ status: "idle", term, articles: [], wiki: [] }); return; }
    let cancelled = false;
    setRemote((r) => ({ ...r, status: "loading", term }));
    const timer = setTimeout(async () => {
      const base = window.SUPABASE_URL + "/rest/v1/";
      const [arts, wikis] = await Promise.all([
        sb.fetchJSON(base + "articles?select=id,title,url,source,section,date_fetched&" + artOr + "&order=date_fetched.desc&limit=6").catch(() => null),
        sb.fetchJSON(base + "wiki_concepts?select=slug,name,category&" + wikiOr + "&order=mention_count.desc&limit=4").catch(() => null),
      ]);
      if (cancelled) return;
      setRemote({
        status: arts === null && wikis === null ? "error" : "done",
        term,
        articles: Array.isArray(arts) ? arts : [],
        wiki: Array.isArray(wikis) ? wikis : [],
      });
    }, CP_SEARCH_DELAY_MS);
    return () => { cancelled = true; clearTimeout(timer); };
  }, [open, ideaMode, term]);

  // ── Sections affichées ──
  const relTime = (window.cockpitDataLoader && window.cockpitDataLoader.relTime) || (() => "");
  const navToItem = (it) => ({ kind: "nav", id: it.id, label: it.label, hint: it.group, icon: it.icon });
  const idea = cn ? cn.ideaFromText(query) : { title: term, labels: [] };
  let sections = [];
  if (ideaMode) {
    sections.push({ key: "idea", title: "Nouvelle idée", items: idea.title
      ? [{ kind: "idea", label: `Créer l'idée « ${idea.title} »`, hint: cpLabelsHint(idea.labels), icon: "lightbulb", idea }]
      : [] });
  } else if (!term) {
    const ids = cn ? cn.topPanels(counts, { n: 6, exclude: [activePanel], fill: true }) : [];
    sections.push({ key: "frequent", title: "Onglets fréquents sur cet appareil",
      items: ids.map((id) => (cn ? cn.findNavItem(id) : null)).filter(Boolean).map(navToItem) });
  } else {
    const hits = cn
      ? cn.searchNav(query, { counts, limit: 6 })
      : (data.nav || []).flatMap((g) => g.items.map((it) => ({ ...it, group: g.group })))
          .filter((it) => it.label.toLowerCase().includes(term.toLowerCase())).slice(0, 6);
    sections.push({ key: "nav", title: "Onglets", items: hits.map(navToItem) });
    if (remote.term && term.length >= CP_MIN_CHARS) {
      sections.push({ key: "articles", title: "Articles", items: remote.articles.map((a) => ({
        kind: "article",
        label: a.title || "(sans titre)",
        hint: [a.source, relTime(a.date_fetched)].filter(Boolean).join(" · "),
        icon: "paper",
        url: cn ? cn.safeExternalUrl(a.url) : null,
      })).filter((it) => it.url) });
      sections.push({ key: "wiki", title: "Wiki", items: remote.wiki.filter((w) => w.slug).map((w) => ({
        kind: "wiki", label: w.name || w.slug, hint: w.category || "", icon: "book", slug: w.slug,
      })) });
    }
    if (idea.title) {
      sections.push({ key: "idea", title: "Carnet", items: [{
        kind: "idea", label: `Créer une idée : « ${idea.title} »`, hint: cpLabelsHint(idea.labels), icon: "lightbulb", idea,
      }] });
    }
  }
  sections = sections.filter((s) => s.items.length);
  const flat = [];
  sections.forEach((s) => s.items.forEach((it) => { it.idx = flat.length; flat.push(it); }));
  const selIdx = flat.length ? Math.min(sel, flat.length - 1) : -1;

  // L'option choisie reste visible quand on la déplace aux flèches.
  React.useEffect(() => {
    if (!open || !bodyRef.current) return;
    const el = bodyRef.current.querySelector('[aria-selected="true"]');
    if (el && el.scrollIntoView) el.scrollIntoView({ block: "nearest" });
  }, [open, selIdx]);

  if (!open) return null;

  const toast = (msg, opts) => { try { window.cockpitToast && window.cockpitToast(msg, opts); } catch {} };
  const trackAction = (kind) => { try { window.track && window.track("palette_action", { kind, query_length: term.length }); } catch {} };

  const createIdea = async (it) => {
    if (creating) return;
    const sb = window.sb;
    if (!sb || !sb.postJSON || !window.SUPABASE_URL || !cn) {
      toast("Base indisponible : l'idée n'a pas été enregistrée.", { kind: "error" });
      return;
    }
    setCreating(true);
    try {
      const rows = await sb.postJSON(window.SUPABASE_URL + "/rest/v1/business_ideas", cn.ideaRow(it, new Date().toISOString()));
      const row = Array.isArray(rows) ? rows[0] : rows;
      if (!row || !row.id) throw new Error("aucune ligne renvoyée");
      try { window.track && window.track("idea_captured", { id: row.id, labels: (it.labels || []).length, source: "palette" }); } catch {}
      trackAction("idea");
      toast(`Idée ajoutée au Carnet : « ${it.title} »`);
      if (onIdeaCreated) onIdeaCreated(row);
      onClose();
    } catch (e) {
      console.error("[palette] création d'idée", e);
      // La palette reste ouverte avec le texte : un nouvel Entrée réessaie.
      toast("L'idée n'a pas pu être enregistrée. Réessaie.", { kind: "error" });
    } finally {
      setCreating(false);
    }
  };

  const run = (it) => {
    if (!it) return;
    if (it.kind === "nav") { trackAction("nav"); onNavigate(it.id); return; }
    if (it.kind === "wiki") { trackAction("wiki"); onNavigate("wiki", { wikiSlug: it.slug }); return; }
    if (it.kind === "article") {
      trackAction("article");
      try { window.track && window.track("link_clicked", { url: String(it.url).substring(0, 200), section: "palette" }); } catch {}
      window.open(it.url, "_blank", "noopener,noreferrer");
      onClose();
      return;
    }
    if (it.kind === "idea") createIdea(it.idea);
  };

  const onKeyDown = (e) => {
    if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); onClose(); return; }
    // Saisie en cours dans un éditeur de méthode (kana, kanji) : Entrée et
    // flèches appartiennent à la composition.
    if (e.nativeEvent && e.nativeEvent.isComposing) return;
    const n = flat.length;
    // Mise à jour à partir de la valeur courante, pas de celle du dernier
    // rendu : deux flèches rapprochées (touche maintenue) avancent bien de
    // deux options. Le tour du dernier au premier boucle.
    const move = (delta) => setSel((prev) => {
      const cur = Math.min(Math.max(prev, 0), n - 1);
      return (cur + delta + n) % n;
    });
    if (e.key === "ArrowDown" || (e.key === "Tab" && !e.shiftKey)) {
      e.preventDefault();
      if (n) move(1);
      return;
    }
    if (e.key === "ArrowUp" || (e.key === "Tab" && e.shiftKey)) {
      e.preventDefault();
      if (n) move(-1);
      return;
    }
    if (e.key === "Enter") {
      e.preventDefault();
      if (selIdx >= 0) run(flat[selIdx]);
    }
  };

  let status = "";
  if (ideaMode) status = "Un titre, puis des #libellés si besoin. Entrée l'ajoute au Carnet.";
  else if (term.length === 1) status = "Encore un caractère pour chercher aussi dans les articles et le wiki.";
  else if (term && remote.status === "loading") status = "Recherche dans les articles et le wiki…";
  else if (term && remote.status === "error") status = "La recherche d'articles n'a pas répondu. Les onglets restent cherchables.";
  else if (term && remote.status === "offline") status = "Recherche d'articles indisponible sans connexion à la base.";
  else if (term && remote.status === "done" && !remote.articles.length && !remote.wiki.length) status = `Aucun article ni concept pour « ${term} ».`;
  if (creating) status = "Enregistrement de l'idée…";

  const activeDesc = selIdx >= 0 ? `cp-opt-${selIdx}` : undefined;

  return (
    <div className="cp-overlay" onClick={onClose}>
      <div
        className="cp-panel"
        onClick={(e) => e.stopPropagation()}
        onKeyDown={onKeyDown}
        role="dialog"
        aria-modal="true"
        aria-label={ideaMode ? "Nouvelle idée" : "Palette de commandes"}
      >
        <div className="cp-input-row">
          <Icon name={ideaMode ? "lightbulb" : "search"} size={16} stroke={1.75} />
          <input
            ref={inputRef}
            className="cp-input"
            type="text"
            role="combobox"
            aria-label={ideaMode ? "Titre de la nouvelle idée" : "Chercher un onglet, un article, un concept, ou noter une idée"}
            aria-expanded={flat.length > 0}
            aria-controls="cp-listbox"
            aria-activedescendant={activeDesc}
            aria-autocomplete="list"
            autoComplete="off"
            spellCheck={false}
            placeholder={ideaMode ? "Nouvelle idée : titre #libellé" : "Onglet, article, concept, ou une idée à noter…"}
            value={query}
            onChange={(e) => { setQuery(e.target.value); setSel(0); }}
          />
          <button type="button" className="cp-close" onClick={onClose} aria-label="Fermer la palette">
            <Icon name="x" size={14} stroke={2} />
          </button>
        </div>
        <div className="cp-body" ref={bodyRef}>
          <div role="listbox" id="cp-listbox" aria-label="Résultats">
            {sections.map((s) => (
              <div key={s.key} className="cp-section" role="group" aria-labelledby={`cp-g-${s.key}`}>
                <div className="cp-section-title" id={`cp-g-${s.key}`}>{s.title}</div>
                {s.items.map((it) => (
                  <div
                    key={it.idx}
                    id={`cp-opt-${it.idx}`}
                    role="option"
                    aria-selected={it.idx === selIdx}
                    className={`cp-item${it.idx === selIdx ? " is-selected" : ""}`}
                    onMouseMove={() => { if (it.idx !== selIdx) setSel(it.idx); }}
                    onClick={() => run(it)}
                  >
                    <Icon name={it.icon || "dot"} size={14} stroke={1.75} />
                    <span className="cp-item-label">{it.label}</span>
                    {it.hint ? <span className="cp-item-hint">{it.hint}</span> : null}
                    {it.kind === "article" ? <Icon name="external" size={12} stroke={1.75} className="cp-item-ext" /> : null}
                  </div>
                ))}
              </div>
            ))}
          </div>
          {status ? <p className="cp-status" role="status" aria-live="polite">{status}</p> : null}
        </div>
        <div className="cp-foot">
          <kbd>↑</kbd><kbd>↓</kbd> choisir <span className="cp-foot-sep">·</span> <kbd>Entrée</kbd> ouvrir <span className="cp-foot-sep">·</span> <kbd>Échap</kbd> fermer
        </div>
      </div>
    </div>
  );
}
window.CommandPalette = CommandPalette;
