// ═══════════════════════════════════════════════════════════════
// PANEL CARNET D'IDÉES : l'incubateur
// ─────────────────────────────────────────────
// Hero → barre de capture → suggestions → idée phare → vues :
//   · Pipeline : kanban 5 colonnes par maturité
//   · Galerie  : mur de post-its
// Toute écriture réussie invalide le cache du loader : revenir sur l'onglet
// relit la base au lieu de ressusciter la liste d'avant l'écriture.
// ═══════════════════════════════════════════════════════════════

const { useState: useStateId, useMemo: useMemoId, useEffect: useEffectId } = React;

const IDEA_STAGE_LABEL = {
  seed: "Graine",
  incubating: "Incubation",
  maturing: "Maturation",
  ready_to_promote: "Prête",
  parked: "Parquée",
  archived: "Archivée",
};

function idStoreGet(key, fallback) {
  try { const v = localStorage.getItem(key); return v == null ? fallback : v; } catch { return fallback; }
}
function idStoreSet(key, value) {
  try { localStorage.setItem(key, value); } catch {}
}
function idPlural(n, one, many) { return n > 1 ? many : one; }

// Libellé libre normalisé : minuscules, sans accents ni caractères spéciaux.
function normalizeLabel(s) {
  return String(s || "")
    .toLowerCase()
    .normalize("NFD").replace(/[̀-ͯ]/g, "")
    .replace(/^#+/, "")
    .replace(/[^a-z0-9_-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 32);
}

// "Lance un LoRA #jarvis #apprentissage" -> { title: "Lance un LoRA", labels: ["jarvis","apprentissage"] }
function parseHashtags(text) {
  const raw = String(text || "");
  const labels = [];
  const cleaned = raw.replace(/#([a-zA-ZÀ-ÿ0-9_-]{2,32})/g, (_m, tag) => {
    const norm = normalizeLabel(tag);
    if (norm && !labels.includes(norm)) labels.push(norm);
    return "";
  }).replace(/\s+/g, " ").trim();
  return { title: cleaned, labels };
}

// Teinte stable dérivée du libellé (même libellé, même couleur partout).
function labelTint(label) {
  let h = 0;
  const s = String(label || "");
  for (let i = 0; i < s.length; i++) h = ((h << 5) - h + s.charCodeAt(i)) | 0;
  return Math.abs(h) % 360;
}

function IdLabelChip({ label, active, onClick, onRemove }) {
  const hue = labelTint(label);
  const style = {
    "--lab-h": hue,
    background: `hsl(${hue} 20% var(--lab-bg-l, 92%) / 0.35)`,
    borderColor: `hsl(${hue} 30% 65% / 0.4)`,
  };
  const inner = (
    <>
      <span className="id-lab-chip-dot" style={{ background: `hsl(${hue} 55% 50%)` }} />
      <span>{label}</span>
    </>
  );
  if (onClick) {
    return (
      <button type="button" className={`id-lab-chip ${active ? "is-active" : ""}`} style={style} onClick={onClick} aria-pressed={!!active}>
        {inner}
      </button>
    );
  }
  return (
    <span className={`id-lab-chip ${active ? "is-active" : ""}`} style={style}>
      {inner}
      {onRemove && (
        <button
          type="button"
          className="id-lab-chip-x"
          onClick={(e) => { e.stopPropagation(); onRemove(); }}
          aria-label={`Retirer ${label}`}
        >×</button>
      )}
    </span>
  );
}

// Jours écoulés depuis une date
function daysSince(iso) {
  if (!iso) return 0;
  const captured = new Date(iso);
  if (isNaN(captured.getTime())) return 0;
  return Math.max(0, Math.floor((Date.now() - captured.getTime()) / (24 * 3600 * 1000)));
}
function ageLabel(iso) {
  if (!iso) return "date inconnue";
  const d = daysSince(iso);
  if (d < 2) return "aujourd'hui";
  if (d < 8) return `${d} j`;
  if (d < 60) return `${Math.round(d / 7)} sem.`;
  return `${Math.round(d / 30)} mois`;
}

// Pastille d'un signal lié à l'idée : sa tendance de la semaine, et un clic
// qui ouvre ce signal précis dans l'onglet Signaux.
function IdSignalChip({ name, onClick }) {
  const sig = (window.SIGNALS_DATA?.signals || []).find(s => s.name === name);
  const trend = sig?.trend || "stable";
  return (
    <button type="button" className="id-sig-chip" onClick={() => onClick && onClick(name)} title={`Ouvrir le signal « ${name} »`}>
      <span className={`id-sig-chip-dot id-sig-chip-dot--${trend}`} />
      <span>{name}</span>
    </button>
  );
}

// Barres d'impact / effort : affichées seulement quand une donnée existe.
// Aucune valeur par défaut : un 3/5 inventé ne mesure rien.
function IdeaScores({ idea, className }) {
  const scores = [
    { k: "impact", label: "Impact", val: idea.impact },
    { k: "effort", label: "Effort", val: idea.effort, reverse: true },
  ].filter(s => Number.isFinite(s.val) && s.val > 0);
  if (!scores.length) return null;
  return (
    <div className={className || "id-flagship-scores"}>
      {scores.map(s => (
        <div key={s.k} className="id-flagship-score">
          <span className="id-flagship-score-label">{s.label}</span>
          <span className="id-flagship-score-bar">
            <span className={`id-flagship-score-fill ${s.reverse ? "id-flagship-score-fill--effort" : ""}`}
                  style={{ width: `${(s.val / 5) * 100}%` }} />
          </span>
          <span className="id-flagship-score-val">{s.val}/5</span>
        </div>
      ))}
    </div>
  );
}

// ─── Idée phare : celle qui attend une décision ──────────
function FlagshipIdea({ idea, onOpenSignal, onDig, onArchive, pending }) {
  const isPending = pending && pending[idea.id];
  return (
    <article className="id-flagship">
      <div className="id-flagship-main">
        <div className="id-flagship-kicker">{idea.kicker} · L'idée qui attend</div>
        <h2 className="id-flagship-title">{idea.title}</h2>
        {idea.one_liner && <p className="id-flagship-oneliner">« {idea.one_liner} »</p>}
        {idea.body && idea.body !== idea.one_liner && <p className="id-flagship-body">{idea.body}</p>}
        <div className="id-flagship-actions">
          <button type="button" className="btn btn--ghost" onClick={() => onDig && onDig(idea)} disabled={isPending}>
            <Icon name="file_text" size={14} stroke={1.75} /> Modifier
          </button>
          {idea.status !== "parked" && (
            <button type="button" className="btn btn--ghost" onClick={() => onArchive && onArchive(idea.id)} disabled={isPending}>
              <Icon name="archive" size={14} stroke={1.75} /> Parquer
            </button>
          )}
        </div>
      </div>

      <div className="id-flagship-side">
        <div className="id-flagship-age">
          <div className="id-flagship-age-label">Captée il y a</div>
          <div className="id-flagship-age-val">{ageLabel(idea.captured_at)}</div>
          <div className="id-flagship-age-sub">dernière modification : {ageLabel(idea.last_touched)}</div>
        </div>

        <IdeaScores idea={idea} />

        {(idea.signals || []).length > 0 && (
          <div className="id-flagship-signals">
            <div className="id-flagship-signals-label">Signaux liés</div>
            <div>
              {idea.signals.map(s => (
                <IdSignalChip key={s} name={s} onClick={onOpenSignal} />
              ))}
            </div>
          </div>
        )}
      </div>
    </article>
  );
}

// Carte cliquable au clavier comme à la souris.
function cardKeys(onOpen) {
  return (e) => {
    if (e.target !== e.currentTarget) return;
    if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onOpen(); }
  };
}

// ─── Pipeline (5 colonnes par maturité) ──────────────────
// Glisser-déposer HTML5 natif : sur écran tactile, le déplacement passe par
// le menu « Déplacer vers » de la fiche.
function PipelineView({ ideas, stages, categories, onOpen, onMoveStatus, pending }) {
  const catLabel = (id) => ((categories || []).find(c => c.id === id) || {}).label || id;
  const [dragId, setDragId] = React.useState(null);
  const [hoverCol, setHoverCol] = React.useState(null);

  const byStage = {};
  stages.forEach(st => { byStage[st.id] = []; });
  ideas.forEach(i => { if (byStage[i.status]) byStage[i.status].push(i); });
  Object.values(byStage).forEach(arr => arr.sort((a, b) => new Date(b.last_touched) - new Date(a.last_touched)));

  const onDragStart = (e, id) => {
    setDragId(id);
    try { e.dataTransfer.setData("text/plain", id); e.dataTransfer.effectAllowed = "move"; } catch {}
  };
  const onDragEnd = () => { setDragId(null); setHoverCol(null); };
  const onColDragOver = (e, stId) => {
    e.preventDefault();
    try { e.dataTransfer.dropEffect = "move"; } catch {}
    if (hoverCol !== stId) setHoverCol(stId);
  };
  const onColDragLeave = (e, stId) => {
    if (!e.currentTarget.contains(e.relatedTarget)) {
      if (hoverCol === stId) setHoverCol(null);
    }
  };
  const onColDrop = (e, stId) => {
    e.preventDefault();
    const id = (() => { try { return e.dataTransfer.getData("text/plain"); } catch { return dragId; } })() || dragId;
    setDragId(null); setHoverCol(null);
    if (!id) return;
    const idea = ideas.find(i => i.id === id);
    if (!idea || idea.status === stId) return;
    onMoveStatus && onMoveStatus(id, stId);
  };

  return (
    <div className="id-pipe">
      {stages.map(st => {
        const isHover = hoverCol === st.id;
        return (
          <div
            key={st.id}
            className={`id-pipe-col id-pipe-col--${st.id} ${isHover ? "id-pipe-col--drophover" : ""}`}
            onDragOver={(e) => onColDragOver(e, st.id)}
            onDragLeave={(e) => onColDragLeave(e, st.id)}
            onDrop={(e) => onColDrop(e, st.id)}
          >
            <div className="id-pipe-col-head">
              <div className="id-pipe-col-title">
                <span>{st.label}</span>
                <span className="id-pipe-col-count">{byStage[st.id].length}</span>
              </div>
              <div className="id-pipe-col-sub">{st.sub}</div>
            </div>
            {byStage[st.id].map(i => {
              const isPending = pending && pending[i.id];
              const isDragging = dragId === i.id;
              return (
                <article key={i.id}
                  className={`id-pipe-card ${i.status === "ready_to_promote" ? "id-pipe-card--ready" : ""} ${i.status === "parked" ? "id-pipe-card--parked" : ""} ${isDragging ? "id-pipe-card--dragging" : ""} ${isPending ? "id-pipe-card--pending" : ""}`}
                  draggable={!isPending}
                  onDragStart={(e) => onDragStart(e, i.id)}
                  onDragEnd={onDragEnd}
                  onClick={() => onOpen(i.id)}
                  onKeyDown={cardKeys(() => onOpen(i.id))}
                  role="button"
                  tabIndex={0}
                  aria-label={`${i.title}, ${st.label}`}>
                  <div className="id-pipe-card-kicker">
                    <span className="id-pipe-card-cat" data-cat={i.category} />
                    <span>{catLabel(i.category)}</span>
                  </div>
                  <h4 className="id-pipe-card-title">{i.title}</h4>
                  {(i.labels && i.labels.length > 0) && (
                    <div className="id-pipe-card-labels">
                      {i.labels.slice(0, 3).map(l => <IdLabelChip key={l} label={l} />)}
                      {i.labels.length > 3 && <span className="id-pipe-card-labels-more">+{i.labels.length - 3}</span>}
                    </div>
                  )}
                  <div className="id-pipe-card-meta">
                    <span className="id-pipe-card-age">captée · {ageLabel(i.captured_at)}</span>
                  </div>
                </article>
              );
            })}
            {byStage[st.id].length === 0 && (
              <div className="id-pipe-col-empty">
                {isHover ? "→ déposer ici" : "vide"}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

// ─── Galerie (mur de post-its) ───────────────────────────
function GalleryView({ ideas, onOpen }) {
  const sorted = [...ideas].sort((a, b) => {
    const ra = a.status === "ready_to_promote" ? 0 : 1;
    const rb = b.status === "ready_to_promote" ? 0 : 1;
    if (ra !== rb) return ra - rb;
    return new Date(b.last_touched) - new Date(a.last_touched);
  });
  return (
    <div className="id-gallery">
      {sorted.map(i => {
        const cls = [
          "id-note",
          i.status === "ready_to_promote" && "id-note--ready",
          i.status === "parked" && "id-note--parked",
        ].filter(Boolean).join(" ");
        return (
          <article key={i.id} className={cls} data-cat={i.category}
            onClick={() => onOpen(i.id)}
            onKeyDown={cardKeys(() => onOpen(i.id))}
            role="button" tabIndex={0} aria-label={i.title}>
            <div className="id-note-kicker">{i.kicker}</div>
            <h3 className="id-note-title">{i.title}</h3>
            {i.one_liner && <p className="id-note-oneliner">{i.one_liner}</p>}
            {(i.labels && i.labels.length > 0) && (
              <div className="id-note-labels">
                {i.labels.slice(0, 4).map(l => <IdLabelChip key={l} label={l} />)}
              </div>
            )}
            <div className="id-note-foot">
              <span className={`id-note-stage ${i.status === "ready_to_promote" ? "id-note-stage--ready" : ""} ${i.status === "parked" ? "id-note-stage--parked" : ""}`}>
                {IDEA_STAGE_LABEL[i.status] || i.status}
              </span>
              <span>{ageLabel(i.captured_at)}</span>
            </div>
          </article>
        );
      })}
    </div>
  );
}

// ─── Suggestions depuis les signaux de la semaine ────────
function SuggestionsSection({ allIdeas, onAccept, onDismiss, dismissedIds }) {
  const suggestions = React.useMemo(() => {
    const out = [];
    const existingTitles = new Set(allIdeas.map(i => String(i.title || "").toLowerCase()));
    const hasTitle = (s) => existingTitles.has(String(s).toLowerCase());

    // Termes nouveaux ou en hausse cette semaine (un terme absent de la
    // semaine n'est jamais proposé), pas encore couverts par une idée.
    const signals = (window.SIGNALS_DATA?.signals || []);
    const rising = signals
      .filter(s => s && (s.trend === "rising" || s.trend === "new"))
      .sort((a, b) => (b.mention_count || 0) - (a.mention_count || 0))
      .slice(0, 4);
    rising.forEach(s => {
      const key = `sig:${s.name}`;
      if (dismissedIds.includes(key)) return;
      if (hasTitle(`signal ${s.name}`)) return;
      if (allIdeas.some(i => (i.signals || []).includes(s.name))) return;
      const n = s.mention_count || 0;
      out.push({
        key,
        source: "signal",
        sourceLabel: s.trend === "new" ? "Signal nouveau" : "Signal en hausse",
        title: `Produit ou contenu autour de « ${s.name} »`,
        description: s.trend === "new"
          ? `Absent la semaine dernière, ce terme compte ${n} ${idPlural(n, "mention", "mentions")} cette semaine. Aucune de tes idées ne l'aborde.`
          : `En progression d'une semaine à l'autre : ${n} ${idPlural(n, "mention", "mentions")} cette semaine. Aucune de tes idées ne l'aborde.`,
        labels: [normalizeLabel(s.name)].filter(Boolean),
        signals: [s.name],
      });
    });

    return out.slice(0, 5);
  }, [allIdeas, dismissedIds]);

  if (suggestions.length === 0) return null;

  return (
    <section className="id-suggests" aria-label="Suggestions">
      <div className="id-suggests-head">
        <div className="id-suggests-eyebrow">Suggestions</div>
        <h3 className="id-suggests-title">Pourraient devenir des idées</h3>
        <div className="id-suggests-sub">{suggestions.length} {idPlural(suggestions.length, "piste", "pistes")} : accepte pour l'ajouter au carnet, ignore pour ne plus la voir.</div>
      </div>
      <div className="id-suggests-list">
        {suggestions.map(s => (
          <article key={s.key} className={`id-suggest id-suggest--${s.source}`}>
            <div className="id-suggest-kicker">{s.sourceLabel}</div>
            <h4 className="id-suggest-title">{s.title}</h4>
            {s.description && <p className="id-suggest-desc">{s.description.slice(0, 220)}{s.description.length > 220 ? "…" : ""}</p>}
            {s.labels.length > 0 && (
              <div className="id-suggest-labs">
                {s.labels.map(l => <IdLabelChip key={l} label={l} />)}
              </div>
            )}
            <div className="id-suggest-actions">
              <button type="button" className="btn btn--primary" onClick={() => onAccept(s)}>
                <Icon name="plus" size={13} stroke={2} /> Ajouter au carnet
              </button>
              <button type="button" className="btn btn--ghost" onClick={() => onDismiss(s.key)}>Ignorer</button>
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}

// ═══════════════════════════════════════════════════════════════
//  MAIN PANEL
// ═══════════════════════════════════════════════════════════════
function PanelIdeas({ data, onNavigate }) {
  const ID = window.IDEAS_DATA || { ideas: [], stages: [], categories: [] };
  // Le statut historique « promoted » (promotion en opportunité, retirée) n'a
  // plus de colonne : ces idées s'affichent avec les prêtes. `status_db`
  // garde le statut réel, celui que la télémétrie doit rapporter.
  const allIdeas = useMemoId(
    () => (ID.ideas || []).map(i => i.status === "promoted" ? { ...i, status: "ready_to_promote", status_db: "promoted" } : i),
    [ID.ideas]
  );
  const stages = ID.stages || [];
  const categories = ID.categories || [];

  const [view, setView] = useStateId(() => {
    const v = idStoreGet("idea.view", "pipeline");
    return v === "gallery" ? "gallery" : "pipeline";
  });
  const [cat, setCat] = useStateId(() => idStoreGet("idea.cat", "all"));
  const [labelFilter, setLabelFilter] = useStateId(() => {
    try { const v = JSON.parse(idStoreGet("idea.labels", "[]")); return Array.isArray(v) ? v : []; } catch { return []; }
  });
  const [captureValue, setCaptureValue] = useStateId("");
  const [capturing, setCapturing] = useStateId(false);
  const [captureMsg, setCaptureMsg] = useStateId(null);
  const [suggestDismissed, setSuggestDismissed] = useStateId(() => {
    try { const v = JSON.parse(idStoreGet("idea.suggestDismissed", "[]")); return Array.isArray(v) ? v : []; } catch { return []; }
  });
  // Modale d'édition/création : { open, mode: "create"|"edit", ideaId, initial: Ticket, idea }
  const [modal, setModal] = useStateId({ open: false, mode: "create", ideaId: null, initial: null, idea: null });
  const [, forceRender] = useStateId(0);
  const captureRef = React.useRef(null);

  useEffectId(() => idStoreSet("idea.view", view), [view]);
  useEffectId(() => idStoreSet("idea.cat", cat), [cat]);
  useEffectId(() => idStoreSet("idea.labels", JSON.stringify(labelFilter)), [labelFilter]);
  useEffectId(() => idStoreSet("idea.suggestDismissed", JSON.stringify(suggestDismissed)), [suggestDismissed]);

  useEffectId(() => {
    window.__ideasFocusCapture = () => {
      if (captureRef.current) {
        captureRef.current.focus();
        captureRef.current.select && captureRef.current.select();
      }
    };
    return () => { if (window.__ideasFocusCapture) delete window.__ideasFocusCapture; };
  }, []);

  // Alt+Maj+N (géré par app.jsx) ouvre la modale de création complète. Sans
  // tableau de dépendances : la fonction exposée voit toujours l'état courant.
  useEffectId(() => {
    window.__ideasOpenCreate = () => openCreateModal();
    return () => { if (window.__ideasOpenCreate) delete window.__ideasOpenCreate; };
  });

  // Raccourcis propres au panel (Alt+N et Alt+Maj+N sont gérés par app.jsx :
  // Chrome réserve Ctrl+N, qui n'arrivait jamais jusqu'ici) :
  //   P / G             → Pipeline / Galerie
  useEffectId(() => {
    const onKey = (e) => {
      const tag = (e.target && e.target.tagName || "").toLowerCase();
      const inInput = tag === "input" || tag === "textarea" || (e.target && e.target.isContentEditable);
      if (inInput || e.ctrlKey || e.metaKey || e.altKey || modal.open) return;
      if (e.key === "p" || e.key === "P") { e.preventDefault(); setView("pipeline"); return; }
      if (e.key === "g" || e.key === "G") { e.preventDefault(); setView("gallery"); return; }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [modal.open]);

  // Libellés présents + compte, pour les pastilles dynamiques.
  const labelCounts = useMemoId(() => {
    const m = new Map();
    allIdeas.forEach(i => (i.labels || []).forEach(l => m.set(l, (m.get(l) || 0) + 1)));
    return [...m.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  }, [allIdeas]);

  const filtered = useMemoId(() => {
    let out = allIdeas;
    if (cat !== "all") out = out.filter(i => i.category === cat);
    if (labelFilter.length > 0) {
      // Union : une idée passe si elle porte au moins un des libellés choisis.
      out = out.filter(i => (i.labels || []).some(l => labelFilter.includes(l)));
    }
    return out;
  }, [allIdeas, cat, labelFilter]);

  const counts = useMemoId(() => {
    const c = { all: allIdeas.length };
    categories.forEach(ct => { c[ct.id] = allIdeas.filter(i => i.category === ct.id).length; });
    return c;
  }, [allIdeas, categories]);

  const readyCount = allIdeas.filter(i => i.status === "ready_to_promote").length;
  const freshCount = allIdeas.filter(i => daysSince(i.captured_at) <= 7).length;
  const incubatingCount = allIdeas.filter(i => i.status === "incubating" || i.status === "maturing").length;

  // Idée phare : la prête la plus récemment travaillée, à défaut la plus
  // récente en maturation.
  const flagship = useMemoId(() => {
    const byRecent = (a, b) => String(b.last_touched || "").localeCompare(String(a.last_touched || ""));
    const ready = allIdeas.filter(i => i.status === "ready_to_promote").sort(byRecent);
    if (ready.length) return ready[0];
    return allIdeas.filter(i => i.status === "maturing").sort(byRecent)[0];
  }, [allIdeas]);

  const [pending, setPending] = React.useState({});

  // ─── Écritures ────────────────────────────────────────
  const DL = () => window.cockpitDataLoader || null;
  const fresh = async () => {
    if (window.sb && typeof window.sb.freshHeaders === "function") {
      try { await window.sb.freshHeaders(); } catch {}
    }
  };
  // Après une écriture réussie : la liste en mémoire suit, la date « mis à
  // jour » aussi, et le cache du loader est vidé pour la prochaine visite.
  const afterWrite = (rawRows, ideas) => {
    const D = window.IDEAS_DATA;
    if (!D) return;
    D._raw = rawRows;
    D.ideas = ideas;
    const nowIso = new Date().toISOString();
    D.updated_iso = nowIso;
    const dl = DL();
    D.updated = dl && dl.ideasUpdatedLabel ? dl.ideasUpdatedLabel(nowIso) : "à l'instant";
    if (dl && typeof dl.invalidateCache === "function") dl.invalidateCache("ideas");
    forceRender(v => v + 1);
  };

  const patchIdea = async (id, patch) => {
    if (!window.sb || !window.SUPABASE_URL) throw new Error("no client");
    await fresh();
    const url = `${window.SUPABASE_URL}/rest/v1/business_ideas?id=eq.${encodeURIComponent(id)}`;
    const r = await window.sb.patchJSON(url, patch);
    if (!r.ok) throw new Error("patch " + r.status);
    const D = window.IDEAS_DATA || {};
    const dl = DL();
    const raw = Array.isArray(D._raw) ? D._raw : [];
    let base = raw.find(row => row && row.id === id);
    if (!base) {
      // Ligne absente du cache brut (cas limite) : on part de l'idée affichée.
      const shown = (D.ideas || []).find(i => i.id === id) || {};
      base = { id, title: shown.title, description: shown.body, notes: shown.notes, labels: shown.labels, status: shown.status, created_at: shown.captured_at, related_trends: shown.signals };
    }
    const merged = { ...base, ...patch };
    const nextRaw = raw.some(row => row && row.id === id) ? raw.map(row => (row && row.id === id ? merged : row)) : [merged, ...raw];
    const rebuilt = dl && dl.ideaFromRow ? dl.ideaFromRow(merged) : null;
    const nextIdeas = (D.ideas || []).map(i => (i.id === id ? (rebuilt || { ...i, ...patch }) : i));
    afterWrite(nextRaw, nextIdeas);
  };

  // Centralise la création d'une idée (capture + suggestions + modale).
  const createIdea = async ({ title, body = "", notes = "", labels = [], signals = [] }) => {
    if (!window.sb || !window.SUPABASE_URL) throw new Error("no client");
    await fresh();
    const nowIso = new Date().toISOString();
    const payload = {
      title,
      description: body,
      status: "seed",
      sector: "other",
      labels,
      related_trends: signals,
      created_at: nowIso,
      updated_at: nowIso,
    };
    if (notes) payload.notes = notes;
    const rows = await window.sb.postJSON(`${window.SUPABASE_URL}/rest/v1/business_ideas`, payload);
    const row = Array.isArray(rows) ? rows[0] : rows;
    if (!row || !row.id) throw new Error("no row returned");
    const dl = DL();
    const newIdea = dl && dl.ideaFromRow ? dl.ideaFromRow(row) : {
      id: row.id, category: "business", labels: row.labels || labels, kicker: "Idée", title: row.title || title,
      one_liner: "", body: row.description || body, notes: row.notes || "", status: "seed",
      captured_at: nowIso.slice(0, 10), last_touched: nowIso.slice(0, 10), signals,
    };
    const D = window.IDEAS_DATA || {};
    afterWrite([row, ...(Array.isArray(D._raw) ? D._raw : [])], [newIdea, ...(D.ideas || [])]);
    return newIdea;
  };

  const withPending = async (id, fn) => {
    setPending(p => ({ ...p, [id]: true }));
    try { return await fn(); }
    finally { setPending(p => { const n = { ...p }; delete n[id]; return n; }); }
  };

  // Déplacement vers une autre colonne (glisser-déposer, menu de la fiche,
  // bouton Parquer). Télémétrie au format lu par le Miroir du soir.
  // Rend true (écrit), false (échec) ou null (rien à faire : déjà à ce
  // stade, ou une écriture de cette idée est en cours).
  const handleMoveStatus = async (id, nextStatus) => {
    if (pending[id]) return null;
    const current = allIdeas.find(i => i.id === id);
    if (!current || current.status === nextStatus) return null;
    const fromStatus = current.status_db || current.status;
    try {
      await withPending(id, () => patchIdea(id, { status: nextStatus, updated_at: new Date().toISOString() }));
      try { window.track && window.track("idea_moved", { id, from_status: fromStatus, to_status: nextStatus }); } catch {}
      return true;
    } catch (e) {
      console.error(e);
      setCaptureMsg({ kind: "err", text: "Déplacement impossible, réessaie." });
      setTimeout(() => setCaptureMsg(null), 2500);
      return false;
    }
  };

  const handleArchive = async (id) => {
    if (pending[id]) return;
    const ok = typeof window.cockpitConfirm === "function"
      ? await window.cockpitConfirm("Parquer cette idée ? Elle passera dans la colonne « Parquée » du pipeline.", { confirmLabel: "Parquer" })
      : true;
    if (!ok) return;
    const moved = await handleMoveStatus(id, "parked");
    if (moved === false && typeof window.cockpitToast === "function") {
      window.cockpitToast("Échec de la sauvegarde, réessaie.", { kind: "error" });
    }
  };

  // ─── Modale ticket : création et édition ──────────────
  const openCreateModal = (prefillTitle = "", prefillLabels = []) => {
    setModal({
      open: true,
      mode: "create",
      ideaId: null,
      initial: { title: prefillTitle, description: "", labels: prefillLabels, notes: "" },
      idea: null,
    });
  };
  // La description et les notes sont deux champs : l'édition ne remplace
  // plus jamais la description par les notes.
  const openEditModal = (idea) => {
    setModal({
      open: true,
      mode: "edit",
      ideaId: idea.id,
      initial: {
        title: idea.title || "",
        description: idea.body || "",
        labels: Array.isArray(idea.labels) ? [...idea.labels] : [],
        notes: idea.notes || "",
      },
      idea,
    });
  };
  const closeModal = () => setModal(m => ({ ...m, open: false }));

  const handleOpen = (id) => {
    const idea = allIdeas.find(i => i.id === id);
    if (idea) openEditModal(idea);
  };

  const handleModalSave = async (ticket) => {
    // ticket : { title, description, labels, notes }. En cas d'échec, la
    // modale reste ouverte et affiche un message lisible (rien n'a changé).
    try {
      if (modal.mode === "create") {
        const newIdea = await createIdea({ title: ticket.title, body: ticket.description, notes: ticket.notes || "", labels: ticket.labels });
        try { window.track && window.track("idea_captured", { id: newIdea.id, labels: (ticket.labels || []).length }); } catch {}
      } else if (modal.mode === "edit" && modal.ideaId) {
        const id = modal.ideaId;
        await withPending(id, () => patchIdea(id, {
          title: ticket.title,
          description: ticket.description,
          notes: ticket.notes || "",
          labels: ticket.labels,
          updated_at: new Date().toISOString(),
        }));
        try { window.track && window.track("idea_edited", { id }); } catch {}
      }
    } catch (e) {
      console.error(e);
      throw new Error(window.sb ? "Échec de l'enregistrement : rien n'a été modifié, réessaie." : "Hors connexion : rien n'a été enregistré.");
    }
    closeModal();
  };

  // Pastille de signal : ouvre ce signal précis dans l'onglet Signaux.
  const handleOpenSignal = (name) => {
    if (name) idStoreSet("signals-focus-name", String(name));
    if (onNavigate) onNavigate("signals");
  };

  const handleCapture = async () => {
    const rawText = captureValue.trim();
    if (!rawText || capturing) return;
    if (!window.sb || !window.SUPABASE_URL) {
      setCaptureMsg({ kind: "err", text: "Hors connexion : l'idée n'a pas été enregistrée." });
      return;
    }
    const { title, labels } = parseHashtags(rawText);
    if (!title) {
      setCaptureMsg({ kind: "err", text: "Il faut au moins un titre avant les #libellés." });
      return;
    }
    setCapturing(true);
    setCaptureMsg(null);
    try {
      const newIdea = await createIdea({ title, labels });
      setCaptureValue("");
      setCaptureMsg({ kind: "ok", text: labels.length ? `Idée captée avec ${labels.length} ${idPlural(labels.length, "libellé", "libellés")}.` : "Idée captée." });
      try { window.track && window.track("idea_captured", { id: newIdea.id, labels: labels.length }); } catch {}
      setTimeout(() => setCaptureMsg(null), 2500);
    } catch (e) {
      console.error(e);
      setCaptureMsg({ kind: "err", text: "Échec de la capture, réessaie." });
    } finally {
      setCapturing(false);
    }
  };

  const handleAcceptSuggestion = async (sugg) => {
    try {
      const newIdea = await createIdea({
        title: sugg.title,
        body: sugg.description || "",
        labels: sugg.labels || [],
        signals: sugg.signals || [],
      });
      setSuggestDismissed(prev => [...prev, sugg.key]);
      try { window.track && window.track("suggestion_accepted", { key: sugg.key, source: sugg.source }); } catch {}
      openEditModal(newIdea);
    } catch (e) {
      console.error(e);
      if (typeof window.cockpitToast === "function") window.cockpitToast("Impossible d'ajouter la suggestion, réessaie.", { kind: "error" });
    }
  };
  const handleDismissSuggestion = (key) => {
    setSuggestDismissed(prev => prev.includes(key) ? prev : [...prev, key]);
  };

  const onCaptureKey = (e) => {
    if (e.key === "Enter") { e.preventDefault(); handleCapture(); }
    else if (e.key === "Escape") { setCaptureValue(""); e.target.blur(); }
  };

  const total = allIdeas.length;
  const eyebrowWhen = ID.updated ? `mis à jour ${ID.updated}` : (total ? "" : "vide pour l'instant");

  return (
    <div className="panel-page" data-screen-label="Carnet d'idées">
      {/* ── HERO ───────────────────────────────────── */}
      <div className="panel-hero">
        <div className="panel-hero-eyebrow">
          Carnet d'idées{eyebrowWhen ? ` · ${eyebrowWhen}` : ""}
        </div>
        <h1 className="panel-hero-title">
          Ton <em>carnet d'idées</em>.<br/>
          Le brouillon du futur, avant que ça devienne un projet.
        </h1>
        <p className="panel-hero-sub">
          {total === 0
            ? "Aucune idée pour l'instant. Tape un titre dans la barre ci-dessous, ajoute des #libellés si tu veux, puis Entrée : elle est enregistrée."
            : `${total} ${idPlural(total, "idée", "idées")} au carnet. Capturées au fil de l'eau, relues quand elles mûrissent. Pas de deadline ici, juste un lent processus de sédimentation.`}
        </p>

        {total > 0 && (
          <div className="id-herometa">
            <div className="id-herometa-stat">
              <span className="id-herometa-val">{total}</span>
              <span>{idPlural(total, "idée", "idées")}</span>
            </div>
            <div className="id-herometa-stat">
              <span className="id-herometa-val id-herometa-val--fresh">{freshCount}</span>
              <span>{idPlural(freshCount, "captée", "captées")} cette semaine</span>
            </div>
            <div className="id-herometa-stat">
              <span className="id-herometa-val">{incubatingCount}</span>
              <span>en maturation</span>
            </div>
            <div className="id-herometa-stat">
              <span className="id-herometa-val id-herometa-val--ready">{readyCount}</span>
              <span>{idPlural(readyCount, "prête", "prêtes")}</span>
            </div>
          </div>
        )}
      </div>

      {/* ── BARRE DE CAPTURE ─────────────────────── */}
      <div className="id-capture">
        <div className="id-capture-icon" aria-hidden="true">
          <Icon name="plus" size={18} stroke={1.75} />
        </div>
        <input
          ref={captureRef}
          className="id-capture-input"
          placeholder="Capturer une idée : titre #libellé1 #libellé2, puis Entrée"
          aria-label="Capturer une idée"
          value={captureValue}
          maxLength={200}
          onChange={(e) => setCaptureValue(e.target.value)}
          onKeyDown={onCaptureKey}
          disabled={capturing}
        />
        {captureValue.trim() && (
          <button
            type="button"
            className="btn btn--primary id-capture-go"
            onClick={handleCapture}
            disabled={capturing}
          >
            {capturing ? "…" : "Capturer"}
          </button>
        )}
        <button
          type="button"
          className="btn btn--ghost id-capture-detailed"
          onClick={() => {
            const { title, labels } = parseHashtags(captureValue);
            openCreateModal(title, labels);
            setCaptureValue("");
          }}
          disabled={capturing}
          title="Ouvrir le formulaire complet (Alt+Maj+N)"
        >
          <Icon name="file_text" size={13} stroke={1.75} /> Détails
        </button>
        {captureMsg && (
          <span className={`id-capture-msg id-capture-msg--${captureMsg.kind}`} role={captureMsg.kind === "err" ? "alert" : "status"}>
            {captureMsg.text}
          </span>
        )}
        <span className="id-capture-hint">
          <span className="id-capture-kbd">Alt</span>+<span className="id-capture-kbd">N</span> rapide · <span className="id-capture-kbd">Alt</span>+<span className="id-capture-kbd">⇧</span>+<span className="id-capture-kbd">N</span> formulaire
        </span>
      </div>

      {/* ── SUGGESTIONS ──────────────────────────── */}
      <SuggestionsSection
        allIdeas={allIdeas}
        onAccept={handleAcceptSuggestion}
        onDismiss={handleDismissSuggestion}
        dismissedIds={suggestDismissed}
      />

      {total === 0 ? (
        <div className="id-empty">
          <div className="id-empty-kicker">Carnet vide</div>
          <p className="id-empty-body">
            Les idées captées ici mûrissent en cinq étapes, de la graine à « Prête ». Rien n'est inventé pour remplir
            l'écran : la première carte sera la tienne.
          </p>
        </div>
      ) : (
        <>
          {/* ── IDÉE PHARE ───────────────────────── */}
          {flagship && (
            <FlagshipIdea
              idea={flagship}
              onOpenSignal={handleOpenSignal}
              onDig={openEditModal}
              onArchive={handleArchive}
              pending={pending}
            />
          )}

          {/* ── CHOIX DE LA VUE ──────────────────── */}
          <div className="id-viewswitch">
            <div className="id-viewswitch-label" id="id-view-label">Vue</div>
            <div className="id-viewswitch-group" role="group" aria-labelledby="id-view-label">
              {[
                { id: "pipeline", label: "Pipeline" },
                { id: "gallery",  label: "Galerie" },
              ].map(v => (
                <button key={v.id}
                  type="button"
                  className={`id-viewswitch-btn ${view === v.id ? "is-active" : ""}`}
                  aria-pressed={view === v.id}
                  onClick={() => setView(v.id)}>
                  {v.label}
                </button>
              ))}
            </div>
            <div className="id-viewswitch-count">
              {cat === "all" ? `${total} ${idPlural(total, "idée", "idées")}` : `${counts[cat] || 0} · ${categories.find(c => c.id === cat)?.label || ""}`}
            </div>
          </div>

          {/* ── FILTRES PAR CATÉGORIE ────────────── */}
          <div className="id-cats">
            <button type="button" className={`pill ${cat === "all" ? "is-active" : ""}`} aria-pressed={cat === "all"} onClick={() => setCat("all")}>
              <span>Toutes</span>
              <span className="pill-count">{counts.all}</span>
            </button>
            {categories.map(c => (
              <button key={c.id}
                type="button"
                className={`pill ${cat === c.id ? "is-active" : ""}`}
                aria-pressed={cat === c.id}
                onClick={() => setCat(c.id)}>
                <span>{c.label}</span>
                <span className="pill-count">{counts[c.id] || 0}</span>
              </button>
            ))}
          </div>

          {/* ── FILTRES PAR LIBELLÉ ──────────────── */}
          {labelCounts.length > 0 && (
            <div className="id-labfilters">
              <div className="id-labfilters-label">Libellés</div>
              <div className="id-labfilters-list">
                {labelCounts.slice(0, 20).map(([l, n]) => {
                  const active = labelFilter.includes(l);
                  return (
                    <IdLabelChip
                      key={l}
                      label={`${l} · ${n}`}
                      active={active}
                      onClick={() => setLabelFilter(prev => active ? prev.filter(x => x !== l) : [...prev, l])}
                    />
                  );
                })}
                {labelFilter.length > 0 && (
                  <button type="button" className="id-labfilters-clear" onClick={() => setLabelFilter([])}>× effacer</button>
                )}
              </div>
            </div>
          )}

          {/* ── VUES ─────────────────────────────── */}
          {view === "pipeline" && (
            <PipelineView
              ideas={filtered}
              stages={stages}
              categories={categories}
              onOpen={handleOpen}
              onMoveStatus={handleMoveStatus}
              pending={pending}
            />
          )}
          {view === "gallery" && (
            <GalleryView ideas={filtered} onOpen={handleOpen} />
          )}
        </>
      )}

      {/* ── MODALE TICKET (création / édition) ───── */}
      <TicketModalSlot
        state={modal}
        onSave={handleModalSave}
        onCancel={closeModal}
        suggestions={labelCounts.map(([l]) => l)}
        onArchive={handleArchive}
        onMoveStatus={handleMoveStatus}
        onOpenSignal={handleOpenSignal}
        stages={stages}
        pending={pending}
      />
    </div>
  );
}

// Slot qui lit window.TicketModal à l'exécution (composant chargé avant
// panel-ideas.jsx via <script type="text/babel">).
function TicketModalSlot({ state, onSave, onCancel, suggestions, onArchive, onMoveStatus, onOpenSignal, stages, pending }) {
  const Mod = window.TicketModal;
  if (!Mod) return null;
  const idea = state.idea;
  const isEdit = state.mode === "edit";
  const busy = idea && pending && pending[idea.id];

  const metadata = isEdit && idea ? (
    <React.Fragment>
      <div className="tk-metadata-row">
        <span className="tk-metadata-label">Stade</span>
        <span className="tk-metadata-value tk-metadata-value--big">{IDEA_STAGE_LABEL[idea.status] || idea.status}</span>
      </div>
      <div className="tk-metadata-row">
        <span className="tk-metadata-label">Âge</span>
        <span className="tk-metadata-value">captée il y a {ageLabel(idea.captured_at)} · modifiée : {ageLabel(idea.last_touched)}</span>
      </div>
      {(Number.isFinite(idea.impact) || Number.isFinite(idea.effort)) && (
        <div className="tk-metadata-row">
          <span className="tk-metadata-label">Scores</span>
          <div className="tk-metadata-scores">
            {[
              { k: "impact", label: "Impact", val: idea.impact },
              { k: "effort", label: "Effort", val: idea.effort },
            ].filter(s => Number.isFinite(s.val) && s.val > 0).map(s => (
              <div key={s.k} className="tk-metadata-score">
                <span className="tk-metadata-score-name">{s.label}</span>
                <span className="tk-metadata-score-bar">
                  <span className="tk-metadata-score-fill" style={{ width: `${(s.val / 5) * 100}%` }} />
                </span>
                <span className="tk-metadata-score-num">{s.val}/5</span>
              </div>
            ))}
          </div>
        </div>
      )}
      {(idea.signals || []).length > 0 && (
        <div className="tk-metadata-row">
          <span className="tk-metadata-label">Signaux</span>
          <div>
            {idea.signals.map(s => (
              <IdSignalChip key={s} name={s} onClick={(n) => { onCancel(); onOpenSignal && onOpenSignal(n); }} />
            ))}
          </div>
        </div>
      )}
    </React.Fragment>
  ) : null;

  // Menu rapide de changement de statut dans la modale.
  const statusMenu = isEdit && idea && stages ? (
    <div className="id-modal-moves">
      <span className="id-modal-moves-label">Déplacer&nbsp;→</span>
      {stages.filter(s => s.id !== idea.status).map(s => (
        <button
          key={s.id}
          type="button"
          className="btn btn--ghost id-modal-move"
          disabled={busy}
          onClick={() => { onMoveStatus && onMoveStatus(idea.id, s.id); onCancel(); }}
        >{s.label}</button>
      ))}
    </div>
  ) : null;

  const extraActions = isEdit && idea ? (
    <React.Fragment>
      {statusMenu}
      {idea.status !== "parked" && (
        <div className="id-modal-park">
          <button type="button" className="btn btn--ghost" disabled={busy}
            onClick={() => { onArchive && onArchive(idea.id); onCancel(); }}>
            <Icon name="archive" size={13} stroke={1.75} /> Parquer
          </button>
        </div>
      )}
    </React.Fragment>
  ) : null;

  return (
    <Mod
      open={state.open}
      mode={state.mode}
      initial={state.initial}
      title={isEdit ? "Modifier l'idée" : "Nouvelle idée"}
      hint={state.mode === "create"
        ? "Titre, description, notes et libellés. Tu pourras enrichir plus tard."
        : "Titre, description, notes et libellés sont éditables ; la description et les notes restent deux champs distincts."
      }
      onSave={onSave}
      onCancel={onCancel}
      labelSuggestions={suggestions}
      metadata={metadata}
      extraActions={extraActions}
      withNotes={true}
    />
  );
}

window.PanelIdeas = PanelIdeas;
