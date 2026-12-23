// cockpit/lib/mobile-view.js
// Logique pure, sans DOM, testable sous node : téléphone ou PC (télémétrie), et
// ce que l'écran d'attente dit quand le démarrage se bloque.
// Double export : window.mobileView (navigateur) + module.exports (tests),
// meme patron que lib/sante-view.js et lib/games-view.js.
(function(){
  // Seuls les relevés d'usage lisent ce palier : la mise en page, elle, se
  // règle entièrement en CSS (cockpit/shell.css). Un écran tactile compte pour
  // un téléphone jusqu'à 1 024 px : un pliant ouvert en fait 951, et passait
  // pour un PC.
  const MOBILE_MAX_WIDTH = 760, TOUCH_MAX_WIDTH = 1024;

  // Repli volontaire sur "desktop" quand la largeur n'est pas mesurable.
  // Inventer du "mobile" sur une mesure absente gonflerait la sonde d'usage
  // qui decide de la suite du programme.
  function viewportKind(width, touch){
    if (typeof width !== "number" || !isFinite(width)) return "desktop";
    return width <= (touch ? TOUCH_MAX_WIDTH : MOBILE_MAX_WIDTH) ? "mobile" : "desktop";
  }

  // Libelles du delai de garde du loader. Ils sont lus par l'utilisateur sur
  // son telephone, ou aucun Web Inspector n'est joignable depuis Windows :
  // ils doivent dire quoi faire, pas nommer une fonction.
  const BOOT_STAGES = {
    libs:  "La page ne s'est pas chargée en entier. Vérifie la connexion, puis recharge.",
    auth:  "La connexion Google reste bloquée. Ferme l'application et rouvre-la depuis son icône.",
    tier1: "Les données n'arrivent pas : la base n'a pas répondu.",
    tier2: "Les données de cet onglet n'arrivent pas : la base n'a pas répondu. Recharge la page.",
    mount: "L'interface n'a pas fini de se préparer. Recharge la page.",
  };

  function bootStageLabel(stage){
    return BOOT_STAGES[stage] || "Le démarrage est bloqué à une étape inconnue. Recharge la page.";
  }

  const api = { MOBILE_MAX_WIDTH, TOUCH_MAX_WIDTH, viewportKind, BOOT_STAGES, bootStageLabel };
  if (typeof window !== "undefined") window.mobileView = Object.assign(window.mobileView || {}, api);
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})();
