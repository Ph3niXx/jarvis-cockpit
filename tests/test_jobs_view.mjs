// Tests du module de présentation de l'onglet Jobs (JS pur, sans DOM).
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

// ── À trancher : la fenêtre de 7 jours et ses bornes ────────────
check("nouvelle, 8/10, vue hier => à décider", V.inDecideWindow(offer({})), true);
check("vue aujourd'hui => à décider", V.inDecideWindow(offer({ seen_days_ago: 0 })), true);
check("vue il y a 6 j => à décider", V.inDecideWindow(offer({ seen_days_ago: 6 })), true);
check("vue il y a 7 j pile => reste du scan", V.inDecideWindow(offer({ seen_days_ago: 7 })), false);
check("score 7 pile => à décider", V.inDecideWindow(offer({ score_total: 7 })), true);
check("score 6,9 => reste du scan", V.inDecideWindow(offer({ score_total: 6.9 })), false);
check("to_apply => à décider", V.inDecideWindow(offer({ status: "to_apply" })), true);
["applied", "interview", "rejected", "ghosted", "archived", "snoozed"].forEach((s) =>
  check(`statut ${s} => jamais à décider`, V.inDecideWindow(offer({ status: s })), false));
check("clôturée => jamais à décider", V.inDecideWindow(offer({ closed_at: NOW })), false);
// Review focus : lignes incomplètes
check("âge inconnu => pas à décider", V.inDecideWindow(offer({ seen_days_ago: undefined })), false);
check("score null => pas à décider", V.inDecideWindow(offer({ score_total: null })), false);
check("statut null => pas à décider", V.inDecideWindow(offer({ status: null })), false);
check("offre absente => pas à décider", V.inDecideWindow(null), false);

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

// ── splitApplications ───────────────────────────────────────────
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

// ── Gestes : écritures exactes ──────────────────────────────────
check("j'ai postulé", V.patchApplied(offer({}), NOW), { status: "applied", applied_at: NOW });
const refused = offer({ id: "non", status: "archived", user_verdict: "down", user_verdict_reason: "trop junior", user_verdict_at: "2026-09-01T10:00:00Z" });
check("j'ai postulé à une offre refusée : le refus s'efface, l'inverse le remet",
  [V.patchApplied(refused, NOW), V.inversePatch(refused, V.patchApplied(refused, NOW))],
  [{ status: "applied", applied_at: NOW, user_verdict: null, user_verdict_reason: null, user_verdict_at: null },
   { status: "archived", applied_at: null, user_verdict: "down", user_verdict_reason: "trop junior", user_verdict_at: "2026-09-01T10:00:00Z" }]);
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
check("remettre à trancher : l'avis s'efface avec",
  V.patchRestore(), { status: "new", closed_at: null, user_verdict: null, user_verdict_reason: null, user_verdict_at: null });

// ── inversePatch / applyPatchList ───────────────────────────────
const applyOne = (list, id, patch) => V.applyPatchList(list, [{ id, patch }]);
const before = offer({ id: "k", status: "new", user_verdict: null, user_verdict_reason: "", user_verdict_at: null });
const gesture = V.patchNotForMe("trop junior", "", NOW);
const inv = V.inversePatch(before, gesture);
check("inverse = valeurs d'avant", inv,
  { status: "new", user_verdict: null, user_verdict_reason: "", user_verdict_at: null });
check("clé absente => null", V.inversePatch({ id: "k" }, { closed_at: NOW }), { closed_at: null });
// Review focus : écriture refusée => l'offre revient exactement à l'état d'avant
const list0 = [before, offer({ id: "other" })];
const list1 = applyOne(list0, "k", gesture);
const list2 = applyOne(list1, "k", inv);
check("aller-retour geste + inverse", list2, list0);
check("un geste ne mute pas l'entrée", list0[0].status, "new");
check("un geste ne touche que l'offre visée", list1[1], list0[1]);
// Review focus : annuler le 2e geste ramène à l'état après le 1er, pas à l'origine
const s0 = [offer({ id: "m", status: "new" })];
const s1 = applyOne(s0, "m", V.patchApplied(s0[0], NOW));
check("aucun geste : le même tableau", V.applyPatchList(s0, []) === s0, true);
check("deux gestes sur la même offre : dans l'ordre, chacun sur ses champs",
  V.applyPatchList(s0, [{ id: "m", patch: { status: "interview", user_notes: "Vu" } }, { id: "m", patch: { status: "rejected" } }]).map((o) => [o.status, o.user_notes]), [["rejected", "Vu"]]);
const g2 = V.patchOutcome(s1[0], "interview");
const inv2 = V.inversePatch(s1[0], g2);
check("annuler l'issue garde la candidature", applyOne(applyOne(s1, "m", g2), "m", inv2), s1);
// Rechargement temps réel pendant la fenêtre d'annulation : autre instance, même id
check("inverse appliqué sur une liste rechargée",
  applyOne([{ ...s1[0], status: "interview" }], "m", inv2)[0].status, "applied");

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

// ── Filtres mémorisés (review focus) ────────────────────────────
check("filtre Candidaté d'une ancienne version => Actives",
  V.normalizeStoredFilters({ statusFilter: "applied", catFilter: "cos" }), { statusFilter: "active", catFilter: "cos" });
check("filtre valide conservé", V.normalizeStoredFilters({ statusFilter: "closed" }), { statusFilter: "closed" });
check("rien de mémorisé", V.normalizeStoredFilters(null), {});
// « À postuler » n'a aucun écrivain : un filtre mémorisé dessus montrait une liste vide.
check("filtre À postuler d'une ancienne version => Actives",
  V.normalizeStoredFilters({ statusFilter: "to_apply" }), { statusFilter: "active" });
// « Nouvelles » montrait exactement les mêmes offres que « Ouvertes ».
check("filtre Nouvelles d'une ancienne version => Actives",
  V.normalizeStoredFilters({ statusFilter: "new", scoreFilter: "hot" }), { statusFilter: "active", scoreFilter: "hot" });

// ── Âge d'une candidature ───────────────────────────────────────
check("envoyée aujourd'hui", V.applicationAgeLabel({ applied_at: "2026-09-24T07:00:00Z" }, NOW_MS), "envoyée aujourd'hui");
check("envoyée hier", V.applicationAgeLabel({ applied_at: "2026-09-23T07:00:00Z" }, NOW_MS), "envoyée hier");
check("envoyée il y a 5 j, d'un seul tenant", V.applicationAgeLabel({ applied_at: "2026-09-19T07:00:00Z" }, NOW_MS), "envoyée il\u00a0y\u00a0a\u00a05\u00a0j");
check("la relance prime",
  V.applicationAgeLabel({ applied_at: "2026-09-01T07:00:00Z", last_followup_at: "2026-09-22T07:00:00Z" }, NOW_MS),
  "relancée il\u00a0y\u00a0a\u00a02\u00a0j");
check("non datée : le jour où le radar a vu l'offre, à défaut rien d'inventé", [V.applicationAgeLabel({ seen_days_ago: 40 }, NOW_MS), V.applicationAgeLabel({}, NOW_MS)], ["repérée il\u00a0y\u00a0a\u00a040\u00a0j", "date d'envoi inconnue"]);
const evening = new Date(2026, 8, 23, 23, 30).getTime();
check("envoyée hier soir, il y a moins de 24 heures : « hier », pas « aujourd'hui »",
  V.applicationAgeLabel({ applied_at: new Date(evening).toISOString() }, evening + 9 * 3600000), "envoyée hier");
check("l'état d'une candidature tient en une ligne", [
  { status: "applied", applied_at: "2026-09-23T07:00:00Z" },
  { status: "rejected", applied_at: "2026-09-04T07:00:00Z", last_followup_at: "2026-09-22T07:00:00Z" },
  { status: "interview" },
].map((o) => V.applicationLine(o, NOW_MS)), [
  "Candidature envoyée hier",
  "Refus, candidature envoyée il\u00a0y\u00a0a\u00a020\u00a0j, relancée il\u00a0y\u00a0a\u00a02\u00a0j",
  "Entretien, candidature envoyée, date inconnue",
]);
check("partie sous une autre annonce, sans date d'envoi : l'âge de cette annonce la situe", [
  { status: "applied", seen_days_ago: 40 }, { status: "rejected", seen_days_ago: 1 }, { status: "applied" }, { status: "applied", seen_days_ago: 40, applied_at: "2026-09-23T07:00:00Z" },
].map((o) => V.applicationLine(o, NOW_MS, true)), [
  "Annonce repérée il\u00a0y\u00a0a\u00a040\u00a0j, date\u00a0d'envoi\u00a0inconnue", "Refus, annonce repérée hier, date\u00a0d'envoi\u00a0inconnue", "Candidature envoyée, date inconnue", "Candidature envoyée hier",
]);

// ── Répartition complète : aucune offre dans deux zones ─────────
const pool = [...apps, offer({ id: "d1" }), offer({ id: "o7", seen_days_ago: 9 }), offer({ id: "z", status: "archived" })];
const zoneOf = (o) => (V.inDecideWindow(o) ? "decide" : V.isApplication(o) ? "apps" : "rest");
check("répartition", pool.reduce((acc, o) => { acc[zoneOf(o)] = (acc[zoneOf(o)] || 0) + 1; return acc; }, {}),
  { apps: 7, decide: 2, rest: 2 });
check("à décider et candidature sont exclusifs",
  pool.filter((o) => V.inDecideWindow(o) && V.isApplication(o)).length, 0);

// ═══ Refonte du 2026-12-22 : ce que la liste et la fiche affichent ═══
const DAY = 86400000;
const EM_DASH = String.fromCharCode(0x2014);

// ── Textes d'une annonce, prêts à afficher ──────────────────────
check("une ligne, sans tiret de ponctuation ni point médian ; les traits d'union restent, « : » et « k€ » ne commencent jamais une ligne",
  [`Chef de projet ${EM_DASH} Paris`, "80 – 100 k€", "Data · IA | Lyon", " a , , b ", "Rôle : , suite", "Saint-Denis"].map(V.plain),
  ["Chef de projet, Paris", "80 à 100\u00a0k€", "Data, IA, Lyon", "a, b", "Rôle\u00a0: suite", "Saint-Denis"]);
check("sans emoji ni flèche ; « A / B » d'un seul tenant",
  ["\u{1F50D} Chef de projet \u{1F680}", "cadrage\u2192suivi", "IA / GenAI", "B2B/SaaS"].map(V.plain),
  ["Chef de projet", "cadrage, suivi", "IA\u00a0/\u00a0GenAI", "B2B/SaaS"]);
check("une note garde ses lignes", V.plainLines(`  Un ${EM_DASH} deux \r\n\n\n\nTrois  `), "Un, deux\n\nTrois");
check("poste et employeur, absents compris",
  [V.titleOf({ title: "chef de projet - data" }), V.titleOf({}), V.companyOf({ company: "Boîte · Paris" }), V.companyOf(null)],
  ["Chef de projet, data", "Poste sans intitulé", "Boîte, Paris", "Employeur inconnu"]);
check("un mot composé court ne se coupe pas à son trait d'union, un long peut ; dans le résumé aussi",
  [V.titleOf({ title: "Chef de projet multi-sites" }), V.titleOf({ title: "Poste franco-germano-suisse" }), V.pitchOf({ pitch: "Scale-up à Lyon" })],
  ["Chef de projet multi\u2060-\u2060sites", "Poste franco-germano-suisse", "Scale\u2060-\u2060up à Lyon"]);
check("raison d'un « Pas pour moi », à l'écran",
  [V.composeReason(["trop junior"], "trop loin"), "trop junior · boîte ou secteur", "texte libre", ""].map(V.reasonLine),
  ["trop junior : trop loin", "trop junior, boîte ou secteur", "texte libre", ""]);
check("âge en jours, inconnu compris", [0, 1, 4, null, undefined].map(V.dayWord), ["aujourd'hui", "hier", "il\u00a0y\u00a0a\u00a04\u00a0j", "", ""]);

// ── Pourquoi ce score ───────────────────────────────────────────
const rubric = offer({ score_total: 8.5, score_seniority: 2.5, score_sector: 3, score_impact: 3, score_bonus: 0, rubric_justif: [
  { axis: "Séniorité", text: `2.5/3 ${EM_DASH} JD: 5 ans minimum ; profil: 12 ans de pilotage` },
  { axis: "Secteur", text: "B2B_SaaS" }, { axis: "Impact", text: "3" }, { axis: "Calibrage", text: "" },
  { axis: "Note", text: "vérifier le lieu -> Paris" },
] });
check("une ligne par critère : points une seule fois, l'annonce et toi séparés",
  V.whyRows(rubric).map((r) => [r.axis, r.points, r.parts.map((x) => (x.label ? `${x.label} : ${x.text}` : x.text))]),
  [["Séniorité", "2,5 sur 3", ["Annonce : 5\u00a0ans minimum", "Toi : 12\u00a0ans de pilotage"]], ["Secteur", "3 sur 3", ["B2B SaaS"]],
   ["Impact", "3 sur 4", []], ["Note", null, ["Vérifier le lieu\u00a0: Paris"]]]);
check("sans points par critère : le texte seul ; sans rien : aucune ligne",
  [V.whyRows({ score_total: 7, rubric_justif: [{ axis: "Veto", text: "cabinet" }] }), V.whyRows({}), V.whyRows({ score_total: 7, score_seniority: 0, score_sector: 0, score_impact: 0 })],
  [[{ axis: "Veto", points: null, parts: [{ label: null, text: "Cabinet" }] }], [], []]);

const seniority = (text) => V.whyRows({ score_total: 7, score_seniority: 2, rubric_justif: [{ axis: "Séniorité", text }] })[0].parts.map((x) => (x.label ? `${x.label} : ${x.text}` : x.text));
check("séniorité : l'annonce qui ne chiffre rien le dit en clair, tes années s'énumèrent",
  ["Annonce : non chiffrée ; profil : 12 ans pilotage / 4 ans produit", "annonce : non chiffré, équipe de 12", "profil : 4 ans produit, 5+ ans produit demandés", "profil : 4 ans produit (ecart 1 an)", "profil : 4 ans, écart 2-5 ans", "profil : 4 ans produit (écart 2)"].map(seniority),
  [["Annonce : expérience non chiffrée", "Toi : 12\u00a0ans de pilotage, 4\u00a0ans de produit"], ["Annonce : expérience non chiffrée, équipe de 12"], ["Toi : 4\u00a0ans de produit, 5+ ans de produit demandés"], ["Toi : 4\u00a0ans de produit (écart d'un an)"], ["Toi : 4\u00a0ans, écart de 2-5\u00a0ans"], ["Toi : 4\u00a0ans de produit (écart de 2\u00a0ans)"]]);
check("le signe égal du radar se dit, un calcul garde le sien",
  ["exposition forte, Boréal = employeur prioritaire", "Nord = éditeur de paie = sans IA", "PM sans qualifier = 3-5 ans exigés", "plateau à 2 + 1.5 = 3.5 points"].map((t) => seniority(t)[0]),
  ["Exposition forte, Boréal\u00a0: employeur prioritaire", "Nord\u00a0: éditeur de paie, sans IA", "PM sans qualifier\u00a0: 3-5\u00a0ans exigés", "Plateau à 2 + 1,5 = 3,5 points"]);

// Le calibrage est une addition : une ligne par ajustement, ses points à part.
const calib = (text, over) => V.whyRows({ score_total: 8.5, score_seniority: 2.5, score_sector: 2.5, score_impact: 3, score_bonus: 0, rubric_justif: [{ axis: "Calibrage", text }], ...over })
  .filter((r) => !["Séniorité", "Secteur", "Impact"].includes(r.axis)).map((r) => [r.axis, r.points, r.parts.map((x) => (x.points ? `${x.text} ${x.points}` : x.text))]);
check("calibrage : une ligne par ajustement, points à part, accents rendus, ce qui ne change rien se tait",
  calib("boite tech desirable +1.5 ; salaire 40-45k plafonnant sous 50k -1.0 ; rôle de pilotage : aucune penalite"),
  [["Calibrage", "+0,5", ["Boîte tech désirable +1,5", "Salaire 40 à 45\u00a0k€ plafonnant sous 50\u00a0k€ \u22121"]]]);
check("calibrage : le calcul écrit par le radar et sa requête ne s'affichent pas, une seule raison ne répète pas ses points",
  [calib("Brut 7.0 (2.5+2.5+2.0) + boite tech désirable +1.5 = 8.5. source_query: chef de projet Lyon", { score_impact: 2 }),
   calib("brut 7.0 + 1.5 = 8.5 ; total 8.5", { score_impact: 2 })],
  [[["Calibrage", "+1,5", ["Boîte tech désirable"]]], [["Calibrage", "+1,5", []]]]);
check("calibrage : un point-virgule ou un nombre entre parenthèses n'est pas un ajustement",
  calib("boite tech desirable +1.5 (SaaS ; 200 personnes, +40 en un an) \u00b7 -1.0 secteur saturé"),
  [["Calibrage", "+0,5", ["Boîte tech désirable (SaaS\u00a0; 200 personnes, +40 en un an) +1,5", "Secteur saturé \u22121"]]]);
check("bonus gardé entier en base : le demi-point du texte n'ouvre pas une ligne de calibrage",
  calib("", { score_bonus: 1, score_total: 9.5, rubric_justif: [{ axis: "Bonus", text: "boite tech desirable +1.5" }] }), [["Bonus", "+1,5", ["Boîte tech désirable"]]]);

// ── Résumé : sans redire le poste ni l'employeur ────────────────
const pitch = (title, company, text) => V.pitchOf({ title, company, pitch: text });
check("l'entrée en matière qui redit le poste et l'employeur saute, abréviations comprises",
  [pitch("Chef de produit, Paiement", "Boréal", "Chef de produit Paiement chez Boréal AI : refonte du parcours, équipe de 8."),
   pitch("Product Manager, Data", "Boréal", "PM Data chez Boréal (éditeur B2B, 200 personnes). Produit central."),
   pitch("Product Manager", "Boréal", "Boréal, éditeur de logiciels à Lyon"),
   pitch("Program Manager", "Boréal", "Boréal : Program Manager (Infrastructure) : pilotage du portefeuille")],
  ["Refonte du parcours, équipe de 8.", "Éditeur B2B, 200 personnes. Produit central.", "Éditeur de logiciels à Lyon", "Infrastructure\u00a0: pilotage du portefeuille"]);
check("une entrée en matière qui apprend quelque chose reste, comme un résumé qui se viderait",
  [pitch("Chef de produit", "Boréal", "Chef de produit auprès du directeur technique : refonte du parcours"),
   pitch("Chef de produit", "Boréal", "Chef de produit chez Boréal, Lyon"), pitch("Chef de produit", "Boréal", ""), V.pitchOf(null)],
  ["Chef de produit auprès du directeur technique\u00a0: refonte du parcours", "Chef de produit chez Boréal, Lyon", "", ""]);

check("un tiret d'introduction devient deux-points, une virgule s'il y en a déjà", [
  pitch("Chef de produit", "Boréal", `Chef de produit chez Boréal ${EM_DASH} refonte du parcours, équipe de 8.`),
  pitch("Chef de produit", "Boréal", `Éditeur de logiciels à Lyon ${EM_DASH} refonte du parcours.`),
  pitch("Chef de produit", "Boréal", `Éditeur à Lyon ${EM_DASH} deux chantiers : paiement et data.`),
  pitch("Chef de produit", "Boréal", "Éditeur de 40 – 50 personnes à Lyon"),
], ["Refonte du parcours, équipe de 8.", "Éditeur de logiciels à Lyon\u00a0: refonte du parcours.", "Éditeur à Lyon, deux chantiers\u00a0: paiement et data.", "Éditeur de 40 à 50 personnes à Lyon"]);

// ── Les mots du radar ───────────────────────────────────────────
const reads = (text) => pitch("Acheteur", "Azimut", text).replace(/\u2060/g, "");
check("accents rendus quand le mot n'a qu'une lecture, casse gardée", [
  "Equipe de 12, donnees et metriques, tres peu de reunions", "Produit SaaS proprietaire, ecart limite sur les annees", "STRATEGIE et securite, critere 2",
].map(reads), ["Équipe de 12, données et métriques, très peu de reunions", "Produit SaaS propriétaire, écart limité sur les années", "STRATÉGIE et sécurité, critère 2"]);
check("mots anglais ou à deux lectures laissés tels quels",
  ["Credible media experience, integration and reference role", "Marche porteur, cote limite, mesure et execution"].map(reads),
  ["Credible media experience, integration and reference role", "Marche porteur, cote limite, mesure et execution"]);
check("« a » ne devient « à » que devant un infinitif ou « fort » : c'est aussi un verbe",
  ["Produit a fort enjeu, domaine a cadrer", "Deux sites. A forte composante data", "Note ramenée de 9 a 8, démarrage immediat", "L'employeur a deux sites et a construit son outil", "Site a Lyon"].map(reads),
  ["Produit à fort enjeu, domaine à cadrer", "Deux sites. À forte composante data", "Note ramenée de 9 à 8, démarrage immédiat", "L'employeur a deux sites et a construit son outil", "Site a Lyon"]);
check("décimales à la française, sauf un numéro de version", ["Plafond 6.9, soit -1.5", "Industrie 4.0 et GPT 4.5"].map(reads), ["Plafond 6,9, soit \u22121,5", "Industrie 4.0 et GPT 4.5"]);
check("les codes de la routine se taisent ou se disent", [
  "Éditeur à Lyon, rang A.", "Rang B, assistant interne", "Rang A Chef de projet à Lyon", "Potentiel rang B à confirmer", "Rang A/B selon la mission", "Mission rang B cible", "Rang A forte exposition", "Frang Ouest, rangement A",
].map(reads), ["Éditeur à Lyon.", "Assistant interne", "Chef de projet à Lyon", "Potentiel produit IA à confirmer", "Pilotage ou produit IA selon la mission", "Mission dans ta cible", "Pilotage forte exposition", "Frang Ouest, rangement A"]);
check("le radar parle au lecteur, sans son prénom ; un métier n'est pas un prénom", [
  "Pilotage : le métier de Paul, chez un éditeur", "Équipe réduite, profil Paul compatible", "Mission au-dessus de la séniorité Paul", "Paul a candidaté en mars", "Proche du métier de Paul. Le compteur Paul : 12 ans",
  "Profil Product, un métier de Consultant", "Profil Marketing, équipe de 3", "Le métier de Lyon Ouest", "Paul a construit cet outil",
].map(reads), [
  "Pilotage\u00a0: ton métier, chez un éditeur", "Équipe réduite, ton profil compatible", "Mission au-dessus de ta séniorité", "Tu as candidaté en mars", "Proche de ton métier. Ton compteur\u00a0: 12\u00a0ans",
  "Profil Product, un métier de Consultant", "Profil Marketing, équipe de 3", "Le métier de Lyon Ouest", "Paul a construit cet outil",
]);
check("une compétence ne gagne que ses accents", ["strategie data", "Python 3.11", "C++ -> Rust"].map(V.skillName), ["stratégie data", "Python 3.11", "C++ -> Rust"]);

// ── Rémunération, où qu'elle soit écrite ────────────────────────
const paid = (min, max, target, over) => offer({ intel: { salary_estimate: { min, max, target, currency: "EUR", basis: "inferred" } }, ...over });
const payOf = (compensation) => { const p = V.payOf({ compensation }); return p && [V.payRange(p), p.published]; };
const paysOf = (o) => { const p = V.payOf(o); return [V.payRange(p), V.payTarget(p), p.published, V.payBeyond(p), V.payValue(p)]; };
check("ce que l'annonce chiffre fait foi ; l'estimation n'ajoute que ce que tu peux viser, et dit si elle en sort",
  [paid(60, 80, 72), paid(60, 80, 72, { compensation: "62000-68000" }), paid(60, 80, 60, { compensation: "62-68 k€" }), paid(60, 80, 65, { compensation: "62-68 k€" }), paid(60, 80, 72, { compensation: "90-110 k$" })].map(paysOf),
  [["60 à 80\u00a0k€", "~72\u00a0k€", false, 0, 72], ["62 à 68\u00a0k€", "~72\u00a0k€", true, 1, 68], ["62 à 68\u00a0k€", "~60\u00a0k€", true, -1, 62], ["62 à 68\u00a0k€", "~65\u00a0k€", true, 0, 65], ["90 à 110\u00a0k$", null, true, 0, 100]]);
check("une estimation recopiée dans l'annonce, ou écrite comme telle, reste une estimation",
  [paid(60, 80, 72, { compensation: "60-80k€" }), paid(60, 80, 72, { compensation: "non publié, estimé 65-75 k€" }), paid(60, 80, 72, { compensation: "{abîmé" })].map(paysOf),
  Array(3).fill(["60 à 80\u00a0k€", "~72\u00a0k€", false, 0, 72]));
check("sans estimation, le texte de l'annonce, publié ou estimé",
  ["75-90 k€ + variable", "72000-88000", "65 000 à 80 000 € par an", "non communiqué, estimé 70 à 85 k€", '{"min":70,"max":80,"currency":"EUR","basis":"published"}', "120k$"].map(payOf),
  [["75 à 90\u00a0k€", true], ["72 à 88\u00a0k€", true], ["65 à 80\u00a0k€", true], ["70 à 85\u00a0k€", false], ["70 à 80\u00a0k€", true], ["120\u00a0k$", true]]);
check("rien de chiffré, texte abîmé, années d'expérience : pas de salaire inventé",
  ["package attractif", "{abîmé", "3 à 5 ans", "", null].map(payOf), [null, null, null, null, null]);
check("ce que l'annonce en dit sans chiffre ; « non communiqué » ne dit rien",
  ["package attractif", "Non communiqué", "NC", "75-90 k€"].map((compensation) => V.payWords({ compensation })), ["Package attractif", "", "", ""]);
check("bornes manquantes", [[80, null], [null, 90], [null, null]].map(([min, max]) => V.payRange({ min, max, currency: "EUR" })), ["dès 80\u00a0k€", "jusqu'à 90\u00a0k€", null]);
check("valeur à comparer : l'estimation, sinon le milieu", [V.payValue(V.payOf(paid(70, 90, 85))), V.payValue(V.payOf(paid(70, 85, null))), V.payValue(null)], [85, 78, null]);
check("fourchette cible du profil", ["90-120 k€", "90 à 120k€", "120-90 k€", "libre"].map(V.targetRange), [{ min: 90, max: 120 }, { min: 90, max: 120 }, null, null]);
check("dans la cible, dessous, autre devise", [["EUR", 95], ["EUR", 80], ["USD", 95]].map(([currency, target]) => V.payFits({ currency, target }, { min: 90, max: 120 })), [true, false, null]);

// ── Fourchettes comparées : trois offres au moins ───────────────
const rungs = [["a", 60, 80, 70], ["b", 70, 100, 85], ["c", 50, 70, 60], ["d", 70, 90, 80]].map(([id, min, max, target]) => paid(min, max, target, { id }));
check("le titre dit la place de l'offre ouverte", rungs.map((o) => V.payLadder(rungs, o).headline),
  ["3e salaire sur 4 offres comparées", "La mieux payée des 4 offres comparées", "La moins payée des 4 offres comparées", "2e salaire sur 4 offres comparées"]);
check("à égalité, pas de premier inventé", [
  V.payLadder([...rungs, paid(80, 90, 85, { id: "e" })], rungs[1]).headline,
  V.payLadder(["x", "y", "z"].map((id) => paid(60, 80, 70, { id })), paid(60, 80, 70, { id: "x" })).headline,
], ["Parmi les mieux payées des 5 offres comparées", "Payée comme les 2 autres offres"]);
const ladder = V.payLadder(rungs, rungs[0]);
check("de la mieux payée à la moins payée, graduations rondes autour des fourchettes",
  [ladder.rows.map((r) => r.id + (r.current ? "*" : "")), ladder.ticks], [["b", "d", "a*", "c"], [40, 60, 80, 100]]);
check("une estimation hors de la fourchette garde sa place sur l'échelle, sans doubler les offres mieux payées", [paid(60, 65, 82, { id: "f", compensation: "60-65 k€" })].map((o) => {
  const l = V.payLadder([rungs[0], rungs[2]], o); return [l.rows.map((r) => r.id), l.ticks.at(-1) >= 82];
}), [[["a", "f", "c"], true]]);
check("à valeur égale, la colonne « Pour toi » reste dans l'ordre", V.payLadder(rungs, paid(80, 85, 88, { id: "g", compensation: "80-85 k€" })).rows.map((r) => [r.id, r.target]), [["g", 88], ["b", 85], ["d", 80], ["a", 70], ["c", 60]]);
check("l'offre ouverte est comparée même hors de la liste", V.payLadder(rungs.slice(1), paid(95, 120, 110, { id: "hors" })).rows.map((r) => r.id), ["hors", "b", "d", "c"]);
const twins = V.payLadder([paid(60, 80, 70, { id: "t1", company: "Boréal" }), paid(70, 90, 80, { id: "t2", company: "BOREAL SAS" }), paid(50, 70, 60, { id: "t3", company: "Azimut" })],
  paid(60, 80, 70, { id: "t1", company: "Boréal" }), new Map([["boreal", "Boréal"]]));
check("deux offres du même employeur : même nom, et la ligne dit lequel des deux postes", twins.rows.map((r) => [r.id, r.company, r.twin]), [["t2", "Boréal", true], ["t1", "Boréal", true], ["t3", "Azimut", false]]);
check("moins de trois, ou pas de salaire sur l'offre ouverte : pas de comparaison",
  [V.payLadder(rungs.slice(0, 2), rungs[0]), V.payLadder(rungs, offer({ id: "nue" })), V.payLadder(rungs, null)], [null, null, null]);

// ── Délai avant de quitter la liste à trancher ──────────────────
check("jours restants", [0, 5, 6, 9, null].map((d) => V.leaveLabel(offer({ seen_days_ago: d }))), ["sort dans 7\u00a0j", "sort dans 2\u00a0j", "sort demain", "sort demain", null]);
check("une offre tranchée ou clôturée n'a plus de délai", [{ status: "applied" }, { status: "archived" }, { closed_at: "2026-09-20T10:00:00Z" }].map((o) => V.leaveLabel(offer({ seen_days_ago: 4, ...o }))), [null, null, null]);

// ── Même employeur, écrit autrement ─────────────────────────────
const sent = [
  offer({ id: "s1", company: "Boîte", status: "applied", applied_at: "2026-09-02T10:00:00Z" }), offer({ id: "s2", company: "BOITE SAS", status: "rejected", applied_at: "2026-09-12T10:00:00Z" }),
  offer({ id: "s3", company: "Boîte AI" }), offer({ id: "s4", company: "Boîte à outils", status: "applied" }), offer({ id: "s5", company: "", status: "applied" }),
  offer({ id: "s8", company: "Boîte (groupe Nord)", status: "applied", first_seen_date: "2026-09-08" }),
];
check("candidatures chez le même employeur, la dernière d'abord (sans date d'envoi, le jour du scan), sans l'offre ni une autre boîte",
  [V.sentToSame(sent, sent[2]), V.sentToSame(sent, sent[0]), V.sentToSame(sent, sent[3]), V.sentToSame(sent, offer({ id: "s6", company: "" })), V.sentToSame(sent, offer({ id: "s7", company: "SAS" }))]
    .map((list) => list.map((o) => o.id).join(" ")),
  ["s2 s8 s1", "s2 s8", "", "", ""]);
const again = [["r1", "2026-06-01", null], ["r2", "2026-05-01", "2026-05-02T10:00:00Z"], ["r3", "2026-07-01", null]].map(([id, first_seen_date, applied_at]) => offer({ id, title: "Chef de projet H/F", company: "Boîte", status: "applied", first_seen_date, applied_at }))
  .concat(["2026-03-01", "2026-04-01"].map((first_seen_date, i) => offer({ id: `q${i}`, title: "Acheteur", company: "Boîte SAS", status: "applied", first_seen_date })));
check("un poste republié ne compte qu'une fois : l'envoi daté, sinon le plus récent ; pas l'autre annonce de la candidature ouverte",
  [V.sentToSame(again, offer({ id: "neuve", title: "Juriste", company: "Boîte" })), V.sentToSame(again, again[0])].map((list) => list.map((o) => o.id).join(" ")), ["r2 q1", "q1"]);
const spelled = ["Boréal", "BOREAL", "Boréal", "boreallabs", "AZIMUT", "Azimut", "Nord Labs", ""].map((company) => ({ company }));
const names = V.companyNames(spelled);
check("un employeur s'écrit partout de la même façon : la plus fréquente, sinon la mieux écrite",
  spelled.map((o) => V.companyOf(o, names)), ["Boréal", "Boréal", "Boréal", "Boréal", "Azimut", "Azimut", "Nord Labs", "Employeur inconnu"]);

// ── Le même poste, déjà traité sous une autre annonce ───────────
const past = [
  offer({ id: "e1", title: "Chef de produit H/F", company: "Boréal SAS", status: "applied", applied_at: "2026-09-02T10:00:00Z" }),
  offer({ id: "e2", title: "Chef de produit", company: "Boréal", status: "archived", user_verdict: "down", user_verdict_at: "2026-09-10T10:00:00Z" }),
  offer({ id: "e3", title: "Chef de projet (F/H/X)", company: "Azimut", status: "archived", user_verdict: "down", user_verdict_at: "2026-09-10T10:00:00Z" }),
  offer({ id: "e4", title: "Acheteur", company: "Azimut", closed_at: "2026-09-11T10:00:00Z" }),
  offer({ id: "e5", title: "Juriste", company: "Azimut", status: "archived" }),
];
const roles = V.decidedRoles(past);
const twin = (title, company, over) => { const t = V.twinOf(roles, offer({ id: "neuve", title, company, ...over })); return t && [t.id, V.twinWord(t)]; };
check("même poste, casse et « H/F » à part : la candidature d'abord, puis l'avis, puis la clôture",
  [twin("Chef de Produit", "BOREAL"), twin("Chef de projet", "Azimut SAS"), twin("Acheteur H/F", "Azimut"), twin("Juriste", "Azimut"), twin("Chef de produit senior", "Boréal")],
  [["e1", "déjà postulé"], ["e3", "déjà écarté"], ["e4", null], null, null]);
check("une offre n'est pas son propre jumeau, et une offre déjà traitée n'en a pas",
  [V.twinOf(V.decidedRoles([past[3]]), past[3]), twin("Chef de produit", "Boréal", { status: "applied" })], [null, null]);

// ── Ce qu'est devenue une offre, et sa note ─────────────────────
const marked = "[2026-09-12] auto-archive vieillissement : non revue depuis 3 scans";
check("la ligne du radar quitte l'écran sans se perdre", [V.noteParts(`\n${marked}\nÀ relire`), V.noteParts("À relire"), V.noteParts(null)],
  [{ marks: marked, text: "À relire" }, { marks: "", text: "À relire" }, { marks: "", text: "" }]);
check("« écartée » seulement sur un avis ; le radar signe ce qu'il range", [
  { status: "archived", user_verdict: "down", user_verdict_reason: "trop junior", user_verdict_at: NOW, closed_at: "2026-09-25T00:00:00Z" },
  { status: "archived", user_notes: marked, closed_at: "2026-09-12T00:00:00Z" },
  { status: "archived", user_notes: "[2026-09-12] doublon archivé" },
  { status: "archived" }, { status: "new", closed_at: "2026-09-12T00:00:00Z" }, { status: "new" }, { status: "applied", closed_at: NOW },
].map((o) => { const f = V.fateOf(o); return f && [f.word, f.at, f.reason || f.cause]; }), [
  ["écartée", NOW, "trop junior"], ["retirée par le radar", "2026-09-12T00:00:00Z", "annonce plus vue"], ["retirée par le radar", null, "doublon"],
  ["archivée sans avis", null, ""], ["clôturée", "2026-09-12T00:00:00Z", ""], null, null,
]);

// ── Ce que montre chaque zone ───────────────────────────────────
const wall = [
  offer({ id: "d9", score_total: 9, title: "Chef de produit", is_remote: true, role_category: "produit" }),
  offer({ id: "d7", score_total: 7, company: "Hôtel Azur", role_category: "cos" }),
  offer({ id: "vieille", seen_days_ago: 12 }),
  offer({ id: "moyenne", score_total: 6, seen_days_ago: 0 }),
  offer({ id: "basse", score_total: 3, seen_days_ago: 2 }),
  offer({ id: "morte", closed_at: "2026-09-20T10:00:00Z" }),
  offer({ id: "ecartee", status: "archived", user_verdict_at: "2026-09-22T10:00:00Z" }),
  offer({ id: "envoyee", status: "applied", applied_at: "2026-09-20T10:00:00Z" }),
];
const see = (filters, more) => {
  const z = V.zones(wall, { filters, query: "", gapIds: null, windowDays: 7, nowMs: NOW_MS, ...more });
  return [z.decide, z.late, z.rest, z.archive, z.apps.dated].map((list) => list.map((o) => o.id).join(" "));
};
check("zones sans filtre : chaque offre une seule fois, les dernières décisions d'abord",
  see({}), ["d9 d7", "vieille", "moyenne basse", "ecartee morte", "envoyee"]);
check("avec un filtre, une seule liste, offres à trancher comprises ; accents et casse ignorés",
  [see({ catFilter: "cos" }).slice(0, 4), see({ remoteFilter: "remote" }).slice(0, 4), see({}, { query: "hotel" }).slice(0, 4)], [["", "", "d7", ""], ["", "", "d9", ""], ["", "", "d7", ""]]);
check("score sous 7, vues aujourd'hui", [see({ scoreFilter: "mid" }), see({ freshFilter: "24h" })].map((z) => z.slice(0, 3)), [["", "", "moyenne"], ["", "", "moyenne"]]);
check("statut Clôturées, puis Tous",
  [see({ statusFilter: "closed" }).slice(0, 4), see({ statusFilter: "all" }).slice(0, 4)],
  [["", "", "morte", "ecartee"], ["", "", "d9 ecartee vieille d7 moyenne basse", "morte"]]);
check("le tri n'est pas un filtre : les plus récentes d'abord, chaque offre à sa place", see({ sort: "recent" }).slice(0, 3), ["d9 d7", "vieille", "moyenne basse"]);
check("un écart de compétence montre ses offres, écartées comprises",
  see({ statusFilter: "closed" }, { gapIds: new Set(["d7", "ecartee"]) }).slice(0, 4), ["", "", "ecartee d7", ""]);
check("fenêtre élargie après une absence", see({}, { windowDays: 14 }).slice(0, 2), ["d9 vieille d7", ""]);
// Un filtre mémorisé ne doit pas éteindre une relance à faire.
const chase = [offer({ id: "due", status: "applied", applied_at: "2026-09-12T10:00:00Z" }), offer({ id: "loin", is_remote: true })];
const chased = V.zones(chase, { filters: { remoteFilter: "remote" }, windowDays: 7, nowMs: NOW_MS });
check("un filtre ne touche pas aux candidatures",
  [chased.filtered, chased.rest.map((o) => o.id), chased.apps.counts.due, chase.map(chased.match)], [true, ["loin"], 1, [true, true]]);
const sought = V.zones([offer({ id: "due", company: "Boréal", status: "applied", applied_at: "2026-09-12T10:00:00Z" }), offer({ id: "autre", company: "Azimut" })], { query: "boreal", windowDays: 7, nowMs: NOW_MS });
check("la recherche trouve aussi une candidature, sans toucher à son alerte",
  [sought.rest.length, sought.apps.counts.due, sought.apps.dated.map(sought.match), sought.match({ company: "Azimut" })], [0, 1, [true], false]);
const finds = (query) => V.zones([], { query, windowDays: 7, nowMs: NOW_MS }).match({ title: "Chef d'équipe produit", company: "Boréal", pitch: "Une équipe finance" });
check("recherche : la phrase partout, sinon tous les mots dans l'intitulé et l'employeur ; apostrophe courbe admise",
  ["Boréal produit", "équipe finance", "boréal finance", "  chef  d\u2019équipe "].map(finds), [true, true, false, true]);
check("compteurs de l'en-tête, sans les candidatures", V.headCounts(wall, 7), { decide: 2, doubles: 0, open: 5 });
// Un poste déjà traité sous une autre annonce n'est plus une décision à prendre.
const echoed = [
  offer({ id: "double", title: "Chef de projet", company: "Boréal", score_total: 9 }), offer({ id: "neuve", title: "Acheteur", company: "Azimut", score_total: 7 }),
  offer({ id: "vieux double", title: "Chef de projet H/F", company: "BOREAL", score_total: 9, seen_days_ago: 20 }), offer({ id: "vieille", title: "Juriste", company: "Azimut", score_total: 7, seen_days_ago: 30 }),
  offer({ id: "partie", title: "Chef de projet", company: "Boréal SAS", status: "applied" }),
];
const echo = V.zones(echoed, { filters: {}, windowDays: 7, nowMs: NOW_MS });
check("un doublon passe après les offres neuves et se compte à part",
  [echo.decide, echo.late].map((list) => list.map((o) => o.id)).concat(V.headCounts(echoed, 7)), [["neuve", "double"], ["vieille", "vieux double"], { decide: 1, doubles: 1, open: 4 }]);
// Seules les archivées les mieux notées sont chargées : les autres refus sont lus à part.
const far = [{ id: "loin", title: "Chef de projet H/F", company: "BOREAL", user_verdict: "down", user_verdict_at: "2026-09-02T10:00:00Z" }], alone = [echoed[0]];
check("le doublon d'un refus non chargé se reconnaît aussi, comme dans le Brief",
  [V.headCounts(alone, 7, V.decidedRoles(alone, far)), V.twinWord(V.twinOf(V.decidedRoles(alone, far), alone[0])), V.pilotCounts([...alone, { ...far[0], status: "archived" }], null, NOW_MS).doubles],
  [{ decide: 0, doubles: 1, open: 1 }, "déjà écarté", 1]);
const reopened = [...alone, offer({ id: "loin", title: "Chef de projet H/F", company: "BOREAL", score_total: 5 })];
check("chargée, l'offre dit elle-même si elle est encore refusée", V.decidedRoles(reopened, far).size, 0);
check("bande de score", [9, 7, 6.9, 5, 4.9].map(V.scoreBand), ["hot", "hot", "mid", "mid", "low"]);

// ═══ Audit du 2026-11-24 : écran honnête, suivi, dossier, bilan ═══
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
check("em : engagement, delivery, transformation ; jamais « Engineering manager »",
  [V.roleLabel("em"), V.roleFromTitle("Engagement Manager IA"), V.roleFromTitle("Engineering Manager")], ["Engagement et delivery", "em", null]);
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
  { status: "applied", role_category: null, title: "Consultant" },
  { status: "archived", role_category: "produit", title: "PM" },
  { status: "new", role_category: "pgm", title: "x", closed_at: NOW },
]);
check("répartition : effectifs par famille, Autre compris",
  dist.map((r) => `${r.id}:${r.count}`), ["produit:2", "rte:0", "pgm:1", "pjm:0", "cos:0", "em:0", "autre:1"]);
check("répartition : la somme des effectifs couvre toutes les offres vivantes",
  dist.reduce((a, r) => a + r.count, 0), 4);
check("répartition vide : aucune offre, et pas de « Autre »",
  V.roleDistribution([]).every((r) => r.count === 0 && r.id !== "autre"), true);

// ── Score : la ligne calibrage dit l'écart ──────────────────────
check("écart de calibrage", V.scoreParts({ score_total: 8.5, score_seniority: 2, score_sector: 3, score_impact: 2, score_bonus: 1 }).residual, 0.5);
check("somme juste => pas de ligne calibrage", V.scoreParts({ score_total: 8, score_seniority: 2, score_sector: 3, score_impact: 3, score_bonus: 0 }).residual, 0);
check("sans axes => détail absent", V.scoreParts({ score_total: 7 }).hasAxes, false);

// ── Salaire, compétences, liens ─────────────────────────────────
check("montant en euros ramené en k€", V.salaryK(120000), 120);
check("montant déjà en k€", V.salaryK(95), 95);
check("montant illisible", V.salaryK("abc"), null);
check("texte salaire complet", V.salaryText({ min: 110, max: 130, target: 120 }), "~120 k€ (fourchette 110-130 k€)");
check("texte salaire cible seule", V.salaryText({ target: 100 }), "~100 k€");
check("texte salaire décimal", V.salaryText({ min: 57.6, max: 72 }), "~65 k€ (fourchette 57,6-72 k€)");
check("compétences en trois états",
  (() => { const s = V.skillsSplit([{ name: "a", on_cv: true }, { name: "b", on_cv: false }, { name: "c", on_cv: null }, { name: "" }]);
    return [s.have.length, s.gap.length, s.unknown.length]; })(), [1, 1, 1]);
check("lien https accepté", V.safeUrl("https://example.com/job?id=1"), "https://example.com/job?id=1");
check("lien javascript refusé", V.safeUrl("javascript:alert(1)"), null);
check("lien ftp refusé", V.safeUrl("ftp://example.com/x"), null);
check("lien vide ou illisible refusé", [V.safeUrl(""), V.safeUrl("pas un lien")], [null, null]);

// ── Dernière visite : la zone couvre au moins depuis la visite ──
const back = V.visitOf(null, localIso(12), NOON);
check("la visite d'avant tient jusqu'à minuit : rouvrir l'onglet ne referme pas la fenêtre",
  [back.prev, V.visitOf(back, localIso(0, 11), NOON + 3600000).prev, V.visitOf(back, localIso(0, 11), NOON + DAY).prev, V.visitOf(null, "abîmé", NOON).prev],
  [localIso(12), localIso(12), localIso(0, 11), null]);
const device = (more) => (key) => ({ [V.LAST_VISIT_KEY]: localIso(0, 11), ...more })[key] ?? null;
check("la visite lue sur l'appareil : celle gardée ce jour, sinon la dernière",
  [V.storedVisit(device({ [V.VISIT_KEY]: JSON.stringify(back) }), NOON).prev, V.storedVisit(device({ [V.VISIT_KEY]: "{abîmé" }), NOON).prev, V.storedVisit(() => null, NOON).prev],
  [localIso(12), localIso(0, 11), null]);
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
{
  // Envoyée un soir à 21 h 30, relue le matin à 8 h : les jours du calendrier, comme la ligne qui les écrit.
  const sent = app({ applied_at: new Date(2026, 10, 5, 21, 30).toISOString() }), morning = (days) => new Date(2026, 10, 5 + days, 8).getTime();
  check("candidature du soir, lue le matin : relancée à J+7, plus à J+22, sans nouvelle à J+31",
    [6, 7, 22].map((d) => V.followupDue(sent, morning(d))).concat([30, 31].map((d) => V.isStaleApplication(sent, morning(d)))), [false, true, false, false, true]);
}
check("sans rôle du radar, l'intitulé range l'offre ; muet, elle reste en Autre",
  ["Chief of Staff", "Program Manager", "Senior Product Manager", "Consultant"].map((title) => V.familyKey({ role_category: null, title })), ["cos", "pgm", "produit", "autre"]);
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
check("le premier du mois s'écrit « 1er », pas le 11, le 21 ni le 31",
  [V.scanDayLabel("2027-01-01"), V.scanLongLabel("2027-01-01"), V.visitLabel(new Date(2027, 0, 1, 12).toISOString()),
   ...["11", "21", "31"].map((d) => V.scanLongLabel(`2027-01-${d}`))],
  ["ven. 1er", "vendredi 1er janvier", "vendredi 1er janvier", "lundi 11 janvier", "jeudi 21 janvier", "dimanche 31 janvier"]);
check("un jour proche se dit en un mot, un jour lointain garde sa date",
  ["2026-11-24", "2026-11-25", "2026-11-23", "2026-11-27", "2026-11-18", "2026-11-17", null].map((d) => V.relativeScanDay(d, at("2026-11-24T20:00:00Z"))),
  ["aujourd'hui", "demain", "hier", "vendredi", "mercredi", "mardi 17 novembre", null]);
check("à minuit et demi, le scan du matin est déjà celui d'hier", V.relativeScanDay("2026-11-24", new Date(2026, 10, 25, 0, 30).getTime()), "hier");
check("dernière visite, en jours locaux", [1, 4, 9].map((d) => V.visitLabel(new Date(2026, 10, 24 - d, 23, 30).toISOString(), new Date(2026, 10, 24, 0, 30).getTime())),
  ["hier", "vendredi", "dimanche 15 novembre"]);

check("mots collés par des « + » : ils peuvent passer à la ligne", V.plain("Ingénierie+Produit+Clients, C++ et A+B"), "Ingénierie + Produit + Clients, C++ et A+B");
check("deux tirets de suite valent un tiret", V.plain("Chef de produit -- Pilotage | Paris"), "Chef de produit, Pilotage, Paris");
check("un nombre ne quitte pas ce qu'il compte", V.plain("12 ans de pilotage, 3 mois à 50 k€, 2 personnes"), "12\u00a0ans de pilotage, 3\u00a0mois à 50\u00a0k€, 2 personnes");

// ── Dossier « Préparer avec Claude » ────────────────────────────
const prepOffer = offer({
  id: "p1", title: "Lead Product Manager IA", company: "Acme AI", role_category: "B", company_stage: "scale-up-tech",
  score_total: 8.5, score_seniority: 2, score_sector: 3, score_impact: 2, score_bonus: 1, is_remote: true,
  url: "https://example.com/p1", compensation: "100-120k€", pitch: "Construire une plateforme d'agents.",
  first_seen_date: "2026-11-20", user_notes: "Contact via un ancien collègue",
  rubric_justif: [{ axis: "Séniorité", text: "4 ans de produit pour 6 demandés" }, { axis: "Impact", text: "Produit central" }],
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
check("dossier : score et détail", [has("8,5 (base 10, bonus compris)"), has("séniorité 2,0/3"), has("calibrage +0,5"), has("- Séniorité : 4 ans de produit pour 6 demandés")], [true, true, true, true]);
check("dossier : compétences tenues, manquantes, non comparées",
  [has("Que je tiens déjà : Discovery"), has("Qui me manquent : MLOps"), has("non comparées à mon profil : SQL")], [true, true, true]);
const salaryLine = (compensation, target) => V.prepDossier({ ...prepOffer, compensation, intel: { salary_estimate: { ...prepOffer.intel.salary_estimate, min: null, max: null, target } } }, prepCtx).split("## Salaire\n- ")[1].split("\n")[0];
check("dossier : salaire estimé", has("~110 k€ (fourchette 100-120 k€), estimé par le radar"), true);
check("dossier : la fourchette de l'annonce prime, l'écart avec l'estimation est dit",
  [salaryLine("70-80k€", 84), salaryLine("70-80k€", 60), salaryLine("70-80k€", 75)],
  ["~84 k€ (fourchette 70-80 k€), d'après la fourchette publiée, que l'estimation dépasse",
   "~60 k€ (fourchette 70-80 k€), d'après la fourchette publiée, au-dessus de l'estimation",
   "~75 k€ (fourchette 70-80 k€), d'après la fourchette publiée"]);
check("dossier : autres postes chez le même employeur (casse et espaces ignorés)",
  [has("Staff PM Agents (score 7,5, à trancher)"), has("PM Data (score 6,0, écartée)"), has("Autre poste")], [true, true, false]);
check("dossier : objections voisines, même employeur d'abord, sans doublon",
  [has("« pas crédible : trop technique » (à propos de PM Data chez acme ai)"), has("« trop junior »"), has("boîte ou secteur"),
   dossier.split("pas crédible : trop technique").length - 1], [true, true, false, 1]);
check("dossier : notes et consignes", [has("Contact via un ancien collègue"), has("Adapter mon CV"), has("message d'approche"), has("Préparer l'entretien")], [true, true, true, true]);
// Le dossier dit d'une offre ce qu'en dit sa fiche : ni marque du radar, ni « écartée » sans avis de ta part.
const told = V.prepDossier({ ...prepOffer, user_notes: "auto-archive vieillissement (13 scans)\nRappeler lundi" }, { nowMs: NOW_MS, offers: [
  offer({ id: "t1", title: "Poste retiré", company: "Acme AI", status: "archived", user_notes: "auto-archive vieillissement (13 scans)" }),
  offer({ id: "t2", title: "Poste fermé", company: "Acme AI", closed_at: NOW }),
  offer({ id: "t3", title: "Poste envoyé", company: "Acme AI", status: "applied", user_verdict: "down", user_verdict_reason: "trop loin" }),
] });
check("dossier : ta note sans la marque du radar", [told.includes("auto-archive"), told.includes("## Mes notes sur cette offre\nRappeler lundi\n")], [false, true]);
check("dossier : une note du radar seule n'ouvre pas de section", V.prepDossier({ ...prepOffer, user_notes: "auto-archive vieillissement" }, {}).includes("## Mes notes"), false);
check("dossier : les états, avec les mots de l'écran",
  ["Poste retiré (score 8,0, retirée par le radar)", "Poste fermé (score 8,0, clôturée)", "Poste envoyé (score 8,0, candidature envoyée)"].filter((s) => !told.includes(s)), []);
check("dossier : une candidature n'est pas une objection, même si sa ligne porte encore un refus", told.includes("trop loin"), false);
// Lu à part, un refus ne vaut que si l'offre n'est pas chargée : chargée, son avis a pu être retiré.
const taken = V.prepDossier(prepOffer, { nowMs: NOW_MS, offers: [offer({ id: "v1", role_category: "produit" })], verdicts: prepCtx.verdicts });
check("dossier : un refus retiré n'est plus cité, un refus non chargé l'est", [taken.includes("trop junior"), taken.includes("trop technique")], [false, true]);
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
  row({ id: "rb1", rubric_justif: { s: "CoS_CTO=3", sc: "B2B_SaaS=2", i: "BU=3", b: "+1.5_Boréal", cap: "6.9", note: "ok" } }),
  row({ id: "rb2", rubric_justif: { seniority: "2/3", calibrage: ["boite tech +1.5", "plafond 6.9"], plafond: false, penalties: ["-1.0 infra"] } }),
  row({ id: "rb3", rubric_justif: { veto: "cabinet de recrutement" } }),
  row({ id: "rb4", rubric_justif: { rationale: "éditeur de paie, plafond sans IA" } }),
  row({ id: "rb5", rubric_justif: { bonus: 0, impact_score: 2, sector_score: 1, seniority_score: 2, rang: "A", status_reason: "secteur loin du profil", total: 5 } }),
];
const ARCH = [row({ id: "arc", status: "archived", score_total: "9.0" })];
const SCANS = [
  { scan_date: "2026-11-20", raw_count: 89, processed_count: 31, hot_leads_count: 9, quota_remaining: null, fetch_quota: 74 },
  { scan_date: "2026-11-23", raw_count: 90, processed_count: 26, hot_leads_count: 0, quota_remaining: 68, fetch_quota: null },
  { scan_date: "2026-11-18", raw_count: null, processed_count: 9, hot_leads_count: 1, quota_remaining: "n/a", fetch_quota: null },
];
const VERDICTS = [{ id: "arc", title: "Poste", company: "Boîte", role_category: "produit", user_verdict_reason: "trop junior", user_verdict_at: "2026-11-02T10:00:00Z", extra: "ignoré" }];
const FAR = row({ id: "loin", status: "archived", score_total: "6.0" });
let fields = [{ key: "identity", value: "x" }, { key: "job_pref_rules", value: "Ancien texte" }];
let queries = [];
let mode = "ok";
let slowGap = null;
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
    if (table === "market_skill_gap") { await slowGap; return []; }
    if (table === "user_profile") return fields;
    if (table === "jobs" && qs.includes("id=in.(loin)")) return [FAR];
    if (table === "jobs" || table === "usage_events") return qs.includes("offset=0") ? [{ id: "c1", ts: "2026-11-01T10:00:00Z", job: "c1" }] : [];
    return [];
  },
  write: async (method, path, [row]) => { fields = fields.filter((r) => r.key !== row.key).concat(row); return [row]; },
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
  ["Séniorité=CoS_CTO=3", "Secteur=B2B_SaaS=2", "Impact=BU=3", "Bonus=+1.5_Boréal", "Plafond=plafonné à 6,9", "Note=ok"]);
check("rubric : listes jointes, plafond « false » ignoré",
  byId.rb2.rubric_justif.map((r) => `${r.axis}=${r.text}`),
  ["Séniorité=2/3", "Calibrage=boite tech +1.5 · plafond 6.9", "Pénalités=-1.0 infra"]);
check("la raison écrite sous status_reason arrive à la fiche", byId.rb5.rubric_justif.filter((r) => /[a-z]/.test(r.text)), [{ axis: "Note", text: "secteur loin du profil" }]);
check("rubric réduite à une phrase", byId.rb4.rubric_justif, [{ axis: "Raison", text: "éditeur de paie, plafond sans IA" }]);
check("rubric réduite à un veto", byId.rb3.rubric_justif, [{ axis: "Veto", text: "cabinet de recrutement" }]);
check("dernier scan réel, compteurs sans repli (un zéro reste zéro)",
  J.scan.last, { date: "2026-11-23", raw: 90, retained: 26, hot: 0, quota: 68 });
check("derniers scans du plus ancien au plus récent, compteur absent = null, quota à la racine ou sous fetch",
  J.scan.recent.map((s) => `${s.date}:${s.raw}:${s.quota}`), ["2026-11-18:null:null", "2026-11-20:89:74", "2026-11-23:90:68"]);
check("le quota est demandé aux deux places où la routine l'écrit",
  ["quota_remaining:tendances->quota_remaining", "fetch_quota:tendances->fetch->quota_remaining"].filter((x) => !queries.some((q) => q.startsWith("job_scans?") && q.includes(x))), []);
check("derniers refus chargés, pour le dossier et les doublons", J.verdicts, [{ id: "arc", title: "Poste", company: "Boîte", role_category: "produit", user_verdict: "down", user_verdict_reason: "trop junior", user_verdict_at: "2026-11-02T10:00:00Z" }]);
check("plus de copie _raw en mémoire", "_raw" in J, false);

// Une offre tranchée pendant que l'onglet se relit : les offres étaient déjà lues.
{
  let go;
  slowGap = new Promise((resolve) => { go = resolve; });
  DL.invalidateCache("market_skill_gap");
  const reading = DL.loadPanel("jobs");
  await new Promise((resolve) => setTimeout(resolve, 0));
  LIVE[1] = { ...LIVE[1], status: "archived" }; DL.invalidateCache("jobs_");   // le geste est écrit
  go(); await reading; slowGap = null;
  check("un geste écrit pendant une relecture ne se perd pas", globalThis.window.JOBS_DATA.offers.find((o) => o.id === "snz").status, "archived");
  LIVE[1].status = "snoozed";
}
// Le profil : un seul endroit pour l'écrire, relu à chaque passage dans Jobs.
{
  const rules = () => globalThis.window.PROFILE_DATA._values.job_pref_rules;
  await DL.saveProfileField("job_pref_rules", "Nouveau texte");
  const shown = [rules(), globalThis.window.PROFILE_DATA._raw.map((r) => r.key)];
  await DL.loadProfile();
  check("règles enregistrées : à l'écran aussitôt, à leur place, et la lecture d'avant est oubliée", [shown, rules()], [["Nouveau texte", ["identity", "job_pref_rules"]], "Nouveau texte"]);
  const before = DL.editionOf("jobs");
  fields = [{ key: "job_pref_rules", value: "Changé ailleurs" }];
  await DL.loadPanel("jobs");
  check("règles changées sur un autre appareil : relues au passage suivant, l'onglet est redessiné", [rules(), DL.editionOf("jobs") > before], ["Changé ailleurs", true]);
}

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

// Une archivée lue à la demande reste, avec les gestes faits dessus, jusqu'à ce que la lecture la porte.
{
  const found = () => { const o = globalThis.window.JOBS_DATA.offers.filter((x) => x.id === "loin"); return [o.length, (o[0] || {}).status]; };
  await Promise.all([DL.fetchJobsByIds(["loin"]), DL.fetchJobsByIds(["loin"])]);   // touchée deux fois
  globalThis.window.JOBS_DATA.offers = V.applyPatchList(globalThis.window.JOBS_DATA.offers, [{ id: "loin", patch: { status: "applied" } }]);
  await DL.loadPanel("jobs");
  const kept = found();
  LIVE.push({ ...FAR, status: "interview" }); DL.invalidateCache("jobs_"); await DL.loadPanel("jobs");
  check("offre lue à la demande : gardée à la relecture, puis lue avec les autres", [kept, found()], [[1, "applied"], [1, "interview"]]);
  LIVE.pop();
}
{
  // Un « Pas pour moi » mal noté tombe hors des archivées chargées : il reste dans l'archive.
  VERDICTS.push(row({ id: "bas", status: "archived", score_total: "5.1", user_verdict: "down", user_verdict_at: "2026-11-22T10:00:00Z" })); DL.invalidateCache("jobs_");
  await DL.loadPanel("jobs");
  const ids = globalThis.window.JOBS_DATA.offers.map((o) => o.id);
  check("archive : les derniers « Pas pour moi » y sont, une seule fois, quelle que soit leur note", ["bas", "arc"].map((id) => ids.filter((x) => x === id).length), [1, 1]);
  VERDICTS.pop();
}

DL.invalidateCache(); queries = [];
const camp = await DL.T2.jobs_campaign();
check("bilan : offres et ouvertures paginées, ordre stable",
  [queries.some((q) => q.startsWith("jobs?select=id,title,role_category,first_seen_date,score_total,status,applied_at&order=first_seen_date.asc,id.asc&limit=1000&offset=0")),
   queries.some((q) => q.startsWith("usage_events?event_type=eq.jobs_action&payload->>action=eq.open")),
   camp.rows.length, camp.opens.length], [true, true, 1, 1]);

if (failures) { console.log(`\n${failures} échec(s)`); process.exit(1); }
console.log("\ntous les tests passent");
