// Tests de la logique pure du portage mobile (JS pur, sans DOM).
// Run: node tests/test_mobile_view.mjs
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import fs from "node:fs";

const here = dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
const V = require(join(here, "..", "cockpit", "lib", "mobile-view.js"));

let failures = 0;
function check(name, got, expected) {
  const ok = JSON.stringify(got) === JSON.stringify(expected);
  if (!ok) { failures++; console.log(`FAIL ${name}\n  expected: ${JSON.stringify(expected)}\n  got:      ${JSON.stringify(got)}`); }
  else console.log(`ok   ${name}`);
}

// ── viewportKind : les frontieres sont inclusives ────────────
check("390 (telephone) => mobile", V.viewportKind(390), "mobile");
check("760 (palier) => mobile",    V.viewportKind(760), "mobile");
check("761 => desktop",            V.viewportKind(761), "desktop");
check("1440 => desktop",           V.viewportKind(1440), "desktop");
// Un pliant ouvert fait 951 px : c'est encore un telephone.
check("951, ecran tactile => mobile", V.viewportKind(951, true), "mobile");
check("951, souris => desktop",       V.viewportKind(951, false), "desktop");
check("1025, ecran tactile => desktop", V.viewportKind(1025, true), "desktop");

// ── viewportKind : entrees degradees ─────────────────────────
// track() appelle cette fonction dans un contexte best-effort : elle ne
// doit jamais lever, et son repli doit etre "desktop" (ne pas inventer
// du mobile sur une mesure absente, ce qui gonflerait la sonde d'usage).
check("undefined => desktop", V.viewportKind(undefined), "desktop");
check("NaN => desktop",       V.viewportKind(NaN), "desktop");
check("chaine => desktop",    V.viewportKind("390"), "desktop");

// ── bootStageLabel : les 5 cles, et rien d'autre ─────────────
// Le repli generique fait lui aussi plus de 10 caracteres. Un test qui ne
// verifie que la longueur laisserait donc passer une cle disparue : l'appel
// tomberait sur le repli et le test dirait `ok`. Or c'est exactement la
// panne que ce test existe pour empecher — bootstrap.js (tache 5) pose ces
// cinq valeurs et rien d'autre.
const FALLBACK = V.bootStageLabel("cle-qui-n-existe-pas");
check("BOOT_STAGES porte exactement les 5 cles attendues",
  Object.keys(V.BOOT_STAGES).sort(),
  ["auth", "libs", "mount", "tier1", "tier2"]);

// Chaque cle doit rendre SON libelle, distinct du repli. C'est ce check-la
// qui casse si une cle disparait.
for (const stage of ["libs", "auth", "tier1", "tier2", "mount"]) {
  check(`bootStageLabel(${stage}) rend le libelle de BOOT_STAGES, pas le repli`,
    V.bootStageLabel(stage) === V.BOOT_STAGES[stage] && V.bootStageLabel(stage) !== FALLBACK,
    true);
}

// Les cinq libelles sont distincts entre eux : deux etapes qui rendraient le
// meme message ne diraient a l'utilisateur ou ca bloque qu'a moitie.
check("les 5 libelles sont tous distincts",
  new Set(Object.values(V.BOOT_STAGES)).size, 5);

// Une etape inconnue rend le repli, jamais undefined.
check("etape inconnue => repli generique, jamais undefined",
  typeof FALLBACK === "string" && FALLBACK.length > 10, true);

// ── Barre d'onglets mobile ───────────────────────────────────
// Le classement vit dans cockpit/nav.js (teste en detail par
// tests/test_nav_view.mjs) ; ici, ce qui lie la barre au portage mobile.
globalThis.window = globalThis.window || {};
const NAVV = require(join(here, "..", "cockpit", "nav.js"));
check("barre mobile sans historique : brief, creator, jobs, mediatheque",
  NAVV.barOrder(NAVV.topPanels({}, { n: 4 })), ["brief", "creator", "jobs", "mediatheque"]);
check("barre mobile : 4 onglets au plus, meme avec un long historique",
  NAVV.topPanels({ wiki: 3, signals: 4, top: 5, week: 6, ideas: 7 }, { n: 4 }).length, 4);

// ── La coque reserve la place de la navigation ───────────────
const SHELL = fs.readFileSync(join(here, "..", "cockpit", "shell.css"), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
const rule = (selector) => { const at = SHELL.indexOf(selector + " {"); return at === -1 ? "" : SHELL.slice(at, SHELL.indexOf("}", at)); };
check("la fenetre ne defile jamais : .app est fixe, .main defile",
  [/position:\s*fixed/.test(rule(".app")), /overflow[^;]*auto/.test(rule(".main"))], [true, true]);
check("la hauteur de la barre compte la zone de securite du bas",
  /--nav-b:\s*calc\(var\(--bar-h\) \+ max\(var\(--safe-b\)/.test(SHELL), true);
check("la largeur de la colonne systeme n'est ecrite nulle part en dur",
  /(?:inline-size|width|right|inset-inline[^:]*):[^;]*\b84px/.test(SHELL.replace(/--nav-l:\s*84px/g, "")), false);
check("les messages brefs remontent au-dessus de la navigation et de la barre de decision",
  /inset-block-end:\s*calc\(max\(var\(--foot\), var\(--lift, 0px\)\)/.test(rule(".ck-toast-root")), true);

console.log(failures ? `\n${failures} test(s) en echec` : "\nTous les tests passent");
process.exit(failures ? 1 : 0);
