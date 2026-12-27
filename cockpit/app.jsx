// cockpit/app.jsx
// Racine de l'application : quel onglet est ouvert, ses données, les raccourcis
// et la mesure des ouvertures. Ce qui entoure les onglets est dans
// cockpit/shell.jsx (window.Shell), leurs données dans cockpit/lib/data-loader.js.
const { useState, useEffect, useLayoutEffect, useMemo, useRef, useReducer } = React;

// Onglet → composant, et ce qu'il reçoit en plus de `data` et `onNavigate`.
// Un onglet n'existe que s'il est aussi déclaré dans cockpit/nav.js.
const PANELS = {
  brief: ["Home"],
  evening: ["PanelEvening"],
  review: ["PanelReview"],
  top: ["PanelTop"],
  week: ["PanelWeek"],
  search: ["PanelSearch"],
  updates: ["PanelVeille", { corpus: "VEILLE_DATA" }],
  claude: ["PanelVeille", { corpus: "CLAUDE_DATA" }],
  "veille-outils": ["PanelVeilleOutils"],
  sport: ["PanelVeille", { corpus: "SPORT_DATA" }],
  gaming_news: ["PanelVeille", { corpus: "GAMING_DATA" }],
  anime: ["PanelVeille", { corpus: "ANIME_DATA" }],
  news: ["PanelVeille", { corpus: "NEWS_DATA" }],
  history: ["PanelHistory"],
  radar: ["PanelRadar"],
  wiki: ["PanelWiki"],
  signals: ["PanelSignals"],
  atlas: ["PanelAtlas"],
  ideas: ["PanelIdeas"],
  jobs: ["PanelJobsRadar"],
  creator: ["PanelCreator"],
  profile: ["PanelProfile"],
  perf: ["PanelForme"],
  gaming: ["PanelGaming"],
  mediatheque: ["PanelMediatheque"],
  sante: ["PanelSante"],
  stacks: ["PanelStacks"],
  "jarvis-lab": ["PanelJarvisLab"],
};

// Rendu À L'INTÉRIEUR de <Shell.PanelBoundary> : un composant absent (script non
// chargé ou non compilé) devient une carte d'erreur au lieu d'une page blanche.
function PanelContent({ id, data, onNavigate }) {
  const [name, extra] = PANELS[id] || [];
  const Panel = window[name];
  if (!Panel) throw new Error(`L'onglet « ${id} » n'est pas chargé (cockpit/app.jsx, PANELS)`);
  return <Panel data={data} onNavigate={onNavigate} {...extra} />;
}

// ── Raccourcis ────────────────────────────────────────────────────────
// Ctrl/Cmd+1..8 ouvre ces onglets, dans cet ordre. Ceux d'un onglet restent
// dans son fichier ; l'aide (touche ?) les réunit.
const QUICK_PANELS = ["brief", "creator", "jobs", "mediatheque", "updates", "signals", "ideas", "top"];

// Ctrl+N et Ctrl+Maj+N n'atteignent jamais la page : Chrome, Edge et Firefox
// les réservent (nouvelle fenêtre). La capture d'idée passe donc par Alt+N.
const KEYBOARD_SHORTCUTS = [
  { group: "Partout", keys: ["Ctrl", "K"],             label: "Chercher un onglet, une idée, un article, une fiche du wiki, ou noter une idée" },
  { group: "Partout", keys: ["Ctrl", "1-8"],           label: "Ouvrir Brief, Chaîne, Jobs, Médiathèque, Veille IA, Signaux, Idées ou Top (rangée des chiffres, en AZERTY aussi)" },
  { group: "Partout", keys: ["Ctrl", "B"],             label: "Réduire ou déplier la navigation" },
  { group: "Partout", keys: ["Alt", "N"],              label: "Aller au Carnet et noter une idée" },
  { group: "Partout", keys: ["Alt", "Maj", "N"],       label: "Noter une idée sans quitter l'onglet" },
  { group: "Partout", keys: ["?"],                     label: "Afficher cette aide" },
  { group: "Partout", keys: ["Échap"],                 label: "Fermer la fenêtre ouverte" },
  { group: "Dans une liste", keys: ["J"],              label: "Suivant, dans la Veille, Jobs, Outils et l'Historique" },
  { group: "Dans une liste", keys: ["K"],              label: "Précédent" },
  { group: "Dans une liste", keys: ["Flèches"],        label: "Monter ou descendre, dans Recherche et l'Historique" },
  { group: "Dans une liste", keys: ["O"],              label: "Ouvrir l'article, l'annonce ou la page de l'outil" },
  { group: "Dans une liste", keys: ["M"],              label: "Marquer lu ou non lu, dans la Veille" },
  { group: "Dans une liste", keys: ["G"],              label: "Garder l'article, dans la Veille" },
  { group: "Dans une liste", keys: ["E"],              label: "Archiver l'article, dans la Veille" },
  { group: "Dans une liste", keys: ["X"],              label: "Pas pour moi, dans Jobs" },
  { group: "Dans une liste", keys: ["P"],              label: "Épingler le jour, dans l'Historique" },
  { group: "Revue", keys: ["J"],                       label: "Passer, ou suivant si l'article est déjà décidé (ou flèche droite)" },
  { group: "Revue", keys: ["K"],                       label: "Revenir au précédent (ou flèche gauche)" },
  { group: "Revue", keys: ["G"],                       label: "Garder, ou retirer un article gardé" },
  { group: "Revue", keys: ["I"],                       label: "En faire une idée" },
  { group: "Revue", keys: ["O"],                       label: "Ouvrir l'article" },
  { group: "Carnet d'idées", keys: ["P"],              label: "Ranger par étape" },
  { group: "Carnet d'idées", keys: ["G"],              label: "Ranger par date" },
  { group: "Carnet d'idées", keys: ["#libellé"],       label: "Ranger l'idée pendant la saisie" },
  { group: "Mes jeux, Classer", keys: ["1-4"],         label: "Répondre Envie, En cours, Fini ou Lâché" },
  { group: "Mes jeux, Classer", keys: ["Flèches"],     label: "Passer le jeu, ou revenir au précédent" },
  { group: "Fenêtre d'une idée", keys: ["Ctrl", "Entrée"], label: "Enregistrer" },
  { group: "Fenêtre d'une idée", keys: ["Tab"],        label: "Valider le libellé en cours" },
];

// ── Adresse ───────────────────────────────────────────────────────────
// Un id absent de la navigation (ancien favori, faute de frappe, onglet
// retiré, reste d'une connexion) ramène au Brief.
const isKnownPanel = (id) => !!(id && window.cockpitNav && window.cockpitNav.findNavItem(id));

// Sans entrée d'historique : revenir en arrière ne doit pas y retomber.
function resetUnknownHash() {
  window.history.replaceState(window.history.state, "", "#brief");
}
// Un lien peut mener à un endroit précis d'un onglet : il laisse l'une de ces
// clés, que l'onglet lit et efface en s'affichant.
const AIMS = ["creator-focus", "jobs-focus", "mediatheque-focus", "signals-focus-name", "wiki-open-entry", "ideas-open-entry", "cockpit:history:open", "sante-open", "jarvis-lab-open", "veille-prefill-query"];
const isAimed = () => { try { return AIMS.some((key) => localStorage.getItem(key)); } catch { return false; } };
// L'onglet que désigne l'adresse, ou null. Ce qui suit la barre (« #wiki/fiche »),
// il le lit lui-même : une adresse n'est pas un lien, elle ne laisse pas de clé.
function panelFromHash() {
  const [panel] = window.location.hash.slice(1).trim().split("/");
  if (!panel) return null;
  if (!isKnownPanel(panel)) { resetUnknownHash(); return "brief"; }
  return panel;
}

function App() {
  const data = window.COCKPIT_DATA;
  const loader = window.cockpitDataLoader;
  const [activePanel, setActivePanel] = useState(() => panelFromHash() || "brief");
  // État des données par onglet : "loading", "ready" ou { error } ; absent, pas
  // encore demandé. Un onglet préparé par bootstrap.js est prêt d'emblée.
  const [panelStatus, setPanelStatus] = useState(() => (window.__cockpitInitialPanelReady ? { [window.__cockpitInitialPanelReady]: "ready" } : {}));
  // Dans la clé de l'onglet : le changer le remonte sur ses nouvelles données.
  const [dataVersion, setDataVersion] = useState(0);
  const [retryTick, setRetryTick] = useState(0);
  const [navOpen, setNavOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [palette, setPalette] = useState({ open: false, mode: "search" });   // mode "idea" : saisie d'une idée
  // Les quatre onglets les plus ouverts sur cet appareil, calculés une fois :
  // recalculés à chaque navigation, ils changeraient de place sous le pouce.
  const favorites = useMemo(() => {
    const nav = window.cockpitNav;
    try { return nav.barOrder(nav.topPanels(nav.openCounts(), { n: 4 })); } catch { return nav.DEFAULT_FAVORITES.slice(); }
  }, []);
  const today = Shell.useToday(data, activePanel);
  Shell.useDevice();

  // ── Aller à un onglet ───────────────────────────────────────────────
  // `via` dit d'où vient le geste, pour la mesure : "sidebar", "barre",
  // "palette", "raccourci", sinon "lien" (un bouton d'onglet appelle
  // onNavigate(id) seul). `opts.wikiSlug` ouvre une fiche du wiki.
  const cameFrom = useRef(null);
  const aimed = useRef(false);   // l'onglet s'ouvre à l'endroit qu'un lien a nommé
  // Où l'on en était dans chaque onglet : le geste retour y ramène.
  const marks = useRef({});
  const leave = () => { marks.current[activePanel] = UI.scroller() && UI.bookmark(); };
  const place = useRef(null);   // rendue par un geste retour, tant qu'on n'a rien touché
  useLayoutEffect(() => {
    const el = UI.scroller(), back = marks.current[activePanel];
    place.current = null;
    if (!el || cameFrom.current !== "historique") return;
    place.current = back;
    // À l'image suivante, avant qu'elle soit peinte. Plus tôt, la page n'a pas toute sa
    // hauteur : un tracé mesure sa place avant de se dessiner, et une lecture déjà faite
    // s'affiche juste après ce rendu.
    const frame = requestAnimationFrame(() => { if (back) back(); else el.scrollTop = 0; });
    return () => cancelAnimationFrame(frame);
  }, [activePanel]);
  // Remonté peu après par une relecture, l'onglet repartirait du haut : la place est rendue de nouveau.
  useLayoutEffect(() => {
    const back = place.current;
    if (!back) return;
    const frame = requestAnimationFrame(() => back());
    return () => cancelAnimationFrame(frame);
  }, [dataVersion]);
  const handleNavigate = (id, via, opts) => {
    const target = isKnownPanel(id) ? id : "brief";
    cameFrom.current = typeof via === "string" ? via : "lien";
    if (target === "wiki" && opts && opts.wikiSlug) {
      try { localStorage.setItem("wiki-open-entry", opts.wikiSlug); } catch {}   // lue par le Wiki à son montage
      if (activePanel === "wiki") setDataVersion((v) => v + 1);   // déjà ouvert : il est remonté
    }
    if (target !== activePanel) { leave(); aimed.current = isAimed(); }
    setActivePanel(target);
    setNavOpen(false);
    // Retoucher l'onglet ouvert remonte en douceur, sans toucher à l'adresse :
    // elle désigne peut-être une fiche. En changer repart d'en haut.
    UI.toTop(target === activePanel);
    if (target === activePanel) return;
    // Depuis une fenêtre, l'onglet prend la place de son étape d'historique : le
    // geste retour ramène à l'onglet d'avant, pas à une fenêtre fermée.
    if (window.history.state && window.history.state.sheet) window.location.replace("#" + target);
    else window.location.hash = target;
  };

  // Retour, avance, ou adresse modifiée à la main.
  useEffect(() => {
    const onHash = () => {
      const panel = panelFromHash() || "brief";   // l'icône installée ouvre « ./ », sans # : c'est le Brief
      if (panel === activePanel) return;
      leave();
      aimed.current = isAimed();
      cameFrom.current = "historique";
      setActivePanel(panel);
    };
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, [activePanel]);

  // ── Onglet ouvert : titre, focus, mesure ────────────────────────────
  // L'écran d'arrivée compte aussi (entry "landing") : mesurée au clic, la page
  // la plus ouverte du cockpit n'apparaissait jamais.
  const arrived = useRef(false);
  useEffect(() => {
    const landing = !arrived.current, item = window.cockpitNav.findNavItem(activePanel);
    arrived.current = true;
    document.title = item && activePanel !== "brief" ? item.label + ", Jarvis" : "Jarvis";
    // Au clavier, Espace et Page suivante défilent l'élément qui a le focus :
    // c'est la page, pas le bouton de navigation qu'on vient d'activer.
    const main = document.getElementById("main-content");
    if (main && !document.querySelector("dialog[open]")) main.focus({ preventScroll: true });
    const payload = { section: activePanel, entry: landing ? "landing" : "nav" };
    if (!landing) payload.via = cameFrom.current || "autre";
    if (landing && window.__cockpitRestoredPanel === activePanel) payload.restored = true;   // dernier onglet, rouvert par bootstrap.js
    cameFrom.current = null;
    UI.track("section_opened", payload);
    window.cockpitNav.noteOpen(activePanel);
    window.cockpitNav.rememberPanel(activePanel);
  }, [activePanel]);

  // Les liens, où qu'ils soient dans la page : les sortants se mesurent. Celui d'une
  // fiche du wiki (info-bulle d'un terme) passe par ici : suivie par l'adresse, elle
  // passerait pour un geste retour, et la liste resterait filtrée comme on l'a laissée.
  useEffect(() => {
    const onClick = (e) => {
      const a = e.target.closest && e.target.closest("a[href]"), href = a ? a.getAttribute("href") : "";
      if (a && a.target === "_blank") UI.track("link_clicked", { url: a.href.substring(0, 200), section: activePanel });
      if (!href.startsWith("#wiki/") || e.defaultPrevented || e.ctrlKey || e.metaKey || e.shiftKey) return;
      e.preventDefault();
      handleNavigate("wiki", "lien", { wikiSlug: decodeURIComponent(href.slice(6)) });
    };
    document.addEventListener("click", onClick);
    return () => document.removeEventListener("click", onClick);
  }, [activePanel]);

  // ── Données de l'onglet ─────────────────────────────────────────────
  // La première fois, il attend ses tables. Ensuite il s'affiche tout de suite,
  // et n'est remonté que si l'une d'elles a changé entre-temps. Déjà sous les
  // doigts (fiche ouverte, saisie en cours), ou ouvert à un endroit précis, il
  // garde sa place : il est seulement redessiné avec les nouvelles lignes.
  const isLazy = loader.TIER2_PANELS.has(activePanel);
  const touched = useRef(false);
  const [, redraw] = useReducer((n) => n + 1, 0);
  useEffect(() => {
    const onTouch = () => { touched.current = true; place.current = null; };
    const kinds = ["pointerdown", "keydown", "wheel"], how = { capture: true, passive: true };
    kinds.forEach((k) => window.addEventListener(k, onTouch, how));
    return () => kinds.forEach((k) => window.removeEventListener(k, onTouch, how));
  }, []);
  useEffect(() => {
    if (!isLazy) return;
    let gone = false;
    touched.current = aimed.current;
    aimed.current = false;
    const mark = (state) => setPanelStatus((all) => (all[activePanel] === state ? all : { ...all, [activePanel]: state }));
    const shown = panelStatus[activePanel] === "ready";
    if (!shown) mark("loading");
    const seen = loader.editionOf(activePanel);   // une relecture finie ailleurs a pu changer ses lignes
    loader.loadPanel(activePanel).then((edition) => {
      if (gone) return;
      mark("ready");
      if (edition !== seen) { if (touched.current) redraw(); else setDataVersion((v) => v + 1); }
    }, (error) => {
      console.error("[loadPanel]", activePanel, error);
      if (gone) return;
      // Déjà à l'écran, il garde ses dernières lignes et la saisie en cours.
      if (shown) UI.toast("Pas de nouvelle lecture : la base n'a pas répondu.", { kind: "error" });
      else mark({ error });
    });
    return () => { gone = true; };
  }, [activePanel, retryTick]);

  // Réessayer relit tout : une table en panne peut en cacher une autre. Les
  // onglets déjà vus attendent de nouveau leurs tables.
  const retry = () => {
    loader.invalidateCache();
    setPanelStatus({ [activePanel]: "loading" });
    setRetryTick((t) => t + 1);
  };
  // Une idée vient d'être notée depuis la palette.
  const refreshIdeas = () => {
    loader.invalidateCache("ideas");
    if (activePanel === "ideas") setRetryTick((t) => t + 1);
  };

  // ── Clavier ─────────────────────────────────────────────────────────
  const openPalette = (mode) => setPalette({ open: true, mode });
  // Alt+N ouvre le Carnet et y place le curseur, une fois qu'il est monté.
  const captureIdea = () => {
    const focus = () => { if (window.__ideasFocusCapture) window.__ideasFocusCapture(); };
    if (activePanel === "ideas") { focus(); return; }
    handleNavigate("ideas", "raccourci");
    let tries = 0;
    const wait = () => { if (window.__ideasFocusCapture || tries++ >= 40) focus(); else setTimeout(wait, 100); };
    setTimeout(wait, 50);
  };
  // Un seul écouteur, posé une fois ; il lit les gestes du rendu en cours. AltGr
  // vaut Ctrl+Alt sous Windows : il tape # { [ en AZERTY et n'est pas un raccourci.
  const keys = useRef(null);
  keys.current = (e) => {
    const t = e.target, mod = e.ctrlKey || e.metaKey, key = (e.key || "").toLowerCase();
    const typing = /^(input|textarea|select)$/i.test((t && t.tagName) || "") || !!(t && t.isContentEditable);
    const is = (letter) => e.code === "Key" + letter.toUpperCase() || key === letter;
    const digit = mod && !e.altKey ? window.cockpitNav.digitFromCode(e.code) : null;   // touche physique : AZERTY compris
    let run = null;
    if (document.querySelector("dialog.ck-dialog[open]")) return;   // une question attend sa réponse
    if (mod && !e.altKey && !e.shiftKey && is("k")) run = () => openPalette("search");   // même depuis un champ
    else if (typing) return;
    else if (mod && !e.altKey && !e.shiftKey && is("b")) run = window.__cockpitToggleSidebar;
    else if (digit && digit <= QUICK_PANELS.length) run = () => handleNavigate(QUICK_PANELS[digit - 1], "raccourci");
    else if (e.altKey && !mod && is("n")) run = !e.shiftKey ? captureIdea : activePanel === "ideas" && window.__ideasOpenCreate ? window.__ideasOpenCreate : () => openPalette("idea");
    else if (e.key === "?" && !mod && !e.altKey) run = () => setShortcutsOpen((v) => !v);
    if (run) { e.preventDefault(); run(); }
  };
  useEffect(() => {
    const onKey = (e) => keys.current(e);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // ── Rendu ───────────────────────────────────────────────────────────
  const item = window.cockpitNav.findNavItem(activePanel), title = item ? item.label : activePanel;
  const status = panelStatus[activePanel];
  let content;
  if (isLazy && status && status.error) {
    content = <Shell.PanelFailure title={title} detail={status.error} onRetry={retry}
      heading="La base n'a pas répondu" message="Cet onglet n'a pas pu être lu. Vérifie ta connexion, puis réessaie." />;
  } else if (isLazy && status !== "ready") {
    content = <Shell.PanelLoading title={title} />;
  } else if (!isLazy && data.offline && !["jarvis-lab", "sante", "atlas"].includes(activePanel)) {
    // Rien n'a pu être lu au démarrage : un Brief vide passerait pour une journée
    // calme. Les guides du Lab, Santé et Atlas ont leur propre écran pour ce jour-là.
    content = <Shell.PanelFailure title={title} onRetry={() => window.location.reload()}
      heading="La base n'a pas répondu" message="Rien n'a pu être lu. Vérifie ta connexion, puis réessaie." />;
  } else {
    content = <PanelContent key={activePanel + ":" + dataVersion} id={activePanel} data={data} onNavigate={handleNavigate} />;
  }
  // Sous l'en-tête de l'onglet (UI.Head) : ce qui n'a pas pu être lu, puis ses
  // sources en panne. Le Brief et Santé les montrent déjà en détail.
  const strip = activePanel === "brief" || activePanel === "sante" ? null
    : (said) => <>
      <Shell.UnreadNotice what={loader.unread(activePanel)} onRetry={retry} />
      <Shell.HealthStrip panelId={activePanel} rows={data.pipeline_health} said={said} onNavigate={handleNavigate} />
    </>;
  const nav = { nav: data.nav, activeId: activePanel, alerts: today.alerts, onSelect: handleNavigate, onSearch: () => openPalette("search") };

  return (
    <div className="app">
      <a href="#main-content" className="skip-link" onClick={(e) => { e.preventDefault(); document.getElementById("main-content").focus(); }}>Aller au contenu principal</a>
      <Shell.AppNav {...nav} favorites={favorites} onMore={() => setNavOpen(true)} moreOpen={navOpen} onHelp={() => setShortcutsOpen(true)} />
      <main className="main" id="main-content" tabIndex="-1" aria-label={title}>
        <div className="main-cap" aria-hidden="true" />
        <UI.HeadSlot.Provider value={strip}>
          <Shell.PanelBoundary panelId={activePanel} title={title}>{content}</Shell.PanelBoundary>
        </UI.HeadSlot.Provider>
      </main>
      <Shell.NavSheet {...nav} open={navOpen} onClose={() => setNavOpen(false)} />
      <Shell.ShortcutsSheet open={shortcutsOpen} onClose={() => setShortcutsOpen(false)} shortcuts={KEYBOARD_SHORTCUTS} />
      <CommandPalette {...palette} onClose={() => setPalette((p) => ({ ...p, open: false }))} activePanel={activePanel}
        onNavigate={(id, opts) => { handleNavigate(id, "palette", opts); setPalette((p) => ({ ...p, open: false })); }} onIdeaCreated={refreshIdeas} />
    </div>
  );
}

// Appelé par cockpit/lib/bootstrap.js, une fois la session et le démarrage lus.
let __cockpitRoot = null;
window.__cockpitMount = () => {
  if (!__cockpitRoot) __cockpitRoot = ReactDOM.createRoot(document.getElementById("root"));
  __cockpitRoot.render(<App />);
};
