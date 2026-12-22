// ═══════════════════════════════════════════════════════════════
// PANEL STACKS — Stacks & Limits
// Vue synthétique : quotas + usage des 3 services (Gemini, Supabase, GitHub)
// ═══════════════════════════════════════════════════════════════

const { useState: useStState, useMemo: useStMemo } = React;

// ── Utils ───────────────────────────────────────────
function stPct(used, limit) {
  if (limit == null || typeof limit !== "number" || typeof used !== "number") return null;
  return Math.min(999, (used / limit) * 100);
}
function stLevelFor(quota) {
  const pct = stPct(quota.used, quota.limit);
  if (pct == null) return "info";
  if (quota.exceeded || pct >= 100) return "exceeded";
  const crit = (quota.critical_above ?? 0.90) * 100;
  const warn = (quota.warn_above ?? 0.75) * 100;
  if (pct >= crit) return "critical";
  if (pct >= warn) return "warn";
  return "safe";
}
function stFmtNum(v) {
  if (typeof v !== "number") return v;
  if (v >= 1000) return v.toLocaleString("fr-FR");
  if (v >= 10) return v.toFixed(0);
  return v.toFixed(2).replace(/\.?0+$/, "");
}

// ── Modal réutilisable (remplace window.prompt/confirm) ──
// fields: [{ key, label, type?: "text"|"checkbox", initial?, required?, hint?, placeholder?, inputMode?, validate?(v) }]
function StModal({ title, subtitle, fields, onCancel, onSubmit, submitLabel = "Enregistrer" }) {
  const firstInputRef = React.useRef(null);
  const [values, setValues] = React.useState(() =>
    Object.fromEntries(fields.map(f => [f.key, f.initial ?? (f.type === "checkbox" ? false : "")]))
  );
  const [errors, setErrors] = React.useState({});
  const [submitting, setSubmitting] = React.useState(false);

  const validate = () => {
    const errs = {};
    for (const f of fields) {
      if (f.type === "checkbox") continue;
      const v = String(values[f.key] ?? "").trim();
      if (f.required && !v) errs[f.key] = "Requis";
      else if (v && f.validate) {
        const r = f.validate(v);
        if (r) errs[f.key] = r;
      }
    }
    setErrors(errs);
    return Object.keys(errs).length === 0;
  };

  const handleSubmit = async () => {
    if (submitting) return;
    if (!validate()) return;
    setSubmitting(true);
    try {
      await onSubmit(values);
    } catch (e) {
      setErrors({ _form: String(e?.message || e).slice(0, 160) });
      setSubmitting(false);
    }
  };

  // Latest-callback refs so the keydown listener never captures stale state.
  const submitRef = React.useRef(handleSubmit);
  submitRef.current = handleSubmit;
  const cancelRef = React.useRef(onCancel);
  cancelRef.current = onCancel;

  React.useEffect(() => {
    firstInputRef.current?.focus();
    const onKey = (e) => {
      if (e.key === "Escape") { e.preventDefault(); cancelRef.current?.(); }
      else if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
        e.preventDefault(); submitRef.current?.();
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, []);

  return (
    <div className="st-modal-backdrop" onMouseDown={onCancel}>
      <div
        className="st-modal"
        onMouseDown={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label={title}
      >
        <div className="st-modal-head">
          <h2>{title}</h2>
          {subtitle && <p>{subtitle}</p>}
        </div>
        <form
          className="st-modal-body"
          onSubmit={(e) => { e.preventDefault(); handleSubmit(); }}
        >
          {fields.map((f, i) => {
            const isCheckbox = f.type === "checkbox";
            const err = errors[f.key];
            if (isCheckbox) {
              return (
                <label key={f.key} className="st-modal-field st-modal-field--toggle">
                  <input
                    ref={i === 0 ? firstInputRef : null}
                    type="checkbox"
                    checked={Boolean(values[f.key])}
                    onChange={(e) => setValues(v => ({ ...v, [f.key]: e.target.checked }))}
                  />
                  <span>{f.label}</span>
                  {f.hint && <small>{f.hint}</small>}
                </label>
              );
            }
            return (
              <label key={f.key} className="st-modal-field">
                <span>{f.label}{f.required && " *"}</span>
                <input
                  ref={i === 0 ? firstInputRef : null}
                  type={f.type || "text"}
                  value={values[f.key] ?? ""}
                  onChange={(e) => setValues(v => ({ ...v, [f.key]: e.target.value }))}
                  placeholder={f.placeholder}
                  inputMode={f.inputMode}
                  aria-invalid={err ? "true" : undefined}
                />
                {f.hint && !err && <small>{f.hint}</small>}
                {err && <small className="is-error">{err}</small>}
              </label>
            );
          })}
          {errors._form && <p className="st-modal-formerror">{errors._form}</p>}
          <button type="submit" hidden aria-hidden="true" />
        </form>
        <div className="st-modal-foot">
          <button className="btn btn--ghost" type="button" onClick={onCancel} disabled={submitting}>
            Annuler
          </button>
          <button className="btn btn--primary" type="button" onClick={handleSubmit} disabled={submitting}>
            {submitting ? "Enregistrement…" : submitLabel}
          </button>
        </div>
      </div>
    </div>
  );
}

// ── Spark chart ─────────────────────────────────────
function StChart({ series, unit, color }) {
  // Pas de série (mesure indisponible) : pas de graphique plutôt qu'un plat à zéro.
  if (!Array.isArray(series) || series.length === 0) return null;
  const w = 900, h = 90;
  const padL = 34, padR = 8, padT = 8, padB = 20;
  const plotW = w - padL - padR, plotH = h - padT - padB;
  const vals = series.map((d) => d.value);
  const yMax = Math.max(...vals) * 1.1 || 1;
  const x = (i) => padL + (i / (series.length - 1)) * plotW;
  const y = (v) => padT + plotH - (v / yMax) * plotH;

  const barW = Math.max(1, plotW / series.length - 1);
  const avg = series.map((_, i) => {
    const a = Math.max(0, i - 3);
    const b = Math.min(series.length, i + 4);
    const sl = series.slice(a, b).map((d) => d.value);
    return sl.reduce((x, y) => x + y, 0) / sl.length;
  });
  const linePath = "M" + avg.map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(" L");

  const todayVal = series[series.length - 1].value;
  const total = vals.reduce((a, b) => a + b, 0);

  return (
    <div className="st-chart">
      <div className="st-chart-head">
        <span className="st-chart-title">Usage · 30 derniers jours</span>
        <span className="st-chart-val"><strong>{stFmtNum(todayVal)}</strong>{unit}</span>
      </div>
      <svg className="st-chart-svg" viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" style={{ color }}>
        <line className="st-chart-axis" x1={padL} x2={w - padR} y1={h - padB} y2={h - padB} />
        {series.map((d, i) => (
          <rect key={i} className="st-chart-bar"
            x={x(i) - barW / 2}
            y={y(d.value)}
            width={barW}
            height={Math.max(0, (h - padB) - y(d.value))} />
        ))}
        <path d={linePath} className="st-chart-line" stroke={color} />
        <text className="st-chart-label" x={padL - 6} y={y(yMax) + 3} textAnchor="end">{stFmtNum(yMax)}</text>
        <text className="st-chart-label" x={padL - 6} y={h - padB + 3} textAnchor="end">0</text>
        <text className="st-chart-label" x={padL} y={h - 5}>il y a 30j</text>
        <text className="st-chart-label" x={w - padR} y={h - 5} textAnchor="end">auj.</text>
      </svg>
    </div>
  );
}

// ── Quota row ───────────────────────────────────────
function StQuota({ q }) {
  const level = stLevelFor(q);
  const pct = stPct(q.used, q.limit);
  const pctTxt = pct != null ? `${pct.toFixed(0)}%` : null;
  const pctClass = level === "critical" || level === "exceeded" ? "is-critical"
    : level === "warn" ? "is-warn" : "";

  return (
    <div className={`st-quota ${q.type === "info" ? "is-info" : ""}`}>
      <div className="st-quota-head">
        <div className="st-quota-label">{q.label}</div>
        <div className="st-quota-values">
          <strong>{q.raw_used || stFmtNum(q.used)}</strong>
          {q.limit != null ? (
            <> / {typeof q.limit === "number" ? stFmtNum(q.limit) : q.limit} {q.unit}</>
          ) : (
            <> {q.unit}</>
          )}
          {pctTxt && <span className={`st-qpct ${pctClass}`}>{pctTxt}</span>}
        </div>
      </div>
      {q.type !== "info" && pct != null && (
        <div className="st-quota-bar">
          <div className={`st-quota-fill is-${level === "exceeded" ? "exceeded" : level}`}
            style={{ width: Math.min(100, pct) + "%" }} />
        </div>
      )}
      {q.reset && (
        <div className="st-quota-foot">
          <span>reset · {q.reset}</span>
        </div>
      )}
    </div>
  );
}

// Upsert d'une clé user_profile (relevé manuel du rate limit Gemini).
async function stUpsertProfile(key, value) {
  const url = window.SUPABASE_URL + "/rest/v1/user_profile?on_conflict=key";
  const body = [{ key, value, updated_at: new Date().toISOString() }];
  const res = await fetch(url, {
    method: "POST",
    headers: { ...window.sb.headers, "Content-Type": "application/json", "Prefer": "resolution=merge-duplicates,return=representation" },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error("upsert " + res.status);
  return res.json();
}

// Refresh user_profile rows + reload stacks panel after a manual edit.
async function stReloadAfterEdit() {
  if (!window.cockpitDataLoader) return;
  window.cockpitDataLoader.invalidateCache("user_profile");
  const fresh = await window.sb.query("user_profile", "order=key");
  if (window.__COCKPIT_RAW) window.__COCKPIT_RAW.profileRows = fresh;
  window.cockpitDataLoader.invalidateCache("stacks_");
  await window.cockpitDataLoader.loadPanel("stacks");
}

// ── Service block ───────────────────────────────────
function StServiceBlock({ s, onEdit }) {
  // « unknown » : la mesure a échoué. Dire « tout va bien » sur une mesure
  // absente était le défaut corrigé le 2026-11-24.
  const statusLabel = { safe: "tout va bien", warn: "attention", critical: "critique",
                        unknown: "mesure indisponible" }[s.status];

  return (
    <div className="st-service">
      <div className="st-service-head">
        <div className="st-service-logo" style={{ background: s.color, color: "#fff" }}>
          {s.service[0]}
        </div>
        <h3 className="st-service-name">{s.service}</h3>
        <div className="st-service-provider">{s.provider}</div>
        <div className={`st-service-plan is-${s.type}`}>{s.plan}</div>
        <div className={`st-service-status is-${s.status}`}>
          <span className="st-status-dot" />
          {statusLabel}
        </div>
        <div className="st-service-last">Dernière utilisation · {s.last_used}</div>
        {s.manual_rate_limit?.observed_at && (
          <div className="st-service-last">Relevé rate limit · {s.manual_rate_limit.observed_at}</div>
        )}
        {s.console_url && (
          <a className="st-service-console" href={s.console_url} target="_blank" rel="noreferrer">
            Ouvrir console ↗
          </a>
        )}
        {s.id === "gemini" && (
          <button className="st-service-edit" onClick={() => onEdit && onEdit(s.id)}>
            Mettre à jour le rate limit
          </button>
        )}
      </div>

      <div className="st-body">
        {/* Alertes propres au service */}
        {s.alerts && s.alerts.length > 0 && (
          <div className="st-alerts" style={{ marginTop: 0, marginBottom: 20 }}>
            {s.alerts.map((a, i) => (
              <div key={i} className="st-alert-row">
                <span className={`st-alert-tag is-${a.level}`}>{a.level}</span>
                <span>{a.text}</span>
              </div>
            ))}
          </div>
        )}

        {/* Quotas */}
        <div className="st-section">
          <div className="st-section-label">Quotas & limites</div>
          <div className="st-quotas">
            {s.quotas.map((q, i) => <StQuota key={i} q={q} />)}
          </div>
        </div>

        {/* Breakdown */}
        {s.breakdown && s.breakdown.length > 0 && (
          <div className="st-section">
            <div className="st-section-label">Répartition</div>
            <table className="st-bd-table">
              <tbody>
                {s.breakdown.map((row, i) => (
                  <tr key={i}>
                    <td className="is-label">
                      {row.label}
                      {row.note && <div className={`st-bd-note ${row.note.includes("over") || row.note.includes("fallback") ? "is-warn" : ""}`}>{row.note}</div>}
                    </td>
                    {row.calls != null && <td className="is-num">{stFmtNum(row.calls)} calls</td>}
                    {row.minutes != null && <td className="is-num">{stFmtNum(row.minutes)} min</td>}
                    {row.copilot_suggestions != null && <td className="is-num">{stFmtNum(row.copilot_suggestions)} suggestions</td>}
                    {row.size_mb != null && <td className="is-num">{row.size_mb} MB</td>}
                    {row.rows != null && <td className="is-num">{row.rows} rows</td>}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* Rate limits */}
        {s.rate_limits && Object.keys(s.rate_limits).length > 0 && (
          <div className="st-section">
            <div className="st-section-label">Rate limits instantanés</div>
            <div className="st-rate">
              {Object.entries(s.rate_limits).map(([k, v]) => {
                const p = (v.used / v.limit) * 100;
                return (
                  <div className="st-rate-item" key={k}>
                    <div className="st-rate-label">{k.replace(/_/g, " ")}</div>
                    <div className="st-rate-val">
                      <strong>{stFmtNum(v.used)}</strong> <span>/ {stFmtNum(v.limit)} ({p.toFixed(0)}%)</span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Série 30j, seulement si elle existe */}
        {Array.isArray(s.series_30d) && s.series_30d.length > 0 && (
          <div className="st-section">
            <div className="st-section-label">Tendance</div>
            <StChart series={s.series_30d} unit={" " + s.series_unit} color={s.color} />
          </div>
        )}
      </div>
    </div>
  );
}

// ── Renvoi vers Santé ────────────────────────
// La liste complète des pipelines vivait ici. Elle vit maintenant dans son
// onglet, groupe Coulisses : deux surfaces qui disent la même chose finissent
// par se contredire, et Stacks & Limits parle d'argent et de quotas.
function StHealthLink({ onNavigate }) {
  const rows = (window.COCKPIT_DATA && window.COCKPIT_DATA.pipeline_health) || [];
  if (!rows.length) return null;
  // Mêmes comptes que l'onglet Santé (sante-view.js) : une brique en pause ou
  // un run rouge à données fraîches n'est ni « au vert » ni « dégradé ».
  const sv = window.santeView;
  const v = sv ? sv.globalVerdict(rows, Date.now())
               : { degraded: rows.filter(r => r.status === "failing" || r.status === "stale").length,
                   redRuns: 0, paused: 0, watched: rows.length };
  const extras = [];
  if (v.redRuns) extras.push(`${v.redRuns} run${v.redRuns > 1 ? "s" : ""} en échec, données à jour`);
  if (v.paused) extras.push(`${v.paused} en pause`);
  const tail = extras.length ? ` · ${extras.join(" · ")}` : "";
  return (
    <button className="st-health-link" onClick={() => onNavigate && onNavigate("sante")}>
      <Icon name="plug" size={14} stroke={1.75} />
      <span>
        {v.degraded === 0
          ? (extras.length
              ? `Aucune source figée sur ${v.watched}${tail}`
              : `Les ${v.watched} sources du cockpit sont au vert`)
          : `${v.degraded} source${v.degraded > 1 ? "s" : ""} dégradée${v.degraded > 1 ? "s" : ""} sur ${v.watched}${tail}`}
      </span>
      <span className="st-health-link-cta">voir Santé</span>
      <Icon name="arrow_right" size={13} stroke={2} />
    </button>
  );
}

// ── Main panel ──────────────────────────────────────
function PanelStacks({ data, onNavigate }) {
  const stacks = window.STACKS_DATA;
  const [typeFilter, setTypeFilter] = useStState("all");
  const [statusFilter, setStatusFilter] = useStState("all");
  const [refreshing, setRefreshing] = useStState(false);
  const [refreshedAt, setRefreshedAt] = useStState(null);
  // Modal piloté par PanelStacks (cf. StModal défini en haut du fichier).
  // shape: null | { kind: "gemini-rate-limit", initial: {...} }
  const [modalState, setModalState] = useStState(null);
  // Toast inline (remplace window.alert sur erreur).
  const [toast, setToast] = useStState(null);
  const toastTimerRef = React.useRef(null);

  const showError = (message) => {
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    setToast({ message: String(message || "Erreur inconnue"), tone: "error" });
    toastTimerRef.current = setTimeout(() => setToast(null), 3600);
  };

  async function handleRefresh() {
    if (refreshing) return;
    const loader = window.cockpitDataLoader;
    if (!loader) return;
    setRefreshing(true);
    try {
      loader.invalidateCache("stacks_");
      loader.invalidateCache("articles_today");
      await loader.loadPanel("stacks");
      setRefreshedAt(new Date());
    } finally {
      setRefreshing(false);
    }
  }

  function openGeminiRateLimitModal() {
    const cur = (window.STACKS_DATA?.services?.find(x => x.id === "gemini")?.manual_rate_limit) || {};
    setModalState({
      kind: "gemini-rate-limit",
      initial: {
        hit: Boolean(cur.hit),
        model: cur.model_limited || "Gemini 2.5 Flash Lite",
        peak: cur.peak_rpm != null ? String(cur.peak_rpm) : "11",
        limit: cur.peak_rpm_limit != null ? String(cur.peak_rpm_limit) : "10",
      },
    });
  }

  async function handleSubmitGeminiRateLimit(values) {
    const today = new Date().toISOString().slice(0, 10);
    await Promise.all([
      stUpsertProfile("stacks.gemini_rate_limit_hit", values.hit ? "true" : "false"),
      stUpsertProfile("stacks.gemini_peak_rpm", String(Number(values.peak))),
      stUpsertProfile("stacks.gemini_peak_rpm_limit", String(Number(values.limit))),
      stUpsertProfile("stacks.gemini_model_limited", String(values.model || "").trim()),
      stUpsertProfile("stacks.gemini_observed_at", today),
    ]);
    setModalState(null);
    await stReloadAfterEdit();
    setRefreshedAt(new Date());
  }

  function handleEdit(serviceId) {
    try {
      if (serviceId === "gemini") openGeminiRateLimitModal();
    } catch (e) {
      console.error("[stacks] open modal failed:", e);
      showError("Impossible d'ouvrir l'éditeur · " + (e.message || "inconnu"));
    }
  }

  const filtered = useStMemo(() => {
    return stacks.services.filter((s) => {
      if (typeFilter !== "all" && s.type !== typeFilter) return false;
      if (statusFilter !== "all" && s.status !== statusFilter) return false;
      return true;
    });
  }, [typeFilter, statusFilter, stacks.services]);

  const allAlerts = useStMemo(() => {
    const out = [];
    stacks.services.forEach((s) => {
      (s.alerts || []).forEach((a) => {
        if (a.level === "critical" || a.level === "warn")
          out.push({ ...a, service: s.service });
      });
    });
    return out.sort((a, b) => (a.level === "critical" ? -1 : 1));
  }, [stacks.services]);

  const t = stacks.totals;

  return (
    <div className="st-wrap">
      {/* HERO */}
      <section className="st-hero">
        <div>
          <div className="st-hero-eyebrow">
            {t.critical_count > 0 && <span className="st-dot" />}
            Stacks & Limits · {stacks.services.length} services suivis
            <button
              className="st-refresh-btn"
              onClick={handleRefresh}
              disabled={refreshing}
              title={refreshedAt ? `Dernier refresh ${refreshedAt.toLocaleTimeString("fr-FR")}` : "Rafraîchir les données"}>
              {refreshing ? "sync…" : "↻ refresh"}
            </button>
          </div>
          <h1 className="st-hero-title">
            {t.critical_count > 0 ? (
              <><em>{t.critical_count} service{t.critical_count > 1 ? "s" : ""}</em> en zone rouge,<br />{t.warn_count} à surveiller.</>
            ) : t.warn_count > 0 ? (
              <><em>{t.warn_count} service{t.warn_count > 1 ? "s" : ""}</em> proche{t.warn_count > 1 ? "s" : ""} du plafond.</>
            ) : t.unknown_count > 0 ? (
              // Une mesure absente n'est pas un vert : on ne dit pas « tout va bien ».
              <>Mesure incomplète : <em>{t.unknown_count} service{t.unknown_count > 1 ? "s" : ""}</em> sans relevé.</>
            ) : (
              <>Toutes les stacks dans le vert.</>
            )}
          </h1>
          {stacks.hero_sub && <p className="st-hero-sub">{stacks.hero_sub}</p>}
        </div>

        <div className="st-hero-kpis">
          <div className="st-kpi">
            <div className="st-kpi-label">Alertes actives</div>
            <div className={`st-kpi-val ${t.critical_alerts > 0 ? "is-critical" : (t.total_alerts > 0 ? "is-warn" : "")}`}>{t.total_alerts}</div>
            <div className="st-kpi-sub">{t.critical_alerts} critique{t.critical_alerts > 1 ? "s" : ""} · {t.total_alerts - t.critical_alerts} warning{t.total_alerts - t.critical_alerts > 1 ? "s" : ""}</div>
          </div>
          <div className="st-kpi">
            <div className="st-kpi-label">Répartition</div>
            <div className="st-kpi-val" style={{ fontSize: 20 }}>
              {t.paid_count} payant · {t.free_count} gratuit
            </div>
            <div className="st-kpi-sub">
              {t.safe_count} safe · {t.warn_count} warn · {t.critical_count} crit.
              {t.unknown_count > 0 ? ` · ${t.unknown_count} sans mesure` : ""}
            </div>
          </div>
        </div>
      </section>

      {/* ALERTES CONSOLIDÉES */}
      {allAlerts.length > 0 && (
        <div className="st-alerts">
          {allAlerts.map((a, i) => (
            <div key={i} className="st-alert-row">
              <span className={`st-alert-tag is-${a.level}`}>{a.level}</span>
              <span className="st-alert-service">{a.service}</span>
              <span>{a.text}</span>
            </div>
          ))}
        </div>
      )}

      <div className="st-intro">
        Suivi des stacks tech avec quotas free-tier et rate limits instantanés.
        Objectif : ne jamais tomber en panne silencieuse parce qu'un quota a claqué la nuit.
      </div>

      <StHealthLink onNavigate={onNavigate} />


      {/* FILTERS */}
      <div className="st-filters">
        <div className="st-filter-group">
          <span className="st-filter-label">Type</span>
          {[
            { k: "all", label: "Tous" },
            { k: "paid", label: "Payants" },
            { k: "free", label: "Free tier" },
          ]
            // Un type sans aucun service donnerait une liste toujours vide (plus
            // de service payant depuis le retrait de Claude, ADR-58) : sa puce est
            // masquée, sauf si c'est le filtre actif.
            .filter((f) => f.k === "all" || f.k === typeFilter || stacks.services.some((s) => s.type === f.k))
            .map((f) => (
            <button key={f.k}
              className={`st-chip ${typeFilter === f.k ? "is-active" : ""}`}
              onClick={() => setTypeFilter(f.k)}>{f.label}</button>
          ))}
        </div>
        <div className="st-filter-group">
          <span className="st-filter-label">Statut</span>
          {[
            { k: "all", label: "Tous" },
            { k: "critical", label: "Critique" },
            { k: "warn", label: "Warn" },
            { k: "safe", label: "Safe" },
            { k: "unknown", label: "Sans mesure" },
          ]
            // « Sans mesure » n'apparaît que s'il désigne au moins un service
            // (ou s'il est actif), sur le modèle du filtre Type.
            .filter((f) => f.k !== "unknown" || f.k === statusFilter || stacks.services.some((s) => s.status === "unknown"))
            .map((f) => (
            <button key={f.k}
              className={`st-chip ${statusFilter === f.k ? "is-active" : ""}`}
              onClick={() => setStatusFilter(f.k)}>{f.label}</button>
          ))}
        </div>
        <div className="st-filter-count">{filtered.length} / {stacks.services.length} services</div>
      </div>

      {/* SERVICES */}
      <div className="st-services">
        {filtered.map((s) => <StServiceBlock key={s.id} s={s} onEdit={handleEdit} />)}
      </div>

      {/* Modale d'édition (rate limit Gemini) */}
      {modalState?.kind === "gemini-rate-limit" && (
        <StModal
          title="Mettre à jour le rate limit Gemini"
          subtitle="Bloqué pendant un run ? Renseigne le pic observé pour piloter le statut."
          submitLabel="Enregistrer le relevé"
          fields={[
            {
              key: "hit", label: "Rate limit atteint actuellement",
              type: "checkbox", initial: modalState.initial.hit,
              hint: "Coche si le pipeline a tapé la limite récemment (statut critical).",
            },
            {
              key: "model", label: "Modèle concerné",
              required: true, initial: modalState.initial.model,
              placeholder: "Gemini 2.5 Flash Lite",
              hint: "Le tier free dépend du modèle — sois précis.",
            },
            {
              key: "peak", label: "Pic RPM observé",
              required: true, initial: modalState.initial.peak,
              inputMode: "numeric", placeholder: "11",
              hint: "Requêtes/min observées au moment du blocage.",
              validate: (v) => isNaN(Number(v)) ? "Nombre invalide" : null,
            },
            {
              key: "limit", label: "Limite RPM du tier",
              required: true, initial: modalState.initial.limit,
              inputMode: "numeric", placeholder: "10",
              hint: "Limite officielle du tier (Flash Lite free = 10 RPM).",
              validate: (v) => isNaN(Number(v)) ? "Nombre invalide" : null,
            },
          ]}
          onCancel={() => setModalState(null)}
          onSubmit={handleSubmitGeminiRateLimit}
        />
      )}

      {/* Toast inline (remplace window.alert) */}
      {toast && (
        <div
          className={`st-toast st-toast--${toast.tone || "error"}`}
          role="status"
          aria-live="polite"
        >
          {toast.message}
        </div>
      )}
    </div>
  );
}

window.PanelStacks = PanelStacks;
