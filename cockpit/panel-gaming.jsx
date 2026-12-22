// ═══════════════════════════════════════════════════════════════
// PANEL GAMING · cross-platform (Steam + PSN + Xbox)
// ─────────────────────────────────────────────
// Hero : last session + date du relevé Steam + 3 plateformes
// À venir : sorties des licences suivies (Envie / vu / ne plus suivre)
// Ma bibliothèque : statuts déclarés, posés en un geste sur la carte,
//   suggestions de tri « En cours ? », « Presque fini ? », « Lâché ? »
// §1 En cours — cards avec progression HLTB
// §3 Activité (courbe 90j)
// §4 Genres
// §7 Achievements récents
// §8 Indicateurs de l'année
// ═══════════════════════════════════════════════════════════════

const { useState: useGmState, useMemo: useGmMemo } = React;

const GM_STATUS_ORDER = ["playing", "wishlist", "finished", "dropped", "unqualified"];
// Les quatre statuts posables en un geste depuis la carte, dans l'ordre de la
// fiche. « Non qualifié » n'est pas un statut qu'on pose : c'est l'absence.
const GM_QUICK_STATUSES = ["wishlist", "playing", "finished", "dropped"];
// Meme vocabulaire que le selecteur de la fiche jeu (PLATFORMS), sans
// « Autre » : filtrer sur un fourre-tout n'aide personne a retrouver un jeu.
const GM_PLATFORM_ORDER = ["PC", "PlayStation", "Xbox", "Switch"];

// Palette §4 Genres — mêmes teintes que GENRE_PALETTE côté data-loader.js
// (transformGaming), réappliquée ici au calcul local genres14j.
const GM_GENRE_PALETTE = ["#3a1e2e", "#2a1e38", "#2a3d2e", "#3a2a1a", "#1a2a3a", "#2a1e2e", "#555"];

// La bibliotheque n'affiche JAMAIS de compteur de « jeux a qualifier » :
// 86 jeux sans statut est un etat normal, pas une dette. Un arriere affiche
// produit culpabilite puis evitement — c'est ce qui a tue l'outil precedent.
//
// Le statut se pose en un geste sur la carte : tant qu'il fallait ouvrir une
// fiche par jeu, presque aucun statut n'était posé.
// La fiche reste le lieu de la note, de la plateforme et du suivi de licence.
// Deux boutons frères, jamais imbriqués : un <button> dans un <button> est du
// HTML invalide, et le clavier ne saurait pas lequel il active.
function GmLibrary({ cards, onOpen, onStatus, showProgress, emptyText }) {
  const V = window.gamesView;
  if (!cards.length) {
    return <div className="gm-empty">{emptyText || "Aucun jeu ne correspond à ce filtre."}</div>;
  }
  return (
    <div className="gm-lib-grid">
      {cards.map((c) => {
        const st = V.statusOf(c);
        const rating = V.ratingOf(c);
        const hours = (showProgress && V.ttbProgressLabel(c)) || V.cardHoursLabel(c);
        return (
          <article className={`gm-lib-card is-${st}`} key={c.t.id}>
            <button type="button" className="gm-lib-open" onClick={() => onOpen(c)}
                    title={`Ouvrir la fiche de ${c.t.name}`}>
              {c.t.cover_url
                ? <div className="gm-lib-cover" style={{ backgroundImage: `url("${c.t.cover_url}")` }} />
                : <div className="gm-lib-cover is-empty" />}
              <div className="gm-lib-body">
                <div className="gm-lib-name">{c.t.name}</div>
                <div className="gm-lib-meta">
                  <span className={`gm-lib-chip is-${st}`}>{V.STATUS_LABELS[st]}</span>
                  {hours && <span className="gm-lib-hours">{hours}</span>}
                  {rating != null && <span className="gm-lib-rating">{rating}/100</span>}
                </div>
              </div>
            </button>
            <div className="gm-lib-quick" role="group" aria-label={`Statut de ${c.t.name}`}>
              {GM_QUICK_STATUSES.map((s) => (
                <button type="button" key={s}
                        className={`gm-lib-qbtn is-${s} ${st === s ? "is-on" : ""}`}
                        aria-pressed={st === s}
                        onClick={() => { if (st !== s) onStatus(c, s); }}>
                  {V.STATUS_LABELS[s]}
                </button>
              ))}
            </div>
          </article>
        );
      })}
    </div>
  );
}

// ── Chart activity ──────────────────────────────────
function GmActivityChart({ series, range }) {
  const w = 1000, h = 200;
  const padL = 44, padR = 16, padT = 16, padB = 26;
  const plotW = w - padL - padR, plotH = h - padT - padB;

  const windowDays = { "30j": 30, "90j": 90, "180j": 180 }[range] || series.length;
  const data = series.slice(-windowDays);
  const vals = data.map((d) => d.hours);
  const rawMax = Math.max(...vals, 0);
  const yMax = rawMax > 0 ? rawMax * 1.1 : 1; // évite division par 0 quand série vide
  const yMin = 0;

  const x = (i) => padL + (i / (data.length - 1)) * plotW;
  const y = (v) => padT + plotH - ((v - yMin) / (yMax - yMin)) * plotH;

  const avg = data.map((_, i) => {
    const start = Math.max(0, i - 3);
    const end = Math.min(data.length, i + 4);
    const slice = data.slice(start, end).map((d) => d.hours);
    return slice.reduce((a, b) => a + b, 0) / slice.length;
  });
  const linePath = "M" + avg.map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(" L");
  const barW = Math.max(1, plotW / data.length - 1);

  const yTickCount = 4;
  const yTicks = Array.from({ length: yTickCount }, (_, i) => yMin + (i / (yTickCount - 1)) * (yMax - yMin));
  const tickCount = 6;
  const tIdx = Array.from({ length: tickCount }, (_, i) => Math.floor((i / (tickCount - 1)) * (data.length - 1)));
  const fmt = (s) => new Date(s).toLocaleDateString("fr-FR", { day: "numeric", month: "short" });

  return (
    <svg className="gm-chart-svg" viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none">
      {yTicks.map((t, i) => (
        <g key={"y" + i}>
          <line className="gm-chart-grid" x1={padL} x2={w - padR} y1={y(t)} y2={y(t)} />
          <text className="gm-chart-label" x={padL - 8} y={y(t) + 3} textAnchor="end">{t.toFixed(1)}h</text>
        </g>
      ))}
      <line className="gm-chart-axis" x1={padL} x2={w - padR} y1={h - padB} y2={h - padB} />
      {tIdx.map((t, i) => (
        <text key={"x" + i} className="gm-chart-label" x={x(t)} y={h - padB + 15} textAnchor="middle">
          {fmt(data[t].date)}
        </text>
      ))}
      {data.map((d, i) => (
        <rect
          key={i}
          x={x(i) - barW / 2}
          y={y(d.hours)}
          width={barW}
          height={Math.max(0, (h - padB) - y(d.hours))}
          fill="var(--accent)"
          opacity="0.22"
        />
      ))}
      <path d={linePath} fill="none" stroke="var(--accent)" strokeWidth="1.75" strokeLinejoin="round" strokeLinecap="round" />
    </svg>
  );
}

// Rail « À venir » — les suites annoncées des licences suivies. C'est la
// raison d'être du tracker : le reste de l'onglet raconte le passé, cette
// section est la seule qui parle de ce qui arrive.
//
// Depuis le 2026-11-24 : n'y restent que les jeux encore à venir (ou qui sortent
// aujourd'hui) des licences suivies, chaque jeu une seule fois, daté en
// français à la précision connue (« 17 sept. 2026 », « mars 2027 », « 2027 »).
// « Envie » range le jeu dans la bibliothèque sans quitter le rail : il n'y
// avait jusque-là aucun moyen de mettre en envie la suite d'une série suivie.
function GmUpcoming({ items, statusByTitle, onAck, onUnwatch, onWish, canWish }) {
  const V = window.gamesView;
  if (!items.length) {
    return (
      <div className="gm-empty">
        Rien d'annoncé dans tes licences suivies pour l'instant. Le suivi tourne
        tous les matins ; un jeu apparaîtra ici dès qu'il sera annoncé.
      </div>
    );
  }
  return (
    <div className="gm-up-grid">
      {items.map((it) => {
        const st = (it.titleId && statusByTitle[it.titleId]) || null;
        const today = it.countdown === "aujourd'hui";
        return (
          <article className={`gm-up-card ${today ? "is-today" : ""}`} key={it.id}>
            {it.cover
              ? <div className="gm-up-cover" style={{ backgroundImage: `url("${it.cover}")` }} />
              : <div className="gm-up-cover is-empty" />}
            <div className="gm-up-body">
              <div className="gm-up-name">{it.name}</div>
              {it.licence && <div className="gm-up-licence">{it.licence}</div>}
              <div className="gm-up-when">
                {today ? "Sort aujourd'hui" : (it.when || "date à venir")}
                {it.countdown && !today ? <span className="gm-up-countdown"> · {it.countdown}</span> : null}
              </div>
              <div className="gm-up-actions">
                {st && st !== "wishlist" ? (
                  <span className={`gm-lib-chip is-${st}`}>{V.STATUS_LABELS[st]}</span>
                ) : onWish && canWish(it) ? (
                  <button type="button" className={`gm-up-btn is-wish ${st === "wishlist" ? "is-on" : ""}`}
                          aria-pressed={st === "wishlist"}
                          onClick={() => { if (st !== "wishlist") onWish(it); }}
                          title={st === "wishlist" ? "Déjà dans tes envies" : `Ajouter ${it.name} à tes envies`}>
                    {st === "wishlist" ? "✓ Envie" : "+ Envie"}
                  </button>
                ) : null}
                <button type="button" className="gm-up-btn" onClick={() => onAck(it)}
                        title={`J'ai vu, retirer ${it.name} du rail`}>✓ vu</button>
                <button type="button" className="gm-up-btn is-dismiss" onClick={() => onUnwatch(it)}
                        title="Ne plus suivre cette licence">✕ licence</button>
              </div>
            </div>
          </article>
        );
      })}
    </div>
  );
}

// Fiche jeu — le seul endroit où l'utilisateur écrit. Quatre statuts en un
// tap ; la note et la plateforme n'apparaissent qu'une fois un statut posé,
// parce que `game_progress.status` est NOT NULL et contraint à ces quatre
// valeurs : il n'existe pas de ligne « sans statut ».
function GmSheet({ card, franchise, onClose, onStatus, onRating, onPlatform, onWatch, platforms }) {
  const V = window.gamesView;
  if (!card) return null;
  const st = V.statusOf(card);
  const rating = V.ratingOf(card);
  // ttbOf écarte les durées IGDB aberrantes (« 1 507 h pour finir »).
  const ttb = V.ttbLabel(V.ttbOf(card));
  const hours = V.cardHoursLabel(card);
  const release = V.formatRelease(card.t.first_release_date, card.t.release_precision)
    || card.t.release_human;
  const facts = [hours, ttb, release].filter(Boolean);
  return (
    <div className="gm-sheet-backdrop" onClick={onClose}>
      <div className="gm-sheet" onClick={(e) => e.stopPropagation()} role="dialog" aria-label={card.t.name}>
        <button className="gm-sheet-close" onClick={onClose} aria-label="Fermer">✕</button>
        <div className="gm-sheet-head">
          {card.t.cover_url && <div className="gm-sheet-cover" style={{ backgroundImage: `url("${card.t.cover_url}")` }} />}
          <div>
            <h3 className="gm-sheet-title">{card.t.name}</h3>
            {franchise && <div className="gm-sheet-licence">{franchise.name}</div>}
            {facts.length > 0 && <div className="gm-sheet-facts">{facts.join(" · ")}</div>}
            {(card.t.genres || []).length > 0 &&
              <div className="gm-sheet-genres">{card.t.genres.join(" · ")}</div>}
          </div>
        </div>

        <div className="gm-sheet-block">
          <div className="gm-sheet-label">Où j'en suis</div>
          <div className="gm-sheet-row">
            {["wishlist", "playing", "finished", "dropped"].map((s) => (
              <button key={s} type="button" className={`gm-sheet-btn ${st === s ? "is-on" : ""}`}
                      aria-pressed={st === s}
                      onClick={() => onStatus(card, s)}>
                {V.STATUS_LABELS[s]}
              </button>
            ))}
          </div>
        </div>

        {st !== "unqualified" && (
          <>
            <div className="gm-sheet-block">
              <div className="gm-sheet-label">Ma note</div>
              <input className="gm-sheet-rating" type="number" min="0" max="100"
                     placeholder="0–100" defaultValue={rating == null ? "" : rating}
                     onBlur={(e) => {
                       const v = e.target.value.trim();
                       if (v === "") { onRating(card, null); return; }
                       const n = Number(v);
                       if (!Number.isFinite(n)) return;   // saisie invalide : on n'efface pas
                       onRating(card, Math.max(0, Math.min(100, n)));
                     }} />
            </div>
            <div className="gm-sheet-block">
              <div className="gm-sheet-label">Sur quelle plateforme</div>
              <div className="gm-sheet-row">
                {platforms.map((p) => (
                  <button key={p}
                          className={`gm-sheet-btn ${card.prog && card.prog.platform === p ? "is-on" : ""}`}
                          onClick={() => onPlatform(card, p)}>{p}</button>
                ))}
              </div>
            </div>
          </>
        )}

        {franchise && (
          <div className="gm-sheet-block">
            <label className="gm-sheet-watch">
              <input type="checkbox" defaultChecked={!!franchise.watched}
                     onChange={(e) => onWatch(franchise.id, e.target.checked)} />
              M'avertir des prochaines sorties de <strong>{franchise.name}</strong>
            </label>
          </div>
        )}
      </div>
    </div>
  );
}

// En-tetes de session renouveles avant chaque appel. Le jeton (1 h) est
// renouvele par un minuteur de supabase-js qui dort quand l'onglet est en
// arriere-plan ou le PC en veille : au retour, window.sb.headers porte un
// jeton expire, la passerelle de l'Edge Function repond 401 et « Reessaie »
// ne change rien. freshHeaders() rafraichit la session ET les en-tetes
// partages, donc aussi ceux de postJSON / patchJSON / query. Meme correctif
// que Creator le 2026-10-18. Repli sur les en-tetes courants si la session
// est illisible (mode demo file://, supabase-js absent).
async function gmFreshHeaders() {
  try {
    if (window.sb && typeof window.sb.freshHeaders === "function") return await window.sb.freshHeaders();
  } catch (_) { /* on retombe sur les en-tetes courants */ }
  return (window.sb && window.sb.headers) || {};
}

// Recherche IGDB via l'Edge Function : le navigateur ne peut pas appeler
// IGDB directement (CORS + client secret). Le JWT de la session part dans
// l'en-tete, la fonction est deployee en verify_jwt.
async function gmSearchIgdb(q) {
  const r = await fetch(
    window.SUPABASE_URL + "/functions/v1/igdb-proxy?q=" + encodeURIComponent(q),
    { headers: await gmFreshHeaders() });
  if (!r.ok) throw new Error(String(r.status));
  return r.json();
}

// Les titres pas encore sortis d'une licence, via la meme Edge Function.
// Sert a combler le trou entre l'ajout d'un jeu et le sync du lendemain.
async function gmFetchCollection(collectionId) {
  const r = await fetch(
    window.SUPABASE_URL + "/functions/v1/igdb-proxy?collection=" + encodeURIComponent(collectionId),
    { headers: await gmFreshHeaders() });
  if (!r.ok) throw new Error(String(r.status));
  return r.json();
}

// Ouvre la bibliothèque aux jeux que Steam ne voit pas : jeux console
// (PlayStation/Xbox/Switch) et jeux pas encore sortis, ajoutés en Envie. Seul
// Steam alimente le tracker automatiquement, ce composant couvre le reste.
// `libraryStatus(igdbId)` dit si un résultat est déjà dans la bibliothèque.
function GmAddGame({ onAdded, libraryStatus }) {
  const V = window.gamesView;
  const [open, setOpen] = React.useState(false);
  const [q, setQ] = React.useState("");
  const [rows, setRows] = React.useState([]);
  const [busy, setBusy] = React.useState(false);
  const [err, setErr] = React.useState(null);
  // Retour d'un ajout réussi (« ajouté à tes envies », « déjà dans ta
  // bibliothèque ») : la carte apparaît en bas de la grille, hors de la vue.
  const [note, setNote] = React.useState(null);
  // ID du jeu en cours d'ajout — desactive son bouton pendant l'appel pour
  // qu'un double-clic ne lance pas deux sequences d'ecriture concurrentes
  // (deux franchises/titres crees pour le meme jeu).
  const [addingId, setAddingId] = React.useState(null);

  async function run(e) {
    e.preventDefault();
    if (q.trim().length < 2) return;
    setBusy(true); setErr(null); setNote(null);
    try {
      setRows(await gmSearchIgdb(q.trim()));
      window.track && window.track("games_search", {});
    } catch (ex) {
      setErr("La recherche n'a pas répondu. Réessaie.");
      window.track && window.track("error_shown", { context: "games_search", message: ex.message });
    } finally { setBusy(false); }
  }

  // onAdded (addConsoleGame) renvoie desormais { ok, message } au lieu
  // d'avaler l'echec : un conflit UNIQUE (jeu deja seede par le pipeline)
  // ou une ecriture partielle doivent rester visibles, pas silencieux.
  async function add(g) {
    if (addingId) return;
    setAddingId(g.id); setErr(null); setNote(null);
    try {
      const res = await onAdded(g);
      if (res && res.ok === false) setErr(res.message || "Ajout impossible.");
      else if (res && res.message) setNote(res.message);
    } finally {
      setAddingId(null);
    }
  }

  if (!open) {
    return <button type="button" className="gm-add-open" onClick={() => setOpen(true)}>+ Ajouter un jeu</button>;
  }
  return (
    <div className="gm-add">
      <form className="gm-add-form" onSubmit={run}>
        <input className="gm-lib-search" type="search" autoFocus placeholder="Titre du jeu (console ou à venir)…"
               aria-label="Titre du jeu à ajouter"
               value={q} onChange={(e) => setQ(e.target.value)} />
        <button className="gm-sheet-btn" type="submit" disabled={busy}>{busy ? "…" : "Chercher"}</button>
        <button className="gm-sheet-btn" type="button"
                onClick={() => { setOpen(false); setRows([]); setErr(null); setNote(null); }}>Fermer</button>
      </form>
      {err && <div className="gm-empty" role="alert">{err}</div>}
      {note && <div className="gm-add-note" role="status">{note}</div>}
      <div className="gm-add-rows">
        {rows.map((g) => {
          const owned = libraryStatus ? libraryStatus(g.id) : null;
          const when = V.formatRelease(g.first_release_date, g.release_precision) || g.release_human;
          return (
            <div className="gm-add-row" key={g.id}>
              {g.cover_url && <div className="gm-lib-cover" style={{ backgroundImage: `url("${g.cover_url}")` }} />}
              <div className="gm-add-body">
                <div className="gm-lib-name">{g.name}</div>
                <div className="gm-lib-hours">
                  {when || "date inconnue"}
                  {g.collection_name ? ` · ${g.collection_name}` : ""}
                </div>
              </div>
              {owned ? (
                <span className={`gm-lib-chip is-${owned}`}>Dans ta bibliothèque · {V.STATUS_LABELS[owned]}</span>
              ) : (
                <button className="gm-sheet-btn" type="button" disabled={addingId === g.id} onClick={() => add(g)}>
                  {addingId === g.id ? "…" : "Ajouter en Envie"}
                </button>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

// ── Panel ───────────────────────────────────────────
function PanelGaming({ onNavigate }) {
  const D = window.GAMING_PERSO_DATA;
  const [chartRange, setChartRange] = useGmState("90j");

  const G = (D && D.games) || { titles: [], franchises: [], progress: [], releases: [] };
  const [relLocal, setRelLocal] = React.useState(null);
  const releases = relLocal || G.releases;
  // Meme motif que relLocal/progLocal : l'ajout d'un jeu console pousse ici les
  // lignes que la base vient de rendre, pour que la carte apparaisse dans
  // l'instant. Sans ca il fallait recharger la page entiere — on perdait le
  // defilement, les filtres poses et la recherche en cours pour une ligne.
  const [titlesLocal, setTitlesLocal] = React.useState(null);
  const [franchisesLocal, setFranchisesLocal] = React.useState(null);
  const titles = titlesLocal || G.titles;
  const franchises = franchisesLocal || G.franchises;
  const titlesById = React.useMemo(
    () => Object.fromEntries((titles || []).map((t) => [t.id, t])), [titles]);
  const franchisesById = React.useMemo(
    () => Object.fromEntries((franchises || []).map((f) => [f.id, f])), [franchises]);
  // Jour UTC, comme les dates du pipeline et d'IGDB : le rail en sort les jeux
  // dont la période annoncée est passée.
  const todayIso = new Date().toISOString().slice(0, 10);
  const upcoming = React.useMemo(
    () => window.gamesView.buildUpcoming(releases, titlesById, franchisesById, todayIso),
    [releases, titlesById, franchisesById, todayIso]);

  const [libQuery, setLibQuery] = React.useState("");
  const [libStatuses, setLibStatuses] = React.useState([]);
  const [libPlatforms, setLibPlatforms] = React.useState([]);
  const [libSort, setLibSort] = React.useState("hours");
  // Suggestion de tri active (« playing », « almost », « dropped ») ou null.
  // Exclusive des filtres de statut : une suggestion EST un filtre de statut.
  const [libSuggest, setLibSuggest] = React.useState(null);
  const [progLocal, setProgLocal] = React.useState(null);
  const progressRows = progLocal || G.progress || [];
  const statusByTitle = React.useMemo(
    () => Object.fromEntries((progressRows || []).map((p) => [p.title_id, p.status])), [progressRows]);

  const library = React.useMemo(
    () => window.gamesView.buildLibrary(titles, progressRows, (D && D._raw && D._raw.snapshot) || []),
    [titles, progressRows, D]);
  // Statut de bibliothèque par id IGDB : marque les résultats de recherche
  // déjà présents au lieu de proposer un second ajout.
  const libraryByIgdb = React.useMemo(() => {
    const V = window.gamesView;
    return new Map(library.map((c) => [c.t.igdb_id, V.statusOf(c)]));
  }, [library]);
  // Suggestions qui ont au moins un jeu, plus celle qui est active même vidée
  // (sinon sa puce disparaîtrait sans pouvoir être désactivée). Pas de
  // compteur (voir GmLibrary) : une question, pas un arriéré.
  const suggestionsShown = React.useMemo(() => {
    const V = window.gamesView;
    return V.SUGGESTIONS.filter((s) =>
      s.key === libSuggest || V.suggestionCards(library, s.key).length > 0);
  }, [library, libSuggest]);

  // Mesure d'exposition, emise une fois par montage du panel. C'est le
  // denominateur de games_status_set, sonde de survie du lot : sans lui,
  // « zero statut pose » ne distingue pas « il ouvre l'onglet et n'ecrit
  // rien » de « il n'ouvre jamais l'onglet ». Meme motif que jp_band_shown
  // pour la bande de vocabulaire japonais (docs/telemetry.md). Tableau de
  // dependances vide et intentionnel : on mesure l'ouverture de l'onglet,
  // pas chaque recalcul de library.
  React.useEffect(() => {
    window.track && window.track("games_library_shown", { count: library.length });
  }, []);

  // IGDB renseigne les genres de tous les titres, la ou steam_game_details
  // plafonne a 5 lignes sur 102 — c'est ce qui affichait « 100 % Autre ».
  const genres14j = React.useMemo(() => {
    const tally = new Map();
    for (const c of library) {
      if (!c.minutes2w) continue;
      const gs = (c.t.genres || []).length ? c.t.genres : ["Autre"];
      for (const g of gs) tally.set(g, (tally.get(g) || 0) + c.minutes2w / gs.length);
    }
    const total = [...tally.values()].reduce((a, b) => a + b, 0);
    return [...tally.entries()]
      .map(([name, min]) => ({ name, minutes: Math.round(min),
                               pct: total ? Math.round((min / total) * 100) : 0 }))
      .sort((a, b) => b.minutes - a.minutes);
  }, [library]);

  // On stocke l'ID et non l'objet : les cartes sont reconstruites a chaque
  // ecriture (library est un useMemo sur progressRows), donc un objet capture
  // au clic serait perime des le premier statut pose — et le bloc note/
  // plateforme, conditionne au statut, ne se debloquerait jamais sans fermer
  // puis rouvrir la fiche.
  const [sheetTitleId, setSheetTitleId] = React.useState(null);
  const sheetCard = React.useMemo(
    () => (sheetTitleId ? library.find((c) => c.t.id === sheetTitleId) || null : null),
    [sheetTitleId, library]);
  const libraryView = React.useMemo(() => {
    const V = window.gamesView;
    const base = libSuggest ? V.suggestionCards(library, libSuggest) : V.filterByStatus(library, libStatuses);
    return V.sortLibrary(
      V.filterByPlatform(base, libPlatforms).filter((c) => V.matchesQuery(c, libQuery)),
      libSort);
  }, [library, libSuggest, libStatuses, libPlatforms, libQuery, libSort]);

  function togglePlatform(p) {
    setLibPlatforms((cur) => cur.includes(p) ? cur.filter((x) => x !== p) : cur.concat([p]));
  }

  function toggleStatus(s) {
    setLibSuggest(null);
    setLibStatuses((cur) => cur.includes(s) ? cur.filter((x) => x !== s) : cur.concat([s]));
  }

  function toggleSuggest(key) {
    setLibStatuses([]);
    setLibSuggest((cur) => (cur === key ? null : key));
  }
  const activeSuggestion = libSuggest
    ? window.gamesView.SUGGESTIONS.find((s) => s.key === libSuggest) || null
    : null;

  const PLATFORMS = ["PC", "PlayStation", "Xbox", "Switch", "Autre"];

  // game_progress appartient a l'utilisateur : le front est le seul a y
  // ecrire. Une ligne peut ne pas exister encore (86 jeux seedes par le
  // pipeline n'en ont aucune) : sans ligne locale, upsert sur title_id
  // (UNIQUE) plutot qu'un POST, qui tombait en 409 si la ligne existait cote
  // serveur sans etre connue de l'onglet (posee depuis un autre appareil).
  //
  // `meta.surface` dit d'ou vient le geste : « sheet » (fiche), « card »
  // (boutons de la carte), « upcoming » (Envie du rail). `meta.suggestion`
  // nomme la suggestion de tri active. Les deux alimentent games_status_set.
  async function writeProgress(card, patch, meta) {
    const before = progressRows;
    const existing = before.find((p) => p.title_id === card.t.id);
    const next = existing
      ? before.map((p) => (p.title_id === card.t.id ? { ...p, ...patch } : p))
      : before.concat([{ title_id: card.t.id, status: "unqualified", ...patch }]);
    setProgLocal(next);
    const now = new Date().toISOString();
    try {
      if (existing) {
        await gmPatch("/rest/v1/game_progress?title_id=eq." + card.t.id,
                      { ...patch, updated_at: now });
      } else {
        await gmUpsert("game_progress", [{ title_id: card.t.id, ...patch, updated_at: now }], "title_id");
      }
      // Les track() partent APRES l'ecriture reussie, jamais avant (meme
      // convention que ackRelease/unwatchFranchise ci-dessus) : games_status_set
      // est la sonde de survie du lot 2, un compteur qui monte sur une
      // ecriture refusee fausserait la mesure.
      if ("status" in patch) {
        window.track && window.track("games_status_set", {
          status: patch.status,
          surface: (meta && meta.surface) || "sheet",
          suggestion: (meta && meta.suggestion) || null,
        });
      }
      if ("rating" in patch) window.track && window.track("games_rate", {});
      gmInvalidateTracker();
    } catch (e) {
      setProgLocal(before);
      window.cockpitToast && window.cockpitToast("Impossible d'enregistrer, réessaie.", { kind: "error" });
      window.track && window.track("error_shown", { context: "games_progress", message: e.message });
    }
  }

  async function toggleWatch(franchiseId, watched) {
    try {
      await gmPatch("/rest/v1/game_franchises?id=eq." + franchiseId, { watched });
      window.track && window.track("games_watch_toggle", { watched });
      gmInvalidateTracker();
      setFranchisesLocal((cur) =>
        window.gamesView.mergeById(cur || G.franchises, [{ id: franchiseId, watched }]));
      // Cocher « m'avertir » a le meme trou de 24 h que l'ajout d'un jeu : la
      // licence devient suivie mais le pipeline ne la parcourra qu'a 08:30 UTC,
      // donc le rail reste vide alors que l'utilisateur vient tout juste de
      // demander a etre averti. Meme rattrapage, meme indulgence en cas de
      // panne IGDB — le suivi, lui, est enregistre.
      if (watched) {
        const fr = (franchises || []).find((f) => f.id === franchiseId);
        try {
          await syncFranchiseUpcoming({ ...fr, watched: true });
        } catch (ex) {
          window.track && window.track("error_shown",
            { context: "games_upcoming_sync", message: ex.message });
        }
      }
    } catch (e) {
      window.cockpitToast && window.cockpitToast("Suivi de licence non enregistré, réessaie.", { kind: "error" });
      window.track && window.track("error_shown", { context: "games_watch", message: e.message });
    }
  }

  // window.sb.patchJSON renvoie la Response BRUTE et ne leve pas sur 4xx/5xx
  // (cockpit/lib/supabase.js), contrairement a postJSON. Sans ce controle, un
  // refus RLS passerait pour un succes et la carte disparaitrait sans que
  // rien ne soit ecrit.
  // gmFreshHeaders() d'abord : patchJSON lit les en-tetes partages, qu'il
  // renouvelle. Sans lui, la premiere ecriture apres une heure d'onglet en
  // arriere-plan partait avec un jeton expire.
  async function gmPatch(path, body) {
    await gmFreshHeaders();
    const r = await window.sb.patchJSON(window.SUPABASE_URL + path, body);
    if (!r.ok) throw new Error(String(r.status));
    return r;
  }

  // A appeler apres CHAQUE ecriture reussie du tracker.
  //
  // Le chargeur Tier 2 memoise la promesse de chaque table (once() dans
  // data-loader.js) : sans invalidation, G.progress et G.releases restent
  // indefiniment les tableaux charges a la toute premiere ouverture de
  // l'onglet. Or revenir sur l'onglet rappelle loadPanel("gaming"), ce qui
  // incremente dataVersion, change panelKey et REMONTE ce composant
  // (app.jsx) : progLocal et relLocal repartent a null, et les cartes
  // reaffichent l'etat d'avant l'ecriture. L'utilisateur qualifie dix jeux,
  // va au Brief, revient, et retrouve dix « Non qualifié » — l'onglet a
  // l'air d'oublier ce qu'on lui ecrit alors que la base, elle, a tout
  // enregistre. Invalider ici fait repartir le prochain loadPanel des
  // donnees reelles.
  //
  // invalidateCache(prefix) supprime toutes les cles commencant par le
  // prefixe (data-loader.js). « game_ » couvre les quatre tables du tracker
  // (game_titles, game_franchises, game_progress, game_releases) et, en
  // prime, game_releases_fresh — la requete Tier 1 de l'encart Jeux du
  // Brief. Sans effet dans la session courante (bootTier1 ne tourne qu'au
  // chargement de la page), et cohérent au rechargement suivant.
  //
  // addConsoleGame n'appelle PAS cette fonction : il invalide deja tout le
  // cache (invalidateCache() sans argument), qui est un sur-ensemble.
  function gmInvalidateTracker() {
    const dl = window.cockpitDataLoader;
    if (dl && dl.invalidateCache) dl.invalidateCache("game_");
  }

  // Upsert PostgREST. window.sb.postJSON ne sait pas poser on_conflict, et les
  // trois tables ecrites ici ont une contrainte d'unicite qu'un POST simple
  // ferait echouer en 409 : game_titles.igdb_id (le titre peut deja avoir ete
  // seede par le pipeline), game_releases(title_id, event_type) et
  // game_progress.title_id.
  //
  // « ignore-duplicates » sur game_releases, jamais merge : une ligne existante
  // peut porter acknowledged=true, et l'ecraser ferait ressusciter dans le rail
  // une annonce que l'utilisateur a deja ecartee. Avec return=representation,
  // seules les lignes REELLEMENT inserees reviennent — exactement ce qu'il faut
  // pousser dans l'etat local.
  async function gmUpsert(table, rows, onConflict, resolution) {
    const headers = await gmFreshHeaders();
    const r = await fetch(
      window.SUPABASE_URL + "/rest/v1/" + table + "?on_conflict=" + onConflict,
      { method: "POST",
        headers: { ...headers, "Content-Type": "application/json",
                   Prefer: "resolution=" + (resolution || "merge-duplicates") +
                           ",return=representation" },
        body: JSON.stringify(rows) });
    if (!r.ok) throw new Error(String(r.status));
    return r.json();
  }

  // Ecrit les evenements « A venir » des titres passes, et les rend visibles
  // dans l'instant. Renvoie le nombre d'evenements reellement crees.
  async function pushUpcoming(savedTitles, today) {
    const V = window.gamesView;
    setTitlesLocal((cur) => V.mergeById(cur || G.titles, savedTitles));
    const rows = V.announcedRows(savedTitles, today);
    if (!rows.length) return 0;
    const created = await gmUpsert("game_releases", rows, "title_id,event_type", "ignore-duplicates");
    setRelLocal((cur) => V.mergeById(cur || G.releases, created));
    return created.length;
  }

  // Comble le trou entre « je suis cette licence » et le sync du lendemain.
  //
  // Le pipeline ne parcourt les collections qu'a 08:30 UTC. Jusque-la, une
  // licence tout juste suivie n'a aucun evenement et le rail reste vide : jeu
  // ajoute, prochaine sortie de la licence invisible pendant 24 h — le defaut
  // constate le 2026-08-14. On fait donc ici, pour cette seule licence, ce que
  // la phase B fera pour toutes cette nuit.
  //
  // Trois gardes, dans cet ordre :
  //  - `watched` : le pipeline ne parcourt que les licences suivies, le front
  //    ne doit pas etre plus bavard que lui.
  //  - une collection IGDB : sans elle il n'y a pas de licence a parcourir.
  //  - `bootstrapped_at` vide : si le pipeline a deja parcouru la collection,
  //    ses evenements « A venir » sont deja en base et il n'y a rien a rattraper.
  //
  // Ne pose JAMAIS bootstrapped_at : ce tampon signifie « collection parcourue
  // en entier », or on ne remonte ici que les titres a venir. Le poser ferait
  // croire au pipeline que le peuplement initial a eu lieu, et sa phase C
  // differerait la collection complete contre ces quelques titres.
  async function syncFranchiseUpcoming(fr) {
    const V = window.gamesView;
    if (!fr || !fr.watched || fr.igdb_collection_id == null || fr.bootstrapped_at) return;
    const today = new Date().toISOString().slice(0, 10);
    const games = await gmFetchCollection(fr.igdb_collection_id);
    const rows = (games || [])
      .map((g) => V.titleRow(g, fr.id))
      .filter((r) => V.isUpcoming(r, today));
    if (!rows.length) return;
    const saved = await gmUpsert("game_titles", rows, "igdb_id");
    const n = await pushUpcoming(saved, today);
    if (n) window.track && window.track("games_upcoming_synced", { found: n });
  }

  // Lit un titre par son id IGDB. Le pipeline a pu le seeder depuis
  // l'ouverture de l'onglet : l'etat local ne suffit pas a trancher.
  async function gmTitleByIgdb(igdbId) {
    const rows = await window.sb.query("game_titles",
      "igdb_id=eq." + encodeURIComponent(igdbId) + "&select=*&limit=1");
    return (rows && rows[0]) || null;
  }

  // Ajoute un jeu trouve par la recherche, en Envie : jeu console, ou suite
  // annoncee d'une licence suivie.
  //
  // Le titre peut deja exister : seede par le pipeline, ou frere de collection
  // d'une licence suivie (403 des 492 titres au 2026-11-21, sans statut donc
  // hors bibliotheque). Avant le 2026-11-24, un POST simple tombait alors en
  // 409 sur l'unicite de igdb_id, avec un « peut-etre deja dans ta
  // bibliotheque » faux. Desormais :
  //  - titre connu : reutilise tel quel, sans reecrire sa franchise ;
  //  - titre inconnu : franchise creee si sa collection IGDB l'est aussi, puis
  //    titre insere par upsert sur igdb_id (ignore-duplicates : seules les
  //    lignes reellement creees reviennent, ce qui dit si on l'a cree) ;
  //  - statut « Envie » par upsert ignore-duplicates sur title_id : un statut
  //    deja pose n'est jamais ecrase.
  // bootstrapped_at reste NULL : seule la phase B du pipeline, qui parcourt
  // reellement la collection, a le droit de le poser.
  //
  // Ne doit jamais avaler un echec en silence. Renvoie { ok, message } :
  // GmAddGame affiche le message, en erreur si ok vaut false.
  async function addConsoleGame(g) {
    const V = window.gamesView;
    let createdTitleId = null;
    try {
      await gmFreshHeaders();
      let title = (titles || []).find((t) => t.igdb_id === g.id) || await gmTitleByIgdb(g.id);
      let fr = title ? (franchisesById[title.franchise_id] || null) : null;
      if (!title) {
        fr = (franchises || []).find(
          (f) => g.collection_id != null && f.igdb_collection_id === g.collection_id) || null;
        if (!fr) {
          const created = await window.sb.postJSON(
            window.SUPABASE_URL + "/rest/v1/game_franchises",
            { igdb_collection_id: g.collection_id, name: g.collection_name || g.name, watched: true });
          fr = created[0];
          // Pousse des sa creation, pas a la fin : si la suite echoue, une
          // nouvelle tentative doit retrouver cette franchise plutot que d'en
          // recreer une et heurter le UNIQUE sur igdb_collection_id.
          setFranchisesLocal((cur) => V.mergeById(cur || G.franchises, [fr]));
        }
        // Meme fabrique de ligne que le rattrapage de collection ci-dessous et
        // que to_title_row() cote pipeline : statut, precision de date et hypes
        // compris, sans quoi isUpcoming() ne saurait pas trancher sur ce titre.
        const inserted = await gmUpsert("game_titles", [V.titleRow(g, fr.id)], "igdb_id", "ignore-duplicates");
        if (inserted.length) {
          title = inserted[0];
          createdTitleId = title.id;
        } else {
          // Course perdue contre le pipeline entre la lecture et l'ecriture.
          title = await gmTitleByIgdb(g.id);
          if (!title) throw new Error("titre introuvable apres upsert");
        }
      }
      // Insertion en place plutot qu'un rechargement de page : la carte
      // apparait dans l'instant. gmInvalidateTracker garantit qu'au prochain
      // retour sur l'onglet la verite reviendra du serveur.
      setTitlesLocal((cur) => V.mergeById(cur || G.titles, [title]));

      const known = (progressRows || []).find((p) => p.title_id === title.id);
      if (known) {
        return { ok: true, message: `« ${title.name} » est déjà dans ta bibliothèque (${V.STATUS_LABELS[known.status] || known.status}).` };
      }
      const prog = await gmUpsert("game_progress", [{ title_id: title.id, status: "wishlist" }],
                                  "title_id", "ignore-duplicates");
      gmInvalidateTracker();
      if (!prog.length) {
        // Statut deja pose ailleurs (autre appareil) : rien d'ecrit, et la
        // verite reviendra du serveur au prochain chargement.
        return { ok: true, message: `« ${title.name} » est déjà dans ta bibliothèque.` };
      }
      window.track && window.track("games_add", { igdb_id: g.id });
      setProgLocal((cur) => (cur || G.progress || []).concat([prog[0]]));
      // Le rail « A venir » doit dire la verite tout de suite, pas demain : le
      // jeu ajoute s'il n'est pas encore sorti, puis ses freres de collection.
      //
      // Son propre try, et c'est essentiel : l'ajout a deja reussi et ses
      // lignes sont ecrites. Laisser une panne IGDB remonter au catch principal
      // declencherait la suppression compensatoire et afficherait « Ajout
      // impossible » alors que le jeu EST dans la bibliotheque. On avale donc,
      // et le sync de la nuit rattrapera.
      try {
        const today = new Date().toISOString().slice(0, 10);
        await pushUpcoming([title], today);
        await syncFranchiseUpcoming(fr);
      } catch (e) {
        window.track && window.track("error_shown",
          { context: "games_upcoming_sync", message: e.message });
      }
      return { ok: true, message: `« ${title.name} » ajouté à tes envies.` };
    } catch (e) {
      // Un titre cree PAR CE GESTE dont le statut n'a pas pu etre ecrit : sans
      // ligne de progression et sans steam_appid, buildLibrary l'exclut, il
      // serait invisible pour toujours tout en occupant son igdb_id (UNIQUE).
      // On defait donc ce qu'on vient de creer. Jamais un titre preexistant :
      // il appartient au pipeline (il peut porter un steam_appid).
      if (createdTitleId) {
        try {
          await window.sb.deleteRequest(
            window.SUPABASE_URL + "/rest/v1/game_titles?id=eq." + createdTitleId);
        } catch (_) { /* best effort */ }
      }
      // Invalide le cache AVANT de renvoyer l'echec : une franchise a pu etre
      // creee avant l'echec ; elle a ete poussee dans franchisesLocal des sa
      // creation, donc une nouvelle tentative dans cette session la retrouve.
      // L'invalidation couvre le cas ou l'utilisateur quitte l'onglet entre
      // les deux : la verite revient alors du serveur.
      gmInvalidateTracker();
      window.track && window.track("error_shown", { context: "games_add", message: e.message });
      return { ok: false, message: "Ajout impossible pour l'instant. Réessaie dans un moment." };
    }
  }

  // « Envie » depuis le rail : le titre existe deja en base (l'evenement le
  // reference), il suffit de lui poser le statut pour qu'il entre en
  // bibliotheque. Le jeu reste dans le rail : il n'est pas sorti.
  function wishFromRail(it) {
    const t = titlesById[it.titleId];
    if (!t) return;
    const prog = (progressRows || []).find((p) => p.title_id === t.id) || null;
    writeProgress({ t, prog }, { status: "wishlist" }, { surface: "upcoming" });
  }

  // Les track() partent APRES le PATCH reussi, jamais avant (meme convention
  // que cockpit/home.jsx::GamesBriefCard) : ces compteurs sont la sonde de
  // survie du lot (docs/telemetry.md), un compteur qui monte sur une
  // ecriture refusee fausse la decision.
  //
  // Un jeu du rail peut porter plusieurs evenements non acquittes (« annonce »
  // puis « date ») : « vu » les acquitte tous, sinon le second ressortirait.
  async function ackRelease(it) {
    const ids = (it.eventIds && it.eventIds.length) ? it.eventIds : [it.id];
    const before = releases;
    setRelLocal(before.map((r) => (ids.includes(r.id) ? { ...r, acknowledged: true } : r)));
    try {
      await gmPatch("/rest/v1/game_releases?id=in.(" + ids.join(",") + ")", { acknowledged: true });
      window.track && window.track("games_release_ack",
        { event_type: it.eventType || null, surface: "gaming" });
      gmInvalidateTracker();
    } catch (e) {
      setRelLocal(before);
      window.cockpitToast && window.cockpitToast("Impossible d'acquitter, réessaie.", { kind: "error" });
      window.track && window.track("error_shown", { context: "games_ack", message: e.message });
    }
  }

  // Acquitte d'abord les evenements de la licence, PUIS la passe en non
  // suivie — jamais l'inverse. Dans cet ordre, une defaillance partielle
  // (premiere ecriture OK, seconde en echec) laisse des evenements acquittes
  // sans plus d'effet qu'un clic "vu", et une licence toujours suivie que
  // l'utilisateur peut re-cliquer. Dans l'ordre inverse, une defaillance
  // partielle laisserait la licence non suivie en base alors que ses
  // evenements, jamais acquittes, continueraient de reapparaitre dans le
  // rail — un etat coince dont l'utilisateur ne peut ni sortir ni comprendre
  // l'origine.
  async function unwatchFranchise(it) {
    const before = releases;
    setRelLocal(before.map((r) => (r.franchise_id === it.franchiseId ? { ...r, acknowledged: true } : r)));
    try {
      await gmPatch("/rest/v1/game_releases?franchise_id=eq." + it.franchiseId + "&acknowledged=eq.false",
                    { acknowledged: true });
      await gmPatch("/rest/v1/game_franchises?id=eq." + it.franchiseId, { watched: false });
      window.track && window.track("games_unwatch_franchise", { franchise: it.franchiseId, surface: "gaming" });
      gmInvalidateTracker();
    } catch (e) {
      setRelLocal(before);
      window.cockpitToast && window.cockpitToast("Impossible de retirer la licence, réessaie.", { kind: "error" });
      window.track && window.track("error_shown", { context: "games_unwatch", message: e.message });
    }
  }

  const lastGame = (D.in_progress && D.in_progress[0]) || null;
  // Le hero lit genres14j — la meme source que la §4 Genres (bibliotheque x
  // genres IGDB de game_titles) — et non D.genres_30d, calcule depuis
  // steam_game_details, enrichie a 5 lignes sur 102. Avec cette derniere, la
  // premiere ligne lue de l'onglet annoncait « Genre dominant 14 j :
  // Occasionnel (100 %) » trois ecrans au-dessus d'une §4 qui disait « Rien
  // joué ces 14 derniers jours. ». La branche « pas d'activite Steam
  // mesurable » ci-dessous dit desormais la meme chose que la §4.
  const topGenre = genres14j[0] || null;
  const heroEyebrowParts = [];
  const livePlatforms = (D.profiles || []).filter(p => !p._placeholder).map(p => p.platform.toLowerCase());
  if (livePlatforms.length) heroEyebrowParts.push(livePlatforms.join(" + "));
  if (D.totals && D.totals.hours_total) heroEyebrowParts.push(`${Math.round(D.totals.hours_total).toLocaleString("fr-FR")}h cumulées Steam`);
  // L'âge des chiffres Steam : le relevé du jour n'arrive qu'en début
  // d'après-midi, le matin l'onglet montre celui de la veille et le dit.
  const snapshotLabel = window.gamesView.snapshotLabel(D.snapshot_date, todayIso);
  const snapshotAge = window.gamesView.daysBetween(D.snapshot_date, todayIso);
  if (snapshotLabel) heroEyebrowParts.push(snapshotLabel);

  return (
    <div className="gm-wrap" data-screen-label="Gaming">
      {/* ══ HERO ══ */}
      <header className="gm-hero">
        <div>
          <div className={`gm-hero-eyebrow ${snapshotAge != null && snapshotAge >= 2 ? "is-stale" : ""}`}>
            {heroEyebrowParts.length ? heroEyebrowParts.join(" · ") : "gaming · en attente du premier relevé Steam"}
          </div>
          <h1 className="gm-hero-title">
            <em>{(D.totals?.last30 || 0).toFixed(1)}h</em> sur 30 jours<br />
            {D.totals?.games_played || 0} jeu{(D.totals?.games_played || 0) > 1 ? "x" : ""} lancé{(D.totals?.games_played || 0) > 1 ? "s" : ""} sur <em>{D.totals?.games_owned || 0}</em>, {D.totals?.backlog_count || 0} jamais ouvert{(D.totals?.backlog_count || 0) > 1 ? "s" : ""}.
          </h1>
          <p className="gm-hero-sub">
            {topGenre
              ? <>Genre dominant 14j : <strong>{topGenre.name}</strong> ({topGenre.pct}%). </>
              : <>Pas d'activité Steam mesurable sur les 14 derniers jours. </>
            }
            Part de la bibliothèque déjà lancée : {D.totals?.launched_pct || 0} %.
          </p>
        </div>

        <div className="gm-last">
          {lastGame ? (
            <>
              <div className="gm-last-cover" style={{ background: lastGame.cover }}>
                <div className="gm-last-platform">{lastGame.platform}</div>
                <div className="gm-last-cover-title">{lastGame.title}</div>
              </div>
              <div className="gm-last-meta">
                <div className="gm-last-label">dernière activité · {lastGame.last_session}</div>
                <div className="gm-last-title">{lastGame.title}</div>
                <div className="gm-last-sub">
                  {lastGame.played_h !== null && lastGame.played_h !== undefined ? <><strong>{lastGame.played_h}h</strong> all-time</> : null}
                  {lastGame.hltb_main ? <> · {lastGame.hltb_main}h HLTB</> : null}
                  {lastGame.progress_pct !== null && lastGame.progress_pct !== undefined ? <> · <strong>{(lastGame.progress_pct * 100).toFixed(0)}%</strong></> : null}
                </div>
                <div className="gm-last-stats">
                  <span><strong>{lastGame.genre}</strong></span>
                  {lastGame.hltb_main && lastGame.played_h !== null
                    ? <span>reste <strong>{Math.max(0, lastGame.hltb_main - lastGame.played_h)}h</strong> estimées</span>
                    : <span>{lastGame.note || ""}</span>}
                </div>
              </div>
            </>
          ) : (
            <div className="gm-last-meta" style={{ padding: 24, opacity: 0.6 }}>
              <div className="gm-last-label">aucune session récente</div>
              <div className="gm-last-title">—</div>
              <div className="gm-last-sub">Pas de jeu joué les 14 derniers jours.</div>
            </div>
          )}
        </div>
      </header>

      {/* ══ PROFILS PLATEFORMES ══ */}
      <div className="gm-profiles">
        {(D.profiles || []).map((p) => (
          <div className={`gm-profile ${p._placeholder ? "is-placeholder" : ""}`} key={p.id} style={p._placeholder ? { opacity: 0.45 } : null}>
            <div className="gm-profile-head">
              <div className="gm-profile-badge">
                <span className="gm-profile-dot" style={{ background: p.accent }}></span>
                <div>
                  <div className="gm-profile-name">{p.platform}</div>
                  <div className="gm-profile-handle">{p.handle}</div>
                </div>
              </div>
            </div>
            <div className="gm-profile-main">
              <span className="gm-profile-main-val">{(p.hours_total || 0).toLocaleString("fr-FR")}</span>
              <span className="gm-profile-main-unit">h</span>
            </div>
            <div className="gm-profile-sub">
              {p._placeholder ? (
                <em>pipeline non branché</em>
              ) : (
                <>
                  <strong>{p.games_played || 0}</strong>/{p.games_owned || 0} jeux lancés<br />
                  {p.achievements ? <>{p.achievements.toLocaleString("fr-FR")} achievements</> :
                   p.trophies ? <>{p.trophies.platinum} platines · {p.trophies.gold} or</> : "—"}
                  {p.gamerscore ? <> · {p.gamerscore.toLocaleString("fr-FR")} gs</> : null}
                </>
              )}
            </div>
          </div>
        ))}
      </div>

      {/* ══ À VENIR ══ */}
      <section className="gm-section">
        <div className="gm-section-head">
          <h2 className="gm-section-title">À venir · <em>dans tes licences suivies</em></h2>
          <span className="gm-section-meta">{upcoming.length} jeu{upcoming.length > 1 ? "x" : ""} à venir</span>
        </div>
        <GmUpcoming items={upcoming} statusByTitle={statusByTitle}
                    onAck={ackRelease} onUnwatch={unwatchFranchise}
                    onWish={wishFromRail} canWish={(it) => !!(it.titleId && titlesById[it.titleId])} />
      </section>

      {/* ══ MA BIBLIOTHÈQUE ══ */}
      <section className="gm-section">
        <div className="gm-section-head">
          <h2 className="gm-section-title">Ma bibliothèque</h2>
          <span className="gm-section-meta">{libraryView.length} jeu{libraryView.length > 1 ? "x" : ""}</span>
        </div>
        <div className="gm-lib-toolbar">
          <input className="gm-lib-search" type="search" placeholder="Chercher un jeu…"
                 aria-label="Chercher un jeu dans ma bibliothèque"
                 value={libQuery} onChange={(e) => setLibQuery(e.target.value)} />
          <div className="gm-lib-chips" role="group" aria-label="Filtrer par statut">
            {GM_STATUS_ORDER.map((s) => (
              <button key={s} type="button"
                      className={`gm-lib-filter ${libStatuses.includes(s) ? "is-on" : ""}`}
                      aria-pressed={libStatuses.includes(s)}
                      onClick={() => toggleStatus(s)}>
                {window.gamesView.STATUS_LABELS[s]}
              </button>
            ))}
          </div>
          {/* Plateforme = ou le jeu est POSSEDE (declaration en fiche, ou
              appartenance Steam a defaut), jamais ou il sort. */}
          <div className="gm-lib-chips" role="group" aria-label="Filtrer par plateforme">
            {GM_PLATFORM_ORDER.map((p) => (
              <button key={p} type="button"
                      className={`gm-lib-filter ${libPlatforms.includes(p) ? "is-on" : ""}`}
                      aria-pressed={libPlatforms.includes(p)}
                      onClick={() => togglePlatform(p)}>
                {p}
              </button>
            ))}
          </div>
          <select className="gm-lib-sort" value={libSort} aria-label="Trier la bibliothèque"
                  onChange={(e) => setLibSort(e.target.value)}>
            <option value="hours">Heures jouées</option>
            <option value="recent">Joué récemment</option>
            <option value="name">Nom</option>
            <option value="rating">Ma note</option>
          </select>
          <GmAddGame onAdded={addConsoleGame} libraryStatus={(igdbId) => libraryByIgdb.get(igdbId) || null} />
        </div>
        {/* Suggestions de tri : des questions calculées depuis ce que la base
            sait déjà, sans compteur. Chaque carte se qualifie en un geste et
            sort de la liste dès que son statut est posé. */}
        {suggestionsShown.length > 0 && (
          <div className="gm-lib-suggest">
            <span className="gm-lib-suggest-label" id="gm-suggest-label">À trier :</span>
            <div className="gm-lib-chips" role="group" aria-labelledby="gm-suggest-label">
              {suggestionsShown.map((s) => (
                <button key={s.key} type="button"
                        className={`gm-lib-filter is-suggest ${libSuggest === s.key ? "is-on" : ""}`}
                        aria-pressed={libSuggest === s.key}
                        onClick={() => toggleSuggest(s.key)}>
                  {s.label}
                </button>
              ))}
            </div>
          </div>
        )}
        {activeSuggestion && <p className="gm-lib-hint">{activeSuggestion.hint}</p>}
        <GmLibrary cards={libraryView}
                   onOpen={(c) => setSheetTitleId(c.t.id)}
                   onStatus={(c, s) => writeProgress(c, { status: s }, { surface: "card", suggestion: libSuggest })}
                   showProgress={libSuggest === "almost"}
                   emptyText={activeSuggestion ? "Plus rien à trier ici. Bien joué." : null} />
      </section>

      {/* ══ §1 EN COURS ══ */}
      <section className="gm-section">
        <div className="gm-section-head">
          <span className="gm-section-num">01</span>
          <h2 className="gm-section-title">En cours · <em>{(D.in_progress || []).length} jeu{(D.in_progress || []).length > 1 ? "x" : ""} actif{(D.in_progress || []).length > 1 ? "s" : ""}</em></h2>
          <span className="gm-section-meta">heures jouées · dernière activité</span>
        </div>
        {(D.in_progress || []).length === 0 ? (
          <div className="gm-empty">Aucun jeu joué les 14 derniers jours sur Steam.</div>
        ) : (
        <div className="gm-ip-grid">
          {D.in_progress.map((g) => (
            <div className="gm-ip-card" key={g.title}>
              <div className="gm-ip-cover" style={{ background: g.cover }}>
                <div className="gm-ip-cover-plat">{g.platform}</div>
                <div className={`gm-ip-cover-status ${g.comfort ? "comfort" : g.status}`}>
                  {g.comfort ? "comfort" : g.status}
                </div>
              </div>
              <div className="gm-ip-body">
                <div className="gm-ip-head">
                  <div className="gm-ip-title">{g.title}</div>
                  <div className="gm-ip-genre">{g.genre}</div>
                </div>
                {g.hltb_main && g.progress_pct !== null ? (
                  <>
                    <div className="gm-ip-progress">
                      <div className="gm-ip-progress-head">
                        <span><strong>{g.played_h}h</strong> / {g.hltb_main}h</span>
                        <span>{(g.progress_pct * 100).toFixed(0)}%</span>
                      </div>
                      <div className="gm-ip-bar"><div className="gm-ip-bar-fill" style={{ width: `${g.progress_pct * 100}%` }}></div></div>
                    </div>
                    <div className="gm-ip-last">{g.last_session}</div>
                  </>
                ) : (
                  <>
                    <div className="gm-ip-progress">
                      <div className="gm-ip-progress-head">
                        <span><strong>{g.played_h || 0}h</strong> all-time</span>
                        <span>{g.last_session}</span>
                      </div>
                    </div>
                  </>
                )}
                <div className="gm-ip-note">{g.note}</div>
              </div>
            </div>
          ))}
        </div>
        )}
      </section>

      {/* ══ §3 ACTIVITÉ ══ */}
      <section className="gm-section">
        <div className="gm-section-head">
          <span className="gm-section-num">03</span>
          <h2 className="gm-section-title">Temps de jeu · <em>tendance longue</em></h2>
          <span className="gm-section-meta">heures/jour · moyenne mobile 7j</span>
        </div>
        <div className="gm-chart-wrap" style={{ marginBottom: 20 }}>
          <div className="gm-chart-head">
            <div style={{ fontFamily: "var(--font-mono)", fontSize: 10.5, color: "var(--tx2)" }}>
              <span style={{ display: "inline-block", width: 8, height: 8, borderRadius: "50%", background: "var(--accent)", marginRight: 6 }}></span>
              heures/jour
              <span style={{ display: "inline-block", width: 8, height: 8, borderRadius: "50%", background: "var(--accent)", opacity: 0.3, margin: "0 6px 0 18px" }}></span>
              moyenne mobile 7j
            </div>
            <div className="gm-range">
              {["30j", "90j"].map((r) => (
                <button
                  key={r}
                  className={`gm-range-btn ${chartRange === r ? "is-active" : ""}`}
                  onClick={() => setChartRange(r)}
                >{r}</button>
              ))}
            </div>
          </div>
          {(D.daily_sessions || []).length > 0
            ? <GmActivityChart series={D.daily_sessions} range={chartRange} />
            : <div className="gm-empty">Pas de stats quotidiennes — pipeline trop récent.</div>}
        </div>
      </section>

      {/* ══ §4 GENRES ══ */}
      <section className="gm-section">
        <div className="gm-section-head">
          <span className="gm-section-num">04</span>
          <h2 className="gm-section-title">Genres · <em>répartition 14j</em></h2>
          <span className="gm-section-meta">basé sur playtime_2weeks Steam · {Math.round(genres14j.reduce((a, g) => a + g.minutes, 0) / 60)}h</span>
        </div>
        {genres14j.length === 0 ? (
          <div className="gm-empty">Rien joué ces 14 derniers jours.</div>
        ) : (
        <>
        <div className="gm-genre-bar">
          {genres14j.map((g, i) => (
            <div
              key={g.name}
              className="gm-genre-bar-seg"
              style={{ flex: g.pct, background: GM_GENRE_PALETTE[i % GM_GENRE_PALETTE.length] }}
              title={`${g.name} · ${g.pct}% · ${Math.round(g.minutes / 60)}h`}
            >
              {g.pct > 6 ? `${g.pct}%` : ""}
            </div>
          ))}
        </div>
        <div className="gm-genre-split">
          <div className="gm-genre-table">
            {genres14j.map((g, i) => (
              <div className="gm-genre-row" key={g.name}>
                <div className="gm-genre-dot" style={{ background: GM_GENRE_PALETTE[i % GM_GENRE_PALETTE.length] }}></div>
                <div className="gm-genre-label">{g.name}</div>
                <div className="gm-genre-share">{g.pct}%</div>
                <div className="gm-genre-hrs">{Math.round(g.minutes / 60)}h</div>
              </div>
            ))}
          </div>
          <div>
            <p style={{
              fontFamily: "var(--font-serif)",
              fontSize: 14.5,
              fontStyle: "italic",
              color: "var(--tx2)",
              lineHeight: 1.55,
              textWrap: "pretty"
            }}>
              Répartition calculée depuis le temps de jeu Steam des 14 derniers jours,
              pondérée par les genres IGDB de chaque titre de ta bibliothèque. Un jeu
              multi-genres partage ses minutes entre eux ; à défaut de genre connu, il
              tombe dans « Autre ».
            </p>
          </div>
        </div>
        </>
        )}
      </section>

      {/* ══ §7 ACHIEVEMENTS ══ */}
      <section className="gm-section">
        <div className="gm-section-head">
          <span className="gm-section-num">07</span>
          <h2 className="gm-section-title">Achievements · <em>derniers débloqués</em></h2>
          <span className="gm-section-meta">{(D.recent_achievements || []).length} affichés</span>
        </div>
        {(D.recent_achievements || []).length === 0 ? (
          <div className="gm-empty">Aucun achievement Steam tracké pour l'instant — phase D du pipeline ne déclenche que sur les jeux joués les 14 derniers jours.</div>
        ) : (
        <div className="gm-ach-list">
          {D.recent_achievements.map((a, i) => (
            <div className="gm-ach" key={i}>
              <div className={`gm-ach-ico ${a.type}`}>
                {a.type === "platinum" ? "PLT" :
                 a.type === "gold" ? "OR" :
                 a.type === "silver" ? "AG" :
                 a.type === "bronze" ? "BZ" :
                 a.type === "rank" ? "★" : "●"}
              </div>
              <div className="gm-ach-meta">
                <div className="gm-ach-label">{a.label}</div>
                <div className="gm-ach-game">{a.game} · {a.date}</div>
              </div>
              <div className="gm-ach-num">
                {a.rarity !== null && a.rarity !== undefined && (
                  <>
                    <strong>{a.rarity.toFixed(1)}%</strong><br />
                    des joueurs
                  </>
                )}
              </div>
            </div>
          ))}
        </div>
        )}
      </section>

      {/* ══ §8 MILESTONES ══ */}
      <section className="gm-section">
        <div className="gm-section-head">
          <span className="gm-section-num">08</span>
          <h2 className="gm-section-title">Indicateurs · <em>tableau de bord</em></h2>
          <span className="gm-section-meta">depuis Steam</span>
        </div>
        <div className="gm-milestones">
          {(D.milestones || []).map((m) => (
            <div className="gm-milestone" key={m.label}>
              <div className="gm-milestone-label">{m.label}</div>
              <div className="gm-milestone-value">{m.value}</div>
              <div className="gm-milestone-sub">{m.sub}</div>
              {m.progress !== undefined && (
                <div className="gm-milestone-bar">
                  <div className="gm-milestone-bar-fill" style={{ width: `${(m.progress * 100).toFixed(0)}%` }}></div>
                </div>
              )}
            </div>
          ))}
        </div>
      </section>

      <GmSheet card={sheetCard}
               franchise={sheetCard ? franchisesById[sheetCard.franchiseId] : null}
               platforms={PLATFORMS}
               onClose={() => setSheetTitleId(null)}
               onStatus={(c, s) => writeProgress(c, { status: s })}
               onRating={(c, r) => writeProgress(c, { rating: r })}
               onPlatform={(c, p) => writeProgress(c, { platform: p })}
               onWatch={toggleWatch} />
    </div>
  );
}

window.PanelGaming = PanelGaming;
