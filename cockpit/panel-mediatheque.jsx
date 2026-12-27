// cockpit/panel-mediatheque.jsx
// Médiathèque : ce qu'on regarde maintenant, ce qui arrive, la collection.
// Le même composant sert l'onglet du cockpit et la page mediatheque.html.
//
// Deux bandes. Sur la tôle, ce qui se décide, toutes sections confondues : la
// proposition du moment dans son verre noir, ce qui est en cours, les mots
// japonais, l'agenda, les nouvelles. Sur la fiche, la collection, une section
// à la fois. Avant d'ajouter un bloc, se demander à quelle bande il appartient.
//
// Rien de contractuel ne se calcule ici : statuts, choix du soir, libellés et
// dates vivent dans cockpit/lib/mediatheque-view.js (window.mdtView), testés
// par tests/test_mediatheque_view.mjs. L'instant du rendu (`now`) est passé
// partout : un épisode diffusé à 15 h compte dès 15 h.
//
// Données : window.MEDIATHEQUE_DATA. Ses tableaux sont ceux que le chargeur
// garde en cache : on les modifie EN PLACE, jamais par des copies filtrées,
// sinon un titre retiré réapparaît au retour sur l'onglet.
(function () {
  const { useState, useMemo, useEffect, useLayoutEffect, useRef, useCallback } = React;
  const { cx, fmt, Page, Band, Glass, Head, Section, Btn, Rest, Ext, Seg, Chip, Chips, Search, Select, Meter, Poster, List, Row, Sheet, Empty, Skeleton, scroller, toast, useKept } = window.UI;
  const Ico = window.Icon;
  const V = window.mdtView;

  // Le geste réel de l'onglet est le rattrapage : dix « +1 » en cinq secondes.
  // Une écriture part 400 ms après le dernier. Pendant 6 s, il s'annule là où on
  // l'a fait, et ce que la page met en avant reste figé : aucun titre ne glisse
  // sous le doigt.
  const WRITE_DEBOUNCE_MS = 400;
  const FREEZE_MS = 6000;
  // Au retour après 5 min d'absence, les données sont relues : iOS suspend
  // l'application, un onglet de PC reste ouvert des jours.
  const STALE_MS = 5 * 60 * 1000;
  const CLOCK_MS = 5 * 60 * 1000;           // l'heure avance : épisodes sortis, bascule du soir
  const RELOAD_AFTER_MS = 6 * 3600 * 1000;  // onglet resté visible des heures
  // « Vu ? » au retour d'un lien : un épisode d'anime dure 24 min.
  const WATCH_MIN_MS = 15 * 60 * 1000;
  const WATCH_MAX_MS = 6 * 3600 * 1000;
  const LINK_WAIT_MS = 4000;                // au-delà, on n'attend plus le lien de diffusion
  const PAGE_FIRST = 60, PAGE_MORE = 40;
  // Une seconde touche dans ce délai visait encore ce qui vient de changer.
  const DOUBLE_MS = 600;

  const BUDGETS = [{ value: 30, label: "30 min" }, { value: 60, label: "1 h" }, { value: null, label: "2 h et plus" }];
  const BUDGET_KEY = "mdt.tonightBudget";
  const SECTION_KEY = "mdt.section";
  // Une section = un `media_type`. Ajouter un type, c'est ajouter une ligne ici.
  const SECTIONS = [
    { id: "anime", label: "Animes", none: "Aucun anime", one: "un anime" },
    { id: "tv", label: "Séries", none: "Aucune série", one: "une série" },
    { id: "movie", label: "Films", none: "Aucun film", one: "un film" },
    { id: "manga", label: "Mangas", none: "Aucun manga", one: "un manga" },
  ];
  const SECTION_IDS = SECTIONS.map((s) => s.id);
  // D'abord ce qu'on pourrait commencer : ce qui est en cours est déjà dans
  // l'autre bande.
  const SORTS = [
    { value: "todo", label: "À voir d'abord" },
    { value: "activity", label: "Dernière activité" },
    { value: "added", label: "Date d'ajout" },
    { value: "alpha", label: "Alphabétique" },
  ];
  const STATE_RANK = { to_watch: 0, watching: 1, up_to_date: 2, seen: 3, shelved: 4 };
  const TYPE_NAME = { anime: "Anime", tv: "Série", movie: "Film", manga: "Manga" };
  const FORMAT_NAME = { TV_SHORT: "format court", MOVIE: "film", OVA: "OVA", ONA: "diffusé en ligne", SPECIAL: "épisode spécial", ONE_SHOT: "histoire courte", NOVEL: "roman" };

  // Le tiret qui ouvre un sous-titre (« Konosuba -God's blessing ») reste avec lui.
  const tidy = (title) => title.replace(/ -(?=\S)/g, " -\u2060");
  const titleOf = (f) => tidy(V.titleOf(f) || "Sans titre");
  const loader = () => window.cockpitDataLoader || null;
  const noop = () => {};

  // Une erreur reste à l'écran jusqu'au geste suivant, qui la contredirait en
  // réussissant. Gardée ici et non dans l'onglet : elle lui survit.
  let failed = null;
  function say(text, opts) {
    const close = toast(text, opts);
    if (opts && opts.kind === "error") failed = close;
  }
  function hush() {
    if (failed) failed();
    failed = null;
  }

  // Le dernier lien suivi, gardé sur l'appareil et partagé avec le Brief
  // (cockpit/home.jsx) : { entry, franchise, movie, ep, title, at, asked }. iOS
  // ferme volontiers l'application pendant l'épisode : la question l'attend.
  const WATCHING = "mdt.watching";
  const readWatching = () => { try { return JSON.parse(localStorage.getItem(WATCHING) || "null"); } catch { return null; } };
  const keepWatching = (w) => { try { if (w) localStorage.setItem(WATCHING, JSON.stringify(w)); else localStorage.removeItem(WATCHING); } catch { /* navigation privée */ } };

  // `surface` distingue la page installée de l'onglet ; il passe en dernier
  // pour qu'aucun payload ne puisse l'écraser (docs/telemetry.md).
  function surface() {
    try {
      return (window.matchMedia && window.matchMedia("(display-mode: standalone)").matches) || window.navigator.standalone ? "pwa" : "cockpit";
    } catch { return "cockpit"; }
  }
  function mdtTrack(type, payload) {
    if (window.track) window.track(type, Object.assign({}, payload || {}, { surface: surface() }));
  }

  // Temps disponible, daté du jour de DÉBUT de soirée : à minuit et demi, le
  // choix fait à 23 h 50 vaut encore. Lu aussi par le Brief (cockpit/shell.jsx).
  function sessionDay(ms) {
    const d = new Date(V.sessionDayOf(ms));
    const p2 = (n) => String(n).padStart(2, "0");
    return `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`;
  }
  function readBudget(ms) {
    try {
      const raw = JSON.parse(localStorage.getItem(BUDGET_KEY) || "null");
      if (raw && raw.d === sessionDay(ms)) return raw.b;
    } catch { /* clé illisible : on repart du défaut */ }
    return 60;
  }
  function writeBudget(b, ms) {
    try { localStorage.setItem(BUDGET_KEY, JSON.stringify({ d: sessionDay(ms), b })); } catch { /* le choix vit le temps de la visite */ }
  }
  // La section de la dernière visite ; si elle est vide, la première qui ne
  // l'est pas.
  function readSection(franchises) {
    let id = "anime";
    try {
      const raw = localStorage.getItem(SECTION_KEY);
      if (SECTION_IDS.includes(raw)) id = raw;
    } catch { /* même repli */ }
    const has = (s) => franchises.some((f) => V.typeOf(f) === s);
    return has(id) ? id : SECTION_IDS.find(has) || id;
  }
  function writeSection(id) { try { localStorage.setItem(SECTION_KEY, id); } catch { /* sans effet */ } }
  // Le titre que le Brief demande d'ouvrir (cockpit/home.jsx), lu une seule fois.
  function readFocus() {
    try {
      const id = localStorage.getItem("mediatheque-focus");
      localStorage.removeItem("mediatheque-focus");
      return id;
    } catch { return null; /* navigation privée */ }
  }

  // ── Lignes de progression : l'état local et celui de la base ──────────
  // Chaque ligne porte, en plus de ses colonnes :
  //   _local          : créée ici, pas encore confirmée ;
  //   _srv_updated_at : updated_at tel que la base le connaît (la colonne, elle,
  //                     bouge dès le geste, pour le tri) ;
  //   _srv_value      : la dernière valeur confirmée, pour revenir en arrière.
  // L'écriture est conditionnée à _srv_updated_at : si un autre appareil a
  // écrit entre-temps, rien n'est écrasé.
  function rowOf(entryId) {
    const all = window.MEDIATHEQUE_DATA && window.MEDIATHEQUE_DATA.progress;
    return (Array.isArray(all) && all.find((p) => p.entry_id === entryId)) || null;
  }
  function serverOf(row) {
    if (!row || row._local) return { exists: false, updatedAt: null, value: 0 };
    return {
      exists: true,
      updatedAt: row._srv_updated_at || row.updated_at,
      value: row._srv_value != null ? row._srv_value : row.episodes_watched || 0,
    };
  }
  function setLocal(entryId, value) {
    const nowIso = new Date().toISOString();
    const row = rowOf(entryId);
    if (!row) {
      window.MEDIATHEQUE_DATA.progress.push({ entry_id: entryId, episodes_watched: value, rating: null, updated_at: nowIso, _local: true });
      return;
    }
    if (!row._local) {
      if (row._srv_updated_at == null) row._srv_updated_at = row.updated_at;
      if (row._srv_value == null) row._srv_value = row.episodes_watched || 0;
    }
    row.episodes_watched = value;
    row.updated_at = nowIso;
  }
  function adoptRow(entryId, server) {
    const all = window.MEDIATHEQUE_DATA.progress;
    const i = all.findIndex((p) => p.entry_id === entryId);
    if (!server) { if (i >= 0) all.splice(i, 1); return; }
    const fresh = Object.assign({}, server, { _local: false, _srv_updated_at: server.updated_at, _srv_value: server.episodes_watched });
    if (i >= 0) Object.assign(all[i], fresh);
    else all.push(fresh);
  }
  function rollbackLocal(entryId) {
    const all = window.MEDIATHEQUE_DATA.progress;
    const row = rowOf(entryId);
    if (!row) return;
    if (row._local) {
      if (row.rating == null) all.splice(all.indexOf(row), 1);
      else row.episodes_watched = 0;
      return;
    }
    const srv = serverOf(row);
    row.episodes_watched = srv.value;
    row.updated_at = srv.updatedAt;
  }
  function removeWhere(arr, pred) {
    if (!Array.isArray(arr)) return;
    for (let i = arr.length - 1; i >= 0; i--) if (pred(arr[i])) arr.splice(i, 1);
  }

  // Écrit une valeur ABSOLUE sans écraser plus récent : ligne connue, modification
  // conditionnée à son updated_at ; ligne inconnue, insertion qui ignore un
  // doublon. Aucune ligne touchée = quelqu'un a écrit entre-temps : on relit.
  // Rend { status: "ok" | "conflict", row }.
  const guarded = (entryId, srv) => `media_progress?entry_id=eq.${entryId}&updated_at=eq.${encodeURIComponent(srv.updatedAt)}`;
  const reread = async (entryId) => (await window.sb.query("media_progress", "entry_id=eq." + entryId))[0] || null;
  async function persistProgress(entryId, value) {
    const srv = serverOf(rowOf(entryId)), sent = { episodes_watched: value, updated_at: new Date().toISOString() };
    const rows = srv.exists
      ? await window.sb.write("PATCH", guarded(entryId, srv), sent).catch((e) => { if (e.empty) return []; throw e; })
      : await window.sb.write("POST", "media_progress?on_conflict=entry_id", [{ entry_id: entryId, ...sent }], "resolution=ignore-duplicates");
    return rows.length ? { status: "ok", row: rows[0] } : { status: "conflict", row: await reread(entryId) };
  }
  // Annuler une rafale qui avait CRÉÉ la ligne, c'est la supprimer, sous la
  // même garde.
  async function deleteProgress(entryId) {
    const srv = serverOf(rowOf(entryId));
    if (!srv.exists || (await window.sb.write("DELETE", guarded(entryId, srv))).length) return { status: "ok", row: null };
    return { status: "conflict", row: await reread(entryId) };
  }

  // ── Mots ──────────────────────────────────────────────────────────────
  // Une majuscule ne survit pas au milieu d'une phrase, sauf celle d'un sigle.
  const lowerFirst = (t) => (/^OVA/.test(t) ? t : t.charAt(0).toLowerCase() + t.slice(1));
  const upperFirst = (t) => t.charAt(0).toUpperCase() + t.slice(1);
  const joined = (...parts) => parts.filter(Boolean).join(", ");
  // Dans une colonne étroite, un nombre reste avec son mot : « 10 épisodes »,
  // « épisode 16 », « 2 h 07 », « 7 sur 10 », « le 2 avril », « en octobre 2027 ».
  const glue = (t) => t.replace(/(\d) (?=\S)/g, "$1\u00a0").replace(/(épisode|tome|saison|partie|noté|h|sur|le) (?=\d)/gi, "$1\u00a0").replace(/ (?=(19|20)\d\d\b)/g, "\u00a0").replace(/ en (?=\S+\u00a0\d{4})/g, " en\u00a0");
  const whole = (t) => t.replace(/ /g, "\u00a0");   // une date ne se coupe pas
  const isManga = (entry) => !!entry && entry.kind === "manga";
  // « épisode 9 vu », « tomes 3 à 5 lus », « film vu ». `from` : la valeur d'avant.
  function doneWords(entry, value, from = value - 1) {
    if (entry.kind === "movie") return "film vu";
    const unit = V.unitLongOf(entry), verb = isManga(entry) ? "lu" : "vu";
    return value - from > 1 ? `${unit}s ${from + 1} à ${value} ${verb}s` : `${unit} ${value} ${verb}`;
  }
  // Un film garde son nom et son affiche, même au milieu d'une licence ; une
  // saison prend ceux de sa licence.
  const nameOf = (card, entry) => tidy(V.nameOf(entry, card.f) || "Sans titre");
  const coverOf = (card, entry) => (entry && entry.kind === "movie" && entry.cover_url) || card.f.cover_url;
  // Valeur après un « +1 » : on s'arrête à ce qui est sorti, sauf pour un manga
  // dont le nombre de tomes n'est pas connu.
  function plusOne(entry, watched, now) {
    const open = isManga(entry) && !(entry.episodes_total > 0);
    return open ? watched + 1 : Math.min(V.released(entry, now), watched + 1);
  }
  // « +1 épisode », « Marquer vu », puis « Vu » le temps que le film s'en aille.
  // `data-plus` : là où le clavier revient.
  function MdtPlus({ entry, watched, title, ...rest }) {
    const movie = entry.kind === "movie", manga = isManga(entry);
    const label = movie ? (watched ? `${title}, film vu` : `Marquer ${title} vu`) : `Marquer ${manga ? "le tome" : "l'épisode"} ${watched + 1} de ${title} ${manga ? "lu" : "vu"}`;
    return (
      <Btn data-plus className={movie && watched ? "is-seen" : undefined} icon={movie ? "check" : undefined} label={label} {...rest}>
        {movie ? (watched ? "Vu" : "Marquer vu") : <>+1<span className="mdt-unit"> {V.unitLongOf(entry)}</span></>}
      </Btn>
    );
  }

  // ── Doigts et clavier ─────────────────────────────────────────────────
  // Vrai pendant 600 ms après un changement de `state` : deux touches
  // rapprochées au même endroit ne valent qu'un geste.
  function useJustChanged(state) {
    const last = useRef(state), at = useRef(0);
    if (last.current !== state) { last.current = state; at.current = Date.now(); }
    return () => Date.now() - at.current < DOUBLE_MS;
  }
  // La souris est dessus, ou le clavier dedans : ce qui allait s'effacer attend.
  const aimed = (el) => !!el && (!!el.querySelector(":focus-visible") || (window.matchMedia("(hover: hover)").matches && el.matches(":hover")));
  // Le bouton qu'on vient d'actionner a disparu, ou s'est éteint : le clavier
  // repart de ce qui a pris sa place. Rend move(find), à appeler avec le geste ;
  // `find` rend l'élément une fois l'écran à jour.
  const adrift = () => { const a = document.activeElement; return !a || a === document.body || a.disabled || a.matches(".u-sheet-box"); };
  function useMoveFocus() {
    const next = useRef(null);
    useEffect(() => {
      if (!next.current) return;
      const el = next.current();
      next.current = null;
      if (el && adrift()) el.focus({ preventScroll: true });
    });
    return (find) => { next.current = find; };
  }

  // ── Progression : rafales, écriture groupée, annulation ───────────────
  // `latest` : ref vers le dernier rendu, { page, cards } ; `page` est ce que
  // l'onglet met en avant (V.pickPage). Les gestionnaires posés au montage
  // appellent les fonctions du premier rendu : tout ce qui bouge passe par une
  // ref.
  // `refreshing` : vrai le temps d'une relecture de la bibliothèque.
  function useProgress({ latest, bump, onFinished, refreshing }) {
    const bursts = useRef(new Map());   // entrée -> rafale en cours
    const chains = useRef(new Map());   // entrée -> écritures en file
    const freeze = useRef({ active: false, held: false, timer: null });
    const alive = useRef(true);
    const [frozen, setFrozen] = useState(null);
    // Le dernier geste, tant qu'il s'annule sur place : { entryId, text, inLine, undo }.
    const [recent, setRecent] = useState(null);
    const forget = (entryId) => setRecent((r) => (r && r.entryId === entryId ? null : r));

    // Une écriture à la fois par entrée, dans l'ordre des gestes.
    function chain(entryId, task) {
      const prev = chains.current.get(entryId) || Promise.resolve();
      const next = prev.catch(noop).then(task);
      chains.current.set(entryId, next);
      next.catch(noop).then(() => {
        if (chains.current.get(entryId) === next) chains.current.delete(entryId);
        // Une relecture en vol ne connaît pas cette écriture : elle recommence.
        if (refreshing.current && loader()) loader().invalidateCache("media_progress");
      });
      return next;
    }

    // meta : { origin, pick }. `pick` décrit la proposition du soir choisie ;
    // elle n'est comptée qu'au premier geste d'une rafale.
    function onProgressIntent(entry, value, meta) {
      if (!entry || value == null || !Number.isFinite(value)) return;
      const m = meta || {};
      const now = latest.current;
      const row = rowOf(entry.id);
      const current = row ? row.episodes_watched || 0 : 0;
      if (value === current) return;
      hush();
      let b = bursts.current.get(entry.id);
      // Reprendre après « Annuler » ouvre une nouvelle rafale : l'annulée se
      // clôt tout de suite, sinon les nouveaux gestes compteraient avec elle.
      if (b && b.undone) { finalizeBurst(entry.id, b); b = null; }
      if (!b) {
        const card = (now.cards || []).find((c) => c.f.id === entry.franchise_id);
        b = {
          entry, startValue: current, startExisted: !!row && !row._local, title: card ? nameOf(card, entry) : "",
          taps: 0, origin: m.origin || "fiche", rated: !!m.rated, timer: null, inflight: 0, target: current, written: null, undone: false,
        };
        bursts.current.set(entry.id, b);
        if (m.pick) mdtTrack("mediatheque_tonight_pick", m.pick);
      }
      b.taps += 1;
      b.target = value;
      setLocal(entry.id, value);
      // Répondu depuis un message, c'est dans le message qu'on annule.
      setRecent(value === b.startValue || b.origin === "retour" ? null : {
        entryId: entry.id, text: upperFirst(doneWords(entry, value, b.startValue)), inLine: b.rated,
        undo: { entry, startValue: b.startValue, startExisted: b.startExisted },
      });
      freeze.current.active = true;
      if (!freeze.current.held) { freeze.current.held = true; setFrozen(now.page); }
      clearTimeout(freeze.current.timer);
      freeze.current.timer = setTimeout(endFreeze, FREEZE_MS);
      clearTimeout(b.timer);
      b.timer = setTimeout(() => flushWrite(entry.id), WRITE_DEBOUNCE_MS);
      bump();
    }

    function dropBurst(entryId) {
      const b = bursts.current.get(entryId);
      if (b) clearTimeout(b.timer);
      bursts.current.delete(entryId);
    }

    function flushWrite(entryId) {
      const b = bursts.current.get(entryId);
      if (!b) return;
      clearTimeout(b.timer);
      b.timer = null;
      const value = b.target;
      // Rien à écrire si la base a déjà cette valeur (+1 puis −1).
      if (value === (b.written == null ? b.startValue : b.written)) return;
      b.inflight += 1;
      chain(entryId, async () => {
        try {
          const r = await persistProgress(entryId, value);
          if (r.status === "conflict") { handleConflict(entryId, r.row); return; }
          const row = rowOf(entryId);
          if (row) {
            row._local = false;
            row._srv_updated_at = r.row.updated_at;
            row._srv_value = r.row.episodes_watched;
            if (b.target === value) row.updated_at = r.row.updated_at;
          }
          b.written = value;
          afterWrite(b, value);
        } catch {
          rollbackLocal(entryId);
          dropBurst(entryId);
          forget(entryId);
          // Dit aussi une fois l'onglet quitté : la valeur est revenue en arrière.
          say(`Non enregistré : ${joined(b.title, doneWords(b.entry, value, b.written == null ? b.startValue : b.written))}.`, retry(entryId, () => onProgressIntent(b.entry, value, { origin: b.origin, rated: b.rated })));
        } finally {
          b.inflight -= 1;
          if (alive.current) bump();
        }
      });
    }

    // Un échec se rejoue depuis son message, tant que rien n'a bougé depuis.
    function retry(entryId, again) {
      const value = () => serverOf(rowOf(entryId)).value + ":" + ((rowOf(entryId) || {}).episodes_watched || 0);
      const back = value();
      return { kind: "error", duration: 8000, action: alive.current ? { label: "Réessayer", onClick: () => { if (alive.current && value() === back) again(); } } : null };
    }

    function afterWrite(b, value) {
      // Rafale annulée pendant qu'une écriture était en vol : pas de « vu »
      // après « Annuler ».
      if (!alive.current || b.undone || bursts.current.get(b.entry.id) !== b) return;
      const nowMs = Date.now();
      const finished = V.entryFinished(b.entry, value, nowMs) && !V.entryFinished(b.entry, b.startValue, nowMs);
      const row = rowOf(b.entry.id);
      const undo = { entry: b.entry, startValue: b.startValue, startExisted: b.startExisted };
      // La question de la note a son propre « Annuler ».
      if (finished && !(row && row.rating != null) && onFinished({ entry: b.entry, title: b.title, origin: b.origin, rated: b.rated, undo })) { forget(b.entry.id); return; }
      // Partout ailleurs, la ligne sous le titre le dit et l'annule déjà.
      if (b.origin === "retour") {
        const said = doneWords(b.entry, value, b.startValue);
        say(b.title ? `${b.title} : ${said}` : upperFirst(said), { duration: 6000, action: { label: "Annuler", onClick: () => undoProgress(undo).then((ok) => { if (ok && alive.current) say("Annulé"); }) } });
      }
    }

    // Un seul événement par rafale, une fois les écritures confirmées.
    function finalizeBurst(entryId, b) {
      bursts.current.delete(entryId);
      const base = { entry_kind: b.entry.kind, taps: b.taps, origin: b.origin };
      if (b.undone) { mdtTrack("mediatheque_progress", { ...base, delta: 0, completed: false, undo: true }); return; }
      if (b.written == null || b.written === b.startValue) return;
      const out = V.released(b.entry, Date.now());
      mdtTrack("mediatheque_progress", { ...base, delta: b.written - b.startValue, completed: b.written >= out && out > 0, undo: false });
    }

    // `now` : sans attendre celui qui vise encore « Annuler ».
    function endFreeze(now) {
      const writing = [...bursts.current.values()].some((b) => b.timer || b.inflight > 0);
      if (writing || (!now && [...document.querySelectorAll("[data-done]")].some(aimed))) { freeze.current.timer = setTimeout(endFreeze, 500, now); return; }
      for (const [id, b] of [...bursts.current]) finalizeBurst(id, b);
      freeze.current = { active: false, held: false, timer: null };
      if (alive.current) { setFrozen(null); setRecent(null); bump(); }
    }
    // La suite prend la place sans attendre : la question de la note est réglée.
    function release() {
      if (!freeze.current.active) return;
      clearTimeout(freeze.current.timer);
      endFreeze(true);
    }
    // Un choix explicite (le temps disponible, mettre de côté) se voit tout de
    // suite. La rafale et son « Annuler », eux, continuent.
    function thaw() {
      freeze.current.held = false;
      setFrozen(null);
    }
    // Une œuvre retirée emporte ses gestes : rien ne s'écrit plus derrière elle.
    function drop(entryIds) {
      for (const id of entryIds) { dropBurst(id); forget(id); }
      thaw();
      return Promise.allSettled([...chains.current.values()]);
    }

    function flushAll() {
      for (const [id, b] of [...bursts.current]) if (b.timer) flushWrite(id);
    }

    function handleConflict(entryId, serverRow) {
      dropBurst(entryId);
      forget(entryId);
      adoptRow(entryId, serverRow);
      if (!alive.current) return;
      const entry = (window.MEDIATHEQUE_DATA.entries || []).find((e) => e.id === entryId);
      const v = serverRow ? serverRow.episodes_watched || 0 : 0;
      const known = v === 0 ? "rien de déclaré" : entry ? doneWords(entry, v) : `${v} vus`;
      say(`Mis à jour depuis un autre appareil (${known}) : rien n'a été écrasé. Vérifie avant de recommencer.`, { duration: 8000 });
      bump();
    }

    // Rend une promesse : vrai si l'annulation est enregistrée.
    function undoProgress({ entry, startValue, startExisted }) {
      const entryId = entry.id;
      hush();
      forget(entryId);
      const b = bursts.current.get(entryId);
      if (b) { clearTimeout(b.timer); b.timer = null; b.target = startValue; b.undone = true; }
      const row = rowOf(entryId);
      const before = row ? row.episodes_watched || 0 : 0;
      if (startExisted) setLocal(entryId, startValue);
      else if (row) row.episodes_watched = 0;
      bump();
      return chain(entryId, async () => {
        try {
          // Une note donnée entre-temps garde la ligne que le geste avait créée.
          const now = rowOf(entryId), stays = startExisted || !!(now && now.rating != null);
          const r = stays ? await persistProgress(entryId, startValue) : await deleteProgress(entryId);
          if (r.status === "conflict") { handleConflict(entryId, r.row); return false; }
          adoptRow(entryId, stays ? r.row : null);
          if (b) b.written = startValue;
          // Après la fin de la rafale : un événement propre, en négatif. Pendant,
          // c'est la rafale qui se clôt en « annulée ».
          else mdtTrack("mediatheque_progress", { entry_kind: entry.kind, delta: startValue - before, completed: false, taps: 0, origin: "undo", undo: true });
          return true;
        } catch {
          rollbackLocal(entryId);
          if (b) { b.undone = false; b.target = b.written == null ? b.startValue : b.written; }
          say("Annulation non enregistrée.", retry(entryId, () => undoProgress({ entry, startValue, startExisted })));
          return false;
        } finally {
          if (alive.current) bump();
        }
      });
    }

    // Un geste suivi d'un changement d'onglet ou d'une mise en veille ne perd
    // rien. Au démontage, les événements partent après les écritures.
    useEffect(() => {
      alive.current = true;
      const onHide = () => flushAll();
      addEventListener("pagehide", onHide);
      return () => {
        alive.current = false;
        removeEventListener("pagehide", onHide);
        flushAll();
        clearTimeout(freeze.current.timer);
        Promise.allSettled([...chains.current.values()]).then(() => { for (const [id, b] of [...bursts.current]) finalizeBurst(id, b); });
      };
    }, []);

    return {
      frozen, recent, alive, chain, onProgressIntent, flushAll, undoProgress, release, thaw, drop,
      settled: () => Promise.allSettled([...chains.current.values()]),
      // Des lignes relues pendant un geste ne le connaissent pas encore.
      reapply: () => { for (const [id, b] of bursts.current) if (!b.undone && (b.timer || b.inflight > 0)) setLocal(id, b.target); },
      isFrozen: () => freeze.current.active,
      inBurst: (entryId) => bursts.current.has(entryId),
    };
  }

  // ── Où regarder ───────────────────────────────────────────────────────
  // Liens demandés pour les seuls titres montrés : un appel AniList groupé, un
  // appel TMDB par film ou série, gardés en cache par cockpit/lib/anilist.js et
  // tmdb.js. `epoch` change au retour au premier plan : on redemande ce qui
  // n'avait pas répondu.
  //
  // Ce cache ne rend que ce qui a moins d'un jour, et l'onglet s'ouvre une fois
  // par soir : on montre tout de suite le dernier lien connu, même périmé, et il
  // reste si la relecture échoue.
  function knownLinks(keys) {
    const ani = window.anilist.knownStreaming(keys.filter((k) => k.startsWith("a:")).map((k) => k.slice(2))), out = {};
    for (const k of keys) {
      const [source, kind, id] = k.split(":"), hit = source === "a" ? ani[kind] : id && window.tmdb.knownProvider(id, kind);
      if (hit) out[k] = hit;
    }
    return out;
  }
  const linkKey = (card, entry) => {
    const src = card.f.source || "anilist";
    if (src === "tmdb_tv") return `t:tv:${card.f.source_root_id}`;
    if (src === "tmdb_movie") return `t:movie:${card.f.source_root_id}`;
    return src === "anilist" && entry.source_id != null ? `a:${entry.source_id}` : null;
  };
  function useWatchLinks(targets, tmdbKey, epoch) {
    const [info, setInfo] = useState({});   // clé -> données, null (rien) ; absente : on relit
    const wanted = useMemo(() => {
      const keys = new Set();
      for (const { card, entry } of targets) if (V.typeOf(card.f) !== "manga") { const k = linkKey(card, entry); if (k) keys.add(k); }
      return [...keys].sort().join("|");
    }, [targets]);
    const known = useMemo(() => knownLinks(wanted.split("|")), [wanted]);
    useEffect(() => {
      if (!wanted) return undefined;
      let off = false;
      const keys = wanted.split("|");
      const put = (part) => { if (!off) setInfo((prev) => Object.assign({}, prev, part)); };
      const giveUp = setTimeout(() => setInfo((prev) => {
        const late = keys.filter((k) => prev[k] === undefined && !known[k]);
        return off || !late.length ? prev : Object.assign({}, prev, Object.fromEntries(late.map((k) => [k, null])));
      }), LINK_WAIT_MS);
      (async () => {
        const ani = keys.filter((k) => k.startsWith("a:"));
        if (ani.length) {
          let found = {};
          try { found = await window.anilist.fetchStreamingInfo(ani.map((k) => k.slice(2))); } catch { /* AniList muet : le dernier lien connu */ }
          put(Object.fromEntries(ani.map((k) => [k, found[k.slice(2)] || known[k] || null])));
        }
        for (const k of keys.filter((x) => x.startsWith("t:"))) {
          const [, kind, id] = k.split(":");
          let pick = null;
          try { if (tmdbKey) pick = await window.tmdb.fetchWatchProvider(id, kind, tmdbKey); } catch { /* même chose */ }
          // Rien : une panne, ou plus aucune offre. Dans ce cas, le cache le dit.
          put({ [k]: pick || window.tmdb.knownProvider(id, kind) || null });
        }
      })();
      return () => { off = true; clearTimeout(giveUp); };
    }, [wanted, tmdbKey, epoch]);

    // { wait: true, source } tant qu'on ne sait pas, null s'il n'y a rien, sinon
    // { url, site, episode, source, link }.
    return function linkFor(card, entry, watched) {
      const key = entry && V.typeOf(card.f) !== "manga" ? linkKey(card, entry) : null;
      if (!key) return null;
      const found = info[key] !== undefined ? info[key] : known[key];
      if (found === undefined) return { wait: true, source: key.startsWith("a:") ? "anilist" : "tmdb" };
      if (!found) return null;
      if (key.startsWith("a:")) {
        const l = window.anilist.pickStreamingLink(found, watched + 1);
        return l ? { url: l.url, site: l.site, episode: l.episode, source: "anilist", link: l.episode ? "episode" : "series" } : null;
      }
      return { url: found.url, site: found.site, episode: null, source: "tmdb", link: "providers" };
    };
  }

  // Un lien, pas un bouton. Celui de TMDB ne lance rien : il mène à la page qui
  // liste les offres en France, d'où un autre mot et la flèche de sortie, après
  // lui ; ses données viennent de JustWatch, à citer.
  const goLook = (link, word) => (link.source === "tmdb" ? { where: "Où regarder", end: "external" } : { where: word, mark: "play" });
  function WatchLink({ link, word, title, icon, className, onClick }) {
    const { where, mark, end } = goLook(link, word);
    const label = link.source === "tmdb"
      ? `Où regarder ${title} en France : ${link.site}, données JustWatch (nouvel onglet)`
      : `${word} ${title}${link.episode ? `, épisode ${link.episode},` : ""} sur ${link.site} (nouvel onglet)`;
    return (
      <Ext href={link.url} className={cx("u-btn", className)} aria-label={label} title={icon ? upperFirst(siteWords(link)) : undefined} onClick={onClick}>
        {icon ? <Ico name={mark || end} size={16} /> : <>{mark ? <Ico name={mark} size={18} /> : null}<span className="u-btn-text">{where}</span>{end ? <Ico name={end} size={16} /> : null}</>}
      </Ext>
    );
  }
  const siteWords = (link) => (!link || link.wait ? null : link.source === "tmdb" ? `sur\u00a0${link.site}, selon JustWatch` : `sur\u00a0${link.site}`);

  // ── Le dernier geste ──────────────────────────────────────────────────
  // « Épisode 16 vu, Annuler », à la place de la ligne du dessous : rien ne
  // bouge, le bouton reste sous le doigt.
  function MdtDone({ done, onUndo }) {
    const undo = (e) => {
      // Ce bouton s'en va avec le geste : le clavier repart du « +1 ».
      const box = e.currentTarget.closest("[data-item]");
      const plus = box && box.querySelector("[data-plus]");
      onUndo();
      if (plus) requestAnimationFrame(() => { if (adrift()) plus.focus({ preventScroll: true }); });
    };
    return <p className="u-note mdt-say" role="status" data-done><span>{done.text}</span> <button type="button" className="u-link" onClick={undo}>Annuler</button></p>;
  }

  // ── Le verre : quoi regarder maintenant ───────────────────────────────
  // « 24 min sur Crunchyroll »
  const lengthAndSite = (runtime, link) => [V.durationText(runtime), siteWords(link)].filter(Boolean).join(" ");

  // Les deux gestes, toujours à la même place : le site à gauche, « +1 » à
  // droite. Un lien qui arrive tard, ou qui n'existe pas, ne glisse pas l'autre
  // bouton sous le doigt : `instead` tient sa place.
  function MdtGo({ link, word, title, entry, watched, over, instead, onWatch, onPlus }) {
    const look = link && goLook(link, word);
    return (
      <div className="mdt-go">
        {!link ? instead : link.wait || over ? <Btn kind="solid" icon={look.mark} iconEnd={look.end} disabled aria-busy={!!link.wait}>{look.where}</Btn>
          : <WatchLink link={link} word={word} title={title} className="is-solid" onClick={onWatch} />}
        <MdtPlus kind={link ? "quiet" : "solid"} entry={entry} watched={watched} title={title} disabled={over} onClick={onPlus} />
      </div>
    );
  }
  // `key` : l'image du titre d'avant ne reste pas le temps que la sienne arrive.
  function MdtShot({ card, entry }) {
    const src = card.f.banner_url || coverOf(card, entry);
    return <Poster key={src} src={src} width={440} className={cx("mdt-hero-shot", !card.f.banner_url && "is-cover")} />;
  }

  // La proposition mise en avant : sa grande image, où on en est, deux gestes.
  // `pick` : { card, entry, runtime }.
  function MdtHero({ pick, watched, now, link, done, onUndo, onOpen, onPlus, onWatch }) {
    const { card, entry, runtime } = pick;
    const title = nameOf(card, entry);
    const step = V.stepOf(entry, watched, now);
    const aired = V.airedInfo(entry, watched, now);
    const year = String(entry.start_date || "").slice(0, 4);
    return (
      <div className="mdt-hero" data-item={card.f.id}>
        <button type="button" className="mdt-open" onClick={onOpen} aria-label={`Ouvrir la fiche de ${title}`} />
        <MdtShot card={card} entry={entry} />
        <div className="mdt-hero-text">
          <h2 className="u-h2">{title}</h2>
          <div className="mdt-where">
            <p>{entry.kind === "movie" ? `Film${year && ` de ${year}`}` : glue(step.text)}</p>
            {done ? <MdtDone done={done} onUndo={onUndo} />
              : <p className="u-note">{step.done ? null : upperFirst(joined(aired.text, lengthAndSite(runtime, link)))}</p>}
          </div>
          {step.total ? <Meter value={step.watched} max={step.total} label={`${step.watched} sur ${step.total}`} /> : null}
          <MdtGo link={link} word={V.watchWord(card, entry, watched, now)} title={title} entry={entry} watched={watched} over={step.done} onWatch={onWatch} onPlus={onPlus}
            instead={<Btn onClick={onOpen}>Voir la fiche</Btn>} />
        </div>
      </div>
    );
  }

  // Rien à regarder maintenant : le prochain rendez-vous prend la place. `row` :
  // sa ligne d'agenda, si elle existe.
  function MdtNextDate({ card, row, onOpen, onSearch }) {
    const title = row ? tidy(row.title) : titleOf(card.f);
    const day = row && (row.at && row.precision === "day" ? `${fmt.day(row.at)}${row.time ? ` à ${row.time}` : ""}` : row.day && `en ${row.day}`);
    return (
      <div className="mdt-hero">
        <button type="button" className="mdt-open" onClick={onOpen} aria-label={`Ouvrir la fiche de ${title}`} />
        <MdtShot card={card} />
        <div className="mdt-hero-text">
          <h2 className="u-h2">{title}</h2>
          <div className="mdt-where">
            <p>{row ? row.what : "À jour"}</p>
            <p className="u-note">{day ? upperFirst(day) : "La suite n'a pas encore de date."}</p>
          </div>
          <div className="mdt-go"><Btn icon="search" onClick={onSearch}>Chercher autre chose</Btn></div>
        </div>
      </div>
    );
  }

  // Une œuvre et ses gestes : une ligne dans le verre et, sur grand écran, dans
  // « Continuer » ; une affiche dans « Continuer » au téléphone. La différence
  // est toute en CSS. `meter` : la jauge sous l'affiche.
  function MdtItem({ className, card, entry, watched, now, link, note, meter, done, onUndo, onOpen, onPlus, onWatch }) {
    const title = nameOf(card, entry);
    const step = V.stepOf(entry, watched, now);
    return (
      <li className={cx(className, entry.kind === "movie" && "is-film")} data-item={card.f.id}>
        <button type="button" className="mdt-open" onClick={onOpen} aria-label={`Ouvrir la fiche de ${title}`} />
        <div className="mdt-shot">
          <Poster src={coverOf(card, entry)} width={meter ? 150 : 44} />
          {link && !link.wait && !step.done ? <WatchLink icon link={link} word={V.watchWord(card, entry, watched, now)} title={title} className="is-sm mdt-play" onClick={onWatch} /> : null}
        </div>
        {meter && step.total ? <Meter value={step.watched} max={step.total} label={`${step.watched} sur ${step.total}`} /> : null}
        <div className="mdt-item-text">
          <h3>{title}</h3>
          {done ? <MdtDone done={done} onUndo={onUndo} /> : <p className="u-note">{note}</p>}
        </div>
        <MdtPlus size="sm" entry={entry} watched={watched} title={title} disabled={step.done} onClick={onPlus} />
      </li>
    );
  }

  // Les autres propositions du verre. Quand le bouton n'ouvre qu'une liste
  // d'offres, la ligne nomme le site : on y va soi-même.
  function MdtOther({ pick, ...rest }) {
    const { entry, runtime } = pick, { link } = rest;
    const step = V.stepOf(entry, rest.watched, rest.now), aired = V.airedInfo(entry, rest.watched, rest.now);
    const on = link && link.source === "tmdb" && !link.wait && !step.done ? ` ${link.site.length < 18 ? whole(`sur ${link.site}`) : `sur\u00a0${link.site}`}` : "";
    const what = entry.kind === "movie" ? joined("Film", V.durationText(runtime)) : joined(step.short, !step.done && V.durationText(runtime));
    return <MdtItem className="mdt-other" card={pick.card} entry={entry} note={glue(aired.next ? joined(upperFirst(aired.text), lowerFirst(what)) : what) + on} {...rest} />;
  }

  // Les cinq notes rapides, sur une ligne. Une note exacte allume le mot de sa
  // tranche : 97, « Excellent ».
  function MdtMarks({ value, onPick }) {
    const on = V.quickOf(value);
    return (
      <div className="mdt-marks">
        {V.QUICK_RATINGS.map((r) => <Chip key={r.value} on={on === r} aria-label={`${r.label}, ${r.value} sur 100`} onClick={() => onPick(r)}>{r.label}</Chip>)}
      </div>
    );
  }
  // Ce qui s'efface tout seul attend six secondes, et qu'on n'y soit plus.
  function useLeave(on, box, leave) {
    useEffect(() => {
      if (!on) return undefined;
      let t = 0;
      const go = () => { if (aimed(box.current)) t = setTimeout(go, 500); else leave(); };
      t = setTimeout(go, FREEZE_MS);
      return () => clearTimeout(t);
    }, [on]);
  }

  // La note, au bon moment : quand un « +1 » termine une saison ou un film.
  // Donnée, elle reste allumée, se change et s'annule au même endroit : aucun
  // bouton n'en remplace un autre sous le doigt.
  function MdtAsk({ ask, onRate, onUnrate, onUndo, onClose, onLeave }) {
    const { entry, title, choice } = ask;
    const what = entry.kind === "movie" ? "film vu" : isManga(entry) ? "dernier tome lu" : `${lowerFirst(V.entryName(entry))} terminée`;
    const box = useRef(null);
    const early = useJustChanged(choice);
    const once = (fn) => () => { if (!early()) fn(); };
    // Le bouton touché était en bas de l'écran : la question se montre entière.
    useLayoutEffect(() => { box.current.scrollIntoView({ block: "nearest" }); }, []);
    // Le « +1 » s'est éteint avec le dernier épisode : le clavier vient ici.
    useEffect(() => { if (adrift()) box.current.querySelector(".u-chip").focus({ preventScroll: true }); }, []);
    useLeave(choice, box, onLeave);   // notée, la question s'en va d'elle-même
    return (
      <div ref={box} className="mdt-ask" role="group" aria-label={`Ta note pour ${title}`}>
        <p role="status"><strong>{title}</strong>, {whole(what + ".")} {whole(choice ? `Noté ${choice.value} sur 100.` : "Ta note ?")}</p>
        <MdtMarks value={choice ? choice.value : null} onPick={(r) => { if (!choice || choice.value !== r.value) onRate(ask, r); }} />
        <div className="u-actions">
          <Btn size="sm" icon="undo" onClick={once(() => (choice ? onUnrate(ask) : onUndo(ask)))}>Annuler</Btn>
          <Btn size="sm" onClick={once(onClose)}>{choice ? "Fermer" : "Plus tard"}</Btn>
        </div>
      </div>
    );
  }

  // ── Continuer ─────────────────────────────────────────────────────────
  // « Saison 2, épisode 16 », et « sur 24 » là où il y a la place : sous une
  // affiche, la jauge le dit.
  function MdtGoOn(props) {
    const { entry, watched, now } = props;
    const step = V.stepOf(entry, watched, now);
    const note = entry.kind === "movie" ? glue(joined("Film", V.durationText(entry.runtime_minutes)))
      : <>{glue(step.short)}<span className="mdt-of">{step.text.slice(step.short.length)}</span></>;
    return <MdtItem className="mdt-goon" meter note={note} {...props} />;
  }
  // Deux rangées, puis le reste à la demande : une période chargée ne repousse
  // pas l'agenda trois écrans plus bas.
  const RAIL_FIRST = 6;
  function MdtRail({ items, actions, children }) {
    const [all, setAll] = useKept("mdt.rail", false);
    const move = useMoveFocus();
    const more = all ? 0 : items.length - RAIL_FIRST;
    const showAll = () => { move(() => document.querySelectorAll(".mdt-rail [data-plus]")[RAIL_FIRST]); setAll(true); };
    return (
      <Section title="Continuer" className="mdt-rail" actions={actions}>
        <ul className="mdt-goons">{more > 1 ? items.slice(0, RAIL_FIRST) : items}</ul>
        {more > 1 ? <Btn size="sm" onClick={showAll}>Voir les {more} autres</Btn> : null}
        {children}
      </Section>
    );
  }

  // ── Avant l'épisode : trois mots japonais, sans dette ─────────────────
  // Le mot seul ; un geste révèle la lecture et le sens, puis on répond. La
  // carte reste posée avec sa réponse. Répétition espacée sans compteur de
  // retard (mediatheque-view.js, pickJpWords) : c'est un arriéré de cartes qui a
  // tué l'outil précédent.
  //
  // Voix japonaise de l'appareil, si elle existe ; Chrome la donne parfois
  // après le premier rendu.
  function useJaVoice() {
    const [voice, setVoice] = useState(null);
    useEffect(() => {
      if (typeof speechSynthesis === "undefined" || typeof SpeechSynthesisUtterance === "undefined") return undefined;
      const pick = () => {
        try { setVoice((speechSynthesis.getVoices() || []).find((v) => /^ja([-_]|$)/i.test(v.lang || "")) || null); } catch { setVoice(null); }
      };
      pick();
      try { speechSynthesis.addEventListener("voiceschanged", pick); } catch { /* vieux Safari */ }
      return () => { try { speechSynthesis.removeEventListener("voiceschanged", pick); } catch { /* idem */ } };
    }, []);
    return voice;
  }
  function speak(text, voice) {
    try {
      const u = new SpeechSynthesisUtterance(text);
      u.lang = "ja-JP";
      u.voice = voice;
      u.rate = 0.9;
      speechSynthesis.cancel();
      speechSynthesis.speak(u);
    } catch { /* synthèse indisponible */ }
  }

  function MdtWord({ word: w, voice, onReview }) {
    const [shown, setShown] = useState(false);
    const [answer, setAnswer] = useState(null);   // { row, result }
    const [busy, setBusy] = useState(false);
    const box = useRef(null);
    const move = useMoveFocus();
    const turn = () => { move(() => box.current.querySelector(".u-actions > .u-btn")); setShown(true); };
    const respond = async (result) => {
      setBusy(true);
      const row = await onReview(w, result);
      setBusy(false);
      if (!row) return;
      // Au mot suivant ; après le dernier, sur sa propre réponse.
      move(() => box.current && (box.current.parentElement.querySelector("button.mdt-word") || box.current));
      setAnswer({ row, result });
    };
    if (!shown) {
      return <li ref={box}><button type="button" className="mdt-word" onClick={turn} aria-label={`${w.word} : afficher la lecture et le sens`}><span lang="ja">{w.word}</span></button></li>;
    }
    return (
      <li ref={box} className="mdt-word is-open" tabIndex={-1}>
        <span lang="ja">{w.word}</span>
        <div className="mdt-word-text"><strong lang="ja">{w.reading}</strong><span>{w.meaning_fr}</span></div>
        {voice ? <Btn kind="bare" icon="speaker" label={`Écouter ${w.reading}`} onClick={() => speak(w.reading, voice)} /> : null}
        {answer ? <p className="u-note" role="status">{answer.result === "known" ? "Je l'avais" : "Pas encore"}. {V.jpNextLabel(answer.row)}.</p> : (
          <div className="u-actions" role="group" aria-label={`Ta réponse pour ${w.word}`}>
            <Btn size="sm" busy={busy} onClick={() => respond("known")}>Je l'avais</Btn>
            <Btn size="sm" busy={busy} onClick={() => respond("again")}>Pas encore</Btn>
          </div>
        )}
      </li>
    );
  }
  function MdtJapanese({ pick, onReview, onTouch }) {
    const voice = useJaVoice();
    const { words, franchise, featuredHasWords } = pick;
    if (!words.length && !featuredHasWords) return null;
    const own = franchise && words.some((w) => w.franchise_id === franchise.id);
    return (
      <Section title="Avant l'épisode" className="mdt-jp" onClickCapture={onTouch}
        note={!words.length ? "Rien à réviser : les mots de ce titre reviendront plus tard." : own ? `Des mots de ${V.titleOf(franchise)}. Tu les lis ?` : "Des mots déjà vus. Tu les lis encore ?"}>
        {words.length ? <ul className="mdt-words">{words.map((w) => <MdtWord key={w.word} word={w} voice={voice} onReview={onReview} />)}</ul> : null}
      </Section>
    );
  }

  // ── À venir et nouvelles ──────────────────────────────────────────────
  // Au téléphone, trois lignes puis le reste à la demande (en CSS) : la
  // collection est dessous.
  const WEEK_FIRST = 3;
  function MdtWeek({ rows, cover, onOpen, actions }) {
    const [all, setAll] = useKept("mdt.week", false);
    const move = useMoveFocus();
    if (!rows.length) return null;
    const more = all ? 0 : rows.length - WEEK_FIRST;
    const showAll = () => { move(() => document.querySelectorAll(".mdt-week .u-row-main")[WEEK_FIRST]); setAll(true); };
    const open = (r) => {
      onOpen(r.franchiseId);
      mdtTrack("mediatheque_week_click", { days_ahead: r.daysAhead, entry_kind: r.kind });
    };
    return (
      <Section title="À venir" className="mdt-week" actions={actions}>
        <List as="ol" className={cx(more > 1 && "is-cut")}>
          {rows.map((r) => (
            <Row key={r.key} lead={<Poster src={cover(r)} width={44} />} title={tidy(r.title)} meta={glue(r.what)} onClick={() => open(r)}
              trail={r.day ? <><strong>{r.day}</strong>{r.time ? `, ${r.time}` : null}</> : null} />
          ))}
        </List>
        {more > 1 ? <Btn size="sm" className="mdt-more" onClick={showAll}>Voir les {more} autres</Btn> : null}
      </Section>
    );
  }

  // Les bandes-annonces de ce qu'on attend, les nouvelles d'abord. Un appui
  // l'ouvre sur son site et la marque vue : la ligne reste, sans son mot.
  const TRAILERS_FIRST = 4;
  function MdtTrailers({ rows, onWatch, onSeen, actions }) {
    const [all, setAll] = useKept("mdt.trailers", false);
    const move = useMoveFocus();
    if (!rows.length) return null;
    const fresh = rows.filter((r) => r.fresh);
    const more = all || rows.length <= TRAILERS_FIRST + 1 ? 0 : rows.length - TRAILERS_FIRST;
    const showAll = () => { move(() => document.querySelectorAll(".mdt-trailers .u-row-main")[TRAILERS_FIRST]); setAll(true); };
    return (
      <Section title="Bandes-annonces" className="mdt-trailers" count={fresh.length || null}
        actions={fresh.length > 1 ? <Btn kind="bare" size="sm" label="Tout vu : marquer vues les nouvelles bandes-annonces" onClick={() => onSeen(fresh)}>Tout vu</Btn> : actions}>
        <List>
          {(more ? rows.slice(0, TRAILERS_FIRST) : rows).map((r) => (
            <Row key={r.key} href={r.url} lead={<Poster src={r.cover} width={44} />} title={tidy(r.title)} onClick={() => onWatch(r)}
              meta={<>{glue(r.what)} <Ico name="external" size={14} /></>}
              trail={r.fresh || r.day ? <>{r.fresh ? <strong>{r.fresh}</strong> : null}{r.fresh && r.day ? ", " : null}{r.day}</> : null} />
          ))}
        </List>
        {more ? <Btn size="sm" className="mdt-more-trailers" onClick={showAll}>Voir les {more} autres</Btn> : null}
      </Section>
    );
  }

  // Suite annoncée, date fixée, diffusion commencée : une ligne reste tant qu'on
  // ne l'a pas marquée lue. `gone` : { list, at }, les dernières marquées et leur
  // place ; la ligne qui les remplace les fait revenir.
  function MdtNews({ items, gone, onAck, onUndo, onOpen, actions }) {
    const move = useMoveFocus();
    if (!items.length && !gone) return null;
    const ack = (list, at) => { move(() => document.querySelector(".mdt-gone button")); onAck(list, at); };
    const undo = () => {
      const { at } = gone;
      move(() => { const row = document.querySelectorAll(".mdt-news .u-row")[at]; return row && row.querySelector(".u-row-actions button"); });
      onUndo();
    };
    const rows = items.map((x, i) => (
      <Row key={x.release.id} lead={<Poster src={x.cover} width={44} />} title={tidy(x.title)} meta={glue(x.text)} onClick={x.known ? () => onOpen(x.release.franchise_id) : undefined}
        actions={<Btn kind="bare" icon="check" label={`Marquer lu : ${x.title}`} onClick={() => ack([x.release], i)} />} />
    ));
    if (gone) rows.splice(gone.at, 0, (
      <li key="gone" className="u-row mdt-gone">
        <p className="u-note" role="status">{gone.list.length > 1 ? `${gone.list.length} nouvelles marquées lues` : "Nouvelle marquée lue"}</p>
        <Btn kind="bare" size="sm" onClick={undo}>Annuler</Btn>
      </li>
    ));
    return (
      <Section title="Nouvelles" className="mdt-news" count={items.length || null}
        actions={items.length > 1 ? <Btn kind="bare" size="sm" icon="check" onClick={() => ack(items.map((x) => x.release), 0)}>Tout marquer lu</Btn> : actions}>
        <List>{rows}</List>
      </Section>
    );
  }

  // ── La collection ─────────────────────────────────────────────────────
  const MdtCard = React.memo(function MdtCard({ id, title, cover, state, active, part, onOpen }) {
    return (
      <li className={cx("mdt-card", !active && "is-dim")}>
        <button type="button" onClick={() => onOpen(id)}>
          <Poster src={cover} width={130} />
          {part !== null ? <Meter value={part} label={`${Math.round(part * 100)} % vu`} /> : null}
          <strong>{title}</strong>
          {state ? <span className="u-note">{glue(state)}</span> : null}
        </button>
      </li>
    );
  });
  // La même barre que dans « Continuer » : l'avancée dans la saison en cours.
  function partOf(card, progressById, now) {
    const entry = card.st.id === "watching" ? V.currentEntryOf(card.entries, progressById, now) : null;
    const step = entry && V.stepOf(entry, progressById.get(entry.id) || 0, now);
    return step && step.total ? step.watched / step.total : null;
  }
  // `part` : { at, count, title, under }, l'intertitre. Il prend la place d'une
  // affiche au lieu de couper la grille en deux. `under` : l'état que
  // l'intertitre ou le filtre dit déjà (V.cardLine).
  function MdtGrid({ cards, part, under, progressById, ratingById, now, onOpen }) {
    const cells = cards.map((c, i) => (
      <MdtCard key={c.f.id} id={c.f.id} title={titleOf(c.f)} cover={c.f.cover_url} onOpen={onOpen}
        state={V.cardLine(c, progressById, now, { under: part && i >= part.at ? part.under : under, rating: V.ratingOf(c.entries, ratingById) })}
        active={c.st.id !== "seen" && c.st.id !== "shelved"} part={partOf(c, progressById, now)} />
    ));
    if (part) cells.splice(part.at, 0, <li key="part" className="mdt-part"><h3><span className="u-value">{part.count}</span> {part.title}</h3></li>);
    return <ul className="mdt-grid">{cells}</ul>;
  }

  // Une section à la fois, filtrée par état. Les filtres ne montrent que les
  // états présents : pas de bouton qui mène à du vide. `view` : le filtre et la
  // longueur, propres à chaque section ; l'onglet les garde pendant une recherche.
  //
  // En dessous de neuf titres, tout se voit d'un coup d'œil : ni filtre, ni tri,
  // ni intertitre, l'état s'écrit sous chaque affiche. Les filtres reviennent si
  // un titre est mis de côté : lui n'est montré que par le sien.
  const FEW = 9;
  const FIRST_VIEW = { filter: "all", limit: PAGE_FIRST };
  function MdtCollection({ section, counts, onSection, view, onView, cards, sort, progressById, ratingById, now, onOpen, onSearch }) {
    const bar = useRef(null);
    const before = useRef(section);
    // La barre des sections reste en haut pendant qu'on descend. En changer
    // ramène au début de la grille, juste sous elle.
    useLayoutEffect(() => {
      if (before.current === section) return;
      before.current = section;
      const box = scroller(), above = bar.current.previousElementSibling, band = bar.current.closest(".u-band");
      if (!box || !above) return;
      // Côte à côte, une bande plus courte que l'autre s'arrête à son bas : ce
      // qu'on en voit ne dépend plus du défilement, seulement de sa hauteur.
      const side = getComputedStyle(band).position === "sticky";
      const from = (side ? band.parentElement : band).getBoundingClientRect().top - box.getBoundingClientRect().top + box.scrollTop;
      const start = above.getBoundingClientRect().bottom - band.getBoundingClientRect().top - (parseFloat(getComputedStyle(bar.current).insetBlockStart) || 0);
      const at = side ? Math.min(box.scrollTop - from, band.offsetHeight - box.clientHeight) : box.scrollTop - from;
      if (at > start) box.scrollTop = from + start;
    }, [section]);
    const def = SECTIONS.find((s) => s.id === section);
    const manga = section === "manga";
    const groups = useMemo(() => {
      const on = cards.filter((c) => !c.f.shelved);
      const pick = (...ids) => on.filter((c) => ids.includes(c.st.id));
      return { all: on, to_watch: pick("to_watch"), watching: pick("watching", "up_to_date"), seen: pick("seen"), shelved: cards.filter((c) => c.f.shelved) };
    }, [cards]);
    const few = groups.all.length < FEW, filtered = !few || groups.shelved.length > 0;
    // Un filtre dont le dernier titre a changé d'état ne mène plus à rien : il s'éteint.
    const lost = view.filter !== "all" && !groups[view.filter].length;
    useEffect(() => { if (lost) onView(FIRST_VIEW); }, [section, lost]);
    const { limit } = view, filter = filtered && !lost ? view.filter : "all";
    const names = [["to_watch", manga ? "À lire" : "À voir"], ["watching", "En cours"], ["seen", manga ? "Lus" : "Vus"], ["shelved", "Mis de côté"]];
    const present = names.filter(([id]) => groups[id].length);
    // Plus rien que des titres mis de côté : on les montre, jamais une page
    // blanche.
    const shown = filter === "all" && !groups.all.length ? "shelved" : filter;
    const list = useMemo(() => {
      const by = {
        todo: (a, b) => STATE_RANK[a.st.id] - STATE_RANK[b.st.id] || b.lastTouch - a.lastTouch,
        activity: (a, b) => b.lastTouch - a.lastTouch,
        added: (a, b) => new Date(b.f.added_at || 0) - new Date(a.f.added_at || 0),
        alpha: (a, b) => titleOf(a.f).localeCompare(titleOf(b.f), "fr"),
      };
      return [...groups[shown]].sort(by[sort]);
    }, [groups, shown, sort]);
    const left = list.length - limit;
    // « À voir d'abord » : ce qui est vu passe derrière sa case, « 30 Vus ». Le
    // mot n'a plus à être répété sous chaque affiche.
    const seenFrom = sort === "todo" && shown === "all" && !few ? list.findIndex((c) => c.st.id === "seen") : -1;
    const part = shown !== filter ? { at: 0, count: list.length, title: "Mis de côté", under: shown }
      : seenFrom >= 0 && seenFrom < limit ? { at: seenFrom, count: list.length - seenFrom, title: manga ? "Lus" : "Vus", under: "seen" } : null;
    return (
      <>
        <div ref={bar} className="mdt-sections">
          <Seg tabs="mdt-panel" label="Sections" value={section} onChange={onSection} options={SECTIONS.map((s) => ({ value: s.id, label: s.label, count: counts[s.id] || 0 }))} />
        </div>
        <div className="mdt-panel" id="mdt-panel" role="tabpanel" aria-label={def.label}>
          {!cards.length ? (
            <Empty title={`${def.none} pour l'instant`} action={<Btn icon="search" onClick={onSearch}>Chercher {def.one}</Btn>}>
              Cherche un titre : il s'ajoute depuis sa fiche.
            </Empty>
          ) : (
            <>
              {filtered && present.length > 1 ? (
                <Chips label="Filtrer par état" className="is-scroll">
                  {present.map(([id, label]) => <Chip key={id} on={filter === id} count={groups[id].length} onClick={() => onView({ filter: filter === id ? "all" : id, limit: PAGE_FIRST })}>{label}</Chip>)}
                </Chips>
              ) : null}
              <MdtGrid cards={list.slice(0, limit)} part={part} under={shown} progressById={progressById} ratingById={ratingById} now={now} onOpen={onOpen} />
              <Rest left={left} by={PAGE_MORE} fem={section === "tv"} onMore={() => onView({ filter, limit: limit + PAGE_MORE })} />
            </>
          )}
        </div>
      </>
    );
  }

  // ── Recherche ─────────────────────────────────────────────────────────
  // Chez soi dès la première lettre, puis AniList (anime, manga) et TMDB (films,
  // séries) à partir de trois. Une source muette ou lente ne masque pas les
  // autres, et sans clé TMDB (`noKey`) l'écran dit ne pas avoir cherché de film.
  const NOTHING = { q: "", list: [], error: null, late: null };
  // Passé sa limite de requêtes, AniList fait attendre jusqu'à une minute. Après
  // ce délai, on montre ce qui est arrivé ; la suite s'ajoute en arrivant.
  const PATIENCE = 4000;
  // `kept` : la recherche retrouvée au retour sur l'onglet, déjà mesurée.
  function useOnlineSearch(q, tmdbKey, kept) {
    const [found, setFound] = useState(NOTHING);
    const [tries, setTries] = useState(0);
    const on = q.length >= 3;
    const noKey = !tmdbKey;
    useEffect(() => {
      setFound(NOTHING);
      if (!on) return undefined;
      const fromAni = (type) => (m) => {
        const { english, romaji, native } = m.title || {};
        return {
          src: "anilist", id: m.id, type, movie: m.format === "MOVIE", title: titleOf({ title_english: english, title_romaji: romaji, title_native: native }), titles: [english, romaji, native],
          year: (m.startDate && m.startDate.year) || null, format: FORMAT_NAME[m.format] || null,
          poster: (m.coverImage && m.coverImage.large) || null, rated: m.averageScore || null,
        };
      };
      const fromTmdb = (r) => ({
        src: "tmdb", id: r.tmdb_id, kind: r.kind, type: r.kind === "tv" ? "tv" : "movie", movie: r.kind === "movie", title: titleOf({ title_english: r.title, title_native: r.original }), titles: [r.title, r.original],
        year: Number(r.year) || null, format: null, poster: r.poster_url, rated: null,
      });
      const asked = [
        { names: ["les animes"], ask: async () => (await window.anilist.searchAnime(q)).map(fromAni("anime")) },
        { names: ["les mangas"], ask: async () => (await window.anilist.searchManga(q)).map(fromAni("manga")) },
        ...(noKey ? [] : [{ names: ["les films", "les séries"], ask: async () => (await window.tmdb.search(q, tmdbKey)).map(fromTmdb) }]),
      ];
      const listed = () => asked.flatMap((s) => s.rows || []);   // rangées par V.sortFound
      let off = false, overdue = false, patience = 0;
      const show = () => { if (!off) setFound({ q, list: listed(), ...V.onlineGap(asked) }); };
      const t = setTimeout(async () => {
        patience = setTimeout(() => { overdue = true; show(); }, PATIENCE);
        await Promise.all(asked.map(async (s) => {
          try { s.rows = await s.ask(); } catch { s.mute = true; }
          if (overdue) show();
        }));
        clearTimeout(patience);
        if (off) return;
        if (!overdue) show();
        if (q !== kept) mdtTrack("mediatheque_search", { q_len: q.length, results: listed().length, sources: asked.filter((s) => s.rows && s.rows.length).length });
      }, 400);
      return () => { off = true; clearTimeout(t); clearTimeout(patience); };
    }, [q, on, tmdbKey, tries]);
    const { list, error, late } = found.q === q ? found : NOTHING;   // jamais la réponse d'un autre mot
    return { on, noKey, retry: () => setTries((n) => n + 1), waiting: on && found.q !== q, list, error, late };
  }

  // Des lignes, pas des affiches : le clavier du téléphone couvre la moitié de
  // l'écran, et on cherche un nom. Huit d'abord, le reste à la demande.
  const FOUND_FIRST = 8;
  function MdtFound({ q, rows }) {
    const [all, setAll] = useState(false);
    const move = useMoveFocus();
    useEffect(() => setAll(false), [q]);
    const more = all ? 0 : rows.length - FOUND_FIRST;
    const showAll = (e) => {
      const list = e.currentTarget.previousElementSibling;
      move(() => list.querySelectorAll(".u-row-main")[FOUND_FIRST]);
      setAll(true);
    };
    return (
      <>
        <List>{more > 1 ? rows.slice(0, FOUND_FIRST) : rows}</List>
        {more > 1 ? <Btn size="sm" onClick={showAll}>Voir les {more} autres</Btn> : null}
      </>
    );
  }
  // `local` : { card, entry }, `entry` étant la saison ou le film qui répond
  // quand ce n'est pas la licence. `library` : ce que V.sortFound compare.
  // `lost` : le profil, où vit la clé TMDB, n'a pas pu être lu.
  function MdtResults({ q, local, online, lost, library, cardById, progressById, now, onOpen, onPreview }) {
    const found = useRef(null);
    const again = () => { online.retry(); found.current.focus({ preventScroll: true }); };
    const { mine: had, fresh } = useMemo(() => V.sortFound(online.list, q, library), [online.list, q, library]);
    // Trouvé en ligne, déjà chez soi, sous un nom que la base ne connaît pas :
    // il rejoint la bibliothèque au lieu de disparaître.
    const mine = [...local, ...had.filter((id) => cardById.has(id) && !local.some((x) => x.card.f.id === id)).map((id) => ({ card: cardById.get(id), entry: null }))];
    const gap = online.error || online.late;
    return (
      <>
        <p className="u-sr" role="status">{mine.length} dans ta bibliothèque{!online.on ? "" : online.waiting ? ", recherche en ligne" : `, ${fresh.length} à ajouter`}</p>
        <section className="mdt-found" aria-label="Dans ta bibliothèque">
          <h3 className="u-h3">Dans ta bibliothèque<span className="u-count">{mine.length}</span></h3>
          {mine.length ? (
            <MdtFound q={q} rows={mine.map(({ card: c, entry: e }) => (
              <Row key={c.f.id} lead={<Poster src={(e && e.cover_url) || c.f.cover_url} width={44} />} title={titleOf(c.f)} onClick={() => onOpen(c.f.id)} trail={<Ico name="chevron_right" size={18} />}
                meta={e ? `${V.entryName(e)} : ${V.ownName(e, c.f) || V.titleOf(e)}` : `${TYPE_NAME[V.typeOf(c.f)]}, ${lowerFirst(V.stateText(c, progressById, now))}`} />
            ))} />
          ) : <p className="u-note">Aucun de tes titres pour «{"\u00a0"}{q}{"\u00a0"}».</p>}
        </section>
        <section ref={found} className="mdt-found" aria-label="À ajouter" aria-busy={online.waiting} tabIndex={-1}>
          <h3 className="u-h3">À ajouter{online.on && !online.waiting && (fresh.length || !gap) ? <span className="u-count">{fresh.length}</span> : null}</h3>
          {!online.on ? <p className="u-note">Tape trois lettres pour chercher aussi sur AniList{online.noKey ? "" : " et TMDB"}.</p>
            : online.waiting ? <Skeleton rows={4} /> : (
              <>
                {online.error ? <p className="u-note mdt-say" role="status">{online.error} <button type="button" className="u-link" onClick={again}>Réessayer</button></p> : null}
                {online.late ? <p className="u-note mdt-say" role="status">{online.late}</p> : null}
                {online.noKey ? <p className="u-note">{lost ? "Ton profil n'a pas pu être lu" : "Sans clé TMDB"}{lost ? "\u00a0: " : ", "}les films et les séries ne sont pas cherchés.</p> : null}
                {!fresh.length && !gap ? <p className="u-note">{online.list.length ? "Tout ce qui existe en ligne est déjà chez toi." : `Aucun titre sur AniList${online.noKey ? "" : " ni TMDB"}.`}</p> : null}
                <MdtFound q={q} rows={fresh.map((r) => (
                  <Row key={`${r.src}:${r.type}:${r.id}`} lead={<Poster src={r.poster} width={44} />} title={r.title} trail={<Ico name="plus" size={18} />} onClick={() => onPreview(r)}
                    meta={joined(TYPE_NAME[r.type] + (r.format ? ` (${r.format})` : ""), r.year, r.rated && `${r.rated} sur AniList`)} />
                ))} />
                {online.late && !fresh.length ? <Skeleton rows={2} /> : null}
              </>
            )}
        </section>
      </>
    );
  }

  // ── La fiche d'une œuvre ──────────────────────────────────────────────
  // Une seule forme pour la bibliothèque et pour une œuvre pas encore ajoutée :
  // une franchise et ses entrées, telles qu'elles s'écrivent en base.
  function ficheContent(fiche, D) {
    if (fiche.mode === "library") {
      const f = D.franchises.find((x) => x.id === fiche.franchiseId);
      return f ? { f, entries: D.entries.filter((e) => e.franchise_id === f.id).sort((a, b) => (a.sort_order || 0) - (b.sort_order || 0)) } : null;
    }
    if (fiche.src === "tmdb") return { f: window.tmdb.toFranchiseRow(fiche.detail, fiche.kind), entries: V.numberSeasons(window.tmdb.toEntryRows(fiche.detail, fiche.kind)) };
    if (fiche.src === "anilist") {
      // En direct, AniList dit si la date est au jour, au mois ou à l'année.
      const entries = window.anilist.toEntryRows(fiche.built, fiche.mediaById)
        .map((e) => ({ ...e, start_date_precision: window.anilist.fuzzyPrecision(fiche.mediaById[e.source_id].startDate) }));
      return { f: window.anilist.toFranchiseRow(fiche.built, fiche.mediaById), entries: V.numberSeasons(entries) };
    }
    return null;
  }

  // Avant d'ajouter, ce qu'en pense le public de la source. Chez TMDB, une
  // poignée de votes ne fait pas une moyenne.
  function averageOf(fiche, f) {
    const { averageScore } = (fiche.src === "anilist" && fiche.mediaById[f.source_root_id]) || {};
    const { vote_average: votes, vote_count: voters } = fiche.detail || {};
    const said = averageScore ? `AniList : ${averageScore} sur 100` : votes && voters >= 20 ? `TMDB : ${fmt.n(votes, 1)} sur 10` : null;
    return said ? <p className="u-note">Moyenne {whole(said)}</p> : null;
  }

  // Geste fait dans une ligne dépliée : la note est juste dessous, inutile de la
  // demander à part.
  const IN_LINE = { origin: "fiche", rated: true };

  // Un champ chiffré. Entrée valide, Échap rend la valeur d'avant (et ferme la
  // fiche s'il n'y a rien à rendre) ; vidé, c'est à `onCommit` d'en décider.
  function MdtNumber({ value, max, label, placeholder, onCommit }) {
    const [draft, setDraft] = useState(null);
    const commit = () => {
      if (draft === null) return;
      setDraft(null);
      const raw = String(draft).trim();
      if (raw === "" || Number.isFinite(Number(raw))) onCommit(raw === "" ? null : Math.round(Number(raw)));
    };
    return (
      <input className="u-input" type="number" inputMode="numeric" min="0" max={max} placeholder={placeholder} aria-label={label}
        value={draft === null ? (value === undefined || value === null ? "" : value) : draft} onChange={(e) => setDraft(e.target.value)} onFocus={(e) => e.target.select()} onBlur={commit}
        onKeyDown={(e) => {
          // Quitter le champ range le clavier du téléphone ; le focus reste là.
          if (e.key === "Enter") { const box = e.target.closest("[tabindex]"); e.target.blur(); if (box) box.focus({ preventScroll: true }); }
          if (e.key === "Escape" && draft !== null) { e.preventDefault(); e.stopPropagation(); setDraft(null); }
        }} />
    );
  }

  // Compteur d'épisodes : −, la valeur (qui s'écrit au clavier), +, tout.
  // Chaque bouton garde sa place, même vide ; « Annuler » a la sienne, sur la
  // ligne qui dit ce qui reste.
  function MdtStepper({ entry, watched, now, done, onUndo, onProgress }) {
    const box = useRef(null), move = useMoveFocus();
    const released = V.released(entry, now);
    const manga = isManga(entry);
    const open = manga && !(entry.episodes_total > 0);
    const unit = V.unitLongOf(entry);
    const clamp = (v) => (open ? Math.max(0, v) : Math.max(0, Math.min(released, v)));
    // Arrivé au bout, le bouton touché s'éteint : le clavier reste sur le compteur.
    const write = (v) => { if (v === watched) return; move(() => box.current); onProgress(entry, v, IN_LINE); };
    const left = open ? 0 : released - watched;
    const planned = !manga && entry.episodes_total > released ? `${entry.episodes_total} prévus en tout` : null;
    const said = open ? "On ne sait pas combien de tomes sont parus." : joined(left > 0 && `Encore ${left} à ${manga ? "lire" : "voir"}`, planned);
    return (
      <div ref={box} className="mdt-count" role="group" aria-label={manga ? "Tomes lus" : "Épisodes vus"} tabIndex={-1} data-item>
        <div className="mdt-stepper">
          <Btn label={`Un ${unit} de moins`} disabled={watched <= 0} onClick={() => write(clamp(watched - 1))}>−</Btn>
          <MdtNumber value={watched} max={open ? undefined : released} label={manga ? "Nombre de tomes lus" : "Nombre d'épisodes vus"} onCommit={(v) => { if (v !== null) write(clamp(v)); }} />
          <Btn data-plus label={`Un ${unit} de plus`} disabled={!open && left <= 0} onClick={() => write(clamp(watched + 1))}>+</Btn>
          <span className="u-note">{open ? `tome${watched > 1 ? "s" : ""} lu${watched > 1 ? "s" : ""}` : `sur ${released}`}</span>
          {open ? null : <Btn size="sm" className="mdt-all" disabled={left <= 0} onClick={() => write(released)}>Tout {manga ? "lu" : "vu"}</Btn>}
        </div>
        {done ? <MdtDone done={done} onUndo={onUndo} /> : <p className="u-note">{said || "\u00a0"}</p>}
      </div>
    );
  }

  // Note de 0 à 100 : cinq choix rapides, ou la valeur exacte. Retoucher le
  // choix allumé, ou vider le champ, retire la note ; pendant six secondes,
  // « Annuler » rend celle d'avant. `titled` : la section porte déjà « Ta note ».
  function MdtRating({ entry, rating, titled, onRating }) {
    const early = useJustChanged(rating);
    const box = useRef(null);
    const [before, setBefore] = useState(null);   // { value }, le temps de l'annuler
    const move = useMoveFocus();
    const current = rating === undefined ? null : rating;
    const scale = V.ratingScale(current === null ? 100 : current);
    useLeave(before, box, () => setBefore(null));
    const set = (value) => { if (value !== current) { setBefore({ value: current }); onRating(entry, value, "fiche"); } };
    const undo = () => { move(() => box.current); setBefore(null); onRating(entry, before.value, "fiche"); };
    return (
      <div ref={box} className="mdt-rating" role="group" aria-label="Ta note" tabIndex={-1}>
        {titled ? null : <p className="u-h3">Ta note</p>}
        <MdtMarks value={rating} onPick={(r) => { if (!early()) set(V.quickOf(rating) === r ? null : r.value); }} />
        <div className="mdt-exact mdt-say">
          <label className="u-note">Note exacte <MdtNumber value={rating} max={100} placeholder="–" label={`Note exacte sur ${scale}`} onCommit={(v) => set(v === null ? null : Math.max(0, Math.min(100, v)))} /> sur {scale}</label>
          {/* Écriture refusée : la note est déjà revenue, il n'y a rien à annuler. */}
          {before && before.value !== current ? <button type="button" className="u-link" onClick={undo}>Annuler</button> : null}
        </div>
      </div>
    );
  }

  // Le réglage d'une entrée : son compteur, ou « vu » pour un film, et sa note,
  // sauf si la question vient d'en être posée plus haut (`asked`).
  function MdtEdit({ entry, watched, rating, now, asked, titled, done, onUndo, onProgress, onRating }) {
    const movie = entry.kind === "movie";
    return (
      <div className="mdt-entry-edit">
        {!movie ? <MdtStepper entry={entry} watched={watched} now={now} done={done} onUndo={onUndo} onProgress={onProgress} />
          : watched ? null : <Btn icon="check" onClick={() => onProgress(entry, 1, IN_LINE)}>Marquer vu</Btn>}
        {asked ? null : <MdtRating entry={entry} rating={rating} titled={titled} onRating={onRating} />}
        {movie && watched ? <Btn size="sm" icon="undo" onClick={() => onProgress(entry, 0, IN_LINE)}>Marquer non vu</Btn> : null}
      </div>
    );
  }

  // Une saison, un film : une ligne qui dit où on en est ; dépliée, elle se règle.
  const STATUS_WORD = { RELEASING: "en diffusion", CANCELLED: "annulée", HIATUS: "en pause" };
  const statusWord = (entry) => (isManga(entry) && entry.airing_status === "RELEASING" ? "en cours de publication" : STATUS_WORD[entry.airing_status] || null);
  // Sorti, en tout ou en partie ; un manga en cours n'a pas toujours de total.
  const isOut = (entry, now) => V.released(entry, now) > 0 || (isManga(entry) && entry.airing_status !== "NOT_YET_RELEASED");
  function MdtEntry({ entry, licence, watched, rating, open, onToggle, now, asked, done, onUndo, onProgress, onRating }) {
    const out = V.released(entry, now);
    const manga = isManga(entry);
    const own = V.ownName(entry, licence), generic = V.entryName(entry);
    // Un film, un hors-série se reconnaît à son nom : son genre passe en gris.
    const name = own && !V.isSeason(entry) ? own : generic;
    const later = entry.airing_status === "NOT_YET_RELEASED";
    const when = later ? V.dateWords(entry.start_date, V.datePrecisionOf(entry), now) : null;
    const full = out > 0 && watched >= out;
    const kind = name !== own ? own : manga || generic === "Bonus" ? null : generic;
    const about = joined(kind, !later && String(entry.start_date || "").slice(0, 4), statusWord(entry));
    const value = later ? (when ? glue(`prévu${V.isSeason(entry) ? "e" : ""} ${when}`) : "sans date")
      : !onProgress ? (entry.kind === "movie" ? V.durationText(entry.runtime_minutes) || "film" : out ? `${out} ${V.unitLongOf(entry)}${out > 1 ? "s" : ""}` : "–")
      : entry.kind === "movie" || out === 1 ? (full ? (manga ? "lu" : "vu") : manga ? "à lire" : "à voir")
      : out ? `${watched} sur ${out}` : manga ? `${watched} lu${watched > 1 ? "s" : ""}` : "–";
    const body = (
      <>
        <span className="mdt-entry-text"><strong>{name}</strong>{about ? <span className="u-note">{about}</span> : null}</span>
        <span className={cx("mdt-entry-value", full && "is-full")}>{rating !== undefined ? <span className="u-note">note {V.ratingText(rating)}</span> : null}{full && onProgress ? <Ico name="check" size={16} /> : null}<span>{value}</span></span>
      </>
    );
    if (!onProgress || !isOut(entry, now)) return <li className="mdt-entry"><div className="mdt-entry-line">{body}</div></li>;
    return (
      <li className={cx("mdt-entry", open && "is-open")}>
        <button type="button" className="mdt-entry-line" aria-expanded={open} onClick={onToggle}>{body}<Ico name="chevron_down" size={18} className="u-fold-mark" /></button>
        {open ? <MdtEdit entry={entry} watched={watched} rating={rating} now={now} asked={asked} done={done} onUndo={onUndo} onProgress={onProgress} onRating={onRating} /> : null}
      </li>
    );
  }
  // Passé sa limite de requêtes, AniList fait patienter jusqu'à une minute.
  const FICHE_WAIT = 10000;
  function MdtWaiting({ from }) {
    const [late, setLate] = useState(false);
    useEffect(() => { const t = setTimeout(() => setLate(true), FICHE_WAIT); return () => clearTimeout(t); }, []);
    return <><p className="u-note" role="status">{late ? `${from} se fait attendre. La fiche se remplira dès sa réponse.` : null}</p><Skeleton rows={4} /></>;
  }
  function MdtFiche({ fiche, content, card, next, progressById, ratingById, now, link, ask, asked, recent, onUndo, onClose, onAdd, onProgress, onRating, onRemove, onShelve, onWatch }) {
    const f = content ? content.f : null;
    const entries = content ? content.entries : [];
    const library = fiche.mode === "library";
    const title = f ? titleOf(f) : fiche.title;
    const main = entries.filter((e) => e.in_main_chain);
    const bonus = entries.filter((e) => !e.in_main_chain);
    const manga = f ? V.typeOf(f) === "manga" : fiche.type === "manga";
    const cur = library ? V.currentEntryOf(entries, progressById, now) : null;
    const watched = cur ? progressById.get(cur.id) || 0 : 0;
    const step = cur && V.stepOf(cur, watched, now);
    const going = !!step && !step.done;
    const done = recent && !recent.inLine && entries.some((e) => e.id === recent.entryId) ? recent : null;
    // Dans une licence entamée, le film à voir s'annonce sous son nom, comme
    // dans le verre ; ailleurs, l'état passe devant et la note le nomme.
    const film = going && cur.kind === "movie" ? V.ownName(cur, f) : null;
    const named = !!film && !!card && card.st.id === "watching";
    const note = going ? upperFirst(joined(named ? "film à voir" : film, lengthAndSite(cur.runtime_minutes, link))) : "";
    const keyOf = (e) => e.id || e.source_id;
    const [opened, setOpened] = useState(null);   // lignes fermées : le geste courant est en haut
    const [busy, setBusy] = useState(false);
    const add = async () => { setBusy(true); try { await onAdd(); } finally { setBusy(false); } };

    const type = f ? TYPE_NAME[V.typeOf(f)] : TYPE_NAME[fiche.type];
    const year = entries.length ? String(entries[0].start_date || "").slice(0, 4) : "";
    const others = f ? V.otherTitles(f) : [];
    const web = !f ? null : String(f.source || "").startsWith("tmdb")
      ? { name: "TMDB", url: `https://www.themoviedb.org/${f.source === "tmdb_tv" ? "tv" : "movie"}/${f.source_root_id}` }
      : { name: "AniList", url: `https://anilist.co/${manga ? "manga" : "anime"}/${f.source_root_id}` };

    // Une œuvre d'un seul tenant se règle sans ligne à déplier ; un film qu'on
    // n'a pas vu a déjà son bouton en haut.
    const solo = entries.length === 1 && isOut(entries[0], now) ? entries[0] : null;
    const soloSeen = solo ? progressById.get(solo.id) || 0 : 0;
    const films = main.filter((e) => e.kind === "movie").length;
    const mainTitle = manga ? "Lecture" : films === main.length ? (films > 1 ? "Films" : "Film") : films ? "Saisons et films" : main.length > 1 ? "Saisons" : "Saison";
    const doneIn = (e) => (recent && recent.inLine && recent.entryId === e.id ? recent : null);
    const lines = (list) => (
      <ul className="mdt-entries">
        {list.map((e) => (
          <MdtEntry key={keyOf(e)} entry={e} licence={f} now={now} watched={progressById.get(e.id) || 0} rating={ratingById.get(e.id)}
            open={library && opened === keyOf(e)} onToggle={() => setOpened(opened === keyOf(e) ? null : keyOf(e))}
            asked={asked === e.id} done={doneIn(e)} onUndo={onUndo}
            onProgress={library ? onProgress : null} onRating={onRating} />
        ))}
      </ul>
    );
    const synopsis = f ? V.synopsisParts(f.synopsis) : [];
    // « Film de 2014, aventure, drame » ; avant l'ajout, le type est déjà en haut.
    const kind = year ? `${type} de ${year}` : type;
    const genres = f ? upperFirst(joined(...[...(library ? [kind] : []), ...(f.genres || []).map((g) => V.genreFr(g).toLowerCase())].map(whole))) : "";
    const about = synopsis.length ? (
      <Section title="Synopsis"><div className="u-prose" lang="en">{synopsis.map((p, i) => <p key={i}>{p}</p>)}</div></Section>
    ) : null;

    return (
      <Sheet open onClose={onClose} title={title} meta={others.length ? others.join(", ") : null} size="side" on="paper" className="is-full mdt-fiche"
        footer={library ? null : <Btn kind="solid" icon="plus" busy={busy} disabled={!f || !entries.length} onClick={add}>Ajouter à ta bibliothèque</Btn>}>
        <div className="mdt-fiche-top">
          <Poster src={f ? f.cover_url : fiche.poster} width={150} />
          <div className="mdt-fiche-text" data-item>
            <p className="u-h3">{named ? film : library && card ? glue(V.stateText(card, progressById, now)) : kind}</p>
            {done ? <MdtDone done={done} onUndo={onUndo} /> : going ? <p className="u-note">{note}</p> : null}
            {going ? (
              <>
                {step.total ? <Meter value={step.watched} max={step.total} label={`${step.watched} sur ${step.total}`} /> : null}
                <MdtGo link={link} word={V.watchWord(card, cur, watched, now)} title={nameOf(card, cur)} entry={cur} watched={watched}
                  instead={manga ? null : <p className="u-note">Aucun site connu</p>}
                  onWatch={() => onWatch(link, card, cur, watched)} onPlus={() => onProgress(cur, plusOne(cur, watched, now), { origin: "fiche" })} />
              </>
            ) : null}
            {f && !going && V.sizeText(entries, now) ? <p>{V.sizeText(entries, now)}</p> : null}
            {next ? <p className="u-note">À venir : {glue(lowerFirst(next.what))}{next.day ? `, ${whole(next.day)}` : ""}{next.time ? ` à ${whole(next.time)}` : ""}</p> : null}
            {f && !library ? averageOf(fiche, f) : null}
            {genres && !going ? <p className="u-note">{genres}</p> : null}
          </div>
          {genres && going ? <p className="u-note mdt-genres">{genres}</p> : null}
        </div>
        {ask}
        {!f ? <MdtWaiting from={fiche.from === "tmdb" ? "TMDB" : "AniList"} /> : (
          <>
            {library ? null : about}
            {solo ? (library && (solo.kind !== "movie" || (soloSeen && asked !== solo.id)) ? (
              <Section title={solo.kind === "movie" ? "Ta note" : manga ? "Lecture" : "Épisodes"} note={upperFirst(statusWord(solo) || "")}>
                <MdtEdit entry={solo} watched={soloSeen} rating={ratingById.get(solo.id)} now={now} asked={asked === solo.id} titled={solo.kind === "movie"} done={doneIn(solo)} onUndo={onUndo} onProgress={onProgress} onRating={onRating} />
              </Section>
            ) : null) : (
              <>
                {main.length ? <Section title={mainTitle}>{lines(main)}</Section> : null}
                {bonus.length ? <Section title="Bonus" note="Hors de la progression.">{lines(bonus)}</Section> : null}
              </>
            )}
            {library ? about : null}
            <div className="u-actions mdt-fiche-end">
              <Ext href={web.url} className="u-btn"><span className="u-btn-text">Voir sur {web.name}</span><Ico name="external" size={16} /></Ext>
              {library ? <Btn icon={f.shelved ? "undo" : "archive"} onClick={onShelve}>{f.shelved ? "Réactiver" : "Mettre de côté"}</Btn> : null}
              {library ? <Btn icon="trash" onClick={onRemove}>Retirer</Btn> : null}
            </div>
          </>
        )}
      </Sheet>
    );
  }

  // ── L'onglet ──────────────────────────────────────────────────────────
  function PanelMediatheque() {
    const D = window.MEDIATHEQUE_DATA || { franchises: [], entries: [], progress: [], releases: [] };
    const [tick, setTick] = useState(0);             // avance après chaque modification de D
    const bump = () => setTick((t) => t + 1);
    const now = useMemo(() => Date.now(), [tick]);   // un seul instant par rendu
    // Ce qu'on regardait attend dix minutes, sauf si le Brief demande un titre : sa
    // fiche s'ouvre, et le reste repart du début.
    const [asked] = useState(readFocus);
    const [query, setQuery] = useKept("mdt.query", "", !!asked);
    const q = query.trim(), kept = useRef(q).current;
    const [section, setSection] = useState(() => readSection(D.franchises));
    const [views, setViews] = useKept("mdt.views", {}, !!asked);   // section -> filtre et longueur de sa grille
    const [sort, setSort] = useKept("mdt.sort", "todo", !!asked);
    const [budget, setBudget] = useState(() => readBudget(Date.now()));
    // { mode: "library", franchiseId } ou { mode: "preview", … }
    const [fiche, setFiche] = useKept("mdt.fiche", asked && { mode: "library", franchiseId: asked }, !!asked);
    const [ask, setAsk] = useState(null);            // note proposée en fin de saison
    const [gone, setGone] = useState(null);          // dernières nouvelles marquées lues : { list, at }
    const [epoch, setEpoch] = useState(0);
    const tmdbKey = ((window.PROFILE_DATA && window.PROFILE_DATA._values) || {}).tmdb_api_key || null;
    const keyLost = !tmdbKey && !!loader() && loader().unread("mediatheque").includes("ton profil");

    const searchRef = useRef(null);
    const shelf = () => searchRef.current && searchRef.current.closest(".mdt-shelf");
    // Le titre de la collection prend le focus, pas son champ : regarder ses
    // affiches n'ouvre pas le clavier du téléphone.
    function focusShelf() {
      const title = shelf() && shelf().querySelector("h2");
      if (!title) return;
      title.tabIndex = -1;
      title.focus({ preventScroll: true });
    }
    function toShelf() {
      if (shelf()) shelf().scrollIntoView({ block: "start" });
      focusShelf();
    }
    const moveFocus = useMoveFocus();
    const ficheRef = useRef(null);
    ficheRef.current = fiche;
    const latest = useRef({});
    const loadedAt = useRef(Date.now());
    const refreshing = useRef(false);

    function closeFiche() {
      ficheRef.current = null;
      setFiche(null);
      setAsk((a) => (a && a.place === "fiche" ? null : a));
    }
    function openFiche(id) { setFiche({ mode: "library", franchiseId: id }); }
    // À l'arrivée, une fiche sans contenu se referme : le titre n'est plus là, ou
    // l'aperçu attendait une réponse que cet onglet ne recevra pas.
    useLayoutEffect(() => { if (fiche && !ficheContent(fiche, D)) closeFiche(); }, []);
    // Le navigateur rend le focus à l'affiche d'où l'on venait. Rangée, retirée
    // ou remplacée entre-temps, c'est le titre de la collection qui le reçoit.
    const wasOpen = useRef(false);
    useEffect(() => {
      if (!fiche && wasOpen.current && adrift()) focusShelf();
      wasOpen.current = !!fiche;
    }, [fiche]);

    // La note se demande à côté du bouton qu'on vient de toucher.
    function onFinished(end) {
      if (end.rated) return false;
      setAsk({ ...end, place: ficheRef.current ? "fiche" : end.origin === "rail" ? "rail" : "hero" });
      return true;
    }
    const progress = useProgress({ latest, bump, onFinished, refreshing });
    const { frozen, recent, alive } = progress;
    // « Épisode 16 vu, Annuler » passe devant la surface qui ouvre la fiche. La
    // ligne partie, un appui qui la visait encore n'ouvre rien.
    const leftAt = useRef(0);
    useLayoutEffect(() => (recent ? () => { leftAt.current = Date.now(); } : undefined), [recent]);
    const opening = (fn) => () => { if (Date.now() - leftAt.current > DOUBLE_MS) fn(); };
    // Le délai passé, le titre qu'on vient d'avancer monte dans le verre : le
    // clavier le suit, il ne repart pas du haut de la page.
    const lastMoved = useRef(null);
    if (recent) lastMoved.current = recent.undo.entry.franchise_id;
    useEffect(() => {
      if (frozen || !lastMoved.current) return;
      const plus = document.querySelector(`.mdt-now [data-item="${lastMoved.current}"] [data-plus]:not(:disabled)`);
      lastMoved.current = null;
      if (plus && !ficheRef.current && adrift()) plus.focus({ preventScroll: true });
    }, [frozen]);
    // Un geste sur un autre titre referme la question laissée en suspens ; noter un
    // épisode répond d'avance à « vu ? ».
    function onProgress(entry, value, meta) {
      setAsk((a) => (a && a.entry.id !== entry.id ? null : a));
      const w = readWatching();
      if (w && w.entry === entry.id) keepWatching(null);
      progress.onProgressIntent(entry, value, meta);
    }

    // ── Ce qu'on tire des données ────────────────────────────────────
    const entriesByFranchise = useMemo(() => {
      const map = new Map();
      for (const e of D.entries) { if (!map.has(e.franchise_id)) map.set(e.franchise_id, []); map.get(e.franchise_id).push(e); }
      for (const list of map.values()) V.numberSeasons(list.sort((a, b) => (a.sort_order || 0) - (b.sort_order || 0)));
      return map;
    }, [D.entries, tick]);
    const entryById = useMemo(() => new Map(D.entries.map((e) => [e.id, e])), [D.entries, tick]);
    const franchiseById = useMemo(() => new Map(D.franchises.map((f) => [f.id, f])), [D.franchises, tick]);
    const progressById = useMemo(() => new Map(D.progress.map((p) => [p.entry_id, p.episodes_watched || 0])), [D.progress, tick]);
    const ratingById = useMemo(() => new Map(D.progress.filter((p) => p.rating != null).map((p) => [p.entry_id, p.rating])), [D.progress, tick]);
    const seenOf = (entry) => (entry ? progressById.get(entry.id) || 0 : 0);
    const library = useMemo(() => ({ franchises: D.franchises, entries: D.entries, owned: V.ownedKeys(D.franchises, D.entries) }), [D.franchises, D.entries, tick]);

    const cards = useMemo(() => {
      const touch = new Map(D.progress.map((p) => [p.entry_id, new Date(p.updated_at || 0).getTime()]));
      return D.franchises.map((f) => {
        const entries = entriesByFranchise.get(f.id) || [];
        const derived = V.status(entries.filter((e) => e.in_main_chain), progressById, now);
        return {
          f, entries, st: f.shelved ? { ...derived, id: "shelved", was: derived.id } : derived,
          lastTouch: Math.max(new Date(f.added_at || 0).getTime(), ...entries.map((e) => touch.get(e.id) || 0)),
        };
      });
    }, [D.franchises, entriesByFranchise, progressById, now]);
    const cardById = useMemo(() => new Map(cards.map((c) => [c.f.id, c])), [cards]);
    const agenda = useMemo(() => V.agendaRows(D.entries, franchiseById, now), [D.entries, franchiseById, now]);

    // La décision porte sur toute la bibliothèque : « qu'est-ce que je regarde »,
    // pas « quel anime ». La section ne gouverne que la collection.
    const evening = V.isEvening(now);
    const page = useMemo(() => V.pickPage(cards, progressById, { budgetMin: budget }, now), [cards, progressById, budget, now]);
    latest.current = { page, cards };

    // Pendant une rafale, la sélection d'avant la rafale, et dans chaque titre
    // l'entrée qu'il montrait ; les chiffres, eux, sont ceux du moment.
    const shown = frozen || page;
    const live = (card) => cardById.get(card.f.id) || card;
    const seenBefore = { get: (id) => (frozen && progress.inBurst(id) ? 0 : progressById.get(id) || 0) };
    const picks = shown.tonight.map((p) => ({ ...p, card: live(p.card) }));
    const goOn = shown.rail.map((c) => {
      const card = live(c), chain = card.entries.filter((e) => e.in_main_chain);
      return { card, entry: V.currentEntryOf(card.entries, seenBefore, now) || chain[chain.length - 1] };
    }).filter((x) => x.entry);

    const ficheCard = fiche && fiche.mode === "library" ? cardById.get(fiche.franchiseId) || null : null;
    const ficheEntry = ficheCard ? V.currentEntryOf(ficheCard.entries, progressById, now) : null;
    const targets = useMemo(() => [
      ...picks.map((p) => ({ card: p.card, entry: p.entry })), ...goOn.map((x) => ({ card: x.card, entry: x.entry })),
      ...(ficheCard && ficheEntry ? [{ card: ficheCard, entry: ficheEntry }] : []),
    ], [cards, frozen, page, ficheCard, ficheEntry]);
    const linkFor = useWatchLinks(targets, tmdbKey, epoch);

    // ── Fraîcheur ────────────────────────────────────────────────────
    // En cas d'échec, l'écran garde ce qu'il montrait et le dit : jamais une
    // bibliothèque vidée.
    async function refreshFromServer() {
      if (refreshing.current) return;
      refreshing.current = true;
      try {
        progress.flushAll();
        await progress.settled();
        const dl = loader();
        if (!dl || !window.sb) return;
        dl.invalidateCache("media_");
        dl.invalidateCache("jp_");
        await dl.loadPanel("mediatheque");
        progress.reapply();
        loadedAt.current = Date.now();
        if (alive.current) { setBudget(readBudget(Date.now())); setGone(null); setEpoch((n) => n + 1); bump(); }
      } catch {
        if (alive.current) say("Pas de nouvelle lecture : la base n'a pas répondu.", { kind: "error", duration: 8000, action: { label: "Réessayer", onClick: () => refreshFromServer() } });
      } finally {
        refreshing.current = false;
      }
    }

    // De retour d'un lien, 15 min à 6 h plus tard : « épisode 9 vu ? ». Une seule
    // fois, que le Brief l'ait demandé ou non.
    function askIfWatched() {
      const w = readWatching(), away = w ? Date.now() - w.at : 0;
      if (away < WATCH_MIN_MS || !alive.current) return;
      keepWatching(null);
      const entry = D.entries.find((e) => e.id === w.entry), row = entry && rowOf(entry.id);
      if (!entry || w.asked || away > WATCH_MAX_MS || (row ? row.episodes_watched || 0 : 0) >= w.ep) return;
      say(w.movie ? `${w.title} : film vu ?` : `${w.title} : épisode ${w.ep} vu ?`,
        { duration: 20000, action: { label: w.movie ? "Marquer vu" : "+1 épisode", onClick: () => onProgress(entry, w.ep, { origin: "retour" }) } });
    }

    useEffect(() => {
      let hiddenAt = null;
      askIfWatched();
      const onVisibility = () => {
        if (document.visibilityState === "hidden") { hiddenAt = Date.now(); progress.flushAll(); return; }
        const away = hiddenAt ? Date.now() - hiddenAt : 0;
        hiddenAt = null;
        if (away > STALE_MS) refreshFromServer().then(askIfWatched, askIfWatched);
        else askIfWatched();
      };
      document.addEventListener("visibilitychange", onVisibility);
      const clock = setInterval(() => {
        if (document.visibilityState !== "visible" || progress.isFrozen()) return;
        if (Date.now() - loadedAt.current > RELOAD_AFTER_MS) refreshFromServer();
        else bump();
      }, CLOCK_MS);
      return () => { document.removeEventListener("visibilitychange", onVisibility); clearInterval(clock); };
    }, []);

    function onWatch(link, card, entry, watched, origin, role) {
      mdtTrack("mediatheque_watch_click", { source: link.source, site: link.site, link: link.link, origin, role: role || null });
      const movie = entry.kind === "movie";
      if (!movie || !watched) keepWatching({ entry: entry.id, franchise: card.f.id, movie, ep: watched + 1, title: nameOf(card, entry), at: Date.now() });
    }

    // ── Avant l'épisode ──────────────────────────────────────────────
    // Les mots suivent l'anime que la page met en avant (seuls les animes ont
    // des mots). Tirés une fois par titre : une fois qu'on a commencé à en
    // retourner, un changement de titre ne rebat plus les cartes.
    const jpWords = D.jpWords || [];
    const jpFeatured = useMemo(() => {
      const first = [...shown.tonight, shown.hero].find((x) => x && V.typeOf(x.card.f) === "anime");
      return first ? first.card.f : null;
    }, [shown]);
    const [jp, setJp] = useState({ key: null, words: [], franchise: null, featuredHasWords: false });
    const jpTouched = useRef(false);
    const jpKey = `${jpFeatured ? jpFeatured.id : "-"}:${jpWords.length}`;
    useEffect(() => {
      if (jpTouched.current && jp.key) return;
      const id = jpFeatured ? jpFeatured.id : null;
      setJp({
        key: jpKey, franchise: jpFeatured,
        words: V.pickJpWords(jpWords, new Map((D.jpSeen || []).map((r) => [r.word, r])), id, Date.now()),
        featuredHasWords: id != null && jpWords.some((w) => w.franchise_id === id && V.jpCheckWord(w)),
      });
    }, [jpKey]);
    // Exposition, une fois par montage : sans elle, « aucune réponse » ne dit pas
    // si la bande a été vue.
    const jpShown = useRef(false);
    useEffect(() => {
      if (jpShown.current || !jp.words.length) return;
      jpShown.current = true;
      mdtTrack("jp_band_shown", { words: jp.words.length, evening, featured: !!(jp.franchise && jp.words.some((w) => w.franchise_id === jp.franchise.id)) });
    }, [jp]);
    // Un mot qu'on croit neuf peut avoir son histoire en base (lecture ratée,
    // autre appareil) : on l'insère sans écraser, et s'il existait, la réponse
    // prolonge ce qui s'y trouve.
    async function reviewWord(word, result) {
      hush();
      if (!Array.isArray(D.jpSeen)) D.jpSeen = [];
      const local = D.jpSeen.find((r) => r.word === word.word) || null;
      try {
        const send = async (prev) => {
          const row = { word: word.word, ...V.jpReview(prev, result, Date.now()) };
          return (await window.sb.write("POST", "jp_seen?on_conflict=word", [row], `resolution=${prev ? "merge" : "ignore"}-duplicates`)).length ? row : null;
        };
        let prev = local, row = await send(prev);
        if (!row) {
          [prev] = await window.sb.query("jp_seen", "word=eq." + encodeURIComponent(word.word));
          row = prev && await send(prev);
          if (!row) throw new Error("jp_seen : mot introuvable");
        }
        if (local) Object.assign(local, row);
        else D.jpSeen.push(row);
        mdtTrack("jp_word_marked", { status: row.status, first_time: prev === null, streak: row.seen_count });
        return row;
      } catch {
        if (alive.current) say("Réponse non enregistrée. Réessaie.", { kind: "error" });
        return null;
      }
    }

    // ── Choix de la page ─────────────────────────────────────────────
    const counts = useMemo(() => V.countBySection(cards, SECTION_IDS), [cards]);
    const sectionCards = useMemo(() => V.cardsOfSection(cards, section), [cards, section]);
    function pickSection(id) {
      if (id === section) return;
      setSection(id);
      writeSection(id);
      mdtTrack("mediatheque_section", { section: id, count: counts[id] || 0 });
    }
    function pickBudget(value) {
      if (value === budget) return;
      setBudget(value);
      writeBudget(value, Date.now());
      progress.thaw();
      mdtTrack("mediatheque_tonight_budget", { budget_min: value, candidates: page.tonight.length });
    }
    // Un soir sans proposition est un signal : budget trop serré, ou tout est vu.
    useEffect(() => {
      if (evening && !page.tonight.length) mdtTrack("mediatheque_tonight_empty", { budget_min: budget, hour: new Date().getHours() });
    }, [evening, page.tonight.length, budget]);

    // Le champ cherche dans toute la bibliothèque, mises de côté comprises.
    // D'abord les licences qui répondent, puis celles dont une saison ou un film
    // porte ce nom.
    const local = useMemo(() => (!q ? [] : cards.flatMap((card) => {
      if (V.matchesQuery(card.f, q)) return [{ card, entry: null }];
      const entry = V.matchingEntry(card.f, card.entries, q);
      return entry ? [{ card, entry }] : [];
    }).sort((a, b) => !!a.entry - !!b.entry || b.card.lastTouch - a.card.lastTouch)), [cards, q]);
    const online = useOnlineSearch(q, tmdbKey, kept);
    useEffect(() => {
      if (!q || q === kept) return undefined;
      const t = setTimeout(() => mdtTrack("mediatheque_filter_local", { q_len: q.length, matches: local.length }), 400);
      return () => clearTimeout(t);
    }, [q]);
    function focusSearch() {
      if (!shelf()) return;
      searchRef.current.focus({ preventScroll: true });
      shelf().scrollIntoView({ block: "start" });
    }

    // ── Bibliothèque : ajouter, retirer, mettre de côté, noter ───────
    async function openPreview(res) {
      hush();
      const wait = { mode: "preview", title: res.title, poster: res.poster, type: res.type, from: res.src };
      const swap = (next) => setFiche((cur) => (cur === wait ? next : cur));   // fermée entre-temps : on n'y revient pas
      setFiche(wait);
      try {
        // Dédoublonnage par source ET identifiant : un même nombre peut désigner
        // deux œuvres chez AniList et chez TMDB.
        const known = (source, id) => D.franchises.find((f) => f.source === source && f.source_root_id === id);
        if (res.src === "tmdb") {
          const { detail, kind } = await window.tmdb.fetchFranchiseLive(res.id, res.kind, tmdbKey);
          const have = known(kind === "tv" ? "tmdb_tv" : "tmdb_movie", detail.id);
          swap(have ? { mode: "library", franchiseId: have.id } : { ...wait, src: "tmdb", detail, kind });
          return;
        }
        const { built, mediaById } = await window.anilist.fetchFranchiseLive(res.id);
        const have = known("anilist", built.root_id);
        swap(have ? { mode: "library", franchiseId: have.id } : { ...wait, src: "anilist", built, mediaById });
      } catch (e) {
        if (ficheRef.current !== wait) return;
        closeFiche();
        say(/^graphe incomplet/.test(e && e.message) ? "Licence trop longue pour être ouverte ici." : "Fiche indisponible. Réessaie.", { kind: "error" });
      }
    }

    async function addFranchise() {
      const made = ficheContent(fiche, D);
      if (!made) return;
      hush();
      // Ce que l'écran a calculé (V.numberSeasons) ou su en direct n'est pas une
      // colonne qu'on écrit ici.
      const rows = made.entries.map((e) => Object.fromEntries(Object.entries(e).filter(([k]) => k[0] !== "_" && k !== "start_date_precision")));
      let created = null;
      try {
        const [fr] = await window.sb.write("POST", "media_franchises", made.f);
        created = fr;
        const saved = await window.sb.write("POST", "media_entries", rows.map((e) => ({ ...e, franchise_id: fr.id })));
        D.franchises.unshift(fr);
        D.entries.push(...saved);
        // On atterrit dans la section du titre ajouté : ailleurs, il semblerait
        // ne pas avoir été ajouté.
        const type = V.typeOf(fr);
        if (type !== section && SECTION_IDS.includes(type)) { setSection(type); writeSection(type); }
        bump();
        const next = { mode: "library", franchiseId: fr.id };
        ficheRef.current = next;
        setFiche(next);
        mdtTrack("mediatheque_add", { franchise_root_id: made.f.source_root_id, entries: saved.length, source: made.f.source });
        say("Ajouté à ta bibliothèque");
      } catch {
        if (created) { try { await window.sb.write("DELETE", "media_franchises?id=eq." + created.id); } catch { /* la ligne orpheline se retire depuis sa fiche */ } }
        if (alive.current) say("Ajout impossible. Réessaie.", { kind: "error" });
      }
    }

    async function removeFranchise(id) {
      const f = franchiseById.get(id);
      if (!f || !await window.cockpitConfirm(`Retirer ${titleOf(f)} ? Sa progression et ses notes seront effacées.`, { danger: true, confirmLabel: "Retirer", cancelLabel: "Garder" })) return;
      hush();
      const own = new Set(D.entries.filter((e) => e.franchise_id === id).map((e) => e.id));
      try {
        await progress.drop(own);
        await window.sb.write("DELETE", `media_franchises?id=eq.${id}&select=id`);
        removeWhere(D.franchises, (x) => x.id === id);
        removeWhere(D.entries, (e) => e.franchise_id === id);
        removeWhere(D.progress, (p) => own.has(p.entry_id));
        removeWhere(D.releases, (r) => r.franchise_id === id);
        removeWhere(D.trailers, (t) => t.franchise_id === id);
        const dl = loader();
        if (dl) dl.invalidateCache("media_");
        closeFiche();
        bump();
        mdtTrack("mediatheque_remove", { franchise_root_id: f.source_root_id });
        say(`${titleOf(f)} retiré de ta bibliothèque`);
      } catch {
        say("Retrait impossible. Réessaie.", { kind: "error" });
      }
    }

    async function toggleShelved(id) {
      const f = franchiseById.get(id);
      if (!f) return;
      const next = !f.shelved;
      hush();
      f.shelved = next;
      progress.thaw();
      bump();
      try {
        await window.sb.write("PATCH", `media_franchises?id=eq.${id}&select=id`, { shelved: next });
        mdtTrack("mediatheque_shelve", { shelved: next, franchise_root_id: f.source_root_id });
        say(next ? "Mis de côté : il n'est plus proposé" : "De retour dans ta collection");
      } catch {
        f.shelved = !next;
        bump();
        say("Changement non enregistré. Réessaie.", { kind: "error" });
      }
    }

    // Marque des nouvelles lues, à la place `at` ; sans place, les fait revenir.
    async function ackRelease(rows, at) {
      const read = at !== undefined;
      hush();
      rows.forEach((r) => { r.acknowledged = read; });
      setGone(read ? { list: rows, at } : null);
      bump();
      const done = await Promise.allSettled(rows.map(async (r) => {
        await window.sb.write("PATCH", `media_releases?id=eq.${r.id}&select=id`, { acknowledged: read });
        if (read) mdtTrack("mediatheque_release_ack", { event_type: r.event_type });
      }));
      const missed = rows.filter((r, i) => done[i].status === "rejected");
      if (!missed.length) return;
      missed.forEach((r) => { r.acknowledged = !read; });
      if (!alive.current) return;
      moveFocus(() => document.querySelector(".mdt-news .u-row-actions button"));
      setGone(null);
      bump();
      say("Changement non enregistré. Réessaie.", { kind: "error" });
    }

    // Marque des bandes-annonces vues (`seen` faux : les fait redevenir neuves).
    async function ackTrailers(list, seen) {
      if (!list.length) return false;
      hush();
      list.forEach((t) => { t.acknowledged = seen; });
      bump();
      try {
        await window.sb.write("PATCH", `media_trailers?id=in.(${list.map((t) => t.id).join(",")})&select=id`, { acknowledged: seen });
        return true;
      } catch {
        list.forEach((t) => { t.acknowledged = !seen; });
        if (alive.current) { bump(); say("Changement non enregistré. Réessaie.", { kind: "error" }); }
        return false;
      }
    }
    function watchTrailer(r) {
      mdtTrack("mediatheque_trailer_open", { entry_kind: r.entryKind, trailer_kind: r.kind, site: r.site, fresh: !!r.fresh });
      ackTrailers(r.unseen, true);
    }
    async function seenTrailers(rows) {
      const list = rows.flatMap((r) => r.unseen);
      if (await ackTrailers(list, true) && alive.current) say("Bandes-annonces marquées vues", { duration: 6000, action: { label: "Annuler", onClick: () => ackTrailers(list, false) } });
    }

    async function writeRating(entry, value, origin) {
      hush();
      const prev = rowOf(entry.id);
      const before = prev ? (prev.rating != null ? prev.rating : null) : undefined;   // undefined : aucune ligne
      // episodes_watched n'est pas envoyé : la fusion garde la valeur en base.
      if (prev) prev.rating = value;
      else D.progress.push({ entry_id: entry.id, episodes_watched: 0, rating: value, updated_at: new Date().toISOString(), _local: true });
      bump();
      // Même file que la progression : une note ne double jamais une écriture en
      // vol, et l'updated_at qu'elle rend sert à la suivante.
      return progress.chain(entry.id, async () => {
        try {
          const [srv] = await window.sb.write("POST", "media_progress?on_conflict=entry_id", [{ entry_id: entry.id, rating: value, updated_at: new Date().toISOString() }], "resolution=merge-duplicates");
          const row = rowOf(entry.id);
          if (srv && row) {
            row._local = false;
            row._srv_updated_at = srv.updated_at;
            row._srv_value = srv.episodes_watched;
            row.updated_at = srv.updated_at;
            // Relue pendant l'écriture, la ligne portait encore l'ancienne note.
            if (row.rating === before || row.rating == null) row.rating = value;
            // La base peut en savoir plus (autre appareil) : sans rafale en
            // cours, on s'aligne sur elle.
            if (!progress.inBurst(entry.id)) row.episodes_watched = srv.episodes_watched;
          }
          mdtTrack("mediatheque_rate", { entry_kind: entry.kind, rating: value, cleared: value === null, origin: origin || "fiche" });
          return true;
        } catch {
          const row = rowOf(entry.id);
          if (before !== undefined) { if (row) row.rating = before; }
          else if (row && row._local) removeWhere(D.progress, (p) => p === row);
          if (alive.current) say("Note non enregistrée. Réessaie.", { kind: "error" });
          return false;
        } finally {
          if (alive.current) bump();
        }
      });
    }
    // Notée depuis la question : elle le dit quelques secondes, puis s'en va. La
    // proposition suivante prend la place sans l'attendre.
    async function rateNow(end, choice) {
      const noted = { ...end, choice };
      setAsk(noted);
      progress.release();
      if (!await writeRating(end.entry, choice.value, "toast")) setAsk((a) => (a === noted ? end : a));
    }
    function closeAsk() {
      const box = { fiche: ".mdt-fiche", rail: ".mdt-rail" }[ask.place] || ".mdt-glass";
      moveFocus(() => document.querySelector(box + " [data-plus]:not(:disabled)"));
      setAsk(null);
      progress.release();
    }

    // ── Rendu ────────────────────────────────────────────────────────
    // Avant 18 h, la proposition est une simple mise en avant : la télémétrie
    // garde la distinction (origin « hero »), l'écran n'en fait pas.
    const from = evening ? "tonight" : "hero";
    const plusFrom = (pick) => () => onProgress(pick.entry, plusOne(pick.entry, seenOf(pick.entry), now), {
      origin: from,
      pick: evening ? { role: pick.role, media_type: V.typeOf(pick.card.f), runtime_minutes: pick.runtime, budget_min: budget } : undefined,
    });
    const openHero = (card, action) => {
      openFiche(card.f.id);
      mdtTrack("mediatheque_hero_action", { action, status: card.st.id });
    };
    const openStable = useRef(null);
    openStable.current = openFiche;
    const openCard = useCallback((id) => openStable.current(id), []);

    // Sans proposition, le verre montre un manga entamé ou un titre à commencer ;
    // à défaut, le prochain rendez-vous daté.
    const [first, ...others] = picks;
    const { wider } = shown;
    const heroCard = shown.hero ? live(shown.hero.card) : null;
    const heroEntry = heroCard && /^(resume|discover)$/.test(shown.hero.kind) ? V.currentEntryOf(heroCard.entries, seenBefore, now) : null;
    const lead = first || (heroEntry ? { card: heroCard, entry: heroEntry, role: shown.hero.kind, runtime: heroEntry.runtime_minutes } : null);
    const soon = lead || wider ? null : agenda.find((r) => r.daysAhead != null && cardById.has(r.franchiseId)) || null;
    const nextUp = soon ? cardById.get(soon.franchiseId) : !lead && !wider && heroCard && shown.hero.kind === "next_ep" ? heroCard : null;
    const rows = soon ? agenda.filter((r) => r !== soon) : agenda;
    const askHere = (place) => (ask && ask.place === place ? (
      <MdtAsk key={ask.entry.id} ask={ask} onRate={rateNow} onClose={closeAsk} onLeave={() => setAsk(null)}
        onUndo={(end) => { moveFocus(() => document.querySelector(`${place === "fiche" ? ".mdt-fiche" : `.mdt-now [data-item="${end.entry.franchise_id}"]`} [data-plus]:not(:disabled)`)); setAsk(null); progress.undoProgress(end.undo); }}
        onUnrate={(end) => { setAsk({ ...end, choice: null }); writeRating(end.entry, null, "toast"); }} />
    ) : null);
    const undoRecent = () => { if (recent) progress.undoProgress(recent.undo); };
    const doneOn = (entry) => (recent && !recent.inLine && recent.entryId === entry.id ? recent : null);
    const news = useMemo(() => V.openNews(D.releases, franchiseById).map((r) => {
      const e = entryById.get(r.entry_id), f = franchiseById.get(r.franchise_id);
      return { release: r, known: !!f, cover: (e && e.cover_url) || (f && f.cover_url) || null, ...V.releaseNews(r, e, f, now) };
    }), [D.releases, entryById, franchiseById, tick]);
    const trailers = useMemo(() => V.trailerRows(D.trailers, entryById, franchiseById, now), [D.trailers, entryById, franchiseById, now]);
    const content = fiche ? ficheContent(fiche, D) : null;
    const total = cards.filter((c) => !c.f.shelved).length;
    // Au téléphone, la collection est deux écrans plus bas : le premier titre
    // sous le verre dit qu'elle est là et y mène.
    const shelfLink = total ? <Btn kind="bare" size="sm" className="mdt-to-shelf" iconEnd="chevron_down" onClick={toShelf}>Collection, {fmt.plural(total, "titre")}</Btn> : null;

    return (
      <>
        <Page className="mdt is-split">
          <Band className="mdt-now">
            <Head title="Médiathèque" meta={V.headSentence(cards, agenda, now, { progressById, trailers: trailers.filter((r) => r.fresh).length, news: news.length })}
              actions={cards.length ? <Btn className="mdt-find" icon="search" aria-label="Chercher un titre" onClick={focusSearch}>Chercher un titre</Btn> : null} />
            <Glass label="Quoi regarder" className="mdt-glass">
              {wider ? (
                <Empty title={`Rien ne tient en ${budget === 30 ? "30 minutes" : "une heure"}`} action={<Btn kind="solid" onClick={() => pickBudget(null)}>Voir au-delà</Btn>} />
              ) : lead ? (
                <MdtHero pick={lead} watched={seenOf(lead.entry)} now={now} link={linkFor(lead.card, lead.entry, seenOf(lead.entry))}
                  done={doneOn(lead.entry)} onUndo={undoRecent}
                  onOpen={opening(() => openHero(lead.card, lead.role === "discover" ? "start" : "resume"))} onPlus={plusFrom(lead)}
                  onWatch={() => onWatch(linkFor(lead.card, lead.entry, seenOf(lead.entry)), lead.card, lead.entry, seenOf(lead.entry), from, lead.role)} />
              ) : nextUp ? (
                <MdtNextDate card={nextUp} row={soon} onOpen={() => openHero(nextUp, "open")} onSearch={focusSearch} />
              ) : (
                <Empty title={cards.length ? "Rien à reprendre ni à commencer" : "Rien ici pour l'instant"} action={<Btn kind="solid" icon="search" onClick={focusSearch}>Chercher un titre</Btn>}>
                  {total ? "Tout ce qui est sorti est vu." : cards.length ? "Tes titres sont tous mis de côté. Réactive-en un depuis sa fiche." : "Cherche un anime, une série, un film ou un manga, puis ajoute-le depuis sa fiche."}
                </Empty>
              )}
              {askHere("hero")}
              {picks.length || wider ? (
                <div className="mdt-time">
                  <span aria-hidden="true">J'ai</span>
                  <Seg label="Temps disponible" value={budget} onChange={pickBudget} options={BUDGETS} />
                  {V.isLate(now) && others.length ? <p className="u-note">Il est tard : le plus court d'abord.</p> : null}
                </div>
              ) : null}
              {others.length ? (
                <ul className="mdt-others">
                  {others.map((p) => (
                    // Une clé par franchise : quand un titre change de rôle, sa
                    // ligne n'est pas recyclée pour un autre sous le doigt.
                    <MdtOther key={p.card.f.id} pick={p} watched={seenOf(p.entry)} now={now} link={linkFor(p.card, p.entry, seenOf(p.entry))}
                      done={doneOn(p.entry)} onUndo={undoRecent}
                      onOpen={opening(() => openFiche(p.card.f.id))} onPlus={plusFrom(p)}
                      onWatch={() => onWatch(linkFor(p.card, p.entry, seenOf(p.entry)), p.card, p.entry, seenOf(p.entry), from, p.role)} />
                  ))}
                </ul>
              ) : null}
            </Glass>

            {goOn.length ? (
              <MdtRail actions={shelfLink} items={goOn.map(({ card, entry }) => (
                <MdtGoOn key={card.f.id} card={card} entry={entry} watched={seenOf(entry)} now={now} link={linkFor(card, entry, seenOf(entry))}
                  done={doneOn(entry)} onUndo={undoRecent}
                  onOpen={opening(() => openFiche(card.f.id))} onPlus={() => onProgress(entry, plusOne(entry, seenOf(entry), now), { origin: "rail" })}
                  onWatch={() => onWatch(linkFor(card, entry, seenOf(entry)), card, entry, seenOf(entry), "rail", null)} />
              ))}>{askHere("rail")}</MdtRail>
            ) : askHere("rail")}

            <MdtJapanese pick={jp} onReview={reviewWord} onTouch={() => { jpTouched.current = true; }} />

            {rows.length || trailers.length || news.length || gone ? (
              <div className="mdt-next">
                <MdtWeek rows={rows} actions={goOn.length ? null : shelfLink} onOpen={openFiche} cover={(r) => { const e = entryById.get(r.entryId); return (e && e.cover_url) || r.cover; }} />
                <MdtTrailers rows={trailers} actions={goOn.length || rows.length ? null : shelfLink} onWatch={watchTrailer} onSeen={seenTrailers} />
                <MdtNews items={news} gone={gone} actions={goOn.length || rows.length || trailers.length ? null : shelfLink} onAck={ackRelease} onUndo={() => ackRelease(gone.list)} onOpen={openFiche} />
              </div>
            ) : null}
          </Band>

          <Band on="paper" className="mdt-shelf">
            <Section title="Collection" count={total || null}>
              <div className="mdt-tools">
                <Search inputRef={searchRef} value={query} onChange={setQuery} label="Chercher un titre dans ta bibliothèque, puis en ligne" placeholder="Chercher" />
                {!q && counts[section] >= FEW ? <Select label="Ordre des titres" value={sort} onChange={setSort} options={section === "manga" ? SORTS.map((o) => (o.value === "todo" ? { ...o, label: "À lire d'abord" } : o)) : SORTS} /> : null}
              </div>
              {q ? <MdtResults q={q} local={local} online={online} lost={keyLost} library={library} cardById={cardById} progressById={progressById} now={now} onOpen={openCard} onPreview={openPreview} />
                : !cards.length ? null
                : <MdtCollection section={section} counts={counts} onSection={pickSection} view={views[section] || FIRST_VIEW} onView={(v) => setViews((all) => ({ ...all, [section]: v }))} cards={sectionCards} sort={sort} progressById={progressById} ratingById={ratingById} now={now} onOpen={openCard} onSearch={focusSearch} />}
            </Section>
          </Band>
        </Page>

        {fiche && (fiche.mode === "preview" || content) ? (
          <MdtFiche key={fiche.franchiseId || "preview"} fiche={fiche} content={content} card={ficheCard} next={fiche.franchiseId ? agenda.find((r) => r.franchiseId === fiche.franchiseId) : null}
            progressById={progressById} ratingById={ratingById} now={now} ask={askHere("fiche")} asked={ask && ask.place === "fiche" ? ask.entry.id : null} recent={recent} onUndo={undoRecent} link={ficheCard && ficheEntry ? linkFor(ficheCard, ficheEntry, seenOf(ficheEntry)) : null}
            onClose={closeFiche} onAdd={addFranchise} onProgress={onProgress} onRating={writeRating}
            onRemove={() => removeFranchise(fiche.franchiseId)} onShelve={() => toggleShelved(fiche.franchiseId)}
            onWatch={(link, card, entry, watched) => onWatch(link, card, entry, watched, "fiche", null)} />
        ) : null}
      </>
    );
  }

  window.PanelMediatheque = PanelMediatheque;
})();
