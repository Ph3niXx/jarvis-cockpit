// cockpit/lib/brief-view.js
// Logique pure du Brief et des voyants de la navigation : transformer l'état
// de la chaîne, des jobs et des sources en gestes à faire. Rien d'autre que des
// données en entrée et en sortie ; testé sous node (tests/test_brief_view.mjs).
//
// Règle du tableau : un voyant allumé demande un geste, maintenant, et son titre
// est un verbe. Ce qui est connu et peut attendre reste éteint (tone "known") et
// son titre est un fait : « 4 gestes à faire » se vérifie en comptant les verbes.
(function (root) {
  "use strict";

  const nf = new Intl.NumberFormat("fr-FR");
  const plural = (n, one, many) => nf.format(n) + " " + (n >= 2 ? many || one + "s" : one);
  // ["#73", "#71"] → « #73 et #71 » ; au-delà de trois, les deux plus récents.
  function listOf(items) {
    if (items.length <= 1) return items[0] || "";
    if (items.length <= 3) return items.slice(0, -1).join(", ") + " et " + items[items.length - 1];
    return items.slice(0, 2).join(", ") + " et " + (items.length - 2) + " autres";
  }

  // channel : buildPilotChannel(), jobs : loadPilotJobs() (cockpit/lib/data-loader.js).
  // channel.issues : ce que l'onglet Chaîne relève sur chaque réseau (kind :
  // streak, zero, error, missing, late), le plus récent des épisodes d'abord,
  // sauf pour une série, dite dans l'ordre.
  function gestures(channel, jobs) {
    const out = [], issues = (channel && channel.issues) || [], nets = [...new Map(issues.map((i) => [i.net, i.label]))];
    const add = (id, tone, value, unit, title, detail, target) => out.push({ id, tone, value, unit, title, detail, target });
    const some = (net, ...kinds) => issues.filter((i) => i.net === net && kinds.includes(i.kind));

    for (const [net, label] of nets) {
      const run = some(net, "streak")[0], weak = some(net, "zero"), eps = weak.flatMap((i) => i.eps);
      if (run) {
        const n = run.eps.length;
        add("zero-" + net, "bad", n, "posts", "Débloquer " + label, run.blank ? `Aucune vue sur les ${nf.format(n)} derniers` : `Pas diffusés, du ${run.eps[0]} au ${run.eps[n - 1]}`, "creator");
      } else if (eps.length > 1) add("zero-" + net, "bad", eps.length, "posts", "Vérifier " + label, listOf(eps) + " ne sont pas diffusés", "creator");
      else if (eps.length) add("zero-" + net, "bad", weak[0].views || 0, weak[0].views >= 2 ? "vues" : "vue", "Vérifier " + label, `${eps[0]} n'est pas diffusé`, "creator");
    }
    for (const [net, label] of nets) {
      const eps = [...new Set(some(net, "error", "missing", "late").flatMap((i) => i.eps))], n = eps.length, failed = some(net, "error").length;
      if (!n) continue;
      add("lost-" + net, "bad", n, (failed ? "échec" : "absent") + (n >= 2 ? "s" : ""), (failed || some(net, "missing").length ? "Republier sur " : "Publier sur ") + label,
        listOf(eps) + (n >= 2 ? " ne sont pas partis" : " n'est pas parti"), "creator");
    }
    if (channel && channel.stale) add("stale", "warn", channel.stale, channel.stale >= 2 ? "jours" : "jour", "Relancer la collecte", "Les chiffres de la chaîne sont figés", "creator");
    const queue = channel && channel.queue;
    if (channel && !queue) add("queue", "warn", 0, "prévu", "Programmer la suite", "Plus aucun post dans Buffer", "creator");
    else if (queue && queue.days <= 2) add("queue", "warn", queue.days, queue.days >= 2 ? "jours" : "jour", "Programmer la suite", `Plus rien après ${queue.ep}, ${queue.when}`, "creator");

    if (jobs && jobs.decide > 0) out.push({ id: "decide", tone: "warn", value: jobs.decide, unit: jobs.decide >= 2 ? "offres" : "offre",
      title: jobs.decide >= 2 ? "Trancher les offres" : "Trancher l'offre", detail: jobs.fresh > 0 && jobs.fresh < jobs.decide ? `Dont ${plural(jobs.fresh, "nouvelle")} depuis ta dernière visite` : `${jobs.decide >= 2 ? "Repérées" : "Repérée"} ces ${jobs.days || 7} derniers jours`, target: "jobs" });
    if (jobs && jobs.stale > 0) out.push({ id: "relance", tone: "known", value: jobs.stale, unit: "en attente",
      title: jobs.stale >= 2 ? "Candidatures sans nouvelle" : "Candidature sans nouvelle", detail: "Depuis plus d'un mois", target: "jobs" });
    return out;
  }

  // Lectures qui ont échoué, en mots. Seules celles dont l'absence changerait
  // une conclusion du Brief comptent (pas le radar ni le profil).
  const READINGS = {
    channel: "la chaîne", jobs: "les offres", pipeline_health: "l'état des sources", daily_brief: "la synthèse",
    articles_today: "les articles du jour", daily_picks: "la sélection", signals: "les signaux", mirror: "le miroir du soir",
    tonight: "la Médiathèque", agenda: "une partie des prochaines sorties",
  };
  function missing(keys) {
    const failed = new Set(keys || []);
    return Object.keys(READINGS).filter((k) => failed.has(k)).map((k) => READINGS[k]);
  }

  // La phrase sous la date : « 4 gestes à faire, 2 sources en panne ». Un relevé
  // incomplet ne conclut jamais que tout va bien, ni des collectes dont on ne
  // connaît pas l'état (`blind` : contrôle à l'arrêt, ou presque rien de mesuré), ni
  // un jour où la synthèse ou la sélection a échoué (`missed` : dit plus bas).
  function headline(list, brokenSources, unread, blind, stopped, missed) {
    const lit = (list || []).filter((g) => g.tone !== "known").length;
    const parts = [];
    if (lit) parts.push(plural(lit, "geste à faire", "gestes à faire"));
    if (brokenSources) parts.push(plural(brokenSources, "source en panne", "sources en panne"));
    if (unread && unread.length) parts.push("lecture incomplète");
    if (!parts.length) return "Rien ne t'attend" + (blind ? ", collectes non vérifiées" : stopped ? ", " + plural(stopped, "source à l'arrêt", "sources à l'arrêt") : missed ? "" : ", tout fonctionne");
    parts[0] = parts[0].charAt(0).toUpperCase() + parts[0].slice(1);
    return parts.join(", ");
  }

  // Voyants de la navigation : { creator: { tone, count }, jobs: …, sante: … }.
  // Un onglet absent du résultat reste éteint. Contrôle des sources à l'arrêt :
  // ses pannes ne valent plus, c'est lui qui demande un geste.
  function navAlerts(list, brokenSources, checkStopped) {
    const out = {};
    for (const g of list || []) {
      if (g.tone === "known") continue;
      const cur = out[g.target] || (out[g.target] = { tone: "warn", count: 0 });
      if (g.tone === "bad") cur.tone = "bad";
      // Les offres se comptent une à une ; la chaîne, geste par geste.
      cur.count += g.id === "decide" ? g.value : 1;
    }
    if (checkStopped) out.sante = { tone: "warn", count: 1 };
    else if (brokenSources) out.sante = { tone: "bad", count: brokenSources };
    return out;
  }

  // « Veille IA quotidienne (RSS + Gemini) » → « Veille IA quotidienne ».
  const sourceName = (label) => String(label || "").replace(/\s*\([^)]*\)\s*$/, "").replace(/\s+\p{Pd}\s+.*$/u, "")
    .replace(/ (?:RSS|scrobbles|composition corporelle|bibliothèque.*|des données saisies)$/, "").trim();
  // Le nom d'une collecte est celui de sa case dans Santé.
  const nameOf = (row) => { const sv = root.santeView; return (sv && sv.TILE_NAMES[row.pipeline_id]) || sourceName(row.label) || row.pipeline_id; };

  // Les sources en panne du bloc : cinq cases au plus. Les récentes qui n'y tiennent
  // pas et les anciennes ne se comptent pas ensemble.
  function sourceCounts(health) {
    const shown = health.recent.slice(0, 5), more = health.recent.length - shown.length, old = health.hits.length - health.recent.length;
    return { shown, old, rest: [more > 0 ? `${more} de plus` : null, old > 0 ? plural(old, "plus ancienne", "plus anciennes") : null].filter(Boolean).join(", ") };
  }

  const api = { sourceCounts, gestures, missing, headline, navAlerts, sourceName, nameOf, listOf, plural };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  root.briefView = api;
})(typeof window !== "undefined" ? window : globalThis);
