// cockpit/components-ticket.jsx
// La fenêtre où l'on écrit : titre, description, libellés, et des notes si on
// les demande. Le Carnet d'idées s'en sert (window.TicketModal) ; elle convient
// à tout objet { title, description, labels, notes }.
//
//   <TicketModal open mode="create" | "edit" title="Modifier l'idée"
//     initial={{ title, description, labels, notes }} withNotes
//     focus="description" labelSuggestions={["jarvis"]} draftKey="edit:42"
//     onSave={async (ticket) => { … }} onCancel={() => fermer()} />
//
// draftKey nomme la fenêtre : le texte qu'on y laisse sans l'enregistrer est
// repris quand on rouvre celle du même nom.
//
// onSave lève une erreur au message lisible : la fenêtre reste ouverte avec son
// texte et l'affiche ; si on l'a fermée entre-temps, un message le dit.
// Le bouton qui enregistre est en haut : au téléphone, le clavier couvrirait un
// pied de fenêtre. Fermer avec un texte non enregistré se demande ici même, au
// pied ; insister ferme et garde le texte pour la prochaine fois. Seul « Fermer
// sans enregistrer » l'efface.
(function () {
  const { useState, useEffect, useLayoutEffect, useRef } = React;
  const { toast, Sheet, Field, Btn, Chips, Chip, Notice } = window.UI;
  const Ico = window.Icon;

  const TITLE_MAX = 200;
  const norm = (s) => window.cockpitNav.normalizeIdeaLabel(s);
  const cloneTicket = (t) => ({
    title: String((t && t.title) || ""),
    description: String((t && t.description) || ""),
    labels: t && Array.isArray(t.labels) ? [...t.labels] : [],
    notes: String((t && t.notes) || ""),
  });
  const atEnd = (el) => { el.focus(); el.setSelectionRange(el.value.length, el.value.length); };

  // ── Le texte pas encore enregistré ────────────────────────────────────
  // Changer d'onglet par la palette, ou voir le téléphone fermer l'application,
  // ne le perd pas. Les cinq dernières fenêtres quittées ainsi, pas plus : un
  // texte oublié finit par laisser sa place.
  const DRAFTS = "ticket.drafts";
  const DRAFTS_MAX = 5;
  const drafts = () => {
    try { const all = JSON.parse(localStorage.getItem(DRAFTS)); return all && typeof all === "object" ? all : {}; } catch { return {}; }
  };
  const readDraft = (key) => { const kept = key && drafts()[key]; return kept ? { ...cloneTicket(kept), ...(kept.from ? { from: cloneTicket(kept.from) } : {}) } : null; };
  // Ce texte, repris face à la version d'aujourd'hui (`now`) : un champ laissé intact
  // la suit, un champ retouché reste. `moved` : elle a changé sous un champ retouché.
  const resume = ({ from, ...kept }, now) => {
    const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
    const ticket = {}, base = {};
    let moved = false;
    for (const key of Object.keys(now)) {
      const intact = !!from && same(kept[key], from[key]), clash = !!from && !intact && !same(now[key], from[key]) && !same(now[key], kept[key]);
      ticket[key] = intact ? now[key] : kept[key];
      base[key] = clash ? from[key] : now[key];
      moved = moved || clash;
    }
    return { ticket, base, moved };
  };
  const writeDraft = (key, ticket) => {
    const { [key]: was, ...others } = drafts();
    if (!key || (!was && !ticket)) return;
    const next = Object.entries(ticket ? { ...others, [key]: ticket } : others).slice(-DRAFTS_MAX);
    try { localStorage.setItem(DRAFTS, JSON.stringify(Object.fromEntries(next))); } catch {}
  };

  // ── Les champs ────────────────────────────────────────────────────────
  // Champ des libellés. Virgule, Tab ou Entrée valide celui qu'on tape ; Retour
  // arrière dans le champ vide retire le dernier. La virgule est lue dans le
  // texte, pas au clavier : une liste collée est découpée elle aussi.
  // Field lui passe id et aria-*, qui vont au champ de saisie.
  function LabelField({ value, onChange, draft, onDraft, readOnly, ...field }) {
    const input = useRef(null);
    const add = (text) => {
      const more = [...new Set(text.split(/[,;]/).map(norm))].filter((l) => l && !value.includes(l));
      if (more.length) onChange([...value, ...more]);
    };
    const type = (text) => {
      const cut = Math.max(text.lastIndexOf(","), text.lastIndexOf(";"));
      if (cut >= 0) add(text.slice(0, cut));
      onDraft(text.slice(cut + 1).trimStart());
    };
    const onKeyDown = (e) => {
      if (e.nativeEvent.isComposing || e.ctrlKey || e.metaKey) return;
      if (e.key === "Enter" || (e.key === "Tab" && !e.shiftKey && norm(draft))) {
        e.preventDefault();
        add(draft);
        onDraft("");
      } else if (e.key === "Backspace" && !draft && value.length) {
        e.preventDefault();
        onChange(value.slice(0, -1));
      }
    };
    const drop = (l) => { onChange(value.filter((x) => x !== l)); input.current.focus(); };
    return (
      <div className="u-input tk-labels" onClick={(e) => { if (e.target === e.currentTarget) input.current.focus(); }}>
        {value.map((l) => (
          <span key={l} className="u-tag tk-label">
            <span>{l}</span>
            <button type="button" aria-label={`Retirer ${l}`} disabled={readOnly} onClick={() => drop(l)}><Ico name="x" size={14} /></button>
          </span>
        ))}
        <input ref={input} type="text" value={draft} readOnly={readOnly} onChange={(e) => type(e.target.value)} onKeyDown={onKeyDown}
          placeholder={value.length ? undefined : "Virgule ou Entrée pour valider"}
          autoComplete="off" autoCapitalize="none" spellCheck={false} enterKeyHint="done" {...field} />
      </div>
    );
  }

  function TicketWindow({ mode, initial, title, onSave, onCancel, labelSuggestions, withNotes, focus, draftKey }) {
    const [first] = useState(() => cloneTicket(initial));
    const [back] = useState(() => { const kept = readDraft(draftKey); return kept && resume(kept, first); });
    const [ticket, setTicket] = useState(back ? back.ticket : first);
    const [draft, setDraft] = useState("");
    const [saving, setSaving] = useState(false);
    const [untitled, setUntitled] = useState(false);
    const [error, setError] = useState(null);
    const [leaving, setLeaving] = useState(false);   // on a demandé à fermer
    const titleRef = useRef(null), textRef = useRef(null), askRef = useRef(null);
    const field = useRef(null), gone = useRef(false);   // le dernier champ touché ; la fenêtre est fermée

    const pending = norm(draft);
    const labels = pending && !ticket.labels.includes(pending) ? [...ticket.labels, pending] : ticket.labels;
    const dirty = JSON.stringify(ticket) !== JSON.stringify(first) || !!pending;
    useEffect(() => { writeDraft(draftKey, dirty ? { ...ticket, labels, from: back ? back.base : first } : null); }, [ticket, pending]);
    const set = (key) => (value) => {
      setTicket((t) => ({ ...t, [key]: value }));
      setLeaving(false);
      if (key === "title") setUntitled(false);
    };

    // La fenêtre s'ouvre pendant l'effet de Sheet : le curseur se pose après
    // elle. Au doigt, modifier n'appelle pas le clavier, on relit d'abord.
    useLayoutEffect(() => {
      const mouse = window.matchMedia("(hover: hover) and (pointer: fine)").matches;
      if (focus === "description") atEnd(textRef.current);
      else if (mode !== "edit" || mouse) atEnd(titleRef.current);
      gone.current = false;
      return () => { gone.current = true; };
    }, []);

    const commit = async () => {
      if (saving) return;
      const clean = {
        title: ticket.title.replace(/\s+/g, " ").trim(),
        description: ticket.description.trim(),
        labels,
      };
      if (withNotes) clean.notes = ticket.notes.trim();
      if (!clean.title) { setUntitled(true); titleRef.current.focus(); return; }
      if (mode === "edit" && !dirty) { onCancel(); return; }
      setSaving(true);
      setError(null);
      try {
        await onSave(clean); // c'est l'appelant qui ferme la fenêtre
        writeDraft(draftKey, null);
      } catch (e) {
        const said = (e && e.message) || "Rien n'est enregistré.";
        if (gone.current) toast(`${said} Ton texte est gardé.`, { kind: "error", duration: 8000 });
        setError(said);
        setSaving(false);
      }
    };
    const close = () => { if ((dirty || saving) && !leaving) setLeaving(true); else onCancel(); };
    // La question prend le curseur : au téléphone, le clavier la couvrirait.
    useEffect(() => { if (leaving && askRef.current) askRef.current.focus(); }, [leaving, saving]);
    const stay = () => { setLeaving(false); (field.current || titleRef.current).focus(); };

    // Ctrl+Entrée enregistre d'où que l'on soit dans la fenêtre, Échap demande à
    // fermer ; sauf si une autre est passée devant (la palette), qui a la main.
    // Échap est pris au clavier : au second d'affilée, le navigateur fermerait la
    // fenêtre sans rien demander.
    const live = useRef({});
    live.current = { commit, close };
    useEffect(() => {
      const onKey = (e) => {
        const saves = e.key === "Enter" && (e.ctrlKey || e.metaKey);
        if (e.isComposing || !(saves || e.key === "Escape")) return;
        const front = [...document.querySelectorAll("dialog[open]")].pop();
        if (!front || !front.contains(titleRef.current)) return;
        e.preventDefault();
        if (saves) live.current.commit(); else live.current.close();
      };
      window.addEventListener("keydown", onKey, true);
      return () => window.removeEventListener("keydown", onKey, true);
    }, []);

    const word = mode === "edit" ? "Enregistrer" : "Noter";
    const offers = labelSuggestions.filter((l) => !ticket.labels.includes(l) && (!pending || l.startsWith(pending))).slice(0, 6);
    return (
      <Sheet open onClose={close} size="full" on="paper" className="tk" title={title || (mode === "edit" ? "Modifier" : "Nouvelle idée")}
        actions={<Btn kind={leaving && !saving ? "quiet" : "solid"} busy={saving} onClick={commit} title="Ctrl+Entrée">{word}</Btn>}
        footer={!leaving ? null : saving ? <p className="tk-leave" role="status">Enregistrement en cours. La fenêtre se ferme juste après.</p> : (
          <>
            <p className="tk-leave" role="alert">Ton texte n'est pas enregistré.</p>
            <Btn ref={askRef} kind="solid" onClick={commit}>{word}</Btn>
            <Btn onClick={() => { writeDraft(draftKey, null); onCancel(); }}>Fermer sans enregistrer</Btn>
            <Btn onClick={stay}>Continuer</Btn>
          </>
        )}>
        <form className="tk-form" onSubmit={(e) => { e.preventDefault(); commit(); }} onFocus={(e) => { if (/^(TEXTAREA|INPUT)$/.test(e.target.tagName)) field.current = e.target; }}>
          {error ? <Notice tone="bad" title={error} /> : back && dirty ? <Notice title="Ton texte est repris. Il n'est pas encore enregistré.">{back.moved ? "L'idée a changé entre-temps\u00a0: enregistrer la remplacera." : null}</Notice> : null}
          <Field label="Titre" error={untitled ? "Donne un titre à cette idée." : null}>
            <textarea ref={titleRef} className="u-area tk-title" rows={1} maxLength={TITLE_MAX} readOnly={saving} enterKeyHint="next"
              value={ticket.title} onChange={(e) => set("title")(e.target.value.replace(/\n/g, " "))}
              onKeyDown={(e) => { if (e.key === "Enter" && !e.ctrlKey && !e.metaKey && !e.nativeEvent.isComposing) { e.preventDefault(); atEnd(textRef.current); } }} />
          </Field>
          <Field label="Description">
            <textarea ref={textRef} className="u-area tk-text" readOnly={saving} value={ticket.description} onChange={(e) => set("description")(e.target.value)} />
          </Field>
          {withNotes ? (
            <Field label="Notes">
              <textarea className="u-area" readOnly={saving} value={ticket.notes} onChange={(e) => set("notes")(e.target.value)} placeholder="Sources, remarques, suites" />
            </Field>
          ) : null}
          <div className="tk-class">
            <Field label="Libellés">
              <LabelField value={ticket.labels} onChange={set("labels")} draft={draft} onDraft={(v) => { setDraft(v); setLeaving(false); }} readOnly={saving} />
            </Field>
            {offers.length ? (
              <Chips label="Libellés déjà utilisés">
                {offers.map((l) => <Chip key={l} icon="plus" onClick={() => { set("labels")([...ticket.labels, l]); setDraft(""); }}>{l}</Chip>)}
              </Chips>
            ) : null}
          </div>
        </form>
      </Sheet>
    );
  }

  // Une fenêtre neuve à chaque ouverture : rien ne reste de la précédente.
  function TicketModal({ open, mode = "create", labelSuggestions = [], ...rest }) {
    return open ? <TicketWindow mode={mode} labelSuggestions={labelSuggestions} {...rest} /> : null;
  }

  window.TicketModal = TicketModal;
})();
