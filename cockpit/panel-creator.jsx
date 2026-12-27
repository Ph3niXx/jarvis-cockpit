// cockpit/panel-creator.jsx
// Onglet Chaîne (« Once Upon a Nerd ») : où en est la chaîne, et que faire.
//
// Deux bandes (cockpit/styles-creator.css) :
// - les instruments (tôle et verre) : voyants, enregistreur des vues par jour,
//   dernier épisode face à la médiane, verdict à J+1 ;
// - la fiche (papier) : à republier, programmation, épisodes et courbes,
//   chiffres par réseau, franchises, idées.
//
// Données : window.CREATOR_DATA (tables creator_*), rempli par
// loadPanel("creator") et alimenté par pipelines/creator_sync.py (Buffer et
// compteurs publics). Toute la logique (verdicts, voyants, courbes, franchises,
// idées, prompt) vit dans cockpit/lib/creator-view.js, testée sous node. Ici,
// l'affichage et l'état partagé de la collecte.
(function () {
  const { useState, useEffect, useRef, useMemo } = React;
  const {
    cx, fmt, clip, track, glide, useKept, useWidth, useRoom, useAway, Page, Band, Glass, Head, Section, Btn, Rest, Ext, Seg, Chip, Chips, Lamp, Lamps, Stats, Stat, Facts, Lines, Bars, Legend, Tip, Empty, More, Sheet,
  } = window.UI;
  const Icon = window.Icon;
  const V = window.creatorView;

  const NONE = fmt.none;
  const NB = "\u00a0";
  const views = (n) => V.plural(n, "vue", "vues");
  // Sur un axe, 27 256 s'écrit 27,3 k ; ailleurs, en entier jusqu'à 99 999 (V.big).
  const tick = (n) => (n >= 10000 ? V.cf.format(n) : fmt.n(n));
  const plus = (n) => (n > 0 ? "+" + V.big(n) : "0");
  const share = (r) => (r === null || r === undefined ? NONE : fmt.pct(r));
  const known = (v) => (v === null || v === undefined ? NONE : V.big(v));
  const eng = (a) => (a.eng === null ? NONE : V.pf1.format(a.eng));
  const hue = (id) => ({ "--c": `var(--${id})` });
  // « en 44 h », « en 5 jours » : l'âge d'un épisode au moment du relevé.
  const inAge = (d) => (d < 2 ? `en ${Math.max(1, Math.round(d * 24))}${NB}h` : `en ${Math.floor(d)}${NB}jours`);
  const nth = (n) => (n === 1 ? "1er" : n + "e");
  const rankText = (r) => `${nth(r.rank)} sur ${fmt.n(r.of)}`;
  // Un seul point final, même après « déc. » ou un message de Buffer.
  const stop = (s) => String(s).replace(/\.*$/, ".");
  // « 14 déc. », « 7 posts » : un nombre et son mot ne se séparent pas en fin de ligne.
  const tied = (s) => s.replace(/(\d|er) (?=\p{L})/gu, `$1${NB}`);
  const byDate = (a, b) => V.pubTime(b) - V.pubTime(a);
  // Un post parti que personne n'a encore relevé n'a pas « 0 vue » : on ne sait pas.
  const isRead = (ep) => V.NETWORKS.some((n) => V.lastReading(V.slot(ep, n.id)));

  // Mène à une section de la fiche et y pose le focus.
  function goTo(id) {
    const el = document.getElementById(id);
    if (!el) return;
    el.scrollIntoView({ block: "start", behavior: glide() });
    el.focus({ preventScroll: true });
  }

  // Réseau choisi pour le tableau et les courbes, gardé sur l'appareil.
  const NET_KEY = "cockpit-creator-net";
  const NET_CHOICES = [{ value: "all", label: "Tous" }, ...V.NETWORKS.map((n) => ({ value: n.id, label: n.label }))];
  function readNet() {
    try {
      const v = localStorage.getItem(NET_KEY);
      return v && V.NET[v] ? v : "all";
    } catch { return "all"; }
  }

  // ── État partagé au niveau du module ──────────────────────────────────
  // Il survit au démontage de l'onglet (changement d'onglet, remontage quand
  // les données arrivent) : une collecte lancée continue, son résultat attend le
  // retour, et les idées d'épisodes ne sont pas rechargées à chaque visite.
  const bus = {
    state: { refresh: { phase: "idle" }, probe: { phase: "idle" }, auto: null, ideas: { phase: "idle" }, tick: 0 },
    listeners: new Set(),
  };
  function crSet(patch) {
    bus.state = { ...bus.state, ...patch };
    bus.listeners.forEach((fn) => fn(bus.state));
  }
  function useBus() {
    const [s, setS] = useState(bus.state);
    useEffect(() => {
      bus.listeners.add(setS);
      setS(bus.state);
      return () => { bus.listeners.delete(setS); };
    }, []);
    return s;
  }

  // Rafraîchir (ADR-56). Relire la base ne suffit pas : elle ne bouge qu'au
  // passage de la collecte. Le bouton la relance donc par l'Edge Function
  // creator-refresh, puis guette creator_posts.updated_at, que chaque passage
  // réécrit, jusqu'à ce qu'il dépasse l'heure du lancement, et recharge alors
  // les tables. La même voie sert à la collecte lancée à l'ouverture.
  const POLL_MS = 15000;
  const POLL_MAX_MS = 6 * 60000;     // file d'attente et collecte : 1 à 2 min d'habitude
  const CALL_MAX_MS = 30000;         // l'appel de relance lui-même
  const SETTLE_MS = 2 * 60000;       // des posts d'une collecte à ses compteurs publics : une minute au plus d'habitude
  const LAUNCH_KEY = "cockpit-creator-last-launch";   // heure du dernier lancement depuis ce navigateur
  const OPEN_GAP_MS = 2 * 60000;     // une sonde par ouverture, pas une par remontage de l'onglet
  let launchMem = null;              // repli quand le stockage local est indisponible
  let openAt = 0;

  function lastLaunch() {
    try {
      const v = Number(localStorage.getItem(LAUNCH_KEY));
      if (v > 0) return v;
    } catch { /* navigation privée */ }
    return launchMem;
  }
  function markLaunch(t) {
    launchMem = t;
    try { localStorage.setItem(LAUNCH_KEY, String(t)); } catch { /* navigation privée */ }
  }
  // La dernière heure écrite dans une table : une requête d'une ligne.
  async function newest(table, column) {
    const rows = await window.sb.query(table, `select=${column}&order=${column}.desc&limit=1`);
    return rows.length ? Date.parse(rows[0][column]) : 0;
  }
  const lastCollect = () => newest("creator_posts", "updated_at");
  // La collecte écrit les posts, lit les pages publiques une à une, puis écrit leurs
  // compteurs, sous la même heure. On les attend avant de recharger, deux minutes après
  // `from` au plus : ces pages peuvent toutes rester muettes.
  async function settle(last, from) {
    for (let seen = 0; seen < last && Date.now() < from + SETTLE_MS;) {
      seen = await newest("creator_public_readings", "read_at").catch(() => 0);
      await new Promise((res) => setTimeout(res, 5000));   // les abonnés s'écrivent quelques secondes après
    }
  }
  // Vide le cache des tables creator_ et recharge l'onglet ; les composants
  // montés se redessinent par le bus.
  async function reload() {
    const dl = window.cockpitDataLoader;
    dl.invalidateCache("creator_");
    await dl.loadPanel("creator");
    crSet({ tick: bus.state.tick + 1 });
  }

  // Pourquoi la relance n'est pas partie. La fonction recopie le refus de GitHub (« github 401 »).
  function whyNot(e) {
    const github = Number((/^github (\d+)/.exec(e.message) || [])[1]);
    if (e instanceof TypeError) return "pas de réseau. Réessaie.";
    if (e.name === "TimeoutError") return "pas de réponse en 30 s. Réessaie.";
    if (github === 429 || github >= 500) return "GitHub ne répond pas. Réessaie dans un moment.";
    if (github) return "GitHub refuse le jeton de relance, il est à renouveler. Les relevés planifiés continuent.";
    if (e.status === 401 || e.status === 403) return "ta session a expiré. Recharge la page.";
    return "la demande a été refusée.";
  }

  async function crRunRefresh(opts) {
    const o = opts || {};
    if (bus.state.refresh.phase === "running") return;
    const started = Date.now(), auto = !!o.auto, due = o.due || [];
    const before = lastLaunch();
    markLaunch(started);
    crSet({ refresh: { phase: "running", auto, due, startedAt: started } });
    track(auto ? "creator_auto_refresh" : "creator_refresh", { age_min: o.ageMin == null ? null : o.ageMin, due: due.length });
    const fail = (text) => crSet({ refresh: { phase: "error", auto, text } });
    let since;
    try {
      // Sans limite, un appel resté muet laisserait « Collecte en cours » jusqu'à la page suivante.
      let timer;
      const { r, body } = await Promise.race([
        window.sb.fetch(window.SUPABASE_URL + "/functions/v1/creator-refresh", { method: "POST" })
          .then(async (r) => ({ r, body: await r.json().catch(() => ({})) })),
        new Promise((_, no) => { timer = setTimeout(() => no(Object.assign(new Error("30 s sans réponse"), { name: "TimeoutError" })), CALL_MAX_MS); }),
      ]).finally(() => clearTimeout(timer));
      if (!r.ok) throw Object.assign(new Error(body.error || String(r.status)), { status: r.status });
      since = Date.parse(body.dispatched_at) || started;
    } catch (e) {
      console.warn("[creator] relevé", e);
      // Rien n'est parti : la relance automatique n'a pas à attendre une demi-heure.
      if (e.status || e instanceof TypeError) markLaunch(before);
      fail(`Le relevé n'a pas pu partir\u00a0: ${whyNot(e)}`);
      return;
    }
    while (Date.now() - started < POLL_MAX_MS) {
      await new Promise((res) => setTimeout(res, POLL_MS));
      let last = 0;
      try { last = await lastCollect(); } catch { continue; }   // une sonde ratée n'arrête pas l'attente
      if (last > since) {
        try { await settle(last, Date.now()); await reload(); } catch { fail("Relevé fait, mais les chiffres n'ont pas pu être relus. Recharge la page."); return; }
        const seen = Date.now();
        crSet({ refresh: { phase: "done", auto, seen }, auto: null });
        setTimeout(() => { if (bus.state.refresh.seen === seen) crSet({ refresh: { phase: "idle" } }); }, 20000);
        return;
      }
    }
    fail("Le relevé demandé n'est pas arrivé en 6 min. Réessaie dans un moment.");
  }

  // À l'ouverture : une sonde légère (dernière collecte en base). Plus récente
  // que les chiffres en mémoire, ou lus avant qu'elle ait fini d'écrire, elle fait
  // recharger l'onglet. Puis, si un post est devenu dû depuis cette collecte, la
  // collecte repart seule (au plus une fois toutes les 30 min depuis ce navigateur).
  async function crOnOpen() {
    if (!window.sb || !window.SUPABASE_URL) return;
    const t0 = Date.now();
    if (t0 - openAt < OPEN_GAP_MS || bus.state.refresh.phase === "running") return;
    openAt = t0;
    let last;
    try { last = await lastCollect(); } catch { return; }   // sonde muette : on garde ce qu'on a
    const { updatedAt, liveAt } = V.freshness(window.CREATOR_DATA || {}), partial = t0 - last < SETTLE_MS && !(Date.parse(liveAt) >= last);
    if (partial || last > (Date.parse(updatedAt) || 0) + 1000) {
      crSet({ probe: { phase: "reloading" } });
      try { await settle(last, Math.min(last, t0)); await reload(); } catch { crSet({ probe: { phase: "idle" } }); return; }
      const seen = Date.now();
      // Le relevé qu'on n'attendait plus est arrivé : la ligne rouge n'a plus d'objet.
      crSet({ probe: { phase: "reloaded", seen }, ...(bus.state.refresh.phase === "error" ? { refresh: { phase: "idle" } } : {}) });
      setTimeout(() => { if (bus.state.probe.seen === seen) crSet({ probe: { phase: "idle" } }); }, 20000);
    }
    if (bus.state.refresh.phase === "running") return;
    const now = Date.now();
    const plan = V.autoRefresh(V.build(window.CREATOR_DATA || {}), last, now, lastLaunch());
    crSet({ auto: plan });
    if (plan.go) crRunRefresh({ auto: true, due: plan.due, ageMin: Math.round((now - last) / 60000) });
  }

  // Clic sur Rafraîchir.
  function refreshNow() {
    const raw = window.CREATOR_DATA || {};
    const last = Date.parse(V.freshness(raw).updatedAt) || 0, now = Date.now();
    crRunRefresh({ auto: false, due: V.dueSince(V.build(raw), last, now), ageMin: last ? Math.round((now - last) / 60000) : null });
  }

  // Ce que la collecte a à dire, en une ligne ; rien la plupart du temps.
  // → { stamp, long, bad } : la ligne du titre, à gauche de Rafraîchir ; la même chose en
  // entier pour un lecteur d'écran ; un refus, seul à prendre une ligne sous l'en-tête.
  // `still` : jours sans relevé. Dès le premier, l'en-tête dit déjà que les chiffres sont figés.
  function statusOf(s, at, still) {
    const rf = s.refresh, pr = s.probe;
    const epsOf = (list) => [...new Map(list.map((d) => [d.ep.slug, d.ep])).values()];
    // L'heure prévue est passée ; seul le relevé suivant dira si le post est parti.
    const out = (list) => {
      const eps = epsOf(list), nets = [...new Set(list.map((d) => V.NET[d.net].label))];
      return eps.length === 1 ? `${V.label(eps[0])} a dû sortir sur ${V.andList(nets)}` : `${V.labels(eps)} ont dû sortir`;
    };
    if (rf.phase === "running") return { stamp: `Collecte en cours, 1${NB}à${NB}2${NB}min`, long: `${rf.auto && rf.due.length ? `${out(rf.due)}. Nouvelle collecte` : "Collecte"} en cours, 1 à 2${NB}min.` };
    if (rf.phase === "error") return { stamp: at, bad: rf.text };
    if (pr.phase === "reloading") return { stamp: "Chargement", long: "Un relevé plus récent est arrivé, chargement." };
    if (pr.phase === "reloaded" || rf.phase === "done") return { stamp: "À jour", long: "Chiffres à jour." };
    if (!still && s.auto && s.auto.reason === "recent" && s.auto.due.length) {
      const eps = epsOf(s.auto.due);
      return { stamp: `${at}, ${V.labels(eps).replace(/ /g, NB)}${NB}attendu${eps.length > 1 ? "s" : ""} depuis`, long: `${out(s.auto.due)} depuis le dernier relevé. Rafraîchis pour voir les premiers chiffres.` };
    }
    return { stamp: at };
  }

  // ── Copier le prompt ──────────────────────────────────────────────────
  // Tout l'état de l'onglet en Markdown, verdicts, alertes et franchises compris
  // (creatorView.prompt), plus les licences citées dans l'actualité quand elles
  // sont chargées, à coller dans Claude.
  function CrCopyPrompt() {
    const [st, setSt] = useState(null);
    const run = async () => {
      try {
        const ideas = ideasMemo.list || [];
        const text = V.prompt(window.CREATOR_DATA || {}, Date.now()) + (ideas.length ? `\n${V.ideasPrompt(ideas)}` : "");
        const method = await clip(text);
        if (!method) throw new Error("copie refusée par le navigateur");
        setSt({ text: `Copié (${fmt.n(text.length)} caractères), à coller dans Claude.` });
        track("creator_prompt_copied", { chars: text.length, method, ideas: Math.min(ideas.length, 12) });
      } catch (e) {
        setSt({ tone: "bad", text: `Rien n'est copié${NB}: ${String((e && e.message) || e).replace(/[.\s]+$/, "")}.` });
      }
    };
    return (
      <div className="cr-copy">
        <Btn icon="copy" onClick={run}>Copier le prompt</Btn>
        <p className={cx("u-note", st && st.tone && "is-bad")} role="status">{st ? st.text : "À coller dans Claude pour faire analyser ces chiffres."}</p>
      </div>
    );
  }

  // ── Idées d'épisodes : chargement ─────────────────────────────────────
  // Les licences suivies (jeux, anime, séries) citées dans l'actualité des 14
  // derniers jours. Chargées après le montage, par des requêtes dédiées et
  // légères, gardées 6 h pour la session.
  const IDEAS_TTL = 6 * 3600e3;
  let ideasMemo = { data: null, key: "", list: null };
  function loadIdeas(force) {
    const st = bus.state.ideas;
    if (st.phase === "loading") return;
    if (!force && st.data && Date.now() - st.at < IDEAS_TTL) return;
    const dl = window.cockpitDataLoader;
    if (!dl || !dl.T2 || typeof dl.T2.creator_ideas !== "function") { crSet({ ideas: { phase: "error" } }); return; }
    if (st.data) dl.invalidateCache("creator_ideas");
    crSet({ ideas: { ...st, phase: "loading" } });
    dl.T2.creator_ideas()
      .then((data) => crSet({ ideas: { phase: "ready", data, at: Date.now() } }))
      .catch(() => crSet({ ideas: { phase: "error", data: st.data, at: st.at } }));
  }
  // Le calcul croise quelques milliers de titres et une centaine de licences :
  // fait une fois par jeu de données et par liste d'épisodes, pas à chaque rendu.
  function ideasFor(data, eps, now) {
    const key = eps.map((e) => e.slug).join(",");
    if (ideasMemo.data !== data || ideasMemo.key !== key) {
      const since = data && data.since ? Date.parse(data.since) : now - 14 * V.DAY;
      ideasMemo = { data, key, list: data ? V.episodeIdeas(data.articles, data.licences, eps, { since, examples: 3 }) : null };
    }
    return ideasMemo.list;
  }

  // ── Voyants ───────────────────────────────────────────────────────────
  // Un par réseau concerné, un pour Buffer. Chacun mène à la section qui permet
  // d'agir ; rien n'est affiché si tout va bien.
  function Voyants({ lamps, onPick }) {
    if (!lamps.length) return null;
    return (
      <Glass label="Ce qui attend un geste" className="cr-lamps">
        <Lamps className={"is-" + lamps.length}>
          {lamps.map((l) => (
            <Lamp key={l.key} tone={l.tone} label={l.label} onClick={() => onPick(l)}
              value={<><span className="cr-short">{l.text}</span><span className="cr-long">{l.long}</span></>} />
          ))}
        </Lamps>
      </Glass>
    );
  }

  // ── Enregistreur ──────────────────────────────────────────────────────
  // Trois pistes, une échelle, trente jours. Doigt, souris ou flèches : la
  // valeur de chaque réseau ce jour-là, écrite dans les pistes.
  const SPAN = 30;
  function thirtyDays(days, now) {
    const out = days.slice(-SPAN);
    // Une chaîne de dix jours laisse le début vide : l'échelle ne bouge pas.
    while (out.length < SPAN) out.unshift({ day: out.length ? V.addDays(out[0].day, -1) : V.startOfDay(now), vals: null, total: null });
    return out;
  }

  function Tracks({ days, runs, nets }) {
    const [at, setAt] = useState(null);
    const box = useRef(null);
    const n = days.length;
    const top = Math.max(1, ...days.flatMap((d) => (d.vals ? Object.values(d.vals) : [0])));
    const reading = at !== null;
    useAway(box, reading, setAt);
    const seek = (e) => {
      const r = box.current.querySelector(".cr-plot").getBoundingClientRect(), x = (e.clientX - r.left) / r.width;
      setAt(x < 0 || x > 1 ? null : Math.min(n - 1, Math.floor(x * n)));
    };
    const onKeyDown = (e) => {
      if (e.key === "Escape" && reading) { setAt(null); return; }
      const to = { ArrowLeft: (reading ? at : n) - 1, ArrowRight: reading ? at + 1 : n - 1, Home: 0, End: n - 1 }[e.key];
      if (to === undefined) return;
      e.preventDefault();
      setAt(Math.max(0, Math.min(n - 1, to)));
    };
    const cur = reading ? days[at] : null;
    const said = cur ? `${V.dLong.format(cur.day)} : ${cur.total !== null ? views(cur.total) : cur.vals ? "pas de relevé" : "pas encore de post"}` : "";
    const x = (i) => ((i + 0.5) / n) * 100 + "%";
    return (
      <div ref={box} className={cx("cr-tracks", reading && "is-read")} style={{ "--n": n }} tabIndex={0} role="group"
        aria-label={`Vues gagnées par jour et par réseau, sur ${n} jours. Flèches gauche et droite pour lire un jour.`}
        onPointerMove={seek} onPointerDown={seek} onPointerLeave={(e) => { if (e.pointerType === "mouse") setAt(null); }}
        onPointerCancel={() => setAt(null)} onBlur={() => setAt(null)} onKeyDown={onKeyDown}>
        {nets.map((net) => {
          // Un jour que les relevés n'ont pas atteint reste vide ; relevé en partie, il s'éclaircit.
          const vals = days.map((d) => (d.vals && d.vals[net.id]) || 0), none = (d) => !d.vals || d.vals[net.id] === null;
          const peak = vals.reduce((m, v, i) => (v > vals[m] ? i : m), 0);
          // L'annotation d'une période sans diffusion se plie à la largeur de cette
          // période, au-dessus de ses barres. Au téléphone, ses deux lignes couvrent
          // `two` jours. Si des barres hautes ou le pic s'y trouvent, elle passe tout en
          // haut sur une ligne ; un pic trop haut pour tenir dessous s'efface alors.
          const quiet = runs.filter((r) => r.net === net.id && r.to >= days[0].day).map((r) => {
            const slot = (t) => Math.max(0, Math.min(n - 1, Math.round((V.startOfDay(t) - days[0].day) / V.DAY)));
            const a = slot(r.from), b = slot(r.to), two = r.blank ? 7 : 12;
            const span = (w) => (b < w - 1 ? [a, Math.max(b, a + w - 1)] : [Math.min(a, b - w + 1), b]);
            const hit = (w) => { const [x0, x1] = span(w); return peak > x0 - 3 && peak < x1 + 3; };
            const over = (w) => { const [x0, x1] = span(w); return Math.max(...vals.slice(x0, x1 + 1)) / top; };
            const under = over(two), high = under > 0.55 || hit(two);
            // Le pic dans les premiers jours de la période : l'étiquette s'écrit à sa droite,
            // et la valeur du pic reste. `after` : où finit le jour du pic, en part de la période.
            const start = b < (high ? 2 * two : two) - 1, beside = high && start && peak >= a && peak <= b && peak + (r.blank ? 19 : 22) <= n;
            return { a, b, under, small: over(two + 3), high, start, after: beside ? (peak + 1 - a) / (b - a + 1) : null, near: high && !beside && hit(2 * two), close: high && !beside && hit(two), key: r.from,
              text: `${r.eps.length}${NB}posts ${r.blank ? `à${NB}0${NB}vue` : `non${NB}diffusés`}` };
          });
          const tall = vals[peak] / top;
          return (
            <div key={net.id} className="cr-track" style={hue(net.id)}>
              <div className="cr-track-name">
                <b>{net.label}</b>
                <span className="u-value">{known(net.views)}</span>
                <small>{net.note}</small>
              </div>
              <div className="cr-plot">
                {days.map((d, i) => <i key={i} className={cx(none(d) ? "is-none" : d.part[net.id] && "is-part", i === at && "is-on")} style={{ "--v": vals[i] / top }} />)}
                {vals[peak] > 0 ? <span className={cx("cr-peak", peak < 2 && "is-start", peak > n - 3 && "is-end", tall > 0.64 && quiet.some((q) => q.near) && "is-near", tall > 0.45 && quiet.some((q) => q.close) && "is-close")} style={{ "--x": x(peak), "--v": vals[peak] / top }}>{fmt.n(vals[peak])}</span> : null}
                {quiet.map((q) => <span key={q.key} className={cx("cr-mute", q.high && "is-high", q.start && "is-start", q.after !== null && "is-beside")} style={{ "--a": q.a / n, "--b": (n - 1 - q.b) / n, "--v": q.under, "--v-small": q.small, "--after": q.after }}><span>{q.text}</span></span>)}
                {cur && cur.vals ? <span className="cr-read">{fmt.n(cur.vals[net.id])}</span> : null}
              </div>
            </div>
          );
        })}
        <div className="cr-axis">
          <span>vues par jour</span>
          {cur ? <b>{said}</b> : (
            <div aria-hidden="true">
              {[0, 7, 14, 21, n - 1].map((i) => <span key={i} className={cx(i === 0 && "is-start", i === n - 1 && "is-end")} style={{ "--x": x(i) }}>{i === n - 1 ? "auj." : fmt.dayShort(days[i].day)}</span>)}
            </div>
          )}
        </div>
        <span className="u-sr" aria-live="polite">{cur && cur.total !== null ? `${said}, dont ${nets.map((k) => `${k.label} ${cur.vals[k.id] === null ? "pas relevé" : fmt.n(cur.vals[k.id])}`).join(", ")}` : said}</span>
      </div>
    );
  }

  // « , sans Instagram » : un réseau encore sans chiffres n'est compté pour aucun épisode.
  const without = (s) => (s.missing.length ? `, sans ${V.andList(s.missing.map((n) => V.NET[n].label))}` : "");
  // Le dernier épisode sur une échelle dont la médiane au même âge est le milieu.
  // `newest` : faux quand un épisode plus récent attend ses premiers chiffres.
  function LastEpisode({ s, newest, onOpen }) {
    if (!s) return null;
    const young = s.age < 1 / 24, median = young ? null : s.median, max = Math.max(1, s.value, (median || 0) * 2);
    const text = young ? "premiers chiffres au prochain relevé" : `${views(s.value)} ${inAge(s.age)}`;
    const name = `Dernier ${newest ? "épisode" : "mesuré"}, ${V.label(s.ep)}`;
    return (
      <button type="button" className="cr-last" onClick={onOpen}
        aria-label={`${name}${NB}: ${text}${young ? "" : `, ${rankText(s)} au même âge${without(s)}`}${median ? `, médiane ${fmt.n(median)}` : ""}. Voir le démarrage des épisodes.`}>
        <span className="cr-last-line"><b>{name}</b>{young ? null : <span>{rankText(s)} à cet âge</span>}</span>
        <span className="cr-gauge" style={{ "--v": s.value / max, "--m": median ? median / max : undefined }}><i />{median ? <em /> : null}</span>
        <span className="cr-last-line">
          <span>{text}</span>
          {median ? <span className={cx("cr-median", median / max < 0.42 && "is-early")} style={{ "--m": median / max }}>médiane {fmt.n(median)}</span> : null}
        </span>
      </button>
    );
  }

  // ── Verdict à J+1 ─────────────────────────────────────────────────────
  // L'état d'un post en un nombre ou un mot. `at24` : les vues à J+1 (grille des
  // verdicts) plutôt que celles du dernier relevé (tableau des épisodes).
  // tone "lost" : non diffusé ou échec, valeur rouge sur case éteinte. Le geste à
  // faire est déjà dit, une fois, par le voyant du réseau.
  function cellOf(ep, net, v, now, at24) {
    const sl = V.slot(ep, net.id);
    if (!sl) return { text: NONE, say: "pas programmé" };
    if (sl.status === "error") return { tone: "lost", text: "échec", say: "échec de publication" };
    if (sl.status === "missing") return { tone: "lost", text: "supprimé", say: "supprimé de Buffer" };
    if (sl.status !== "sent") {
      const t = Date.parse(sl.due_at);
      return { quiet: true, text: !isFinite(t) ? "prévu" : V.startOfDay(t) === V.startOfDay(now) ? V.clock(t) : fmt.dayShort(t), say: "programmé" };
    }
    const r = V.lastReading(sl), seen = r ? Number(r.views) || 0 : null;
    if (!v || !v.verdict) {
      if (seen === null) return { quiet: true, text: "en ligne", say: "pas encore relevé" };
      return { text: V.big(seen), sub: at24 && v && v.lastAt ? inAge((v.lastAt - v.sent) / V.DAY) : null, say: v && v.tooLate ? "sans verdict, premier relevé trop tardif" : "verdict à venir" };
    }
    const text = V.big(at24 || seen === null ? v.v24 : seen);
    if (v.verdict === "zero") return { tone: "lost", text, say: V.VERDICT_FR.zero };
    return { tone: v.verdict === "pousse" ? "good" : null, up: v.verdict === "pousse", text,
      sub: v.takeoff ? "décolle" : null, say: V.VERDICT_FR[v.verdict] + (v.takeoff ? ", décolle le 2e jour" : "") };
  }
  const Up = () => <i className="cr-up" aria-hidden="true" />;

  function Verdicts({ eps, vmap, rates, now, onOpen }) {
    const recent = eps.filter(V.isLive).sort(byDate).slice(0, 7), names = V.subjects(recent);   // précisés seulement si deux de ces sept se confondent
    const P = V.PUSH_AT, size = Math.max(...V.NETWORKS.map((n) => rates[n.id].recent.n));
    const rule = P.tiktok === P.youtube ? `${fmt.n(P.tiktok)} vues en 24${NB}h, ${fmt.n(P.instagram)} sur Instagram`
      : `${fmt.n(P.tiktok)} vues en 24${NB}h sur TikTok, ${fmt.n(P.youtube)} sur YouTube, ${fmt.n(P.instagram)} sur Instagram`;
    return (
      <Glass aria-labelledby="cr-verdict-h" className="cr-verdict">
        <h2 id="cr-verdict-h" className="u-h2">Verdict à J+1</h2>
        <p className="u-note">Poussé dès {rule}. <span className="cr-keep">En rouge{NB}: non diffusé, ou échec.</span></p>
        {recent.length ? (
          <table className="cr-grid">
            <thead>
              <tr>
                <th scope="col"><span className="u-sr">Épisode</span></th>
                {V.NETWORKS.map((n) => <th key={n.id} scope="col" className="cr-c" style={hue(n.id)}><span>{n.label}</span></th>)}
              </tr>
            </thead>
            <tbody>
              {recent.map((ep) => (
                <tr key={ep.slug} onClick={(e) => { if (!e.target.closest("button")) onOpen(ep); }}>
                  <th scope="row" className="cr-name">
                    <button type="button" onClick={() => onOpen(ep)} aria-label={`Détail de ${V.label(ep)}, ${ep.title}`}>
                      <b>{V.label(ep)}</b><span className="cr-full">{ep.title}</span><span className="cr-subject">{names.get(ep.slug)}</span>
                    </button>
                  </th>
                  {V.NETWORKS.map((n) => {
                    const c = cellOf(ep, n, vmap.get(`${ep.slug}|${n.id}`), now, true);
                    return (
                      <td key={n.id} className="cr-c">
                        <Lamp tone={c.tone} className={cx("cr-cell", c.quiet && "is-quiet")} value={<>{c.up ? <Up /> : null}{c.text}</>} unit={c.sub} />
                        <span className="u-sr">, {c.say}</span>
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <th scope="row">{size > 1 ? `Poussés sur les ${size} derniers posts jugés` : "Poussés"}</th>
                {V.NETWORKS.map((n) => {
                  const { recent: r, previous: p } = rates[n.id];
                  return <td key={n.id} className="cr-c"><b>{r.n ? `${r.pushed} sur ${r.n}` : NONE}</b>{p.n ? <span>contre {p.pushed}{p.n < r.n ? ` sur ${p.n}` : ""}</span> : null}</td>;
                })}
              </tr>
            </tfoot>
          </table>
        ) : <p className="cr-void">Le premier verdict tombe 24 h après la mise en ligne d'un post.</p>}
      </Glass>
    );
  }

  // Un épisode dans une liste : son numéro, son sujet, sa date dessous. Le toucher
  // ouvre son détail.
  const EpisodeBtn = ({ ep, name, day, onOpen }) => (
    <button type="button" className="cr-ep" onClick={() => onOpen(ep)} title={ep.title} aria-label={`Détail de ${V.label(ep)}, ${ep.title}, ${day}`}>
      <b>{V.label(ep)}</b><span>{name}</span><small>{day}</small>
    </button>
  );

  // ── À republier ───────────────────────────────────────────────────────
  // Par épisode, du plus récent au plus ancien. Un bouton par post : il ouvre le
  // post quand il existe, le détail de l'épisode sinon.
  const REASON = { error: "échec", missing: "supprimé", unsent: "pas parti", absent: "jamais programmé" };
  function Republish({ items, judged, net, onNet, onOpen }) {
    const [all, setAll] = useKept("creator.republish", false);
    const names = useMemo(() => V.subjects([...new Set(items.map((i) => i.ep))]), [items]);
    // Le réseau filtré peut se vider quand un relevé arrive : la liste redevient entière.
    const on = items.some((i) => i.net === net) ? net : null;
    const picked = on ? items.filter((i) => i.net === on) : items;
    const groups = [];
    for (const it of picked) {
      const g = groups.find((k) => k.ep.slug === it.ep.slug);
      if (g) g.posts.push(it); else groups.push({ ep: it.ep, at: it.at, posts: [it] });
    }
    const shown = all ? groups : groups.slice(0, 4);
    const rest = picked.length - shown.reduce((a, g) => a + g.posts.length, 0);
    const order = V.NETWORKS.map((n) => n.id);
    return (
      <Section id="cr-republish" tabIndex={-1} title="À republier">
        {items.length ? (
          <>
            <Chips label="Filtrer par réseau">
              {V.NETWORKS.map((n) => {
                const k = items.filter((i) => i.net === n.id).length;
                return k ? <Chip key={n.id} on={on === n.id} count={k} onClick={() => { onNet(on === n.id ? null : n.id); setAll(false); }}>{n.label}</Chip> : null;
              })}
            </Chips>
            <ul className="cr-again">
              {shown.map((g) => (
                <li key={g.ep.slug}>
                  <EpisodeBtn ep={g.ep} name={names.get(g.ep.slug)} day={fmt.dayShort(V.pubTime(g.ep))} onOpen={onOpen} />
                  <span className="cr-pills">
                    {g.posts.slice().sort((a, b) => order.indexOf(a.net) - order.indexOf(b.net)).map((it) => {
                      const sl = V.slot(it.ep, it.net), url = sl && sl.url;
                      const why = it.reason === "zero" ? views(it.views || 0) : REASON[it.reason] || it.reason;
                      const body = <>{V.NET[it.net].label}<b>{why}</b></>, say = `${V.NET[it.net].label} ${why}, ${url ? "ouvrir le post" : "détail"} du ${V.label(it.ep)}`;
                      return url
                        ? <Ext key={it.net} href={url} className="cr-pill" aria-label={say}>{body}</Ext>
                        : <button key={it.net} type="button" className="cr-pill" aria-label={say} onClick={() => onOpen(it.ep)}>{body}</button>;
                    })}
                  </span>
                </li>
              ))}
            </ul>
            <Rest className="cr-rest" left={rest} open={all} onMore={() => setAll(!all)} />
          </>
        ) : <p className="cr-void">{judged ? `Rien à republier${NB}: sur ${V.REPUBLISH_DAYS} jours, chaque post est parti et a été diffusé.` : "Rien à republier pour l'instant."}</p>}
      </Section>
    );
  }

  // ── Programmation ─────────────────────────────────────────────────────
  // Une ligne par épisode, une colonne par réseau : l'heure de chaque post, ou « parti ».
  // Un post qui part après minuit le dit : son jour n'est pas celui de la ligne.
  const waits = (ep) => V.NETWORKS.some((n) => V.PENDING.includes((V.slot(ep, n.id) || {}).status));
  function Plan({ eps, now, onOpen }) {
    const [all, setAll] = useKept("creator.plan", false);
    const items = V.programme(eps, now), q = V.queueEnd(eps, now), few = !all && items.length > 6, names = V.subjects(items.map((i) => i.ep));
    const undated = eps.filter((ep) => waits(ep) && !isFinite(V.pubTime(ep)));
    const last = eps.filter(V.isLive).sort(byDate)[0];
    const days = (t) => { const day = V.dayLabel(t, now), left = V.inDays(t, now); return day === left ? day : `${day}, ${left}`; };
    const note = q ? `Dernier épisode prévu${NB}: ${V.label(q.ep)}, ${days(q.t)}`
      : last ? `Rien n'est prévu après ${V.label(last)}, sorti ${V.dayLabel(V.pubTime(last), now)}` : "Rien n'est prévu";
    return (
      <Section id="cr-plan" tabIndex={-1} title="Programmation" note={stop(note) + (undated.length ? ` ${V.labels(undated)} ${undated.length > 1 ? "attendent" : "attend"} une date dans Buffer.` : "")}>
        {items.length ? (
          <table className="u-table cr-plan">
            <thead><tr><th scope="col"><span className="u-sr">Épisode</span></th>{V.NETWORKS.map((n) => <th key={n.id} scope="col" className="is-num">{n.label}</th>)}</tr></thead>
            <tbody>
              {(few ? items.slice(0, 5) : items).map(({ ep, due }) => (
                <tr key={ep.slug + due} onClick={(e) => { if (!e.target.closest("button")) onOpen(ep); }}>
                  <th scope="row"><EpisodeBtn ep={ep} name={names.get(ep.slug)} day={V.dayLabel(due, now)} onOpen={onOpen} /></th>
                  {V.NETWORKS.map((n) => {
                    const sl = V.slot(ep, n.id), t = sl ? Date.parse(sl.due_at) : NaN, lost = sl && REASON[sl.status], sent = sl && sl.status === "sent";
                    return <td key={n.id} className={cx("is-num", lost && "is-bad", sent && "is-sent")}>{sent ? <Icon name="check" size={14} /> : null}{!sl ? NONE : sent ? "parti" : lost || (isFinite(t) ? V.clock(t) : "prévu")}{!sent && !lost && V.startOfDay(t) > V.startOfDay(due) ? <small>{V.startOfDay(t) > V.addDays(due, 1) ? fmt.dayShort(t) : "lendemain"}</small> : null}</td>;
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        ) : null}
        <div className="cr-acts">
          {items.length > 6 ? <Rest className="cr-rest" left={items.length - 5} open={all} onMore={() => setAll(!all)} /> : null}
          <Ext href="https://publish.buffer.com" className="u-btn is-quiet"><span className="u-btn-text">Ouvrir Buffer</span><Icon name="external" size={16} /></Ext>
        </div>
      </Section>
    );
  }

  // ── Épisodes ──────────────────────────────────────────────────────────
  // Les épisodes sortis, au dernier relevé (ceux à venir sont dans la programmation).
  // Sur un petit écran, le titre passe au-dessus de ses nombres et deux colonnes
  // disparaissent : elles sont dans le détail, que toucher une ligne ouvre.
  const FIRST = 8, BATCH = 40;
  // La suite d'une longue liste, par lots, puis le repli.
  function Lots({ count, total, first, onCount }) {
    const left = total - count;
    return total > first ? <Rest className="cr-rest" left={left} by={BATCH} open={left > 0 ? undefined : true} onMore={() => onCount(left > 0 ? count + BATCH : first)} /> : null;
  }
  function Episodes({ eps, names, net, vmap, now, onOpen }) {
    const [sort, setSort] = useKept("creator.sort", { key: "date", dir: -1 });
    const [count, setCount] = useKept("creator.count", FIRST);
    const nets = V.netsOf(net);
    const cols = [
      { key: "ep", label: "Épisode", cls: "is-ep" },
      { key: "date", label: "Date", cls: "is-date" },
      ...(net === "all" ? [{ key: "total", label: "Total", cls: "is-num" }] : []),
      ...nets.map((n) => ({ key: n.id, label: n.label, cls: "is-num" })),
      { key: "eng", label: "Engagement", cls: "is-num is-extra" },
      { key: "watched", label: "Regardé", cls: "is-num is-extra" },
    ];
    // Trier par vues reste trier par vues quand la colonne change de réseau.
    const by = cols.some((c) => c.key === sort.key) ? sort : { key: net, dir: sort.dir };
    const val = (row) => {
      if (by.key === "ep") return row.ep.number;
      if (by.key === "date") return row.at;
      if (by.key === "total") return row.a.views;
      if (by.key === "eng" || by.key === "watched") return row.a[by.key] === null ? -1 : row.a[by.key];
      const sl = V.slot(row.ep, by.key), r = V.lastReading(sl);
      return sl && sl.status === "sent" ? (r ? Number(r.views) || 0 : 0) : -1;
    };
    const rows = eps.filter((ep) => V.isLive(ep) || !waits(ep)).map((ep) => { const pub = V.pubTime(ep); return { ep, a: V.agg([ep], net), pub, at: isFinite(pub) ? pub : 0 }; })
      .sort((a, b) => (val(a) - val(b)) * by.dir || b.at - a.at);
    if (!rows.length) return <p className="cr-void">Le premier épisode n'est pas encore sorti.</p>;
    return (
      <div className={cx("cr-eps-box", net !== "all" && "is-one")}>
        <p className="u-note">Vues au dernier relevé. Le verdict, lui, s'arrête 24{NB}h après la mise en ligne.</p>
        <table className="cr-eps" role="table" aria-label="Épisodes">
          <thead role="rowgroup">
            <tr role="row">
              {cols.map((c) => {
                const on = by.key === c.key;
                return (
                  <th key={c.key} role="columnheader" scope="col" className={c.cls} aria-sort={on ? (by.dir > 0 ? "ascending" : "descending") : undefined}>
                    <button type="button" className={cx(on && "is-on")} onClick={() => setSort({ key: c.key, dir: on ? -by.dir : c.key === "ep" ? 1 : -1 })}>
                      <span>{c.label}</span>{on ? <Icon name={by.dir > 0 ? "arrow_up" : "arrow_down"} size={13} stroke={2.4} /> : null}
                    </button>
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody role="rowgroup">
            {rows.slice(0, count).map(({ ep, a, pub }) => (
              <tr key={ep.slug} role="row" onClick={(e) => { if (!e.target.closest("button")) onOpen(ep); }}>
                <th role="rowheader" scope="row" className="is-ep"><button type="button" onClick={() => onOpen(ep)} title={ep.title} aria-label={`Détail de ${V.label(ep)}, ${ep.title}`}><b>{V.label(ep)}</b><span className="cr-full">{ep.title}</span><span className="cr-subject">{names.get(ep.slug)}</span></button></th>
                <td role="cell" className="is-date"><span>{isFinite(pub) ? V.dayLabel(pub, now) : NONE}</span><span className="cr-day">{fmt.dayShort(pub)}</span></td>
                {net === "all" ? <td role="cell" className="is-num is-total">{isRead(ep) ? V.big(a.views) : NONE}</td> : null}
                {nets.map((n) => {
                  const c = cellOf(ep, n, vmap.get(`${ep.slug}|${n.id}`), now, false);
                  return <td key={n.id} role="cell" className={cx("is-num", c.up && "is-good", c.quiet && "is-quiet")}>{c.up ? <Up /> : null}{c.text}<span className="u-sr">, {n.label}, {c.say}</span></td>;
                })}
                <td role="cell" className="is-num is-extra">{eng(a)}</td>
                <td role="cell" className="is-num is-extra">{share(a.watched)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <Lots count={count} total={rows.length} first={FIRST} onCount={setCount} />
      </div>
    );
  }

  // ── Détail d'un épisode ───────────────────────────────────────────────
  const METRICS = [
    ["views", "Vues"], ["reactions", "J'aime"], ["comments", "Commentaires"], ["shares", "Partages"], ["saves", "Enregistrements"],
    ["reach", "Portée"], ["impressions", "Impressions"], ["avg_watch_s", "Regardé"], ["total_watch_min", "Temps total"],
    ["follows", "Abonnés gagnés"], ["engagement_rate", "Engagement"],
  ];
  function metric(ep, key, v) {
    if (key === "avg_watch_s") return { value: fmt.n(Math.round(v * 10) / 10), unit: "s", note: ep.seconds ? `${V.pf0.format(Math.min(1, v / ep.seconds))} de la vidéo` : null };
    if (key === "total_watch_min") return { value: fmt.n(v), unit: "min" };
    if (key === "engagement_rate") return { value: V.pf1.format(v / 100), note: "selon Buffer" };
    return { value: fmt.n(v) };
  }
  function PostDetail({ ep, net, v, now }) {
    const sl = V.slot(ep, net.id), r = V.lastReading(sl), next = ep.again && ep.again[net.id];
    const c = cellOf(ep, net, v, now, true);
    let line = "Pas programmé sur ce réseau.";
    if (sl) {
      const due = Date.parse(sl.due_at), sent = Date.parse(sl.sent_at);
      if (sl.status === "sent") line = isFinite(sent) ? `En ligne depuis ${V.whenAt(sent, now)}` : "En ligne";
      else if (sl.status === "error") line = `Pas parti${isFinite(due) ? `, prévu ${V.whenAt(due, now)}` : ""}${sl.error ? `${NB}: ${V.errorText(sl.error)}` : ""}`;
      else if (sl.status === "missing") line = `Supprimé de Buffer sans être parti${isFinite(due) ? `, prévu ${V.whenAt(due, now)}` : ""}`;
      else if (sl.status === "draft") line = "Brouillon dans Buffer";
      else line = isFinite(due) ? `Programmé ${V.whenAt(due, now)}` : "Programmé";
    }
    const advice = sl && sl.status === "error" ? V.errorAdvice(sl.error) : "";
    // Un post à zéro partout n'a pas besoin de neuf zéros : son verdict le dit.
    const nums = METRICS.filter(([k]) => r && r[k] !== null && r[k] !== undefined && r[k] !== "");
    const read = [r && r.liveAt && `compteur public ${V.whenAt(Date.parse(r.liveAt), now)}`, r && r.bufferAt && `Buffer ${V.whenAt(Date.parse(r.bufferAt), now)}`].filter(Boolean);
    return (
      <section className="cr-post" style={hue(net.id)}>
        <header>
          <h3 className="u-h3">{net.label}</h3>
          {sl && sl.url ? <Ext href={sl.url} className="u-btn is-quiet is-sm"><span className="u-btn-text">Ouvrir le post</span><Icon name="external" size={16} /></Ext> : null}
        </header>
        <p>{stop(line)}{next && next !== sl ? ` Reprogrammé ${V.whenAt(Date.parse(next.due_at), now)}.` : null}</p>
        {advice ? <p>{advice}</p> : null}
        {v && v.verdict ? (
          <p className={cx("cr-post-verdict", c.tone && "is-" + c.tone)}>
            <b>{V.VERDICT_FR[v.verdict].replace(/^./, (x) => x.toUpperCase())}</b>{NB}: {views(v.v24)} à J+1{v.exact24 ? "" : ", au dernier relevé connu"}
            {v.median !== null ? ` (médiane du réseau${NB}: ${fmt.n(Math.round(v.median))})` : ""}{v.gain2 !== null ? `, puis ${v.gain2 > 0 ? fmt.signed(v.gain2) : "rien"} le 2e jour${v.partial2 ? " en cours" : ""}` : ""}.
          </p>
        ) : v && v.tooLate ? <p className="u-note">Pas de verdict{NB}: premier relevé trop longtemps après la mise en ligne.</p> : null}
        {nums.some(([k]) => Number(r[k]) > 0) ? <Stats className={cx(nums.length === 4 && "is-pairs")}>{nums.map(([k, name]) => <Stat key={k} label={name} {...metric(ep, k, Number(r[k]))} />)}</Stats> : null}
        {read.length ? <p className="u-note">Relevés{NB}: {read.join(", ")}.</p> : sl && sl.status === "sent" ? <p className="u-note">Premiers chiffres au prochain relevé.</p> : null}
      </section>
    );
  }
  function EpisodeSheet({ ep, vmap, now, onClose }) {
    const pub = V.pubTime(ep), a = V.agg([ep], "all");
    return (
      <Sheet open onClose={onClose} title={`Épisode ${V.label(ep)}`} size="side" on="paper">
        <p className="cr-detail-title">{ep.title}</p>
        <Facts items={[
          { label: V.isLive(ep) ? "Mis en ligne" : "Prévu", value: isFinite(pub) ? V.dayLabel(pub, now) : NONE },
          { label: "Vues", value: isRead(ep) ? V.big(a.views) : NONE },
          { label: "Engagement", value: eng(a) },
          { label: "Durée", value: ep.seconds ? `${fmt.n(ep.seconds)}${NB}s` : NONE },
        ]} />
        {V.NETWORKS.map((n) => <PostDetail key={n.id} ep={ep} net={n} v={vmap.get(`${ep.slug}|${n.id}`)} now={now} />)}
      </Sheet>
    );
  }

  // ── Vues par jour ─────────────────────────────────────────────────────
  // Bascule entre un graphique et ses valeurs. `name` : ce que le bouton montre.
  const Tools = ({ name, table, onTable, children }) => <div className="cr-tools">{children}<Btn label={`${name}, en ${table ? "graphique" : "tableau"}`} onClick={() => onTable(!table)}>{table ? "Graphique" : "Tableau"}</Btn></div>;
  const onNet = (net) => (net === "all" ? "" : ` sur ${V.NET[net].label}`);

  function Daily({ days, week: w, net }) {
    const [table, setTable] = useKept("creator.days.table", false);
    const [every, setEvery] = useKept("creator.days.all", false);
    const rows = [...days].reverse(), some = 14;
    const nets = V.netsOf(net), all = thirtyDays(days, Date.now()), last = all.length - 1;
    const half = (d) => !!d.part && nets.some((n) => d.part[n.id]), read = days.some((d) => d.total !== null);
    const title = ["Vues par jour" + onNet(net), V.trend(w)].filter(Boolean).join(", ");
    const note = !read ? null : w ? `${views(w.last)} du ${V.daySpan(w.from, w.to)}, contre ${fmt.n(w.before)} les 7${NB}jours d'avant${w.without.length ? `, sans compter ${V.andList(w.without.map((n) => n.label))}` : ""}.`
      : stop(`${views(days.reduce((a, d) => a + d.total, 0))} depuis le ${fmt.dayShort(days[0].day)}`);
    return (
      <Section title={title} note={note}>
        {read ? <Tools name="Vues par jour" table={table} onTable={setTable}>{table ? null : <Legend items={nets.map((n) => ({ key: n.id, label: n.label, series: n.id }))} />}</Tools> : null}
        {!read ? <p className="cr-void">Les vues par jour apparaissent avec les premiers relevés{onNet(net)}.</p> : table ? (
          <>
            <div className="u-scroll cr-values">
              <table className="u-table">
                <thead><tr><th scope="col">Jour</th>{nets.length > 1 ? <th scope="col" className="is-num">Total</th> : null}{nets.map((n) => <th key={n.id} scope="col" className="is-num">{n.label}</th>)}</tr></thead>
                <tbody>
                  {(every ? rows : rows.slice(0, some)).map((d) => (
                    <tr key={d.day} className={cx(half(d) && "is-part")}><th scope="row" className="is-date"><span>{V.dLong.format(d.day)}</span><span className="cr-day">{fmt.dayShort(d.day)}</span>{half(d) ? <small>{d.day === all[last].day ? "en cours" : "relevé incomplet"}</small> : null}</th>{nets.length > 1 ? <td className="is-num"><b>{fmt.n(d.total)}</b></td> : null}{nets.map((n) => <td key={n.id} className="is-num">{fmt.n(d.vals[n.id])}</td>)}</tr>
                  ))}
                </tbody>
              </table>
            </div>
            {rows.length > some ? <Rest className="cr-rest" left={rows.length - some} open={every} onMore={() => setEvery(!every)} /> : null}
          </>
        ) : (
          <Bars height={150} label={`Vues gagnées par jour${onNet(net)}, sur 30 jours`} format={(v) => fmt.n(v)}
            data={all.map((d, i) => ({ key: d.day, label: V.dLong.format(d.day), tone: half(d) ? "quiet" : null, note: !half(d) ? null : i === last ? "Journée en cours" : "Relevé incomplet",
              value: d.vals ? undefined : 0, parts: nets.map((n) => ({ series: n.id, label: n.label, value: d.vals ? d.vals[n.id] : 0 })) }))}
            ticks={[0, 7, 14, 21, last].map((i) => ({ at: i, label: i === last ? "auj." : fmt.dayShort(all[i].day) }))} />
        )}
      </Section>
    );
  }

  // ── Démarrage des épisodes ────────────────────────────────────────────
  // Vues cumulées depuis la mise en ligne : le dernier épisode, la médiane et la
  // moitié centrale (25e à 75e centile) des précédents au même âge, les autres en
  // filigrane. Échelle plafonnée au 90e centile : un épisode viral sort par le
  // haut, signalé.
  const WINDOWS = [2, 7, 30];
  const ageLabel = (j) => (j === 0 ? "0" : Number.isInteger(j) ? `J+${j}` : `${Math.round(j * 24)}${NB}h`);

  // Étroit, la lecture prend la place de la légende (`children`) : une bulle couvrirait le
  // choix de la fenêtre et la phrase qui donne la médiane.
  function LaunchChart({ curves, win, model, children }) {
    const [ref, W] = useWidth();
    const [cursor, setCursor] = useState(null);       // { j, py, pick }
    const clip = "cr-clip-" + React.useId().replace(/[^\w-]/g, "");
    useAway(ref, cursor !== null, setCursor);
    let body = null, tip = null, said = "";
    if (W > 0) {
      const { hl, band, sc, yTop, over } = model;
      const ticks = [], ages = [];
      for (let v = 0; v <= yTop + 1e-9; v += sc.step) ticks.push(v);
      const H = W > 520 ? 270 : 230, M = { t: 16, r: 46, b: 24, l: 10 + Math.ceil(7.6 * Math.max(...ticks.map((v) => tick(v).length))) };
      const pw = W - M.l - M.r, ph = H - M.t - M.b;
      const x = (j) => M.l + (Math.min(j, win) / win) * pw, y = (v) => M.t + ph - (v / yTop) * ph;
      const step = [0.5, 1, 2, 5, 7, 10].find((k) => (pw / win) * k >= 46) || win;
      for (let j = 0; j <= win + 1e-9; j += step) ages.push(j);
      const inside = (c) => {
        const pts = c.pts.filter((p) => p[0] <= win + 1e-9);
        if (pts.length && c.maxAge > win && pts[pts.length - 1][0] < win) pts.push([win, V.valueAt(c, win)]);
        return pts;
      };
      const line = (list) => list.map((p, i) => `${i ? "L" : "M"}${x(p[0]).toFixed(1)},${y(p[1]).toFixed(1)}`).join("");
      const end = inside(hl).pop();
      const norm = band.filter((b) => b.j <= win + 1e-9);
      const area = norm.length > 1 ? line([...norm.map((b) => [b.j, b.p75]), ...norm.slice().reverse().map((b) => [b.j, b.p25])]) + "Z" : null;
      // Un repère là où une courbe hors échelle sort par le haut.
      const exits = over.map((o) => {
        const c = curves.find((k) => k.ep.slug === o.ep.slug), p = c && c.pts.find((q) => q[0] <= win + 1e-9 && q[1] > yTop);
        return p ? { key: o.ep.slug, x: x(p[0]) } : null;
      }).filter(Boolean);
      const snap = win > 7 ? 1 : 0.25;
      let near = null, vals = [];
      if (cursor) {
        vals = curves.map((c) => ({ c, v: V.valueAt(c, cursor.j) })).filter((o) => o.v !== null).sort((a, b) => b.v - a.v);
        if (cursor.pick !== null && vals.length) near = vals[Math.min(cursor.pick, vals.length - 1)].c;
        else if (cursor.py !== null && vals.length) near = vals.reduce((a, o) => (Math.abs(y(o.v) - cursor.py) < Math.abs(y(a.v) - cursor.py) ? o : a)).c;
      }
      const move = (j, py, pick) => setCursor({ j: Math.max(0, Math.min(win, Math.round(j / snap) * snap)), py, pick });
      const seek = (e) => {
        const box = e.currentTarget.ownerSVGElement.getBoundingClientRect();
        move(((e.clientX - box.left - M.l) / pw) * win, e.clientY - box.top, null);
      };
      const onKeyDown = (e) => {
        const j = cursor ? cursor.j : Math.min(win, hl.maxAge);
        if (e.key === "Escape") { setCursor(null); return; }
        if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
          e.preventDefault();
          move(j + (e.key === "ArrowRight" ? snap : -snap), null, cursor ? cursor.pick : null);
        } else if (e.key === "ArrowUp" || e.key === "ArrowDown") {
          // Haut et bas parcourent les épisodes du plus vu au moins vu à cet âge.
          e.preventDefault();
          const cur = cursor && cursor.pick !== null ? cursor.pick : -1;
          move(j, null, Math.min(Math.max(0, vals.length - 1), Math.max(0, cur + (e.key === "ArrowDown" ? 1 : -1))));
        }
      };
      body = (
        <svg viewBox={`0 0 ${W} ${H}`} width={W} height={H}>
          <defs><clipPath id={clip}><rect x={M.l} y={M.t} width={pw + M.r} height={ph + 1} /></clipPath></defs>
          <g className="u-axis">
            {ticks.map((v) => <g key={v}><line x1={M.l} x2={W - M.r} y1={y(v)} y2={y(v)} /><text x={M.l - 7} y={y(v) + 4.5} textAnchor="end">{tick(v)}</text></g>)}
            {ages.map((j) => <text key={j} x={x(j)} y={H - 5} textAnchor="middle">{ageLabel(j)}</text>)}
          </g>
          <g clipPath={`url(#${clip})`}>
            {area ? <path className="cr-band" d={area} /> : null}
            {curves.filter((c) => c !== hl && c !== near).map((c) => <path key={c.ep.slug} className="cr-others" d={line(inside(c))} />)}
            {norm.length > 1 ? <path className="cr-norm" d={line(norm.map((b) => [b.j, b.p50]))} /> : null}
            {near && near !== hl ? <path className="cr-near" d={line(inside(near))} /> : null}
            <path className="cr-latest" d={line(inside(hl))} />
          </g>
          {exits.map((e) => <path key={e.key} className="cr-exit" d={`M${(e.x - 5).toFixed(1)},${M.t + 7}L${e.x.toFixed(1)},${M.t}L${(e.x + 5).toFixed(1)},${M.t + 7}Z`} />)}
          {end && end[1] <= yTop ? <><circle className="cr-end" cx={x(end[0])} cy={y(end[1])} r={4.5} /><text className="cr-end-label" x={x(end[0]) + 9} y={Math.min(y(end[1]) + 5, M.t + ph - 3)}>{V.label(hl.ep)}</text></> : null}
          {cursor ? <line className="cr-cross" x1={x(cursor.j)} x2={x(cursor.j)} y1={M.t} y2={M.t + ph} /> : null}
          <rect x={M.l} y={M.t} width={pw} height={ph} fill="transparent" tabIndex={0} role="img"
            aria-label={`Vues cumulées de chaque épisode depuis sa mise en ligne, jusqu'à J+${win}. Flèches gauche et droite pour l'âge, haut et bas pour l'épisode ; le tableau donne les valeurs.`}
            onPointerMove={seek} onPointerDown={seek} onPointerLeave={(e) => { if (e.pointerType === "mouse") setCursor(null); }}
            onPointerCancel={() => setCursor(null)} onBlur={() => setCursor(null)} onKeyDown={onKeyDown}
            onFocus={(e) => { if (e.currentTarget.matches(":focus-visible")) move(Math.min(win, hl.maxAge), null, null); }} />
        </svg>
      );
      if (cursor && vals.length) {
        // L'épisode visé, puis le dernier : lus dans la bulle et par un lecteur d'écran.
        const j = cursor.j, age = j < 1 ? `${Math.round(j * 24)}${NB}h` : `J+${V.nf2.format(j)}`, b = band.find((q) => Math.abs(q.j - j) < 1e-6);
        const shown = [near !== hl && near, hl].map((c) => vals.find((o) => o.c === c)).filter(Boolean)
          .map(({ c, v }) => ({ c, name: V.label(c.ep), value: Math.round(v), rank: rankText(V.rankAt(curves, c.ep, j)) }));
        const mid = b ? fmt.n(Math.round(b.p50)) : null, late = shown.some((r) => r.c === hl) ? null : `${V.label(hl.ep)} ${j > hl.maxAge ? "n'a pas encore" : "n'était pas relevé à"} cet âge`;
        said = [age, ...shown.map((r) => `${r.name}, ${views(r.value)}, ${r.rank}`), late, mid && `médiane ${mid}`].filter(Boolean).join(". ");
        tip = (
          <>
            <strong>{age}</strong>
            {shown.map((r) => <span key={r.name}>{r.name}{NB}: <b>{fmt.n(r.value)}</b>, {r.rank}</span>)}
            {late ? <span>{late}</span> : null}
            {mid ? <span>Médiane{NB}: <b>{mid}</b></span> : null}
          </>
        );
        if (W >= 540) tip = <Tip x={x(j) / W}>{tip}</Tip>;
      }
    }
    const under = W < 540 && tip;
    return (
      <>
        <div ref={ref} className="cr-chart">{body}{under ? null : tip}<span className="u-sr" aria-live="polite">{said}</span></div>
        <div className={cx("cr-foot", under && "is-read")}>{children}{under ? <p className="cr-reading" aria-hidden="true">{under}</p> : null}</div>
      </>
    );
  }

  const SOME = 12;
  function Launch({ eps, names, net }) {
    const [table, setTable] = useKept("creator.launch.table", false);
    const [win, setWin] = useKept("creator.launch.window", null);   // null : réglée sur l'âge du dernier épisode
    const [count, setCount] = useKept("creator.launch.count", SOME);
    const curves = useMemo(() => V.curves(eps, net), [eps, net]);
    const hl = curves.length ? curves.reduce((a, c) => (c.pub > a.pub ? c : a)) : null;
    const w = win || (hl ? V.startWindow(hl.maxAge, WINDOWS) : WINDOWS[1]);
    // Norme des épisodes précédents, plafond de l'axe et courbes qui le dépassent
    // vraiment (plus de 3 % au-dessus), pour la fenêtre choisie.
    const model = useMemo(() => {
      if (!hl) return null;
      const cap = V.startCap(curves, w, { target: hl }), sc = V.niceScale(Math.max(1, cap.cap));
      return { hl, band: V.startBand(curves, { target: hl, maxAge: w }), sc, yTop: sc.max,
        over: cap.over.filter((o) => o.value > sc.max * 1.03 && o.ep.slug !== hl.ep.slug) };
    }, [curves, w]);
    if (!hl) {
      return <Section id="cr-launch" tabIndex={-1} title="Démarrage des épisodes"><p className="cr-void">Les courbes apparaissent avec les premiers relevés{onNet(net)}.</p></Section>;
    }
    const s = V.standing(curves, { target: hl, maxAge: w }), norm = `des ${fmt.n(s.n)} épisodes ${s.span ? `qui ont ${s.span}${NB}jours` : "précédents"}`;
    const note = s.age < 1 / 24 ? "Premiers chiffres au prochain relevé."
      : `${views(s.value)} ${inAge(s.age)}, ${rankText(s)}${without(s)}.${s.median !== null ? ` Au même âge, la médiane ${norm} est de ${fmt.n(s.median)}.` : ""}`;
    const before = curves.filter((c) => c !== hl), mids = (j) => before.map((c) => V.valueAt(c, j)).filter((v) => v !== null);
    const ages = [1, 3, 7, 14, 30], at = (c, j) => { const v = V.valueAt(c, j); return v === null ? NONE : fmt.n(Math.round(v)); };
    const col = (j) => cx("is-num", (j === 3 || j === 14) && "is-mid");   // âges laissés au graphique sur un écran étroit
    const sorted = curves.slice().sort((a, b) => b.pub - a.pub);
    return (
      <Section id="cr-launch" tabIndex={-1} title={V.standingText(s, hl.maxAge) + onNet(net)} note={note} style={net === "all" ? undefined : hue(net)}>
        <Tools name="Démarrage des épisodes" table={table} onTable={setTable}>{table ? null : <Seg label="Fenêtre du graphique" value={w} onChange={setWin} options={WINDOWS.map((d) => ({ value: d, label: `J+${d}` }))} />}</Tools>
        {table ? (
          <>
            <div className="u-scroll cr-values">
              <table className="u-table cr-ages">
                <thead><tr><th scope="col">Épisode</th>{ages.map((j) => <th key={j} scope="col" className={col(j)}>J+{j}</th>)}<th scope="col" className="is-num">Rang à{NB}J+1</th></tr></thead>
                <tbody>
                  <tr className="is-median"><th scope="row"><b>Médiane avant {V.label(hl.ep)}</b><small>nombre d'épisodes</small></th>{ages.map((j) => { const vals = mids(j); return <td key={j} className={col(j)}>{vals.length < 3 ? NONE : <><b>{fmt.n(Math.round(V.median(vals)))}</b><small>{fmt.n(vals.length)}</small></>}</td>; })}<td className="is-num">{NONE}</td></tr>
                  {sorted.slice(0, count).map((c) => { const r = V.rankAt(curves, c.ep, 1); return <tr key={c.ep.slug}><th scope="row"><b>{V.label(c.ep)}</b> {names.get(c.ep.slug)}</th>{ages.map((j) => <td key={j} className={col(j)}>{at(c, j)}</td>)}<td className="is-num">{r ? <>{nth(r.rank)}<span className="cr-of"> sur {fmt.n(r.of)}</span></> : NONE}</td></tr>; })}
                </tbody>
              </table>
            </div>
            <Lots count={count} total={sorted.length} first={SOME} onCount={setCount} />
          </>
        ) : (
          <LaunchChart curves={curves} win={w} model={model}>
            <ul className="cr-key">
              <li><i className="is-latest" />{V.label(hl.ep)}, le dernier{V.isNewest(eps, hl.ep, net) ? "" : " mesuré"}</li>
              {model.band.length > 1 ? <li><i className="is-norm" />Médiane {norm}</li> : null}
              {model.band.length > 1 ? <li><i className="is-band" />Moitié centrale</li> : null}
              <li><i className="is-others" />Les autres</li>
              {model.over.length ? <li><i className="is-exit" />Hors échelle{NB}: {V.andList(model.over.slice(0, 3).map((o) => `${V.label(o.ep)} (${V.big(o.value)})`))}</li> : null}
            </ul>
          </LaunchChart>
        )}
      </Section>
    );
  }

  // ── La chaîne en chiffres ─────────────────────────────────────────────
  function Figures({ eps, raw }) {
    const rows = [...V.NETWORKS, { id: "all", label: "Tous" }].map((n) => ({ ...n, a: V.agg(eps, n.id), aud: V.audience(raw.audience, n.id) }));
    const sum = (key) => known(V.total(eps, "all", key));
    return (
      <Section title="La chaîne en chiffres">
        <div className="u-scroll">
          <table className="u-table cr-figures">
            <thead><tr><th scope="col"><span className="u-sr">Réseau</span></th>{["Abonnés", "Engagement", "Regardé", "Posts"].map((x) => <th key={x} scope="col" className="is-num">{x}</th>)}</tr></thead>
            <tbody>
              {rows.map(({ id, label, a, aud }) => (
                <tr key={id}>
                  <th scope="row">{label}</th>
                  <td className="is-num">{aud ? fmt.n(aud.followers) : NONE}{aud && aud.change ? <small>{fmt.signed(aud.change)} en{NB}{aud.span}{NB}j</small> : null}</td>
                  <td className="is-num">{eng(a)}</td>
                  <td className="is-num">{share(a.watched)}</td>
                  <td className="is-num">{fmt.n(a.live)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <Lines className="cr-sums" items={[
          { label: "J'aime", value: sum("reactions") }, { label: "Enregistrements", value: sum("saves") },
          { label: "Partages", value: sum("shares") }, { label: "Commentaires", value: sum("comments") },
        ]} />
        <CrCopyPrompt />
      </Section>
    );
  }

  // ── Franchises : sur quoi miser ───────────────────────────────────────
  function Franchises({ rows }) {
    const [all, setAll] = useKept("creator.bets", false);
    const judged = rows.filter((f) => f.posts > 0), few = useRoom() >= 3 ? 10 : 6;
    if (!judged.length) return null;
    // La conclusion, et pourquoi une franchise à 100 % peut passer derrière.
    const best = judged[0], over = judged.filter((f) => f.share > best.share);
    const note = !best.pushed ? "Aucun post poussé pour l'instant." : `${best.label} d'abord, ${V.plural(best.pushed, "post poussé", "posts poussés")} sur ${fmt.n(best.posts)}.`
      + (!over.length ? "" : over.every((f) => f.n < 2) ? " Un seul épisode ne suffit pas à passer devant." : " Quelques posts ne suffisent pas à passer devant.");
    return (
      <Section title="Sur quoi miser" className="cr-pane" note={`${note} Par réseau${NB}: médiane des vues à${NB}J+1.`}>
        <table className="cr-bets" role="table" aria-label="Licences">
          <thead role="rowgroup"><tr role="row">
            <th role="columnheader" scope="col" className="is-ep">Licence</th>
            <th role="columnheader" scope="col" className="is-push">Poussés</th>
            {V.NETWORKS.map((n) => <th key={n.id} role="columnheader" scope="col" className="is-num">{n.label}</th>)}
          </tr></thead>
          <tbody role="rowgroup">
            {(all ? judged : judged.slice(0, few)).map((f) => (
              <tr key={f.key} role="row">
                <th role="rowheader" scope="row" className="is-ep"><b>{f.label}</b> <small>{f.eps.length > 3 ? `${f.eps.slice(-3).map(V.label).join(", ")} et ${f.eps.length - 3} avant` : V.andList(f.eps.map(V.label))}{f.upcoming ? `, ${f.upcoming} à venir` : ""}</small></th>
                <td role="cell" className="is-push"><b>{f.pushed} sur {fmt.n(f.posts)}</b> <small>{share(f.share)}</small></td>
                {V.NETWORKS.map((n) => { const k = f.nets[n.id], up = k.n > 0 && k.median24 >= V.PUSH_AT[n.id]; return <td key={n.id} role="cell" className={cx("is-num", up && "is-good")}>{up ? <Up /> : null}{k.n ? V.big(k.median24) : NONE}<span className="u-sr"> à J+1 sur {n.label}, {fmt.plural(k.pushed, "poussé", "poussés")} sur {k.n}</span></td>; })}
              </tr>
            ))}
          </tbody>
        </table>
        {judged.length > few ? <Rest className="cr-rest" left={judged.length - few} open={all} onMore={() => setAll(!all)} /> : null}
      </Section>
    );
  }

  // ── Idées d'épisodes ──────────────────────────────────────────────────
  function Ideas({ eps, now }) {
    const st = useBus().ideas;
    const [only, setOnly] = useKept("creator.ideas", "all");
    const [all, setAll] = useKept("creator.ideas.all", false);
    useEffect(() => {
      const t = setTimeout(() => loadIdeas(false), 250);   // après le premier rendu de l'onglet
      return () => clearTimeout(t);
    }, []);
    const list = (st.data && ideasFor(st.data, eps, now)) || [], fresh = list.filter((i) => i.status === "jamais");
    const pick = only === "new" ? fresh : list;
    let body;
    if (!st.data && st.phase === "error") body = <Empty title="L'actualité n'a pas pu être lue" action={<Btn icon="refresh" onClick={() => loadIdeas(true)}>Réessayer</Btn>}>La base n'a pas répondu.</Empty>;
    else if (!st.data) body = <p className="cr-void" aria-busy="true">Lecture de l'actualité des 14 derniers jours.</p>;
    else if (!(st.data.licences || []).length) body = <p className="cr-void">Aucune licence suivie pour l'instant{NB}: celles que tu suis dans Mes jeux et les séries de la Médiathèque remplissent cette liste.</p>;
    else if (!list.length) body = <p className="cr-void">Aucune licence que tu suis n'est citée dans l'actualité des 14 derniers jours.</p>;
    else {
      body = (
        <>
          <Seg label="Licences affichées" value={only} onChange={(v) => { setOnly(v); setAll(false); }}
            options={[{ value: "all", label: "Toutes", count: list.length }, { value: "new", label: "Jamais traitées", count: fresh.length }]} />
          {pick.length ? null : <p className="cr-void">Toutes les licences citées ont déjà un épisode.</p>}
          <ul className="cr-ideas">
            {(all ? pick : pick.slice(0, 6)).map((i) => (
              <li key={i.name}>
                <p><b>{i.name}</b> <span>{V.plural(i.count, "article", "articles")}{i.status === "jamais" ? ", jamais traitée" : `, déjà traitée${NB}: ${V.labels(i.episodes, 4)}`}</span></p>
                {i.examples.slice(0, 2).map((e) => (
                  <Ext key={e.title} href={e.url} className="cr-idea"><span>{e.title}</span><small>{[e.source, e.date ? fmt.dayShort(e.date) : null].filter(Boolean).join(", ")}{e.url ? <Icon name="external" size={13} /> : null}</small></Ext>
                ))}
              </li>
            ))}
          </ul>
          {pick.length > 6 ? <Rest className="cr-rest" left={pick.length - 6} open={all} onMore={() => setAll(!all)} /> : null}
        </>
      );
    }
    return (
      <Section title="Idées d'épisodes" fold="closed" className="cr-pane">
        <p className="u-note cr-lead">Les licences que tu suis, citées dans l'actualité jeux et anime des 14 derniers jours.</p>
        {body}
      </Section>
    );
  }

  // ── Notes de lecture ──────────────────────────────────────────────────
  // Les heures de collecte sont lues dans les données, pas écrites en dur : le
  // planning bouge et les passages partent souvent en retard.
  function Notes({ raw, now }) {
    const groups = [];
    for (const c of V.collections(raw, now, { days: 2 })) {
      const day = V.dayLabel(c.at, now), g = groups[groups.length - 1];
      if (g && g.day === day) g.times.push(V.clock(c.at)); else groups.push({ day, times: [V.clock(c.at)] });
    }
    const P = V.PUSH_AT, T = V.TAKEOFF, pc = (r) => V.pf0.format(r), buffer = Date.parse(V.freshness(raw).metricsAt);
    const notes = [
      ["Relevés", `${groups.length ? `Les derniers${NB}: ${groups.map((g) => `${g.day} à ${V.andList(g.times)}`).join(", puis ")}.` : "Aucun ces deux derniers jours."} Il y en a plusieurs par jour, souvent en retard. À l'ouverture de l'onglet, un relevé part seul si un post est sorti depuis le dernier, au plus une fois par demi-heure.`],
      ["Vues", `Buffer relit chaque réseau une fois par jour${isFinite(buffer) ? `, la dernière fois ${V.whenAt(buffer, now)}` : ""}, et il est seul à lire Instagram. Les compteurs publics de TikTok et de YouTube sont relus à chaque relevé, pour les posts de moins de 14 jours. Le plus haut des deux est gardé. Au bout d'une quarantaine de jours, Buffer ne relit plus un post, qui garde ses derniers chiffres.`],
      ["Vues par jour", `De minuit à minuit, réparties entre deux relevés au prorata du temps. «${NB}En 24${NB}h${NB}» couvre les 24${NB}h qui précèdent le dernier relevé. Les jours d'après restent vides, et une semaine s'arrête au dernier jour relevé en entier.`],
      ["Verdict à J+1", `Poussé dès ${fmt.n(P.tiktok)} vues sur TikTok, ${fmt.n(P.youtube)} sur YouTube et ${fmt.n(P.instagram)} sur Instagram. Non diffusé sous ${pc(V.FLOOR)} de la médiane des ${V.ROLLING} derniers posts diffusés du réseau. Entre les deux, le réseau en est resté à son test initial. Un post relevé pour la première fois plus de 36${NB}h après sa sortie n'a pas de verdict, et ne compte ni dans les rangs ni dans les médianes de ses premiers jours.`],
      ["Décolle", `Le 2e jour ajoute au moins ${pc(T.tiktok)} des vues de J+1 sur TikTok, ${pc(T.youtube)} sur YouTube, ${pc(T.instagram)} sur Instagram.`],
      ["À republier", `Les posts des ${V.REPUBLISH_DAYS} derniers jours. Un post reprogrammé sort de la liste, et y revient si le réseau ne le diffuse toujours pas.`],
      ["Engagement", "J'aime, commentaires, partages et enregistrements, divisés par les vues."],
      ["Part regardée", "Durée moyenne de visionnage, divisée par la durée de la vidéo. TikTok et Instagram seulement."],
      ["Abonnés", "Lus sur les pages publiques de TikTok et de YouTube. Instagram ne les montre pas sans connexion."],
      ["Sur quoi miser", "Les licences se classent par part de posts poussés. Celle qui n'en a que quelques-uns est ramenée vers la moyenne de la chaîne."],
    ];
    return (
      <More summary="Comment lire ces chiffres" className="cr-notes">
        <dl>{notes.map(([name, text]) => <div key={name}><dt>{name}</dt><dd>{text}</dd></div>)}</dl>
      </More>
    );
  }

  // ── Onglet ────────────────────────────────────────────────────────────
  function PanelCreator({ onNavigate }) {
    const s = useBus();   // redessine l'onglet quand une collecte ou une sonde recharge les données
    const stacked = useRoom() >= 3;   // dès 1 080 px, la fiche est sous les instruments
    const raw = window.CREATOR_DATA || {};
    const now = Math.floor(Date.now() / 60000) * 60000;
    const [net, setNet] = useState(readNet);
    // Venu du Brief : l'épisode, le réseau ou la programmation que le geste nommait.
    const [want] = useState(() => { try { return localStorage.getItem("creator-focus") || ""; } catch { return ""; } });
    const [todo, setTodo] = useKept("creator.todo", null, !!want);     // réseau filtré dans « À republier »
    const [open, setOpen] = useKept("creator.open", null, !!want);     // épisode détaillé
    useEffect(() => { crOnOpen(); }, []);
    const eps = useMemo(() => V.build(raw), [raw.episodes, raw.posts, raw.readings, raw.live]);
    const m = useMemo(() => {
      const fresh = V.freshness(raw), vs = V.verdicts(eps, now), o = { verdicts: vs, updatedAt: fresh.updatedAt };
      const last = V.standing(V.curves(eps, "all"));
      // Un réseau que personne n'a relu depuis 36 h (Buffer est seul à lire Instagram)
      // dit la date de ses chiffres : un gain « en 24 h » serait celui d'un autre jour.
      const nets = V.NETWORKS.map((n) => {
        const seen = V.latestReading(eps, n.id), old = seen !== null && now - seen > V.STALE, gain = old ? null : V.gain24(eps, n.id);
        const next = Math.min(...eps.map((ep) => V.slot(ep, n.id)).filter((sl) => sl && V.PENDING.includes(sl.status) && sl.due_at).map((sl) => Date.parse(sl.due_at)));
        return { ...n, gain, views: V.total(eps, n.id, "views"), note: old ? `au ${fmt.dayShort(seen)}` : gain !== null ? `${plus(gain)} en 24${NB}h`
          : V.agg(eps, n.id).live ? "pas de relevé" : isFinite(next) ? `le ${fmt.dayShort(next)}` : "aucun post" };
      });
      const gains = nets.filter((n) => n.gain !== null), seen = V.latestReading(eps);
      return {
        fresh, names: V.subjects(eps), judged: vs.some((v) => v.verdict && now - v.sent <= V.REPUBLISH_DAYS * V.DAY) && !eps.some((ep) => ep.again), vmap: new Map(vs.map((v) => [`${v.ep.slug}|${v.net}`, v])), nets, total: V.total(eps, "all", "views"),
        gain: gains.length ? `${plus(gains.reduce((a, n) => a + n.gain, 0))} en 24${NB}h` : seen ? `au ${fmt.dayShort(seen)}` : "pas encore de relevé", week: V.weekly(eps, "all"),
        days: thirtyDays(V.daily(eps, "all", SPAN, now), now), runs: V.silentRuns(vs), standing: last, newest: !!last && V.isNewest(eps, last.ep, "all"),
        rates: V.pushRates(eps, now, o), lamps: V.lamps(eps, now, o), headline: V.headline(eps, now, o),
        republish: V.toRepublish(eps, now, o), franchises: V.franchises(eps, now, o),
      };
    }, [eps, now]);
    const daily = useMemo(() => ({ days: V.daily(eps, net, SPAN, now), week: V.weekly(eps, net) }), [eps, net, now]);

    const chooseNet = (id) => {
      setNet(id);
      try { localStorage.setItem(NET_KEY, id); } catch { /* navigation privée */ }
    };
    const show = (ep) => setOpen(ep.slug);
    // Un voyant mène au geste : la programmation, les posts à republier, ou l'épisode
    // lui-même quand il décolle ou que ses chiffres sont figés.
    const pick = (lamp) => {
      if (lamp.ep) { show(lamp.ep); return; }
      if (lamp.net) setTodo(lamp.net);
      goTo(lamp.net ? "cr-republish" : "cr-plan");
    };
    useEffect(() => {
      try { localStorage.removeItem("creator-focus"); } catch { /* navigation privée */ }
      const [, kind, id] = want.match(/^(ep|zero|lost)-(.+)$/) || [];
      const lamp = kind === "ep" ? null : m.lamps.find((l) => (want === "queue" ? l.key === "buffer" : !!id && l.net === id));
      if (kind === "ep") setOpen(id); else if (lamp) pick(lamp);
    }, []);

    const at = Math.max(Date.parse(m.fresh.updatedAt) || 0, Date.parse(m.fresh.liveAt) || 0), day = at ? V.dayLabel(at, now) : "";
    const busy = s.refresh.phase === "running", still = V.frozenDays(at, now);   // jours sans relevé
    const said = statusOf(s, at ? `Relevé${NB}${day === "aujourd'hui" ? "" : day.replace(/ /g, NB) + " "}à${NB}${V.clock(at)}` : "Aucun relevé", still);
    const head = (
      <Head title="Chaîne" meta={tied(m.headline)} said={still ? ["creator_sync"] : undefined}
        actions={<>
          <p className="cr-stamp" role="status">{said.long ? <><span aria-hidden="true">{said.stamp}</span><span className="u-sr">{said.long}</span></> : said.stamp}</p>
          <Btn icon="refresh" label={busy ? "Collecte en cours" : "Rafraîchir les chiffres"} busy={busy} onClick={refreshNow} />
        </>}>
        <p className="cr-status" role="status">
          {said.bad || null}{said.bad && onNavigate ? <> <button type="button" className="u-link" onClick={() => onNavigate("sante")}>Ouvrir Santé</button></> : null}
          {!said.bad && !busy && still ? <span className="is-warn">{`Chiffres figés depuis ${still > 1 ? `${still} jours` : "hier"}. `}<button type="button" className="u-link" onClick={refreshNow}>Relancer la collecte</button></span> : null}
        </p>
      </Head>
    );

    if (!eps.length) {
      return (
        <Page className="cr">
          <Band className="cr-dash">{head}</Band>
          <Band on="paper"><Empty icon="channel" title="Aucun épisode pour l'instant">L'onglet se remplit dès qu'un post est programmé dans Buffer, au relevé suivant.</Empty><Notes raw={raw} now={now} /></Band>
        </Page>
      );
    }
    const detail = open && eps.find((ep) => ep.slug === open);
    // La semaine face à la précédente, en jours pleins.
    const move = V.change(m.week), pts = Math.round((move || 0) * 100);
    return (
      <>
        <Page className={cx("is-split cr", stacked && "is-stacked")}>
          <Band className="cr-dash">
            {head}
            <Voyants lamps={m.lamps} onPick={pick} />
            <Glass aria-labelledby="cr-rec-h" className="cr-rec">
              <h2 id="cr-rec-h" className="u-sr">Vues de la chaîne</h2>
              <Stats className="cr-total">
                <Stat big label="vues en tout" value={m.total === null ? NONE : m.total < 1e6 ? fmt.n(m.total) : V.big(m.total)}
                  note={<><span>{m.gain}</span>{move === null ? null : <span><span className="cr-short">{fmt.signed(pts)}{NB}% sur 7{NB}j</span><span className="cr-long">{fmt.n(m.week.last)} sur 7{NB}jours, {pts ? `${Math.abs(pts)}${NB}% de ${pts > 0 ? "plus" : "moins"}` : "autant qu'avant"}</span></span>}</>} />
              </Stats>
              <Tracks days={m.days} runs={m.runs} nets={m.nets} />
              <LastEpisode s={m.standing} newest={m.newest} onOpen={() => goTo("cr-launch")} />
            </Glass>
            <Verdicts eps={eps} vmap={m.vmap} rates={m.rates} now={now} onOpen={show} />
          </Band>
          <Band on="paper" className="cr-sheet">
            <div className="cr-todo">
              <Republish items={m.republish} judged={m.judged} net={todo} onNet={setTodo} onOpen={show} />
              <Plan eps={eps} now={now} onOpen={show} />
            </div>
            <div className="cr-log cr-pane">
              <h2 className="u-h2">Épisodes</h2>
              <div className="cr-scope"><Seg label="Réseau du tableau et des courbes" value={net} onChange={chooseNet} options={NET_CHOICES} /></div>
              <Episodes eps={eps} names={m.names} net={net} vmap={m.vmap} now={now} onOpen={show} />
              <div className="cr-charts">
                <Daily {...daily} net={net} />
                <Launch eps={eps} names={m.names} net={net} />
              </div>
            </div>
            <Figures eps={eps} raw={raw} />
            <div className="cr-next">
              <Franchises rows={m.franchises} />
              <Ideas eps={eps} now={now} />
            </div>
            <Notes raw={raw} now={now} />
          </Band>
        </Page>
        {detail ? <EpisodeSheet ep={detail} vmap={m.vmap} now={now} onClose={() => setOpen(null)} /> : null}
      </>
    );
  }

  window.PanelCreator = PanelCreator;
})();
