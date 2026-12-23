// Jeu d'icônes : grille de 24, un seul trait arrondi. Un onglet, une icône
// (tests/test_icons.mjs) : dans la barre du téléphone, deux onglets au même
// dessin ne se distinguent plus.
const ICON_PATHS = {
  sun: <><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41"/></>,
  star: <path d="M12 2l3 7 7 .5-5.5 4.5 2 7L12 17l-6.5 4 2-7L2 9.5 9 9z"/>,
  calendar: <><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4M8 3v4M3 11h18"/></>,
  search: <><circle cx="11" cy="11" r="7"/><path d="M21 21l-4.35-4.35"/></>,
  sparkles: <path d="M12 3l1.5 4.5L18 9l-4.5 1.5L12 15l-1.5-4.5L6 9l4.5-1.5zM19 14l.75 2.25L22 17l-2.25.75L19 20l-.75-2.25L16 17l2.25-.75z"/>,
  scale: <path d="M12 3v18M6 8l-4 7h8zm12 0l-4 7h8zM3 21h18"/>,
  paper: <><path d="M6 2h9l5 5v15H6z"/><path d="M14 2v6h6M9 13h6M9 17h6"/></>,
  target: <><circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1" fill="currentColor"/></>,
  bookmark: <path d="M6 3h12v18l-6-4-6 4z"/>,
  bookmark_filled: <path d="M6 3h12v18l-6-4-6 4z" fill="currentColor"/>,
  book: <path d="M4 4h7a3 3 0 0 1 3 3v14a3 3 0 0 0-3-3H4zM20 4h-7a3 3 0 0 0-3 3v14a3 3 0 0 1 3-3h7z"/>,
  wave: <path d="M2 12c2-4 4-4 6 0s4 4 6 0 4-4 6 0 4 4 6 0"/>,
  lightbulb: <path d="M9 18h6M10 22h4M8 14a5 5 0 1 1 8 0c-.5.6-1 1.4-1 2.5V18H9v-1.5c0-1.1-.5-1.9-1-2.5z"/>,
  toolbox: <path d="M3 9h18v11H3zM8 9V5h8v4M3 14h18"/>,
  user: <><circle cx="12" cy="8" r="4"/><path d="M4 21c0-4 4-7 8-7s8 3 8 7"/></>,
  activity: <path d="M2 12h4l3-9 6 18 3-9h4"/>,
  gamepad: <><rect x="2" y="7" width="20" height="12" rx="4"/><path d="M7 12h3M8.5 10.5v3M15 12h.01M18 13h.01"/></>,
  tv: <><rect x="2" y="7" width="20" height="13" rx="2"/><path d="M8 2l4 5 4-5"/></>,
  wallet: <><rect x="2" y="6" width="20" height="14" rx="2"/><path d="M16 12h4M2 10h20"/></>,
  clock: <><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 3"/></>,
  arrow_up: <path d="M12 19V5M5 12l7-7 7 7"/>,
  arrow_down: <path d="M12 5v14M19 12l-7 7-7-7"/>,
  arrow_right: <path d="M5 12h14M12 5l7 7-7 7"/>,
  arrow_left: <path d="M19 12H5M12 19l-7-7 7-7"/>,
  share: <path d="M4 12v7a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-7M16 6l-4-4-4 4M12 2v13"/>,
  printer: <><path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2M6 9V3a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v6"/><rect x="6" y="14" width="12" height="8" rx="1"/></>,
  file_text: <><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6M8 13h8M8 17h8M8 9h2"/></>,
  dot: <circle cx="12" cy="12" r="4" fill="currentColor"/>,
  play: <path d="M6 4l14 8-14 8z" fill="currentColor"/>,
  check: <path d="M4 12l5 5L20 6"/>,
  plus: <path d="M12 5v14M5 12h14"/>,
  chevron_right: <path d="M9 6l6 6-6 6"/>,
  chevron_down: <path d="M6 9l6 6 6-6"/>,
  plug: <path d="M9 2v5M15 2v5M6 7h12v4a6 6 0 0 1-12 0zM12 17v5"/>,
  archive: <><rect x="3" y="4" width="18" height="4"/><path d="M5 8v12h14V8M10 13h4"/></>,
  filter: <path d="M3 4h18l-7 9v6l-4 2v-8z"/>,
  pin: <path d="M12 22v-7M7 2h10l-1 4 2 3-2 5H8l-2-5 2-3z"/>,
  pin_filled: <path d="M12 22v-7M7 2h10l-1 4 2 3-2 5H8l-2-5 2-3z" fill="currentColor"/>,
  chevron_left: <path d="M15 6l-6 6 6 6"/>,
  moon: <path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/>,
  square: <rect x="4" y="4" width="16" height="16" rx="1"/>,
  x: <path d="M5 5l14 14M19 5L5 19"/>,
  envelope: <><rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 7l9 7 9-7"/></>,
  envelope_open: <path d="M3 10l9-7 9 7v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2zM3 10l9 6 9-6"/>,
  thumbs_up: <><path d="M7 10v11M3 11l4-1v10H3zM11 10V7a3 3 0 0 1 3-3l1 3-1.5 3H18a2 2 0 0 1 2 2l-1 7a2 2 0 0 1-2 2h-6a2 2 0 0 1-2-2v-9z"/></>,
  thumbs_down: <><path d="M17 14V3m4 10l-4 1V4h4zM13 14v3a3 3 0 0 1-3 3l-1-3 1.5-3H6a2 2 0 0 1-2-2l1-7a2 2 0 0 1 2-2h6a2 2 0 0 1 2 2v9z"/></>,
  sliders: <><path d="M4 21v-7M4 10V3M12 21v-9M12 8V3M20 21v-5M20 12V3M1 14h6M9 8h6M17 16h6"/></>,
  edit: <path d="M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/>,
  refresh: <><path d="M23 4v6h-6"/><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"/></>,
  download: <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M7 10l5 5 5-5M12 15V3"/>,
  // Barre d'onglets mobile et palette de commandes.
  external: <path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/>,
  // Un dessin par onglet (cockpit/nav.js).
  horizon: <><circle cx="12" cy="12" r="9"/><path d="M3.3 13.5h5.2L12 17l3.5-3.5h5.2"/></>,
  cards: <><rect x="4" y="9" width="16" height="12" rx="2"/><path d="M6.5 5.5h11M9 2.5h6"/></>,
  antenna: <><circle cx="5.5" cy="18.5" r="1.6" fill="currentColor"/><path d="M4 11.5a8.5 8.5 0 0 1 8.5 8.5M4 4.5A15.5 15.5 0 0 1 19.5 20"/></>,
  terminal: <><rect x="3" y="4" width="18" height="16" rx="2.5"/><path d="M7 9l3 3-3 3M13 15h4"/></>,
  ball: <><circle cx="12" cy="12" r="9"/><path d="M12 7.6l4.2 3-1.6 4.9H9.4l-1.6-4.9zM12 7.6V3M16.2 10.6l4.3-1.4M14.6 15.5l2.7 3.7M9.4 15.5l-2.7 3.7M7.8 10.6L3.5 9.2"/></>,
  joystick: <><circle cx="12" cy="5.5" r="2.8"/><path d="M12 8.5V15M4 15h16v5.5H4zM15.5 12.5h2"/></>,
  clapper: <path d="M4 10.5h16V20H4zM4 10.5l-.9-3.6L18.6 3l.9 3.6zM8.2 5.7l2.6 3M13.2 4.4l2.6 3"/>,
  history: <path d="M3.5 12a8.5 8.5 0 1 0 2.7-6.2L3.5 8.3M3.5 3.6v4.7h4.7M12 7.5V12l3.2 2"/>,
  radar: <><circle cx="12" cy="12" r="9"/><path d="M12 12l6.4-6.4"/><path d="M12 7.5a4.5 4.5 0 1 0 4.5 4.5"/></>,
  map: <path d="M9 4L3 6.5V20l6-2.5 6 2.5 6-2.5V4l-6 2.5zM9 4v13.5M15 6.5V20"/>,
  briefcase: <><rect x="3" y="7.5" width="18" height="12.5" rx="2"/><path d="M9 7.5V5.5A1.5 1.5 0 0 1 10.5 4h3A1.5 1.5 0 0 1 15 5.5v2M3 13h18"/></>,
  channel: <><rect x="3" y="5" width="18" height="14" rx="3"/><path d="M10.2 9.2v5.6l4.8-2.8z" fill="currentColor"/></>,
  gauge: <><path d="M4.6 18.5a9 9 0 1 1 14.8 0"/><path d="M12 14.5l4-5.5"/><circle cx="12" cy="14.5" r="1.4" fill="currentColor"/></>,
  flask: <path d="M9 3h6M10 3v6.2L4.8 18a2 2 0 0 0 1.8 3h10.8a2 2 0 0 0 1.8-3L14 9.2V3M7.4 15h9.2"/>,
  // Commandes de la coque et états.
  grid: <><rect x="3.5" y="3.5" width="7" height="7" rx="1.5"/><rect x="13.5" y="3.5" width="7" height="7" rx="1.5"/><rect x="3.5" y="13.5" width="7" height="7" rx="1.5"/><rect x="13.5" y="13.5" width="7" height="7" rx="1.5"/></>,
  help: <><circle cx="12" cy="12" r="9"/><path d="M9.4 9.4a2.7 2.7 0 1 1 3.7 2.5c-.7.3-1.1.8-1.1 1.6v.3M12 16.8v.1"/></>,
  info: <><circle cx="12" cy="12" r="9"/><path d="M12 11v5.5M12 7.6v.1"/></>,
  alert: <path d="M12 3.5L2.5 20h19zM12 10v4.5M12 17.2v.1"/>,
  panel_close: <><rect x="3" y="4.5" width="18" height="15" rx="2.5"/><path d="M9 4.5v15M16 9.5L13.5 12l2.5 2.5"/></>,
  panel_open: <><rect x="3" y="4.5" width="18" height="15" rx="2.5"/><path d="M9 4.5v15M13.5 9.5L16 12l-2.5 2.5"/></>,
  headphones: <path d="M4 14v-2a8 8 0 0 1 16 0v2M4 14h2.5a1 1 0 0 1 1 1v4a1 1 0 0 1-1 1H5.5A1.5 1.5 0 0 1 4 18.5zM20 14h-2.5a1 1 0 0 0-1 1v4a1 1 0 0 0 1 1h1a1.5 1.5 0 0 0 1.5-1.5z"/>,
  speaker: <path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5zM15.5 9.2a4 4 0 0 1 0 5.6M18.2 6.6a7.6 7.6 0 0 1 0 10.8"/>,
  copy: <><rect x="8.5" y="8.5" width="12" height="12" rx="2"/><path d="M5.5 15.5h-1a1.5 1.5 0 0 1-1.5-1.5V4.5A1.5 1.5 0 0 1 4.5 3H14a1.5 1.5 0 0 1 1.5 1.5v1"/></>,
  trash: <path d="M4 6.5h16M9 6.5V4h6v2.5M6.5 6.5L7.5 20h9l1-13.5M10 10.5v6M14 10.5v6"/>,
  undo: <path d="M8.5 5L4 9.5 8.5 14M4 9.5h10.5a5.5 5.5 0 0 1 0 11H9"/>,
};

// Un nom inconnu retombe sur la pastille, mais le dit une fois dans la
// console : en silence, une faute de frappe passait pour une icône voulue.
const ICON_WARNED = {};
function Icon({ name, size = 20, stroke = 1.75, style, className }) {
  if (!ICON_PATHS[name] && !ICON_WARNED[name]) {
    ICON_WARNED[name] = true;
    try { console.warn("[Icon] icône inconnue :", name); } catch (e) {}
  }
  const path = ICON_PATHS[name] || ICON_PATHS.dot;
  return (
    <svg
      width={size} height={size} viewBox="0 0 24 24"
      fill="none" stroke="currentColor"
      strokeWidth={stroke} strokeLinecap="round" strokeLinejoin="round"
      style={style} className={className ? "icon " + className : "icon"}
      aria-hidden="true"
    >{path}</svg>
  );
}

window.Icon = Icon;
