// cockpit/lib/jobs-view.js
// Logique pure de l'onglet Jobs Radar : répartition des offres dans les zones
// (à décider / rattrapage / tes candidatures / reste du scan), écriture de
// chaque geste de tri et son inverse pour « Annuler », sérialisation des
// raisons de « Pas pour moi », familles de rôle et stades lisibles, santé du
// radar, relances, dossier « Préparer avec Claude » et bilan de campagne.
// Spec : docs/superpowers/specs/2026-09-24-jobs-radar-triage-design.md, puis
// docs/specs/tab-jobs.md (2026-11-24).
// Script classique compatible Babel standalone : expose window.jobsView.
// Guard module.exports => testable sous node (tests/test_jobs_view.mjs).
//
// CONTRAINTE : aucune dépendance au DOM, à React ni à window.JOBS_DATA.
// L'instant courant est toujours injecté (nowMs) : tout est testable.
(function () {
  // Une offre non décidée sort de « À décider » au bout de 7 jours et rejoint
  // le reste du scan. Pas de file qui grossit : c'est la culpabilité d'un
  // backlog qui a tué atlas. Depuis le 2026-11-24, la fenêtre s'élargit à la
  // dernière visite quand elle est plus ancienne (decideWindowDays).
  const DECIDE_WINDOW_DAYS = 7;
  const DECIDE_MIN_SCORE = 7;
  const DAY = 86400000;

  const APPLICATION_STATUSES = ["applied", "interview", "rejected", "ghosted"];
  const UNDECIDED_STATUSES = ["new", "to_apply"];

  const OUTCOMES = [
    { status: "interview", label: "Entretien" },
    { status: "rejected",  label: "Refus" },
    { status: "ghosted",   label: "Sans réponse" },
  ];

  // Les codes sont stockés tels quels dans user_verdict_reason, que l'étape 7
  // de la routine relit. Ne pas les reformuler sans relire son prompt.
  const NOT_FOR_ME_REASONS = [
    { code: "pas crédible",     label: "Pas crédible pour moi (compétences, domaine)" },
    { code: "trop junior",      label: "Trop junior" },
    { code: "boîte ou secteur", label: "Boîte ou secteur" },
  ];
  const DEAD_LINK_LABEL = "Lien mort / offre fermée";

  // Ce qui appelle une action d'abord : l'entretien, puis l'attente.
  const APPLICATION_ORDER = { interview: 0, applied: 1, rejected: 2, ghosted: 2 };

  function isApplication(o) {
    return !!o && APPLICATION_STATUSES.includes(o.status);
  }
  function isUndecided(o) {
    return !!o && UNDECIDED_STATUSES.includes(o.status);
  }
  // Une offre clôturée est « morte » et masquée, sauf une candidature, qui
  // reste dans le suivi quelle que soit son issue.
  function isDead(o) {
    return !!o && !!o.closed_at && !isApplication(o);
  }
  // Hot lead encore à trancher : non trié, non clôturé, noté 7 ou plus, âge connu.
  function isHotUndecided(o) {
    if (!isUndecided(o) || o.closed_at) return false;
    const score = Number(o.score_total);
    const age = Number(o.seen_days_ago);
    if (o.score_total == null || !Number.isFinite(score) || !Number.isFinite(age)) return false;
    return score >= DECIDE_MIN_SCORE;
  }
  function windowOf(windowDays) {
    const w = Number(windowDays);
    return Number.isFinite(w) && w > 0 ? w : DECIDE_WINDOW_DAYS;
  }
  function inDecideWindow(o, windowDays) {
    return isHotUndecided(o) && Number(o.seen_days_ago) < windowOf(windowDays);
  }
  function inDecideZone(o) {
    return inDecideWindow(o, DECIDE_WINDOW_DAYS);
  }
  function byDecide(a, b) {
    return (Number(b.score_total) - Number(a.score_total)) ||
           (Number(a.seen_days_ago) - Number(b.seen_days_ago));
  }

  function tsOf(v) {
    const t = v ? Date.parse(v) : NaN;
    return Number.isFinite(t) ? t : 0;
  }
  const rankOf = (o) => (o.status in APPLICATION_ORDER ? APPLICATION_ORDER[o.status] : 3);

  // Datées : applied_at est posé par le front depuis le 2026-08-17. Non
  // datées : les candidatures antérieures, pour lesquelles aucune date fiable
  // n'existe (sql/030).
  function splitApplications(offers) {
    const apps = (offers || []).filter(isApplication);
    const dated = apps.filter((o) => !!o.applied_at)
      .sort((a, b) => (rankOf(a) - rankOf(b)) || (tsOf(b.applied_at) - tsOf(a.applied_at)));
    const undated = apps.filter((o) => !o.applied_at)
      .sort((a, b) => (rankOf(a) - rankOf(b)) || (tsOf(b.first_seen_date) - tsOf(a.first_seen_date)));
    return { dated, undated };
  }
  function applicationCounts(offers) {
    const { dated, undated } = splitApplications(offers);
    const c = { applied: 0, interview: 0, rejected: 0, ghosted: 0, undated: undated.length };
    dated.forEach((o) => { c[o.status] += 1; });
    return c;
  }

  // ── Écriture d'un geste (l'instant est injecté : testable) ──
  function patchApplied(now) {
    return { status: "applied", applied_at: now };
  }
  function patchNotForMe(code, free, now) {
    return {
      status: "archived",
      user_verdict: "down",
      user_verdict_reason: composeReason(code ? [code] : [], free),
      user_verdict_at: now,
    };
  }
  // Un lien mort n'est pas un avis : il clôture, il n'entre pas dans
  // l'apprentissage du radar.
  function patchDeadLink(now) {
    return { closed_at: now };
  }
  // Re-cliquer l'issue active la retire : retour à « en attente ».
  function patchOutcome(offer, outcome) {
    return { status: offer && offer.status === outcome ? "applied" : outcome };
  }
  function patchNotApplied() {
    return { status: "archived", applied_at: null };
  }
  // Relance enregistrée : elle remet le compteur d'attente à zéro.
  function patchFollowup(offer, now) {
    return { last_followup_at: now, followup_count: (Number(offer && offer.followup_count) || 0) + 1 };
  }
  // « Classer sans réponse » : une issue, pas un avis sur l'offre.
  function patchGhosted() {
    return { status: "ghosted" };
  }
  // « Écarter sans avis » (rattrapage) : archivée SANS verdict, pour ne pas
  // nourrir le recalibrage du radar d'une raison inventée.
  function patchDismiss() {
    return { status: "archived" };
  }

  // Inverse exact d'un geste : mêmes clés, valeurs lues AVANT le geste.
  function inversePatch(offer, patch) {
    const inv = {};
    Object.keys(patch || {}).forEach((k) => {
      inv[k] = offer && offer[k] !== undefined ? offer[k] : null;
    });
    return inv;
  }
  // Applique un patch à une offre d'un tableau, sans muter l'entrée.
  function applyPatch(offers, id, patch) {
    return (offers || []).map((o) => (o && o.id === id ? { ...o, ...patch } : o));
  }
  // Variante groupée : [{ id, patch }], un seul passage.
  function applyPatchList(offers, list) {
    const byId = new Map((list || []).filter((x) => x && x.id != null).map((x) => [x.id, x.patch || {}]));
    return (offers || []).map((o) => (o && byId.has(o.id) ? { ...o, ...byId.get(o.id) } : o));
  }

  // ── Raisons : format historique de user_verdict_reason ──
  //   "raison1 · raison2 [ — texte libre ]". Le premier " — " sépare les
  //   raisons du texte libre ; les raisons sont jointes par " · ".
  //   Ce séparateur est un contrat de données relu par la routine : ne pas le changer.
  function composeReason(codes, free) {
    const f = String(free || "").trim();
    const list = (codes || []).filter(Boolean);
    if (!list.length && !f) return null;
    return list.join(" · ") + (f ? " — " + f : "");
  }
  function parseReason(raw) {
    const s = raw || "";
    const i = s.indexOf(" — ");
    const reasonsPart = i >= 0 ? s.slice(0, i) : s;
    const free = i >= 0 ? s.slice(i + 3) : "";
    const reasons = reasonsPart.trim()
      ? reasonsPart.split(" · ").map((x) => x.trim()).filter(Boolean)
      : [];
    return { reasons, free };
  }
  function reasonTag(raw) {
    const { reasons } = parseReason(raw);
    return reasons.length ? `écartée · ${reasons.join(" · ")}` : "écartée";
  }
  // Raison lisible en une ligne : « pas crédible : précision ».
  function reasonText(raw) {
    const { reasons, free } = parseReason(raw);
    const f = free.trim();
    if (reasons.length && f) return `${reasons.join(" · ")} : ${f}`;
    return reasons.length ? reasons.join(" · ") : f;
  }

  // Les options de filtre « Candidaté » et « À postuler » n'existent plus :
  // les candidatures ont leur zone, et aucun geste n'écrit « à postuler ».
  // Un navigateur qui les a mémorisées repart sur « Actives ».
  function normalizeStoredFilters(f) {
    const out = { ...(f || {}) };
    if (out.statusFilter === "applied" || out.statusFilter === "to_apply") out.statusFilter = "active";
    return out;
  }

  function dayWord(d) {
    if (d === 0) return "aujourd'hui";
    if (d === 1) return "hier";
    return `il y a ${d} j`;
  }
  function daysSince(iso, nowMs) {
    return Math.max(0, Math.floor((nowMs - tsOf(iso)) / DAY));
  }
  function applicationAgeLabel(o, nowMs) {
    if (o && o.last_followup_at) return `relancé ${dayWord(daysSince(o.last_followup_at, nowMs))}`;
    if (o && o.applied_at) return `candidaté ${dayWord(daysSince(o.applied_at, nowMs))}`;
    return "date de candidature inconnue";
  }

  // ── Textes ──────────────────────────────────────────────────────
  function fold(s) {
    return String(s == null ? "" : s).toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  }
  // Texte tiers sur une ligne (titres, employeurs, pitchs venus de l'API).
  function clean(s) {
    return String(s == null ? "" : s).replace(/\s+/g, " ").trim();
  }
  function fmtNum(v, digits) {
    const n = Number(v);
    if (!Number.isFinite(n)) return "?";
    return n.toFixed(digits == null ? 1 : digits).replace(".", ",");
  }
  function fmtK(v) {
    return Number.isInteger(v) ? String(v) : String(v).replace(".", ",");
  }
  // Lien sortant : http ou https seulement (l'URL vient d'un contenu tiers).
  function safeUrl(u) {
    if (!u) return null;
    try {
      const x = new URL(String(u).trim());
      return x.protocol === "http:" || x.protocol === "https:" ? x.href : null;
    } catch (e) { return null; }
  }
  // Pastille aux initiales de l'employeur : les logos JSearch (gstatic) sont
  // refusés par la CSP depuis toujours, et un appel tiers n'apporterait rien.
  function initials(name) {
    const words = fold(name).replace(/[^a-z0-9]+/g, " ").trim().split(/\s+/).filter(Boolean);
    if (!words.length) return "?";
    if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
    return (words[0][0] + words[1][0]).toUpperCase();
  }

  // ── Familles de rôle ────────────────────────────────────────────
  // Vocabulaire du contrat : produit, rte, pgm, pjm, cos, em. Depuis octobre
  // 2026 la routine écrit aussi ses rangs (A = pilotage, B = produit IA) et
  // VETO, qui ne disent pas la famille : l'intitulé tranche, sinon « Autre ».
  // NULL reste NULL : aucune étiquette inventée (l'ancien défaut « Produit »).
  const ROLE_FAMILIES = [
    { id: "produit", label: "Produit" },
    { id: "rte",     label: "RTE" },
    { id: "pgm",     label: "PgM" },
    { id: "pjm",     label: "PjM" },
    { id: "cos",     label: "CoS" },
    { id: "em",      label: "EM" },
    { id: "autre",   label: "Autre" },
  ];
  const ROLE_IDS = ["produit", "rte", "pgm", "pjm", "cos", "em"];
  const ROLE_ALIASES = {
    product: "produit", "product management": "produit",
    program: "pgm", "program management": "pgm", programme: "pgm",
    project: "pjm", "project management": "pjm",
    "chief of staff": "cos",
    delivery: "em", engagement: "em",
  };
  // Ordre significatif : un « Technical Program Manager » relève de pgm même
  // s'il cite le produit (règle de la routine, ADR-50).
  const TITLE_RULES = [
    ["cos", /\bchief of staff\b|\bbras droit\b/],
    ["rte", /\brelease train\b|\brte\b/],
    ["pgm", /\bprogram(?:me)?\s+(?:manager|lead|director|head|owner)\b|\bhead of programs?\b|\btechnical program\b|\btpm\b|\b(?:directeur|directrice|responsable) (?:de )?programme/],
    ["em", /\b(?:engagement|delivery|transformation)\s+(?:manager|lead|director)\b|\bhead of (?:delivery|transformation)\b|\bresponsable (?:de (?:la )?)?transformation\b/],
    ["pjm", /\bproject\s+(?:manager|lead|director)\b|\bchef(?:fe)? de projet\b|\bdirect(?:eur|rice) de projet\b|\bpmo\b/],
    ["produit", /\bproduct\b|\bproduit\b|\bcpo\b|\bpm\b|\bpo\b/],
  ];
  function roleFromTitle(title) {
    const t = fold(title);
    if (!t.trim()) return null;
    for (const [id, re] of TITLE_RULES) if (re.test(t)) return id;
    return null;
  }
  function roleFamily(raw, title) {
    const r = raw == null ? "" : String(raw).trim();
    if (!r) return null;
    const low = fold(r);
    if (ROLE_IDS.includes(low)) return low;
    if (ROLE_ALIASES[low]) return ROLE_ALIASES[low];
    const byTitle = roleFromTitle(title);
    if (byTitle) return byTitle;
    // Rang B = « le cap » produit IA dans le prompt de la routine.
    if (low === "b") return "produit";
    return "autre";
  }
  function familyOf(o) {
    return o ? roleFamily(o.role_category, o.title) : null;
  }
  // Clé de filtre et de répartition : une offre non classée compte en « Autre ».
  function familyKey(o) {
    return familyOf(o) || "autre";
  }
  function roleLabel(id) {
    const f = ROLE_FAMILIES.find((x) => x.id === id);
    return f ? f.label : null;
  }

  // ── Stades d'entreprise ─────────────────────────────────────────
  const STAGE_LABELS = {
    seed: "Seed", A: "Série A", B: "Série B", C: "Série C",
    scale: "Scale-up", grand_groupe: "Grand groupe", startup: "Start-up", autre: "Autre",
  };
  const STAGE_KEYS = ["seed", "A", "B", "C", "scale", "grand_groupe", "startup"];
  const STAGE_ALIASES = {
    a: "A", b: "B", c: "C",
    "serie a": "A", "serie b": "B", "serie c": "C", "series a": "A", "series b": "B", "series c": "C",
    "scale-up-tech": "scale", "scale-up": "scale", scaleup: "scale", "scale up": "scale",
    corp: "grand_groupe", corporate: "grand_groupe", "grand groupe": "grand_groupe", "grand-groupe": "grand_groupe",
    "start-up": "startup", "start up": "startup",
  };
  function stageKey(raw) {
    const r = raw == null ? "" : String(raw).trim();
    if (!r) return null;
    if (STAGE_KEYS.includes(r)) return r;
    const low = fold(r);
    if (STAGE_KEYS.includes(low)) return low;
    return STAGE_ALIASES[low] || "autre";
  }
  function stageLabel(key) {
    return key ? (STAGE_LABELS[key] || STAGE_LABELS.autre) : null;
  }
  function stageOf(o) {
    return o ? stageKey(o.company_stage) : null;
  }

  // Répartition des offres vivantes (non archivées, non clôturées) par
  // famille. Les pourcentages se lisent sur l'effectif total : plus de
  // « 75 % » qui oublie les rangs A/B.
  function roleDistribution(offers) {
    const live = (offers || []).filter((o) => o && o.status !== "archived" && !isDead(o));
    const counts = {};
    live.forEach((o) => { const k = familyKey(o); counts[k] = (counts[k] || 0) + 1; });
    const total = live.length;
    return ROLE_FAMILIES
      .map((f) => {
        const count = counts[f.id] || 0;
        return { id: f.id, label: f.label, count, pct: total ? Math.round((count / total) * 100) : 0 };
      })
      .filter((r) => r.id !== "autre" || r.count > 0);
  }

  // ── Score ───────────────────────────────────────────────────────
  // Détail du score : la somme des axes ne tombe pas toujours juste (bonus
  // +1.5 stocké en entier, pénalités de calibrage) : l'écart s'affiche sur
  // une ligne « Calibrage » au lieu d'être tu.
  function scoreParts(o) {
    const n = (v) => { const x = Number(v); return Number.isFinite(x) ? x : 0; };
    const sen = n(o && o.score_seniority);
    const sec = n(o && o.score_sector);
    const imp = n(o && o.score_impact);
    const bonus = n(o && o.score_bonus);
    const total = n(o && o.score_total);
    const residual = Math.round((total - sen - sec - imp - bonus) * 10) / 10;
    return {
      sen, sec, imp, bonus, total,
      residual: Math.abs(residual) >= 0.1 ? residual : 0,
      hasAxes: !!(sen || sec || imp || bonus),
    };
  }

  // ── Salaire ─────────────────────────────────────────────────────
  // En k€ : la routine écrit des k€, une vieille ligne ou une maquette peut
  // écrire des euros (120000).
  function salaryK(v) {
    if (v == null || v === "") return null;
    const n = Number(v);
    if (!Number.isFinite(n) || n <= 0) return null;
    return Math.round((n >= 1000 ? n / 1000 : n) * 10) / 10;
  }
  function salaryText(est) {
    if (!est) return "";
    const min = salaryK(est.min);
    const max = salaryK(est.max);
    const tgt0 = salaryK(est.target);
    const cur = (!est.currency || est.currency === "EUR") ? " k€" : ` k ${est.currency}`;
    const tgt = tgt0 != null ? tgt0 : (min != null && max != null ? Math.round((min + max) / 2) : null);
    let range = "";
    if (min != null && max != null) range = min === max ? fmtK(min) : `${fmtK(min)}-${fmtK(max)}`;
    else if (min != null || max != null) range = fmtK(min != null ? min : max);
    if (tgt != null && range && range !== fmtK(tgt)) return `~${fmtK(tgt)}${cur} (fourchette ${range}${cur})`;
    if (tgt != null) return `~${fmtK(tgt)}${cur}`;
    return range ? `${range}${cur}` : "";
  }

  // ── Compétences ─────────────────────────────────────────────────
  // Trois états : tenue (on_cv true), à acquérir (false), non évaluée (null :
  // la routine a cité la compétence sans la comparer au profil).
  function skillsSplit(skills) {
    const list = Array.isArray(skills) ? skills.filter((s) => s && s.name) : [];
    return {
      have: list.filter((s) => s.on_cv === true),
      gap: list.filter((s) => s.on_cv === false),
      unknown: list.filter((s) => s.on_cv !== true && s.on_cv !== false),
    };
  }

  // ── Dernière visite et fenêtre « À décider » ────────────────────
  // Posée à chaque ouverture de l'onglet ; le Brief la lit aussi.
  const LAST_VISIT_KEY = "jobs-last-visit";
  function localDayStart(ms) {
    const d = new Date(ms);
    d.setHours(0, 0, 0, 0);
    return d.getTime();
  }
  // Jours calendaires (heure locale) entre une date ISO et maintenant.
  function calendarDaysSince(iso, nowMs) {
    const t = Date.parse(iso || "");
    if (!Number.isFinite(t)) return null;
    return Math.round((localDayStart(nowMs) - localDayStart(t)) / DAY);
  }
  // La zone couvre 7 jours, ou toute la période depuis la dernière visite si
  // elle est plus ancienne : un hot lead arrivé pendant une absence ne sort
  // plus de la zone avant d'avoir été vu.
  function decideWindowDays(prevVisitIso, nowMs) {
    const d = calendarDaysSince(prevVisitIso, nowMs);
    if (d == null || d < 0) return DECIDE_WINDOW_DAYS;
    return Math.max(DECIDE_WINDOW_DAYS, d + 1);
  }
  // Hot leads à décider entrés dans le radar après le jour de la dernière visite.
  function newSinceVisit(offers, prevVisitIso, nowMs) {
    const d = calendarDaysSince(prevVisitIso, nowMs);
    if (d == null || d <= 0) return [];
    return (offers || []).filter((o) => isHotUndecided(o) && Number(o.seen_days_ago) < d).sort(byDecide);
  }
  // Rattrapage : hot leads plus anciens que la fenêtre, toujours sans décision.
  function catchUpLeads(offers, windowDays) {
    const w = windowOf(windowDays);
    return (offers || []).filter((o) => isHotUndecided(o) && Number(o.seen_days_ago) >= w).sort(byDecide);
  }

  // ── Candidatures : relances et silence ──────────────────────────
  const FOLLOWUP_MIN_DAYS = 7;
  const FOLLOWUP_MAX_DAYS = 21;
  const FOLLOWUP_MAX_COUNT = 2;
  const STALE_DAYS = 30;
  // Jours depuis la dernière nouvelle donnée : relance, sinon candidature.
  function activityAgeDays(o, nowMs) {
    const ref = o && (o.last_followup_at || o.applied_at);
    if (!ref || !Number.isFinite(Date.parse(ref))) return null;
    return daysSince(ref, nowMs);
  }
  // Relance proposée entre J+7 et J+21 seulement, deux fois au plus. Avant,
  // c'est trop tôt ; après, « Classer sans réponse » dit mieux la réalité.
  function followupDue(o, nowMs) {
    if (!o || o.status !== "applied" || !o.applied_at) return false;
    if ((Number(o.followup_count) || 0) >= FOLLOWUP_MAX_COUNT) return false;
    const age = activityAgeDays(o, nowMs);
    return age != null && age >= FOLLOWUP_MIN_DAYS && age <= FOLLOWUP_MAX_DAYS;
  }
  function isStaleApplication(o, nowMs) {
    if (!o || o.status !== "applied" || !o.applied_at) return false;
    const age = activityAgeDays(o, nowMs);
    return age != null && age > STALE_DAYS;
  }
  // « En cours » = entretien, ou candidature datée sans nouvelle depuis 30
  // jours au plus. Les vieilles attentes ne gonflent plus le compteur.
  function applicationBuckets(offers, nowMs) {
    const { dated, undated } = splitApplications(offers);
    const stale = dated.filter((o) => isStaleApplication(o, nowMs));
    const due = dated.filter((o) => followupDue(o, nowMs));
    const waiting = dated.filter((o) => o.status === "applied" && !isStaleApplication(o, nowMs));
    const interview = dated.filter((o) => o.status === "interview");
    return {
      dated, undated, stale, due, waiting,
      inProgress: [...interview, ...waiting],
      counts: {
        inProgress: interview.length + waiting.length,
        waiting: waiting.length,
        stale: stale.length,
        due: due.length,
        interview: interview.length,
        rejected: dated.filter((o) => o.status === "rejected").length,
        ghosted: dated.filter((o) => o.status === "ghosted").length,
        undated: undated.length,
      },
    };
  }
  function frLongDate(v) {
    const t = Date.parse(v || "");
    if (!Number.isFinite(t)) return null;
    return new Date(t).toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" });
  }
  // Message de relance prêt à copier : neutre, court, sans signature (la
  // personne signe elle-même).
  function followupMessage(o) {
    const title = clean(o && o.title) || "ce poste";
    const company = clean(o && o.company);
    const when = frLongDate(o && o.applied_at);
    const again = (Number(o && o.followup_count) || 0) > 0;
    return [
      `Objet : ma candidature au poste de ${title}`,
      "",
      "Bonjour,",
      "",
      `Je me permets de revenir ${again ? "une nouvelle fois " : ""}vers vous au sujet de ma candidature au poste de ${title}${company ? ` chez ${company}` : ""}${when ? `, envoyée le ${when}` : ""}.`,
      "Le poste m'intéresse toujours vivement et j'aurais plaisir à échanger avec vous sur ce que mon parcours peut apporter à votre équipe.",
      "Pourriez-vous m'indiquer où en est le processus de recrutement ?",
      "",
      "Je vous remercie par avance et reste à votre disposition.",
      "",
      "Bien cordialement,",
    ].join("\n");
  }
  // Recherche du recruteur : lien construit ici, texte de l'employeur encodé.
  function recruiterSearchUrl(company) {
    const c = clean(company);
    if (!c) return null;
    return "https://www.linkedin.com/search/results/people/?keywords=" + encodeURIComponent(`${c} talent acquisition`);
  }

  // ── Scans du radar ──────────────────────────────────────────────
  // Créneaux de la routine distante : lundi, mercredi et vendredi vers
  // 07:00 UTC (docs/architecture/pipelines.yaml, ADR-27). Un scan est « en
  // retard » quand le dernier créneau passé, marge comprise, n'a rien écrit.
  const SCAN_WEEKDAYS_UTC = [1, 3, 5];
  const SCAN_HOUR_UTC = 7;
  const SCAN_GRACE_HOURS = 4;
  function isoDay(ms) {
    return new Date(ms).toISOString().slice(0, 10);
  }
  function utcDayStart(ms) {
    const d = new Date(ms);
    return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
  }
  function scanHealth(lastDate, nowMs) {
    const today = utcDayStart(nowMs);
    const due = (day) => day + (SCAN_HOUR_UTC + SCAN_GRACE_HOURS) * 3600000;
    const isSlot = (day) => SCAN_WEEKDAYS_UTC.includes(new Date(day).getUTCDay());
    const last = /^\d{4}-\d{2}-\d{2}/.test(String(lastDate || "")) ? String(lastDate).slice(0, 10) : null;
    let expected = null;
    for (let i = 0; i < 8 && !expected; i++) {
      const day = today - i * DAY;
      if (isSlot(day) && due(day) <= nowMs) expected = isoDay(day);
    }
    let next = null;
    for (let i = 0; i < 9 && !next; i++) {
      const day = today + i * DAY;
      const iso = isoDay(day);
      if (isSlot(day) && due(day) > nowMs && !(last && iso <= last)) next = iso;
    }
    return { last, expected, late: !!expected && (!last || last < expected), next };
  }
  // Libellés d'un jour de scan (date UTC, sans glissement de fuseau).
  function scanDayLabel(date) {
    if (!/^\d{4}-\d{2}-\d{2}/.test(String(date || ""))) return "?";
    return new Date(String(date).slice(0, 10) + "T12:00:00Z")
      .toLocaleDateString("fr-FR", { weekday: "short", day: "numeric", timeZone: "UTC" });
  }
  function scanLongLabel(date) {
    if (!/^\d{4}-\d{2}-\d{2}/.test(String(date || ""))) return null;
    return new Date(String(date).slice(0, 10) + "T12:00:00Z")
      .toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });
  }
  function relativeScanDay(date, nowMs) {
    if (!date) return null;
    const today = isoDay(utcDayStart(nowMs));
    const tomorrow = isoDay(utcDayStart(nowMs) + DAY);
    if (date === today) return "aujourd'hui";
    if (date === tomorrow) return "demain";
    return scanLongLabel(date);
  }
  // Jour de la dernière visite, en heure locale : « mercredi 18 novembre ».
  function visitLabel(iso) {
    const t = Date.parse(iso || "");
    if (!Number.isFinite(t)) return null;
    return new Date(t).toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long" });
  }

  // ── Dossier « Préparer avec Claude » ────────────────────────────
  // Texte prêt à coller dans Claude : tout ce que le radar sait du poste,
  // puis les consignes. Rien n'est envoyé : le texte part dans le
  // presse-papiers de l'appareil.
  const STATUS_WORDS = {
    new: "à décider", to_apply: "à décider", applied: "candidature envoyée", interview: "entretien",
    rejected: "refus", ghosted: "sans réponse", archived: "écartée",
  };
  function companyKey(s) {
    return fold(s).replace(/[^a-z0-9]+/g, " ").trim();
  }
  function prepDossier(offer, ctx) {
    const o = offer || {};
    const c = ctx || {};
    const L = [];
    const title = clean(o.title) || "poste sans intitulé";
    const company = clean(o.company) || "employeur inconnu";
    const fam = familyOf(o);
    const stage = stageLabel(stageOf(o));
    L.push(`# Préparer ma candidature : ${title} chez ${company}`);
    L.push("");
    L.push("Ce dossier vient de mon radar d'offres. Je te colle mon CV juste après.");
    L.push("");
    L.push("## Le poste");
    L.push(`- Intitulé : ${title}`);
    L.push(`- Employeur : ${company}${stage && stage !== "Autre" ? ` (${stage})` : ""}`);
    if (fam && fam !== "autre") L.push(`- Famille de rôle : ${roleLabel(fam)}`);
    if (o.is_remote === true) L.push("- Télétravail : oui");
    if (clean(o.compensation)) L.push(`- Rémunération affichée : ${clean(o.compensation)}`);
    const seenOn = frLongDate(o.first_seen_date);
    if (seenOn) L.push(`- Repérée le ${seenOn}`);
    const url = safeUrl(o.url);
    if (url) L.push(`- Annonce : ${url}`);
    if (clean(o.pitch)) L.push(`- En bref : ${clean(o.pitch)}`);
    L.push("");

    const p = scoreParts(o);
    L.push(`## Score de mon radar : ${fmtNum(p.total)}/10`);
    if (p.hasAxes) {
      const bits = [`séniorité ${fmtNum(p.sen)}/3`, `secteur ${fmtNum(p.sec)}/3`, `impact ${fmtNum(p.imp)}/4`];
      if (p.bonus) bits.push(`bonus ${p.bonus > 0 ? "+" : ""}${fmtNum(p.bonus)}`);
      if (p.residual) bits.push(`calibrage ${p.residual > 0 ? "+" : ""}${fmtNum(p.residual)}`);
      L.push(`- Détail : ${bits.join(", ")}`);
    }
    (Array.isArray(o.rubric_justif) ? o.rubric_justif : []).forEach((r) => {
      const axis = clean(r && r.axis);
      const text = clean(r && r.text);
      if (text) L.push(`- ${axis || "Note"} : ${text}`);
    });
    L.push("");

    const sk = skillsSplit(o.intel && o.intel.skills_required);
    if (sk.have.length || sk.gap.length || sk.unknown.length) {
      L.push("## Compétences attendues dans l'annonce");
      if (sk.have.length) L.push(`- Que je tiens déjà : ${sk.have.map((s) => clean(s.name)).join(", ")}`);
      if (sk.gap.length) L.push(`- Qui me manquent : ${sk.gap.map((s) => clean(s.name)).join(", ")}`);
      if (sk.unknown.length) L.push(`- Citées, non comparées à mon profil : ${sk.unknown.map((s) => clean(s.name)).join(", ")}`);
      L.push("");
    }

    const sal = salaryText(o.intel && o.intel.salary_estimate);
    if (sal) {
      const basis = o.intel.salary_estimate.basis === "published" ? "d'après la fourchette publiée"
        : o.intel.salary_estimate.basis === "inferred" ? "estimé par le radar" : "indiqué par le radar";
      L.push("## Salaire");
      L.push(`- ${sal}, ${basis}`);
      L.push("");
    }

    const ck = companyKey(o.company);
    const others = ck ? (c.offers || []).filter((x) => x && x.id !== o.id && companyKey(x.company) === ck) : [];
    if (others.length) {
      L.push(`## Autres postes chez ${company} dans mon radar`);
      others
        .sort((a, b) => Number(b.score_total) - Number(a.score_total))
        .slice(0, 8)
        .forEach((x) => L.push(`- ${clean(x.title) || "sans intitulé"} (${fmtNum(x.score_total)}/10, ${STATUS_WORDS[x.status] || "statut inconnu"})`));
      L.push("");
    }

    // Objections déjà formulées sur des offres voisines (même employeur ou
    // même famille de rôle), les plus récentes d'abord.
    const seen = new Set([o.id]);
    const pool = [];
    const add = (r) => {
      if (!r || r.id == null || seen.has(r.id)) return;
      const text = reasonText(r.user_verdict_reason);
      if (!text) return;
      seen.add(r.id);
      pool.push({ r, text });
    };
    (c.verdicts || []).forEach(add);
    (c.offers || []).filter((x) => x && x.user_verdict === "down").forEach(add);
    const near = pool
      .map((x) => ({ ...x, same: !!ck && companyKey(x.r.company) === ck, fam: !!fam && fam !== "autre" && familyOf(x.r) === fam }))
      .filter((x) => x.same || x.fam)
      .sort((a, b) => (Number(b.same) - Number(a.same)) || (tsOf(b.r.user_verdict_at) - tsOf(a.r.user_verdict_at)))
      .slice(0, 6);
    if (near.length) {
      L.push("## Objections que j'ai déjà formulées sur des offres voisines");
      near.forEach((x) => L.push(`- « ${clean(x.text)} » (à propos de ${clean(x.r.title) || "une offre"} chez ${clean(x.r.company) || "un employeur"})`));
      L.push("");
    }

    if (clean(o.user_notes)) {
      L.push("## Mes notes sur cette offre");
      L.push(clean(o.user_notes));
      L.push("");
    }

    L.push("## Ce que j'attends de toi");
    L.push("1. Adapter mon CV à ce poste : mets en avant ce qui répond aux compétences attendues et dis-moi franchement ce qui manque.");
    L.push("2. Rédiger un message d'approche court (moins de 120 mots) pour le recruteur ou le futur manager, sans formules creuses.");
    L.push("3. Préparer l'entretien : les questions les plus probables avec une réponse appuyée sur mon parcours, une réponse aux objections ci-dessus, et cinq questions à poser.");
    L.push("Si une information te manque, demande-la-moi plutôt que de l'inventer. Réponds en français.");
    return L.join("\n");
  }

  // ── Bilan de campagne ───────────────────────────────────────────
  // Entonnoir par mois (offres vues, hot leads, annonces lues, candidatures,
  // réponses) et par famille de rôle. Chaque colonne compte son propre
  // événement : la vue au mois d'entrée dans le radar, la candidature au mois
  // de candidature. « Lues » n'existe que depuis le premier événement
  // d'ouverture (ADR-52) : avant, la case vaut null, pas zéro.
  const MONTHS_FR = ["janv.", "févr.", "mars", "avr.", "mai", "juin", "juil.", "août", "sept.", "oct.", "nov.", "déc."];
  function monthKey(v) {
    const m = String(v || "").match(/^(\d{4})-(\d{2})/);
    return m ? `${m[1]}-${m[2]}` : null;
  }
  function monthLabel(key) {
    const [y, m] = String(key).split("-");
    return `${MONTHS_FR[Number(m) - 1] || "?"} ${y}`;
  }
  function nextMonth(key) {
    const [y, m] = key.split("-").map(Number);
    return m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, "0")}`;
  }
  function campaignFunnel(rows, opens, nowMs) {
    const list = (Array.isArray(rows) ? rows : []).filter(Boolean);
    const months = {};
    const ensure = (k) => months[k] || (months[k] = { key: k, label: monthLabel(k), seen: 0, hot: 0, read: null, applied: 0, answered: 0 });
    const fam = {};
    ROLE_FAMILIES.forEach((f) => { fam[f.id] = { id: f.id, label: f.label, seen: 0, hot: 0, applied: 0, answered: 0 }; });
    const totals = { seen: 0, hot: 0, read: 0, applied: 0, dated: 0, answered: 0, noOutcome: 0 };

    list.forEach((r) => {
      const status = String(r.status || "");
      const score = Number(r.score_total);
      const hot = r.score_total != null && Number.isFinite(score) && score >= DECIDE_MIN_SCORE;
      const app = APPLICATION_STATUSES.includes(status);
      const answered = status === "interview" || status === "rejected";
      const f = fam[familyKey(r)];
      totals.seen++; f.seen++;
      if (hot) { totals.hot++; f.hot++; }
      const mk = monthKey(r.first_seen_date);
      if (mk) { const m = ensure(mk); m.seen++; if (hot) m.hot++; }
      if (app) {
        totals.applied++; f.applied++;
        if (answered) { totals.answered++; f.answered++; }
        if (status === "applied") totals.noOutcome++;
        const ak = monthKey(r.applied_at);
        if (ak) { totals.dated++; const m = ensure(ak); m.applied++; if (answered) m.answered++; }
      }
    });

    const readSets = {};
    const allRead = new Set();
    let readStart = null;
    (Array.isArray(opens) ? opens : []).forEach((e, i) => {
      const mk = monthKey(e && e.ts);
      if (!mk) return;
      const id = (e && (e.job || (e.payload && e.payload.job_id))) || `sans-id-${i}`;
      if (!readStart || mk < readStart) readStart = mk;
      (readSets[mk] = readSets[mk] || new Set()).add(id);
      allRead.add(id);
    });
    totals.read = allRead.size;

    const nowKey = monthKey(new Date(nowMs).toISOString());
    const keys = Object.keys(months).concat(Object.keys(readSets));
    if (nowKey) keys.push(nowKey);
    const sorted = keys.filter(Boolean).sort();
    const out = [];
    if (sorted.length) {
      for (let k = sorted[0], guard = 0; k <= sorted[sorted.length - 1] && guard < 240; k = nextMonth(k), guard++) {
        const m = ensure(k);
        m.read = readStart && k >= readStart ? (readSets[k] ? readSets[k].size : 0) : null;
        out.push(m);
      }
    }
    return {
      months: out.reverse(),
      families: ROLE_FAMILIES.map((f) => fam[f.id]).filter((f) => f.seen > 0),
      totals,
      readSince: readStart,
      firstMonth: sorted.length ? sorted[0] : null,
    };
  }

  const api = {
    DECIDE_WINDOW_DAYS, DECIDE_MIN_SCORE, APPLICATION_STATUSES, OUTCOMES,
    NOT_FOR_ME_REASONS, DEAD_LINK_LABEL, LAST_VISIT_KEY,
    FOLLOWUP_MIN_DAYS, FOLLOWUP_MAX_DAYS, FOLLOWUP_MAX_COUNT, STALE_DAYS,
    ROLE_FAMILIES, STAGE_LABELS,
    isApplication, isUndecided, isDead, isHotUndecided, inDecideZone, inDecideWindow, byDecide,
    splitApplications, applicationCounts, applicationBuckets,
    patchApplied, patchNotForMe, patchDeadLink, patchOutcome, patchNotApplied,
    patchFollowup, patchGhosted, patchDismiss,
    inversePatch, applyPatch, applyPatchList,
    composeReason, parseReason, reasonTag, reasonText,
    normalizeStoredFilters, applicationAgeLabel,
    safeUrl, initials, scoreParts, salaryK, salaryText, skillsSplit,
    roleFromTitle, roleFamily, familyOf, familyKey, roleLabel,
    stageKey, stageLabel, stageOf, roleDistribution,
    calendarDaysSince, decideWindowDays, newSinceVisit, catchUpLeads, visitLabel,
    activityAgeDays, followupDue, isStaleApplication, followupMessage, recruiterSearchUrl,
    scanHealth, scanDayLabel, scanLongLabel, relativeScanDay,
    prepDossier, campaignFunnel, monthLabel,
  };
  if (typeof window !== "undefined") window.jobsView = Object.assign(window.jobsView || {}, api);
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})();
