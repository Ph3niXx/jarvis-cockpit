// cockpit/panel-profile.jsx
// Mon profil : ce que Claude sait de toi, tes engagements, et une question,
// « est-ce que c'est encore juste ? ».
//
// Deux bandes (cockpit/styles-profile.css) :
// - engagements (tôle) : une case par échéance. On clôt, on repousse ou on
//   archive depuis leur fenêtre ; « Annuler » reste ensuite sur la ligne ;
// - fiche (papier) : en titre l'âge du profil, à côté le geste qui le confirme,
//   puis chaque champ en entier, corrigé sur place, et les règles de tri.
//
// Les listes vivent dans window.PROFILE_DATA (cockpit/lib/data-loader.js), que
// Jobs, Atlas et la Médiathèque lisent aussi. L'historique est tenu par un
// déclencheur de la base, jamais écrit d'ici.
(function () {
  const { useState, useRef, useEffect } = React;
  const {
    cx, fmt, toast, track, copy, download, useKept, useRoom,
    Page, Band, Glass, Head, Section, Btn, Rest, Lamp, Lines, Facts, List, Row, Field, Select, Search, Notice, Empty, More, Sheet,
  } = window.UI;

  // ── Les champs ────────────────────────────────────────────────────────
  const LABELS = {
    identity: "Identité",
    current_role: "Rôle actuel",
    company_context: "Contexte de l'entreprise",
    current_projects: "Projets en cours",
    ambitions: "Ambitions",
    interests: "Intérêts",
    what_excites_me: "Ce qui te motive",
    what_frustrates_me: "Ce qui te frustre",
    sectors_of_interest: "Secteurs d'intérêt",
    learning_style: "Style d'apprentissage",
    target_salary_range: "Fourchette de salaire visée",
    weekly_notes: "Notes de la semaine",
  };
  // Réglages d'outils rangés dans la même table. Ceux de l'ancien assistant
  // local et de Last.fm n'ont plus de lecteur (ADR-57, ADR-60), mais leurs
  // lignes restent en base : sans cette liste elles passeraient pour des champs.
  const HIDDEN = new Set(["__audit_test_deleteme__", "atlas_url", "jarvis_tunnel_url", "lastfm_api_key", "lastfm_username", "tmdb_api_key"]);
  // Ceux qui parlent de la mission en cours : la copie peut s'en passer.
  const MISSION = new Set(["current_role", "company_context", "current_projects"]);
  // Ordre de lecture : qui, le travail, les envies. Un champ ajouté à la main
  // vient ensuite, par ordre alphabétique.
  const ORDER = [
    "identity", "current_role", "company_context", "current_projects", "ambitions", "interests",
    "what_excites_me", "what_frustrates_me", "sectors_of_interest", "learning_style", "target_salary_range", "weekly_notes",
  ];
  // Ceux dont l'absence se signale, même quand la ligne n'existe pas en base.
  const WANTED = ORDER.slice(0, 10);
  // Textes longs qui règlent un outil : rangés à part, lus dans une fenêtre.
  const RULES = {
    job_pref_rules: { label: "Tes règles pour les offres", note: "Écrites par toi. Le radar de Jobs les applique avant tout le reste." },
    job_pref_observed: { label: "Tes goûts vus par le tri des offres", note: "Écrit le lundi d'après tes votes : une correction faite ici peut être réécrite." },
    veille_pref_rules: { label: "Tes goûts vus par la veille", note: "Écrit d'après tes votes sur la sélection : une correction faite ici peut être réécrite." },
  };
  const isRule = (key) => !!RULES[key] || /_pref_/.test(key);
  const { capital } = fmt;
  const labelOf = (key) => (RULES[key] && RULES[key].label) || LABELS[key] || capital(String(key).replace(/_/g, " "));
  // Une clé d'accès ne s'affiche pas, ne se copie pas, ne s'exporte pas : la
  // règle de l'export de Santé, plus tout nom qui finit par « _key ».
  const isSecret = (key) => window.santeView.isSecretKey(key) || /_key$/i.test(key);
  // Réglages d'outils rangés dans la même table que le profil.
  const isTechnical = (key) => !key || HIDDEN.has(key) || /^stacks\./.test(key) || key === "veille_pref_updated_at" || isSecret(key);
  // Comparer sans accents, ni majuscules, ni l'apostrophe courbe des téléphones.
  const plain = (text) => String(text || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\u2019/g, "'").toLowerCase().trim();
  const isNamed = (key, name) => !!plain(name) && [labelOf(key), key, key.replace(/_/g, " ")].some((n) => plain(n) === plain(name));

  // ── Dates ─────────────────────────────────────────────────────────────
  const DAY = 86400000;
  const STALE_DAYS = 90;     // au-delà, un champ est à relire
  // Instant d'une date de la base, 0 si elle manque.
  const at = (iso) => { const t = iso ? new Date(iso).getTime() : NaN; return isNaN(t) ? 0 : t; };
  // L'année ne s'écrit que si elle lève un doute : pas pour le mois prochain.
  function dateText(t, opts) {
    const d = new Date(t), now = new Date(), near = d.getFullYear() === now.getFullYear() || (d > now && d - now < 180 * DAY);
    return d.toLocaleDateString("fr-FR", { ...opts, month: "long", year: near ? undefined : "numeric" });
  }
  const monthOf = (t) => dateText(t);
  const dateOf = (t) => dateText(t, { day: "numeric" }).replace(/^1 /, "1er ");
  const dayId = (t) => new Date(t).toDateString();
  const monthId = (t) => { const d = new Date(t); return d.getFullYear() * 12 + d.getMonth(); };

  // Les lignes à montrer, datées. Un outil qui réécrit une règle ne met pas
  // toujours sa date à jour : l'historique l'emporte s'il est plus récent.
  function readRows(rows, history) {
    const now = Date.now(), changed = {};
    history.forEach((h) => { changed[h.field_key] = Math.max(changed[h.field_key] || 0, at(h.changed_at)); });
    return rows.filter((r) => !isTechnical(r.key)).map((r) => {
      const t = Math.max(at(r.updated_at), changed[r.key] || 0);
      return { key: r.key, value: String(r.value || "").trim(), at: t, stale: !!t && now - t > STALE_DAYS * DAY };
    });
  }
  // La date dont le mois revient le plus souvent ; à égalité, la plus récente.
  function usual(times) {
    const count = {};
    times.forEach((t) => { const m = monthId(t); count[m] = (count[m] || 0) + 1; });
    return [...times].sort((a, b) => count[monthId(b)] - count[monthId(a)] || b - a)[0];
  }
  // L'âge se dit une fois, en titre ; un champ ne donne sa date que s'il n'est
  // pas du mois le plus courant (`common`).
  function ageOf(fields) {
    const dated = fields.map((r) => r.at).filter(Boolean), old = fields.filter((r) => r.stale).map((r) => r.at);
    if (!dated.length) return { title: null, common: null };
    const first = Math.min(...dated), last = Math.max(...dated), some = old.length < fields.length;
    const title = old.length ? `${some ? `${fmt.plural(old.length, "champ")} sur ${fmt.n(fields.length)} i` : "I"}nchangé${some && old.length > 1 ? "s" : ""} depuis ${monthOf(usual(old))}`
      : dayId(first) === dayId(last) ? (dayId(last) === dayId(Date.now()) ? "Relu aujourd'hui" : "Relu le " + dateOf(last))
      : `Relu ${monthId(first) === monthId(last) ? "en" : "depuis"} ${monthOf(first)}`;
    return { title, common: monthId(usual(dated)) };
  }
  const ownAge = (r, common) => (!r.at || monthId(r.at) === common ? null
    : r.stale ? "inchangé depuis " + monthOf(r.at) : dayId(r.at) === dayId(Date.now()) ? "relu aujourd'hui" : "relu le " + dateOf(r.at));

  // ── Échéances ─────────────────────────────────────────────────────────
  const STATES = { "on-track": "En cours", "at-risk": "À risque", stale: "Bloqué", done: "Terminé", cancelled: "Abandonné" };
  const isClosed = (p) => p.status === "done" || p.status === "cancelled";
  const isOpen = (p) => !isClosed(p) && !p.archived_at;
  const dayOf = (date) => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(date || "")); return m ? new Date(+m[1], +m[2] - 1, +m[3]) : null; };
  const midnight = () => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), d.getDate()); };
  // Jours avant l'échéance, comptés de minuit à minuit ; null sans date.
  const daysLeft = (date) => { const d = dayOf(date); return d ? Math.round((d - midnight()) / DAY) : null; };
  const isLate = (p) => isOpen(p) && (daysLeft(p.deadline) ?? 0) < 0;
  // Deux dates : le retard d'abord, puis la plus proche, puis ce qui n'en a pas.
  const byDeadline = (a, b) => (daysLeft(a) ?? 1e6) - (daysLeft(b) ?? 1e6);
  // Trente jours de plus, comptés d'aujourd'hui si l'échéance est passée.
  function postponed(date) {
    const from = new Date(Math.max(dayOf(date) || 0, midnight())), d = new Date(from.getFullYear(), from.getMonth(), from.getDate() + 30);
    return [d.getFullYear(), d.getMonth() + 1, d.getDate()].map((n) => String(n).padStart(2, "0")).join("-");
  }
  // Rien de noté depuis trois mois : depuis quand, sinon 0.
  const quietSince = (p) => { const t = at(p.last_movement_at); return t && Date.now() - t > STALE_DAYS * DAY ? t : 0; };

  // ── Anciennes versions ────────────────────────────────────────────────
  // D'un long texte, seulement les lignes ajoutées et retirées.
  const linesOf = (text) => String(text || "").split("\n").map((l) => l.trim()).filter(Boolean);
  function partsOf(change) {
    const before = linesOf(change.value_before), after = linesOf(change.value_after);
    if (!before.length) return [["Première version", after]];
    if (!after.length) return [["Texte effacé", before]];
    if (before.length <= 3 && after.length <= 3) return [["Avant", before], ["Après", after]];
    const had = new Set(before), keep = new Set(after);
    return [["Ajouté", after.filter((l) => !had.has(l))], ["Retiré", before.filter((l) => !keep.has(l))]].filter(([, lines]) => lines.length);
  }
  const versionsOf = (history, key) => history.filter((h) => h.field_key === key && (h.value_before || "") !== (h.value_after || ""));

  // ── Confirmer sans réécrire ───────────────────────────────────────────
  const whereKeys = (keys) => "key=in.(" + keys.map((k) => encodeURIComponent('"' + k.replace(/(["\\])/g, "\\$1") + '"')).join(",") + ")";
  // Pour défaire : les champs regroupés par date d'origine, même absente.
  function byDate(rows) {
    const groups = new Map();
    rows.forEach((r) => { const d = r.updated_at || null; groups.set(d, [...(groups.get(d) || []), r.key]); });
    return [...groups].map(([updated_at, keys]) => ({ updated_at, keys }));
  }

  // ── Mots ──────────────────────────────────────────────────────────────
  // Un tiret long de la base s'affiche en virgule ; le texte, lui, reste tel quel.
  const tidy = (text) => String(text || "").replace(/\s+\u2014\s+/g, ", ");
  // Un fait ne se coupe pas en fin de ligne.
  const { tie } = fmt;
  const wordsIn = (text) => String(text).trim().split(/\s+/).filter(Boolean).length;
  // Place prise dans une conversation : une estimation, donc un nombre rond.
  const tokensOf = (list) => { const n = list.reduce((sum, r) => sum + wordsIn(r.value) * 1.3, 0), step = n >= 1000 ? 100 : 10; return Math.round(n / step) * step; };
  const listed = (words) => (words.length > 1 ? words.slice(0, -1).join(", ") + " et " : "") + words[words.length - 1];
  // Un texte de plus pour un champ : à la suite de la correction commencée (`back`),
  // sinon de ce qu'il dit déjà.
  const joined = (value, back, typed) => ({ text: [back ? back.text : value, typed].filter(Boolean).join("\n"), from: back ? back.from : value });
  // Ce qu'une relecture avant l'export (Promise.allSettled) n'a pas rendu, nommé.
  const notRead = (parts) => ["le profil", "les engagements", "l'historique"].filter((name, i) => parts[i].status === "rejected");
  const NOT_SAVED = "Non enregistré : la base n'a pas répondu. Réessaie.";
  const UNCHANGED = "La base n'a pas répondu : rien n'a changé.";

  // ── Écritures ─────────────────────────────────────────────────────────
  // Rend les lignes écrites. Lève si la base refuse ou n'en trouve aucune :
  // l'appelant garde alors l'ancien état à l'écran.
  async function send(path, method, body) {
    const rows = await window.sb.write(method, path, body);
    // Une relecture déjà partie ne connaît pas ce qui vient d'être écrit.
    if (window.cockpitDataLoader) window.cockpitDataLoader.invalidateCache("user_profile");
    return rows;
  }
  const sendPledge = async (payload, id) => (await send("commitments" + (id ? "?id=eq." + encodeURIComponent(id) : ""), id ? "PATCH" : "POST", payload))[0];
  const readFields = () => window.sb.query("user_profile", "order=key");
  const readPledges = () => window.sb.query("commitments", "archived_at=is.null&order=last_movement_at.asc");
  const readHistory = () => window.sb.query("user_profile_history", "order=changed_at.desc");

  // ── Clavier et fenêtres ───────────────────────────────────────────────
  // Un bouton qui disparaît avec son geste rend le focus à l'élément nommé
  // (data-at), une fois l'écran redessiné ; un formulaire se montre en entier.
  function useAim() {
    const aim = useRef(null);
    useEffect(() => {
      const el = aim.current && document.querySelector(`[data-at="${CSS.escape(aim.current)}"]`);
      aim.current = null;
      if (!el) return;
      (el.closest("form") || el).scrollIntoView({ block: "nearest" });
      el.focus({ preventScroll: true });
    });
    return (name) => { aim.current = name; };
  }
  const onCtrlEnter = (run) => (e) => { if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) { e.preventDefault(); run(e); } };
  // Fermer une fenêtre dont la saisie n'est pas enregistrée se confirme.
  const mayLeave = async (dirty) => !dirty || window.cockpitConfirm("Fermer sans enregistrer ?", { confirmLabel: "Fermer", cancelLabel: "Continuer" });

  // ── Engagements ───────────────────────────────────────────────────────
  // La case : allumée le jour venu et pendant un mois de retard. Au-delà, le
  // retard est connu : elle s'éteint et garde sa couleur.
  const FRESH_LATE = 30;
  const span = (days) => (days < 1000 ? fmt.n(days) + " j" : fmt.plural(Math.floor(days / 365), "an"));
  const nameOf = (item) => tidy(item.label) || "Sans nom";
  function PledgeLamp({ item }) {
    if (item.archived_at) return <Lamp icon="archive" unit="archivé" />;
    if (item.status === "done") return <Lamp icon="check" unit="terminé" />;
    if (item.status === "cancelled") return <Lamp icon="x" unit="abandonné" />;
    const n = daysLeft(item.deadline);
    if (n === null) return <Lamp value={null} unit="sans date" />;
    if (n < 0) return <Lamp tone={-n <= FRESH_LATE ? "warn" : "known"} value={span(-n)} unit="de retard" />;
    if (n === 0) return <Lamp tone="warn" value="Auj." unit="échéance" />;
    return <Lamp value={span(n)} unit={n > 1 ? "restants" : "restant"} />;
  }
  // `gone` : ce qu'un geste vient d'en faire, avec de quoi le défaire.
  function Pledge({ item, gone, quiet, onOpen, onUndo }) {
    // « En cours » va de soi : seul un autre état se dit.
    const state = item.status && item.status !== "on-track" ? STATES[item.status] || item.status : null, next = tidy(item.next_action);
    const body = (
      <>
        <PledgeLamp item={item} />
        <span className="pf-pledge-text">
          <strong>{nameOf(item)}</strong>
          {gone ? (gone.said ? <span>{gone.said}</span> : null) : (
            <>
              {state || next ? <span>{state ? <b>{state}{next ? ". " : ""}</b> : null}{next}</span> : null}
              {quiet ? <span>Rien de noté depuis {monthOf(quiet)}</span> : null}
              {item.last_movement ? <span className="pf-pledge-last">Dernière note{"\u00a0"}: {tidy(item.last_movement)}</span> : null}
            </>
          )}
        </span>
      </>
    );
    return (
      <li>
        {item.archived_at ? <div className="pf-pledge is-gone">{body}</div> : <button type="button" className={cx("pf-pledge", gone && "is-gone")} data-at={"pledge:" + item.id} onClick={onOpen}>{body}</button>}
        {gone ? <Btn size="sm" icon="undo" busy={gone.busy} data-at={"undo:" + item.id} aria-label={"Annuler : " + nameOf(item)} onClick={onUndo}>Annuler</Btn> : null}
      </li>
    );
  }

  function Pledges({ list, gone, onOpen, onAdd, onUndo }) {
    const [search, setSearch] = useKept("profile.search", "");
    if (!list.length) return <Section title="Engagements"><Empty title="Aucun engagement suivi" action={<Btn icon="plus" onClick={onAdd}>Ajouter un engagement</Btn>}>Un objectif, une date, la prochaine action.</Empty></Section>;
    const open = list.filter(isOpen), closed = list.filter((p) => isClosed(p) && !p.archived_at && !gone[p.id]);
    const q = plain(search), place = (p) => (gone[p.id] ? gone[p.id].place : p.deadline);
    const shown = list.filter((p) => (isOpen(p) || gone[p.id]) && (!q || [p.label, p.next_action, p.notes].some((s) => plain(s).includes(q))))
      .sort((a, b) => byDeadline(place(a), place(b)));
    // La plupart n'ont pas bougé : dit une fois, en tête, pas sur chaque ligne.
    const quiet = open.map(quietSince).filter(Boolean), most = quiet.length > open.length / 2;
    const note = most ? `Rien de noté depuis ${monthOf(Math.max(...quiet))}${quiet.length < open.length ? ` pour ${fmt.n(quiet.length)} d'entre eux` : ""}` : null;
    return (
      <Section title="Engagements" count={open.length} note={note} actions={<Btn size="sm" icon="plus" onClick={onAdd}>Ajouter</Btn>}>
        {open.length > 8 || search ? <Search value={search} onChange={setSearch} placeholder="Chercher un engagement" className="pf-search" /> : null}
        <Glass as="div">
          {shown.length ? <ul className="pf-pledges">{shown.map((p) => <Pledge key={p.id} item={p} gone={gone[p.id]} quiet={most ? 0 : quietSince(p)} onOpen={() => onOpen(p.id)} onUndo={() => onUndo(p)} />)}</ul>
            : <p className="pf-calm">{q ? `Aucun engagement pour «\u00a0${search.trim()}\u00a0».` : "Rien en cours."}</p>}
        </Glass>
        {closed.length ? (
          <div data-at="closed" tabIndex={-1}>
            <More summary={fmt.plural(closed.length, "engagement clos", "engagements clos")}>
              <Lines items={closed.map((p) => ({ key: p.id, label: nameOf(p), value: (STATES[p.status] || p.status).toLowerCase(), onClick: () => onOpen(p.id) }))} />
            </More>
          </div>
        ) : null}
      </Section>
    );
  }

  // Fenêtre d'un engagement : ce qu'il est, et les gestes qui le font avancer.
  // « Corriger » l'ouvre en saisie ; un nouveau s'ouvre directement ainsi.
  function PledgeSheet({ item, onClose, onSave, onGesture }) {
    const isNew = !item.id;
    const [start] = useState(() => ({
      label: item.label || "", deadline: String(item.deadline || "").slice(0, 10), status: item.status || "on-track",
      next_action: item.next_action || "", last_movement: item.last_movement || "", notes: item.notes || "",
    }));
    const [form, setForm] = useState(start);
    const [writing, setWriting] = useState(isNew);
    const [error, setError] = useState(null);     // null, "label" ou "base"
    const [busy, setBusy] = useState(null);       // le geste en cours
    const aim = useAim();
    const put = (key) => (e) => { setForm((f) => ({ ...f, [key]: e && e.target ? e.target.value : e })); setError(null); };
    const changed = Object.keys(form).filter((k) => form[k] !== start[k]), dirty = writing && changed.length > 0;
    const leave = async () => { if (await mayLeave(dirty)) onClose(); };
    const stopWriting = async () => {
      if (!(await mayLeave(dirty))) return;
      setForm(start);
      setError(null);
      setWriting(false);
      aim("pledge-edit");
    };
    const submit = async (e) => {
      if (e) e.preventDefault();
      if (busy) return;
      const label = form.label.replace(/\s+/g, " ").trim();
      if (!label) { setError("label"); aim("pledge-label"); return; }
      if (!isNew && !dirty) { onClose(); return; }
      // Seul ce qui a changé part en base : le reste a pu bouger ailleurs.
      const payload = Object.fromEntries((isNew ? Object.keys(form) : changed).map((k) => [k, form[k]]));
      if (payload.label !== undefined) payload.label = label;
      if (payload.deadline === "") { if (isNew) delete payload.deadline; else payload.deadline = null; }
      if (!isNew && payload.last_movement !== undefined) payload.last_movement_at = new Date().toISOString();
      setBusy("save");
      setError(null);
      try { await onSave(payload, item.id || null); } catch { setError("base"); setBusy(null); }
    };
    // Un geste : { name, text, icon, kind, patch, said }.
    const gesture = ({ name, text, icon, kind, patch, said }) => (
      <Btn kind={kind} icon={icon} busy={busy === name} onClick={async () => { if (busy) return; setBusy(name); if (!(await onGesture(patch(), said))) setBusy(null); }}>{text}</Btn>
    );
    const left = daysLeft(item.deadline), later = postponed(item.deadline), laterDate = tie(dateOf(dayOf(later))), moved = at(item.last_movement_at);
    const text = (title, value, note) => (value || note ? <div><h3 className="u-h3">{title}</h3>{value ? <p>{tidy(value)}</p> : null}{note ? <p className="u-note">{note}</p> : null}</div> : null);
    return (
      <Sheet open onClose={leave} on="paper" className="pf-sheet" title={isNew ? "Nouvel engagement" : nameOf(item)} meta={writing ? null : STATES[item.status] || item.status || "En cours"}
        actions={writing ? <Btn kind="solid" type="submit" form="pf-pledge-form" busy={busy === "save"}>{isNew ? "Ajouter" : "Enregistrer"}</Btn> : null}
        footer={writing ? null : isClosed(item) ? gesture({ name: "again", text: "Reprendre", icon: "undo", patch: () => ({ status: "on-track" }), said: "Repris" }) : (
        <>
          {gesture({ name: "done", text: "C'est fait", icon: "check", kind: "solid", patch: () => ({ status: "done" }) })}
          {left === null ? null : gesture({ name: "later", text: `Repousser au ${laterDate}`, patch: () => ({ deadline: later }), said: `Repoussé au ${laterDate}` })}
        </>
      )}>
        {writing ? (
          <form id="pf-pledge-form" className="pf-form" onSubmit={submit} onKeyDown={onCtrlEnter(submit)} tabIndex={-1} data-at="pledge-form">
            {error === "base" ? <Notice tone="bad" title={NOT_SAVED} /> : null}
            <Field label="Objectif" error={error === "label" ? "Donne un nom à cet engagement." : null}>
              <textarea className="u-area" rows={1} value={form.label} onChange={put("label")} data-autofocus={isNew ? "" : undefined} data-at="pledge-label" />
            </Field>
            <div className="pf-pair">
              <Field label="Échéance"><input type="date" className="u-input" value={form.deadline} onChange={put("deadline")} /></Field>
              <Field label="État"><Select value={form.status} onChange={put("status")} options={Object.keys(STATES).map((k) => ({ value: k, label: STATES[k] }))} /></Field>
            </div>
            <Field label="Prochaine action"><textarea className="u-area" rows={1} value={form.next_action} onChange={put("next_action")} /></Field>
            <Field label="Où ça en est"><textarea className="u-area" rows={1} value={form.last_movement} onChange={put("last_movement")} /></Field>
            <Field label="Notes"><textarea className="u-area" rows={1} value={form.notes} onChange={put("notes")} /></Field>
            {isNew ? null : <div className="u-actions"><Btn onClick={stopWriting}>Annuler</Btn></div>}
          </form>
        ) : (
          <div className="pf-about">
            <Facts items={[
              left === null ? null : { key: "date", label: "Échéance", value: left === 0 ? "aujourd'hui" : dateOf(dayOf(item.deadline)) },
              !left || isClosed(item) ? null : { key: "left", label: left < 0 ? "Retard" : "Reste", value: fmt.plural(Math.abs(left), "jour") },
            ]} />
            {text("Prochaine action", item.next_action)}
            {text("Où ça en est", item.last_movement, moved ? (item.last_movement ? "Noté le " : "Rien de noté depuis le ") + dateOf(moved) : null)}
            {text("Notes", item.notes)}
            <div className="u-actions">
              <Btn kind="bare" icon="edit" data-at="pledge-edit" onClick={() => { setWriting(true); aim("pledge-form"); }}>Corriger</Btn>
              {gesture({ name: "archive", text: "Archiver", icon: "archive", kind: "bare", patch: () => ({ archived_at: new Date().toISOString() }) })}
            </div>
          </div>
        )}
      </Sheet>
    );
  }

  // ── Corriger un texte ─────────────────────────────────────────────────
  // Texte inchangé et ancien : le bouton confirme (il réécrit la date, pas le
  // texte). Ctrl+Entrée enregistre ; Échap referme si rien n'a changé. Le texte
  // commencé reste sur l'appareil, avec celui d'où il part (UI.drafts) : au retour,
  // le champ est ouvert, et dit si l'autre a changé entre-temps. `focus` : on vient
  // de l'ouvrir ; retrouvé ouvert, il ne prend pas le clavier.
  const held = () => window.UI.drafts.under("profil.");
  const hold = (key, draft) => window.UI.drafts.keep("profil." + key, draft);
  function TextEditor({ name, label, value, stale, focus, onSave, onCancel, onDirty }) {
    const [draft, setDraft] = useState(() => held()[name] || { text: value, from: value });
    const { text, from, moved } = window.UI.drafts.follow(draft, value);
    const [state, setState] = useState(null);     // null, "busy" ou "failed"
    const area = useRef(null);
    // Montré en entier, boutons compris, le curseur au bout du texte (une fenêtre qui
    // s'ouvre prend d'abord le focus : c'est fait après elle). Plier ou déplier le
    // téléphone le garde à l'écran, une fois la nouvelle disposition posée.
    const reveal = () => { if (area.current) area.current.parentNode.scrollIntoView({ block: "nearest" }); };
    useEffect(() => { const el = area.current; if (!focus) return; el.setSelectionRange(el.value.length, el.value.length); el.focus(); reveal(); }, []);
    useEffect(() => {
      let timer = 0;
      const follow = () => { clearTimeout(timer); timer = setTimeout(reveal, 200); };
      window.addEventListener("resize", follow);
      return () => { clearTimeout(timer); window.removeEventListener("resize", follow); };
    }, []);
    const same = text.trim() === value;
    useEffect(() => { if (onDirty) onDirty(!same); }, [same]);
    const save = async () => {
      if (state === "busy" || (same && !stale)) return;
      setState("busy");
      try { await onSave(text.trim()); hold(name, null); } catch { setState("failed"); }
    };
    const cancel = () => { hold(name, null); onCancel(); };
    const write = (e) => { const next = { text: e.target.value, from }; setDraft(next); hold(name, next); };
    const onKeyDown = (e) => {
      onCtrlEnter(save)(e);
      if (e.key === "Escape" && same) { e.preventDefault(); e.stopPropagation(); cancel(); }
    };
    return (
      <div className="pf-editor">
        <textarea ref={area} className="u-area" rows={3} aria-label={label} value={text} onChange={write} onKeyDown={onKeyDown} />
        {state === "failed" ? <p className="u-note pf-failed" role="alert">{NOT_SAVED}</p> : null}
        {moved ? <p className="u-note" role="status">{moved}</p> : null}
        <div className="u-actions">
          <Btn kind="solid" icon={same && stale ? "check" : undefined} busy={state === "busy"} disabled={same && !stale} onClick={save}>{same && stale ? "C'est encore juste" : "Enregistrer"}</Btn>
          <Btn kind="bare" onClick={cancel}>Annuler</Btn>
        </div>
      </div>
    );
  }

  // Un champ : le texte entier, et le crayon qui l'ouvre sur place, avec ses
  // anciennes versions. Un champ vide tient la même ligne et le dit.
  function ProfileField({ row, age, versions, editor, onEdit, onVersions }) {
    const label = labelOf(row.key);
    return (
      <li className={cx("pf-field", !editor && !row.value && "is-blank")}>
        <div className="pf-field-name">
          <h3 className="u-h3">{label}</h3>
          {editor && versions ? <Btn kind="bare" size="sm" icon="history" onClick={onVersions}>{fmt.plural(versions, "version")}</Btn> : age ? <span className="u-note">{age}</span> : null}
        </div>
        {editor || <p className="pf-field-value">{row.value || "Vide"}</p>}
        {editor ? null : <Btn kind="bare" icon="edit" label={(row.value ? "Corriger : " : "Remplir : ") + label} className="pf-field-edit" data-at={"field:" + row.key} onClick={onEdit} />}
      </li>
    );
  }

  // Un champ de plus. Sa clé en base est son nom, en minuscules. Un nom déjà
  // pris ouvre le champ qui le porte, avec ce qui vient d'être écrit.
  const NEW = "+";
  function NewField({ taken, onSave, onOpen, onCancel }) {
    const [form, setForm] = useState(() => held()[NEW] || { name: "", text: "" }), { name, text } = form;
    const [error, setError] = useState(null);     // { on, text }
    const [busy, setBusy] = useState(false);
    const aim = useAim(), twin = taken.find((key) => isNamed(key, name));
    const refuse = (on, why) => { setError({ on, text: why }); aim("new-" + on); };
    const submit = async (e) => {
      e.preventDefault();
      if (busy) return;
      if (twin) { hold(NEW, null); onOpen(twin, text.trim()); return; }
      const key = name.trim().toLowerCase().replace(/\s+/g, "_");
      if (!key) { refuse("name", "Donne un nom au champ."); return; }
      if (isTechnical(key)) { refuse("name", "Ce nom est réservé à un réglage : choisis-en un autre."); return; }
      if (!text.trim()) { refuse("text", "Écris ce qu'il faut savoir."); return; }
      setBusy(true);
      try { await onSave(key, text.trim()); hold(NEW, null); } catch { refuse("text", NOT_SAVED); setBusy(false); }
    };
    const errorOf = (field) => (error && error.on === field ? error.text : null);
    const type = (field) => (e) => {
      const next = { ...form, [field]: e.target.value };
      setForm(next);
      hold(NEW, next.name.trim() || next.text.trim() ? next : null);
      setError(null);
    };
    return (
      <form className="pf-form pf-new" onSubmit={submit} onKeyDown={onCtrlEnter(submit)}>
        <Field label="Nom du champ" error={errorOf("name")} hint={twin ? `« ${labelOf(twin)} » existe déjà.${text.trim() ? " Ton texte s'y ajoutera." : ""}` : null}><input className="u-input" value={name} onChange={type("name")} data-at="new-name" autoComplete="off" /></Field>
        <Field label="Ce que Claude doit savoir" error={errorOf("text")}><textarea className="u-area" rows={3} value={text} onChange={type("text")} data-at="new-text" /></Field>
        <div className="u-actions"><Btn kind="solid" type="submit" busy={busy}>{twin ? "Ouvrir ce champ" : "Ajouter"}</Btn><Btn kind="bare" onClick={() => { hold(NEW, null); onCancel(); }}>Annuler</Btn></div>
      </form>
    );
  }

  function RuleSheet({ row, asked, versions, onSave, onVersions, onClose }) {
    const [editing, setEditing] = useState(() => (row.key in held() ? "found" : null));     // null, "found" ou "asked"
    const dirty = useRef(false), aim = useAim();
    const label = labelOf(row.key);
    const leave = async () => { if (await mayLeave(editing && dirty.current)) { hold(row.key, null); onClose(); } };
    return (
      <Sheet open onClose={leave} title={label} meta={RULES[row.key] ? RULES[row.key].note : null} size="full" on="paper" className="pf-rule" footer={editing ? null : (
        <>
          {versions ? <Btn kind="bare" icon="history" onClick={onVersions}>{fmt.plural(versions, "version")}</Btn> : null}
          <Btn icon="edit" data-at="rule-edit" onClick={() => setEditing("asked")}>Corriger</Btn>
        </>
      )}>
        {editing ? <TextEditor name={row.key} label={label} value={row.value} focus={asked || editing === "asked"} onDirty={(d) => { dirty.current = d; }} onCancel={() => { setEditing(null); aim("rule-edit"); }} onSave={onSave} />
          : <div className="pf-text">{fmt.prose(row.value) || "Vide"}</div>}
      </Sheet>
    );
  }

  function VersionsSheet({ name, list, onClose }) {
    const [all, setAll] = useState(false);
    const shown = all ? list : list.slice(0, 3);
    return (
      <Sheet open onClose={onClose} title={labelOf(name)} meta={fmt.plural(list.length, "version")} size="full" on="paper">
        <div className="pf-versions">
          {shown.map((change) => (
            <section key={change.id || change.changed_at}>
              <h3 className="u-h3">{capital(fmt.day(change.changed_at))}, {fmt.time(change.changed_at)}</h3>
              {partsOf(change).map(([part, lines]) => (
                <div key={part} className="pf-part"><p className="u-note">{part}</p>{lines.map((l, i) => <p key={i}>{l}</p>)}</div>
              ))}
            </section>
          ))}
        </div>
        <Rest className="pf-older" left={list.length - shown.length} onMore={() => setAll(true)} />
      </Sheet>
    );
  }

  // Ce qu'on colle dans une conversation : tout, ou sans la mission en cours.
  // La question se pose à chaque fois : la réponse dépend d'où l'on colle.
  function CopySheet({ rows, onCopy, onClose }) {
    const size = (list) => {
      const rules = list.filter((r) => isRule(r.key)).length, own = list.length - rules;
      return [own ? tie(fmt.plural(own, "champ")) : null, rules ? tie(fmt.plural(rules, "règle de tri", "règles de tri")) : null].filter(Boolean).join(" et ") + `, environ ${tie(fmt.n(tokensOf(list)) + " jetons")}.`;
    };
    const light = rows.filter((r) => !MISSION.has(r.key)), out = rows.filter((r) => MISSION.has(r.key)).map((r) => `«\u00a0${labelOf(r.key)}\u00a0»`);
    return (
      <Sheet open onClose={onClose} title="Copier pour Claude" size="sm">
        <List>
          <Row title="Tout" meta={size(rows)} trail={<Icon name="copy" size={20} />} onClick={() => onCopy(rows, "general")} />
          {out.length && light.length ? <Row title="Sans la mission en cours" meta={`Laisse de côté ${listed(out)}. Reste ${size(light)}`} trail={<Icon name="copy" size={20} />} onClick={() => onCopy(light, "mission")} /> : null}
        </List>
      </Sheet>
    );
  }

  // ── L'onglet ──────────────────────────────────────────────────────────
  function PanelProfile() {
    const PD = window.PROFILE_DATA;
    const beside = useRoom() >= 3;   // dès 1 080 px, deux colonnes larges
    const [, draw] = useState(0);
    const rows = PD._raw || [], history = PD._history || [], pledges = PD._commitments || [];
    const [gone, setGone] = useState({});               // gestes faits ici, par engagement : { was, place, said, busy }
    const [confirmed, setConfirmed] = useState(null);   // dates d'avant « Tout est encore juste »
    // Champs ouverts en correction : clé, nombre de fois. Ceux qu'on avait commencés
    // le sont d'office.
    const [editing, setEditing] = useKept("profile.editing", () => Object.fromEntries(Object.keys(held()).filter((key) => !isRule(key)).map((key) => [key, 0])));
    const opened = useRef(null);                        // le dernier ouvert à la main
    const [adding, setAdding] = useState(() => NEW in held());        // formulaire d'un champ de plus
    const [busy, setBusy] = useState(null);             // "confirm" ou "export"
    const [sheet, setSheet] = useKept("profile.sheet", null);         // { kind: "pledge" | "rule", id }
    const [asking, setAsking] = useState(null);         // "copy", ou "pledge" pour un engagement de plus
    const [versions, setVersions] = useState(null);     // champ dont on lit les versions
    const aim = useAim();

    const put = (part) => { Object.assign(PD, part); draw((n) => n + 1); };
    const putRows = (list) => put({ _raw: list, _values: Object.fromEntries(list.map((r) => [r.key, r.value])) });
    const closeSheet = () => { setSheet(null); setAsking(null); };
    const putPledge = (id, part) => put({ _commitments: PD._commitments.map((p) => (p.id === id ? { ...p, ...part } : p)) });

    const known = readRows(rows, history), versionCount = (key) => versionsOf(history, key).length;
    const rank = (key) => { const i = ORDER.indexOf(key); return i < 0 ? ORDER.length : i; };
    const inOrder = (a, b) => rank(a.key) - rank(b.key) || labelOf(a.key).localeCompare(labelOf(b.key), "fr");
    const fields = known.filter((r) => r.value && !isRule(r.key)).sort(inOrder), rules = known.filter((r) => isRule(r.key));
    const filled = new Set(fields.map((r) => r.key));
    const blanks = [...new Set([...WANTED, ...known.map((r) => r.key)])].filter((key) => !filled.has(key) && !isRule(key)).map((key) => ({ key, value: "" })).sort(inOrder);
    const old = fields.filter((r) => r.stale), late = pledges.filter(isLate).length, { title, common } = ageOf(fields);

    // ── Gestes ──────────────────────────────────────────────────────────
    async function save(key, value) {
      const row = PD._raw.find((r) => r.key === key), before = String((row && row.value) || "").trim();
      if (row && value === before) await redate([{ keys: [key], updated_at: new Date().toISOString() }]);
      else {
        const { updated_at } = await window.cockpitDataLoader.saveProfileField(key, value);
        put({ _history: [{ id: "ici-" + updated_at, field_key: key, changed_at: updated_at, value_before: before, value_after: value }, ...(PD._history || [])] });
      }
      setConfirmed(null);
      track("profile_field_saved", { key });
      toast(value === before ? "Confirmé" : "Enregistré");
    }
    // Confirmer n'envoie que des dates : un texte corrigé entre-temps sur un
    // autre appareil n'est pas réécrit, c'est lui qui revient à l'écran.
    async function redate(groups) {
      const back = (await Promise.all(groups.map(({ keys, updated_at }) => send("user_profile?" + whereKeys(keys), "PATCH", { updated_at })))).flat();
      const next = {};
      groups.forEach(({ keys, updated_at }) => keys.forEach((key) => { next[key] = { updated_at, ...back.find((r) => r && r.key === key) }; }));
      putRows(PD._raw.map((r) => (next[r.key] ? { ...r, ...next[r.key] } : r)));
    }
    async function confirm(groups, undo) {
      if (busy) return;
      setBusy("confirm");
      try { await redate(groups); setConfirmed(undo); aim("confirm"); } catch {
        toast("Dates inchangées : la base n'a pas répondu.", { kind: "error" });
        readFields().then(putRows, () => {});   // une partie a pu passer : l'écran suit la base
      }
      setBusy(null);
    }
    function confirmAll() {
      const keys = old.map((r) => r.key);
      confirm([{ keys, updated_at: new Date().toISOString() }], byDate(rows.filter((r) => keys.includes(r.key))));
    }

    const edit = (key) => { opened.current = key; setEditing((e) => ({ ...e, [key]: (e[key] || 0) + 1 })); };
    const closeEditor = (key) => { setEditing(({ [key]: closed, ...others }) => others); aim("field:" + key); };
    function openTwin(key, typed) {
      hold(key, joined((known.find((r) => r.key === key) || { value: "" }).value, held()[key], typed));
      setAdding(false);
      if (isRule(key)) { opened.current = key; setSheet({ kind: "rule", id: key }); } else edit(key);
    }

    const aimAt = (id, status) => aim(isClosed({ status }) ? "closed" : "pledge:" + id);
    async function savePledge(payload, id) {
      const back = await sendPledge(payload, id);
      if (id) { putPledge(id, { ...payload, ...back }); setGone(({ [id]: settled, ...others }) => others); } else put({ _commitments: back ? [...pledges, back] : await readPledges() });
      closeSheet();
      if (id || back) aimAt(id || back.id, payload.status);
      toast(id ? "Enregistré" : "Engagement ajouté");
    }
    // Clore, repousser, archiver : l'effet se voit sur la ligne, avec de quoi
    // revenir à ce qu'elle était avant le premier geste.
    async function gesture(item, patch, said) {
      const first = gone[item.id], was = { ...Object.fromEntries(Object.keys(patch).map((k) => [k, item[k] ?? null])), ...(first && first.was) };
      try { await sendPledge(patch, item.id); } catch { toast(UNCHANGED, { kind: "error" }); return false; }
      putPledge(item.id, patch);
      setGone((g) => ({ ...g, [item.id]: { was, said, place: first ? first.place : item.deadline } }));
      setSheet(null);
      aim("undo:" + item.id);
      return true;
    }
    async function undo({ id }) {
      const { was } = gone[id], mark = (on) => setGone((g) => ({ ...g, [id]: { ...g[id], busy: on } }));
      mark(true);
      try { await sendPledge(was, id); } catch { mark(false); toast(UNCHANGED, { kind: "error" }); return; }
      putPledge(id, was);
      setGone(({ [id]: undone, ...others }) => others);
      aimAt(id, was.status);
    }

    async function copyAll(list, mission) {
      if (!(await copy(list.map((r) => `${r.key}: ${r.value}`).join("\n"), "Contexte copié"))) return;
      track("profile_payload_copied", { mission });
      closeSheet();
    }
    // Tout est relu au moment d'exporter. Une relecture qui échoue est nommée, dans le
    // message et dans le fichier, où restent les lignes de l'écran.
    async function exportAll() {
      if (busy) return;
      setBusy("export");
      const parts = await Promise.allSettled([readFields(), readPledges(), readHistory()]), missing = notRead(parts);
      const [fresh, commitments, past] = [rows, pledges, history].map((here, i) => parts[i].value || here);
      const user_profile = fresh.filter((r) => !isTechnical(r.key)), exported_at = new Date().toISOString();
      const file = { exported_at, ...(missing.length ? { missing } : null), user_profile, commitments, history: past.filter((h) => !isTechnical(h.field_key)) };
      download(`profile_export_${exported_at.slice(0, 10)}.json`, JSON.stringify(file, null, 2), "application/json");
      track("profile_exported", { fields: user_profile.length });
      if (missing.length) toast(`Export incomplet\u00a0: la base n'a pas répondu pour ${listed(missing)}. Le fichier reprend ce qui est à l'écran.`, { kind: "error" }); else toast("Profil exporté");
      setBusy(null);
    }

    // Ce que la base n'a pas rendu n'est pas vide : ne rien en affirmer. La
    // coque dit ce qui manque.
    const unread = window.cockpitDataLoader.unread("profile").join(" ");
    const news = [
      old.length ? fmt.plural(old.length, "champ") + " à relire" : fields.length ? "Profil à jour" : "Rien d'écrit pour l'instant",
      late ? fmt.plural(late, "engagement en retard", "engagements en retard") : pledges.some(isOpen) ? "aucun engagement en retard" : null,
    ].filter(Boolean).map(tie).join(", ");
    const pledge = asking === "pledge" ? {} : sheet && sheet.kind === "pledge" ? pledges.find((p) => p.id === sheet.id) : null;
    const rule = sheet && sheet.kind === "rule" ? rules.find((r) => r.key === sheet.id) : null;
    // Page large : les règles de tri tiennent sous les engagements, et la fiche
    // reste au profil.
    const sorting = rules.length ? (
      <Section title="Règles de tri">
        <List>{rules.map((r) => <Row key={r.key} title={labelOf(r.key)} meta={[r.value ? fmt.plural(wordsIn(r.value), "mot") : "Vide", r.at && !/historique/.test(unread) ? "changé le " + tie(dateOf(r.at)) : null].filter(Boolean).join(", ")} trail={<Icon name="chevron_right" size={18} />} onClick={() => setSheet({ kind: "rule", id: r.key })} />)}</List>
      </Section>
    ) : null;
    return (
      <Page className="is-split pf">
        <Band>
          <Head title="Mon profil" meta={news} />
          {/engagement/.test(unread) && !pledges.length ? null
            : <Pledges list={pledges} gone={gone} onOpen={(id) => setSheet({ kind: "pledge", id })} onAdd={() => setAsking("pledge")} onUndo={undo} />}
          {beside ? sorting : null}
        </Band>

        <Band on="paper" className="pf-read">
          <Section title={title || "Ce que Claude sait de toi"} note={title ? "Ce que Claude sait de toi" : null} actions={fields.length || rules.length ? (
            <>
              {confirmed ? <Btn icon="undo" busy={busy === "confirm"} data-at="confirm" onClick={() => confirm(confirmed, null)}>Annuler</Btn>
                : old.length ? <Btn kind="solid" icon="check" className="pf-confirm" busy={busy === "confirm"} data-at="confirm" onClick={confirmAll}>{old.length === fields.length ? "Tout est encore juste" : old.length > 1 ? `Ces ${old.length} champs sont encore justes` : "Ce champ est encore juste"}</Btn> : null}
              <Btn icon="copy" aria-label="Copier pour Claude" onClick={() => setAsking("copy")}>Copier</Btn>
            </>
          ) : null}>
            <ul className="pf-fields">
              {[...fields, ...blanks].map((r) => (
                <ProfileField key={r.key} row={r} age={ownAge(r, common)} versions={versionCount(r.key)} onVersions={() => setVersions(r.key)} onEdit={() => edit(r.key)} editor={r.key in editing ? (
                  <TextEditor key={editing[r.key]} name={r.key} label={labelOf(r.key)} value={r.value} stale={r.stale} focus={opened.current === r.key}
                    onCancel={() => closeEditor(r.key)} onSave={async (text) => { await save(r.key, text); closeEditor(r.key); }} />
                ) : null} />
              ))}
            </ul>
            {adding ? (
              <NewField taken={[...known, ...blanks].map((r) => r.key)} onOpen={openTwin} onCancel={() => { setAdding(false); aim("add"); }}
                onSave={async (key, text) => { await save(key, text); setAdding(false); aim("field:" + key); }} />
            ) : <Btn kind="bare" icon="plus" className="pf-add" data-at="add" onClick={() => { setAdding(true); aim("new-name"); }}>Ajouter un champ</Btn>}
          </Section>
          {beside ? null : sorting}
          {rows.length || pledges.length ? <Btn icon="download" busy={busy === "export"} onClick={exportAll}>Exporter en JSON</Btn> : null}
        </Band>

        {pledge ? <PledgeSheet key={pledge.id || "nouveau"} item={pledge} onClose={closeSheet} onSave={savePledge} onGesture={(patch, said) => gesture(pledge, patch, said)} /> : null}
        {rule ? <RuleSheet key={rule.key} row={rule} asked={opened.current === rule.key} versions={versionCount(rule.key)} onVersions={() => setVersions(rule.key)} onClose={closeSheet} onSave={async (text) => { await save(rule.key, text); closeSheet(); }} /> : null}
        {asking === "copy" ? <CopySheet rows={[...fields, ...rules.filter((r) => r.value)]} onCopy={copyAll} onClose={closeSheet} /> : null}
        {versions ? <VersionsSheet name={versions} list={versionsOf(history, versions)} onClose={() => setVersions(null)} /> : null}
      </Page>
    );
  }

  window.PanelProfile = PanelProfile;
})();
