// cockpit/lib/data-loader.js
// Lit la base et range les lignes là où les onglets les cherchent.
//
// Deux temps :
//   bootTier1()    avant le montage : ce que demandent le Brief, la navigation
//                  et le bandeau de santé ;
//   loadPanel(id)  à l'ouverture d'un onglet : ses tables à lui.
//
// Une lecture n'est faite qu'une fois par session (once), jusqu'à
// invalidateCache(préfixe). Un onglet calcule lui-même ce qu'il affiche : ici,
// seulement les requêtes et les formes que plusieurs écrans partagent.
(function(){
  const q = (t, s) => window.sb.query(t, s);
  // Toutes les lignes, 1000 par page (plafond d'une réponse PostgREST). `wave` :
  // les pages demandées à la fois, pour une table qu'on sait longue.
  async function qAll(t, s, maxPages = 40, wave = 1){
    const out = [];
    for (let page = 0; page < maxPages; page += wave) {
      const pages = await Promise.all(Array.from({ length: wave }, (_, i) => q(t, `${s}&limit=1000&offset=${(page + i) * 1000}`)));
      for (const rows of pages) out.push(...(rows || []));
      if (pages.some((rows) => !rows || rows.length < 1000)) return out;
    }
    // Plafond atteint : les lignes suivantes manquent. Le dire plutôt que de
    // tronquer en silence.
    console.warn(`[qAll] ${t} : plafond de ${maxPages} pages atteint, lignes au-delà ignorées`);
    return out;
  }

  const cache = {};
  // Une lecture par session. En échec, elle n'est pas gardée : le prochain
  // passage sur l'onglet la refait au lieu de resservir la même panne. Si une
  // écriture a vidé le cache pendant la lecture, les lignes reçues ne la
  // connaissent pas : on relit avant de les rendre.
  function once(key, loader){
    if (!(key in cache)) {
      const read = Promise.resolve().then(loader).then(
        (rows) => (cache[key] === read ? rows : once(key, loader)),
        (e) => { if (cache[key] === read) delete cache[key]; throw e; });
      cache[key] = read;
    }
    return cache[key];
  }

  // ── Ce que lisent les onglets ────────────────────────────
  // Vide tant que la base n'a pas répondu : jamais d'exemple ni de chiffre inventé.
  // Ces objets se remplissent sur place : un onglet peut en garder la référence.
  const named = (labels) => Object.entries(labels).map(([id, label]) => ({ id, label }));
  Object.assign(window, {
    // Les six fils de veille (FEEDS) ; categories : le nom des rubriques. La collecte
    // range sous « releases » et « released » tout ce qu'elle ne reconnaît pas : des
    // articles, bien plus que des sorties.
    VEILLE_DATA: { feed: [] },
    CLAUDE_DATA: { feed: [] },
    SPORT_DATA: { feed: [], categories: named({ foot: "Football", rugby: "Rugby", cyclisme: "Cyclisme", tennis: "Tennis", natation: "Natation", esport: "E-sport" }) },
    GAMING_DATA: { feed: [], categories: named({ releases: "Jeux", upcoming: "À venir", esport: "E-sport", industry: "Industrie" }) },
    ANIME_DATA: { feed: [], categories: named({ released: "Films et séries", upcoming: "À venir", industry: "Industrie" }) },
    NEWS_DATA: { feed: [], categories: named({ paris: "Paris", france: "France", international: "International" }) },
    HISTORY_DATA: {},
    WIKI_DATA: { _raw: [], entries: [] },
    SIGNALS_DATA: { signals: [], weeks: [] },
    APPRENTISSAGE_DATA: { radar: null },
    IDEAS_DATA: {
      ideas: [],
      // Les étapes d'une idée, dans l'ordre où elle mûrit.
      stages: [
        { id: "seed", label: "Graine", sub: "Capturée, pas encore creusée" },
        { id: "incubating", label: "En incubation", sub: "Je la laisse mijoter" },
        { id: "maturing", label: "En maturation", sub: "Je la creuse activement" },
        { id: "ready_to_promote", label: "Prête", sub: "À lancer ou à parquer" },
        { id: "parked", label: "Parquée", sub: "Pas le moment, à relire plus tard" },
      ],
    },
    PROFILE_DATA: { _raw: [], _values: {}, _history: [], _commitments: [] },
    FORME_DATA: {},
    GAMING_PERSO_DATA: {},
    STACKS_DATA: {},
    MEDIATHEQUE_DATA: { franchises: [], entries: [], progress: [], releases: [], trailers: [], jpWords: [], jpSeen: [] },
    CREATOR_DATA: { episodes: [], posts: [], readings: [], live: [], audience: [] },
  });

  // ── Helpers ──────────────────────────────────────────────
  function isoToday(){ return new Date().toISOString().split("T")[0]; }
  function isoWeek(d){
    const date = new Date(d.valueOf());
    date.setHours(0,0,0,0);
    date.setDate(date.getDate() + 3 - ((date.getDay() + 6) % 7));
    const wk1 = new Date(date.getFullYear(), 0, 4);
    return Math.round(((date - wk1) / 86400000 - 3 + ((wk1.getDay() + 6) % 7)) / 7) + 1;
  }
  // ── Fraîcheur des données amont ──────────────────────────
  // Un pipeline en panne ne vide pas sa table : il cesse de l'écrire. La
  // dernière ligne reste et le front l'affiche comme si elle datait du matin.
  // Ces helpers servent à DÉRIVER toute formulation temporelle de la date
  // portée par la donnée, au lieu de l'écrire en dur dans le rendu.
  //
  // Tout est calculé en UTC : le reste du loader date en UTC (isoToday,
  // fetch_date, week_start). Mélanger local et UTC ferait dériver l'écart
  // d'un jour selon le fuseau du lecteur.
  function utcDayStart(value){
    const m = String(value || "").match(/^(\d{4})-(\d{2})-(\d{2})/);
    return m ? Date.UTC(+m[1], +m[2] - 1, +m[3]) : null;
  }
  function todayUtcStart(now){
    const d = now == null ? new Date() : new Date(now);
    return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
  }
  // Nombre de jours entre une date ISO et aujourd'hui. null si pas de date :
  // « on ne sait pas » ne doit jamais se confondre avec « c'est frais ».
  function staleDays(value, now){
    const t = utcDayStart(value);
    return t == null ? null : Math.round((todayUtcStart(now) - t) / 86400000);
  }
  // « 1er décembre » : toLocaleDateString écrit « 1 décembre ».
  const first = (s) => s.replace(/(^|\s)1(?=\s)/, "$11er");
  // « lundi 17 août » (avec { weekday: "long" }) ou « 17 août ».
  function frDay(value, opts){
    const t = utcDayStart(value);
    if (t == null) return null;
    return first(new Date(t).toLocaleDateString("fr-FR",
      Object.assign({ day: "numeric", month: "long", timeZone: "UTC" }, opts || {})));
  }
  // Lundi ISO d'une date, en ISO court. Sert à comparer la semaine d'une
  // ligne signal_tracking à la semaine en cours sans arithmétique de numéro.
  function mondayIso(value, now){
    const t = value == null ? todayUtcStart(now) : utcDayStart(value);
    if (t == null) return null;
    const d = new Date(t);
    const shift = (d.getUTCDay() + 6) % 7;
    return new Date(t - shift * 86400000).toISOString().slice(0, 10);
  }
  function stripHtml(s){
    if (!s) return "";
    // DOMParser et non un <div> détaché : un div créé par document.createElement
    // appartient au document vivant, son <img onerror> se charge et s'exécute
    // même sans être inséré. Les summaries viennent de flux RSS tiers.
    const d = new DOMParser().parseFromString(String(s), "text/html");
    return (d.body.textContent || "").replace(/\s+/g, " ").trim();
  }
  // ── Jours civils LOCAUX ──────────────────────────────────
  // Les libellés humains (« hier », « d'hier ») se comptent dans le jour de
  // l'utilisateur : en UTC, 00:30 à Paris tombe la veille.
  function localDayIso(t){
    const d = new Date(t);
    const p2 = (n) => String(n).padStart(2, "0");
    return d.getFullYear() + "-" + p2(d.getMonth() + 1) + "-" + p2(d.getDate());
  }
  // Écart en jours civils locaux entre une date ISO (« 2026-11-23 ») et
  // l'instant `nowMs` : 0 = aujourd'hui, 1 = hier. null sans date lisible.
  function localDayDiff(value, nowMs){
    const m = String(value || "").match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (!m) return null;
    const now = nowMs == null ? new Date() : new Date(nowMs);
    const a = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
    return Math.round((a - Date.UTC(+m[1], +m[2] - 1, +m[3])) / 86400000);
  }
  // Minuit local d'une date ISO nue, lue comme un jour civil (new Date("2026-12-11")
  // la lirait en UTC et la ferait glisser d'un jour à l'ouest de Greenwich).
  function localDayStart(value){
    const m = String(value || "").match(/^(\d{4})-(\d{2})-(\d{2})/);
    return m ? new Date(+m[1], +m[2] - 1, +m[3]).getTime() : NaN;
  }
  function frTime(t){
    const d = new Date(t);
    return d.getHours() + "\u00a0h\u00a0" + String(d.getMinutes()).padStart(2, "0");
  }
  // « aujourd'hui à 18 h 04 », « hier à 19 h 38 », « lundi 23 novembre à 17 h 32 ».
  function frWhen(value, nowMs){
    const t = typeof value === "number" ? value : Date.parse(value);
    if (!Number.isFinite(t)) return null;
    const diff = localDayDiff(localDayIso(t), nowMs);
    if (diff === 0) return "aujourd'hui à " + frTime(t);
    if (diff === 1) return "hier à " + frTime(t);
    return first(new Date(t).toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long" }))
      + " à " + frTime(t);
  }

  // ── Lu au démarrage ──────────────────────────────────────
  // GitHub lance les collectes quand il peut, parfois des heures après l'heure
  // prévue : tant que celle du jour n'est pas passée, on sert la DERNIÈRE journée
  // disponible, et l'écran dit de quand elle date.
  function isoDaysAgo(n, nowMs){
    const base = nowMs == null ? Date.now() : nowMs;
    return new Date(base - n * 86400000).toISOString().slice(0, 10);
  }
  const PREV_DAY = 100;   // assez pour une journée ordinaire ; une plus grosse se relit entière
  async function loadArticlesToday(){
    const today = isoToday();
    const rows = (await q("articles", `fetch_date=eq.${today}&order=date_fetched.desc&limit=1000`)) || [];
    if (rows.length) return rows;
    // Rien encore aujourd'hui : la dernière journée connue (14 jours au plus).
    const prev = (await q("articles",
      `fetch_date=lt.${today}&fetch_date=gte.${isoDaysAgo(14)}&order=fetch_date.desc,date_fetched.desc&limit=${PREV_DAY}`)) || [];
    const day = prev.length ? prev[0].fetch_date : null, last = prev.filter(a => a.fetch_date === day);
    return last.length < PREV_DAY ? last : (await q("articles", `fetch_date=eq.${day}&order=date_fetched.desc&limit=1000`)) || last;
  }
  // Sélection raisonnée, calculée par pipelines/veille_picks.py. On embarque
  // l'article via la clé étrangère pour n'avoir qu'un aller-retour. La plus
  // récente des deux derniers jours : celle d'hier tant que celle du jour
  // n'est pas arrivée. Peut être vide (pipeline arrêté, journée sans rien à
  // retenir) : buildTop() retombe alors sur les derniers articles.
  async function loadDailyPicks(){
    const rows = (await q("daily_picks",
      `pick_date=gte.${isoDaysAgo(2)}&order=pick_date.desc,rank.asc&select=pick_date,rank,why,confidence,created_at,articles(*)`)) || [];
    return rows.length ? rows.filter(p => p.pick_date === rows[0].pick_date) : [];
  }
  // main.py n'enregistre plus un brief raté, mais la base en garde d'anciens
  // (« <p>Erreur de génération : 503 UNAVAILABLE ...</p> ») : jamais une synthèse.
  function isBriefError(html){
    const text = String(html || "").replace(/<[^>]*>/g, " ").trim();
    return !text || /^erreur de g[ée]n[ée]ration/i.test(text);
  }
  async function loadDailyBrief(){
    // daily_briefs columns: date, brief_html, article_count, created_at
    const rows = (await q("daily_briefs", "order=date.desc&limit=5")) || [];
    return rows.find((r) => !isBriefError(r.brief_html)) || null;
  }
  // La semaine en cours et les douze d'avant, une ligne par terme et par semaine.
  // Lue une fois : le Brief, le Carnet et l'onglet Signaux comparent les mêmes
  // semaines (lib/signals-view.js). Filtrée par date, pas par nombre de lignes :
  // un dictionnaire qui grossit ne doit pas raccourcir la fenêtre en silence.
  async function loadSignals(){
    const cols = "select=term,week_start,mention_count,sources", order = "order=week_start.desc,mention_count.desc,term.asc";
    const from = new Date(utcDayStart(mondayIso(null)) - SIGNAL_WINDOW_WEEKS * 7 * 86400000).toISOString().slice(0, 10);
    const rows = await qAll("signal_tracking", `${cols}&week_start=gte.${from}&${order}`, 5);
    // Collecte arrêtée depuis trois mois : le dernier état connu, daté par l'onglet.
    return rows.length ? rows : (await q("signal_tracking", `${cols}&${order}&limit=400`)) || [];
  }
  // Le wiki en bref : de quoi dater et ranger les termes des signaux, et les
  // définitions soulignées dans les textes (lib/wiki-tooltip.js).
  async function loadWikiTerms(){
    return q("wiki_concepts", "select=slug,name,category,first_seen,summary_beginner&order=mention_count.desc&limit=200");
  }
  async function loadRadar(){
    return q("skill_radar", "order=axis");
  }
  async function loadUserProfile(){
    return q("user_profile", "order=key");
  }
  const storeProfile = (rows) => Object.assign(window.PROFILE_DATA, { _values: transformProfile(rows), _raw: rows });
  // Le profil, rangé pour tous les écrans. Lu au démarrage, relu s'il avait échoué :
  // un réglage qu'on n'a pas lu ne doit pas passer pour absent. `fresh` : relu quand
  // même, Jobs, Mon profil ou un autre appareil ont pu le changer.
  async function loadProfile(fresh){
    if (fresh) invalidateCache("user_profile");
    const rows = await once("user_profile", loadUserProfile);
    storeProfile(rows);
    return rows;
  }
  // Écrit un champ et le range aussitôt : une relecture déjà partie ne le connaît pas,
  // elle est à refaire. Rend la ligne écrite.
  async function saveProfileField(key, value){
    const row = { key, value, updated_at: new Date().toISOString() };
    const [back] = await window.sb.write("POST", "user_profile?on_conflict=key", [row], "resolution=merge-duplicates");
    invalidateCache("user_profile");
    const rows = window.PROFILE_DATA._raw, saved = { ...rows.find((r) => r.key === key), ...row, ...back };
    storeProfile(rows.some((r) => r.key === key) ? rows.map((r) => (r.key === key ? saved : r)) : [...rows, saved]);
    return saved;
  }

  // ── Shape builders ───────────────────────────────────────

  // « d'aujourd'hui », « d'hier », « du lundi 23 novembre » : le jour d'un contenu
  // par rapport au jour LOCAL du lecteur.
  function dayPhrase(iso, nowMs){
    const age = localDayDiff(iso, nowMs);
    return age <= 0 ? "d'aujourd'hui" : age === 1 ? "d'hier" : "du " + frDay(iso, { weekday: "long" });
  }

  function buildStats(articles, brief, nowMs){
    const list = articles || [];
    return {
      articles_today: list.length,
      articles_date: (list[0] && list[0].fetch_date) || null,
      // Quand le dernier brief est réellement arrivé : la collecte part avec des
      // heures de retard, annoncer le prochain serait faux tous les jours.
      brief_received: brief
        ? (frWhen(brief.created_at, nowMs) || frDay(brief.date, { weekday: "long" }) || "date inconnue")
        : "aucun",
    };
  }

  // L'accroche d'une phrase : sa première proposition, quand elle se suffit. On
  // s'arrête avant une virgule, un deux-points ou « pour », « avec », « qui »,
  // jamais au milieu d'une parenthèse ou d'une citation, ni sur un petit mot.
  const PAIRS = [["(", ")"], ["[", "]"], ["«", "»"], ["\u201c", "\u201d"]];
  function headOf(text){
    const stop = /,\s|\s?:\s|\s(?=(?:pour|avec|qui|afin|dont|permettant|offrant)\s)/g;
    for (let m; (m = stop.exec(text)) && m.index <= 110;) {
      const head = text.slice(0, m.index);
      const whole = PAIRS.every(([a, b]) => head.split(a).length === head.split(b).length) && head.split('"').length % 2 === 1;
      if (head.length >= 18 && whole && !/(?:^|\s)(?:comme|de|du|des|et|ou|à|la|le|les|un|une|en|par|sur|dans)$/i.test(head)) return head;
    }
    return null;
  }

  // Liste « Ce qui change pour toi aujourd'hui » du brief (bloc user-list écrit
  // par main.py) : une puce par élément, chapeau en gras, en Markdown (**…**)
  // ou en <strong> ; à défaut, `head` est le début de `text` à lire en gras. Le
  // Brief la rend en TEXTE : aucune balise du brief
  // n'atteint le DOM, pas même passée au filtre.
  function extractBriefPoints(html){
    const ul = String(html || "").match(/<ul[^>]*class="[^"]*user-list[^"]*"[^>]*>([\s\S]*?)<\/ul>/i);
    if (!ul) return [];
    const out = [];
    const re = /<li[^>]*>([\s\S]*?)<\/li>/gi;
    let m;
    while ((m = re.exec(ul[1])) && out.length < 8) {
      let lead = null, text;
      const strong = m[1].match(/^\s*<(strong|b)\b[^>]*>([\s\S]*?)<\/\1>([\s\S]*)$/i);
      if (strong) { lead = stripHtml(strong[2]); text = stripHtml(strong[3]); }
      else {
        const plain = stripHtml(m[1]);
        const md = plain.match(/^\*\*([\s\S]+?)\*\*\s*([\s\S]*)$/);
        if (md) { lead = md[1]; text = md[2]; } else text = plain;
      }
      lead = lead ? (lead.replace(/\*\*/g, "").replace(/\s*:\s*$/, "").trim() || null) : null;
      // \p{Pd} : tout tiret (trait d'union, demi-cadratin, cadratin).
      text = String(text || "").replace(/\*\*/g, "").replace(/^\s*[:\p{Pd}]\s*/u, "").trim();
      const head = lead ? null : headOf(text);
      if (lead || text) out.push(head ? { lead, text, head } : { lead, text });
    }
    return out;
  }

  // `brief` est la LIGNE daily_briefs (loadDailyBrief), pas seulement son HTML :
  // elle porte `date`, sans quoi le brief du 17 s'affiche le 21 sans le dire.
  // `health` : la ligne daily_digest de pipeline_health. Une synthèse ratée laisse
  // la collecte verte (main.py) ; mais si elle est passée un jour plus récent que
  // le brief, c'est qu'elle n'a pas pu l'écrire. Une collecte en panne, elle, est
  // déjà nommée dans « Sources en panne » : on ne le dit pas deux fois.
  function buildMacro(articles, brief, nowMs, health){
    if (!brief) {
      return {
        brief_date: null, dateline: null, points: [],
        body: (articles || []).length
          ? "Les articles sont arrivés, pas encore leur synthèse. Ils restent consultables dans la Veille IA."
          : "La veille du jour arrive en général dans l'après-midi. Les jours précédents restent dans la Veille IA.",
      };
    }
    const html = brief.brief_html || "", day = dayPhrase(brief.date, nowMs);
    const ran = String((health && health.last_run_at) || "").slice(0, 10);
    const missed = ran > brief.date && !window.santeView.isDegraded(health);
    const para = html.match(/<p[^>]*class="[^"]*macro-text[^"]*"[^>]*>([\s\S]*?)<\/p>/i)
      || html.match(/<p\b[^>]*>([\s\S]*?)<\/p>/i);
    let body = para ? stripHtml(para[1]) : "";
    if (!body) {
      // Brief sans paragraphe : son texte, coupé à un mot entier.
      const all = stripHtml(html.replace(/<ul[\s\S]*?<\/ul>/gi, " "));
      body = all.length > 600 ? all.slice(0, 600).replace(/\s+\S*$/, "") + "…" : all;
    }
    body = body.replace(/\*\*/g, "");
    return {
      brief_date: brief.date, body, points: extractBriefPoints(html),
      // Un brief du jour ne se date pas : la page porte la date.
      dateline: localDayDiff(brief.date, nowMs) > 0 ? "Brief " + day : null,
      missed: missed ? `La synthèse ${dayPhrase(ran, nowMs)} n'a pas pu être écrite. Voici celle ${day}.` : null,
    };
  }

  // De quand date la sélection affichée. Elle arrive l'après-midi : le matin,
  // c'est celle d'hier, et l'écran le dit au lieu de rester vide.
  // `health` : la ligne veille_picks de pipeline_health. Un choix du jour en échec
  // se dit comme dans le Top (cockpit/panel-top.jsx), au lieu de le promettre.
  function buildSelection(picks, nowMs, health){
    const valid = (picks || []).filter(p => p && p.articles && p.articles.id);
    if (!valid.length) {
      return { picked: false, date: null, age: null,
               label: "Pas de sélection récente", note: "voici les derniers articles arrivés" };
    }
    const date = valid[0].pick_date || null;
    const age = localDayDiff(date, nowMs);
    const label = age == null ? "Dernière sélection"
      : age <= 0 ? "Sélection du jour"
      : age === 1 ? "Sélection d'hier"
      : "Sélection du " + frDay(date, { weekday: "long" });
    // On constate, sans promettre qu'elle viendra.
    const run = health && (health.status === "failing" || health.status === "degraded") && health.last_run_at ? new Date(health.last_run_at) : null;
    const missed = age > 0 && !!run && run.toDateString() === new Date(nowMs == null ? Date.now() : nowMs).toDateString();
    const note = age == null || age <= 0 ? null
      : missed ? `celle du jour a échoué à ${run.getHours()}\u00a0h\u00a0${String(run.getMinutes()).padStart(2, "0")}`
      : "celle du jour n'est pas encore arrivée";
    return { picked: true, date, age, label, note, missed };
  }

  // Les articles que la synthèse résume elle-même : le plus frais, tant que la
  // sélection du jour n'est pas écrite. Son HTML vient d'un modèle : on n'en lit
  // que du texte, et seulement pour une adresse de la table des articles.
  function buildBriefTop(articles, brief, picks){
    if (!brief || (picks && picks[0] && picks[0].pick_date >= brief.date)) return [];
    const known = new Map((articles || []).map((a) => [a.url, a])), out = [];
    const re = /<a\s[^>]*href="([^"]+)"[^>]*class="[^"]*top-link[^"]*"[^>]*>[\s\S]*?<\/a>\s*<p[^>]*class="[^"]*top-desc[^"]*"[^>]*>([\s\S]*?)<\/p>/gi;
    for (const [, href, desc] of String(brief.brief_html || "").matchAll(re)) {
      const url = href.replace(/&amp;/g, "&"), a = known.get(url);
      if (!a || out.length >= 5) continue;
      known.delete(url);
      const r = window.articleView.read(a);
      out.push({ _id: a.id, _url: a.url, title: r.title, source: r.source, published: a.date_published || a.date_fetched || null, why: stripHtml(desc).trim(), picked: false });
    }
    return out.length >= 3 ? out : [];
  }

  function buildTop(articles, picks){
    // Titre, source et résumé remis en ordre comme partout (lib/article-view.js).
    const shape = (a, extra) => {
      const r = window.articleView.read(a);
      return {
        _id: a.id, _url: a.url, title: r.title, source: r.source, summary: r.text,
        published: a.date_published || a.date_fetched || null,
        fetch_iso: a.date_fetched || (a.fetch_date ? a.fetch_date + "T06:00:00Z" : null),
        ...extra,
      };
    };

    // Chemin nominal : la dernière sélection raisonnée, avec son « pourquoi toi ».
    const valid = (picks || []).filter(p => p && p.articles && p.articles.id);
    if (valid.length) {
      return valid.map((p) => shape(p.articles, { why: p.why || null, picked: true, pick_date: p.pick_date || null }));
    }

    // Repli : aucune sélection sur les deux derniers jours. On garde les trois
    // derniers articles arrivés ; `picked: false` permet à l'écran de dire qu'il
    // n'y a pas de sélection.
    return (articles || []).slice(0, 3).map((a) => shape(a, { why: null, picked: false, pick_date: null }));
  }

  // Un axe par ligne de skill_radar : note sur 100 (la base compte sur cinq) et
  // ses douze derniers relevés, du plus ancien au plus récent.
  function buildRadar(rows){
    const on100 = (v) => { const n = Number(v); return Math.min(100, Math.round(n <= 5 ? n * 20 : n)); };
    const past = (raw) => {
      let list = raw;
      if (typeof raw === "string") { try { list = JSON.parse(raw); } catch { list = null; } }
      return (Array.isArray(list) ? list : [])
        .filter(h => h && Number.isFinite(Date.parse(h.date)) && Number.isFinite(Number(h.score)))
        .map(h => ({ date: h.date, score: on100(h.score) }))
        .sort((a, b) => a.date.localeCompare(b.date))
        .slice(-12);
    };
    const monthAgo = new Date(Date.now() - 30 * 86400000).toISOString();
    const axes = (rows || []).map(r => {
      const score = on100(r.score || 0), history = past(r.history);
      const before = history.length > 1 ? history.filter(h => h.date <= monthAgo).pop() : null;
      return {
        id: r.axis,
        label: r.axis_label || r.axis,
        score,
        level: score >= 75 ? "Avancé" : score >= 50 ? "Intermédiaire" : "Débutant",
        delta_30d: before ? score - before.score : 0,
        target: Number(r.target || 85),
        history_12w: history,
        strengths: r.strengths || "",
        gaps: r.gaps || "",
      };
    });
    return { axes, summary: { avg: Math.round(axes.reduce((n, a) => n + a.score, 0) / Math.max(1, axes.length)) } };
  }

  // ── Wiki IA ──────────────────────────────────────────────
  // Le nom d'une catégorie (wiki_concepts.category), dans le Wiki et dans Signaux.
  const WIKI_CATEGORY_LABELS = {
    agents: "Agents",
    rag: "RAG",
    architecture: "Architecture",
    prompting: "Prompting",
    finetuning: "Fine-tuning",
    fine_tuning: "Fine-tuning",
    regulation: "Régulation",
    ethics: "Éthique",
    metier: "Métier",
    coding: "Code",
    code: "Code",
    fondamentaux: "Fondamentaux",
    general: "Fondamentaux",
    idees: "Idées",
    mlops: "MLOps",
    llm: "Modèles",
    models: "Modèles",
    deployment: "Déploiement",
    energy: "Énergie",
    training: "Entraînement",
    business: "Business",
    evaluation: "Évaluation",
    security: "Sécurité",
  };
  function wikiCategoryLabel(cat){
    if (!cat) return "Fondamentaux";
    const c = String(cat).toLowerCase().trim();
    if (WIKI_CATEGORY_LABELS[c]) return WIKI_CATEGORY_LABELS[c];
    return c.charAt(0).toUpperCase() + c.slice(1).replace(/_/g, " ");
  }

  function buildWikiEntries(concepts){
    return (concepts || []).map(r => ({
      id: r.slug || r.id,
      title: r.name || r.slug || "(sans titre)",
      category: (r.category || "general").toLowerCase(),
      category_label: wikiCategoryLabel(r.category),
      read_count: Number(r.mention_count || 0),
      updated_iso: r.last_mentioned || r.updated_at || null,
      created: r.first_seen || r.created_at || null,
    }));
  }

  // ── Signaux faibles : les mentions d'un terme, semaine par semaine ──
  const signalCategoryLabel = (cat) => (cat ? wikiCategoryLabel(cat) : "Autres");

  function slugifySignal(s){
    return String(s || "").toLowerCase().trim()
      .replace(/\([^)]*\)/g, "")  // sans ce qui est entre parenthèses
      .replace(/[^\p{L}\p{N}]+/gu, "-")
      .replace(/^-+|-+$/g, "");
  }

  // Slug de main.py, celui que porte wiki_concepts.slug : les lettres
  // accentuées tombent (« Évaluation de modèles » → « valuation-de-mod-les »).
  function asciiSlug(s){
    return String(s || "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
  }

  // ── Fenêtre de l'onglet Signaux ──────────────────────────
  // 12 semaines calendaires. La dernière est la plus récente présente en
  // base, pas celle du calendrier : une collecte arrêtée garde son dernier
  // état, daté, au lieu d'un écran vide.
  const SIGNAL_WINDOW_WEEKS = 12;

  // Axe des semaines : n lundis consécutifs finissant à refMonday.
  function signalWeekAxis(refMonday, n){
    const end = utcDayStart(mondayIso(refMonday));
    if (end == null) return [];
    const count = Math.max(1, Math.round(n || SIGNAL_WINDOW_WEEKS));
    const out = [];
    for (let i = count - 1; i >= 0; i--) out.push({ iso: new Date(end - i * 7 * 86400000).toISOString().slice(0, 10) });
    return out;
  }

  // Une source de signal_tracking est l'URL d'un article. On garde ce qui se
  // lit : le domaine, le lien (http ou https seulement, sinon pas de lien) et,
  // quand le chemin en porte un, un intitulé approximatif tiré du slug.
  function signalSourceView(raw){
    const text = String(raw == null ? "" : raw).trim();
    let u = null;
    try { u = new URL(text); } catch { u = null; }
    if (!u || (u.protocol !== "http:" && u.protocol !== "https:")) {
      return { href: null, domain: text.slice(0, 80), hint: "" };
    }
    const domain = u.hostname.replace(/^www\./, "");
    const segs = u.pathname.split("/").filter(Boolean);
    let hint = "";
    for (let i = segs.length - 1; i >= 0 && !hint; i--) {
      let seg = segs[i];
      try { seg = decodeURIComponent(seg); } catch {}
      seg = seg.replace(/\.(s?html?|php|aspx?)$/i, "");
      const words = seg.split(/[-_+]+/).filter(Boolean);
      const wordy = words.filter(w => /\p{L}{3,}/u.test(w)).length;
      if (words.length >= 3 && wordy >= 2) {
        hint = words.join(" ");
        hint = hint.charAt(0).toUpperCase() + hint.slice(1);
        if (hint.length > 90) hint = hint.slice(0, 89).trimEnd() + "…";
      }
    }
    return { href: u.href, domain, hint };
  }

  function buildSignalsFromDB(rows, wikiConcepts, now){
    const signals = (Array.isArray(rows) ? rows : []).filter(r => r && r.term && mondayIso(r.week_start));
    if (!signals.length) return null;

    // Semaine de référence : la plus récente en base.
    let refWeek = "";
    signals.forEach(r => {
      const w = mondayIso(r.week_start);
      if (w > refWeek) refWeek = w;
    });
    const axis = signalWeekAxis(refWeek, SIGNAL_WINDOW_WEEKS);
    const inAxis = new Set(axis.map(a => a.iso));
    const currentMonday = mondayIso(null, now);

    // wiki_concepts : nom exact d'abord (la clé que partagent les deux
    // tables), puis le slug de main.py. Pas de « commence par » : un terme court
    // finirait rangé avec un terme plus long.
    const wikiByName = new Map();
    const wikiBySlug = new Map();
    (wikiConcepts || []).forEach(w => {
      if (!w) return;
      if (w.name) wikiByName.set(String(w.name).toLowerCase().trim(), w);
      if (w.slug) wikiBySlug.set(String(w.slug), w);
    });

    // terme → (lundi → ligne)
    const byTerm = new Map();
    signals.forEach(r => {
      const w = mondayIso(r.week_start);
      const weeks = byTerm.get(r.term) || new Map();
      const prev = weeks.get(w);
      if (!prev || Number(r.mention_count || 0) > Number(prev.mention_count || 0)) weeks.set(w, r);
      byTerm.set(r.term, weeks);
    });

    const result = [];
    byTerm.forEach((weeks, term) => {
      const seen = [...weeks.keys()].sort();
      const inWindow = seen.filter(w => inAxis.has(w));
      if (!inWindow.length) return; // pas vu depuis plus de 12 semaines
      const lastWeek = inWindow[inWindow.length - 1];
      // Historique par semaine calendaire : une semaine sans mention vaut 0, pour
      // que l'écart sur 4 semaines compare des semaines consécutives.
      const history = axis.map(a => {
        const r = weeks.get(a.iso);
        return r ? Number(r.mention_count || 0) : 0;
      });
      const slug = slugifySignal(term);
      const wiki = wikiByName.get(String(term).toLowerCase().trim())
        || wikiBySlug.get(asciiSlug(term))
        || wikiBySlug.get(slug)
        || null;
      const category = signalCategoryLabel(wiki && wiki.category);

      // Première apparition : la fiche wiki la date au jour près depuis le
      // début de la collecte ; à défaut, la plus ancienne semaine chargée.
      const wikiFirst = wiki && utcDayStart(wiki.first_seen) != null ? String(wiki.first_seen).slice(0, 10) : null;
      const firstIso = [wikiFirst, seen[0]].filter(Boolean).sort()[0];

      result.push({
        id: "sg-" + (slug || asciiSlug(term) || String(result.length)),
        wiki_slug: wiki && wiki.slug ? String(wiki.slug) : null,
        name: term,
        category,
        // Mentions de la semaine de référence, puis de toute la fenêtre.
        mention_count: history[history.length - 1],
        history,
        first_seen_iso: firstIso,
        last_seen_iso: lastWeek,
      });
    });

    result.sort((a, b) => (b.mention_count - a.mention_count) || String(a.name).localeCompare(String(b.name)));

    const behind = Math.round((utcDayStart(currentMonday) - utcDayStart(refWeek)) / (7 * 86400000));
    return {
      week_in_progress: refWeek === currentMonday,
      weeks_behind: Math.max(0, behind),
      weeks: axis,
      signals: result,
    };
  }

  // Base vide : un état vide, sans semaine.
  function emptySignalsShape(){
    return { week_in_progress: false, weeks_behind: null, weeks: [], signals: [] };
  }

  // Remplace la forme lue par les onglets (ou pose un état vide). `wikiRows` date
  // la première apparition d'un terme et donne sa catégorie.
  function hydrateSignalsData(sigRows, wikiRows){
    Object.assign(window.SIGNALS_DATA, buildSignalsFromDB(sigRows, wikiRows) || emptySignalsShape(), { _raw: sigRows });
  }

  // Titres des articles cités par un signal : signal_tracking ne garde que
  // les URL. Lus à l'ouverture du détail, une fois par URL et par session.
  const signalTitleCache = new Map();
  async function signalSourceTitles(urls){
    const wanted = [...new Set((urls || []).filter(u => typeof u === "string" && /^https?:\/\//i.test(u)))].slice(0, 20);
    const missing = wanted.filter(u => !signalTitleCache.has(u));
    if (missing.length) {
      // Valeurs entre guillemets : une URL peut contenir virgule ou parenthèse.
      const list = missing.map(u => '"' + u.replace(/\\/g, "\\\\").replace(/"/g, '\\"') + '"').join(",");
      const rows = await q("articles", "select=url,title,source,summary,date_published&url=in.(" + encodeURIComponent(list) + ")");
      missing.forEach(u => signalTitleCache.set(u, null));
      (rows || []).forEach(r => {
        if (r && r.url && signalTitleCache.has(r.url)) {
          signalTitleCache.set(r.url, { title: r.title ? window.articleView.titleOf(r) : "", source: window.articleView.sourceName(r.source) || "", date: r.date_published || null, text: `${r.title} ${r.summary}` });
        }
      });
    }
    const out = {};
    wanted.forEach(u => { const v = signalTitleCache.get(u); if (v) out[u] = v; });
    return out;
  }

  // ── Carnet d'idées ───────────────────────────────────────

  const IDEA_MARKET_TO_IMPACT = { large: 5, big: 5, medium: 4, med: 4, small: 3, niche: 2 };
  const IDEA_COMPETITION_TO_EFFORT = { low: 2, med: 3, medium: 3, high: 4 };

  // Une ligne business_ideas → la forme du panel. Aucun chiffre fabriqué :
  // impact et effort valent null tant que leur colonne est vide. L'onglet s'en
  // sert aussi pour rebâtir une idée depuis la ligne qu'il vient d'écrire.
  function ideaFromRow(r){
    const row = r || {};
    const signals = [
      ...(Array.isArray(row.related_trends) ? row.related_trends : []),
      ...(Array.isArray(row.related_concepts) ? row.related_concepts : []),
    ].filter(Boolean).slice(0, 6);
    return {
      id: row.id,
      labels: Array.isArray(row.labels) ? row.labels.filter(Boolean) : [],
      title: row.title || "(sans titre)",
      body: row.description || "",
      notes: row.notes || "",
      status: row.status || "seed",
      created_iso: row.created_at || null,
      updated_iso: row.updated_at || row.created_at || null,
      impact: IDEA_MARKET_TO_IMPACT[String(row.market_size_estimate || "").toLowerCase()] || null,
      effort: IDEA_COMPETITION_TO_EFFORT[String(row.competition_level || "").toLowerCase()] || null,
      signals,
    };
  }

  function buildIdeasFromDB(rows){
    return { ideas: (rows || []).filter(Boolean).map(ideaFromRow) };
  }

  // ── Veille outils : claude_veille, claude_ecosystem, ai_landscape ──
  // Les routines qui les écrivaient se sont arrêtées : rien ici ne présume d'une
  // cadence, la fraîcheur affichée se lit sur les dates portées par les lignes.
  function maxDateIn(rows, cols){
    let max = "";
    (rows || []).forEach(r => (cols || []).forEach(c => {
      const v = r && r[c] ? String(r[c]).slice(0, 10) : "";
      if (/^\d{4}-\d{2}-\d{2}$/.test(v) && v > max) max = v;
    }));
    return max || null;
  }

  function buildVeilleOutils(rows, ecoRows, panoRows){
    const all = (Array.isArray(rows) ? rows.filter(Boolean) : [])
      .map(r => Object.assign({}, r, { run_date: r.run_date || (r.created_at ? String(r.created_at).slice(0, 10) : null) }));
    // Une ligne _summary par relevé : on garde celle du relevé le plus récent.
    const summary = all.filter(r => r.category === "_summary")
      .sort((a, b) => String(b.run_date || "").localeCompare(String(a.run_date || "")))[0] || null;
    const items = all.filter(r => r.category !== "_summary");
    const ecosystem = Array.isArray(ecoRows) ? ecoRows.filter(Boolean) : [];
    const panorama = Array.isArray(panoRows) ? panoRows.filter(Boolean) : [];
    return {
      items,
      summary,
      last_run: maxDateIn(items, ["run_date"]),
      ecosystem,
      eco_last_seen: maxDateIn(ecosystem, ["last_seen", "added_date"]),
      panorama,
      pano_last_seen: maxDateIn(panorama, ["last_seen", "added_date"]),
    };
  }

  // De quand date un relevé. `stale` dès que la donnée dépasse maxAgeDays : l'onglet
  // le dit au lieu de présenter un stock ancien comme l'actualité.
  function veilleFreshness(iso, maxAgeDays, now){
    const days = staleDays(iso, now);
    if (days == null) return { iso: null, stale: false };
    return { iso: String(iso).slice(0, 10), stale: days > maxAgeDays };
  }

  // ── Le démarrage : avant que l'application ne s'affiche ──
  async function bootTier1(){
    // Une lecture qui échoue ne bloque pas les autres, mais elle est RETENUE
    // (data.failed) : des listes vides feraient conclure au Brief que rien ne
    // t'attend.
    const failed = [];
    const soft = (key, loader, fallback) => once(key, loader).catch((e) => {
      console.warn("[tier1]", key, e && e.message);
      failed.push(key);
      return fallback;
    });
    const [articlesToday, brief, signals, wikiTerms, radarRows, profileRows, pipelineHealth, dailyPicks, articleFeedback] = await Promise.all([
      soft("articles_today", loadArticlesToday, []),
      soft("daily_brief", loadDailyBrief, null),
      soft("signals", loadSignals, []),
      soft("wiki_terms", loadWikiTerms, []),
      soft("radar", loadRadar, []),
      soft("user_profile", loadUserProfile, []),
      // Santé des collectes : une ligne par brique du catalogue `health`
      // (docs/architecture/pipelines.yaml), les saines comprises. Sans elles, « tout
      // va bien » ne se distinguerait pas d'un contrôle lui-même arrêté : l'écran
      // lit checked_at pour trancher.
      soft("pipeline_health", () => q("pipeline_health", "order=status.asc,pipeline_id.asc"), []),
      soft("daily_picks", loadDailyPicks, []),
      soft("article_feedback", () =>
        q("article_feedback", "select=article_id,verdict,reason&order=created_at.desc&limit=200"), []),
    ]);

    const data = assembleTier1({ articlesToday, brief, pipelineHealth, dailyPicks, articleFeedback }, failed);

    // Les lignes d'origine, pour les onglets qui calculent eux-mêmes.
    window.__COCKPIT_RAW = { articlesToday, signals, wikiTerms, radarRows, profileRows, dailyPicks };

    window.COCKPIT_DATA = data;
    return data;
  }

  // Les lectures du démarrage, mises en forme pour l'écran. Sans lecture du tout
  // (assembleTier1({}, [...])), donne la même forme, vide : c'est ce que
  // bootstrap.js affiche quand le démarrage échoue.
  function assembleTier1({ articlesToday, brief, pipelineHealth, dailyPicks, articleFeedback }, failed){
    const health = (id) => (pipelineHealth || []).find((r) => r.pipeline_id === id);
    return {
      stats: buildStats(articlesToday, brief),
      // De quand datent la synthèse et la sélection affichées, et si celles du jour
      // ont échoué.
      macro: buildMacro(articlesToday, brief, undefined, health("daily_digest")),
      selection: buildSelection(dailyPicks, undefined, health("veille_picks")),
      top: buildTop(articlesToday, dailyPicks),
      brief_top: buildBriefTop(articlesToday, brief, dailyPicks),   // vide dès que la sélection du jour est là
      nav: window.COCKPIT_NAV || [],
      pipeline_health: pipelineHealth || [],    // toutes les collectes, saines comprises
      article_feedback: articleFeedback || [],  // votes déjà émis, pour l'état des boutons
      failed,                                   // lectures qui ont échoué (clés du cache)
      offline: failed.length === 9,             // aucune table n'a répondu
    };
  }

  // ── Poste de pilotage du Brief : chargé APRÈS le montage ──
  // Ce que le propriétaire ouvre vraiment après avoir atterri sur le Brief (la
  // chaîne, Jobs Radar, la Médiathèque), résumé en tête de page. Requêtes
  // légères dédiées, jamais les chargeurs complets des onglets (celui de la
  // chaîne ramène plus de 7 000 relevés). Chaque source échoue seule : une
  // carte dont la source est vide ou en erreur ne s'affiche pas. Les clés de
  // cache reprennent le préfixe des onglets (creator_, jobs_, media_, game_)
  // pour que leurs invalidations (Rafraîchir, acquittements) valent aussi ici.

  // Chaîne : les 120 derniers posts, à venir compris, avec leurs seuls relevés de
  // vues (embarqués par clé étrangère). Un nombre et pas une durée : c'est ce
  // qu'il faut à la médiane glissante de l'onglet Chaîne (14 posts diffusés par
  // réseau) et à une longue série sans diffusion pour que le Brief dise
  // exactement la même chose que lui, même après une pause.
  function loadPilotChannel(){
    return once("creator_pilot", () => q("creator_posts",
      "select=post_id,episode,network,status,due_at,sent_at,error,updated_at," +
      "creator_episodes(number,title),creator_post_readings(read_at,views),creator_public_readings(read_at,views)" +
      "&order=due_at.desc.nullslast&limit=120"));
  }
  // Jobs : les offres à trancher et celles déjà tranchées (candidatures, « Pas pour
  // moi »), une centaine de lignes courtes. Assez pour compter comme l'onglet, par
  // ses propres calculs, sans lire ses milliers d'offres. `prevIso` : la visite
  // d'avant, qui élargit la fenêtre après une absence.
  const PILOT_JOB = "select=id,title,company,status,score_total,first_seen_date,closed_at,applied_at,last_followup_at,user_verdict,user_verdict_at";
  function loadPilotJobs(prevIso){
    const now = Date.now(), jv = window.jobsView;
    const zoneFrom = localDayIso(now - (jv.decideWindowDays(prevIso, now) - 1) * 86400000);
    return once(["jobs_pilot", localDayIso(now), prevIso].join("_"), async () => {
      const [hot, decided] = await Promise.all([
        q("jobs", `${PILOT_JOB}&or=(status.is.null,status.not.in.(applied,interview,rejected,ghosted,archived))&closed_at=is.null&score_total=gte.${jv.DECIDE_MIN_SCORE}&first_seen_date=gte.${zoneFrom}&limit=1000`),
        q("jobs", `${PILOT_JOB}&or=(status.in.(applied,interview,rejected,ghosted),user_verdict.eq.down)&order=first_seen_date.desc&limit=1000`),
      ]);
      const rows = new Map([...(hot || []), ...(decided || [])].map((row) => [row.id, row]));
      return jv.pilotCounts([...rows.values()].map(transformJobRow), prevIso, now);
    });
  }
  // Médiathèque : les trois tables de l'onglet, petites, par ses propres chargeurs
  // mémoïsés. L'ouverture de la Médiathèque après le Brief est alors instantanée.
  function loadPilotMedia(){
    return Promise.all([T2.media_franchises(), T2.media_entries(), T2.media_progress()]).then(([franchises, entries, progress]) => ({
      franchises: franchises || [], entries: entries || [], progress: progress || [],
    }));
  }
  // Agenda : ce qui est daté, à venir. Une sortie de la Médiathèque se filtre sur la
  // date d'ÉVÉNEMENT, jamais de détection. Les annonces de jeux se lisent toutes,
  // retirées comprises : la règle d'« À venir » (games-view.js) les compare.
  function loadPilotReleases(){
    const from = isoDaysAgo(1);
    return Promise.all([
      once("media_releases_pilot", () => q("media_releases",
        `select=id,franchise_id,entry_id,event_type,title,event_date&event_date=gte.${from}&order=event_date.asc&limit=60`)).catch(() => null),
      once("game_releases_pilot", () => q("game_releases",
        "select=id,franchise_id,title_id,event_type,title,event_date,acknowledged,game_titles(name,igdb_status,release_precision,first_release_date,cover_url),game_franchises(watched)" +
        "&order=detected_at.desc&limit=1000")).catch(() => null),
    ]).then(([media, games]) => ({ media, games }));
  }
  // Il s'écrit en soirée : tant que celui du soir manque, on le redemande, au plus
  // tous les quarts d'heure.
  const mirror = { day: null, at: 0 };
  function loadPilotMirror(nowMs){
    const now = nowMs == null ? Date.now() : nowMs;
    if (mirror.at && pilotIsEvening(now) && now - mirror.at > 900000 && mirror.day !== localDayIso(now - EVENING.to * PILOT_HOUR)) invalidateCache("daily_mirror_last");
    return once("daily_mirror_last", () => q("daily_mirror",
      "select=mirror_date,summary_html,generated_at&order=mirror_date.desc&limit=1")
      .then((rows) => { Object.assign(mirror, { day: rows && rows[0] ? rows[0].mirror_date : null, at: now }); return rows; }))
      .then((rows) => (Array.isArray(rows) && rows[0]) || null);
  }

  // ── Poste de pilotage : constructeurs purs (testés sous node) ──
  const PILOT_HOUR = 3600000, PILOT_DAY = 86400000;
  function pilotDayWord(t, nowMs){
    const age = localDayDiff(localDayIso(t), nowMs);
    if (age === 0) return "aujourd'hui";
    if (age === 1) return "hier";
    if (age === -1) return "demain";
    return frDay(localDayIso(t), { weekday: "long" });
  }

  // La chaîne vue du Brief, par les calculs de l'onglet Chaîne et eux seuls
  // (cockpit/lib/creator-view.js) :
  //   issues   ce qui demande un geste, réseau par réseau, { kind, net, label, eps, blank, views } ;
  //   queue    la fin de la programmation, { days, ep, when }, null quand plus rien n'est à venir ;
  //   stale    jours depuis la dernière collecte, passé 36 h ;
  //   episode  le dernier épisode publié depuis au moins 12 h, jugé à J+1 face à la médiane du réseau.
  function buildPilotChannel(posts, nowMs){
    const V = window.creatorView, now = nowMs == null ? Date.now() : nowMs;
    const rows = (posts || []).filter((p) => p && p.post_id && p.episode);
    if (!V || !rows.length) return null;
    const flat = (key) => rows.flatMap((p) => (p[key] || []).map((r) => ({ ...r, post_id: p.post_id })));
    const eps = V.build({
      episodes: [...new Map(rows.map((p) => [p.episode, { slug: p.episode, ...p.creator_episodes }])).values()],
      posts: rows, readings: flat("creator_post_readings"), live: flat("creator_public_readings"),
    });
    const updatedAt = V.freshness({ posts: rows }).updatedAt;
    const vs = V.verdicts(eps, now), of = (ep, net) => vs.find((v) => v.ep === ep && v.net === net) || {};
    const issues = V.issues(eps, now, { updatedAt }, vs).flatMap(({ net, list }) => list.filter((i) => i.tone === "bad").map((i) => ({
      kind: i.kind, net: net.id, label: net.label, eps: i.eps.map(V.label), blank: !!(i.run && i.run.blank), views: of(i.eps[0], net.id).v24,
    })));
    const end = V.queueEnd(eps, now);
    return {
      issues, episode: pilotEpisode(V, eps, of, now),
      queue: end && end.last > now ? { days: end.days, ep: V.label(end.ep), when: pilotDayWord(end.t, now) } : null,
      stale: V.frozenDays(Date.parse(updatedAt), now),
    };
  }
  function pilotEpisode(V, eps, of, now){
    const ep = eps.filter((e) => V.isLive(e) && V.pubTime(e) <= now - 12 * PILOT_HOUR).sort((a, b) => V.pubTime(b) - V.pubTime(a))[0];
    if (!ep) return null;
    const cell = (net) => {
      const slot = V.slot(ep, net.id), v = of(ep, net.id);
      if (slot.status !== "sent") return { value: V.STATUS_FR[slot.status] || slot.status, tone: /^(error|missing)$/.test(slot.status) ? "lost" : null };
      if (v.verdict) return { value: v.v24, note: V.VERDICT_FR[v.verdict], tone: { zero: "lost", pousse: "good" }[v.verdict] };
      if (v.views == null) return { value: null, note: "pas encore relevé" };
      return { value: v.views, note: `${v.views >= 2 ? "vues" : "vue"} en ${Math.max(1, Math.round((v.lastAt - v.sent) / PILOT_HOUR))} h` };
    };
    return { slug: ep.slug, label: V.label(ep), subject: V.subject ? V.subject(ep) : "", title: ep.title, when: pilotDayWord(V.pubTime(ep), now), at: V.pubTime(ep), judged: V.NETWORKS.some((n) => of(ep, n.id).verdict),
             nets: V.NETWORKS.filter((n) => V.slot(ep, n.id)).map((n) => ({ id: n.id, label: n.label, ...cell(n) })) };
  }

  // Carte « Ce soir » : à partir de 17 h (et jusqu'à 2 h), la proposition de
  // la Médiathèque, par ses propres fonctions (mdtView.pickTonight).
  const EVENING = { from: 17, to: 2 };
  function pilotIsEvening(nowMs){
    const h = new Date(nowMs == null ? Date.now() : nowMs).getHours();
    return h >= EVENING.from || h < EVENING.to;
  }
  // Le temps qui reste avant la prochaine de ces deux heures.
  function untilEveningTurns(nowMs){
    const next = new Date(nowMs), h = next.getHours();
    next.setHours(h < EVENING.to ? EVENING.to : h < EVENING.from ? EVENING.from : 24 + EVENING.to, 0, 0, 0);
    return next.getTime() - nowMs;
  }
  function buildPilotTonight(media, nowMs, budgetMin){
    const now = nowMs == null ? Date.now() : nowMs;
    const mv = window.mdtView;
    if (!mv || !mv.pickTonight || !media || !pilotIsEvening(now)) return null;
    const franchises = media.franchises || [];
    if (!franchises.length) return null;
    const progressById = new Map(), touchById = new Map();
    for (const p of media.progress || []) {
      progressById.set(p.entry_id, p.episodes_watched || 0);
      touchById.set(p.entry_id, Date.parse(p.updated_at) || 0);
    }
    const byFranchise = new Map();
    for (const e of media.entries || []) {
      if (!byFranchise.has(e.franchise_id)) byFranchise.set(e.franchise_id, []);
      byFranchise.get(e.franchise_id).push(e);
    }
    for (const l of byFranchise.values()) mv.numberSeasons(l.sort((a, b) => (a.sort_order || 0) - (b.sort_order || 0)));
    // Même assemblage que l'onglet : statut de la chaîne principale, dernier geste.
    // pickTonight écarte les titres mis de côté.
    const cards = franchises.map((f) => {
      const entries = byFranchise.get(f.id) || [];
      const st = mv.status(entries.filter((e) => e.in_main_chain), progressById, now);
      const lastTouch = Math.max(Date.parse(f.added_at) || 0, ...entries.map((e) => touchById.get(e.id) || 0));
      return { f, entries, st, lastTouch };
    });
    const picks = mv.pickTonight(cards, progressById, { budgetMin: budgetMin === undefined ? 60 : budgetMin }, now);
    if (!picks || !picks.length) return null;
    return {
      headline: (mv.tonightHeadline && mv.tonightHeadline(picks, now)) || "Ce soir",
      picks: picks.map((p) => ({
        role: p.role,
        franchise: p.card.f.id,
        entry: p.entry.id,
        movie: p.entry.kind === "movie",
        // La fiche AniList, qui donne le lien de l'épisode chez le diffuseur.
        anilist: (p.entry.source || p.card.f.source || "anilist") === "anilist" ? p.entry.source_id || null : null,
        title: mv.nameOf(p.entry, p.card.f) || "?",
        word: mv.watchWord(p.card, p.entry, progressById.get(p.entry.id) || 0, now),
        cover: (p.entry && p.entry.cover_url) || p.card.f.cover_url || null,
        step: mv.stepOf(p.entry, progressById.get(p.entry.id), now).text,
        watched: progressById.get(p.entry.id) || 0,
        total: p.entry.kind === "movie" ? null : p.entry.episodes_total || null,
        runtime: p.runtime != null ? p.runtime : null,
      })),
    };
  }

  // Une date est-elle précise au jour ? `hint` = précision connue (IGDB :
  // day, month, year, quarter, tbd). Sans indication, le 1er du mois et le
  // 31 décembre sont des dates de remplissage : AniList complète un mois ou
  // un jour manquant par 01, une année seule tombe au 31 décembre.
  function pilotDayPrecise(iso, hint){
    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || ""));
    if (!m) return false;
    if (hint) return hint === "day";
    return m[3] !== "01" && !(m[2] === "12" && m[3] === "31");
  }
  function pilotCountdown(at, timed, nowMs){
    const days = Math.round((localDayStart(localDayIso(at)) - localDayStart(localDayIso(nowMs))) / PILOT_DAY);
    const hm = timed ? " " + frTime(at) : "";
    if (days <= 0) return { days: 0, label: "aujourd'hui" + hm };
    if (days === 1) return { days, label: "demain" + hm };
    return { days, label: "dans " + days + " j" };
  }

  // Carte « Agenda » : une seule frise jeux + anime + films et séries, triée
  // par date d'événement, dates précises au jour seulement.
  function buildPilotAgenda(src, nowMs){
    const now = nowMs == null ? Date.now() : nowMs;
    const s = src || {};
    const today0 = localDayStart(localDayIso(now));
    const horizon = today0 + 180 * PILOT_DAY;
    const franchises = new Map((s.franchises || []).map((f) => [f.id, f]));
    const entries = new Map((s.entries || []).map((e) => [e.id, e]));
    // Une saison porte le même numéro et les mêmes mots que dans la Médiathèque.
    const mv = window.mdtView;
    if (!mv) return null;
    for (const id of franchises.keys()) mv.numberSeasons((s.entries || []).filter((e) => e && e.franchise_id === id));
    const named = (e, what) => {
      const name = mv.entryName(e);
      return name === "Saison 1" ? what.charAt(0).toUpperCase() + what.slice(1) : name + ", " + what;
    };
    const firstOf = (e) => (e.kind === "movie" ? "Film" : e._part > 1 ? mv.entryName(e) : named(e, "première"));
    const items = [];
    const seen = new Set();
    const push = (it) => {
      if (!Number.isFinite(it.at) || it.at < today0 || it.at > horizon || seen.has(it.key)) return;
      seen.add(it.key);
      items.push(it);
    };
    const coverOf = (e, f) => (e && e.cover_url) || (f && f.cover_url) || null;
    // 1. Prochains épisodes (horodatage exact). 2. Premières datées.
    for (const e of s.entries || []) {
      if (!e || e.kind === "manga") continue;
      const f = franchises.get(e.franchise_id);
      if (!f || f.shelved) continue;
      const fTitle = mv.nameOf(e, f) || "?";   // « Saison 2, épisode 8 » est en détail
      if (e.airing_status === "RELEASING" && e.next_episode_airing_at) {
        const at = Date.parse(e.next_episode_airing_at);
        push({ key: "e:" + e.id + ":" + localDayIso(at), title: fTitle, cover: coverOf(e, f), timed: true, at, target: "mediatheque", franchise: f.id,
               detail: named(e, e.next_episode_number ? "épisode " + e.next_episode_number : "prochain épisode") });
      } else if (e.airing_status === "NOT_YET_RELEASED" && e.start_date
                 && pilotDayPrecise(e.start_date, String(e.source || "").startsWith("tmdb") ? "day" : null)) {
        push({ key: "e:" + e.id + ":" + String(e.start_date).slice(0, 10), title: fTitle, cover: coverOf(e, f), timed: false,
               at: localDayStart(e.start_date), target: "mediatheque", franchise: f.id, detail: firstOf(e) });
      }
    }
    // 3. Sorties détectées côté médias (même entrée, même jour : déjà listée).
    for (const r of s.mediaReleases || []) {
      if (!r || !r.event_date) continue;
      const e = entries.get(r.entry_id);
      const f = franchises.get(r.franchise_id) || (e && franchises.get(e.franchise_id));
      if ((f && f.shelved) || (e && e.kind === "manga")) continue;
      if (!pilotDayPrecise(r.event_date, e && String(e.source || "").startsWith("tmdb") ? "day" : null)) continue;
      // event_date est figé à l'insertion (unicité entrée + type) : si la date de
      // l'entrée a glissé depuis, l'événement est périmé et l'entrée elle-même
      // (boucle précédente) porte la bonne date.
      if (e && e.start_date && String(e.start_date).slice(0, 10) !== String(r.event_date).slice(0, 10)) continue;
      // Le titre de l'événement porte un préfixe et la date (« Date annoncée :
      // X ... 2026-12-11 ») : on préfère le titre de l'entrée ou de la licence.
      const fallback = String(r.title || "").replace(/^[^:]{1,40}:\s*/, "").replace(/\s*\p{Pd}\s*\d{4}-\d{2}-\d{2}\s*$/u, "").trim();
      push({ key: "e:" + (r.entry_id || r.id) + ":" + String(r.event_date).slice(0, 10), cover: coverOf(e, f),
             title: mv.nameOf(e, f) || fallback || "?", timed: false,
             at: localDayStart(r.event_date), target: "mediatheque", franchise: (f && f.id) || null,
             detail: e ? firstOf(e) : r.event_type === "new_entry" ? "Nouvelle saison" : "Première" });
    }
    // 4. Jeux : ceux d'« À venir » de Mes jeux, par sa propre règle, quand le jour est connu.
    const games = s.gameReleases || [], linked = (id, table) => Object.fromEntries(games.map((r) => [r[id], r[table]]));
    for (const g of window.gamesView.buildUpcoming(games, linked("title_id", "game_titles"), linked("franchise_id", "game_franchises"), localDayIso(now))) {
      if (!pilotDayPrecise(g.date, g.precision)) continue;
      push({ key: "g:" + g.id, cover: g.cover, title: g.name, timed: false, at: localDayStart(g.date), target: "gaming", detail: "Sortie" });
    }
    if (!items.length) return null;
    items.sort((a, b) => a.at - b.at);
    return {
      items: items.slice(0, 6).map((it) => Object.assign({}, it, pilotCountdown(it.at, it.timed, now), {
        date_label: first(new Date(it.at).toLocaleDateString("fr-FR", { weekday: "short", day: "numeric", month: "short" })),
      })),
    };
  }

  // Carte « Miroir » : le dernier miroir s'il a du contenu (sinon c'est le gabarit
  // « Journée silencieuse ») et s'il a moins de trois jours.
  function buildPilotMirror(row, nowMs){
    if (!row || !row.summary_html) return null;
    const text = stripHtml(row.summary_html);
    if (!text || /^journ[ée]e silencieuse/i.test(text)) return null;
    const age = localDayDiff(row.mirror_date, nowMs);
    if (age == null || age < 0 || age > 2) return null;
    return {
      label: age === 0 ? "Miroir de ce soir" : age === 1 ? "Miroir d'hier soir" : "Miroir d'avant-hier",
      html: row.summary_html,
    };
  }

  // ── Lu à l'ouverture d'un onglet ─────────────────────────
  // Les derniers articles d'un fil. Certains flux ne datent pas les leurs (Le Parisien) :
  // rangés après toute la table, ils n'arriveraient jamais. Ils se lisent à part, et l'on
  // garde ceux collectés depuis le plus ancien des articles datés.
  const LATEST = 200;
  async function latest(table){
    const [dated, undated] = await Promise.all([
      q(table, `order=date_published.desc.nullslast,date_fetched.desc&limit=${LATEST}`),
      q(table, "date_published=is.null&order=date_fetched.desc&limit=100"),
    ]);
    const rows = dated || [], seen = new Set(rows.map((r) => r.id)), last = rows.length < LATEST ? null : rows[rows.length - 1];
    const since = last ? Date.parse(last.date_published || last.date_fetched) : -Infinity;
    return [...rows, ...(undated || []).filter((r) => !seen.has(r.id) && !(Date.parse(r.date_fetched) < since))];
  }

  const T2 = {
    async veille(){ return once("veille_articles", () => q("articles", `fetch_date=gte.${isoDaysAgo(30)}&order=fetch_date.desc&limit=400`)); },
    // Qui publie en ce moment : les sources des derniers jours, pour Recherche.
    async recent_sources(){ return once("recent_sources", () => q("articles", `fetch_date=gte.${isoDaysAgo(7)}&select=source,section,fetch_date&order=fetch_date.desc&limit=1000`)); },
    async claude(){ return once("claude_articles", () => q("articles", "section=eq.claude&order=date_published.desc.nullslast,date_fetched.desc&limit=200")); },
    async wiki_terms(){ return once("wiki_terms", loadWikiTerms); },
    async wiki(){ return once("wiki_concepts", () => q("wiki_concepts", "order=mention_count.desc&limit=200")); },
    async ideas(){ return once("ideas", () => q("business_ideas", "order=created_at.desc&limit=100")); },
    async strava(){ return once("strava", () => q("strava_activities", "order=start_date.desc&limit=300")); },
    async withings(){ return once("withings", () => q("withings_measurements", "order=measure_date.desc&limit=365")); },
    // Le relevé Steam LE PLUS RÉCENT, pas celui du jour : le matin, il n'est pas
    // encore passé. Deux requêtes légères, la date du dernier relevé puis ses lignes.
    // La clé garde le jour : une session ouverte la veille relit le relevé suivant.
    async steam_snapshot(){
      const today = isoToday();
      return once("steam_snapshot_" + today, async () => {
        const head = await q("steam_games_snapshot", "select=snapshot_date&order=snapshot_date.desc&limit=1");
        const latest = head && head[0] && head[0].snapshot_date;
        if (!latest) return [];
        const rows = await q("steam_games_snapshot", `snapshot_date=eq.${latest}&order=playtime_forever_minutes.desc.nullslast&limit=2000`);
        const gv = window.gamesView;
        return (gv && gv.latestSnapshot) ? gv.latestSnapshot(rows).rows : (rows || []);
      });
    },
    // Tout le cumul de l'année, et les 90 jours du graphique. La clé garde le jour,
    // comme celle du relevé : les deux se relisent ensemble.
    async steam_stats(){
      const today = isoToday();
      return once("steam_stats_" + today, () => {
        const gv = window.gamesView;
        const from = (gv && gv.statsWindowStart) ? gv.statsWindowStart(today, 90) : today.slice(0, 4) + "-01-01";
        // La fenêtre des barres, et les jours joués d'avant : la dernière partie d'un jeu n'a pas d'âge.
        return q("gaming_stats_daily", `or=(stat_date.gte.${from},total_playtime_minutes.gt.0)&order=stat_date.desc&limit=1000`);
      });
    },
    async steam_achievements(){ return once("steam_achievements", () => q("steam_achievements", "order=unlocked_at.desc&limit=50")); },
    // Tous les titres, y compris les jeux frères d'une collection : « À venir » en a
    // besoin. La bibliothèque les écarte elle-même (games-view.js, buildLibrary).
    async game_titles(){
      return once("game_titles", () => qAll("game_titles", "select=*&order=id.asc"));
    },
    async game_franchises(){
      return once("game_franchises", () => q("game_franchises", "select=*&limit=2000"));
    },
    async game_progress(){
      return once("game_progress", () => q("game_progress", "select=*&limit=2000"));
    },
    async game_releases(){
      // Les annonces retirées aussi : c'est à elles qu'on reconnaît un jeu retiré
      // (games-view.js, buildUpcoming). Et pas de fenêtre de temps : detected_at est
      // figé à l'insertion, elle ferait disparaître une sortie pas encore traitée.
      return once("game_releases", () => q("game_releases", "select=*&order=detected_at.desc&limit=1000"));
    },
    // Deux requêtes : tout ce qui n'est pas archivé, et un échantillon des archivées,
    // les mieux notées, que les filtres de l'onglet savent montrer. En une seule, les
    // archivées bien notées chasseraient des offres du jour. « Tout sauf archived » et
    // non une liste de statuts : la routine en écrit parfois un inconnu, que
    // transformJobRow ramène à « new ».
    async jobs_all(){
      return once("jobs_all", async () => {
        const [vivantes, archivees] = await Promise.all([
          q("jobs", "select=*&or=(status.neq.archived,status.is.null)&order=score_total.desc.nullslast&limit=1000"),
          q("jobs", "select=*&status=eq.archived&order=score_total.desc.nullslast&limit=300"),
        ]);
        return [...(vivantes || []), ...(archivees || [])];
      });
    },
    // Écart entre ce que le marché exige et ce que porte le CV : une vue SQL
    // (sql/031_market_skill_gap.sql), qui parcourt toutes les paires compétence et offre.
    async market_skill_gap(){ return once("market_skill_gap", () => q("market_skill_gap", "select=*")); },
    // Once Upon a Nerd (pipelines/creator_sync.py). Relevés et posts dépassent
    // vite les 1000 lignes qu'une réponse PostgREST peut porter : pagination.
    async creator_episodes(){ return once("creator_episodes", () => q("creator_episodes", "select=*&order=number.asc&limit=1000")); },
    async creator_posts(){
      return once("creator_posts", () => qAll("creator_posts",
        "select=post_id,episode,network,status,due_at,sent_at,url,error,updated_at&order=due_at.asc,post_id.asc"));
    },
    // Relevés : du plus récent au plus ancien, puis remis dans l'ordre. Passé le
    // plafond de qAll, ce sont les vieux qui manqueraient, pas ceux du jour.
    async creator_readings(){
      const since = new Date(Date.now() - 400 * 86400000).toISOString();
      return once("creator_readings", () => qAll("creator_post_readings",
        "select=post_id,read_at,views,reactions,comments,shares,saves,reach,impressions,follows,avg_watch_s,total_watch_min,engagement_rate" +
        `&read_at=gte.${since}&order=read_at.desc,post_id.desc`, 40, 5).then((rows) => rows.reverse()));
    },
    async creator_audience(){ return once("creator_audience", () => q("creator_audience", "select=*&order=day.desc&limit=1000").then((rows) => (rows || []).reverse())); },
    async creator_live(){
      const since = new Date(Date.now() - 400 * 86400000).toISOString();
      return once("creator_live", () => qAll("creator_public_readings",
        `select=post_id,read_at,views,likes,comments,shares,saves&read_at=gte.${since}&order=read_at.desc,post_id.desc`, 40, 3).then((rows) => rows.reverse()));
    },
    // Idées d'épisodes de l'onglet : titres des 14 derniers jours des flux
    // gaming et anime, et noms des licences suivies (jeux, anime, séries).
    // Requêtes dédiées et légères (quatre colonnes renommées d'une lettre, au
    // plus 3 000 titres par flux), jamais les chargeurs des onglets Veille (200
    // lignes, toutes colonnes) ni ceux de Gaming et de la Médiathèque (synopsis,
    // jaquettes). Appelé APRÈS le montage de l'onglet, hors loadPanel.
    async creator_ideas(){
      return once("creator_ideas", async () => {
        const since = new Date(Date.now() - 14 * 86400000).toISOString();
        const sel = `select=t:title,u:url,s:source,d:date_published&date_published=gte.${since}&order=date_published.desc`;
        const [games, anime, gameNames, mediaNames] = await Promise.all([
          qAll("gaming_articles", sel, 3), qAll("anime_articles", sel, 3),
          q("game_franchises", "select=name&watched=is.true&limit=2000"),
          q("media_franchises", "select=title_english,title_romaji&limit=1000"),
        ]);
        const articles = [...(games || []), ...(anime || [])]
          .map((r) => ({ title: r.t, url: r.u, source: r.s, date_published: r.d }));
        return { articles, licences: [...(gameNames || []), ...(mediaNames || [])], since, at: Date.now() };
      });
    },
    async sport(){ return once("sport_articles", () => latest("sport_articles")); },
    async gaming_news(){ return once("gaming_articles", () => latest("gaming_articles")); },
    // Une sortie connue au mois près est datée du 1er : parmi les articles de la
    // semaine, elle quitterait les 200 derniers dès le 3. Celles du mois en cours
    // se lisent donc à part, à leur source et à leur titre : « [TV] Dan Da Dan
    // Season 3 ». Une œuvre sans date y reste tant que la collecte la revoit.
    async anime(){
      return once("anime_articles", async () => {
        const now = new Date(), month = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-01`;
        const [rows, dated] = await Promise.all([
          q("anime_articles", "order=date_published.desc.nullslast,date_fetched.desc&limit=200"),
          q("anime_articles", `source=in.(AniList,MyAnimeList,TMDB)&title=like.%5B*&or=(date_published.gte.${month},and(date_published.is.null,fetch_date.gte.${isoDaysAgo(7)}))&order=date_published.asc&limit=100`),
        ]);
        const seen = new Set((rows || []).map((r) => r.id));
        return [...(rows || []), ...(dated || []).filter((r) => !seen.has(r.id))];
      });
    },
    async news(){ return once("news_articles", () => latest("news_articles")); },
    async media_franchises(){ return once("media_franchises", () => q("media_franchises", "select=*&order=added_at.desc&limit=500")); },
    async media_entries(){ return once("media_entries", () => q("media_entries", "select=*&order=sort_order.asc&limit=5000")); },
    async media_progress(){ return once("media_progress", () => q("media_progress", "select=*&limit=5000")); },
    // Le vocabulaire japonais des titres d'origine.
    async jp_words(){ return once("jp_words", () => q("jp_words", "select=*&order=sort_order.asc&limit=1000")); },
    async jp_seen(){ return once("jp_seen", () => q("jp_seen", "select=*&limit=1000")); },
    async media_releases(){
      const from = new Date(Date.now() - 30 * 86400000).toISOString();
      return once("media_releases", () => q("media_releases", `detected_at=gte.${from}&order=detected_at.desc&limit=100`));
    },
    // Les bandes-annonces de ce qui n'est pas entièrement sorti, une par vidéo.
    async media_trailers(){ return once("media_trailers", () => q("media_trailers", "select=*&order=detected_at.desc&limit=1000")); },
    // Veille outils : tout le catalogue, page par page. `id` départage les ex aequo
    // pour que les pages ne se chevauchent pas.
    async veille_outils(){ return once("veille_outils", () => qAll("claude_veille", "order=run_date.desc.nullslast,created_at.desc,id.asc")); },
    async claude_ecosystem(){ return once("claude_ecosystem", () => qAll("claude_ecosystem", "order=is_pinned.desc.nullslast,name.asc,id.asc")); },
    async ai_landscape(){ return once("ai_landscape", () => qAll("ai_landscape", "order=is_pinned.desc.nullslast,name.asc,id.asc")); },
    // Les 7 derniers scans, quel que soit leur jour : la routine ne passe pas tous les
    // jours. Seul le quota restant est lu dans `tendances` : la routine l'écrit à la
    // racine ou sous `fetch`, selon le passage.
    async jobs_scans_recent(){
      return once("jobs_scans_recent", () => q("job_scans",
        "select=scan_date,raw_count,processed_count,hot_leads_count,quota_remaining:tendances->quota_remaining,fetch_quota:tendances->fetch->quota_remaining&order=scan_date.desc&limit=7"));
    },
    // Les derniers « Pas pour moi », dont une partie tombe hors de l'échantillon
    // d'archivées chargé par jobs_all : objections du dossier « Préparer avec
    // Claude », doublons d'une offre déjà refusée, et l'archive, où ils se rouvrent.
    async jobs_verdicts(){
      return once("jobs_verdicts", () => q("jobs",
        "select=*&user_verdict=eq.down&order=user_verdict_at.desc.nullslast&limit=100"));
    },
    // Bilan de campagne, chargé à la demande (jamais au montage) : toutes les
    // offres en colonnes minimales et les ouvertures d'annonce (ADR-52).
    // Tri complété par l'id : la pagination de qAll exige un ordre stable.
    async jobs_campaign(){
      return once("jobs_campaign", async () => {
        const [rows, opens] = await Promise.all([
          qAll("jobs", "select=id,title,role_category,first_seen_date,score_total,status,applied_at&order=first_seen_date.asc,id.asc"),
          qAll("usage_events", "event_type=eq.jobs_action&payload->>action=eq.open&select=ts,job:payload->>job_id&order=ts.asc,id.asc", 10),
        ]);
        return { rows, opens };
      });
    },
  };

  // ── Mise en forme, onglet par onglet ─────────────────────

  function transformProfile(rows){
    const kv = {};
    (rows || []).forEach(r => { if (r.key) kv[r.key] = r.value; });
    return kv;
  }

  // ── Jobs ─────────────────────────────────────────────────
  function daysSinceDate(dateStr){
    if (!dateStr) return 0;
    const d = new Date(String(dateStr).slice(0, 10) + "T00:00:00");
    const today = new Date(); today.setHours(0,0,0,0);
    return Math.max(0, Math.round((today - d) / 86400000));
  }

  // La routine écrit jobs.rubric_justif sous une vingtaine de formes : phrases, clés
  // en français ou abrégées (sen, sec, imp), axes { max, just, score }, une seule clé
  // (redflag, reason…). Tout est ramené à [{ axis, text }], deux chaînes à coup sûr :
  // un objet dans un texte ferait tomber l'onglet. Les listes (calibrage, pénalités)
  // sont jointes par « · », les booléens ignorés (« plafond: false » n'est pas un texte).
  function pickAxisText(value){
    if (value == null) return "";
    if (typeof value === "string") return value.trim();
    if (typeof value === "number") return Number.isFinite(value) ? String(value) : "";
    if (typeof value === "boolean") return "";
    if (Array.isArray(value)) return value.map(pickAxisText).filter(Boolean).join(" · ");
    if (typeof value === "object") {
      // Un axe structuré : { score, max, just }, { score, just }, { text, just }…
      const justif = value.just || value.justification || value.text || value.reason || value.note || "";
      const score  = value.score;
      const max    = value.max;
      const hasScore = Number.isFinite(Number(score));
      const hasMax   = Number.isFinite(Number(max));
      const prefix = hasScore && hasMax ? `${score}/${max}` : (hasScore ? String(score) : "");
      if (justif && prefix) return `${prefix} — ${justif}`;
      if (justif)           return String(justif);
      if (prefix)           return prefix;
      // En dernier recours, jamais l'objet lui-même.
      return "";
    }
    return "";
  }
  function transformJobRubric(rubric){
    if (!rubric) return [];

    // Une liste : chaque élément est vérifié avant de passer.
    if (Array.isArray(rubric)) {
      return rubric
        .map((r, i) => {
          if (!r || typeof r !== "object") return null;
          const axis = typeof r.axis === "string" ? r.axis : `Axe ${i + 1}`;
          const text = pickAxisText(r.text != null ? r.text : r);
          return text ? { axis, text } : null;
        })
        .filter(Boolean);
    }

    if (typeof rubric !== "object") return [];

    // Un objet : les axes sous leur nom, leur nom français ou abrégé, et à côté (ou à
    // leur place) le plafond, les pénalités, le veto, la note.
    const first = (...vals) => vals.find(v => v !== undefined && v !== null && v !== "");
    const out = [];
    const push = (axis, value) => { const text = pickAxisText(value); if (text) out.push({ axis, text }); };
    push("Séniorité", first(rubric.seniority, rubric.seniorite, rubric.sen, rubric.s));
    push("Secteur",   first(rubric.sector, rubric.secteur, rubric.sec, rubric.sc));
    push("Impact",    first(rubric.impact, rubric.imp, rubric.i));
    push("Bonus",     first(rubric.bonus, rubric.b, rubric.bonus_details));
    push("Calibrage", first(rubric.calibrage, rubric.calibration));
    const plafond = [rubric.plafond, rubric.cap, rubric.plafond_pilotage_sans_ia]
      .find(v => v !== undefined && v !== null && v !== "" && v !== false);
    if (plafond === true) out.push({ axis: "Plafond", text: "appliqué" });
    else if (typeof plafond === "number" || /^\d+(?:[.,]\d+)?$/.test(String(plafond ?? "").trim())) {
      out.push({ axis: "Plafond", text: "plafonné à " + String(plafond).trim().replace(".", ",") });
    } else push("Plafond", plafond);
    push("Pénalités", first(rubric.penalties, rubric.penalty, rubric.penalites));
    push("Veto", rubric.veto);
    push("Note", first(rubric.note, rubric.status_reason));

    if (out.length) return out;

    // Une seule clé, pour une offre écartée ou peu parlante (redflag, reject, gap…).
    const fallback =
      rubric.verdict && rubric.reason ? { axis: rubric.verdict, text: rubric.reason } :
      rubric.redflag                  ? { axis: "Red flag", text: rubric.redflag } :
      rubric.red_flag                 ? { axis: "Red flag", text: rubric.red_flag } :
      rubric.reject                   ? { axis: "Rejet",    text: rubric.reject } :
      rubric.gap                      ? { axis: "Gap",      text: rubric.gap } :
      rubric.note                     ? { axis: "Note",     text: rubric.note } :
      rubric.reason                   ? { axis: "Raison",   text: rubric.reason } :
      rubric.rationale                ? { axis: "Raison",   text: rubric.rationale } :
      null;

    if (fallback) {
      const text = pickAxisText(fallback.text);
      if (text) return [{ axis: String(fallback.axis), text }];
    }

    return [];
  }

  // Salaire estimé : objet { min, max, target, currency, basis, rationale }
  // en k€, ou null. La routine écrit aussi une simple chaîne depuis l'automne
  // 2026 (« ~100-110k€ », « 36 600 - 88 500€/an », « 65-80k estime »,
  // « NC ») : elle est lue, et son texte d'origine reste visible comme
  // justification. Un montant en euros (120000) est ramené en k€.
  function salaryK(v){
    if (v == null || v === "") return null;
    const n = Number(String(v).replace(",", "."));
    if (!Number.isFinite(n) || n <= 0) return null;
    const k = n >= 1000 ? n / 1000 : n;
    return k >= 10 && k <= 1000 ? Math.round(k * 10) / 10 : null;
  }
  function salaryCurrency(s){
    const t = String(s || "").toLowerCase();
    if (/\$|usd/.test(t)) return "USD";
    if (/£|gbp/.test(t)) return "GBP";
    if (/chf/.test(t)) return "CHF";
    return "EUR";
  }
  function parseSalaryEstimate(src){
    if (src == null) return null;
    let est = null;
    if (typeof src === "string") {
      // \s couvre aussi les espaces insécables (fines comprises) : une seule passe.
      const raw = src.replace(/\s+/g, " ").trim();
      if (!raw) return null;
      // Espaces de milliers d'abord (« 36 600 » → 36600), puis les nombres.
      const compact = raw.replace(/(\d) (?=\d{3}\b)/g, "$1");
      const nums = (compact.match(/\d+(?:[.,]\d+)?/g) || []).map(salaryK).filter(v => v != null).slice(0, 2);
      if (!nums.length) return null;
      const range = nums.length === 2;
      est = {
        min: range ? Math.min(nums[0], nums[1]) : null,
        max: range ? Math.max(nums[0], nums[1]) : null,
        target: range ? null : nums[0],
        currency: salaryCurrency(raw),
        basis: /~|estim|environ|approx/i.test(raw) ? "inferred" : null,
        rationale: raw,
      };
    } else if (typeof src === "object" && !Array.isArray(src)) {
      est = {
        min: salaryK(src.min),
        max: salaryK(src.max),
        target: salaryK(src.target),
        currency: typeof src.currency === "string" && src.currency.trim() ? src.currency.trim().toUpperCase() : "EUR",
        basis: src.basis === "published" ? "published" : (src.basis === "inferred" ? "inferred" : null),
        rationale: typeof src.rationale === "string" ? src.rationale.trim() : "",
      };
      if (est.min != null && est.max != null && est.min > est.max) { const t = est.min; est.min = est.max; est.max = t; }
    }
    if (!est || (est.min == null && est.max == null && est.target == null)) return null;
    return est;
  }

  function transformJobIntel(intel){
    if (!intel || typeof intel !== "object") return null;

    // Salaire estimé : accepte clés FR + EN, objet ou chaîne.
    const salary_estimate = parseSalaryEstimate(intel.salary_estimate ?? intel.estimation_salaire);

    // Compétences attendues : [{ name, on_cv }]. on_cv vaut true (tenue),
    // false (à acquérir) ou null : la routine a cité la compétence sans la
    // comparer au profil (chaînes nues, ou toute la liste en une chaîne).
    let skillsSrc = intel.skills_required ?? intel.skills;
    if (typeof skillsSrc === "string") skillsSrc = skillsSrc.split(/[,;\n•]+/);
    const seenSkill = new Set();
    const skills_required = (Array.isArray(skillsSrc) ? skillsSrc : [])
      .map(s => {
        let name = "";
        let on_cv = null;
        if (typeof s === "string") name = s;
        else if (s && typeof s === "object") {
          name = typeof s.name === "string" ? s.name : (typeof s.label === "string" ? s.label : "");
          on_cv = s.on_cv === true ? true : (s.on_cv === false ? false : null);
        }
        name = name.replace(/\s+/g, " ").trim().slice(0, 80);
        const key = name.toLowerCase();
        if (!name || seenSkill.has(key)) return null;
        seenSkill.add(key);
        return { name, on_cv };
      })
      .filter(Boolean);

    // Rien d'exploitable : null, et la fiche n'en parle pas.
    if (!salary_estimate && !skills_required.length) return null;
    return { salary_estimate, skills_required };
  }

  // Lit à la demande des offres absentes de la première lecture, et les ajoute à
  // window.JOBS_DATA.offers : une compétence annonce toutes les offres qui la
  // demandent, y compris des archivées que l'échantillon ne porte pas. Une relecture
  // de l'onglet les garde.
  const onDemand = new Set();
  async function fetchJobsByIds(ids){
    const loaded = () => new Set(((window.JOBS_DATA && window.JOBS_DATA.offers) || []).map(o => o.id));
    const known = loaded(), missing = (ids || []).filter(id => id && !known.has(id));
    if (!missing.length) return;
    const rows = await q("jobs", `select=*&id=in.(${missing.join(",")})&limit=1000`);
    // Un second toucher, ou une relecture, a pu les apporter entre-temps.
    const here = loaded(), added = (rows || []).map(transformJobRow).filter((o) => !here.has(o.id));
    added.forEach((o) => onDemand.add(o.id));
    window.JOBS_DATA = window.JOBS_DATA || {};
    window.JOBS_DATA.offers = [...(window.JOBS_DATA.offers || []), ...added];
  }

  // Statuts que l'onglet sait afficher. Tout autre (« hot », « snoozed ») redevient
  // une offre à décider.
  const JOB_STATUSES = ["new", "to_apply", "applied", "interview", "rejected", "ghosted", "archived"];
  function normalizeJobStatus(s){
    const v = typeof s === "string" ? s.trim().toLowerCase() : "";
    return JOB_STATUSES.includes(v) ? v : "new";
  }

  function transformJobRow(row){
    return {
      id: row.id,
      title: row.title || "",
      company: row.company || "",
      url: row.url || "",
      // Fraîcheur = entrée dans le radar (first_seen_date) : jamais null, jamais
      // antidatée. posted_date (publication LinkedIn) sert l'affichage secondaire
      // « publiée il y a Xj » et reste null si l'API ne l'a pas fournie (~30% des cas).
      seen_days_ago: daysSinceDate(row.first_seen_date),
      posted_days_ago: row.posted_date ? daysSinceDate(row.posted_date) : null,
      // Valeurs brutes, NULL compris : cockpit/lib/jobs-view.js en fait des mots.
      role_category: row.role_category || null,
      company_stage: row.company_stage || null,
      pitch: typeof row.pitch === "string" ? row.pitch.trim() : "",
      compensation: typeof row.compensation === "string" ? row.compensation.trim() : "",
      score_total: Number(row.score_total) || 0,
      score_seniority: Number(row.score_seniority) || 0,
      score_sector: Number(row.score_sector) || 0,
      score_impact: Number(row.score_impact) || 0,
      score_bonus: Number(row.score_bonus) || 0,
      rubric_justif: transformJobRubric(row.rubric_justif),
      intel: transformJobIntel(row.intel),
      status: normalizeJobStatus(row.status),
      first_seen_date: row.first_seen_date,
      user_notes: row.user_notes || "",
      user_verdict: row.user_verdict || null,
      user_verdict_reason: row.user_verdict_reason || "",
      user_verdict_at: row.user_verdict_at || null,
      closed_at: row.closed_at || null,
      is_remote: typeof row.is_remote === "boolean" ? row.is_remote : null,
      // Suivi de candidature (sql/030). `applied_at` est null quand la date n'est pas
      // connue.
      applied_at: row.applied_at || null,
      last_followup_at: row.last_followup_at || null,
      followup_count: Number(row.followup_count) || 0,
    };
  }

  // Les derniers scans réels, du plus ancien au plus récent, et le dernier à
  // part. Un compteur absent reste null et un zéro reste zéro, sans repli sur le
  // stock entier.
  function transformJobScan(scans){
    const num = (v) => (v == null || v === "" || !Number.isFinite(Number(v))) ? null : Number(v);
    const rows = (Array.isArray(scans) ? scans : [])
      .filter(s => s && /^\d{4}-\d{2}-\d{2}/.test(String(s.scan_date || "")))
      .map(s => ({
        date: String(s.scan_date).slice(0, 10),
        raw: num(s.raw_count),
        retained: num(s.processed_count),
        hot: num(s.hot_leads_count),
        quota: num(s.quota_remaining ?? s.fetch_quota),
      }))
      .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
    return { last: rows[0] || null, recent: rows.slice(0, 7).reverse() };
  }

  // Sources coupées, déclarées et datées. Les activités ne le disent pas :
  // « plus rien depuis huit semaines » se lit aussi bien « il ne s'est pas
  // entraîné ». pipeline_health dit aussi `paused` (ADR-68), une fois sql/040
  // appliquée. Pour reprendre une source : retirer son entrée et rétablir son horaire.
  const FORME_SOURCES_EN_PAUSE = [
    {
      source: "Strava",
      depuis: "2026-06-30",   // l'API Strava est réservée aux abonnés
    },
  ];

  function normalizeSportSource(src){
    if (!src) return "";
    if (src.startsWith("L'Equipe") || src.startsWith("L'Équipe")) return "L'Équipe";
    if (src.startsWith("RMC")) return "RMC Sport";
    return src;
  }

  function normalizeGamingSource(src){
    if (!src) return "";
    if (src.startsWith("L'Equipe") || src.startsWith("L'Équipe")) return "L'Équipe E-sport";
    return src;
  }

  function normalizeAnimeSource(src){
    if (!src) return "";
    if (src.startsWith("AlloCiné")) return "AlloCiné";
    return src;
  }

  function normalizeNewsSource(src){
    if (!src) return "";
    if (src.startsWith("Le Parisien")) return "Le Parisien";
    if (src.startsWith("20 Minutes")) return "20 Minutes";
    if (src.startsWith("Le Monde")) return "Le Monde";
    if (src.startsWith("FranceInfo")) return "FranceInfo";
    if (src.startsWith("RFI")) return "RFI";
    return src;
  }

  // Une ligne par article : source regroupée (toutes les éditions de L'Équipe
  // n'en font qu'une), rubrique. L'heure exacte et le résumé se relisent dans les
  // lignes d'origine, que `cache` garde (cockpit/panel-veille.jsx).
  const FEEDS = {
    updates: { into: "VEILLE_DATA", read: () => T2.veille() },
    claude: { into: "CLAUDE_DATA", read: () => T2.claude() },
    sport: { into: "SPORT_DATA", read: () => T2.sport(), source: normalizeSportSource, rest: "autre" },
    gaming_news: { into: "GAMING_DATA", read: () => T2.gaming_news(), source: normalizeGamingSource, rest: "releases" },
    anime: { into: "ANIME_DATA", read: () => T2.anime(), source: normalizeAnimeSource, rest: "released" },
    news: { into: "NEWS_DATA", read: () => T2.news(), source: normalizeNewsSource, rest: "france" },
  };
  function buildFeed(articles, { source, rest }){
    return (articles || []).map(a => ({
      id: a.id,
      actor: source ? source(a.source) : a.source || "",
      category: a.category || rest || null,
      date_h: Math.max(0, Math.round((Date.now() - new Date(a.date_published || a.date_fetched || Date.now()).getTime()) / 3600000)),
      title: a.title || "",
      url: a.url,
    }));
  }

  // Stacks & limites : ce que chaque service permet et ce qui en est mesuré.
  // Une mesure absente ne donne aucun quota, jamais un zéro : une lecture ratée n'est
  // pas une base saine et vide.
  function buildStacks({ dbStats, profileRows, gemUsage }){
    // Relevés notés à la main (user_profile, clés stacks.*) : ce que la console
    // Google AI Studio montre et que son API n'expose pas.
    const kv = transformProfile(profileRows), noted = (k) => kv["stacks.gemini_" + k] || null;
    const size = dbStats ? Number(dbStats.db_size_bytes) : 0;
    const peak = Number(noted("peak_rpm")), peakLimit = Number(noted("peak_rpm_limit")), perMinute = peak > 0 && peakLimit > 0;
    const calls = gemUsage && gemUsage.today_calls != null ? Number(gemUsage.today_calls) || 0 : null;
    return {
      services: [
        {
          id: "supabase", console_url: "https://supabase.com/dashboard/project/mrmgptqpflzyavdfqwwv",
          // En mégaoctets, sur les 500 de l'offre gratuite.
          quotas: size > 0 ? [{ type: "storage", used: +(size / 1048576).toFixed(1), limit: 500, warn_above: 0.75, critical_above: 0.9 }] : [],
        },
        {
          id: "gemini", console_url: "https://aistudio.google.com/app/apikey",
          quotas: [
            // Appels comptés par nos pipelines. Google ne publie plus le plafond
            // gratuit : 1 000 par jour est le dernier connu pour Flash-Lite
            // (ADR-03), le vrai se lit dans AI Studio.
            calls != null && { type: "daily", used: calls, limit: 1000, warn_above: 0.7, critical_above: 0.9 },
            perMinute && { type: "rate", used: peak, limit: peakLimit, warn_above: 0.7, critical_above: 0.9 },
          ].filter(Boolean),
          manual_rate_limit: perMinute
            ? { hit: noted("rate_limit_hit") === "true", observed_at: noted("observed_at"), model_limited: noted("model_limited"), peak_rpm: peak, peak_rpm_limit: peakLimit }
            : null,
        },
        { id: "github", console_url: "https://github.com/settings/billing/summary", quotas: [] },
      ],
      _raw: { dbStats, gemUsage },
    };
  }

  // ── Historique : les jours épinglés, sur l'appareil ──────
  const PINNED_HIST_KEY = "cockpit:history:pinned";
  function readPinnedHistoryDays() {
    try {
      const raw = localStorage.getItem(PINNED_HIST_KEY);
      return new Set(raw ? JSON.parse(raw) : []);
    } catch { return new Set(); }
  }
  function togglePinnedHistoryDay(iso) {
    const s = readPinnedHistoryDays();
    if (s.has(iso)) s.delete(iso); else s.add(iso);
    try { localStorage.setItem(PINNED_HIST_KEY, JSON.stringify(Array.from(s))); } catch {}
    return s.has(iso);
  }
  window.cockpitHistoryPins = { read: readPinnedHistoryDays, toggle: togglePinnedHistoryDay };

  // Lit les tables d'un onglet, remplit sa globale et rend les lignes d'origine.
  // La table principale en échec rejette : l'application montre l'écran d'erreur
  // et les données déjà affichées ne bougent pas. Une table secondaire passe par
  // soft() : l'onglet s'affiche sans elle, et la coque dit ce qui manque.
  const fed = {};
  async function readPanel(id, lost){
    const soft = (what, read, fallback = []) => read.catch((e) => {
      console.warn("[" + id + "] " + what, e && e.message);
      lost.push(what);
      return fallback;
    });
    if (FEEDS[id]) {
      const articles = await FEEDS[id].read();
      // Les mêmes lignes dans la même heure : le même fil, dont l'onglet a déjà fait le tri.
      const hour = Math.floor(Date.now() / 3600000), was = fed[id];
      if (!was || was.articles !== articles || was.hour !== hour) window[FEEDS[id].into].feed = buildFeed(articles, FEEDS[id]);
      fed[id] = { articles, hour };
      return { articles };
    }
    switch (id) {
      case "wiki": {
        const concepts = await T2.wiki();
        Object.assign(window.WIKI_DATA, { _raw: concepts || [], entries: buildWikiEntries(concepts) });
        return { concepts };
      }
      case "signals": {
        // Lus au démarrage, relus s'ils avaient échoué ; le wiki ajoute la
        // catégorie, la date de première apparition et la définition.
        const [sigRows, wikiRows] = await Promise.all([
          once("signals", loadSignals),
          soft("les définitions des termes", T2.wiki_terms()),
        ]);
        hydrateSignalsData(sigRows, wikiRows);
        return { signals: sigRows, wiki: wikiRows };
      }
      case "radar": {
        // Lu au démarrage, relu s'il avait échoué. La forme est refaite à
        // l'ouverture : l'écart sur 30 jours se compte depuis aujourd'hui.
        const axes = await once("radar", loadRadar);
        window.__COCKPIT_RAW = { ...window.__COCKPIT_RAW, radarRows: axes };
        window.APPRENTISSAGE_DATA.radar = buildRadar(axes);
        return { axes };
      }
      case "ideas": {
        const [ideas, sigRows, wikiRows] = await Promise.all([
          T2.ideas(),
          // Ses pistes viennent des signaux. Jamais bloquant pour le Carnet.
          soft("les signaux de la veille", once("signals", loadSignals), null),
          T2.wiki_terms().catch(() => []),   // sans lui, un terme nouveau manque aux pistes : l'onglet Signaux le dit
        ]);
        if (sigRows) hydrateSignalsData(sigRows, wikiRows);
        // Toujours remplacer, même par une liste vide : c'est l'état réel de la
        // base. Seules les étapes (le cadre du Carnet) restent.
        Object.assign(window.IDEAS_DATA, buildIdeasFromDB(ideas), { _raw: Array.isArray(ideas) ? ideas : [] });
        return { ideas, signals: sigRows, wiki: wikiRows };
      }
      case "veille-outils": {
        const [veille, ecosystem, panorama] = await Promise.all([
          soft("les nouveautés", T2.veille_outils(), null),
          soft("les intégrations de Claude", T2.claude_ecosystem(), null),
          soft("les outils d'IA", T2.ai_landscape(), null),
        ]);
        if (lost.length === 3) throw new Error("veille-outils : aucune des trois tables n'a pu être lue");
        window.VEILLE_OUTILS_DATA = Object.assign(window.VEILLE_OUTILS_DATA || {},
          buildVeilleOutils(veille, ecosystem, panorama),
          { failed: { veille: !veille, ecosystem: !ecosystem, panorama: !panorama } });
        return { veille, ecosystem, panorama };
      }
      case "profile": {
        const [profile, history, commitments] = await Promise.all([
          loadProfile(true),
          soft("l'historique du profil", once("user_profile_history", () => q("user_profile_history", "order=changed_at.desc&limit=60"))),
          soft("les engagements", once("user_profile_commitments", () => q("commitments", "archived_at=is.null&order=last_movement_at.asc"))),
        ]);
        Object.assign(window.PROFILE_DATA, { _history: history || [], _commitments: commitments || [] });
        return { profile, history, commitments };
      }
      case "perf": {
        const [activities, withings] = await Promise.all([T2.strava(), soft("les pesées", T2.withings())]);
        Object.assign(window.FORME_DATA, { _raw: activities || [], _withings: withings || [], _sources_paused: FORME_SOURCES_EN_PAUSE });
        return { activities, withings };
      }
      case "gaming": {
        const [snapshot, stats, achievements, titles, franchises, progress, releases] = await Promise.all([
          soft("tes jeux Steam", T2.steam_snapshot()),
          soft("tes parties Steam", T2.steam_stats()),
          soft("tes succès Steam", T2.steam_achievements()),
          soft("la bibliothèque", T2.game_titles()),
          soft("les licences suivies", T2.game_franchises()),
          soft("ta progression", T2.game_progress()),
          soft("les sorties", T2.game_releases()),
        ]);
        if (lost.length === 7) throw new Error("jeux injoignables");
        // Sans relevé Steam (jeux sur console seulement), le suivi s'affiche quand même.
        const owned = snapshot || [], minutes = (g) => Number(g.playtime_forever_minutes) || 0;
        Object.assign(window.GAMING_PERSO_DATA, {
          games: { titles, franchises, progress, releases },
          _raw: { snapshot, stats, achievements },
          // Jour du relevé affiché : le plus récent, pas forcément celui du jour.
          snapshot_date: (owned[0] && owned[0].snapshot_date) || null,
          totals: {
            games_owned: owned.length,
            games_played: owned.filter((g) => minutes(g) > 0).length,
            hours_total: Math.round(owned.reduce((n, g) => n + minutes(g), 0) / 60),
          },
        });
        return { snapshot, stats, achievements, titles, franchises, progress, releases };
      }
      case "stacks": {
        const [profileRows, dbStats, gemUsage] = await Promise.all([
          soft("ton profil", loadProfile(), null),
          // Des quotas d'il y a une heure rassureraient à tort : relus à chaque passage.
          soft("les mesures de la base", window.sb.rpc("get_stack_stats"), null),
          soft("l'usage de Gemini", window.sb.rpc("get_gemini_usage_stats", { p_days: 30 }), null),
        ]);
        Object.assign(window.STACKS_DATA, buildStacks({ dbStats, gemUsage, profileRows }));
        return { dbStats, gemUsage, profileRows };
      }
      case "history": {
        // Soixante jours d'articles et de synthèses.
        // Les signaux sont rangés au lundi de leur semaine, qui peut précéder.
        const from = isoDaysAgo(60);
        const [arts60, briefs, signalsAll] = await Promise.all([
          once("history_articles", () => q("articles", `fetch_date=gte.${from}&select=id,title,fetch_date,section,source,url&order=fetch_date.desc,id.asc&limit=1000`)),
          soft("les synthèses", once("history_briefs", () => q("daily_briefs", `date=gte.${from}&select=date,brief_html,article_count&order=date.desc&limit=60`))),
          soft("les signaux", once("history_signals", () => q("signal_tracking", `week_start=gte.${mondayIso(from)}&select=term,week_start,mention_count,trend&order=week_start.desc&limit=500`))),
        ]);
        window.HISTORY_DATA._raw = { arts60, briefs, signalsAll };
        return { articles: arts60, briefs, signalsAll };
      }
      case "jobs": {
        const [, scans, skillGap, verdicts, profile] = await Promise.all([
          T2.jobs_all(),
          soft("les derniers scans", T2.jobs_scans_recent()),
          soft("les compétences demandées", T2.market_skill_gap()),
          soft("tes décisions passées", T2.jobs_verdicts()),
          soft("ton profil", loadProfile(true), null),
        ]);
        // Une offre tranchée pendant ces lectures a fait oublier la première : elle est
        // refaite, sinon l'offre reviendrait à l'écran.
        const jobs = await T2.jobs_all(), listed = new Set(jobs.map((r) => r.id));
        const rows = [...jobs, ...(Array.isArray(verdicts) ? verdicts : []).filter((r) => !listed.has(r.id))];
        const read = new Set(rows.map((r) => r.id)), before = (window.JOBS_DATA || {}).offers || [];
        // Toujours posé, même vide : une table réellement vide a son propre
        // état à l'écran (« le radar n'a encore rien ramené »).
        window.JOBS_DATA = {
          offers: [...rows.map(transformJobRow), ...before.filter((o) => onDemand.has(o.id) && !read.has(o.id))],
          scan: transformJobScan(scans),
          skillGap: Array.isArray(skillGap) ? skillGap : [],
          verdicts: (Array.isArray(verdicts) ? verdicts : [])
            .filter(v => v && v.id != null)
            .map(v => ({
              id: v.id,
              title: v.title || "",
              company: v.company || "",
              role_category: v.role_category || null,
              user_verdict: "down",
              user_verdict_reason: v.user_verdict_reason || "",
              user_verdict_at: v.user_verdict_at || null,
            })),
        };
        return { jobs, scans, skillGap, verdicts, profile };
      }
      case "mediatheque": {
        const [franchises, entries, progress, releases, trailers, jpWords, jpSeen] = await Promise.all([
          T2.media_franchises(),
          T2.media_entries(),
          T2.media_progress(),
          soft("les nouvelles", T2.media_releases()),
          soft("les bandes-annonces", T2.media_trailers()),
          soft("les mots de japonais", T2.jp_words()),
          soft("les mots déjà vus", T2.jp_seen()),
          soft("ton profil", loadProfile(), null),
        ]);
        Object.assign(window.MEDIATHEQUE_DATA, { franchises, entries, progress, releases, trailers, jpWords, jpSeen });
        return { franchises, entries, progress, releases, trailers, jpWords, jpSeen };
      }
      case "creator": {
        const [episodes, posts, readings, live, audience] = await Promise.all([
          T2.creator_episodes(), T2.creator_posts(), T2.creator_readings(),
          soft("les compteurs publics", T2.creator_live()), soft("les abonnés", T2.creator_audience()),
        ]);
        // Les idées d'épisodes sont lues par l'onglet, après son affichage (T2.creator_ideas).
        Object.assign(window.CREATOR_DATA, { episodes, posts, readings, live, audience });
        return { episodes, posts, readings, live, audience };
      }
      default:
        return {};   // tout est déjà là (Brief, Top, Recherche)
    }
  }
  // Rend l'édition des tables de l'onglet, un numéro qui avance quand l'une d'elles
  // a changé : un onglet déjà affiché n'est redessiné que dans ce cas (cockpit/app.jsx).
  const lastRead = {}, editions = {}, editionOf = (id) => editions[id] || 0;
  async function loadPanel(id){
    const lost = [], rows = Object.assign(await readPanel(id, lost), { lost }), before = lastRead[id];
    lastRead[id] = rows;
    if (!before || Object.keys(rows).some(k => rows[k] !== before[k] && JSON.stringify(rows[k]) !== JSON.stringify(before[k]))) editions[id] = editionOf(id) + 1;
    return editionOf(id);
  }
  // Ce que la dernière lecture de l'onglet n'a pas pu lire, en toutes lettres.
  const unread = (id) => (lastRead[id] || {}).lost || [];

  // Les onglets qui ont un cas dans loadPanel : l'application attend leurs
  // tables avant de les afficher (cockpit/app.jsx).
  const TIER2_PANELS = new Set([
    "updates", "claude", "wiki", "radar", "ideas",
    "profile", "perf", "gaming", "stacks", "history", "jobs",
    "sport", "gaming_news", "anime", "news", "signals",
    "veille-outils", "mediatheque", "creator",
  ]);

  // Le démarrage a déjà lu le profil, le radar et les signaux : les onglets qui
  // s'en servent les trouvent sans attendre leur propre chargement.
  function hydrateGlobalsFromTier1(){
    const raw = window.__COCKPIT_RAW || {};
    window.APPRENTISSAGE_DATA.radar = buildRadar(raw.radarRows);
    storeProfile(raw.profileRows || []);
    if (raw.signals && raw.signals.length) hydrateSignalsData(raw.signals, raw.wikiTerms);
  }

  function invalidateCache(prefix){
    if (!prefix) { Object.keys(cache).forEach(k => delete cache[k]); return; }
    Object.keys(cache).filter(k => k.startsWith(prefix)).forEach(k => delete cache[k]);
  }

  window.cockpitDataLoader = {
    // Lectures
    bootTier1, assembleTier1, hydrateGlobalsFromTier1, loadPanel, unread, editionOf, TIER2_PANELS, T2, cache, invalidateCache,
    loadProfile, fetchJobsByIds, signalSourceTitles,
    // Écriture
    saveProfileField,
    // Brief et poste de pilotage
    loadArticlesToday, loadDailyBrief, loadDailyPicks, loadSignals,
    buildMacro, buildSelection, buildStats, buildTop, buildBriefTop, extractBriefPoints, isBriefError,
    loadPilotChannel, loadPilotJobs, loadPilotMedia, loadPilotReleases, loadPilotMirror,
    buildPilotChannel, buildPilotTonight, buildPilotAgenda, buildPilotMirror,
    pilotDayPrecise, untilEveningTurns,
    // Formes des onglets
    buildRadar, buildStacks, buildSignalsFromDB, signalWeekAxis, signalSourceView,
    buildIdeasFromDB, ideaFromRow, buildVeilleOutils, veilleFreshness, transformProfile,
    // Dates et textes
    isoWeek, localDayIso, localDayDiff, stripHtml,
  };
})();
