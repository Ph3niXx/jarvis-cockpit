// cockpit/lib/jsx-worker.js
// Babel hors de la page : cockpit/lib/jsx-loader.js lui confie les fichiers
// d'une nouvelle version, pour que l'écran ouvert ne se fige pas.
let ready = null;
self.onmessage = async ({ data: { babel, integrity, source, options } }) => {
  try {
    // importScripts ne vérifie pas l'empreinte (SRI) ; fetch, si.
    ready = ready || fetch(babel, { integrity, mode: "cors" }).then((r) => r.text()).then((code) => { (0, eval)(code); });
    await ready;
    self.postMessage({ code: self.Babel.transform(source, options).code });
  } catch (e) { self.postMessage({ error: String((e && e.message) || e) }); }
};
