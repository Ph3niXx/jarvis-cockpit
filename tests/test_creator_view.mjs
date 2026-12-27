// Tests du module de présentation de l'onglet Chaîne (JS pur, sans DOM).
// Run: node tests/test_creator_view.mjs
process.env.TZ = "Europe/Paris";   // jours locaux déterministes
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const here = dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
const V = require(join(here, "..", "cockpit", "lib", "creator-view.js"));

let failures = 0;
function check(name, got, expected) {
  const ok = JSON.stringify(got) === JSON.stringify(expected);
  if (!ok) { failures++; console.log(`FAIL ${name}\n  expected: ${JSON.stringify(expected)}\n  got:      ${JSON.stringify(got)}`); }
  else console.log(`ok   ${name}`);
}

const NOW = Date.parse("2026-10-10T12:00:00Z");
const raw = {
  episodes: [
    { slug: "001-naruto", number: 1, title: "Nine-Tails", video_seconds: 60 },
    { slug: "002-jjk", number: 2, title: "Sukuna", video_seconds: 60 },
  ],
  posts: [
    { post_id: "a", episode: "001-naruto", network: "tiktok", status: "sent", due_at: "2026-10-08T16:30:00Z", sent_at: "2026-10-08T16:32:00Z" },
    { post_id: "b", episode: "001-naruto", network: "youtube", status: "error", due_at: "2026-10-08T18:00:00Z", error: "Video rejected" },
    { post_id: "b2", episode: "001-naruto", network: "youtube", status: "sent", due_at: "2026-10-09T18:00:00Z", sent_at: "2026-10-09T18:01:00Z" },
    { post_id: "c", episode: "002-jjk", network: "tiktok", status: "scheduled", due_at: "2026-10-11T16:30:00Z" },
    { post_id: "z", episode: "999-inconnu", network: "tiktok", status: "sent" },
  ],
  readings: [
    { post_id: "a", read_at: "2026-10-09T20:00:00Z", views: 300, reactions: 30, comments: 3, shares: 3, avg_watch_s: 30 },
    { post_id: "a", read_at: "2026-10-08T20:00:00Z", views: 100, reactions: 10 },
    { post_id: "b2", read_at: "2026-10-09T20:00:00Z", views: 50 },
  ],
  audience: [
    { network: "tiktok", day: "2026-10-02", followers: 10 },
    { network: "tiktok", day: "2026-10-09", followers: 25 },
  ],
};
const eps = V.build(raw);

// ── build : un post reprogrammé après un échec remplace l'ancien ──
check("deux episodes, le post inconnu est ignore", eps.map(e => e.slug), ["001-naruto", "002-jjk"]);
check("le post publie l'emporte sur l'echec du meme reseau", V.slot(eps[0], "youtube").postId, "b2");
check("releves tries dans le temps", V.slot(eps[0], "tiktok").readings.map(r => r.views), [100, 300]);

// ── Agrégats ──────────────────────────────────────────────────
const all = V.agg(eps, "all");
check("vues = dernier releve de chaque post", all.views, 350);
check("engagement = (j'aime + commentaires + partages) / vues", Math.round(all.eng * 1000) / 1000, 0.103);
check("regarde = duree moyenne / duree de la video, ponderee", all.watched, 0.5);
check("posts en ligne sur programmes", [all.live, all.planned], [2, 3]);
check("gain sur 24 h : ecart avec le releve de la veille", V.gain24(eps, "all"), 250);
// Collectes à heures irrégulières : la fenêtre fait exactement 24 h (l'escalier
// d'avant comparait à la collecte de 17:17 la veille, soit 28,7 h et +287).
{
  const sent = Date.parse("2026-11-19T22:00:00Z");
  const at = ["2026-11-20T02:34:00Z", "2026-11-20T15:15:00Z", "2026-11-20T17:17:00Z",
              "2026-11-21T02:48:00Z", "2026-11-21T14:29:00Z", "2026-11-21T22:00:00Z"];
  const steady = V.build({
    episodes: [{ slug: "050-steady", number: 50 }],
    posts: [{ post_id: "s", episode: "050-steady", network: "youtube", status: "sent", sent_at: new Date(sent).toISOString() }],
    live: at.map(t => ({ post_id: "s", read_at: t, views: Math.round((Date.parse(t) - sent) / 36e5 * 10) })),
  });
  check("gain sur 24 h interpole : 10 vues par heure donnent 240", V.gain24(steady, "youtube"), 240);
  check("gain sur 24 h : null pour un reseau sans releve", V.gain24(steady, "instagram"), null);
}

// ── Vues par jour (jours de Paris) ────────────────────────────
// Réparties par interpolation aux minuits : le TikTok sort le 8 à 18:32 (Paris),
// relevé à 100 le 8 à 22:00 puis à 300 le 9 à 22:00. Le 8 garde ses 100 vues et
// la part des deux heures avant minuit (200 × 2/24), le 9 reçoit le reste.
const days = V.daily(eps, "all", 30, NOW);
// Le 10, aucun relevé n'est encore passé : pas de valeur, et non zéro vue. Même
// chose pour un réseau jamais relevé.
check("un jour par date depuis la premiere publication, sans valeur tant que rien n'est releve", days.map(d => d.total), [117, 233, null]);
check("repartition par reseau du 9 octobre", days[1].vals, { tiktok: 183, youtube: 50, instagram: null });
check("un jour releve seulement en partie est signale, par reseau", days.map(d => Object.keys(d.part)), [[], ["tiktok", "youtube"], []]);
// La soirée de publication compte pour son jour, même quand le premier relevé
// tombe après minuit (collecte en retard) : ici 707 vues relevées à 03:34, dont
// 707 × 5 h 25 / 8 h 59 avant minuit.
const evening = V.build({
  episodes: [{ slug: "043-gta-6-grassrivers", number: 43, title: "GTA 6", video_seconds: 64 }],
  posts: [{ post_id: "t43", episode: "043-gta-6-grassrivers", network: "tiktok", status: "sent",
            due_at: "2026-11-19T17:30:00+00:00", sent_at: "2026-11-19T17:34:40.071+00:00" }],
  live: [{ post_id: "t43", read_at: "2026-11-20T02:34:00+00:00", views: 707, likes: 31 }],
});
const eveningDays = V.daily(evening, "tiktok", 30, Date.parse("2026-11-20T12:00:00Z"));
check("soiree de publication : le jour de sortie n'est plus vide",
      eveningDays.map(d => d.total), [426, 281]);

// ── Démarrage ─────────────────────────────────────────────────
const cs = V.curves(eps, "tiktok");
check("une courbe par episode avec des releves", cs.map(c => c.ep.slug), ["001-naruto"]);
check("vues a J+0 = 0", V.valueAt(cs[0], 0), 0);
check("pas de valeur au-dela du dernier releve", V.valueAt(cs[0], 5), null);

// ── Programmation, alertes, abonnés ───────────────────────────
check("fin de file : #2 demain", [V.label(V.queueEnd(eps, NOW).ep), V.queueEnd(eps, NOW).days], ["#2", 1]);
check("alertes : file qui se termine, pas l'echec remplace",
      V.alerts(eps, "2026-10-10T06:40:00Z", NOW).map(a => a.sev), ["warn"]);
check("alerte collecte arretee apres 36 h",
      V.alerts(eps, "2026-10-08T06:40:00Z", NOW).some(a => a.text.startsWith("Dernière collecte il y a 2")), true);
{
  // Mercredi 23 décembre, 9 h 30 à Paris : 37 h plus tôt, c'était lundi soir.
  const matin = Date.parse("2026-12-23T08:30:00Z"), avant = h => matin - h * 3600000;
  check("chiffres figes : des jours de calendrier, pas des tranches de 24 h", [avant(37), avant(47), avant(61), avant(35), 0, NaN].map(at => V.frozenDays(at, matin)), [2, 2, 3, 0, 0, 0]);
  check("chiffres figes : la meme duree peut ne faire qu'un jour", V.frozenDays(Date.parse("2026-12-22T09:00:00Z"), Date.parse("2026-12-23T22:00:00Z")), 1);
  check("alerte collecte arretee : la meme regle", V.alerts([], new Date(avant(37)).toISOString(), matin).map(a => a.text), ["Dernière collecte il y a 2\u00a0j : la collecte ne tourne plus"]);
}
// Un post supprimé de Buffer, jamais reprogrammé : l'alerte vit trois jours après
// l'heure prévue, puis le post ne reste que dans la liste « à republier ».
const gone = V.build({ episodes: [{ slug: "023-legende-perdue", number: 23 }],
                       posts: [{ post_id: "g", episode: "023-legende-perdue", network: "instagram", status: "missing",
                                 due_at: "2026-10-30T22:30:00+00:00" }] });
check("alerte post supprime : affichee dans les trois jours",
      V.alerts(gone, null, Date.parse("2026-10-31T20:00:00Z")).filter(a => a.sev === "alert").map(a => a.text),
      ["#23 sur Instagram : post supprimé de Buffer"]);
check("alerte post supprime : expiree au-dela",
      V.alerts(gone, null, Date.parse("2026-11-03T00:00:00Z")).filter(a => a.sev === "alert"), []);
check("post supprime : toujours dans la liste a republier",
      V.toRepublish(gone, Date.parse("2026-11-03T00:00:00Z")).map(r => [V.label(r.ep), r.net, r.reason]),
      [["#23", "instagram", "missing"]]);
check("a republier : horizon de 60 jours, reglable",
      [V.toRepublish(gone, Date.parse("2027-01-05T00:00:00Z")).length,
       V.toRepublish(gone, Date.parse("2027-01-05T00:00:00Z"), { horizon: 90 }).length], [0, 1]);
check("abonnes : dernier releve et ecart sur 7 jours", V.audience(raw.audience, "tiktok"),
      { followers: 25, likes: null, day: "2026-10-09", change: 15, span: 7 });
check("abonnes : apres un trou de releves, l'ecart dit ses jours", (a => [a.change, a.span])(V.audience([["2026-12-15", 100], ["2026-12-22", 114], ["2026-12-26", 122]].map(([day, followers]) => ({ day, network: "youtube", followers })), "youtube")), [22, 11]);
check("fraicheur : dernier releve Buffer", V.freshness(raw).metricsAt, "2026-10-09T20:00:00.000Z");
check("dernier releve d'un reseau", ["tiktok", "instagram", undefined].map(n => V.latestReading(eps, n)), [Date.parse("2026-10-09T20:00:00Z"), null, Date.parse("2026-10-09T20:00:00Z")]);
// Buffer accepte un brouillon sans date : il ne programme rien et ne fait rien tomber.
{
  const draft = V.build({ episodes: [...raw.episodes, { slug: "003-brouillon", number: 3, title: "Essai" }],
    posts: [...raw.posts.filter(p => p.status === "sent"), { post_id: "d", episode: "003-brouillon", network: "tiktok", status: "draft", due_at: null }], readings: raw.readings });
  check("brouillon sans date : la file est vide, la phrase et les voyants tiennent",
        [V.queueEnd(draft, NOW), V.programme(draft, NOW).map(o => V.label(o.ep)), V.lamps(draft, NOW).filter(l => l.key === "buffer").map(l => l.text), V.headline(draft, NOW)],
        [null, [], ["rien de prévu"], "#1 n'est pas parti sur Instagram"]);
  check("brouillon date : la file s'arrete au dernier episode date",
        V.label(V.queueEnd(V.build({ episodes: [...raw.episodes, { slug: "003-brouillon", number: 3 }],
          posts: [...raw.posts, { post_id: "d", episode: "003-brouillon", network: "tiktok", status: "draft", due_at: null }] }), NOW).ep), "#2");
}
// Instagram part après minuit : l'épisode du soir tient encore la file, son premier post déjà en ligne.
{
  const at = h => new Date(NOW + h * 3600000).toISOString();
  const night = V.build({ episodes: [{ slug: "009-nuit", number: 9, title: "Nuit" }], readings: [], posts: [
    { post_id: "t9", episode: "009-nuit", network: "tiktok", status: "sent", due_at: at(-2), sent_at: at(-2) },
    { post_id: "i9", episode: "009-nuit", network: "instagram", status: "scheduled", due_at: at(4), sent_at: null }] });
  const q = V.queueEnd(night, NOW), lamp = V.lamps(night, NOW).find(l => l.key === "buffer");
  check("fin de file : l'heure du dernier post, pas celle du premier", [q.t < NOW, q.last - NOW, /dernier post/.test(lamp.long), /prévu/.test(lamp.long)], [true, 4 * 3600000, true, false]);
}

// ── Formats ───────────────────────────────────────────────────
check("echelle ronde", V.niceScale(350), { max: 400, step: 100 });
check("echelle vide", V.niceScale(0), { max: 10, step: 5 });
check("libelle de jour", V.dayLabel(Date.parse("2026-10-11T16:30:00Z"), NOW), "demain");
check("une date absente se dit, elle ne fait rien tomber",
      [NaN, Infinity].flatMap(t => [V.dayLabel(t, NOW), V.whenAt(t, NOW), V.inDays(t, NOW)]), Array(6).fill("date inconnue"));
check("engagement en colonne : toujours une decimale", [0.05, 0.0521, 0].map(v => V.pf1.format(v)), ["5,0", "5,2", "0,0"].map(s => s + "\u00a0%"));

// ── Compteurs publics (ADR-55) ────────────────────────────────
// Buffer relit une fois par jour ; le compteur public est plus frais, et un
// relevé Buffer en retard ne doit jamais faire reculer une courbe.
const withLive = V.build({
  episodes: [{ slug: "001-naruto", number: 1, title: "Nine-Tails", video_seconds: 60 }],
  posts: [{ post_id: "y", episode: "001-naruto", network: "youtube", status: "sent",
            due_at: "2026-10-08T18:00:00Z", sent_at: "2026-10-08T18:00:51Z" }],
  readings: [{ post_id: "y", read_at: "2026-10-08T18:03:42Z", views: 0, reactions: 0 },
             { post_id: "y", read_at: "2026-10-09T20:01:00Z", views: 90, reactions: 4 }],
  live: [{ post_id: "y", read_at: "2026-10-08T18:50:00Z", views: 32, likes: 2 },
         { post_id: "y", read_at: "2026-10-09T06:40:00Z", views: 120, likes: 6 }],
});
const ySlot = V.slot(withLive[0], "youtube");
check("courbe : jamais de recul quand Buffer est en retard sur le compteur public",
      V.points(ySlot).map(p => p[1]), [0, 0, 32, 120, 120]);
const yLast = V.lastReading(ySlot);
check("dernier etat : le plus haut des deux sources, chiffre par chiffre",
      [yLast.views, yLast.reactions], [120, 6]);
check("dernier etat : dates des deux sources", [yLast.liveAt, yLast.bufferAt],
      ["2026-10-09T06:40:00Z", "2026-10-09T20:01:00Z"]);
check("un post sans releve Buffer a deja sa courbe grace au compteur public",
      V.curves(V.build({ episodes: [{ slug: "e", number: 1 }],
                         posts: [{ post_id: "t", episode: "e", network: "tiktok", status: "sent", sent_at: "2026-10-08T16:32:00Z" }],
                         live: [{ post_id: "t", read_at: "2026-10-08T18:50:00Z", views: 0 }] }), "all").length, 1);

// ── Prompt d'analyse (bouton Copier le prompt) ────────────────
const md = V.prompt(raw, NOW);
const rowOf = start => md.split("\n").find(l => l.startsWith(start)) || "";
check("prompt : consignes puis sections dans l'ordre",
      ["## La chaîne", "## État au", "## Épisodes en ligne", "## Détail des posts", "## Vues gagnées", "## Programmés"]
        .map(h => md.indexOf(h)).every((i, k, a) => i > 0 && (k === 0 || i > a[k - 1])), true);
check("prompt : ligne Tous du tableau d'etat", rowOf("| Tous |").split(" | ").slice(1, 3), ["2 sur 3", "350"]);
check("prompt : seul l'episode en ligne est dans le tableau des episodes",
      [rowOf("| #1 |").includes("Nine-Tails"), rowOf("| #2 |")], [true, ""]);
check("prompt : le post en echec remplace n'apparait pas", md.includes("| échec |"), false);
check("prompt : l'episode programme est annonce", md.includes("- #2 « Sukuna » (format 1) : TikTok"), true);
check("prompt : une barre verticale dans un titre ne casse pas le tableau",
      V.prompt({ ...raw, episodes: [{ ...raw.episodes[0], title: "A | B" }, raw.episodes[1]] }, NOW).includes("A \\| B"), true);
check("format des episodes", [1, 12, 13, 14, 15, 22].map(V.formatOf), [1, 2, 2, 1, 2, 2]);

// ── Statistiques ──────────────────────────────────────────────
check("quantile interpole entre valeurs triees", [V.quantile([4, 1, 3, 2], 0.5), V.quantile([5], 0.9), V.median([])],
      [2.5, 5, null]);

// ── Verdicts à J+1 : douze épisodes, un par jour, forme des tables réelles ──
// Épisode k publié le (k+7) novembre : TikTok 17:33, YouTube 19:03, Instagram
// 23:32 UTC. Relevés à 2 h, 12 h, 24 h, 36 h, 48 h puis chaque jour ; les
// compteurs publics (TikTok, YouTube) portent 2 h, 12 h et 36 h.
const H = 36e5;
const VNOW = Date.parse("2026-11-20T21:00:00Z"), UPDATED = "2026-11-20T20:50:00+00:00";
const pg = t => new Date(t).toISOString().replace("Z", "+00:00");   // horodatage PostgREST
const EPISODES = [
  ["001-zelda-ocarina", "Zelda's Ocarina Is Named After a Goose"],
  ["002-dragon-ball-goku", "Goku's Name Comes From a Novel"],
  ["003-dragon-ball-beerus", "Dragon Ball's Beerus Is Based on a Cat"],
  ["004-gta-6-vice", "GTA 6's Vice City Echoes a Real Town"],
  ["005-zelda-epona", "Zelda's Epona Was a Goddess"],
  ["006-jjk-sukuna", "Jujutsu Kaisen's Sukuna Shares a Name"],
  ["007-demon-slayer-pattern", "Demon Slayer Couldn't Trademark a Pattern"],
  ["008-apothecary-powder", "The Apothecary Diaries' Poison Powder"],
  ["009-halo-cortana", "Halo's Cortana Has an Ancient Face"],
  ["010-zelda-guardians", "Zelda's Guardians Are Flame Pots"],
  ["011-one-piece-loki", "One Piece's Loki Is Bound"],
  ["012-gta-6-grassrivers", "GTA 6's Grassrivers Mirrors a Book"],
  ["013-zelda-master-sword", "Zelda's Master Sword Has a Twin"],
].map(([slug, title], i) => ({ slug, number: i + 1, title, video_seconds: 64.5, first_due_at: null }));
// Vues à J+1 et J+2 : TikTok teste puis pousse, décolle (#6), puis ne diffuse plus ;
// YouTube alterne ; #10 et #11 sous 10 % de la médiane, #11 se rattrape à J+2.
const V24 = { tiktok: [262, 280, 275, 254, 771, 800, 790, 0, 0, 0, 0, 0],
              youtube: [839, 434, 1206, 113, 191, 69, 1314, 834, 128, 9, 32, 958],
              instagram: [137, 1174, 970, 113, null, null, 220, 176, 1352, 206, null, null] };
const V48 = { tiktok: { 6: 4444 }, youtube: { 10: 15, 11: 173 } };
const SLOT = { tiktok: [17, 33], youtube: [19, 3], instagram: [23, 32] };
const fx = { episodes: EPISODES, posts: [], readings: [], live: [], audience: [] };
for (const [net, list] of Object.entries(V24)) list.forEach((v24, i) => {
  const k = i + 1, ep = EPISODES[i], id = `${net}-${k}`;
  const sent = Date.UTC(2026, 10, k + 7, SLOT[net][0], SLOT[net][1], 41);
  const post = { post_id: id, episode: ep.slug, network: net, status: "sent", due_at: pg(sent - 3 * 60000),
                 sent_at: pg(sent), url: `https://example.com/${id}`, error: null, updated_at: UPDATED };
  if (net === "instagram" && k === 6) Object.assign(post, { status: "missing", sent_at: null, url: null });   // supprimé de Buffer
  if (net === "instagram" && k === 11) return;                                                                // jamais programmé
  if (net === "instagram" && k === 12) Object.assign(post, { status: "scheduled", sent_at: null, url: null });  // en retard
  fx.posts.push(post);
  if (post.status !== "sent") return;
  if (v24 == null) {   // Instagram #5 : un seul relevé, à zéro, puis plus rien
    fx.readings.push({ post_id: id, read_at: pg(sent + 14 * H), views: 0, reactions: 0 });
    return;
  }
  const v48 = (V48[net] || {})[k] ?? Math.round(v24 * (net === "youtube" ? 1.1 : 1.01));
  const marks = [[2, Math.round(v24 * 0.4)], [12, Math.round(v24 * 0.8)], [24, v24], [36, Math.round((v24 + v48) / 2)], [48, v48]];
  for (let d = 3; d <= 14; d++) marks.push([24 * d, v48 + Math.round(v48 * 0.01 * (d - 2))]);
  for (const [h, views] of marks) {
    const t = sent + h * H;
    if (t > VNOW) continue;
    if (net !== "instagram" && [2, 12, 36].includes(h)) fx.live.push({ post_id: id, read_at: pg(t), views, likes: Math.round(views / 20) });
    else fx.readings.push({ post_id: id, read_at: pg(t), views, reactions: Math.round(views / 20), comments: 0 });
  }
});
EPISODES.slice(12).forEach(ep => ["tiktok", "youtube", "instagram"].forEach(net => fx.posts.push({
  post_id: `${net}-13`, episode: ep.slug, network: net, status: "scheduled",
  due_at: pg(Date.UTC(2026, 10, 21, SLOT[net][0], 30)), sent_at: null, updated_at: UPDATED })));
const feps = V.build(fx);
const vs = V.verdicts(feps, VNOW);
const verdictsOf = net => vs.filter(v => v.net === net).map(v => `${v.ep.number}:${v.verdict}`);
check("verdicts TikTok : test, pousse, puis plus de diffusion", verdictsOf("tiktok"),
      ["1:test", "2:test", "3:test", "4:test", "5:pousse", "6:pousse", "7:pousse", "8:zero", "9:zero", "10:zero", "11:zero", "12:zero"]);
check("verdicts YouTube : sous 10 % de la mediane, c'est zero meme avec quelques vues", verdictsOf("youtube"),
      ["1:pousse", "2:test", "3:pousse", "4:test", "5:test", "6:test", "7:pousse", "8:pousse", "9:test", "10:zero", "11:zero", "12:pousse"]);
check("verdicts Instagram : seuil a 800, le post fige a zero est juge sur son dernier releve", verdictsOf("instagram"),
      ["1:test", "2:pousse", "3:pousse", "4:test", "5:zero", "7:test", "8:test", "9:pousse", "10:test"]);
const yt10 = vs.find(v => v.net === "youtube" && v.ep.number === 10);
check("mediane glissante des posts diffuses, plancher a 10 %, ratio", [yt10.median, Math.round(yt10.floor * 10) / 10, yt10.v24, yt10.exact24],
      [434, 43.4, 9, true]);
const ig5 = vs.find(v => v.net === "instagram" && v.ep.number === 5);
check("v24 sans releve apres J+1 : derniere valeur connue, signalee", [ig5.v24, ig5.exact24], [0, false]);
const tt12 = vs.find(v => v.net === "tiktok" && v.ep.number === 12);
check("post de 27 h : v24 connu, v48 pas encore, gain du 2e jour partiel", [tt12.v24, tt12.v48, tt12.partial2], [0, null, true]);
const tt6 = vs.find(v => v.net === "tiktok" && v.ep.number === 6);
check("decollage : gain du 2e jour hors norme", [tt6.v24, tt6.v48, tt6.gain2, Math.round(tt6.gain2 / tt6.v24 * 100), tt6.takeoff],
      [800, 4444, 3644, 456, true]);
check("decollages : seul #6 TikTok (YouTube #11 : +141 vues sur 32, pas assez)",
      V.takeoffs(feps, VNOW).map(v => `${v.net} ${v.ep.number}`), ["tiktok 6"]);
check("seuil de decollage par reseau : +30 % suffit sur TikTok, pas sur YouTube",
      [V.isTakeoff(700, 1000, "tiktok"), V.isTakeoff(700, 1000, "youtube"), V.isTakeoff(0, 900, "instagram")], [true, false, true]);
check("seuils recalibrables sans toucher au code",
      V.verdicts(feps, VNOW, { pushAt: { tiktok: 900, youtube: 600, instagram: 800 } }).filter(v => v.net === "tiktok" && v.verdict === "pousse").length, 0);
check("aucun verdict avant 24 h ni sans releve",
      V.verdicts(feps, Date.parse("2026-11-08T20:00:00Z")).map(v => [v.net, v.verdict, v.v24]), [["tiktok", null, null], ["youtube", null, null]]);

// ── Premier relevé trop tardif : aucune vue inventée à J+1 ──
{
  const at = (n, h) => new Date(Date.UTC(2026, 9, n, 16) + h * 3600000).toISOString();
  const eps5 = [1, 2, 3, 4, 5].map(n => ({ slug: `00${n}-tard`, number: n, title: `Tard ${n}` }));
  const lateRaw = { episodes: eps5, live: [],
    posts: eps5.map(e => ({ post_id: `t${e.number}`, episode: e.slug, network: "tiktok", status: "sent", due_at: at(e.number, 0), sent_at: at(e.number, 0) })),
    // #1 : lu dix jours après sa sortie ; #2 : au bout de 30 h ; les autres, chaque jour.
    readings: [{ post_id: "t1", read_at: at(1, 240), views: 900 }, { post_id: "t1", read_at: at(1, 264), views: 910 },
      { post_id: "t2", read_at: at(2, 30), views: 300 }, { post_id: "t2", read_at: at(2, 240), views: 320 },
      ...[3, 4, 5].flatMap(n => [24, 48, 240].map(h => ({ post_id: `t${n}`, read_at: at(n, h), views: 100 * n + h })))] };
  const late = V.build(lateRaw), t = Date.UTC(2026, 9, 20), lv = V.verdicts(late, t), cs5 = V.curves(late, "tiktok"), c1 = cs5.find(c => c.ep.number === 1);
  check("releve dix jours apres : ni vues a J+1, ni verdict ; a 30 h, si", lv.slice(0, 2).map(v => [v.ep.number, v.v24, v.verdict, v.tooLate]), [[1, null, null, true], [2, 240, "test", false]]);
  check("il n'entre pas dans la mediane des suivants", [lv[3].median, lv[4].median], [null, 324]);
  check("sa courbe commence a son premier releve", [V.valueAt(c1, 1), V.valueAt(c1, 9.99), V.valueAt(c1, 10), c1.pts[0]], [null, null, 900, [10, 900]]);
  check("ni son rang ni la bande ne le comptent avant", [V.rankAt(cs5, "001-tard", 1), V.rankAt(cs5, "005-tard", 1).of, V.startBand(cs5)[4].n], [null, 4, 3]);
  const only = V.standing(cs5, { target: "001-tard", maxAge: 2 });
  check("choisi pour cible, il se compare a l'age de son premier releve", [only.age, only.value, only.rank], [10, 900, 1]);
  check("le prompt dit lequel n'a pas de verdict, et pourquoi", V.prompt(lateRaw, t).split("\n").filter(l => /trop tardif/.test(l)).map(l => l.slice(0, 13)), ["| #1 | TikTok"]);
}

// ── Taux d'épisodes poussés : 7 derniers contre 7 précédents ──
const rates = V.pushRates(feps, VNOW);
check("taux pousses TikTok : 2 sur 7, contre 1 sur 5 avant",
      [rates.tiktok.recent.pushed, rates.tiktok.recent.n, rates.tiktok.previous.pushed, rates.tiktok.previous.n,
       Math.round(rates.tiktok.delta * 1000) / 1000], [2, 7, 1, 5, 0.086]);
check("taux pousses : episodes de la fenetre recente", rates.youtube.recent.eps.map(V.label), ["#6", "#7", "#8", "#9", "#10", "#11", "#12"]);
check("taux pousses Instagram : seuls les posts juges comptent", [rates.instagram.recent.n, rates.instagram.previous.n], [7, 2]);
check("taux pousses sans donnees", V.pushRates([], VNOW).tiktok, { recent: { n: 0, pushed: 0, rate: null, eps: [] },
      previous: { n: 0, pushed: 0, rate: null, eps: [] }, delta: null });

// ── Alertes de diffusion et liste à republier ─────────────────
const diff = V.diffusionAlerts(feps, VNOW, { verdicts: vs, updatedAt: UPDATED });
check("alertes de diffusion : serie TikTok, zeros YouTube, posts pas partis, releve fige",
      diff.map(a => `${a.sev} ${a.kind} ${a.text}`), [
        "alert streak TikTok : 5 posts d'affilée sans diffusion (#8 à #12)",
        `alert zero #10 sur YouTube : ${V.plural(9, "vue", "vues")} à J+1, moins de ${V.pf0.format(0.1)} de la médiane du réseau (434)`,
        `alert zero #11 sur YouTube : ${V.plural(32, "vue", "vues")} à J+1, moins de ${V.pf0.format(0.1)} de la médiane du réseau (434)`,
        "alert unsent #11 : aucun post Instagram dans Buffer",
        "alert unsent #12 sur Instagram : prévu ven. 20 nov. à 00:29, toujours pas publié",
        "warn frozen #5 sur Instagram : chiffres figés depuis le 13 nov.",
      ]);
check("alertes de diffusion : une serie passee de trois jours se tait",
      V.diffusionAlerts(feps, VNOW + 4 * 864e5, { updatedAt: VNOW + 4 * 864e5 }).some(a => a.kind === "streak"), false);
check("pas encore en retard tant que la collecte n'est pas passee apres l'heure prevue",
      V.diffusionAlerts(feps, VNOW, { verdicts: vs, updatedAt: "2026-11-19T22:00:00+00:00" }).filter(a => a.kind === "unsent").length, 1);
check("alertes de diffusion : rien sans donnees", V.diffusionAlerts([], VNOW), []);
check("a republier : du plus recent au plus ancien, #11 YouTube rattrape n'y est pas",
      V.toRepublish(feps, VNOW, { verdicts: vs, updatedAt: UPDATED }).map(r => `${V.label(r.ep)} ${r.net} ${r.reason}`), [
        "#12 instagram unsent", "#12 tiktok zero", "#11 instagram absent", "#11 tiktok zero", "#10 youtube zero",
        "#10 tiktok zero", "#9 tiktok zero", "#8 tiktok zero", "#6 instagram missing", "#5 instagram zero",
      ]);
check("a republier : un post republie et diffuse sort de la liste", V.toRepublish(V.build({
  ...fx, posts: [...fx.posts, { post_id: "instagram-6b", episode: "006-jjk-sukuna", network: "instagram", status: "sent",
                                due_at: "2026-11-20T10:00:00+00:00", sent_at: "2026-11-20T10:01:00+00:00" }],
}), VNOW, { updatedAt: UPDATED }).some(r => r.net === "instagram" && r.ep.number === 6), false);

// ── Voyants et phrase d'en-tête ───────────────────────────────
check("series sans diffusion : TikTok court encore, YouTube est repartie",
      V.silentRuns(vs).map(r => [r.net, r.eps.map(V.label).join(" "), r.blank, r.current]),
      [["tiktok", "#8 #9 #10 #11 #12", true, true], ["youtube", "#10 #11", false, false]]);
check("series sans diffusion : rien sans verdict", V.silentRuns([]), []);
const lampsOf = (eps, now, opts) => V.lamps(eps, now, opts).map(l => [l.key, l.tone, l.text, l.long].join(" | "));
const nb = s => s.replace(/_/g, "\u00a0");   // espaces insécables, notées _ ici
check("voyants : un par reseau concerne, le plus grave et le plus recent d'abord, puis Buffer",
      lampsOf(feps, VNOW, { verdicts: vs, updatedAt: UPDATED }), [
        "tiktok | bad | 0_vue, 5_posts | 5_posts d'affilée sans diffusion, du #8 au #12",
        "youtube | bad | #10, 9_vues | #10 n'a fait que 9_vues en 24_h",   // #11 s'est rattrapé depuis : rien à republier
        "instagram | bad | 2_pas partis | #12 et #11 pas encore partis. Chiffres du #5 figés depuis le 13 nov.",
        "buffer | warn | #13, puis rien | Plus rien après #13, prévu demain à_18_h_30",
      ].map(nb));
check("en-tete : ce qui bloque, puis le prochain post", V.headline(feps, VNOW, { verdicts: vs, updatedAt: UPDATED }),
      nb("TikTok ne diffuse plus depuis le 15 nov., prochain post demain à_18_h_30"));
// Quand plus rien ne part, la série reste en cours : cinq jours après, le réseau est toujours muet.
const later = d => { const t = VNOW + d * 864e5, o = { updatedAt: t - H }; return [V.headline(feps, t, o), V.lamps(feps, t, o).filter(l => l.net === "tiktok").map(l => l.text)]; };
check("en-tete et voyant : une serie sans diffusion ne s'eteint pas toute seule", later(5), [nb("TikTok ne diffuse plus depuis le 15 nov."), [nb("0_vue, 5_posts")]]);
check("en-tete et voyant : deux mois apres, plus rien a republier, la serie se tait", later(62), ["Dernier post le 19 nov.", []]);
check("voyant : l'episode a ouvrir quand il n'y a rien a republier (il decolle), aucun sinon",
      [V.lamps(feps, Date.parse("2026-11-15T20:00:00Z")).filter(l => l.net === "tiktok").map(l => [l.tone, l.text, V.label(l.ep)]),
       V.lamps(feps, VNOW, { verdicts: vs, updatedAt: UPDATED }).map(l => l.ep || null)],
      [[["good", "#6 décolle", "#6"]], [null, null, null, null]]);
// Une chaîne en ordre : un épisode sorti il y a deux heures, quatre jours programmés.
const fine = V.build({
  episodes: [1, 2, 3, 4, 5].map(n => ({ slug: `00${n}-ep`, number: n, title: `Episode ${n}`, video_seconds: 60 })),
  posts: [1, 2, 3, 4, 5].flatMap(n => ["tiktok", "youtube", "instagram"].map(net => ({
    post_id: `${net}-${n}`, episode: `00${n}-ep`, network: net, status: n === 1 ? "sent" : "scheduled",
    due_at: pg(VNOW - 2 * H + (n - 1) * 864e5), sent_at: n === 1 ? pg(VNOW - 2 * H) : null }))),
});
check("voyants : rien quand tout va bien", V.lamps(fine, VNOW, { updatedAt: VNOW - H }), []);
check("en-tete : pas encore de verdict, la date du dernier post et rien d'affirme", V.headline(fine, VNOW, { updatedAt: VNOW - H }),
      nb("Dernier post aujourd'hui, prochain post demain à_20_h_00"));
// La même, mesurée : un épisode par jour, 900 vues à J+1 partout, le dernier sorti il y a 30 h.
// `read` : les vues à J+1 d'un post (null : jamais relevé).
const measured = (read = () => 900) => {
  const sent = n => VNOW - 30 * H - (4 - n) * 864e5, posts = fine.flatMap(ep => ["tiktok", "youtube", "instagram"].map(network => ({
    post_id: network + ep.number, episode: ep.slug, network, status: ep.number < 5 ? "sent" : "scheduled",
    due_at: pg(ep.number < 5 ? sent(ep.number) : VNOW + 20 * H), sent_at: ep.number < 5 ? pg(sent(ep.number)) : null })));
  return V.build({ episodes: fine.map(({ slug, number, title }) => ({ slug, number, title })), posts,
    readings: posts.filter(p => p.sent_at).map(p => ({ post_id: p.post_id, read_at: pg(Date.parse(p.sent_at) + 24 * H), views: read(p) })).filter(r => r.views !== null) });
};
check("en-tete : tout va bien, preuve a l'appui", V.headline(measured(), VNOW, { updatedAt: VNOW - H }),
      nb("Les derniers posts sont diffusés, prochain post demain à_18_h_00"));
check("en-tete : rien n'est affirme sans collecte recente, ni pour un reseau que personne ne releve plus", [
  V.headline(measured(), VNOW, { updatedAt: VNOW - 40 * H }),
  V.headline(measured(p => (p.network === "instagram" && p.post_id !== "instagram1" ? null : 900)), VNOW, { updatedAt: VNOW - H }),
].map(s => s.split(", ")[0]), ["Dernier post hier", "Dernier post hier"]);
check("en-tete : un post non diffuse, meme ancien, interdit de dire que tout va bien",
      V.headline(measured(p => (p.post_id === "youtube4" ? 0 : 900)), VNOW + 4 * 864e5, { updatedAt: VNOW + 4 * 864e5 }).split(", ")[0], "Dernier post le 19 nov.");
check("voyants : une collecte arretee n'allume rien, le bandeau de l'en-tete la dit", V.lamps(fine, VNOW, { updatedAt: VNOW - 3 * 864e5 }), []);
const refused = V.build({
  episodes: [{ slug: "001-ep", number: 1, title: "Episode 1" }, { slug: "002-ep", number: 2, title: "Episode 2" }],
  posts: [{ post_id: "t1", episode: "001-ep", network: "tiktok", status: "sent", due_at: pg(VNOW - 30 * H), sent_at: pg(VNOW - 30 * H) },
          { post_id: "y1", episode: "001-ep", network: "youtube", status: "error", due_at: pg(VNOW - 29 * H), error: "This would go over the daily posting limit." },
          { post_id: "i1", episode: "001-ep", network: "instagram", status: "missing", due_at: pg(VNOW - 5 * 864e5) }],
});
check("voyants : un echec dit pourquoi en francais, un post supprime il y a cinq jours se tait",
      lampsOf(refused, VNOW, { updatedAt: VNOW - H }), [
        "youtube | bad | échec du_#1 | #1 n'est pas parti_: limite quotidienne dépassée",
        "buffer | warn | rien de prévu | Plus aucun post programmé"].map(nb));
check("en-tete : un echec, plus rien de prevu", V.headline(refused, VNOW, { updatedAt: VNOW - H }),
      "#1 n'est pas parti sur YouTube");
check("voyants et en-tete : rien sans episode", [V.lamps([], VNOW), V.headline([], VNOW)], [[], ""]);
check("refus de Buffer : les plus courants en francais, les autres tels quels",
      ["Daily limit reached", "Please reconnect your channel", "Video too long", "Something odd", null].map(V.errorText),
      ["limite quotidienne dépassée", "le compte est à reconnecter dans Buffer", "vidéo refusée par le réseau", "Something odd", ""]);
check("refus de Buffer : chaque refus traduit dit quoi faire, un message inconnu n'invente rien",
      ["Daily limit reached", "Please reconnect your channel", "Duplicate post", "Video too long", "Request timed out", "Something odd", null].map(m => /^[A-Z].+\.$/.test(V.errorAdvice(m))),
      [true, true, true, true, true, false, false]);
// Une vue le 1er décembre, deux le 2, trois le 3… : le compteur est lu à chaque
// minuit, puis une dernière fois à 14 h le jour `until`.
{
  const midnight = d => Date.parse("2026-12-01T00:00:00+01:00") + (d - 1) * V.DAY, iso = t => new Date(t).toISOString();
  const climb = until => {
    const nets = Object.keys(until), marks = net => Array.from({ length: until[net] - 1 }, (_, i) => i + 2)
      .map(d => ({ post_id: net, read_at: iso(midnight(d)), views: d * (d - 1) / 2 }))
      .concat({ post_id: net, read_at: iso(midnight(until[net]) + 14 * 36e5), views: until[net] * (until[net] - 1) / 2 + 1 });
    return V.build({ episodes: [{ slug: "001-x", number: 1, title: "X", video_seconds: 60 }],
      posts: nets.map(net => ({ post_id: net, episode: "001-x", network: net, status: "sent", due_at: iso(midnight(1)), sent_at: iso(midnight(1)) })),
      readings: nets.filter(net => net === "instagram").flatMap(marks), live: nets.filter(net => net !== "instagram").flatMap(marks) });
  };
  const week = until => { const w = V.weekly(climb(until), "all"); return w && [w.last, w.before, V.daySpan(w.from, w.to), w.without.map(n => n.id)]; };
  check("d'une semaine a l'autre : jours pleins seulement, rien sous quatorze jours",
        [week({ tiktok: 17 }), week({ tiktok: 15 }), week({ tiktok: 14 }), V.weekly([], "all")],
        [[91, 42, nb("10 au_16_déc."), []], [77, 28, nb("8 au_14_déc."), []], null, null]);
  check("d'une semaine a l'autre : elle s'arrete au dernier jour que tous les reseaux ont fini de lire",
        week({ tiktok: 17, instagram: 16 }), [168, 70, nb("9 au_15_déc."), []]);
  check("d'une semaine a l'autre : un reseau que plus rien ne releve n'y compte pas",
        week({ tiktok: 17, instagram: 12 }), [91, 42, nb("10 au_16_déc."), ["instagram"]]);
  check("une collecte arretee laisse des jours sans valeur, pas des jours a zero",
        V.daily(climb({ tiktok: 17 }), "all", 4, midnight(19)).map(d => d.total), [16, 1, null, null]);
  check("une periode a cheval sur deux mois garde ses deux mois", [V.daySpan(midnight(-2), midnight(4)), V.daySpan(midnight(1), midnight(7))],
        ["28_nov. au_4_déc.", "1er au_7_déc."].map(nb));
}
check("tendance : baisse, hausse, stable, rien sans point de comparaison",
      [[45, 100], [250, 100], [103, 100], [12, 0]].map(([last, before]) => V.trend({ last, before })).concat(V.trend(null)),
      ["en_baisse_de_55_%", "en_hausse_de_150_%", "stables", "", ""].map(nb));
check("ecart d'une semaine a l'autre", [{ last: 45, before: 100 }, { last: 12, before: 0 }, null].map(V.change), [-0.55, null, null]);
check("demarrage : la conclusion en titre, au passe apres une semaine",
      [[50, 100, 1, 1], [130, 100, 2, 9], [105, 100, 2, 2], [50, null, 1, 1], [0, 100, 0.01, 0.01]]
        .map(([value, median, age, maxAge]) => V.standingText({ ep: { number: 12 }, value, median, age }, maxAge)).concat(V.standingText(null)),
      ["#12 démarre sous la médiane", "#12 a démarré au\u2011dessus de la médiane", "#12 démarre dans la médiane", "Démarrage du #12", "Démarrage du #12", ""]);

const sortie = (slug, network, status, day) => ({ post_id: slug + network, episode: slug, network, status, due_at: `2026-12-${day}T17:00:00Z`,
  sent_at: status === "sent" ? `2026-12-${day}T17:00:00Z` : null });
const trois = V.build({ episodes: ["001-a", "002-b", "003-c"].map((slug, i) => ({ slug, number: i + 1, title: slug })), readings: [],
  posts: [sortie("001-a", "tiktok", "sent", 10), sortie("002-b", "youtube", "sent", 11), sortie("003-c", "tiktok", "scheduled", 12)] });
const parNumero = n => trois.find(e => e.number === n);
check("dernier episode : un plus recent compte s'il est parti, sur le reseau choisi",
      [V.isNewest(trois, parNumero(2), "all"), V.isNewest(trois, parNumero(1), "all"), V.isNewest(trois, parNumero(1), "tiktok")],
      [true, false, true]);

// ── Démarrage : bande des épisodes précédents, plafond, rang ──
const curve = (n, pub, v1) => ({ ep: { slug: `${String(n).padStart(3, "0")}-ep`, number: n }, pub, maxAge: 2,
                                 pts: [[0, 0], [1, v1], [2, 2 * v1]] });
const normal = [100, 200, 300, 400, 500, 600, 700, 800, 900, 1000].map((v, i) => curve(i + 1, i, v));
const viral = curve(11, 10, 10000), newest = curve(12, 11, 350);
const cs12 = [...normal, viral, newest];
const band = V.startBand(cs12);
check("bande : un point par quart de jour, tous les episodes precedents", [band.length, band[4]],
      [9, { j: 1, n: 11, p25: 350, p50: 600, p75: 850 }]);
check("bande d'un autre episode : seulement ceux publies avant lui",
      [V.startBand(cs12, { target: "011-ep" })[4].p50, V.startBand(cs12, { target: viral.ep })[4].p50], [550, 550]);
check("bande : moins de trois episodes precedents, pas de bande", V.startBand(cs12.slice(0, 2)), []);
const cap = V.startCap(cs12, 2);
check("plafond au 90e centile, l'episode viral hors echelle", [cap.cap, cap.max, cap.over.map(o => V.label(o.ep))],
      [1980, 20000, ["#11", "#10"]]);
check("plafond jamais sous la courbe cible", V.startCap(cs12, 2, { target: "011-ep" }).cap, 20000);
check("plafond : moins de cinq courbes, pas de plafond", V.startCap(normal.slice(0, 3), 2).cap, 600);
check("plafond : sans fenetre, toute la courbe ; sans courbe, zero",
      [V.startCap(normal.slice(0, 3)).cap, V.startCap([], 7)], [600, { cap: 0, max: 0, over: [] }]);
check("rang a un age donne", [V.rankAt(cs12, newest.ep, 1), V.rankAt(cs12, "011-ep", 1).rank, V.rankAt(cs12, newest.ep, 3)],
      [{ rank: 9, of: 12, value: 350 }, 1, null]);
const place = (cs, opts) => { const s = V.standing(cs, opts); if (!s) return s; const { missing, ...rest } = s; return { ...rest, ep: V.label(s.ep) }; };
check("depart du dernier episode : vues, rang et mediane des precedents au meme age",
      [place(cs12), place(cs12, { maxAge: 1 })],
      [{ ep: "#12", age: 2, value: 700, rank: 9, of: 12, median: 1200, n: 11, span: 2 },
       { ep: "#12", age: 1, value: 350, rank: 9, of: 12, median: 600, n: 11, span: 1 }]);
{
  // Quatre anciens suivis 30 jours, quatre récents partis dix fois plus haut mais jeunes :
  // la médiane d'une fenêtre ne porte que sur ceux qui l'ont vécue en entier.
  const age = (n, pub, v, maxAge) => ({ ep: { slug: `${String(n).padStart(3, "0")}-ep`, number: n }, pub, maxAge, pts: Array.from({ length: maxAge + 1 }, (_, j) => [j, j ? v + j : 0]) });
  const all = [1, 2, 3, 4].map(n => age(n, n, 100, 30)).concat([5, 6, 7, 8].map(n => age(n, n, 1000, 14)), age(9, 9, 400, 3));
  const mids = maxAge => V.startBand(all, { maxAge }).filter(b => Number.isInteger(b.j)).map(b => b.p50), month = mids(30);
  check("norme d'une fenetre : les memes episodes a chaque age, la mediane ne baisse jamais",
        [month[1], month[30], month.every((v, i) => !i || v >= month[i - 1]), mids(7)[1]], [101, 130, true, 551]);
  check("depart : la mediane du titre est celle du graphique",
        [30, 7].map(maxAge => { const s = place(all, { maxAge }); return [s.median, s.n, s.span]; }), [[103, 4, 30], [553, 8, 7]]);
  check("depart : sous trois episodes suivis assez longtemps, tous les precedents, et c'est dit",
        (s => [s.median, s.n, s.span])(place(all.slice(4), { maxAge: 30 })), [1003, 4, null]);
}
check("depart : pas de mediane sous trois precedents, rien sans courbe", [place(cs12.slice(0, 2)).median, place([])], [null, null]);
{
  // Vingt episodes identiques, un par jour, releves aux vraies heures : le dernier n'a
  // d'abord que TikTok et YouTube, puis un Instagram en retard. A egalite, il est premier
  // ex aequo et « dans la mediane », a toute heure.
  const H = 3600e3, D = 24 * H, at0 = Date.UTC(2026, 11, 26), iso = t => new Date(t).toISOString();
  const NETS = { tiktok: [17.5, 500, 11.1], youtube: [19, 700, 0.8], instagram: [23.5, 600, 10.6] }, CRON = [4.3, 6.7, 11.4, 15.6, 17.9, 19.4, 21.7, 23.9];
  const seen = now => {
    const raw = { episodes: [], posts: [], readings: [], live: [], audience: [] };
    for (let k = 0; k < 20; k++) {
      const slug = `${String(k + 1).padStart(3, "0")}-ep`, d = at0 - (19 - k) * D;
      raw.episodes.push({ slug, number: k + 1, title: slug });
      for (const [network, [hour, top, first]] of Object.entries(NETS)) {
        const sent = d + hour * H, post_id = network + k, out = sent <= now, views = t => Math.round(top * (1 - Math.exp(-(t - sent) / H / 8)));
        raw.posts.push({ post_id, episode: slug, network, status: out ? "sent" : "scheduled", due_at: iso(sent), sent_at: out ? iso(sent) : null, updated_at: iso(now) });
        if (network !== "instagram") for (let j = 0; j < 14; j++) for (const h of CRON) { const t = d + j * D + h * H; if (t > sent && t <= now) raw.live.push({ post_id, read_at: iso(t), views: views(t), likes: 0 }); }
        for (let t = sent + first * H; t <= now; t += D) raw.readings.push({ post_id, read_at: iso(t), views: views(t), reactions: 0 });
      }
    }
    return V.standing(V.curves(V.build(raw), "all"));
  };
  const all = [20, 22, 31, 36, 40, 41.7].map(h => seen(at0 + h * H));
  check("a egalite, le dernier episode n'est jamais dit sous la mediane faute de releves",
        all.map(s => [V.standingText(s, s.age).includes("dans la médiane"), s.of]), all.map(() => [true, 20]));
  check("les reseaux sans chiffres sont nommes, puis plus", all.map(s => s.missing.join()), ["instagram", "instagram", "instagram", "", "", ""]);
}
check("fenetre par defaut selon l'age du dernier episode", [0.99, 2, 3.5, 12, 80].map(a => V.startWindow(a)), [2, 2, 7, 30, 30]);

// ── Franchises ────────────────────────────────────────────────
check("franchise lue dans le slug", ["043-gta-6-grassrivers", "086-zelda-loftwing-shoebill", "zelda", "", null].map(V.franchiseOf),
      ["gta", "zelda", "zelda", null, null]);
check("nom de l'oeuvre dans le titre, jusqu'au possessif",
      [V.nameInTitle({ slug: "003-dragon-ball-beerus", title: "Dragon Ball's Beerus Is Based on a Cat" }),
       V.nameInTitle({ slug: "016-kpop-demon-hunters-derpy", title: "KPop Demon Hunters' Derpy Has an Ancestor" }),
       V.nameInTitle({ slug: "017-pokemon-bronzong", title: "Pokémon's Bronzong Is a Real Bell" }),
       V.nameInTitle({ slug: "002-jjk-sukuna", title: "Jujutsu Kaisen's Sukuna Shares a Name" })],
      ["Dragon Ball", "KPop Demon Hunters", "Pokémon", null]);
check("sujet d'un episode : l'oeuvre du slug, sinon le debut du titre, sinon le titre",
      [{ slug: "003-dragon-ball-beerus", title: "Dragon Ball's Beerus Is Based on a Cat" }, { slug: "070-marvel-talokan", title: "Namor's Talokan Echoes Tlalocan" },
       { slug: "001-nine-lives", title: "Kishimoto Didn't Invent It" }, { slug: "002-mystere", title: "A Title Without Any Cut" }, null,
       { slug: "003-enigme", title: "A Very Long Title That Nobody Ever Thought of Cutting" }].map(V.subject),
      ["Dragon Ball", "Namor", "Kishimoto", "A Title Without Any Cut", "", "A Very Long Title That…"]);
check("sujets d'une liste : precises quand plusieurs episodes partagent la meme oeuvre, par le titre, sinon par le slug",
      [...V.subjects([...EPISODES, { slug: "014-gta-6-lost-swamp", title: "GTA 6 Has a Real Neighbour" }, { slug: "015-halo-0-x", title: "Halo's X" }]).values()],
      ["Zelda, Ocarina", "Goku", "Dragon Ball", "GTA 6, Vice", "Zelda, Epona", "Jujutsu Kaisen", "Demon Slayer", "Apothecary Diaries", "Halo, Cortana",
       "Zelda, Guardians", "One Piece", "GTA 6, Grassrivers", "Zelda, Master Sword", "GTA 6, Lost Swamp", "Halo, X"]);
check("sujets : un mot de liaison ne precise rien, un sujet coupe laisse sa place a la precision",
      [...V.subjects([{ slug: "001-halo-isle-of-ra", title: "Halo's Drama of an Isle of Ra" }, { slug: "002-halo-cortana", title: "Halo's Cortana Has a Name" },
        { slug: "003-kraken-norway", title: "The Real and Very Old Story Behind Norway" }, { slug: "004-hydra-lerna", title: "The Real and Very Old Story Behind Lerna" }]).values()],
      ["Halo, Isle of Ra", "Halo, Cortana", "Norway", "Lerna"]);
const fr =V.franchises(feps, VNOW, { verdicts: vs });
check("classement des franchises : part poussee lissee, une franchise jugee sur peu de posts ne passe pas devant",
      fr.slice(0, 3).map(f => f.key).concat(fr[fr.length - 1].key), ["demon", "dragon", "jjk", "one"]);
check("libelles des franchises", Object.fromEntries(fr.map(f => [f.key, f.label])),
      { demon: "Demon Slayer", dragon: "Dragon Ball", jjk: "JJK", apothecary: "Apothecary Diaries", halo: "Halo",
        zelda: "Zelda", gta: "GTA 6", one: "One Piece" });
const zelda = fr.find(f => f.key === "zelda");
check("franchise : effectif, a venir, posts pousses, mediane a J+1 par reseau",
      [zelda.n, zelda.upcoming, zelda.posts, zelda.pushed, zelda.nets.tiktok, zelda.nets.instagram.share],
      [3, 1, 9, 2, { n: 3, median24: 262, pushed: 1, share: 1 / 3 }, 0]);

// ── Idées d'épisodes : licences suivies citées dans l'actualité ──
const ARTICLES = [
  ["The Legend of Zelda: Ocarina of Time on Switch 2 is a best-seller", "2026-11-19T08:00:00+00:00"],
  ["Zelda : un remake d'Ocarina of Time", "2026-11-18T08:00:00+00:00"],
  ["Zelda : un remake d'Ocarina of Time", "2026-11-18T09:00:00+00:00"],
  ["The Witcher 4 : nouvelle bande-annonce", "2026-11-17T08:00:00+00:00"],
  ["Witcher 3 remastered en approche", "2026-11-16T08:00:00+00:00"],
  ["The Witcher : un article trop ancien", "2026-10-01T08:00:00+00:00"],
  ["Halogen : des lampes pour joueurs", "2026-11-15T08:00:00+00:00"],
  ["Halo: Campaign Evolved reçoit un mode horde", "2026-11-15T09:00:00+00:00"],
  ["JUJUTSU KAISEN : date de la saison 3", "2026-11-14T08:00:00+00:00"],
  ["The Wolf Among Us: Remastered, la critique", "2026-11-14T09:00:00+00:00"],
  ["Among Us accueille une nouvelle carte", "2026-11-13T08:00:00+00:00"],
  ["Brutal Legend revient en version remasterisée", "2026-11-13T09:00:00+00:00"],
  ["Star Wars Outlaws : un nouveau DLC", "2026-11-12T08:00:00+00:00"],
  ["Dragon Age: The Veilguard reçoit un patch", "2026-11-12T09:00:00+00:00"],
  ["Demon Slayer: Infinity Castle bat un record", "2026-11-11T08:00:00+00:00"],
  ["Loki : une saison 3 évoquée", "2026-11-10T08:00:00+00:00"],
].map(([title, date], i) => ({ title, date_published: date, source: i % 2 ? "Gamekult" : "IGN",
                               url: i === 15 ? "javascript:alert(1)" : `https://example.com/a${i}` }));
const LICENCES = [
  { name: "The Legend of Zelda: Ocarina of Time" }, { name: "The Witcher" }, { name: "Halo: The Master Chief Collection" },
  { title_english: "JUJUTSU KAISEN", title_romaji: "Jujutsu Kaisen" }, "Among Us", "The Wolf Among Us", ["Brütal Legend"],
  { name: "Star Wars: Jedi Knight" }, { name: "Star Wars: Rebellion" }, { name: "Dragon Age" },
  { title_english: "Demon Slayer: Kimetsu no Yaiba", title_romaji: "Kimetsu no Yaiba" }, { name: "Loki" }, { name: "Metro" },
];
const ideas = V.episodeIdeas(ARTICLES, LICENCES, EPISODES, { since: VNOW - 14 * 864e5 });
check("idees : licences citees, du plus au moins d'articles, sans licence absente de l'actualite",
      ideas.map(i => `${i.name} ${i.count} ${i.status}`), [
        "The Legend of Zelda 2 traitee", "The Witcher 2 jamais",
        "Among Us 1 jamais", "Brütal Legend 1 jamais", "Demon Slayer 1 traitee", "Dragon Age 1 jamais", "Halo 1 traitee",
        "Jujutsu Kaisen 1 traitee", "Loki 1 jamais", "Star Wars 1 jamais", "The Wolf Among Us 1 jamais",
      ]);
check("idees : episodes qui traitent deja la licence (nom de la chaine, slug, debut de titre)",
      Object.fromEntries(ideas.filter(i => i.status === "traitee").map(i => [i.name, i.episodes.map(e => e.number)])),
      { "The Legend of Zelda": [1, 5, 10, 13], "Demon Slayer": [7], "Halo": [9], "Jujutsu Kaisen": [6] });
check("idees : exemples du plus recent au plus ancien, doublon de titre compte une fois",
      ideas[0].examples.map(e => [e.title, e.source, e.date]), [
        ["The Legend of Zelda: Ocarina of Time on Switch 2 is a best-seller", "IGN", "2026-11-19T08:00:00.000Z"],
        ["Zelda : un remake d'Ocarina of Time", "Gamekult", "2026-11-18T08:00:00.000Z"]]);
check("idees : lien hors http(s) neutralise", ideas.find(i => i.name === "Loki").examples[0].url, null);
check("idees : rien sans actualite ou sans licence", [V.episodeIdeas([], LICENCES, EPISODES), V.episodeIdeas(ARTICLES, [], EPISODES)], [[], []]);
check("idees : correspondance insensible a la casse et aux accents, mot entier",
      [V.fold("Pokémon: Légendes Z-A"), V.fold("S.T.A.L.K.E.R. 2")], ["pokemon legendes z a", "stalker 2"]);

// ── Collectes déduites des données ────────────────────────────
// Chaque passage relit les compteurs publics sous une même heure ; updated_at
// ne garde que le dernier passage. Les relevés Buffer n'entrent pas.
const COL_NOW = Date.parse("2026-11-24T22:54:00Z");
const colRaw = {
  posts: [{ post_id: "p1", updated_at: "2026-11-24T17:25:16.660+00:00" }, { post_id: "p2", updated_at: "2026-11-24T17:25:16.660+00:00" }],
  readings: [{ post_id: "p1", read_at: "2026-11-24T20:03:00+00:00", views: 10 }],
  live: [
    { post_id: "p1", read_at: "2026-11-24T17:25:16.660+00:00" }, { post_id: "p2", read_at: "2026-11-24T17:25:16.660+00:00" },
    { post_id: "p1", read_at: "2026-11-24T15:52:22.861+00:00" }, { post_id: "p2", read_at: "2026-11-24T15:52:23.120+00:00" },
    { post_id: "p1", read_at: "2026-11-23T22:21:53+00:00" },
    { post_id: "p1", read_at: "2026-11-21T14:29:26+00:00" },
  ],
};
check("collectes : une par heure de releve public, du plus recent au plus ancien, sur deux jours",
      V.collections(colRaw, COL_NOW).map(c => [new Date(c.at).toISOString(), c.posts]),
      [["2026-11-24T17:25:16.660Z", 2], ["2026-11-24T15:52:23.120Z", 2], ["2026-11-23T22:21:53.000Z", 1]]);
check("collectes : un passage sans compteur public lisible compte par sa date de mise a jour",
      V.collections({ ...colRaw, posts: [{ post_id: "p1", updated_at: "2026-11-24T21:41:00+00:00" }] }, COL_NOW)
        .map(c => [new Date(c.at).toISOString().slice(11, 16), c.posts]).slice(0, 2), [["21:41", 0], ["17:25", 2]]);
check("collectes : rien sans donnees", V.collections({}, COL_NOW), []);

// ── Collecte automatique à l'ouverture ────────────────────────
// #13 est programmé le 21/11 : TikTok 17:30, YouTube 19:30, Instagram 23:30 UTC ;
// dernière collecte le 20/11 à 20:50. Instagram #12, dû avant cette collecte, ne compte pas.
const AT1940 = Date.parse("2026-11-21T19:40:00Z");
check("posts devenus dus depuis la derniere collecte", V.dueSince(feps, UPDATED, AT1940).map(d => `${V.label(d.ep)} ${d.net}`),
      ["#13 tiktok", "#13 youtube"]);
check("un post sorti il y a moins de 5 minutes attend encore",
      V.dueSince(feps, UPDATED, Date.parse("2026-11-21T19:33:00Z")).map(d => d.net), ["tiktok"]);
check("relance automatique : decisions", [
  V.autoRefresh(feps, UPDATED, AT1940, null).reason,
  V.autoRefresh(feps, UPDATED, AT1940, AT1940 - 10 * 60000).reason,
  V.autoRefresh(feps, UPDATED, AT1940, AT1940 - 40 * 60000).go,
  V.autoRefresh(feps, "2026-11-21T19:36:00Z", AT1940, null).reason,
  V.autoRefresh(feps, null, AT1940, null).reason,
  V.autoRefresh(feps, Date.parse(UPDATED), AT1940, AT1940 + 864e5).go,
], ["due", "recent", true, "nothing", "unknown", true]);
check("relance automatique : prochaine relance possible 30 min apres la derniere",
      V.autoRefresh(feps, UPDATED, AT1940, AT1940 - 10 * 60000).next, AT1940 + 20 * 60000);

// ── Un post reprogrammé dans Buffer ───────────────────────────
// #8 a fait 0 vue sur TikTok, #10 n'en a fait que 9 sur YouTube, et le post Instagram
// de #6 a été supprimé. Le même épisode repart, en un nouveau post ; plus rien d'autre
// n'est programmé.
{
  const redo = (id, episode, network, more) => ({ post_id: id, episode, network, status: "scheduled", due_at: "2026-11-21T17:30:00+00:00", sent_at: null, updated_at: UPDATED, ...more });
  const tt8 = more => redo("tiktok-8b", "008-apothecary-powder", "tiktok", more), yt10b = redo("youtube-10b", "010-zelda-guardians", "youtube", { due_at: "2026-11-22T19:00:00+00:00" });
  // Le nouveau post arrive avant ou après l'ancien : l'ordre des lignes ne change rien.
  const withPosts = (...posts) => V.build({ ...fx, posts: [...posts, ...fx.posts.filter(p => p.status !== "scheduled")] });
  const o = { updatedAt: UPDATED }, listed = (eps, now = VNOW, opts = o) => V.toRepublish(eps, now, opts).map(r => `${V.label(r.ep)} ${r.net} ${r.reason}`);
  const lamp = (eps, key, now = VNOW, opts = o) => V.lamps(eps, now, opts).filter(l => l.key === key).map(l => l.text);
  const bare = withPosts(), both = withPosts(tt8(), yt10b), end = V.queueEnd(both, VNOW);
  check("reprogramme : la file s'arrete a lui, le voyant ne dit plus que rien n'est prevu",
        [V.queueEnd(bare, VNOW), V.label(end.ep), end.days, lamp(bare, "buffer"), lamp(both, "buffer")], [null, "#10", 2, ["rien de prévu"], ["#10, puis rien"]]);
  check("reprogramme : une ligne a son jour, avec ce seul post",
        V.programme(both, VNOW).map(({ ep, due }) => [V.label(ep), new Date(due).toISOString().slice(0, 16), V.NETWORKS.filter(n => V.slot(ep, n.id)).map(n => n.id).join()]),
        [["#8", "2026-11-21T17:30", "tiktok"], ["#10", "2026-11-22T19:00", "youtube"]]);
  check("reprogramme : le meme episode sur deux lignes ne double pas son sujet", [...V.subjects([bare[0], { ...bare[0] }])], [...V.subjects([bare[0]])]);
  const twice = [tt8(), tt8({ post_id: "tiktok-8c", due_at: "2026-11-24T17:30:00+00:00" })];
  check("reprogramme deux fois sur le meme reseau : le plus tardif, dans l'ordre des lignes de l'onglet comme du Brief",
        [twice, [...twice].reverse()].map(rows => V.queueEnd(withPosts(...rows), VNOW).days), [4, 4]);
  check("reprogramme : la phrase l'annonce", V.headline(both, VNOW, o).split(", ")[1], nb("prochain post demain à_18_h_30"));
  check("reprogramme : a son heure, une collecte part seule", V.autoRefresh(both, UPDATED, AT1940, null).due.map(d => `${V.label(d.ep)} ${d.net}`), ["#8 tiktok"]);
  check("reprogramme : jusqu'a sa sortie, la grille garde le post parti", [V.slot(both.find(e => e.number === 8), "tiktok").postId, V.verdicts(both, VNOW).filter(v => v.net === "tiktok" && v.ep.number === 8).map(v => v.verdict)], ["tiktok-8", ["zero"]]);
  check("reprogramme : il n'est plus a republier, ni son reseau a verifier", [listed(bare).filter(r => !listed(both).includes(r)), lamp(bare, "youtube").length, lamp(both, "youtube").length], [["#10 youtube zero", "#8 tiktok zero"], 1, 0]);
  check("reprogramme : le prompt le donne parmi les posts programmes",
        V.prompt({ ...fx, posts: [...fx.posts.filter(p => p.status !== "scheduled"), tt8()] }, VNOW).split("## Programmés, pas encore en ligne\n")[1].trim(), "- #8 « The Apothecary Diaries' Poison Powder » (format 1) : TikTok sam. 21 nov. à 18:30");
  const night = Date.parse("2026-11-21T21:00:00Z"), after = { updatedAt: night };
  check("reprogramme : toujours pas parti deux heures apres l'heure prevue, il se signale", [listed(withPosts(tt8()), night, after)[0], V.lamps(withPosts(tt8()), night, after).find(l => l.key === "tiktok").long.split(". ")[1]],
        ["#8 tiktok unsent", nb("#8 devait partir aujourd'hui à_18_h_30")]);
  const out = withPosts(tt8({ status: "sent", sent_at: "2026-11-21T17:31:00+00:00" })), ep8 = out.find(e => e.number === 8);
  check("reprogramme : une fois sorti, il remplace l'ancien", [V.slot(ep8, "tiktok").postId, ep8.again, listed(out, night, after).includes("#8 tiktok zero")], ["tiktok-8b", undefined, false]);
  const ig6 = redo("instagram-6b", "006-jjk-sukuna", "instagram", { due_at: "2026-11-22T20:00:00+00:00" }), lost = withPosts(ig6), late = Date.parse("2026-11-23T09:00:00Z");
  check("reprogramme apres une suppression : une ligne a son nouveau jour, pas a celui des posts deja partis",
        [V.programme(lost, VNOW).map(({ ep, due }) => [V.label(ep), V.dayLabel(due, VNOW), Object.keys(ep.posts).join()]), V.queueEnd(lost, VNOW).days], [[["#6", "dim. 22 nov.", "instagram"]], 2]);
  check("reprogramme apres une suppression : compte une fois, a son heure comme en retard",
        [listed(lost), V.dueSince(lost, UPDATED, late).map(d => `${V.label(d.ep)} ${d.net}`), listed(lost, late, { updatedAt: late })].map(list => list.filter(r => r.startsWith("#6 "))), [[], ["#6 instagram"], ["#6 instagram unsent"]]);
  check("reprogramme : un echec ou un brouillon sans date ne comptent pas, le post reste a republier",
        [{ status: "error" }, { status: "draft", due_at: null }].map(more => withPosts(tt8(more))).map(eps => [V.queueEnd(eps, VNOW), listed(eps).includes("#8 tiktok zero")]), [[null, true], [null, true]]);
}

// ── Jours de la semaine (jour local de mise en ligne) ─────────
// Les dimanches 8 et 15 novembre : TikTok #1 test et #8 zéro, YouTube #1 et #8 poussés.
const week = V.byWeekday(vs);
check("poussés par jour de semaine", [week[6].label, week[6].nets.tiktok, week[6].nets.youtube],
      ["dimanche", { n: 2, pushed: 0 }, { n: 2, pushed: 2 }]);
check("jours de semaine : chaque post juge compte une fois",
      V.NETWORKS.map(n => week.reduce((t, d) => t + d.nets[n.id].n, 0)),
      V.NETWORKS.map(n => vs.filter(v => v.net === n.id && v.verdict).length));

// ── Prompt enrichi : verdicts, alertes, à republier, franchises ──
const mdF = V.prompt(fx, VNOW);
check("prompt : nouvelles sections a leur place",
      ["## État au", "## Alertes en cours", "## Posts poussés, 7 derniers", "## Épisodes en ligne", "## Détail des posts",
       "## À republier", "## Franchises", "## Posts poussés par jour", "## Vues gagnées", "## Programmés"]
        .map(h => mdF.indexOf(h)).every((i, k, a) => i > 0 && (k === 0 || i > a[k - 1])), true);
check("prompt : alertes de diffusion jointes", mdF.includes("- [alerte] TikTok : 5 posts d'affilée sans diffusion (#8 à #12)"), true);
check("prompt : verdict et decollage dans le detail des posts",
      (mdF.split("\n").find(l => l.startsWith("| #6 | TikTok |")) || "").includes("| poussé, décolle |"), true);
check("prompt : taux pousses par reseau", (mdF.split("\n").find(l => l.startsWith("| TikTok | 2 sur 7")) || "").length > 0, true);
check("prompt : posts a republier", mdF.includes("- #11 « One Piece's Loki Is Bound » sur Instagram : jamais programmé sur ce réseau"), true);
check("prompt : Buffer relit une quarantaine de jours, pas 31", [/31 (derniers )?jours/.test(mdF), mdF.includes("d'une quarantaine de jours")], [false, true]);
check("prompt : section des idees, titres annonces comme des donnees",
      [V.ideasPrompt(ideas).split("\n")[2], V.ideasPrompt(ideas).includes("contenu tiers"), V.ideasPrompt([])],
      [`- The Legend of Zelda : ${V.plural(2, "article", "articles")}, déjà traitée (#1, #5, #10, #13). Exemples : « The Legend of Zelda: Ocarina of Time on Switch 2 is a best-seller » (IGN) ; « Zelda : un remake d'Ocarina of Time » (Gamekult)`,
       true, ""]);

// ── Chargeur des idées d'épisodes (cockpit/lib/data-loader.js, T2.creator_ideas) ──
// Script navigateur : deux bouchons suffisent à le charger sous node (window,
// DOMParser), et window.sb.query répond à la place de Supabase.
globalThis.window = globalThis.window || {};
globalThis.DOMParser = globalThis.DOMParser || class { parseFromString(raw) { return { body: { textContent: String(raw) } }; } };
const asked = [];
let failNext = false;
const page = (n, at) => Array.from({ length: n }, (_, i) => ({ t: `Titre ${at + i}`, u: `https://example.com/${at + i}`, s: "IGN", d: "2026-11-20T08:00:00+00:00" }));
window.SUPABASE_URL = "https://example.supabase.co";
window.sb = {
  freshHeaders: async () => ({}),
  query: async (table, qs) => {
    asked.push([table, qs]);
    if (failNext) { failNext = false; throw new Error("503"); }
    const offset = Number((/offset=(\d+)/.exec(qs) || [])[1] || 0);
    if (table === "gaming_articles") return offset === 0 ? page(1000, 0) : page(5, 1000);
    if (table === "anime_articles") return page(2, 5000);
    if (table === "game_franchises") return [{ name: "The Legend of Zelda" }];
    if (table === "media_franchises") return [{ title_english: "Frieren: Beyond Journey's End", title_romaji: "Sousou no Frieren" }];
    return [];
  },
};
require(join(here, "..", "cockpit", "lib", "data-loader.js"));
const DL = window.cockpitDataLoader;
failNext = true;
const firstTry = await DL.T2.creator_ideas().then(() => "ok", e => e.message);
const loaded = await DL.T2.creator_ideas();
check("idees : un echec n'est pas garde en cache, l'appel suivant relit", firstTry, "503");
check("idees : titres des deux flux, pages suivies, colonnes renommees remises en clair",
      [loaded.articles.length, loaded.articles[0], loaded.articles[1006].title],
      [1007, { title: "Titre 0", url: "https://example.com/0", source: "IGN", date_published: "2026-11-20T08:00:00+00:00" }, "Titre 5001"]);
check("idees : noms des licences seulement", loaded.licences.length, 2);
const qsOf = t => asked.filter(([table]) => table === t).map(([, qs]) => qs);
check("idees : requetes legeres (quatre colonnes, 14 jours, plus recents d'abord, licences suivies seulement)", [
  qsOf("gaming_articles")[1].startsWith("select=t:title,u:url,s:source,d:date_published&date_published=gte."),
  qsOf("gaming_articles")[1].includes("&order=date_published.desc&limit=1000&offset=0"),
  qsOf("gaming_articles").some(q => q.includes("offset=1000")),
  qsOf("game_franchises")[1], qsOf("media_franchises")[1],
], [true, true, true, "select=name&watched=is.true&limit=2000", "select=title_english,title_romaji&limit=1000"]);
check("idees : fenetre de 14 jours", Math.round((Date.now() - Date.parse(loaded.since)) / 864e5), 14);
check("dates : le premier du mois en ordinal", [V.dLong, V.dShort].flatMap(f => [1, 11, 21].map(d => f.format(new Date(2026, 11, d).getTime()))),
      ["mar. 1er déc.", "ven. 11 déc.", "lun. 21 déc.", "1er déc.", "11 déc.", "21 déc."]);
check("noms d'episodes : trois au plus, puis le compte", [1, 3, 5].map(n => V.labels(Array.from({ length: n }, (_, i) => ({ number: i + 1 })))),
      ["#1", "#1, #2 et #3", "#1, #2 et 3\u00a0autres"]);

// Les idées se chargent après le montage : l'onglet s'ouvre sans les attendre.
await DL.loadPanel("creator");
check("chargement de l'onglet : cinq listes, sans attendre les idees",
      Object.keys(window.CREATOR_DATA).sort().map(k => [k, Array.isArray(window.CREATOR_DATA[k])]),
      ["audience", "episodes", "live", "posts", "readings"].map(k => [k, true]));

if (failures) { console.log(`\n${failures} echec(s)`); process.exit(1); }
console.log("\nTous les tests passent.");
