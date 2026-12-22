// Stacks & Limits : une mesure absente ne s'affiche jamais comme un vert.
// Run: node tests/test_stacks_transform.mjs
//
// Jusqu'au 2026-11-24, un échec de la RPC get_stack_stats donnait
// « Supabase DB 0 MB / 500 (sain) » : la base était annoncée saine et vide
// parce qu'on ne savait rien d'elle. Et le compteur « Alertes actives » valait
// au moins 1 à vie, à cause de la note d'information statique du bloc GitHub.
//
// transformStacks vit dans cockpit/lib/data-loader.js, sans export : le test
// en extrait le texte (de sa déclaration à celle de transformHistory, ce qui
// emporte buildStacksHeroSub) et l'exécute dans un bac à sable node.
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const src = fs.readFileSync(path.join(ROOT, "cockpit", "lib", "data-loader.js"), "utf8");

let failures = 0;
function check(name, got, expected) {
  const ok = JSON.stringify(got) === JSON.stringify(expected);
  if (!ok) { failures++; console.log(`FAIL ${name}\n  expected: ${JSON.stringify(expected)}\n  got:      ${JSON.stringify(got)}`); }
  else console.log(`ok   ${name}`);
}

const start = src.indexOf("  function transformStacks(");
const end = src.indexOf("  function transformHistory(", start);
check("transformStacks se trouve dans le chargeur", start !== -1 && end > start, true);

const sandbox = { relTime: () => "il y a 2 h", result: null };
vm.createContext(sandbox);
vm.runInContext(src.slice(start, end) + "\nthis.transformStacks = transformStacks;", sandbox);
const T = sandbox.transformStacks;

const ARTS = [{ id: 1, fetch_date: new Date().toISOString().slice(0, 10) }];

// ── la RPC a échoué ──────────────────────────────────────────
const ko = T({ articles30d: ARTS, dbStats: null, todayArts: ARTS, profileRows: [], gemUsage: null });
const sbKo = ko.services.find(s => s.id === "supabase");
check("mesure absente => statut unknown, pas safe", sbKo.status, "unknown");
check("le sous-titre dit « mesure indisponible »", ko.hero_sub, "Supabase DB : mesure indisponible.");
check("le sous-titre ne prétend plus « sain »", /sain/.test(ko.hero_sub), false);
check("la taille est « mesure indisponible », sans jauge",
  [sbKo.quotas[0].raw_used, sbKo.quotas[0].type, sbKo.quotas[0].limit], ["mesure indisponible", "info", null]);
check("pas de « 0 rows » inventé", sbKo.quotas.some(q => q.label === "Articles · rows"), false);
check("pas de série à zéro", sbKo.series_30d, []);
check("une note d'information le dit", sbKo.alerts.map(a => a.level), ["info"]);
check("le service est compté sans mesure", ko.totals.unknown_count, 1);
check("et pas compté comme sain", ko.totals.safe_count, 2);
check("le libellé Gemini dit qu'il estime", /estimation/.test(ko.services[0].quotas.find(q => q.unit === "req").label), true);

// Une réponse sans taille (ou à zéro) n'est pas une mesure non plus.
const vide = T({ articles30d: ARTS, dbStats: { db_size_bytes: 0 }, todayArts: ARTS, profileRows: [], gemUsage: null });
check("taille nulle => unknown aussi", vide.services.find(s => s.id === "supabase").status, "unknown");

// ── la RPC répond ────────────────────────────────────────────
const ok = T({
  articles30d: ARTS, todayArts: ARTS, profileRows: [],
  dbStats: { db_size_bytes: 141.2 * 1024 * 1024, top_tables: [{ table_name: "news_articles", size_bytes: 23 * 1024 * 1024, estimated_rows: 23212 }],
             row_counts: { articles: 8112 }, generated_at: new Date().toISOString() },
  gemUsage: { series: [{ date: "2026-11-24", calls: 6, rate_limits: 0 }], today_calls: 6, today_rate_limits: 0, total_calls: 80, total_tokens: 1000, total_rate_limits: 0 },
});
const sbOk = ok.services.find(s => s.id === "supabase");
check("mesure présente => safe", sbOk.status, "safe");
check("sous-titre chiffré et sain", ok.hero_sub, "Supabase DB 141 MB / 500 (sain).");
check("la jauge revient", [sbOk.quotas[0].used, sbOk.quotas[0].limit], [141.2, 500]);
check("la ligne des articles revient", sbOk.quotas.find(q => q.label === "Articles · rows").used, 8112);
check("aucun service sans mesure", ok.totals.unknown_count, 0);
check("le libellé Gemini dit qu'il compte pour de vrai",
  ok.services[0].quotas.find(q => q.unit === "req").label, "Requêtes/jour · appels tracés par le pipeline");

// ── le compteur d'alertes ne compte que ce qui demande un geste ──
check("la note GitHub et la note Supabase ne sont pas des alertes actives",
  [ko.totals.total_alerts, ok.totals.total_alerts], [0, 0]);
const plein = T({ articles30d: ARTS, dbStats: { db_size_bytes: 480 * 1024 * 1024 }, todayArts: ARTS, profileRows: [], gemUsage: null });
check("une base à 96 % reste critique et comptée", [plein.services.find(s => s.id === "supabase").status, plein.totals.total_alerts, plein.totals.critical_alerts], ["critical", 1, 1]);

console.log();
if (failures) { console.log(`${failures} echec(s)`); process.exit(1); }
console.log("Tous les checks passent.");
