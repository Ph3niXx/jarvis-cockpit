// Tests du module de présentation Gaming (JS pur, sans DOM).
// Run: node tests/test_games_view.mjs
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { interroge } from "./banc/fausse-base.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
const V = require(join(here, "..", "cockpit", "lib", "games-view.js"));

let failures = 0;
function check(name, got, expected) {
  const ok = JSON.stringify(got) === JSON.stringify(expected);
  if (!ok) { failures++; console.log(`FAIL ${name}\n  expected: ${JSON.stringify(expected)}\n  got:      ${JSON.stringify(got)}`); }
  else console.log(`ok   ${name}`);
}

// ── buildLibrary : la regle centrale du lot ──────────────────
// game_titles contient les jeux de l'utilisateur ET les titres freres
// decouverts dans les collections. Seuls les premiers sont sa bibliotheque.
const TITLES = [
  { id: "t1", igdb_id: 1, name: "Civilization VI", steam_appid: 289070, franchise_id: "f1", genres: ["Strategy"], time_to_beat_minutes: 3000 },
  { id: "t2", igdb_id: 2, name: "Civ VI: Babylon Pack", steam_appid: null, franchise_id: "f1", genres: ["Strategy"] },
  { id: "t3", igdb_id: 3, name: "Silksong", steam_appid: null, franchise_id: "f2", genres: ["Platform"] },
  { id: "t4", igdb_id: 4, name: "Mass Effect 2", steam_appid: 24980, franchise_id: "f3", genres: ["RPG"] },
  // t5 : titre avec steam_appid mais SANS entree dans SNAP. Scenario reel = jeu
  // achete hier, appid rempli dans IGDB avant que le pipeline de snapshot
  // n'ait couru. Le code doit le garder ET lui mettre minutes: 0, jamais NaN.
  { id: "t5", igdb_id: 5, name: "Acheté hier", steam_appid: 111111, franchise_id: "f4", genres: [] },
];
const PROGRESS = [
  { title_id: "t3", status: "wishlist", rating: null, platform: null },
  { title_id: "t4", status: "finished", rating: 92, platform: "PC" },
];
const SNAP = [
  { appid: 289070, playtime_forever_minutes: 6000, playtime_2weeks_minutes: 0 },
  { appid: 24980, playtime_forever_minutes: 1400, playtime_2weeks_minutes: 120 },
  { appid: 999999, playtime_forever_minutes: 50, playtime_2weeks_minutes: 0 },
];

const lib = V.buildLibrary(TITLES, PROGRESS, SNAP);
check("bibliotheque = steam_appid OU progress, jamais les freres de collection",
      lib.map(c => c.t.id).sort(), ["t1", "t3", "t4", "t5"]);
check("le DLC sans appid ni progress est exclu",
      lib.some(c => c.t.id === "t2"), false);
check("les heures Steam sont jointes par appid",
      lib.find(c => c.t.id === "t1").minutes, 6000);
check("un titre sans appid n'a pas d'heures",
      lib.find(c => c.t.id === "t3").minutes, 0);
check("heures 14 jours jointes",
      lib.find(c => c.t.id === "t4").minutes2w, 120);
check("un appid Steam sans titre IGDB n'invente pas de carte",
      lib.some(c => c.minutes === 50), false);
check("titre avec appid mais sans snapshot = 0 minutes",
      lib.find(c => c.t.id === "t5").minutes, 0);

// ── statusOf : declare par l'utilisateur, jamais deduit ──────
check("statut declare gagne", V.statusOf(lib.find(c => c.t.id === "t4")), "finished");
check("statut wishlist", V.statusOf(lib.find(c => c.t.id === "t3")), "wishlist");
// 6000 minutes de jeu ne suffisent PAS a declarer « fini » : Steam ne sait pas.
check("jeu joue mais non declare => non qualifie",
      V.statusOf(lib.find(c => c.t.id === "t1")), "unqualified");
check("libelle de statut", V.STATUS_LABELS.dropped, "Lâché");

// ── tri ──────────────────────────────────────────────────────
check("tri par heures decroissantes",
      V.sortLibrary(lib, "hours").map(c => c.t.id), ["t1", "t4", "t5", "t3"]);
check("tri par nom",
      V.sortLibrary(lib, "name").map(c => c.t.id), ["t5", "t1", "t4", "t3"]);
check("tri par note, non notes en dernier",
      V.sortLibrary(lib, "rating").map(c => c.t.id), ["t4", "t5", "t1", "t3"]);

// « A jouer » : l'ordre d'ouverture de l'onglet.
const AJOUER = [
  { t: { id: "petit", name: "Petit" }, prog: null, minutes: 30 },
  { t: { id: "gros", name: "Gros" }, prog: null, minutes: 900 },
  { t: { id: "fini", name: "Fini" }, prog: { status: "finished" }, minutes: 5000 },
  { t: { id: "lache", name: "Lache" }, prog: { status: "dropped" }, minutes: 9000 },
  { t: { id: "envie-ancienne", name: "Ancienne", first_release_date: "2020-01-01", release_precision: "day" }, prog: { status: "wishlist", updated_at: "2026-08-13T10:00:00Z" }, minutes: 0 },
  { t: { id: "envie-a-venir", name: "Bientot", first_release_date: "2027-03-01", release_precision: "month" }, prog: { status: "wishlist", updated_at: "2026-11-20T10:00:00Z" }, minutes: 0 },
  { t: { id: "envie-annulee", name: "Annulee", first_release_date: "2027-03-01", release_precision: "month", igdb_status: "cancelled" }, prog: { status: "wishlist", updated_at: "2026-11-21T10:00:00Z" }, minutes: 0 },
  { t: { id: "envie-b", name: "Beta", first_release_date: "2020-01-01", release_precision: "day" }, prog: { status: "wishlist", updated_at: "2026-09-15T18:00:00Z" }, minutes: 0 },
  { t: { id: "envie-a", name: "Alpha", first_release_date: "2020-01-01", release_precision: "day" }, prog: { status: "wishlist", updated_at: "2026-09-15T09:00:00Z" }, minutes: 0 },
  { t: { id: "cours-hier", name: "Z" }, prog: { status: "playing" }, minutes: 10, minutes2w: 60 },
  { t: { id: "cours-avant", name: "A" }, prog: { status: "playing" }, minutes: 800, lastDay: "2026-10-01" },
].map((c) => ({ minutes2w: 0, lastDay: null, ...c }));
check("tri a jouer : en cours, envies (jour, puis nom), envies pas sorties, sans etat par heures, finis, laches et envies annulees a la fin",
      V.sortLibrary(AJOUER, "play", "2026-11-24").map(c => c.t.id),
      ["cours-hier", "cours-avant", "envie-a", "envie-b", "envie-ancienne", "envie-a-venir", "gros", "petit", "lache", "fini", "envie-annulee"]);

// ── recherche locale ─────────────────────────────────────────
check("recherche insensible a la casse", V.matchesQuery(lib.find(c => c.t.id === "t1"), "civ"), true);
check("recherche insensible aux accents",
      V.matchesQuery({ t: { name: "Pokémon" }, prog: null }, "pokemon"), true);
check("recherche vide accepte tout", V.matchesQuery(lib[0], "   "), true);
check("recherche qui ne matche pas", V.matchesQuery(lib.find(c => c.t.id === "t1"), "zelda"), false);
// Des mots, pas un bout de texte exact : l'ordre, la ponctuation et les marques
// de Steam ne comptent pas.
check("recherche : mots dans n'importe quel ordre", V.nameMatches("Le Chant du Lac : Carillon d'Hiver", "carillon lac"), true);
check("recherche : ponctuation ignoree", [V.nameMatches("Capitaine Roue-Vent", "roue vent"), V.nameMatches("Capitaine Roue-Vent", "rouevent")], [true, true]);
check("recherche : « & » et « and » se valent", V.nameMatches("Lune & Marée", "lune and maree"), true);
check("recherche : marque deposee ignoree", V.nameMatches("GRANDE OURSE™ Duel : Arène™", "ourse duel"), true);
check("recherche : tous les mots doivent y etre", V.nameMatches("Lune Rouge", "lune bleue"), false);
check("recherche : un mot court n'enjambe pas deux mots", V.nameMatches("Lune Rouge", "nero"), false);
// Un numero s'ecrit en chiffres au clavier, souvent en romain dans le titre.
check("recherche : le numero, dans les deux ecritures",
      [["Lune Rouge III", "lune 3"], ["Lune Rouge 3", "lune iii"], ["Lune Rouge III", "lune 2"], ["Lune Rouge XIV", "14"]].map(([n, q]) => V.nameMatches(n, q)),
      [true, true, false, true]);
check("recherche : une lettre tapee n'est pas qu'un numero", V.nameMatches("Vallée", "v"), true);

// ── jeux Steam hors bibliotheque ─────────────────────────────
// La synchronisation n'ajoute que les jeux lances : les autres se disent, sans carte.
check("steam : ni en bibliotheque, ni marque dans le nom, par nom",
      V.steamOnly([
        { appid: 289070, name: "Deja la", snapshot_date: "2026-11-24", playtime_forever_minutes: 100 },
        { appid: 5, name: "Zeta™", snapshot_date: "2026-11-24", playtime_forever_minutes: 0 },
        { appid: 6, name: "Outil", snapshot_date: "2026-11-24", playtime_forever_minutes: 90 },
        { appid: 7, name: "Vieux releve", snapshot_date: "2026-11-23", playtime_forever_minutes: 0 },
      ], lib),
      [{ name: "Outil", minutes: 90 }, { name: "Zeta", minutes: 0 }]);
check("steam : pas de releve", V.steamOnly(null, lib), []);

// ── filtre par statut ────────────────────────────────────────
check("filtre sur un statut",
      V.filterByStatus(lib, ["finished"]).map(c => c.t.id), ["t4"]);
check("filtre vide = tout",
      V.filterByStatus(lib, []).length, 4);

// ── rail « A venir » ─────────────────────────────────────────
const RELEASES = [
  { id: "r1", title_id: "t3", franchise_id: "f2", title: "À venir : Silksong", event_date: "2026-09-04", acknowledged: false },
  { id: "r2", title_id: "t2", franchise_id: "f1", title: "À venir : Babylon", event_date: null, acknowledged: false },
  { id: "r3", title_id: "t1", franchise_id: "f1", title: "Sorti : Civ VI", event_date: "2016-10-21", acknowledged: true },
];
const BY_ID = Object.fromEntries(TITLES.map(t => [t.id, t]));
const FR = { f1: { id: "f1", name: "Civilization" }, f2: { id: "f2", name: "Hollow Knight" } };
const up = V.buildUpcoming(RELEASES, BY_ID, FR);
check("les evenements acquittes sortent du rail", up.map(i => i.id), ["r1", "r2"]);
check("les dates connues passent avant les inconnues", up[0].id, "r1");
check("le rail porte le nom de la licence", up[0].licence, "Hollow Knight");
check("le rail porte le nom du jeu, pas le libelle d'evenement", up[0].name, "Silksong");

// Repli quand title_id ne resout pas (ligne heritee, ou ecrite par un client
// qui n'a pas encore recharge le JS). Il doit retirer les libelles CONNUS et
// rien d'autre : un nom legitime contenant « : » ne doit pas etre ampute.
const orphan = (title) => V.buildUpcoming(
  [{ id: "r9", title_id: "inconnu", franchise_id: "f1", title, acknowledged: false }], {}, FR)[0].name;
check("repli : le prefixe herite est retire", orphan("À venir : Black Myth: Zhong Kui"), "Black Myth: Zhong Kui");
check("repli : les 3 autres libelles aussi", [orphan("Sorti : Civ VI"), orphan("Annulé : X"), orphan("Date annoncée : Y")], ["Civ VI", "X", "Y"]);
check("repli : un nom avec deux-points reste entier", orphan("Persona 5 : Royal"), "Persona 5 : Royal");
check("repli : un nom deja nu est rendu tel quel", orphan("Silksong"), "Silksong");

// ── libelles ─────────────────────────────────────────────────
check("heures : moins d'une heure", V.playtimeLabel(45), "45\u00a0min");
check("heures : les minutes comptent sous dix heures", [V.playtimeLabel(390), V.playtimeLabel(258), V.playtimeLabel(65)], ["6\u00a0h\u00a030", "4\u00a0h\u00a018", "1\u00a0h\u00a005"]);
check("heures : pas de minutes nulles", V.playtimeLabel(120), "2\u00a0h");
check("heures : arrondi au-dela", V.playtimeLabel(6045), "101\u00a0h");
check("heures : les milliers s'ecartent", [V.playtimeLabel(59940), V.playtimeLabel(72000), V.playtimeLabel(600)], ["999\u00a0h", "1\u202f200\u00a0h", "10\u00a0h"]);
check("heures : zero", V.playtimeLabel(0), "0\u00a0min");
check("un jeu sans etat se dit « Non classé »", V.STATUS_LABELS.unqualified, "Non classé");

// ── suggestion « tu y as joué » ──────────────────────────────
// Steam suggere, l'utilisateur declare : on ne fait que proposer.
const quinzaine = (id, prog, lastDay) => ({ t: { id }, prog, minutes2w: 60, lastDay });
check("suggere un jeu joue recemment et non classe",
      V.suggestPlaying([quinzaine("neuf", null, null), quinzaine("deja", { status: "playing" }, "2026-11-20"), { t: { id: "repos" }, prog: null, minutes2w: 0 }]).map(c => c.t.id), ["neuf"]);
// Sans cette regle, un jeu fini puis relance etait redemande a chaque ouverture
// de « Classer », meme juste apres avoir repondu « Fini ».
check("un jeu deja classe n'est redemande que s'il a ete relance APRES",
      V.suggestPlaying([
        quinzaine("relance", { status: "finished", updated_at: "2026-11-18T20:00:00Z" }, "2026-11-20"),
        quinzaine("repondu", { status: "finished", updated_at: "2026-11-20T21:00:00Z" }, "2026-11-20"),
        quinzaine("jour-inconnu", { status: "dropped", updated_at: "2026-11-01T21:00:00Z" }, null),
      ]).map(c => c.t.id), ["relance"]);

// Le releve date une soiree du lendemain : « Fini » repondu le soir meme n'est pas une relance.
check("fini le soir de sa derniere partie : pas redemande le lendemain, mais redemande s'il est relance",
      ["2026-11-21", "2026-11-22"].map((day) => V.suggestPlaying([quinzaine("soir", { status: "finished", updated_at: "2026-11-20T21:00:00Z" }, day)]).length), [0, 1]);

// ── plateforme : ou TU possedes le jeu, pas ou il existe ─────
// Piege ecarte volontairement : game_titles.platforms (IGDB) liste les
// plateformes ou le jeu EXISTE. Filtrer dessus afficherait sous « Switch »
// des jeux possedes sur Steam qui sortent aussi sur Switch : une reponse a
// une question que personne ne pose. La declaration de l'utilisateur fait
// foi, l'appartenance Steam sert de repli.
const pcSteam   = { t: { id: "p1", steam_appid: 620, platforms: ["PC (Microsoft Windows)", "Nintendo Switch"] }, prog: null };
const switchDec = { t: { id: "p2", steam_appid: null, platforms: ["Nintendo Switch"] }, prog: { platform: "Switch" } };
const steamMaisJoueSwitch = { t: { id: "p3", steam_appid: 42, platforms: [] }, prog: { platform: "Switch" } };
const inconnu   = { t: { id: "p4", steam_appid: null, platforms: ["PlayStation 5"] }, prog: { status: "wishlist" } };

check("appartenance Steam => PC", V.platformOf(pcSteam), "PC");
check("plateforme declaree respectee", V.platformOf(switchDec), "Switch");
// L'utilisateur peut posseder sur Steam et jouer sur Switch : sa declaration gagne.
check("declaration prime sur l'appartenance Steam", V.platformOf(steamMaisJoueSwitch), "Switch");
check("ni appartenance ni declaration => inconnu", V.platformOf(inconnu), null);
// Un jeu qui EXISTE sur PS5 mais que rien ne rattache a PS5 n'y est pas classe.
check("les plateformes IGDB ne classent jamais", V.platformOf(inconnu) === "PlayStation", false);

const parPlateforme = [pcSteam, switchDec, steamMaisJoueSwitch, inconnu];
check("filtre sur une plateforme",
      V.filterByPlatform(parPlateforme, ["Switch"]).map(c => c.t.id), ["p2", "p3"]);
check("filtre sur plusieurs plateformes",
      V.filterByPlatform(parPlateforme, ["PC", "Switch"]).map(c => c.t.id), ["p1", "p2", "p3"]);
check("filtre vide = tout", V.filterByPlatform(parPlateforme, []).length, 4);
check("les non classes ne sortent sous aucune plateforme",
      V.filterByPlatform(parPlateforme, ["PC", "PlayStation", "Xbox", "Switch"]).map(c => c.t.id),
      ["p1", "p2", "p3"]);

// ── isUpcoming : replique de pipelines/igdb_map.py::is_upcoming ──────
// MEMES CAS que tests/test_igdb_map.py, volontairement. Les deux
// implementations ecrivent game_releases (le pipeline chaque nuit, le front a
// l'ajout d'un jeu) : si elles divergent, le rail affichera une chose et le
// Brief une autre. Toute modification de l'une doit se refleter ici.
const TODAY = "2026-08-13";
const ttl = (id, over) => Object.assign(
  { igdb_id: id, name: `Jeu ${id}`, igdb_status: "released", first_release_date: null }, over || {});

check("date future + statut released => a venir",
      V.isUpcoming(ttl(1, { first_release_date: "2027-05-01" }), TODAY), true);
check("date passee => pas a venir",
      V.isUpcoming(ttl(2, { first_release_date: "2011-05-01" }), TODAY), false);
check("date du jour => pas a venir (deja sorti)",
      V.isUpcoming(ttl(3, { first_release_date: TODAY }), TODAY), false);
check("cancelled => jamais a venir",
      V.isUpcoming(ttl(4, { igdb_status: "cancelled", first_release_date: "2027-05-01" }), TODAY), false);
check("delisted => jamais a venir", V.isUpcoming(ttl(5, { igdb_status: "delisted" }), TODAY), false);
check("offline => jamais a venir", V.isUpcoming(ttl(6, { igdb_status: "offline" }), TODAY), false);
check("sans date + hypes suffisants => a venir",
      V.isUpcoming(ttl(7, { hypes: 64 }), TODAY), true);
check("sans date + hypes faibles => pas a venir", V.isUpcoming(ttl(8, { hypes: 3 }), TODAY), false);
check("sans date + hypes absents => pas a venir", V.isUpcoming(ttl(9), TODAY), false);
// Cas reel : IGDB laisse status a NULL sur la majorite de son catalogue. Le
// front ecrit alors null la ou le pipeline ecrit « released » : la date doit
// decider dans les deux cas.
check("statut absent => la date decide quand meme",
      V.isUpcoming({ igdb_id: 10, first_release_date: "2027-01-01" }, TODAY), true);

// ── titleRow : les colonnes de game_titles ───────────────────────────
const igdbGame = {
  id: 366896, name: "Fire Emblem: Fortune's Weave", slug: "fire-emblem-fortunes-weave",
  summary: "…", cover_url: "https://images.igdb.com/x.jpg", genres: ["Tactical"],
  platforms: ["Nintendo Switch 2"], igdb_status: "released",
  first_release_date: "2026-09-17", release_human: "Sep 17, 2026",
  release_precision: "day", hypes: 36, collection_id: 303,
};
const row = V.titleRow(igdbGame, "f-abc");
check("titleRow rattache la franchise", row.franchise_id, "f-abc");
check("titleRow porte l'igdb_id", row.igdb_id, 366896);
check("titleRow porte la precision", row.release_precision, "day");
check("titleRow porte les hypes", row.hypes, 36);
// collection_id n'est PAS une colonne de game_titles : l'y envoyer ferait
// echouer l'insert PostgREST en 400.
check("titleRow n'emet pas de colonne inconnue",
      Object.keys(row).sort().join(","),
      "cover_url,first_release_date,franchise_id,genres,hypes,igdb_id,igdb_status,name," +
      "platforms,release_human,release_precision,slug,summary");
check("titleRow sans hypes => null", V.titleRow({ id: 1, name: "X" }, "f").hypes, null);
check("titleRow sans genres => tableau vide", V.titleRow({ id: 1, name: "X" }, "f").genres, []);

// ── announcedRows : les lignes game_releases ─────────────────────────
const saved = [
  { id: "s1", igdb_id: 1, franchise_id: "f1", name: "Wolverine", igdb_status: "released", first_release_date: "2027-05-01" },
  { id: "s2", igdb_id: 2, franchise_id: "f1", name: "Vieux", igdb_status: "released", first_release_date: "2011-05-01" },
  { id: "s3", igdb_id: 3, franchise_id: "f1", name: "Annule", igdb_status: "cancelled", first_release_date: "2027-01-01" },
];
const ann = V.announcedRows(saved, TODAY);
check("announcedRows ne retient que ce qui est a venir", ann.map(r => r.title_id), ["s1"]);
check("announcedRows type d'evenement", ann[0].event_type, "announced");
// Libelle identique a upcoming_events() cote pipeline : c'est ce qui garantit
// que le sync de la nuit retombe sur la meme ligne (UNIQUE title_id,event_type)
// au lieu d'en creer une seconde. Le nom nu depuis le 2026-08-19 : le type
// d'evenement vit dans event_type, le repeter en francais dans title le
// dupliquait a l'ecran a cote de son propre tag.
check("announcedRows libelle = le nom nu", ann[0].title, "Wolverine");
check("announcedRows porte la date", ann[0].event_date, "2027-05-01");
check("announcedRows porte la franchise", ann[0].franchise_id, "f1");
check("announcedRows sur liste vide", V.announcedRows([], TODAY), []);
// Une ligne sans id de base ne peut pas etre referencee par game_releases :
// l'ecrire produirait un title_id null, donc un evenement orphelin que le rail
// afficherait sans jamais pouvoir le resoudre.
check("announcedRows ignore un titre non enregistre",
      V.announcedRows([{ igdb_id: 9, franchise_id: "f1", name: "Pas sauve", first_release_date: "2027-05-01" }], TODAY), []);

// ── mergeById : etat local du panel ──────────────────────────────────
check("mergeById ajoute les lignes inedites",
      V.mergeById([{ id: "a", n: 1 }], [{ id: "b", n: 2 }]).map(r => r.id), ["a", "b"]);
// Un upsert renvoie aussi les lignes deja presentes : concatener creerait un
// doublon dans la bibliotheque et dans le rail.
check("mergeById ne duplique pas une ligne connue",
      V.mergeById([{ id: "a", n: 1 }], [{ id: "a", n: 9 }]).length, 1);
check("mergeById garde la valeur la plus fraiche",
      V.mergeById([{ id: "a", n: 1 }], [{ id: "a", n: 9 }])[0].n, 9);
check("mergeById fusionne au lieu de remplacer",
      V.mergeById([{ id: "a", n: 1, keep: true }], [{ id: "a", n: 9 }])[0].keep, true);
check("mergeById tolere un etat local nul", V.mergeById(null, [{ id: "a" }]).map(r => r.id), ["a"]);
check("mergeById ignore une ligne sans id", V.mergeById([], [{ n: 1 }]), []);

// ── dates de sortie : la precision IGDB, en francais ─────────────────
// Encodages releves en base le 2026-11-24 : « Mar 2016 » = 2016-03-01,
// « Q1 2023 » = 2023-03-31, « 2026 » = 2026-12-31 (ou 1995-01-01 quand seule
// first_release_date est connue). Le libelle anglais d'IGDB ne s'affiche plus.
check("date au jour", V.formatRelease("2026-09-17", "day"), "17 sept. 2026");
check("le premier du mois prend l'ordinal", V.formatRelease("2026-11-01", "day"), "1er nov. 2026");
check("date au mois", V.formatRelease("2016-03-01", "month"), "mars 2016");
check("date au trimestre (fin de trimestre)", V.formatRelease("2023-03-31", "quarter"), "T1 2023");
check("date au trimestre (debut de trimestre)", V.formatRelease("2027-04-01", "quarter"), "T2 2027");
check("date a l'annee (31 decembre)", V.formatRelease("2026-12-31", "year"), "2026");
check("date a l'annee (1er janvier)", V.formatRelease("1995-01-01", "year"), "1995");
check("tbd => pas de date inventee", V.formatRelease("2026-12-31", "tbd"), null);
check("sans date => null", V.formatRelease(null, "day"), null);
check("precision inconnue => lue au jour", V.formatRelease("2026-09-04", null), "4 sept. 2026");

check("fin de periode : jour", V.releasePeriodEnd("2026-11-05", "day"), "2026-11-05");
check("fin de periode : mois", V.releasePeriodEnd("2016-03-01", "month"), "2016-03-31");
check("fin de periode : fevrier bissextile", V.releasePeriodEnd("2028-02-01", "month"), "2028-02-29");
check("fin de periode : trimestre encode en fin", V.releasePeriodEnd("2023-03-31", "quarter"), "2023-03-31");
check("fin de periode : trimestre encode en debut", V.releasePeriodEnd("2023-01-01", "quarter"), "2023-03-31");
check("fin de periode : annee encodee au 1er janvier", V.releasePeriodEnd("1995-01-01", "year"), "1995-12-31");
check("fin de periode : tbd", V.releasePeriodEnd("2026-12-31", "tbd"), null);
check("fin de periode : sans date", V.releasePeriodEnd(null, "day"), null);

const AUJ = "2026-11-24";
check("compte a rebours : jour J", V.releaseCountdown("2026-11-24", "day", AUJ), "aujourd'hui");
check("compte a rebours : demain", V.releaseCountdown("2026-11-25", "day", AUJ), "demain");
check("compte a rebours : dans N jours", V.releaseCountdown("2026-12-06", "day", AUJ), "dans 12 jours");
check("compte a rebours : passage de mois", V.releaseCountdown("2026-12-01", "day", AUJ), "dans 7 jours");
check("compte a rebours : passe => rien", V.releaseCountdown("2026-11-05", "day", AUJ), null);
check("compte a rebours : trop loin => rien", V.releaseCountdown("2027-02-16", "day", AUJ), null);
// « mars 2027 » n'a pas de jour : pas de compte a rebours invente.
check("compte a rebours : date approximative => rien", V.releaseCountdown("2026-12-31", "year", AUJ), null);
check("jours entre deux dates", V.daysBetween("2026-11-23", "2026-11-24"), 1);
check("jours entre deux dates : annee bissextile", V.daysBetween("2028-02-28", "2028-03-01"), 2);
check("jours entre deux dates : manquante", V.daysBetween(null, AUJ), null);

// ── releve Steam : le plus recent, pas celui du jour ─────────────────
// Le cron de 05:30 UTC passe entre 13 h et 16 h UTC en novembre 2026 : le
// matin, le releve du jour n'existe pas encore.
const SNAPS = [
  { appid: 1, snapshot_date: "2026-11-22", playtime_forever_minutes: 10 },
  { appid: 1, snapshot_date: "2026-11-23", playtime_forever_minutes: 70 },
  { appid: 2, snapshot_date: "2026-11-23", playtime_forever_minutes: 5 },
];
check("releve le plus recent : sa date", V.latestSnapshot(SNAPS).date, "2026-11-23");
check("releve le plus recent : ses seules lignes",
      V.latestSnapshot(SNAPS).rows.map(r => r.playtime_forever_minutes), [70, 5]);
check("releve le plus recent : rien en base", V.latestSnapshot([]), { date: null, rows: [] });
check("releve le plus recent : lignes sans date gardees telles quelles",
      V.latestSnapshot([{ appid: 3 }]).rows.length, 1);

// ── fenetre des stats quotidiennes : tout le cumul annuel ────────────
// L'ancienne limite de 180 lignes perdait les premiers mois de l'annee dans
// « Heures de jeu », des que l'historique depassait 180 jours.
check("fenetre des stats : depuis le 1er janvier en fin d'annee", V.statsWindowStart(AUJ), "2025-12-29");
check("fenetre des stats : 90 jours du graphique en debut d'annee",
      V.statsWindowStart("2026-02-10", 90), "2025-11-10");
check("fenetre des stats : fenetre plus longue que l'annee", V.statsWindowStart(AUJ, 400), "2025-10-20");
for (const today of ["2027-01-01", "2027-01-04", "2027-02-17"]) {
  // Une heure par jour, sans exception : aucune semaine passee ne peut en valoir moins de sept.
  const from = V.statsWindowStart(today, 90), rows = [];
  for (let t = Date.parse(from); t <= Date.parse(today); t += 86400000) rows.push({ stat_date: new Date(t).toISOString().slice(0, 10), total_playtime_minutes: 60 });
  check(`fenetre des stats : au ${today}, chaque semaine passee est entiere`, [...new Set(V.weeklyPlay(rows, today).slice(0, -1).map((w) => w.minutes))], [420]);
}
check("fenetre des stats : date illisible", V.statsWindowStart("hier"), null);

// ── rail « A venir » date du jour ────────────────────────────────────
const UT = {
  u1: { id: "u1", name: "Sorti le 5", first_release_date: "2026-11-05", release_precision: "day", igdb_status: "released" },
  u2: { id: "u2", name: "Jour J", first_release_date: "2026-11-24", release_precision: "day", igdb_status: "released" },
  u3: { id: "u3", name: "Cette annee", first_release_date: "2026-12-31", release_precision: "year", igdb_status: "released" },
  u4: { id: "u4", name: "Ce mois-ci", first_release_date: "2026-11-01", release_precision: "month", igdb_status: "released" },
  u5: { id: "u5", name: "T3 passe", first_release_date: "2026-09-30", release_precision: "quarter", igdb_status: "released" },
  u6: { id: "u6", name: "Annule", first_release_date: "2027-03-01", release_precision: "day", igdb_status: "cancelled" },
  u7: { id: "u7", name: "Sans date", first_release_date: null, release_precision: "tbd", igdb_status: "released", hypes: 64 },
  u8: { id: "u8", name: "Licence lachee", first_release_date: "2027-01-10", release_precision: "day", igdb_status: "released" },
  u9: { id: "u9", name: "Bientot", first_release_date: "2026-12-06", release_precision: "day", igdb_status: "released" },
};
const UF = {
  suivie: { id: "suivie", name: "Licence suivie", watched: true },
  lachee: { id: "lachee", name: "Licence lachee", watched: false },
};
const UR = [
  { id: "e1", title_id: "u1", franchise_id: "suivie", event_type: "announced", event_date: "2026-11-05", acknowledged: false },
  { id: "e2", title_id: "u2", franchise_id: "suivie", event_type: "released", event_date: "2026-11-24", acknowledged: false },
  { id: "e3", title_id: "u3", franchise_id: "suivie", event_type: "announced", event_date: "2026-12-31", acknowledged: false },
  { id: "e4", title_id: "u4", franchise_id: "suivie", event_type: "announced", event_date: "2026-11-01", acknowledged: false },
  { id: "e5", title_id: "u5", franchise_id: "suivie", event_type: "announced", event_date: "2026-09-30", acknowledged: false },
  { id: "e6", title_id: "u6", franchise_id: "suivie", event_type: "announced", event_date: "2027-03-01", acknowledged: false },
  { id: "e7", title_id: "u7", franchise_id: "suivie", event_type: "announced", event_date: null, acknowledged: false },
  { id: "e8", title_id: "u8", franchise_id: "lachee", event_type: "announced", event_date: "2027-01-10", acknowledged: false },
  { id: "e9", title_id: "u9", franchise_id: "suivie", event_type: "date_announced", event_date: "2026-12-06", acknowledged: false },
  { id: "e9b", title_id: "u9", franchise_id: "suivie", event_type: "announced", event_date: null, acknowledged: false },
  { id: "e10", title_id: "u3", franchise_id: "suivie", event_type: "cancelled", event_date: null, acknowledged: false },
  { id: "e11", title_id: "inconnu", franchise_id: "suivie", event_type: "announced", event_date: "2026-01-01", acknowledged: false },
];
const rail = V.buildUpcoming(UR, UT, UF, AUJ);
check("rail date : ordre et contenu (passes, annules, licences lachees exclus)",
      rail.map(i => i.titleId), ["u2", "u4", "u9", "u3", "u7"]);
check("rail date : un titre a deux evenements n'apparait qu'une fois",
      rail.find(i => i.titleId === "u9").eventIds, ["e9", "e9b"]);
check("rail date : relance depuis, un jeu perd l'annonce de son annulation",
      rail.find(i => i.titleId === "u3").eventIds, ["e3"]);
check("rail date : jour J", rail.find(i => i.titleId === "u2").countdown, "aujourd'hui");
check("rail date : compte a rebours", rail.find(i => i.titleId === "u9").countdown, "dans 12 jours");
check("rail date : libelle au mois", rail.find(i => i.titleId === "u4").when, "novembre 2026");
check("rail date : libelle a l'annee", rail.find(i => i.titleId === "u3").when, "2026");
check("rail date : pas de compte a rebours sur une annee", rail.find(i => i.titleId === "u3").countdown, null);
check("rail date : sans date => pas de libelle", rail.find(i => i.titleId === "u7").when, null);
// Sans `today`, les appels d'avant le 2026-11-24 gardent leur comportement
// sur les dates ; les statuts terminaux et les licences lachees sortent quand meme.
const railSansDate = V.buildUpcoming(UR, UT, UF);
check("rail sans date du jour : les dates passees restent",
      railSansDate.some(i => i.titleId === "u1") && railSansDate.some(i => i.titleId === "inconnu"), true);
check("rail sans date du jour : statut terminal et licence lachee sortent quand meme",
      railSansDate.some(i => i.titleId === "u6" || i.titleId === "u8"), false);
check("rail sans date du jour : pas de compte a rebours", railSansDate.every(i => i.countdown === null), true);

{
  // Lue par Mes jeux et par le Brief : ce qui est retire, annule ou sans date.
  const LUNE = { id: "a", name: "Lune Rouge", first_release_date: "2026-12-10", release_precision: "day", igdb_status: "released" };
  const dit = (id, event_type, more) => ({ id, title_id: "a", franchise_id: "suivie", event_type, event_date: "2026-12-10", detected_at: "2026-11-20T08:40:00+00:00", acknowledged: false, ...more });
  const lu = (rows, titre, jour = AUJ) => V.buildUpcoming([...rows, { ...dit("z", "announced"), title_id: "b" }], { a: { ...LUNE, ...titre }, b: { ...LUNE, id: "b", name: "Autre" } }, UF, jour)
    .map(i => [i.name, V.releaseLine(i, jour)]);
  const autre = ["Autre", "10\u00a0déc., dans 16 jours"], vu = dit("1", "announced", { acknowledged: true }), annulation = dit("4", "cancelled", { event_date: null });
  check("retire : le jeu entier, l'annonce suivante ne le ramene pas",
        [lu([vu, dit("2", "date_announced")]), lu([dit("3", "released"), dit("2", "date_announced"), vu])], [[autre], [autre]]);
  check("annule : en tete, une fois, sans sa date", lu([dit("1", "announced"), dit("2", "date_announced"), annulation], { igdb_status: "cancelled" }), [["Lune Rouge", "Annulé"], autre]);
  check("annule : trente jours, puis plus rien",
        ["2026-12-20", "2026-12-21"].map(jour => lu([dit("1", "announced"), annulation], { igdb_status: "cancelled" }, jour).length), [1, 0]);
  check("annule : ni un jeu deja retire, ni une licence qu'on ne suit plus, ni un jeu qui n'y a jamais ete annonce",
        [[vu, annulation], [dit("1", "announced"), annulation].map(r => ({ ...r, franchise_id: "lachee" })), [annulation]].map(rows => lu(rows, { igdb_status: "cancelled" })), [[autre], [autre], [autre]]);
  check("date perdue : celle de l'annonce ne vaut plus rien", lu([dit("2", "date_announced")], { first_release_date: null, release_precision: "tbd" }), [autre, ["Lune Rouge", "Date inconnue"]]);
}

// ── suggestions de tri ───────────────────────────────────────────────
const card = (id, over, prog) => Object.assign(
  { t: { id, name: id, steam_appid: 1, time_to_beat_minutes: null }, prog: prog || null, minutes: 0, minutes2w: 0 },
  over || {});
const withTtb = (c, ttb) => { c.t.time_to_beat_minutes = ttb; return c; };
const SUG = [
  withTtb(card("presque", { minutes: 800 }), 1000),                          // 80 % => presque fini
  withTtb(card("lache", { minutes: 300 }), 1000),                            // 30 %, 5 h, pas relance
  withTtb(card("court-fini", { minutes: 300 }), 400),                        // 75 % d'un jeu court
  card("sans-duree", { minutes: 120 }),                                      // 2 h, duree inconnue
  card("relance", { minutes: 120, minutes2w: 30 }),                          // joue ces 14 jours
  withTtb(card("deja-fini", { minutes: 900 }, { status: "finished" }), 1000),
  withTtb(card("aberrant", { minutes: 70000 }), 90395),                      // duree IGDB absurde
  card("effleure", { minutes: 30 }),                                         // moins d'une heure
  card("long", { minutes: 700 }),                                            // plus de 10 h
];
check("presque fini : 70 % de la duree, sans statut",
      V.suggestAlmostDone(SUG).map(c => c.t.id), ["presque", "court-fini"]);
check("lache : 1 a 10\u00a0h, pas relance, pas presque fini",
      V.suggestDropped(SUG).map(c => c.t.id), ["lache", "sans-duree"]);
check("en cours : joue ces 14 jours", V.suggestionCards(SUG, "playing").map(c => c.t.id), ["relance"]);
check("suggestion inconnue => rien", V.suggestionCards(SUG, "autre"), []);
check("ordre des suggestions", V.SUGGESTIONS.map(s => s.key), ["playing", "almost", "dropped"]);
check("duree aberrante ignoree", V.ttbOf(SUG.find(c => c.t.id === "aberrant")), null);
check("duree nulle ignoree", V.ttbOf(card("zero", {}, null)), null);
check("chaque suggestion pose une question et suppose un etat",
      V.SUGGESTIONS.map(s => [s.status, s.ask.endsWith("\u00a0?")]), [["playing", true], ["finished", true], ["dropped", true]]);
check("heures d'un jeu Steam jamais lance", V.cardHoursLabel(card("neuf", { minutes: 0 })), "jamais lancé");
check("heures d'un jeu Steam lance", V.cardHoursLabel(card("lance", { minutes: 390 })), "6\u00a0h\u00a030");
// Le temps de jeu console est inconnu, pas nul.
check("pas d'heures inventees pour un jeu console",
      V.cardHoursLabel({ t: { id: "sw", steam_appid: null }, prog: { status: "finished" }, minutes: 0 }), null);

// Une envie importee de Steam porte un appid sans etre possedee.
check("pas d'heures pour un jeu Steam absent du releve",
      V.cardHoursLabel(card("envie", { minutes: 0, owned: false }, { status: "wishlist" })), null);

// ── bibliotheque : ce que le releve Steam prouve ─────────────────────
// Le releve et les jours joues nomment un jeu par son nom Steam, pas par celui d'IGDB.
const BT = [
  { id: "b1", name: "Alpha", steam_appid: 10, franchise_id: "f", created_at: "2026-01-05T08:00:00+00:00" },
  { id: "b2", name: "Beta", steam_appid: 20, franchise_id: "f", created_at: "2026-01-05T08:00:00+00:00" },
  { id: "b3", name: "Gamma", steam_appid: 30, franchise_id: "f", created_at: "2026-11-24T10:00:00+00:00" },
  { id: "b4", name: "Delta", steam_appid: 40, franchise_id: "f", created_at: "2026-01-05T08:00:00+00:00" },
  { id: "b5", name: "Epsilon", steam_appid: null, franchise_id: "f" },
];
const BS = [
  { appid: 10, name: "Alpha (Steam)", snapshot_date: "2026-11-24", playtime_forever_minutes: 600, playtime_2weeks_minutes: 0 },
];
const BD = [
  { stat_date: "2026-11-02", total_playtime_minutes: 90, top_game_name: "Alpha (Steam)", top_game_minutes: 80 },
  { stat_date: "2026-11-09", total_playtime_minutes: 30, top_game_name: "Alpha (Steam)", top_game_minutes: 30 },
  { stat_date: "2026-11-12", total_playtime_minutes: 0, top_game_name: null, top_game_minutes: 0 },
];
const BP = [{ title_id: "b4", status: "wishlist" }, { title_id: "b5", status: "finished", platform: "Switch" }];
const bib = V.buildLibrary(BT, BP, BS, BD);
const parId = (id) => bib.find(c => c.t.id === id);
// b2 : une envie Steam dont on vient de retirer l'etat. Sans cette regle, elle
// revenait dans la bibliotheque comme un jeu possede.
check("un appid ancien, absent du releve et sans etat, sort de la bibliotheque",
      bib.map(c => c.t.id), ["b1", "b3", "b4", "b5"]);
check("un achat plus recent que le releve reste", !!parId("b3"), true);
check("possede = present au releve", bib.map(c => c.owned), [true, false, false, false]);
check("derniere partie connue, retrouvee par le nom Steam", parId("b1").lastDay, "2026-11-09");
check("sans jour joue : pas de derniere partie", parId("b4").lastDay, null);
check("sans les jours releves : pas de derniere partie", V.buildLibrary(BT, BP, BS)[0].lastDay, null);

const TRI = [
  card("a", { minutes: 900 }), card("b", { minutes: 50, lastDay: "2026-11-09" }),
  card("c", { minutes: 10, minutes2w: 40 }), card("d", { minutes: 70, lastDay: "2026-10-01" }), card("e", { minutes: 80 }),
];
check("tri recent : 14 jours, derniere partie connue, puis nom",
      V.sortLibrary(TRI, "recent").map(c => c.t.id), ["c", "b", "d", "a", "e"]);

// ── licence : dite seulement si le titre ne la porte pas ─────────────
check("licence deja dans le titre", V.licenceBeside("Lune Rouge III", "Lune Rouge"), null);
check("licence : « & » et « and » se valent", V.licenceBeside("Sword and Stone IV", "Sword & Stone"), null);
check("licence : accents et ponctuation ne comptent pas", V.licenceBeside("Éclats: Origines", "Eclats"), null);
check("licence differente du titre", V.licenceBeside("La Derniere Tour", "Lune Rouge"), "Lune Rouge");
// « Ares » n'est pas la licence de « Aresia » : on compare des mots entiers.
check("licence : un bout de mot ne suffit pas", V.licenceBeside("Aresia", "Ares"), "Ares");
check("licence inconnue", [V.licenceBeside("X", null), V.licenceBeside("X", undefined)], [null, null]);

// ── ligne de date d'A venir ──────────────────────────────────────────
const ligne = (date, precision) => V.releaseLine({ date, precision, when: V.formatRelease(date, precision), countdown: V.releaseCountdown(date, precision, AUJ) }, AUJ);
check("sortie : jour J", ligne("2026-11-24", "day"), "Sort aujourd'hui");
check("sortie : proche, sans l'annee en cours", ligne("2026-12-06", "day"), "6\u00a0déc., dans 12 jours");
check("sortie : une autre annee est dite", ligne("2027-06-03", "day"), "3\u00a0juin\u00a02027");
check("sortie : au mois, avec sa majuscule", ligne("2027-02-01", "month"), "Février 2027");
check("sortie : au trimestre et a l'annee", [ligne("2027-03-31", "quarter"), ligne("2027-12-31", "year")], ["T1 2027", "2027"]);
check("sortie : sans date", ligne(null, "tbd"), "Date inconnue");
// Le libelle d'IGDB est en anglais (« TBD ») : il ne s'affiche jamais.
check("sortie : pas de libelle anglais en repli",
      V.buildUpcoming([{ id: "x", title_id: "x1", franchise_id: "f" }], { x1: { id: "x1", name: "X", release_human: "TBD" } }, {}, AUJ)[0].when, null);

// Une date a remarquer : moins de trente jours, au jour ou au mois pres.
const proche = (date, precision) => V.isNear({ date, precision }, AUJ);
check("proche : le jour meme, dans 30 jours, dans 31, hier",
      [proche("2026-11-24", "day"), proche("2026-12-24", "day"), proche("2026-12-25", "day"), proche("2026-11-23", "day")], [true, true, false, false]);
check("proche : au mois, jusqu'a sa fin", [proche("2026-11-01", "month"), proche("2026-12-01", "month")], [true, false]);
check("proche : ni un trimestre, ni une annee, ni une date inconnue",
      [proche("2026-12-31", "quarter"), proche("2026-12-31", "year"), proche(null, "tbd")], [false, false, false]);

// Pas encore sorti A COUP SUR : seule « Envie » est proposee. Au moindre doute,
// les quatre etats, sinon un jeu lance le jour de sa sortie ne se classe pas.
const pasSorti = (date, precision, over) => V.isUnreleased({ first_release_date: date, release_precision: precision, ...over }, AUJ);
check("pas sorti : demain oui, aujourd'hui non, hier non",
      [pasSorti("2026-11-25", "day"), pasSorti("2026-11-24", "day"), pasSorti("2026-11-23", "day")], [true, false, false]);
check("pas sorti : au mois, des que le mois commence on ne sait plus",
      [pasSorti("2026-12-01", "month"), pasSorti("2026-11-01", "month")], [true, false]);
check("pas sorti : au trimestre et a l'annee, pareil",
      [pasSorti("2027-03-31", "quarter"), pasSorti("2026-12-31", "quarter"), pasSorti("2027-12-31", "year"), pasSorti("2026-12-31", "year")], [true, false, true, false]);
check("pas sorti : sans date, l'attente ou la presence dans A venir tranche",
      [pasSorti(null, "tbd", { hypes: 40 }), pasSorti(null, null, { hypes: 2 }), V.isUnreleased({ release_precision: "tbd" }, AUJ, true)], [true, false, true]);
const annule = { first_release_date: "2026-11-05", release_precision: "day", igdb_status: "cancelled" };
check("pas sorti : annule, un jeu d'A venir ne sortira pas ; ailleurs, on a pu y jouer avant",
      [V.isUnreleased(annule, AUJ, true), V.isUnreleased(annule, AUJ)], [true, false]);

// ── la phrase sous le titre ──────────────────────────────────────────
const releve = (jour, ...quinzaine) => (quinzaine.length ? quinzaine : [0]).map((m, i) => ({ appid: i, snapshot_date: jour, playtime_2weeks_minutes: m }));
const jour = (stat_date, total_playtime_minutes, top_game_name) => ({ stat_date, total_playtime_minutes, top_game_name: top_game_name || null, top_game_minutes: total_playtime_minutes });
check("phrase : heures de la quinzaine", V.playHeadline(releve(AUJ, 300, 75), [], AUJ), "6\u00a0h\u00a015 de jeu en 14 jours");
check("phrase : rien joue depuis N jours",
      V.playHeadline(releve(AUJ), [jour("2026-10-15", 40), jour("2026-10-20", 0)], AUJ), "Rien joué sur Steam depuis 40 jours");
check("phrase : un releve d'hier permet encore de l'affirmer",
      V.playHeadline(releve("2026-11-23"), [jour("2026-10-15", 40)], AUJ), "Rien joué sur Steam depuis 40 jours");
check("phrase : partie d'hier, partie du jour",
      [V.playHeadline(releve(AUJ), [jour("2026-11-23", 40)], AUJ), V.playHeadline(releve(AUJ), [jour(AUJ, 40)], AUJ)],
      ["Dernière partie Steam hier", "Dernière partie Steam aujourd'hui"]);
// Vieux de deux jours, le releve ne permet plus d'ecrire « rien joue ».
check("phrase : releve arrete", V.playHeadline(releve("2026-11-19", 390), [jour("2026-11-18", 40)], AUJ), "Relevé Steam arrêté au 19\u00a0nov.");
check("phrase : arret deja dit a l'ecran", V.playHeadline(releve("2026-11-19"), [jour("2026-11-18", 40)], AUJ, true), "Dernière partie relevée le 18\u00a0nov.");
check("phrase : arret deja dit, sans partie connue", V.playHeadline(releve("2026-11-19"), [], AUJ, true), "Relevé Steam arrêté au 19\u00a0nov.");
check("phrase : aucune partie depuis le premier jour releve",
      V.playHeadline(releve(AUJ), [jour("2026-03-09", 0), jour("2026-11-24", 0)], AUJ), "Aucune partie relevée sur Steam depuis le 9\u00a0mars");
check("phrase : ni partie ni historique", V.playHeadline(releve(AUJ), [], AUJ), "Rien joué sur Steam ces 14 derniers jours");
check("phrase : jamais releve", V.playHeadline([], [], AUJ), "Pas encore de relevé Steam");
check("derniere partie : le jour joue le plus recent",
      V.lastPlayed([jour("2026-10-17", 40, "Alpha"), jour("2026-10-20", 0), jour("2026-10-02", 90, "Beta")]),
      { date: "2026-10-17", name: "Alpha", minutes: 40 });
check("derniere partie : aucune", V.lastPlayed([jour("2026-10-20", 0)]), null);
check("jour court : l'annee seulement si elle change, sans coupure possible",
      [V.shortDay("2026-11-01", AUJ), V.shortDay("2025-12-30", AUJ), V.shortDay(null, AUJ)], ["1er\u00a0nov.", "30\u00a0déc.\u00a02025", null]);

// ── a quoi je joue ───────────────────────────────────────────────────
const JEU = [
  card("steam-peu", { minutes2w: 95 }), card("steam-beaucoup", { minutes2w: 390 }, { status: "playing" }),
  card("console", {}, { status: "playing" }), card("fini", { minutes: 900 }, { status: "finished" }), card("repos", { minutes: 40, lastDay: "2026-11-01" }, { status: "playing" }),
];
check("a quoi je joue : la quinzaine d'abord, puis les jeux declares En cours, sans doublon",
      V.nowPlaying(JEU).map(c => c.t.id), ["steam-beaucoup", "steam-peu", "repos", "console"]);
check("a quoi je joue : rien", V.nowPlaying([]), []);

// Ce que le cadran en dit.
const dit = (over, prog) => V.nowLine({ ...card("x", over, prog), owned: true }, AUJ);
check("cadran : la quinzaine, puis le total", dit({ minutes: 1800, minutes2w: 720 }), "12\u00a0h ces 14 jours, 30\u00a0h\u00a0en\u00a0tout");
check("cadran : tout dans la quinzaine, le total ne se repete pas", dit({ minutes: 90, minutes2w: 90 }), "1\u00a0h\u00a030 ces 14 jours");
check("cadran : le dernier lance", dit({ minutes: 1800, lastDay: "2026-10-02" }), "30\u00a0h, dernière partie le\u00a02\u00a0oct.");
check("cadran : declare en cours, sur console ou non",
      [dit({ minutes: 60 }, { status: "playing" }), V.nowLine({ t: { steam_appid: null }, prog: { status: "playing", platform: "Switch" }, minutes: 0, minutes2w: 0 }, AUJ)],
      ["En cours, 1\u00a0h", "En cours sur Switch"]);
check("cadran : en un mot pour les suivants",
      [V.nowLine(card("y", { minutes: 1800, minutes2w: 330 }), AUJ, true), V.nowLine({ t: { steam_appid: null }, prog: { status: "playing", platform: "Switch" }, minutes: 0, minutes2w: 0 }, AUJ, true)],
      ["5\u00a0h\u00a030 ces 14 jours", "Sur Switch"]);

// ── heures par semaine ───────────────────────────────────────────────
// Du lundi au dimanche. Le 24 novembre 2026 est un mardi.
const SEM = V.weeklyPlay([
  { stat_date: "2026-11-04", total_playtime_minutes: 60, top_game_name: "Alpha", top_game_minutes: 60 },
  { stat_date: "2026-11-08", total_playtime_minutes: 100, top_game_name: "Beta", top_game_minutes: 90 },
  { stat_date: "2026-11-16", total_playtime_minutes: 0, top_game_name: null, top_game_minutes: null },
  { stat_date: "2026-11-24", total_playtime_minutes: 30, top_game_name: "Alpha", top_game_minutes: 30 },
], AUJ);
check("semaines : du premier lundi releve a la semaine en cours", SEM.map(w => w.from), ["2026-11-02", "2026-11-09", "2026-11-16", "2026-11-23"]);
// « Pas de releve » (null) n'est pas « rien joue » (0).
check("semaines : total, trou, zero, en cours", SEM.map(w => w.minutes), [160, null, 0, 30]);
check("semaines : le jeu principal", SEM.map(w => w.game), ["Beta", null, null, "Alpha"]);
check("semaines : rien en base", V.weeklyPlay([], AUJ), []);
const jourDe = (stat_date, m) => ({ stat_date, total_playtime_minutes: m });
const phrase = (jours) => V.weeksLine(jours, V.weeklyPlay(jours, AUJ), AUJ);
check("semaines : la phrase", phrase([jourDe("2026-03-09", 0), jourDe("2026-10-05", 480), jourDe("2026-11-20", 1920)]), "40\u00a0h depuis mars, jusqu'à\u00a032\u00a0h\u00a0par\u00a0semaine");
check("semaines : l'annee si ce n'est pas la meme", phrase([jourDe("2025-12-01", 60), jourDe("2026-11-20", 120)]), "3\u00a0h depuis décembre 2025, jusqu'à\u00a02\u00a0h\u00a0par\u00a0semaine");
check("semaines : tout dans la meme semaine", phrase([jourDe("2026-04-01", 0), jourDe("2026-11-20", 300)]), "5\u00a0h depuis avril, en\u00a0une\u00a0seule\u00a0semaine");
check("semaines : rien joue, rien a dire", [phrase([jourDe("2026-11-20", 0)]), phrase([])], [null, null]);
const lundis = (n) => Array.from({ length: n }, (_, i) => ({ from: new Date(Date.UTC(2026, 0, 5 + 7 * i)).toISOString().slice(0, 10) }));
check("reperes : un par mois tant qu'il y en a cinq au plus", V.monthMarks(lundis(9)), [{ at: 0, label: "janv." }, { at: 4, label: "févr." }, { at: 8, label: "mars" }]);
const annee = V.monthMarks(lundis(52));
check("reperes : cinq au plus sur une annee, le dernier mois garde", [annee.length <= 5, annee[annee.length - 1].label], [true, "déc."]);
check("reperes : aucun", V.monthMarks([]), []);

// ── file de « Classer » ──────────────────────────────────────────────
const FILE = [
  withTtb(card("presque", { minutes: 800 }), 1000), card("lache", { minutes: 300 }), card("gros", { minutes: 5000 }),
  card("lance", { minutes: 120, minutes2w: 30 }), card("memoire", { minutes: 40, lastDay: "2026-10-01" }), card("memoire2", { minutes: 20, lastDay: "2026-11-01" }),
  card("range", { minutes: 9000 }, { status: "finished" }), card("range-relance", { minutes: 9000, minutes2w: 60, lastDay: "2026-11-20" }, { status: "finished", updated_at: "2026-11-01T08:00:00Z" }),
];
check("file : lances, derniere partie connue, questions presque sures, reste par heures",
      V.sortQueue(FILE).map(x => x.id), ["range-relance", "lance", "memoire2", "memoire", "presque", "lache", "gros"]);
check("file : la question que les heures suggerent",
      V.sortQueue(FILE).map(x => x.suggestion), ["playing", "playing", null, null, "almost", "dropped", null]);
check("file : un jeu passe revient en dernier", V.sortQueue(FILE, ["lance", "presque"]).map(x => x.id).slice(-2), ["lance", "presque"]);
check("file : un jeu deja classe et pas relance n'y est pas", V.sortQueue(FILE).some(x => x.id === "range"), false);
check("file : vide", V.sortQueue([], null), []);

// ── fiche et jaquette ────────────────────────────────────────────────
const dites = (c) => V.gameFacts(c, AUJ).map(f => [f.label, f.value]);
const complet = withTtb(card("complet", { minutes: 390, minutes2w: 95, lastDay: "2026-11-20" }), 3000);
Object.assign(complet.t, { first_release_date: "2024-05-01", release_precision: "month" });
check("fiche : seulement ce qui est connu, dans l'ordre", dites(complet), [
  ["Temps de jeu", "6\u00a0h\u00a030"], ["Ces 14 jours", "1\u00a0h\u00a035"], ["Dernière partie", "20\u00a0nov."], ["Pour le finir", "environ 50\u00a0h"], ["Sortie", "mai 2024"]]);
// Joue bien au-dela de sa duree, un jeu n'en apprend plus rien.
check("fiche : la duree se tait quand on a joue deux fois plus", dites(withTtb(card("usé", { minutes: 480 }), 240)).map(f => f[0]), ["Temps de jeu", "Sortie"]);
check("fiche : elle reste en dessous", dites(withTtb(card("entame", { minutes: 479 }), 240)).map(f => f[0]), ["Temps de jeu", "Pour le finir", "Sortie"]);
const console1 = { t: { id: "sw", name: "Sw", steam_appid: null, first_release_date: "2023-05-12", release_precision: "day" }, prog: { status: "finished", rating: 92, platform: "Switch" }, minutes: 0, minutes2w: 0, owned: false, lastDay: null };
check("fiche : console, ni heures ni duree inventees", dites(console1), [["Sortie", "12 mai 2023"]]);
check("fiche : sans date", dites({ ...console1, t: { id: "x", name: "X", release_human: "TBD" } }), [["Sortie", "Date inconnue"]]);
check("jaquette : temps de jeu Steam", V.coverLine(complet, AUJ), "6\u00a0h\u00a030");
check("jaquette : jamais lance", V.coverLine(card("neuf", {}), AUJ), "Jamais lancé");
check("jaquette : plateforme declaree et note", V.coverLine(console1, AUJ), "Switch, 92/100");
const envie = (date, precision) => V.coverLine({ t: { id: "e", name: "E", steam_appid: null, first_release_date: date, release_precision: precision }, prog: { status: "wishlist" }, minutes: 0 }, AUJ);
check("jaquette : une envie sortie dit son annee, une envie a venir sa date",
      [envie("2025-04-24", "day"), envie("2027-02-01", "month"), envie("2027-12-31", "year")], ["2025", "Février 2027", "2027"]);
check("jaquette : rien a dire", envie(null, null), null);
const arrete = { ...console1, t: { ...console1.t, first_release_date: "2027-02-01", igdb_status: "cancelled" }, prog: { status: "wishlist" } };
check("fiche et jaquette : un jeu annule le dit, sans la date qu'il avait", [dites(arrete), V.coverLine(arrete, AUJ)], [[["Sortie", "Annulée"]], "Annulé"]);

// ── les titres sur des lignes etroites ───────────────────────────────
// Les morceaux entre lesquels une ligne peut se couper : « _ » et « = » tiennent.
const morceaux = (nom, most) => V.tidyName(nom, most).replace(/\u00a0/g, "_").replace(/-\u2060/g, "=").split(" ");
check("titre : un numero reste avec le mot qu'il suit", [morceaux("Lune Rouge III"), morceaux("Nuit 7: Retour")], [["Lune", "Rouge_III"], ["Nuit_7:", "Retour"]]);
check("titre : un signe seul aussi", [morceaux("Brume - Reflets"), morceaux("Le Lac : Carillons")], [["Brume_-", "Reflets"], ["Le", "Lac_:", "Carillons"]]);
check("titre : un dernier mot court ne finit pas seul", morceaux("Chant de la Mer"), ["Chant", "de", "la_Mer"]);
check("titre : un petit mot compose d'un seul tenant", morceaux("Capitaine Roue-Vent 2"), ["Capitaine", "Roue=Vent_2"]);
check("titre : trop long pour une colonne, laisse libre", [morceaux("Vallée Tranquille VI"), morceaux("Demi-Sommeil-Profond")], [["Vallée", "Tranquille", "VI"], ["Demi-Sommeil-Profond"]]);
check("titre : dans une ligne plus large, un long mot garde son numero", morceaux("Vallée Tranquille VI", 20), ["Vallée", "Tranquille_VI"]);
check("titre : une lettre qui commence un mot n'est pas un numero", morceaux("Marée Vive Bleue"), ["Marée", "Vive", "Bleue"]);
check("titre : absent", [V.tidyName(""), V.tidyName(null)], ["", ""]);

// ── la note tapee ────────────────────────────────────────────────────
check("note : sur 100, avec virgule ou pour cent", ["87", " 87,6 ", "85 %", "0", "100"].map(V.readRating), [87, 88, 85, 0, 100]);
check("note : sur 10 ou sur 20, ramenee sur 100", ["8/10", "16 / 20", "7,5/10", "92/100"].map(V.readRating), [80, 80, 75, 92]);
check("note : une decimale jusqu'a dix est sur 10", ["7,5", "9.2", "10,0", "0,5", "7,5 %", "7"].map(V.readRating), [75, 92, 100, 5, 8, 7]);
check("note : champ vide", [V.readRating(""), V.readRating("  "), V.readRating(null)], [null, null, null]);
check("note : illisible ou hors de 0 a 100", ["abc", "120", "-5", "8/", "8/7", "11/10", "1e2", "0x10"].map((t) => V.readRating(t) === undefined), Array(8).fill(true));

// ── vocabulaire d'IGDB ───────────────────────────────────────────────
check("genres en francais, sans doublon, l'inconnu garde", V.genreNames(["Strategy", "Role-playing (RPG)", "Strategy", "MOBA"]), ["stratégie", "jeu de rôle", "MOBA"]);
check("genres : le plus precis suffit", V.genreNames(["Strategy", "Simulator", "Turn-based strategy (TBS)"]), ["simulation", "stratégie au tour par tour"]);
check("plateformes ou le jeu existe, les courantes d'abord",
      V.platformNames(["Xbox Series X|S", "Mac", "PC (Microsoft Windows)", "Linux", "Nintendo Switch 2", "PC (DOS)"]), ["PC", "Switch 2", "Xbox Series", "Mac", "Linux"]);
check("genres et plateformes absents", [V.genreNames(null), V.platformNames(undefined)], [[], []]);

// ── ce que le chargeur n'a pas pu lire ───────────────────────────────
const rien = { steam: false, titles: false, franchises: false, progress: false, releases: false };
check("lecture : tout est la", [V.unreadOf([]), V.unreadOf(undefined)], [rien, rien]);
check("lecture : une table manque", V.unreadOf(["ta progression"]), { ...rien, progress: true });
check("lecture : un mot inconnu ne vaut pas une panne", V.unreadOf(["autre chose"]), rien);
// L'onglet reconnait les tables aux mots du chargeur : les changer d'un seul cote
// ferait reapparaitre « Rien d'annonce » devant une panne.
const chargeur = readFileSync(join(here, "..", "cockpit", "lib", "data-loader.js"), "utf8");
const nommees = [...chargeur.matchAll(/soft\("([^"]+)", T2\.(?:game_)?(titles|franchises|progress|releases|steam)(?:_snapshot)?\(\)\)/g)];
check("lecture : memes mots que le chargeur", Object.fromEntries(nommees.map((m) => [m[2], m[1]])), V.READS);

// ── ecritures en cours ───────────────────────────────────────────────
// Un geste s'affiche aussitot. Quand le dernier est passe, l'ecran montre ce que
// la base tient, jamais ce qu'un geste refuse croyait.
const tour = () => new Promise((r) => setTimeout(r, 0));
const essai = () => { const vus = []; return { vus, q: V.writeQueue((sujet, valeur) => vus.push(valeur)) }; };
const retenue = () => { let ok, non; const p = new Promise((a, b) => { ok = a; non = b; }); return { p, ok, non }; };
const JEU1 = { table: "progress", id: "j1" };

{ // Deux gestes rapides, le PREMIER echoue apres le second geste.
  const { vus, q } = essai(), a = retenue(), b = retenue();
  const recu = [];
  const un = q.write(JEU1, "Envie", "Fini", (tenu) => { recu.push(tenu); return a.p; }).catch(() => "refus");
  const deux = q.write(JEU1, "Fini", "Lache", (tenu) => { recu.push(tenu); return b.p; });
  check("ecritures : les deux gestes s'affichent aussitot", vus, ["Fini", "Lache"]);
  await tour();
  check("ecritures : le second attend le premier", recu, ["Envie"]);
  a.non(new Error("500"));
  check("ecritures : le refus revient a qui l'a demande", await un, "refus");
  check("ecritures : rien ne bouge tant qu'un geste attend", vus, ["Fini", "Lache"]);
  check("ecritures : le second part de ce que la base tient", recu, ["Envie", "Envie"]);
  b.ok();
  await deux;
  check("ecritures : a la fin, la valeur tenue", vus[vus.length - 1], "Lache");
}
{ // Le SECOND echoue : on revient au premier, pas a l'etat d'avant les deux.
  const { vus, q } = essai();
  q.write(JEU1, null, "Fini", async () => {});
  await q.write(JEU1, "Fini", "Lache", async () => { throw new Error("500"); }).catch(() => {});
  check("ecritures : un refus rend la derniere valeur enregistree", vus[vus.length - 1], "Fini");
}
{ // Les deux echouent : l'etat d'avant.
  const { vus, q } = essai(), refus = async () => { throw new Error("500"); };
  await Promise.all([q.write(JEU1, "Envie", "Fini", refus).catch(() => {}), q.write(JEU1, "Fini", "Lache", refus).catch(() => {})]);
  check("ecritures : deux refus rendent l'etat d'avant", vus[vus.length - 1], "Envie");
}
{ // La base rend sa ligne : c'est elle qui reste. Les sujets ne s'attendent pas.
  const { vus, q } = essai(), a = retenue();
  const lent = q.write(JEU1, null, { status: "finished" }, () => a.p);
  await q.write({ table: "progress", id: "j2" }, null, "x", async () => {});
  check("ecritures : ce qui attend encore", q.pending(), [[JEU1, { status: "finished" }]]);
  a.ok({ id: 7, status: "finished" });
  await lent;
  check("ecritures : la ligne rendue par la base est gardee", vus[vus.length - 1], { id: 7, status: "finished" });
  check("ecritures : plus rien n'attend", q.pending(), []);
}
const suivi = { titles: [], progress: [{ title_id: "a", status: "wishlist" }], franchises: [{ id: "f", name: "F", watched: true }], releases: [{ id: 1, acknowledged: false }, { id: 2, acknowledged: false }] };
check("geste : la ligne d'un jeu remplacee, puis retiree",
      [V.withGesture(suivi, { table: "progress", id: "a" }, { title_id: "a", status: "finished" }).progress, V.withGesture(suivi, { table: "progress", id: "a" }, null).progress],
      [[{ title_id: "a", status: "finished" }], []]);
check("geste : une licence", V.withGesture(suivi, { table: "franchises", id: "f" }, false).franchises, [{ id: "f", name: "F", watched: false }]);
check("geste : des annonces, et elles seules", V.withGesture(suivi, { table: "releases", id: 1, ids: [1] }, true).releases.map(r => r.acknowledged), [true, false]);
check("geste : les lignes d'avant ne changent pas", suivi.progress[0].status, "wishlist");
{
  // Suivre de nouveau sa licence, ou l'ajouter : un jeu retire revient en entier, meme
  // si une de ses annonces a ete retiree sur un autre appareil depuis la lecture.
  const PANEL = readFileSync(join(here, "..", "cockpit", "panel-gaming.jsx"), "utf8"), debut = PANEL.indexOf("async function pushUpcoming("), fin = "\n    }\n";
  const apres = async (again) => {
    const rows = [["1", "a", "announced"], ["2", "a", "date_announced"], ["3", "autre", "announced"]].map(([id, title_id, event_type]) => ({ id, title_id, event_type, acknowledged: true }));
    const write = async (methode, path, body) => interroge(new Map([["game_releases", rows]]), "game_releases", new URLSearchParams(path.split("?")[1])).lignes.map((l) => Object.assign(rows.find((r) => r.id === l.id), body));
    const push = new Function("V", "today", "merge", "upsert", "write", PANEL.slice(debut, PANEL.indexOf(fin, debut) + fin.length) + "return pushUpcoming;")(V, TODAY, () => {}, async () => [], write);
    await push([{ id: "a", igdb_id: 1, name: "Lune Rouge", franchise_id: "f", first_release_date: "2027-05-01" }], again);
    return rows.map((r) => r.acknowledged);
  };
  check("annonces : le jeu redemande revient en entier, et lui seul ; sinon un retrait tient", [await apres(true), await apres(false)], [[false, false, true], [true, true, true]]);
}

{
  // « Annuler » rend la ligne avec sa date : une envie ancienne ne passe pas en tete.
  const PANEL = readFileSync(join(here, "..", "cockpit", "panel-gaming.jsx"), "utf8"), debut = PANEL.indexOf("const restore = (id, row) =>"), sent = [];
  const restore = new Function("saveRow", "upsert", "write", PANEL.slice(debut, PANEL.indexOf("\n    });\n", debut) + 8) + "return restore;")((id, row, save) => save(true), async (t, rows) => { sent.push(...rows); return rows; }, async () => {});
  await restore("a", { status: "wishlist", updated_at: "2026-08-13T10:00:00Z" });
  check("annuler : la ligne retrouve sa date", [sent[0].status, sent[0].updated_at], ["wishlist", "2026-08-13T10:00:00Z"]);
}

console.log(failures ? `\n${failures} test(s) en echec` : "\nTous les tests passent");
process.exit(failures ? 1 : 0);
