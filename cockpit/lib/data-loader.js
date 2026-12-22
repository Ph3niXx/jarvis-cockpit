// cockpit/lib/data-loader.js
// Replaces cockpit/data-*.js fake corpora with real Supabase data.
// Keeps the exact object SHAPES the React panels consume.
//
// Strategy: two tiers.
//   Tier 1 (blocking, before React mounts): Home needs — articles today,
//     daily_briefs, skill_radar, signal_tracking, user_profile.
//   Tier 2 (lazy, triggered on panel navigation): the rest.
//
// All loaders are memoised — each corpus is only fetched once per session.
(function(){
  const SB = () => window.SUPABASE_URL;
  const q = (t, s) => window.sb.query(t, s);
  // Toutes les lignes, 1000 par page (plafond d'une réponse PostgREST).
  async function qAll(t, s, maxPages = 40){
    const out = [];
    for (let page = 0; page < maxPages; page++) {
      const rows = (await q(t, `${s}&limit=1000&offset=${page * 1000}`)) || [];
      out.push(...rows);
      if (rows.length < 1000) return out;
    }
    // Plafond atteint : les lignes suivantes manquent. Le dire plutôt que de
    // tronquer en silence (les tris étant croissants, ce sont les plus récentes).
    console.warn(`[qAll] ${t} : plafond de ${maxPages} pages atteint, lignes au-delà ignorées`);
    return out;
  }

  const cache = {};
  function once(key, loader){
    if (!(key in cache)) cache[key] = loader();
    return cache[key];
  }

  // ── Helpers ──────────────────────────────────────────────
  function isoToday(){ return new Date().toISOString().split("T")[0]; }
  function isoWeek(d){
    const date = new Date(d.valueOf());
    date.setHours(0,0,0,0);
    date.setDate(date.getDate() + 3 - ((date.getDay() + 6) % 7));
    const wk1 = new Date(date.getFullYear(), 0, 4);
    return Math.round(((date - wk1) / 86400000 - 3 + ((wk1.getDay() + 6) % 7)) / 7) + 1;
  }
  function dayOfYear(d){
    const start = new Date(d.getFullYear(), 0, 0);
    return Math.floor((d - start) / 86400000);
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
  // « lundi 17 août » (avec { weekday: "long" }) ou « 17 août ».
  function frDay(value, opts){
    const t = utcDayStart(value);
    if (t == null) return null;
    return new Date(t).toLocaleDateString("fr-FR",
      Object.assign({ day: "numeric", month: "long", timeZone: "UTC" }, opts || {}));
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
  function relTime(iso){
    if (!iso) return "";
    const diff = Date.now() - new Date(iso).getTime();
    const h = Math.round(diff / 3600000);
    if (h < 1) return "à l'instant";
    if (h < 24) return "il y a " + h + "h";
    const d = Math.round(h / 24);
    if (d < 7) return "il y a " + d + "j";
    return "il y a " + Math.round(d / 7) + "sem";
  }
  function stripHtml(s){
    if (!s) return "";
    // DOMParser et non un <div> détaché : un div créé par document.createElement
    // appartient au document vivant, son <img onerror> se charge et s'exécute
    // même sans être inséré. Les summaries viennent de flux RSS tiers.
    const d = new DOMParser().parseFromString(String(s), "text/html");
    return (d.body.textContent || "").replace(/\s+/g, " ").trim();
  }
  function getReadMap(){
    try { return JSON.parse(localStorage.getItem("read-articles") || "{}"); } catch { return {}; }
  }
  // ── Jours civils LOCAUX ──────────────────────────────────
  // Les libellés humains (« hier », « d'hier ») et la série de lecture se
  // comptent dans le jour de l'utilisateur. En UTC, une lecture faite à 00:30
  // heure de Paris tombait la veille et la série du jour restait à 0.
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
    return new Date(t).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });
  }
  // « aujourd'hui à 18:04 », « hier à 19:38 », « lundi 23 novembre à 17:32 ».
  function frWhen(value, nowMs){
    const t = typeof value === "number" ? value : Date.parse(value);
    if (!Number.isFinite(t)) return null;
    const diff = localDayDiff(localDayIso(t), nowMs);
    if (diff === 0) return "aujourd'hui à " + frTime(t);
    if (diff === 1) return "hier à " + frTime(t);
    return new Date(t).toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long" })
      + " à " + frTime(t);
  }
  function computeStreak(nowMs){
    const rm = getReadMap();
    const days = new Set();
    Object.values(rm).forEach(v => {
      const t = typeof v === "number" ? v : (v && v.ts ? v.ts : null);
      if (!t) return;
      days.add(localDayIso(t));
    });
    if (!days.size) return 0;
    const now = nowMs == null ? new Date() : new Date(nowMs);
    let streak = 0;
    for (let i = 0; i < 400; i++){
      // Constructeur (année, mois, jour - i) : un passage à l'heure d'été ne
      // fait pas 24 h, l'arithmétique en millisecondes sauterait un jour.
      const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i);
      if (days.has(localDayIso(d.getTime()))) streak++;
      else if (i > 0) break;
    }
    return streak;
  }

  // ── Tier 1 loaders ───────────────────────────────────────
  // Les données du jour arrivent l'après-midi : le cron de 06:00 UTC démarre
  // avec 7 à 9 h de retard (articles écrits entre 14 h et 17 h UTC en
  // novembre 2026). Filtrer sur le jour UTC laissait le Brief vide toute la
  // matinée, puis l'état « Tu as fait le tour » s'affichait sur du vide. On
  // sert la DERNIÈRE journée disponible, et l'écran dit de quand elle date.
  function isoDaysAgo(n, nowMs){
    const base = nowMs == null ? Date.now() : nowMs;
    return new Date(base - n * 86400000).toISOString().slice(0, 10);
  }
  async function loadArticlesToday(){
    const today = isoToday();
    const rows = (await q("articles", `fetch_date=eq.${today}&order=date_fetched.desc&limit=100`)) || [];
    if (rows.length) return rows;
    // Rien encore aujourd'hui : la dernière journée connue (14 jours au plus).
    const prev = (await q("articles",
      `fetch_date=lt.${today}&fetch_date=gte.${isoDaysAgo(14)}&order=fetch_date.desc,date_fetched.desc&limit=100`)) || [];
    return prev.length ? prev.filter(a => a.fetch_date === prev[0].fetch_date) : [];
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
  // Un brief raté est enregistré tel quel par main.py (« <p>Erreur de
  // génération : 503 UNAVAILABLE ...</p> », 17 briefs sur 91 en 90 jours) :
  // il n'est jamais une synthèse.
  function isBriefError(html){
    const text = String(html || "").replace(/<[^>]*>/g, " ").trim();
    return !text || /^erreur de g[ée]n[ée]ration/i.test(text);
  }
  async function loadDailyBrief(){
    // daily_briefs columns: date, brief_html, article_count, created_at
    // On remonte la dernière ligne VALIDE, avec les dates des ratés plus récents
    // (failed_dates) pour que le hero puisse dire « le brief du 19 a échoué ».
    const rows = (await q("daily_briefs", "order=date.desc&limit=5")) || [];
    if (!rows.length) return null;
    const failed = [];
    for (const r of rows) {
      if (!isBriefError(r.brief_html)) return failed.length ? Object.assign({}, r, { failed_dates: failed }) : r;
      failed.push(r.date);
    }
    // Cinq ratés d'affilée : rien à montrer, mais on sait pourquoi.
    return Object.assign({}, rows[0], { brief_html: "", failed_dates: failed, all_failed: true });
  }
  // Les 8 dernières semaines, et non plus un top 60 toutes semaines confondues :
  // celui-ci servait des termes d'avril sous « Ce qui émerge », et les vrais
  // signaux faibles (1 à 3 mentions) n'y entraient jamais. Les colonnes
  // history, delta, category et context n'existent pas dans signal_tracking :
  // l'historique se reconstruit à partir des lignes hebdomadaires du terme.
  async function loadSignals(){
    const from = new Date(utcDayStart(mondayIso(null)) - 49 * 86400000).toISOString().slice(0, 10);
    return q("signal_tracking",
      `select=term,week_start,mention_count,trend,sources&week_start=gte.${from}&order=week_start.desc,mention_count.desc&limit=500`);
  }
  async function loadRadar(){
    return q("skill_radar", "order=axis");
  }
  async function loadUserProfile(){
    return q("user_profile", "order=key");
  }

  // Articles for the past N days — used by Brief stats + Week panel
  async function loadRecentArticles(days){
    const d = new Date(); d.setDate(d.getDate() - (days || 7));
    const from = d.toISOString().split("T")[0];
    return q("articles", `fetch_date=gte.${from}&order=fetch_date.desc&limit=400`);
  }

  // ── Shape builders ───────────────────────────────────────
  function buildDateShape(){
    const now = new Date();
    const long = now.toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
    return {
      long: long.charAt(0).toUpperCase() + long.slice(1),
      iso: isoToday(),
      week: "S" + String(isoWeek(now)).padStart(2, "0"),
      day_of_year: "J+" + dayOfYear(now),
    };
  }

  // Lignes de la semaine la plus récente présente dans signal_tracking. Sans
  // week_start (corpus de démonstration), toutes les lignes.
  function latestWeekRows(rows){
    const list = (rows || []).filter(r => r && r.term);
    const iso = list.map(r => r.week_start).filter(Boolean).sort().pop();
    return iso ? list.filter(r => r.week_start === iso) : list;
  }
  function countWords(text){
    return String(text || "").trim().split(/\s+/).filter(Boolean).length;
  }
  // « du jour », « d'hier », « du lundi 23 novembre » : le jour d'un contenu
  // par rapport au jour LOCAL du lecteur. null sans date.
  function dayPhrase(iso, nowMs){
    const age = localDayDiff(iso, nowMs);
    if (age == null) return null;
    if (age <= 0) return "du jour";
    if (age === 1) return "d'hier";
    return "du " + frDay(iso, { weekday: "long" });
  }

  function buildStats(articles, signals, brief, nowMs){
    const rm = getReadMap();
    const list = articles || [];
    const unread = list.filter(a => !rm[a.id]).length;
    // Compteur de la semaine la plus récente : sur 8 semaines chargées, les
    // lignes brutes compteraient un même terme plusieurs fois.
    const rising = latestWeekRows(signals).filter(s => s.trend === "rising" || s.trend === "new").length;
    const articlesDate = (list[0] && list[0].fetch_date) || null;
    const when = dayPhrase(articlesDate, nowMs);
    // Plus de « Prochain brief : demain 06:00 » : le cron part avec 7 à 9 h de
    // retard, la promesse était fausse tous les jours. On dit quand le dernier
    // brief valide est réellement arrivé.
    const valid = brief && !brief.all_failed ? brief : null;
    return {
      articles_today: list.length,
      articles_date: articlesDate,
      articles_label: when ? "articles " + when + " non lus" : "articles non lus",
      signals_rising: rising,
      unread,
      unread_total: unread,
      streak: computeStreak(nowMs),
      brief_label: "Dernier brief reçu",
      brief_received: valid
        ? (frWhen(valid.created_at, nowMs) || frDay(valid.date, { weekday: "long" }) || "date inconnue")
        : "aucun",
    };
  }

  // Liste « Ce qui change pour toi aujourd'hui » du brief (bloc user-list écrit
  // par main.py) : une puce par élément, chapeau en gras, en Markdown (**…**)
  // ou en <strong>. Le Brief la rend en TEXTE : aucune balise du brief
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
      if (lead || text) out.push({ lead, text });
    }
    return out;
  }

  // `brief` est la LIGNE daily_briefs (loadDailyBrief), pas seulement son HTML :
  // elle porte `date`, sans quoi le brief du 17 s'affiche le 21 sans le dire,
  // et `failed_dates`, les ratés plus récents qu'on a écartés.
  //
  // Le titre n'est plus celui du dernier article inséré (aucun brief ne porte
  // de h1/h2 : c'était un article de la section énergie un jour sur deux) mais
  // la date du brief ; le paragraphe de synthèse est rendu entier (858
  // caractères en moyenne, coupés à 420 jusqu'ici), suivi de sa liste.
  function buildMacro(articles, brief, nowMs){
    const list = articles || [];
    const failedDates = (brief && brief.failed_dates) || [];
    const failedNote = failedDates.length
      ? "le brief du " + frDay(failedDates[0], { weekday: "long" }) + " a échoué"
      : null;
    const valid = brief && !brief.all_failed && !isBriefError(brief.brief_html) ? brief : null;
    const briefDate = (valid && valid.date) || null;
    const stale = briefDate ? localDayDiff(briefDate, nowMs) : null;
    // Un brief du jour ne se date pas dans le chapeau : la page porte la date.
    const dateline = stale == null || stale <= 0 ? null
      : stale === 1 ? "Brief d'hier"
      : "Brief du " + frDay(briefDate, { weekday: "long" });
    const base = {
      brief_date: briefDate, stale_days: stale, dateline,
      failed_dates: failedDates, failed_note: failedNote,
      points: [], points_title: null,
    };
    if (!valid) {
      const allFailed = !!(brief && brief.all_failed);
      return Object.assign(base, {
        kicker: allFailed ? "Synthèse en échec" : "Synthèse du jour",
        title: allFailed ? "Synthèse indisponible" : "Pas encore de synthèse",
        body: allFailed
          ? "Les dernières générations ont échoué (service saturé). Les articles restent consultables dans la Veille IA."
          : list.length
            ? "Les articles sont arrivés, pas encore leur synthèse. Ils restent consultables dans la Veille IA."
            : "La veille du jour arrive en général dans l'après-midi. Les jours précédents restent dans la Veille IA.",
        reading_time: null,  // rien à lire : pas de durée affichée
        articles_summarized: list.length,
      });
    }
    const html = valid.brief_html || "";
    const heading = html.match(/<(h1|h2)\b[^>]*>([\s\S]*?)<\/\1>/i);
    const dayTitle = frDay(briefDate, { weekday: "long" });
    const title = (heading && stripHtml(heading[2]))
      || (dayTitle ? dayTitle.charAt(0).toUpperCase() + dayTitle.slice(1) : "Brief du jour");
    const para = html.match(/<p[^>]*class="[^"]*macro-text[^"]*"[^>]*>([\s\S]*?)<\/p>/i)
      || html.match(/<p\b[^>]*>([\s\S]*?)<\/p>/i);
    let body = para ? stripHtml(para[1]) : "";
    if (!body) {
      // Brief sans paragraphe : son texte, coupé à un mot entier.
      const all = stripHtml(html.replace(/<ul[\s\S]*?<\/ul>/gi, " "));
      body = all.length > 600 ? all.slice(0, 600).replace(/\s+\S*$/, "") + "…" : all;
    }
    body = body.replace(/\*\*/g, "");
    const points = extractBriefPoints(html);
    const own = html.match(/<div[^>]*class="[^"]*user-title[^"]*"[^>]*>([\s\S]*?)<\/div>/i);
    // « aujourd'hui » n'est vrai que le jour du brief.
    const pointsTitle = stale === 0
      ? ((own && stripHtml(own[1])) || "Ce qui change pour toi aujourd'hui")
      : "Ce qui change pour toi";
    // Temps de lecture sur le texte réellement affiché (230 mots par minute),
    // et non plus « 1,5 min par article ».
    const words = countWords(body) + points.reduce((n, p) => n + countWords((p.lead || "") + " " + p.text), 0);
    const count = Number(valid.article_count);
    return Object.assign(base, {
      kicker: dateline || "Synthèse du jour",
      title,
      body,
      points,
      points_title: points.length ? pointsTitle : null,
      reading_time: Math.max(1, Math.round(words / 230)) + " min",
      // Le compte annoncé par le brief lui-même (67 le 2026-11-24), pas celui
      // des 100 articles au plus que le Brief charge.
      articles_summarized: Number.isFinite(count) && count > 0 ? count : list.length,
    });
  }

  // De quand date la sélection affichée. Elle arrive l'après-midi : le matin,
  // c'est celle d'hier, et l'écran le dit au lieu de rester vide.
  function buildSelection(picks, nowMs){
    const valid = (picks || []).filter(p => p && p.articles && p.articles.id);
    if (!valid.length) {
      return { picked: false, date: null, age: null, count: 0, created_at: null,
               label: "Pas de sélection récente", note: "voici les derniers articles arrivés" };
    }
    const date = valid[0].pick_date || null;
    const age = localDayDiff(date, nowMs);
    const hour = new Date(nowMs == null ? Date.now() : nowMs).getHours();
    const label = age == null ? "Dernière sélection"
      : age <= 0 ? "Sélection du jour"
      : age === 1 ? "Sélection d'hier"
      : "Sélection du " + frDay(date, { weekday: "long" });
    // Pas d'heure promise : la sélection est écrite entre 14 h et 19 h UTC
    // selon le retard du cron. Après 18 h, on constate au lieu d'annoncer.
    const note = age == null || age <= 0 ? null
      : hour < 18 ? "la nouvelle arrive dans la journée"
      : "celle du jour n'est pas encore arrivée";
    return { picked: true, date, age, count: valid.length, created_at: valid[0].created_at || null, label, note };
  }

  function buildTop(articles, picks){
    const rm = getReadMap();

    const shape = (a, i, extra) => ({
      rank: i + 1,
      source: a.source || "—",
      section: (a.section || "").toUpperCase(),
      date: relTime(a.date_published),
      title: a.title || "",
      summary: stripHtml(a.summary || "").slice(0, 280),
      tags: (a.tags || []).slice(0, 3).map(t => "#" + String(t).replace(/^#/, "")),
      related: [],
      unread: !rm[a.id],
      fetch_iso: a.date_fetched || (a.fetch_date ? a.fetch_date + "T06:00:00Z" : null),
      _id: a.id,
      _url: a.url,
      ...extra,
    });

    // Chemin nominal : la dernière sélection raisonnée, avec son « pourquoi toi ».
    const valid = (picks || []).filter(p => p && p.articles && p.articles.id);
    if (valid.length) {
      return valid.map((p, i) => shape(p.articles, i, {
        why: p.why || null,
        confidence: p.confidence || null,
        picked: true,
        pick_date: p.pick_date || null,
      }));
    }

    // Repli : aucune sélection sur les deux derniers jours. On garde les trois
    // derniers articles arrivés, SANS score (l'ancien « Score de pertinence »
    // valait 94 - i * 6) : `picked: false` permet à l'UI de dire qu'il n'y a
    // pas de sélection. Le report « 3 jours » qui passait par ici est retiré :
    // il ne reportait rien (la carte revenait au rechargement, l'article
    // reporté ne remontait jamais).
    return (articles || []).slice(0, 3).map((a, i) => shape(a, i, {
      why: null, confidence: null, picked: false, pick_date: null,
    }));
  }

  // Signaux de la semaine la plus récente, avec leur historique hebdomadaire
  // reconstruit (8 lundis, 0 les semaines sans mention) et un écart réel à la
  // semaine précédente. Tri : nouveaux, puis en hausse, puis par volume.
  const SIGNAL_TREND_ORDER = { new: 0, rising: 1, stable: 2, declining: 3 };
  function buildSignals(rows, nowMs){
    const list = (rows || []).filter(r => r && r.term);
    const latest = list.map(r => r.week_start).filter(Boolean).sort().pop() || null;
    if (!latest) {
      // Lignes sans semaine (corpus de démonstration) : pas d'historique inventé.
      return list.slice(0, 20).map(s => ({
        name: s.term, count: Number(s.mention_count) || 0, delta: null,
        trend: s.trend || "stable", history: [Number(s.mention_count) || 0],
        week_start: null, week_label: null, current: false, partial: false,
      }));
    }
    const t0 = utcDayStart(latest);
    const axis = [];
    for (let k = 7; k >= 0; k--) axis.push(new Date(t0 - k * 7 * 86400000).toISOString().slice(0, 10));
    const byTerm = new Map();
    for (const r of list) {
      if (!r.week_start) continue;
      const m = byTerm.get(r.term) || new Map();
      m.set(r.week_start, Math.max(m.get(r.week_start) || 0, Number(r.mention_count) || 0));
      byTerm.set(r.term, m);
    }
    const current = mondayIso(latest) === mondayIso(null, nowMs);
    const seen = new Set();
    const out = [];
    for (const r of list) {
      if (r.week_start !== latest || seen.has(r.term)) continue;
      seen.add(r.term);
      const history = axis.map(w => byTerm.get(r.term).get(w) || 0);
      const count = history[history.length - 1];
      out.push({
        name: r.term,
        count,
        delta: count - history[history.length - 2],
        trend: r.trend || "stable",
        history,
        // La semaine mesurée voyage avec le signal : jamais « cette semaine »
        // écrit en dur sur une ligne qui peut dater de trois semaines.
        week_start: latest,
        week_label: "semaine du " + frDay(latest),
        current,
        // Semaine en cours : ses compteurs montent jusqu'à dimanche, l'écart à
        // la semaine précédente (complète) se lit avec cette réserve.
        partial: current,
      });
    }
    out.sort((a, b) => ((SIGNAL_TREND_ORDER[a.trend] ?? 9) - (SIGNAL_TREND_ORDER[b.trend] ?? 9)) || (b.count - a.count));
    return out.slice(0, 20);
  }

  // En-tête de la section Signaux. Le kicker affichait « Signaux faibles · S17 »
  // écrit en dur, et le titre « Ce qui émerge cette semaine » au présent : deux
  // affirmations que rien ne mesurait. On les dérive de la semaine la plus
  // récente réellement présente dans signal_tracking.
  function buildSignalsWeek(rows, nowMs){
    const iso = (rows || [])
      .map(s => s && s.week_start)
      .filter(Boolean)
      .sort()
      .pop() || null;
    if (!iso) return { iso: null, week: null, when: null, verb: "Ce qui émerge", current: true, stale_days: null };
    const current = mondayIso(iso) === mondayIso(null, nowMs);
    // Midi UTC : ancre le jour civil quel que soit le fuseau du lecteur, car
    // isoWeek() raisonne en heure locale.
    const anchor = new Date(utcDayStart(iso) + 12 * 3600000);
    return {
      iso,
      week: "S" + String(isoWeek(anchor)).padStart(2, "0"),
      when: current ? "cette semaine" : "semaine du " + frDay(iso),
      verb: current ? "Ce qui émerge" : "Ce qui émergeait",
      current,
      stale_days: staleDays(iso, nowMs),
    };
  }

  function buildRadar(rows){
    const EMPTY_GAP = {
      axis: "Radar à initialiser",
      reason: "Radar vide : aucun score enregistré.",
    };
    if (!rows || !rows.length) {
      return {
        axes: [],
        next_gap: EMPTY_GAP,
        summary: { avg: 0, strongest: null, weakest: null, level_global: "—", position_peers: "—" },
      };
    }
    // Score scale: DB stores 0-5 canonical, display is 0-100 (x20). Values
    // already ≥ 6 are assumed to be on the 0-100 scale (migration
    // forward-compat).
    const norm = r => {
      const s = Number(r.score || 0);
      return s <= 5 ? s * 20 : Math.min(100, s);
    };
    // 30-day delta from the per-axis history JSONB. Falls back to 0 if the
    // axis has no point older than 30 days.
    const CUTOFF_MS = Date.now() - 30 * 86400000;
    function delta30(rawHistory, currentScore){
      let hist = rawHistory;
      if (typeof hist === "string") {
        try { hist = JSON.parse(hist); } catch { return 0; }
      }
      if (!Array.isArray(hist) || hist.length < 2) return 0;
      const older = hist
        .map(h => ({ t: new Date(h.date).getTime(), s: Number(h.score) }))
        .filter(h => !Number.isNaN(h.t) && h.t <= CUTOFF_MS)
        .sort((a, b) => b.t - a.t)[0];
      if (!older) return 0;
      const oldNorm = older.s <= 5 ? older.s * 20 : Math.min(100, older.s);
      return Math.round(currentScore - oldNorm);
    }
    // Parse history once and expose the last 12 entries as a normalized
    // series, used by the AxisDetail sparkline.
    function parseHistory(rawHistory){
      let hist = rawHistory;
      if (typeof hist === "string") {
        try { hist = JSON.parse(hist); } catch { return []; }
      }
      if (!Array.isArray(hist)) return [];
      return hist
        .map(h => {
          const t = new Date(h.date).getTime();
          const s = Number(h.score);
          if (Number.isNaN(t) || Number.isNaN(s)) return null;
          const scaled = s <= 5 ? Math.round(s * 20) : Math.min(100, Math.round(s));
          return { date: h.date, score: scaled };
        })
        .filter(Boolean)
        .sort((a, b) => a.date.localeCompare(b.date))
        .slice(-12);
    }
    const axes = rows.map(r => {
      const label = r.axis_label || r.axis;
      const score = Math.round(norm(r));
      return {
        id: r.axis,
        // Keep BOTH name and label — home.jsx/RadarSVG reads .name,
        // panel-radar.jsx reads .label. Same value, both aliases.
        name: label,
        label: label,
        score,
        gap: score < 50,
        target: Number(r.target || 85),
        delta_30d: delta30(r.history, score),
        history_12w: parseHistory(r.history),
        axis: r.axis,
        axis_label: label,
        strengths: r.strengths || "",
        gaps: r.gaps || "",
        level: score >= 75 ? "Avancé" : score >= 50 ? "Intermédiaire" : "Débutant",
      };
    });
    const lowest = axes.slice().sort((a, b) => a.score - b.score)[0];
    const avg = Math.round(axes.reduce((s, a) => s + a.score, 0) / Math.max(1, axes.length));
    const levelGlobal = avg >= 75 ? "Niveau avancé" : avg >= 50 ? "Niveau intermédiaire" : avg >= 20 ? "Niveau débutant" : "À démarrer";
    return {
      axes,
      next_gap: lowest ? {
        axis: lowest.name,
        reason: lowest.gaps || `Score bloqué à ${lowest.score}/100. C'est ton plus gros delta avec l'expert — prochain pas recommandé.`,
      } : EMPTY_GAP,
      summary: {
        avg,
        strongest: axes.slice().sort((a, b) => b.score - a.score)[0]?.id,
        weakest: lowest?.id,
        level_global: levelGlobal,
        // position_peers intentionally omitted — we have no peer data.
      },
    };
  }

  // ─────────────────────────────────────────────────────────
  // Wiki IA : transforme les concepts Supabase en entrées cockpit
  // ─────────────────────────────────────────────────────────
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
    llm: "LLM",
    models: "Modèles",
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

  function buildWikiContent(c){
    // Stitch summary_beginner/intermediate/advanced into markdown content.
    // If only one level is available, use it as the whole body.
    const parts = [];
    if (c.summary_beginner) {
      parts.push("## Vue d'ensemble\n\n" + c.summary_beginner);
    }
    if (c.summary_intermediate) {
      parts.push("## Pour aller plus loin\n\n" + c.summary_intermediate);
    }
    if (c.summary_advanced) {
      parts.push("## En profondeur\n\n" + c.summary_advanced);
    }
    return parts.join("\n\n");
  }

  function wikiRelativeUpdated(iso){
    // "hier", "il y a 3j", "12 avr" pour les cartes.
    if (!iso) return "—";
    const d = new Date(iso);
    if (isNaN(d.getTime())) return iso;
    const today = new Date(); today.setHours(0,0,0,0);
    const target = new Date(d); target.setHours(0,0,0,0);
    const diffDays = Math.round((today - target) / 86400000);
    if (diffDays <= 0) return "aujourd'hui";
    if (diffDays === 1) return "hier";
    if (diffDays < 7) return `il y a ${diffDays}j`;
    return d.toLocaleDateString("fr", { day: "numeric", month: "short" });
  }

  function buildWikiFromConcepts(concepts){
    const rows = Array.isArray(concepts) ? concepts : [];
    if (!rows.length) return null;

    // Index by slug for related resolution
    const bySlug = new Map(rows.map(r => [r.slug, r]));
    // Reverse map slug → id (entries id = slug for stability)
    const entries = rows.map(r => {
      const content = buildWikiContent(r);
      const wordCount = content.split(/\s+/).filter(Boolean).length;
      const excerpt = (r.summary_intermediate || r.summary_beginner || "").split(/\n/)[0].slice(0, 220);
      const related = (r.related_concepts || []).filter(s => bySlug.has(s));
      const catLabel = wikiCategoryLabel(r.category);
      return {
        id: r.slug || r.id,
        slug: r.slug,
        // source_type drives the auto-vs-perso split surfaced in the panel's
        // "Source" filter. Pre-migration rows default to "auto" via SQL.
        kind: (r.source_type === "perso") ? "perso" : "auto",
        category: (r.category || "general").toLowerCase(),
        category_label: catLabel,
        title: r.name || r.slug || "(sans titre)",
        excerpt,
        updated: wikiRelativeUpdated(r.last_mentioned || r.updated_at),
        updated_iso: r.last_mentioned || r.updated_at || null,
        created: r.first_seen || r.created_at || null,
        word_count: wordCount,
        read_count: Number(r.mention_count || 0),
        read_time: Math.max(1, Math.round(wordCount / 200)),
        tags: [r.category, ...(r.related_concepts || []).slice(0, 3)].filter(Boolean),
        related,
        backlinks: [],  // Computed below
        pinned: false,
        content,
        mention_count: Number(r.mention_count || 0),
      };
    });

    // Compute backlinks: entry X is backlink of Y if X.related contains Y.slug
    const bySlugEntry = new Map(entries.map(e => [e.slug, e]));
    entries.forEach(e => {
      entries.forEach(other => {
        if (other.id !== e.id && (other.related || []).includes(e.slug)) {
          e.backlinks.push(other.id);
        }
      });
    });

    // Categories : "all" + toutes celles présentes, triées alpha
    const catSet = new Set(entries.map(e => e.category));
    const categories = [{ id: "all", label: "Tout" }];
    Array.from(catSet).sort().forEach(cid => {
      categories.push({ id: cid, label: wikiCategoryLabel(cid) });
    });

    // Stats : total, créations et mises à jour des 7 derniers jours, entrée la plus citée.
    const sevenDaysAgo = Date.now() - 7 * 86400000;
    const updatedThisWeek = entries.filter(e => {
      const t = e.updated_iso ? new Date(e.updated_iso).getTime() : 0;
      return t >= sevenDaysAgo;
    }).length;
    const createdThisWeek = entries.filter(e => {
      const t = e.created ? new Date(e.created).getTime() : 0;
      return t >= sevenDaysAgo;
    }).length;
    const mostRead = entries.slice().sort((a, b) => b.mention_count - a.mention_count)[0];

    return {
      entries,
      categories,
      stats: {
        total: entries.length,
        created_this_week: createdThisWeek,
        updated_this_week: updatedThisWeek,
        most_read: mostRead?.title || "",
      },
    };
  }

  // ─────────────────────────────────────────────────────────
  // Signaux faibles : transforme signal_tracking → shape riche panel
  // ─────────────────────────────────────────────────────────
  const SIG_CATEGORY_MAP = {
    // wiki_concepts.category → label panel
    agents: "Agents",
    rag: "RAG",
    architecture: "Architecture",
    prompting: "Prompting",
    finetuning: "Fine-tuning",
    fine_tuning: "Fine-tuning",
    regulation: "Régulation",
    ethics: "Éthique",
    coding: "Code",
    code: "Code",
    general: "Fondamentaux",
    fondamentaux: "Fondamentaux",
    models: "LLMs",
    llm: "LLMs",
    evaluation: "Évaluation",
    mlops: "MLOps",
    business: "Business",
    security: "Sécurité",
    training: "Entraînement",
    deployment: "Déploiement",
    energy: "Énergie",
  };
  function signalCategoryLabel(cat){
    if (!cat) return "Autres";
    const c = String(cat).toLowerCase().trim();
    return SIG_CATEGORY_MAP[c] || (c.charAt(0).toUpperCase() + c.slice(1).replace(/_/g, " "));
  }

  function weekNumFromISO(iso){
    if (!iso) return null;
    const d = new Date(iso + "T00:00:00Z");
    if (isNaN(d.getTime())) return null;
    // ISO 8601 week number
    const t = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
    const dayNum = t.getUTCDay() || 7;
    t.setUTCDate(t.getUTCDate() + 4 - dayNum);
    const yearStart = new Date(Date.UTC(t.getUTCFullYear(), 0, 1));
    return Math.ceil((((t - yearStart) / 86400000) + 1) / 7);
  }
  function weekLabel(iso){
    const n = weekNumFromISO(iso);
    return n ? "S" + String(n).padStart(2, "0") : (iso || "");
  }

  function slugifySignal(s){
    return String(s || "").toLowerCase().trim()
      .replace(/\([^)]*\)/g, "")  // strip parenthetical annotations
      .replace(/[^\p{L}\p{N}]+/gu, "-")
      .replace(/^-+|-+$/g, "");
  }

  // Slug de main.py, celui que porte wiki_concepts.slug : les lettres
  // accentuées tombent (« Évaluation de modèles » → « valuation-de-mod-les »).
  function asciiSlug(s){
    return String(s || "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
  }
  // « avril 2026 » : la première apparition d'un terme se lit au mois près.
  function frMonthYear(value){
    const t = utcDayStart(value);
    if (t == null) return null;
    return new Date(t).toLocaleDateString("fr-FR", { month: "long", year: "numeric", timeZone: "UTC" });
  }

  // ── Fenêtre de l'onglet Signaux ──────────────────────────
  // 12 semaines calendaires. La dernière est la plus récente présente en
  // base, pas celle du calendrier : une collecte arrêtée garde son dernier
  // état, daté, au lieu d'un écran vide.
  const SIGNAL_WINDOW_WEEKS = 12;

  // Axe des semaines : n lundis consécutifs finissant à refMonday, chacun
  // avec son libellé S{NN} tiré de sa date. Rien n'est écrit en dur.
  function signalWeekAxis(refMonday, n){
    const end = utcDayStart(mondayIso(refMonday));
    if (end == null) return [];
    const count = Math.max(1, Math.round(n || SIGNAL_WINDOW_WEEKS));
    const out = [];
    for (let i = count - 1; i >= 0; i--) {
      const iso = new Date(end - i * 7 * 86400000).toISOString().slice(0, 10);
      out.push({ iso, label: weekLabel(iso) });
    }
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

  // Maturité pour le cycle de hype : âge (première apparition) et pente sur
  // 8 semaines, plus la seule tendance de la semaine. Un terme ancien qui a
  // sauté une semaine n'est pas une « innovation ».
  function signalMaturity(history, ageWeeks){
    const h = Array.isArray(history) ? history : [];
    const recent = h.slice(-4).reduce((s, n) => s + n, 0);
    const before = h.slice(-8, -4).reduce((s, n) => s + n, 0);
    if (ageWeeks != null && ageWeeks < 4) return "seed";
    if (recent >= 4 && recent > before * 1.3) return recent >= 40 ? "hype" : "emerging";
    if (recent < before * 0.7) return "declining";
    return "plateau";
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
    // tables), puis le slug de main.py. Plus de rapprochement « commence
    // par » : un terme court finissait rangé avec un terme plus long.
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
      const lastRow = weeks.get(lastWeek);
      const present = lastWeek === refWeek;
      // Historique par semaine calendaire : une semaine sans mention vaut 0,
      // elle n'est plus sautée (l'écart sur 4 semaines compare enfin des
      // semaines consécutives).
      const history = axis.map(a => {
        const r = weeks.get(a.iso);
        return r ? Number(r.mention_count || 0) : 0;
      });
      const count = present ? Number(lastRow.mention_count || 0) : 0;
      // Absent de la semaine de référence : ni nouveau ni en hausse, quoi que
      // dise la tendance de sa dernière ligne. Il sort des compteurs.
      const trend = present ? (lastRow.trend || "stable") : "absent";
      const last4 = history.slice(-4).reduce((s, n) => s + n, 0);
      const prev4 = history.slice(-8, -4).reduce((s, n) => s + n, 0);
      const delta = trend === "new" ? null : last4 - prev4;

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
      const ageWeeks = Math.floor((utcDayStart(refWeek) - utcDayStart(mondayIso(firstIso))) / (7 * 86400000));

      const sourcesList = Array.isArray(lastRow.sources) ? lastRow.sources : [];
      const sources = sourcesList.slice(0, 8)
        .map(src => Object.assign(signalSourceView(src), { when: weekLabel(lastWeek) }));

      result.push({
        id: "sg-" + (slug || asciiSlug(term) || String(result.length)),
        slug,
        wiki_slug: wiki && wiki.slug ? String(wiki.slug) : null,
        name: term,
        category,
        trend,
        present,
        count,
        last_count: Number(lastRow.mention_count || 0),
        delta,
        delta_4w: delta,
        history,
        first_seen: frMonthYear(firstIso),
        first_seen_full: frDay(firstIso, { year: "numeric" }),
        first_seen_iso: firstIso,
        last_seen: weekLabel(lastWeek),
        last_seen_iso: lastWeek,
        maturity: present ? signalMaturity(history, ageWeeks) : "declining",
        sources,
        _sourceSet: new Set(present ? sourcesList.map(String) : []),
        related: [],
        mention_count: count,
      });
    });

    // Co-occurrences de la semaine : deux termes présents qui partagent au
    // moins deux articles sources.
    for (let i = 0; i < result.length; i++) {
      for (let j = i + 1; j < result.length; j++) {
        const a = result[i], b = result[j];
        let overlap = 0;
        a._sourceSet.forEach(s => { if (b._sourceSet.has(s)) overlap++; });
        if (overlap >= 2) {
          a.related.push(b.id);
          b.related.push(a.id);
        }
      }
    }
    result.forEach(s => { delete s._sourceSet; });

    // Présents d'abord (par mentions de la semaine), puis les absents
    // (par mentions à leur dernière apparition).
    result.sort((a, b) =>
      (Number(b.present) - Number(a.present))
      || (b.count - a.count)
      || (b.last_count - a.last_count)
      || String(a.name).localeCompare(String(b.name)));

    const presentCount = result.filter(s => s.present).length;
    const behind = Math.round((utcDayStart(currentMonday) - utcDayStart(refWeek)) / (7 * 86400000));
    return {
      week: weekLabel(refWeek),
      week_start: refWeek,
      week_in_progress: refWeek === currentMonday,
      weeks_behind: Math.max(0, behind),
      window_weeks: SIGNAL_WINDOW_WEEKS,
      weeks: axis,
      present_count: presentCount,
      absent_count: result.length - presentCount,
      signals: result,
      maturity_positions: {
        seed: 0.12,
        emerging: 0.35,
        hype: 0.55,
        plateau: 0.92,
        declining: 0.78,
      },
    };
  }

  // Base vide : un état vide honnête plutôt que la démonstration.
  function emptySignalsShape(){
    return {
      week: null, week_start: null, week_in_progress: false, weeks_behind: null,
      window_weeks: SIGNAL_WINDOW_WEEKS, weeks: [], present_count: 0, absent_count: 0, signals: [],
    };
  }

  // Historique lu par l'onglet : les 12 semaines de la fenêtre plus la
  // précédente, filtrées par date et non par nombre de lignes (un
  // dictionnaire qui grossit ne doit pas raccourcir la fenêtre en silence).
  function loadSignalsHistory(now){
    return once("signals_full", async () => {
      const cols = "select=term,week_start,mention_count,trend,sources,created_at";
      const from = new Date(utcDayStart(mondayIso(null, now)) - SIGNAL_WINDOW_WEEKS * 7 * 86400000)
        .toISOString().slice(0, 10);
      const rows = await qAll("signal_tracking",
        `${cols}&week_start=gte.${from}&order=week_start.desc,mention_count.desc,term.asc`, 5);
      if (rows.length) return rows;
      // Collecte arrêtée depuis plus longtemps que la fenêtre : on montre le
      // dernier état connu, daté par le panel.
      return (await q("signal_tracking", `${cols}&order=week_start.desc,mention_count.desc&limit=400`)) || [];
    });
  }

  // Remplace la forme de l'onglet par l'historique complet (ou un état vide).
  function hydrateSignalsData(sigRows, wikiRows){
    if (!window.SIGNALS_DATA) return;
    window.SIGNALS_DATA._raw = sigRows;
    const built = buildSignalsFromDB(sigRows, wikiRows);
    Object.assign(window.SIGNALS_DATA, built || emptySignalsShape(), { _source: "history" });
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
      const rows = await q("articles", "select=url,title,source,date_published&url=in.(" + encodeURIComponent(list) + ")");
      missing.forEach(u => signalTitleCache.set(u, null));
      (rows || []).forEach(r => {
        if (r && r.url && signalTitleCache.has(r.url)) {
          signalTitleCache.set(r.url, { title: r.title || "", source: r.source || "", date: r.date_published || null });
        }
      });
    }
    const out = {};
    wanted.forEach(u => { const v = signalTitleCache.get(u); if (v) out[u] = v; });
    return out;
  }

  // ─────────────────────────────────────────────────────────
  // Carnet d'idées : transforme business_ideas → shape panel
  // ─────────────────────────────────────────────────────────
  const IDEA_SECTOR_TO_CATEGORY = {
    business: "business",
    saas: "business",
    finance: "business",
    consulting: "business",
    content: "content",
    newsletter: "content",
    talks: "content",
    side: "side",
    tool: "side",
    jarvis: "jarvis",
    cockpit: "jarvis",
    life: "life",
    perso: "life",
    family: "life",
    other: "business",
  };
  function ideaCategoryFromSector(sector){
    if (!sector) return "business";
    const s = String(sector).toLowerCase().trim();
    return IDEA_SECTOR_TO_CATEGORY[s] || "business";
  }

  const IDEA_MARKET_TO_IMPACT = { large: 5, big: 5, medium: 4, med: 4, small: 3, niche: 2 };
  const IDEA_COMPETITION_TO_EFFORT = { low: 2, med: 3, medium: 3, high: 4 };

  function ideaKicker(r){
    // « other » est le secteur que pose la capture rapide : on n'affiche pas
    // un mot anglais vide de sens, juste « Idée ».
    const raw = String(r.sector || "").trim();
    const sector = raw && raw.toLowerCase() !== "other" ? (raw.charAt(0).toUpperCase() + raw.slice(1)) : "Idée";
    const d = r.created_at ? new Date(r.created_at) : null;
    const when = d && !isNaN(d.getTime())
      ? d.toLocaleDateString("fr", { weekday: "short", day: "numeric", month: "short" })
      : "";
    return when ? `${sector} · ${when}` : sector;
  }

  function ideaOneLiner(description){
    if (!description) return "";
    const s = String(description).trim();
    const firstPara = s.split(/\n\n+/)[0];
    return firstPara.split(/(?<=[.!?])\s+/)[0].slice(0, 200);
  }

  function ideaRelativeUpdated(iso){
    if (!iso) return "";
    const d = new Date(iso);
    if (isNaN(d.getTime())) return iso;
    const today = new Date(); today.setHours(0, 0, 0, 0);
    const target = new Date(d); target.setHours(0, 0, 0, 0);
    const diffDays = Math.round((today - target) / 86400000);
    if (diffDays <= 0) return "aujourd'hui";
    if (diffDays === 1) return "hier";
    if (diffDays < 7) return `il y a ${diffDays}j`;
    if (diffDays < 30) return `il y a ${Math.round(diffDays / 7)} sem.`;
    return `il y a ${Math.round(diffDays / 30)} mois`;
  }

  // Une ligne business_ideas → la forme du panel. Aucun chiffre fabriqué :
  // impact et effort valent null tant que leur colonne source est vide (elles
  // ne sont jamais écrites aujourd'hui), et plus de compteur « touchée N
  // fois » ni d'alignement, qu'aucune colonne ne porte. Le panel s'en sert
  // aussi pour rebâtir une idée depuis la ligne qu'il vient d'écrire.
  function ideaFromRow(r){
    const row = r || {};
    const createdIso = row.created_at ? String(row.created_at).slice(0, 10) : null;
    const updatedIso = row.updated_at ? String(row.updated_at).slice(0, 10) : createdIso;
    const signals = [
      ...(Array.isArray(row.related_trends) ? row.related_trends : []),
      ...(Array.isArray(row.related_concepts) ? row.related_concepts : []),
    ].filter(Boolean).slice(0, 6);
    const description = row.description || "";
    return {
      id: row.id,
      category: ideaCategoryFromSector(row.sector),
      labels: Array.isArray(row.labels) ? row.labels.filter(Boolean) : [],
      kicker: ideaKicker(row),
      title: row.title || "(sans titre)",
      one_liner: ideaOneLiner(description),
      body: description,
      notes: row.notes || "",
      status: row.status || "seed",
      captured_at: createdIso,
      last_touched: updatedIso,
      last_touched_rel: ideaRelativeUpdated(updatedIso),
      updated_iso: row.updated_at || row.created_at || null,
      impact: IDEA_MARKET_TO_IMPACT[String(row.market_size_estimate || "").toLowerCase()] || null,
      effort: IDEA_COMPETITION_TO_EFFORT[String(row.competition_level || "").toLowerCase()] || null,
      signals,
      source: "idée perso",
      market_size: row.market_size_estimate || "",
      competition: row.competition_level || "",
      timing: row.timing_score || "",
    };
  }

  // « aujourd'hui à 14h30 », « hier à 09h05 », « le 27 avril » (année ajoutée
  // si ce n'est pas l'année en cours). Heure locale : c'est un instant vécu.
  function ideasUpdatedLabel(iso, now){
    const t = iso ? Date.parse(iso) : NaN;
    if (!Number.isFinite(t)) return null;
    const d = new Date(t);
    const ref = now == null ? new Date() : new Date(now);
    const key = x => x.getFullYear() * 10000 + (x.getMonth() + 1) * 100 + x.getDate();
    const yesterday = new Date(ref.getFullYear(), ref.getMonth(), ref.getDate() - 1);
    const hm = String(d.getHours()).padStart(2, "0") + "h" + String(d.getMinutes()).padStart(2, "0");
    if (key(d) === key(ref)) return "aujourd'hui à " + hm;
    if (key(d) === key(yesterday)) return "hier à " + hm;
    const opts = { day: "numeric", month: "long" };
    if (d.getFullYear() !== ref.getFullYear()) opts.year = "numeric";
    return "le " + d.toLocaleDateString("fr-FR", opts);
  }

  // Toujours une forme complète, même vide : une base sans idée s'affiche
  // comme telle, jamais avec les idées de démonstration.
  function buildIdeasFromDB(rows, now){
    const raw = Array.isArray(rows) ? rows.filter(Boolean) : [];
    const ideas = raw.map(ideaFromRow);
    const nowMs = now == null ? Date.now() : new Date(now).getTime();

    // Prêtes d'abord, puis les plus récemment touchées.
    const STATUS_ORDER = { ready_to_promote: 0, maturing: 1, incubating: 2, seed: 3, parked: 4, promoted: 5, archived: 6 };
    ideas.sort((a, b) => {
      const sa = STATUS_ORDER[a.status] ?? 9;
      const sb = STATUS_ORDER[b.status] ?? 9;
      if (sa !== sb) return sa - sb;
      return String(b.last_touched || "").localeCompare(String(a.last_touched || ""));
    });

    const sevenDaysAgo = nowMs - 7 * 86400000;
    const thisWeek = ideas.filter(i => i.captured_at && new Date(i.captured_at).getTime() >= sevenDaysAgo).length;
    const readyCount = ideas.filter(i => i.status === "ready_to_promote" || i.status === "promoted").length;
    const ages = ideas
      .map(i => i.captured_at ? Math.round((nowMs - new Date(i.captured_at).getTime()) / 86400000) : null)
      .filter(a => a != null);
    const avgAge = ages.length ? Math.round(ages.reduce((s, a) => s + a, 0) / ages.length) : 0;

    // « mis à jour » : la dernière écriture portée par les lignes, pas
    // l'heure de chargement ni une date de démonstration.
    let maxT = NaN, maxIso = null;
    raw.forEach(r => {
      const v = r.updated_at || r.created_at;
      const t = v ? Date.parse(v) : NaN;
      if (Number.isFinite(t) && !(t <= maxT)) { maxT = t; maxIso = String(v); }
    });

    return {
      ideas,
      stats: {
        total: ideas.length,
        this_week: thisWeek,
        ready_count: readyCount,
        avg_age_days: avgAge,
      },
      updated_iso: maxIso,
      updated: maxIso ? ideasUpdatedLabel(maxIso, now) : null,
    };
  }

  // ─────────────────────────────────────────────────────────
  // Veille outils : claude_veille, claude_ecosystem, ai_landscape. Les
  // routines qui les écrivaient se sont arrêtées : rien ici ne présume d'une
  // cadence, la fraîcheur affichée se lit sur les dates portées par les lignes.
  // ─────────────────────────────────────────────────────────
  function maxDateIn(rows, cols){
    let max = "";
    (rows || []).forEach(r => (cols || []).forEach(c => {
      const v = r && r[c] ? String(r[c]).slice(0, 10) : "";
      if (/^\d{4}-\d{2}-\d{2}$/.test(v) && v > max) max = v;
    }));
    return max || null;
  }

  function buildVeilleOutils(rows, ecoRows, panoRows){
    const all = Array.isArray(rows) ? rows.filter(Boolean) : [];
    const runOf = r => r.run_date || (r.created_at ? String(r.created_at).slice(0, 10) : null);
    // Une ligne _summary par relevé : on garde celle du relevé le plus récent.
    const summary = all.filter(r => r.category === "_summary")
      .sort((a, b) => String(runOf(b) || "").localeCompare(String(runOf(a) || "")))[0] || null;
    const items = all.filter(r => r.category !== "_summary")
      .map(r => Object.assign({}, r, { run_date: runOf(r) }));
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

  // Âge d'un relevé, en clair. `stale` dès que la donnée dépasse maxAgeDays :
  // le panel le dit au lieu de présenter un stock ancien comme l'actualité.
  function veilleFreshness(iso, maxAgeDays, now){
    const days = staleDays(iso, now);
    if (days == null) return { iso: null, date_label: null, age_days: null, age_label: null, stale: false };
    const age = days <= 0 ? "aujourd'hui" : days === 1 ? "hier" : `il y a ${days} jours`;
    return {
      iso: String(iso).slice(0, 10),
      date_label: frDay(iso, { year: "numeric" }),
      age_days: days,
      age_label: age,
      stale: maxAgeDays != null && days > maxAgeDays,
    };
  }

  function buildWeek(recentArticles){
    const days = ["Lun","Mar","Mer","Jeu","Ven","Sam","Dim"];
    const today = new Date(); today.setHours(0,0,0,0);
    const mon = new Date(today); mon.setDate(today.getDate() - ((today.getDay() + 6) % 7));
    const counts = new Array(7).fill(0);
    const byDay = Array.from({length: 7}, () => []);
    (recentArticles || []).forEach(a => {
      if (!a.fetch_date) return;
      const d = new Date(a.fetch_date);
      const diff = Math.round((d - mon) / 86400000);
      if (diff >= 0 && diff < 7) {
        counts[diff]++;
        byDay[diff].push(a);
      }
    });
    const rm = getReadMap();
    const total_read = (recentArticles || []).filter(a => rm[a.id]).length;
    return {
      days: days.map((d, i) => ({
        day: d,
        read: counts[i],
        bars: counts[i],
        workout: 0,
        gaming_min: 0,
        notes: 0,
      })),
      total_read,
      total_marked: total_read,
      streak: computeStreak(),
      reading_time_min: total_read * 3,
      themes: [],
      top_read: (recentArticles || []).filter(a => rm[a.id]).slice(0, 4).map(a => ({
        title: a.title || "",
        source: a.source || "—",
        day: days[(new Date(a.fetch_date).getDay() + 6) % 7],
        time_min: Math.max(2, Math.round((a.title?.length || 120) / 30)),
      })),
      personal: {
        workouts: { done: 0, target: 3, label: "Séances sport" },
        gaming: { total_min: 0, top_game: "—" },
        sleep_avg_h: 0,
        notes_count: 0,
      },
      compare_last: {
        read: { this: total_read, last: 0 },
        signals_spotted: { this: 0, last: 0 },
        workouts: { this: 0, last: 0 },
        notes: { this: 0, last: 0 },
      },
    };
  }

  function buildUser(profileRows){
    const kv = {};
    (profileRows || []).forEach(r => { if (r.key) kv[r.key] = r.value; });
    return {
      name: kv.name || "Jean",
      role: kv.role || "RTE · Train Vente · Malakoff Humanis",
      greeting_morning: "Bonjour " + (kv.name || "Jean"),
      greeting_afternoon: "Bon retour " + (kv.name || "Jean"),
    };
  }

  // Nav — source unique : cockpit/nav.js (chargé avant data-loader.js).
  // Cf. nav.js pour le checklist d'ajout d'un nouveau panel.
  // Lecture lazy : window.COCKPIT_NAV peut ne pas être défini au moment où
  // cette IIFE s'exécute selon l'ordre de chargement des scripts.
  const getNav = () => window.COCKPIT_NAV || [];

  // ── Tier 1 boot — runs BEFORE <App/> mounts ──────────────
  async function bootTier1(){
    const [articlesToday, brief, signals, radarRows, profileRows, recent, pipelineHealth, dailyPicks, articleFeedback] = await Promise.all([
      once("articles_today", loadArticlesToday).catch(() => []),
      once("daily_brief", loadDailyBrief).catch(() => null),
      once("signals", loadSignals).catch(() => []),
      once("radar", loadRadar).catch(() => []),
      once("user_profile", loadUserProfile).catch(() => []),
      once("recent_articles", () => loadRecentArticles(30)).catch(() => []),
      // Les deux encarts « sorties » du Brief (médiathèque sur 7 jours, jeux sur
      // 30 jours de détection) ne sont plus lus ici : l'agenda du poste de
      // pilotage les remplace, trié par date d'événement, et se charge APRÈS le
      // montage (loadPilotReleases) au lieu de retarder l'atterrissage.
      // Santé des pipelines — table minuscule (19 lignes, une par brique du
      // catalogue `health` de docs/architecture/pipelines.yaml), lue en T1 parce que
      // le bandeau doit pouvoir s'afficher sur n'importe quel onglet dès le mount.
      // On charge TOUT, y compris les pipelines sains : sans ça on ne peut pas
      // distinguer « aucun pipeline dégradé » de « le checker lui-même est mort
      // et la table a gelé ». Le front lit checked_at pour trancher.
      once("pipeline_health", () =>
        q("pipeline_health", "order=status.asc,pipeline_id.asc")
      ).catch(() => []),
      once("daily_picks", loadDailyPicks).catch(() => []),
      once("article_feedback", () =>
        q("article_feedback", "select=article_id,verdict,reason&order=created_at.desc&limit=200")
      ).catch(() => []),
    ]);

    const stats = buildStats(articlesToday, signals, brief);

    const data = {
      user: buildUser(profileRows),
      date: buildDateShape(),
      stats,
      macro: buildMacro(articlesToday, brief),
      selection: buildSelection(dailyPicks),  // de quand date la sélection affichée
      top: buildTop(articlesToday, dailyPicks),
      signals: buildSignals(signals),
      signals_week: buildSignalsWeek(signals),  // en-tête daté de la section Signaux
      nav: getNav(),
      radar: buildRadar(radarRows),
      week: buildWeek(recent),
      pipeline_health: pipelineHealth || [],  // TOUTES les briques, sains compris (cf. le commentaire du fetch)
      article_feedback: articleFeedback || [],  // votes déjà émis, pour l'état des boutons
    };

    // Morning Card : l'article et le signal qui comptent aujourd'hui
    data.morning_card = buildMorningCard(data);

    // Expose raw tables for tier-2 loaders that may want them
    window.__COCKPIT_RAW = {
      articlesToday, brief, signals, radarRows, profileRows, recent,
      pipelineHealth, dailyPicks, articleFeedback,
    };

    // Shape exposed as window.COCKPIT_DATA — panels read from it directly.
    window.COCKPIT_DATA = data;
    return data;
  }

  function buildMorningCard(data){
    const items = [];
    const top0 = data.top && data.top[0];
    if (top0 && top0.title) items.push({
      kind: "article", icon: "file_text",
      title: top0.title,
      reason: `${top0.source || "—"} · ${top0.section || ""}`.replace(/\s·\s$/, ""),
      cta: "lire", href: top0._url || top0.url || null,
    });
    const rising = (data.signals || []).find(s => s.trend === "rising" || s.trend === "new");
    if (rising) items.push({
      kind: "signal", icon: "trending_up",
      title: rising.name,
      // « cette semaine » était écrit en dur : la Morning Card présentait au
      // présent une ligne signal_tracking qui pouvait dater de trois semaines.
      reason: rising.context
        || (rising.week_label ? `${rising.count} mentions, ${rising.week_label}` : `${rising.count} mentions`),
      cta: "voir signal", navigate: "signals",
    });
    return items;
  }

  // ── Poste de pilotage du Brief : chargé APRÈS le montage ──
  // Ce que le propriétaire ouvre vraiment après avoir atterri sur le Brief (la
  // chaîne, Jobs Radar, la Médiathèque), résumé en tête de page. Requêtes
  // légères dédiées, jamais les chargeurs complets des onglets (celui de la
  // chaîne ramène plus de 7 000 relevés). Chaque source échoue seule : une
  // carte dont la source est vide ou en erreur ne s'affiche pas. Les clés de
  // cache reprennent le préfixe des onglets (creator_, jobs_, media_, game_)
  // pour que leurs invalidations (Rafraîchir, acquittements) valent aussi ici.

  // Comme once(), mais un échec n'est pas mis en cache : le prochain retour
  // sur le Brief réessaie au lieu de servir la même erreur toute la session.
  function onceRetry(key, loader){
    return once(key, () => Promise.resolve().then(loader).catch((e) => { delete cache[key]; throw e; }));
  }
  // Nombre de lignes sans les charger : HEAD + « Prefer: count=exact ». La
  // réponse ne porte que l'en-tête Content-Range (« 0-9/42 » ou « */0 »).
  function parseContentRange(value){
    const m = /\/(\d+)\s*$/.exec(String(value || ""));
    return m ? Number(m[1]) : null;
  }
  async function countRows(table, qs){
    if (!SB()) throw new Error("base non configurée");   // mode démonstration
    const sb = window.sb || {};
    const base = sb.freshHeaders ? await sb.freshHeaders() : (sb.headers || {});
    const url = SB() + "/rest/v1/" + table + "?" + qs;
    const init = { method: "HEAD", headers: Object.assign({}, base, { Prefer: "count=exact" }) };
    const r = sb.fetch ? await sb.fetch(url, init) : await window.fetch(url, init);
    if (!r.ok) throw new Error(String(r.status));
    const n = parseContentRange(r.headers && r.headers.get ? r.headers.get("content-range") : null);
    if (n == null) throw new Error("content-range absent");
    return n;
  }

  // Chaîne : posts dus sur les 5 derniers jours et à venir, avec leurs seuls
  // relevés (embarqués par clé étrangère). Une cinquantaine de posts et
  // quelques centaines de relevés au plus, contre 7 000 pour l'onglet.
  function loadPilotChannel(){
    return onceRetry("creator_pilot", () => q("creator_posts",
      "select=post_id,episode,network,status,due_at,sent_at,error,updated_at," +
      "creator_episodes(number,title),creator_post_readings(read_at,views),creator_public_readings(read_at,views)" +
      `&due_at=gte.${new Date(Date.now() - 5 * 86400000).toISOString()}&order=due_at.asc&limit=300`));
  }
  // Jobs : deux comptages et la date du dernier scan, sans charger une offre.
  // `sinceMs` = dernière visite de l'onglet Jobs (clé « jobs-last-visit ») ;
  // au-delà de la fenêtre « À décider » (7 jours), on compte la fenêtre.
  function loadPilotJobs(sinceMs){
    const now = Date.now();
    const jv = window.jobsView || {};
    const windowDays = jv.DECIDE_WINDOW_DAYS || 7;
    const floor = now - windowDays * 86400000;
    const since = Number.isFinite(sinceMs) && sinceMs > floor && sinceMs <= now ? sinceMs : floor;
    const sinceIso = new Date(since).toISOString();
    return onceRetry("jobs_pilot_" + sinceIso.slice(0, 16), async () => {
      const zoneFrom = isoDaysAgo(windowDays - 1, now);
      const staleDay = isoDaysAgo(30, now);
      const [decide, stale, scans] = await Promise.all([
        countRows("jobs", `select=id&status=in.(new,to_apply,hot)&closed_at=is.null&score_total=gte.${jv.DECIDE_MIN_SCORE || 7}` +
          `&first_seen_date=gte.${zoneFrom}&created_at=gt.${sinceIso}`).catch(() => null),
        countRows("jobs", `select=id&status=eq.applied&applied_at=lt.${staleDay}` +
          `&or=(last_followup_at.is.null,last_followup_at.lt.${staleDay})`).catch(() => null),
        q("job_scans", "select=scan_date,raw_count,hot_leads_count&order=scan_date.desc&limit=1").catch(() => null),
      ]);
      return { decide, stale, scan: Array.isArray(scans) ? (scans[0] || null) : null, since, fallback: since === floor };
    });
  }
  // Médiathèque : les trois tables de l'onglet (petites : ~60 franchises,
  // ~250 entrées), par ses propres chargeurs mémoïsés. L'ouverture de la
  // Médiathèque après le Brief est alors instantanée.
  function loadPilotMedia(){
    const keep = (key, p) => p.catch((e) => { delete cache[key]; throw e; });
    return Promise.all([
      keep("media_franchises", T2.media_franchises()),
      keep("media_entries", T2.media_entries()),
      keep("media_progress", T2.media_progress()),
    ]).then(([franchises, entries, progress]) => ({
      franchises: franchises || [], entries: entries || [], progress: progress || [],
    }));
  }
  // Agenda : événements datés à venir, filtrés sur la date d'ÉVÉNEMENT et non
  // de détection (les deux anciens encarts restaient vides avec 12 sorties
  // datées en base).
  function loadPilotReleases(){
    const from = isoDaysAgo(1);
    return Promise.all([
      onceRetry("media_releases_pilot", () => q("media_releases",
        `select=id,franchise_id,entry_id,event_type,title,event_date&event_date=gte.${from}&order=event_date.asc&limit=60`)).catch(() => null),
      onceRetry("game_releases_pilot", () => q("game_releases",
        "select=id,franchise_id,title_id,event_type,title,event_date,game_titles(name,release_precision,first_release_date),game_franchises(watched)" +
        `&event_date=gte.${from}&order=event_date.asc&limit=60`)).catch(() => null),
    ]).then(([media, games]) => ({ media, games }));
  }
  function loadPilotMirror(){
    return onceRetry("daily_mirror_last", () => q("daily_mirror",
      "select=mirror_date,summary_html,generated_at&order=mirror_date.desc&limit=1"))
      .then((rows) => (Array.isArray(rows) && rows[0]) || null);
  }

  // ── Poste de pilotage : constructeurs purs (testés sous node) ──
  const PILOT_HOUR = 3600000, PILOT_DAY = 86400000;
  const PILOT_NETWORKS = [["tiktok", "TikTok"], ["youtube", "YouTube"], ["instagram", "Instagram"]];
  const PILOT_PENDING = ["scheduled", "sending", "needs_approval", "draft"];
  const PILOT_STATUS_RANK = { sent: 6, sending: 5, scheduled: 4, needs_approval: 3, draft: 2, error: 1, missing: 0 };
  const PILOT_STATUS_LABEL = {
    sent: "en ligne", sending: "envoi en cours", scheduled: "programmé", needs_approval: "à valider",
    draft: "brouillon", error: "échec", missing: "supprimé de Buffer",
  };
  function pilotMedian(values){
    const v = values.slice().sort((a, b) => a - b);
    if (!v.length) return null;
    const mid = Math.floor(v.length / 2);
    return v.length % 2 ? v[mid] : (v[mid - 1] + v[mid]) / 2;
  }
  // Vues cumulées d'un post : [instant, vues] depuis sa mise en ligne (à 0),
  // relevés Buffer et compteurs publics mêlés. Un compteur ne recule pas.
  function pilotSeries(p){
    const sent = Date.parse(p && p.sent_at);
    if (!Number.isFinite(sent)) return [];
    const marks = [].concat(p.creator_post_readings || [], p.creator_public_readings || [])
      .map((r) => [Date.parse(r && r.read_at), r && r.views != null ? Number(r.views) : NaN])
      .filter(([t, v]) => Number.isFinite(t) && Number.isFinite(v) && t >= sent)
      .sort((a, b) => a[0] - b[0]);
    const out = [[sent, 0]];
    for (const [t, v] of marks) {
      const last = out[out.length - 1];
      if (t === last[0]) last[1] = Math.max(last[1], v);
      else out.push([t, Math.max(last[1], v)]);
    }
    return out;
  }
  // Vues à l'instant T : interpolées entre les deux relevés qui l'encadrent.
  // Sans relevé après T : la dernière valeur connue, marquée partielle si elle
  // a plus de deux heures d'avance sur T (au-delà de 23 h, la courbe d'un
  // Short est presque plate : un relevé à J+0,95 vaut le J+1).
  function pilotViewsAt(series, T){
    if (!series || series.length < 2) return null;
    for (let i = 1; i < series.length; i++) {
      if (series[i][0] >= T) {
        const [t0, v0] = series[i - 1], [t1, v1] = series[i];
        return { views: Math.round(t1 === t0 ? v1 : v0 + (v1 - v0) * (T - t0) / (t1 - t0)), partial: false, at: T };
      }
    }
    const last = series[series.length - 1];
    return { views: last[1], partial: last[0] < T - 2 * PILOT_HOUR, at: last[0] };
  }
  function pilotDayWord(t, nowMs){
    const age = localDayDiff(localDayIso(t), nowMs);
    if (age === 0) return "aujourd'hui";
    if (age === 1) return "hier";
    if (age === -1) return "demain";
    return frDay(localDayIso(t), { weekday: "long" });
  }

  // Carte « Chaîne » : verdict du dernier épisode publié depuis au moins 12 h
  // (vues à J+1 par réseau, 73 à 93 % des vues finales arrivent en 24 h),
  // comparé au J+1 des trois épisodes précédents ; alertes en cours ; stock de
  // posts programmés.
  function buildPilotChannel(posts, nowMs){
    const now = nowMs == null ? Date.now() : nowMs;
    const rows = (posts || []).filter((p) => p && p.post_id && p.network);
    if (!rows.length) return null;
    const rank = (s) => (s in PILOT_STATUS_RANK ? PILOT_STATUS_RANK[s] : -1);
    // Un épisode garde, par réseau, son post le plus avancé : un post en échec
    // puis reprogrammé ne déclenche plus d'alerte (même règle que l'onglet).
    const eps = new Map();
    for (const p of rows) {
      const key = p.episode || "post:" + p.post_id;
      const meta = p.creator_episodes || {};
      let ep = eps.get(key);
      if (!ep) {
        ep = { key, number: meta.number != null ? meta.number : null, title: meta.title || null, posts: {} };
        eps.set(key, ep);
      }
      const cur = ep.posts[p.network];
      if (!cur || rank(p.status) > rank(cur.status)
          || (rank(p.status) === rank(cur.status) && (Date.parse(p.due_at) || 0) > (Date.parse(cur.due_at) || 0))) {
        ep.posts[p.network] = p;
      }
    }
    const list = [...eps.values()];
    const label = (ep) => (ep.number != null ? "#" + ep.number : (ep.title || "Épisode"));
    const pubOf = (ep) => {
      const sent = Object.values(ep.posts).map((p) => Date.parse(p.sent_at)).filter(Number.isFinite);
      return sent.length ? Math.min(...sent) : null;
    };

    // Alertes en cours, sur les 3 derniers jours et à venir : un post supprimé
    // il y a trois semaines n'est plus une alerte, c'est de l'historique.
    const alerts = [];
    for (const ep of list) for (const [net, netLabel] of PILOT_NETWORKS) {
      const p = ep.posts[net];
      if (!p) continue;
      const due = Date.parse(p.due_at);
      const current = !Number.isFinite(due) || due >= now - 3 * PILOT_DAY;
      if (current && p.status === "error") alerts.push({ sev: "alert", text: `${label(ep)} sur ${netLabel} : échec de publication` });
      if (current && p.status === "missing") alerts.push({ sev: "alert", text: `${label(ep)} sur ${netLabel} : supprimé de Buffer` });
      if (p.status === "sent") {
        const s = pilotSeries(p);
        const last = s[s.length - 1];
        // 0 vue CONSTATÉE (un relevé au moins 12 h après la mise en ligne),
        // jamais déduite d'une collecte en retard.
        if (s.length >= 2 && last[1] === 0 && last[0] - s[0][0] >= 12 * PILOT_HOUR && now - s[0][0] <= 3 * PILOT_DAY) {
          alerts.push({ sev: "alert", text: `${label(ep)} sur ${netLabel} : 0 vue après ${Math.round((last[0] - s[0][0]) / PILOT_HOUR)} h` });
        }
      }
    }
    const updated = Math.max(0, ...rows.map((p) => Date.parse(p.updated_at) || 0));
    if (updated && now - updated > 36 * PILOT_HOUR) {
      alerts.push({ sev: "warn", text: `Dernière collecte ${frWhen(updated, now)} : les chiffres sont figés depuis` });
    }

    // Stock : épisodes encore programmés, et date du dernier post.
    const pending = rows.filter((p) => PILOT_PENDING.includes(p.status) && Date.parse(p.due_at) > now);
    const lastDue = pending.length ? Math.max(...pending.map((p) => Date.parse(p.due_at))) : null;
    const aheadDays = lastDue == null ? null
      : Math.round((localDayStart(localDayIso(lastDue)) - localDayStart(localDayIso(now))) / PILOT_DAY);
    if (lastDue == null) alerts.push({ sev: "warn", text: "Plus aucun post programmé" });
    else if (aheadDays <= 2) alerts.push({ sev: "warn", text: `Programmé jusqu'à ${pilotDayWord(lastDue, now)} seulement : il faut programmer la suite` });
    const queue = lastDue == null ? null : {
      episodes: new Set(pending.map((p) => p.episode || p.post_id)).size,
      posts: pending.length,
      last_at: new Date(lastDue).toISOString(),
      last_label: pilotDayWord(lastDue, now),
      ahead_days: aheadDays,
    };

    // Verdict : le dernier épisode publié depuis au moins 12 h (« celui d'hier »).
    const live = list.map((ep) => ({ ep, t: pubOf(ep) })).filter((x) => x.t != null).sort((a, b) => b.t - a.t);
    const target = live.find((x) => x.t <= now - 12 * PILOT_HOUR) || null;
    let verdict = null;
    if (target) {
      const nets = [];
      for (const [net, netLabel] of PILOT_NETWORKS) {
        const p = target.ep.posts[net];
        if (!p) continue;
        if (p.status !== "sent") {
          nets.push({ id: net, label: netLabel, status: p.status, status_label: PILOT_STATUS_LABEL[p.status] || p.status,
                      views: null, window: null, partial: false, trend: null, median: null, zero: false });
          continue;
        }
        const s = pilotSeries(p);
        const sent = s.length ? s[0][0] : Date.parse(p.sent_at);
        const age = now - sent;
        const full = age >= PILOT_DAY;
        const v = pilotViewsAt(s, full ? sent + PILOT_DAY : now);
        // Repère : J+1 des trois épisodes précédents sur le même réseau.
        const prev = live.filter((x) => x.t < target.t).map((x) => x.ep.posts[net])
          .filter((q2) => q2 && q2.status === "sent")
          .map((q2) => { const qs = pilotSeries(q2); return qs.length && now - qs[0][0] >= PILOT_DAY ? pilotViewsAt(qs, qs[0][0] + PILOT_DAY) : null; })
          .filter((r) => r && !r.partial).slice(0, 3).map((r) => r.views);
        const med = prev.length >= 2 ? pilotMedian(prev) : null;
        let trend = null;
        if (full && v && !v.partial && med != null) {
          trend = med === 0 ? (v.views > 0 ? "up" : "flat")
            : v.views >= med * 1.3 ? "up" : v.views <= med * 0.7 ? "down" : "flat";
        }
        nets.push({
          id: net, label: netLabel, status: "sent", status_label: PILOT_STATUS_LABEL.sent,
          views: v ? v.views : null,
          window: !v ? "pas encore relevé" : !full ? `en ${Math.max(1, Math.round(age / PILOT_HOUR))} h` : v.partial ? "au dernier relevé" : "à J+1",
          partial: !full || !!(v && v.partial),
          trend, median: med,
          zero: !!(v && v.views === 0 && v.at - sent >= 12 * PILOT_HOUR),
        });
      }
      verdict = { label: label(target.ep), title: target.ep.title, when: pilotDayWord(target.t, now), nets };
    }
    return { verdict, alerts, queue, updated_at: updated ? new Date(updated).toISOString() : null };
  }

  // Carte « Jobs » : rien à afficher s'il n'y a ni offre à trancher ni
  // candidature en souffrance (ou si les comptages ont échoué).
  function buildPilotJobs(raw, nowMs){
    if (!raw) return null;
    const decide = Number.isFinite(raw.decide) ? raw.decide : null;
    const stale = Number.isFinite(raw.stale) ? raw.stale : null;
    if (!(decide > 0) && !(stale > 0)) return null;
    const scanDate = (raw.scan && raw.scan.scan_date) || null;
    const scanAge = localDayDiff(scanDate, nowMs);
    return {
      decide, stale,
      since_label: raw.fallback || !Number.isFinite(raw.since) ? "sur 7 jours"
        : "depuis ta dernière visite, " + frWhen(raw.since, nowMs),
      scan_label: !scanDate ? null
        : "Dernier scan " + (scanAge === 0 ? "aujourd'hui" : scanAge === 1 ? "hier" : frDay(scanDate, { weekday: "long" })),
    };
  }

  // Carte « Ce soir » : à partir de 17 h (et jusqu'à 2 h), la proposition de
  // la Médiathèque, par ses propres fonctions (mdtView.pickTonight).
  const PILOT_TONIGHT_ROLES = { fresh: "Ça vient de sortir", resume: "Reprendre", discover: "Sortir du lot" };
  function pilotIsEvening(nowMs){
    const h = new Date(nowMs == null ? Date.now() : nowMs).getHours();
    return h >= 17 || h < 2;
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
    for (const l of byFranchise.values()) l.sort((a, b) => (a.sort_order || 0) - (b.sort_order || 0));
    // Même assemblage que l'onglet : statut de la chaîne principale, mise de
    // côté, dernier geste.
    const cards = franchises.map((f) => {
      const entries = byFranchise.get(f.id) || [];
      const derived = mv.status(entries.filter((e) => e.in_main_chain), progressById, now);
      const st = f.shelved ? Object.assign({}, derived, { id: "shelved", label: "Mis de côté" }) : derived;
      const lastTouch = Math.max(Date.parse(f.added_at) || 0, ...entries.map((e) => touchById.get(e.id) || 0));
      return { f, entries, st, lastTouch };
    });
    const picks = mv.pickTonight(cards, progressById, { budgetMin: budgetMin === undefined ? 60 : budgetMin }, now);
    if (!picks || !picks.length) return null;
    return {
      headline: (mv.tonightHeadline && mv.tonightHeadline(picks, now)) || "Ce soir",
      picks: picks.map((p) => ({
        role: p.role,
        role_label: PILOT_TONIGHT_ROLES[p.role] || p.role,
        title: p.card.f.title_english || p.card.f.title_romaji || "?",
        sub: [mv.nextEpLabel ? mv.nextEpLabel(p.entry, progressById.get(p.entry.id) || 0, now) : null,
              p.runtime != null ? p.runtime + " min" : null].filter(Boolean).join(" · "),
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
    const items = [];
    const seen = new Set();
    const push = (it) => {
      if (!Number.isFinite(it.at) || it.at < today0 || it.at > horizon || seen.has(it.key)) return;
      seen.add(it.key);
      items.push(it);
    };
    const titleOf = (e, f) => (e && (e.title_english || e.title_romaji)) || (f && (f.title_english || f.title_romaji)) || null;
    const typeOf = (f) => (f && f.media_type) || "anime";
    // 1. Prochains épisodes (horodatage exact). 2. Premières datées.
    for (const e of s.entries || []) {
      if (!e || e.kind === "manga") continue;
      const f = franchises.get(e.franchise_id);
      if (!f || f.shelved) continue;
      // Une saison se lit sous le nom de la licence (« S2 · ép. 8 » en
      // détail) ; un film garde son propre titre.
      const fTitle = (e.kind === "movie" ? titleOf(e, f) : (f.title_english || f.title_romaji || titleOf(e, null))) || "?";
      if (e.airing_status === "RELEASING" && e.next_episode_airing_at) {
        const at = Date.parse(e.next_episode_airing_at);
        push({ key: "e:" + e.id + ":" + localDayIso(at), kind: typeOf(f), title: fTitle, timed: true, at, target: "mediatheque",
               detail: (e.kind === "season" && e.season_number ? "S" + e.season_number + " · " : "") + "ép. " + (e.next_episode_number || "?") });
      } else if (e.airing_status === "NOT_YET_RELEASED" && e.start_date
                 && pilotDayPrecise(e.start_date, String(e.source || "").startsWith("tmdb") ? "day" : null)) {
        push({ key: "e:" + e.id + ":" + String(e.start_date).slice(0, 10), kind: typeOf(f), title: fTitle, timed: false,
               at: localDayStart(e.start_date), target: "mediatheque", detail: e.kind === "movie" ? "film" : "première" });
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
      push({ key: "e:" + (r.entry_id || r.id) + ":" + String(r.event_date).slice(0, 10), kind: typeOf(f),
             title: (e && e.kind === "movie" ? titleOf(e, f) : titleOf(null, f) || titleOf(e, null)) || fallback || "?", timed: false,
             at: localDayStart(r.event_date), target: "mediatheque",
             detail: e && e.kind === "movie" ? "film" : r.event_type === "new_entry" ? "nouvelle saison" : "première" });
    }
    // 4. Jeux des licences suivies, à date annoncée au jour près.
    for (const r of s.gameReleases || []) {
      if (!r || !r.event_date || !["announced", "date_announced"].includes(r.event_type)) continue;
      if (r.game_franchises && r.game_franchises.watched === false) continue;
      const precision = (r.game_titles && r.game_titles.release_precision) || null;
      // Date du titre d'abord : celle de l'événement est figée à l'insertion.
      const when = (r.game_titles && r.game_titles.first_release_date) || r.event_date;
      if (!pilotDayPrecise(when, precision)) continue;
      const gv = window.gamesView;
      const raw = (r.game_titles && r.game_titles.name) || r.title || "?";
      push({ key: "g:" + (r.title_id || r.id) + ":" + String(when).slice(0, 10), kind: "game",
             title: gv && gv.stripEventLabel ? gv.stripEventLabel(raw) : raw, timed: false,
             at: localDayStart(when), target: "gaming", detail: "sortie" });
    }
    if (!items.length) return null;
    items.sort((a, b) => a.at - b.at);
    return {
      total: items.length,
      items: items.slice(0, 6).map((it) => Object.assign({}, it, pilotCountdown(it.at, it.timed, now), {
        date_label: new Date(it.at).toLocaleDateString("fr-FR", { weekday: "short", day: "numeric", month: "short" }),
      })),
    };
  }

  // Première phrase d'un texte, coupée à un mot entier au-delà de `max`.
  function firstSentence(text, max){
    const t = String(text || "").trim();
    const m = t.match(/^[\s\S]*?[.!?…](?=\s|$)/);
    let out = m ? m[0] : t;
    const lim = max || 160;
    if (out.length > lim) out = out.slice(0, lim).replace(/\s+\S*$/, "") + "…";
    return out;
  }
  // Carte « Miroir » : le dernier miroir s'il a du contenu (62 lignes sur 203
  // sont le gabarit « Journée silencieuse ») et s'il a moins de trois jours.
  function buildPilotMirror(row, nowMs){
    if (!row || !row.summary_html) return null;
    const text = stripHtml(row.summary_html);
    if (!text || /^journ[ée]e silencieuse/i.test(text)) return null;
    const age = localDayDiff(row.mirror_date, nowMs);
    if (age == null || age < 0 || age > 2) return null;
    return {
      date: row.mirror_date,
      label: age === 0 ? "Miroir de ce soir" : age === 1 ? "Miroir d'hier soir" : "Miroir d'avant-hier",
      teaser: firstSentence(text, 160),
      text,
      html: row.summary_html,
      written: row.generated_at ? frWhen(row.generated_at, nowMs) : null,
    };
  }

  // ── Tier 2 loaders — lazy, per panel ─────────────────────
  const T2 = {
    async veille(){ return once("veille_articles", () => loadRecentArticles(30)); },
    async claude(){ return once("claude_articles", () => q("articles", "section=eq.claude&order=date_published.desc.nullslast,date_fetched.desc&limit=200")); },
    async wiki(){ return once("wiki_concepts", () => q("wiki_concepts", "order=mention_count.desc&limit=200")); },
    async ideas(){ return once("ideas", () => q("business_ideas", "order=created_at.desc&limit=100")); },
    async strava(){ return once("strava", () => q("strava_activities", "order=start_date.desc&limit=300")); },
    async withings(){ return once("withings", () => q("withings_measurements", "order=measure_date.desc&limit=365").catch(() => [])); },
    // Le relevé Steam LE PLUS RÉCENT, pas celui du jour UTC : le cron prévu à
    // 05:30 UTC passe en pratique entre 13 h et 16 h UTC (novembre 2026), et
    // `snapshot_date=eq.<aujourd'hui>` vidait l'onglet chaque matin (0 h sur
    // 30 jours, toute la bibliothèque « jamais lancé »). Deux requêtes légères :
    // la date du dernier relevé, puis ses lignes. La clé garde le jour : une
    // session ouverte la veille relit le relevé suivant.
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
    // Tout le cumul annuel ET les 90 jours du graphique : la limite de 180
    // lignes d'avant le 2026-11-24 tronquait « Heures de jeu » dès que
    // l'historique dépassait 180 jours (222 jours en base ce jour-là).
    async steam_stats(){
      return once("steam_stats", () => {
        const today = isoToday();
        const gv = window.gamesView;
        const from = (gv && gv.statsWindowStart) ? gv.statsWindowStart(today, 90) : today.slice(0, 4) + "-01-01";
        return q("gaming_stats_daily", `stat_date=gte.${from}&order=stat_date.desc&limit=1000`);
      });
    },
    async steam_achievements(){ return once("steam_achievements", () => q("steam_achievements", "order=unlocked_at.desc&limit=50")); },
    async steam_game_details(){ return once("steam_game_details", () => q("steam_game_details", "select=appid,name,genres,header_image_url,release_date&limit=2000")); },
    // Tracker jeux (lot 2). game_titles porte 451 lignes dont ~357 sont des
    // titres freres de collection : le filtrage en bibliotheque se fait dans
    // games-view.js::buildLibrary(), pas ici — le panel a besoin de TOUS les
    // titres pour resoudre les evenements du rail « A venir ».
    async game_titles(){
      return once("game_titles", () => q("game_titles", "select=*&limit=5000"));
    },
    async game_franchises(){
      return once("game_franchises", () => q("game_franchises", "select=*&limit=2000"));
    },
    async game_progress(){
      return once("game_progress", () => q("game_progress", "select=*&limit=2000"));
    },
    async game_releases(){
      // Filtre sur l'acquittement et NON sur une fenetre temporelle :
      // detected_at est fige a l'insertion (UNIQUE(title_id, event_type)
      // interdit toute re-detection), donc une fenetre glissante ne peut que
      // faire disparaitre un evenement que l'utilisateur n'a pas encore traite.
      return once("game_releases", () =>
        q("game_releases", "acknowledged=eq.false&order=detected_at.desc&limit=200"));
    },
    // Deux requêtes plutôt qu'un `limit=300` trié par score.
    //
    // L'ancienne fenêtre unique masquait des offres actives : au 2026-08-17,
    // 55 offres `new` — dont des offres du jour — tombaient hors des 300
    // premières parce que 300 offres archivées mieux notées les précédaient.
    // Le seuil de coupure montait tout seul à mesure que la base grossit.
    //
    // On ne peut pas se contenter de filtrer sur les statuts actifs : les
    // filtres « Clôturées » et « Tout » du panel (panel-jobs-radar.jsx) et le
    // prédicat sur `closed_at` s'appuient sur les lignes archivées. D'où la
    // séparation : tout ce qui n'est pas archivé (150 lignes au 2026-11-24,
    // plafond large de sécurité) et un échantillon des archivées, par score.
    //
    // « Tout sauf archived » et non une liste blanche : le 2026-11-06 la
    // routine a écrit status='hot', hors contrat, et ces quatre hot leads ne
    // se chargeaient jamais. transformJobRow ramène un statut inconnu à « new ».
    // Un échec de lecture n'est pas une table vide : il remonte (écran
    // d'erreur avec Réessayer) et sort du cache pour qu'une visite suivante relise.
    async jobs_all(){
      const p = once("jobs_all", async () => {
        const [vivantes, archivees] = await Promise.all([
          q("jobs", "select=*&or=(status.neq.archived,status.is.null)&order=score_total.desc.nullslast&limit=1000"),
          q("jobs", "select=*&status=eq.archived&order=score_total.desc.nullslast&limit=300"),
        ]);
        return [...(vivantes || []), ...(archivees || [])];
      });
      p.catch(() => { if (cache.jobs_all === p) delete cache.jobs_all; });
      return p;
    },
    // Écart entre ce que le marché exige et ce que porte le CV. Vue SQL
    // (sql/031_market_skill_gap.sql) : l'agrégat n'a pas sa place côté client,
    // il déroule 2 156 paires compétence/offre.
    async market_skill_gap(){ return once("market_skill_gap", () => q("market_skill_gap", "select=*")); },
    // Once Upon a Nerd (pipelines/creator_sync.py). Relevés et posts dépassent
    // vite les 1000 lignes qu'une réponse PostgREST peut porter : pagination.
    async creator_episodes(){ return once("creator_episodes", () => q("creator_episodes", "select=*&order=number.asc&limit=1000")); },
    async creator_posts(){
      return once("creator_posts", () => qAll("creator_posts",
        "select=post_id,episode,network,status,due_at,sent_at,url,error,updated_at&order=due_at.asc"));
    },
    async creator_readings(){
      const since = new Date(Date.now() - 400 * 86400000).toISOString();
      return once("creator_readings", () => qAll("creator_post_readings",
        "select=post_id,read_at,views,reactions,comments,shares,saves,reach,impressions,follows,avg_watch_s,total_watch_min,engagement_rate" +
        `&read_at=gte.${since}&order=read_at.asc,post_id.asc`));
    },
    async creator_audience(){ return once("creator_audience", () => q("creator_audience", "select=*&order=day.asc&limit=1000")); },
    async creator_live(){
      const since = new Date(Date.now() - 400 * 86400000).toISOString();
      return once("creator_live", () => qAll("creator_public_readings",
        `select=post_id,read_at,views,likes,comments,shares,saves&read_at=gte.${since}&order=read_at.asc,post_id.asc`));
    },
    // Idées d'épisodes de l'onglet : titres des 14 derniers jours des flux
    // gaming et anime, et noms des licences suivies (jeux, anime, séries).
    // Requêtes dédiées et légères (quatre colonnes renommées d'une lettre, au
    // plus 3 000 titres par flux), jamais les chargeurs des onglets Veille (200
    // lignes, toutes colonnes) ni ceux de Gaming et de la Médiathèque (synopsis,
    // jaquettes). Appelé APRÈS le montage de l'onglet, hors loadPanel ; un
    // échec n'est pas mis en cache.
    async creator_ideas(){
      const p = once("creator_ideas", async () => {
        const since = new Date(Date.now() - 14 * 86400000).toISOString();
        const sel = `select=t:title,u:url,s:source,d:date_published&date_published=gte.${since}&order=date_published.desc`;
        const [games, anime, gameNames, mediaNames] = await Promise.all([
          qAll("gaming_articles", sel, 3), qAll("anime_articles", sel, 3),
          q("game_franchises", "select=name&limit=2000"),
          q("media_franchises", "select=title_english,title_romaji&limit=1000"),
        ]);
        const articles = [...(games || []), ...(anime || [])]
          .map((r) => ({ title: r.t, url: r.u, source: r.s, date_published: r.d }));
        return { articles, licences: [...(gameNames || []), ...(mediaNames || [])], since, at: Date.now() };
      });
      p.catch(() => { if (cache.creator_ideas === p) delete cache.creator_ideas; });
      return p;
    },
    async sport(){ return once("sport_articles", () => q("sport_articles", "order=date_published.desc.nullslast,date_fetched.desc&limit=200")); },
    async gaming_news(){ return once("gaming_articles", () => q("gaming_articles", "order=date_published.desc.nullslast,date_fetched.desc&limit=200")); },
    async anime(){ return once("anime_articles", () => q("anime_articles", "order=date_published.desc.nullslast,date_fetched.desc&limit=200")); },
    async news(){ return once("news_articles", () => q("news_articles", "order=date_published.desc.nullslast,date_fetched.desc&limit=200")); },
    // Médiathèque : une lecture en ÉCHEC ne reste pas en cache (le `.catch`
    // retire sa clé puis relance l'erreur). Sans ça, once() gardait la promesse
    // rejetée et chaque retour sur l'onglet resservait la même panne jusqu'au
    // rechargement de la page.
    async media_franchises(){ return once("media_franchises", () => q("media_franchises", "select=*&order=added_at.desc&limit=500").catch((e) => { delete cache.media_franchises; throw e; })); },
    async media_entries(){ return once("media_entries", () => q("media_entries", "select=*&order=sort_order.asc&limit=5000").catch((e) => { delete cache.media_entries; throw e; })); },
    async media_progress(){ return once("media_progress", () => q("media_progress", "select=*&limit=5000").catch((e) => { delete cache.media_progress; throw e; })); },
    // « Avant l'épisode » — vocabulaire japonais des titres natifs.
    async jp_words(){ return once("jp_words", () => q("jp_words", "select=*&order=sort_order.asc&limit=1000").catch((e) => { delete cache.jp_words; throw e; })); },
    async jp_seen(){ return once("jp_seen", () => q("jp_seen", "select=*&limit=1000").catch((e) => { delete cache.jp_seen; throw e; })); },
    async media_releases(){
      const from = new Date(Date.now() - 30 * 86400000).toISOString();
      return once("media_releases", () => q("media_releases", `detected_at=gte.${from}&order=detected_at.desc&limit=100`).catch((e) => { delete cache.media_releases; throw e; }));
    },
    // Veille outils : tout le catalogue, page par page (643 fiches en
    // novembre 2026, l'ancienne limite à 500 en cachait la fin de l'alphabet).
    // `id` départage les ex aequo pour que les pages ne se chevauchent pas.
    async veille_outils(){ return once("veille_outils", () => qAll("claude_veille", "order=run_date.desc.nullslast,created_at.desc,id.asc")); },
    async claude_ecosystem(){ return once("claude_ecosystem", () => qAll("claude_ecosystem", "order=is_pinned.desc.nullslast,name.asc,id.asc")); },
    async ai_landscape(){ return once("ai_landscape", () => qAll("ai_landscape", "order=is_pinned.desc.nullslast,name.asc,id.asc")); },
    // Les 7 derniers scans RÉELS, quel que soit leur jour. L'ancien « scan du
    // jour » cherchait scan_date = aujourd'hui alors que la routine ne tourne
    // que lundi, mercredi et vendredi : 4 jours sur 7, l'en-tête retombait sur
    // le stock entier. Seul le quota restant est lu dans `tendances`, dont la
    // forme varie d'un run à l'autre.
    async jobs_scans_recent(){
      const p = once("jobs_scans_recent", () => q("job_scans",
        "select=scan_date,raw_count,processed_count,hot_leads_count,created_at,quota_remaining:tendances->quota_remaining&order=scan_date.desc&limit=7"));
      p.catch(() => { if (cache.jobs_scans_recent === p) delete cache.jobs_scans_recent; });
      return p;
    },
    // Objections déjà formulées (« Pas pour moi ») pour le dossier « Préparer
    // avec Claude » : quelques dizaines de lignes, dont une partie tombe hors
    // de l'échantillon d'archivées chargé par jobs_all.
    async jobs_verdicts(){
      const p = once("jobs_verdicts", () => q("jobs",
        "select=id,title,company,role_category,user_verdict_reason,user_verdict_at&user_verdict=eq.down&order=user_verdict_at.desc.nullslast&limit=100"));
      p.catch(() => { if (cache.jobs_verdicts === p) delete cache.jobs_verdicts; });
      return p;
    },
    // Bilan de campagne, chargé à la demande (jamais au montage) : toutes les
    // offres en colonnes minimales et les ouvertures d'annonce (ADR-52).
    // Tri complété par l'id : la pagination de qAll exige un ordre stable.
    async jobs_campaign(){
      const p = once("jobs_campaign", async () => {
        const [rows, opens] = await Promise.all([
          qAll("jobs", "select=id,title,role_category,first_seen_date,score_total,status,applied_at&order=first_seen_date.asc,id.asc"),
          qAll("usage_events", "event_type=eq.jobs_action&payload->>action=eq.open&select=ts,job:payload->>job_id&order=ts.asc,id.asc", 10),
        ]);
        return { rows, opens };
      });
      p.catch(() => { if (cache.jobs_campaign === p) delete cache.jobs_campaign; });
      return p;
    },
  };

  // ── Tier 2 transformers — rebuild window.*_DATA globals ──
  // Each transformer MERGES real data over the fake shape so the panel
  // never loses the fields its JSX depends on.
  function patchObject(target, partial){
    if (!target || typeof target !== "object") return partial;
    Object.assign(target, partial);
    return target;
  }

  // Deep merge: recursively copy source fields into target, preserving
  // the target fields the transformer doesn't produce. Used by the
  // partial-transform panels (Forme, Gaming) where some sections have
  // no real-data counterpart yet. For panels with complete transformers
  // (Forme, Gaming, Creator), prefer `replaceShape` below, which overwrites wholesale, so
  // an empty real result doesn't leak fake data.
  function mergeInto(target, source){
    if (!target || !source || typeof source !== "object") return target;
    Object.keys(source).forEach(k => {
      const sv = source[k];
      const tv = target[k];
      if (sv === null || sv === undefined) return;
      if (Array.isArray(sv)) { target[k] = sv; return; }
      if (Array.isArray(tv)) { target[k] = sv; return; }
      if (typeof sv === "object" && typeof tv === "object" && !(sv instanceof Date)) {
        mergeInto(tv, sv);
        return;
      }
      target[k] = sv;
    });
    return target;
  }

  // Shallow replace: overwrite every top-level key of `target` with the
  // matching key from `source`. Use this when the transformer produces
  // the complete shape the panel reads — fake fields left over from
  // data-*.js get replaced, not merged.
  function replaceShape(target, source){
    if (!target || !source || typeof source !== "object") return target;
    Object.keys(source).forEach(k => { target[k] = source[k]; });
    return target;
  }

  function transformProfile(rows){
    const kv = {};
    (rows || []).forEach(r => { if (r.key) kv[r.key] = r.value; });
    return kv;
  }

  // ── Jobs Radar transforms ────────────────────────────────
  function daysSinceDate(dateStr){
    if (!dateStr) return 0;
    const d = new Date(String(dateStr).slice(0, 10) + "T00:00:00");
    const today = new Date(); today.setHours(0,0,0,0);
    return Math.max(0, Math.round((today - d) / 86400000));
  }

  // (L'ancien followupAge a disparu le 2026-11-24 : les relances se calculent
  // dans cockpit/lib/jobs-view.js, entre J+7 et J+21, sur les seules
  // candidatures datées.)

  // The Cowork routine that writes jobs.rubric_justif has drifted into ~17
  // distinct shapes (legacy strings, FR variants, short-form `sen/sec/imp`,
  // structured `{max, just, score}` axes, single-line `redflag`/`reason`/…).
  // This normalizer collapses everything into [{axis: string, text: string}]
  // with strings guaranteed: otherwise React crashes when an object slips
  // through to a text node (the 2026-05 incident).
  // Depuis octobre 2026 : listes (calibrage, pénalités) jointes par « · »,
  // booléens ignorés ici (un « plafond: false » n'est pas un texte).
  function pickAxisText(value){
    if (value == null) return "";
    if (typeof value === "string") return value.trim();
    if (typeof value === "number") return Number.isFinite(value) ? String(value) : "";
    if (typeof value === "boolean") return "";
    if (Array.isArray(value)) return value.map(pickAxisText).filter(Boolean).join(" · ");
    if (typeof value === "object") {
      // Structured axis: { score, max, just } or { score, just } or { text, just } …
      const justif = value.just || value.justification || value.text || value.reason || value.note || "";
      const score  = value.score;
      const max    = value.max;
      const hasScore = Number.isFinite(Number(score));
      const hasMax   = Number.isFinite(Number(max));
      const prefix = hasScore && hasMax ? `${score}/${max}` : (hasScore ? String(score) : "");
      if (justif && prefix) return `${prefix} — ${justif}`;
      if (justif)           return String(justif);
      if (prefix)           return prefix;
      // Last-resort: never return the object itself (would crash React).
      return "";
    }
    return "";
  }
  function transformJobRubric(rubric){
    if (!rubric) return [];

    // Array shape — validate every item before passing through.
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

    // Object shape: the canonical axes with their FR and short variants. The
    // 2026-11-06 run wrote s / sc / i / b / cap; earlier runs wrote plafond,
    // penalties, veto or note next to (or instead of) the axes.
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
    push("Note", rubric.note);

    if (out.length) return out;

    // Fallback shapes — single-axis annotations the Cowork routine uses for
    // rejected / archived / low-signal offers (redflag, reject, note, gap, …).
    const fallback =
      rubric.verdict && rubric.reason ? { axis: rubric.verdict, text: rubric.reason } :
      rubric.redflag                  ? { axis: "Red flag", text: rubric.redflag } :
      rubric.red_flag                 ? { axis: "Red flag", text: rubric.red_flag } :
      rubric.reject                   ? { axis: "Rejet",    text: rubric.reject } :
      rubric.gap                      ? { axis: "Gap",      text: rubric.gap } :
      rubric.note                     ? { axis: "Note",     text: rubric.note } :
      rubric.reason                   ? { axis: "Raison",   text: rubric.reason } :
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
    // comparer au profil (chaînes nues, ou toute la liste en une chaîne). Un
    // drapeau absent n'est plus lu comme « à acquérir ».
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

    // Provenance des compétences (highlights vs description), Jobs Radar v2.1.
    // Le logo employeur n'est plus lu : ses hôtes n'ont jamais été admis par la
    // CSP (index.html), la carte affiche une pastille aux initiales.
    const skills_source = intel.skills_source === "highlights" ? "highlights"
                        : intel.skills_source === "description" ? "description" : null;

    // Rien d'exploitable → null (le guard `intel && (...)` masque la carte enrichie).
    if (!salary_estimate && !skills_required.length) return null;
    return { salary_estimate, skills_required, skills_source };
  }

  // Charge à la demande des offres absentes de la fenêtre initiale, et les
  // fusionne dans window.JOBS_DATA.offers.
  //
  // Nécessaire parce que le bloc « Ce que le marché te reproche » promet
  // « voir les N offres » : au 2026-08-17, l'axe ML/MLOps porte 60 offres dont
  // 36 sont archivées hors des 300 les mieux notées. Sans ce rattrapage, le
  // filtre affichait 24 offres en en annonçant 60 — une promesse fausse, soit
  // exactement le genre de compteur que cet audit cherche à supprimer.
  async function fetchJobsByIds(ids){
    const known = new Set(((window.JOBS_DATA && window.JOBS_DATA.offers) || []).map(o => o.id));
    const missing = (ids || []).filter(id => id && !known.has(id));
    if (!missing.length) return 0;
    const rows = await q("jobs", `select=*&id=in.(${missing.join(",")})&limit=1000`);
    const added = (rows || []).map(transformJobRow);
    if (!added.length) return 0;
    window.JOBS_DATA = window.JOBS_DATA || {};
    window.JOBS_DATA.offers = [...(window.JOBS_DATA.offers || []), ...added];
    return added.length;
  }

  // Statuts que l'onglet sait afficher. Tout autre statut redevient une offre
  // à décider : « hot », écrit hors contrat par la routine le 2026-11-06, et
  // « snoozed », sans réveil depuis le retrait de « Snoozer 7 jours ».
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
      // Valeurs brutes : NULL reste NULL. Plus de « Produit » ni de « Série C »
      // inventés (39 offres ouvertes affichaient un stade fictif au
      // 2026-11-21). Familles et stades lisibles, valeurs hors contrat
      // comprises (rangs A/B, VETO, scale-up-tech…), viennent de
      // cockpit/lib/jobs-view.js au rendu.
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
      last_seen_date: row.last_seen_date,
      user_notes: row.user_notes || "",
      user_verdict: row.user_verdict || null,
      user_verdict_reason: row.user_verdict_reason || "",
      user_verdict_at: row.user_verdict_at || null,
      closed_at: row.closed_at || null,
      is_remote: typeof row.is_remote === "boolean" ? row.is_remote : null,
      // Suivi de candidature (sql/030). `applied_at` est null sur les lignes
      // antérieures au 2026-08-17 : aucune date fiable n'existait alors.
      applied_at: row.applied_at || null,
      last_followup_at: row.last_followup_at || null,
      followup_count: Number(row.followup_count) || 0,
    };
  }

  // Les derniers scans réels, du plus ancien au plus récent, et le dernier à
  // part. Un compteur absent reste null (« ? » à l'écran) et un zéro reste
  // zéro : plus de repli sur le stock entier (`||`), qui affichait « 231
  // triées aujourd'hui » un samedi sans scan. Les actions écrites par la
  // routine (forme libre, jamais contractuelle) ne sont plus lues : les
  // relances se calculent dans jobs-view.js.
  function transformJobScan(scans){
    const num = (v) => (v == null || v === "" || !Number.isFinite(Number(v))) ? null : Number(v);
    const rows = (Array.isArray(scans) ? scans : [])
      .filter(s => s && /^\d{4}-\d{2}-\d{2}/.test(String(s.scan_date || "")))
      .map(s => ({
        date: String(s.scan_date).slice(0, 10),
        raw: num(s.raw_count),
        retained: num(s.processed_count),
        hot: num(s.hot_leads_count),
        quota: num(s.quota_remaining),
        at: s.created_at || null,
      }))
      .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
    return { last: rows[0] || null, recent: rows.slice(0, 7).reverse() };
  }

  // Categorize a Strava sport_type into one of: "run" | "workout" | "other".
  // Workout = anything that's musculation, force, ou cross-training : Strava
  // expose sport_type "WeightTraining", "Workout", "Crossfit", "Yoga", etc.
  // Used to split the Forme panel into Course / Workout sub-tabs.
  function categorizeSport(sportType){
    const s = (sportType || "").toLowerCase();
    if (s.includes("run")) return "run";
    if (s.includes("weight") || s === "workout" || s.includes("crossfit") ||
        s.includes("yoga") || s.includes("pilates") || s.includes("strength") ||
        s.includes("training")) return "workout";
    return "other";
  }

  // Sources coupées, déclarées explicitement et datées.
  //
  // Le panneau ne PEUT PAS déduire ça des activités : « plus rien depuis huit
  // semaines » se lit aussi bien comme « il ne s'est pas entraîné » — nominal
  // pour un pipeline piloté par l'usage, cf. l'en-tête de pipelines.yaml, où
  // la fraîcheur de strava_activities est mesurée mais jamais sanctionnée —
  // que comme « le capteur est aveugle ». Les deux produisent exactement les
  // mêmes zéros.
  //
  // Et la piste pipeline_health est fermée : un pipeline en `status: paused`
  // voit sa ligne ÉLAGUÉE de la table au contrôle suivant (ADR-45), donc le
  // front n'a plus ce signal non plus. D'où cette déclaration en dur.
  //
  // POUR REPRENDRE UNE SOURCE : retirer son entrée ici et restaurer son cron.
  // Un commit, rien d'autre — les données historiques n'ont jamais bougé.
  const FORME_SOURCES_EN_PAUSE = [
    {
      source: "Strava",
      depuis: "2026-06-30",
      raison: "les appels à l'API Strava sont devenus réservés aux abonnés",
    },
  ];

  // Build FORME_DATA shape from strava_activities + withings_measurements.
  // The panel consumes: today, week, month, weight_series, sessions,
  // records, goals. Withings fields stay null until a sync exists —
  // the panel hides the composition section when _has_weight is false.
  function transformForme(activities, withings){
    const now = Date.now();
    const dayMs = 24 * 3600 * 1000;
    const acts = (activities || []).slice().sort((a, b) =>
      new Date(b.start_date || 0) - new Date(a.start_date || 0)
    );
    // Tag each activity with its category once, reused everywhere.
    acts.forEach(a => { a._cat = categorizeSport(a.sport_type); });
    const runs = acts.filter(a => a._cat === "run");
    const workouts = acts.filter(a => a._cat === "workout");
    const inLastN = (iso, n) => iso && (now - new Date(iso).getTime()) <= n * dayMs;
    const inRange = (iso, from, to) => {
      if (!iso) return false;
      const t = new Date(iso).getTime();
      return t >= from && t < to;
    };
    const last7 = acts.filter(a => inLastN(a.start_date, 7));
    const last30 = acts.filter(a => inLastN(a.start_date, 30));
    const prev30 = acts.filter(a => {
      const t = new Date(a.start_date || 0).getTime();
      return t >= now - 60 * dayMs && t < now - 30 * dayMs;
    });
    const last7runs = last7.filter(a => a._cat === "run");
    const last30runs = last30.filter(a => a._cat === "run");
    const prev30runs = prev30.filter(a => a._cat === "run");
    const last7workouts = last7.filter(a => a._cat === "workout");
    const last30workouts = last30.filter(a => a._cat === "workout");
    const prev30workouts = prev30.filter(a => a._cat === "workout");

    const sumKm = rows => rows.reduce((s, a) => s + (Number(a.distance_m) || 0) / 1000, 0);
    const sumMin = rows => rows.reduce((s, a) => s + (Number(a.moving_time_s) || 0) / 60, 0);
    const sumElev = rows => rows.reduce((s, a) => s + (Number(a.total_elevation_gain) || 0), 0);
    const sumCal = rows => rows.reduce((s, a) => s + (Number(a.calories) || 0), 0);
    // Pace (min/km) as float; handle zero-distance activities (squash).
    const paceOf = a => {
      const km = (Number(a.distance_m) || 0) / 1000;
      const min = (Number(a.moving_time_s) || 0) / 60;
      return km > 0 ? min / km : 0;
    };
    const avgPace = rows => {
      const valid = rows.filter(a => (Number(a.distance_m) || 0) > 0);
      if (!valid.length) return 0;
      const km = sumKm(valid), min = sumMin(valid);
      return km > 0 ? min / km : 0;
    };

    // Active-day streak: consecutive days back from today with ≥1 activity.
    const activeDates = new Set(acts.map(a => (a.start_date || "").slice(0, 10)).filter(Boolean));
    let streak = 0;
    for (let i = 0; i < 365; i++) {
      const d = new Date(now - i * dayMs).toISOString().slice(0, 10);
      if (activeDates.has(d)) streak++;
      else if (i > 0) break;  // allow today to be empty, stop on first gap after yesterday
    }
    const daysActiveThisWeek = new Set(
      last7.map(a => (a.start_date || "").slice(0, 10)).filter(Boolean)
    ).size;

    // Sessions journal: keep the real category so each tab can filter.
    // For runs we compute pace + effort by distance ; for workouts we
    // compute effort by duration (long/medium/short). The "type" field
    // matches our internal taxonomy (run/workout/other), distinct from
    // Strava's raw sport_type which we keep alongside for display.
    const mapSession = (a) => {
      const km = (Number(a.distance_m) || 0) / 1000;
      const min = (Number(a.moving_time_s) || 0) / 60;
      const pace = km > 0 ? min / km : 0;
      const cat = a._cat;
      let effort;
      if (cat === "run") {
        effort = pace > 0 && pace < 4.5 ? "tempo" : km > 15 ? "long" : "easy";
      } else if (cat === "workout") {
        effort = min > 75 ? "long" : min > 45 ? "moyen" : "court";
      } else {
        effort = "—";
      }
      return {
        date: (a.start_date || "").slice(0, 10),
        type: cat,
        sport_type: a.sport_type || "Activité",
        name: a.name || a.sport_type || "Activité",
        distance_km: +km.toFixed(2),
        pace_min_km: +pace.toFixed(2),
        duration_min: +min.toFixed(1),
        hr_avg: a.average_heartrate ? Math.round(a.average_heartrate) : null,
        elev_m: Math.round(Number(a.total_elevation_gain) || 0),
        calories: a.calories ? Math.round(a.calories) : null,
        effort,
      };
    };
    const sessions = acts.slice(0, 20).map(mapSession);
    const runSessions = runs.slice(0, 20).map(mapSession);
    const workoutSessions = workouts.slice(0, 20).map(mapSession);

    // Records: auto-derive from runs. Pace-based PBs (5k/10k) approximate
    // by taking the fastest activity whose distance is within the window.
    const between = (a, lo, hi) => {
      const km = (Number(a.distance_m) || 0) / 1000;
      return km >= lo && km <= hi;
    };
    const fastestIn = (lo, hi) => {
      const pool = runs.filter(r => between(r, lo, hi));
      if (!pool.length) return null;
      return pool.reduce((best, a) => (paceOf(a) < paceOf(best) ? a : best));
    };
    const longestRun = runs.length
      ? runs.reduce((best, a) => ((Number(a.distance_m)||0) > (Number(best.distance_m)||0) ? a : best))
      : null;
    // Max weekly volume (rolling ISO week).
    const weekBuckets = {};
    runs.forEach(a => {
      const d = new Date(a.start_date);
      // Monday-based week key
      const day = d.getDay() || 7;
      const monday = new Date(d); monday.setDate(d.getDate() - day + 1);
      const k = monday.toISOString().slice(0, 10);
      weekBuckets[k] = (weekBuckets[k] || 0) + (Number(a.distance_m) || 0) / 1000;
    });
    const maxWeekKm = Object.entries(weekBuckets).reduce(
      (best, [k, v]) => v > best.v ? { k, v } : best,
      { k: null, v: 0 }
    );

    const relDays = iso => {
      if (!iso) return "—";
      const diff = Math.round((now - new Date(iso).getTime()) / dayMs);
      if (diff < 1) return "aujourd'hui";
      if (diff < 30) return `${diff}j`;
      if (diff < 365) return `${Math.round(diff/30)} mois`;
      return `${Math.round(diff/365)} an${diff > 730 ? "s" : ""}`;
    };
    const fmtTime = min => {
      const m = Math.floor(min);
      const s = Math.round((min - m) * 60);
      return `${m}'${String(s).padStart(2, "0")}"`;
    };
    const fmtPace = pace => {
      if (!pace) return "—";
      const m = Math.floor(pace);
      const s = Math.round((pace - m) * 60);
      return `${m}:${String(s).padStart(2, "0")}/km`;
    };

    const records = [];
    const r5 = fastestIn(4.8, 5.5);
    if (r5) records.push({
      label: "5 km · meilleure allure",
      value: fmtTime((Number(r5.distance_m)/1000) * paceOf(r5)),
      pace: fmtPace(paceOf(r5)),
      ago: relDays(r5.start_date),
    });
    const r10 = fastestIn(9.5, 11);
    if (r10) records.push({
      label: "10 km · meilleure allure",
      value: fmtTime((Number(r10.distance_m)/1000) * paceOf(r10)),
      pace: fmtPace(paceOf(r10)),
      ago: relDays(r10.start_date),
    });
    const r21 = fastestIn(20, 22);
    if (r21) records.push({
      label: "Semi · meilleur temps",
      value: fmtTime((Number(r21.distance_m)/1000) * paceOf(r21)),
      pace: fmtPace(paceOf(r21)),
      ago: relDays(r21.start_date),
    });
    const r42 = fastestIn(40, 45);
    if (r42) records.push({
      label: "Marathon",
      value: fmtTime((Number(r42.distance_m)/1000) * paceOf(r42)),
      pace: fmtPace(paceOf(r42)),
      ago: relDays(r42.start_date),
    });
    if (longestRun) records.push({
      label: "Plus longue sortie",
      value: `${((Number(longestRun.distance_m)||0)/1000).toFixed(1)} km`,
      pace: fmtPace(paceOf(longestRun)),
      ago: relDays(longestRun.start_date),
    });
    if (maxWeekKm.v > 0) records.push({
      label: "Volume hebdo max",
      value: `${maxWeekKm.v.toFixed(1)} km`,
      ago: relDays(maxWeekKm.k),
    });

    // Km Year-to-date
    const curYear = new Date(now).getFullYear();
    const ytdRuns = runs.filter(a => (a.start_date || "").startsWith(String(curYear)));

    const km_week = +sumKm(last7runs).toFixed(1);
    const km_month = +sumKm(last30runs).toFixed(1);
    const km_prev = +sumKm(prev30runs).toFixed(1);

    // Withings: weight_series + today deltas (7d, 30d, 90d).
    const w = Array.isArray(withings) ? withings.slice() : [];
    // Rows come sorted DESC by measure_date. Reverse for chronological chart.
    w.sort((a, b) => a.measure_date.localeCompare(b.measure_date));
    const weightSeries = w.map(r => ({
      date: r.measure_date,
      weight: Number(r.weight_kg) || null,
      fat_pct: Number(r.fat_pct) || null,
      muscle_kg: Number(r.muscle_mass_kg) || null,
      water_pct: r.hydration_kg && r.weight_kg
        ? +((Number(r.hydration_kg) / Number(r.weight_kg)) * 100).toFixed(2)
        : null,
      fat_mass_kg: Number(r.fat_mass_kg) || null,
    }));
    const hasWeight = weightSeries.length > 0;
    const last = hasWeight ? weightSeries[weightSeries.length - 1] : null;
    const pickOffsetAgo = days => {
      if (!last) return null;
      const target = new Date(last.date);
      target.setDate(target.getDate() - days);
      const iso = target.toISOString().slice(0, 10);
      // Find the closest row ≤ target (max 3 days before)
      let best = null;
      for (const r of weightSeries) {
        if (r.date <= iso) best = r;
        else break;
      }
      // Also accept a row within ±3 days of target if nothing older
      if (!best) {
        best = weightSeries.find(r => {
          const diff = Math.abs((new Date(r.date) - new Date(iso)) / dayMs);
          return diff <= 3;
        });
      }
      return best || null;
    };
    const w7 = pickOffsetAgo(7);
    const w30 = pickOffsetAgo(30);
    const w90 = pickOffsetAgo(90);
    const delta = (a, b, field) => (a && b && a[field] != null && b[field] != null)
      ? +((a[field] - b[field])).toFixed(2)
      : null;

    // Workout-specific aggregates: durée totale (min), top sport_type
    // dominant (e.g. "WeightTraining"), durée moyenne. No distance / pace
    // because workouts don't run on a track ; effort is time-based.
    const workoutMin30 = last30workouts.reduce((s, a) => s + (Number(a.moving_time_s) || 0) / 60, 0);
    const workoutMin30Prev = prev30workouts.reduce((s, a) => s + (Number(a.moving_time_s) || 0) / 60, 0);
    const workoutMin7 = last7workouts.reduce((s, a) => s + (Number(a.moving_time_s) || 0) / 60, 0);
    const workoutCal30 = last30workouts.reduce((s, a) => s + (Number(a.calories) || 0), 0);
    const topWorkoutType = (() => {
      if (!last30workouts.length) return null;
      const counts = {};
      last30workouts.forEach(a => {
        const k = a.sport_type || "Workout";
        counts[k] = (counts[k] || 0) + 1;
      });
      return Object.entries(counts).sort((a, b) => b[1] - a[1])[0][0];
    })();
    const workoutDaysActive7 = new Set(
      last7workouts.map(a => (a.start_date || "").slice(0, 10)).filter(Boolean)
    ).size;

    return {
      today: {
        date: new Date(now).toISOString().slice(0, 10),
        weight: last ? last.weight : null,
        weight_delta_week: delta(last, w7, "weight"),
        weight_delta_month: delta(last, w30, "weight"),
        weight_delta_3m: delta(last, w90, "weight"),
        fat_pct: last ? last.fat_pct : null,
        fat_delta_month: delta(last, w30, "fat_pct"),
        muscle_kg: last ? last.muscle_kg : null,
        muscle_delta_month: delta(last, w30, "muscle_kg"),
        water_pct: last ? last.water_pct : null,
        weighed_at: hasWeight ? w[w.length - 1].measured_at : null,
      },
      week: {
        km: km_week,
        runs: last7runs.length,
        workouts: last7workouts.length,
        workout_minutes: Math.round(workoutMin7),
        sessions: last7.length,
        days_active: daysActiveThisWeek,
        streak,
        goal_km: 40,
      },
      month: {
        km: km_month,
        runs: last30runs.length,
        workouts: last30workouts.length,
        sessions: last30.length,
        pace_avg: +avgPace(last30runs).toFixed(2),
        workout_minutes: Math.round(workoutMin30),
        workout_minutes_prev: Math.round(workoutMin30Prev),
        workout_calories: Math.round(workoutCal30),
        workout_top_type: topWorkoutType,
        workout_days_active_7: workoutDaysActive7,
        km_prev,
        elev_m: Math.round(sumElev(last30runs)),
        calories: Math.round(sumCal(last30runs)),
      },
      year: {
        km: +sumKm(ytdRuns).toFixed(0),
        runs: ytdRuns.length,
      },
      weight_series: weightSeries,
      sessions,
      run_sessions: runSessions,
      workout_sessions: workoutSessions,
      records,
      goals: [],
      _has_weight: hasWeight,
      _has_runs: runs.length > 0,
      _has_workouts: workouts.length > 0,
      _sources_paused: FORME_SOURCES_EN_PAUSE,
      // Dernière activité réellement récoltée, quelle que soit sa date.
      // Sert à dater le bandeau sans le coder en dur : si la source repart,
      // il redevient juste tout seul.
      _last_activity_date: acts.length ? (acts[0].start_date || null) : null,
    };
  }

  // Steam CDN serves header images directly from appid — no Store API call
  // required. Used for every game cover in the gaming panel.
  function steamHeaderUrl(appid){
    return appid ? `https://shared.cloudflare.steamstatic.com/store_item_assets/steam/apps/${appid}/header.jpg` : null;
  }
  function steamLibraryUrl(appid){
    return appid ? `https://shared.cloudflare.steamstatic.com/store_item_assets/steam/apps/${appid}/library_600x900.jpg` : null;
  }

  // Build GAMING_PERSO_DATA shape from Steam tables.
  // Produces the shape that panel-gaming.jsx reads. Backlog/abandonnés/top
  // all-time n'existent plus comme sections (remplacées par la bibliothèque
  // à statuts, lot 2) : ne pas les recalculer ici, personne ne les lit.
  function transformGaming({ snapshot, stats, achievements, gameDetails }){
    const now = Date.now();
    const dayMs = 24 * 3600 * 1000;
    const statsArr = stats || [];
    const snap = snapshot || [];
    const ach = achievements || [];
    const details = gameDetails || [];
    const detailsByAppid = new Map(details.map(d => [d.appid, d]));
    const inRange = (d, days) => d && (new Date(d + "T00:00:00").getTime() >= now - days * dayMs);

    const minutes_7d = statsArr.filter(s => inRange(s.stat_date, 7)).reduce((a, s) => a + (Number(s.total_playtime_minutes) || 0), 0);
    const minutes_30d = statsArr.filter(s => inRange(s.stat_date, 30)).reduce((a, s) => a + (Number(s.total_playtime_minutes) || 0), 0);
    const ytdStart = new Date().getFullYear() + "-01-01";
    const minutes_ytd = statsArr.filter(s => s.stat_date >= ytdStart).reduce((a, s) => a + (Number(s.total_playtime_minutes) || 0), 0);
    const minutes_total_lib = snap.reduce((a, g) => a + (Number(g.playtime_forever_minutes) || 0), 0);

    const games_owned = snap.length;
    const games_played = snap.filter(g => (g.playtime_forever_minutes || 0) > 0).length;
    // Part des jeux possédés déjà lancés au moins une fois. S'appelait
    // « taux de complétion » jusqu'au 2026-11-24 : il ne mesure aucune fin.
    const launched_pct = games_owned > 0 ? Math.round((games_played / games_owned) * 100) : 0;
    // Jour du relevé affiché (le plus récent, pas forcément celui du jour).
    const snapshot_date = (snap[0] && snap[0].snapshot_date) || null;

    // ── Profils plateformes (Steam réel ; PSN/Xbox marqués non connectés)
    const profiles = [
      {
        platform: "Steam",
        id: "steam",
        handle: "Bibliothèque Steam",
        color: "#1b2838",
        accent: "#66c0f4",
        games_owned,
        games_played,
        hours_total: Math.round(minutes_total_lib / 60),
        achievements: ach.length,
        level: null,
        since: "2012",
      },
      {
        platform: "PlayStation",
        id: "psn",
        handle: "non connecté",
        color: "#003087",
        accent: "#0070cc",
        games_owned: 0,
        games_played: 0,
        hours_total: 0,
        trophies: { platinum: 0, gold: 0, silver: 0, bronze: 0 },
        level: null,
        since: "—",
        _placeholder: true,
      },
      {
        platform: "Xbox",
        id: "xbox",
        handle: "non connecté",
        color: "#107c10",
        accent: "#9bf00b",
        games_owned: 0,
        games_played: 0,
        hours_total: 0,
        achievements: 0,
        gamerscore: 0,
        level: null,
        since: "—",
        _placeholder: true,
      },
    ];

    // ── En cours : jeux Steam joués les 2 dernières semaines (top 4)
    const recentlyPlayed = snap
      .filter(g => (g.playtime_2weeks_minutes || 0) > 0)
      .sort((a, b) => (b.playtime_2weeks_minutes || 0) - (a.playtime_2weeks_minutes || 0))
      .slice(0, 4);

    const in_progress = recentlyPlayed.map(g => {
      const d = detailsByAppid.get(g.appid);
      const genre = (d && d.genres && d.genres[0]) || "Steam";
      const playedH = Math.round((g.playtime_forever_minutes || 0) / 60);
      const last2wH = ((g.playtime_2weeks_minutes || 0) / 60).toFixed(1);
      const headerUrl = steamHeaderUrl(g.appid);
      return {
        title: g.name || "—",
        platform: "PC",
        platform_id: "steam",
        genre,
        cover: headerUrl ? `center/cover no-repeat url("${headerUrl}"), #1b2838` : "#1b2838",
        cover_url: headerUrl,
        cover_accent: "#66c0f4",
        appid: g.appid,
        played_h: playedH,
        hltb_main: null,
        hltb_completionist: null,
        progress_pct: null,
        last_session: `${last2wH}h ces 14j`,
        note: `Jeu actif récemment — ${last2wH}h sur les 2 dernières semaines.`,
        status: "active",
      };
    });

    // ── Daily sessions 90 jours pour la courbe d'activité
    const daily_sessions = [];
    for (let i = 89; i >= 0; i--) {
      const d = new Date(now - i * dayMs);
      const iso = d.toISOString().slice(0, 10);
      const s = statsArr.find(x => x.stat_date === iso);
      daily_sessions.push({ date: iso, hours: +(((s?.total_playtime_minutes) || 0) / 60).toFixed(2) });
    }

    // ── Genres 30j depuis snapshot (playtime_2weeks) + game_details
    const GENRE_PALETTE = ["#3a1e2e", "#2a1e38", "#2a3d2e", "#3a2a1a", "#1a2a3a", "#2a1e2e", "#555"];
    const genreMin = new Map();
    snap.forEach(g => {
      const min2w = g.playtime_2weeks_minutes || 0;
      if (min2w <= 0) return;
      const d = detailsByAppid.get(g.appid);
      const genre = (d && d.genres && d.genres[0]) || "Autre";
      genreMin.set(genre, (genreMin.get(genre) || 0) + min2w);
    });
    const totalGenreMin = Array.from(genreMin.values()).reduce((a, x) => a + x, 0);
    const genres_30d = Array.from(genreMin.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 7)
      .map(([label, min], i) => ({
        label,
        share: totalGenreMin > 0 ? min / totalGenreMin : 0,
        hours: Math.round(min / 60),
        color: GENRE_PALETTE[i % GENRE_PALETTE.length],
      }));

    // ── Achievements récents (vide tant que la table est pas peuplée)
    const recent_achievements = ach.slice(0, 6).map(a => ({
      game: a.appid || "—",
      label: a.achievement_name || a.achievement_api_name || "—",
      type: "regular",
      rarity: null,
      date: relTime(a.unlocked_at),
    }));

    // ── Indicateurs de l'année. Sans barre de progression : l'« objectif
    // 500 h » et le « depuis 2012 » d'avant le 2026-11-24 étaient des
    // constantes de démonstration, réglées nulle part par l'utilisateur.
    const milestones = [
      {
        label: `Heures de jeu ${ytdStart.slice(0, 4)}`,
        value: `${Math.round(minutes_ytd / 60)}h`,
        sub: `${statsArr.filter(s => s.stat_date >= ytdStart).length} jours mesurés cette année`,
      },
      {
        label: "Bibliothèque Steam",
        value: String(games_owned),
        sub: `${games_owned - games_played} jamais lancé${games_owned - games_played > 1 ? "s" : ""} · ${launched_pct} % lancés`,
      },
      {
        label: "Heures cumulées Steam",
        value: `${Math.round(minutes_total_lib / 60).toLocaleString("fr-FR")}h`,
        sub: "toute la bibliothèque",
      },
      {
        label: "Achievements Steam",
        value: String(ach.length),
        sub: ach.length === 0 ? "table vide — phase D du pipeline" : "débloqués trackés",
      },
      {
        label: "Sessions 30j",
        value: `${Math.round(minutes_30d / 60)}h`,
        sub: `${statsArr.filter(s => inRange(s.stat_date, 30) && (s.total_playtime_minutes || 0) > 0).length} jours actifs`,
      },
    ];

    // ── Totals consolidés
    const totals = {
      hours_total: Math.round(minutes_total_lib / 60),
      games_owned,
      games_played,
      backlog_count: games_owned - games_played,
      wishlist_count: 0,
      last7: +(minutes_7d / 60).toFixed(1),
      last30: +(minutes_30d / 60).toFixed(1),
      ytd: +(minutes_ytd / 60).toFixed(1),
      launched_pct,
    };

    return {
      profiles,
      totals,
      in_progress,
      daily_sessions,
      genres_30d,
      recent_achievements,
      milestones,
      snapshot_date,
      _meta: {
        snapshot_count: snap.length,
        achievements_count: ach.length,
        game_details_count: details.length,
      },
    };
  }

  // Build VEILLE_DATA.feed from real articles. Keeps headline/actors/
  // prod_cases/trends from the fake (AI-curated content, no backend
  // pipeline yet). Feed is the main list users scan, so it MUST be real.
  // Shared actor-color palette + hash fn used across veille panels
  // when a source doesn't have a hand-picked brand color.
  const ACTOR_PALETTE = ["#c06443", "#4a7d5a", "#6b5b95", "#b27536", "#4b8d94", "#a84a63", "#5a7a8f", "#8c6d3f", "#786d5f", "#4f6d7a"];
  const nameHashColor = (name) => {
    let h = 0;
    for (const c of String(name || "")) h = ((h << 5) - h + c.charCodeAt(0)) | 0;
    return ACTOR_PALETTE[Math.abs(h) % ACTOR_PALETTE.length];
  };

  const SECTION_TO_TYPE = {
    updates: "Release", llm: "Release", agents: "Framework",
    energy: "Analyse", finserv: "Deal", tools: "Framework",
    biz: "Analyse", reg: "Régulation", papers: "Papier",
  };
  const SECTION_TO_ICON = {
    updates: "sparkles", llm: "sparkles", agents: "bot",
    energy: "sparkles", finserv: "bank", tools: "wrench",
    biz: "sparkles", reg: "scale", papers: "book",
  };
  // Sport feed transformer — same shape as veille, but category-first
  // (no "section" column on sport_articles, so we colour by discipline).
  const SPORT_CATEGORY_LABELS = {
    foot: "Football", rugby: "Rugby", cyclisme: "Cyclisme",
    tennis: "Tennis", natation: "Natation", esport: "E-sport",
  };
  const SPORT_CATEGORY_ICONS = {
    foot: "flag", rugby: "flag", cyclisme: "sparkles",
    tennis: "flag", natation: "sparkles", esport: "bot",
  };
  function normalizeSportSource(src){
    if (!src) return "—";
    if (src.startsWith("L'Equipe") || src.startsWith("L'Équipe")) return "L'Équipe";
    if (src.startsWith("RMC")) return "RMC Sport";
    return src;
  }
  function guessSportType(title){
    const t = (title || "").toLowerCase();
    if (/transfert|mercato|signe|signé|rejoint|quitt|prolonge/.test(t)) return "Transfert";
    if (/interview|confie|déclar|explique/.test(t)) return "Interview";
    if (/record|victoire|remporte|s['’]impose|bat\s|gagne|triomphe/.test(t)) return "Match";
    if (/bless|forfait|absent/.test(t)) return "Blessure";
    if (/analyse|décrypt|tactique/.test(t)) return "Analyse";
    return "Actu";
  }
  function transformSportFeed(articles){
    const readMap = getReadMap();
    return (articles || []).map(a => {
      const when = a.date_published || a.date_fetched || Date.now();
      const dateH = Math.max(0, Math.round((Date.now() - new Date(when).getTime()) / 3600000));
      return {
        id: a.id,
        actor: normalizeSportSource(a.source),
        category: a.category || "autre",
        type: guessSportType(a.title),
        date_h: dateH,
        date_label: relTime(when),
        title: a.title || "",
        summary: stripHtml(a.summary || "").slice(0, 260),
        tags: ["#" + (a.category || "sport")],
        unread: !readMap[a.id],
        starred: false,
        icon: SPORT_CATEGORY_ICONS[a.category] || "flag",
        url: a.url,
      };
    });
  }

  // Gaming feed transformer — same contract as transformSportFeed but with
  // gaming-specific category labels and icons.
  const GAMING_CATEGORY_LABELS = {
    releases: "Sorties récentes", upcoming: "À venir",
    esport: "E-sport", industry: "Industrie",
  };
  const GAMING_CATEGORY_ICONS = {
    releases: "sparkles", upcoming: "flag",
    esport: "bot", industry: "wrench",
  };
  function normalizeGamingSource(src){
    if (!src) return "—";
    if (src.startsWith("L'Equipe") || src.startsWith("L'Équipe")) return "L'Équipe E-sport";
    return src;
  }
  function guessGamingType(title){
    const t = (title || "").toLowerCase();
    if (/review|critique|test|verdict|note/.test(t)) return "Critique";
    if (/patch|update|mise à jour|hotfix/.test(t)) return "Patch";
    if (/trailer|teaser|showcase|direct/.test(t)) return "Trailer";
    if (/interview|explique|confie/.test(t)) return "Interview";
    if (/leak|leaked|fuite|rumeur|rumour/.test(t)) return "Rumeur";
    if (/acquires|acquisition|racheté|layoff|licenc/.test(t)) return "Deal";
    if (/sortie|release|launch|disponible|out now/.test(t)) return "Sortie";
    if (/annonce|announce|reveal|révél/.test(t)) return "Annonce";
    return "Actu";
  }
  function transformGamingFeed(articles){
    const readMap = getReadMap();
    return (articles || []).map(a => {
      const when = a.date_published || a.date_fetched || Date.now();
      const dateH = Math.max(0, Math.round((Date.now() - new Date(when).getTime()) / 3600000));
      return {
        id: a.id,
        actor: normalizeGamingSource(a.source),
        category: a.category || "releases",
        type: guessGamingType(a.title),
        date_h: dateH,
        date_label: relTime(when),
        title: a.title || "",
        summary: stripHtml(a.summary || "").slice(0, 260),
        tags: ["#" + (a.category || "gaming")],
        unread: !readMap[a.id],
        starred: false,
        icon: GAMING_CATEGORY_ICONS[a.category] || "flag",
        url: a.url,
      };
    });
  }

  // Anime / Cinéma / Séries feed transformer
  const ANIME_CATEGORY_LABELS = {
    released: "Sorties récentes", upcoming: "À venir prochainement",
    industry: "Industrie",
  };
  const ANIME_CATEGORY_ICONS = {
    released: "sparkles", upcoming: "flag", industry: "wrench",
  };
  function normalizeAnimeSource(src){
    if (!src) return "—";
    if (src.startsWith("AlloCiné")) return "AlloCiné";
    return src;
  }
  function guessAnimeType(title){
    const t = (title || "").toLowerCase();
    if (/review|critique|our verdict|test|recap/.test(t)) return "Critique";
    if (/trailer|teaser|bande[- ]annonce|first look/.test(t)) return "Trailer";
    if (/interview|confie|explique/.test(t)) return "Interview";
    if (/box[- ]office|audiences?|ratings|viewership/.test(t)) return "Audience";
    if (/acquires|acquisition|racheté|layoff|fermeture/.test(t)) return "Deal";
    if (/premiere|premiered|premier épisode|finale|episode \d+|épisode \d+/.test(t)) return "Diffusion";
    if (/announced|annonce|révélé|greenlit|renewed|delayed/.test(t)) return "Annonce";
    if (/sortie|release|launch|disponible|premieres|streaming now/.test(t)) return "Sortie";
    return "Actu";
  }
  function transformAnimeFeed(articles){
    const readMap = getReadMap();
    return (articles || []).map(a => {
      const when = a.date_published || a.date_fetched || Date.now();
      const dateH = Math.max(0, Math.round((Date.now() - new Date(when).getTime()) / 3600000));
      return {
        id: a.id,
        actor: normalizeAnimeSource(a.source),
        category: a.category || "released",
        type: guessAnimeType(a.title),
        date_h: dateH,
        date_label: relTime(when),
        title: a.title || "",
        summary: stripHtml(a.summary || "").slice(0, 260),
        tags: ["#" + (a.category || "anime")],
        unread: !readMap[a.id],
        starred: false,
        icon: ANIME_CATEGORY_ICONS[a.category] || "flag",
        url: a.url,
      };
    });
  }

  // News (actualités) feed transformer
  const NEWS_CATEGORY_LABELS = {
    paris: "Paris", france: "France", international: "International",
  };
  const NEWS_CATEGORY_ICONS = {
    paris: "flag", france: "flag", international: "sparkles",
  };
  function normalizeNewsSource(src){
    if (!src) return "—";
    if (src.startsWith("Le Parisien")) return "Le Parisien";
    if (src.startsWith("20 Minutes")) return "20 Minutes";
    if (src.startsWith("Le Monde")) return "Le Monde";
    if (src.startsWith("FranceInfo")) return "FranceInfo";
    if (src.startsWith("RFI")) return "RFI";
    return src;
  }
  function guessNewsType(title){
    const t = (title || "").toLowerCase();
    if (/interview|confie|explique|témoignage/.test(t)) return "Interview";
    if (/tribune|édito|éditorial|opinion|point de vue/.test(t)) return "Tribune";
    if (/analyse|décrypt|enquête|reportage/.test(t)) return "Analyse";
    if (/direct|en direct|suivez|minute par minute/.test(t)) return "Live";
    if (/annonce|déclare|confirme|assure/.test(t)) return "Annonce";
    return "Actu";
  }
  function transformNewsFeed(articles){
    const readMap = getReadMap();
    return (articles || []).map(a => {
      const when = a.date_published || a.date_fetched || Date.now();
      const dateH = Math.max(0, Math.round((Date.now() - new Date(when).getTime()) / 3600000));
      return {
        id: a.id,
        actor: normalizeNewsSource(a.source),
        category: a.category || "france",
        type: guessNewsType(a.title),
        date_h: dateH,
        date_label: relTime(when),
        title: a.title || "",
        summary: stripHtml(a.summary || "").slice(0, 260),
        tags: ["#" + (a.category || "actu")],
        unread: !readMap[a.id],
        starred: false,
        icon: NEWS_CATEGORY_ICONS[a.category] || "flag",
        url: a.url,
      };
    });
  }

  function transformVeilleFeed(articles){
    const readMap = getReadMap();
    return (articles || []).map(a => {
      const dateH = Math.max(0, Math.round((Date.now() - new Date(a.date_published || a.date_fetched || Date.now()).getTime()) / 3600000));
      return {
        id: a.id,
        actor: a.source || "—",
        type: SECTION_TO_TYPE[a.section] || "Analyse",
        date_h: dateH,
        date_label: relTime(a.date_published || a.date_fetched),
        title: a.title || "",
        summary: stripHtml(a.summary || "").slice(0, 260),
        tags: (a.tags || []).map(t => "#" + String(t).replace(/^#/, "")),
        unread: !readMap[a.id],
        starred: false,
        icon: SECTION_TO_ICON[a.section] || "sparkles",
        url: a.url,
      };
    });
  }

  // Build HISTORY_DATA.days + totals from real articles + daily_briefs.
  // Shape: { days: [{ iso, days_ago, day_label, week, articles, signals_rising,
  // intensity, pinned, macro, top, signals }], totals: {...} }
  // ─────────────────────────────────────────────────────────
  // transformStacks — builds the real STACKS_DATA shape from
  // articles volume (Gemini proxy) and get_stack_stats() RPC
  // (Supabase DB). GitHub stays with indicative placeholders
  // (no public API). Plus de service Claude : aucun pipeline
  // n'appelle l'API Anthropic depuis le retrait de l'analyse
  // hebdo (ADR-58).
  // ─────────────────────────────────────────────────────────
  function transformStacks({ articles30d, dbStats, todayArts, profileRows, gemUsage }){
    const now = new Date();
    const isoNow = now.toISOString();
    const monthKey = isoNow.slice(0, 7);

    // Relevés saisis à la main dans user_profile (espace stacks.*) : ce que
    // la console Google AI Studio montre et que son API n'expose pas.
    const profileKv = {};
    (profileRows || []).forEach(r => { if (r.key) profileKv[r.key] = r.value; });

    // Axe des 30 derniers jours (clé = date ISO), base des séries Gemini,
    // Supabase et GitHub.
    const seriesDays = [];
    for (let i = 29; i >= 0; i--) {
      const d = new Date(now); d.setDate(now.getDate() - i);
      seriesDays.push({ date: d.toISOString().slice(0, 10), value: 0 });
    }

    // ── GEMINI (real usage from gemini_api_calls if available, proxy fallback) ──
    const artsByDate = {};
    (articles30d || []).forEach(a => {
      const d = (a.fetch_date || a.date_fetched || "").slice(0, 10);
      if (!d) return;
      artsByDate[d] = (artsByDate[d] || 0) + 1;
    });
    // Real usage from gemini_api_calls (instrumented main.py).
    const gemReal = gemUsage && typeof gemUsage === "object" ? gemUsage : null;
    const gemRealSeries = (gemReal && Array.isArray(gemReal.series)) ? gemReal.series : [];
    const gemRealByDate = Object.fromEntries(gemRealSeries.map(s => [s.date, s]));
    const hasRealGem = gemRealSeries.length > 0;
    // Build 30-day series — real counts when available, 2× article proxy otherwise.
    const gemSeries = seriesDays.map(d => {
      const real = gemRealByDate[d.date];
      if (real) return { date: d.date, value: Number(real.calls) || 0, rate_limits: Number(real.rate_limits) || 0 };
      return { date: d.date, value: artsByDate[d.date] || 0 };
    });
    const gemToday = (todayArts || []).length;
    const gemMonth = Object.entries(artsByDate)
      .filter(([d]) => d.slice(0, 7) === monthKey)
      .reduce((s, [, v]) => s + v, 0);
    const gemCallsToday = gemReal && gemReal.today_calls != null
      ? Number(gemReal.today_calls)
      : (todayArts || []).length * 2;
    const gemRateLimitsToday = gemReal ? Number(gemReal.today_rate_limits || 0) : 0;
    const gemLastRateLimitAt = gemReal ? gemReal.last_rate_limit_at : null;
    const gemLimit = 1500; // Flash free tier req/day
    // Manual override from user_profile (Google AI Studio doesn't expose
    // usage via public API — user drops their observed numbers here).
    const gemManual = {
      rateLimitHit: profileKv["stacks.gemini_rate_limit_hit"] === "true",
      peakRpm: Number(profileKv["stacks.gemini_peak_rpm"] || NaN),
      peakRpmLimit: Number(profileKv["stacks.gemini_peak_rpm_limit"] || NaN),
      observedAt: profileKv["stacks.gemini_observed_at"] || null,
      modelLimited: profileKv["stacks.gemini_model_limited"] || null,
    };
    const hasGemManual = Number.isFinite(gemManual.peakRpm) && Number.isFinite(gemManual.peakRpmLimit);
    // Real rate limits in the last 24h trump everything.
    let gemStatus;
    if (gemRateLimitsToday > 0) {
      gemStatus = "critical";
    } else if (gemManual.rateLimitHit) {
      gemStatus = "critical";
    } else if (hasGemManual) {
      const pct = gemManual.peakRpm / gemManual.peakRpmLimit;
      gemStatus = pct >= 0.9 ? "critical" : pct >= 0.7 ? "warn" : "safe";
    } else {
      gemStatus = gemCallsToday >= gemLimit * 0.9 ? "critical"
        : gemCallsToday >= gemLimit * 0.7 ? "warn"
        : "safe";
    }
    const gemManualQuotas = [];
    if (hasRealGem) {
      gemManualQuotas.push({
        label: "Appels tracés · aujourd'hui (pipelines instrumentés)",
        unit: "calls",
        used: gemCallsToday,
        limit: null,
        raw_used: `${gemCallsToday} appels${gemRateLimitsToday > 0 ? ` · ${gemRateLimitsToday} rate-limited` : ""}`,
        type: "usage",
      });
      gemManualQuotas.push({
        label: "Total 30j · pipelines instrumentés",
        unit: "calls",
        used: Number(gemReal.total_calls || 0),
        limit: null,
        raw_used: `${Number(gemReal.total_calls || 0).toLocaleString("fr-FR")} appels · ${Number(gemReal.total_tokens || 0).toLocaleString("fr-FR")} tokens`,
        type: "usage",
      });
    }
    if (hasGemManual) {
      gemManualQuotas.push({
        label: "Pic RPM observé · " + (gemManual.modelLimited || "console"),
        unit: "req/min",
        used: gemManual.peakRpm,
        limit: gemManual.peakRpmLimit,
        raw_used: `${gemManual.peakRpm} / ${gemManual.peakRpmLimit}`,
        reset: gemManual.observedAt ? `relevé ${gemManual.observedAt}` : null,
        type: "rate",
        warn_above: 0.70,
        critical_above: 0.90,
      });
    }
    const gemini = {
      id: "gemini",
      service: "Gemini API",
      provider: "Google",
      plan: "Free tier",
      type: "free",
      color: "#4285f4",
      status: gemStatus,
      console_url: "https://aistudio.google.com/app/apikey",
      last_used: (articles30d && articles30d[0] && articles30d[0].fetch_date)
        ? relTime(articles30d[0].date_fetched || articles30d[0].fetch_date + "T06:00:00Z")
        : "—",
      manual_rate_limit: hasGemManual || gemManual.rateLimitHit ? {
        hit: gemManual.rateLimitHit,
        peak_rpm: gemManual.peakRpm,
        peak_rpm_limit: gemManual.peakRpmLimit,
        observed_at: gemManual.observedAt,
        model_limited: gemManual.modelLimited,
      } : null,
      quotas: [
        ...gemManualQuotas,
        {
          // Le libellé dit d'où vient le chiffre : il annonçait « proxy articles
          // × 2 » même quand le compteur réel répondait, et ne disait rien
          // quand il ne répondait pas.
          label: gemReal
            ? "Requêtes/jour · appels tracés par le pipeline"
            : "Requêtes/jour · estimation (articles × 2), compteur indisponible",
          unit: "req",
          used: gemCallsToday,
          limit: gemLimit,
          reset: "minuit Pacific",
          type: "daily",
          warn_above: 0.70,
          critical_above: 0.90,
        },
        {
          label: "Articles fetchés · aujourd'hui",
          unit: "articles",
          used: gemToday,
          limit: null,
          type: "usage",
        },
        {
          label: "Articles fetchés · mois",
          unit: "articles",
          used: gemMonth,
          limit: null,
          type: "usage",
        },
      ],
      breakdown: [
        { label: "gemini-2.5-flash-lite", note: "pipeline veille (main.py)", calls: gemCallsToday + " auj" },
        { label: "articles totaux · mois", calls: gemMonth + " articles" },
      ],
      series_30d: gemSeries,
      series_unit: hasRealGem ? "appels/jour" : "articles/jour",
      rate_limits: {},
      alerts: [
        ...(gemRateLimitsToday > 0 ? [{
          level: "critical",
          text: `${gemRateLimitsToday} rate limit(s) rencontré(s) aujourd'hui par nos pipelines Python (tracker interne).`,
        }] : []),
        ...(gemReal && gemReal.total_rate_limits > 0 && gemRateLimitsToday === 0 ? [{
          level: "warn",
          text: `${gemReal.total_rate_limits} rate limit(s) cumulé(s) sur 30 jours. Dernier : ${gemLastRateLimitAt ? relTime(gemLastRateLimitAt) : "—"}.`,
        }] : []),
        ...(gemManual.rateLimitHit && gemRateLimitsToday === 0 ? [{
          level: "critical",
          text: "Rate limit signalé manuellement sur " + (gemManual.modelLimited || "un modèle") + " (relevé " + (gemManual.observedAt || "—") + ").",
        }] : []),
        ...(gemStatus === "warn" && gemRateLimitsToday === 0 && !gemManual.rateLimitHit ? [{
          level: "warn",
          text: "Usage élevé (" + gemCallsToday + "/" + gemLimit + " req). OK pour aujourd'hui.",
        }] : []),
      ],
    };

    // ── SUPABASE (real DB stats from RPC) ─────────────────
    // Mesure indisponible (RPC en échec, droit retiré, réponse sans taille) :
    // statut « unknown » et « mesure indisponible », jamais un « 0 MB (sain) »
    // inventé. Jusqu'au 2026-11-24, un échec de get_stack_stats s'affichait
    // comme une base saine et vide.
    const dbBytesRaw = dbStats ? Number(dbStats.db_size_bytes) : NaN;
    const dbMeasured = Number.isFinite(dbBytesRaw) && dbBytesRaw > 0;
    const dbBytes = dbMeasured ? dbBytesRaw : 0;
    const dbMB = dbBytes / (1024 * 1024);
    const DB_LIMIT_MB = 500;
    const topTables = (dbMeasured && dbStats.top_tables) || [];
    const rowCounts = (dbMeasured && dbStats.row_counts) || {};
    const sbStatus = !dbMeasured ? "unknown"
      : dbMB > DB_LIMIT_MB * 0.90 ? "critical"
      : dbMB > DB_LIMIT_MB * 0.75 ? "warn"
      : "safe";
    const supabase = {
      id: "supabase",
      service: "Supabase",
      provider: "Supabase",
      plan: "Free tier",
      type: "free",
      color: "#3ecf8e",
      status: sbStatus,
      console_url: "https://supabase.com/dashboard/project/mrmgptqpflzyavdfqwwv",
      last_used: dbMeasured && dbStats.generated_at ? relTime(dbStats.generated_at)
        : dbMeasured ? "à l'instant" : "–",
      quotas: [
        dbMeasured ? {
          label: "Database size",
          unit: "MB",
          used: +dbMB.toFixed(1),
          limit: DB_LIMIT_MB,
          type: "storage",
          warn_above: 0.75,
          critical_above: 0.90,
        } : {
          // Pas de barre (type info) : une jauge à 0 % serait un chiffre faux.
          label: "Database size",
          unit: "",
          used: null,
          limit: null,
          raw_used: "mesure indisponible",
          type: "info",
        },
        {
          label: "Monthly Active Users",
          unit: "MAU",
          used: 1,
          limit: 50000,
          reset: "1er du mois",
          type: "monthly",
        },
        // Sans mesure, « 0 rows » serait un chiffre faux : la ligne disparaît.
        ...(dbMeasured ? [{
          label: "Articles · rows",
          unit: "rows",
          used: rowCounts.articles || 0,
          limit: null,
          type: "usage",
        }] : []),
      ],
      breakdown: topTables.slice(0, 8).map(t => ({
        label: t.table_name,
        size_mb: +(t.size_bytes / (1024 * 1024)).toFixed(2),
        rows: (t.estimated_rows || 0).toLocaleString("fr-FR"),
      })),
      // Série vide sans mesure : le panneau masque alors la tendance.
      series_30d: dbMeasured ? seriesDays.map(d => ({ ...d, value: +(dbMB / 30).toFixed(3) })) : [], // flat proxy
      series_unit: "MB (snapshot)",
      rate_limits: {},
      alerts: !dbMeasured
        ? [{ level: "info", text: "Taille de la base : mesure indisponible (la lecture des statistiques a échoué). Rien ne permet de dire qu'elle est saine." }]
        : sbStatus === "critical"
        ? [{ level: "critical", text: "DB à " + Math.round((dbMB / DB_LIMIT_MB) * 100) + "% du free tier. Penser purge ou Pro." }]
        : sbStatus === "warn"
        ? [{ level: "warn", text: "DB à " + Math.round((dbMB / DB_LIMIT_MB) * 100) + "% du free tier." }]
        : [],
    };

    // ── GITHUB (indicatif — pas d'API publique gratuite) ──
    const github = {
      id: "github",
      service: "GitHub",
      provider: "GitHub",
      plan: "Free",
      type: "free",
      color: "#1f1f1f",
      status: "safe",
      console_url: "https://github.com/settings/billing/summary",
      last_used: "—",
      quotas: [
        { label: "Actions · minutes (free tier)", unit: "min", used: 0, limit: 2000, reset: "1er du mois", type: "monthly", warn_above: 0.70, critical_above: 0.90 },
        { label: "Storage packages", unit: "GB", used: 0, limit: 0.5, type: "storage" },
      ],
      breakdown: [
        { label: "jarvis-cockpit", note: "repo principal — valeurs indicatives" },
      ],
      series_30d: seriesDays.map(d => ({ ...d, value: 0 })),
      series_unit: "min/jour",
      rate_limits: {},
      alerts: [{ level: "info", text: "Pas d'API publique pour lire l'usage Actions — à vérifier dans github.com/settings/billing." }],
    };

    const services = [gemini, supabase, github];
    const critical_count = services.filter(s => s.status === "critical").length;
    const warn_count = services.filter(s => s.status === "warn").length;
    const safe_count = services.filter(s => s.status === "safe").length;
    const unknown_count = services.filter(s => s.status === "unknown").length;
    const paid_count = services.filter(s => s.type === "paid").length;
    const free_count = services.filter(s => s.type === "free").length;
    // Seules les alertes qui demandent un geste se comptent : l'information
    // statique du bloc GitHub affichait « 1 alerte active » à vie.
    const total_alerts = services.reduce((a, s) =>
      a + ((s.alerts || []).filter(al => al.level === "critical" || al.level === "warn").length), 0);
    const critical_alerts = services.reduce((a, s) => a + (s.alerts?.filter(al => al.level === "critical").length || 0), 0);

    return {
      today: isoNow.slice(0, 10),
      services,
      totals: {
        services_count: services.length,
        paid_count,
        free_count,
        critical_count,
        warn_count,
        safe_count,
        unknown_count,
        total_alerts,
        critical_alerts,
      },
      hero_sub: buildStacksHeroSub({ supabase, gemini, dbMB, DB_LIMIT_MB }),
    };
  }

  function buildStacksHeroSub({ supabase, gemini, dbMB, DB_LIMIT_MB }){
    const bits = [];
    if (supabase.status === "unknown") bits.push("Supabase DB : mesure indisponible");
    else if (supabase.status === "critical") bits.push("Supabase à " + Math.round((dbMB / DB_LIMIT_MB) * 100) + "% du free tier");
    else if (supabase.status === "warn") bits.push("Supabase DB " + dbMB.toFixed(0) + " MB / " + DB_LIMIT_MB);
    else bits.push("Supabase DB " + dbMB.toFixed(0) + " MB / " + DB_LIMIT_MB + " (sain)");

    if (gemini.status !== "safe") bits.push("Gemini sous pression");

    return bits.join(", ") + ".";
  }

  function transformHistory(articles, briefs, extras){
    const DAYS_FR = ["Dimanche","Lundi","Mardi","Mercredi","Jeudi","Vendredi","Samedi"];
    const MONTHS_FR = ["janvier","février","mars","avril","mai","juin","juillet","août","septembre","octobre","novembre","décembre"];
    const MONTHS_SHORT = ["janv.","févr.","mars","avr.","mai","juin","juil.","août","sept.","oct.","nov.","déc."];
    const fmtLong = (d) => `${DAYS_FR[d.getDay()]} ${d.getDate()} ${MONTHS_FR[d.getMonth()]} ${d.getFullYear()}`;
    const fmtDayLabel = (d) => `${DAYS_FR[d.getDay()]} ${d.getDate()} ${MONTHS_FR[d.getMonth()]}`;
    const fmtShort = (d) => `${d.getDate()} ${MONTHS_SHORT[d.getMonth()]}`;
    // Group by date
    const byDate = {};
    (articles || []).forEach(a => {
      const d = a.fetch_date;
      if (!d) return;
      if (!byDate[d]) byDate[d] = [];
      byDate[d].push(a);
    });
    const briefByDate = {};
    (briefs || []).forEach(b => {
      const d = (b.date || b.created_at || "").slice(0, 10);
      if (d) briefByDate[d] = b;
    });
    // Aggregate usage_events per day (actions) if provided
    const actionsByDate = {};
    const ACTION_LABELS = {
      link_clicked: "Article consulté",
      pipeline_triggered: "Pipeline déclenché",
      search_performed: "Recherche effectuée",
      section_opened: null, // too noisy
      error_shown: null,
    };
    ((extras && extras.usageEvents) || []).forEach(ev => {
      const d = (ev.ts || "").slice(0, 10);
      if (!d) return;
      const label = ACTION_LABELS[ev.event_type];
      if (label) {
        if (!actionsByDate[d]) actionsByDate[d] = new Set();
        actionsByDate[d].add(label);
      }
    });
    // Signal counts per week (used by signals_rising indicator)
    const risingByWeek = {};
    ((extras && extras.signals) || []).forEach(s => {
      const wk = (s.week_start || "").slice(0, 10);
      if (!wk) return;
      if (s.trend === "rising" || s.trend === "new") {
        risingByWeek[wk] = (risingByWeek[wk] || 0) + 1;
      }
    });
    const pinnedSet = readPinnedHistoryDays();
    const today = new Date(); today.setHours(0,0,0,0);
    const isoToday = today.toISOString().slice(0,10);
    // Determine a dynamic intensity threshold based on the distribution.
    // "pic" = top quartile days, "calme" = bottom quartile, rest = normal.
    const counts = [];
    for (let i = 0; i < 60; i++) {
      const d = new Date(today); d.setDate(today.getDate() - i);
      counts.push((byDate[d.toISOString().slice(0,10)] || []).length);
    }
    const sortedCounts = [...counts].filter(c => c > 0).sort((a,b) => a-b);
    const p75 = sortedCounts.length ? sortedCounts[Math.floor(sortedCounts.length * 0.75)] : 12;
    const p25 = sortedCounts.length ? sortedCounts[Math.floor(sortedCounts.length * 0.25)] : 2;
    function classify(count) {
      if (count === 0) return "calme";
      if (count >= Math.max(p75, 6)) return "pic";
      if (count <= Math.max(p25, 1)) return "calme";
      return "normal";
    }
    // Last 60 days
    const days = [];
    let streak = 0, stillStreak = true, totalArticles = 0, totalActions = 0;
    let peakDay = null;
    for (let i = 0; i < 60; i++) {
      const d = new Date(today); d.setDate(today.getDate() - i);
      const iso = d.toISOString().slice(0,10);
      const arts = byDate[iso] || [];
      const count = arts.length;
      totalArticles += count;
      if (stillStreak) { if (count > 0) streak++; else if (i > 0) stillStreak = false; }
      const brief = briefByDate[iso];
      // Deuxième copie du score fabriqué `94 - idx * 6`, retirée avec la
      // première (cf. buildTop). Pour les jours antérieurs à daily_picks il
      // n'existe aucune sélection raisonnée à afficher : ces trois articles
      // sont les premiers du jour, rien de plus, et l'UI ne prétend plus
      // l'inverse. Le libellé de section est au moins exact.
      const top = arts.slice(0, 3).map((a, idx) => ({
        rank: idx + 1,
        source: a.source || "—",
        section: a.section || "",
        title: a.title || "",
        url: a.url,
        _id: a.id,
      }));
      const dow = d.getDay();
      const isWeekend = dow === 0 || dow === 6;
      const intensity = classify(count);
      const actions = actionsByDate[iso] ? Array.from(actionsByDate[iso]) : [];
      const weekStart = (function(){
        const t = new Date(d);
        const day = (t.getDay() + 6) % 7; // Monday=0
        t.setDate(t.getDate() - day);
        return t.toISOString().slice(0,10);
      })();
      // Signals for the day: take week signals (signal_tracking is per-week)
      const daySignals = ((extras && extras.signals) || [])
        .filter(s => (s.week_start || "").slice(0,10) === weekStart)
        .slice(0, 5)
        .map(s => ({
          name: s.term,
          count: s.mention_count || 0,
          delta: s.delta != null ? s.delta : 0,
        }));
      const dayEntry = {
        iso,
        days_ago: i,
        dow,
        is_weekend: isWeekend,
        day_label: fmtDayLabel(d),
        short_label: fmtShort(d),
        long: fmtLong(d),
        week: "S" + String(isoWeek(d)).padStart(2, "0"),
        articles: count,
        signals_rising: risingByWeek[weekStart] || 0,
        intensity,
        pinned: pinnedSet.has(iso),
        reading_time: intensity === "pic" ? "6 min" : intensity === "calme" ? "1 min" : "4 min",
        macro: (function(){
          let t = top[0]?.title || "Pas de brief pour ce jour";
          let b = arts.length ? arts.length + " articles ce jour-là." : "Pas d'activité consignée.";
          if (brief?.brief_html) {
            const h = brief.brief_html;
            const tm = h.match(/<(?:h1|h2)[^>]*>([\s\S]*?)<\/(?:h1|h2)>/i);
            if (tm) t = stripHtml(tm[1]).trim();
            const pm = h.match(/<p[^>]*>([\s\S]*?)<\/p>/i);
            if (pm) b = stripHtml(pm[1]).trim().slice(0, 280);
            else b = stripHtml(h).slice(0, 280);
          }
          return { title: t, body: b, tag: (top[0]?.section || "veille").toLowerCase() };
        })(),
        top,
        signals: daySignals,
        actions,
      };
      totalActions += actions.length;
      if (!peakDay || count > peakDay.articles) peakDay = dayEntry;
      days.push(dayEntry);
    }
    if (!peakDay) peakDay = days[0];
    return {
      days,
      totals: {
        total_days: days.length,
        total_articles: totalArticles,
        total_actions: totalActions,
        streak_days: streak,
        peak_day: peakDay,
      },
    };
  }

  // ─── Pinned history days (localStorage) ──────────────────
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
  // Expose for panels
  window.cockpitHistoryPins = { read: readPinnedHistoryDays, toggle: togglePinnedHistoryDay };

  // Lazy panel data — returns the raw rows AND mutates the matching
  // window.*_DATA global so the React panel sees real data on render.
  async function loadPanel(id){
    const raw = window.__COCKPIT_RAW || {};
    switch (id) {
      case "updates": {
        const articles = await T2.veille();
        if (window.VEILLE_DATA) {
          // Always replace feed, even when empty — prevents stale fake
          // content from persisting when the Supabase corpus is empty.
          window.VEILLE_DATA.feed = transformVeilleFeed(articles);

          // Hero headline: patch with the freshest article so CTAs point
          // to a real URL + id. Only touched when we actually have articles.
          const fresh = articles[0];
          if (fresh) {
            window.VEILLE_DATA.headline = {
              ...(window.VEILLE_DATA.headline || {}),
              kicker: "Release · " + relTime(fresh.date_published),
              actor: fresh.source || "—",
              version: fresh.title || "",
              tagline: stripHtml(fresh.summary || "").slice(0, 120),
              body: stripHtml(fresh.summary || "").slice(0, 320),
              tags: (fresh.tags || []).map(t => "#" + String(t).replace(/^#/, "")),
              url: fresh.url || null,
              id: fresh.id || null,
            };
          }

          // Dynamic actors — aggregate by source over the 30-day corpus.
          // Replaces the hardcoded actor list with real sources + momentum
          // computed as 7d volume vs 30d weekly average.
          const bySource = {};
          articles.forEach(a => {
            const src = a.source || "—";
            if (!bySource[src]) bySource[src] = { count: 0, count7d: 0, count1d: 0, latest: null };
            bySource[src].count++;
            const whenMs = new Date(a.date_published || a.date_fetched || Date.now()).getTime();
            const ageH = (Date.now() - whenMs) / 3600000;
            if (ageH <= 168) bySource[src].count7d++;
            if (ageH <= 24) bySource[src].count1d++;
            if (!bySource[src].latest || whenMs > bySource[src].latest.when) {
              bySource[src].latest = { when: whenMs, title: a.title || "", url: a.url || null };
            }
          });
          const dynamicActors = Object.entries(bySource)
            .sort((a, b) => b[1].count - a[1].count)
            .slice(0, 12)
            .map(([name, st]) => {
              const rate30d = st.count / 4.3;
              const delta = Math.round(st.count7d - rate30d);
              return {
                id: name.toLowerCase().replace(/\s+/g, "-"),
                name,
                mark: name.charAt(0).toUpperCase(),
                color: nameHashColor(name),
                followed: true,
                last_activity: st.latest ? relTime(new Date(st.latest.when).toISOString()) : "—",
                last_title: st.latest?.title || "",
                momentum: delta > 0 ? `+${delta} vs rythme moyen` : delta < 0 ? `${delta} vs rythme moyen` : "rythme stable",
                pulse: [1, 1, 1, 1, 1, 1, Math.max(1, Math.round(st.count7d / 2)), Math.max(1, st.count7d)],
              };
            });
          if (dynamicActors.length > 0) {
            window.VEILLE_DATA.actors = dynamicActors;
          }

          // Trends from signal_tracking (already loaded in Tier 1 → raw).
          // Maps the top 6 tracked terms to the panel's trend shape.
          const sigRaw = (window.__COCKPIT_RAW || {}).signals || [];
          if (sigRaw.length > 0) {
            const byTerm = {};
            sigRaw.forEach(s => {
              if (!byTerm[s.term] || (byTerm[s.term].week_start || "") < (s.week_start || "")) byTerm[s.term] = s;
            });
            const STATUS_MAP = { new: "new", rising: "rising", stable: "stable", declining: "debated" };
            const topSignals = Object.values(byTerm)
              .sort((a, b) => (b.mention_count || 0) - (a.mention_count || 0))
              .slice(0, 6);
            window.VEILLE_DATA.trends = topSignals.map((s, i) => {
              let hist = s.history;
              if (typeof hist === "string") { try { hist = JSON.parse(hist); } catch { hist = null; } }
              const pulse = Array.isArray(hist) && hist.length
                ? hist.slice(-8).map(h => Number(typeof h === "object" ? (h.mentions || h.count || 0) : h) || 0)
                : [0, 0, 0, 0, 0, 0, 0, s.mention_count || 0];
              return {
                id: (s.term || `trend-${i}`).toLowerCase().replace(/\s+/g, "-"),
                kicker: s.category || "Signal faible",
                label: s.term || "—",
                status: STATUS_MAP[s.trend] || "stable",
                summary: s.context || `Mentionné ${s.mention_count || 0}× cette semaine.`,
                momentum: s.delta != null && s.delta !== 0
                  ? (s.delta > 0 ? `+${s.delta} vs S-1` : `${s.delta} vs S-1`)
                  : "stable",
                articles_count: s.mention_count || 0,
                pulse,
                actors_involved: [],
              };
            });
          }
        }
        return { articles };
      }
      case "claude": {
        const articles = await T2.claude();
        if (window.CLAUDE_DATA) {
          window.CLAUDE_DATA.feed = transformVeilleFeed(articles);
          const fresh = articles[0];
          const now = Date.now();
          const ageH = a => {
            const t = new Date(a.date_published || a.date_fetched || 0).getTime();
            return (now - t) / 3600000;
          };
          const last24h = articles.filter(a => ageH(a) <= 24).length;
          const last7d = articles.filter(a => ageH(a) <= 24 * 7).length;
          const bySource = {};
          articles.forEach(a => {
            const src = a.source || "—";
            bySource[src] = (bySource[src] || 0) + 1;
          });
          const topSourceEntry = Object.entries(bySource).sort((a, b) => b[1] - a[1])[0];
          const topSource = topSourceEntry ? topSourceEntry[0] : "—";
          const sourcesN = Object.keys(bySource).length;

          if (fresh) {
            window.CLAUDE_DATA.headline = {
              ...(window.CLAUDE_DATA.headline || {}),
              kicker: (fresh.source || "Anthropic") + " · " + (relTime(fresh.date_published || fresh.date_fetched) || "récent"),
              actor: fresh.source || "Anthropic",
              version: fresh.title || "",
              tagline: stripHtml(fresh.summary || "").slice(0, 140),
              body: stripHtml(fresh.summary || "").slice(0, 320) || fresh.title || "",
              metrics: [
                { label: "Releases 24h", value: String(last24h), delta: last24h ? "+" + last24h : "=" },
                { label: "Releases 7j",  value: String(last7d),  delta: "=" },
                { label: "Top source",   value: topSource,       delta: topSourceEntry ? "+" + topSourceEntry[1] : "=" },
                { label: "Sources",      value: String(sourcesN), delta: "=" },
              ],
              tags: ["#claude", "#anthropic"],
              url: fresh.url || null,
              id: fresh.id || null,
            };
          }

          // Actors = chaque source (anthropic.com + 5 repos GitHub).
          // Pulse = volume 7j par source pour visualiser le rythme de release.
          const srcMap = new Map();
          articles.forEach(a => {
            const name = a.source || "—";
            if (!srcMap.has(name)) {
              srcMap.set(name, {
                id: name.toLowerCase().replace(/\W+/g, "-"),
                name,
                mark: name.split(/[\s.]/).map(w => w[0]).filter(Boolean).join("").slice(0, 2).toUpperCase(),
                color: nameHashColor(name),
                followed: true,
                last_activity: relTime(a.date_published || a.date_fetched),
                last_title: a.title || "",
                momentum: "",
                pulse: [0, 0, 0, 0, 0, 0, 0, 0],
                note: "",
              });
            }
            if (ageH(a) <= 24 * 7) srcMap.get(name).pulse[7]++;
          });
          window.CLAUDE_DATA.actors = Array.from(srcMap.values())
            .sort((a, b) => (b.pulse[7] || 0) - (a.pulse[7] || 0));

          // Trends = top sources sur 7j, vues comme "axes de release".
          window.CLAUDE_DATA.trends = Array.from(srcMap.values())
            .map(s => ({
              id: "tc-" + s.id,
              label: s.name,
              kicker: "Source",
              momentum: s.pulse[7] + " release" + (s.pulse[7] > 1 ? "s" : "") + " · 7j",
              pulse: s.pulse,
              articles_count: s.pulse[7],
              summary: s.pulse[7] + " sortie" + (s.pulse[7] > 1 ? "s" : "") + " côté " + s.name + " cette semaine.",
              actors_involved: [],
              status: s.pulse[7] >= 3 ? "rising" : s.pulse[7] >= 1 ? "stable" : "new",
            }))
            .filter(t => t.articles_count > 0)
            .sort((a, b) => b.articles_count - a.articles_count);
        }
        return { articles };
      }
      case "sport": {
        const articles = await T2.sport();
        if (window.SPORT_DATA) {
          // Always replace feed even when empty — avoids stale fake content
          window.SPORT_DATA.feed = transformSportFeed(articles);
          const fresh = articles[0];
          // KPIs: volume 24h / 7j, top discipline (7j), distinct sources.
          const now = Date.now();
          const ageH = a => {
            const t = new Date(a.date_published || a.date_fetched || 0).getTime();
            return (now - t) / 3600000;
          };
          const last24h = articles.filter(a => ageH(a) <= 24).length;
          const last7d = articles.filter(a => ageH(a) <= 24 * 7);
          const catCounts7d = {};
          last7d.forEach(a => {
            const k = a.category || "autre";
            catCounts7d[k] = (catCounts7d[k] || 0) + 1;
          });
          const topCatEntry = Object.entries(catCounts7d).sort((a, b) => b[1] - a[1])[0];
          const topCat = topCatEntry ? (SPORT_CATEGORY_LABELS[topCatEntry[0]] || topCatEntry[0]) : "—";
          const topCatCount = topCatEntry ? topCatEntry[1] : 0;
          const sourcesN = new Set(articles.map(a => normalizeSportSource(a.source))).size;
          if (fresh) {
            const freshLabel = SPORT_CATEGORY_LABELS[fresh.category] || fresh.category || "Sport";
            window.SPORT_DATA.headline = {
              ...(window.SPORT_DATA.headline || {}),
              kicker: freshLabel + " · " + (relTime(fresh.date_published || fresh.date_fetched) || "récent"),
              actor: normalizeSportSource(fresh.source),
              version: freshLabel,
              tagline: fresh.title || "",
              body: stripHtml(fresh.summary || "").slice(0, 320) || fresh.title || "",
              metrics: [
                { label: "Articles 24h", value: String(last24h), delta: last24h ? "+" + last24h : "=" },
                { label: "Articles 7j", value: String(last7d.length), delta: "=" },
                { label: "Top discipline", value: topCat, delta: topCatCount ? "+" + topCatCount : "=" },
                { label: "Sources", value: String(sourcesN), delta: "=" },
              ],
              tags: ["#sport", "#" + (fresh.category || "actu")],
            };
          }
          // Build actors from unique normalised sources. Hand-picked brand
          // colors for known sources; hash-derived fallback for the rest.
          const SPORT_SOURCE_COLORS = {
            "L'Équipe": "#e4002b",
            "RMC Sport": "#004080",
            "Millenium": "#ff6600",
            "Cyclism'Actu": "#0a8a4c",
          };
          const srcMap = new Map();
          articles.forEach(a => {
            const name = normalizeSportSource(a.source);
            if (!srcMap.has(name)) {
              srcMap.set(name, {
                id: name.toLowerCase().replace(/\W+/g, "-"),
                name,
                mark: name.split(/\s+/).map(w => w[0]).join("").slice(0, 2).toUpperCase(),
                color: SPORT_SOURCE_COLORS[name] || nameHashColor(name),
                followed: true,
                last_activity: relTime(a.date_published || a.date_fetched),
                last_title: a.title || "",
                momentum: "",
                pulse: [0, 0, 0, 0, 0, 0, 0, 0],
                note: "",
              });
            }
            const actor = srcMap.get(name);
            actor.pulse[7] = (actor.pulse[7] || 0) + 1;
          });
          window.SPORT_DATA.actors = Array.from(srcMap.values());
          // Trends = one pseudo-trend per discipline, weighted by volume.
          const byCategory = {};
          articles.forEach(a => {
            const k = a.category || "autre";
            byCategory[k] = (byCategory[k] || 0) + 1;
          });
          window.SPORT_DATA.trends = Object.entries(byCategory)
            .map(([cat, count]) => ({
              id: "tsp-" + cat,
              label: SPORT_CATEGORY_LABELS[cat] || cat,
              kicker: "Discipline",
              momentum: count + " articles · 30j",
              pulse: [0, 0, 0, 0, 0, 0, 0, count],
              articles_count: count,
              summary: count + " articles récents en " + (SPORT_CATEGORY_LABELS[cat] || cat) + ".",
              actors_involved: [],
              status: count >= 20 ? "rising" : count >= 10 ? "stable" : "new",
            }))
            .sort((a, b) => b.articles_count - a.articles_count);
          // Dynamic category pills — auto-detected from corpus. Replaces
          // the hardcoded list in app.jsx for filter pills + colors.
          const SPORT_CATEGORY_COLORS = {
            foot:     "#004170",
            esport:   "#0ac7ff",
            rugby:    "#1a3a6c",
            cyclisme: "#d8a93a",
            tennis:   "#b3491a",
            natation: "#e67040",
          };
          window.SPORT_DATA.categories = Object.entries(byCategory)
            .sort((a, b) => b[1] - a[1])
            .map(([id]) => ({
              id,
              label: SPORT_CATEGORY_LABELS[id] || id,
              color: SPORT_CATEGORY_COLORS[id] || "#888",
            }));
        }
        return { articles };
      }
      case "gaming_news": {
        const articles = await T2.gaming_news();
        if (window.GAMING_DATA) {
          // Always replace feed even when empty — avoids stale fake content
          window.GAMING_DATA.feed = transformGamingFeed(articles);
        }
        if (window.GAMING_DATA && articles.length) {
          const fresh = articles[0];
          const now = Date.now();
          const ageH = a => {
            const t = new Date(a.date_published || a.date_fetched || 0).getTime();
            return (now - t) / 3600000;
          };
          const last24h = articles.filter(a => ageH(a) <= 24).length;
          const last7d = articles.filter(a => ageH(a) <= 24 * 7);
          const catCounts7d = {};
          last7d.forEach(a => {
            const k = a.category || "releases";
            catCounts7d[k] = (catCounts7d[k] || 0) + 1;
          });
          const topCatEntry = Object.entries(catCounts7d).sort((a, b) => b[1] - a[1])[0];
          const topCat = topCatEntry ? (GAMING_CATEGORY_LABELS[topCatEntry[0]] || topCatEntry[0]) : "—";
          const topCatCount = topCatEntry ? topCatEntry[1] : 0;
          const sourcesN = new Set(articles.map(a => normalizeGamingSource(a.source))).size;
          if (fresh) {
            const freshLabel = GAMING_CATEGORY_LABELS[fresh.category] || fresh.category || "Gaming";
            window.GAMING_DATA.headline = {
              ...(window.GAMING_DATA.headline || {}),
              kicker: freshLabel + " · " + (relTime(fresh.date_published || fresh.date_fetched) || "récent"),
              actor: normalizeGamingSource(fresh.source),
              version: freshLabel,
              tagline: fresh.title || "",
              body: stripHtml(fresh.summary || "").slice(0, 320) || fresh.title || "",
              metrics: [
                { label: "Articles 24h", value: String(last24h), delta: last24h ? "+" + last24h : "=" },
                { label: "Articles 7j", value: String(last7d.length), delta: "=" },
                { label: "Top rubrique", value: topCat, delta: topCatCount ? "+" + topCatCount : "=" },
                { label: "Sources", value: String(sourcesN), delta: "=" },
              ],
              tags: ["#gaming", "#" + (fresh.category || "actu")],
            };
          }
          // Actors = sources. Hand-picked brand colors for known sources;
          // hash fallback for the rest (no more uniform #555).
          const GAMING_SOURCE_COLORS = {
            "JeuxVideo.com": "#e60000",
            "Gamekult": "#f26522",
            "ActuGaming": "#2d9cdb",
            "IGN": "#bf1e2d",
            "Eurogamer": "#7700bb",
            "PC Gamer": "#af1e23",
            "GamesIndustry.biz": "#222",
            "Dexerto": "#ff6600",
            "L'Équipe E-sport": "#e4002b",
          };
          const srcMap = new Map();
          articles.forEach(a => {
            const name = normalizeGamingSource(a.source);
            if (!srcMap.has(name)) {
              srcMap.set(name, {
                id: name.toLowerCase().replace(/\W+/g, "-"),
                name,
                mark: name.split(/[\s.]/).map(w => w[0]).filter(Boolean).join("").slice(0, 2).toUpperCase(),
                color: GAMING_SOURCE_COLORS[name] || nameHashColor(name),
                followed: true,
                last_activity: relTime(a.date_published || a.date_fetched),
                last_title: a.title || "",
                momentum: "",
                pulse: [0, 0, 0, 0, 0, 0, 0, 0],
                note: "",
              });
            }
            srcMap.get(name).pulse[7]++;
          });
          window.GAMING_DATA.actors = Array.from(srcMap.values());
          // Dynamic category pills — auto-detected from corpus. Color
          // map kept here so adding a new pipeline category is just one
          // entry. Replaces the hardcoded list in app.jsx.
          const GAMING_CATEGORY_COLORS = {
            releases: "#3a2a1a",
            upcoming: "#006fcd",
            esport:   "#d13639",
            industry: "#555",
          };
          const byCategoryAll = {};
          articles.forEach(a => {
            const k = a.category || "releases";
            byCategoryAll[k] = (byCategoryAll[k] || 0) + 1;
          });
          window.GAMING_DATA.categories = Object.entries(byCategoryAll)
            .sort((a, b) => b[1] - a[1])
            .map(([id]) => ({
              id,
              label: GAMING_CATEGORY_LABELS[id] || id,
              color: GAMING_CATEGORY_COLORS[id] || "#888",
            }));
          // Trends = one per rubrique.
          window.GAMING_DATA.trends = Object.entries(catCounts7d)
            .map(([cat, count]) => ({
              id: "tg-" + cat,
              label: GAMING_CATEGORY_LABELS[cat] || cat,
              kicker: "Rubrique",
              momentum: count + " articles · 7j",
              pulse: [0, 0, 0, 0, 0, 0, 0, count],
              articles_count: count,
              summary: count + " articles récents en " + (GAMING_CATEGORY_LABELS[cat] || cat) + ".",
              actors_involved: [],
              status: count >= 15 ? "rising" : count >= 8 ? "stable" : "new",
            }))
            .sort((a, b) => b.articles_count - a.articles_count);
        }
        return { articles };
      }
      case "anime": {
        const articles = await T2.anime();
        if (window.ANIME_DATA) {
          // Always replace feed even when empty — avoids stale fake content
          window.ANIME_DATA.feed = transformAnimeFeed(articles);
        }
        if (window.ANIME_DATA && articles.length) {
          const fresh = articles[0];
          const now = Date.now();
          const ageH = a => {
            const t = new Date(a.date_published || a.date_fetched || 0).getTime();
            return (now - t) / 3600000;
          };
          const last24h = articles.filter(a => ageH(a) <= 24).length;
          const last7d = articles.filter(a => ageH(a) <= 24 * 7);
          const catCounts7d = {};
          last7d.forEach(a => {
            const k = a.category || "released";
            catCounts7d[k] = (catCounts7d[k] || 0) + 1;
          });
          const topCatEntry = Object.entries(catCounts7d).sort((a, b) => b[1] - a[1])[0];
          const topCat = topCatEntry ? (ANIME_CATEGORY_LABELS[topCatEntry[0]] || topCatEntry[0]) : "—";
          const topCatCount = topCatEntry ? topCatEntry[1] : 0;
          const sourcesN = new Set(articles.map(a => normalizeAnimeSource(a.source))).size;
          if (fresh) {
            const freshLabel = ANIME_CATEGORY_LABELS[fresh.category] || fresh.category || "Actu";
            window.ANIME_DATA.headline = {
              ...(window.ANIME_DATA.headline || {}),
              kicker: freshLabel + " · " + (relTime(fresh.date_published || fresh.date_fetched) || "récent"),
              actor: normalizeAnimeSource(fresh.source),
              version: freshLabel,
              tagline: fresh.title || "",
              body: stripHtml(fresh.summary || "").slice(0, 320) || fresh.title || "",
              metrics: [
                { label: "Articles 24h", value: String(last24h), delta: last24h ? "+" + last24h : "=" },
                { label: "Articles 7j", value: String(last7d.length), delta: "=" },
                { label: "Top statut", value: topCat, delta: topCatCount ? "+" + topCatCount : "=" },
                { label: "Sources", value: String(sourcesN), delta: "=" },
              ],
              tags: ["#anime", "#" + (fresh.category || "actu")],
            };
          }
          // Actors = sources. Hand-picked brand colors for known outlets,
          // hash fallback for the rest (shared nameHashColor helper).
          const ANIME_SOURCE_COLORS = {
            "AlloCiné": "#fec300",
            "Première": "#000000",
            "Écran Large": "#c62828",
            "Anime News Network": "#265a8f",
            "MyAnimeList": "#2e51a2",
            "TMDB": "#0d253f",
            "Deadline": "#d50000",
            "Variety": "#003c71",
            "Hollywood Reporter": "#bf1a1a",
            "IndieWire": "#2e6a4f",
          };
          const srcMap = new Map();
          articles.forEach(a => {
            const name = normalizeAnimeSource(a.source);
            if (!srcMap.has(name)) {
              srcMap.set(name, {
                id: name.toLowerCase().replace(/\W+/g, "-"),
                name,
                mark: name.split(/[\s.]/).map(w => w[0]).filter(Boolean).join("").slice(0, 2).toUpperCase(),
                color: ANIME_SOURCE_COLORS[name] || nameHashColor(name),
                followed: true,
                last_activity: relTime(a.date_published || a.date_fetched),
                last_title: a.title || "",
                momentum: "",
                pulse: [0, 0, 0, 0, 0, 0, 0, 0],
                note: "",
              });
            }
            srcMap.get(name).pulse[7]++;
          });
          window.ANIME_DATA.actors = Array.from(srcMap.values());
          // Dynamic category pills — auto-detected from corpus.
          const ANIME_CATEGORY_COLORS = {
            released: "#1f1f1f",
            upcoming: "#2e6a4f",
            industry: "#555",
          };
          const byCategoryAll = {};
          articles.forEach(a => {
            const k = a.category || "released";
            byCategoryAll[k] = (byCategoryAll[k] || 0) + 1;
          });
          window.ANIME_DATA.categories = Object.entries(byCategoryAll)
            .sort((a, b) => b[1] - a[1])
            .map(([id]) => ({
              id,
              label: ANIME_CATEGORY_LABELS[id] || id,
              color: ANIME_CATEGORY_COLORS[id] || "#888",
            }));
          // Trends
          window.ANIME_DATA.trends = Object.entries(catCounts7d)
            .map(([cat, count]) => ({
              id: "ta-" + cat,
              label: ANIME_CATEGORY_LABELS[cat] || cat,
              kicker: "Statut",
              momentum: count + " articles · 7j",
              pulse: [0, 0, 0, 0, 0, 0, 0, count],
              articles_count: count,
              summary: count + " articles récents en " + (ANIME_CATEGORY_LABELS[cat] || cat) + ".",
              actors_involved: [],
              status: count >= 15 ? "rising" : count >= 8 ? "stable" : "new",
            }))
            .sort((a, b) => b.articles_count - a.articles_count);
          // prod_cases = toutes les sorties à venir (Jikan anime + TMDB
          // movies/tv) triées par date de diffusion asc. Le filtre est
          // source-agnostique : tout `category === "upcoming"` avec une
          // `date_published` valide atterrit dans la table.
          const MONTHS_FR = ["janv.","févr.","mars","avril","mai","juin","juil.","août","sept.","oct.","nov.","déc."];
          const upcomingReleases = articles
            .filter(a => a.category === "upcoming" && a.date_published)
            .sort((a, b) => new Date(a.date_published) - new Date(b.date_published));
          window.ANIME_DATA.prod_cases = upcomingReleases.map(a => {
            const dt = new Date(a.date_published);
            const isoValid = !isNaN(dt);
            const whenLabel = isoValid ? `${dt.getDate()} ${MONTHS_FR[dt.getMonth()]} ${dt.getFullYear()}` : "—";
            const typeMatch = (a.title || "").match(/^\[(TV|Movie|OVA|Special|ONA)\]\s*/i);
            const cleanTitle = (a.title || "").replace(/^\[[^\]]+\]\s*/, "");
            const atype = typeMatch ? typeMatch[1] : "Anime";
            // Studio/label detection — "Studio:" for Jikan, "Producteur:" for TMDB-style.
            const studioMatch = (a.summary || "").match(/(?:Studio|Producteur)\s*:\s*([^·]+?)(?:\s*·|$)/);
            const studio = studioMatch ? studioMatch[1].trim() : "";
            const mark = cleanTitle.split(/\s+/).map(w => w[0]).filter(Boolean).join("").slice(0, 3).toUpperCase();
            // Row accent color by source — MAL blue for Jikan, TMDB dark
            // navy for TMDB, neutral for anything else.
            const ROW_COLOR = a.source === "TMDB" ? "#0d253f" : a.source === "MyAnimeList" ? "#2e51a2" : "#555";
            const SOURCE_SCALE = a.source === "TMDB" ? "TMDB" : "MyAnimeList";
            const SOURCE_MODEL = a.source === "TMDB" ? "TMDB" : "MAL";
            return {
              company: cleanTitle.slice(0, 80),
              logo_mark: mark || "??",
              color: ROW_COLOR,
              scale: studio || SOURCE_SCALE,
              model: studio || SOURCE_MODEL,
              domain: atype,
              when: whenLabel,
              air_iso: isoValid ? dt.toISOString() : null,
              headline: (a.summary || "").replace(/^(?:Studio|Producteur)\s*:[^·]+·\s*(?:[^·]+·\s*)?/, "").slice(0, 200) || "À paraître prochainement.",
              impact: `Diffusion ${whenLabel}`,
              url: a.url,
              source: a.source || "",
            };
          });
        }
        return { articles };
      }
      case "news": {
        const articles = await T2.news();
        if (window.NEWS_DATA) {
          // Always replace feed even when empty — avoids stale fake content
          window.NEWS_DATA.feed = transformNewsFeed(articles);
        }
        if (window.NEWS_DATA && articles.length) {
          const fresh = articles[0];
          const now = Date.now();
          const ageH = a => {
            const t = new Date(a.date_published || a.date_fetched || 0).getTime();
            return (now - t) / 3600000;
          };
          const last24h = articles.filter(a => ageH(a) <= 24).length;
          const last7d = articles.filter(a => ageH(a) <= 24 * 7);
          const catCounts7d = {};
          last7d.forEach(a => {
            const k = a.category || "france";
            catCounts7d[k] = (catCounts7d[k] || 0) + 1;
          });
          const topCatEntry = Object.entries(catCounts7d).sort((a, b) => b[1] - a[1])[0];
          const topCat = topCatEntry ? (NEWS_CATEGORY_LABELS[topCatEntry[0]] || topCatEntry[0]) : "—";
          const topCatCount = topCatEntry ? topCatEntry[1] : 0;
          const sourcesN = new Set(articles.map(a => normalizeNewsSource(a.source))).size;
          if (fresh) {
            const freshLabel = NEWS_CATEGORY_LABELS[fresh.category] || fresh.category || "Actu";
            window.NEWS_DATA.headline = {
              ...(window.NEWS_DATA.headline || {}),
              kicker: freshLabel + " · " + (relTime(fresh.date_published || fresh.date_fetched) || "récent"),
              actor: normalizeNewsSource(fresh.source),
              version: freshLabel,
              tagline: fresh.title || "",
              body: stripHtml(fresh.summary || "").slice(0, 320) || fresh.title || "",
              metrics: [
                { label: "Articles 24h", value: String(last24h), delta: last24h ? "+" + last24h : "=" },
                { label: "Articles 7j", value: String(last7d.length), delta: "=" },
                { label: "Top zone", value: topCat, delta: topCatCount ? "+" + topCatCount : "=" },
                { label: "Sources", value: String(sourcesN), delta: "=" },
              ],
              tags: ["#actu", "#" + (fresh.category || "france")],
            };
          }
          // Actors = sources. Hand-picked brand colors + nameHashColor
          // fallback (shared helper).
          const NEWS_SOURCE_COLORS = {
            "Le Parisien": "#003594",
            "20 Minutes": "#00ad97",
            "BFM Paris": "#0066cc",
            "Le Monde": "#000000",
            "Le Figaro": "#1e3a8a",
            "FranceInfo": "#e20613",
            "Libération": "#d2142f",
            "BBC World": "#bb1919",
            "France 24": "#d9b15e",
            "RFI": "#cc0000",
          };
          const srcMap = new Map();
          articles.forEach(a => {
            const name = normalizeNewsSource(a.source);
            if (!srcMap.has(name)) {
              srcMap.set(name, {
                id: name.toLowerCase().replace(/\W+/g, "-"),
                name,
                mark: name.split(/[\s.]/).map(w => w[0]).filter(Boolean).join("").slice(0, 2).toUpperCase(),
                color: NEWS_SOURCE_COLORS[name] || nameHashColor(name),
                followed: true,
                last_activity: relTime(a.date_published || a.date_fetched),
                last_title: a.title || "",
                momentum: "",
                pulse: [0, 0, 0, 0, 0, 0, 0, 0],
                note: "",
              });
            }
            srcMap.get(name).pulse[7]++;
          });
          window.NEWS_DATA.actors = Array.from(srcMap.values());
          // Dynamic category pills — auto-detected from corpus. Replaces
          // the hardcoded list in app.jsx.
          const NEWS_CATEGORY_COLORS = {
            paris:         "#1a5f3f",
            france:        "#1e3a8a",
            international: "#bf0a30",
          };
          const byCategoryAll = {};
          articles.forEach(a => {
            const k = a.category || "france";
            byCategoryAll[k] = (byCategoryAll[k] || 0) + 1;
          });
          window.NEWS_DATA.categories = Object.entries(byCategoryAll)
            .sort((a, b) => b[1] - a[1])
            .map(([id]) => ({
              id,
              label: NEWS_CATEGORY_LABELS[id] || id,
              color: NEWS_CATEGORY_COLORS[id] || "#888",
            }));
          // Trends = one per zone
          window.NEWS_DATA.trends = Object.entries(catCounts7d)
            .map(([cat, count]) => ({
              id: "tn-" + cat,
              label: NEWS_CATEGORY_LABELS[cat] || cat,
              kicker: "Zone",
              momentum: count + " articles · 7j",
              pulse: [0, 0, 0, 0, 0, 0, 0, count],
              articles_count: count,
              summary: count + " articles récents pour " + (NEWS_CATEGORY_LABELS[cat] || cat) + ".",
              actors_involved: [],
              status: count >= 20 ? "rising" : count >= 10 ? "stable" : "new",
            }))
            .sort((a, b) => b.articles_count - a.articles_count);
        }
        return { articles };
      }
      case "wiki": {
        const concepts = await T2.wiki();
        if (window.WIKI_DATA) {
          window.WIKI_DATA._raw = concepts;
          const built = buildWikiFromConcepts(concepts);
          if (built) {
            // Remplace la fake data par le contenu réel
            window.WIKI_DATA.entries = built.entries;
            window.WIKI_DATA.categories = built.categories;
            window.WIKI_DATA.stats = built.stats;
          }
        }
        return { concepts };
      }
      case "signals": {
        // Historique de la fenêtre (le démarrage ne garde qu'un échantillon)
        // + wiki_concepts pour la catégorie et la date de première apparition.
        // Base vide : état vide honnête, plus les signaux de démonstration.
        const [sigRows, wikiRows] = await Promise.all([
          loadSignalsHistory(),
          T2.wiki().catch(() => []),
        ]);
        hydrateSignalsData(sigRows, wikiRows);
        return { signals: sigRows, wiki: wikiRows };
      }
      case "radar": {
        // Aucun fetch : skill_radar est lu en Tier 1. On reconstruit la forme
        // à l'ouverture pour que le delta 30 j soit calculé au jour courant.
        const axes = raw.radarRows || [];
        if (window.APPRENTISSAGE_DATA && axes.length) {
          window.APPRENTISSAGE_DATA.radar = buildRadar(axes);
        }
        return { axes };
      }
      case "ideas": {
        const [ideas, sigRows] = await Promise.all([
          T2.ideas(),
          // Suggestions et pastilles de signal lisent les signaux de la
          // semaine : l'historique de la fenêtre, pas l'échantillon du
          // démarrage. Jamais bloquant pour le Carnet.
          window.SIGNALS_DATA && window.SIGNALS_DATA._source === "history"
            ? Promise.resolve(null)
            : loadSignalsHistory().catch(() => null),
        ]);
        if (sigRows) hydrateSignalsData(sigRows, (window.WIKI_DATA && window.WIKI_DATA._raw) || []);
        if (window.IDEAS_DATA) {
          // Toujours remplacer, même par une liste vide : c'est l'état réel de
          // la base. Seuls categories et stages (le cadre du Carnet) restent.
          const built = buildIdeasFromDB(ideas);
          window.IDEAS_DATA._raw = Array.isArray(ideas) ? ideas : [];
          window.IDEAS_DATA.ideas = built.ideas;
          window.IDEAS_DATA.stats = built.stats;
          window.IDEAS_DATA.updated = built.updated;
          window.IDEAS_DATA.updated_iso = built.updated_iso;
        }
        return { ideas };
      }
      case "veille-outils": {
        // Chaque table a son repli : une lecture en échec ne passe plus pour
        // une liste vide (le panel l'annonce) et sa promesse rejetée ne reste
        // pas en cache pour la session. Les trois en échec : erreur du panel.
        const soft = (p, key) => p.then(
          rows => ({ rows: Array.isArray(rows) ? rows : [], failed: false }),
          () => { invalidateCache(key); return { rows: [], failed: true }; });
        const [veille, eco, pano] = await Promise.all([
          soft(T2.veille_outils(), "veille_outils"),
          soft(T2.claude_ecosystem(), "claude_ecosystem"),
          soft(T2.ai_landscape(), "ai_landscape"),
        ]);
        if (veille.failed && eco.failed && pano.failed) throw new Error("veille-outils : aucune des trois tables n'a pu être lue");
        window.VEILLE_OUTILS_DATA = Object.assign(window.VEILLE_OUTILS_DATA || {},
          buildVeilleOutils(veille.rows, eco.rows, pano.rows),
          { _raw: veille.rows, failed: { veille: veille.failed, ecosystem: eco.failed, panorama: pano.failed } });
        return { items: veille.rows, ecosystem: eco.rows, panorama: pano.rows };
      }
      case "profile": {
        const [rows, history, commitments] = await Promise.all([
          raw.profileRows ? Promise.resolve(raw.profileRows) : q("user_profile", "order=key"),
          q("user_profile_history", "order=changed_at.desc&limit=60").catch(() => []),
          q("commitments", "archived_at=is.null&order=last_movement_at.asc").catch(() => []),
        ]);
        if (window.PROFILE_DATA) {
          window.PROFILE_DATA._values = transformProfile(rows);
          window.PROFILE_DATA._raw = rows;
          window.PROFILE_DATA._history = Array.isArray(history) ? history : [];
          window.PROFILE_DATA._commitments = Array.isArray(commitments) ? commitments : [];
          const maxUpdate = rows.reduce((max, r) => {
            const t = r.updated_at ? new Date(r.updated_at).getTime() : 0;
            return t > max ? t : max;
          }, 0);
          window.PROFILE_DATA._lastUpdated = maxUpdate ? new Date(maxUpdate).toISOString() : null;
        }
        return { profile: rows, history, commitments };
      }
      case "perf": {
        const [activities, withings] = await Promise.all([
          T2.strava(),
          T2.withings(),
        ]);
        const shape = transformForme(activities || [], withings || []);
        if (window.FORME_DATA) {
          // Full replace: _has_weight/_has_muscu flags drive the panel's
          // conditional rendering of Withings / muscu sections.
          replaceShape(window.FORME_DATA, shape);
          window.FORME_DATA._raw = activities;
          window.FORME_DATA._withings = withings;
        }
        return { activities, withings };
      }
      case "gaming": {
        const [snapshot, stats, achievements, gameDetails,
               gTitles, gFranchises, gProgress, gReleases] = await Promise.all([
          T2.steam_snapshot(),
          T2.steam_stats(),
          T2.steam_achievements(),
          T2.steam_game_details().catch(() => []),
          T2.game_titles().catch(() => []),
          T2.game_franchises().catch(() => []),
          T2.game_progress().catch(() => []),
          T2.game_releases().catch(() => []),
        ]);
        const games = { titles: gTitles, franchises: gFranchises,
                        progress: gProgress, releases: gReleases };
        if (window.GAMING_PERSO_DATA) {
          // Le tracker s'affiche meme sans snapshot Steam : un utilisateur
          // qui ne joue que sur console a une bibliotheque valide.
          if ((snapshot || []).length) {
            const shape = transformGaming({ snapshot, stats, achievements, gameDetails });
            replaceShape(window.GAMING_PERSO_DATA, shape);
          }
          window.GAMING_PERSO_DATA.games = games;
          window.GAMING_PERSO_DATA._raw = { snapshot, stats, achievements, gameDetails };
        }
        return { snapshot, stats, achievements, gameDetails, games };
      }
      case "stacks": {
        const from30 = new Date(Date.now() - 30 * 86400000).toISOString().slice(0, 10);
        const [articles30d, dbStats, todayArts, gemUsage] = await Promise.all([
          once("stacks_articles_30d", () => q("articles", `fetch_date=gte.${from30}&select=id,fetch_date&order=fetch_date.desc&limit=5000`)).catch(() => []),
          window.sb.rpc("get_stack_stats").catch(() => null),
          once("articles_today", loadArticlesToday).catch(() => []),
          once("stacks_gemini_usage", () => window.sb.rpc("get_gemini_usage_stats", { p_days: 30 })).catch(() => null),
        ]);
        const profileRows = (window.__COCKPIT_RAW && window.__COCKPIT_RAW.profileRows) || [];
        if (window.STACKS_DATA) {
          const shape = transformStacks({ articles30d, dbStats, todayArts, profileRows, gemUsage });
          Object.assign(window.STACKS_DATA, shape);
          window.STACKS_DATA._raw = { articles30d, dbStats, gemUsage };
        }
        return { articles30d, dbStats, gemUsage };
      }
      case "history": {
        // 60-day window of articles + daily briefs → rebuild HISTORY_DATA
        const sixtyDaysAgo = new Date(); sixtyDaysAgo.setDate(sixtyDaysAgo.getDate() - 60);
        const fromDate = sixtyDaysAgo.toISOString().split("T")[0];
        const fromTs = sixtyDaysAgo.toISOString();
        const [arts60, briefs, usageEvents, signalsAll] = await Promise.all([
          q("articles", `fetch_date=gte.${fromDate}&select=id,title,fetch_date,section,source,url,summary&order=fetch_date.desc&limit=2000`).catch(() => []),
          q("daily_briefs", `date=gte.${fromDate}&select=date,brief_html,article_count&order=date.desc&limit=60`).catch(() => []),
          q("usage_events", `ts=gte.${fromTs}&select=event_type,payload,ts&order=ts.desc&limit=5000`).catch(() => []),
          q("signal_tracking", `week_start=gte.${fromDate}&select=term,week_start,mention_count,trend&order=week_start.desc&limit=500`).catch(() => []),
        ]);
        if (window.HISTORY_DATA && arts60.length) {
          const shape = transformHistory(arts60, briefs, { usageEvents, signals: signalsAll });
          window.HISTORY_DATA.days = shape.days;
          window.HISTORY_DATA.totals = shape.totals;
          window.HISTORY_DATA.today_iso = new Date().toISOString().slice(0, 10);
          window.HISTORY_DATA._raw = { arts60, briefs, usageEvents, signalsAll };
        }
        return { articles: arts60, briefs, usageEvents, signalsAll };
      }
      case "jobs": {
        // Jeton renouvelé avant de lire : après une veille, les en-têtes
        // peuvent porter un jeton expiré (401), cf. sb.freshHeaders().
        try { if (window.sb && typeof window.sb.freshHeaders === "function") await window.sb.freshHeaders(); } catch {}
        const [allJobs, scans, skillGap, verdicts] = await Promise.all([
          // PAS de catch ici : une lecture ratée doit afficher l'écran
          // d'erreur avec « Réessayer », pas un onglet blanc et muet.
          T2.jobs_all(),
          T2.jobs_scans_recent().catch(() => []),
          // `catch` volontaire : la vue peut ne pas exister sur une base pas
          // encore migrée. Le bloc disparaît, le reste du panel fonctionne.
          T2.market_skill_gap().catch(() => []),
          T2.jobs_verdicts().catch(() => []),
        ]);
        // Toujours posé, même vide : une table réellement vide a son propre
        // état à l'écran (« le radar n'a encore rien ramené »).
        window.JOBS_DATA = {
          offers: (allJobs || []).map(transformJobRow),
          scan: transformJobScan(scans),
          skillGap: Array.isArray(skillGap) ? skillGap : [],
          verdicts: (Array.isArray(verdicts) ? verdicts : [])
            .filter(v => v && v.id != null)
            .map(v => ({
              id: v.id,
              title: v.title || "",
              company: v.company || "",
              role_category: v.role_category || null,
              user_verdict_reason: v.user_verdict_reason || "",
              user_verdict_at: v.user_verdict_at || null,
            })),
        };
        return { jobs: allJobs, scans, skillGap };
      }
      case "mediatheque": {
        // Les trois tables cœur ne se replient PAS sur [] : une panne (jeton
        // expiré au réveil, réseau, 5xx) s'affichait en bibliothèque vide,
        // « Commence ta collection », sans message ni carte « Réessayer ». Ici,
        // leur échec fait rejeter loadPanel : l'onglet montre la carte d'erreur
        // de l'application et les données déjà affichées ne sont pas écrasées.
        // Sorties et vocabulaire restent facultatifs.
        // Jeton renouvelé d'abord s'il a expiré (PC ou iPhone sortis de veille) :
        // sinon la carte « Réessayer » relancerait les mêmes 401.
        try { if (window.sb && window.sb.freshHeaders) await window.sb.freshHeaders(); } catch (_) { /* on tente avec l'actuel */ }
        const [franchises, entries, progress, releases, jpWords, jpSeen] = await Promise.all([
          T2.media_franchises(),
          T2.media_entries(),
          T2.media_progress(),
          T2.media_releases().catch(() => []),
          T2.jp_words().catch(() => []),
          T2.jp_seen().catch(() => []),
        ]);
        if (window.MEDIATHEQUE_DATA) {
          window.MEDIATHEQUE_DATA.franchises = franchises;
          window.MEDIATHEQUE_DATA.entries = entries;
          window.MEDIATHEQUE_DATA.progress = progress;
          window.MEDIATHEQUE_DATA.releases = releases;
          window.MEDIATHEQUE_DATA.jpWords = jpWords;
          window.MEDIATHEQUE_DATA.jpSeen = jpSeen;
        }
        return { franchises, entries, progress, releases, jpWords, jpSeen };
      }
      case "creator": {
        // Jeton renouvelé d'abord s'il a expiré (onglet resté ouvert, PC en veille).
        try { if (window.sb && typeof window.sb.freshHeaders === "function") await window.sb.freshHeaders(); } catch (_) { /* on tente avec l'actuel */ }
        const [episodes, posts, readings, live, audience] = await Promise.all([
          T2.creator_episodes(), T2.creator_posts(), T2.creator_readings(), T2.creator_live(), T2.creator_audience(),
        ]);
        // Toujours remplacer la démo, même par des tables vides : c'est l'état réel
        // de la base. `ideas` n'existe qu'en démo : les vraies idées d'épisodes
        // sont chargées par l'onglet après son montage (T2.creator_ideas).
        if (window.CREATOR_DATA) replaceShape(window.CREATOR_DATA, { episodes, posts, readings, live, audience, ideas: null, _demo: false });
        return { episodes, posts, readings, live, audience };
      }
      default:
        // No Tier 2 work for this panel — return null so the App effect
        // can skip the dataVersion bump (avoids a cosmetic re-mount on
        // Tier 1-only panels like brief/top/week/search).
        return null;
    }
  }

  // Panels that mutate a window.*_DATA global when their loadPanel case
  // runs. The App-level effect uses this to decide whether to bump
  // dataVersion after loadPanel resolves.
  const TIER2_PANELS = new Set([
    "updates", "claude", "wiki", "radar", "ideas",
    "profile", "perf", "gaming", "stacks", "history", "jobs",
    "sport", "gaming_news", "anime", "news", "signals",
    "veille-outils", "mediatheque", "creator",
  ]);

  // Hydrate globals with real data on boot (Tier 1 already fetched the
  // radar rows, profile rows, signals — use them to seed the globals
  // so the first render never shows fake data when real is available).
  //
  // For rich-shape globals (PROFILE_DATA), we DON'T overwrite the fake
  // — we store real rows under _raw / _values so panels can access them
  // without us having to reproduce every nested field the React panel
  // reads. Only shapes we fully own (radar) get replaced wholesale.
  function hydrateGlobalsFromTier1(){
    const raw = window.__COCKPIT_RAW || {};
    if (window.APPRENTISSAGE_DATA && raw.radarRows?.length) {
      window.APPRENTISSAGE_DATA.radar = buildRadar(raw.radarRows);
    }
    if (window.PROFILE_DATA && raw.profileRows?.length) {
      const kv = transformProfile(raw.profileRows);
      window.PROFILE_DATA._values = kv;
      window.PROFILE_DATA._raw = raw.profileRows;
      // Non-destructive merge of a few headline fields the panel reads.
      if (window.PROFILE_DATA.identity) {
        if (kv.name) window.PROFILE_DATA.identity.name = kv.name;
        if (kv.role || kv.current_role) window.PROFILE_DATA.identity.role = kv.role || kv.current_role;
        if (kv.location) window.PROFILE_DATA.identity.location = kv.location;
      }
    }
    if (window.SIGNALS_DATA && raw.signals?.length) {
      window.SIGNALS_DATA._raw = raw.signals;
      // Merge DB signals into the rich panel shape.
      // wiki_concepts est lazy (Tier 2) — hydratation partielle ici, sera
      // re-remplacée par le case "signals" si l'utilisateur visite le panel.
      const built = buildSignalsFromDB(raw.signals, window.WIKI_DATA?._raw || []);
      if (built) {
        Object.assign(window.SIGNALS_DATA, built);
      }
    }
  }

  function invalidateCache(prefix){
    if (!prefix) { Object.keys(cache).forEach(k => delete cache[k]); return; }
    Object.keys(cache).filter(k => k.startsWith(prefix)).forEach(k => delete cache[k]);
  }

  window.cockpitDataLoader = {
    bootTier1,
    loadPanel,
    loadUserProfile,      // consomme par boot-mediatheque.js (page d'entree mobile)
    loadDailyBrief,       // expose pour verrouiller son contrat (tests/test_home_view.mjs)
    invalidateCache,
    hydrateGlobalsFromTier1,
    TIER2_PANELS,
    T2,
    cache,
    // shape builders re-exported for panels that want to rebuild parts live
    buildSignals, buildSignalsWeek, buildRadar, buildTop, buildMacro, buildWeek, buildStats,
    buildDateShape, buildUser, buildMorningCard,
    // Brief : sélection datée, liste du brief, poste de pilotage (home.jsx + tests)
    loadArticlesToday, loadDailyPicks, loadSignals, isBriefError, extractBriefPoints, buildSelection,
    loadPilotChannel, loadPilotJobs, loadPilotMedia, loadPilotReleases, loadPilotMirror,
    buildPilotChannel, buildPilotJobs, buildPilotTonight, buildPilotAgenda, buildPilotMirror,
    pilotSeries, pilotViewsAt, pilotDayPrecise, pilotIsEvening, parseContentRange,
    localDayIso, localDayDiff, frWhen, firstSentence,
    buildWikiFromConcepts, buildSignalsFromDB,
    buildIdeasFromDB, transformProfile,
    // Signaux, Carnet d'idées, Veille outils (panels + tests)
    signalWeekAxis, signalSourceView, signalSourceTitles,
    ideaFromRow, ideasUpdatedLabel,
    buildVeilleOutils, veilleFreshness,
    // helpers
    isoWeek, dayOfYear, relTime, stripHtml, getReadMap, computeStreak,
    staleDays, frDay, mondayIso,
    fetchJobsByIds,
  };
})();
