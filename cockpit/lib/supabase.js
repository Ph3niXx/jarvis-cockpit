// cockpit/lib/supabase.js
// Supabase client + REST wrapper (JWT attached after auth).
// Loaded as a classic script (not type="module") to be compatible with Babel standalone.
(function(){
  const SUPABASE_URL = "https://mrmgptqpflzyavdfqwwv.supabase.co";
  const SUPABASE_KEY = "sb_publishable_EvHJAk2BOwXN23stOddXQQ_AAzbKw5e";

  // ── Helpers purs (testés sous node : tests/test_supabase_fetch.mjs) ──────

  // Valeur entre guillemets pour un filtre PostgREST (or=(...), in.(...)) :
  // la virgule, les parenthèses, le point et les deux-points d'un texte saisi
  // ne cassent plus la grammaire du filtre. Entre guillemets, PostgREST ne
  // reconnaît qu'une séquence : la barre oblique inverse devant n'importe quel
  // caractère. On en préfixe donc \ et ".
  function pgrstQuote(value){
    return '"' + String(value == null ? "" : value).replace(/[\\"]/g, "\\$&") + '"';
  }

  // Texte saisi, nettoyé : `*` est le joker de PostgREST (traduit en %) et ne
  // peut pas être échappé, on le remplace par un espace.
  function cleanTerm(term){
    return String(term == null ? "" : term).replace(/\*/g, " ").replace(/\s+/g, " ").trim();
  }

  // Motif ilike « contient ». % et _ sont des jokers SQL : préfixés d'une
  // barre oblique inverse (caractère d'échappement par défaut de LIKE), ils
  // sont cherchés tels quels.
  function ilikeContains(term){
    return "*" + cleanTerm(term).replace(/[\\%_]/g, "\\$&") + "*";
  }

  // Paramètre complet « or=(col1.ilike."*x*",col2.ilike."*x*") », encodé pour
  // l'URL. null si le texte utile fait moins de `min` caractères (défaut 1) :
  // un motif vide correspondrait à toute la table.
  function ilikeOr(columns, term, min){
    const cleaned = cleanTerm(term);
    if (!Array.isArray(columns) || !columns.length || cleaned.length < (min || 1)) return null;
    const pattern = pgrstQuote(ilikeContains(cleaned));
    return "or=" + encodeURIComponent("(" + columns.map((c) => c + ".ilike." + pattern).join(",") + ")");
  }

  // Échéance d'un jeton JWT en millisecondes ; 0 si le jeton est illisible
  // (clé publique, jeton factice du banc de rendu...).
  function jwtExpiryMs(token){
    try {
      const part = String(token || "").split(".")[1];
      if (!part) return 0;
      const b64 = part.replace(/-/g, "+").replace(/_/g, "/");
      const json = JSON.parse(atob(b64 + "===".slice((b64.length + 3) % 4)));
      return typeof json.exp === "number" ? json.exp * 1000 : 0;
    } catch (e) { return 0; }
  }

  // Faut-il redemander la session avant d'envoyer ce jeton ? Oui s'il est
  // illisible ou s'il expire dans moins de `marginMs` (une minute par défaut).
  function needsRefresh(token, nowMs, marginMs){
    const exp = jwtExpiryMs(token);
    return !exp || exp - nowMs < (marginMs == null ? 60000 : marginMs);
  }

  // L'appel vise-t-il l'API de données du projet (tables ou fonctions) ?
  // L'authentification (/auth/v1/) n'en fait pas partie : elle sert justement
  // à renouveler le jeton.
  function isProjectApi(url){
    const u = String(url || "");
    return u.startsWith(SUPABASE_URL + "/rest/v1/") || u.startsWith(SUPABASE_URL + "/functions/v1/");
  }

  // Remplace la clé et le jeton dans des en-têtes donnés sous n'importe quelle
  // forme (objet simple, Headers, tableau de paires), sans toucher aux autres.
  function withAuthHeaders(given, auth){
    if (given && typeof Headers !== "undefined" && (given instanceof Headers || Array.isArray(given))) {
      const h = new Headers(given);
      h.set("apikey", auth.apikey);
      h.set("Authorization", auth.Authorization);
      return h;
    }
    const out = Object.assign({}, given || {});
    Object.keys(out).forEach((k) => {
      const l = k.toLowerCase();
      if (l === "authorization" || l === "apikey") delete out[k];
    });
    out.apikey = auth.apikey;
    out.Authorization = auth.Authorization;
    return out;
  }

  // Les en-têtes portent-ils la clé de ce projet ? C'est la signature des
  // appels construits à partir de window.sb.headers.
  function carriesProjectKey(given){
    if (!given) return false;
    if (typeof Headers !== "undefined" && given instanceof Headers) return given.get("apikey") === SUPABASE_KEY;
    if (Array.isArray(given)) return given.some((p) => p && String(p[0]).toLowerCase() === "apikey" && p[1] === SUPABASE_KEY);
    return Object.keys(given).some((k) => k.toLowerCase() === "apikey" && given[k] === SUPABASE_KEY);
  }

  const pure = { SUPABASE_URL, pgrstQuote, ilikeContains, ilikeOr, jwtExpiryMs, needsRefresh, isProjectApi, withAuthHeaders, carriesProjectKey };
  if (typeof module !== "undefined" && module.exports) module.exports = pure;
  if (typeof window === "undefined") return;

  if (!window.supabase || !window.supabase.createClient) {
    console.error("[supabase] supabase-js not loaded before lib/supabase.js");
    return;
  }
  const client = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY);
  const nativeFetch = window.fetch.bind(window);

  // Mutable headers — rewritten after login / token refresh.
  let headers = { apikey: SUPABASE_KEY, Authorization: "Bearer " + SUPABASE_KEY };
  function setSession(session){
    const token = session?.access_token || SUPABASE_KEY;
    headers = { apikey: SUPABASE_KEY, Authorization: "Bearer " + token };
  }
  const currentToken = () => String(headers.Authorization || "").replace(/^Bearer\s+/i, "");

  // Le jeton (1 h) est renouvelé par un minuteur de supabase-js qui dort
  // quand l'onglet est en arrière-plan ou le PC en veille : au retour,
  // `headers` peut porter un jeton expiré (401 UNAUTHORIZED_ASYMMETRIC_JWT).
  // getSession() renouvelle la session si elle expire, avant de la rendre.
  // Tant que le jeton vaut encore plus d'une minute, on ne la redemande pas ;
  // les appels simultanés partagent la même demande.
  let pendingSession = null;
  async function freshHeaders(){
    if (!needsRefresh(currentToken(), Date.now())) return headers;
    if (!pendingSession) {
      pendingSession = (async () => {
        try {
          const { data } = await client.auth.getSession();
          if (data && data.session) setSession(data.session);
        } catch (e) {
          console.warn("[supabase] getSession", e && e.message);
        } finally {
          pendingSession = null;
        }
      })();
    }
    await pendingSession;
    return headers;
  }

  // Après un 401 malgré un jeton jugé valide (horloge décalée, session
  // révoquée) : renouvellement forcé. Une rafale de 401 simultanés partage le
  // même renouvellement, gardé cinq secondes.
  let forcing = null;
  function forceRefresh(){
    if (!forcing) {
      forcing = (async () => {
        try {
          const { data } = await client.auth.refreshSession();
          if (data && data.session) setSession(data.session);
        } catch (e) {
          console.warn("[supabase] refreshSession", e && e.message);
        }
        return headers;
      })();
      forcing.then(() => setTimeout(() => { forcing = null; }, 5000));
    }
    return forcing;
  }

  // Tout appel à l'API du projet passe par ici : en-têtes frais, puis un seul
  // nouvel essai si le serveur répond 401 avec un jeton d'utilisateur. Un 401
  // est un refus d'authentification : la requête n'a pas été exécutée, la
  // rejouer ne crée pas de doublon.
  async function authedFetch(url, init){
    const opts = init || {};
    const h1 = await freshHeaders();
    let res = await nativeFetch(url, Object.assign({}, opts, { headers: withAuthHeaders(opts.headers, h1) }));
    if (res.status === 401 && h1.Authorization !== "Bearer " + SUPABASE_KEY) {
      const h2 = await forceRefresh();
      if (h2.Authorization !== h1.Authorization) {
        res = await nativeFetch(url, Object.assign({}, opts, { headers: withAuthHeaders(opts.headers, h2) }));
      }
    }
    return res;
  }

  // Les onglets qui appellent fetch() eux-mêmes avec { ...window.sb.headers }
  // passent aussi par authedFetch : seuls sont concernés les appels vers
  // l'API de ce projet qui portent sa clé. Tout le reste (TMDB, AniList,
  // fichiers du site) part tel quel. supabase-js n'est pas concerné : il a
  // capturé le fetch d'origine à sa création, plus haut.
  window.fetch = function cockpitFetch(input, init){
    try {
      const url = typeof input === "string" ? input
        : (input && typeof URL !== "undefined" && input instanceof URL) ? input.href : null;
      if (url && isProjectApi(url) && carriesProjectKey(init && init.headers)) return authedFetch(url, init);
    } catch (e) { /* en cas de doute, appel d'origine */ }
    return nativeFetch(input, init);
  };

  async function fetchJSON(url){
    const r = await authedFetch(url, {});
    if (!r.ok) throw new Error(String(r.status));
    return r.json();
  }
  async function postJSON(url, body){
    const r = await authedFetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json", "Prefer": "return=representation" },
      body: JSON.stringify(body),
    });
    if (!r.ok) throw new Error(String(r.status));
    return r.json();
  }
  async function patchJSON(url, body){
    return authedFetch(url, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
  }
  async function deleteRequest(url){
    return authedFetch(url, { method: "DELETE" });
  }

  // Thin query wrapper: sb.query("articles", "fetch_date=eq.2026-04-19&order=id.desc&limit=20")
  async function query(table, qs){
    const url = SUPABASE_URL + "/rest/v1/" + table + (qs ? (qs.startsWith("?") ? qs : "?" + qs) : "");
    return fetchJSON(url);
  }
  async function rpc(fn, args){
    return postJSON(SUPABASE_URL + "/rest/v1/rpc/" + fn, args || {});
  }

  window.SUPABASE_URL = SUPABASE_URL;
  window.SUPABASE_KEY = SUPABASE_KEY;
  window.sb = {
    client,
    setSession,
    fetchJSON,
    postJSON,
    patchJSON,
    deleteRequest,
    query,
    rpc,
    get headers(){ return headers; },
    freshHeaders,
    fetch: authedFetch,
    ilikeOr,
    pgrstQuote,
  };
  // Legacy aliases (to be dropped in Phase 6).
  window.fetchJSON = fetchJSON;
  window.postJSON = postJSON;
  window.patchJSON = patchJSON;
})();
