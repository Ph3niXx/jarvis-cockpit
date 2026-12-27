// cockpit/panel-week.jsx
// Ma semaine : une phrase et deux graphiques. Les articles arrivés jour par
// jour, puis les sujets, comparés à la semaine d'avant au même point ; les
// sources, et ce qui a été lu. Cette semaine, ou celle d'avant. Chaque nombre
// s'ouvre : un jour dans l'Historique, un sujet sur place, une source dans la
// Recherche.
//
// Rien d'autre : sport, sommeil, jeux et notes n'ont pas de données par
// semaine. L'onglet lit ses articles lui-même, sur trois semaines : la semaine
// d'avant a besoin de la sienne d'avant pour se comparer.
(function () {
  const { useState, useEffect, useMemo } = React;
  const { cx, fmt, useKept, useRead, useRoom, Page, Band, Head, Glass, Section, Seg, Tip, Lines, List, Row, Ext, Btn, Rest, Empty, Skeleton } = window.UI;
  const Icon = window.Icon;

  const PAGE = 1000;     // lignes par réponse de la base
  const FRESH = 600000;  // ms avant de relire en revenant sur l'onglet
  const { SECTIONS, sectionName, titleOf, sourceName, publishedAt, byline, read: readArticle } = window.articleView;
  const names = (list) => (list.length > 1 ? list.slice(0, -1).join(", ") + " et " + list[list.length - 1] : list[0] || "");

  // ── Jours civils, à l'heure de l'appareil ─────────────────────────────
  const two = (n) => String(n).padStart(2, "0");
  const isoOf = (d) => `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
  const addDays = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
  const mondayOf = (d) => addDays(d, -((d.getDay() + 6) % 7));
  const dayKey = (a) => String(a.fetch_date || "").slice(0, 10);
  const shortDay = (d) => d.toLocaleDateString("fr-FR", { weekday: "short" });
  // « 14 au 20 décembre », « 14 au 20 déc. », « 30 nov. au 6 déc. »
  function range(days, brief) {
    const a = days[0].date, b = days[6].date;
    const [from, to] = [a, b].map((d) => (brief ? fmt.dayShort(d) : fmt.day(d).replace(/^\S+\s/, "")));
    return `${a.getMonth() === b.getMonth() ? from.split(" ")[0] : from} au ${to}`;
  }

  // ── Les articles ──────────────────────────────────────────────────────
  let kept = null;
  async function readArticles(from, to) {
    const rows = [];
    for (let page = 0; page < 5; page++) {
      const got = (await window.sb.query("articles", `fetch_date=gte.${from}&fetch_date=lte.${to}&select=id,title,source,section,url,fetch_date,date_published&order=fetch_date.desc,id.asc&limit=${PAGE}&offset=${page * PAGE}`)) || [];
      rows.push(...got);
      if (got.length < PAGE) break;
    }
    return rows;
  }
  function useArticles(from, today) {
    const known = kept && kept.today === today ? kept : null;
    const [rows, setRows] = useState(known && known.rows);
    const [failed, setFailed] = useState(false), [round, setRound] = useState(0);
    useEffect(() => {
      if (known && Date.now() - known.at < FRESH) return undefined;
      let live = true;
      setFailed(false);
      readArticles(from, today).then(
        (got) => { kept = { today, at: Date.now(), rows: got }; if (live) setRows(got); },
        (e) => { console.error("[semaine]", e); if (live) setFailed(true); }
      );
      return () => { live = false; };
    }, [today, round]);
    return { rows, failed, retry: () => setRound((n) => n + 1) };
  }

  // ── Une semaine, et celle d'avant au même point ───────────────────────
  // Une semaine en cours se compare aux mêmes jours de la précédente. Tant que
  // rien n'est arrivé aujourd'hui, le même point est hier soir. Un jour reçu d'un
  // seul côté (`odd`) fausse la comparaison : les sujets n'en ont alors pas
  // (`was` reste vide), et la phrase ne compte que les jours reçus des deux côtés
  // (`both`). Une semaine finie se compare en entier : la collecte remonte
  // une semaine, un jour manqué est rattrapé en partie le lendemain. Deux jours
  // manqués de suite, d'un seul côté, sont perdus (`cut`) : elle ne se compare
  // plus, une panne n'est pas une baisse.
  function look(rows, monday, today) {
    const by = new Map();
    rows.forEach((a) => { const k = dayKey(a); if (!by.has(k)) by.set(k, []); by.get(k).push(a); });
    const daysFrom = (first) => Array.from({ length: 7 }, (_, i) => {
      const date = addDays(first, i), iso = isoOf(date);
      return { date, iso, now: iso === today, rows: iso > today ? null : by.get(iso) || [] };
    });
    const days = daysFrom(monday), before = daysFrom(addDays(monday, -7));
    const at = days.findIndex((d) => d.now), live = at >= 0;
    const upto = !live ? 6 : days[at].rows.length ? at : at - 1;
    const pairs = before.slice(0, upto + 1).map((d, i) => ({ date: days[i].date, n: days[i].rows.length, was: d.rows.length }));
    const odd = pairs.filter((p) => !p.n !== !p.was), both = pairs.filter((p) => p.n && p.was);
    const lost = (side) => pairs.some((p, i) => i && [pairs[i - 1], p].every((q) => !q[side] && (q.n || q.was)));
    const cut = lost("n") || lost("was");
    return { days, before, live, upto, odd, both, cut, pool: days.flatMap((d) => d.rows || []), was: (live ? odd.length : cut) ? [] : before.slice(0, upto + 1).flatMap((d) => d.rows) };
  }
  const tally = (rows, of) => { const n = new Map(); rows.forEach((a) => { const k = of(a); n.set(k, (n.get(k) || 0) + 1); }); return n; };

  // Les deux semaines d'un graphique, nommées sans ambiguïté.
  const labels = ({ days, before, live }) => (live ? ["Cette semaine", "Celle d'avant"] : [range(days, true), range(before, true)]);

  // La semaine en une phrase.
  const NUMBERS = ["", "un", "deux", "trois", "quatre", "cinq", "six"];
  const weekday = (d) => d.date.toLocaleDateString("fr-FR", { weekday: "long" });
  // « mardi et jeudi », « de mercredi à dimanche »
  function span(list) {
    const first = list[0], last = list[list.length - 1], whole = list.length > 2 && isoOf(addDays(first.date, list.length - 1)) === isoOf(last.date);
    return whole ? `de ${weekday(first)} à ${weekday(last)}` : names(list.map(weekday));
  }
  function sentence({ days, before, live, upto, odd, both, cut, pool, was }) {
    const n = fmt.plural(pool.length, "article"), sum = (list, key) => list.reduce((t, p) => t + p[key], 0);
    const more = (gap) => (gap ? `${fmt.n(Math.abs(gap))} de ${gap > 0 ? "plus" : "moins"}` : "autant");
    // Les jours vides, chaque semaine les siens : « Rien n'est arrivé mardi, ni le lundi de la semaine d'avant ».
    const empty = (week) => span(week.slice(0, upto + 1).filter((d) => !d.rows.length)), mine = empty(days), other = empty(before);
    const nothing = (which) => `Rien n'est arrivé ${[mine, other && `${other.includes(" ") ? "" : "le "}${other} de la semaine ${which}`].filter(Boolean).join(", ni ")}`;
    if (!live) {
      const what = `${n} du ${range(days)}`;
      if (cut && before.some((d) => d.rows.length)) return [what, nothing("précédente")];
      return was.length ? [`${what}, ${more(pool.length - was.length)} que la semaine précédente`] : [what, "La semaine précédente, rien n'était arrivé"];
    }
    const what = upto ? `${n} depuis lundi` : `${n} ${days[0].now ? "aujourd'hui" : "lundi"}`;
    if (!odd.length) return [`${what}, ${more(pool.length - was.length)} ${upto ? "qu'au même point la semaine d'avant" : "que le lundi d'avant"}`];
    if (both.length > 1) return [what, `Sans compter ${names(odd.map(weekday))}, ${more(sum(both, "n") - sum(both, "was"))} qu'au même point la semaine d'avant`];
    return [what, nothing("d'avant")];
  }

  // Une entrée de « read-articles » (UI.useRead). « Passé » dans la Revue n'est
  // pas lu.
  const isRead = (entry) => !!entry && entry.action !== "skip";
  // ── Les articles, jour par jour ───────────────────────────────────────
  // Une barre par jour, avec ce qui a été lu au pied ; derrière elle, la semaine
  // d'avant en colonne pâle, sur la même échelle, avec son nombre quand elle dépasse
  // la barre. Un jour s'ouvre dans l'Historique. Un seul jour hors norme de la
  // semaine d'avant n'écrase pas les autres : à plus d'une fois et demie le suivant,
  // il sort de l'échelle.
  function scaleOf(now, was) {
    const [peak, next] = now.concat(was).sort((a, b) => b - a);
    return next && peak > next * 1.5 && peak > Math.max(...now) ? next : Math.max(1, peak);
  }
  function Days({ week, read, onOpen }) {
    const { days, before } = week, [mine, other] = labels(week);
    const [at, setAt] = useState(null);
    const count = (d) => (d.rows ? d.rows.length : 0), seenIn = (d) => (d.rows || []).filter((a) => isRead(read[a.id])).length;
    const top = scaleOf(days.map(count), before.map(count)), over = (d) => count(d) > top;
    const missed = (d) => !!d.rows && !d.rows.length && !d.now, seen = days.reduce((n, d) => n + seenIn(d), 0);
    const cur = at === null ? null : days[at];
    return (
      <>
        <ul className="u-legend">
          <li><i />{mine}</li>
          <li><i className="is-was" />{other}</li>
          {seen ? <li><i className="is-read" />Lus <b>{fmt.n(seen)}</b></li> : null}
        </ul>
        <div className={cx("week-days", before.some(over) && "has-over")} role="group" aria-label="Articles par jour">
          {days.map((d, i) => {
            const n = count(d), lu = seenIn(d), was = count(before[i]);
            const said = !d.rows ? "à venir" : n ? fmt.plural(n, "article") + (lu ? `, dont ${fmt.plural(lu, "lu")}` : "") : d.now ? "rien pour l'instant" : "rien reçu";
            return (
              <button key={d.iso} type="button" className={cx("week-day", d.now && "is-today")} aria-disabled={!n} onClick={() => { if (n) onOpen(d.iso); }}
                aria-label={`${fmt.capital(fmt.day(d.date))} : ${said} ; ${was ? fmt.n(was) : "rien"} la semaine d'avant.${n ? " Ouvrir dans l'Historique" : ""}`}
                onPointerEnter={(e) => { if (e.pointerType === "mouse") setAt(i); }} onPointerLeave={() => setAt(null)}
                onFocus={(e) => { if (e.target.matches(":focus-visible")) setAt(i); }} onBlur={() => setAt(null)}>
                <span className="week-plot">
                  {was ? <s className={over(before[i]) ? "is-over" : undefined} style={{ "--p": was / top }}>{was > n ? <span>{fmt.n(was)}</span> : null}</s> : null}
                  <i className={cx(missed(d) && "is-none", d.now && "is-live")} style={{ "--p": n / top }}>{lu ? <em style={{ "--p": lu / n }} /> : null}</i>
                </span>
                <b>{missed(d) ? fmt.none : d.rows ? fmt.n(n) : null}</b>
                <span className="week-name">{d.now ? "auj." : shortDay(d.date)}</span>
              </button>
            );
          })}
          {cur ? (
            <Tip x={(at + 0.5) / 7}>
              <strong>{!cur.rows ? "À venir" : count(cur) ? fmt.plural(count(cur), "article") + (seenIn(cur) ? `, ${fmt.plural(seenIn(cur), "lu")}` : "") : "Rien reçu"}</strong><span>{fmt.day(cur.date)}</span>
              <span>{count(before[at]) ? fmt.n(count(before[at])) : "rien"} la semaine d'avant</span>
            </Tip>
          ) : null}
        </div>
      </>
    );
  }

  // ── Les articles d'une liste ──────────────────────────────────────────
  // Repliée, une liste montre les premiers ; un bouton donne les autres. Dépliée,
  // elle l'est encore quand on revient sur l'onglet (`name`, UI.useKept).
  function Articles({ name, rows, few, read, onRead, dims }) {
    const [all, setAll] = useKept(name, false), left = rows.length - few;
    return (
      <>
        <List>{(all || left < 2 ? rows : rows.slice(0, few)).map((a) => <Row key={a.id} href={a.url} title={titleOf(a)} meta={byline({ ...readArticle(a), sectionName: null }, fmt.when(publishedAt(a)))} dim={dims && isRead(read[a.id])} onClick={() => onRead(a.id)} />)}</List>
        {left > 1 ? <Rest left={left} open={all} onMore={() => setAll(!all)} /> : null}
      </>
    );
  }

  // ── Les sujets : la même règle, une barre et un trait ─────────────────
  // `name` : le sujet, comme partout ; « Analyses » et « Autres » n'en sont pas un.
  const nameOf = (a) => sectionName(a) || "Autres";
  const SUBJECTS = Object.values(SECTIONS);
  // « Un article sur quatre parle de recherche ». Quand le compte ne tombe pas
  // juste, « près d'un » ou « plus d'un » ; au-delà de cinq, le compte lui-même.
  function headline(list, total) {
    const known = list.filter((s) => SUBJECTS.includes(s.name)), lead = known[0] || list[0], ties = known.filter((s) => s.n === lead.n);
    const word = (s) => (s.name === SECTIONS.claude ? s.name : s.name.toLowerCase());
    if (!known.length) return fmt.plural(total, "article") + " sans sujet connu";
    if (ties.length > 1) return `${fmt.capital(names(ties.map(word)))} à égalité`;
    const ratio = total / lead.n, whole = Math.ceil(ratio), near = whole > 2 && ratio !== whole && ratio <= (whole - 1) * 1.06, of = near ? whole - 1 : whole;
    const what = (/^[aeéiouy]/i.test(word(lead)) ? "d'" : "de ") + word(lead);
    return of < 2 || of > 5 ? `${fmt.plural(lead.n, "article")} sur ${fmt.n(total)} ${lead.n > 1 ? "parlent" : "parle"} ${what}` : `${ratio === whole ? "Un" : near ? "Près d'un" : "Plus d'un"} article sur ${NUMBERS[of]} parle ${what}`;
  }
  function Subjects({ week, read, onRead }) {
    const was = week.was.length ? tally(week.was, nameOf) : null, [mine, other] = labels(week);
    const list = useMemo(() => {
      const all = [...tally(week.pool, nameOf)].map(([name, n]) => ({ name, n, was: (was && was.get(name)) || 0, rows: week.pool.filter((a) => nameOf(a) === name) })).sort((a, b) => b.n - a.n || b.was - a.was);
      const top = Math.max(1, ...all.map((s) => Math.max(s.n, s.was)));
      return all.map((s) => ({ ...s, key: `week.${week.days[0].iso}.${s.name}`, p: s.n / top, q: s.was / top }));
    }, [week]);
    return (
      <Section title={headline(list, week.pool.length)} className="week-subjects">
        {was ? (
          <ul className="u-legend">
            <li><i />{mine}</li>
            <li><i className="is-was" />{other}{week.live ? ", au même point" : ""}</li>
          </ul>
        ) : null}
        <ul className="week-bars" style={{ "--n": list.length }}>
          {list.map((s) => <Subject key={s.key} s={s} compared={!!was} lead={s.n === list[0].n} read={read} onRead={onRead} />)}
        </ul>
      </Section>
    );
  }
  // Les derniers parus d'abord ; les numéros de version, qui ne se lisent pas, à la fin.
  const VERSION = /^(?:\D{0,30}\bv)?\d+(?:\.\d+)+\S*$/;
  function latest(rows) {
    const rank = new Map(rows.map((a) => [a, `${VERSION.test(a.title) ? 0 : 1}${publishedAt(a)}`]));
    return rows.slice().sort((a, b) => (rank.get(a) < rank.get(b) ? 1 : rank.get(a) > rank.get(b) ? -1 : 0));
  }
  // Une ligne s'ouvre sur ses articles. Sur un grand écran, le premier se lit déjà
  // sous la barre.
  function Subject({ s, compared, lead, read, onRead }) {
    const [open, setOpen] = useKept(s.key, false), rows = useMemo(() => latest(s.rows), [s.rows]), [first] = rows;
    return (
      <li className={lead ? "is-lead" : undefined} style={{ "--p": s.p, "--was": s.q }}>
        <button type="button" className="week-bar" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
          <span>{s.name}</span>
          <span className="week-track" aria-hidden="true">{compared && s.was ? <s /> : null}<i /></span>
          <b>{fmt.n(s.n)}<span className="u-sr"> {s.n > 1 ? "articles" : "article"}</span></b>
          {compared ? <span className="week-gap"><span aria-hidden="true">{s.n === s.was ? "=" : fmt.signed(s.n - s.was)}</span><span className="u-sr">, contre {fmt.n(s.was)} la semaine d'avant</span></span> : null}
          <Icon name="chevron_down" size={16} />
        </button>
        {open ? <div className="week-list"><Articles name={s.key + ".all"} rows={rows} few={6} read={read} onRead={onRead} dims /></div>
          : <p className="week-last"><Ext href={first.url} onClick={() => onRead(first.id)}>{titleOf(first)}</Ext></p>}
      </li>
    );
  }

  // ── Les sources ───────────────────────────────────────────────────────
  // Peu de sources font l'essentiel d'une semaine : le titre dit combien en font la
  // moitié, et la liste les donne toutes.
  function Sources({ week, onPick }) {
    const sources = [...tally(week.pool, (a) => a.source || "")].filter(([k]) => k).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "fr"));
    if (!sources.length) return null;
    let sum = 0;
    const half = sources.findIndex(([, n]) => (sum += n) * 2 >= week.pool.length) + 1 || sources.length;
    return (
      <Section className="week-sources" title={sources.length < 3 ? "Les sources" : `${fmt.plural(half, "source")} sur ${fmt.n(sources.length)} ${half > 1 ? "font" : "fait"} la moitié de la semaine`}>
        <Lines items={sources.map(([name, n]) => ({ key: name, label: sourceName(name) || name, value: fmt.n(n), onClick: () => onPick(name) })).slice(0, half)} />
      </Section>
    );
  }

  // ── L'onglet ──────────────────────────────────────────────────────────
  function PanelWeek({ onNavigate }) {
    const now = new Date(), today = isoOf(now), monday = mondayOf(now), last = addDays(monday, -7);
    const { rows, failed, retry } = useArticles(isoOf(addDays(monday, -14)), today);
    const [chosen, setChosen] = useKept("week.which", null);
    const [read, mark] = useRead(), room = useRoom(), wide = room >= 2;
    // Rien encore cette semaine (un lundi matin) : celle d'avant s'ouvre.
    const which = chosen || (rows && !rows.some((a) => dayKey(a) >= isoOf(monday)) ? "last" : "now");
    const week = useMemo(() => rows && look(rows, which === "last" ? last : monday, today), [rows, which, today]);
    const has = !!(week && week.pool.length);
    const seen = has ? week.pool.filter((a) => isRead(read[a.id])).sort((a, b) => (read[b.id].ts || 0) - (read[a.id].ts || 0)) : [];

    const leave = (key, value, tab) => { try { localStorage.setItem(key, value); } catch {} onNavigate(tab, "lien"); };
    // Les sources tiennent sous les jours dès qu'il y a deux volets ; sur une
    // colonne, elles ferment la page.
    const origins = has ? <Sources week={week} onPick={(name) => leave("veille-prefill-query", `"${name}"`, "search")} /> : null, few = room >= 4 && window.innerHeight >= 1300 ? 10 : 5;
    // Rien depuis le lundi d'avant : la veille est arrêtée, pas la semaine calme.
    // Le premier article lu est le plus récent.
    const idle = !!week && !rows.some((a) => dayKey(a) >= isoOf(last));
    const since = idle && (rows.length ? "le " + fmt.day(new Date(dayKey(rows[0]) + "T12:00")) : "plus de deux semaines");
    const news = has ? sentence(week) : idle ? `Rien reçu depuis ${since}` : week ? (which === "last" ? "Rien reçu la semaine d'avant" : "Rien reçu depuis lundi") : failed ? null : "Lecture des articles";

    return (
      <Page className="is-split week">
        <Band>
          <Head title="Ma semaine" meta={news} said={idle ? ["daily_digest"] : undefined} actions={<Seg label="Semaine montrée" value={which} onChange={setChosen} options={[{ value: "last", label: "Semaine d'avant" }, { value: "now", label: "Cette semaine" }]} />} />
          {failed && rows ? <Shell.UnreadNotice what={["les derniers articles"]} onRetry={retry} /> : null}
          {has ? <Glass label="Les articles, jour par jour" className="week-glass"><Days week={week} read={read} onOpen={(iso) => leave("cockpit:history:open", iso, "history")} /></Glass>
            : !week && !failed ? <Glass className="week-glass"><Skeleton rows={5} /></Glass> : null}
          {wide ? origins : null}
        </Band>
        <Band on="paper">
          {has ? (
            <div className="week-paper">
              <Subjects week={week} read={read} onRead={mark} />
              {seen.length ? (
                <Section title="Ce que tu en as lu" count={seen.length} className="week-read">
                  <Articles key={which} name={"week.read." + which} rows={seen} few={few} read={read} onRead={mark} />
                </Section>
              ) : null}
              {wide ? null : origins}
            </div>
          ) : week ? <Empty icon="calendar" title="Aucun article" action={<Btn onClick={() => onNavigate("history", "lien")}>Ouvrir l'Historique</Btn>}>La veille n'a rien rapporté.</Empty>
            : failed ? <Empty icon="alert" title="Les articles n'ont pas pu être lus" action={<Btn kind="solid" icon="refresh" onClick={retry}>Réessayer</Btn>}>La base n'a pas répondu.</Empty>
            : <Skeleton rows={8} />}
        </Band>
      </Page>
    );
  }

  window.PanelWeek = PanelWeek;
})();
