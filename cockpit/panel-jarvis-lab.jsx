// cockpit/panel-jarvis-lab.jsx
// Jarvis Lab, le manuel du cockpit : comment il est fait, et pourquoi.
//
// - la liste (tôle) : la vue d'ensemble, puis quatre rayons (onglets, schémas,
//   guides, décisions) et une recherche qui traverse tout, texte compris ;
// - la page (papier) : le document choisi, mis en lecture. Les schémas sont des
//   synoptiques sur verre noir, teintés par l'état réel des collectes. À côté
//   de la liste dès qu'il y a la place, dans une fenêtre sur téléphone.
//
// La liste et la page parlent toujours de la même chose : ce qui est à lire est
// allumé dans la liste. Une page quittée par un lien se retrouve d'un geste, au
// même endroit.
//
// Tout est lu dans le dépôt, à la demande et fichier par fichier : un fichier
// qui manque ne ferme que sa page. Rien n'est écrit, nulle part.
(function () {
  const { useState, useEffect, useLayoutEffect, useMemo, useRef } = React;
  const { cx, fmt, toast, copy, bookmark, useKept, useRoom, Split, Head, Section, Glass, Lines, Strips, Strip, Btn, Rest, Seg, Search, Select, Empty, Skeleton, More } = window.UI;
  const V = window.santeView;
  const Nav = window.cockpitNav;

  // ── Ce que le Lab range ───────────────────────────────────────────────
  // Une page a une clé « rayon:nom » : tab:jobs, map:hours, doc:secrets, adr:69,
  // et un fichier. [clé, titre, fichier, mots en plus pour la recherche].
  const ARCH = "docs/architecture/", SPECS = "docs/specs/";
  const PLANS = ARCH + "pipelines.yaml", LINKS = ARCH + "dependencies.yaml";
  const DECISIONS = ARCH + "decisions.md", CATALOG = "jarvis/spec.json", INDEX = SPECS + "index.json";
  const HOME = "map:overview";
  const VIEWS = [{ value: "tab", label: "Onglets" }, { value: "map", label: "Schémas" }, { value: "doc", label: "Guides" }, { value: "adr", label: "Décisions" }];

  // Les parcours de données de docs/architecture/flows/. Une brique retirée
  // quitte cette liste, son fichier reste (docs/architecture/README.md).
  const __ARCH_FLOW_SLUGS = [
    ["veille-ia", "Veille IA"], ["business-creator", "Chaîne"], ["perso-mediatheque", "Médiathèque"],
    ["perso-jeux", "Jeux suivis"], ["perso-steam", "Steam"], ["perso-withings", "Withings"], ["perso-strava", "Strava"],
  ];
  const TOP = [HOME, "Vue d'ensemble", ARCH + "layers.yaml"]; // hors rayon : elle tient la page à l'ouverture
  const MAPS = [
    { label: "Tout le cockpit", items: [["map:hours", "Horaires des collectes", PLANS], ["map:tables", "Tables, qui écrit et qui lit", LINKS]] },
    { label: "Le trajet d'une donnée", items: __ARCH_FLOW_SLUGS.map(([slug, title]) => ["map:flow/" + slug, title, `${ARCH}flows/${slug}.yaml`]) },
  ];
  // Le nom d'un guide est celui de son fichier : c'est par lui que Santé et les
  // liens entre documents l'appellent.
  const GUIDES = [
    { label: "Brancher une source", items: [["docs/withings-setup.md", "Relier Withings"], ["docs/strava-setup.md", "Relier Strava"], ["docs/steam-setup.md", "Relier Steam"], ["docs/secrets.md", "Clés et secrets"]] },
    { label: "Routines distantes", items: [["docs/cowork-routines/jobs-radar.md", "Jobs Radar"], ["docs/cowork-routines/daily-mirror.md", "Miroir du soir"], ["docs/cowork-routines/catalogue-ecosystem.md", "Catalogue Claude"]] },
    { label: "Faire évoluer le cockpit", items: [[ARCH + "design-system.md", "Système de design"], [ARCH + "repo-structure.md", "Rangement du dépôt"], ["docs/telemetry.md", "Télémétrie"], [SPECS + "MAINTENANCE.md", "Tenir les fiches à jour"], [ARCH + "README.md", "Tenir les schémas à jour"]] },
  ].map((g) => ({ label: g.label, items: g.items.map(([path, title]) => ["doc:" + path.split("/").pop().replace(/\.md$/, ""), title, path]) }));

  const slugOf = (id) => String(id).replace(/_/g, "-");
  const tabPath = (id) => `${SPECS}tab-${slugOf(id)}.md`;
  const tabGroups = () => (window.COCKPIT_NAV || []).map((g) => ({ label: g.group, items: g.items.map((it) => ["tab:" + it.id, it.label, tabPath(it.id), it.keywords]) }));
  const staticItems = () => [TOP, ...[...tabGroups(), ...MAPS, ...GUIDES].flatMap((g) => g.items)];
  const titleOf = (key) => (staticItems().find((it) => it[0] === key) || [])[1];
  const pathOf = (key) => (key.startsWith("adr:") ? DECISIONS : (staticItems().find((it) => it[0] === key) || [])[2] || null);

  const kindOf = (key) => key.split(":")[0];

  // La page demandée par un autre onglet (Santé ouvre ici ses modes d'emploi),
  // lue une seule fois : la clé seule, ou { page, from } pour pouvoir y revenir.
  function askedPage() {
    try {
      const got = JSON.parse(localStorage.getItem("jarvis-lab-open") || "null");
      localStorage.removeItem("jarvis-lab-open");
      const { page, from } = typeof got === "string" ? { page: got } : got || {};
      return typeof page === "string" && (titleOf(page) || /^adr:\d+$/.test(page)) ? { page, from: Nav.findNavItem(from) ? from : null } : null;
    } catch { return null; }
  }

  // ── Lire un fichier du dépôt ──────────────────────────────────────────
  // « no-cache » redemande chaque fois au serveur s'il a changé ; sans réseau,
  // la dernière copie gardée par le navigateur prend le relais.
  const files = new Map(), waiting = new Map(), watchers = new Set();
  const wake = (path) => watchers.forEach((fn) => fn(path));

  async function read(path) {
    const get = (cache) => fetch("./" + path, { cache });
    try {
      const res = await get("no-cache").catch(() => get("force-cache"));
      if (!res.ok) return { error: res.status === 404 ? "ce fichier n'existe pas (404)" : "le serveur répond " + res.status };
      return { text: (await res.text()).replace(/\r/g, "") };
    } catch {
      return { error: navigator.onLine === false ? "l'appareil est hors ligne" : "le serveur n'a pas répondu" };
    }
  }
  function load(path) {
    if (files.has(path)) return Promise.resolve(files.get(path));
    if (!waiting.has(path)) {
      waiting.set(path, read(path).then((got) => { waiting.delete(path); files.set(path, got); wake(path); return got; }));
    }
    return waiting.get(path);
  }
  // Tout relire sans rien effacer : ce qui ne répond pas garde son texte.
  async function reread() {
    const paths = [...files.keys()];
    const got = await Promise.all(paths.map(read));
    got.forEach((g, i) => { if (g.text !== undefined || files.get(paths[i]).error) files.set(paths[i], g); });
    wake();
    return got.find((g, i) => g.error && files.get(paths[i]).text !== undefined) || null;
  }

  function useFile(path) {
    const [, tick] = useState(0);
    useEffect(() => {
      if (!path) return undefined;
      const again = (p) => { if (!p || p === path) tick((n) => n + 1); };
      watchers.add(again);
      load(path);
      return () => { watchers.delete(again); };
    }, [path]);
    const got = (path && files.get(path)) || {};
    return { path, text: got.text, error: got.error, retry: () => { files.delete(path); wake(path); load(path); } };
  }
  // Un fichier YAML ou JSON, déjà lu. Mal écrit, il le dit au lieu de casser.
  const parse = (path, text) => (/\.json$/.test(path) ? JSON.parse(text) : window.jsyaml.load(text));
  function useData(path) {
    const file = useFile(path);
    return useMemo(() => {
      if (file.text === undefined) return file;
      try { return { ...file, data: parse(path, file.text) }; }
      catch (e) { return { ...file, error: window.jsyaml ? "son contenu est mal écrit" + (e.mark ? `, ligne ${e.mark.line + 1}` : "") : "le lecteur de YAML n'est pas chargé" }; }
    }, [path, file.text, file.error]);
  }

  // Un nom de table ou de fichier, et une phrase du dépôt : « ADR-57 » y mène à la
  // décision, comme dans une page.
  const Code = ({ children }) => <code className="u-code">{pieces(children).map((x, i) => (i ? [<wbr key={i} />, x] : x))}</code>;
  const Said = ({ children }) => soft(children).split(/(ADR-\d+)/).map((b, i) => (i % 2 ? <a key={i} href="#jarvis-lab" data-open={"adr:" + +b.slice(4)}>{b}</a> : b));

  function Missing({ file, title }) {
    return <Empty title={title} action={<Btn icon="refresh" onClick={file.retry}>Réessayer</Btn>}><Code>{file.path}</Code>{"\u00a0: " + file.error}.</Empty>;
  }

  // ── Écrire comme le reste du cockpit ──────────────────────────────────
  // Les documents du dépôt ont gardé des tirets longs, des points médians et des
  // dates de machine : l'affichage les remplace, le fichier ne bouge pas.
  // (Pas de balise d'ici à « Une page de lecture » : tests/test_jarvis_lab.mjs
  // exécute ce passage tel quel.)
  function soft(s) {
    // Seul dans une case ou entre guillemets, le tiret veut dire « rien ».
    const text = String(s === null || s === undefined ? "" : s).replace(/^\s*—\s*$|(?<=["'«(]\s?)—(?=\s?["'»)])/g, fmt.none);
    return text
      .replace(/\s*—\s*/g, (m, at) => {
        const before = text.slice(0, at), phrase = before.slice(Math.max(before.lastIndexOf(". "), before.lastIndexOf("; "), before.lastIndexOf("(")) + 1);
        return /[:—]/.test(phrase) ? ", " : "\u00a0: ";
      })
      .replace(/\s+·\s+/g, ", ")
      .replace(/\b\d{4}-\d\d-\d\d\b(?![T-])/g, dayOf)
      .replace(/ ([:;?!»])/g, "\u00a0$1")
      .replace(/« /g, "«\u00a0")
      // « 24 000 », « 13 px », « 6 h 45 », « 3 jours » : jamais coupés en bout de ligne.
      .replace(/(\d) h (?=\d\d(?!\d))/g, "$1\u00a0h\u00a0")
      .replace(/(\d) (?=\d{3}(?!\d)|(?:[%€$]|px|h|min|ms|s|j|[kKMG]?o|heures?|minutes?|jours?|semaines?|mois|ans?|lignes?)(?![\p{L}\d]))/gu, "$1\u00a0");
  }
  // Un nom de table ou de fichier se coupe après « _ », « / » ou « . », jamais
  // au milieu d'un mot.
  const pieces = (s) => String(s).split(/(?<=[_/.])(?=[\p{L}\p{N}])/u);
  // Minuscules sans accents, à longueur égale : une position trouvée dans le
  // texte plié vaut dans le texte d'origine.
  const fold = (s) => String(s || "").normalize("NFC").replace(/[À-ÿ]/g, (c) => c.normalize("NFD")[0]).replace(/[\u2018\u2019]/g, "'").toLowerCase();
  const dayOf = (iso) => {
    const q = /^(\d{4})-Q(\d)$/.exec(iso || ""), d = /^\d{4}-\d\d-\d\d/.exec(iso || "");
    return q ? `${q[2] === "1" ? "1er" : q[2] + "e"} trimestre ${q[1]}` : d ? fmt.date(d[0]) : fmt.none;
  };

  // ── Mettre un document en page ────────────────────────────────────────
  // Du markdown à des sections prêtes à lire. Le HTML passe par DOMPurify ; on
  // ne travaille ensuite que sur l'arbre filtré. `kind` : le rayon ("tab" : les
  // parties techniques d'une fiche d'onglet sont repliées, on lit d'abord à quoi
  // il sert ; "adr" : une décision, remise en parties et en listes).
  const slug = (s) => s.trim().toLowerCase().replace(/[^\p{L}\p{N}\s_-]/gu, "").replace(/\s/g, "-");
  const READ_FIRST = /^(finalité|parcours|fonctionnalités)/i;
  // Les titres du modèle de fiche (docs/specs/_template.md) sont écrits pour le
  // dépôt : à l'écran, ils disent ce qu'on y trouve. Les fichiers et leurs ancres
  // ne bougent pas.
  const PARTS = {
    "finalité": "À quoi il sert", "parcours": "Comment s'en servir", "fonctionnalités": "Ce qu'il fait",
    "front structure": "L'écran, pièce par pièce", "front fonctions": "Le code", "back sources": "D'où viennent ses données",
    "back pipelines": "Les collectes qui l'alimentent", "appels externes": "Ses appels extérieurs", "dépendances": "Ce dont il dépend",
    "états": "Cas particuliers", "limitations": "Ce qui manque", "dernière maj": "Derniers changements",
  };
  function partName(title) {
    const words = title.toLowerCase().replace(/[^\p{L}\s]/gu, "").replace(/\s+/g, " ").trim();
    return PARTS[Object.keys(PARTS).find((start) => words.startsWith(start))] || title;
  }

  // Une décision s'écrit d'un bloc dans le journal. À l'écran, ses intitulés en
  // gras, en tête de paragraphe (« **Contexte.** ») ou de puce (« - **Contexte** : »),
  // sont les titres de ses parties, et « (1) … (2) … » une liste, un point par
  // ligne. Un renvoi (« le point (1) d'ADR-38 »), du code ou du gras n'en font pas.
  // Le reste respire : au-delà d'une dizaine de lignes, un paragraphe se coupe à
  // la fin d'une phrase. Aucun mot ne change.
  function pointed(text) {
    const marks = [];
    let bold = false;
    for (const m of text.matchAll(/`[^`]*`|\*\*|\((\d{1,2})\)\s+(?!d'ADR|et \()/g)) {
      if (m[0] === "**") bold = !bold;
      else if (m[1] && !bold && +m[1] === marks.length + 1) marks.push([m.index, m.index + m[0].length]);
    }
    if (marks.length < 2) return aired(text);
    const points = marks.map(([, from], i) => `${i + 1}. ${text.slice(from, (marks[i + 1] || [])[0]).trim()}`);
    return [aired(text.slice(0, marks[0][0]).trim()), points.join("\n")].filter(Boolean).join("\n\n");
  }
  function aired(text) {
    if (text.length < 700 || text.includes("\n")) return text;
    const count = (part, mark) => part.split(mark).length - 1;
    const whole = (part) => count(part, "**") % 2 === 0 && count(part, "`") % 2 === 0 && count(part, "(") === count(part, ")");
    const parts = [];
    let left = text.length;
    text.split(/(?<=[.!?…]) (?=[*`«(]*\p{Lu})/u).forEach((phrase) => {
      const last = parts.length - 1;
      if (last < 0 || (parts[last].length > 320 && left > 160 && whole(parts[last]))) parts.push(phrase);
      else parts[last] += " " + phrase;
      left -= phrase.length + 1;
    });
    return parts.join("\n\n");
  }
  function shaped(body) {
    return (/^\s*- \*\*Contexte\*\*/.test(body) ? body.replace(/^- /gm, "\n") : body).split(/\n\s*\n/).map((part) => {
      const m = /^\s*\*\*([^*]+?)(?:\.\*\*|\*\*\s*:)\s*([\s\S]+)$/.exec(part);
      return m ? `## ${m[1]}\n\n${pointed(m[2].charAt(0).toUpperCase() + m[2].slice(1))}` : pointed(part);
    }).join("\n\n");
  }

  function pageFor(href) {
    const name = ((/([^/?#]+)\.md(?:[:#?].*)?$/.exec(href) || [])[1]);
    if (!name) return null;
    const tab = /^tab-(.+)$/.exec(name);
    const it = staticItems().find((x) => (tab ? x[0].startsWith("tab:") && slugOf(x[0].slice(4)) === tab[1] : x[0] === "doc:" + name));
    return it ? it[0] : null;
  }

  function readDoc(src, kind) {
    if (!window.marked || !window.DOMPurify) return { sections: [{ id: "texte", raw: src }], toc: [] };
    const root = document.createElement("div");
    root.append(window.DOMPurify.sanitize(window.marked.parse(kind === "adr" ? shaped(src) : src), {
      RETURN_DOM_FRAGMENT: true, FORBID_TAGS: ["style", "form", "input", "button", "img", "svg", "math", "iframe"], FORBID_ATTR: ["style", "class", "id", "name"],
    }));
    root.querySelectorAll("h1").forEach((h) => h.remove());
    root.querySelectorAll("h2, h3, h4").forEach((h) => { h.id = "jl-" + slug(h.textContent); });

    const cut = (text) => pieces(text).flatMap((x, i) => (i ? [document.createElement("wbr"), x] : [x]));
    const link = (key, text) => {
      const a = document.createElement("a");
      a.href = "#jarvis-lab";
      a.dataset.open = key;
      a.textContent = text;
      return a;
    };
    const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT), texts = [];
    while (walk.nextNode()) if (!walk.currentNode.parentElement.closest("code, pre")) texts.push(walk.currentNode);
    texts.forEach((node) => {
      node.data = soft(node.data);
      // « ADR-57 » dans une phrase mène à la décision.
      const bits = node.parentElement.closest("a, h2, h3, h4") ? [] : node.data.split(/(ADR-\d+)/);
      if (bits.length > 1) node.replaceWith(...bits.map((b, i) => (i % 2 ? link("adr:" + +b.slice(4), b) : b)));
    });
    root.querySelectorAll("a:not([data-open])").forEach((a) => {
      const href = a.getAttribute("href") || "", out = /^https?:/i.test(href) && Nav.safeExternalUrl(href), key = !out && pageFor(href);
      if (out) {
        a.href = out; a.target = "_blank"; a.rel = "noopener noreferrer";
        if (/^https?:/.test(a.textContent)) a.replaceChildren(...cut(a.textContent.replace(/^https?:\/\/|\/$/g, "")));
        return;
      }
      if (!key && href[0] !== "#") { a.replaceWith(...a.childNodes); return; } // un chemin du dépôt : rien à ouvrir ici
      a.dataset[key ? "open" : "go"] = key || href.slice(1);
      a.href = "#jarvis-lab";
    });
    root.querySelectorAll("table").forEach((t) => {
      const box = document.createElement("div");
      box.className = "u-scroll";
      t.className = "u-table";
      t.replaceWith(box);
      box.append(t);
    });

    root.querySelectorAll("td code, th code").forEach((c) => c.replaceChildren(...cut(c.textContent)));
    root.querySelectorAll("pre").forEach((pre) => {
      const box = document.createElement("div"), btn = document.createElement("button");
      box.className = "jl-block";
      btn.type = "button";
      btn.className = "u-btn is-quiet is-sm";
      btn.dataset.copy = "";
      btn.textContent = "Copier";
      pre.replaceWith(box);
      box.append(pre, btn);
    });

    // Une section par titre de niveau 2 ; ce qui précède le premier ouvre la page.
    const out = [{ id: "jl-debut", title: null, box: document.createElement("div") }];
    [...root.childNodes].forEach((n) => {
      if (n.nodeName === "H2") out.push({ id: n.id, title: n.textContent, box: document.createElement("div") });
      else out[out.length - 1].box.append(n);
    });
    let lead = null;
    const spec = kind === "tab";
    if (spec) {
      const quote = out[0].box.querySelector("blockquote");
      if (quote) { lead = quote.textContent.trim(); quote.remove(); }
    }
    // « Scope » (pro, perso ou mixte) range la fiche dans le dépôt, rien de plus.
    const sections = out.filter((s) => (s.title || s.box.textContent.trim()) && !(spec && s.title === "Scope"))
      .map((s) => ({ id: s.id, title: spec && s.title ? partName(s.title) : s.title, html: s.box.innerHTML, fold: spec && !!s.title && !READ_FIRST.test(s.title) }));
    return { lead, sections, toc: sections.filter((s) => s.title) };
  }

  // Les décisions, la plus récente d'abord : une par titre
  // « ## ADR-69 · 2026-12-22 · Titre » de decisions.md.
  let decisions = { from: null, list: [] };
  function readDecisions(text) {
    if (text === undefined) return [];
    if (decisions.from !== text) {
      decisions = {
        from: text,
        list: text.split(/^(?=## ADR-\d+ )/m).map((part) => {
          const m = /^## ADR-(\d+)\s+·\s+(\S+)\s+·\s+(.+)\n/.exec(part);
          if (!m) return null;
          // « Remplacé par ADR-57 » est déjà en tête de la page, en bouton.
          const by = /^- \*\*Remplacée? par (ADR-\d+)\*\*.*$/im.exec(part), rest = part.slice(m[0].length);
          return { key: "adr:" + +m[1], n: +m[1], date: m[2], title: soft(m[3]).replace(/`/g, ""), body: by ? rest.replace(by[0], "") : rest, by: by && by[1] };
        }).filter(Boolean).sort((a, b) => b.n - a.n),
      };
    }
    return decisions.list;
  }
  // Ce qui entoure une décision : celles qui la citent, donc ce qu'elle est
  // devenue depuis, et celles qu'elle cite.
  function kinOf(d, list) {
    const cites = (x, n) => x.n !== n && new RegExp(`ADR-0*${n}(?!\\d)`).test(x.body);
    return [["Citée par", list.filter((x) => cites(x, d.n))], ["Elle cite", list.filter((x) => cites(d, x.n))]].filter((k) => k[1].length);
  }

  const goTo = (id) => {
    const el = document.getElementById(id.startsWith("jl-") ? id : "jl-" + id);
    if (!el) return;
    const fold = el.closest("details") || el.querySelector("details");
    if (fold) fold.open = true;
    el.scrollIntoView({ block: "start" });
  };

  // ── Une page de lecture ───────────────────────────────────────────────
  function Reading({ doc, words, still }) {
    const box = useRef(null);
    useMarks(box, words, doc, still);
    return (
      <div ref={box} className="jl-text">
        {doc.sections.map((s) => {
          const body = s.raw ? <pre className="u-pre">{s.raw}</pre> : <div className="u-prose jl-prose" dangerouslySetInnerHTML={{ __html: s.html }} />;
          return s.fold ? <div key={s.id} id={s.id} className="jl-fold"><More summary={s.title}>{body}</More></div>
            : <section key={s.id} id={s.id} className="jl-part">{s.title ? <h2 className="u-h2">{fmt.apos(s.title)}</h2> : null}{body}</section>;
        })}
      </div>
    );
  }

  // Les mots cherchés, surlignés dans la page ouverte depuis un résultat. Elle
  // s'ouvre au premier, sauf si on l'avait quittée ailleurs (`still`). Sans effet là
  // où le navigateur ne sait pas surligner.
  function useMarks(ref, words, ready, still) {
    const key = words.join(" ");
    useEffect(() => {
      if (!key || !ready || !window.CSS || !CSS.highlights) return undefined;
      const walk = document.createTreeWalker(ref.current, NodeFilter.SHOW_TEXT), nodes = [], ranges = [];
      let text = "";
      while (walk.nextNode()) { nodes.push([text.length, walk.currentNode]); text += fold(walk.currentNode.data); }
      let n = 0;
      const place = (at) => { while (n + 1 < nodes.length && nodes[n + 1][0] <= at) n++; return [nodes[n][1], at - nodes[n][0]]; };
      words.forEach((w) => {
        n = 0;
        for (let at = text.indexOf(w); at >= 0 && ranges.length < 400; at = text.indexOf(w, at + w.length)) {
          const r = new Range();
          r.setStart(...place(at));
          const [end, off] = place(at + w.length - 1);
          r.setEnd(end, off + 1);
          ranges.push(r);
        }
      });
      if (!ranges.length) return undefined;
      CSS.highlights.set("jarvis-lab", new Highlight(...ranges));
      if (!still) {
        const first = ranges.reduce((a, b) => (b.compareBoundaryPoints(Range.START_TO_START, a) < 0 ? b : a));
        const el = first.startContainer.parentElement, folded = el.closest("details");
        if (folded) folded.open = true;
        el.scrollIntoView({ block: "center" });
      }
      return () => { CSS.highlights.delete("jarvis-lab"); };
    }, [key, ready]);
  }

  // ── La fiche d'un onglet ──────────────────────────────────────────────
  const RHYTHM = { daily: "chaque jour", weekly: "chaque semaine", realtime: "à l'ouverture", manual: "à la main", mixed: "à plusieurs rythmes" };

  function tabFacts({ id, health, entry, date, onNavigate }) {
    const feeds = health.of(id), all = health.tally(feeds);
    return [
      entry ? { key: "rythme", label: "Se met à jour", value: RHYTHM[entry.frequency] } : null,
      ...(feeds.length > 3
        ? [{ key: "collectes", label: "Ses collectes", value: all.text, tone: all.tone, onClick: () => toHealth(onNavigate), title: "Voir l'état des collectes dans Santé" }]
        : feeds.map((f) => ({ key: f.id, label: "Collecte " + f.name, value: f.say, tone: f.tone, onClick: () => toHealth(onNavigate, f.id), title: "Voir sa fiche dans Santé" }))),
      date ? { key: "date", label: "Fiche revue le", value: dayOf(date) } : null,
    ].filter(Boolean);
  }

  function TabTables({ id }) {
    const file = useData(LINKS);
    const it = ((file.data && file.data.panels) || []).find((p) => p.id === id);
    if (file.error) return <div className="jl-fold"><More summary="Tables et appels"><Missing file={file} title="Les dépendances n'ont pas pu être lues" /></More></div>;
    if (!it) return null;
    const rows = [["Lit", it.reads], ["Écrit", it.writes], ["Fonctions appelées", it.rpcs], ["Appels extérieurs", it.external], ["Fichiers lus", it.static_sources]].filter((r) => r[1] && r[1].length);
    if (!rows.length) return null;
    return (
      <div className="jl-fold">
        <More summary="Tables et appels">
          <dl className="jl-deps">{rows.map(([label, list]) => <div key={label}><dt>{label}</dt><dd>{list.map((x, i) => <Code key={i}>{soft(x)}</Code>)}</dd></div>)}</dl>
        </More>
      </div>
    );
  }

  // ── Synoptique : la vue d'ensemble ────────────────────────────────────
  // Les pièces sont du HTML, posées rangée par rangée dans l'ordre du fichier ;
  // les liaisons, un dessin mesuré dessus. Une liaison part du bas ou du haut
  // d'une pièce, court entre deux rangées sur sa propre ligne, et entre dans
  // l'autre à angle droit. Celle qui saute une rangée passe par le rail de
  // gauche, celle qui relie deux voisines passe dessous.
  const RAIL = 6;
  const orders = (list) => (list.length < 2 || list.length > 5 ? [list] : list.flatMap((x, i) => orders([...list.slice(0, i), ...list.slice(i + 1)]).map((rest) => [x, ...rest])));
  const spans = (l, x) => x > Math.min(l.a.x, l.b.x) && x < Math.max(l.a.x, l.b.x);
  // Croisements entre deux lignes, `high` au-dessus de `low`.
  const clash = (high, low) => [high.a, high.b].filter((p) => !p.up && spans(low, p.x)).length + [low.a, low.b].filter((p) => p.up && spans(high, p.x)).length;
  const tangle = (list) => list.reduce((n, l, i) => n + list.slice(i + 1).reduce((k, m) => k + clash(l, m), 0), 0);

  function route(host, edges) {
    const base = host.getBoundingClientRect(), at = {}, rows = [], sides = {}, gaps = {};
    host.querySelectorAll("[data-box]").forEach((el) => {
      const r = el.getBoundingClientRect(), row = +el.dataset.row;
      const b = { row, col: +el.dataset.col, l: r.left - base.left, r: r.right - base.left, t: r.top - base.top, b: r.bottom - base.top };
      at[el.dataset.box] = b;
      rows[row] = rows[row] ? { t: Math.min(rows[row].t, b.t), b: Math.max(rows[row].b, b.b) } : { t: b.t, b: b.b };
    });
    // Un point d'attache : le bord d'une pièce, côté rangée du dessous ou du dessus.
    const port = (id, side, toward) => {
      const p = { box: at[id], y: at[id][side], up: side === "b", toward };
      (sides[id + side] = sides[id + side] || []).push(p);
      p.alone = () => sides[id + side].length === 1;
      return p;
    };
    const lane = (gap, a, b) => { const l = { a, b, y: 0 }; (gaps[gap] = gaps[gap] || []).push(l); return l; };
    const mid = (b) => (b.l + b.r) / 2;
    const drawn = edges.filter((e) => at[e.from] && at[e.to]).map((e) => {
      const a = at[e.from], b = at[e.to], down = a.row < b.row;
      if (Math.abs(a.row - b.row) < 2) {
        const same = a.row === b.row;
        const p = port(e.from, same || down ? "b" : "t", mid(b)), q = port(e.to, same || !down ? "b" : "t", mid(a));
        if (!same) p.mate = q;
        const l = lane(Math.min(a.row, b.row), p, q);
        return { id: e.id, points: () => [[p.x, p.y], [p.x, l.y], [q.x, l.y], [q.x, q.y]] };
      }
      const reach = (id, box, side, gap) => {
        const y = (box.t + box.b) / 2;
        if (box.col === 0) return () => [[box.l, y], [RAIL, y]];
        const p = port(id, side, RAIL), l = lane(gap, p, { x: RAIL, up: side === "t" });
        return () => [[p.x, p.y], [p.x, l.y], [RAIL, l.y]];
      };
      const start = reach(e.from, a, down ? "b" : "t", down ? a.row : a.row - 1), stop = reach(e.to, b, down ? "t" : "b", down ? b.row - 1 : b.row);
      return { id: e.id, points: () => [...start(), ...stop().reverse()] };
    });
    Object.values(sides).forEach((list) => list.sort((p, q) => p.toward - q.toward).forEach((p, i) => { p.x = p.box.l + ((p.box.r - p.box.l) * (i + 1)) / (list.length + 1); }));
    // Deux pièces l'une sous l'autre se relient tout droit quand c'est possible.
    Object.values(sides).flat().forEach((p) => {
      const q = p.mate, fits = (x, b) => x > b.l + 10 && x < b.r - 10;
      if (!q) return;
      if (q.alone() && fits(p.x, q.box)) q.x = p.x; else if (p.alone() && fits(q.x, p.box)) p.x = q.x;
    });
    Object.entries(gaps).forEach(([g, list]) => {
      const top = rows[g].b, foot = rows[+g + 1] ? rows[+g + 1].t : base.height;
      const bent = list.filter((l) => Math.abs(l.a.x - l.b.x) > 1);
      const best = orders(bent).reduce((a, b) => (tangle(b) < tangle(a) ? b : a), bent);
      list.forEach((l) => { l.y = (top + foot) / 2; });
      best.forEach((l, i) => { l.y = top + ((foot - top) * (i + 1)) / (best.length + 1); });
    });
    return drawn.map((d) => {
      const pts = d.points().map((p) => p.map((v) => Math.round(v) + 0.5));
      const [x, y] = pts[pts.length - 1], [px, py] = pts[pts.length - 2], dx = Math.sign(x - px), dy = Math.sign(y - py);
      return { id: d.id, line: "M" + pts.map((p) => p.join(" ")).join("L"), tip: `M${x} ${y}L${x - dx * 8 - dy * 5} ${y - dy * 8 - dx * 5}L${x - dx * 8 + dy * 5} ${y - dy * 8 + dx * 5}Z` };
    });
  }

  function Overview({ health, onOpen, onNavigate }) {
    const file = useData(ARCH + "layers.yaml");
    const host = useRef(null);
    const [wires, setWires] = useState([]);
    const [picked, setPicked] = useKept("lab.piece", null); // une pièce ou une liaison
    const data = file.data;
    useLayoutEffect(() => {
      const el = host.current;
      if (!el || !data) return undefined;
      const draw = () => setWires(route(el, data.edges || []));
      draw();
      const ro = new ResizeObserver(draw);
      ro.observe(el);
      return () => ro.disconnect();
    }, [data]);
    if (file.error) return <Missing file={file} title="Le schéma n'a pas pu être lu" />;
    if (!data) return <Skeleton rows={6} />;

    const boxes = {};
    (data.layers || []).forEach((l) => (l.boxes || []).forEach((b) => { boxes[l.id + "." + b.id] = b; }));
    const edges = (data.edges || []).filter((e) => boxes[e.from] && boxes[e.to]);
    const on = (e) => e.id === picked || e.from === picked || e.to === picked;
    const lit = picked && edges.some(on) ? edges.filter(on) : edges;
    const near = new Set(picked ? lit.flatMap((e) => [e.from, e.to]).concat(picked) : []);
    const box = boxes[picked];
    const state = { "back.gh_actions": health.sum(false), "middle.routines": health.sum(true) };
    const pick = (key) => setPicked(key === picked ? null : key);
    const named = (e) => { const text = `${soft(boxes[e.from].title)} vers ${soft(boxes[e.to].title)}`; return e.id === picked ? <b>{text}</b> : text; };
    return (
      <>
        <Glass label="Vue d'ensemble" className="jl-map">
          <div className="jl-net" ref={host}>
            <svg className="jl-wires" aria-hidden="true">
              {wires.map((w) => {
                const e = edges.find((x) => x.id === w.id);
                return e ? <g key={w.id} className={picked ? (on(e) ? "is-on" : "is-off") : undefined}><path className="jl-wire" d={w.line} /><path className="jl-tip" d={w.tip} /></g> : null;
              })}
            </svg>
            {(data.layers || []).map((layer, row) => (
              <div key={layer.id} className="jl-layer">
                <h3 className="u-sr">{soft(layer.sublabel)}</h3>
                {(layer.boxes || []).map((b, col) => {
                  const key = layer.id + "." + b.id, s = state[key];
                  return (
                    <button key={key} type="button" data-box={key} data-row={row} data-col={col} aria-pressed={key === picked}
                      className={cx("jl-box", key === picked && "is-on", picked && !near.has(key) && "is-off")} onClick={() => pick(key)}>
                      <b>{soft(b.title)}</b>
                      <span className="jl-box-sub">{soft(b.subtitle)}</span>
                      {/* Sur le plus petit écran, « 2 en échec » passe à la ligne au lieu de sortir de sa pièce. */}
                      {s ? s.parts.map((x) => <span key={x.text} className={cx("jl-state", x.tone && "is-" + x.tone)}>{x.text.replace(/\u00a0/g, " ")}</span>) : null}
                    </button>
                  );
                })}
              </div>
            ))}
          </div>
        </Glass>
        {box ? (
          <Section title={soft(box.title)}>
            <div className="u-prose">
              <p>{soft(box.subtitle)}.</p>
              <ul>{(box.meta || []).map((m, i) => <li key={i}><Said>{m}</Said></li>)}</ul>
            </div>
            {picked === "back.supabase" ? <div className="u-actions"><Btn size="sm" onClick={() => onOpen("map:tables")}>Voir les tables</Btn></div> : null}
            {state[picked] ? <div className="u-actions"><Btn size="sm" onClick={() => onNavigate("sante")}>Voir l'état des collectes</Btn><Btn size="sm" onClick={() => onOpen("map:hours")}>Voir les horaires</Btn></div> : null}
          </Section>
        ) : null}
        <Section title={box ? "Ses liaisons" : "Qui appelle qui"} className="jl-calls">
          <Lines items={(box ? lit : edges).map((e) => ({ key: e.id, label: named(e), value: soft(e.label), onClick: () => pick(e.id) }))} />
        </Section>
      </>
    );
  }

  // ── Synoptique : le trajet d'une donnée ───────────────────────────────
  // Qui écrit une table : sa collecte, ou l'onglet où l'on saisit.
  const WRITERS = { none: "un calcul de la base", db_trigger: "la base elle-même", manual: "une saisie à la main", cowork_external: "une routine Claude" };
  const tabName = (id) => (Nav.findNavItem(id) || { label: id }).label;
  function writersOf(table, links) {
    const by = table.owner_pipeline, tabs = (links.panels || []).filter((p) => (p.writes || []).includes(table.name)).map((p) => tabName(p.id));
    return by === "front" ? tabs : [WRITERS[by] || V.TILE_NAMES[by] || by, ...tabs];
  }
  // Une collecte que le relevé ne connaît pas n'a pas de fiche dans Santé : elle
  // ne s'ouvre pas, et son état vient du catalogue.
  const catalogued = (plans) => (plans ? [...(plans.pipelines || []), ...(plans.external_routines || [])] : []);
  function pausedSince(p) {
    const t = new Date((p.health && p.health.paused_since) || NaN);
    return isNaN(t) ? "en pause" : "en pause depuis le " + fmt.date(t);
  }

  function Flow({ slug: name, health, onNavigate }) {
    const file = useData(`${ARCH}flows/${name}.yaml`);
    const f = file.data || {}, tables = f.tables || [], panels = f.panels || [];
    const jobs = [f.pipeline, ...(f.related_pipelines || [])].filter((p) => p && p.id);
    const links = useData(tables.some((t) => t.write === false) ? LINKS : null);
    const plans = useData(jobs.some((p) => !health.by[p.id]) ? PLANS : null);
    if (file.error) return <Missing file={file} title="Le schéma n'a pas pu être lu" />;
    if (!file.data) return <Skeleton rows={6} />;
    // Le tuyau prend la couleur de ce qui y passe ; vert seulement si tout ce qui
    // l'alimente est à jour et mesuré.
    const states = jobs.map((p) => health.by[p.id]), has = (tone) => states.some((s) => s && s.tone === tone);
    const tone = has("bad") ? "bad" : has("warn") ? "warn" : states.length && states.every((s) => s && s.tone === "good") ? "good" : null;
    const pageName = (id) => (id === "mediatheque-pwa" ? "Médiathèque, page du téléphone" : tabName(id));
    // Beaucoup de noms courts : deux par rangée au téléphone.
    const stage = (label, cells, names, fed) => (
      <div className={cx("jl-stage", fed && tone && "is-" + tone)}>
        <h3 className="u-h3">{label}</h3>
        <div className={cx("jl-cells", names && names.length > 3 && names.every((n) => n.length < 18) && "is-pair")}>{cells}</div>
      </div>
    );
    const job = (p) => {
      const s = health.by[p.id], plan = !s && catalogued(plans.data).find((x) => x.id === p.id);
      const say = s ? s.say : (plan && plan.status === "paused" ? pausedSince(plan) + ", " : "") + "pas dans le relevé";
      const body = <><b>{V.TILE_NAMES[p.id] || p.id}</b><span className={cx("jl-state", s && s.tone && "is-" + s.tone)}>{say}</span></>;
      return s ? <button key={p.id} type="button" className="jl-cell" onClick={() => toHealth(onNavigate, s.id)}>{body}</button> : <span key={p.id} className="jl-cell">{body}</span>;
    };
    const lent = (t) => {
      const known = links.data && (links.data.tables || []).find((x) => x.name === t.name), by = known ? writersOf(known, links.data) : [];
      return by.length ? "écrite par " + (by.length > 1 ? by.slice(0, -1).join(", ") + " et " : "") + by[by.length - 1] : "lue seulement";
    };
    // Trois tables et plus que ce trajet ne fait que lire : une seule case, et
    // qui les écrit se lit dessous.
    const borrowed = tables.filter((t) => t.write === false), many = borrowed.length > 2, shown = many ? tables.filter((t) => t.write !== false) : tables;
    const notes = [["Sources", (f.source_api || []).map((s) => [s.name, s.detail])],
      ["Tables", tables.map((t) => [<Code>{t.name}</Code>, t.detail || (many && t.write === false ? "Seulement lue ici, " + lent(t).replace("lue seulement", "sans auteur connu") : null)])],
      ["Onglets", panels.map((p) => [pageName(p.id), p.detail])]].map(([t, rows]) => [t, rows.filter((r) => r[1])]).filter((s) => s[1].length);
    return (
      <>
        <Glass label={"Trajet : " + soft(f.label)} className="jl-flow">
          {stage("Sources", (f.source_api || []).map((s) => <span key={s.name} className="jl-cell">{soft(s.name)}</span>))}
          {stage(jobs.length > 1 ? "Collectes" : "Collecte", jobs.map(job))}
          {stage("Tables", [...shown.map((t) => <span key={t.name} className="jl-cell jl-code"><span>{pieces(t.name).map((x, i) => (i ? [<wbr key={i} />, x] : x))}</span>{t.write === false ? <span className="jl-dim">{lent(t)}</span> : null}</span>),
            many ? <span key="autres" className="jl-cell jl-dim">{`et ${borrowed.length} tables d'autres collectes`}</span> : null], shown.map((t) => t.name), true)}
          {stage("Onglets", panels.map((p) => (Nav.findNavItem(p.id)
            ? <button key={p.id} type="button" className="jl-cell" onClick={() => onNavigate(p.id)}>{tabName(p.id)}</button>
            : <span key={p.id} className="jl-cell">{pageName(p.id)}</span>)), panels.map((p) => pageName(p.id)), true)}
        </Glass>
        <div className="jl-pair">
          {jobs[0] && jobs[0].steps ? <Section title="Étape par étape"><div className="u-prose"><ol>{jobs[0].steps.map((s, i) => <li key={i}><Said>{s}</Said></li>)}</ol></div></Section> : null}
          {(f.notes || []).length || notes.length ? (
            <div>
              {(f.notes || []).length ? <Section title="À savoir"><div className="u-prose"><ul>{f.notes.map((s, i) => <li key={i}><Said>{s}</Said></li>)}</ul></div></Section> : null}
              {notes.map(([title, rows]) => (
                <Section key={title} title={title}>
                  <dl className="jl-notes">{rows.map(([n, d], i) => <div key={i}><dt>{typeof n === "string" ? soft(n) : n}</dt><dd><Said>{d.replace(/[^.!?…]$/, "$&.")}</Said></dd></div>)}</dl>
                </Section>
              ))}
            </div>
          ) : null}
        </div>
      </>
    );
  }

  // ── Synoptique : les horaires ─────────────────────────────────────────
  // Les crons du dépôt sont en UTC ; on les montre à l'heure de l'appareil.
  const DAYS = ["dim.", "lun.", "mar.", "mer.", "jeu.", "ven.", "sam."];
  const hm = (min) => `${Math.floor(min / 60)}\u00a0h\u00a0${String(min % 60).padStart(2, "0")}`;
  function planOf(p, now) {
    const text = p.cron || (/cron ([\d*,/-]+ [\d*,/-]+ \S+ \S+ [\d*,/-]+)/.exec(p.trigger || "") || [])[1] || "";
    return String(text).split(/,\s+/).map((c) => {
      const m = /^(\d+) (\d+) \* \* (\S+)$/.exec(c.trim());
      if (!m) return null;
      const d = new Date(now);
      d.setUTCHours(+m[2], +m[1], 0, 0);
      const shift = d.getDay() - d.getUTCDay() + 7; // passé minuit ici, encore la veille en UTC
      const days = m[3] === "*" ? null : m[3].split(",").flatMap((x) => { const r = /^(\d)-(\d)$/.exec(x); return r ? DAYS.map((_, i) => i).filter((i) => i >= +r[1] && i <= +r[2]) : [+x]; }).map((i) => (i + shift) % 7);
      return { min: d.getHours() * 60 + d.getMinutes(), days };
    }).filter(Boolean).sort((a, b) => a.min - b.min);
  }

  function Hours({ health, now, onNavigate }) {
    const file = useData(PLANS);
    if (file.error) return <Missing file={file} title="Les horaires n'ont pas pu être lus" />;
    if (!file.data) return <Skeleton rows={6} />;
    const bare = (text) => String(text || "").replace(/\s*\([^)]*\)/g, "").trim(); // sans ses parenthèses
    const list = catalogued(file.data).map((p) => ({ id: p.id, name: V.TILE_NAMES[p.id] || soft(bare(p.name)), paused: p.status === "paused", plan: planOf(p, now), p }));
    const d = new Date(now), at = d.getHours() * 60 + d.getMinutes();
    const runsOn = (day) => list.filter((x) => !x.paused).flatMap((x) => x.plan.filter((t) => !t.days || t.days.includes(day)).map((t) => ({ ...t, name: x.name }))).sort((a, b) => a.min - b.min);
    const runs = runsOn(d.getDay());
    let next = runs.find((r) => r.min > at), wait = "prochain passage";
    for (let i = 1; !next && i < 8; i++) { next = runsOn((d.getDay() + i) % 7)[0]; wait = i === 1 ? "demain" : DAYS[(d.getDay() + i) % 7]; }
    const fixed = list.filter((x) => x.plan.length && !x.paused).sort((a, b) => a.plan[0].min - b.plan[0].min), loose = list.filter((x) => !x.plan.length && !x.paused), paused = list.filter((x) => x.paused);
    const when = (x) => (x.plan.length > 1 ? `${x.plan.length} fois par jour` : hm(x.plan[0].min)) + (x.plan[0].days ? ", " + x.plan[0].days.map((i) => DAYS[i]).join(", ").replace(/, ([^,]+)$/, " et $1") : "");
    // « Après chaque run de daily_digest » devient « après Veille IA quotidienne » ;
    // une routine dont on n'a que les heures observées part « vers 20 h ».
    const said = (p) => {
      const seen = /entre (\d\d):(\d\d)\b.*\bUTC/.exec(p.trigger || "");
      if (seen) { const t = new Date(now); t.setUTCHours(+seen[1], +seen[2]); return `vers ${t.getHours()}\u00a0h`; }
      const text = bare(p.human_time || p.trigger).split(" : ")[0], after = /^Après chaque run de (\w+)$/.exec(text);
      return after ? "après " + (V.TILE_NAMES[after[1]] || after[1]) : soft(text);
    };
    const line = (x, label) => { const s = health.by[x.id]; return { key: x.id, label: x.name, value: label, onClick: s && (() => toHealth(onNavigate, s.id)), title: s ? `${x.name} : ${s.say}` : undefined }; };
    // En pause dans le catalogue : ce que Santé en dit d'abord, s'il la connaît.
    // Le titre a déjà dit qu'elle ne passe plus, la ligne en donne la date.
    const halted = (x) => ((health.by[x.id] || {}).say || pausedSince(x.p)).replace(/^(?:en pause|à l'arrêt) (?=depuis )/, "");
    const unknown = list.filter((x) => !health.by[x.id]).map((x) => x.name);
    return (
      <>
        <Glass label="Passages prévus aujourd'hui" className="jl-day">
          <p className="jl-next">{next ? <><b>{hm(next.min)}</b><span>{wait + "\u00a0: " + next.name}</span></> : <span>Aucun passage prévu</span>}</p>
          <div className="jl-ribbon" style={{ "--now": at / 1440 }} role="img" aria-label={`${runs.length} passages prévus aujourd'hui, ${runs.filter((r) => r.min <= at).length} déjà passés`}>
            {runs.map((r, i) => <i key={i} className={cx(r.min <= at && "is-past", r === next && "is-next")} style={{ "--x": r.min / 1440 }} />)}
          </div>
          <div className="jl-hours" aria-hidden="true">{[0, 6, 12, 18, 24].map((h) => <span key={h} style={{ "--x": h / 24 }}>{h + "\u00a0h"}</span>)}</div>
        </Glass>
        <div className="jl-pair is-hours">
          <Section title="À heure fixe" note="Heure prévue. GitHub part souvent plus tard."><Lines items={fixed.map((x) => line(x, when(x)))} /></Section>
          {loose.length || paused.length ? (
            <div>
              {loose.length ? <Section title="Sans heure fixe"><Lines items={loose.map((x) => line(x, said(x.p)))} /></Section> : null}
              {paused.length ? <Section title="Ne passent plus"><Lines items={paused.map((x) => line(x, halted(x)))} /></Section> : null}
            </div>
          ) : null}
        </div>
        {unknown.length ? <p className="u-note">{`Pas dans le relevé de Santé, donc sans fiche à ouvrir\u00a0: ${unknown.join(", ")}.`}</p> : null}
      </>
    );
  }

  // ── Les tables ────────────────────────────────────────────────────────
  const PACK = 40;
  // Combien de lignes montrer : jamais un bouton pour une seule ligne de plus.
  const cutAt = (total, wanted) => (total - wanted > 1 ? wanted : total);
  // `words` : la recherche générale qui mène ici sert de premier filtre.
  function Tables({ words }) {
    const file = useData(LINKS), asked = words.join(" ");
    const [typed, setQuery] = useKept("lab.tables:" + asked, null);
    const [shown, setShown] = useKept("lab.tables.shown:" + asked, PACK);
    if (file.error) return <Missing file={file} title="Les dépendances n'ont pas pu être lues" />;
    if (!file.data) return <Skeleton rows={8} />;
    const rows = (file.data.tables || []).map((t) => {
      const reads = (file.data.panels || []).filter((p) => (p.reads || []).includes(t.name)).map((p) => tabName(p.id));
      return {
        name: t.name, dead: t.status === "orphan", note: t.notes,
        by: writersOf(t, file.data).join(", ") || "le cockpit",
        reads: reads.join(", ") || (t.rls === "service_role" ? "aucun onglet, réservée aux collectes" : "aucun onglet"),
      };
    });
    const pick = (q) => { const w = fold(q).split(/\s+/).filter(Boolean); return rows.filter((r) => { const all = fold([r.name, r.by, r.reads].join(" ")); return w.every((x) => all.includes(x)); }); };
    const query = typed === null ? (asked && pick(asked).length ? asked : "") : typed;
    const hits = pick(query), live = hits.filter((r) => !r.dead), dead = hits.filter((r) => r.dead), count = cutAt(live.length, shown);
    return (
      <>
        <Search value={query} onChange={(q) => { setQuery(q); setShown(PACK); }} placeholder="Table, onglet ou collecte" />
        {live.length ? (
          <div>
            <div className="jl-cols" aria-hidden="true"><span>Table</span><span>Écrite par</span><span>Lue par</span></div>
            <ul className="jl-tables">
              {live.slice(0, count).map((r) => (
                <li key={r.name}><Code>{r.name}</Code><span><i>Écrite par </i>{r.by}</span><span><i>Lue par </i>{r.reads}</span></li>
              ))}
            </ul>
          </div>
        ) : <Empty title={`Aucune table${dead.length ? " en service" : ""} pour « ${query.trim()} »`} action={<Btn onClick={() => setQuery("")}>Effacer la recherche</Btn>} />}
        <Rest left={live.length - count} by={cutAt(live.length, count + PACK) - count} fem onMore={() => setShown(count + PACK)} />
        {dead.length ? (
          <More summary={`${fmt.plural(dead.length, "table")} hors service`} open={!live.length} key={query ? "cherche" : "repos"}>
            <ul className="jl-tables is-dead">{dead.map((r) => <li key={r.name}><Code>{r.name}</Code><span><Said>{r.note || "Plus aucun onglet ne la lit."}</Said></span></li>)}</ul>
          </More>
        ) : null}
      </>
    );
  }

  // ── La recherche ──────────────────────────────────────────────────────
  // Titres d'abord, puis le texte entier des documents, lus au premier mot tapé.
  const plain = (s) => soft(s.replace(/\n\s*(?:[-*]|\d+\.)\s+/g, " ").replace(/\]\([^)]*\)/g, "").replace(/-{3,}/g, "").replace(/[*`#|>[\]]+/g, "").replace(/\s+/g, " ")).trim();
  // L'extrait : l'endroit du texte qui réunit le plus de mots cherchés, pris au
  // début de sa phrase quand elle commence juste avant.
  function snippet(text, folded, words) {
    let at = -1, most = 0;
    words.forEach((w) => {
      for (let i = folded.indexOf(w), n = 0; i >= 0 && n < 60; i = folded.indexOf(w, i + w.length), n++) {
        const near = folded.slice(Math.max(0, i - 30), i + 120), k = words.filter((x) => near.includes(x)).length;
        if (k > most || (k === most && i < at)) { most = k; at = i; }
      }
    });
    if (at < 0) return null;
    const from = Math.max(0, at - 40), stop = text.lastIndexOf(". ", at) + 2;
    if (stop > 1 && stop >= from) return plain(text.slice(stop, at + 150));
    const start = from ? text.indexOf(" ", from) + 1 : 0;
    return (start ? "… " : "") + plain(text.slice(Math.min(start, at), at + 150)).replace(/^[\s:;,.)»]+/, "");
  }
  // On cherche dans ce qui s'affiche : une fiche d'onglet y a ses titres en clair,
  // et un titre se détache de la phrase qui le suit.
  function searchable(text, tab) {
    const raw = (tab ? text.replace(/^## Scope\n[^#]*/m, "") : text).replace(/^# .+\n/, "")
      .replace(/^#{2,4} (.+)$/gm, (_, title) => (tab ? partName(title) : title) + "\u00a0:");
    return { raw, folded: fold(raw) };
  }
  // Ce qu'un schéma montre, en texte : c'est là-dedans qu'on cherche. Le reste de
  // son YAML (tracé, crons, gestes de réparation) n'est pas à l'écran.
  const SHOWN = /^(title|subtitle|meta|label|name|detail|steps|notes)$/;
  function shownIn(path, text) {
    const plans = path === PLANS; // les horaires n'en montrent que les noms
    const walk = (x, key) => (Array.isArray(x) ? x.flatMap((y) => walk(y, key)) : x && typeof x === "object" ? Object.entries(x).flatMap(([k, y]) => walk(y, k))
      : key === "id" ? [V.TILE_NAMES[x] || (Nav.findNavItem(x) || {}).label] : !plans && SHOWN.test(key) ? [String(x).replace(/[.\s]+$/, "")] : []);
    try { return walk(parse(path, text), "").filter(Boolean).join(plans ? ", " : ". "); } catch { return ""; }
  }
  function find(query) {
    const words = fold(query).split(/[\s,;]+/).filter((w) => w.length > 1);
    if (!words.length) return { words, groups: [], total: 0 };
    const seek = (key, title, text, extra) => {
      const name = fold([title, ...(extra || [])].join(" ")), folded = text ? text.folded : "", all = words.every((w) => name.includes(w));
      if (!all && !words.every((w) => name.includes(w) || folded.includes(w))) return null;
      // Le titre suffit à dire pourquoi la page est là ; sinon, l'extrait le dit.
      const told = words.every((w) => fold(title).includes(w)) || !folded;
      return { key, title, rank: all ? 1000 : Math.min(folded.split(words[0]).length, 999), say: told ? null : snippet(text.raw, folded, words) };
    };
    const body = (path) => { const got = path && files.get(path); if (!got || got.text === undefined) return null; return (got.search = got.search || searchable(/\.yaml$/.test(path) ? shownIn(path, got.text) : got.text, path.startsWith(SPECS + "tab-"))); };
    const decided = readDecisions((files.get(DECISIONS) || {}).text).map((d) => { d.search = d.search || searchable(d.body); return seek(d.key, d.title, d.search, ["adr-" + d.n]); });
    const groups = [["Onglets", tabGroups()], ["Schémas", [{ items: [TOP] }, ...MAPS]], ["Guides", GUIDES]].map(([label, from]) => [label, from.flatMap((g) => g.items).map((it) => seek(it[0], it[1], body(it[2]), it[3]))])
      .concat([["Décisions", decided]]).map(([label, hits]) => ({ label, hits: hits.filter(Boolean).sort((a, b) => b.rank - a.rank) })).filter((g) => g.hits.length);
    return { words, groups, total: groups.reduce((n, g) => n + g.hits.length, 0) };
  }
  const corpus = () => [...new Set([...staticItems().map((it) => it[2]), DECISIONS])];

  function Marked({ text, words }) {
    const folded = fold(text), cuts = [];
    words.forEach((w) => { for (let at = folded.indexOf(w); at >= 0; at = folded.indexOf(w, at + w.length)) cuts.push([at, at + w.length]); });
    cuts.sort((a, b) => a[0] - b[0]);
    const out = [];
    let end = 0;
    cuts.forEach(([a, b], i) => { if (a < end) return; out.push(text.slice(end, a), <mark key={i}>{text.slice(a, b)}</mark>); end = b; });
    return <>{out}{text.slice(end)}</>;
  }

  // Ce que trouve une recherche, et la phrase qui le dit sous le titre. `turn`
  // change quand les documents viennent d'être relus.
  function useFound(query, turn) {
    const [reading, setReading] = useState(true);
    const on = !!query;
    useEffect(() => {
      if (!on) return undefined;
      let live = true;
      Promise.all(corpus().map(load)).then(() => { if (live) setReading(false); });
      return () => { live = false; };
    }, [on]);
    const res = useMemo(() => (on ? find(query) : null), [query, reading, turn]);
    if (!res) return null;
    const unread = reading ? 0 : corpus().filter((p) => (files.get(p) || {}).error).length;
    const count = res.total ? fmt.plural(res.total, "page trouvée", "pages trouvées") : `Rien pour « ${query.trim()} »`;
    const say = !res.words.length ? "Deux lettres au moins" : reading ? "Lecture des documents" : count + (unread ? `, ${fmt.plural(unread, "document non lu", "documents non lus")}` : "");
    return { ...res, say, none: !!res.words.length && !res.total && !reading };
  }

  function Results({ found, query, current, onOpen, onClear }) {
    // Les rayons dépliés, oubliés dès que la recherche change.
    const [full, setFull] = useKept("lab.results", { query, labels: [] });
    const labels = full.query === query ? full.labels : [];
    const FEW = 6;
    return (
      <div className="jl-list">
        {found.groups.map((g) => {
          const count = labels.includes(g.label) ? g.hits.length : cutAt(g.hits.length, FEW);
          return (
            <div key={g.label} className="jl-group">
              <h2 className="u-h3">{g.label}</h2>
              <Strips label={g.label}>
                {g.hits.slice(0, count).map((h) => (
                  <Strip key={h.key} className="jl-hit" on={h.key === current} title={<Marked text={h.title} words={found.words} />} meta={h.say ? <Marked text={h.say} words={found.words} /> : null} onClick={() => onOpen(h.key, found.words)} />
                ))}
              </Strips>
              <Rest size="sm" left={g.hits.length - count} onMore={() => setFull({ query, labels: [...labels, g.label] })} />
            </div>
          );
        })}
        {found.none ? <Btn onClick={onClear}>Effacer la recherche</Btn> : null}
      </div>
    );
  }

  // ── Les rayons ────────────────────────────────────────────────────────
  // Un onglet dit à quoi il sert (la phrase de tête de sa fiche) et si sa fiche
  // est à revoir.
  function Shelf({ groups, current, say, old, onOpen }) {
    return (
      <div className="jl-list">
        {groups.map((g) => (
          <div key={g.label} className="jl-group">
            <h2 className="u-h3">{g.label}</h2>
            <Strips label={g.label}>
              {g.items.map(([key, title]) => (
                <Strip key={key} className={cx("jl-line", say && "has-say")} on={key === current} meta={say && say[key]}
                  title={<><span>{title}</span>{old && old.includes(key) ? <small>à revoir</small> : null}</>} onClick={() => onOpen(key)} />
              ))}
            </Strips>
          </div>
        ))}
      </div>
    );
  }
  const numberOf = (d) => "ADR-" + String(d.n).padStart(2, "0");
  // « Jobs Radar : lire une annonce n'est pas postuler » : le sujet se repère,
  // la phrase se lit.
  function Topic({ title }) {
    const at = title.indexOf("\u00a0: ");
    return at > 0 && at < 48 ? <>{title.slice(0, at)}<span className="jl-rest">{title.slice(at)}</span></> : title;
  }
  function Journal({ file, current, onOpen }) {
    const [shown, setShown] = useKept("lab.journal", PACK);
    if (file.error) return <Missing file={file} title="Les décisions n'ont pas pu être lues" />;
    if (file.text === undefined) return <Skeleton rows={8} />;
    const list = readDecisions(file.text), groups = [];
    const count = cutAt(list.length, Math.max(shown, list.findIndex((d) => d.key === current) + 1));
    list.slice(0, count).forEach((d) => {
      const label = /-Q/.test(d.date) ? dayOf(d.date) : new Date(+d.date.slice(0, 4), +d.date.slice(5, 7) - 1, 1).toLocaleDateString("fr-FR", { month: "long", year: "numeric" });
      const last = groups[groups.length - 1];
      if (last && last.label === label) last.items.push(d); else groups.push({ label, items: [d] });
    });
    return (
      <div className="jl-list">
        {groups.map((g, i) => (
          <div key={i} className="jl-group">
            <h2 className="u-h3">{g.label[0].toUpperCase() + g.label.slice(1)}</h2>
            <Strips label={g.label}>
              {g.items.map((d) => <Strip key={d.key} className="jl-adr" on={d.key === current} dim={!!d.by} title={<Topic title={d.title} />} meta={d.by ? "Remplacée par " + d.by : /-Q/.test(d.date) ? null : dayOf(d.date)} trail={numberOf(d)} onClick={() => onOpen(d.key)} />)}
            </Strips>
          </div>
        ))}
        <Rest left={list.length - count} by={cutAt(list.length, count + PACK) - count} fem onMore={() => setShown(count + PACK)} />
      </div>
    );
  }

  // La fiche d'une collecte, ouverte dans Santé.
  const toHealth = (onNavigate, id) => {
    try { if (id) localStorage.setItem("sante-open", JSON.stringify(id)); } catch {}
    onNavigate("sante");
  };

  // L'état des collectes, tel que Santé le lit : mêmes noms, mêmes mots, mêmes
  // comptes. Ici il teinte les schémas, il ne les allume pas (l'alarme se dit une
  // fois, dans Santé). `tone` n'est "good" que pour une collecte à jour et mesurée :
  // au repos, en pause ou inconnue, elle n'a pas de couleur.
  function healthOf(rows, now) {
    const board = V.boardModel(rows, now), by = {};
    const low = (text) => text.charAt(0).toLowerCase() + text.slice(1);
    board.groups.flatMap((g) => g.tiles).forEach((t) => {
      const broken = t.tone === "bad" || t.tone === "lost", known = t.tone === "known";
      by[t.id] = {
        id: t.id, name: window.briefView.nameOf(t.row), panels: t.row.panels || [],
        tone: broken ? "bad" : t.tone ? "warn" : t.state === "à jour" ? "good" : null,
        word: known ? "en échec" : t.state,
        say: known ? "en échec, données encore à jour" : t.tone || V.isPaused(t.row) ? low(V.storyOf(t.row, now, board).state) : t.state,
      };
    });
    const all = Object.values(by);
    // « 4 à l'arrêt, 2 en échec » ; tout à jour, leur nombre ; sinon « 18, aucune
    // en panne » (certaines sont au repos), ou « état inconnu » quand on ne sait
    // rien de la plupart. `parts` : la même phrase, chaque état avec sa couleur.
    const tally = (list) => {
      if (!list.length) return null;
      const n = (word) => list.filter((x) => x.word === word).length, fine = n("à jour"), blind = list.filter((x) => /inconnu/.test(x.word)).length;
      const say = (...parts) => ({ parts, tone: parts[0].tone, text: parts.map((p) => p.text).join(", ") });
      if (board.checkStale) return say({ text: "état inconnu" });
      const wrong = [["en panne", "bad"], ["à l'arrêt", "bad"], ["en échec", "warn"]].filter(([word]) => n(word)).map(([word, tone]) => ({ tone, text: (n(word) + " " + word).replace(/ /g, "\u00a0") }));
      if (wrong.length) return say(...wrong);
      if (fine === list.length) return say({ tone: "good", text: fine > 1 ? fine + "\u00a0à jour" : "à jour" });
      return say({ text: blind * 2 > list.length ? "état inconnu" : `${list.length}, aucune en\u00a0panne` });
    };
    return { by, tally, all: tally(all), of: (tab) => all.filter((x) => x.panels.includes(tab)), sum: (routines) => tally(all.filter((x) => /_routine$/.test(x.id) === routines)) };
  }

  // ── Se repérer ────────────────────────────────────────────────────────
  // Où en est la lecture : la ligne lue, les parties dépliées, et le lien suivi avec
  // sa hauteur à l'écran. Tout vaut encore quand le téléphone a été plié.
  const boxOf = (page) => page.closest(".u-pane-scroll, .u-sheet-body");
  const depth = (page, el) => el.getBoundingClientRect().top - boxOf(page).getBoundingClientRect().top;
  const linksOf = (page) => [...page.querySelectorAll("a[data-open]")];
  const placeOf = (page, link) => ({ back: bookmark(boxOf(page)), folds: [...page.querySelectorAll("details")].map((d) => d.open), link: linksOf(page).indexOf(link), depth: link ? depth(page, link) : 0 });
  function putBack(page, place) {
    page.querySelectorAll("details").forEach((d, i) => { d.open = !!place.folds[i]; });
    const link = linksOf(page)[place.link], box = boxOf(page);
    (link || page).focus({ preventScroll: true });
    if (link) box.scrollTop += depth(page, link) - place.depth; else place.back(box);
  }

  // L'état du Lab : `open`, la page choisie ; `view`, le rayon ; `home`, la vue
  // d'ensemble tient la page tant qu'on n'a touché à rien ; `words`, les mots
  // cherchés, à surligner ; `trail`, les pages quittées par un lien, la dernière
  // à la fin. `asked` : la page qu'un autre onglet demande, et où revenir.
  const startAt = (asked) => ({
    open: asked && asked.page, view: asked ? kindOf(asked.page) : "tab", home: true, words: [],
    trail: asked && asked.from ? [{ tab: asked.from }] : [],
  });

  // ── L'onglet ──────────────────────────────────────────────────────────
  function PanelJarvisLab({ data, onNavigate }) {
    const rows = (data && data.pipeline_health) || [];
    const now = Date.now();
    const health = useMemo(() => healthOf(rows, Date.now()), [rows]);
    const [asked] = useState(askedPage);
    const [at, setAt] = useKept("lab.page", () => startAt(asked), !!asked);
    const [query, setQuery] = useKept("lab.query", "", !!asked);
    const [left] = useKept("lab.place", () => ({ place: null }), !!asked);   // où en était la lecture au départ
    const [busy, setBusy] = useState(false);
    const wide = useRoom() >= 2;
    const field = useRef(null), page = useRef(null), landing = useRef(left.place);
    const found = useFound(query, busy);

    // Avec de la place, une page est toujours ouverte et la liste montre son
    // rayon : la vue d'ensemble d'abord, puis la première du rayon choisi. Sur
    // téléphone, rien ne s'ouvre sans un geste.
    const view = wide && at.open && at.open !== HOME ? kindOf(at.open) : at.view;
    const diary = useFile(view === "adr" ? DECISIONS : null), journal = readDecisions(diary.text);
    const shelves = { tab: tabGroups(), map: MAPS, doc: GUIDES };
    const first = view === "adr" ? (journal[0] || {}).key : shelves[view][0].items[0][0];
    const key = at.open || (wide && (at.home ? HOME : first)) || null;
    const [kind, id] = key ? [kindOf(key), key.slice(key.indexOf(":") + 1)] : [];
    const file = useFile(key && kind !== "map" ? pathOf(key) : null);
    const doc = useMemo(() => {
      if (file.text === undefined) return null;
      if (kind !== "adr") return readDoc(file.text, kind);
      const d = readDecisions(file.text).find((x) => x.key === key);
      return d ? { ...readDoc(d.body, "adr"), decision: d, kin: kinOf(d, readDecisions(file.text)) } : { sections: [], toc: [], gone: true };
    }, [file.text, key]);

    const put = (change) => { landing.current = null; setAt((was) => ({ ...was, ...change })); };
    const shelfOf = (next) => (wide && next !== HOME ? kindOf(next) : at.view);
    // Prendre une page dans la liste, ou en suivre une depuis la page : seule la
    // seconde se rebrousse. Sur téléphone, la liste derrière la fenêtre ne bouge
    // pas : la fermer ramène où on était.
    const choose = (next, words) => put({ open: next, view: shelfOf(next), words: words || [], trail: [] });
    const visit = (next, link) => {
      if (next === key) return;
      const stop = { key, place: placeOf(page.current, link) };
      page.current.focus({ preventScroll: true });
      put({ open: next, view: shelfOf(next), words: [], trail: [...at.trail, stop].slice(-20) });
    };
    const last = at.trail[at.trail.length - 1];
    const back = () => {
      if (last.tab) { onNavigate(last.tab); return; }
      put({ open: last.key, view: shelfOf(last.key), words: [], trail: at.trail.slice(0, -1) });
      landing.current = last.place;
    };
    // Retenu au départ, quel qu'en soit le chemin : la page est encore à l'écran.
    useLayoutEffect(() => () => { left.place = page.current && placeOf(page.current); }, []);
    useLayoutEffect(() => {
      if (!landing.current || !page.current || (kind !== "map" && !doc)) return;
      putBack(page.current, landing.current);
      landing.current = null;
    }, [key, !!doc]);
    // Ouverte d'office puis lue, une page compte comme choisie : plier l'écran la
    // garde sous les yeux.
    useEffect(() => {
      const box = wide && !at.open && page.current && boxOf(page.current);
      if (!box) return undefined;
      const adopt = () => { if (box.scrollTop > 40) put({ open: key }); };
      box.addEventListener("scroll", adopt, { passive: true });
      return () => box.removeEventListener("scroll", adopt);
    }, [wide, key, !at.open]);
    const lit = (!wide && (at.trail.find((t) => t.key) || {}).key) || key;
    useEffect(() => {
      const strip = wide && document.querySelector(".jl-list .u-strip.is-on");
      if (strip) strip.scrollIntoView({ block: "nearest" });
    }, [wide, key, view, !found, !diary.text]);

    const index = useData(INDEX), catalog = useData(CATALOG);
    const dates = useMemo(() => index.data && Object.fromEntries((index.data.tabs || []).map((t) => ["tab:" + (t.dom_id || t.slug), t.last_updated])), [index.data]);
    const entries = useMemo(() => ((catalog.data && catalog.data.cockpit_tabs && catalog.data.cockpit_tabs.groups) || []).flatMap((g) => g.tabs || []), [catalog.data]);
    const says = useMemo(() => Object.fromEntries(entries.map((t) => ["tab:" + t.id, soft(t.description)])), [entries]);
    // À revoir : une fiche en retard de plus de trois mois sur la dernière revue.
    const tabs = shelves.tab.flatMap((g) => g.items).map((it) => ({ key: it[0], date: (dates && dates[it[0]]) || "" }));
    const latest = tabs.map((t) => t.date).sort().pop(), late = tabs.filter((t) => t.date && Date.parse(latest) - Date.parse(t.date) > 90 * 86400000);
    const month = (date) => new Date(date).toLocaleDateString("fr-FR", { month: "long", year: date.slice(0, 4) === String(new Date(now).getFullYear()) ? undefined : "numeric" });
    const news = {
      tab: tabs.length + " onglets, " + (late.length ? `${fmt.plural(late.length, "fiche pas revue", "fiches pas revues")} depuis ${month(late.map((t) => t.date).sort().pop())}`
        : latest ? "dernière revue le " + dayOf(latest) : "chacun sa fiche"),
      map: `${MAPS.flatMap((g) => g.items).length} schémas, état des collectes compris`,
      doc: `${GUIDES.flatMap((g) => g.items).length} modes d'emploi et règles du dépôt`,
      adr: journal.length ? `${journal.length} décisions, dernière le ${dayOf(journal[0].date)}` : "Le journal du projet",
    }[view];
    const refresh = async () => {
      setBusy(true);
      const failed = await reread();
      setBusy(false);
      toast(failed ? `Relecture incomplète : ${failed.error}.` : "Documents relus", failed ? { kind: "error" } : undefined);
    };

    const decision = doc && doc.decision;
    const title = decision ? decision.title : kind === "adr" ? "Décision " + id : key && titleOf(key);
    const meta = decision ? `${numberOf(decision)}, ${dayOf(decision.date)}` : doc && doc.lead;
    const map = kind === "map" && (id === "overview" ? <Overview health={health} onOpen={visit} onNavigate={onNavigate} />
      : id === "hours" ? <Hours health={health} now={now} onNavigate={onNavigate} />
      : id === "tables" ? <Tables key={at.words.join(" ")} words={at.words} />
      : <Flow slug={id.split("/")[1]} health={health} onNavigate={onNavigate} />);
    const facts = kind === "tab" && doc ? tabFacts({ id, health, entry: entries.find((t) => t.id === id), date: dates && dates[key], onNavigate }) : [];
    const toc = doc && doc.toc.length > 3 ? doc.toc : null;
    const stopName = last && (last.tab ? tabName(last.tab) : kindOf(last.key) === "adr" ? "la décision " + last.key.slice(4) : titleOf(last.key));

    // Un renvoi vers un autre document ou une partie de celui-ci, ou une commande
    // à copier. Le lien suivi disparaît avec sa page : le clavier reprend au début
    // de la nouvelle.
    const follow = (e) => {
      const a = e.target.closest("a[data-open], a[data-go], button[data-copy]");
      if (!a) return;
      if (a.nodeName === "BUTTON") { copy(a.previousElementSibling.textContent.trim()); return; }
      e.preventDefault();
      if (a.dataset.open) visit(a.dataset.open, a); else goTo(decodeURIComponent(a.dataset.go));
    };
    const around = doc && (facts.length || toc || (doc.kin && doc.kin.length)) ? (
      <aside className={cx("jl-side", !facts.length && !(doc.kin && doc.kin.length) && "is-bare")}>
        {facts.length ? <Lines items={facts} /> : null}
        {toc ? <nav className="jl-toc" aria-label="Sommaire"><ul>{toc.map((s) => <li key={s.id}><button type="button" onClick={() => goTo(s.id)}>{s.title}</button></li>)}</ul></nav> : null}
        {(doc.kin || []).map(([label, list]) => (
          <Section key={label} title={label} className="jl-calls">
            <Lines items={list.map((d) => ({ key: d.key, label: <Topic title={d.title} />, value: numberOf(d), onClick: () => visit(d.key) }))} />
          </Section>
        ))}
      </aside>
    ) : null;
    const detail = key ? (
      <article ref={page} className={cx("jl-page", decision && "is-adr")} tabIndex={-1} onClick={follow}>
        <header className="jl-head">
          {last ? <Btn size="sm" icon="arrow_left" className="jl-back" onClick={back}>Revenir à {stopName}</Btn> : null}
          <h2 className="jl-name">{fmt.apos(title)}</h2>
          {meta ? <p className={kind === "tab" ? "jl-lead" : "u-note"}>{meta}</p> : null}
          {decision && decision.by ? <Btn size="sm" onClick={() => visit("adr:" + +decision.by.slice(4))}>Remplacée par {decision.by}</Btn> : null}
        </header>
        {map || (file.error ? <Missing file={file} title={kind === "tab" ? "La fiche n'a pas pu être lue" : "Le document n'a pas pu être lu"} />
          : !doc ? <Skeleton rows={8} />
          : doc.gone ? <Empty title="Décision introuvable" action={<Btn onClick={() => put({ open: null, view: "adr", home: false, trail: [] })}>Voir toutes les décisions</Btn>}>Elle n'est pas dans le journal du dépôt.</Empty>
          : (
            <>
              {decision ? null : around}
              <div className="jl-body">
                <Reading key={key} doc={doc} words={at.words} still={!!landing.current} />
                {kind === "tab" ? <TabTables id={id} /> : null}
              </div>
              {decision ? around : null}
            </>
          ))}
      </article>
    ) : null;

    const foot = (kind === "tab" && id !== "jarvis-lab") || toc ? (
      <>
        {kind === "tab" && id !== "jarvis-lab" ? <Btn kind="solid" className="jl-go" onClick={() => onNavigate(id)}>Ouvrir l'onglet</Btn> : null}
        {toc ? <Select className="jl-jump" label="Aller à une partie" value="" onChange={(v) => goTo(v)} options={[{ value: "", label: "Sommaire" }, ...toc.map((s) => ({ value: s.id, label: s.title }))]} /> : null}
      </>
    ) : null;

    return (
      <Split className="jl" title={decision ? "Décision " + decision.n : title} itemKey={key} onClose={() => put({ open: null, words: [], trail: [] })} detail={detail} foot={foot}
        empty={diary.error ? <Empty title="Rien à lire">Les décisions n'ont pas pu être lues.</Empty> : <Skeleton rows={8} />}>
        <Head title="Jarvis Lab" meta={<span role="status">{V.typo(found ? found.say : news)}</span>} actions={<Btn icon="refresh" label="Relire les documents" busy={busy} onClick={refresh} />} />
        <Search value={query} onChange={setQuery} placeholder="Chercher partout" label="Chercher dans tous les documents" inputRef={field} />
        {found ? <Results found={found} query={query} current={lit} onOpen={choose} onClear={() => { setQuery(""); field.current.focus(); }} /> : (
          <>
            <Strips label="Tout le cockpit" className="jl-top">
              <Strip title={TOP[1]} on={lit === HOME} onClick={() => choose(HOME)}
                meta={health.all ? "Collectes\u00a0: " + health.all.text : "Ce qui compose le cockpit, et qui appelle qui"} />
            </Strips>
            <Seg label="Rayon" className="jl-rayons" value={view} onChange={(v) => put({ open: null, view: v, home: false, words: [], trail: [] })} options={VIEWS} />
            {view === "adr" ? <Journal file={diary} current={lit} onOpen={choose} />
              : <Shelf groups={shelves[view]} current={lit} say={view === "tab" && !catalog.error ? says : null} old={view === "tab" ? late.map((t) => t.key) : null} onOpen={choose} />}
          </>
        )}
      </Split>
    );
  }
  // Pour Santé : les modes d'emploi qu'elle peut ouvrir ici, et une partie de
  // l'un d'eux, prête à lire (HTML filtré), qu'elle écrit dans la fiche d'une
  // collecte. null si le fichier n'a pas cette partie, ou ne se lit pas : il se
  // redemande alors à la fois suivante.
  PanelJarvisLab.guides = GUIDES.flatMap((g) => g.items).map((it) => it[0].slice(4));
  PanelJarvisLab.part = async (name, title) => {
    const path = pathOf("doc:" + name);
    if ((files.get(path) || {}).error) files.delete(path);
    const { text } = await load(path), part = text !== undefined && readDoc(text, "doc").sections.find((s) => s.title === title);
    return (part && part.html) || null;
  };

  window.PanelJarvisLab = PanelJarvisLab;
})();
