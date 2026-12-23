// cockpit/lib/boot-mediatheque.js
// Le démarrage de mediatheque.html, la Médiathèque installée seule : la session, ses
// tables, puis l'onglet. Pas de bootTier1() : l'onglet ne lit rien de COCKPIT_DATA,
// seulement MEDIATHEQUE_DATA et la clé tmdb_api_key de PROFILE_DATA. Il se relit
// lui-même au retour au premier plan (panel-mediatheque.jsx).

// Une erreur pendant le rendu laisserait une page blanche. Comme Shell.PanelBoundary,
// mais sans JSX : ce script n'est pas compilé. Elle reste la même d'un essai à
// l'autre, seul l'onglet qu'elle enveloppe change de key : une erreur de rendu ne
// s'efface donc qu'en rechargeant la page.
class MdtErrorBoundary extends (window.React ? React.Component : Object) {   // React absent : boot() le dit
  constructor(props){ super(props); this.state = { err: null }; }
  static getDerivedStateFromError(err){ return { err }; }
  componentDidCatch(err, info){
    console.error("[MdtErrorBoundary]", err, info && info.componentStack);
  }
  render(){
    if (!this.state.err) return this.props.children;
    return mdtFailure("La médiathèque ne s'affiche pas", "Une erreur est survenue. Recharge la page pour réessayer.",
      { label: "Recharger", onClick: () => window.location.reload() });
  }
}

// Écran d'échec : les classes du kit (cockpit/ui.css), sans ses composants,
// pour rester affichable même si ui.jsx n'a pas pu se charger.
function mdtFailure(title, text, action){
  const h = React.createElement;
  return h("div", { className: "u-page", role: "alert" },
    h("div", { className: "u-band on-panel" },
      h("header", { className: "u-head" }, h("div", { className: "u-head-text" }, h("h1", { className: "u-title" }, title), h("p", { className: "u-meta" }, text))),
      h("button", { type: "button", className: "u-btn is-solid", onClick: action.onClick, disabled: !!action.busy }, action.label)));
}

// Écran affiché quand la base n'a pas répondu au chargement (réseau, session
// expirée, 5xx) : une collection vide passerait pour une bibliothèque perdue.
function MdtLoadError(props){
  return mdtFailure("La médiathèque ne se charge pas",
    "La base n'a pas répondu (connexion ou session expirée). Ta bibliothèque n'est pas perdue.",
    { label: props.busy ? "Nouvel essai en cours" : "Réessayer", onClick: props.onRetry, busy: props.busy });
}

(async function boot(){
  // L'écran d'attente (#mdt-loader) est écrit dans la page : il s'affiche avant
  // que le premier script ne soit chargé.

  // Le même délai de garde que dans bootstrap.js (ADR-47).
  let bootStage = "libs";
  let bootGuard = setTimeout(showStuck, 8000);
  function showStuck(){
    const l = document.getElementById("mdt-loader");
    if (!l) return;
    // L'écran de connexion attend la personne, pas la machine : le délai repart.
    if (document.getElementById("login-overlay")) { bootGuard = setTimeout(showStuck, 8000); return; }
    // Une base lente n'est pas une panne : la page s'ouvrira toute seule.
    const slow = bootStage === "tier2", label = slow ? "La médiathèque s'ouvrira dès qu'elle aura répondu."
      : (window.mobileView && window.mobileView.bootStageLabel(bootStage)) || "Le démarrage est bloqué. Recharge la page.";
    l.classList.add("is-stuck");
    l.innerHTML = '<div class="boot-box" role="alert"><p class="u-h2">' + (slow ? "La base met du temps à répondre" : "La médiathèque ne démarre pas") + '</p><p>' + label + '</p>'
      + '<button type="button" class="u-btn is-solid"><span class="u-btn-text">Recharger</span></button></div>';
    l.querySelector("button").onclick = () => location.reload();
  }

  const removeLoader = () => {
    clearTimeout(bootGuard);
    const l = document.getElementById("mdt-loader");
    if (l) l.remove();
  };

  // Application installée : demander que ses données locales (articles lus,
  // notes, code déjà compilé) ne soient pas effacées par manque de place.
  // iOS l'accorde sans rien afficher.
  try {
    const installed = navigator.standalone === true || (window.matchMedia && window.matchMedia("(display-mode: standalone)").matches);
    if (installed && navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
  } catch (e) { /* sans effet sur le reste */ }

  // Erreur du dernier chargement du panel (null = chargé). Le profil (la clé TMDB
  // de la recherche) est lu avec le reste, sans jamais bloquer.
  let loadError = null;
  let retrying = false;

  async function loadData(){
    loadError = await window.cockpitDataLoader.loadPanel("mediatheque")
      .then(() => null, (e) => { console.error("[boot-mdt] Tier 2", e); return e || new Error("loadPanel"); });
  }

  // Sous l'en-tête de l'onglet : ce qui n'a pas pu être lu (dans le cockpit,
  // c'est Shell.UnreadNotice).
  function unreadNotice(){
    const h = React.createElement, UI = window.UI, lost = window.cockpitDataLoader.unread("mediatheque");
    return lost.length ? h(UI.Notice, { tone: "warn", title: "Lecture incomplète", actions: h(UI.Btn, { size: "sm", icon: "refresh", onClick: retry }, "Réessayer") }, "Il manque " + lost.join(", ") + ".") : null;
  }

  // Rend, dans la même coque que le cockpit (.main est la zone qui défile), la
  // frontière d'erreur (stable) autour de l'onglet, ou de l'écran d'échec. La
  // key change à chaque montage : une nouvelle tentative repart d'un état neuf.
  function renderApp(){
    const h = React.createElement;
    window.__mdtRoot.render(
      h("div", { className: "app" },
        h("main", { id: "main-content", className: "main", tabIndex: -1 },
          h("div", { className: "main-cap", "aria-hidden": true }),
          h(window.UI.HeadSlot.Provider, { value: unreadNotice },
            h(MdtErrorBoundary, null, loadError
              ? h(MdtLoadError, { onRetry: retry, busy: retrying })
              : h(window.PanelMediatheque, { key: "r" + Date.now() })))))
    );
  }

  // Nouvelle tentative : cache vidé, relecture, puis montage.
  async function retry(){
    if (retrying) return;
    retrying = true;
    renderApp();
    try {
      const dl = window.cockpitDataLoader;
      dl.invalidateCache("media_");
      dl.invalidateCache("jp_");
      dl.invalidateCache("user_profile");
      await loadData();
    } finally {
      retrying = false;
      renderApp();
    }
  }

  try {
    if (!window.React || !window.ReactDOM || !window.sb || !window.cockpitAuth || !window.cockpitDataLoader) {
      console.error("[boot-mdt] scripts lib manquants");
      clearTimeout(bootGuard);
      showStuck();
      return;
    }
    bootStage = "auth";
    await window.cockpitAuth.waitForAuth();
    bootStage = "tier2";
    await loadData();
  } catch (e) {
    console.error("[boot-mdt]", e);
    loadError = loadError || e;
  }

  // Les fichiers .jsx s'exécutent après celui-ci. Sans limite, comme dans
  // bootstrap.js.
  bootStage = "mount";
  while (!window.PanelMediatheque) await new Promise((r) => setTimeout(r, 50));
  removeLoader();
  window.__mdtRoot = ReactDOM.createRoot(document.getElementById("root"));
  renderApp();

  // L'ouverture se compte ici : la page ne passe pas par la navigation du cockpit.
  // `entry` la distingue de l'onglet Médiathèque.
  const trackOpen = (entry) => {
    try { window.track && window.track("section_opened", { section: "mediatheque", entry }); } catch {}
  };
  trackOpen("pwa");

  // Revenir après plus de cinq minutes compte comme une ouverture. L'onglet relit
  // alors ses tables lui-même ; une page restée sur l'écran d'échec réessaie.
  const STALE_MS = 5 * 60 * 1000;
  let hiddenAt = null;
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") { hiddenAt = Date.now(); return; }
    if (hiddenAt && Date.now() - hiddenAt > STALE_MS) {
      hiddenAt = null;
      trackOpen("pwa-resume");
      if (loadError) retry().catch((e) => console.error("[boot-mdt] retry", e));
    }
  });
})();
