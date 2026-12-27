// cockpit/lib/supabase.js
// Supabase client + REST wrapper (JWT attached after auth).
// Loaded as a classic script (not type="module") to be compatible with Babel standalone.
(function(){
  const SUPABASE_URL = "https://mrmgptqpflzyavdfqwwv.supabase.co";
  const SUPABASE_KEY = "sb_publishable_EvHJAk2BOwXN23stOddXQQ_AAzbKw5e";

  // ── Helpers purs (testés sous node : tests/test_supabase_fetch.mjs) ──────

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

  const pure = { SUPABASE_URL, jwtExpiryMs, needsRefresh, isProjectApi, withAuthHeaders, carriesProjectKey };
  if (typeof module !== "undefined" && module.exports) module.exports = pure;
  if (typeof window === "undefined") return;

  if (!window.supabase || !window.supabase.createClient) {
    console.error("[supabase] supabase-js not loaded before lib/supabase.js");
    return;
  }
  const nativeFetch = window.fetch.bind(window);
  // supabase-js n'abandonne jamais une demande restée sans réponse (réseau sans débit) : son
  // renouvellement retiendrait alors tous les appels, qui attendent le jeton. Quinze secondes par essai.
  const canTime = typeof AbortSignal !== "undefined" && !!AbortSignal.timeout;
  const authFetch = (input, init) => nativeFetch(input, canTime && !(init && init.signal) ? Object.assign({}, init, { signal: AbortSignal.timeout(15000) }) : init);
  const client = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY, { global: { fetch: authFetch } });

  // Les en-têtes, récrits à la connexion et à chaque jeton renouvelé.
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
    if ((window.navigator && window.navigator.onLine === false) || !needsRefresh(currentToken(), Date.now())) return headers;   // sans réseau, l'insistance de supabase-js retiendrait l'écran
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
          // Un 401 vient du serveur : le réseau répond. supabase-js garde pourtant une minute l'échec
          // de son dernier renouvellement et le rend sans rien demander ; on l'oublie avant d'insister.
          try { client.auth.lastRefreshFailure = null; } catch (e) {}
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

  // Une base qui accepte l'appel sans jamais répondre, lecture ou enregistrement :
  // l'onglet le dit au bout de trente secondes, et propose de réessayer.
  const inTime = (init) => Object.assign(typeof AbortSignal !== "undefined" && AbortSignal.timeout ? { signal: AbortSignal.timeout(30000) } : {}, init);
  async function fetchJSON(url){
    const r = await authedFetch(url, inTime());
    if (!r.ok) throw new Error(String(r.status));
    return r.json();
  }
  async function postJSON(url, body){
    const r = await authedFetch(url, inTime({
      method: "POST",
      headers: { "Content-Type": "application/json", "Prefer": "return=representation" },
      body: JSON.stringify(body),
    }));
    if (!r.ok) throw new Error(String(r.status));
    return r.json();
  }

  // Écrit dans une table et rend les lignes qu'elle tient ensuite. Il faut les
  // demander : une modification qui ne trouve aucune ligne (supprimée sur un
  // autre appareil, refusée par une règle) répond 200 comme les autres et
  // passerait pour un succès. `&select=id` allège la réponse quand la ligne ne
  // sert pas.
  async function write(method, path, body, prefer){
    const what = method + " " + path.split("?")[0];
    const r = await authedFetch(SUPABASE_URL + "/rest/v1/" + path, inTime({
      method,
      headers: { "Content-Type": "application/json", "Prefer": (prefer ? prefer + "," : "") + "return=representation" },
      body: body === undefined ? undefined : JSON.stringify(body),
    }));
    if (!r.ok) throw new Error(what + " " + r.status);
    const text = await r.text(), rows = text ? [].concat(JSON.parse(text)) : [];
    if (method === "PATCH" && !rows.length) throw Object.assign(new Error(what + " : aucune ligne"), { empty: true });
    return rows;
  }

  // Une lecture : sb.query("articles", "fetch_date=eq.2026-12-01&order=id.desc&limit=20").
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
    write,
    query,
    rpc,
    get headers(){ return headers; },
    freshHeaders,
    fetch: authedFetch,
  };
})();
