// App root — theme switcher + router
const { useState, useEffect, useRef } = React;

// Ctrl/Cmd+1..8 → saut direct vers ces 8 onglets, dans cet ordre. Le
// libellé « Ctrl 1-8 » de KEYBOARD_SHORTCUTS (juste en dessous) suit cette
// liste.
const QUICK_PANELS = ["brief", "creator", "jobs", "mediatheque", "updates", "signals", "ideas", "top"];

// Onglets sur lesquels le filtre « Récent · 24h » agit : le Brief et les six
// flux de veille. Ailleurs, son bouton n'est pas affiché.
const RECENT_FILTER_PANELS = new Set(["brief", "updates", "claude", "sport", "gaming_news", "anime", "news"]);
// Choix explicite du filtre, conservé sans limite de durée. Les anciennes
// clés (auto-activation et choix valable une heure) sont effacées au
// démarrage.
const RECENT_CHOICE_KEY = "cockpit-recent-choice";

// Global keyboard shortcuts (PC/Mac). Anything panel-specific stays in the
// panel file; this is only the top-level index.
//
// Ctrl+N et Ctrl+Maj+N n'atteignent jamais la page : Chrome, Edge et Firefox
// les réservent (nouvelle fenêtre). La capture d'idée passe donc par Alt+N.
// Les chiffres se lisent sur la touche physique (e.code) : en AZERTY, Ctrl+1
// donne la touche « & ».
const KEYBOARD_SHORTCUTS = [
  { group: "Navigation", keys: ["Ctrl", "K"],         label: "Palette : onglets, articles, wiki, nouvelle idée (flèches pour choisir, Entrée pour ouvrir)" },
  { group: "Navigation", keys: ["Ctrl", "1-8"],       label: "Aller à l'onglet N (Brief, Once Upon a Nerd, Jobs Radar, Médiathèque, Veille IA, Signaux, Idées, Top), rangée des chiffres en AZERTY comme en QWERTY" },
  { group: "Navigation", keys: ["Ctrl", "B"],         label: "Replier / déplier la sidebar" },
  { group: "Navigation", keys: ["?"],                  label: "Afficher cette aide" },
  { group: "Navigation", keys: ["Échap"],              label: "Fermer un panneau / modale" },
  { group: "Carnet d'idées", keys: ["Alt", "N"],       label: "Capture rapide, depuis n'importe quel onglet" },
  { group: "Carnet d'idées", keys: ["Alt", "Maj", "N"], label: "Nouvelle idée sans quitter l'onglet (titre et #libellés)" },
  { group: "Carnet d'idées", keys: ["P"],              label: "Vue pipeline" },
  { group: "Carnet d'idées", keys: ["G"],              label: "Vue galerie" },
  { group: "Carnet d'idées", keys: ["#libellé"],       label: "Tagger l'idée pendant la capture" },
  { group: "Carnet d'idées", keys: ["Glisser carte"],  label: "Changer de statut (entre colonnes)" },
  { group: "Modal ticket",    keys: ["Ctrl", "Entrée"], label: "Enregistrer" },
  { group: "Modal ticket",    keys: ["Tab"],            label: "Valider le libellé en cours de saisie" },
  { group: "Modal ticket",    keys: ["Échap"],          label: "Annuler sans enregistrer" },
];

function ShortcutsOverlay({ open, onClose }) {
  if (!open) return null;
  const groups = {};
  KEYBOARD_SHORTCUTS.forEach(s => {
    (groups[s.group] = groups[s.group] || []).push(s);
  });
  return (
    <div className="kbd-overlay" onClick={onClose}>
      <div className="kbd-panel" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true" aria-labelledby="kbd-title">
        <div className="kbd-head">
          <div className="kbd-eyebrow">Aide</div>
          <h2 className="kbd-title" id="kbd-title">Raccourcis clavier</h2>
          <p className="kbd-sub">PC : <kbd>Ctrl</kbd> et <kbd>Alt</kbd>. Mac : <kbd>⌘</kbd> et <kbd>⌥</kbd>.</p>
        </div>
        {Object.entries(groups).map(([groupName, items]) => (
          <div key={groupName} className="kbd-group">
            <div className="kbd-group-title">{groupName}</div>
            <dl className="kbd-list">
              {items.map((s, i) => (
                <React.Fragment key={i}>
                  <dt className="kbd-keys">
                    {s.keys.map((k, j) => (
                      <React.Fragment key={j}>
                        {j > 0 && <span className="kbd-plus">+</span>}
                        <kbd>{k}</kbd>
                      </React.Fragment>
                    ))}
                  </dt>
                  <dd className="kbd-desc">{s.label}</dd>
                </React.Fragment>
              ))}
            </dl>
          </div>
        ))}
        <div className="kbd-foot">
          <button className="btn btn--ghost" onClick={onClose}>Fermer (Échap)</button>
        </div>
      </div>
    </div>
  );
}

// Error boundary — prevents a single panel crash from taking down the
// whole app. Shows a recoverable error card in place of the panel.
class PanelErrorBoundary extends React.Component {
  constructor(props){ super(props); this.state = { err: null }; }
  static getDerivedStateFromError(err){ return { err }; }
  componentDidCatch(err, info){
    console.error("[PanelErrorBoundary]", err, info?.componentStack);
    try { window.track && window.track("error_shown", { context: "panel:" + (this.props.panelId || "unknown"), message: String(err).slice(0, 200) }); } catch {}
  }
  componentDidUpdate(prev){
    // Reset the error when the panel changes (user navigated away).
    if (prev.panelId !== this.props.panelId && this.state.err) this.setState({ err: null });
  }
  render(){
    if (this.state.err) {
      return (
        <div style={{ padding: "80px 40px", maxWidth: 640, margin: "0 auto", fontFamily: "var(--font-body, Inter)" }}>
          <div style={{ fontFamily: "var(--font-mono, monospace)", fontSize: 10, letterSpacing: ".14em", textTransform: "uppercase", color: "var(--tx3)", marginBottom: 12 }}>
            Erreur de rendu — panel {this.props.panelId}
          </div>
          <h2 style={{ fontFamily: "var(--font-display, serif)", fontSize: 22, color: "var(--tx)", marginBottom: 12 }}>
            Ce panel n'a pas pu s'afficher
          </h2>
          <pre style={{ fontSize: 12, color: "var(--tx2)", background: "var(--bg2)", padding: "10px 14px", borderRadius: 6, overflow: "auto", maxHeight: 160 }}>
            {String(this.state.err).slice(0, 400)}
          </pre>
          <button className="btn btn--ghost" style={{ marginTop: 16 }} onClick={() => this.setState({ err: null })}>Réessayer</button>
        </div>
      );
    }
    return this.props.children;
  }
}

// ── Routage ──────────────────────────────────────────────────────────
// Un onglet existe s'il est déclaré dans la sidebar (cockpit/nav.js, source
// unique). Tout autre id (ancien favori #jarvis, #opps, #music, #recos,
// #challenges, faute de frappe, reste d'un retour OAuth, bouton resté vers
// un onglet retiré) ramène au Brief.
function isKnownPanel(id) {
  return !!id && (window.COCKPIT_NAV || []).some(g => (g.items || []).some(it => it.id === id));
}

// "#wiki/slug-x" → { panel: "wiki", sub: "slug-x" } ; "#gaming" → { panel: "gaming", sub: null }.
function readPanelHash() {
  const h = (window.location.hash || "").replace(/^#/, "").trim();
  const slashIdx = h.indexOf("/");
  if (slashIdx > 0) return { panel: h.slice(0, slashIdx), sub: h.slice(slashIdx + 1) };
  return { panel: h || null, sub: null };
}

// Réécrit un hash inconnu en #brief sans créer d'entrée d'historique : un
// rechargement ne doit pas y revenir. replaceState ne déclenche pas hashchange.
function resetUnknownHash() {
  try { window.history.replaceState(window.history.state, "", "#brief"); } catch {}
}

// Résolution id → composant d'onglet. Rendue À L'INTÉRIEUR de
// <PanelErrorBoundary> : un composant absent (script non chargé ou non
// compilé par Babel) lève une ReferenceError ici, que la frontière change en
// carte d'erreur. Résolue dans App, la même erreur démontait toute
// l'application et laissait une page blanche.
function PanelContent({ id, data, theme, onNavigate, recentOnly, setRecentOnly }) {
  if (id === "brief") return <Home theme={theme} data={data} onNavigate={onNavigate} recentOnly={recentOnly} setRecentOnly={setRecentOnly} />;
  if (id === "evening") return <PanelEvening data={data} onNavigate={onNavigate} />;
  if (id === "top") return <PanelTop data={data} onNavigate={onNavigate} />;
  if (id === "review") return <PanelReview data={data} onNavigate={onNavigate} />;
  if (id === "signals") return <PanelSignals data={data} onNavigate={onNavigate} />;
  if (id === "atlas") return <PanelAtlas data={data} onNavigate={onNavigate} />;
  if (id === "radar") return <PanelRadar data={data} onNavigate={onNavigate} />;
  if (id === "wiki") return <PanelWiki data={data} onNavigate={onNavigate} />;
  if (id === "ideas") return <PanelIdeas data={data} onNavigate={onNavigate} />;
  if (id === "veille-outils") return <PanelVeilleOutils data={data} onNavigate={onNavigate} />;
  if (id === "jobs") return <PanelJobsRadar data={data} onNavigate={onNavigate} />;
  if (id === "creator") return <PanelCreator data={data} onNavigate={onNavigate} />;
  if (id === "week") return <PanelWeek data={data} onNavigate={onNavigate} />;
  if (id === "jarvis-lab") return <PanelJarvisLab data={data} onNavigate={onNavigate} />;
  if (id === "profile") return <PanelProfile data={data} onNavigate={onNavigate} />;
  if (id === "perf") return <PanelForme data={data} onNavigate={onNavigate} />;
  if (id === "gaming") return <PanelGaming data={data} onNavigate={onNavigate} />;
  if (id === "mediatheque") return <PanelMediatheque data={data} onNavigate={onNavigate} />;
  if (id === "sante") return <PanelSante data={data} onNavigate={onNavigate} />;
  if (id === "stacks") return <PanelStacks data={data} onNavigate={onNavigate} />;
  if (id === "history") return <PanelHistory data={data} onNavigate={onNavigate} />;
  if (id === "search") return <PanelSearch data={data} onNavigate={onNavigate} />;
  if (id === "updates")
    return <PanelVeille data={data} onNavigate={onNavigate} corpus="VEILLE_DATA" title="Veille IA" actorsLabel="labos + éditeurs" prodSection={null} />;
  if (id === "claude")
    return <PanelVeille data={data} onNavigate={onNavigate} corpus="CLAUDE_DATA" title="Claude" actorsLabel="canaux Anthropic" categoryLabel="Source" typeLabel="Format" prodSection={null} />;
  if (id === "sport")
    return <PanelVeille data={data} onNavigate={onNavigate} corpus="SPORT_DATA" title="Sport" showActors={false} categoryLabel="Discipline" typeLabel="Format" prodSection={null} />;
  if (id === "gaming_news")
    return <PanelVeille data={data} onNavigate={onNavigate} corpus="GAMING_DATA" title="Gaming" showActors={false} categoryLabel="Rubrique" typeLabel="Format" prodSection={null} />;
  if (id === "anime")
    return <PanelVeille data={data} onNavigate={onNavigate} corpus="ANIME_DATA" title="Anime / Ciné / Séries" showActors={false} categoryLabel="Statut" typeLabel="Format" prodSection={{ kicker: "Prochaines sorties", title: "Animes + films + séries à venir" }} prodTableMode={true} />;
  if (id === "news")
    return <PanelVeille data={data} onNavigate={onNavigate} corpus="NEWS_DATA" title="Actualités" showActors={false} categoryLabel="Zone" typeLabel="Rubrique" prodSection={null} />;
  // Déclaré dans nav.js mais sans route ici : la frontière affiche l'erreur.
  throw new Error(`Aucune route pour l'onglet « ${id} » dans cockpit/app.jsx`);
}

// ── Bandeau santé des pipelines ──────────────────────────────────────
// Affiché au-dessus de n'importe quel panel dont la source de données est
// dégradée. Existe parce que strava/withings/tft ont échoué quotidiennement
// pendant des semaines pendant que Forme et Gaming affichaient leur vieux
// contenu sans rien signaler : un onglet qui montre du périmé sans le dire ment.
//
// Volontairement NON dismissible. Un bandeau qu'on peut faire taire est un
// bandeau qu'on fait taire une fois puis qu'on oublie — soit exactement le
// silence qu'on cherche à corriger. Il disparaît quand le pipeline repart.
//
// Forme = un relevé, pas une pile de bandeaux. Six pannes empilées donnaient
// six phrases quasi identiques (« Ce que tu vois ici est figé » × 6) sur six
// fonds rouges : illisible, et quand tout est rouge plus rien ne l'est. La
// phrase est dite une fois en tête ; les lignes ne gardent que ce qui diffère,
// aligné en colonnes pour que l'œil compare verticalement. L'alarme vit dans
// le titre (compteur en accent), les lignes restent calmes.
function PipelineHealthBanner({ panelId, rows, onNavigate }) {
  const all = rows || [];
  // Figé une seule fois pour tout le rendu du bandeau : deux appels à Date.now()
  // pourraient sinon tomber de part et d'autre d'une frontière d'heure et rendre
  // le tri instable. Âge/formulation/seuil viennent de sante-view.js — même
  // convention que l'onglet Santé, une seule implémentation de la date.
  const now = Date.now();
  // Repli explicite : ce bandeau est rendu HORS de <PanelErrorBoundary>, seul
  // filet de l'application. Un throw ici démonte l'arbre entier et rend une
  // page blanche — pas un panel cassé. L'ordre de chargement des <script> le
  // garantit aujourd'hui ; deux lignes suffisent à ce qu'il ne dépende plus
  // de lui.
  const sv = window.santeView || {};
  if (!sv.ageDays) return null;

  // Le Brief est le point de passage quotidien : il porte TOUTES les pannes,
  // pas seulement celles de son domaine. Ailleurs, on garde le filtrage
  // contextuel : un bandeau Strava sur l'onglet Gaming serait du bruit.
  //
  // Sans ça, une alerte n'atteint que l'onglet propriétaire du pipeline en
  // panne — c'est-à-dire, très exactement, l'onglet que la panne a fait
  // déserter. Constaté le 2026-08-15 : strava_sync et withings_sync alertaient
  // sur `perf` (0 ouverture en 30 jours) et weekly_analysis sur `recos` et
  // `challenges` (0 ouverture depuis le 28 avril). Le cercle est vicieux :
  // l'onglet meurt parce que la donnée est morte, et l'explication est
  // enfermée dans l'onglet mort.
  const isEntryPoint = panelId === "brief";
  const mine = isEntryPoint ? all : all.filter(r => (r.panels || []).includes(panelId));
  const hits = mine.filter(r => r.status === "failing" || r.status === "stale");

  // Surveiller le surveillant : si le checker n'a pas tourné, la table gèle sur
  // son dernier verdict et un « tout va bien » périmé serait pire que rien.
  // 48 h = deux fois sa cadence quotidienne, donc pas d'alerte sur un run raté.
  const lastCheck = all.reduce((max, r) => {
    const t = r.checked_at ? new Date(r.checked_at).getTime() : 0;
    return t > max ? t : max;
  }, 0);
  const checkStale = mine.length > 0 && lastCheck > 0 &&
    (now - lastCheck) > sv.CHECK_STALE_MS;

  if (!hits.length && !checkStale) return null;

  // Âge en jours de la dernière donnée valide. Sert à deux choses : trier
  // (la panne la plus fraîche en haut — c'est la seule encore actionnable,
  // les vieilles sont des décisions déjà prises) et colorer (une panne de
  // 2 jours est une nouvelle, une panne de 118 jours est du décor).
  //
  // Le plus frais d'abord. La colonne d'âges se lit alors comme un dégradé
  // (2 j / 2 j / 37 j / 50 j / 117 j) et non comme six phrases identiques.
  const sorted = hits.slice().sort((a, b) => {
    const da = sv.ageDays(a, now), db = sv.ageDays(b, now);
    if (da === null || db === null) return (da === null) - (db === null);
    // Sur l'âge AFFICHÉ, pas sur les millisecondes : deux lignes qui montrent
    // toutes deux « 2 j » doivent s'ordonner par gravité, pas par une
    // précision invisible au lecteur. Panne franche avant run à vide.
    const fa = Math.floor(da), fb = Math.floor(db);
    if (fa !== fb) return fa - fb;
    const sa = a.status === "failing" ? 0 : 1, sb = b.status === "failing" ? 0 : 1;
    return sa - sb || String(a.label).localeCompare(String(b.label), "fr");
  });

  const n = sorted.length;
  const plural = n > 1 ? "s" : "";

  return (
    <aside className="phb" role="status" aria-label="Santé des pipelines">
      <div className="phb-head">
        <Icon name="plug" size={14} stroke={1.75} />
        <span className="phb-kicker">
          {n > 0 ? `${n} source${plural} figée${plural}` : "Surveillance à l'arrêt"}
        </span>
      </div>
      <p className="phb-lede">
        {n > 0
          ? "Ces pipelines ne produisent plus. Les onglets concernés affichent encore leurs dernières données valides."
          : `Le contrôle de santé n'a pas tourné depuis plus de 48 h — dernier verdict le ${new Date(lastCheck).toLocaleDateString("fr-FR")}. Les états affichés ailleurs peuvent être faux.`}
      </p>

      {checkStale && n > 0 && (
        <p className="phb-warn">
          Le contrôle de santé lui-même n'a pas tourné depuis plus de 48 h : ce relevé date du{" "}
          {new Date(lastCheck).toLocaleDateString("fr-FR")} et peut être incomplet.
        </p>
      )}

      {n > 0 && (
        <ul className="phb-list">
          {sorted.map(row => {
            const d = sv.ageDays(row, now);
            const fresh = d !== null && d < 7;
            return (
              <li key={row.pipeline_id} className={`phb-row is-${row.status}${fresh ? " is-fresh" : ""}`}>
                <span className="phb-dot" aria-hidden="true" />
                <span className="phb-name">{row.label}</span>
                <span className="phb-cause">
                  {row.status === "failing" ? "sync en échec" : "run à vide"}
                </span>
                <span className="phb-age">{sv.fmtAge(row, now) || "—"}</span>
                {row.last_run_url ? (
                  <a
                    className="phb-link"
                    href={row.last_run_url}
                    target="_blank"
                    rel="noopener noreferrer"
                    title={`Voir le dernier run — ${row.label}`}
                    aria-label={`Voir le dernier run — ${row.label}`}
                  >
                    <Icon name="arrow_right" size={13} stroke={2} />
                  </a>
                ) : (
                  <span className="phb-link is-empty" aria-hidden="true" />
                )}
              </li>
            );
          })}
        </ul>
      )}

      {onNavigate && (
        <button className="phb-all" onClick={() => onNavigate("sante")}>
          Tout voir <Icon name="arrow_right" size={12} stroke={2} />
        </button>
      )}
    </aside>
  );
}

// Loader shown while a Tier 2 panel fetches its data. Keeps the fake
// skeleton hidden until real data lands — no more "is this my data?" UX.
function PanelLoader({ id }) {
  return (
    <div className="panel-skeleton" aria-busy="true" aria-label={`Chargement du panel ${id}`}>
      <div className="psk-header">
        <div className="psk-eyebrow" />
        <div className="psk-title" />
      </div>
      <div className="psk-hero">
        <div className="psk-hero-main">
          <div className="psk-line psk-line--lg" />
          <div className="psk-line psk-line--md" />
          <div className="psk-line psk-line--sm" />
        </div>
        <div className="psk-hero-side">
          <div className="psk-stat" />
          <div className="psk-stat" />
          <div className="psk-stat" />
        </div>
      </div>
      <div className="psk-grid">
        <div className="psk-card" />
        <div className="psk-card" />
        <div className="psk-card" />
      </div>
    </div>
  );
}

function PanelError({ id, err, onRetry }) {
  return (
    <div style={{ padding: "120px 48px", maxWidth: 680, margin: "0 auto", fontFamily: "var(--font-body, Inter)" }}>
      <div style={{ fontFamily: "var(--font-mono, monospace)", fontSize: 10, letterSpacing: ".14em", textTransform: "uppercase", color: "var(--acc, #C2410C)", marginBottom: 14 }}>
        Erreur · {id}
      </div>
      <h2 style={{ fontFamily: "var(--font-display, 'Fraunces', serif)", fontSize: 26, fontWeight: 500, color: "var(--tx, #1F1815)", margin: "0 0 10px", letterSpacing: "-.01em" }}>
        Impossible de charger ce panel
      </h2>
      <p style={{ fontSize: 13, color: "var(--tx2, #5E524A)", lineHeight: 1.6, margin: "0 0 14px" }}>
        Supabase n'a pas répondu. Vérifie ta connexion, ou réessaie.
      </p>
      {err && <pre style={{ fontSize: 11, color: "var(--tx3, #9A8D82)", background: "var(--bg2)", padding: "10px 14px", borderRadius: 6, overflow: "auto", maxHeight: 140, marginBottom: 14 }}>{String(err).slice(0, 300)}</pre>}
      <button className="btn btn--primary btn--sm" onClick={onRetry}>Réessayer</button>
    </div>
  );
}

function App() {
  const [activePanel, setActivePanel] = useState(() => {
    try {
      const { panel, sub } = readPanelHash();
      if (!panel) return "brief";
      if (!isKnownPanel(panel)) { resetUnknownHash(); return "brief"; }
      // Compound deep-links like `#wiki/slug-x`: route to the panel and stash
      // the sub-id so the panel can consume it at mount. panel-wiki.jsx reads
      // `wiki-open-entry` from localStorage to auto-open the detail view.
      if (panel === "wiki" && sub) {
        try { localStorage.setItem("wiki-open-entry", decodeURIComponent(sub)); } catch {}
      }
      return panel;
    } catch {}
    return "brief";
  });
  // Incremented when a Tier 2 loadPanel resolves — used as part of the
  // panel key so React re-mounts the panel after real data hydrates.
  const [dataVersion, setDataVersion] = useState(0);
  // Per-panel loading / error state for Tier 2 panels. Each entry is
  // "loading" | "ready" | { error }. Absence = not-yet-requested.
  const [panelStatus, setPanelStatus] = useState(() => {
    // If bootstrap already preloaded the initial panel, it sets this.
    return window.__cockpitInitialPanelReady ? { [window.__cockpitInitialPanelReady]: "ready" } : {};
  });
  const [retryTick, setRetryTick] = useState(0);
  const [sbMobileOpen, setSbMobileOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [showKbdFab, setShowKbdFab] = useState(true);
  const [cpOpen, setCpOpen] = useState(false);
  // "search" (palette complète) ou "idea" (Alt+Maj+N : saisie d'une idée).
  const [cpMode, setCpMode] = useState("search");
  // Filtre « Récent · 24h » : il ne s'active plus jamais tout seul (il
  // s'allumait sur 61 % des chargements et vidait des blocs du Brief sans
  // rien dire). Seul un clic le change, et ce choix est gardé tel quel.
  const [recentOnly, setRecentOnly] = useState(() => {
    try {
      localStorage.removeItem("cockpit-recent-explicit");
      localStorage.removeItem("filter-recent-only");
      return localStorage.getItem(RECENT_CHOICE_KEY) === "1";
    } catch { return false; }
  });
  const chooseRecent = (v) => setRecentOnly(prev => {
    const next = typeof v === "function" ? !!v(prev) : !!v;
    try { localStorage.setItem(RECENT_CHOICE_KEY, next ? "1" : "0"); } catch {}
    return next;
  });
  useEffect(() => {
    document.documentElement.dataset.filterRecent = recentOnly ? "1" : "0";
  }, [recentOnly]);
  // Barre d'onglets mobile : les 4 onglets les plus ouverts sur cet appareil,
  // calculés UNE fois par session. Recalculés à chaque navigation, ils
  // changeraient de place sous le pouce.
  const favorites = React.useMemo(() => {
    const cn = window.cockpitNav;
    if (!cn) return ["brief", "creator", "jobs", "mediatheque"];
    try { return cn.barOrder(cn.topPanels(cn.openCounts(), { n: 4 })); }
    catch { return cn.DEFAULT_FAVORITES.slice(); }
  }, []);
  // Origine de la prochaine navigation (sidebar, barre, palette, raccourci,
  // lien d'un onglet, historique du navigateur), lue par l'effet de
  // télémétrie section_opened.
  const navViaRef = useRef(null);
  const [themeId, setThemeId] = useState(() => {
    try {
      const stored = localStorage.getItem("cockpit-theme");
      if (stored) return stored;
      const h = new Date().getHours();
      if (h >= 22 || h < 6) return "obsidian";
      if (window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches) return "obsidian";
    } catch {}
    return "dawn";
  });
  const theme = THEMES[themeId] || THEMES.dawn;
  const data = COCKPIT_DATA;

  useEffect(() => {
    const root = document.documentElement;
    Object.entries(theme.vars).forEach(([k, v]) => root.style.setProperty(k, v));
    root.setAttribute("data-theme", themeId);
    try { localStorage.setItem("cockpit-theme", themeId); } catch {}
  }, [themeId, theme]);

  // Quiet mode auto : sans choix explicite, bascule Obsidian 22h-6h, Dawn ensuite.
  useEffect(() => {
    const tick = () => {
      try {
        const hasExplicit = localStorage.getItem("cockpit-theme-explicit");
        if (hasExplicit) return;
        const h = new Date().getHours();
        if (h >= 22 || h < 6) {
          if (themeId !== "obsidian") setThemeId("obsidian");
        } else {
          if (themeId !== "dawn") setThemeId("dawn");
        }
      } catch {}
    };
    const id = setInterval(tick, 60_000);
    tick();
    return () => clearInterval(id);
  }, [themeId]);

  // `via` dit d'où vient la navigation (télémétrie) : "sidebar", "barre",
  // "palette", "raccourci" ; par défaut "lien" (bouton ou carte d'un onglet,
  // qui appellent onNavigate(id) sans second argument). `opts.wikiSlug`
  // ouvre directement une fiche du wiki.
  const handleNavigate = (id, via, opts) => {
    // Même règle que pour l'URL : un id absent de la sidebar ramène au Brief.
    const target = isKnownPanel(id) ? id : "brief";
    navViaRef.current = typeof via === "string" ? via : "lien";
    if (target === "wiki" && opts && opts.wikiSlug) {
      try { localStorage.setItem("wiki-open-entry", String(opts.wikiSlug)); } catch {}
      // Déjà sur le Wiki : on remonte l'onglet pour qu'il lise la fiche.
      if (activePanel === "wiki") setDataVersion(v => v + 1);
    }
    setActivePanel(target);
    setSbMobileOpen(false);
    window.scrollTo({ top: 0, behavior: "smooth" });
    try { window.location.hash = target; } catch {}
    // `section_opened` n'est PLUS émis ici : voir l'effet sur [activePanel]
    // plus bas. Émettre depuis handleNavigate ne comptait que les clics, donc
    // jamais l'écran d'atterrissage.
    // Tier 2 lazy load happens in the effect below — triggering on every
    // activePanel change including the first mount (deep-linked refresh).
  };

  // Une idée vient d'être créée depuis la palette : le Carnet la montrera à
  // sa prochaine ouverture ; s'il est affiché, on le recharge tout de suite.
  const refreshIdeas = () => {
    try { window.cockpitDataLoader && window.cockpitDataLoader.invalidateCache && window.cockpitDataLoader.invalidateCache("ideas"); } catch {}
    if (activePanel === "ideas") setRetryTick(t => t + 1);
  };

  // Télémétrie d'ouverture de panel.
  //
  // Longtemps émise depuis handleNavigate, qui ne se déclenche que sur un clic
  // explicite (sidebar, CTA, palette). Le panel initial est posé par le
  // useState ci-dessus sans passer par là — donc le Brief, qui EST l'écran
  // d'atterrissage, n'était jamais compté : personne ne clique sur « Brief du
  // jour » quand c'est déjà ce qui s'affiche. Mesuré en août 2026 : 2 clics
  // « brief » enregistrés pour ~30 chargements réels du cockpit.
  //
  // Le champ `entry` distingue les deux régimes sans casser l'historique :
  // les lignes antérieures n'ont pas de `entry` et restent comparables aux
  // futures `entry='nav'`.
  //
  // `via` (navigation seulement) dit d'où vient le clic : c'est la mesure
  // d'adoption de la barre d'onglets mobile et de la palette. `restored`
  // marque un atterrissage sur le dernier onglet utilisé (application
  // installée, cf. lib/bootstrap.js).
  //
  // Le même effet tient le compteur d'ouvertures de l'appareil (barre mobile,
  // liste par défaut de la palette) et le dernier onglet utilisé.
  const firstPanelRef = useRef(true);
  useEffect(() => {
    const landing = firstPanelRef.current;
    firstPanelRef.current = false;
    const payload = { section: activePanel, entry: landing ? "landing" : "nav" };
    if (!landing) payload.via = navViaRef.current || "autre";
    if (landing && window.__cockpitRestoredPanel && window.__cockpitRestoredPanel === activePanel) payload.restored = true;
    navViaRef.current = null;
    try { window.track && window.track("section_opened", payload); } catch {}
    try {
      const cn = window.cockpitNav;
      if (cn) { cn.noteOpen(activePanel); cn.rememberPanel(activePanel); }
    } catch {}
  }, [activePanel]);

  // Tier 2 lazy load: fires whenever activePanel changes or retry is
  // requested. Covers deep-link refreshes (#perf, #gaming…): the panel
  // never renders against untouched fake *_DATA globals: we either
  // show a loader until real data arrives, or an error with retry.
  //
  // Tier 1-only panels (brief/top/week/search) don't go through
  // this path (their data is already populated by bootTier1 before
  // React mounts).
  useEffect(() => {
    const dl = window.cockpitDataLoader;
    if (!dl || typeof dl.loadPanel !== "function") return;
    const isTier2 = dl.TIER2_PANELS && dl.TIER2_PANELS.has(activePanel);
    if (!isTier2) return;

    // If we've already loaded this panel once in this session, the
    // T2 cache (once()) resolves synchronously — but we still go
    // through the async path so `ready` is set correctly.
    setPanelStatus(prev => {
      if (prev[activePanel] === "ready") return prev;
      return { ...prev, [activePanel]: "loading" };
    });

    let cancelled = false;
    dl.loadPanel(activePanel).then((result) => {
      if (cancelled) return;
      setPanelStatus(prev => ({ ...prev, [activePanel]: "ready" }));
      if (result !== null) setDataVersion(v => v + 1);
    }).catch((err) => {
      if (cancelled) return;
      console.error("[loadPanel]", activePanel, err);
      setPanelStatus(prev => ({ ...prev, [activePanel]: { error: err } }));
    });
    return () => { cancelled = true; };
  }, [activePanel, retryTick]);

  // Clear the T2 cache for the active panel and re-run the effect.
  const retryActivePanel = () => {
    try {
      const dl = window.cockpitDataLoader;
      if (dl && dl.cache) {
        // Drop every cache key that mentions this panel. Keys are
        // table names, so we clear them all — heavy-handed but safe.
        Object.keys(dl.cache).forEach(k => { delete dl.cache[k]; });
      }
    } catch {}
    setPanelStatus(prev => { const next = { ...prev }; delete next[activePanel]; return next; });
    setRetryTick(t => t + 1);
  };

  // Hash deep-link: sync browser hash → activePanel (back/forward nav).
  // Supports compound links like `#wiki/slug-x`: same parsing and same
  // unknown-id rule as the initial-state reader.
  useEffect(() => {
    const onHash = () => {
      const { panel, sub } = readPanelHash();
      if (!panel) return;
      if (!isKnownPanel(panel)) {
        resetUnknownHash();
        if (activePanel !== "brief") { navViaRef.current = "historique"; setActivePanel("brief"); }
        return;
      }
      if (panel === "wiki" && sub) {
        try { localStorage.setItem("wiki-open-entry", decodeURIComponent(sub)); } catch {}
      }
      if (panel !== activePanel) { navViaRef.current = "historique"; setActivePanel(panel); }
    };
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, [activePanel]);

  // ── Raccourcis clavier globaux : un seul écouteur ──
  // L'écouteur est posé une fois ; il lit l'état courant dans kbdStateRef.
  // handleNavigate n'utilise que des setters et des refs : la version du
  // premier rendu reste valable. Chaque branche ignore AltGr (Ctrl+Alt sous
  // Windows), qui sert à taper # { [ en AZERTY.
  const kbdStateRef = useRef({});
  kbdStateRef.current = { activePanel, shortcutsOpen, sbMobileOpen };

  // Alt+N : capture rapide du Carnet. Alt+Maj+N : nouvelle idée sans quitter
  // l'onglet (palette en mode idée), ou la fenêtre complète du Carnet si
  // celui-ci est affiché et l'expose.
  const openIdeaCapture = (detailed) => {
    const st = kbdStateRef.current;
    if (detailed) {
      if (st.activePanel === "ideas" && typeof window.__ideasOpenCreate === "function") {
        try { window.__ideasOpenCreate(); } catch {}
        return;
      }
      setCpMode("idea");
      setCpOpen(true);
      return;
    }
    const focus = () => { try { window.__ideasFocusCapture && window.__ideasFocusCapture(); } catch {} };
    if (st.activePanel === "ideas") { focus(); return; }
    handleNavigate("ideas", "raccourci");
    // Le Carnet se charge à la demande : on attend qu'il soit monté (4 s au
    // plus) au lieu d'un délai fixe qui tombait avant la fin du chargement.
    let tries = 0;
    const wait = () => {
      if (window.__ideasFocusCapture || tries++ >= 40) { focus(); return; }
      setTimeout(wait, 100);
    };
    setTimeout(wait, 50);
  };

  useEffect(() => {
    const onKey = (e) => {
      const st = kbdStateRef.current;
      const t = e.target;
      const tag = (t && t.tagName || "").toLowerCase();
      const inInput = tag === "input" || tag === "textarea" || tag === "select" || !!(t && t.isContentEditable);
      const mod = e.ctrlKey || e.metaKey;
      const key = (e.key || "").toLowerCase();

      // Ctrl/Cmd+K : la palette, même depuis un champ de saisie.
      if (mod && !e.altKey && !e.shiftKey && (e.code === "KeyK" || key === "k")) {
        e.preventDefault();
        setCpMode("search");
        setCpOpen(true);
        return;
      }
      // Ctrl/Cmd+B : rail de la sidebar (état tenu par la sidebar).
      if (mod && !e.altKey && !e.shiftKey && (e.code === "KeyB" || key === "b")) {
        if (inInput) return;
        e.preventDefault();
        try { window.__cockpitToggleSidebar && window.__cockpitToggleSidebar(); } catch {}
        return;
      }
      // Ctrl/Cmd+1..8 : touche physique, donc AZERTY compris.
      if (mod && !e.altKey) {
        const n = window.cockpitNav ? window.cockpitNav.digitFromCode(e.code) : null;
        if (n && n <= QUICK_PANELS.length) {
          if (inInput) return;
          e.preventDefault();
          handleNavigate(QUICK_PANELS[n - 1], "raccourci");
          return;
        }
      }
      // Alt+N / Alt+Maj+N (Option+N sur Mac donne une touche morte : e.code).
      if (e.altKey && !mod && (e.code === "KeyN" || key === "n")) {
        if (inInput) return;
        e.preventDefault();
        openIdeaCapture(e.shiftKey);
        return;
      }
      // ? : aide. Échap : referme l'aide et le tiroir mobile.
      if (e.key === "?" && !mod && !e.altKey) {
        if (inInput) return;
        e.preventDefault();
        setShortcutsOpen(prev => !prev);
        return;
      }
      if (e.key === "Escape") {
        if (st.shortcutsOpen) { e.preventDefault(); setShortcutsOpen(false); }
        if (st.sbMobileOpen) setSbMobileOpen(false);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // Hide the help FAB after 7 days of usage. The keyboard shortcut "?"
  // continues to work — only the visual nudge disappears.
  useEffect(() => {
    try {
      const force = localStorage.getItem("cockpit-show-kbd-fab") === "1";
      if (force) { setShowKbdFab(true); return; }
      const firstSeen = localStorage.getItem("cockpit-first-seen");
      if (!firstSeen) {
        localStorage.setItem("cockpit-first-seen", String(Date.now()));
        setShowKbdFab(true);
        return;
      }
      const days = (Date.now() - parseInt(firstSeen, 10)) / 86400000;
      setShowKbdFab(days < 7);
    } catch { setShowKbdFab(true); }
  }, []);

  // Global link_clicked telemetry (delegated to capture a[target="_blank"]).
  useEffect(() => {
    const onClick = (e) => {
      const a = e.target.closest && e.target.closest('a[target="_blank"]');
      if (!a || !a.href) return;
      try { window.track && window.track("link_clicked", { url: a.href.substring(0, 200), section: activePanel }); } catch {}
    };
    document.addEventListener("click", onClick);
    return () => document.removeEventListener("click", onClick);
  }, [activePanel]);

  // Panel key — remount on activePanel or dataVersion change so panels
  // pick up the latest window.*_DATA after Tier 2 hydration.
  const panelKey = activePanel + ":" + dataVersion;

  // Tier 2 panels are only rendered once their data has landed. While
  // pending, we show a loader so the fake skeleton baked into
  // data-*.js never surfaces. On error we surface a retry card.
  const dl = window.cockpitDataLoader;
  const isTier2 = dl && dl.TIER2_PANELS && dl.TIER2_PANELS.has(activePanel);
  const status = panelStatus[activePanel];
  let content;
  if (isTier2 && (!status || status === "loading")) {
    content = <PanelLoader key={`loader:${activePanel}:${retryTick}`} id={activePanel} />;
  } else if (isTier2 && status && typeof status === "object" && status.error) {
    content = <PanelError key={`err:${activePanel}:${retryTick}`} id={activePanel} err={status.error} onRetry={retryActivePanel} />;
  } else {
    // Le composant de l'onglet est résolu par PanelContent, donc à
    // l'intérieur de <PanelErrorBoundary> (voir sa définition plus haut).
    content = <PanelContent key={panelKey} id={activePanel} data={data} theme={theme} onNavigate={handleNavigate} recentOnly={recentOnly} setRecentOnly={chooseRecent} />;
  }

  const showRecentToggle = RECENT_FILTER_PANELS.has(activePanel);
  const TabBar = window.MobileTabBar || null;
  const openPalette = (mode) => { setCpMode(mode === "idea" ? "idea" : "search"); setSbMobileOpen(false); setCpOpen(true); };

  return (
    <div className={`app ${sbMobileOpen ? "is-sb-mobile-open" : ""} ${showRecentToggle ? "has-recent-toggle" : ""}`}>
      <a
        href="#main-content"
        className="skip-link"
        onClick={(e) => {
          e.preventDefault();
          const main = document.getElementById("main-content");
          if (main) { main.focus(); main.scrollIntoView({ block: "start" }); }
        }}
      >Aller au contenu principal</a>
      <button
        className="sb-mobile-trigger"
        onClick={() => setSbMobileOpen(v => !v)}
        aria-label={sbMobileOpen ? "Fermer le menu" : "Ouvrir le menu"}
        aria-controls="cockpit-sidebar"
        aria-expanded={sbMobileOpen}
      >
        <span /><span /><span />
      </button>
      {sbMobileOpen && (
        <div className="sb-mobile-backdrop" onClick={() => setSbMobileOpen(false)} />
      )}
      <Sidebar theme={theme} activeId={activePanel} onSelect={handleNavigate} data={data} onThemeChange={(id) => { try { localStorage.setItem("cockpit-theme-explicit", "1"); } catch {} setThemeId(id); }} mobileOpen={sbMobileOpen} onMobileClose={() => setSbMobileOpen(false)} onOpenPalette={() => openPalette("search")} />
      <main className="main" id="main-content" tabIndex="-1">
        <PipelineHealthBanner panelId={activePanel} rows={data && data.pipeline_health} onNavigate={handleNavigate} />
        <PanelErrorBoundary panelId={activePanel}>{content}</PanelErrorBoundary>
      </main>
      <ShortcutsOverlay open={shortcutsOpen} onClose={() => setShortcutsOpen(false)} />
      <CommandPalette
        open={cpOpen}
        mode={cpMode}
        onClose={() => setCpOpen(false)}
        data={data}
        activePanel={activePanel}
        onNavigate={(id, opts) => { handleNavigate(id, "palette", opts); setCpOpen(false); }}
        onIdeaCreated={refreshIdeas}
      />
      {/* Filtre « Récent · 24h » : affiché seulement là où il agit (Brief et
          flux de veille). Bouton bascule à libellé fixe : aria-pressed dit
          s'il est actif. En bas à gauche du contenu sur ordinateur, dans la
          bande du haut sur téléphone : il ne recouvre plus « Tout marqué lu ». */}
      {showRecentToggle && (
        <button
          type="button"
          className={`recent-toggle ${recentOnly ? "is-active" : ""}`}
          onClick={() => chooseRecent(v => !v)}
          title={recentOnly ? "Filtre actif : seuls les éléments de moins de 24 h sont affichés. Cliquer pour tout voir." : "Ne montrer que les éléments de moins de 24 h"}
          aria-pressed={recentOnly}
        >
          <Icon name="clock" size={12} stroke={1.75} />
          Récent · 24h
        </button>
      )}
      {/* Barre d'onglets mobile (components-mobile.jsx) : lue sur window pour
          qu'un script manquant retire la barre au lieu de casser la coquille. */}
      {TabBar && (
        <TabBar
          ids={favorites}
          activeId={activePanel}
          onSelect={(id) => handleNavigate(id, "barre")}
          onMore={() => setSbMobileOpen(true)}
          moreOpen={sbMobileOpen}
        />
      )}
      {showKbdFab && (
        <button
          className="kbd-fab"
          onClick={() => setShortcutsOpen(true)}
          title="Raccourcis clavier (?)"
          aria-label="Afficher les raccourcis clavier"
        >?</button>
      )}
    </div>
  );
}

// Deferred mount — the bootstrap script (cockpit/lib/bootstrap.js) awaits
// auth + Tier 1 data, then calls window.__cockpitMount().
// Idempotent: reuse the existing root if mount is called twice.
let __cockpitRoot = null;
window.__cockpitMount = function(){
  const container = document.getElementById("root");
  if (!container) return;
  if (!__cockpitRoot) __cockpitRoot = ReactDOM.createRoot(container);
  __cockpitRoot.render(<App />);
};
// Fallback: if no bootstrap script is present (e.g. running the raw
// migration-package locally), mount immediately so the fake-data maquette
// still works.
if (!window.__cockpitBootstrapPending) {
  window.__cockpitMount();
}
