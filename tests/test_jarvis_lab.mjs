// Jarvis Lab : ce que l'affichage fait aux textes du dépôt. Il les met en page,
// il n'en perd et n'en change pas un mot.
// Run: node tests/test_jarvis_lab.mjs
//
// Trois passages de cockpit/panel-jarvis-lab.jsx ne contiennent pas de balise : la
// mise en page des documents, les données clés d'un onglet et la recherche. Ils
// s'exécutent ici tels quels.
import { fmtAt } from "./kit.mjs";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (name) => fs.readFileSync(path.join(ROOT, name), "utf8").replace(/\r/g, "");

let failures = 0;
function check(name, got, expected) {
  const ok = JSON.stringify(got) === JSON.stringify(expected);
  if (!ok) { failures++; console.log(`FAIL ${name}\n  expected: ${JSON.stringify(expected)}\n  got:      ${JSON.stringify(got)}`); }
  else console.log(`ok   ${name}`);
}

const panel = read("cockpit/panel-jarvis-lab.jsx");
const slice = (from, to) => { const a = panel.indexOf(from), b = panel.indexOf(to, a); return a < 0 || b < 0 ? null : panel.slice(a, b); };
const layout = slice("  // ── Écrire comme le reste du cockpit", "  // ── Une page de lecture"), seeking = slice("  // ── La recherche", "  function Marked(");
const facts = slice("  // ── La fiche d'un onglet", "  function TabTables(");
check("les trois passages se trouvent dans l'onglet", [!!layout, !!seeking, !!facts], [true, true, true]);

class Then extends Date { constructor(...a) { super(...(a.length ? a : ["2026-12-22T12:00"])); } }
const box = { fmt: fmtAt(Then) };
vm.createContext(box);
vm.runInContext(`${layout}${facts}${seeking}\nthis.L = { soft, dayOf, partName, pointed, aired, shaped, readDecisions, kinOf, tabFacts, searchable, fold };`, box);
const L = box.L;
// Les espaces insécables protègent les coupures de ligne ; les attendus
// s'écrivent avec des espaces ordinaires, ou « ~ » quand c'est ce qu'on vérifie.
const flat = (s) => String(s).replace(/\u00a0/g, " "), hard = (s) => String(s).replace(/\u00a0/g, "~");
const same = (value) => JSON.parse(JSON.stringify(value));
const words = (s) => s.toLowerCase().match(/[\p{L}\d]+/gu) || [];

// ── les décisions, une par une ───────────────────────────────
const journal = `# Journal

## ADR-07 · 2026-02-01 · La base — un seul endroit
**Contexte.** Rien n'était écrit nulle part, et la colonne nullable restait quasi nulle.

**Décision.** Tout va en base.

## ADR-08 · 2026-Q1 · Un premier essai
- **Contexte** : un essai, cf. ADR-07.
- **Décision** : on garde.
- **Conséquences** : rien à refaire.
- **Remplacé par ADR-09** · 2026-03-02

## ADR-09 · 2026-03-02 · La suite
**Contexte.** ADR-08 ne suffit plus, et ADR-90 n'existe pas.
`;
const list = L.readDecisions(journal);
check("décisions : la plus récente d'abord, avec sa date et son titre", same(list.map((d) => [d.key, d.date, flat(d.title)])),
  [["adr:9", "2026-03-02", "La suite"], ["adr:8", "2026-Q1", "Un premier essai"], ["adr:7", "2026-02-01", "La base : un seul endroit"]]);
check("décisions : « nulle part », « nullable » et « nulle » gardent leur début",
  /n'était écrit nulle part, et la colonne nullable restait quasi nulle\./.test(list[2].body), true);
check("décisions : la ligne « Remplacé par » passe dans l'en-tête, et rien d'autre avec elle",
  [list.map((d) => d.by), /Remplacé/.test(list[1].body), /rien à refaire\./.test(list[1].body)], [[null, "ADR-09", null], false, true]);
check("décisions : celles qui la citent, celles qu'elle cite, ni elle-même ni une autre au numéro voisin",
  [7, 8, 9].map((n) => same(L.kinOf(list.find((d) => d.n === n), list)).map(([label, of]) => [label, of.map((d) => d.n)])),
  [[["Citée par", [8]]], [["Citée par", [9]], ["Elle cite", [7]]], [["Elle cite", [8]]]]);

// ── une décision remise en parties et en listes ──────────────
check("parties : l'intitulé en gras devient un titre, qu'il ouvre un paragraphe ou une puce",
  [L.shaped("**Contexte.** Un écran.\n\n**Ce qui est assumé.** `x` reste."), L.shaped("- **Contexte** : un écran.\n- **Décision** : le garder.")],
  ["## Contexte\n\nUn écran.\n\n## Ce qui est assumé\n\n`x` reste.", "## Contexte\n\nUn écran.\n\n## Décision\n\nLe garder."]);
check("parties : une phrase qui commence en gras reste une phrase", L.shaped("**Trois zones** se partagent l'écran."), "**Trois zones** se partagent l'écran.");
check("listes : (1), (2) et la suite deviennent une liste, la phrase d'avant reste au-dessus",
  L.pointed("Trois gestes : (1) **Lire.** Puis (12) relire ; (2) trier (3 cas) ; (3) garder."), "Trois gestes :\n\n1. **Lire.** Puis (12) relire ;\n2. trier (3 cas) ;\n3. garder.");
check("listes : un seul point, un renvoi, du code ou du gras n'en font pas",
  ["Le point (1) d'ADR-38 et le (2) suivant.", "Voir (1) seul.", "`f(1) (2)` et (3) après.", "**Voir (1) et (2) là.**", "Les points (1) et (2) d'ADR-53."].filter((s) => L.pointed(s) !== s), []);
const phrase = "Une phrase de longueur moyenne, qui sert à remplir la page sans rien dire de plus que cela, et qui se termine ici. ";
const long = (phrase.repeat(4) + "**Un passage en gras. Il compte deux phrases.** " + phrase.repeat(2) + "(Une parenthèse. Elle aussi.) " + phrase.repeat(2)).trim();
const cuts = L.aired(long).split("\n\n");
check("paragraphes : au-delà d'une dizaine de lignes, coupés à la fin d'une phrase, jamais dans du gras ni dans une parenthèse",
  [cuts.length > 1, cuts.every((c) => c.length > 160 && /[.)*]$/.test(c)), cuts.filter((c) => c.split("**").length % 2 === 0 || c.split("(").length !== c.split(")").length), cuts.join(" ") === long], [true, true, [], true]);
check("paragraphes : court ou déjà en lignes, il ne bouge pas", [phrase.repeat(3), "- a\n" + phrase.repeat(9)].map((s) => L.aired(s) === s), [true, true]);

// ── le vrai journal ──────────────────────────────────────────
const source = read("docs/architecture/decisions.md"), real = L.readDecisions(source);
const parts = source.split(/^(?=## ADR-\d+ )/m).filter((p) => /^## ADR-/.test(p));
check("journal du dépôt : toutes les décisions sont lues", real.length, parts.length);
check("journal du dépôt : aucune ne perd ni ne change un mot", real.filter((d) => {
  const part = parts.find((p) => +/^## ADR-(\d+)/.exec(p)[1] === d.n);
  const expected = words(part.slice(part.indexOf("\n")).replace(/^- \*\*Remplacée? par ADR-\d+\*\*.*$/im, ""));
  // « (1) » écrit dans le texte devient le numéro de sa ligne : mêmes chiffres.
  return words(L.shaped(d.body)).join(" ") !== expected.join(" ");
}).map((d) => d.n), []);
check("journal du dépôt : aucun intitulé ne reste noyé dans son paragraphe",
  real.filter((d) => /^(?:- )?\*\*(?:Contexte|Décision|Conséquences)(?:\.\*\*|\*\* :)/m.test(L.shaped(d.body))).map((d) => d.n), []);

// ── les titres d'une fiche d'onglet ──────────────────────────
const titles = [...read("docs/specs/_template.md").matchAll(/^## (.+)$/gm)].map((m) => m[1]).filter((t) => t !== "Scope");
check("titres : chaque partie du modèle a son nom en clair", titles.filter((t) => L.partName(t) === t), []);
check("titres : jamais deux fois le même nom", new Set(titles.map((t) => L.partName(t))).size, titles.length);
check("titres : tiret long ou deux-points, le même nom", ["Front \u2014 structure UI", "Front : structure UI", "Limitations connues / TODO"].map((t) => L.partName(t)),
  ["L'écran, pièce par pièce", "L'écran, pièce par pièce", "Ce qui manque"]);
check("titres : une partie hors du modèle garde le sien", L.partName("Sources en panne : tout remonte au Brief"), "Sources en panne : tout remonte au Brief");

// ── les données clés d'un onglet ─────────────────────────────
// Les cadences permises au catalogue sont celles de scripts/validate_spec.py.
const rhythms = [...read("scripts/validate_spec.py").match(/^RHYTHMS = \{(.+)\}$/m)[1].matchAll(/"(\w+)"/g)].map((m) => m[1]);
const idle = { of: () => [], tally: () => null };
check("cadence : chacune a sa phrase, mélangée comprise", rhythms.filter((frequency) => {
  const [line] = L.tabFacts({ id: "essai", health: idle, entry: { frequency } });
  return line.label !== "Se met à jour" || !line.value;
}), []);

// ── écrire comme le reste du cockpit ─────────────────────────
check("ponctuation : un tiret long, puis un second ; un point médian", [flat(L.soft("Une base \u2014 vide \u2014 et rien")), L.soft("a · b")], ["Une base : vide, et rien", "a, b"]);
check("dates : celles de machine se lisent en français, sauf dans un horodatage", [hard(L.soft("le 2025-10-05, le 2026-10-05, puis 2026-10-05T04:30")), hard(L.dayOf("2026-Q1"))], ["le 5~octobre~2025, le 5~octobre, puis 2026-10-05T04:30", "1er trimestre 2026"]);
check("nombres : milliers, unités et durées ne se coupent pas en bout de ligne",
  hard(L.soft("24 000 lignes, 13 px, 1 500 px, 16 %, 3 €, 6 h 45, 7 h, 20 min, 6 Mo, 3 jours")), "24~000~lignes, 13~px, 1~500~px, 16~%, 3~€, 6~h~45, 7~h, 20~min, 6~Mo, 3~jours");
check("nombres : un mot qui commence comme une unité n'en est pas une", hard(L.soft("28 onglets, 4 sources, 2 minuscules, 5 1234")), "28 onglets, 4 sources, 2 minuscules, 5 1234");

// ── la recherche ─────────────────────────────────────────────
const sheet = L.searchable("# Onglet\n\n> Sa phrase.\n\n## Scope\nmixte\n\n## Finalité fonctionnelle\nÀ savoir.\n", true);
check("recherche : on cherche dans les titres affichés, et le rangement de la fiche n'y est pas",
  [/À quoi il sert\u00a0:\nÀ savoir\./.test(sheet.raw), /finalité|scope|mixte/i.test(sheet.raw)], [true, false]);
check("recherche : le texte plié garde ses positions", sheet.folded.length, sheet.raw.length);

console.log(failures ? `\n${failures} echec(s)` : "\nTous les checks passent.");
process.exit(failures ? 1 : 0);
