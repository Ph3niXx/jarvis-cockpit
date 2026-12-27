// cockpit/lib/auth.js
// Connexion Google. L'application n'est pas montée tant qu'il n'y a pas de
// session valide. L'écran de connexion reprend l'écran d'attente (.boot, dans
// cockpit/shell.css) : le thème est déjà posé par lib/theme.js.
(function(){
  const GOOGLE = '<svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M22.5 12.27c0-.77-.07-1.51-.2-2.22h-10.3v4.21h5.89a5.04 5.04 0 0 1-2.19 3.31v2.75h3.54c2.07-1.91 3.26-4.72 3.26-8.05z"/><path d="M12 23c2.95 0 5.43-.98 7.24-2.65l-3.54-2.75c-.98.66-2.24 1.05-3.7 1.05-2.85 0-5.26-1.92-6.12-4.5H2.23v2.84A10.99 10.99 0 0 0 12 23z"/><path d="M5.88 14.15a6.6 6.6 0 0 1 0-4.3V7.01H2.23a11 11 0 0 0 0 9.98l3.65-2.84z"/><path d="M12 5.34c1.6 0 3.05.55 4.19 1.63l3.14-3.14A10.98 10.98 0 0 0 12 1a10.99 10.99 0 0 0-9.77 6.01l3.65 2.84C6.74 7.27 9.15 5.34 12 5.34z"/></svg>';

  // Deux pages d'entrée : le cockpit et la médiathèque (<html data-app>).
  const APP = document.documentElement.dataset.app === "mediatheque"
    ? { open: "Ouvrir la médiathèque", soon: "La médiathèque s'ouvrira toute seule" } : { open: "Ouvrir le cockpit", soon: "Le cockpit s'ouvrira tout seul" };

  // Retour de Google sans session : l'adresse dit pourquoi, et supabase-js ne le
  // répète pas. Lu ici, avant que quiconque ne touche à l'adresse.
  const back = new URLSearchParams(/error/.test(location.hash) ? location.hash.slice(1) : location.search), refusal = back.get("error_code") || back.get("error") || "";
  const REFUSED = !refusal ? "" : /signup_disabled|user_banned/.test(refusal) || /not allowed/i.test(back.get("error_description") || "")
    ? "Ce compte Google n'est pas autorisé. Choisis-en un autre." : "La connexion a échoué. Réessaie.";

  // L'icône de la page d'entrée.
  const logo = () => {
    const icon = document.querySelector('link[rel="icon"]');
    return icon ? '<img class="boot-logo" alt="" width="72" height="72" src="' + icon.getAttribute("href") + '">' : "";
  };

  // `offline` : une session existe peut-être, mais le réseau ne répond pas pour la
  // vérifier. Demander de se connecter serait faux ; on propose de réessayer.
  function makeOverlay(offline){
    const o = document.createElement("div");
    o.id = "login-overlay";
    o.className = "boot";
    if (offline) {
      o.innerHTML = '<main class="boot-box">' + logo()
        + '<h1 class="u-title">' + (navigator.onLine === false ? "Pas de réseau" : "Le réseau n'a pas répondu") + '</h1>'
        + '<p>Ta session ne peut pas être vérifiée. ' + APP.soon + ' dès que la connexion revient.</p>'
        + '<button type="button" class="u-btn is-solid"><span class="u-btn-text">Réessayer</span></button></main>';
      document.body.appendChild(o);
      o.querySelector("button").onclick = () => location.reload();
      window.addEventListener("online", () => { if (o.isConnected) location.reload(); });
      return;
    }
    o.innerHTML = '<main class="boot-box">' + logo()
      + '<h1 class="u-title">' + APP.open + '</h1>'
      + '<p>Cet espace est privé. Connecte-toi avec le compte Google autorisé.</p>'
      + '<button id="login-btn" type="button" class="u-btn is-solid">' + GOOGLE + '<span class="u-btn-text">Se connecter avec Google</span></button>'
      + '<p id="login-msg" class="u-note" role="alert"></p></main>';
    document.body.appendChild(o);
    o.querySelector("#login-msg").textContent = REFUSED;
    o.querySelector("#login-btn").onclick = handleLogin;
  }

  async function handleLogin(){
    const btn = document.getElementById("login-btn");
    btn.disabled = true;
    const { error } = await window.sb.client.auth.signInWithOAuth({
      provider: "google",
      // Après un refus, Google redemande quel compte prendre au lieu de rendre le même.
      options: { redirectTo: window.location.origin + window.location.pathname, ...(REFUSED ? { queryParams: { prompt: "select_account" } } : null) },
    });
    if (error) {
      btn.disabled = false;
      const msg = document.getElementById("login-msg");
      if (msg) msg.textContent = "La connexion a échoué. Réessaie.";
      console.error("[auth]", error.message);
    }
  }

  // Cet appareil seulement : l'autre garde sa session. Sans réseau, rien ne change.
  async function handleLogout(){
    const { error } = await window.sb.client.auth.signOut({ scope: "local" });
    if (error) throw error;
    location.reload();
  }

  function hideOverlay(){
    const o = document.getElementById("login-overlay");
    if (o) o.remove();
  }

  // Returns a Promise that resolves with the Supabase session once the user
  // is authenticated. L'écran de connexion n'apparaît que s'il n'y a vraiment
  // pas de session : posé d'office, il clignotait à chaque ouverture, le temps
  // de renouveler le jeton.
  async function waitForAuth(){
    let session = null, error = null;
    // Jeton expiré et réseau muet : supabase-js insiste une vingtaine de secondes
    // avant de répondre. On n'attend pas sa réponse pour le dire.
    const late = setTimeout(() => { if (!document.getElementById("login-overlay")) makeOverlay(true); }, navigator.onLine === false ? 800 : 6000);
    try {
      const res = await window.sb.client.auth.getSession();
      session = res.data && res.data.session;
      error = res.error;
    } catch (e) { error = e; }
    clearTimeout(late);
    if (session) {
      window.sb.setSession(session);
      hideOverlay();
      wireAuthWatcher();
      return session;
    }
    const offline = navigator.onLine === false || !!(error && error.name === "AuthRetryableFetchError");
    if (!offline) hideOverlay();
    if (!document.getElementById("login-overlay")) makeOverlay(offline);
    // Le réseau peut revenir sans événement « online » (4G sans débit, portail captif), et supabase-js
    // garde une minute l'échec de son dernier renouvellement : tant que l'écran d'attente est là,
    // on redemande la session toutes les cinq secondes. Un succès émet TOKEN_REFRESHED, plus bas.
    let asking = false;
    const again = offline ? setInterval(async () => {
      if (asking || navigator.onLine === false) return;
      asking = true;
      try {
        window.sb.client.auth.lastRefreshFailure = null;
        const { data, error } = await window.sb.client.auth.getSession();
        if (!(data && data.session) && !(error && error.name === "AuthRetryableFetchError")) location.reload();   // session perdue : l'écran de connexion
      } catch (e) {}
      asking = false;
    }, 5000) : 0;
    return new Promise((resolve) => {
      const sub = window.sb.client.auth.onAuthStateChange((event, sess) => {
        if ((event === "SIGNED_IN" || event === "TOKEN_REFRESHED") && sess) {
          clearInterval(again);
          window.sb.setSession(sess);
          hideOverlay();
          wireAuthWatcher();
          sub?.data?.subscription?.unsubscribe?.();
          resolve(sess);
        }
      });
    });
  }

  let watcherWired = false;
  function wireAuthWatcher(){
    if (watcherWired) return;
    watcherWired = true;
    // Keep the token fresh; log out → reload.
    window.sb.client.auth.onAuthStateChange((event, sess) => {
      if ((event === "TOKEN_REFRESHED" || event === "SIGNED_IN" || event === "USER_UPDATED") && sess) window.sb.setSession(sess);
      if (event === "SIGNED_OUT") location.reload();
    });
    // Retour de veille, d'arrière-plan ou de coupure réseau : le minuteur de
    // supabase-js a pu dormir et le jeton expirer. On redemande la session
    // tout de suite, avant que l'onglet affiché ne relance ses requêtes
    // (chaque appel vérifie de toute façon son jeton, cf. lib/supabase.js).
    const wake = () => {
      if (document.visibilityState !== "visible") return;
      try { window.sb.freshHeaders && window.sb.freshHeaders().catch(() => {}); } catch {}
    };
    document.addEventListener("visibilitychange", wake);
    window.addEventListener("online", wake);
    window.addEventListener("pageshow", wake);
  }

  window.cockpitAuth = { waitForAuth, handleLogout };
})();
