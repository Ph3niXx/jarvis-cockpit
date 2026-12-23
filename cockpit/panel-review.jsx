// cockpit/panel-review.jsx
// Revue du jour : les articles du dernier jour, un par un. Trois décisions,
// passer, garder ou en faire une idée ; chacune marque l'article lu et amène le
// suivant encore à voir. On revient en arrière et on change d'avis quand on veut :
// avancer sur un article déjà décidé ne défait jamais sa décision.
//
// La pile est figée à l'ouverture : ce qui est déjà vu est derrière soi, puis
// la sélection du jour, puis les rubriques dans l'ordre du brief du matin, et
// les numéros de version à la fin. Sur grand écran, elle s'affiche à côté.
//
// Un article gardé ici l'est aussi dans Veille IA, et inversement : la marque
// est la même, { kept, item }, dans la même clé (cockpit/panel-veille.jsx).
(function () {
  const { useState, useEffect, useLayoutEffect, useMemo, useRef } = React;
  const { fmt, cx, Page, Band, Head, Section, Strips, Strip, List, Row, Btn, Rest, Ext, Sheet, Empty, Notice, Skeleton, Tag, ArticleText, useRead, useKept, useKeys, useRoom, useSamePlace, dock, toast, track, toTop } = window.UI;
  const Icon = window.Icon;

  const CORPORA = ["VEILLE_DATA", "CLAUDE_DATA"];   // les onglets qui lisent les mêmes articles
  const KEPT_ROWS = 40;

  const loader = () => window.cockpitDataLoader || {};
  const raw = () => window.__COCKPIT_RAW || {};

  // La revue « du jour », « d'hier », « de vendredi », « du 12 décembre ».
  function ofDay(day) {
    const age = day && loader().localDayDiff ? loader().localDayDiff(day) : null;
    if (age === null || age <= 0) return "du jour";
    if (age === 1) return "d'hier";
    const [name, ...rest] = fmt.day(day).split(" ");
    return age < 7 ? "de " + name : "du " + rest.join(" ");
  }

  // Un article prêt à lire (cockpit/lib/article-view.js), et la ligne qui le situe.
  const A = window.articleView, { tidy, opening } = A;
  function shape(row, extra) {
    const a = A.read(row), date = A.publishedAt(row);
    return { ...a, summary: a.release ? a.text : A.ended(a.text, 30), at: Date.parse(date) || Date.now(), meta: A.byline(a, date ? fmt.when(date) : null), ...extra };
  }

  const ORDER = Object.keys(A.SECTIONS);
  function buildPile(read) {
    const picks = new Map((raw().dailyPicks || []).filter((p) => p && p.articles).map((p) => [p.articles.id, p]));
    const place = (a) => { const i = ORDER.indexOf(a.section); return a.release ? 99 : i < 0 ? 98 : i; };
    return (raw().articlesToday || []).map((row, i) => {
      const pick = picks.get(row.id), seen = read[row.id], a = shape(row, { why: tidy(pick && pick.why) || null });
      return { ...a, order: seen ? [0, seen.ts || 0, i] : pick ? [1, pick.rank || 0, i] : [2, place(a), i] };
    }).sort((a, b) => a.order[0] - b.order[0] || a.order[1] - b.order[1] || a.order[2] - b.order[2]);
  }

  // Où la revue reprend : à l'article quitté, sauf s'il restait à voir et a été lu
  // ailleurs depuis (la pile commence par le Top) ; sinon au premier encore à voir.
  const resume = (pile, read, left) => (pile.find((a) => a.id === left.id && (left.seen || !read[a.id])) || pile.find((a) => !read[a.id]) || {}).id || null;

  // ── Les décisions ─────────────────────────────────────────────────────
  // Ce qu'on lit d'une entrée de « read-articles ». Faite d'un article, une
  // idée le reste même s'il est aussi gardé.
  function decisionOf(entry) {
    if (!entry) return null;
    if (entry.action === "idea") return { label: "idée notée", icon: "lightbulb" };
    if (entry.kept) return { label: "gardé", icon: "bookmark_filled" };
    return { label: entry.action === "skip" ? "passé" : "lu" };
  }
  // L'entrée qu'une décision laisse. Les autres marques restent (archivé dans
  // Veille IA) ; un article gardé emporte de quoi être relu plus tard, et une
  // idée qu'on garde aussi reste une idée.
  function entryFor(a, before, action) {
    const { ts, action: old, kept, item, ...rest } = before || {};
    if (action === "skip") return { ...rest, action };
    if (action === "idea") return { ...rest, ...(kept ? { kept, item } : null), action };
    return {
      ...rest, ...(old === "idea" ? { action: old } : null), kept: true,
      item: { corpus: CORPORA[a.section === "claude" ? 1 : 0], at: a.at, url: a.url, source: a.source, title: a.title, text: a.summary, cat: a.section, catLabel: a.sectionName },
    };
  }
  // Toute décision laisse sa marque et part à la mesure, d'où qu'elle vienne : le
  // dernier événement d'un article dit où il en est.
  function settle(mark, id, entry, action) {
    track("review_action", { action, id });
    mark(id, entry);
  }
  // Un article qu'on ne garde plus devient « passé » ; une idée le reste.
  function release(mark, id, { kept, item, ...rest }) {
    const left = { action: "skip", ...rest };
    settle(mark, id, left, left.action);
  }
  // Les articles gardés, du plus récent au plus ancien, sans ceux des onglets
  // qui lisent autre chose (sport, jeux, anime, actus).
  const keptIn = (read) => Object.keys(read)
    .filter((id) => read[id] && read[id].kept && (!read[id].item || CORPORA.includes(read[id].item.corpus)))
    .sort((a, b) => (read[b].ts || 0) - (read[a].ts || 0));

  // Où l'on en est : un trait par article, plein pendant qu'on le lit et une
  // fois vu, plus haut s'il est gardé ou devenu une idée.
  function Track({ pile, read, at }) {
    const seen = pile.filter((a) => read[a.id]).length;
    return (
      <span className={cx("review-track", pile.length > 60 && "is-long")} role="img" aria-label={`${fmt.plural(seen, "article vu", "articles vus")} sur ${fmt.n(pile.length)}`}>
        {pile.map((a, i) => {
          const d = decisionOf(read[a.id]);
          return <i key={a.id} className={cx((d || i === at) && "is-seen", d && d.icon && "is-kept") || undefined} />;
        })}
      </span>
    );
  }


  function Article({ item, entry }) {
    const d = decisionOf(entry);
    const url = window.cockpitNav.safeExternalUrl(item.url);
    return (
      <article className="review-article">
        <div className="review-lead">
          <h2 className="review-title">{url ? <Ext href={url}>{fmt.apos(item.title)}</Ext> : fmt.apos(item.title)}</h2>
          <p className="review-meta"><span>{item.meta}</span>{d ? <Tag icon={d.icon || "check"}>{d.label}</Tag> : null}</p>
          {item.why ? <p className="review-why">{item.why}</p> : null}
          {url ? <Ext href={url} className="u-btn is-quiet review-open"><span className="u-btn-text">{item.release ? "Lire les notes" : "Lire l'article"}</span><Icon name="external" size={16} /><kbd>O</kbd></Ext> : null}
        </div>
        <ArticleText item={item} className="review-text" />
      </article>
    );
  }

  // Une idée naît avec son origine : l'article et son lien partent dans la
  // description, comme le ferait une saisie au Carnet.
  const originOf = (item) => `Vu dans la revue du ${fmt.day(new Date())} : « ${item.title} »${item.source ? ", " + item.source : ""}.${item.url ? "\n" + item.url : ""}`;

  // Tout ce qui a été gardé, du plus récent au plus ancien. Un article retiré
  // reste à sa place, éteint, tant que la fenêtre est ouverte : on le remet d'un
  // geste. Ceux d'avant la marque commune n'ont pas leur titre avec eux : on le
  // relit dans la base, et l'on ne dit « disparu » que si elle a répondu.
  function KeptSheet({ read, mark, onClose }) {
    const [entries] = useState(() => keptIn(read).map((id) => [id, read[id]]));
    const [found, setFound] = useState({});
    const [size, setSize] = useState(KEPT_ROWS);
    const [answer, setAnswer] = useState({ to: "", failed: false });
    const [attempt, setAttempt] = useState(0);
    const shown = entries.slice(0, size);
    const bare = shown.filter(([, e]) => !e.item).map(([id]) => id);      // gardés sans leur titre
    const wanted = bare.join(",");
    const isKept = (id) => !!(read[id] && read[id].kept);
    const untitled = bare.filter((id) => !found[id] && isKept(id));
    const dropGone = () => {
      const gone = untitled.map((id) => [id, read[id]]), putBack = () => gone.forEach(([id, entry]) => settle(mark, id, entry, "save"));
      gone.forEach(([id, entry]) => release(mark, id, entry));
      toast(untitled.length > 1 ? "Articles retirés" : "Article retiré", { action: { label: "Annuler", onClick: putBack }, duration: 6000 });
    };
    useEffect(() => {
      if (!wanted) return;
      let left = false;
      setAnswer({ to: "", failed: false });
      window.sb.query("articles", `select=id,title,url,source&id=in.(${wanted})`)
        .then((rows) => {
          if (left) return;
          setFound((f) => ({ ...f, ...Object.fromEntries((rows || []).map((r) => [r.id, shape(r)])) }));
          setAnswer({ to: wanted, failed: false });
        })
        .catch(() => { if (!left) setAnswer({ to: wanted, failed: true }); });
      return () => { left = true; };
    }, [wanted, attempt]);
    return (
      <Sheet open onClose={onClose} title="Articles gardés" size="lg" on="paper">
        <List>
          {shown.map(([id, entry]) => {
            const a = entry.item || found[id];
            if (!a) return null;
            const still = isKept(id);
            return <Row key={id} title={a.title} dim={!still} href={a.url}
              meta={[a.source, still ? (entry.ts ? "gardé le " + fmt.dayShort(entry.ts) : "gardé") : "retiré"].filter(Boolean).join(", ")}
              actions={<Btn size="sm" label={`${still ? "Retirer" : "Remettre"} « ${a.title} »`} onClick={() => (still ? release(mark, id, entry) : settle(mark, id, entry, "save"))}>{still ? "Retirer" : "Remettre"}</Btn>} />;
          })}
        </List>
        {!untitled.length ? null : answer.to !== wanted ? <Skeleton rows={Math.min(untitled.length, 3)} className="review-wait" />
          : answer.failed ? (
            <Notice tone="warn" className="review-note" title="La base n'a pas répondu" actions={<Btn size="sm" icon="refresh" onClick={() => setAttempt(attempt + 1)}>Réessayer</Btn>}>
              {fmt.plural(untitled.length, "article gardé attend encore son titre.", "articles gardés attendent encore leur titre.")}
            </Notice>
          ) : (
            <Notice className="review-note" title={fmt.plural(untitled.length, "article gardé n'est plus", "articles gardés ne sont plus") + " dans la base"}
              actions={<Btn size="sm" onClick={dropGone}>{untitled.length > 1 ? "Les retirer" : "Le retirer"}</Btn>} />
          )}
        <Rest left={entries.length - size} by={KEPT_ROWS} onMore={() => setSize(size + KEPT_ROWS)} />
      </Sheet>
    );
  }

  function PanelReview({ data, onNavigate }) {
    const [read, mark] = useRead();
    const pile = useMemo(() => buildPile(read), []);
    const [left] = useKept("review", () => ({}));   // l'article qu'on quitte, et s'il était déjà vu
    const [id, setId] = useState(() => resume(pile, read, left));
    const [sheet, setSheet] = useState(null);     // "idea" ou "kept"
    const at = pile.findIndex((a) => a.id === id);
    const item = at < 0 ? null : pile[at];        // null : tout est vu
    const entry = (item && read[item.id]) || null, isKept = !!(entry && entry.kept);
    useEffect(() => { Object.assign(left, { id, seen: !!entry }); });
    const total = pile.length;
    const keptCount = keptIn(read).length;

    // Chaque article se lit depuis son début : la page remonte, ou la fiche est neuve.
    // Il reste visible dans la pile, qui ne bouge pas quand c'est là qu'on le touche
    // (`hit`). À la fin et au retour, les touches changent : le focus suit, il ne
    // tombe pas dans le vide.
    const wide = useRoom() >= 2, list = useRef(null), end = useRef(null), was = useRef(id), hit = useRef(null), fiche = useSamePlace();
    useLayoutEffect(() => {
      if (!wide) toTop();
      const on = list.current && list.current.querySelector(".is-on");
      if (on && hit.current !== id) on.scrollIntoView({ block: "nearest" });
      hit.current = null;
      // Le focus suit J et K : sinon Espace rouvrirait la bande d'avant.
      if (on && document.activeElement.matches(".u-strip")) on.focus({ preventScroll: true });
      if (was.current && !id && end.current) end.current.focus({ preventScroll: true });
      if (!was.current && id) document.getElementById("main-content").focus({ preventScroll: true });
      was.current = id;
    }, [id]);

    // Le suivant encore à voir, plus loin dans la pile ou depuis son début. On
    // n'avance que si l'article décidé est toujours celui qu'on lit.
    const goNext = () => {
      const after = pile.slice(at + 1).concat(pile.slice(0, at)).find((a) => !read[a.id]);
      setId((now) => (now === item.id ? (after ? after.id : null) : now));
    };
    const decide = (action) => {
      if (!item) return;
      settle(mark, item.id, entryFor(item, entry, action), action);
      goNext();
    };
    // Un article encore à voir est passé. Déjà décidé, on avance d'un cran et sa
    // décision reste.
    const forward = () => {
      if (!entry) decide("skip");
      else if (at < total - 1) setId(pile[at + 1].id);
      else goNext();
    };
    // Gardé, la même touche le retire. On reste sur lui, et elle redevient
    // « Garder » : on se reprend là où l'on vient de toucher.
    const keep = () => { if (isKept) release(mark, item.id, entry); else decide("save"); };
    const back = () => { const i = item ? at - 1 : total - 1; if (i >= 0) setId(pile[i].id); };
    const openIdea = () => { if (item) setSheet("idea"); };
    const openArticle = () => { const a = document.querySelector(".review-open"); if (a) a.click(); };
    // J avance et K revient, comme dans la Veille, Jobs et les Outils.
    // Tenue, la touche avance dans ce qui est déjà vu, et s'arrête sur du nouveau.
    const next = (e) => { if (entry || !e.repeat) forward(); };
    useKeys({ j: next, ArrowRight: next, k: back, ArrowLeft: back, g: keep, s: keep, i: openIdea, o: openArticle });

    // Au bout du trait, dont les barres hautes sont les articles gardés. L'en-tête
    // ne grandit pas au premier, et le bouton reste sous la zone de l'heure.
    const keptBtn = keptCount || sheet === "kept" ? <Btn kind="bare" size="sm" icon="bookmark_filled" className="review-kept" onClick={() => setSheet("kept")}>{`Gardés ${fmt.n(keptCount)}`}</Btn> : null;
    const keptSheet = sheet === "kept" ? <KeptSheet read={read} mark={mark} onClose={() => setSheet(null)} /> : null;

    if (!total) {
      const failed = (data.failed || []).includes("articles_today");
      return (
        <Page className="review">
          <Band className="review-head">
            <Head title={failed ? "Revue" : "Rien à passer en revue"} meta={failed ? null : "Aucun article n'est arrivé ces deux dernières semaines"}>
              {keptBtn ? <div className="review-progress">{keptBtn}</div> : null}
            </Head>
          </Band>
          <Band on="paper" className="review-read">
            {failed ? <Empty icon="alert" title="Les articles n'ont pas pu être lus" action={<Btn kind="solid" icon="refresh" onClick={() => window.location.reload()}>Réessayer</Btn>}>La base n'a pas répondu.</Empty>
              : <Empty icon="paper" title="Les sources de la veille sont muettes" action={<Btn onClick={() => onNavigate("sante")}>Voir l'état des sources</Btn>} />}
          </Band>
          {keptSheet}
        </Page>
      );
    }

    // Gardés dans cette revue : à côté de l'article sur un très grand écran, où une
    // ligne y ramène ; à la fin, c'est la page, et une ligne ouvre l'article. Le
    // début du résumé aide alors à choisir par lequel commencer.
    const kept = pile.filter((a) => read[a.id] && read[a.id].kept);
    const keptList = kept.length ? (
      <List className={item ? null : "review-recap"}>
        {kept.map((a) => <Row key={a.id} title={a.title} meta={a.meta} {...(item ? { onClick: () => setId(a.id), current: a.id === id } : { href: a.url, trail: opening(a.summary) || null })} />)}
      </List>
    ) : null;
    const ideas = pile.filter((a) => read[a.id] && read[a.id].action === "idea").length;
    return (
      <Page className="is-split is-list review">
        <Band className="review-head">
          <Head title={item ? "Revue " + ofDay(data.stats && data.stats.articles_date) : "Revue terminée"}
            meta={item ? `${at + 1} sur ${fmt.n(total)}`
              : [fmt.plural(total, "article vu", "articles vus"), kept.length ? fmt.plural(kept.length, "gardé") : null, ideas ? fmt.plural(ideas, "idée notée", "idées notées") : null].filter(Boolean).join(", ")}>
            <div className="review-progress">
              <Track pile={pile} read={read} at={at} />
              {item || keptCount > kept.length ? keptBtn : null}
            </div>
          </Head>
          <p className="u-sr" role="status">{item ? [`${at + 1} sur ${total} : ${item.title}`, entry && decisionOf(entry).label].filter(Boolean).join(", ") : "Revue terminée"}</p>
        </Band>
        <Band on="paper" className="u-pane review-read">
          <div className="u-pane-scroll" ref={fiche} key={id || "fin"}>
            {item ? <Article item={item} entry={entry} /> : null}
            {item && !keptList ? null : <Section title={keptList ? "Gardés dans cette revue" : "Rien de gardé cette fois"} className={item ? "review-side" : null}>{keptList}</Section>}
          </div>
          <div className={cx("u-pane-foot on-panel review-keys", !item && "is-end")} data-dock ref={dock} role="group" aria-label={item ? "Que faire de cet article" : "Et maintenant"}>
            {item ? (
              <>
                <Btn key="back" icon="arrow_left" label="Article précédent" className="review-back" disabled={at === 0} onClick={back}><kbd>K</kbd></Btn>
                <Btn key="skip" icon="arrow_right" kind={isKept ? "solid" : "quiet"} onClick={forward}>{entry ? "Suivant" : "Passer"}<kbd>J</kbd></Btn>
                <Btn key="save" icon={isKept ? "bookmark_filled" : "bookmark"} kind={isKept ? "quiet" : "solid"} title={isKept ? "Retirer des articles gardés" : undefined} onClick={keep}>{isKept ? "Retirer" : "Garder"}<kbd>G</kbd></Btn>
                <Btn key="idea" icon="lightbulb" onClick={openIdea}>En faire une idée<kbd>I</kbd></Btn>
              </>
            ) : (
              <>
                <Btn key="again" icon="arrow_left" onClick={back}>Revoir le dernier<kbd>K</kbd></Btn>
                <Btn key="brief" ref={end} icon="horizon" kind="solid" onClick={() => onNavigate("brief")}>Revenir au Brief</Btn>
              </>
            )}
          </div>
        </Band>
        <Band className="review-pile">
          <div ref={list}>
            <Strips label="Articles de la revue">
              {pile.map((a) => {
                const d = decisionOf(read[a.id]);
                return <Strip key={a.id} title={a.title} meta={a.meta} trail={d && d.label} dim={!!d} on={a.id === id} onClick={() => { hit.current = a.id; setId(a.id); }} />;
              })}
            </Strips>
          </div>
        </Band>
        {sheet === "idea" && item ? <window.Shell.IdeaSheet draft={item.title} source="revue" row={{ description: originOf(item) }} hint={`Le Carnet gardera aussi l'article${item.source ? ", sa source" : ""} et son lien.`}
          onNavigate={onNavigate} onClose={() => setSheet(null)} onSaved={() => { setSheet(null); decide("idea"); }} /> : null}
        {keptSheet}
      </Page>
    );
  }

  window.PanelReview = PanelReview;
})();
