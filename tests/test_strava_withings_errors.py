"""Ce que disent strava_sync, withings_sync et steam_sync quand ça casse.

Les deux premiers sont en panne côté fournisseur et aucun correctif de code ne
les rallumera. Ce qui reste sous notre contrôle, c'est ce qu'ils racontent :

  - un message d'erreur qui contient une date en dur devient faux le jour où la
    panne est réparée, et personne ne relit un message d'erreur pour le corriger ;
  - un chemin qui rend None sans rien dire fait payer au diagnostic un
    aller-retour SQL pour distinguer « pas encore de token » de « Supabase a
    refusé la lecture », deux situations qui appellent des gestes contraires.

Aucun appel réseau : on substitue le module `requests` vu par le pipeline.

Run: python tests/test_strava_withings_errors.py
"""
import io
import re
import sys
import types
from contextlib import redirect_stdout
from pathlib import Path

# La console Windows est en cp1252 : sans ca, un caractere hors Latin-1 dans un
# libelle de check fait planter le test au print, alors qu'il est en train de reussir.
if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")

import requests  # noqa: E402

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "pipelines"))

import steam_sync  # noqa: E402
import strava_sync  # noqa: E402
import withings_sync  # noqa: E402

failures = 0


def check(name, got, expected):
    global failures
    if got != expected:
        failures += 1
        print(f"FAIL {name}\n  expected: {expected!r}\n  got:      {got!r}")
    else:
        print(f"ok   {name}")


class FakeResponse:
    """Réponse HTTP minimale : uniquement ce que les deux pipelines en lisent."""

    def __init__(self, status_code, text="", payload=None, headers=None):
        self.status_code = status_code
        self.text = text
        self.headers = headers or {}
        self._payload = payload

    def json(self):
        return self._payload

    def raise_for_status(self):
        if self.status_code >= 400:
            raise requests.HTTPError(f"HTTP {self.status_code}")


def run_with(module, thunk, **handlers):
    """Exécute `thunk` avec un faux module requests, et rend (valeur, erreur, log).

    Les exceptions sont capturées plutôt que propagées : ici le message EST le
    sujet du test, pas un effet de bord de l'échec.

    RequestException et HTTPError restent les vraies classes — les pipelines les
    attrapent par identité, un doublon les rendrait inattrapables.
    """
    fake = types.SimpleNamespace(
        RequestException=requests.RequestException,
        HTTPError=requests.HTTPError,
    )
    for verb, fn in handlers.items():
        setattr(fake, verb, fn)

    saved = module.requests
    module.requests = fake
    buf = io.StringIO()
    value, error = None, None
    try:
        with redirect_stdout(buf):
            value = thunk()
    except (Exception, SystemExit) as exc:
        error = exc
    finally:
        module.requests = saved
    return value, error, buf.getvalue()


# ── Strava : le 403 doit donner une instruction, pas un récit ────
# Corps réels renvoyés par Strava, recopiés tels quels.
APP_INACTIVE = ('{"message":"Forbidden","errors":[{"resource":"Application",'
                '"field":"Status","code":"Inactive"}]}')
SCOPE_MISSING = ('{"message":"Authorization Error","errors":[{"resource":"AccessToken",'
                 '"field":"activity:read_permission","code":"missing"}]}')


def strava_403(body):
    return run_with(
        strava_sync,
        lambda: strava_sync.strava_get("token", "/athlete/activities"),
        get=lambda *a, **k: FakeResponse(403, text=body,
                                         headers={"X-RateLimit-Usage": "3,42",
                                                  "X-RateLimit-Limit": "100,1000"}),
    )


_, err_inactive, _ = strava_403(APP_INACTIVE)
msg = str(err_inactive)
check("403 → RuntimeError", isinstance(err_inactive, RuntimeError), True)
check("le corps Strava est conservé (c'est lui qui porte le diagnostic)",
      "Inactive" in msg, True)
check("l'application désactivée nomme le portail à ouvrir",
      "strava.com/settings/api" in msg, True)
check("… et prévient qu'une ré-autorisation OAuth n'y changera rien",
      "OAuth" in msg, True)
# Le contexte date appartient à docs/architecture/pipelines.yaml : dans le
# message, il devient faux dès la réactivation de l'application.
check("aucune date en dur dans le message",
      re.search(r"20\d\d-\d\d-\d\d", msg), None)
# « les deux branches ci-dessus ne le couvraient pas » commente le code au
# lecteur au lieu de lui dire quoi faire.
check("pas de phrase auto-référentielle sur le message lui-même",
      "ci-dessus" in msg, False)
check("la piste scope reste proposée", "strava_oauth_init.py" in msg, True)
check("le quota du jour reste affiché", "3,42" in msg, True)

_, err_scope, _ = strava_403(SCOPE_MISSING)
check("403 scope : le corps nomme toujours la permission manquante",
      "activity:read_permission" in str(err_scope), True)

_, err_401, _ = run_with(
    strava_sync, lambda: strava_sync.strava_get("token", "/athlete/activities"),
    get=lambda *a, **k: FakeResponse(401, text="Unauthorized"))
check("401 → relancer l'init OAuth", "strava_oauth_init.py" in str(err_401), True)

payload, err_200, _ = run_with(
    strava_sync, lambda: strava_sync.strava_get("token", "/athlete/activities"),
    get=lambda *a, **k: FakeResponse(200, payload=[{"id": 1}]))
check("200 → payload rendu tel quel", payload, [{"id": 1}])
check("200 → pas d'erreur", err_200, None)


# ── Withings : lire le token doit dire POURQUOI il n'y en a pas ──

def withings_load(response=None, raiser=None):
    def _get(*a, **k):
        if raiser:
            raise raiser
        return response
    return run_with(
        withings_sync,
        lambda: withings_sync.load_refresh_token_from_supabase("https://x", "key"),
        get=_get)


tok, _, out = withings_load(FakeResponse(200, payload=[{"value": "tok-42"}]))
check("token en base → rendu", tok, "tok-42")
check("… et le log le dit", "user_profile" in out, True)

tok, _, out = withings_load(FakeResponse(200, payload=[]))
check("aucune ligne en base → None", tok, None)
check("… le log dit qu'aucun token n'est stocké", "aucun" in out.lower(), True)
check("… et annonce le repli sur le secret GitHub", "secret GitHub" in out, True)
check("… en rappelant qu'il n'est valable qu'une fois", "une seule fois" in out, True)

tok, _, out = withings_load(FakeResponse(200, payload=[{"value": ""}]))
check("ligne présente mais valeur vide → traitée comme absente", tok, None)
check("… avec le même log qu'un token absent", "secret GitHub" in out, True)

tok, _, out = withings_load(FakeResponse(401, text="JWT expired"))
check("lecture refusée par Supabase → None", tok, None)
check("… le log donne le code HTTP", "401" in out, True)
# Sans ça, 401 et « pas encore de token » produisaient le même silence, alors
# que l'un demande de réparer la clé et l'autre de lancer l'OAuth.
check("… et ne parle pas de repli nominal", "secret GitHub" in out, False)

tok, _, out = withings_load(raiser=requests.RequestException("DNS"))
check("erreur réseau → None", tok, None)
check("… avec un warning", "WARNING" in out, True)


import token_store  # noqa: E402
token_store.time = types.SimpleNamespace(sleep=lambda s: None)
# ── Withings : écrire le token ne doit jamais échouer en silence ──
_, err_save, out = run_with(
    withings_sync,
    lambda: withings_sync.save_refresh_token_to_supabase("https://x", "key", "tok"),
    post=lambda *a, **k: FakeResponse(204))
check("écriture acceptée → pas d'exception", err_save, None)
check("… et confirmation loggée", "user_profile" in out, True)

_, err_save, out = run_with(
    withings_sync,
    lambda: withings_sync.save_refresh_token_to_supabase("https://x", "key", "tok"),
    post=lambda *a, **k: FakeResponse(500, text="boom"))
check("écriture refusée → exception (le token vient d'être consommé)",
      isinstance(err_save, RuntimeError), True)
check("… avec le code HTTP", "500" in str(err_save), True)
check("… et le remède", "withings_oauth_init.py" in str(err_save), True)

# ── Une base absente une seconde ne coûte plus une autorisation à la main ──
def save(module, *replies):
    left = list(replies)
    def post(*a, **k):
        got = left.pop(0)
        if isinstance(got, Exception):
            raise got
        return got
    _, err, _ = run_with(module, lambda: module.save_refresh_token_to_supabase("https://x", "key", "tok"), post=post)
    return type(err).__name__, len(replies) - len(left), str(err)

for module in (withings_sync, strava_sync):
    name = module.__name__
    check(f"{name} : 503 puis coupure puis accepté → écrit en trois essais",
          save(module, FakeResponse(503), requests.ConnectionError(), FakeResponse(201))[:2], ("NoneType", 3))
    got = save(module, *[requests.Timeout()] * 4)
    check(f"{name} : trois délais dépassés → une erreur qui dit quoi faire", (got[:2], "oauth_init.py" in got[2]), (("RuntimeError", 3), True))
    check(f"{name} : un refus n'est pas rejoué", save(module, FakeResponse(401), FakeResponse(201))[:2], ("RuntimeError", 1))

# ── Withings pagine : un historique tronqué sortait vert ──
def pages(*bodies):
    asked = []
    def post(url, data, **k):
        asked.append(data.get("offset"))
        return FakeResponse(200, payload={"status": 0, "body": bodies[min(len(asked), len(bodies)) - 1]})
    body, err, _ = run_with(withings_sync, lambda: withings_sync.fetch_measurements("tok", startdate=0, enddate=9), post=post)
    return len(body["measuregrps"]) if body else None, type(err).__name__, asked

page = lambda more=0, offset=None: {"measuregrps": [{}] * 100, "more": more, "offset": offset}
check("trois pages, trois appels, tout est rendu", pages(page(1, 100), page(1, 200), page()), (300, "NoneType", [None, 100, 200]))
check("une suite sans adresse lève", pages(page(1))[1], "RuntimeError")
check("une suite qui n'avance pas aussi", pages(page(1, 100), page(1, 100))[1:], ("RuntimeError", [None, 100]))

# ── Strava : au quota, ce sont les relectures qui sautent, pas les sorties neuves ──
def strava(known, quota):
    s, asked, wrote = strava_sync, [], {}
    keep = {n: getattr(s, n) for n in ("env_required", "load_refresh_token_from_supabase", "refresh_access_token", "fetch_activity_list",
                                       "fetch_activity_detail", "map_activity", "supabase_upsert", "known_activity_ids", "DELAY_BETWEEN_DETAIL_CALLS")}
    def detail(_, ident):
        asked.append(ident)
        if len(asked) > quota:
            raise requests.HTTPError("429", response=FakeResponse(429))
        return {"id": ident}
    s.env_required, s.load_refresh_token_from_supabase, s.refresh_access_token = lambda n: n, lambda *a: "t", lambda *a: ("a", "t")
    s.fetch_activity_list, s.fetch_activity_detail = lambda *a: [{"id": i} for i in range(1, 6)], detail
    s.map_activity, s.supabase_upsert = lambda d: d, lambda u, k, table, rows, *a: wrote.update({table: len(rows)})
    s.known_activity_ids, s.DELAY_BETWEEN_DETAIL_CALLS = lambda *a: set(known), 0
    try:
        _, err, _ = run_with(s, s.sync)
    finally:
        for n, v in keep.items():
            setattr(s, n, v)
    return asked, wrote.get("strava_activities"), type(err).__name__

check("les absentes d'abord ; quota sur des relectures : vert", strava({1, 2, 3}, 3), ([4, 5, 1, 2], 3, "NoneType"))
check("quota sur des sorties neuves : ce qui est lu est écrit, puis rouge", strava({1}, 2), ([2, 3, 4], 2, "SystemExit"))

# ── Refaire l'autorisation : la collecte lit la base avant le secret GitHub. Sans la
# ligne qui efface l'ancien jeton, la relance échoue alors que le nouveau est bon.
for source in ("withings", "strava"):
    steps = (Path(__file__).resolve().parents[1] / "scripts" / f"{source}_oauth_init.py").read_text(encoding="utf-8")
    shown, erase, restart = steps.find("_REFRESH_TOKEN={refresh_token}"), steps.find(f"delete from user_profile where key = '{source}_refresh_token';"), steps.find("gh workflow run")
    check(f"{source} : après le nouveau jeton, le script fait effacer l'ancien avant de relancer", 0 < shown < erase and (restart < 0 or erase < restart), True)

_, err_read, log_read = run_with(steam_sync,
    lambda: steam_sync.sb_get("https://x", "key", "steam_games_snapshot"),
    get=lambda *a, **k: FakeResponse(503, text="indisponible"))
check("Steam : une lecture refusée arrête le passage, au lieu d'une journée sans jeu", isinstance(err_read, SystemExit), True)
check("… avec la table et le code HTTP", "steam_games_snapshot" in log_read and "503" in log_read, True)

# ── Steam : la table des succès reste vide sans que rien n'échoue. Le journal dit pourquoi.
played = [{"appid": 1, "name": "Un"}, {"appid": 2, "name": "Deux"}, {"appid": 3, "name": "Trois"}]
answers = {1: FakeResponse(403, payload={"playerstats": {"error": "Profile is not public", "success": False}}),
           2: FakeResponse(403, payload={"playerstats": {"error": "Profile is not public", "success": False}}),
           3: FakeResponse(400, payload={"playerstats": {"error": "Requested app has no stats", "success": False}})}
_sleep, steam_sync.time.sleep = steam_sync.time.sleep, lambda s: None
# Trois 503 de suite donnaient une bibliothèque vide, donc un jour sans relevé, au vert.
for title, reply, word in (("Steam en panne", FakeResponse(503), "5xx"),
                           ("bibliothèque vide", FakeResponse(200, payload={"response": {}}), "profil privé")):
    _, err_lib, log_lib = run_with(steam_sync, lambda: steam_sync.sync_library("key", "id", "https://x", "key", False),
                                   get=lambda *a, _r=reply, **k: _r)
    check(f"{title} : passage rouge, cause nommée", (type(err_lib).__name__, word in log_lib), ("SystemExit", True))
steam_sync.time.sleep = _sleep
saved_get, saved_pause = steam_sync.sb_get, steam_sync.DELAY_BETWEEN_REQUESTS
steam_sync.sb_get, steam_sync.DELAY_BETWEEN_REQUESTS = lambda *a, **k: played, 0
_, err_steam, log_steam = run_with(steam_sync,
    lambda: steam_sync.sync_achievements("key", "id", "https://x", "key", False),
    get=lambda url, params, timeout: answers[params["appid"]])
steam_sync.sb_get, steam_sync.DELAY_BETWEEN_REQUESTS = saved_get, saved_pause
check("succès refusés : le passage continue", err_steam, None)
check("… chaque raison de Steam est comptée",
      [line for line in log_steam.splitlines() if "without an answer" in line],
      ["[achievements] 2 games without an answer: Profile is not public",
       "[achievements] 1 games without an answer: Requested app has no stats"])

print()
if failures:
    print(f"{failures} test(s) en échec")
    sys.exit(1)
print("tous les tests passent")
