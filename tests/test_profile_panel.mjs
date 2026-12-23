// Mon profil : ce que l'écran affirme (âge, retard) et ce qui part de l'appareil.
// Run: node tests/test_profile_panel.mjs
//
// Du premier champ aux écritures, cockpit/panel-profile.jsx ne contient pas de
// balise : ce texte s'exécute tel quel dans un bac à sable, où l'on est
// toujours le mardi 22 décembre 2026, à 17 h 35.
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const file = (name) => path.join(ROOT, "cockpit", name);

let failures = 0;
function check(name, got, expected) {
  const ok = JSON.stringify(got) === JSON.stringify(expected);
  if (!ok) { failures++; console.log(`FAIL ${name}\n  expected: ${JSON.stringify(expected)}\n  got:      ${JSON.stringify(got)}`); }
  else console.log(`ok   ${name}`);
}

const panel = fs.readFileSync(file("panel-profile.jsx"), "utf8");
const from = panel.indexOf("  // ── Les champs"), to = panel.indexOf("  // ── Écritures");
check("les fonctions de lecture se trouvent dans l'onglet", from !== -1 && to > from, true);

const NOW = new Date(2026, 11, 22, 17, 35).getTime();
class Today extends Date {
  constructor(...args) { super(...(args.length ? args : [NOW])); }
  static now() { return NOW; }
}
const n = (v) => String(v);
const box = {
  window: { santeView: createRequire(import.meta.url)(file("lib/sante-view.js")) },
  Date: Today, fmt: { n, plural: (v, one, many) => n(v) + " " + (v >= 2 ? many || one + "s" : one), tie: (s) => s.replace(/ /g, "\u00a0"), capital: (s) => s && s[0].toUpperCase() + s.slice(1) },
};
vm.createContext(box);
vm.runInContext(panel.slice(from, to) + `
  this.P = { isRule, labelOf, isTechnical, isNamed, readRows, ageOf, ownAge, isLate, daysLeft, byDeadline, postponed, quietSince, partsOf, versionsOf, whereKeys, byDate, tidy, tokensOf, listed, joined, notRead };`, box);
const P = box.P;

const day = (y, m, d) => new Date(y, m - 1, d, 12).toISOString();
const same = (value) => JSON.parse(JSON.stringify(value));

// ── ce qui ne s'affiche pas, ne se copie pas, ne s'exporte pas ──
check("les clés d'accès sont écartées, connues ou non",
  ["tmdb_api_key", "lastfm_api_key", "service_token", "mail_password", "maps_key", "Openai-Api-Key"].filter((key) => !P.isTechnical(key)), []);
check("les réglages d'outils aussi", ["stacks.gemini_peak_rpm", "atlas_url", "veille_pref_updated_at", "", null].filter((key) => !P.isTechnical(key)), []);
check("un vrai champ reste, même s'il parle de clés", ["identity", "key_strengths", "monkeys", "job_pref_rules"].filter(P.isTechnical), []);
check("la même règle s'applique à l'historique", P.readRows([{ key: "maps_key", value: "x" }, { key: "identity", value: "y" }], []).map((r) => r.key), ["identity"]);

// ── noms ─────────────────────────────────────────────────────
check("une clé connue a un nom, une autre se lit quand même", [P.labelOf("identity"), P.labelOf("favourite_books")], ["Identité", "Favourite books"]);
check("un nom déjà pris se reconnaît sans accent, en capitales, ou par sa clé",
  [P.isNamed("identity", " IDENTITE "), P.isNamed("current_role", "R\u00d4LE actuel"), P.isNamed("weekly_notes", "weekly notes"), P.isNamed("identity", "")], [true, true, true, false]);
check("les règles de tri sont rangées à part", [P.isRule("job_pref_rules"), P.isRule("veille_pref_rules"), P.isRule("identity")], [true, true, false]);

// ── l'âge du profil ──────────────────────────────────────────
const age = (...dates) => P.ageOf(P.readRows(dates.map((updated_at, i) => ({ key: "champ_" + i, value: "x", updated_at })), [])).title;
check("tout date du même mois", age(day(2026, 4, 21), day(2026, 4, 3)), "Inchangé depuis avril");
check("une partie seulement est à relire", age(day(2026, 4, 21), day(2026, 4, 3), day(2026, 12, 20)), "2 champs sur 3 inchangés depuis avril");
check("un seul champ à relire", age(day(2026, 4, 21), day(2026, 12, 20)), "1 champ sur 2 inchangé depuis avril");
check("le mois le plus courant l'emporte", age(day(2026, 4, 21), day(2026, 4, 3), day(2026, 7, 1)), "Inchangé depuis avril");
check("une autre année s'écrit", age(day(2025, 4, 21)), "Inchangé depuis avril 2025");
check("tout est récent", [age(day(2026, 12, 22), day(2026, 12, 22)), age(day(2026, 12, 1)), age(day(2026, 12, 1), day(2026, 12, 20)), age(day(2026, 11, 5), day(2026, 12, 20))],
  ["Relu aujourd'hui", "Relu le 1er décembre", "Relu en décembre", "Relu depuis novembre"]);
check("sans aucune date, rien n'est affirmé", age(null, undefined, "bientôt"), null);
check("quatre-vingt-dix jours ne font pas encore un champ ancien",
  P.readRows([90, 91].map((d) => ({ key: "d" + d, value: "x", updated_at: new Date(NOW - d * 86400000).toISOString() })), []).map((r) => r.stale), [false, true]);
const [late] = P.readRows([{ key: "job_pref_observed", value: "x", updated_at: day(2026, 4, 1) }], [{ field_key: "job_pref_observed", changed_at: day(2026, 12, 21) }]);
check("un texte réécrit par un outil prend la date de l'historique", [late.at, late.stale], [Date.parse(day(2026, 12, 21)), false]);
const { common } = P.ageOf(P.readRows([day(2026, 4, 1), day(2026, 4, 2), day(2026, 8, 3)].map((updated_at, i) => ({ key: "k" + i, value: "x", updated_at })), []));
check("un champ ne donne sa date que si elle s'écarte des autres",
  P.readRows([day(2026, 4, 9), day(2026, 8, 3), day(2026, 12, 22), day(2026, 12, 2), null].map((updated_at, i) => ({ key: "k" + i, value: "x", updated_at })), []).map((r) => P.ownAge(r, common)),
  [null, "inchangé depuis août", "relu aujourd'hui", "relu le 2 décembre", null]);

// ── échéances ────────────────────────────────────────────────
check("jours comptés de minuit à minuit, quelle que soit l'heure", ["2026-12-21", "2026-12-22", "2026-12-23T00:00:00Z", "2027-01-01"].map(P.daysLeft), [-1, 0, 1, 10]);
check("sans date, ni avance ni retard", [P.daysLeft(null), P.daysLeft(""), P.daysLeft("bientôt")], [null, null, null]);
check("un retard ne compte que s'il est encore ouvert",
  [{ status: "on-track", deadline: "2026-12-21" }, { status: "on-track", deadline: "2026-12-22" }, { status: "done", deadline: "2026-01-01" }, { status: "on-track", deadline: "2026-01-01", archived_at: day(2026, 2, 1) }, { status: "on-track" }].map(P.isLate),
  [true, false, false, false, false]);
check("le retard d'abord, l'absence de date en dernier", [null, "2027-01-01", "2026-05-01", "2026-12-23"].sort(P.byDeadline), ["2026-05-01", "2026-12-23", "2027-01-01", null]);
check("trente jours de plus, comptés d'aujourd'hui si c'est passé", [P.postponed("2026-05-01"), P.postponed("2026-12-22"), P.postponed("2027-01-31"), P.postponed(null)], ["2027-01-21", "2027-01-21", "2027-03-02", "2027-01-21"]);
check("rien de noté : jamais daté de 1970", [P.quietSince({}), P.quietSince({ last_movement_at: null }), P.quietSince({ last_movement_at: day(2026, 12, 1) }), P.quietSince({ last_movement_at: day(2026, 4, 1) }) === Date.parse(day(2026, 4, 1))], [0, 0, 0, true]);

// ── anciennes versions ───────────────────────────────────────
check("un texte court se lit avant et après", P.partsOf({ value_before: "Un", value_after: "Deux" }), [["Avant", ["Un"]], ["Après", ["Deux"]]]);
check("d'un long texte, seulement ce qui bouge", P.partsOf({ value_before: "a\nb\nc\nd", value_after: "a\nb\nd\ne" }), [["Ajouté", ["e"]], ["Retiré", ["c"]]]);
check("première version, texte effacé", [P.partsOf({ value_before: null, value_after: "Un" }), P.partsOf({ value_before: "Un", value_after: "" })], [[["Première version", ["Un"]]], [["Texte effacé", ["Un"]]]]);
check("confirmer un champ n'en fait pas une version", P.versionsOf([{ field_key: "a", value_before: "x", value_after: "x" }, { field_key: "a", value_before: null, value_after: "" }, { field_key: "a", value_before: "x", value_after: "y" }, { field_key: "b", value_before: "x", value_after: "y" }], "a").length, 1);

// ── confirmer sans réécrire ──────────────────────────────────
check("le filtre désigne chaque clé entre guillemets, même avec une virgule",
  decodeURIComponent(P.whereKeys(["identity", 'a,b "c"'])), 'key=in.("identity","a,b \\"c\\"")');
check("défaire rend à chaque champ sa date d'origine, même absente",
  same(P.byDate([{ key: "a", updated_at: "1" }, { key: "b", updated_at: "2" }, { key: "c", updated_at: "1" }, { key: "d" }])),
  [{ updated_at: "1", keys: ["a", "c"] }, { updated_at: "2", keys: ["b"] }, { updated_at: null, keys: ["d"] }]);

// ── mots ─────────────────────────────────────────────────────
check("un tiret long s'affiche en virgule", P.tidy("Un projet \u2014 la suite"), "Un projet, la suite");
check("une estimation se dit en nombre rond", [P.tokensOf([{ value: "un deux trois" }]), P.tokensOf([{ value: "mot ".repeat(1000) }])], [0, 1300]);
check("liste en français", [P.listed(["a"]), P.listed(["a", "b"]), P.listed(["a", "b", "c"])], ["a", "a et b", "a, b et c"]);

// ── un texte de plus, un export incomplet ────────────────────
const said = (value, back, typed) => { const d = P.joined(value, back, typed); return [d.text, d.from]; };
check("« Ouvrir ce champ » : le texte tapé suit celui du champ, ou la correction commencée, qui garde son départ",
  [said("Un", undefined, "Deux"), said("Un", { text: "Un et demi", from: "Zéro" }, "Deux"), said("", undefined, "Deux"), said("Un", undefined, "")],
  [["Un\nDeux", "Un"], ["Un et demi\nDeux", "Zéro"], ["Deux", ""], ["Un", "Un"]]);
check("export : chaque relecture qui échoue est nommée", [["rejected", "fulfilled", "rejected"], ["fulfilled", "fulfilled", "fulfilled"]].map((all) => P.notRead(all.map((status) => ({ status })))), [["le profil", "l'historique"], []]);

console.log(failures ? `\n${failures} echec(s)` : "\nTous les checks passent.");
process.exit(failures ? 1 : 0);
