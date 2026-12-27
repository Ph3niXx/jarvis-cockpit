// cockpit/ui.jsx
// Boîte à outils commune aux 28 onglets : un seul en-tête, un seul bouton, une
// seule fiche. Tout sort par window.UI ; les classes (u-*) sont dans
// cockpit/ui.css, les couleurs et les mesures dans cockpit/tokens.css.
// Mode d'emploi : docs/architecture/design-system.md.
//
// Trois règles :
// - un onglet ne redessine pas une pièce qui existe ici ;
// - le DOM ne dépend pas de la largeur : plier ou déplier le téléphone ne
//   remonte aucun composant (saisie, défilement et dépliages sont conservés),
//   seul le CSS change la mise en page ;
// - une couleur d'état s'accompagne toujours d'un mot ou d'un pictogramme.
(function () {
  const { useState, useEffect, useLayoutEffect, useRef, useId } = React;

  const cx = (...parts) => parts.filter(Boolean).join(" ");
  const Ico = window.Icon;

  // ── Nombres et dates, à la française ──────────────────────────────────
  // Une valeur absente s'écrit « – » (demi-cadratin), jamais 0.
  const NONE = "–";
  const isNum = (v) => (typeof v === "number" || (typeof v === "string" && v.trim() !== "")) && Number.isFinite(Number(v));
  const nfCache = {};
  const nf = (min, max) => (nfCache[min + "/" + max] = nfCache[min + "/" + max]
    || new Intl.NumberFormat("fr-FR", { minimumFractionDigits: min, maximumFractionDigits: max, signDisplay: "negative" }));   // jamais « -0 »
  const fmt = {
    none: NONE,
    // 154500 → « 154 500 » ; fmt.n(2.456, 1) → « 2,5 »
    n: (v, digits = 0) => (isNum(v) ? nf(digits, digits).format(Number(v)) : NONE),
    // 0.0246 → « 2,5 % »
    pct: (ratio, digits = 0) => (isNum(ratio) ? nf(0, digits).format(Number(ratio) * 100) + "\u00a0%" : NONE),
    // +156 / −12 : le signe moins est le vrai (U+2212)
    signed: (v, digits = 0) => {
      if (!isNum(v)) return NONE;
      const x = Number(v), s = nf(0, digits).format(Math.abs(x));
      return (/[1-9]/.test(s) ? (x > 0 ? "+" : "−") : "") + s;
    },
    plural: (n, one, many) => fmt.n(n) + " " + (Math.abs(Number(n)) >= 2 ? (many || one + "s") : one),
    // « mardi 22 décembre », « 22 déc. », « 17 h 35 » (d'un seul tenant)
    day: (d) => safeDate(d, { weekday: "long", day: "numeric", month: "long" }),
    dayShort: (d) => safeDate(d, { day: "numeric", month: "short" }),
    // « 22 décembre », avec l'année si ce n'est pas celle en cours, d'un seul tenant.
    date: (d) => {
      const x = toDate(d), now = x && x.getFullYear() === new Date().getFullYear();
      return x ? fmt.tie(safeDate(x, { day: "numeric", month: "long", year: now ? undefined : "numeric" })) : NONE;
    },
    time: (d) => {
      const x = toDate(d);
      return x ? x.getHours() + "\u00a0h\u00a0" + String(x.getMinutes()).padStart(2, "0") : NONE;
    },
    // Quand un article est paru : « 16 h 07 », « hier à 9 h 12 », « samedi à
    // 9 h 12 », « 4 déc. », « 2 mars 2015 ». Sans heure connue, le jour seul.
    when: (d, now) => {
      const x = toDate(d), ref = now ? toDate(now) : new Date(), start = (shift) => new Date(ref.getFullYear(), ref.getMonth(), ref.getDate() + shift);
      if (!x) return NONE;
      if (x < start(-300)) return safeDate(x, { day: "numeric", month: "short", year: "numeric" });
      if (x < start(-6)) return fmt.dayShort(x);
      const today = x >= start(0), day = today ? "aujourd'hui" : x >= start(-1) ? "hier" : safeDate(x, { weekday: "long" });
      return /^\d{4}-\d\d-\d\d$/.test(d) ? day : today ? fmt.time(x) : day + " à " + fmt.time(x);
    },
    // Une phrase venue de la base : guillemets et ponctuation double ne partent
    // pas seuls à la ligne. `tie` tient un fait entier d'un seul bloc.
    typo: (s) => String(s === null || s === undefined ? "" : s).replace(/« /g, "«\u00a0").replace(/ (?=[»?!;:%€$])/g, "\u00a0"),
    tie: (s) => String(s).replace(/ /g, "\u00a0"),
    // Dans un grand titre, l'apostrophe droite se lit comme une faute ; le texte
    // courant garde celle du clavier. Un titre qui n'est pas du texte passe tel quel.
    apos: (s) => (typeof s === "string" ? s.replace(/(\p{L})'(?=\p{L})/gu, "$1\u2019") : s),
    // Un texte écrit par une routine, en HTML filtré ou en clair : ses tirets
    // cadratins deviennent des virgules, ou rien en bout de phrase, et « 07h38 »
    // s'écrit « 7 h 38 », comme partout.
    prose: (s) => fmt.typo(String(s === null || s === undefined ? "" : s)
      .replace(/(^|<p>|<br\s*\/?>)\s*\u2014\s*/g, "$1").replace(/\s*\u2014\s*(<\/p>|$)/g, "$1")
      .replace(/([.,:;!?…])((?:<\/\w+>)*)\s*\u2014\s*/g, "$1$2 ").replace(/\s*\u2014\s*/g, ", ")
      .replace(/\b0?(\d{1,2})h(\d\d)?\b/g, (_, h, m) => h + "\u00a0h" + (m ? "\u00a0" + m : ""))),
    // Un nom de code garde sa minuscule : « on_failure », « maxTurns », « iPhone ».
    capital: (s) => (!s || /^[a-z]+[_A-Z(]/.test(s) ? s : s.charAt(0).toUpperCase() + s.slice(1)),
    // Ancienneté : « à l'instant », « il y a 12 min », « il y a 5 h », « il y a 3 j »
    ago: (d, now) => {
      const x = toDate(d);
      if (!x) return NONE;
      const min = Math.round(((now ? toDate(now).getTime() : Date.now()) - x.getTime()) / 60000);
      if (min < 1) return "à l'instant";
      const [n, unit] = min < 60 ? [min, "min"] : min < 48 * 60 ? [Math.round(min / 60), "h"] : [Math.round(min / 1440), "j"];
      return "il y a " + n + "\u00a0" + unit;
    },
  };
  function toDate(d) {
    if (d === null || d === undefined || d === "") return null;
    // « 2026-12-22 » est un jour local, pas minuit UTC (la veille au soir ici).
    const m = typeof d === "string" && /^(\d{4})-(\d{2})-(\d{2})$/.exec(d);
    const x = m ? new Date(+m[1], +m[2] - 1, +m[3]) : new Date(d);
    return isNaN(x.getTime()) ? null : x;
  }
  const dfCache = {};   // reconstruit à chaque date, un formateur coûte vingt fois plus
  function safeDate(d, opts) {
    const x = toDate(d);
    if (!x) return NONE;
    const k = JSON.stringify(opts), s = (dfCache[k] = dfCache[k] || new Intl.DateTimeFormat("fr-FR", opts)).format(x);
    return x.getDate() === 1 ? s.replace(/(^|\s)1(?=\s)/, "$11er") : s;   // « 1er janvier »
  }

  // ── Petits outils d'état ──────────────────────────────────────────────
  // Ce qu'une autre fenêtre du cockpit écrit sur l'appareil arrive aussi ici :
  // sans cela, le geste suivant effacerait le sien.
  function useOtherWindow(key, read) {
    useEffect(() => {
      const sync = (e) => { if (e.key === key) read(); };
      window.addEventListener("storage", sync);
      return () => window.removeEventListener("storage", sync);
    }, [key]);
  }
  // État gardé sur l'appareil (localStorage), lu une fois au montage.
  function useStored(key, initial) {
    const read = () => {
      try {
        const raw = localStorage.getItem(key);
        return raw === null ? initial : JSON.parse(raw);
      } catch { return initial; }
    };
    const [value, setValue] = useState(read);
    useOtherWindow(key, () => setValue(read()));
    useEffect(() => { try { localStorage.setItem(key, JSON.stringify(value)); } catch {} }, [key, value]);
    return [value, setValue];
  }
  // La vue d'un onglet (filtre, recherche, choix) l'attend dix minutes quand on le
  // quitte : le geste retour ramène à la ligne lue, elle doit y être encore. Gardée le
  // temps de la page, jamais sur l'appareil. `aimed` : un lien vise un autre endroit,
  // on repart de `start` (une valeur, ou la fonction qui la donne).
  const views = new Map(), STAY = 600000;
  function useKept(name, start, aimed = false) {
    const [value, setValue] = useState(() => {
      const left = views.get(name);
      if (!aimed && left && Date.now() - left.at < STAY) return left.value;
      return typeof start === "function" ? start() : start;
    });
    const live = useRef(value);
    live.current = value;
    useEffect(() => () => { views.set(name, { value: live.current, at: Date.now() }); }, []);
    return [value, setValue];
  }

  // Un texte commencé, gardé sur l'appareil par clé (« jobs.note:12 ») : un autre
  // onglet, un envoi refusé ou un rechargement ne l'efface pas. Oublié deux mois,
  // il s'en va.
  const DRAFTS = "drafts", DRAFT_DAYS = 60;
  function readDrafts() {
    try {
      const since = Date.now() - DRAFT_DAYS * 864e5;
      return Object.entries(JSON.parse(localStorage.getItem(DRAFTS)) || {}).filter(([, d]) => d && d.at > since);
    } catch { return []; }
  }
  const drafts = {
    // Ce qui est gardé sous un préfixe, par fin de clé.
    under: (prefix) => Object.fromEntries(readDrafts().filter(([key]) => key.startsWith(prefix)).map(([key, d]) => [key.slice(prefix.length), d.value])),
    // Rien, un texte vide, ou revenu à celui d'où il part (`from`), efface.
    keep(key, value) {
      const others = readDrafts().filter(([k]) => k !== key);
      const empty = value === undefined || value === null || value === "" || (value.from !== undefined && value.text.trim() === value.from);
      try { localStorage.setItem(DRAFTS, JSON.stringify(Object.fromEntries(empty ? others : [...others, [key, { at: Date.now(), value }]]))); } catch {}
    },
    // La correction d'un texte part d'une version (`from`), et la base en a peut-être
    // une autre (`now`). Intacte, elle la prend ; entamée, elle reste, et `moved` est
    // la phrase à montrer avant d'enregistrer par-dessus.
    follow({ text, from }, now) {
      if (now !== from && text.trim() === from) return { text: now, from: now, moved: null };
      return { text, from, moved: now === from || now === text.trim() ? null : "Ce texte a changé entre-temps\u00a0: enregistrer le remplacera." };
    },
  };

  function useMedia(query) {
    const [on, setOn] = useState(() => !!(window.matchMedia && window.matchMedia(query).matches));
    useEffect(() => {
      if (!window.matchMedia) return;
      const mq = window.matchMedia(query);
      const sync = () => setOn(mq.matches);
      sync();
      mq.addEventListener("change", sync);
      return () => mq.removeEventListener("change", sync);
    }, [query]);
    return on;
  }

  // Largeur réelle d'un élément : pour dessiner un graphique à sa taille.
  // [ref, largeur] ; 0 tant que rien n'est mesuré.
  function useWidth() {
    const ref = useRef(null);
    const [w, setW] = useState(0);
    useLayoutEffect(() => {
      const el = ref.current;
      if (!el) return;
      const read = () => setW(Math.round(el.getBoundingClientRect().width));
      read();
      if (!window.ResizeObserver) return;
      const ro = new ResizeObserver(read);
      ro.observe(el);
      return () => ro.disconnect();
    }, []);
    return [ref, w];
  }

  // Le haut visible d'une zone qui défile : celui de la page est sous la bande que
  // la coque pose derrière l'heure.
  const topOf = (box) => box.getBoundingClientRect().top + ((box.id === "main-content" && parseFloat(getComputedStyle(box).getPropertyValue("--safe-t"))) || 0);

  // Où en est la lecture dans une zone qui défile : le premier bloc visible, et
  // la part déjà passée. Un nombre de pixels ne survit pas à un changement de
  // largeur, un paragraphe si.
  // `touched` : la bande touchée en dernier.
  function markPlace(box, touched) {
    if (box.scrollTop < 8) return null;
    const area = box.getBoundingClientRect(), top = topOf(box);
    // Page à deux colonnes : celle qu'on touchait, sinon la plus haute, celle
    // qu'on fait défiler. Une colonne arrêtée à son bas attend l'autre : le doigt
    // posé sur elle fait avancer l'autre, et c'est l'autre qu'on lit.
    const bands = [...box.querySelectorAll(".u-band")].filter((b) => { const r = b.getBoundingClientRect(); return r.height && r.bottom > top && r.top < area.bottom; });
    const waits = (b) => box.scrollTop > b.offsetHeight - box.clientHeight + 1 && bands.some((o) => o.offsetHeight > b.offsetHeight && o.getBoundingClientRect().top <= top);
    let el = bands.includes(touched) && !waits(touched) ? touched : bands.sort((a, b) => b.offsetHeight - a.offsetHeight)[0] || box;
    for (;;) {
      // Un en-tête collé reste à l'écran : il ne dit pas où l'on en est.
      const next = [...el.children].find((c) => { const r = c.getBoundingClientRect(); return r.height && r.bottom > top + 1 && getComputedStyle(c).position !== "sticky"; });
      if (!next || /^inline/.test(getComputedStyle(next).display)) break;
      el = next;
    }
    return el === box ? null : { el, ...spot(box, el) };
  }
  // Où un bloc se tient dans la zone qui défile, et de quoi l'y remettre.
  function spot(box, el) {
    const r = el.getBoundingClientRect(), top = topOf(box);
    return { at: Math.max(0, r.top - top), part: r.top < top ? (top - r.top) / r.height : 0 };
  }
  function bringTo(box, el, { at, part }) {
    const r = el.getBoundingClientRect();
    box.scrollTop += r.top - topOf(box) - at + part * r.height;
  }
  // Une zone suivie retient sa place à chaque défilement ; back() y ramène. Les
  // zones affichées (la page, la fenêtre ouverte) sont dans `kept` : measureRoom
  // les ramène toutes quand la largeur change. Le défilement que back() provoque
  // n'est pas une lecture : si cette largeur ne peut pas montrer la ligne au même
  // endroit, la place retenue reste la bonne pour la suivante.
  const kept = new Set();
  function keepPlace(box) {
    let place = null, timer = 0, touched = null, put = null;
    box.addEventListener("pointerdown", (e) => { touched = e.target.closest(".u-band"); }, { passive: true });
    box.addEventListener("scroll", () => {
      if (put !== null && Math.abs(box.scrollTop - put) < 2) return;
      put = null;
      clearTimeout(timer);
      timer = setTimeout(() => { place = markPlace(box, touched); }, 120);
    }, { passive: true });
    return {
      mark: () => markPlace(box, touched),
      forget() { clearTimeout(timer); place = put = null; },
      back() {
        clearTimeout(timer);
        // Un bloc que cette largeur ne montre plus : son premier parent visible.
        let el = place && box.contains(place.el) ? place.el : box;
        while (el !== box && !el.getBoundingClientRect().height) el = el.parentElement;
        if (el === box) return;
        bringTo(box, el, el === place.el ? place : { at: 0, part: 0 });
        put = box.scrollTop;
      },
    };
  }

  // Un marque-page : où en est l'onglet qu'on quitte. Rend la fonction qui y ramène,
  // l'onglet redessiné entre-temps : à la même ligne, reconnue à son texte, que le
  // téléphone ait été plié ou non ; à défaut, à la même hauteur ou à la même part de la
  // zone (la page, ou la liste qui défile à côté de la fiche ; `box` en nomme une
  // autre, au départ comme au retour). Une date ou un mot se répète : on retient la
  // ligne entière.
  function bookmark(box = scroller()) {
    const { scrollTop: top, clientWidth: width, scrollHeight: height } = box;
    const seen = room.keep && box.id === "main-content" ? room.keep.mark() : markPlace(box);
    let el = seen && (seen.el.closest("li, tr") || seen.el);
    while (el && el !== box && el.textContent.length < 20) el = el.parentElement;
    const line = el && el !== box && { tag: el.tagName, text: el.textContent, ...spot(box, el) };
    return (box = scroller()) => {
      const same = box.clientWidth === width, far = (e) => Math.abs(e.getBoundingClientRect().top - topOf(box));
      box.scrollTop = same ? top : (top / height) * box.scrollHeight;
      if (!line) return;
      // Le même texte, ou le même début : une ligne peut en dire plus sur un grand écran.
      const like = (n) => [...box.querySelectorAll(line.tag)].filter((e) => e.textContent.slice(0, n) === line.text.slice(0, n) && e.getClientRects().length).sort((a, b) => far(a) - far(b))[0];
      const el = like(Infinity) || like(24);
      if (el) bringTo(box, el, line);
    };
  }

  // Plier ou déplier le téléphone, dans les pages dont la fiche reste en place
  // (Miroir, Top). Sous 800 px c'est la page qui défile, la fiche puis la liste ;
  // au-delà, chacune de son côté. On retient le paragraphe lu et la bande vue de la
  // liste, pour y revenir une fois que le kit a remis la page en place (trois
  // images). Sans rien à retrouver, la liste repart du haut, l'élément choisi en vue.
  function useSamePlace() {
    const fiche = useRef(null);
    useEffect(() => {
      const main = document.getElementById("main-content");
      if (!main || !window.ResizeObserver) return;
      let width = main.clientWidth, settled = width, place = null, list = null, put = null, timer = 0, frame = 0;
      const zone = () => (width >= 800 ? fiche.current : main);
      const chosen = () => main.querySelector(".u-strip.is-on");
      const tops = () => [main, fiche.current].map((el) => (el ? el.scrollTop : 0));
      // Le premier de ces blocs encore en vue, et où il se tient dans la zone.
      const first = (box, blocks) => {
        const top = topOf(box), el = box.scrollTop > 8 && [...blocks].find((e) => e.getBoundingClientRect().bottom > top + 8);
        return el ? { el, ...spot(box, el) } : null;
      };
      const bring = (box, p) => bringTo(box, p.el, p);
      const note = () => {
        clearTimeout(timer);
        timer = setTimeout(() => {
          const box = zone();
          if (!box || !fiche.current || (put && tops().every((y, i) => Math.abs(y - put[i]) < 2))) return;   // la place rendue, pas un geste
          put = null;
          place = first(box, fiche.current.querySelectorAll("h2, p, li"));
          const strip = box === main && place ? null : first(main, main.querySelectorAll(".u-strip"));
          list = strip && { ...strip, on: chosen() };
        }, 120);
      };
      const restore = () => {
        const box = zone(), turned = (settled >= 800) !== (width >= 800);
        const live = (p) => (p && p.el.getClientRects().length ? p : null), p = live(place), l = live(list);
        settled = width;
        if (!box || !(p || l || (turned && box === main))) return;
        if (turned || box === main) main.scrollTop = 0;
        if (l && (box !== main || !p)) bring(main, l);
        const on = turned && box !== main && chosen();
        if (on && !(l && l.on === on)) on.scrollIntoView({ block: "nearest" });
        if (p) bring(box, p);
        put = tops();
      };
      const after = (images, fn) => { frame = requestAnimationFrame(() => (images > 1 ? after(images - 1, fn) : fn())); };
      // La largeur peut changer en deux temps (la fenêtre, puis la colonne de
      // l'heure) : on attend le dernier.
      const ro = new ResizeObserver(() => {
        if (main.clientWidth === width) return;
        width = main.clientWidth;
        clearTimeout(timer);
        cancelAnimationFrame(frame);
        after(3, restore);
      });
      ro.observe(main);
      main.addEventListener("scroll", note, { capture: true, passive: true });
      return () => { ro.disconnect(); clearTimeout(timer); cancelAnimationFrame(frame); main.removeEventListener("scroll", note, true); };
    }, []);
    return fiche;
  }

  // Place disponible dans la zone de contenu, aux mêmes paliers que ui.css :
  // 0 Duo fermé, 1 (620) Duo ouvert en portrait, 2 (800) Duo ouvert en paysage,
  // 3 (1080) PC, 4 (1500) grand écran. À n'utiliser que si le CSS ne suffit pas.
  // La même mesure remet la lecture en place quand on plie ou déplie le
  // téléphone (les changements de hauteur seule n'y touchent pas).
  const room = { value: null, subs: new Set(), ro: null, width: 0 };
  function measureRoom() {
    const el = document.getElementById("main-content");
    const w = el ? el.clientWidth : window.innerWidth;
    const next = w >= 1500 ? 4 : w >= 1080 ? 3 : w >= 800 ? 2 : w >= 620 ? 1 : 0;
    if (el && !room.ro && window.ResizeObserver) { kept.add(room.keep = keepPlace(el)); room.ro = new ResizeObserver(measureRoom); room.ro.observe(el); }
    if (room.width && Math.abs(w - room.width) > 60) requestAnimationFrame(() => requestAnimationFrame(() => kept.forEach((k) => k.back())));
    room.width = w;
    if (next === room.value) return;
    room.value = next;
    room.subs.forEach((fn) => fn(next));
  }
  function useRoom() {
    const [v, set] = useState(() => { measureRoom(); return room.value; });
    useLayoutEffect(() => {
      room.subs.add(set);
      measureRoom();
      set(room.value);
      return () => { room.subs.delete(set); };
    }, []);
    return v;
  }

  // La zone qui défile : .main (cockpit/shell.css), jamais la fenêtre. À la
  // souris, dans une page « liste et fiche », c'est la liste (cockpit/ui.css).
  function scroller() {
    const main = document.getElementById("main-content");
    return (main && [...main.querySelectorAll(".u-page.is-list > .u-band:not(.u-pane)")].find((b) => getComputedStyle(b).overflowY === "auto")) || main;
  }
  // Un défilement doux, ou immédiat quand l'appareil demande moins de mouvement.
  const glide = () => (window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth");
  function toTop(smooth) {
    const el = scroller();
    if (el) el.scrollTo({ top: 0, behavior: smooth ? glide() : "instant" });
  }
  // Déplier ou replier la liste (ou le tableau) qui précède un bouton. Repliée, la
  // page remonte d'autant : le bouton reste sous le doigt. Dépliée au clavier, le
  // focus va à la première ligne ajoutée, pas au bouton parti plus bas.
  const LINKS = "a[href], button:not([disabled]), summary", ROWS = "li, tr, details";
  const unfold = (change) => (e) => {
    const btn = e.currentTarget, keys = e.detail === 0;
    const area = btn.previousElementSibling ? btn.parentElement : btn.parentElement.parentElement;
    // Les lignes au-dessus du bouton, sans celles qu'une autre ligne contient.
    const rows = () => [...area.querySelectorAll("li, tbody > tr, details")].filter((r) => {
      const outer = r.parentElement.closest(ROWS);
      return (!outer || outer === area || !area.contains(outer)) && (!btn.isConnected || btn.compareDocumentPosition(r) & Node.DOCUMENT_POSITION_PRECEDING);
    });
    const top = btn.getBoundingClientRect().top, had = rows().length;
    let box = area;
    while (box && !(box.scrollHeight > box.clientHeight && /auto|scroll/.test(getComputedStyle(box).overflowY))) box = box.parentElement;
    ReactDOM.flushSync(change);
    const added = rows()[had];
    if (keys && (added || !btn.isConnected)) {
      const row = added || area, to = (added && added.querySelector(LINKS)) || row;
      if (to === row) row.tabIndex = -1;
      to.focus({ preventScroll: !added });
    } else if (!added && box && btn.isConnected) box.scrollTop += Math.min(0, btn.getBoundingClientRect().top - top);
  };
  // Une barre posée au bas de l'écran après un message bref : il remonte au-dessus.
  // ref={dock} sur cette barre.
  const dock = (el) => { const said = el && document.getElementById("cockpit-toast-root"); if (said && said.firstChild) window.cockpitToastPlace(); };

  // Espace et Page suivante défilent l'élément qui a le focus : à la première
  // touche, il passe à ce qui défile, la page ou sa liste.
  // Dans une fenêtre qui vient de s'ouvrir, c'est son contenu.
  window.addEventListener("keydown", (e) => {
    const at = document.activeElement, sheet = at.matches(".u-sheet-box");
    if (!/^(Page(Up|Down)|Home|End|Arrow(Up|Down)| )$/.test(e.key) || !(sheet || /^(BODY|MAIN)$/.test(at.tagName))) return;
    const box = sheet ? at.querySelector(".u-sheet-body") : scroller();
    if (box && box !== document.activeElement) { box.tabIndex = -1; box.focus({ preventScroll: true }); }
  }, true);

  // Articles déjà lus, partagés par tous les onglets (localStorage
  // « read-articles »). [lus, marquer, démarquer] ; marquer(ids, infos) et
  // démarquer(ids) rendent chacun la fonction qui annule. Marquer sans infos,
  // c'est avoir ouvert l'article : gardé, ou devenu une idée, il le reste ;
  // passé dans la Revue, il devient lu. Avec des infos, elles remplacent tout.
  // Au bout de quatre mois, seuls les articles gardés restent : plus aucun onglet
  // n'affiche les autres.
  const READ_KEY = "read-articles", READ_DAYS = 120;
  let unsaved = null;   // stockage plein ou interdit : gardé jusqu'à la fermeture de la page
  const readers = new Set();   // tous ceux qui l'affichent : la liste et le compte des non lus bougent ensemble
  const readNow = () => { if (unsaved) return unsaved; try { return JSON.parse(localStorage.getItem(READ_KEY) || "{}") || {}; } catch { return {}; } };
  // Anciennes marques, reprises une fois pour toutes : la Veille avait sa propre
  // clé, et « Garder » écrivait { action: "save" }.
  try {
    const old = JSON.parse(localStorage.getItem("veille-read-state") || "null"), all = readNow();
    const saved = Object.values(all).filter((e) => e && e.action === "save");
    Object.entries(old || {}).forEach(([id, state]) => {
      if (state === "archived") all[id] = { ts: 0, ...all[id], archived: true };
      else if (state === "read" && !all[id]) all[id] = { ts: 0 };
    });
    saved.forEach((e) => { delete e.action; e.kept = true; });
    if (old || saved.length) { localStorage.setItem(READ_KEY, JSON.stringify(all)); localStorage.removeItem("veille-read-state"); }
  } catch {}
  function useRead() {
    const [map, setMap] = useState(readNow);
    useOtherWindow(READ_KEY, () => setMap(readNow()));
    useLayoutEffect(() => { readers.add(setMap); return () => { readers.delete(setMap); }; }, []);
    const write = (next) => {
      for (const [id, e] of Object.entries(next)) if (e && e.ts && e.ts < Date.now() - READ_DAYS * 86400000 && !e.kept) delete next[id];
      try { localStorage.setItem(READ_KEY, JSON.stringify(next)); unsaved = null; } catch { unsaved = next; }
      readers.forEach((set) => set(next));
    };
    const change = (ids, entry, opened) => {
      const before = readNow(), next = { ...before }, list = [].concat(ids).filter(Boolean);
      list.forEach((id) => {
        const was = opened && next[id];
        if (!entry) delete next[id];
        else if (!was) next[id] = { ts: Date.now(), ...entry };
        else if (was.action === "skip") { const { action, ...rest } = was; next[id] = { ...rest, ts: Date.now() }; }
      });
      write(next);
      // N'annule que ces articles-là ; rouvert ou gardé entre-temps, un article
      // reste comme on l'a laissé.
      return () => {
        const now = readNow();
        list.forEach((id) => {
          if ((now[id] || {}).ts !== (next[id] || {}).ts) return;
          if (before[id]) now[id] = before[id]; else delete now[id];
        });
        write(now);
      };
    };
    return [map, (ids, extra) => change(ids, { ...extra }, !extra), (ids) => change(ids, null)];
  }

  // Le vote sur un article choisi remonte dans article_feedback, que
  // pipelines/veille_picks.py relit pour réécrire ses règles de sélection.
  // Rend [votes, voter] : votes[id] = { verdict, reason } ; `day` est le jour
  // de la sélection votée, le matin c'est celle de la veille qui est à l'écran.
  // `data.article_feedback` reste à jour pour les autres onglets.
  function useVotes(data) {
    const [votes, setVotes] = useState(() => Object.fromEntries((data.article_feedback || []).map((f) => [f.article_id, { verdict: f.verdict, reason: f.reason || null }])));
    // `over` : ne remplacer que ce vote-là ; un autre, donné entre-temps, reste.
    const put = (id, vote, over) => setVotes((v) => { if (over && v[id] !== over) return v; const n = { ...v }; if (vote) n[id] = vote; else delete n[id]; return n; });
    const send = async (id, day, verdict, reason = null) => {
      if (!id) return;
      const before = votes[id], mine = { verdict, reason };
      put(id, mine);
      try {
        await window.sb.write("POST", "article_feedback?on_conflict=article_id",
          [{ article_id: id, verdict, reason, pick_date: day || new Date().toISOString().slice(0, 10) }], "resolution=merge-duplicates");
        data.article_feedback = [{ article_id: id, verdict, reason }].concat((data.article_feedback || []).filter((f) => f.article_id !== id));
        track("veille_feedback", { verdict, reason });
      } catch (e) {
        // Un vote qu'on croit enregistré et qui ne l'est pas fausse le tri.
        put(id, before, mine);
        toast("Vote non enregistré, réessaie.", { kind: "error" });
      }
    };
    return [votes, send];
  }

  // La fenêtre du dessus : celle qui tient le curseur, sinon la dernière ouverte.
  const front = () => { const open = [...document.querySelectorAll("dialog[open]")]; return open.find((d) => d.contains(document.activeElement)) || open.pop() || null; };

  // Raccourcis d'un onglet : { "j": fn, "ArrowDown": fn }. Muets pendant une
  // saisie, ou avec Ctrl, Alt ou Cmd. Muets aussi sous une fenêtre, sauf celle
  // qui contient `inside` : la fiche de l'onglet, quand elle s'ouvre par-dessus.
  function useKeys(map, inside) {
    const last = useRef(map);
    last.current = map;
    useEffect(() => {
      const onKey = (e) => {
        if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey) return;
        if (e.repeat && !/^(Arrow|[jk]$)/i.test(e.key)) return;   // tenue, « S » garderait vingt articles
        const t = e.target;
        if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;
        const box = front();
        if (box && !(inside && box.querySelector(inside))) return;
        const fn = last.current[e.key] || last.current[e.key.toLowerCase()];
        if (fn && fn(e) !== false) e.preventDefault();
      };
      window.addEventListener("keydown", onKey);
      return () => window.removeEventListener("keydown", onKey);
    }, []);
  }

  const toast = (msg, opts) => (window.cockpitToast ? window.cockpitToast(msg, opts) : undefined);   // rend de quoi le fermer
  const track = (type, payload) => { try { if (window.track) window.track(type, payload); } catch {} };

  // Copie un texte et rend la voie prise : « clipboard », « legacy » (l'ancienne
  // commande du navigateur), null s'il refuse. Rien ne quitte l'appareil.
  async function clip(text) {
    try {
      if (!navigator.clipboard || !window.isSecureContext) throw new Error("presse-papiers indisponible");
      await navigator.clipboard.writeText(text);
      return "clipboard";
    } catch {
      const area = document.createElement("textarea"), from = document.activeElement;
      area.value = text;
      area.setAttribute("readonly", "");
      area.style.cssText = "position:fixed;opacity:0";
      (front() || document.body).appendChild(area);
      area.select();
      let ok = false;
      try { ok = document.execCommand("copy"); } catch {}
      area.remove();
      if (from && from.focus) from.focus({ preventScroll: true });
      return ok ? "legacy" : null;
    }
  }
  // La même, qui le dit.
  async function copy(text, done = "Copié") {
    const way = await clip(text);
    if (!way) toast("Copie refusée par le navigateur.", { kind: "error" });
    else if (done) toast(done);
    return way;
  }
  // Enregistre un fichier fabriqué ici (CSV, JSON) et rend sa taille. Le BOM fait
  // lire les accents d'un CSV à Excel. L'adresse vit 30 s : Safari met du temps à
  // lire le fichier.
  function download(name, text, type = "text/csv;charset=utf-8") {
    const blob = new Blob([/csv/.test(type) ? "\ufeff" + text : text], { type }), url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
    return blob.size;
  }
  // Des rangées de cases vers le texte d'un CSV, séparées par le point-virgule
  // qu'attend un Excel en français. Un texte qui commence par « = », « + », « - »
  // ou « @ » y serait lu comme une formule : une apostrophe l'en empêche. Les
  // nombres restent des nombres.
  const csvCell = (v) => {
    const s = v === null || v === undefined ? "" : (typeof v === "string" && /^[=+\-@\t\r]/.test(v) ? "'" : "") + String(v);
    return /[";\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const csv = (rows) => rows.map((r) => r.map(csvCell).join(";")).join("\n");

  // Du HTML écrit ailleurs (une routine, un brief), prêt à afficher : la mise en
  // forme d'abord, le filtre ensuite. Dans l'autre ordre, une retouche peut
  // refaire une balise active de ce que le filtre avait laissé passer inerte. Il
  // ne reste que des paragraphes, des listes et des emphases, sans un attribut ;
  // si le filtre manque, des paragraphes de texte.
  function safeProse(html) {
    const text = fmt.prose(html), purify = window.DOMPurify;
    if (purify && purify.sanitize) return purify.sanitize(text, { ALLOWED_TAGS: ["p", "strong", "em", "br", "ul", "li"], ALLOWED_ATTR: [], ALLOW_DATA_ATTR: false, ALLOW_ARIA_ATTR: false });
    return text.split(/<\/(?:p|li)>/i).map((p) => p.replace(/<[^>]*>/g, " ").replace(/[<>]/g, "").replace(/\s+/g, " ").trim()).filter(Boolean).map((p) => `<p>${p}</p>`).join("");
  }

  // ── Structure d'un onglet ─────────────────────────────────────────────
  function Page({ className, children, ...rest }) {
    useLayoutEffect(measureRoom, []);   // la reprise de lecture au pliage, même sans useRoom
    return <div className={cx("u-page", className)} {...rest}>{children}</div>;
  }

  // Une bande de matière sur toute la hauteur : "panel" (la tôle : l'onglet et
  // ses commandes), "paper" (la fiche : ce qu'on lit), "glass" (le verre).
  function Band({ on = "panel", as: As = "div", className, children, ...rest }) {
    return <As className={cx("u-band", "on-" + on, className)} {...rest}>{children}</As>;
  }
  // Un instrument : cadran de verre noir posé sur une bande. Chiffres et état.
  function Glass({ as: As = "section", label, className, children, ...rest }) {
    return <As className={cx("u-glass on-glass", className)} aria-label={label} {...rest}>{children}</As>;
  }

  // Ce que la coque glisse sous l'en-tête de l'onglet affiché (sources en
  // panne). Rempli par app.jsx, rendu par Head : tout onglet a donc un Head.
  const HeadSlot = React.createContext(null);

  // En-tête unique : un titre, une ligne qui dit l'essentiel, les actions. `meta` :
  // une phrase, sans point final ; en tableau, plusieurs, qui prennent alors le leur.
  // `said` : les collectes (pipeline_id) dont le titre dit déjà la panne ; la
  // coque ne les répète pas, et continue de signaler toutes les autres.
  function Head({ title, meta, actions, said, className, children }) {
    const slot = React.useContext(HeadSlot), lines = [].concat(meta).filter(Boolean);
    return (
      <header className={cx("u-head", className)}>
        <div className="u-head-text">
          <h1 className="u-title">{fmt.apos(title)}</h1>
          {lines.length ? <p className="u-meta">{lines.length < 2 ? lines[0] : lines.map((l, i) => <React.Fragment key={i}>{i ? " " : null}<span className="u-phrase">{l}.</span></React.Fragment>)}</p> : null}
        </div>
        {actions ? <div className="u-actions">{actions}</div> : null}
        {children}
        {slot ? slot(said || []) : null}
      </header>
    );
  }

  // Section titrée. `fold` ("open" ou "closed") la rend repliable sur les
  // petits écrans ; elle reste ouverte dès qu'il y a la place, et l'onglet
  // rouvert la retrouve comme on l'a laissée. Un seul élément <details> dans
  // les deux cas : rien n'est remonté. Dans une autre section, ou dans une
  // fiche qui porte déjà un nom, son titre descend d'un niveau pour les
  // lecteurs d'écran ; l'aspect ne change pas.
  const Level = React.createContext(2);
  function Section({ title, count, note, actions, fold, id, className, children, ...rest }) {
    const level = React.useContext(Level), H = "h" + Math.min(level, 6);
    const body = <Level.Provider value={level + 1}>{children}</Level.Provider>;
    const label = (
      <>
        <H className="u-h2">{fmt.apos(title)}{isNum(count) ? <span className="u-count">{fmt.n(count)}</span> : null}</H>
        {note ? <p className="u-note">{note}</p> : null}
      </>
    );
    if (!fold) {
      return (
        <section id={id} className={cx("u-section", className)} {...rest}>
          {title ? <div className="u-section-head"><div className="u-section-text">{label}</div>{actions ? <div className="u-actions">{actions}</div> : null}</div> : null}
          {title ? body : children}
        </section>
      );
    }
    return <Fold id={id} name={title} start={fold !== "closed"} label={label} actions={actions} className={className} {...rest}>{body}</Fold>;
  }
  // Le pli a son état à lui : une section qui ne devient repliable qu'en route (une
  // recherche effacée) part comme `fold` le dit, ou comme on l'avait laissée.
  function Fold({ name, start, label, actions, className, children, ...rest }) {
    const roomy = useMedia("(min-width: 640px)");
    const [open, setOpen] = useKept("pli," + name, start);
    // Lue au large, elle reste ouverte une fois le téléphone plié.
    useEffect(() => { if (roomy) setOpen(true); }, [roomy]);
    return (
      <details className={cx("u-section u-fold", roomy && "is-roomy", className)} open={roomy || open} {...rest}>
        <summary
          className="u-section-head"
          tabIndex={roomy ? -1 : undefined}
          onClick={(e) => { e.preventDefault(); if (!roomy) setOpen((v) => !v); }}
        >
          <div className="u-section-text">{label}</div>
          {actions ? <div className="u-actions" onClick={(e) => e.stopPropagation()}>{actions}</div> : null}
          <Ico name="chevron_down" size={20} className="u-fold-mark" />
        </summary>
        <div className="u-fold-body">{children}</div>
      </details>
    );
  }

  // ── Boutons et choix ──────────────────────────────────────────────────
  // kind : "quiet" (par défaut), "solid" (UNE action principale par écran),
  // "bare" (sans fond), "danger". `label` est obligatoire sans texte. `busy` :
  // les appuis sont ignorés, mais le bouton garde le focus du clavier.
  const Btn = React.forwardRef(function Btn({ kind = "quiet", size, icon, iconEnd, busy, href, label, className, children, disabled, ...rest }, ref) {
    const hasText = children !== undefined && children !== null && children !== false && children !== "";
    const cls = cx("u-btn", "is-" + kind, size && "is-" + size, !hasText && "is-icon", busy && "is-busy", className);
    const body = (
      <>
        {icon ? <Ico name={icon} size={size === "sm" ? 16 : 18} /> : null}
        {hasText ? <span className="u-btn-text">{children}</span> : null}
        {iconEnd ? <Ico name={iconEnd} size={16} /> : null}
      </>
    );
    if (href) return <a ref={ref} href={href} className={cls} aria-label={label} title={!hasText ? label : undefined} {...rest}>{body}</a>;
    return (
      <button ref={ref} type="button" className={cls} aria-label={label} title={!hasText ? label : undefined}
        disabled={disabled} {...rest} {...(busy ? { "aria-busy": true, "aria-disabled": true, onClick: (e) => e.preventDefault() } : null)}>{body}</button>
    );
  });

  // La suite d'une liste, juste dessous. D'un coup : « Voir les 12 autres », puis
  // « Replier » si `open` est donné. Par lots de `by` : « Afficher les 40 suivants ».
  function Rest({ left, by, fem, open, onMore, children, ...rest }) {
    const n = by ? Math.min(by, left) : left;
    if (!(n > 0) && !open) return null;
    const text = by ? (n > 1 ? `Afficher les ${fmt.n(n)} suivant${fem ? "es" : "s"}` : `Afficher ${fem ? "la suivante" : "le suivant"}`) : n > 1 ? `Voir les ${fmt.n(n)} autres` : "Voir l'autre";
    return <Btn aria-expanded={open} {...rest} onClick={unfold(onMore)}>{open ? "Replier" : children || text}</Btn>;
  }

  // Lien vers l'extérieur : http(s) seulement, nouvel onglet, sans référent.
  function Ext({ href, className, children, ...rest }) {
    const url = window.cockpitNav ? window.cockpitNav.safeExternalUrl(href) : null;
    if (!url) return <span className={className}>{children}</span>;
    return <a href={url} target="_blank" rel="noopener noreferrer" className={className} {...rest}>{children}</a>;
  }

  // Choix unique parmi peu d'options. `tabs` : l'id du panneau qu'il change, pour
  // des vues (role="tabpanel", aria-label) ; sans lui, c'est un réglage. Une seule
  // tabulation, flèches pour changer.
  function Seg({ value, onChange, options, label, tabs, size, className }) {
    const box = useRef(null), panel = typeof tabs === "string" ? tabs : undefined;
    const at = options.findIndex((o) => o.value === value);
    const onKeyDown = (e) => {
      const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
      if (!step && e.key !== "Home" && e.key !== "End") return;
      e.preventDefault();
      const n = options.length;
      const to = e.key === "Home" ? 0 : e.key === "End" ? n - 1 : (Math.max(at, 0) + step + n) % n;
      onChange(options[to].value);
      const btn = box.current && box.current.children[to];
      if (btn) btn.focus();
    };
    return (
      <div ref={box} className={cx("u-seg", size && "is-" + size, className)} role={panel ? "tablist" : "radiogroup"} aria-label={label} onKeyDown={onKeyDown}>
        {options.map((o, i) => {
          const on = i === at;
          return (
            <button key={String(o.value)} type="button" role={panel ? "tab" : "radio"}
              aria-selected={panel ? on : undefined} aria-checked={panel ? undefined : on} aria-controls={panel}
              aria-label={o.title} title={o.title}
              tabIndex={on || (at < 0 && i === 0) ? 0 : -1}
              className={cx("u-seg-btn", on && "is-on")} onClick={() => onChange(o.value)}>
              {o.icon ? <Ico name={o.icon} size={18} /> : null}
              {o.label ? <span>{o.label}</span> : null}
              {isNum(o.count) ? <span className="u-count">{fmt.n(o.count)}</span> : null}
            </button>
          );
        })}
      </div>
    );
  }

  // Filtre qu'on allume ou qu'on éteint ; plusieurs peuvent être allumés.
  function Chip({ on, count, icon, className, children, ...rest }) {
    return (
      <button type="button" className={cx("u-chip", on && "is-on", className)} aria-pressed={!!on} {...rest}>
        {icon ? <Ico name={icon} size={16} /> : null}
        <span>{children}</span>
        {isNum(count) ? <span className="u-count">{fmt.n(count)}</span> : null}
      </button>
    );
  }
  function Chips({ label, className, children }) {
    return <div className={cx("u-chips", className)} role="group" aria-label={label}>{children}</div>;
  }

  // Le résumé d'un article (cockpit/lib/article-view.js). Les notes d'une version
  // se lisent en liste dès qu'elles disent plus d'une chose. Sous un « pourquoi
  // toi », il passe au second plan.
  function ArticleText({ item, className }) {
    const notes = item.notes || [];
    if (!item.summary || (notes.length < 2 && !notes.some((g) => g.title || g.items.length > 1))) {
      return <p data-wiki-terms="" className={cx(className, (item.why || !item.summary) && "is-second")}>{item.summary || (item.release ? "Version publiée sans notes." : "La source n'a pas fourni de résumé.")}</p>;
    }
    return (
      <div data-wiki-terms="" className={cx("u-prose", className, item.why && "is-second")}>
        {notes.map((g, i) => <React.Fragment key={i}>{g.title ? <h3>{g.title}</h3> : null}<ul>{g.items.map((n, j) => <li key={j}>{n}</li>)}</ul></React.Fragment>)}
      </div>
    );
  }

  // Une phrase dont le début dit déjà le sujet (`head`, trouvé par le chargeur) :
  // il se lit en gras, sans un mot de plus.
  function Opening({ text, head }) {
    const s = fmt.capital(text), n = head ? head.length : 0;
    // Chaque part dans son élément : les termes du wiki y sont expliqués.
    return n ? <p><strong>{fmt.prose(s.slice(0, n))}</strong><span>{fmt.prose(s.slice(n))}</span></p> : <p>{fmt.prose(s)}</p>;
  }

  // Les deux pouces d'un article choisi, et la question du pouce bas : un pouce
  // nu n'apprend presque rien. vote : useVotes()[0][id]. onVote(verdict, reason).
  // about : l'id du titre de l'article, pour un lecteur d'écran.
  const VOTE_REASONS = [["seen", "Déjà vu"], ["off_topic", "Pas mon sujet"], ["shallow", "Trop superficiel"], ["not_actionable", "Rien à en tirer"]];
  function Vote({ vote, onVote, about }) {
    const [asking, setAsking] = useState(false), thumbs = useRef(null);
    const is = (v) => !!vote && vote.verdict === v;
    const because = (key) => { setAsking(false); onVote("down", key); thumbs.current.lastElementChild.focus({ preventScroll: true }); };
    return (
      <>
        <div ref={thumbs} className="u-vote" role="group" aria-label="Ce choix était-il bon ?">
          <Btn kind="bare" icon="thumbs_up" label="Bon choix" aria-describedby={about} aria-pressed={is("up")} onClick={() => { setAsking(false); onVote("up"); }} />
          <Btn kind="bare" icon="thumbs_down" label="Mauvais choix" aria-describedby={about} aria-pressed={is("down")} aria-expanded={asking} onClick={() => setAsking((v) => !v)} />
        </div>
        {asking ? (
          <Chips label="Pourquoi ?" className="u-vote-why">
            {VOTE_REASONS.map(([key, label]) => <Chip key={key} on={is("down") && vote.reason === key} onClick={() => because(key)}>{label}</Chip>)}
          </Chips>
        ) : null}
      </>
    );
  }

  // Étiquette d'état ou de catégorie.
  function Tag({ icon, className, children, ...rest }) {
    return <span className={cx("u-tag", className)} {...rest}>{icon ? <Ico name={icon} size={14} /> : null}{children}</span>;
  }

  // On y tape des noms propres et des sigles : le clavier du téléphone ne les
  // corrige pas (« Frieren », « MCP »).
  function Search({ value, onChange, label, placeholder, className, inputRef, onKeyDown, ...rest }) {
    const own = useRef(null);
    const ref = inputRef || own;
    return (
      <div className={cx("u-search", className)}>
        <Ico name="search" size={18} />
        <input ref={ref} type="search" className="u-input" value={value} aria-label={label || placeholder} placeholder={placeholder}
          autoComplete="off" autoCorrect="off" autoCapitalize="none" spellCheck={false} enterKeyHint="search" onChange={(e) => onChange(e.target.value)} {...rest}
          onKeyDown={(e) => {
            if (onKeyDown) onKeyDown(e);
            // « Rechercher » au clavier du téléphone : il se range et découvre les
            // résultats, une fois le formulaire parti (un champ quitté n'envoie rien).
            const box = e.currentTarget;
            if (e.key === "Enter" && !e.defaultPrevented && window.matchMedia("(pointer: coarse)").matches) setTimeout(() => box.blur());
          }} />
        {value ? <button type="button" className="u-search-clear" aria-label="Effacer la recherche" onClick={() => { onChange(""); if (ref.current) ref.current.focus(); }}><Ico name="x" size={16} /></button> : null}
      </div>
    );
  }

  // Champ étiqueté : l'étiquette est au-dessus, l'aide ou l'erreur dessous.
  function Field({ label, hint, error, className, children }) {
    const id = useId();
    const child = React.Children.only(children);
    return (
      <div className={cx("u-field", error && "is-bad", className)}>
        <label htmlFor={child.props.id || id}>{label}</label>
        {React.cloneElement(child, { id: child.props.id || id, "aria-describedby": hint || error ? id + "-aide" : undefined, "aria-invalid": error ? true : undefined })}
        {hint || error ? <p id={id + "-aide"} className="u-note">{error || hint}</p> : null}
      </div>
    );
  }

  function Select({ value, onChange, options, label, className, ...rest }) {
    return (
      <span className={cx("u-select", className)}>
        <select value={value} aria-label={label} onChange={(e) => onChange(e.target.value)} {...rest}>
          {options.map((o) => <option key={String(o.value)} value={o.value}>{o.label}</option>)}
        </select>
        <Ico name="chevron_down" size={16} />
      </span>
    );
  }

  // ── Pièces du tableau de bord ─────────────────────────────────────────
  // Voyant. tone "bad" ou "warn" : ALLUMÉ, un geste à faire maintenant.
  // "known" (ambre), "lost" (rouge), "good" : éteint, la valeur seule est
  // teintée ; c'est connu, ça peut attendre. Sans tone : éteint.
  // Avec `label`, c'est une case (intitulé, valeur, note) ; sans, un carré
  // centré (valeur, unité).
  function Lamp({ tone, label, value, unit, note, icon, onClick, className, ...rest }) {
    const As = onClick ? "button" : "span";
    return (
      <As type={onClick ? "button" : undefined} onClick={onClick}
        className={cx("u-lamp", label ? "is-cell" : "is-square", tone && "is-" + tone, className)} {...rest}>
        {label ? <span className="u-lamp-label">{label}</span> : null}
        {icon ? <Ico name={icon} size={22} /> : <b className="u-lamp-value">{value === null || value === undefined ? NONE : value}</b>}
        {unit ? <span className="u-lamp-unit">{unit}</span> : null}
        {note ? <span className="u-lamp-note">{note}</span> : null}
      </As>
    );
  }
  // Voyants côte à côte. `cols` : nombre de colonnes voulu (sinon, ce qui tient).
  function Lamps({ cols, className, children, ...rest }) {
    return <div className={cx("u-lamps", className)} style={cols ? { "--cols": cols, "--min": "0px" } : undefined} {...rest}>{children}</div>;
  }

  // Lignes de check-list : intitulé, points de conduite, réponse.
  // items : { key, label, value, tone, onClick, title }.
  function Lines({ items, className }) {
    return (
      <ul className={cx("u-lines", className)}>
        {(items || []).filter(Boolean).map((it, i) => {
          const body = <><span className="u-line-label">{it.label}</span><span className={cx("u-line-value", it.tone && "is-" + it.tone)}>{it.value === null || it.value === undefined || it.value === "" ? NONE : it.value}</span></>;
          return (
            <li key={it.key || i}>
              {it.onClick ? <button type="button" className="u-line" onClick={it.onClick} title={it.title}>{body}</button> : <div className="u-line">{body}</div>}
            </li>
          );
        })}
      </ul>
    );
  }

  // Bandeau de fiche : les données clés en cases réglées, en tête d'un texte.
  // Quatre cases au plus. items : { key, label, value, icon, onClick, title }.
  function Facts({ items, className }) {
    const known = items.filter(Boolean);
    return !known.length ? null : (
      <div className={cx("u-facts", className)}>
        {known.map((it, i) => {
          const body = <><span className="u-fact-label">{it.label}</span><span className="u-fact-value">{it.icon ? <Ico name={it.icon} size={18} /> : null}<span>{it.value === null || it.value === undefined || it.value === "" ? NONE : it.value}</span></span></>;
          return it.onClick
            ? <button key={it.key || i} type="button" className="u-fact" onClick={it.onClick} title={it.title}>{body}</button>
            : <div key={it.key || i} className="u-fact">{body}</div>;
        })}
      </div>
    );
  }

  // Bande à choisir dans une liste (comme les strips d'un contrôleur aérien).
  // Choisie, elle rejoint la fiche d'à côté. À poser dans <Strips>.
  function Strips({ label, className, children }) {
    return <ul className={cx("u-strips", className)} aria-label={label}>{children}</ul>;
  }
  function Strip({ lead, title, meta, trail, on, dim, onClick, className, ...rest }) {
    return (
      <li>
        <button type="button" className={cx("u-strip", on && "is-on", dim && "is-dim", className)} aria-current={on ? "true" : undefined} onClick={onClick} {...rest}>
          {lead !== undefined && lead !== null ? <span className="u-strip-lead">{lead}</span> : null}
          <span className="u-strip-text">
            <span className="u-strip-title">{title}</span>
            {meta || trail ? <span className="u-strip-meta"><span>{meta}</span>{trail ? <span className="u-strip-trail">{trail}</span> : null}</span> : null}
          </span>
        </button>
      </li>
    );
  }

  // Pose la fiche de useCarried dans le volet, avant que son contenu ne se mesure
  // (largeur des graphiques).
  function Carried({ el }) {
    const spot = useRef(null);
    useLayoutEffect(() => { el.className = "u-pane-scroll"; spot.current.after(el); return () => el.remove(); }, []);
    return <i hidden ref={spot} />;
  }
  // Une fiche posée dans le volet, ou par-dessus la page quand la place manque.
  // Plier le téléphone la fait passer de l'un à l'autre : c'est le même élément qui
  // déménage, jamais une copie. La lecture reprend au même paragraphe, et ce qu'on y
  // a saisi reste, le curseur aussi. `itemKey` la ramène en haut quand il change ;
  // `sheet` : le titre de la fenêtre, et de quoi la fermer.
  // Rend { el, pane, over } : cet élément, ce qui va dans le volet (null : rien à y
  // mettre) et ce qui va au bout de la page.
  function useCarried(detail, itemKey, sheet) {
    const wide = useRoom() >= 2, has = !!detail;
    const [{ el, keep }] = useState(() => { const el = document.createElement("div"); return { el, keep: keepPlace(el) }; });
    // Plier l'appareil sous une fenêtre ouverte (palette, saisie) : la fiche,
    // devenue fenêtre à son tour, passerait devant. Elle attend qu'elle se ferme.
    const others = React.useSyncExternalStore(onSheets, () => sheets.length);
    const [was, setWas] = useState(wide);
    const [waits, setWaits] = useState(false);
    const typing = useRef(null);
    if (was !== wide) {
      const at = document.activeElement;
      typing.current = el.contains(at) ? at : null;
      setWas(wide);
      setWaits(was && others > 0);
    } else if (waits && !others) setWaits(false);
    useLayoutEffect(() => {
      keep.back();
      const at = typing.current;
      if (!at || !at.isConnected) return;
      typing.current = null;
      at.focus({ preventScroll: true });
    }, [has, wide, waits]);
    useLayoutEffect(() => { keep.forget(); el.scrollTop = 0; }, [itemKey]);
    return {
      el,
      pane: has && wide ? <Carried el={el} /> : null,
      over: has ? (
        <>
          {wide || waits ? null : <Sheet open size="full" on="paper" body={el} {...sheet} />}
          {ReactDOM.createPortal(itemKey == null ? detail : <Level.Provider value={3}>{detail}</Level.Provider>, el)}
        </>
      ) : null,
    };
  }

  // Liste et fiche. Côte à côte dès qu'il y a la place (Duo ouvert : la liste
  // à gauche du pli, la fiche à droite) ; sinon la fiche s'ouvre par-dessus.
  // `detail` vaut null tant que rien n'est choisi : `empty` tient alors la
  // place sur grand écran. `itemKey` ramène la fiche en haut quand il change.
  // Quand on plie le téléphone, la fiche passe du volet à la fenêtre (useCarried).
  // `onHold` : la fiche montrée d'office a été lue (défilée). L'onglet la retient
  // comme choisie, sinon plier le téléphone la fermerait.
  // Au clavier, la liste est un seul arrêt : flèches haut et bas d'une bande à
  // l'autre (la fiche suit quand elle est à côté), Tab pour entrer dans la fiche.
  const stripsOf = (el) => [...el.querySelectorAll(":scope > .u-band:not(.u-pane) .u-strip")].filter((x) => x.getClientRects().length);
  function Split({ children, detail, title, itemKey, onClose, onHold, empty, foot, className }) {
    const wide = useRoom() >= 2, has = !!detail;
    const page = useRef(null), hold = useRef(null);
    const { el, pane, over } = useCarried(detail, itemKey, { title, onClose, footer: foot });
    hold.current = onHold;
    useEffect(() => {
      if (!wide) return undefined;
      const onScroll = () => { if (hold.current && el.scrollTop > 40) hold.current(); };
      el.addEventListener("scroll", onScroll, { passive: true });
      return () => el.removeEventListener("scroll", onScroll);
    }, [wide]);
    // L'élément choisi reste visible dans la liste (touches J et K, « suivante »).
    useLayoutEffect(() => {
      const on = wide && has && page.current.querySelector(":scope > .u-band:not(.u-pane) :is(.u-strip.is-on, .u-row.is-current)");
      if (!on) return;
      on.scrollIntoView({ block: "nearest" });
      // Le focus suit J et K : sinon Espace, pour lire la suite, rouvrirait la bande d'avant.
      if (on.matches(".u-strip") && document.activeElement.matches(".u-strip")) on.focus({ preventScroll: true });
    }, [itemKey, wide]);
    useLayoutEffect(() => {
      const strips = stripsOf(page.current), stop = strips.find((x) => x.classList.contains("is-on")) || strips[0];
      strips.forEach((x) => { x.tabIndex = wide && has && x !== stop ? -1 : 0; });
    });
    // Ce que montre le volet quand rien n'est choisi garde aussi sa place.
    const rest = useRef(0), [resting] = useState(() => (el) => { if (el) el.scrollTop = rest.current; });
    const onKeyDown = (e) => {
      const by = { ArrowDown: 1, ArrowUp: -1 }[e.key], from = by && !e.defaultPrevented && page.current.contains(e.target) && e.target.closest(".u-strip");
      if (!from) return;
      const strips = stripsOf(page.current), to = strips[strips.indexOf(from) + by];
      if (!to) return;
      e.preventDefault();
      to.focus();
      if (wide) to.click();
    };
    return (
      <div className={cx("u-page is-split is-list", className)} ref={page} onKeyDown={onKeyDown}>
        <Band>{children}</Band>
        {wide ? (
          <Band on="paper" className="u-pane" role="region" aria-label={typeof title === "string" ? title : "Fiche"}>
            {pane || <div className="u-pane-scroll" ref={resting} onScroll={(e) => { rest.current = e.currentTarget.scrollTop; }}>{empty}</div>}
            {has && foot ? <div className="u-pane-foot" ref={dock}>{foot}</div> : null}
          </Band>
        ) : null}
        {over}
      </div>
    );
  }

  // Affiche d'une œuvre ou d'un jeu, à la bonne définition pour l'écran.
  function posterSet(url) {
    if (/anilistcdn\/media\/\w+\/cover\/medium\//.test(url)) return `${url} 230w, ${url.replace("/cover/medium/", "/cover/large/")} 460w`;
    const t = /^(https:\/\/image\.tmdb\.org\/t\/p\/)w\d+(\/.+)$/.exec(url);
    if (t) return [185, 342, 500, 780].map((w) => `${t[1]}w${w}${t[2]} ${w}w`).join(", ");
    if (/images\.igdb\.com\/.*\/t_cover_big\//.test(url)) return `${url} 264w, ${url.replace("/t_cover_big/", "/t_cover_big_2x/")} 528w`;
    return undefined;
  }
  // icon : ce que montre le cadre d'une image absente.
  function Poster({ src, alt = "", width = 100, icon = "tv", className }) {
    // Une affiche AniList sur dix n'existe pas en grand : la taille de base est
    // essayée avant de laisser le cadre vide.
    const [miss, setMiss] = useState({ src, n: 0 });
    const url = typeof src === "string" && /^https:\/\//.test(src) ? src : null, set = url && posterSet(url);
    const n = miss.src === src ? miss.n : 0;
    if (!url || n > (set ? 1 : 0)) return <span className={cx("u-poster is-empty", className)} aria-hidden="true"><Ico name={icon} size={20} /></span>;
    // `src` en dernier : React pose les attributs dans cet ordre, et Safari
    // télécharge dès qu'il le voit, sans attendre ni loading ni srcSet.
    return <img className={cx("u-poster", className)} alt={alt} loading="lazy" decoding="async" referrerPolicy="no-referrer" sizes={width + "px"} srcSet={n ? undefined : set || undefined} src={url} onError={() => setMiss({ src, n: n + 1 })} />;
  }

  // ── Chiffres ──────────────────────────────────────────────────────────
  // Des mesures côte à côte, à lire comme un tableau de bord.
  function Stats({ className, children, ...rest }) {
    return <dl className={cx("u-stats", className)} {...rest}>{children}</dl>;
  }
  function Stat({ label, value, unit, note, tone, big, className }) {
    return (
      <div className={cx("u-stat", big && "is-big", tone && "is-" + tone, className)}>
        <dt>{label}</dt>
        <dd><span className="u-value">{value === null || value === undefined || value === "" ? NONE : value}{unit ? <small>{unit}</small> : null}</span>
          {note ? <span className="u-stat-note">{note}</span> : null}</dd>
      </div>
    );
  }

  // Jauge : une part d'un total, toujours dite en clair dans `label`.
  function Meter({ value, max = 1, label, tone, className }) {
    const r = isNum(value) && max > 0 ? Math.max(0, Math.min(1, Number(value) / max)) : 0;
    return (
      <span className={cx("u-meter", tone && "is-" + tone, className)} role="img" aria-label={label}>
        <span style={{ inlineSize: (r * 100).toFixed(1) + "%" }} />
      </span>
    );
  }

  // Info-bulle d'un graphique, à poser dans un parent en position relative.
  // x va de 0 à 1 : elle glisse avec lui et ne déborde jamais des bords.
  function Tip({ x = 0.5, className, children }) {
    return <div className={cx("u-tip", className)} style={{ "--x": Math.max(0, Math.min(1, x)) }} aria-hidden="true">{children}</div>;
  }
  // Légende. items : { key, label, series, value } ; series : nom d'une couleur
  // de tokens.css ("tiktok", "serie-1") ou rien pour l'encre courante.
  function Legend({ items, className }) {
    return (
      <ul className={cx("u-legend", className)}>
        {(items || []).filter(Boolean).map((it, i) => (
          <li key={it.key || i} style={it.series ? { "--series": `var(--${it.series})` } : undefined}><i />{it.label}{it.value !== undefined && it.value !== null ? <b>{it.value}</b> : null}</li>
        ))}
      </ul>
    );
  }

  // Une valeur lue au doigt reste affichée après le toucher : toucher ailleurs la
  // ferme (`close(null)`), défiler aussi (onPointerCancel, posé sur le graphique).
  function useAway(box, on, close) {
    useEffect(() => {
      if (!on) return undefined;
      const away = (e) => { if (box.current && !box.current.contains(e.target)) close(null); };
      document.addEventListener("pointerdown", away);
      return () => document.removeEventListener("pointerdown", away);
    }, [on]);
  }

  // Barres dans le temps, sur une échelle unique qui part de zéro. Le titre de
  // la section dit la conclusion ; ici, la forme, la valeur la plus haute et
  // quelques repères. Survol, toucher ou flèches du clavier : la valeur exacte.
  // data : { key, label, value, tone, note, parts: [{ series, value, label }] }
  //   label : le jour, lu dans l'info-bulle ; value null : pas de relevé ;
  //   parts : barre empilée (value = leur somme, sinon calculée).
  // ticks : [{ at, label }], par défaut la première et la dernière barre.
  function Bars({ data, label, height = 96, format = fmt.n, ticks, peak = true, series, className }) {
    const [at, setAt] = useState(null);
    const plot = useRef(null);
    useAway(plot, at !== null, setAt);
    const list = (data || []).map((d) => {
      const parts = d.parts || [{ series: d.series || series, value: d.value }];
      const known = parts.some((p) => isNum(p.value));
      return { ...d, parts, value: isNum(d.value) ? Number(d.value) : known ? parts.reduce((s, p) => s + (Number(p.value) || 0), 0) : null };
    });
    const n = list.length;
    const top = Math.max(...list.map((d) => d.value || 0)) || 1;
    const high = peak && n ? list.reduce((best, d, i) => ((d.value || 0) > (list[best].value || 0) ? i : best), 0) : -1;
    const seek = (e) => {
      const r = plot.current.getBoundingClientRect();
      setAt(Math.max(0, Math.min(n - 1, Math.floor(((e.clientX - r.left) / r.width) * n))));
    };
    const onKeyDown = (e) => {
      const step = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
      if (e.key === "Escape" && at !== null) { e.preventDefault(); e.stopPropagation(); setAt(null); return; }
      if (!step) return;
      e.preventDefault();
      setAt((v) => (v === null ? (step > 0 ? 0 : n - 1) : Math.max(0, Math.min(n - 1, v + step))));
    };
    const marks = ticks || (n > 1 ? [{ at: 0, label: list[0].label }, { at: n - 1, label: list[n - 1].label }] : []);
    const cur = at === null ? null : list[at];
    const mid = (i) => (n > 1 ? (i + 0.5) / n : 0.5);
    if (!n) return null;
    return (
      <figure className={cx("u-bars", className)} style={{ "--h": height + "px", "--n": n }}>
        <div ref={plot} className="u-bars-plot" tabIndex={0} role="img" aria-label={label}
          onPointerMove={seek} onPointerDown={seek} onPointerLeave={(e) => { if (e.pointerType === "mouse") setAt(null); }} onPointerCancel={() => setAt(null)}
          onBlur={() => setAt(null)} onKeyDown={onKeyDown}>
          {list.map((d, i) => (
            <span key={d.key || i} className={cx("u-col", d.tone && "is-" + d.tone, d.value === null && "is-none", at !== null && at !== i && "is-off")}>
              {d.parts.map((p, j) => (Number(p.value) > 0 ? <i key={p.series || j} style={{ "--p": Number(p.value) / top, "--series": p.series ? `var(--${p.series})` : undefined }} /> : null))}
              {i === high && at === null && d.value > 0 ? <b className={mid(i) < 0.15 ? "is-start" : mid(i) > 0.85 ? "is-end" : undefined} style={{ "--v": d.value / top }}>{format(d.value)}</b> : null}
            </span>
          ))}
          {cur ? (
            <Tip x={mid(at)}>
              <strong>{cur.value === null ? "Pas de relevé" : format(cur.value)}</strong><span>{cur.label}</span>
              {cur.parts.length > 1 ? cur.parts.map((p, j) => <span key={j} className="u-tip-part" style={{ "--series": `var(--${p.series})` }}><i />{p.label} <b>{format(p.value)}</b></span>) : null}
              {cur.note ? <span>{cur.note}</span> : null}
            </Tip>
          ) : null}
        </div>
        {marks.length ? <div className="u-bars-axis" aria-hidden="true">{marks.map((m) => <span key={m.at} style={{ "--x": m.at <= 0 ? 0 : m.at >= n - 1 ? 1 : mid(m.at) }}>{m.label}</span>)}</div> : null}
        <span className="u-sr" aria-live="polite">{cur ? [cur.label, cur.value === null ? "pas de relevé" : format(cur.value), cur.note].filter(Boolean).join(", ") : ""}</span>
        <div className="u-sr"><table><caption>{label}</caption><tbody>{list.map((d, i) => <tr key={d.key || i}><th scope="row">{d.label}</th><td>{d.value === null ? "pas de relevé" : format(d.value)}</td></tr>)}</tbody></table></div>
      </figure>
    );
  }

  // ── Listes ────────────────────────────────────────────────────────────
  function List({ as: As = "ul", className, children, ...rest }) {
    return <As className={cx("u-list", className)} {...rest}>{children}</As>;
  }
  // Une ligne : la zone principale ouvre (href ou onClick), les actions
  // secondaires restent à côté, jamais imbriquées dans le lien.
  function Row({ title, meta, lead, trail, actions, href, onClick, dim, current, className, children }) {
    const body = (
      <>
        {lead ? <span className="u-row-lead">{lead}</span> : null}
        <span className="u-row-text">
          <span className="u-row-title">{title}</span>
          {meta ? <span className="u-row-meta">{meta}</span> : null}
        </span>
        {trail ? <span className="u-row-trail">{trail}</span> : null}
      </>
    );
    return (
      <li className={cx("u-row", dim && "is-dim", current && "is-current", className)}>
        {href ? <Ext href={href} className="u-row-main" onClick={onClick}>{body}</Ext>
          : onClick ? <button type="button" className="u-row-main" onClick={onClick} aria-current={current ? "true" : undefined}>{body}</button>
          : <div className="u-row-main">{body}</div>}
        {actions ? <div className="u-row-actions">{actions}</div> : null}
        {children}
      </li>
    );
  }

  // ── Messages ──────────────────────────────────────────────────────────
  const TONE_ICON = { bad: "alert", warn: "alert", good: "check", info: "info" };
  function Notice({ tone = "info", icon, title, actions, className, children }) {
    return (
      <div className={cx("u-notice", "is-" + tone, className)} role={tone === "bad" ? "alert" : "status"}>
        <Ico name={icon || TONE_ICON[tone] || "info"} size={18} />
        <div className="u-notice-text">{title ? <strong>{title}</strong> : null}{children ? <div>{children}</div> : null}</div>
        {actions ? <div className="u-actions">{actions}</div> : null}
      </div>
    );
  }

  // Rien à montrer : dire pourquoi, et quoi faire.
  function Empty({ icon, title, action, className, children }) {
    return (
      <div className={cx("u-empty", className)}>
        {icon ? <Ico name={icon} size={24} /> : null}
        {title ? <p className="u-empty-title">{title}</p> : null}
        {children ? <p className="u-note">{children}</p> : null}
        {action ? <div className="u-actions">{action}</div> : null}
      </div>
    );
  }

  function Skeleton({ rows = 3, className }) {
    return <div className={cx("u-skel", className)} aria-hidden="true">{Array.from({ length: rows }, (_, i) => <span key={i} />)}</div>;
  }

  // ── Dépliage et fenêtres ──────────────────────────────────────────────
  function More({ summary, open, onToggle, className, children }) {
    return (
      <details className={cx("u-more", className)} open={open || undefined} onToggle={onToggle}>
        <summary>{summary}<Ico name="chevron_down" size={16} className="u-fold-mark" /></summary>
        <div className="u-more-body">{children}</div>
      </details>
    );
  }

  // Fenêtre modale : <dialog> natif, donc piège à focus, Échap et retour du
  // focus fournis par le navigateur. Feuille montant du bas sur téléphone
  // (elle se ferme aussi en la tirant vers le bas), panneau centré ailleurs ;
  // size : "sm", "lg", "full" (toute la hauteur sur téléphone) ou "side"
  // (tiroir à droite sur grand écran) ; on : sa matière, "panel" ou "paper".
  function Sheet({ open, onClose, ...rest }) {
    return open ? <SheetBox onClose={onClose} {...rest} /> : null;
  }
  // Le défilement de la page est bloqué par une classe comptée sur <html> : deux
  // fenêtres superposées ne se marchent pas dessus.
  const sheets = [];
  const watchers = new Set();
  const onSheets = (fn) => { watchers.add(fn); return () => watchers.delete(fn); };
  const changed = () => { document.documentElement.classList.toggle("is-locked", sheets.length > 0); watchers.forEach((fn) => fn()); };
  // Le geste retour (bord gauche sur iPhone, bouton Précédent ailleurs) ferme la
  // fenêtre du dessus au lieu de changer d'onglet : chaque fenêtre ajoute une
  // étape à l'historique, sans toucher à l'adresse. `history.state.sheet` compte
  // les étapes, `sheets` les fenêtres ouvertes ; on les remet d'accord après
  // chaque fermeture. Changer d'onglet depuis une fenêtre remplace son étape
  // (cockpit/app.jsx, handleNavigate).
  const steps = () => (window.history.state && window.history.state.sheet) || 0;
  let leaving = null;    // un retour demandé ici est en route : l'adresse à garder
  // Une fenêtre qui en remplace une autre reprend l'étape laissée libre.
  const settle = () => {
    if (leaving) return;
    while (steps() < sheets.length) window.history.pushState({ ...window.history.state, sheet: steps() + 1 }, "");
    const extra = steps() - sheets.length;
    if (extra > 0) { leaving = window.location.href; window.history.go(-extra); }
  };
  const pushStep = (sheet, at = sheets.length) => { sheets.splice(at, 0, sheet); changed(); settle(); };
  const dropStep = (sheet) => {
    const at = sheets.indexOf(sheet);
    if (at >= 0) sheets.splice(at, 1);
    changed();
    setTimeout(settle, 0);
  };
  // Les questions et les saisies de cockpit/lib/dialog.js comptent aussi.
  window.cockpitStack = { push: pushStep, drop: dropStep };
  if (steps()) window.history.replaceState({ ...window.history.state, sheet: 0 }, "");
  window.addEventListener("popstate", () => {
    if (leaving) {
      // L'onglet a pu changer d'adresse sous la fenêtre (#wiki/fiche) : l'étape
      // d'avant en porte une plus ancienne, qui rouvrirait la fiche d'alors.
      if (window.location.href !== leaving) window.history.replaceState(window.history.state, "", leaving);
      leaving = null;
      settle();
      return;
    }
    while (sheets.length > steps()) sheets.pop().back();
    settle();   // une étape restée sans fenêtre (onglet changé depuis deux fenêtres) se passe d'elle-même
  });

  // `body` : un élément déjà construit qui tient lieu de contenu (voir useCarried).
  function SheetBox({ onClose, title, meta, actions, footer, size, on = "panel", className, body, children }) {
    const ref = useRef(null);
    const close = useRef(onClose);
    close.current = onClose;
    const id = useId();
    const pressed = useRef(false);
    const drag = useRef(null);
    useLayoutEffect(() => {
      const d = ref.current;
      if (body) { body.className = "u-sheet-body"; d.querySelector(".u-sheet-head").after(body); }
      const keep = body ? null : keepPlace(d.querySelector(".u-sheet-body"));
      if (keep) kept.add(keep);
      const ask = document.querySelector("dialog.ck-dialog[open]");
      if (!d.open) d.showModal();
      if (document.getElementById("cockpit-toast-root") && window.cockpitToastPlace) window.cockpitToastPlace();   // sinon son « Annuler » resterait dessous
      // Le focus part de la fenêtre, pas de son premier bouton. Un champ à
      // remplir d'abord porte data-autofocus.
      (d.querySelector("[data-autofocus]") || d.firstElementChild).focus({ preventScroll: true });
      const sheet = {
        back: () => {
          const at = sheets.length;
          close.current();
          // Fermeture refusée (saisie en cours) : l'étape est remise à sa place,
          // sous la question qui vient de s'ouvrir.
          setTimeout(() => { if (d.isConnected && d.open && !sheets.includes(sheet)) pushStep(sheet, Math.min(at, sheets.length)); }, 60);
        },
      };
      pushStep(sheet, ask ? Math.max(0, sheets.length - 1) : sheets.length);
      // Le Duo qu'on plie change la fiche en fenêtre : une question déjà posée
      // repasse devant elle.
      if (ask) {
        ask.close();
        ask.showModal();
        const field = ask.querySelector("input, .ck-dialog-btn--ok");
        if (field) field.focus();
      }
      return () => {
        kept.delete(keep);
        dropStep(sheet);
        // Un message bref affiché dans la fenêtre lui survit (cockpit/lib/dialog.js).
        const toasts = d.querySelector("#cockpit-toast-root");
        if (toasts) document.body.append(toasts);
        if (d.open) d.close();
        // Et se pose au-dessus de la barre qui est maintenant devant lui.
        if (toasts && window.cockpitToastPlace) window.cockpitToastPlace();
      };
    }, []);
    const onTouch = (e) => {
      const d = ref.current, y = e.touches[0] ? e.touches[0].clientY : null;
      if (e.type === "touchstart") { drag.current = { from: y, by: 0 }; d.style.transition = "none"; return; }
      const g = drag.current;
      if (!g) return;
      if (e.type === "touchmove") { g.by = Math.max(0, y - g.from); d.style.translate = `0 ${g.by}px`; return; }
      drag.current = null;
      d.style.transition = d.style.translate = "";
      if (e.type === "touchend" && g.by > 90) onClose();   // un appel ou une bascule d'écran interrompt le geste : rien ne se ferme
    };
    return (
      <dialog
        ref={ref} className={cx("u-sheet", size && "is-" + size, className)} aria-labelledby={title ? id : undefined}
        onCancel={(e) => { if (e.cancelable) { e.preventDefault(); onClose(); } }}
        onClose={() => {
          // Au second Échap d'affilée, le navigateur ferme sans demander (son
          // événement cancel ne se refuse plus). La fenêtre se rouvre, puis la
          // demande est faite : une confirmation passe ainsi devant elle.
          const d = ref.current;
          if (!d || d.open) return;
          d.showModal();
          close.current();
        }}
        onPointerDown={(e) => { pressed.current = e.target === ref.current; }}
        onClick={(e) => { if (pressed.current && e.target === ref.current) onClose(); }}
      >
        <div className={"u-sheet-box on-" + on} tabIndex={-1}>
          <header className="u-sheet-head" onTouchStart={onTouch} onTouchMove={onTouch} onTouchEnd={onTouch} onTouchCancel={onTouch}>
            <div className="u-sheet-text">
              {title ? <h2 id={id} className="u-h2">{fmt.apos(title)}</h2> : null}
              {meta ? <p className="u-note">{meta}</p> : null}
            </div>
            {actions}
            <Btn kind="bare" icon="x" label="Fermer" onClick={onClose} />
          </header>
          {body ? null : <div className="u-sheet-body">{title ? <Level.Provider value={3}>{children}</Level.Provider> : children}</div>}
          {footer ? <footer className="u-sheet-foot">{footer}</footer> : null}
        </div>
      </dialog>
    );
  }

  window.UI = {
    cx, fmt, toTop, glide, scroller, bookmark, unfold, dock, toast, track, clip, copy, download, csv, safeProse, drafts, useStored, useKept, useMedia, useWidth, useRoom, useAway, useSamePlace, useCarried, useRead, useVotes, useKeys, HeadSlot,
    Page, Band, Glass, Head, Section, Split, Lamp, Lamps, Lines, Facts, Strips, Strip, Poster, Btn, Rest, Ext, Seg, Chip, Chips, Tag, Search, Field, Select,
    Stats, Stat, Meter, Bars, Legend, Tip, List, Row, Notice, Empty, Skeleton, ArticleText, Opening, Vote, More, Sheet,
  };
})();
