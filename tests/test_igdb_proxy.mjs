// L'Edge Function igdb-proxy : qui peut l'appeler, ce qu'elle dit d'une panne, et les
// deux tables qu'elle recopie du pipeline (pipelines/igdb_map.py).
// Le texte est lu et découpé : la CI tourne sous un node qui ne sait pas lire TypeScript.
// Run: node tests/test_igdb_proxy.mjs
import fs from "node:fs";

const read = (f) => fs.readFileSync(new URL("../" + f, import.meta.url), "utf8");
const src = read("supabase/functions/igdb-proxy/index.ts"), map = read("pipelines/igdb_map.py");
let failures = 0;
const check = (name, got, want) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) failures++;
  console.log(ok ? `ok   ${name}` : `FAIL ${name}\n  attendu : ${JSON.stringify(want)}\n  obtenu :  ${JSON.stringify(got)}`);
};

const body = src.slice(src.indexOf("function isAuthenticatedUser("), src.indexOf("Deno.serve(")).replace("(req: Request): boolean", "(req)");
const allowed = new Function(body + "\nreturn isAuthenticatedUser;")();
const jwt = (role) => ["e30", Buffer.from(JSON.stringify({ role, sub: "é".repeat(3) })).toString("base64url"), "sig"].join(".");
const ask = (value) => allowed({ headers: { get: () => value } });
check("seul un utilisateur connecté passe",
  ["Bearer " + jwt("authenticated"), "Bearer " + jwt("anon"), "Bearer sb_publishable_x", null, "Bearer a.b", "Bearer a.%%.c"].map(ask), [true, false, false, false, false, false]);

const pairs = (text, name) => {
  const block = new RegExp(`\\b${name}\\b[^=\\n]*=\\s*\\{([^}]*)\\}`).exec(text);
  return block ? [...block[1].matchAll(/(\d+)\s*:\s*"([^"]*)"/g)].map((m) => m[1] + " " + m[2]).sort() : null;
};
for (const name of ["STATUS", "PRECISION"]) {
  const here = pairs(src, name);
  check(`${name} : non vide, et la même que dans le pipeline`, [!!here && here.length > 2, here], [true, pairs(map, name)]);
}

check("le secret ne passe jamais dans une adresse", /searchParams\.set\("client_secret"/.test(src), false);
check("une panne ne renvoie pas l'erreur brute", /json\(\{ error: String\(e\)/.test(src), false);

console.log(failures ? `\n${failures} test(s) en échec` : "\nTous les tests passent");
process.exit(failures ? 1 : 0);
