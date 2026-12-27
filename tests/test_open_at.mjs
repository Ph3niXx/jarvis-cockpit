// Un lien peut ouvrir un onglet à un endroit précis (une fiche, un épisode, un
// jour) : il laisse une clé sur l'appareil, l'onglet la lit et l'efface. La coque
// connaît toutes ces clés, sinon l'onglet, remonté sur ses nouvelles lignes,
// perdrait l'endroit demandé. Lancer : node tests/test_open_at.mjs
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), "utf8");
let failed = 0;
const check = (name, ok, detail) => { console.log((ok ? "ok   " : "FAIL ") + name + (ok ? "" : "\n  " + detail)); if (!ok) failed++; };

const list = read("cockpit/app.jsx").match(/const AIMS = \[([^\]]+)\]/);
const aims = list ? [...list[1].matchAll(/"([^"]+)"/g)].map((m) => m[1]) : [];
const panels = fs.readdirSync(path.join(ROOT, "cockpit")).filter((f) => /^(panel-.*|home|command-palette)\.jsx$/.test(f)).map((f) => [f, read("cockpit/" + f)]);

// Posée par un écran, effacée par un autre : c'est un endroit où ouvrir.
const erased = new Map(), left = new Set();
for (const [file, code] of panels) {
  const names = Object.fromEntries([...code.matchAll(/\b([A-Z][A-Z_]+) = "([^"]+)"/g)].map((m) => [m[1], m[2]]));
  for (const m of code.matchAll(/removeItem\((?:"([^"]+)"|([A-Z_]+))\)/g)) erased.set(m[1] || names[m[2]], file);
  for (const m of code.matchAll(/(?:setItem|write|leave|keep)\("([a-z][^"]+)"/g)) left.add(m[1]);
}
const wanted = [...erased.keys()].filter((key) => /focus|open|prefill/.test(key || ""));
check("chaque endroit demandé est connu de la coque", wanted.length > 0 && wanted.every((key) => aims.includes(key)), wanted.filter((key) => !aims.includes(key)).join(", "));
check("la coque n'en connaît pas de périmé", aims.length > 0 && aims.every((key) => erased.has(key)), aims.filter((key) => !erased.has(key)).join(", "));
const lost = [...left].filter((key) => /focus|open-entry|-open$|:open$|prefill/.test(key) && !erased.has(key));
check("une clé posée par un écran est lue par un autre", !lost.length, lost.join(", "));

// Un lien vers une fiche du wiki rouvre la liste entière, une adresse (le geste retour)
// garde celle qu'on a laissée : seul le lien laisse une clé. « Lire la fiche », dans
// l'info-bulle d'un terme, en est un.
const app = read("cockpit/app.jsx"), fromHash = (hash) => {
  const kept = [], code = app.slice(app.indexOf("function panelFromHash()"), app.indexOf("function App()"));
  return [new Function("window", "localStorage", "isKnownPanel", "resetUnknownHash", code + "\nreturn panelFromHash();")({ location: { hash } }, { setItem: (key) => kept.push(key) }, (id) => id === "wiki", () => kept.push("remise au Brief")), ...kept].join(", ");
};
const found = ["#wiki/rag", "#wiki", "", "#inconnu/rag"].map(fromHash);
check("une adresse désigne son onglet sans passer pour un lien", JSON.stringify(found) === JSON.stringify(["wiki", "wiki", "", "brief, remise au Brief"]), JSON.stringify(found));
check("la fiche d'un terme s'ouvre par un lien de l'application", /startsWith\("#wiki\/"\)[^}]+handleNavigate\("wiki", "lien", \{ wikiSlug:/.test(app), "cockpit/app.jsx ne suit plus les liens « #wiki/ »");

// Au geste retour, un tracé mesure sa place avant de se dessiner : remise en place tout
// de suite, la page n'a pas encore sa hauteur et s'arrête trop haut.
const placed = (via) => {
  const steps = [];
  new Function("useRef", "useLayoutEffect", "requestAnimationFrame", "UI", "cameFrom", "activePanel", "dataVersion", app.slice(app.indexOf("  const marks = useRef({});"), app.indexOf("  const handleNavigate = ")))(
    (init) => ({ current: init && { wiki: () => steps.push("ligne lue") } }), (run) => run(), (run) => { steps.push("image suivante"); run(); }, { scroller: () => ({}) }, { current: via }, "wiki", 0);
  return steps.join(", ");
};
// Deux fois : à l'arrivée, puis quand une relecture remonte l'onglet.
check("le geste retour remet la page à la ligne lue, à l'image suivante ; un lien n'y touche pas", placed("historique") === "image suivante, ligne lue, image suivante, ligne lue" && placed("lien") === "", [placed("historique"), placed("lien")].join(" | "));

console.log(failed ? `\n${failed} test(s) en échec` : "\nTous les tests passent");
process.exit(failed ? 1 : 0);
