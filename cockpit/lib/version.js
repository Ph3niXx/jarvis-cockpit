// cockpit/lib/version.js
// Service worker et nouvelles versions, pour les deux pages d'entrée.
// Une application installée reste ouverte des jours : sans ce fichier, une
// version publiée n'arrivait qu'au deuxième démarrage à froid. Ici, on la
// cherche au retour dans l'application (une fois par heure au plus), et on
// propose de la charger. Jamais d'office : une lecture ou une saisie est
// peut-être en cours.
(function () {
  const sw = navigator.serviceWorker;
  if (!sw || !location.protocol.startsWith("http")) return;
  let controlled = !!sw.controller, checked = Date.now();

  window.addEventListener("load", () => { sw.register("./sw.js").catch(() => {}); });

  // Le premier contrôleur est celui de l'installation, pas une mise à jour. La
  // nouvelle version se compile avant de s'annoncer ; si cela échoue, elle le
  // fera en s'ouvrant.
  sw.addEventListener("controllerchange", async () => {
    if (!controlled) { controlled = true; return; }
    try {
      // L'événement part avant la fin de l'activation : la page lue serait l'ancienne.
      const { active } = await sw.getRegistration();
      if (active.state !== "activated") await new Promise((resolve) => active.addEventListener("statechange", resolve, { once: true }));
      await window.cockpitJsx.prepare();
    } catch (e) { console.warn("[version] compilation d'avance :", e); }
    if (window.cockpitToast) window.cockpitToast("Une nouvelle version est prête", { duration: 15000, action: { label: "La charger", onClick: () => location.reload() } });
  });

  document.addEventListener("visibilitychange", () => {
    if (document.hidden || Date.now() - checked < 3600000) return;
    checked = Date.now();
    sw.getRegistration().then((r) => r && r.update()).catch(() => {});
  });
})();
