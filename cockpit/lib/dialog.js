// cockpit/lib/dialog.js
// Messages brefs, confirmations et saisies, à la place de alert, confirm et
// prompt. API impérative sur window, sans React :
//   cockpitToast(message, { kind, action, duration })  message bref (info,
//       success, error) ; action = { label, onClick } (« Annuler »)
//   cockpitConfirm(message, { danger, confirmLabel, cancelLabel })  Promise<boolean>
//   cockpitPrompt(message, defaultValue)               Promise<string|null>
// Styles : .ck-* dans cockpit/shell.css. Texte posé par textContent : aucune
// balise n'est interprétée. <dialog> gère le focus, Échap et le premier plan.
(function () {
  // Guillemets et ponctuation double ne partent pas seuls à la ligne.
  const typo = (s) => String(s === null || s === undefined ? "" : s).replace(/« /g, "«\u00a0").replace(/ ([»?!;:])/g, "\u00a0$1");

  // Une fenêtre ouverte (<dialog>) rend tout le reste de la page inerte : le
  // message s'affiche donc dedans, sinon son bouton ne répondrait pas. Le kit
  // le ressort quand elle se ferme (UI.Sheet).
  function toastRoot() {
    let c = document.getElementById("cockpit-toast-root");
    if (!c) {
      c = document.createElement("div");
      c.id = "cockpit-toast-root";
      c.className = "ck-toast-root";
      c.setAttribute("aria-live", "polite");
    }
    const host = [...document.querySelectorAll("dialog[open]")].pop() || document.body;
    if (c.parentNode !== host) host.appendChild(c);
    // Une barre de décision en bas de l'écran reste visible : le message se
    // pose au-dessus.
    const bar = [...host.querySelectorAll(".u-sheet-foot, .u-pane-foot, [data-dock]")].pop();
    const r = bar && bar.getBoundingClientRect();
    // Une fenêtre qui s'ouvre monte encore : sa barre finira plus haut.
    const rise = host === document.body ? 0 : parseFloat(String(getComputedStyle(host).translate).split(" ")[1]) || 0;
    c.style.setProperty("--lift", r && r.height && r.bottom - rise > window.innerHeight - 40 ? Math.round(window.innerHeight - r.top + rise) + "px" : "0px");
    return c;
  }

  // Un message remplace le précédent : empilés, ils couvraient les boutons du bas
  // au téléphone. Une erreur ne cède la place qu'à une autre erreur.
  let shown = null;
  function toast(message, opts) {
    opts = opts || {};
    const kind = opts.kind || "info";
    if (shown && (shown.kind !== "error" || kind === "error")) shown.close(true);
    const el = document.createElement("div");
    el.className = "ck-toast ck-toast--" + kind;
    el.setAttribute("role", kind === "error" ? "alert" : "status");
    const text = document.createElement("span");
    text.className = "ck-toast-text";
    text.textContent = typo(message);
    el.appendChild(text);
    if (opts.action && opts.action.label) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "ck-toast-action";
      btn.textContent = opts.action.label;
      btn.addEventListener("click", (e) => { e.stopPropagation(); try { opts.action.onClick(); } finally { close(); } });
      el.appendChild(btn);
    }
    // La région est posée vide au chargement et le texte y arrive une image plus
    // tard : un lecteur d'écran ne lit pas une région née pleine.
    const root = toastRoot();
    let timer = 0, gone = false;
    // Le délai ne court qu'une fois le message posé, et seulement page visible : demandé onglet
    // en arrière-plan, il attend le retour au lieu de se fermer sans avoir été vu.
    requestAnimationFrame(() => { if (gone) return; root.appendChild(el); start(); requestAnimationFrame(() => el.classList.add("is-in")); });
    const close = (now) => {
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", seen);
      gone = true;
      if (shown && shown.close === close) shown = null;
      el.classList.remove("is-in");
      if (now === true) el.remove(); else setTimeout(() => el.remove(), 220);
    };
    shown = { kind, close };
    // Sous la souris ou au clavier, il attend : « Annuler » ne part pas sous le geste.
    const start = () => { clearTimeout(timer); if (!el.isConnected || document.hidden) return; timer = setTimeout(() => close(), opts.duration || (kind === "error" ? 5200 : 3600)); };
    const seen = () => { if (document.hidden) clearTimeout(timer); else start(); };
    document.addEventListener("visibilitychange", seen);
    const wait = (e) => { if (e.pointerType !== "touch") clearTimeout(timer); };
    for (const type of ["pointerenter", "focusin"]) el.addEventListener(type, wait);
    for (const type of ["pointerleave", "focusout"]) el.addEventListener(type, start);
    el.addEventListener("click", close);
    return close;
  }

  let count = 0;
  function modal(cfg) {
    return new Promise((resolve) => {
      const before = document.activeElement;
      const make = (tag, className, text) => { const el = document.createElement(tag); el.className = className; if (text) el.textContent = typo(text); return el; };
      const dialog = make("dialog", "ck-dialog");
      const form = make("form", "ck-dialog-box on-paper");
      const msg = make("p", "ck-dialog-msg", cfg.message);
      msg.id = "ck-dialog-" + (++count);
      dialog.setAttribute("aria-labelledby", msg.id);
      form.append(msg);

      let input = null;
      if (cfg.prompt) {
        input = make("input", "ck-dialog-input");
        input.type = "text";
        input.enterKeyHint = "done";
        input.value = cfg.defaultValue || "";
        input.setAttribute("aria-labelledby", msg.id);
        form.append(input);
      }

      const actions = make("div", "ck-dialog-actions");
      const cancel = make("button", "ck-dialog-btn", cfg.cancelLabel || "Annuler");
      cancel.type = "button";
      const ok = make("button", "ck-dialog-btn ck-dialog-btn--ok" + (cfg.danger ? " is-danger" : ""), cfg.confirmLabel || "Confirmer");
      ok.type = "submit";
      actions.append(cancel, ok);
      form.append(actions);
      dialog.append(form);
      document.body.append(dialog);

      // Une question compte parmi les fenêtres (UI.Sheet) : le geste retour y
      // répond non, au lieu de changer d'onglet dessous.
      const stack = window.cockpitStack, step = { back: () => refuse() };
      const end = (value) => {
        if (stack) stack.drop(step);
        const toasts = dialog.querySelector("#cockpit-toast-root");
        dialog.close();
        if (toasts) toastRoot();   // un message bref lui survit
        dialog.remove();
        if (before && before.focus) { try { before.focus(); } catch (e) { /* élément retiré entre-temps */ } }
        resolve(value);
      };
      const refuse = () => end(cfg.prompt ? null : false);
      form.addEventListener("submit", (e) => { e.preventDefault(); end(cfg.prompt ? input.value || "" : true); });
      cancel.addEventListener("click", refuse);
      dialog.addEventListener("cancel", (e) => { e.preventDefault(); refuse(); });
      dialog.addEventListener("mousedown", (e) => { if (e.target === dialog) refuse(); });

      dialog.showModal();
      if (stack) stack.push(step);
      if (document.getElementById("cockpit-toast-root")) toastRoot();   // sinon son « Annuler » resterait dessous
      // Une suppression ne part pas d'une touche Entrée donnée par réflexe.
      (input || (cfg.danger ? cancel : ok)).focus();
      // « RAG : » attend la suite ; un nom entier se remplace.
      if (input && !/\s$/.test(input.value)) input.select();
      else if (input) input.setSelectionRange(input.value.length, input.value.length);
    });
  }

  toastRoot();
  window.cockpitToast = toast;
  window.cockpitToastPlace = toastRoot;
  window.cockpitConfirm = function (message, opts) {
    opts = opts || {};
    return modal({ message, danger: opts.danger, confirmLabel: opts.confirmLabel, cancelLabel: opts.cancelLabel });
  };
  window.cockpitPrompt = function (message, defaultValue) {
    return modal({ message, prompt: true, defaultValue, confirmLabel: "Enregistrer" });
  };
})();
