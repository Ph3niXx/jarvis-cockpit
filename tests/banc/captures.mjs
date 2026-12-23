// tests/banc/captures.mjs
// Photographie chaque onglet sur chaque écran du système visuel et relève ce qu'un
// œil laisse passer : erreur en console, débordement, texte coupé ou superposé,
// contraste, cible trop petite. À la main, avant de publier (Node 22, Chrome).
//
//   node tests/banc/captures.mjs --sortie=../captures
//     --donnees=<dossier>       un fichier JSON par table (voir fausse-base.mjs) ; sans lui, la base est vide
//     --ecrans=pc,ext           défaut : pc,ext,int,intp ; ou une taille, « 1280x800 » (souris), « t320x700 » (doigt)
//     --onglets=brief,jobs      défaut : tous, et la page de la médiathèque
//     --theme=nuit              défaut : jour
//     --heure=2026-12-22T17:35  l'heure qu'il est dans la page
//     --panne  --panne=articles,jobs   la base ne répond pas, ou pas pour ces tables
//     --entiere                 toute la hauteur de l'onglet, et pas seulement ce qui tient à l'écran
//     --gestes                  puis appuyer sur tout et écrire dans tout (gestes.js) ; quelques minutes
//
// Rien ne sort du poste : la session est factice et chaque requête vers Supabase
// est servie par fausse-base.mjs. Ce dépôt est public : le banc refuse d'y lire
// ses données et d'y écrire ses captures.
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import vm from "node:vm";
import { spawn, spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { ecran, habillage } from "./ecrans.mjs";
import { reponse, tables } from "./fausse-base.mjs";

const ICI = path.dirname(fileURLToPath(import.meta.url)), DEPOT = path.resolve(ICI, "../..");
const options = Object.fromEntries(process.argv.slice(2).map((a) => { const [cle, ...reste] = a.replace(/^--/, "").split("="); return [cle, reste.length ? reste.join("=") : true]; }));
const liste = (v) => (typeof v === "string" ? v.split(",").filter(Boolean) : null);
const refuse = (raison) => { console.error(raison); process.exit(2); };

const CONNUES = ["sortie", "donnees", "ecrans", "onglets", "theme", "heure", "panne", "entiere", "gestes"];
for (const cle of Object.keys(options)) if (!CONNUES.includes(cle)) refuse(`option inconnue : --${cle} (${CONNUES.join(", ")})`);
const dehors = (dossier) => path.relative(DEPOT, path.resolve(dossier)).startsWith("..") || path.parse(path.resolve(dossier)).root !== path.parse(DEPOT).root;
if (typeof options.sortie !== "string" || !dehors(options.sortie)) refuse("--sortie=<dossier> attendu, hors du dépôt (il est public)");
if (options.donnees && !dehors(options.donnees)) refuse("--donnees : un dossier hors du dépôt (il est public)");
if (options.heure && !Number.isFinite(Date.parse(options.heure))) refuse("--heure : une date lisible, 2026-12-22T17:35");

const nav = { window: {} };
vm.runInNewContext(fs.readFileSync(path.join(DEPOT, "cockpit/nav.js"), "utf8"), nav);
const TOUS = [...nav.window.COCKPIT_NAV.flatMap((groupe) => groupe.items.map((onglet) => onglet.id)), "mediatheque.html"];
const onglets = liste(options.onglets) || TOUS, noms = liste(options.ecrans) || ["pc", "ext", "int", "intp"];
for (const id of onglets) if (!TOUS.includes(id)) refuse(`onglet inconnu : ${id} (${TOUS.join(", ")})`);
for (const nom of noms) if (!ecran(nom)) refuse(`écran inconnu : ${nom} (voir ecrans.mjs)`);

const base = tables(options.donnees), panne = options.panne === true || liste(options.panne);
const lues = fs.readFileSync(path.join(DEPOT, "docs/architecture/dependencies.yaml"), "utf8");
for (const table of panne === true ? [] : panne || []) if (!new RegExp(`\\b${table}\\b`).test(lues)) refuse(`table inconnue de docs/architecture/dependencies.yaml : ${table}`);
const dansLaPage = (fichier, ...valeurs) => `(${fs.readFileSync(path.join(ICI, fichier), "utf8").trim()})(${valeurs.map((v) => JSON.stringify(v)).join(", ")})`;
const attendre = (ms) => new Promise((r) => setTimeout(r, ms));

// ── Le site, servi comme GitHub Pages le sert ──
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".jsx": "text/jsx", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png", ".woff2": "font/woff2", ".webmanifest": "application/manifest+json" };
const SESSION = `
;(() => { const session = { access_token: "banc", token_type: "bearer", expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600, refresh_token: "banc", user: { id: "00000000-0000-4000-8000-000000000000", role: "authenticated", email: "banc@example.invalid", app_metadata: {}, user_metadata: {} } };
window.sb.client.auth.getSession = async () => ({ data: { session }, error: null }); })();`;
const serveur = http.createServer((demande, rep) => {
  const chemin = decodeURIComponent(new URL(demande.url, "http://banc").pathname).replace(/^\/jarvis-cockpit\/?/, "") || "index.html", fichier = path.join(DEPOT, chemin);
  const permis = !chemin.split("/").some((s) => s === ".." || s.startsWith(".")) && fs.existsSync(fichier) && fs.statSync(fichier).isFile();
  rep.writeHead(permis ? 200 : 404, { "Content-Type": `${TYPES[path.extname(chemin)] || "application/octet-stream"}; charset=utf-8`, "Cache-Control": "no-store" });
  rep.end(!permis ? "" : chemin === "cockpit/lib/supabase.js" ? fs.readFileSync(fichier, "utf8") + SESSION : fs.readFileSync(fichier));
});
await new Promise((r) => serveur.listen(0, "127.0.0.1", r));
const ORIGINE = `http://127.0.0.1:${serveur.address().port}`;

// ── Chrome, conduit par son protocole de développement ──
const CHROMES = [process.env.CHROME_PATH, "C:/Program Files/Google/Chrome/Application/chrome.exe", "C:/Program Files (x86)/Google/Chrome/Application/chrome.exe",
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", "/usr/bin/google-chrome", "/usr/bin/chromium"];
const programme = CHROMES.find((c) => c && fs.existsSync(c)) || refuse("Chrome introuvable : donner son chemin dans CHROME_PATH");
const profil = fs.mkdtempSync(path.join(os.tmpdir(), "banc-cockpit-"));
const chrome = spawn(programme, ["--headless=new", "--remote-debugging-port=0", `--user-data-dir=${profil}`, "--no-first-run", "--no-default-browser-check", "--disable-extensions", "--disable-sync",
  "--disable-background-networking", "--disable-background-timer-throttling", "--disable-backgrounding-occluded-windows", "--disable-renderer-backgrounding", "--hide-scrollbars", "--force-color-profile=srgb",
  "--host-resolver-rules=MAP *.supabase.co ~NOTFOUND", "about:blank"], { stdio: ["ignore", "ignore", "pipe"], windowsHide: true });
function fermer() {
  serveur.close();
  if (process.platform === "win32") spawnSync("taskkill", ["/PID", String(chrome.pid), "/T", "/F"], { stdio: "ignore", windowsHide: true }); else chrome.kill("SIGKILL");
  try { fs.rmSync(profil, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 }); } catch (e) { console.error(`profil temporaire à supprimer : ${profil}`); }
}
process.on("SIGINT", () => { fermer(); process.exit(130); });
const adresse = await new Promise((ok, non) => {
  let recu = "";
  chrome.stderr.on("data", (d) => { recu += d; const m = /DevTools listening on (ws:\S+)/.exec(recu); if (m) ok(m[1]); });
  chrome.once("exit", () => non(new Error("Chrome s'est arrêté au démarrage")));
}).catch((e) => { fermer(); refuse(e.message); });
const fil = new WebSocket(adresse), attentes = new Map(), ecoutes = new Map();
await new Promise((r) => fil.addEventListener("open", r, { once: true }));
fil.addEventListener("message", ({ data }) => {
  const m = JSON.parse(data), attente = attentes.get(m.id);
  if (attente) { attentes.delete(m.id); m.error ? attente.non(new Error(m.error.message)) : attente.ok(m.result); } else ecoutes.get(m.sessionId)?.(m.method, m.params);
});
let numero = 0;
const ordre = (method, params = {}, sessionId) => new Promise((ok, non) => { const id = ++numero; attentes.set(id, { ok, non }); fil.send(JSON.stringify({ id, method, params, sessionId })); });

// ── Un écran : une page, qui passe d'un onglet à l'autre comme le fait la navigation ──
const DEPART = `(() => {
  ${options.heure ? `const T = ${Date.parse(options.heure)}, P = performance.now(), Vraie = Date, ici = () => T + Math.round(performance.now() - P);
  window.Date = class extends Vraie { constructor(...a) { a.length ? super(...a) : super(ici()); } static now() { return ici(); } };` : ""}
  delete Navigator.prototype.serviceWorker;
  localStorage.setItem("cockpit-theme", ${JSON.stringify(options.theme === "nuit" ? "nuit" : "jour")}); localStorage.setItem("cockpit-theme-explicit", "1");
  window.__banc = performance.now();
  new MutationObserver(() => { window.__banc = performance.now(); }).observe(document, { subtree: true, childList: true, attributes: true, characterData: true });
})()`;
const PRET = `(() => { const main = document.getElementById("main-content") || document.getElementById("root");
  return !!main?.childElementCount && !document.querySelector("#cockpit-loader, #mdt-loader, [aria-busy=true]") && document.fonts.status === "loaded" && performance.now() - window.__banc > 400
    && [...document.images].every((i) => i.complete || i.loading === "lazy"); })()`;

async function regarde(nom) {
  const taille = ecran(nom), { width, height, touch, safe } = taille, releves = [];
  const { browserContextId } = await ordre("Target.createBrowserContext");   // chacun sa mémoire d'appareil
  await ordre("Browser.setDownloadBehavior", { behavior: "deny", browserContextId });
  const { targetId } = await ordre("Target.createTarget", { url: "about:blank", browserContextId, newWindow: true, width, height });
  const { sessionId } = await ordre("Target.attachToTarget", { targetId, flatten: true });
  const page = (method, params) => ordre(method, params, sessionId);
  const dans = async (expression) => { const { result, exceptionDetails } = await page("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true }); if (exceptionDetails) throw new Error(exceptionDetails.exception?.description || exceptionDetails.text); return result.value; };
  const cadre = (h) => page("Emulation.setDeviceMetricsOverride", { width, height: h, deviceScaleFactor: touch ? 2 : 1, mobile: touch, screenWidth: width, screenHeight: h });
  let erreurs = [], geste = "";
  const note = (texte) => erreurs.push(String(texte).replaceAll(ORIGINE, "").slice(0, 300));
  ecoutes.set(sessionId, (method, p) => {
    if (method === "Fetch.requestPaused") {
      const r = reponse(base, p.request, ORIGINE, panne);
      page("Fetch.fulfillRequest", { requestId: p.requestId, responseCode: r.code, responseHeaders: r.headers, body: Buffer.from(r.corps).toString("base64") }).catch(() => {});
    }
    if (method === "Runtime.exceptionThrown") note(p.exceptionDetails.exception?.description || p.exceptionDetails.text);
    if (method === "Runtime.consoleAPICalled" && p.type === "debug") geste = p.args[0].value;
    if (method === "Runtime.consoleAPICalled" && p.type === "error" && !panne) note(p.args.map((a) => a.value ?? a.description).join(" "));
    if (method === "Network.responseReceived" && p.response.status >= 400 && p.response.url.startsWith(ORIGINE)) note(`${p.response.status} ${p.response.url}`);
    if (method === "Page.javascriptDialogOpening") page("Page.handleJavaScriptDialog", { accept: false }).catch(() => {});
  });
  await Promise.all(["Page.enable", "Runtime.enable", "Network.enable"].map((m) => page(m)));
  await page("Fetch.enable", { patterns: [{ urlPattern: "*://*.supabase.co/*" }] });
  await cadre(height);
  if (touch) await page("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 5 });
  await page("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "reduce" }, { name: "display-mode", value: touch ? "standalone" : "browser" }] });
  await page("Emulation.setSafeAreaInsetsOverride", { insets: Object.fromEntries(Object.entries(safe).flatMap(([bord, v]) => [[bord, v], [`${bord}Max`, v]])) });
  await page("Page.addScriptToEvaluateOnNewDocument", { source: DEPART });

  let ouverte = false, gestes = 0;
  for (const id of onglets) {
    erreurs = [];
    const seule = id.endsWith(".html");
    if (seule || !ouverte) await page("Page.navigate", { url: `${ORIGINE}/jarvis-cockpit/${seule ? id : `index.html?${id}#${id}`}` });
    else await dans(`location.hash = ${JSON.stringify(id)}`);
    ouverte = !seule && !options.gestes;   // des gestes laissent des traces : l'onglet suivant repart d'une page neuve
    let pret = false;
    for (let t = 0; t < 20000 && !pret; t += 100) { await attendre(100); pret = await dans(PRET).catch(() => false); }
    if (!pret) note("l'onglet n'a pas fini de s'afficher en vingt secondes");
    if (options.entiere) { await cadre(Math.min(6000, await dans(`(() => { const m = document.getElementById("main-content") || document.documentElement; return Math.max(innerHeight, innerHeight - m.clientHeight + m.scrollHeight); })()`))); await attendre(500); }
    const releve = await dans(dansLaPage("controle.js", safe)).catch((e) => ({ controle: { combien: 1, exemples: [e.message] } }));
    await dans(habillage(taille));
    const { data } = await page("Page.captureScreenshot", { format: "png" });
    await dans(`document.getElementById("banc-systeme")?.remove()`);
    if (options.entiere) await cadre(height);
    fs.writeFileSync(path.join(options.sortie, `${id.replace(/\.html$/, "-page")}.${nom}.png`), Buffer.from(data, "base64"));
    if (options.gestes) {
      erreurs = [];
      const fait = await dans(dansLaPage("gestes.js", 40000, !!panne)).catch((e) => { console.log(`${id} ${nom} : « ${geste} » a rechargé la page (${e.message})`); return null; });
      if (fait) { erreurs = fait.erreurs; gestes += fait.gestes; }
    }
    releves.push({ onglet: id, ecran: nom, erreurs, releve });
  }
  if (options.gestes) console.log(`${nom} : ${gestes} gestes`);
  await ordre("Target.disposeBrowserContext", { browserContextId });
  return releves;
}

fs.mkdirSync(options.sortie, { recursive: true });
try {
  const releves = (await Promise.all(noms.map(regarde))).flat(), rates = releves.filter((r) => r.erreurs.length);
  fs.writeFileSync(path.join(options.sortie, "releve.json"), JSON.stringify(releves, null, 2));
  for (const { onglet, ecran: nom, erreurs, releve } of releves) {
    for (const e of new Set(erreurs)) console.log(`ERREUR ${onglet} ${nom} : ${e}`);
    for (const [quoi, { combien, exemples }] of Object.entries(releve)) console.log(`${onglet} ${nom}, ${quoi} (${combien}) : ${exemples.slice(0, 3).join(" ; ")}`);
  }
  console.log(`${releves.length} captures dans ${path.resolve(options.sortie)}, ${rates.length} en erreur`);
  process.exitCode = rates.length ? 1 : 0;
} finally { fil.close(); fermer(); }
