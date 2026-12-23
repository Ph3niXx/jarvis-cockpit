// tests/banc/gestes.js
// Appuie sur tout, écrit dans tout, change chaque liste et survole chaque tracé de
// l'onglet affiché, fenêtres comprises, puis rend les erreurs avec les gestes qui les
// précèdent : une photo ne dit pas qu'une recherche fait tomber l'onglet. Exécuté dans
// la page par captures.mjs --gestes ; s'arrête quand il ne trouve plus rien de neuf.
async (duree, panne) => {
  const EVITE = /déconnecter|recharger|imprimer/i;                       // quitteraient la page
  const RANGEE = /strip|row|line|tile|poster|cover|card|day|cell|entry/i, PAREILLES = 3;   // trois lignes d'une même liste suffisent
  const SAISIES = ["claude", "l'ia", "zzzz", "(", "é 2", ""];
  const attendre = (ms) => new Promise((r) => setTimeout(r, ms)), fin = performance.now() + duree, onglet = location.hash.split("/")[0];
  const vus = new Map(), suite = [], erreurs = [];
  let gestes = 0;

  const note = (quoi) => erreurs.push(`après « ${suite.slice(-3).join(" », « ")} » : ${String(quoi).split("\n")[0].slice(0, 160)}`);
  addEventListener("error", (e) => note(e.message));
  addEventListener("unhandledrejection", (e) => note(e.reason));
  const dire = console.error;
  if (!panne) console.error = (...quoi) => { note(quoi.join(" ")); dire(...quoi); };   // base muette : l'application le dit, c'est attendu
  window.open = window.print = () => null;

  const fenetre = () => [...document.querySelectorAll("dialog[open]")].pop();
  const tout = (choix) => [...(fenetre() || document.querySelector("main") || document.body).querySelectorAll(choix)].filter((el) => el.checkVisibility({ visibilityProperty: true }) && el.getBoundingClientRect().width > 1);
  const nom = (el) => (el.getAttribute("aria-label") || el.textContent || el.placeholder || "").replace(/\s+/g, " ").trim().slice(0, 40);
  // Une sorte de commande : sa classe et son nom sans chiffres ; pour une rangée, sa classe seule.
  const neuf = (el) => {
    const classe = String(el.getAttribute("class")).replace(/\bis-[\w-]+/g, ""), rangee = RANGEE.test(classe) || el.closest("li, tr");
    const sorte = [!!fenetre(), el.tagName, classe, rangee ? "" : nom(el).replace(/\d+/g, "")].join("|"), n = vus.get(sorte) || 0;
    if (n >= (rangee ? PAREILLES : 1)) return false;
    vus.set(sorte, n + 1);
    return true;
  };
  const pose = (el, valeur) => {
    Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), "value").set.call(el, valeur);   // React ne voit que la vraie écriture
    el.dispatchEvent(new Event(el.tagName === "SELECT" ? "change" : "input", { bubbles: true }));
  };
  const geste = async (texte, fait, pause = 130) => { suite.push(texte); gestes++; console.debug(texte); fait(); await attendre(pause); };
  async function ferme() {
    const d = fenetre();
    if (!d) return false;
    d.dispatchEvent(new Event("cancel", { cancelable: true }));
    await attendre(250);
    if (d.open) d.close();
    return true;
  }

  for (let vide = 0; vide < 2 && performance.now() < fin && !/Une erreur est survenue/.test(document.querySelector("main")?.textContent);) {
    if (location.hash.split("/")[0] !== onglet) { while (await ferme()); location.hash = onglet; await attendre(500); }
    const champ = tout("input:not([type=checkbox], [type=radio], [type=file]), textarea, select").find((el) => !el.disabled && neuf(el));
    const trace = !champ && tout("svg, canvas, [role=slider]").find((el) => el.getBoundingClientRect().width > 90 && neuf(el));
    const bouton = !champ && !trace && tout("button, summary, a[href^='#'], input[type=checkbox], input[type=radio]").find((el) => !el.disabled && !EVITE.test(nom(el)) && neuf(el));
    if (champ) {
      const avant = champ.value, valeurs = champ.tagName === "SELECT" ? [...champ.options].map((o) => o.value) : /date|number/.test(champ.type) ? ["12", "2026-12-31"] : SAISIES;
      for (const v of [...valeurs, avant]) if (champ.isConnected) await geste(`${v} dans ${nom(champ)}`, () => pose(champ, v), 350);
    } else if (trace) {
      const { left, top, width, height } = trace.getBoundingClientRect(), au = { bubbles: true, cancelable: true, clientY: top + height / 2, pointerId: 1, isPrimary: true };
      for (const part of [0.02, 0.5, 0.98]) await geste(`survol de ${nom(trace) || "tracé"}`, () => ["pointermove", "pointerdown", "pointerup"].forEach((type) => trace.dispatchEvent(new PointerEvent(type, { ...au, clientX: left + width * part }))), 60);
      for (const key of ["ArrowRight", "Home", "End"]) await geste(key, () => trace.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true })), 60);
    } else if (bouton) await geste(nom(bouton) || bouton.tagName, () => bouton.click());
    else if (!await ferme()) vide++;
  }
  return { gestes, erreurs: [...new Set(erreurs)] };
}
