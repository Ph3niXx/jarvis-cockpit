// cockpit/panel-radar.jsx
// Radar compétences : le niveau en IA, axe par axe, sur cent.
//
// À gauche le cadran (les notes et la cible d'un coup d'œil), à droite les
// mêmes axes en lignes, du plus bas au plus haut. Choisir un axe, sur l'un ou
// sur l'autre, montre d'où vient sa note et ce que le wiki a à lire dessus.
//
// Lecture seule. Les notes viennent de la base, mises sur cent par buildRadar
// (cockpit/lib/data-loader.js) ; plus rien ne les fait évoluer depuis le
// retrait des défis (ADR-58), et la ligne sous le titre le dit.
(function () {
  const { useState, useMemo, useEffect, useLayoutEffect, useRef } = React;
  const { fmt, glide, scroller, useKept, useWidth, Page, Band, Head, Glass, Section, Meter, Legend, Lines, Btn, Empty } = window.UI;
  const { fold, split, brief } = window.wikiTerms;
  const Icon = window.Icon;

  // ── Les axes ──────────────────────────────────────────────────────────
  const dateOf = (d) => { const x = d ? new Date(String(d).slice(0, 10) + "T12:00:00") : null; return x && !isNaN(x) ? x : null; };
  const longDay = (d) => { const x = dateOf(d); return x ? fmt.date(x) : null; };
  const monthOf = (d) => { const x = dateOf(d); return x ? fmt.tie(x.toLocaleDateString("fr-FR", { month: "long", year: "numeric" })) : null; };
  const textOf = (v) => (Array.isArray(v) ? v.join(", ") : String(v || "")).trim();
  // D'où vient une note. Un défi réussi y est écrit « challenge "Titre" (+0.5) »,
  // avec un gain compté sur cinq, faux sur cent.
  const reasonOf = (r) => textOf(r).replace(/\s*\([+-][\d.,]+\)$/, "").replace(/^challenge "(.+)"$/i, "défi « $1 »");

  // `built` : la mise en forme du chargeur ; `rows` : les lignes de la base, pour
  // l'objectif, le jour et la raison de chaque note.
  function readAxes(built, rows) {
    const raw = new Map(rows.map((r) => [r.axis, r])), days = new Map();
    const axes = built.axes.map((a) => {
      const r = raw.get(a.id) || {};
      let past = r.history;
      if (typeof past === "string") { try { past = JSON.parse(past); } catch { past = null; } }
      const why = new Map((Array.isArray(past) ? past : []).map((h) => [h.date, reasonOf(h.reason)]));
      const history = (a.history_12w || []).map((h) => ({ ...h, reason: why.get(h.date) })).reverse();
      const rated = r.last_assessed || (history[0] || {}).date;
      days.set(rated, (days.get(rated) || 0) + 1);
      return { ...a, history, rated, strengths: textOf(a.strengths), gaps: textOf(a.gaps), goals: textOf(r.goals) };
    });
    // Le jour de presque toutes les notes est dit en tête d'onglet : un axe ne
    // donne le sien que s'il est à part.
    axes.forEach((a) => { a.apart = days.get(a.rated) * 2 <= axes.length; });
    return { axes, mean: built.summary.avg };
  }

  // La nouvelle, en deux phrases : le relief du radar, et l'âge des notes.
  function news(axes) {
    const scores = axes.map((a) => a.score), high = Math.max(...scores), low = Math.min(...scores);
    const said = (score) => {
      const there = axes.filter((a) => a.score === score);
      return `${there.length > 1 ? `${there.length} axes` : there[0].label} à ${score || "zéro"}`;
    };
    const relief = high > low ? `${said(high)}, ${said(low)}` : axes.length > 1 ? `Tous les axes sont à ${high || "zéro"}` : said(high);
    const days = axes.map((a) => a.rated).filter(dateOf).sort();
    if (!days.length) return [relief];
    const from = monthOf(days[0]), to = monthOf(days[days.length - 1]);
    return [relief, `Notes ${from === to ? "" : `prises entre ${from} et ${to}, `}figées depuis${from === to ? " " + to : ""}`];
  }

  // ── Le cadran ─────────────────────────────────────────────────────────
  // Dessiné à la taille de sa place : le plus grand rayon qui laisse toutes les
  // étiquettes entières. Largeur d'un signe et hauteurs de ligne en pixels,
  // arrondies vers le haut.
  const GAP = 11, SIGN = 8.3, NAME = 17, SCORE = 21, MAX = 360;
  const SHORT = { llm_fundamentals: "LLM", prompt_engineering: "Prompt" };
  // « Code & intégration » tient sur deux lignes, ou se réduit à « Code ».
  function tagOf(a, short) {
    if (short) {
      const word = SHORT[a.id] || a.label.split(/ [&/] /)[0];
      return [word.length > 13 ? word.slice(0, 12).trimEnd() + "…" : word];
    }
    if (a.label.length <= 12) return [a.label];
    const m = /^(.+? [&/]) (.+)$/.exec(a.label) || /^(\S+) (.+)$/.exec(a.label);
    return m ? [m[1], m[2]] : [a.label];
  }
  function layout(axes, width) {
    const turn = (i) => (i / axes.length) * 2 * Math.PI - Math.PI / 2;
    const plan = (short) => {
      const tags = axes.map((a) => tagOf(a, short));
      const room = tags.map((lines, i) => {
        const cos = Math.abs(Math.cos(turn(i)));
        return cos < 0.05 ? width / 2 - 2 : (width / 2 - Math.max(...lines.map((s) => s.length)) * SIGN) / cos - GAP;
      });
      return { tags, r: Math.max(40, Math.min(MAX, ...room)) };
    };
    const full = plan(false), { tags, r } = full.r >= 140 ? full : plan(true);
    const marks = axes.map((a, i) => {
      const cos = Math.cos(turn(i)), sin = Math.sin(turn(i)), h = tags[i].length * NAME + SCORE;
      const x = (r + GAP) * cos, side = Math.abs(cos) < 0.05 ? "middle" : cos > 0 ? "start" : "end";
      // La zone à toucher : l'étiquette et ce qui l'entoure, sans sortir du dessin.
      const from = Math.max(-width / 2, side === "start" ? x : side === "end" ? x - 96 : -48), to = Math.min(width / 2, side === "end" ? x : from + 96);
      // Au-dessus du cadran en haut, au-dessous en bas, centrée sur les côtés.
      return { a, cos, sin, x, side, from, to, h, lines: tags[i], top: (r + GAP - 4) * sin - (h * (1 - sin)) / 2 };
    });
    const top = Math.min(-r, ...marks.map((m) => m.top)) - 1, bottom = Math.max(r, ...marks.map((m) => m.top + m.h)) + 1;
    return { r, marks, top, height: bottom - top };
  }

  const at = (m, r) => (m.cos * r).toFixed(1) + " " + (m.sin * r).toFixed(1);
  const ring = (marks, r) => "M" + marks.map((m) => at(m, r(m.a))).join("L") + "Z";
  // Le bord du cadran devant un axe, à mi-chemin de ses voisins.
  function edge(m, r, half) {
    const t = Math.atan2(m.sin, m.cos), p = (x) => (Math.cos(x) * r).toFixed(1) + " " + (Math.sin(x) * r).toFixed(1);
    return `${p(t - half)}A${r} ${r} 0 0 1 ${p(t + half)}`;
  }

  // La forme du niveau passe devant tout ; l'axe ouvert se lit au bord, sur le
  // cercle, et à son nom.
  function Dial({ axes, open, onPick }) {
    const [box, width] = useWidth();
    const d = useMemo(() => (width ? layout(axes, width) : null), [axes, width]);
    const half = Math.PI / axes.length, chosen = d && d.marks.find((m) => m.a.id === open);
    return (
      <div ref={box} className="radar-plot">
        {d ? (
          <svg width={width} height={d.height} viewBox={`${-width / 2} ${d.top} ${width} ${d.height}`} role="img" aria-label={"Notes sur cent. " + axes.map((a) => `${a.label} : ${a.score}`).join(", ") + "."}>
            {[25, 50, 75, 100].map((v) => <circle key={v} className={v === 100 ? "radar-ring is-edge" : "radar-ring"} r={(d.r * v) / 100} />)}
            {d.marks.map((m) => <path key={m.a.id} className="radar-ring" d={`M0 0L${at(m, d.r)}`} />)}
            {/* Petit cadran : « 100 » se lirait à travers le trait de la cible. */}
            {(d.r < 130 ? [50] : [50, 100]).map((v) => <text key={v} className="radar-tick" x="6" y={(v === 100 ? 17 : 16) - (d.r * v) / 100}>{v}</text>)}
            <path className="radar-target" d={ring(d.marks, (a) => (d.r * a.target) / 100)} />
            <path className="radar-shape" d={ring(d.marks, (a) => (d.r * a.score) / 100)} />
            {d.marks.filter((m) => m.a.score > 0).map((m) => <circle key={m.a.id} className="radar-dot" r="4.5" cx={(m.cos * d.r * m.a.score) / 100} cy={(m.sin * d.r * m.a.score) / 100} />)}
            {chosen ? <path className="radar-arc" d={"M" + edge(chosen, d.r, half)} /> : null}
            {d.marks.map((m) => (
              <g key={m.a.id} className={m === chosen ? "radar-tag is-on" : "radar-tag"} textAnchor={m.side} onClick={() => onPick(m.a.id)}>
                <path d={`M0 0L${edge(m, d.r + GAP, half)}Z`} />
                <rect x={m.from} y={m.top - 4} width={m.to - m.from} height={m.h + 8} />
                {m.lines.map((s, i) => <text key={i} x={m.x} y={m.top + NAME * i + 13}>{s}</text>)}
                <text className="radar-score" x={m.x} y={m.top + m.h - 4}>{m.a.score}</text>
              </g>
            ))}
          </svg>
        ) : null}
      </div>
    );
  }

  // ── À lire dans le wiki ───────────────────────────────────────────────
  // Quels concepts travaillent quel axe : les catégories du wiki ne suivent pas
  // les axes, on complète par le nom. Un axe absent d'ici n'a rien à lire.
  const TOPICS = {
    agents: { category: /^agents$/, name: /^(?:mcp|langgraph|crewai)/ },
    code_integration: { category: /^coding$/ },
    ethics: { category: /^ethics$/ },
    llm_fundamentals: { name: /transformer|inference|^modele|tokenisation|attention|fenetre de contexte|^moe/ },
    mlops: { category: /^(?:deployment|training)$/, name: /^(?:llmops|q?lora)/ },
    prompt_engineering: { name: /prompt|chain-of-thought|-shot|in-context/ },
    rag_data: { name: /^rag|embedding|vectorielle|grounding|donnees synthetiques/ },
  };
  // Le concept qui porte le nom de l'axe d'abord, puis les plus cités : les lignes
  // du wiki arrivent dans cet ordre.
  function conceptsFor(axis, rows) {
    const topic = TOPICS[axis.id];
    if (!topic) return [];
    const word = fold(axis.label).split(" ")[0], own = (r) => (fold(r.name).startsWith(word) ? 0 : 1);
    return rows.filter((r) => r.summary_beginner && ((topic.category && topic.category.test(r.category)) || (topic.name && topic.name.test(fold(r.name)))))
      .sort((a, b) => own(a) - own(b)).slice(0, 3);
  }

  // ── Les lignes ────────────────────────────────────────────────────────
  function Detail({ a, concepts, onRead, onRetry }) {
    const left = a.target - a.score, alone = a.history.length < 2, reason = (a.history[0] || {}).reason;
    const read = concepts ? conceptsFor(a, concepts) : TOPICS[a.id] ? null : [];
    return (
      <div className="radar-detail">
        <p>
          {a.level}, {left > 0 ? `à ${fmt.plural(left, "point")} de la cible` : "cible atteinte"}.
          {a.delta_30d ? ` ${fmt.signed(a.delta_30d)} en 30 jours.` : ""}
          {alone && a.apart && longDay(a.rated) ? ` Noté le ${longDay(a.rated)}${reason ? ", " + reason : ""}.` : ""}
        </p>
        {[["Forces", a.strengths], ["Lacunes", a.gaps], ["Objectif", a.goals]].map(([title, text]) => (text ? <div key={title}><h3>{title}</h3><p>{text}</p></div> : null))}
        {alone ? null : (
          <div>
            <h3>Historique</h3>
            <Lines items={a.history.map((h, i) => ({ key: i, label: [longDay(h.date), h.reason].filter(Boolean).join(", "), value: h.score }))} />
          </div>
        )}
        {read && !read.length ? null : (
          <div>
            <h3>À lire dans le wiki</h3>
            {concepts === false ? <p className="radar-lost">Le wiki n'a pas pu être lu. <Btn size="sm" icon="refresh" onClick={onRetry}>Réessayer</Btn></p> : <ul className="radar-read">{(read || []).map((c) => <li key={c.slug}><Btn size="sm" onClick={() => onRead(c.slug)}>{split(c.name).short}</Btn><span>{brief(c.summary_beginner, c.name)}</span></li>)}</ul>}
          </div>
        )}
      </div>
    );
  }

  // `aim` : la cible, écrite une fois, sur la première ligne.
  function Axis({ a, open, aim, concepts, onToggle, onRead, onRetry }) {
    return (
      <li>
        <details className="radar-axis" open={open} data-axis={a.id}>
          <summary style={{ "--target": a.target + "%" }} onClick={(e) => { e.preventDefault(); onToggle(a.id); }}>
            <span className="radar-name">{a.label}</span>
            {aim ? <small className="radar-aim" aria-hidden="true">{aim}</small> : null}
            <span className="radar-gauge"><Meter value={a.score} max={100} label={`${a.score} sur cent, cible ${a.target}`} /></span>
            <b className="radar-value" aria-hidden="true">{a.score}</b>
            <Icon name="chevron_down" size={18} className="u-fold-mark" />
          </summary>
          {open ? <Detail a={a} concepts={concepts} onRead={onRead} onRetry={onRetry} /> : null}
        </details>
      </li>
    );
  }

  // ── L'onglet ──────────────────────────────────────────────────────────
  const rowOf = (id) => document.querySelector(`.radar-axis[data-axis="${CSS.escape(id)}"]`);
  const heightOf = (id) => rowOf(id).getBoundingClientRect().top;

  function PanelRadar({ onNavigate }) {
    const built = window.APPRENTISSAGE_DATA.radar, raw = window.__COCKPIT_RAW.radarRows;
    const { axes, mean } = useMemo(() => readAxes(built, raw), [built, raw]);
    const rows = useMemo(() => [...axes].sort((a, b) => a.score - b.score), [axes]);
    // null : tout est refermé. Tant que rien n'est choisi, le plus bas est
    // ouvert : c'est là qu'il y a le plus à faire.
    const [choice, setChoice] = useKept("radar.open");
    const open = choice === null || rows.some((a) => a.id === choice) ? choice : rows.length ? rows[0].id : null;
    const [concepts, setConcepts] = useState(null), [tries, setTries] = useState(0);
    const after = useRef(null);   // à faire une fois l'axe ouvert ou refermé

    const choose = (id, then) => { after.current = then; setChoice(id); };
    // Ouvrir un axe referme l'autre : la ligne touchée reste sous le doigt.
    const toggle = (id) => { const top = heightOf(id); choose(id === open ? null : id, () => { scroller().scrollTop += heightOf(id) - top; }); };
    // Choisi sur le cadran, l'axe est plus bas sur le téléphone : on y va.
    const bring = (id) => rowOf(id).scrollIntoView({ block: "nearest", behavior: glide() });
    const pick = (id) => { if (id === open) bring(id); else choose(id, () => bring(id)); };
    const read = (slug) => onNavigate("wiki", "lien", { wikiSlug: slug });
    useLayoutEffect(() => { const run = after.current; after.current = null; if (run) run(); }, [open]);

    // Le wiki en bref, lu au démarrage ; relu ici si cette lecture a échoué.
    useEffect(() => {
      let gone = false;
      window.cockpitDataLoader.T2.wiki_terms().catch(() => false).then((list) => { if (!gone) setConcepts(list); });
      return () => { gone = true; };
    }, [tries]);

    if (!axes.length) {
      return (
        <Page className="radar">
          <Band>
            <Head title="Radar compétences" meta="Aucun axe noté pour l'instant" />
            <Empty icon="radar" title="Le radar se dessine à la première note" />
          </Band>
        </Page>
      );
    }

    // Des cibles différentes n'ont plus de chiffre commun : leur trait suffit.
    const targets = [...new Set(axes.map((a) => a.target))], common = targets.length === 1 ? ` ${targets[0]}` : "";
    return (
      <Page className="radar is-split">
        <Band>
          <Head title="Radar compétences" meta={news(axes)} />
          {/* Il faut trois axes pour dessiner une forme. */}
          {axes.length > 2 ? (
            <Glass label="Cadran" className="radar-glass">
              <p className="radar-mean">Moyenne <b>{fmt.n(mean)}</b></p>
              <Dial axes={axes} open={open} onPick={pick} />
              <Legend className="radar-legend" items={[{ key: "now", label: "Niveau", series: "serie-1" }, { key: "target", label: `Cible${common}` }]} />
            </Glass>
          ) : null}
        </Band>
        <Band on="paper">
          <Section title="Du plus bas au plus haut">
            <ul className="radar-axes">
              {rows.map((a, i) => <Axis key={a.id} a={a} open={a.id === open} aim={i || !common ? null : `cible${common}`} concepts={concepts} onToggle={toggle} onRead={read} onRetry={() => { setConcepts(null); setTries((n) => n + 1); }} />)}
            </ul>
          </Section>
        </Band>
      </Page>
    );
  }

  window.PanelRadar = PanelRadar;
})();
