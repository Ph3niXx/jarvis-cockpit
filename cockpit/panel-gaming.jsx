// cockpit/panel-gaming.jsx
// Mes jeux. Trois questions, dans cet ordre : à quoi je joue, qu'est-ce qui
// sort, où en est ma bibliothèque.
//
// Deux bandes (cockpit/styles-gaming.css) :
// - tôle : la phrase tirée du relevé Steam, l'instrument du temps de jeu, les
//   sorties à venir des licences suivies ;
// - fiche : la bibliothèque, une grille de jaquettes où l'état se lit d'un mot.
// Trois fenêtres par-dessus : la fiche d'un jeu, « Classer » (un jeu à la fois,
// au lieu de quatre boutons par carte) et l'ajout d'un jeu que Steam ne voit pas.
//
// Données : window.GAMING_PERSO_DATA (cockpit/lib/data-loader.js). Calculs purs :
// cockpit/lib/games-view.js. L'état d'un jeu est déclaré, jamais déduit.
(function () {
  const { useState, useMemo, useEffect, useLayoutEffect, useRef, useSyncExternalStore } = React;
  const {
    fmt, track, toast, scroller, useStored, useKept, useRoom, Page, Band, Glass, Head, Section, Sheet, Btn, Rest, Chip, Chips, Search, Select, Field,
    Stats, Stat, Bars, Lines, List, Row, Poster, Empty, More, Skeleton,
  } = window.UI;
  const V = window.gamesView;

  const STATES = ["wishlist", "playing", "finished", "dropped"];
  const FILTERS = ["playing", "wishlist", "finished", "dropped", "unqualified"];
  // Où le jeu est POSSÉDÉ. « Autre » se déclare mais ne se filtre pas : un
  // fourre-tout n'aide personne à retrouver un jeu.
  const PLATFORMS = ["PC", "PlayStation", "Xbox", "Switch"];
  const SORTS = [{ value: "play", label: "À jouer" }, { value: "hours", label: "Heures" }, { value: "recent", label: "Récents" }, { value: "name", label: "Nom" }, { value: "rating", label: "Ta note" }];
  const BATCH = 60;
  // Sorties montrées d'emblée. Bandes empilées, elles repousseraient la
  // bibliothèque ; côte à côte, elles occupent une place restée vide.
  const SOON = 4, SOON_WIDE = 12;
  const ASK = "Où en es-tu\u00a0?";

  // ── Appels à la base ──────────────────────────────────────────────────
  // window.sb.fetch renouvelle la session qui expire, et recommence une fois sur un
  // refus d'authentification (cockpit/lib/supabase.js).
  async function call(path, init) {
    const r = await window.sb.fetch(window.SUPABASE_URL + path, init);
    if (!r.ok) throw new Error(String(r.status));
    const text = await r.text();
    return text ? JSON.parse(text) : [];
  }
  // Écrit et rend les lignes que la base tient ensuite. Le chargeur garde les
  // tables en mémoire : sans cet oubli, il ne relirait jamais ce qu'on vient
  // d'écrire.
  async function write(method, path, body, prefer) {
    const rows = await window.sb.write(method, path, body, prefer);
    window.cockpitDataLoader.invalidateCache("game_");
    return rows;
  }
  // Ne rend rien : la file d'écriture prendrait les lignes pour la valeur gardée.
  async function change(path, body) { await write("PATCH", path, body); }
  // Les tables écrites ici ont une contrainte d'unicité qu'un simple ajout ferait
  // échouer. "merge" complète la ligne qui existe ; "ignore" n'y touche pas et ne
  // rend que les lignes réellement créées.
  const upsert = (table, rows, key, twins) => write("POST", table + "?on_conflict=" + key, rows, "resolution=" + twins + "-duplicates");
  // IGDB refuse les appels d'un navigateur : tout passe par la fonction
  // igdb-proxy. mode "q" : recherche ; "collection" : les titres pas encore
  // sortis d'une licence.
  async function gmSearchIgdb(mode, value) {
    const found = await call("/functions/v1/igdb-proxy?" + mode + "=" + encodeURIComponent(value));
    if (!Array.isArray(found)) throw new Error("réponse d'IGDB inattendue");
    return found;
  }
  // Un titre ou une licence a pu être créé depuis l'ouverture de l'onglet, par la
  // synchronisation ou depuis un autre appareil : la base le dit avant d'écrire.
  async function oneRow(table, column, value) {
    const rows = await window.sb.query(table, column + "=eq." + encodeURIComponent(value) + "&select=*&limit=1");
    return (rows && rows[0]) || null;
  }
  const titleByIgdb = (id) => oneRow("game_titles", "igdb_id", id);

  // ── Les lignes du suivi ───────────────────────────────────────────────
  // Elles vivent ici, pas dans l'onglet affiché : un enregistrement lent finit
  // parfois après qu'on l'a quitté, ou après qu'on y est revenu. Chaque
  // changement est rendu à l'objet partagé, que la coque redessine au retour. Si
  // le chargeur en pose un autre, on le prend, et les gestes encore en route se
  // reposent dessus.
  const store = { rows: null, subs: new Set() };
  const subscribe = (fn) => { store.subs.add(fn); return () => store.subs.delete(fn); };
  function setRows(rows) {
    store.rows = window.GAMING_PERSO_DATA.games = rows;
    store.subs.forEach((fn) => fn());
  }
  const merge = (table, list) => setRows({ ...store.rows, [table]: V.mergeById(store.rows[table], list) });
  const writes = V.writeQueue((subject, value) => setRows(V.withGesture(store.rows, subject, value)));
  function adopt(D) {
    if (store.rows && D.games === store.rows) return;
    const read = { titles: [], franchises: [], progress: [], releases: [], ...D.games };
    store.rows = D.games = writes.pending().reduce((rows, [subject, value]) => V.withGesture(rows, subject, value), read);
  }
  const rowOf = (id) => store.rows.progress.find((p) => p.title_id === id) || null;
  const titleOf = (id) => store.rows.titles.find((t) => t.id === id) || null;
  const licenceOf = (id) => store.rows.franchises.find((f) => f.id === id) || null;
  // Les licences décochées depuis l'ouverture de la page (voir toggleWatch).
  const dropped = new Set();

  // ── Gestes ────────────────────────────────────────────────────────────
  // Chaque geste s'affiche aussitôt, s'écrit, et revient à ce que la base tient
  // si l'écriture échoue. Les mesures partent APRÈS l'écriture : un compteur qui
  // monte sur un refus fausserait la lecture.
  function useGames(D, today) {
    adopt(D);
    const { titles, franchises, progress, releases } = useSyncExternalStore(subscribe, () => store.rows);
    const raw = D._raw || {};
    const titlesById = useMemo(() => Object.fromEntries(titles.map((t) => [t.id, t])), [titles]);
    const franchisesById = useMemo(() => Object.fromEntries(franchises.map((f) => [f.id, f])), [franchises]);
    const library = useMemo(() => V.buildLibrary(titles, progress, raw.snapshot || [], raw.stats || []), [titles, progress, raw.snapshot, raw.stats]);
    const upcoming = useMemo(() => V.buildUpcoming(releases, titlesById, franchisesById, today), [releases, titlesById, franchisesById, today]);
    const failed = (context, e, text) => { toast(text, { kind: "error" }); track("error_shown", { context, message: e.message }); };

    // ── État, note, plateforme ──
    async function saveRow(id, row, save) {
      try {
        await writes.write({ table: "progress", id }, rowOf(id), row, save);
        return true;
      } catch (e) {
        failed("games_progress", e, `${(titleOf(id) || {}).name || "Ce jeu"}\u00a0: pas enregistré, réessaie.`);
        return false;
      }
    }
    // Pose un état, une note ou une plateforme. `meta.surface` dit d'où vient le
    // geste : "sheet" (fiche), "card" (Classer), "upcoming" (Envie d'À venir).
    async function writeProgress(id, changes, meta = {}) {
      const part = { ...changes, updated_at: new Date().toISOString() };
      const row = { title_id: id, ...rowOf(id), ...part };
      const ok = await saveRow(id, row, async (held) => {
        const [now] = held ? await write("PATCH", "game_progress?title_id=eq." + id, part).catch((e) => { if (e.empty) return []; throw e; }) : [];
        if (now) return now;
        // Pas encore de ligne, ou retirée depuis un autre appareil : on l'écrit avec
        // tout ce qu'on en sait. Ce qu'on ignore n'est pas envoyé, donc pas effacé.
        const known = Object.fromEntries(["status", "rating", "platform", "note"].filter((k) => row[k] != null).map((k) => [k, row[k]]));
        return (await upsert("game_progress", [{ title_id: id, ...known, ...part }], "title_id", "merge"))[0];
      });
      if (ok && "status" in changes) track("games_status_set", { status: changes.status, surface: meta.surface || "sheet", suggestion: meta.suggestion || null });
      if (ok && "rating" in changes) track("games_rate", {});
      return ok;
    }
    // Remet la ligne d'un jeu telle qu'elle était (null : plus d'état). La table
    // n'admet pas d'état vide : retirer un état, c'est retirer la ligne.
    const restore = (id, row) => saveRow(id, row, async (held) => {
      if (row) return (await upsert("game_progress", [{ title_id: id, status: row.status, rating: row.rating ?? null, platform: row.platform ?? null, note: row.note ?? null, updated_at: row.updated_at || new Date().toISOString() }], "title_id", "merge"))[0];
      if (held) await write("DELETE", "game_progress?title_id=eq." + id);
      return null;
    });

    // ── Sorties à venir ──
    // Écrit les annonces des titres passés et les montre aussitôt. Celles qui existent
    // déjà sont laissées telles quelles : un jeu retiré le reste. `again` : on le
    // redemande, et toutes ses annonces reviennent, même retirées sur un autre appareil.
    async function pushUpcoming(list, again) {
      merge("titles", list);
      const news = V.announcedRows(list, today);
      if (!news.length) return 0;
      const saved = await upsert("game_releases", news, "title_id,event_type", "ignore");
      merge("releases", saved);
      if (again) merge("releases", await write("PATCH", "game_releases?title_id=in.(" + news.map((r) => r.title_id).join(",") + ")", { acknowledged: false }));
      return saved.length;
    }
    // La synchronisation ne parcourt les licences qu'une fois par jour. Pour une
    // licence qu'on vient de suivre, on fait tout de suite ce qu'elle fera cette
    // nuit ; si elle l'a déjà parcourue, on remontre les sorties qu'on connaît. Ne
    // pose JAMAIS bootstrapped_at : ce tampon signifie « licence parcourue en
    // entier », et on ne lit ici que les titres à venir.
    async function catchUp(fr) {
      if (!fr || fr.igdb_collection_id == null) return;
      try {
        if (fr.bootstrapped_at) { await pushUpcoming(store.rows.titles.filter((t) => t.franchise_id === fr.id), true); return; }
        const found = await gmSearchIgdb("collection", fr.igdb_collection_id);
        const soon = found.map((g) => V.titleRow(g, fr.id)).filter((r) => V.isUpcoming(r, today));
        if (!soon.length) return;
        const n = await pushUpcoming(await upsert("game_titles", soon, "igdb_id", "merge"));
        if (n) track("games_upcoming_synced", { found: n });
      } catch (e) {
        // Le geste, lui, est enregistré : la nuit rattrapera le reste.
        track("error_shown", { context: "games_upcoming_sync", message: e.message });
      }
    }
    // Ne plus suivre ne touche pas aux annonces : À venir ignore celles d'une
    // licence qu'on ne suit pas, et les retrouve si on la suit de nouveau.
    const setWatched = (id, watched) => writes.write({ table: "franchises", id }, !watched, watched, () => change("game_franchises?id=eq." + id, { watched }));
    // La case de la fiche.
    async function toggleWatch(id, watched) {
      setGone((g) => (g && g.licence === id ? null : g));
      try { await setWatched(id, watched); }
      catch (e) { failed("games_watch", e, "Suivi de la licence non enregistré, réessaie."); return; }
      track("games_watch_toggle", { watched });
      // Recochée aussitôt : un simple retour en arrière, rien à remontrer.
      if (!watched) dropped.add(id);
      else if (!dropped.delete(id)) await catchUp(licenceOf(id));
    }
    // Ce qui vient de quitter À venir : { id, at, licence, text, undo }. La ligne
    // reste à sa place, réduite à son « Annuler », jusqu'au geste suivant.
    const [gone, setGone] = useState(null);
    async function leave(it, { licence, text, set, onDone, context, sorry }) {
      let undone = false;
      const mine = { id: it.id, at: Math.max(0, upcoming.findIndex((x) => x.id === it.id)), licence, text };
      mine.undo = async () => {
        undone = true;
        setGone((g) => (g === mine ? null : g));
        try { await set(false); }
        catch (e) { setGone((g) => g || mine); failed(context, e, `${it.name}\u00a0: impossible d'annuler, réessaie.`); }
      };
      setGone(mine);
      try { await set(true); onDone(); }
      catch (e) {
        setGone((g) => (g === mine ? null : g));
        if (!undone) failed(context, e, sorry);
      }
    }
    // Un jeu peut porter plusieurs annonces (annoncé, puis daté) : on les retire et on
    // les rend ensemble.
    const ackRelease = (it) => leave(it, {
      text: `${it.name} n'est plus dans À\u00a0venir`,
      set: (off) => writes.write({ table: "releases", id: it.id, ids: it.eventIds }, !off, off, () => change("game_releases?id=in.(" + it.eventIds.join(",") + ")", { acknowledged: off })),
      onDone: () => track("games_release_ack", { event_type: it.eventType || null, surface: "gaming" }),
      context: "games_ack", sorry: `${it.name}\u00a0: pas retiré, réessaie.`,
    });
    const unwatchFranchise = (it) => leave(it, {
      licence: it.franchiseId, text: `Tu ne suis plus ${it.licence || it.name}`,
      set: (off) => setWatched(it.franchiseId, !off),
      onDone: () => { dropped.add(it.franchiseId); track("games_unwatch_franchise", { franchise: it.franchiseId, surface: "gaming" }); },
      context: "games_unwatch", sorry: "Suivi de la licence non enregistré, réessaie.",
    });

    // ── Ajouter un jeu ──
    // Le titre peut déjà exister (créé par la synchronisation, ou frère d'une
    // licence suivie) : il est alors réutilisé tel quel. Sinon sa licence est
    // créée au besoin, puis le titre. « Envie » n'écrase jamais un état déjà
    // posé. Rend la fonction qui défait l'ajout.
    // `again` : la licence que ce même ajout, défait depuis, avait fait suivre.
    async function addConsoleGame(g, again) {
      let created = null;
      try {
        let title = store.rows.titles.find((t) => t.igdb_id === g.id) || await titleByIgdb(g.id);
        let fr = title ? licenceOf(title.franchise_id) || await oneRow("game_franchises", "id", title.franchise_id) : null;
        let followed = null;    // la licence que ce geste fait suivre
        if (!title) {
          fr = g.collection_id == null ? null
            : store.rows.franchises.find((f) => f.igdb_collection_id === g.collection_id) || await oneRow("game_franchises", "igdb_collection_id", g.collection_id);
          if (!fr) {
            fr = (await write("POST", "game_franchises", { igdb_collection_id: g.collection_id, name: g.collection_name || g.name, watched: true }))[0];
            followed = fr.id;
          }
          // Retenue tout de suite : si la suite échoue, un nouvel essai la retrouve
          // au lieu d'en créer une seconde.
          merge("franchises", [fr]);
          const inserted = await upsert("game_titles", [V.titleRow(g, fr.id)], "igdb_id", "ignore");
          title = inserted[0] || await titleByIgdb(g.id);
          if (!title) throw new Error("titre introuvable après écriture");
          if (inserted.length) created = title.id;
        }
        merge("titles", [title]);
        if (rowOf(title.id)) return null;
        const [wish] = await upsert("game_progress", [{ title_id: title.id, status: "wishlist" }], "title_id", "ignore");
        // Rien de créé : l'état a été posé depuis un autre appareil, la base le dira.
        if (!wish) { toast(`${title.name} est déjà dans ta bibliothèque`); return null; }
        setRows(V.withGesture(store.rows, { table: "progress", id: title.id }, wish));
        track("games_add", { igdb_id: g.id });
        // À part : l'ajout a réussi, une panne ici ne doit pas l'annuler. Un jeu pas
        // encore sorti fait suivre sa licence, sinon À venir ne le montrerait pas.
        try {
          const ahead = V.isUpcoming(title, today);
          if (fr && (ahead || fr.id === again)) {
            merge("franchises", [fr]);
            if (!fr.watched) { await setWatched(fr.id, true); followed = fr.id; }
            if (ahead) await pushUpcoming([title], true);
          }
        } catch (e) { track("error_shown", { context: "games_upcoming_sync", message: e.message }); }
        const now = fr && licenceOf(fr.id);
        if (now && now.watched && !now.bootstrapped_at) await catchUp(now);
        // Annuler retire l'envie et, si ce geste avait fait suivre la licence, son
        // suivi. Rien d'autre n'est effacé : d'autres titres peuvent s'y rattacher.
        return Object.assign(async () => {
          if (!(await restore(title.id, null)) || !followed) return;
          try { await setWatched(followed, false); }
          catch (e) { failed("games_watch", e, "Envie retirée, mais sa licence reste suivie."); }
        }, { followed });
      } catch (e) {
        // Un titre créé par CE geste et resté sans état serait invisible pour
        // toujours : on le retire. Jamais un titre qui existait déjà.
        if (created) { try { await write("DELETE", "game_titles?id=eq." + created); } catch { /* au mieux */ } }
        failed("games_add", e, `${g.name}\u00a0: ajout impossible pour l'instant, réessaie dans un moment.`);
        return null;
      }
    }

    // Une fiche s'ouvre aussi pour un jeu à venir, absent de la bibliothèque.
    const cardOf = (id) => library.find((c) => c.t.id === id)
      || (titlesById[id] ? { t: titlesById[id], prog: null, franchiseId: titlesById[id].franchise_id, minutes: 0, minutes2w: 0, owned: false, lastDay: null } : null);
    // Les tables que la base n'a pas rendues. La coque le dit sous le titre, avec
    // « Réessayer » ; ici, on ne prend pas ce vide pour « rien », et on ne propose
    // pas d'écrire un état par-dessus un état qu'on ignore.
    const dl = window.cockpitDataLoader;
    const unread = V.unreadOf(dl && dl.unread ? dl.unread("gaming") : []);
    return { library, upcoming, unread, gone, franchises, franchisesById, cardOf, writeProgress, restore, toggleWatch, ackRelease, unwatchFranchise, addConsoleGame };
  }

  // Une jaquette. Sans image, une manette.
  const Cover = (props) => <Poster icon="gamepad" {...props} />;

  // Le bouton qu'on vient d'actionner a disparu : le clavier repart de ce qui a
  // pris sa place. Rend move(find), à appeler avec le geste ; `find` rend l'élément
  // une fois l'écran à jour (rien : pas encore, on redemande au rendu suivant).
  const adrift = () => { const a = document.activeElement; return !a || a === document.body || a.matches(".u-sheet-box"); };
  function useRefocus() {
    const next = useRef(null);
    useEffect(() => {
      const el = next.current && next.current();
      if (!el) return;
      next.current = null;
      if (adrift()) el.focus({ preventScroll: true });
    });
    return (find) => { next.current = find; };
  }

  // ── Le temps de jeu ───────────────────────────────────────────────────
  // À quoi je joue : les jeux de ces 14 jours et ceux déclarés En cours, sinon
  // le dernier lancé. Puis les totaux Steam et la forme de l'année.
  function PlayTime({ D, games, today, onOpen }) {
    // Les barres ne montrent que la fenêtre ; la lecture rend aussi les jours joués d'avant.
    const read = (D._raw && D._raw.stats) || [], from = V.statsWindowStart(today, 90);
    const stats = useMemo(() => read.filter((s) => s && s.stat_date >= from), [read, from]);
    const weeks = useMemo(() => V.weeklyPlay(stats, today), [stats, today]);
    const totals = D.totals || {};
    const now = V.nowPlaying(games.library);
    const [first, ...others] = now.length ? now.slice(0, 3) : V.sortLibrary(games.library.filter((c) => c.lastDay), "recent").slice(0, 1);
    const shape = V.weeksLine(stats, weeks, today);
    if (!first && !D.snapshot_date) return null;
    return (
      <Glass label="Temps de jeu" className="gm-dial">
        {first ? (
          <button type="button" className="gm-first" onClick={() => onOpen(first.t.id)}>
            <Cover src={first.t.cover_url} width={84} />
            <span><strong className="u-h2">{V.tidyName(first.t.name)}</strong><span>{V.nowLine(first, today)}</span></span>
          </button>
        ) : null}
        {others.length ? (
          <div className="gm-others">
            {others.map((c) => <button key={c.t.id} type="button" onClick={() => onOpen(c.t.id)}><strong>{V.tidyName(c.t.name)}</strong><span>{V.nowLine(c, today, true)}</span></button>)}
          </div>
        ) : null}
        {D.snapshot_date ? (
          <Stats>
            <Stat label="En tout" value={fmt.n(totals.hours_total)} unit="h" />
            <Stat label="Jeux lancés" value={fmt.n(totals.games_played)} unit={`sur ${fmt.n(totals.games_owned)}`} />
          </Stats>
        ) : null}
        {shape ? (
          <div className="gm-weeks">
            <p>{shape}</p>
            {/* Deux ou trois barres ne dessinent rien : la phrase suffit. */}
            {weeks.length < 4 ? null : <Bars height={72} peak={false} label="Heures de jeu Steam par semaine" ticks={V.monthMarks(weeks)} format={(h) => (h ? V.playtimeLabel(h * 60) : "Rien joué")}
              data={weeks.map((w, i) => {
                // La semaine en cours n'est pas finie : estompée, et dite.
                const open = i === weeks.length - 1;
                return { key: w.from, label: open ? "Semaine en cours" : `Semaine du ${V.shortDay(w.from, today)}`, tone: open ? "quiet" : undefined, value: w.minutes === null ? null : w.minutes / 60, note: w.game };
              })} />}
          </div>
        ) : null}
      </Glass>
    );
  }

  // ── À venir ───────────────────────────────────────────────────────────
  function Upcoming({ games, today, onOpen }) {
    const [all, setAll] = useKept("games.soon", false);
    const { upcoming, gone, unread } = games;
    const first = useRoom() >= 2 ? SOON_WIDE : SOON;
    const box = useRef(null), undo = useRef(null);
    const move = useRefocus();
    const rowAt = (i) => { const li = box.current && box.current.querySelectorAll(".u-row")[i]; return li && li.querySelector("button"); };
    // La ligne touchée a disparu : le clavier reprend sur son « Annuler ».
    useEffect(() => { if (gone && undo.current) undo.current.focus({ preventScroll: true }); }, [gone]);
    // Sans les titres, une année annoncée se lirait comme un jour précis.
    if (unread.titles || (!upcoming.length && !gone)) {
      const followed = games.franchises.filter((f) => f.watched && f.igdb_collection_id != null).length;
      const [title, text] = unread.titles || unread.releases ? ["Les sorties n'ont pas pu être lues"]
        : unread.franchises ? ["Rien d'annoncé"]
        : followed ? ["Rien d'annoncé dans tes licences", `Tu en suis ${fmt.n(followed)}. Un jeu apparaît ici dès qu'il est annoncé.`]
        : ["Tu ne suis aucune licence", "Ouvre la fiche d'un jeu et suis sa licence. Ses prochaines sorties s'afficheront ici."];
      return <Section title="À venir"><Empty title={title}>{text}</Empty></Section>;
    }
    const hidden = all ? 0 : upcoming.length - first;
    const rows = (hidden > 1 ? upcoming.slice(0, first) : upcoming).map((it) => {
      const card = it.titleId ? games.cardOf(it.titleId) : null;
      const state = card ? V.statusOf(card) : "unqualified";
      const played = state !== "unqualified" && state !== "wishlist";
      const licence = V.licenceBeside(it.name, it.licence);
      const when = V.releaseLine(it, today);
      return (
        <Row key={it.id} lead={<Cover src={it.cover} width={44} />} title={<span data-game={it.titleId}>{V.tidyName(it.name, 20)}</span>}
          meta={<>{V.isNear(it, today) ? <b>{when}</b> : <span>{when}</span>}{licence ? <span>{licence}</span> : null}</>}
          onClick={card ? () => onOpen(it.titleId, it) : undefined}
          trail={played ? V.STATUS_LABELS[state] : null}
          actions={!card || it.cancelled ? <Btn size="sm" onClick={() => games.ackRelease(it)} aria-label={`Retirer ${it.name} d'À venir`}>Retirer</Btn>
            : !played && !unread.progress ? <WishBtn size="sm" card={card} games={games} surface="upcoming" /> : null} />
      );
    });
    if (gone) {
      rows.splice(gone.at, 0, (
        <li key="gone" className="u-row gm-gone">
          <span id="gm-gone" className="u-row-main">{gone.text}</span>
          <span className="u-row-actions"><Btn ref={undo} size="sm" icon="undo" aria-describedby="gm-gone" onClick={() => { move(() => rowAt(gone.at)); gone.undo(); }}>Annuler</Btn></span>
        </li>
      ));
    }
    return (
      <Section title="À venir" count={unread.releases ? null : upcoming.length || null}>
        <div ref={box}><List>{rows}</List></div>
        {hidden > 1 ? <Rest className="gm-rest" left={hidden} onMore={() => setAll(true)} /> : null}
      </Section>
    );
  }

  // ── Bibliothèque ──────────────────────────────────────────────────────
  const listed = (names) => (names.length > 1 ? names.slice(0, -1).join(", ") + " et " : "") + names[names.length - 1];
  function Library({ games, snapshot, today, onOpen, onSort, onAdd }) {
    const { library, unread } = games;
    const [view, setView] = useKept("games.view", { query: "", states: [], platforms: [], sort: "play", shown: BATCH });
    const { query, states, platforms, sort, shown } = view;
    // Cherchée, filtrée ou triée autrement, la grille repart de son premier lot.
    const show = (part) => setView((cur) => ({ ...cur, shown: BATCH, ...part }));
    const tools = useRef(null), grid = useRef(null);
    const move = useRefocus();
    // Filtrée depuis le milieu de la grille, la liste se lit depuis son début, à sa
    // place sous les filtres restés en haut de l'écran.
    useLayoutEffect(() => {
      const bar = tools.current;
      if (!grid.current) return;
      const above = bar.getBoundingClientRect().bottom + parseFloat(getComputedStyle(bar).marginBottom) - grid.current.getBoundingClientRect().top;
      if (above > 0) scroller().scrollTop -= above;
    }, [query, states, platforms, sort]);
    // États non lus au retour : les puces ne sont plus là, leurs filtres gardés non plus.
    const list = useMemo(() => {
      const cards = unread.progress ? library : V.filterByPlatform(V.filterByStatus(library, states), platforms);
      return V.sortLibrary(cards.filter((c) => V.matchesQuery(c, query)), sort, today);
    }, [library, states, platforms, query, sort, today]);
    const steam = useMemo(() => V.steamOnly(snapshot, library), [snapshot, library]);
    const present = PLATFORMS.filter((p) => library.some((c) => V.platformOf(c) === p));
    const flip = (list, key) => show({ [list]: view[list].includes(key) ? view[list].filter((x) => x !== key) : view[list].concat([key]) });
    // Le bouton de l'écran vide s'en va avec lui : le clavier reprend au premier jeu.
    const widen = () => { move(() => grid.current && grid.current.querySelector("button")); show({ states: [], platforms: [] }); };
    const reset = () => { show({ query: "" }); widen(); };
    const term = query.trim();
    // Le jeu cherché est bien là, ce sont les filtres qui le cachent.
    const elsewhere = !list.length && !!term && library.some((c) => V.matchesQuery(c, query));
    const toSort = useMemo(() => V.sortQueue(library).length > 0, [library]);
    const plus = <Btn size="sm" icon="plus" className="gm-plus" aria-label="Ajouter un jeu" title="Ajouter un jeu" onClick={() => onAdd("")}>Ajouter</Btn>;

    if (!library.length) {
      return (
        <Section title="Bibliothèque">
          {unread.titles || unread.progress ? <Empty title="La bibliothèque n'a pas pu être lue" /> : <Empty title="Aucun jeu pour l'instant" action={<Btn kind="solid" icon="plus" onClick={() => onAdd("")}>Ajouter un jeu</Btn>}>
            Les jeux lancés sur Steam arrivent ici tout seuls. Ajoute ceux de tes consoles, ou une envie.
          </Empty>}
        </Section>
      );
    }
    // Jamais de compte des jeux non classés : en avoir des dizaines est normal, et
    // un arriéré affiché produit de la culpabilité, puis de l'évitement.
    const perState = Object.fromEntries(FILTERS.map((s) => [s, V.filterByStatus(library, [s]).length]));
    const filters = unread.progress ? [] : FILTERS.filter((s) => perState[s] || states.includes(s));
    const part = list.length !== library.length && !states.includes("unqualified") && !unread.progress;
    // Les jeux Steam qui ne sont pas là : ceux qui répondent à la recherche, sinon
    // ceux qu'on n'a jamais lancés.
    const absent = term ? steam.filter((g) => V.nameMatches(g.name, term)) : states.length || platforms.length ? [] : steam.filter((g) => !g.minutes);
    const never = absent.every((g) => !g.minutes);
    const only = !list.length && !elsewhere && absent.length ? absent : null;
    const rest = list.length - shown > 1 ? list.length - shown : 0;   // un seul de plus : autant le montrer
    return (
      <Section title={part ? <>Bibliothèque<span className="u-count gm-part">{fmt.n(list.length)} sur {fmt.n(library.length)}</span></> : "Bibliothèque"} count={part || unread.progress ? null : library.length}
        note={unread.progress ? "Tes états et tes notes n'ont pas pu être lus." : null}
        actions={<>{plus}{toSort && !unread.progress ? <Btn size="sm" onClick={onSort} title="Donner un état à tes jeux, un par un">Classer</Btn> : null}</>}>
        <div className="gm-tools" ref={tools}>
          <Search value={query} onChange={(text) => show({ query: text })} placeholder="Chercher un jeu" />
          <Select value={sort} onChange={(order) => show({ sort: order })} options={SORTS} label="Ordre des jeux" />
          {filters.length || present.length > 1 ? (
            <Chips label="Filtrer la bibliothèque" className="is-scroll">
              {filters.map((s) => (
                <Chip key={s} on={states.includes(s)} count={s === "unqualified" ? null : perState[s]} onClick={() => flip("states", s)}>{V.STATUS_LABELS[s]}</Chip>
              ))}
              {present.length > 1 ? present.map((p, i) => <Chip key={p} className={i ? undefined : "gm-apart"} on={platforms.includes(p)} onClick={() => flip("platforms", p)}>{p}</Chip>) : null}
            </Chips>
          ) : null}
        </div>
        <p className="u-sr" role="status">{term ? (list.length ? `${fmt.n(list.length)} jeu${list.length > 1 ? "x" : ""}` : "Aucun jeu") : ""}</p>
        {list.length ? (
          <ul className="gm-grid" ref={grid}>
            {(rest ? list.slice(0, shown) : list).map((c) => {
              const state = V.statusOf(c);
              return (
                <li key={c.t.id}>
                  <button type="button" className="gm-game" onClick={() => onOpen(c.t.id)} title={c.t.name}>
                    <span className="gm-cover">
                      <Cover src={c.t.cover_url} width={140} />
                      {/* Un seul état filtré : la puce allumée le dit déjà. */}
                      {state !== "unqualified" && states.length !== 1 ? <span className="gm-state on-glass">{V.STATUS_LABELS[state]}</span> : null}
                    </span>
                    <span className="gm-name" data-game={c.t.id}>{V.tidyName(c.t.name)}</span>
                    <span className="gm-line">{V.coverLine(c, today)}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        ) : (
          <Empty title={only ? (only.length > 1 ? (never ? "Dans ton Steam, jamais lancés" : "Seulement dans ton Steam") : `${only[0].name} est dans ton Steam${never ? ", jamais lancé" : ""}`)
            : term ? `Aucun jeu pour «\u00a0${term}\u00a0»` : "Aucun jeu avec ces filtres"}
            action={elsewhere ? <Btn onClick={widen}>Chercher dans tous les jeux</Btn>
              : <>{term.length > 1 ? <Btn icon="plus" onClick={() => onAdd(only && only.length === 1 ? only[0].name : term)}>Le chercher pour l'ajouter</Btn> : null}<Btn onClick={reset}>{term ? "Effacer la recherche" : "Effacer les filtres"}</Btn></>}>
            {!only ? null : only.length > 1 ? `${listed(only.map((g) => g.name))}.` : never ? "Il arrivera ici tout seul dès sa première partie." : "Il n'a pas été reconnu dans le catalogue des jeux."}
          </Empty>
        )}
        <Rest className="gm-more" left={rest} by={BATCH} onMore={() => show({ shown: shown + BATCH })} />
        {!list.length || !absent.length ? null : term ? <p className="u-note gm-steam">Aussi dans ton Steam{never ? ", jamais lancé" + (absent.length > 1 ? "s" : "") : ""}{"\u00a0"}: {listed(absent.map((g) => g.name))}.</p>
          : <More summary="Tes jeux Steam jamais lancés" className="gm-steam"><ul className="gm-names">{absent.map((g) => <li key={g.name}>{g.name}</li>)}</ul></More>}
      </Section>
    );
  }

  // ── La fiche d'un jeu ─────────────────────────────────────────────────
  // « Où en es-tu ? » : la même question et les quatre mêmes réponses au pied de
  // la fiche et de « Classer ». Une seule est pleine : l'état posé, ou celui que
  // les heures suggèrent. Des boutons, pas un choix qu'on parcourt aux flèches :
  // chaque changement s'écrit en base, les flèches en écriraient trois pour un.
  function Answers({ card, ask, full, pressed, onPick, children }) {
    return (
      <div className="gm-where">
        <div className="gm-title"><h3 className="u-h3">{ask}</h3>{children}</div>
        <div className="gm-answers" role="group" aria-label={`État de ${card.t.name}`}>
          {STATES.map((s) => <Btn key={s} kind={full === s ? "solid" : "quiet"} aria-pressed={pressed ? full === s : undefined} onClick={() => onPick(s)}>{V.STATUS_LABELS[s]}</Btn>)}
        </div>
      </div>
    );
  }
  // Un jeu pas encore sorti ne se joue pas : seule l'envie a un sens. Un second
  // appui la retire.
  function WishBtn({ card, games, surface, ...rest }) {
    const on = V.statusOf(card) === "wishlist";
    return (
      <Btn kind={on ? "solid" : "quiet"} icon={on ? "check" : "plus"} aria-pressed={on} aria-label={`Envie\u00a0: ${card.t.name}`}
        onClick={() => (on ? games.restore(card.t.id, null) : games.writeProgress(card.t.id, { status: "wishlist" }, { surface }))} {...rest}>Envie</Btn>
    );
  }
  // Enregistrée en quittant le champ, avec Entrée, ou en fermant la fiche. Vide :
  // plus de note. Une saisie illisible reste dans le champ, avec ce qu'on attend.
  function Rating({ value, onChange }) {
    const shown = value == null ? "" : String(value);
    const [text, setText] = useState(shown);
    const [bad, setBad] = useState(false);
    const last = useRef(null);
    last.current = { text, value, onChange };
    const commit = () => {
      const now = last.current, next = V.readRating(now.text);
      if (next === undefined) { setBad(true); return; }
      setText(next === null ? "" : String(next));
      if (next !== (now.value == null ? null : now.value)) now.onChange(next);
    };
    useEffect(() => { setText(shown); setBad(false); }, [value]);
    useEffect(() => () => commit(), []);
    return (
      <Field label="Ta note sur 100" error={bad ? "Un nombre de 0 à 100" : null}>
        <input type="text" inputMode="numeric" maxLength={8} className="u-input" placeholder="0 à 100" autoComplete="off" value={text}
          onChange={(e) => { setText(e.target.value); setBad(false); }} onBlur={commit} onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); }} />
      </Field>
    );
  }

  // `soon` : la ligne d'À venir d'où la fiche a été ouverte.
  function GameSheet({ card, soon, games, achievements, today, onClose }) {
    const t = card.t, state = V.statusOf(card), id = t.id, known = !games.unread.progress;
    // La ligne qu'on vient de retirer : la note et la plateforme partent avec.
    const [removed, setRemoved] = useState(null);
    const clear = async () => {
      setRemoved(rowOf(id));
      if (!(await games.restore(id, null))) setRemoved(null);
    };
    const franchise = games.franchisesById[card.franchiseId] || null;
    const licence = V.licenceBeside(t.name, franchise && franchise.name);
    // Un accès anticipé déjà classé garde ses quatre états.
    const ahead = V.isUnreleased(t, today, !!soon) && (state === "unqualified" || state === "wishlist");
    const listedSoon = !!soon && games.upcoming.some((x) => x.id === soon.id);
    const won = achievements.filter((a) => a.appid != null && a.appid === t.steam_appid);
    // Le genre et les plateformes où le jeu existe. À côté de la jaquette quand on
    // sait peu de chose du jeu, sinon plus bas : la hauteur est déjà prise.
    const facts = V.gameFacts(card, today), sparse = facts.length < 3;
    const about = [fmt.capital(V.genreNames(t.genres).join(", ")), V.platformNames(t.platforms).map((p) => p.replace(/ /g, "\u00a0")).join(", ").replace(/^(?=.)/, "Sur ")].filter(Boolean);
    const more = about.length ? <div className="gm-about">{about.map((text) => <p key={text}>{text}</p>)}</div> : null;
    // Une envie n'a rien à noter, ni de plateforme, sauf si on les a déjà données.
    const noted = state !== "wishlist" || V.ratingOf(card) != null || !!(card.prog && card.prog.platform);
    // Un jeu pas encore sorti se juge à sa présentation : dépliée d'emblée.
    const [told] = useState(ahead);
    // Annulé, il ne se souhaite plus. Une envie déjà posée s'enlève, et se remet.
    const [wishable] = useState(!(soon && soon.cancelled) || state === "wishlist");
    const retire = listedSoon ? <Btn key="retire" onClick={() => { onClose(); games.ackRelease(soon); }}>Retirer d'À{"\u00a0"}venir</Btn> : null;
    return (
      <Sheet open onClose={onClose} size="side" on="paper" title={V.tidyName(t.name)} meta={licence ? `Licence ${licence}` : null} className="gm-sheet"
        footer={!known ? retire : ahead ? (
          <>
            {wishable ? <WishBtn key="wish" card={card} games={games} /> : null}
            {retire}
          </>
        ) : (
          <>
            <Answers card={card} ask={ASK} full={state} pressed onPick={(status) => { if (state !== status) games.writeProgress(id, { status }); }}>
              {/* Sans relevé Steam, un jeu n'est dans la bibliothèque que par son état. */}
              {state !== "unqualified" ? <Btn kind="bare" size="sm" onClick={clear}>{card.owned ? "Retirer l'état" : "Retirer de la bibliothèque"}</Btn>
                : removed ? <Btn kind="bare" size="sm" icon="undo" onClick={() => games.restore(id, removed)}>Annuler</Btn> : null}
            </Answers>
            {retire}
          </>
        )}>
        <div className="gm-face">
          <Cover src={t.cover_url} width={116} />
          <div><Lines items={facts} />{sparse ? more : null}</div>
        </div>
        {!known ? <p className="u-note">Ton état et ta note n'ont pas pu être lus.</p> : null}
        {/* La base exige un état : sans lui, ni note ni plateforme. */}
        {known && !ahead && state !== "unqualified" && noted ? (
          <div className="gm-fields">
            <Rating value={V.ratingOf(card)} onChange={(rating) => games.writeProgress(id, { rating })} />
            <Field label="Je l'ai sur">
              <Select value={(card.prog && card.prog.platform) || ""} onChange={(v) => games.writeProgress(id, { platform: v || null })}
                options={[{ value: "", label: card.owned ? "PC (Steam)" : "Non précisé" }, ...PLATFORMS.concat(["Autre"]).map((p) => ({ value: p, label: p }))]} />
            </Field>
          </div>
        ) : null}
        {won.length ? (
          <section>
            <h3 className="u-h3">Derniers succès</h3>
            <Lines items={won.map((a) => ({ key: a.achievement_api_name || a.achievement_name, label: a.achievement_name || a.achievement_api_name, value: a.unlocked_at ? V.shortDay(a.unlocked_at, today) : null }))} />
          </section>
        ) : null}
        {sparse ? null : more}
        {/* Sans collection IGDB, la synchronisation n'a rien à parcourir : la case ne ferait rien. */}
        {franchise && franchise.igdb_collection_id != null ? (
          <label className="u-check gm-follow">
            <input type="checkbox" checked={!!franchise.watched} onChange={(e) => (soon && !e.target.checked ? games.unwatchFranchise(soon) : games.toggleWatch(franchise.id, e.target.checked))} />
            <span>Suivre la licence {franchise.name}<span className="u-note">{soon ? "Sans elle, toutes ses sorties quittent À\u00a0venir." : "Ses sorties s'affichent dans À\u00a0venir."}</span></span>
          </label>
        ) : null}
        {t.summary ? <More summary="Présentation, en anglais" open={told}><p className="u-prose" lang="en">{t.summary}</p></More> : null}
      </Sheet>
    );
  }

  // ── Classer ───────────────────────────────────────────────────────────
  // Un jeu à la fois : la question que ses heures suggèrent, quatre réponses. La
  // file est figée à l'ouverture. Un jeu passé revient en dernier la fois
  // d'après (gardé sur l'appareil). Au clavier : 1 à 4, flèches pour passer ou
  // revenir.
  function SortSheet({ games, today, onClose }) {
    const [passed, setPassed] = useStored("gm-passed", []);
    const [queue] = useState(() => V.sortQueue(games.library, passed));
    const [at, setAt] = useState(0);
    const [done, setDone] = useState([]);
    const item = queue[at] || null;
    const card = item ? games.cardOf(item.id) : null;
    const hint = item ? V.SUGGESTIONS.find((s) => s.key === item.suggestion) || null : null;
    const forgetPass = (id) => setPassed((cur) => cur.filter((x) => x !== id));
    const close = useRef(null);
    const move = useRefocus();
    // Un double appui répondrait aussi pour le jeu suivant, à peine affiché.
    const shownAt = useRef(0);
    const step = (entry) => {
      shownAt.current = performance.now();
      setDone([entry, ...done]);
      setAt(at + 1);
      if (at + 1 >= queue.length) move(() => close.current);
    };
    const pick = async (status) => {
      if (!card || performance.now() - shownAt.current < 250) return;
      const name = card.t.name, entry = { id: item.id, row: rowOf(item.id), text: `${name}\u00a0: ${V.STATUS_LABELS[status]}` };
      step(entry);
      forgetPass(entry.id);
      const ok = await games.writeProgress(entry.id, { status }, { surface: "card", suggestion: item.suggestion });
      if (!ok) setDone((cur) => cur.map((d) => (d === entry ? { ...d, text: `${name}\u00a0: pas enregistré` } : d)));
    };
    const pass = () => {
      if (!card) return;
      step({ id: item.id, skipped: true, text: `${card.t.name}\u00a0: passé` });
      setPassed((cur) => cur.filter((x) => x !== item.id).concat([item.id]).slice(-500));
    };
    const back = () => {
      const [last, ...rest] = done;
      if (!last) return;
      setDone(rest);
      setAt(at - 1);
      if (last.skipped) forgetPass(last.id);
      else games.restore(last.id, last.row);
    };
    const keys = useRef(null);
    keys.current = (e) => {
      // Une autre fenêtre ouverte par-dessus (la recherche, Ctrl+K) garde ses touches.
      const box = e.target.closest && e.target.closest("dialog");
      if (e.defaultPrevented || (box && !box.classList.contains("gm-sort"))) return;
      if (e.ctrlKey || e.metaKey || e.altKey || e.repeat) return;
      const n = /^(?:Digit|Numpad)([1-4])$/.exec(e.code);
      if (n) pick(STATES[n[1] - 1]);
      else if (e.key === "ArrowRight") pass();
      else if (e.key === "ArrowLeft") back();
      else return;
      e.preventDefault();
    };
    useEffect(() => {
      const onKey = (e) => keys.current(e);
      window.addEventListener("keydown", onKey);
      return () => window.removeEventListener("keydown", onKey);
    }, []);
    return (
      <Sheet open onClose={onClose} size="side" on="paper" title="Classer" meta={done[0] ? done[0].text : "Un jeu à la fois"} className="is-full gm-sheet gm-sort"
        footer={(
          <>
            {card ? <Answers card={card} ask={hint ? hint.ask : ASK} full={hint && hint.status} onPick={pick} /> : null}
            <div className="gm-steps">
              <Btn kind="bare" size="sm" icon="undo" aria-disabled={!done.length} onClick={back}>Revenir</Btn>
              {card ? <Btn kind="bare" size="sm" iconEnd="chevron_right" onClick={pass}>Passer</Btn> : <Btn ref={close} size="sm" onClick={onClose}>Fermer</Btn>}
            </div>
          </>
        )}>
        <div aria-live="polite">
          {card ? (
            <div key={item.id} className="gm-ask">
              <Cover src={card.t.cover_url} width={220} />
              <h3 className="u-h2">{V.tidyName(card.t.name)}</h3>
              <Lines items={V.gameFacts(card, today)} />
            </div>
          ) : (
            <Empty title="Tous tes jeux sont passés en revue">Ceux que tu as passés reviendront la prochaine fois.</Empty>
          )}
        </div>
      </Sheet>
    );
  }

  // ── Ajouter un jeu ────────────────────────────────────────────────────
  // Steam alimente la bibliothèque tout seul : ceci couvre les consoles et les
  // jeux pas encore sortis. Un résultat déjà présent le dit, et s'ouvre.
  function GmAddGame({ games, query, onOpen, onClose }) {
    const [q, setQ] = useState(query);
    const [found, setFound] = useState(null);
    const [busy, setBusy] = useState(false);
    const [adding, setAdding] = useState(null);
    const submit = useRef(null);
    const move = useRefocus();
    const run = async (e) => {
      if (e) e.preventDefault();
      if (q.trim().length < 2 || busy) return;
      setBusy(true);
      try {
        setFound({ rows: await gmSearchIgdb("q", q.trim()) });
        move(() => submit.current);   // « Réessayer » s'en va avec la panne
        track("games_search", {});
      } catch (ex) {
        setFound({ failed: true });
        track("error_shown", { context: "games_search", message: ex.message });
      } finally { setBusy(false); }
    };
    useEffect(() => { if (query) run(); }, []);
    // Un seul ajout à la fois : un double appui créerait deux licences. Le verrou
    // est à part de `adding`, qui n'est à jour qu'au rendu suivant. Un ajout se
    // défait en entier (la licence qu'il a fait suivre ne l'est plus).
    const lock = useRef(false);
    const undos = useRef(new Map());
    const add = async (g) => {
      if (lock.current) return;
      lock.current = true;
      setAdding(g.id);
      const before = undos.current.get(g.id);
      undos.current.set(g.id, await games.addConsoleGame(g, before && before.followed));
      lock.current = false;
      setAdding(null);
    };
    const mine = new Map(games.library.map((c) => [c.t.igdb_id, c]));
    return (
      <Sheet open onClose={onClose} on="paper" title="Ajouter un jeu" className="gm-sheet gm-add">
        <form className="u-bar" onSubmit={run} role="search">
          <Search value={q} onChange={setQ} placeholder="Titre du jeu" label="Titre du jeu à ajouter" data-autofocus />
          <Btn ref={submit} type="submit" kind="solid" busy={busy} disabled={q.trim().length < 2}>Chercher</Btn>
        </form>
        {busy && !found ? <Skeleton rows={4} /> : null}
        {!found && !busy ? <p className="u-note">Pour un jeu de console, ou un jeu qui n'est pas encore sorti. Il rejoint tes envies. Sa licence est suivie si elle est nouvelle, ou si le jeu est encore à{"\u00a0"}venir.</p> : null}
        {found && found.failed ? <Empty title="La recherche n'a pas répondu" action={<Btn icon="refresh" busy={busy} onClick={() => run()}>Réessayer</Btn>} /> : null}
        {found && found.rows && !found.rows.length ? <Empty title="Aucun jeu à ce titre">Essaie le titre d'origine, ou un seul mot.</Empty> : null}
        {found && found.rows && found.rows.length ? (
          <List>
            {found.rows.map((g) => {
              const card = mine.get(g.id), state = card ? V.statusOf(card) : null, undo = undos.current.get(g.id);
              return (
                <Row key={g.id} lead={<Cover src={g.cover_url} width={44} />} title={V.tidyName(g.name, 20)}
                  meta={[V.formatRelease(g.first_release_date, g.release_precision) || "Date inconnue", g.collection_name !== g.name ? g.collection_name : null].filter(Boolean).join(", ")}
                  onClick={card ? () => onOpen(card.t.id) : undefined} trail={card && state !== "wishlist" && !games.unread.progress ? V.STATUS_LABELS[state] : null}
                  actions={!card || state === "wishlist" ? (
                    // Le même bouton avant et après l'ajout : le clavier y garde sa place.
                    <WishBtn size="sm" card={card || { t: g }} games={games} busy={adding === g.id} disabled={!!adding && adding !== g.id}
                      {...(!card ? { onClick: () => add(g) } : undo ? { onClick: undo } : {})} />
                  ) : null} />
              );
            })}
          </List>
        ) : null}
      </Sheet>
    );
  }

  // ── L'onglet ──────────────────────────────────────────────────────────
  function PanelGaming({ data }) {
    const D = window.GAMING_PERSO_DATA || (window.GAMING_PERSO_DATA = {});
    const raw = D._raw || {};
    // Les sorties se comptent dans le jour du lecteur, comme sur le Brief ; le temps
    // joué, dans le jour UTC qui date les relevés Steam.
    const today = window.cockpitDataLoader.localDayIso(Date.now()), measured = new Date().toISOString().slice(0, 10);
    const games = useGames(D, today);
    // « Classer » ou « Ajouter », et par-dessus la fiche d'un jeu. La fiche est
    // retenue par identifiant : les cartes sont refaites à chaque écriture, un
    // objet gardé serait périmé dès le premier état posé.
    const [tool, setTool] = useState(null);
    const [opened, setOpened] = useState(null);
    const move = useRefocus();
    const games_ = () => [...document.querySelectorAll(".gm-shelf .gm-game")];
    const open = (id, soon) => setOpened({ id, soon, rank: games_().findIndex((b) => b.querySelector(`[data-game="${id}"]`)) });
    // Le clavier revient de lui-même là d'où la fiche s'est ouverte. Si la ligne ou
    // la jaquette a été redessinée entre-temps, on l'y ramène.
    const shut = () => {
      const { id, soon, rank } = opened, zone = soon ? ".gm-now" : ".gm-shelf";
      const seek = (sel) => document.querySelector(`${zone} ${sel}`);
      // Parti du lot affiché : la jaquette qui a pris sa place.
      const heir = () => { const all = soon || rank < 0 ? [] : games_(); return all[Math.min(rank, all.length - 1)]; };
      move(() => { const at = seek(`[data-game="${id}"]`); return at ? at.closest("button") : seek(".gm-gone button") || heir() || seek("button"); });
      setOpened(null);
    };
    const card = opened ? games.cardOf(opened.id) : null;
    // Steam en panne : la coque l'écrit déjà sous le titre (UI.Head).
    const alarms = window.santeView ? window.santeView.bannerModel(data && data.pipeline_health, "gaming", Date.now()).hits : [];
    const stopSaid = alarms.some((r) => r.pipeline_id === "steam_sync");

    // Une fois par montage : le dénominateur de games_status_set. Sans lui, « aucun
    // état posé » ne dit pas si l'onglet a été ouvert (docs/telemetry.md).
    useEffect(() => { track("games_library_shown", { count: games.library.length }); }, []);

    return (
      <>
        <Page className="is-split gm">
          <Band className="gm-now">
            <Head title="Mes jeux" meta={games.unread.steam ? null : V.playHeadline(raw.snapshot, raw.stats, measured, stopSaid)} />
            <PlayTime D={D} games={games} today={measured} onOpen={open} />
            <Upcoming games={games} today={today} onOpen={open} />
          </Band>
          <Band on="paper" className="gm-shelf">
            <Library games={games} snapshot={raw.snapshot} today={today} onOpen={open} onSort={() => setTool({ kind: "sort" })} onAdd={(query) => setTool({ kind: "add", query })} />
          </Band>
        </Page>
        {tool && tool.kind === "sort" ? <SortSheet games={games} today={today} onClose={() => setTool(null)} /> : null}
        {tool && tool.kind === "add" ? <GmAddGame games={games} query={tool.query} onOpen={open} onClose={() => setTool(null)} /> : null}
        {card ? <GameSheet key={card.t.id} card={card} soon={opened.soon} games={games} achievements={raw.achievements || []} today={today} onClose={shut} /> : null}
      </>
    );
  }

  window.PanelGaming = PanelGaming;
})();
