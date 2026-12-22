// Sidebar — shared component across themes
// Features: Collapsible rail mode, enriched footer

const SB_COLLAPSED_KEY = "cockpit-sb-collapsed";

function useSbLocalState(key, defaultVal) {
  const [val, setVal] = React.useState(() => {
    try {
      const raw = localStorage.getItem(key);
      return raw == null ? defaultVal : JSON.parse(raw);
    } catch { return defaultVal; }
  });
  React.useEffect(() => {
    try { localStorage.setItem(key, JSON.stringify(val)); } catch {}
  }, [key, val]);
  return [val, setVal];
}

// Repli si components-mobile.jsx manque : pas de mode tiroir.
function sbNotMobile() { return false; }

// Groupe de la sidebar qui contient un onglet (null si inconnu).
function sbGroupOf(nav, id) {
  const g = (nav || []).find((gr) => (gr.items || []).some((it) => it.id === id));
  return g ? g.group : null;
}

function Sidebar({ theme, activeId, onSelect, data, onThemeChange, mobileOpen = false, onMobileClose, onOpenPalette }) {
  const nav = data.nav || [];
  const [openGroups, setOpenGroups] = useSbLocalState(
    "cockpit-sb-open-groups",
    Object.fromEntries(nav.map((g, i) => [g.group, i === 0]))
  );
  const [collapsed, setCollapsed] = useSbLocalState(SB_COLLAPSED_KEY, false);
  // Sous 760 px la sidebar est un tiroir : le mode rail mémorisé sur un grand
  // écran ne s'y applique pas. Sinon le tiroir s'ouvrait en icônes seules,
  // sans bouton pour en sortir.
  const isMobile = (window.useIsMobile || sbNotMobile)();
  const rail = collapsed && !isMobile;
  const asideRef = React.useRef(null);
  const [explicit, setExplicit] = React.useState(() => {
    try { return localStorage.getItem("cockpit-theme-explicit") === "1"; }
    catch { return false; }
  });
  const pickAutoTheme = () => {
    const h = new Date().getHours();
    return (h >= 22 || h < 6) ? "obsidian" : "dawn";
  };
  const handleThemePick = (id) => {
    if (onThemeChange) onThemeChange(id);
    setExplicit(true);
  };
  const handleAutoPick = () => {
    if (onThemeChange) onThemeChange(pickAutoTheme());
    try { localStorage.removeItem("cockpit-theme-explicit"); } catch {}
    setExplicit(false);
  };
  const vibe = theme.vibe;

  // Expose toggle on window so the global Ctrl+B shortcut in app.jsx can
  // flip the rail through the owner of the state rather than fighting
  // localStorage.
  React.useEffect(() => {
    window.__cockpitToggleSidebar = () => setCollapsed(v => !v);
    return () => { if (window.__cockpitToggleSidebar) delete window.__cockpitToggleSidebar; };
  }, []);

  // Le groupe de l'onglet actif s'ouvre de lui-même : arriver sur un onglet
  // par un lien, la palette, un raccourci ou la barre mobile ne doit pas le
  // laisser caché dans un groupe replié. On peut toujours le refermer.
  const activeGroup = sbGroupOf(nav, activeId);
  React.useEffect(() => {
    if (activeGroup) setOpenGroups((prev) => (prev && prev[activeGroup] ? prev : { ...prev, [activeGroup]: true }));
  }, [activeGroup]);

  // Tiroir ouvert : le focus y entre (sur l'onglet actif), pour le clavier
  // et les lecteurs d'écran.
  React.useEffect(() => {
    if (!isMobile || !mobileOpen || !asideRef.current) return;
    const el = asideRef.current.querySelector(".sb-link.is-active") || asideRef.current.querySelector(".sb-link");
    if (el) { try { el.focus({ preventScroll: true }); } catch {} }
  }, [isMobile, mobileOpen]);

  const renderLink = (item) => {
    const isActive = activeId === item.id;
    return (
      <li key={item.id}>
        <button
          className={`sb-link ${isActive ? "is-active" : ""}`}
          onClick={() => onSelect(item.id, "sidebar")}
          title={rail ? item.label : undefined}
          aria-current={isActive ? "page" : undefined}
        >
          <Icon name={item.icon} size={15} stroke={1.75} />
          <span className="sb-link-label">{item.label}</span>
          {item.unread ? (
            <span className="sb-unread">{item.unread}</span>
          ) : item.count ? (
            <span className="sb-count">{item.count}</span>
          ) : null}
        </button>
      </li>
    );
  };

  const platform = (typeof navigator !== 'undefined' && navigator.platform) || '';
  const ua = (typeof navigator !== 'undefined' && navigator.userAgent) || '';
  const isIOS = /iPad|iPhone|iPod/.test(ua) || (platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const isMac = /Mac/.test(platform) && !isIOS;
  const kbdSym = (isMac || isIOS) ? '⌘' : 'Ctrl';

  const streak = Number.isFinite(data.stats.streak) ? data.stats.streak : null;

  // Tiroir fermé sur mobile : hors de l'écran ET hors du parcours clavier.
  const inertProps = isMobile && !mobileOpen ? { inert: "" } : {};

  return (
    <aside
      id="cockpit-sidebar"
      ref={asideRef}
      className={`sb ${rail ? "is-collapsed" : ""} ${mobileOpen ? "is-mobile-open" : ""}`}
      data-vibe-density={vibe.density}
      {...inertProps}
    >
      <div className="sb-head">
        <div className="sb-brand">
          <span className="sb-logo-mark" aria-hidden="true">
            {theme.id === "obsidian" ? "◈" : theme.id === "atlas" ? "◼" : "✦"}
          </span>
          <div className="sb-logo-text">
            <div className="sb-logo-name">Jarvis</div>
          </div>
        </div>
        <button
          className="sb-rail-toggle"
          onClick={() => setCollapsed(!collapsed)}
          title={collapsed ? "Déplier la sidebar" : "Réduire en rail"}
          aria-label={collapsed ? "Déplier" : "Réduire"}
        >
          <Icon name={collapsed ? "chevron_right" : "chevron_left"} size={12} stroke={2} />
        </button>
      </div>

      <nav className="sb-nav" aria-label="Navigation principale">
        {nav.map((group) => {
          const open = !!openGroups[group.group];
          // En rail, les titres de groupe sont masqués et inertes : tous les
          // onglets restent visibles, sinon ceux des groupes repliés étaient
          // inatteignables sans quitter le rail.
          const showItems = open || rail;
          const hasHiddenUnread = !showItems && group.items.some(it => it.unread);
          return (
            <div key={group.group} className={`sb-group ${showItems ? "is-open" : ""}`}>
              <button
                className="sb-group-label"
                onClick={() => setOpenGroups({ ...openGroups, [group.group]: !open })}
                aria-expanded={showItems}
                tabIndex={rail ? -1 : undefined}
                aria-hidden={rail ? "true" : undefined}
              >
                <span className="sb-group-chev">
                  <Icon name="chevron_right" size={10} stroke={2.5} />
                </span>
                <span>{group.group}</span>
                {hasHiddenUnread && <span className="sb-group-hotdot" title="Nouvelles notifs" />}
              </button>
              {showItems && (
                <ul className="sb-items">
                  {group.items.map((item) => renderLink(item))}
                </ul>
              )}
            </div>
          );
        })}
      </nav>

      {/* ═══════ FOOTER v2 ═══════ */}
      <div className="sb-foot">
        {/* Row 1: Streak */}
        {streak === null ? (
          <div className="sb-foot-streak sb-foot-streak--empty">
            <span className="sb-foot-streak-icon" aria-hidden="true">
              <Icon name="flame" size={13} stroke={1.75} />
            </span>
            <div className="sb-foot-streak-meta">
              <span>streak veille</span>
            </div>
          </div>
        ) : streak === 0 ? (
          <div className="sb-foot-streak sb-foot-streak--zero">
            <div className="sb-foot-streak-main">
              <span className="sb-foot-streak-icon sb-foot-streak-zero" aria-hidden="true">
                <Icon name="flame" size={13} stroke={1.75} />
              </span>
              <span className="sb-foot-streak-num sb-foot-streak-zero" aria-hidden="true">·</span>
            </div>
            <div className="sb-foot-streak-meta">
              <span className="sb-foot-streak-zero-msg">Premier jour. Lis 1 article pour démarrer.</span>
            </div>
          </div>
        ) : (
          <div className="sb-foot-streak">
            <div className="sb-foot-streak-main">
              <span className="sb-foot-streak-icon" aria-hidden="true">
                <Icon name="flame" size={13} stroke={1.75} />
              </span>
              <span className="sb-foot-streak-num">{streak}</span>
              <span className="sb-foot-streak-unit">j</span>
            </div>
            <div className="sb-foot-streak-meta">
              <span>streak veille</span>
            </div>
          </div>
        )}

        {/* Row 2: Theme toggle + palette (Ctrl+K) */}
        <div className="sb-foot-bottom">
          <div className={`sb-theme-toggle ${explicit ? "is-explicit" : "is-auto"}`} role="group" aria-label="Thème">
            <button
              className={`sb-theme-btn ${explicit && theme.id === "dawn" ? "is-active" : ""}`}
              onClick={() => handleThemePick("dawn")}
              title="Thème Dawn"
              aria-label="Thème Dawn"
            >
              <Icon name="sun" size={12} stroke={1.75} />
            </button>
            <button
              className={`sb-theme-btn ${explicit && theme.id === "obsidian" ? "is-active" : ""}`}
              onClick={() => handleThemePick("obsidian")}
              title="Thème Obsidian"
              aria-label="Thème Obsidian"
            >
              <Icon name="moon" size={12} stroke={1.75} />
            </button>
            <button
              className={`sb-theme-btn ${explicit && theme.id === "atlas" ? "is-active" : ""}`}
              onClick={() => handleThemePick("atlas")}
              title="Thème Atlas"
              aria-label="Thème Atlas"
            >
              <Icon name="square" size={12} stroke={1.75} />
            </button>
            <button
              className={`sb-theme-btn sb-theme-btn--auto ${!explicit ? "is-active" : ""}`}
              onClick={handleAutoPick}
              title="Suivre l'heure (auto)"
              aria-label="Suivre l'heure"
            >
              <Icon name="clock" size={12} stroke={1.75} />
            </button>
          </div>
          {onOpenPalette ? (
            <button
              type="button"
              className="sb-foot-kbd sb-foot-kbd--btn"
              onClick={() => onOpenPalette()}
              title={`Palette de commandes (${kbdSym}+K)`}
              aria-label={`Rechercher et naviguer (${kbdSym}+K)`}
            >
              {isMobile ? (
                <>
                  <Icon name="search" size={13} stroke={1.75} />
                  <span className="sb-foot-kbd-text">Rechercher</span>
                </>
              ) : (
                <>
                  <span className="sb-kbd">{kbdSym}</span>
                  <span className="sb-kbd">K</span>
                </>
              )}
            </button>
          ) : (
            <div className="sb-foot-kbd">
              <span className="sb-kbd">{kbdSym}</span>
              <span className="sb-kbd">K</span>
            </div>
          )}
        </div>
      </div>
    </aside>
  );
}

window.Sidebar = Sidebar;
