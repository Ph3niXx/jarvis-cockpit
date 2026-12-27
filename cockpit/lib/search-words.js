// cockpit/lib/search-words.js
// Comprendre ce qu'on tape dans une recherche, l'écrire pour la base et le
// retrouver dans un texte : la Recherche, l'Historique et la palette s'en
// servent. Pur, testé sous node (tests/test_search_words.mjs).
(function (root) {
  // Sans accents ni majuscules, à longueur égale : une place trouvée dans le
  // texte plié vaut dans l'original.
  const fold = (s) => String(s || "").normalize("NFC").replace(/[\u2010-\u2015]/g, "-").replace(/[\u2018\u2019]/g, "'").replace(/[\u00a0\u202f]/g, " ")
    .replace(/[^\x00-\x7f]/g, (c) => c.normalize("NFD")[0]).toLowerCase();
  const distinct = (list) => list.filter((a, i) => list.findIndex((b) => b.toLowerCase() === a.toLowerCase()) === i);

  // ── Le dictionnaire ───────────────────────────────────────────────────
  // Les articles sont en anglais, le wiki et les idées en français : les mots
  // d'un même groupe se valent. Les concepts y figurent sous les noms qui les
  // repèrent dans la veille (CONCEPT_KEYWORDS, main.py).
  const WORDS = `
    ia, ai / intelligence artificielle, artificial intelligence / agents ia, agentic, ai agent / systèmes multi-agents, multi-agent
    orchestration d'agents, orchestration / rag, retrieval-augmented, retrieval augmented / mcp, model context protocol / lora, low-rank adaptation
    moe, mixture of experts, mixture-of-experts / modèle, model / modèle frontier, frontier model / modèle fondation, foundation model
    modèle open source, open source model, open-source model / modèle open weights, open weight, open-weight / model serving, serving
    modèle de langage, grand modèle de langage, llm, language model / réseau de neurones, neural network / apprentissage automatique, machine learning
    apprentissage profond, deep learning / apprentissage par renforcement, reinforcement learning / apprentissage, learning / entraînement, training
    fine-tuning, fine tuning, finetuning / few-shot learning, few-shot / zero-shot learning, zero-shot / distillation de modèle, distillation
    évaluation, eval / évaluation de modèles, eval / quantisation, quantization / tokenisation, tokenization, tokenizer
    mécanisme d'attention, attention mechanism / contexte, context / in-context learning, in-context, in context / fenêtre de contexte, context window
    raisonnement, reasoning / mémoire, memory / alignement, alignment / biais, bias / connaissance, knowledge / langue, langage, language
    traduction, translation / voix, vocal, voice, speech / donnée, data / jeu de données, dataset / base de données, database
    base de données vectorielle, vector database, vector db, vectordb / données synthétiques, synthetic data / données personnelles, personal data
    centre de données, data center, datacenter, data centre / outil, tool / logiciel, software / développeur, developer
    ingénieur, ingénierie, engineer / génération de code, code generation / erreur, error / limite, limit / compétence, skill / utilisateur, user
    navigateur, browser / serveur, server / téléphone, phone / robotique, robot / autonome, autonomous / puce, chip, semiconductor
    calcul, compute, computing / quantique, quantum / recherche, research / étude, study, studies / scientifique, scientific, scientist
    incertitude, uncertainty / fédéré, federated / latence, latency / vitesse, speed / lancement, launch / sécurité, security / sécurité, safety
    cybersécurité, cyber / attaque, attack / cyberattaque, cyberattack / piratage, hack / panne, outage / faille, vulnérabilité, vulnerability
    fuite, leak, breach / vie privée, confidentialité, privacy / risque, risk / fraude, fraud / confiance, trust
    régulation, réglementation, règlement, regulation, regulator / loi, law, legislation / conformité, compliance / gouvernance, governance
    politique, policy / droit d'auteur, copyright / juridique, legal / procès, lawsuit / transparence, transparency / éthique, ethic
    gouvernement, government / entreprise, enterprise / entreprise, société, company, companies / start-up, startup / client, customer
    marché, market / concurrence, competition / prix, tarif, price, pricing / coût, cost / paiement, payment / croissance, growth
    stratégie, strategy / gestion, management / mise à jour, update / investissement, invest, investment, investor, investing
    levée de fonds, funding, raises / rachat, acquisition, acquire / partenariat, partner / chiffre d'affaires, revenue / bénéfice, profits, earnings
    emploi, travail, job, workforce / licenciement, layoff / bulle, bubble / santé, health / finance, financier, financière, financial
    banque, bancaire, bank / assurance, assureur, insurance, insurer / réassurance, reinsurance / souscription, underwriting / sinistre, claims
    courtier, broker / fournisseur, provider, supplier / abonnement, subscription / introduction en bourse, ipo / usine, factory / guerre, war
    tempête, storm / inondation, flood / incendie, wildfire / météo, weather / énergie, énergétique, energy / électricité, électrique, electric
    nucléaire, nuclear / solaire, solar / éolien, wind / renouvelable, renewable / gaz, gas / pétrole, oil / charbon, coal / hydrogène, hydrogen
    batterie, battery, batteries / stockage, storage / stockage d'énergie, energy storage / réseau, network / réseau, grid
    réseau électrique, power grid, grid / optimisation réseau, grid optimization / centrale, power plant / réacteur, reactor
    transformateur, transformer / prévision, forecast / prévision de charge, load forecasting / demande, demand / consommation, consumption
    élagage, pruning / chain-of-thought, chain of thought, cot / effacement, demand response / flexibilité électrique, flexibility / raccordement, interconnection / maintenance prédictive, predictive maintenance
    jumeau numérique, digital twin / voiture, véhicule, vehicle / véhicule électrique, voiture électrique, electric vehicle, ev / recharge, charging
    pompe à chaleur, heat pump / climat, climate / carbone, carbon / eau, water / musique, music / europe, européen, european
    états-unis, united states, u.s. / royaume-uni, uk, britain / chine, chinois, china, chinese / inde, india / japon, japan`;
  const SMALL = /^(?:a|de|du|des|la|le|les|un|une|et|en|au|aux|pour|sur|dans|par|avec|the|of|and|in|for|on|to|with)$/;
  // Ce qui reste d'une expression sans petits mots, accents, traits d'union, élisions
  // ni pluriels.
  const keyOf = (text) => fold(text).split(/[ -]+/).filter((w) => w && !SMALL.test(w)).map((w) => w.replace(/^(?:[cdjlmnst]|qu)'/, "").replace(/(?<=..)s$|(?<=[ae]u)x$/, "")).join(" ");
  let groups = null;   // rangé à la première recherche
  function same(text) {
    if (!groups) {
      groups = new Map();
      for (const group of WORDS.trim().split(/\s*[/\n]\s*/).map((line) => line.split(", "))) {
        for (const w of group) groups.set(keyOf(w), distinct([w, ...(groups.get(keyOf(w)) || []), ...group]));
      }
    }
    return groups.get(keyOf(text));
  }
  // Celui de `names` ({ id: nom }) que désigne une recherche : « régulation », « outils », « models ».
  const nameOf = (query, names) => Object.keys(names).find((id) => [id, names[id], ...(same(names[id]) || [])].some((w) => keyOf(w) === keyOf(query))) || "";

  // ── Comprendre ────────────────────────────────────────────────────────
  // Tout autre mot : au singulier, puis sans accents, puis sans trait d'union.
  function spell(word) {
    const one = word.replace(/^(?:[cdjlmnst]|qu)['’]/i, "").replace(/^(?!news$)(\p{L}{3,})s$/iu, "$1");
    return distinct([one, fold(one), one.replace(/-/g, " ")]);
  }
  // « l' », « qu' » : le début d'un mot pas encore tapé. Il ne dit rien, et une forme
  // vide répondrait partout.
  const isElision = (word) => /^(?:[cdjlmnst]|qu)['’]$/i.test(word);
  // Assez pour chercher : deux caractères, dont une lettre ou un chiffre.
  const enough = (query) => { const q = query.trim(); return q.length > 1 && /[\p{L}\p{N}]/u.test(q) && !isElision(q); };
  // Une liste de termes, tous exigés ; chaque terme est une liste de formes,
  // dont une suffit. « claude agent » : les deux mots, dans n'importe quel ordre.
  // « assurance IA » : « insurance » et « AI » répondent. Une lettre seule ne dit
  // rien ; un chiffre, si : « gemini 3 » n'est pas « gemini ».
  function understand(query) {
    const q = query.replace(/\*/g, " ").replace(/\s+/g, " ").trim(), terms = [];
    const pair = q.match(/^(.{2,}?)\s*\((.{2,})\)$/);   // « RAG (Retrieval-Augmented Generation) » : l'un ou l'autre
    if (pair) return [distinct([pair[1], pair[2], ...(same(pair[1]) || [])])];
    const rest = q.replace(/["«“]\s*([^"»”]+?)\s*["»”]/g, (_, exact) => { terms.push([exact]); return " "; });
    const said = rest.split(" ").map((w) => w.replace(/^["«“]+|["»”,;:.!?]+$/g, "")).filter((w) => (w.length > 1 && !isElision(w)) || /\d/.test(w));
    const full = said.filter((w) => !SMALL.test(fold(w))), words = full.length || terms.length ? full : said;
    for (let at = 0, n; at < words.length; at += n) {   // l'expression connue la plus longue, sinon le mot
      const known = (k) => same(words.slice(at, at + k).join(" "));
      n = [3, 2].find((k) => at + k <= words.length && known(k)) || 1;
      // Un mot seul garde ce qui est tapé à côté de ses équivalents : « GA » n'est pas que « gas ».
      const group = known(n);
      terms.push(!group ? spell(words[at]) : n > 1 ? group : distinct([...group, spell(words[at])[0]]));
    }
    return terms.length ? terms : [[q]];
  }
  // Un mot de quatre lettres au plus se cherche en début de mot : « rag » n'est
  // pas dans « storage ». Jusqu'à trois, c'est le mot entier, au pluriel près :
  // « ia » n'est pas dans « IAM ». Quelques autres aussi : « data » ne ramène pas
  // « datasette », ni « chine » « machines ». Une étoile lève cette règle, « mis* ».
  const isTiny = (form) => /^(?:[a-z\d]{1,3}|chine|coal|data|dataset|gestion|inde|india|invest|serving|water|wind)$/i.test(form);
  const isShort = (form) => /^[\p{L}\p{N}]{1,4}$/u.test(form) || isTiny(form);
  // Pendant la frappe, un mot de trois lettres sans équivalent n'est peut-être
  // pas fini : « mis » mène à « Mistral ».
  const started = (terms) => terms.map((forms) => (isTiny(forms[0]) && !forms[1] ? [forms[0] + "*"] : forms));
  // Le wiki et les idées sont en français : « ai » n'y serait que le verbe.
  const inFrench = (terms) => terms.map((forms) => (forms.includes("ia") ? forms.filter((f) => f !== "ai") : forms));

  // ── Dans un texte ─────────────────────────────────────────────────────
  function finder(terms) {
    const letter = "[\\p{L}\\p{N}]", source = (form) => {
      const word = form.replace("*", "");
      return (isShort(word) ? `(?<!${letter}${word === "ai" ? "|[jlmnt]'" : ""})` : "") + fold(word).replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + (isTiny(form) ? `s?(?!${letter})` : "");
    };
    const each = terms.map((forms) => new RegExp(forms.map(source).join("|"), "u"));
    const hits = (text) => { const t = fold(text); return each.filter((re) => re.test(t)).length; };
    return { source: terms.flat().map(source).join("|"), hits, test: (text) => hits(text) === each.length };
  }
  // Le texte en morceaux, pour surligner ce qui répond jusqu'au bout du mot :
  // les morceaux d'indice impair répondent.
  function pieces(text, find) {
    const s = String(text || "").normalize("NFC"), out = [];
    let at = 0;
    for (const m of fold(s).matchAll(new RegExp(`(?:${find.source})[\\p{L}\\p{N}]*`, "gu"))) {
      if (!m[0]) continue;
      out.push(s.slice(at, m.index), s.slice(m.index, m.index + m[0].length));
      at = m.index + m[0].length;
    }
    return [...out, s.slice(at)];
  }

  // ── Pour la base : des filtres PostgREST, encodés pour l'adresse ──────
  // Entre guillemets, la virgule, les parenthèses et les deux-points d'un texte
  // saisi ne cassent plus le filtre ; seuls \ et " s'y échappent.
  const quoted = (value) => `"${value.replace(/[\\"]/g, "\\$&")}"`;
  // % et _ sont les jokers de SQL, cherchés tels quels. L'apostrophe droite et la
  // courbe, celle que tape un iPhone, se valent : le joker « un caractère » prend
  // les deux. L'étoile, joker de PostgREST, ne s'échappe pas : `understand` l'ôte.
  const holds = (word) => "ilike." + quoted("*" + word.replace(/[\\%_]/g, "\\$&").replace(/['\u2018\u2019]/g, "_") + "*");
  // `byWord` à faux : la base ne sait pas chercher en début de mot, donc partout.
  const tests = (terms, byWord) => terms.map((forms) => forms.map((form) => {
    const word = form.replace("*", "");
    return byWord && isShort(word) ? "imatch." + quoted("\\m" + word + (isTiny(form) ? "s?\\M" : "")) : holds(word);
  }));
  const either = (list) => "or=" + encodeURIComponent(`(${list.join(",")})`);
  // Chaque terme, dans l'une ou l'autre des colonnes.
  const where = (columns, terms, byWord = true) => tests(terms, byWord).map((forms) => either(forms.flatMap((t) => columns.map((c) => `${c}.${t}`)))).join("&");
  // Un terme au moins manque dans cette colonne.
  const lacks = (column, terms, byWord = true) => either(tests(terms, byWord).map((forms) => `and(${forms.map((t) => `${column}.not.${t}`).join(",")})`));

  const api = { fold, nameOf, enough, understand, started, inFrench, finder, pieces, where, lacks };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  root.searchWords = api;
})(typeof window !== "undefined" ? window : globalThis);
