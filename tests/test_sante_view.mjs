// Tests du module de présentation Santé (JS pur, sans DOM).
// Run: node tests/test_sante_view.mjs
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { readFileSync } from "node:fs";

const here = dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
const V = require(join(here, "..", "cockpit", "lib", "sante-view.js"));

let failures = 0;
function check(name, got, expected) {
  const ok = JSON.stringify(got) === JSON.stringify(expected);
  if (!ok) { failures++; console.log(`FAIL ${name}\n  expected: ${JSON.stringify(expected)}\n  got:      ${JSON.stringify(got)}`); }
  else console.log(`ok   ${name}`);
}

const NOW = Date.parse("2026-08-20T09:00:00Z");
const iso = (daysAgo) => new Date(NOW - daysAgo * 86400000).toISOString();

// ── renderOf : les six rendus ────────────────────────────────
// `ok` en base recouvre trois réalités très différentes. Les confondre à
// l'écran, c'est afficher un vert qui ment.
check("mesure fraiche => ok",
  V.renderOf({ status: "ok", data_last_seen: iso(0.1), max_age_hours: 30 }), "ok");
check("mesuree mais jamais sanctionnee => au repos",
  V.renderOf({ status: "ok", data_last_seen: iso(37), max_age_hours: null }), "resting");
check("aucune donnee vue => fraicheur inconnue",
  V.renderOf({ status: "ok", data_last_seen: null, max_age_hours: null }), "unknown_freshness");
check("sonde declaree mais table vide => fraicheur inconnue aussi",
  V.renderOf({ status: "ok", data_last_seen: null, max_age_hours: 30 }), "unknown_freshness");
check("run en echec => failing",
  V.renderOf({ status: "failing", data_last_seen: iso(118) }), "failing");
check("run vert, donnee figee => stale",
  V.renderOf({ status: "stale", data_last_seen: iso(37), max_age_hours: 30 }), "stale");
check("statut inconnu => unknown",
  V.renderOf({ status: "unknown" }), "unknown");
check("ligne vide ne casse pas", V.renderOf(null), "unknown");

check("libelle au repos", V.RENDER_LABELS.resting, "au repos");
check("libelle fraicheur inconnue", V.RENDER_LABELS.unknown_freshness, "fraîcheur inconnue");

// ── fmtAge : jours au-dela de 48 h, heures en deca ───────────
check("age en jours", V.fmtAge({ data_last_seen: iso(37) }, NOW), "37 j");
check("age en heures sous 2 jours", V.fmtAge({ data_last_seen: iso(0.25) }, NOW), "6 h");
check("jamais zero heure", V.fmtAge({ data_last_seen: iso(0.001) }, NOW), "1 h");
check("repli sur le dernier run reussi",
  V.fmtAge({ data_last_seen: null, last_success_at: iso(3) }, NOW), "3 j");
check("aucune date => null", V.fmtAge({ data_last_seen: null, last_success_at: null }, NOW), null);

// ── panelLabels : l'homonymie Gaming ─────────────────────────
// `gaming` (Personnel) et `gaming_news` (Veille) s'appellent tous deux
// « Gaming ». Une phrase d'effet qui dit « Gaming » sans préciser désigne
// deux onglets à la fois.
const NAV = [
  { group: "Aujourd'hui", items: [{ id: "brief", label: "Brief du jour" }] },
  { group: "Veille", items: [{ id: "gaming_news", label: "Gaming" }, { id: "sport", label: "Sport" }] },
  { group: "Apprentissage", items: [{ id: "recos", label: "Recommandations" }, { id: "challenges", label: "Challenges" }] },
  { group: "Personnel", items: [{ id: "gaming", label: "Gaming" }, { id: "perf", label: "Forme" }] },
];
check("libelle simple", V.panelLabels(["perf"], NAV), ["Forme"]);
check("homonymes prefixes du groupe",
  V.panelLabels(["gaming", "gaming_news"], NAV), ["Gaming (Personnel)", "Gaming (Veille)"]);
check("id inconnu ignore", V.panelLabels(["nexistepas", "sport"], NAV), ["Sport"]);
check("aucun panel => liste vide", V.panelLabels([], NAV), []);

// ── joinFr ───────────────────────────────────────────────────
check("un seul", V.joinFr(["A"]), "A");
check("deux", V.joinFr(["A", "B"]), "A et B");
check("trois", V.joinFr(["A", "B", "C"]), "A, B et C");
check("vide", V.joinFr([]), "");

// ── effectSentence : UN gabarit, appele des deux cotes ───────
// Il en existait deux copies (module + JSX). Le jour ou l'une bouge, l'autre
// derive en silence.
check("un onglet => verbe au singulier",
  V.effectSentence(["Forme"]), "Forme affiche encore des données figées.");
check("plusieurs onglets => verbe au pluriel",
  V.effectSentence(["Recommandations", "Challenges"]),
  "Recommandations et Challenges affichent encore des données figées.");
check("aucun libelle => aucune phrase", V.effectSentence([]), null);

// ── sectionSummary vs rowSummary : jamais la meme phrase deux fois ─
// Une section a UNE seule brique degradee - le cas le plus courant - voyait la
// phrase de section et celle de la ligne s'afficher octet pour octet
// identiques, a deux lignes d'ecart. Principe 5 : une seule surface par verite.
const APPR = [
  { pipeline_id: "weekly_analysis", domain: "apprentissage", status: "failing",
    panels: ["recos", "challenges"], data_last_seen: iso(118) },
];
check("une seule brique degradee => la section se tait",
  V.sectionSummary(APPR, NAV), null);
check("... et c'est la ligne qui parle",
  V.rowSummary(APPR[0], NAV, 1),
  "Recommandations et Challenges affichent encore des données figées.");

const DEUX_BAD = [
  { status: "failing", panels: ["perf"] },
  { status: "stale", panels: ["sport"] },
];
check("deux briques degradees => la section agrege",
  V.sectionSummary(DEUX_BAD, NAV),
  "Forme et Sport affichent encore des données figées.");
check("... et les lignes se taisent", V.rowSummary(DEUX_BAD[0], NAV, 2), null);

check("section saine => aucune phrase",
  V.sectionSummary([{ status: "ok", data_last_seen: iso(0.1), max_age_hours: 30, panels: ["brief"] }], NAV),
  null);
check("ligne saine => aucune phrase",
  V.rowSummary({ status: "ok", data_last_seen: iso(0.1), max_age_hours: 30, panels: ["brief"] }, NAV, 0),
  null);
check("sans panels, l'impact declare prend le relais (ligne)",
  V.rowSummary({ status: "failing", panels: [], impact: "Les sauvegardes sont arrêtées." }, NAV, 1),
  "Les sauvegardes sont arrêtées.");
check("sans panels, l'impact declare prend le relais (section)",
  V.sectionSummary([
    { status: "failing", panels: [], impact: "Les sauvegardes sont arrêtées." },
    { status: "stale", panels: [], impact: "Le contrôle a gelé." },
  ], NAV),
  "Les sauvegardes sont arrêtées. Le contrôle a gelé.");
check("les onglets ne sont jamais cites deux fois",
  V.sectionSummary([{ status: "failing", panels: ["perf"] }, { status: "stale", panels: ["perf"] }], NAV),
  "Forme affiche encore des données figées.");

// ── groupByDomain : ordre fixe, orphelins visibles ───────────
const ROWS = [
  { pipeline_id: "backup_supabase", domain: "socle", status: "ok", data_last_seen: null, panels: [] },
  { pipeline_id: "weekly_analysis", domain: "apprentissage", status: "failing", panels: ["recos"], data_last_seen: iso(118) },
  { pipeline_id: "daily_digest", domain: "veille_ia", status: "ok", data_last_seen: iso(0.1), max_age_hours: 30, panels: ["brief"] },
  { pipeline_id: "orphelin", domain: "nimporte_quoi", status: "ok", data_last_seen: iso(1), max_age_hours: 30, panels: [] },
];
const sections = V.groupByDomain(ROWS);
check("ordre fixe du vocabulaire, orphelins en fin",
  sections.map(s => s.key), ["veille_ia", "apprentissage", "socle", "__unclassified"]);
check("une section vide n'apparait pas",
  sections.some(s => s.key === "perso"), false);
check("libelle de section", sections[1].label, "Apprentissage");
check("compteur de degrades", sections[1].degraded, 1);
check("une brique orpheline reste visible",
  sections[3].rows.map(r => r.pipeline_id), ["orphelin"]);
check("les 7 domaines sont declares", V.DOMAINS.map(d => d.key),
  ["veille_ia", "apprentissage", "veille_satellite", "mediatheque", "perso", "business", "socle"]);
check("compteur de briques au repos", sections.map(s => s.resting), [0, 0, 0, 0]);
check("compteur de briques non mesurees", sections.map(s => s.unmeasured), [0, 0, 1, 0]);

// ── sectionStateLabel : un vert non mesure est un mensonge poli ──
// Le Socle n'a AUCUNE sonde de fraicheur sur ses deux briques : sans ce
// comptage il annoncerait « tout va bien » tous les jours, replie par defaut.
check("section dont tout est mesure et frais", V.sectionStateLabel(sections[0]), "tout va bien");
check("section degradee", V.sectionStateLabel(sections[1]), "1 dégradé");
check("section non mesuree ne dit JAMAIS tout va bien",
  V.sectionStateLabel(sections[2]), "1 brique · 1 non mesurée");
check("deux briques non mesurees (le Socle reel)",
  V.sectionStateLabel({ rows: [1, 2], degraded: 0, resting: 0, unmeasured: 2 }),
  "2 briques · 2 non mesurées");
check("repos et non mesure cohabitent",
  V.sectionStateLabel({ rows: [1, 2, 3, 4, 5, 6], degraded: 0, resting: 4, unmeasured: 1 }),
  "6 briques · 4 au repos · 1 non mesurée");
check("le degrade prime sur tout le reste",
  V.sectionStateLabel({ rows: [1, 2, 3], degraded: 2, resting: 1, unmeasured: 0 }),
  "2 dégradés");

// ── globalVerdict : et la surveillance du surveillant ────────
const FRESH_CHECK = ROWS.map(r => ({ ...r, checked_at: new Date(NOW - 3600000).toISOString() }));
const v = V.globalVerdict(FRESH_CHECK, NOW);
check("total", v.total, 4);
check("pannes", v.failing, 1);
check("figes", v.stale, 0);
check("degrades", v.degraded, 1);
check("le controle est recent", v.checkStale, false);
check("pas vide", v.empty, false);
// « N briques surveillees » attribuait un vert aux briques que personne ne
// mesure. Le verdict doit pouvoir dire « 3 mesurees sur 4 ».
check("briques non mesurees comptees a part", v.unmeasured, 1);
check("briques reellement mesurees", v.measured, 3);
check("mesurees + non mesurees = total", v.measured + v.unmeasured, v.total);
const ALL_MEASURED = V.globalVerdict(
  [{ status: "ok", data_last_seen: iso(0.1), max_age_hours: 30, checked_at: iso(0.04) }], NOW);
check("tout mesure => aucun angle mort", ALL_MEASURED.unmeasured, 0);
check("une brique au repos reste mesuree",
  V.globalVerdict([{ status: "ok", data_last_seen: iso(37), max_age_hours: null }], NOW).measured, 1);
check("une brique en panne compte comme mesuree (elle est visible)",
  V.globalVerdict([{ status: "failing", data_last_seen: null }], NOW).unmeasured, 0);

const OLD_CHECK = ROWS.map(r => ({ ...r, checked_at: new Date(NOW - 72 * 3600000).toISOString() }));
check("controle vieux de 72 h => alerte", V.globalVerdict(OLD_CHECK, NOW).checkStale, true);
check("seuil de garde a 48 h", V.CHECK_STALE_MS, 48 * 3600 * 1000);

const EMPTY = V.globalVerdict([], NOW);
check("table vide => empty, jamais 'tout va bien'", EMPTY.empty, true);
check("table vide => aucune fausse alerte de garde", EMPTY.checkStale, false);

// ── degraded et paused (2026-11-24) ──────────────────────────
// daily_digest etait « failing » depuis septembre alors que ses articles
// etaient du jour ; Strava, en pause depuis aout, avait disparu de l'ecran.
const RED_RUN = { pipeline_id: "daily_digest", domain: "veille_ia", status: "degraded",
  panels: ["brief"], data_last_seen: iso(0.7), max_age_hours: 30,
  last_error: "Dernier run : failure. Données à jour malgré tout", remediation: "Ouvrir le dernier run." };
const PAUSED = { pipeline_id: "strava_sync", domain: "perso", status: "paused",
  panels: ["perf"], data_last_seen: iso(147), max_age_hours: null,
  last_error: "En pause depuis le 25 août 2026 : raison.", remediation: "Souscrire." };
check("run rouge a donnees fraiches => rendu degraded", V.renderOf(RED_RUN), "degraded");
check("pause declaree => rendu paused", V.renderOf(PAUSED), "paused");
check("libelles", [V.RENDER_LABELS.degraded, V.RENDER_LABELS.paused], ["run en échec", "en pause"]);
check("ni l'un ni l'autre n'est une alarme", [V.isDegraded(RED_RUN), V.isDegraded(PAUSED)], [false, false]);
check("predicats dedies", [V.isRedRun(RED_RUN), V.isPaused(PAUSED), V.isRedRun(PAUSED)], [true, true, false]);

check("detail : une brique saine n'affiche rien",
  V.rowDetail({ status: "ok", data_last_seen: iso(0.1), max_age_hours: 30 }), null);
check("detail : un run rouge garde sa cause et son geste",
  V.rowDetail(RED_RUN), { cause: RED_RUN.last_error, fix: "Ouvrir le dernier run.", fixLabel: null });
check("detail : une pause dit pourquoi et comment reprendre",
  V.rowDetail(PAUSED), { cause: PAUSED.last_error, fix: "Souscrire.", fixLabel: "Pour reprendre" });
check("detail : une panne franche aussi",
  V.rowDetail({ status: "failing", last_error: "x", remediation: "y" }), { cause: "x", fix: "y", fixLabel: null });

check("effet d'une pause", V.rowSummary(PAUSED, NAV, 0), "Forme affiche les données d'avant la pause.");
check("effet d'une pause sans onglet : l'impact declare",
  V.rowSummary({ status: "paused", panels: [], impact: "Rien ne bouge." }, NAV, 0), "Rien ne bouge.");
check("un run rouge a donnees fraiches n'annonce rien de fige", V.rowSummary(RED_RUN, NAV, 0), null);
check("la section n'agrege ni pause ni run rouge",
  V.sectionSummary([RED_RUN, PAUSED, { status: "failing", panels: ["sport"] }], NAV), null);

const MIXTE = V.groupByDomain([RED_RUN, PAUSED,
  { pipeline_id: "w", domain: "perso", status: "failing", panels: ["perf"] }]);
const veille = MIXTE.find(s => s.key === "veille_ia");
const perso = MIXTE.find(s => s.key === "perso");
check("compteurs de la section veille", [veille.degraded, veille.redRuns, veille.paused], [0, 1, 0]);
check("compteurs de la section perso", [perso.degraded, perso.redRuns, perso.paused], [1, 0, 1]);
check("section a run rouge seul", V.sectionStateLabel(veille), "1 brique · 1 run en échec");
check("alarme et run rouge cohabitent",
  V.sectionStateLabel({ rows: [1, 2], degraded: 1, redRuns: 1 }), "1 dégradé · 1 run en échec");
check("section en pause seulement",
  V.sectionStateLabel({ rows: [1], degraded: 0, paused: 1 }), "1 brique · 1 en pause");
check("pluriel des runs rouges",
  V.sectionStateLabel({ rows: [1, 2], degraded: 0, redRuns: 2 }), "2 briques · 2 runs en échec");
check("ouverte d'office : alarme ou run rouge, pas une pause",
  [V.sectionNeedsOpen(veille), V.sectionNeedsOpen(perso),
   V.sectionNeedsOpen({ degraded: 0, redRuns: 0, paused: 3 })], [true, true, false]);

const VMIX = V.globalVerdict([RED_RUN, PAUSED,
  { status: "ok", data_last_seen: iso(0.1), max_age_hours: 30, checked_at: iso(0.04) },
  { status: "ok", data_last_seen: null }], NOW);
check("verdict : comptes des nouveaux statuts", [VMIX.redRuns, VMIX.paused, VMIX.degraded], [1, 1, 0]);
check("verdict : une pause n'est ni mesuree ni non mesuree",
  [VMIX.measured, VMIX.unmeasured, VMIX.watched], [2, 1, 3]);
check("verdict : mesurees + non mesurees + en pause = total",
  VMIX.measured + VMIX.unmeasured + VMIX.paused, VMIX.total);
check("verdict : un run rouge a donnees fraiches n'est pas « Tout tourne »",
  V.verdictKicker(VMIX), "Données à jour, 1 run en échec");
check("verdict : ton ambre, pas rouge", V.verdictTone(VMIX), "warn");
check("verdict : le compteur dit la pause", V.verdictCount(VMIX), "2 mesurées sur 3 · 1 en pause");
check("verdict : alarme d'abord, run rouge ensuite",
  V.verdictKicker({ failing: 1, stale: 2, redRuns: 1 }), "1 en panne, 2 figés, 1 run en échec");
check("verdict : tout va bien", [V.verdictKicker({}), V.verdictTone({})], ["Tout tourne", "ok"]);
check("verdict : alarme => rouge", V.verdictTone({ degraded: 1 }), "alert");
check("verdict : controle perime => ambre, meme avec une alarme",
  V.verdictTone({ degraded: 1, checkStale: true }), "warn");
check("verdict : tout mesure, sans pause", V.verdictCount({ total: 4, watched: 4, unmeasured: 0 }),
  "4 briques surveillées");

// ── Export « Mes donnees, chez moi » ─────────────────────────
// Un seul perimetre pour la sauvegarde automatique et pour l'export : les deux
// listes doivent rester identiques, colonnes de tri comprises.
const pySrc = readFileSync(join(here, "..", "pipelines", "backup_supabase.py"), "utf8");
const pyStart = pySrc.indexOf("TABLES = {");
const pyEnd = pySrc.indexOf("\n}", pyStart);
const pyTables = {};
for (const m of pySrc.slice(pyStart, pyEnd).matchAll(/^\s+"([a-z_0-9]+)":\s*"([a-z_0-9,]+)",/gm)) {
  pyTables[m[1]] = m[2];
}
check("la liste Python se lit", Object.keys(pyTables).length > 40, true);
check("export et sauvegarde : memes tables, meme ordre",
  Object.keys(V.EXPORT_TABLES), Object.keys(pyTables));
check("export et sauvegarde : memes colonnes de tri",
  Object.entries(V.EXPORT_TABLES).filter(([t, c]) => pyTables[t] !== c), []);

// Jumeau de tests/test_backup_supabase.py : memes noms, memes verdicts.
check("noms de secrets reconnus",
  ["lastfm_api_key", "tmdb_api_key", "strava_refresh_token", "client_secret", "API-KEY"].map(V.isSecretKey),
  [true, true, true, true, true]);
check("champs ordinaires",
  ["identity", "lastfm_username", "job_pref_rules", "atlas_url", null].map(V.isSecretKey),
  [false, false, false, false, false]);
check("profil : les cles sortent, noms seulement",
  V.redactRows("user_profile", [{ key: "identity", value: "x" }, { key: "tmdb_api_key", value: "S" },
    { key: "lastfm_api_key", value: "S" }, { key: "lastfm_api_key", value: "S" }]),
  { rows: [{ key: "identity", value: "x" }], removed: ["lastfm_api_key", "tmdb_api_key"] });
check("historique du profil : filtre sur field_key",
  V.redactRows("user_profile_history", [{ field_key: "tmdb_api_key", value_after: "S" },
    { field_key: "ambitions", value_after: "a" }]).rows.map(r => r.field_key), ["ambitions"]);
check("autres tables intactes",
  V.redactRows("jobs", [{ key: "api_key" }]), { rows: [{ key: "api_key" }], removed: [] });
check("table absente ou illisible : liste vide", V.redactRows("user_profile", null), { rows: [], removed: [] });

check("tri simple", V.orderClause("id"), "id.asc");
check("tri compose", V.orderClause("post_id, read_at"), "post_id.asc,read_at.asc");
check("requete de page",
  V.exportPageQuery("pick_date,rank", 2000, 1000), "select=*&order=pick_date.asc,rank.asc&limit=1000&offset=2000");
check("requete de page : valeurs par defaut",
  V.exportPageQuery("id"), "select=*&order=id.asc&limit=1000&offset=0");

check("content-range plein", V.parseContentRange("0-999/3163"), { from: 0, to: 999, total: 3163 });
check("content-range vide", V.parseContentRange("*/0"), { from: null, to: null, total: 0 });
check("content-range sans total", V.parseContentRange("0-24/*"), { from: 0, to: 24, total: null });
check("content-range absent", V.parseContentRange(null), null);
check("content-range illisible", V.parseContentRange("n'importe quoi"), null);

// La pagination avance de ce qui est RECU : un serveur plafonne plus bas que
// 1000 ne doit pas faire croire a une table finie.
check("page vide => fin", V.pageIsLast(0, 3000, null), true);
check("total atteint => fin", V.pageIsLast(163, 3163, 3163), true);
check("total pas encore atteint => on continue", V.pageIsLast(500, 500, 3163), false);
check("sans total, une page courte ne suffit pas a conclure", V.pageIsLast(500, 500, null), false);

check("nom de fichier", V.exportFileName(new Date(2026, 10, 24, 23, 30), true), "cockpit-mes-donnees-2026-11-24.json");
check("nom de fichier incomplet", V.exportFileName(new Date(2026, 0, 5, 8), false), "cockpit-mes-donnees-2026-01-05-incomplet.json");
check("octets", [V.fmtBytes(512), V.fmtBytes(2048), V.fmtBytes(14.2 * 1024 * 1024)],
  ["512 o", "2 ko", "14,2 Mo"]);
check("milliers", V.fmtInt(21340), "21 340");

const T0 = new Date(2026, 10, 24, 20, 0).getTime();
const at = (daysAgo) => new Date(T0 - daysAgo * 86400000).toISOString();
check("rappel : jamais de copie", V.exportReminder(null, T0),
  { level: "none", days: null, text: "Aucune copie complète faite depuis cet appareil." });
check("rappel : aujourd'hui", V.exportReminder({ at: at(0.1), bytes: 2048 }, T0).text,
  "Dernière copie complète aujourd'hui · 2 ko.");
check("rappel : hier", V.exportReminder({ at: at(1.2) }, T0).text, "Dernière copie complète hier.");
check("rappel : quelques jours, avec la date",
  V.exportReminder({ at: at(3) }, T0), { level: "ok", days: 3,
    text: "Dernière copie complète il y a 3 jours, le 21 novembre." });
check("rappel : a 14 jours, il est temps", V.exportReminder({ at: at(14) }, T0).level, "due");
check("rappel : 13 jours, encore ok", V.exportReminder({ at: at(13.5) }, T0).level, "ok");
check("rappel : date illisible => comme jamais", V.exportReminder({ at: "bientot" }, T0).level, "none");
check("seuil de rappel", V.EXPORT_REMINDER_DAYS, 14);

const ENV = V.buildExportEnvelope({
  tables: { user_profile: [{ key: "identity" }], jobs: [{ id: 1 }, { id: 2 }], hors_perimetre: [{ x: 1 }] },
  redacted: { user_profile: ["tmdb_api_key"] },
  failed: [{ table: "music_scrobbles", error: "erreur 503".repeat(40) }],
  startedAt: T0 - 5000, finishedAt: T0,
});
check("enveloppe : ordre du perimetre, rien d'autre", Object.keys(ENV.tables), ["jobs", "user_profile"]);
check("enveloppe : comptes", [ENV.tables_count, ENV.rows_total, ENV.counts.jobs], [2, 3, 2]);
check("enveloppe : incomplete des qu'une table manque", ENV.complete, false);
check("enveloppe : erreur tronquee", ENV.failed[0].error.length, 200);
check("enveloppe : noms des cles retirees", ENV.redacted_keys, { user_profile: ["tmdb_api_key"] });
check("enveloppe : format et date", [ENV.format, ENV.version, ENV.exported_at],
  ["cockpit-mes-donnees", 1, new Date(T0).toISOString()]);
check("resume complet",
  V.exportSummary({ tables_count: 61, rows_total: 21340, failed: [] }, 14.2 * 1024 * 1024),
  "Fichier enregistré : 61 tables, 21 340 lignes, 14,2 Mo.");
check("resume incomplet",
  V.exportSummary({ tables_count: 59, rows_total: 10, failed: [{ table: "a" }, { table: "b" }] }, 512),
  "Copie incomplète enregistrée (59 tables, 10 lignes, 512 o) : 2 tables illisibles, a et b. Elle ne compte pas comme copie complète.");

console.log();
if (failures) { console.log(`${failures} echec(s)`); process.exit(1); }
console.log("Tous les checks passent.");
