// cockpit/shell.jsx
// La coque : tout ce qui entoure un onglet. Navigation, bandeau d'alarme,
// aide clavier, attente et erreurs. Expose window.Shell, utilisé par app.jsx.
//
// UNE navigation, trois places, choisies par le CSS (cockpit/shell.css) :
// - grand écran : barre latérale à gauche, réductible en rail (Ctrl+B) ;
// - iPhone Duo fermé, ou ouvert en paysage : dans la colonne que le système
//   garde à droite pour l'heure et la caméra, ancrée en bas sous le pouce,
//   comme les applications du téléphone. Elle ne bouge pas quand on déplie ;
// - ailleurs : barre en bas.
// Le DOM est le même dans les trois cas : rien n'est remonté en pliant.
(function () {
  const { useState, useEffect, useLayoutEffect, useRef } = React;
  const { cx, drafts, fmt, toast, track, Page, Band, Head, Btn, Field, Seg, Sheet, Notice, Empty, More } = window.UI;

  // ── Où est la colonne système ? ───────────────────────────────────────
  // Une requête CSS ne sait pas lire env(safe-area-inset-*) : une sonde
  // invisible en prend la largeur, et <html data-sys="left|right"> le dit au
  // CSS. Aucune détection d'appareil ; sous iOS 27.2 la colonne est hors de la
  // page, la sonde mesure 0 et la navigation reste en bas. En bas aussi quand
  // la hauteur manque (téléphone fermé et couché) : l'heure et la caméra
  // occupent alors presque toute la colonne.
  const SYS_MIN = 60, SYS_MIN_HEIGHT = 520;
  function useSystemColumn() {
    useLayoutEffect(() => {
      const probe = document.createElement("div");
      probe.setAttribute("aria-hidden", "true");
      probe.style.cssText = "position:fixed;top:0;left:0;width:0;height:0;box-sizing:content-box;visibility:hidden;pointer-events:none;"
        + "padding-left:env(safe-area-inset-left,0px);padding-right:env(safe-area-inset-right,0px)";
      document.body.appendChild(probe);
      const read = () => {
        const cs = getComputedStyle(probe);
        const left = parseFloat(cs.paddingLeft) || 0, right = parseFloat(cs.paddingRight) || 0;
        const side = window.innerHeight < SYS_MIN_HEIGHT ? "" : right >= SYS_MIN ? "right" : left >= SYS_MIN ? "left" : "";
        if (side) document.documentElement.dataset.sys = side;
        else delete document.documentElement.dataset.sys;
      };
      read();
      const ro = window.ResizeObserver ? new ResizeObserver(read) : null;
      if (ro) ro.observe(probe, { box: "border-box" });
      window.addEventListener("resize", read);
      return () => { if (ro) ro.disconnect(); window.removeEventListener("resize", read); probe.remove(); };
    }, []);
  }

  // iOS 27.2 et 27.3, application installée sur le Duo : après une rotation ou
  // un retour d'arrière-plan, la page peut rester décalée de 82 px, et les
  // touchers avec elle (bugs WebKit 322083 et 336399). Basculer viewport-fit la
  // remet en place. On ne le tente que si l'anomalie se mesure.
  function useScreenRepair() {
    // Le clavier de l'iPhone pousse la page pour montrer le champ et la laisse
    // parfois décalée une fois refermé. La fenêtre ne défile jamais : on la
    // remet à sa place.
    useEffect(() => {
      const settle = () => setTimeout(() => {
        const a = document.activeElement;
        if (window.scrollY > 0 && !(a && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName))) window.scrollTo(0, 0);
      }, 150);
      document.addEventListener("focusout", settle);
      return () => document.removeEventListener("focusout", settle);
    }, []);
    useEffect(() => {
      const meta = document.querySelector('meta[name="viewport"]');
      if (!meta || !(navigator.standalone || (window.matchMedia && window.matchMedia("(display-mode: standalone)").matches))) return;
      let timer = 0, last = 0;
      const check = () => {
        const a = document.activeElement;
        if (document.hidden || Date.now() - last < 3000 || (a && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName))) return;
        const vv = window.visualViewport;
        const shifted = window.scrollY < 0 || (vv && vv.offsetTop < 0) || window.innerHeight - document.documentElement.clientHeight > 40;
        const short = window.innerWidth > window.innerHeight && window.outerHeight - window.innerHeight > 60 && window.outerHeight < 1200;
        if (!shifted && !short) return;
        last = Date.now();
        const content = meta.content;
        meta.content = content.replace("viewport-fit=cover", "viewport-fit=auto");
        setTimeout(() => { meta.content = content; }, 50);
      };
      const later = () => { clearTimeout(timer); timer = setTimeout(check, 350); };
      window.addEventListener("resize", later);
      document.addEventListener("visibilitychange", later);
      return () => { clearTimeout(timer); window.removeEventListener("resize", later); document.removeEventListener("visibilitychange", later); };
    }, []);
  }

  // L'essai des voyants : au démarrage, toutes les fenêtres de la navigation
  // s'allument un instant, puis ne restent que celles qui comptent.
  let tested = false;
  function useLampTest() {
    useLayoutEffect(() => {
      if (tested || !window.matchMedia || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
      tested = true;
      const root = document.documentElement;
      root.classList.add("is-lamp-test");
      const t = setTimeout(() => root.classList.remove("is-lamp-test"), 420);
      return () => { clearTimeout(t); root.classList.remove("is-lamp-test"); };
    }, []);
  }

  // Une application installée reste en mémoire des jours, avec le Brief de la
  // veille : revenir après une longue absence la recharge. Jamais sur un texte
  // commencé, ni le jour même sur une fenêtre ouverte. Sans réseau, ce sera dès
  // qu'il revient.
  function useFreshStart() {
    useEffect(() => {
      let left = Date.now(), due = false;
      // Seul l'évènement dit qu'on a écrit dans un champ : React tient sa valeur
      // par défaut à jour à chaque lettre.
      const written = new Set();
      const onInput = (e) => { if (e.target.matches("textarea, input:not([type=checkbox]):not([type=radio]):not([type=range]):not([type=search])")) written.add(e.target); };
      const onChange = () => {
        if (document.hidden) { if (!due) left = Date.now(); return; }
        const minutes = (Date.now() - left) / 60000;
        const sameDay = new Date(left).toDateString() === new Date().toDateString();
        if (minutes < (sameDay ? 120 : 30)) return;
        due = true;
        if (navigator.onLine === false) return;
        if (!busy(sameDay)) reloadIfReachable(sameDay);
      };
      const busy = (sameDay) => [...written].some((el) => el.isConnected && el.value.trim()) || (sameDay && !!document.querySelector("dialog[open]"));
      // navigator.onLine dit « en ligne » dans un tunnel ou derrière un portail captif : on ne jette
      // l'écran affiché que si la base répond. Sinon il reste, et on redemande trente secondes plus tard.
      let probing = false, again = 0;
      const reloadIfReachable = async (sameDay) => {
        if (probing) return;
        probing = true;
        clearTimeout(again);
        let reachable = false;
        try {
          await Promise.race([window.sb.query("pipeline_health", "select=pipeline_id&limit=1"), new Promise((_, no) => setTimeout(no, 5000))]);
          reachable = true;
        } catch (e) {}
        probing = false;
        // Pendant l'attente, un texte a pu être commencé : on regarde de nouveau.
        if (reachable) { if (!busy(sameDay)) window.location.reload(); }
        else again = setTimeout(() => { if (!document.hidden) onChange(); }, 30000);
      };
      const onOnline = () => { if (due && !document.hidden && !document.querySelector("dialog[open]")) onChange(); };
      document.addEventListener("input", onInput, true);
      document.addEventListener("visibilitychange", onChange);
      window.addEventListener("online", onOnline);
      return () => { clearTimeout(again); document.removeEventListener("input", onInput, true); document.removeEventListener("visibilitychange", onChange); window.removeEventListener("online", onOnline); };
    }, []);
  }
  // La soirée du Brief commence à 17 h et finit à 2 h, page restée ouverte ou non :
  // un seul réveil, à la prochaine de ces deux heures, et un coup d'œil au retour
  // sur la page, car un appareil en veille n'a pas sonné.
  function useEvening() {
    useEffect(() => {
      let timer = 0;
      const arm = () => { clearTimeout(timer); timer = setTimeout(look, window.cockpitDataLoader.untilEveningTurns(Date.now())); };
      const look = () => { if (!document.hidden) loadPilot(); arm(); };
      arm();
      document.addEventListener("visibilitychange", look);
      return () => { clearTimeout(timer); document.removeEventListener("visibilitychange", look); };
    }, []);
  }
  function useDevice() {
    useSystemColumn();
    useScreenRepair();
    useLampTest();
    useFreshStart();
    useEvening();
  }

  // ── État du jour : chaîne, jobs, soirée, sorties, miroir ──────────────
  // Lu après le montage, puis revu à chaque changement d'onglet, au retour sur la
  // page et quand la soirée commence ou finit (useEvening) : le chargeur
  // (cockpit/lib/data-loader.js, loadPilot*) garde ce qu'il a lu, seules les
  // tables qu'un geste vient de changer repartent en base. Partagé par le Brief
  // et par les voyants de la navigation. Chaque source échoue seule :
  // `undefined` = pas encore lue, `null` = rien à montrer. `partial` : une partie
  // n'a pas répondu ; ce qui est lu s'affiche, et `failed` dit qu'il en manque.
  const pilot = { state: {}, subs: new Set(), jobs: null };
  const emitPilot = (patch) => {
    if (Object.keys(patch).every((k) => pilot.state[k] !== undefined && JSON.stringify(pilot.state[k]) === JSON.stringify(patch[k]))) return;
    pilot.state = { ...pilot.state, ...patch };
    pilot.subs.forEach((fn) => fn());
  };

  // La visite de l'onglet Jobs d'avant aujourd'hui, d'où partent ses nouvelles et
  // sa fenêtre. Sans elle, on compte sur sept jours.
  function jobsVisit() {
    try { return window.jobsView.storedVisit((key) => localStorage.getItem(key), Date.now()).prev; } catch { return null; }
  }
  // Temps disponible choisi dans la Médiathèque pour la soirée en cours : même
  // clé et même règle que l'onglet (avant 2 h, c'est encore la veille au soir).
  function tonightBudget(nowMs) {
    try {
      const raw = JSON.parse(localStorage.getItem("mdt.tonightBudget") || "null");
      const d = new Date(nowMs);
      if (d.getHours() < 2) d.setDate(d.getDate() - 1);
      const p2 = (n) => String(n).padStart(2, "0");
      if (raw && raw.d === `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}` && (raw.b === null || raw.b === 30 || raw.b === 60)) return raw.b;
    } catch {}
    return 60;
  }
  // L'onglet Jobs ouvert fait foi : ses comptes remplacent ceux du démarrage.
  function setJobs(decide, stale) {
    const j = pilot.state.jobs || {};
    if (j.decide !== decide || j.stale !== stale) emitPilot({ jobs: decide || stale ? { ...j, decide, stale } : null });
  }
  function loadPilot() {
    const DL = window.cockpitDataLoader;
    if (!DL || !DL.loadPilotChannel) { emitPilot({ channel: null, jobs: null, tonight: null, agenda: null, mirror: null }); return; }
    const others = (key) => (pilot.state.failed || []).filter((k) => k !== key);
    const put = (key, promise, build, partial) => promise.then((raw) => {
      // Les mêmes comptages qu'avant : ceux que l'onglet Jobs a posés sont plus frais.
      if (key === "jobs" && raw === pilot.jobs) return;
      if (key === "jobs") pilot.jobs = raw;
      // Les mêmes relevés qu'il y a moins de cinq minutes : rien à recalculer.
      if (key === "channel") {
        if (raw === pilot.rows && Date.now() - pilot.rowsAt < 300000) return;
        Object.assign(pilot, { rows: raw, rowsAt: Date.now() });
      }
      let v = null;
      try { v = raw === null ? null : build(raw); } catch (e) { console.warn("[pilotage]", key, e); }
      emitPilot({ [key]: v, failed: partial && partial(raw) ? [...others(key), key] : others(key) });
    }, () => emitPilot({ [key]: pilot.state[key] || null, failed: [...others(key), key] }));
    put("channel", DL.loadPilotChannel(), (rows) => DL.buildPilotChannel(rows, Date.now()));
    put("jobs", DL.loadPilotJobs(jobsVisit()), (n) => (n.decide || n.stale ? n : null));
    put("mirror", DL.loadPilotMirror(), (row) => DL.buildPilotMirror(row, Date.now()));
    const library = DL.loadPilotMedia(), media = library.catch(() => null);
    put("tonight", library, (m) => DL.buildPilotTonight(m, Date.now(), tonightBudget(Date.now())));
    put("agenda", Promise.all([media, DL.loadPilotReleases()]), ([m, r]) => DL.buildPilotAgenda({
      franchises: m ? m.franchises : [], entries: m ? m.entries : [], mediaReleases: r.media, gameReleases: r.games,
    }, Date.now()), ([, r]) => !r.media || !r.games);
  }
  function usePilot(tab) {
    const state = React.useSyncExternalStore((fn) => { pilot.subs.add(fn); return () => pilot.subs.delete(fn); }, () => pilot.state);
    useEffect(loadPilot, [tab]);
    return state;
  }

  // Gestes du jour, sources en panne et voyants de la navigation : la même
  // lecture pour le Brief et pour la coque (cockpit/lib/brief-view.js).
  function useToday(data, tab) {
    const state = usePilot(tab);
    const healthRows = data && data.pipeline_health;
    const bv = window.briefView, sv = window.santeView;
    const health = sv && sv.bannerModel ? sv.bannerModel(healthRows, "brief", Date.now()) : { hits: [], recent: [], old: [] };
    const gestures = bv ? bv.gestures(state.channel, state.jobs) : [];
    // Ce qui n'a pas pu être lu : sans cette liste, une base muette passerait
    // pour une journée calme.
    const missing = bv ? bv.missing([...((data && data.failed) || []), ...(state.failed || [])]) : [];
    // Contrôle à l'arrêt, ou plus de la moitié des collectes jamais mesurée : on
    // ne sait pas si tout fonctionne.
    const known = healthRows && sv ? healthRows.filter((r) => sv.renderOf(r) !== "unknown").length : 0;
    const blind = !!health.checkStale || !known || known * 2 < healthRows.length;
    return { ...state, health, blind, gestures, missing, ready: state.channel !== undefined && state.jobs !== undefined, alerts: bv ? bv.navAlerts(gestures, health.recent.length, health.checkStale) : {} };
  }

  // La marque : un horizon artificiel. Même dessin que assets/icon-cockpit.svg.
  const Logo = () => (
    <svg className="nav-logo" viewBox="0 0 512 512" aria-hidden="true">
      <rect className="is-sky" width="512" height="512" /><path className="is-ground" d="M0 325 512 189V512H0Z" />
      <path className="is-wings" d="M78 262h100l78 74 78-74h100" fill="none" strokeWidth="44" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );

  // ── Navigation ────────────────────────────────────────────────────────
  // Une fenêtre par onglet, éteinte tant que rien ne presse. `alert` l'allume :
  // { tone: "bad" | "warn", count }. Dans la barre du téléphone, un nom trop long
  // pour sa touche s'y dit plus court (`bar`).
  const alertWords = (a) => (a.tone === "bad" ? fmt.plural(a.count, "alerte") : fmt.n(a.count) + " à traiter");
  function NavItem({ item, active, alert, onSelect, via = "sidebar" }) {
    const name = (via === "barre" && item.bar) || item.short || item.label;
    return (
      <button type="button" className={cx("nav-item", active && "is-active", alert && "is-" + alert.tone, name.length > 10 && "is-long")} aria-current={active ? "page" : undefined}
        title={item.label} aria-label={[item.label.includes(name) ? item.label : `${name}, ${item.label}`, alert && alertWords(alert)].filter(Boolean).join(", ")} onClick={() => onSelect(item.id, via)}>
        {alert ? <b className="nav-lamp">{alert.count}</b> : <Icon name={item.icon} size={24} />}
        <span className="nav-label">{name}</span>
      </button>
    );
  }

  function NavTree({ nav, activeId, alerts, onSelect }) {
    return (nav || []).map((group) => (
      <section key={group.group} className="nav-group">
        <h2 className="nav-group-title">{group.group}</h2>
        <ul>{group.items.map((item) => <li key={item.id}><NavItem item={item} active={item.id === activeId} alert={(alerts || {})[item.id]} onSelect={onSelect} /></li>)}</ul>
      </section>
    ));
  }

  const THEME_OPTIONS = [
    { value: "auto", icon: "clock", label: "Auto", title: "Automatique : suit l'appareil, et la nuit de 22 h à 6 h" },
    { value: "jour", icon: "sun", label: "Jour" },
    { value: "nuit", icon: "moon", label: "Nuit" },
  ];
  function ThemePicker({ size }) {
    const theme = window.cockpitTheme;
    const [choice, setChoice] = useState(() => (theme ? theme.choice() : "auto"));
    useEffect(() => (theme ? theme.subscribe(() => setChoice(theme.choice())) : undefined), []);
    if (!theme) return null;
    return <Seg className="nav-theme" size={size} label="Thème" value={choice} options={THEME_OPTIONS} onChange={(v) => theme.choose(v)} />;
  }

  const isMac = /Mac/.test(navigator.platform || "") && !(navigator.maxTouchPoints > 1);

  // `favorites` : les quatre onglets les plus ouverts sur cet appareil, figés
  // pour la session (ils ne bougent pas sous le pouce).
  function AppNav({ nav, favorites, activeId, alerts = {}, onSelect, onMore, moreOpen, onSearch, onHelp }) {
    const [collapsed, setCollapsed] = window.UI.useStored("cockpit-sb-collapsed", false);
    useEffect(() => {
      window.__cockpitToggleSidebar = () => setCollapsed((v) => !v);
      return () => { delete window.__cockpitToggleSidebar; };
    }, []);
    useLayoutEffect(() => {
      document.documentElement.classList.toggle("is-nav-rail", !!collapsed);
    }, [collapsed]);
    const scroller = useRef(null);
    // L'onglet actif reste visible dans la liste, d'où qu'on vienne.
    useEffect(() => {
      const el = scroller.current && scroller.current.querySelector(".nav-item.is-active");
      if (el && el.scrollIntoView) el.scrollIntoView({ block: "nearest" });
    }, [activeId]);
    const find = (id) => (nav || []).flatMap((g) => g.items).find((it) => it.id === id);
    const favs = (favorites || []).map(find).filter(Boolean);
    const inFavs = favs.some((it) => it.id === activeId);
    // Un onglet rare n'apparaît ici que s'il s'allume (place garantie dans la
    // colonne ; dans la barre du bas, c'est « Tout » qui porte son voyant).
    const calls = Object.keys(alerts).filter((id) => !favs.some((it) => it.id === id)).map(find).filter(Boolean).slice(0, 1);
    const hidden = calls[0] && calls[0].id !== activeId ? alerts[calls[0].id] : null;
    return (
      <nav className="nav" aria-label="Onglets">
        <div className="nav-brand">
          <button type="button" className="nav-mark" onClick={() => onSelect("brief", "sidebar")} title="Revenir au Brief" aria-label="Jarvis, revenir au Brief">
            <Logo /><span className="nav-label">Jarvis</span>
          </button>
          <Btn kind="bare" size="sm" className="nav-collapse" icon={collapsed ? "panel_open" : "panel_close"} aria-expanded={!collapsed}
            label={collapsed ? "Déplier la navigation (Ctrl+B)" : "Réduire la navigation (Ctrl+B)"} onClick={() => setCollapsed(!collapsed)} />
        </div>
        <button type="button" className="nav-item nav-search" onClick={onSearch} title="Rechercher un onglet, un article, un concept">
          <Icon name="search" size={20} /><span className="nav-label">Rechercher</span><kbd>{isMac ? "⌘" : "Ctrl"} K</kbd>
        </button>
        <ul className="nav-favs">
          {calls.map((item) => <li key={item.id} className="nav-call"><NavItem item={item} active={item.id === activeId} alert={alerts[item.id]} onSelect={onSelect} via="barre" /></li>)}
          {favs.map((item) => <li key={item.id}><NavItem item={item} active={item.id === activeId} alert={alerts[item.id]} onSelect={onSelect} via="barre" /></li>)}
          <li className="nav-more">
            <button type="button" className={cx("nav-item", !inFavs && "is-active", hidden && "has-" + hidden.tone)} onClick={onMore} aria-haspopup="dialog" aria-expanded={!!moreOpen}
              aria-label={(inFavs ? "Tout : tous les onglets" : "Tout : tous les onglets (l'onglet affiché est dans la liste)") + (hidden ? `, ${calls[0].label} : ${alertWords(hidden)}` : "")}>
              <Icon name="grid" size={24} /><span className="nav-label">Tout</span>
            </button>
          </li>
        </ul>
        <div className="nav-tree" ref={scroller}><NavTree nav={nav} activeId={activeId} alerts={alerts} onSelect={onSelect} /></div>
        <div className="nav-foot"><ThemePicker size="sm" /><Btn kind="bare" size="sm" icon="help" label="Raccourcis clavier (?)" onClick={onHelp} /></div>
      </nav>
    );
  }

  // Tous les onglets, pour les écrans où la barre n'en montre que quatre.
  function NavSheet({ open, onClose, nav, activeId, alerts, onSelect, onSearch }) {
    const large = window.UI.useMedia("(min-width: 720px)");
    return (
      <Sheet open={open} onClose={onClose} title="Tous les onglets" size="lg" className="nav-sheet" footer={large ? <ThemePicker /> : null}
        actions={<Btn kind="bare" icon="search" label="Rechercher" onClick={() => { onClose(); onSearch(); }} />}>
        <NavTree nav={nav} activeId={activeId} alerts={alerts} onSelect={onSelect} />
        {large ? null : <div className="nav-end"><ThemePicker /></div>}
      </Sheet>
    );
  }

  // ── Bandeau d'alarme ──────────────────────────────────────────────────
  // Existe parce que des pipelines ont échoué pendant des semaines pendant que
  // leurs onglets montraient du périmé sans le dire. Volontairement IMPOSSIBLE
  // à masquer : un bandeau qu'on peut faire taire est un bandeau qu'on oublie.
  // Il tient en une ligne et se déplie. Les pannes de moins de sept jours sont
  // nommées, les anciennes seulement comptées. Quand tout va bien, rien.
  // Le tri et les seuils sont dans lib/sante-view.js (bannerModel).
  // `said` : les pannes que l'onglet dit déjà lui-même (UI.Head).
  function HealthStrip({ panelId, rows, said, onNavigate }) {
    const sv = window.santeView;
    // Rendu hors de la frontière d'erreur : ne jamais lever d'exception ici.
    if (!sv || !sv.bannerModel) return null;
    const now = Date.now();
    const m = sv.bannerModel(rows, panelId, now);
    for (const list of ["hits", "recent", "old"]) m[list] = m[list].filter((r) => !said.includes(r.pipeline_id));
    if (!m.hits.length && !m.checkStale) return null;
    const lastCheck = m.lastCheck ? fmt.day(m.lastCheck) : null;
    if (!m.hits.length) {
      return <Notice tone="warn" icon="plug" title="Surveillance à l'arrêt">Le contrôle des sources n'a pas tourné depuis le {lastCheck}{"\u00a0"}: une panne peut passer inaperçue.</Notice>;
    }
    const alarm = m.recent.length > 0;
    const nameOf = (r) => (window.briefView ? window.briefView.nameOf(r) : r.label) || r.pipeline_id;
    // Une seule source : son nom et depuis quand. Plusieurs : leur nombre,
    // puis leurs noms s'ils tiennent en entier (shell.css).
    const list = alarm ? m.recent : m.old;
    const state = alarm ? "en panne" : "à l'arrêt";
    const title = list.length === 1 ? `${nameOf(list[0])} ${state}` : fmt.plural(list.length, `source ${state}`, `sources ${state}`);
    const age = list.length === 1 ? sv.fmtAge(list[0], now) : null;
    const detail = age ? `depuis ${age}` : alarm && list.length > 1 ? list.slice(0, 3).map(nameOf).join(", ") + (list.length > 3 ? ` et ${list.length - 3} de plus` : "") : list.length > 1 ? "depuis plus d'une semaine" : null;
    return (
      <details className={cx("health on-glass", alarm ? "is-alarm" : "is-old")}>
        <summary>
          <span className="health-title">{title}</span>
          {detail ? <span className="health-names">{detail}</span> : null}
          {alarm && m.old.length ? <span className="health-names">et {fmt.plural(m.old.length, "plus ancienne", "plus anciennes")}</span> : null}
          <Icon name="chevron_down" size={16} className="u-fold-mark" />
        </summary>
        <div className="health-body">
          <p className="u-note">Les onglets concernés affichent encore leurs dernières données valides.{m.checkStale ? ` Le contrôle lui-même n'a pas tourné depuis le ${lastCheck}\u00a0: ce relevé peut être incomplet.` : ""}</p>
          <ul>
            {m.hits.map((row) => (
              <li key={row.pipeline_id || row.label} className={m.recent.includes(row) ? "is-recent" : undefined}>
                <span className="health-label">{nameOf(row)}</span>
                <span className="health-cause">{row.status === "failing" ? "en échec" : "tourne à vide"}</span>
                <span className="health-age">{sv.fmtAge(row, now) || fmt.none}</span>
                {row.last_run_url ? <window.UI.Ext href={row.last_run_url} className="health-run" aria-label={`Voir le dernier passage : ${nameOf(row)}`}><Icon name="external" size={16} /></window.UI.Ext> : <span />}
              </li>
            ))}
          </ul>
          {onNavigate ? <Btn size="sm" onClick={() => onNavigate("sante")}>Ouvrir Santé</Btn> : null}
        </div>
      </details>
    );
  }

  // « Réessayer » disparaît avec la panne : le focus revient à la page.
  const again = (run) => () => { run(); document.getElementById("main-content").focus({ preventScroll: true }); };

  // Ce que l'onglet n'a pas pu lire (cockpitDataLoader.unread) : dit en tête de
  // page, pour qu'une liste vide ne passe pas pour « rien ».
  function UnreadNotice({ what, onRetry }) {
    if (!what.length) return null;
    return (
      <Notice tone="warn" title="Lecture incomplète" actions={<Btn size="sm" icon="refresh" onClick={again(onRetry)}>Réessayer</Btn>}>
        Il manque {window.briefView.listOf(what)}.
      </Notice>
    );
  }

  // ── Aide clavier ──────────────────────────────────────────────────────
  function ShortcutsSheet({ open, onClose, shortcuts }) {
    const groups = [];
    (shortcuts || []).forEach((s) => {
      let g = groups.find((x) => x.name === s.group);
      if (!g) groups.push(g = { name: s.group, items: [] });
      g.items.push(s);
    });
    return (
      <Sheet open={open} onClose={onClose} title="Raccourcis clavier" meta="Sur PC : Ctrl et Alt. Sur Mac : ⌘ et ⌥." className="keys">
        {groups.map((g) => (
          <section key={g.name}>
            <h3 className="u-h3">{g.name}</h3>
            <dl>{g.items.map((s, i) => <div key={i}><dt>{s.keys.map((k, j) => <kbd key={j}>{k}</kbd>)}</dt><dd>{s.label}</dd></div>)}</dl>
          </section>
        ))}
      </Sheet>
    );
  }

  // ── Attente et erreurs d'un onglet ────────────────────────────────────
  function PanelLoading({ title }) {
    return (
      <div className="u-page" aria-busy="true" aria-label={`Chargement : ${title}`}>
        <window.UI.Band><window.UI.Head title={title} meta="Chargement" /><window.UI.Skeleton rows={6} /></window.UI.Band>
      </div>
    );
  }
  function PanelFailure({ title, heading, message, detail, onRetry }) {
    // Le réseau revient : l'onglet repart sans attendre un geste.
    useEffect(() => { window.addEventListener("online", onRetry); return () => window.removeEventListener("online", onRetry); }, [onRetry]);
    return (
      <Page>
        <Band role="alert">
          <Head title={title} />
          <Empty icon="alert" title={heading || "Cet onglet n'a pas pu s'afficher"} action={<Btn kind="solid" icon="refresh" onClick={again(onRetry)}>Réessayer</Btn>}>{message}</Empty>
          {detail ? <More summary="Détail technique"><pre className="u-pre">{String(detail).slice(0, 400)}</pre></More> : null}
        </Band>
      </Page>
    );
  }

  // Un onglet qui plante n'emporte pas l'application : son erreur s'affiche à
  // sa place, avec de quoi réessayer. Changer d'onglet la remet à zéro.
  class PanelBoundary extends React.Component {
    constructor(props) { super(props); this.state = { err: null }; }
    static getDerivedStateFromError(err) { return { err }; }
    componentDidCatch(err, info) {
      console.error("[PanelBoundary]", err, info && info.componentStack);
      try { window.track && window.track("error_shown", { context: "panel:" + (this.props.panelId || "unknown"), message: String(err).slice(0, 200) }); } catch {}
    }
    componentDidUpdate(prev) {
      if (prev.panelId !== this.props.panelId && this.state.err) this.setState({ err: null });
    }
    render() {
      if (!this.state.err) return this.props.children;
      return <PanelFailure title={this.props.title} detail={this.state.err} onRetry={() => this.setState({ err: null })}
        message="Une erreur est survenue pendant l'affichage. Tes données ne sont pas touchées." />;
    }
  }

  // ── « En faire une idée » ─────────────────────────────────────────────
  // La même fenêtre depuis la Revue et depuis Signaux. `row` : ce qui rattache
  // l'idée à son origine (description, labels, related_trends). Pendant l'envoi,
  // la fenêtre reste : fermée, elle perdrait le texte si la base refuse. Ce qu'on y
  // a changé attend sur l'appareil jusqu'à ce que l'idée soit notée.
  function IdeaSheet({ draft, hint, row, source, onClose, onSaved, onNavigate }) {
    const [text, setText] = useState(() => drafts.under("idee.")[draft] || draft);
    const write = (value) => { setText(value); drafts.keep("idee." + draft, value === draft ? null : value); };
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState(null);
    const area = useRef(null), idea = window.cockpitNav.linkedIdea(text, row, new Date().toISOString());
    // Au clavier, un titre entier est choisi d'avance : on tape par-dessus, ou
    // Entrée ; un début de phrase se continue. Au doigt, on ne fait pas surgir
    // le clavier sans qu'il soit demandé.
    useEffect(() => {
      if (!area.current || !window.matchMedia("(hover: hover) and (pointer: fine)").matches) return;
      area.current.focus();
      area.current.setSelectionRange(text !== draft || /\s$/.test(draft) ? text.length : 0, text.length);
    }, []);
    const save = async () => {
      if (!idea || busy) return;
      setBusy(true);
      setError(null);
      try {
        const [saved] = await window.sb.write("POST", "business_ideas", idea);
        if (!saved || !saved.id) throw new Error("aucune ligne rendue");
        drafts.keep("idee." + draft, null);
        track("idea_captured", { id: saved.id, labels: idea.labels.length, source });
        // Le Carnet relit la base à sa prochaine ouverture.
        window.cockpitDataLoader.invalidateCache("ideas");
        onSaved();
        // Une fois la fenêtre fermée : le message se pose au-dessus des boutons.
        setTimeout(() => toast("Idée notée", { action: { label: "Voir", onClick: () => {
          try { localStorage.setItem("ideas-open-entry", saved.id); } catch {}   // lue par le Carnet à son arrivée
          onNavigate("ideas");
        } } }), 0);
      } catch (e) {
        console.error(`[${source}] création d'idée`, e);
        setError("L'idée n'a pas pu être enregistrée. Réessaie.");
        setBusy(false);
      }
    };
    return (
      <Sheet open onClose={() => { if (!busy) onClose(); }} on="paper" title="En faire une idée" actions={<Btn kind="solid" busy={busy} disabled={!idea} onClick={save}>Noter</Btn>}>
        <Field label="L'idée" error={error} hint={hint}>
          <textarea ref={area} className="u-area" rows={3} value={text} onChange={(e) => write(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); save(); } }} />
        </Field>
      </Sheet>
    );
  }

  window.Shell = { setJobs, useDevice, usePilot, useToday, IdeaSheet, AppNav, NavSheet, HealthStrip, UnreadNotice, ShortcutsSheet, PanelLoading, PanelFailure, PanelBoundary };
})();
