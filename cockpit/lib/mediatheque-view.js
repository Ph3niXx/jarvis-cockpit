// cockpit/lib/mediatheque-view.js
// Logique de présentation pure de l'onglet Médiathèque : libellés, statuts
// dérivés, choix du hero, recherche locale, sélection du rail « Continuer à
// regarder », découpage du semainier, révision du vocabulaire japonais.
// Script classique compatible Babel standalone : expose window.mdtView.
// Guard module.exports => testable sous node (tests/test_mediatheque_view.mjs).
//
// CONTRAINTE : aucune dépendance au DOM, à React ou à window.MEDIATHEQUE_DATA.
// L'instant courant est TOUJOURS passé en argument (déterminisme des tests).
// released, status et currentEntryOf le prennent en DERNIER paramètre,
// optionnel : sans lui, elles ignorent l'heure (aucune lecture d'horloge
// cachée).
//
// PÉRIMÈTRE : toute fonction pure qui porte un CONTRAT (statut affiché, règle
// de priorité, libellé) vit ici, pas dans le panel : sinon le contrat n'est
// pas testé et dérive en silence.
(function () {

  const HOUR = 3600 * 1000;
  const DAY = 24 * HOUR;
  const WEEK = 7 * DAY;

  const EVENING_FROM = 18;   // le soir va de 18 h
  const EVENING_TO = 2;      // à 2 h du matin
  const LATE_HOUR = 23;      // de 23 h à 2 h, on préfère le format le plus court

  // Un épisode reste « tout frais » 48 h après sa diffusion : assez pour couvrir
  // la soirée du lendemain, pas assez pour qu'un épisode de la semaine passée
  // se fasse encore passer pour une nouveauté.
  const FRESH_MS = 48 * HOUR;

  function toMs(iso) {
    if (iso == null || iso === "") return NaN;
    return new Date(iso).getTime();
  }

  // Épisodes réellement sortis pour une entrée. Source de vérité unique.
  //
  // `nowMs` (optionnel) rend le calcul sensible à l'heure : un épisode dont la
  // diffusion annoncée est passée COMPTE comme sorti, sans attendre la prochaine
  // collecte.
  function released(e, nowMs) {
    // Un manga n'a AUCUN calendrier de diffusion : AniList ne renvoie pas de
    // nextAiringEpisode pour le type MANGA, donc next_episode_number est null
    // et la branche RELEASING ci-dessous rendrait le total d'une saison :
    // sa logique de repli n'est pas la sienne. Ses tomes parus SONT son total
    // connu.
    //
    // `|| 0` et pas `?? null` : le contrat de retour est un NOMBRE. status()
    // fait `s + released(e)` (que null traverserait sans bruit) mais
    // currentEntryOf() fait `watched < released(e)`, et `5 < null` est faux :
    // le manga ne serait jamais l'entrée courante, sans la moindre erreur.
    if (e.kind === "manga") return e.episodes_total || 0;
    if (e.airing_status === "FINISHED" || e.airing_status === "CANCELLED") return e.episodes_total || 0;
    if (e.airing_status === "RELEASING") {
      // Saison en diffusion dont AniList ne donne plus de prochain épisode
      // (dernier épisode passé, statut pas encore basculé, ou pause sans date) :
      // on retombe sur son total plutôt que sur 0, qui désactivait le stepper
      // d'une saison qu'on est en train de regarder.
      if (e.next_episode_number == null) return e.episodes_total || 0;
      let n = Math.max(0, e.next_episode_number - 1);
      if (nowMs != null) {
        const t = toMs(e.next_episode_airing_at);
        if (Number.isFinite(t) && t <= nowMs) n = e.next_episode_number;
      }
      return n;
    }
    return 0;
  }

  // Un manga paru dont AniList ne donne pas le nombre de tomes : il ne se dit
  // jamais rattrapé, et se continue toujours.
  const openEnded = (e) => e.kind === "manga" && !(e.episodes_total > 0) && e.airing_status !== "NOT_YET_RELEASED";

  // Dernier épisode diffusé d'une saison en cours, quand on peut le dater :
  //   - la diffusion annoncée est passée : c'est lui (date exacte) ;
  //   - sinon, le précédent a eu lieu une semaine plus tôt (estimation).
  // L'estimation n'est pas un raffinement : le sync passe presque toujours
  // APRÈS la diffusion de l'après-midi (épisodes à 15 h, heure de Paris), si
  // bien que la date stockée désigne déjà l'épisode de la semaine suivante.
  // Sans elle, « Ça vient de sortir » ne s'afficherait presque jamais.
  // Une pause de diffusion repousse l'épisode suivant à plus de 7 jours : le
  // « précédent » tombe alors dans le futur et rien n'est estimé.
  function lastAired(e, nowMs) {
    if (!e || nowMs == null || e.airing_status !== "RELEASING" || !e.next_episode_number) return null;
    const t = toMs(e.next_episode_airing_at);
    if (!Number.isFinite(t)) return null;
    if (t <= nowMs) return { ep: e.next_episode_number, at: t };
    if (e.next_episode_number >= 2 && t - WEEK <= nowMs) {
      return { ep: e.next_episode_number - 1, at: t - WEEK };
    }
    return null;
  }

  // L'unité de progression, en toutes lettres. Un manga se compte en tomes, jamais
  // en chapitres : on achète des volumes reliés.
  function unitLongOf(e) {
    return e && e.kind === "manga" ? "tome" : "épisode";
  }

  // ── Statuts dérivés (entrées in_main_chain uniquement) ──────
  // « Vu » vs « à jour » : la nuance dépend de si une saison DIFFUSE ACTUELLEMENT
  // (RELEASING), pas de si tout est FINISHED. Rien en cours de diffusion + tous les
  // épisodes sortis vus = « Vu », y compris avec une saison future annoncée mais pas
  // encore diffusée (NOT_YET_RELEASED ne compte pas comme « en cours de diffusion »).
  // L'anime repasse « En cours » dès qu'un nouvel épisode sort non vu, à l'heure de
  // sa diffusion quand `nowMs` est fourni, au sync suivant sinon. « à jour » = saison
  // en diffusion rattrapée.
  function status(chainEntries, progressById, nowMs) {
    const watched = chainEntries.reduce((s, e) => s + (progressById.get(e.id) || 0), 0);
    const rel = chainEntries.reduce((s, e) => s + released(e, nowMs), 0);
    // Des clés de filtre et de mesure, jamais affichées : les mots sont dans stateText.
    const id = watched === 0 ? "to_watch"
      : watched < rel || chainEntries.some(openEnded) ? "watching"
      : chainEntries.some((e) => e.airing_status === "RELEASING") ? "up_to_date" : "seen";
    return { id, watched, released: rel };
  }

  // Première entrée de la chaîne principale qui n'est pas rattrapée.
  function currentEntryOf(entries, progressById, nowMs) {
    const chain = entries
      .filter((e) => e.in_main_chain)
      .sort((a, b) => (a.sort_order || 0) - (b.sort_order || 0));
    for (const e of chain) {
      if ((progressById.get(e.id) || 0) < released(e, nowMs) || openEnded(e)) return e;
    }
    return null; // tout rattrapé (à jour ou vu)
  }

  // Une entrée est TERMINÉE quand tous ses épisodes prévus sont sortis et vus.
  // Ce n'est pas « à jour » : rattraper une saison en diffusion (8 vus sur 8
  // sortis, 12 prévus) ne la termine pas. Sert à demander la note au bon
  // moment, une fois, et pas à chaque épisode d'une saison en cours.
  function entryFinished(e, watched, nowMs) {
    if (!e) return false;
    const total = e.kind === "movie" ? 1 : e.episodes_total;
    if (total == null || total <= 0) return false;
    return watched >= total && released(e, nowMs) >= total;
  }

  // Prochaine diffusion connue d'une franchise (toutes entrées confondues).
  function nextAiringOf(card) {
    let min = null;
    for (const e of card.entries) {
      if (e.airing_status === "RELEASING" && e.next_episode_airing_at) {
        const t = new Date(e.next_episode_airing_at).getTime();
        if (min == null || t < min) min = t;
      }
    }
    return min;
  }

  // ── Hero ────────────────────────────────────────────────────
  // CONTRAT (dont dépend pickRail) : règle 1 = une franchise « watching ».
  // Le rail retirant la franchise du hero, un même titre n'apparaît jamais
  // deux fois. Réordonner les règles casserait cette déduplication : un test
  // dédié verrouille l'invariant hero ∉ rail.
  // `ready(card)` : quelque chose à commencer est sorti ; un titre seulement
  // annoncé ne passe pas devant un manga qu'on peut lire.
  function pickHero(cards, ready) {
    const active = cards.filter((c) => !c.f.shelved);
    if (!active.length) return null;
    const byTouch = (a, b) => b.lastTouch - a.lastTouch;
    const watching = active.filter((c) => c.st.id === "watching").sort(byTouch);
    if (watching.length) return { card: watching[0], kind: "resume" };
    const upToDate = active.filter((c) => c.st.id === "up_to_date");
    const withNext = upToDate.map((c) => ({ c, when: nextAiringOf(c) }))
      .filter((x) => x.when != null).sort((a, b) => a.when - b.when);
    if (withNext.length) return { card: withNext[0].c, kind: "next_ep" };
    if (upToDate.length) return { card: upToDate.slice().sort(byTouch)[0], kind: "next_ep" };
    const toWatch = active.filter((c) => c.st.id === "to_watch")
      .sort((a, b) => new Date(b.f.added_at || 0) - new Date(a.f.added_at || 0));
    if (toWatch.length) return { card: (ready && toWatch.find(ready)) || toWatch[0], kind: "discover" };
    const seen = active.filter((c) => c.st.id === "seen").sort(byTouch);
    if (seen.length) return { card: seen[0], kind: "seen" };
    return { card: active.slice().sort(byTouch)[0], kind: "resume" };
  }

  // Sans accents ni majuscules, l'apostrophe droite : le clavier de l'iPhone tape
  // la courbe, AniList écrit l'une ou l'autre.
  function normalize(s) {
    return String(s == null ? "" : s).normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[\u2018\u2019]/g, "'").toLowerCase();
  }

  function matchesQuery(f, q) {
    const n = normalize(q).trim();
    if (!n) return false;
    return [f.title_english, f.title_romaji, f.title_native]
      .some((t) => t && normalize(t).includes(n));
  }

  // Une saison ou un film cherché sous son propre nom retrouve son œuvre :
  // l'entrée reconnue, ou null. À partir de trois lettres : deux se trouvent
  // dans presque tous les sous-titres.
  function matchingEntry(f, entries, q) {
    const n = normalize(q).trim();
    if (n.length < 3) return null;
    return (entries || []).find((e) => [e.title_english, e.title_romaji, e.title_native]
      .some((t) => { const own = t && ownPart(t, e, f); return own && normalize(own).includes(n); })) || null;
  }

  // Ce qu'on a déjà, par identifiant de la source : clé -> franchise. Un même
  // nombre peut désigner un anime chez AniList, une série et un film chez TMDB.
  // Une saison TMDB n'a pas de clé : la recherche ne rend que des séries.
  const sourceKey = (source, id) => `${String(source || "").startsWith("tmdb_") ? source : "anilist"}:${id}`;
  function ownedKeys(franchises, entries) {
    const map = new Map();
    for (const e of entries || []) if (!String(e.source || "").startsWith("tmdb")) map.set(sourceKey("anilist", e.source_id), e.franchise_id);
    for (const f of franchises || []) map.set(sourceKey(f.source, f.source_root_id), f.id);
    return map;
  }

  // ── Recherche en ligne ──────────────────────────────────────
  // Les lettres et les chiffres d'un titre, rien d'autre : « DAN DA DAN » et
  // « Dandadan » sont le même.
  const MARKS = /[\s!-/:-@[-`{-~\u00a0-\u00bf\u00d7\u00f7\u2000-\u2bff\u3000-\u3004\u3008-\u303f\u30fb]+/g;
  const bareTitle = (t) => normalize(String(t || "").normalize("NFKC")).replace(MARKS, "");
  const titlesOf = (x) => [x.title_english, x.title_romaji, x.title_native];

  // Un anime existe aussi chez TMDB, sous un autre numéro. Voici ceux qu'une
  // réponse de TMDB pourrait redire : les animes d'AniList dans la même
  // recherche, et ceux de la bibliothèque, entrée par entrée (le titre de la
  // licence va avec la première). `id` : la franchise, si on l'a.
  function knownAnime(rows, { franchises, entries, owned }) {
    const out = rows.filter((r) => r.type === "anime")
      .map((r) => ({ id: owned.get(sourceKey(r.src, r.id)), movie: r.movie, year: r.year, titles: r.titles }));
    for (const f of franchises) {
      if (typeOf(f) !== "anime") continue;
      entries.filter((e) => e.franchise_id === f.id)
        .sort((a, b) => !!b.in_main_chain - !!a.in_main_chain || (a.sort_order || 0) - (b.sort_order || 0))
        .forEach((e, i) => out.push({
          id: f.id, movie: e.kind === "movie", year: Number(String(e.start_date || "").slice(0, 4)),
          titles: i ? titlesOf(e) : titlesOf(e).concat(titlesOf(f)),
        }));
    }
    for (const k of out) k.bare = new Set(k.titles.map(bareTitle).filter(Boolean));
    return out;
  }

  // Ce que la recherche montre. `rows` : les réponses d'AniList puis de TMDB,
  // dans l'ordre de chacune, { src, id, kind, type, movie, titles, year }. Rend
  // `mine`, les franchises qu'on a déjà, et `fresh`, ce qui s'ajoute.
  //
  // Même titre, même année à un an près : l'anime de TMDB est celui d'AniList, il
  // ne se propose pas deux fois. Une version en prises de vues réelles garde sa
  // ligne : elle sort des années plus tard, et un film n'est pas une série.
  //
  // D'abord le titre tapé, puis ceux qui commencent par lui, puis ceux qui le
  // contiennent ; à égalité, l'ordre des sources, une ligne de chacune à son tour.
  function sortFound(rows, q, library) {
    const known = knownAnime(rows, library), want = bareTitle(q);
    const twinOf = (r) => (r.src === "tmdb" ? known.find((k) => k.movie === r.movie && k.year && Math.abs(k.year - r.year) <= 1 && r.titles.some((t) => k.bare.has(bareTitle(t)))) : null);
    const rankOf = (r) => Math.min(3, ...r.titles.map(bareTitle).map((t) => (t === want ? 0 : t.startsWith(want) ? 1 : t.includes(want) ? 2 : 3)));
    const mine = [], found = [], places = {};
    for (const r of rows) {
      const twin = twinOf(r), id = library.owned.get(sourceKey(r.src === "tmdb" ? `tmdb_${r.kind}` : r.src, r.id)) || (twin && twin.id);
      if (id && !mine.includes(id)) mine.push(id);
      if (id || twin) continue;
      const rank = rankOf(r), source = rank + (r.src === "tmdb" ? r.src : r.type);
      places[source] = (places[source] || 0) + 1;
      found.push({ r, rank, place: places[source] });
    }
    return { mine, fresh: found.sort((a, b) => a.rank - b.rank || a.place - b.place).map((x) => x.r) };
  }

  // Ce que la recherche n'a pas encore (`late`), ou n'aura pas (`error`) : on sait
  // ainsi si le titre voulu en était. `asked` : les sources interrogées,
  // { names, rows, mute }, sans `rows` ni `mute` tant qu'elles n'ont pas répondu.
  function onlineGap(asked) {
    const late = asked.filter((s) => !s.rows && !s.mute), mute = asked.filter((s) => s.mute);
    const names = (list) => list.flatMap((s) => s.names).join(", ").replace(/, (?=[^,]+$)/, " et ");
    const capital = (t) => t.charAt(0).toUpperCase() + t.slice(1);
    const missed = `${names(mute)} n'ont pas pu être cherchés.`;
    const some = late.length || asked.some((s) => s.rows && s.rows.length);
    return {
      late: !late.length ? null : late.length === asked.length ? "La recherche en ligne se fait attendre." : capital(`${names(late)} se font attendre.`),
      error: !mute.length ? null : mute.length === asked.length ? "La recherche en ligne n'a pas répondu." : some ? capital(missed) : `Rien trouvé, mais ${missed}`,
    };
  }

  // ── Sections (Anime / Séries / Films) ───────────────────────
  // Une section = un media_type. Sans type, un anime : le défaut de la base.
  // Contrat : le filtrage de section ne regarde QUE le type : il ne juge ni du
  // statut ni des mises de côté, dont les chips de la collection ont la charge.
  function typeOf(f) { return (f && f.media_type) || "anime"; }

  function cardsOfSection(cards, section) {
    return (cards || []).filter((c) => typeOf(c.f) === section);
  }

  // Compteur d'onglet : ce qu'on annonce sur la pastille. Les mises de côté en
  // sont exclues : les afficher ferait mentir « Séries 4 » sur une section
  // qui n'en montre que 2 une fois ouverte.
  function countBySection(cards, sections) {
    const out = {};
    (sections || []).forEach((s) => { out[s] = 0; });
    (cards || []).forEach((c) => {
      if (c.f.shelved) return;
      const t = typeOf(c.f);
      if (t in out) out[t] += 1;
    });
    return out;
  }

  // ── Rail « Continuer à regarder » ───────────────────────────
  // Les franchises où il reste des épisodes SORTIS non vus, privées de celles
  // déjà proposées plus haut dans la page (voir pickPage).
  function pickRail(cards, excludeIds) {
    const skip = new Set(excludeIds || []);
    return cards
      .filter((c) => !c.f.shelved && c.st.id === "watching" && !skip.has(c.f.id))
      .sort((a, b) => b.lastTouch - a.lastTouch);
  }

  // ── Dates et précision ──────────────────────────────────────
  // AniList annonce souvent une suite avec une date PARTIELLE (année seule, ou
  // année et mois). La base ne stocke qu'une date complète : « 2027 » y devient
  // 2027-01-01. Afficher « 1 janv. 2027 » serait inventer une précision.
  //
  // Ordre de confiance : la colonne start_date_precision quand elle existe
  // (sql/039, écrite par le sync), puis la source (TMDB date toujours au jour),
  // puis une lecture prudente du 1er du mois : au 1er janvier, une année seule
  // est bien plus probable qu'une première le jour de l'an ; un autre 1er, un
  // mois seul. Se tromper dans ce sens coûte un jour de précision, jamais une
  // fausse date.
  const PRECISIONS = new Set(["day", "month", "year"]);

  function datePrecisionOf(e) {
    if (!e || !e.start_date) return null;
    if (PRECISIONS.has(e.start_date_precision)) return e.start_date_precision;
    if (String(e.source || "").startsWith("tmdb")) return "day";
    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(e.start_date));
    if (!m) return null;
    if (m[3] !== "01") return "day";
    return m[2] === "01" ? "year" : "month";
  }

  // ── Semainier ───────────────────────────────────────────────
  // Bornes construites via setDate() plutôt que par arithmétique sur des ms :
  // un passage à l'heure d'été ne fait pas 24 h et décalerait les colonnes.
  function addDays(ms, n) { const d = new Date(ms); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() + n); return d.getTime(); }

  // start_date est une date nue (« 2026-07-27 ») : new Date(s) la lirait en UTC
  // et la ferait basculer d'un jour dans les fuseaux à l'ouest de Greenwich.
  // On la lit explicitement comme minuit LOCAL.
  function parseDay(s) {
    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(s == null ? "" : s));
    if (!m) return NaN;
    return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])).getTime();
  }

  // Jours calendaires entre `fromMs` (minuit local) et le jour de `atMs`,
  // en avançant via addDays() (donc setDate()) plutôt qu'en divisant un
  // delta de millisecondes brut : un changement d'heure n'y fait rien. Alimente le champ `daysAhead` des items « plus tard » datés.
  function daysBetween(atMs, fromMs) {
    const target = addDays(atMs, 0);
    let cursor = fromMs, n = 0;
    while (cursor < target) { cursor = addDays(cursor, 1); n++; }
    while (cursor > target) { cursor = addDays(cursor, -1); n--; }
    return n;
  }

  const LATER_CAP = 6;        // items affichés dans la ligne « plus tard »
  const HORIZON_DAYS = 90;    // au-delà, une première annoncée est de l'annonce, pas du calendrier

  // `opts` : { horizonDays, cap }, sinon les deux valeurs ci-dessus.
  function buildWeek(entries, franchiseById, nowMs, opts) {
    const horizonDays = (opts && opts.horizonDays) || HORIZON_DAYS;
    const cap = (opts && opts.cap) || LATER_CAP;
    const bounds = [];
    for (let i = 0; i <= 7; i++) bounds.push(addDays(nowMs, i));
    const start = bounds[0];
    const end = bounds[7];
    const horizon = addDays(nowMs, horizonDays);

    const days = [];
    for (let i = 0; i < 7; i++) days.push({ ts: bounds[i], items: [] });
    const later = [];
    let count = 0;

    for (const e of entries) {
      const f = franchiseById.get(e.franchise_id);
      if (!f || f.shelved) continue;
      // Un manga n'a pas de calendrier de parution, et la branche de repli
      // « RELEASING && in_main_chain » plus bas (ajoutée pour qu'une saison à
      // la date périmée ne s'évapore pas entre deux syncs) lui fabriquerait
      // sinon une ligne « date inconnue » à chaque rendu. RELEASING +
      // in_main_chain est l'état NORMAL d'un manga en cours de publication :
      // l'agenda de la section Manga serait peuplé de fantômes.
      // Le discriminant est `kind` et non le media_type de la franchise, pour
      // rester cohérent avec released(), qui a déjà établi `kind === "manga"`
      // comme le signal « pas de calendrier » au niveau de l'entrée.
      if (e.kind === "manga") continue;

      const label = titleOf(e) || titleOf(f) || "?";
      // Le poster voyage avec l'item : c'est le repère le plus rapide pour
      // reconnaître une série dans l'agenda (un titre de 40 caractères tronqué
      // ne se lit pas d'un coup d'œil). Porté ici pour que la vue n'ait pas à
      // re-résoudre la franchise à chaque rendu.
      // `dateOnly` : TMDB ne donne qu'une date de diffusion, ancrée à minuit UTC
      // par le mapper. L'agenda n'affiche alors pas d'heure : « 01:00 » serait
      // une heure inventée.
      const base = { entryId: e.id, franchiseId: f.id, label, kind: e.kind, ep: null,
        cover: f.cover_url || null, dateOnly: String(e.source || "").startsWith("tmdb"), precision: "day" };

      let at = null, reason = null;
      if (e.airing_status === "RELEASING" && e.next_episode_airing_at) {
        at = new Date(e.next_episode_airing_at).getTime();
        reason = "airing";
        base.ep = e.next_episode_number || null;
      } else if (e.airing_status === "NOT_YET_RELEASED" && e.start_date) {
        const precision = datePrecisionOf(e);
        // Une année seule est une annonce, pas un rendez-vous : elle n'a rien à
        // faire dans un agenda trié par date (2027-01-01 passerait devant une
        // vraie date de février).
        if (precision === "year") continue;
        at = parseDay(e.start_date);
        reason = "premiere";
        if (precision === "month") {
          // Un mois seul n'entre JAMAIS dans une colonne de jour. Il reste
          // affichable tant que son mois n'est pas écoulé : « nov. 2026 » le
          // 24 novembre est encore à venir.
          const d0 = new Date(at);
          const monthEnd = new Date(d0.getFullYear(), d0.getMonth() + 1, 0).getTime();
          if (!Number.isFinite(at) || monthEnd < start || at > horizon) continue;
          const when = Math.max(at, start);
          later.push(Object.assign({}, base, { at: when, reason, precision: "month",
            dateStr: e.start_date, daysAhead: daysBetween(when, start) }));
          continue;
        }
      } else if (e.airing_status === "RELEASING" && e.in_main_chain) {
        // Saison qui diffuse mais sans date remontée par AniList : sans cette
        // branche elle disparaîtrait de l'écran. Réservé à la chaîne
        // principale : un bonus sans titre ni date serait du bruit permanent.
        later.push(Object.assign({}, base, { at: null, reason: "undated", daysAhead: null }));
        continue;
      } else {
        continue;
      }

      if (!Number.isFinite(at) || at < start) {
        // Date périmée. Les syncs ne rafraîchissent next_episode_airing_at
        // qu'une fois par jour, à une heure qui dérive (le cron GitHub part
        // avec plusieurs heures de retard) : entre la diffusion d'un épisode et
        // le sync suivant, la date stockée est dans le passé. Sans ce repli,
        // une série du vendredi soir disparaissait du semainier ET de « plus
        // tard » tous les samedis matin. On la traite alors comme une saison
        // sans date. Même réserve que ci-dessus : chaîne principale seulement.
        if (reason === "airing" && e.in_main_chain) {
          later.push(Object.assign({}, base, { at: null, reason: "undated", daysAhead: null }));
        }
        continue;
      }
      if (reason === "premiere" && at > horizon) continue;

      if (at < end) {
        let i = 0;
        while (i < 6 && at >= bounds[i + 1]) i++;
        days[i].items.push(Object.assign({}, base, { at, reason, daysAhead: i }));
        count++;
      } else {
        later.push(Object.assign({}, base, { at, reason, daysAhead: daysBetween(at, start) }));
      }
    }

    for (const d of days) d.items.sort((a, b) => a.at - b.at);
    later.sort((a, b) => {
      if (a.at == null && b.at == null) return 0;
      if (a.at == null) return 1;
      if (b.at == null) return -1;
      return a.at - b.at;
    });
    return { days, later: later.slice(0, cap), count };
  }

  // ── Ce que l'écran écrit ────────────────────────────────────
  // En toutes lettres, avec des virgules, ici comme dans le Brief.
  // Jours et mois écrits à la main plutôt que toLocaleDateString : même rendu
  // sous node et dans tous les navigateurs, donc testable.
  const MONTHS_FR = ["janv.", "févr.", "mars", "avr.", "mai", "juin",
    "juil.", "août", "sept.", "oct.", "nov.", "déc."];
  const MONTHS_LONG_FR = ["janvier", "février", "mars", "avril", "mai", "juin",
    "juillet", "août", "septembre", "octobre", "novembre", "décembre"];
  const WEEKDAYS_FR = ["dimanche", "lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi"];
  const WEEKDAYS_SHORT_FR = ["dim.", "lun.", "mar.", "mer.", "jeu.", "ven.", "sam."];
  const KIND_NAME = { movie: "Film", ova: "OVA", special: "Épisode spécial", manga: "Tomes" };

  // Une part des titres d'AniList crie : « DAN DA DAN », « OSHI NO KO ». Deux mots de
  // suite en capitales, ou un long mot en tête, reprennent la casse d'un titre.
  // « REALLY » au milieu d'une phrase, « OVA » et « III » restent tels quels. Seule la
  // casse change : le titre se compare toujours à celui de la base (ownPart).
  const CAPS = "A-Z\u00c0-\u00d6\u00d8-\u00de", CAPS_WORD = new RegExp(`[${CAPS}]+`, "g");
  const LOUD = new RegExp(`[${CAPS}]+(?:(?: x |[ :&/'\u2019\u00d7-]+)[${CAPS}]+)*(?![${CAPS}a-z\u00df-\u00f6\u00f8-\u00ff])`, "g");
  const KEEPS_CAPS = /^(OVA|OAD|ONA|TV|[IVX]+)$/, SMALL_WORD = /^(a|an|and|at|by|for|in|no|of|on|or|the|to|with)$/;
  const calm = (title) => title.replace(LOUD, (run, at) => {
    const words = run.match(CAPS_WORD).filter((w) => w.length > 1);
    if (words.length < 2 && (at > 0 || !words.length || words[0].length < 6)) return run;
    return run.replace(CAPS_WORD, (w, i) => (KEEPS_CAPS.test(w) ? w : i && SMALL_WORD.test(w.toLowerCase()) ? w.toLowerCase() : w[0] + w.slice(1).toLowerCase()));
  });
  function titleOf(x) {
    const title = x && (x.title_english || x.title_romaji || x.title_native);
    return title ? calm(title) : null;
  }
  // Le nom sous lequel une entrée se lit, dans l'onglet et dans le Brief : un film
  // garde le sien, une saison prend celui de sa licence. null sans aucun titre.
  function nameOf(e, f) {
    return e && e.kind === "movie" ? titleOf(e) || titleOf(f) : titleOf(f) || titleOf(e);
  }

  // Deux titres d'une même licence diffèrent par la casse, les apostrophes, les
  // tirets ou un chiffre romain en un seul caractère : on compare sans eux.
  const flat = (t) => String(t || "").normalize("NFKC").toLowerCase().replace(/[\s:;,.!?~'"()[\]/&\u2018\u2019\u2013\u2014-]+/g, " ").trim();
  const ROMAN = ["", "i", "ii", "iii", "iv", "v", "vi", "vii", "viii", "ix", "x"];
  const toNumber = (t) => (/^\d+$/.test(t) ? Number(t) : Math.max(0, ROMAN.indexOf(t)));
  const SAID_SEASON = /(?:^| )(?:season (\d+)|(\d+)(?:st|nd|rd|th) season)(?= |$)/;
  const SAID_PART = /(?:^| )(?:(?:part|cour) (\d+|ii|iii|iv)|(\d+)(?:st|nd|rd|th) (?:part|cour))(?= |$)/;
  const LATER_HALF = /(?:^| )kouhen(?= |$)/;   // « seconde partie », en japonais
  const said = (titles, re) => { for (const t of titles) { const m = re.exec(t); if (m) return toNumber(m[1] || m[2]); } return 0; };

  // Le vrai numéro de chaque saison. `season_number` ne fait que compter les
  // entrées de la source, qui coupe volontiers une saison en deux : la seconde
  // moitié de la saison 3 s'appelait « Saison 4 », et tout glissait derrière.
  // Dans l'ordre de la chaîne : le numéro écrit dans le titre officiel, sinon
  // celui d'avant pour une « Part 2 » ou un « Cour 2 », sinon le suivant. Un
  // « III » ou un « 3 » nu ne compte que s'il avance (« Titre 2 » peut nommer la
  // quatrième saison). TMDB numérote déjà les siennes.
  // Pose `_season` et `_part` (2 et plus, sinon null) sur les entrées : ce ne
  // sont pas des colonnes. À appeler sur les entrées d'UNE franchise avant tout
  // libellé ; sans cela, `season_number` sert de repli.
  function numberSeasons(entries) {
    let n = 0, part = 1, first = null;
    const chain = entries.filter((e) => e.in_main_chain).sort((a, b) => (a.sort_order || 0) - (b.sort_order || 0));
    for (const e of chain) {
      const titles = [flat(e.title_english), flat(e.title_romaji)], number = said(titles, SAID_SEASON);
      // Une suite à peine annoncée n'a pas toujours de format : son titre suffit.
      if (e.kind !== "season" && !(e.kind === "other" && number)) continue;
      if (String(e.source || "").startsWith("tmdb")) { n = e.season_number || n + 1; part = 1; }
      else {
        const later = said(titles, SAID_PART) || (titles.some((t) => LATER_HALF.test(t)) ? part + 1 : 1);
        const bare = first ? titles.map((t, i) => (first[i] && t.startsWith(first[i] + " ") ? toNumber(t.slice(first[i].length + 1).split(" ")[0]) : 0)) : [0];
        n = number || (later > 1 ? n || 1 : Math.max(...bare) > n ? Math.max(...bare) : n + 1);
        part = later;
      }
      if (!first) first = titles;
      e._season = n;
      e._part = part > 1 ? part : null;
    }
    return entries;
  }
  const isSeason = (e) => !!e && (e.kind === "season" || e._season > 0);
  const seasonOf = (e) => e._season || e.season_number || null;

  // « Saison 2 », « Saison 3, partie 2 », « Film », « OVA », « Épisode spécial »,
  // « Tomes », « Bonus ».
  function entryName(e) {
    if (isSeason(e)) return seasonOf(e) ? `Saison ${seasonOf(e)}${e._part > 1 ? `, partie ${e._part}` : ""}` : "Saison";
    return (e && KIND_NAME[e.kind]) || (e && e.in_main_chain ? "Suite" : "Bonus");
  }

  // Le nom propre d'une entrée, quand il apprend quelque chose : ni le nom de la
  // licence, ni « Movie » ou « OVA », ni pour une saison le numéro et la partie
  // que « Saison 3, partie 2 » dit déjà. `licence` : la franchise, ou son titre.
  function ownName(e, licence) {
    const own = titleOf(e);
    return own ? ownPart(own, e, licence) : null;
  }
  const ONLY_KIND = /^((the )?(movie|ova|oad|special)s?|episodes? speci(al|aux))$/;
  function ownPart(own, e, licence) {
    const names = (licence && typeof licence === "object" ? [licence.title_english, licence.title_romaji, licence.title_native] : [licence]).filter(Boolean);
    const n = isSeason(e) ? seasonOf(e) : null, part = e._part || 1, full = flat(own);
    // Numéro et partie, où qu'ils soient : « L'École II : L'Hiver » est la saison 2
    // de « L'École : L'Hiver ».
    const number = `(season ${n}|${n}(st|nd|rd|th) season|${n}|${ROMAN[n] || n})`;
    const half = `((part|cour) (${part}|${ROMAN[part] || part})|${part}(st|nd|rd|th) (part|cour)|${part > 1 ? "kouhen" : "zenpen"})`;
    const bare = (t) => (n ? [half, number].reduce((x, re) => x.replace(new RegExp(`(^| )${re}(?= |$)`), "$1"), t).replace(/ +/g, " ").trim() : t);
    const same = (t) => bare(full) === t || (n && full.startsWith(t + " ") && !bare(full.slice(t.length + 1)));
    if (!bare(full) || ONLY_KIND.test(full) || names.some((t) => same(flat(t)) || same(flat(t.split(/:\s/)[0])))) return null;
    const name = names.find((t) => own.toLowerCase().startsWith(t.toLowerCase()));
    if (!name) return own;
    // Le reste du titre, sans la ponctuation qui l'accrochait.
    let rest = own.slice(name.length);
    if (n) rest = rest.replace(new RegExp(`^\\s*(season\\s+${n}|${n}(st|nd|rd|th)\\s+season)\\b`, "i"), "").replace(new RegExp(`[\\s(-]*\\b(part|cour)\\s+${part}\\)?\\s*$`, "i"), "");
    // Un hors-série numéroté comme sa saison (« Titre 2 : L'Été ») : « L'Été ».
    else rest = rest.replace(/^\s*(\d+|[IVX]+)\s*(:|\s-)\s*(?=\S)/, " ");
    rest = rest.replace(/^(\s|[,\u2013\u2014-]|:(?=\s))+/, "").replace(/^(the\s+)?movie\s*[:-]\s+/i, "").replace(/[\s:,\u2013\u2014-]+$/, "");
    if (!rest || ONLY_KIND.test(flat(rest))) return null;
    // « 0 » tout seul ne nomme pas un film : autant dire « Titre 0 ».
    return !n && rest.length < 3 ? own : rest.charAt(0).toUpperCase() + rest.slice(1);
  }

  // 24 donne « 24 min », 118 « 1 h 58 », 120 « 2 h ». null si inconnue.
  function durationText(min) {
    const m = Math.round(Number(min));
    if (!(m > 0)) return null;
    if (m < 60) return `${m} min`;
    const rest = m % 60;
    return `${Math.floor(m / 60)} h${rest ? ` ${String(rest).padStart(2, "0")}` : ""}`;
  }

  // « 15 h », « 21 h 30 ».
  function timeText(ms) {
    const d = new Date(ms);
    const min = d.getMinutes();
    return `${d.getHours()} h${min ? ` ${String(min).padStart(2, "0")}` : ""}`;
  }

  // Où on en est dans une entrée :
  //   n     : le prochain épisode (ou tome) à voir ; null pour un film ;
  //   total : combien il y en aura, sinon combien sont sortis ; null si inconnu ;
  //   done  : tout ce qui est sorti est vu ;
  //   text  : « Saison 2, épisode 16 sur 24 » (la première saison ne se dit pas),
  //           « Film », « Tome 5 sur 29 », « Saison 2 terminée », « Saison 2 à jour » ;
  //   short : la même chose sans le total, pour la largeur d'une affiche.
  function stepOf(e, watched, nowMs) {
    if (!e) return null;
    const w = Math.max(0, Number(watched) || 0);
    const rel = released(e, nowMs);
    const name = entryName(e);
    if (e.kind === "movie") {
      const text = w > 0 ? "Film vu" : "Film";
      return { n: null, total: null, watched: w, released: rel, done: w > 0, text, short: text };
    }
    const manga = e.kind === "manga";
    const total = e.episodes_total > 0 ? e.episodes_total : rel || null;
    const done = !openEnded(e) && w >= rel && w > 0;
    const out = { n: w + 1, total, watched: w, released: rel, done };
    if (done) {
      const over = entryFinished(e, w, nowMs);
      out.text = manga ? (over ? "Tous les tomes lus" : "À jour")
        : isSeason(e) ? `${name} ${over ? "terminée" : "à jour"}` : `${name} vu`;
      out.short = out.text;
      return out;
    }
    const where = manga || (isSeason(e) && !(seasonOf(e) > 1 || e._part > 1)) ? "" : `${name}, `;
    const single = total === 1 && !manga && !isSeason(e);
    const at = single ? name : `${where}${unitLongOf(e)} ${w + 1}`;
    out.short = at.charAt(0).toUpperCase() + at.slice(1);
    out.text = out.short + (total && !single ? ` sur ${total}` : "");
    return out;
  }

  // Une ligne sous l'affiche : « Vu », « À voir, 12 épisodes », « Saison 2,
  // épisode 16 sur 24 », « À jour », « Mis de côté ». `short` : sans le total.
  function stateText(card, progressById, nowMs, short) {
    const { st, entries } = card;
    const chain = entries.filter((e) => e.in_main_chain);
    const manga = chain.length > 0 && chain[0].kind === "manga";
    if (st.id === "shelved") return "Mis de côté";
    if (st.id === "seen") return manga ? "Lu" : "Vu";
    if (st.id === "up_to_date") return "À jour";
    const cur = currentEntryOf(entries, progressById, nowMs) || chain[chain.length - 1];
    if (st.id === "watching") {
      if (!cur) return "En cours";
      if (cur.kind === "movie") return "Film à voir";
      const step = stepOf(cur, progressById.get(cur.id) || 0, nowMs);
      return short ? step.short : step.text;
    }
    const start = manga ? "À lire" : "À voir";
    if (!st.released) return chain.length && !manga ? "Pas encore sorti" : start;
    const only = chain.length === 1 && chain[0].kind === "movie" ? durationText(chain[0].runtime_minutes) || "film" : null;
    if (only) return `${start}, ${only}`;
    const unit = unitLongOf(chain[0]);
    return `${start}, ${st.released} ${unit}${st.released > 1 ? "s" : ""}`;
  }

  // La même ligne dans la grille, sans répéter ce que dit déjà l'écran : `under`
  // est l'état que porte l'intertitre ou le filtre (« seen », « to_watch »,
  // « shelved »), `rating` la note donnée. « Noté 97 », « 12 épisodes ».
  function cardLine(card, progressById, nowMs, opts) {
    const { under, rating } = opts || {};
    // Mise de côté sous « Mis de côté » : dire plutôt où elle en était.
    const st = under === "shelved" && card.st.was ? Object.assign({}, card.st, { id: card.st.was }) : card.st;
    const text = stateText({ st, entries: card.entries }, progressById, nowMs, true);
    const parts = [under === st.id && st.id === "seen" ? null : text, st.id === "seen" && rating != null ? `noté ${ratingText(rating)}` : null].filter(Boolean).join(", ");
    const line = under === "to_watch" ? parts.replace(/^À (voir|lire), /, "") : parts;
    return line.charAt(0).toUpperCase() + line.slice(1);
  }

  // La note d'une œuvre : la dernière donnée le long de la chaîne, l'avis sur la
  // saison la plus récente. null si aucune.
  function ratingOf(entries, ratingById) {
    const rated = entries.filter((e) => ratingById.get(e.id) != null)
      .sort((a, b) => !!a.in_main_chain - !!b.in_main_chain || (a.sort_order || 0) - (b.sort_order || 0));
    return rated.length ? ratingById.get(rated[rated.length - 1].id) : null;
  }

  // Ce que représente une œuvre : « 3 saisons, 36 épisodes », « 12 épisodes,
  // 1 film », « 2 h 35 ». Ni les bonus, ni ce qui n'est pas sorti. null si rien.
  function sizeText(entries, nowMs) {
    const chain = entries.filter((e) => e.in_main_chain && released(e, nowMs) > 0);
    const films = chain.filter((e) => e.kind === "movie"), rest = chain.filter((e) => e.kind !== "movie");
    const seasons = rest.filter((e) => isSeason(e) && !(e._part > 1)).length;
    const n = rest.reduce((sum, e) => sum + released(e, nowMs), 0);
    const parts = [];
    if (seasons > 1) parts.push(`${seasons} saisons`);
    if (n) parts.push(`${n} ${unitLongOf(rest[0])}${n > 1 ? "s" : ""}`);
    if (films.length > 1) parts.push(`${films.length} films`);
    else if (films.length) parts.push(rest.length ? "1 film" : durationText(films[0].runtime_minutes));
    return parts.filter(Boolean).join(", ") || null;
  }

  // Une date à la précision connue, avec sa préposition : « en 2027 », « en
  // octobre 2027 », « le 9 avril » (« le 9 avril 2027 » hors de l'année en cours).
  function dateWords(dateStr, precision, nowMs) {
    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(dateStr == null ? "" : dateStr));
    if (!m) return null;
    const y = Number(m[1]), month = MONTHS_LONG_FR[Number(m[2]) - 1];
    if (precision === "year" || !month) return `en ${y}`;
    if (precision === "month") return `en ${month} ${y}`;
    const d = Number(m[3]);
    const sameYear = nowMs != null && new Date(nowMs).getFullYear() === y;
    return `le ${d === 1 ? "1er" : d} ${month}${sameYear ? "" : ` ${y}`}`;
  }

  // L'agenda en lignes, dans l'ordre des dates, sans jour vide : les épisodes
  // à venir puis les premières annoncées. Même horizon que l'agenda du Brief
  // (180 jours), pour qu'une date vue là-bas se retrouve ici.
  const AGENDA_DAYS = 180;
  const AGENDA_CAP = 12;
  function agendaRows(entries, franchiseById, nowMs) {
    const week = buildWeek(entries, franchiseById, nowMs, { horizonDays: AGENDA_DAYS, cap: AGENDA_CAP });
    const byId = new Map(entries.map((e) => [e.id, e]));
    // Un épisode sorti tout à l'heure n'est plus à venir : le verre l'annonce déjà.
    const all = [...week.days.flatMap((d) => d.items), ...week.later].filter((it) => it.reason !== "airing" || it.dateOnly || it.at > nowMs);
    return all.map((it) => {
      const e = byId.get(it.entryId), f = franchiseById.get(it.franchiseId);
      const movie = it.kind === "movie";
      const name = entryName(e);
      const title = nameOf(e, f) || it.label;
      const what = it.reason === "airing" && it.ep
        ? (name === "Saison 1" ? "É" : `${name}, é`) + `pisode ${it.ep}`
        : it.reason === "undated" ? `${name}, date inconnue`
        : movie ? "Film" : e._part > 1 ? name : `${name}, première`;   // une seconde moitié n'est pas une première
      let day = null, time = null;
      if (it.at != null) {
        const d = new Date(it.at);
        day = it.precision === "month" ? MONTHS_LONG_FR[Number(String(it.dateStr).slice(5, 7)) - 1]
          : it.daysAhead === 0 ? "aujourd'hui" : it.daysAhead === 1 ? "demain"
          : it.daysAhead > 1 && it.daysAhead < 7 ? WEEKDAYS_FR[d.getDay()]
          : `${WEEKDAYS_SHORT_FR[d.getDay()]} ${d.getDate() === 1 ? "1er" : d.getDate()} ${MONTHS_FR[d.getMonth()]}`;
        // TMDB ne donne qu'un jour, une première aussi : pas d'heure inventée.
        if (it.reason === "airing" && !it.dateOnly) time = timeText(it.at);
      }
      return Object.assign({}, it, { key: it.entryId, title, what, day, time });
    });
  }

  // Les nouvelles à lire : ni celles marquées lues, ni celles d'un titre mis de côté.
  const openNews = (releases, franchiseById) => releases.filter((r) => !r.acknowledged && !(franchiseById.get(r.franchise_id) || {}).shelved);

  // Une nouvelle de la bibliothèque : le nom de l'entrée, puis ce qui change.
  // Le libellé écrit en base (« Date annoncée : … ») ne sert que si l'entrée
  // n'est plus connue ; on lui retire alors la date qu'il répète.
  const RELEASE_TAIL = new RegExp("\\s+[" + String.fromCharCode(0x2014, 0x2013) + "-]\\s+\\d{4}-\\d{2}-\\d{2}$");
  function releaseNews(r, e, f, nowMs) {
    const raw = String((r && r.title) || "").replace(RELEASE_TAIL, "").trim();
    const cut = raw.indexOf(" : ");
    const title = nameOf(e, f) || (cut > 0 ? raw.slice(cut + 3) : raw) || "Sans titre";
    if (!e || !["date_announced", "new_entry", "airing_started"].includes(r.event_type)) {
      return { title, text: cut > 0 ? raw.slice(0, cut) : raw && raw !== title ? raw : "Nouveauté" };
    }
    const name = entryName(e);
    const past = (word) => word + (isSeason(e) ? "e" : "");   // une saison sortie, un film sorti
    // La date de l'événement est figée à sa détection ; celle de l'entrée suit
    // les reports : c'est elle qui compte dès qu'elle est connue.
    const date = e.start_date || r.event_date;
    const precision = datePrecisionOf(e.start_date ? e : { start_date: date, source: e.source });
    const when = dateWords(date, precision, nowMs);
    // Tout est sorti : ni « en diffusion », ni « annoncé pour » un mois passé.
    const done = e.airing_status === "FINISHED";
    if (r.event_type === "airing_started" && !done) return { title, text: `${name} en diffusion${when ? ` depuis ${when.replace(/^en /, "")}` : ""}` };
    if (done || (when && precision === "day" && parseDay(date) <= nowMs)) return { title, text: `${name} ${past("sorti")}${when ? ` ${when}` : ""}` };
    if (r.event_type === "date_announced") return { title, text: when ? `${name} ${past("prévu")} ${when}` : `${name}, date annoncée` };
    return { title, text: `${name} ${past("annoncé")}${when ? ` pour ${when.replace(/^en /, "")}` : ", sans date"}` };
  }

  // ── Bandes-annonces ─────────────────────────────────────────
  // L'adresse se construit ici : la base ne garde qu'un site et un identifiant.
  // Un autre site, ou un identifiant suspect, ne donne pas de lien.
  const TRAILER_URL = {
    youtube: "https://www.youtube.com/watch?v=", dailymotion: "https://www.dailymotion.com/video/", vimeo: "https://vimeo.com/",
  };
  function trailerUrl(t) {
    const base = t && Object.hasOwn(TRAILER_URL, t.site) && TRAILER_URL[t.site];
    return base && /^[\w-]+$/.test(t.video_key || "") ? base + t.video_key : null;
  }
  function trailerDay(ms, nowMs) {
    const ago = -daysBetween(ms, addDays(nowMs, 0));
    if (ago <= 0) return "aujourd'hui";
    if (ago === 1) return "hier";
    if (ago < 7) return `il y a ${ago} jours`;
    const d = new Date(ms), day = `${d.getDate() === 1 ? "1er" : d.getDate()} ${MONTHS_FR[d.getMonth()]}`;
    return d.getFullYear() === new Date(nowMs).getFullYear() ? day : `${day} ${d.getFullYear()}`;
  }
  // Une ligne par saison ou film attendu, avec sa bande-annonce la plus récente ;
  // le même jour, la française d'abord. Celles qu'on n'a pas ouvertes passent
  // devant. Une saison en cours de diffusion garde la sienne trente jours, un
  // titre sorti ou mis de côté n'en montre plus. `unseen` : ce que l'ouvrir marque vu.
  const TRAILER_DAYS = 30;
  function trailerRows(trailers, entryById, franchiseById, nowMs) {
    const at = (t) => toMs(t.published_at) || 0;   // sans date : la plus ancienne
    const day = (t) => String(t.published_at || "").slice(0, 10);
    const byEntry = new Map();
    for (const t of trailers || []) {
      if (!trailerUrl(t)) continue;
      if (!byEntry.has(t.entry_id)) byEntry.set(t.entry_id, []);
      byEntry.get(t.entry_id).push(t);
    }
    const rows = [];
    for (const [entryId, list] of byEntry) {
      const e = entryById.get(entryId), f = e && franchiseById.get(e.franchise_id);
      if (!f || f.shelved) continue;
      list.sort((a, b) => (day(a) === day(b) ? (b.lang === "fr") - (a.lang === "fr") : 0) || at(b) - at(a));
      const unseen = list.filter((t) => !t.acknowledged), last = list[0], ms = at(last);
      const waited = e.airing_status === "NOT_YET_RELEASED";
      if (!waited && !(e.airing_status === "RELEASING" && (unseen.length || ms > nowMs - TRAILER_DAYS * 86400000))) continue;
      const teaser = last.kind === "teaser";
      rows.push({
        key: entryId, franchiseId: f.id, entryKind: e.kind, url: trailerUrl(last), site: last.site, kind: last.kind,
        cover: e.cover_url || f.cover_url || null, title: nameOf(e, f) || "Sans titre",
        what: entryName(e) + (teaser ? ", teaser" : ""),
        fresh: unseen.length ? (teaser ? "nouveau" : "nouvelle") : null, day: ms ? trailerDay(ms, nowMs) : null,
        at: ms, start: e.start_date || "9999", unseen,
      });
    }
    return rows.sort((a, b) => !!b.fresh - !!a.fresh || b.at - a.at || (a.start < b.start ? -1 : a.start > b.start ? 1 : 0));
  }

  // La nouvelle du jour, sous le titre de l'onglet : « 2 en cours, Les Marins
  // samedi ». N'annonce un épisode que s'il concerne ce qu'on regarde (une œuvre
  // à jour, ou la saison où l'on en est) et que le verre ne le dit pas déjà : sorti
  // tout à l'heure, il y est ; quand tout est vu, le prochain rendez-vous aussi.
  // Sinon, ou si la ligne déborde, ce qui attend plus bas : « 2 en cours,
  // 1 bande-annonce », puis « 3 nouvelles ». `extra` : { progressById, trailers, news }.
  const HEAD_MAX = 38;   // une ligne au Duo fermé
  function headSentence(cards, rows, nowMs, extra) {
    if (!cards || !cards.length) return "Ta bibliothèque est vide";
    const { progressById = new Map(), trailers = 0, news = 0 } = extra || {};
    const on = cards.filter((c) => !c.f.shelved);
    if (!on.length) return "Tout est mis de côté";
    const current = (c) => currentEntryOf(c.entries || [], progressById, nowMs);
    const watching = on.filter((c) => c.st.id === "watching").length;
    // Seulement ce qui est sorti : une œuvre annoncée ne se commence pas.
    const todo = on.filter((c) => c.st.id === "to_watch" && current(c)).length;
    const head = watching ? `${watching} en cours`
      : todo ? `Rien en cours, ${todo} titre${todo > 1 ? "s" : ""} à commencer`
      : on.some((c) => c.st.id !== "to_watch") ? "Tout est vu" : "Rien n'est encore sorti";
    const byId = new Map(on.map((c) => [c.f.id, c]));
    const next = (rows || []).find((r) => {
      const c = (watching || todo) && r.reason === "airing" && r.at > nowMs && r.daysAhead <= 6 && byId.get(r.franchiseId);
      return !!c && (c.st.id === "up_to_date" || (c.st.id === "watching" && (current(c) || {}).id === r.entryId));
    });
    const day = next && (next.daysAhead === 0 ? "aujourd'hui" : next.daysAhead === 1 ? "demain" : WEEKDAYS_FR[new Date(next.at).getDay()]);
    return [next && `${head}, ${next.title} ${day}`, trailers && `${head}, ${trailers} bande${trailers > 1 ? "s" : ""}-annonce${trailers > 1 ? "s" : ""}`, news && `${head}, ${news} nouvelle${news > 1 ? "s" : ""}`]
      .find((t) => t && t.length <= HEAD_MAX) || head;
  }

  // Les genres arrivent en anglais d'AniList et de TMDB.
  const GENRES_FR = {
    "Adventure": "Aventure", "Comedy": "Comédie", "Drama": "Drame", "Fantasy": "Fantasy", "Horror": "Horreur",
    "Mahou Shoujo": "Magical girl", "Mecha": "Mecha", "Music": "Musique", "Mystery": "Mystère", "Psychological": "Psychologique",
    "Romance": "Romance", "Sci-Fi": "Science-fiction", "Science Fiction": "Science-fiction", "Slice of Life": "Tranche de vie",
    "Sports": "Sport", "Supernatural": "Surnaturel", "Action & Adventure": "Action et aventure", "Sci-Fi & Fantasy": "Science-fiction et fantasy",
    "Animation": "Animation", "Crime": "Policier", "Documentary": "Documentaire", "Family": "Famille", "History": "Histoire",
    "Kids": "Jeunesse", "News": "Actualité", "Reality": "Téléréalité", "Soap": "Feuilleton", "Talk": "Débat", "War": "Guerre",
    "War & Politics": "Guerre et politique",
  };
  function genreFr(g) { return GENRES_FR[g] || g; }

  // Les autres titres d'une œuvre, à écrire sous le sien : ni lui en capitales,
  // ni deux fois le même.
  function otherTitles(f) {
    const said = new Set([bareTitle(titleOf(f))]);
    return [f.title_romaji, f.title_native].filter((t) => {
      const bare = bareTitle(t);
      return !!bare && !said.has(bare) && !!said.add(bare);
    });
  }

  // Le synopsis en paragraphes, sans ce qu'AniList accroche derrière : sa
  // source, puis des notes sur la diffusion.
  function synopsisParts(text) {
    const parts = String(text || "").replace(/[ \t]*\u2014[ \t]*/g, " \u2013 ").split(/\(source\s*:/i)[0].split(/\n{2,}/).map((p) => p.trim()).filter(Boolean);
    const isNote = (p) => /^notes?\s*:/i.test(p), end = parts.findIndex((p, i) => i > 0 && isNote(p));
    return (end > 0 ? parts.slice(0, end) : parts).filter((p) => !isNote(p));
  }

  // ── « Ce soir » ─────────────────────────────────────────────
  // Trois rôles DISTINCTS, pas un top-3 scoré : trois candidats classés par le
  // même critère se ressemblent tous et n'aident pas à trancher. Un rôle sans
  // candidat disparaît : la carte affiche 3, 2, 1 ou zéro proposition, jamais
  // de remplissage.
  //
  // Déterministe et non LLM à dessein : le budget est la variable qui bouge
  // (« finalement j'ai deux heures »), un appel quotidien serait figé au moment
  // du run. Tout est déjà en base, il n'y a rien à interpréter.

  // Tolérance par pastille : un épisode de 24 min « rentre » dans 30 minutes,
  // et deux épisodes dans une heure. Les bornes sont larges à dessein : un
  // filtre au strict rejetterait un épisode de 26 min d'un budget de 30.
  const BUDGET_MAX = { 30: 35, 60: 70 };

  function isEvening(nowMs) {
    const h = new Date(nowMs).getHours();
    return h >= EVENING_FROM || h < EVENING_TO;
  }

  // Tard dans la soirée : de 23 h à 2 h, minuit et demi compris.
  function isLate(nowMs) {
    const h = new Date(nowMs).getHours();
    return h >= LATE_HOUR || h < EVENING_TO;
  }

  // Jour de SOIRÉE : entre minuit et 2 h, on est encore dans la soirée de la
  // veille. Le temps disponible mémorisé par l'onglet suit cette règle.
  function sessionDayOf(ms) {
    const d = new Date(ms);
    if (d.getHours() < EVENING_TO) d.setDate(d.getDate() - 1);
    d.setHours(0, 0, 0, 0);
    return d.getTime();
  }

  function runtimeOf(entry) {
    return entry && entry.runtime_minutes != null ? entry.runtime_minutes : null;
  }

  // budgetMin null = « 2 h+ » : aucun plafond, PAS une borne haute déguisée.
  // Une durée inconnue n'est jamais exclue : la bibliothèque entière est dans
  // ce cas avant le premier backfill, et une carte vide inexplicable coûte plus
  // cher qu'une proposition légèrement hors budget.
  function fitsBudget(runtime, budgetMin) {
    if (budgetMin == null || runtime == null) return true;
    return runtime <= (BUDGET_MAX[budgetMin] || budgetMin);
  }

  // « aujourd'hui », « hier » ou « avant-hier », en jours de soirée : à 1 h 30,
  // une diffusion de 23 h est encore « aujourd'hui ». null au-delà, ou sans
  // diffusion datable.
  function airedLabel(e, nowMs) {
    const la = lastAired(e, nowMs);
    if (!la) return null;
    // TMDB ne donne qu'une date, ancrée à minuit UTC : c'est elle qui compte, pas l'heure.
    const day = String(e.source || "").startsWith("tmdb") ? parseDay(new Date(la.at).toISOString()) : sessionDayOf(la.at);
    const n = Math.max(0, daysBetween(sessionDayOf(nowMs), day));
    return n === 0 ? "aujourd'hui" : n === 1 ? "hier" : n === 2 ? "avant-hier" : null;
  }

  // « sorti hier », si c'est l'épisode qu'on s'apprête à voir (`next`). En retard
  // sur la diffusion, il faut le nommer : « épisode 12 sorti hier ».
  function airedInfo(e, watched, nowMs) {
    const when = airedLabel(e, nowMs), ep = when ? lastAired(e, nowMs).ep : 0;
    if (!when || (watched || 0) >= ep) return { next: false, text: null };
    const next = ep === (watched || 0) + 1;
    return { next, text: next ? `sorti ${when}` : `épisode ${ep} sorti ${when}` };
  }

  // Épisode « tout frais » encore non vu : diffusé il y a moins de 48 h, sur la
  // chaîne principale, et plus loin que ce qu'on a déjà vu.
  function freshEpisode(e, watched, nowMs) {
    if (!e || !e.in_main_chain) return null;
    const la = lastAired(e, nowMs);
    if (!la || nowMs - la.at > FRESH_MS) return null;
    if ((watched || 0) >= la.ep) return null;
    return la;
  }

  // Le mot du bouton qui mène à l'épisode, le même partout : le verre, la fiche,
  // l'icône de lecture, le Brief. « Regarder » l'épisode tout juste sorti, ou un
  // film : même dans une licence entamée, lui n'est pas commencé. « Reprendre » une
  // œuvre entamée, à la saison suivante aussi ; « Commencer » une autre.
  function watchWord(card, e, watched, nowMs) {
    const fresh = freshEpisode(e, watched, nowMs);
    if (e.kind === "movie" || (fresh && fresh.ep === watched + 1)) return "Regarder";
    return card.st.watched > 0 ? "Reprendre" : "Commencer";
  }

  // « Ce soir » répond à « qu'est-ce que je REGARDE ». Un manga n'entre pas
  // dans cette question : il n'a pas de durée, le budget « 2 h+ » n'a aucun
  // sens sur un tome, et proposer de la lecture au milieu de trois épisodes
  // discréditerait la bande entière. C'est le seul endroit du module qui
  // connaît une liste de types ; partout ailleurs la section suffit.
  const WATCHABLE_TYPES = new Set(["anime", "tv", "movie"]);

  function pickTonight(cards, progressById, ctx, nowMs) {
    const budget = ctx && ctx.budgetMin !== undefined ? ctx.budgetMin : 60;
    const late = isLate(nowMs);
    const active = cards.filter((c) => !c.f.shelved && WATCHABLE_TYPES.has(typeOf(c.f)));
    const taken = new Set();
    const out = [];

    // Ordre commun à tous les rôles : hors budget écarté, le plus court
    // d'abord après 23 h, durée inconnue derrière une durée connue, puis
    // départage propre au rôle.
    function rank(list, tie) {
      return list
        .filter((x) => fitsBudget(runtimeOf(x.entry), budget))
        .sort((a, b) => {
          const ra = runtimeOf(a.entry), rb = runtimeOf(b.entry);
          // Tri croissant plutôt qu'un seuil binaire « long / pas long » : trois
          // films de durées très différentes tomberaient du même côté du seuil,
          // et le plus long pourrait sortir à minuit.
          if (late && ra != null && rb != null && ra !== rb) return ra - rb;
          if ((ra == null) !== (rb == null)) return ra == null ? 1 : -1;
          return tie(a, b);
        });
    }

    function take(role, list) {
      for (const x of list) {
        if (taken.has(x.card.f.id)) continue;
        taken.add(x.card.f.id);
        out.push({ role, card: x.card, entry: x.entry, runtime: runtimeOf(x.entry) });
        return;
      }
    }

    // « Ça vient de sortir » : diffusé il y a moins de 48 h et pas encore vu,
    // à l'heure de la diffusion, sans attendre le sync (voir lastAired()). Dans
    // la saison où l'on en est seulement : la saison 2 qui passe à la télé n'est
    // pas proposée à qui n'a pas fini la première.
    const fresh = [];
    for (const c of active) {
      const e = currentEntryOf(c.entries, progressById, nowMs);
      const la = freshEpisode(e, e ? progressById.get(e.id) || 0 : 0, nowMs);
      if (la) fresh.push({ card: c, entry: e, at: la.at });
    }
    take("fresh", rank(fresh, (a, b) => b.at - a.at));

    const resume = active
      .filter((c) => c.st.id === "watching")
      .map((c) => ({ card: c, entry: currentEntryOf(c.entries, progressById, nowMs) }))
      .filter((x) => x.entry);
    take("resume", rank(resume, (a, b) => b.card.lastTouch - a.card.lastTouch));

    // « Sortir du lot » : la durée la plus proche du budget PAR EN DESSOUS,
    // pour que « 2 h+ » propose le film et pas l'épisode de 24 min. À budget
    // illimité ou durée inconnue, on retombe sur l'ajout le plus récent.
    const discover = active
      .filter((c) => c.st.id === "to_watch")
      .map((c) => ({ card: c, entry: currentEntryOf(c.entries, progressById, nowMs) }))
      .filter((x) => x.entry);
    take("discover", rank(discover, (a, b) => {
      const ra = runtimeOf(a.entry), rb = runtimeOf(b.entry);
      if (ra != null && rb != null && ra !== rb) return rb - ra;
      return new Date(b.card.f.added_at || 0) - new Date(a.card.f.added_at || 0);
    }));

    return out;
  }

  // Tout ce que la page met en avant, d'un seul tenant, pour qu'aucun titre n'y
  // soit deux fois :
  //   tonight : les propositions (trois au plus) ;
  //   wider   : rien ne tient dans le temps choisi, mais il y a de quoi au-delà ;
  //   hero    : ce que le verre montre quand il n'a pas de proposition (un manga,
  //             le prochain rendez-vous) ; null sinon ;
  //   rail    : le reste de ce qui est en cours.
  function pickPage(cards, progressById, ctx, nowMs) {
    const tonight = pickTonight(cards, progressById, ctx, nowMs);
    const wider = !tonight.length && !!ctx && ctx.budgetMin != null && pickTonight(cards, progressById, { budgetMin: null }, nowMs).length > 0;
    const hero = tonight.length || wider ? null : pickHero(cards, (c) => !!currentEntryOf(c.entries, progressById, nowMs));
    const shown = tonight.length ? tonight.map((p) => p.card.f.id) : hero ? [hero.card.f.id] : [];
    return { tonight, wider, hero, rail: pickRail(cards, shown) };
  }

  function tonightHeadline(picks, nowMs) {
    if (!picks || !picks.length) return null;
    if (isLate(nowMs)) return "Il est tard, plutôt un format court";
    return "Ce soir";
  }

  // ── Note rapide de fin de saison ────────────────────────────
  // Cinq choix convertis sur l'échelle 0-100 existante. Une note tombe rarement
  // sous 50 : un découpage régulier 20/40/60/80/100 mettrait « Bien » à 60.
  // `from` : le bas de la tranche, pour qu'une note exacte allume son mot.
  const QUICK_RATINGS = [
    { value: 40, from: 0, label: "Bof" },
    { value: 60, from: 50, label: "Correct" },
    { value: 75, from: 68, label: "Bien" },
    { value: 85, from: 80, label: "Très bien" },
    { value: 95, from: 90, label: "Excellent" },
  ];
  // Une note de 10 ou moins a été saisie sur 10 : on le dit, on ne la corrige pas.
  const ratingScale = (rating) => (rating <= 10 ? 10 : 100);
  const ratingText = (rating) => rating + (ratingScale(rating) === 10 ? " sur 10" : "");
  // La note rapide dont une note exacte porte le mot. null sans note.
  function quickOf(rating) {
    if (rating == null) return null;
    const on100 = rating * 100 / ratingScale(rating);
    return [...QUICK_RATINGS].reverse().find((r) => on100 >= r.from) || QUICK_RATINGS[0];
  }

  // ── Vocabulaire japonais : rappel actif sans dette ──────────
  // Le mot seul d'abord, la lecture et le sens au tap, puis « je l'avais » /
  // « pas encore ». La répétition espacée tient dans les colonnes EXISTANTES de
  // jp_seen (sql/024, aucune migration) :
  //   status      = dernier résultat ('known' = je l'avais, 'new' = pas encore) ;
  //   seen_count  = rappels réussis d'affilée (0 après un « pas encore ») ;
  //   updated_at  = dernière révision.
  // Intervalle : 2^série jours (2, 4, 8… plafonné à 64), 12 h après un échec.
  // SANS DETTE, et c'est le point : aucun compteur de retard, aucune file.
  // L'affichage prend au plus trois mots ; ceux qui attendent n'apparaissent
  // nulle part et rien ne s'accumule : la raison écrite dans sql/024 tient.
  const JP_RETRY_MS = 12 * HOUR;
  const JP_MAX_STREAK = 6;
  const JP_MAX_WORDS = 3;

  // Plages Unicode écrites à la main (pas de \p{…} sous Babel standalone) :
  // hiragana 3041-3096 + ゝゞ, katakana 30A1-30FA + ー ヽ ヾ (30FC-30FE, le
  // point médian 30FB exclu des mots), kanji 4E00-9FFF et 3400-4DBF, 々 〆.
  const KANA_ONLY = /^[぀-ゟ゠-ヿ]+$/;
  const KATA_ONLY = /^[゠-ヿ]+$/;
  const JP_WORD = /^[ぁ-ゖゝゞァ-ヺー-ヾ々〆一-鿿㐀-䶿]+$/;
  const HIRA_READING = /^[ぁ-ゖゝゞー]+$/;

  function jpToHiragana(s) {
    return String(s == null ? "" : s).replace(/[ァ-ヶヽヾ]/g,
      (c) => String.fromCharCode(c.charCodeAt(0) - 0x60));
  }

  // Contrôle mécanique d'un mot (jumeau de pipelines/jp_vocab_sync.py::check_word) :
  // - que des caractères japonais (ni latin, ni chiffre, ni ponctuation) ;
  // - pas un mot tout en katakana : un emprunt (« ランナー ») n'apprend rien ;
  // - un mot tout en kana se lit comme il s'écrit : sa lecture EST le mot en
  //   hiragana, quoi qu'en dise le modèle (« ランナー » lu « らんー » en base) ;
  // - sinon la lecture doit être en hiragana (les katakana y sont convertis).
  // Rend une copie normalisée, ou null si le mot ne doit pas être montré.
  function jpCheckWord(w) {
    if (!w) return null;
    const word = String(w.word || "").trim();
    if (!word || !JP_WORD.test(word) || KATA_ONLY.test(word)) return null;
    const reading = KANA_ONLY.test(word)
      ? jpToHiragana(word)
      : jpToHiragana(String(w.reading || "").trim());
    if (!reading || !HIRA_READING.test(reading)) return null;
    return Object.assign({}, w, { word, reading });
  }

  function jpStreak(row) {
    return row && row.status === "known" ? Math.max(1, Number(row.seen_count) || 1) : 0;
  }

  function jpIntervalMs(row) {
    if (!row) return 0;
    if (row.status !== "known") return JP_RETRY_MS;
    return Math.pow(2, Math.min(jpStreak(row), JP_MAX_STREAK)) * DAY;
  }

  function jpIsDue(row, nowMs) {
    if (!row) return true;
    const t = toMs(row.updated_at);
    if (!Number.isFinite(t)) return true;
    // « Il revient dans 2 jours » compte des soirées, pas des heures.
    if (row.status === "known") return daysBetween(sessionDayOf(nowMs), sessionDayOf(t)) >= Math.round(jpIntervalMs(row) / DAY);
    return nowMs - t >= jpIntervalMs(row);
  }

  // Trois mots au plus : ceux du titre mis en avant d'abord (un « pas encore »
  // en tête, puis les jamais vus, puis les sus dont l'intervalle est écoulé),
  // puis ceux de toute la bibliothèque déjà vus et revenus à échéance, le plus
  // « mûr » d'abord (temps écoulé rapporté à l'intervalle). Un mot jamais vu
  // d'un AUTRE titre n'est pas tiré : il viendra avec sa série.
  function pickJpWords(words, seenByWord, franchiseId, nowMs, max) {
    const cap = max == null ? JP_MAX_WORDS : max;
    const seen = seenByWord || new Map();
    const valid = [];
    for (const w of (words || [])) { const c = jpCheckWord(w); if (c) valid.push(c); }
    const out = [], used = new Set();
    const rankOf = (w) => { const r = seen.get(w.word); return !r ? 1 : r.status !== "known" ? 0 : 2; };
    const featured = valid
      .filter((w) => franchiseId != null && w.franchise_id === franchiseId && jpIsDue(seen.get(w.word), nowMs))
      .sort((a, b) => rankOf(a) - rankOf(b) || (a.sort_order || 0) - (b.sort_order || 0));
    for (const w of featured) {
      if (out.length >= cap) break;
      if (used.has(w.word)) continue;
      used.add(w.word); out.push(w);
    }
    const others = valid
      .filter((w) => w.franchise_id !== franchiseId && seen.has(w.word) && jpIsDue(seen.get(w.word), nowMs))
      .map((w) => {
        const r = seen.get(w.word);
        const t = toMs(r.updated_at);
        return { w, ratio: Number.isFinite(t) ? (nowMs - t) / (jpIntervalMs(r) || 1) : Infinity };
      })
      .sort((a, b) => b.ratio - a.ratio);
    for (const { w } of others) {
      if (out.length >= cap) break;
      if (used.has(w.word)) continue;
      used.add(w.word); out.push(w);
    }
    return out;
  }

  // Nouvelle ligne jp_seen après une réponse. `result` : "known" (je l'avais)
  // ou "again" (pas encore).
  function jpReview(prev, result, nowMs) {
    const known = result === "known";
    return {
      status: known ? "known" : "new",
      seen_count: known ? jpStreak(prev) + 1 : 0,
      updated_at: new Date(nowMs).toISOString(),
    };
  }

  // Retour affiché sur la carte après la réponse : quand le mot reviendra.
  function jpNextLabel(row) {
    if (!row) return null;
    if (row.status !== "known") return "Il revient à la prochaine soirée";
    const days = Math.round(jpIntervalMs(row) / DAY);
    return days <= 1 ? "Il revient demain" : `Il revient dans ${days} jours`;
  }

  const api = {
    released, status, currentEntryOf, entryFinished, unitLongOf,
    lastAired, airedLabel, airedInfo, freshEpisode, watchWord, nextAiringOf,
    isEvening, isLate, sessionDayOf, pickTonight, pickPage, pickHero, pickRail, tonightHeadline,
    normalize, matchesQuery, matchingEntry, sourceKey, ownedKeys, sortFound, onlineGap,
    typeOf, cardsOfSection, countBySection,
    buildWeek, agendaRows, datePrecisionOf,
    jpCheckWord, jpIntervalMs, jpIsDue, pickJpWords, jpReview, jpNextLabel,
    // Ce que l'écran écrit, en toutes lettres.
    titleOf, nameOf, otherTitles, numberSeasons, isSeason, entryName, ownName, durationText, timeText, stepOf, stateText, cardLine, sizeText, dateWords,
    openNews, releaseNews, trailerUrl, trailerRows, headSentence, genreFr, synopsisParts, ratingOf, QUICK_RATINGS, quickOf, ratingScale, ratingText,
  };
  if (typeof window !== "undefined") window.mdtView = Object.assign(window.mdtView || {}, api);
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})();
