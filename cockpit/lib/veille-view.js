// cockpit/lib/veille-view.js
// Ce que la Veille calcule à partir de ses articles : les sujets que plusieurs
// rédactions reprennent et, pour Claude, les versions qui apportent du neuf.
// Pur, testé sous node (tests/test_veille_view.mjs) ; affiché par
// cockpit/panel-veille.jsx.
(function () {
  const HOUR = 3600000, DAY = 24 * HOUR;
  const midnight = (t, shift = 0) => { const d = new Date(t); return new Date(d.getFullYear(), d.getMonth(), d.getDate() + shift).getTime(); };

  // ── Sujets repris par plusieurs sources ───────────────────────────────
  // Deux titres parlent du même sujet quand ils partagent des mots rares dans
  // l'onglet : un nom propre pèse lourd, « nouveau » ne pèse rien. Un article
  // rejoint un sujet s'il ressemble à l'un de ses titres ET, en moyenne, à
  // tous : sans la moyenne, les sujets s'enchaînent et avalent tout l'onglet.
  const STOP = new Set((
    "aux avec ces cet cette dans des elle elles encore entre est eux face font ils les leur leurs lui mais meme moins mon nos notre nous ont par pas plus pour pourquoi quand que quel quelle quelles quels qui sans ses son sont sous sur tes toi ton tous tout toute toutes tres une vers veut veulent vont vos votre vous "
    + "apres avant chez comme comment contre deja depuis dont donc etre etait ete fait faire faut fois ici jamais jour jours jusqu mois ans annee annees peu peut peuvent puis quoi rien selon serait sera seront soir toujours trois deux quatre cinq dix premier premiere premiers derniere dernier dernieres derniers nouveau nouvelle nouveaux nouvelles grand grande bien bon bonne autre autres aussi ainsi alors cela ceux celui celle "
    + "the and for are was were has had have not you your his her its our their they them this that these those with from into over under after before about than then there here what when where which while who whom why how will would could should can may might must just only also more most less very much many some any all both each few another such own same too now new first last next best top year years month months week weeks day days today time one two three four five six get gets got make makes made take takes say says said see look like want wants need needs help helps back down off out per via use using used uses let lets does did done being been "
    + "exclusive exclusif direct live video videos photo photos review reviews interview guide test critique episode season saison trailer bande annonce update updates news actu 2025 2026 2027 2028 van der von den del los las model models agent agents open weight coding frontier learning data language"
  ).split(" "));
  const bare = (s) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  const singular = (w) => (w.length > 4 ? w.replace(/s$/, "") : w);
  // Des mots d'affiche : deux titres qui les partagent n'ont pas pour autant une
  // œuvre en commun.
  const POSTER = new Set("actor actress additional angeles anime announced announces award box cast director ending film films live look los main manga movie movies nomination office opening part premiere promo reveals scene scenes second series show shows song special staff star stars teaser theme third unveils visual york".split(" ").map(singular));
  function rareWords(title) {
    const text = bare(title).replace(/[’‘`]/g, "'").replace(/\b[a-z]{1,2}'/g, " ").replace(/'s\b/g, "");
    return new Set((text.match(/[a-z0-9]{3,}/g) || []).filter((w) => !STOP.has(w)).map(singular));
  }
  // Les noms d'un titre, par paires de mots à capitale qui se suivent : « legend
  // zelda », « gilded age ». Une ponctuation les sépare, un petit mot non.
  function namesIn(title, rare) {
    const out = new Set(), words = title.replace(/[’‘`]/g, "'").replace(/\b\p{L}{1,2}'(?=\p{L})/gu, " ").replace(/'s\b/g, "").match(/[\p{L}\d]+|[^\p{L}\d\s]+/gu) || [];
    let before = null;
    for (const raw of words) {
      const w = singular(bare(raw));
      if (!/[\p{L}\d]/u.test(raw)) { before = null; continue; }
      if (w.length < 3 || STOP.has(w)) continue;
      const name = /^\p{Lu}/u.test(raw) && !/\d/.test(raw) && !POSTER.has(w) && rare(w) ? w : null;
      if (name && before) out.add(before + " " + name);
      before = name;
    }
    return out;
  }
  const isFrench = (x) => ((x.title + " " + x.text).match(/\b(?:le|la|les|des|du|une|est|pour|dans|sur|avec|qui|que|aux|son)\b/gi) || []).length > 2;
  // Une même maison de presse ne fait qu'une voix : ses titres se reprennent.
  const HOUSES = { Deadline: "Penske", Variety: "Penske", "Hollywood Reporter": "Penske", IndieWire: "Penske" };
  const voices = (list) => new Set(list.map((x) => HOUSES[x.source] || x.source)).size;

  // items : du plus récent au plus ancien. Rend les sujets traités par au moins
  // deux sources, celui dont on parle le plus aujourd'hui en tête :
  // { id, list, sources, lead, at, fresh, voices, shared }. at : son dernier
  // article. fresh, voices : les rédactions des dernières 24 heures, puis en tout.
  // lead : l'article qui le dit le mieux parmi ceux des douze heures d'avant le
  // dernier, en français et avec un résumé de préférence. shared : plusieurs
  // rédactions, pas un billet republié tel quel.
  function findStories(items, now, works) {
    // « Cyclo-cross. Coupe du Monde - » ouvre dix titres : une rubrique, pas un sujet.
    const label = (x) => (/^(.{4,60}?)\s[–-]\s/.exec(x.title) || [])[1], labels = new Map(), seen = new Map();
    items.forEach((x) => labels.set(label(x), (labels.get(label(x)) || 0) + 1));
    const bags = items.map((x) => rareWords(label(x) && labels.get(label(x)) > 2 ? x.title.slice(label(x).length) : x.title));
    bags.forEach((b) => b.forEach((w) => seen.set(w, (seen.get(w) || 0) + 1)));
    const weight = (w) => Math.log(items.length / seen.get(w)) ** 2;
    const size = bags.map((b) => Math.sqrt([...b].reduce((s, w) => s + weight(w), 0)) || 1);
    const names = works ? items.map((x) => namesIn(x.title, (w) => (seen.get(w) || 0) <= 6)) : null;
    const alike = (i, j) => {
      let n = 0, s = 0;
      bags[i].forEach((w) => { if (bags[j].has(w)) { n++; s += weight(w); } });
      const score = n > 1 ? s / (size[i] * size[j]) : 0;
      const named = names && Math.abs(items[i].at - items[j].at) <= DAY && [...names[i]].some((p) => names[j].has(p));
      return { score: named ? Math.max(score, .6) : score, same: named || score >= (n > 2 ? .26 : .5) };
    };
    const groups = [];
    for (let i = items.length - 1; i >= 0; i--) {
      let best = null, top = 0;
      for (const g of groups) {
        if (items[i].at - items[g[g.length - 1]].at > 2 * DAY) continue;
        const near = g.map((j) => alike(i, j));
        if (!near.some((a) => a.same)) continue;
        const mean = near.reduce((s, a) => s + a.score, 0) / near.length;
        const score = mean + Math.max(...near.map((a) => a.score));
        if (mean >= .18 && score > top) { best = g; top = score; }
      }
      if (best) best.push(i); else groups.push([i]);
    }
    const said = (i, g) => (items[i].text ? 4 : 0) + (items[i].fr ? 2 : 0) + g.reduce((s, j) => s + (i === j ? 0 : alike(i, j).score), 0) / (g.length - 1);
    // À égalité, les œuvres passent avant les affaires du secteur.
    const trade = (s) => (works && s.lead.cat === "industry" ? 1 : 0);
    return groups.filter((g) => new Set(g.map((i) => items[i].source)).size > 1).map((g) => {
      const at = items[g[g.length - 1]].at, lead = g.filter((i) => at - items[i].at <= DAY / 2).reduce((a, b) => (said(b, g) >= said(a, g) ? b : a));
      const list = g.map((i) => items[i]).reverse(), all = voices(list);
      return {
        id: list[list.length - 1].id, list, at, lead: items[lead], sources: [...new Set(list.map((x) => x.source))],
        fresh: voices(list.filter((x) => now - x.at <= DAY)), voices: all, shared: all > 1 && new Set(list.map((x) => x.title)).size > 1,
      };
    }).sort((a, b) => b.fresh - a.fresh || b.voices - a.voices || trade(a) - trade(b) || b.at - a.at);
  }

  // ── Versions (Claude) ─────────────────────────────────────────────────
  // Une version de corrections ne cache pas celle de la veille : on met en avant
  // la dernière qui apporte du neuf, et on dit d'un mot ce qui a suivi.
  const ROUTINE = /^(?:Corrections|Entretien|Documentation|Retours en arrière)$/, FIX = /^(?:Fix(?:e[sd])?|Bug fix(?:es)?|Bump(?:ed|s)?|Reverted|Updated bundled)\b/i;
  const newIn = (x) => (x.notes || []).filter((g) => !ROUTINE.test(g.title || "")).flatMap((g) => g.items).filter((s) => !FIX.test(s));
  const notesOf = (x) => (x.notes || []).flatMap((g) => g.items);
  const productOf = (x) => [x.version.product, x.version.part].filter(Boolean).join(" ");
  // « SDK Python 2.24.0 et TypeScript 1.24.0 » : le début commun se dit une fois.
  function together(a, b) {
    const x = a.split(" "), y = b.split(" ");
    while (y.length > 1 && x[0] === y[0]) { x.shift(); y.shift(); }
    return a + " et " + y.join(" ");
  }
  // Deux paquets publiés ensemble avec les mêmes notes ne font qu'une ligne,
  // qu'ils apportent du neuf ou de simples corrections.
  function findTwins(items) {
    const said = (x) => (newIn(x).length ? newIn(x) : notesOf(x)), list = items.filter((x) => x.version && said(x).length), out = [], used = new Set();
    list.forEach((a, i) => {
      const b = !used.has(a.id) && list.slice(i + 1).find((y) => {
        if (used.has(y.id) || productOf(y) === productOf(a) || Math.abs(a.at - y.at) > HOUR) return false;
        const p = said(a), q = said(y);
        return p.filter((s) => q.includes(s)).length >= Math.min(p.length, q.length) * .6;
      });
      if (!b) return;
      const [lead, twin] = said(b).length > said(a).length ? [b, a] : [a, b];
      used.add(a.id).add(b.id);
      out.push({ id: b.id, list: [a, b], at: a.at, lead, twin, sources: [a.source, b.source], title: together(...[a.title, b.title].sort()) });
    });
    return out;
  }
  // Sur les sept derniers jours, par produit. heads : { item, title, twin, news, later },
  // la dernière version qui apporte du neuf et celles qui l'ont suivie. quiet : la
  // dernière version de chaque produit qui n'a rien apporté.
  function findVersions(items, now, order, storyOf) {
    const recent = items.filter((x) => x.version && now - x.at <= 7 * DAY), best = [], quiet = [], heads = [];
    const rank = (x) => { const i = order.indexOf(x.version.product); return (i < 0 ? order.length : i) + (x.version.part ? .5 : 0); };
    for (const product of new Set(recent.map(productOf))) {
      const mine = recent.filter((x) => productOf(x) === product), item = mine.find((x) => newIn(x).length);
      if (item) best.push({ item, news: newIn(item), later: mine.filter((x) => x.at > item.at) }); else quiet.push(mine[0]);
    }
    // Deux paquets jumeaux se disent ensemble, au nom de celui qui a le plus de
    // notes, tant qu'aucun des deux n'a eu mieux depuis.
    const tops = new Set(best.map((b) => b.item));
    for (const b of best) {
      const pair = storyOf.get(b.item.id), whole = !!pair && tops.has(pair.lead) && tops.has(pair.twin);
      if (!whole || pair.lead === b.item) heads.push({ ...b, twin: whole ? pair.twin : null, title: whole ? pair.title : b.item.title });
    }
    heads.sort((a, b) => midnight(b.item.at) - midnight(a.item.at) || rank(a.item) - rank(b.item));
    return { heads, quiet: quiet.sort((a, b) => rank(a) - rank(b) || b.at - a.at) };
  }

  const api = { findStories, findTwins, findVersions, isFrench, newIn, notesOf, productOf };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  if (typeof window !== "undefined") window.veilleView = api;
})();
