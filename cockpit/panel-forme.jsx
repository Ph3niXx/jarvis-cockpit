// cockpit/panel-forme.jsx
// Onglet Forme : la course (Strava) et le corps (balance Withings).
// Question : où en est ma forme, d'après ce qu'on sait ?
//
// Les deux sources peuvent rester muettes des mois. Aucune fenêtre n'est donc
// calée sur aujourd'hui par principe : si la dernière donnée est vieille, ou si
// sa source est arrêtée, on compte à partir d'elle et on le dit (« du 13 avril
// au 12 mai »). Dès qu'une sortie ou une pesée récente arrive, les mêmes calculs
// repartent d'aujourd'hui, sans rien toucher ici.
//
// Tout se calcule ici, sur les lignes brutes que pose le chargeur
// (FORME_DATA._raw et ._withings).
(function () {
  const { useState, useMemo } = React;
  const { cx, fmt, Page, Band, Glass, Head, Section, Btn, Rest, Ext, Seg, Lamps, Lamp, Lines, Facts, Bars, Tip, Empty, Sheet, useKept, useWidth, useAway } = window.UI;
  const Ico = window.Icon;

  // ── Dates et mesures ──────────────────────────────────────────────────
  const DAY = 86400000;
  const WEEKS = 26;
  const day0 = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const addDays = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
  const daysFrom = (a, b) => Math.round((day0(b) - day0(a)) / DAY);
  const monday = (d) => addDays(d, -((d.getDay() + 6) % 7));
  const localDay = (s) => {
    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s || "");
    return m ? new Date(+m[1], +m[2] - 1, +m[3]) : null;
  };
  // Un formateur par forme de date : en créer un à chaque fois coûtait un tiers de l'affichage.
  const formats = {};
  const word = (d, opts) => {
    const key = JSON.stringify(opts);
    return (formats[key] = formats[key] || new Intl.DateTimeFormat("fr-FR", opts)).format(d);
  };
  const nth = (d) => (d.getDate() === 1 ? "1er" : String(d.getDate()));
  // « 12 mai », « 1er mai », « 3 mars 2025 » : l'année ne s'écrit que si elle
  // diffère de celle de `ref` ; le jour et son mois restent sur la même ligne.
  const dated = (d, ref, month = "long") => nth(d) + "\u00a0" + word(d, { month }) + (d.getFullYear() === ref.getFullYear() ? "" : " " + d.getFullYear());
  // « du 1er au 30 juin », « du 14 novembre au 13 décembre »
  const between = (a, b, ref) => `du ${a.getMonth() === b.getMonth() && a.getFullYear() === b.getFullYear() ? nth(a) : dated(a, ref)} au ${dated(b, ref)}`;
  // Dans une phrase : « aujourd'hui », « hier », « dimanche », « le 12 mai ».
  const spokenDay = (d, now) => {
    const n = daysFrom(d, now);
    return n <= 0 ? "aujourd'hui" : n === 1 ? "hier" : n < 7 ? word(d, { weekday: "long" }) : "le " + dated(d, now);
  };
  const two = (n) => String(n).padStart(2, "0");
  // Un chrono (« 32:10 », « 1:52:05 ») et une durée (« 45 min », « 12 h 30 »).
  const clock = (s) => {
    const t = Math.round(s), h = Math.floor(t / 3600), m = Math.floor((t % 3600) / 60);
    return (h ? h + ":" + two(m) : m) + ":" + two(t % 60);
  };
  const lasting = (s) => {
    const m = Math.round(s / 60);
    return m < 60 ? m + "\u00a0min" : Math.floor(m / 60) + "\u00a0h" + (m % 60 ? "\u00a0" + two(m % 60) : "");
  };
  const num = (v) => (v === null || v === undefined || v === "" || !Number.isFinite(Number(v)) ? null : Number(v));
  const sum = (list, key) => list.reduce((s, x) => s + (x[key] || 0), 0);

  // ── Lecture des données ───────────────────────────────────────────────
  // La course, ou ce qui se fait en salle : musculation, crossfit, yoga… Les
  // autres sports, et les activités sans durée, ne disent rien de la forme.
  const kindOf = (type) => {
    const t = String(type || "").toLowerCase();
    if (t.includes("run")) return "course";
    return t === "workout" || /weight|crossfit|yoga|pilates|strength|training/.test(t) ? "workout" : null;
  };
  // Les noms posés d'office par Strava sont en anglais : traduits partout
  // (`auto`). Les siens restent tels quels ; les pictogrammes, retirés des
  // listes, reviennent dans `title`, pour le détail d'une sortie.
  const MOMENTS = { morning: "du matin", lunch: "du midi", afternoon: "de l'après-midi", evening: "du soir", night: "de nuit" };
  function naming(full, kind) {
    const own = full.replace(/[\p{Extended_Pictographic}\u{FE0F}\u{200D}]/gu, "").replace(/\s+/g, " ").trim();
    const auto = /^(?:(morning|lunch|afternoon|evening|night) )?(?:trail )?(?:run|workout|weight training|crossfit|yoga|pilates)$/i.exec(own);
    if (own && !auto) return { name: own, title: full, auto: false };
    const name = (kind === "course" ? "Sortie" : "Séance") + (auto && auto[1] ? " " + MOMENTS[auto[1].toLowerCase()] : "");
    return { name, title: own && full.includes(own) ? full.replace(own, name) : name, auto: true };
  }
  function readActivities(rows) {
    return (rows || []).map((a) => {
      const kind = kindOf(a.sport_type), at = new Date(a.start_date || NaN);
      const km = (num(a.distance_m) || 0) / 1000, sec = num(a.moving_time_s) || 0;
      return {
        id: a.id, kind, at, km, sec, ...naming(String(a.name || "").trim(), kind),
        total: Math.max(num(a.elapsed_time_s) || 0, sec), pace: km > 0 ? sec / km : null,
        hr: num(a.average_heartrate), hrMax: num(a.max_heartrate), climb: num(a.total_elevation_gain),
        watts: num(a.average_watts), kcal: num(a.calories), line: a.map_summary_polyline || null,
      };
    }).filter((a) => a.sec > 0 && !isNaN(a.at) && (a.kind === "workout" || (a.kind === "course" && a.km > 0)))
      .sort((a, b) => b.at - a.at);
  }
  function readBody(rows) {
    return (rows || []).map((m) => {
      const kg = num(m.weight_kg), water = num(m.hydration_kg);
      return { at: localDay(m.measure_date), kg, fat: num(m.fat_pct), muscle: num(m.muscle_mass_kg), water: kg && water ? (100 * water) / kg : null };
    }).filter((m) => m.at && m.kg).sort((a, b) => a.at - b.at);
  }

  // Les sources à l'arrêt, avec le jour du dernier relevé reçu : c'est la seule
  // date sûre, la collecte peut avoir tourné à vide ensuite.
  // Strava : le chargeur déclare et date la coupure. Une activité plus récente,
  // quel que soit le sport, ou une collecte redevenue verte la lève. À défaut de
  // déclaration, la surveillance dit la pause ; une semaine muette la confirme.
  // Balance : un passage raté ne suffit pas, il en faut trois d'affilée ou une
  // semaine sans réussite, et aucune pesée de la semaine. Toute autre panne
  // reste à la coque, qui la signale sans en deviner la cause.
  function stoppedSources(forme, health, lastBody, now) {
    const row = (id) => (health || []).find((r) => r.pipeline_id === id) || {};
    const read = (s) => { const d = new Date(s || NaN); return isNaN(d) ? null : d; };
    const silent = (d) => !d || daysFrom(d, now) > 7;
    const out = [];

    const strava = row("strava_sync");
    const seen = (forme._raw || []).map((a) => read(a.start_date)).reduce((a, b) => (!a || (b && b > a) ? b : a), null);
    const declared = (forme._sources_paused || []).find((s) => s.source === "Strava");
    const cut = declared ? localDay(declared.depuis) : null;
    const after = (d) => !!d && day0(d) > cut;
    const lifted = cut && (after(seen) || (strava.status === "ok" && after(read(strava.last_success_at))));
    if ((cut && !lifted) || (strava.status === "paused" && silent(seen))) out.push({ id: "strava", since: seen || cut });

    const scale = row("withings_sync"), broken = scale.status === "failing";
    const lasts = broken ? scale.consecutive_failures >= 3 || silent(read(scale.last_success_at)) : ["stale", "paused"].includes(scale.status);
    if (lasts && silent(lastBody)) out.push({ id: "withings", since: lastBody, broken });
    return out;
  }

  // Volume, allure et cœur d'un lot de sorties, pondérés par la durée.
  function totals(list) {
    const km = sum(list, "km"), sec = sum(list, "sec"), beat = list.filter((x) => x.hr);
    return { n: list.length, km, sec, pace: km ? sec / km : null, hr: beat.length ? beat.reduce((s, x) => s + x.hr * x.sec, 0) / sum(beat, "sec") : null };
  }

  // La sortie la plus rapide à chaque distance, au temps en mouvement, le même
  // que partout ailleurs. La marge est celle d'un GPS (de 98 à 106 %) : plus
  // large, 9,5 km passeraient pour un 10 km. `faster` : une sortie plus longue
  // et pourtant plus rapide, sans quoi le tableau se contredirait.
  const MARATHON = 42.195, SEMI = 21.0975;
  const DISTANCES = [["5 km", 5, "sur le 5 km"], ["10 km", 10, "sur le 10 km"], ["Semi-marathon", SEMI, "dans le semi"], ["Marathon", MARATHON, "dans le marathon"]];
  const covers = (r, d) => r.km >= d * 0.98 && r.km <= d * 1.06;
  // La course qui explique une grosse semaine, s'il y en a une.
  const raceIn = (runs) => (runs.some((r) => covers(r, MARATHON)) ? "marathon" : runs.some((r) => covers(r, SEMI)) ? "semi" : null);
  const quicker = (a, b) => (b.pace < a.pace ? b : a);
  const longer = (a, b) => (b.km > a.km ? b : a);
  function readBest(runs) {
    const best = DISTANCES.map(([label, d]) => {
      const near = runs.filter((r) => covers(r, d));
      if (!near.length) return null;
      const run = near.reduce(quicker), above = runs.filter((r) => r.km > d * 1.06 && Math.round(r.pace) < Math.round(run.pace));
      return { label, run, faster: above.length ? above.reduce(quicker) : null };
    }).filter(Boolean);
    const longest = runs.length ? runs.reduce(longer) : null;
    if (longest && !best.some((r) => r.run === longest)) best.push({ label: "Plus longue sortie", run: longest });
    return best;
  }

  function readForme(forme, health, now) {
    const moves = readActivities(forme._raw), body = readBody(forme._withings);
    const runs = moves.filter((a) => a.kind === "course"), gym = moves.filter((a) => a.kind === "workout");
    const lastMove = moves[0] ? moves[0].at : null, lastBody = body.length ? body[body.length - 1].at : null;
    const oldest = moves.length ? moves[moves.length - 1].at : null;
    const stopped = stoppedSources(forme, health, lastBody, now);
    const isOff = (id) => stopped.some((s) => s.id === id);
    // Trente jours sans rien : la fenêtre des trente derniers jours serait vide.
    const old = (d, id) => !d || isOff(id) || daysFrom(d, now) >= 30;
    const moveOld = old(lastMove, "strava"), bodyOld = old(lastBody, "withings");
    const end = moveOld && lastMove ? day0(lastMove) : day0(now);

    // Les 26 dernières semaines connues, du lundi au dimanche. La dernière est
    // entamée si elle court encore, ou si la source s'est arrêtée au milieu.
    const first = addDays(monday(end), -7 * (WEEKS - 1));
    const weeks = Array.from({ length: WEEKS }, (_, i) => ({ from: addDays(first, 7 * i), runs: [], gym: [] }));
    if (daysFrom(monday(end), end) < 6) weeks[WEEKS - 1].cut = isOff("strava") ? `relevés arrêtés ${spokenDay(end, now)}` : moveOld ? null : "semaine en cours";
    moves.forEach((a) => {
      const w = weeks[Math.floor(daysFrom(first, a.at) / 7)];
      if (w) (a.kind === "course" ? w.runs : w.gym).push(a);
    });

    // Trente jours, et les trente d'avant si les données remontent jusque-là.
    const thirty = (to) => {
      const inside = (a) => a.at >= addDays(to, -29) && a.at < addDays(to, 1);
      return { runs: totals(runs.filter(inside)), gym: totals(gym.filter(inside)) };
    };
    const month = { from: addDays(end, -29), ...thirty(end), was: oldest && oldest < addDays(end, -59) ? thirty(addDays(end, -30)) : null };

    const year = (runs[0] ? runs[0].at : now).getFullYear();
    const load = new Map();
    runs.forEach((r) => { const key = monday(r.at).getTime(); load.set(key, (load.get(key) || []).concat(r)); });
    const top = [...load].map(([key, list]) => ({ from: new Date(key), km: sum(list, "km"), race: raceIn(list) })).sort((a, b) => b.km - a.km).slice(0, 5);
    return {
      moves, runs, gym, body, oldest, lastMove, lastBody, stopped, moveOld, bodyOld, end, first, weeks, month, year, top,
      yearTotal: totals(runs.filter((r) => r.at.getFullYear() === year)), best: readBest(runs), since: runs.length ? word(runs[runs.length - 1].at, { month: "long", year: "numeric" }) : null,
    };
  }

  // Ce que couvre le total de l'année : « courus en 2026 » quand elle court
  // encore, « de janvier à juin 2026 » quand les relevés se sont arrêtés avant.
  function yearSpan(f) {
    const from = f.oldest.getFullYear() === f.year ? f.oldest : new Date(f.year, 0, 1);
    const to = f.end.getFullYear() === f.year ? f.end : new Date(f.year, 11, 31);
    const a = word(from, { month: "long" }), b = word(to, { month: "long" });
    if (a === b) return `courus en ${a} ${f.year}`;
    if (f.moveOld) return `${/^[ao]/.test(a) ? "d'" : "de "}${a} à ${b} ${f.year}`;
    return from.getMonth() ? `courus depuis ${a} ${f.year}` : `courus en ${f.year}`;
  }

  // ── Pièces d'un enregistreur ──────────────────────────────────────────
  // Un nombre et son unité, plus discrète. « /km » se colle au nombre.
  const Num = ({ value, unit }) => <>{value}{unit ? <small>{unit[0] === "/" ? unit : " " + unit}</small> : null}</>;
  // Une piste : à gauche ce qu'on mesure et sa valeur, à droite son tracé. Les
  // pistes d'un même cadran partagent leur axe des dates.
  function Track({ label, aside, value, unit, note, children }) {
    return (
      <div className="fm-track">
        <p className="fm-key">
          <span><b>{label}</b>{aside ? <small>{aside}</small> : null}</span>
          <span className="u-value"><Num value={value} unit={unit} /></span>
          {note ? <small>{note}</small> : null}
        </p>
        {children}
      </div>
    );
  }

  // La tendance d'une suite de sorties : à chaque date, la moyenne des sorties
  // voisines, une dizaine de jours de part et d'autre. Elle se tait là où rien
  // n'a été couru : plus de quatorze jours sans sortie coupent la ligne, et il
  // en faut trois pour en tracer un morceau. Une sortie marquée `apart` a son
  // point, mais ne tire pas la ligne : un marathon ne se court pas à l'allure
  // d'un footing.
  function tendency(points) {
    const parts = [[]];
    points.forEach((p, i) => {
      if (i && daysFrom(points[i - 1].at, p.at) > 14) parts.push([]);
      parts[parts.length - 1].push(p);
    });
    return parts.map((part) => part.filter((p) => !p.apart)).filter((part) => part.length > 2).map((part) => {
      const a = part[0], b = part[part.length - 1], days = (b.at - a.at) / DAY, steps = Math.max(8, Math.round(days / 2));
      return Array.from({ length: steps + 1 }, (_, i) => {
        const s = i / steps, near = part.map((p) => Math.exp(-0.5 * (((p.at - a.at) / DAY - s * days) / 10) ** 2));
        return { x: a.x + (b.x - a.x) * s, v: part.reduce((t, p, k) => t + p.v * near[k], 0) / near.reduce((t, k) => t + k, 0) };
      });
    });
  }

  // Un point par mesure, à sa date. `flip` : la plus petite valeur en haut (une
  // allure rapide est un petit nombre). `trend` : la ligne suit la tendance au
  // lieu de relier les points, et seul le meilleur porte sa valeur, suivie de
  // `crown` (« la plus rapide »), qui dit aussi dans quel sens lire. `span` :
  // l'écart que couvre la hauteur, pour que des pistes voisines aient la même
  // échelle. Survol, toucher ou flèches du clavier : la mesure exacte, comme sur
  // les barres du kit.
  const RISE = 22;   // place d'une étiquette au-dessus du plus haut point
  const LETTER = 7;  // largeur d'un caractère d'étiquette, en gros
  function Trace({ points, label, format, tip = format, height, flip, trend, crown, span = 0, series }) {
    const [ref, w] = useWidth();
    const [at, setAt] = useState(null);
    useAway(ref, at !== null, setAt);
    const n = points.length;
    const vals = points.map((p) => p.v), low = Math.min(...vals), high = Math.max(...vals);
    const pad = Math.max(0, span - (high - low)) / 2, lo = low - pad, hi = high + pad;
    const x = (p) => 4 + p.x * (w - 8);
    const y = (v) => { const r = hi === lo ? 0.5 : (v - lo) / (hi - lo); return RISE + (flip ? r : 1 - r) * (height - RISE - 5); };
    const lines = useMemo(() => (trend ? tendency(points) : n > 1 ? [points] : []), [points, trend]);
    const path = lines.map((line) => line.map((p, i) => (i ? "L" : "M") + x(p).toFixed(1) + " " + y(p.v).toFixed(1)).join("")).join("");
    // Jusqu'à quatre points, chacun porte sa valeur, dernier et premier d'abord.
    // Celle qui en toucherait une autre ne s'écrit pas : elle se lit au survol.
    const order = trend ? [vals.indexOf(flip ? low : high)] : n < 5 ? [...new Set([n - 1, 0, 1, 2])].filter((i) => i < n) : [];
    const written = [];
    order.forEach((i) => {
      const text = format(points[i].v) + (crown ? ", " + crown : ""), half = (text.length * LETTER) / 2;
      const mid = Math.max(half, Math.min(w - half, x(points[i])));
      if (written.every((o) => Math.abs(o.mid - mid) > o.half + half)) written.push({ i, text, mid, half });
    });
    const seek = (e) => {
      const px = e.clientX - ref.current.getBoundingClientRect().left;
      setAt(points.reduce((b, p, i) => (Math.abs(x(p) - px) < Math.abs(x(points[b]) - px) ? i : b), 0));
    };
    const onKeyDown = (e) => {
      const step = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
      if (e.key === "Escape" && at !== null) { e.preventDefault(); e.stopPropagation(); setAt(null); return; }
      if (!step) return;
      e.preventDefault();
      setAt((v) => (v === null ? (step > 0 ? 0 : n - 1) : Math.max(0, Math.min(n - 1, v + step))));
    };
    const cur = at === null ? null : points[at];
    return (
      <div className="fm-plot">
        <div ref={ref} className="fm-trace" style={{ blockSize: height, "--series": series ? `var(--${series})` : undefined }} tabIndex={0} role="img" aria-label={label}
          onPointerMove={seek} onPointerDown={seek} onPointerLeave={(e) => { if (e.pointerType === "mouse") setAt(null); }} onPointerCancel={() => setAt(null)} onBlur={() => setAt(null)} onKeyDown={onKeyDown}>
          {w > 0 ? (
            <svg width={w} height={height} aria-hidden="true">
              {path ? <path className="fm-line" d={path} /> : null}
              {n <= 80 ? points.map((p, i) => <circle key={i} className={cx("fm-dot", trend && !written.some((o) => o.i === i) && "is-soft", i === at && "is-on")} cx={x(p)} cy={y(p.v)} r={i === at ? 5 : 3} />) : null}
              {at === null ? written.map((o) => <text key={o.i} x={o.mid} y={y(points[o.i].v) - 8} textAnchor="middle">{o.text}</text>) : null}
            </svg>
          ) : null}
          {cur ? <Tip x={w ? x(cur) / w : 0}><strong>{tip(cur.v)}</strong><span>{cur.label}</span>{cur.note ? <span>{cur.note}</span> : null}</Tip> : null}
        </div>
        <span className="u-sr" aria-live="polite">{cur ? [cur.label, tip(cur.v), cur.note].filter(Boolean).join(", ") : ""}</span>
        <div className="u-sr"><table><caption>{label}</caption><tbody>{points.map((p, i) => <tr key={i}><th scope="row">{p.label}</th><td>{tip(p.v)}{p.note ? ", " + p.note : ""}</td></tr>)}</tbody></table></div>
      </div>
    );
  }

  // Repères sous les pistes : [{ at (0 à 1), label, minor }]. Un repère mineur
  // n'apparaît que sur un cadran large, où deux mois voisins ne se touchent pas.
  function Axis({ legend, ticks }) {
    return (
      <div className="fm-axis" aria-hidden="true">
        <span>{legend}</span>
        <div className="u-bars-axis">{ticks.map((t) => <span key={t.at} className={t.minor ? "is-minor" : undefined} style={{ "--x": t.at }}>{t.label}</span>)}</div>
      </div>
    );
  }
  function monthTicks(weeks, endLabel) {
    const n = weeks.length, month = (d) => word(d, { month: "short" });
    const starts = [];
    weeks.forEach((w, i) => { const sunday = addDays(w.from, 6); if (sunday.getDate() <= 7) starts.push({ i, label: month(sunday) }); });
    if (!starts.length || starts[0].i >= 3) starts.unshift({ i: 0, label: month(weeks[0].from) });
    // La date de fin prend la place des derniers mois.
    let kept = -7;
    return starts.filter((t) => t.i < n - 7).map((t) => {
      const major = t.i - kept >= 7 && t.i < n - 8;
      if (major) kept = t.i;
      return { at: t.i ? (t.i + 0.5) / n : 0, label: t.label, minor: !major };
    }).concat({ at: 1, label: endLabel });
  }

  // ── Cadran de la course ───────────────────────────────────────────────
  // « 2 sorties, dont Semi de Lille, 21,3 km » : la plus longue a un nom, sauf
  // quand c'est Strava qui l'a posé.
  function weekNote(runs) {
    if (!runs.length) return "Aucune sortie";
    const n = fmt.plural(runs.length, "sortie"), far = runs.reduce(longer);
    if (runs.length === 1) return far.auto ? n : `${n}, ${far.name}`;
    return `${n}, ${far.auto ? "la plus longue" : `dont ${far.name},`} ${fmt.n(far.km, 1)} km`;
  }
  // « 2 sorties du 1er au 30 juin, contre 9 avant » : trente jours, puis les
  // trente d'avant quand les données remontent jusque-là.
  const against = (n, was) => (was ? `contre ${fmt.n(was)} avant` : was === 0 && n ? "aucune avant" : null);
  function MonthTitle({ f, now, n, was, one, many }) {
    const what = `${n ? fmt.plural(n, one, many) : "Aucune " + one} ${f.moveOld ? between(f.month.from, f.end, now) : "en 30 jours"}`, before = against(n, was);
    return <h2 className="u-h3"><span>{what}{before ? "," : ""}</span>{before ? <> <span>{before}</span></> : null}</h2>;
  }
  function Month({ f, now }) {
    const { runs, gym, was } = f.month, ran = runs.n || (was && was.runs.n), trained = gym.n || (was && was.gym.n);
    if (!ran && !trained) return null;
    const note = (v, text) => (was && v ? "contre " + text(v) : null);
    return (
      <div className="fm-month">
        {ran ? <MonthTitle f={f} now={now} n={runs.n} was={was && was.runs.n} one="sortie" many="sorties" />
          : <MonthTitle f={f} now={now} n={gym.n} was={was && was.gym.n} one="séance de renforcement" many="séances de renforcement" />}
        {runs.n ? (
          <Lamps cols={3}>
            <Lamp label="Distance" value={<Num value={fmt.n(runs.km, 1)} unit="km" />} note={note(was && was.runs.km, (v) => fmt.n(v, 1))} />
            <Lamp label="Allure" value={<Num value={clock(runs.pace)} unit="/km" />} note={note(was && was.runs.pace, clock)} />
            <Lamp label="Cœur" value={runs.hr ? <Num value={fmt.n(runs.hr)} unit="bpm" /> : null} note={note(was && was.runs.hr, (v) => fmt.n(v))} />
          </Lamps>
        ) : null}
        {ran && trained ? <p className="u-note">Renforcement{"\u00a0"}: {[gym.n ? `${fmt.plural(gym.n, "séance")}, ${lasting(gym.sec)}` : "aucune séance", against(gym.n, was && was.gym.n)].filter(Boolean).join(", ")}.</p> : null}
      </div>
    );
  }
  function RunDial({ f, now }) {
    const { weeks, yearTotal } = f;
    const span = `du ${dated(f.first, now)} ${f.moveOld ? "au " + dated(f.end, now) : "à aujourd'hui"}`;
    const seen = f.moves.filter((a) => a.at >= f.first);
    const runs = seen.filter((a) => a.kind === "course"), gym = seen.filter((a) => a.kind === "workout");
    const mean = totals(runs);
    // Semaines écoulées, au jour près ; jamais moins d'une, pour ne rien extrapoler.
    const known = Math.max(1, (daysFrom(f.oldest > f.first ? monday(f.oldest) : f.first, f.end) + 1) / 7);
    const paces = useMemo(() => runs.slice().reverse().map((r) => ({
      at: r.at, x: (r.at - f.first) / (WEEKS * 7 * DAY), v: r.pace, apart: r.km > 30, label: `${r.name}, ${dated(r.at, f.end)}`, note: `${fmt.n(r.km, 1)} km${r.hr ? `, ${fmt.n(r.hr)} bpm` : ""}`,
    })), [f]);
    const km = (v) => fmt.n(v, v ? 1 : 0) + " km";
    // Le sommet dit si c'était un marathon ou un semi : sans le mot, il passe
    // pour une grosse semaine d'entraînement. Trop près d'un bord, il déborderait.
    const loads = weeks.map((w) => sum(w.runs, "km")), peak = loads.indexOf(Math.max(...loads));
    const race = peak < 3 || peak > WEEKS - 7 ? null : raceIn(weeks[peak].runs);
    // Une barre par semaine ; celle qui n'est pas finie est estompée.
    const bar = (w, value, note) => ({ key: w.from.getTime(), label: `Semaine du ${dated(w.from, f.end)}`, value, tone: w.cut ? "quiet" : undefined, note: note + (w.cut ? `, ${w.cut}` : "") });
    return (
      <Glass label={yearTotal.n ? "Course" : "Renforcement"} className="fm-dial">
        {yearTotal.n ? (
          <p className="fm-total">
            <span className="u-value">{fmt.n(yearTotal.km, yearTotal.km < 100 ? 1 : 0)}<small>km</small></span>
            <span>{yearSpan(f)}<br />{fmt.plural(yearTotal.n, "sortie")}, {lasting(yearTotal.sec)}</span>
          </p>
        ) : null}
        {runs.length ? (
          <Track label="Course" value={fmt.n(mean.km / known, 1)} unit="km" note="par semaine">
            <Bars series="serie-1" height={88} format={(v) => km(v) + (race && v === loads[peak] ? ", " + race : "")} ticks={[]} label={`Kilomètres par semaine, ${span}`}
              data={weeks.map((w, i) => bar(w, loads[i], weekNote(w.runs)))} />
          </Track>
        ) : null}
        {paces.length > 1 ? (
          <Track label="Allure" value={clock(mean.pace)} unit="/km" note="en moyenne">
            <Trace points={paces} series="serie-1" flip trend crown="la plus rapide" height={66} format={(v) => clock(v) + "/km"} label={`Allure de chaque sortie, ${span}. En moyenne ${clock(mean.pace)} par kilomètre.`} />
          </Track>
        ) : null}
        {gym.length ? (
          <Track label="Renforcement" value={fmt.n(gym.length)} unit={gym.length > 1 ? "séances" : "séance"}>
            <Bars series="serie-2" height={46} format={(v) => lasting(v * 60)} ticks={[]} label={`Minutes de renforcement par semaine, ${span}`}
              data={weeks.map((w) => bar(w, sum(w.gym, "sec") / 60, w.gym.length ? fmt.plural(w.gym.length, "séance") : "Aucune séance"))} />
          </Track>
        ) : null}
        <Axis legend={`${WEEKS} semaines`} ticks={monthTicks(weeks, f.moveOld ? dated(f.end, f.end, "short") : "auj.")} />
        <Month f={f} now={now} />
      </Glass>
    );
  }

  // ── Cadran du corps ───────────────────────────────────────────────────
  // Avec trop peu de pesées pour parler d'évolution (d'un jour à l'autre, une
  // balance varie déjà d'un kilo), pas d'écart affiché, et sur une page d'une
  // seule colonne trois voyants remplacent les courbes.
  const MEASURES = [["kg", "Poids", "kg"], ["fat", "Graisse", "%", "serie-3"], ["muscle", "Muscle", "kg", "serie-2"]];
  const RANGES = [30, 90, 180, 365];
  function BodyDial({ f, now }) {
    const end = f.bodyOld ? f.lastBody : day0(now), opening = f.body[0].at;
    const few = f.body.length < 5 || daysFrom(opening, f.lastBody) < 14;
    const offered = few ? [] : RANGES.filter((d, i) => i === 0 || daysFrom(opening, end) > RANGES[i - 1]);
    const [asked, setAsked] = useKept("forme.period", 90);
    const range = few ? Infinity : offered.includes(asked) ? asked : offered[offered.length - 1];
    const near = f.body.filter((m) => daysFrom(m.at, end) < range), list = near.length ? near : f.body.slice(-1);
    const from = list[0].at, last = list[list.length - 1], width = Math.max(1, daysFrom(from, last.at)), age = daysFrom(f.lastBody, now);
    const tracks = MEASURES.map(([key, label, unit, series]) => {
      const known = list.filter((m) => m[key] !== null), v = known.map((m) => m[key]);
      return known.length ? { key, label, unit, series, known, a: v[0], b: v[v.length - 1], low: Math.min(...v), high: Math.max(...v) } : null;
    }).filter(Boolean);
    const span = Math.max(...tracks.map((t) => t.high - t.low));
    return (
      <Glass label="Corps" className="fm-dial">
        <div className="fm-dial-head">
          <div className="fm-caption">
            <h2 className="u-h3">{age < 2 ? (age < 1 ? "Pesée d'aujourd'hui" : "Pesée d'hier") : `Dernière pesée ${spokenDay(f.lastBody, now)}`}</h2>
            <p className="u-note">{fmt.plural(list.length, "pesée")}{list.length > 1 ? ` depuis le ${dated(from, now, offered.length > 1 ? "short" : "long")}` : ""}</p>
          </div>
          {offered.length > 1 ? <Seg label="Période" value={range} onChange={setAsked} options={offered.map((d) => ({ value: d, label: d === 365 ? "1 an" : d + " j" }))} /> : null}
        </div>
        {few ? (
          <Lamps cols={tracks.length} className={list.length > 1 ? "fm-now" : undefined}>
            {tracks.map((t) => <Lamp key={t.key} label={t.label} value={<Num value={fmt.n(t.b, 1)} unit={t.unit} />} />)}
          </Lamps>
        ) : null}
        {list.length > 1 || !few ? (
          <div className={few ? "fm-curves" : undefined}>
            {tracks.map(({ key, label, unit, series, known, a, b }) => {
              // L'écart se lit entre les deux valeurs affichées, arrondies au dixième.
              const gap = few ? 0 : (Math.round(b * 10) - Math.round(a * 10)) / 10, text = (v) => fmt.n(v, 1) + " " + unit;
              return (
                <Track key={key} label={label} aside={gap ? fmt.signed(gap, 1) : null} value={fmt.n(b, 1)} unit={unit}>
                  <Trace points={known.map((m) => ({ at: m.at, x: list.length > 1 ? daysFrom(from, m.at) / width : 1, v: m[key], label: `${word(m.at, { weekday: "long" })} ${dated(m.at, now)}`, note: key === "fat" && m.water ? `eau ${fmt.n(m.water, 1)} %` : null }))} series={series} height={48} span={span}
                    format={(v) => fmt.n(v, 1)} tip={text} label={`${label}, ${fmt.plural(known.length, "pesée")} du ${dated(from, now)} au ${dated(last.at, now)}, de ${text(a)} à ${text(b)}`} />
                </Track>
              );
            })}
            <Axis legend="" ticks={[list.length > 1 && { at: 0, label: dated(from, now, "short") }, { at: 1, label: dated(last.at, now, "short") }].filter(Boolean)} />
          </div>
        ) : null}
      </Glass>
    );
  }

  // ── La fiche : meilleures sorties, liste, grosses semaines ────────────
  // Le premier bouton de la ligne porte le clavier et la lecture d'écran ; un
  // toucher n'importe où sur la ligne ouvre la même sortie.
  function Best({ f, onOpen }) {
    const where = (r) => { const known = DISTANCES.find(([, d]) => covers(r, d)); return (known ? known[2] + " du " : `sur ${fmt.n(r.km, 1)} km, le `) + dated(r.at, f.end); };
    return (
      <Section title="Meilleures sorties" note={`Par distance, depuis ${f.since}`} className="fm-best">
        <table className="u-table fm-table">
          <thead><tr><th scope="col">Distance</th><th scope="col" className="is-num">Temps</th><th scope="col" className="is-num">Allure</th></tr></thead>
          <tbody>
            {f.best.map(({ label, run, faster }, i) => {
              // La même sortie peut battre deux lignes de suite : on le dit une fois.
              const aside = faster && !(f.best[i + 1] && f.best[i + 1].faster === faster) ? faster : null;
              return (
                <React.Fragment key={label}>
                  <tr className={aside ? "is-followed" : undefined} onClick={() => onOpen(run.id)}>
                    <th scope="row"><button type="button" className="fm-open"><strong>{label}</strong><span>{fmt.n(run.km, 2)} km, {dated(run.at, f.end, "short")}</span></button></th>
                    <td className="is-num"><b>{clock(run.sec)}</b></td>
                    <td className="is-num">{clock(run.pace)}<small>/km</small></td>
                  </tr>
                  {aside ? <tr className="fm-aside"><td colSpan="3">Plus vite {where(aside)} : {clock(aside.pace)}/km</td></tr> : null}
                </React.Fragment>
              );
            })}
          </tbody>
        </table>
      </Section>
    );
  }

  const FIRST = 20, MORE = 50;
  const TAB_KEY = "forme.tab"; // texte simple, pas du JSON : « course » ou « workout »
  const readTab = () => { try { return localStorage.getItem(TAB_KEY); } catch { return null; } };
  const onStrava = (a) => `https://www.strava.com/activities/${a.id}`;
  // Une séance notée à la main n'a que sa durée, déjà dans la liste : la ligne
  // mène alors droit à Strava, au lieu d'ouvrir une fenêtre qui la répète.
  const isBare = (a) => !(a.km || a.line || a.hr || a.climb || a.watts || a.kcal || lasting(a.total) !== lasting(a.sec));
  function Log({ f, onOpen }) {
    const [tab, setTab] = useState(readTab);
    const [shown, setShown] = useKept("forme.shown", FIRST);
    const both = f.gym.length > 0 && f.runs.length > 0;
    const gym = f.gym.length > 0 && (tab === "workout" || !both);
    const list = gym ? f.gym : f.runs;
    const rest = list.length - shown;
    const pick = (v) => { setTab(v); setShown(FIRST); try { localStorage.setItem(TAB_KEY, v); } catch {} };
    // Une colonne sans aucune valeur ne s'affiche pas. L'unité est dans l'en-tête
    // quand il y a la place, sinon à côté de chaque valeur.
    const cols = [
      { key: "at", head: "Date", wide: true, cell: (a) => dated(a.at, a.at, "short") },
      !gym && { key: "km", head: "Distance", unit: "km", gap: " ", cell: (a) => fmt.n(a.km, 1) },
      { key: "sec", head: "Durée", wide: !gym, cell: (a) => (gym ? lasting(a.sec) : clock(a.sec)) },
      !gym && { key: "pace", head: "Allure", unit: "/km", cell: (a) => clock(a.pace) },
      list.some((a) => a.hr) && { key: "hr", head: "Cœur", unit: "bpm", gap: " ", wide: true, cell: (a) => (a.hr ? fmt.n(a.hr) : null) },
      list.some((a) => a.climb) && { key: "climb", head: "Dénivelé", unit: "m", gap: " ", widest: true, cell: (a) => (a.climb ? fmt.n(a.climb) : null) },
    ].filter(Boolean);
    const place = (c) => cx("is-num", c.wide && "is-wide", c.widest && "is-widest");
    const text = (a) => <><strong>{a.name}{isBare(a) ? <Ico name="external" size={14} /> : null}</strong><span className="fm-sub">{dated(a.at, a.at, "short")}{gym ? "" : `, ${clock(a.sec)}`}</span></>;
    return (
      <Section title={both ? "Journal" : gym ? "Séances" : "Sorties"} className="fm-log"
        actions={both ? <Seg label="Activités" value={gym ? "workout" : "course"} onChange={pick} options={[{ value: "course", label: "Course", count: f.runs.length }, { value: "workout", label: "Renforcement", count: f.gym.length }]} /> : null}>
        <table className="u-table fm-table">
          <thead><tr><th scope="col">{gym ? "Séance" : "Sortie"}</th>{cols.map((c) => <th key={c.key} scope="col" className={place(c)}>{c.head}{c.unit ? <small>{c.unit}</small> : null}</th>)}</tr></thead>
          <tbody>
            {list.slice(0, shown).map((a, i) => {
              const year = a.at.getFullYear(), before = (i ? list[i - 1].at : f.end).getFullYear();
              return (
                <React.Fragment key={a.id}>
                  {year !== before ? <tr className="fm-year"><th scope="rowgroup" colSpan={cols.length + 1}>{year}</th></tr> : null}
                  <tr onClick={(e) => { if (!isBare(a)) onOpen(a.id); else if (!e.target.closest("a")) e.currentTarget.querySelector("a")?.click(); }}>
                    <th scope="row">{isBare(a) ? <Ext href={onStrava(a)} className="fm-open" title="Ouvrir dans Strava">{text(a)}</Ext> : <button type="button" className="fm-open">{text(a)}</button>}</th>
                    {cols.map((c) => { const v = c.cell(a); return <td key={c.key} className={place(c)}>{v === null ? fmt.none : <>{v}{c.unit ? <small>{c.gap}{c.unit}</small> : null}</>}</td>; })}
                  </tr>
                </React.Fragment>
              );
            })}
          </tbody>
        </table>
        <Rest className="fm-more" left={rest} by={MORE} fem onMore={() => setShown(shown + MORE)} />
      </Section>
    );
  }

  // ── Détail d'une sortie ───────────────────────────────────────────────
  // Tracé GPS au format « polyline » de Google : des écarts de cinq décimales,
  // codés par paquets de cinq bits.
  function decode(line) {
    const pts = [];
    let i = 0, lat = 0, lng = 0;
    const next = () => {
      let r = 0, shift = 0, b;
      do { b = line.charCodeAt(i++) - 63; r |= (b & 31) << shift; shift += 5; } while (b >= 32 && i < line.length);
      return r & 1 ? ~(r >> 1) : r >> 1;
    };
    while (i < line.length) { lat += next(); lng += next(); pts.push([lng / 1e5, lat / 1e5]); }
    return pts;
  }
  function Route({ line }) {
    const shape = useMemo(() => {
      const geo = decode(line);
      if (geo.length < 2) return null;
      const flat = Math.cos((geo[0][1] * Math.PI) / 180); // un degré de longitude rétrécit vers le nord
      const xs = geo.map((p) => p[0] * flat), ys = geo.map((p) => -p[1]);
      const x0 = Math.min(...xs), y0 = Math.min(...ys), w = Math.max(...xs) - x0, h = Math.max(...ys) - y0;
      const k = 300 / Math.max(w, h * 1.6, 1e-6);
      const pts = xs.map((x, i) => [(x - x0) * k, (ys[i] - y0) * k]);
      return { pts, w: w * k, h: h * k, d: pts.map((p, i) => (i ? "L" : "M") + p[0].toFixed(1) + " " + p[1].toFixed(1)).join("") };
    }, [line]);
    if (!shape) return null;
    const a = shape.pts[0], b = shape.pts[shape.pts.length - 1];
    return (
      <Glass as="div" className="fm-route">
        <svg viewBox={`-8 -8 ${(shape.w + 16).toFixed(1)} ${(shape.h + 16).toFixed(1)}`} role="img" aria-label="Tracé de la sortie">
          <path d={shape.d} />
          <circle className="is-start" cx={a[0]} cy={a[1]} r="4" />
          <circle cx={b[0]} cy={b[1]} r="4" />
        </svg>
      </Glass>
    );
  }
  function Outing({ a, onClose }) {
    const run = a.kind === "course", time = run ? clock : lasting;
    const facts = [
      run && { key: "km", label: "Distance", value: fmt.n(a.km, 2) + " km" },
      { key: "sec", label: "Durée", value: time(a.sec) },
      run && { key: "pace", label: "Allure", value: clock(a.pace) + "/km" },
    ].filter(Boolean);
    const lines = [
      time(a.total) !== time(a.sec) && { key: "total", label: "Arrêts compris", value: time(a.total) },
      a.hr && { key: "hr", label: "Cœur", value: `${fmt.n(a.hr)} bpm${a.hrMax ? `, max ${fmt.n(a.hrMax)}` : ""}` },
      a.climb > 0 && { key: "climb", label: "Dénivelé", value: fmt.n(a.climb) + " m" },
      a.watts && { key: "watts", label: "Puissance", value: fmt.n(a.watts) + " W" },
      a.kcal > 0 && { key: "kcal", label: "Dépense", value: fmt.n(a.kcal) + " kcal" },
    ].filter(Boolean);
    return (
      <Sheet open onClose={onClose} size="side" on="paper" title={a.title} meta={`${word(a.at, { weekday: "long" })} ${nth(a.at)} ${word(a.at, { month: "long", year: "numeric" })}, ${fmt.time(a.at)}`} className="fm-outing"
        footer={<Ext href={onStrava(a)} className="u-btn"><span className="u-btn-text">Ouvrir dans Strava</span><Ico name="external" size={16} /></Ext>}>
        <Facts items={facts} />
        {a.line ? <Route line={a.line} /> : null}
        {lines.length ? <Lines items={lines} /> : null}
      </Sheet>
    );
  }

  // ── Sources à l'arrêt ─────────────────────────────────────────────────
  function Resume({ f, now, onNavigate, onClose }) {
    const title = (name, s) => `${name}, rien reçu${s.since ? ` depuis le ${dated(s.since, now)}` : ""}`;
    // Le mode d'emploi ou la fiche de santé s'ouvre droit sur la bonne source.
    const leave = (key, what, tab) => {
      try { localStorage.setItem(key, JSON.stringify(what)); } catch {}
      onClose();
      onNavigate(tab);
    };
    return (
      <Sheet open onClose={onClose} size="side" on="paper" title="Reprendre les relevés">
        {f.stopped.map((s) => (s.id === "strava" ? (
          <section key={s.id} className="fm-fix">
            <h3 className="u-h3">{title("Strava", s)}</h3>
            <p>Strava réserve l'accès à ses données aux comptes abonnés. Avec un abonnement, la reprise se fait dans un navigateur et rattrape les douze derniers mois.</p>
            <Btn icon="file_text" aria-label="Suivre le mode d'emploi de Strava" onClick={() => leave("jarvis-lab-open", { page: "doc:strava-setup", from: "perf" }, "jarvis-lab")}>Suivre le mode d'emploi</Btn>
          </section>
        ) : (
          <section key={s.id} className="fm-fix">
            <h3 className="u-h3">{title("Balance", s)}</h3>
            <p>{s.broken ? "L'autorisation donnée par Withings a sans doute expiré. Il faut la refaire depuis le PC, puis relancer avec tout l'historique pour récupérer les pesées manquées."
              : "La récupération des pesées ne tourne plus. Santé dit pourquoi, et comment la relancer."}</p>
            {s.broken ? <Btn icon="file_text" aria-label="Suivre le mode d'emploi de la balance" onClick={() => leave("jarvis-lab-open", { page: "doc:withings-setup", from: "perf" }, "jarvis-lab")}>Suivre le mode d'emploi</Btn>
              : <Btn onClick={() => leave("sante-open", "withings_sync", "sante")}>Voir dans Santé</Btn>}
          </section>
        )))}
      </Sheet>
    );
  }

  // La nouvelle, en une phrase : la dernière sortie si tout marche, sinon ce qui
  // s'est tu et depuis quand.
  function newsOf(f, now) {
    const off = (id) => f.stopped.some((s) => s.id === id), last = f.moves[0];
    if (!last && !f.lastBody) return [];
    const since = (d) => (d ? ` depuis le ${dated(d, now)}` : "");
    const scale = `la balance n'envoie plus rien${since(f.lastBody)}`;
    if (off("strava")) return [`Strava réserve ses données à ses abonnés, ${off("withings") ? scale : `plus aucune sortie reçue${since(f.lastMove)}`}`];
    if (f.moveOld && f.bodyOld && !off("withings")) return ["Ni sortie ni pesée depuis"];
    const run = last && last.kind === "course";
    return [
      last ? `Dernière ${run ? "sortie" : "séance"} ${spokenDay(last.at, now)} : ${run ? `${fmt.n(last.km, 1)} km à ${clock(last.pace)}/km` : lasting(last.sec)}` : null,
      off("withings") ? fmt.capital(scale) : null,
    ].filter(Boolean);
  }

  function PanelForme({ data, onNavigate }) {
    const forme = window.FORME_DATA || {}, health = data && data.pipeline_health;
    const now = useMemo(() => new Date(), []);
    const f = useMemo(() => readForme(forme, health, now), [forme._raw, forme._withings, health]);
    const [open, setOpen] = useKept("forme.open", null), [resume, setResume] = useState(false);
    const outing = f.moves.find((a) => a.id === open);

    const last = [f.lastMove, f.lastBody].filter(Boolean).sort((a, b) => b - a)[0];
    const title = f.moveOld && f.bodyOld && last ? `Forme au ${dated(last, now)}` : "Forme";
    const news = newsOf(f, now);
    return (
      <Page className="fm is-split">
        <Band>
          <Head title={title} said={f.stopped.map((s) => s.id + "_sync")} meta={!news.length || !f.stopped.length ? news : <>{news.join(". ")}. <button type="button" className="u-link fm-resume" onClick={() => setResume(true)}>Reprendre</button></>} />
          {f.moves.length ? <RunDial f={f} now={now} /> : null}
          {f.body.length ? <BodyDial f={f} now={now} /> : null}
        </Band>
        <Band on="paper" className="fm-paper">
          {f.moves.length ? (
            // Un classement ne dit rien à partir d'une seule sortie ou d'une seule semaine.
            <div className="fm-sheet">
              {f.runs.length > 1 ? <Best f={f} onOpen={setOpen} /> : null}
              <Log f={f} onOpen={setOpen} />
              {f.top.length > 1 ? (
                <Section title="Grosses semaines" note={`Depuis ${f.since}`} className="fm-weeks">
                  <Lines items={f.top.map((w) => ({ key: w.from.getTime(), label: <>Du {dated(w.from, f.end, "short")}{w.race ? <small> {w.race}</small> : null}</>, value: fmt.n(w.km, 1) + " km" }))} />
                </Section>
              ) : null}
            </div>
          ) : (
            <Empty icon="activity" title={f.body.length ? "Aucune sortie enregistrée" : "Aucune sortie ni pesée enregistrée"} action={!news.length && f.stopped.length ? <Btn onClick={() => setResume(true)}>Reprendre les relevés</Btn> : null}>
              {f.body.length ? "Elles viennent de Strava, avec leur allure et leur tracé." : "Les sorties viennent de Strava, les pesées de la balance Withings."}
            </Empty>
          )}
        </Band>
        {outing ? <Outing a={outing} onClose={() => setOpen(null)} /> : null}
        {resume ? <Resume f={f} now={now} onNavigate={onNavigate} onClose={() => setResume(false)} /> : null}
      </Page>
    );
  }

  window.PanelForme = PanelForme;
})();
