"""Fiches du wiki écrites chaque jour par Gemini, au format des fiches existantes.

L'analyse hebdo Claude qui rédigeait les fiches est retirée (ADR-58) : depuis,
un concept détecté entrait au wiki avec un extrait vide (QLoRA, Smart grid,
LLMOps, Red teaming au 2026-11-24). L'étape quotidienne en écrit au plus trois.

Ce fichier verrouille : le prompt ne porte que des slugs et des noms de concepts
(aucune donnée personnelle ne part sur le palier gratuit de Gemini), la réponse
est filtrée (slug demandé, trois niveaux, concepts liés pris dans le glossaire,
texte brut borné), et l'écriture ne vise que les lignes encore sans fiche.

Aucun accès réseau : google.genai, feedparser et requests sont neutralisés.

Run: python tests/test_main_wiki.py
"""
import contextlib
import inspect
import io
import json
import os
import sys
import types
from pathlib import Path

if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")

for var in ("GEMINI_API_KEY", "SUPABASE_URL", "SUPABASE_SERVICE_KEY"):
    os.environ.setdefault(var, "test")

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

if "google" not in sys.modules:
    google = types.ModuleType("google")
    genai = types.ModuleType("google.genai")
    genai.Client = object
    genai_types = types.ModuleType("google.genai.types")
    genai.types = genai_types
    google.genai = genai
    sys.modules["google"] = google
    sys.modules["google.genai"] = genai
    sys.modules["google.genai.types"] = genai_types

if "feedparser" not in sys.modules:
    feedparser = types.ModuleType("feedparser")
    feedparser.parse = lambda *a, **k: None
    sys.modules["feedparser"] = feedparser

import main  # noqa: E402

main.ANNOTATE = False

failures = 0


def check(name, got, expected):
    global failures
    if got != expected:
        print(f"  FAIL {name}\n       attendu: {expected!r}\n       obtenu : {got!r}")
        failures += 1
    else:
        print(f"  ok   {name}")


TODO = [{"slug": "qlora", "name": "QLoRA"},
        {"slug": "smart-grid", "name": "Smart grid"}]
KNOWN = [{"slug": "qlora", "name": "QLoRA"},
         {"slug": "smart-grid", "name": "Smart grid"},
         {"slug": "lora-low-rank-adaptation", "name": "LoRA (Low-Rank Adaptation)"},
         {"slug": "quantisation", "name": "Quantisation"},
         {"slug": "fine-tuning", "name": "Fine-tuning"}]
KNOWN_SLUGS = {k["slug"] for k in KNOWN}

print("-- prompt : des concepts, rien d'autre")

prompt = main.build_wiki_prompt(
    [{**TODO[0], "sources": ["https://prive.example/1"], "mention_count": 7}], KNOWN)
check("le concept a rediger est dans le prompt", "- qlora : QLoRA" in prompt, True)
check("les slugs du glossaire aussi", "- lora-low-rank-adaptation : LoRA (Low-Rank Adaptation)" in prompt, True)
check("les autres champs de la ligne ne partent pas (sources, compteurs)",
      ("prive.example" in prompt, "mention_count" in prompt), (False, False))
check("les trois niveaux du format existant sont demandes",
      all(k in prompt for k in ("summary_beginner", "summary_intermediate", "summary_advanced",
                                "related_concepts")), True)
src = inspect.getsource(main.write_wiki_fiches) + inspect.getsource(main.build_wiki_prompt)
check("l'etape ne lit ni le profil ni le radar",
      ("user_profile" in src, "skill_radar" in src), (False, False))


def fiche(slug="qlora", **over):
    base = {"slug": slug,
            "summary_beginner": "QLoRA permet d'adapter un grand modèle sur une seule carte graphique.",
            "summary_intermediate": "QLoRA quantifie le modèle de base en 4 bits et entraîne des adaptateurs LoRA.",
            "summary_advanced": "QLoRA combine NF4, double quantification et optimiseurs paginés.",
            "related_concepts": ["lora-low-rank-adaptation", "quantisation"]}
    base.update(over)
    return base


print("-- lecture de la reponse")

got = main.parse_wiki_fiches(json.dumps([fiche(), fiche("smart-grid")]), TODO, KNOWN_SLUGS)
check("deux fiches valides => deux fiches", [f["slug"] for f in got], ["qlora", "smart-grid"])
check("au format de la table (3 niveaux + concepts lies)", sorted(got[0]),
      ["related_concepts", "slug", "summary_advanced", "summary_beginner", "summary_intermediate"])
check("des backticks autour sont toleres",
      len(main.parse_wiki_fiches("```json\n" + json.dumps([fiche()]) + "\n```", TODO, KNOWN_SLUGS)), 1)
check("un objet {fiches: [...]} est tolere",
      len(main.parse_wiki_fiches(json.dumps({"fiches": [fiche()]}), TODO, KNOWN_SLUGS)), 1)
check("JSON invalide => rien", main.parse_wiki_fiches("je ne peux pas", TODO, KNOWN_SLUGS), [])
check("reponse vide => rien", main.parse_wiki_fiches(None, TODO, KNOWN_SLUGS), [])
check("un slug non demande est jete",
      main.parse_wiki_fiches(json.dumps([fiche("rag-invente")]), TODO, KNOWN_SLUGS), [])
check("a defaut de slug, le nom exact retrouve le concept",
      [f["slug"] for f in main.parse_wiki_fiches(
          json.dumps([{**fiche(), "slug": "", "name": "Smart Grid"}]), TODO, KNOWN_SLUGS)],
      ["smart-grid"])
check("un niveau manquant => fiche jetee (jamais de fiche a moitie)",
      main.parse_wiki_fiches(json.dumps([fiche(summary_advanced="")]), TODO, KNOWN_SLUGS), [])
check("un doublon de slug ne compte qu'une fois",
      len(main.parse_wiki_fiches(json.dumps([fiche(), fiche()]), TODO, KNOWN_SLUGS)), 1)

f = main.parse_wiki_fiches(json.dumps([fiche(
    summary_beginner="<b>QLoRA</b> adapte   un modèle.<script>x</script>",
    related_concepts=["quantisation", "invente", "qlora", "quantisation", 42,
                      "fine-tuning", "smart-grid", "lora-low-rank-adaptation"])]), TODO, KNOWN_SLUGS)[0]
check("les balises sont retirees, les espaces replies", f["summary_beginner"], "QLoRA adapte un modèle. x")
check("concepts lies : du glossaire, sans lui-meme, sans doublon, 5 au plus",
      f["related_concepts"], ["quantisation", "fine-tuning", "smart-grid", "lora-low-rank-adaptation"])

long_text = "Une phrase complète. " * 80
cut = main.clean_fiche_text(long_text, 700)
check("un texte trop long est coupe a la fin d'une phrase", (len(cut) <= 700, cut.endswith(".")), (True, True))

print("-- ecriture : seulement les concepts encore sans fiche")


class FakeResp:
    def __init__(self, status=200, payload=None):
        self.status_code, self._payload, self.text = status, payload, ""
        self.ok = status < 400

    def json(self):
        return self._payload

    def raise_for_status(self):
        if self.status_code >= 400:
            raise RuntimeError(f"HTTP {self.status_code}")


class FakeRequests:
    def __init__(self, route):
        self.route, self.calls = route, []

    def _do(self, method, url, **kw):
        path = url.split("/rest/v1/")[-1]
        self.calls.append((method, path, kw))
        return self.route(method, path, kw)

    def get(self, url, **kw):
        return self._do("GET", url, **kw)

    def patch(self, url, **kw):
        return self._do("PATCH", url, **kw)

    def post(self, url, **kw):
        return self._do("POST", url, **kw)


def route(method, path, kw):
    if method == "GET":
        params = kw.get("params") or {}
        return FakeResp(200, TODO if "or" in params else KNOWN)
    if method == "PATCH":
        slug = kw["params"]["slug"][3:]
        return FakeResp(200, [{"slug": slug}] if slug == "qlora" else [])
    return FakeResp(201)


prompts = []


def fake_call(prompt, **kw):
    prompts.append((prompt, kw))
    return types.SimpleNamespace(text=json.dumps([fiche(), fiche("smart-grid")]))


saved_req, saved_call = main.requests, main.call_gemini
fake = FakeRequests(route)
main.requests, main.call_gemini = fake, fake_call
try:
    with contextlib.redirect_stdout(io.StringIO()):
        written, missing = main.write_wiki_fiches()
finally:
    main.requests, main.call_gemini = saved_req, saved_call

first_get = fake.calls[0][2]["params"]
check("la selection vise les concepts sans fiche, au plus 3",
      (first_get["or"], first_get["limit"]), ("(summary_beginner.is.null,summary_beginner.eq.)", 3))
check("un seul appel Gemini, en JSON, etape wiki_fiches",
      [(kw.get("step"), kw.get("json_output")) for _, kw in prompts], [("wiki_fiches", True)])
patches = [c for c in fake.calls if c[0] == "PATCH"]
check("chaque ecriture ne vise que la ligne encore vide",
      {p[2]["params"]["or"] for p in patches}, {"(summary_beginner.is.null,summary_beginner.eq.)"})
check("... et n'ecrit que les colonnes de la fiche",
      sorted(patches[0][2]["json"]),
      ["related_concepts", "summary_advanced", "summary_beginner", "summary_intermediate", "updated_at"])
check("une fiche redigee entre-temps n'est pas comptee comme ecrite", written, ["qlora"])
check("... ni comme manquante (Gemini l'a bien rendue)", missing, [])

fake = FakeRequests(lambda m, p, kw: FakeResp(200, []))
main.requests, main.call_gemini = fake, saved_call
try:
    with contextlib.redirect_stdout(io.StringIO()):
        result = main.write_wiki_fiches()
finally:
    main.requests = saved_req
check("tout est redige => aucun appel Gemini, rien a faire", (result, len(fake.calls)), (([], []), 1))


def partial_call(prompt, **kw):
    return types.SimpleNamespace(text=json.dumps([fiche()]))


fake = FakeRequests(route)
main.requests, main.call_gemini = fake, partial_call
try:
    with contextlib.redirect_stdout(io.StringIO()):
        written, missing = main.write_wiki_fiches()
finally:
    main.requests, main.call_gemini = saved_req, saved_call
check("reponse partielle => le concept oublie est dit manquant", (written, missing), (["qlora"], ["smart-grid"]))

print()
if failures:
    print(f"{failures} echec(s)")
    sys.exit(1)
print("Tous les checks passent.")
