// ═══════════════════════════════════════════════════════════════
// PANEL SANTÉ : l'état de la machinerie du cockpit, par domaine.
//
// Aucun fetch au montage : pipeline_health est chargée en entier et sans
// filtre par bootTier1 (cf. cockpit/lib/data-loader.js). Le relevé est un
// rendu pur. Seule exception, à la demande : l'export « Mes données, chez
// moi », qui lit les tables du périmètre de sauvegarde avec la session de
// l'utilisateur et les enregistre sur l'appareil.
//
// Toute la logique (rendus, âges, phrases d'effet, groupement, périmètre et
// filtre de l'export) vit dans cockpit/lib/sante-view.js, testée sous node.
// Ici, du JSX et les appels réseau de l'export.
// ═══════════════════════════════════════════════════════════════

const { useState: useSaState } = React;

// Une section au vert se replie sur son titre : un jour normal, la page tient
// en sept lignes. Une section dégradée s'ouvre AU MONTAGE quel que soit l'état
// mémorisé, sinon on peut fermer une panne et ne plus jamais la revoir. Mais
// seulement au montage : après quoi le pli de l'utilisateur fait autorité pour
// le reste de la session. Un chevron qui ne répond pas est un bouton cassé, et
// « la mémoire ne doit pas cacher une panne » ne veut pas dire « on ne peut
// plus jamais replier ». La panne se rouvre d'elle-même à la visite suivante.
const SA_OPEN_KEY = "cockpit-sante-open";

function saReadOpen() {
  try { return JSON.parse(localStorage.getItem(SA_OPEN_KEY) || "{}"); }
  catch (e) { return {}; }
}
function saWriteOpen(state) {
  try { localStorage.setItem(SA_OPEN_KEY, JSON.stringify(state)); } catch (e) {}
}

function SaVerdict({ verdict }) {
  const V = window.santeView;
  // L'heure, pas seulement le jour : entre 24 h et 48 h, « le 19 août » ne dit
  // pas si le contrôle du jour a tourné. Sur une page dont le sujet est la
  // fraîcheur, c'est précisément la question.
  const fmtDate = (ms) => new Date(ms).toLocaleString("fr-FR", {
    day: "numeric", month: "long", hour: "2-digit", minute: "2-digit",
  });

  if (verdict.empty) {
    // « n'a jamais écrit » serait une affirmation invérifiable ici : le fetch
    // de bootTier1 est en `.catch(() => [])`, un échec réseau produit le même
    // tableau vide qu'une table neuve. On dit ce qu'on sait.
    return (
      <aside className="sa-verdict is-empty" role="status">
        <div className="sa-verdict-head">
          <Icon name="plug" size={15} stroke={1.75} />
          <span className="sa-verdict-kicker">Aucun relevé</span>
        </div>
        <p className="sa-verdict-lede">
          Aucun relevé n'a pu être lu : soit le contrôle de santé n'a encore rien
          écrit, soit la lecture a échoué. Rien ne permet de dire que tout va bien,
          ni le contraire.
        </p>
      </aside>
    );
  }

  const tone = V.verdictTone(verdict);
  return (
    <aside className={`sa-verdict is-${tone}`} role="status" aria-label="Santé du cockpit">
      <div className="sa-verdict-head">
        <Icon name="plug" size={15} stroke={1.75} />
        <span className="sa-verdict-kicker">{V.verdictKicker(verdict)}</span>
        <span className="sa-verdict-count">{V.verdictCount(verdict)}</span>
      </div>
      {verdict.checkStale && (
        <p className="sa-verdict-warn">
          Le contrôle de santé n'a pas tourné depuis plus de 48 h : dernier relevé le{" "}
          {fmtDate(verdict.lastCheck)}. Tout ce qui suit peut être faux.
        </p>
      )}
      {!verdict.checkStale && verdict.lastCheck && (
        <p className="sa-verdict-lede">Dernier contrôle le {fmtDate(verdict.lastCheck)}.</p>
      )}
      {/* Un run rouge dont les données sont fraîches n'est pas une panne
          visible : le bandeau du Brief ne le montre pas. C'est ici qu'on le dit. */}
      {verdict.redRuns > 0 && !verdict.degraded && (
        <p className="sa-verdict-lede">
          {verdict.redRuns === 1
            ? "Un pipeline échoue, mais ses données arrivent encore : rien n'est figé à l'écran. Sa ligne dit quoi réparer."
            : `${verdict.redRuns} pipelines échouent, mais leurs données arrivent encore : rien n'est figé à l'écran. Leurs lignes disent quoi réparer.`}
        </p>
      )}
      {/* Principe 4 : « Tout tourne » ne doit pas s'étendre aux briques dont la
          fraîcheur n'est mesurée par personne. Leur vert ne prouve rien : c'est
          très exactement l'angle mort que cet onglet existe pour supprimer. */}
      {verdict.unmeasured > 0 && (
        <p className="sa-verdict-lede">
          {verdict.unmeasured === 1
            ? "Une brique n'est mesurée sur aucune fraîcheur : son vert ne prouve rien."
            : `${verdict.unmeasured} briques ne sont mesurées sur aucune fraîcheur : leur vert ne prouve rien.`}
        </p>
      )}
    </aside>
  );
}

function SaRow({ row, nav, now, sectionDegraded }) {
  const V = window.santeView;
  const render = V.renderOf(row);
  const age = V.fmtAge(row, now);
  // Gabarit unique, partagé avec la phrase de section : la ligne ne la porte
  // que lorsque la section ne l'agrège pas (cf. sante-view.js::rowSummary).
  const effect = V.rowSummary(row, nav, sectionDegraded);
  // Cause et geste : pour une alarme, un run rouge, ou une pause (dont le
  // geste est une reprise, pas une réparation).
  const detail = V.rowDetail(row);

  return (
    <div className={`sa-row is-${render}`}>
      <div className="sa-row-head">
        <span className="sa-dot" aria-hidden="true" />
        <span className="sa-name">{row.label}</span>
        <span className="sa-state">{V.RENDER_LABELS[render]}</span>
        <span className="sa-age">
          {render === "unknown_freshness" ? "–" : (age || "–")}
        </span>
        {row.last_run_url ? (
          <a className="sa-link" href={row.last_run_url} target="_blank" rel="noopener noreferrer"
             title={`Voir le dernier run : ${row.label}`}
             aria-label={`Voir le dernier run : ${row.label}`}>
            <Icon name="arrow_right" size={13} stroke={2} />
          </a>
        ) : <span className="sa-link is-empty" aria-hidden="true" />}
      </div>

      {detail && detail.cause && <p className="sa-cause">{detail.cause}</p>}
      {effect && <p className="sa-effect">{effect}</p>}
      {detail && detail.fix && (
        <p className="sa-fix">
          <span className="sa-fix-arrow" aria-hidden="true">→</span>{" "}
          {detail.fixLabel && <span className="sa-fix-label">{detail.fixLabel} : </span>}
          {detail.fix}
        </p>
      )}
    </div>
  );
}

function SaSection({ section, nav, now, open, onToggle }) {
  const V = window.santeView;
  const summary = V.sectionSummary(section.rows, nav);
  // Une seule chaîne pour l'œil et pour le lecteur d'écran : deux formulations
  // divergent dès qu'on en modifie une, et c'est l'aria qui perd.
  const state = V.sectionStateLabel(section);
  const tone = section.degraded ? "is-degraded" : (section.redRuns ? "is-watch" : "");

  return (
    <section className={`sa-section ${tone}`}>
      <button className="sa-section-head" onClick={onToggle}
              aria-expanded={open} aria-label={`${section.label}, ${state}`}>
        <Icon name={open ? "chevron_down" : "chevron_right"} size={14} stroke={2} />
        <h2 className="sa-section-title">{section.label}</h2>
        <span className="sa-section-state">{state}</span>
      </button>
      {summary && <p className="sa-section-summary">{summary}</p>}
      {open && (
        <div className="sa-section-body">
          {section.rows.map(r => (
            <SaRow key={r.pipeline_id} row={r} nav={nav} now={now}
                   sectionDegraded={section.degraded} />
          ))}
        </div>
      )}
    </section>
  );
}

// ── Mes données, chez moi ─────────────────────────────────────────
// La sauvegarde automatique est arrêtée (et son ancien canal était public).
// Ce bouton fait une copie COMPLÈTE du périmètre de sauvegarde, lue avec la
// session de l'utilisateur (donc soumise à la RLS, comme tout le cockpit), et
// l'enregistre sur l'appareil. Rien ne transite par un tiers : la seule trace
// envoyée est un événement de télémétrie qui ne porte que des compteurs.
const SA_EXPORT_LANES = 3;   // tables lues en parallèle : assez pour aller vite, pas assez pour saturer

function saReadExportLast() {
  try {
    const raw = localStorage.getItem(window.santeView.EXPORT_STORAGE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch (e) { return null; }
}
function saWriteExportLast(rec) {
  try { localStorage.setItem(window.santeView.EXPORT_STORAGE_KEY, JSON.stringify(rec)); } catch (e) {}
}

// Session présente et jeton renouvelé. Sans session, la RLS rendrait des
// tables vides SANS erreur : un fichier vide qui se croirait complet.
async function saExportReady() {
  const sb = window.sb;
  if (!sb || !window.SUPABASE_URL || typeof fetch !== "function") {
    return "Export indisponible : le cockpit n'est pas relié à la base (mode démo).";
  }
  try {
    const auth = sb.client && sb.client.auth;
    if (auth && typeof auth.getSession === "function") {
      const res = await auth.getSession();
      if (!res || !res.data || !res.data.session) {
        return "Aucune session ouverte : reconnecte-toi, puis relance la copie.";
      }
    }
    if (typeof sb.freshHeaders === "function") await sb.freshHeaders();
  } catch (e) {
    return "Session illisible : recharge la page, puis relance la copie.";
  }
  return null;
}

// Toutes les lignes d'une table, page par page. Le serveur annonce le total
// (Prefer: count=exact) : une table lue à moitié est une ERREUR, jamais un
// fichier qui se croirait complet.
const SA_EXPORT_MAX_PAGES = 500;   // 500 000 lignes par table : très au-delà du réel, garde-fou anti-boucle

async function saFetchExportTable(table, order) {
  const V = window.santeView;
  const rows = [];
  let total = null;
  let previousFirst = null;
  for (let pageNo = 0; ; pageNo++) {
    if (pageNo >= SA_EXPORT_MAX_PAGES) throw new Error("pagination sans fin");
    const url = window.SUPABASE_URL + "/rest/v1/" + table + "?" +
                V.exportPageQuery(order, rows.length, V.EXPORT_PAGE_SIZE);
    const res = await fetch(url, { headers: { ...window.sb.headers, Prefer: "count=exact" } });
    if (!res.ok) throw new Error("erreur " + res.status);
    const page = await res.json();
    if (!Array.isArray(page)) throw new Error("réponse inattendue");
    const range = V.parseContentRange(res.headers && res.headers.get("content-range"));
    if (range && range.total != null) total = range.total;
    // Un serveur qui ignorerait le décalage renverrait la même page sans fin.
    const first = page.length ? JSON.stringify(page[0]) : null;
    if (first !== null && first === previousFirst) throw new Error("pagination ignorée par le serveur");
    previousFirst = first;
    for (const r of page) rows.push(r);
    if (V.pageIsLast(page.length, rows.length, total)) break;
  }
  if (total != null && rows.length !== total) {
    throw new Error(rows.length + " lignes lues sur " + total);
  }
  return rows;
}

async function saExportAll(onProgress) {
  const V = window.santeView;
  const plan = Object.entries(V.EXPORT_TABLES);
  const tables = {}, redacted = {}, failed = [];
  let next = 0, done = 0;
  async function lane() {
    while (next < plan.length) {
      const [table, order] = plan[next++];
      try {
        const r = V.redactRows(table, await saFetchExportTable(table, order));
        tables[table] = r.rows;
        if (r.removed.length) redacted[table] = r.removed;
      } catch (e) {
        failed.push({ table, error: String((e && e.message) || e) });
      }
      done++;
      onProgress(done, plan.length);
    }
  }
  await Promise.all(Array.from({ length: Math.min(SA_EXPORT_LANES, plan.length) }, lane));
  const rank = (t) => plan.findIndex(p => p[0] === t);
  failed.sort((a, b) => rank(a.table) - rank(b.table));
  return { tables, redacted, failed };
}

function saDownload(text, name) {
  const blob = new Blob([text], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  // Assez tard pour que Safari iOS ait lu le fichier avant la révocation.
  setTimeout(() => URL.revokeObjectURL(url), 30000);
  return blob.size;
}

function SaExport() {
  const V = window.santeView;
  const [last, setLast] = useSaState(() => saReadExportLast());
  const [job, setJob] = useSaState({ phase: "idle", done: 0, total: 0, message: null });
  const running = job.phase === "running";
  const linked = !!(window.sb && window.SUPABASE_URL);
  const reminder = V.exportReminder(last, Date.now());

  async function start() {
    if (running) return;
    const blocked = await saExportReady();
    if (blocked) { setJob({ phase: "error", done: 0, total: 0, message: blocked }); return; }
    const total = Object.keys(V.EXPORT_TABLES).length;
    const startedAt = Date.now();
    setJob({ phase: "running", done: 0, total, message: null });
    try {
      const res = await saExportAll((done, n) =>
        setJob(j => (j.phase === "running" ? { ...j, done, total: n } : j)));
      if (Object.keys(res.tables).length === 0) {
        const first = res.failed[0];
        setJob({ phase: "error", done: total, total, message:
          "Aucune table n'a pu être lue" + (first ? " (" + first.error + ")" : "") +
          " : rien n'a été enregistré. Recharge la page et réessaie." });
        return;
      }
      const envelope = V.buildExportEnvelope({
        tables: res.tables, redacted: res.redacted, failed: res.failed,
        startedAt, finishedAt: Date.now(),
      });
      const bytes = saDownload(JSON.stringify(envelope), V.exportFileName(new Date(), envelope.complete));
      if (envelope.complete) {
        const rec = { at: envelope.exported_at, bytes, rows: envelope.rows_total, tables: envelope.tables_count };
        saWriteExportLast(rec);
        setLast(rec);
      }
      setJob({ phase: envelope.complete ? "done" : "partial", done: total, total,
               message: V.exportSummary(envelope, bytes) });
      if (window.track) {
        window.track("data_export_downloaded", {
          tables: envelope.tables_count,
          rows: envelope.rows_total,
          bytes,
          complete: envelope.complete,
          failed: envelope.failed.length,
          redacted: Object.values(res.redacted).reduce((n, keys) => n + keys.length, 0),
          seconds: Math.round((Date.now() - startedAt) / 1000),
        });
      }
    } catch (e) {
      setJob({ phase: "error", done: 0, total, message:
        "La copie a échoué (" + String((e && e.message) || e).slice(0, 120) + ") : rien n'a été enregistré." });
    }
  }

  const pct = job.total ? Math.round((job.done / job.total) * 100) : 0;
  const status = running
    ? `Lecture : ${job.done} tables sur ${job.total}`
    : (job.message || (linked ? "" : "Export indisponible : le cockpit n'est pas relié à la base (mode démo)."));

  return (
    <section className={`sa-export is-${reminder.level}`} aria-labelledby="sa-export-title">
      <div className="sa-export-head">
        <Icon name="download" size={15} stroke={1.75} />
        <h2 id="sa-export-title" className="sa-export-title">Mes données, chez moi</h2>
      </div>
      <p className="sa-export-lede">
        Une copie de tout ce que rien ne sait refabriquer (candidatures, médiathèque, jeux,
        profil, idées, chiffres de la chaîne, historique d'usage), lue avec ta session et
        enregistrée sur cet appareil. Rien n'est envoyé ailleurs ; les clés d'API et les
        jetons sont retirés du fichier.
      </p>
      <p className="sa-export-last" id="sa-export-last">{reminder.text}</p>
      <div className="sa-export-actions">
        <button type="button" className="btn btn--primary btn--sm sa-export-btn"
                onClick={start} disabled={running || !linked}
                aria-describedby="sa-export-last sa-export-status">
          <Icon name="download" size={13} stroke={2} />
          {running ? "Copie en cours…" : "Télécharger mes données"}
        </button>
        <span id="sa-export-status" className={`sa-export-status is-${job.phase}`}
              role="status" aria-live="polite">{status}</span>
      </div>
      {running && (
        <div className="sa-export-bar" aria-hidden="true">
          <div className="sa-export-fill" style={{ width: pct + "%" }} />
        </div>
      )}
    </section>
  );
}

function PanelSante({ data, onNavigate }) {
  const V = window.santeView;
  const now = Date.now();
  const rows = (data && data.pipeline_health) ||
               (window.COCKPIT_DATA && window.COCKPIT_DATA.pipeline_health) || [];
  const nav = window.COCKPIT_NAV || [];

  const verdict = V.globalVerdict(rows, now);
  const sections = V.groupByDomain(rows);

  // Amorçage au montage seulement : une section qui demande un geste (alarme,
  // ou run rouge à données fraîches) s'ouvre quoi qu'ait replié l'utilisateur,
  // puis son basculement fait autorité pour le reste de la session. La panne se
  // rouvrira à la prochaine visite, elle ne peut donc pas être enterrée, et le
  // chevron répond.
  const [open, setOpen] = useSaState(() => {
    const stored = saReadOpen();
    const init = {};
    for (const s of sections) init[s.key] = V.sectionNeedsOpen(s) || stored[s.key] === true;
    return init;
  });
  // On ne persiste que le geste de l'utilisateur, jamais l'ouverture d'office :
  // sinon une section réparée resterait dépliée pour toujours.
  const toggle = (key) => {
    const next = open[key] !== true;
    setOpen(Object.assign({}, open, { [key]: next }));
    const stored = saReadOpen();
    stored[key] = next;
    saWriteOpen(stored);
  };
  const isOpen = (key) => open[key] === true;

  return (
    <div className="sa-panel">
      <header className="sa-hero">
        <div className="sa-hero-eyebrow">Coulisses · santé du cockpit</div>
        <h1 className="sa-hero-title">Ce qui tourne, et ce qui ne tourne plus</h1>
        <p className="sa-hero-sub">
          Chaque brique de la machine, ce qu'elle alimente, et le geste qui la répare.
          Les sections au vert sont repliées.
        </p>
      </header>

      <SaVerdict verdict={verdict} />

      <SaExport />

      {sections.map(section => (
        <SaSection key={section.key} section={section} nav={nav} now={now}
                   open={isOpen(section.key)} onToggle={() => toggle(section.key)} />
      ))}
    </div>
  );
}

window.PanelSante = PanelSante;
