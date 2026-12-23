// tests/banc/fausse-base.mjs
// Une base en mémoire qui répond comme PostgREST à ce que le cockpit demande :
// filtres, tri, pages, comptage, colonnes tirées d'un objet et tables liées. Les
// vrais chargeurs du site tournent donc tels quels. Une écriture est acceptée, jamais
// retenue : elle rend les lignes qu'elle aurait touchées.
import fs from "node:fs";
import path from "node:path";

// Un fichier JSON par table : articles.json est un tableau de lignes. Une
// fonction de la base se nomme « rpc.<nom>.json ».
export function tables(dossier) {
  const fichiers = dossier ? fs.readdirSync(dossier).filter((f) => f.endsWith(".json")) : [];
  return new Map(fichiers.map((f) => [f.slice(0, -5), JSON.parse(fs.readFileSync(path.join(dossier, f), "utf8"))]));
}

// Les tables qui se lisent ensemble : une ligne liée ou plusieurs, par quelles colonnes.
const LIENS = {
  creator_posts: { creator_episodes: ["une", "episode", "slug"], creator_post_readings: ["plusieurs", "post_id", "post_id"], creator_public_readings: ["plusieurs", "post_id", "post_id"] },
  game_releases: { game_titles: ["une", "title_id", "id"], game_franchises: ["une", "franchise_id", "id"] },
  daily_picks: { articles: ["une", "article_id", "id"] },
};

// Coupe aux virgules, sauf entre parenthèses ou guillemets.
function morceaux(texte) {
  const out = [];
  let courant = "", niveau = 0, cite = false;
  for (let i = 0; i < texte.length; i++) {
    const c = texte[i];
    if (cite) { courant += c === "\\" ? c + (texte[++i] ?? "") : c; if (c === '"') cite = false; continue; }
    if (c === '"') cite = true;
    if (c === "(") niveau++;
    if (c === ")") niveau--;
    if (c === "," && !niveau) { out.push(courant); courant = ""; } else courant += c;
  }
  return courant ? [...out, courant] : out;
}

const lire = (ligne, chemin) => chemin.split(/->>?/).reduce((v, cle) => (v == null ? null : v[cle]), ligne);
const nue = (v) => (/^".*"$/s.test(v) ? v.slice(1, -1).replace(/\\(.)/gs, "$1") : v);
const echappe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const motif = (v) => v.replace(/\\(.)|([*%])|(_)|([^\\*%_]+)/gs, (_, litteral, tout, un, reste) => (litteral ? echappe(litteral) : tout ? ".*" : un ? "." : echappe(reste)));
const mots = (v) => v.replace(/\\m/g, "(?<![\\p{L}\\p{N}_])").replace(/\\M/g, "(?![\\p{L}\\p{N}_])");
const egal = (a, v) => a != null && (String(a) === v || (typeof a === "number" && a === Number(v)));

function compare(a, b) {
  if (a == null || b == null) return NaN;
  if (typeof a === "number") return a - Number(b);
  const da = Date.parse(a), db = Date.parse(b);
  if (/^\d{4}-\d\d-\d\d/.test(a) && Number.isFinite(da) && Number.isFinite(db)) return da - db;
  return String(a) < String(b) ? -1 : String(a) > String(b) ? 1 : 0;
}

const TESTS = {
  eq: (a, v) => egal(a, v), neq: (a, v) => a != null && !egal(a, v),
  gt: (a, v) => compare(a, v) > 0, gte: (a, v) => compare(a, v) >= 0, lt: (a, v) => compare(a, v) < 0, lte: (a, v) => compare(a, v) <= 0,
  is: (a, v) => (v === "null" ? a == null : String(a) === v),
  in: (a, v) => morceaux(v.replace(/^\(|\)$/g, "")).some((x) => egal(a, nue(x))),
  like: (a, v) => new RegExp(`^${motif(nue(v))}$`, "s").test(a ?? ""), ilike: (a, v) => new RegExp(`^${motif(nue(v))}$`, "is").test(a ?? ""),
  match: (a, v) => new RegExp(mots(nue(v)), "u").test(a ?? ""), imatch: (a, v) => new RegExp(mots(nue(v)), "iu").test(a ?? ""),
};
function passe(ligne, colonne, regle) {
  const inverse = regle.startsWith("not."), r = inverse ? regle.slice(4) : regle, i = r.indexOf("."), test = TESTS[r.slice(0, i)];
  if (!test) throw new Error(`filtre inconnu de la fausse base : ${colonne}=${regle}`);
  return test(lire(ligne, colonne), r.slice(i + 1)) !== inverse;
}
function condition(ligne, texte) {
  const groupe = /^(and|or)\((.*)\)$/s.exec(texte), i = texte.indexOf(".");
  if (groupe) return morceaux(groupe[2])[groupe[1] === "or" ? "some" : "every"]((x) => condition(ligne, x));
  return passe(ligne, texte.slice(0, i), texte.slice(i + 1));
}

// Les colonnes demandées : « * », « alias:chemin->clef », « table(colonnes) ».
function colonnes(base, table, ligne, demande) {
  if (!demande || demande === "*") return ligne;
  const out = {};
  for (const partie of morceaux(demande)) {
    const liee = /^([a-z_]+)\((.*)\)$/s.exec(partie), nommee = /^([^:]+):(.+)$/.exec(partie);
    if (partie === "*") Object.assign(out, ligne);
    else if (liee) {
      const [combien, ici, la] = LIENS[table]?.[liee[1]] || [];
      const suite = combien ? (base.get(liee[1]) || []).filter((l) => egal(l[la], String(ligne[ici]))).map((l) => colonnes(base, liee[1], l, liee[2])) : [];
      out[liee[1]] = combien === "plusieurs" ? suite : suite[0] || null;
    } else out[nommee ? nommee[1] : partie.split(/->>?/).pop()] = lire(ligne, nommee ? nommee[2] : partie) ?? null;
  }
  return out;
}

const RESERVES = new Set(["select", "order", "limit", "offset", "on_conflict"]);
export function interroge(base, table, params) {
  let lignes = base.get(table) || [];
  for (const [cle, regle] of params) {
    if (RESERVES.has(cle)) continue;
    lignes = lignes.filter((l) => (cle === "or" || cle === "and" ? condition(l, cle + regle) : passe(l, cle, regle)));
  }
  const tri = (params.get("order") || "").split(",").filter(Boolean).map((o) => {
    const [colonne, ...mots] = o.split("."), baisse = mots.includes("desc");
    return { colonne, sens: baisse ? -1 : 1, vides: mots.includes("nullslast") || (!baisse && !mots.includes("nullsfirst")) ? 1 : -1 };
  });
  if (tri.length) lignes = lignes.slice().sort((x, y) => {
    for (const { colonne, sens, vides } of tri) {
      const a = lire(x, colonne), b = lire(y, colonne);
      if (a == null && b == null) continue;
      if (a == null || b == null) return a == null ? vides : -vides;
      const ecart = compare(a, b);
      if (ecart) return ecart * sens;
    }
    return 0;
  });
  const debut = Number(params.get("offset")) || 0, page = lignes.slice(debut, debut + Math.min(Number(params.get("limit")) || 1000, 1000));
  return { lignes: page.map((l) => colonnes(base, table, l, params.get("select"))), total: lignes.length, debut };
}

// La réponse à une requête interceptée. `panne` : true, ou la liste des tables muettes.
export function reponse(base, { url, method, postData, headers = {} }, origine, panne) {
  const u = new URL(url), json = [{ name: "Content-Type", value: "application/json; charset=utf-8" }];
  const partage = [["Access-Control-Allow-Origin", origine], ["Access-Control-Allow-Credentials", "true"], ["Access-Control-Expose-Headers", "Content-Range"],
    ["Access-Control-Allow-Methods", "GET, HEAD, POST, PATCH, DELETE"], ["Access-Control-Allow-Headers", headers["Access-Control-Request-Headers"] || "*"]].map(([name, value]) => ({ name, value }));
  const rend = (code, corps, plus = []) => ({ code, headers: [...partage, ...json, ...plus], corps: corps === undefined ? "" : JSON.stringify(corps) });
  if (method === "OPTIONS") return rend(200, {});
  const table = /^\/rest\/v1\/(.+)$/.exec(u.pathname)?.[1];
  if (!table) return rend(404, { message: "hors du banc" });
  if (panne === true || panne?.includes(table)) return rend(503, { message: "panne simulée" });
  if (table.startsWith("rpc/")) return rend(200, base.get(`rpc.${table.slice(4)}`) ?? null);
  if (method !== "GET" && method !== "HEAD") {
    const envoi = [JSON.parse(postData || "null") ?? {}].flat();
    if (method === "POST") return rend(201, envoi.map((l) => ({ id: crypto.randomUUID(), ...l })));
    return rend(200, interroge(base, table, u.searchParams).lignes.map((l) => ({ ...l, ...envoi[0] })));
  }
  const { lignes, total, debut } = interroge(base, table, u.searchParams);
  return rend(200, method === "HEAD" ? undefined : lignes, [{ name: "Content-Range", value: lignes.length ? `${debut}-${debut + lignes.length - 1}/${total}` : `*/${total}` }]);
}
