// cockpit/panel-signals.jsx
// Signaux faibles : des termes de l'IA, comptés chaque semaine dans la veille.
// L'onglet répond à une question : qu'est-ce qui monte ?
//
// La tendance se lit ici sur quatre semaines pleines, comparées aux quatre
// d'avant. Celle que porte le relevé compare la semaine entamée aux mêmes jours
// de la précédente : sur si peu de jours, une seule mention suffit à passer pour
// « nouveau » ou « en hausse ».
//
// À gauche, l'enregistreur (ce qui monte), puis les autres termes, rangés par
// tendance. À droite, ou par-dessus sur téléphone, la fiche du terme choisi.
// Données : window.SIGNALS_DATA (cockpit/lib/data-loader.js, buildSignalsFromDB).
(function () {
  const { useState, useMemo, useEffect } = React;
  const { cx, fmt, download, csv, useStored, useKept, useRoom, Page, Band, Glass, Head, Section, Split, Stats, Stat, Strips, Strip, Bars, List, Row, Btn, Rest, Empty, Skeleton, More } = window.UI;
  const Icon = window.Icon;

  // La lecture du relevé (ce qui monte, ce qui baisse) est partagée avec le Brief.
  const { SPAN, WEEK, readSignals, gap, headline } = window.signalsView;
  const WORDS = { new: "nouveau", up: "monte", down: "baisse", steady: "stable", rare: "rare" };
  const spoken = (t, word) => [t.short, `${fmt.plural(t.now, "mention", "mentions")} ${t.over}`, word && !t.back && state(t), gap(t), t.back && `déjà ${state(t)}`].filter(Boolean).join(", ");
  // Un écart net, déjà effacé, se dit : le terme n'est pas resté stable.
  const state = (t) => (t.back ? (t.delta > 0 ? "retombé" : "remonté") : WORDS[t.trend]);
  // Le sigle, et ce qu'il abrège juste dessous.
  const Name = ({ term }) => <>{term.short}{term.long ? <small className="sig-long">{term.long}</small> : null}</>;
  // Dans une liste, le sigle seul. Un signet marque les termes suivis, collé au
  // dernier mot : seul, il passerait à la ligne.
  const Short = ({ term: { short }, followed }) => {
    if (!followed) return short;
    const cut = Math.max(0, short.search(/[^\s-]+$/));
    return <>{short.slice(0, cut)}<span className="sig-keep">{short.slice(cut)}<Icon name="bookmark_filled" size={14} className="sig-mark" /></span></>;
  };

  // Un trait marque la moyenne d'avant, s'il y a un avant.
  const hasLevel = (t) => t.fair && t.trend !== "new" && t.before > 0;

  // Les barres de Bars en miniature, muettes : elles vivent dans un bouton, et
  // la fiche donne les valeurs. Chaque terme a son échelle : une forme, pas un
  // volume. Pleines, les semaines comptées. À moins de trois semaines, rien à
  // voir : une barre seule est toujours pleine.
  function Mini({ term }) {
    // Le trait passe en creux dans une barre qui le dépasse ; au ras de son
    // sommet, il reste plein.
    const kind = (v, i) => (v === null ? "is-none" : term.lit.includes(i) ? cx("is-now", v - term.level > term.top * .05 && "is-over") : undefined);
    return term.history.length < 3 ? null : (
      <span className={cx("sig-mini", hasLevel(term) && "has-level")} aria-hidden="true" style={{ "--level": term.level / term.top }}>
        {term.history.map((v, i) => <i key={i} className={kind(v, i)} style={{ "--p": v / term.top }} />)}
      </span>
    );
  }

  // ── Ce qui monte ──────────────────────────────────────────────────────
  function Recorder({ terms, lens, openId, onOpen, isFollowed, wide }) {
    return (
      <Glass as="div" className={cx("sig-recorder", terms.length === 1 && "is-alone")}>
        <ul>
          {terms.map((t) => (
            <li key={t.id}>
              <button type="button" className={cx("sig-track", wide && t.id === openId && "on-paper")} aria-label={spoken(t) + (isFollowed(t) ? ", suivi" : "")} aria-current={t.id === openId ? "true" : undefined} onClick={() => onOpen(t)}>
                <span className="sig-track-head"><strong><Short term={t} followed={isFollowed(t)} /></strong><span>{gap(t)}</span></span>
                <b className="u-value">{fmt.n(t.now)}</b><Mini term={t} />
              </button>
            </li>
          ))}
        </ul>
        <p className="sig-axis" aria-hidden="true"><span>{fmt.dayShort(lens.weeks[0].iso)}</span><span>{lens.last}</span></p>
      </Glass>
    );
  }

  // Une bande par terme. `slim` : une seule ligne, pour ceux qui ne bougent pas ;
  // un écart net déjà effacé garde la sienne. `word` : la tendance est écrite, le
  // titre du groupe ne la dit pas.
  function Terms({ label, terms, openId, onOpen, isFollowed, slim, word }) {
    const meta = (t) => (!gap(t) ? t.category : t.back ? `${gap(t)}, déjà ${state(t)}` : word ? `${state(t)}, ${gap(t)}` : gap(t));
    return (
      <Strips label={label}>
        {terms.map((t) => {
          const thin = slim && !t.back;
          return (
            <Strip key={t.id} className={thin && "sig-slim"} lead={fmt.n(t.now)} title={<Short term={t} followed={isFollowed(t)} />} meta={thin ? null : meta(t)} trail={<Mini term={t} />}
              aria-label={spoken(t, word) + (isFollowed(t) ? ", suivi" : "")} on={t.id === openId} onClick={() => onOpen(t)} />
          );
        })}
      </Strips>
    );
  }

  // Les termes rares : des noms, rangés par dernière semaine où on les a lus.
  function Rare({ terms, lens, asked, openId, onOpen, isFollowed }) {
    const aimed = terms.some((t) => t.name === asked);   // demandé par un autre onglet
    const [open, setOpen] = useKept("signals.rare", aimed, aimed);
    const latest = lens.weeks[lens.weeks.length - 1].iso;
    return (
      <More summary={fmt.plural(terms.length, "terme rare", "termes rares")} open={open} onToggle={(e) => setOpen(e.currentTarget.open)}>
        <p className="u-note">Moins d'une mention par semaine, rangés par dernière apparition.</p>
        {[...new Set(terms.map((t) => t.last_seen_iso))].map((iso) => (
          <section key={iso} className="sig-rare">
            <h3>{lens.current && iso === latest ? "Cette semaine" : `Semaine du ${fmt.dayShort(iso)}`}</h3>
            <ul>
              {terms.filter((t) => t.last_seen_iso === iso).map((t) => (
                <li key={t.id}><Btn size="sm" aria-current={t.id === openId ? "true" : undefined} onClick={() => onOpen(t)}><Short term={t} followed={isFollowed(t)} /></Btn></li>
              ))}
            </ul>
          </section>
        ))}
      </More>
    );
  }

  // ── Ses articles ──────────────────────────────────────────────────────
  // Du relevé le plus récent au plus ancien : cinq semaines, et vingt adresses
  // au plus (une seule lecture de titres, voir signalSourceTitles).
  function articlesOf(SIG, term) {
    const DL = window.cockpitDataLoader;
    const rows = (SIG._raw || []).filter((r) => r.term === term.name).sort((a, b) => String(b.week_start).localeCompare(String(a.week_start))).slice(0, SPAN + 1);
    const seen = new Map();
    rows.forEach((r) => (r.sources || []).forEach((raw) => {
      const s = DL.signalSourceView(raw);
      if (s.href && !seen.has(s.href)) seen.set(s.href, { ...s, week: r.week_start });
    }));
    return [...seen.values()].slice(0, 20);
  }

  // Le relevé ne garde que des adresses : les titres se lisent à l'ouverture.
  // null tant qu'ils ne sont pas arrivés.
  function useTitles(articles) {
    const [titles, setTitles] = useState(null);
    useEffect(() => {
      const DL = window.cockpitDataLoader;
      const urls = articles.map((a) => a.href).filter(Boolean);
      let alive = true;
      const done = (map) => { if (alive) setTitles(map || {}); };
      if (urls.length && DL && DL.signalSourceTitles) DL.signalSourceTitles(urls).then(done, () => done(null));
      else done(null);
      return () => { alive = false; };
    }, [articles]);
    return titles;
  }

  // Du plus récent au plus ancien. Un article ne paraît pas après la semaine où
  // il a été lu : une date plus tardive est celle d'un webinaire annoncé.
  function datedArticles(articles, titles) {
    return articles.map((a) => {
      const t = titles[a.href] || {}, late = Date.parse(t.date) >= Date.parse(a.week) + WEEK;
      return { ...a, ...t, date: late ? null : t.date };
    }).sort((a, b) => String(b.date || b.week || "").localeCompare(String(a.date || a.week || "")));
  }

  // « v2.1.355 » ou « sdk-v1.24.0 » ne dit rien sans le nom du produit, celui de
  // la source. « AutoGPT Platform v0.12.5 » et « llm 0.37.3 » portent le leur.
  function release(source, title) {
    const [, name, number] = /^(?:(.+) |[a-z][a-z-]*?-)?v?(\d+(?:\.\d+){1,3}[\w.-]*)$/.exec(title) || [];
    return source && number && (!name || !name.includes(" ") || name.startsWith(source)) ? { product: name || source, number } : null;
  }

  // Ce que chaque ligne affiche : { href, title, meta }. Les versions d'un même
  // produit tiennent sur une seule, qui ouvre la dernière : neuf numéros de
  // suite cachaient les vrais articles. Republié sous une autre adresse, un
  // article ne paraît qu'une fois, à sa dernière date.
  function articleRows(list) {
    const rows = [], versions = new Map(), told = new Set();
    list.forEach((a) => {
      const A = window.articleView, source = A.sourceName(a.source) || "", title = a.title ? A.titleOf(a) : "";
      const when = a.date ? fmt.when(a.date) : a.week ? `semaine du ${fmt.dayShort(a.week)}` : null;
      const say = (...words) => words.filter(Boolean).join(", ");
      const twin = title && `${source}|${title}`.toLowerCase();
      if (told.has(twin)) return;
      if (twin) told.add(twin);
      const v = release(source, title), same = v && versions.get(v.product);
      if (same) {
        same.count += 1;
        Object.assign(same.row, { title: `${v.product}, ${same.count} versions`, meta: say(`Dernière\u00a0: ${same.number}`, same.when) });
        return;
      }
      const row = v ? { href: a.href, title: `${v.product} ${v.number}`, meta: say(!v.product.startsWith(source) && source, when) }
        : { href: a.href, title: title || a.hint || `Article sur ${a.domain}`, meta: say(source || (a.hint && a.domain), when) };
      if (v) versions.set(v.product, { count: 1, number: v.number, when, row });
      rows.push(row);
    });
    return rows;
  }

  // Le wiki explique le terme en deux phrases, lues au démarrage avec les signaux.
  // La suite, plus détaillée, ne se demande que là où elle s'affiche (`large`).
  function useMeaning(slug, large) {
    const [entry, setEntry] = useState({});
    useEffect(() => {
      if (!slug) return undefined;
      const { T2 } = window.cockpitDataLoader;
      let alive = true;
      const read = (rows) => { if (alive) setEntry((e) => ({ ...e, ...rows.find((w) => w.slug === slug) })); };
      T2.wiki_terms().then(read, () => {});
      if (large) T2.wiki().then(read, () => {});
      return () => { alive = false; };
    }, [slug, large]);
    return entry;
  }

  // ── La fiche d'un terme ───────────────────────────────────────────────
  // Ce que le grand nombre ne dit pas seul.
  function aside(term, lens) {
    const end = lens.weeks.length - 1, running = lens.current && term.history[end];
    if (term.trend === "new") return "nouveau dans la veille";
    if (!term.now && running) return `${fmt.n(running)} cette semaine, en cours`;
    if (!term.now && !term.before) return `dernière\u00a0: semaine du ${fmt.dayShort(term.last_seen_iso)}`;
    if (!term.fair) return "trop peu de semaines pour comparer";
    const more = term.back ? `déjà ${state(term)}` : term.again && (term.delta > 0 ? "dans un creux" : "lors d'un pic");
    return [gap(term), more].filter(Boolean).join(", ");
  }

  function Term({ term, lens, articles, titled, large, unfolded, onUnfold, onNavigate }) {
    const { weeks } = lens, end = weeks.length - 1, from = term.lit[0], part = (i) => i / weeks.length;
    // Le trait de la moyenne d'avant : ses quatre semaines, puis les comptées.
    const level = hasLevel(term) && { "--level": term.level / term.top, "--from": part(term.prior[0]), "--at": part(from), "--to": part(term.lit[term.lit.length - 1] + 1) };
    const titles = useTitles(articles), meaning = useMeaning(term.wiki_slug, large);
    const rows = titles && articleRows(datedArticles(articles, titles)), shown = unfolded || large ? Infinity : 6;
    const day = (i) => fmt.dayShort(weeks[i].iso);
    const since = new Date(`${term.first_seen_iso}T12:00:00`).toLocaleDateString("fr-FR", { month: "long", year: "numeric" });
    return (
      <div className="sig-term">
        {titled ? <h2 className="u-h2"><Name term={term} /></h2> : null}
        <Glass label="Mentions par semaine" className={cx("is-roomy sig-chart", level && "has-level")} style={level || undefined}>
          <Stats><Stat big label={`${term.now >= 2 ? "mentions" : "mention"} ${term.over}`} value={fmt.n(term.now)} note={aside(term, lens)} /></Stats>
          <Bars height={116} label={`${term.short} : mentions par semaine depuis le ${day(0)}`}
            data={weeks.map((w, i) => ({ key: w.iso, label: `semaine du ${day(i)}`, value: term.history[i], tone: term.lit.includes(i) ? undefined : "quiet", note: lens.current && i === end ? "en cours" : undefined }))}
            ticks={[{ at: 0, label: day(0) }, from > 1 && from < end - 1 && { at: from, label: day(from) }, end > 0 && { at: end, label: lens.last }].filter(Boolean)} />
        </Glass>
        {term.wiki_slug ? (
          <Section title="Ce que c'est" className="sig-sense" note={[term.category !== "Autres" && term.category, `cité depuis ${since}`].filter(Boolean).join(", ")}
            actions={<Btn kind="bare" size="sm" onClick={() => onNavigate("wiki", "lien", { wikiSlug: term.wiki_slug })}>Voir dans le wiki</Btn>}>
            {meaning.summary_beginner ? (
              <div className="u-prose"><p>{meaning.summary_beginner}</p>{large && meaning.summary_intermediate ? <p>{meaning.summary_intermediate}</p> : null}</div>
            ) : null}
          </Section>
        ) : null}
        <Section title="Derniers articles" note={lens.loose ? "Tous n'en parlent pas forcément." : null}>
          {!rows ? <Skeleton rows={3} /> : rows.length ? (
            <List>{rows.slice(0, shown).map((a, i) => <Row key={a.href || i} href={a.href} title={a.title} meta={a.meta} />)}</List>
          ) : <p className="u-note">Aucune adresse relevée pour ce terme.</p>}
          {rows ? <Rest className="sig-more" left={rows.length - shown} onMore={onUnfold} /> : null}
        </Section>
      </div>
    );
  }

  // Un terme demandé par un autre onglet, que la veille ne cite plus.
  function Gone({ name, weeks, titled, onBack }) {
    return (
      <div className="sig-term">
        {titled ? <h2 className="u-h2">{name}</h2> : null}
        <Empty title={`Aucune mention en ${fmt.plural(weeks, "semaine", "semaines")}`} action={<Btn onClick={onBack}>Voir ce qui monte</Btn>}>
          La veille ne cite plus ce terme. Il reviendra dans la liste si une de tes sources en reparle.
        </Empty>
      </div>
    );
  }

  // Toute la liste, avec les mêmes tendances qu'à l'écran et le détail des
  // semaines, pour Excel. Une semaine sans relevé reste vide.
  function exportCsv(lens) {
    const cols = ["id", "name", "category", "tendance", "mentions_4w", "delta_4w", "first_seen_iso", "last_seen_iso"];
    const rows = lens.terms.map((t) => [t.id, t.name, t.category, gap(t) && state(t), t.now, gap(t) && t.delta, t.first_seen_iso, t.last_seen_iso, ...t.history]);
    download(`signals-${new Date().toISOString().slice(0, 10)}.csv`, csv([[...cols, ...lens.weeks.map((w) => w.iso)], ...rows]));
  }

  // ── L'onglet ──────────────────────────────────────────────────────────
  // Terme à ouvrir à l'arrivée (pastille d'une idée du Carnet) : son nom, connu
  // ou non.
  function arrival(terms) {
    let name = null;
    try { name = localStorage.getItem("signals-focus-name"); localStorage.removeItem("signals-focus-name"); } catch {}
    if (!name) return null;
    const wanted = name.trim().toLowerCase(), hit = terms.find((t) => t.name.toLowerCase() === wanted) || terms.find((t) => t.short.toLowerCase() === wanted);
    return hit ? hit.name : name;
  }

  function PanelSignals({ data, onNavigate }) {
    const SIG = window.SIGNALS_DATA || {}, health = data && data.pipeline_health;
    const lens = useMemo(() => readSignals(SIG, { health }), [SIG.signals, health]);
    const [watch, setWatch] = useStored("sig.watch", []);
    const watched = Array.isArray(watch) ? watch : [], isFollowed = (t) => watched.includes(t.id);
    // Suivre pose un signet, sans rien déplacer sous le doigt : le terme rejoint
    // « Suivis » à la prochaine ouverture.
    const [seated] = useState(watched);
    const [asked] = useState(() => arrival(lens.terms));               // un nom : le terme demandé peut ne plus exister
    const [picked, setPicked] = useKept("signals.term", asked, !!asked);
    const [unfolded, setUnfolded] = useKept("signals.articles", null); // terme dont tous les articles sont affichés
    const [noting, setNoting] = useState(false);                       // « En faire une idée » est ouverte
    const room = useRoom(), wide = room >= 2;
    const mine = lens.terms.filter((t) => seated.includes(t.id) && !lens.rising.includes(t)).sort((a, b) => b.now - a.now);
    const others = (list) => list.filter((t) => !mine.includes(t));
    // Sur grand écran, la fiche n'est jamais vide : le terme en tête s'ouvre
    // seul. Sur téléphone, rien ne s'ouvre sans un appui.
    const first = lens.rising[0] || mine[0] || lens.down[0] || lens.steady[0] || lens.terms[0];
    const chosen = lens.terms.find((t) => t.name === picked), gone = !chosen && picked === asked ? asked : null;
    const term = chosen || (!gone && wide && first) || null;
    const articles = useMemo(() => (term ? articlesOf(SIG, term) : []), [term && term.id, SIG.signals]);

    if (!lens.terms.length) {
      return (
        <Page><Band>
          <Head title="Signaux faibles" />
          <Empty title="Aucun terme relevé pour l'instant" action={<Btn onClick={() => onNavigate("sante")}>Voir l'état des sources</Btn>}>La veille compte chaque jour les termes de l'IA cités dans tes sources. Ils apparaîtront ici après son prochain passage.</Empty>
        </Band></Page>
      );
    }
    const shared = { lens, openId: term && term.id, onOpen: (t) => setPicked(t.name), isFollowed };
    // Le trait ne s'explique que là où il se voit : ni sous des termes tous
    // nouveaux, ni sur les bandes d'une ligne.
    const legend = (line) => `Mentions ${lens.over}.${lens.fair && line ? " Trait\u00a0:\u00a0moyenne\u00a0d'avant." : ""}`;
    const loose = lens.loose ? "Comptage large, mots voisins compris\u00a0: un écart peut n'être qu'apparent." : null;
    // La première section dit aussi quelle semaine manque à la comparaison.
    const partial = lens.partial.length ? `${lens.partial.length > 1 ? "Semaines non comparées" : "Semaine non comparée"}, trop peu de mentions\u00a0: ${lens.partial.map((iso) => fmt.dayShort(iso)).join(", ")}.` : null;
    const groups = [
      { title: "Suivis", terms: mine, word: true },
      { title: "En baisse", terms: others(lens.down), note: lens.stricter && `Comptage plus strict depuis le ${fmt.dayShort(lens.stricter)}\u00a0: une baisse peut n'être qu'apparente.` },
      { title: lens.fair ? "Stables" : "Termes relevés", terms: others(lens.steady), slim: true, note: lens.fair && `Écarts trop faibles${lens.steady.some((t) => t.back) ? ", ou déjà effacés." : " pour conclure."}` },
    ].filter((g) => g.terms.length);
    const rare = others(lens.rare);
    return (
      <Split className="sig" title={term ? <Name term={term} /> : gone} itemKey={term ? term.id : gone} onClose={() => setPicked(null)} onHold={() => { if (term) setPicked(term.name); }}
        detail={term ? <Term key={term.id} term={term} lens={lens} articles={articles} titled={wide} large={room > 3} onNavigate={onNavigate}
          unfolded={unfolded === term.id} onUnfold={() => { setPicked(term.name); setUnfolded(term.id); }} />
          : gone ? <Gone name={gone} weeks={lens.weeks.length} titled={wide} onBack={() => setPicked(null)} /> : null}
        foot={term && <>
          <Btn kind="solid" icon="lightbulb" onClick={() => { setPicked(term.name); setNoting(true); }}>En faire une idée</Btn>
          {noting ? <window.Shell.IdeaSheet draft={`${term.short} : `} source="signals" hint="Le Carnet la reliera à ce terme." row={{ labels: [window.cockpitNav.normalizeIdeaLabel(term.short)], related_trends: [term.name] }}
            onNavigate={onNavigate} onClose={() => setNoting(false)} onSaved={() => setNoting(false)} /> : null}
          <Btn icon={isFollowed(term) ? "bookmark_filled" : "bookmark"} onClick={() => { setPicked(term.name); setWatch(isFollowed(term) ? watched.filter((id) => id !== term.id) : [...watched, term.id]); }}>{isFollowed(term) ? "Ne plus suivre" : "Suivre"}</Btn>
        </>}>
        <Head title="Signaux faibles" meta={headline(lens)} said={lens.stale ? ["daily_digest"] : undefined} />
        {lens.rising.length ? (
          <Section title="Ce qui monte" count={lens.rising.length} note={legend(lens.rising.some(hasLevel))} className="sig-rising">
            <Recorder terms={lens.rising.slice(0, 5)} {...shared} wide={wide} />
            {lens.rising.length > 5 ? <Terms label="Montent aussi" terms={lens.rising.slice(5)} {...shared} /> : null}
            {loose || partial ? <p className="u-note">{[partial, loose].filter(Boolean).join(" ")}</p> : null}
          </Section>
        ) : null}
        {groups.map(({ title, terms, note, slim, word }, i) => {
          const head = !lens.rising.length && !i;   // rien ne monte : ce premier groupe dit ce qu'on compte
          return (
            <Section key={title} title={title} count={terms.length} note={[head && legend(terms.some((t) => hasLevel(t) && (!slim || t.back))), head && partial, head && loose, note].filter(Boolean).join(" ")} fold={slim && !head ? "closed" : undefined}>
              <Terms label={title} terms={terms} slim={slim} word={word} {...shared} />
            </Section>
          );
        })}
        <div className="sig-end">
          {rare.length ? <Rare asked={asked} terms={rare} {...shared} /> : null}
          <Btn kind="bare" size="sm" icon="download" onClick={() => exportCsv(lens)}>Exporter en CSV</Btn>
        </div>
      </Split>
    );
  }

  window.PanelSignals = PanelSignals;
})();
