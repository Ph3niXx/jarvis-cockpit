// Stacks : une mesure absente ne s'affiche jamais comme un vert.
// Run: node tests/test_stacks.mjs
//
// Jusqu'au 2026-11-24, une lecture ratée de la taille de la base affichait
// « 0 Mo sur 500, sain » : la base était dite saine et vide parce qu'on ne
// savait rien d'elle. buildStacks (cockpit/lib/data-loader.js) ne rend donc un
// quota que s'il a été mesuré, et les fonctions de lecture de
// cockpit/panel-stacks.jsx en tirent les cases et la phrase de l'écran.
import { fmtAt } from "./kit.mjs";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
globalThis.window = globalThis;
createRequire(import.meta.url)(path.join(ROOT, "cockpit", "lib", "data-loader.js"));
const { buildStacks, loadPanel } = window.cockpitDataLoader;

let failures = 0;
function check(name, got, expected) {
  const ok = JSON.stringify(got) === JSON.stringify(expected);
  if (!ok) { failures++; console.log(`FAIL ${name}\n  expected: ${JSON.stringify(expected)}\n  got:      ${JSON.stringify(got)}`); }
  else console.log(`ok   ${name}`);
}
const service = (data, id) => data.services.find((s) => s.id === id);
const quota = (data, id, type) => service(data, id).quotas.find((q) => q.type === type) || null;
const note = (rows) => Object.entries(rows).map(([k, value]) => ({ key: "stacks.gemini_" + k, value }));
const MB = 1048576;

// ── rien n'a répondu ─────────────────────────────────────────
const none = buildStacks({ dbStats: null, gemUsage: null, profileRows: [] });
check("aucune mesure : aucun quota, sur aucun service", none.services.map((s) => [s.id, s.quotas.length]), [["supabase", 0], ["gemini", 0], ["github", 0]]);
check("aucun plafond noté", service(none, "gemini").manual_rate_limit, null);
check("les consoles restent joignables", none.services.every((s) => /^https:\/\//.test(s.console_url)), true);
check("une taille à zéro n'est pas une mesure", quota(buildStacks({ dbStats: { db_size_bytes: 0 } }), "supabase", "storage"), null);

// ── tout a répondu ───────────────────────────────────────────
const full = buildStacks({
  dbStats: { db_size_bytes: 141.2 * MB, generated_at: "2026-11-24T08:00:00Z" },
  gemUsage: { today_calls: 6 },
  profileRows: note({ peak_rpm: "9", peak_rpm_limit: "15", observed_at: "2026-11-20", model_limited: "2.5 Flash" }),
});
check("base : mégaoctets utilisés sur 500", [quota(full, "supabase", "storage").used, quota(full, "supabase", "storage").limit], [141.2, 500]);
check("Gemini : appels du jour sur 1 000", [quota(full, "gemini", "daily").used, quota(full, "gemini", "daily").limit], [6, 1000]);
check("Gemini : plafond par minute noté à la main", [quota(full, "gemini", "rate").used, quota(full, "gemini", "rate").limit], [9, 15]);
check("les relevés d'origine suivent", [full._raw.dbStats.generated_at, full._raw.gemUsage.today_calls], ["2026-11-24T08:00:00Z", 6]);
check("zéro appel aujourd'hui est une mesure", quota(buildStacks({ gemUsage: { today_calls: 0 } }), "gemini", "daily").used, 0);
check("un compteur sans total du jour n'en est pas une", quota(buildStacks({ gemUsage: {} }), "gemini", "daily"), null);

// ── l'onglet garde la référence : l'objet est rempli sur place ──
const held = window.STACKS_DATA;
window.__COCKPIT_RAW = { profileRows: [] };
window.sb = { rpc: (name) => (name === "get_stack_stats" ? Promise.resolve({ db_size_bytes: 10 * MB }) : Promise.reject(new Error("503"))) };
await loadPanel("stacks");
check("une lecture ratée n'empêche pas l'autre", [held === window.STACKS_DATA, quota(held, "supabase", "storage").used, quota(held, "gemini", "daily")], [true, 10, null]);

// ── ce que l'écran en conclut ────────────────────────────────
// Du premier « const » de l'onglet à ses instruments, il n'y a pas de balise :
// ce texte s'exécute tel quel, sur ce que rend buildStacks.
const panel = fs.readFileSync(path.join(ROOT, "cockpit", "panel-stacks.jsx"), "utf8");
const from = panel.indexOf("  const DAY ="), to = panel.indexOf("  // ── Instruments");
check("les fonctions de lecture se trouvent dans l'onglet", from !== -1 && to > from, true);

const screen = { window: {}, fmt: fmtAt() };
vm.createContext(screen);
vm.runInContext(panel.slice(from, to) + "\nthis.S = { read, rowsOf, newsOf, daysOf, failingOf, conclusionOf };", screen);
const { read, rowsOf, newsOf, daysOf, failingOf, conclusionOf } = screen.S;

const plain = (text) => text.replace(/[\u00a0\u202f]/g, " ");
// Des jours de Paris et des erreurs comptées à part des refus, comme get_gemini_usage_stats.
const paris = (t) => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Paris" }).format(new Date(t));
const ago = (days) => new Date(Date.parse(paris(Date.now())) - days * 86400000).toISOString().slice(0, 10);
const base = (mb) => ({ db_size_bytes: mb * 1024 * 1024, top_tables: [], generated_at: new Date().toISOString() });
const calls = (today, refused = 0) => ({ series: [{ date: ago(0), calls: today, errors: 0, rate_limits: refused }], today_calls: today, today_rate_limits: refused, total_calls: today, total_tokens: 0, total_rate_limits: refused });
const noted = (days, peak, hit = false) => [["rate_limit_hit", String(hit)], ["peak_rpm", String(peak)], ["peak_rpm_limit", "10"], ["model_limited", "Modèle"], ["observed_at", ago(days)]].map(([k, value]) => ({ key: "stacks.gemini_" + k, value }));
// Une ligne par service mesuré : [nom, voyant, part en %], son rappel, et la
// phrase sous le titre.
const look = (dbStats, gemUsage, profileRows = []) => {
  screen.window.STACKS_DATA = buildStacks({ profileRows, dbStats, gemUsage });
  const rows = rowsOf(read());
  return { news: plain(newsOf(rows, gemUsage ? failingOf(daysOf(gemUsage)) : null)), more: rows.map((r) => plain(r.more || "")).join(""), rows: rows.map((r) => [r.name, r.tone || "éteint", r.share === undefined ? null : Math.round(r.share * 100)]), units: rows.map((r) => r.unit || null) };
};

const calm = look(base(140), calls(6));
check("rien de proche : la phrase le dit", calm.news, "Aucun quota proche de sa limite");
check("le plus proche de sa limite est en tête, rien n'est allumé", calm.rows, [["Supabase", "éteint", 28], ["Gemini", "éteint", 1]]);

const blind = look(null, null);
check("deux relevés illisibles : jamais « aucun quota proche »", blind.news, "Supabase et Gemini : mesure indisponible");
check("ni part inventée, ni voyant", blind.rows, [["Supabase", "known", null], ["Gemini", "known", null]]);
check("une estimation n'est pas affichée comme un relevé", blind.units, ["non lu", "non lu"]);
check("un service qui ne donne pas son usage n'a pas de case", [calm, blind].some((s) => s.rows.some(([name]) => name === "GitHub")), false);
check("un seul relevé illisible est nommé", look(null, calls(6)).news, "Supabase : mesure indisponible");
const told = (dbStats, gemUsage) => { look(dbStats, gemUsage); return newsOf(rowsOf(read()), null, true); };
check("ce que la coque dit déjà ne se répète pas, un seuil franchi si", [told(null, null), told(null, calls(6)), told(base(480), null)].map((t) => t && plain(t)), [null, null, "Supabase est à 96 % de sa limite"]);

check("base à 96 % : voyant rouge et phrase", [look(base(480), calls(6)).news, look(base(480), calls(6)).rows[0]], ["Supabase est à 96 % de sa limite", ["Supabase", "bad", 96]]);
check("ambre à 75 %, rien juste en dessous", [look(base(375), calls(6)).rows[0][1], look(base(374), calls(6)).rows[0][1]], ["warn", "éteint"]);
check("un seuil franchi passe avant un relevé illisible", look(base(480), null).news, "Supabase est à 96 % de sa limite");
check("deux seuils franchis : les deux sont dits", look(base(480), calls(750)).news, "Supabase est à 96 % de sa limite, Gemini est à 75 % de sa limite du jour");
check("un quota épuisé met Gemini en tête", [look(base(480), calls(12, 7)).news.split(",")[0], look(base(480), calls(12, 7)).rows[0]], ["Gemini a refusé 7 appels aujourd'hui", ["Gemini", "bad", 100]]);
// Un refus isolé est la limite par minute : la collecte a recommencé et tout est passé.
const one = look(base(140), calls(12, 1));
check("un refus parmi des réussites : ambre, sans « limite atteinte »", [one.news, one.rows[1]], ["Gemini a refusé 1 appel sur 12 aujourd'hui", ["Gemini", "warn", 1]]);
const old = look(base(140), { ...calls(12, 8), last_rate_limit_at: new Date(Date.now() - 86400000).toISOString() });
check("un refus d'avant la remise à zéro ne compte plus, mais se rappelle", [old.rows[1], old.more], [["Gemini", "éteint", 1], "8 refus avant la remise à zéro de 9 h"]);

check("plafond noté du jour : il commande la case", look(base(140), calls(6), noted(0, 9.5)).rows[0], ["Gemini", "bad", 95]);
check("une limite atteinte aujourd'hui se dit", look(base(140), calls(6), noted(0, 10, true)).news, "Gemini a atteint son plafond par minute aujourd'hui");
check("notée du jour : « aujourd'hui »", look(base(140), calls(6), noted(0, 9.5)).news, "Gemini était à 95 % de son plafond par minute aujourd'hui");
const eve = look(base(140), calls(6), noted(1, 10, true));
check("dès le lendemain, la mesure du jour reprend la case", [eve.news, eve.rows], ["Aucun quota proche de sa limite", calm.rows]);
check("et le plafond touché se rappelle avec sa date", /^Plafond par minute touché le \d/.test(eve.more), true);
check("un plafond approché, lui, ne se rappelle pas", look(base(140), calls(6), noted(1, 9.5)).more, "");
check("dix jours après, plus de rappel", [look(base(140), calls(6), noted(10, 10, true)).news, look(base(140), calls(6), noted(10, 10, true)).more], ["Aucun quota proche de sa limite", ""]);

// ── la saisie d'un plafond : ce qui est accepté se retrouve ──
const cut = [panel.indexOf("  const numberOf ="), panel.indexOf("  function ReadingSheet(")];
check("la saisie se trouve dans l'onglet", cut[0] !== -1 && cut[1] > cut[0], true);
const { numberOf, faultsOf } = new Function(panel.slice(...cut) + "\nreturn { numberOf, faultsOf };")();
const typed = ["9", "0,5", "0", "", "-1", "douze"];
const kept = (peak) => !!quota(buildStacks({ profileRows: note({ peak_rpm: String(numberOf(peak)), peak_rpm_limit: "10" }) }), "gemini", "rate");
check("un plafond enregistré est toujours relu", typed.map((peak) => !faultsOf({ model: "Modèle", peak, limit: "10" }).peak), typed.map(kept));
check("zéro est refusé sous son champ, avec la suite", faultsOf({ model: "Modèle", peak: "0", limit: "0" }),
  { peak: "Écris un nombre plus grand que zéro.", limit: "Écris un nombre plus grand que zéro." });
check("un modèle vide aussi", faultsOf({ model: "  ", peak: "9", limit: "10" }), { model: "Écris le nom du modèle." });

// ── l'enregistreur de trente jours ───────────────────────────
const title = (series) => plain(conclusionOf(daysOf({ series })));
const month = daysOf({ series: [{ date: ago(29), calls: 4, errors: 9 }, { date: ago(0), calls: 5 }] });
check("trente jours, un jour absent vaut zéro", [month.length, month.filter((d) => d.calls).length], [30, 2]);
check("jamais plus d'échecs que d'appels", [month[0].failed, month[0].done], [4, 0]);
check("un refus compte comme un échec", daysOf({ series: [{ date: ago(0), calls: 8, errors: 0, rate_limits: 3 }] })[29].failed, 3);
check("aucun appel", title([]), "Aucun appel à Gemini en 30 jours");
check("aucun échec", title([{ date: ago(0), calls: 5 }]), "Gemini : aucun échec en 30 jours");
check("les échecs l'emportent, et le quota est mis hors de cause", title([{ date: ago(1), calls: 8, errors: 6 }, { date: ago(0), calls: 8, errors: 7 }]), "13 appels Gemini sur 16 en échec en 30 jours, aucun refus de quota");
check("des refus dans le mois sont comptés", title([{ date: ago(1), calls: 8, errors: 6, rate_limits: 2 }, { date: ago(0), calls: 8, errors: 7 }]), "15 appels Gemini sur 16 en échec en 30 jours, 2 refus de quota");
check("les appels ont cessé : le titre est daté", title([{ date: ago(12), calls: 8, errors: 7 }]).replace(/le \d.+?,/, "le JOUR,"), "7 appels Gemini sur 8 ont échoué le JOUR, aucun appel depuis");
const failing = { series: [{ date: ago(0), calls: 8, errors: 7, rate_limits: 0 }], today_calls: 8, today_rate_limits: 0 };
check("aucun quota proche, mais des appels qui échouent : la phrase garde la nouvelle", look(base(140), failing).news, "7 appels Gemini sur 8 échouent");
check("un seuil franchi passe devant les échecs", look(base(480), failing).news, "Supabase est à 96 % de sa limite, 7 appels Gemini sur 8 échouent");
check("les appels ont cessé : la phrase donne le dernier jour", look(base(140), { series: [{ date: ago(12), calls: 8, errors: 7 }], today_calls: 0, today_rate_limits: 0 }).news.replace(/le \d.+$/, "le JOUR"), "Aucun appel à Gemini depuis le JOUR");
check("des appels refusés ne sont pas comptés deux fois", look(base(140), calls(8, 8)).news, "Gemini a refusé 8 appels aujourd'hui");
check("un échec isolé aujourd'hui", title([{ date: ago(1), calls: 8 }, { date: ago(0), calls: 8, errors: 1 }]), "1 appel Gemini sur 8 a échoué aujourd'hui");
check("des échecs passés", title([{ date: ago(4), calls: 8, errors: 2 }, { date: ago(0), calls: 8 }]), "Gemini : 2 appels en échec en 30 jours");

// ── à 0 h 30 à Paris, la base a déjà changé de jour ──
{
  const night = Date.parse("2026-12-26T23:30:00Z");
  class Clock extends Date { constructor(...a) { super(...(a.length ? a : [night])); } static now() { return night; } }
  const box = { window: {}, fmt: fmtAt(Clock), Date: Clock };
  vm.createContext(box);
  vm.runInContext(panel.slice(from, to) + "\nthis.S = { daysOf };", box);
  const last = box.S.daysOf({ series: [{ date: "2026-12-27", calls: 8, errors: 7 }] })[29];
  check("la barre du jour est celle de Paris", [last.date, last.failed], ["2026-12-27", 7]);
}

console.log();
if (failures) { console.log(`${failures} echec(s)`); process.exit(1); }
console.log("Tous les checks passent.");
