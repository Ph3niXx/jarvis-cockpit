// cockpit/lib/jobs-view.js
// Logique pure de l'onglet Jobs : répartition des offres dans les zones
// (à trancher, non tranchées, moins bien notées, candidatures, archive), écriture de
// chaque geste de tri et son inverse pour « Annuler », sérialisation des
// raisons de « Pas pour moi », familles de rôle et stades lisibles, santé du
// radar, relances, dossier « Préparer avec Claude » et bilan de campagne ; et ce
// que la fiche affiche : textes nettoyés et remis en bon français, même poste et
// même employeur reconnus, rémunération lue où qu'elle soit, « Pourquoi ce
// score », fourchettes comparées.
// Spec : docs/specs/tab-jobs.md ; les choix de départ, dans
// docs/superpowers/specs/2026-09-24-jobs-radar-triage-design.md.
// Script classique compatible Babel standalone : expose window.jobsView.
// Guard module.exports => testable sous node (tests/test_jobs_view.mjs).
//
// CONTRAINTE : aucune dépendance au DOM, à React ni à window.JOBS_DATA.
// L'instant courant est toujours injecté (nowMs) : tout est testable.
(function () {
  // Une offre sans décision quitte la liste à trancher au bout de 7 jours et
  // rejoint « Non tranchées », comptées sans alarme : pas de file qui grossit. La
  // fenêtre s'élargit à la dernière visite quand elle est plus ancienne
  // (decideWindowDays).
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
    { code: "pas crédible",     label: "Pas crédible pour moi" },
    { code: "trop junior",      label: "Trop junior" },
    { code: "boîte ou secteur", label: "Boîte ou secteur" },
  ];
  const DEAD_LINK_LABEL = "Lien mort ou offre fermée";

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
  function byDecide(a, b) {
    return (Number(b.score_total) - Number(a.score_total)) ||
           (Number(a.seen_days_ago) - Number(b.seen_days_ago));
  }

  function tsOf(v) {
    const t = v ? Date.parse(v) : NaN;
    return Number.isFinite(t) ? t : 0;
  }
  const rankOf = (o) => (o.status in APPLICATION_ORDER ? APPLICATION_ORDER[o.status] : 3);

  // Datées : applied_at est posé par l'onglet. Non datées : les candidatures plus
  // anciennes, sans date fiable (sql/030).
  function splitApplications(offers) {
    const apps = (offers || []).filter(isApplication);
    const dated = apps.filter((o) => !!o.applied_at)
      .sort((a, b) => (rankOf(a) - rankOf(b)) || (tsOf(b.applied_at) - tsOf(a.applied_at)));
    const undated = apps.filter((o) => !o.applied_at)
      .sort((a, b) => (rankOf(a) - rankOf(b)) || (tsOf(b.first_seen_date) - tsOf(a.first_seen_date)));
    return { dated, undated };
  }

  // ── Écriture d'un geste (l'instant est injecté : testable) ──
  // Postuler à une offre refusée, ou la remettre à trancher, retire le refus : le
  // radar se recale sur tous ceux qu'il trouve.
  const NO_VERDICT = { user_verdict: null, user_verdict_reason: null, user_verdict_at: null };
  function patchApplied(o, now) {
    return { status: "applied", applied_at: now, ...(o.user_verdict === "down" ? NO_VERDICT : null) };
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
  // Écarter sans avis (vieilles offres en lot, doublon) : archivée SANS verdict,
  // pour ne pas nourrir le recalibrage du radar d'une raison inventée.
  function patchDismiss() {
    return { status: "archived" };
  }
  // « Remettre à trancher » : l'offre redevient ouverte, l'avis s'efface avec.
  function patchRestore() {
    return { status: "new", closed_at: null, ...NO_VERDICT };
  }

  // Inverse exact d'un geste : mêmes clés, valeurs lues AVANT le geste.
  function inversePatch(offer, patch) {
    const inv = {};
    Object.keys(patch || {}).forEach((k) => {
      inv[k] = offer && offer[k] !== undefined ? offer[k] : null;
    });
    return inv;
  }
  // Applique des gestes ([{ id, patch }]), dans l'ordre, à un tableau d'offres, sans le
  // muter. Sans geste, le même tableau : l'écran ne recalcule rien.
  function applyPatchList(offers, list) {
    const byId = new Map();
    list.forEach(({ id, patch }) => byId.set(id, { ...byId.get(id), ...patch }));
    return !byId.size ? offers || [] : (offers || []).map((o) => (o && byId.has(o.id) ? { ...o, ...byId.get(o.id) } : o));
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
  // Raison lisible en une ligne : « pas crédible : précision ».
  function reasonText(raw) {
    const { reasons, free } = parseReason(raw);
    const f = free.trim();
    if (reasons.length && f) return `${reasons.join(" · ")} : ${f}`;
    return reasons.length ? reasons.join(" · ") : f;
  }

  // La même, à l'écran : « trop junior, boîte ou secteur : précision ».
  function reasonLine(raw) {
    const { reasons, free } = parseReason(raw);
    return [reasons.map(plain).filter(Boolean).join(", "), plain(free)].filter(Boolean).join(" : ");
  }

  // Ce que la routine écrit elle-même dans la note en rangeant une offre : hors
  // de l'écran, mais jamais perdu, un déclencheur de la base le relit (ADR-32).
  const RADAR_MARK = /auto-archiv|aged-out|doublon (?:archiv|fusionn)/i;
  function noteParts(raw) {
    const lines = String(raw == null ? "" : raw).split(/\r?\n/), marks = lines.filter((l) => RADAR_MARK.test(l));
    return { marks: marks.join("\n").trim(), text: lines.filter((l) => !marks.includes(l)).join("\n").trim() };
  }
  // Qui a sorti une offre de la liste, et pourquoi : seul un avis de ta part dit
  // « écartée ».
  function fateOf(o) {
    if (!o || isApplication(o) || (o.status !== "archived" && !o.closed_at)) return null;
    const { marks } = noteParts(o.user_notes);
    const mine = o.user_verdict === "down";
    return {
      word: mine ? "écartée" : marks ? "retirée par le radar" : o.closed_at ? "clôturée" : o.user_verdict ? "archivée" : "archivée sans avis",
      cause: mine || !marks ? "" : /doublon/i.test(marks) ? "doublon" : "annonce plus vue",
      reason: reasonLine(o.user_verdict_reason),
      at: o.user_verdict_at || o.closed_at || null,
    };
  }

  // Statuts retirés du filtre : les candidatures ont leur section, aucun geste
  // n'écrit « à postuler », et « nouvelles » donnait les mêmes offres que
  // « ouvertes ». Un navigateur qui en a mémorisé un repart sur « Ouvertes ».
  function normalizeStoredFilters(f) {
    const out = { ...(f || {}) };
    if (["applied", "to_apply", "new"].includes(out.statusFilter)) out.statusFilter = "active";
    return out;
  }

  function dayWord(d) {
    if (d == null || !Number.isFinite(Number(d))) return "";
    if (d === 0) return "aujourd'hui";
    if (d === 1) return "hier";
    return `il\u00a0y\u00a0a\u00a0${d}\u00a0j`;
  }
  // « envoyée hier » : en jours de calendrier, pas en tranches de 24 heures. Sans
  // date d'envoi, le jour où le radar a vu l'offre la situe encore.
  const agoWord = (iso, nowMs) => dayWord(Math.max(0, calendarDaysSince(iso, nowMs) || 0));
  function applicationAgeLabel(o, nowMs) {
    if (o && o.last_followup_at) return `relancée ${agoWord(o.last_followup_at, nowMs)}`;
    if (o && o.applied_at) return `envoyée ${agoWord(o.applied_at, nowMs)}`;
    const seen = o && dayWord(o.seen_days_ago);
    return seen ? `repérée ${seen}` : "date d'envoi inconnue";
  }
  // Où en est une candidature, en une ligne : « Refus, candidature envoyée hier ».
  // `elsewhere` : elle est partie sous une autre annonce, dont l'âge la situe
  // quand la date d'envoi manque.
  function applicationLine(o, nowMs, elsewhere) {
    const outcome = OUTCOMES.find((x) => x.status === o.status), seen = elsewhere && dayWord(o.seen_days_ago);
    return capital([
      outcome && outcome.label.toLowerCase(),
      o.applied_at ? `candidature envoyée ${agoWord(o.applied_at, nowMs)}` : seen ? `annonce repérée ${seen}, date\u00a0d'envoi\u00a0inconnue` : "candidature envoyée, date inconnue",
      o.last_followup_at && `relancée ${agoWord(o.last_followup_at, nowMs)}`,
    ].filter(Boolean).join(", "));
  }

  // ── Textes ──────────────────────────────────────────────────────
  function fold(s) {
    return String(s == null ? "" : s).toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[\u2018\u2019]/g, "'");
  }
  // Texte tiers sur une ligne (titres, employeurs, pitchs venus de l'API).
  function clean(s) {
    return String(s == null ? "" : s).replace(/\s+/g, " ").trim();
  }
  // Texte d'une annonce ou du radar, prêt à afficher : une ligne, sans emoji,
  // sans tiret de ponctuation ni point médian (charte d'écriture de
  // l'application), « A / B », « 80 k€ » et « 3 ans » d'un seul tenant. Le
  // dossier copié et le message de relance, eux, gardent le texte d'origine.
  function plain(s) {
    return clean(String(s == null ? "" : s).replace(/[\p{Extended_Pictographic}\u2713\ufe0f\u200d]+/gu, " "))
      .replace(/(\d)(?:\s*[\u2013\u2014]\s*|\s+-\s+)(?=\d)/g, "$1 à ")
      .replace(/\s*[\u2014\u2192]\s*|\s+[-\u2013|\u00b7\u2022]+\s+/g, ", ")
      .replace(/\s*,(?:\s*,)+/g, ",")
      .replace(/([:;(.?!])\s*,\s*/g, "$1 ")
      .replace(/(\p{L}{4})\+(?=\p{L}{4})/gu, "$1 + ")
      .replace(/ \/ /g, "\u00a0/\u00a0")
      .replace(/ (?=[;:?!»]|k?[€%])/g, "\u00a0")
      .replace(/(\d) (?=(?:ans?|mois|jours?)\b)/g, "$1\u00a0")
      .replace(/^[\s,]+|[\s,]+$/g, "");
  }
  // Même nettoyage sur plusieurs lignes : une note, tes règles.
  function plainLines(s) {
    return String(s == null ? "" : s).split(/\r?\n/).map(plain).join("\n").replace(/\n{3,}/g, "\n\n").trim();
  }
  function capital(s) {
    return s ? s.charAt(0).toUpperCase() + s.slice(1) : s;
  }

  // ── Les mots du radar ───────────────────────────────────────────
  // La routine oublie des accents, garde ses codes et parle parfois du lecteur à
  // la troisième personne. On ne corrige ici que ce qui n'a qu'une lecture ; le
  // reste se règle dans sa consigne (docs/cowork-routines/jobs-radar.md).
  // Mots sans homographe, ni en français ni en anglais : « limite », « credible »
  // ou « experience » restent comme ils sont écrits.
  const ACCENTED = new Map(("accès année appliquée boîte bootstrappée carrière comité comptabilité conformité critère criticité cybersécurité dédiée "
    + "déjà démarrage dépendance déploiement désirable développement développeur donnée écart échelle écosystème éditeur élevée énergie énergétique "
    + "entraînement entrepôt équipe étape être européen européenne expérimentée français française frontière hôpital hôpitaux immédiat immédiate ingénieur intérêt "
    + "intéressant intéressante limitée métier métrique modèle numérique opérationnel opérationnelle pénalité pépite périmètre présentiel priorité "
    + "problème propriétaire qualité réseau réseaux santé sécurité séniorité sérieuse société souveraineté spécifique stratégie stratégique système "
    + "télétravail très visibilité").split(" ").flatMap((w) => [w, w + "s"]).map((w) => [fold(w), w]).concat([["seniority", "séniorité"]]));
  function accented(w) {
    const x = ACCENTED.get(w.toLowerCase());
    return !x ? w : w === w.toUpperCase() ? x.toUpperCase() : w[0] < "a" ? capital(x) : x;
  }
  // Une compétence n'a besoin que de ses accents : « Python 3.11 » garde son point.
  const skillName = (s) => plain(clean(s).replace(/\p{L}+/gu, accented));
  // « Le métier de Paul », « proche du métier de Paul » : c'est du lecteur qu'on
  // parle. Un nom de rôle, lui, n'est pas un prénom.
  const NOT_A_NAME = /^(?:Product|Produit|Senior|Junior|Mid|Lead|Principal|Expert|Confirm|Data|Tech|Program|Project|Pilot|Release|Deliver|Head|Chief|Staff|Manager|Director|Consult|Engineer|Business|Growth|Full|Op)/;
  const YOURS = { le: "", la: "", du: "de ", au: "à " };
  function toYou(m, before = "", noun, name) {
    if (NOT_A_NAME.test(name) || /^(?:un|une|ce|cette) $/i.test(before)) return m;
    const lead = YOURS[before.trim().toLowerCase()], out = (lead === undefined ? before : lead) + (noun === "séniorité" ? "ta " : "ton ") + noun;
    return /^\p{Lu}/u.test(before) ? capital(out) : out;
  }
  // Texte du radar à la française : accents, « à » entre deux nombres, devant un
  // infinitif ou « fort » (jamais ailleurs, « a » est aussi un verbe), « +1,5 », le
  // vrai signe moins.
  function french(t) {
    return t.replace(/\p{L}+/gu, accented)
      .replace(/(écart) limite(?!\p{L})/giu, "$1 limité").replace(/plafonne a (?=\d)/gi, "plafonné à ")
      .replace(/(\d) a (?=\d)/g, "$1 à ").replace(/(^|\s)a (?=(?:forte?s?|haute?s?|grande échelle|taille humaine|cadrer|confirmer|construire|creuser|d[ée]finir|pr[ée]voir|valider|v[ée]rifier)(?!\p{L}))/gu, "$1à ").replace(/(^|[.:;] )A (?=(?:forte?s?|haute?s?)(?!\p{L}))/gu, "$1À ")
      .replace(/(\d\+? ans) (?=(?:pilotage|produit)(?!\p{L}))/gu, "$1 de ").replace(/(ans de (?:pilotage|produit)) \/ (?=\d)/g, "$1, ")
      .replace(/(écart) (\d[\d-]*\+?)(?=\s*(?:[;,)]|\.(?!\d)|$))/giu, "$1 $2 ans").replace(/(écart) 1 ans/giu, "$1 1 an")
      .replace(/(écart) (\d[\d-]*\+? ans?)(?!\p{L})/giu, (_, word, years) => `${word} ${years === "1 an" ? "d'un\u00a0an" : `de ${years}`}`)
      .replace(/(\d)\s*(?:\u2192|[=-]>)\s*(?=\d)/g, "$1 à ")
      .replace(/\s*(?:\u2192|[=-]>)\s*/g, " : ")
      // « Mistral = priorité » se dit « Mistral : priorité » ; un calcul garde son « = ».
      .replace(/(\S)\s+=\s+(?=(\S))/g, (m, end, next, at, all) => (/[\d)]/.test(end) && /[\d+\u2212-]/.test(next) ? m : end + (/:| = /.test(all.slice(0, at).split(/[.,;]\s/).pop()) ? ", " : " : ")))
      // Un numéro de version garde son point : « industrie 4.0 ».
      .replace(/(^|[\s(+=/-])(\d{1,2})\.(\d{1,2})(?!\d|\.\d)/g, (m, before, a, b, at, all) => (/(?:industri[ea]|web|version|python|gpt|llama|claude|gemini)$/i.test(all.slice(0, at)) ? m : `${before}${a},${b}`))
      .replace(/(^|[\s(])-(?=\d)/g, "$1\u2212")
      .replace(/\s*;\s+/g, " ; ")
      .replace(/\bJD\b/g, "annonce")
      // Ses deux familles visées : « rang A », le pilotage, « rang B », le produit
      // IA. Seul ou devant un intitulé, le rang n'apprend rien ; ailleurs, il se dit.
      .replace(/^\s*(?:[Rr]ang|RANG) [AB](?:\/B)?\s*[,;.]\s*/, "").replace(/\s*[,;.]\s*(?:[Rr]ang|RANG) [AB](?:\/B)?\s*(?=[,;.]|$)/g, "")
      .replace(/\b(?:[Rr]ang|RANG) [AB](?:\/B)?\s+(?=\p{Lu})/gu, "")
      .replace(/\b([Rr]ang|RANG) ([AB])(\/B)?( cible)?(?!\p{L})/gu, (_, rank, family, both, aim) => { const x = aim ? "dans ta cible" : both ? "pilotage ou produit IA" : family === "A" ? "pilotage" : "produit IA"; return rank === "Rang" ? capital(x) : x; })
      .replace(/(\p{L}+ )?(métier(?= de )|compteur|séniorité) (?:de )?(\p{Lu}\p{Ll}+)(?=\s*(?:[.,;:)(=]|$))/gu, toYou)
      .replace(/(\p{L}+ )?(profil) (\p{Lu}\p{Ll}+)(?= (?:pleinement |parfaitement |très )?(?:compatible|align[ée]|adapt[ée]|cr[ée]dible)(?!\p{L}))/gu, toYou)
      .replace(/(^|[.!?] )?\p{Lu}\p{Ll}+ a (?=(?:déjà )?(?:candidat|postul|downvot)[ée](?!\p{L}))/gu, (_, start) => (start === undefined ? "tu as " : `${start}Tu as `));
  }

  // Un mot composé court ne se coupe pas à son trait d'union (U+2060).
  const whole = (s) => s.replace(/\S+-\S+/g, (w) => (w.length > 18 ? w : w.replace(/-/g, "\u2060-\u2060")));
  function titleOf(o) {
    return whole(capital(plain(o && o.title))) || "Poste sans intitulé";
  }
  // « Boréal », « Boréal AI », « BorealLabs » et « Boréal (groupe Nord) » : un
  // seul employeur.
  const COMPANY_TAIL = ["ai", "ia", "sa", "sas", "sasu", "inc", "ltd", "gmbh", "lab", "labs", "group", "groupe"];
  function companyKey(s) {
    const words = fold(s).replace(/\([^)]*\)/g, " ").split(/[^a-z0-9]+/).filter(Boolean);
    while (words.length > 1 && COMPANY_TAIL.includes(words[words.length - 1])) words.pop();
    return words.join(" ").replace(/([a-z0-9]{4})labs$/, "$1");
  }
  // Le nom de chaque employeur, tel qu'on le rencontre le plus souvent ; à
  // égalité, plutôt « Boréal » que « BOREAL » ou « boreallabs ».
  function companyNames(offers) {
    const tally = new Map();
    (offers || []).forEach((o) => {
      const key = companyKey(o && o.company), name = plain(o && o.company);
      if (!key) return;
      if (!tally.has(key)) tally.set(key, new Map());
      tally.get(key).set(name, (tally.get(key).get(name) || 0) + 1);
    });
    const cased = (s) => Number(/[a-z]/.test(s) && /[A-Z]/.test(s));
    return new Map([...tally].map(([key, names]) => [key, [...names].sort(([a, n], [b, m]) => (m - n) || (cased(b) - cased(a)) || (a.length - b.length))[0][0]]));
  }
  function companyOf(o, names) {
    return (names && names.get(companyKey(o && o.company))) || plain(o && o.company) || "Employeur inconnu";
  }
  // Le même poste, republié ou recopié ailleurs : même employeur, même intitulé
  // sans « H/F », casse ni ponctuation. La base, elle, exige la même clé.
  function roleKey(o) {
    const title = fold(o && o.title).replace(/\(?\b[hfmwdx](?:\s*[/-]\s*[hfmwdx])+\b\)?/g, " ").replace(/[^a-z0-9+#]+/g, " ").trim();
    const company = companyKey(o && o.company);
    return title && company ? `${company}|${title}` : "";
  }
  // Candidatures déjà envoyées à l'employeur de cette offre, sans la compter, les
  // plus récentes d'abord (à défaut d'envoi daté, le jour où l'offre a été vue). Un
  // poste republié ne compte qu'une fois : l'envoi daté, sinon le plus récent.
  function sentToSame(offers, o) {
    const key = companyKey(o && o.company), when = (x) => tsOf(x.applied_at || x.first_seen_date);
    const known = new Set(isApplication(o) ? [roleKey(o)] : []), latest = (a, b) => when(b) - when(a);
    return !key ? [] : (offers || []).filter((x) => isApplication(x) && x.id !== o.id && companyKey(x.company) === key)
      .sort((a, b) => (Number(!!b.applied_at) - Number(!!a.applied_at)) || latest(a, b))
      .filter((x) => { const role = roleKey(x) || x.id; return !known.has(role) && known.add(role); })
      .sort(latest);
  }
  // Les « Pas pour moi » lus à part (`verdicts`) dont l'offre n'est pas chargée :
  // chargée, c'est son état qui compte, l'avis a pu être retiré depuis.
  function farVerdicts(offers, verdicts) {
    const known = new Set((offers || []).map((o) => o.id));
    return (verdicts || []).filter((v) => !known.has(v.id));
  }
  // Ce qu'on a déjà fait de chaque poste : une candidature d'abord, puis un « Pas
  // pour moi », puis une annonce clôturée ; la plus récente.
  function decidedRoles(offers, verdicts) {
    const rank = (o) => (isApplication(o) ? 3 : o.user_verdict === "down" ? 2 : o.closed_at ? 1 : 0);
    const at = (o) => Math.max(tsOf(o.applied_at), tsOf(o.user_verdict_at), tsOf(o.closed_at));
    return new Map(farVerdicts(offers, verdicts).concat(offers || []).filter((o) => o && rank(o) && roleKey(o))
      .sort((a, b) => (rank(a) - rank(b)) || (at(a) - at(b))).map((o) => [roleKey(o), o]));
  }
  // Son jumeau déjà traité, pour une offre qui attend encore une décision.
  function twinOf(roles, o) {
    const twin = isUndecided(o) && !o.closed_at ? roles.get(roleKey(o)) : null;
    return twin && twin.id !== o.id ? twin : null;
  }
  const twinWord = (twin) => (!twin ? null : isApplication(twin) ? "déjà postulé" : twin.user_verdict === "down" ? "déjà écarté" : null);
  // Un doublon n'est pas une décision à prendre : il passe après les offres neuves
  // et se compte à part.
  const isDouble = (roles, o) => !!twinWord(twinOf(roles, o));

  // Le résumé redit souvent le poste et l'employeur, qui sont au-dessus (« Chef
  // de produit chez Boréal : … ») : cette entrée en matière saute, si elle ne
  // dit rien d'autre. Une abréviation du poste (« PM ») ne dit rien d'autre.
  const LINK_WORDS = "a al at au aux chez d de des du en et f for h in l la le les m of on or ou part poste pour sur the to un une x".split(" ");
  // Le tiret du radar annonce la suite : il devient « : », une fois l'entrée ôtée.
  const DASH = "\ue000";
  function pitchOf(o) {
    const words = (s) => fold(s).split(/[^a-z0-9+]+/).filter((w) => w && !LINK_WORDS.includes(w)).map((w) => (w === "ia" ? "ai" : w));
    const title = words(o && o.title), employer = words(o && o.company).concat(companyKey(o && o.company).split(" ")), initials = title.map((w) => w[0]).join("");
    const inTitle = (w) => title.some((t) => t === w || (Math.min(t.length, w.length) > 3 && (t.startsWith(w) || w.startsWith(t))))
      || (w.length > 1 && w.length < 5 && initials.includes(w.replace(/^(p)[gj](m)$/, "$1$2")));
    const done = (t) => whole(capital(plain(t.replace(/\s*\ue000\s*/g, t.includes(":") ? ", " : " : "))));
    let text = plain(french(clean(o && o.pitch)).replace(/(\d?)(?:\s*\u2014\s*|\s+\u2013\s+)(\d?)/g, (m, a, b) => (a && b ? m : `${a} ${DASH} ${b}`)));
    for (;;) {
      const lead = text.match(/^([^:,(\ue000]{2,90}?)\s*([:,(\ue000])\s*(?=\S)/), said = lead ? words(lead[1]) : [];
      const boss = said.some((w) => employer.includes(w));
      if (!said.length || !(boss || said.length > 1) || !said.every((w) => employer.includes(w) || COMPANY_TAIL.includes(w) || inTitle(w))) return done(text);
      const rest = text.slice(lead[0].length);
      const next = lead[2] === "(" ? rest.replace(/\)\s*([.,:;\ue000]?)\s*/, (_, p) => (/[:;\ue000]/.test(p) ? " " : "") + (p || ",") + " ").replace(/[\s,]+$/, "") : rest;
      if (next.length < 12) return done(text);
      text = plain(next);
    }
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

  // ── Familles de rôle ────────────────────────────────────────────
  // Vocabulaire du contrat : produit, rte, pgm, pjm, cos, em. La routine écrit
  // aussi ses rangs (A = pilotage, B = produit IA) et VETO, qui ne disent pas la
  // famille : l'intitulé tranche, sinon « Autre ». NULL reste NULL.
  // em : engagement, delivery ou transformation manager (ADR-22), jamais un
  // engineering manager.
  const ROLE_FAMILIES = [
    { id: "produit", label: "Produit" },
    { id: "rte",     label: "RTE" },
    { id: "pgm",     label: "Programme" },
    { id: "pjm",     label: "Projet" },
    { id: "cos",     label: "Chief of staff" },
    { id: "em",      label: "Engagement et delivery" },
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
  // Clé de filtre et de répartition : sans rôle donné par le radar, l'intitulé décide ;
  // une offre qu'il ne situe pas compte en « Autre ».
  function familyKey(o) {
    return familyOf(o) || roleFromTitle(o && o.title) || "autre";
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
  // famille, rangs A et B compris.
  function roleDistribution(offers) {
    const live = (offers || []).filter((o) => o && o.status !== "archived" && !isDead(o));
    const counts = {};
    live.forEach((o) => { const k = familyKey(o); counts[k] = (counts[k] || 0) + 1; });
    return ROLE_FAMILIES
      .map((f) => ({ id: f.id, label: f.label, count: counts[f.id] || 0 }))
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

  // « Pourquoi ce score » : une ligne par critère, points et texte réunis.
  // Le radar répète souvent la note dans son texte (« 2.5/3 … », « … : 2.5 ») et
  // oppose l'annonce au profil : la note est retirée, les deux côtés séparés.
  const AXIS_ORDER = ["Séniorité", "Secteur", "Impact", "Bonus", "Calibrage"];
  const shortNum = (v) => String(Math.round(Number(v) * 10) / 10).replace(".", ",");
  const signedNum = (v) => (v > 0 ? "+" : "\u2212") + shortNum(Math.abs(v));
  // Calibrage, bonus et pénalités sont des suites d'ajustements (« boite tech
  // desirable +1.5 ; salaire sous le seuil -1.0 ») : une ligne chacun, la raison et ses
  // points. Le calcul (« brut 9.5 + 1.5 = 11.0 ») et ce qui ne change rien
  // (« aucune pénalité ») se taisent.
  const ADDITIVE = ["Bonus", "Calibrage", "Pénalités"];
  const NO_EFFECT = /(?:aucune|pas de|sans) p[ée]nalit|non p[ée]nalis|pas de plafond|non mordant|sans objet|^(?:score )?total\b|^(?:pilotage|produit IA) hot lead$/i;
  function adjustments(raw) {
    return clean(raw).replace(/_/g, " ").replace(/^(?:bonus|calibrage|p[ée]nalit[ée]s?)\s*:\s*/i, "").replace(/\.?\s*source query\s*:.*$/i, "")
      .split(/(?:\s*;\s+|\s+\u00b7\s+|\.\s+(?=[A-ZÀ-Ý])|\s*(?:\u2192|[=-]>)\s*(?=[Tt]otal|[Pp]lafond)|,\s+(?=plafond|p[ée]nalit))(?![^(]*\))/)
      .flatMap((x) => (/^brut\b/i.test(x) ? x.replace(/^brut\s*[\d.,]+\s*(?:\([^)]*\))?(?:\s*[+-]\s*[\d.,]+(?=\s|$))*/i, "").replace(/\s*=\s*[\d.,]+/, "").split(/(?:^|\s+)[+-]\s+(?=[a-zà-ÿ])/i) : [x]))
      .map((x) => {
        const t = x.trim().replace(/^note\s*:\s*/i, "").replace(/[\s.,]+$/, ""), signs = [...t.replace(/\([^)]*\)/g, (m) => "_".repeat(m.length)).matchAll(/(?:^|\s)([+\u2212-])(\d+(?:[.,]\d+)?)(?=[\s,]|$)/g)];
        const one = signs.length === 1 ? signs[0] : null;
        let text = one ? clean(t.slice(0, one.index) + " " + t.slice(one.index + one[0].length)).replace(/ ,/g, ",") : t;
        if (/salaire/i.test(text)) text = text.replace(/€?(\d+)(?:\s?-\s?(\d+))?\s?k\b€?/g, (_, a, b) => (b ? `${a} à ${b}` : a) + " k€");
        return { text: capital(plain(french(text))), points: one ? Number(one[2].replace(",", ".")) * (one[1] === "+" ? 1 : -1) : null };
      })
      .filter((x) => /[a-zà-ÿ]{2}/i.test(x.text) && !(x.points == null && NO_EFFECT.test(x.text)));
  }
  function whyParts(raw, value, max) {
    const same = (n) => value != null && Math.abs(Number(n.replace(",", ".")) - value) < 0.05;
    let t = clean(raw).replace(/_/g, " ").replace(/^(?:s[ée]niorit[ée]|secteur|impact|bonus|calibrage)\s*:?\s*(?=[+-]?\d)/i, "");
    const head = t.match(/^([+-]?\d+(?:[.,]\d+)?)\s*(\/\s*\d+(?:[.,]\d+)?)?\s*([-\u2013\u2014:=,]?)\s*/);
    if (head && (max ? head[2] || (head[3] && same(head[1])) : same(head[1]))) t = t.slice(head[0].length);
    const tail = max && t.match(/(\s*(?:\u2192|[=-]>)\s*|\s+[-\u2013\u2014]\s+|\s*[:=]\s*|[\s.,;]+)(\d+(?:[.,]\d+)?)\s*(\/\s*\d+)?\.?$/);
    if (tail && (tail[3] || (/[-\u2013\u2014:=\u2192]/.test(tail[1]) && same(tail[2])))) t = t.slice(0, tail.index);
    if (!/[a-z]/i.test(t)) return [];
    t = french(t);
    const wanted = (x) => ({ label: "Annonce", text: plain(x.replace(/^non chiffr[ée]e?(?!\p{L})\s*(?=(.?))/iu, (_, next) => "expérience non chiffrée" + (!next || /[;:.,]/.test(next) ? "" : next === "(" ? " " : ", "))) });
    const yours = (x) => ({ label: "Toi", text: plain(x) });
    const both = t.match(/^annonce\s*:\s*(.+?)(?:\s+[-\u2013\u2014]\s+|\s*[;,.]\s+|\s+)profil\s*:\s*(.+)$/i);
    if (both) return [wanted(both[1]), yours(both[2])];
    const one = t.match(/^(annonce|profil)\s*:\s*(.+)$/i);
    if (one) return [/^profil/i.test(one[1]) ? yours(one[2]) : wanted(one[2])];
    return [{ label: null, text: capital(plain(t)) }];
  }
  function whyRows(o) {
    const p = scoreParts(o);
    const known = {
      "Séniorité": { value: p.sen, max: 3 }, Secteur: { value: p.sec, max: 3 }, Impact: { value: p.imp, max: 4 },
      Bonus: { value: p.bonus }, Calibrage: { value: p.residual },
    };
    const texts = {};
    (Array.isArray(o && o.rubric_justif) ? o.rubric_justif : []).forEach((r) => {
      const axis = clean(r && r.axis) || "Note";
      const text = r && r.text != null ? (typeof r.text === "object" ? JSON.stringify(r.text) : String(r.text)) : "";
      const k = known[axis];
      const parts = ADDITIVE.includes(axis) ? adjustments(text) : whyParts(text, k ? k.value : null, k ? k.max : null);
      if (parts.length) texts[axis] = (texts[axis] || []).concat(parts);
    });
    // La base garde un bonus entier : quand le texte dit +1,5, le demi-point qui
    // manque n'est pas un calibrage de plus.
    const near = (a, b) => Math.abs(a - b) < 0.05, both = p.bonus + p.residual;
    if (p.bonus && p.residual) [["Bonus", "Calibrage"], ["Calibrage", "Bonus"]].forEach(([a, b]) => {
      if (texts[a] && !texts[b] && near(texts[a].reduce((sum, x) => sum + (x.points || 0), 0), both)) { known[a].value = both; known[b].value = 0; }
    });
    ADDITIVE.forEach((axis) => {
      const list = texts[axis] || [], alone = list.length === 1 && known[axis] && list[0].points != null && near(list[0].points, known[axis].value);
      if (list.length) texts[axis] = list.map((x) => ({ text: x.text, points: alone || x.points == null ? null : signedNum(x.points) }));
    });
    const axes = AXIS_ORDER.concat(Object.keys(texts).filter((a) => !AXIS_ORDER.includes(a)));
    return axes.map((axis) => {
      const k = known[axis];
      const points = !p.hasAxes || !k ? null : k.max ? `${shortNum(k.value)} sur ${k.max}` : k.value ? signedNum(k.value) : null;
      return { axis, points, parts: texts[axis] || [] };
    }).filter((r) => r.points || r.parts.length);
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

  // Rémunération d'une offre en k€. Ce que l'annonce chiffre (champ « rémunération » :
  // fourchette, montant seul, ou objet que la routine a enregistré en texte) fait
  // foi ; l'estimation du radar y ajoute ce que tu peux viser. Sans chiffre dans
  // l'annonce, l'estimation dit tout. null : rien de chiffré.
  const UNPUBLISHED = /non (?:communiqu|publi)|\bnc\b|infer|estim|indicati|marche/;
  function payFrom(x, note) {
    const min = salaryK(x.min), max = salaryK(x.max), target = salaryK(x.target);
    if (min == null && max == null && target == null) return null;
    return {
      min, max, target, currency: clean(x.currency) || "EUR",
      published: x.basis === "published" ? true : x.basis === "inferred" ? false : null,
      note: clean(note),
    };
  }
  function payFromText(raw) {
    const t = fold(raw);
    const k = (v) => { const n = Number(v.replace(/[ .](?=\d{3})/g, "").replace(",", ".")); return n >= 1000 ? n / 1000 : n; };
    const sane = (v) => v >= 20 && v <= 500;
    const base = {
      currency: /\$|usd/.test(t) ? "USD" : /£|gbp/.test(t) ? "GBP" : "EUR",
      basis: UNPUBLISHED.test(t) ? "inferred" : "published",
    };
    const num = "(\\d{1,3}(?:[ .]?\\d{3})?(?:,\\d)?)(?!\\d)";
    for (const m of t.matchAll(new RegExp(num + "\\s*(?:k\\s*)?(?:€|eur)?\\s*(?:[-\\u2013\\u2014]|a)\\s*" + num + "\\s*(k|€|eur)?", "g"))) {
      const lo = k(m[1]), hi = k(m[2]);
      if (sane(lo) && sane(hi) && lo <= hi && (m[3] || /\d{3}$/.test(m[2]))) return { ...base, min: lo, max: hi };
    }
    for (const m of t.matchAll(new RegExp(num + "\\s*(?:k|€|eur)", "g"))) {
      if (sane(k(m[1]))) return { ...base, min: k(m[1]), max: k(m[1]) };
    }
    return null;
  }
  function payOf(o) {
    const est = o && o.intel && o.intel.salary_estimate, guess = est ? payFrom(est, est.rationale) : null;
    const raw = clean(o && o.compensation);
    let said = null;
    if (raw[0] === "{") {
      try { const x = JSON.parse(raw); said = payFrom(x, x.rationale); } catch (e) { /* illisible : l'estimation suffit */ }
    } else if (raw) {
      const x = payFromText(raw);
      said = x && payFrom(x, raw.length > 24 ? raw : "");
    }
    if (!guess || !said) return guess || said;
    // Une vieille ligne recopie parfois l'estimation : elle reste une estimation.
    const copied = guess.published === false && guess.min === said.min && guess.max === said.max;
    if (!said.published || copied) return guess;
    return { ...said, target: said.currency === guess.currency ? guess.target : null, note: said.note || guess.note };
  }
  // L'estimation sort-elle de la fourchette ? 1 au-dessus, -1 en dessous, 0 sinon.
  function payBeyond(p) {
    return !p || p.target == null ? 0 : p.max != null && p.target > p.max ? 1 : p.min != null && p.target < p.min ? -1 : 0;
  }
  // Ce que l'annonce dit de la paie quand rien n'y est chiffré (« package
  // attractif »). « Non communiqué » et ses variantes ne disent rien.
  function payWords(o) {
    const raw = clean(o && o.compensation);
    if (!raw || raw[0] === "{" || payOf(o)) return "";
    return /^(?:nc|n\/a|non (?:communiquee?|publiee?))\.?$/.test(fold(raw)) ? "" : capital(plain(raw));
  }
  const payUnit = (p) => "\u00a0" + ({ EUR: "k€", USD: "k$", GBP: "k£" }[p.currency] || `k ${p.currency}`);
  function payRange(p) {
    if (!p || (p.min == null && p.max == null)) return null;
    if (p.min != null && p.max != null) return (p.min === p.max ? fmtK(p.min) : `${fmtK(p.min)} à ${fmtK(p.max)}`) + payUnit(p);
    return p.min != null ? `dès ${fmtK(p.min)}${payUnit(p)}` : `jusqu'à ${fmtK(p.max)}${payUnit(p)}`;
  }
  function payTarget(p) {
    return p && p.target != null ? `~${fmtK(p.target)}${payUnit(p)}` : null;
  }
  // La valeur qu'on compare d'une offre à l'autre : l'estimation, ramenée à la
  // fourchette quand elle en sort, sinon le milieu.
  function payValue(p) {
    if (!p) return null;
    if (p.target != null) return payBeyond(p) > 0 ? p.max : payBeyond(p) < 0 ? p.min : p.target;
    return p.min != null && p.max != null ? Math.round((p.min + p.max) / 2) : null;
  }
  // Fourchette cible du profil (« 90-120 k€ ») et place d'une offre dedans.
  function targetRange(raw) {
    const m = clean(raw).match(/(\d+)\s*k?€?\s*(?:[-\u2013\u2014]|à)\s*(\d+)/);
    const min = m && salaryK(m[1]), max = m && salaryK(m[2]);
    return min && max && min <= max ? { min, max } : null;
  }
  function payFits(p, range) {
    const v = payValue(p);
    return v == null || !range || p.currency !== "EUR" ? null : v >= range.min && v <= range.max;
  }
  // Fourchettes côte à côte : une ligne par offre à trancher, plus l'offre
  // ouverte si elle n'en est pas. Rien en dessous de trois : on ne compare pas.
  const LADDER_MAX = 8;
  function payLadder(list, current, names) {
    if (!current) return null;
    const row = (o) => {
      const pay = payOf(o);
      if (!pay || pay.currency !== "EUR" || pay.min == null || pay.max == null) return null;
      return { id: o.id, company: companyOf(o, names), title: titleOf(o), min: pay.min, max: pay.max, target: pay.target, value: payValue(pay), pay, current: o.id === current.id };
    };
    const mine = row(current);
    if (!mine) return null;
    const others = (list || []).filter((o) => o && o.id !== current.id).map(row).filter(Boolean);
    const rows = [mine, ...others.slice(0, LADDER_MAX - 1)].sort((a, b) => (b.value - a.value) || ((b.target || 0) - (a.target || 0)) || (Number(b.current) - Number(a.current)));
    if (rows.length < 3) return null;
    // Deux postes chez le même employeur : la ligne dit aussi lequel.
    rows.forEach((r) => { r.twin = rows.filter((x) => x.company === r.company).length > 1; });
    const marks = rows.flatMap((r) => [r.min, r.max, r.target]).filter((v) => v != null), min = Math.min(...marks), max = Math.max(...marks);
    const step = [5, 10, 20, 50].find((s) => (max - min) / s <= 4) || 100;
    const lo = Math.floor(min / step) * step, hi = Math.max(lo + step, Math.ceil(max / step) * step);
    const ticks = [];
    for (let v = lo; v <= hi; v += step) ticks.push(v);
    const above = rows.filter((r) => r.value > mine.value).length;
    const below = rows.filter((r) => r.value < mine.value).length;
    const n = rows.length, last = n - 1;
    const headline = !above && !below ? `Payée comme les ${last} autres offres`
      : !above ? (below === last ? `La mieux payée des ${n} offres comparées` : `Parmi les mieux payées des ${n} offres comparées`)
      : !below ? (above === last ? `La moins payée des ${n} offres comparées` : `Parmi les moins payées des ${n} offres comparées`)
      : `${above + 1}e salaire sur ${n} offres comparées`;
    return { rows, lo, hi, ticks, headline };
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
  const LAST_VISIT_KEY = "jobs-last-visit", VISIT_KEY = "jr.visit.v1";
  // La visite d'avant, gardée jusqu'à minuit : rouvrir l'onglet le même jour ne
  // referme ni la fenêtre élargie par une absence, ni les « nouvelles ».
  function visitOf(stored, lastIso, nowMs) {
    const day = localDayStart(nowMs);
    return stored && stored.day === day ? stored : { day, prev: Number.isFinite(Date.parse(lastIso || "")) ? lastIso : null };
  }
  // `read` : une clé vers son texte, ou null. L'onglet et le Brief partent de la
  // même visite, donc de la même fenêtre et des mêmes nouvelles.
  function storedVisit(read, nowMs) {
    let stored = null;
    try { stored = JSON.parse(read(VISIT_KEY)); } catch {}
    return visitOf(stored, read(LAST_VISIT_KEY), nowMs);
  }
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

  // Jours avant qu'une offre à trancher quitte la liste. 1 au moins : revenue
  // après une absence, elle y reste jusqu'à minuit.
  function daysLeft(o) {
    if (!o || o.seen_days_ago == null || !Number.isFinite(Number(o.seen_days_ago))) return null;
    return Math.max(1, DECIDE_WINDOW_DAYS - Number(o.seen_days_ago));
  }
  function leaveLabel(o) {
    const d = isHotUndecided(o) ? daysLeft(o) : null;
    return d == null ? null : d === 1 ? "sort demain" : `sort dans ${d}\u00a0j`;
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
    return Math.max(0, calendarDaysSince(ref, nowMs));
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
  // ── Ce que montre chaque zone de l'écran ────────────────────────
  // Sans filtre, une offre ouverte n'a qu'une place : à trancher, non tranchée
  // (sortie de la fenêtre), ou notée sous 7. Avec un filtre (le tri n'en est pas
  // un), une seule liste de résultats, file à trancher comprise. Les facettes
  // (rôle, lieu, recherche, écart de compétence) valent aussi pour l'archive et,
  // par `match`, pour les candidatures affichées ; jamais pour leurs compteurs ni
  // leurs alertes. L'écart montre ses offres quel que soit leur statut, sans
  // toucher au statut mémorisé.
  function scoreBand(score) {
    return score >= DECIDE_MIN_SCORE ? "hot" : score >= 5 ? "mid" : "low";
  }
  function zones(offers, opts) {
    const { filters, query, gapIds, windowDays, nowMs, roles = decidedRoles(offers) } = opts || {};
    const f = filters || {};
    const status = gapIds ? "all" : f.statusFilter || "active";
    const band = f.scoreFilter || "all";
    // La phrase telle quelle (intitulé, employeur, résumé), ou tous ses mots, dans
    // le désordre, dans l'intitulé et l'employeur.
    const q = clean(fold(query));
    const match = (o) => {
      const head = clean(fold(`${o.title || ""} ${o.company || ""}`));
      return !q || `${head} ${clean(fold(o.pitch))}`.includes(q) || q.split(" ").every((w) => head.includes(w));
    };
    const facet = (o) => !!o
      && (!gapIds || gapIds.has(o.id))
      && (!f.catFilter || f.catFilter === "all" || familyKey(o) === f.catFilter)
      && (f.remoteFilter !== "remote" || o.is_remote === true)
      && match(o);
    const on = (v) => !!v && v !== "all";
    const filtered = !!(gapIds || q || status !== "active" || on(f.scoreFilter) || on(f.catFilter) || on(f.remoteFilter) || on(f.freshFilter));
    const scope = (offers || []).filter(facet);
    const doublesLast = (a, b) => Number(isDouble(roles, a)) - Number(isDouble(roles, b));
    const decide = filtered ? [] : scope.filter((o) => inDecideWindow(o, windowDays)).sort(byDecide).sort(doublesLast);
    const late = filtered ? [] : catchUpLeads(scope, windowDays).sort(doublesLast);
    const taken = new Set(decide.concat(late).map((o) => o.id));
    const inList = (o) => {
      if (status === "closed" ? !o.closed_at : isDead(o)) return false;
      if (status === "active" && !isUndecided(o)) return false;
      if (status !== "active" && status !== "all" && status !== "closed" && o.status !== status) return false;
      if (f.freshFilter === "24h" && o.seen_days_ago !== 0) return false;
      if (f.freshFilter === "7j" && !(o.seen_days_ago < 7)) return false;
      return band === "all" || scoreBand(o.score_total) === band;
    };
    const score = (o) => Number(o.score_total) || 0, age = (o) => Number(o.seen_days_ago) || 0;
    const rest = scope.filter((o) => !isApplication(o) && !taken.has(o.id) && inList(o))
      .sort(f.sort === "recent" ? (a, b) => (age(a) - age(b)) || (score(b) - score(a)) : (a, b) => (score(b) - score(a)) || (age(a) - age(b)));
    rest.forEach((o) => taken.add(o.id));
    // L'archive : écartées et clôturées, les dernières décisions d'abord.
    const when = (o) => Math.max(tsOf(o.user_verdict_at), tsOf(o.closed_at));
    const archive = scope.filter((o) => !isApplication(o) && !taken.has(o.id) && (o.status === "archived" || isDead(o)))
      .sort((a, b) => (when(b) - when(a)) || (score(b) - score(a)));
    return { status, filtered, decide, late, rest, archive, apps: applicationBuckets(offers, nowMs), match };
  }
  // Compteurs de l'en-tête, sans filtre.
  function headCounts(offers, windowDays, roles = decidedRoles(offers)) {
    const live = (offers || []).filter((o) => o && o.status !== "archived" && !isApplication(o));
    const due = live.filter((o) => inDecideWindow(o, windowDays)), doubles = due.filter((o) => isDouble(roles, o)).length;
    return {
      decide: due.length - doubles,
      doubles,
      open: live.filter((o) => !isDead(o)).length,
    };
  }
  // Ce que le Brief et la navigation disent des offres : les comptes de l'onglet,
  // sans l'ouvrir. `offers` : les offres bien notées de la fenêtre, et toutes
  // celles déjà tranchées (sans elles, un doublon passerait pour une offre).
  function pilotCounts(offers, prevVisitIso, nowMs) {
    const days = decideWindowDays(prevVisitIso, nowMs), roles = decidedRoles(offers);
    const { decide, doubles } = headCounts(offers, days, roles);
    return {
      decide, doubles, days,
      fresh: newSinceVisit(offers, prevVisitIso, nowMs).filter((o) => !isDouble(roles, o)).length,
      stale: applicationBuckets(offers, nowMs).counts.stale,
    };
  }
  // Le premier du mois s'écrit « 1er » ; le navigateur rend « 1 ».
  const dateFr = (d, opts) => d.toLocaleDateString("fr-FR", opts).replace(/(^|\s)1(?=\s|$)/, (_, before) => before + "1er");
  function frLongDate(v) {
    const t = Date.parse(v || "");
    if (!Number.isFinite(t)) return null;
    return dateFr(new Date(t), { day: "numeric", month: "long", year: "numeric" });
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
  // La routine distante part le lundi, le mercredi et le vendredi à 06:00 UTC
  // (docs/architecture/pipelines.yaml, ADR-27). Un scan est « en retard » quand
  // son jour n'a rien écrit à 11:00 UTC.
  const SCAN_WEEKDAYS_UTC = [1, 3, 5];
  const SCAN_DUE_UTC = 11;
  function isoDay(ms) {
    return new Date(ms).toISOString().slice(0, 10);
  }
  function utcDayStart(ms) {
    const d = new Date(ms);
    return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
  }
  function scanHealth(lastDate, nowMs) {
    const today = utcDayStart(nowMs);
    const due = (day) => day + SCAN_DUE_UTC * 3600000;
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
    return dateFr(new Date(String(date).slice(0, 10) + "T12:00:00Z"), { weekday: "short", day: "numeric", timeZone: "UTC" });
  }
  function scanLongLabel(date) {
    if (!/^\d{4}-\d{2}-\d{2}/.test(String(date || ""))) return null;
    return dateFr(new Date(String(date).slice(0, 10) + "T12:00:00Z"), { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });
  }
  // Un jour proche se dit en un mot : « hier », « demain », « vendredi » à moins
  // d'une semaine. `gap` : jours à partir d'aujourd'hui.
  function nearDay(gap, long) {
    return { "-1": "hier", 0: "aujourd'hui", 1: "demain" }[gap] || (Math.abs(gap) < 7 ? long.split(" ")[0] : long);
  }
  // « Aujourd'hui » est celui de la montre : à minuit et demi, le scan du matin
  // est déjà celui d'hier.
  function relativeScanDay(date, nowMs) {
    const long = scanLongLabel(date), d = new Date(nowMs);
    return long && nearDay((Date.parse(String(date).slice(0, 10)) - Date.UTC(d.getFullYear(), d.getMonth(), d.getDate())) / DAY, long);
  }
  // Jour de la dernière visite, en heure locale.
  function visitLabel(iso, nowMs) {
    const t = Date.parse(iso || "");
    return Number.isFinite(t) ? nearDay(-calendarDaysSince(iso, nowMs), dateFr(new Date(t), { weekday: "long", day: "numeric", month: "long" })) : null;
  }

  // ── Dossier « Préparer avec Claude » ────────────────────────────
  // Texte prêt à coller dans Claude : tout ce que le radar sait du poste,
  // puis les consignes. Rien n'est envoyé : le texte part dans le
  // presse-papiers de l'appareil. Une offre sortie de la liste a son mot (fateOf).
  const STATUS_WORDS = {
    new: "à trancher", to_apply: "à trancher", applied: "candidature envoyée", interview: "entretien",
    rejected: "refus", ghosted: "sans réponse",
  };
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
    // La note dépasse parfois 10 : le bonus s'ajoute au barème.
    L.push(`## Score de mon radar : ${fmtNum(p.total)} (base 10, bonus compris)`);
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

    const pay = o.intel && o.intel.salary_estimate ? payOf(o) : null, sal = salaryText(pay);
    if (sal) {
      const beyond = payBeyond(pay), basis = pay.published ? `d'après la fourchette publiée${beyond > 0 ? ", que l'estimation dépasse" : beyond < 0 ? ", au-dessus de l'estimation" : ""}`
        : pay.published === false ? "estimé par le radar" : "indiqué par le radar";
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
        .forEach((x) => L.push(`- ${clean(x.title) || "sans intitulé"} (score ${fmtNum(x.score_total)}, ${(fateOf(x) || {}).word || STATUS_WORDS[x.status]})`));
      L.push("");
    }

    // Objections déjà formulées sur des offres voisines (même employeur ou
    // même famille de rôle), les plus récentes d'abord.
    const near = farVerdicts(c.offers, c.verdicts).concat((c.offers || []).filter((x) => x.user_verdict === "down" && !isApplication(x) && x.id !== o.id))
      .map((r) => ({ r, text: reasonText(r.user_verdict_reason), same: !!ck && companyKey(r.company) === ck, fam: !!fam && fam !== "autre" && familyOf(r) === fam }))
      .filter((x) => x.text && (x.same || x.fam))
      .sort((a, b) => (Number(b.same) - Number(a.same)) || (tsOf(b.r.user_verdict_at) - tsOf(a.r.user_verdict_at)))
      .slice(0, 6);
    if (near.length) {
      L.push("## Objections que j'ai déjà formulées sur des offres voisines");
      near.forEach((x) => L.push(`- « ${clean(x.text)} » (à propos de ${clean(x.r.title) || "une offre"} chez ${clean(x.r.company) || "un employeur"})`));
      L.push("");
    }

    const note = clean(noteParts(o.user_notes).text);
    if (note) {
      L.push("## Mes notes sur cette offre");
      L.push(note);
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
    DECIDE_WINDOW_DAYS, DECIDE_MIN_SCORE, STALE_DAYS, OUTCOMES,
    NOT_FOR_ME_REASONS, DEAD_LINK_LABEL, LAST_VISIT_KEY, VISIT_KEY, ROLE_FAMILIES,
    isApplication, isUndecided, isDead, inDecideWindow, byDecide,
    splitApplications, applicationBuckets,
    patchApplied, patchNotForMe, patchDeadLink, patchOutcome, patchNotApplied,
    patchFollowup, patchGhosted, patchDismiss, patchRestore,
    inversePatch, applyPatchList,
    composeReason, parseReason, reasonLine, noteParts, fateOf,
    normalizeStoredFilters, applicationAgeLabel, applicationLine, dayWord,
    plain, plainLines, capital, whole, skillName, titleOf, companyNames, companyOf, sentToSame,
    decidedRoles, twinOf, twinWord, isDouble, pitchOf,
    safeUrl, scoreParts, whyRows, scoreBand, skillsSplit,
    salaryK, salaryText, payOf, payWords, payRange, payTarget, payBeyond, payValue, targetRange, payFits, payLadder,
    roleFromTitle, roleFamily, familyOf, familyKey, roleLabel,
    stageKey, stageLabel, stageOf, roleDistribution,
    visitOf, storedVisit, decideWindowDays, newSinceVisit, catchUpLeads, visitLabel,
    daysLeft, leaveLabel, zones, headCounts, pilotCounts,
    followupDue, isStaleApplication, followupMessage, recruiterSearchUrl,
    scanHealth, scanDayLabel, scanLongLabel, relativeScanDay,
    prepDossier, campaignFunnel, monthLabel,
  };
  if (typeof window !== "undefined") window.jobsView = Object.assign(window.jobsView || {}, api);
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})();
