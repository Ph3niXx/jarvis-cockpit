// Tests du module de présentation Santé (JS pur, sans DOM).
// Run: node tests/test_sante_view.mjs
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { existsSync, readFileSync } from "node:fs";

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

// ADR-68, sans attendre sql/040 : la base ne connaît pas encore `degraded`, le
// contrôle écrit donc `failing` même quand les données sont fraîches.
const FRESH_RED = { status: "failing", data_last_seen: iso(1), max_age_hours: 30, checked_at: iso(0.1) };
check("passage en échec, données sous leur délai => degraded", V.renderOf(FRESH_RED), "degraded");
check("la règle se juge à l'heure du relevé, pas à celle qu'il est",
  [V.renderOf({ ...FRESH_RED, data_last_seen: iso(1.9), checked_at: iso(0.8) }), V.renderOf({ ...FRESH_RED, data_last_seen: iso(1.9) })], ["degraded", "failing"]);
check("sans délai, sans mesure ou sans heure de relevé, un échec reste une panne",
  [{ max_age_hours: null }, { data_last_seen: null }, { checked_at: undefined }].map((x) => V.renderOf({ ...FRESH_RED, ...x })), ["failing", "failing", "failing"]);

// ── fmtAge : jours au-dela de 48 h, heures en deca ───────────
check("age en jours", V.fmtAge({ data_last_seen: iso(37) }, NOW), "37 j");
check("age en heures sous 2 jours", V.fmtAge({ data_last_seen: iso(0.25) }, NOW), "6 h");
check("jamais zero heure", V.fmtAge({ data_last_seen: iso(0.001) }, NOW), "1 h");
check("repli sur le dernier run reussi",
  V.fmtAge({ data_last_seen: null, last_success_at: iso(3) }, NOW), "3 j");
// Le Brief écrit cet âge dans une phrase : un null y casserait la page.
check("aucune date => rien, mais jamais null", V.fmtAge({ data_last_seen: null, last_success_at: null }, NOW), "");

// ── joinFr ───────────────────────────────────────────────────
check("un seul", V.joinFr(["A"]), "A");
check("deux", V.joinFr(["A", "B"]), "A et B");
check("trois", V.joinFr(["A", "B", "C"]), "A, B et C");
check("vide", V.joinFr([]), "");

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
check("une brique orpheline reste visible",
  sections[3].rows.map(r => r.pipeline_id), ["orphelin"]);
check("les 7 domaines sont declares", V.DOMAINS.map(d => d.key),
  ["veille_ia", "apprentissage", "veille_satellite", "mediatheque", "perso", "business", "socle"]);

// ── La surveillance du surveillant ────────
check("seuil de garde a 48 h", V.CHECK_STALE_MS, 48 * 3600 * 1000);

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
check("ni l'un ni l'autre n'est une alarme", [V.isDegraded(RED_RUN), V.isDegraded(PAUSED)], [false, false]);
check("predicats dedies", [V.isRedRun(RED_RUN), V.isPaused(PAUSED), V.isRedRun(PAUSED)], [true, true, false]);

// ── « Copie de tes donnees » ─────────────────────────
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
const copied = (...from) => (...now) => { const r = V.exportReminder({ at: new Date(...from).toISOString() }, new Date(...now).getTime()); return [r.level, r.text]; };
check("rappel : des jours du calendrier, pas des tranches de 24 heures",
  [copied(2026, 11, 26, 22)(2026, 11, 27, 8), copied(2026, 11, 25, 22)(2026, 11, 27, 8), copied(2026, 11, 31, 23, 50)(2027, 0, 1, 0, 10)].map((r) => r[1]),
  ["Dernière copie complète hier.", "Dernière copie complète il y a 2 jours, le 25 décembre.", "Dernière copie complète hier."]);
check("rappel : quatorze jours du calendrier, il est temps", copied(2026, 11, 13, 22)(2026, 11, 27, 8)[0], "due");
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
  "Copie incomplète enregistrée (59 tables, 10 lignes, 512 o) : 2 tables non lues, a et b. Elle ne compte pas comme copie complète.");

// ── bannerModel : le bandeau d'alarme en tête des onglets ──
{
  const row = (label, status, daysAgo, panels = []) =>
    ({ label, status, panels, data_last_seen: iso(daysAgo), max_age_hours: 30, checked_at: iso(0.2) });
  const rows = [
    row("Withings", "failing", 243, ["perf"]), row("Sauvegarde", "stale", 2.1), row("Analyses", "failing", 2.8, ["updates"]),
    row("Strava", "ok", 0.1, ["perf"]), row("Run rouge", "degraded", 0.1), row("Veille IA", "failing", 1.7, ["updates"]),
    row("Échec sans effet", "failing", 0.7, ["updates"]),
  ];
  const labels = (list) => list.map((r) => r.label);
  const brief = V.bannerModel(rows, "brief", NOW);
  check("bandeau : le Brief porte toutes les pannes, la plus fraîche d'abord, panne franche avant run à vide au même âge affiché",
    labels(brief.hits), ["Veille IA", "Analyses", "Sauvegarde", "Withings"]);
  check("bandeau : récentes et anciennes séparées à 7 jours", [labels(brief.recent), labels(brief.old)],
    [["Veille IA", "Analyses", "Sauvegarde"], ["Withings"]]);
  check("bandeau : un onglet ne montre que ses propres pannes", labels(V.bannerModel(rows, "perf", NOW).hits), ["Withings"]);
  check("bandeau : rien à dire", V.bannerModel(rows, "jobs", NOW), { hits: [], recent: [], old: [], checkStale: false, lastCheck: NOW - 0.2 * 86400000 });
  check("bandeau : contrôle muet depuis plus de 48 h", V.bannerModel([{ ...row("Strava", "ok", 0.1), checked_at: iso(2.5) }], "brief", NOW).checkStale, true);
  check("bandeau : aucune ligne", V.bannerModel(null, "brief", NOW), { hits: [], recent: [], old: [], checkStale: false, lastCheck: null });
  check("bandeau : il rend les lignes reçues, pas des copies", brief.hits.every((r) => rows.includes(r)), true);
  // Jamais un passage réussi, donc aucune date : une nouvelle tant que le
  // compteur d'échecs du contrôle (15 au plus) n'est pas plein.
  const never = (n) => ({ label: "Neuve", status: "failing", panels: [], data_last_seen: null, last_success_at: null, consecutive_failures: n, checked_at: iso(0.2) });
  check("bandeau : une collecte qui n'a jamais réussi est d'abord une panne récente",
    [1, 14, 15].map((n) => V.bannerModel([never(n)], "brief", NOW).recent.length), [1, 1, 0]);
}

// ── Le tableau d'annonciateurs, ses fiches et leur réparation ──
// Des heures locales, comme à l'écran. Les espaces insécables sont remises droites.
{
  const day = (d, h = 9, m = 0) => new Date(2026, 7, d, h, m).toISOString(), noon = Date.parse(day(20, 12)), late = Date.parse(day(23, 12));
  const plain = (value) => JSON.parse(JSON.stringify(value).replace(/\u00a0/g, " "));
  const row = (id, domain, status, more) => ({ pipeline_id: id, label: id, domain, status, panels: [], max_age_hours: 30,
    checked_at: day(20, 10, 30), data_last_seen: day(20, 8, 5), last_success_at: day(20, 8, 10), ...more });
  const control = row("pipeline_health", "socle", "ok", { data_last_seen: null, max_age_hours: null });
  const fine = row("neuve", "perso", "ok"), blind = row("igdb_tracker_sync", "perso", "ok", { data_last_seen: null });
  const down = row("steam_sync", "perso", "failing", { data_last_seen: day(17), last_success_at: day(17), consecutive_failures: 3 });
  const old = row("withings_sync", "perso", "stale", { data_last_seen: day(1), last_error: "Run au vert mais essais n'a rien reçu depuis 459.0 h" });
  const paused = row("strava_sync", "perso", "paused", { data_last_seen: day(2), last_error: "En pause depuis le 5 août 2026 : essai terminé." });
  const red = row("sport_sync", "veille_satellite", "degraded", { consecutive_failures: 1 });
  const calm = row("news_sync", "veille_satellite", "ok", { data_last_seen: day(8), max_age_hours: null });
  const mute = row("anime_sync", "veille_satellite", "unknown", { data_last_seen: day(18) });
  const all = [fine, blind, down, old, paused, control, red, calm, mute];

  const cases = (now) => plain(V.boardModel(all, now).groups.map((g) => g.tiles.map((t) => [t.id, t.tone, t.value, t.note, t.at])));
  check("cases : la place ne dépend pas de l'état, et un mot double toujours la couleur", cases(noon), [
    [["sport_sync", "known", "en échec", null, null], ["anime_sync", null, "2 j", "inconnu", null], ["news_sync", null, "12 j", "au repos", null]],
    [["strava_sync", null, "en pause", null, "depuis le 5 août"], ["withings_sync", "lost", "19 j", "à l'arrêt", null], ["steam_sync", "bad", "3 j", "en panne", null],
      ["igdb_tracker_sync", null, "inconnu", null, null], ["neuve", null, "", null, "8 h 10"]],
    [["pipeline_health", null, "", null, "10 h 30"]],
  ]);
  check("cases, contrôle arrêté : seule la sienne s'allume, une collecte qui allait bien n'affiche plus rien de sûr", cases(late), [
    [["sport_sync", "known", "en échec", null, null], ["anime_sync", null, null, null, null], ["news_sync", null, null, null, null]],
    [["strava_sync", null, "en pause", null, null], ["withings_sync", "lost", "22 j", "à l'arrêt", null], ["steam_sync", "lost", "6 j", "en panne", null],
      ["igdb_tracker_sync", null, null, null, null], ["neuve", null, null, null, null]],
    [["pipeline_health", "warn", "3 j", "à l'arrêt", null]],
  ]);
  const said = (r) => plain(V.boardModel([control, r], noon).groups[0].tiles[0].said);
  check("cases : l'état dit à voix haute", [fine, blind, down, old, paused, red, calm, mute].map(said), [
    "à jour, dernières données il y a 4 heures", "fraîcheur inconnue, dernier passage réussi il y a 4 heures",
    "en panne, dernières données il y a 3 jours", "à l'arrêt, dernières données il y a 19 jours", "en pause, dernières données il y a 18 jours",
    "dernier passage en échec, dernières données il y a 4 heures", "au repos, dernières données il y a 12 jours", "état inconnu, dernières données il y a 2 jours",
  ]);

  const news = (rows, now = noon, boot = { failed: [] }) => plain(Object.values(V.boardNews(V.boardModel(rows, now), now, boot)));
  check("titre : la nouvelle, puis ce qui l'accompagne", [[fine, control], [fine, fine, control, blind], [blind, blind, control], [red, control], [old, control], [down, old, red, control]].map((rows) => news(rows)), [
    ["Tout fonctionne", "2 collectes suivies, contrôle à 10 h 30"],
    ["Aucune panne connue", "1 collecte sans mesure, contrôle à 10 h 30"],
    ["État inconnu", "2 collectes sans mesure, contrôle à 10 h 30"],
    ["1 passage en échec", "Données encore à jour, contrôle à 10 h 30"],
    ["1 source à l'arrêt", "Rien de nouveau cette semaine, contrôle à 10 h 30"],
    ["1 source en panne", "1 autre à l'arrêt depuis plus d'une semaine, 1 en échec mais à jour, contrôle à 10 h 30"],
  ]);
  check("titre : contrôle arrêté", news(all, late), ["Le contrôle est arrêté", "Dernier relevé le 20 août : ce tableau peut être faux."]);
  // Le démarrage peut échouer en entier (cockpit/lib/bootstrap.js) : sa liste ne nomme alors aucune table.
  check("titre sans relevé : table vide, table illisible, démarrage en échec",
    [{ failed: [] }, { failed: ["pipeline_health"] }, { failed: ["tier1"], offline: true }].map((boot) => news([], noon, boot)[0]),
    ["Aucun relevé", "L'état des collectes n'a pas pu être lu", "L'état des collectes n'a pas pu être lu"]);

  const story = (r, now = noon) => plain(Object.values(V.storyOf(r, now, V.boardModel(all, now)))).slice(0, 2);
  check("fiche : l'état en une ligne, daté", [fine, down, old, paused, red, calm, control].map((r) => story(r)), [
    ["À jour", "good"], ["En panne depuis le 17 août", "bad"], ["À l'arrêt depuis le 1er août", "bad"], ["En pause depuis le 5 août", null],
    ["Dernier passage en échec", "warn"], ["Au repos", null], ["À jour", "good"],
  ]);
  check("fiche, contrôle arrêté : l'état est celui du relevé", [fine, down, control].map((r) => story(r, late)[0]),
    ["Rien à signaler au relevé du 20 août", "En panne au relevé du 20 août", "À l'arrêt depuis le 20 août"]);
  check("fiche : la cause écrite par le contrôle, en français", plain(V.storyOf(old, noon, V.boardModel(all, noon)).detail),
    "Ses passages réussissent, mais rien n'arrive depuis 19 jours.");
  check("délais abrégés par le contrôle, écrits en entier ; une heure d'horloge reste",
    ["Run au vert mais essais n'a rien reçu depuis 19 j", "Aucune écriture dans essais depuis 30,5 h", "Aucune écriture dans essais depuis 1 j", "Aucun run depuis 9 j (seuil : 8 j) : le cron ne se déclenche plus", "Relancer à 9 h 30"].map((s) => plain(V.plainText(s))),
    ["Ses passages réussissent, mais rien n'arrive depuis 19 jours", "Rien de reçu depuis 31 heures", "Rien de reçu depuis 1 jour", "GitHub ne la lance plus : elle doit passer au moins tous les 8 jours", "Relancer à 9 h 30"]);
  const saver = (status) => row("backup_supabase", "socle", status, { data_last_seen: null, max_age_hours: null });
  check("copie : ce que la sauvegarde automatique ne protège plus", [[], [fine], [fine, saver("ok")], [saver("paused")], [saver("failing")]].map((rows) => plain(V.backupNote(rows))),
    [null, "La sauvegarde automatique ne tourne pas : seule cette copie protège tes saisies.", null, "La sauvegarde automatique est en pause : seule cette copie protège tes saisies.", "La sauvegarde automatique est à l'arrêt : seule cette copie protège tes saisies."]);
  const facts = (r) => plain(V.factsOf(r, noon, V.boardModel(all, noon)).map((f) => [f.label, f.value]));
  check("fiche : les données clés ne répètent pas sa ligne d'état", [facts(down), facts(calm), facts(control)],
    [[["Échecs d'affilée", "3"]], [["Dernières données", "le 8 août"]], [["Dernier relevé", "aujourd'hui à 10 h 30"]]]);

  const NAV = [{ group: "Veille", items: [{ id: "gaming_news", label: "Gaming" }] }, { group: "Personnel", items: [{ id: "gaming", label: "Gaming" }, { id: "perf", label: "Forme" }] }];
  const feeds = (r, panels, more) => { const f = V.feedsOf({ ...r, panels, ...more }, NAV, noon, V.boardModel(all, noon)); return [f.tabs.map((t) => t.id), f.gone, plain(f.effect)]; };
  check("fiche : ce qu'elle alimente", [feeds(down, ["gaming", "perf", "retire"]), feeds(paused, ["perf"]), feeds(fine, ["perf"]), feeds(down, ["retire"]), feeds(old, [], { impact: "Plus aucune copie." })], [
    [["gaming", "perf"], false, "Les onglets Gaming (Personnel) et Forme montrent encore les données d'avant la panne."],
    [["perf"], false, "L'onglet Forme montre les données d'avant la pause."],
    [["perf"], false, null],
    [[], true, "L'onglet qu'elle alimentait a été retiré du cockpit : rien ne lit plus ses données ici."],
    [[], false, "Plus aucune copie."],
  ]);

  const fix = (remediation, known) => { const f = V.fixOf({ ...down, remediation }, known); return f && plain([f.cause, f.steps.map((s) => [s.parts.map((p) => p.text).join(""), s.acts])]); };
  const STEPS = "La clé a expiré.\n1. En créer une autre : docs/essai-setup.md.\n2. La coller dans le secret GitHub ESSAI_API_KEY.\n3. Relancer steam-sync.yml.";
  check("réparer : la cause, puis une étape par ligne et son geste", fix(STEPS), ["La clé a expiré.", [
    ["En créer une autre.", [{ kind: "doc", name: "essai-setup" }]],
    ["La coller dans le secret GitHub ESSAI_API_KEY.", [{ kind: "secrets" }]],
    ["Relancer la collecte.", [{ kind: "workflow", name: "steam-sync.yml" }]],
  ]]);
  check("réparer : pas de geste vers un mode d'emploi inconnu, rien sans consigne", [fix(STEPS, () => false)[1][0][1], fix(""), fix(null)], [[], null, null]);

  // Le mode d'emploi écrit dans la fiche : Jarvis Lab a pu relire ses documents
  // depuis la dernière ouverture.
  const panel = readFileSync(join(here, "..", "cockpit", "panel-sante.jsx"), "utf8"), effects = [];
  const from = panel.indexOf("  const guides = new Map();"), to = panel.indexOf("  // Un renvoi s'ouvre dans Jarvis Lab");
  let text = "avant";
  const lab = { part: () => ({ then: (done) => done(text) }) };   // rend sa réponse tout de suite
  const useGuide = new Function("useState", "useEffect", "window", panel.slice(from, to) + "\nreturn useGuide;")(
    () => [0, () => {}], (run) => effects.push(run), { PanelJarvisLab: lab });
  const open = () => { useGuide("essai"); effects.pop()(); return useGuide("essai"); };
  const first = open();
  text = "après";
  check("mode d'emploi : redemandé à chaque ouverture de la fiche", [first, open()], ["avant", "après"]);
}

console.log();
if (failures) { console.log(`${failures} echec(s)`); process.exit(1); }
console.log("Tous les checks passent.");
