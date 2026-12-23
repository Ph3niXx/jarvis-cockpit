// cockpit/panel-veille-outils.jsx
// Veille outils. La question : quel outil existe pour faire telle chose, et
// comment je l'installe ? Une recherche, trois vues, une fiche :
// - Pour Claude (catalogue) : les intégrations, table claude_ecosystem ;
// - Outils d'IA (panorama) : rangés par usage et par prix, table ai_landscape ;
// - Nouveautés (veille) : ce qui a changé chez Claude, table claude_veille.
// Une recherche parcourt les trois d'un coup : c'est la vue « Tout », qui ne
// vit que le temps de la recherche et ne tient compte d'aucun filtre.
//
// L'écran ne présume d'aucune cadence : l'en-tête donne la date du dernier
// relevé, lue dans les données, et dit quand plus rien n'arrive.
//
// Écritures : une file par fiche (un second geste part après le premier, aucun
// n'est jeté). Le choix s'affiche tout de suite et revient en arrière si la
// base refuse ; l'échec se lit au bas de la fiche, ou dans un message bref si
// elle n'est plus à l'écran. Quitter l'onglet n'interrompt rien. Le cache du
// chargeur est vidé, pour que le retour sur l'onglet relise la base.
(function () {
  const { useState, useEffect, useLayoutEffect, useMemo, useRef, useDeferredValue } = React;
  const {
    cx, fmt, track, toast, toTop, copy, drafts, useKept, useRoom, useKeys, Split, Head, Section, Strips, Strip, List, Row, Btn, Rest, Ext, Seg, Chip, Chips, Search, Select, Field, Sheet, More, Notice, Empty,
  } = window.UI;
  const Icon = window.Icon;

  window.VEILLE_OUTILS_DATA = window.VEILLE_OUTILS_DATA || {
    items: [], summary: null, last_run: null,
    ecosystem: [], eco_last_seen: null,
    panorama: [], pano_last_seen: null,
    failed: { veille: false, ecosystem: false, panorama: false },
  };

  // Lignes montrées d'un coup : une vue en compte des centaines, et la vue
  // « Tout » ne donne que les premières de chacune (toutes, à deux près).
  const PAGE = 40;
  const FIRST = 5;
  const atFirst = (n) => (n > FIRST + 2 ? FIRST : n);

  // ── Vocabulaire ───────────────────────────────────────────────────────
  // `stale` : nombre de jours au-delà duquel l'en-tête dit le relevé arrêté.
  // `filters` : les filtres qui la concernent. `event` : l'événement de
  // télémétrie de chaque champ écrit.
  const VIEWS = [
    {
      id: "catalogue", label: "Pour Claude", filters: ["type", "role", "tags"], at: "parmi les intégrations de Claude", none: "Aucune intégration relevée", lost: "Les intégrations de Claude n'ont pas pu être lues",
      list: "ecosystem", failed: "ecosystem", seen: "eco_last_seen", stale: 45, table: "claude_ecosystem", cacheKey: "claude_ecosystem", note: "user_notes",
      event: { status: "ecosystem_status_changed", is_pinned: "ecosystem_pin_toggled", user_priority: "ecosystem_priority_set", user_notes: "ecosystem_notes_saved" },
    },
    {
      id: "panorama", label: "Outils d'IA", filters: ["use", "zone", "price"], at: "parmi les outils d'IA", none: "Aucun outil relevé", lost: "Les outils d'IA n'ont pas pu être lus",
      list: "panorama", failed: "panorama", seen: "pano_last_seen", stale: 45, table: "ai_landscape", cacheKey: "ai_landscape", note: "user_notes",
      event: { status: "panorama_status_changed", is_pinned: "panorama_pin_toggled", user_priority: "panorama_priority_set", user_notes: "panorama_notes_saved" },
    },
    {
      id: "veille", label: "Nouveautés", filters: ["topic", "urgency"], at: "dans les nouveautés", none: "Aucune nouveauté relevée", lost: "Les nouveautés n'ont pas pu être lues",
      list: "items", failed: "veille", seen: "last_run", stale: 14, table: "claude_veille", cacheKey: "veille_outils", note: "notes",
      event: { status: "veille_outils_status_changed", notes: "veille_outils_notes_saved" },
    },
  ];
  const VIEW = Object.fromEntries(VIEWS.map((v) => [v.id, v]));

  // Types d'intégration. « Autre » est un filtre, jamais une étiquette (`mute`).
  // `root` : ce qui, dans un nom, dit déjà le type (« Zoom MCP Connector »).
  const TYPES = [
    { id: "mcp_server", label: "MCP", full: "Serveur MCP" },
    { id: "skill", label: "Skill" },
    { id: "cowork_plugin", label: "Plugin", full: "Plugin Cowork" },
    { id: "connector", label: "Connecteur", root: "connect" },
    { id: "ide_integration", label: "IDE", full: "Extension d'IDE" },
    { id: "framework", label: "Framework" },
    { id: "agent_runtime", label: "Agent" },
    { id: "sdk", label: "SDK" },
    { id: "other", label: "Autre", mute: true },
  ];
  const TYPE = Object.fromEntries(TYPES.map((t) => [t.id, t]));

  // Le sens d'une intégration, dit par ce qu'elle fait.
  const ROLE = { inbound: "Enrichit Claude", outbound: "Utilise Claude", both: "Dans les deux sens" };

  // Usages des outils d'IA, dans l'ordre d'affichage : le terrain direct
  // d'abord, ce qu'il suffit de savoir situer ensuite. `note` : le critère qui
  // aide à choisir entre les outils de cet usage. `asks` : les mots qu'on taperait
  // pour le trouver, quand l'intitulé ne les dit pas.
  const USES = [
    { id: "code", label: "Agents de code et CLI", asks: "developpement programmation", note: "Le classement d'août 2026 est mené par des agents en ligne de commande, pas par des IDE." },
    { id: "claude_stack", label: "L'écosystème Claude payé", note: "Tout ce bloc est inclus dans un abonnement Pro à 20 $. Le gâchis courant est de payer Pro et de n'utiliser que le chat." },
    { id: "mcp", label: "Serveurs MCP", note: "Peu de serveurs valent mieux que beaucoup : chacun ajoute ses outils au budget de contexte, et chaque accès donné élargit la surface de confiance." },
    { id: "veille", label: "Veille, lecture, recherche", asks: "rss article actualite", note: "Le cockpit fait la collecte. Ces outils couvrent l'autre moitié : lire ce qui a été collecté, interroger un corpus fermé sans qu'il invente." },
    { id: "llm_local", label: "LLM local sur 8 Go", asks: "modele", note: "Le critère utile n'est pas le score, c'est « tient-il en mémoire vidéo au contexte dont j'ai besoin »." },
    { id: "orchestration", label: "Orchestration", asks: "automatiser workflow framework agent", note: "Deux familles : les canevas visuels quand l'IA n'est qu'une étape, les frameworks quand l'agent est le produit." },
    { id: "data", label: "Données et vectoriel", note: "La question n'est pas « quelle est la meilleure base vectorielle » mais « ai-je un volume qui justifie une base de plus »." },
    { id: "metier_rte", label: "Métier RTE et cérémonies", asks: "reunion", note: "Ce qui départage n'est pas la qualité du résumé, c'est la présence d'un robot dans la visio." },
    { id: "carriere", label: "Carrière et opportunités", asks: "emploi cv", note: "Jobs couvre la recherche d'offres. Ces outils couvrent la suite : adapter, passer les filtres des recruteurs, suivre les candidatures." },
    { id: "image", label: "Image", asks: "logo illustration dessin", note: "Le meilleur outil gratuit est aujourd'hui un modèle de frontière, pas un modèle au rabais." },
    { id: "video", label: "Vidéo", note: "Facturation à la seconde produite : c'est le poste où l'on brûle un budget sans s'en rendre compte." },
    { id: "voix", label: "Voix et transcription", note: "La dictée est devenue un gain de vitesse au clavier. Whisper en local reste le plancher gratuit." },
    { id: "bureautique", label: "Bureautique et documents", note: "Le piège commun : des crédits gratuits en bloc unique, non renouvelés. Vérifie si l'offre gratuite se recharge." },
    { id: "navigateur", label: "Navigateur et pilotage d'écran", asks: "formulaire ordinateur", note: "L'usage réel : ce qui vit derrière un identifiant, sans API." },
    { id: "observabilite", label: "Observabilité et évaluation", note: "Dès qu'un traitement tourne seul, il faut des traces, sinon la panne se découvre des semaines plus tard." },
    { id: "agent_perso", label: "Agents personnels", asks: "assistant", note: "La catégorie qui a explosé en 2026, et celle où le rapport entre risque et bénéfice est le plus mal compris." },
    { id: "other", label: "Autres usages" },
  ];
  const USE = Object.fromEntries(USES.map((u, i) => [u.id, { ...u, at: i }]));
  const useOf = (r) => USE[r.use_case] || USE.other;
  const PRICE = { free: "Gratuit", freemium: "Freemium", paid: "Payant" };

  // Rubriques des nouveautés.
  const TOPICS = [
    { id: "jarvis_applicable", label: "Pour Jarvis" },
    { id: "claude_general", label: "Claude" },
    { id: "complementary_tools", label: "Outils autour" },
    { id: "other_news", label: "Autres" },
  ];
  const TOPIC = Object.fromEntries(TOPICS.map((t) => [t.id, t.label]));

  const PRIORITY = { high: "Haute", medium: "Moyenne", low: "Basse" };
  const PRIORITY_ORDER = { high: 0, medium: 1, low: 2 };
  const EFFORT = { XS: "Très léger", S: "Léger", M: "Moyen", L: "Lourd" };
  const EFFORT_ORDER = { XS: 0, S: 1, M: 2, L: 3 };
  // Le suivi d'une nouveauté : son état, un fait, et les gestes qui l'en font
  // sortir, le plus probable d'abord.
  const STATUS = { new: "À trier", in_progress: "En cours", applied: "Appliquée", dismissed: "Écartée" };
  const DONE = ["applied", "J'ai appliqué"], ASIDE = ["dismissed", "Écarter"], BACK = ["new", "Remettre"];
  const MOVES = { new: [DONE, ["in_progress", "Commencer"], ASIDE], in_progress: [DONE, ASIDE, BACK], applied: [["in_progress", "Reprendre"], BACK], dismissed: [BACK, ["in_progress", "Commencer"]] };
  // Mis de côté : écarté, archivé, ou une nouveauté déjà appliquée.
  const isAside = (r) => /^(applied|dismissed|archived)$/.test(r.status || "");

  // ── Réglages gardés sur l'appareil ────────────────────────────────────
  // En texte brut, sous leurs clés d'origine. Une valeur qui n'existe plus est
  // ignorée : elle viderait la liste sans le dire.
  const stored = (key, allowed, fallback) => { try { const v = localStorage.getItem(key); return allowed.includes(v) ? v : fallback; } catch { return fallback; } };
  const store = (key, value) => { try { localStorage.setItem(key, value); } catch {} };
  // Les filtres des trois vues, et ceux qu'on retrouve d'une visite à l'autre.
  // `aside` : ne montrer que ce qui est mis de côté, le temps d'y reprendre une fiche.
  const NONE = { type: "all", role: "all", tags: [], use: "all", zone: "all", price: "all", topic: "all", urgency: "all", aside: false };
  const KEPT = {
    type: ["vo.eco.typeFilter", TYPES.map((t) => t.id)],
    use: ["vo.pano.useCase", USES.map((u) => u.id)],
    zone: ["vo.pano.zone", ["core", "context"]],
    price: ["vo.pano.price", Object.keys(PRICE)],
    urgency: ["vo.priFilter", ["high"]],
  };
  const keptFilters = () => ({ ...NONE, ...Object.fromEntries(Object.entries(KEPT).map(([name, [key, allowed]]) => [name, stored(key, allowed, "all")])) });

  // ── Textes ────────────────────────────────────────────────────────────
  // Une commande ou un identifiant garde sa casse : « exemple mcp add », « a/b »,
  // mais « lecture/écriture » est du français.
  const CODE_WORD = /^(?!(?:read|write|install|search)\/)[a-z][\w-]*([_/:.@][\w.-]+(?![\w.-]*[à-ÿ])|\s+(mcp|cli|serve|plugin|install|add|run|package|sdk)\b)|^[a-z\d]+(-(?!to-|of-)[a-z\d]+){2,}/;
  const capital = (s) => (s && !CODE_WORD.test(s) ? s.charAt(0).toUpperCase() + s.slice(1) : s);
  // « Connecteur » au fil d'une ligne : « connecteur » ; un sigle ne change pas.
  const small = (s) => (/^\p{Lu}{2}/u.test(s) ? s : s.charAt(0).toLowerCase() + s.slice(1));
  const isUrl = (s) => typeof s === "string" && /^https?:\/\//i.test(s);
  // Guillemets, ponctuation double, mois et montants ne partent pas seuls à la
  // ligne ; l'apostrophe est droite partout.
  const typo = (s) => s.replace(/[\u2018\u2019]/g, "'").replace(/« /g, "«\u00a0").replace(/ ([»?!;:])(?=\s|$)/g, "\u00a0$1").replace(/(\d) (?=[$€%])/g, "$1\u00a0").replace(/(\d) (?=\d{3}(?!\d))/g, "$1\u202f").replace(/(\d(?:er)?) (?=(?:janv|févr|mars|avr|mai|juin|juil|août|sept|oct|nov|déc))/g, "$1\u00a0");
  // Les relevés abusent du tiret cadratin et du point médian : une virgule les
  // remplace à l'écran, jamais dans une commande.
  const prose = (s) => typo(String(s || "").replace(/[^\S\n]*\u2014[^\S\n]*/g, ", ").replace(/[^\S\n]+\u00b7[^\S\n]+/g, ", ").replace(/^[\s,]+/, "").trim());
  // Affiché tel quel : sans les marques du Markdown (`code`, **gras**).
  const plain = (s) => prose(s).replace(/`|\*\*/g, "");
  // Un nom ou un titre : le tiret y devient deux-points, une flèche « vers ».
  const name = (s) => typo(String(s || "").replace(/`/g, "").replace(/\s+\u2014\s+/g, " : ").replace(/\u2014/g, "-").replace(/\s+\u00b7\s+/g, ", ").replace(/\s*→\s*/g, " vers ").trim());
  // Un mot de machine laissé dans un champ de texte (« news », « summary »).
  const isTag = (s) => /^[\w-]*( (in)?direct)?$/.test(String(s || "").trim());

  // Le prix en une phrase. Le relevé abrège : « gratuit (BYOK) → 200 $ ». Une
  // remarque qui n'est pas un prix laisse parler le palier.
  const isPrice = (r) => /commercial|gratuit|freemium|offert|payant|inclus|compris|[$€]|abonnement|usage|licence|arrêté|plan/i.test(r.pricing_note || "");
  const priceOf = (r) => (!isPrice(r) ? PRICE[r.pricing_tier] : capital(plain(r.pricing_note
    .replace(/\s·\sBYOK/g, ", avec ta propre clé").replace(/\s\(BYOK\)/g, " avec ta propre clé").replace(/\bOSS\b/g, "open source").replace(/^commercial$/, "payant")
    .replace(/self-host gratuit/g, "gratuit hébergé chez toi").replace(/en self-host/g, "hébergé chez toi")
    .replace(/(gratuit[^→]*?)\s*→\s*/g, "$1, jusqu'à ").replace(/\s*→\s*/g, " à ")
    .replace(/\s·\spayant$/, ", puis payant").replace(/\s<\s/g, " moins cher que ")))
    .replace(/(\p{Lu}\p{L}+) (?=\d[\d,.]*\s[$€])/gu, "$1\u00a0"));   // « Pro 15 $ » d'un seul tenant
  // Dans la liste, le palier suffit.
  const tierOf = (r) => (/^arrêté/i.test(r.pricing_note || "") ? "Arrêté" : PRICE[r.pricing_tier]);
  // Le relevé range aussi là son propre classement des serveurs MCP.
  const isRank = (s) => /^(kit\b|second cercle$)/i.test(s || "");
  const asideOf = (r) => [isPrice(r) ? null : r.pricing_note, isRank(r.meta_note) ? null : r.meta_note].filter(Boolean).map(plain).join(", ");

  const dayOf = (iso) => { const day = /^\d{4}-\d{2}-\d{2}/.exec(String(iso || "")); return day ? fmt.date(day[0]) : null; };

  // Markdown écrit par une routine qui lisait des pages tierces : une balise y
  // reste du texte (« un <canvas> »), le reste est filtré, et réduit à du texte
  // échappé si le filtre n'a pas pu se charger. Un lien s'ouvre à part, jamais à
  // la place du cockpit, et n'en est un que s'il mène au web.
  const escapeHtml = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  function safeHtml(md) {
    const src = prose(md);
    if (!src) return "";
    const bare = "<p>" + escapeHtml(src).replace(/\n+/g, "<br>") + "</p>";
    if (!window.DOMPurify || !window.marked) return bare;
    try {
      const renderer = new window.marked.Renderer();
      renderer.html = (t) => escapeHtml(typeof t === "string" ? t : t.text);
      const box = window.DOMPurify.sanitize(window.marked.parse(src, { renderer }), { RETURN_DOM: true, FORBID_TAGS: ["style", "img", "form", "input", "button"], FORBID_ATTR: ["style", "class", "id"] });
      box.querySelectorAll("a").forEach((a) => {
        if (isUrl(a.getAttribute("href"))) { a.target = "_blank"; a.rel = "noopener noreferrer"; } else a.removeAttribute("href");
      });
      return box.innerHTML;
    } catch { return bare; }
  }
  const Markdown = React.memo(function Markdown({ text }) {
    return <div className="u-prose" dangerouslySetInnerHTML={{ __html: safeHtml(text) }} />;
  });

  // Texte simple dont les adresses http(s) deviennent des liens.
  function Linked({ text }) {
    return String(text).split(/(https?:\/\/[^\s,;)]+)/).map((s, i) => (i % 2 ? <Ext key={i} href={s} className="u-link">{s.replace(/^https?:\/\/(www\.)?/, "").replace(/\/$/, "")}</Ext> : s));
  }

  // ── Comment l'installer ───────────────────────────────────────────────
  // La consigne du relevé mêle commande et prose : « npx x (clé requise) »,
  // « git clone y puis copier… », « Marketplace > z ». On isole la commande,
  // pour la copier telle quelle, et le reste devient une note.
  const COMMAND = /^(npx|npm|pnpm|yarn|bunx?|pip3?|pipx|uvx?|brew|docker|git|claude|cargo|go|gem|dotnet|composer|helm|curl|gh|deno|skills|mcp|export|M-x|\/[a-z][\w-]*)(\s|$)/;
  // Là où la commande s'arrête, et ce qui n'en est pas une sans son argument.
  const COMMAND_END = /\s+(?:OR|or|ou|puis|depuis|via|voir|et|then)\s|\s*;|\s+\(|\s+\+\s|\s*→|,\s|\s+[>\u2014]\s/;
  const COMMAND_BARE = /^(git clone|npx( -y)?|npm( (i|install))?( -g)?|pip install|docker run|\/(plugin|skill)( (install|add))?|\/plugin marketplace add|claude|skills|mcp)$/;
  // Le reste n'est parfois qu'une seconde commande : « ou pip install x ».
  const OTHER = /^(?:(?:ou|or)\s+)?((?:(?:go|pip3?|pipx|p?npm|brew|cargo|gem|uv (?:pip|tool)) (?:install|i|add)|docker (?:pull|run)|git clone|uvx|npx(?: -y)?)(?: -\S+)* [\w@][\w@./:+-]*)$/i;
  // `row` : la fiche. Un serveur MCP ne s'installe pas, il se déclare : son
  // paquet seul, lancé dans un terminal, attendrait sans rien dire.
  function installOf(hint, row) {
    const text = String(hint || "").trim().replace(/^claude[- ]code\s*:\s*/i, "").replace(/([^.])\.$/, "$1").replace(/^npm\/pip (install \S+)$/, "npm $1 ou pip $1");
    if (/^([\u2014–-]|n\/?a)?$/i.test(text)) return null;
    if (/^browser$/i.test(text)) return { note: "Rien à installer : il s'utilise dans le navigateur." };
    if (/^https?:\/\/\S+$/.test(text)) return { note: text };
    // Un chemin de menu se lit « A > B » ; ni une commande ni une adresse ne prend de majuscule.
    const note = (s) => { const t = plain(s).replace(/\s*→\s*/g, " > ").replace(/\bOR\b/g, "ou"); return COMMAND.test(t) || /^\S+[./]\S/.test(t) ? t : capital(t); };
    const end = COMMAND_END.exec(text);
    let command = (end ? text.slice(0, end.index) : text).trim();
    let rest = end ? text.slice(end.index) : "";
    const steps = command.split(" && ");
    const wrong = steps.findIndex((s) => !COMMAND.test(s) || COMMAND_BARE.test(s));
    if (wrong === 0 || /^\s*[→>]/.test(rest)) return { note: note(text) };
    if (wrong > 0) { rest = " " + steps.slice(wrong).join(" && ") + rest; command = steps.slice(0, wrong).join(" && "); }
    // Les raccourcis du relevé qui échouent tels quels dans un terminal :
    // « mcp add x https://… », « skills add x », « git clone github.com/a/b ».
    command = command.replace(/^claude code /, "claude ").replace(/^mcp add (\S+) (?=https?:)/, "claude mcp add --transport http $1 ").replace(/^skills add /, "npx skills add ");
    const repo = /^git clone (\S+)(.*)$/.exec(command);
    if (repo && !/^(https?:|git@|ssh:)/.test(repo[1])) {
      if (!/^[\w.-]+\/[\w./-]+$/.test(repo[1])) return { note: note(text) };
      command = `git clone https://${/^[\w-]+(\.[\w-]+)+\//.test(repo[1]) ? "" : "github.com/"}${repo[1]}${repo[2]}`;
    }
    rest = rest.trim().replace(/^[;,+&]\s*/, "").replace(/^\(([^)]*)\)\s*[;,]?\s*(?=(\S?))/, (m, inside, more) => inside + (more ? ", " : "")).replace(/^Claude Code(, |$)/, "");
    const server = row && row.type === "mcp_server";
    const pack = server && /^(?:npx(?: -y)?|npm (?:i|install)(?: -g)?|(uvx)) ([\w@].*)$/.exec(command);
    if (pack) command = `claude mcp add ${serverName(row)} -- ${pack[1] || "npx -y"} ${pack[2]}`;
    const where = !command.startsWith("/") ? (command.startsWith("M-x") ? "Dans Emacs" : "Dans un terminal") : /cowork/i.test(rest) ? "Dans Claude Cowork" : "Dans Claude Code";
    const then = server && !/^(claude|\/)/.test(command) && !/config/i.test(rest) ? "Déclare-le ensuite dans Claude, avec claude mcp add." : null;
    // Une remarque que le relevé a coupée (« claudia… ») n'apprend rien.
    if (/(?:\.\.|…)$/.test(rest)) rest = "";
    const other = (OTHER.exec(rest) || [])[1];
    if (other) return { command, other, where, note: then };
    return { command, where, note: [rest ? note(rest) : null, then].filter(Boolean).join(". ").replace("..", ".") || null };
  }
  // « notion-mcp-server » : le serveur s'appellera « notion ».
  const serverName = (row) => slugify(row.slug || row.name).split("-").filter((w) => !/^(mcp|servers?|official)$/.test(w)).join("-") || "serveur";
  // Identifiant d'une intégration, tiré de son nom.
  function slugify(s) { return String(s || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 64); }
  // Calculé une fois par ligne ; une ligne modifiée est un autre objet.
  const once = (fn) => { const kept = new WeakMap(); return (row) => { if (!kept.has(row)) kept.set(row, fn(row)); return kept.get(row); }; };
  const howOf = once((row) => installOf(row.install_hint, row));

  // ── Recherche ─────────────────────────────────────────────────────────
  // On demande un outil comme on le dirait, « un outil pour lire des PDF » :
  // sans accents, sans casse, sans mots vides. Un mot vaut par sa racine
  // (« automatiser » trouve « automation ») et par ses équivalents, les fiches
  // mêlant le français et l'anglais. Certaines tournures se lisent d'un bloc :
  // « prêt à l'emploi » ne parle pas d'emploi, ni « jeu de données » de jeux.
  const PHRASES = [
    ["(?:creer|construire|coder|developper|programmer) (?:(?:un|des|mon|mes|l|les) )*agents?", "framework agent"],
    ["bases? de donnees", "database"], ["tableaux? de bord", "dashboard"], ["vs code", "vscode"], ["home assistant", "homeassistant"], ["coder", "code"],
    ["mots? de passe", "password"], ["(?:re)?cherche(?:r|s)? sur (?:le web|internet)", "web search"], ["(?:prete?s? a l|mode d) emploi", ""], ["lettres? de motivation|candidatures?", "postuler"],
    ["comptes? rendus?", "synthese"], ["supports? de presentation", "presentation"], ["flux rss", "rss"], ["sous titr\\w+", "transcription"], ["jeux? (?:de|d)", ""], ["jeux? videos?", "jeu"],
    ["captures? d ecran", "screenshot"], ["rendez vous", "agenda"], ["rapports? qualite prix", ""],
    ["(?:gerer|gestion|suivre|suivi|piloter|pilotage) (?:(?:de|d|du|des|un|mes|mon|les) )*projets?", "project management"],
    ["teles?|televiseurs?|tv", "television"], ["(?:commande|controle|assistant)s? vocal(?:e|es|aux)?", "voix"],
  ].map(([from, to]) => [new RegExp(` (?:${from})(?= )`, "g"), to && " " + to]);
  const fold = (s) => PHRASES.reduce((t, [from, to]) => t.replace(from, to),
    " " + String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim() + " ");
  const EMPTY_WORDS = new Set("a ai aide aider app application au aux avec avoir besoin bon bonne c ce ces cet cette chercher comment d dans de des du en est et existe faire fait faut gerer ia il j je l la le les logiciel m ma me meilleur meilleure meilleurs mes mieux moi mon n on ou outil outils par permet peut peux plusieurs pour prendre qu que quel quelle quelles quels qui quoi realiser s sa se sert ses seul seule solution son sur t texte tous tout toute toutes truc trouver un une utiliser veux virtuel virtuelle voudrais y".split(" "));
  // Ceux-là disent moins ce qu'on cherche que « PDF » ou « mail » : ils départagent
  // les réponses, mais n'en amènent aucune, sauf s'ils sont seuls.
  const SIDE_WORDS = new Set("adapter afficher ajouter ameliorer animer appeler assistant assistante assistants brancher changer choisir cloner completer connecter construire consulter controler convertir copier corriger coucher creer decouvrir donner ecouter ecrire editer enregistrer envoyer exporter fabriquer garder generer heberger importer installer interroger lancer lire mettre modifier monter montrer noter obtenir organiser ouvrir partager piloter preparer produire proposer publier ranger recevoir recuperer regarder remplir rendre repondre reserver retoucher retrouver signer stocker suivre telecharger tester tourner transformer trier verifier voir".split(" "));
  // Racine : sans pluriel ni infinitif, huit lettres au plus. « News » n'est pas « new ».
  function stem(word) {
    const s = word.length > 3 ? word.replace(/(?<!^new)s$/, "").replace(/([^e])aux$/, "$1al").replace(/([ae]u)x$/, "$1") : word;
    return (s.length > 5 ? s.replace(/(?:(?<=.{4})iser|er|ir|re|([^e])e)$/, "$1") : s).slice(0, 8);
  }
  const SAME = [
    "navigateur browser", "reunion meeting visio", "mail email courriel", "donnee data", "database sql", "musique music",
    "voix vocal voice audio dictee speech", "dictee transcrire", "photo image picture photoshop", "note notebook", "diapo slide presentation powerpoint deck pptx", "tableur excel spreadsheet", "agenda calendrier calendar",
    "emploi job postuler", "facture comptabilite accounting quickbooks", "paiement payment", "bourse trading", "depense budget cout cost", "juridique legal contrat contract",
    "sante health healthcare medical", "apprendre education learning", "scraper scraping crawl", "resumer summar synthese", "memoire memory", "securite security",
    "recherche search research", "rediger redaction writing", "relire relecture review", "fichier file filesystem", "site website", "surveiller monitoring observabilite observability", "jeu game", "publicite ads",
    "vente sales crm", "equipe team", "tache task", "projet project", "analyser analytics", "gouvernance governance", "conformite compliance",
    "gratuit gratuitement free", "graphique diagramme chart diagram dataviz", "erreur error bug debug", "vecteur vectoriel vector", "planifier planification schedule scheduling", "evaluer evaluation eval",
    "deployer deploiement", "connaissance knowledge", "maquette prototype mockup", "actualite news", "extraire extract", "ecran screenshot", "jeton token", "rapport report reporting", "domotique lumiere television",
  ].map((group) => group.split(" ").map(stem));
  // Un mot et ses dérivés : « planning » pour « plan », mais pas un autre mot collé
  // derrière, comme « mailbox » pour « mail ». Une racine courte est un mot entier :
  // « go » ne trouve pas « Google », ni « log » « logo ».
  const headed = (s) => new RegExp(" " + s + (s.length < 3 ? " " : s.length < 4 ? "[srx]{0,2} " : s.length < 8 ? `(?:[srx]{0,2} |ments? |[r${s.slice(-1)}]?[aeiouy])` : ""));
  function wordsOf(q) {
    // « Connecter Notion à Claude » : ici, tout est pour Claude.
    const all = fold(q).replace(/(?<=\S) (?:a|pour|dans|avec|sur|de) claude $/, "").trim().split(" ").filter(Boolean);
    // « un outil pour » : rien à chercher encore, la liste ne bouge pas. Un mot
    // vide seul (« app ») se cherche quand même.
    const full = all.length > 1 ? all.filter((w) => !EMPTY_WORDS.has(w)) : all;
    const alone = full.every((w) => SIDE_WORDS.has(w));
    return full.map((w) => {
      // « Dicter » et « dictée » : le début commun suffit, à deux lettres près
      // (« publier » n'est pas « publicité »).
      const root = stem(w), side = SIDE_WORDS.has(w);
      const roots = [root, ...(side ? [] : SAME.filter((group) => group.some((g) => g === root || (root.length > 3 && g.startsWith(root) && g.length < root.length + 3))).flat())];
      return { roots, heads: roots.map(headed), weight: side && !alone ? .5 : 1 };
    });
  }

  // Ce que vaut un mot dans une fiche : 1 dans le nom, un peu moins dans une
  // étiquette ou l'éditeur, puis dans la description, puis dans la remarque sur ce
  // qu'on en ferait, et un rien de plus s'il est à plusieurs endroits. À l'intérieur
  // d'un autre mot, il ne compte que dans un nom : « hub » pour « GitHub », mais un
  // « enjeu » n'est pas un « jeu ». Un équivalent (« voix » pour « dicter ») vaut
  // moins que le mot demandé.
  const PLACE = [1, .95, .9, .75];
  function worth(index, word) {
    const at = (field, s, n, i) => (!field.includes(s) ? 0 : word.heads[n].test(field) ? PLACE[i] : !i && s.length > 2 ? .6 : 0);
    const found = index.map((field, i) => Math.max(...word.roots.map((s, n) => (n ? .85 : 1) * at(field, s, n, i))));
    return Math.max(...found) + .02 * Math.max(0, found.filter(Boolean).length - 1);
  }
  // Où l'on cherche dans une fiche, vue par vue : le nom, les étiquettes, la
  // description, la remarque. Trois faux amis du relevé n'y entrent pas : « livré »,
  // qui n'est pas un livre, « concurrent de tel outil », qui ne surveille personne,
  // et « resume » : dans un nom, un CV en anglais ; dans une phrase, « reprendre ».
  const index = (fields) => once((r) => fields(r).map((f, i) => fold([].concat(f).join(" ")
    .replace(/\bresume\b/gi, i < 2 ? "cv" : "").replace(/\b(?:livr(?:er|ée?s?)|concurren(?:ts?|ce))(?!\p{L})/giu, ""))));
  const INDEX = {
    catalogue: index((r) => [r.name, [r.vendor, TYPE[r.type] && (TYPE[r.type].full || TYPE[r.type].label), ...(r.tags || [])], [r.description, r.user_notes, r.slug], r.applicability]),
    panorama: index((r) => [r.name, [useOf(r).label, useOf(r).asks, PRICE[r.pricing_tier]], [r.description, r.pricing_note, r.meta_note, r.user_notes], r.applicability]),
    veille: index((r) => [r.title, [r.source_name, TOPIC[r.category]], [r.summary, r.notes], [r.how_to_apply, r.trend_context]]),
  };
  // La fiche réunit-elle tous les mots qui comptent ? `least` : ce que chacun y
  // vaut au moins, 1 pour ne regarder que le nom.
  const holds = (row, view, words, least) => words.every((w) => w.weight < 1 || worth(INDEX[view](row), w) >= least);
  // De 0 à 1 : le nom ne dit-il que ce qu'on demande ? « Exemple MCP Server » est
  // le serveur d'Exemple, « Exemple Registry » autre chose. Un mot passe-partout
  // (« code », « agent ») ne compte que si tous les mots demandés y sont ; 2 pour
  // le nom exact. Range les réponses, n'en retire aucune.
  function fit(row, words) {
    const named = fold(row.name).trim().split(" "), stems = named.map(stem), asked = words.map((w) => w.roots[0]);
    const whole = asked.every((s) => stems.includes(s));
    if (whole && named.length === asked.length) return 2;
    const told = named.map((w, i) => (asked.includes(stems[i]) && (whole || !dull(w)) ? 1 : dull(w) ? null : words.some((q) => q.roots.some((s) => w.startsWith(s))) ? .3 : 0)).filter((x) => x !== null);
    return told.reduce((sum, x) => sum + x, 0) / (told.length || 1);
  }
  // Cherche dans les trois vues. Un mot rare pèse plus qu'un mot courant ; chaque
  // vue garde ce qui vaut au moins la moitié de sa meilleure réponse, mots d'appoint
  // non compris, la plus proche d'abord. Quand un outil porte tous les mots dans son
  // nom, c'est lui qu'on cherche : les fiches qui n'en réunissent qu'une partie
  // tombent. Le titre d'une nouveauté est une phrase, pas un nom.
  function findAll(rows, words) {
    const found = Object.keys(INDEX).map((view) => {
      const hits = rows[view].map((r) => ({ r, worth: words.map((w) => worth(INDEX[view](r), w)) }));
      const weight = words.map((w, i) => w.weight * (1 + Math.log(hits.length / Math.max(1, hits.filter((h) => h.worth[i]).length))));
      const total = (h, some) => h.worth.reduce((sum, x, i) => sum + (some(words[i]) ? x * weight[i] : 0), 0);
      hits.forEach((h) => { h.main = total(h, (w) => w.weight === 1); });
      const best = hits.reduce((max, h) => Math.max(max, h.main), 0);
      const kept = hits.filter((h) => h.main && h.main >= best / 2);
      kept.forEach((h) => { h.score = total(h, () => true) * (1 + .3 * fit(h.r, words)); });
      return [view, kept.sort((a, b) => b.score - a.score || (view === "veille" ? byNews(a.r, b.r) : byMine(a.r, b.r) || byName(a.r, b.r))).map((h) => h.r)];
    });
    const named = words.filter((w) => w.weight === 1).length > 1 && found.some(([view, hits]) => view !== "veille" && hits.some((r) => holds(r, view, words, 1)));
    return Object.fromEntries(found.map(([view, hits]) => [view, named ? hits.filter((r) => holds(r, view, words, .7)) : hits]));
  }
  // Par quelle vue commencer : celle qui a l'outil qu'on nomme, sinon celle dont
  // la plus grande part réunit tous les mots, car une vue compte bien plus de
  // fiches qu'une autre ; un mot cité dans la seule remarque ne suffit pas. Le même
  // outil dans les deux : les intégrations, qui disent comment l'installer. Les
  // nouveautés viennent toujours après.
  function firstViews(lists, rows, words) {
    const views = Object.keys(INDEX).filter((view) => lists[view].live.length);
    const mark = Object.fromEntries(views.map((view) => {
      const good = (least) => lists[view].live.filter((r) => holds(r, view, words, least));
      const named = Math.max(...good(1).map((r) => fit(r, words)), 0);
      return [view, named < .5 ? [0, good(.76).length / rows[view].length] : [named, 0]];
    }));
    return views.sort((a, b) => (a === "veille") - (b === "veille") || mark[b][0] - mark[a][0] || mark[b][1] - mark[a][1]);
  }

  // ── La ligne d'une bande ──────────────────────────────────────────────
  // Une description commence souvent par ce que la bande dit déjà : « Serveur
  // MCP officiel Exemple lancé en avril 2026 qui expose… ». Un début de phrase
  // ne tombe que si aucun de ses mots n'apprend rien : le nom, l'éditeur, une
  // date, ou un mot de cette liste. La fiche garde le texte entier.
  const VOID = new Set(("serveur server mcp plugin skill connecteur connector sdk cli gateway extension endpoint integration api portail bundle fonctionnalite programme partenariat repo pr app marketplace directory "
    + "officiel officielle officiellement official officially natif native communautaire community non unofficial open source apache heberge hosted hoste managed manage remote distant partenaire partner tiers unifie unified complet dedie standard promue incluse enterprise edition org creatif adjacent "
    + "agent ia ai llm assistant client claude cowork code compatible outil tool autre other io com "
    + "un une le la l d de du des s the a an of as by par chez dans in for pour on au aux et en and with ou or via qui vers sur autour cadre couvrir "
    + "ga beta alpha preview research developer commercial public publique paid plan general availability release candidate available disponible lance lancee launched annonce annoncee announced sorti sortie publie publiee ajoute ajoutee propose deploye liste etendu shipped introduced nouveau nouvelle new modele model version early access reached entre depuis since debut fin mi "
    + "january february march april may june july august september october november december jan feb mar apr jun jul aug sep sept oct nov dec "
    + "janvier fevrier mars avril mai juin juillet aout septembre octobre novembre decembre").split(" "));
  const dull = (w) => VOID.has(w) || VOID.has(w.replace(/s$/, "")) || /^(q\d|v\d+|[0-3]?\d|20\d\d)$/.test(w);
  // Où la phrase peut reprendre : une ponctuation, « qui », « pour » et un verbe,
  // un participe (« exposant », qui devient « expose »).
  const HINGE = /\s*[.:]\s+|(?<=\b20\d\d),\s+|\s*\u2014\s*|\s+\(|\)?\s+(?:qui|that|which|to|avec|with|pour(?=\s+(?!l[ea]s?\s|l'|des?\s|un)))\s+|\s+(?=pour\s|(?!avant|pendant|assistant)\p{L}{3,}ant\s|(?!coding|existing)\p{L}{3,}ing\s)/giu;
  // « Permet à Claude de lire » : lire.
  const LETS = /^(?:permet(?:tre)?|donn(?:e|er)|lets?|allows?|enables?|gives?)\s(?:à\sl'|à\s|aux?\s)?(.{0,60}?)(?:\bde\s|\bd'|\bto\s|\bune?\s|\bl')/i;
  function gist(text, row) {
    let s = String(text || "").replace(/\s+/g, " ").trim();
    const known = new Set(fold([row.name, row.vendor, row.slug].join(" ")).split(" "));
    const told = (part) => fold(part.replace(/\bv?\d+(\.\d+)+\+?/g, " ")).trim().split(" ")
      .filter((w) => w && !dull(w) && !known.has(w) && !known.has(w.replace(/s$/, ""))).length;
    for (let cut = 0; cut < 4; cut++) {
      HINGE.lastIndex = 0;
      let m, at = 0, inside = false;
      while ((m = HINGE.exec(s)) && m.index < 110) {
        const before = s.slice(0, m.index), after = s.slice(m.index + m[0].length), opens = m[0].endsWith("(");
        // Après un numéro de version vient un journal des changements.
        if (told(before) || /\bv\d+\./.test(before)) break;
        if (opens) {
          // « Serveur MCP officiel Exemple (documents, dossiers). » : la parenthèse dit tout.
          if (/^\p{L}[^)]+\)(\s\+|[.,:;]|$)/u.test(after) && told(after.split(/[^\p{L}\p{N}]/u)[0]) && told(after.split(")")[0]) > 1) { at = m.index + m[0].length; inside = true; break; }
        } else if (before.split("(").length === before.split(")").length + (m[0].startsWith(")") ? 1 : 0)) at = m.index + m[0].length;
      }
      if (!at && (m = LETS.exec(s)) && !told(m[1])) at = m[0].length;
      const rest = (inside ? s.slice(at).replace(")", "") : s.slice(at)).replace(/^claude,\s/i, "");
      if (!at || told(rest.slice(0, 90)) < 2 || /^(v\d|version \d|ajouts?\s)/i.test(rest)) break;
      s = rest.replace(/^(?!assistant)(\p{L}{3,}?)(iss)?ant\s/iu, (m, verb, iss) => (/^permett$/i.test(verb) ? "permet" : iss ? verb + "it" : verb.replace(/é([^aeiouy]{1,2})$/, "è$1") + "e") + " ");
    }
    return capital(plain(s));
  }
  const gistOf = once((r) => gist(r.description, r));

  // Pendant une recherche, la bande montre le mot trouvé, ou la tournure qui le
  // dit : la description telle quelle s'il y est assez tôt pour se voir, sinon
  // reprise au début de sa phrase, sinon à la première virgule qui le garde en vue
  // (une liste reste une liste), ou au dernier « qui », « pour », « avec ». null si
  // le mot n'y est pas.
  const SEEN = 72;
  function excerpt(text, words) {
    const s = plain(text).replace(/\s+/g, " ").normalize("NFC");
    // La même phrase, lettre pour lettre, sans accents ni ponctuation.
    const flat = ` ${s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^\p{L}\p{N}]/gu, (c) => " ".repeat(c.length))} `;
    const main = words.filter((w) => w.weight === 1);
    const at = Math.min(...(main.length ? main : words)
      .flatMap((w) => [...w.heads, ...PHRASES.filter(([, to]) => to && w.roots.includes(stem(to.trim()))).map(([from]) => from.source)])
      .map((told) => flat.search(told)).filter((i) => i >= 0));
    if (at === Infinity || flat.length !== s.length + 2) return null;
    if (at <= SEEN) return capital(s);
    const before = s.slice(at - SEEN, at);
    const from = [/^.*[.;:!?]\s+/, /^.*?[,(]\s*(?!\s|(?:(?:et|ou|and|or)\s)?(?:qui|que|dont|which|that)\s)(?=[^()]*$)/, /^.*[\s(](?:qui|que|that|which|to)\s+/, /^.*\s(?:de|à|d['’])\s*(?=\p{L}{2,}(?:er|ir|re)\s)/u, /^.*\s(?=(?:pour|avec|sans|dans|via|sur|with|for|from)\s)/, /^\S*\s+/].map((r) => r.exec(before)).find(Boolean);
    return capital(s.slice(at - SEEN + (from ? from[0].length : 0)).replace(/^(?:et|ou|and|or)\s+/i, "").replace(/^([^()]*?)(\.?)\)\2/, "$1$2"));
  }
  // Le nom dit-il déjà l'éditeur, ou le type ?
  const says = (title, s) => fold(title).includes(" " + fold(s).trim().split(" ")[0]);
  // Un mot du nom se lit déjà : la ligne n'a rien à prouver. Les autres peuvent
  // n'être que dans « Pour toi ».
  const lineOf = (r, words) => {
    const short = gistOf(r), left = words.filter((w) => worth([fold(r.name)], w) < .9);
    return !left.length ? short : excerpt(short, left) || excerpt(r.applicability, left) || short;
  };

  // ── Ordres ────────────────────────────────────────────────────────────
  const collator = new Intl.Collator("fr", { sensitivity: "base", numeric: true });
  const rank = (map, key) => (map[key] === undefined ? 9 : map[key]);
  const byName = (a, b) => collator.compare(a.name || "", b.name || "");
  const byMine = (a, b) => (b.is_pinned ? 1 : 0) - (a.is_pinned ? 1 : 0) || rank(PRIORITY_ORDER, a.user_priority) - rank(PRIORITY_ORDER, b.user_priority);
  const byLatest = (a, b, key) => String(b[key] || "").localeCompare(String(a[key] || ""));
  const byNews = (a, b) => byLatest(a, b, "run_date") || rank(PRIORITY_ORDER, a.priority) - rank(PRIORITY_ORDER, b.priority)
    || rank(EFFORT_ORDER, a.effort) - rank(EFFORT_ORDER, b.effort) || collator.compare(a.title || "", b.title || "");
  // La synthèse se lit avant les nouveautés de son relevé, pas avant de plus récentes.
  const placed = (news, summary) => {
    const at = news.findIndex((r) => String(r.run_date) <= String(summary.run_date));
    return at < 0 ? [...news, summary] : [...news.slice(0, at), summary, ...news.slice(at)];
  };
  // Rang conseillé d'un serveur MCP, quand le relevé le donne (« kit, priorité 2 »).
  const kitOf = (r) => +(/priorité (\d+)/.exec(r.meta_note || "") || [0, 99])[1];

  // ── Étiquettes ────────────────────────────────────────────────────────
  // « Agent », « agents » : la même étiquette (mais ni « canvas » ni « status » ne
  // sont des pluriels). Seules comptent celles qui disent un usage : pas le type,
  // déjà un filtre, ni la provenance, ni une date.
  const tagKey = (t) => { const k = String(t).toLowerCase().trim().replace(/_/g, "-"); return k.length > 3 ? k.replace(/([^aiu])s$/, "$1") : k; };
  const IDLE = /^(mcp(-server)?|skill|(agent-)?skill|(cowork-)?plugin|connector|ide|framework|agent(-runtime)?|sdk|(.+-)?\d{4}(-\d\d)?|official|anthropic.*|community|claude.*|cowork.*|enterprise|directory|marketplace|open-source|awesome(-list)?|partner(ship)?|curat(ed|ion)|registry|beta|preview|research-preview|remote|hosted|managed|discovery|api|cli|collection|catalog|bundle|new|feature|integration|reference|app|saa|standard|oauth|verified|documented|installer|dev)$/;
  // Le relevé les écrit en anglais ; celles qu'on lit le plus se disent en français.
  const TAG = { legal: "juridique", security: "sécurité", observability: "observabilité", creative: "création", research: "recherche", education: "éducation", memory: "mémoire", automation: "automatisation", quality: "qualité", testing: "tests",
    governance: "gouvernance", data: "données", model: "modèles", sale: "ventes", productivity: "productivité", compliance: "conformité", browser: "navigateur", database: "base de données", video: "vidéo", music: "musique", "code-review": "relecture de code",
    "project-management": "gestion de projet", "knowledge-base": "base de connaissances", healthcare: "santé", accessibility: "accessibilité", advertising: "publicité" };
  const tagsOf = once((r) => new Map((r.tags || []).map((t) => [tagKey(t), t]).filter(([key]) => !IDLE.test(key))));

  // ── Fiches ────────────────────────────────────────────────────────────
  const Part = ({ title, children }) => <section className="vo-part"><h3 className="u-h3">{title}</h3>{children}</section>;
  const Text = ({ children }) => <p className="u-prose">{capital(plain(children))}</p>;

  function Install({ row }) {
    const how = howOf(row);
    const [done, setDone] = useState(false);
    useEffect(() => {
      if (!done) return;
      const t = setTimeout(() => setDone(false), 2400);
      return () => clearTimeout(t);
    }, [done]);
    return (
      <Part title="Comment l'installer">
        {how && how.command ? (
          <div className="vo-command">
            <span className="u-note">{how.where}</span>
            <Btn kind="solid" icon={done ? "check" : "copy"} onClick={async () => setDone(await copy(how.command, null))}>{done ? "Copié" : "Copier"}</Btn>
            <code>{how.command}</code>
            {how.other ? <><span className="u-note">Ou</span><code>{how.other}</code></> : null}
            <span className="u-sr" role="status">{done ? "Commande copiée" : ""}</span>
          </div>
        ) : null}
        {how && how.note ? <p><Linked text={how.note} /></p> : null}
        {how ? null : <p className="vo-quiet">Le relevé ne donne pas la marche à suivre.</p>}
      </Part>
    );
  }

  // L'adresse de l'outil. Le relevé l'ignore souvent pour les outils d'IA : la
  // fiche le dit, et propose de la chercher.
  const siteOf = (item, twin) => [item.source_url, twin && twin.source_url].find(isUrl);
  const NoSite = ({ query }) => <p className="vo-quiet">Le relevé ne donne pas son adresse. <Ext className="u-link vo-site" href={"https://www.google.com/search?q=" + encodeURIComponent(query)}>Chercher sur le web</Ext></p>;

  // Note personnelle, enregistrée en quittant le champ. Le brouillon vit dans
  // `desk` et sur l'appareil : ni un pliage du téléphone, ni une écriture refusée,
  // ni un autre onglet, ni un rechargement ne le perdent, et la frappe ne redessine
  // que ce champ.
  function NoteField({ id, value, onSave }) {
    const kept = value || "";
    const [text, setText] = useState(desk.drafts[id] === undefined ? kept : desk.drafts[id]);
    const dirty = text !== kept;
    const [saved, setSaved] = useState(false);
    const last = useRef(null);
    last.current = dirty ? () => onSave(text) : null;
    useEffect(() => () => { if (last.current) last.current(); }, []);
    return (
      <Field label="Ta note" hint={dirty ? "Elle s'enregistre quand tu quittes le champ." : saved ? "Note enregistrée." : null}>
        <textarea className="u-area" rows={2} value={text} onChange={(e) => { const v = e.target.value; holdNote(id, v === kept ? null : v); setText(v); }}
          onBlur={async () => { if (dirty) setSaved(await onSave(text)); }} />
      </Field>
    );
  }

  // Ce qui est à toi, et ne vient pas du relevé : priorité et note.
  function Mine({ item, onPriority, note }) {
    return (
      <section className="vo-mine" aria-label="Ton suivi">
        {onPriority ? (
          <div className="u-field">
            <span className="vo-label" aria-hidden="true">Priorité</span>
            <Chips label="Priorité">
              {["low", "medium", "high"].map((p) => <Chip key={p} on={item.user_priority === p} onClick={() => onPriority(item.user_priority === p ? null : p)}>{PRIORITY[p]}</Chip>)}
            </Chips>
          </div>
        ) : null}
        {note}
      </section>
    );
  }

  // Les fiches voisines : ce qu'elles font, ou leur prix, que la liste ne dit pas
  // (`price`). `onAll` : toutes, dans la liste.
  function Near({ title, rows, price, onOpen, all, onAll }) {
    if (!rows.length) return null;
    return (
      <Part title={title}>
        <List className={cx("vo-near", price && "is-price")}>
          {rows.map((r) => <Row key={r.id} title={name(r.name)} meta={price ? priceOf(r) : gistOf(r)} onClick={() => onOpen(r.id)} />)}
        </List>
        {onAll ? <Btn onClick={onAll}>{all}</Btn> : null}
      </Part>
    );
  }

  function EcoFiche({ item, chips, side }) {
    const type = TYPE[item.type], role = ROLE[item.direction];
    const from = [item.vendor && !says(item.name, item.vendor) ? name(item.vendor) : null, type && !type.mute ? type.label : null].filter(Boolean);
    if (role) from.push(from.length ? small(role) : role);
    return (
      <div className="vo-fiche" tabIndex={-1}>
        <h2 className="u-h2 vo-name">{fmt.apos(name(item.name))}</h2>
        {from.length ? <p className="vo-from">{from.join(", ")}</p> : null}
        <div className="vo-read">
          <Text>{item.description}</Text>
          <Install row={item} />
          {siteOf(item) ? null : <NoSite query={name(item.name) + " Claude"} />}
          {prose(item.applicability) ? <Part title="Pour toi"><Text>{item.applicability}</Text></Part> : null}
          {chips}
        </div>
        {side}
      </div>
    );
  }

  // `twin` : le même outil parmi les intégrations, qui sait comment l'installer.
  function PanoFiche({ item, twin, side }) {
    const more = asideOf(item);
    return (
      <div className="vo-fiche" tabIndex={-1}>
        <h2 className="u-h2 vo-name">{fmt.apos(name(item.name))}</h2>
        <p className="vo-from">{useOf(item).label}. <strong>{priceOf(item)}.</strong></p>
        <div className="vo-read">
          <Text>{item.description}</Text>
          {more ? <p>{typo("À savoir : ") + more}</p> : null}
          {twin && twin.install_hint ? <Install row={twin} /> : null}
          {siteOf(item, twin) ? null : <NoSite query={name(item.name) + " outil IA"} />}
          {prose(item.applicability) ? <Part title="Pour toi"><Text>{item.applicability}</Text></Part> : null}
        </div>
        {side}
      </div>
    );
  }

  function NewsFiche({ item, side }) {
    const link = isUrl(item.source_url), from = item.source_name ? name(item.source_name) : link ? "La source" : null;
    const day = dayOf(item.run_date), dated = day ? "relevé\u00a0du\u00a0" + day : null;
    const plan = [PRIORITY[item.priority] && "priorité " + small(PRIORITY[item.priority]), EFFORT[item.effort] && "effort " + small(EFFORT[item.effort]), item.status && item.status !== "new" ? small(STATUS[item.status] || item.status) : null].filter(Boolean).join(", ");
    return (
      <div className="vo-fiche">
        <h2 className="u-h2 vo-name">{fmt.apos(name(item.title))}</h2>
        {from || dated || plan ? <p className="vo-from">{link ? <Ext className="u-link vo-site" href={item.source_url}>{from}</Ext> : from}{from && dated ? ", " + dated : capital(dated)}{plan ? `${from || dated ? ". " : ""}${capital(plan)}.` : null}</p> : null}
        <div className="vo-read">
          <Markdown text={item.summary} />
          {isTag(item.applicability) ? null : <Part title="Pour toi"><Text>{item.applicability}</Text></Part>}
          {item.how_to_apply ? <Part title="Comment l'appliquer"><Markdown text={item.how_to_apply} /></Part> : null}
          {item.trend_context ? <Part title="La tendance"><Markdown text={item.trend_context} /></Part> : null}
        </div>
        {side}
      </div>
    );
  }

  // La dernière synthèse : elle ouvre le relevé dont elle parle.
  const headline = (s) => prose(s).replace(/^\**\s*headline\s*\**\s*:\s*/i, "");
  const summaryTitle = (item) => { const d = dayOf(item.run_date); return d ? "Synthèse du " + d : "Synthèse"; };
  function SummaryFiche({ item }) {
    return (
      <div className="vo-fiche">
        <h2 className="u-h2 vo-name">{summaryTitle(item)}</h2>
        <div className="vo-read">
          <Markdown text={headline(item.summary)} />
          {item.how_to_apply ? <Part title="Comment l'appliquer"><Markdown text={item.how_to_apply} /></Part> : null}
        </div>
      </div>
    );
  }

  // ── Ajout à la main ───────────────────────────────────────────────────
  const BLANK = { name: "", description: "", source_url: "", install_hint: "", type: "mcp_server", direction: "inbound", vendor: "", applicability: "", tags: "", slug: "" };
  const RAW = { autoCapitalize: "off", autoCorrect: "off", spellCheck: false };
  // `error` : { text, slug } ; `slug` est l'identifiant refusé, s'il était pris.
  function AddSheet({ f, setF, onClose, onWipe, onSave, busy, error }) {
    const [bad, setBad] = useState({});
    const [tries, setTries] = useState(0);
    const form = useRef(null);
    // Le nom peut venir de la recherche : on commence alors par la suite.
    const [start] = useState(f.name ? "description" : "name");
    const put = (key) => (e) => { const v = e && e.target ? e.target.value : e; setF((p) => ({ ...p, [key]: v })); setBad((p) => ({ ...p, [key]: null })); };
    const slug = slugify(f.slug.trim() || f.name);
    const taken = !!error && !!error.slug && error.slug === slug;
    // Une fois déplié pour montrer l'identifiant, le reste ne se replie plus seul.
    const more = useRef(false);
    more.current = more.current || taken || !!bad.slug;
    // Après un envoi refusé, le premier champ à corriger.
    useEffect(() => { const el = form.current.querySelector('[aria-invalid="true"]'); if (el) el.focus(); }, [tries, taken]);
    const submit = (e) => {
      e.preventDefault();
      if (busy) return;
      const typed = f.source_url.trim();
      const url = !typed || isUrl(typed) ? typed : /^[\w-]+(\.[\w-]+)+(\/\S*)?$/.test(typed) ? "https://" + typed : null;
      const wrong = {
        name: f.name.trim() ? null : "Donne-lui un nom.",
        description: f.description.trim() ? null : "Dis à quoi il sert, même en trois mots.",
        source_url: url === null ? "Adresse incomplète : elle commence par https://" : null,
        slug: slug || !f.name.trim() ? null : "Ce nom n'a ni lettre latine ni chiffre : saisis un identifiant.",
      };
      setBad(wrong);
      if (Object.values(wrong).some(Boolean)) { setTries((n) => n + 1); return; }
      onSave({
        slug,
        name: f.name.trim(),
        direction: f.direction,
        type: f.type,
        vendor: f.vendor.trim() || null,
        source_url: url || null,
        description: f.description.trim(),
        applicability: f.applicability.trim() || null,
        install_hint: f.install_hint.trim() || null,
        tags: f.tags.split(/[,\s]+/).map((t) => t.trim().toLowerCase().replace(/^#/, "")).filter(Boolean),
      });
    };
    return (
      <Sheet open onClose={onClose} on="paper" title="Ajouter une intégration"
        actions={<Btn kind="solid" type="submit" form="vo-add" busy={busy}>Ajouter</Btn>}>
        <form id="vo-add" ref={form} className="vo-form" noValidate onSubmit={submit}>
          {error && !error.slug ? <Notice tone="bad">{typo(error.text)}</Notice> : null}
          <Field label="Nom" error={bad.name}><input data-autofocus={start === "name" || undefined} className="u-input" value={f.name} onChange={put("name")} /></Field>
          <Field label="À quoi il sert" error={bad.description}><textarea data-autofocus={start === "description" || undefined} className="u-area" rows={3} value={f.description} onChange={put("description")} /></Field>
          <div className="vo-pair">
            <Field label="Type"><Select value={f.type} onChange={put("type")} options={TYPES.map((t) => ({ value: t.id, label: t.full || t.label }))} /></Field>
            <Field label="Rôle"><Select value={f.direction} onChange={put("direction")} options={Object.keys(ROLE).map((k) => ({ value: k, label: ROLE[k] }))} /></Field>
          </div>
          <Field label="Comment l'installer" hint="Une commande, ou la marche à suivre."><input className="u-input" value={f.install_hint} onChange={put("install_hint")} {...RAW} /></Field>
          <Field label="Site" error={bad.source_url}><input className="u-input" inputMode="url" value={f.source_url} onChange={put("source_url")} {...RAW} /></Field>
          <More summary="Éditeur, étiquettes, identifiant" open={more.current}>
            <div className="vo-form">
              <Field label="Éditeur"><input className="u-input" value={f.vendor} onChange={put("vendor")} /></Field>
              <Field label="Pour toi" hint="En quoi il peut te servir."><textarea className="u-area" rows={2} value={f.applicability} onChange={put("applicability")} /></Field>
              <Field label="Étiquettes" hint="Séparées par une virgule ou une espace."><input className="u-input" value={f.tags} onChange={put("tags")} {...RAW} /></Field>
              <Field label="Identifiant" hint="Tiré du nom si tu ne remplis rien." error={bad.slug || (taken ? typo(error.text) : null)}><input className="u-input" value={f.slug} onChange={put("slug")} placeholder={slugify(f.name)} {...RAW} /></Field>
            </div>
          </More>
          {Object.keys(BLANK).some((k) => f[k] !== BLANK[k]) && !busy ? <div className="u-actions"><Btn onClick={() => { onWipe(); setBad({}); form.current.querySelector("input").focus(); }}>Effacer la saisie</Btn></div> : null}
        </form>
      </Sheet>
    );
  }

  // ── L'onglet ──────────────────────────────────────────────────────────
  const source = () => window.VEILLE_OUTILS_DATA || {};
  const hasFailed = (view) => !!(source().failed || {})[view.failed];
  const readRows = () => Object.fromEntries(VIEWS.map((v) => [v.id, Array.isArray(source()[v.list]) ? source()[v.list] : []]));
  const freshness = (iso, max) => {
    const dl = window.cockpitDataLoader;
    return dl && dl.veilleFreshness ? dl.veilleFreshness(iso, max) : { iso, stale: false };
  };
  // Date du dernier relevé : le dernier jour où plusieurs fiches ont été vues.
  // Un ajout à la main porte aussi la date du jour, sans être un relevé.
  function surveyDay(rows) {
    const seen = new Map();
    rows.forEach((r) => { const d = String(r.last_seen || r.added_date || "").slice(0, 10); if (d) seen.set(d, (seen.get(d) || 0) + 1); });
    return [...seen.keys()].filter((d) => seen.get(d) >= 5).sort().pop();
  }
  const invalidate = (key) => { const dl = window.cockpitDataLoader; if (dl && dl.invalidateCache) dl.invalidateCache(key); };

  // ── Écritures ─────────────────────────────────────────────────────────
  // Leur suivi vit ici, pas dans l'écran : on quitte souvent l'onglet juste après
  // un geste, parfois pour y revenir avant la réponse. Par fiche : gestes en route,
  // échecs, brouillons de notes, file d'envoi. `add` : l'ajout à la main. `screen` :
  // l'onglet ouvert, et la fiche qu'il montre. `next` : ce qu'un message lui demande.
  // `told` : le message d'échec d'une note, à refermer quand sa fiche s'affiche.
  const desk = { pending: {}, errors: {}, told: {}, drafts: drafts.under("outils.note:"), queues: {}, add: { form: { ...BLANK, ...drafts.under("outils.").ajout }, busy: false, error: null }, screen: null, next: null };
  function holdNote(id, text) {
    if (text === null) delete desk.drafts[id]; else desk.drafts[id] = text;
    drafts.keep("outils.note:" + id, text);
  }
  function hush(id) {
    if (desk.told[id]) desk.told[id]();
    delete desk.told[id];
  }
  const redraw = () => { if (desk.screen) desk.screen.draw(); };
  function setOnDesk(part, id, value) {
    const next = { ...desk[part], [id]: value };
    if (!value) delete next[id];
    desk[part] = next;
    redraw();
  }
  const setAdd = (patch) => { desk.add = { ...desk.add, ...patch }; redraw(); };
  // Le bouton d'un message mène où il dit, même si l'onglet a été quitté. La demande
  // tient quelques secondes : en s'ouvrant, l'onglet est remonté si la base a changé.
  const lead = (label, go) => ({ label, onClick: () => {
    if (desk.screen) { go(desk.screen); return; }
    desk.next = { go, until: Date.now() + 5000 };
    window.location.hash = "veille-outils";
  } });
  const toSheet = (id) => lead("Voir la fiche", (screen) => screen.bring(id));
  // Copie, jamais de mutation en place : dans les données de l'onglet, pour sa
  // prochaine ouverture, et dans ce qu'il montre.
  function putRows(view, change) {
    const data = source();
    data[view.list] = change(data[view.list] || []);
    if (desk.screen) desk.screen.setRows((rows) => ({ ...rows, [view.id]: change(rows[view.id]) }));
  }

  async function writeRow(row, patch, view, quiet) {
    const { id } = row, note = view.note in patch;
    const fail = (message) => {
      setOnDesk("errors", id, { note, text: note ? "Ta note n'est pas enregistrée : elle repartira quand tu quitteras la fiche." : message });
      // Sa fiche n'est plus à l'écran : l'échec se dit quand même.
      if (!quiet && !(desk.screen && desk.screen.shown === id)) {
        const what = `« ${name(row.name || row.title)} »`;
        hush(id);
        desk.told[id] = toast(note ? `Ta note sur ${what} n'est pas enregistrée : elle t'attend sur sa fiche.` : `${what} : rien n'a été enregistré.`, { kind: "error", duration: 8000, action: toSheet(id) });
      }
      return false;
    };
    try {
      await window.sb.write("PATCH", `${view.table}?id=eq.${encodeURIComponent(id)}&select=id`, patch);
    } catch (e) {
      console.error(`[veille-outils] ${view.table}`, e);
      return fail(navigator.onLine === false ? "Hors connexion : rien n'a été enregistré." : "Échec de l'enregistrement : rien n'a changé, réessaie.");
    }
    hush(id);
    putRows(view, (rows) => rows.map((r) => (r.id === id ? { ...r, ...patch } : r)));
    invalidate(view.cacheKey);
    // Une épingle enregistrée ne fait pas taire une note refusée.
    if ((desk.errors[id] || {}).note === note) setOnDesk("errors", id, null);
    Object.keys(patch).forEach((field) => track(view.event[field], field === "status" && view === VIEW.veille ? { id, to: patch.status } : { id }));
    return true;
  }
  // Les gestes d'une fiche partent l'un après l'autre. `quiet` : l'échec se dit ailleurs.
  function patchRow(row, patch, view, quiet) {
    const { id } = row, send = () => writeRow(row, patch, view, quiet);
    setOnDesk("pending", id, [...(desk.pending[id] || []), patch]);
    desk.queues[id] = (desk.queues[id] || Promise.resolve()).then(send, send).finally(() => {
      const left = (desk.pending[id] || []).filter((p) => p !== patch);
      setOnDesk("pending", id, left.length ? left : null);
    });
    return desk.queues[id];
  }
  async function saveNote(row, text, view) {
    const { id } = row, sent = (desk.pending[id] || []).filter((p) => view.note in p).pop();
    if (sent && sent[view.note] === text) return false;
    const ok = await patchRow(row, { [view.note]: text }, view);
    if (ok && desk.drafts[id] === text) holdNote(id, null);
    return ok;
  }

  function PanelVeilleOutils() {
    const room = useRoom(), wide = room >= 2;
    const [rows, setRows] = useState(readRows);
    // La dernière vue ouverte ; si sa table n'a pas répondu, la première qui a
    // quelque chose à montrer, sans oublier l'autre.
    const [tab, setTab] = useState(() => {
      const last = stored("vo.tab", VIEWS.map((v) => v.id), "catalogue"), full = VIEWS.find((v) => rows[v.id].length);
      return rows[last].length || !full ? last : full.id;
    });
    const first = useRef(tab);
    const [q, setQ] = useKept("outils.q", "");
    // Une recherche parcourt les trois vues ; `narrow` : on n'en regarde qu'une.
    const [narrow, setNarrow] = useKept("outils.narrow", false);
    // Deux jeux de filtres : ceux qu'on garde en parcourant une vue, et ceux
    // qu'on pose le temps d'une recherche. Un filtre oublié ne cache ainsi
    // jamais une réponse.
    const [browse, setBrowse] = useKept("outils.browse", keptFilters);
    const [within, setWithin] = useKept("outils.within", NONE);
    useEffect(() => {
      if (tab !== first.current) { first.current = null; store("vo.tab", tab); }
      Object.entries(KEPT).forEach(([filter, [key]]) => store(key, browse[filter]));
    }, [tab, browse]);
    const [sort, setSort] = useKept("outils.sort", "recent");
    const [refine, setRefine] = useKept("outils.refine", false);
    const [limit, setLimit] = useKept("outils.limit", PAGE);
    const [allAside, setAllAside] = useKept("outils.aside", false);
    // La fiche choisie, liste par liste : { catalogue: id, all: id, … }. `visit` :
    // celle qu'on garde à l'écran même si la liste ne la montre pas.
    const [open, setOpen] = useKept("outils.open", {});
    const [visit, setVisit] = useKept("outils.visit", null);
    const listRef = useRef(null);

    // Gestes en route, échecs, ajout à la main : voir `desk`.
    const { pending, errors, add } = desk;
    const [, setDrawn] = useState(0);
    // Ce qui vient de quitter la liste : { scope, at, row, text, busy, undo }. Sa
    // bande reste à sa place, réduite à « Annuler », jusqu'au geste suivant.
    const [gone, setGone] = useState(null);
    const undoRef = useRef(null);
    const [adding, setAdding] = useState(false);

    // ── Listes ──────────────────────────────────────────────────────────
    // La frappe passe avant le tri.
    const asked = useDeferredValue(q);
    const words = useMemo(() => wordsOf(asked), [asked]);
    const searching = words.length > 0, everywhere = searching && !narrow;
    useEffect(() => { if (!searching) { setNarrow(false); setWithin(NONE); } }, [searching]);
    const scope = everywhere ? "all" : tab, view = VIEW[tab];
    const filters = !searching ? browse : narrow ? within : NONE;
    const { type, role, tags, use, zone, price, topic, urgency, aside } = filters;
    const put = (patch) => (searching ? setWithin : setBrowse)((f) => ({ ...f, ...patch }));

    const dates = useMemo(() => Object.fromEntries(VIEWS.map((v) => [v.id, freshness((v.id !== "veille" && surveyDay(rows[v.id])) || source()[v.seen], v.stale)])), [rows]);
    // Une fiche sans marche à suivre passe après les autres, sauf ajoutée à la main.
    const unready = (r) => (howOf(r) || String(r.added_date) > String(dates.catalogue.iso) ? 0 : 1);
    const keep = {
      catalogue: (r) => (type === "all" || r.type === type) && (role === "all" || r.direction === role || r.direction === "both") && tags.every((key) => tagsOf(r).has(key)),
      panorama: (r) => (price === "all" || r.pricing_tier === price) && (use !== "all" ? useOf(r).id === use : zone === "all" || r.relevance === zone),
      veille: (r) => (topic === "all" || r.category === topic) && (urgency === "all" || r.priority === urgency),
    };
    const order = {
      catalogue: (a, b) => byMine(a, b) || (sort === "name" ? 0 : unready(a) - unready(b) || byLatest(a, b, "added_date") || byLatest(a, b, "created_at")) || byName(a, b),
      panorama: (a, b) => useOf(a).at - useOf(b).at || byMine(a, b) || kitOf(a) - kitOf(b) || byName(a, b),
      veille: byNews,
    };
    const found = useMemo(() => (searching ? findAll(rows, words) : null), [rows, words]);
    const lists = useMemo(() => Object.fromEntries(VIEWS.map(({ id }) => {
      const kept = found ? found[id].filter(keep[id]) : rows[id].filter(keep[id]).sort(order[id]);
      return [id, { live: kept.filter((r) => !isAside(r)), aside: kept.filter(isAside) }];
    })), [rows, found, filters, sort]);
    // Ce que la recherche trouve dans chaque vue, filtres mis à part.
    const hits = found && Object.fromEntries(VIEWS.map(({ id }) => [id, found[id].filter((r) => !isAside(r)).length]));
    const homes = useMemo(() => new Map(VIEWS.flatMap((v) => rows[v.id].map((r) => [r.id, v]))), [rows]);
    const viewOf = (r) => homes.get(r.id) || VIEW.veille;   // la synthèse est une nouveauté

    // Partout : les premières réponses de chaque vue, puis ce qui est mis de côté.
    const summary = source().summary;
    const asides = everywhere ? VIEWS.flatMap((v) => lists[v.id].aside) : lists[tab].aside;
    const answers = useMemo(() => (everywhere ? firstViews(lists, rows, words).map((id) => VIEW[id]) : []), [everywhere, lists]);
    // La ligne de chaque fiche, gardée tant que la demande ne change pas : une
    // frappe ne refait pas les extraits déjà à l'écran.
    const line = useMemo(() => once((r) => (r.title ? excerpt(r.summary, words) : lineOf(r, words))), [words]);
    const withSummary = scope === "veille" && summary && !searching && !aside && topic === "all" && urgency === "all";
    const list = everywhere ? [...answers.flatMap((v) => lists[v.id].live.slice(0, atFirst(lists[v.id].live.length))), ...asides.slice(0, allAside ? undefined : atFirst(asides.length))]
      : aside ? asides : withSummary ? placed(lists[tab].live, summary) : lists[tab].live;
    const total = everywhere ? VIEWS.reduce((n, v) => n + hits[v.id], 0) : list.length;
    const all = rows[tab];

    // La liste change : retour aux premières lignes. L'onglet rouvert garde les siennes.
    const listed = useRef(false);
    useEffect(() => {
      if (listed.current) { setLimit(PAGE); setAllAside(false); setGone(null); setVisit(null); }
      listed.current = true;
    }, [scope, words, filters, sort]);
    // Un filtre retrouvé en ouvrant la vue se voit, même au bout de sa rangée.
    useEffect(() => { const chip = document.querySelector(".vo-controls .u-chip.is-on"); if (chip) chip.scrollIntoView({ block: "nearest", inline: "center" }); }, [scope]);
    // Le bouton pressé n'est plus là (fiche refermée ou remplacée) : le clavier
    // reprend sur « Annuler ».
    useEffect(() => {
      if (gone && undoRef.current && (!wide || document.activeElement === document.body)) undoRef.current.focus({ preventScroll: true });
    }, [gone && gone.row.id]);
    // Un bouton disparaît souvent avec son geste (« Annuler », « Effacer les
    // filtres », « En cours ») : le clavier reprend alors sur l'élément que rend
    // `find`, et jamais en haut de la page.
    const resume = useRef(null);
    const resumeAt = (find) => { resume.current = { find, from: document.activeElement }; };
    const stripOf = (id) => () => document.getElementById("vo-" + id);
    const currentStrip = () => listRef.current && listRef.current.querySelector('.u-strip:not([tabindex="-1"])');
    const firstChip = () => document.querySelector(".vo-controls .u-chip");
    const footButton = () => document.querySelector(".u-pane-foot .vo-act, .u-sheet-foot .vo-act");
    const sheetTop = () => document.querySelector("dialog .u-sheet-box, .u-pane .vo-fiche");
    useEffect(() => {
      const r = resume.current;
      if (!r || r.from.isConnected || q !== asked) return;   // la liste va encore changer
      const lost = document.activeElement === document.body;
      const el = lost && r.find();
      if (el) el.focus({ preventScroll: true });
      if (el || !lost) resume.current = null;
    });

    // La fiche à montrer. Sur grand écran il y en a toujours une : le premier
    // résultat tant que rien n'est choisi, ou si le choix a quitté la liste.
    const show = (id, stay) => { setOpen((o) => ({ ...o, [scope]: id })); setVisit(stay ? id : null); };
    // Une fiche demandée d'ailleurs que la liste : une voisine, ou celle d'un message,
    // dont le bouton met un instant à partir.
    const visitRow = (id) => { resumeAt(sheetTop); show(id, true); };
    const bring = (id) => { show(id, true); setTimeout(() => { const el = sheetTop(); if (el) el.focus({ preventScroll: true }); }, 60); };
    const anyRow = (id) => VIEWS.reduce((r, v) => r || rows[v.id].find((x) => x.id === id), null);
    const picked = open[scope];
    const chosen = picked ? list.find((r) => r.id === picked) || (!wide || visit === picked ? anyRow(picked) : null) : null;
    const current = chosen || (wide ? list[0] : null) || null;
    const item = current && pending[current.id] ? Object.assign({}, current, ...pending[current.id]) : current;
    const isSummary = !!(item && summary && item.id === summary.id);
    const home = current && viewOf(current);
    // Une intégration ajoutée s'ouvre en tête de sa vue.
    const added = (row) => {
      setAdding(false);
      goTo("catalogue");
      setSort("recent");
      if (wide) setOpen((o) => ({ ...o, catalogue: row.id }));
    };
    // Tant qu'il est là, `desk` s'adresse à cet écran. Quand il part, un échec lu
    // s'oublie, sauf celui d'une note qui attend.
    const me = useRef({}).current;
    Object.assign(me, { setRows, setAdding, added, bring, draw: () => setDrawn((n) => n + 1), shown: current && current.id, adding });
    useLayoutEffect(() => {
      desk.screen = me;
      return () => {
        if (desk.screen !== me) return;
        desk.screen = null;
        desk.errors = Object.fromEntries(Object.entries(desk.errors).filter(([id, e]) => e.note && id in desk.drafts));
      };
    }, []);
    useEffect(() => { const { next } = desk; if (next && Date.now() < next.until) next.go(me); }, []);
    useEffect(() => { if (current) hush(current.id); }, [current && current.id]);

    // Le même outil parmi les intégrations, pour savoir installer un outil d'IA.
    const twins = useMemo(() => {
      const m = new Map();
      rows.catalogue.forEach((r) => { m.set(fold(r.name), r); if (r.slug) m.set("#" + r.slug, r); });
      return m;
    }, [rows.catalogue]);
    const twin = home === VIEW.panorama ? twins.get("#" + current.slug) || twins.get(fold(current.name)) || null : null;

    // Les étiquettes d'usage, et combien d'intégrations portent chacune. Les fiches
    // voisines sont celles qui en partagent ; plus elle est rare, plus elle rapproche.
    const usageTags = useMemo(() => {
      const m = new Map();
      rows.catalogue.forEach((r) => tagsOf(r).forEach((label, key) => { const t = m.get(key) || { label, n: 0 }; if (!isAside(r)) t.n++; m.set(key, t); }));
      return m;
    }, [rows.catalogue]);
    const near = useMemo(() => {
      if (!current || home === VIEW.veille) return [];
      const others = rows[home.id].filter((r) => r.id !== current.id && !isAside(r));
      if (home === VIEW.panorama) return others.filter((r) => useOf(r) === useOf(current)).sort((a, b) => byMine(a, b) || kitOf(a) - kitOf(b) || byName(a, b));
      const mine = [...tagsOf(current).keys()], total = rows.catalogue.length;
      const close = others.map((r) => { const theirs = tagsOf(r); return { r, near: mine.reduce((sum, key) => sum + (theirs.has(key) ? Math.log(total / usageTags.get(key).n) : 0), 0) }; })
        .filter((x) => x.near > 3).sort((a, b) => b.near - a.near || byName(a.r, b.r));
      return close.filter((x) => x.near >= close[0].near / 2).slice(0, 4).map((x) => x.r);
    }, [current && current.id, rows]);

    // ── Gestes ──────────────────────────────────────────────────────────
    // Un geste sur la fiche la retient : l'ordre de la liste peut changer dessous.
    const change = (patch) => { show(current.id, true); patchRow(current, patch, home); };

    // Un statut fait souvent sortir la fiche de la liste : on passe alors à la
    // suivante (grand écran) ou on revient à la liste, avec de quoi annuler. La
    // vue « Tout » la garde, parmi ce qui est mis de côté.
    const setStatus = async (status) => {
      const row = current, { id } = row, news = home === VIEW.veille;
      const before = row.status || (news ? "new" : "active");
      const at = list.findIndex((r) => r.id === id);
      const next = list[at + 1] || list[at - 1];
      const leaves = !everywhere && isAside({ status }) !== aside;
      show(id, true);
      if (!leaves) resumeAt(footButton);
      if (!(await patchRow(row, { status }, home)) || !leaves) return;
      setOpen((o) => (o[scope] !== id ? o : { ...o, [scope]: wide && next ? next.id : null }));
      const text = news ? STATUS[status] : isAside({ status }) ? "Écarté" : "Réactivé";
      const undo = async () => {
        if (at >= 0) resumeAt(stripOf(id));
        const slot = (next) => setGone((g) => (g && g.row === row ? next && { ...g, ...next } : g));
        slot({ busy: true });
        const ok = await patchRow(row, { status: before }, home, true);
        slot(ok ? null : { busy: false });
        if (!ok) toast("Impossible d'annuler : réessaie.", { kind: "error" });
        else if (wide) show(id);
      };
      // Ouverte alors qu'un filtre la cachait, elle n'a pas de place dans la liste.
      if (at >= 0) setGone({ scope, at, row, text, undo });
      else toast(text, { duration: 6000, action: { label: "Annuler", onClick: undo } });
    };

    // Une recherche sans réponse donne son nom à l'ajout.
    const setForm = (change) => {
      const form = change(desk.add.form);
      setAdd({ form });
      drafts.keep("outils.ajout", Object.keys(BLANK).some((k) => form[k] !== BLANK[k]) ? form : null);
    };
    const wipe = () => { setForm(() => BLANK); setAdd({ error: null }); };
    const openAdd = () => {
      if (searching && !total && !add.form.description && !add.form.install_hint) setForm((f) => ({ ...f, name: capital(asked.trim()) }));
      setAdding(true);
    };
    const addEcoManual = async (payload) => {
      // La fenêtre a pu se refermer pendant l'envoi, l'onglet aussi : la réponse se
      // dit quand même, sans déplacer personne, et la saisie se reprend.
      const waiting = () => !!desk.screen && desk.screen.adding;
      const refuse = (error) => {
        setAdd({ error });
        if (!waiting()) toast(desk.screen ? error.text : `« ${payload.name} » n'est pas ajouté : ta saisie t'attend dans Outils.`, { kind: "error", duration: 8000, action: lead("Reprendre", (screen) => screen.setAdding(true)) });
      };
      setAdd({ busy: true, error: null });
      try {
        const today = new Date().toISOString().slice(0, 10);
        const [row] = await window.sb.write("POST", "claude_ecosystem", { ...payload, added_date: today, last_seen: today });
        if (!row || !row.id) { refuse({ text: "La base n'a rien renvoyé : l'ajout n'est pas confirmé." }); return; }
        putRows(VIEW.catalogue, (rows) => [row, ...rows]);
        invalidate("claude_ecosystem");
        track("ecosystem_added_manual", { slug: payload.slug });
        setForm(() => BLANK);
        const there = waiting();
        if (there) desk.screen.added(row);
        // Une fois la fenêtre refermée, pour se poser au-dessus du pied de la fiche.
        setTimeout(() => toast("Intégration ajoutée", there ? undefined : { duration: 6000, action: toSheet(row.id) }), 60);
      } catch (e) {
        console.error("[veille-outils] ajout", e);
        const msg = String(e && e.message ? e.message : e);
        // 409 : identifiant déjà pris.
        if (/\b409\b/.test(msg) || msg.includes("23505") || msg.toLowerCase().includes("duplicate")) refuse({ text: `« ${payload.slug} » est déjà pris : choisis un autre identifiant.`, slug: payload.slug });
        else if (/\b401\b|\b403\b/.test(msg)) refuse({ text: "Session expirée ou droits insuffisants : recharge la page puis réessaie." });
        else refuse({ text: navigator.onLine === false ? "Hors connexion : l'intégration n'a pas été ajoutée." : "Échec de l'ajout : rien n'a été enregistré, réessaie." });
      } finally {
        setAdd({ busy: false });
      }
    };

    // ── Commandes ───────────────────────────────────────────────────────
    // On n'ajoute rien à une table qu'on n'a pas pu lire.
    const addable = !hasFailed(VIEW.catalogue);
    const filtered = aside || view.filters.some((key) => (key === "tags" ? tags.length > 0 : filters[key] !== "all"));
    // Une vue, hors recherche, avec ces seuls filtres.
    function goTo(id, patch) {
      setQ("");
      setTab(id);
      setBrowse((f) => ({ ...f, aside: false, ...Object.fromEntries(VIEW[id].filters.map((key) => [key, NONE[key]])), ...patch }));
    }
    const changeView = (id) => {
      setWithin(NONE);
      setNarrow(searching && id !== "all");
      if (id !== "all") setTab(id);
      if (!searching) put({ aside: false });
    };
    // Une nouvelle recherche montre sa première réponse, pas l'ancien choix.
    const search = (v) => { setQ(v); if (v) setOpen({}); };
    // Entrée ou flèche bas : du champ aux résultats ; le clavier du téléphone se range.
    const onSearchKey = (e) => {
      if (e.key !== "Enter" && e.key !== "ArrowDown") return;
      const strip = currentStrip();
      if (strip) { e.preventDefault(); strip.focus({ preventScroll: !wide }); } else e.target.blur();
    };
    const tagName = (key) => TAG[key] || (usageTags.get(key) || { label: key }).label;
    // Un filtre retiré emporte parfois sa pastille.
    const pick = (patch) => { resumeAt(firstChip); put(patch); };
    const toggleTag = (key) => pick({ tags: tags.includes(key) ? tags.filter((x) => x !== key) : [...tags, key] });

    // Les étiquettes les plus portées par les résultats.
    const facets = useMemo(() => {
      if (!refine || scope !== "catalogue") return [];
      const m = new Map(tags.map((key) => [key, { key, n: 0, label: tagName(key) }]));
      list.forEach((r) => tagsOf(r).forEach((_, key) => m.set(key, { key, label: tagName(key), n: (m.get(key) || { n: 0 }).n + 1 })));
      const on = (t) => (tags.includes(t.key) ? 1 : 0);
      return [...m.values()].filter((t) => t.n > 1 || on(t)).sort((a, b) => on(b) - on(a) || b.n - a.n || collator.compare(a.label, b.label)).slice(0, 12);
    }, [refine, scope, lists.catalogue, aside, tags]);
    const usages = useMemo(() => [
      { value: "all", label: "Tous les usages" }, { value: "zone-core", label: "Ton terrain" }, { value: "zone-context", label: "Hors de ton terrain" },
      ...USES.filter((u) => rows.panorama.some((r) => useOf(r).id === u.id)).map((u) => ({ value: u.id, label: u.label })),
    ], [rows.panorama]);
    const usage = aside ? "aside" : use === "all" && zone !== "all" ? "zone-" + zone : use;
    const setUsage = (v) => put({ aside: v === "aside", zone: v.startsWith("zone-") ? v.slice(5) : "all", use: USE[v] ? v : "all" });
    // Ce qui est mis de côté ne se propose que s'il y en a.
    const asideLabel = tab === "veille" ? "Traitées" : "Écartés";
    const asideChip = aside || asides.length ? <Chip key="aside" on={aside} icon={aside ? "x" : null} count={asides.length} onClick={() => pick({ aside: !aside })}>{asideLabel}</Chip> : null;

    // Toucher le champ prépare les textes à chercher : la première lettre n'attend pas.
    const warm = () => setTimeout(() => VIEWS.forEach((v) => rows[v.id].forEach(INDEX[v.id])));
    const narrowed = tags.length + (role !== "all" ? 1 : 0) + (aside ? 1 : 0);
    const controls = (
      <div className={cx("vo-controls", searching && "is-found")}>
        <div className="vo-find">
          <Search value={q} onChange={search} onFocus={warm} onKeyDown={onSearchKey} label="Chercher un outil" placeholder="Un outil pour…" />
          {!everywhere && tab === "catalogue" && all.length ? <Btn icon="sliders" aria-expanded={refine} aria-controls="vo-refine" onClick={() => setRefine((v) => !v)}>Filtrer{narrowed ? <> <span className="u-count">{narrowed}</span></> : null}</Btn> : null}
        </div>
        <Seg tabs="vo-panel" className="vo-views" label="Vues" value={scope} onChange={changeView} options={[
          ...(searching ? [{ value: "all", label: "Tout", count: VIEWS.reduce((n, v) => n + hits[v.id], 0) }] : []),
          ...VIEWS.map((v) => ({ value: v.id, label: v.label, count: rows[v.id].length ? lists[v.id].live.length : null })),
        ]} />
        {everywhere || !all.length ? null : tab === "catalogue" ? (
          <Chips label="Type" className="is-scroll">
            {!refine && aside ? asideChip : null}
            {!refine && role !== "all" ? <Chip on icon="x" onClick={() => pick({ role: "all" })}>{ROLE[role]}</Chip> : null}
            {refine ? null : tags.map((key) => <Chip key={"#" + key} on icon="x" onClick={() => toggleTag(key)}>{tagName(key)}</Chip>)}
            {TYPES.map((t) => <Chip key={t.id} on={type === t.id} onClick={() => put({ type: type === t.id ? "all" : t.id })}>{t.label}</Chip>)}
          </Chips>
        ) : tab === "panorama" ? (
          <div className="vo-selects is-use">
            <Select label="Usage" value={usage} onChange={setUsage} options={aside || asides.length ? [...usages, { value: "aside", label: `${asideLabel} (${asides.length})` }] : usages} />
            <Select label="Prix" value={price} onChange={(v) => put({ price: v })} options={[{ value: "all", label: "Tous prix" }, ...Object.keys(PRICE).map((k) => ({ value: k, label: PRICE[k] }))]} />
          </div>
        ) : (
          <Chips label="Rubrique et priorité" className="is-scroll">
            <Chip on={urgency === "high"} onClick={() => put({ urgency: urgency === "high" ? "all" : "high" })}>Priorité haute</Chip>
            {TOPICS.map((t) => <Chip key={t.id} on={topic === t.id} onClick={() => put({ topic: topic === t.id ? "all" : t.id })}>{t.label}</Chip>)}
            {asideChip}
          </Chips>
        )}
        {refine && scope === "catalogue" && all.length ? (
          <div className="vo-refine" id="vo-refine">
            <div className="vo-selects">
              <Select label="Rôle" value={role} onChange={(v) => put({ role: v })} options={[{ value: "all", label: "Tous les rôles" }, { value: "inbound", label: ROLE.inbound }, { value: "outbound", label: ROLE.outbound }]} />
              {searching ? null : <Select label="Ordre" value={sort} onChange={setSort} options={[{ value: "recent", label: "Par date" }, { value: "name", label: "Par nom" }]} />}
            </div>
            {asideChip || facets.length ? (
              <Chips label="Étiquettes" className="vo-tags is-scroll">
                {asideChip}
                {facets.map((t) => <Chip key={t.key} on={tags.includes(t.key)} count={t.n} onClick={() => toggleTag(t.key)}>{t.label}</Chip>)}
              </Chips>
            ) : null}
          </div>
        ) : null}
      </div>
    );

    // ── Liste ───────────────────────────────────────────────────────────
    const shown = list.slice(0, limit);
    const slot = gone && gone.scope === scope && !list.some((r) => r.id === gone.row.id) ? gone : null;
    const drawn = slot ? [...shown.slice(0, slot.at), slot.row, ...shown.slice(slot.at)] : shown;
    const strip = (r) => {
      if (slot && r === slot.row) {
        return (
          <li key={r.id} className="vo-gone">
            <span id="vo-gone">{name(`${slot.text} : ${r.name || r.title}`)}</span>
            <Btn ref={undoRef} size="sm" icon="undo" busy={slot.busy} aria-describedby="vo-gone" onClick={slot.undo}>Annuler</Btn>
          </li>
        );
      }
      const v = viewOf(r);
      const common = { id: "vo-" + r.id, on: wide && !!current && r.id === current.id, onClick: () => show(r.id) };
      if (summary && r.id === summary.id) return <Strip key={r.id} {...common} title="Synthèse du relevé" meta={plain(headline(r.summary).split("\n")[0])} />;
      if (v === VIEW.veille) {
        const from = [topic === "all" ? TOPIC[r.category] : null, r.source_name ? name(r.source_name) : null].filter(Boolean).join(", ");
        const mark = r.status && r.status !== "new" ? STATUS[r.status] || String(r.status) : r.priority === "high" && urgency !== "high" ? "Priorité haute" : null;
        return <Strip key={r.id} {...common} dim={isAside(r)} title={name(r.title)} meta={(searching && line(r)) || from} trail={mark && small(mark)} />;
      }
      const pin = r.is_pinned ? <><Icon name="pin_filled" size={14} className="vo-pin" /><span className="u-sr">Épinglé : </span></> : null;
      const mark = r.status === "dismissed" ? "écarté" : r.status === "archived" ? "archivé" : r.user_priority === "high" ? "priorité haute" : null;
      // Après le nom : l'éditeur et le type, ou le prix. Ils se taisent quand le
      // nom ou un filtre les dit déjà.
      const kind = v === VIEW.panorama ? (price === "all" ? tierOf(r) : null) : type === "all" && TYPE[r.type] && !TYPE[r.type].mute && !says(r.name, TYPE[r.type].root || TYPE[r.type].label) ? TYPE[r.type].label : null;
      const by = [r.vendor && !says(r.name, r.vendor) ? name(r.vendor) : null, kind && small(kind)].filter(Boolean).join(", ");
      return <Strip key={r.id} {...common} dim={isAside(r)} title={<>{pin}{name(r.name)}{by ? <span className="vo-by">{by}</span> : null}</>} meta={line(r)} trail={mark} />;
    };

    // Partout, une section par vue ; sinon les outils d'IA se lisent usage par
    // usage et les nouveautés relevé par relevé. Une recherche dans une seule vue
    // se suit d'un trait, du plus proche au moins proche.
    const groupOf = everywhere ? (r) => (isAside(r) ? "aside" : viewOf(r).id) : searching || tab === "catalogue" ? () => "" : tab === "panorama" ? (r) => useOf(r).id : (r) => r.run_date;
    const groups = new Map(), totals = new Map();
    drawn.forEach((r) => { const k = groupOf(r); groups.set(k, [...(groups.get(k) || []), r]); });
    if (!everywhere) list.forEach((r) => { const k = groupOf(r); if (r !== summary) totals.set(k, (totals.get(k) || 0) + 1); });
    const headOf = (k) => {
      if (k === "") return null;
      if (everywhere) return VIEW[k] ? { title: VIEW[k].label, count: hits[k] } : { title: "Mis de côté", count: asides.length };
      if (tab === "panorama") return { title: USE[k].label, count: totals.get(k) || 0, note: typo(USE[k].note || "") };
      // Le dernier relevé est déjà daté par l'en-tête.
      return dayOf(k) === dayOf(dates.veille.iso) ? null : { title: "Relevé du " + dayOf(k), note: totals.has(k) ? fmt.plural(totals.get(k), "nouveauté") : null };
    };
    const moreOf = (k) => (!everywhere ? null
      : VIEW[k] ? (hits[k] > atFirst(hits[k]) ? <Btn className="vo-next" onClick={() => { resumeAt(currentStrip); changeView(k); }}>{`Voir les ${fmt.n(hits[k] - FIRST)} autres`}</Btn> : null)
      : allAside ? null : <Rest className="vo-next" left={asides.length - atFirst(asides.length)} onMore={() => setAllAside(true)} />);
    const pool = everywhere ? [...VIEWS.flatMap((v) => lists[v.id].live), ...asides] : list;
    const partial = words.length > 1 && pool.length > 0 && !pool.some((r) => holds(r, viewOf(r).id, words, .2));

    // J et K : fiche suivante, précédente ; O : son site. Comme dans les autres
    // listes, dès qu'une fiche est ouverte.
    const step = (by) => {
      const at = list.findIndex((r) => current && r.id === current.id) + by;
      if (!current || !list[at]) return false;
      if (at >= limit) setLimit(limit + PAGE);
      if (!wide) resumeAt(sheetTop);
      show(list[at].id);
    };
    useKeys({ j: () => step(1), k: () => step(-1), o: () => { const a = document.querySelector("a.vo-site"); if (!a) return false; a.click(); } }, ".vo-fiche");

    // Rien à montrer : pourquoi, et le geste le plus utile.
    const nothing = () => {
      const news = tab === "veille", what = typo(`pour « ${asked.trim()} »`);
      if (everywhere) return ["Rien " + what, "Effacer la recherche", () => search(""), "Essaie un autre mot, en français ou en anglais."];
      if (aside) return [news ? "Plus rien de traité" : "Plus rien d'écarté", "Revenir à la liste", () => put({ aside: false })];
      if (searching && filtered && hits[tab]) return ["Rien avec ces filtres", `Voir ${fmt.plural(hits[tab], "résultat")} sans filtre`, () => setWithin(NONE)];
      if (searching && asides.length) return [`Rien ${view.at} ${what}`, `Voir ${news ? "les traitées" : "les écartés"} (${asides.length})`, () => put({ aside: true })];
      if (searching) return [`Rien ${view.at} ${what}`, "Revenir à tous les résultats", () => changeView("all")];
      if (filtered) return ["Rien avec ces filtres", "Effacer les filtres", () => goTo(tab)];
      return [news ? "Tout est traité" : "Tout est écarté", news ? "Voir les traitées" : "Voir les écartés", () => put({ aside: true })];
    };
    const left = list.length - shown.length;
    const body = !searching && !all.length ? (
      hasFailed(view) ? <Empty icon="alert" title={view.lost} action={<Btn kind="solid" icon="refresh" onClick={() => window.location.reload()}>Réessayer</Btn>}>La base n'a pas répondu.</Empty> : <Empty title={view.none} />
    ) : !list.length && !slot ? (() => {
      const [title, label, act, hint] = nothing();
      return <Empty icon="search" title={title} action={<Btn onClick={() => { resumeAt(currentStrip); act(); }}>{label}</Btn>}>{hint}</Empty>;
    })() : (
      <div className={cx("vo-list", (searching || tab === "panorama") && "is-found")} ref={listRef} id="vo-panel" role="tabpanel" aria-label={everywhere ? "Tout" : view.label}>
        {partial ? <p className="u-note vo-partial">{typo("Aucune fiche ne réunit tous ces mots : voici les plus proches.")}</p> : null}
        {[...groups].map(([k, items]) => { const head = headOf(k); return <Section key={k || "all"} {...head}><Strips label={head ? head.title : view.label}>{items.map(strip)}</Strips>{moreOf(k)}</Section>; })}
        <Rest className="vo-next" left={left} by={PAGE} onMore={() => setLimit((n) => n + PAGE)} />
      </div>
    );

    // ── Fiche ───────────────────────────────────────────────────────────
    const fresh = everywhere ? VIEWS.map((v) => dates[v.id]).sort((a, b) => String(b.iso || "").localeCompare(String(a.iso || "")))[0] : dates[tab];
    const dated = dayOf(fresh.iso);
    // Depuis une fiche, vers la liste : sur téléphone la fiche se referme.
    const leaveFor = (id, patch) => { resumeAt(currentStrip); goTo(id, patch); if (!wide) { setOpen({}); toTop(); } };
    const side = !item || isSummary ? null : (
      <div className="vo-side">
        <Mine item={item} onPriority={home === VIEW.veille ? null : (v) => change({ user_priority: v })}
          note={<NoteField key={item.id} id={item.id} value={current[home.note]} onSave={(text) => saveNote(current, text, home)} />} />
        {home === VIEW.catalogue ? <Near title="Outils voisins" rows={near} onOpen={visitRow} /> : null}
        {/* Hors recherche, la liste est déjà rangée par usage : les prix du même
            usage ne s'y ajoutent que s'il y a la place de tous les comparer. */}
        {home === VIEW.panorama && (searching || room >= 4) ? (
          <Near price title="Prix pour le même usage" rows={searching ? near.slice(0, FIRST) : near} onOpen={visitRow}
            all={`Voir les ${near.length + 1} outils de cet usage`} onAll={searching && near.length > FIRST ? () => leaveFor("panorama", { use: useOf(item).id }) : null} />
        ) : null}
      </div>
    );
    // Les étiquettes qui mènent quelque part : portées par d'autres fiches, et
    // que ni le nom ni l'éditeur ne disent déjà.
    const chips = item && home === VIEW.catalogue ? [...tagsOf(item)].filter(([key]) => usageTags.get(key).n > 1 && !fold(item.name + " " + item.vendor).includes(" " + fold(key).trim())) : [];
    const detail = !item ? null
      : isSummary ? <SummaryFiche key={item.id} item={item} />
      : home === VIEW.veille ? <NewsFiche key={item.id} item={item} side={side} />
      : home === VIEW.panorama ? <PanoFiche key={item.id} item={item} twin={twin} side={side} />
      : (
        <EcoFiche key={item.id} item={item} side={side} chips={!chips.length ? null : (
          <Chips label="Étiquettes">
            {chips.map(([key]) => { const on = scope === "catalogue" && tags.includes(key); return <Chip key={key} on={on} count={usageTags.get(key).n} onClick={() => leaveFor("catalogue", { tags: on ? NONE.tags : [key] })}>{tagName(key)}</Chip>; })}
          </Chips>
        )} />
      );
    const moving = !!item && (pending[item.id] || []).some((p) => p.status);
    const failed = item && errors[item.id];
    const failure = failed && (!failed.note || item.id in desk.drafts) ? <Notice tone="bad" className="vo-error">{typo(failed.text)}</Notice> : null;
    const model = home === VIEW.panorama ? twin : item, how = model && howOf(model), site = item && siteOf(item, twin);
    // `key` : une fiche, un pied. Un bouton pressé ne sert jamais à la suivante.
    const foot = !item || isSummary ? null : home === VIEW.veille ? (
      <React.Fragment key={item.id}>
        {failure}
        {(MOVES[current.status] || MOVES.new).map(([to, act]) => <Btn key={to} className="vo-act" kind={to === "applied" ? "solid" : "quiet"} busy={moving} label={to === "new" ? "Remettre à trier" : undefined} onClick={() => setStatus(to)}>{act}</Btn>)}
      </React.Fragment>
    ) : (
      <React.Fragment key={item.id}>
        {failure}
        {site ? <Ext href={site} className={cx("u-btn vo-act vo-site", how && how.command ? "is-quiet" : "is-solid")}><span className="u-btn-text">Ouvrir le site</span><Icon name="external" size={16} /></Ext> : null}
        <Btn className="vo-act" icon={item.is_pinned ? "pin_filled" : "pin"} onClick={() => change({ is_pinned: !item.is_pinned })}>{item.is_pinned ? "Désépingler" : "Épingler"}</Btn>
        <Btn className="vo-act" busy={moving} onClick={() => setStatus(isAside(current) ? "active" : "dismissed")}>{isAside(current) ? "Réactiver" : "Écarter"}</Btn>
      </React.Fragment>
    );

    return (
      <>
        <Split className="vo" detail={detail} foot={foot} itemKey={item && item.id} onClose={() => show(null)} onHold={() => { if (item && open[scope] !== item.id) setOpen((o) => ({ ...o, [scope]: item.id })); }}
          title={!item ? null : isSummary ? summaryTitle(item) : name(item.name || item.title)}
          empty={searching && addable ? <Empty title="Tu le connais, cet outil ?" action={<Btn icon="plus" onClick={openAdd}>Ajouter à la main</Btn>}>Il rejoindra les intégrations de Claude.</Empty> : null}>
          <Head title="Veille outils" meta={!dated ? null : !fresh.stale ? `Relevé du ${dated}` : `${everywhere ? "Relevés arrêtés" : "Relevé arrêté"} depuis le ${dated}`}
            actions={addable && (everywhere || tab === "catalogue") ? <Btn icon="plus" label="Ajouter une intégration" onClick={openAdd} /> : null} />
          {controls}
          <p className="u-sr" role="status">{searching || filtered ? fmt.plural(total, "résultat") : ""}</p>
          {body}
        </Split>
        {adding ? <AddSheet f={add.form} setF={setForm} onClose={() => setAdding(false)} onWipe={wipe} onSave={addEcoManual} busy={add.busy} error={add.error} /> : null}
      </>
    );
  }

  window.PanelVeilleOutils = PanelVeilleOutils;
})();
