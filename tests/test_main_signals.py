"""Signaux et compteurs du wiki : un article compte une fois, et en mot entier.

Le comptage par sous-chaîne surestimait tout : semaine du 2026-11-16, « RAG »
affichait 23 mentions pour 2 articles qui contenaient le mot (rag dans
leverage, storage, average), et « eval » comptait retrieval.
Et chaque run ajoutait ses mentions au total de la semaine, y compris celles
des articles déjà comptés la veille (fenêtre de 36 h) ou par un run relancé.

Ce fichier verrouille : le mot entier (insensible à la casse et aux accents,
termes à plusieurs mots, tirets), le compte par article, la semaine recalculée
depuis la base, la tendance à périmètre égal, et les compteurs du wiki qui ne
comptent que les articles nouveaux.

Aucun accès réseau : google.genai, feedparser et requests sont neutralisés.

Run: python tests/test_main_signals.py
"""
import os
import sys
import types
from datetime import date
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

import contextlib  # noqa: E402
import io  # noqa: E402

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


RAG = "RAG (Retrieval-Augmented Generation)"
EVAL = "Évaluation de modèles"
LORA = "LoRA (Low-Rank Adaptation)"
COT = "Chain-of-thought"
SERVING = "Model serving"


def found(text):
    return main.concepts_in_text(text)


print("-- mot entier : les faux amis de l'audit ne comptent plus")

for text, concept in (("Leverage your storage on average", RAG),
                      ("Dense retrieval over long documents", EVAL),
                      ("We evaluate three startups", EVAL),
                      ("Space exploration startups", LORA),
                      ("A boycott of the vendor", COT),
                      ("Observing user behaviour", SERVING)):
    check(f"« {text} » ne cite pas {concept}", concept in found(text), False)

for text, concept in (("RAG pipelines in production", RAG),
                      ("Our new evals suite", EVAL),
                      ("Une évaluation des modèles, et des evaluations", EVAL),
                      ("Fine-tune with LoRA adapters", LORA),
                      ("CoT prompting", COT),
                      ("Model serving at scale with vLLM", SERVING)):
    check(f"« {text} » cite {concept}", concept in found(text), True)

print("-- casse, accents, ponctuation")

for text in ("rag", "Rag", "RAG", "(RAG)", "RAG's limits", "rag-based search", "RAG, then"):
    check(f"« {text} » => RAG", RAG in found(text), True)
for text in ("Maintenance prédictive des réseaux", "MAINTENANCE PREDICTIVE", "maintenance predictive"):
    check(f"« {text} » => Maintenance prédictive", "Maintenance prédictive" in found(text), True)
check("jumeau numerique sans accent", "Jumeau numérique" in found("un jumeau numerique du reseau"), True)

print("-- termes a plusieurs mots, tirets, pluriels")

for text, concept in (("Retrieval-Augmented Generation explained", RAG),
                      ("retrieval augmented generation", RAG),
                      ("A mixture-of-experts model", "MoE (Mixture of Experts)"),
                      ("chain-of-thought reasoning", COT),
                      ("The Model Context Protocol", "MCP (Model Context Protocol)"),
                      ("fine tuning", "Fine-tuning"), ("fine-tuning", "Fine-tuning"),
                      ("finetuning", "Fine-tuning"), ("fine‑tuning", "Fine-tuning"),
                      ("multi agent systems", "Systèmes multi-agents"),
                      ("AI agents everywhere", "Agents IA"),
                      ("one embedding per chunk", "Embeddings"),
                      ("a guardrail layer", "Guardrails"),
                      ("new benchmarks", "Benchmarks"),
                      ("benchmarking agents", "Benchmarks"),
                      ("LoRAs are cheap", LORA)):
    check(f"« {text} » => {concept}", concept in found(text), True)

check("chaque mot-cle du dictionnaire se reconnait lui-meme",
      sorted(k for k, name in main.CONCEPT_KEYWORDS.items() if name not in found(k)), [])

print("-- slugs : la forme historique de wiki_concepts")

for name, slug in (("Mécanisme d'attention", "m-canisme-d-attention"),
                   ("AI Act (Règlement européen)", "ai-act-r-glement-europ-en"),
                   ("Modèle open source", "mod-le-open-source"),
                   ("QLoRA", "qlora")):
    check(f"slug de {name!r}", main.concept_slug(name), slug)

print("-- compte par article")

ARTS = [
    {"url": "https://a/1", "title": "RAG in production", "summary": "retrieval augmented generation, RAG again"},
    {"url": "https://a/2", "title": "Storage leverage", "summary": "average costs"},
    {"url": "https://a/3", "title": "MCP and RAG", "summary": ""},
    {"url": "https://a/1", "title": "RAG in production", "summary": "doublon d'URL"},
]
mentions = main.extract_concepts(ARTS)
rag_slug = main.concept_slug(RAG)
check("un article qui cite trois fois RAG compte une fois, le doublon d'URL zero",
      mentions[rag_slug]["count"], 2)
check("les sources sont les URL, sans doublon", mentions[rag_slug]["sources"],
      ["https://a/1", "https://a/3"])
check("les liens RSS (cle link) sont acceptes",
      main.extract_concepts([{"link": "https://b/1", "title": "MCP", "summary": ""}])
      [main.concept_slug("MCP (Model Context Protocol)")]["sources"], ["https://b/1"])

# La semaine de l'audit, reproduite : 21 articles ou « rag » n'est qu'une
# sous-chaine, 2 ou le mot est la. Avant : 23. Maintenant : 2.
week = [{"url": f"https://faux/{i}", "title": "Storage and leverage", "summary": "on average"}
        for i in range(21)]
week += [{"url": f"https://vrai/{i}", "title": "RAG", "summary": ""} for i in range(2)]
check("semaine de l'audit : RAG vaut 2, pas 23", main.extract_concepts(week)[rag_slug]["count"], 2)

print("-- fenetres de semaine")

check("mardi 2026-11-24", main.week_windows(date(2026, 11, 24)),
      ((date(2026, 11, 23), date(2026, 11, 24)),
       (date(2026, 11, 16), date(2026, 11, 17)),
       (date(2026, 11, 16), date(2026, 11, 22))))
check("lundi : un seul jour de chaque cote", main.week_windows(date(2026, 11, 23))[:2],
      ((date(2026, 11, 23), date(2026, 11, 23)), (date(2026, 11, 16), date(2026, 11, 16))))
check("dimanche : semaine entiere contre semaine entiere", main.week_windows(date(2026, 11, 29))[1],
      (date(2026, 11, 16), date(2026, 11, 22)))

print("-- tendance a perimetre egal")

for args, trend in (((3, 0, 0), "new"), ((4, 2, 9), "rising"), ((3, 2, 9), "stable"),
                    ((1, 4, 20), "declining"),
                    ((2, 2, 14), "stable"), ((1, 0, 5), "rising"), ((3, 1, 5), "rising"),
                    ((2, 3, 9), "stable")):
    check(f"signal_trend{args} = {trend}", main.signal_trend(*args), trend)
# Le cas que le lundi rendait faux : 3 mentions un lundi contre 20 sur toute la
# semaine precedente etaient « en baisse ». Contre 3 le lundi precedent : stable.
check("un lundi n'est plus « en baisse » face a une semaine entiere",
      main.signal_trend(3, 3, 20), "stable")

rows = main.build_signal_rows(date(2026, 11, 23), mentions, {}, {rag_slug: {"count": 4}})
check("lignes de la semaine : terme, lundi, nombre d'articles, sources, tendance",
      rows[0], {"term": RAG, "week_start": "2026-11-23", "mention_count": 2,
                "sources": ["https://a/1", "https://a/3"], "trend": "rising"})
check("termes perimes = ceux de l'ancien comptage absents du recalcul",
      main.stale_signal_terms(["Flexibilité électrique", RAG, None], rows), ["Flexibilité électrique"])


class FakeResp:
    def __init__(self, status=200, payload=None, text=""):
        self.status_code, self._payload, self.text = status, payload, text
        self.ok = status < 400

    def json(self):
        return self._payload

    def raise_for_status(self):
        if self.status_code >= 400:
            raise RuntimeError(f"HTTP {self.status_code}")


class FakeRequests:
    """Remplace le module requests de main : journalise et répond selon `route`."""

    def __init__(self, route):
        self.route, self.calls = route, []

    def _do(self, method, url, **kw):
        self.calls.append((method, url.split("/rest/v1/")[-1], kw))
        return self.route(method, url.split("/rest/v1/")[-1], kw)

    def get(self, url, **kw):
        return self._do("GET", url, **kw)

    def post(self, url, **kw):
        return self._do("POST", url, **kw)

    def patch(self, url, **kw):
        return self._do("PATCH", url, **kw)

    def delete(self, url, **kw):
        return self._do("DELETE", url, **kw)


print("-- semaine recalculee depuis la base")

CURRENT = [
    {"url": "https://c/1", "title": "RAG pipelines", "summary": "", "fetch_date": "2026-11-23"},
    {"url": "https://c/2", "title": "Storage leverage", "summary": "average", "fetch_date": "2026-11-23"},
    {"url": "https://c/3", "title": "MCP servers and RAG", "summary": "", "fetch_date": "2026-11-24"},
]
PREVIOUS = [
    {"url": "https://p/1", "title": "RAG", "summary": "", "fetch_date": "2026-11-16"},
    {"url": "https://p/2", "title": "MCP", "summary": "", "fetch_date": "2026-11-20"},
]
windows = []


def fake_between(start, end, page_size=1000):
    windows.append((start, end))
    return CURRENT if start == date(2026, 11, 23) else PREVIOUS


def route(method, path, kw):
    if method == "GET" and path == "signal_tracking":
        return FakeResp(200, [{"term": RAG}, {"term": "Flexibilité électrique"}])
    return FakeResp(201 if method == "POST" else 204, [])


fake = FakeRequests(route)
saved_req, saved_between = main.requests, main.fetch_articles_between
main.requests, main.fetch_articles_between = fake, fake_between
try:
    with contextlib.redirect_stdout(io.StringIO()):
        info = main.refresh_week_signals(today=date(2026, 11, 24))
finally:
    main.requests, main.fetch_articles_between = saved_req, saved_between

check("lit la semaine en cours puis la precedente entiere", windows,
      [(date(2026, 11, 23), date(2026, 11, 24)), (date(2026, 11, 16), date(2026, 11, 22))])
posts = [c for c in fake.calls if c[0] == "POST"]
check("un seul upsert, sur (term, week_start)",
      [(p[1], p[2]["params"]) for p in posts], [("signal_tracking", {"on_conflict": "term,week_start"})])
check("... qui REMPLACE les comptes (merge-duplicates)",
      posts[0][2]["headers"]["Prefer"], "resolution=merge-duplicates,return=minimal")
by_term = {r["term"]: r for r in posts[0][2]["json"]}
check("RAG vaut 2 articles, en hausse (1 lundi-mardi derniers)",
      (by_term[RAG]["mention_count"], by_term[RAG]["trend"]), (2, "rising"))
check("MCP vaut 1, la semaine precedente ne le citait que vendredi",
      (by_term["MCP (Model Context Protocol)"]["mention_count"],
       by_term["MCP (Model Context Protocol)"]["trend"]), (1, "rising"))
deletes = [c for c in fake.calls if c[0] == "DELETE"]
check("la ligne de l'ancien comptage sans article est retiree, et elle seule",
      [d[2]["params"] for d in deletes],
      [{"term": "eq.Flexibilité électrique", "week_start": "eq.2026-11-23"}])
check("le bilan est rendu", info, {"rows": 2, "removed": 1, "articles": 3})

fake = FakeRequests(route)
main.requests, main.fetch_articles_between = fake, lambda s, e, page_size=1000: []
try:
    with contextlib.redirect_stdout(io.StringIO()):
        info = main.refresh_week_signals(today=date(2026, 11, 24))
finally:
    main.requests, main.fetch_articles_between = saved_req, saved_between
check("aucun article de la semaine => rien n'est ecrit ni retire", (fake.calls, info["rows"]), ([], 0))

print("-- semaine d'avant sans passage ces jours-la : aucune hausse annoncee")

fake = FakeRequests(route)
main.requests = fake
main.fetch_articles_between = lambda s, e, page_size=1000: CURRENT if s == date(2026, 11, 23) else PREVIOUS[1:]
try:
    with contextlib.redirect_stdout(io.StringIO()):
        main.refresh_week_signals(today=date(2026, 11, 24))
finally:
    main.requests, main.fetch_articles_between = saved_req, saved_between
rows = [c for c in fake.calls if c[0] == "POST"][0][2]["json"]
check("un terme deja vu la semaine d'avant reste stable, un terme neuf reste neuf",
      sorted((r["term"], r["trend"]) for r in rows),
      sorted([(RAG, "new"), ("MCP (Model Context Protocol)", "stable")]))

print("-- compteurs du wiki : seulement les articles nouveaux")

new_mentions = {
    rag_slug: {"name": RAG, "count": 2, "sources": ["https://n/1", "https://n/2"]},
    "qlora": {"name": "QLoRA", "count": 1, "sources": ["https://n/3"]},
}


def wiki_route(method, path, kw):
    if method == "GET":
        return FakeResp(200, [{"slug": rag_slug, "mention_count": 10, "sources": ["https://old/1"]}])
    return FakeResp(201 if method == "POST" else 204)


fake = FakeRequests(wiki_route)
main.requests = fake
try:
    written = main.update_wiki_mentions(new_mentions, today=date(2026, 11, 24))
finally:
    main.requests = saved_req
patch = [c for c in fake.calls if c[0] == "PATCH"][0]
check("concept existant : compteur + articles nouveaux",
      (patch[2]["params"], patch[2]["json"]["mention_count"], patch[2]["json"]["last_mentioned"]),
      ({"slug": f"eq.{rag_slug}"}, 12, "2026-11-24"))
check("... sources nouvelles d'abord, anciennes gardees",
      patch[2]["json"]["sources"], ["https://n/1", "https://n/2", "https://old/1"])
check("... sans jamais toucher a la fiche", any(k.startswith("summary_") for k in patch[2]["json"]), False)
post = [c for c in fake.calls if c[0] == "POST"][0]
check("concept neuf : cree avec sa categorie",
      (post[2]["json"]["slug"], post[2]["json"]["category"], post[2]["json"]["mention_count"]),
      ("qlora", "architecture", 1))
check("un concept se range dans sa famille",
      [main.concept_category(n) for n in ("Stockage d'énergie", "Demand response", "Smart grid", "LangGraph", "CrewAI",
                                          "LLMOps", "RAG (Retrieval-Augmented Generation)", "Grounding")],
      ["energy", "energy", "energy", "agents", "agents", "deployment", "architecture", "general"])
check("deux concepts ecrits", written, 2)
check("rien de nouveau => aucun appel", main.update_wiki_mentions({}), 0)

fake = FakeRequests(lambda m, p, kw: FakeResp(200, []) if m == "GET" else FakeResp(400, text="bad"))
main.requests = fake
raised = None
try:
    main.update_wiki_mentions(new_mentions, today=date(2026, 11, 24))
except RuntimeError as e:
    raised = str(e)
finally:
    main.requests = saved_req
check("une ecriture refusee leve (l'etape sera rouge, nommee)", bool(raised and "HTTP 400" in raised), True)

print()
if failures:
    print(f"{failures} echec(s)")
    sys.exit(1)
print("Tous les checks passent.")
