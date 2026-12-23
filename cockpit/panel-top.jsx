// cockpit/panel-top.jsx
// Top du jour : la sélection en version à lire. Le Brief n'en montre que les
// titres ; ici, chaque article dit pourquoi il a été choisi, propose de l'ouvrir,
// de le marquer lu et de voter, puis donne son résumé entier.
//
// Trois cas, un seul rendu :
// - une sélection récente (celle du jour, ou d'hier le matin) ;
// - la sélection d'un autre jour, choisie dans la liste de la tôle ;
// - pas de sélection récente : on dit depuis quand, et la fiche montre les
//   derniers articles arrivés pour ce qu'ils sont, par date, sans classement.
(function () {
  const { useState, useEffect, useMemo, useRef, useId } = React;
  const { fmt, cx, Page, Band, Head, Section, Strips, Strip, List, Row, Btn, Ext, Empty, Tag, ArticleText, Vote, useSamePlace, useCarried, useKept, useRead, useRoom, useVotes, copy, toast, toTop } = window.UI;
  const Icon = window.Icon;

  const LATEST = 12;        // articles montrés quand il n'y a pas de sélection
  const PAST_ROWS = 36;     // environ onze jours de sélection
  const RECENT = 2;         // en jours ; plus vieille, ce n'est plus la sélection du moment (même règle que le Brief)

  const loader = () => window.cockpitDataLoader || {};
  const raw = () => window.__COCKPIT_RAW || {};
  // Écart en jours civils : 0 aujourd'hui, 1 hier. Accepte un jour ou un instant.
  const ageOf = (d) => (d && loader().localDayDiff ? loader().localDayDiff(/T/.test(d) ? loader().localDayIso(Date.parse(d)) : d) : null);

  // « vendredi », « 12 décembre »
  const weekday = (d) => fmt.day(d).split(" ")[0];
  const dayMonth = (d) => fmt.day(d).replace(/^\S+\s/, "");
  const dayName = (d) => { const age = ageOf(d); return age === null ? null : age <= 0 ? "aujourd'hui" : age === 1 ? "hier" : weekday(d); };
  // La sélection « du jour », « d'hier », « de vendredi », « du 12 décembre ».
  function ofDay(day) {
    const age = ageOf(day);
    if (age !== null && age <= 0) return "du jour";
    if (age === 1) return "d'hier";
    return age !== null && age < 7 ? "de " + weekday(day) : "du " + dayMonth(day);
  }

  // Un article prêt à lire (cockpit/lib/article-view.js), et la ligne qui le situe.
  const A = window.articleView, { tidy, opening } = A;
  function shape(row, extra) {
    const a = A.read(row), date = A.publishedAt(row);
    return { ...a, summary: a.release ? a.text : A.ended(a.text, 30), at: Date.parse(date) || Date.now(), meta: A.byline(a, date ? fmt.when(date) : null), ...extra };
  }

  // ── Les sélections, jour par jour ─────────────────────────────────────
  // Lignes de la base regroupées par jour, le plus récent d'abord.
  function byDay(rows) {
    const days = new Map();
    (rows || []).forEach((p) => {
      if (!p || !p.pick_date || !p.articles || !p.articles.id) return;
      if (!days.has(p.pick_date)) days.set(p.pick_date, { date: p.pick_date, at: p.created_at || null, items: [] });
      days.get(p.pick_date).items.push(shape(p.articles, { why: tidy(p.why) || null, confidence: p.confidence || null, pick_date: p.pick_date }));
    });
    return [...days.values()].sort((a, b) => (a.date < b.date ? 1 : -1));
  }

  // Les derniers jours, relus à l'ouverture : la sélection du jour a pu arriver
  // depuis que l'application tourne. L'onglet rouvert montre d'abord ceux qu'il a lus.
  let kept = [];
  function usePastSelections() {
    const [state, setState] = useState({ rows: kept, failed: false });
    useEffect(() => {
      let gone = false;
      window.sb.query("daily_picks", `select=pick_date,rank,why,confidence,created_at,articles(*)&order=pick_date.desc,rank.asc&limit=${PAST_ROWS}`)
        .then((rows) => { kept = rows || []; if (!gone) setState({ rows: kept, failed: false }); })
        .catch(() => { if (!gone) setState({ rows: kept, failed: true }); });
      return () => { gone = true; };
    }, []);
    const days = useMemo(() => {
      const days = byDay(state.rows);
      // La limite peut couper le jour le plus ancien : on l'écarte.
      if (state.rows.length === PAST_ROWS && days.length > 1) days.pop();
      return days;
    }, [state.rows]);
    return { days, failed: state.failed };
  }
  // Où en est la sélection du jour, quand c'est une autre qui s'affiche. `broke` :
  // l'heure où elle a échoué ; `unread` : la relecture n'a pas abouti, on ne sait pas.
  const lateness = (broke, unread) => (broke ? `Celle du jour a échoué à ${fmt.time(broke)}` : unread ? "Celle du jour n'a pas pu être lue" : "Celle du jour n'est pas encore arrivée");

  // Le texte copié porte sa date : collé dans une note, il se retrouve.
  const dated = (day) => `${fmt.day(day)} ${day.slice(0, 4)}`;
  function toMarkdown(title, items) {
    const blocks = items.map((t) => [
      `## ${t.title}`, t.meta, t.why ? `Pourquoi : ${t.why}` : null, t.summary || null, t.url,
    ].filter(Boolean).join("\n\n"));
    return [`# ${title}`, ...blocks].join("\n\n") + "\n";
  }

  // ── La fiche ──────────────────────────────────────────────────────────

  // Le motif d'abord, puis les gestes : au téléphone, on décide sans défiler.
  function Article({ item, lead, read, next, vote, onOpen, onRead, onVote }) {
    const url = window.cockpitNav.safeExternalUrl(item.url), about = useId();
    const doubt = item.confidence === "low" || item.confidence === "medium";
    return (
      <article className={cx("top-article", lead && "is-lead", read && "is-read")}>
        <h2 className="top-title" id={about}>{url ? <Ext href={url} onClick={onOpen}>{fmt.apos(item.title)}</Ext> : fmt.apos(item.title)}</h2>
        <p className="top-meta"><span>{item.meta}</span>{doubt ? <Tag>choix moins sûr</Tag> : null}</p>
        {item.why ? <p className="top-why">{item.why}</p> : null}
        <div className="top-acts">
          {url ? <Ext href={url} className={cx("u-btn", next ? "is-solid" : "is-quiet")} aria-describedby={about} onClick={onOpen}><span className="u-btn-text">{item.release ? "Lire les notes" : "Lire l'article"}</span><Icon name="external" size={16} /></Ext> : null}
          <Btn kind="bare" icon={read ? "envelope_open" : "envelope"} className="top-check" title={read ? "Marquer non lu" : "Marquer lu"} aria-describedby={about} onClick={onRead}>{read ? "Marquer non lu" : "Marquer lu"}</Btn>
          <Vote vote={vote} onVote={onVote} about={about} />
        </div>
        <ArticleText item={item} className="top-text" />
      </article>
    );
  }

  // L'article en cours de lecture dans la fiche : sa bande la rejoint, dans la
  // liste d'à côté. Deux articles côte à côte passent ensemble : celui dont on a
  // touché la bande l'emporte. `pane` : la zone où elle défile. Rend [rang, aller à].
  function useReading(pane, day) {
    const [spot, setSpot] = useState({ day, at: 0 });
    const led = useRef(null);      // où le dernier toucher a mené la fiche
    const places = () => [...pane.current.querySelectorAll(".top-article")].map((el) => el.getBoundingClientRect());
    useEffect(() => {
      const box = pane.current;
      if (!box || !day) return;
      const note = () => {
        if (led.current === box.scrollTop) return;
        led.current = null;
        const all = places(), area = box.getBoundingClientRect();
        if (!all.length) return;
        const end = box.scrollTop + box.clientHeight > box.scrollHeight - 2;
        const i = end ? all.length - 1 : Math.max(0, all.findIndex((r) => r.bottom > area.top + area.height * .35));
        const row = all.map((r, n) => n).filter((n) => Math.abs(all[n].top - all[i].top) < 4);
        setSpot((was) => (was.day === day && row.includes(was.at) ? was : { day, at: row[0] }));
      };
      note();   // déplié, le téléphone rend la fiche là où on lisait
      box.addEventListener("scroll", note, { passive: true });
      return () => box.removeEventListener("scroll", note);
    }, [day]);
    const goTo = (at) => {
      const box = pane.current;
      if (at) box.scrollTop += places()[at].top - box.getBoundingClientRect().top; else box.scrollTop = 0;
      led.current = box.scrollTop;
      setSpot({ day, at });
    };
    return [spot.day === day ? spot.at : 0, goTo];
  }

  // Les derniers articles arrivés, par date : personne ne les a choisis. Un très
  // grand écran montre à côté la première phrase du résumé qui en dit assez.
  function Latest({ items, failed, read, onOpen, onNavigate, children }) {
    if (failed) {
      return <Empty icon="paper" title="Les articles n'ont pas pu être lus" action={<Btn kind="solid" icon="refresh" onClick={() => window.location.reload()}>Réessayer</Btn>}>La base n'a pas répondu.</Empty>;
    }
    if (!items.length) {
      return (
        <Empty icon="paper" title="Aucun article depuis deux semaines" action={<Btn onClick={() => onNavigate("sante")}>Voir l'état des sources</Btn>}>
          Les sources de la veille ne répondent plus, ou n'ont rien publié.
        </Empty>
      );
    }
    return (
      <Section title="Les derniers articles arrivés" note="Du plus récent au plus ancien.">
        <List className="top-latest">
          {items.map((t) => <Row key={t.id} title={t.title} meta={t.meta} trail={opening(t.summary) || null} href={t.url} dim={!!read[t.id]} onClick={() => onOpen(t)} />)}
        </List>
        {children}
      </Section>
    );
  }

  // Le jour d'une sélection, en guise de case de tête : 21 au-dessus de déc.
  function DayTile({ day }) {
    const [n, ...month] = fmt.dayShort(day).split(" ");
    return <span className="top-tile"><b>{n}</b><span>{month.join(" ")}</span></span>;
  }

  function PanelTop({ data, onNavigate }) {
    const today = useMemo(() => raw().articlesToday || [], [data]);
    const latest = useMemo(() => today.map((a) => shape(a)).sort((a, b) => b.at - a.at).slice(0, LATEST), [today]);
    const archive = usePastSelections();
    const [chosen, setChosen] = useKept("top", null);
    const [read, mark, unmark] = useRead();
    const [votes, vote] = useVotes(data);
    const fiche = useSamePlace();

    // La sélection lue au démarrage s'affiche aussitôt ; celles qu'on relit ici
    // la rejoignent, et la plus récente l'emporte.
    const days = useMemo(() => {
      const all = new Map(byDay(raw().dailyPicks).concat(archive.days).map((d) => [d.date, d]));
      return [...all.values()].sort((a, b) => (a.date < b.date ? 1 : -1));
    }, [data, archive.days]);
    const newest = days[0] && ageOf(days[0].date) <= RECENT ? days[0] : null;
    // Au téléphone, un jour passé s'ouvre par-dessus : le geste retour ramène ici.
    const wide = useRoom() >= 2, asked = days.find((d) => d.date === chosen) || newest;
    const past = asked === newest ? null : asked, shown = wide ? asked : newest;
    const others = days.filter((d) => d !== shown);
    const nextOf = (day) => day.items.find((t) => !read[t.id]), next = shown ? nextOf(shown) : null;

    // Le choix du jour a échoué : la ligne d'état le dit, et le bandeau de la
    // coque n'a plus à le répéter (`told`, passé à Head).
    const health = (data.pipeline_health || []).find((r) => r.pipeline_id === "veille_picks") || {};
    const red = health.status === "failing" || health.status === "degraded";
    const unread = (key) => (data.failed || []).includes(key);        // lecture en échec
    const unreadable = !days.length && unread("daily_picks") && archive.failed;

    let title, phrases, told;
    if (shown) {
      const left = shown.items.filter((t) => !read[t.id]).length;
      const late = shown === newest && ageOf(shown.date) >= 1;
      told = late && red && ageOf(health.last_run_at) === 0;
      title = "La sélection " + ofDay(shown.date);
      phrases = [
        left ? `${fmt.plural(left, "article")} à lire` : "Tout est lu",
        late ? lateness(told && health.last_run_at, archive.failed) : null,
      ];
    } else {
      const last = days[0];
      told = red && !unreadable;
      title = unreadable ? "La sélection n'a pas pu être lue"
        : last ? `Aucune sélection depuis ${ageOf(last.date) < 7 ? weekday(last.date) : "le " + dayMonth(last.date)}`
        : unread("daily_picks") ? "Top du jour" : "Pas de sélection récente";
      phrases = [unreadable ? "La base n'a pas répondu" : told ? `Les ${last ? "choix suivants" : "derniers choix"} ont échoué` : archive.failed ? lateness(null, true) : null];
    }

    // Un autre jour, c'est une autre page : on la prend par le début. La bande
    // touchée quitte la liste, le clavier repart donc du haut lui aussi.
    const pick = (day) => {
      setChosen(day && day !== newest ? day.date : null);
      if (!wide) return;
      toTop();
      document.getElementById("main-content").focus({ preventScroll: true });
    };
    // Ouvrir, c'est lire. Gardé ou devenu une idée, l'article le reste.
    const open = (t) => { const was = read[t.id]; if (!was || was.action === "skip") mark(t.id); };
    const toggleRead = (t) => {
      const was = read[t.id];
      if (!was) { mark(t.id); return; }
      const undo = unmark(t.id);
      if (was.kept) toast("Article marqué non lu, retiré des articles gardés", { action: { label: "Annuler", onClick: undo }, duration: 6000 });
    };
    // La suite : la revue de tout ce qui est arrivé. Sans sélection, ou une fois la
    // sélection lue, elle monte dans l'en-tête. Au téléphone, où l'en-tête est
    // au-dessus du texte, elle attend la visite suivante, puis y reste : rien ne
    // bouge sous le doigt.
    const waiting = today.filter((a) => !read[a.id]).length;
    const review = (className) => (waiting ? <Btn className={className} kind={next ? "quiet" : "solid"} onClick={() => onNavigate("review")}>{`Faire la revue, ${fmt.n(waiting)} à voir`}</Btn> : null);
    const done = !!shown && !next, wasDone = useMemo(() => done, [shown && shown.date]), first = !shown || wasDone;
    const top = first ? review(null) : done ? review("top-late") : null;
    const copyDay = (day) => copy(toMarkdown(`Sélection du ${dated(day.date)}`, day.items), "Sélection copiée");
    const copyLatest = () => copy(toMarkdown(`Derniers articles arrivés, ${dated(loader().localDayIso(Date.now()))}`, latest), "Liste copiée");
    // Par-dessus la page, un jour passé n'y répète pas la suite.
    const after = (day) => (
      <div className="u-actions top-after">
        {first || day !== shown ? null : review(done ? "top-again" : null)}
        <Btn icon="copy" onClick={() => (day ? copyDay(day) : copyLatest())}>{day ? "Copier la sélection" : "Copier la liste"}</Btn>
      </div>
    );
    const articles = (day) => {
      const cards = day.items.map((t, i) => (
        <Article key={t.id} item={t} lead={i === 0} read={!!read[t.id]} next={t === nextOf(day)} vote={votes[t.id]}
          onOpen={() => open(t)} onRead={() => toggleRead(t)} onVote={(verdict, reason) => vote(t.id, t.pick_date, verdict, reason)} />
      ));
      return (
        <div className="top-articles">
          {cards[0]}
          {cards.length > 1 ? <div className="top-rest">{cards.slice(1)}</div> : null}
          {after(day)}
        </div>
      );
    };
    // Plier le téléphone garde la ligne qu'on lisait d'un jour passé.
    const { el, pane, over } = useCarried(past ? articles(past) : null, past && past.date, { title: past && "La sélection " + ofDay(past.date), onClose: () => setChosen(null) });
    const [at, goTo] = useReading(pane ? { current: el } : fiche, shown && shown.date);
    // Au bout d'une bande : lu, et le pouce qu'on a donné.
    const state = (t) => {
      const v = votes[t.id];
      return read[t.id] || v ? (
        <span className="top-state">
          {read[t.id] ? "lu" : null}
          {v ? <span role="img" aria-label={v.verdict === "up" ? "bon choix" : "mauvais choix"}><Icon name={v.verdict === "up" ? "thumbs_up" : "thumbs_down"} size={16} /></span> : null}
        </span>
      ) : null;
    };
    const listed = others.length > 0 || (archive.failed && !unreadable);

    return (
      <Page className={cx("is-split is-list top-page", !listed && "is-bare")}>
        <Band className="top-head">
          <Head title={title} said={told ? ["veille_picks"] : undefined}
            meta={phrases}
            actions={unreadable && !unread("articles_today") ? <>{top}<Btn icon="refresh" onClick={() => window.location.reload()}>Réessayer</Btn></> : top} />
        </Band>
        <Band on="paper" className="u-pane top-read">
          {pane || (
            <div className="u-pane-scroll" ref={fiche} key={shown ? shown.date : "latest"}>
              {shown ? articles(shown) : <Latest items={latest} failed={unread("articles_today")} read={read} onOpen={open} onNavigate={onNavigate}>{after(null)}</Latest>}
            </div>
          )}
        </Band>
        {shown || listed ? (
          <Band className="top-days">
            {shown ? (
              <Strips label="Articles de cette sélection" className="top-parts">
                {shown.items.map((t, i) => <Strip key={t.id} title={t.title} meta={t.meta} trail={state(t)} dim={!!read[t.id]} on={i === at} onClick={() => goTo(i)} />)}
              </Strips>
            ) : null}
            {listed ? (
              <Section title={shown && shown !== newest ? "Les autres jours" : "Les jours d'avant"} note={archive.failed && !archive.days.length ? "Ils n'ont pas pu être lus." : null}>
                <Strips label="Sélections des autres jours">
                  {newest || !shown ? null : <Strip lead={<Icon name="paper" size={22} />} title="Derniers articles arrivés" meta={dayName(data.stats && data.stats.articles_date)} trail={fmt.plural(today.length, "article")} onClick={() => pick(null)} />}
                  {others.map((d) => {
                    const n = d.items.filter((t) => read[t.id]).length, size = d.items.length;
                    return (
                      <Strip key={d.date} lead={<DayTile day={d.date} />} title={d.items[0].title} dim={n === size}
                        meta={dayName(d.date)}
                        trail={n === size ? "tout lu" : n ? `${n} lu${n > 1 ? "s" : ""} sur ${size}` : null} onClick={() => pick(d)} />
                    );
                  })}
                </Strips>
              </Section>
            ) : null}
          </Band>
        ) : null}
        {over}
      </Page>
    );
  }

  window.PanelTop = PanelTop;
})();
