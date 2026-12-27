// La vie d'un message bref (cockpit/lib/dialog.js) : demandé pendant que l'onglet
// est en arrière-plan, il attend le retour au lieu d'expirer sans avoir été vu.
// Run: node tests/test_dialog.mjs
import fs from "node:fs";
import vm from "node:vm";

const SRC = fs.readFileSync(new URL("../cockpit/lib/dialog.js", import.meta.url), "utf8");
let failures = 0;
const check = (name, got, want) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) failures++;
  console.log(ok ? `ok   ${name}` : `FAIL ${name}\n  attendu : ${JSON.stringify(want)}\n  obtenu :  ${JSON.stringify(got)}`);
};

// Le strict nécessaire d'une page : des éléments, des images et des minuteurs tenus à la main.
function page() {
  const el = (tag) => ({
    tag, children: [], parentNode: null, on: {}, style: { setProperty() {} }, className: "", textContent: "",
    classList: { add() {}, remove() {} }, setAttribute() {},
    get isConnected() { for (let n = this; n; n = n.parentNode) if (n === doc.body) return true; return false; },
    appendChild(c) { c.remove(); c.parentNode = this; this.children.push(c); return c; },
    remove() { if (this.parentNode) this.parentNode.children = this.parentNode.children.filter((x) => x !== this); this.parentNode = null; },
    addEventListener(type, fn) { this.on[type] = fn; }, querySelectorAll: () => [], getBoundingClientRect: () => null,
  });
  const listeners = {}, doc = {
    hidden: false, body: null, createElement: el, querySelectorAll: () => [],
    getElementById: (id) => doc.body.children.find((c) => c.id === id) || null,
    addEventListener: (t, fn) => { (listeners[t] ||= new Set()).add(fn); }, removeEventListener: (t, fn) => { listeners[t]?.delete(fn); },
  };
  doc.body = el("body");
  let frames = [], timers = [], now = 0, n = 0;
  const win = { innerHeight: 800 };
  vm.runInContext(SRC, vm.createContext({
    window: win, document: doc, console, getComputedStyle: () => ({ translate: "none" }),
    requestAnimationFrame: (fn) => { frames.push(fn); },
    setTimeout: (fn, ms) => { timers.push({ id: ++n, at: now + ms, fn }); return n; },
    clearTimeout: (id) => { timers = timers.filter((t) => t.id !== id); },
  }));
  return {
    toast: win.cockpitToast,
    texts: () => (doc.getElementById("cockpit-toast-root")?.children || []).map((c) => c.children[0].textContent),
    paint: () => { while (frames.length) { const f = frames; frames = []; f.forEach((fn) => fn()); } },   // un onglet caché n'en reçoit aucune
    wait: (ms) => { now += ms; const due = timers.filter((t) => t.at <= now); timers = timers.filter((t) => t.at > now); due.forEach((t) => t.fn()); },
    hide: (v) => { doc.hidden = v; [...(listeners.visibilitychange || [])].forEach((fn) => fn()); },
    listening: () => (listeners.visibilitychange || new Set()).size,
  };
}

{
  const p = page();
  p.toast("Noté"); p.paint();
  check("page visible : le message est posé", p.texts(), ["Noté"]);
  p.wait(3600); p.wait(220);
  check("page visible : il part après son temps", p.texts(), []);
  check("aucun écouteur ne reste derrière lui", p.listening(), 0);
}
{
  const p = page();
  p.hide(true); p.toast("Vote non enregistré", { kind: "error" }); p.wait(60000);
  p.hide(false); p.paint();
  check("demandé en arrière-plan : il est là au retour", p.texts(), ["Vote non enregistré"]);
  p.wait(5000);
  check("et il dure alors son temps entier", p.texts(), ["Vote non enregistré"]);
  p.wait(300); p.wait(220);
  check("puis il part", p.texts(), []);
}
{
  const p = page();
  p.toast("Noté"); p.paint(); p.wait(1000); p.hide(true); p.wait(60000);
  check("onglet quitté pendant le message : il attend", p.texts(), ["Noté"]);
  p.hide(false); p.wait(3600); p.wait(220);
  check("et reprend son temps au retour", p.texts(), []);
}

console.log(failures ? `\n${failures} test(s) en échec` : "\nTous les tests passent");
process.exit(failures ? 1 : 0);
