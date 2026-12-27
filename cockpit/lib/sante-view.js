// cockpit/lib/sante-view.js
// Logique de présentation pure de l'onglet Santé : rendu d'un statut, âge
// lisible, libellés d'onglets, phrase d'effet, groupement par section,
// verdict global. Et la partie pure de l'export
// « Copie de tes données » : périmètre, filtre des secrets, pagination,
// rappel de la dernière copie, enveloppe du fichier.
// Script classique compatible Babel standalone : expose window.santeView.
// Guard module.exports => testable sous node (tests/test_sante_view.mjs).
//
// CONTRAINTE : aucune dépendance au DOM, à React ou à window.COCKPIT_DATA.
(function () {
  // Ordre FIXE des sections. Il ne dépend pas de l'état : une page dont la
  // structure change avec la gravité ne se mémorise pas. L'urgence est portée
  // par le titre et les voyants. Les intitulés sont ceux de la navigation
  // (cockpit/nav.js) : un domaine porte le nom de l'endroit qu'il alimente.
  const DOMAINS = [
    { key: "veille_ia",        label: "Brief" },
    { key: "apprentissage",    label: "Apprentissage" },
    { key: "veille_satellite", label: "Veille" },
    { key: "mediatheque",      label: "Médiathèque" },
    { key: "perso",            label: "Personnel" },
    { key: "business",         label: "Business" },
    { key: "socle",            label: "Coulisses" },
  ];
  const UNCLASSIFIED_KEY = "__unclassified";

  // Le mot d'une case qui n'est pas en panne, lu par un lecteur d'écran.
  const CALM = {
    ok: "à jour", resting: "au repos", paused: "en pause", unknown_freshness: "fraîcheur inconnue",
    degraded: "dernier passage en échec", unknown: "état inconnu",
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
  // Deux autres statuts (pipelines/pipeline_health.py) :
  // `degraded` = run rouge MAIS données à jour sous leur seuil, `paused` =
  // pause déclarée. Attention au piège de vocabulaire : le statut `degraded`
  // n'est PAS « dégradé » au sens de isDegraded() ci-dessous, qui désigne les
  // seules alarmes (en panne, figé), celles que compte le bandeau du Brief.
  //
  // Un passage en échec dont les données tiennent sous leur délai n'est pas une
  // panne (ADR-68). Tant que sql/040 n'est pas appliquée, la base refuse le mot
  // `degraded` et le contrôle écrit `failing` : la règle est donc aussi tenue
  // ici, une fois pour tous ceux qui lisent un état (Santé, Brief, navigation,
  // Mes jeux). Elle se juge à l'heure du relevé, comme dans le contrôle : jugée
  // à l'heure qu'il est, elle rallumerait tout chaque matin avant son passage.
  function renderOf(row) {
    const status = (row && row.status) || "unknown";
    if (status === "failing") return isFresh(row, Date.parse(row.checked_at)) ? "degraded" : "failing";
    if (status === "stale" || status === "degraded" || status === "paused") return status;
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

  // Âge de la dernière donnée valide. Repli sur le dernier run réussi quand
  // aucune sonde de fraîcheur n'existe.
  function ageDays(row, now) {
    const ref = (row && (row.data_last_seen || row.last_success_at)) || null;
    if (!ref) return null;
    return (now - new Date(ref).getTime()) / 86400000;
  }

  // Même convention que le bandeau du Brief : jours au-delà de 48 h, heures en
  // deçà. Jamais « 0 h » : une donnée existe depuis au moins une heure. Sans
  // date, rien ("") : le Brief et le bandeau des onglets l'écrivent dans une
  // phrase, un null y casserait la page.
  function fmtAge(row, now) {
    const d = ageDays(row, now);
    if (d === null) return "";
    if (d >= 2) return Math.floor(d) + " j";
    return Math.max(1, Math.floor(d * 24)) + " h";
  }

  // ── Bandeau d'alarme affiché en tête des onglets ──
  // Le Brief est le point de passage quotidien : il porte TOUTES les pannes.
  // Sans ça, une alerte n'atteint que l'onglet propriétaire du pipeline en
  // panne, c'est-à-dire l'onglet que la panne a fait déserter.
  // Ailleurs, seulement les pannes de l'onglet : un bandeau Strava sur Gaming
  // serait du bruit.
  //
  // `recent` : moins de 7 jours, une nouvelle, encore actionnable. `old` : une
  // décision déjà prise, un simple décompte. Une panne sans aucune date (jamais
  // un passage réussi) est récente tant que le compteur d'échecs du contrôle
  // n'est pas plein. Le plus frais d'abord ; à âge AFFICHÉ égal, la panne
  // franche avant le run à vide, puis l'ordre alphabétique (deux lignes « 2 j »
  // ne se trient pas sur une précision invisible au lecteur).
  //
  // `checkStale` surveille le surveillant : si le contrôle n'a pas tourné
  // depuis 48 h (deux fois sa cadence), un « tout va bien » périmé serait pire
  // que rien.
  const RECENT_DAYS = 7;
  function isRecent(row, now) {
    const days = ageDays(row, now);
    return days === null ? failuresOf(row) < FAILURES_CAP : days < RECENT_DAYS;
  }
  function bannerModel(rows, panelId, now) {
    const all = rows || [];
    const mine = panelId === "brief" ? all : all.filter((r) => (r.panels || []).includes(panelId));
    const hits = mine.filter(isDegraded).map((row) => ({ row, days: ageDays(row, now) }));
    hits.sort((a, b) => {
      if (a.days === null || b.days === null) return (a.days === null) - (b.days === null);
      const byAge = Math.floor(a.days) - Math.floor(b.days);
      if (byAge) return byAge;
      const rank = (h) => (h.row.status === "failing" ? 0 : 1);
      return rank(a) - rank(b) || String(a.row.label).localeCompare(String(b.row.label), "fr");
    });
    const lastCheck = all.reduce((max, r) => Math.max(max, r.checked_at ? new Date(r.checked_at).getTime() : 0), 0);
    const sorted = hits.map((h) => h.row);
    return {
      hits: sorted,
      recent: sorted.filter((r) => isRecent(r, now)),
      old: sorted.filter((r) => !isRecent(r, now)),
      checkStale: mine.length > 0 && lastCheck > 0 && now - lastCheck > CHECK_STALE_MS,
      lastCheck: lastCheck || null,
    };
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

  function joinFr(items) {
    const a = (items || []).filter(Boolean);
    if (!a.length) return "";
    if (a.length === 1) return a[0];
    return a.slice(0, -1).join(", ") + " et " + a[a.length - 1];
  }

  function plural(n, one, many) { return n + " " + (n > 1 ? many : one); }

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
    return out;
  }

  // ── Tableau d'annonciateurs (onglet Santé) ─────────────────────────────
  // Une case par collecte, rangée par domaine. Le nom gravé sur la case est
  // court ; l'ordre de cette liste fait la place des cases dans leur domaine,
  // quel que soit leur état : une case qui change de place avec la gravité ne
  // se retrouve pas de mémoire. Une collecte absente d'ici garde son libellé
  // et se range en fin de domaine. C'est aussi le seul nom d'une collecte, sur
  // sa case, sur sa fiche et dans Jarvis Lab.
  const TILE_NAMES = {
    daily_digest: "Veille IA", veille_picks: "Sélection",
    weekly_analysis: "Analyses", daily_mirror_routine: "Miroir",
    sport_sync: "Sport", gaming_sync: "Jeux vidéo", anime_sync: "Anime, ciné", news_sync: "Actualités",
    anime_tracker_sync: "Animes", tmdb_tracker_sync: "Films, TV", jp_vocab_sync: "Japonais",
    strava_sync: "Strava", withings_sync: "Withings", steam_sync: "Steam", igdb_tracker_sync: "Jeux suivis", lastfm_sync: "Last.fm",
    creator_sync: "Chaîne", jobs_radar_routine: "Offres",
    pipeline_health: "Contrôle", backup_supabase: "Sauvegarde",
  };
  // La collecte qui surveille les autres, et celle qui copie les saisies.
  const CONTROL_ID = "pipeline_health";
  const BACKUP_ID = "backup_supabase";
  // Le contrôle ne relit que les 15 derniers passages (RUNS_TO_INSPECT dans
  // pipelines/pipeline_health.py) : à 15 échecs, on ne sait pas combien il y en
  // a eu avant.
  const FAILURES_CAP = 15;
  const failuresOf = (row) => Number(row && row.consecutive_failures) || 0;

  const MONTHS_SHORT = ["janv.", "févr.", "mars", "avr.", "mai", "juin", "juil.", "août", "sept.", "oct.", "nov.", "déc."];

  // Un deux-points, un guillemet ou un nombre ne se retrouve pas seul au bord
  // d'une ligne.
  const typo = (s) => (s ? String(s).replace(/ ([:;?!»])/g, "\u00a0$1").replace(/« /g, "«\u00a0").replace(/(\d) (?=[a-zà-ÿ])/g, "$1\u00a0") : null);

  // Un moment, dit comme on le dirait. « 14 h 36 » aujourd'hui, « hier 22 h 40 »,
  // « 13 juil. » ; en toutes lettres avec `long` : « aujourd'hui à 14 h 36 »,
  // « hier à 22 h 40 », « le 13 juillet ». L'heure ne se coupe pas en fin de
  // ligne (espaces insécables). Les colonnes surveillées mélangent jours et
  // horodatages : un jour seul (minuit UTC) n'a pas d'heure à donner.
  function whenFr(value, now, long) {
    if (value === null || value === undefined || value === "") return null;
    const m = /^(\d{4})-(\d{2})-(\d{2})(?:T00:00:00(?:\.0+)?(?:Z|\+00:00))?$/.exec(String(value));
    const d = m ? new Date(+m[1], +m[2] - 1, +m[3]) : new Date(value);
    if (isNaN(d.getTime())) return null;
    const n = new Date(now);
    const dayStart = (x) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
    const gap = Math.round((dayStart(n) - dayStart(d)) / 86400000);
    const hour = m ? "" : d.getHours() + "\u00a0h\u00a0" + pad2(d.getMinutes());
    if (gap <= 0) return long ? "aujourd'hui" + (hour ? " à " + hour : "") : hour || "aujourd'hui";
    if (gap === 1) return "hier" + (hour ? (long ? " à " : " ") + hour : "");
    const day = d.getDate() === 1 ? "1er" : String(d.getDate());
    const year = d.getFullYear() === n.getFullYear() ? "" : " " + d.getFullYear();
    return long ? "le " + day + " " + MONTHS_FR[d.getMonth()] + year : day + " " + MONTHS_SHORT[d.getMonth()] + year;
  }

  // Un délai : « 30 heures », « 4 jours » au-delà de deux jours.
  function spanFr(hours) {
    const h = Number(hours);
    if (!Number.isFinite(h)) return null;
    return h >= 48 ? Math.floor(h / 24) + " jours" : plural(Math.max(1, Math.round(h)), "heure", "heures");
  }

  // Les données tiennent-elles encore sous leur délai d'alerte ? Un passage en
  // échec ne fige rien tant que oui. Sans délai déclaré, on ne peut pas le dire.
  function isFresh(row, now) {
    if (!row || !row.data_last_seen || row.max_age_hours === null || row.max_age_hours === undefined) return false;
    return (now - new Date(row.data_last_seen).getTime()) / 3600000 <= Number(row.max_age_hours);
  }

  // Les textes du relevé sont écrits pour le journal de GitHub (« Aucun run
  // depuis 2239.6 h », tirets longs, flèches, noms de tables). À l'écran : des
  // jours, le mot « passage » comme sur les boutons, une incise entre
  // parenthèses, une suite après deux-points. Rend des morceaux { text, kind } ;
  // kind dit ce qui s'ouvre ou se copie d'un geste : "code" (une commande entre
  // accents graves, telle quelle), "site" (une console en ligne), "workflow" (un
  // traitement à relancer chez GitHub), "doc" (un document du dépôt, `name` sans
  // dossier), "key" (le nom d'une clé).
  const LINKED = /((?:[a-z0-9-]+\.)+(?:com|ai|io|org|tv)(?:\/[a-z0-9_-]+)*)|docs\/((?:[a-z0-9-]+\/)*[a-z0-9-]+)\.md|([a-z0-9_-]+\.yml)|\b([A-Z][A-Z0-9]*(?:_[A-Z0-9]+)+)\b/g;
  const PLAINER = [
    [/\bRuns? au vert mais \S+ n'a rien reçu depuis\b/g, "Ses passages réussissent, mais rien n'arrive depuis"],
    [/\bAucune écriture dans \S+ depuis\b/g, "Rien de reçu depuis"],
    [/\ble cron ne se déclenche plus\b/g, "GitHub ne la lance plus"],
    [/\bWorkflow (désactiv|supprim)é/g, (w, verb) => verb[0].toUpperCase() + verb.slice(1) + "ée"],
    [/\bworkflow (désactiv|supprim)é/g, "$1ée"],
    [/\bLe réactiver dans l'onglet Actions\b/g, "La réactiver dans l'onglet Actions"],
    [/\ble log\b/g, "le journal"],
    [/\s*\(ADR-\d+\)/g, ""],
    [/\s*→\s*/g, ", puis "],
    [/\s+·\s+/g, ", "],
    // Le contrôle abrège ses délais : « depuis 19 j », « depuis 30,5 h ».
    [/\b(depuis|tous les|seuil\s*:)\s+(\d+)([.,]\d+)?\s(h|j)\b(?!\s*\d)/g, (w, lead, n, part, unit) =>
      lead + " " + (unit === "j" ? plural(Number(n), "jour", "jours") : spanFr(Number(n + (part || "").replace(",", "."))))],
    [/(\d+)(?:[.,]\d+)? h\b/g, (whole, h) => (Number(h) >= 48 ? Math.floor(Number(h) / 24) + " jours" : whole)],
    [/\b([Rr])uns?\b/g, (w, r) => (r === "R" ? "Passage" : "passage") + (/s$/.test(w) ? "s" : "")],
    [/\bAucun passage depuis [^(]*\(seuil : ([^)]*)\) : GitHub ne la lance plus/, "GitHub ne la lance plus : elle doit passer au moins tous les $1"],
  ];
  function textParts(raw) {
    const out = [];
    const dash = /\s+\p{Pd}\s+/u;
    String(raw === null || raw === undefined ? "" : raw).split("`").forEach(function (part, i) {
      if (!part) return;
      if (i % 2) { out.push({ text: part, kind: "code" }); return; }
      const pieces = part.split(dash);
      const joined = pieces.length === 3 ? pieces[0] + " (" + pieces[1] + "), " + pieces[2] : pieces.length === 2 ? pieces.join(" : ") : pieces.join(", ");
      const said = typo(PLAINER.reduce((text, [from, to]) => text.replace(from, to), joined)) || "";
      let at = 0;
      for (const m of said.matchAll(LINKED)) {
        if (m.index > at) out.push({ text: said.slice(at, m.index) });
        out.push(m[2] ? { text: m[0], kind: "doc", name: m[2] } : { text: m[0], kind: m[1] ? "site" : m[4] ? "key" : "workflow" });
        at = m.index + m[0].length;
      }
      if (at < said.length) out.push({ text: said.slice(at) });
    });
    return out;
  }
  const plainText = (raw) => textParts(raw).map(function (p) { return p.text; }).join("");

  // Le geste qui répare, prêt à mettre en liste : { cause, steps: [{ parts, acts }] }.
  // Le contrat l'écrit toujours pareil (docs/architecture/pipelines.yaml, tenu par
  // tests/test_pipeline_health_catalogue.py) : une phrase dit la cause probable,
  // puis une étape par ligne, « 1. », « 2. ». `acts` : ce que l'étape cite et que
  // la page change en bouton, dans l'ordre du texte ; la phrase dit alors la chose
  // (« le mode d'emploi », « la collecte ») et non son chemin. kind : "run" (ouvrir
  // le dernier passage), "doc" (un mode d'emploi, `name`), "workflow" (relancer,
  // `name`), "secrets" (les clés gardées chez GitHub), "site" (`name`, `path`),
  // "code" (une commande à copier). `hasGuide(nom)` : ce mode d'emploi existe-t-il ?
  // Un texte d'avant décembre 2026 tient en un paragraphe : le mode d'emploi qu'il
  // cite le remplace, sinon il fait une seule étape.
  const ACTS = /`([^`]+)`|\bdocs\/(?:[a-z0-9-]+\/)*([a-z0-9-]+)\.md|\b([a-z0-9_-]+\.yml)\b|\b((?:[a-z0-9-]+\.)+(?:com|ai|io|org|tv))((?:\/[\w-]+)*)|\b([A-Z][A-Z0-9]*(?:_[A-Z0-9]+)+)\b|\b(secrets? GitHub)\b|\b(?:[Oo]uvrir|[Ll]ire) le (?:dernier (?:passage|run)|log du run)\b/g;
  const OWN = { backup_supabase: "la sauvegarde", pipeline_health: "le contrôle" };
  function stepOf(text, row, hasGuide) {
    const acts = [];
    const add = (kind, name, path) => { if (!acts.some((a) => a.kind === kind && a.name === name)) acts.push(path ? { kind, name, path } : name ? { kind, name } : { kind }); };
    for (const m of text.matchAll(ACTS)) {
      if (m[1]) add("code", m[1]);
      else if (m[2]) { if (hasGuide(m[2])) add("doc", m[2]); }
      else if (m[3]) add("workflow", m[3]);
      else if (m[4]) add("site", m[4], m[5]);
      else if (m[6] || m[7]) { if (/secret/i.test(text)) add("secrets"); }
      else add("run");
    }
    const itself = OWN[row.pipeline_id] || "la collecte";
    const named = (id) => (id === row.pipeline_id ? itself : TILE_NAMES[id]);
    const said = text.split("`").map((bit, i) => (i % 2 ? bit : bit
      .replace(/\s*\(cf\. docs\/[\w/-]+\.md\)|\s*:\s*docs\/[\w/-]+\.md/g, "")
      .replace(/docs\/(?:[\w-]+\/)*([\w-]+)\.md/g, (whole, name) => (hasGuide(name) ? "le mode d'emploi" : whole))
      .replace(/\ble workflow(?: [a-z]+(?:_[a-z]+)+)?\b/g, itself)
      .replace(/\b([a-z0-9_-]+)\.yml\b/g, (whole, name) => named(name.replace(/-/g, "_")) || whole)
      .replace(/(?<![\w/.])[a-z]+(?:_[a-z]+)+(?!\w|\/|\.\w)/g, (id) => named(id) || id)
      .replace(/((?:[a-z0-9-]+\.)+(?:com|ai|io|org|tv))(?:\/[\w-]+)+/g, "$1"))).join("`");
    return { parts: textParts(said), acts };
  }
  function fixOf(row, hasGuide) {
    const lines = String((row && row.remediation) || "").split("\n").map((l) => l.trim()).filter(Boolean);
    if (!lines.length) return null;
    const numbered = /^\d+\.\s+/, step = (l) => stepOf(l.replace(numbered, ""), row, hasGuide || (() => true));
    if (lines.length === 1 && !numbered.test(lines[0])) {
      const only = step(lines[0]), guide = only.acts.find((a) => a.kind === "doc");
      return { cause: null, steps: [guide ? { parts: [{ text: "Le mode d'emploi donne les étapes, une par une." }], acts: [guide] } : only] };
    }
    const headed = !numbered.test(lines[0]);
    return { cause: headed ? plainText(lines[0]) : null, steps: lines.slice(headed ? 1 : 0).map(step) };
  }

  // Le contrôle n'a pas de sonde de fraîcheur, mais l'heure de son relevé
  // (checked_at) est écrite sur chaque ligne : c'est elle qui dit s'il tourne.
  // Une panne de son propre passage reste une panne ordinaire.
  function isControl(row, b) {
    return !!(row && b && b.lastCheck) && row.pipeline_id === CONTROL_ID && !DEGRADED[renderOf(row)];
  }

  // Une pause, telle que le contrôle l'écrit dans last_error : « En pause depuis
  // le 25 août 2026 : abonnement requis ». Son état (sans l'année en cours), sa
  // date et sa raison.
  function pauseOf(row, now) {
    const said = plainText(row.last_error), m = /^(En pause[^:]*?)\s*(?:\.|:\s*(.+))?$/.exec(said);
    const state = m ? m[1].replace(" " + new Date(now).getFullYear(), "") : "En pause", why = (m ? m[2] : said) || "";
    return { state: state, since: (/depuis .+/.exec(state) || [])[0] || null, why: why.charAt(0).toUpperCase() + why.slice(1) };
  }

  // Le tableau. `recent` et `old` viennent de bannerModel : le nombre de cases
  // allumées est celui du Brief et de la navigation, jamais un autre compte.
  // Une case porte :
  // - tone : "bad" allumée (panne de moins d'une semaine), "lost" valeur teintée
  //   (panne ancienne, connue), "known" ambre (passage en échec, données à jour),
  //   rien sinon ;
  // - value, note : ce qu'elle affiche sous son nom. Un nombre de jours
  //   seulement s'il apprend quelque chose, et le mot de l'état à côté : la
  //   couleur ne le dit jamais seule. "" : à jour, le nom suffit ; null : inconnu ;
  // - at : ce qu'une case éteinte dit de plus quand la place ne manque pas,
  //   l'heure de sa dernière collecte ou le jour de sa mise en pause ;
  // - state, said : son état en un mot, et la phrase lue par un lecteur d'écran.
  // Contrôle arrêté : le relevé entier est douteux. La seule case allumée est
  // alors la sienne, et une collecte qui allait bien n'affiche plus rien de sûr.
  function boardModel(rows, now) {
    const all = rows || [];
    const m = bannerModel(all, "brief", now);
    const order = Object.keys(TILE_NAMES);
    const rank = (r) => { const i = order.indexOf(r.pipeline_id); return i < 0 ? order.length : i; };
    const tile = (row) => {
      const render = renderOf(row), broken = DEGRADED[render] === true, control = isControl(row, m);
      const lit = broken && m.recent.indexOf(row) >= 0;
      const tone = control ? (m.checkStale ? "warn" : null) : broken ? (lit && !m.checkStale ? "bad" : "lost") : render === "degraded" ? "known" : null;
      const lost = m.checkStale && !tone && render !== "paused";
      const state = control ? (m.checkStale ? "à l'arrêt" : "à jour")
        : broken ? (lit ? "en panne" : "à l'arrêt")
        : lost ? "état inconnu depuis le dernier relevé" : CALM[render];
      const last = control ? ["dernier relevé", m.lastCheck] : row.data_last_seen ? ["dernières données", row.data_last_seen] : ["dernier passage réussi", row.last_success_at];
      const hours = last[1] ? (now - new Date(last[1]).getTime()) / 3600000 : null, days = Math.floor((hours || 0) / 24);
      const aged = (word) => (days >= 1 ? { value: days + "\u00a0j", note: word } : { value: word });
      const shown = control ? (m.checkStale ? aged(state) : { value: "" })
        : broken ? aged(state)
        : lost ? { value: null }
        : render === "degraded" ? { value: "en échec" } : render === "paused" ? { value: "en pause" }
        : render === "unknown" ? aged("inconnu") : render === "unknown_freshness" ? { value: "inconnu" }
        : render === "resting" ? (days >= 1 ? aged("au repos") : { value: "" }) : { value: "" };
      return {
        id: row.pipeline_id || row.label, row, name: TILE_NAMES[row.pipeline_id] || null, tone, state,
        value: shown.value, note: shown.note || null,
        at: m.checkStale ? null : render === "paused" ? pauseOf(row, now).since : shown.value === "" ? whenFr(control ? m.lastCheck : row.last_success_at || row.data_last_seen, now) : null,
        said: state + (hours === null ? "" : ", " + last[0] + " il y a " + spanFr(hours)),
      };
    };
    const groups = groupByDomain(all).map((g) => ({
      key: g.key, label: g.label,
      tiles: g.rows.slice().sort((a, b) => rank(a) - rank(b) || String(a.label).localeCompare(String(b.label), "fr")).map(tile),
    }));
    const of = (name) => all.filter((r) => renderOf(r) === name);
    const red = all.filter(isRedRun);
    // La fiche ouverte d'office quand il y a la place : le geste le plus pressé.
    const first = (m.checkStale && all.find((r) => r.pipeline_id === CONTROL_ID)) || m.recent[0] || m.old[0] || red[0] || null;
    const blind = of("unknown_freshness").concat(of("unknown")).filter((r) => !isControl(r, m));
    return { ...m, groups, total: all.length, redRuns: red, paused: of("paused"), unmeasured: blind, first: first ? first.pipeline_id || first.label : null };
  }

  // Le titre et la ligne de l'onglet : la nouvelle, pas une description.
  // `boot` : le démarrage (window.COCKPIT_DATA). Une table vide et une lecture qui a
  // échoué, seule (`failed`) ou avec tout le reste (`offline`), ne disent pas la
  // même chose, et aucune des deux ne dit que tout va bien. « Tout fonctionne »
  // demande que tout ait été mesuré : sinon, au mieux, aucune panne n'est connue.
  function boardNews(b, now, boot) {
    const say = (title, detail) => ({ title: title, detail: typo(detail) });
    if (!b.total) {
      return boot.offline || boot.failed.includes("pipeline_health") ? say("L'état des collectes n'a pas pu être lu", "La base n'a pas répondu")
        : say("Aucun relevé", "Le contrôle n'a rien écrit : rien ne dit que tout va bien, ni le contraire.");
    }
    const at = b.lastCheck ? whenFr(b.lastCheck, now, true) : null;
    if (b.checkStale) return say("Le contrôle est arrêté", "Dernier relevé " + at + " : ce tableau peut être faux.");
    const red = b.redRuns.length, late = red + " en échec mais à jour";
    const calm = !b.recent.length && !b.old.length && !red;
    const blind = b.unmeasured.length, dark = blind * 2 > b.total;
    const parts = [];
    let title = dark ? "État inconnu" : blind ? "Aucune panne connue" : "Tout fonctionne";
    if (b.recent.length) {
      title = plural(b.recent.length, "source en panne", "sources en panne");
      if (b.old.length) parts.push(plural(b.old.length, "autre à l'arrêt", "autres à l'arrêt") + " depuis plus d'une semaine");
      if (red) parts.push(late);
    } else if (b.old.length) {
      title = plural(b.old.length, "source à l'arrêt", "sources à l'arrêt");
      parts.push(red ? late : "rien de nouveau cette semaine");
    } else if (red) {
      title = plural(red, "passage en échec", "passages en échec");
      parts.push("données encore à jour");
    }
    if (blind && (calm || dark)) parts.push(plural(blind, "collecte sans mesure", "collectes sans mesure"));
    if (!parts.length) parts.push(plural(b.total - b.paused.length, "collecte suivie", "collectes suivies"));
    if (calm && b.paused.length) parts.push(b.paused.length + " en pause");
    // « contrôle à 17 h 30 » passe à la ligne d'un bloc.
    if (at) parts.push(("contrôle " + at.replace(/^aujourd'hui /, "")).replace(/ à /, "\u00a0à\u00a0"));
    const text = parts.join(", ");
    return say(title, text.charAt(0).toUpperCase() + text.slice(1));
  }

  // La fiche d'une collecte : son état en une ligne, puis ce qu'on en sait.
  // Construite sur les dates du relevé (« Dernier run : failure » n'apprend
  // rien) ; seuls le silence et la pause gardent la cause écrite par le contrôle.
  // `b` : le tableau (boardModel), pour l'heure du relevé.
  function storyOf(row, now, b) {
    const say = (state, tone, detail) => ({ state: typo(state), tone: tone, detail: typo(detail) });
    const since = (v) => whenFr(v, now, true).replace(/^aujourd'hui à /, "");
    // « du contrôle d'hier, 17 h 30 », « du 17 août »
    const dated = (v) => whenFr(v, now, true).replace(/^le /, "du ").replace(/^(aujourd'hui|hier)/, "d'$1").replace(/ à /, ", ");
    const render = renderOf(row), broken = DEGRADED[render] === true;
    if (isControl(row, b)) {
      return b.checkStale
        ? say("À l'arrêt depuis " + since(b.lastCheck), "warn", "Tout ce tableau date de là : une panne plus récente n'y figure pas, une panne réparée y reste.")
        : say("À jour", "good", "Passé 2 jours sans relevé, tout ce tableau devient douteux.");
    }
    if (b && b.checkStale && render !== "paused") {
      const was = broken ? "En panne" : render === "degraded" ? "Passage en échec" : render === "unknown" ? "État inconnu" : "Rien à signaler";
      return say(was + " au relevé " + dated(b.lastCheck), broken ? "bad" : render === "degraded" ? "warn" : null,
        "Le contrôle est arrêté depuis : son état d'aujourd'hui est inconnu.");
    }
    const seen = row.data_last_seen, good = row.last_success_at;
    const down = isRecent(row, now) ? "En panne" : "À l'arrêt"; // le mot de sa case
    const fails = failuresOf(row), full = fails >= FAILURES_CAP;
    const failed = fails < 2 ? "Dernier passage en échec" : "En échec, " + (full ? "au moins " : "") + fails + " passages de suite";
    const sentence = (text) => text.replace(/([^.!?…])\s*$/, "$1.");
    if (render === "degraded") {
      return say(failed, "warn", isFresh(row, now) ? "Rien n'est figé pour l'instant : ses dernières données sont encore à jour."
        : "Ses données étaient encore à jour au contrôle " + dated(row.checked_at) + ".");
    }
    if (render === "failing") {
      if (!seen && !good) return say(failed, "bad", "Aucun passage réussi n'a été retrouvé.");
      // Compteur plein : le dernier succès est hors de ce que le contrôle relit,
      // sa date n'est pas assez sûre pour en tirer une phrase.
      const idle = seen && good && !full && new Date(good).getTime() - new Date(seen).getTime() > 2 * 86400000;
      return say(down + " depuis " + since(seen || good), "bad", idle ? "Son dernier passage réussi, " + whenFr(good, now, true) + ", n'avait déjà rien apporté de neuf." : null);
    }
    if (render === "stale") return say(down + (seen || good ? " depuis " + since(seen || good) : ""), "bad", sentence(plainText(row.last_error)));
    if (render === "paused") { const p = pauseOf(row, now); return say(p.state, null, sentence(p.why)); }
    if (render === "resting") return say("Au repos", null, "Rien de nouveau depuis " + spanFr(ageDays(row, now) * 24) + ". Aucun délai d'alerte n'est fixé pour elle : ce peut être normal.");
    if (render === "unknown_freshness") return say("Dernier passage réussi", null, "La fraîcheur de ses données n'est pas mesurée : ce calme ne prouve rien.");
    if (render === "unknown") {
      return seen ? say("Aucun passage lisible chez GitHub", null, isFresh(row, now) ? "Ses données, elles, sont à jour." : "Ses dernières données ont " + spanFr(ageDays(row, now) * 24) + ".")
        : say("État inconnu", null, "Aucun passage concluant et aucune mesure au dernier relevé.");
    }
    // Entre deux contrôles, des données qui étaient à jour peuvent passer leur
    // délai : l'état vaut pour l'heure où il a été relevé, et le dit.
    const limit = "Alerte après " + spanFr(row.max_age_hours) + " sans données nouvelles";
    return isFresh(row, now) || !row.checked_at ? say("À jour", "good", limit + ".")
      : say("À jour au contrôle " + dated(row.checked_at), null, limit + " : le prochain contrôle tranchera.");
  }

  // Les données clés de la fiche. N'y est pas ce que sa ligne d'état dit déjà :
  // la date des données d'une collecte arrêtée, celle d'une pause, le compte des
  // échecs d'une autre.
  function factsOf(row, now, b) {
    if (isControl(row, b)) return b.checkStale ? [] : [{ key: "check", label: "Dernier relevé", value: whenFr(b.lastCheck, now, true) }];
    const fails = failuresOf(row), broken = isDegraded(row);
    const told = typo(broken ? whenFr(row.data_last_seen || row.last_success_at, now, true) : isPaused(row) ? pauseOf(row, now).state : null) || "";
    const fresh = (iso) => { const day = whenFr(iso, now, true); return day && told.endsWith(typo(day)) ? null : day; };
    return [
      { key: "seen", label: "Dernières données", value: broken ? null : fresh(row.data_last_seen) },
      { key: "run", label: "Dernier passage", value: fresh(row.last_run_at) },
      { key: "fails", label: "Échecs d'affilée", value: broken && fails && (row.data_last_seen || row.last_success_at) ? (fails >= FAILURES_CAP ? "au moins " : "") + fails : null },
    ].filter((f) => f.value);
  }

  // Ce que la collecte alimente : les onglets qu'on peut ouvrir d'ici, et la
  // phrase qui dit ce qu'ils montrent en attendant. `gone` : les onglets
  // déclarés n'existent plus, la collecte ne sert donc plus à rien ici.
  function feedsOf(row, nav, now, b) {
    const labels = panelLabelMap(nav);
    const declared = (row && row.panels) || [];
    const tabs = declared.filter((id, i) => labels.has(id) && declared.indexOf(id) === i).map((id) => ({ id: id, label: labels.get(id) }));
    const one = tabs.length === 1, render = renderOf(row);
    const shown = (one ? "L'onglet " + tabs[0].label : tabs.length < 4 ? "Les onglets " + joinFr(tabs.map((t) => t.label)) : "Ces " + tabs.length + " onglets") + (one ? " montre" : " montrent");
    let effect = null;
    // Une collecte du socle n'alimente aucun onglet : son effet est écrit dans
    // le contrat (docs/architecture/pipelines.yaml).
    if (!declared.length) effect = (row && row.impact) ? plainText(row.impact) : null;
    else if (!tabs.length) effect = "L'onglet qu'elle alimentait a été retiré du cockpit\u00a0: rien ne lit plus ses données ici.";
    else if (render === "paused") effect = shown + " les données d'avant la pause.";
    else if (DEGRADED[render] && !(b && b.checkStale)) effect = shown + " encore les données d'avant la panne.";
    return { tabs: tabs, gone: declared.length > 0 && !tabs.length, effect: typo(effect) };
  }

  // ── « Copie de tes données » ───────────────────────────────────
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
    return (d.getDate() === 1 ? "1er" : d.getDate()) + " " + MONTHS_FR[d.getMonth()];
  }

  // Ce que la copie protège que la sauvegarde ne protège plus. Une base sans la
  // migration sql/040 ne sait pas noter une pause : la ligne manque au relevé.
  function backupNote(rows) {
    if (!rows || !rows.length) return null;
    const row = rows.find((r) => r.pipeline_id === BACKUP_ID);
    const how = !row ? "ne tourne pas" : isPaused(row) ? "est en pause" : isDegraded(row) ? "est à l'arrêt" : null;
    return how ? typo("La sauvegarde automatique " + how + " : seule cette copie protège tes saisies.") : null;
  }

  // Le rappel affiché sous le bouton. `last` = ce que le navigateur a retenu de
  // la dernière copie COMPLÈTE ({ at, bytes, ... }) ; il ne vaut que pour cet
  // appareil, et la phrase le dit.
  function exportReminder(last, now) {
    const at = last && last.at ? Date.parse(last.at) : NaN;
    if (!Number.isFinite(at)) {
      return { level: "none", days: null, text: "Aucune copie complète faite depuis cet appareil." };
    }
    // Des jours du calendrier : faite hier soir, c'était hier.
    const dayStart = (ms) => { const x = new Date(ms); return new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime(); };
    const days = Math.max(0, Math.round((dayStart(now) - dayStart(at)) / 86400000));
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
           plural(failed.length, "table non lue", "tables non lues") + ", " +
           joinFr(failed.map(function (f) { return f.table; })) +
           ". Elle ne compte pas comme copie complète.";
  }

  const api = {
    DOMAINS, CHECK_STALE_MS, UNCLASSIFIED_KEY,
    renderOf, isDegraded, isRedRun, isPaused, ageDays, fmtAge, bannerModel,
    TILE_NAMES, CONTROL_ID, BACKUP_ID, FAILURES_CAP, typo, whenFr, spanFr, isFresh, textParts, plainText,
    boardModel, boardNews, storyOf, factsOf, feedsOf, fixOf,
    panelLabelMap, joinFr,
    groupByDomain,
    EXPORT_TABLES, EXPORT_PAGE_SIZE, EXPORT_REMINDER_DAYS, EXPORT_STORAGE_KEY,
    isSecretKey, redactRows, orderClause, exportPageQuery, parseContentRange, pageIsLast,
    localIsoDate, exportFileName, fmtInt, fmtBytes, backupNote, exportReminder, buildExportEnvelope,
    exportSummary,
  };
  if (typeof window !== "undefined") window.santeView = Object.assign(window.santeView || {}, api);
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})();
