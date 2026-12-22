// ═══════════════════════════════════════════════════════════════
// PANEL ONCE UPON A NERD : l'adoption des posts de la chaîne, réseau par
// réseau. Verdict de chaque post à J+1, alertes de diffusion, posts à
// republier, démarrage comparé aux épisodes précédents, franchises, idées
// d'épisodes tirées de l'actualité, programmation.
//
// Données : window.CREATOR_DATA (lignes des tables creator_*), rempli par
// loadPanel("creator") et alimenté par pipelines/creator_sync.py (Buffer).
// Toute la logique (assemblage, verdicts, alertes, courbes, franchises,
// idées, prompt) vit dans cockpit/lib/creator-view.js, testée sous node.
// Ici, du JSX et l'état partagé de la collecte.
// ═══════════════════════════════════════════════════════════════

const { useState: useCrState, useEffect: useCrEffect, useRef: useCrRef, useMemo: useCrMemo } = React;

const CR_NET_KEY = "cockpit-creator-net";
const CR_NONE = "–";   // cellule sans donnée

function crReadNet() {
  try {
    const v = localStorage.getItem(CR_NET_KEY);
    return v === "all" || (v && window.creatorView.NET[v]) ? v : "all";
  } catch (e) { return "all"; }
}

// Largeur réelle du conteneur : les graphiques sont dessinés à l'échelle du
// pixel, pas étirés, pour que textes et barres gardent leur taille.
function useCrWidth(ref) {
  const [width, setWidth] = useCrState(0);
  useCrEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    setWidth(Math.round(el.clientWidth));
    const ro = new ResizeObserver(entries => {
      const w = Math.round(entries[0].contentRect.width);
      setWidth(prev => (prev === w ? prev : w));
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return width;
}

function crRoundTop(x, y, w, h, r) {
  return `M${x},${y + h}V${y + r}Q${x},${y} ${x + r},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${y + h}Z`;
}
const crTick = v => (v >= 10000 ? window.creatorView.cf.format(v) : window.creatorView.nf.format(v));
// « a, b et c »
const crList = items => (items.length <= 1 ? items.join("") : `${items.slice(0, -1).join(", ")} et ${items[items.length - 1]}`);
// Rang : « 1er sur 44 », « 9e sur 44 ».
const crRank = r => (r ? `${r.rank === 1 ? "1er" : `${r.rank}e`} sur ${r.of}` : "");
// Âge d'un post : « 6 h », « J+1 », « 36 h ».
const crAge = j => (j > 0 && Number.isInteger(j) ? `J+${j}` : `${Math.round(j * 24)} h`);
const crSafeUrl = u => (/^https?:\/\//i.test(String(u || "")) ? String(u) : null);

function CrEmpty({ text }) {
  return <div className="cr-empty"><p>{text}</p></div>;
}

// Infobulle des graphiques. Chaque ligne : { key (classe de la pastille),
// label, value (nombre) ou valueText }.
function CrTip({ x, y, width, title, rows, total }) {
  const V = window.creatorView;
  const left = x + 14 + 240 > width ? Math.max(0, x - 14 - 240) : x + 14;
  return (
    <div className="cr-tip" style={{ left, top: y }} role="status">
      <div className="cr-tip-t">{title}</div>
      {rows.map(r => (
        <div className="cr-tip-r" key={r.id || r.label}>
          <i className={`cr-key ${r.key}`} />
          <b>{r.valueText != null ? r.valueText : r.value == null ? CR_NONE : V.nf.format(Math.round(r.value))}</b>
          <span>{r.label}</span>
        </div>
      ))}
      {total != null && (
        <div className="cr-tip-r cr-tip-total"><b>{V.nf.format(Math.round(total))}</b><span>au total</span></div>
      )}
    </div>
  );
}

function CrDataTable({ head, rows }) {
  return (
    <div className="cr-scroll">
      <table className="cr-table cr-data-table">
        <thead><tr>{head.map((t, i) => <th key={t} scope="col" className={i ? "num" : ""}>{t}</th>)}</tr></thead>
        <tbody>
          {rows.map(r => (
            <tr key={r[0]}>
              {r.map((t, i) => (i ? <td key={i} className="num">{t}</td> : <th key={i} scope="row">{t}</th>))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// Bouton « voir plus » des listes repliées : « Voir l'autre alerte »,
// « Voir les 3 autres alertes ».
function CrMore({ open, rest, onToggle, one, many, less }) {
  if (rest <= 0) return null;
  return (
    <button type="button" className="cr-more" aria-expanded={open} onClick={onToggle}>
      {open ? less : rest === 1 ? `Voir l'${one}` : `Voir les ${rest} ${many}`}
    </button>
  );
}

// ── Vues gagnées par jour, empilées par réseau ─────────────────
function CrDaily({ data, nets }) {
  const V = window.creatorView;
  const ref = useCrRef(null);
  const W = useCrWidth(ref);
  const [hi, setHi] = useCrState(null);
  let body = null, tip = null;

  if (!data.length) body = <CrEmpty text="Les vues apparaîtront après la première mise en ligne." />;
  else if (data.every(d => d.total === 0)) body = <CrEmpty text="Pas encore de vues relevées. Buffer relit les réseaux une fois par jour." />;
  else if (W > 0) {
    const H = 230, M = { t: 20, r: 10, b: 28, l: 44 };
    const pw = W - M.l - M.r, ph = H - M.t - M.b;
    const sc = V.niceScale(Math.max(...data.map(d => d.total)));
    const y = v => M.t + ph - (v / sc.max) * ph;
    const band = pw / data.length, bw = Math.max(3, Math.min(24, band * 0.62));
    const every = Math.max(1, Math.ceil(54 / band));
    const ticks = [];
    for (let v = 0; v <= sc.max + 1e-9; v += sc.step) ticks.push(v);
    const lastDay = data[data.length - 1];
    body = (
      <svg viewBox={`0 0 ${W} ${H}`} width={W} height={H} role="img"
           aria-label="Vues gagnées par jour et par réseau. Le tableau donne chaque valeur.">
        {ticks.map(v => (
          <g key={v}>
            <line className={v === 0 ? "cr-axis" : "cr-grid"} x1={M.l} x2={W - M.r} y1={y(v)} y2={y(v)} />
            <text className="cr-tick" x={M.l - 8} y={y(v) + 4} textAnchor="end">{crTick(v)}</text>
          </g>
        ))}
        {data.map((d, i) => {
          const cx = M.l + band * (i + 0.5), x0 = cx - bw / 2;
          const segs = nets.filter(n => d.vals[n.id] > 0);
          let acc = 0;
          const shapes = segs.map((n, k) => {
            const v = d.vals[n.id], top = y(acc + v), bottom = y(acc), h = bottom - top - (k > 0 ? 2 : 0);
            acc += v;
            if (h <= 0.5) return null;
            return k === segs.length - 1
              ? <path key={n.id} className={`cr-mk-${n.cls}`} d={crRoundTop(x0, top, bw, h, Math.min(4, h, bw / 2))} />
              : <rect key={n.id} className={`cr-mk-${n.cls}`} x={x0} y={top} width={bw} height={h} />;
          });
          return (
            <g key={d.day}>
              {shapes}
              {(data.length - 1 - i) % every === 0 && (
                <text className="cr-tick" x={cx} y={H - 8} textAnchor="middle">{V.dShort.format(d.day)}</text>
              )}
            </g>
          );
        })}
        {lastDay.total > 0 && (
          <text className="cr-tick cr-lbl" x={M.l + band * (data.length - 0.5)} y={y(lastDay.total) - 7}
                textAnchor="middle">+{V.big(lastDay.total)}</text>
        )}
        {data.map((d, i) => (
          <rect key={`hit-${d.day}`} className={`cr-hit${hi === i ? " is-on" : ""}`} x={M.l + band * i} y={M.t}
                width={band} height={ph} tabIndex={0}
                aria-label={`${V.dLong.format(d.day)} : ${V.plural(Math.round(d.total), "vue", "vues")}`}
                onMouseEnter={() => setHi(i)} onMouseLeave={() => setHi(null)}
                onFocus={() => setHi(i)} onBlur={() => setHi(null)} />
        ))}
      </svg>
    );
    if (hi != null && data[hi]) {
      const d = data[hi];
      tip = <CrTip x={M.l + band * (hi + 0.5)} y={M.t} width={W} title={V.dLong.format(d.day)}
                   rows={nets.map(n => ({ key: `cr-k-${n.cls}`, label: n.label, value: d.vals[n.id] }))}
                   total={nets.length > 1 ? d.total : null} />;
    }
  }
  return <div className="cr-chart" ref={ref}>{body}{tip}</div>;
}

// ── Démarrage : vues cumulées depuis la mise en ligne ──────────
// Le dernier épisode en couleur, la médiane et la moitié centrale (25e à 75e
// centile) des épisodes précédents au même âge, les autres en filigrane.
// Échelle plafonnée au 90e centile : un épisode viral sort par le haut, signalé.
const CR_WINDOWS = [2, 7, 30];

function CrLaunch({ curves, win, model }) {
  const V = window.creatorView;
  const ref = useCrRef(null);
  const W = useCrWidth(ref);
  const clipId = "cr-clip-" + React.useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const [cursor, setCursor] = useCrState(null);       // { j, py, pick }
  let body = null, tip = null;

  if (!curves.length) body = <CrEmpty text="Les courbes apparaissent avec les premiers relevés après la mise en ligne." />;
  else if (W > 0) {
    const { hl, band, sc, yTop, over } = model;
    const H = 240, M = { t: 22, r: 54, b: 28, l: 44 };
    const pw = W - M.l - M.r, ph = H - M.t - M.b;
    const xMax = win;
    const x = j => M.l + (Math.min(j, xMax) / xMax) * pw, y = v => M.t + ph - (v / yTop) * ph;
    const ticks = [];
    for (let v = 0; v <= yTop + 1e-9; v += sc.step) ticks.push(v);
    const stepJ = [0.5, 1, 2, 5, 7, 10].find(k => (pw / xMax) * k >= 46) || xMax;
    const jTicks = [];
    for (let j = 0; j <= xMax + 1e-9; j += stepJ) jTicks.push(j);
    const ptsIn = c => {
      const pts = c.pts.filter(p => p[0] <= xMax + 1e-9);
      if (c.maxAge > xMax && (!pts.length || pts[pts.length - 1][0] < xMax)) pts.push([xMax, V.valueAt(c, xMax)]);
      return pts;
    };
    const path = c => ptsIn(c).map((p, i) => `${i ? "L" : "M"}${x(p[0]).toFixed(1)},${y(p[1]).toFixed(1)}`).join("");
    const end = ptsIn(hl).pop();
    const bandIn = band.filter(b => b.j <= xMax + 1e-9);
    const area = bandIn.length > 1
      ? `M${bandIn.map(b => `${x(b.j).toFixed(1)},${y(b.p75).toFixed(1)}`).join("L")}` +
        `L${[...bandIn].reverse().map(b => `${x(b.j).toFixed(1)},${y(b.p25).toFixed(1)}`).join("L")}Z`
      : null;
    const medPath = bandIn.length > 1 ? bandIn.map((b, i) => `${i ? "L" : "M"}${x(b.j).toFixed(1)},${y(b.p50).toFixed(1)}`).join("") : null;
    // Courbes hors échelle : un repère là où elles sortent par le haut.
    const exits = [];
    for (const o of over) {
      const c = curves.find(k => k.ep.slug === o.ep.slug);
      const p = c && c.pts.find(q => q[0] <= xMax + 1e-9 && q[1] > yTop);
      if (p) exits.push({ ep: c.ep, x: x(p[0]) });
    }
    const snap = xMax > 7 ? 1 : 0.25;
    let near = null, vals = [];
    if (cursor) {
      vals = curves.map(c => ({ c, v: V.valueAt(c, cursor.j) })).filter(o => o.v != null).sort((a, b) => b.v - a.v);
      if (cursor.pick != null && vals.length) near = vals[Math.min(cursor.pick, vals.length - 1)].c;
      else if (cursor.py != null && vals.length) {
        near = vals.reduce((a, o) => (Math.abs(y(o.v) - cursor.py) < Math.abs(y(a.v) - cursor.py) ? o : a)).c;
      }
    }
    const move = (j, py, pick) => setCursor({ j: Math.max(0, Math.min(xMax, Math.round(j / snap) * snap)), py, pick });
    body = (
      <svg viewBox={`0 0 ${W} ${H}`} width={W} height={H} role="img"
           aria-label={`Vues cumulées de chaque épisode depuis sa mise en ligne, jusqu'à J+${xMax}, comparées à la médiane des épisodes précédents. Le tableau donne les valeurs.`}>
        <defs>
          <clipPath id={clipId}><rect x={M.l} y={M.t} width={pw + M.r} height={ph + 1} /></clipPath>
        </defs>
        {ticks.map(v => (
          <g key={v}>
            <line className={v === 0 ? "cr-axis" : "cr-grid"} x1={M.l} x2={W - M.r} y1={y(v)} y2={y(v)} />
            <text className="cr-tick" x={M.l - 8} y={y(v) + 4} textAnchor="end">{crTick(v)}</text>
          </g>
        ))}
        {jTicks.map(j => <text key={j} className="cr-tick" x={x(j)} y={H - 8} textAnchor="middle">{j === 0 ? "0" : crAge(j)}</text>)}
        <g clipPath={`url(#${clipId})`}>
          {area && <path className="cr-band" d={area} />}
          {curves.filter(c => c !== hl && c !== near).map(c => <path key={c.ep.slug} className="cr-ln cr-ln-ep" d={path(c)} />)}
          {medPath && <path className="cr-ln cr-ln-med" d={medPath} />}
          {near && near !== hl && <path className="cr-ln cr-ln-hover" d={path(near)} />}
          <path className="cr-ln cr-ln-hl" d={path(hl)} />
        </g>
        {exits.map(e => (
          <path key={`x-${e.ep.slug}`} className="cr-over-mk" d={`M${(e.x - 5).toFixed(1)},${M.t + 7}L${e.x.toFixed(1)},${M.t}L${(e.x + 5).toFixed(1)},${M.t + 7}Z`} />
        ))}
        {end && end[1] <= yTop && <circle className="cr-end-dot" cx={x(end[0])} cy={y(end[1])} r={4} />}
        {end && end[1] <= yTop && <text className="cr-tick cr-lbl" x={x(end[0]) + 8} y={y(end[1]) + 4}>{V.label(hl.ep)}</text>}
        {cursor && <line className="cr-cross" x1={x(cursor.j)} x2={x(cursor.j)} y1={M.t} y2={M.t + ph} />}
        <rect x={M.l} y={M.t} width={pw} height={ph} fill="transparent" tabIndex={0}
              aria-label="Courbes de démarrage : flèches gauche et droite pour parcourir les âges, haut et bas pour passer d'un épisode à l'autre"
              onMouseMove={e => {
                const box = e.currentTarget.ownerSVGElement.getBoundingClientRect(), k = W / box.width;
                move(((e.clientX - box.left) * k - M.l) / pw * xMax, (e.clientY - box.top) * k, null);
              }}
              onMouseLeave={() => setCursor(null)}
              onFocus={() => move(Math.min(xMax, hl.maxAge), null, null)} onBlur={() => setCursor(null)}
              onKeyDown={e => {
                const j = cursor ? cursor.j : Math.min(xMax, hl.maxAge);
                if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
                  e.preventDefault();
                  move(j + (e.key === "ArrowRight" ? snap : -snap), null, cursor ? cursor.pick : null);
                } else if (e.key === "ArrowUp" || e.key === "ArrowDown") {
                  // Haut et bas parcourent les épisodes du plus vu au moins vu à cet âge.
                  e.preventDefault();
                  const cur = cursor && cursor.pick != null ? cursor.pick : -1;
                  const lim = Math.max(0, vals.length - 1);
                  move(j, null, Math.min(lim, Math.max(0, cur + (e.key === "ArrowDown" ? 1 : -1))));
                }
              }} />
      </svg>
    );
    if (cursor && vals.length) {
      const title = `${cursor.j < 1 ? `${Math.round(cursor.j * 24)} h` : `J+${V.nf2.format(cursor.j)}`} après la mise en ligne`;
      const at = cursor.j;
      const rank = c => crRank(V.rankAt(curves, c.ep, at));
      const rows = [];
      const mine = vals.find(o => o.c === hl);
      rows.push(mine ? { id: "hl", key: "cr-k-hl", label: `${V.label(hl.ep)}, le dernier, ${rank(hl)}`, value: mine.v }
                     : { id: "hl", key: "cr-k-hl", label: `${V.label(hl.ep)} n'a pas encore cet âge`, valueText: "" });
      if (near && near !== hl) {
        const o = vals.find(q => q.c === near);
        rows.push({ id: "near", key: "cr-k-hover", label: `${V.label(near.ep)}, ${rank(near)}`, value: o ? o.v : null });
      }
      const b = band.find(q => Math.abs(q.j - at) < 1e-6);
      if (b) {
        rows.push({ id: "med", key: "cr-k-med", label: `médiane des ${b.n} précédents`, value: b.p50 });
        rows.push({ id: "mid", key: "cr-k-band", label: "moitié centrale", valueText: `${V.big(b.p25)} à ${V.big(b.p75)}` });
      }
      for (const o of vals.filter(q => q.c !== hl && q.c !== near).slice(0, 3)) {
        rows.push({ id: o.c.ep.slug, key: "cr-k-ep", label: `${V.label(o.c.ep)}, ${rank(o.c)}`, value: o.v });
      }
      tip = <CrTip x={x(cursor.j)} y={M.t} width={W} title={title} total={null} rows={rows} />;
    }
  }
  return <div className="cr-chart" ref={ref}>{body}{tip}</div>;
}

// Médiane des épisodes précédents à un âge quelconque, interpolée entre deux
// pas de la bande (un quart de jour).
function crBandAt(band, a) {
  if (!band.length || a < band[0].j - 1e-9 || a > band[band.length - 1].j + 1e-9) return null;
  const i = band.findIndex(b => b.j >= a - 1e-9), b1 = band[i];
  if (i === 0 || Math.abs(b1.j - a) < 1e-9) return b1;
  const b0 = band[i - 1], k = (a - b0.j) / (b1.j - b0.j);
  return { j: a, n: Math.min(b0.n, b1.n), p50: b0.p50 + (b1.p50 - b0.p50) * k };
}
// Résumé lisible sans survol (téléphone) : le dernier épisode à son âge, son
// rang et la médiane des précédents au même âge.
function crLaunchSummary(curves, model, win) {
  const V = window.creatorView;
  const hl = model && model.hl;
  if (!hl) return null;
  const a = Math.min(win, hl.maxAge);
  if (a < 1 / 24) return `${V.label(hl.ep)} vient de sortir : premiers chiffres au prochain relevé.`;
  const v = V.valueAt(hl, a), r = V.rankAt(curves, hl.ep, a), b = crBandAt(model.band, a);
  const when = a < 2 ? `en ${Math.round(a * 24)} h` : Number.isInteger(a) ? `à J+${a}` : `en ${Math.floor(a)} jours`;
  return `${V.label(hl.ep)} : ${V.plural(Math.round(v || 0), "vue", "vues")} ${when}, ${crRank(r)}` +
    (b ? ` ; médiane des ${b.n} épisodes précédents au même âge : ${V.nf.format(Math.round(b.p50))}.` : ".");
}

// ── Verdict à J+1 ──────────────────────────────────────────────
function CrVerdictCell({ ep, net, v, now }) {
  const V = window.creatorView;
  const sl = V.slot(ep, net.id);
  if (!sl) return <span className="cr-muted">pas programmé</span>;
  if (sl.status === "error") return <span className="cr-vd is-zero">échec</span>;
  if (sl.status === "missing") return <span className="cr-vd is-zero">supprimé</span>;
  if (sl.status !== "sent") {
    const t = Date.parse(sl.due_at);
    const when = isFinite(t) ? (V.startOfDay(t) === V.startOfDay(now) ? V.tFmt.format(t) : V.dShort.format(t)) : "prévu";
    return <span className="cr-muted" title={isFinite(t) ? `Programmé ${V.at(t)}` : "Programmé"}>◷ {when}</span>;
  }
  if (!v || !v.verdict) {
    const h = v ? Math.max(1, Math.round(v.age * 24)) : null;
    return (
      <>
        <span className="cr-vd is-wait">en cours</span>
        <span className="cr-vd-n">{!v || v.views == null ? "pas encore relevé" : `${V.big(v.views)} en ${h} h`}</span>
      </>
    );
  }
  const title = [`${V.plural(v.v24, "vue", "vues")} à J+1${v.exact24 ? "" : " (dernier relevé avant J+1)"}`,
                 v.median != null ? `médiane du réseau ${V.nf.format(Math.round(v.median))}` : null,
                 v.gain2 != null ? `2e jour ${v.gain2 >= 0 ? "+" : ""}${V.nf.format(v.gain2)}${v.partial2 ? " (en cours)" : ""}` : null]
    .filter(Boolean).join(" · ");
  return (
    <span className="cr-vd-wrap" title={title}>
      <span className={`cr-vd is-${v.verdict}`}>{V.VERDICT_FR[v.verdict]}</span>
      <span className="cr-vd-n">{V.big(v.v24)}</span>
      {v.takeoff && <span className="cr-vd is-takeoff">décolle</span>}
    </span>
  );
}

function CrRate({ net, r, vmap }) {
  const V = window.creatorView;
  const rec = r.recent, prev = r.previous, d = r.delta;
  const dots = rec.eps.map(ep => ({ ep, v: vmap.get(`${ep.slug}|${net.id}`) }));
  return (
    <div className="cr-rate">
      <span className="cr-net"><i className={`cr-dot cr-bg-${net.cls}`} />{net.label}</span>
      <b className="cr-rate-n">{rec.n ? `${rec.pushed} sur ${rec.n}` : "pas encore"}</b>
      <span className="cr-rate-s">{rec.n ? (rec.n >= 2 ? `poussés parmi les ${rec.n} derniers posts` : "poussé : le dernier post") : "aucun post jugé"}</span>
      {dots.length > 0 && (
        <span className="cr-rate-dots" role="img"
              aria-label={dots.map(o => `${V.label(o.ep)} ${o.v && o.v.verdict ? V.VERDICT_FR[o.v.verdict] : "en attente"}`).join(", ")}>
          {dots.map(o => <i key={o.ep.slug} className={`is-${(o.v && o.v.verdict) || "wait"}`} />)}
        </span>
      )}
      {prev.n > 0 && (
        <span className={`cr-rate-p${d > 0.001 ? " is-up" : d < -0.001 ? " is-down" : ""}`}>
          {d > 0.001 ? "▲" : d < -0.001 ? "▼" : "="} avant : {prev.pushed} sur {prev.n}
        </span>
      )}
    </div>
  );
}

function CrVerdicts({ eps, vmap, rates, now }) {
  const V = window.creatorView;
  const recent = eps.filter(V.isLive).sort((a, b) => V.pubTime(b) - V.pubTime(a)).slice(0, 7);
  const push = V.PUSH_AT;
  return (
    <section className="cr-card cr-verdicts" aria-labelledby="cr-vd-h">
      <div className="cr-card-h"><h2 id="cr-vd-h">Verdict à J+1</h2></div>
      <p className="cr-card-sub">
        Chaque réseau teste un post sur un petit public, puis le pousse ou le lâche : les vues à 24 h disent lequel.
        Poussé au-delà de {push.tiktok === push.youtube
          ? `${V.nf.format(push.tiktok)} vues sur TikTok et YouTube`
          : `${V.nf.format(push.tiktok)} vues sur TikTok, ${V.nf.format(push.youtube)} sur YouTube`}, {V.nf.format(push.instagram)} sur
        Instagram ; non diffusé sous {V.pf0.format(V.FLOOR)} de la médiane du réseau.
      </p>
      <div className="cr-rates">
        {V.NETWORKS.map(n => <CrRate key={n.id} net={n} r={rates[n.id]} vmap={vmap} />)}
      </div>
      {recent.length > 0 && (
        <div className="cr-vgrid" role="table" aria-label="Verdict à J+1 des derniers épisodes, réseau par réseau">
          <div className="cr-vrow cr-vhead" role="row">
            <span className="cr-vep" role="columnheader">Épisode</span>
            {V.NETWORKS.map(n => (
              <span key={n.id} className="cr-vcell" role="columnheader"><i className={`cr-dot cr-bg-${n.cls}`} />{n.label}</span>
            ))}
          </div>
          {recent.map(ep => {
            const pub = V.pubTime(ep);
            return (
              <div className="cr-vrow" role="row" key={ep.slug}>
                <span className="cr-vep" role="rowheader">
                  <span className="cr-no">{V.label(ep)}</span>
                  <span className="cr-vep-t" title={ep.title}>{ep.title}</span>
                  <span className="cr-when">{isFinite(pub) ? V.dayLabel(pub, now) : ""}</span>
                </span>
                {V.NETWORKS.map(n => (
                  <span key={n.id} className="cr-vcell" role="cell">
                    <span className="cr-sr">{n.label} : </span>
                    <CrVerdictCell ep={ep} net={n} v={vmap.get(`${ep.slug}|${n.id}`)} now={now} />
                  </span>
                ))}
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}

// ── À republier ────────────────────────────────────────────────
const CR_REASON = {
  zero: "Non diffusé", missing: "Supprimé de Buffer sans être parti", error: "Échec de publication",
  unsent: "Pas parti à l'heure prévue", absent: "Jamais programmé sur ce réseau",
};

function CrRepublish({ items, now }) {
  const V = window.creatorView;
  const [open, setOpen] = useCrState(false);
  if (!items.length) return null;
  const MAX = 6, shown = open ? items : items.slice(0, MAX);
  const per = V.NETWORKS.map(n => [n, items.filter(i => i.net === n.id).length]).filter(([, k]) => k > 0);
  return (
    <section className="cr-card cr-republish" aria-labelledby="cr-rep-h">
      <div className="cr-card-h">
        <h2 id="cr-rep-h">À republier</h2>
        <span className="cr-count">{crList(per.map(([n, k]) => `${k} ${n.label}`))}</span>
      </div>
      <p className="cr-card-sub">
        Les posts des 60 derniers jours qui méritent une seconde chance, du plus récent au plus ancien. Un post republié
        et diffusé sort de la liste.
      </p>
      <ul className="cr-rep">
        {shown.map(it => {
          const n = V.NET[it.net], sl = V.slot(it.ep, it.net), url = crSafeUrl(sl && sl.url);
          const when = it.reason === "zero" ? `mis en ligne ${V.dayLabel(it.at, now)}`
            : it.reason === "absent" ? `épisode en ligne ${V.dayLabel(V.pubTime(it.ep), now)}`
            : `prévu ${V.dayLabel(it.at, now)}`;
          return (
            <li key={`${it.ep.slug}|${it.net}|${it.reason}`} className="cr-rep-i">
              <span className="cr-rep-h">
                <span className="cr-no">{V.label(it.ep)}</span>
                <span className="cr-rep-t" title={it.ep.title}>{it.ep.title}</span>
              </span>
              <span className="cr-rep-d">
                <span className="cr-net"><i className={`cr-dot cr-bg-${n.cls}`} />{n.label}</span>
                <span className={`cr-vd ${it.reason === "zero" ? "is-zero" : "is-warn"}`}>
                  {CR_REASON[it.reason] || it.reason}{it.reason === "zero" ? ` : ${V.plural(it.views || 0, "vue", "vues")}` : ""}
                </span>
                <span className="cr-when">{when}</span>
                {url && <a className="cr-det-link" href={url} target="_blank" rel="noopener noreferrer">Voir le post ↗</a>}
              </span>
            </li>
          );
        })}
      </ul>
      <CrMore open={open} rest={items.length - MAX} onToggle={() => setOpen(!open)}
              one="autre post" many="autres posts" less="Replier la liste" />
    </section>
  );
}

// ── Alertes ────────────────────────────────────────────────────
// Alertes de statut (échec, post supprimé, collecte arrêtée, fin de file), de
// diffusion (série sans diffusion, post à zéro, post pas parti, chiffres figés)
// et bonnes nouvelles (un post qui décolle), les plus graves d'abord.
const CR_SEV = { alert: 0, warn: 1, good: 2 };

function crBanner(eps, vs, fresh, now) {
  const V = window.creatorView;
  const list = [...V.alerts(eps, fresh.updatedAt, now),
                ...V.diffusionAlerts(eps, now, { verdicts: vs, updatedAt: fresh.updatedAt })];
  for (const v of V.takeoffs(eps, now, { verdicts: vs })) {
    if (now - v.sent > V.ALERT_DAYS * V.DAY) continue;
    list.push({ sev: "good", text: `${V.label(v.ep)} décolle sur ${V.NET[v.net].label} : ${V.plural(v.v24, "vue", "vues")} à J+1, +${V.big(v.gain2)} le 2e jour${v.partial2 ? " (journée en cours)" : ""}` });
  }
  const seen = new Set();
  return list.filter(a => (seen.has(a.text) ? false : seen.add(a.text))).sort((a, b) => CR_SEV[a.sev] - CR_SEV[b.sev]);
}

function CrAlerts({ list }) {
  const [open, setOpen] = useCrState(false);
  if (!list.length) return null;
  const MAX = 4, shown = open ? list : list.slice(0, MAX);
  return (
    <section className="cr-alerts" aria-label="Alertes de la chaîne">
      {shown.map(a => (
        <div key={a.text} className={`cr-alert is-${a.sev}`}>
          <span className="cr-alert-ic" aria-hidden="true">{a.sev === "alert" ? "⚠" : a.sev === "good" ? "↗" : "◷"}</span>
          <span>{a.text}</span>
        </div>
      ))}
      <CrMore open={open} rest={list.length - MAX} onToggle={() => setOpen(!open)}
              one="autre alerte" many="autres alertes" less="Moins d'alertes" />
    </section>
  );
}

// ── Tableau des épisodes ───────────────────────────────────────
const CR_METRICS = [
  ["views", "Vues"], ["reactions", "J'aime"], ["comments", "Commentaires"], ["shares", "Partages"],
  ["saves", "Enregistrements"], ["reach", "Comptes touchés"], ["impressions", "Impressions"],
  ["avg_watch_s", "Durée moyenne regardée"], ["total_watch_min", "Temps total regardé"],
  ["follows", "Abonnés gagnés"], ["engagement_rate", "Engagement selon Buffer"],
];

function crMetricValue(ep, key, v) {
  const V = window.creatorView;
  if (key === "avg_watch_s") return `${V.nf2.format(v)} s${ep.seconds ? ` · ${V.pf0.format(Math.min(1, v / ep.seconds))}` : ""}`;
  if (key === "total_watch_min") return `${V.nf.format(Math.round(v))} min`;
  if (key === "engagement_rate") return V.pf.format(v / 100);
  return V.nf.format(v);
}

function CrNetCell({ ep, net, now, v }) {
  const V = window.creatorView;
  const sl = V.slot(ep, net.id);
  if (!sl) return <span className="cr-muted" title={`Pas programmé sur ${net.label}`}>{CR_NONE}</span>;
  if (sl.status === "sent") {
    const r = V.lastReading(sl);
    const value = <span className="cr-v">{r ? V.big(Number(r.views) || 0) : "…"}</span>;
    const title = r ? `Voir le post ${net.label}` : "En ligne, chiffres au prochain relevé";
    const url = crSafeUrl(sl.url);
    return (
      <>
        {url
          ? <a className="cr-cell-link" href={url} target="_blank" rel="noopener noreferrer" title={title}>{value}</a>
          : <span title={title}>{value}</span>}
        {v && v.verdict && (
          <span className="cr-tags">
            <span className={`cr-vd is-${v.verdict}`} title={`${V.plural(v.v24, "vue", "vues")} à J+1`}>{V.VERDICT_FR[v.verdict]}</span>
            {v.takeoff && <span className="cr-vd is-takeoff">décolle</span>}
          </span>
        )}
      </>
    );
  }
  if (sl.status === "error") return <span className="cr-st is-alert" title={sl.error || ""}>⚠ échec</span>;
  if (sl.status === "missing") return <span className="cr-st is-alert" title="Supprimé de Buffer">✕ supprimé</span>;
  const t = sl.due_at ? Date.parse(sl.due_at) : null;
  const when = t ? (V.startOfDay(t) === V.startOfDay(now) ? V.tFmt.format(t) : V.dShort.format(t)) : "prévu";
  return <span className="cr-st cr-muted" title={t ? `Programmé ${V.at(t)}` : "Programmé"}>◷ {when}</span>;
}

function CrNetDetail({ ep, net, v }) {
  const V = window.creatorView;
  const sl = V.slot(ep, net.id);
  if (!sl) {
    return (
      <div className="cr-det-card">
        <h3><i className={`cr-dot cr-bg-${net.cls}`} />{net.label}</h3>
        <p className="cr-det-line">Pas programmé sur ce réseau.</p>
      </div>
    );
  }
  const due = sl.due_at ? Date.parse(sl.due_at) : null, sent = sl.sent_at ? Date.parse(sl.sent_at) : null;
  const line = {
    sent: `En ligne depuis ${sent ? V.at(sent) : "?"}`,
    error: `Échec de publication${sl.error ? ` : ${sl.error}` : ""}`,
    missing: "Post supprimé de Buffer",
    draft: "Brouillon dans Buffer",
  }[sl.status] || `Programmé ${due ? V.at(due) : ""}`;
  const r = V.lastReading(sl);
  const url = crSafeUrl(sl.url);
  return (
    <div className="cr-det-card">
      <h3><i className={`cr-dot cr-bg-${net.cls}`} />{net.label}</h3>
      <p className="cr-det-line">{line}</p>
      {v && v.verdict && (
        <p className="cr-det-line">
          Verdict à J+1 : <span className={`cr-vd is-${v.verdict}`}>{V.VERDICT_FR[v.verdict]}</span>{" "}
          {V.plural(v.v24, "vue", "vues")}{v.median != null ? `, médiane du réseau ${V.nf.format(Math.round(v.median))}` : ""}
          {v.takeoff ? `, décolle : +${V.nf.format(v.gain2)} le 2e jour` : ""}
        </p>
      )}
      {r && (
        <dl>
          {CR_METRICS.filter(([k]) => r[k] != null && r[k] !== "").map(([k, name]) => (
            <React.Fragment key={k}><dt>{name}</dt><dd>{crMetricValue(ep, k, Number(r[k]))}</dd></React.Fragment>
          ))}
        </dl>
      )}
      {r && (
        <p className="cr-det-foot">
          {[r.liveAt && `Compteur public du ${V.at(Date.parse(r.liveAt))}`,
            r.bufferAt && `relevé Buffer du ${V.at(Date.parse(r.bufferAt))}`,
            `${V.plural(sl.readings.length + sl.live.length, "relevé", "relevés")} en tout`].filter(Boolean).join(" · ")}
        </p>
      )}
      {!r && sl.status === "sent" && <p className="cr-det-foot">Premiers chiffres au prochain relevé.</p>}
      {url && <a className="cr-det-link" href={url} target="_blank" rel="noopener noreferrer">Ouvrir sur {net.label} ↗</a>}
    </div>
  );
}

function CrEpisodes({ eps, sel, now, vmap }) {
  const V = window.creatorView;
  const [sort, setSort] = useCrState({ key: "date", dir: -1 });
  const [open, setOpen] = useCrState({});
  const shown = V.netsOf(sel);
  const cols = [
    { key: "ep", label: "Épisode" },
    { key: "date", label: "Mise en ligne", cls: "cr-col-date" },
    ...(sel === "all" ? [{ key: "total", label: "Total", num: true }] : []),
    ...shown.map(n => ({ key: n.id, label: n.label, num: true, net: n })),
    { key: "eng", label: "Engagement", num: true, cls: "cr-col-opt",
      title: "(J'aime + commentaires + partages + enregistrements) / vues" },
    { key: "watched", label: "Regardé", num: true, cls: "cr-col-opt",
      title: "Part moyenne de la vidéo regardée (TikTok, Instagram)" },
  ];
  const sortKey = cols.some(c => c.key === sort.key) ? sort.key : "date";
  const rows = eps.map(ep => ({ ep, a: V.agg([ep], sel), pub: V.pubTime(ep) }));
  const val = (row, key) => {
    if (key === "ep") return row.ep.number;
    if (key === "date") return row.pub;
    if (key === "total") return row.a.views;
    if (key === "eng") return row.a.eng == null ? -1 : row.a.eng;
    if (key === "watched") return row.a.watched == null ? -1 : row.a.watched;
    const sl = V.slot(row.ep, key), r = V.lastReading(sl);
    return sl && sl.status === "sent" ? (r ? Number(r.views) || 0 : 0) : -1;
  };
  rows.sort((a, b) => ((val(a, sortKey) - val(b, sortKey)) * sort.dir) || (b.pub - a.pub));
  const toggle = slug => setOpen(Object.assign({}, open, { [slug]: !open[slug] }));

  return (
    <div className="cr-scroll">
      <table className="cr-table">
        <thead>
          <tr>
            {cols.map(c => (
              <th key={c.key} scope="col" title={c.title || undefined}
                  className={[c.num ? "num" : "", c.cls || ""].join(" ").trim() || undefined}
                  aria-sort={sortKey === c.key ? (sort.dir > 0 ? "ascending" : "descending") : undefined}>
                <button type="button" className="cr-sort"
                        onClick={() => setSort(sortKey === c.key ? { key: c.key, dir: -sort.dir } : { key: c.key, dir: c.key === "ep" ? 1 : -1 })}>
                  {c.net && <i className={`cr-dot cr-bg-${c.net.cls}`} />}
                  {c.label}
                  <span className="cr-ar" aria-hidden="true">{sortKey === c.key && sort.dir > 0 ? "▲" : "▼"}</span>
                </button>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map(({ ep, a, pub }) => {
            const isOpen = !!open[ep.slug], live = V.isLive(ep);
            const parts = V.NETWORKS.map(n => ({ n, v: Number((V.lastReading(V.slot(ep, n.id)) || {}).views) || 0 })).filter(o => o.v > 0);
            const sum = parts.reduce((t, o) => t + o.v, 0);
            return (
              <React.Fragment key={ep.slug}>
                <tr className={`cr-row${isOpen ? " is-open" : ""}`}
                    onClick={e => { if (!e.target.closest("a,button")) toggle(ep.slug); }}>
                  <td>
                    <button type="button" className="cr-ep" aria-expanded={isOpen} onClick={() => toggle(ep.slug)}>
                      <span className="cr-chev" aria-hidden="true">▶</span>
                      <span className="cr-no">{V.label(ep)}</span>
                      <span className="cr-ep-title" title={ep.title}>{ep.title}</span>
                    </button>
                  </td>
                  <td className="cr-col-date">
                    <span>{isFinite(pub) ? V.dayLabel(pub, now) : CR_NONE}</span>
                    <span className="cr-when">
                      {live ? `J+${Math.max(0, Math.floor((now - pub) / V.DAY))}` : isFinite(pub) ? `à ${V.tFmt.format(pub)}` : ""}
                    </span>
                  </td>
                  {sel === "all" && (
                    <td className="num">
                      <span className="cr-v">{live ? V.big(a.views) : CR_NONE}</span>
                      {sum > 0 && (
                        <span className="cr-split" role="img"
                              aria-label={parts.map(o => `${o.n.label} ${V.pf0.format(o.v / sum)}`).join(", ")}>
                          {parts.map(o => <i key={o.n.id} className={`cr-bg-${o.n.cls}`} style={{ flex: `${o.v} 1 0` }} />)}
                        </span>
                      )}
                    </td>
                  )}
                  {shown.map(n => (
                    <td key={n.id} className="num">
                      <CrNetCell ep={ep} net={n} now={now} v={vmap.get(`${ep.slug}|${n.id}`)} />
                    </td>
                  ))}
                  <td className="num cr-col-opt">{a.eng == null ? CR_NONE : V.pf.format(a.eng)}</td>
                  <td className="num cr-col-opt">{a.watched == null ? CR_NONE : V.pf0.format(a.watched)}</td>
                </tr>
                {isOpen && (
                  <tr className="cr-det-row">
                    <td colSpan={cols.length}>
                      <p className="cr-det-title">
                        {V.label(ep)} · <q>{ep.title}</q>{ep.seconds ? ` · ${V.nf.format(Math.round(ep.seconds))} s` : ""}
                      </p>
                      <div className="cr-det-grid">
                        {V.NETWORKS.map(n => <CrNetDetail key={n.id} ep={ep} net={n} v={vmap.get(`${ep.slug}|${n.id}`)} />)}
                      </div>
                    </td>
                  </tr>
                )}
              </React.Fragment>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

// ── Franchises : sur quoi miser ────────────────────────────────
function CrFranchises({ rows }) {
  const V = window.creatorView;
  const [open, setOpen] = useCrState(false);
  const judged = rows.filter(f => f.posts > 0);
  if (!judged.length) return null;
  const MAX = 8, shown = open ? judged : judged.slice(0, MAX);
  return (
    <section className="cr-card" aria-labelledby="cr-fr-h">
      <div className="cr-card-h"><h2 id="cr-fr-h">Sur quoi miser</h2></div>
      <p className="cr-card-sub">
        Les franchises de la chaîne, classées par part de posts poussés, lissée vers la moyenne de la chaîne pour qu'une
        franchise jugée sur un seul post ne passe pas devant une série régulière. Par réseau : médiane des vues à J+1.
      </p>
      <div className="cr-scroll">
        <table className="cr-table cr-fr-table">
          <thead>
            <tr>
              <th scope="col">Franchise</th>
              <th scope="col" className="num">Épisodes</th>
              <th scope="col" className="num">Poussés</th>
              {V.NETWORKS.map(n => <th key={n.id} scope="col" className="num"><i className={`cr-dot cr-bg-${n.cls}`} /> {n.label}</th>)}
            </tr>
          </thead>
          <tbody>
            {shown.map(f => (
              <tr key={f.key}>
                <th scope="row">
                  <span className="cr-fr-name">{f.label}</span>
                  <span className="cr-when">{crList(f.eps.slice(-4).map(V.label))}{f.eps.length > 4 ? " (derniers)" : ""}</span>
                </th>
                <td className="num">
                  {V.nf.format(f.n)}
                  {f.upcoming > 0 && <span className="cr-when">+{f.upcoming} à venir</span>}
                </td>
                <td className="num">
                  <span className="cr-v">{f.share == null ? CR_NONE : V.pf0.format(f.share)}</span>
                  <span className="cr-fr-bar" aria-hidden="true"><i style={{ width: `${Math.round((f.share || 0) * 100)}%` }} /></span>
                  <span className="cr-when">{f.pushed} sur {V.plural(f.posts, "post", "posts")}</span>
                </td>
                {V.NETWORKS.map(n => {
                  const x = f.nets[n.id];
                  return (
                    <td key={n.id} className="num">
                      {x.n ? <>{V.big(x.median24)}<span className="cr-when">{x.pushed} poussé{x.pushed >= 2 ? "s" : ""} sur {x.n}</span></>
                           : <span className="cr-muted">aucun</span>}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <CrMore open={open} rest={judged.length - MAX} onToggle={() => setOpen(!open)}
              one="autre franchise" many="autres franchises" less="Replier le classement" />
    </section>
  );
}

// ── État partagé au niveau du module ───────────────────────────
// Il survit au démontage de l'onglet (changement d'onglet, remontage quand
// les données arrivent) : une collecte lancée continue, son résultat attend le
// retour, et les idées d'épisodes ne sont pas rechargées à chaque visite.
const crBus = {
  state: { refresh: { phase: "idle" }, probe: { phase: "idle" }, auto: null, ideas: { phase: "idle" }, tick: 0 },
  listeners: new Set(),
};
function crSet(patch) {
  crBus.state = Object.assign({}, crBus.state, patch);
  crBus.listeners.forEach(fn => fn(crBus.state));
}
function useCrBus() {
  const [s, setS] = useCrState(crBus.state);
  useCrEffect(() => {
    crBus.listeners.add(setS);
    setS(crBus.state);
    return () => { crBus.listeners.delete(setS); };
  }, []);
  return s;
}

// Bouton « Rafraîchir » (ADR-56). Relire la base ne suffit pas : elle ne
// bouge qu'au passage du pipeline. Le bouton relance donc la collecte via
// l'Edge Function creator-refresh, puis guette creator_posts.updated_at
// (chaque run réécrit tous les posts) jusqu'à ce qu'il dépasse l'heure du
// lancement, et seulement alors recharge les tables. La même voie sert à la
// collecte lancée seule à l'ouverture de l'onglet.
const CR_POLL_MS = 15000;
const CR_POLL_MAX_MS = 6 * 60000;     // file d'attente GitHub + run ≈ 1 à 2 min d'habitude
const CR_LAUNCH_KEY = "cockpit-creator-last-launch";   // heure du dernier lancement depuis ce navigateur
const CR_OPEN_GAP_MS = 2 * 60000;     // une sonde par ouverture, pas une par remontage de l'onglet
let crLaunchMem = null;               // repli quand le stockage local est indisponible
let crOpenAt = 0;

function crLastLaunch() {
  try {
    const v = Number(localStorage.getItem(CR_LAUNCH_KEY));
    if (v > 0) return v;
  } catch (e) { /* navigation privée */ }
  return crLaunchMem;
}
function crMarkLaunch(t) {
  crLaunchMem = t;
  try { localStorage.setItem(CR_LAUNCH_KEY, String(t)); } catch (e) { /* navigation privée */ }
}
async function crLastCollect() {
  const r = await fetch(window.SUPABASE_URL + "/rest/v1/creator_posts?select=updated_at&order=updated_at.desc&limit=1",
                        { headers: await window.sb.freshHeaders() });
  if (!r.ok) throw new Error(String(r.status));
  const rows = await r.json();
  return rows.length ? Date.parse(rows[0].updated_at) : 0;
}
// Le pipeline écrit les posts (updated_at) puis, quelques secondes après, les
// relevés et les compteurs publics : une collecte vue à l'instant où elle écrit
// est relue 10 s plus tard, pour ne pas recharger des posts sans leurs chiffres.
async function crSettle(last) {
  const wait = Math.min(10000, Math.max(0, 10000 - (Date.now() - last)));
  if (wait > 0) await new Promise(res => setTimeout(res, wait));
}
// Vide le cache des tables creator_ et recharge l'onglet ; les composants
// montés se redessinent par le bus.
async function crReload() {
  const dl = window.cockpitDataLoader;
  dl.invalidateCache("creator_");
  await dl.loadPanel("creator");
  crSet({ tick: crBus.state.tick + 1 });
}
function crTrack(type, payload) {
  try { if (typeof window.track === "function") window.track(type, payload); } catch (e) { /* télémétrie best-effort */ }
}

async function crRunRefresh(opts) {
  const o = opts || {};
  if (crBus.state.refresh.phase === "running") return;
  const started = Date.now(), auto = !!o.auto, due = o.due || [];
  crMarkLaunch(started);
  crSet({ refresh: { phase: "running", auto, due, startedAt: started } });
  crTrack(auto ? "creator_auto_refresh" : "creator_refresh", { age_min: o.ageMin == null ? null : o.ageMin, due: due.length });
  let since;
  try {
    const r = await fetch(window.SUPABASE_URL + "/functions/v1/creator-refresh",
                          { method: "POST", headers: await window.sb.freshHeaders() });
    const body = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(body.error || String(r.status));
    since = Date.parse(body.dispatched_at) || started;
  } catch (e) {
    crSet({ refresh: { phase: "error", auto, text: `lancement impossible (${e.message})` } });
    return;
  }
  while (Date.now() - started < CR_POLL_MAX_MS) {
    await new Promise(res => setTimeout(res, CR_POLL_MS));
    let last = 0;
    try { last = await crLastCollect(); } catch (e) { continue; }   // une sonde ratée n'arrête pas l'attente
    if (last > since) {
      try { await crSettle(last); await crReload(); } catch (e) {
        crSet({ refresh: { phase: "error", auto, text: `collecte faite, rechargement impossible (${e.message})` } });
        return;
      }
      crSet({ refresh: { phase: "done", auto, at: last } });
      return;
    }
  }
  crSet({ refresh: { phase: "error", auto, text: "pas de nouvelle collecte au bout de 6 min, voir GitHub Actions" } });
}

// À l'ouverture : une sonde légère (dernière collecte en base). Plus récente
// que les chiffres en mémoire, elle fait recharger l'onglet. Puis, si un post
// est devenu dû depuis cette collecte, la collecte repart seule (au plus une
// fois toutes les 30 min depuis ce navigateur).
async function crOnOpen() {
  const V = window.creatorView;
  const raw = window.CREATOR_DATA || {};
  if (raw._demo || !window.sb || typeof window.sb.freshHeaders !== "function" || !window.SUPABASE_URL) return;
  const t0 = Date.now();
  if (t0 - crOpenAt < CR_OPEN_GAP_MS || crBus.state.refresh.phase === "running") return;
  crOpenAt = t0;
  let last;
  try { last = await crLastCollect(); } catch (e) { return; }   // sonde muette : on garde ce qu'on a
  const mem = Date.parse(V.freshness(raw).updatedAt) || 0;
  if (last > mem + 1000) {
    crSet({ probe: { phase: "reloading", at: last } });
    try { await crSettle(last); await crReload(); } catch (e) { crSet({ probe: { phase: "idle" } }); return; }
    const seen = Date.now();
    crSet({ probe: { phase: "reloaded", at: last, seen } });
    setTimeout(() => { if (crBus.state.probe.seen === seen) crSet({ probe: { phase: "idle" } }); }, 20000);
  }
  if (crBus.state.refresh.phase === "running") return;
  const now = Date.now();
  const plan = V.autoRefresh(V.build(window.CREATOR_DATA || {}), last, now, crLastLaunch());
  crSet({ auto: plan });
  if (plan.go) crRunRefresh({ auto: true, due: plan.due, ageMin: Math.round((now - last) / 60000) });
}

function crDueText(list) {
  const V = window.creatorView;
  const names = list.slice(0, 2).map(d => `${V.label(d.ep)} sur ${V.NET[d.net].label} (${V.tFmt.format(d.due)})`);
  if (list.length > 2) names.push(V.plural(list.length - 2, "autre post", "autres posts"));
  return `${crList(names)} ${list.length > 1 ? "sont sortis" : "est sorti"}`;
}

function CrRefresh() {
  const V = window.creatorView;
  const s = useCrBus();
  const rf = s.refresh, pr = s.probe;
  const busy = rf.phase === "running";
  const run = () => {
    const raw = window.CREATOR_DATA || {};
    const last = Date.parse(V.freshness(raw).updatedAt) || 0, now = Date.now();
    crRunRefresh({ auto: false, due: V.dueSince(V.build(raw), last, now),
                   ageMin: last ? Math.round((now - last) / 60000) : null });
  };
  let msg = "", tone = "";
  if (busy) {
    msg = rf.auto && rf.due.length
      ? `Collecte lancée automatiquement : ${crDueText(rf.due)} depuis la dernière collecte. Environ 1 à 2 min.`
      : "Relève Buffer et les compteurs publics, environ 1 à 2 min.";
  } else if (rf.phase === "error") {
    msg = `Échec${rf.auto ? " de la collecte automatique" : ""} : ${rf.text}.`;
    tone = " is-alert";
  } else if (pr.phase === "reloading") {
    msg = "Nouvelle collecte en base, rechargement des chiffres…";
  } else if (pr.phase === "reloaded") {
    msg = `Nouvelle collecte de ${V.tFmt.format(pr.at)} trouvée : chiffres rechargés.`;
  } else if (rf.phase === "done") {
    msg = `Chiffres à jour, collecte de ${V.tFmt.format(rf.at)}${rf.auto ? " lancée automatiquement" : ""}.`;
  } else if (s.auto && s.auto.reason === "recent" && s.auto.due.length) {
    msg = `${crDueText(s.auto.due)} après la dernière collecte : Rafraîchir pour ${s.auto.due.length > 1 ? "leurs" : "ses"} premiers chiffres.`;
  }
  return (
    <div className="cr-refresh">
      <button type="button" className="cr-view-t" onClick={run} disabled={busy} aria-busy={busy}>
        {busy ? "Collecte en cours…" : "Rafraîchir"}
      </button>
      <span className={`cr-refresh-s${tone}`} role="status">{msg}</span>
    </div>
  );
}

// Bouton « Copier le prompt » : tout l'état de l'onglet en Markdown, verdicts,
// alertes et franchises compris (creatorView.prompt), plus les licences citées
// dans l'actualité quand elles sont chargées, à coller dans Claude.
async function crCopy(text) {
  if (navigator.clipboard && window.isSecureContext) {
    try {
      await navigator.clipboard.writeText(text);
      return "clipboard";
    } catch (e) { /* permission refusée : ancienne méthode ci-dessous */ }
  }
  // file://, contexte non sécurisé ou presse-papiers refusé
  const ta = document.createElement("textarea");
  ta.value = text; ta.setAttribute("readonly", ""); ta.style.position = "fixed"; ta.style.opacity = "0";
  document.body.appendChild(ta);
  ta.select();
  let ok = false;
  try { ok = document.execCommand("copy"); } catch (e) { ok = false; }
  ta.remove();
  if (!ok) throw new Error("copie refusée par le navigateur");
  return "legacy";
}

function CrCopyPrompt() {
  const [st, setSt] = useCrState({ phase: "idle" });
  const copy = async () => {
    try {
      const V = window.creatorView;
      const ideas = crIdeasMemo.list || [];
      const text = V.prompt(window.CREATOR_DATA || {}, Date.now()) + (ideas.length ? `\n${V.ideasPrompt(ideas)}` : "");
      const method = await crCopy(text);
      setSt({ phase: "done", size: text.length });
      crTrack("creator_prompt_copied", { chars: text.length, method, ideas: Math.min(ideas.length, 12) });
    } catch (e) {
      setSt({ phase: "error", text: String((e && e.message) || e).replace(/[.\s]+$/, "") });
    }
  };
  return (
    <div className="cr-refresh">
      <button type="button" className="cr-view-t" onClick={copy}>Copier le prompt</button>
      <span className={`cr-refresh-s${st.phase === "error" ? " is-alert" : ""}`} role="status">
        {st.phase === "done" ? `Copié (${window.creatorView.nf.format(st.size)} caractères), à coller dans Claude.`
          : st.phase === "error" ? `Échec : ${st.text}.` : ""}
      </span>
    </div>
  );
}

// ── Idées d'épisodes ───────────────────────────────────────────
// Les licences suivies (jeux, anime, séries) citées dans l'actualité gaming et
// anime des 14 derniers jours. Chargées après le montage, par des requêtes
// dédiées et légères, gardées 6 h pour la session.
const CR_IDEAS_TTL = 6 * 3600e3;
let crIdeasMemo = { data: null, key: "", list: null };

function crLoadIdeas(force) {
  const st = crBus.state.ideas;
  if (st.phase === "loading") return;
  if (!force && st.data && Date.now() - st.at < CR_IDEAS_TTL) return;
  const dl = window.cockpitDataLoader;
  if (!dl || !dl.T2 || typeof dl.T2.creator_ideas !== "function") {
    crSet({ ideas: { phase: "error", text: "chargeur absent" } });
    return;
  }
  if (st.data) dl.invalidateCache("creator_ideas");
  crSet({ ideas: Object.assign({}, st, { phase: "loading" }) });
  dl.T2.creator_ideas()
    .then(data => crSet({ ideas: { phase: "ready", data, at: Date.now() } }))
    .catch(e => crSet({ ideas: { phase: "error", text: (e && e.message) || "erreur", data: st.data, at: st.at } }));
}
// Le calcul croise quelques milliers de titres et une centaine de licences : fait
// une fois par jeu de données et par liste d'épisodes, pas à chaque rendu.
function crIdeasFor(data, eps, now) {
  const V = window.creatorView;
  const key = eps.map(e => e.slug).join(",");
  if (crIdeasMemo.data !== data || crIdeasMemo.key !== key) {
    const since = data && data.since ? Date.parse(data.since) : now - 14 * V.DAY;
    crIdeasMemo = { data, key, list: data ? V.episodeIdeas(data.articles, data.licences, eps, { since, examples: 3 }) : null };
  }
  return crIdeasMemo.list;
}

function CrIdeas({ eps, demo, now }) {
  const V = window.creatorView;
  const s = useCrBus();
  const [only, setOnly] = useCrState("all");
  const [open, setOpen] = useCrState(false);
  useCrEffect(() => {
    if (demo) return undefined;
    const t = setTimeout(() => crLoadIdeas(false), 250);   // après le premier rendu de l'onglet
    return () => clearTimeout(t);
  }, [demo]);
  const st = demo ? { phase: "ready", data: (window.CREATOR_DATA || {}).ideas || null } : s.ideas;
  const list = st.data ? crIdeasFor(st.data, eps, now) || [] : [];
  const fresh = list.filter(i => i.status === "jamais");
  const pick = only === "new" ? fresh : list;
  const MAX = 8, shown = open ? pick : pick.slice(0, MAX);
  const choices = [{ id: "all", label: `Toutes (${list.length})` }, { id: "new", label: `Jamais traitées (${fresh.length})` }];
  let body;
  if (!st.data && (st.phase === "idle" || st.phase === "loading")) {
    body = <p className="cr-ideas-state" aria-busy="true">Recherche dans l'actualité des 14 derniers jours…</p>;
  } else if (!st.data) {
    body = (
      <p className="cr-ideas-state">
        Actualité indisponible pour l'instant.{" "}
        <button type="button" className="cr-view-t" onClick={() => crLoadIdeas(true)}>Réessayer</button>
      </p>
    );
  } else if (!(st.data.licences || []).length) {
    body = <p className="cr-ideas-state">Aucune licence suivie pour l'instant : les jeux de Gaming et les séries de la Médiathèque alimentent cette carte.</p>;
  } else if (!list.length) {
    body = <p className="cr-ideas-state">Aucune licence suivie n'est citée dans l'actualité des 14 derniers jours.</p>;
  } else if (!pick.length) {
    body = <p className="cr-ideas-state">Toutes les licences citées ont déjà un épisode.</p>;
  } else {
    body = (
      <>
        <ol className="cr-ideas">
          {shown.map((i, k) => (
            <li key={`${k}|${i.name}`} className="cr-idea">
              <div className="cr-idea-h">
                <b className="cr-idea-name">{i.name}</b>
                <span className="cr-idea-n">{V.plural(i.count, "article", "articles")}</span>
                {i.status === "jamais"
                  ? <span className="cr-vd is-new">jamais traitée</span>
                  : <span className="cr-vd is-done">déjà traitée : {crList(i.episodes.slice(0, 4).map(V.label))}{i.episodes.length > 4 ? "…" : ""}</span>}
              </div>
              <ul className="cr-idea-ex">
                {i.examples.slice(0, 2).map(e => {
                  const url = crSafeUrl(e.url), d = e.date ? Date.parse(e.date) : NaN;
                  return (
                    <li key={e.title}>
                      {url ? <a href={url} target="_blank" rel="noopener noreferrer">{e.title}</a> : <span>{e.title}</span>}
                      <span className="cr-when">{[e.source, isFinite(d) ? V.dShort.format(d) : null].filter(Boolean).join(" · ")}</span>
                    </li>
                  );
                })}
              </ul>
            </li>
          ))}
        </ol>
        <CrMore open={open} rest={pick.length - MAX} onToggle={() => setOpen(!open)}
                one="autre licence" many="autres licences" less="Replier la liste" />
        <p className="cr-ideas-foot">
          {V.plural((st.data.articles || []).length, "titre lu", "titres lus")} dans les flux gaming et anime,
          {" "}{V.plural((st.data.licences || []).length, "licence suivie", "licences suivies")}.
          {st.phase === "loading" ? " Mise à jour…" : ""}
        </p>
      </>
    );
  }
  return (
    <section className="cr-card" aria-labelledby="cr-id-h">
      <div className="cr-card-h">
        <h2 id="cr-id-h">Idées d'épisodes</h2>
        {list.length > 0 && (
          <div className="cr-seg cr-seg-sm" role="radiogroup" aria-label="Licences affichées">
            {choices.map(o => (
              <button key={o.id} type="button" role="radio" aria-checked={only === o.id}
                      className={`cr-seg-b${only === o.id ? " is-on" : ""}`} onClick={() => { setOnly(o.id); setOpen(false); }}>
                {o.label}
              </button>
            ))}
          </div>
        )}
      </div>
      <p className="cr-card-sub">
        Les licences que tu suis (jeux, anime, séries) citées dans l'actualité gaming et anime des 14 derniers jours,
        avec ce que la chaîne en a déjà fait. Les titres viennent des flux, tels quels.
      </p>
      {body}
    </section>
  );
}

// ── Programmation ──────────────────────────────────────────────
function CrProgramme({ eps, now }) {
  const V = window.creatorView;
  const items = V.programme(eps, now);
  const q = V.queueEnd(eps, now);
  if (!items.length) {
    return <p className="cr-prog-foot is-warn"><b>Plus rien de programmé.</b> La prochaine collecte le confirmera.</p>;
  }
  return (
    <>
      <div className="cr-prog">
        {items.map(({ ep, due }) => (
          <div key={ep.slug} className={`cr-day${V.startOfDay(due) === V.startOfDay(now) ? " is-today" : ""}`}>
            <div className="cr-day-d">{V.dayLabel(due, now)}</div>
            <div className="cr-day-ep" title={ep.title}>{V.label(ep)} · {ep.title}</div>
            <ul>
              {V.NETWORKS.map(n => {
                const sl = V.slot(ep, n.id);
                const t = sl ? (sl.sent_at ? Date.parse(sl.sent_at) : sl.due_at ? Date.parse(sl.due_at) : null) : null;
                const text = !sl ? CR_NONE : sl.status === "sent" ? `✓ ${V.tFmt.format(t)}`
                  : sl.status === "error" ? "⚠ échec" : sl.status === "missing" ? "✕ supprimé" : (t ? V.tFmt.format(t) : CR_NONE);
                const tone = sl && sl.status === "sent" ? " is-ok" : sl && ["error", "missing"].includes(sl.status) ? " is-alert" : "";
                return (
                  <li key={n.id} title={t ? V.at(t) : undefined}>
                    <i className={`cr-dot cr-bg-${n.cls}`} />{n.label}<span className={`cr-t${tone}`}>{text}</span>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </div>
      {q
        ? <p className={`cr-prog-foot${q.days <= 2 ? " is-warn" : ""}`}>
            Dernier épisode programmé : <b>{V.label(q.ep)}, {V.dLong.format(q.t)}</b>, {V.inDays(q.t, now)}.
          </p>
        : <p className="cr-prog-foot"><b>Tout est publié.</b> Rien d'autre en attente dans Buffer.</p>}
    </>
  );
}

// ── Chiffres clés ──────────────────────────────────────────────
function CrSpark({ values }) {
  const n = values.length;
  if (n < 2) return null;
  const W = 300, H = 44, max = Math.max(1, ...values);
  const x = i => (i / (n - 1)) * (W - 8) + 4, y = v => H - 4 - (v / max) * (H - 10);
  const line = values.map((v, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join("");
  return (
    <svg className="cr-spark" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" role="img"
         aria-label={`Vues gagnées par jour sur ${n} jours`}>
      <path d={`${line}L${x(n - 1)},${H}L${x(0)},${H}Z`} className="cr-spark-area" />
      <path d={line} className="cr-spark-line" vectorEffect="non-scaling-stroke" />
      <circle cx={x(n - 1)} cy={y(values[n - 1])} r={4} className="cr-end-dot" />
    </svg>
  );
}

function CrKpis({ eps, raw, now }) {
  const V = window.creatorView;
  const all = V.agg(eps, "all");
  const d24 = V.gain24(eps, "all");
  const days = V.daily(eps, "all", 14, now).map(d => d.total);
  const stat = (key, name) => {
    const v = V.total(eps, "all", key);
    return <div key={key}><b>{v == null ? CR_NONE : V.big(v)}</b><span>{name}</span></div>;
  };
  const delta = d => (d == null ? null : `${d > 0 ? "▲ +" : ""}${V.big(d)} en 24 h`);
  return (
    <section className="cr-kpis" aria-label="Chiffres clés">
      <article className="cr-tile cr-hero-tile">
        <div className="cr-tile-h">
          <span className="cr-label">Vues, tous réseaux</span>
          <span className={`cr-delta${d24 > 0 ? " is-up" : ""}`}>{delta(d24) || "pas encore de relevé"}</span>
        </div>
        <div className="cr-hero-n">{V.big(all.views)}</div>
        <CrSpark values={days} />
        <div className="cr-mini">
          <span><b>{V.nf.format(all.live)}</b> post{all.live >= 2 ? "s" : ""} en ligne sur {V.nf.format(all.planned)}</span>
          <span>Engagement <b>{all.eng == null ? CR_NONE : V.pf.format(all.eng)}</b></span>
          <span>Regardé <b>{all.watched == null ? CR_NONE : V.pf0.format(all.watched)}</b></span>
        </div>
        <div className="cr-hero-stats">
          {stat("reactions", "J'aime")}{stat("comments", "Commentaires")}{stat("shares", "Partages")}{stat("saves", "Enregistrements")}
        </div>
      </article>
      {V.NETWORKS.map(n => {
        const a = V.agg(eps, n.id), share = all.views > 0 ? a.views / all.views : 0;
        const d = V.gain24(eps, n.id);
        const aud = V.audience(raw.audience, n.id);
        const next = !a.live ? Math.min(...eps.map(ep => V.slot(ep, n.id))
          .filter(sl => sl && V.PENDING.includes(sl.status) && sl.due_at).map(sl => Date.parse(sl.due_at))) : Infinity;
        return (
          <article className="cr-tile" key={n.id}>
            <div className="cr-tile-h">
              <span className="cr-net"><i className={`cr-dot cr-bg-${n.cls}`} />{n.label}</span>
            </div>
            <div className="cr-tile-n">{V.big(a.views)}</div>
            <div className={`cr-meter cr-track-${n.cls}`} role="img" aria-label={`${V.pf0.format(share)} des vues`}>
              <i className={`cr-bg-${n.cls}`} style={{ width: `${(share * 100).toFixed(1)}%` }} />
            </div>
            <div className="cr-mini">
              <span><b>{V.pf0.format(share)}</b> des vues</span>
              {d != null && <span className={`cr-delta${d > 0 ? " is-up" : ""}`}>{delta(d)}</span>}
            </div>
            <div className="cr-mini">
              {aud && (
                <span>
                  <b>{V.nf.format(aud.followers)}</b>{aud.followers >= 2 ? " abonnés" : " abonné"}
                  {aud.change ? ` (${aud.change > 0 ? "+" : ""}${V.nf.format(aud.change)} en 7 j)` : ""}
                </span>
              )}
              <span>Engagement <b>{a.eng == null ? CR_NONE : V.pf.format(a.eng)}</b></span>
              {a.watched != null && <span>Regardé <b>{V.pf0.format(a.watched)}</b></span>}
            </div>
            {isFinite(next) && <div className="cr-next">Premier post {V.dayLabel(next, now)} à {V.tFmt.format(next)}</div>}
          </article>
        );
      })}
    </section>
  );
}

// ── Notes de lecture ───────────────────────────────────────────
// Les heures de collecte sont lues dans les données (heures des relevés
// publics), pas écrites en dur : le planning bouge et les crons partent en retard.
function crCollectNote(raw, now) {
  const V = window.creatorView;
  const cols = V.collections(raw, now, { days: 2 });
  if (!cols.length) return "Aucune collecte relevée ces deux derniers jours.";
  const groups = [];
  for (const c of cols) {
    const day = V.dayLabel(c.at, now), g = groups[groups.length - 1];
    if (g && g.day === day) g.times.push(V.tFmt.format(c.at));
    else groups.push({ day, times: [V.tFmt.format(c.at)] });
  }
  const n24 = cols.filter(c => now - c.at <= V.DAY).length;
  return `Dernières collectes : ${groups.map(g => `${g.day} à ${crList(g.times)}`).join(" ; ")}` +
    ` (${V.plural(n24, "collecte", "collectes")} sur les dernières 24 h).`;
}

function CrNotes({ raw, now }) {
  const V = window.creatorView;
  const P = V.PUSH_AT, T = V.TAKEOFF;
  return (
    <section className="cr-notes" aria-labelledby="cr-notes-h">
      <h2 id="cr-notes-h">Comment lire l'onglet</h2>
      <ul>
        <li>Les chiffres viennent de Buffer, qui relit chaque réseau une fois par jour (jusqu'à 24 h de retard sur les applis), et des compteurs publics TikTok et YouTube relus à chaque collecte. {crCollectNote(raw, now)}</li>
        <li>La collecte passe plusieurs fois par jour, souvent en retard. « Rafraîchir » la relance ; à l'ouverture de l'onglet, elle repart seule quand un post est sorti depuis la dernière collecte, au plus une fois toutes les 30 minutes.</li>
        <li>Les compteurs publics couvrent les posts TikTok et YouTube des 14 derniers jours. Pour un même chiffre, l'onglet garde le plus haut des deux sources : un compteur ne recule pas.</li>
        <li>Verdict à J+1 : poussé au-delà de {V.nf.format(P.tiktok)} vues sur TikTok, {V.nf.format(P.youtube)} sur YouTube et {V.nf.format(P.instagram)} sur Instagram ; non diffusé sous {V.pf0.format(V.FLOOR)} de la médiane des {V.ROLLING} derniers posts diffusés du réseau ; test initial entre les deux. Décolle : le 2e jour ajoute au moins {V.pf0.format(T.tiktok)} des vues de J+1 sur TikTok, {V.pf0.format(T.youtube)} sur YouTube, {V.pf0.format(T.instagram)} sur Instagram.</li>
        <li>Les vues gagnées par jour sont réparties entre deux relevés au prorata du temps : la soirée de publication compte pour son jour, même quand le relevé suivant tombe après minuit. « En 24 h » couvre exactement les 24 h qui précèdent le dernier relevé. Engagement = (j'aime + commentaires + partages + enregistrements) / vues.</li>
        <li>Regardé = durée moyenne de visionnage rapportée à la durée de la vidéo, pour les réseaux qui la donnent (TikTok, Instagram).</li>
        <li>Abonnés : lus sur les pages publiques TikTok et YouTube quand elles affichent le compteur. Instagram ne le permet pas sans connexion : sa tuile n'en parle pas.</li>
        <li>L'offre gratuite de Buffer limite ses statistiques aux 31 derniers jours : un post qui n'est plus relu garde ses derniers chiffres.</li>
      </ul>
    </section>
  );
}

// ── Onglet ─────────────────────────────────────────────────────
function PanelCreator() {
  const V = window.creatorView;
  useCrBus();   // redessine l'onglet quand une collecte ou une sonde recharge les données
  const raw = window.CREATOR_DATA || {};
  const now = Date.now();
  const eps = V.build(raw);
  const fresh = V.freshness(raw);
  const demo = !!raw._demo;
  const [net, setNet] = useCrState(crReadNet);
  const [tables, setTables] = useCrState({ daily: false, launch: false });
  const [win, setWin] = useCrState(null);   // null : fenêtre réglée sur l'âge du dernier épisode
  useCrEffect(() => { crOnOpen(); }, []);
  const chooseNet = id => {
    setNet(id);
    try { localStorage.setItem(CR_NET_KEY, id); } catch (e) { /* navigation privée */ }
  };
  const flip = key => setTables(Object.assign({}, tables, { [key]: !tables[key] }));
  const nets = V.netsOf(net);
  const dailyData = V.daily(eps, net, 30, now);
  // Courbes recalculées quand les tables changent (rechargement) ou le réseau,
  // pas à chaque rendu (survol, bascule d'un tableau).
  const cs = useCrMemo(() => V.curves(eps, net), [raw.episodes, raw.posts, raw.readings, raw.live, net]);
  const hl = cs.length ? cs.reduce((a, c) => (c.pub > a.pub ? c : a)) : null;
  const autoWin = hl ? V.startWindow(hl.maxAge, CR_WINDOWS) : CR_WINDOWS[1];
  const w = win || autoWin;
  // Norme des épisodes précédents, plafond de l'axe (90e centile arrondi) et
  // courbes qui le dépassent vraiment, pour la fenêtre choisie.
  const model = useCrMemo(() => {
    if (!hl) return null;
    const cap = V.startCap(cs, w, { target: hl }), sc = V.niceScale(Math.max(1, cap.cap));
    return { hl, band: V.startBand(cs, { target: hl, maxAge: w }), sc, yTop: sc.max,
             over: cap.over.filter(o => o.value > sc.max + 1e-9 && o.ep.slug !== hl.ep.slug) };
  }, [cs, w]);

  const header = (
    <header className="cr-hero">
      <div className="cr-eyebrow">Business · chaîne Once Upon a Nerd</div>
      <h1 className="cr-title">L'adoption des posts</h1>
      <p className="cr-sub">
        {fresh.liveAt ? `Compteurs publics du ${V.at(Date.parse(fresh.liveAt))} · ` : ""}
        {fresh.metricsAt ? `relevé Buffer du ${V.at(Date.parse(fresh.metricsAt))}` : "pas encore de relevé Buffer"}
        {fresh.updatedAt ? ` · collecte du ${V.at(Date.parse(fresh.updatedAt))}` : ""}
        {demo ? " · données de démonstration" : ""}
      </p>
      <div className="cr-actions">
        {!demo && <CrRefresh />}
        {eps.length > 0 && <CrCopyPrompt />}
      </div>
    </header>
  );

  if (!eps.length) {
    return (
      <div className="cr-panel">
        {header}
        <div className="cr-state">
          <h2>Aucun épisode pour l'instant</h2>
          <p>L'onglet se remplit à la première collecte (GitHub Actions, plusieurs fois par jour) dès qu'un post est programmé dans Buffer.</p>
        </div>
        <CrNotes raw={raw} now={now} />
      </div>
    );
  }

  const vs = V.verdicts(eps, now);
  const vmap = new Map(vs.map(v => [`${v.ep.slug}|${v.net}`, v]));
  const rates = V.pushRates(eps, now, { verdicts: vs });
  const banner = crBanner(eps, vs, fresh, now);
  const republish = V.toRepublish(eps, now, { verdicts: vs, updatedAt: fresh.updatedAt });
  const fr = V.franchises(eps, now, { verdicts: vs });
  const summary = crLaunchSummary(cs, model, w);
  const over = model ? model.over : [];
  return (
    <div className="cr-panel">
      {header}
      <CrAlerts list={banner} />
      <CrKpis eps={eps} raw={raw} now={now} />

      <div className={`cr-duo${republish.length ? "" : " is-single"}`}>
        <CrVerdicts eps={eps} vmap={vmap} rates={rates} now={now} />
        <CrRepublish items={republish} now={now} />
      </div>

      <div className="cr-filters">
        <span className="cr-f-label" id="cr-net-label">Réseau</span>
        <div className="cr-seg" role="radiogroup" aria-labelledby="cr-net-label">
          {[{ id: "all", label: "Tous" }, ...V.NETWORKS].map(o => (
            <button key={o.id} type="button" role="radio" aria-checked={net === o.id}
                    className={`cr-seg-b${net === o.id ? " is-on" : ""}`} onClick={() => chooseNet(o.id)}>
              {o.cls && <i className={`cr-dot cr-bg-${o.cls}`} />}{o.label}
            </button>
          ))}
        </div>
        <span className="cr-f-note">S'applique aux graphiques et au tableau ci-dessous.</span>
      </div>

      <section className="cr-charts">
        <article className="cr-card">
          <div className="cr-card-h">
            <h2>Vues gagnées par jour</h2>
            <button type="button" className="cr-view-t" aria-pressed={tables.daily} onClick={() => flip("daily")}>
              {tables.daily ? "Voir le graphique" : "Voir le tableau"}
            </button>
          </div>
          <p className="cr-card-sub">Par réseau, sur les 30 derniers jours, de minuit à minuit (heure de ton navigateur), réparties entre deux relevés au prorata du temps.</p>
          <div className="cr-legend">{nets.map(n => <span key={n.id}><i className={`cr-sw cr-bg-${n.cls}`} />{n.label}</span>)}</div>
          {tables.daily
            ? <CrDataTable head={["Jour", ...nets.map(n => n.label), ...(nets.length > 1 ? ["Total"] : [])]}
                           rows={[...dailyData].reverse().map(d => [V.dLong.format(d.day), ...nets.map(n => V.nf.format(Math.round(d.vals[n.id]))),
                                                                     ...(nets.length > 1 ? [V.nf.format(Math.round(d.total))] : [])])} />
            : <CrDaily data={dailyData} nets={nets} />}
        </article>
        <article className="cr-card">
          <div className="cr-card-h">
            <h2>Démarrage des épisodes</h2>
            <div className="cr-card-tools">
              {!tables.launch && cs.length > 0 && (
                <div className="cr-seg cr-seg-sm" role="radiogroup" aria-label="Fenêtre du graphique">
                  {CR_WINDOWS.map(d => (
                    <button key={d} type="button" role="radio" aria-checked={w === d}
                            className={`cr-seg-b${w === d ? " is-on" : ""}`} onClick={() => setWin(d)}>J+{d}</button>
                  ))}
                </div>
              )}
              <button type="button" className="cr-view-t" aria-pressed={tables.launch} onClick={() => flip("launch")}>
                {tables.launch ? "Voir le graphique" : "Voir le tableau"}
              </button>
            </div>
          </div>
          <p className="cr-card-sub">
            Vues cumulées depuis la mise en ligne, comparées aux épisodes précédents au même âge. Survole une courbe pour
            son rang ; au clavier, flèches gauche et droite pour l'âge, haut et bas pour l'épisode.
          </p>
          <div className="cr-legend">
            <span><i className="cr-lk cr-k-hl" />{hl ? `${V.label(hl.ep)}, le dernier` : "Dernier épisode"}</span>
            {model && model.band.length > 1 && <span><i className="cr-lk cr-k-med" />Médiane des précédents</span>}
            {model && model.band.length > 1 && <span><i className="cr-sw cr-k-band" />Moitié centrale (25e à 75e centile)</span>}
            <span><i className="cr-lk cr-k-ep" />Les autres épisodes</span>
            {!tables.launch && over.length > 0 && (
              <span className="cr-over">Hors échelle : {crList(over.slice(0, 3).map(o => `${V.label(o.ep)} (${V.big(o.value)})`))}</span>
            )}
          </div>
          {summary && <p className="cr-launch-sum">{summary}</p>}
          {tables.launch
            ? <CrDataTable head={["Épisode", "J+1", "J+3", "J+7", "J+14", "J+30", "Rang à J+1"]}
                           rows={[["Médiane, tous épisodes", ...[1, 3, 7, 14, 30].map(j => {
                                    const m = V.median(cs.map(c => V.valueAt(c, j)).filter(v => v != null));
                                    return m == null ? CR_NONE : V.nf.format(Math.round(m));
                                  }), CR_NONE],
                                  ...[...cs].sort((a, b) => b.pub - a.pub).map(c => [`${V.label(c.ep)} ${c.ep.title}`,
                                    ...[1, 3, 7, 14, 30].map(j => { const v = V.valueAt(c, j); return v == null ? CR_NONE : V.nf.format(Math.round(v)); }),
                                    crRank(V.rankAt(cs, c.ep, 1)) || CR_NONE])]} />
            : <CrLaunch curves={cs} win={w} model={model} />}
        </article>
      </section>

      <section className="cr-card" aria-labelledby="cr-ep-h">
        <div className="cr-card-h"><h2 id="cr-ep-h">Épisodes</h2></div>
        <p className="cr-card-sub">Vues par réseau au dernier relevé et verdict à J+1. Clique un épisode pour voir le détail de chaque post.</p>
        <CrEpisodes eps={eps} sel={net} now={now} vmap={vmap} />
      </section>

      <CrFranchises rows={fr} />
      <CrIdeas eps={eps} demo={demo} now={now} />

      <section className="cr-card" aria-labelledby="cr-prog-h">
        <div className="cr-card-h"><h2 id="cr-prog-h">Programmation</h2></div>
        <p className="cr-card-sub">Les prochains posts, à l'heure de ton navigateur.</p>
        <CrProgramme eps={eps} now={now} />
      </section>

      <CrNotes raw={raw} now={now} />
    </div>
  );
}

window.PanelCreator = PanelCreator;
