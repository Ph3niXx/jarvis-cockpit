// cockpit/home.jsx
// Brief du jour, l'écran d'atterrissage. Il répond à trois questions, dans cet
// ordre : qu'est-ce qui attend un geste, qu'est-ce qui change, que faire ce soir.
//
// Quatre bandes, dont la place dépend de l'écran (cockpit/styles-brief.css) :
// - gestes (tôle) : les voyants allumés, le dernier épisode, les sources en panne ;
// - fiche (papier) : ce qui change pour toi, la synthèse, la sélection ;
// - soir (tôle) : quoi regarder, les prochaines sorties ;
// - fond (tôle) : signaux de la semaine, miroir de la veille.
//
// Toute formulation temporelle (« d'hier », « cette semaine », une heure) vient
// de la donnée (cockpit/lib/data-loader.js), jamais d'une chaîne écrite ici.
// La chaîne, les jobs et la soirée se chargent après le montage (Shell.useToday).
(function () {
  const { useState, useEffect, useMemo, useRef, useId } = React;
  const {
    cx, fmt, track, toast, useStored, useKept, useRoom, useRead, useVotes, Page, Band, Glass, Head, Section, Btn, Ext, Vote, Opening, Lamp, Lamps, Lines, Notice, Empty, Meter, More, Poster, safeProse,
  } = window.UI;
  const Icon = window.Icon;
  const { capital, prose, tie } = fmt;

  // ── Lecture audio ─────────────────────────────────────────────────────
  // Points puis synthèse, par la voix française de l'appareil (Web Speech).
  function useSpeech(text) {
    const [speaking, setSpeaking] = useState(false);
    const available = !!text && "speechSynthesis" in window;
    const stop = () => { if ("speechSynthesis" in window) window.speechSynthesis.cancel(); setSpeaking(false); };
    useEffect(() => stop, []);
    const start = () => {
      const synth = window.speechSynthesis;
      synth.cancel();
      const u = new SpeechSynthesisUtterance(text);
      u.lang = "fr-FR";
      u.rate = 1.02;
      const fr = synth.getVoices().find((v) => /^fr/i.test(v.lang));
      if (fr) u.voice = fr;
      u.onend = u.onerror = () => setSpeaking(false);
      synth.speak(u);
      setSpeaking(true);
    };
    const minutes = Math.max(1, Math.round((text || "").split(/\s+/).length / 150));
    return { available, speaking, minutes, toggle: speaking ? stop : start };
  }

  // ── Gestes du jour ────────────────────────────────────────────────────
  // Le nombre de lignes du dernier passage réserve la place : rien ne saute
  // quand la chaîne et les jobs répondent.
  function BriefGestures({ today, onOpen }) {
    const [known, setKnown] = useStored("brief-gestures", 4);
    const list = today.gestures;
    useEffect(() => { if (today.ready) setKnown(list.length); }, [today.ready, list.length]);
    if (!today.ready) {
      return <ul className="brief-gestures" aria-busy="true">{Array.from({ length: Math.max(1, known) }, (_, i) => <li key={i} className="brief-gesture is-waiting"><Lamp value=" " unit=" " /><span className="brief-gesture-text"><span /><span /></span></li>)}</ul>;
    }
    // « Rien » ne se dit que si la chaîne et les jobs ont vraiment répondu.
    const blind = (today.failed || []).some((k) => k === "channel" || k === "jobs");
    if (!list.length) {
      const queue = today.channel && today.channel.queue;
      return <p className="brief-gestures brief-calm">{blind ? "La chaîne ou les offres n'ont pas répondu\u00a0: impossible de dire si quelque chose t'attend." : `${queue ? `Épisodes programmés jusqu'à ${queue.ep}, ${queue.when}.` : "Rien à publier."} Aucune offre à trancher.`}</p>;
    }
    return (
      <ul className="brief-gestures">
        {list.map((g) => (
          <li key={g.id}>
            <button type="button" className="brief-gesture" onClick={() => onOpen(g.target === "jobs" ? "jobs" : "channel", g.target, g.id)}>
              <Lamp tone={g.tone} value={fmt.n(g.value)} unit={g.unit} />
              <span className="brief-gesture-text"><strong>{g.title}</strong><span>{g.detail}</span></span>
            </button>
          </li>
        ))}
      </ul>
    );
  }

  // Le dernier épisode publié depuis au moins 12 h, réseau par réseau, jugé
  // comme dans l'onglet Chaîne. Au Duo fermé, une ligne au lieu de trois cases :
  // la première nouvelle remonte à l'écran.
  function BriefEpisode({ episode, onOpen }) {
    return (
      <div className="brief-dial">
        <button type="button" className="brief-dial-head" onClick={onOpen}>
          <strong>{episode.label} {episode.subject || episode.title}</strong><span>{episode.judged ? `${fmt.dayShort(episode.at)}, vues à J+1` : `publié ${episode.when}`}</span>
        </button>
        <Lamps cols={episode.nets.length}>
          {episode.nets.map((n) => <Lamp key={n.id} label={n.label} tone={n.tone || undefined} note={n.note}
            value={typeof n.value === "number" ? fmt.n(n.value) : n.value} />)}
        </Lamps>
        <p className="brief-dial-line">{episode.nets.map((n, i) => (
          <React.Fragment key={n.id}>{i ? ", " : ""}<span className={n.tone ? "is-" + n.tone : undefined}>{tie([n.label, typeof n.value === "number" ? fmt.n(n.value) : n.value ? n.value.toLowerCase() : "non relevé"].join(" "))}</span></React.Fragment>
        ))}</p>
      </div>
    );
  }

  // Sources en panne : les récentes nommées, les anciennes comptées. Rien ici
  // ne se masque (une alarme qu'on fait taire est une alarme qu'on oublie).
  // Sur un écran étroit, une ligne de texte remplace les cases : la fiche
  // remonte d'autant.
  function BriefSources({ health, onNavigate }) {
    const sv = window.santeView, bv = window.briefView;
    const open = () => onNavigate("sante");
    if (health.checkStale) {
      return (
        <div className="brief-dial">
          <button type="button" className="brief-dial-head" onClick={open}><strong>Surveillance à l'arrêt</strong><span>depuis le {fmt.dayShort(health.lastCheck)}</span></button>
        </div>
      );
    }
    if (!health.hits.length) return null;
    const now = Date.now();
    const shown = health.recent.slice(0, 5);
    const rest = health.hits.length - shown.length;
    const named = (rows) => rows.map((row) => tie([bv.nameOf(row), sv.fmtAge(row, now)].filter(Boolean).join(" "))).join(", ");
    return (
      <div className="brief-dial brief-sources">
        <button type="button" className="brief-dial-head" onClick={open}>
          <strong>{shown.length ? "Sources en panne" : "Sources à l'arrêt"}</strong>
          {shown.length ? (rest > 0 ? <span>et {fmt.plural(rest, "plus ancienne", "plus anciennes")}</span> : null) : <span className="brief-sources-count">{fmt.n(rest)} depuis plus d'une semaine</span>}
        </button>
        {shown.length ? (
          <React.Fragment>
            <p className="brief-sources-text">{named(shown)}</p>
            <Lamps>
              {shown.map((row) => (
                <Lamp key={row.pipeline_id} label={bv.nameOf(row)} tone="lost" value={sv.fmtAge(row, now)} note={row.status === "failing" ? "en échec" : "tourne à vide"} />
              ))}
            </Lamps>
          </React.Fragment>
        ) : <p className="brief-sources-names">{named(health.hits.slice(0, 6))}{rest > 6 ? ` et ${fmt.plural(rest - 6, "autre")}` : ""}</p>}
      </div>
    );
  }

  // ── La fiche : ce qui change ──────────────────────────────────────────
  // `unread` : la synthèse n'a pas pu être lue.
  function BriefSheet({ macro, stats, unread, onNavigate }) {
    const points = macro.points || [];
    const has = macro.brief_date !== null && macro.brief_date !== undefined;
    const text = has ? [...points.map((p) => (p.lead ? p.lead + ". " : "") + p.text), macro.body].filter(Boolean).join(" ") : "";
    const speech = useSpeech(text);
    if (unread) return <Section title="La synthèse n'a pas pu être lue"><Empty title="La base n'a pas répondu" action={<Btn onClick={() => onNavigate("updates")}>Parcourir les articles</Btn>}>Impossible de dire si celle du jour est arrivée.</Empty></Section>;
    if (!has) {
      return (
        <Section title="Pas encore de synthèse">
          <Empty action={<Btn onClick={() => onNavigate("updates")}>Parcourir les articles</Btn>}>{macro.body}</Empty>
        </Section>
      );
    }
    // L'heure de réception ; le jour, quand ce n'est pas aujourd'hui, est déjà dit.
    const at = /\d{1,2}[\s\u00a0]h[\s\u00a0]\d{2}$/.exec(stats.brief_received || "");
    const note = [macro.dateline, at && tie("reçu à " + at[0]), speech.available && tie(speech.minutes + " min d'écoute")].filter(Boolean).join(", ");
    return (
      <Section className="brief-news" title={points.length ? "Ce qui change pour toi" : "La synthèse"} note={macro.missed || (note ? capital(note) : null)}
        actions={speech.available ? (
          <Btn className="brief-listen" icon={speech.speaking ? "square" : "headphones"} aria-pressed={speech.speaking} title={speech.speaking ? "Arrêter la lecture" : "Écouter le brief"} onClick={speech.toggle}>
            {speech.speaking ? "Arrêter" : "Écouter"}
          </Btn>
        ) : null}>
        {points.length ? (
          <ul className="brief-points">
            {points.map((p, i) => <li key={i}>{p.lead ? <h3 className="u-h3">{p.lead}</h3> : null}{p.text ? <Opening text={p.text} head={p.head} /> : null}</li>)}
          </ul>
        ) : null}
        {macro.body && points.length ? <Section title="La synthèse" fold="closed" className="brief-synthesis"><p>{prose(macro.body)}</p></Section>
          : macro.body ? <p className="brief-body" data-wiki-terms="">{prose(macro.body)}</p> : null}
      </Section>
    );
  }

  // ── Sélection ─────────────────────────────────────────────────────────
  function BriefArticle({ item, read, vote, onRead, onVote }) {
    const url = window.cockpitNav.safeExternalUrl(item._url || item.url), about = useId();
    return (
      <li className={cx("brief-article", read && "is-read")}>
        <div className="brief-article-text">
          <Ext href={url} onClick={onRead} className="brief-article-link">
            <h3 id={about}>{item.title}</h3>
            <span className="u-note">{[item.source, item.published ? fmt.when(item.published) : null].filter(Boolean).join(", ")}</span>
          </Ext>
          {item.why ? <p className="brief-why">{item.why}</p> : null}
        </div>
        {item.picked ? <Vote vote={vote} onVote={onVote} about={about} /> : null}
      </li>
    );
  }

  // La sélection du jour. Tant qu'elle n'est pas écrite, les articles que la
  // synthèse résume ; celle d'avant reste dans Top du jour.
  function BriefSelection({ data, stats, onNavigate }) {
    const own = (data.brief_top || []).length > 0, top = own ? data.brief_top : data.top || [], failed = data.failed || [];
    const last = data.selection || { picked: top.some((t) => t.picked), label: "Sélection", note: null, age: null };
    const gone = failed.includes("daily_picks") ? "la sélection n'a pas pu être lue" : "pas de sélection récente";
    const selection = own ? { ...last, picked: true, label: "Les articles du brief", note: last.picked && last.note ? last.note.replace(/^celle/, "la sélection") : gone } : last;
    const [votes, vote] = useVotes(data);
    const [read, mark] = useRead();
    const [review, setReview] = useKept("brief.review", false), [undo, setUndo] = useState(null);
    const isRead = (t) => !!read[t._id];
    const done = top.length > 0 && (own || top.every((t) => t.picked)) && top.every(isRead);
    useEffect(() => { if (done) track("zero_state_shown", { pick_age_days: own || selection.age === undefined ? null : selection.age }); }, [done]);

    // « Annuler » prend la place du bouton : le même élément, qui garde le focus.
    const markAll = () => { const back = mark(top.map((t) => t._id)); setUndo(() => back); };
    const cancel = () => { undo(); setUndo(null); setReview(false); };
    const marked = undo && top.every(isRead) ? fmt.plural(top.length, "article marqué lu", "articles marqués lus") : "";
    const all = <React.Fragment>
      {marked || top.some((t) => !isRead(t)) ? <Btn kind="bare" size="sm" icon={marked ? "undo" : "check"} title={marked || undefined} onClick={marked ? cancel : markAll}>{marked ? "Annuler" : "Tout marquer lu"}</Btn> : null}
      <span className="u-sr" role="status">{marked}</span>
    </React.Fragment>;
    const left = ((window.__COCKPIT_RAW || {}).articlesToday || []).filter((a) => !read[a.id]).length;
    const browse = <React.Fragment>
      <Btn onClick={() => onNavigate("updates")}>{left > 1 ? `Parcourir les ${fmt.n(left)} articles non lus` : stats.articles_today ? "Parcourir les articles" : "Ouvrir la Veille IA"}</Btn>
      {own && last.picked ? <Btn kind="bare" onClick={() => onNavigate("top")}>{last.label}</Btn> : null}
    </React.Fragment>;

    if (!top.length && (failed.includes("daily_picks") || failed.includes("articles_today"))) {
      return <Section title="La sélection n'a pas pu être lue"><Empty title="La base n'a pas répondu" action={browse}>Impossible de dire ce qui est arrivé.</Empty></Section>;
    }
    if (!top.length) return <Section title="Aucun article depuis deux semaines"><Empty action={<Btn onClick={() => onNavigate("sante")}>Voir l'état des sources</Btn>} /></Section>;
    if (done && !review) {
      return (
        <Section title={`${capital(selection.label)} : tout est lu`} note={selection.note ? capital(selection.note) + "." : null} actions={all}>
          <div className="u-actions">{browse}<Btn kind="bare" onClick={() => setReview(true)}>Revoir la sélection</Btn></div>
        </Section>
      );
    }
    return (
      <Section title={selection.picked ? selection.label : "Derniers articles arrivés"}
        note={selection.picked ? (selection.note ? capital(selection.note) + "." : null) : capital(gone) + "."}
        actions={all}>
        <ul className="brief-articles">
          {top.map((t) => <BriefArticle key={t._id} item={t} read={isRead(t)} vote={votes[t._id]} onRead={() => mark(t._id)} onVote={(v, reason) => vote(t._id, t.pick_date, v, reason)} />)}
        </ul>
        <div className="u-actions">{browse}</div>
      </Section>
    );
  }

  // ── La soirée ─────────────────────────────────────────────────────────
  // Proposition de la Médiathèque, de 17 h à 2 h.
  const lengthOf = (p) => (p.runtime ? `, ${p.runtime} min` : "");
  // Le lien de l'épisode chez le diffuseur, cherché une fois la soirée proposée
  // (AniList, gardé 24 h avec ceux de la Médiathèque) ; en attendant, le dernier
  // connu. `wait` : pas encore su. Sans lien, c'est la fiche de la Médiathèque
  // qui s'ouvre.
  function useWatchLinks(picks) {
    const ids = window.anilist ? picks.map((p) => p.anilist).filter(Boolean).join(",") : "", [found, setFound] = useState(null);
    const known = useMemo(() => (ids ? window.anilist.knownStreaming(ids.split(",")) : {}), [ids]);
    useEffect(() => {
      if (!ids) return undefined;
      let off = false;
      const put = (map) => { if (!off) setFound((prev) => map || prev || {}); }, late = setTimeout(put, 4000);
      setFound(null);
      window.anilist.fetchStreamingInfo(ids.split(",")).then(put, () => put());
      return () => { off = true; clearTimeout(late); };
    }, [ids]);
    return (p) => {
      const media = p.anilist && ((found || {})[p.anilist] || known[p.anilist]);
      return media ? window.anilist.pickStreamingLink(media, p.watched + 1) : p.anilist && ids && !found ? { wait: true } : null;
    };
  }
  // Un lien suivi attend sur l'appareil (« mdt.watching », partagé avec la
  // Médiathèque). De retour entre un quart d'heure et six heures plus tard, on
  // demande une fois si c'est vu ; « Le noter » ouvre la fiche.
  const WATCHING = "mdt.watching", MINUTE = 60000;
  function useWatched(onNote) {
    const note = useRef(onNote);
    note.current = onNote;
    useEffect(() => {
      const ask = () => {
        let w = null;
        try { w = JSON.parse(localStorage.getItem(WATCHING) || "null"); } catch {}
        const away = w ? Date.now() - w.at : 0;
        if (document.hidden || !w || w.asked || away < 15 * MINUTE || away > 360 * MINUTE) return;
        const keep = (value) => { try { if (value) localStorage.setItem(WATCHING, JSON.stringify(value)); else localStorage.removeItem(WATCHING); } catch {} };
        keep({ ...w, asked: true });
        toast(`${w.title}\u00a0: ${w.movie ? "film vu" : `épisode ${w.ep} vu`}\u00a0?`, { duration: 20000, action: { label: "Le noter", onClick: () => { keep(null); note.current(w); } } });
      };
      ask();
      document.addEventListener("visibilitychange", ask);
      return () => document.removeEventListener("visibilitychange", ask);
    }, []);
    return (p) => { try { localStorage.setItem(WATCHING, JSON.stringify({ entry: p.entry, franchise: p.franchise, movie: p.movie, ep: p.watched + 1, title: p.title, at: Date.now() })); } catch {} };
  }
  function BriefTonight({ tonight, linkOf, onOpen, onWatch }) {
    const [first, ...others] = tonight.picks, link = linkOf(first), { word } = first;
    return (
      <Section title={tonight.headline} className="brief-tonight-card">
        <Glass as="div" className="brief-tonight">
          <div className="brief-film">
            <Poster src={first.cover} width={300} />
            <div className="brief-film-text">
              <h3 className="u-h2">{first.title}</h3>
              <p className="u-note">{first.step}{lengthOf(first)}</p>
              {first.total ? <Meter value={first.watched} max={first.total} label={`${fmt.plural(first.watched, "épisode vu", "épisodes vus")} sur ${first.total}`} /> : null}
              <div className="u-actions">
                {!link ? null : link.wait ? <Btn icon="play" disabled aria-busy>{word}</Btn> : (
                  <Ext href={link.url} className="u-btn is-quiet" aria-label={`${word} ${first.title} sur ${link.site} (nouvel onglet)`} onClick={() => onWatch(first)}>
                    <Icon name="play" size={18} /><span className="u-btn-text">{word}</span>
                  </Ext>
                )}
                <Btn kind={link ? "bare" : "quiet"} onClick={() => onOpen(first)}>Voir la fiche</Btn>
              </div>
            </div>
          </div>
          {others.length ? (
            <ul className="brief-others">
              {others.map((p) => <li key={p.role}><button type="button" onClick={() => onOpen(p)}><strong>{p.title}</strong><span>{p.step}{lengthOf(p)}</span></button></li>)}
            </ul>
          ) : null}
        </Glass>
      </Section>
    );
  }

  // Là où l'affiche ne tient pas au premier écran (Duo fermé, Duo ouvert en
  // paysage), la soirée est une ligne du panneau, comme un geste. Voyant
  // éteint : rien ne presse. La feuille de style choisit l'une ou l'autre.
  function BriefTonightLine({ tonight, linkOf, onOpen, onWatch }) {
    return (
      <ul className="brief-gestures brief-tonight-line" aria-label="Ce soir">
        {tonight.picks.slice(0, 2).map((p) => {
          const link = linkOf(p), go = link && !link.wait;
          const line = (
            <React.Fragment>
              <Lamp value={p.runtime || "?"} unit="min" />
              <span className="brief-gesture-text"><strong>{p.word} {p.title}</strong><span>{p.step}{go ? `, ${link.site}` : ""}</span></span>
            </React.Fragment>
          );
          return <li key={p.role}>{go ? <Ext href={link.url} className="brief-gesture" onClick={() => onWatch(p)}>{line}</Ext> : <button type="button" className="brief-gesture" onClick={() => onOpen(p)}>{line}</button>}</li>;
        })}
      </ul>
    );
  }

  // Une seule frise pour les épisodes, les films et les jeux, par date.
  function BriefAgenda({ agenda, onOpen }) {
    return (
      <Section title="Prochaines sorties">
        <ol className="brief-agenda">
          {agenda.items.map((it) => (
            <li key={it.key}>
              <button type="button" onClick={() => onOpen(it.target, it.franchise)} aria-label={`${it.title}, ${it.detail}, ${it.date_label}, ${it.label}`}>
                <Poster src={it.cover} width={96} />
                <strong className="brief-agenda-title">{it.title}</strong>
                <span className="brief-agenda-date">{it.days <= 1 ? capital(it.label) : it.days > 7 ? it.date_label.replace(/^\S+\s/, "") : it.date_label}</span>
                <span className="brief-agenda-detail">{it.detail}</span>
              </button>
            </li>
          ))}
        </ol>
      </Section>
    );
  }

  // ── Fond : signaux et miroir ──────────────────────────────────────────
  // Le même calcul que l'onglet (lib/signals-view.js) : quatre semaines pleines
  // contre les quatre d'avant, jamais une semaine entamée.
  function BriefSignals({ health, unread, onNavigate }) {
    const V = window.signalsView, lens = V.readSignals(window.SIGNALS_DATA, { health }), rising = lens.rising.slice(0, 5);
    const state = () => V.headline(lens).replace(/\.?$/, ".");
    const open = (term) => { try { localStorage.setItem("signals-focus-name", term.name); } catch {} onNavigate("signals"); };
    return (
      <Section title={rising.length && rising.every((t) => t.again) ? "Ce qui remonte" : "Ce qui monte"} note={!rising.length ? null : lens.stale ? state() : "Mentions en 4 semaines, par rapport aux 4 d'avant."}>
        {rising.length ? (
          <Lines items={rising.map((t) => ({ key: t.id, label: t.short, value: t.trend === "new" ? "nouveau" : `de ${fmt.n(t.before)} à ${fmt.n(t.now)}`, title: t.name, onClick: () => open(t) }))} />
        ) : <p className="u-note">{unread ? "Les signaux n'ont pas pu être lus." : lens.terms.length ? state() : "Aucun terme relevé pour l'instant."}</p>}
      </Section>
    );
  }

  // Le miroir est du HTML écrit par une routine distante : filtré par le kit. Sa
  // première phrase, puis ce qui la suit : dépliée, la suite ne la répète pas.
  function mirrorParts(html) {
    const box = new DOMParser().parseFromString(safeProse(html), "text/html").body;
    const first = box.querySelector("p, li") || box, head = window.articleView.opening(first.textContent.trim());
    const texts = box.ownerDocument.createTreeWalker(first, NodeFilter.SHOW_TEXT);
    let left = first.textContent.indexOf(head) + head.length;
    while (left > 0 && texts.nextNode()) { const cut = texts.currentNode.data.slice(left); left -= texts.currentNode.data.length; texts.currentNode.data = cut; }
    if (first !== box && !first.textContent.trim()) first.remove();
    return { head, rest: box.textContent.trim() ? box.innerHTML : null };
  }
  function BriefMirror({ mirror, onOpen }) {
    const { head, rest } = useMemo(() => mirrorParts(mirror.html), [mirror.html]);
    // Son bouton mène ailleurs : au retour, la suite est encore dépliée.
    const [told, setTold] = useKept("brief.mirror", false);
    return (
      <Section title={mirror.label} className="brief-mirror">
        <p>{head}</p>
        {rest ? (
          <More summary="Lire la suite" open={told} onToggle={(e) => setTold(e.currentTarget.open)}>
            <div className="u-prose" dangerouslySetInnerHTML={{ __html: rest }} />
            <div className="u-actions"><Btn size="sm" onClick={onOpen}>Ouvrir le Miroir du soir</Btn></div>
          </More>
        ) : null}
      </Section>
    );
  }

  // ── L'onglet ──────────────────────────────────────────────────────────
  function Home({ data, onNavigate }) {
    const macro = data.macro || {}, stats = data.stats || {};
    const today = window.Shell.useToday(data);
    // `focus` : ce que l'onglet ouvrira ; il le lit une fois, à son montage.
    const open = (card, target, focus) => {
      track("pilot_card_opened", { card, target });
      try { if (focus) localStorage.setItem(target + "-focus", focus); } catch {}
      onNavigate(target);
    };
    const evening = today.tonight || today.agenda, eveningRead = today.tonight !== undefined && today.agenda !== undefined;
    const episode = today.channel && today.channel.episode;
    const linkOf = useWatchLinks(today.tonight ? today.tonight.picks : []);
    const toFiche = (p) => open("tonight", "mediatheque", p.franchise), follow = useWatched(toFiche);
    const watch = (p) => { track("pilot_card_opened", { card: "tonight", target: "lecture" }); follow(p); };
    // La place des cadrans, gardée comme celle des gestes, écran par écran : la
    // fiche ne descend pas quand ils arrivent.
    const dials = useRef(null), level = useRoom(), [rooms, setRooms] = useStored("brief-dials", {});
    const settled = today.ready && eveningRead, shown = !settled || episode || today.tonight || today.health.hits.length || today.health.checkStale;
    useEffect(() => { if (settled) setRooms((all) => ({ ...all, [level]: dials.current ? dials.current.offsetHeight : 0 })); }, [settled, level, !today.tonight]);
    const alone = eveningRead && !evening;
    return (
      <Page className={cx("brief", alone && "has-no-evening", (level === 2 || (level > 2 && alone)) && "has-paper-edge")}>
        <Band className="brief-now">
          <Head title={capital(fmt.day(new Date()))} meta={today.ready ? window.briefView.headline(today.gestures, today.health.checkStale ? 0 : today.health.recent.length, today.missing, today.blind, today.health.old.length, macro.missed || (data.selection || {}).missed) : "Chargement"} />
          {today.missing.length ? (
            <Notice tone="warn" title="Lecture incomplète" actions={<Btn size="sm" icon="refresh" onClick={() => window.location.reload()}>Réessayer</Btn>}>
              Il manque {window.briefView.listOf(today.missing)}.
            </Notice>
          ) : null}
          <Glass label="Ce qui demande un geste" className="brief-panel">
            <BriefGestures today={today} onOpen={open} />
            {shown ? (
              <div ref={dials} className="brief-dials" style={settled ? undefined : { minBlockSize: rooms[level] || 0 }}>
                {episode ? <BriefEpisode episode={episode} onOpen={() => open("channel", "creator", "ep-" + episode.slug)} /> : null}
                {today.tonight ? <BriefTonightLine tonight={today.tonight} linkOf={linkOf} onOpen={toFiche} onWatch={watch} /> : null}
                <BriefSources health={today.health} onNavigate={onNavigate} />
              </div>
            ) : null}
          </Glass>
        </Band>
        <Band on="paper" className="brief-read">
          <BriefSheet macro={macro} stats={stats} unread={(data.failed || []).includes("daily_brief")} onNavigate={onNavigate} />
          <BriefSelection data={data} stats={stats} onNavigate={onNavigate} />
        </Band>
        {evening ? (
          <Band className="brief-evening">
            {today.tonight ? <BriefTonight tonight={today.tonight} linkOf={linkOf} onOpen={toFiche} onWatch={watch} /> : null}
            {today.agenda ? <BriefAgenda agenda={today.agenda} onOpen={(target, focus) => open("agenda", target, focus)} /> : null}
          </Band>
        ) : null}
        <Band className="brief-more">
          <BriefSignals health={data.pipeline_health} unread={(data.failed || []).includes("signals")} onNavigate={onNavigate} />
          {today.mirror ? <BriefMirror mirror={today.mirror} onOpen={() => open("mirror", "evening")} /> : null}
        </Band>
      </Page>
    );
  }

  window.Home = Home;
})();
