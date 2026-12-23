// cockpit/lib/theme.js
// Thème jour ou nuit, posé AVANT le premier affichage (script bloquant, en tête
// de page) : pas d'éclair clair en pleine nuit, et iOS lit la bonne couleur de
// fond pour la colonne de l'heure (il ne la relit qu'au lancement).
//
// Les couleurs elles-mêmes sont dans cockpit/tokens.css, par [data-theme].
// Seule la couleur de fond est répétée ici, pour <meta name="theme-color"> ;
// tests/test_theme.mjs vérifie qu'elle reste identique à --bg.
//
// Réglage : "auto" (par défaut), "jour" ou "nuit". En automatique, la nuit
// suit le mode sombre de l'appareil, et tombe de toute façon de 22 h à 6 h.
(function (root) {
  "use strict";
  const KEY = "cockpit-theme";
  const EXPLICIT_KEY = "cockpit-theme-explicit";
  const BACKGROUNDS = { jour: "#7db6ac", nuit: "#1b4740" };
  // Noms d'avant la refonte de décembre 2026, encore présents sur les appareils.
  const LEGACY = { dawn: "jour", atlas: "jour", obsidian: "nuit" };

  const normalize = (id) => (BACKGROUNDS[id] ? id : LEGACY[id] || null);
  const isNightHour = (date) => date.getHours() >= 22 || date.getHours() < 6;
  const resolve = (choice, date, deviceIsDark) =>
    choice === "jour" || choice === "nuit" ? choice : (deviceIsDark || isNightHour(date) ? "nuit" : "jour");

  const api = { KEY, EXPLICIT_KEY, BACKGROUNDS, normalize, isNightHour, resolve };
  if (typeof module !== "undefined" && module.exports) { module.exports = api; return; }

  const doc = root.document;
  const dark = root.matchMedia ? root.matchMedia("(prefers-color-scheme: dark)") : null;
  const listeners = new Set();
  const read = (key) => { try { return root.localStorage.getItem(key); } catch (e) { return null; } };
  const write = (key, value) => {
    try { value === null ? root.localStorage.removeItem(key) : root.localStorage.setItem(key, value); } catch (e) {}
  };

  function choice() {
    return (read(EXPLICIT_KEY) === "1" && normalize(read(KEY))) || "auto";
  }
  function current() { return doc.documentElement.dataset.theme; }

  function apply() {
    const next = resolve(choice(), new Date(), !!(dark && dark.matches));
    if (next === current()) return;
    doc.documentElement.dataset.theme = next;
    // Deux balises (claire, sombre) pour le premier affichage ; ensuite le thème
    // choisi l'emporte sur le mode de l'appareil, donc les deux disent pareil.
    doc.querySelectorAll('meta[name="theme-color"]').forEach((meta) => meta.setAttribute("content", BACKGROUNDS[next]));
    listeners.forEach((fn) => { try { fn(next); } catch (e) {} });
  }
  function choose(value) {
    write(EXPLICIT_KEY, value === "auto" ? null : "1");
    write(KEY, value === "auto" ? null : value);
    apply();
    listeners.forEach((fn) => { try { fn(current()); } catch (e) {} });
  }

  apply();
  if (dark && dark.addEventListener) dark.addEventListener("change", apply);
  doc.addEventListener("visibilitychange", () => { if (!doc.hidden) apply(); });
  root.setInterval(apply, 60000);

  root.cockpitTheme = Object.assign(api, {
    choice, current, choose,
    subscribe: (fn) => { listeners.add(fn); return () => listeners.delete(fn); },
  });
})(typeof window !== "undefined" ? window : globalThis);
