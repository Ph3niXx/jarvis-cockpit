// cockpit/lib/sante-view.js
// Logique de présentation pure de l'onglet Santé : rendu d'un statut, âge
// lisible, libellés d'onglets, phrase d'effet, groupement par section,
// verdict global. Et, depuis le 2026-11-24, la partie pure de l'export
// « Mes données, chez moi » : périmètre, filtre des secrets, pagination,
// rappel de la dernière copie, enveloppe du fichier.
// Script classique compatible Babel standalone : expose window.santeView.
// Guard module.exports => testable sous node (tests/test_sante_view.mjs).
//
// CONTRAINTE : aucune dépendance au DOM, à React ou à window.COCKPIT_DATA.
(function () {
  // Ordre FIXE des sections. Il ne dépend pas de l'état : une page dont la
  // structure change avec la gravité ne se mémorise pas. L'urgence est portée
  // par le bandeau de tête et les pastilles.
  const DOMAINS = [
    { key: "veille_ia",        label: "Veille IA" },
    { key: "apprentissage",    label: "Apprentissage" },
    { key: "veille_satellite", label: "Veille satellite" },
    { key: "mediatheque",      label: "Médiathèque" },
    { key: "perso",            label: "Vie perso" },
    { key: "business",         label: "Business" },
    { key: "socle",            label: "Socle" },
  ];
  const UNCLASSIFIED_KEY = "__unclassified";

  const RENDER_LABELS = {
    ok: "ok",
    resting: "au repos",
    unknown_freshness: "fraîcheur inconnue",
    failing: "en panne",
    stale: "figé",
    degraded: "run en échec",
    paused: "en pause",
    unknown: "inconnu",
  };

  const CHECK_STALE_MS = 48 * 3600 * 1000;

  // `ok` en base recouvre trois réalités. Les confondre à l'écran afficherait
  // un vert qui ment : « rien depuis 37 jours » et « à jour ce matin » ne
  // peuvent pas porter le même mot.
  //
  // `unknown_freshness` est choisi plutôt que « non mesurée » parce qu'il est
  // vrai dans les DEUX cas où data_last_seen est nul : aucune sonde déclarée
  // (igdb, backup, le surveillant), ou sonde déclarée sur une table encore
  // vide. Le front ne peut pas les distinguer, et n'a pas à trancher.
  //
  // Deux statuts de plus depuis le 2026-11-24 (pipelines/pipeline_health.py) :
  // `degraded` = run rouge MAIS données à jour sous leur seuil, `paused` =
  // pause déclarée. Attention au piège de vocabulaire : le statut `degraded`
  // n'est PAS « dégradé » au sens de isDegraded() ci-dessous, qui désigne les
  // seules alarmes (en panne, figé), celles que compte le bandeau du Brief.
  function renderOf(row) {
    const status = (row && row.status) || "unknown";
    if (status === "failing" || status === "stale") return status;
    if (status === "degraded" || status === "paused") return status;
    if (status !== "ok") return "unknown";
    if (!row.data_last_seen) return "unknown_freshness";
    if (row.max_age_hours === null || row.max_age_hours === undefined) return "resting";
    return "ok";
  }

  // Les alarmes : en panne ou figé. Ni un run rouge à données fraîches, ni une
  // pause déclarée n'en sont.
  const DEGRADED = { failing: true, stale: true };
  function isDegraded(row) { return DEGRADED[renderOf(row)] === true; }
  // Run rouge, données à jour : à réparer, sans alarme.
  function isRedRun(row) { return renderOf(row) === "degraded"; }
  function isPaused(row) { return renderOf(row) === "paused"; }

  // Ce que la ligne affiche sous son titre : la cause, puis le geste. Une
  // brique saine n'affiche rien ; une brique en pause affiche sa raison et le
  // geste de REPRISE, qui n'est pas une réparation.
  function rowDetail(row) {
    const render = renderOf(row);
    if (!(DEGRADED[render] || render === "degraded" || render === "paused")) return null;
    return {
      cause: (row && row.last_error) || null,
      fix: (row && row.remediation) || null,
      fixLabel: render === "paused" ? "Pour reprendre" : null,
    };
  }

  // Âge de la dernière donnée valide. Repli sur le dernier run réussi quand
  // aucune sonde de fraîcheur n'existe.
  function ageDays(row, now) {
    const ref = (row && (row.data_last_seen || row.last_success_at)) || null;
    if (!ref) return null;
    return (now - new Date(ref).getTime()) / 86400000;
  }

  // Même convention que le bandeau du Brief : jours au-delà de 48 h, heures en
  // deçà. Jamais « 0 h » : une donnée existe depuis au moins une heure.
  function fmtAge(row, now) {
    const d = ageDays(row, now);
    if (d === null) return null;
    if (d >= 2) return Math.floor(d) + " j";
    return Math.max(1, Math.floor(d * 24)) + " h";
  }

  // Deux onglets s'appellent « Gaming » (Veille et Personnel). Une phrase
  // d'effet qui dit « Gaming » sans préciser désigne les deux à la fois.
  function panelLabelMap(nav) {
    const counts = new Map();
    for (const g of nav || []) {
      for (const it of g.items || []) counts.set(it.label, (counts.get(it.label) || 0) + 1);
    }
    const map = new Map();
    for (const g of nav || []) {
      for (const it of g.items || []) {
        map.set(it.id, counts.get(it.label) > 1 ? it.label + " (" + g.group + ")" : it.label);
      }
    }
    return map;
  }

  function panelLabels(panelIds, nav) {
    const map = panelLabelMap(nav);
    const out = [];
    for (const id of panelIds || []) {
      const label = map.get(id);
      if (label && out.indexOf(label) === -1) out.push(label);
    }
    return out;
  }

  function joinFr(items) {
    const a = (items || []).filter(Boolean);
    if (!a.length) return "";
    if (a.length === 1) return a[0];
    return a.slice(0, -1).join(", ") + " et " + a[a.length - 1];
  }

  // UN SEUL gabarit pour la phrase d'effet, appelé par la section ET par la
  // ligne. Il en existait deux copies, une ici, une dans le JSX non testé :
  // le jour où l'une bouge, l'autre dérive en silence.
  function effectSentence(labels) {
    const a = (labels || []).filter(Boolean);
    if (!a.length) return null;
    return joinFr(a) + (a.length > 1 ? " affichent" : " affiche") +
           " encore des données figées.";
  }

  // Le pendant pour une pause : rien n'est cassé, mais rien n'arrive plus.
  function pausedEffectSentence(labels) {
    const a = (labels || []).filter(Boolean);
    if (!a.length) return null;
    return joinFr(a) + (a.length > 1 ? " affichent" : " affiche") +
           " les données d'avant la pause.";
  }

  // Ce que les pannes d'une section coûtent, en noms d'onglets. Jamais écrite
  // à la main : elle suit les `panels` du contrat, donc elle reste vraie quand
  // le contrat change.
  //
  // Elle ne sort QUE si elle agrège réellement plusieurs briques. Avec une
  // seule brique dégradée, le cas le plus courant, elle serait octet pour
  // octet la phrase de la ligne, deux lignes plus bas. Principe 5 : une seule
  // surface par vérité. Sous ce seuil, c'est `rowSummary` qui la porte, au plus
  // près de sa cause et de son remède.
  function sectionSummary(rows, nav) {
    const bad = (rows || []).filter(isDegraded);
    if (bad.length < 2) return null;
    const labels = [];
    for (const r of bad) {
      for (const l of panelLabels(r.panels, nav)) {
        if (labels.indexOf(l) === -1) labels.push(l);
      }
    }
    const sentence = effectSentence(labels);
    if (sentence) return sentence;
    // Briques du Socle : aucun onglet à citer, l'effet est déclaré.
    const impacts = bad.map(function (r) { return r.impact; }).filter(Boolean);
    return impacts.length ? impacts.join(" ") : null;
  }

  // Le pendant de `sectionSummary` au niveau de la ligne. Les deux sont
  // exclusifs par construction : la phrase s'affiche une fois par section,
  // jamais zéro, jamais deux. Une brique en pause porte sa propre phrase (la
  // section ne l'agrège jamais) ; un run rouge à données fraîches n'en porte
  // aucune : ses onglets sont à jour.
  function rowSummary(row, nav, sectionDegraded) {
    if (isPaused(row)) {
      return pausedEffectSentence(panelLabels(row && row.panels, nav)) ||
             ((row && row.impact) || null);
    }
    if (!isDegraded(row)) return null;
    if ((sectionDegraded || 0) >= 2) return null;  // la section l'agrège déjà
    return effectSentence(panelLabels(row && row.panels, nav)) ||
           ((row && row.impact) || null);
  }

  function plural(n, one, many) { return n + " " + (n > 1 ? many : one); }

  // Le compteur du bouton d'une section, réutilisé tel quel comme aria-label :
  // un lecteur d'écran ne doit pas entendre une dichotomie « dégradé / tout va
  // bien » que l'œil ne voit pas.
  //
  // Principe 4 : les briques non mesurées se comptent comme celles au repos.
  // Sans ça le Socle, dont les DEUX briques sont sans sonde de fraîcheur,
  // annoncerait « tout va bien » tous les jours de l'année, replié par défaut.
  function sectionStateLabel(section) {
    const s = section || {};
    if (s.degraded > 0) {
      const head = s.degraded + " dégradé" + (s.degraded > 1 ? "s" : "");
      return s.redRuns > 0 ? head + " · " + plural(s.redRuns, "run en échec", "runs en échec") : head;
    }
    const parts = [];
    if (s.redRuns > 0) parts.push(plural(s.redRuns, "run en échec", "runs en échec"));
    if (s.paused > 0) parts.push(s.paused + " en pause");
    if (s.resting > 0) parts.push(s.resting + " au repos");
    if (s.unmeasured > 0) parts.push(s.unmeasured + " non mesurée" + (s.unmeasured > 1 ? "s" : ""));
    if (!parts.length) return "tout va bien";
    const n = (s.rows || []).length;
    return n + " brique" + (n > 1 ? "s" : "") + " · " + parts.join(" · ");
  }

  function groupByDomain(rows) {
    const buckets = new Map(DOMAINS.map(function (d) { return [d.key, []]; }));
    const orphans = [];
    for (const r of rows || []) {
      const bucket = buckets.get(r && r.domain);
      (bucket || orphans).push(r);
    }
    const out = [];
    for (const d of DOMAINS) {
      const bucket = buckets.get(d.key);
      if (bucket.length) out.push({ key: d.key, label: d.label, rows: bucket });
    }
    // Une brique dont le domaine est inconnu doit se voir, pas disparaître.
    if (orphans.length) out.push({ key: UNCLASSIFIED_KEY, label: "Non classé", rows: orphans });
    for (const s of out) {
      s.degraded = 0; s.resting = 0; s.unmeasured = 0; s.redRuns = 0; s.paused = 0;
      for (const r of s.rows) {
        const render = renderOf(r);
        if (DEGRADED[render] === true) s.degraded++;
        else if (render === "degraded") s.redRuns++;
        else if (render === "paused") s.paused++;
        else if (render === "resting") s.resting++;
        else if (render === "unknown" || render === "unknown_freshness") s.unmeasured++;
      }
    }
    return out;
  }

  // Une section s'ouvre d'office quand elle contient quelque chose à faire :
  // une alarme, ou un run rouge même si ses données sont fraîches. Une pause
  // est une décision prise : elle reste repliée.
  function sectionNeedsOpen(section) {
    const s = section || {};
    return (s.degraded || 0) > 0 || (s.redRuns || 0) > 0;
  }

  // Surveiller le surveillant : si le contrôle n'a pas tourné, la table gèle
  // sur son dernier verdict et un « tout va bien » périmé serait pire que rien.
  //
  // `measured` existe pour la même raison que le rendu `unknown_freshness` :
  // « 19 briques surveillées » attribuait un vert aux trois qui ne sont mesurées
  // sur aucune fraîcheur (igdb_tracker_sync, backup_supabase, pipeline_health).
  // Une brique dégradée compte comme mesurée : elle est visible, c'est le
  // silence vert qu'on refuse, pas l'alarme. Une brique en pause n'est ni
  // mesurée ni non mesurée : elle est hors service, exprès
  // (measured + unmeasured + paused = total).
  function globalVerdict(rows, now) {
    const all = rows || [];
    let failing = 0, stale = 0, unmeasured = 0, redRuns = 0, paused = 0, lastCheck = 0;
    for (const r of all) {
      const render = renderOf(r);
      if (render === "failing") failing++;
      else if (render === "stale") stale++;
      else if (render === "degraded") redRuns++;
      else if (render === "paused") paused++;
      else if (render === "unknown" || render === "unknown_freshness") unmeasured++;
      const t = r && r.checked_at ? new Date(r.checked_at).getTime() : 0;
      if (t > lastCheck) lastCheck = t;
    }
    return {
      total: all.length,
      failing: failing,
      stale: stale,
      degraded: failing + stale,
      redRuns: redRuns,
      paused: paused,
      watched: all.length - paused,
      unmeasured: unmeasured,
      measured: all.length - unmeasured - paused,
      lastCheck: lastCheck || null,
      checkStale: lastCheck > 0 && (now - lastCheck) > CHECK_STALE_MS,
      empty: all.length === 0,
    };
  }

  // Le titre du verdict. « Tout tourne » n'est dit que si rien n'est rouge,
  // même un run dont les données sont fraîches.
  function verdictKicker(v) {
    const x = v || {};
    const parts = [];
    if (x.failing) parts.push(x.failing + " en panne");
    if (x.stale) parts.push(x.stale + " figé" + (x.stale > 1 ? "s" : ""));
    if (parts.length) {
      if (x.redRuns) parts.push(plural(x.redRuns, "run en échec", "runs en échec"));
      return parts.join(", ");
    }
    if (x.redRuns) return "Données à jour, " + plural(x.redRuns, "run en échec", "runs en échec");
    return "Tout tourne";
  }

  // Le ton du bandeau : rouge pour une alarme, ambre pour un contrôle périmé
  // ou un run rouge à données fraîches, vert sinon.
  function verdictTone(v) {
    const x = v || {};
    if (x.checkStale) return "warn";
    if (x.degraded) return "alert";
    if (x.redRuns) return "warn";
    return "ok";
  }

  // Le compteur à droite du titre.
  function verdictCount(v) {
    const x = v || {};
    const watched = x.watched != null ? x.watched : (x.total || 0);
    const head = (x.unmeasured || 0) > 0
      ? x.measured + " mesurées sur " + watched
      : watched + " brique" + (watched > 1 ? "s" : "") + " surveillée" + (watched > 1 ? "s" : "");
    return (x.paused || 0) > 0 ? head + " · " + x.paused + " en pause" : head;
  }

  // ── Export « Mes données, chez moi » ───────────────────────────────────
  // Le périmètre est CELUI de la sauvegarde automatique
  // (pipelines/backup_supabase.py::TABLES) : un seul critère, « ce que rien ne
  // sait refabriquer à l'identique », deux transports. tests/test_sante_view.mjs
  // vérifie que les deux listes et leurs colonnes de tri restent identiques.
  // Valeur = colonne(s) de tri, une clef composée s'écrit "col1,col2".
  const EXPORT_TABLES = {
    jobs: "id",
    job_scans: "id",
    user_profile: "key",
    user_profile_history: "id",
    profile_facts: "id",
    skill_radar: "id",
    business_ideas: "id",
    commitments: "id",
    uncomfortable_questions: "id",
    media_entries: "id",
    media_progress: "id",
    media_franchises: "id",
    media_releases: "id",
    jp_seen: "word",
    jp_words: "id",
    game_titles: "id",
    game_progress: "id",
    game_franchises: "id",
    game_releases: "id",
    gaming_wishlist: "id",
    gaming_stats_daily: "stat_date",
    article_feedback: "id",
    challenge_attempts: "id",
    history_notes: "iso",
    usage_events: "id",
    daily_briefs: "date",
    signal_tracking: "id",
    jarvis_conversations: "id",
    creator_episodes: "slug",
    creator_posts: "post_id",
    creator_post_readings: "post_id,read_at",
    creator_public_readings: "post_id,read_at",
    creator_audience: "network,day",
    daily_mirror: "mirror_date",
    daily_picks: "pick_date,rank",
    wiki_concepts: "id",
    claude_veille: "id",
    claude_ecosystem: "id",
    ai_landscape: "id",
    strava_activities: "id",
    strava_activities_raw: "id",
    tft_matches: "id",
    tft_match_lobby: "id",
    tft_match_traits: "id",
    tft_match_units: "id",
    tft_rank_history: "id",
    music_scrobbles: "id",
    music_scrobbles_raw: "id",
    music_artist_tags: "artist_name",
    music_genre_weekly: "week_start,genre",
    music_insights_weekly: "week_start",
    music_loved_tracks: "id",
    music_stats_daily: "stat_date",
    music_top_weekly: "id",
    weekly_analysis: "id",
    learning_recommendations: "id",
    weekly_challenges: "id",
    weekly_opportunities: "id",
    rte_usecases: "id",
    entities: "id",
    activity_briefs: "id",
  };
  // Plafond par défaut de PostgREST chez Supabase. La pagination avance du
  // nombre de lignes REÇUES, pas de ce plafond : un serveur qui renverrait
  // moins ne ferait pas sauter de lignes.
  const EXPORT_PAGE_SIZE = 1000;
  // Au-delà, le rappel passe à l'ambre. Même durée que la conservation des
  // archives de la sauvegarde automatique.
  const EXPORT_REMINDER_DAYS = 14;
  const EXPORT_STORAGE_KEY = "cockpit-export-last";
  const MONTHS_FR = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet",
                     "août", "septembre", "octobre", "novembre", "décembre"];

  // Les lignes-secrets se reconnaissent au nom de leur clé. Même expression
  // que pipelines/backup_supabase.py::SECRET_KEY_PATTERN (tests jumeaux).
  const SECRET_KEY_RE = /(api[_-]?key|token|secret|password|passphrase|passwd|credential|private[_-]?key)/i;
  // Table → colonne qui nomme la clé de chaque ligne. L'historique du profil
  // recopie les valeurs avant et après : sans lui, une clé retirée du profil
  // survivrait dans son historique.
  const SECRET_KEY_COLUMNS = { user_profile: "key", user_profile_history: "field_key" };

  function isSecretKey(name) { return SECRET_KEY_RE.test(String(name == null ? "" : name)); }

  // Rend { rows, removed } : les lignes gardées, et les NOMS des clés retirées
  // (jamais leurs valeurs), triés et sans doublon.
  function redactRows(table, rows) {
    const column = SECRET_KEY_COLUMNS[table];
    const list = Array.isArray(rows) ? rows : [];
    if (!column) return { rows: list, removed: [] };
    const kept = [], removed = [];
    for (const r of list) {
      const name = r && typeof r === "object" ? r[column] : null;
      if (isSecretKey(name)) {
        if (removed.indexOf(name) === -1) removed.push(name);
        continue;
      }
      kept.push(r);
    }
    return { rows: kept, removed: removed.sort() };
  }

  function orderClause(order) {
    return String(order || "").split(",").map(function (c) { return c.trim(); })
      .filter(Boolean).map(function (c) { return c + ".asc"; }).join(",");
  }

  // Requête d'une page : tri déterministe (sans ORDER BY, PostgREST ne garantit
  // pas la stabilité des pages), décalage = lignes déjà reçues.
  function exportPageQuery(order, offset, limit) {
    return "select=*&order=" + orderClause(order) +
           "&limit=" + (limit || EXPORT_PAGE_SIZE) + "&offset=" + Math.max(0, offset || 0);
  }

  // En-tête Content-Range de PostgREST : "0-999/3163", "*/0", "0-24/*".
  function parseContentRange(header) {
    const m = /^\s*(?:(\d+)-(\d+)|\*)\/(\d+|\*)\s*$/.exec(String(header || ""));
    if (!m) return null;
    return {
      from: m[1] != null ? Number(m[1]) : null,
      to: m[2] != null ? Number(m[2]) : null,
      total: m[3] === "*" ? null : Number(m[3]),
    };
  }

  // Faut-il s'arrêter après cette page ? Avec le total annoncé par le serveur,
  // dès qu'on l'a atteint ; sans lui, seulement sur une page vide (une page
  // courte peut venir d'un plafond serveur plus bas que le nôtre).
  function pageIsLast(pageLength, received, total) {
    if (!pageLength) return true;
    if (total != null) return received >= total;
    return false;
  }

  function pad2(n) { return (n < 10 ? "0" : "") + n; }

  function localIsoDate(date) {
    const d = date instanceof Date ? date : new Date(date);
    return d.getFullYear() + "-" + pad2(d.getMonth() + 1) + "-" + pad2(d.getDate());
  }

  function exportFileName(date, complete) {
    return "cockpit-mes-donnees-" + localIsoDate(date) + (complete === false ? "-incomplet" : "") + ".json";
  }

  // Entier lisible, espace insécable entre les milliers (indépendant de la
  // locale de la machine, donc testable).
  function fmtInt(n) {
    return String(Math.round(Number(n) || 0)).replace(/\B(?=(\d{3})+(?!\d))/g, " ");
  }

  function fmtBytes(n) {
    const b = Number(n) || 0;
    if (b < 1024) return fmtInt(b) + " o";
    if (b < 1024 * 1024) return fmtInt(b / 1024) + " ko";
    return (b / (1024 * 1024)).toFixed(1).replace(".", ",") + " Mo";
  }

  function fmtDayFr(ms) {
    const d = new Date(ms);
    return d.getDate() + " " + MONTHS_FR[d.getMonth()];
  }

  // Le rappel affiché sous le bouton. `last` = ce que le navigateur a retenu de
  // la dernière copie COMPLÈTE ({ at, bytes, ... }) ; il ne vaut que pour cet
  // appareil, et la phrase le dit.
  function exportReminder(last, now) {
    const at = last && last.at ? Date.parse(last.at) : NaN;
    if (!Number.isFinite(at)) {
      return { level: "none", days: null, text: "Aucune copie complète faite depuis cet appareil." };
    }
    const days = Math.max(0, Math.floor((now - at) / 86400000));
    const size = last.bytes ? " · " + fmtBytes(last.bytes) : "";
    let when;
    if (days === 0) when = "aujourd'hui";
    else if (days === 1) when = "hier";
    else when = "il y a " + days + " jours, le " + fmtDayFr(at);
    if (days >= EXPORT_REMINDER_DAYS) {
      return { level: "due", days: days,
               text: "Dernière copie complète " + when + " : il est temps d'en refaire une." };
    }
    return { level: "ok", days: days, text: "Dernière copie complète " + when + size + "." };
  }

  // Le fichier téléchargé. `tables` suit l'ordre d'EXPORT_TABLES, pour qu'un
  // même état de la base donne toujours le même fichier.
  function buildExportEnvelope(input) {
    const x = input || {};
    const tables = {}, counts = {};
    let rows = 0;
    for (const name of Object.keys(EXPORT_TABLES)) {
      if (!x.tables || !Object.prototype.hasOwnProperty.call(x.tables, name)) continue;
      const list = Array.isArray(x.tables[name]) ? x.tables[name] : [];
      tables[name] = list;
      counts[name] = list.length;
      rows += list.length;
    }
    const failed = (x.failed || []).map(function (f) {
      return { table: String(f.table), error: String(f.error || "erreur inconnue").slice(0, 200) };
    });
    return {
      format: "cockpit-mes-donnees",
      version: 1,
      exported_at: new Date(x.finishedAt || Date.now()).toISOString(),
      started_at: x.startedAt ? new Date(x.startedAt).toISOString() : null,
      complete: failed.length === 0,
      tables_count: Object.keys(tables).length,
      rows_total: rows,
      counts: counts,
      failed: failed,
      // Noms des clés retirées, jamais leurs valeurs : à ressaisir après une
      // restauration, depuis leur console d'origine.
      redacted_keys: x.redacted || {},
      note: "Copie privée faite depuis le cockpit. Clés d'API et jetons retirés. " +
            "Fichier en clair : le garder hors du dépôt.",
      tables: tables,
    };
  }

  // La phrase qui suit le téléchargement.
  function exportSummary(envelope, bytes) {
    const e = envelope || {};
    const failed = e.failed || [];
    const head = fmtInt(e.tables_count || 0) + " tables, " + fmtInt(e.rows_total || 0) +
                 " lignes, " + fmtBytes(bytes);
    if (!failed.length) return "Fichier enregistré : " + head + ".";
    return "Copie incomplète enregistrée (" + head + ") : " +
           plural(failed.length, "table illisible", "tables illisibles") + ", " +
           joinFr(failed.map(function (f) { return f.table; })) +
           ". Elle ne compte pas comme copie complète.";
  }

  const api = {
    DOMAINS, RENDER_LABELS, CHECK_STALE_MS, UNCLASSIFIED_KEY,
    renderOf, isDegraded, isRedRun, isPaused, rowDetail, ageDays, fmtAge,
    panelLabelMap, panelLabels, joinFr,
    effectSentence, pausedEffectSentence, sectionSummary, rowSummary, sectionStateLabel,
    groupByDomain, sectionNeedsOpen, globalVerdict, verdictKicker, verdictTone, verdictCount,
    EXPORT_TABLES, EXPORT_PAGE_SIZE, EXPORT_REMINDER_DAYS, EXPORT_STORAGE_KEY,
    isSecretKey, redactRows, orderClause, exportPageQuery, parseContentRange, pageIsLast,
    localIsoDate, exportFileName, fmtInt, fmtBytes, exportReminder, buildExportEnvelope,
    exportSummary,
  };
  if (typeof window !== "undefined") window.santeView = Object.assign(window.santeView || {}, api);
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})();
