// cockpit/lib/wiki-tooltip.js
// Les termes du wiki dans les textes de l'application. Le premier emploi d'un
// concept est souligné en pointillé ; le survoler, le toucher ou le valider au
// clavier montre sa définition, avec un lien vers sa fiche.
//
// Où : la note du Brief (points et synthèse) et tout bloc qui porte l'attribut
// data-wiki-terms. Sa valeur, facultative, est l'identifiant du concept à
// laisser de côté : une fiche ne se cite pas elle-même.
//
// Les styles (wiki-term, wiki-tip) sont dans cockpit/styles-wiki.css. La partie
// pure (window.wikiTerms) sert aussi à l'onglet Wiki et se teste sous node
// (tests/test_signals_ideas_tools.mjs).
(function () {
  // ── Reconnaître un terme ──────────────────────────────────────────────
  // Sans accents ni majuscules, une lettre pour une lettre : une position
  // trouvée dans le texte replié est la bonne dans le texte d'origine.
  const fold = (s) => String(s === null || s === undefined ? "" : s)
    .replace(/[\u00c0-\u024f]/g, (c) => c.normalize("NFD")[0])
    .replace(/[\u2018\u2019\u02bc]/g, "'").replace(/[\u00a0\u202f]/g, " ").replace(/[\u2010\u2011]/g, "-")
    .toLowerCase();

  const SMALL = /^(?:de|des|du|d|la|le|les|l)$/;
  const words = (s) => fold(s).split(/[^a-z0-9]+/).filter((w) => w && !SMALL.test(w));

  // « RAG (Retrieval-Augmented Generation) » : le nom, puis sa précision.
  function split(name) {
    const text = String(name || "").trim(), m = /^(.+?)\s*\(([^)]+)\)$/.exec(text);
    return m ? { short: m[1], gloss: m[2] } : { short: text, gloss: "" };
  }

  // Clé de rapprochement : la veille écrit les concepts liés à sa façon
  // (« modele-frontier », « évaluation-modèles », « quantization »).
  const key = (s) => words(split(s).short).map((w) => w.replace(/z/g, "s").replace(/(.{2})s$/, "$1")).join(" ");

  // Les noms sous lesquels un concept se reconnaît. Une précision ne compte que
  // si c'est un vrai nom (« Mixture of Experts », « Pruning ») : « règlement
  // européen » ou « assistants code » se retrouveraient partout.
  function namesOf(name) {
    const { short, gloss } = split(name), parts = gloss.split(/[\s-]+/), out = [short];
    if (parts.filter((w) => /^[A-Z][a-z]{2}/.test(w)).length >= 2 || (parts.length === 1 && gloss.length >= 6)) out.push(gloss);
    if (/-shot learning$/i.test(short)) out.push(short.replace(/ learning$/i, ""));
    return out;
  }

  const LINK = "[\\s-]+(?:de |des |du |d'|la |le |l')*";
  const pattern = (name) => words(name).map((w) => (/[a-z]{3}/.test(w) ? w.replace(/(.{2})[sx]$/, "$1") + "[sx]?" : w)).join(LINK);

  // concepts : [{ slug, name }]. Rend { size, find(texte, déjàVus) } ; find
  // donne [{ start, end, slug }], un seul emploi par concept.
  function matcher(concepts) {
    const terms = [];
    (concepts || []).forEach((c) => {
      if (!c || !c.slug || !c.name) return;
      namesOf(c.name).forEach((name) => {
        const word = fold(name);
        if (word.length < 3) return;
        if (words(name).join("").length < 2) return;   // « C++ », « De la » : rien de sûr à chercher
        terms.push({
          slug: c.slug, source: pattern(name),
          // Un sigle (RAG, LoRA, MLOps) garde ses majuscules.
          exact: !/[\s-]/.test(name) && (name.match(/[A-Z]/g) || []).length >= 2 ? name : null,
          // Des noms propres ; « transformer » est aussi un verbe.
          proper: /^(?:cursor|copilot|transformer)$/.test(word), verb: word === "transformer",
        });
      });
    });
    if (!terms.length) return { size: 0, find: () => [] };
    // Le nom le plus long gagne : « systèmes multi-agents » avant « agents ».
    terms.sort((a, b) => b.source.length - a.source.length);
    const re = new RegExp("(?<![a-z0-9])(?:" + terms.map((t) => "(" + t.source + ")").join("|") + ")(?![a-z0-9])", "g");

    function find(text, seen) {
      const flat = fold(text), out = [], used = seen || new Set();
      let m;
      re.lastIndex = 0;
      while ((m = re.exec(flat))) {
        const t = terms[m.findIndex((g, i) => i > 0 && g !== undefined) - 1];
        const start = m.index, end = start + m[0].length, said = text.slice(start, end), many = /s$/i.test(said);
        const opens = /(?:^|[.!?:])["'«»)\s]*$/.test(text.slice(0, start));
        const ok = !used.has(t.slug)
          && (!t.exact || said === t.exact || said === t.exact + "s")
          && (!t.proper || many || /^[A-Z]/.test(said))
          && (!t.verb || many || !opens);
        if (ok) { used.add(t.slug); out.push({ start, end, slug: t.slug }); }
        else re.lastIndex = start + 1;
      }
      return out;
    }
    return { size: terms.length, find };
  }

  // Un texte nomme-t-il ce concept ? En mot entier, majuscules ou pas : la règle
  // du comptage de la veille (keyword_pattern, main.py).
  function mentions(name) {
    const { find } = matcher([split(name).short.toLowerCase(), name].map((n) => ({ slug: "x", name: n })));
    return (text) => find(text).length > 0;
  }

  // La veille écrit parfois « que un » ou « que elle ».
  const elide = (text) => String(text || "").replace(/\b(qu)e (?=(?:une?|ils?|elles?|on|en)\b)/gi, "$1'");

  // La première phrase d'un texte, coupée au mot si elle dépasse `max`.
  function firstSentence(text, max) {
    const t = String(text || "").replace(/\s+/g, " ").trim(), m = /^.+?[.!?](?=\s|$)/.exec(t), s = m ? m[0] : t;
    return !max || s.length <= max ? s : s.slice(0, max).replace(/[\s,;:]+\S*$/, "") + "…";
  }

  // Ce que la définition dit du concept, sans redire son nom, déjà écrit
  // au-dessus : « Une boussole est un outil… » devient « Un outil… ».
  const SUBJECT = /^(?:(?:une?|le|la|les) |l')?([^.,:;=]*?)(?: \([^)]*\))?(?: en ia)?,? ?(?:(?:est|sont) (?=une? |les? |la |l'|des |quand )|c'est |= )/;
  function brief(text, name) {
    const said = firstSentence(elide(text)), m = SUBJECT.exec(fold(said)), own = key(name).split(" ");
    if (!m || !key(m[1]).split(" ").every((w) => !w || own.includes(w))) return said;
    const rest = said.slice(m[0].length);
    return rest.charAt(0).toLocaleUpperCase("fr") + rest.slice(1);
  }

  // Lire une fois, et garder. Une lecture ratée (le réseau au réveil) ne se garde
  // pas : la demande suivante la refait, au plus tôt `pause` ms après.
  function once(read, pause) {
    let asked = null, failed = -Infinity;
    return (now) => {
      if (!asked && now - failed >= pause) asked = read().catch((e) => { asked = null; failed = now; console.warn("[wiki] termes", e && e.message); return null; });
      return asked || Promise.resolve(null);
    };
  }

  const pure = { fold, split, key, namesOf, matcher, mentions, elide, firstSentence, brief, once };
  if (typeof module !== "undefined" && module.exports) module.exports = pure;
  if (typeof document === "undefined") return;
  window.wikiTerms = pure;

  // ── Les concepts ──────────────────────────────────────────────────────
  // Lus au démarrage, avec les signaux (T2.wiki_terms, cockpit/lib/data-loader.js).
  // Si cette lecture a échoué, elle est refaite quand un texte à annoter s'affiche.
  let known = null, index = null, again = 0;
  const PAUSE = 30000;
  const ask = once(() => window.cockpitDataLoader.T2.wiki_terms(), PAUSE);
  async function load() {
    const list = await ask(Date.now());
    if (!list) return false;
    // Sans définition, il n'y a rien à montrer.
    const usable = list.filter((r) => r && r.slug && r.name && r.summary_beginner);
    known = new Map(usable.map((r) => [r.slug, r]));
    index = matcher(usable);
    return true;
  }

  // ── Annoter les textes affichés ───────────────────────────────────────
  const PLACES = ".brief-points, .brief-synthesis, [data-wiki-terms]";
  const KEEP_OUT = "h1, h2, h3, h4, a, button, summary, code, pre, kbd, input, textarea, svg, .wiki-term";

  // React garde la main sur un texte voisin d'autres éléments : le remplacer
  // ferait échouer son rendu suivant. On n'annote que les éléments dont le
  // texte est le seul contenu, ou le HTML d'une fiche, que React ne suit pas.
  const free = (el) => el.childNodes.length === 1 || !Object.keys(el).some((k) => k.startsWith("__react"));

  const done = new WeakMap();
  const state = (root) => root.querySelectorAll(".wiki-term").length + "|" + root.textContent;
  function annotate(root) {
    if (done.get(root) === state(root)) return;
    const seen = new Set([root.getAttribute("data-wiki-terms")]);
    root.querySelectorAll(".wiki-term").forEach((el) => seen.add(el.dataset.wiki));
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT), nodes = [];
    while (walker.nextNode()) {
      const p = walker.currentNode.parentElement;
      if (p && !p.closest(KEEP_OUT) && free(p)) nodes.push(walker.currentNode);
    }
    nodes.forEach((node) => {
      const text = node.nodeValue, found = index.find(text, seen);
      if (!found.length) return;
      const parts = document.createDocumentFragment();
      let at = 0;
      found.forEach((m) => {
        const el = document.createElement("span");
        el.className = "wiki-term";
        el.dataset.wiki = m.slug;
        el.tabIndex = 0;
        el.setAttribute("role", "button");
        el.setAttribute("aria-haspopup", "dialog");
        el.textContent = text.slice(m.start, m.end);
        parts.append(text.slice(at, m.start), el);
        at = m.end;
      });
      parts.append(text.slice(at));
      node.replaceWith(parts);
    });
    done.set(root, state(root));
  }
  function scan() {
    const roots = document.querySelectorAll(PLACES);
    if (!roots.length) return;
    if (known) { if (index.size) roots.forEach(annotate); return; }
    load().then((ok) => {
      if (ok) scan();
      // Le texte affiché ne changera peut-être plus : on repasse tout seul.
      else if (!again) again = setTimeout(() => { again = 0; scan(); }, PAUSE);
    });
  }

  // ── L'info-bulle ──────────────────────────────────────────────────────
  let tip = null, anchor = null, timer = 0, spot = 0;
  function hide(refocus) {
    clearTimeout(timer);
    if (!tip) return;
    const was = anchor;
    tip.remove();
    tip = anchor = null;
    was.removeAttribute("aria-expanded");
    if (refocus) was.focus({ preventScroll: true });
  }
  function show(term, takeFocus) {
    const c = known && known.get(term.dataset.wiki);
    clearTimeout(timer);
    if (!c || (anchor === term && !takeFocus)) return;
    hide();
    const el = document.createElement("div"), name = document.createElement("strong"), text = document.createElement("p"), link = document.createElement("a");
    el.className = "wiki-tip on-glass";
    el.setAttribute("role", "dialog");
    el.setAttribute("aria-label", "Définition : " + split(c.name).short);
    name.textContent = c.name;
    text.textContent = firstSentence(brief(c.summary_beginner, c.name), 220);
    link.className = "u-link";
    link.href = "#wiki/" + encodeURIComponent(c.slug);
    link.textContent = "Lire la fiche";
    link.addEventListener("click", (e) => {
      // L'onglet Wiki, s'il est affiché, change de fiche lui-même et le dit en
      // retenant l'événement ; sinon le lien fait son travail.
      if (!window.dispatchEvent(new CustomEvent("wiki-open", { cancelable: true, detail: c.slug }))) e.preventDefault();
      setTimeout(hide, 0);
    });
    el.append(name, text, link);
    // Au-dessus de tout, fenêtres comprises, et hors de la mise en page : la
    // page dessous ne doit pas bouger d'un pixel.
    if (el.showPopover) el.popover = "manual"; else el.style.position = "absolute";
    // Dans une fenêtre ouverte, tout ce qui est dehors est inerte.
    (term.closest("dialog") || document.body).append(el);
    if (el.showPopover) el.showPopover();
    place(el, term);
    el.addEventListener("pointerleave", (e) => { if (e.pointerType === "mouse") later(); });
    el.addEventListener("pointerenter", () => clearTimeout(timer));
    tip = el;
    anchor = term;
    term.setAttribute("aria-expanded", "true");
    if (takeFocus) link.focus({ preventScroll: true });
  }
  // Sous le terme s'il y a la place, sinon au-dessus ; toujours dans la zone de
  // contenu, donc jamais sous l'heure ni la caméra du téléphone.
  function place(el, term) {
    const box = term.closest("dialog > *") || document.getElementById("main-content") || document.documentElement;
    const zone = box.getBoundingClientRect(), r = term.getClientRects()[0] || term.getBoundingClientRect(), edge = 12, gap = 6;
    el.style.maxInlineSize = Math.min(340, zone.width - 2 * edge) + "px";
    const w = el.offsetWidth, h = el.offsetHeight;
    const below = r.bottom + gap + h <= Math.min(zone.bottom, window.innerHeight) - edge;
    el.style.left = Math.round(Math.max(zone.left + edge, Math.min(r.left, zone.right - edge - w))) + "px";
    el.style.top = Math.round(below ? r.bottom + gap : Math.max(edge, r.top - gap - h)) + "px";
    spot = r.top;
  }
  const later = () => { clearTimeout(timer); timer = setTimeout(hide, 220); };
  const termAt = (e) => (e.target && e.target.closest ? e.target.closest(".wiki-term") : null);

  function start() {
    // Souris : au survol, après un court instant. Doigt et clavier : à l'appui.
    document.addEventListener("pointerover", (e) => {
      const term = e.pointerType === "mouse" ? termAt(e) : null;
      if (!term) return;
      clearTimeout(timer);
      if (term !== anchor) timer = setTimeout(() => show(term), 140);
    });
    document.addEventListener("pointerout", (e) => { if (e.pointerType === "mouse" && termAt(e)) later(); });
    document.addEventListener("pointerdown", (e) => { if (tip && !tip.contains(e.target) && termAt(e) !== anchor) hide(); });
    document.addEventListener("click", (e) => {
      const term = termAt(e);
      if (term && term === anchor && e.pointerType !== "mouse") hide();
      else if (term) show(term);
    });
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && tip) { e.preventDefault(); e.stopPropagation(); hide(true); return; }
      const term = e.key === "Enter" || e.key === " " ? termAt(e) : null;
      if (term) { e.preventDefault(); show(term, true); }
    }, true);
    // Le terme s'en va : l'info-bulle aussi. Un défilement qui le laisse en
    // place (ailleurs dans la page, ou un ajustement du navigateur) ne la ferme pas.
    document.addEventListener("scroll", () => {
      if (tip && (!anchor.isConnected || Math.abs((anchor.getClientRects()[0] || anchor.getBoundingClientRect()).top - spot) > 6)) hide();
    }, { capture: true, passive: true });
    window.addEventListener("resize", () => hide());
    window.addEventListener("hashchange", () => hide());

    // Un texte arrive avec son onglet ou avec ses données : on repasse après
    // chaque changement de la page, le calme revenu.
    let wait = 0;
    const soon = () => {
      if (!wait) wait = setTimeout(() => { wait = 0; try { scan(); } catch (e) { console.warn("[wiki] termes", e); } }, 250);
    };
    new MutationObserver(soon).observe(document.body, { childList: true, characterData: true, subtree: true });
    soon();
  }
  if (document.readyState === "complete") setTimeout(start, 600);
  else window.addEventListener("load", () => setTimeout(start, 600));
})();
