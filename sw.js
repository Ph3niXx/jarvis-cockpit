// Service worker du cockpit : l'application s'ouvre sans réseau.
// Fichiers du site et bibliothèques : servis depuis l'appareil. Données
// (Supabase, TMDB, AniList) : toujours demandées au réseau.
// CACHE, STATIC et LIBS sont écrits par scripts/sync-sw.mjs, jamais à la main :
// le nom du cache suit le contenu des fichiers.
const CACHE = "cockpit-6679fe41";

// Code JSX déjà compilé sur cet appareil (cockpit/lib/jsx-loader.js), retrouvé
// par l'empreinte du source : il survit aux changements de version.
const JSX_CACHE = "cockpit-jsx";

// Bibliothèques des pages (React, Supabase, Babel…). Leur adresse porte leur
// version : un contenu ne change jamais, et une mise à jour du cockpit n'a pas
// à les retélécharger.
const LIB_CACHE = "cockpit-lib";
const LIBS = {
  "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.112.3/dist/umd/supabase.min.js":
    "sha384-l8ah+VgaWtk1mvOe9VC+OirC6qHFF4yH7l7mKRidV9MSti3E9F463bMp6ZVN4kuC",
  "https://cdn.jsdelivr.net/npm/dompurify@3.2.3/dist/purify.min.js":
    "sha384-osZDKVu4ipZP703HmPOhWdyBajcFyjX2Psjk//TG1Rc0AdwEtuToaylrmcK3LdAl",
  "https://cdn.jsdelivr.net/npm/js-yaml@4.1.0/dist/js-yaml.min.js":
    "sha384-+pxiN6T7yvpryuJmE1gM9PX7yQit15auDb+ZwwvJOd/4be2Cie5/IuVXgQb/S9du",
  "https://cdn.jsdelivr.net/npm/marked@11.2.0/marked.min.js":
    "sha384-9Md4MlJk24bo2Ifubp0FbKhuES4/iAwyTGMeWpBG4RoHGTKygpEGEpOYhEQxbfa9",
  "https://unpkg.com/@babel/standalone@7.29.0/babel.min.js":
    "sha384-m08KidiNqLdpJqLq95G/LEi8Qvjl/xUYll3QILypMoQ65QorJ9Lvtp2RXYGBFj1y",
  "https://unpkg.com/react-dom@18.3.1/umd/react-dom.production.min.js":
    "sha384-gTGxhz21lVGYNMcdJOyq01Edg0jhn/c22nsx0kyqP0TxaV5WVdsSH1fSDUf5YJj1",
  "https://unpkg.com/react@18.3.1/umd/react.production.min.js":
    "sha384-DGyLxAyjq0f9SPpVevD6IgztCFlnMF6oW/XQGmfe+IsZ8TqEiDrcHkMLKI6fiB/Z",
};

const STATIC = [
  "/jarvis-cockpit/",
  "/jarvis-cockpit/assets/fonts/archivo-600-ext.woff2",
  "/jarvis-cockpit/assets/fonts/archivo-600.woff2",
  "/jarvis-cockpit/assets/fonts/b612-400-italic.woff2",
  "/jarvis-cockpit/assets/fonts/b612-400.woff2",
  "/jarvis-cockpit/assets/fonts/b612-700.woff2",
  "/jarvis-cockpit/assets/icon-cockpit-180.png",
  "/jarvis-cockpit/assets/icon-cockpit.svg",
  "/jarvis-cockpit/assets/icon-mediatheque-180.png",
  "/jarvis-cockpit/assets/icon-mediatheque.svg",
  "/jarvis-cockpit/assets/lancement-ferme-jour.png",
  "/jarvis-cockpit/assets/lancement-ferme-nuit.png",
  "/jarvis-cockpit/assets/lancement-ouvert-jour.png",
  "/jarvis-cockpit/assets/lancement-ouvert-nuit.png",
  "/jarvis-cockpit/cockpit/app.jsx?v=15c3e066",
  "/jarvis-cockpit/cockpit/command-palette.jsx?v=fae83037",
  "/jarvis-cockpit/cockpit/components-ticket.jsx?v=62b53419",
  "/jarvis-cockpit/cockpit/home.jsx?v=3e75c92d",
  "/jarvis-cockpit/cockpit/icons.jsx?v=1d297034",
  "/jarvis-cockpit/cockpit/lib/anilist.js?v=27bf6387",
  "/jarvis-cockpit/cockpit/lib/article-view.js?v=a08c4128",
  "/jarvis-cockpit/cockpit/lib/auth.js?v=c32ad0c1",
  "/jarvis-cockpit/cockpit/lib/boot-mediatheque.js?v=ca0f7dd4",
  "/jarvis-cockpit/cockpit/lib/bootstrap.js?v=0a805efc",
  "/jarvis-cockpit/cockpit/lib/brief-view.js?v=7745a8fc",
  "/jarvis-cockpit/cockpit/lib/creator-view.js?v=dae8ca47",
  "/jarvis-cockpit/cockpit/lib/data-loader.js?v=7709c426",
  "/jarvis-cockpit/cockpit/lib/dialog.js?v=18e6a998",
  "/jarvis-cockpit/cockpit/lib/games-view.js?v=705d6346",
  "/jarvis-cockpit/cockpit/lib/jobs-view.js?v=7ccee1a9",
  "/jarvis-cockpit/cockpit/lib/jsx-loader.js?v=81978aee",
  "/jarvis-cockpit/cockpit/lib/jsx-worker.js?v=f9e11e54",
  "/jarvis-cockpit/cockpit/lib/mediatheque-view.js?v=803fd35e",
  "/jarvis-cockpit/cockpit/lib/mobile-view.js?v=b64a7470",
  "/jarvis-cockpit/cockpit/lib/sante-view.js?v=64d24322",
  "/jarvis-cockpit/cockpit/lib/search-words.js?v=04b70288",
  "/jarvis-cockpit/cockpit/lib/signals-view.js?v=508a030e",
  "/jarvis-cockpit/cockpit/lib/supabase.js?v=575d0161",
  "/jarvis-cockpit/cockpit/lib/telemetry.js?v=d50fef34",
  "/jarvis-cockpit/cockpit/lib/theme.js?v=99942701",
  "/jarvis-cockpit/cockpit/lib/tmdb.js?v=fc7549ef",
  "/jarvis-cockpit/cockpit/lib/veille-view.js?v=5cfeb56f",
  "/jarvis-cockpit/cockpit/lib/version.js?v=d0c76839",
  "/jarvis-cockpit/cockpit/lib/wiki-tooltip.js?v=52c1bc1f",
  "/jarvis-cockpit/cockpit/nav.js?v=343279ec",
  "/jarvis-cockpit/cockpit/panel-atlas.jsx?v=75541614",
  "/jarvis-cockpit/cockpit/panel-creator.jsx?v=c9c36a57",
  "/jarvis-cockpit/cockpit/panel-evening.jsx?v=d3b371a6",
  "/jarvis-cockpit/cockpit/panel-forme.jsx?v=b82d64b6",
  "/jarvis-cockpit/cockpit/panel-gaming.jsx?v=45048334",
  "/jarvis-cockpit/cockpit/panel-history.jsx?v=875af44c",
  "/jarvis-cockpit/cockpit/panel-ideas.jsx?v=847450a5",
  "/jarvis-cockpit/cockpit/panel-jarvis-lab.jsx?v=57e3e720",
  "/jarvis-cockpit/cockpit/panel-jobs-radar.jsx?v=cd1bae14",
  "/jarvis-cockpit/cockpit/panel-mediatheque.jsx?v=468ffa39",
  "/jarvis-cockpit/cockpit/panel-profile.jsx?v=52dc3fac",
  "/jarvis-cockpit/cockpit/panel-radar.jsx?v=1bd7d91c",
  "/jarvis-cockpit/cockpit/panel-review.jsx?v=c8b4feb0",
  "/jarvis-cockpit/cockpit/panel-sante.jsx?v=f2938d8d",
  "/jarvis-cockpit/cockpit/panel-search.jsx?v=fbc12ba4",
  "/jarvis-cockpit/cockpit/panel-signals.jsx?v=17d2e915",
  "/jarvis-cockpit/cockpit/panel-stacks.jsx?v=25bdaa27",
  "/jarvis-cockpit/cockpit/panel-top.jsx?v=ff46c7bf",
  "/jarvis-cockpit/cockpit/panel-veille-outils.jsx?v=b59e9ad0",
  "/jarvis-cockpit/cockpit/panel-veille.jsx?v=1994846d",
  "/jarvis-cockpit/cockpit/panel-week.jsx?v=7f1d5926",
  "/jarvis-cockpit/cockpit/panel-wiki.jsx?v=87af2708",
  "/jarvis-cockpit/cockpit/shell.css?v=e6ae828a",
  "/jarvis-cockpit/cockpit/shell.jsx?v=bbc49372",
  "/jarvis-cockpit/cockpit/styles-brief.css?v=230db18e",
  "/jarvis-cockpit/cockpit/styles-creator.css?v=117fe897",
  "/jarvis-cockpit/cockpit/styles-evening.css?v=26a5b731",
  "/jarvis-cockpit/cockpit/styles-forme.css?v=65aa0fed",
  "/jarvis-cockpit/cockpit/styles-gaming.css?v=29ad0aee",
  "/jarvis-cockpit/cockpit/styles-history.css?v=bd6b366a",
  "/jarvis-cockpit/cockpit/styles-ideas.css?v=aa662c62",
  "/jarvis-cockpit/cockpit/styles-jarvis-lab.css?v=1a3fa4e9",
  "/jarvis-cockpit/cockpit/styles-jobs-radar.css?v=b3fab986",
  "/jarvis-cockpit/cockpit/styles-mediatheque.css?v=340f720f",
  "/jarvis-cockpit/cockpit/styles-palette.css?v=cad9e103",
  "/jarvis-cockpit/cockpit/styles-profile.css?v=7c41b17e",
  "/jarvis-cockpit/cockpit/styles-radar.css?v=bf7f09e8",
  "/jarvis-cockpit/cockpit/styles-review.css?v=67af26a2",
  "/jarvis-cockpit/cockpit/styles-sante.css?v=f8a794de",
  "/jarvis-cockpit/cockpit/styles-search.css?v=40f4fca7",
  "/jarvis-cockpit/cockpit/styles-signals.css?v=d7185b6e",
  "/jarvis-cockpit/cockpit/styles-stacks.css?v=6ac2d1f0",
  "/jarvis-cockpit/cockpit/styles-ticket.css?v=82aa2df9",
  "/jarvis-cockpit/cockpit/styles-top.css?v=6d7c2d59",
  "/jarvis-cockpit/cockpit/styles-veille-outils.css?v=154cb88a",
  "/jarvis-cockpit/cockpit/styles-veille.css?v=1694a3c3",
  "/jarvis-cockpit/cockpit/styles-week.css?v=ae3b8764",
  "/jarvis-cockpit/cockpit/styles-wiki.css?v=59e9e3af",
  "/jarvis-cockpit/cockpit/tokens.css?v=87adbff8",
  "/jarvis-cockpit/cockpit/ui.css?v=5c11821a",
  "/jarvis-cockpit/cockpit/ui.jsx?v=4299bcad",
  "/jarvis-cockpit/index.html",
  "/jarvis-cockpit/manifest-mediatheque.json",
  "/jarvis-cockpit/manifest.json",
  "/jarvis-cockpit/mediatheque.html",
];

// Un fichier à la fois. Absent du serveur (404), il est signalé et on continue.
// Connexion coupée ou serveur en panne : l'erreur remonte et l'installation
// échoue. La version en place reste alors entière, et le navigateur réessaie à
// la prochaine ouverture.
const keep = async (cache, url, init) => {
  const resp = await fetch(new Request(url, init));
  if (resp.ok) return cache.put(new Request(url), resp);
  if (resp.status !== 404) throw new Error(`${url} : HTTP ${resp.status}`);
  console.warn("[sw] non gardé :", url, resp.status);
};

// Déjà sur l'appareil, et son contenu est bien celui qu'annonce son adresse
// (`?v=`, même empreinte que scripts/sync-sw.mjs) : il se reprend sans réseau.
const reuse = async (cache, url) => {
  const wanted = (/\?v=([0-9a-f]{8})$/.exec(url) || [])[1], old = wanted && await caches.match(new Request(url));
  if (!old || !old.ok) return false;
  const sum = new Uint8Array(await crypto.subtle.digest("SHA-256", await old.clone().arrayBuffer()));
  if ([...sum.slice(0, 4)].map((b) => b.toString(16).padStart(2, "0")).join("") !== wanted) return false;
  await cache.put(new Request(url), old);
  return true;
};

// Juste après une mise en ligne, une page peut encore être servie dans sa
// version d'avant : elle appellerait des fichiers qui n'existent plus.
async function checkPages(cache) {
  for (const u of STATIC.filter((s) => /(\/|\.html)$/.test(s))) {
    const page = await cache.match(new Request(u)), html = page ? await page.text() : "";
    for (const [, ref] of html.matchAll(/(?:href|src)="(cockpit\/[^"]+)"/g)) {
      if (!STATIC.includes("/jarvis-cockpit/" + ref)) throw new Error(`${u} est d'une autre version : ${ref}`);
    }
  }
}

self.addEventListener("install", (e) => {
  e.waitUntil((async () => {
    const files = await caches.open(CACHE), libs = await caches.open(LIB_CACHE);
    const have = new Set((await libs.keys()).map((r) => r.url));
    await Promise.all([
      // no-store : la version servie maintenant, sans passer par le cache HTTP du
      // navigateur (GitHub Pages : max-age 10 min) ni l'écrire, sinon un retour en
      // arrière dans les dix minutes y retrouverait ces pages-ci.
      ...STATIC.map(async (u) => await reuse(files, u) || keep(files, u, { cache: "no-store" })),
      // Une bibliothèque déjà sur l'appareil se reprend sans la redemander.
      ...Object.keys(LIBS).filter((u) => !have.has(u)).map(async (u) => {
        const old = await caches.match(new Request(u));
        return old && old.ok ? libs.put(new Request(u), old) : keep(libs, u, { mode: "cors", integrity: LIBS[u] });
      }),
    ]);
    await checkPages(files);
    await self.skipWaiting();
  })());
});

self.addEventListener("activate", (e) => {
  e.waitUntil((async () => {
    const names = await caches.keys();
    for (const k of names) if (![CACHE, JSX_CACHE, LIB_CACHE].includes(k)) await caches.delete(k);
    const libs = await caches.open(LIB_CACHE);
    for (const r of await libs.keys()) if (!LIBS[r.url]) await libs.delete(r);
    await self.clients.claim();
    // Jusqu'à la v168, la page ouverte n'annonçait pas qu'une nouvelle version
    // était prête : elle y passe d'elle-même. Sans son ancre, sinon ce ne serait
    // qu'un saut dans la même page.
    if (names.some((k) => /^cockpit-v\d+$/.test(k))) {
      for (const w of await self.clients.matchAll({ type: "window" })) w.navigate(w.url.split(/[?#]/)[0]).catch(() => {});
    }
  })());
});

// Données vivantes : jamais servies depuis le cache, jamais mises en cache.
// Supabase (tables, fonctions comme creator-refresh, authentification), API
// TMDB (recherche et fiches de la Médiathèque) et AniList.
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
  // Une requête qui refuse le cache (Jarvis Lab lit ses documents en no-cache)
  // part au réseau, sans passer par lui. Pas la page elle-même : un
  // rechargement hors ligne donnerait un écran blanc.
  const page = e.request.mode === "navigate";
  if (!page && ["no-store", "reload", "no-cache"].includes(e.request.cache)) return;
  // Le reste : l'appareil d'abord, le réseau à défaut.
  e.respondWith((async () => {
    const kept = await caches.match(e.request);
    if (kept) return kept;
    try {
      const resp = await fetch(e.request);
      // Ni erreur, ni réponse opaque, ni retour de connexion (?code=…).
      if (resp.ok && resp.type !== "opaque" && !(page && url.search)) {
        const copy = resp.clone();
        e.waitUntil(caches.open(LIBS[e.request.url] ? LIB_CACHE : CACHE).then((c) => c.put(e.request, copy)).catch(() => {}));
      }
      return resp;
    } catch (err) {
      // Hors ligne, la page s'ouvre même appelée avec des paramètres.
      const shell = page && await caches.match(e.request, { ignoreSearch: true });
      if (shell) return shell;
      throw err;
    }
  })());
});
