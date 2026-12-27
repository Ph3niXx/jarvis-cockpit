// cockpit/panel-ideas.jsx
// Carnet d'idées : je note vite, et je retrouve.
//
// À gauche, la bande vierge où l'on écrit, puis les idées ; à droite, la fiche
// de l'idée choisie (une fenêtre quand la place manque), où l'on change d'étape
// et où l'on écrit ses notes. Deux façons de ranger : par étape (P) ou par date
// (G). Par étape, les idées passent en colonnes sur grand écran quand la liste
// ne tient plus d'un coup d'œil.
//
// Une écriture réussie met window.IDEAS_DATA à jour, vide le cache du chargeur
// et redessine l'onglet s'il est à l'écran. Une écriture ratée ne change rien,
// le dit, et garde le texte.
(function () {
  const { useState, useReducer, useEffect, useLayoutEffect, useMemo, useRef } = React;
  const {
    cx, fmt, toast, track, useKeys, useMedia, useRoom, useStored, useKept,
    Split, Sheet, Head, Section, Strips, Strip, List, Row, Facts, Seg, Chips, Chip, Search, Btn, Rest, Ext, Notice, Empty,
  } = window.UI;

  const FEW = 6;          // jusque-là tout se voit d'un coup : ni recherche, ni colonnes
  const FIRST = 5;        // idées montrées d'emblée par étape, dans une liste
  const BATCH = 40;       // lignes affichées par paquet
  const LABELS = 6;       // libellés proposés d'emblée, les plus utilisés
  const TITLE_LONG = 110; // au-delà, une note dictée se coupe en titre et description
  const PAUSE = 500;      // ms sans flèche avant d'écrire l'étape choisie au clavier

  // ── Lire ──────────────────────────────────────────────────────────────
  const READY = "ready_to_promote";
  const nav = () => window.cockpitNav;
  const read = (key) => { try { return localStorage.getItem(key); } catch { return null; } };
  const write = (key, value) => { try { localStorage.setItem(key, value); } catch {} };
  const parsed = (key, none) => { try { return JSON.parse(read(key)) || none; } catch { return none; } };

  // Ce qu'on tape survit à tout : au remontage de l'onglet après un chargement
  // (le curseur aussi, s'il y était) et à la fermeture de l'application.
  const DRAFT_KEY = "idea.draft";
  const kept = { text: read(DRAFT_KEY) || "", focusAt: -1e6 };
  const keep = (text) => { kept.text = text; write(DRAFT_KEY, text); };

  // Les notes tapées dans une fiche et pas encore en base : { id: { text, from } },
  // `from` étant le texte d'où elles partent (absent d'un ancien brouillon).
  const NOTES_KEY = "idea.notes";
  const notes = parsed(NOTES_KEY, {});
  Object.keys(notes).forEach((id) => { if (typeof notes[id] === "string") notes[id] = { text: notes[id] }; });
  const holdNotes = (id, text, from) => { if (text === null) delete notes[id]; else notes[id] = { text, from }; write(NOTES_KEY, JSON.stringify(notes)); };
  // Le brouillon d'une idée face à sa base : `moved` si celle-ci a changé depuis.
  const heldNotes = (idea) => (notes[idea.id] ? window.UI.drafts.follow(notes[idea.id], idea.notes) : null);

  // L'idée à ouvrir en arrivant, demandée par un autre écran.
  const OPEN_KEY = "ideas-open-entry";
  function arrival() {
    const id = read(OPEN_KEY);
    try { localStorage.removeItem(OPEN_KEY); } catch {}
    return id;
  }

  // Deux-points et guillemets ne restent pas seuls au bord d'une ligne.
  const typo = (s) => fmt.typo(s);

  // Le curseur au bout du texte, prêt à continuer.
  const toEnd = (el) => { el.focus(); el.setSelectionRange(el.value.length, el.value.length); };

  // Coupé au mot, jamais au milieu.
  function brief(text, max) {
    if (text.length <= max) return text;
    const at = text.lastIndexOf(" ", max);
    return text.slice(0, at > max / 4 ? at : max).replace(/[\s,;:]+$/, "") + "…";
  }

  // « Lance un LoRA #jarvis » : le titre et ses libellés, comme dans la palette
  // (nav.js). Une longue dictée donne en plus une description : la première
  // phrase fait le titre, et rien n'est coupé.
  function readNote(text) {
    const parse = nav().ideaFromText;
    const lines = String(text || "").split(/\n+/).map((l) => parse(l).title).filter(Boolean);
    const { labels } = parse(text);
    let title = lines.shift() || "", body = lines.join("\n");
    if (title.length > TITLE_LONG) {
      const all = title;
      const stop = /[.!?:;…](?=\s)/.exec(all);
      if (stop && stop.index > 12 && stop.index < TITLE_LONG) {
        title = all.slice(0, stop.index + (/[!?…]/.test(stop[0]) ? 1 : 0)).trim();
        body = [all.slice(stop.index + 1).trim(), body].filter(Boolean).join("\n");
      } else {
        title = brief(all, 80);
        body = [all, body].filter(Boolean).join("\n");
      }
    }
    return { title, body, labels };
  }

  // Où l'idée se range. « promoted » (ancienne promotion) va avec les prêtes, un
  // statut inconnu avec les parquées ; status_db garde celui de la base, que la
  // télémétrie rapporte. `target` : l'étape visée pendant l'écriture. « other »,
  // secteur par défaut de la base, a pu être recopié en libellé : on l'écarte.
  function seat(idea, stages, target) {
    const status = target || idea.status;
    const known = stages.some((s) => s.id === status);
    return {
      ...idea, labels: idea.labels.filter((l) => l !== "other"),
      status: known ? status : status === "promoted" ? READY : "parked", status_db: idea.status,
    };
  }
  const byRecent = (a, b) => String(b.updated_iso || "").localeCompare(String(a.updated_iso || ""));

  // « il y a 5 h », « il y a 12 j », « il y a 8 mois », « il y a 2 ans ».
  function age(iso) {
    const days = (Date.now() - Date.parse(iso)) / 864e5;
    if (!(days >= 45)) return fmt.ago(iso);
    return "il y a " + fmt.tie(days < 365 ? fmt.plural(Math.round(days / 30.4), "mois", "mois") : fmt.plural(Math.floor(days / 365), "an"));
  }
  // « aujourd'hui », « hier », « le 27 avril ».
  function when(iso) {
    const d = new Date(iso || NaN), now = new Date();
    if (isNaN(d)) return null;
    const eve = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
    if (d.toDateString() === now.toDateString()) return "aujourd'hui";
    if (d.toDateString() === eve.toDateString()) return "hier";
    return "le " + fmt.date(d);
  }
  const touched = (i) => !!i.updated_iso && new Date(i.updated_iso).toDateString() !== new Date(i.created_iso).toDateString();

  // La ligne sous le titre : combien, et ce qui compte dans le tas. Les prêtes
  // attendent une décision, les parquées n'attendent plus rien.
  function news(ideas) {
    const n = ideas.length;
    if (!n) return "Rien de noté pour l'instant";
    const count = (status) => ideas.filter((i) => i.status === status).length;
    const ready = count(READY), parked = count("parked");
    const last = [...ideas].sort(byRecent)[0], day = when(last.updated_iso);
    const lately = day ? `${touched(last) ? "retouchée" : "notée"} ${day}` : "";
    if (n === 1) return parked ? "1 idée, parquée" : ["1 idée" + (ready ? " prête" : ""), lately].filter(Boolean).join(", ");
    const some = (many, word) => many && `${many} ${word}${many > 1 ? "s" : ""}`;
    const parts = [some(ready, "prête"), some(parked, "parquée")].filter(Boolean);
    if (ready === n || parked === n) return `${n} idées, toutes ${ready ? "prêtes" : "parquées"}`;
    if (parts.length) return `${n} idées, dont ${parts.join(" et ")}`;
    return `${n} idées${lately ? ", la dernière " + lately : ""}`;
  }

  const groupName = (stage, n) => (n > 1 && !/^En /.test(stage.label) ? stage.label + "s" : stage.label);
  const shortName = (stage) => stage.label.replace(/^En (.)/, (_, c) => c.toUpperCase());
  // Le début du texte, coupé par le CSS selon la place ; à défaut, les libellés,
  // ou d'où vient l'idée.
  const excerpt = (i) => (i.body || i.notes).replace(/\s+/g, " ").trim().slice(0, 400) || i.labels.join(", ") || (i.signals.length ? "Repéré dans les signaux" : "");

  // Un signal, dans les mots de l'onglet Signaux et par le même calcul.
  const TREND = { new: "Nouveau", up: "En hausse", steady: "Stable", down: "En baisse", rare: "Rare" };
  const signals = () => window.signalsView.readSignals(window.SIGNALS_DATA || {}, { health: (window.COCKPIT_DATA || {}).pipeline_health });
  function signalNews(name) {
    const lens = signals(), t = lens.terms.find((x) => x.name === name);
    if (t && lens.stale) return "Relevé des signaux arrêté";
    return t ? `${TREND[t.trend]}, ${fmt.tie(fmt.plural(t.now, "mention"))} ${fmt.tie(t.over)}` : "Pas cité depuis trois mois";
  }

  // Les deux premiers termes nouveaux ou en hausse qu'aucune idée n'aborde. Notée,
  // une piste reste reliée à son signal : pas de phrase toute faite à effacer.
  function leadsFrom(ideas, dismissed) {
    const titles = new Set(ideas.map((i) => i.title.toLowerCase())), lens = signals();
    return (lens.stale ? [] : lens.rising)
      .map((s) => ({
        key: `sig:${s.name}`, source: "signal", name: s.name, title: s.name, labels: [], signals: [s.name],
      }))
      .filter((s) => !dismissed.includes(s.key) && !titles.has(s.name.toLowerCase()) && !titles.has(`signal ${s.name}`.toLowerCase())
        && !ideas.some((i) => i.signals.includes(s.name)))
      .slice(0, 2);
  }

  // ── Écrire ────────────────────────────────────────────────────────────
  const loader = () => window.cockpitDataLoader || {};
  const sleep = (ms) => new Promise((done) => setTimeout(done, ms));
  const why = () => (navigator.onLine === false ? "Hors connexion" : "La base n'a pas répondu");

  // L'onglet à l'écran, vide s'il n'y est pas : une base lente répond parfois
  // après qu'on l'a quitté, ou remonté. Il y pose redraw, put, focus, blame et
  // shown (l'idée dont on voit la fiche).
  const onScreen = {};
  const redraw = () => { if (onScreen.redraw) onScreen.redraw(); };
  // L'idée est notée : la bande se vide, à l'écran ou pour la prochaine fois.
  const emptied = (text) => { if (kept.text === text) (onScreen.put || keep)(""); };

  function afterWrite(raw, ideas) {
    const D = window.IDEAS_DATA;
    if (!D) return;
    Object.assign(D, { _raw: raw, ideas });
    loader().invalidateCache("ideas");
    redraw();
  }
  async function patchIdea(id, fields) {
    const patch = { ...fields, updated_at: new Date().toISOString() };
    await window.sb.write("PATCH", `business_ideas?id=eq.${encodeURIComponent(id)}&select=id`, patch);
    const D = window.IDEAS_DATA, raw = D._raw.map((row) => (row.id === id ? { ...row, ...patch } : row));
    afterWrite(raw, D.ideas.map((i) => (i.id === id ? loader().ideaFromRow(raw.find((row) => row.id === id)) : i)));
  }
  function addRow(row) {
    const D = window.IDEAS_DATA || {}, idea = loader().ideaFromRow(row);
    afterWrite([row, ...(Array.isArray(D._raw) ? D._raw : [])], [idea, ...(D.ideas || [])]);
    return idea;
  }
  async function createIdea({ title, body = "", notes: more = "", labels = [], signals: linked = [] }) {
    const nowIso = new Date().toISOString();
    const payload = { title, description: body, status: "seed", sector: "other", labels, related_trends: linked, created_at: nowIso, updated_at: nowIso };
    if (more) payload.notes = more;
    const [row] = await window.sb.write("POST", "business_ideas", payload);
    if (!row || !row.id) throw new Error("aucune ligne rendue");
    return addRow(row);
  }

  // Les écritures d'une même idée passent l'une après l'autre.
  const lanes = {};
  const inTurn = (id, job) => (lanes[id] = (lanes[id] || Promise.resolve()).catch(() => {}).then(job));
  // L'idée telle qu'on la voit : son étape visée, même si elle n'est pas écrite.
  const aims = {};         // { id: { to, typed, at } }
  function ideaNow(id) {
    const D = window.IDEAS_DATA || {}, idea = (D.ideas || []).find((i) => i.id === id);
    return idea ? seat(idea, D.stages || [], aims[id] && aims[id].to) : null;
  }
  // Un échec se lit où l'on vient de toucher, dans la fiche si on la voit encore ;
  // sinon dans un message, qui nomme l'idée et permet de réessayer.
  function fail(id, where, said, retry) {
    if (onScreen.shown === id) { onScreen.blame({ id, where, text: typo(`${why()} : ${said("l'idée")}.`) }); return; }
    const idea = ideaNow(id);
    toast(typo(`${why()} : ${said(idea ? `« ${brief(idea.title, 40)} »` : "l'idée")}.`), { kind: "error", duration: 8000, action: { label: "Réessayer", onClick: retry } });
  }

  // L'étape quittée en parquant, pour y revenir même des mois après. La base ne
  // retient que « parquée », l'appareil garde le reste : { id: étape }.
  const PARKED_KEY = "idea.parkedFrom";
  const parkedFrom = { ...parsed(PARKED_KEY, {}) };
  const holdStage = (id, stage) => { if (stage) parkedFrom[id] = stage; else delete parkedFrom[id]; write(PARKED_KEY, JSON.stringify(parkedFrom)); };

  // Changer d'étape. Celle qu'on demande se voit tout de suite et, pendant une
  // écriture, la dernière demandée est écrite à la suite. Aux flèches du clavier
  // (`typed`), on attend qu'elles s'arrêtent : traverser n'est pas s'arrêter.
  // Rend vrai si l'étape demandée est en base.
  function handleMoveStatus(id, nextStatus, { where = "lever", typed = false } = {}) {
    const now = ideaNow(id);
    if (!now || now.status === nextStatus) return Promise.resolve(false);
    if (nextStatus === "parked") holdStage(id, aims[id] ? aims[id].to : now.status_db);
    aims[id] = { to: nextStatus, typed, at: performance.now() };
    if (onScreen.blame) onScreen.blame(null);
    redraw();
    return inTurn(id, async () => {
      const wait = () => (aims[id] && aims[id].typed ? aims[id].at + PAUSE - performance.now() : 0);
      while (wait() > 0) await sleep(wait());
      const aim = aims[id], from = (ideaNow(id) || {}).status_db;
      if (aim && aim.to !== from) {
        try {
          await patchIdea(id, { status: aim.to });
          track("idea_moved", { id, from_status: from, to_status: aim.to });
          if (aim.to !== "parked" && aims[id] === aim) holdStage(id, null);
        } catch (e) {
          console.error(e);
          const kept = aim.to === "parked" ? "n'est pas parquée" : from === "parked" ? "reste parquée" : "reste à son étape";
          if (aims[id] === aim) fail(id, where, (it) => `${it} ${kept}`, () => handleMoveStatus(id, aim.to));
        }
      }
      if (aims[id] === aim) { delete aims[id]; redraw(); }
      return (ideaNow(id) || {}).status_db === nextStatus;
    });
  }
  // Une idée parquée reprend à l'étape qu'elle avait, au début si l'appareil ne la
  // connaît pas.
  const handleResume = (id) => handleMoveStatus(id, parkedFrom[id] || "seed", { where: "foot" });

  // Enregistre les notes tapées dans la fiche. Rend faux en cas d'échec, null s'il
  // n'y avait rien à écrire. Ce qu'on tape pendant ce temps attend son tour, et un
  // même texte ne part pas deux fois (quitter le champ, puis la fiche). Quand la base
  // a changé depuis, rien ne part seul : il faut l'avoir demandé (`asked`).
  const sending = {};      // { id: texte en route }
  function saveNotes(id, asked) {
    const text = notes[id] && notes[id].text;
    if (text === undefined || sending[id] === text) return Promise.resolve(null);
    sending[id] = text;
    return inTurn(id, async () => {
      const idea = ideaNow(id);
      try {
        if (!idea || !notes[id] || (heldNotes(idea).moved && !asked)) return null;
        if (onScreen.blame) onScreen.blame((was) => (was && was.where === "notes" ? null : was));
        if (text.trim() !== idea.notes.trim()) {
          await patchIdea(id, { notes: text.trim() });
          track("idea_edited", { id });
        }
        // Ce qu'on a tapé pendant l'envoi part maintenant de ce texte-ci.
        if (notes[id]) { if (notes[id].text === text) holdNotes(id, null); else holdNotes(id, notes[id].text, text.trim()); }
        return true;
      } catch (e) {
        console.error(e);
        fail(id, "notes", () => "tes notes ne sont pas enregistrées", () => saveNotes(id, asked));
        return false;
      } finally {
        delete sending[id];
        redraw();
      }
    });
  }

  // Les pistes écartées, par leur clé.
  const ASIDE_KEY = "idea.suggestDismissed";
  let aside = [].concat(parsed(ASIDE_KEY, []));
  const setAside = (keys) => { aside = keys; write(ASIDE_KEY, JSON.stringify(keys)); redraw(); };

  // ── La bande vierge ───────────────────────────────────────────────────
  // Entrée note ; Maj+Entrée va à la ligne. Dès qu'on écrit, les libellés déjà
  // utilisés se posent d'un toucher ; un #libellé commencé ne garde que ceux
  // qu'il annonce.
  function Capture({ known, onNoted, onDetail }) {
    const [text, setText] = useState(kept.text);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState(null);
    const [done, setDone] = useState("");       // le titre qu'on vient de noter
    const field = useRef(null), gone = useRef(false);
    const put = (value) => { keep(value); setText(value); setError(null); };
    const focus = () => toEnd(field.current);

    useLayoutEffect(() => {
      const el = field.current;
      gone.current = false;
      Object.assign(onScreen, { put, focus });
      if (performance.now() - kept.focusAt < 1500) focus();
      return () => {
        gone.current = true;
        delete onScreen.put;
        delete onScreen.focus;
        if (document.activeElement === el) kept.focusAt = performance.now();
      };
    }, []);

    const note = readNote(text);
    const submit = async () => {
      if (busy) return;
      if (!note.title) {
        if (note.labels.length) setError("Ajoute quelques mots avant les libellés.");
        focus();
        return;
      }
      setBusy(true);
      setError(null);
      try {
        const made = await createIdea(note);
        track("idea_captured", { id: made.id, labels: note.labels.length });
        emptied(text);
        setDone(note.title);
        onNoted(made);
      } catch (e) {
        console.error(e);
        const said = typo(`${why()} : l'idée n'est pas notée. Ton texte est gardé.`);
        if (gone.current) toast(said, { kind: "error" }); else setError(said);
      } finally {
        setBusy(false);
      }
    };

    const begun = /(?:^|\s)#([a-zA-ZÀ-ÿ0-9_-]*)$/.exec(text);
    const offers = known.filter((l) => !note.labels.includes(l) && (!begun || l.startsWith(nav().normalizeIdeaLabel(begun[1])))).slice(0, 5);
    const pick = (label) => {
      put(`${(begun ? text.slice(0, -1 - begun[1].length) : text).trimEnd()} #${label} `.trimStart());
      if (document.activeElement !== document.body) focus();
    };
    return (
      <form className="idea-note on-paper" onSubmit={(e) => { e.preventDefault(); submit(); }}>
        <textarea ref={field} className="idea-note-text" rows={1} value={text} readOnly={busy} aria-label="Nouvelle idée"
          placeholder={done ? "Idée notée. Une autre ?" : "Une idée, un #libellé"} enterKeyHint="done"
          onChange={(e) => { setDone(""); put(e.target.value); }} onBlur={() => setDone("")}
          onKeyDown={(e) => {
            if (e.nativeEvent.isComposing) return;
            if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); submit(); }
            else if (e.key === "Escape") e.target.blur();
          }} />
        {/* Ces boutons ne prennent pas le curseur : le clavier du téléphone reste
            ouvert pour l'idée suivante. */}
        <Btn type="submit" kind="solid" busy={busy} onMouseDown={(e) => e.preventDefault()}>Noter</Btn>
        {error ? <Notice tone="bad" title={error} className="idea-note-line" /> : null}
        {text.trim() ? (
          <div className="idea-note-line idea-note-foot" onMouseDown={(e) => e.preventDefault()}>
            {offers.length ? (
              <Chips label="Ajouter un libellé">
                {offers.map((l) => <Chip key={l} icon="plus" aria-pressed={undefined} onClick={() => pick(l)}>{l}</Chip>)}
              </Chips>
            ) : null}
            <Btn size="sm" kind="bare" icon="edit" onClick={() => onDetail(note)}>Détailler</Btn>
          </div>
        ) : null}
        {note.body ? <p className="u-note idea-note-line">{typo(`Titre : « ${note.title} ». Le reste ira dans la description.`)}</p> : null}
        <p className="u-sr" role="status">{done ? `Idée notée : ${done}` : ""}</p>
      </form>
    );
  }

  // ── La fiche ──────────────────────────────────────────────────────────
  // Texte tapé à la main : les retours à la ligne comptent (en CSS), une
  // adresse devient un lien dit par son site.
  const LINK = /(https?:\/\/[^\s<>"]*[^\s<>".,;:!?)\]])/;
  function Site({ url }) {
    const name = url.replace(/^https?:\/\/(www\.)?/, "").replace(/\/$/, "");
    return <Ext href={url}>{name.length > 44 ? name.slice(0, 43) + "…" : name}</Ext>;
  }
  function Words({ text }) {
    return text.trim().split(/\n{2,}/).map((p, i) => <p key={i}>{p.split(LINK).map((bit, j) => (j % 2 ? <Site key={j} url={bit} /> : typo(bit)))}</p>);
  }

  // Les notes s'écrivent sur place. Elles partent en base quand on quitte le
  // champ, la fiche ou l'application, avec Ctrl+Entrée ou « Enregistrer ».
  function Notes({ idea, problem, onTouch }) {
    const { id } = idea;
    const [, draw] = useReducer((n) => n + 1, 0);
    const [state, setState] = useState("");      // "", "busy" ou "done"
    const field = useRef(null);
    const held = heldNotes(idea), text = held ? held.text : idea.notes;
    const links = [...new Set(text.split(LINK).filter((_, i) => i % 2))];
    const save = async (asked) => {
      if (!(id in notes) || (held && held.moved && !asked)) return;
      setState("busy");
      setState(await saveNotes(id, asked) === false ? "" : "done");
    };
    useEffect(() => {
      const onHide = () => { if (document.visibilityState === "hidden") saveNotes(id); };
      document.addEventListener("visibilitychange", onHide);
      return () => { document.removeEventListener("visibilitychange", onHide); saveNotes(id); };
    }, []);
    // Le blanc sous les notes fait partie de la page : y cliquer, c'est continuer.
    return (
      <section className="idea-notes" onMouseDown={(e) => { if (e.target === e.currentTarget) { e.preventDefault(); toEnd(field.current); } }}>
        <div className="idea-notes-head">
          <h3 className="u-h3"><label htmlFor="idea-notes">Notes</label></h3>
          {id in notes ? <Btn size="sm" kind="bare" busy={state === "busy"} title="Ctrl+Entrée" onClick={() => save(true)}>Enregistrer</Btn>
            : state === "done" ? <Btn size="sm" kind="bare" aria-disabled="true">Enregistrées</Btn> : null}
          <span className="u-sr" role="status">{state === "done" && !(id in notes) ? "Notes enregistrées" : ""}</span>
        </div>
        <textarea ref={field} id="idea-notes" className="u-area" value={text} placeholder="Sources, remarques, suites" onFocus={onTouch} onBlur={() => save()}
          onChange={(e) => { holdNotes(id, e.target.value === idea.notes ? null : e.target.value, held ? held.from : idea.notes); setState(""); draw(); }}
          onKeyDown={(e) => {
            if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) { e.preventDefault(); save(true); }
            else if (e.key === "Escape" && !e.target.closest("dialog")) e.target.blur();   // dans une fenêtre, il la ferme
          }} />
        {/* Appuyer sur un lien ne quitte pas le champ : il se resserrerait, et le
            lien fuirait sous le doigt. */}
        {links.length ? <p className="u-prose idea-links" onMouseDown={(e) => e.preventDefault()}>{links.map((url) => <Site key={url} url={url} />)}</p> : null}
        {held && held.moved ? <Notice title={held.moved} actions={<Btn size="sm" onClick={() => { holdNotes(id, null); draw(); }}>Reprendre le texte enregistré</Btn>} /> : null}
        {problem ? <Notice tone="bad" title={problem} actions={<Btn size="sm" icon="refresh" onClick={() => save(true)}>Réessayer</Btn>} /> : null}
      </section>
    );
  }

  function Fiche({ idea, stages, shared, problem = {}, onStage, onTouch, onLabel, onSignal }) {
    const stage = stages.find((s) => s.id === idea.status) || {};
    const parked = idea.status === "parked";
    const noted = when(idea.created_iso);
    const scores = [["Impact", idea.impact], ["Effort", idea.effort]].filter(([, v]) => v > 0);
    const typed = useRef(false);     // l'étape change aux flèches, ou d'un toucher
    const box = useRef(null);
    useLayoutEffect(() => {
      onScreen.shown = idea.id;
      return () => { if (onScreen.shown === idea.id) delete onScreen.shown; };
    }, []);
    // Un échec ne reste pas caché sous le pied.
    useEffect(() => {
      const bad = box.current.querySelector('[role="alert"]');
      if (bad) bad.scrollIntoView({ block: "nearest" });
    }, [problem.lever, problem.notes]);
    return (
      <div className="idea-fiche" ref={box}>
        <header>
          <h2 className="u-h2 idea-title">{fmt.apos(typo(idea.title))}</h2>
          <p className="u-note">{noted ? `Notée ${noted}` : "Date inconnue"}{touched(idea) ? `, retouchée ${when(idea.updated_iso)}` : ""}</p>
        </header>
        <div className="idea-step" onKeyDownCapture={() => { typed.current = true; }} onPointerDownCapture={() => { typed.current = false; }}>
          <Seg className="idea-lever" label="Étape" value={idea.status} onChange={(to) => onStage(to, typed.current)}
            options={stages.filter((s) => s.id !== "parked").map((s) => ({ value: s.id, label: shortName(s) }))} />
          <p className="u-note" role="status">{parked ? `Parquée. ${stage.sub}` : stage.sub}</p>
          {problem.lever ? <Notice tone="bad" title={problem.lever} /> : null}
        </div>
        {scores.length ? <Facts items={scores.map(([label, v]) => ({ key: label, label, value: `${v} sur 5` }))} /> : null}
        {idea.body ? <div className="u-prose idea-words"><Words text={idea.body} /></div> : null}
        {idea.labels.length ? (
          <Chips label="Libellés">
            {idea.labels.map((l) => <Chip key={l} count={shared[l] > 1 ? shared[l] : null} aria-pressed={undefined} title={`Voir les idées « ${l} »`} onClick={() => onLabel(l)}>{l}</Chip>)}
          </Chips>
        ) : null}
        {idea.signals.length ? (
          <section>
            <h3 className="u-h3">{idea.signals.length > 1 ? "Signaux liés" : "Signal lié"}</h3>
            <List>{idea.signals.map((name) => <Row key={name} title={name} meta={signalNews(name)} onClick={() => onSignal(name)} />)}</List>
          </section>
        ) : null}
        <Notes idea={idea} problem={problem.notes} onTouch={onTouch} />
      </div>
    );
  }

  // Une liste longue s'affiche par paquets. L'idée ouverte en fait toujours
  // partie, et une dernière ligne ne se cache pas derrière un bouton.
  function Pile({ ideas, first, openId, label, strip }) {
    const [more, setMore] = useKept("ideas.pile." + label, 0);
    const n = Math.max(first + more, 1 + ideas.findIndex((i) => i.id === openId));
    const rest = ideas.length - n;
    return (
      <>
        <Strips label={label}>{ideas.slice(0, rest === 1 ? ideas.length : n).map(strip)}</Strips>
        {rest > 1 ? <Rest left={rest} by={BATCH} fem onMore={() => setMore(n - first + BATCH)} /> : null}
      </>
    );
  }

  // ── L'onglet ──────────────────────────────────────────────────────────
  function PanelIdeas({ onNavigate }) {
    const D = window.IDEAS_DATA || {};
    const stages = D.stages || [];
    const room = useRoom();
    const mouse = useMedia("(hover: hover) and (pointer: fine)");
    const [tick, draw] = useReducer((n) => n + 1, 0);
    const [view, setView] = useState(() => (read("idea.view") === "gallery" ? "gallery" : "pipeline"));
    const [filter, setFilter] = useStored("idea.labels", []);
    const [asked] = useState(arrival);
    const [query, setQuery] = useKept("ideas.query", "", !!asked);
    const [openId, setOpenId] = useKept("ideas.open", asked, !!asked);
    const [ticket, setTicket] = useState(null);    // { mode, id, initial, focus, fromField, draftKey }
    const [blame, setBlame] = useState(null);      // { id, where, text } : un échec à dire dans la fiche, ou sous la piste
    const [taking, setTaking] = useState(null);    // la piste qu'on est en train de noter
    const [drag, setDrag] = useState(null);        // { id, from, over }
    const [allLabels, setAllLabels] = useKept("ideas.labels", false);
    useEffect(() => write("idea.view", view), [view]);
    useLayoutEffect(() => {
      Object.assign(onScreen, { redraw: draw, blame: setBlame });
      return () => { delete onScreen.redraw; delete onScreen.blame; };
    }, []);

    const ideas = useMemo(() => (D.ideas || []).map((i) => seat(i, stages, aims[i.id] && aims[i.id].to)).sort(byRecent), [D.ideas, stages, tick]);
    const shared = useMemo(() => {
      const n = {};
      ideas.forEach((i) => i.labels.forEach((l) => { n[l] = (n[l] || 0) + 1; }));
      return n;
    }, [ideas]);
    const labels = useMemo(() => Object.keys(shared).sort((a, b) => shared[b] - shared[a] || a.localeCompare(b)), [shared]);
    const wanted = (Array.isArray(filter) ? filter : []).filter((l) => shared[l]);
    const plenty = labels.length > LABELS + 1;     // pas de bouton pour un seul libellé caché
    const offered = labels.filter((l, n) => !plenty || allLabels || n < LABELS || wanted.includes(l));
    const found = useMemo(() => {
      const words = nav().foldText(query).split(/\s+/).filter(Boolean);
      return ideas.filter((i) => (!wanted.length || i.labels.some((l) => wanted.includes(l)))
        && (!words.length || (() => { const hay = nav().foldText([i.title, i.body, i.notes, ...i.labels, ...i.signals].join(" ")); return words.every((w) => hay.includes(w)); })()));
    }, [ideas, query, wanted.join()]);
    const leads = useMemo(() => leadsFrom(ideas, aside), [ideas, aside]);
    // Le libellé choisi se voit dans sa rangée, même quand il l'est depuis une fiche.
    useEffect(() => {
      const chip = wanted.length ? document.querySelector('.idea-labels > [aria-pressed="true"]') : null;
      if (chip) chip.scrollIntoView({ block: "nearest", inline: "nearest" });
    }, [wanted.join()]);

    // Le nombre d'idées décide de la forme, pas le filtre : la page n'en change
    // pas pendant qu'on cherche.
    const many = ideas.length > FEW, byStage = view === "pipeline", sifted = !!query || !!wanted.length;
    const columns = (list, how = view) => how === "pipeline" && room >= 3 && list.length > FEW && new Set(list.map((i) => i.status)).size > 1;
    const cols = columns(ideas);
    const paned = room >= 2 && !cols;
    // Quand la liste passe en colonnes, la fiche d'à côté ne vient pas se poser
    // dessus en fenêtre.
    const arrange = (how) => { if (paned && columns(ideas, how)) setOpenId(null); setView(how); };
    useKeys({ p: () => arrange("pipeline"), g: () => arrange("gallery") });
    // Peu d'idées : dans l'ordre des étapes, mais sans un titre pour chacune.
    const flat = !byStage || !many;
    // Une liste montre d'abord ce qui attend une décision ; les colonnes suivent
    // la maturation, de gauche à droite.
    const order = cols ? stages : [...stages].sort((a, b) => (b.id === READY) - (a.id === READY));
    const groups = order.map((stage) => ({ stage, ideas: found.filter((i) => i.status === stage.id) })).filter((g) => g.ideas.length);
    const line = byStage ? groups.flatMap((g) => g.ideas) : found;

    // La fiche d'à côté n'est jamais vide. Montrée d'office, elle garde son idée
    // même si la liste change d'ordre sous elle.
    const last = useRef(null);
    const idea = ideas.find((i) => i.id === openId) || (paned && (line.find((i) => i.id === last.current) || line[0])) || null;
    useEffect(() => { if (paned && idea) last.current = idea.id; });

    const seeAll = () => { setQuery(""); setFilter([]); };
    // Une idée qu'on vient de noter se voit dans la liste, et à côté dans sa
    // fiche ; jamais dans une fenêtre, qui prendrait la frappe suivante.
    const showNew = (made) => {
      if (query || (wanted.length && !made.labels.some((l) => wanted.includes(l)))) seeAll();
      const beside = room >= 2 && !columns([...ideas.filter((i) => i.id !== made.id), made]);
      if (beside || paned) setOpenId(beside ? made.id : null);
      return beside;
    };
    // Notée depuis une fenêtre ou une piste : quand la fiche ne le montre pas, un
    // message le dit.
    const sayNew = (made) => { if (!showNew(made)) toast("Idée notée", { action: { label: "Voir", onClick: () => live.current.show(made.id) } }); };

    // ── Gestes ──
    // Parquer se défait d'un geste, au même endroit, donc sans question avant. Une
    // fois l'idée parquée, sa fenêtre se ferme, sauf si l'on y écrit, et un message
    // prend le relais. Jamais avant une demi-seconde : le second appui d'un double
    // toucher tomberait sur ce qui est derrière.
    const handleArchive = async (target) => {
      if (paned) setOpenId(target.id);
      const [done] = await Promise.all([handleMoveStatus(target.id, "parked", { where: "foot" }), sleep(500)]);
      if (!done || (onScreen.shown === target.id && !live.current.leave(target.id))) return;
      toast(typo(`Idée parquée : ${brief(target.title, 44)}`), { duration: 6000, action: { label: "Annuler", onClick: () => handleResume(target.id) } });
    };
    const pressed = useRef(-1e6);
    // « Reprendre » prend la place de « Parquer » : un double appui n'en fait qu'un.
    const once = (run) => { const now = performance.now(); if (now - pressed.current > 600) { pressed.current = now; run(); } };

    const openCreate = (note) => setTicket({
      mode: "create", draftKey: note ? "note:" + note.title : "new", fromField: !!note, focus: note ? "description" : undefined,
      initial: note ? { title: note.title, description: note.body, labels: note.labels } : null,
    });
    const openEdit = (i) => {
      if (paned) setOpenId(i.id);
      // Des notes en conflit se règlent dans la fiche : la fenêtre part de la base.
      const held = heldNotes(i), typed = !!held && !held.moved;
      setTicket({ mode: "edit", id: i.id, draftKey: "edit:" + i.id, typed, initial: { title: i.title, description: i.body, labels: i.labels, notes: typed ? held.text : i.notes } });
    };
    // En cas d'échec, l'erreur s'affiche dans la fenêtre, qui garde le texte.
    const handleModalSave = async (made) => {
      let next;
      try {
        if (ticket.mode === "create") {
          next = await createIdea({ title: made.title, body: made.description, notes: made.notes, labels: made.labels });
          track("idea_captured", { id: next.id, labels: made.labels.length });
        } else {
          await inTurn(ticket.id, () => patchIdea(ticket.id, { title: made.title, description: made.description, notes: made.notes, labels: made.labels }));
          if (ticket.typed) holdNotes(ticket.id, null);
          setBlame(null);
          track("idea_edited", { id: ticket.id });
        }
      } catch (e) {
        console.error(e);
        throw new Error(typo(`${why()} : rien n'est enregistré.`));
      }
      setTicket((t) => (t === ticket ? null : t));   // une autre fenêtre a pu s'ouvrir entre-temps
      if (next && ticket.fromField) emptied(kept.text);
      if (next) sayNew(next);
    };

    // La piste s'en va avec son bouton : au clavier, on passe à la suivante, sinon au champ.
    const nextLead = () => requestAnimationFrame(() => {
      const next = document.activeElement === document.body && document.querySelector(".idea-leads .u-row button, .idea-note-text");
      if (next) next.focus({ preventScroll: true });
    });
    const handleAcceptSuggestion = async (lead, keys) => {
      if (ideas.some((i) => i.signals.includes(lead.name))) return;   // « Réessayer » d'un vieux message
      setTaking(lead.key);
      setBlame(null);
      try {
        const made = await createIdea(lead);
        setAside([...aside, lead.key]);
        track("suggestion_accepted", { key: lead.key, source: lead.source });
        sayNew(made);
        if (keys) nextLead();
      } catch (e) {
        console.error(e);
        const text = typo(`${why()} : la piste n'est pas notée.`);
        if (onScreen.blame) onScreen.blame({ id: lead.key, text });
        else toast(text, { kind: "error", duration: 8000, action: { label: "Réessayer", onClick: () => live.current.take(lead) } });
      } finally {
        setTaking(null);
      }
    };
    const dismiss = (lead, keys) => {
      setAside([...aside, lead.key]);
      if (keys) nextLead();
      toast(typo(`Piste écartée : ${lead.name}`), { duration: 6000, action: { label: "Annuler", onClick: () => setAside(aside.filter((k) => k !== lead.key)) } });
    };
    useEffect(() => {
      const bad = document.querySelector('.idea-leads [role="alert"]');
      if (bad) bad.scrollIntoView({ block: "nearest" });
    }, [blame]);
    // Ouvre ce signal précis dans l'onglet Signaux.
    const openSignal = (name) => { write("signals-focus-name", String(name)); if (onNavigate) onNavigate("signals"); };

    // Alt+N et Alt+Maj+N viennent de app.jsx, « ouvrir » et « ajouter » de la
    // palette, « Ouvrir » et « Réessayer » d'un message : tous appellent la
    // version du dernier rendu.
    const live = useRef({});
    live.current = {
      take: handleAcceptSuggestion,
      leave: (id) => {                          // faux si la fiche reste à l'écran
        if (paned || (document.activeElement || {}).id === "idea-notes") return false;
        setOpenId((was) => (was === id ? null : was));
        return true;
      },
      create: () => { if (!ticket) openCreate(); },
      write: () => {
        if (ticket) return;
        if (idea && !paned) setOpenId(null);
        setTimeout(() => { if (onScreen.focus) onScreen.focus(); }, 0);
      },
      show: (id, row) => {
        if (row && !ideas.some((i) => i.id === id)) addRow(row);      // notée ailleurs depuis
        setTicket(null);
        setBlame(null);
        setOpenId(id);
        if (!found.some((i) => i.id === id)) seeAll();
      },
      add: (row) => { const made = addRow(row); if (!ticket) showNew(made); },
    };
    useEffect(() => {
      window.__ideasFocusCapture = () => live.current.write();
      window.__ideasOpenCreate = () => live.current.create();
      window.__ideasShow = (id, row) => live.current.show(id, row);
      window.__ideasAdd = (row) => live.current.add(row);
      if (asked) live.current.show(asked);
      Object.keys(notes).forEach((id) => saveNotes(id));     // restées en route la dernière fois
      return () => { delete window.__ideasFocusCapture; delete window.__ideasOpenCreate; delete window.__ideasShow; delete window.__ideasAdd; };
    }, []);

    // ── Glisser, à la souris ──
    // Au doigt, l'étape se change dans la fiche. L'état se pose un instant après
    // le départ : toucher au DOM pendant dragstart annule le glissement (Chrome).
    const grab = (i) => (mouse ? {
      draggable: true,
      onDragStart: (e) => { e.dataTransfer.setData("text/plain", i.id); e.dataTransfer.effectAllowed = "move"; setTimeout(() => setDrag({ id: i.id, from: i.status, over: null }), 0); },
      onDragEnd: () => setDrag(null),
    } : null);
    const drop = (to) => (mouse && drag ? {
      onDragOver: (e) => { e.preventDefault(); e.dataTransfer.dropEffect = "move"; if (drag.over !== to) setDrag({ ...drag, over: to }); },
      onDragLeave: (e) => { if (!e.currentTarget.contains(e.relatedTarget)) setDrag((d) => (d && d.over === to ? { ...d, over: null } : d)); },
      onDrop: (e) => { e.preventDefault(); setDrag(null); handleMoveStatus(drag.id, to); },
    } : null);
    const aimed = (to) => drag && drag.over === to && drag.from !== to && "is-aimed";

    // ── Rendu ──
    const stageOf = (i) => (stages.find((s) => s.id === i.status) || {}).label;
    const strip = (i) => (
      <Strip key={i.id} title={typo(i.title)} meta={cols ? i.labels.join(", ") : typo(excerpt(i))}
        trail={flat ? <><b>{stageOf(i)}</b>{ideas.length > 1 ? `, ${age(i.updated_iso)}` : null}</> : age(i.updated_iso)}
        on={!!idea && idea.id === i.id} dim={i.status === "parked"} className={cx(drag && drag.id === i.id && "is-held")}
        onClick={() => { setBlame(null); setOpenId(i.id); }} {...grab(i)} />
    );
    const pile = (list, label, first) => <Pile ideas={list} first={first} openId={idea && idea.id} label={label} strip={strip} />;

    const blank = <Empty title="Ton carnet est vide">{typo("Une ligne suffit : écris ton idée, puis « Noter ».")}</Empty>;
    const problem = blame && idea && blame.id === idea.id ? { [blame.where]: blame.text } : {};
    const fiche = idea ? (
      <Fiche key={idea.id} idea={idea} stages={stages} shared={shared} problem={problem} onTouch={() => setOpenId(idea.id)} onSignal={openSignal}
        onStage={(to, typed) => { setOpenId(idea.id); handleMoveStatus(idea.id, to, { typed }); }}
        onLabel={(l) => { setFilter([l]); if (!paned) setOpenId(null); }} />
    ) : null;
    const foot = idea ? (
      <div className="idea-acts">
        {problem.foot ? <Notice tone="bad" title={problem.foot} /> : null}
        <Btn icon="edit" onClick={() => openEdit(idea)}>Modifier</Btn>
        {idea.status === "parked"
          ? <Btn icon="undo" onClick={() => once(() => { setOpenId(idea.id); handleResume(idea.id); })}>Reprendre</Btn>
          : <Btn icon="archive" onClick={() => once(() => handleArchive(idea))}>Parquer</Btn>}
      </div>
    ) : null;
    // Élargir la fenêtre pendant qu'on écrit poserait la fiche de côté devant
    // celle de la saisie : elle attend son tour.
    const side = cols && !!idea, before = useRef(false);
    const waits = side && !!ticket && !before.current;
    useEffect(() => { before.current = side && !waits; });

    return (
      <>
        <Split className={cx("idea", cols && "is-cols", !many && "is-few")} title={idea && typo(idea.title)} itemKey={idea && idea.id} onClose={() => setOpenId(null)} onHold={() => { if (idea) setOpenId(idea.id); }}
          detail={cols ? null : fiche} foot={foot} empty={cols ? null : ideas.length ? <Empty title="Aucune idée ouverte" /> : blank}>
          <Head title="Carnet d'idées" meta={news(ideas)} />
          <Capture known={labels} onNoted={showNew} onDetail={openCreate} />

          {many || query || (!byStage && ideas.length > 1) ? (
            <div className="idea-tools">
              <Search value={query} onChange={setQuery} label="Chercher une idée" placeholder="Chercher" />
              <Seg label="Ranger par" value={view} onChange={arrange} options={[{ value: "pipeline", label: "Étape" }, { value: "gallery", label: "Date" }]} />
            </div>
          ) : null}
          {(many && labels.length > 1) || wanted.length ? (
            <Chips label="Libellés" className={cx("idea-labels", !allLabels && "is-scroll")}>
              {offered.map((l) => (
                <Chip key={l} count={shared[l]} on={wanted.includes(l)} onClick={() => setFilter(wanted.includes(l) ? wanted.filter((x) => x !== l) : [...wanted, l])}>{l}</Chip>
              ))}
              {plenty ? <Rest size="sm" kind="bare" left={labels.length - offered.length} open={allLabels} onMore={() => setAllLabels(!allLabels)} /> : null}
            </Chips>
          ) : null}

          {!ideas.length ? (paned ? null : blank) : !found.length ? (
            <Empty title={query ? typo(`Aucune idée pour « ${query.trim()} »`) : "Aucune idée avec ces libellés"} action={<Btn onClick={seeAll}>{query ? "Effacer la recherche" : "Effacer les filtres"}</Btn>} />
          ) : flat ? pile(line, "Idées", BATCH) : (
            <div className="idea-board">
              {groups.map((g) => (
                <Section key={g.stage.id} title={groupName(g.stage, g.ideas.length)} count={g.ideas.length} className={cx("idea-stage", aimed(g.stage.id))}
                  fold={g.stage.id === "parked" && groups.length > 1 && !query ? "closed" : undefined} {...drop(g.stage.id)}>
                  {pile(g.ideas, g.stage.label, cols || sifted || groups.length === 1 ? BATCH : FIRST)}
                </Section>
              ))}
            </div>
          )}

          {leads.length ? (
            <Section title="Pistes des signaux" className="idea-leads">
              <List>
                {leads.map((s) => (
                  <Row key={s.key} title={s.name} meta={signalNews(s.name)} onClick={() => openSignal(s.name)} actions={(
                    <>
                      <Btn size="sm" busy={taking === s.key} label={`Noter : ${s.name}`} onClick={(e) => handleAcceptSuggestion(s, e.detail === 0)}>Noter</Btn>
                      <Btn kind="bare" icon="x" label={`Écarter ${s.name}`} onClick={(e) => dismiss(s, e.detail === 0)} />
                    </>
                  )}>
                    {blame && blame.id === s.key ? <Notice tone="bad" title={blame.text} /> : null}
                  </Row>
                ))}
              </List>
            </Section>
          ) : null}

          {/* Les étapes qui n'ont pas de titre à l'écran, le temps d'un glissement. */}
          {drag ? (
            <div className="idea-drops">
              {stages.filter((s) => s.id !== drag.from && (flat || !groups.some((g) => g.stage.id === s.id))).map((s) => (
                <div key={s.id} className={cx("idea-drop", aimed(s.id))} {...drop(s.id)}>{s.label}</div>
              ))}
            </div>
          ) : null}
        </Split>

        {side && !waits ? <Sheet open size="side" on="paper" className="idea-side" title={typo(idea.title)} onClose={() => setOpenId(null)} footer={foot}>{fiche}</Sheet> : null}
        <window.TicketModal open={!!ticket} {...ticket} title={ticket && ticket.mode === "edit" ? "Modifier l'idée" : "Nouvelle idée"}
          withNotes labelSuggestions={labels} onSave={handleModalSave} onCancel={() => setTicket(null)} />
      </>
    );
  }

  window.PanelIdeas = PanelIdeas;
})();
