// Verrouille cockpit/lib/brief-view.js : quand un voyant s'allume, ce qu'il
// dit, et ce que le Brief conclut quand une partie des données manque.
// Run: node tests/test_brief_view.mjs
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const V = require("../cockpit/lib/brief-view.js");

let failures = 0;
function check(name, got, want) {
  const a = JSON.stringify(got), b = JSON.stringify(want);
  if (a === b) { console.log(`ok   ${name}`); return; }
  failures++;
  console.log(`FAIL ${name}\n  attendu : ${b}\n  obtenu  : ${a}`);
}

// ── Gestes ──
const issue = (kind, net, label, eps, more) => ({ kind, net, label, eps, ...more });
const channel = {
  issues: [
    issue("streak", "tiktok", "TikTok", ["#65", "#66", "#67", "#68", "#69", "#70", "#71", "#72", "#73"], { blank: true }),
    issue("error", "youtube", "YouTube", ["#71"]), issue("missing", "youtube", "YouTube", ["#70"]),
  ],
  queue: null, stale: 0,
};
const g = V.gestures(channel, { decide: 5, fresh: 2, days: 7, stale: 28 });
check("un geste par réseau et par cause, dans l'ordre", g.map((x) => x.id), ["zero-tiktok", "lost-youtube", "queue", "decide", "relance"]);
check("un réseau muet : toute la série", [g[0].value, g[0].unit, g[0].tone], [9, "posts", "bad"]);
check("échec et suppression du même réseau : un seul geste", [g[1].value, g[1].detail], [2, "#71 et #70 ne sont pas partis"]);
check("file vide", [g[2].tone, g[2].value, g[2].detail], ["warn", 0, "Plus aucun post dans Buffer"]);
check("les relances restent éteintes", g[4].tone, "known");
const sort = (jobs) => V.gestures(null, { stale: 0, ...jobs })[0].detail;
check("les offres : ce qui est nouveau, sinon sur combien de jours", [g[3].detail, sort({ decide: 5, fresh: 5, days: 7 }), sort({ decide: 5, fresh: 0, days: 12 }), sort({ decide: 5 })],
  ["Dont 2 nouvelles depuis ta dernière visite", "Repérées ces 7 derniers jours", "Repérées ces 12 derniers jours", "Repérées ces 7 derniers jours"]);
const only = (...issues) => V.gestures({ issues, queue: { days: 5, ep: "#80", when: "lundi" }, stale: 0 }, null).map((x) => [x.value, x.unit, x.title, x.detail]);
check("un post isolé sous le plancher", only(issue("zero", "youtube", "YouTube", ["#74"], { views: 20 })), [[20, "vues", "Vérifier YouTube", "#74 n'est pas diffusé"]]);
check("deux posts isolés du même réseau", only(issue("zero", "youtube", "YouTube", ["#74"], { views: 0 }), issue("zero", "youtube", "YouTube", ["#72"], { views: 3 })), [[2, "posts", "Vérifier YouTube", "#74 et #72 ne sont pas diffusés"]]);
check("série avec quelques vues : pas « aucune vue »", only(issue("streak", "tiktok", "TikTok", ["#73", "#74"], { blank: false })), [[2, "posts", "Débloquer TikTok", "Pas diffusés, du #73 au #74"]]);
check("jamais parti : publier, pas republier", only(issue("late", "instagram", "Instagram", ["#74"])), [[1, "absent", "Publier sur Instagram", "#74 n'est pas parti"]]);
check("programmation courte", V.gestures({ issues: [], queue: { days: 1, ep: "#75", when: "demain" }, stale: 2 }, null).map((x) => [x.value, x.unit, x.detail]),
  [[2, "jours", "Les chiffres de la chaîne sont figés"], [1, "jour", "Plus rien après #75, demain"]]);
check("rien en entrée, rien en sortie", V.gestures(null, null), []);
check("aucune offre à trancher : pas de geste", V.gestures(null, { decide: 0, stale: 0 }), []);

// ── Sources en panne ──
const panne = (recent, old) => { const list = (n) => Array.from({ length: n }, (_, i) => i), c = V.sourceCounts({ recent: list(recent), hits: list(recent + old) }); return [c.shown.length, c.rest, c.old]; };
check("sources : une panne récente qui ne tient pas n'est pas « plus ancienne »", [panne(7, 1), panne(7, 0), panne(2, 3), panne(1, 0), panne(0, 4)],
  [[5, "2 de plus, 1 plus ancienne", 1], [5, "2 de plus", 0], [2, "3 plus anciennes", 3], [1, "", 0], [0, "4 plus anciennes", 4]]);

// ── Phrase sous la date ──
check("tout va bien", V.headline([], 0, []), "Rien ne t'attend, tout fonctionne");
check("gestes et sources", V.headline(g, 2, []), "4 gestes à faire, 2 sources en panne");
check("singulier", V.headline([g[0]], 1, []), "1 geste à faire, 1 source en panne");
check("une base muette ne passe pas pour une journée calme", V.headline([], 0, ["la chaîne"]), "Lecture incomplète");
check("des collectes jamais mesurées ne valent pas « tout fonctionne »", V.headline([], 0, [], true), "Rien ne t'attend, collectes non vérifiées");
check("une source à l'arrêt depuis longtemps se dit aussi", [V.headline([], 0, [], false, 4), V.headline([], 0, [], false, 1), V.headline([], 0, [], true, 4)],
  ["Rien ne t'attend, 4 sources à l'arrêt", "Rien ne t'attend, 1 source à l'arrêt", "Rien ne t'attend, collectes non vérifiées"]);
check("un jour où la synthèse ou la sélection a échoué, tout ne fonctionne pas", [V.headline([], 0, [], false, 0, true), V.headline([], 0, [], false, 2, true), V.headline([g[0]], 0, [], false, 0, true)],
  ["Rien ne t'attend", "Rien ne t'attend, 2 sources à l'arrêt", "1 geste à faire"]);
check("un geste à faire passe avant", V.headline([g[0]], 0, [], true), "1 geste à faire");
check("gestes connus, lecture incomplète", V.headline([g[0]], 0, ["les offres"]), "1 geste à faire, lecture incomplète");

// ── Lectures manquantes ──
check("mots, dans un ordre stable", V.missing(["jobs", "daily_brief", "channel"]), ["la chaîne", "les offres", "la synthèse"]);
check("les sorties manquent aussi", V.missing(["agenda", "tonight"]), ["la Médiathèque", "une partie des prochaines sorties"]);
check("ce qui ne change aucune conclusion est tu", V.missing(["radar", "user_profile", "article_feedback"]), []);
check("rien n'a échoué", V.missing(undefined), []);

// ── Voyants de la navigation ──
check("la chaîne se compte par geste, les offres une à une", V.navAlerts(g, 0), { creator: { tone: "bad", count: 3 }, jobs: { tone: "warn", count: 5 } });
check("les sources en panne allument Santé", V.navAlerts([], 2), { sante: { tone: "bad", count: 2 } });
check("contrôle des sources à l'arrêt : lui seul s'allume, en ambre", V.navAlerts([], 2, true), { sante: { tone: "warn", count: 1 } });
check("tout éteint", V.navAlerts([], 0), {});

// ── Mise en mots ──
check("nom de source sans parenthèse", V.sourceName("Veille quotidienne (RSS + IA)"), "Veille quotidienne");
check("sans Santé, une source garde son libellé, à défaut son identifiant",
  [V.nameOf({ pipeline_id: "sport_sync", label: "Veille sport (RSS)" }), V.nameOf({ pipeline_id: "x_sync" })], ["Veille sport", "x_sync"]);
globalThis.santeView = { TILE_NAMES: { sport_sync: "Sport" } };
check("une source porte le nom de sa case dans Santé", V.nameOf({ pipeline_id: "sport_sync", label: "Veille sport (RSS)" }), "Sport");
check("liste de trois", V.listOf(["a", "b", "c"]), "a, b et c");
check("liste longue", V.listOf(["a", "b", "c", "d"]), "a, b et 2 autres");

console.log(failures ? `\n${failures} test(s) en echec` : "\nTous les tests passent");
process.exit(failures ? 1 : 0);
