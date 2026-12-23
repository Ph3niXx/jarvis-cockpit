// cockpit/lib/bootstrap.js
// Le démarrage de index.html, dans l'ordre : la session Google (l'écran de
// connexion attend), les tables du Brief (bootTier1), celles de l'onglet demandé,
// puis l'application, que app.jsx publie dans window.__cockpitMount.
//
// Si la base ne répond pas, l'application se monte quand même, sur des listes
// vides, et dit ce qui manque (data.failed, data.offline). Aucune donnée
// d'exemple n'existe pour le premier affichage.
(async function boot(){
  // L'écran d'attente (#cockpit-loader) est écrit dans la page : il s'affiche avant
  // que le premier script ne soit chargé.

  // Délai de garde (ADR-47) : sans lui, une panne de session ou de réseau laisserait
  // « Chargement du cockpit… » à l'écran, et rien ne la signalerait, puisque la
  // mesure d'usage exige une session. Huit secondes : assez pour un démarrage lent en
  // 4G, assez court pour qu'on ne referme pas l'application avant le message.
  let bootStage = "libs";
  let bootGuard = setTimeout(showStuck, 8000);
  function showStuck(){
    const l = document.getElementById("cockpit-loader");
    if (!l) return;
    // L'écran de connexion attend la personne, pas la machine : le délai repart.
    if (document.getElementById("login-overlay")) { bootGuard = setTimeout(showStuck, 8000); return; }
    // Des fichiers arrivent encore : le réseau est lent, rien n'est bloqué.
    const now = performance.now();
    if (now < 40000 && performance.getEntriesByType("resource").some((r) => now - r.responseEnd < 6000)) { bootGuard = setTimeout(showStuck, 2000); return; }
    const label = (window.mobileView && window.mobileView.bootStageLabel(bootStage))
      || "Le démarrage est bloqué. Recharge la page.";
    l.classList.add("is-stuck");
    l.innerHTML = '<div class="boot-box" role="alert"><p class="u-h2">Le cockpit ne démarre pas</p><p>' + label + '</p>'
      + '<button type="button" class="u-btn is-solid"><span class="u-btn-text">Recharger</span></button></div>';
    l.querySelector("button").onclick = () => location.reload();
  }

  function removeLoader(){
    clearTimeout(bootGuard);
    const l = document.getElementById("cockpit-loader");
    if (l) l.remove();
  }

  // Application installée : demander que ses données locales (articles lus,
  // notes, code déjà compilé) ne soient pas effacées par manque de place.
  // iOS l'accorde sans rien afficher.
  try {
    const installed = navigator.standalone === true || (window.matchMedia && window.matchMedia("(display-mode: standalone)").matches);
    if (installed && navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
  } catch (e) { /* sans effet sur le reste */ }

  // Application installée (écran d'accueil) ouverte sans adresse d'onglet :
  // on rouvre le dernier onglet utilisé sur cet appareil plutôt que le Brief.
  // L'adresse est réécrite AVANT le pré-chargement Tier 2 ci-dessous, qui
  // charge donc les données du bon onglet ; app.jsx la lit comme un lien
  // profond ordinaire. La règle (onglet connu, pas d'adresse, mode installé)
  // vit dans cockpit/nav.js::panelToRestore, testée sous node.
  function restoreLastPanel(){
    try {
      const cn = window.cockpitNav;
      if (!cn) return;
      const standalone = (window.matchMedia && window.matchMedia("(display-mode: standalone)").matches)
        || window.navigator.standalone === true;
      const id = cn.panelToRestore({ standalone, hash: window.location.hash, stored: cn.lastPanel() });
      if (!id) return;
      window.history.replaceState(window.history.state, "", "#" + id);
      window.__cockpitRestoredPanel = id;
    } catch (e) {
      console.warn("[bootstrap] reprise du dernier onglet", e);
    }
  }

  try {
    // Les bibliothèques sont chargées juste avant ce fichier. Sans elles, ni session ni
    // données : on le dit tout de suite.
    if (!window.sb || !window.cockpitAuth || !window.cockpitDataLoader) {
      console.error("[bootstrap] lib scripts missing");
      clearTimeout(bootGuard);
      showStuck();
      return;
    }

    bootStage = "auth";
    await window.cockpitAuth.waitForAuth();
    // Après l'authentification : un retour OAuth a pu porter un jeton dans
    // l'adresse, que supabase-js vient d'effacer.
    restoreLastPanel();

    bootStage = "tier1";
    // Les onglets les plus ouverts lisent leurs tables en même temps : elles ne
    // dépendent pas du démarrage, et la suite retrouve ces lectures.
    const initialPanel = (window.location.hash || "").replace(/^#/, "").trim();
    if (["creator", "jobs", "mediatheque"].includes(initialPanel)) window.cockpitDataLoader.loadPanel(initialPanel).catch(() => {});
    try {
      await window.cockpitDataLoader.bootTier1();
      window.cockpitDataLoader.hydrateGlobalsFromTier1();
    } catch (e) {
      console.error("[bootstrap] lecture de démarrage impossible", e);
      window.COCKPIT_DATA = { ...window.cockpitDataLoader.assembleTier1({}, ["tier1"]), offline: true };
    }

    // Un onglet demandé par l'adresse (#perf, #gaming…) attend ses
    // tables avant l'affichage, cinq secondes au plus : pas d'écran vide entre les
    // deux. Au-delà, l'application s'ouvre avec sa navigation, et l'onglet finit
    // la même lecture sur son écran « Chargement ». Si elle échoue, il le dit.
    try {
      const dl = window.cockpitDataLoader;
      if (initialPanel && dl?.TIER2_PANELS?.has(initialPanel)) {
        bootStage = "tier2";
        clearTimeout(bootGuard);
        bootGuard = setTimeout(showStuck, 8000);
        const read = await Promise.race([dl.loadPanel(initialPanel).then(() => true), new Promise((r) => setTimeout(r, 5000))]);
        // Lu par l'application à son premier rendu : elle n'attend plus rien.
        if (read) window.__cockpitInitialPanelReady = initialPanel;
      }
    } catch (e) {
      console.error("[bootstrap] lecture de l'onglet impossible", e);   // l'application le dira
    }
  } catch (e) {
    console.error("[bootstrap]", e);
  }

  // Les fichiers .jsx s'exécutent après celui-ci (lib/jsx-loader.js).
  bootStage = "mount";
  // Sans limite : passé huit secondes, le délai de garde a déjà dit que le
  // démarrage bloque et proposé de recharger ; s'il aboutit, l'écran s'efface.
  while (!window.__cockpitMount) await new Promise(r => setTimeout(r, 50));
  removeLoader();
  window.__cockpitMount();
})();
