// Tests du module de présentation de l'onglet Once Upon a Nerd (JS pur, sans DOM).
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
check("un jour par date depuis la premiere publication", days.map(d => d.total), [117, 233, 0]);
check("repartition par reseau du 9 octobre", days[1].vals, { tiktok: 183, youtube: 50, instagram: 0 });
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
      { followers: 25, likes: null, day: "2026-10-09", change: 15 });
check("fraicheur : dernier releve Buffer", V.freshness(raw).metricsAt, "2026-10-09T20:00:00.000Z");

// ── Formats ───────────────────────────────────────────────────
check("echelle ronde", V.niceScale(350), { max: 400, step: 100 });
check("echelle vide", V.niceScale(0), { max: 10, step: 5 });
check("libelle de jour", V.dayLabel(Date.parse("2026-10-11T16:30:00Z"), NOW), "demain");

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
check("decollage : gain du 2e jour hors norme", [tt6.v24, tt6.v48, tt6.gain2, Math.round(tt6.gain2Ratio * 100), tt6.takeoff],
      [800, 4444, 3644, 456, true]);
check("decollages : seul #6 TikTok (YouTube #11 : +141 vues sur 32, pas assez)",
      V.takeoffs(feps, VNOW).map(v => `${v.net} ${v.ep.number}`), ["tiktok 6"]);
check("seuil de decollage par reseau : +30 % suffit sur TikTok, pas sur YouTube",
      [V.isTakeoff(700, 1000, "tiktok"), V.isTakeoff(700, 1000, "youtube"), V.isTakeoff(0, 900, "instagram")], [true, false, true]);
check("seuils recalibrables sans toucher au code",
      V.verdicts(feps, VNOW, { pushAt: { tiktok: 900, youtube: 600, instagram: 800 } }).filter(v => v.net === "tiktok" && v.verdict === "pousse").length, 0);
check("aucun verdict avant 24 h ni sans releve",
      V.verdicts(feps, Date.parse("2026-11-08T20:00:00Z")).map(v => [v.net, v.verdict, v.v24]), [["tiktok", null, null], ["youtube", null, null]]);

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
const fr = V.franchises(feps, VNOW, { verdicts: vs });
check("classement des franchises : part poussee lissee, une franchise jugee sur peu de posts ne passe pas devant",
      fr.slice(0, 3).map(f => f.key).concat(fr[fr.length - 1].key), ["demon", "dragon", "jjk", "one"]);
check("libelles des franchises", Object.fromEntries(fr.map(f => [f.key, f.label])),
      { demon: "Demon Slayer", dragon: "Dragon Ball", jjk: "JJK", apothecary: "Apothecary", halo: "Halo",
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
check("idees : requetes legeres (quatre colonnes, 14 jours, plus recents d'abord, pas de select *)", [
  qsOf("gaming_articles")[1].startsWith("select=t:title,u:url,s:source,d:date_published&date_published=gte."),
  qsOf("gaming_articles")[1].includes("&order=date_published.desc&limit=1000&offset=0"),
  qsOf("gaming_articles").some(q => q.includes("offset=1000")),
  qsOf("game_franchises")[1], qsOf("media_franchises")[1],
], [true, true, true, "select=name&limit=2000", "select=title_english,title_romaji&limit=1000"]);
check("idees : fenetre de 14 jours", Math.round((Date.now() - Date.parse(loaded.since)) / 864e5), 14);
// L'onglet réel remplace la démo, idées comprises (elles se chargent après le montage).
window.CREATOR_DATA = { _demo: true, ideas: { articles: [1], licences: [1] } };
await DL.loadPanel("creator");
check("chargement de l'onglet : les idees de demo ne restent pas en production",
      [window.CREATOR_DATA._demo, window.CREATOR_DATA.ideas, Array.isArray(window.CREATOR_DATA.posts)], [false, null, true]);

if (failures) { console.log(`\n${failures} echec(s)`); process.exit(1); }
console.log("\nTous les tests passent.");
