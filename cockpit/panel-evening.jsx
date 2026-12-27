// cockpit/panel-evening.jsx
// Miroir du soir : le retour qu'une routine écrit chaque soir, vers 20 h, sur la
// journée passée dans le cockpit. On lit le dernier texte écrit, celui du jour
// ou de la veille ; les soirs d'avant restent à portée sur la tôle.
//
// Une journée sans activité laisse un gabarit d'une phrase (« Journée
// silencieuse… ») : on la dit dans l'en-tête et dans la liste, et la fiche
// montre le dernier vrai texte.
(function () {
  const { useState, useEffect, useMemo } = React;
  const { fmt, Page, Band, Head, Section, Strips, Strip, Btn, Empty, Skeleton, useSamePlace, useCarried, useKept, useRead, useRoom, safeProse } = window.UI;
  const { prose } = fmt;

  const ROWS = 30;      // un mois de soirs
  const loader = () => window.cockpitDataLoader || {};
  const ageOf = (day) => (loader().localDayDiff ? loader().localDayDiff(day) : null);
  const weekday = (day) => fmt.day(day).split(" ")[0];
  const dayMonth = (day) => fmt.day(day).replace(/^\S+\s/, "");
  const isSilent = (row) => /^\s*(<[^>]+>\s*)*journ[ée]e silencieuse/i.test(row.summary_html || "");

  // Le miroir « de ce soir », « d'hier », « de vendredi », « du 12 décembre ».
  function ofDay(day) {
    const age = ageOf(day);
    if (age !== null && age <= 0) return "de ce soir";
    if (age === 1) return "d'hier";
    return age !== null && age < 7 ? "de " + weekday(day) : "du " + dayMonth(day);
  }

  // Les paragraphes du texte, filtrés par le kit : il n'y reste que <strong>,
  // <em>, <br>. Une phrase hors paragraphe en devient un.
  const paragraphs = (html) => safeProse(html).split(/<\/?p>/).filter((p) => p.replace(/<[^>]*>/g, "").trim()).map((p) => ({ __html: p }));
  const Paragraph = ({ part }) => <p dangerouslySetInnerHTML={part} />;
  // Le récit ; puis la question pour demain, qui le ferme, et de quoi agir.
  // children(carnet) : la page finit-elle sur une idée, ou sur le Carnet ?
  function Text({ html, children }) {
    const parts = useMemo(() => paragraphs(html || ""), [html]);
    const asks = parts.length > 2, last = parts[parts.length - 1] || { __html: "" };
    return (
      <div className="evening-text">
        <div className="evening-story">{(asks ? parts.slice(0, -1) : parts).map((p, i) => <Paragraph key={i} part={p} />)}</div>
        <div className="evening-next">
          {asks ? <Paragraph part={last} /> : null}
          {children(/\bcarnet\b|\bidées?\b/i.test(last.__html.normalize("NFC")))}
        </div>
      </div>
    );
  }

  // Les soirs, du plus récent au plus ancien ; des journées silencieuses qui se
  // suivent ne font qu'une ligne.
  function timeline(rows) {
    const out = [];
    rows.forEach((row) => {
      const last = out[out.length - 1], day = row.mirror_date;
      if (!isSilent(row)) out.push({ day, row });
      else if (last && last.quiet) { last.quiet += 1; last.from = day; }
      else out.push({ day, from: day, quiet: 1 });
    });
    return out;
  }
  function quietLabel({ day, from, quiet }) {
    const start = dayMonth(from).split(" "), end = dayMonth(day).split(" ");
    if (start[1] === end[1]) start.pop();
    if (quiet === 1) return `Le ${end.join(" ")}, journée silencieuse`;
    return (quiet === 2 ? `Les ${start.join(" ")} et ` : `Du ${start.join(" ")} au `) + `${end.join(" ")}, journées silencieuses`;
  }
  // Le début du texte, jusqu'à la fin d'une phrase qui en dit assez.
  function opening(html) {
    return window.articleView.opening(prose(loader().stripHtml(html)));
  }
  // « samedi, onglets Jobs et Chaîne » : ce qui a été ouvert ce jour-là, sans le
  // Brief ni le Miroir, où l'on passe tous les jours.
  function dayLine(row) {
    const seen = ((row.stats && row.stats.sections_visited) || []).map((v) => v && v.section).filter((id) => id !== "brief" && id !== "evening")
      .map((id) => window.cockpitNav.findNavItem(id)).filter(Boolean).map((it) => it.short);
    const names = seen.length > 4 ? seen.slice(0, 3).concat(fmt.plural(seen.length - 3, "autre")) : seen;
    return weekday(row.mirror_date) + (names.length ? (names.length > 1 ? `, onglets ${names.slice(0, -1).join(", ")} et ` : ", onglet ") + names[names.length - 1] : "");
  }

  // Les soirs d'après le dernier vrai texte, `first` étant son rang. `unread` : la
  // relecture a échoué, on ne dit donc pas que rien n'est écrit. `late` : la routine
  // s'est arrêtée.
  function since(rows, first, unread) {
    const quiet = first > 1 ? `Depuis, ${first} journées silencieuses` : first > 0 ? "Depuis, une journée silencieuse" : null;
    const age = unread ? 0 : ageOf(rows[0].mirror_date);
    if (age >= 2) return { late: true, text: quiet ? quiet + ", puis plus rien d'écrit" : "Rien d'écrit depuis" };
    const tonight = age === 1 && new Date().getHours() >= 17 ? "Celui de ce soir n'est pas encore écrit" : null;
    return { late: false, text: [quiet, tonight].filter(Boolean).join(". ") || null };
  }

  function DayTile({ day }) {
    const [n, ...month] = fmt.dayShort(day).split(" ");
    return <span className="evening-tile"><b>{n}</b><span>{month.join(" ")}</span></span>;
  }

  let kept = null;                    // la dernière lecture : l'onglet rouvert la montre tout de suite
  // `failed` : la relecture a manqué, « Réessayer » l'efface le temps d'un essai.
  // `unread` ne tombe, lui, qu'une fois la base entendue.
  function useMirrors() {
    const [state, setState] = useState({ rows: kept, failed: false, unread: false });
    const [attempt, setAttempt] = useState(0);
    useEffect(() => {
      let gone = false;
      setState((was) => ({ ...was, failed: false }));
      window.sb.query("daily_mirror", `select=mirror_date,summary_html,stats,generated_at&order=mirror_date.desc&limit=${ROWS}`)
        .then((rows) => {
          kept = (rows || []).filter((r) => r && r.summary_html);
          loader().invalidateCache("daily_mirror_last");   // le Brief relit le sien : celui-ci est peut-être arrivé depuis
          if (!gone) setState({ rows: kept, failed: false, unread: false });
        })
        .catch(() => { if (!gone) setState({ rows: kept, failed: true, unread: true }); });
      return () => { gone = true; };
    }, [attempt]);
    return { ...state, retry: () => setAttempt((n) => n + 1) };
  }

  function PanelEvening({ onNavigate }) {
    const { rows, failed, unread, retry } = useMirrors();
    const [chosen, setChosen] = useKept("evening", null);
    const [read] = useRead();
    const wide = useRoom() >= 2;
    const fiche = useSamePlace();

    const waiting = ((window.__COCKPIT_RAW || {}).articlesToday || []).filter((a) => !read[a.id]).length;
    // La page finit souvent sur une idée à déplacer : c'est alors le Carnet que
    // l'on ouvre d'abord. Sinon, la revue de ce qui attend.
    const actions = (carnet) => {
      const review = waiting ? <Btn key="review" kind={carnet ? "quiet" : "solid"} onClick={() => onNavigate("review")}>{`Faire la revue, ${fmt.n(waiting)} à voir`}</Btn> : null;
      const ideas = <Btn key="ideas" icon="lightbulb" kind={carnet ? "solid" : "quiet"} onClick={() => onNavigate("ideas")}>Ouvrir le Carnet d'idées</Btn>;
      return <div className="u-actions">{carnet ? [ideas, review] : [review, ideas]}</div>;
    };

    const all = rows || [], first = all.findIndex((r) => !isSilent(r));   // le rang du dernier vrai texte
    const latest = all[Math.max(first, 0)], asked = all.find((r) => r.mirror_date === chosen) || latest;
    // Au téléphone, un soir passé s'ouvre par-dessus : le geste retour ramène ici.
    // Plier garde la ligne qu'on lisait.
    const past = asked === latest ? null : asked, shown = wide ? asked : latest;
    const { pane, over } = useCarried(past ? <Text html={past.summary_html}>{actions}</Text> : null, past && past.mirror_date,
      { title: past && "Miroir " + ofDay(past.mirror_date), meta: past && fmt.capital(dayLine(past)) + ".", onClose: () => setChosen(null) });

    if (!all.length) {
      return (
        <Page className="is-split is-list evening-page is-bare">
          <Band className="evening-head"><Head title="Miroir du soir" meta={failed || rows ? null : "Chargement"} /></Band>
          <Band on="paper" className="u-pane evening-read">
            <div className="u-pane-scroll">
              {failed ? <Empty icon="alert" title="Le Miroir n'a pas pu être lu" action={<Btn kind="solid" icon="refresh" onClick={retry}>Réessayer</Btn>}>La base n'a pas répondu.</Empty>
                : rows ? <Empty icon="moon" title="Pas encore de miroir" action={<Btn onClick={() => onNavigate("brief")}>Revenir au Brief</Btn>}>Il s'écrit le soir, à partir de ce qui a été ouvert et noté dans la journée.</Empty>
                : <Skeleton rows={4} />}
            </div>
          </Band>
        </Page>
      );
    }

    const line = timeline(rows), pick = (row) => setChosen(row === latest ? null : row.mirror_date);
    // « Miroir du 12 décembre » : le jour de la semaine suffit à le compléter.
    const title = "Miroir " + ofDay(shown.mirror_date), at = shown.generated_at;
    const after = shown === latest ? since(rows, first, unread) : {};
    return (
      <Page className="is-split is-list evening-page">
        <Band className="evening-head">
          <Head title={title} said={after.late ? ["daily_mirror_routine"] : undefined}
            meta={[at ? `Écrit ${title.endsWith(" " + dayMonth(at)) ? weekday(at) : fmt.day(at)} à ${fmt.time(at)}` : null, after.text]}>
            {failed ? <window.Shell.UnreadNotice what={["les derniers miroirs"]} onRetry={retry} /> : null}
          </Head>
        </Band>
        <Band on="paper" className="u-pane evening-read">
          {pane || <div className="u-pane-scroll" ref={fiche} key={shown.mirror_date}><Text html={shown.summary_html}>{actions}</Text></div>}
        </Band>
        <Band className="evening-past">
          {line.length > 1 ? (
            <Section title="Soir par soir">
              <Strips label="Miroirs des soirs précédents">
                {line.map((l) => (l.quiet
                  ? <li key={l.day} className="evening-quiet">{quietLabel(l)}</li>
                  : <Strip key={l.day} lead={<DayTile day={l.day} />} title={opening(l.row.summary_html)}
                      meta={dayLine(l.row)} on={l.row === shown} onClick={() => pick(l.row)} />
                ))}
              </Strips>
            </Section>
          ) : null}
        </Band>
        {over}
      </Page>
    );
  }

  window.PanelEvening = PanelEvening;
})();
