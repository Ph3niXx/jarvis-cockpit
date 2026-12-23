// Un article venu des flux, remis en ordre pour être lu : même titre, même
// résumé, même nom de source et de rubrique dans tous les onglets.
// Les flux apportent leurs habitudes : balises, en-têtes d'arXiv, renvois de
// WordPress, sommaires, emojis. On retire l'emballage, jamais le propos.
// Aucune requête, aucun affichage : testé par tests/test_article_view.mjs.
(function (root) {
  // Rubriques de la veille, dans l'ordre où le brief du matin les traite.
  const SECTIONS = {
    claude: "Claude", updates: "Labos", llm: "Modèles", agents: "Agents", finserv: "Finance",
    tools: "Outils", biz: "Entreprises", reg: "Régulation", papers: "Recherche", energy: "Énergie",
  };
  const SOURCES = {
    "Claude Code Releases": "Claude Code", "Claude Agent SDK": "Agent SDK", "Anthropic SDK Python": "SDK Python", "Anthropic SDK TS": "SDK TypeScript",
    "Claude Blog (miroir)": "Blog de Claude", "Anthropic Skills": "Skills", "HuggingFace Blog": "Hugging Face",
  };
  const sourceName = (s) => (!s || s === "\u2014" ? null : SOURCES[s] || String(s).replace(/^Arxiv /, "arXiv ").replace(/ (?:Blog|Releases|News)$/, ""));

  // Un nom de code garde sa minuscule : « on_failure », « maxTurns », « xs(…) ».
  const capital = (s) => (!s || /^[a-z]+[_A-Z(]/.test(s) ? s : s.charAt(0).toUpperCase() + s.slice(1));
  const plain = (s) => {
    const t = String(s || ""), loader = root.cockpitDataLoader;
    return /[<&]/.test(t) ? (loader && loader.stripHtml ? loader.stripHtml(t) : t.replace(/<[^>]*>/g, " ")) : t;
  };
  // La ponctuation double ne part pas seule à la ligne.
  const french = (s) => s.replace(/« /g, "«\u00a0").replace(/ (?=[»:;!?%€])/g, "\u00a0");
  // Sans changer un mot : ni emojis, ni tirets cadratins.
  const tidy = (s) => french(plain(s)
    .replace(/(?![©®™])[\p{Extended_Pictographic}\p{Regional_Indicator}\u{FE0F}\u{200D}]/gu, "").replace(/[\u2018\u2019]/g, "'")
    .replace(/^\s*\u2014\s*|\s*\u2014\s*$/g, "").replace(/([.,:;!?…])\s*\u2014\s*/g, "$1 ").replace(/\s*\u2014\s*/g, ", ")
    .replace(/\s+/g, " ").replace(/ (?=[,.](?:\s|$)|\))/g, "").replace(/\( /g, "(").trim());

  // arXiv écrit ses formules et ses accents en LaTeX : « $k$ », « ch\^ateau ».
  const ACCENTS = { "^": "\u0302", "'": "\u0301", "`": "\u0300", '"': "\u0308", "~": "\u0303" };
  const SIGNS = {
    alpha: "α", beta: "β", gamma: "γ", delta: "δ", epsilon: "ε", varepsilon: "ε", eta: "η", theta: "θ", lambda: "λ", mu: "μ", pi: "π", rho: "ρ", sigma: "σ", tau: "τ", phi: "φ", omega: "ω",
    Delta: "Δ", Theta: "Θ", Sigma: "Σ", Omega: "Ω", ell: "ℓ", infty: "∞", times: " × ", cdot: " ", approx: " ≈ ", sim: "~", ge: " ≥ ", geq: " ≥ ", le: " ≤ ", leq: " ≤ ", pm: " ± ", mid: " | ", to: " → ", rightarrow: " → ",
  };
  const unTeX = (t) => String(t || "")
    .replace(/\\([\^'`"~])\{?([a-zA-Z])\}?/g, (_, mark, c) => (c + ACCENTS[mark]).normalize("NFC"))
    .replace(/\\sqrt\{([^{}]*)\}/g, "√($1)").replace(/\\\{/g, "\u0001").replace(/\\\}/g, "\u0002")
    .replace(/\\(?:math[a-z]+|text[a-z]*|operatorname|emph|left|right)\b\s?/g, "")
    .replace(/\\([a-zA-Z]+)\s?/g, (_, w) => SIGNS[w] || ` ${w} `).replace(/\\([%$&_#])/g, "$1").replace(/\\[,;:! ]/g, " ")
    .replace(/\$([^$]{1,160})\$/g, "$1").replace(/\^\{([^{}]{2,})\}/g, "^($1)").replace(/\^2(?![\d.])/g, "²").replace(/\^3(?![\d.])/g, "³").replace(/[{}]/g, "").replace(/\u0001/g, "{").replace(/\u0002/g, "}")
    .replace(/``/g, "“").replace(/''/g, "”").replace(/---/g, "\u2014").replace(/--/g, "\u2013");

  // ── Le titre ──────────────────────────────────────────────────────────
  // « <datasette-lite> » y est un mot, pas une balise.
  const tidyTitle = (s) => tidy(String(s || "").replace(/<\/?(?:a|b|br|em|i|span|strong|sub|sup|u)\b[^>]*>/gi, "").replace(/</g, "&lt;"));
  // Tout en capitales, il redevient une phrase ; les sigles courts restent.
  const SMALL = /^(?:a|an|and|by|for|in|is|are|of|on|or|the|to|with|au|aux|de|des|du|en|est|et|la|le|les|ou|par|pour|sur|un|une)$/i;
  function calm(t) {
    const letters = t.replace(/[^\p{L}]/gu, "");
    if (letters.length < 14 || letters.replace(/[^\p{Lu}]/gu, "").length < letters.length * .7) return t;
    return capital(t.split(" ").map((w, i) => (w.length > (i ? 3 : 4) || SMALL.test(w) ? w.toLowerCase() : w)).join(" "));
  }
  // D'anciens titres portent l'étiquette de la collecte, « Source | rubrique ».
  const STAMP = new RegExp(`^[^|]{2,40}\\|\\s*(?:${Object.keys(SECTIONS).join("|")})\\b\\s*(?:[-:]\\s*)?`, "i");
  function cleanTitle(raw, summary) {
    let t = tidyTitle(raw).replace(STAMP, "");
    // Titre de commit coupé par GitHub : la première ligne du résumé l'a entier.
    if (/…$/.test(t)) {
      const whole = /^(.{20,200}?)\s*\(#\d+\)/.exec(tidy(summary));
      if (whole && whole[1].startsWith(t.slice(0, -1).trim())) t = whole[1];
    }
    const bare = t.replace(/^(?:EN DIRECT|DIRECT|NEWS|REPORTAGE|VIDÉO|VIDEO)\s*[.,:–-]*\s+/, "")
      // La discipline est déjà dite à côté de la source ; « Game and watch » est
      // le nom d'une chronique, pas celui du sujet.
      .replace(/^(?:Cyclisme|Football|Natation|Rugby|Tennis)\s?[.:]\s+(?:(?:Analyse|Faits Divers|Mercato|Route|Transferts?)\s+-\s+)?/, "")
      .replace(/^Game and watch\s+[:–-]\s+/i, "");
    // Capitale seulement si on a retiré le début : « xkcd » et « beIN » y tiennent.
    return excerpt(calm((bare === t ? t : capital(bare)).replace(/\s*\(#\d+\)$/, "")), 240) || "Sans titre";
  }

  // ── Le résumé ─────────────────────────────────────────────────────────
  // Billets du blog de Claude : un sommaire est collé devant le texte. On saute
  // au dernier intertitre connu, ou au mot qui ouvre une vraie phrase.
  const OPENINGS = [
    /\b(?:Getting started|Get started|Acknowledgements|What[’']s next|Availability)\s+(?=\p{Lu})/gu, /\?\s+(?=\p{Lu})/gu,
    /\s(?=(?:Today|Starting today|This week|When|In (?:the|our|\p{Lu})|We[’']re|You can now)\b)/gu,
  ];
  function dropContents(t) {
    if (!/^Contents\s/.test(t)) return t;
    const text = t.slice(9), stop = text.search(/[a-z)][.!](?:\s|$)/), head = stop < 0 ? text : text.slice(0, stop);
    for (const re of OPENINGS) {
      const last = [...head.matchAll(re)].pop();
      if (last) { const from = last.index + last[0].length; return head.length - from > 40 ? text.slice(from) : text; }
    }
    return text;
  }
  const LABEL = /^(?:ANALYSE|DÉCRYPTAGE|EN DIRECT|DIRECT|ENQUÊTE|ENTRETIEN|EXCLUSIF|INFOGRAPHIE|INTERVIEW|PORTRAIT|RÉCIT|REPORTAGE|VIDÉO)\s*[.:–-]\s+/;
  // Google AI met parfois la légende de l'image à la place du résumé.
  const CAPTION = /\b(?:background|banner|collage|digital art|graphic|illustration|logo)\b|[^.!?…”"]$/i;
  // La collecte garde 800 caractères (main.py), ou 500 (sport, jeux, anime,
  // actualités) : un texte de cette longueur exacte est coupé n'importe où. Elle
  // compte un emoji pour un signe, JavaScript pour deux.
  const KEPT = [500, 800];
  // Une lettre d'information se présente avant de commencer ; d'autres textes
  // s'ouvrent sur l'adresse de leur article ou sur des mots-dièse.
  const GREETINGS = [
    /^(?:Hi|Hello)\b[^.!?]{0,40}[.!]\s*/, /^This story originally appeared in [^.!?]*\.\s*/, /^To get stories like this [^.!?]*\.\s*/,
    /^This is today['’]s edition of [^.!?]*\.\s*/, /^Welcome to [^.!?]*\bnewsletter\b[^.!?]*\.\s*/, /^Import AI runs on [^.!?]*\.\s*/,
    /^If you['’]d like to support this[^.!?]*\.\s*/, /^Subscribe now\s+(?=\p{Lu})/u, /^Read the article:\s*/, /^https?:\/\/\S+\s*/, /^(?:#[a-z]\S+\s*)+/i,
  ];
  function cleanSummary(raw, title, source) {
    const given = tidy(/^arXiv/.test(source || "") ? unTeX(raw) : raw);
    let t = given
      .replace(/^arXiv:\S+\s+Announce Type:\s*\S+\s*(?:Abstract:\s*)?/i, "")
      // L'adresse du paquet ouvre ou ferme les notes de l'Agent SDK.
      .replace(/^PyPI:\s*\S+\s*(?:pip install \S+)?\s*/i, "").replace(/\s*(?:PyPI:\s*\S+\s*)?(?:pip install \S+)?$/i, "")
      .replace(/^What[’']s changed\s+/i, "")
      .replace(/\s*\(opens in (?:a )?new (?:tab|window)\)/gi, "").replace(/\s*(?:https?:\/\/\S+\s+)?\[https?:[^\]]*(?:\]|$)/g, "")
      .replace(/\s*\(\s*(?:(?:#\d+|@[\w-]+)[\s,]*)+\)/g, "")
      .replace(/\s*Co-authored-by:.*$/i, "").replace(/\s+Tags:\s[^.]*$/i, "")
      .replace(/^ActuGaming\.net\s+/, "").replace(LABEL, "");
    // « The post <titre> appeared first on… », « L'article <titre> est disponible… »
    for (const lead of ["The post ", "L'article ", "L’article "]) {
      const at = t.indexOf(lead + title.slice(0, 18));
      if (at >= 0) t = t.slice(0, at);
    }
    t = t.replace(/\s*The post .{1,220} appeared first on .{1,80}$/i, "");
    for (let i = 0; i < 2; i++) {
      if (title.length > 8 && t.toLowerCase().startsWith(title.toLowerCase())) t = t.slice(title.length);
      t = t.replace(/^\s*(?:\(#\d+\)|[*.:,])\s*/, "");
    }
    t = dropContents(t)
      .replace(/\s*(?:Read more|Continue reading|Lire la suite)(?:\s?:\s*\S*)?[\s.…]*$/i, "")
      .replace(/\s*\[?(?:…|\.{3,})\]?/g, "…").replace(/…[\s….]+$/, "…").replace(/\s+/g, " ").trim();
    for (const re of GREETINGS) t = t.replace(re, "");
    // Capitale seulement si on a retiré le début : « datasette » et une adresse y tiennent.
    t = french(given.startsWith(t.slice(0, 1)) ? t : capital(t));
    if (t.length < 12 || (/^Google AI/.test(source || "") && CAPTION.test(t))) return "";
    if (!KEPT.includes([...String(raw || "")].length)) return t;
    // On s'arrête à la dernière phrase entière, et le texte le dit.
    const end = Math.max(t.lastIndexOf(". "), t.lastIndexOf("? "), t.lastIndexOf("! "));
    return (end > t.length / 2 ? t.slice(0, end + 1) : t.replace(/[\s,;:]+\S*$/, "")) + " […]";
  }
  // Un extrait finit sur une phrase entière si possible, sinon sur un mot. Le
  // point de « 4. » n'en finit pas une.
  function excerpt(s, max) {
    if (s.length <= max) return s;
    const cut = s.slice(0, max), dot = [...cut.matchAll(/(?<!\s\d\d?)[.!?] /g)].reduce((_, m) => m.index, 0), words = cut.replace(/[\s,;:.]*\S*$/, "");
    return dot > max * .5 ? cut.slice(0, dot + 1) : (words.length > max * .5 ? words : cut) + "…";
  }

  // ── Une version publiée ───────────────────────────────────────────────
  // « v2.1.355 » ne dit rien sans le nom du produit, « aws-sdk-v1.2.3 » non plus ;
  // own : le titre n'est que ce numéro, dans le fil du produit. « AutoGPT Platform
  // v0.12.5 » et « llm 0.37.3 » disent déjà le leur et restent des articles.
  const PARTS = { aws: "AWS", "google-cloud": "Google Cloud" };
  function releaseOf(from, title) {
    const m = /^(?:(.+) |([a-z][a-z-]*?)-)?v?(\d+(?:\.\d+){1,3}[\w.-]*)$/.exec(tidy(title).replace(STAMP, "")), source = sourceName(from);
    if (!m || !source || (m[1] && m[1].includes(" ") && !m[1].startsWith(source))) return null;
    const own = !m[1] && (!!SOURCES[from] || / Releases$/.test(from)), part = m[2] ? m[2].replace(/-?sdk$/, "") : "";
    return own || m[1] ? { product: m[1] || source, part: part ? PARTS[part] || capital(part) : null, version: m[3], own } : null;
  }
  // Ses notes redeviennent une liste, groupée quand la source le fait. Un
  // intitulé y précède un domaine (« Features api: … ») ; ceux de l'Agent SDK se
  // suffisent (« New Features », « Bug Fixes Fixed … »). « client,api: » est un domaine.
  const CHANGES = /\s(?=(?:Added|Changed|Deprecated|Disabled|Enabled|Fixed|Improved|Increased|Introduced|Moved|Reduced|Removed|Renamed|Restored|Reverted|Updated)\s)/;
  const NOTE_GROUPS = {
    Features: "Nouveautés", "New Features": "Nouveautés", "Bug Fixes": "Corrections", "Breaking Changes": "Ruptures", "Performance Improvements": "Performances", Documentation: "Documentation",
    Chores: "Entretien", "Internal/Other Changes": "Entretien", Refactors: "Entretien", "Build System": "Entretien", Reverts: "Retours en arrière",
  };
  const SCOPE = "[a-z][\\w,-]*: ", SCOPED = new RegExp("^" + SCOPE);
  const NOTE_HEADS = new RegExp(`(?:^|\\s)(New Features|Internal/Other Changes|Bug Fixes(?=\\s+Fixed )|(?:${Object.keys(NOTE_GROUPS).join("|")})(?=\\s+${SCOPE}))\\s+`);
  function releaseNotes(given) {
    // Coupées juste après un verbe, les notes finiraient sur « Fixed […] », tout seul.
    const text = String(given || "").replace(/\s[A-Z][a-z]+ed \[…\]$/, " […]");
    if (!text) return [];
    if (!NOTE_HEADS.test(text)) return [{ title: null, items: text.replace(/^What['’]s changed\s*/i, "").split(CHANGES).filter(Boolean).map(capital) }];
    const parts = text.split(NOTE_HEADS), out = [];
    for (let i = 1; i < parts.length; i += 2) {
      const title = NOTE_GROUPS[parts[i]], cut = SCOPED.test(parts[i + 1]) ? new RegExp("\\s(?=" + SCOPE + ")") : CHANGES;
      const items = parts[i + 1].split(cut).map((x) => capital(x.replace(SCOPED, "").trim())).filter(Boolean);
      const same = out.find((g) => g.title === title);
      if (same) same.items.push(...items); else out.push({ title, items });
    }
    return out;
  }

  // Le flux coupe souvent après « Le studio… » ou « […] » : le texte finit à la
  // phrase d'avant, si ce qu'on perd tient en max signes.
  const ended = (s, max) => s.replace(new RegExp(`([.!?»”"])\\s+[^.!?]{0,${max}}(?:…|\\[…\\])$`), "$1").replace(/ \[…\]$/, "…");

  // ── Une ligne de la base, prête à lire ────────────────────────────────
  // Deux magazines qui parlent de tout, que la collecte range avec la CNIL.
  const ANALYSES = /^(?:MIT Tech Review|AI Snake Oil)$/;
  const sectionName = (a) => (ANALYSES.test(sourceName(a.source)) ? "Analyses" : SECTIONS[a.section] || null);
  function titleOf(a) {
    const v = releaseOf(a.source, a.title);
    return v && v.own ? [v.product, v.part, v.version].filter(Boolean).join(" ") : cleanTitle(/^arxiv/i.test(a.source || "") ? unTeX(a.title) : a.title, a.summary);
  }
  function read(a) {
    const source = sourceName(a.source), title = titleOf(a), v = releaseOf(a.source, a.title), release = v && v.own ? v : null;
    const text = cleanSummary(a.summary, title, source);
    return { id: a.id, url: a.url || null, source, section: a.section || null, sectionName: sectionName(a), title, text, release, notes: release ? releaseNotes(text) : null };
  }
  // Quand il est paru ; à défaut, quand il est arrivé. Une date que la source met
  // dans le futur (une conférence, une erreur) compte à l'arrivée.
  function publishedAt(a, now = Date.now()) {
    return Date.parse(a.date_published) <= now ? a.date_published : a.date_fetched || a.fetch_date || null;
  }
  // « arXiv CS.AI, recherche, 21 déc. ». Une version a son produit pour titre ;
  // un laboratoire et le blog de Claude disent déjà leur rubrique.
  function byline(a, day) {
    const about = a.release || !a.sectionName || a.section === "claude" || a.section === "updates" ? null : a.sectionName.toLowerCase();
    return [a.release ? "Nouvelle version" : a.source, about, day].filter(Boolean).join(", ");
  }

  // La première phrase qui en dit assez.
  const opening = (text) => (/^[\s\S]{40,}?[.!?…](?=\s|$)/.exec(text) || [text])[0];

  const api = { SECTIONS, ANALYSES, sectionName, ended, sourceName, releaseOf, plain, tidy, excerpt, titleOf, read, byline, publishedAt, opening };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  root.articleView = api;
})(typeof window !== "undefined" ? window : globalThis);
