// ═══════════════════════════════════════════════════════════════
// PANEL VEILLE OUTILS : 3 sous-onglets
//   1. Veille Claude : synthèse et pistes d'application, en 4 rubriques
//   2. Catalogue écosystème : outils qui se branchent à Claude, ou l'inverse
//   3. Panorama : marché IA au sens large, rangé par cas d'usage et par prix
//
// Les routines qui alimentaient ces trois tables se sont arrêtées : l'écran
// ne présume d'aucune cadence. Chaque vue affiche la date de son dernier
// relevé, lue dans les données, et dit quand ce relevé est ancien.
//
// Écritures : listes tenues dans l'état React (une copie par écriture, plus
// de mutation en place qu'un useMemo ne voit pas), une file par carte (un
// second geste n'est plus jeté pendant l'envoi du premier), échec affiché
// sur la carte, cache du loader vidé pour que le retour sur l'onglet relise
// la base.
// ═══════════════════════════════════════════════════════════════

window.VEILLE_OUTILS_DATA = window.VEILLE_OUTILS_DATA || {
  items: [],
  summary: null,
  last_run: null,
  ecosystem: [],
  eco_last_seen: null,
  panorama: [],
  pano_last_seen: null,
  failed: { veille: false, ecosystem: false, panorama: false },
};

// ── Veille Claude ──────────────────────────────────────────────
const VO_CATEGORIES = [
  { id: "jarvis_applicable",   label: "Applicables Jarvis",       hint: "Ce qui peut concrètement améliorer le cockpit." },
  { id: "claude_general",      label: "Claude, usage général",    hint: "Bonnes pratiques pour Claude Code et Cowork au quotidien." },
  { id: "complementary_tools", label: "Outils complémentaires",   hint: "MCP, plugins, bibliothèques autour de Claude." },
  { id: "other_news",          label: "Autres nouvelles",         hint: "Versions ou articles notables sans action immédiate." },
];

const VO_PRIORITY_ORDER = { high: 0, medium: 1, low: 2 };
const VO_EFFORT_ORDER   = { XS: 0, S: 1, M: 2, L: 3 };
const VO_STATUS_LABEL   = {
  new: "Nouveau",
  in_progress: "En cours",
  applied: "Appliqué",
  dismissed: "Écarté",
};
const VO_STATUS_NEXT = {
  new: ["in_progress", "applied", "dismissed"],
  in_progress: ["applied", "dismissed", "new"],
  applied: ["in_progress", "new"],
  dismissed: ["new", "in_progress"],
};
const VO_TABS = ["veille", "catalogue", "panorama"];
const VO_PAGE = 40;   // cartes rendues par tranche (catalogue)

// Seuils d'ancienneté au-delà desquels la vue le dit en clair.
const VO_STALE_DAYS = { veille: 14, catalogue: 45, panorama: 45 };

// ── Catalogue écosystème ───────────────────────────────────────
const VO_DIRECTIONS = [
  { id: "inbound",  label: "Se branchent à Claude", desc: "Serveurs MCP, skills, plugins : ce qui enrichit Claude." },
  { id: "outbound", label: "Claude s'y branche",    desc: "SDK, IDE, frameworks : là où Claude sert de moteur." },
];
const VO_ECO_TYPES = [
  { id: "mcp_server",      label: "MCP" },
  { id: "skill",           label: "Skill" },
  { id: "cowork_plugin",   label: "Plugin Cowork" },
  { id: "ide_integration", label: "IDE" },
  { id: "framework",       label: "Framework" },
  { id: "connector",       label: "Connecteur" },
  { id: "sdk",             label: "SDK" },
  { id: "agent_runtime",   label: "Agent" },
  { id: "other",           label: "Autre" },
];
const VO_ECO_TYPE_LABEL = Object.fromEntries(VO_ECO_TYPES.map(t => [t.id, t.label]));

// ── Panorama ───────────────────────────────────────────────────
// Ordre = ordre d'affichage des sections. "core" d'abord, "context" ensuite :
// l'ordre encode la pertinence, il n'est pas alphabétique par hasard.
const VO_USE_CASES = [
  { id: "code",          label: "Agents de code et CLI",      zone: "core",    note: "Le classement d'août 2026 est mené par des agents en ligne de commande, pas par des IDE." },
  { id: "claude_stack",  label: "L'écosystème Claude payé",   zone: "core",    note: "Tout ce bloc est inclus dans un abonnement Pro à 20 $. Le gâchis courant est de payer Pro et de n'utiliser que le chat." },
  { id: "mcp",           label: "Serveurs MCP",               zone: "core",    note: "Un set court bat un set long : chaque serveur ajoute ses outils au budget de contexte, chaque credential élargit la surface de confiance." },
  { id: "veille",        label: "Veille, lecture, recherche", zone: "core",    note: "Le cockpit fait la collecte. Ces outils couvrent l'autre moitié : lire ce qui a été collecté, interroger un corpus fermé sans qu'il invente." },
  { id: "llm_local",     label: "LLM local sur 8 Go",         zone: "core",    note: "Le critère utile n'est pas le score, c'est « tient-il en VRAM au contexte dont j'ai besoin »." },
  { id: "orchestration", label: "Orchestration",              zone: "core",    note: "Deux familles : les canevas visuels quand l'IA n'est qu'une étape, les frameworks code quand l'agent est le produit." },
  { id: "data",          label: "Données et vectoriel",       zone: "core",    note: "La question n'est pas « quelle est la meilleure base vectorielle » mais « ai-je un volume qui justifie une base de plus »." },
  { id: "metier_rte",    label: "Métier RTE et cérémonies",   zone: "core",    note: "Le clivage décisif n'est pas la qualité du résumé, c'est la présence d'un robot dans la visio." },
  { id: "carriere",      label: "Carrière et opportunités",   zone: "core",    note: "Jobs Radar couvre le sourcing. Ces outils couvrent l'aval : adapter, passer les ATS, suivre le pipeline." },
  { id: "image",         label: "Image",                      zone: "context", note: "Le meilleur outil gratuit est aujourd'hui un modèle de frontière, pas un modèle au rabais." },
  { id: "video",         label: "Vidéo",                      zone: "context", note: "Facturation à la seconde produite. C'est le poste où l'on brûle un budget sans s'en rendre compte." },
  { id: "voix",          label: "Voix et transcription",      zone: "context", note: "La dictée est devenue un gain de vitesse au clavier. Whisper en local reste le plancher gratuit." },
  { id: "bureautique",   label: "Bureautique et documents",   zone: "context", note: "Le piège commun : des crédits gratuits en bloc unique, non renouvelés. Lis toujours si le free tier se recharge." },
  { id: "navigateur",    label: "Navigateur et computer-use", zone: "context", note: "Le cas d'usage réel : ce qui vit derrière un login sans API." },
  { id: "observabilite", label: "Observabilité et éval",      zone: "context", note: "Dès qu'un pipeline tourne en cron sans personne devant, tu as besoin de traces, sinon la panne se découvre des semaines plus tard." },
  { id: "agent_perso",   label: "Agents personnels",          zone: "context", note: "La catégorie qui a explosé en 2026, et celle où le rapport risque / bénéfice est le plus mal compris." },
  { id: "other",         label: "Autre",                      zone: "context", note: "" },
];

const VO_PRICING = [
  { id: "free",     label: "Gratuit" },
  { id: "freemium", label: "Freemium" },
  { id: "paid",     label: "Payant" },
];
const VO_PRICING_LABEL = Object.fromEntries(VO_PRICING.map(p => [p.id, p.label]));

// ── Helpers ────────────────────────────────────────────────────
function voStoreGet(key, fallback) {
  try { const v = localStorage.getItem(key); return v == null ? fallback : v; } catch { return fallback; }
}
function voStoreSet(key, value) {
  try { localStorage.setItem(key, value); } catch {}
}

// Markdown écrit par un agent qui lisait des pages tierces : sans DOMPurify
// (CDN injoignable), on échoue fermé et on affiche le texte échappé.
function voEscape(s) {
  return String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}
function voSafeHtml(md) {
  try {
    if (!md) return "";
    if (!window.DOMPurify) return voEscape(md).replace(/\n/g, "<br>");
    const raw = window.marked ? window.marked.parse(String(md)) : voEscape(md).replace(/\n/g, "<br>");
    return window.DOMPurify.sanitize(raw);
  } catch {
    return "";
  }
}

function voFormatDate(iso, short) {
  if (!iso) return null;
  const m = String(iso).match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return null;
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  return d.toLocaleDateString("fr-FR", short
    ? { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }
    : { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
}

// Âge d'un relevé : calcul du loader quand il est là, repli local sinon.
function voFreshness(iso, maxAgeDays) {
  const dl = window.cockpitDataLoader;
  if (dl && typeof dl.veilleFreshness === "function") return dl.veilleFreshness(iso, maxAgeDays);
  const label = voFormatDate(iso);
  return { iso: iso || null, date_label: label, age_days: null, age_label: null, stale: false };
}

function voSlugify(s) {
  return String(s || "")
    .toLowerCase()
    .normalize("NFD").replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 64);
}

function voSafeHref(url) {
  return typeof url === "string" && /^https?:\/\//i.test(url) ? url : null;
}

// ── Badges (partagés veille + catalogue) ───────────────────────
function VOPriorityBadge({ p }) {
  if (!p) return null;
  return <span className={`vo-pri vo-pri--${p}`}>{p === "high" ? "haute" : p === "medium" ? "moy." : "basse"}</span>;
}
function VOEffortBadge({ e }) {
  if (!e) return null;
  return <span className="vo-eff" title={`Effort estimé : ${e}`}>{e}</span>;
}
function VOStatusBadge({ s }) {
  return <span className={`vo-status vo-status--${s}`}>{VO_STATUS_LABEL[s] || s}</span>;
}
function VODirectionBadge({ d }) {
  if (!d) return null;
  return <span className={`vo-dir vo-dir--${d}`}>{d === "inbound" ? "↘ entrant" : d === "outbound" ? "↗ sortant" : "↔ les deux"}</span>;
}
function VOEcoTypeBadge({ t }) {
  if (!t) return null;
  return <span className={`vo-eco-type vo-eco-type--${t}`}>{VO_ECO_TYPE_LABEL[t] || t}</span>;
}
function VOCardError({ error }) {
  if (!error) return null;
  return <div className="vo-card-err" role="alert">{error}</div>;
}

// Champ de note enregistré en quittant le champ. Le texte reste « à
// enregistrer » tant que l'écriture n'a pas réussi : un échec ne le perd plus.
function useVONotes(item, field, onPatch) {
  const [notes, setNotes] = React.useState(item[field] || "");
  const [dirty, setDirty] = React.useState(false);
  React.useEffect(() => {
    setNotes(item[field] || "");
    setDirty(false);
  }, [item.id, item[field]]);
  const save = async () => {
    if (!dirty) return;
    const ok = await onPatch(item.id, { [field]: notes });
    if (ok) setDirty(false);
  };
  const change = (e) => { setNotes(e.target.value); setDirty(true); };
  return { notes, dirty, save, change };
}

// ─── Synthèse (ligne _summary du dernier relevé) ───────────────
function VOSummaryHero({ summary, lastRun }) {
  if (!summary) return null;
  const date = voFormatDate(lastRun || summary.run_date);
  return (
    <article className="vo-summary">
      <div className="vo-summary-eyebrow">
        Synthèse{date ? ` du relevé du ${date}` : ""}
      </div>
      <h2 className="vo-summary-title">{summary.title || "Synthèse du relevé"}</h2>
      <div
        className="vo-summary-body"
        dangerouslySetInnerHTML={{ __html: voSafeHtml(summary.summary) }}
      />
    </article>
  );
}

// ─── Veille : carte d'un item ──────────────────────────────────
function VOItemCard({ item, onPatch, busy, error }) {
  const { notes, dirty, save, change } = useVONotes(item, "notes", onPatch);
  const [howOpen, setHowOpen] = React.useState(item.category === "jarvis_applicable");

  const onStatus = (next) => {
    if (next === item.status) return;
    onPatch(item.id, { status: next });
  };

  const href = voSafeHref(item.source_url);
  const hostname = (() => {
    try { return href ? new URL(href).hostname.replace(/^www\./, "") : null; }
    catch { return null; }
  })();
  const runLabel = voFormatDate(item.run_date, true);

  return (
    <article className={`vo-card vo-card--${item.category} vo-card--${item.status} ${busy ? "is-busy" : ""}`} aria-busy={busy ? "true" : "false"}>
      <header className="vo-card-head">
        <div className="vo-card-meta">
          <VOStatusBadge s={item.status} />
          <VOPriorityBadge p={item.priority} />
          <VOEffortBadge e={item.effort} />
          {runLabel && <span className="vo-card-date">relevé du {runLabel}</span>}
          {item.source_name && <span className="vo-card-src">{item.source_name}</span>}
        </div>
        <h3 className="vo-card-title">
          {href ? (
            <a href={href} target="_blank" rel="noopener noreferrer">{item.title}</a>
          ) : item.title}
        </h3>
        {hostname && <div className="vo-card-host">{hostname}</div>}
      </header>

      {item.summary && (
        <p className="vo-card-summary">{item.summary}</p>
      )}

      {item.applicability && (
        <div className="vo-card-applic">
          <div className="vo-card-applic-label">Applicabilité</div>
          <div>{item.applicability}</div>
        </div>
      )}

      {item.how_to_apply && (
        <div className="vo-card-how">
          <button
            type="button"
            className="vo-card-how-toggle"
            onClick={() => setHowOpen(o => !o)}
            aria-expanded={howOpen}
          >
            <span>{howOpen ? "▾" : "▸"} Comment l'appliquer</span>
          </button>
          {howOpen && (
            <div
              className="vo-card-how-body"
              dangerouslySetInnerHTML={{ __html: voSafeHtml(item.how_to_apply) }}
            />
          )}
        </div>
      )}

      {item.trend_context && (
        <div className="vo-card-trend">
          <span className="vo-card-trend-label">Tendance</span> {item.trend_context}
        </div>
      )}

      <div className="vo-card-actions">
        <div className="vo-card-status-menu">
          {(VO_STATUS_NEXT[item.status] || []).map(n => (
            <button
              key={n}
              type="button"
              className={`vo-card-status-btn vo-card-status-btn--${n}`}
              onClick={() => onStatus(n)}
            >
              → {VO_STATUS_LABEL[n]}
            </button>
          ))}
        </div>

        <textarea
          className={`vo-card-notes ${dirty ? "is-dirty" : ""}`}
          placeholder="Notes perso (enregistrées en quittant le champ)"
          aria-label={`Notes sur « ${item.title} »`}
          value={notes}
          onChange={change}
          onBlur={save}
          rows={2}
        />
        <VOCardError error={error} />
      </div>
    </article>
  );
}

// ─── Veille : section par rubrique ─────────────────────────────
function VOSection({ category, items, onPatch, pending, errors }) {
  if (!items.length) return null;
  return (
    <section className={`vo-section vo-section--${category.id}`}>
      <div className="vo-section-head">
        <h3 className="vo-section-title">{category.label}</h3>
        <span className="vo-section-count">{items.length}</span>
        <span className="vo-section-hint">{category.hint}</span>
      </div>
      <div className="vo-section-list">
        {items.map(it => (
          <VOItemCard
            key={it.id}
            item={it}
            onPatch={onPatch}
            busy={!!(pending && pending[it.id])}
            error={errors && errors[it.id]}
          />
        ))}
      </div>
    </section>
  );
}

// ─── Catalogue : carte d'une intégration ───────────────────────
function VOEcoCard({ item, onPatch, busy, error }) {
  const { notes, dirty, save, change } = useVONotes(item, "user_notes", onPatch);
  const [hintOpen, setHintOpen] = React.useState(false);
  const [appOpen, setAppOpen]   = React.useState(false);

  const togglePin = () => onPatch(item.id, { is_pinned: !item.is_pinned });
  const setPriority = (p) => onPatch(item.id, { user_priority: p === item.user_priority ? null : p });
  const setStatus = (s) => onPatch(item.id, { status: s });
  const href = voSafeHref(item.source_url);

  return (
    <article className={`vo-eco-card vo-eco-card--${item.direction} vo-eco-card--${item.status} ${item.is_pinned ? "vo-eco-card--pinned" : ""} ${busy ? "is-busy" : ""}`} aria-busy={busy ? "true" : "false"}>
      <div className="vo-eco-card-head">
        <div className="vo-eco-card-meta">
          <VODirectionBadge d={item.direction} />
          <VOEcoTypeBadge t={item.type} />
          {item.vendor && <span className="vo-eco-card-vendor">{item.vendor}</span>}
        </div>
        <button
          type="button"
          className={`vo-eco-pin ${item.is_pinned ? "is-active" : ""}`}
          onClick={togglePin}
          title={item.is_pinned ? "Désépingler" : "Épingler en haut"}
          aria-label={item.is_pinned ? `Désépingler ${item.name}` : `Épingler ${item.name}`}
          aria-pressed={!!item.is_pinned}
        >
          {item.is_pinned ? "★" : "☆"}
        </button>
      </div>

      <h4 className="vo-eco-card-title">
        {href ? (
          <a href={href} target="_blank" rel="noopener noreferrer">{item.name}</a>
        ) : item.name}
      </h4>

      {item.description && <p className="vo-eco-card-desc">{item.description}</p>}

      {item.applicability && (
        <div className="vo-eco-card-collapse">
          <button type="button" className="vo-eco-card-collapse-toggle" onClick={() => setAppOpen(o => !o)} aria-expanded={appOpen}>
            {appOpen ? "▾" : "▸"} Applicabilité projet
          </button>
          {appOpen && <div className="vo-eco-card-collapse-body">{item.applicability}</div>}
        </div>
      )}

      {item.install_hint && (
        <div className="vo-eco-card-collapse">
          <button type="button" className="vo-eco-card-collapse-toggle" onClick={() => setHintOpen(o => !o)} aria-expanded={hintOpen}>
            {hintOpen ? "▾" : "▸"} Comment l'installer / tester
          </button>
          {hintOpen && (
            <div className="vo-eco-card-collapse-body">
              <code>{item.install_hint}</code>
            </div>
          )}
        </div>
      )}

      {Array.isArray(item.tags) && item.tags.length > 0 && (
        <div className="vo-eco-card-tags">
          {item.tags.slice(0, 8).map(t => (
            <span key={t} className="vo-eco-tag">#{t}</span>
          ))}
        </div>
      )}

      <div className="vo-eco-card-foot">
        <div className="vo-eco-card-priority">
          <span className="vo-eco-card-priority-label">Priorité</span>
          {["high", "medium", "low"].map(p => (
            <button
              key={p}
              type="button"
              className={`vo-eco-pri-btn vo-eco-pri-btn--${p} ${item.user_priority === p ? "is-active" : ""}`}
              aria-pressed={item.user_priority === p}
              onClick={() => setPriority(p)}
            >{p === "high" ? "haute" : p === "medium" ? "moy." : "basse"}</button>
          ))}
        </div>

        <div className="vo-eco-card-status">
          {item.status === "active" ? (
            <button type="button" className="vo-eco-card-status-btn" onClick={() => setStatus("dismissed")}>
              Écarter
            </button>
          ) : (
            <button type="button" className="vo-eco-card-status-btn" onClick={() => setStatus("active")}>
              Réactiver
            </button>
          )}
          {item.status !== "active" && (
            <span className={`vo-eco-card-status-tag vo-eco-card-status-tag--${item.status}`}>
              {item.status === "dismissed" ? "écarté" : "archivé"}
            </span>
          )}
        </div>

        <textarea
          className={`vo-eco-card-notes ${dirty ? "is-dirty" : ""}`}
          placeholder="Note perso (enregistrée en quittant le champ)"
          aria-label={`Note sur ${item.name}`}
          value={notes}
          onChange={change}
          onBlur={save}
          rows={1}
        />
        <VOCardError error={error} />
      </div>
    </article>
  );
}

// Une section de cartes rendue par tranches (643 fiches, chacune avec un
// champ de note : tout rendre d'un coup pèse sur un téléphone).
function VOEcoSlice({ list, limit, onMore, render }) {
  const shown = list.slice(0, limit);
  const rest = list.length - shown.length;
  return (
    <>
      {shown.map(render)}
      {rest > 0 && (
        <button type="button" className="btn btn--ghost vo-more" onClick={onMore}>
          Afficher {Math.min(VO_PAGE, rest)} de plus ({rest} {rest > 1 ? "restantes" : "restante"})
        </button>
      )}
    </>
  );
}

// ─── Catalogue : vue en colonnes ───────────────────────────────
function CatalogueView({ items, pending, errors, onPatch, onAddManual, failed }) {
  const [typeFilter, setTypeFilter] = React.useState(() => voStoreGet("vo.eco.typeFilter", "all"));
  const [hideDismissed, setHideDismissed] = React.useState(() => voStoreGet("vo.eco.hideDismissed", "1") !== "0");
  const [tagFilter, setTagFilter] = React.useState([]);
  const [query, setQuery] = React.useState("");
  const [limits, setLimits] = React.useState({});

  React.useEffect(() => { voStoreSet("vo.eco.typeFilter", typeFilter); }, [typeFilter]);
  React.useEffect(() => { voStoreSet("vo.eco.hideDismissed", hideDismissed ? "1" : "0"); }, [hideDismissed]);
  // Nouveau filtre : on repart de la première tranche.
  React.useEffect(() => { setLimits({}); }, [typeFilter, hideDismissed, tagFilter, query]);

  const allTags = React.useMemo(() => {
    const m = new Map();
    items.forEach(it => (it.tags || []).forEach(t => m.set(t, (m.get(t) || 0) + 1)));
    return [...m.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  }, [items]);

  const q = query.trim().toLowerCase();
  const filtered = React.useMemo(() => items.filter(it => {
    if (hideDismissed && (it.status === "dismissed" || it.status === "archived")) return false;
    if (typeFilter !== "all" && it.type !== typeFilter) return false;
    if (tagFilter.length > 0 && !(it.tags || []).some(t => tagFilter.includes(t))) return false;
    if (q) {
      const hay = `${it.name || ""} ${it.slug || ""} ${it.vendor || ""} ${it.description || ""} ${(it.tags || []).join(" ")}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  }), [items, hideDismissed, typeFilter, tagFilter, q]);

  const sortFn = (a, b) => {
    if (!!a.is_pinned !== !!b.is_pinned) return a.is_pinned ? -1 : 1;
    const pa = VO_PRIORITY_ORDER[a.user_priority] ?? 99;
    const pb = VO_PRIORITY_ORDER[b.user_priority] ?? 99;
    if (pa !== pb) return pa - pb;
    return String(a.name).localeCompare(String(b.name));
  };

  const both     = filtered.filter(i => i.direction === "both").sort(sortFn);
  const inbound  = filtered.filter(i => i.direction === "inbound").sort(sortFn);
  const outbound = filtered.filter(i => i.direction === "outbound").sort(sortFn);
  const limitOf = (k) => limits[k] || VO_PAGE;
  const more = (k) => setLimits(l => ({ ...l, [k]: (l[k] || VO_PAGE) + VO_PAGE }));
  const shownCount = Math.min(both.length, limitOf("both")) + Math.min(inbound.length, limitOf("inbound")) + Math.min(outbound.length, limitOf("outbound"));
  const renderCard = (it) => (
    <VOEcoCard key={it.id} item={it} onPatch={onPatch} busy={!!pending[it.id]} error={errors[it.id]} />
  );

  if (failed && !items.length) {
    return (
      <div className="vo-empty" role="status">
        <p>Le catalogue n'a pas pu être chargé.</p>
        <p className="vo-empty-sub">Recharge l'onglet pour réessayer ; les deux autres vues restent utilisables.</p>
      </div>
    );
  }

  return (
    <div className="vo-catalogue">
      <div className="vo-catalogue-toolbar">
        <div className="vo-filters-group">
          <span className="vo-filters-label">Type</span>
          <button
            type="button"
            className={`pill ${typeFilter === "all" ? "is-active" : ""}`}
            aria-pressed={typeFilter === "all"}
            onClick={() => setTypeFilter("all")}
          >Tous</button>
          {VO_ECO_TYPES.map(t => (
            <button
              key={t.id}
              type="button"
              className={`pill ${typeFilter === t.id ? "is-active" : ""}`}
              aria-pressed={typeFilter === t.id}
              onClick={() => setTypeFilter(t.id)}
            >{t.label}</button>
          ))}
        </div>
        <input
          className="vo-pano-search vo-eco-search"
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Chercher un outil…"
          aria-label="Chercher dans le catalogue"
        />
        <label className="vo-filters-toggle">
          <input
            type="checkbox"
            checked={hideDismissed}
            onChange={(e) => setHideDismissed(e.target.checked)}
          />
          <span>Masquer écartés et archivés</span>
        </label>
        <button type="button" className="btn btn--primary vo-eco-add" onClick={onAddManual}>
          + Ajouter une intégration
        </button>
      </div>

      {allTags.length > 0 && (
        <div className="vo-eco-tags-bar">
          {allTags.slice(0, 16).map(([t, n]) => {
            const active = tagFilter.includes(t);
            return (
              <button
                key={t}
                type="button"
                className={`vo-eco-tag-chip ${active ? "is-active" : ""}`}
                aria-pressed={active}
                onClick={() => setTagFilter(prev => active ? prev.filter(x => x !== t) : [...prev, t])}
              >#{t} <span className="vo-eco-tag-count">{n}</span></button>
            );
          })}
          {tagFilter.length > 0 && (
            <button type="button" className="vo-eco-tag-clear" onClick={() => setTagFilter([])}>× effacer</button>
          )}
        </div>
      )}

      <div className="vo-eco-count" role="status">
        {shownCount} {shownCount > 1 ? "affichées" : "affichée"} sur {filtered.length} {filtered.length > 1 ? "correspondantes" : "correspondante"} · {items.length} au catalogue
      </div>

      {filtered.length === 0 ? (
        <div className="vo-empty">
          <p>Aucune intégration ne correspond à ces filtres.</p>
          <p className="vo-empty-sub">Élargis les filtres, change la recherche ou ajoute une intégration à la main.</p>
        </div>
      ) : (
        <>
          {both.length > 0 && (
            <section className="vo-eco-both">
              <div className="vo-eco-both-head">
                <h3 className="vo-eco-both-title">↔ Dans les deux sens</h3>
                <span className="vo-section-count">{both.length}</span>
              </div>
              <div className="vo-eco-both-list">
                <VOEcoSlice list={both} limit={limitOf("both")} onMore={() => more("both")} render={renderCard} />
              </div>
            </section>
          )}

          <div className="vo-eco-cols">
            {VO_DIRECTIONS.map(dir => {
              const list = dir.id === "inbound" ? inbound : outbound;
              return (
                <section key={dir.id} className={`vo-eco-col vo-eco-col--${dir.id}`}>
                  <div className="vo-eco-col-head">
                    <h3 className="vo-eco-col-title">{dir.label}</h3>
                    <span className="vo-section-count">{list.length}</span>
                    <p className="vo-eco-col-desc">{dir.desc}</p>
                  </div>
                  <div className="vo-eco-col-list">
                    {list.length === 0 ? (
                      <div className="vo-eco-col-empty">Aucune</div>
                    ) : (
                      <VOEcoSlice list={list} limit={limitOf(dir.id)} onMore={() => more(dir.id)} render={renderCard} />
                    )}
                  </div>
                </section>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}

// ─── Panorama : pastille prix (pleine / moitié / creuse) ───────
// La forme porte l'info, pas seulement la couleur : lisible en N&B et
// sans jugement de valeur (payant n'est pas "rouge = mauvais").
function VOPricingDot({ tier }) {
  return (
    <span
      className={`vo-pano-dot vo-pano-dot--${tier}`}
      title={VO_PRICING_LABEL[tier] || tier}
      aria-hidden="true"
    />
  );
}

function VOPanoCard({ item, onPatch, busy, error }) {
  const { notes, dirty, save, change } = useVONotes(item, "user_notes", onPatch);

  const togglePin = () => onPatch(item.id, { is_pinned: !item.is_pinned });
  const setPriority = (p) => onPatch(item.id, { user_priority: p === item.user_priority ? null : p });
  const setStatus = (s) => onPatch(item.id, { status: s });
  const href = voSafeHref(item.source_url);

  return (
    <article className={`vo-pano-card vo-pano-card--${item.status} ${item.is_pinned ? "vo-pano-card--pinned" : ""} ${busy ? "is-busy" : ""}`} aria-busy={busy ? "true" : "false"}>
      <div className="vo-pano-card-head">
        <h4 className="vo-pano-card-title">
          {href ? (
            <a href={href} target="_blank" rel="noopener noreferrer">{item.name}</a>
          ) : item.name}
        </h4>
        <button
          type="button"
          className={`vo-eco-pin ${item.is_pinned ? "is-active" : ""}`}
          onClick={togglePin}
          title={item.is_pinned ? "Désépingler" : "Épingler en haut"}
          aria-label={item.is_pinned ? `Désépingler ${item.name}` : `Épingler ${item.name}`}
          aria-pressed={!!item.is_pinned}
        >
          {item.is_pinned ? "★" : "☆"}
        </button>
      </div>

      <div className="vo-pano-price">
        <VOPricingDot tier={item.pricing_tier} />
        <span>{item.pricing_note || VO_PRICING_LABEL[item.pricing_tier]}</span>
      </div>

      {item.description && <p className="vo-pano-card-desc">{item.description}</p>}

      {item.meta_note && <div className="vo-pano-card-meta">{item.meta_note}</div>}

      {item.applicability && (
        <p className="vo-pano-card-why">
          <b>Chez toi&nbsp;:</b> {item.applicability}
        </p>
      )}

      {Array.isArray(item.tags) && item.tags.length > 0 && (
        <div className="vo-eco-card-tags">
          {item.tags.slice(0, 6).map(t => (
            <span key={t} className="vo-eco-tag">#{t}</span>
          ))}
        </div>
      )}

      <div className="vo-eco-card-foot">
        <div className="vo-eco-card-priority">
          <span className="vo-eco-card-priority-label">Priorité</span>
          {["high", "medium", "low"].map(p => (
            <button
              key={p}
              type="button"
              className={`vo-eco-pri-btn vo-eco-pri-btn--${p} ${item.user_priority === p ? "is-active" : ""}`}
              aria-pressed={item.user_priority === p}
              onClick={() => setPriority(p)}
            >{p === "high" ? "haute" : p === "medium" ? "moy." : "basse"}</button>
          ))}
        </div>

        <div className="vo-eco-card-status">
          {item.status === "active" ? (
            <button type="button" className="vo-eco-card-status-btn" onClick={() => setStatus("dismissed")}>
              Écarter
            </button>
          ) : (
            <button type="button" className="vo-eco-card-status-btn" onClick={() => setStatus("active")}>
              Réactiver
            </button>
          )}
          {item.status !== "active" && (
            <span className={`vo-eco-card-status-tag vo-eco-card-status-tag--${item.status}`}>
              {item.status === "dismissed" ? "écarté" : "archivé"}
            </span>
          )}
        </div>

        <textarea
          className={`vo-eco-card-notes ${dirty ? "is-dirty" : ""}`}
          placeholder="Note perso (enregistrée en quittant le champ)"
          aria-label={`Note sur ${item.name}`}
          value={notes}
          onChange={change}
          onBlur={save}
          rows={1}
        />
        <VOCardError error={error} />
      </div>
    </article>
  );
}

// ─── Panorama : vue par cas d'usage ────────────────────────────
function PanoramaView({ items, pending, errors, onPatch, failed }) {
  const [priceFilter, setPriceFilter] = React.useState(() => voStoreGet("vo.pano.price", "all"));
  const [zoneFilter, setZoneFilter] = React.useState(() => voStoreGet("vo.pano.zone", "all"));
  const [useCaseFilter, setUseCaseFilter] = React.useState(() => voStoreGet("vo.pano.useCase", "all"));
  const [hideDismissed, setHideDismissed] = React.useState(() => voStoreGet("vo.pano.hideDismissed", "1") !== "0");
  const [query, setQuery] = React.useState("");

  React.useEffect(() => { voStoreSet("vo.pano.price", priceFilter); }, [priceFilter]);
  React.useEffect(() => { voStoreSet("vo.pano.zone", zoneFilter); }, [zoneFilter]);
  React.useEffect(() => { voStoreSet("vo.pano.useCase", useCaseFilter); }, [useCaseFilter]);
  React.useEffect(() => { voStoreSet("vo.pano.hideDismissed", hideDismissed ? "1" : "0"); }, [hideDismissed]);

  const q = query.trim().toLowerCase();

  const filtered = React.useMemo(() => items.filter(it => {
    if (hideDismissed && it.status !== "active") return false;
    if (priceFilter !== "all" && it.pricing_tier !== priceFilter) return false;
    if (zoneFilter !== "all" && it.relevance !== zoneFilter) return false;
    if (useCaseFilter !== "all" && it.use_case !== useCaseFilter) return false;
    if (q) {
      const hay = `${it.name} ${it.description || ""} ${it.pricing_note || ""} ${it.meta_note || ""}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  }), [items, hideDismissed, priceFilter, zoneFilter, useCaseFilter, q]);

  const grouped = React.useMemo(() => {
    const out = {};
    VO_USE_CASES.forEach(u => { out[u.id] = []; });
    filtered.forEach(it => { (out[it.use_case] || (out[it.use_case] = [])).push(it); });
    Object.values(out).forEach(list => list.sort((a, b) => {
      if (!!b.is_pinned !== !!a.is_pinned) return b.is_pinned ? 1 : -1;
      return String(a.name).localeCompare(String(b.name));
    }));
    return out;
  }, [filtered]);

  // Les cas d'usage présents dans les données, pour ne pas proposer un filtre vide
  const presentUseCases = React.useMemo(
    () => VO_USE_CASES.filter(u => items.some(i => i.use_case === u.id)),
    [items]
  );

  if (failed && !items.length) {
    return (
      <div className="vo-empty" role="status">
        <p>Le panorama n'a pas pu être chargé.</p>
        <p className="vo-empty-sub">Recharge l'onglet pour réessayer ; les deux autres vues restent utilisables.</p>
      </div>
    );
  }

  return (
    <>
      <div className="vo-filters vo-filters--pano">
        <div className="vo-filters-group">
          <span className="vo-filters-label">Prix</span>
          <button type="button" className={`pill ${priceFilter === "all" ? "is-active" : ""}`} aria-pressed={priceFilter === "all"} onClick={() => setPriceFilter("all")}>Tous</button>
          {VO_PRICING.map(p => (
            <button
              key={p.id}
              type="button"
              className={`pill pill--dot ${priceFilter === p.id ? "is-active" : ""}`}
              aria-pressed={priceFilter === p.id}
              onClick={() => setPriceFilter(p.id)}
            ><VOPricingDot tier={p.id} />{p.label}</button>
          ))}
        </div>

        <div className="vo-filters-group">
          <span className="vo-filters-label">Terrain</span>
          {[
            { id: "all",     label: "Tout" },
            { id: "core",    label: "Le tien" },
            { id: "context", label: "Au-delà" },
          ].map(z => (
            <button
              key={z.id}
              type="button"
              className={`pill ${zoneFilter === z.id ? "is-active" : ""}`}
              aria-pressed={zoneFilter === z.id}
              onClick={() => setZoneFilter(z.id)}
            >{z.label}</button>
          ))}
        </div>

        <div className="vo-filters-group">
          <span className="vo-filters-label">Usage</span>
          <select
            className="vo-pano-select"
            value={useCaseFilter}
            onChange={(e) => setUseCaseFilter(e.target.value)}
            aria-label="Filtrer par cas d'usage"
          >
            <option value="all">Tous les cas d'usage</option>
            {presentUseCases.map(u => (
              <option key={u.id} value={u.id}>{u.label}</option>
            ))}
          </select>
        </div>

        <input
          className="vo-pano-search"
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Chercher un outil…"
          aria-label="Chercher un outil"
        />

        <label className="vo-filters-toggle">
          <input
            type="checkbox"
            checked={hideDismissed}
            onChange={(e) => setHideDismissed(e.target.checked)}
          />
          <span>Masquer écartés et archivés</span>
        </label>
      </div>

      {filtered.length === 0 ? (
        <div className="vo-empty">
          <p>Aucun outil ne correspond aux filtres.</p>
          <p className="vo-empty-sub">Élargis le prix, le terrain ou la recherche.</p>
        </div>
      ) : (
        VO_USE_CASES.map(uc => {
          const list = grouped[uc.id] || [];
          if (!list.length) return null;
          return (
            <section key={uc.id} className={`vo-pano-section vo-pano-section--${uc.zone}`}>
              <div className="vo-pano-section-head">
                <h3>{uc.label}</h3>
                <span className="vo-pano-section-count">{list.length}</span>
                <span className={`vo-pano-zone vo-pano-zone--${uc.zone}`}>
                  {uc.zone === "core" ? "ton terrain" : "au-delà"}
                </span>
              </div>
              {uc.note && <p className="vo-pano-section-note">{uc.note}</p>}
              <div className="vo-pano-grid">
                {list.map(it => (
                  <VOPanoCard key={it.id} item={it} onPatch={onPatch} busy={!!pending[it.id]} error={errors[it.id]} />
                ))}
              </div>
            </section>
          );
        })
      )}
    </>
  );
}

// ─── Modale « + Ajouter une intégration » ──────────────────────
function AddIntegrationModal({ open, onClose, onSave, busy, errMsg }) {
  const [name, setName] = React.useState("");
  const [direction, setDirection] = React.useState("inbound");
  const [type, setType] = React.useState("mcp_server");
  const [vendor, setVendor] = React.useState("");
  const [sourceUrl, setSourceUrl] = React.useState("");
  const [description, setDescription] = React.useState("");
  const [applicability, setApplicability] = React.useState("");
  const [installHint, setInstallHint] = React.useState("");
  const [tagsInput, setTagsInput] = React.useState("");
  const [slugCustom, setSlugCustom] = React.useState("");

  React.useEffect(() => {
    if (open) {
      setName(""); setDirection("inbound"); setType("mcp_server"); setVendor("");
      setSourceUrl(""); setDescription(""); setApplicability(""); setInstallHint("");
      setTagsInput(""); setSlugCustom("");
    }
  }, [open]);

  if (!open) return null;

  const computedSlug = voSlugify(slugCustom.trim() || name);
  const slugMissing = !!name.trim() && !computedSlug;

  const submit = (e) => {
    e?.preventDefault?.();
    if (!name.trim() || !description.trim() || !computedSlug) return;
    const tags = tagsInput
      .split(/[,\s]+/)
      .map(t => t.trim().toLowerCase().replace(/^#/, ""))
      .filter(Boolean);
    onSave({
      slug: computedSlug,
      name: name.trim(),
      direction,
      type,
      vendor: vendor.trim() || null,
      source_url: voSafeHref(sourceUrl.trim()),
      description: description.trim(),
      applicability: applicability.trim() || null,
      install_hint: installHint.trim() || null,
      tags,
    });
  };

  return (
    <div className="vo-modal-overlay" onClick={onClose}>
      <form
        className="vo-modal"
        onClick={(e) => e.stopPropagation()}
        onSubmit={submit}
        onKeyDown={(e) => { if (e.key === "Escape") { e.stopPropagation(); onClose(); } }}
        role="dialog"
        aria-modal="true"
        aria-labelledby="vo-modal-title"
      >
        <div className="vo-modal-head">
          <h3 id="vo-modal-title">+ Ajouter une intégration</h3>
          <button type="button" className="vo-modal-x" onClick={onClose} aria-label="Fermer">×</button>
        </div>

        <div className="vo-modal-body">
          <label className="vo-modal-field">
            <span>Nom *</span>
            <input value={name} onChange={(e) => setName(e.target.value)} placeholder="ex : MCP Slack" required autoFocus />
          </label>

          <label className="vo-modal-field">
            <span>Identifiant (déduit du nom si vide)</span>
            <input value={slugCustom} onChange={(e) => setSlugCustom(e.target.value)} placeholder={voSlugify(name) || "auto-généré"} />
          </label>
          {slugMissing && (
            <div className="vo-modal-err" role="alert">
              Le nom ne contient aucune lettre latine ni chiffre : saisis un identifiant (a-z, 0-9, tirets).
            </div>
          )}

          <div className="vo-modal-row">
            <label className="vo-modal-field">
              <span>Direction *</span>
              <select value={direction} onChange={(e) => setDirection(e.target.value)}>
                <option value="inbound">Entrant (se branche à Claude)</option>
                <option value="outbound">Sortant (utilise Claude)</option>
                <option value="both">Les deux</option>
              </select>
            </label>
            <label className="vo-modal-field">
              <span>Type *</span>
              <select value={type} onChange={(e) => setType(e.target.value)}>
                {VO_ECO_TYPES.map(t => <option key={t.id} value={t.id}>{t.label}</option>)}
              </select>
            </label>
          </div>

          <div className="vo-modal-row">
            <label className="vo-modal-field">
              <span>Éditeur</span>
              <input value={vendor} onChange={(e) => setVendor(e.target.value)} placeholder="Anthropic, Hamel, ..." />
            </label>
            <label className="vo-modal-field">
              <span>URL source</span>
              <input type="url" value={sourceUrl} onChange={(e) => setSourceUrl(e.target.value)} placeholder="https://..." />
            </label>
          </div>

          <label className="vo-modal-field">
            <span>Description *</span>
            <textarea value={description} onChange={(e) => setDescription(e.target.value)} rows={3} required />
          </label>

          <label className="vo-modal-field">
            <span>Applicabilité projet</span>
            <textarea value={applicability} onChange={(e) => setApplicability(e.target.value)} rows={2} placeholder="En quoi c'est utile au cockpit ou au métier ?" />
          </label>

          <label className="vo-modal-field">
            <span>Comment l'installer / tester</span>
            <input value={installHint} onChange={(e) => setInstallHint(e.target.value)} placeholder="ex : pip install xxx" />
          </label>

          <label className="vo-modal-field">
            <span>Tags (séparés par virgule ou espace)</span>
            <input value={tagsInput} onChange={(e) => setTagsInput(e.target.value)} placeholder="rag, monitoring, jira" />
          </label>

          {errMsg && <div className="vo-modal-err" role="alert">{errMsg}</div>}
        </div>

        <div className="vo-modal-foot">
          <button type="button" className="btn btn--ghost" onClick={onClose}>Annuler</button>
          <button type="submit" className="btn btn--primary" disabled={busy || !name.trim() || !description.trim() || !computedSlug}>
            {busy ? "Enregistrement…" : "Ajouter"}
          </button>
        </div>
      </form>
    </div>
  );
}

// Phrase de fraîcheur d'une vue, tirée de la date de son dernier relevé.
function VOFreshLine({ fresh, what, staleText }) {
  if (!fresh || !fresh.date_label) {
    return <p className="vo-fresh">Aucune date de relevé dans les données {what}.</p>;
  }
  return (
    <p className={`vo-fresh ${fresh.stale ? "is-stale" : ""}`} role={fresh.stale ? "status" : undefined}>
      Dernier relevé {what} le {fresh.date_label}{fresh.age_label ? `, ${fresh.age_label}` : ""}.
      {fresh.stale ? ` ${staleText}` : ""}
    </p>
  );
}

// ═══════════════════════════════════════════════════════════════
// MAIN PANEL
// ═══════════════════════════════════════════════════════════════
function PanelVeilleOutils({ data, onNavigate }) {
  const VO = window.VEILLE_OUTILS_DATA || {};
  const failed = VO.failed || {};
  const [items, setItems] = React.useState(() => (Array.isArray(VO.items) ? VO.items : []));
  const [eco, setEco] = React.useState(() => (Array.isArray(VO.ecosystem) ? VO.ecosystem : []));
  const [pano, setPano] = React.useState(() => (Array.isArray(VO.panorama) ? VO.panorama : []));

  const [tab, setTab] = React.useState(() => {
    const t = voStoreGet("vo.tab", "catalogue");
    return VO_TABS.includes(t) ? t : "catalogue";
  });
  const [hideDone, setHideDone] = React.useState(() => voStoreGet("vo.hideDone", "1") !== "0");
  const [priFilter, setPriFilter] = React.useState(() => voStoreGet("vo.priFilter", "all"));
  const [pending, setPending] = React.useState({});
  const [errors, setErrors] = React.useState({});
  const queues = React.useRef({});

  // Modale « + Ajouter une intégration »
  const [modalOpen, setModalOpen] = React.useState(false);
  const [modalBusy, setModalBusy] = React.useState(false);
  const [modalErr, setModalErr] = React.useState(null);

  React.useEffect(() => { voStoreSet("vo.tab", tab); }, [tab]);
  React.useEffect(() => { voStoreSet("vo.hideDone", hideDone ? "1" : "0"); }, [hideDone]);
  React.useEffect(() => { voStoreSet("vo.priFilter", priFilter); }, [priFilter]);

  // ── Veille : filtrage / tri (relevé le plus récent d'abord) ─
  const filtered = React.useMemo(() => items.filter(it => {
    if (hideDone && (it.status === "applied" || it.status === "dismissed")) return false;
    if (priFilter !== "all" && it.priority !== priFilter) return false;
    return true;
  }).sort((a, b) => {
    const ra = String(a.run_date || ""), rb = String(b.run_date || "");
    if (ra !== rb) return rb.localeCompare(ra);
    const pa = VO_PRIORITY_ORDER[a.priority] ?? 99;
    const pb = VO_PRIORITY_ORDER[b.priority] ?? 99;
    if (pa !== pb) return pa - pb;
    const ea = VO_EFFORT_ORDER[a.effort] ?? 99;
    const eb = VO_EFFORT_ORDER[b.effort] ?? 99;
    if (ea !== eb) return ea - eb;
    return String(a.title).localeCompare(String(b.title));
  }), [items, hideDone, priFilter]);

  const byCategory = React.useMemo(() => {
    const out = {};
    VO_CATEGORIES.forEach(c => { out[c.id] = []; });
    filtered.forEach(it => { if (out[it.category]) out[it.category].push(it); });
    return out;
  }, [filtered]);

  // ── Chiffres de l'en-tête (par vue) ─────────────────────────
  const veilleStats = React.useMemo(() => ({
    total: items.length,
    newCount: items.filter(i => i.status === "new").length,
    highCount: items.filter(i => i.priority === "high" && i.status !== "applied" && i.status !== "dismissed").length,
    appliedCount: items.filter(i => i.status === "applied").length,
  }), [items]);

  const ecoStats = React.useMemo(() => {
    const active = eco.filter(i => i.status === "active");
    return {
      total: active.length,
      inboundCount: active.filter(i => i.direction === "inbound").length,
      outboundCount: active.filter(i => i.direction === "outbound").length,
      pinnedCount: active.filter(i => i.is_pinned).length,
    };
  }, [eco]);

  const panoStats = React.useMemo(() => {
    const active = pano.filter(i => i.status === "active");
    return {
      total: active.length,
      freeCount: active.filter(i => i.pricing_tier === "free").length,
      coreCount: active.filter(i => i.relevance === "core").length,
      pinnedCount: active.filter(i => i.is_pinned).length,
    };
  }, [pano]);

  const freshVeille = voFreshness(VO.last_run, VO_STALE_DAYS.veille);
  const freshEco = voFreshness(VO.eco_last_seen, VO_STALE_DAYS.catalogue);
  const freshPano = voFreshness(VO.pano_last_seen, VO_STALE_DAYS.panorama);

  // ── Écritures ───────────────────────────────────────────────
  // Une file par carte : un geste ne part qu'après le précédent, aucun
  // n'est jeté (une note puis un statut cliqué aussitôt : les deux partent).
  const enqueue = (id, fn) => {
    const run = (queues.current[id] || Promise.resolve()).then(fn, fn);
    queues.current[id] = run.catch(() => {});
    return run;
  };

  const writeRow = async ({ table, cacheKey, listKey, setList, id, patch, onSuccess }) => {
    if (!window.sb || !window.SUPABASE_URL) {
      setErrors(e => ({ ...e, [id]: "Hors connexion : rien n'a été enregistré." }));
      return false;
    }
    setPending(p => ({ ...p, [id]: (p[id] || 0) + 1 }));
    try {
      if (typeof window.sb.freshHeaders === "function") {
        try { await window.sb.freshHeaders(); } catch {}
      }
      const url = `${window.SUPABASE_URL}/rest/v1/${table}?id=eq.${encodeURIComponent(id)}`;
      const r = await window.sb.patchJSON(url, patch);
      if (!r || !r.ok) throw new Error("patch " + (r ? r.status : "?"));
      // Copie, jamais de mutation en place : l'écran suit l'écriture.
      setList(prev => {
        const next = prev.map(i => (i.id === id ? { ...i, ...patch } : i));
        if (window.VEILLE_OUTILS_DATA) window.VEILLE_OUTILS_DATA[listKey] = next;
        return next;
      });
      // Retour sur l'onglet : relire la base plutôt que le cache d'avant l'écriture.
      const dl = window.cockpitDataLoader;
      if (dl && typeof dl.invalidateCache === "function") dl.invalidateCache(cacheKey);
      setErrors(e => { if (!e[id]) return e; const n = { ...e }; delete n[id]; return n; });
      try { onSuccess && onSuccess(); } catch {}
      return true;
    } catch (e) {
      console.error(`[veille-outils] ${table}`, e);
      setErrors(er => ({ ...er, [id]: "Échec de l'enregistrement : rien n'a été modifié, réessaie." }));
      return false;
    } finally {
      setPending(p => {
        const n = { ...p };
        const c = (n[id] || 1) - 1;
        if (c <= 0) delete n[id]; else n[id] = c;
        return n;
      });
    }
  };

  const patchItem = (id, patch) => enqueue(id, () => writeRow({
    table: "claude_veille", cacheKey: "veille_outils", listKey: "items", setList: setItems, id, patch,
    onSuccess: () => {
      if (!window.track) return;
      if (patch.status) window.track("veille_outils_status_changed", { id, to: patch.status });
      if (patch.notes !== undefined) window.track("veille_outils_notes_saved", { id });
    },
  }));

  const patchEcoItem = (id, patch) => enqueue(id, () => writeRow({
    table: "claude_ecosystem", cacheKey: "claude_ecosystem", listKey: "ecosystem", setList: setEco, id, patch,
    onSuccess: () => {
      const evt = patch.is_pinned !== undefined ? "ecosystem_pin_toggled"
                : patch.status ? "ecosystem_status_changed"
                : patch.user_priority !== undefined ? "ecosystem_priority_set"
                : patch.user_notes !== undefined ? "ecosystem_notes_saved"
                : "ecosystem_patched";
      window.track && window.track(evt, { id });
    },
  }));

  const patchPanoItem = (id, patch) => enqueue(id, () => writeRow({
    table: "ai_landscape", cacheKey: "ai_landscape", listKey: "panorama", setList: setPano, id, patch,
    onSuccess: () => {
      const evt = patch.is_pinned !== undefined ? "panorama_pin_toggled"
                : patch.status ? "panorama_status_changed"
                : patch.user_priority !== undefined ? "panorama_priority_set"
                : patch.user_notes !== undefined ? "panorama_notes_saved"
                : "panorama_patched";
      window.track && window.track(evt, { id });
    },
  }));

  // ── Ajout manuel au catalogue ───────────────────────────────
  const addEcoManual = async (payload) => {
    if (!window.sb || !window.SUPABASE_URL) {
      setModalErr("Hors connexion : l'intégration n'a pas été ajoutée.");
      return;
    }
    setModalBusy(true);
    setModalErr(null);
    try {
      if (typeof window.sb.freshHeaders === "function") {
        try { await window.sb.freshHeaders(); } catch {}
      }
      const today = new Date().toISOString().slice(0, 10);
      const rows = await window.sb.postJSON(`${window.SUPABASE_URL}/rest/v1/claude_ecosystem`, {
        ...payload,
        added_date: today,
        last_seen: today,
      });
      const row = Array.isArray(rows) ? rows[0] : rows;
      if (row && row.id) {
        setEco(prev => {
          const next = [row, ...prev];
          if (window.VEILLE_OUTILS_DATA) window.VEILLE_OUTILS_DATA.ecosystem = next;
          return next;
        });
        const dl = window.cockpitDataLoader;
        if (dl && typeof dl.invalidateCache === "function") dl.invalidateCache("claude_ecosystem");
        try { window.track && window.track("ecosystem_added_manual", { slug: payload.slug }); } catch {}
        setModalOpen(false);
      } else {
        setModalErr("La base n'a rien renvoyé : l'ajout n'est pas confirmé.");
      }
    } catch (e) {
      const msg = String(e && e.message ? e.message : e);
      // postJSON rend le code HTTP : 409 = identifiant (slug) déjà pris.
      if (/\b409\b/.test(msg) || msg.includes("23505") || msg.toLowerCase().includes("duplicate")) {
        setModalErr(`L'identifiant « ${payload.slug} » existe déjà : choisis-en un autre.`);
      } else if (/\b401\b|\b403\b/.test(msg)) {
        setModalErr("Session expirée ou droits insuffisants : recharge la page puis réessaie.");
      } else {
        setModalErr("Échec de l'ajout (" + msg.slice(0, 80) + "), réessaie.");
      }
    } finally {
      setModalBusy(false);
    }
  };

  const tabs = [
    { id: "veille", label: "Veille Claude", count: veilleStats.total },
    { id: "catalogue", label: "Catalogue écosystème", count: ecoStats.total },
    { id: "panorama", label: "Panorama", count: panoStats.total },
  ];

  // ── Rendu ───────────────────────────────────────────────────
  return (
    <div className="panel-page" data-screen-label="Veille outils">
      {/* EN-TÊTE */}
      <div className="panel-hero">
        <div className="panel-hero-eyebrow">
          {tab === "veille" && <>Veille Claude · {freshVeille.date_label ? `relevé du ${freshVeille.date_label}` : "aucun relevé"}</>}
          {tab === "catalogue" && <>Catalogue écosystème · {ecoStats.total} {ecoStats.total > 1 ? "intégrations actives" : "intégration active"}</>}
          {tab === "panorama" && <>Panorama IA · {panoStats.total} outils{freshPano.date_label ? ` · relevé du ${freshPano.date_label}` : ""}</>}
        </div>
        <h1 className="panel-hero-title">
          {tab === "veille" && (
            <>Ce qui a bougé côté <em>Claude</em>.<br/>Trié pour toi, pas pour le bruit.</>
          )}
          {tab === "catalogue" && (
            <>L'<em>écosystème</em> qui se branche à Claude.<br/>Et où Claude se branche.</>
          )}
          {tab === "panorama" && (
            <>Le marché, rangé par <em>usage</em>.<br/>Et par ce qu'il coûte vraiment.</>
          )}
        </h1>
        <p className="panel-hero-sub">
          {tab === "veille" && "Nouveautés de Claude Code et Cowork, skills, MCP, retours d'expérience : chaque piste est classée en 4 rubriques, avec sa recette d'application, pour décider vite ce que tu appliques."}
          {tab === "catalogue" && "Les outils qui se branchent à Claude (entrants) et ceux où Claude sert de moteur (sortants), avec la commande pour les installer. Tes ajouts manuels le complètent."}
          {tab === "panorama" && "Le marché IA au-delà de Claude, rangé par cas d'usage et par modèle économique. Chaque outil porte son prix en clair, et la distinction entre ton terrain direct et ce qu'il faut simplement savoir situer."}
        </p>
        {tab === "veille" && (
          <VOFreshLine fresh={freshVeille} what="de la veille"
            staleText="Rien de plus récent n'est arrivé depuis : lis ce stock comme une archive datée, pas comme l'actualité de la semaine." />
        )}
        {tab === "catalogue" && (
          <VOFreshLine fresh={freshEco} what="du catalogue"
            staleText="Il n'a pas été rafraîchi depuis : vérifie qu'un outil existe encore avant de l'installer." />
        )}
        {tab === "panorama" && (
          <VOFreshLine fresh={freshPano} what="du panorama"
            staleText="Les prix changent vite : vérifie-les sur le site de l'éditeur avant de t'engager." />
        )}

        {/* Bascule entre les vues */}
        <div className="vo-tabs" role="group" aria-label="Vues de la veille outils">
          {tabs.map(t => (
            <button
              key={t.id}
              type="button"
              aria-pressed={tab === t.id}
              className={`vo-tab ${tab === t.id ? "is-active" : ""}`}
              onClick={() => setTab(t.id)}
            >
              {t.label}
              <span className="vo-tab-count">{t.count}</span>
            </button>
          ))}
        </div>

        {/* Chiffres de la vue */}
        {tab === "veille" ? (
          <div className="vo-herometa">
            <div className="vo-herometa-stat">
              <span className="vo-herometa-val">{veilleStats.total}</span>
              <span>pistes au total</span>
            </div>
            <div className="vo-herometa-stat">
              <span className="vo-herometa-val vo-herometa-val--new">{veilleStats.newCount}</span>
              <span>jamais triées</span>
            </div>
            <div className="vo-herometa-stat">
              <span className="vo-herometa-val vo-herometa-val--high">{veilleStats.highCount}</span>
              <span>priorité haute en attente</span>
            </div>
            <div className="vo-herometa-stat">
              <span className="vo-herometa-val">{veilleStats.appliedCount}</span>
              <span>appliquées</span>
            </div>
          </div>
        ) : tab === "catalogue" ? (
          <div className="vo-herometa">
            <div className="vo-herometa-stat">
              <span className="vo-herometa-val">{ecoStats.total}</span>
              <span>actives</span>
            </div>
            <div className="vo-herometa-stat">
              <span className="vo-herometa-val vo-herometa-val--new">{ecoStats.inboundCount}</span>
              <span>↘ entrantes</span>
            </div>
            <div className="vo-herometa-stat">
              <span className="vo-herometa-val vo-herometa-val--high">{ecoStats.outboundCount}</span>
              <span>↗ sortantes</span>
            </div>
            <div className="vo-herometa-stat">
              <span className="vo-herometa-val">{ecoStats.pinnedCount}</span>
              <span>épinglées</span>
            </div>
          </div>
        ) : (
          <div className="vo-herometa">
            <div className="vo-herometa-stat">
              <span className="vo-herometa-val">{panoStats.total}</span>
              <span>outils recensés</span>
            </div>
            <div className="vo-herometa-stat">
              <span className="vo-herometa-val vo-herometa-val--new">{panoStats.freeCount}</span>
              <span>gratuits sans réserve</span>
            </div>
            <div className="vo-herometa-stat">
              <span className="vo-herometa-val vo-herometa-val--high">{panoStats.coreCount}</span>
              <span>sur ton terrain</span>
            </div>
            <div className="vo-herometa-stat">
              <span className="vo-herometa-val">{panoStats.pinnedCount}</span>
              <span>épinglés</span>
            </div>
          </div>
        )}
      </div>

      {/* CONTENU DE LA VUE */}
      {tab === "veille" ? (
        failed.veille && !items.length ? (
          <div className="vo-empty" role="status">
            <p>La veille n'a pas pu être chargée.</p>
            <p className="vo-empty-sub">Recharge l'onglet pour réessayer ; les deux autres vues restent utilisables.</p>
          </div>
        ) : (
          <>
            <VOSummaryHero summary={VO.summary} lastRun={VO.last_run} />

            <div className="vo-filters">
              <div className="vo-filters-group">
                <span className="vo-filters-label">Priorité</span>
                {[
                  { id: "all",    label: "Toutes" },
                  { id: "high",   label: "Haute" },
                  { id: "medium", label: "Moyenne" },
                  { id: "low",    label: "Basse" },
                ].map(p => (
                  <button
                    key={p.id}
                    type="button"
                    className={`pill ${priFilter === p.id ? "is-active" : ""}`}
                    aria-pressed={priFilter === p.id}
                    onClick={() => setPriFilter(p.id)}
                  >{p.label}</button>
                ))}
              </div>
              <label className="vo-filters-toggle">
                <input
                  type="checkbox"
                  checked={hideDone}
                  onChange={(e) => setHideDone(e.target.checked)}
                />
                <span>Masquer appliquées et écartées</span>
              </label>
            </div>

            {filtered.length === 0 ? (
              <div className="vo-empty">
                <p>{items.length ? "Aucune piste ne correspond aux filtres." : "Aucune piste de veille en base."}</p>
                {items.length > 0 && <p className="vo-empty-sub">Élargis la priorité ou affiche les pistes déjà traitées.</p>}
              </div>
            ) : (
              VO_CATEGORIES.map(cat => (
                <VOSection
                  key={cat.id}
                  category={cat}
                  items={byCategory[cat.id] || []}
                  onPatch={patchItem}
                  pending={pending}
                  errors={errors}
                />
              ))
            )}
          </>
        )
      ) : tab === "catalogue" ? (
        <CatalogueView
          items={eco}
          pending={pending}
          errors={errors}
          onPatch={patchEcoItem}
          onAddManual={() => { setModalErr(null); setModalOpen(true); }}
          failed={!!failed.ecosystem}
        />
      ) : (
        <PanoramaView
          items={pano}
          pending={pending}
          errors={errors}
          onPatch={patchPanoItem}
          failed={!!failed.panorama}
        />
      )}

      <AddIntegrationModal
        open={modalOpen}
        busy={modalBusy}
        errMsg={modalErr}
        onClose={() => setModalOpen(false)}
        onSave={addEcoManual}
      />
    </div>
  );
}

window.PanelVeilleOutils = PanelVeilleOutils;
