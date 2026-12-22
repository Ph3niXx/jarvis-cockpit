// AI Cockpit service worker
// Cache-first for static shell (cockpit/* + CDN libs pinned by SRI),
// network-first for Supabase/API calls — so the app stays installable
// and fast offline while always preferring fresh data when online.
const CACHE = "cockpit-v169";

const STATIC = [
  "/jarvis-cockpit/",
  "/jarvis-cockpit/assets/icon-cockpit-180.png",
  "/jarvis-cockpit/assets/icon-mediatheque-180.png",
  "/jarvis-cockpit/cockpit/app.jsx?v=36",
  "/jarvis-cockpit/cockpit/command-palette.jsx?v=2",
  "/jarvis-cockpit/cockpit/components-mobile.jsx?v=3",
  "/jarvis-cockpit/cockpit/components-ticket.jsx?v=3",
  "/jarvis-cockpit/cockpit/data-anime.js?v=2",
  "/jarvis-cockpit/cockpit/data-apprentissage.js?v=2",
  "/jarvis-cockpit/cockpit/data-claude.js?v=1",
  "/jarvis-cockpit/cockpit/data-creator.js?v=2",
  "/jarvis-cockpit/cockpit/data-forme.js?v=2",
  "/jarvis-cockpit/cockpit/data-gaming-perso.js?v=4",
  "/jarvis-cockpit/cockpit/data-gaming.js?v=2",
  "/jarvis-cockpit/cockpit/data-history.js?v=4",
  "/jarvis-cockpit/cockpit/data-ideas.js?v=2",
  "/jarvis-cockpit/cockpit/data-mediatheque.js?v=1",
  "/jarvis-cockpit/cockpit/data-news.js?v=3",
  "/jarvis-cockpit/cockpit/data-profile.js?v=4",
  "/jarvis-cockpit/cockpit/data-signals.js?v=3",
  "/jarvis-cockpit/cockpit/data-sport.js?v=2",
  "/jarvis-cockpit/cockpit/data-stacks.js?v=2",
  "/jarvis-cockpit/cockpit/data-veille.js?v=2",
  "/jarvis-cockpit/cockpit/data-wiki.js?v=2",
  "/jarvis-cockpit/cockpit/data.js?v=2",
  "/jarvis-cockpit/cockpit/home.jsx?v=14",
  "/jarvis-cockpit/cockpit/icons.jsx?v=4",
  "/jarvis-cockpit/cockpit/lib/anilist.js?v=3",
  "/jarvis-cockpit/cockpit/lib/auth.js?v=3",
  "/jarvis-cockpit/cockpit/lib/boot-mediatheque.js?v=5",
  "/jarvis-cockpit/cockpit/lib/bootstrap.js?v=4",
  "/jarvis-cockpit/cockpit/lib/creator-view.js?v=3",
  "/jarvis-cockpit/cockpit/lib/data-loader.js?v=47",
  "/jarvis-cockpit/cockpit/lib/dialog.js?v=2",
  "/jarvis-cockpit/cockpit/lib/games-view.js?v=4",
  "/jarvis-cockpit/cockpit/lib/jobs-view.js?v=2",
  "/jarvis-cockpit/cockpit/lib/mediatheque-view.js?v=4",
  "/jarvis-cockpit/cockpit/lib/mobile-view.js?v=1",
  "/jarvis-cockpit/cockpit/lib/sante-view.js?v=2",
  "/jarvis-cockpit/cockpit/lib/supabase.js?v=2",
  "/jarvis-cockpit/cockpit/lib/telemetry.js?v=2",
  "/jarvis-cockpit/cockpit/lib/tmdb.js?v=2",
  "/jarvis-cockpit/cockpit/lib/wiki-tooltip.js?v=3",
  "/jarvis-cockpit/cockpit/nav.js?v=4",
  "/jarvis-cockpit/cockpit/panel-atlas.jsx?v=3",
  "/jarvis-cockpit/cockpit/panel-creator.jsx?v=4",
  "/jarvis-cockpit/cockpit/panel-evening.jsx?v=2",
  "/jarvis-cockpit/cockpit/panel-forme.jsx?v=5",
  "/jarvis-cockpit/cockpit/panel-gaming.jsx?v=22",
  "/jarvis-cockpit/cockpit/panel-history.jsx?v=6",
  "/jarvis-cockpit/cockpit/panel-ideas.jsx?v=8",
  "/jarvis-cockpit/cockpit/panel-jarvis-lab.jsx?v=8",
  "/jarvis-cockpit/cockpit/panel-jobs-radar.jsx?v=8",
  "/jarvis-cockpit/cockpit/panel-mediatheque.jsx?v=14",
  "/jarvis-cockpit/cockpit/panel-profile.jsx?v=5",
  "/jarvis-cockpit/cockpit/panel-radar.jsx?v=6",
  "/jarvis-cockpit/cockpit/panel-review.jsx?v=1",
  "/jarvis-cockpit/cockpit/panel-sante.jsx?v=2",
  "/jarvis-cockpit/cockpit/panel-search.jsx?v=6",
  "/jarvis-cockpit/cockpit/panel-signals.jsx?v=10",
  "/jarvis-cockpit/cockpit/panel-stacks.jsx?v=4",
  "/jarvis-cockpit/cockpit/panel-top.jsx?v=1",
  "/jarvis-cockpit/cockpit/panel-veille-outils.jsx?v=4",
  "/jarvis-cockpit/cockpit/panel-veille.jsx?v=11",
  "/jarvis-cockpit/cockpit/panel-week.jsx?v=2",
  "/jarvis-cockpit/cockpit/panel-wiki.jsx?v=7",
  "/jarvis-cockpit/cockpit/sidebar.jsx?v=8",
  "/jarvis-cockpit/cockpit/styles-brief.css?v=1",
  "/jarvis-cockpit/cockpit/styles-creator.css?v=3",
  "/jarvis-cockpit/cockpit/styles-evening.css?v=2",
  "/jarvis-cockpit/cockpit/styles-forme.css?v=2",
  "/jarvis-cockpit/cockpit/styles-gaming.css?v=14",
  "/jarvis-cockpit/cockpit/styles-history.css?v=1",
  "/jarvis-cockpit/cockpit/styles-ideas.css?v=3",
  "/jarvis-cockpit/cockpit/styles-jarvis-lab.css?v=12",
  "/jarvis-cockpit/cockpit/styles-jobs-radar.css?v=8",
  "/jarvis-cockpit/cockpit/styles-mediatheque.css?v=10",
  "/jarvis-cockpit/cockpit/styles-mobile.css?v=6",
  "/jarvis-cockpit/cockpit/styles-profile.css?v=6",
  "/jarvis-cockpit/cockpit/styles-radar.css?v=5",
  "/jarvis-cockpit/cockpit/styles-sante.css?v=2",
  "/jarvis-cockpit/cockpit/styles-signals.css?v=5",
  "/jarvis-cockpit/cockpit/styles-stacks.css?v=6",
  "/jarvis-cockpit/cockpit/styles-veille-outils.css?v=5",
  "/jarvis-cockpit/cockpit/styles-wiki.css?v=8",
  "/jarvis-cockpit/cockpit/styles.css?v=36",
  "/jarvis-cockpit/cockpit/themes.js?v=2",
  "/jarvis-cockpit/index.html",
  "/jarvis-cockpit/manifest-mediatheque.json",
  "/jarvis-cockpit/manifest.json",
  "/jarvis-cockpit/mediatheque.html",
];

self.addEventListener("install", (e) => {
  e.waitUntil(
    // cache: "reload" : on précache la version servie maintenant, pas une copie
    // encore dans le cache HTTP du navigateur (GitHub Pages : max-age 10 min).
    caches.open(CACHE).then((c) => c.addAll(STATIC.map((u) => new Request(u, { cache: "reload" }))).catch(() => {})).then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

// Données vivantes : jamais servies depuis le cache, jamais mises en cache.
// Supabase (tables, fonctions comme creator-refresh, authentification), API
// TMDB (recherche et fiches de la Médiathèque) et AniList. Jusqu'au
// 2026-11-24, une réponse TMDB restait figée dans le cache jusqu'au prochain
// changement de CACHE.
const LIVE_HOSTS = ["api.themoviedb.org", "graphql.anilist.co"];
function isLiveData(url) {
  return url.hostname === "supabase.co" || url.hostname.endsWith(".supabase.co") ||
    LIVE_HOSTS.includes(url.hostname);
}

self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  // Réseau seul : on ne répond pas, le navigateur fait l'appel normalement.
  // localhost : serveur de dev local, jamais mis en cache pour voir chaque modification.
  if (isLiveData(url) || url.hostname === "localhost") return;
  if (e.request.method !== "GET") return;
  // Une requête qui refuse le cache (Jarvis Lab lit les specs et les
  // diagrammes en no-store) part au réseau, sans passer par lui.
  if (e.request.cache === "no-store" || e.request.cache === "reload" || e.request.cache === "no-cache") return;
  // Static shell & fonts & CDN libs: cache-first, fall back to network.
  e.respondWith(
    caches.match(e.request).then((cached) => {
      if (cached) return cached;
      return fetch(e.request).then((resp) => {
        // Don't cache opaque redirects or non-OK responses.
        if (!resp || !resp.ok || resp.type === "opaque") return resp;
        const copy = resp.clone();
        caches.open(CACHE).then((c) => c.put(e.request, copy)).catch(() => {});
        return resp;
      }).catch(() => cached);
    })
  );
});
