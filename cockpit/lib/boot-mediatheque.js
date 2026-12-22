// cockpit/lib/boot-mediatheque.js
// Point d'entree de mediatheque.html — l'equivalent de bootstrap.js pour la
// page mobile dediee, ampute de Tier 1.
//
// Ordre : auth → fetch Tier 2 → mount. On ne charge PAS bootTier1() : le panel
// ne lit rien de COCKPIT_DATA, seulement window.MEDIATHEQUE_DATA et la cle
// tmdb_api_key de PROFILE_DATA. Tier 1 couterait 11 requetes dont articles/30j
// et signal_tracking pour rien.
//
// Depuis le 2026-11-24, le rafraichissement au retour au premier plan vit DANS
// le panel (panel-mediatheque.jsx, meme comportement dans le cockpit et ici :
// jeton renouvele, cache media_/jp_ invalide, relecture). Cette page ne garde
// que le montage, la carte d'erreur de chargement et sa telemetrie d'ouverture.

// Frontiere d'erreur — sans elle, un throw pendant le rendu demonte toute la
// racine et laisse une page blanche, sans Web Inspector accessible depuis
// Windows pour diagnostiquer (bug deja vecu de cette forme, voir
// panel-mediatheque.jsx, avertissement Babel sur `sectionCards`). Calquee sur
// PanelErrorBoundary (app.jsx), en React.createElement pur : ce script est
// classique (pas Babel), pas de JSX disponible ici.
//
// Cette frontiere DOIT rester stable (jamais recreee) alors que l'element
// qu'elle enveloppe change de key a chaque nouvelle tentative de chargement.
// En restant stable, l'instance qui capte une erreur de rendu garde son
// state.err et ne tente plus de rendre this.props.children tant que la page
// n'a pas ete rechargee pour de vrai, ce que le bouton ci-dessous declenche.
class MdtErrorBoundary extends React.Component {
  constructor(props){ super(props); this.state = { err: null }; }
  static getDerivedStateFromError(err){ return { err }; }
  componentDidCatch(err, info){
    console.error("[MdtErrorBoundary]", err, info && info.componentStack);
  }
  render(){
    if (this.state.err) {
      return React.createElement(
        "div",
        { style: { padding: "80px 24px", maxWidth: 480, margin: "0 auto", fontFamily: "var(--font-body, Inter)", textAlign: "center" } },
        React.createElement(
          "h2",
          { style: { fontFamily: "var(--font-display, serif)", fontSize: 20, color: "var(--tx)", marginBottom: 12 } },
          "La médiathèque n'a pas pu s'afficher"
        ),
        React.createElement(
          "p",
          { style: { fontSize: 14, color: "var(--tx2)", marginBottom: 20 } },
          "Une erreur est survenue. Recharge la page pour réessayer."
        ),
        React.createElement(
          "button",
          { className: "btn btn--ghost", onClick: () => window.location.reload() },
          "Recharger"
        )
      );
    }
    return this.props.children;
  }
}

// Carte affichée quand la base n'a pas répondu au chargement (réseau, session
// expirée, 5xx). Avant le 2026-11-24, ce cas montait le panel sur des tableaux
// vides : « Commence ta collection », indiscernable d'une bibliothèque perdue.
function MdtLoadError(props){
  return React.createElement(
    "div",
    { role: "alert", style: { padding: "72px 24px", fontFamily: "var(--font-body, Inter)", textAlign: "center" } },
    React.createElement(
      "h2",
      { style: { fontFamily: "var(--font-display, serif)", fontSize: 20, color: "var(--tx)", margin: "0 0 12px" } },
      "La médiathèque n'a pas pu se charger"
    ),
    React.createElement(
      "p",
      { style: { fontSize: 14, color: "var(--tx2)", lineHeight: 1.6, margin: "0 0 20px" } },
      "La base n'a pas répondu (connexion ou session expirée). Ta bibliothèque n'est pas perdue."
    ),
    React.createElement(
      "button",
      { className: "btn btn--primary btn--sm", onClick: props.onRetry, disabled: !!props.busy },
      props.busy ? "Nouvel essai…" : "Réessayer"
    )
  );
}

(async function boot(){
  const loader = document.createElement("div");
  loader.id = "mdt-loader";
  loader.style.cssText = "position:fixed;inset:0;z-index:8000;display:flex;align-items:center;"
    + "justify-content:center;background:var(--bg,#F5EFE4);font-family:'Inter',system-ui,sans-serif;"
    + "color:#5E524A;font-size:13px;letter-spacing:.06em;text-transform:uppercase";
  loader.innerHTML = "<div>Chargement de la médiathèque…</div>";
  document.body.appendChild(loader);

  // Delai de garde — miroir de celui de bootstrap.js (ADR-47). Sans lui,
  // « Chargement de la médiathèque… » reste affiché indéfiniment sur une
  // panne d'auth ou de réseau : c'est exactement le silence qui rendait
  // « PWA non utilisée » et « PWA cassée » indiscernables pendant trois
  // semaines, et cette PWA est la surface qui a motivé ADR-47.
  //
  // 8 s : meme valeur que bootstrap.js, meme raisonnement (assez large pour
  // ne pas alarmer sur un demarrage lent en 4G, assez court pour qu'on ne
  // referme pas l'app avant de voir le message).
  let bootStage = "libs";
  const bootGuard = setTimeout(() => {
    const l = document.getElementById("mdt-loader");
    if (!l) return;
    const label = (window.mobileView && window.mobileView.bootStageLabel(bootStage))
      || "Le demarrage est bloque. Recharge la page.";
    l.innerHTML =
      '<div style="max-width:320px;padding:0 24px;text-align:center;line-height:1.6;'
      + 'text-transform:none;letter-spacing:0;font-size:14px">'
      + '<div style="font-weight:600;margin-bottom:10px">La médiathèque ne démarre pas</div>'
      + '<div style="color:#8A7B6E">' + label + '</div></div>';
  }, 8000);

  const removeLoader = () => {
    clearTimeout(bootGuard);
    const l = document.getElementById("mdt-loader");
    if (l) l.remove();
  };

  // Erreur du dernier chargement du panel (null = chargé). Le profil, lui,
  // reste facultatif : sans clé TMDB, la recherche n'interroge qu'AniList.
  let loadError = null;
  let retrying = false;

  async function loadData(){
    const dl = window.cockpitDataLoader;
    const [panelError, profileRows] = await Promise.all([
      dl.loadPanel("mediatheque").then(() => null, (e) => { console.error("[boot-mdt] Tier 2", e); return e || new Error("loadPanel"); }),
      dl.loadUserProfile().catch((e) => { console.error("[boot-mdt] profil", e); return []; }),
    ]);
    loadError = panelError;
    // transformProfile() est exportee par data-loader.js : meme fonction que
    // celle utilisee par hydrateGlobalsFromTier1() pour ce champ, source
    // unique (pas de copie a maintenir en phase). On n'appelle pas
    // hydrateGlobalsFromTier1() elle-meme : elle attend un __COCKPIT_RAW
    // complet (radarRows, signals…) construit par bootTier1(), qu'on ne fait
    // pas tourner ici. Le panel ne lit que _values.tmdb_api_key, jamais _raw
    // ni identity.
    if (window.PROFILE_DATA && profileRows && profileRows.length) {
      window.PROFILE_DATA._values = dl.transformProfile(profileRows);
    }
  }

  // Rend la frontiere d'erreur (stable) autour du panel, ou de la carte
  // d'erreur de chargement. La key du panel change a chaque montage : une
  // nouvelle tentative repart d'un etat neuf.
  function renderApp(){
    window.__mdtRoot.render(
      React.createElement(
        MdtErrorBoundary,
        null,
        loadError
          ? React.createElement(MdtLoadError, { onRetry: retry, busy: retrying })
          : React.createElement(window.PanelMediatheque, { key: "r" + Date.now() })
      )
    );
  }

  // Nouvelle tentative : jeton renouvele d'abord (au reveil d'un iPhone,
  // l'ancien a souvent expire), cache vide, relecture, puis montage.
  async function retry(){
    if (retrying) return;
    retrying = true;
    renderApp();
    try {
      try { if (window.sb && window.sb.freshHeaders) await window.sb.freshHeaders(); } catch (_) { /* on tente quand meme */ }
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
    if (!window.sb || !window.cockpitAuth || !window.cockpitDataLoader) {
      console.error("[boot-mdt] scripts lib manquants");
      removeLoader();
      document.getElementById("root").textContent = "Échec du chargement.";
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

  // Babel standalone compile les scripts type="text/babel" de facon asynchrone,
  // APRES les scripts classiques : window.PanelMediatheque n'existe pas encore.
  bootStage = "mount";
  let waited = 0;
  while (!window.PanelMediatheque && waited < 15000) {
    await new Promise((r) => setTimeout(r, 50));
    waited += 50;
  }
  removeLoader();
  if (!window.PanelMediatheque) {
    console.error("[boot-mdt] PanelMediatheque jamais enregistre");
    document.getElementById("root").textContent = "Échec du chargement.";
    return;
  }
  window.__mdtRoot = ReactDOM.createRoot(document.getElementById("root"));
  renderApp();

  // La PWA monte PanelMediatheque directement, sans passer par handleNavigate :
  // jusqu'ici elle n'emettait donc AUCUN `section_opened`, alors que c'est la
  // surface la plus utilisee du cockpit. `entry: "pwa"` la distingue des
  // ouvertures faites depuis l'onglet Mediatheque du cockpit complet.
  const trackOpen = (entry) => {
    try { window.track && window.track("section_opened", { section: "mediatheque", entry }); } catch {}
  };
  trackOpen("pwa");

  // Un retour au premier plan apres plus de 5 min est une reouverture du point
  // de vue de l'usage : sans ca, une PWA laissee ouverte une semaine ne
  // compterait qu'une seule ouverture. La relecture des donnees, elle, est faite
  // par le panel (meme seuil) ; une page restee sur la carte d'erreur retente.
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
