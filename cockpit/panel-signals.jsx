// ═══════════════════════════════════════════════════════════════
// PANEL SIGNAUX FAIBLES
// ─────────────────────────────────────────────
// Hiérarchie éditoriale :
//   1. Hero : semaine de référence (calculée), méta-stats sur les termes
//      présents cette semaine
//   2. Watchlist : les signaux suivis
//   3. « À surveiller » : nouveaux et en hausse de la semaine
//   4. Vues : éditoriale (groupes par catégorie), cycle de hype, co-occurrences
//
// Un terme absent de la semaine de référence n'est ni « nouveau » ni « en
// hausse » : il porte sa dernière semaine d'apparition et sort des
// compteurs, de la sélection et des deux graphes.
// ═══════════════════════════════════════════════════════════════

const { useState: useStateSg, useMemo: useMemoSg, useEffect: useEffectSg } = React;

// Stockage local : un navigateur privé peut refuser l'accès, le panel doit
// s'afficher quand même.
function sigStoreGet(key, fallback) {
  try { const v = localStorage.getItem(key); return v == null ? fallback : v; } catch { return fallback; }
}
function sigStoreSet(key, value) {
  try { localStorage.setItem(key, value); } catch {}
}
function sigSafeHref(url) {
  return typeof url === "string" && /^https?:\/\//i.test(url) ? url : null;
}
function sigPlural(n, one, many) { return n > 1 ? many : one; }

// Signal à ouvrir à l'arrivée (pastille d'une idée). Gardé quelques secondes
// au niveau du module : le panel est monté deux fois quand ses données
// arrivent, le second montage ne doit pas perdre la cible.
let sigPendingFocus = null;

const SIG_WINDOWS = [4, 8, 12];
const SIG_DEFAULT_POSITIONS = { seed: 0.12, emerging: 0.35, hype: 0.55, plateau: 0.92, declining: 0.78 };

function sigTrendLabel(trend, inProgress) {
  if (trend === "absent") return inProgress ? "pas encore vu" : "absent";
  return { rising: "en hausse", new: "nouveau", declining: "en baisse", stable: "stable" }[trend] || "stable";
}

// Libellés d'axe : ceux de la fenêtre calculée par le loader (dates réelles).
// Faute d'axe (données anciennes en cache), pas de libellé plutôt qu'un faux.
function sigAxisLabels(SIG, n) {
  const axis = Array.isArray(SIG && SIG.weeks) ? SIG.weeks.slice(-n) : [];
  const labels = axis.map(a => (a && a.label) || "");
  while (labels.length < n) labels.unshift("");
  return labels;
}

// ── Grand graphe de mentions (détail d'un signal) ────────────
function SignalGraph({ history, trend, labels }) {
  const W = 520, H = 140, PAD_L = 36, PAD_R = 12, PAD_T = 12, PAD_B = 22;
  const n = history.length;
  const max = Math.max(...history, 1);
  const step = (W - PAD_L - PAD_R) / Math.max(n - 1, 1);
  const y = (v) => PAD_T + (H - PAD_T - PAD_B) * (1 - v / max);
  const x = (i) => PAD_L + i * step;
  const points = history.map((v, i) => `${x(i)},${y(v)}`).join(" ");
  const area = `M ${x(0)},${H - PAD_B} L ${points.split(" ").join(" L ")} L ${x(n - 1)},${H - PAD_B} Z`;
  const gridY = [0.25, 0.5, 0.75, 1].map((p) => PAD_T + (H - PAD_T - PAD_B) * p);
  const first = labels.find(Boolean) || "";
  const last = labels[n - 1] || "";
  const summary = `Mentions par semaine${first && last ? `, de ${first} à ${last}` : ""} : ${history.join(", ")}`;
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className={`sig-graph-svg sig-graph--${trend}`} preserveAspectRatio="none" role="img" aria-label={summary}>
      {gridY.map((gy, i) => (
        <line key={i} className="sig-graph-baseline" x1={PAD_L} x2={W - PAD_R} y1={gy} y2={gy} />
      ))}
      <text x={6} y={PAD_T + 8} className="sig-graph-axis">{max}</text>
      <text x={6} y={H - PAD_B} className="sig-graph-axis">0</text>
      <path d={area} className="sig-graph-area" />
      <polyline points={points} className="sig-graph-line" />
      {history.map((v, i) => (
        <circle key={i} cx={x(i)} cy={y(v)} className={`sig-graph-dot ${i === n - 1 ? "sig-graph-dot--last" : ""}`} />
      ))}
      {labels.map((label, i) => {
        if (!label) return null;
        if (i === 0 || i === n - 1 || (i % 3 === 0 && n - 1 - i >= 2)) {
          return <text key={i} x={x(i)} y={H - 6} textAnchor="middle" className="sig-graph-axis">{label}</text>;
        }
        return null;
      })}
      <text x={x(n - 1) + 8} y={y(history[n - 1]) + 4} className="sig-graph-label">{history[n - 1]}</text>
    </svg>
  );
}

// ── Sparkline des lignes ─────────────────────────────────────
function MiniSpark({ history, trend }) {
  const W = 100, H = 28;
  const max = Math.max(...history, 1);
  const n = history.length;
  const step = W / Math.max(n - 1, 1);
  const y = (v) => H * (1 - v / max);
  const pts = history.map((v, i) => `${i * step},${y(v)}`).join(" ");
  const color = trend === "rising" ? "var(--positive)"
    : trend === "new" ? "var(--brand)"
    : trend === "declining" ? "var(--neutral)"
    : trend === "absent" ? "var(--tx3)"
    : "var(--tx2)";
  return (
    <svg viewBox={`0 0 ${W} ${H}`} width={W} height={H} style={{ overflow: "visible" }} aria-hidden="true">
      <polyline points={pts} fill="none" stroke={color} strokeWidth="1.4" strokeLinejoin="round" />
      <circle cx={(n - 1) * step} cy={y(history[n - 1])} r="2.8" fill={color} stroke="var(--surface)" strokeWidth="1.5" />
    </svg>
  );
}

// ── Écart sur 4 semaines (ou statut) ─────────────────────────
const SIG_DELTA_TITLE = "Mentions des 4 dernières semaines comparées aux 4 précédentes";
function DeltaChip({ signal }) {
  if (signal.trend === "absent") {
    return <span className="sig-row-count-delta sig-row-count-delta--absent">vu en {signal.last_seen}</span>;
  }
  if (signal.trend === "new") return <span className="sig-row-count-delta sig-row-count-delta--new">nouveau</span>;
  if (signal.delta == null) return <span className="sig-row-count-delta">stable</span>;
  if (signal.delta > 0) {
    return <span className="sig-row-count-delta sig-row-count-delta--up" title={SIG_DELTA_TITLE}>↑ +{signal.delta} sur 4 sem.</span>;
  }
  if (signal.delta < 0) {
    return <span className="sig-row-count-delta sig-row-count-delta--down" title={SIG_DELTA_TITLE}>↓ {signal.delta} sur 4 sem.</span>;
  }
  return <span className="sig-row-count-delta" title={SIG_DELTA_TITLE}>stable</span>;
}

// ── Une source : domaine + titre de l'article (lien externe) ──
function SignalSource({ source, meta }) {
  const domain = source.domain || source.who || "";
  const text = (meta && meta.title) || source.hint || source.what || "";
  const href = sigSafeHref(source.href);
  const body = (
    <>
      <strong className="sig-source-domain">{domain}</strong>
      {text ? <span className="sig-source-title">{text}</span> : null}
    </>
  );
  return (
    <li className="sig-source">
      <span className="sig-source-week">{source.when}</span>
      <span className="sig-source-text">
        {href
          ? <a className="sig-source-link" href={href} target="_blank" rel="noopener noreferrer">{body}</a>
          : body}
      </span>
    </li>
  );
}

// ── Détail déplié d'un signal ────────────────────────────────
function SignalDetail({ signal, labels, windowWeeks, inProgress, onNavigate }) {
  const [titles, setTitles] = useStateSg({});
  // Titres des articles, lus à l'ouverture : signal_tracking ne garde que les URL.
  useEffectSg(() => {
    const dl = window.cockpitDataLoader;
    const urls = (signal.sources || []).map(s => sigSafeHref(s.href)).filter(Boolean);
    if (!urls.length || !dl || typeof dl.signalSourceTitles !== "function") return undefined;
    let alive = true;
    dl.signalSourceTitles(urls).then(map => { if (alive && map) setTitles(map); }).catch(() => {});
    return () => { alive = false; };
  }, [signal.id]);

  const handleSeeVeille = () => {
    sigStoreSet("veille-prefill-query", signal.name);
    if (onNavigate) onNavigate("search");
  };
  const historyShown = signal.history.slice(-windowWeeks);
  const sources = signal.sources || [];
  const weekState = signal.trend === "absent"
    ? (inProgress ? `pas encore vu cette semaine · dernier relevé en ${signal.last_seen}` : `absent cette semaine · dernier relevé en ${signal.last_seen}`)
    : `${signal.count} ${sigPlural(signal.count, "mention", "mentions")} cette semaine`;
  return (
    <div className="sig-detail">
      <div className="sig-detail-left">
        <div>
          <div className="sig-detail-label">Mentions par semaine · {windowWeeks} semaines</div>
          <div className="sig-detail-graph">
            <SignalGraph history={historyShown} trend={signal.trend} labels={labels} />
            <div className="sig-detail-graph-meta">
              <span>première apparition · {signal.first_seen_full || signal.first_seen || "inconnue"}</span>
              <span>{weekState}</span>
            </div>
          </div>
        </div>
      </div>

      <div className="sig-detail-right">
        <div>
          <div className="sig-detail-label">
            {sources.length
              ? `${sources.length} ${sigPlural(sources.length, "article source", "articles sources")} · semaine ${signal.last_seen || ""}`
              : "Aucun article source relevé"}
          </div>
          {sources.length > 0 && (
            <ul className="sig-detail-sources">
              {sources.map((s, i) => <SignalSource key={i} source={s} meta={titles[s.href]} />)}
            </ul>
          )}
        </div>
        <div className="sig-detail-actions">
          <button type="button" className="btn btn--ghost" onClick={handleSeeVeille}>
            <Icon name="arrow_right" size={14} stroke={1.75} /> Voir la veille filtrée
          </button>
        </div>
      </div>
    </div>
  );
}

// ── Ligne d'un groupe ────────────────────────────────────────
function SignalRow({ signal, rank, open, onToggle, watched, onWatch, windowWeeks, labels, inProgress, onNavigate }) {
  const onKey = (e) => {
    if (e.target !== e.currentTarget) return;
    if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onToggle(); }
  };
  const absent = signal.trend === "absent";
  return (
    <React.Fragment>
      <div
        className={`sig-row ${open ? "is-open" : ""} ${absent ? "is-absent" : ""}`}
        onClick={onToggle}
        onKeyDown={onKey}
        role="button"
        tabIndex={0}
        aria-expanded={open}
        aria-label={`${signal.name}, ${sigTrendLabel(signal.trend, inProgress)}`}
      >
        <div className="sig-row-rank">
          <span className="sig-row-rank-num">#{String(rank).padStart(2, "0")}</span>
        </div>
        <div className="sig-row-term">
          <span className="sig-row-term-name">{signal.name}</span>
          <span className={`sig-row-term-trend sig-row-term-trend--${signal.trend}`}>
            <span className="sig-row-term-trend-dot" />
            {absent
              ? `${sigTrendLabel(signal.trend, inProgress)} · vu en ${signal.last_seen}`
              : `${sigTrendLabel(signal.trend, inProgress)}${signal.first_seen ? ` · depuis ${signal.first_seen}` : ""}`}
          </span>
        </div>
        <div className="sig-row-spark">
          <MiniSpark history={signal.history.slice(-windowWeeks)} trend={signal.trend} />
        </div>
        <div className="sig-row-count">
          <span className="sig-row-count-val">{absent ? 0 : signal.count}</span>
          <DeltaChip signal={signal} />
        </div>
        <div className="sig-row-watch">
          <button
            type="button"
            className={`sig-row-watch-btn ${watched ? "is-watched" : ""}`}
            onClick={(e) => { e.stopPropagation(); onWatch(); }}
            onKeyDown={(e) => e.stopPropagation()}
            aria-pressed={watched}
            aria-label={watched ? `Retirer ${signal.name} de la watchlist` : `Suivre ${signal.name}`}
            title={watched ? "Retirer de la watchlist" : "Ajouter à la watchlist"}
          >
            <Icon name="bookmark" size={14} stroke={1.75} />
          </button>
        </div>
      </div>
      {open && (
        <SignalDetail signal={signal} labels={labels} windowWeeks={windowWeeks} inProgress={inProgress} onNavigate={onNavigate} />
      )}
    </React.Fragment>
  );
}

// ── Carte « À surveiller » ───────────────────────────────────
function PriorityCell({ signal, rank, onOpen, inProgress }) {
  return (
    <button type="button" className="sig-pri-cell" onClick={onOpen}>
      <div className="sig-pri-cell-top">
        <span className="sig-pri-cell-rank">#{String(rank).padStart(2, "0")}</span>
        <span className={`sig-row-term-trend sig-row-term-trend--${signal.trend}`}>
          <span className="sig-row-term-trend-dot" />
          {sigTrendLabel(signal.trend, inProgress)}
        </span>
        <span className="sig-pri-cell-cat">{signal.category}</span>
      </div>
      <div className="sig-pri-cell-term">{signal.name}</div>
      <div className="sig-pri-cell-foot">
        <div className="sig-pri-cell-count">
          <strong>{signal.count}</strong>{sigPlural(signal.count, "mention", "mentions")} · <DeltaChip signal={signal} />
        </div>
        <div className="sig-pri-cell-spark">
          <MiniSpark history={signal.history.slice(-8)} trend={signal.trend} />
        </div>
      </div>
    </button>
  );
}

// ═══════════════════════════════════════════════════════════════
//  WATCHLIST : les signaux suivis, avec leur courbe
// ═══════════════════════════════════════════════════════════════
function WatchlistPanel({ signals, watched, onToggle, onOpen, onClear, inProgress }) {
  const watchedSignals = signals.filter(s => watched.includes(s.id));

  if (watchedSignals.length === 0) {
    return (
      <div className="sig-watch-empty">
        <div>
          <div className="sig-watch-empty-kicker">Watchlist</div>
          <div className="sig-watch-empty-body">
            Clique sur l'icône <Icon name="bookmark" size={12} stroke={1.75} /> d'un signal pour le suivre : il restera ici, avec sa courbe, d'une visite à l'autre.
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="sig-watch">
      <div className="sig-watch-head">
        <div>
          <h2 className="sig-watch-title">Ta watchlist</h2>
          <span className="sig-watch-sub">{watchedSignals.length} {sigPlural(watchedSignals.length, "signal suivi", "signaux suivis")}</span>
        </div>
        <button type="button" className="btn btn--ghost sig-watch-clear" onClick={onClear}>
          <Icon name="x" size={13} stroke={1.75} /> Vider
        </button>
      </div>

      <div className="sig-watch-items">
        {watchedSignals.map(s => (
          <div
            key={s.id}
            className={`sig-watch-item ${s.trend === "absent" ? "is-absent" : ""}`}
            role="button"
            tabIndex={0}
            onClick={() => onOpen(s.id)}
            onKeyDown={(e) => {
              if (e.target !== e.currentTarget) return;
              if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onOpen(s.id); }
            }}
            aria-label={`Ouvrir ${s.name}`}
          >
            <div className="sig-watch-item-top">
              <span className={`sig-row-term-trend sig-row-term-trend--${s.trend}`}>
                <span className="sig-row-term-trend-dot" />
                {sigTrendLabel(s.trend, inProgress)}
              </span>
              <button
                type="button"
                className="sig-watch-item-remove"
                onClick={(e) => { e.stopPropagation(); onToggle(s.id); }}
                onKeyDown={(e) => e.stopPropagation()}
                aria-label={`Retirer ${s.name} de la watchlist`}
                title="Retirer"
              >
                <Icon name="x" size={12} stroke={1.75} />
              </button>
            </div>
            <div className="sig-watch-item-name">{s.name}</div>
            <div className="sig-watch-item-meta">
              <span>{s.trend === "absent" ? `vu en ${s.last_seen}` : `${s.count} ${sigPlural(s.count, "mention", "mentions")}`}</span>
              <span className="sig-watch-item-meta-sep">·</span>
              <span>{s.category}</span>
            </div>
            <div className="sig-watch-item-spark">
              <MiniSpark history={s.history.slice(-8)} trend={s.trend} />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

// ═══════════════════════════════════════════════════════════════
//  CYCLE DE HYPE : maturité × momentum
// ═══════════════════════════════════════════════════════════════

// Courbe canonique y(x), x ∈ [0,1] : montée, pic, creux, remontée.
function hypeCurveY(x) {
  if (x <= 0.55) {
    const t = x / 0.55;
    return 0.82 - 0.72 * (1 - Math.cos(Math.PI * t)) / 2;
  } else if (x <= 0.78) {
    const t = (x - 0.55) / 0.23;
    return 0.10 + 0.62 * (1 - Math.cos(Math.PI * t)) / 2;
  } else {
    const t = (x - 0.78) / 0.22;
    return 0.72 - 0.30 * (1 - Math.cos(Math.PI * t)) / 2;
  }
}

function HypeCycleView({ signals, positions, onOpen, watched }) {
  const W = 1000, H = 540;
  const PAD_L = 60, PAD_R = 60, PAD_T = 40, PAD_B = 80;
  const innerW = W - PAD_L - PAD_R;
  const innerH = H - PAD_T - PAD_B;
  const pos = positions || SIG_DEFAULT_POSITIONS;

  const curvePoints = [];
  for (let i = 0; i <= 100; i++) {
    const x = i / 100;
    curvePoints.push(`${PAD_L + x * innerW},${PAD_T + hypeCurveY(x) * innerH}`);
  }
  const curvePath = `M ${curvePoints.join(" L ")}`;

  // Placement : par maturité, étalé dans une bande, étiquettes en quinconce.
  const pts = useMemoSg(() => {
    const buckets = {};
    signals.forEach(s => {
      if (!buckets[s.maturity]) buckets[s.maturity] = [];
      buckets[s.maturity].push(s);
    });
    const bandWidths = { seed: 0.10, emerging: 0.14, hype: 0.22, plateau: 0.10, declining: 0.08 };
    const placed = [];
    Object.entries(buckets).forEach(([maturity, list]) => {
      const sorted = [...list].sort((a, b) => (b.delta ?? 0) - (a.delta ?? 0));
      const base = pos[maturity] ?? 0.5;
      const band = bandWidths[maturity] ?? 0.10;
      sorted.forEach((s, i) => {
        const t = sorted.length === 1 ? 0.5 : i / (sorted.length - 1);
        const x = base - band / 2 + t * band;
        const momOffset = Math.max(-0.05, Math.min(0.08, (s.delta ?? 0) / 350));
        const y = hypeCurveY(x) - momOffset;
        const slot = i % 4;
        const labelDy = slot === 0 ? -16 : slot === 1 ? -34 : slot === 2 ? -52 : 22;
        placed.push({ s, x, y, labelDy });
      });
    });
    return placed;
  }, [signals]);

  const phases = [
    { x: 0.10, label: "Innovation" },
    { x: 0.30, label: "Émergence" },
    { x: 0.55, label: "Pic de hype" },
    { x: 0.78, label: "Désillusion" },
    { x: 0.95, label: "Plateau" },
  ];

  const [hoverId, setHoverId] = useStateSg(null);

  if (!signals.length) {
    return <p className="sig-view-empty">Aucun terme relevé cette semaine : rien à placer sur le cycle.</p>;
  }

  return (
    <div className="sig-hype">
      <div className="sig-hype-head">
        <h2 className="sig-hype-title">Cycle de <em>hype</em></h2>
        <span className="sig-hype-sub">Maturité × momentum · {signals.length} {sigPlural(signals.length, "signal positionné", "signaux positionnés")}</span>
      </div>

      <div className="sig-hype-canvas">
        <svg viewBox={`0 0 ${W} ${H}`} className="sig-hype-svg" preserveAspectRatio="xMidYMid meet" role="img" aria-label="Cycle de hype des termes de la semaine">
          <defs>
            <linearGradient id="hype-bg-grad" x1="0" x2="1" y1="0" y2="0">
              <stop offset="0%" stopColor="var(--brand)" stopOpacity="0.05" />
              <stop offset="55%" stopColor="var(--positive)" stopOpacity="0.06" />
              <stop offset="78%" stopColor="var(--neutral)" stopOpacity="0.05" />
              <stop offset="100%" stopColor="var(--tx)" stopOpacity="0.03" />
            </linearGradient>
          </defs>

          <line x1={PAD_L} y1={H - PAD_B} x2={W - PAD_R} y2={H - PAD_B} className="sig-hype-axis" />
          <line x1={PAD_L} y1={PAD_T} x2={PAD_L} y2={H - PAD_B} className="sig-hype-axis" />
          <text x={PAD_L} y={H - 20} className="sig-hype-axislabel">Maturité →</text>
          <text x={PAD_L} y={PAD_T - 14} className="sig-hype-axislabel">↑ Momentum (attention)</text>

          <path d={curvePath + ` L ${W - PAD_R},${H - PAD_B} L ${PAD_L},${H - PAD_B} Z`} fill="url(#hype-bg-grad)" />
          <path d={curvePath} className="sig-hype-curve" />

          {phases.map((p, i) => {
            const cx = PAD_L + p.x * innerW;
            return (
              <g key={i}>
                <line x1={cx} y1={H - PAD_B} x2={cx} y2={H - PAD_B + 6} className="sig-hype-axis" />
                <text x={cx} y={H - PAD_B + 22} textAnchor="middle" className="sig-hype-phase">{p.label}</text>
              </g>
            );
          })}

          <g>
            <line
              x1={PAD_L + 0.55 * innerW} y1={PAD_T + hypeCurveY(0.55) * innerH - 8}
              x2={PAD_L + 0.55 * innerW} y2={PAD_T + hypeCurveY(0.55) * innerH - 18}
              className="sig-hype-peaktick"
            />
            <text x={PAD_L + 0.55 * innerW} y={PAD_T + hypeCurveY(0.55) * innerH - 24} textAnchor="middle" className="sig-hype-peaklabel">
              PIC
            </text>
          </g>

          {pts.map(({ s, x, y, labelDy }) => {
            const cx = PAD_L + x * innerW;
            const cy = PAD_T + y * innerH;
            const r = 4 + Math.min(10, s.count / 6);
            const isHover = hoverId === s.id;
            const isWatch = watched.includes(s.id);
            return (
              <g key={s.id}
                 className={`sig-hype-pt sig-hype-pt--${s.trend} ${isHover ? "is-hover" : ""} ${isWatch ? "is-watch" : ""}`}
                 onMouseEnter={() => setHoverId(s.id)}
                 onMouseLeave={() => setHoverId(null)}
                 onClick={() => onOpen(s.id)}
                 style={{ cursor: "pointer" }}>
                <circle cx={cx} cy={cy} r={r} className="sig-hype-pt-halo" />
                <circle cx={cx} cy={cy} r={r * 0.55} className="sig-hype-pt-core" />
                <line x1={cx} y1={cy} x2={cx} y2={cy + labelDy + 4} className="sig-hype-pt-leader" />
                <text x={cx} y={cy + labelDy} textAnchor="middle" className="sig-hype-pt-label">{s.name}</text>
              </g>
            );
          })}
        </svg>

        <div className="sig-hype-legend">
          <span className="sig-hype-legend-item"><span className="sig-hype-legend-dot sig-hype-legend-dot--rising" /> en hausse</span>
          <span className="sig-hype-legend-item"><span className="sig-hype-legend-dot sig-hype-legend-dot--new" /> nouveau</span>
          <span className="sig-hype-legend-item"><span className="sig-hype-legend-dot sig-hype-legend-dot--declining" /> en baisse</span>
          <span className="sig-hype-legend-item sig-hype-legend-item--end">Taille · mentions de la semaine</span>
        </div>
      </div>

      <p className="sig-hype-note">
        <strong>Lecture :</strong> la position vient de l'âge du terme (sa première apparition) et de sa pente sur
        huit semaines. Le pic = saturation d'attention ; après, désillusion puis plateau productif. <em>Idéal :</em> capter
        entre émergence et pic.
      </p>
    </div>
  );
}

// ═══════════════════════════════════════════════════════════════
//  CO-OCCURRENCES : termes qui partagent des articles cette semaine
// ═══════════════════════════════════════════════════════════════
function CoOccurGraph({ signals, onOpen, watched }) {
  const W = 1000, H = 620;
  const cx = W / 2, cy = H / 2;

  const layout = useMemoSg(() => {
    const cats = [...new Set(signals.map(s => s.category))];
    const angleMap = {};
    cats.forEach((c, i) => { angleMap[c] = (i / Math.max(cats.length, 1)) * Math.PI * 2; });
    const grouped = {};
    signals.forEach(s => { (grouped[s.category] = grouped[s.category] || []).push(s); });
    const nodes = {};
    const maxCount = Math.max(1, ...signals.map(s => s.count));
    Object.entries(grouped).forEach(([cat, list]) => {
      const baseAngle = angleMap[cat];
      const spread = Math.PI / Math.max(cats.length, 1) * 0.9;
      const sorted = [...list].sort((a, b) => b.count - a.count);
      sorted.forEach((s, i) => {
        const t = sorted.length === 1 ? 0.5 : i / (sorted.length - 1);
        const angle = baseAngle - spread / 2 + t * spread;
        const dist = 120 + (1 - s.count / maxCount) * 180;
        nodes[s.id] = { s, x: cx + Math.cos(angle) * dist, y: cy + Math.sin(angle) * dist };
      });
    });
    return { nodes, cats, angleMap };
  }, [signals]);

  const edges = useMemoSg(() => {
    const seen = new Set();
    const list = [];
    signals.forEach(s => {
      (s.related || []).forEach(rid => {
        const key = [s.id, rid].sort().join("|");
        if (seen.has(key)) return;
        seen.add(key);
        if (!layout.nodes[s.id] || !layout.nodes[rid]) return;
        list.push({ a: s.id, b: rid });
      });
    });
    return list;
  }, [signals, layout]);

  const [hoverId, setHoverId] = useStateSg(null);

  const catLabels = layout.cats.map(cat => {
    const angle = layout.angleMap[cat];
    return { cat, x: cx + Math.cos(angle) * 320, y: cy + Math.sin(angle) * 320 };
  });

  const neighborIds = useMemoSg(() => {
    if (!hoverId) return new Set();
    const set = new Set([hoverId]);
    edges.forEach(e => {
      if (e.a === hoverId) set.add(e.b);
      if (e.b === hoverId) set.add(e.a);
    });
    return set;
  }, [hoverId, edges]);

  if (signals.length < 2) {
    return <p className="sig-view-empty">Pas assez de termes relevés cette semaine pour tracer des co-occurrences.</p>;
  }

  return (
    <div className="sig-graph">
      <div className="sig-graph-head">
        <h2 className="sig-graph-title">Co-occurrences</h2>
        <span className="sig-graph-sub">
          Termes qui partagent des articles cette semaine · {edges.length} {sigPlural(edges.length, "lien", "liens")} entre {signals.length} signaux
        </span>
      </div>

      <div className="sig-graph-canvas">
        <svg viewBox={`0 0 ${W} ${H}`} className="sig-graph-svg2" preserveAspectRatio="xMidYMid meet" role="img" aria-label="Graphe des termes qui apparaissent dans les mêmes articles">
          {[140, 220, 300].map(r => (
            <circle key={r} cx={cx} cy={cy} r={r} className="sig-graph-guide" />
          ))}
          {catLabels.map(({ cat, x, y }) => (
            <text key={cat} x={x} y={y} textAnchor="middle" className="sig-graph-catlabel">{cat}</text>
          ))}
          {edges.map((e, i) => {
            const a = layout.nodes[e.a], b = layout.nodes[e.b];
            if (!a || !b) return null;
            const active = !hoverId || (neighborIds.has(e.a) && neighborIds.has(e.b));
            return <line key={i} x1={a.x} y1={a.y} x2={b.x} y2={b.y} className={`sig-graph-edge ${active ? "is-active" : "is-dim"}`} />;
          })}
          {Object.values(layout.nodes).map(({ s, x, y }) => {
            const r = 5 + Math.min(12, s.count / 5);
            const active = !hoverId || neighborIds.has(s.id);
            const isWatch = watched.includes(s.id);
            return (
              <g key={s.id}
                 className={`sig-graph-node sig-graph-node--${s.trend} ${active ? "is-active" : "is-dim"} ${isWatch ? "is-watch" : ""}`}
                 onMouseEnter={() => setHoverId(s.id)}
                 onMouseLeave={() => setHoverId(null)}
                 onClick={() => onOpen(s.id)}
                 style={{ cursor: "pointer" }}>
                <circle cx={x} cy={y} r={r} className="sig-graph-node-halo" />
                <circle cx={x} cy={y} r={r * 0.55} className="sig-graph-node-core" />
                <text x={x} y={y + r + 14} textAnchor="middle" className="sig-graph-node-label">{s.name}</text>
              </g>
            );
          })}
        </svg>

        <div className="sig-hype-legend">
          <span className="sig-hype-legend-item"><span className="sig-hype-legend-dot sig-hype-legend-dot--rising" /> en hausse</span>
          <span className="sig-hype-legend-item"><span className="sig-hype-legend-dot sig-hype-legend-dot--new" /> nouveau</span>
          <span className="sig-hype-legend-item"><span className="sig-hype-legend-dot sig-hype-legend-dot--declining" /> en baisse</span>
          <span className="sig-hype-legend-item sig-hype-legend-item--end">Survole un nœud pour isoler son groupe</span>
        </div>
      </div>

      <p className="sig-hype-note">
        <strong>Lecture :</strong> un lien = deux termes cités par au moins deux mêmes articles cette semaine.
        Les groupes révèlent des <em>thèmes</em>, souvent plus parlants qu'un terme isolé.
      </p>
    </div>
  );
}

// ═══════════════════════════════════════════════════════════════
//  MAIN PANEL
// ═══════════════════════════════════════════════════════════════
function exportSignalsCSV(signals) {
  if (!signals || !signals.length) return;
  const esc = (v) => {
    const s = v == null ? "" : String(v);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const cols = ["id", "name", "category", "trend", "mention_count", "delta_4w", "first_seen_iso", "last_seen_iso"];
  const header = cols.join(",");
  const rows = signals.map(s => cols.map(c => esc(s[c])).join(",")).join("\n");
  const csv = "﻿" + header + "\n" + rows; // BOM pour Excel FR
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `signals-${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 500);
}

const SIG_TREND_ORDER = { new: 0, rising: 1, stable: 2, declining: 3, absent: 4 };

function PanelSignals({ data, onNavigate }) {
  const SIG = window.SIGNALS_DATA || { signals: [] };
  const allSignals = Array.isArray(SIG.signals) ? SIG.signals : [];
  const inProgress = !!SIG.week_in_progress;
  const currentSignals = useMemoSg(() => allSignals.filter(s => s.trend !== "absent"), [allSignals]);

  // ── Préférences (persistées) ────────────────────────────
  const [windowWeeks, setWindowWeeks] = useStateSg(() => {
    const w = parseInt(sigStoreGet("sig.window", "12"), 10);
    return SIG_WINDOWS.includes(w) ? w : 12;
  });
  const [view, setView] = useStateSg(() => {
    const v = sigStoreGet("sig.view", "editorial");
    return ["editorial", "hype", "graph"].includes(v) ? v : "editorial";
  });
  useEffectSg(() => sigStoreSet("sig.window", String(windowWeeks)), [windowWeeks]);
  useEffectSg(() => sigStoreSet("sig.view", view), [view]);

  // ── Watchlist ───────────────────────────────────────────
  const [watched, setWatched] = useStateSg(() => {
    try { const v = JSON.parse(sigStoreGet("sig.watch", "[]")); return Array.isArray(v) ? v : []; }
    catch { return []; }
  });
  const toggleWatch = (id) => {
    setWatched((w) => {
      const next = w.includes(id) ? w.filter(x => x !== id) : [...w, id];
      sigStoreSet("sig.watch", JSON.stringify(next));
      return next;
    });
  };
  const clearWatch = () => { setWatched([]); sigStoreSet("sig.watch", "[]"); };
  const watchedCount = allSignals.filter(s => watched.includes(s.id)).length;

  // ── Filtre de tendance ──────────────────────────────────
  const [trendFilter, setTrendFilter] = useStateSg("all");
  const counts = useMemoSg(() => ({
    all: allSignals.length,
    rising: allSignals.filter(s => s.trend === "rising").length,
    new: allSignals.filter(s => s.trend === "new").length,
    declining: allSignals.filter(s => s.trend === "declining").length,
    absent: allSignals.filter(s => s.trend === "absent").length,
  }), [allSignals]);
  const filtered = trendFilter === "all" ? allSignals : allSignals.filter(s => s.trend === trendFilter);

  // ── « À surveiller » : nouveaux puis plus fortes hausses, présents seulement ─
  const priorityPicks = useMemoSg(() => currentSignals
    .filter(s => s.trend === "rising" || s.trend === "new")
    .sort((a, b) => {
      if (a.trend === "new" && b.trend !== "new") return -1;
      if (b.trend === "new" && a.trend !== "new") return 1;
      return (b.delta ?? b.count) - (a.delta ?? a.count);
    })
    .slice(0, 4), [currentSignals]);

  // ── Groupes par catégorie ───────────────────────────────
  const grouped = useMemoSg(() => {
    const g = {};
    filtered.forEach(s => { (g[s.category] = g[s.category] || []).push(s); });
    Object.values(g).forEach(arr => arr.sort((a, b) => {
      const t = (SIG_TREND_ORDER[a.trend] ?? 9) - (SIG_TREND_ORDER[b.trend] ?? 9);
      if (t !== 0) return t;
      return (b.count - a.count) || ((b.last_count || 0) - (a.last_count || 0));
    }));
    return g;
  }, [filtered]);
  const categories = Object.keys(grouped).sort((a, b) =>
    grouped[b].filter(s => s.trend !== "absent").length - grouped[a].filter(s => s.trend !== "absent").length
    || grouped[b].length - grouped[a].length);

  const labels = sigAxisLabels(SIG, windowWeeks);

  // ── Ligne ouverte ───────────────────────────────────────
  const [openId, setOpenId] = useStateSg(null);
  const openSignal = (id) => {
    setView("editorial");
    setTrendFilter("all");
    setOpenId(id);
    setTimeout(() => {
      const sel = window.CSS && CSS.escape ? CSS.escape(id) : String(id).replace(/"/g, "");
      const el = document.querySelector(`[data-sig-id="${sel}"]`);
      if (el) el.scrollIntoView({ block: "center", behavior: "smooth" });
    }, 80);
  };

  // Arrivée ciblée depuis un autre écran (pastille de signal d'une idée).
  useEffectSg(() => {
    const name = sigStoreGet("signals-focus-name", "");
    if (name) {
      try { localStorage.removeItem("signals-focus-name"); } catch {}
      sigPendingFocus = { name: String(name), at: Date.now() };
    }
    if (!sigPendingFocus || Date.now() - sigPendingFocus.at > 5000) return;
    const wanted = sigPendingFocus.name.toLowerCase();
    const match = allSignals.find(s => String(s.name || "").toLowerCase() === wanted);
    if (match) openSignal(match.id);
  }, []);

  const filters = [
    { id: "all", label: "Tout" },
    { id: "rising", label: "En hausse" },
    { id: "new", label: "Nouveaux" },
    { id: "declining", label: "En baisse" },
    { id: "absent", label: inProgress ? "Pas encore vus" : "Absents" },
  ];
  const views = [
    { id: "editorial", label: "Éditorial" },
    { id: "hype", label: "Cycle de hype" },
    { id: "graph", label: "Co-occurrences" },
  ];

  // ── Hero : semaine de référence et fraîcheur, tirées des données ─
  const weekLine = SIG.week
    ? `${SIG.week}${SIG.week_start ? `, semaine du ${new Date(SIG.week_start + "T00:00:00Z").toLocaleDateString("fr-FR", { day: "numeric", month: "long", timeZone: "UTC" })}` : ""}${inProgress ? " (en cours)" : ""}`
    : "aucune semaine relevée";
  const behind = Number(SIG.weeks_behind || 0);

  if (!allSignals.length) {
    return (
      <div className="panel-page" data-screen-label="Signaux faibles">
        <div className="panel-hero">
          <div className="panel-hero-eyebrow">Signaux faibles · {weekLine}</div>
          <h1 className="panel-hero-title">Détecteur d'<em>opportunités</em>.</h1>
          <p className="panel-hero-sub">
            Aucun terme relevé pour l'instant. La veille quotidienne compte, dans tes sources, les mentions
            d'un dictionnaire de termes IA ; ils apparaîtront ici après son prochain passage.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="panel-page" data-screen-label="Signaux faibles">

      {/* ── HERO ─────────────────────────────────────────── */}
      <div className="panel-hero">
        <div className="panel-hero-eyebrow">
          Signaux faibles · {weekLine}
        </div>
        <h1 className="panel-hero-title">
          Détecteur d'<em>opportunités</em>.<br/>
          Ce qui monte avant le mainstream.
        </h1>
        <p className="panel-hero-sub">
          {currentSignals.length} {sigPlural(currentSignals.length, "terme relevé", "termes relevés")} cette semaine
          {counts.absent > 0 ? `, ${counts.absent} ${sigPlural(counts.absent, "autre vu", "autres vus")} ces ${SIG.window_weeks || 12} dernières semaines mais ${inProgress ? "pas encore" : "pas"} cette semaine` : ""}.
          Chaque jour, la veille compte leurs mentions dans tes sources à partir d'un dictionnaire de termes IA ;
          ce qui gagne ou perd en fréquence d'une semaine à l'autre remonte ici.
        </p>
        {behind >= 2 && (
          <p className="sig-stale" role="status">
            Rien de plus récent que la semaine {SIG.week} en base (il y a {behind} semaines) : ces chiffres ne décrivent pas la semaine en cours.
          </p>
        )}

        <div className="sig-herometa">
          <div className="sig-herometa-stat">
            <span className="sig-herometa-val sig-herometa-val--up">{counts.rising}</span>
            <span>en hausse</span>
          </div>
          <div className="sig-herometa-stat">
            <span className="sig-herometa-val sig-herometa-val--new">{counts.new}</span>
            <span>nouveaux cette sem.</span>
          </div>
          <div className="sig-herometa-stat">
            <span className="sig-herometa-val sig-herometa-val--down">{counts.declining}</span>
            <span>en baisse</span>
          </div>
          <div className="sig-herometa-stat">
            <span className="sig-herometa-val">{watchedCount}</span>
            <span>dans ta watchlist</span>
          </div>
        </div>
      </div>

      {/* ── WATCHLIST ───────────────────────────────────── */}
      <WatchlistPanel
        signals={allSignals}
        watched={watched}
        onToggle={toggleWatch}
        onOpen={openSignal}
        onClear={clearWatch}
        inProgress={inProgress}
      />

      {/* ── À SURVEILLER ───────────────────────────────── */}
      <div className="sig-priority">
        <div className="sig-priority-head">
          <h2 className="sig-priority-title">À surveiller <em>cette semaine</em></h2>
          <span className="sig-priority-sub">
            {priorityPicks.length ? `Nouveaux et en hausse · ${priorityPicks.length} ${sigPlural(priorityPicks.length, "signal", "signaux")}` : "Nouveaux et en hausse"}
          </span>
        </div>
        {priorityPicks.length > 0 ? (
          <div className="sig-priority-grid">
            {priorityPicks.map((s, i) => (
              <PriorityCell key={s.id} signal={s} rank={i + 1} onOpen={() => openSignal(s.id)} inProgress={inProgress} />
            ))}
          </div>
        ) : (
          <p className="sig-priority-empty">
            Aucun terme nouveau ou en hausse cette semaine{inProgress ? " pour l'instant" : ""}.
          </p>
        )}
      </div>

      {/* ── CHOIX DE LA VUE ────────────────────────────── */}
      <div className="sig-viewswitch">
        <div className="sig-viewswitch-label" id="sig-view-label">Vue</div>
        <div className="sig-viewswitch-group" role="group" aria-labelledby="sig-view-label">
          {views.map(v => (
            <button
              key={v.id}
              type="button"
              className={`sig-viewswitch-btn ${view === v.id ? "is-active" : ""}`}
              aria-pressed={view === v.id}
              onClick={() => setView(v.id)}
            >
              {v.label}
            </button>
          ))}
        </div>
      </div>

      {view === "hype" && (
        <HypeCycleView
          signals={currentSignals}
          positions={SIG.maturity_positions}
          onOpen={openSignal}
          watched={watched}
        />
      )}

      {view === "graph" && (
        <CoOccurGraph signals={currentSignals} onOpen={openSignal} watched={watched} />
      )}

      {view === "editorial" && (
        <>
          <div className="panel-toolbar sig-toolbar">
            <span className="panel-toolbar-label">Tendance</span>
            <div className="panel-toolbar-group">
              {filters.map(f => (
                <button
                  key={f.id}
                  type="button"
                  className={`pill ${trendFilter === f.id ? "is-active" : ""}`}
                  aria-pressed={trendFilter === f.id}
                  onClick={() => setTrendFilter(f.id)}
                >
                  <span>{f.label}</span>
                  <span className="pill-count">{counts[f.id]}</span>
                </button>
              ))}
            </div>
            <div className="panel-toolbar-divider" />
            <span className="panel-toolbar-label">Fenêtre</span>
            <div className="panel-toolbar-group">
              {SIG_WINDOWS.map(w => (
                <button
                  key={w}
                  type="button"
                  className={`pill ${windowWeeks === w ? "is-active" : ""}`}
                  aria-pressed={windowWeeks === w}
                  onClick={() => setWindowWeeks(w)}
                >
                  {w} sem.
                </button>
              ))}
            </div>
            <div className="sig-toolbar-end">
              <button type="button" className="btn btn--ghost" onClick={() => exportSignalsCSV(filtered)} disabled={!filtered.length}>
                <Icon name="arrow_down" size={14} stroke={1.75} /> Exporter CSV
              </button>
            </div>
          </div>

          <div className="sig-groups">
            {categories.length === 0 && (
              <p className="sig-view-empty">Aucun terme dans ce filtre.</p>
            )}
            {categories.map(cat => (
              <section key={cat} className="sig-group">
                <div className="sig-group-head">
                  <h3 className="sig-group-name">{cat}</h3>
                  <span className="sig-group-meta">
                    {grouped[cat].length} {sigPlural(grouped[cat].length, "signal", "signaux")}
                    <span className="sig-group-meta-sep">·</span>
                    {grouped[cat].filter(s => s.trend === "rising" || s.trend === "new").length} en mouvement
                  </span>
                </div>
                <div className="sig-list">
                  {grouped[cat].map((s, i) => (
                    <div key={s.id} data-sig-id={s.id}>
                      <SignalRow
                        signal={s}
                        rank={i + 1}
                        open={openId === s.id}
                        onToggle={() => setOpenId(openId === s.id ? null : s.id)}
                        watched={watched.includes(s.id)}
                        onWatch={() => toggleWatch(s.id)}
                        windowWeeks={windowWeeks}
                        labels={labels}
                        inProgress={inProgress}
                        onNavigate={onNavigate}
                      />
                    </div>
                  ))}
                </div>
              </section>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

window.PanelSignals = PanelSignals;
