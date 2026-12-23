// cockpit/panel-sante.jsx
// Santé, le tableau d'alarmes du cockpit. Il répond à une question : ce que je
// lis est-il à jour, et sinon, quel geste le répare ?
//
// - le tableau (verre noir) : une case par collecte, rangée par domaine, à la
//   même place sur tous les écrans. Allumée : panne de moins d'une semaine.
//   Teintée : panne ancienne, connue, ou passage en échec sans effet. Éteinte,
//   avec son seul nom : rien à faire ;
// - la fiche (papier) : la case touchée. À côté du tableau dès qu'il y a la
//   place, dans une fenêtre sur téléphone. Son pied ne porte qu'un bouton : le
//   premier geste de la réparation. Sur PC, elle écrit les étapes du mode
//   d'emploi au lieu d'y renvoyer ;
// - « Copie de tes données » (tôle) : la copie complète, à la demande ;
// - « Cet appareil » (tôle) : le compte connecté, et la sortie.
//
// Aucune lecture au montage : pipeline_health est chargée en entier au
// démarrage (cockpit/lib/data-loader.js, bootTier1). Seule la copie lit la
// base, au clic. Toute la logique (tons, phrases, dates, périmètre et filtre de
// la copie) est dans cockpit/lib/sante-view.js, testée sous node.
(function () {
  const { useState, useEffect, useSyncExternalStore } = React;
  const { cx, copy, download, toast, track, useKept, useRoom, Split, Head, Section, Glass, Lamp, Lines, Btn, Ext, Empty, Meter, More, Skeleton } = window.UI;
  const Icon = window.Icon;
  const V = window.santeView;
  const nameOf = (row) => window.briefView.nameOf(row);

  // ── « Copie de tes données » ────────────────────────────────
  // La sauvegarde automatique est arrêtée (et son ancien canal était public).
  // Ce bouton copie tout le périmètre de sauvegarde, lu avec la session de
  // l'utilisateur (donc soumis à la RLS, comme tout le cockpit), et l'enregistre
  // sur l'appareil. Rien ne passe par un tiers : la seule trace envoyée est un
  // événement de télémétrie qui ne porte que des compteurs.
  const LANES = 3;        // tables lues en parallèle : assez pour aller vite, pas assez pour saturer
  const MAX_PAGES = 500;  // 500 000 lignes par table : très au-delà du réel, garde-fou anti-boucle

  function readLast() {
    try { return JSON.parse(localStorage.getItem(V.EXPORT_STORAGE_KEY) || "null"); } catch { return null; }
  }

  // Une session est ouverte ? Sans elle, la RLS rendrait des
  // tables vides SANS erreur : un fichier vide qui se croirait complet.
  async function whyNot() {
    try {
      const { data } = await window.sb.client.auth.getSession();
      return data.session ? null : "Aucune session ouverte : reconnecte-toi, puis relance la copie.";
    } catch {
      return "Ta session n'a pas pu être lue : recharge la page, puis relance la copie.";
    }
  }

  // Toutes les lignes d'une table, page par page. Le serveur annonce le total
  // (Prefer: count=exact) : une table lue à moitié est une ERREUR, jamais un
  // fichier qui se croirait complet.
  async function readTable(table, order) {
    const rows = [];
    let total = null, before = null;
    for (let pageNo = 0; ; pageNo++) {
      if (pageNo >= MAX_PAGES) throw new Error("pagination sans fin");
      const url = `${window.SUPABASE_URL}/rest/v1/${table}?${V.exportPageQuery(order, rows.length, V.EXPORT_PAGE_SIZE)}`;
      const res = await window.sb.fetch(url, { headers: { Prefer: "count=exact" } });
      if (!res.ok) throw new Error("erreur " + res.status);
      const page = await res.json();
      if (!Array.isArray(page)) throw new Error("réponse inattendue");
      const range = V.parseContentRange(res.headers && res.headers.get("content-range"));
      if (range && range.total !== null) total = range.total;
      // Un serveur qui ignorerait le décalage renverrait la même page sans fin.
      const first = page.length ? JSON.stringify(page[0]) : null;
      if (first !== null && first === before) throw new Error("pagination ignorée par le serveur");
      before = first;
      for (const r of page) rows.push(r);
      if (V.pageIsLast(page.length, rows.length, total)) break;
    }
    if (total !== null && rows.length !== total) throw new Error(`${rows.length} lignes lues sur ${total}`);
    return rows;
  }

  async function readAll(onProgress) {
    const plan = Object.entries(V.EXPORT_TABLES);
    const tables = {}, redacted = {}, failed = [];
    let next = 0, done = 0;
    async function lane() {
      while (next < plan.length) {
        const [table, order] = plan[next++];
        try {
          const r = V.redactRows(table, await readTable(table, order));
          tables[table] = r.rows;
          if (r.removed.length) redacted[table] = r.removed;
        } catch (e) {
          failed.push({ table, error: String((e && e.message) || e) });
        }
        onProgress(++done);
      }
    }
    await Promise.all(Array.from({ length: Math.min(LANES, plan.length) }, lane));
    const rank = (t) => plan.findIndex((p) => p[0] === t);
    failed.sort((a, b) => rank(a.table) - rank(b.table));
    return { tables, redacted, failed };
  }

  // Une seule copie en cours, montrée sous le tableau et dans la fiche de la
  // sauvegarde. Elle vit ici, pas dans l'écran : on peut quitter l'onglet pendant
  // qu'elle avance. phase : idle, running, done, partial, error.
  const IDLE = { phase: "idle", done: 0, total: 0, message: null };
  const copying = { state: { job: IDLE, last: readLast() }, locked: false, screens: new Set() };
  function setCopying(part) { copying.state = { ...copying.state, ...part }; copying.screens.forEach((draw) => draw()); }
  const setJob = (job) => {
    setCopying({ job });
    // Finie pendant qu'on est ailleurs : le résultat se dit quand même.
    if (copying.screens.size || job.phase === "running") return;
    const whole = job.phase === "done";
    toast(job.message, whole ? { duration: 6000 } : { kind: "error", duration: 10000, action: { label: "Voir dans Santé", onClick: () => { window.location.hash = "sante"; } } });
  };
  const watchCopy = (draw) => {
    copying.screens.add(draw);
    // Le résultat, une fois lu, s'en va avec l'onglet.
    return () => { copying.screens.delete(draw); if (copying.state.job.phase !== "running") copying.state = { ...copying.state, job: IDLE }; };
  };
  function useBackup() {
    const { job, last } = useSyncExternalStore(watchCopy, () => copying.state);
    async function start() {
      if (copying.locked) return;       // deux clics rapprochés ne font qu'une copie
      copying.locked = true;
      const total = Object.keys(V.EXPORT_TABLES).length, startedAt = Date.now();
      try {
        const blocked = await whyNot();
        if (blocked) { setJob({ phase: "error", done: 0, total: 0, message: blocked }); return; }
        setJob({ phase: "running", done: 0, total, message: null });
        const res = await readAll((done) => setCopying({ job: { ...copying.state.job, done } }));
        if (!Object.keys(res.tables).length) {
          setJob({ phase: "error", done: total, total, message: "La base n'a pas répondu\u00a0: rien n'a été enregistré. Recharge la page et réessaie." });
          return;
        }
        const envelope = V.buildExportEnvelope({ ...res, startedAt, finishedAt: Date.now() });
        const bytes = download(V.exportFileName(new Date(), envelope.complete), JSON.stringify(envelope), "application/json");
        // Seule une copie complète compte comme « dernière copie ».
        if (envelope.complete) {
          const rec = { at: envelope.exported_at, bytes, rows: envelope.rows_total, tables: envelope.tables_count };
          try { localStorage.setItem(V.EXPORT_STORAGE_KEY, JSON.stringify(rec)); } catch {}
          setCopying({ last: rec });
        }
        setJob({ phase: envelope.complete ? "done" : "partial", done: total, total, message: V.exportSummary(envelope, bytes) });
        track("data_export_downloaded", {
          tables: envelope.tables_count,
          rows: envelope.rows_total,
          bytes,
          complete: envelope.complete,
          failed: envelope.failed.length,
          redacted: Object.values(res.redacted).reduce((n, keys) => n + keys.length, 0),
          seconds: Math.round((Date.now() - startedAt) / 1000),
        });
      } catch (e) {
        setJob({ phase: "error", done: 0, total, message: "La copie a échoué\u00a0: la base a mal répondu. Rien n'a été enregistré." });
      } finally {
        copying.locked = false;
      }
    }
    return { job, start, reminder: V.exportReminder(last, Date.now()) };
  }

  const CopyBtn = ({ backup, solid }) => (
    <Btn kind={solid ? "solid" : undefined} icon="download" busy={backup.job.phase === "running"} onClick={backup.start}>{backup.job.phase === "running" ? "Copie en cours" : "Télécharger tes données"}</Btn>
  );
  // Le début et le résultat s'annoncent à voix haute ; le compte des tables, non :
  // la jauge le porte. `mute` : l'exemplaire resté sous la fenêtre de la fiche.
  function CopyState({ backup, mute }) {
    const { job, reminder } = backup;
    const running = job.phase === "running", count = V.typo(`${job.done} tables lues sur ${job.total}`);
    const status = V.typo(running ? "Copie en cours." : job.message);
    return (
      <div className="sa-copy">
        {job.phase === "done" ? null : <p className={reminder.level === "ok" ? "u-note" : undefined}>{V.plainText(reminder.text)}</p>}
        <p className={cx("sa-copy-status", "is-" + job.phase, running && "u-sr")} role={mute ? undefined : "status"} aria-live={mute ? undefined : "polite"}>{status}</p>
        {running ? <><p className="u-note">{count}</p><Meter value={job.done} max={job.total} label={count} /></> : null}
      </div>
    );
  }

  // Sous 380 px d'écran, une case est plus étroite que ces deux noms : ils se
  // coupent là, à la syllabe (césure conditionnelle, muette ailleurs).
  const BREAKS = { "Sauvegarde": "Sauve\u00adgarde", "Actualités": "Actua\u00adlités" };

  // ── Le tableau ────────────────────────────────────────────────────────
  // Quatre cases par rangée partout ; un domaine d'une ou deux collectes prend
  // une demi-rangée. L'intitulé gravé du domaine tire un filet jusqu'à son bord,
  // comme sur un panneau de plafond.
  function SaBoard({ board, current, onPick }) {
    return (
      <Glass label="État des collectes" className="sa-board">
        {board.groups.map((g) => (
          <div key={g.key} className={cx("sa-group", g.tiles.length > 2 && "is-wide")} role="group" aria-labelledby={"sa-" + g.key}>
            <h2 id={"sa-" + g.key} className="u-h3 sa-domain">{g.label}</h2>
            {g.tiles.map((t) => (
              <Lamp key={t.id} tone={t.tone} label={BREAKS[t.name] || t.name || nameOf(t.row)} value={t.value}
                note={t.note || (t.at ? <span className="sa-at">{t.at}</span> : null)}
                className={cx("sa-tile", !/\d/.test(t.value || "") && "is-word", t.id === current && "is-on")}
                aria-pressed={t.id === current} aria-label={`${nameOf(t.row)}, ${t.said}`} onClick={() => onPick(t.id)} />
            ))}
          </div>
        ))}
      </Glass>
    );
  }

  // ── La fiche d'une collecte ───────────────────────────────────────────
  // Un geste (V.fixOf) en bouton : le mode d'emploi s'ouvre dans Jarvis Lab, une
  // commande se copie, le reste s'ouvre chez GitHub ou sur le site cité. Rend
  // null quand l'adresse manque : l'étape se lit alors sans bouton. `foot` : le
  // bouton du pied, grand et plein.
  function buttonOf(act, { row, repo, openLab, foot }) {
    const kind = foot ? "solid" : "quiet", size = foot ? undefined : "sm";
    const out = (href, icon, text) => (window.cockpitNav.safeExternalUrl(href)
      ? <Ext key={text} href={href} className={cx("u-btn", "is-" + kind, size && "is-" + size)}>{icon === "external" ? null : <Icon name={icon} size={foot ? 18 : 16} />}<span className="u-btn-text">{text}</span><Icon name="external" size={16} /></Ext> : null);
    if (act.kind === "run") return out(row.last_run_url, "external", "Ouvrir le dernier passage");
    if (act.kind === "site") return out("https://" + act.name + (act.path || ""), "external", "Ouvrir " + act.name);
    if (act.kind === "workflow") return out(repo && `${repo}/actions/workflows/${act.name}`, "refresh", "Relancer depuis GitHub");
    if (act.kind === "secrets") return out(repo && repo + "/settings/secrets/actions", "external", "Ouvrir les secrets GitHub");
    if (act.kind === "code") return <Btn key={act.name} kind={kind} size={size} icon="copy" onClick={() => copy(act.name, "Commande copiée")}>Copier la commande</Btn>;
    return <Btn key={act.name} kind={kind} size={size} icon="file_text" onClick={() => openLab("doc:" + act.name)}>Suivre le mode d'emploi</Btn>;
  }
  // Un document que Jarvis Lab ne connaît pas n'a pas de bouton.
  const hasGuide = (name) => { const known = (window.PanelJarvisLab || {}).guides; return !known || known.includes(name); };

  // Avec la place d'un écran de PC, la fiche écrit les étapes du mode d'emploi au
  // lieu d'y renvoyer : sa partie « Remettre en marche », mise en page et filtrée
  // par Jarvis Lab, à qui on la redemande à chaque ouverture : il a pu relire ses
  // documents. undefined pendant la première lecture ; null s'il n'y a rien à
  // écrire (fichier muet, ou sans cette partie).
  const guides = new Map();
  function useGuide(name) {
    const [, seen] = useState(0), lab = window.PanelJarvisLab;
    useEffect(() => {
      if (!name || !lab) return undefined;
      let live = true;
      lab.part(name, "Remettre en marche").then((html) => { guides.set(name, html); if (live) seen((n) => n + 1); });
      return () => { live = false; };
    }, [name]);
    return name && lab ? guides.get(name) : null;
  }
  // Un renvoi s'ouvre dans Jarvis Lab, une commande se copie.
  function SaGuide({ name, html, openLab }) {
    const press = (e) => {
      const el = e.target.closest("a[data-open], a[data-go], button[data-copy]");
      if (!el) return;
      e.preventDefault();
      if (el.nodeName === "BUTTON") copy(el.previousElementSibling.textContent.trim(), "Commande copiée");
      else openLab(el.dataset.open || "doc:" + name);
    };
    return <div className="u-prose jl-prose sa-guide" onClick={press} dangerouslySetInnerHTML={{ __html: html }} />;
  }

  // La cause probable, puis une étape par ligne, son bouton dessous. `kept` : le
  // geste qui a déjà le sien au pied de la fiche ; ouvrir le dernier passage a
  // toujours le sien, au pied ou sous les dates. `guide` : les étapes du mode
  // d'emploi, qui prennent la place de celles-ci.
  function SaFix({ fix, kept, button, guide }) {
    const step = (s) => {
      const acts = s.acts.filter((a) => a !== kept && a.kind !== "run").map((a) => button(a)).filter(Boolean);
      return (
        <>
          <p className="sa-text">{s.parts.map((p, i) => (p.kind === "code" || p.kind === "key" ? <code key={i} className={cx("u-code", p.kind === "code" && "sa-command")}>{p.text}</code> : p.text))}</p>
          {acts.length ? <div className="u-actions">{acts}</div> : null}
        </>
      );
    };
    return (
      <>
        {fix.cause ? <p className="sa-text">{fix.cause}</p> : null}
        {guide || (fix.steps.length > 1 ? <ol className="sa-steps">{fix.steps.map((s, i) => <li key={i}>{step(s)}</li>)}</ol> : step(fix.steps[0]))}
      </>
    );
  }

  function SaSheet({ tile, sheet, board, now, wide, backup, onNavigate }) {
    const row = tile.row, { due, feeds, fix, lead, button, guide } = sheet;
    const story = V.storyOf(row, now, board), paused = V.isPaused(row);
    const run = lead && lead.kind === "run" ? null : button({ kind: "run" }), facts = V.factsOf(row, now, board);
    const repair = fix ? <SaFix fix={fix} kept={lead} button={button} guide={guide} /> : null;
    const fed = feeds.tabs.length || feeds.effect ? (
      <Section title={feeds.tabs.length || feeds.gone ? "Ce qu'elle alimente" : "Ce qui en dépend"}>
        {feeds.effect ? <p className="sa-text">{feeds.effect}</p> : null}
        {feeds.tabs.length ? <div className="u-actions">{feeds.tabs.map((t) => <Btn key={t.id} size="sm" onClick={() => onNavigate(t.id)}>{t.label}</Btn>)}</div> : null}
      </Section>
    ) : null;
    // En attendant la réparation, le geste qui protège se voit sans défiler. Et
    // un mode d'emploi entier est long : ce que la panne change passe avant lui.
    return (
      <div className="sa-sheet">
        <div>
          <h2 className="u-h2 sa-name">{nameOf(row)}</h2>
          <p className={cx("sa-state", story.tone && "is-" + story.tone)}>{story.state}</p>
          {story.detail ? <p className="sa-text">{story.detail}</p> : null}
        </div>
        {facts.length || run ? (
          <div>
            {facts.length ? <Lines items={facts} /> : null}
            {run ? <div className="u-actions">{run}</div> : null}
          </div>
        ) : null}
        {row.pipeline_id === V.BACKUP_ID && due && !wide ? <Section title="En attendant"><CopyBtn backup={backup} solid={!lead} /><CopyState backup={backup} /></Section> : null}
        {guide ? fed : null}
        {due && repair && !feeds.gone ? <Section title={paused ? "Pour reprendre" : "Pour réparer"}>{repair}</Section> : null}
        {guide ? null : fed}
        {repair && (!due || feeds.gone) ? <More summary={due ? "La réparer quand même" : row.pipeline_id === V.CONTROL_ID ? "S'il tombe en panne" : "Si elle tombe en panne"}>{repair}</More> : null}
      </div>
    );
  }

  // La fiche qu'un autre onglet demande (Jarvis Lab, Stacks, Ma forme), lue une
  // seule fois.
  function askedTile() {
    try {
      const asked = JSON.parse(localStorage.getItem("sante-open") || "null");
      localStorage.removeItem("sante-open");
      return typeof asked === "string" ? asked : null;
    } catch { return null; }
  }

  // ── La session de cet appareil ────────────────────────────────────────
  function SaSession() {
    const [who, setWho] = useState("");
    useEffect(() => { window.sb.client.auth.getSession().then(({ data }) => setWho((data.session && data.session.user.email) || ""), () => {}); }, []);
    const leave = async () => {
      if (!await window.cockpitConfirm("Se déconnecter de cet appareil ? Il faudra repasser par Google pour revenir. Tes notes, tes brouillons et tes recherches y restent.", { confirmLabel: "Se déconnecter", cancelLabel: "Rester" })) return;
      try { await window.cockpitAuth.handleLogout(); } catch { toast("Toujours connecté\u00a0: le réseau n'a pas répondu.", { kind: "error" }); }
    };
    return <Section title="Cet appareil" className="sa-session" note={who ? `Connecté avec ${who}.` : null} actions={<Btn onClick={leave}>Se déconnecter</Btn>} />;
  }

  // ── L'onglet ──────────────────────────────────────────────────────────
  function PanelSante({ data, onNavigate }) {
    const rows = data.pipeline_health, now = Date.now();
    const board = V.boardModel(rows, now);
    // Suivre un mode d'emploi ou ouvrir un onglet alimenté fait quitter Santé : au
    // retour, la même fiche est ouverte. Fermée, elle le reste.
    const [asked] = useState(askedTile), [picked, setPicked] = useKept("sante.case", asked, !!asked);
    const backup = useBackup();
    // Avec de la place, la panne la plus fraîche est déjà ouverte à côté du
    // tableau ; sur téléphone, rien ne s'ouvre sans un geste.
    const room = useRoom(), wide = room >= 2;
    const tiles = board.groups.flatMap((g) => g.tiles);
    const tile = tiles.find((t) => t.id === picked) || (wide && tiles.find((t) => t.id === board.first)) || null;

    // La fiche de la case ouverte. `lead` : le premier geste de la réparation, le
    // seul bouton plein. Pas de geste à presser sur une collecte qui va bien, ni
    // sur celle dont l'onglet n'existe plus.
    const openLab = (page) => {
      try { localStorage.setItem("jarvis-lab-open", JSON.stringify({ page, from: "sante" })); } catch {}
      onNavigate("jarvis-lab");
    };
    let sheet = null;
    if (tile) {
      const row = tile.row, feeds = V.feedsOf(row, window.COCKPIT_NAV, now, board), due = !!tile.tone || V.isPaused(row);
      const fix = V.fixOf(row, hasGuide), url = rows.map((r) => /^https:\/\/github\.com\/[^/]+\/[^/]+/.exec(r.last_run_url || "")).find(Boolean);
      const button = (act, foot) => buttonOf(act, { row, repo: url && url[0], openLab, foot });
      const acts = due && fix && !feeds.gone ? fix.steps.flatMap((s) => s.acts) : [], first = acts.length ? fix.steps[0].acts[0] : null, foot = first ? button(first, true) : null;
      sheet = { due, feeds, fix, button, foot, lead: foot ? first : null, doc: acts.find((a) => a.kind === "doc") };
    }
    // Les étapes du mode d'emploi écrites dans la fiche : son pied mène au reste.
    // Un mode d'emploi qui s'ouvre sur un titre y nomme lui-même la panne.
    const doc = room > 2 && sheet && sheet.doc, html = useGuide(doc ? doc.name : null);
    if (doc && html !== null) {
      sheet = {
        ...sheet, lead: null, fix: /^\s*<h/.test(html) ? { ...sheet.fix, cause: null } : sheet.fix,
        guide: html ? <SaGuide name={doc.name} html={html} openLab={openLab} /> : <Skeleton rows={5} />,
        foot: <Btn icon="file_text" onClick={() => openLab("doc:" + doc.name)}>Ouvrir le mode d'emploi entier</Btn>,
      };
    }

    const news = V.boardNews(board, now, data);
    const saver = tiles.find((t) => t.id === V.BACKUP_ID), unsaved = saver && (V.isDegraded(saver.row) || V.isPaused(saver.row));

    return (
      <Split className="sante" title={tile && nameOf(tile.row)} itemKey={tile && tile.id} onClose={() => setPicked(null)}
        detail={tile && <SaSheet tile={tile} sheet={sheet} board={board} now={now} wide={wide} backup={backup} onNavigate={onNavigate} />}
        foot={sheet && sheet.foot}
        empty={!rows.length ? <Empty title="Pas de fiche à montrer">Le tableau revient dès qu'un relevé peut être lu.</Empty>
          : <Empty icon={board.unmeasured.length ? undefined : "check"} title={board.unmeasured.length ? news.title : "Rien à réparer"}>Choisis une case pour voir ce qu'elle alimente et à quand remonte son dernier passage.</Empty>}>
        <Head title={news.title} meta={news.detail} actions={rows.length ? null : <Btn icon="refresh" onClick={() => window.location.reload()}>Réessayer</Btn>} />
        {rows.length ? <SaBoard board={board} current={tile && tile.id} onPick={setPicked} /> : null}
        <Section title="Copie de tes données" className="sa-mine"
          note={unsaved ? V.typo(`La sauvegarde automatique est ${V.isPaused(saver.row) ? "en pause" : "à l'arrêt"} : seule cette copie protège tes saisies.`) : null} actions={<CopyBtn backup={backup} />}>
          <CopyState backup={backup} mute={!wide && tile && tile.id === V.BACKUP_ID} />
          <More summary="Ce que contient la copie" open={room > 3}>
            <p className="sa-text">Tout ce que rien ne sait refabriquer{"\u00a0"}: candidatures, médiathèque, jeux, profil, idées, chiffres de la chaîne, historique d'usage. Lue avec ta session et enregistrée sur cet appareil, elle n'est envoyée nulle part. Les clés d'API et les jetons en sont retirés.</p>
          </More>
        </Section>
        <SaSession />
      </Split>
    );
  }

  window.PanelSante = PanelSante;
})();
