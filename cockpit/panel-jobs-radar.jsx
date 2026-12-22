// ═══════════════════════════════════════════════════════════════
// PANEL JOBS RADAR : offres scorées par fit, ramenées par la routine distante
// ─────────────────────────────────────────────
// Ordre de la page (2026-11-24 ; 64 % des ouvertures se font sur téléphone,
// les décisions passent donc avant les instruments) :
//   1. En-tête : dernier scan réel, santé du radar, compteurs, « Rafraîchir »
//   2. Rattrapage : hot leads plus anciens restés sans décision
//   3. Barre de filtres (collante)
//   4. « À décider » : hot leads non triés depuis la dernière visite (7 jours au moins)
//   5. « Tes candidatures » : relances de J+7 à J+21, « Classer sans réponse » après 30 jours
//   6. Le reste du scan : liste dense, triable et filtrable
//   7. Instruments : derniers scans et répartition, écart de compétences,
//      calibrage, bilan de campagne
//
// Tri en un geste : Lire l'annonce / J'ai postulé / Pas pour moi (ADR-52).
// « Préparer avec Claude » copie un dossier dans le presse-papiers : rien
// n'est envoyé à un service.
// Noms globaux préfixés jr / Jr / JR : Babel standalone partage la portée
// globale entre panels (un CAT_LABEL commun écrasait celui de l'onglet Forme).
// ═══════════════════════════════════════════════════════════════

const { useState: useStateJr, useMemo: useMemoJr, useEffect: useEffectJr, useRef: useRefJr } = React;

// Logique pure (cockpit/lib/jobs-view.js, script classique chargé avant les
// panels Babel), testée par tests/test_jobs_view.mjs.
const JRV = window.jobsView;

// ─── Écritures Supabase ───────────────────────────────────
// Liste blanche stricte de ce que le front écrit dans jobs : le reste
// appartient à la routine. Une clé absente d'ici est avalée en silence.
const JR_WRITABLE = [
  "status", "user_notes", "user_verdict", "user_verdict_reason", "user_verdict_at",
  "closed_at", "applied_at", "last_followup_at", "followup_count",
];
function jrSafePatch(patch) {
  const safe = {};
  JR_WRITABLE.forEach((k) => { if (patch && k in patch) safe[k] = patch[k]; });
  return safe;
}
// Jeton renouvelé avant chaque écriture : après une veille, le minuteur de
// supabase-js a dormi et l'en-tête porte un jeton expiré (correctif 8e7868d
// de l'onglet Once Upon a Nerd, étendu à Jobs le 2026-11-24).
async function jrFreshHeaders() {
  try {
    if (window.sb && typeof window.sb.freshHeaders === "function") return await window.sb.freshHeaders();
  } catch {}
  return (window.sb && window.sb.headers) || {};
}
async function jrPatchRows(filter, patch) {
  const safe = jrSafePatch(patch);
  if (!Object.keys(safe).length) return;
  if (!window.sb || !window.SUPABASE_URL) throw new Error("Supabase indisponible");
  const headers = await jrFreshHeaders();
  const r = await fetch(window.SUPABASE_URL + "/rest/v1/jobs?" + filter, {
    method: "PATCH",
    headers: { ...headers, "Content-Type": "application/json", "Prefer": "return=minimal" },
    body: JSON.stringify(safe),
  });
  if (!r.ok) throw new Error("PATCH " + r.status);
}
function jrPatchJob(id, patch) {
  return jrPatchRows("id=eq." + encodeURIComponent(id), patch);
}
// Geste groupé : une seule requête pour toutes les offres choisies.
function jrPatchJobs(ids, patch) {
  const list = (ids || []).filter((x) => x != null);
  if (!list.length) return Promise.resolve();
  return jrPatchRows("id=in.(" + list.map((x) => encodeURIComponent(x)).join(",") + ")", patch);
}
// Upsert d'une clé user_profile (même motif que l'onglet Profil).
async function jrUpsertProfile(key, value) {
  if (!window.sb || !window.SUPABASE_URL) throw new Error("Supabase indisponible");
  const headers = await jrFreshHeaders();
  const res = await fetch(window.SUPABASE_URL + "/rest/v1/user_profile?on_conflict=key", {
    method: "POST",
    headers: { ...headers, "Content-Type": "application/json", "Prefer": "resolution=merge-duplicates,return=representation" },
    body: JSON.stringify([{ key, value, updated_at: new Date().toISOString() }]),
  });
  if (!res.ok) throw new Error("upsert " + res.status);
  return res.json();
}

// ─── Presse-papiers ───────────────────────────────────────
// API moderne, sinon l'ancienne commande de copie, sinon le texte s'affiche
// pour une copie à la main. Rien ne quitte l'appareil.
function jrLegacyCopy(text) {
  return new Promise((resolve, reject) => {
    try {
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.setAttribute("readonly", "");
      ta.style.position = "fixed";
      ta.style.top = "0";
      ta.style.left = "0";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      try { ta.setSelectionRange(0, text.length); } catch {}
      const ok = !!(document.execCommand && document.execCommand("copy"));
      document.body.removeChild(ta);
      if (ok) resolve("legacy"); else reject(new Error("copie refusée"));
    } catch (e) { reject(e); }
  });
}
function jrCopy(text) {
  try {
    if (typeof navigator !== "undefined" && navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
      return navigator.clipboard.writeText(text).then(() => "clipboard", () => jrLegacyCopy(text));
    }
  } catch {}
  return jrLegacyCopy(text);
}

// ─── Libellés ─────────────────────────────────────────────
const JR_SCORE_LABEL  = { hot: "Hot ≥7", mid: "Mid 5-7", low: "Low <5" };
const JR_STATUS_LABEL = { new: "Nouvelles", closed: "Clôturées", all: "Tout" };
const JR_FRESH_LABEL  = { "24h": "< 24h", "7j": "< 7j" };
const JR_DECIDE_VISIBLE = 12;

function jrScoreBand(score) {
  if (score >= 7) return "hot";
  if (score >= 5) return "mid";
  return "low";
}
function jrDayLabel(n) {
  if (n === 0) return "aujourd'hui";
  if (n === 1) return "hier";
  return `il y a ${n} j`;
}
function jrNum(n) {
  const x = Number(n);
  return Number.isFinite(x) ? x.toFixed(1).replace(".", ",") : "?";
}
function jrInt(n) {
  return n == null || !Number.isFinite(Number(n)) ? "?" : Number(n).toLocaleString("fr-FR");
}
function jrS(n) { return n > 1 ? "s" : ""; }
function jrTrack(type, payload) {
  try { if (window.track) window.track(type, payload); } catch {}
}
const jrJobKey = (offer) => String(offer && offer.id).slice(0, 64);

// ─── Persistance des filtres (localStorage), toolbar 2026-05-31 ───
const JR_FILTERS_KEY = "jr.filters.v1";
function jrLoadFilters() {
  try {
    const raw = localStorage.getItem(JR_FILTERS_KEY);
    // Une version antérieure a pu mémoriser « Candidaté » ou « À postuler »,
    // qui n'existent plus : retour à « Actives ».
    return raw ? JRV.normalizeStoredFilters(JSON.parse(raw)) : {};
  } catch { return {}; }
}

// ─── Dernière visite ──────────────────────────────────────
// Posée à chaque ouverture de l'onglet (le Brief la lit aussi). La même
// ouverture peut monter le panel deux fois (données en cache, puis
// rechargées) : la visite précédente est gardée quelques secondes pour ne
// pas être écrasée par celle qu'on vient de poser.
let jrVisitMemo = null;
function jrOpenVisit(nowMs) {
  if (jrVisitMemo && nowMs - jrVisitMemo.at < 15000) return jrVisitMemo.prev;
  let prev = null;
  try { prev = localStorage.getItem(JRV.LAST_VISIT_KEY); } catch {}
  if (!prev || !Number.isFinite(Date.parse(prev))) prev = null;
  try { localStorage.setItem(JRV.LAST_VISIT_KEY, new Date(nowMs).toISOString()); } catch {}
  jrVisitMemo = { prev, at: nowMs };
  return prev;
}

// ─── Toast : retour discret après une écriture, « Annuler » optionnel ───
function JrToast({ message, tone, action }) {
  if (!message) return null;
  return (
    <div className={`jr-toast jr-toast--${tone || "ok"}`} role="status" aria-live="polite">
      <Icon name={tone === "error" ? "x" : "check"} size={13} stroke={2.2} />
      <span>{message}</span>
      {action && (
        <button type="button" className="jr-toast-action" onClick={action.onClick}>{action.label}</button>
      )}
    </div>
  );
}

// Ferme un popover au clic extérieur ou sur Échap (menu ⋯, « Pas pour moi »).
function useJrDismiss(ref, open, close) {
  useEffectJr(() => {
    if (!open) return;
    const onDoc = (e) => { if (ref.current && !ref.current.contains(e.target)) close(); };
    const onKey = (e) => { if (e.key === "Escape") close(); };
    document.addEventListener("mousedown", onDoc);
    document.addEventListener("keydown", onKey);
    return () => { document.removeEventListener("mousedown", onDoc); document.removeEventListener("keydown", onKey); };
  }, [open]);
}

// Après un geste, la ligne sort ou se re-trie aussitôt : le 2e clic d'un
// double-clic tomberait sur le bouton de la ligne voisine, glissé sous le
// pointeur, et écrirait sur la mauvaise offre. Ce 2e clic porte
// event.detail = 2 : on l'ignore. Le clavier donne detail = 0.
function jrSingleClick(fn) {
  return (e) => { if (e && e.detail > 1) return; fn(e); };
}

// ─── Menu ⋯ d'une offre ───────────────────────────────────
// « Archiver » a disparu (ADR-52) : « Pas pour moi » le remplace, et un
// archivage sans raison est un signal perdu. « Snoozer 7 jours » a disparu
// le 2026-11-24 : rien ne réveillait jamais l'offre.
function JrActionsMenu({ offer, zone, open, onToggle, onPrep, onEditNotes, onClose, onReopen }) {
  const ref = useRefJr(null);
  useJrDismiss(ref, open, () => onToggle(null));
  return (
    <div className="jr-menu" ref={ref}>
      <button
        type="button"
        className="jr-btn jr-btn--icon jr-menu-trigger"
        onClick={(e) => { e.stopPropagation(); onToggle(open ? null : offer.id); }}
        aria-label="Autres actions"
        aria-haspopup="menu"
        aria-expanded={open}
        title="Autres actions"
      >
        <span className="jr-menu-dots" aria-hidden="true">⋯</span>
      </button>
      {open && (
        <div className="jr-menu-pop" role="menu">
          {onPrep && (
            <button type="button" className="jr-menu-item" role="menuitem" onClick={jrSingleClick(() => { onToggle(null); onPrep(offer, zone); })}>
              <Icon name="sparkles" size={13} stroke={2} />
              <span>Préparer avec Claude</span>
            </button>
          )}
          <button type="button" className="jr-menu-item" role="menuitem" onClick={jrSingleClick(() => onEditNotes(offer.id))}>
            <Icon name="file_text" size={13} stroke={2} />
            <span>Éditer les notes</span>
          </button>
          {!offer.closed_at && !JRV.isApplication(offer) && (
            <button type="button" className="jr-menu-item" role="menuitem" onClick={jrSingleClick(() => onClose(offer))}>
              <Icon name="x" size={13} stroke={2} />
              <span>Marquer clôturée</span>
            </button>
          )}
          {offer.closed_at && (
            <button type="button" className="jr-menu-item" role="menuitem" onClick={jrSingleClick(() => onReopen(offer))}>
              <Icon name="eye" size={13} stroke={2} />
              <span>Rouvrir</span>
            </button>
          )}
        </div>
      )}
    </div>
  );
}

// ─── Notes : éditeur en ligne ─────────────────────────────
function JrNotesEditor({ offer, onSave, onCancel }) {
  const [draft, setDraft] = useStateJr(offer.user_notes || "");
  return (
    <div className="jr-notes-editor">
      <div className="jr-section-kicker">Notes personnelles</div>
      <textarea
        className="jr-notes-input"
        value={draft}
        autoFocus
        rows={3}
        aria-label="Notes personnelles"
        placeholder="Ta note sur cette offre (visible uniquement par toi)"
        onChange={(e) => setDraft(e.target.value)}
      />
      <div className="jr-notes-actions">
        <button type="button" className="jr-btn jr-btn--ghost jr-btn--sm" onClick={onCancel}>Annuler</button>
        <button type="button" className="jr-btn jr-btn--primary jr-btn--sm" onClick={() => onSave(offer.id, draft.trim())}>Enregistrer</button>
      </div>
    </div>
  );
}

// ─── « Pas pour moi » : une raison = une décision (ADR-52) ───
// Précision libre facultative en tête, puis trois raisons à un clic.
// « Lien mort » est à part : il clôture l'offre et n'est pas un avis.
function JrNotForMe({ offer, compact = false, onDecide, onDeadLink }) {
  const [open, setOpen] = useStateJr(false);
  const [free, setFree] = useStateJr("");
  const ref = useRefJr(null);
  useJrDismiss(ref, open, () => setOpen(false));
  const decide = (code) => { setOpen(false); onDecide(offer, code, free); setFree(""); };
  return (
    <div className={`jr-nfm ${compact ? "jr-nfm--compact" : ""}`} ref={ref}>
      <button
        type="button"
        className={compact ? "jr-btn jr-btn--icon" : "jr-btn jr-btn--ghost"}
        onClick={(e) => { e.stopPropagation(); setOpen((o) => !o); }}
        aria-expanded={open}
        aria-label={compact ? "Pas pour moi" : undefined}
        title="Pas pour moi">
        <Icon name="x" size={compact ? 14 : 13} stroke={2.2} />
        {!compact && <span>Pas pour moi</span>}
        {!compact && <Icon name={open ? "chevron_up" : "chevron_down"} size={12} stroke={2} />}
      </button>
      {open && (
        <div className="jr-nfm-pop" role="menu" aria-label="Pourquoi pas pour toi ?">
          <input
            className="jr-nfm-free"
            value={free}
            autoFocus
            aria-label="Préciser (facultatif)"
            placeholder="préciser (facultatif)…"
            onChange={(e) => setFree(e.target.value)}
            onClick={(e) => e.stopPropagation()}
            onKeyDown={(e) => { if (e.key === "Enter" && free.trim()) decide(null); }} />
          {JRV.NOT_FOR_ME_REASONS.map((r) => (
            <button key={r.code} type="button" className="jr-nfm-opt" role="menuitem"
              onClick={jrSingleClick((e) => { e.stopPropagation(); decide(r.code); })}>
              {r.label}
            </button>
          ))}
          <div className="jr-nfm-sep" />
          <button type="button" className="jr-nfm-opt jr-nfm-opt--dead" role="menuitem"
            onClick={jrSingleClick((e) => { e.stopPropagation(); setOpen(false); setFree(""); onDeadLink(offer); })}>
            <Icon name="x" size={12} stroke={2} />
            <span>{JRV.DEAD_LINK_LABEL}</span>
          </button>
          <div className="jr-nfm-foot">Lien mort = offre clôturée, pas un avis.</div>
        </div>
      )}
    </div>
  );
}

// ─── Actions de tri : lire ≠ postuler (ADR-52) ───
// Sur une candidature, seul « Lire l'annonce » reste : la décision est prise.
function JrTriageActions({ offer, zone, compact = false, onRead, onApplied, onNotForMe, onDeadLink }) {
  const decided = JRV.isApplication(offer);
  const readable = !!JRV.safeUrl(offer.url);
  return (
    <div className={`jr-triage ${compact ? "jr-triage--compact" : ""}`}>
      <button
        type="button"
        className={compact ? "jr-btn jr-btn--icon" : "jr-btn jr-btn--ghost"}
        onClick={jrSingleClick(() => onRead(offer, zone))}
        disabled={!readable}
        aria-label={compact ? "Lire l'annonce" : undefined}
        title={readable ? "Lire l'annonce" : "Pas de lien d'annonce exploitable"}>
        <Icon name="eye" size={14} stroke={2} />
        {!compact && <span>Lire l'annonce</span>}
      </button>
      {!decided && (
        <button
          type="button"
          className={compact ? "jr-btn jr-btn--icon" : "jr-btn jr-btn--primary"}
          onClick={jrSingleClick(() => onApplied(offer))}
          aria-label={compact ? "J'ai postulé" : undefined}
          title="J'ai postulé">
          <Icon name="check" size={14} stroke={2.2} />
          {!compact && <span>J'ai postulé</span>}
        </button>
      )}
      {!decided && (
        <JrNotForMe offer={offer} compact={compact} onDecide={onNotForMe} onDeadLink={onDeadLink} />
      )}
    </div>
  );
}

// ─── Score : grand chiffre, couleur de bande, détail au survol ou au focus ───
// La ligne « Calibrage » montre l'écart entre le total et la somme des axes
// (bonus de 1,5 stocké en entier, pénalités) au lieu de le taire.
function JrScoreChip({ offer, big = false }) {
  const band = jrScoreBand(offer.score_total);
  const p = JRV.scoreParts(offer);
  const signed = (v) => (v > 0 ? "+" : "") + jrNum(v);
  const label = `Score ${jrNum(p.total)} sur 10` + (p.hasAxes
    ? `. Séniorité ${jrNum(p.sen)} sur 3, secteur ${jrNum(p.sec)} sur 3, impact ${jrNum(p.imp)} sur 4`
      + (p.bonus ? `, bonus ${signed(p.bonus)}` : "") + (p.residual ? `, calibrage ${signed(p.residual)}` : "")
    : "");
  return (
    <div className={`jr-score jr-score--${band} ${big ? "jr-score--big" : ""}`} tabIndex={0} role="img" aria-label={label}>
      <div className="jr-score-num" aria-hidden="true">{jrNum(p.total)}</div>
      <div className="jr-score-unit" aria-hidden="true">/10</div>
      <div className="jr-score-tip" aria-hidden="true">
        {p.hasAxes ? (<>
          <div className="jr-score-tip-row"><span>Séniorité</span><span className="jr-score-tip-val">{jrNum(p.sen)}<span>/3</span></span></div>
          <div className="jr-score-tip-row"><span>Secteur</span><span className="jr-score-tip-val">{jrNum(p.sec)}<span>/3</span></span></div>
          <div className="jr-score-tip-row"><span>Impact</span><span className="jr-score-tip-val">{jrNum(p.imp)}<span>/4</span></span></div>
          {p.bonus !== 0 && (
            <div className="jr-score-tip-row jr-score-tip-row--bonus"><span>Bonus</span><span className="jr-score-tip-val">{signed(p.bonus)}</span></div>
          )}
          {p.residual !== 0 && (
            <div className="jr-score-tip-row"><span>Calibrage</span><span className="jr-score-tip-val">{signed(p.residual)}</span></div>
          )}
        </>) : (
          <div className="jr-score-tip-row"><span>Détail non fourni par le radar</span></div>
        )}
      </div>
    </div>
  );
}

// ─── Salaire estimé (cartes enrichies) ────────────────────
function JrSalaryEstimate({ estimate, targetRange }) {
  if (!estimate) return null;
  const min = JRV.salaryK(estimate.min);
  const max = JRV.salaryK(estimate.max);
  const target = JRV.salaryK(estimate.target);
  if (min == null && max == null && target == null) return null;
  const cur = (!estimate.currency || estimate.currency === "EUR") ? "k€" : ` k ${estimate.currency}`;
  const fmt = (v) => String(v).replace(".", ",");
  let range = "";
  if (min != null && max != null) range = min === max ? fmt(min) : `${fmt(min)}-${fmt(max)}`;
  else if (min != null || max != null) range = fmt(min != null ? min : max);
  const tgt = target != null ? target : (min != null && max != null ? Math.round((min + max) / 2) : null);

  let inTarget = null;
  if (targetRange && tgt != null) {
    const m = String(targetRange).match(/(\d+)\s*[-\u2013\u2014]\s*(\d+)/);
    if (m) {
      const lo = Number(m[1]);
      const hi = Number(m[2]);
      if (Number.isFinite(lo) && Number.isFinite(hi)) inTarget = (tgt >= lo && tgt <= hi);
    }
  }
  const tone = inTarget === true ? "in" : inTarget === false ? "out" : "neutral";
  const sourceLabel = estimate.basis === "published" ? "Calibré sur la fourchette publiée"
    : estimate.basis === "inferred" ? "Estimé depuis le marché et ton profil" : "Indication du radar";
  const rationale = estimate.rationale || "";
  return (
    <div className={`jr-salary jr-salary--${tone}`}>
      <div className="jr-salary-label">
        <Icon name="wallet" size={12} stroke={2} />
        <span>Salaire estimé pour toi</span>
      </div>
      <div className="jr-salary-body">
        {tgt != null && <span className="jr-salary-target">~{fmt(tgt)}{cur}</span>}
        {range && tgt != null && range !== fmt(tgt) && <span className="jr-salary-range">dans {range}{cur}</span>}
        {range && tgt == null && <span className="jr-salary-target">{range}{cur}</span>}
        <button type="button" className="jr-salary-info" aria-label={rationale ? `${sourceLabel}. ${rationale}` : sourceLabel}>
          <span aria-hidden="true">i</span>
          <span className="jr-salary-info-tip" aria-hidden="true">
            <span className="jr-salary-info-source">{sourceLabel}</span>
            {rationale && <span className="jr-salary-info-rationale">{rationale}</span>}
          </span>
        </button>
        {inTarget !== null && (
          <span className={`jr-salary-badge jr-salary-badge--${tone}`}>
            {inTarget ? "Dans ta fourchette cible" : "Hors fourchette cible"}
          </span>
        )}
      </div>
    </div>
  );
}

// Ceinture et bretelles : même normalisé par data-loader.js, un texte de
// rubric reste forcé en chaîne au rendu (crash React de 2026-05).
function jrText(value) {
  if (value == null) return "";
  if (typeof value === "string") return value;
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  try { return JSON.stringify(value); } catch { return ""; }
}
function jrRubricItems(offer) {
  return (Array.isArray(offer.rubric_justif) ? offer.rubric_justif : [])
    .filter((r) => r && jrText(r.text).trim());
}

// ─── Rubric : une ligne par axe ───────────────────────────
function JrRubricBlock({ items }) {
  if (!items || !items.length) return null;
  return (
    <ul className="jr-rubric">
      {items.map((r, i) => (
        <li key={i} className="jr-rubric-row">
          <span className="jr-rubric-axis">{jrText(r.axis) || "Note"}</span>
          <span className="jr-rubric-text">{jrText(r.text)}</span>
        </li>
      ))}
    </ul>
  );
}

// ─── Compétences attendues : tenues / à acquérir / non évaluées ───
function JrSkills({ skills, source }) {
  const s = JRV.skillsSplit(skills);
  if (!s.have.length && !s.gap.length && !s.unknown.length) return null;
  const evaluated = s.have.length + s.gap.length > 0;
  const col = (kind, title, list) => (
    <div className={`jr-skills-col jr-skills-col--${kind}`}>
      <div className="jr-skills-head">{title} <span className="jr-skills-count">{list.length}</span></div>
      <ul className="jr-skills-chips">
        {list.map((x, i) => <li key={i} className={`jr-skill jr-skill--${kind}`}>{x.name}</li>)}
        {!list.length && <li className="jr-skills-empty">aucune</li>}
      </ul>
    </div>
  );
  return (
    <div className="jr-skills">
      <div className="jr-section-kicker">
        Compétences attendues dans l'offre
        {source === "highlights" && <span className="jr-skills-source">d'après l'annonce</span>}
      </div>
      <div className="jr-skills-split">
        {evaluated && col("have", "Tu as déjà", s.have)}
        {evaluated && col("gap", "À acquérir", s.gap)}
        {s.unknown.length > 0 && col("unknown", "Non évaluées", s.unknown)}
      </div>
    </div>
  );
}

// Pastille aux initiales de l'employeur : les logos venaient d'hôtes refusés
// par la CSP depuis leur création, et l'image se masquait en silence.
function JrCompanyMark({ name }) {
  return <span className="jr-mark" aria-hidden="true">{JRV.initials(name)}</span>;
}

// Méta d'une carte : seulement ce qui est connu, sans séparateur orphelin.
function jrMetaParts(offer) {
  const parts = [];
  const fam = JRV.familyOf(offer);
  if (fam) parts.push({ k: "cat", cls: "jr-hot-cat", text: JRV.roleLabel(fam) });
  const stage = JRV.stageLabel(JRV.stageOf(offer));
  if (stage) parts.push({ k: "stage", cls: "jr-hot-stage", text: stage });
  if (Number.isFinite(Number(offer.seen_days_ago))) parts.push({ k: "seen", cls: "jr-hot-age", text: `Repérée ${jrDayLabel(Number(offer.seen_days_ago))}` });
  if (offer.posted_days_ago != null) parts.push({ k: "posted", cls: "jr-hot-age", text: `publiée ${jrDayLabel(offer.posted_days_ago)}` });
  if (offer.compensation) parts.push({ k: "comp", cls: "jr-hot-comp", text: offer.compensation });
  if (offer.is_remote === true) parts.push({ k: "remote", cls: "jr-hot-remote", text: "Remote" });
  return parts;
}

// ─── Carte « À décider » (et rattrapage) ─────────────────
function JrHotLeadCard({ offer, rank, zone = "decide", onRead, onApplied, onNotForMe, onDeadLink, onPrep, onEditNotes, onSaveNotes, onCancelNotes, onClose, onReopen, openMenu, onMenuToggle, notesEditing }) {
  const intel = offer.intel;
  const isNotesOpen = notesEditing === offer.id;
  const targetRange = (window.PROFILE_DATA && window.PROFILE_DATA._values && window.PROFILE_DATA._values.target_salary_range) || null;
  const meta = jrMetaParts(offer);
  const rubric = jrRubricItems(offer);
  return (
    <article className="jr-hot">
      <header className="jr-hot-head">
        <div className="jr-hot-rank">
          <span className="jr-hot-rank-num">#{String(rank + 1).padStart(2, "0")}</span>
          <span className="jr-hot-rank-label">HOT LEAD</span>
        </div>
        <JrScoreChip offer={offer} big />
      </header>

      <div className="jr-hot-title-block">
        {meta.length > 0 && (
          <div className="jr-hot-meta">
            {meta.map((p, i) => (
              <React.Fragment key={p.k}>
                {i > 0 && <span className="jr-hot-sep" aria-hidden="true">·</span>}
                <span className={p.cls}>{p.text}</span>
              </React.Fragment>
            ))}
          </div>
        )}
        <h2 className="jr-hot-title">{offer.title || "Poste sans intitulé"}</h2>
        <div className="jr-hot-company">
          <JrCompanyMark name={offer.company} />
          <span>{offer.company || "Employeur inconnu"}</span>
        </div>
      </div>

      {offer.pitch && <p className="jr-hot-pitch">{offer.pitch}</p>}

      {rubric.length > 0 && (
        <div className="jr-hot-rubric">
          <div className="jr-section-kicker">Pourquoi ce score</div>
          <JrRubricBlock items={rubric} />
        </div>
      )}

      {intel && <JrSkills skills={intel.skills_required} source={intel.skills_source} />}
      {intel && intel.salary_estimate && <JrSalaryEstimate estimate={intel.salary_estimate} targetRange={targetRange} />}

      {isNotesOpen && <JrNotesEditor offer={offer} onSave={onSaveNotes} onCancel={onCancelNotes} />}
      {!isNotesOpen && offer.user_notes && (
        <div className="jr-notes-readonly">
          <div className="jr-section-kicker">Notes</div>
          <p>{offer.user_notes}</p>
        </div>
      )}

      <footer className="jr-hot-foot">
        <JrTriageActions offer={offer} zone={zone} onRead={onRead} onApplied={onApplied} onNotForMe={onNotForMe} onDeadLink={onDeadLink} />
        <div className="jr-hot-actions">
          <button type="button" className="jr-btn jr-btn--ghost jr-prep-btn"
            onClick={jrSingleClick(() => onPrep(offer, zone))}
            title="Copie un dossier prêt à coller dans Claude : CV, message d'approche, entretien">
            <Icon name="sparkles" size={13} stroke={2} />
            <span>Préparer avec Claude</span>
          </button>
          <JrActionsMenu
            offer={offer}
            zone={zone}
            open={openMenu === offer.id}
            onToggle={onMenuToggle}
            onEditNotes={onEditNotes}
            onClose={onClose}
            onReopen={onReopen}
          />
        </div>
      </footer>
    </article>
  );
}

// ─── Ligne de la liste dense ──────────────────────────────
function JrOfferRow({ offer, onRead, onApplied, onNotForMe, onDeadLink, onPrep, onEditNotes, onSaveNotes, onCancelNotes, onClose, onReopen, openMenu, onMenuToggle, notesEditing }) {
  const band = jrScoreBand(offer.score_total);
  const isNotesOpen = notesEditing === offer.id;
  const fam = JRV.familyOf(offer);
  const stage = JRV.stageLabel(JRV.stageOf(offer));
  const rubric = jrRubricItems(offer);
  return (
    <article className={`jr-row jr-row--${band} jr-row--${offer.status}`}>
      <div className="jr-row-score">
        <JrScoreChip offer={offer} />
      </div>

      <div className="jr-row-main">
        <div className="jr-row-head">
          <div className="jr-row-title-wrap">
            <h3 className="jr-row-title">{offer.title || "Poste sans intitulé"}</h3>
            <span className="jr-row-company">{offer.company || "Employeur inconnu"}</span>
          </div>
          <div className="jr-row-tags">
            {fam && <span className="jr-tag jr-tag--cat">{JRV.roleLabel(fam)}</span>}
            {stage && <span className="jr-tag jr-tag--stage">{stage}</span>}
            {offer.is_remote === true && <span className="jr-tag jr-tag--remote">Remote</span>}
            {offer.closed_at && <span className="jr-tag jr-tag--status jr-tag--status-closed">Clôturée</span>}
            {offer.status === "archived" && offer.user_verdict !== "down" && (
              <span className="jr-tag jr-tag--status jr-tag--status-archived">Archivée</span>
            )}
            {offer.user_verdict === "down" && (
              <span className="jr-tag jr-tag--reason">{JRV.reasonTag(offer.user_verdict_reason)}</span>
            )}
          </div>
        </div>
        {offer.pitch && <p className="jr-row-pitch">{offer.pitch}</p>}
        {rubric.length > 0 && (
          <div className="jr-row-justif">
            {rubric.map((r, i) => (
              <span key={i} className="jr-row-justif-item">
                <span className="jr-row-justif-axis">{jrText(r.axis) || "Note"}</span>
                <span className="jr-row-justif-dot" aria-hidden="true">·</span>
                <span className="jr-row-justif-text">{jrText(r.text)}</span>
              </span>
            ))}
          </div>
        )}
        {isNotesOpen && <JrNotesEditor offer={offer} onSave={onSaveNotes} onCancel={onCancelNotes} />}
        {!isNotesOpen && offer.user_notes && (
          <div className="jr-notes-readonly jr-notes-readonly--row">
            <span className="jr-section-kicker">Notes</span>
            <span>{offer.user_notes}</span>
          </div>
        )}
      </div>

      <div className="jr-row-meta">
        <div className="jr-row-meta-line">
          <span className="jr-row-meta-age" title={offer.posted_days_ago != null ? `Repérée ${jrDayLabel(offer.seen_days_ago)} · publiée ${jrDayLabel(offer.posted_days_ago)}` : undefined}>Repérée {jrDayLabel(offer.seen_days_ago)}</span>
          {offer.compensation && <span className="jr-row-meta-comp">{offer.compensation}</span>}
        </div>
      </div>

      <div className="jr-row-actions">
        <JrTriageActions offer={offer} zone="list" compact onRead={onRead} onApplied={onApplied} onNotForMe={onNotForMe} onDeadLink={onDeadLink} />
        <JrActionsMenu
          offer={offer}
          zone="list"
          open={openMenu === offer.id}
          onToggle={onMenuToggle}
          onPrep={onPrep}
          onEditNotes={onEditNotes}
          onClose={onClose}
          onReopen={onReopen}
        />
      </div>
    </article>
  );
}

// ─── Revue groupée avec exceptions ligne par ligne ─────────
// Sert à « Classer sans réponse » et à « Écarter sans avis » : tout est coché,
// on décoche les exceptions, puis un seul geste, annulable.
function JrBulkReview({ items, title, describe, confirmLabel, onConfirm, onCancel }) {
  const [sel, setSel] = useStateJr(() => new Set(items.map((o) => o.id)));
  const toggle = (id) => setSel((prev) => {
    const next = new Set(prev);
    if (next.has(id)) next.delete(id); else next.add(id);
    return next;
  });
  const chosen = items.filter((o) => sel.has(o.id));
  return (
    <div className="jr-bulk" role="group" aria-label={title}>
      <ul className="jr-bulk-list">
        {items.map((o) => (
          <li key={o.id}>
            <label className="jr-bulk-item">
              <input type="checkbox" checked={sel.has(o.id)} onChange={() => toggle(o.id)} />
              <span className="jr-bulk-text">
                <strong>{o.company || "Employeur inconnu"}</strong> · {o.title || "Poste sans intitulé"}
                <span className="jr-bulk-meta">{describe(o)}</span>
              </span>
            </label>
          </li>
        ))}
      </ul>
      <div className="jr-bulk-actions">
        <button type="button" className="jr-btn jr-btn--ghost jr-btn--sm" onClick={onCancel}>Annuler</button>
        <button type="button" className="jr-btn jr-btn--primary jr-btn--sm" disabled={!chosen.length}
          onClick={jrSingleClick(() => onConfirm(chosen))}>{confirmLabel(chosen.length)}</button>
      </div>
    </div>
  );
}

// ─── Rattrapage : hot leads sortis de « À décider » sans décision ───
function JrCatchUp({ leads, renderCard, onBulkDismiss }) {
  const [mode, setMode] = useStateJr("idle");   // idle | review | dismiss
  if (!leads.length) return null;
  const ages = leads.map((o) => Number(o.seen_days_ago) || 0);
  const lo = Math.min(...ages);
  const hi = Math.max(...ages);
  const n = leads.length;
  return (
    <section className="jr-catchup" aria-labelledby="jr-catchup-title">
      <div className="jr-catchup-head">
        <div className="jr-catchup-text">
          <div className="jr-section-kicker" id="jr-catchup-title">Rattrapage</div>
          <p>
            <strong>{n} hot lead{jrS(n)}</strong> plus ancien{jrS(n)} attend{n > 1 ? "ent" : ""} encore une décision
            {" "}(repéré{jrS(n)} {lo === hi ? `il y a ${lo} jours` : `il y a ${lo} à ${hi} jours`}).
          </p>
        </div>
        <div className="jr-catchup-actions">
          <button type="button" className="jr-btn jr-btn--primary jr-btn--sm" aria-expanded={mode === "review"}
            onClick={() => setMode(mode === "review" ? "idle" : "review")}>{mode === "review" ? "Replier" : "Passer en revue"}</button>
          <button type="button" className="jr-btn jr-btn--ghost jr-btn--sm" aria-expanded={mode === "dismiss"}
            onClick={() => setMode(mode === "dismiss" ? "idle" : "dismiss")}>Écarter sans avis…</button>
        </div>
      </div>
      {mode === "dismiss" && (<>
        <p className="jr-catchup-foot">Écartées sans avis : elles quittent le radar sans nourrir son recalibrage. Décoche celles à garder.</p>
        <JrBulkReview
          items={leads}
          title="Hot leads à écarter"
          describe={(o) => `${jrNum(o.score_total)}/10, repéré ${jrDayLabel(Number(o.seen_days_ago) || 0)}`}
          confirmLabel={(k) => `Écarter ${k} offre${jrS(k)}`}
          onConfirm={(chosen) => { setMode("idle"); onBulkDismiss(chosen); }}
          onCancel={() => setMode("idle")}
        />
      </>)}
      {mode === "review" && (
        <div className="jr-hot-grid jr-catchup-grid">
          {leads.map((o, i) => renderCard(o, i))}
        </div>
      )}
    </section>
  );
}

// ─── Zone 2 : Tes candidatures (ADR-52) ───────────────────
// Repliée par défaut ; l'état plié/déplié est une commodité de ce navigateur.
const JR_APPS_OPEN_KEY = "jr.apps.open.v1";
function jrLoadAppsOpen() {
  try { return localStorage.getItem(JR_APPS_OPEN_KEY) === "1"; } catch { return false; }
}

function JrAppMenu({ offer, open, onToggle, onRead, onFollowUp, onPrep, onEditNotes, onNotApplied }) {
  const ref = useRefJr(null);
  useJrDismiss(ref, open, () => onToggle(null));
  return (
    <div className="jr-menu" ref={ref}>
      <button
        type="button"
        className="jr-btn jr-btn--icon jr-menu-trigger"
        onClick={(e) => { e.stopPropagation(); onToggle(open ? null : offer.id); }}
        aria-label="Autres actions"
        aria-haspopup="menu"
        aria-expanded={open}
        title="Autres actions"
      >
        <span className="jr-menu-dots" aria-hidden="true">⋯</span>
      </button>
      {open && (
        <div className="jr-menu-pop" role="menu">
          {offer.status === "applied" && (
            <button type="button" className="jr-menu-item" role="menuitem" onClick={jrSingleClick(() => { onToggle(null); onFollowUp(offer.id); })}>
              <Icon name="envelope" size={13} stroke={2} />
              <span>Relancer</span>
            </button>
          )}
          <button type="button" className="jr-menu-item" role="menuitem" onClick={jrSingleClick(() => { onToggle(null); onPrep(offer, "applications"); })}>
            <Icon name="sparkles" size={13} stroke={2} />
            <span>Préparer avec Claude</span>
          </button>
          <button type="button" className="jr-menu-item" role="menuitem" disabled={!JRV.safeUrl(offer.url)} onClick={jrSingleClick(() => { onToggle(null); onRead(offer, "applications"); })}>
            <Icon name="eye" size={13} stroke={2} />
            <span>Lire l'annonce</span>
          </button>
          <button type="button" className="jr-menu-item" role="menuitem" onClick={jrSingleClick(() => onEditNotes(offer.id))}>
            <Icon name="file_text" size={13} stroke={2} />
            <span>Éditer les notes</span>
          </button>
          <button type="button" className="jr-menu-item" role="menuitem" onClick={jrSingleClick(() => onNotApplied(offer))}>
            <Icon name="archive" size={13} stroke={2} />
            <span>Pas candidaté en fait</span>
          </button>
        </div>
      )}
    </div>
  );
}

// Relance : message prêt à copier (modifiable), recherche du recruteur, puis
// « J'ai relancé » qui enregistre la relance (annulable).
function JrFollowupBox({ offer, onCopy, onDone, onClose }) {
  const [text, setText] = useStateJr(() => JRV.followupMessage(offer));
  const search = JRV.recruiterSearchUrl(offer.company);
  const fieldId = `jr-fu-${String(offer.id).replace(/[^\w-]/g, "")}`;
  return (
    <div className="jr-followup" role="group" aria-label={`Relancer ${offer.company || "l'employeur"}`}>
      <label className="jr-section-kicker" htmlFor={fieldId}>Message de relance, à adapter</label>
      <textarea id={fieldId} className="jr-followup-text" rows={9} value={text} onChange={(e) => setText(e.target.value)} />
      <div className="jr-followup-actions">
        <button type="button" className="jr-btn jr-btn--ghost jr-btn--sm" onClick={() => onCopy(offer, text)}>Copier le message</button>
        {search && (
          <a className="jr-btn jr-btn--ghost jr-btn--sm" href={search} target="_blank" rel="noopener noreferrer">Chercher le recruteur</a>
        )}
        <button type="button" className="jr-btn jr-btn--primary jr-btn--sm" onClick={jrSingleClick(() => onDone(offer))}>J'ai relancé</button>
        <button type="button" className="jr-btn jr-btn--ghost jr-btn--sm" onClick={onClose}>Fermer</button>
      </div>
    </div>
  );
}

function JrApplicationRow({ offer, nowMs, followupOpen, onToggleFollowup, onFollowupDone, onCopyFollowup, onRead, onOutcome, onNotApplied, onPrep, onEditNotes, onSaveNotes, onCancelNotes, notesEditing, openMenu, onMenuToggle }) {
  const isNotesOpen = notesEditing === offer.id;
  const due = JRV.followupDue(offer, nowMs);
  const stale = JRV.isStaleApplication(offer, nowMs);
  const fuOpen = followupOpen === offer.id;
  return (
    <article className={`jr-app jr-app--${offer.status}${due ? " is-due" : ""}`}>
      <div className="jr-app-main">
        <div className="jr-app-title"><strong>{offer.company || "Employeur inconnu"}</strong> · {offer.title || "Poste sans intitulé"}</div>
        <div className="jr-app-meta">
          {JRV.applicationAgeLabel(offer, nowMs)}
          {due && <span className="jr-app-flag jr-app-flag--due"> · à relancer</span>}
          {stale && <span className="jr-app-flag"> · sans nouvelle depuis plus de {JRV.STALE_DAYS} jours</span>}
        </div>
        {due && !fuOpen && (
          <button type="button" className="jr-btn jr-btn--primary jr-btn--sm jr-app-relance" onClick={() => onToggleFollowup(offer.id)}>
            <Icon name="envelope" size={13} stroke={2} />
            <span>Relancer</span>
          </button>
        )}
        {fuOpen && <JrFollowupBox offer={offer} onCopy={onCopyFollowup} onDone={onFollowupDone} onClose={() => onToggleFollowup(null)} />}
        {isNotesOpen && <JrNotesEditor offer={offer} onSave={onSaveNotes} onCancel={onCancelNotes} />}
        {!isNotesOpen && offer.user_notes && <div className="jr-app-notes">{offer.user_notes}</div>}
      </div>
      <div className="jr-app-outcomes" role="group" aria-label="Issue de la candidature">
        {JRV.OUTCOMES.map((x) => (
          <button
            key={x.status}
            type="button"
            className={`jr-app-outcome ${offer.status === x.status ? "is-on" : ""}`}
            aria-pressed={offer.status === x.status}
            onClick={jrSingleClick(() => onOutcome(offer, x.status))}>{x.label}</button>
        ))}
      </div>
      <JrAppMenu
        offer={offer}
        open={openMenu === offer.id}
        onToggle={onMenuToggle}
        onRead={onRead}
        onFollowUp={onToggleFollowup}
        onPrep={onPrep}
        onEditNotes={onEditNotes}
        onNotApplied={onNotApplied}
      />
    </article>
  );
}

function JrApplications({ buckets, handlers, nowMs, onBulkGhost }) {
  const [open, setOpen] = useStateJr(jrLoadAppsOpen);
  const [showUndated, setShowUndated] = useStateJr(false);
  const [reviewStale, setReviewStale] = useStateJr(false);
  const b = buckets;
  if (!b || (!b.dated.length && !b.undated.length)) return null;
  const c = b.counts;
  const parts = [];
  if (c.waiting)   parts.push(`${c.waiting} en attente`);
  if (c.interview) parts.push(`${c.interview} entretien${jrS(c.interview)}`);
  if (c.stale)     parts.push(`${c.stale} sans nouvelle depuis 30 jours`);
  if (c.rejected)  parts.push(`${c.rejected} refus`);
  if (c.ghosted)   parts.push(`${c.ghosted} sans réponse`);
  if (c.undated)   parts.push(`${c.undated} sans date`);
  const toggle = () => {
    const next = !open;
    setOpen(next);
    try { localStorage.setItem(JR_APPS_OPEN_KEY, next ? "1" : "0"); } catch {}
  };
  const rowProps = { nowMs, ...handlers };
  return (
    <section className="jr-apps">
      <button type="button" className="jr-apps-head" onClick={toggle} aria-expanded={open}>
        <span className="jr-section-kicker">Tes candidatures</span>
        <span className="jr-apps-counts">{parts.join(" · ")}</span>
        {c.due > 0 && <span className="jr-apps-badge">{c.due} à relancer</span>}
        <Icon name={open ? "chevron_up" : "chevron_down"} size={16} stroke={2} />
      </button>
      {open && (
        <div className="jr-apps-body">
          {b.stale.length > 0 && (
            <div className="jr-apps-stale">
              <p className="jr-apps-stale-text">
                <strong>{b.stale.length} candidature{jrS(b.stale.length)}</strong> sans nouvelle depuis plus de {JRV.STALE_DAYS} jours.
                {" "}Les classer « sans réponse » garde un suivi honnête ; décoche les exceptions.
              </p>
              {!reviewStale ? (
                <button type="button" className="jr-btn jr-btn--ghost jr-btn--sm" onClick={() => setReviewStale(true)}>Classer sans réponse…</button>
              ) : (
                <JrBulkReview
                  items={b.stale}
                  title="Candidatures à classer sans réponse"
                  describe={(o) => JRV.applicationAgeLabel(o, nowMs)}
                  confirmLabel={(k) => `Classer ${k} sans réponse`}
                  onConfirm={(chosen) => { setReviewStale(false); onBulkGhost(chosen); }}
                  onCancel={() => setReviewStale(false)}
                />
              )}
            </div>
          )}
          {b.dated.length === 0 && <p className="jr-apps-empty">Aucune candidature datée pour l'instant.</p>}
          {b.dated.map((o) => <JrApplicationRow key={o.id} offer={o} {...rowProps} />)}
          {b.undated.length > 0 && (
            <div className="jr-apps-undated">
              <button type="button" className="jr-apps-undated-head" onClick={() => setShowUndated((v) => !v)} aria-expanded={showUndated}>
                <Icon name={showUndated ? "chevron_up" : "chevron_down"} size={13} stroke={2} />
                <span>Date de candidature inconnue ({b.undated.length})</span>
              </button>
              {showUndated && b.undated.map((o) => <JrApplicationRow key={o.id} offer={o} {...rowProps} />)}
            </div>
          )}
        </div>
      )}
    </section>
  );
}

// ─── Encart calibrage : règles éditables / profil observé ───
function JrCalibrage() {
  const PF = (window.PROFILE_DATA && window.PROFILE_DATA._values) || {};
  const [open, setOpen]       = useStateJr(false);
  const [editing, setEditing] = useStateJr(false);
  const [draft, setDraft]     = useStateJr(PF.job_pref_rules || "");
  const [saving, setSaving]   = useStateJr(false);
  const observed = PF.job_pref_observed || "";
  const rules = PF.job_pref_rules || "";

  const save = async () => {
    setSaving(true);
    try {
      await jrUpsertProfile("job_pref_rules", draft);
      if (window.PROFILE_DATA) {
        window.PROFILE_DATA._values = { ...window.PROFILE_DATA._values, job_pref_rules: draft };
      }
      jrTrack("profile_field_saved", { key: "job_pref_rules" });
      // setEditing(false) déclenche le re-render qui relit `rules` depuis le
      // PROFILE_DATA fraîchement muté ci-dessus (pas de state local pour rules).
      setEditing(false);
    } catch (e) {
      if (typeof cockpitToast === "function") cockpitToast("Échec de la sauvegarde : " + e.message, { kind: "error" });
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="jr-calib">
      <button type="button" className="jr-calib-head" onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-controls="jr-calib-body">
        <span className="jr-calib-kicker">
          <Icon name="sliders" size={13} stroke={2} />
          Calibrage · ce que le radar a compris de tes goûts
        </span>
        <Icon name={open ? "chevron_up" : "chevron_down"} size={16} stroke={2} />
      </button>

      {open && (
        <div className="jr-calib-body" id="jr-calib-body">
          <div className="jr-calib-block">
            <div className="jr-section-kicker">Tes règles <span className="jr-calib-lock">verrouillé</span></div>
            {!editing ? (
              <div className="jr-calib-rules">
                <p className="jr-calib-text">{rules || "Aucune règle. Écris ici ce que tu cherches ou évites : le scan suivant en tiendra compte."}</p>
                <button type="button" className="jr-btn jr-btn--ghost jr-btn--sm" onClick={() => { setDraft(rules); setEditing(true); }}>
                  {rules ? "Modifier" : "Écrire mes règles"}
                </button>
              </div>
            ) : (
              <div className="jr-calib-editor">
                <textarea className="jr-calib-input" rows={4} autoFocus value={draft} aria-label="Tes règles"
                  placeholder="Ex : pas de RTE en grand groupe. Priorité aux outils IA en early-stage."
                  onChange={(e) => setDraft(e.target.value)} />
                <div className="jr-calib-actions">
                  <button type="button" className="jr-btn jr-btn--ghost jr-btn--sm" onClick={() => setEditing(false)} disabled={saving}>Annuler</button>
                  <button type="button" className="jr-btn jr-btn--primary jr-btn--sm" onClick={save} disabled={saving}>{saving ? "…" : "Enregistrer"}</button>
                </div>
              </div>
            )}
          </div>

          <div className="jr-calib-block">
            <div className="jr-section-kicker">Observé par le radar <span className="jr-calib-auto">auto</span></div>
            <p className="jr-calib-text jr-calib-text--observed">
              {observed || "Pas encore assez de retours pour inférer un profil. Chaque « Pas pour moi » compte : le radar recalibre le lundi dès 3 nouveaux retours."}
            </p>
          </div>
        </div>
      )}
    </section>
  );
}

// ─── Ce que le marché te reproche ─────────────────────────
// La vue SQL market_skill_gap (sql/031) agrège les compétences exigées par
// les annonces et leur comparaison au profil ; ici on ne fait que rendre.
// La source est le marché, pas un auto-diagnostic : ce bloc ne ressuscite pas
// le groupe Apprentissage.
function JrSkillGap({ rows, activeAxe, onPick, onClear }) {
  if (!Array.isArray(rows) || !rows.length) return null;
  const top = rows.slice(0, 5);
  const max = Math.max(...top.map((r) => r.manquant || 0), 1);
  return (
    <section className="jr-gap">
      <div className="jr-gap-head">
        <div className="jr-scan-kicker">Ce que le marché te reproche</div>
        {activeAxe && (
          <button type="button" className="jr-btn jr-btn--ghost jr-btn--sm" onClick={onClear}>
            Filtre « {activeAxe} » · retirer
          </button>
        )}
      </div>
      <ul className="jr-gap-list">
        {top.map((r) => {
          const isActive = r.axe === activeAxe;
          const n = r.manquant || 0;
          const ids = Array.isArray(r.job_ids_manquants) ? r.job_ids_manquants : [];
          return (
            <li key={r.axe}>
              <button
                type="button"
                className={"jr-gap-row" + (isActive ? " is-active" : "")}
                onClick={() => (isActive ? onClear() : onPick(r.axe, ids))}
                disabled={!ids.length}
                aria-pressed={isActive}
                title={ids.length ? `Afficher les ${n} offres qui l'exigent et où il manque à ton profil` : "Aucune offre rattachée"}
              >
                <span className="jr-gap-axe">{r.axe}</span>
                <span className="jr-gap-bar" aria-hidden="true">
                  <span className="jr-gap-fill" style={{ width: `${Math.round((n / max) * 100)}%` }} />
                </span>
                <span className="jr-gap-num">
                  <strong>{n}</strong>
                  <span className="jr-gap-den"> / {r.offres}</span>
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      <p className="jr-gap-foot">
        Lecture : <strong>manquant / offres qui l'exigent</strong>, d'après la comparaison faite par
        le radar entre chaque annonce et ton profil de compétences. Seuls les axes à 3 manques ou plus
        sont affichés : en dessous, le bruit des libellés uniques domine.
      </p>
    </section>
  );
}

// ─── Les derniers scans et la répartition par rôle ────────
// 7 derniers scans RÉELS avec leur date (l'ancienne semaine calendaire avait
// 4 jours toujours vides et se décalait d'un jour en heure de Paris).
function JrScanBlock({ recent, distribution }) {
  const list = Array.isArray(recent) ? recent : [];
  const max = Math.max(1, ...list.map((s) => Number(s.retained) || 0));
  const total = (distribution || []).reduce((acc, r) => acc + r.count, 0);
  return (
    <section className="jr-scan" aria-label="Le radar en chiffres">
      <div className="jr-scan-grid">
        <div className="jr-scan-block">
          <div className="jr-scan-kicker">{list.length > 1 ? `Les ${list.length} derniers scans` : "Dernier scan"}</div>
          {list.length === 0 ? (
            <p className="jr-scan-empty">Aucun scan enregistré pour l'instant.</p>
          ) : (<>
            <ul className="jr-scan-sparkbars" aria-label="Offres retenues par scan">
              {list.map((s) => {
                const v = Number(s.retained) || 0;
                const label = `${JRV.scanLongLabel(s.date) || s.date} : ${jrInt(s.retained)} retenues sur ${jrInt(s.raw)} lues, ${jrInt(s.hot)} hot`;
                return (
                  <li key={s.date} className="jr-sparkbar" title={label} aria-label={label}>
                    <div className="jr-sparkbar-track" aria-hidden="true">
                      <div className="jr-sparkbar-fill" style={{ height: `${Math.round((v / max) * 100)}%` }}>
                        <span className="jr-sparkbar-val">{jrInt(s.retained)}</span>
                      </div>
                    </div>
                    <div className="jr-sparkbar-label" aria-hidden="true">{JRV.scanDayLabel(s.date)}</div>
                  </li>
                );
              })}
            </ul>
            <div className="jr-scan-footline">Offres retenues à chaque scan ; le plus récent est en couleur.</div>
          </>)}
        </div>

        <div className="jr-scan-block">
          <div className="jr-scan-kicker">Offres ouvertes par rôle</div>
          {total === 0 ? (
            <p className="jr-scan-empty">Aucune offre ouverte.</p>
          ) : (
            <div className="jr-scan-bars">
              {distribution.map((r) => (
                <div key={r.id} className="jr-ratbar">
                  <div className="jr-ratbar-label">
                    <span>{r.label}</span>
                    <span className="jr-ratbar-val">{r.count} · {r.pct}%</span>
                  </div>
                  <div className="jr-ratbar-track" aria-hidden="true">
                    <div className="jr-ratbar-fill" style={{ width: `${r.pct}%` }} />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}

// ─── Bilan de campagne (chargé à la demande) ──────────────
function JrCampaign({ onOpen }) {
  const [open, setOpen] = useStateJr(false);
  const [st, setSt] = useStateJr({ phase: "idle" });
  const load = () => {
    const dl = window.cockpitDataLoader;
    const T2 = dl && dl.T2;
    if (!T2 || typeof T2.jobs_campaign !== "function") { setSt({ phase: "error" }); return; }
    setSt({ phase: "loading" });
    T2.jobs_campaign()
      .then((res) => setSt({ phase: "ready", funnel: JRV.campaignFunnel(res && res.rows, res && res.opens, Date.now()) }))
      .catch(() => setSt({ phase: "error" }));
  };
  const toggle = () => {
    const next = !open;
    setOpen(next);
    if (next && st.phase !== "ready" && st.phase !== "loading") { load(); if (onOpen) onOpen(); }
  };
  const f = st.phase === "ready" ? st.funnel : null;
  const t = f && f.totals;
  return (
    <section className="jr-camp">
      <button type="button" className="jr-camp-head" onClick={toggle} aria-expanded={open} aria-controls="jr-camp-body">
        <span className="jr-calib-kicker">
          <Icon name="chart" size={13} stroke={2} />
          Bilan de campagne · de l'offre vue à la réponse
        </span>
        <Icon name={open ? "chevron_up" : "chevron_down"} size={16} stroke={2} />
      </button>
      {open && (
        <div className="jr-camp-body" id="jr-camp-body" aria-busy={st.phase === "loading"}>
          {st.phase === "loading" && <p className="jr-camp-note">Lecture de tout l'historique du radar…</p>}
          {st.phase === "error" && (
            <p className="jr-camp-note">
              Lecture impossible pour l'instant.{" "}
              <button type="button" className="jr-btn jr-btn--ghost jr-btn--sm" onClick={load}>Réessayer</button>
            </p>
          )}
          {f && (<>
            <p className="jr-camp-summary">
              {f.firstMonth ? `Depuis ${JRV.monthLabel(f.firstMonth)} : ` : ""}
              <strong>{jrInt(t.seen)}</strong> offres vues, <strong>{jrInt(t.hot)}</strong> hot leads,{" "}
              <strong>{jrInt(t.read)}</strong> annonce{jrS(t.read)} lue{jrS(t.read)},{" "}
              <strong>{jrInt(t.applied)}</strong> candidature{jrS(t.applied)} (dont {jrInt(t.dated)} datée{jrS(t.dated)}),{" "}
              <strong>{jrInt(t.answered)}</strong> réponse{jrS(t.answered)} enregistrée{jrS(t.answered)}.
            </p>
            {t.noOutcome > 0 && (
              <p className="jr-camp-unknown">
                Ce que le radar ne sait pas encore : {jrInt(t.noOutcome)} candidature{jrS(t.noOutcome)} sans issue
                enregistrée. Poser l'issue dans « Tes candidatures » (entretien, refus, sans réponse) rend les taux lisibles.
              </p>
            )}
            <div className="jr-camp-tablewrap">
              <table className="jr-camp-table">
                <caption>Entonnoir par mois</caption>
                <thead>
                  <tr>
                    <th scope="col">Mois</th><th scope="col">Vues</th><th scope="col">Hot</th>
                    <th scope="col">Lues</th><th scope="col">Candid.</th><th scope="col">Réponses</th>
                  </tr>
                </thead>
                <tbody>
                  {f.months.map((m) => (
                    <tr key={m.key}>
                      <th scope="row">{m.label}</th>
                      <td>{m.seen}</td>
                      <td>{m.hot}</td>
                      <td title={m.read == null ? "non mesuré" : undefined}>{m.read == null ? "–" : m.read}</td>
                      <td>{m.applied}</td>
                      <td>{m.answered}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="jr-camp-tablewrap">
              <table className="jr-camp-table">
                <caption>Par famille de rôle</caption>
                <thead>
                  <tr>
                    <th scope="col">Famille</th><th scope="col">Vues</th><th scope="col">Hot</th>
                    <th scope="col">Candid.</th><th scope="col">Réponses</th>
                  </tr>
                </thead>
                <tbody>
                  {f.families.map((r) => (
                    <tr key={r.id}>
                      <th scope="row">{r.label}</th>
                      <td>{r.seen}</td>
                      <td>{r.hot}</td>
                      <td>{r.applied}</td>
                      <td>{r.answered}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="jr-camp-note">
              Chaque colonne compte son propre moment : la vue au mois d'entrée dans le radar, la candidature au
              mois d'envoi (les candidatures sans date ne comptent que dans les totaux). « Lues » compte les annonces
              ouvertes depuis l'onglet{f.readSince ? `, mesurées depuis ${JRV.monthLabel(f.readSince)}` : ", pas encore mesurées"} ;
              « – » veut dire non mesuré. « Réponses » = entretien ou refus.
            </p>
          </>)}
        </div>
      )}
    </section>
  );
}

// ─── Copie à la main quand le presse-papiers est refusé ────
function JrCopyDialog({ title, text, onClose }) {
  const ref = useRefJr(null);
  useEffectJr(() => {
    try { if (ref.current) { ref.current.focus(); ref.current.select(); } } catch {}
    const onKey = (e) => { if (e.key === "Escape") onClose(); };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);
  return (
    <div className="jr-copy-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="jr-copy" role="dialog" aria-modal="true" aria-labelledby="jr-copy-title">
        <div className="jr-copy-head">
          <h2 id="jr-copy-title" className="jr-copy-title">{title}</h2>
          <button type="button" className="jr-btn jr-btn--icon" onClick={onClose} aria-label="Fermer">
            <Icon name="x" size={14} stroke={2} />
          </button>
        </div>
        <p className="jr-copy-hint">La copie automatique n'est pas permise ici : sélectionne le texte, puis copie-le.</p>
        <textarea ref={ref} className="jr-copy-text" readOnly value={text} rows={14} aria-label={title} />
        <div className="jr-copy-actions">
          <button type="button" className="jr-btn jr-btn--primary jr-btn--sm" onClick={onClose}>Fermer</button>
        </div>
      </div>
    </div>
  );
}

// ─── Panel ───────────────────────────────────────────────
function PanelJobsRadar({ data, onNavigate }) {
  const jobs = window.JOBS_DATA || null;
  const scan = (jobs && jobs.scan) || {};

  // État local : miroir de window.JOBS_DATA.offers, gestes appliqués en optimiste.
  const [offers, setOffers] = useStateJr(() => ((jobs && jobs.offers) || []).slice());
  const [prevVisit] = useStateJr(() => jrOpenVisit(Date.now()));
  const [toast, setToast] = useStateJr(null);
  const [openMenu, setOpenMenu] = useStateJr(null);
  const [notesEditing, setNotesEditing] = useStateJr(null);
  const [followupOpen, setFollowupOpen] = useStateJr(null);
  const [manualCopy, setManualCopy] = useStateJr(null);
  const [refreshing, setRefreshing] = useStateJr(false);
  const [showAllDecide, setShowAllDecide] = useStateJr(false);
  const toastTimer = useRefJr(null);

  // Filtre issu du bloc « Ce que le marché te reproche ». Volontairement NON
  // persisté : c'est une exploration ponctuelle. Il montre ses offres quel que
  // soit leur statut SANS toucher au filtre « Statut » mémorisé.
  const [gapFilter, setGapFilter] = useStateJr(null);   // { axe, ids: Set }

  useEffectJr(() => () => { if (toastTimer.current) clearTimeout(toastTimer.current); }, []);

  const showToast = (message, tone, action, ms) => {
    if (toastTimer.current) clearTimeout(toastTimer.current);
    setToast({ message, tone: tone || "ok", action: action || null });
    toastTimer.current = setTimeout(() => setToast(null), ms || (action ? 5000 : 2600));
  };

  // ─── Miroir local + global d'un ou plusieurs patchs ───
  const mirrorList = (list) => {
    setOffers((prev) => JRV.applyPatchList(prev, list));
    try {
      if (window.JOBS_DATA && Array.isArray(window.JOBS_DATA.offers)) {
        window.JOBS_DATA.offers = JRV.applyPatchList(window.JOBS_DATA.offers, list);
      }
    } catch {}
  };
  const mirrorPatch = (id, patch) => mirrorList([{ id, patch }]);
  const nowIso = () => new Date().toISOString();
  const findOffer = (id) => offers.find((o) => o.id === id) || null;

  // ─── Gestes : optimiste, écriture, puis événement + « Annuler » ───
  // Échec : l'inverse est réappliqué et aucun événement ne part (ADR-52).
  const undoGesture = (id, patch, inverse, gesture) => {
    mirrorPatch(id, inverse);
    setToast(null);
    jrPatchJob(id, inverse)
      .then(() => {
        jrTrack("jobs_action", { action: "undo", job_id: String(id).slice(0, 64), value: gesture });
        showToast("Geste annulé", "ok");
      })
      .catch(() => {
        mirrorPatch(id, patch);
        showToast("Annulation impossible : le geste reste enregistré", "error");
      });
  };
  const runGesture = (offer, patch, { label, gesture, emit }) => {
    if (!offer) return;
    const inverse = JRV.inversePatch(offer, patch);
    mirrorPatch(offer.id, patch);
    setOpenMenu(null);
    jrPatchJob(offer.id, patch)
      .then(() => {
        try { if (emit) emit(); } catch {}
        showToast(label, "ok", { label: "Annuler", onClick: () => undoGesture(offer.id, patch, inverse, gesture) });
      })
      .catch(() => {
        mirrorPatch(offer.id, inverse);
        showToast("Écriture impossible : geste annulé", "error");
      });
  };
  // Geste groupé : une requête, un toast « Annuler » plus long.
  const undoBulk = (forward, backward, gesture) => {
    mirrorList(backward);
    setToast(null);
    const groups = {};
    backward.forEach((x) => {
      const k = JSON.stringify(x.patch);
      (groups[k] = groups[k] || { patch: x.patch, ids: [] }).ids.push(x.id);
    });
    Promise.all(Object.values(groups).map((g) => jrPatchJobs(g.ids, g.patch)))
      .then(() => {
        jrTrack("jobs_action", { action: "undo", job_id: "", value: gesture });
        showToast("Geste annulé", "ok");
      })
      .catch(() => {
        mirrorList(forward);
        showToast("Annulation impossible : le geste reste enregistré", "error");
      });
  };
  const runBulk = (list, patch, { label, gesture, emit }) => {
    const targets = (list || []).filter(Boolean);
    if (!targets.length) return;
    const forward = targets.map((o) => ({ id: o.id, patch }));
    const backward = targets.map((o) => ({ id: o.id, patch: JRV.inversePatch(o, patch) }));
    mirrorList(forward);
    jrPatchJobs(targets.map((o) => o.id), patch)
      .then(() => {
        try { if (emit) emit(targets.length); } catch {}
        showToast(label(targets.length), "ok", { label: "Annuler", onClick: () => undoBulk(forward, backward, gesture) }, 8000);
      })
      .catch(() => {
        mirrorList(backward);
        showToast("Écriture impossible : rien n'a changé", "error");
      });
  };

  // Lire ≠ postuler : ouvre l'annonce (http ou https seulement), n'écrit rien en base.
  const readOffer = (offer, zone) => {
    const url = offer && JRV.safeUrl(offer.url);
    if (!url) return;
    try { window.open(url, "_blank", "noopener,noreferrer"); } catch {}
    jrTrack("jobs_action", { action: "open", job_id: jrJobKey(offer), value: zone || "list" });
  };
  const markApplied = (offer) => runGesture(offer, JRV.patchApplied(nowIso()), {
    label: "Candidature enregistrée", gesture: "applied",
    emit: () => jrTrack("jobs_action", { action: "status", job_id: jrJobKey(offer), value: "applied" }),
  });
  const notForMe = (offer, code, free) => {
    const patch = JRV.patchNotForMe(code, free, nowIso());
    runGesture(offer, patch, {
      label: code ? `Écartée · ${code}` : "Écartée", gesture: "not_for_me",
      emit: () => jrTrack("jobs_feedback", {
        verdict: "down",
        reason: String(patch.user_verdict_reason ?? "").slice(0, 64),
        job_id: jrJobKey(offer),
        score_at_vote: offer.score_total,
      }),
    });
  };
  const deadLink = (offer) => runGesture(offer, JRV.patchDeadLink(nowIso()), {
    label: "Offre clôturée · lien mort", gesture: "dead_link",
    emit: () => jrTrack("jobs_action", { action: "close", job_id: jrJobKey(offer), value: "dead_link" }),
  });
  // Issues de candidature : re-cliquer l'issue active la retire (retour à applied).
  const setOutcome = (offer, outcome) => {
    const patch = JRV.patchOutcome(offer, outcome);
    const found = JRV.OUTCOMES.find((x) => x.status === patch.status);
    runGesture(offer, patch, {
      label: found ? `Issue enregistrée · ${found.label}` : "Issue retirée",
      gesture: "outcome",
      emit: () => jrTrack("jobs_action", { action: "status", job_id: jrJobKey(offer), value: patch.status }),
    });
  };
  // Corrige un « applied » qui n'était qu'une lecture (avant ADR-52).
  const notApplied = (offer) => runGesture(offer, JRV.patchNotApplied(), {
    label: "Retirée de tes candidatures", gesture: "not_applied",
    emit: () => jrTrack("jobs_action", { action: "not_applied", job_id: jrJobKey(offer), value: "" }),
  });
  // Relance : enregistrée seulement quand la personne dit l'avoir faite.
  const followupDone = (offer) => {
    if (!offer || offer.status !== "applied") return;
    const patch = JRV.patchFollowup(offer, nowIso());
    setFollowupOpen(null);
    runGesture(offer, patch, {
      label: "Relance enregistrée", gesture: "followup",
      emit: () => jrTrack("jobs_action", { action: "followup", job_id: jrJobKey(offer), value: String(patch.followup_count) }),
    });
  };
  const copyFollowup = (offer, text) => {
    jrCopy(text)
      .then(() => showToast("Message copié", "ok"))
      .catch(() => setManualCopy({ title: "Message de relance", text }));
    jrTrack("jobs_action", { action: "followup_copy", job_id: jrJobKey(offer), value: "" });
  };
  const bulkGhost = (list) => runBulk(list, JRV.patchGhosted(), {
    label: (n) => `${n} candidature${jrS(n)} classée${jrS(n)} sans réponse`, gesture: "bulk_ghosted",
    emit: (n) => jrTrack("jobs_action", { action: "bulk_ghosted", job_id: "", value: String(n) }),
  });
  const bulkDismiss = (list) => runBulk(list, JRV.patchDismiss(), {
    label: (n) => `${n} offre${jrS(n)} écartée${jrS(n)} sans avis`, gesture: "bulk_dismiss",
    emit: (n) => jrTrack("jobs_action", { action: "bulk_dismiss", job_id: "", value: String(n) }),
  });
  const startEditNotes = (id) => { setNotesEditing(id); setOpenMenu(null); };
  const cancelEditNotes = () => setNotesEditing(null);
  const saveNotes = (id, notes) => {
    const offer = findOffer(id);
    setNotesEditing(null);
    if (!offer || (offer.user_notes || "") === notes) return;
    runGesture(offer, { user_notes: notes }, {
      label: "Notes enregistrées", gesture: "notes",
      emit: () => jrTrack("jobs_action", { action: "user_notes", job_id: jrJobKey(offer), value: "" }),
    });
  };
  // Clôture manuelle : le front écrit closed_at, réversible par « Rouvrir ».
  const closeJob = (offer) => runGesture(offer, { closed_at: nowIso() }, {
    label: "Offre clôturée", gesture: "close",
    emit: () => jrTrack("jobs_action", { action: "close", job_id: jrJobKey(offer), value: "" }),
  });
  const reopenJob = (offer) => runGesture(offer, { closed_at: null }, {
    label: "Offre rouverte", gesture: "reopen",
    emit: () => jrTrack("jobs_action", { action: "reopen", job_id: jrJobKey(offer), value: "" }),
  });

  // « Préparer avec Claude » : dossier copié, rien n'est envoyé à un service.
  const prepOffer = (offer, zone) => {
    if (!offer) return;
    const text = JRV.prepDossier(offer, { offers, verdicts: (jobs && jobs.verdicts) || [], nowMs: Date.now() });
    const done = (method) => jrTrack("jobs_prep_copied", { job_id: jrJobKey(offer), zone: zone || "list", chars: text.length, method });
    jrCopy(text)
      .then((method) => {
        showToast(`Dossier copié (${jrInt(text.length)} caractères) : colle-le dans Claude`, "ok", null, 4200);
        done(method);
      })
      .catch(() => {
        setManualCopy({ title: `Dossier : ${offer.title || "offre"}`, text });
        done("manual");
      });
  };

  // Relit la base à la demande (remplace l'abonnement temps réel, dont la
  // publication Supabase n'a jamais contenu aucune table).
  const refresh = () => {
    const dl = window.cockpitDataLoader;
    if (!dl || typeof dl.loadPanel !== "function" || refreshing) return;
    setRefreshing(true);
    try {
      if (typeof dl.invalidateCache === "function") { dl.invalidateCache("jobs_"); dl.invalidateCache("market_skill_gap"); }
    } catch {}
    dl.loadPanel("jobs")
      .then(() => {
        const fresh = window.JOBS_DATA;
        setOffers(((fresh && fresh.offers) || []).slice());
        setGapFilter(null);
        const last = fresh && fresh.scan && fresh.scan.last;
        showToast(last ? `Radar relu · dernier scan ${JRV.scanLongLabel(last.date)}` : "Radar relu", "ok");
      })
      .catch(() => showToast("Lecture impossible : réessaie dans un instant", "error"))
      .then(() => setRefreshing(false));
  };

  const cardHandlers = {
    onRead: readOffer,
    onApplied: markApplied,
    onNotForMe: notForMe,
    onDeadLink: deadLink,
    onPrep: prepOffer,
    onEditNotes: startEditNotes,
    onSaveNotes: saveNotes,
    onCancelNotes: cancelEditNotes,
    onClose: closeJob,
    onReopen: reopenJob,
    openMenu,
    onMenuToggle: setOpenMenu,
    notesEditing,
  };
  const appHandlers = {
    onRead: readOffer,
    onOutcome: setOutcome,
    onNotApplied: notApplied,
    onPrep: prepOffer,
    onEditNotes: startEditNotes,
    onSaveNotes: saveNotes,
    onCancelNotes: cancelEditNotes,
    followupOpen,
    onToggleFollowup: (id) => { setFollowupOpen(id); setOpenMenu(null); },
    onFollowupDone: followupDone,
    onCopyFollowup: copyFollowup,
    notesEditing,
    openMenu,
    onMenuToggle: setOpenMenu,
  };

  // ─── Filtres : hydratés depuis localStorage (sauf la recherche) ───
  const f0 = useMemoJr(() => jrLoadFilters(), []);
  const [scoreFilter, setScoreFilter]   = useStateJr(f0.scoreFilter  ?? "all");    // all | hot | mid | low
  const [catFilter,   setCatFilter]     = useStateJr(f0.catFilter    ?? "all");    // all | famille | autre
  const [remoteFilter,setRemoteFilter]  = useStateJr(f0.remoteFilter ?? "all");    // all | remote
  const [statusFilter,setStatusFilter]  = useStateJr(f0.statusFilter ?? "active"); // active | new | closed | all
  const [freshFilter, setFreshFilter]   = useStateJr(f0.freshFilter  ?? "all");    // all | 24h | 7j
  const [query,       setQuery]         = useStateJr("");                          // non persistée (design §5)
  const [sort,        setSort]          = useStateJr(f0.sort          ?? "score");  // score | recent

  useEffectJr(() => {
    try {
      localStorage.setItem(JR_FILTERS_KEY, JSON.stringify(
        { scoreFilter, catFilter, remoteFilter, statusFilter, freshFilter, sort }));
    } catch {}
  }, [scoreFilter, catFilter, remoteFilter, statusFilter, freshFilter, sort]);

  // Cliquer un axe de l'écart restreint la liste à ses offres, archivées
  // comprises : le statut effectif devient « Tout » tant que le filtre d'écart
  // existe, sans toucher au statut mémorisé.
  const pickGap = async (axe, ids) => {
    setGapFilter({ axe, ids: new Set(ids) });
    // La plupart de ces offres sont archivées et hors de la fenêtre initiale
    // (300 archivées les mieux notées) : chargées à la demande.
    try {
      const added = await window.cockpitDataLoader?.fetchJobsByIds?.(ids);
      if (added) setOffers(((window.JOBS_DATA && window.JOBS_DATA.offers) || []).slice());
    } catch {}
    jrTrack("jobs_action", { action: "skill_gap_filter", job_id: "", value: String(axe).slice(0, 64) });
    try {
      document.querySelector(".jr-list-section")?.scrollIntoView({ behavior: "smooth", block: "start" });
    } catch {}
  };
  const clearGap = () => setGapFilter(null);
  const effStatus = gapFilter ? "all" : statusFilter;

  // Facettes : rôle, lieu, recherche, écart. Elles pilotent « À décider », le
  // rattrapage ET la liste (ADR-52).
  const passesFacets = (o) => {
    if (gapFilter && !gapFilter.ids.has(o.id)) return false;
    if (catFilter !== "all" && JRV.familyKey(o) !== catFilter) return false;
    if (remoteFilter === "remote" && o.is_remote !== true) return false;
    const q = query.trim().toLowerCase();
    if (q) {
      const hay = `${o.title || ""} ${o.company || ""} ${o.pitch || ""}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  };
  const facetsActive = !!gapFilter || catFilter !== "all" || remoteFilter === "remote" || !!query.trim();

  // Liste : facettes + statut + fraîcheur. La bande de score est gérée par section.
  const passesFilters = (o) => {
    if (!passesFacets(o)) return false;
    if (effStatus === "closed") {
      if (!o.closed_at) return false;
    } else {
      if (JRV.isDead(o)) return false;     // masque les clôturées (sauf candidatures)
      if (effStatus === "active") {
        if (!JRV.isUndecided(o)) return false;
      } else if (effStatus !== "all") {
        if (o.status !== effStatus) return false;
      }
    }
    // Fraîcheur = depuis quand l'offre est dans le radar, pas sa date de publication.
    if (freshFilter === "24h" && o.seen_days_ago !== 0) return false;
    if (freshFilter === "7j"  && o.seen_days_ago >= 7) return false;
    return true;
  };

  const nowMs = Date.now();
  const windowDays = JRV.decideWindowDays(prevVisit, nowMs);
  const visitDays = prevVisit ? JRV.calendarDaysSince(prevVisit, nowMs) : null;

  // Compteur d'en-tête GLOBAL (non filtré) : la taille de la zone « À décider ».
  const decideCount = offers.filter((o) => JRV.inDecideWindow(o, windowDays)).length;
  const sinceVisit = prevVisit ? JRV.newSinceVisit(offers, prevVisit, nowMs).length : null;
  const buckets = useMemoJr(() => JRV.applicationBuckets(offers, nowMs), [offers]);
  const distribution = useMemoJr(() => JRV.roleDistribution(offers), [offers]);

  // Zone « À décider » : filtrée par facettes seulement, masquée si la bande
  // de score vise mid ou low.
  const showHero = scoreFilter === "all" || scoreFilter === "hot";
  const heroLeads = showHero
    ? offers.filter((o) => JRV.inDecideWindow(o, windowDays) && passesFacets(o)).sort(JRV.byDecide)
    : [];
  const catchUp = showHero ? JRV.catchUpLeads(offers, windowDays).filter(passesFacets) : [];
  const heroShown = showAllDecide ? heroLeads : heroLeads.slice(0, JR_DECIDE_VISIBLE);

  // Liste dense = set filtré, moins les cartes, moins les candidatures (qui
  // ont leur zone), avec le filtre de bande de score.
  const heroIds = new Set(heroLeads.map((h) => h.id));
  let listOffers = offers.filter((o) => passesFilters(o) && !heroIds.has(o.id) && !JRV.isApplication(o));
  if (scoreFilter !== "all") listOffers = listOffers.filter((o) => jrScoreBand(o.score_total) === scoreFilter);
  if (sort === "score") listOffers.sort((a, b) => b.score_total - a.score_total);
  else if (sort === "recent") listOffers.sort((a, b) => a.seen_days_ago - b.seen_days_ago);

  // Compteurs exacts de ce qui est chargé : toutes les offres non archivées le sont.
  const openCount = offers.filter((o) => o.status !== "archived" && !JRV.isDead(o) && !JRV.isApplication(o)).length;
  const closedCount = offers.filter((o) => o.status !== "archived" && JRV.isDead(o)).length;

  // ─── Barre : compteur filtré + puces des filtres actifs ───
  const filteredCount = heroLeads.length + listOffers.length;
  const activeChips = [];
  if (scoreFilter !== "all")     activeChips.push({ key: "score",  label: `Score : ${JR_SCORE_LABEL[scoreFilter] ?? scoreFilter}`, clear: () => setScoreFilter("all") });
  if (catFilter !== "all")       activeChips.push({ key: "cat",    label: `Rôle : ${JRV.roleLabel(catFilter) ?? catFilter}`,         clear: () => setCatFilter("all") });
  if (remoteFilter === "remote") activeChips.push({ key: "remote", label: "Remote",                                                 clear: () => setRemoteFilter("all") });
  if (statusFilter !== "active") activeChips.push({ key: "status", label: `Statut : ${JR_STATUS_LABEL[statusFilter] ?? statusFilter}`, clear: () => setStatusFilter("active") });
  if (freshFilter !== "all")     activeChips.push({ key: "fresh",  label: `Repérée ${JR_FRESH_LABEL[freshFilter] ?? freshFilter}`, fresh: true, clear: () => setFreshFilter("all") });
  if (gapFilter)                 activeChips.push({ key: "gap",    label: `Écart : ${gapFilter.axe}`,                              clear: clearGap });
  if (query.trim())              activeChips.push({ key: "q",      label: `« ${query.trim()} »`,                                     clear: () => setQuery("") });
  const resetAllFilters = () => {
    setScoreFilter("all"); setCatFilter("all"); setRemoteFilter("all");
    setStatusFilter("active"); setFreshFilter("all"); setQuery(""); setGapFilter(null);
  };

  // ─── En-tête : le dernier scan réel ───
  const last = scan.last || null;
  const health = JRV.scanHealth(last && last.date, nowMs);
  const lastLabel = last ? JRV.scanLongLabel(last.date) : null;
  const counts = last ? [
    last.raw != null ? `${jrInt(last.raw)} offres lues` : null,
    last.retained != null ? `${jrInt(last.retained)} retenues` : null,
    last.hot != null ? `${jrInt(last.hot)} hot lead${jrS(last.hot)}` : null,
  ].filter(Boolean) : [];
  const scanLine = last
    ? `Dernier scan ${lastLabel} : ${counts.length ? counts.join(", ") : "compteurs absents"}.`
    : "Aucun scan enregistré pour l'instant.";
  const nextRel = health.next ? JRV.relativeScanDay(health.next, nowMs) : null;
  const nextLine = nextRel
    ? (nextRel === "aujourd'hui" ? "Prochain scan attendu ce matin" : nextRel === "demain" ? "Prochain scan demain matin" : `Prochain scan le ${nextRel} au matin`)
    : null;
  const healthLine = health.late
    ? `Scan en retard : ${last ? `rien depuis le ${lastLabel}` : "aucun scan reçu"}, un scan était attendu le ${JRV.scanLongLabel(health.expected)}.`
    : [nextLine, last && last.quota != null ? `quota de recherche restant : ${jrInt(last.quota)} requêtes` : null].filter(Boolean).join(" · ") + ".";

  const header = (
    <header className="jr-header">
      <div className="jr-header-top">
        <div className="jr-kicker">Jobs Radar</div>
        {offers.length > 0 && (
          <div className="jr-header-stats">
            <span><strong>{decideCount}</strong> à décider</span>
            <span className="jr-sep">·</span>
            <span><strong>{buckets.counts.inProgress}</strong> candidature{jrS(buckets.counts.inProgress)} en cours</span>
            <span className="jr-sep">·</span>
            <span><strong>{openCount}</strong> offre{jrS(openCount)} ouverte{jrS(openCount)}</span>
            {closedCount > 0 && (<>
              <span className="jr-sep">·</span>
              <span><strong>{closedCount}</strong> clôturée{jrS(closedCount)} masquée{jrS(closedCount)}</span>
            </>)}
          </div>
        )}
      </div>
      <div className="jr-title-row">
        <h1 className="jr-title">
          <span className="jr-title-main">Scan du radar</span>
          <span className="jr-title-sub">{scanLine}</span>
        </h1>
        <button type="button" className="jr-btn jr-btn--ghost jr-btn--sm jr-refresh" onClick={refresh}
          disabled={refreshing} aria-busy={refreshing} title="Relire les offres et le dernier scan">
          {refreshing ? "Lecture…" : "Rafraîchir"}
        </button>
      </div>
      <p className={`jr-health${health.late ? " is-late" : ""}`}>{healthLine}</p>
    </header>
  );

  // Table réellement vide : un état à part, pas un écran blanc.
  if (!offers.length) {
    return (
      <div className="panel panel-jobs-radar">
        {header}
        <div className="jr-empty">
          <div className="jr-empty-icon"><Icon name="search" size={28} stroke={1.5} /></div>
          <div className="jr-empty-title">Le radar n'a encore rien ramené</div>
          <div className="jr-empty-sub">Les offres arrivent après chaque scan, le lundi, le mercredi et le vendredi matin.</div>
        </div>
        {toast && <JrToast message={toast.message} tone={toast.tone} action={toast.action} />}
      </div>
    );
  }

  const visitWord = visitDays === 0 ? "plus tôt aujourd'hui" : visitDays === 1 ? "hier" : JRV.visitLabel(prevVisit);

  return (
    <div className="panel panel-jobs-radar">
      {header}

      {/* ─── RATTRAPAGE ─── */}
      <JrCatchUp
        leads={catchUp}
        renderCard={(o, i) => <JrHotLeadCard key={o.id} offer={o} rank={i} zone="catchup" {...cardHandlers} />}
        onBulkDismiss={bulkDismiss}
      />

      {/* ─── FILTRES (barre collante) ─── */}
      <JrFilterBar
        decideCount={decideCount} filteredCount={filteredCount}
        activeChips={activeChips} resetAllFilters={resetAllFilters}
        scoreFilter={scoreFilter} setScoreFilter={setScoreFilter}
        catFilter={catFilter} setCatFilter={setCatFilter}
        remoteFilter={remoteFilter} setRemoteFilter={setRemoteFilter}
        statusFilter={statusFilter} setStatusFilter={setStatusFilter}
        freshFilter={freshFilter} setFreshFilter={setFreshFilter}
        query={query} setQuery={setQuery}
        sort={sort} setSort={setSort}
      />

      {/* ─── ZONE 1 : À DÉCIDER ─── */}
      {showHero && (
        <section className="jr-hot-section">
          <div className="jr-section-head">
            <div className="jr-section-kicker jr-section-kicker--hero">
              <span className="jr-hot-marker" />
              {windowDays > JRV.DECIDE_WINDOW_DAYS ? `À décider · ${windowDays} derniers jours, depuis ta dernière visite` : "À décider · 7 derniers jours"}
            </div>
            <h2 className="jr-section-title">
              {heroLeads.length === 0
                ? "Rien à décider"
                : heroLeads.length === 1
                  ? "1 offre qui mérite ton attention"
                  : `${heroLeads.length} offres qui méritent ton attention`}
            </h2>
            {prevVisit && (
              <p className="jr-since">
                Depuis ta dernière visite ({visitWord}) :{" "}
                {sinceVisit ? <strong>{sinceVisit} nouvelle{jrS(sinceVisit)} offre{jrS(sinceVisit)} à décider</strong> : "aucune nouvelle offre à décider"}.
              </p>
            )}
          </div>
          {heroLeads.length === 0 ? (
            <p className="jr-decide-empty">
              {facetsActive ? "Rien à décider avec ces filtres." : `Rien de nouveau à trier sur les ${windowDays} derniers jours.`}
            </p>
          ) : (<>
            <div className="jr-hot-grid">
              {heroShown.map((o, i) => <JrHotLeadCard key={o.id} offer={o} rank={i} zone="decide" {...cardHandlers} />)}
            </div>
            {heroLeads.length > heroShown.length && (
              <button type="button" className="jr-btn jr-btn--ghost jr-more" onClick={() => setShowAllDecide(true)}>
                Afficher les {heroLeads.length - heroShown.length} suivante{jrS(heroLeads.length - heroShown.length)}
              </button>
            )}
          </>)}
        </section>
      )}

      {/* ─── ZONE 2 : TES CANDIDATURES ─── */}
      <JrApplications buckets={buckets} handlers={appHandlers} nowMs={nowMs} onBulkGhost={bulkGhost} />

      {/* ─── LE RESTE DU SCAN ─── */}
      <section className="jr-list-section">
        <div className="jr-section-head">
          <div className="jr-section-kicker">Le reste du scan</div>
          <h2 className="jr-section-title">
            {listOffers.length} offre{jrS(listOffers.length)} à trier
          </h2>
        </div>

        {listOffers.length === 0 ? (
          <div className="jr-empty">
            <div className="jr-empty-icon"><Icon name="search" size={28} stroke={1.5} /></div>
            <div className="jr-empty-title">Aucune offre avec ces filtres</div>
            <div className="jr-empty-sub">Relâche un critère, ou attends le prochain scan.</div>
          </div>
        ) : (
          <div className="jr-list">
            {listOffers.map((o) => <JrOfferRow key={o.id} offer={o} {...cardHandlers} />)}
          </div>
        )}
      </section>

      {/* ─── INSTRUMENTS ─── */}
      <div className="jr-instruments">
        <JrScanBlock recent={scan.recent} distribution={distribution} />
        <JrSkillGap
          rows={jobs && jobs.skillGap}
          activeAxe={gapFilter ? gapFilter.axe : null}
          onPick={pickGap}
          onClear={clearGap}
        />
        <JrCalibrage />
        <JrCampaign onOpen={() => jrTrack("jobs_action", { action: "campaign_open", job_id: "", value: "" })} />
      </div>

      {manualCopy && <JrCopyDialog title={manualCopy.title} text={manualCopy.text} onClose={() => setManualCopy(null)} />}
      {toast && <JrToast message={toast.message} tone={toast.tone} action={toast.action} />}
    </div>
  );
}

// ─── Groupe de boutons segmentés ──────────────────────────
function JrFilterGroup({ value, onChange, options, label }) {
  return (
    <div className="jr-filter-group" role="group" aria-label={label}>
      {options.map((o) => (
        <button
          key={o.id}
          type="button"
          className={`jr-filter-btn ${value === o.id ? "is-active" : ""}`}
          aria-pressed={value === o.id}
          onClick={() => onChange(o.id)}
        >{o.label}</button>
      ))}
    </div>
  );
}

function JrFilterBar({
  decideCount, filteredCount, activeChips, resetAllFilters,
  scoreFilter, setScoreFilter, catFilter, setCatFilter,
  remoteFilter, setRemoteFilter, statusFilter, setStatusFilter,
  freshFilter, setFreshFilter, query, setQuery, sort, setSort,
}) {
  const [expanded, setExpanded] = useStateJr(false);
  return (
    <div className="jr-filterbar">
      <div className="jr-filterbar-row">
        <span className="jr-fb-hot" title="Offres à décider, non filtré">🔥 {decideCount} à décider</span>
        <div className="jr-fb-chips">
          {activeChips.length === 0
            ? <span className="jr-fb-empty">Aucun filtre actif</span>
            : activeChips.map((c) => (
                <span key={c.key} className={"jr-chip" + (c.fresh ? " jr-chip--fresh" : "")}>
                  {c.label}
                  <button type="button" className="jr-chip-x" onClick={c.clear} aria-label={`Retirer le filtre ${c.label}`}>×</button>
                </span>
              ))}
        </div>
        <span className="jr-fb-count">{filteredCount} offre{jrS(filteredCount)}</span>
        <button
          type="button"
          className={"jr-fb-toggle" + (expanded ? " is-open" : "")}
          onClick={() => setExpanded((v) => !v)}
          aria-expanded={expanded}
          aria-controls="jr-filterbar-panel"
        >Filtres {expanded ? "▴" : "▾"}</button>
      </div>
      <div id="jr-filterbar-panel" className={"jr-filterbar-panel" + (expanded ? " is-open" : "")} hidden={!expanded}>
        <div className="jr-filterbar-panel-inner">
          <div className="jr-fb-line">
            <div className="jr-search">
              <Icon name="search" size={14} stroke={2} />
              <input
                className="jr-search-input"
                placeholder="Titre, boîte, pitch…"
                aria-label="Rechercher une offre"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
            </div>
            {activeChips.length > 0 && (
              <button type="button" className="jr-fb-reset" onClick={resetAllFilters}>Tout réinitialiser</button>
            )}
          </div>
          <div className="jr-fb-line">
            <span className="jr-fb-label">Score</span>
            <JrFilterGroup label="Score" value={scoreFilter} onChange={setScoreFilter} options={[
              { id: "all", label: "Tous scores" }, { id: "hot", label: "Hot (≥7)" },
              { id: "mid", label: "Mid (5-7)" }, { id: "low", label: "Low (<5)" },
            ]} />
          </div>
          <div className="jr-fb-line">
            <span className="jr-fb-label">Rôle</span>
            <JrFilterGroup label="Rôle" value={catFilter} onChange={setCatFilter} options={[
              { id: "all", label: "Tous rôles" },
              ...JRV.ROLE_FAMILIES.map((f) => ({ id: f.id, label: f.label })),
            ]} />
          </div>
          <div className="jr-fb-line">
            <span className="jr-fb-label">Lieu</span>
            <JrFilterGroup label="Lieu" value={remoteFilter} onChange={setRemoteFilter} options={[
              { id: "all", label: "Tous lieux" }, { id: "remote", label: "Remote" },
            ]} />
            <span className="jr-fb-label jr-fb-label--gap">Repérée</span>
            <JrFilterGroup label="Fraîcheur" value={freshFilter} onChange={setFreshFilter} options={[
              { id: "all", label: "Tout" }, { id: "24h", label: "< 24h" }, { id: "7j", label: "< 7j" },
            ]} />
          </div>
          <div className="jr-fb-line">
            <span className="jr-fb-label">Statut</span>
            <JrFilterGroup label="Statut" value={statusFilter} onChange={setStatusFilter} options={[
              { id: "active", label: "Actives" }, { id: "new", label: "Nouvelles" },
              { id: "closed", label: "Clôturées" }, { id: "all", label: "Tout" },
            ]} />
          </div>
          <div className="jr-fb-line">
            <span className="jr-fb-label">Tri</span>
            <JrFilterGroup label="Tri" value={sort} onChange={setSort} options={[
              { id: "score", label: "Score" }, { id: "recent", label: "Récence" },
            ]} />
          </div>
        </div>
      </div>
    </div>
  );
}

window.PanelJobsRadar = PanelJobsRadar;
