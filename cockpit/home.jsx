// Home : Brief du jour. Écran d'atterrissage du cockpit.
//
// Ordre de la page : le poste de pilotage (chaîne, Jobs, ce soir, agenda,
// miroir de la veille), chargé APRÈS le montage, puis la synthèse IA, la
// dernière sélection et les signaux de la semaine. Toute formulation
// temporelle (« d'hier », « cette semaine », une heure) vient de la donnée
// (cockpit/lib/data-loader.js), jamais d'une chaîne écrite ici.

// ── Sélection de la veille ───────────────────────────────────────────
// Confiance réelle de la sélection (pipelines/veille_picks.py), affichée
// uniquement quand elle existe.
const TOP_CONF_LABEL = { high: "sûr", medium: "probable", low: "à voir" };

// Raisons proposées sur un pouce bas. Miroir de Jobs Radar : on demande
// POURQUOI, un pouce nu n'apprend presque rien.
const TOP_DOWN_REASONS = [
  { key: "seen", label: "déjà vu" },
  { key: "off_topic", label: "pas mon sujet" },
  { key: "shallow", label: "trop superficiel" },
  { key: "not_actionable", label: "rien d'actionnable" },
];

// Lecture audio : titre, synthèse et liste du brief, par la voix française
// du navigateur (Web Speech API, aucun service tiers).
function AudioBriefChip({ macro }) {
  const [state, setState] = React.useState("idle"); // idle | speaking
  const text = [
    macro.title ? macro.title + "." : "",
    macro.body || "",
    ...(macro.points || []).map((p) => (p.lead ? p.lead + ". " : "") + p.text),
  ].join(" ").trim();
  const words = text ? text.split(/\s+/).length : 0;
  const est = Math.max(1, Math.round(words / 150));
  const label = state === "speaking" ? "Arrêter" : `Lecture audio · ${est} min`;
  const iconName = state === "speaking" ? "check" : "play";

  function speak(){
    if (!("speechSynthesis" in window) || !text) return;
    const synth = window.speechSynthesis;
    synth.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.lang = "fr-FR";
    u.rate = 1.02;
    u.pitch = 1;
    const fr = synth.getVoices().find((v) => /^fr/i.test(v.lang));
    if (fr) u.voice = fr;
    u.onend = () => setState("idle");
    u.onerror = () => setState("idle");
    synth.speak(u);
    setState("speaking");
  }
  function stop(){
    if ("speechSynthesis" in window) window.speechSynthesis.cancel();
    setState("idle");
  }
  React.useEffect(() => () => stop(), []);
  // Rien à écouter sans synthèse (brief absent ou en échec).
  if (!text || macro.brief_date === null) return null;

  return (
    <button type="button" className="ph-chip" onClick={state === "speaking" ? stop : speak}>
      <Icon name={iconName} size={10} stroke={2} /> {label}
    </button>
  );
}

function estimateReadingTime(text) {
  const words = String(text || "").trim().split(/\s+/).filter(Boolean).length;
  const minutes = Math.max(1, Math.round(words / 230));
  return `${minutes} min`;
}
window.estimateReadingTime = estimateReadingTime;

// Courbe hebdomadaire d'un signal. Une courbe demande deux points au moins :
// avec un seul, le pas valait Infinity et chaque point « NaN,30 ».
// Nom propre au Brief : tous les scripts Babel partagent la portée globale, et
// un second « Sparkline » (onglet Forme) écrasait celui-ci sans bruit.
function BriefSparkline({ values, trend, partial }) {
  const vals = (values || []).map((v) => Number(v) || 0);
  if (vals.length < 2) return null;
  const max = Math.max(...vals, 1);
  const min = Math.min(...vals);
  const w = 100, h = 32;
  const step = w / (vals.length - 1);
  const y = (v) => h - ((v - min) / Math.max(max - min, 1)) * (h - 4) - 2;
  const pts = vals.map((v, i) => `${(i * step).toFixed(2)},${y(v).toFixed(2)}`).join(" ");
  const cls = trend === "rising" ? "sl-rising" : trend === "declining" ? "sl-declining" : trend === "new" ? "sl-new" : "sl-stable";
  return (
    <svg className={`sparkline ${cls}${partial ? " is-partial" : ""}`} viewBox={`0 0 ${w} ${h}`}
      preserveAspectRatio="none" role="img"
      aria-label={`Mentions sur ${vals.length} semaines : ${vals.join(", ")}${partial ? " (semaine en cours)" : ""}`}>
      <polyline points={pts} fill="none" strokeWidth="1.5" />
      <circle cx={(vals.length - 1) * step} cy={y(vals[vals.length - 1])} r="2.5" />
    </svg>
  );
}

function SignalCard({ signal, rank }) {
  const trendLabel = { rising: "EN HAUSSE", new: "NOUVEAU", declining: "EN BAISSE", stable: "STABLE" }[signal.trend] || "STABLE";
  // Le filtre « Récent · 24h » ne masque plus les signaux de la semaine en
  // cours : leur maille est la semaine, pas la journée.
  const isRecent = !!signal.current || signal.trend === "new";
  const history = Array.isArray(signal.history) ? signal.history : [];
  return (
    <article className={`sig-card sig-card--${signal.trend}`} data-recent={isRecent ? "1" : "0"}>
      <div className="sig-card-head">
        <span className="sig-card-rank">#{String(rank + 1).padStart(2, "0")}</span>
        <span className={`sig-card-badge sig-card-badge--${signal.trend}`}>{trendLabel}</span>
        {signal.category ? <span className="sig-card-cat">{signal.category}</span> : null}
      </div>
      <h3 className="sig-card-term">{signal.name}</h3>
      {signal.context ? <p className="sig-card-context">{signal.context}</p> : null}
      <div className="sig-card-foot">
        <div className="sig-card-stats">
          <span className="sig-card-count">{signal.count}</span>
          {/* La fenêtre de comptage vient de signal.week_start, jamais d'un
              adverbe : signal_tracking gèle dès que le pipeline s'arrête. */}
          <span className="sig-card-count-label">
            mentions{signal.week_label ? <><br/>{signal.week_label}</> : null}
          </span>
        </div>
        <div className="sig-card-spark">
          <BriefSparkline values={history} trend={signal.trend} partial={signal.partial} />
          <div className="sig-card-delta">
            {signal.trend === "new" ? <span className="sig-card-delta-new">nouveau signal</span>
              : signal.delta > 0 ? <span className="sig-card-delta-up"><Icon name="arrow_up" size={10} stroke={2.5} />+{signal.delta} vs S-1</span>
              : signal.delta < 0 ? <span className="sig-card-delta-down"><Icon name="arrow_down" size={10} stroke={2.5} />{signal.delta} vs S-1</span>
              : signal.delta === 0 ? <span className="sig-card-delta-flat">stable vs S-1</span>
              : null}
            {signal.partial
              ? <span className="sig-card-delta-window">semaine en cours</span>
              : history.length > 1 ? <span className="sig-card-delta-window">{history.length} sem.</span> : null}
          </div>
        </div>
      </div>
    </article>
  );
}

// Le nombre annoncé suit les cartes reçues (buildMorningCard : l'article et
// un signal, au plus), jamais un compte écrit en dur.
const MORNING_COUNT_LABEL = ["", "Une chose", "Deux choses"];

function MorningCard({ items = [], onNavigate }) {
  if (!items.length) return null;
  const countLabel = MORNING_COUNT_LABEL[items.length] || `${items.length} choses`;
  return (
    <section className="morning">
      <div className="morning-head">
        <div className="morning-eyebrow">{countLabel} à voir</div>
        <h2 className="morning-title">Commence par ça.</h2>
      </div>
      <ol className="morning-list">
        {items.map((it, i) => (
          <li key={i} className="morning-item">
            <span className="morning-num">{String(i + 1).padStart(2, "0")}</span>
            <div className="morning-body">
              <div className="morning-kind">{it.kind}</div>
              <h3 className="morning-item-title">{it.title}</h3>
              <p className="morning-reason">{it.reason}</p>
            </div>
            <button
              type="button"
              className="morning-cta"
              onClick={() => {
                if (it.href && /^https?:\/\//i.test(it.href)) window.open(it.href, "_blank", "noopener,noreferrer");
                else if (it.navigate) onNavigate(it.navigate);
              }}
            >
              {it.cta} <Icon name="arrow_right" size={12} stroke={2} />
            </button>
          </li>
        ))}
      </ol>
    </section>
  );
}

// ── Poste de pilotage ────────────────────────────────────────────────
// Ce que le propriétaire ouvre après avoir atterri sur le Brief (sur 30
// jours : 53 départs vers la chaîne, 8 vers Jobs, 2 vers la Médiathèque),
// résumé en tête de page. Chargé après le montage : il ne retarde jamais
// l'affichage. Une carte dont la source est vide ou en erreur ne s'affiche
// pas ; chacune ouvre son onglet.

// Dernière visite de l'onglet Jobs, posée par cet onglet : millisecondes ou
// date ISO, les deux sont lues. Sans elle, la carte compte sur 7 jours.
function briefJobsLastVisit(){
  try {
    const raw = localStorage.getItem("jobs-last-visit");
    if (!raw) return null;
    const n = Number(raw);
    const t = Number.isFinite(n) && n > 0 ? n : Date.parse(raw);
    return Number.isFinite(t) ? t : null;
  } catch { return null; }
}
// Temps disponible choisi dans la Médiathèque pour la soirée en cours : même
// clé et même règle que l'onglet (avant 2 h, c'est encore la veille au soir).
function briefTonightBudget(nowMs){
  try {
    const raw = JSON.parse(localStorage.getItem("mdt.tonightBudget") || "null");
    const d = new Date(nowMs);
    if (d.getHours() < 2) d.setDate(d.getDate() - 1);
    const p2 = (n) => String(n).padStart(2, "0");
    const day = `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`;
    if (raw && raw.d === day && (raw.b === null || raw.b === 30 || raw.b === 60)) return raw.b;
  } catch {}
  return 60;
}

function useBriefPilot(){
  const [state, setState] = React.useState({});
  React.useEffect(() => {
    const DL = window.cockpitDataLoader;
    if (!DL || !DL.loadPilotChannel) return undefined;
    let alive = true;
    const put = (key, build) => {
      if (!alive) return;
      let value = null;
      try { value = build(); } catch (e) { value = null; }
      setState((s) => ({ ...s, [key]: value }));
    };
    DL.loadPilotChannel()
      .then((rows) => put("channel", () => DL.buildPilotChannel(rows, Date.now())))
      .catch(() => put("channel", () => null));
    DL.loadPilotJobs(briefJobsLastVisit())
      .then((raw) => put("jobs", () => DL.buildPilotJobs(raw, Date.now())))
      .catch(() => put("jobs", () => null));
    const media = DL.loadPilotMedia().catch(() => null);
    const releases = DL.loadPilotReleases().catch(() => null);
    media.then((m) => put("tonight", () => (m ? DL.buildPilotTonight(m, Date.now(), briefTonightBudget(Date.now())) : null)));
    Promise.all([media, releases]).then(([m, r]) => put("agenda", () => DL.buildPilotAgenda({
      franchises: m ? m.franchises : [], entries: m ? m.entries : [],
      mediaReleases: r ? r.media : [], gameReleases: r ? r.games : [],
    }, Date.now())));
    DL.loadPilotMirror()
      .then((row) => put("mirror", () => DL.buildPilotMirror(row, Date.now())))
      .catch(() => put("mirror", () => null));
    return () => { alive = false; };
  }, []);
  return state;
}

const BRIEF_NF = new Intl.NumberFormat("fr-FR");
const briefPlural = (n, one, many) => `${BRIEF_NF.format(n)} ${n > 1 ? many : one}`;

// Coquille commune : un clic n'importe où sur la carte ouvre l'onglet ; le
// bouton « Ouvrir » porte le même geste au clavier.
function BriefPilotCard({ kind, icon, kicker, openLabel, onOpen, tone, children }) {
  const onCard = onOpen ? (e) => {
    if (e.target && e.target.closest && e.target.closest("button, a, summary, details")) return;
    onOpen();
  } : undefined;
  return (
    <article className={`pilot-card pilot-card--${kind}${tone ? " is-" + tone : ""}${onOpen ? " is-clickable" : ""}`} onClick={onCard}>
      <header className="pilot-card-head">
        <span className="pilot-card-kicker"><Icon name={icon} size={12} stroke={2} /> {kicker}</span>
        {onOpen && (
          <button type="button" className="pilot-card-open" onClick={onOpen} aria-label={openLabel}>
            Ouvrir <Icon name="arrow_right" size={11} stroke={2} />
          </button>
        )}
      </header>
      <div className="pilot-card-body">{children}</div>
    </article>
  );
}

const PILOT_TREND_TEXT = { up: "au-dessus", down: "en dessous", flat: "dans la norme" };

function BriefPilotChannel({ view, onOpen }) {
  const v = view.verdict;
  const alerts = view.alerts || [];
  const tone = alerts.some((a) => a.sev === "alert") ? "alert" : alerts.length ? "warn" : null;
  const q = view.queue;
  return (
    <BriefPilotCard kind="channel" icon="play" kicker="Chaîne" openLabel="Ouvrir Once Upon a Nerd" onOpen={onOpen} tone={tone}>
      {v && (
        <div className="pilot-ep">
          <p className="pilot-ep-title">
            <strong>{v.label}</strong>{v.title ? <span className="pilot-ep-name"> · {v.title}</span> : null}
            <span className="pilot-ep-when">publié {v.when}</span>
          </p>
          <ul className="pilot-nets">
            {v.nets.map((n) => (
              <li key={n.id} className={`pilot-net${n.zero ? " is-zero" : ""}`}>
                <span className="pilot-net-name">{n.label}</span>
                {n.status === "sent" ? (
                  <span className="pilot-net-views">
                    {n.views == null ? n.window : (
                      <><strong>{BRIEF_NF.format(n.views)}</strong> {n.views >= 2 ? "vues" : "vue"} <small>{n.window}</small></>
                    )}
                  </span>
                ) : (
                  <span className={`pilot-net-status is-${n.status}`}>{n.status_label}</span>
                )}
                {n.trend && (
                  <span className={`pilot-net-trend is-${n.trend}`}
                    title={`J+1 médian des épisodes précédents : ${BRIEF_NF.format(Math.round(n.median))} vues`}>
                    {PILOT_TREND_TEXT[n.trend]}
                  </span>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}
      {alerts.length > 0 && (
        <ul className="pilot-alerts">
          {alerts.slice(0, 4).map((a, i) => (
            <li key={i} className={`pilot-alert is-${a.sev}`}>{a.text}</li>
          ))}
          {alerts.length > 4 && <li className="pilot-alert is-more">+{alerts.length - 4} autres dans l'onglet</li>}
        </ul>
      )}
      {q && (
        <p className="pilot-foot">
          {briefPlural(q.episodes, "épisode programmé", "épisodes programmés")}, jusqu'à {q.last_label}
        </p>
      )}
    </BriefPilotCard>
  );
}

function BriefPilotJobs({ view, onOpen }) {
  return (
    <BriefPilotCard kind="jobs" icon="target" kicker="Jobs Radar" openLabel="Ouvrir Jobs Radar" onOpen={onOpen}>
      {view.decide > 0 ? (
        <p className="pilot-big">
          <strong>{BRIEF_NF.format(view.decide)}</strong> {view.decide > 1 ? "offres à trancher" : "offre à trancher"}
          <span className="pilot-big-sub">{view.since_label}</span>
        </p>
      ) : view.decide === 0 ? (
        <p className="pilot-line">Rien de nouveau à trancher {view.since_label}.</p>
      ) : null}
      {view.stale > 0 && (
        <p className="pilot-line">
          {briefPlural(view.stale, "candidature", "candidatures")} sans nouvelle depuis plus de 30 jours
        </p>
      )}
      {view.scan_label && <p className="pilot-foot">{view.scan_label}</p>}
    </BriefPilotCard>
  );
}

function BriefPilotTonight({ view, onOpen }) {
  // tonightHeadline() vient de l'onglet Médiathèque (« Ce soir », ou un
  // conseil passé 23 h) ; ses tirets d'incise deviennent une virgule ici.
  const hint = String(view.headline || "").replace(/\s+\p{Pd}\s+/u, ", ");
  return (
    <BriefPilotCard kind="tonight" icon="tv" kicker="Ce soir" openLabel="Ouvrir la Médiathèque" onOpen={onOpen}>
      {hint && hint !== "Ce soir" ? <p className="pilot-line pilot-tonight-hint">{hint}</p> : null}
      <ul className="pilot-picks">
        {view.picks.map((p) => (
          <li key={p.role} className="pilot-pick">
            <span className="pilot-pick-role">{p.role_label}</span>
            <span className="pilot-pick-title">{p.title}</span>
            {p.sub ? <span className="pilot-pick-sub">{p.sub}</span> : null}
          </li>
        ))}
      </ul>
    </BriefPilotCard>
  );
}

const PILOT_KIND_LABEL = { anime: "Anime", tv: "Série", movie: "Film", manga: "Manga", game: "Jeu" };

function BriefPilotAgenda({ view, onOpen }) {
  const rest = (view.total || 0) - view.items.length;
  return (
    <BriefPilotCard kind="agenda" icon="calendar" kicker="Agenda des sorties">
      <ol className="pilot-agenda">
        {view.items.map((it) => (
          <li key={it.key}>
            <button type="button" className="pilot-agenda-item" onClick={() => onOpen(it.target)}
              aria-label={`${it.title}, ${it.detail}, ${it.label} (${it.date_label}). Ouvrir ${it.target === "gaming" ? "Gaming" : "la Médiathèque"}`}>
              <span className={`pilot-agenda-when${it.days === 0 ? " is-today" : it.days === 1 ? " is-soon" : ""}`}>{it.label}</span>
              <span className="pilot-agenda-main">
                <span className="pilot-agenda-title">{it.title}</span>
                <span className="pilot-agenda-detail">
                  {PILOT_KIND_LABEL[it.kind] || it.kind} · {it.detail} · {it.date_label}
                </span>
              </span>
            </button>
          </li>
        ))}
      </ol>
      {rest > 0 && <p className="pilot-foot">+{rest} plus loin dans l'année</p>}
    </BriefPilotCard>
  );
}

// Le résumé du miroir est du HTML écrit par une routine distante : filtré par
// DOMPurify (paragraphes et emphases seulement), et rendu en texte si le
// filtre n'est pas chargé. Jamais de HTML brut.
function BriefPilotMirror({ view, onOpen }) {
  const clean = window.DOMPurify && window.DOMPurify.sanitize
    ? window.DOMPurify.sanitize(view.html || "", { ALLOWED_TAGS: ["p", "strong", "em", "br"], ALLOWED_ATTR: [] })
    : null;
  return (
    <article className="pilot-card pilot-card--mirror">
      <details className="pilot-mirror">
        <summary className="pilot-mirror-sum">
          <span className="pilot-card-kicker"><Icon name="moon" size={12} stroke={2} /> {view.label}</span>
          <span className="pilot-mirror-teaser">{view.teaser}</span>
          <Icon name="chevron_down" size={12} stroke={2} />
        </summary>
        <div className="pilot-mirror-body">
          {clean != null
            ? <div className="pilot-mirror-html" dangerouslySetInnerHTML={{ __html: clean }} />
            : <p>{view.text}</p>}
          <div className="pilot-mirror-foot">
            {view.written ? <span className="pilot-mirror-written">Écrit {view.written}</span> : <span />}
            <button type="button" className="pilot-mirror-open" onClick={onOpen}>
              Ouvrir le Miroir du soir <Icon name="arrow_right" size={11} stroke={2} />
            </button>
          </div>
        </div>
      </details>
    </article>
  );
}

function BriefPilot({ onNavigate }) {
  const p = useBriefPilot();
  const open = (card, target) => {
    try { window.track && window.track("pilot_card_opened", { card, target }); } catch {}
    onNavigate(target);
  };
  const cards = [];
  if (p.channel) cards.push(<BriefPilotChannel key="channel" view={p.channel} onOpen={() => open("channel", "creator")} />);
  if (p.jobs) cards.push(<BriefPilotJobs key="jobs" view={p.jobs} onOpen={() => open("jobs", "jobs")} />);
  if (p.tonight) cards.push(<BriefPilotTonight key="tonight" view={p.tonight} onOpen={() => open("tonight", "mediatheque")} />);
  if (p.agenda) cards.push(<BriefPilotAgenda key="agenda" view={p.agenda} onOpen={(target) => open("agenda", target)} />);
  if (p.mirror) cards.push(<BriefPilotMirror key="mirror" view={p.mirror} onOpen={() => open("mirror", "evening")} />);
  if (!cards.length) return null;
  return (
    <section className="pilot" aria-labelledby="pilot-title">
      {/* Pas un titre : le premier titre de la page reste celui du hero. */}
      <p id="pilot-title" className="pilot-title">Poste de pilotage</p>
      <div className="pilot-grid">{cards}</div>
    </section>
  );
}

// ── Synthèse du brief ────────────────────────────────────────────────
// Le paragraphe entier, puis la liste « Ce qui change pour toi », rendue en
// texte (aucune balise du brief n'atteint le DOM). Sur mobile et en hero
// compact, la synthèse se replie derrière « Lire toute la synthèse ».
function BriefSynthesis({ macro, open, onToggle, collapsible = true }) {
  const points = macro.points || [];
  const long = collapsible && (String(macro.body || "").length > 420 || points.length > 0);
  return (
    <div className={`brief-synth${open ? " is-open" : ""}${long ? " is-long" : ""}`}>
      <p className="hero-body brief-synth-body">{macro.body}</p>
      {points.length > 0 && (
        <section className="brief-points" aria-label={macro.points_title || "Ce qui change pour toi"}>
          {macro.points_title && <h2 className="brief-points-title">{macro.points_title}</h2>}
          <ul className="brief-points-list">
            {points.map((p, i) => (
              <li key={i} className="brief-point">
                {p.lead ? <strong className="brief-point-lead">{p.lead}</strong> : null}
                {p.lead && p.text ? " " : null}
                {p.text ? <span className="brief-point-text">{p.text}</span> : null}
              </li>
            ))}
          </ul>
        </section>
      )}
      {long && (
        <button type="button" className="brief-synth-more" aria-expanded={open} onClick={onToggle}>
          {open ? "Réduire la synthèse" : `Lire toute la synthèse${points.length ? ` · ${points.length} points` : ""}`}
          <Icon name={open ? "chevron_up" : "chevron_down"} size={12} stroke={2} />
        </button>
      )}
    </div>
  );
}

// Préfixés : tous les scripts Babel partagent la portée globale.
const briefLowerFirst = (s) => (s ? s.charAt(0).toLowerCase() + s.slice(1) : s);
const briefUpperFirst = (s) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);

function Home({ theme, data, onNavigate, recentOnly, setRecentOnly }) {
  const macro = data.macro || {};
  const top = data.top || [];
  const signals = data.signals || [];
  const stats = data.stats || {};
  const date = data.date || {};
  // Corpus de démonstration (file://) : pas de bloc `selection`, on le déduit.
  const selection = data.selection || {
    picked: top.some((t) => t.picked), label: "Sélection", note: null, age: null,
  };
  const morningItems = data.morning_card || [];
  // Semaine réellement mesurée par signal_tracking. Repli sur le présent
  // uniquement quand le corpus de démonstration ne la fournit pas.
  const signalsWeek = data.signals_week || { week: null, when: null, verb: "Ce qui émerge", current: true };

  const [readTop, setReadTop] = React.useState({});
  const toggleRead = (rank) => {
    const wasRead = !!readTop[rank];
    setReadTop({ ...readTop, [rank]: !wasRead });
    if (!wasRead) {
      try { window.track && window.track("top_card_collapsed", { rank }); } catch {}
    }
  };
  // ── Vote sur la sélection ──────────────────────────────────
  // Le verdict remonte dans article_feedback, que veille_picks.py relit pour
  // réécrire user_profile.veille_pref_rules.
  const [votes, setVotes] = React.useState(() => {
    const m = {};
    (data.article_feedback || []).forEach((f) => { m[f.article_id] = f.verdict; });
    return m;
  });
  const [askReason, setAskReason] = React.useState(null);

  async function sendVote(card, verdict, reason) {
    const articleId = card && card._id;
    if (!articleId) return;
    const prev = votes[articleId];
    setVotes((v) => ({ ...v, [articleId]: verdict }));
    setAskReason(null);
    try {
      const res = await fetch(window.SUPABASE_URL + "/rest/v1/article_feedback?on_conflict=article_id", {
        method: "POST",
        headers: { ...window.sb.headers, "Content-Type": "application/json",
                   "Prefer": "resolution=merge-duplicates" },
        body: JSON.stringify([{
          article_id: articleId, verdict, reason: reason || null,
          // Date de la sélection votée, pas du jour du vote : le matin, c'est
          // celle d'hier qui est à l'écran.
          pick_date: card.pick_date || new Date().toISOString().slice(0, 10),
        }]),
      });
      if (!res.ok) throw new Error("feedback " + res.status);
      window.track && window.track("veille_feedback", { verdict, reason: reason || null });
    } catch (e) {
      // Rollback : un vote qu'on croit enregistré et qui ne l'est pas fausse
      // silencieusement le recalibrage.
      setVotes((v) => { const n = { ...v }; if (prev) n[articleId] = prev; else delete n[articleId]; return n; });
      window.cockpitToast && window.cockpitToast("Vote non enregistré, réessaie.", { kind: "error" });
    }
  }

  const [undoState, setUndoState] = React.useState(null);
  // undoState = { previousMap, count, timer } | null
  React.useEffect(() => () => {
    if (undoState && undoState.timer) clearTimeout(undoState.timer);
  }, [undoState]);
  const markAllRead = () => {
    try {
      const previousMap = JSON.parse(localStorage.getItem("read-articles") || "{}");
      const newMap = { ...previousMap };
      const ids = top.map((t) => t._id || t.id).filter(Boolean);
      ids.forEach((id) => { newMap[id] = { ts: Date.now() }; });
      localStorage.setItem("read-articles", JSON.stringify(newMap));
      setReadTop(Object.fromEntries(top.map((t) => [t.rank, true])));
      if (undoState && undoState.timer) clearTimeout(undoState.timer);
      const timer = setTimeout(() => setUndoState(null), 6000);
      setUndoState({ previousMap, count: ids.length, timer });
    } catch {}
  };
  const undoMarkAll = () => {
    if (!undoState) return;
    clearTimeout(undoState.timer);
    try {
      localStorage.setItem("read-articles", JSON.stringify(undoState.previousMap));
      setReadTop({});
    } catch {}
    setUndoState(null);
  };
  const [viewMode, setViewMode] = React.useState(() => {
    try { return localStorage.getItem("home-view-mode") || "full"; } catch { return "full"; }
  });
  React.useEffect(() => {
    try { localStorage.setItem("home-view-mode", viewMode); } catch {}
  }, [viewMode]);

  const [heroCompact, setHeroCompact] = React.useState(() => {
    try { return localStorage.getItem("cockpit-hero-compact") === "1"; }
    catch { return false; }
  });
  const toggleHeroCompact = () => {
    setHeroCompact((v) => {
      const next = !v;
      try { localStorage.setItem("cockpit-hero-compact", next ? "1" : "0"); } catch {}
      try { window.track && window.track("hero_compact_toggled", { state: next ? "compact" : "full" }); } catch {}
      return next;
    });
  };
  const [synthOpen, setSynthOpen] = React.useState(false);

  const lastVisitTs = React.useMemo(() => {
    try {
      const v = Number(localStorage.getItem("cockpit-last-visit-ts"));
      return Number.isFinite(v) && v > 0 ? v : null;
    } catch { return null; }
  }, []);
  React.useEffect(() => {
    try { localStorage.setItem("cockpit-last-visit-ts", String(Date.now())); } catch {}
  }, []);
  const visitDelta = React.useMemo(() => {
    if (!lastVisitTs) return null;
    const diffH = (Date.now() - lastVisitTs) / 3600000;
    if (diffH < 0.5) return null;
    if (diffH < 18) return { h: Math.round(diffH), kind: "today" };
    return { h: Math.round(diffH), kind: "yesterday" };
  }, [lastVisitTs]);
  const newTopItems = React.useMemo(() => {
    if (!lastVisitTs) return [];
    return top.filter((t) => {
      const ts = t.fetch_iso ? new Date(t.fetch_iso).getTime() : null;
      return ts && ts > lastVisitTs;
    });
  }, [lastVisitTs, top]);
  const newSinceVisit = lastVisitTs ? newTopItems.length : null;
  const useDeltaHero = !!(visitDelta && visitDelta.h < 18 && newSinceVisit > 0);
  const truncate60 = (s) => (!s ? "" : s.length > 60 ? s.slice(0, 60).trimEnd() + "…" : s);
  React.useEffect(() => {
    if (!useDeltaHero) return;
    try { window.track && window.track("hero_delta_shown", { newSinceVisit, hours: visitDelta.h }); } catch {}
  }, [useDeltaHero]);

  // État « à jour » : seulement si une sélection existe ET qu'elle est
  // entièrement lue. Avant, il s'affichait aussi sur une sélection vide (28
  // atterrissages sur 68 en 30 jours), avec deux idées du corpus de démo.
  const isRead = (t) => !!readTop[t.rank] || t.unread === false;
  const isZeroState = top.length > 0 && top.every((t) => t.picked) && top.every(isRead);
  const [showSelection, setShowSelection] = React.useState(false);
  React.useEffect(() => {
    if (!isZeroState) return;
    try { window.track && window.track("zero_state_shown", { pick_age_days: selection.age == null ? null : selection.age }); } catch {}
  }, [isZeroState]);

  // Les anciens boutons menaient à l'onglet « Top du jour », qui affiche la
  // même sélection : on descend désormais sur le bloc du Brief.
  const goToSelection = () => {
    const el = document.getElementById("brief-selection");
    if (!el) return;
    const det = el.querySelector("details");
    if (det) det.open = true;
    el.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  const veilleAction = (
    <button type="button" className="link-more" onClick={() => onNavigate("updates")}>
      Toute la veille <Icon name="arrow_right" size={12} stroke={2} />
    </button>
  );
  const signalsAction = (
    <button type="button" className="link-more" onClick={() => onNavigate("signals")}>
      Voir tous <Icon name="arrow_right" size={12} stroke={2} />
    </button>
  );
  // La note « voici les derniers articles arrivés » n'a de sens que s'il y en a.
  const selectionKicker = selection.label
    + (selection.note && (selection.picked || top.length > 0) ? ` · ${selection.note}` : "");
  const selectionTitle = selection.picked
    ? `${top.length} incontournable${top.length > 1 ? "s" : ""}, choisi${top.length > 1 ? "s" : ""} pour toi`
    : top.length ? "Les derniers articles arrivés" : "Aucun article récent";
  // Résumé du repli mobile : la date de la sélection, en court (le titre du
  // bloc, qui la porte en entier, n'est pas rendu sous 760 px).
  const selectionShort = !selection.picked || selection.age == null ? null
    : selection.age <= 0 ? "du jour"
    : selection.age === 1 ? "d'hier"
    : selection.date ? "du " + (() => {
        const [y, m, d] = String(selection.date).split("-").map(Number);
        return new Date(y, m - 1, d).toLocaleDateString("fr-FR", { day: "numeric", month: "short" });
      })()
    : null;
  const selectionHint = (selectionShort ? selectionShort + " · " : "") + `${top.length} article${top.length > 1 ? "s" : ""}`;
  const articlesCount = macro.articles_summarized || stats.articles_today || 0;
  const browseLabel = articlesCount > 0 ? `Parcourir les ${articlesCount} articles` : "Ouvrir la Veille IA";

  const heroKickerMeta = (
    <>
      {articlesCount > 0 && (
        <span className="hero-kicker-meta">
          {articlesCount} articles synthétisés{macro.reading_time ? ` · lecture ${macro.reading_time}` : ""}
        </span>
      )}
      {macro.failed_note && <span className="hero-kicker-meta hero-kicker-warn"> · {macro.failed_note}</span>}
    </>
  );

  return (
    <div className="home" data-theme-vibe={theme.id}>
      {/* PAGE HEADER */}
      <header className="ph">
        <div className="ph-left">
          <span className="ph-eyebrow">{date.week} · {date.day_of_year}</span>
          <span className="ph-sep">/</span>
          <strong className="ph-title">Brief du jour</strong>
          <span className="ph-sep">·</span>
          <span className="ph-date">{date.long}</span>
        </div>
        <div className="ph-right">
          <AudioBriefChip macro={macro} />
          {top.length > 0 && (
            <button type="button" className="ph-chip ph-chip--primary" onClick={markAllRead}>
              <Icon name="check" size={13} stroke={2.5} /> Tout marqué lu
            </button>
          )}
        </div>
      </header>

      <BriefPilot onNavigate={onNavigate} />

      {morningItems.length > 0 && (
        <div className="home-toggle" role="tablist" aria-label="Vue d'accueil">
          <button type="button" role="tab" aria-selected={viewMode === "morning"}
            className={`home-toggle-btn ${viewMode === "morning" ? "is-active" : ""}`}
            onClick={() => setViewMode("morning")}>Morning Card</button>
          <button type="button" role="tab" aria-selected={viewMode === "full"}
            className={`home-toggle-btn ${viewMode === "full" ? "is-active" : ""}`}
            onClick={() => setViewMode("full")}>Brief complet</button>
        </div>
      )}

      {viewMode === "morning" && morningItems.length > 0 ? (
        <MorningCard items={morningItems} onNavigate={onNavigate} />
      ) : (<>

      {/* ── HERO : la synthèse du brief ─────────────────────────── */}
      <section className={`hero ${heroCompact ? "is-compact" : ""}`}>
        <div className="hero-frame">
          <button type="button" className="hero-compact-toggle" onClick={toggleHeroCompact}
            title={heroCompact ? "Hero plein format" : "Hero compact"}
            aria-label={heroCompact ? "Étendre le hero" : "Réduire le hero"}
            aria-pressed={heroCompact}>
            <Icon name={heroCompact ? "chevron_down" : "chevron_up"} size={12} stroke={2} />
            {heroCompact ? "Plein" : "Compact"}
          </button>
          <div className="hero-col-main">
            <div className="hero-kicker">
              <span className="kicker-dot" />
              {visitDelta ? (
                <>
                  Depuis ta dernière visite · {visitDelta.h} h
                  {newSinceVisit != null && (
                    <span className="hero-kicker-meta">
                      {" "}· {newSinceVisit} {newSinceVisit > 1 ? "nouveaux articles" : "nouvel article"} · {articlesCount} au total
                    </span>
                  )}
                  {/* Le compteur porte sur les articles ; la synthèse affichée
                      dessous peut, elle, dater d'hier. */}
                  {macro.dateline && <span className="hero-kicker-meta"> · {macro.dateline}</span>}
                  {macro.failed_note && <span className="hero-kicker-meta hero-kicker-warn"> · {macro.failed_note}</span>}
                </>
              ) : (
                <>
                  {/* macro.kicker vaut « Brief d'hier » ou « Brief du lundi
                      17 août » quand le dernier brief valide n'est pas du jour. */}
                  {macro.kicker}
                  {(articlesCount > 0 || macro.failed_note) && <span className="hero-kicker-sep">·</span>}
                  {heroKickerMeta}
                </>
              )}
            </div>
            {useDeltaHero ? (
              <>
                <h1 className="hero-title">
                  {newSinceVisit} {newSinceVisit === 1 ? "nouveauté" : "nouveautés"} depuis {visitDelta.h} h.
                </h1>
                <ul className="hero-delta-list">
                  {newTopItems.slice(0, 4).map((t, i) => (
                    <li key={t._id || t.id || `delta-${i}`}>
                      <span className="src">{t.source}</span>
                      <span className="ttl">{truncate60(t.title)}</span>
                      <span className="score">{t.section}</span>
                    </li>
                  ))}
                  {newTopItems.length > 4 && (
                    <li className="hero-delta-more">+ {newTopItems.length - 4} autres</li>
                  )}
                </ul>
                <div className="hero-actions">
                  <button type="button" className="btn btn--primary" onClick={goToSelection}>
                    {newSinceVisit === 1 ? "Lire la nouveauté" : `Lire les ${Math.min(newSinceVisit, 4)} nouveautés`}
                    <Icon name="arrow_right" size={14} stroke={2} />
                  </button>
                  <button type="button" className="btn btn--ghost" onClick={() => onNavigate("updates")}>
                    {browseLabel}
                  </button>
                </div>
                <details className="hero-macro-collapse">
                  <summary>Voir la synthèse complète</summary>
                  <h2 className="hero-title">{macro.title}</h2>
                  <BriefSynthesis macro={macro} open={true} collapsible={false} />
                </details>
              </>
            ) : (
              <>
                <h1 className="hero-title">{macro.title}</h1>
                <BriefSynthesis macro={macro} open={synthOpen} onToggle={() => setSynthOpen((v) => !v)} />
                <div className="hero-actions">
                  {top.length > 0 && (
                    <button type="button" className="btn btn--primary" onClick={goToSelection}>
                      {selection.picked ? `Lire la sélection (${top.length})` : "Voir les derniers articles"}
                      <Icon name="arrow_right" size={14} stroke={2} />
                    </button>
                  )}
                  <button type="button" className="btn btn--ghost" onClick={() => onNavigate("updates")}>
                    {browseLabel}
                  </button>
                </div>
              </>
            )}
          </div>

          <div className="hero-col-side">
            <div className="hero-todo">
              <div className="hero-todo-label">À lire</div>
              <div className="hero-todo-num">{stats.unread_total ?? stats.articles_today ?? 0}</div>
              {/* De quel jour sont ces articles, et de quelle semaine ces
                  signaux : sinon le chiffre se lit comme un compte du jour. */}
              <div className="hero-todo-unit">
                {stats.articles_label || "articles non lus"} · {stats.signals_rising ?? 0} signaux à regarder
                {signalsWeek.when ? ` (${signalsWeek.when})` : ""}
              </div>
              {top.length > 0 && (
                <button type="button" className="btn btn--primary btn--sm hero-todo-cta" onClick={goToSelection}>
                  Voir la sélection <Icon name="arrow_right" size={12} stroke={2} />
                </button>
              )}
            </div>
            <div className="hero-meta">
              <div className="hero-meta-item">
                {/* Plus de « Prochain brief : demain 06:00 » : le brief arrive
                    l'après-midi. On dit quand il est réellement arrivé. */}
                <span className="hero-meta-label">{stats.brief_label || "Dernier brief reçu"}</span>
                <span className="hero-meta-val">{stats.brief_received || "aucun"}</span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {recentOnly && !useDeltaHero && (
        <div className="hero-recent-microcopy" role="note">
          <span>Mode récent · seuls les articles de moins de 24 h et les signaux de la semaine sont visibles.</span>
          <button type="button" className="hero-recent-link"
            onClick={() => { if (typeof setRecentOnly === "function") setRecentOnly(false); }}>Voir tout</button>
        </div>
      )}

      {/* ── DERNIÈRE SÉLECTION ──────────────────────────────────── */}
      <div id="brief-selection" className="brief-anchor">
      {isZeroState && !showSelection ? (
        <section className="block block--zero">
          <div className="zero-state">
            <div className="zero-state-eyebrow">À jour</div>
            <h2 className="zero-state-title">Tu as lu toute la {briefLowerFirst(selection.label)}.</h2>
            <p className="zero-state-body">
              {selection.note ? briefUpperFirst(selection.note) + "." : "Le reste de la veille attend dans l'onglet Veille IA."}
            </p>
            <div className="zero-state-actions">
              <button type="button" className="btn btn--ghost btn--sm" onClick={() => setShowSelection(true)}>
                Revoir la sélection
              </button>
              <button type="button" className="btn btn--ghost btn--sm" onClick={() => onNavigate("updates")}>
                Parcourir la veille <Icon name="arrow_right" size={12} stroke={2} />
              </button>
            </div>
          </div>
        </section>
      ) : (
      <PanelSection
        sectionClass="block"
        summary={selection.picked ? "Sélection" : "Derniers articles"}
        hint={selectionHint}
        head={
          <div className="block-head">
            <div>
              <div className="section-kicker">{selectionKicker}</div>
              <h2 className="section-title">{selectionTitle}</h2>
            </div>
            {veilleAction}
          </div>
        }
        actions={veilleAction}
      >
        {top.length === 0 ? (
          <p className="brief-empty">Aucun article arrivé ces deux dernières semaines.</p>
        ) : (
        <div className="top-grid">
          {top.map((t) => {
            const url = t._url || t.url;
            const hasUrl = !!(url && /^https?:\/\//i.test(url));
            const markRead = () => {
              try {
                const id = t._id || t.id;
                if (id) {
                  const rm = JSON.parse(localStorage.getItem("read-articles") || "{}");
                  rm[id] = { ts: Date.now() };
                  localStorage.setItem("read-articles", JSON.stringify(rm));
                }
              } catch {}
              if (!readTop[t.rank]) toggleRead(t.rank);
            };
            const openArticle = () => {
              if (!hasUrl) return;
              markRead();
              window.open(url, "_blank", "noopener,noreferrer");
            };
            const ts = t.fetch_iso ? new Date(t.fetch_iso).getTime() : null;
            // Récent : arrivé il y a moins de 24 h, ou dernière sélection pas
            // encore lue (le matin, c'est celle d'hier qui est la plus neuve).
            const isRecent = !!(ts && Date.now() - ts < 86400000) || (t.picked && t.unread && !readTop[t.rank]);
            return (
            <article
              key={t.rank}
              className={`top-card ${readTop[t.rank] ? "is-read" : t.unread ? "is-unread" : ""} top-card--rank${t.rank}`}
              data-recent={isRecent ? "1" : "0"}
              onClick={openArticle}
              onContextMenu={(e) => { e.preventDefault(); toggleRead(t.rank); }}
              title={readTop[t.rank] ? "clic droit pour marquer comme non lu" : null}
              style={hasUrl ? { cursor: "pointer" } : null}
            >
              <div className="top-card-rail">
                <span className="top-rank">{String(t.rank).padStart(2, "0")}</span>
                {t.picked && t.confidence && (
                  <span className={`top-conf top-conf--${t.confidence}`}
                    title={`Confiance de la sélection : ${TOP_CONF_LABEL[t.confidence]}`}>
                    {TOP_CONF_LABEL[t.confidence]}
                  </span>
                )}
              </div>
              <div className="top-card-body">
                <div className="top-meta">
                  <span className="top-reading">{estimateReadingTime((t.summary || "") + " " + (t.title || ""))}</span>
                  <span className="top-source">{t.source}</span>
                  <span className="top-section">{t.section}</span>
                  <span className="top-date">{t.date}</span>
                  {t.unread && !readTop[t.rank] && <span className="top-unread-dot" />}
                </div>
                <h3 className="top-title">
                  {/* Le titre est un vrai lien : atteignable au clavier, ouvert
                      par le navigateur, et compté par la télémétrie des liens. */}
                  {hasUrl ? (
                    <a className="top-title-link" href={url} target="_blank" rel="noopener noreferrer"
                      onClick={(e) => { e.stopPropagation(); markRead(); }}>{t.title}</a>
                  ) : t.title}
                </h3>
                {/* Le « pourquoi toi » passe avant le résumé : c'est ce qui
                    justifie que cet article soit là plutôt qu'un autre. */}
                {t.why && <p className="top-why">{t.why}</p>}
                <p className="top-summary">{t.summary}</p>
                <div className="top-card-foot" onClick={(e) => e.stopPropagation()}>
                  <div className="top-tags">
                    {(t.tags || []).map((tag) => <span key={tag} className="top-tag">{tag}</span>)}
                  </div>
                  <div className="top-actions">
                    {t.picked && (
                      <span className="top-vote" role="group" aria-label="Cette sélection était-elle bonne ?">
                        <button type="button"
                          className={`card-action card-action--up${votes[t._id] === "up" ? " is-on" : ""}`}
                          aria-pressed={votes[t._id] === "up"}
                          aria-label="Bonne sélection"
                          title="Bonne sélection"
                          onClick={() => sendVote(t, "up")}>
                          <Icon name="thumbs_up" size={12} stroke={2} />
                        </button>
                        <button type="button"
                          className={`card-action card-action--down${votes[t._id] === "down" ? " is-on" : ""}`}
                          aria-pressed={votes[t._id] === "down"}
                          aria-expanded={askReason === t._id}
                          aria-label="Mauvaise sélection"
                          title="Mauvaise sélection"
                          onClick={() => setAskReason(askReason === t._id ? null : t._id)}>
                          <Icon name="thumbs_down" size={12} stroke={2} />
                        </button>
                      </span>
                    )}
                  </div>
                </div>
                {/* Le motif du rejet, pas seulement le rejet : c'est lui qui
                    permet de réécrire les règles de sélection. */}
                {askReason === t._id && (
                  <div className="top-reasons" onClick={(e) => e.stopPropagation()}>
                    <span className="top-reasons-label">Pourquoi&nbsp;?</span>
                    {TOP_DOWN_REASONS.map((r) => (
                      <button type="button" key={r.key} className="top-reason"
                        onClick={() => sendVote(t, "down", r.key)}>
                        {r.label}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </article>
            );
          })}
        </div>
        )}
      </PanelSection>
      )}
      </div>

      {/* ── SIGNAUX DE LA SEMAINE ───────────────────────────────── */}
      <PanelSection
        sectionClass="block"
        summary="Signaux faibles"
        hint={`${signals.length} signal${signals.length > 1 ? "s" : ""}${signalsWeek.week ? " · " + signalsWeek.week : ""}`}
        head={
          <div className="block-head">
            <div>
              {/* Numéro et formule de semaine dérivés de signal_tracking. */}
              <div className="section-kicker">
                Signaux faibles{signalsWeek.week ? ` · ${signalsWeek.week}` : ""}
              </div>
              <h2 className="section-title">
                {signalsWeek.verb}{signalsWeek.when ? <><br/>{signalsWeek.when}</> : null}
              </h2>
            </div>
            {signalsAction}
          </div>
        }
        actions={signalsAction}
      >
        {signals.length ? (
          <div className="sig-grid sig-grid--wide">
            {signals.slice(0, 4).map((s, i) => <SignalCard key={s.name} signal={s} rank={i} />)}
          </div>
        ) : (
          <p className="brief-empty">Aucun signal relevé sur les huit dernières semaines.</p>
        )}
      </PanelSection>

      </>)}

      <footer className="home-foot">
        <span>Brief généré par Gemini Flash-Lite</span>
      </footer>

      {undoState && (
        <div className="ph-undo-toast" role="status">
          <span>{undoState.count} articles marqués lus</span>
          <button type="button" className="ph-undo-btn" onClick={undoMarkAll}>Annuler</button>
        </div>
      )}
    </div>
  );
}

window.Home = Home;
