// cockpit/lib/jsx-loader.js
// Compile les <script type="text/babel"> une seule fois par version de fichier.
//
// Sans lui, chaque ouverture téléchargeait Babel (3 Mo à analyser) et
// recompilait tout le JSX du site : 0,5 s sur un PC, plus de 2 s sur un
// processeur quatre fois plus lent. Ici, le code compilé est gardé sur
// l'appareil (Cache Storage), retrouvé par l'empreinte du SOURCE : un fichier
// modifié change d'empreinte et se recompile, un `?v=` oublié ne peut donc pas
// servir du vieux code. Babel n'est chargé que s'il reste quelque chose à
// compiler : à la première visite. Après une mise en ligne, les fichiers changés
// se compilent d'avance, hors de la page (prepare, appelé par version.js).
//
// Toujours pas d'étape de build : les pages déclarent leurs scripts JSX comme
// avant, dans l'ordre d'exécution. Les balises #babel-lib et #jsx-worker
// (type="text/plain") ne s'exécutent pas : elles portent l'adresse de Babel, son
// empreinte SRI, et l'adresse du compilateur d'avance.
//
// En cas de souci (file://, stockage refusé, source injoignable), on retombe
// sur le comportement d'origine : Babel compile lui-même les balises.
(function () {
  const STORE = "cockpit-jsx";            // épargné par sw.js à l'activation
  const KEY_BASE = "/__jsx/";
  const OPTIONS = { presets: ["react"], plugins: [] };   // = data-presets / data-plugins des balises
  const TAGS = 'script[type="text/babel"][src]';

  // cyrb53 sur deux graines : empreinte de contenu, pas de la cryptographie.
  function digest(str) {
    const one = (seed) => {
      let h1 = 0xdeadbeef ^ seed, h2 = 0x41c6ce57 ^ seed;
      for (let i = 0; i < str.length; i++) {
        const ch = str.charCodeAt(i);
        h1 = Math.imul(h1 ^ ch, 2654435761);
        h2 = Math.imul(h2 ^ ch, 1597334677);
      }
      h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
      h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
      return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
    };
    return one(0) + one(0x9e3779b9) + str.length.toString(36);
  }

  // Clé d'un fichier : la version de Babel en fait partie, une montée de
  // version recompile tout.
  const keyOf = (babelUrl, source) => KEY_BASE + digest(babelUrl + "\n" + source) + ".js";

  let babelReady = null;
  function loadBabel() {
    babelReady = babelReady || new Promise((resolve, reject) => {
      if (window.Babel) { resolve(window.Babel); return; }
      const ref = document.getElementById("babel-lib");
      if (!ref) { reject(new Error("balise #babel-lib absente")); return; }
      const s = document.createElement("script");
      s.src = ref.getAttribute("src");
      s.integrity = ref.getAttribute("integrity") || "";
      s.crossOrigin = "anonymous";
      s.onload = () => {
        // Babel s'abonne à DOMContentLoaded pour compiler les balises lui-même.
        try { window.Babel.disableScriptTags(); } catch (e) {}
        resolve(window.Babel);
      };
      s.onerror = () => reject(new Error("Babel injoignable"));
      document.head.appendChild(s);
    });
    return babelReady;
  }

  async function read(src) {
    const res = await fetch(src);
    if (!res.ok) throw new Error(src + " : HTTP " + res.status);
    return res.text();
  }
  const put = (store, key, code) => store.put(key, new Response(code, { headers: { "Content-Type": "text/javascript; charset=utf-8" } }));

  function execute(code, src) {
    const s = document.createElement("script");
    s.textContent = code + "\n//# sourceURL=" + src;
    document.body.appendChild(s);
    s.remove();
  }

  async function run() {
    const t0 = performance.now();
    const tags = [...document.querySelectorAll(TAGS)];
    const babelUrl = (document.getElementById("babel-lib") || { getAttribute: () => "" }).getAttribute("src") || "";
    const store = window.caches ? await caches.open(STORE).catch(() => null) : null;
    const used = new Set();
    let compiled = 0;

    // Lectures en parallèle, exécution strictement dans l'ordre des balises.
    const jobs = tags.map(async (tag) => {
      const src = tag.getAttribute("src"), source = await read(src), key = keyOf(babelUrl, source);
      used.add(key);
      const hit = store ? await store.match(key).catch(() => null) : null;
      if (hit) return { src, code: await hit.text() };
      const Babel = await loadBabel();
      const code = Babel.transform(source, { ...OPTIONS, filename: src }).code;
      compiled++;
      if (store) put(store, key, code).catch(() => {});
      return { src, code };
    });
    for (const job of jobs) {
      // Un fichier fautif n'empêche pas les autres de s'exécuter, comme avant :
      // la frontière d'erreur de l'onglet affiche alors son absence.
      try { const { src, code } = await job; execute(code, src); }
      catch (e) { console.error("[jsx-loader]", e); }
    }
    window.__jsxTiming = { ms: Math.round(performance.now() - t0), files: tags.length, compiled };

    // Ménage : au-delà de 90 fichiers (trois versions du site), les plus anciens
    // que cette page n'utilise pas. L'autre page d'entrée partage le stock.
    if (store && compiled) {
      try {
        const rest = (await store.keys()).filter((req) => !used.has(new URL(req.url).pathname));
        for (const req of rest.slice(0, Math.max(0, rest.length + used.size - 90))) await store.delete(req);
      } catch (e) {}
    }
  }

  async function fallback(reason) {
    console.warn("[jsx-loader] retour à la compilation directe :", reason && reason.message || reason);
    const Babel = await loadBabel();
    Babel.transformScriptTags();
  }

  // La page de la version qui vient de s'installer : ce qui y a changé se
  // compile maintenant, pour que son ouverture soit aussi rapide que les autres.
  async function prepare() {
    const page = new DOMParser().parseFromString(await read(location.pathname), "text/html");
    const babel = page.getElementById("babel-lib"), url = babel.getAttribute("src"), store = await caches.open(STORE);
    let worker = null;
    const compile = (src, source) => new Promise((resolve, reject) => {
      worker = worker || new Worker(page.getElementById("jsx-worker").getAttribute("src"));
      worker.onmessage = ({ data }) => (data.error ? reject(new Error(data.error)) : resolve(data.code));
      worker.onerror = () => reject(new Error("compilateur injoignable"));
      worker.postMessage({ babel: url, integrity: babel.getAttribute("integrity"), source, options: { ...OPTIONS, filename: src } });
    });
    try {
      for (const tag of page.querySelectorAll(TAGS)) {
        const src = tag.getAttribute("src"), source = await read(src), key = keyOf(url, source);
        if (!await store.match(key)) await put(store, key, await compile(src, source));
      }
    } finally { if (worker) worker.terminate(); }
  }

  const api = { digest, keyOf };
  if (typeof module !== "undefined" && module.exports) { module.exports = api; return; }
  window.cockpitJsx = { prepare };
  if (location.protocol === "file:") {
    document.addEventListener("DOMContentLoaded", () => { fallback("page ouverte en file://"); });
    return;
  }
  const start = () => { run().catch(fallback); };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start);
  else start();
})();
