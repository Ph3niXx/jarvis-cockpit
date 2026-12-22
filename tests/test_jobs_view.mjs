// Tests du module de présentation Jobs Radar (JS pur, sans DOM).
// Run: node tests/test_jobs_view.mjs
// Spec : docs/superpowers/specs/2026-09-24-jobs-radar-triage-design.md
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const here = dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
const V = require(join(here, "..", "cockpit", "lib", "jobs-view.js"));

let failures = 0;
function check(name, got, expected) {
  const ok = JSON.stringify(got) === JSON.stringify(expected);
  if (!ok) { failures++; console.log(`FAIL ${name}\n  expected: ${JSON.stringify(expected)}\n  got:      ${JSON.stringify(got)}`); }
  else console.log(`ok   ${name}`);
}

const NOW = "2026-09-24T09:00:00.000Z";
const NOW_MS = Date.parse(NOW);
const offer = (over) => ({ id: "x", status: "new", score_total: 8, seen_days_ago: 1, closed_at: null, applied_at: null, ...over });

// ── inDecideZone : la fenêtre de 7 jours et ses bornes ──────────
check("nouvelle, 8/10, vue hier => à décider", V.inDecideZone(offer({})), true);
check("vue aujourd'hui => à décider", V.inDecideZone(offer({ seen_days_ago: 0 })), true);
check("vue il y a 6 j => à décider", V.inDecideZone(offer({ seen_days_ago: 6 })), true);
check("vue il y a 7 j pile => reste du scan", V.inDecideZone(offer({ seen_days_ago: 7 })), false);
check("score 7 pile => à décider", V.inDecideZone(offer({ score_total: 7 })), true);
check("score 6,9 => reste du scan", V.inDecideZone(offer({ score_total: 6.9 })), false);
check("to_apply => à décider", V.inDecideZone(offer({ status: "to_apply" })), true);
["applied", "interview", "rejected", "ghosted", "archived", "snoozed"].forEach((s) =>
  check(`statut ${s} => jamais à décider`, V.inDecideZone(offer({ status: s })), false));
check("clôturée => jamais à décider", V.inDecideZone(offer({ closed_at: NOW })), false);
// Review focus : lignes incomplètes
check("âge inconnu => pas à décider", V.inDecideZone(offer({ seen_days_ago: undefined })), false);
check("score null => pas à décider", V.inDecideZone(offer({ score_total: null })), false);
check("statut null => pas à décider", V.inDecideZone(offer({ status: null })), false);
check("offre absente => pas à décider", V.inDecideZone(null), false);

// ── isApplication / isDead ──────────────────────────────────────
["applied", "interview", "rejected", "ghosted"].forEach((s) => {
  check(`${s} est une candidature`, V.isApplication(offer({ status: s })), true);
  check(`${s} clôturée reste visible`, V.isDead(offer({ status: s, closed_at: NOW })), false);
});
check("new clôturée => morte", V.isDead(offer({ closed_at: NOW })), true);
check("new non clôturée => vivante", V.isDead(offer({})), false);
check("archived n'est pas une candidature", V.isApplication(offer({ status: "archived" })), false);

// ── byDecide : score décroissant, puis la plus récente ──────────
check("tri à décider",
  [offer({ id: "a", score_total: 8, seen_days_ago: 5 }),
   offer({ id: "b", score_total: 9, seen_days_ago: 6 }),
   offer({ id: "c", score_total: 8, seen_days_ago: 1 })].sort(V.byDecide).map((o) => o.id),
  ["b", "c", "a"]);

// ── splitApplications / applicationCounts ───────────────────────
const apps = [
  offer({ id: "p1", status: "applied",   applied_at: "2026-09-20T10:00:00Z" }),
  offer({ id: "p2", status: "applied",   applied_at: "2026-09-22T10:00:00Z" }),
  offer({ id: "i1", status: "interview", applied_at: "2026-09-01T10:00:00Z" }),
  offer({ id: "r1", status: "rejected",  applied_at: "2026-09-23T10:00:00Z" }),
  offer({ id: "g1", status: "ghosted",   applied_at: "2026-08-20T10:00:00Z" }),
  offer({ id: "u1", status: "applied",   first_seen_date: "2026-05-01" }),
  offer({ id: "u2", status: "interview", first_seen_date: "2026-04-01" }),
  offer({ id: "n1", status: "new" }),
];
const split = V.splitApplications(apps);
check("datées : entretien, puis en attente (récentes d'abord), puis issues closes",
  split.dated.map((o) => o.id), ["i1", "p2", "p1", "r1", "g1"]);
check("non datées : entretien d'abord", split.undated.map((o) => o.id), ["u2", "u1"]);
check("compteurs par issue (datées) + non datées",
  V.applicationCounts(apps), { applied: 2, interview: 1, rejected: 1, ghosted: 1, undated: 2 });

// ── Gestes : écritures exactes ──────────────────────────────────
check("j'ai postulé", V.patchApplied(NOW), { status: "applied", applied_at: NOW });
check("pas pour moi, raison seule", V.patchNotForMe("trop junior", "", NOW),
  { status: "archived", user_verdict: "down", user_verdict_reason: "trop junior", user_verdict_at: NOW });
check("pas pour moi, raison + précision",
  V.patchNotForMe("pas crédible", "pas d'expérience LLM", NOW).user_verdict_reason,
  "pas crédible — pas d'expérience LLM");
check("pas pour moi, texte libre seul", V.patchNotForMe(null, "trop loin", NOW).user_verdict_reason, " — trop loin");
check("lien mort = clôture seule, pas un avis", V.patchDeadLink(NOW), { closed_at: NOW });
check("issue entretien", V.patchOutcome(offer({ status: "applied" }), "interview"), { status: "interview" });
check("re-clic sur l'issue active => retour en attente",
  V.patchOutcome(offer({ status: "interview" }), "interview"), { status: "applied" });
check("pas candidaté en fait", V.patchNotApplied(), { status: "archived", applied_at: null });

// ── inversePatch / applyPatch ───────────────────────────────────
const before = offer({ id: "k", status: "new", user_verdict: null, user_verdict_reason: "", user_verdict_at: null });
const gesture = V.patchNotForMe("trop junior", "", NOW);
const inv = V.inversePatch(before, gesture);
check("inverse = valeurs d'avant", inv,
  { status: "new", user_verdict: null, user_verdict_reason: "", user_verdict_at: null });
check("clé absente => null", V.inversePatch({ id: "k" }, { closed_at: NOW }), { closed_at: null });
// Review focus : écriture refusée => l'offre revient exactement à l'état d'avant
const list0 = [before, offer({ id: "other" })];
const list1 = V.applyPatch(list0, "k", gesture);
const list2 = V.applyPatch(list1, "k", inv);
check("aller-retour geste + inverse", list2, list0);
check("applyPatch ne mute pas l'entrée", list0[0].status, "new");
check("applyPatch ne touche que l'offre visée", list1[1], list0[1]);
// Review focus : annuler le 2e geste ramène à l'état après le 1er, pas à l'origine
const s0 = [offer({ id: "m", status: "new" })];
const s1 = V.applyPatch(s0, "m", V.patchApplied(NOW));
const g2 = V.patchOutcome(s1[0], "interview");
const inv2 = V.inversePatch(s1[0], g2);
check("annuler l'issue garde la candidature", V.applyPatch(V.applyPatch(s1, "m", g2), "m", inv2), s1);
// Rechargement temps réel pendant la fenêtre d'annulation : autre instance, même id
check("inverse appliqué sur une liste rechargée",
  V.applyPatch([{ ...s1[0], status: "interview" }], "m", inv2)[0].status, "applied");

// ── Raisons : format historique, relu par la routine ────────────
check("compose raisons + libre",
  V.composeReason(["trop junior", "boîte ou secteur"], "  bof  "), "trop junior · boîte ou secteur — bof");
check("compose vide => null", V.composeReason([], "  "), null);
check("parse historique : libre seul", V.parseReason(" — Je ne suis pas ML engineer."),
  { reasons: [], free: "Je ne suis pas ML engineer." });
check("parse historique : raisons", V.parseReason("scope parfait · secteur"),
  { reasons: ["scope parfait", "secteur"], free: "" });
check("parse historique : raison simple", V.parseReason("trop junior"), { reasons: ["trop junior"], free: "" });
check("parse null", V.parseReason(null), { reasons: [], free: "" });
// Review focus : séparateurs tapés dans la précision libre
check("libre contenant — et ·, avec raison",
  V.parseReason(V.composeReason(["trop junior"], "a — b · c")), { reasons: ["trop junior"], free: "a — b · c" });
check("libre contenant — et ·, sans raison",
  V.parseReason(V.composeReason([], "a — b · c")), { reasons: [], free: "a — b · c" });
check("étiquette d'une offre écartée", V.reasonTag("trop junior — bof"), "écartée · trop junior");
check("étiquette sans code", V.reasonTag(" — trop loin"), "écartée");

// ── Filtres mémorisés (review focus) ────────────────────────────
check("filtre Candidaté d'une ancienne version => Actives",
  V.normalizeStoredFilters({ statusFilter: "applied", catFilter: "cos" }), { statusFilter: "active", catFilter: "cos" });
check("filtre valide conservé", V.normalizeStoredFilters({ statusFilter: "closed" }), { statusFilter: "closed" });
check("rien de mémorisé", V.normalizeStoredFilters(null), {});
// « À postuler » n'a aucun écrivain : un filtre mémorisé dessus montrait une liste vide.
check("filtre À postuler d'une ancienne version => Actives",
  V.normalizeStoredFilters({ statusFilter: "to_apply" }), { statusFilter: "active" });

// ── Âge d'une candidature ───────────────────────────────────────
check("candidaté aujourd'hui", V.applicationAgeLabel({ applied_at: "2026-09-24T07:00:00Z" }, NOW_MS), "candidaté aujourd'hui");
check("candidaté hier", V.applicationAgeLabel({ applied_at: "2026-09-23T07:00:00Z" }, NOW_MS), "candidaté hier");
check("candidaté il y a 5 j", V.applicationAgeLabel({ applied_at: "2026-09-19T07:00:00Z" }, NOW_MS), "candidaté il y a 5 j");
check("la relance prime",
  V.applicationAgeLabel({ applied_at: "2026-09-01T07:00:00Z", last_followup_at: "2026-09-22T07:00:00Z" }, NOW_MS),
  "relancé il y a 2 j");
check("non datée", V.applicationAgeLabel({}, NOW_MS), "date de candidature inconnue");

// ── Répartition complète : aucune offre dans deux zones ─────────
const pool = [...apps, offer({ id: "d1" }), offer({ id: "o7", seen_days_ago: 9 }), offer({ id: "z", status: "archived" })];
const zoneOf = (o) => (V.inDecideZone(o) ? "decide" : V.isApplication(o) ? "apps" : "rest");
check("répartition", pool.reduce((acc, o) => { acc[zoneOf(o)] = (acc[zoneOf(o)] || 0) + 1; return acc; }, {}),
  { apps: 7, decide: 2, rest: 2 });
check("à décider et candidature sont exclusifs",
  pool.filter((o) => V.inDecideZone(o) && V.isApplication(o)).length, 0);

// ═══ Audit du 2026-11-24 : écran honnête, suivi, dossier, bilan ═══
const DAY = 86400000;
const EM_DASH = String.fromCharCode(0x2014);
// Midi, heure locale : les fonctions calendaires raisonnent en jours locaux.
const NOON = new Date(2026, 10, 24, 12, 0, 0).getTime();
const localIso = (daysAgo, hour = 20) => {
  const d = new Date(NOON); d.setDate(d.getDate() - daysAgo); d.setHours(hour, 0, 0, 0);
  return d.toISOString();
};
const agoIso = (days) => new Date(NOON - days * DAY - 3600000).toISOString();

// ── Familles de rôle : plus d'étiquette inventée ────────────────
check("famille du contrat conservée", V.roleFamily("produit", "n'importe quoi"), "produit");
check("famille du contrat, casse libre", V.roleFamily("PGM", ""), "pgm");
check("NULL reste sans famille (plus de « Produit » inventé)", V.roleFamily(null, "Senior Product Manager"), null);
check("chaîne vide reste sans famille", V.roleFamily("  ", "Product Manager"), null);
check("rang B + titre produit => Produit", V.roleFamily("B", "Head Of Product AI & Agentic"), "produit");
check("rang B + programme => PgM (l'intitulé tranche)", V.roleFamily("B", "Tech Program Manager - Science Operations & AI Delivery"), "pgm");
check("rang B sans indice => Produit (le cap produit IA)", V.roleFamily("B", "Senior AI Generalist"), "produit");
check("rang A + TPM => PgM", V.roleFamily("A", "Sr Technical Program Manager (France)"), "pgm");
check("rang A + chief of staff => CoS", V.roleFamily("A", "Chief of Staff to CTO"), "cos");
check("rang A + project manager => PjM", V.roleFamily("A", "Senior Digital Project Manager"), "pjm");
check("rang A + delivery manager => EM", V.roleFamily("A", "Calm Business analyst and delivery manager"), "em");
check("rang A sans indice => Autre", V.roleFamily("A", "Gen AI Adoption & Enablement Lead"), "autre");
check("VETO sans indice => Autre", V.roleFamily("VETO", "Data Scientist"), "autre");
check("valeur inconnue avec titre produit => Produit", V.roleFamily("growth", "Lead Product Manager"), "produit");
check("clé de filtre d'une offre non classée => autre", V.familyKey({ role_category: null, title: "x" }), "autre");
check("libellé Autre", V.roleLabel("autre"), "Autre");
check("libellé inconnu", V.roleLabel("zzz"), null);

// ── Stades : correspondances connues ou « Autre », NULL sans étiquette ──
check("scale-up-tech => Scale-up", V.stageLabel(V.stageKey("scale-up-tech")), "Scale-up");
check("corp => Grand groupe", V.stageKey("corp"), "grand_groupe");
check("startup => Start-up", V.stageLabel(V.stageKey("startup")), "Start-up");
check("other => Autre", V.stageLabel(V.stageKey("other")), "Autre");
check("C reste Série C", V.stageLabel(V.stageKey("C")), "Série C");
check("c minuscule => Série C", V.stageKey("c"), "C");
check("« Série B » écrit en clair", V.stageKey("Série B"), "B");
check("NULL reste sans stade (plus de « Série C » inventée)", V.stageLabel(V.stageKey(null)), null);

// ── Répartition par rôle : les rangs A/B comptent, rien ne manque ──
const dist = V.roleDistribution([
  { status: "new", role_category: "produit", title: "PM" },
  { status: "new", role_category: "B", title: "Head of Product AI" },
  { status: "new", role_category: "A", title: "Program Manager" },
  { status: "applied", role_category: null, title: "Senior Product Manager" },
  { status: "archived", role_category: "produit", title: "PM" },
  { status: "new", role_category: "pgm", title: "x", closed_at: NOW },
]);
check("répartition : effectifs par famille, Autre compris",
  dist.map((r) => `${r.id}:${r.count}`), ["produit:2", "rte:0", "pgm:1", "pjm:0", "cos:0", "em:0", "autre:1"]);
check("répartition : la somme des effectifs couvre toutes les offres vivantes",
  dist.reduce((a, r) => a + r.count, 0), 4);
check("répartition vide : 0 % partout, jamais NaN",
  V.roleDistribution([]).every((r) => r.pct === 0 && r.id !== "autre"), true);

// ── Score : la ligne calibrage dit l'écart ──────────────────────
check("écart de calibrage", V.scoreParts({ score_total: 8.5, score_seniority: 2, score_sector: 3, score_impact: 2, score_bonus: 1 }).residual, 0.5);
check("somme juste => pas de ligne calibrage", V.scoreParts({ score_total: 8, score_seniority: 2, score_sector: 3, score_impact: 3, score_bonus: 0 }).residual, 0);
check("sans axes => détail absent", V.scoreParts({ score_total: 7 }).hasAxes, false);

// ── Salaire, compétences, initiales, liens ──────────────────────
check("montant en euros ramené en k€", V.salaryK(120000), 120);
check("montant déjà en k€", V.salaryK(95), 95);
check("montant illisible", V.salaryK("abc"), null);
check("texte salaire complet", V.salaryText({ min: 110, max: 130, target: 120 }), "~120 k€ (fourchette 110-130 k€)");
check("texte salaire cible seule", V.salaryText({ target: 100 }), "~100 k€");
check("texte salaire décimal", V.salaryText({ min: 57.6, max: 72 }), "~65 k€ (fourchette 57,6-72 k€)");
check("compétences en trois états",
  (() => { const s = V.skillsSplit([{ name: "a", on_cv: true }, { name: "b", on_cv: false }, { name: "c", on_cv: null }, { name: "" }]);
    return [s.have.length, s.gap.length, s.unknown.length]; })(), [1, 1, 1]);
check("initiales sur deux mots", V.initials("Mistral AI"), "MA");
check("initiales sur un mot", V.initials("Scaleway"), "SC");
check("initiales accentuées", V.initials("Électricité de France"), "ED");
check("initiales sans nom", V.initials(""), "?");
check("lien https accepté", V.safeUrl("https://example.com/job?id=1"), "https://example.com/job?id=1");
check("lien javascript refusé", V.safeUrl("javascript:alert(1)"), null);
check("lien ftp refusé", V.safeUrl("ftp://example.com/x"), null);
check("lien vide ou illisible refusé", [V.safeUrl(""), V.safeUrl("pas un lien")], [null, null]);

// ── Dernière visite : la zone couvre au moins depuis la visite ──
check("sans visite connue => 7 jours", V.decideWindowDays(null, NOON), 7);
check("visite il y a 3 jours => 7 jours", V.decideWindowDays(localIso(3), NOON), 7);
check("visite il y a 12 jours => 13 jours", V.decideWindowDays(localIso(12), NOON), 13);
check("visite dans le futur (horloge) => 7 jours", V.decideWindowDays(localIso(-2), NOON), 7);
check("visite illisible => 7 jours", V.decideWindowDays("n'importe quoi", NOON), 7);
check("hot lead de 10 jours dans une fenêtre de 13", V.inDecideWindow(offer({ seen_days_ago: 10 }), 13), true);
check("hot lead de 10 jours hors fenêtre de 7", V.inDecideWindow(offer({ seen_days_ago: 10 }), 7), false);
check("fenêtre absente => 7 jours", V.inDecideWindow(offer({ seen_days_ago: 6 }), undefined), true);
const visitPool = [
  offer({ id: "v0", seen_days_ago: 0 }), offer({ id: "v1", seen_days_ago: 1, score_total: 9 }),
  offer({ id: "v2", seen_days_ago: 2 }), offer({ id: "vlow", seen_days_ago: 0, score_total: 6 }),
  offer({ id: "vapp", seen_days_ago: 0, status: "applied" }),
];
check("nouvelles depuis une visite d'avant-hier : vues hier et aujourd'hui, hot et non triées",
  V.newSinceVisit(visitPool, localIso(2), NOON).map((o) => o.id), ["v1", "v0"]);
check("visite plus tôt aujourd'hui : rien à compter", V.newSinceVisit(visitPool, localIso(0, 8), NOON), []);
check("pas de visite : rien à compter", V.newSinceVisit(visitPool, null, NOON), []);
const catchPool = [
  offer({ id: "c1", seen_days_ago: 13, score_total: 8 }), offer({ id: "c2", seen_days_ago: 40, score_total: 9.5 }),
  offer({ id: "c3", seen_days_ago: 3 }), offer({ id: "c4", seen_days_ago: 20, closed_at: NOW }),
  offer({ id: "c5", seen_days_ago: 20, status: "archived" }), offer({ id: "c6", seen_days_ago: 20, score_total: 6.9 }),
];
check("rattrapage : hot leads plus vieux que la fenêtre, toujours à trancher, meilleurs d'abord",
  V.catchUpLeads(catchPool, 7).map((o) => o.id), ["c2", "c1"]);
check("rattrapage d'une fenêtre élargie", V.catchUpLeads(catchPool, 14).map((o) => o.id), ["c2"]);

// ── Candidatures : relance de J+7 à J+21, silence après 30 jours ──
const app = (over) => offer({ status: "applied", applied_at: agoIso(10), followup_count: 0, ...over });
check("relance à J+7", V.followupDue(app({ applied_at: agoIso(7) }), NOON), true);
check("pas de relance à J+6", V.followupDue(app({ applied_at: agoIso(6) }), NOON), false);
check("relance à J+21", V.followupDue(app({ applied_at: agoIso(21) }), NOON), true);
check("plus de relance à J+22", V.followupDue(app({ applied_at: agoIso(22) }), NOON), false);
check("deux relances déjà faites => plus de relance", V.followupDue(app({ followup_count: 2 }), NOON), false);
check("relance faite il y a 8 jours => nouvelle relance proposée",
  V.followupDue(app({ applied_at: agoIso(30), last_followup_at: agoIso(8), followup_count: 1 }), NOON), true);
check("un entretien ne se relance pas", V.followupDue(app({ status: "interview" }), NOON), false);
check("une candidature sans date ne se relance pas", V.followupDue(app({ applied_at: null }), NOON), false);
check("sans nouvelle depuis 31 jours", V.isStaleApplication(app({ applied_at: agoIso(31) }), NOON), true);
check("30 jours pile : pas encore", V.isStaleApplication(app({ applied_at: agoIso(30) }), NOON), false);
check("relance récente : plus « sans nouvelle »",
  V.isStaleApplication(app({ applied_at: agoIso(60), last_followup_at: agoIso(5) }), NOON), false);
const bk = V.applicationBuckets([
  app({ id: "r1", applied_at: agoIso(3) }), app({ id: "r2", applied_at: agoIso(10) }),
  app({ id: "s1", applied_at: agoIso(45) }), app({ id: "i1", status: "interview", applied_at: agoIso(50) }),
  app({ id: "g1", status: "ghosted", applied_at: agoIso(60) }), app({ id: "u1", applied_at: null }),
  offer({ id: "n1" }),
], NOON);
check("en cours = entretiens + attentes récentes", bk.inProgress.map((o) => o.id).sort(), ["i1", "r1", "r2"]);
check("compteurs des candidatures", bk.counts,
  { inProgress: 3, waiting: 2, stale: 1, due: 1, interview: 1, rejected: 0, ghosted: 1, undated: 1 });
check("relance enregistrée", V.patchFollowup({ followup_count: 1 }, NOW), { last_followup_at: NOW, followup_count: 2 });
check("première relance", V.patchFollowup({}, NOW), { last_followup_at: NOW, followup_count: 1 });
check("classer sans réponse", V.patchGhosted(), { status: "ghosted" });
check("écarter sans avis : archivée, sans verdict", V.patchDismiss(), { status: "archived" });
const many = [offer({ id: "a" }), offer({ id: "b" }), offer({ id: "c" })];
const many2 = V.applyPatchList(many, [{ id: "a", patch: { status: "ghosted" } }, { id: "c", patch: { status: "archived" } }]);
check("geste groupé appliqué", many2.map((o) => o.status), ["ghosted", "new", "archived"]);
check("geste groupé sans mutation", many.map((o) => o.status), ["new", "new", "new"]);
const msg = V.followupMessage({ title: "Lead PM", company: "Acme", applied_at: "2026-11-10T09:00:00Z" });
check("message de relance : poste, employeur et date", [msg.includes("Lead PM"), msg.includes("chez Acme"), msg.includes("10 novembre 2026")], [true, true, true]);
check("message de relance sans tiret cadratin", msg.includes(EM_DASH), false);
check("seconde relance", V.followupMessage({ title: "x", followup_count: 1 }).includes("une nouvelle fois"), true);
check("message sans intitulé", V.followupMessage({}).includes("au poste de ce poste"), true);
check("recherche du recruteur encodée", V.recruiterSearchUrl("Acme & Co"),
  "https://www.linkedin.com/search/results/people/?keywords=Acme%20%26%20Co%20talent%20acquisition");
check("recherche sans employeur", V.recruiterSearchUrl(""), null);

// ── Santé du radar : créneaux lundi, mercredi, vendredi ─────────
const at = (iso) => Date.parse(iso);
check("mercredi midi sans scan du jour => en retard",
  V.scanHealth("2026-11-23", at("2026-11-25T12:00:00Z")), { last: "2026-11-23", expected: "2026-11-25", late: true, next: "2026-11-27" });
check("mercredi 9 h, scan attendu dans la matinée => à l'heure",
  V.scanHealth("2026-11-23", at("2026-11-25T09:00:00Z")), { last: "2026-11-23", expected: "2026-11-23", late: false, next: "2026-11-25" });
check("mardi soir => à l'heure, prochain mercredi",
  V.scanHealth("2026-11-23", at("2026-11-24T20:00:00Z")).next, "2026-11-25");
check("samedi => à l'heure, prochain lundi",
  V.scanHealth("2026-11-20", at("2026-11-21T10:00:00Z")), { last: "2026-11-20", expected: "2026-11-20", late: false, next: "2026-11-23" });
check("scan du jour déjà là => prochain vendredi",
  V.scanHealth("2026-11-25", at("2026-11-25T09:00:00Z")).next, "2026-11-27");
check("aucun scan => en retard", V.scanHealth(null, at("2026-11-24T20:00:00Z")).late, true);
check("libellé court d'un scan", V.scanDayLabel("2026-11-23"), "lun. 23");
check("libellé long d'un scan", V.scanLongLabel("2026-11-23"), "lundi 23 novembre");
check("libellés d'une date illisible", [V.scanDayLabel("x"), V.scanLongLabel(null)], ["?", null]);
check("jour relatif", [V.relativeScanDay("2026-11-24", at("2026-11-24T20:00:00Z")), V.relativeScanDay("2026-11-25", at("2026-11-24T20:00:00Z"))],
  ["aujourd'hui", "demain"]);

// ── Dossier « Préparer avec Claude » ────────────────────────────
const prepOffer = offer({
  id: "p1", title: "Lead Product Manager IA", company: "Acme AI", role_category: "B", company_stage: "scale-up-tech",
  score_total: 8.5, score_seniority: 2, score_sector: 3, score_impact: 2, score_bonus: 1, is_remote: true,
  url: "https://example.com/p1", compensation: "100-120k€", pitch: "Construire une plateforme d'agents.",
  first_seen_date: "2026-11-20", user_notes: "Contact via un ancien collègue",
  rubric_justif: [{ axis: "Séniorité", text: "3 ans de produit pour 5 demandés" }, { axis: "Impact", text: "Produit central" }],
  intel: { salary_estimate: { min: 100, max: 120, target: 110, currency: "EUR", basis: "inferred", rationale: "" },
           skills_required: [{ name: "Discovery", on_cv: true }, { name: "MLOps", on_cv: false }, { name: "SQL", on_cv: null }] },
});
const prepCtx = {
  nowMs: NOW_MS,
  offers: [
    prepOffer,
    offer({ id: "p2", title: "Staff PM Agents", company: "Acme  AI", score_total: 7.5, status: "new" }),
    offer({ id: "p3", title: "PM Data", company: "acme ai", score_total: 6, status: "archived", user_verdict: "down",
            user_verdict_reason: "pas crédible — trop technique", user_verdict_at: "2026-11-01T10:00:00Z" }),
    offer({ id: "p4", title: "Autre poste", company: "Beta", score_total: 9 }),
  ],
  verdicts: [
    { id: "v1", title: "Senior PM", company: "Gamma", role_category: "produit", user_verdict_reason: "trop junior", user_verdict_at: "2026-10-01T10:00:00Z" },
    { id: "v2", title: "RTE", company: "Delta", role_category: "rte", user_verdict_reason: "boîte ou secteur", user_verdict_at: "2026-11-05T10:00:00Z" },
    { id: "p3", title: "PM Data", company: "acme ai", role_category: "produit", user_verdict_reason: "pas crédible — trop technique", user_verdict_at: "2026-11-01T10:00:00Z" },
  ],
};
const dossier = V.prepDossier(prepOffer, prepCtx);
const has = (s) => dossier.includes(s);
check("dossier : poste, employeur, stade et famille",
  [has("Lead Product Manager IA chez Acme AI"), has("(Scale-up)"), has("Famille de rôle : Produit"), has("Télétravail : oui")], [true, true, true, true]);
check("dossier : score et détail", [has("8,5/10"), has("séniorité 2,0/3"), has("calibrage +0,5"), has("- Séniorité : 3 ans de produit pour 5 demandés")], [true, true, true, true]);
check("dossier : compétences tenues, manquantes, non comparées",
  [has("Que je tiens déjà : Discovery"), has("Qui me manquent : MLOps"), has("non comparées à mon profil : SQL")], [true, true, true]);
check("dossier : salaire estimé", has("~110 k€ (fourchette 100-120 k€), estimé par le radar"), true);
check("dossier : autres postes chez le même employeur (casse et espaces ignorés)",
  [has("Staff PM Agents (7,5/10, à décider)"), has("PM Data (6,0/10, écartée)"), has("Autre poste")], [true, true, false]);
check("dossier : objections voisines, même employeur d'abord, sans doublon",
  [has("« pas crédible : trop technique » (à propos de PM Data chez acme ai)"), has("« trop junior »"), has("boîte ou secteur"),
   dossier.split("pas crédible : trop technique").length - 1], [true, true, false, 1]);
check("dossier : notes et consignes", [has("Contact via un ancien collègue"), has("Adapter mon CV"), has("message d'approche"), has("Préparer l'entretien")], [true, true, true, true]);
check("dossier : lien d'annonce http(s) seulement",
  [has("Annonce : https://example.com/p1"), V.prepDossier({ ...prepOffer, url: "javascript:alert(1)" }, prepCtx).includes("javascript:")], [true, false]);
check("dossier : sans tiret cadratin dans le gabarit", V.prepDossier(offer({ title: "x", company: "y" }), {}).includes(EM_DASH), false);
const bare = V.prepDossier({}, {});
check("dossier d'une offre vide : lisible, sans trou", [bare.includes("undefined"), bare.includes("null"), bare.includes("NaN"), bare.includes("Ce que j'attends de toi")], [false, false, false, true]);

// ── Bilan de campagne ───────────────────────────────────────────
const funnel = V.campaignFunnel([
  { id: "f1", first_seen_date: "2026-09-03", score_total: 8, status: "applied", applied_at: "2026-09-05T10:00:00Z", role_category: "produit", title: "PM" },
  { id: "f2", first_seen_date: "2026-09-10", score_total: 6, status: "archived", role_category: "pgm", title: "PgM" },
  { id: "f3", first_seen_date: "2026-10-02", score_total: 9, status: "interview", applied_at: "2026-10-04T10:00:00Z", role_category: "B", title: "Head of Product AI" },
  { id: "f4", first_seen_date: "2026-10-03", score_total: 7, status: "applied", applied_at: null, role_category: null, title: "x" },
  { id: "f5", first_seen_date: "2026-10-03", score_total: null, status: "new", role_category: "A", title: "Chief of Staff" },
], [
  { ts: "2026-09-24T10:00:00Z", job: "f1" }, { ts: "2026-10-01T10:00:00Z", job: "f3" }, { ts: "2026-10-02T10:00:00Z", job: "f3" },
], Date.parse("2026-11-24T12:00:00Z"));
check("bilan : mois du plus récent au plus ancien, mois vides compris", funnel.months.map((m) => m.key), ["2026-11", "2026-10", "2026-09"]);
check("bilan : septembre", funnel.months[2], { key: "2026-09", label: "sept. 2026", seen: 2, hot: 1, read: 1, applied: 1, answered: 0 });
check("bilan : octobre (lectures dédoublonnées, score NULL pas hot)", funnel.months[1], { key: "2026-10", label: "oct. 2026", seen: 3, hot: 2, read: 1, applied: 1, answered: 1 });
check("bilan : novembre vide, lectures mesurées donc 0", funnel.months[0], { key: "2026-11", label: "nov. 2026", seen: 0, hot: 0, read: 0, applied: 0, answered: 0 });
check("bilan : totaux", funnel.totals, { seen: 5, hot: 3, read: 2, applied: 3, dated: 2, answered: 1, noOutcome: 2 });
check("bilan : familles (rang B classé Produit, NULL en Autre)",
  funnel.families.map((f) => `${f.id}:${f.seen}/${f.applied}/${f.answered}`), ["produit:2/2/1", "pgm:1/0/0", "cos:1/0/0", "autre:1/1/0"]);
const early = V.campaignFunnel([{ id: "e1", first_seen_date: "2026-08-10", score_total: 5, status: "new" }],
  [{ ts: "2026-09-24T10:00:00Z", job: "e1" }], Date.parse("2026-09-30T12:00:00Z"));
check("bilan : avant la première ouverture mesurée, « lues » vaut null et non 0",
  early.months.map((m) => [m.key, m.read]), [["2026-09", 1], ["2026-08", null]]);
check("bilan vide : le mois courant, des zéros, aucun NaN",
  JSON.stringify(V.campaignFunnel([], [], Date.parse("2026-11-24T12:00:00Z"))).includes("NaN"), false);

// ═══ Intégration : le vrai data-loader.js sur des réponses simulées ═══
// data-loader.js et jobs-view.js sont des scripts navigateur : deux bouchons
// suffisent (window, DOMParser), comme dans tests/test_home_view.mjs.
globalThis.window = globalThis.window || {};
globalThis.DOMParser = globalThis.DOMParser || class {
  parseFromString(raw) { return { body: { textContent: String(raw).replace(/<[^>]*>/g, " ") } }; }
};
require(join(here, "..", "cockpit", "lib", "jobs-view.js"));
require(join(here, "..", "cockpit", "lib", "data-loader.js"));
const DL = globalThis.window.cockpitDataLoader;

const TODAY = new Date().toISOString().slice(0, 10);
const row = (over) => ({
  id: "r-" + Math.random().toString(36).slice(2), title: "Poste", company: "Boîte", url: "https://example.com/x",
  first_seen_date: TODAY, last_seen_date: TODAY, posted_date: null, role_category: "produit", company_stage: "scale",
  pitch: " ", compensation: null, score_total: "8.0", score_seniority: 2, score_sector: 3, score_impact: 3, score_bonus: 0,
  rubric_justif: null, intel: null, intel_depth: "light", status: "new", user_notes: null, user_verdict: null,
  user_verdict_reason: null, user_verdict_at: null, closed_at: null, is_remote: null, applied_at: null,
  last_followup_at: null, followup_count: 0, ...over,
});
const LIVE = [
  row({ id: "hot1", status: "hot", score_total: "10.5", role_category: "B", title: "Head Of Product AI", company_stage: null }),
  row({ id: "snz", status: "snoozed" }),
  row({ id: "iv", status: "interview", applied_at: "2026-11-01T10:00:00Z" }),
  row({ id: "nul", role_category: null, company_stage: null, pitch: null }),
  row({ id: "sal1", intel: { salary_estimate: "~100-110k€", skills_required: ["Product management", "SQL"] } }),
  row({ id: "sal2", intel: { salary_estimate: "36 600 - 88 500€/an" } }),
  row({ id: "sal3", intel: { salary_estimate: "NC", employer_logo: "https://encrypted-tbn0.gstatic.com/x" } }),
  row({ id: "sal4", intel: { salary_estimate: { min: 110000, max: 130000, basis: "published" },
        skills_required: "Program management, agile at scale; OKR",
        skills_source: "highlights" } }),
  row({ id: "sk", intel: { skills_required: [{ name: "Discovery", on_cv: true }, { name: "MLOps", on_cv: false }, { name: "SQL" }, { label: "sql" }] } }),
  row({ id: "rb1", rubric_justif: { s: "CoS_CTO=3", sc: "B2B_SaaS=2", i: "BU=3", b: "+1.5_Mistral", cap: "6.9", note: "ok" } }),
  row({ id: "rb2", rubric_justif: { seniority: "2/3", calibrage: ["boite tech +1.5", "plafond 6.9"], plafond: false, penalties: ["-1.0 infra"] } }),
  row({ id: "rb3", rubric_justif: { veto: "cabinet de recrutement" } }),
];
const ARCH = [row({ id: "arc", status: "archived", score_total: "9.0" })];
const SCANS = [
  { scan_date: "2026-11-20", raw_count: 89, processed_count: 31, hot_leads_count: 9, created_at: "x", quota_remaining: null },
  { scan_date: "2026-11-23", raw_count: 90, processed_count: 26, hot_leads_count: 0, created_at: "y", quota_remaining: 68 },
  { scan_date: "2026-11-18", raw_count: null, processed_count: 9, hot_leads_count: 1, created_at: "z", quota_remaining: "n/a" },
];
const VERDICTS = [{ id: "arc", title: "Poste", company: "Boîte", role_category: "produit", user_verdict_reason: "trop junior", user_verdict_at: "2026-11-02T10:00:00Z", extra: "ignoré" }];
let queries = [];
let mode = "ok";
globalThis.window.SUPABASE_URL = "https://example.invalid";
globalThis.window.sb = {
  freshHeaders: async () => ({}),
  query: async (table, qs) => {
    queries.push(`${table}?${qs}`);
    if (mode === "fail" && table === "jobs") throw new Error("401");
    if (mode === "empty") return [];
    if (table === "jobs" && qs.includes("user_verdict=eq.down")) return VERDICTS;
    if (table === "jobs" && qs.includes("status=eq.archived")) return ARCH;
    if (table === "jobs" && qs.includes("or=(status.neq.archived,status.is.null)")) return LIVE;
    if (table === "job_scans") { if (mode === "noscan") throw new Error("500"); return SCANS; }
    if (table === "market_skill_gap") return [];
    if (table === "jobs" || table === "usage_events") return qs.includes("offset=0") ? [{ id: "c1", ts: "2026-11-01T10:00:00Z", job: "c1" }] : [];
    return [];
  },
};

await DL.loadPanel("jobs");
const J = globalThis.window.JOBS_DATA;
const byId = Object.fromEntries(J.offers.map((o) => [o.id, o]));
check("chargement : tout sauf archived, puis l'échantillon d'archivées",
  [queries.some((q) => q.includes("or=(status.neq.archived,status.is.null)")), queries.some((q) => q.includes("status=eq.archived")), J.offers.length],
  [true, true, LIVE.length + ARCH.length]);
check("statut hot chargé et ramené à new (il était invisible)", byId.hot1.status, "new");
check("statut snoozed ramené à new (aucun réveil n'existe)", byId.snz.status, "new");
check("statut connu conservé", byId.iv.status, "interview");
check("NULL reste NULL : ni « produit » ni « C » inventés", [byId.nul.role_category, byId.nul.company_stage], [null, null]);
check("valeur hors contrat gardée brute, famille dérivée au rendu", [byId.hot1.role_category, V.familyOf(byId.hot1)], ["B", "produit"]);
check("pitch blanc ou absent => vide", [byId.hot1.pitch, byId.nul.pitch], ["", ""]);
check("salaire en chaîne analysé", byId.sal1.intel.salary_estimate,
  { min: 100, max: 110, target: null, currency: "EUR", basis: "inferred", rationale: "~100-110k€" });
check("salaire avec espaces de milliers", [byId.sal2.intel.salary_estimate.min, byId.sal2.intel.salary_estimate.max], [36.6, 88.5]);
check("salaire « NC » ignoré, logo plus lu => intel vide", byId.sal3.intel, null);
check("salaire objet en euros ramené en k€", [byId.sal4.intel.salary_estimate.min, byId.sal4.intel.salary_estimate.max, byId.sal4.intel.salary_estimate.basis], [110, 130, "published"]);
check("compétences en chaîne nue => non évaluées", byId.sal1.intel.skills_required, [{ name: "Product management", on_cv: null }, { name: "SQL", on_cv: null }]);
check("compétences écrites en une seule chaîne => découpées, non évaluées",
  byId.sal4.intel.skills_required.map((s) => `${s.name}:${s.on_cv}`), ["Program management:null", "agile at scale:null", "OKR:null"]);
check("drapeau absent => non évaluée, doublon retiré",
  byId.sk.intel.skills_required.map((s) => `${s.name}:${s.on_cv}`), ["Discovery:true", "MLOps:false", "SQL:null"]);
check("rubric à clés courtes reconnue",
  byId.rb1.rubric_justif.map((r) => `${r.axis}=${r.text}`),
  ["Séniorité=CoS_CTO=3", "Secteur=B2B_SaaS=2", "Impact=BU=3", "Bonus=+1.5_Mistral", "Plafond=plafonné à 6,9", "Note=ok"]);
check("rubric : listes jointes, plafond « false » ignoré",
  byId.rb2.rubric_justif.map((r) => `${r.axis}=${r.text}`),
  ["Séniorité=2/3", "Calibrage=boite tech +1.5 · plafond 6.9", "Pénalités=-1.0 infra"]);
check("rubric réduite à un veto", byId.rb3.rubric_justif, [{ axis: "Veto", text: "cabinet de recrutement" }]);
check("dernier scan réel, compteurs sans repli (un zéro reste zéro)",
  J.scan.last, { date: "2026-11-23", raw: 90, retained: 26, hot: 0, quota: 68, at: "y" });
check("derniers scans du plus ancien au plus récent, compteur absent = null",
  J.scan.recent.map((s) => `${s.date}:${s.raw}:${s.quota}`), ["2026-11-18:null:null", "2026-11-20:89:null", "2026-11-23:90:68"]);
check("objections chargées pour le dossier", J.verdicts, [{ id: "arc", title: "Poste", company: "Boîte", role_category: "produit", user_verdict_reason: "trop junior", user_verdict_at: "2026-11-02T10:00:00Z" }]);
check("plus de copie _raw en mémoire", "_raw" in J, false);

DL.invalidateCache(); queries = []; mode = "noscan";
await DL.loadPanel("jobs");
check("scans illisibles : l'onglet charge quand même, sans dernier scan",
  [globalThis.window.JOBS_DATA.offers.length > 0, globalThis.window.JOBS_DATA.scan.last], [true, null]);

DL.invalidateCache(); mode = "empty";
await DL.loadPanel("jobs");
check("table réellement vide : données posées, vides", [globalThis.window.JOBS_DATA.offers, globalThis.window.JOBS_DATA.scan], [[], { last: null, recent: [] }]);

DL.invalidateCache(); mode = "fail";
let rejected = false;
try { await DL.loadPanel("jobs"); } catch { rejected = true; }
check("lecture des offres en échec : le chargement rejette (écran d'erreur avec Réessayer)", rejected, true);
mode = "ok";
let retried = false;
try { await DL.loadPanel("jobs"); retried = true; } catch {}
check("après l'échec, une nouvelle visite relit (le cache ne garde pas l'échec)", retried, true);

DL.invalidateCache(); queries = [];
const camp = await DL.T2.jobs_campaign();
check("bilan : offres et ouvertures paginées, ordre stable",
  [queries.some((q) => q.startsWith("jobs?select=id,title,role_category,first_seen_date,score_total,status,applied_at&order=first_seen_date.asc,id.asc&limit=1000&offset=0")),
   queries.some((q) => q.startsWith("usage_events?event_type=eq.jobs_action&payload->>action=eq.open")),
   camp.rows.length, camp.opens.length], [true, true, 1, 1]);

if (failures) { console.log(`\n${failures} échec(s)`); process.exit(1); }
console.log("\ntous les tests passent");
