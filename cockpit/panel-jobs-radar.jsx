// cockpit/panel-jobs-radar.jsx
// Jobs : les offres que le radar ramène le lundi, le mercredi et le vendredi.
// Deux questions : lesquelles dois-je trancher, et que vaut celle-ci ? La liste
// est sur la tôle ; l'offre choisie s'ouvre sur la fiche, à droite dès qu'il y a
// la place, par-dessus la liste sinon.
//
// Un geste par offre, « J'ai postulé » ou « Pas pour moi », puis la suivante
// arrive. Un geste s'applique aussitôt, s'écrit en base et s'annule ; si
// l'écriture échoue, l'offre revient à son état d'avant, le texte saisi aussi,
// et aucun événement ne part. Zones, textes et calculs :
// cockpit/lib/jobs-view.js, testé par tests/test_jobs_view.mjs. Ce rendu :
// tests/smoke_jobs_panel.mjs.
(function () {
  const { useState, useEffect, useMemo, useRef } = React;
  const {
    cx, fmt, toTop, toast, track, clip, useKept, useMedia, useRoom, useKeys, Split, Head, Section, Glass, Lamps, Lamp, Strips, Strip, List, Row, Facts, Lines, Bars, Tip,
    Btn, Rest, Ext, Chip, Chips, Search, Select, Field, More, Sheet, Empty, Notice,
  } = window.UI;
  const V = window.jobsView;
  const Ico = window.Icon;

  // ── Écritures ─────────────────────────────────────────────────────────
  // Ce que cet écran a le droit d'écrire sur une offre ; le reste appartient
  // au radar.
  const WRITABLE = ["status", "user_notes", "user_verdict", "user_verdict_reason", "user_verdict_at", "closed_at", "applied_at", "last_followup_at", "followup_count"];
  // `only` : une condition sur l'état en base. L'onglet a pu être ouvert avant une
  // candidature notée sur un autre appareil : un lot ne la range pas avec le reste.
  // Rend les offres vraiment écrites.
  async function writeJobs(ids, patch, only) {
    const safe = Object.fromEntries(Object.entries(patch).filter(([key]) => WRITABLE.includes(key)));
    const list = ids.map(encodeURIComponent);
    const rows = await window.sb.write("PATCH", "jobs?id=" + (list.length === 1 ? "eq." + list[0] : `in.(${list.join(",")})`) + (only ? "&" + only : "") + "&select=id", safe);
    const wrote = only ? ids.filter((id) => rows.some((r) => String(r.id) === String(id))) : ids;
    // Le chargeur garde les offres lues : sans cet oubli, une offre écartée
    // reviendrait en rouvrant l'onglet.
    if (window.cockpitDataLoader) window.cockpitDataLoader.invalidateCache("jobs_");
    window.JOBS_DATA.offers = V.applyPatchList(window.JOBS_DATA.offers, wrote.map((id) => ({ id, patch })));
    draw();
    return wrote;
  }
  // L'écran montre les offres lues (window.JOBS_DATA) et, posés dessus, les gestes en
  // route vers la base (`sending`) : une relecture finie avant eux ne les défait pas,
  // et un refus de la base n'emporte que le sien.
  const sending = new Set();
  const loadedOffers = () => V.applyPatchList((window.JOBS_DATA || {}).offers, [...sending]);
  async function patchJobs(ids, patch) {
    const mine = ids.map((id) => ({ id, patch }));
    mine.forEach((x) => sending.add(x));
    draw();
    try { await writeJobs(ids, patch); } finally { mine.forEach((x) => sending.delete(x)); draw(); }
  }
  // Redessine l'onglet à l'écran : un « Annuler » touché après l'avoir quitté puis
  // rouvert vient de celui d'avant.
  let draw = () => {};
  // Ferme le message laissé en bas de l'écran : au téléphone, il couvrirait celui du
  // geste suivant, « Annuler » compris. Une erreur y reste.
  let clearLow = () => {};

  // ── Mémoire de l'appareil ─────────────────────────────────────────────
  const recall = (key) => { try { return localStorage.getItem(key); } catch { return null; } };
  const keep = (key, value) => { try { localStorage.setItem(key, value); } catch {} };
  const FILTERS_KEY = "jr.filters.v1", APPS_KEY = "jr.apps.open.v1", FOCUS_KEY = "jobs-focus";
  const NO_FILTER = { scoreFilter: "all", catFilter: "all", remoteFilter: "all", statusFilter: "active", freshFilter: "all", sort: "score" };
  function storedFilters() {
    let raw = {};
    try { raw = V.normalizeStoredFilters(JSON.parse(recall(FILTERS_KEY) || "{}")); } catch {}
    return Object.fromEntries(Object.entries(NO_FILTER).map(([key, none]) => [key, raw[key] || none]));
  }
  // La visite est datée à chaque ouverture (le Brief la lit aussi) ; celle
  // d'avant compte jusqu'à minuit, même si l'onglet est rouvert dix fois.
  function openVisit(nowMs) {
    const visit = V.storedVisit(recall, nowMs);
    keep(V.VISIT_KEY, JSON.stringify(visit));
    keep(V.LAST_VISIT_KEY, new Date(nowMs).toISOString());
    return visit.prev;
  }

  // ── Mots ──────────────────────────────────────────────────────────────
  const waits = (o) => V.isUndecided(o) && !o.closed_at;
  const words = (...parts) => parts.filter(Boolean).join(", ");
  const scoreOf = (o) => fmt.n(o.score_total, 1);
  const jobKey = (o) => String(o.id).slice(0, 64);
  // Dans une liste : l'estimation pour toi, ou la fourchette de l'annonce quand
  // l'estimation en sort.
  const amount = (o) => { const pay = V.payOf(o); return (!V.payBeyond(pay) && V.payTarget(pay)) || V.payRange(pay); };
  const onDay = (iso) => (iso ? ` le ${fmt.dayShort(iso)}` : "");
  // Le second toucher d'un double toucher tomberait sur ce qui vient d'arriver
  // sous le doigt : l'offre suivante, une raison. Safari ne numérote pas les
  // clics d'un double toucher : on compte le temps. `arm` lance le délai, `once`
  // l'attend ; au clavier (detail à 0), rien n'est ralenti.
  let touched = -1000;
  const byHand = (e) => !!e && e.detail !== 0;
  const arm = (fn) => (e) => { if (byHand(e)) touched = e.timeStamp; fn(e); };
  const once = (fn) => (e) => {
    if (!byHand(e) || e.timeStamp - touched > 450) arm(fn)(e);
    else if (e.preventDefault) e.preventDefault();
  };

  // ── Filtres ───────────────────────────────────────────────────────────
  const CHOICES = [
    ["scoreFilter", "Score", [["all", "Tous les scores"], ["hot", "Score 7 et plus"], ["mid", "Score de 5 à 7"], ["low", "Score sous 5"]]],
    ["catFilter", "Rôle", [["all", "Tous les rôles"], ...V.ROLE_FAMILIES.map((r) => [r.id, r.label])]],
    ["remoteFilter", "Lieu", [["all", "Tous les lieux"], ["remote", "À distance"]]],
    ["freshFilter", "Repérée", [["all", "Toutes les dates"], ["24h", "Aujourd'hui"], ["7j", "7 derniers jours"]]],
    ["statusFilter", "Statut", [["active", "Ouvertes"], ["closed", "Clôturées"], ["all", "Tous les statuts"]]],
    ["sort", "Tri", [["score", "Triées par score"], ["recent", "Triées par date"]]],
  ];
  // Au doigt, tant qu'un mot est tapé, seuls restent les choix déjà faits : trois
  // rangées de menus cachaient le premier résultat derrière le clavier.
  function Filters({ filters, onFilter, query, onQuery }) {
    const few = useMedia("(pointer: coarse)") && !!query.trim();
    return (
      <div className="jr-filters" id="jr-filtres">
        <Search value={query} onChange={onQuery} label="Chercher une offre" placeholder="Poste, employeur, résumé" />
        {CHOICES.filter(([key, , options]) => !few || filters[key] !== options[0][0]).map(([key, label, options]) => (
          <Select key={key} label={label} value={filters[key]} onChange={(value) => onFilter({ [key]: value })} options={options.map(([value, text]) => ({ value, label: text }))} />
        ))}
      </div>
    );
  }

  // ── Listes ────────────────────────────────────────────────────────────
  // Une offre en bande : score, poste, employeur, paie et, à droite, une seule
  // mesure pour toute la liste : le délai avant de sortir de la liste à trancher,
  // ailleurs l'âge. Une offre archivée, ou un poste déjà traité sous une autre
  // annonce, le dit à la place.
  function OfferStrip({ offer, who, on, fresh, twin, leaving, onClick }) {
    const pay = amount(offer), fate = V.fateOf(offer), done = fate ? null : V.twinWord(twin);
    return (
      <Strip lead={scoreOf(offer)} title={V.titleOf(offer)} on={on} dim={!!(fate || done)} onClick={arm(onClick)} className={!done && leaving && V.daysLeft(offer) <= 3 ? "is-soon" : undefined}
        meta={<><span className="jr-company">{who(offer)}</span>{pay ? <span>{pay}</span> : null}{fresh ? <span>nouvelle</span> : null}</>}
        trail={fate ? fate.word : done || (leaving ? V.leaveLabel(offer) : V.dayWord(offer.seen_days_ago))} />
    );
  }
  function OfferRow({ offer, onClick, ...row }) {
    return <Row lead={<span className="jr-score">{scoreOf(offer)}</span>} title={V.titleOf(offer)} onClick={arm(onClick)} {...row} />;
  }
  // Section repliée à toutes les largeurs ; son contenu n'existe qu'ouverte.
  // `within` : dans une fiche, sous le titre de celle-ci.
  function Fold({ id, title, count, note, open, onToggle, within, children }) {
    const H = within ? "h3" : "h2";
    return (
      <details id={id} className="u-section u-fold" open={open}>
        <summary className="u-section-head" onClick={(e) => { e.preventDefault(); onToggle(!open); }}>
          <div className="u-section-text">
            <H className="u-h2">{title}{count !== undefined ? <> <span className="u-count">{fmt.n(count)}</span></> : null}</H>
            {note ? <p className="u-note">{note}</p> : null}
          </div>
          <Ico name="chevron_down" size={20} className="u-fold-mark" />
        </summary>
        {open ? <div className="u-fold-body">{children}</div> : null}
      </details>
    );
  }

  // Un même geste sur plusieurs offres : tout est coché, on décoche les
  // exceptions, et le lot entier s'annule. La fenêtre ne se ferme qu'une fois le
  // lot écrit : après un échec, les cases sont comme on les a laissées.
  function Batch({ late, items, who, nowMs, onConfirm, onClose }) {
    const [off, setOff] = useState(() => new Set());
    const [busy, setBusy] = useState(false);
    const flip = (id) => setOff((prev) => { const next = new Set(prev); if (!next.delete(id)) next.add(id); return next; });
    const chosen = items.filter((o) => !off.has(o.id));
    const confirm = async () => { setBusy(true); await onConfirm(chosen); setBusy(false); };
    return (
      <Sheet open onClose={onClose} title={late ? "Écarter en lot" : "Classer sans réponse"}
        meta={late ? "Archivées sans avis : le radar n'en tire rien. Décoche celles à garder." : `Aucune nouvelle depuis plus de ${V.STALE_DAYS} jours. Décoche les exceptions.`}
        footer={<><Btn onClick={onClose}>Annuler</Btn><Btn kind="solid" busy={busy} disabled={!chosen.length} onClick={once(confirm)}>{late ? `Écarter ${fmt.plural(chosen.length, "offre")}` : `Classer ${fmt.plural(chosen.length, "candidature")}`}</Btn></>}>
        <ul className="jr-batch">
          {items.map((o) => (
            <li key={o.id}>
              <label className="u-check">
                <input type="checkbox" checked={!off.has(o.id)} onChange={() => flip(o.id)} />
                {late ? <span className="jr-score">{scoreOf(o)}</span> : null}
                <span><strong>{V.titleOf(o)}</strong><span className="u-note">{words(who(o), late ? V.dayWord(o.seen_days_ago) : V.applicationAgeLabel(o, nowMs))}</span></span>
              </label>
            </li>
          ))}
        </ul>
      </Sheet>
    );
  }

  // ── La fiche d'une offre ──────────────────────────────────────────────
  // « Pas pour moi » demande une raison : le radar s'en sert pour se recaler. Une
  // raison tranche ; la précision, facultative, s'écrit avant et part avec, ou
  // suffit. « Lien mort » est à part : il clôture l'offre et n'est pas un avis.
  function WhyNot({ free, onFree, onReason, onDead, onCancel }) {
    return (
      <div className="jr-whynot" role="group" aria-label="Pourquoi pas pour toi ?" onKeyDown={(e) => { if (e.key === "Escape") { e.preventDefault(); onCancel(); } }}>
        <div className="jr-whynot-head"><p className="u-h3">Pourquoi pas pour toi ?</p><Btn kind="bare" size="sm" onClick={arm(onCancel)}>Annuler</Btn></div>
        <div className="jr-reasons">{V.NOT_FOR_ME_REASONS.map((r) => <Btn key={r.code} onClick={once(() => onReason(r.code))}>{r.label}</Btn>)}</div>
        <div className="jr-free">
          <input className="u-input" value={free} aria-label="Préciser (facultatif)" placeholder="Préciser avant de choisir (facultatif)" enterKeyHint="done"
            onChange={(e) => onFree(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && free.trim()) onReason(null); }} />
          {free.trim() ? <Btn title="Sans autre raison" onClick={once(() => onReason(null))}>Écarter</Btn> : null}
        </div>
        <Btn kind="bare" className="jr-dead" title="L'offre est clôturée, ce n'est pas un avis" onClick={once(onDead)}>{V.DEAD_LINK_LABEL}</Btn>
      </div>
    );
  }

  // Fourchettes côte à côte, une ligne par offre à trancher : la barre va du
  // bas au haut de la fourchette, le trait marque l'estimation pour toi, écrite à
  // droite. L'info-bulle suit la souris qui bouge (la fiche suivante peut arriver
  // sous une souris immobile) ; au doigt, elle reste jusqu'au toucher suivant ou
  // au défilement.
  function Ladder({ ladder, target }) {
    const [at, setAt] = useState(null);
    const { rows, lo, hi, ticks } = ladder;
    const x = (v) => Math.max(0, Math.min(1, (v - lo) / (hi - lo)));
    const last = ticks.length - 1, every = ticks.length > 4 ? 2 : 1;
    const point = (id) => ({
      onPointerMove: (e) => { if (e.pointerType === "mouse") setAt(id); },
      onPointerLeave: (e) => { if (e.pointerType === "mouse") setAt(null); },
      onPointerDown: (e) => { if (e.pointerType !== "mouse") setAt((v) => (v === id ? null : id)); },
      onPointerCancel: () => setAt(null),
    });
    return (
      <figure className="jr-ladder">
        <div className={cx("jr-ladder-plot", rows.some((r) => r.target === null) && "is-wide")} aria-hidden="true">
          {rows.some((r) => r.target !== null) ? <p className="jr-ladder-head">Pour toi</p> : null}
          <div className="jr-ladder-grid">
            {target ? <em style={{ "--from": x(target.min), "--to": x(target.max) }} /> : null}
            {ticks.map((v, i) => <span key={v} style={{ "--at": x(v) }}>{(last - i) % every === 0 ? <small>{i === last ? `${v}\u00a0k€` : v}</small> : null}</span>)}
          </div>
          {rows.map((r) => (
            <div key={r.id} className={cx("jr-rung", r.current && "is-on")} {...point(r.id)}>
              <span className="jr-rung-name">{r.company}{r.twin && !r.current ? <small>{r.title}</small> : null}</span>
              <span className="jr-rung-track">
                <i style={{ "--from": x(r.min), "--to": x(r.max) }} />
                {r.target !== null ? <b style={{ "--at": x(r.target) }} /> : null}
                {at === r.id ? <Tip x={x(r.value)}><strong>{V.payRange(r.pay)}</strong><span>{r.title}</span></Tip> : null}
              </span>
              <span className="jr-rung-value">{V.payTarget(r.pay) || V.payRange(r.pay)}</span>
            </div>
          ))}
        </div>
        <div className="u-sr"><table>
          <caption>Fourchettes de salaire des offres à trancher</caption>
          <thead><tr><th scope="col">Offre</th><th scope="col">Fourchette</th><th scope="col">Pour toi</th></tr></thead>
          <tbody>{rows.map((r) => <tr key={r.id}><th scope="row">{r.title}, {r.company}</th><td>{V.payRange(r.pay)}</td><td>{V.payTarget(r.pay) || fmt.none}</td></tr>)}</tbody>
        </table></div>
      </figure>
    );
  }

  function Pay({ offer, pay, ladder }) {
    const target = V.targetRange(((window.PROFILE_DATA || {})._values || {}).target_salary_range);
    const fits = V.payFits(pay, target), beyond = V.payBeyond(pay);
    const long = pay.note.length > 40 ? V.plain(pay.note) : null;
    if (!ladder && fits === null && !long) return null;
    return (
      <Section className="jr-pay" title={ladder ? ladder.headline : "Ton salaire"}>
        {ladder ? <Ladder key={offer.id} ladder={ladder} target={target} /> : null}
        <p className="u-note">
          {pay.published ? `Fourchette publiée dans l'annonce${beyond ? `, l'estimation ${beyond > 0 ? "la dépasse" : "est en dessous"}` : ""}.` : pay.published === false ? "Fourchette estimée par le radar, l'annonce ne la donne pas." : "Fourchette indiquée par le radar."}
          {fits !== null ? ` ${fits ? "Dans" : "Hors de"} ta fourchette cible (${V.payRange({ ...target, currency: "EUR" })}).` : null}
          {long ? ` ${long}` : null}
        </p>
      </Section>
    );
  }

  // Relancer : un message prêt à adapter, puis « J'ai relancé », qui remet
  // l'attente à zéro. En tête de fiche quand c'est le moment ; sinon à la place du
  // bouton qui l'ouvre, et ça se referme.
  function Followup({ offer, text, onText, onClose, go }) {
    const people = V.recruiterSearchUrl(offer.company);
    return (
      <Section className="jr-mail" title="Relancer" note={onClose ? null : "Le bon moment : une à trois semaines après."} actions={onClose ? <Btn kind="bare" size="sm" onClick={onClose}>Fermer</Btn> : null}>
        <div className="u-actions">
          <Btn icon="copy" onClick={() => go.copyFollowup(offer, text)}>Copier le message</Btn>
          <Btn kind="solid" onClick={once(() => go.followupDone(offer))}>J'ai relancé</Btn>
        </div>
        <Field label="Message, à adapter"><textarea className="u-area" rows={9} value={text} onChange={(e) => onText(e.target.value)} /></Field>
        {people ? <Ext href={people} className="u-btn is-quiet"><span className="u-btn-text">Chercher le recruteur</span><Ico name="external" size={16} /></Ext> : null}
      </Section>
    );
  }

  // Une offre déjà traitée le dit en tête de fiche ; une offre ouverte dit si le
  // même poste l'a été sous une autre annonce. Le geste qui en découle est au pied.
  function OfferState({ offer, twin, nowMs, go }) {
    if (V.isApplication(offer)) {
      return <Notice icon="envelope" title={words(V.applicationLine(offer, nowMs), V.isStaleApplication(offer, nowMs) && "sans\u00a0nouvelle")} />;
    }
    const fate = V.fateOf(offer);
    if (fate) return <Notice icon="archive" title={V.capital(fate.word) + onDay(fate.at)}>{V.capital(fate.reason || fate.cause)}</Notice>;
    if (!twin) return null;
    const sent = V.isApplication(twin), judged = twin.user_verdict === "down";
    return (
      <Notice icon={sent ? "envelope" : "archive"} title={sent ? "Tu as déjà postulé à ce poste" : judged ? `Tu as déjà écarté ce poste${onDay(twin.user_verdict_at)}` : `Même poste, clôturé${onDay(twin.closed_at)}`}
        actions={<Btn size="sm" onClick={arm(() => go.visit(twin))}>{sent ? "Voir la candidature" : "Voir l'autre annonce"}</Btn>}>
        {sent ? V.applicationLine(twin, nowMs, true) : V.capital(V.reasonLine(twin.user_verdict_reason))}
      </Notice>
    );
  }

  function Offer({ offer, zone, from, nowMs, who, twin, sent, ladder, drafts, setDraft, onHold, go }) {
    const applied = V.isApplication(offer);
    const pay = V.payOf(offer);
    const score = scoreOf(offer);
    const stage = V.stageLabel(V.stageOf(offer));
    // La famille de rôle, quand l'intitulé ne la dit pas.
    const family = V.familyOf(offer), role = family && family !== "autre" && family !== V.roleFromTitle(offer.title) ? V.roleLabel(family) : null;
    const lower = (label) => (label && !/^[A-Z]{2}/.test(label) ? label.charAt(0).toLowerCase() + label.slice(1) : label);
    const why = V.whyRows(offer);
    const skills = V.skillsSplit(offer.intel && offer.intel.skills_required);
    const judged = skills.have.length + skills.gap.length;
    const url = V.safeUrl(offer.url);
    const due = V.followupDue(offer, nowMs);
    const posted = V.dayWord(offer.posted_days_ago), seen = V.dayWord(offer.seen_days_ago);
    const facts = [
      V.payTarget(pay) && { key: "pay", label: "Pour toi", value: V.payTarget(pay) },
      V.payRange(pay) && { key: "range", label: pay.published ? "Fourchette annoncée" : pay.published === false ? "Fourchette estimée" : "Fourchette", value: V.payRange(pay) },
      posted ? { key: "posted", label: "Publiée", value: posted } : seen && { key: "seen", label: "Repérée", value: seen },
    ].filter(Boolean);
    // Sous l'employeur, le temps en une ligne : le délai d'une offre à trancher,
    // l'âge des autres (un doublon n'est pas à trancher), sauf ce que le bandeau
    // dit déjà.
    const band = facts.length > 1, left = zone === "decide" && !V.twinWord(twin) ? V.leaveLabel(offer) : null;
    const timing = words(left ? left.replace("sort", "sort de la liste") : seen && (posted || !band) && `repérée ${seen}`, !band && posted && `publiée ${posted}`);
    const note = V.noteParts(offer.user_notes).text;
    const noteKey = "note:" + offer.id, draft = drafts[noteKey] && window.UI.drafts.follow(drafts[noteKey], note);
    const writeNote = () => setDraft(noteKey, { text: note, from: note }, ".jr-write .u-area", "center");
    const mailKey = "relance:" + offer.id, mail = drafts[mailKey];
    const followup = (onClose) => <Followup offer={offer} text={mail === undefined ? V.followupMessage(offer) : mail} onText={(text) => setDraft(mailKey, text)} onClose={onClose} go={go} />;
    return (
      <article className="jr-offer" onPointerDown={onHold}>
        {from ? <Btn size="sm" icon="chevron_left" className="jr-back" onClick={arm(go.back)}>Revenir à l'offre</Btn> : null}
        <header className="jr-offer-head">
          <span className="jr-badge on-glass"><b>{score}</b><span>score</span></span>
          <div>
            <h2 className="jr-offer-title" tabIndex={-1}>{fmt.apos(V.titleOf(offer))}</h2>
            <p className="jr-offer-who">{V.whole(words(who(offer), stage !== "Autre" && lower(stage), lower(role), offer.is_remote === true && "à distance"))}</p>
            {timing ? <p className="u-note">{V.capital(timing)}</p> : null}
            {sent.length && !(twin && V.isApplication(twin)) ? <p className="u-note"><button type="button" className="u-link jr-sent" onClick={go.showSent}>{applied ? fmt.plural(sent.length, "autre candidature", "autres candidatures") : `Déjà ${fmt.plural(sent.length, "candidature")}`} chez eux</button></p> : null}
          </div>
        </header>
        <OfferState offer={offer} twin={twin} nowMs={nowMs} go={go} />
        {due ? followup() : null}
        {band ? <Facts items={facts} /> : null}
        {offer.pitch ? <p className="jr-pitch u-prose">{V.pitchOf(offer)}</p> : null}
        {V.payWords(offer) ? <p>Rémunération annoncée : {V.payWords(offer)}</p> : null}
        <div className="jr-read">
          {url ? <Ext href={url} className="u-btn is-quiet" onClick={once(() => go.read(offer, zone))}><span className="u-btn-text">Lire l'annonce</span><Ico name="external" size={16} /></Ext>
            : <Btn iconEnd="external" disabled title="Pas de lien d'annonce exploitable">Lire l'annonce</Btn>}
          <Btn icon="sparkles" title="Copie un dossier à coller dans Claude : CV, message d'approche, entretien" onClick={once(() => go.prep(offer, zone))}>Préparer avec Claude</Btn>
        </div>
        <div className="jr-cols">
          {why.length ? (
            <Section title={`Pourquoi ${score}`}>
              <dl className="jr-why">
                {why.map((r) => (
                  <div key={r.axis}>
                    <dt>{r.axis}{r.points && r.parts.length ? <span>{r.points}</span> : null}</dt>
                    <dd>{r.parts.length ? r.parts.map((p, i) => <p key={i} className={p.points ? "jr-adjust" : undefined}>{p.label ? <span>{p.label} : </span> : null}{p.points ? <><i>{p.text}</i><b>{p.points}</b></> : p.text}</p>) : <p>{r.points}</p>}</dd>
                  </div>
                ))}
              </dl>
            </Section>
          ) : score !== fmt.none ? (
            <Section title={`Pourquoi ${score}`}><p className="u-note">Le radar n'a pas gardé le détail de cette note{url && V.isUndecided(offer) ? "\u00a0: lis l'annonce pour trancher" : ""}.</p></Section>
          ) : null}
          {judged || skills.unknown.length ? (
            <Section title="Compétences attendues" note={judged ? `${fmt.plural(skills.have.length, "acquise")} sur ${judged}` : null}>
              <Lines items={[
                ...skills.have.map((s) => ({ label: V.skillName(s.name), value: "acquis" })),
                ...skills.gap.map((s) => ({ label: V.skillName(s.name), value: <span className="jr-soft">à acquérir</span> })),
                ...skills.unknown.map((s) => ({ label: V.skillName(s.name), value: <span className="jr-soft">non évaluée</span> })),
              ]} />
            </Section>
          ) : null}
          {pay ? <Pay offer={offer} pay={pay} ladder={ladder} /> : null}
          {sent.length ? (
            <Section id="jr-employeur" className="jr-same" title={`Tes ${applied ? "autres " : ""}candidatures chez ${who(offer)}`} count={sent.length}>
              <List>{sent.map((o) => <Row key={o.id} title={V.titleOf(o)} meta={V.capital(words(((V.OUTCOMES.find((x) => x.status === o.status) || {}).label || "").toLowerCase(), V.applicationAgeLabel(o, nowMs)))} trail={<Ico name="chevron_right" size={18} />} onClick={arm(() => go.visit(o))} />)}</List>
            </Section>
          ) : null}
        </div>
        {note && (!draft || draft.moved) ? (
          <Section title="Note" actions={draft ? null : <Btn size="sm" icon="edit" className="jr-edit" onClick={writeNote}>Modifier la note</Btn>}><p className="jr-note">{V.plainLines(note)}</p></Section>
        ) : null}
        {draft ? (
          <div className="jr-write">
            <Field label={draft.moved ? "Ta saisie" : "Note"} hint={draft.moved}><textarea className="u-area" rows={4} value={draft.text} onChange={(e) => setDraft(noteKey, { text: e.target.value, from: draft.from })} /></Field>
            <div className="u-actions jr-after"><Btn onClick={once(() => go.saveNotes(offer, draft.text.trim()))}>Enregistrer</Btn><Btn kind="bare" onClick={() => setDraft(noteKey, undefined, ".jr-edit")}>Annuler</Btn></div>
          </div>
        ) : null}
        <div className="u-actions">
          {!note && !draft ? <Btn size="sm" icon="edit" className="jr-edit" onClick={writeNote}>Ajouter une note</Btn> : null}
          {offer.status === "applied" && !due && mail === undefined ? <Btn size="sm" icon="envelope" className="jr-chase" onClick={() => setDraft(mailKey, V.followupMessage(offer), ".jr-mail > .u-actions > .u-btn", "center")}>Relancer</Btn> : null}
          {applied ? <Btn size="sm" icon="undo" onClick={once(() => go.notApplied(offer))}>Je n'ai pas postulé</Btn> : null}
          {!applied && !offer.closed_at ? <Btn size="sm" icon="archive" onClick={once(() => go.close(offer))}>Marquer clôturée</Btn> : null}
        </div>
        {offer.status === "applied" && !due && mail !== undefined ? followup(() => setDraft(mailKey, undefined, ".jr-chase")) : null}
      </article>
    );
  }

  // ── Le radar ──────────────────────────────────────────────────────────
  // Tes règles font plusieurs pages : leurs premières lignes, puis tout.
  function LongText({ text }) {
    const [all, setAll] = useKept("jobs.rules", false);
    const long = text.length > 420;
    return (
      <>
        <p className={cx("jr-note", long && !all && "is-cut")}>{V.plainLines(text)}</p>
        {long ? <Btn kind="bare" size="sm" className="jr-flush" aria-expanded={all} onClick={() => setAll((v) => !v)}>{all ? "Replier" : "Tout lire"}</Btn> : null}
      </>
    );
  }

  // Les deux textes que le prochain scan relit. Seules tes règles se modifient, et
  // depuis leur dernière version en base : un autre appareil a pu les changer.
  function JrCalibrage({ draft: started, onDraft }) {
    const { _values: values = {}, _raw: read } = window.PROFILE_DATA || {};
    const rulesIn = (v) => String(v.job_pref_rules || "").trim(), rules = rulesIn(values), observed = values.job_pref_observed || "";
    const draft = started && window.UI.drafts.follow(started, rules);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState(null);
    const [unfolded, setUnfolded] = useKept("jobs.observed", false);
    const attempt = async (work, failure) => {
      setBusy(true);
      setError(null);
      try { await work(); } catch { setError(failure); }
      setBusy(false);
    };
    const edit = () => attempt(async () => {
      await window.cockpitDataLoader.loadProfile(true);
      const text = rulesIn(window.PROFILE_DATA._values);
      onDraft({ text, from: text }, ".jr-rules .u-area", "center");
    }, "Tes règles n'ont pas pu être relues : réessaie avant de les modifier.");
    const save = () => attempt(async () => {
      await window.cockpitDataLoader.saveProfileField("job_pref_rules", draft.text.trim());
      track("profile_field_saved", { key: "job_pref_rules" });
      onDraft(undefined, ".jr-rules .u-btn");
    }, "Règles non enregistrées : la base n'a pas répondu.");
    // Profil non lu : un champ vide proposé ici effacerait les vraies règles.
    if (!read || !read.length) return <Section title="Tes règles"><p className="u-note">Elles n'ont pas pu être lues. Recharge la page pour les voir et les modifier.</p></Section>;
    return (
      <>
        <Section className="jr-rules" title="Tes règles" note="Le prochain scan les relit." actions={draft ? null : <Btn size="sm" icon="edit" busy={busy} onClick={edit}>{rules ? "Modifier" : "Écrire mes règles"}</Btn>}>
          {error && !draft ? <Notice tone="bad" title={error} /> : null}
          {draft && !draft.moved ? null : rules ? <LongText text={rules} /> : <p className="u-note">Aucune règle. Écris ce que tu cherches ou évites.</p>}
          {draft ? (
            <>
              <Field label={draft.moved ? "Ta saisie" : "Ce que tu cherches, ce que tu évites"} hint={draft.moved} error={error}><textarea className="u-area" rows={8} value={draft.text} placeholder="Ex : pas de grand groupe, priorité aux outils IA." onChange={(e) => onDraft({ text: e.target.value, from: draft.from })} /></Field>
              <div className="u-actions jr-after"><Btn kind="solid" busy={busy} onClick={save}>Enregistrer</Btn><Btn kind="bare" disabled={busy} onClick={() => { setError(null); onDraft(undefined, ".jr-rules .u-btn"); }}>Annuler</Btn></div>
            </>
          ) : null}
        </Section>
        <Fold within title="Observé par le radar" note="Déduit de tes « Pas pour moi », recalé le lundi dès trois nouveaux avis." open={unfolded} onToggle={setUnfolded}>
          {observed ? <p className="jr-note">{V.plainLines(observed)}</p> : <p className="u-note">Pas encore assez d'avis pour en tirer un profil.</p>}
        </Fold>
      </>
    );
  }

  function CampaignTable({ caption, first, rows, opened }) {
    return (
      <div className="u-scroll">
        <table className="u-table jr-table">
          <caption className="u-h3">{caption}</caption>
          <thead><tr><th scope="col">{first}</th>{["Vues", "7 et +", opened && "Lues", "Envois", "Réponses"].filter(Boolean).map((h) => <th key={h} scope="col" className="is-num">{h}</th>)}</tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.key || r.id}><th scope="row">{r.label}</th>{[r.seen, r.hot, ...(opened ? [r.read] : []), r.applied, r.answered].map((v, i) => <td key={i} className="is-num">{fmt.n(v)}</td>)}</tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  }
  // De l'offre vue à la réponse. Tout l'historique est lu à la première
  // ouverture, pas avant, et relu après un geste ou un rafraîchissement.
  function Campaign({ camp, onLoad }) {
    useEffect(() => { if (camp.phase === "idle") onLoad(); }, [camp.phase]);
    if (camp.phase === "error") return <Notice tone="bad" title="L'historique n'a pas pu être lu" actions={<Btn size="sm" icon="refresh" onClick={onLoad}>Réessayer</Btn>} />;
    if (!camp.funnel) return <p className="u-note">Lecture de tout l'historique du radar.</p>;
    const { totals: t, firstMonth, readSince, months, families } = camp.funnel;
    return (
      <div className="jr-campaign">
        <p>{firstMonth ? `Depuis ${V.monthLabel(firstMonth)} : ` : ""}{words(
          fmt.plural(t.seen, "offre vue", "offres vues"), `${fmt.plural(t.hot, "notée")} 7\u00a0et\u00a0plus`, fmt.plural(t.read, "annonce lue", "annonces lues"),
          `${fmt.plural(t.applied, "candidature")}${t.applied ? ` dont ${fmt.plural(t.dated, "datée")}` : ""}`, fmt.plural(t.answered, "réponse"))}.</p>
        {t.noOutcome > 0 ? <p className="u-note">{fmt.plural(t.noOutcome, "candidature")} sans issue enregistrée : tant {t.noOutcome > 1 ? "qu'elles le restent" : "qu'elle le reste"}, la colonne Réponses est incomplète.</p> : null}
        <CampaignTable caption="Par mois" first="Mois" rows={months} opened />
        <CampaignTable caption="Par famille de rôle" first="Famille" rows={families} />
        <p className="u-note">
          Une offre compte au mois où le radar l'a vue, un envoi au mois de la candidature. Les annonces lues
          {readSince ? ` sont mesurées depuis ${V.monthLabel(readSince)}` : " ne sont pas encore mesurées"} ; « {fmt.none} » veut dire non mesuré. Une réponse est un entretien ou un refus.
        </p>
      </div>
    );
  }

  function Radar({ scan, noScan, missed, nextScan, offers, skillGap, gap, onGap, role, onRole, camp, onCampaign, onLoad, draft, onDraft, onHold }) {
    const last = scan.last;
    const recent = scan.recent || [];
    const roles = V.roleDistribution(offers.filter((o) => !V.isApplication(o))).filter((r) => r.count)
      .sort((a, b) => (a.id === "autre") - (b.id === "autre") || b.count - a.count);
    const lacks = (skillGap || []).slice(0, 5);
    const kept = recent.map((s) => s.retained).filter((n) => n !== null), low = Math.min(...kept), high = Math.max(...kept);
    const read = (s) => words(s.raw !== null && fmt.plural(s.raw, "offre lue", "offres lues"), s.retained !== null && fmt.plural(s.retained, "retenue"), s.hot !== null && `${fmt.plural(s.hot, "notée")} 7\u00a0et\u00a0plus`);
    return (
      <div className="jr-radar" onPointerDown={onHold}>
        <header>
          <h2 className="jr-offer-title" tabIndex={-1}>{last ? `Scan du ${V.scanLongLabel(last.date)}` : noScan}</h2>
          <p className={cx("jr-offer-who", missed && "is-late")}>
            {last ? `${read(last) || "Compteurs absents"}. ` : ""}
            {missed ? `Un scan était attendu le ${missed}.` : nextScan ? `Prochain ${nextScan}.` : null}
          </p>
          {last && last.quota !== null ? <p className="u-note">Il reste {fmt.plural(last.quota, "recherche")} dans le quota du mois.</p> : null}
        </header>
        {recent.length > 1 ? (
          <Section title={!kept.length ? "Derniers scans" : low === high ? `${fmt.plural(low, "offre retenue", "offres retenues")} à chaque scan` : `De ${fmt.n(low)} à ${fmt.n(high)} offres retenues par scan`} note={`Sur les ${recent.length} derniers.`}>
            <Glass as="div" className="is-roomy">
              <Bars label="Offres retenues par scan" height={92} series="serie-1"
                data={recent.map((s) => ({ key: s.date, value: s.retained, label: V.capital(V.scanLongLabel(s.date) || s.date), note: read({ ...s, retained: null }) }))}
                ticks={[{ at: 0, label: V.scanDayLabel(recent[0].date) }, { at: recent.length - 1, label: V.scanDayLabel(recent[recent.length - 1].date) }]} />
            </Glass>
          </Section>
        ) : null}
        <div className="jr-cols">
          {lacks.length ? (
            <Section title="Ce que le marché te reproche" note={<>Sur les annonces qui l'exigent.<br />Choisis une ligne pour voir ses offres.</>}>
              <Lines items={lacks.map((r) => {
                const ids = Array.isArray(r.job_ids_manquants) ? r.job_ids_manquants : [], on = !!gap && gap.axe === r.axe;
                return {
                  key: r.axe, label: V.skillName(r.axe), value: on ? "Retirer le filtre" : `${fmt.n(r.manquant || 0)} sur ${fmt.n(r.offres)}`,
                  title: on ? undefined : `Afficher les offres où il manque : ${r.axe}`, onClick: ids.length ? () => onGap(on ? null : r.axe, ids) : undefined,
                };
              })} />
            </Section>
          ) : null}
          {roles.length ? (
            <Section title="Offres ouvertes par rôle" note={<>{fmt.plural(roles.reduce((sum, r) => sum + r.count, 0), "offre")} au total.<br />Choisis un rôle pour voir ses offres.</>}>
              <Lines items={roles.map((r) => ({
                key: r.id, label: r.label, value: role === r.id ? "Retirer le filtre" : fmt.n(r.count),
                title: role === r.id ? undefined : `Afficher les offres du rôle ${r.label}`, onClick: () => onRole(role === r.id ? null : r.id),
              }))} />
            </Section>
          ) : null}
        </div>
        <JrCalibrage draft={draft} onDraft={onDraft} />
        <Fold within title="Bilan de campagne" note="De l'offre vue à la réponse." open={camp.open} onToggle={onCampaign}><Campaign camp={camp} onLoad={onLoad} /></Fold>
      </div>
    );
  }

  // Copie refusée : le texte s'affiche, déjà sélectionné.
  function ManualCopy({ title, text, onClose }) {
    const ref = useRef(null);
    useEffect(() => { if (ref.current) { ref.current.focus(); ref.current.select(); } }, []);
    return (
      <Sheet open onClose={onClose} title={title} meta="Le navigateur refuse la copie automatique : le texte est sélectionné, copie-le." footer={<Btn onClick={onClose}>Fermer</Btn>}>
        <textarea ref={ref} className="u-area" readOnly rows={12} aria-label={title} value={text} />
      </Sheet>
    );
  }

  // ── L'onglet ──────────────────────────────────────────────────────────
  const PLACE = { decide: "à trancher", catchup: "non tranchées", list: "moins bien notées", applications: "tes candidatures", archive: "archive" };
  const FIRST = { decide: 12, catchup: 40, list: 12, archive: 40, applications: Infinity };
  // Où va le focus quand le bouton touché n'est plus là : le titre de la fiche, ou
  // la première offre de la liste.
  const TITLE = ".jr-offer-title", TOP = ".jr .u-strip, .jr .u-row-main";
  // Le chargeur (jobs_all) ne ramène que les écartées les mieux notées.
  const ARCHIVE_CAP = 300;

  function PanelJobsRadar() {
    const jobs = window.JOBS_DATA || {};
    const scan = jobs.scan || {};
    const wide = useRoom() >= 2;
    const nowMs = Date.now();
    const offers = loadedOffers();
    const [prevVisit] = useState(() => openVisit(nowMs));
    const [filters, setFilters] = useState(storedFilters);
    const [appsOpen, setAppsOpen] = useState(() => recall(APPS_KEY) === "1");
    // Le reste de la vue attend le retour sur l'onglet, sauf si le Brief vise un endroit.
    const [wanted] = useState(() => recall(FOCUS_KEY));
    const useView = (part, start) => useKept("jobs." + part, start, !!wanted);
    const [query, setQuery] = useView("query", "");
    const [gap, setGap] = useView("gap", null);       // { axe, ids } : écart de compétence exploré
    const [filtering, setFiltering] = useView("filtering", false);
    const [review, setReview] = useView("review", false);   // la revue des offres plus anciennes
    const [archiveOpen, setArchiveOpen] = useView("archive", false);
    const [limits, setLimits] = useView("limits", FIRST);
    const [campOpen, setCampOpen] = useView("campaign", false);
    const [pick, setPick] = useView("pick", null);    // { id, zone } ou { page: "radar" }
    // Saisies en cours, retrouvées après un autre onglet ou un rechargement.
    const [drafts, setDrafts] = useState(() => window.UI.drafts.under("jobs."));
    const [said, setSaid] = useState(null);           // dernier geste, dit au pied de la fiche
    const [batch, setBatch] = useState(null);         // "late" ou "stale"
    const [manual, setManual] = useState(null);       // { title, text }
    const [camp, setCamp] = useState({ phase: "idle" });
    const [refreshing, setRefreshing] = useState(false);
    const [, redraw] = useState(0);
    draw = () => redraw((n) => n + 1);
    const ficheOpen = useRef(false), seen = useRef(null), alive = useRef(true), voice = useRef(null);
    const timer = useRef(null);
    const turn = useRef(0);                           // un pas de plus à chaque geste : l'échec d'une écriture lente ne dérange pas la suite
    const aim = useRef(null);
    const focusOn = (css, block = "nearest") => { aim.current = { css, block }; draw(); };
    useEffect(() => {
      const { css, block } = aim.current || {}, target = css && document.querySelector(css);
      aim.current = null;
      // Sans `block`, le focus ne va là que s'il n'a plus de place, et rien ne défile.
      if (!target || (!block && document.activeElement !== document.body)) return;
      target.focus({ preventScroll: true });
      // Seule la fiche défile (container), pas la liste à côté.
      if (block) target.scrollIntoView({ block, container: "nearest" });
    });

    useEffect(() => { keep(FILTERS_KEY, JSON.stringify(filters)); }, [filters]);
    // Onglet quitté : un « Annuler » encore proposé reste à portée, en bas d'écran.
    useEffect(() => () => {
      alive.current = ficheOpen.current = false;
      clearTimeout(timer.current);
      if (voice.current && voice.current.act) float(voice.current);
    }, []);

    // ── Ce que montre l'écran ──
    const windowDays = V.decideWindowDays(prevVisit, nowMs);
    const names = useMemo(() => V.companyNames(offers), [offers]), roles = useMemo(() => V.decidedRoles(offers, jobs.verdicts), [offers]);
    const who = (o) => V.companyOf(o, names), twinOf = (o) => V.twinOf(roles, o), isDouble = (o) => V.isDouble(roles, o);
    const z = useMemo(() => V.zones(offers, { filters, query, gapIds: gap && gap.ids, windowDays, nowMs, roles }), [offers, filters, query, gap, windowDays]);
    const head = useMemo(() => V.headCounts(offers, windowDays, roles), [offers, windowDays]);
    const fresh = useMemo(() => new Set(V.newSinceVisit(offers, prevVisit, nowMs).map((o) => o.id)), [offers]);
    // Un filtre ne touche pas aux candidatures ; la recherche trie celles qu'on
    // voit, jamais « À relancer ».
    const apps = z.apps, count = apps.counts, total = apps.dated.length + apps.undated.length;
    const groups = [
      { key: "due", title: "À relancer", list: apps.due },
      { key: "going", title: "En cours", list: apps.inProgress.filter((o) => !apps.due.includes(o)) },
      { key: "stale", title: "Sans nouvelle", note: `Depuis plus de ${V.STALE_DAYS} jours.`, list: apps.stale },
      { key: "over", title: "Terminées", list: apps.dated.filter((o) => o.status === "rejected" || o.status === "ghosted") },
      { key: "undated", title: "Sans date de candidature", list: apps.undated },
    ].map((g) => (g.key === "due" ? g : { ...g, list: g.list.filter(z.match) })).filter((g) => g.list.length);
    const capped = offers.filter((o) => o.status === "archived").length >= ARCHIVE_CAP;
    const lists = { decide: z.decide, catchup: z.late, list: z.rest, applications: groups.flatMap((g) => g.list), archive: z.archive };

    // L'offre ouverte. Sur grand écran, la première de la liste l'est d'office,
    // sinon le radar ; sur téléphone, rien ne s'ouvre sans qu'on y touche.
    const reviewing = review && !z.filtered;
    const home = z.filtered ? "list" : reviewing ? "catchup" : "decide";
    // Au retour, une offre tranchée entre-temps n'est plus dans sa liste : comme sans choix.
    const [gone] = useState(() => { const o = pick && offers.find((x) => x.id === pick.id); return o && !waits(o) && !lists[pick.zone].includes(o) ? pick : null; });
    const chosen = pick && pick !== gone && (pick.page || offers.some((o) => o.id === pick.id)) ? pick : null;
    const seat = chosen || (!wide ? null : lists[home][0] ? { id: lists[home][0].id, zone: home } : { page: "radar" });
    const page = !!seat && !!seat.page;
    const offer = seat && !page ? offers.find((o) => o.id === seat.id) || null : null;
    const queue = offer ? lists[seat.zone] : [];
    const rank = offer ? queue.findIndex((o) => o.id === offer.id) : -1;
    ficheOpen.current = !!offer;
    seen.current = offer && offer.id;
    voice.current = said;
    const isOn = (o) => !!offer && o.id === offer.id;
    // Une offre plus loin que les lignes affichées (touche J) allonge la liste.
    const sit = (o, zone) => {
      const at = lists[zone].findIndex((x) => x.id === o.id);
      if (at >= limits[zone]) setLimits((l) => ({ ...l, [zone]: at + 10 }));
      setPick({ id: o.id, zone });
    };
    // Changer d'offre ou fermer la fiche n'emporte pas un « Annuler ».
    const move = () => { turn.current += 1; setSaid((m) => (m && m.act ? m : null)); };
    const open = (o, zone) => { move(); sit(o, zone); };
    const close = () => { move(); if (said && said.act) { setSaid(null); float(said); } setPick(null); focusOn(TOP, null); };
    // L'autre annonce d'un poste refusé n'est pas toujours chargée : on va la lire.
    const visit = async (o) => {
      move();
      const mine = turn.current;
      try { await window.cockpitDataLoader.fetchJobsByIds([o.id]); } catch { say("Lecture impossible : réessaie dans un instant.", { bad: true }); return; }
      if (turn.current !== mine) return;
      setPick({ id: o.id, zone: V.isApplication(o) ? "applications" : "archive", from: seat });
      focusOn(TITLE);
    };
    const back = () => { move(); setPick(seat.from); focusOn(TITLE); };
    // Toucher la fiche ouverte d'office, ou y écrire, la choisit : elle reste
    // ouverte quand on plie le téléphone.
    const hold = () => { if (!chosen && seat) setPick(seat); };
    const setDraft = (key, value, css, block) => {
      turn.current += 1;
      hold();
      setDrafts((all) => ({ ...all, [key]: value }));
      // Taper garde le texte, « Annuler » l'oublie. Ouvrir un champ (`css`) ne garde rien.
      if (!css || value === undefined) window.UI.drafts.keep("jobs." + key, value);
      if (css) focusOn(css, block);
    };
    const step = (by) => { const next = offer && queue[rank + by]; if (!next) return false; open(next, seat.zone); };

    // ── Gestes ──
    // Au pied de la fiche si une offre est ouverte (un message flottant serait
    // caché par la fenêtre, ou couvrirait les boutons), sinon en bas de l'écran.
    // `o` : l'offre dont on parle, nommée dès qu'une autre est à l'écran.
    const named = (m) => (m.who ? `${m.who} : ${m.text}` : V.capital(m.text));
    function float(m) {
      const close = toast(named(m), { kind: m.bad ? "error" : undefined, duration: m.ms, action: m.act });
      if (!m.bad) clearLow = close;
    }
    const say = (text, { o, over, ms = 6000, ...more } = {}) => {
      const message = { text, id: o && o.id, who: o && who(o), ms, ...more };
      clearTimeout(timer.current);
      if (over || !ficheOpen.current) { setSaid(null); float(message); return; }
      clearLow(true);
      setSaid(message);
      timer.current = setTimeout(() => setSaid(null), ms);
    };
    // Une écriture faite, le bilan de campagne est à relire.
    const recount = () => setCamp((c) => (c.phase === "ready" ? { ...c, phase: "idle" } : c));
    // `from` : la fiche d'où part le geste. `first` : un lot s'écrit avant de
    // s'afficher, sa fenêtre l'attend. Après un échec, le texte saisi revient, et
    // l'offre aussi, sauf si on est déjà passé à autre chose : un message propose
    // alors de la revoir.
    const run = async (targets, patch, { done, gesture, emit, from, draft, first, only }) => {
      const [o] = targets, mine = (turn.current += 1);
      let before = targets.map((x) => ({ id: x.id, patch: V.inversePatch(x, patch) }));
      try {
        const ids = targets.map((x) => x.id);
        if (first) { const wrote = await writeJobs(ids, patch, only); before = before.filter((x) => wrote.includes(x.id)); }
        else await patchJobs(ids, patch);
      } catch {
        if (first) { say("Écriture impossible, rien n'a changé.", { bad: true, over: true }); return; }
        if (drafts[draft] !== undefined) setDrafts((all) => ({ ...all, [draft]: drafts[draft] }));
        const still = turn.current === mine && ficheOpen.current;
        if (still) { setPick(from); focusOn(TITLE); }
        say(still ? "écriture impossible, rien n'a changé." : "écriture impossible, l'offre est revenue.", {
          o, bad: true, ms: 10000, act: still || !alive.current ? undefined : { label: "Revoir", onClick: () => { move(); setSaid(null); setPick(from); focusOn(TITLE); } },
        });
        return;
      }
      recount();
      if (first) {
        first();
        // Laissées de côté par la base : on relit où elles en sont.
        const left = targets.filter((x) => !before.some((b) => b.id === x.id)).map((x) => x.id);
        if (left.length) window.cockpitDataLoader.fetchJobsByIds(left).then(() => draw(), () => {});
      }
      if (draft) window.UI.drafts.keep("jobs." + draft, null);
      emit(before.length);
      say(typeof done === "function" ? done(before.length) : done, { o: from && o, act: { label: "Annuler", onClick: undo(before, gesture, from) }, ms: from ? 6000 : 8000 });
    };
    // Les offres d'un lot n'avaient pas toutes le même état : une requête par état,
    // et chacune peut échouer sans les autres. Ce qui n'est pas passé reste comme
    // après le geste, et « Réessayer » le reprend. Un « Annuler » touché deux fois
    // n'annule qu'une fois.
    const undo = (before, gesture, from) => {
      let used = false;
      return async () => {
        if (used) return;
        used = true;
        setSaid(null);
        turn.current += 1;
        // Une note annulée laisse la fiche où elle est ; une décision y ramène.
        if (from && ficheOpen.current) { focusOn(TITLE, seen.current === from.id ? null : "nearest"); setPick(from); }
        const states = {};
        before.forEach(({ id, patch }) => { const key = JSON.stringify(patch); (states[key] = states[key] || { patch, ids: [] }).ids.push(id); });
        const lost = (await Promise.all(Object.values(states).map((x) => patchJobs(x.ids, x.patch).then(() => [], () => x.ids)))).flat();
        recount();
        if (lost.length) {
          say(lost.length < before.length ? `Annulation incomplète, ${lost.length} sur ${before.length} à reprendre.` : "Annulation impossible, le geste reste enregistré.",
            { bad: true, ms: 10000, act: { label: "Réessayer", onClick: undo(before.filter((x) => lost.includes(x.id)), gesture, from) } });
          return;
        }
        track("jobs_action", { action: "undo", job_id: from ? String(from.id).slice(0, 64) : "", value: gesture });
        say("Geste annulé.", { quiet: true, ms: 3600 });
        // Relue depuis le geste, la liste a pu laisser l'offre parmi les archivées
        // qu'elle ne charge pas : on va la chercher.
        try { await window.cockpitDataLoader.fetchJobsByIds(before.map((x) => x.id)); draw(); } catch {}
      };
    };
    // Un geste sur une offre. `next` : elle est tranchée, la suivante de la même
    // liste prend sa place (la première s'il n'y en a pas après ; aucune, la fiche
    // se ferme). `draft` : la saisie qui part avec lui.
    const act = (o, patch, { next, focus, draft = "raison:" + o.id, ...gesture }) => {
      if (next && waits(o)) {
        const list = lists[seat.zone], i = list.findIndex((x) => x.id === o.id);
        const then = list[i + 1] || list.find((x) => x.id !== o.id);
        if (then) sit(then, seat.zone); else setPick(null);
        focusOn(then || wide ? TITLE : TOP);
      } else if (focus) focusOn(focus);
      setDrafts((all) => ({ ...all, [draft]: undefined }));
      run([o], patch, { ...gesture, draft, from: seat });
    };
    const now = () => new Date().toISOString();
    const event = (o, action, value) => () => track("jobs_action", { action, job_id: jobKey(o), value: value || "" });
    const zoneName = (zone) => (zone === "archive" ? "list" : zone);

    const markApplied = (o) => act(o, V.patchApplied(o, now()), { next: true, done: "candidature enregistrée.", gesture: "applied", emit: event(o, "status", "applied") });
    const notForMe = (o, code, free) => {
      const patch = V.patchNotForMe(code, free, now());
      act(o, patch, {
        next: true, done: `${words("écartée", V.reasonLine(patch.user_verdict_reason))}.`, gesture: "not_for_me",
        emit: () => track("jobs_feedback", { verdict: "down", reason: String(patch.user_verdict_reason ?? "").slice(0, 64), job_id: jobKey(o), score_at_vote: o.score_total }),
      });
    };
    const deadLink = (o) => act(o, V.patchDeadLink(now()), { next: true, done: "offre clôturée, lien mort.", gesture: "dead_link", emit: event(o, "close", "dead_link") });
    // Un doublon n'est pas un avis : il part comme une offre écartée en lot.
    const dismiss = (o) => act(o, V.patchDismiss(), { next: true, done: "doublon écarté.", gesture: "bulk_dismiss", emit: () => track("jobs_action", { action: "bulk_dismiss", job_id: "", value: "1" }) });
    // Retoucher l'issue active la retire : retour à « candidature envoyée ».
    const setOutcome = (o, outcome) => {
      const patch = V.patchOutcome(o, outcome), found = V.OUTCOMES.find((x) => x.status === patch.status);
      act(o, patch, { done: found ? `issue enregistrée, ${found.label.toLowerCase()}.` : "issue retirée.", gesture: "outcome", emit: event(o, "status", patch.status) });
    };
    const notApplied = (o) => act(o, V.patchNotApplied(), { focus: TITLE, done: "retirée de tes candidatures.", gesture: "not_applied", emit: event(o, "not_applied") });
    const followupDone = (o) => {
      if (o.status !== "applied") return;
      const patch = V.patchFollowup(o, now());
      act(o, patch, { focus: TITLE, draft: "relance:" + o.id, done: "relance enregistrée.", gesture: "followup", emit: event(o, "followup", String(patch.followup_count)) });
    };
    const copyFollowup = async (o, text) => {
      event(o, "followup_copy")();
      if (await clip(text)) say("Message copié.");
      else setManual({ title: "Message de relance", text });
    };
    // Ce que le radar a écrit dans la note y reste, hors de l'écran.
    const saveNotes = (o, text) => {
      const { marks, text: old } = V.noteParts(o.user_notes);
      if (old === text) setDraft("note:" + o.id, undefined, ".jr-edit");
      else act(o, { user_notes: [marks, text].filter(Boolean).join("\n") }, { focus: ".jr-edit", draft: "note:" + o.id, done: "note enregistrée.", gesture: "notes", emit: event(o, "user_notes") });
    };
    const closeJob = (o) => act(o, { closed_at: now() }, { next: true, done: "offre clôturée.", gesture: "close", emit: event(o, "close") });
    const reopenJob = (o) => act(o, o.status === "archived" ? V.patchRestore() : { closed_at: null }, { focus: TITLE, done: o.status === "archived" ? "remise à trancher." : "offre rouverte.", gesture: "reopen", emit: event(o, "reopen") });
    const bulk = (list, late) => {
      const n = list.length, gesture = late ? "bulk_dismiss" : "bulk_ghosted";
      return run(list, late ? V.patchDismiss() : V.patchGhosted(), {
        first: () => { setBatch(null); if (late && n === z.late.length) { setReview(false); setPick(null); } },
        // Une candidature notée entre-temps sur un autre appareil garde son état.
        only: late ? "status=not.in.(applied,interview,rejected,ghosted)" : "status=eq.applied",
        done: (did) => (late ? `${fmt.plural(did, "offre écartée", "offres écartées")} sans avis.` : `${fmt.plural(did, "candidature classée", "candidatures classées")} sans réponse.`)
          + (did < n ? ` ${n - did > 1 ? `${n - did} ont changé` : "Une a changé"} depuis, laissée${n - did > 1 ? "s" : ""} telle${n - did > 1 ? "s" : ""} quelle${n - did > 1 ? "s" : ""}.` : ""),
        gesture, emit: (did) => track("jobs_action", { action: gesture, job_id: "", value: String(did) }),
      });
    };

    // Lire n'est pas postuler : rien ne s'écrit en base.
    const readOffer = (o, zone) => track("jobs_action", { action: "open", job_id: jobKey(o), value: zoneName(zone) });
    // Un dossier prêt à coller dans Claude : rien n'est envoyé à un service.
    const prepOffer = async (o, zone) => {
      const text = V.prepDossier(o, { offers, verdicts: jobs.verdicts || [], nowMs: Date.now() });
      // Refusée par le navigateur, le texte s'affiche pour une copie à la main.
      const method = (await clip(text)) || "manual";
      if (method === "manual") setManual({ title: `Dossier : ${V.titleOf(o)}`, text });
      else say("Dossier copié : colle-le dans Claude.");
      track("jobs_prep_copied", { job_id: jobKey(o), zone: zoneName(zone), chars: text.length, method });
    };

    // ── Relire, explorer ──
    const refresh = async () => {
      const dl = window.cockpitDataLoader;
      if (!dl || refreshing) return;
      setRefreshing(true);
      try {
        dl.invalidateCache("jobs_");
        dl.invalidateCache("market_skill_gap");
        await dl.loadPanel("jobs");
        const last = window.JOBS_DATA.scan && window.JOBS_DATA.scan.last;
        setGap(null);
        setCamp((c) => ({ ...c, phase: "idle" }));
        say(last ? `Offres relues, dernier scan ${V.relativeScanDay(last.date, Date.now())}.` : "Offres relues.");
      } catch { say("Lecture impossible : réessaie dans un instant.", { bad: true }); }
      setRefreshing(false);
    };
    // Un écart de compétence montre ses offres, écartées comprises. Beaucoup ne
    // sont pas chargées (seules les 300 mieux notées le sont) : on va les lire.
    const fetchGap = async (axe, ids) => {
      const mark = (missed) => setGap((g) => (g && g.axe === axe ? { ...g, missed } : g));
      mark(false);
      try { await window.cockpitDataLoader.fetchJobsByIds(ids); draw(); } catch { mark(true); }
    };
    const exploreGap = (axe, ids) => {
      if (!axe) { setGap(null); return; }
      setGap({ axe, ids: new Set(ids) });
      if (!wide) setPick(null);
      track("jobs_action", { action: "skill_gap_filter", job_id: "", value: String(axe).slice(0, 64) });
      toTop();
      fetchGap(axe, ids);
    };
    // Les offres ouvertes d'un rôle, depuis le radar : ce filtre seul, pour que la
    // liste ait le nombre annoncé. Le retirer laisse les autres.
    const exploreRole = (id) => {
      setFilters((f) => (id ? { ...NO_FILTER, sort: f.sort, catFilter: id } : { ...f, catFilter: "all" }));
      if (!id) return;
      setQuery("");
      setGap(null);
      if (!wide) setPick(null);
      toTop();
    };
    const toggleCampaign = (on) => {
      if (on && !campOpen) track("jobs_action", { action: "campaign_open", job_id: "", value: "" });
      setCampOpen(on);
    };
    const loadCampaign = async () => {
      setCamp((c) => ({ ...c, phase: "loading" }));
      try {
        const res = await window.cockpitDataLoader.T2.jobs_campaign();
        const funnel = V.campaignFunnel(res && res.rows, res && res.opens, Date.now());
        setCamp((c) => ({ ...c, phase: "ready", funnel }));
      } catch { setCamp((c) => ({ ...c, phase: "error" })); }
    };
    const toggleApps = (on) => { setAppsOpen(on); keep(APPS_KEY, on ? "1" : "0"); };
    const toggleReview = () => { setReview((v) => !v); close(); toTop(); };
    const askWhy = (o) => { move(); setDraft("raison:" + o.id, "", ".jr-reasons .u-btn"); };
    const showRadar = () => { move(); setPick({ page: "radar" }); };

    // L'offre n'attend plus d'avis : le pied propose de la rouvrir, ou d'écarter le
    // doublon.
    const closed = !!offer && !!V.fateOf(offer), settled = closed || (!!offer && isDouble(offer));
    const whyKey = offer && "raison:" + offer.id, why = offer ? drafts[whyKey] : undefined;

    useKeys({
      j: () => step(1),
      k: () => step(-1),
      o: () => {
        const url = offer && V.safeUrl(offer.url);
        if (!url) return false;
        window.open(url, "_blank", "noopener,noreferrer");
        readOffer(offer, seat.zone);
      },
      x: () => { if (!offer || settled || V.isApplication(offer) || why !== undefined) return false; askWhy(offer); },
    }, ".jr-offer");

    // En fenêtre, l'en-tête dit la place de l'offre dans la liste. Dès que son titre
    // a défilé, il la nomme : « J'ai postulé » reste sous le pouce.
    const [passed, setPassed] = useState(false);
    useEffect(() => {
      const el = !wide && offer ? document.querySelector(".u-sheet-body " + TITLE) : null;
      setPassed(false);
      if (!el || !window.IntersectionObserver) return undefined;
      const io = new IntersectionObserver((seen) => setPassed(!seen[seen.length - 1].isIntersecting), { root: el.closest(".u-sheet-body") });
      io.observe(el);
      return () => io.disconnect();
    }, [wide, offer && offer.id]);

    // ── En-tête ──
    const last = scan.last || null;
    const health = V.scanHealth(last && last.date, nowMs);
    const near = (date) => V.relativeScanDay(date, nowMs), today = "aujourd'hui";
    const next = health.next && (near(health.next) === today ? "ce matin" : `${near(health.next)} matin`);
    const lastDay = last && near(last.date);
    const ofDay = last && (lastDay === today ? "de ce matin" : lastDay === "hier" ? "d'hier" : `${/\d/.test(lastDay) ? "du" : "de"} ${lastDay}`);
    // Sans relevé, impossible de parler de retard ; avec des offres, il y a eu
    // un scan : c'est sa date qui manque.
    const late = !!last && health.late;
    const noScan = offers.length ? "Date du dernier scan inconnue" : "Aucun scan enregistré";
    const scanLine = !last ? noScan
      : late ? `Scan en retard, rien depuis ${lastDay}`
      : fresh.size ? `${fmt.plural(fresh.size, "nouvelle")} depuis ${V.visitLabel(prevVisit, nowMs)}, scan ${ofDay}`
      : words(`Scan ${ofDay}`, next && `prochain ${next}`);
    const chips = [
      ...CHOICES.filter(([key]) => key !== "sort" && filters[key] !== NO_FILTER[key]).map(([key, label, options]) => {
        const found = options.find(([value]) => value === filters[key]);
        return { key, text: found ? found[1] : `${label} : ${filters[key]}`, clear: () => setFilters((f) => ({ ...f, [key]: NO_FILTER[key] })) };
      }),
      gap && { key: "gap", text: `Il manque : ${V.skillName(gap.axe)}`, clear: () => setGap(null) },
      query.trim() && { key: "query", text: `« ${query.trim()} »`, clear: () => setQuery("") },
    ].filter(Boolean);
    const withFilters = chips.length > 1 ? "avec ces filtres" : "avec ce filtre";
    const headline = !offers.length ? null
      : z.filtered ? `${fmt.plural(z.rest.length, "offre")} ${z.status === "active" ? `sur ${fmt.n(head.open)}` : withFilters}`
      : head.decide ? words(`${fmt.plural(head.decide, "offre")} à trancher`, head.doubles && fmt.plural(head.doubles, "doublon"), fmt.plural(head.open, "ouverte"))
      : head.doubles ? `${fmt.plural(head.doubles, "doublon")} à écarter, ${fmt.plural(head.open, "offre ouverte", "offres ouvertes")}`
      : head.open ? `Rien à trancher, ${fmt.plural(head.open, "offre ouverte", "offres ouvertes")}` : "Aucune offre ouverte";
    // Panneau ouvert, ses listes disent déjà les filtres : seul l'écart de
    // compétence, qui n'en a pas, garde sa pastille.
    const tags = filtering ? chips.filter((c) => c.key === "gap") : chips;
    const clearFilters = () => { setFilters((f) => ({ ...NO_FILTER, sort: f.sort })); setQuery(""); setGap(null); };

    // Deux cases au plus : les offres sorties de la liste sans être tranchées,
    // puis ce que demandent les candidatures. Seule une relance à faire
    // s'allume ; un vieux stock peut attendre.
    const ages = z.late.map((o) => Number(o.seen_days_ago)), youngest = Math.min(...ages), oldest = Math.max(...ages);
    // À côté de la liste, la fiche suit : la première candidature annoncée.
    const showApps = () => {
      const g = wide && groups.find((x) => x.key === (count.due ? "due" : count.stale ? "stale" : "going"));
      if (g) open(g.list[0], "applications");
      toggleApps(true);
      focusOn("#jr-candidatures > summary", "start");
    };
    // Le Brief mène à ce qu'il annonce : « Candidatures sans nouvelle » les ouvre.
    useEffect(() => {
      try { localStorage.removeItem(FOCUS_KEY); } catch {}
      if (wanted === "relance") showApps();
    }, []);
    // L'onglet ouvert fait foi pour le Brief et pour le voyant de la navigation.
    useEffect(() => { if (window.Shell) window.Shell.setJobs(head.decide, count.stale); }, [head.decide, count.stale]);
    const lamps = [
      ages.length ? <Lamp key="late" tone="known" label={ages.length > 1 ? "Non tranchées" : "Non tranchée"} value={ages.length} note={youngest < oldest ? `de ${youngest} à ${oldest} jours` : V.dayWord(oldest)} onClick={toggleReview} /> : null,
      count.due ? <Lamp key="due" tone="warn" label="À relancer" value={count.due} note={count.due > 1 ? "candidatures" : "candidature"} onClick={showApps} />
        : query.trim() ? null
        : count.stale ? <Lamp key="stale" tone="known" label={count.stale > 1 ? "Candidatures" : "Candidature"} value={count.stale} note="sans nouvelle" onClick={showApps} />
        : count.inProgress ? <Lamp key="going" label="En cours" value={count.inProgress} note={count.inProgress > 1 ? "candidatures" : "candidature"} onClick={showApps} /> : null,
    ].filter(Boolean);

    // ── La liste ──
    const nextRows = (zone) => <Rest className="jr-more" left={lists[zone].length - limits[zone]} by={40} fem onMore={() => setLimits((l) => ({ ...l, [zone]: l[zone] + 40 }))} />;
    // « Nouvelle » distingue : si toutes le sont, l'en-tête l'a déjà dit.
    const mixed = lists[home].some((o) => !fresh.has(o.id));
    const strips = (zone, label) => (
      <>
        <Strips label={label}>
          {lists[zone].slice(0, limits[zone]).map((o) => <OfferStrip key={o.id} offer={o} who={who} on={isOn(o)} fresh={mixed && fresh.has(o.id)} twin={twinOf(o)} leaving={zone === "decide"} onClick={() => open(o, zone)} />)}
        </Strips>
        {nextRows(zone)}
      </>
    );
    const appRow = (o) => {
      const outcome = V.OUTCOMES.find((x) => x.status === o.status);
      return <OfferRow key={o.id} offer={o} current={isOn(o)} meta={words(who(o), V.applicationAgeLabel(o, nowMs))} trail={outcome ? outcome.label : null} onClick={() => open(o, "applications")} />;
    };
    const archiveRow = (o) => {
      const fate = V.fateOf(o) || {};
      return <OfferRow key={o.id} offer={o} dim current={isOn(o)} meta={words(who(o), fate.reason)} trail={fate.at ? fmt.dayShort(fate.at) : null} onClick={() => open(o, "archive")} />;
    };
    const triage = (
      <>
        {gap && gap.missed ? <Notice tone="bad" title="Offres incomplètes : la lecture a échoué" actions={<Btn size="sm" icon="refresh" onClick={() => fetchGap(gap.axe, [...gap.ids])}>Réessayer</Btn>} /> : null}
        {/* Liste vide sans filtre : l'en-tête a déjà dit « Rien à trancher ». */}
        {lists[home].length ? strips(home, z.filtered ? "Offres trouvées" : "Offres à trancher")
          : z.filtered ? <Empty title={`Aucune offre ${withFilters}`} action={<Btn onClick={clearFilters}>{chips.length > 1 ? "Effacer les filtres" : "Effacer le filtre"}</Btn>} /> : null}
        {lamps.length ? <Glass label="Ce qui attend" className="jr-dial"><Lamps cols={lamps.length}>{lamps}</Lamps></Glass> : null}
        {!z.filtered && z.rest.length ? (
          <Section title="Moins bien notées" count={z.rest.length}>
            <List>{z.rest.slice(0, limits.list).map((o) => <OfferRow key={o.id} offer={o} current={isOn(o)} meta={words(who(o), amount(o), V.dayWord(o.seen_days_ago))} trail={V.twinWord(twinOf(o))} onClick={() => open(o, "list")} />)}</List>
            {nextRows("list")}
          </Section>
        ) : null}
        {lists.applications.length ? (
          <Fold id="jr-candidatures" title="Tes candidatures" count={lists.applications.length} open={appsOpen} onToggle={toggleApps}
            note={lists.applications.length < total ? `Sur ${total}, pour « ${query.trim()} ».` : words(...[[count.waiting, "en attente"], [count.interview, count.interview > 1 ? "entretiens" : "entretien"], [count.stale, "sans nouvelle"], [count.rejected, "refus"], [count.ghosted, "sans réponse"], [count.undated, "sans date"]].map(([n, what]) => n && `${n} ${what}`.replace(/ /g, "\u00a0")))}>
            {groups.map((g) => (g.key === "undated"
              ? <More key={g.key} summary={`${g.title}, ${g.list.length}`}><List>{g.list.map(appRow)}</List></More>
              : (
                <section key={g.key} className="jr-group">
                  <div className="u-section-head">
                    <div className="u-section-text"><h3 className="u-h3">{g.title} <span className="u-count">{g.list.length}</span></h3>{g.note ? <p className="u-note">{g.note}</p> : null}</div>
                    {g.key === "stale" ? <Btn size="sm" onClick={() => setBatch("stale")}>Classer sans réponse</Btn> : null}
                  </div>
                  <List>{g.list.map(appRow)}</List>
                </section>
              )))}
          </Fold>
        ) : null}
        {z.archive.length ? (
          <Fold title="Archive" count={capped ? undefined : z.archive.length} open={archiveOpen} onToggle={setArchiveOpen}
            note={capped ? `Les clôturées et les ${ARCHIVE_CAP} écartées les mieux notées, avec tes derniers « Pas pour moi », dernières décisions d'abord.` : "Écartées ou clôturées, dernières décisions d'abord."}>
            <List>{z.archive.slice(0, limits.archive).map(archiveRow)}</List>
            {nextRows("archive")}
          </Fold>
        ) : null}
        <List className="jr-last"><Row title="Le radar" meta="Derniers scans, écarts de compétences, tes règles, bilan de campagne" trail={<Ico name="chevron_right" size={20} />} onClick={arm(showRadar)} /></List>
      </>
    );
    const catchup = (
      <Section className="jr-review" title="Non tranchées" count={z.late.length} note={z.late.length ? "Sorties de la liste sans décision." : null}
        actions={<>{z.late.length ? <Btn size="sm" onClick={() => setBatch("late")}>Écarter en lot</Btn> : null}<Btn kind="bare" icon="x" label="Fermer la revue" onClick={toggleReview} /></>}>
        {z.late.length ? strips("catchup", "Offres non tranchées") : <Empty title="Plus rien à revoir" action={<Btn onClick={toggleReview}>Revenir à la liste</Btn>} />}
      </Section>
    );

    // ── La fiche ──
    const radar = (
      <Radar scan={scan} noScan={noScan} missed={late && V.scanLongLabel(health.expected)} nextScan={next ? `scan ${next}` : null} offers={offers} skillGap={jobs.skillGap} gap={gap} onGap={exploreGap} role={filters.catFilter} onRole={exploreRole}
        camp={{ ...camp, open: campOpen }} onCampaign={toggleCampaign} onLoad={loadCampaign} draft={drafts.regles} onDraft={(...edit) => setDraft("regles", ...edit)} onHold={hold} />
    );
    const nextOffer = <Btn icon="chevron_right" label="Offre suivante" className="jr-next" disabled={!queue[rank + 1]} onClick={arm(() => step(1))} />;
    const foot = offer ? (
      <>
        {said ? (
          <div className={said.quiet ? "u-sr" : cx("jr-said", said.bad && "is-bad")} role={said.bad ? "alert" : "status"}>
            <span>{said.id === offer.id ? V.capital(said.text) : named(said)}</span>{said.act ? <Btn size="sm" onClick={once(said.act.onClick)}>{said.act.label}</Btn> : null}
          </div>
        ) : null}
        {V.isApplication(offer) ? (
          <div className="jr-outcomes" role="group" aria-label="Issue de la candidature">
            {V.OUTCOMES.map((x) => <Btn key={x.status} kind={offer.status === x.status ? "solid" : "quiet"} aria-pressed={offer.status === x.status} onClick={once(() => setOutcome(offer, x.status))}>{x.label}</Btn>)}
          </div>
        ) : settled ? (
          <>
            {closed ? <Btn kind="solid" className="jr-settle" onClick={once(() => reopenJob(offer))}>{offer.status === "archived" ? "Remettre à trancher" : "Rouvrir"}</Btn>
              : <Btn kind="solid" className="jr-settle" title="Archivée sans avis : le radar n'en tire rien" onClick={once(() => dismiss(offer))}>Écarter le doublon</Btn>}
            <Btn onClick={once(() => markApplied(offer))}>J'ai postulé</Btn>
            {queue[rank + 1] ? nextOffer : null}
          </>
        ) : why !== undefined ? (
          <WhyNot key={offer.id} free={why} onFree={(text) => setDraft(whyKey, text)} onReason={(code) => notForMe(offer, code, why)} onDead={() => deadLink(offer)} onCancel={() => setDraft(whyKey, undefined, ".jr-no")} />
        ) : (
          <>
            <Btn kind="solid" onClick={once(() => markApplied(offer))}>J'ai postulé</Btn>
            <Btn className="jr-no" aria-expanded={false} title="Raccourci : X" onClick={arm(() => askWhy(offer))}>Pas pour moi</Btn>
            {nextOffer}
          </>
        )}
      </>
    ) : null;
    // Les offres à trancher, filtre ou pas : c'est à elles que le salaire se compare.
    const deck = offers.filter((o) => V.inDecideWindow(o, windowDays) && !isDouble(o)).sort(V.byDecide);
    const detail = page ? radar : offer ? (
      <Offer offer={offer} zone={seat.zone} from={seat.from} nowMs={nowMs} who={who} twin={twinOf(offer)} sent={V.sentToSame(offers, offer)} ladder={V.payLadder(deck, offer, names)} drafts={drafts} setDraft={setDraft} onHold={hold}
        go={{ read: readOffer, prep: prepOffer, close: closeJob, visit, back, showSent: () => focusOn("#jr-employeur .u-row-main", "center"), notApplied, saveNotes, copyFollowup, followupDone }} />
    ) : null;

    return (
      <>
        <Split className="jr" detail={detail} foot={foot} itemKey={page ? "radar" : offer && offer.id} onClose={close}
          title={page ? "Le radar" : passed ? <span className="jr-passed">{words(who(offer), V.titleOf(offer))}</span> : rank < 0 ? "Offre" : seat.zone === "decide" && isDouble(offer) ? "Doublon" : `${rank + 1} sur ${seat.zone === "decide" ? queue.filter((o) => !isDouble(o)).length : queue.length}, ${z.filtered && seat.zone === "list" ? withFilters : PLACE[seat.zone]}`}>
          <Head title="Jobs" said={late ? ["jobs_radar_routine"] : undefined}
            meta={<>{headline}{z.rest.length && chips.length > (filtering ? 0 : 1) ? <button type="button" className="u-link jr-clear" onClick={clearFilters}>Tout effacer</button> : null}<button type="button" className={cx("jr-scan", late && "is-late", !headline && "is-alone")} aria-current={page || undefined} title="Voir les derniers scans" onClick={arm(showRadar)}>{scanLine}<Ico name="chevron_right" size={14} /></button></>}
            actions={<>
              {offers.length ? <Btn icon="sliders" className="jr-filter" aria-expanded={filtering} aria-controls="jr-filtres" onClick={() => setFiltering((v) => !v)}>Filtrer{chips.length ? <> <span className="u-count">{chips.length}</span></> : null}</Btn> : null}
              <Btn icon="refresh" label="Rafraîchir" busy={refreshing} onClick={refresh} />
            </>} />
          {filtering ? <Filters filters={filters} onFilter={(patch) => setFilters((f) => ({ ...f, ...patch }))} query={query} onQuery={setQuery} /> : null}
          {tags.length ? <Chips label="Filtres actifs" className="jr-active">{tags.map((c) => <Chip key={c.key} on icon="x" aria-label={`Retirer le filtre ${c.text}`} onClick={c.clear}>{c.text}</Chip>)}</Chips> : null}
          {!offers.length ? <Empty title="Le radar n'a encore rien ramené">Les offres arrivent après chaque scan, le lundi, le mercredi et le vendredi matin.</Empty> : reviewing ? catchup : triage}
        </Split>
        {batch ? <Batch key={batch} late={batch === "late"} items={batch === "late" ? z.late : apps.stale.filter(z.match)} who={who} nowMs={nowMs} onConfirm={(list) => bulk(list, batch === "late")} onClose={() => setBatch(null)} /> : null}
        {manual ? <ManualCopy {...manual} onClose={() => setManual(null)} /> : null}
      </>
    );
  }

  window.PanelJobsRadar = PanelJobsRadar;
})();
