// Verrouille docs/telemetry.md : tout évènement émis par le cockpit y est décrit,
// et tout évènement décrit (non barré) est encore émis quelque part.
// Run: node tests/test_telemetry_doc.mjs
import { readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const files = ["cockpit", "cockpit/lib"].flatMap((d) => readdirSync(join(ROOT, d)).filter((f) => /\.jsx?$/.test(f)).map((f) => `${d}/${f}`));
const NAME = /"([a-z]+(?:_[a-z]+)+)"/g;

// Les noms dans le premier argument d'un appel à track() ou à une fonction qui finit par Track() :
// « track("a", …) » comme « track(seul ? "a" : "b", …) ».
const emitted = new Map(), written = new Set();
for (const file of files) {
  const code = readFileSync(join(ROOT, file), "utf8");
  for (const m of code.matchAll(NAME)) written.add(m[1]);
  for (const m of code.matchAll(/\b(?:t|\w+T)rack\(([^,;{]*)/g)) for (const n of m[1].matchAll(NAME)) emitted.set(n[1], file);
}

// Première colonne du tableau ; un évènement retiré y est barré.
const live = new Set(), retired = new Set();
for (const line of readFileSync(join(ROOT, "docs/telemetry.md"), "utf8").split("\n")) {
  const cell = /^\| ((?:~~)?`[^|]*) \|/.exec(line);
  if (cell) for (const m of cell[1].matchAll(/(~~)?`([a-z]+(?:_[a-z]+)+)`/g)) (m[1] ? retired : live).add(m[2]);
}

let failures = 0;
const fail = (why) => { failures++; console.log("FAIL " + why); };
if (emitted.size < 40 || live.size < 40) fail(`relevé trop court (${emitted.size} émis, ${live.size} décrits) : le format a changé`);
for (const [name, file] of emitted) {
  if (retired.has(name) && !live.has(name)) fail(`${name} est décrit comme retiré, mais ${file} l'émet`);
  else if (!live.has(name)) fail(`${name}, émis par ${file}, n'est pas décrit`);
}
for (const name of live) if (!written.has(name)) fail(`${name} est décrit, mais plus rien ne l'émet`);

if (failures) { console.error(`\n${failures} échec(s)`); process.exit(1); }
console.log(`${emitted.size} évènements émis, ${live.size} décrits, ${retired.size} retirés : tout concorde.`);
