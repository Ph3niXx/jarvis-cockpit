// cockpit/panel-wiki.jsx
// Wiki IA : les concepts que la veille rencontre, en fiches à lire.
//
// Liste et fiche (UI.Split) : recherche, catégories et tri à gauche, la fiche à
// droite ; sur le téléphone fermé elle s'ouvre par-dessus la liste. L'adresse
// suit la fiche ouverte (#wiki/identifiant) : un rechargement, un lien partagé
// ou un second montage de l'onglet la retrouvent.
//
// Les fiches sont écrites par la veille du matin, en texte brut, sur trois
// niveaux. Rien ne se modifie ici, sauf les épingles, gardées sur l'appareil.
// Rapprochement des noms et termes cliquables : cockpit/lib/wiki-tooltip.js.
(function () {
  const { useState, useMemo, useEffect, useLayoutEffect, useRef } = React;
  const {
    fmt, track, toast, copy, toTop, useStored, useKept, useRoom, Page, Band, Split, Head, Section, Search, Select, Chips, Chip, Strips, Strip, List, Row, Btn, Rest, Empty, Skeleton,
  } = window.UI;
  const { fold, split, key, namesOf, mentions, elide, brief } = window.wikiTerms;

  const PACK = 60, MORE = 40;
  const SORTS = [{ value: "cites", label: "Plus cités" }, { value: "recents", label: "Récents" }, { value: "alpha", label: "De A à Z" }];

  // ── Dates et phrases ──────────────────────────────────────────────────
  const DAY = 86400000;
  const time = (d) => { const t = Date.parse(d); return Number.isFinite(t) ? t : 0; };
  // Un jour sans heure est un jour d'ici, pas minuit à Greenwich.
  const dayOf = (d) => { const x = d ? new Date(/^\d{4}-\d\d-\d\d$/.test(d) ? d + "T12:00:00" : d) : null; return x && !isNaN(x) ? x : null; };
  const noon = (x) => new Date(x.getFullYear(), x.getMonth(), x.getDate(), 12);
  // Une source date parfois un article du jour de l'événement qu'il annonce.
  const past = (d) => (d && time(d) <= Date.now() + DAY ? d : null);
  // Espaces insécables : une date ne se coupe pas en fin de ligne.
  const say = (x, options) => x.toLocaleDateString("fr-FR", options).replace(/^1 /, "1er ").replace(/ /g, "\u00a0");
  // « aujourd'hui », « hier », puis « 17 déc. » ou « 4 avr. 2025 » ; dans une
  // phrase, « le 17 décembre ».
  function when(d, inText) {
    const x = dayOf(d), now = new Date();
    if (!x) return null;
    const days = Math.round((noon(now) - noon(x)) / DAY);
    if (days === 0 || days === 1) return days ? "hier" : "aujourd'hui";
    return inText ? "le\u00a0" + fmt.date(x) : say(x, { day: "numeric", month: "short", year: x.getFullYear() === now.getFullYear() ? undefined : "numeric" });
  }
  // « Cité 12 fois depuis avril 2026, la dernière hier. »
  function cited(c) {
    if (!c.count) return "Pas encore cité.";
    const since = dayOf(c.since), last = when(c.last, true);
    if (c.count === 1) return `Cité une fois${last ? ", " + last : ""}.`;
    return `Cité ${fmt.n(c.count)} fois` + (since ? ` depuis ${say(since, { month: "long", year: "numeric" })}` : "") + (last ? `, la\u00a0dernière\u00a0${last}` : "") + ".";
  }
  // La nouvelle, en une ligne : ce que la veille a cité depuis sept jours, et
  // les concepts qui viennent d'y entrer.
  function news(list) {
    const since = Date.now() - 7 * DAY, total = fmt.plural(list.length, "concept");
    const now = list.filter((c) => time(c.last) >= since).length, fresh = list.filter((c) => time(c.since) >= since);
    const last = list.reduce((m, c) => (time(c.last) > time(m) ? c.last : m), null);
    const said = now ? `${total}, ${fmt.plural(now, "cité")} en 7 jours` : last ? `${total}, aucun cité depuis ${when(last, true)}` : `${total}, aucun cité pour l'instant`;
    return [said, fresh.length ? `${fresh.length > 1 ? "Nouveaux" : "Nouveau"} : ${fresh.slice(0, 3).map((c) => c.short).join(", ")}` : null];
  }

  // ── Les concepts ──────────────────────────────────────────────────────
  function buildConcepts(entries, rows) {
    const raw = new Map(rows.map((r) => [r.slug || r.id, r]));
    const list = entries.map((e) => {
      const r = raw.get(e.id) || {};
      const label = e.category_label;
      const name = split(e.title);
      // La précision est déjà dans le nom : inutile de la relire dans la phrase.
      const texts = [r.summary_beginner, r.summary_intermediate, r.summary_advanced].map((t) => elide(t).trim().replace(name.gloss ? ` (${name.gloss})` : "", ""));
      return {
        id: e.id, title: e.title, ...name, category: e.category, label, count: Number(e.read_count) || 0, last: e.updated_iso, since: e.created,
        texts, brief: brief(texts.find(Boolean), name.short), sources: r.sources || [], asked: r.related_concepts || [], links: new Set(),
        hay: fold([e.title, label, ...texts].join(" ")),
      };
    });
    // Concepts liés, dans les deux sens. La veille les nomme à sa façon
    // (« modele-frontier ») : on les rapproche par leur nom, pas seulement par
    // leur identifiant.
    const names = new Map();
    list.forEach((c) => [c.id, ...namesOf(c.title).map(key)].forEach((k) => { if (k && !names.has(k)) names.set(k, c); }));
    const resolve = (slug) => names.get(slug) || names.get(key(slug)) || null;
    list.forEach((c) => c.asked.forEach((slug) => {
      const other = resolve(slug);
      if (other && other !== c) { c.links.add(other); other.links.add(c); }
    }));
    list.forEach((c) => { c.related = [...c.links].sort((a, b) => b.count - a.count); });
    return { list, resolve };
  }

  const ORDER = {
    cites: (a, b) => b.count - a.count,
    recents: (a, b) => time(b.last) - time(a.last) || b.count - a.count,
    alpha: (a, b) => a.title.localeCompare(b.title, "fr"),
  };
  const termsOf = (query) => fold(query).split(/\s+/).filter(Boolean);
  const hasAll = (text, terms) => { const flat = fold(text); return terms.every((t) => flat.includes(t)); };
  // Un nom qui commence par ce qu'on tape passe devant un nom qui le contient,
  // puis devant un texte qui le cite.
  const rank = (c, terms) => (!hasAll(c.title, terms) ? 2 : fold(c.title).startsWith(terms[0]) ? 0 : 1);
  function select(list, view) {
    const terms = termsOf(view.query);
    const found = list.filter((c) => (view.category === "all" || c.category === view.category) && terms.every((t) => c.hay.includes(t))).sort(ORDER[view.sort]);
    return terms.length ? found.sort((a, b) => rank(a, terms) - rank(b, terms)) : found;
  }

  // La fiche que nomme l'adresse.
  function slugHere() {
    const m = /^#wiki\/(.+)$/.exec(location.hash);
    if (!m) return null;
    try { return decodeURIComponent(m[1]); } catch { return m[1]; }
  }
  // La fiche demandée : par un lien, qui laisse son nom sur l'appareil (`linked`),
  // sinon par l'adresse (geste retour, page rechargée, lien partagé).
  function request() {
    let slug = null;
    try { slug = localStorage.getItem("wiki-open-entry"); localStorage.removeItem("wiki-open-entry"); } catch {}
    return { slug: slug || slugHere(), linked: !!slug };
  }
  // Sans entrée d'historique : l'adresse suit, « Retour » quitte l'onglet.
  function setAddress(id) {
    if (!/^#wiki\b/.test(location.hash)) return;
    try { history.replaceState(history.state, "", "#wiki" + (id ? "/" + encodeURIComponent(id) : "")); } catch {}
  }

  // ── La liste ──────────────────────────────────────────────────────────
  // Texte avec les mots cherchés surlignés, accents ou pas. Chaque morceau a son
  // élément : l'info-bulle des termes n'annote que ceux-là (wiki-tooltip.js).
  function Found({ text, terms }) {
    const flat = fold(text), on = new Array(text.length).fill(false);
    terms.forEach((t) => { for (let i = flat.indexOf(t); i >= 0; i = flat.indexOf(t, i + t.length)) on.fill(true, i, i + t.length); });
    const out = [];
    for (let i = 0, j; i < text.length; i = j) {
      for (j = i + 1; j < text.length && on[j] === on[i]; j++);
      const As = on[i] ? "mark" : "span";
      out.push(<As key={i}>{text.slice(i, j)}</As>);
    }
    return out;
  }
  // La première phrase, ou celle qui contient ce qu'on cherche, reprise juste
  // avant le mot pour qu'il se voie.
  function excerpt(c, terms) {
    if (!c.brief) return "Fiche pas encore écrite";
    if (!terms.length || hasAll(c.title, terms) || hasAll(c.brief, terms)) return c.brief;
    const said = c.texts.flatMap((t) => t.split(/(?<=[.!?])\s+/)).find((s) => fold(s).includes(terms[0]));
    if (!said) return c.brief;
    const at = fold(said).indexOf(terms[0]);
    return at < 50 ? said : "… " + said.slice(said.lastIndexOf(" ", at - 24) + 1);
  }
  // Au bout de la ligne du nom, ce que le tri compare : le nombre d'articles qui
  // citent le concept, ou le jour du dernier.
  function Name({ c, terms, sort }) {
    const day = sort === "recents" ? when(c.last) : null;
    return (
      <>
        <span><Found text={c.short} terms={terms} />{c.gloss ? <span className="wiki-aka"> <Found text={c.gloss} terms={terms} /></span> : null}<span className="u-sr">.</span></span>
        {day || c.count ? <span className="wiki-count"><span className="u-sr">Cité </span>{day || fmt.n(c.count)}<span className="u-sr">{day ? (/\.$/.test(day) ? "" : ".") : " fois."}</span></span> : null}
      </>
    );
  }
  function Concepts({ label, items, view, current, onOpen }) {
    const terms = termsOf(view.query);
    return (
      <Strips label={label}>
        {items.map((c) => (
          <Strip key={c.id} className="wiki-strip" data-concept={c.id} title={<Name c={c} terms={terms} sort={view.sort} />} meta={<Found text={excerpt(c, terms)} terms={terms} />}
            dim={!c.brief} on={!!current && c.id === current.id} onClick={() => onOpen(c.id)} />
        ))}
      </Strips>
    );
  }

  // ── La fiche ──────────────────────────────────────────────────────────
  // Une phrase à étiquette (« Défis : … », « Par exemple, … ») ouvre un
  // paragraphe, l'étiquette en gras : la veille livre chaque niveau d'un bloc.
  const LABEL = /(?:^|(?<=[.!?]) )(?:([A-ZÀ-Ý][^\s.:;!?()«,]*(?: [^\s.:;!?()«,]+){0,2})\s?: |(Par exemple), )(?=\S)/g;
  function paragraphs(text) {
    const out = [];
    let at = 0, label = null, sep = "";
    const push = (end) => { const t = text.slice(at, end).trim(); if (t) out.push({ label, text: sep + t }); };
    for (const m of text.matchAll(LABEL)) {
      if (/\b(?:incluent|sont|est|avec)\b/.test(m[1])) continue;
      push(m.index);
      label = m[1] || m[2];
      sep = m[1] ? " : " : ", ";
      at = m.index + m[0].length;
    }
    push(text.length);
    return out;
  }
  function Prose({ text, terms }) {
    return paragraphs(text).map((p, i) => <p key={i}>{p.label ? <strong><Found text={p.label} terms={terms} /></strong> : null}<Found text={fmt.typo(p.text)} terms={terms} /></p>);
  }

  // Les articles de la veille qui citent le concept, vingt au plus. La fiche ne
  // garde que leurs adresses : titres et dates se lisent à l'ouverture. Sans
  // titre ni mots lisibles dans l'adresse, l'adresse elle-même, en fin de liste.
  // Les anciens relevés trouvaient un sigle jusque dans d'autres mots (« RAG »
  // dans « storage ») : pour un sigle, seuls restent les articles qui le nomment.
  const SIGLE = /^\S*[A-Z]\S*[A-Z]\S*$/;
  async function readArticles(c) {
    const DL = window.cockpitDataLoader, named = mentions(c.title);
    const found = await DL.signalSourceTitles(c.sources).catch(() => null), sieve = found && SIGLE.test(c.short);
    return c.sources.map((url) => ({ url, link: DL.signalSourceView(url), ...(found || {})[url] }))
      .filter(({ text, link }) => !sieve || named(text || link.hint))
      .map(({ url, link, title, source, date }) => {
        const name = title || link.hint, day = past(date);
        return {
          url, href: link.href, named: !!name, day,
          title: name || String(url).replace(/^https?:\/\/(?:www\.)?|\/?(?:#.*)?$/g, "").slice(0, 90),
          meta: [source || (name ? link.domain : null), when(day)].filter(Boolean).join(", "),
        };
      }).sort((a, b) => b.named - a.named || time(b.day) - time(a.day));
  }
  function Articles({ c }) {
    const [rows, setRows] = useState(null);
    const [all, setAll] = useKept("wiki.articles." + c.id, false);
    const column = useRoom() >= 4;
    // Avant l'affichage : des titres déjà lus arrivent sans passer par l'attente.
    useLayoutEffect(() => {
      let gone = false;
      if (c.sources.length) readArticles(c).then((list) => { if (!gone) setRows(list); });
      return () => { gone = true; };
    }, [c]);
    // Sur grand écran ils ont leur colonne : tous ceux qui ont un titre.
    const cut = !rows || all ? Infinity : Math.max(5, column ? rows.filter((r) => r.named).length : 0);
    // Un sigle attend d'être vérifié : pas de titre pour une liste qui serait vide.
    if (!c.sources.length || (rows ? !rows.length : SIGLE.test(c.short))) return null;
    return (
      <div className="wiki-articles">
        <Section title="Derniers articles" note={rows && rows.slice(0, cut).some((r) => !r.named) ? "Tous n'en parlent pas forcément." : null}>
          {rows ? <List>{rows.slice(0, cut).map((r) => <Row key={r.url} href={r.href} title={r.title} meta={r.meta} dim={!r.named} />)}</List> : <Skeleton rows={3} className="wiki-wait" />}
          {rows ? <Rest size="sm" left={rows.length - cut} onMore={() => setAll(true)} /> : null}
        </Section>
      </div>
    );
  }

  function Fiche({ c, from, followed, terms, pinned, onRead, onPin, onShare, onBack, onOpen, onCategory }) {
    const top = useRef(null);
    useEffect(() => {
      // Le lien suivi a disparu avec la fiche d'avant : le clavier repart d'ici.
      if (followed) { top.current.focus({ preventScroll: true }); return; }
      // Trouvée par un mot de son texte : on l'ouvre là où il est.
      const box = top.current.parentElement, hit = hasAll(c.title, terms) ? null : top.current.querySelector("mark");
      if (!hit) return;
      const at = hit.getBoundingClientRect(), zone = box.getBoundingClientRect();
      if (at.bottom > zone.bottom - 24) box.scrollTop += at.top - zone.top - zone.height / 3;
    }, []);
    const [lead, middle, deep] = c.texts;
    const family = <button type="button" className="u-link wiki-more" onClick={() => onCategory(c.category)}>Voir toute la catégorie {c.label}</button>;
    return (
      <article className="wiki-fiche" ref={top} tabIndex={-1} aria-labelledby="wiki-name" onPointerDown={onRead} onWheel={onRead} onFocus={onRead}>
        <header className="wiki-head">
          {from ? <Btn kind="bare" size="sm" icon="arrow_left" className="wiki-back" onClick={onBack}>Retour à {from.short}</Btn> : null}
          <div>
            <h2 className="wiki-name" id="wiki-name">{fmt.apos(c.short)}</h2>
            {c.gloss ? <p className="wiki-gloss">{c.gloss}</p> : null}
            <p className="u-note">{cited(c)}</p>
          </div>
          <div className="wiki-acts">
            <Btn kind="bare" icon={pinned ? "pin_filled" : "pin"} label="Épingler" title={pinned ? "Désépingler" : "Épingler"} aria-pressed={pinned} onClick={onPin} />
            <Btn kind="bare" icon="share" label="Partager" onClick={onShare} />
          </div>
        </header>
        {c.brief ? (
          <div className="u-prose wiki-text" data-wiki-terms={c.id}>
            {lead ? <div className="wiki-opening"><Prose text={lead} terms={terms} /></div> : null}
            {middle ? <><h3>Pour aller plus loin</h3><Prose text={middle} terms={terms} /></> : null}
            {deep ? <><h3>En profondeur</h3><Prose text={deep} terms={terms} /></> : null}
          </div>
        ) : <Empty className="wiki-text" title="Cette fiche n'est pas encore écrite">La veille la rédige lors d'un prochain passage.</Empty>}
        {c.related.length ? (
          <Section className="wiki-related" title="Concepts liés">
            <div className="u-actions">{c.related.map((r) => <Btn key={r.id} size="sm" onClick={() => onOpen(r.id)}>{r.short}</Btn>)}</div>
            {family}
          </Section>
        ) : <div className="wiki-related">{family}</div>}
        <Articles c={c} />
      </article>
    );
  }

  // ── L'onglet ──────────────────────────────────────────────────────────
  function PanelWiki({ onNavigate }) {
    const { _raw: rows, entries } = window.WIKI_DATA;
    const { list, resolve } = useMemo(() => buildConcepts(entries, rows), [rows]);
    const byId = useMemo(() => new Map(list.map((c) => [c.id, c])), [list]);

    // Un lien repart de la liste entière ; sinon elle attend comme on l'avait laissée.
    const [asked] = useState(() => { const { slug, linked } = request(); return { slug, linked, hit: slug && resolve(slug) }; });
    const [held, setOpen] = useKept("wiki.open", asked.hit && asked.hit.id, !!asked.slug), open = byId.has(held) ? held : null;
    const [path, setPath] = useState([]);   // fiches quittées par un lien, pour y revenir
    const followed = useRef(false);         // la fiche affichée vient d'un lien ou d'un retour
    const [view, setView] = useKept("wiki.view", { query: "", category: "all", sort: "cites" }, asked.linked);
    const [limit, setLimit] = useKept("wiki.limit", PACK, asked.linked);
    const [stored, setPins] = useStored("wiki-pinned-ids", []);
    const wide = useRoom() >= 2;
    const tools = useRef(null), field = useRef(null);

    const found = useMemo(() => select(list, view), [list, view]);
    const counts = useMemo(() => select(list, { ...view, category: "all" }).reduce((n, c) => { n.all += 1; n[c.category] = (n[c.category] || 0) + 1; return n; }, { all: 0 }), [list, view]);
    const categories = useMemo(() => {
      const n = new Map();
      list.forEach((c) => n.set(c.category, { id: c.category, label: c.label, size: (n.has(c.category) ? n.get(c.category).size : 0) + 1 }));
      return [...n.values()].sort((a, b) => b.size - a.size);
    }, [list]);

    // Les épingles passent devant, tant qu'on ne cherche rien de précis.
    const query = view.query.trim(), terms = useMemo(() => termsOf(view.query).filter((t) => t.length > 1), [view.query]);
    const pins = Array.isArray(stored) ? stored : [];
    const whole = view.category === "all" && !query;
    const pinned = whole ? found.filter((c) => pins.includes(c.id)) : [];
    const others = pinned.length ? found.filter((c) => !pins.includes(c.id)) : found;
    const cut = Math.max(limit, others.findIndex((c) => c.id === open) + 1);
    // Côte à côte, la première fiche de la liste tient la place tant que rien
    // n'est choisi, et la dernière affichée quand rien ne répond ; fermé, rien
    // ne s'ouvre tout seul.
    const last = useRef(null);
    const shown = byId.get(open) || (wide ? pinned[0] || others[0] || byId.get(last.current) : null) || null;
    if (shown) last.current = shown.id;

    const land = (id, trail, linked) => { followed.current = linked; setPath(trail); setOpen(id); setAddress(id); };
    const show = (id, from) => land(id, from && from !== id ? [...path.filter((x) => x !== id), from] : [], !!from);
    const back = () => land(path[path.length - 1], path.slice(0, -1), true);
    // Lue, épinglée ou partagée, la fiche venue d'office devient la fiche
    // ouverte : plier le téléphone ou désépingler ne la fait plus partir.
    const hold = () => { if (shown && shown.id !== open) land(shown.id, [], false); };
    const close = () => {
      // Une adresse saisie demande une autre fiche : hashchange l'ouvre, à la place de
      // celle-ci. Celle d'une fiche quittée par un lien est un geste retour : on ferme.
      const here = slugHere();
      if (open && here && here !== open && !path.includes(here)) return;
      land(null, [], false);
      // Épinglée à l'instant, sa bande a changé de groupe : le clavier la suit.
      setTimeout(() => {
        const strip = open && document.activeElement === document.body && document.querySelector(`.wiki-strip[data-concept="${CSS.escape(open)}"]`);
        if (strip) strip.focus({ preventScroll: true });
      }, 60);
    };
    // Changer la recherche ou la catégorie garde la fiche ouverte si elle est
    // encore dans la liste ou si rien ne répond, sinon montre la première.
    const refine = (patch) => {
      const next = { ...view, ...patch }, hits = select(list, next);
      setView(next);
      setLimit(PACK);
      if (open && hits.length && !hits.some((c) => c.id === open)) close();
    };
    // Au clavier, le bouton qu'on vient d'actionner a disparu avec le message.
    const retry = (e, patch) => { refine(patch); if (!e.detail) field.current.focus(); };
    const toCategory = (category) => {
      close();
      setView({ ...view, query: "", category });
      toTop();
      document.getElementById("main-content").focus({ preventScroll: true });
    };

    // Une fiche demandée pendant que l'onglet est affiché : par l'info-bulle d'un
    // terme (« wiki-open », cockpit/lib/wiki-tooltip.js), et on pourra revenir à
    // celle qu'on lisait, ou par l'adresse.
    const live = useRef(null);
    live.current = (slug, reading) => {
      const c = slug && resolve(slug);
      if (slug && !c) toast(`Pas de fiche « ${slug} » dans le wiki.`);
      if (c && c.id !== open) show(c.id, reading && shown && shown !== c ? shown.id : null);
      else setAddress(open);
    };
    useEffect(() => {
      setAddress(open);
      if (asked.slug && !asked.hit && list.length) toast(`Pas de fiche « ${asked.slug} » dans le wiki.`);
      const onAsk = (e) => { e.preventDefault(); live.current(e.detail, true); };
      const onHash = () => { if (/^#wiki\b/.test(location.hash)) live.current(slugHere()); };
      window.addEventListener("wiki-open", onAsk);
      window.addEventListener("hashchange", onHash);
      return () => { window.removeEventListener("wiki-open", onAsk); window.removeEventListener("hashchange", onHash); };
    }, []);
    // La catégorie choisie reste visible dans la rangée qui défile.
    useEffect(() => {
      const chip = tools.current && tools.current.querySelector(".u-chip.is-on"), row = chip && chip.parentElement;
      if (row) row.scrollTo({ left: chip.offsetLeft - (row.clientWidth - chip.offsetWidth) / 2, behavior: window.UI.glide() });
    }, [view.category, !counts.all]);

    const isPinned = !!shown && pins.includes(shown.id);
    const togglePin = () => {
      hold();
      setPins(isPinned ? pins.filter((id) => id !== shown.id) : [...pins, shown.id]);
      track("wiki_pin_toggled", { id: shown.id, pinned: !isPinned });
    };
    const share = async () => {
      const url = `${location.origin}${location.pathname}#wiki/${encodeURIComponent(shown.id)}`;
      hold();
      if (navigator.share) { try { await navigator.share({ title: shown.title, url }); } catch { return; } }
      else if (!(await copy(url, "Lien copié"))) return;
      track("wiki_shared", { id: shown.id });
    };

    if (!list.length) {
      return (
        <Page className="wiki">
          <Band>
            <Head title="Wiki IA" meta="Aucun concept pour l'instant" />
            <Empty icon="book" title="Le wiki se remplit avec la veille" action={<Btn onClick={() => onNavigate("updates")}>Ouvrir la Veille IA</Btn>}>Chaque jour, elle y ajoute les concepts que ses articles citent.</Empty>
          </Band>
        </Page>
      );
    }

    const next = Math.min(MORE, others.length - cut);
    return (
      <Split className="wiki" title={shown && shown.short} itemKey={shown && shown.id} onClose={close}
        detail={shown && (
          <Fiche key={shown.id} c={shown} from={byId.get(path[path.length - 1])} followed={followed.current} terms={terms} pinned={isPinned}
            onRead={hold} onPin={togglePin} onShare={share} onBack={back} onOpen={(id) => show(id, shown.id)} onCategory={toCategory} />
        )}
        empty={<Empty title="Rien à lire pour cette recherche">Une fiche s'affiche ici dès qu'un concept répond.</Empty>}>
        <Head title="Wiki IA" meta={news(list)} />
        <div className="wiki-find" ref={tools}>
          <div className="u-bar">
            <Search inputRef={field} value={view.query} onChange={(v) => refine({ query: v })} label="Chercher un concept" placeholder="Chercher" onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); }} />
            <Select value={view.sort} onChange={(sort) => setView({ ...view, sort })} options={SORTS} label="Trier les concepts" />
          </div>
          {counts.all ? (
            <Chips label="Catégories" className="is-scroll wiki-cats">
              {categories.map((c) => {
                const on = view.category === c.id;
                return <Chip key={c.id} on={on} count={counts[c.id] || 0} disabled={!counts[c.id] && !on} onClick={() => refine({ category: on ? "all" : c.id })}>{c.label}</Chip>;
              })}
            </Chips>
          ) : null}
          <p className="u-note" role="status">{whole || !found.length ? "" : fmt.plural(found.length, "concept")}</p>
        </div>
        <div className="wiki-list">
          {pinned.length ? <><h2 className="u-h3">Épinglés</h2><Concepts label="Concepts épinglés" items={pinned} view={view} current={shown} onOpen={show} /></> : null}
          <h2 className={pinned.length ? "u-h3" : "u-sr"}>{pinned.length ? "Les autres" : "Concepts"}</h2>
          <Concepts label="Concepts" items={others.slice(0, cut)} view={view} current={shown} onOpen={show} />
          <Rest left={next} by={next} onMore={() => setLimit(cut + MORE)} />
          {found.length ? null : counts.all ? (
            <Empty title={`Aucun concept pour « ${query} » dans cette catégorie`} action={<Btn onClick={(e) => retry(e, { category: "all" })}>Chercher partout</Btn>}>
              {fmt.plural(counts.all, "concept")} dans les autres.
            </Empty>
          ) : <Empty title={`Aucun concept pour « ${query} »`} action={<Btn onClick={(e) => retry(e, { query: "", category: "all" })}>Effacer la recherche</Btn>} />}
        </div>
      </Split>
    );
  }

  window.PanelWiki = PanelWiki;
})();
