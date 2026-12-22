// ═══════════════════════════════════════════════════════════════
// CREATOR_DATA : démo de l'onglet « Once Upon a Nerd » (mode file://)
// ─────────────────────────────────────────────
// Mêmes formes que les tables creator_* : le loader (case "creator") remplace
// tout, y compris par des tables vides, et passe `_demo` à false. Les chiffres
// et les titres ci-dessous sont inventés, relatifs à l'heure d'ouverture. Ils
// font vivre chaque bloc de l'onglet : verdicts à J+1 (poussé, test, non
// diffusé), un décollage, une série TikTok sans diffusion, un post supprimé,
// un échec, un post pas parti, un réseau oublié, des chiffres figés, des
// collectes à heures irrégulières, et les idées d'épisodes (`ideas`, propre à
// la démo : en vrai, l'onglet les charge après son montage).
// ═══════════════════════════════════════════════════════════════

(function () {
  const DAY = 864e5, HOUR = 36e5, NOW = Date.now();
  const midnight = new Date(); midnight.setHours(0, 0, 0, 0);
  const at = (days, h, m) => midnight.getTime() + days * DAY + (h * 60 + m) * 60000;
  const iso = t => new Date(t).toISOString();
  // Créneaux (heure locale) : TikTok 18:30, YouTube 20:00, Instagram 00:30 le lendemain.
  // tau : rythme de montée des vues (jours) ; un post a l'essentiel de ses vues en 24 h.
  const SLOTS = { tiktok: { h: 18, m: 30, shift: 0, tau: 0.35 },
                  youtube: { h: 20, m: 0, shift: 0, tau: 0.8 },
                  instagram: { h: 0, m: 30, shift: 1, tau: 0.5 } };
  // [slug, titre, vues à J+1 TikTok, YouTube, Instagram]. null : statut particulier (voir STATUS).
  const SHOWS = [
    ["001-naruto-nine-tails", "Kishimoto Didn't Invent the Nine-Tails. He Inherited It.", 260, 840, 140],
    ["002-jjk-sukuna", "Jujutsu Kaisen's Sukuna Shares His Name With a Two-Faced Man Recorded in 720", 280, 430, 1170],
    ["003-demon-slayer-ichimatsu", "Demon Slayer Couldn't Trademark Tanjiro's Pattern. The Reason Is 280 Years Old.", 275, 1200, 970],
    ["004-dragon-ball-goku", "Goku's Name, Cloud and Staff Come From a 1592 Novel", 250, 110, 110],
    ["005-naruto-shukaku", "Naruto's Shukaku Has the Same Name as a Tanuki Monk From a Japanese Temple Legend", 770, 190, 260],
    ["006-zelda-korok", "Zelda's Koroks Borrow Their Look From a Forest Spirit", 800, 70, null],
    ["007-pokemon-ninetales", "Pokémon's Ninetales Comes From a Nine-Tailed Fox Legend", 790, 1310, 220],
    ["008-one-piece-sun-god", "One Piece's Sun God Has an Ancient Ancestor", 310, 830, 180],
    ["009-elden-ring-erdtree", "Elden Ring's Erdtree Echoes the Norse World Tree", 920, 130, 1350],
    ["010-zelda-lynel", "Zelda's Lynels Are Centaurs With a Lion's Face", 640, 610, 210],
    ["011-hollow-knight-mantis", "Hollow Knight's Mantis Lords Mirror a Real Insect Court", 330, 480, null],
    ["012-final-fantasy-bahamut", "Final Fantasy's Bahamut Was a Fish Before It Was a Dragon", 0, 8, 240],
    ["013-zelda-hylia", "Zelda's Goddess Hylia Has a Greek Mirror", 0, 950, 900],
    ["014-pokemon-sableye", "Pokémon's Sableye Comes From a Real Goblin Sighting", 0, 700, null],
    ["015-one-piece-kraken", "One Piece's Kraken Swims Out of Norse Sagas", 0, 520, null],
    ["016-spirited-away-yubaba", "Spirited Away's Yubaba Is a Classic Mountain Witch", 0, 560, 400],
    ["017-witcher-leshen", "The Witcher's Leshen Is a Slavic Forest Lord", 0, 0, 0],
    ["018-zelda-gerudo", "Zelda's Gerudo Echo a Desert Legend", 0, 0, 0],
    ["019-pokemon-gengar", "Pokémon's Gengar Looks Like a Doppelgänger Myth", 0, 0, 0],
  ];
  const TODAY = 15;                                          // #16 sort aujourd'hui, #17 à #19 ensuite
  // Cas particuliers : Instagram #6 supprimé de Buffer, #11 jamais programmé,
  // #14 en échec, #15 toujours pas parti ; Instagram #12 n'est plus relu après
  // son premier relevé (chiffres figés) ; YouTube #14 décolle le 2e jour.
  const STATUS = { "6|instagram": "missing", "11|instagram": "absent", "14|instagram": "error", "15|instagram": "late" };
  const FROZEN = { "12|instagram": true };
  const TAKEOFF = { "14|youtube": 1200 };

  // Collectes : quatre passages par jour à heures irrégulières, plus une il y a 25 min.
  const LAST = NOW - 25 * 60000;
  const collects = [];
  for (let d = -16; d <= 0; d++) for (const [h, m] of [[7, 40], [13, 20], [19, 5], [21, 45]]) {
    const t = at(d, h, m);
    if (t < LAST) collects.push(t);
  }
  collects.push(LAST);

  const viewsAt = (v24, tau, age, extra) => {
    if (age <= 0) return 0;
    let v = v24 * (1 - Math.exp(-age / tau)) / (1 - Math.exp(-1 / tau));
    if (extra && age > 1) v += extra * (1 - Math.exp(-(age - 1) / 0.5));
    return Math.round(v);
  };

  const episodes = [], posts = [], readings = [], live = [];
  SHOWS.forEach(([slug, title, ...v24s], i) => {
    const n = i + 1, day0 = i - TODAY;
    episodes.push({ slug, number: n, title, video_seconds: 64 + (i % 5), first_due_at: iso(at(day0, 18, 30)) });
    Object.entries(SLOTS).forEach(([net, s], k) => {
      const key = `${n}|${net}`, st = STATUS[key];
      if (st === "absent") return;
      const due = at(day0 + s.shift, s.h, s.m);
      const sent = !st && due < LAST;
      const status = st === "missing" ? "missing" : st === "error" ? "error" : sent ? "sent" : "scheduled";
      const postId = `demo-${n}-${net}`;
      posts.push({ post_id: postId, episode: slug, network: net, status, due_at: iso(due),
                   sent_at: sent ? iso(due + 90000) : null, url: sent ? `https://example.com/demo/${postId}` : null,
                   error: status === "error" ? "Media processing failed" : null, updated_at: iso(LAST) });
      if (!sent) return;
      const t0 = due + 90000, v24 = v24s[k], extra = TAKEOFF[key] || 0;
      const row = (t, views) => ({ post_id: postId, read_at: iso(t), views,
                                   reactions: Math.round(views * 0.06), comments: Math.round(views * 0.006),
                                   shares: Math.round(views * 0.01), saves: net === "instagram" ? Math.round(views * 0.02) : null,
                                   reach: Math.round(views * 0.8), impressions: null, follows: null,
                                   avg_watch_s: net === "youtube" ? null : 18 + (i % 3) * 6, total_watch_min: null,
                                   engagement_rate: null });
      // Buffer : un passage par jour, vers 22:00.
      for (let d = 0; ; d++) {
        const t = at(day0 + s.shift + d, 22, 1);
        if (t > LAST) break;
        if (t <= t0) continue;
        readings.push(row(t, viewsAt(v24, s.tau, (t - t0) / DAY, extra)));
        if (FROZEN[key]) break;
      }
      // Compteurs publics : TikTok et YouTube, à chaque collecte, pendant 14 jours.
      if (net === "instagram") return;
      for (const t of collects) {
        if (t <= t0 || t - t0 > 14 * DAY) continue;
        const views = viewsAt(v24, s.tau, (t - t0) / DAY, extra);
        live.push({ post_id: postId, read_at: iso(t), views, likes: Math.round(views * 0.06),
                    comments: net === "tiktok" ? Math.round(views * 0.006) : null, shares: null, saves: null });
      }
    });
  });

  const ymd = t => { const d = new Date(t); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
  const audience = [
    { network: "tiktok", day: ymd(midnight.getTime() - 7 * DAY), followers: 40, likes: 300 },
    { network: "tiktok", day: ymd(midnight.getTime()), followers: 212, likes: 1900 },
    { network: "youtube", day: ymd(midnight.getTime() - 7 * DAY), followers: 11, likes: null },
    { network: "youtube", day: ymd(midnight.getTime()), followers: 18, likes: null },
  ];

  // Idées d'épisodes : titres d'actualité et licences suivies, inventés.
  const NEWS = [
    ["Star Wars : un guide des jeux de la saga", 1], ["Star Wars : les bandes-annonces de l'année", 3],
    ["Star Wars : pourquoi les jeux de stratégie reviennent", 5],
    ["The Legend of Zelda : trente ans de donjons", 1], ["Zelda : les énigmes les plus retorses de la série", 2],
    ["Frieren : notre critique de la saison", 1], ["Frieren : les personnages secondaires à suivre", 3],
    ["Resident Evil : classement des épisodes", 4], ["Resident Evil : les décors qui ont marqué les joueurs", 8],
    ["The Witcher : le bestiaire expliqué aux débutants", 2], ["One Piece : où en est l'arc en cours", 2],
    ["Pokémon : les créatures inspirées de légendes", 4], ["Elden Ring : les boss optionnels à ne pas manquer", 6],
    ["Final Fantasy : la musique de la série en concert", 9], ["Hollow Knight : guide des charmes", 11],
    ["Les sorties jeux vidéo de la semaine", 1], ["Le calendrier des anime de la saison", 2],
  ];
  const ideas = {
    articles: NEWS.map(([title, ago], k) => ({
      title, url: `https://example.com/demo/actu-${k + 1}`, source: k % 3 === 0 ? "Démo Anime" : "Démo Gaming",
      date_published: iso(NOW - ago * DAY - (k % 5) * HOUR) })),
    licences: [
      { name: "The Legend of Zelda" }, { name: "Pokémon" }, { name: "Star Wars" }, { name: "The Witcher" },
      { name: "Hollow Knight" }, { name: "Elden Ring" }, { name: "Final Fantasy" }, { name: "Resident Evil" },
      { title_english: "One Piece", title_romaji: "One Piece" },
      { title_english: "Frieren: Beyond Journey's End", title_romaji: "Sousou no Frieren" },
      { title_english: "Spirited Away", title_romaji: "Sen to Chihiro no Kamikakushi" },
    ],
  };
  window.CREATOR_DATA = { _demo: true, episodes, posts, readings, live, audience, ideas };
})();
