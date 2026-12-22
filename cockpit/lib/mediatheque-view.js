// cockpit/lib/mediatheque-view.js
// Logique de présentation pure de l'onglet Médiathèque : libellés, statuts
// dérivés, choix du hero, recherche locale, sélection du rail « Continuer à
// regarder », découpage du semainier, révision du vocabulaire japonais.
// Script classique compatible Babel standalone : expose window.mdtView.
// Guard module.exports => testable sous node (tests/test_mediatheque_view.mjs).
//
// CONTRAINTE : aucune dépendance au DOM, à React ou à window.MEDIATHEQUE_DATA.
// L'instant courant est TOUJOURS passé en argument (déterminisme des tests).
// Les fonctions historiques (released, status, currentEntryOf, nextEpLabel,
// curLabel) le prennent en DERNIER paramètre, optionnel : sans lui, elles
// gardent leur comportement d'avant l'heure (aucune lecture d'horloge cachée),
// ce qui laisse intacts leurs appels existants et les tests qui les figent.
//
// PÉRIMÈTRE : toute fonction pure qui porte un CONTRAT (statut affiché, règle
// de priorité, libellé) vit ici, pas dans le panel — sinon le contrat n'est
// pas testé et dérive en silence (cas vécu : mdtCurLabel/nextEpLabel avaient
// divergé sur le durcissement de `kind`).
(function () {

  const HOUR = 3600 * 1000;
  const DAY = 24 * HOUR;
  const WEEK = 7 * DAY;

  const EVENING_FROM = 18;   // la bande remplace le hero
  const EVENING_TO = 2;      // …jusqu'à 2 h du matin
  const LATE_HOUR = 23;      // au-delà, on préfère le format le plus court

  // Un épisode reste « tout frais » 48 h après sa diffusion : assez pour couvrir
  // la soirée du lendemain, pas assez pour qu'un épisode de la semaine passée
  // se fasse encore passer pour une nouveauté.
  const FRESH_MS = 48 * HOUR;

  function toMs(iso) {
    if (iso == null || iso === "") return NaN;
    return new Date(iso).getTime();
  }

  // Épisodes réellement sortis pour une entrée. Source de vérité unique :
  // panel-mediatheque.jsx::mdtReleased() délègue ici.
  //
  // `nowMs` (optionnel) rend le calcul sensible à l'heure : un épisode dont la
  // diffusion annoncée est passée COMPTE comme sorti, sans attendre le sync du
  // lendemain. Les crons GitHub partent avec plusieurs heures de retard (lancés
  // entre 14 h et 19 h UTC en novembre 2026, prévus à 07:30) : sans ça, un
  // épisode diffusé après le passage du sync restait indéclarable jusqu'au
  // surlendemain, stepper désactivé.
  function released(e, nowMs) {
    // Un manga n'a AUCUN calendrier de diffusion : AniList ne renvoie pas de
    // nextAiringEpisode pour le type MANGA, donc next_episode_number est null
    // et la branche RELEASING ci-dessous rendrait le total d'une saison :
    // sa logique de repli n'est pas la sienne. Ses tomes parus SONT son total
    // connu.
    //
    // `|| 0` et pas `?? null` : le contrat de retour est un NOMBRE. status()
    // fait `s + released(e)` (que null traverserait sans bruit) mais
    // currentEntryOf() fait `watched < released(e)`, et `5 < null` est faux —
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

  // Dernier épisode diffusé d'une saison en cours, quand on peut le dater :
  //   - la diffusion annoncée est passée → c'est lui (date exacte) ;
  //   - sinon, le précédent a eu lieu une semaine plus tôt (estimation).
  // L'estimation n'est pas un raffinement : le sync passe presque toujours
  // APRÈS la diffusion de l'après-midi (épisodes à 15 h, heure de Paris), si
  // bien que la date stockée désigne déjà l'épisode de la semaine suivante.
  // Sans elle, « Ça vient de sortir » ne pouvait quasiment jamais s'afficher.
  // Une pause de diffusion repousse l'épisode suivant à plus de 7 jours : le
  // « précédent » tombe alors dans le futur et rien n'est estimé.
  function lastAired(e, nowMs) {
    if (!e || nowMs == null || e.airing_status !== "RELEASING" || !e.next_episode_number) return null;
    const t = toMs(e.next_episode_airing_at);
    if (!Number.isFinite(t)) return null;
    if (t <= nowMs) return { ep: e.next_episode_number, at: t, estimated: false };
    if (e.next_episode_number >= 2 && t - WEEK <= nowMs) {
      return { ep: e.next_episode_number - 1, at: t - WEEK, estimated: true };
    }
    return null;
  }

  // Unité de progression, dans LA FORME employée par les libellés (« ép. »
  // abrégé, « tome » non) — nextEpLabel la consomme telle quelle plutôt que
  // d'écrire l'unité en dur dans deux branches qui divergeraient. Un manga se
  // compte en tomes, jamais en chapitres : l'utilisateur achète des volumes
  // reliés, et 224 chapitres à la place de 29 tomes serait ininterprétable.
  function unitOf(e) {
    return e && e.kind === "manga" ? "tome" : "ép.";
  }

  // Forme longue, pour les libellés qui écrivent le mot en entier : boutons
  // « +1 … », aria-labels, titres. `unitOf` rend la forme abrégée employée
  // DANS les libellés de progression (« ép. ») ; les deux ne sont pas
  // interchangeables, et un ternaire recopié à chaque site d'appel dériverait.
  function unitLongOf(e) {
    return e && e.kind === "manga" ? "tome" : "épisode";
  }

  // Étiquette de saison partagée par les deux libellés (rail et hero/carte).
  // `kind` est durci : une entrée sans kind ne doit pas faire planter le rendu.
  function kindTag(cur) {
    if (cur.kind === "season") return `S${cur.season_number}`;
    if (cur.kind === "movie") return "Film";
    return String(cur.kind || "?").toUpperCase();
  }

  // Libellé du rail : « S2 · ép. 16 sur 24 » — le numéro affiché est le
  // PROCHAIN à voir (watched + 1), pas le dernier vu. Dénominateur =
  // episodes_total si connu, sinon les épisodes sortis à date.
  // Un manga n'a pas d'étiquette de saison : « tome 12 sur 37 » se suffit.
  function nextEpLabel(cur, watched, nowMs) {
    if (!cur) return null;
    const rel = released(cur, nowMs);
    const total = cur.episodes_total != null ? cur.episodes_total : rel;
    if (cur.kind === "movie") return watched > 0 ? "Film · vu" : "Film · non vu";
    const unit = unitOf(cur);
    // Un manga n'a pas d'étiquette de saison, et pas de « sur ? » non plus :
    // un dénominateur inconnu suggère une donnée manquante réparable, alors
    // qu'AniList ne comptera les tomes que quand l'éditeur les publiera.
    if (cur.kind === "manga") {
      return total ? `${unit} ${watched + 1} sur ${total}` : `${unit} ${watched + 1}`;
    }
    return `${kindTag(cur)} · ${unit} ${watched + 1} sur ${total || "?"}`;
  }

  // Libellé court de la saison courante pour hero/carte : « S2 · 12/28 ».
  function curLabel(cur, progressById, nowMs) {
    if (!cur) return null;
    const w = progressById.get(cur.id) || 0;
    const rel = released(cur, nowMs);
    if (cur.kind === "manga") return `${w}/${rel || "?"}`;
    return `${kindTag(cur)} · ${w}/${rel || "?"}`;
  }

  // ── Statuts dérivés (entrées in_main_chain uniquement) ──────
  // « Vu » vs « à jour » : la nuance dépend de si une saison DIFFUSE ACTUELLEMENT
  // (RELEASING), pas de si tout est FINISHED. Rien en cours de diffusion + tous les
  // épisodes sortis vus = « Vu » — y compris avec une saison future annoncée mais pas
  // encore diffusée (NOT_YET_RELEASED ne compte pas comme « en cours de diffusion »).
  // L'anime repasse « En cours » dès qu'un nouvel épisode sort non vu, à l'heure de
  // sa diffusion quand `nowMs` est fourni, au sync suivant sinon. « à jour » = saison
  // en diffusion rattrapée.
  function status(chainEntries, progressById, nowMs) {
    const watched = chainEntries.reduce((s, e) => s + (progressById.get(e.id) || 0), 0);
    const rel = chainEntries.reduce((s, e) => s + released(e, nowMs), 0);
    const anyReleasing = chainEntries.some((e) => e.airing_status === "RELEASING");
    // Un manga se LIT, il ne se REGARDE pas : seuls "À voir"/"Vu" (les bornes
    // de la progression, watched=0 ou watched=rel-sans-diffusion) portent le
    // verbe. "En cours"/"En cours · à jour" restent tels quels pour les deux
    // -- déjà médium-neutres, aucune branche n'y ferait sens. `id` NE CHANGE
    // JAMAIS ici : ce sont des clés de filtre, des valeurs de télémétrie et
    // des ancres de test, contrairement à `label`, pur affichage.
    const manga = chainEntries.length > 0 && chainEntries[0].kind === "manga";
    if (watched === 0) return { id: "to_watch", label: manga ? "À lire" : "À voir", watched, released: rel };
    if (watched < rel) return { id: "watching", label: "En cours", watched, released: rel };
    return anyReleasing
      ? { id: "up_to_date", label: "En cours · à jour", watched, released: rel }
      : { id: "seen", label: manga ? "Lu" : "Vu", watched, released: rel };
  }

  // Première entrée de la chaîne principale qui n'est pas rattrapée.
  function currentEntryOf(entries, progressById, nowMs) {
    const chain = entries
      .filter((e) => e.in_main_chain)
      .sort((a, b) => (a.sort_order || 0) - (b.sort_order || 0));
    for (const e of chain) {
      if ((progressById.get(e.id) || 0) < released(e, nowMs)) return e;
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
  // deux fois. Réordonner les règles casserait cette déduplication — un test
  // dédié verrouille l'invariant hero ∉ rail.
  function pickHero(cards) {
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
    if (toWatch.length) return { card: toWatch[0], kind: "discover" };
    const seen = active.filter((c) => c.st.id === "seen").sort(byTouch);
    if (seen.length) return { card: seen[0], kind: "seen" };
    return { card: active.slice().sort(byTouch)[0], kind: "resume" };
  }

  // Plage ̀-ͯ = diacritiques combinants. Échappée volontairement :
  // pas de garantie sur les classes Unicode \p{...} sous Babel standalone.
  function normalize(s) {
    return String(s == null ? "" : s).normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
  }

  function matchesQuery(f, q) {
    const n = normalize(q).trim();
    if (!n) return false;
    return [f.title_english, f.title_romaji, f.title_native]
      .some((t) => t && normalize(t).includes(n));
  }

  // ── Sections (Anime / Séries / Films) ───────────────────────
  // Une section = un media_type. `media_type` est nullable en base (les
  // franchises antérieures à la migration TMDB n'en portent pas) et vaut alors
  // « anime » : c'est le défaut historique, pas une valeur inconnue.
  // Contrat : le filtrage de section ne regarde QUE le type — il ne juge ni du
  // statut ni des mises de côté, dont les chips de la collection ont la charge.
  function typeOf(f) { return (f && f.media_type) || "anime"; }

  function cardsOfSection(cards, section) {
    return (cards || []).filter((c) => typeOf(c.f) === section);
  }

  // Compteur d'onglet : ce qu'on annonce sur la pastille. Les mises de côté en
  // sont exclues — les afficher ferait mentir « Séries · 4 » sur une section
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
  // déjà mises en avant plus haut dans la page : le hero en journée (pickHero
  // privilégie watching en règle 1, donc le rail affiche « les autres »), les
  // propositions de « Ce soir » après 18 h. Un même titre ne doit jamais
  // apparaître deux fois — invariant verrouillé par un test dédié.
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
  const MONTHS_FR = ["janv.", "févr.", "mars", "avr.", "mai", "juin",
    "juil.", "août", "sept.", "oct.", "nov.", "déc."];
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

  // « 2027 », « janv. 2027 », « 9 janv. » (« 9 janv. 2027 » hors année en cours).
  // Mois écrits à la main plutôt que toLocaleDateString : rendu identique sous
  // node et dans tous les navigateurs, donc testable.
  function fuzzyDateLabel(dateStr, precision, nowMs) {
    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(dateStr == null ? "" : dateStr));
    if (!m) return null;
    const y = Number(m[1]), mo = Number(m[2]), d = Number(m[3]);
    if (precision === "year") return String(y);
    const month = MONTHS_FR[mo - 1] || "?";
    if (precision === "month") return `${month} ${y}`;
    const nowYear = nowMs != null ? new Date(nowMs).getFullYear() : null;
    return y === nowYear ? `${d} ${month}` : `${d} ${month} ${y}`;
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
  // delta de millisecondes brut — même logique DST-safe que addDays/parseDay
  // ci-dessus. Alimente le champ `daysAhead` des items « plus tard » datés.
  function daysBetween(atMs, fromMs) {
    const target = addDays(atMs, 0);
    let cursor = fromMs, n = 0;
    while (cursor < target) { cursor = addDays(cursor, 1); n++; }
    while (cursor > target) { cursor = addDays(cursor, -1); n--; }
    return n;
  }

  const LATER_CAP = 6;        // items affichés dans la ligne « plus tard »
  const HORIZON_DAYS = 90;    // au-delà, une première annoncée est de l'annonce, pas du calendrier

  function buildWeek(entries, franchiseById, nowMs) {
    const bounds = [];
    for (let i = 0; i <= 7; i++) bounds.push(addDays(nowMs, i));
    const start = bounds[0];
    const end = bounds[7];
    const horizon = addDays(nowMs, HORIZON_DAYS);

    const days = [];
    for (let i = 0; i < 7; i++) days.push({ ts: bounds[i], items: [] });
    const later = [];
    let count = 0;

    for (const e of entries) {
      const f = franchiseById.get(e.franchise_id);
      if (!f || f.shelved) continue;
      // Un manga n'a pas de calendrier de parution, et la branche de repli
      // « RELEASING && in_main_chain » plus bas — ajoutée pour qu'une saison à
      // la date périmée ne s'évapore pas entre deux syncs — lui fabriquerait
      // sinon une ligne « date inconnue » à chaque rendu. RELEASING +
      // in_main_chain est l'état NORMAL d'un manga en cours de publication :
      // l'agenda de la section Manga serait peuplé de fantômes.
      // Le discriminant est `kind` et non le media_type de la franchise, pour
      // rester cohérent avec released(), qui a déjà établi `kind === "manga"`
      // comme le signal « pas de calendrier » au niveau de l'entrée.
      if (e.kind === "manga") continue;

      const label = e.title_english || e.title_romaji || f.title_english || f.title_romaji || "?";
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
        // principale — un bonus sans titre ni date serait du bruit permanent.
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
    return { days, later: later.slice(0, LATER_CAP), laterTotal: later.length, count };
  }

  // ── « Ce soir » ─────────────────────────────────────────────
  // Trois rôles DISTINCTS, pas un top-3 scoré : trois candidats classés par le
  // même critère se ressemblent tous et n'aident pas à trancher. Un rôle sans
  // candidat disparaît — la carte affiche 3, 2, 1 ou zéro proposition, jamais
  // de remplissage.
  //
  // Déterministe et non LLM à dessein : le budget est la variable qui bouge
  // (« finalement j'ai deux heures »), un appel quotidien serait figé au moment
  // du run. Tout est déjà en base, il n'y a rien à interpréter.

  // Tolérance par pastille : un épisode de 24 min « rentre » dans 30 minutes,
  // et deux épisodes dans une heure. Les bornes sont larges à dessein — un
  // filtre au strict rejetterait un épisode de 26 min d'un budget de 30.
  const BUDGET_MAX = { 30: 35, 60: 70 };

  function isEvening(nowMs) {
    const h = new Date(nowMs).getHours();
    return h >= EVENING_FROM || h < EVENING_TO;
  }

  // Jour de SOIRÉE : entre minuit et 2 h, on est encore dans la soirée de la
  // veille. Même règle que le budget mémorisé du panel (mdtSessionDay).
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

  // Le dernier épisode diffusé l'a été pendant la soirée en cours : jusqu'à
  // 2 h du matin, une diffusion de la veille au soir est encore « aujourd'hui ».
  function airedToday(e, nowMs) {
    const la = lastAired(e, nowMs);
    return !!la && sessionDayOf(la.at) === sessionDayOf(nowMs);
  }

  // « aujourd'hui » / « hier » / « avant-hier », en jours de soirée. null au-delà
  // ou sans diffusion datable.
  function airedLabel(e, nowMs) {
    const la = lastAired(e, nowMs);
    if (!la) return null;
    const n = daysBetween(sessionDayOf(nowMs), sessionDayOf(la.at));
    return n === 0 ? "aujourd'hui" : n === 1 ? "hier" : n === 2 ? "avant-hier" : null;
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

  // « Ce soir » répond à « qu'est-ce que je REGARDE ». Un manga n'entre pas
  // dans cette question : il n'a pas de durée, le budget « 2 h+ » n'a aucun
  // sens sur un tome, et proposer de la lecture au milieu de trois épisodes
  // discréditerait la bande entière. C'est le seul endroit du module qui
  // connaît une liste de types — partout ailleurs la section suffit.
  const WATCHABLE_TYPES = new Set(["anime", "tv", "movie"]);

  function pickTonight(cards, progressById, ctx, nowMs) {
    const budget = ctx && ctx.budgetMin !== undefined ? ctx.budgetMin : 60;
    const late = new Date(nowMs).getHours() >= LATE_HOUR;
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
          // Tri croissant plutôt qu'un seuil binaire « long / pas long » :
          // avec un seuil, trois candidats de 76, 139 et 201 min tombent tous
          // du même côté et la règle ne départage rien — c'est le film de
          // 3 h 20 qui sortait à minuit (constaté sur données réelles).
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
    // à l'heure de la diffusion, sans attendre le sync (voir lastAired()).
    const fresh = [];
    for (const c of active) {
      for (const e of c.entries) {
        const la = freshEpisode(e, progressById.get(e.id) || 0, nowMs);
        if (la) fresh.push({ card: c, entry: e, at: la.at });
      }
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

  function tonightHeadline(picks, nowMs) {
    if (!picks || !picks.length) return null;
    if (new Date(nowMs).getHours() >= LATE_HOUR) return "Il est tard — plutôt un format court";
    return "Ce soir";
  }

  // ── Note rapide de fin de saison ────────────────────────────
  // Cinq choix convertis sur l'échelle 0-100 existante. Calibrés sur les notes
  // réellement saisies (de 50 à 100 hors deux saisies en /10) plutôt que sur un
  // découpage régulier 20/40/60/80/100, qui aurait mis « Bien » à 60.
  const QUICK_RATINGS = [
    { value: 40, label: "Bof" },
    { value: 60, label: "Correct" },
    { value: 75, label: "Bien" },
    { value: 85, label: "Très bien" },
    { value: 95, label: "Excellent" },
  ];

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
    released, kindTag, nextEpLabel, curLabel, status, currentEntryOf,
    nextAiringOf, pickHero, normalize, matchesQuery, pickRail, buildWeek,
    isEvening, pickTonight, tonightHeadline, fitsBudget, airedToday,
    typeOf, cardsOfSection, countBySection, unitOf, unitLongOf,
    // 2026-11-24 : épisodes à l'heure, précision des dates, note rapide,
    // vocabulaire en rappel actif.
    lastAired, airedLabel, freshEpisode, entryFinished, sessionDayOf,
    datePrecisionOf, fuzzyDateLabel, QUICK_RATINGS,
    jpToHiragana, jpCheckWord, jpIntervalMs, jpIsDue, pickJpWords, jpReview, jpNextLabel,
    FRESH_MS, JP_MAX_WORDS,
  };
  if (typeof window !== "undefined") window.mdtView = Object.assign(window.mdtView || {}, api);
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})();
