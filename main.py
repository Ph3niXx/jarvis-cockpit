"""
Jarvis Cockpit : pipeline quotidien de la veille IA
=====================================================
Tourne chaque jour sur GitHub Actions (.github/workflows/daily_digest.yml).

Dix étapes, dans un ordre qui met la récolte à l'abri avant tout appel à Gemini :
 1. Ping Supabase (anti-pause)
 2. Collecte RSS (43 flux, 10 sections dont claude)
 3. Sauvegarde des articles en base
 4. Compteurs du wiki : concepts cités par les articles NOUVEAUX du jour
 5. Signaux de la semaine, recalculés depuis les articles de la semaine en base
 6. Recherche web temps réel (Gemini + Google Search)
 7. Brief du jour (Gemini), enregistré seulement s'il est valide
 8. Articles RTE (Gemini + Google Search)
 9. Fiches du wiki : au plus 3 concepts sans fiche par jour (Gemini)
10. Mail de notification, facultatif

Le verdict tombe tout à la fin, une fois tout écrit (`pipeline_verdict`).
Rouge : collecte sous le plancher, articles non sauvegardés, flux réellement mort
et nouveau, étape interne en échec. Simple avertissement : flux indisponible
aujourd'hui, étape Gemini en échec, mail absent ou refusé.

Stack : Gemini 2.5 Flash-Lite (gratuit) + Supabase + GitHub Actions + Gmail SMTP (facultatif)
"""

import http.client
import json
import os
import re
import smtplib
import socket
import sys
import time as _time
import unicodedata
from collections import namedtuple
from datetime import datetime, timezone, timedelta
from email.mime.multipart import MIMEMultipart
from email.mime.text import MIMEText
from html.parser import HTMLParser

import feedparser
import requests
from google import genai
from google.genai import types as genai_types

from pipelines.media_tracker_common import ask_gemini

# ─── CONFIG ───────────────────────────────────────────────────────────────────

GEMINI_API_KEY   = os.environ["GEMINI_API_KEY"]
SUPABASE_URL     = os.environ["SUPABASE_URL"]
SUPABASE_KEY     = os.environ.get("SUPABASE_SERVICE_KEY") or os.environ["SUPABASE_KEY"]

# Mail de notification : FACULTATIF. Ces trois variables étaient lues par
# os.environ[...] : un secret absent levait KeyError à l'import et tuait tout le
# run, et un login Gmail refusé (depuis le 2026-10-02) faisait sortir le process
# en erreur avant le verdict. Absentes ou vides, l'étape est sautée ; refusé,
# l'envoi devient un avertissement.
GMAIL_ADDRESS    = os.environ.get("GMAIL_ADDRESS", "").strip()
GMAIL_APP_PWD    = os.environ.get("GMAIL_APP_PASSWORD", "").strip()
RECIPIENT_EMAIL  = os.environ.get("RECIPIENT_EMAIL", "").strip()

SITE_URL = "https://ph3nixx.github.io/jarvis-cockpit"

# Sur le runner, une ligne `::warning::…` ou `::error::…` devient une annotation
# affichée sur la page du run : la cause se lit sans ouvrir le journal.
ANNOTATE = os.environ.get("GITHUB_ACTIONS") == "true"

# ─── RSS FEEDS (source_name, url, section) ────────────────────────────────────

RSS_FEEDS = [
    # ── Claude · Anthropic (releases, SDK, skills) ───────────────────────────
    # Miroir NON OFFICIEL de claude.com/blog, tenu par un tiers sur GitHub Pages
    # et reconstruit quotidiennement : anthropic.com n'expose plus aucun flux (15
    # URL candidates testées le 2026-08-21, toutes en 404). À re-vérifier
    # périodiquement — un miroir tiers peut s'arrêter sans prévenir personne.
    ("Claude Blog (miroir)", "https://tim-hilde.github.io/anthropic-rss/rss.xml",           "claude"),
    ("Claude Code Releases", "https://github.com/anthropics/claude-code/releases.atom",     "claude"),
    ("Anthropic SDK Python", "https://github.com/anthropics/anthropic-sdk-python/releases.atom",     "claude"),
    ("Anthropic SDK TS",     "https://github.com/anthropics/anthropic-sdk-typescript/releases.atom", "claude"),
    ("Claude Agent SDK",     "https://github.com/anthropics/claude-agent-sdk-python/releases.atom",  "claude"),
    ("Anthropic Skills",     "https://github.com/anthropics/skills/commits/main.atom",      "claude"),

    # ── Nouveautés IA grand public ───────────────────────────────────────────
    ("OpenAI Blog",          "https://openai.com/blog/rss.xml",                             "updates"),
    ("Google AI Blog",       "https://blog.google/technology/ai/rss/",                      "updates"),
    ("Mistral AI Blog",      "https://mistral.ai/news/rss",                                 "updates"),

    # ── LLMs & Modèles ──────────────────────────────────────────────────────
    ("Google DeepMind",      "https://deepmind.google/blog/rss.xml",                        "llm"),
    ("Meta Engineering (ML)", "https://engineering.fb.com/category/ml-applications/feed/",  "llm"),
    ("HuggingFace Blog",     "https://huggingface.co/blog/feed.xml",                        "llm"),
    ("Ahead of AI",          "https://magazine.sebastianraschka.com/feed",                   "llm"),
    # Même contenu que la newsletter, servi par le WordPress perso de Jack Clark :
    # c'est le Substack qui bloquait, en 403, l'IP datacenter du runner GitHub.
    ("Import AI",            "https://jack-clark.net/feed/",                                "llm"),
    # deeplearning.ai a retiré son flux ; AINews reprend le créneau digest quotidien.
    ("AINews",               "https://news.smol.ai/rss.xml",                                "llm"),

    # ── Agents & Automatisation ──────────────────────────────────────────────
    ("LangChain Blog",       "https://www.langchain.com/blog/rss.xml",                      "agents"),
    ("LlamaIndex Releases",  "https://github.com/run-llama/llama_index/releases.atom",      "agents"),
    ("Simon Willison",       "https://simonwillison.net/atom/everything/",                  "agents"),
    ("AutoGPT Releases",     "https://github.com/Significant-Gravitas/AutoGPT/releases.atom","agents"),

    # ── IA Finance & Assurance ───────────────────────────────────────────────
    ("Finextra AI",          "https://www.finextra.com/rss/channel.aspx?channel=ai",        "finserv"),
    ("Insurance Journal",    "https://www.insurancejournal.com/feed/",                       "finserv"),
    ("Towards Data Science", "https://towardsdatascience.com/feed",                          "papers"),

    # ── Outils Dev ───────────────────────────────────────────────────────────
    # Langfuse ne publie aucun RSS : Arize tient le créneau observabilité/eval LLM.
    ("Arize Blog",           "https://arize.com/blog/feed/",                                "tools"),
    ("Qdrant Blog",          "https://qdrant.tech/blog/index.xml",                          "tools"),
    ("Weaviate Blog",        "https://weaviate.io/blog/rss.xml",                            "tools"),
    ("MLflow Blog",          "https://mlflow.org/blog/rss.xml",                             "tools"),
    ("W&B Fully Connected",  "https://wandb.ai/fully-connected/rss.xml",                    "tools"),

    # ── Business & Funding ───────────────────────────────────────────────────
    ("VentureBeat AI",       "https://venturebeat.com/category/ai/feed/",                   "biz"),
    ("TechCrunch AI",        "https://techcrunch.com/category/artificial-intelligence/feed/","biz"),
    ("Stratechery",          "https://stratechery.com/feed/",                                "biz"),
    ("One Useful Thing",     "https://www.oneusefulthing.org/feed",                          "biz"),

    # ── Régulation & Éthique ─────────────────────────────────────────────────
    ("MIT Tech Review",      "https://www.technologyreview.com/feed/",                      "reg"),
    ("AI Snake Oil",         "https://www.aisnakeoil.com/feed",                             "reg"),
    ("Future of Life",       "https://futureoflife.org/feed/",                              "reg"),
    ("CNIL",                 "https://www.cnil.fr/fr/rss.xml",                              "reg"),

    # ── Arxiv ────────────────────────────────────────────────────────────────
    ("Arxiv CS.AI",          "https://rss.arxiv.org/rss/cs.AI",                             "papers"),
    ("Arxiv CS.LG",          "https://rss.arxiv.org/rss/cs.LG",                             "papers"),

    # ── IA x Énergie / Utilities (NOUVEAU) ───────────────────────────────────
    ("IEEE Spectrum Energy", "https://spectrum.ieee.org/feeds/topic/energy.rss",            "energy"),
    # energycentral.com a migré sur Bettermode : plus de flux par communauté,
    # celui-ci est le flux global du site.
    ("Energy Central",       "https://www.energycentral.com/rss/feed",                      "energy"),
    ("Utility Dive",         "https://www.utilitydive.com/feeds/news/",                     "energy"),
    # GreenTech Media est morte ; Latitude Media est fondée par son équipe éditoriale.
    ("Latitude Media",       "https://www.latitudemedia.com/feed",                          "energy"),
    # rte-france.com renvoie 410 Gone — suppression assumée, RTE n'offre aucun
    # flux de remplacement. Créneau énergie France repris par un média spécialisé.
    ("Connaissance des Energies", "https://www.connaissancedesenergies.org/rss.xml",        "energy"),
    ("ENTSO-E News",         "https://www.entsoe.eu/rss/news.xml",                          "energy"),
]

MAX_ARTICLES_PER_FEED = 4  # Ma semaine l'affiche : même valeur que PER_RUN dans cockpit/panel-week.jsx
# Deux fenêtres. Un flux qui date ses billets à minuit, ou les met en ligne bien
# après, n'était jamais pris : le lendemain midi, le billet avait déjà plus de 36 h.
# On enregistre donc une semaine (l'unicité de l'adresse écarte le déjà-vu) ; le
# brief, lui, ne lit que le récent et ce qui vient d'arriver.
COLLECT_DAYS = 7
LOOKBACK_HOURS = 36

# feedparser.parse() n'a pas de délai : un serveur qui n'envoie jamais de
# réponse suspendait le job jusqu'au plafond du workflow (15 min), récolte
# comprise. Le délai par défaut des sockets est posé le temps de la collecte.
FEED_TIMEOUT_S = 30

# Socle connu de flux réellement morts, en clés "section/nom". Vide : aucun des
# 43 flux n'est mort au 2026-11-24 (30 derniers runs du runner relus).
#
# PROCÉDURE DE CALIBRATION, à lire avant d'ajouter la moindre clé ici.
# Ce socle se remplit UNIQUEMENT en recopiant les lignes `[DEAD]` du log d'un
# run réel sur le runner GitHub. JAMAIS depuis une mesure locale : plusieurs
# éditeurs (Substack en tête) répondent 200 depuis une IP résidentielle et 403
# depuis une IP datacenter. C'est exactement l'erreur qui a coûté quatre jours
# de veille en août : le prédécesseur de cette constante était un compteur (16)
# mesuré à la maison, alors que le runner en voyait 17.
#
# Depuis le 2026-11-24, `[DEAD]` ne désigne plus qu'un flux réellement mort
# (404, 410, autre 4xx, XML invalide). Une indisponibilité passagère s'écrit
# `[INDISPO]` et ne rougit pas le run (cf. `classify_feed`). Une clé du socle
# fait taire les deux : c'est la manière d'assumer une source perdue.
#
# Un ensemble plutôt qu'un compteur, parce qu'un compteur ne distingue pas
# « 17 morts dont les 17 connus » de « 17 morts dont 3 nouveaux ». L'ensemble
# nomme le coupable, et signale aussi le cas inverse : une clé ressuscitée.
KNOWN_DEAD_FEEDS: set[str] = set()

# Plancher de collecte. Les jours verts ramènent 19 à 70 articles ; sous 5, ce
# n'est plus une journée creuse, c'est une panne de collecte (panne réseau du
# runner, blocage massif d'IP, RSS_FEEDS cassé).
MIN_ARTICLES = 5

# Indisponible n'est pas mort. Relevé sur les 30 runs du 2026-10-26 au
# 2026-11-24 (lignes [DEAD] du runner) : VentureBeat AI répond 429 chaque jour,
# Arxiv CS.AI et CS.LG rendent 0 entrée le week-end, W&B Fully Connected 0
# entrée un jour sur trois, Finextra AI a répondu 403 du 15 au 17 novembre puis
# est revenu, Anthropic Skills 504 une fois. Aucun 404, aucun 410, aucun XML
# invalide. L'ancien garde-fou traitait tout cela en régression : les 30 runs
# sont sortis rouges, et le rouge ne voulait plus rien dire.
#
# 401 et 403 sont rangés ici parce que, vus du runner, c'est presque toujours un
# blocage d'IP ou un pare-feu applicatif (cas Finextra), pas une adresse perdue.
TRANSIENT_HTTP = frozenset({401, 403, 408, 425, 429})  # plus tout code 5xx

# Au-delà, un flux indisponible depuis longtemps est signalé comme tel dans
# l'avertissement (date du dernier article reçu), sans rougir le run.
SILENT_FEED_DAYS = 14

KIND_DEAD = "mort"
KIND_TRANSIENT = "indispo"
KIND_QUIET = "muet"   # répond, mais plus rien de neuf

# Un flux qui répond sans rien publier de neuf ne se voyait nulle part (115 jours
# pour AINews). Large, pour ne pas crier sur un blog mensuel.
QUIET_FEED_DAYS = 45

FeedIssue = namedtuple("FeedIssue", "section name why kind")

HEADERS = {
    "apikey": SUPABASE_KEY,
    "Authorization": f"Bearer {SUPABASE_KEY}",
    "Content-Type": "application/json",
    "Prefer": "resolution=ignore-duplicates",
}

HEADERS_UPSERT = {
    **HEADERS,
    "Prefer": "resolution=merge-duplicates",
}


def today_utc():
    return datetime.now(timezone.utc).date()


def now_iso():
    return datetime.now(timezone.utc).isoformat()


def emit(level, message):
    """Imprime une ligne de verdict ; sur le runner, en fait aussi une annotation."""
    if ANNOTATE and level in ("warning", "error"):
        safe = message.replace("%", "%25").replace("\r", "%0D").replace("\n", "%0A")
        print(f"::{level}::{safe}")
    else:
        print(message)


def short_text(value, limit=80):
    text = " ".join(str(value).split())
    return text if len(text) <= limit else text[:limit - 1] + "…"


def short_error(exc, limit=160):
    """Cause lisible d'une exception, bornée : assez pour la nommer dans le journal."""
    code = getattr(exc, "code", None)
    message = getattr(exc, "message", None)
    if isinstance(code, int) and isinstance(message, str) and message:
        status = getattr(exc, "status", None) or ""
        text = f"{code} {status} : {message}"
    else:
        text = str(exc) or type(exc).__name__
    return short_text(text, limit)


# ─── GEMINI ───────────────────────────────────────────────────────────────────

GEMINI_MODEL = "gemini-2.5-flash-lite"

# google-genai 3.x vise l'API v1 par défaut, où l'outil Google Search n'existe
# pas : depuis le passage de 2.34.0 à 3.0.0 (run du 2026-11-06), chaque appel
# ancré répondait « 400 INVALID_ARGUMENT. Search as tool is not enabled for api
# version v1. Use api version v1beta instead » (102 erreurs en novembre dans
# gemini_api_calls). La version est désormais choisie ici, et bornée dans
# requirements.txt.
GEMINI_API_VERSION = "v1beta"
GEMINI_TIMEOUT_MS = 120_000  # par requête : un appel pendu ne bloque plus le job

# Nouvelles tentatives sur 429 et 5xx, attente croissante. Le 503 « model is
# currently experiencing high demand » a fait enregistrer 17 briefs en erreur
# en 90 jours, faute de second essai.
GEMINI_RETRY_DELAYS_S = (5, 15, 45)
GEMINI_MAX_WAIT_S = 60        # plafond d'une attente, même si Gemini demande plus
RETRYABLE_GEMINI_CODES = frozenset({429, 500, 502, 503, 504})
# Refus définitifs : version d'API, clé ou modèle. Demain n'y changera rien, donc
# le passage rougit au lieu d'avertir : depuis le 2026-11-06, un tel refus a coupé
# les recherches web chaque jour sans que rien ne le dise.
REFUSED_GEMINI_CODES = frozenset({400, 401, 403, 404})

# Le job est borné à 15 min (daily_digest.yml). Passé 9 min de run, plus aucun
# appel Gemini ne démarre et plus aucune attente n'est consentie : le verdict
# doit toujours avoir le temps de tomber.
GEMINI_DEADLINE_S = 9 * 60
_RUN_T0 = _time.monotonic()


class GeminiDeadline(RuntimeError):
    """Plus assez de temps dans le run pour un appel Gemini."""


def gemini_time_left():
    return GEMINI_DEADLINE_S - (_time.monotonic() - _RUN_T0)


_genai_client = None


def _get_genai_client():
    global _genai_client
    if _genai_client is None:
        _genai_client = genai.Client(
            api_key=GEMINI_API_KEY,
            http_options=genai_types.HttpOptions(
                api_version=GEMINI_API_VERSION,
                timeout=GEMINI_TIMEOUT_MS,
            ),
        )
    return _genai_client


def gemini_error_code(exc):
    """Code HTTP d'une erreur Gemini (attribut `code` du SDK, sinon début du message)."""
    code = getattr(exc, "code", None)
    if isinstance(code, int):
        return code
    m = re.match(r"\s*(\d{3})\b", str(exc))
    return int(m.group(1)) if m else None


def is_retryable_gemini_error(exc):
    code = gemini_error_code(exc)
    if code is not None:
        if code == 429 and "perday" in str(exc).lower().replace(" ", ""):
            return False  # quota du jour épuisé : réessayer ne sert à rien
        return code in RETRYABLE_GEMINI_CODES
    if isinstance(exc, (TimeoutError, ConnectionError)):
        return True
    name = type(exc).__name__.lower()
    return any(k in name for k in ("timeout", "connect", "remoteprotocol", "readerror", "network"))


def retry_delay_hint(exc):
    """Attente demandée par Gemini dans un 429 (« 'retryDelay': '37s' »), en secondes."""
    text = str(exc)
    m = (re.search(r"retryDelay['\"]?\s*[:=]\s*['\"]?(\d+(?:\.\d+)?)s", text)
         or re.search(r"retry in (\d+(?:\.\d+)?)\s*s", text, re.IGNORECASE))
    return float(m.group(1)) if m else None


def gemini_backoff(retry_index, exc, max_wait_s=GEMINI_MAX_WAIT_S):
    """Attente avant la nouvelle tentative n° retry_index + 1."""
    delays = GEMINI_RETRY_DELAYS_S
    wait = delays[min(retry_index, len(delays) - 1)]
    hint = retry_delay_hint(exc)
    if hint is not None:
        wait = max(wait, hint)
    return min(wait, max_wait_s)


def _gemini_config(use_grounding, json_output):
    kwargs = {}
    if use_grounding:
        kwargs["tools"] = [genai_types.Tool(google_search=genai_types.GoogleSearch())]
    if json_output:
        kwargs["response_mime_type"] = "application/json"
    return genai_types.GenerateContentConfig(**kwargs) if kwargs else None


def call_gemini(prompt, *, pipeline, step, model_name=GEMINI_MODEL, use_grounding=False,
                json_output=False, attempts=None, max_wait_s=GEMINI_MAX_WAIT_S, sleep=None):
    """Appelle Gemini et journalise CHAQUE tentative dans gemini_api_calls.

    use_grounding=True active l'outil Google Search (recherche web temps réel).
    Sur 429 et 5xx (et coupure réseau), nouvelles tentatives avec attente
    croissante (GEMINI_RETRY_DELAYS_S, ou l'attente demandée par Gemini, bornée
    par max_wait_s). Une erreur de requête (400, clé refusée) n'est pas
    réessayée. Lève l'exception de la dernière tentative : l'appelant décide.
    """
    sleep = sleep or _time.sleep
    attempts = attempts or (1 + len(GEMINI_RETRY_DELAYS_S))
    client = _get_genai_client()
    config = _gemini_config(use_grounding, json_output)

    for attempt in range(attempts):
        if gemini_time_left() <= 0:
            raise GeminiDeadline(f"{step} : temps du run épuisé, appel Gemini non lancé")
        try:
            return ask_gemini(client, SUPABASE_URL, HEADERS, pipeline, step, model_name, prompt, config=config)
        except Exception as e:
            if attempt + 1 >= attempts or not is_retryable_gemini_error(e):
                raise
            wait = gemini_backoff(attempt, e, max_wait_s)
            if wait >= gemini_time_left():
                raise
            print(f"   … {step} : {short_error(e, 90)} ; nouvelle tentative dans "
                  f"{wait:.0f} s ({attempt + 2}/{attempts})")
            sleep(wait)
    raise RuntimeError("call_gemini : aucune tentative")  # inatteignable (attempts >= 1)


# ─── UTILS ────────────────────────────────────────────────────────────────────

class MLStripper(HTMLParser):
    """Strip HTML tags from RSS summaries."""
    def __init__(self):
        super().__init__()
        self.reset()
        self.fed = []
    def handle_data(self, d):
        self.fed.append(d)
    def get_data(self):
        return " ".join(self.fed)

def strip_html(html):
    if not html:
        return ""
    s = MLStripper()
    try:
        s.feed(html)
        s.close()   # sans quoi un texte qui finit sur « Q&A » perd sa fin
        text = s.get_data()
    except Exception:
        text = re.sub(r"<[^>]+>", " ", html)
    text = re.sub(r"\s+", " ", text).strip()
    text = re.sub(r"(?:^| )The post .{1,300}? appeared first on [^.]{1,80}\.?$", "", text)
    text = re.sub(r"^arXiv:\S+ Announce Type: \S+ Abstract: ", "", text)
    text = re.sub(r"\[…\]|\.\.\.", "…", text)
    return text.strip()

def safe_json_parse(text):
    """Tente de parser du JSON depuis une réponse Gemini (enlève les backticks)."""
    if not text:
        return None
    cleaned = text.strip()
    cleaned = re.sub(r"^```(?:json)?\s*", "", cleaned)
    cleaned = re.sub(r"\s*```$", "", cleaned)
    try:
        return json.loads(cleaned)
    except json.JSONDecodeError:
        return None


def normalize_text(text):
    """Minuscules sans accents : « Prédictive » et « predictive » se valent."""
    decomposed = unicodedata.normalize("NFKD", text or "")
    return "".join(c for c in decomposed if not unicodedata.combining(c)).lower()


def sb_select(table, params, timeout=30):
    """GET PostgREST qui lève sur erreur : une lecture ratée ne passe pas pour vide."""
    r = requests.get(f"{SUPABASE_URL}/rest/v1/{table}", headers=HEADERS,
                     params=params, timeout=timeout)
    r.raise_for_status()
    return r.json()


# ─── STEP 1 : PING SUPABASE ──────────────────────────────────────────────────

def ping_supabase():
    try:
        r = requests.get(f"{SUPABASE_URL}/rest/v1/articles?select=id&limit=1",
                         headers=HEADERS, timeout=10)
    except Exception as e:
        print(f"   [AVERT] Ping Supabase : {short_error(e)}")
        return False
    if r.ok:
        print("   → Supabase joint (anti-pause)")
        return True
    print(f"   [AVERT] Ping Supabase : HTTP {r.status_code}")
    return False


# ─── STEP 2 : FETCH RSS ──────────────────────────────────────────────────────

_NETWORK_HINTS = (
    "timed out", "timeout", "temporarily", "temporary failure", "connection reset",
    "connection refused", "connection aborted", "remote end closed", "remotedisconnected",
    "incompleteread", "name or service not known", "nodename nor servname",
    "getaddrinfo", "network is unreachable", "eof occurred", "urlopen error",
)


def is_network_error(exc):
    """Vrai pour une panne de transport (délai, DNS, connexion coupée), pas de contenu."""
    if isinstance(exc, (OSError, http.client.HTTPException)):
        return True  # URLError, TimeoutError, ConnectionError, ssl, socket.gaierror…
    text = f"{type(exc).__name__} {exc}".lower()
    return any(h in text for h in _NETWORK_HINTS)


def http_status_kind(status):
    if status in TRANSIENT_HTTP or 500 <= status <= 599:
        return KIND_TRANSIENT
    return KIND_DEAD


def landing_status(feed):
    """Code HTTP de la page d'arrivée. feedparser garde celui de la redirection : un
    flux redirigé vers un 403 passerait pour mort au lieu d'indisponible."""
    status = getattr(feed, "status", None)
    if status not in (301, 302, 303, 307, 308) or feed.entries or not getattr(feed, "href", None):
        return status
    with requests.get(feed.href, headers={"User-Agent": feedparser.USER_AGENT},
                      timeout=FEED_TIMEOUT_S, stream=True) as page:
        return page.status_code


def classify_feed(feed):
    """(raison, nature) quand un flux n'a rien rendu d'exploitable, None s'il va bien.

    feedparser ne lève JAMAIS d'exception sur un flux mort : un 404, un 410,
    une redirection vers une page HTML ou un domaine disparu renvoient un objet
    normal avec `bozo=1` et `entries == []`. C'est ce qui a fait passer
    « 16 sources sur 43 ne produisent plus rien » pour « ces sources publient
    peu » pendant des mois.

    Deux natures, parce qu'elles n'appellent pas le même geste :
      - KIND_DEAD (« mort ») : 404, 410, autre 4xx, XML invalide ou page HTML.
        L'adresse ne marchera pas demain : il faut la réparer.
      - KIND_TRANSIENT (« indispo ») : 401, 403, 408, 425, 429, 5xx, délai,
        coupure réseau, flux valide mais vide (arXiv le week-end). Demain, il
        y a toutes les chances que ça reparte tout seul.
    """
    try:
        status = landing_status(feed)
    except requests.RequestException as exc:
        return f"réseau ({short_text(exc)})", KIND_TRANSIENT
    if status is not None and status >= 400:
        return f"HTTP {status}", http_status_kind(status)
    if not feed.entries:
        exc = getattr(feed, "bozo_exception", None)
        # CharacterEncodingOverride est un simple avis de feedparser (encodage
        # déclaré différent de l'en-tête HTTP) : le document reste du XML lisible.
        if exc is None or type(exc).__name__ == "CharacterEncodingOverride":
            return "0 entrée", KIND_TRANSIENT
        if is_network_error(exc):
            return f"réseau ({short_text(exc)})", KIND_TRANSIENT
        # Une redirection vers une page HTML est le symptôme classique d'un blog
        # qui a déménagé : le flux répond 200 mais ne contient plus de XML.
        return f"XML invalide ({short_text(exc)})", KIND_DEAD
    return None


def feed_failure(feed):
    """Raison seule (None si le flux va bien). La nature vient de `classify_feed`."""
    found = classify_feed(feed)
    return found[0] if found else None


def exception_issue(exc):
    """(raison, nature) pour une exception levée par feedparser lui-même."""
    if is_network_error(exc):
        return f"réseau ({short_text(exc)})", KIND_TRANSIENT
    return f"erreur ({type(exc).__name__} : {short_text(exc)})", KIND_DEAD


def reason_kind(why):
    """Nature d'un échec à partir de sa seule raison (tuples à 3 éléments)."""
    why = why or ""
    m = re.match(r"HTTP (\d{3})", why)
    if m:
        return http_status_kind(int(m.group(1)))
    if why.startswith("réseau"):
        return KIND_TRANSIENT
    if why.startswith("0 entrée"):
        detail = why[len("0 entrée"):].strip()
        if not detail or any(h in detail.lower() for h in _NETWORK_HINTS):
            return KIND_TRANSIENT
        return KIND_DEAD
    return KIND_DEAD


def as_feed_issue(item):
    if isinstance(item, FeedIssue):
        return item
    item = tuple(item)
    if len(item) == 4:
        return FeedIssue(*item)
    section, name, why = item
    return FeedIssue(section, name, why, reason_kind(why))


def dead_feed_key(section, source_name):
    """Clé stable d'un flux dans KNOWN_DEAD_FEEDS. Un nom seul ne suffit pas :
    deux sections peuvent porter la même source."""
    return f"{section}/{source_name}"


def entry_published(entry):
    for attr in ("published_parsed", "updated_parsed"):
        val = entry.get(attr) if isinstance(entry, dict) else getattr(entry, attr, None)
        if val:
            return datetime(*val[:6], tzinfo=timezone.utc)
    return None


def feed_articles(feed, source_name, url, section, cutoff):
    """Articles récents d'un flux sain. Une entrée malformée est sautée, pas le flux.

    `recent` : paru depuis moins de LOOKBACK_HOURS, sans date, ou arXiv."""
    out = []
    fresh = datetime.now(timezone.utc) - timedelta(hours=LOOKBACK_HOURS)
    for entry in feed.entries:
        if len(out) >= MAX_ARTICLES_PER_FEED:
            break
        try:
            pub = entry_published(entry)
            # Arxiv n'a pas toujours de date fiable, on les prend tous
            if pub and pub < cutoff and "arxiv" not in url:
                continue
            title = (entry.get("title") or "Sans titre").strip()
            link = entry.get("link", "#")
            raw_summary = entry.get("summary", entry.get("description", ""))
            summary = strip_html(raw_summary)[:800]
        except Exception as e:  # noqa: BLE001 (une entrée, pas le flux)
            print(f"   [AVERT] {section}/{source_name} : entrée ignorée ({short_text(e)})")
            continue
        out.append({
            "source":   source_name,
            "title":    title,
            "link":     link,
            "summary":  summary,
            "date":     pub.strftime("%d/%m %H:%M") if pub else "N/A",
            "date_iso": pub.isoformat() if pub else None,
            "section":  section,
            "recent":   not pub or pub >= fresh or "arxiv" in url,
        })
    return out


def quiet_since(feed):
    """Date de l'entrée la plus récente d'un flux ; None si aucune n'est datée."""
    dates = []
    for entry in feed.entries:
        try:
            dates.append(entry_published(entry))
        except Exception:  # noqa: BLE001 (une entrée malformée)
            continue
    return max((d for d in dates if d), default=None)


def fetch_recent_articles():
    """Rend (articles, problèmes de flux) et ne lève JAMAIS pour cause de flux muet.

    Détecter n'est pas avorter. Une version précédente levait ici alors que la
    persistance venait plus loin : le run du 2026-08-21 avait collecté 53
    articles valides et les a tous jetés parce qu'un 17e flux était muet. Le
    verdict est rendu par `pipeline_verdict()`, tout à la fin de `main()`, une
    fois les écritures faites.
    """
    now = datetime.now(timezone.utc)
    cutoff = now - timedelta(days=COLLECT_DAYS)
    articles = []
    issues = []
    previous_timeout = socket.getdefaulttimeout()
    socket.setdefaulttimeout(FEED_TIMEOUT_S)
    try:
        for source_name, url, section in RSS_FEEDS:
            try:
                feed = feedparser.parse(url)
                found = classify_feed(feed)
            except Exception as e:  # noqa: BLE001 (lecture coupée, délai)
                feed, found = None, exception_issue(e)
            if found:
                why, kind = found
                issues.append(FeedIssue(section, source_name, why, kind))
                tag = "[DEAD]" if kind == KIND_DEAD else "[INDISPO]"
                print(f"   {tag} {section}/{source_name}: {why}")
                continue
            kept = feed_articles(feed, source_name, url, section, cutoff)
            articles.extend(kept)
            latest = None if kept else quiet_since(feed)
            if latest:
                print(f"   [MUET] {section}/{source_name} : {len(feed.entries)} entrées, "
                      f"la plus récente du {latest:%Y-%m-%d}")
                if (now - latest).days >= QUIET_FEED_DAYS:
                    issues.append(FeedIssue(section, source_name, f"dernier billet du {latest:%Y-%m-%d}", KIND_QUIET))
    finally:
        socket.setdefaulttimeout(previous_timeout)

    print(f"   → {len(articles)} articles RSS récupérés")
    if issues:
        dead, quiet = (sum(1 for i in issues if i.kind == k) for k in (KIND_DEAD, KIND_QUIET))
        print(f"   → {len(issues)}/{len(RSS_FEEDS)} flux sans article exploitable : "
              f"{dead} mort(s), {len(issues) - dead - quiet} indisponible(s) aujourd'hui, "
              f"{quiet} muet(s) depuis plus de {QUIET_FEED_DAYS} jours")

    return articles, issues


def last_article_dates(issues, known=None):
    """Date du dernier article reçu de chaque flux indisponible (non assumé).

    Un 429 quotidien ne rougit plus le run : c'est cette date qui dit si
    l'indisponibilité est d'un jour ou de trois mois. Rend {clé: 'AAAA-MM-JJ'}.
    """
    known = KNOWN_DEAD_FEEDS if known is None else set(known)
    out = {}
    for issue in (as_feed_issue(i) for i in issues):
        key = dead_feed_key(issue.section, issue.name)
        if issue.kind != KIND_TRANSIENT or key in known:
            continue
        rows = sb_select("articles", {
            "select": "fetch_date",
            "source": f"eq.{issue.name}",
            "section": f"eq.{issue.section}",
            "order": "fetch_date.desc",
            "limit": 1,
        }, timeout=15)
        if rows and rows[0].get("fetch_date"):
            out[key] = rows[0]["fetch_date"]
    return out


def _describe_unavailable(key, issue, last_seen, today):
    seen = (last_seen or {}).get(key)
    if not seen:
        return f"{key} ({issue.why})"
    try:
        age = (today - datetime.strptime(seen, "%Y-%m-%d").date()).days
    except ValueError:
        return f"{key} ({issue.why}, dernier article reçu le {seen})"
    text = f"{key} ({issue.why}, dernier article reçu le {seen}, il y a {age} j"
    if age >= SILENT_FEED_DAYS:
        text += " : remplace la source, ou ajoute sa clé à KNOWN_DEAD_FEEDS"
    return text + ")"


def pipeline_verdict(article_count, issues, known=None, failures=(), warnings=(),
                     last_seen=None, today=None):
    """Rend (code_sortie, messages). Logique pure : aucune E/S, aucun réseau.

    Rouge (code 1), causes indépendantes et cumulables :
      - collecte sous MIN_ARTICLES ;
      - flux réellement mort (404, 410, XML invalide…) absent du socle ;
      - étape bloquante en échec (`failures`) : articles non sauvegardés,
        compteurs du wiki ou signaux non écrits, refus définitif de Gemini.
    Avertissement seulement : flux indisponible aujourd'hui (429, 5xx, délai,
    0 entrée), flux qui ne publie plus, étape non bloquante en échec passager (`warnings` : recherche
    web, brief, RTE, fiches, mail).
    Information : une clé du socle qui reparle (un cliquet qui ne redescend
    jamais finit par tout autoriser).
    """
    known = KNOWN_DEAD_FEEDS if known is None else set(known)
    today = today or today_utc()
    by_key = {}
    for issue in (as_feed_issue(i) for i in issues):
        by_key[dead_feed_key(issue.section, issue.name)] = issue
    errors, notes, infos = [], [], []

    if article_count < MIN_ARTICLES:
        errors.append(
            f"[ÉCHEC] Panne de collecte : {article_count} article(s) pour un plancher "
            f"de {MIN_ARTICLES}. Ce n'est pas une journée creuse : vérifie le réseau du "
            f"runner et RSS_FEEDS."
        )

    nouveaux_morts = sorted(k for k, i in by_key.items()
                            if i.kind == KIND_DEAD and k not in known)
    if nouveaux_morts:
        errors.append(
            "[ÉCHEC] Régression de source : "
            + ", ".join(f"{k} ({by_key[k].why})" for k in nouveaux_morts)
            + ". Répare l'URL, ou ajoute la clé à KNOWN_DEAD_FEEDS si la mort est assumée."
        )

    if failures:
        errors.append(
            "[ÉCHEC] Étape en échec : "
            + " ; ".join(f"{label} ({detail})" for label, detail in failures)
            + ". Les écritures des étapes saines ont bien eu lieu."
        )

    indispo = sorted(k for k, i in by_key.items()
                     if i.kind == KIND_TRANSIENT and k not in known)
    if indispo:
        notes.append(
            "[AVERT] Indisponible(s) aujourd'hui, sans effet sur le verdict : "
            + ", ".join(_describe_unavailable(k, by_key[k], last_seen, today) for k in indispo)
            + "."
        )

    muets = sorted(k for k, i in by_key.items() if i.kind == KIND_QUIET and k not in known)
    if muets:
        notes.append(
            "[AVERT] Ne publie(nt) plus, sans effet sur le verdict : "
            + ", ".join(f"{k} ({by_key[k].why})" for k in muets)
            + ". Vérifie l'adresse, ou remplace la source."
        )

    if warnings:
        notes.append(
            "[AVERT] Étape dégradée, sans effet sur le verdict : "
            + " ; ".join(f"{label} ({detail})" for label, detail in warnings)
            + "."
        )

    ressuscites = sorted(set(known) - set(by_key))
    if ressuscites:
        infos.append(
            "[INFO] De nouveau vivants, à retirer de KNOWN_DEAD_FEEDS : "
            + ", ".join(ressuscites)
        )

    return (1 if errors else 0), errors + notes + infos


# ─── STEP 3 : SAVE ARTICLES ──────────────────────────────────────────────────

SaveResult = namedtuple("SaveResult", "sent inserted errors")


def article_rows(articles, fetch_date):
    return [{
        "source":         a["source"],
        "title":          a["title"],
        "url":            a["link"],
        "summary":        a["summary"],
        "date_published": a["date_iso"],
        "section":        a["section"],
        "tags":           [a["section"]],
        "fetch_date":     fetch_date,
    } for a in articles]


def save_to_supabase(articles):
    """Sauvegarde par lots de 50 ; rend les URL réellement INSÉRÉES ce jour.

    ?on_conflict=url + Prefer: resolution=ignore-duplicates →
    INSERT ... ON CONFLICT (url) DO NOTHING. Requiert UNIQUE(url) en base
    (migration 019 / ADR-24) : sans le paramètre, PostgREST résout sur la PK id
    (UUID neuf) et laisse passer les doublons. `return=representation` ne rend
    que les lignes insérées : c'est ce qui permet aux compteurs du wiki de ne
    compter chaque article qu'une fois, même quand le run est relancé ou que la
    collecte reprend les articles des jours d'avant.
    """
    rows = article_rows(articles, today_utc().isoformat())
    inserted, errors = set(), []
    headers = {**HEADERS, "Prefer": "resolution=ignore-duplicates,return=representation"}
    batch_size = 50
    rejected = 0
    for i in range(0, len(rows), batch_size):
        batch = rows[i:i + batch_size]
        resp = requests.post(
            f"{SUPABASE_URL}/rest/v1/articles",
            params={"on_conflict": "url", "select": "url"},
            headers=headers,
            json=batch,
            timeout=60,
        )
        if resp.status_code in (200, 201):
            try:
                inserted.update(r.get("url") for r in resp.json() if isinstance(r, dict))
            except ValueError:
                pass
        else:
            rejected += len(batch)
            errors.append(f"lot {i // batch_size + 1} refusé : HTTP {resp.status_code} "
                          f"{short_text(resp.text, 120)}")
    accepted = len(rows) - rejected
    print(f"   → {accepted}/{len(rows)} articles acceptés par la base, "
          f"dont {len(inserted)} nouveau(x)")
    for err in errors:
        print(f"   [ÉCHEC] {err}")
    return SaveResult(len(rows), inserted, errors)


# ─── STEP 4-5 : CONCEPTS, WIKI, SIGNAUX ──────────────────────────────────────

# Concepts IA connus à détecter dans les articles
CONCEPT_KEYWORDS = {
    # Architecture & techniques
    "rag": "RAG (Retrieval-Augmented Generation)",
    "retrieval augmented generation": "RAG (Retrieval-Augmented Generation)",
    "fine-tuning": "Fine-tuning",
    "fine tuning": "Fine-tuning",
    "finetuning": "Fine-tuning",
    "lora": "LoRA (Low-Rank Adaptation)",
    "qlora": "QLoRA",
    "moe": "MoE (Mixture of Experts)",
    "mixture of experts": "MoE (Mixture of Experts)",
    "transformer": "Transformer",
    "attention mechanism": "Mécanisme d'attention",
    "self-attention": "Self-attention",
    "embeddings": "Embeddings",
    "vector database": "Base de données vectorielle",
    "vector db": "Base de données vectorielle",
    "vectordb": "Base de données vectorielle",
    "tokenization": "Tokenisation",
    "tokenizer": "Tokenisation",
    "context window": "Fenêtre de contexte",
    "prompt engineering": "Prompt engineering",
    "chain of thought": "Chain-of-thought",
    "cot": "Chain-of-thought",
    "few-shot": "Few-shot learning",
    "zero-shot": "Zero-shot learning",
    "in-context learning": "In-context learning",
    "distillation": "Distillation de modèle",

    # Agents & tools
    "function calling": "Function calling",
    "tool use": "Tool use",
    "mcp": "MCP (Model Context Protocol)",
    "model context protocol": "MCP (Model Context Protocol)",
    "agentic": "Agents IA",
    "ai agent": "Agents IA",
    "multi-agent": "Systèmes multi-agents",
    "orchestration": "Orchestration d'agents",
    "langchain": "LangChain",
    "llamaindex": "LlamaIndex",
    "langgraph": "LangGraph",
    "autogen": "AutoGen",
    "crewai": "CrewAI",

    # Deployment & ops
    "mlops": "MLOps",
    "llmops": "LLMOps",
    "inference": "Inférence",
    "quantization": "Quantisation",
    "pruning": "Élagage (Pruning)",
    "serving": "Model serving",
    "guardrails": "Guardrails",
    "red teaming": "Red teaming",
    # « evaluate » n'y est pas : tout article scientifique « evaluates » quelque chose.
    "eval": "Évaluation de modèles",
    "evaluation": "Évaluation de modèles",
    "benchmark": "Benchmarks",
    "benchmarking": "Benchmarks",
    "hallucination": "Hallucinations",
    "grounding": "Grounding",

    # Business & stratégie
    "ai act": "AI Act (Règlement européen)",
    "frontier model": "Modèle frontier",
    "foundation model": "Modèle fondation",
    "open source model": "Modèle open source",
    "open weight": "Modèle open weights",
    "synthetic data": "Données synthétiques",
    "data flywheel": "Data flywheel",

    # Énergie & utilities (pour ta mission RTE)
    "predictive maintenance": "Maintenance prédictive",
    "maintenance prédictive": "Maintenance prédictive",
    "digital twin": "Jumeau numérique",
    "jumeau numérique": "Jumeau numérique",
    "smart grid": "Smart grid",
    "grid optimization": "Optimisation réseau",
    "load forecasting": "Prévision de charge",
    "demand response": "Demand response",
    "energy storage": "Stockage d'énergie",
    "flexibility": "Flexibilité électrique",

    # Coding & dev
    "vibe coding": "Vibe coding",
    "code generation": "Génération de code",
    "copilot": "Copilot (assistants code)",
    "claude code": "Claude Code",
    "cursor": "Cursor (IDE IA)",
}

# Séparateurs acceptés entre les mots d'un terme : espaces et tirets de toutes
# sortes (U+2010 à U+2015), ou rien du tout : « fine-tuning », « fine tuning »
# et « finetuning » se valent.
_TERM_SEP = r"[\s\-‐-―]*"


def keyword_pattern(keyword):
    """Expression régulière d'un mot-clé, en MOT ENTIER, sur un texte normalisé.

    Le comptage par sous-chaîne comptait « rag » dans leverage, storage et
    average, « eval » dans retrieval, « lora » dans exploration, « cot » dans
    boycott, « serving » dans observing : semaine du 2026-11-16, 23 mentions de
    RAG pour 2 articles qui contenaient le mot. Ici, un mot-clé ne matche que
    borné par des non-lettres, insensible à la casse et aux accents, avec un
    pluriel en -s toléré dans les deux sens (embeddings / embedding).
    """
    words = [w for w in re.split(r"[\s\-‐-―]+", normalize_text(keyword).strip()) if w]
    if not words:
        raise ValueError(f"mot-clé vide : {keyword!r}")
    last = words[-1]
    if len(last) >= 5 and last.endswith("s") and not last.endswith("ss"):
        words[-1] = last[:-1]
    body = _TERM_SEP.join(re.escape(w) for w in words)
    return re.compile(rf"(?<!\w){body}s?(?!\w)")


_CONCEPT_MATCHERS = None


def concept_matchers():
    global _CONCEPT_MATCHERS
    if _CONCEPT_MATCHERS is None:
        _CONCEPT_MATCHERS = [(keyword_pattern(k), name) for k, name in CONCEPT_KEYWORDS.items()]
    return _CONCEPT_MATCHERS


def concepts_in_text(text):
    """Noms des concepts cités dans un texte (chacun une seule fois)."""
    norm = normalize_text(text)
    return {name for pattern, name in concept_matchers() if pattern.search(norm)}


def concept_slug(name):
    """Slug historique de wiki_concepts (accents remplacés par des tirets).
    Ne pas « corriger » : les 57 slugs en base ont cette forme."""
    return re.sub(r'[^a-z0-9]+', '-', name.lower()).strip('-')


def extract_concepts(articles):
    """{slug: {name, count, sources}} où count = nombre d'ARTICLES qui citent le concept.

    Un article compte une fois par concept, même s'il cite trois de ses
    mots-clés ; une URL vue deux fois ne compte qu'une fois.
    """
    mentions = {}
    seen = set()
    for article in articles:
        url = article.get("url") or article.get("link") or ""
        key = url or id(article)
        if key in seen:
            continue
        seen.add(key)
        text = f"{article.get('title') or ''} {article.get('summary') or ''}"
        for name in sorted(concepts_in_text(text)):
            entry = mentions.setdefault(concept_slug(name), {"name": name, "count": 0, "sources": []})
            entry["count"] += 1
            if url and url not in entry["sources"]:
                entry["sources"].append(url)
    return mentions


def concept_category(name):
    """Catégorie déduite du nom d'un concept, à sa création."""
    name_lower = name.lower()
    if any(k in name_lower for k in ["rag", "transformer", "attention", "embedding", "moe", "lora", "context"]):
        return "architecture"
    if any(k in name_lower for k in ["fine-tuning", "distillation", "quantis", "pruning"]):
        return "training"
    if any(k in name_lower for k in ["agent", "function", "tool", "mcp", "langchain", "langgraph", "llamaindex", "autogen", "crewai", "orchestr"]):
        return "agents"
    if any(k in name_lower for k in ["mlops", "llmops", "serving", "inference", "deploy"]):
        return "deployment"
    if any(k in name_lower for k in ["act", "ethic", "guardrail", "red team", "hallucin"]):
        return "ethics"
    if any(k in name_lower for k in ["business", "model", "data flywheel", "synthetic"]):
        return "business"
    if any(k in name_lower for k in ["maintenance", "grid", "énerg", "stockage", "demand", "jumeau", "flexib", "charge"]):
        return "energy"
    if any(k in name_lower for k in ["code", "copilot", "cursor", "vibe"]):
        return "coding"
    return "general"


def merge_sources(new, old, cap):
    out = []
    for url in list(new) + list(old or []):
        if url and url not in out:
            out.append(url)
    return out[:cap]


def update_wiki_mentions(concept_mentions, today=None):
    """Ajoute aux compteurs du wiki les articles NOUVEAUX du jour qui citent chaque concept.

    Avant : chaque run ajoutait toutes ses mentions, y compris celles des
    articles déjà comptés la veille (fenêtre de 36 h) ou par un run relancé le
    même jour. Les compteurs passés restent tels quels. Ne touche jamais aux
    fiches (summary_*). Rend le nombre de concepts écrits ; lève si la base en
    refuse un.
    """
    if not concept_mentions:
        return 0
    today = (today or today_utc()).isoformat()
    slugs = sorted(concept_mentions)
    existing = {row["slug"]: row for row in sb_select("wiki_concepts", {
        "select": "slug,mention_count,sources",
        "slug": f"in.({','.join(slugs)})",
    })}
    written, errors = 0, []
    for slug in slugs:
        data = concept_mentions[slug]
        if slug in existing:
            row = existing[slug]
            resp = requests.patch(
                f"{SUPABASE_URL}/rest/v1/wiki_concepts",
                params={"slug": f"eq.{slug}"},
                headers=HEADERS,
                json={
                    "mention_count": (row.get("mention_count") or 0) + data["count"],
                    "last_mentioned": today,
                    "sources": merge_sources(data["sources"], row.get("sources"), 20),
                    "updated_at": now_iso(),
                },
                timeout=30,
            )
        else:
            resp = requests.post(
                f"{SUPABASE_URL}/rest/v1/wiki_concepts",
                headers=HEADERS,
                json={
                    "slug": slug,
                    "name": data["name"],
                    "category": concept_category(data["name"]),
                    "mention_count": data["count"],
                    "first_seen": today,
                    "last_mentioned": today,
                    "sources": data["sources"][:10],
                },
                timeout=30,
            )
        if resp.status_code in (200, 201, 204):
            written += 1
        else:
            errors.append(f"{slug} : HTTP {resp.status_code}")
    if errors:
        raise RuntimeError(f"{len(errors)} écriture(s) refusée(s) : " + ", ".join(errors[:5]))
    return written


def week_windows(today):
    """Fenêtres (début, fin) incluses : semaine ISO en cours jusqu'à aujourd'hui,
    même nombre de jours la semaine précédente, semaine précédente entière."""
    start = today - timedelta(days=today.weekday())
    elapsed = (today - start).days
    prev_start = start - timedelta(days=7)
    return ((start, today),
            (prev_start, prev_start + timedelta(days=elapsed)),
            (prev_start, start - timedelta(days=1)))


def signal_trend(current, prev_same, prev_full):
    """Tendance d'un terme, à périmètre égal.

    « new » : absent de toute la semaine précédente. Sinon on compare la semaine
    en cours aux MÊMES jours de la semaine précédente : un lundi, lundi contre
    lundi. Avant, le cumul partiel était comparé à une semaine entière, et tout
    passait « en baisse » en début de semaine.
    """
    if prev_full == 0:
        return "new"
    if prev_same == 0:
        return "rising" if current > 0 else "stable"
    if current > prev_same * 1.5:
        return "rising"
    if current < prev_same * 0.5:
        return "declining"
    return "stable"


def build_signal_rows(week_start, current, prev_same, prev_full, max_sources=10):
    """Lignes signal_tracking de la semaine : un terme, son nombre d'articles, sa tendance."""
    rows = []
    for slug, data in current.items():
        rows.append({
            "term": data["name"],
            "week_start": week_start.isoformat(),
            "mention_count": data["count"],
            "sources": data["sources"][:max_sources],
            "trend": signal_trend(data["count"],
                                  prev_same.get(slug, {}).get("count", 0),
                                  prev_full.get(slug, {}).get("count", 0)),
        })
    rows.sort(key=lambda r: (-r["mention_count"], r["term"]))
    return rows


def stale_signal_terms(existing_terms, rows):
    """Termes enregistrés cette semaine que le recalcul ne retrouve plus."""
    fresh = {r["term"] for r in rows}
    return sorted({t for t in existing_terms if t} - fresh)


def fetch_articles_between(start, end, page_size=1000):
    """Articles de la veille dont fetch_date est dans [start, end], paginés."""
    rows, offset = [], 0
    while True:
        page = sb_select("articles", {
            "select": "url,title,summary,fetch_date",
            "fetch_date": [f"gte.{start.isoformat()}", f"lte.{end.isoformat()}"],
            "order": "fetch_date.desc,url.asc",
            "limit": page_size,
            "offset": offset,
        })
        rows.extend(page)
        if len(page) < page_size:
            return rows
        offset += page_size


def refresh_week_signals(today=None):
    """Recalcule les signaux de la semaine ISO en cours depuis les articles en base.

    Chaque terme vaut le NOMBRE D'ARTICLES de la semaine qui le citent en mot
    entier. Le calcul repart de la base à chaque run : un run relancé ne double
    plus rien, et la semaine en cours est réécrite en entier avec la nouvelle
    méthode, y compris ses premiers jours comptés à l'ancienne (les lignes qui
    ne correspondent plus à aucun article sont retirées). Les semaines passées
    gardent leurs comptes d'origine (sous-chaînes) : la série a une rupture la
    semaine où cette méthode arrive en production, tant qu'elles ne sont pas
    recomptées. La tendance compare à la semaine précédente recomptée en mémoire
    avec la même méthode, sans la réécrire.
    """
    today = today or today_utc()
    (week_start, _), (prev_start, prev_same_end), (_, prev_end) = week_windows(today)
    current = fetch_articles_between(week_start, today)
    if not current:
        print("   Aucun article de la semaine en base : signaux inchangés.")
        return {"rows": 0, "removed": 0, "articles": 0}
    previous = fetch_articles_between(prev_start, prev_end)
    cut = prev_same_end.isoformat()
    prev_same = [a for a in previous if (a.get("fetch_date") or "") <= cut]
    rows = build_signal_rows(week_start, extract_concepts(current),
                             extract_concepts(prev_same), extract_concepts(previous))
    if not prev_same:
        # Aucun passage ces jours-là la semaine d'avant : rien à quoi comparer,
        # donc aucune hausse à annoncer.
        for row in rows:
            if row["trend"] == "rising":
                row["trend"] = "stable"
    if rows:
        resp = requests.post(
            f"{SUPABASE_URL}/rest/v1/signal_tracking",
            params={"on_conflict": "term,week_start"},
            headers={**HEADERS, "Prefer": "resolution=merge-duplicates,return=minimal"},
            json=rows,
            timeout=30,
        )
        if resp.status_code not in (200, 201, 204):
            raise RuntimeError(f"écriture refusée : HTTP {resp.status_code} {short_text(resp.text, 120)}")
    existing = sb_select("signal_tracking", {"select": "term",
                                             "week_start": f"eq.{week_start.isoformat()}"})
    stale = stale_signal_terms((r.get("term") for r in existing), rows)
    for term in stale:
        resp = requests.delete(
            f"{SUPABASE_URL}/rest/v1/signal_tracking",
            params={"term": f"eq.{term}", "week_start": f"eq.{week_start.isoformat()}"},
            headers=HEADERS,
            timeout=30,
        )
        if resp.status_code not in (200, 204):
            raise RuntimeError(f"retrait de « {term} » refusé : HTTP {resp.status_code}")
    print(f"   → {len(rows)} terme(s) cette semaine, sur {len(current)} article(s) "
          f"depuis le {week_start.isoformat()}"
          + (f" ; {len(stale)} ligne(s) de l'ancien comptage retirée(s)" if stale else ""))
    return {"rows": len(rows), "removed": len(stale), "articles": len(current)}


def recount_signals(weeks, today=None):
    """Recompte les `weeks` semaines finies d'avant celle-ci, en mots entiers.

    À lancer une fois, à la main : les semaines d'avant le 2026-12-21 gardent
    l'ancien comptage, et un sigle comme RAG y vaut dix fois trop. Ni collecte, ni
    appel à Gemini.
    """
    monday = week_windows(today or today_utc())[0][0]
    for back in range(weeks, 0, -1):
        refresh_week_signals(today=monday - timedelta(days=7 * back - 6))


# ─── STEP 6 : WEB SEARCH VIA GEMINI ──────────────────────────────────────────

def web_search_ai_news():
    """Recherche web temps réel via Gemini grounding (outil google_search).

    Rend (résultats réussis, échecs). Un échec n'est JAMAIS rangé comme
    résultat : jusqu'au 2026-11-24, « Erreur: 400 … » partait dans le prompt du
    brief et le journal annonçait « 5 recherches web complétées » quand les
    cinq avaient échoué.
    """
    today = datetime.now().strftime("%d %B %Y")

    queries = [
        f"Claude Anthropic new features updates {today}",
        f"ChatGPT OpenAI new features announcements {today}",
        f"Gemini Google AI new capabilities {today}",
        f"AI startup funding announcements {today}",
        f"AI regulation Europe energy sector {today}",
    ]

    results, failures = [], []
    for n, query in enumerate(queries):
        prompt = (
            f"Recherche les dernières actualités sur : {query}. "
            f"Résume en 3-4 points factuels avec les URLs des sources. Sois très concis."
        )
        try:
            response = call_gemini(
                prompt,
                pipeline="main.py",
                step="web_search_grounded",
                model_name=GEMINI_MODEL,
                use_grounding=True,
                attempts=2,
                max_wait_s=10,
            )
            text = (getattr(response, "text", None) or "").strip()
        except Exception as e:  # noqa: BLE001
            failures.append((query, short_error(e)))
            code = gemini_error_code(e)
            if isinstance(e, GeminiDeadline) or code in REFUSED_GEMINI_CODES:
                # Requête refusée ou temps épuisé : les suivantes échoueraient pareil.
                for rest in queries[n + 1:]:
                    failures.append((rest, "sautée (même cause)"))
                break
            continue
        if not text:
            failures.append((query, "réponse vide"))
            continue
        results.append({"query": query, "result": text})

    print(f"   → {len(results)}/{len(queries)} recherches web réussies (grounding=on)")
    for query, why in failures:
        print(f"   [AVERT] « {short_text(query, 60)} » : {why}")
    return results, failures


# ─── STEP 7 : GENERATE BRIEF ─────────────────────────────────────────────────

BRIEF_MIN_CHARS = 500  # les briefs valides font 4 900 caractères et plus


def build_brief_prompt(articles, web_results, today_label):
    articles_text = "\n\n".join([
        f"[{a['source']} | {a['section']}] {a['title']} ({a['date']})\n{a['summary'][:300]}\nURL: {a['link']}"
        for a in articles[:80]  # Limiter pour rester dans le context
    ])

    if web_results:
        web_text = "\n\n".join([
            f"[WEB SEARCH] {r['query']}\n{r['result'][:500]}"
            for r in web_results
        ])
    else:
        web_text = "(aucune recherche web disponible aujourd'hui : appuie-toi sur les articles RSS)"

    return f"""Tu es un expert senior en intelligence artificielle. Tu génères le "Brief du jour" d'un cockpit IA personnel pour un manager en transformation digitale, utilisateur intensif d'IA générative, qui s'intéresse à tous les secteurs d'application de l'IA (tech, santé, énergie, industrie, finance, SaaS, services, etc.).

Date : {today_label} | {len(articles)} articles analysés + {len(web_results)} recherches web.

ARTICLES RSS :
{articles_text}

RECHERCHES WEB TEMPS RÉEL :
{web_text}

Génère UNIQUEMENT du HTML valide (pas de balises html/head/body, pas de markdown).

Structure exacte :

<div class="macro-block">
<p class="macro-text">ANALYSE MACRO 4-5 phrases : tendances de fond du jour, signal faible important, ce que ça dit du marché IA. Mentionne les secteurs d'application concrets quand pertinent (santé, énergie, industrie, finance, retail, etc.).</p>
</div>

<div class="user-block">
<div class="user-title">Ce qui change pour toi aujourd'hui</div>
<ul class="user-list">
<li><strong>Accroche de 2 à 6 mots</strong> : item concret sur un nouveau modèle/outil/capability</li>
<li><strong>Accroche de 2 à 6 mots</strong> : item sur productivité et workflow IA avancé</li>
<li><strong>Accroche de 2 à 6 mots</strong> : item prompt engineering tip ou agent insight</li>
<li><strong>Accroche de 2 à 6 mots</strong> : item sur ce qu'un manager en transformation digitale doit surveiller</li>
</ul>
</div>

<div class="top5-label">Top 5 incontournables du jour</div>

[Répète 5 fois ce bloc pour les 5 news les plus importantes :]
<div class="top-card">
<div class="top-meta"><span class="src-badge">SOURCE</span><span class="top-date">DATE</span></div>
<a href="URL_EXACTE" class="top-link" target="_blank">TITRE DE L'ARTICLE</a>
<p class="top-desc">Résumé analytique 2-3 phrases : quoi, pourquoi c'est important, impact concret.</p>
<span class="top-section">SECTION</span>
</div>

RÈGLES :
- Utilise UNIQUEMENT des URLs tirées des articles fournis (pas d'URLs inventées)
- Pour src-badge : utilise le nom exact de la source
- Pour top-section : utilise un des tags (claude, updates, llm, agents, finserv, tools, biz, reg, papers, energy)
- Sois analytique et factuel, pas promotionnel
- Si tu détectes un signal faible (terme nouveau qui revient 3+ fois), mentionne-le explicitement
"""


def clean_brief_html(text):
    """HTML du brief prêt à enregistrer, ou None s'il ne ressemble pas à un brief.

    Un message d'erreur ne doit JAMAIS devenir la synthèse du jour : 17 briefs
    sur 91 valaient « <p>Erreur de génération : 503… » entre août et novembre.
    """
    if not text:
        return None
    html = text.strip()
    html = re.sub(r"^```(?:html)?\s*", "", html)
    html = re.sub(r"\s*```$", "", html).strip()
    if len(html) < BRIEF_MIN_CHARS:
        return None
    head = normalize_text(html[:300])
    if "erreur de generation" in head or head.startswith("<p>erreur"):
        return None
    low = html.lower()
    if "<p" not in low and "<div" not in low:
        return None
    return html


def repair_brief_links(html, articles):
    """Rapproche chaque lien du brief d'un article collecté ; rend (html, liens retirés).

    Le modèle retire parfois les paramètres ou la barre finale d'une adresse, et en
    compose d'autres : l'écran ne reliait plus la carte à son article, ou menait
    ailleurs. Une adresse approchée retrouve la sienne, si une seule convient ; une
    adresse inconnue perd son lien, le titre reste.
    """
    def bare(url):
        return re.sub(r"[?#].*$", "", url).rstrip("/").lower()

    exact, near = {a["link"] for a in articles}, {}
    for link in exact:
        near.setdefault(bare(link), set()).add(link)
    removed = 0

    def fix(match):
        nonlocal removed
        url = match.group(1).replace("&amp;", "&").strip()
        found = {url} if url in exact else near.get(bare(url), set())
        if len(found) == 1:
            return ' href="' + next(iter(found)).replace("&", "&amp;").replace('"', "%22") + '"'
        removed += 1
        return ""

    return re.sub(r'\shref="([^"]*)"', fix, html), removed


def generate_brief(articles, web_results):
    """Rend le HTML du brief, ou lève : l'appelant n'enregistre alors rien."""
    prompt = build_brief_prompt(articles, web_results, datetime.now().strftime("%A %d %B %Y"))
    response = call_gemini(
        prompt,
        pipeline="main.py",
        step="brief_generation",
        model_name=GEMINI_MODEL,
    )
    html = clean_brief_html(getattr(response, "text", None))
    if not html:
        raise ValueError("réponse de Gemini inexploitable (vide, trop courte ou sans HTML)")
    html, removed = repair_brief_links(html, articles)
    if removed:
        print(f"   [AVERT] {removed} lien(s) du brief hors des articles collectés, retiré(s)")
    return html


def save_brief(brief_html, article_count):
    """Écrit le brief du jour (une ligne par date). Lève si la base refuse."""
    today_key = today_utc().isoformat()
    resp = requests.post(
        f"{SUPABASE_URL}/rest/v1/daily_briefs",
        headers=HEADERS_UPSERT,
        json={
            "date": today_key,
            "brief_html": brief_html,
            "article_count": article_count,
        },
        timeout=30,
    )
    if resp.status_code not in (200, 201):
        raise RuntimeError(f"HTTP {resp.status_code} {short_text(resp.text, 120)}")
    print("   → Brief sauvegardé")
    return True


# ─── STEP 8 : RECHERCHE ARTICLES RTE ────────────────────────────────────────

# Requêtes RTE groupées par jour (rotation lun-ven)
RTE_SEARCH_QUERIES = {
    0: [  # Lundi
        ("Jira", "AI Jira automation agile project management 2025 2026"),
        ("Jira", "Jira AI assistant plugin sprint backlog management"),
    ],
    1: [  # Mardi
        ("Confluence", "AI Confluence documentation automation knowledge base"),
        ("Slack", "AI Slack bot workflow standup automation enterprise"),
    ],
    2: [  # Mercredi
        ("Excel", "AI Excel reporting automation agile metrics dashboard"),
        ("Excel", "AI spreadsheet automation PI planning velocity tracking"),
    ],
    3: [  # Jeudi
        ("SAFe", "AI SAFe Release Train Engineer tools best practices 2025"),
        ("SAFe", "AI program increment planning agile at scale automation"),
    ],
    4: [  # Vendredi
        ("Agile", "AI agile coaching retrospective analysis tools 2025"),
        ("Agile", "AI risk management agile portfolio dependency tracking"),
    ],
}


def search_rte_articles():
    """Recherche web d'articles RTE concrets via Gemini grounding (2 queries/jour, rotation)."""
    today = datetime.now()
    weekday = today.weekday()

    if weekday > 4:  # Pas le weekend
        print("   Weekend — skip RTE search")
        return 0

    queries = RTE_SEARCH_QUERIES.get(weekday, RTE_SEARCH_QUERIES[0])

    articles, errors = [], []
    for tool_label, query in queries:
        try:
            prompt = (
                f"Find 3-5 recent articles about: {query}. "
                f"For each article, give the exact title, the full URL, and a 1-2 sentence summary. "
                f"Format each article as:\n"
                f"TITLE: ...\nURL: ...\nSUMMARY: ...\n\n"
                f"Only include real articles with real URLs. Be factual."
            )
            response = call_gemini(
                prompt,
                pipeline="main.py",
                step="rte_search_grounded",
                model_name="gemini-2.5-flash-lite",
                use_grounding=True,
            )
            text = response.text or ""

            # Parser les articles du texte Gemini
            parsed = _parse_rte_articles(text, tool_label, query)
            articles.extend(parsed)
        except Exception as e:
            print(f"   [WARN] RTE search '{tool_label}': {e}")
            errors.append(e)

    if not articles:
        if errors:
            raise errors[0]  # run_step le range dans le verdict
        print("   Aucun article RTE trouvé")
        return 0

    # Purger les articles > 30 jours
    cutoff = (today - timedelta(days=30)).strftime("%Y-%m-%d")
    requests.delete(
        f"{SUPABASE_URL}/rest/v1/rte_articles?fetch_date=lt.{cutoff}",
        headers=HEADERS,
        timeout=30,
    )

    # Sauvegarder les nouveaux articles (ignore duplicates sur url)
    rows = [{
        "topic": a["tool_label"],
        "tool_label": a["tool_label"],
        "title": a["title"],
        "url": a["url"],
        "snippet": a.get("snippet", ""),
        "source_name": a.get("source_name", ""),
        "fetch_date": today.strftime("%Y-%m-%d"),
        "search_query": a["query"],
    } for a in articles]

    # ?on_conflict=url : sans lui, PostgREST résout ignore-duplicates sur la PK
    # id et le moindre doublon d'URL (contrainte UNIQUE) fait rejeter TOUT le
    # lot en 409, comme les 2026-10-30 et 2026-11-05.
    resp = requests.post(
        f"{SUPABASE_URL}/rest/v1/rte_articles?on_conflict=url",
        headers=HEADERS,
        json=rows,
        timeout=30,
    )
    if resp.status_code not in (200, 201):
        raise RuntimeError(f"écriture refusée : HTTP {resp.status_code} {short_text(resp.text, 120)}")

    print(f"   → {len(rows)} articles RTE sauvegardés ({', '.join(q[0] for q in queries)})")
    return len(rows)


def _parse_rte_articles(text, tool_label, query):
    """Parse le texte Gemini pour extraire titre/URL/snippet."""
    articles = []
    # Regex pour extraire les URLs du texte
    url_pattern = re.compile(r'https?://[^\s\)\]\"\'<>]+')

    # Essayer le format structuré TITLE/URL/SUMMARY
    blocks = re.split(r'\n(?=TITLE:|(?:\d+[\.\)]?\s))', text)
    for block in blocks:
        title_m = re.search(r'TITLE:\s*(.+)', block)
        url_m = re.search(r'URL:\s*(https?://[^\s\)\]\"\'<>]+)', block)
        summary_m = re.search(r'SUMMARY:\s*(.+)', block, re.DOTALL)

        if title_m and url_m:
            title = title_m.group(1).strip().strip('*[]')
            url = url_m.group(1).strip().rstrip('.,;)')
            snippet = summary_m.group(1).strip()[:300] if summary_m else ""
            # Extraire le nom de domaine comme source
            domain_m = re.search(r'https?://(?:www\.)?([^/]+)', url)
            source = domain_m.group(1) if domain_m else ""
            articles.append({
                "tool_label": tool_label,
                "title": title[:200],
                "url": url,
                "snippet": snippet,
                "source_name": source,
                "query": query,
            })

    # Fallback : extraire les URLs brutes si le format structuré n'a rien donné
    if not articles:
        urls = url_pattern.findall(text)
        for url in urls[:5]:
            url = url.rstrip('.,;)')
            articles.append({
                "tool_label": tool_label,
                "title": f"Article: {tool_label} AI",
                "url": url,
                "snippet": "",
                "source_name": "",
                "query": query,
            })

    return articles


# ─── STEP 9 : FICHES DU WIKI ─────────────────────────────────────────────────

# L'analyse hebdo Claude qui écrivait les fiches est retirée (ADR-58) : sans
# cette étape, un concept détecté entrait au wiki avec un extrait vide (QLoRA,
# Smart grid, LLMOps et Red teaming au 2026-11-24). Gemini les écrit désormais,
# au plus WIKI_FICHES_PER_DAY par jour, dans le format des 53 fiches existantes.
WIKI_FICHES_PER_DAY = 3
WIKI_FICHE_LEVELS = (
    ("summary_beginner", 700),
    ("summary_intermediate", 1100),
    ("summary_advanced", 1500),
)

# Aucune donnée personnelle dans ce prompt : seulement les noms et slugs du
# glossaire, sur le palier gratuit de Gemini.
WIKI_FICHE_PROMPT = """Tu es un expert en IA qui écrit des fiches pédagogiques en français pour le glossaire d'une veille technologique.
Pour chaque concept ci-dessous, tu génères 3 niveaux d'explication.

CONCEPTS À RÉDIGER (slug : nom) :
{concepts}

CONCEPTS DU GLOSSAIRE (slugs autorisés dans related_concepts) :
{known}

Réponds UNIQUEMENT par un tableau JSON valide, sans texte autour ni backticks, un objet par concept à rédiger :
[
  {{
    "slug": "slug exact du concept, tel qu'il est donné plus haut",
    "summary_beginner": "Explication en 2-3 phrases simples, comme si tu expliquais à quelqu'un qui découvre l'IA. Pas de jargon.",
    "summary_intermediate": "Explication en 3-4 phrases avec vocabulaire technique. Comment ça marche concrètement, quand l'utiliser.",
    "summary_advanced": "Explication technique approfondie en 4-5 phrases. Architecture, compromis, état de l'art, comparaison avec les alternatives.",
    "related_concepts": ["slug-concept-1", "slug-concept-2"]
  }}
]

Règles :
- Texte brut : ni HTML, ni markdown, ni lien.
- related_concepts : 2 à 5 slugs pris UNIQUEMENT dans la liste des concepts du glossaire.
- Sois concis et factuel. Chaque niveau doit apporter de la valeur par rapport au précédent.
"""


def build_wiki_prompt(todo, known):
    """Prompt des fiches : uniquement des slugs et des noms de concepts."""
    concepts = "\n".join(f"- {c['slug']} : {c.get('name') or c['slug']}" for c in todo)
    known_txt = "\n".join(f"- {k['slug']} : {k.get('name') or k['slug']}"
                          for k in known if k.get("slug")) or "(aucun)"
    return WIKI_FICHE_PROMPT.format(concepts=concepts, known=known_txt)


def clean_fiche_text(value, limit):
    """Texte brut d'un niveau de fiche : balises retirées, espaces repliés, longueur bornée."""
    if not isinstance(value, str):
        return ""
    text = " ".join(re.sub(r"<[^>]+>", " ", value).split())
    if len(text) <= limit:
        return text
    cut = text[:limit]
    end = cut.rfind(". ")
    return cut[:end + 1] if end >= limit // 2 else cut.rstrip() + "…"


def parse_wiki_fiches(text, todo, known_slugs):
    """Fiches exploitables de la réponse de Gemini : un slug demandé, trois niveaux
    non vides, des concepts liés pris dans le glossaire. Le reste est jeté."""
    data = safe_json_parse(text)
    if isinstance(data, dict):
        data = data["fiches"] if isinstance(data.get("fiches"), list) else [data]
    if not isinstance(data, list):
        return []
    wanted = {c["slug"] for c in todo}
    by_name = {normalize_text(c.get("name") or "").strip(): c["slug"] for c in todo}
    known_slugs = set(known_slugs)
    out, seen = [], set()
    for item in data:
        if not isinstance(item, dict):
            continue
        slug = str(item.get("slug") or "").strip()
        if slug not in wanted:
            slug = by_name.get(normalize_text(str(item.get("name") or "")).strip(), "")
        if not slug or slug in seen:
            continue
        fiche = {"slug": slug}
        for key, limit in WIKI_FICHE_LEVELS:
            fiche[key] = clean_fiche_text(item.get(key), limit)
        if not all(fiche[key] for key, _ in WIKI_FICHE_LEVELS):
            continue
        related = []
        for other in item.get("related_concepts") or []:
            if (isinstance(other, str) and other in known_slugs and other != slug
                    and other not in related):
                related.append(other)
        fiche["related_concepts"] = related[:5]
        out.append(fiche)
        seen.add(slug)
    return out


def write_wiki_fiches(limit=WIKI_FICHES_PER_DAY):
    """Écrit la fiche des concepts qui n'en ont pas. Rend (slugs écrits, slugs restés vides).

    La mise à jour ne vise que les lignes encore sans fiche : une fiche écrite
    entre-temps n'est jamais écrasée.
    """
    todo = sb_select("wiki_concepts", {
        "select": "slug,name",
        "or": "(summary_beginner.is.null,summary_beginner.eq.)",
        "order": "mention_count.desc.nullslast,slug.asc",
        "limit": limit,
    })
    if not todo:
        print("   Tous les concepts du wiki ont leur fiche.")
        return [], []
    known = sb_select("wiki_concepts", {"select": "slug,name", "order": "slug.asc", "limit": 1000})
    print(f"   {len(todo)} concept(s) sans fiche : {', '.join(c['slug'] for c in todo)}")
    response = call_gemini(
        build_wiki_prompt(todo, known),
        pipeline="main.py",
        step="wiki_fiches",
        model_name=GEMINI_MODEL,
        json_output=True,
        attempts=3,
    )
    fiches = parse_wiki_fiches(getattr(response, "text", None), todo,
                               {k["slug"] for k in known if k.get("slug")})
    if not fiches:
        print("   Réponse de Gemini inexploitable : aucune fiche complète.")
    written = []
    for fiche in fiches:
        payload = {key: fiche[key] for key, _ in WIKI_FICHE_LEVELS}
        payload["related_concepts"] = fiche["related_concepts"]
        payload["updated_at"] = now_iso()
        resp = requests.patch(
            f"{SUPABASE_URL}/rest/v1/wiki_concepts",
            params={"slug": f"eq.{fiche['slug']}",
                    "or": "(summary_beginner.is.null,summary_beginner.eq.)",
                    "select": "slug"},
            headers={**HEADERS, "Prefer": "return=representation"},
            json=payload,
            timeout=30,
        )
        if resp.status_code not in (200, 204):
            raise RuntimeError(f"fiche {fiche['slug']} refusée : HTTP {resp.status_code}")
        if resp.status_code == 204 or resp.json():
            written.append(fiche["slug"])
        else:
            print(f"   {fiche['slug']} : fiche déjà rédigée entre-temps, rien d'écrasé.")
    produced = {f["slug"] for f in fiches}
    missing = [c["slug"] for c in todo if c["slug"] not in produced]
    return written, missing


# ─── STEP 10 : EMAIL NOTIFICATION ────────────────────────────────────────────

def email_configured():
    return bool(GMAIL_ADDRESS and GMAIL_APP_PWD and RECIPIENT_EMAIL)


def send_notification_email(article_count, concept_count, signal_count):
    """Envoie le mail du jour. Lève sur un échec SMTP : `main()` en fait un avertissement."""
    today = datetime.now().strftime("%d/%m/%Y")
    subject = f"🧠 AI Cockpit : {article_count} articles | {today}"

    html = f"""<html><body style="font-family:-apple-system,BlinkMacSystemFont,sans-serif;max-width:500px;margin:0 auto;padding:20px">
<div style="text-align:center;padding:32px 20px">
  <div style="font-size:32px;margin-bottom:12px">🧠</div>
  <h1 style="font-size:22px;font-weight:600;margin:0 0 8px">AI Cockpit, {today}</h1>
  <p style="color:#666;font-size:14px;margin:0 0 24px">
    {article_count} articles · {concept_count} concepts mis à jour · {signal_count} signaux cette semaine
  </p>
  <a href="{SITE_URL}" target="_blank"
     style="display:inline-block;background:#7c6fea;color:white;text-decoration:none;
            padding:14px 32px;border-radius:8px;font-weight:600;font-size:15px">
    Ouvrir le cockpit →
  </a>
</div>
</body></html>"""

    plain = f"AI Cockpit du {today} : {article_count} articles, {concept_count} concepts. {SITE_URL}"
    msg = MIMEMultipart("alternative")
    msg["Subject"] = subject
    msg["From"] = f"AI Cockpit <{GMAIL_ADDRESS}>"
    msg["To"] = RECIPIENT_EMAIL
    msg.attach(MIMEText(plain, "plain", "utf-8"))
    msg.attach(MIMEText(html, "html", "utf-8"))

    with smtplib.SMTP_SSL("smtp.gmail.com", 465, timeout=30) as server:
        server.login(GMAIL_ADDRESS, GMAIL_APP_PWD)
        server.sendmail(GMAIL_ADDRESS, RECIPIENT_EMAIL, msg.as_string())
    print("   → Mail envoyé")
    return True


# ─── MAIN ─────────────────────────────────────────────────────────────────────

def run_step(label, fn, problems, *, blocking, default=None):
    """Exécute une étape sans jamais laisser son échec tuer le run.

    L'échec n'est pas avalé : il est imprimé et rangé dans `problems`, puis
    `pipeline_verdict()` en fait un code 1 (étape bloquante, ou refus définitif
    de Gemini) ou un avertissement, à la toute fin, en nommant l'étape. On rougit
    après avoir tout écrit, jamais à la place.
    """
    try:
        return fn()
    except Exception as exc:  # noqa: BLE001 (c'est précisément le but)
        detail = short_error(exc)
        blocking = blocking or gemini_error_code(exc) in REFUSED_GEMINI_CODES
        print(f"   {'[ÉCHEC]' if blocking else '[AVERT]'} {label} : {detail}")
        problems["failures" if blocking else "warnings"].append((label, detail))
        return default


def report_verdict(article_count, issues, problems=None, last_seen=None):
    """Imprime le verdict et rend le code de sortie du process."""
    problems = problems or {}
    code, messages = pipeline_verdict(article_count, issues,
                                      failures=problems.get("failures", ()),
                                      warnings=problems.get("warnings", ()),
                                      last_seen=last_seen)
    for msg in messages:
        level = "error" if msg.startswith("[ÉCHEC]") else (
            "warning" if msg.startswith("[AVERT]") else None)
        emit(level, msg)
    print("Verdict : rouge." if code else "Verdict : vert.")
    return code


def main():
    print("=" * 60)
    print("AI COCKPIT : pipeline quotidien de la veille")
    print("=" * 60)
    problems = {"failures": [], "warnings": []}

    print("\n[1/10] Ping Supabase (anti-pause)")
    ping_supabase()

    print("\n[2/10] Collecte des flux RSS")
    articles, feed_issues = fetch_recent_articles()
    if not articles:
        # Seul cas où l'on saute la suite : elle travaille sur `articles`.
        print("[AVERT] Aucun article RSS : les étapes 3 à 10 n'ont rien à traiter.")
        return report_verdict(0, feed_issues, problems)

    # La récolte part en base AVANT tout appel Gemini : un 503, un quota épuisé
    # ou un appel pendu ne peuvent plus coûter les articles du jour.
    print("\n[3/10] Sauvegarde des articles en base")
    saved = run_step("Sauvegarde des articles", lambda: save_to_supabase(articles),
                     problems, blocking=True)
    new_articles = []
    if saved is not None:
        if saved.errors:
            problems["failures"].append(("Sauvegarde des articles", " ; ".join(saved.errors[:3])))
        new_articles = [a for a in articles if a["link"] in saved.inserted]

    print("\n[4/10] Compteurs du wiki (articles nouveaux)")
    concept_count = run_step("Compteurs du wiki",
                             lambda: update_wiki_mentions(extract_concepts(new_articles)),
                             problems, blocking=True, default=0)
    print(f"   → {concept_count} concept(s) mis à jour, "
          f"cités par {len(new_articles)} article(s) nouveau(x)")

    print("\n[5/10] Signaux de la semaine")
    signals = run_step("Signaux de la semaine", refresh_week_signals, problems,
                       blocking=True)
    signal_count = signals["rows"] if signals else 0

    print("\n[6/10] Recherche web temps réel")
    web_results, web_failures = run_step("Recherche web", web_search_ai_news, problems,
                                         blocking=False, default=([], []))
    if web_failures:
        refused = not web_results and web_failures[0][1][:3] in map(str, REFUSED_GEMINI_CODES)
        problems["failures" if refused else "warnings"].append((
            "Recherche web",
            f"{len(web_failures)} requête(s) sans résultat, dont « {web_failures[0][1]} »"))

    print("\n[7/10] Brief du jour")
    # Le récent d'abord, puis ce qui arrive en retard sur sa date.
    arrived = {a["link"] for a in new_articles}
    for_brief = sorted((a for a in articles if a.get("recent", True) or a["link"] in arrived),
                       key=lambda a: not a.get("recent", True))
    brief_html = run_step("Brief du jour", lambda: generate_brief(for_brief, web_results),
                          problems, blocking=False) if for_brief else None
    if brief_html:
        run_step("Sauvegarde du brief", lambda: save_brief(brief_html, len(for_brief)),
                 problems, blocking=False)
    else:
        print("   Rien n'est enregistré : le dernier brief valide reste affiché.")

    print("\n[8/10] Articles RTE")
    run_step("Articles RTE", search_rte_articles, problems, blocking=False, default=0)

    print("\n[9/10] Fiches du wiki")
    written, missing = run_step("Fiches du wiki", write_wiki_fiches, problems,
                                blocking=False, default=([], None))
    if written:
        print(f"   → {len(written)} fiche(s) rédigée(s) : {', '.join(written)}")
    if missing:
        problems["warnings"].append((
            "Fiches du wiki",
            f"{len(missing)} concept(s) toujours sans fiche ({', '.join(missing)}), "
            f"nouvel essai demain"))

    print("\n[10/10] Mail de notification")
    if not email_configured():
        print("   Mail non configuré (GMAIL_ADDRESS, GMAIL_APP_PASSWORD ou "
              "RECIPIENT_EMAIL absent) : étape sautée.")
    else:
        run_step("Mail de notification",
                 lambda: send_notification_email(len(for_brief), concept_count, signal_count),
                 problems, blocking=False)

    try:
        last_seen = last_article_dates(feed_issues)
    except Exception as e:  # noqa: BLE001 (simple précision du verdict)
        print(f"   (date du dernier article des flux indisponibles illisible : {short_error(e)})")
        last_seen = {}

    print("\n" + "=" * 60)
    if problems["failures"]:
        marque = "Pipeline terminé avec des étapes en échec"
    elif problems["warnings"]:
        marque = f"Pipeline terminé, {len(problems['warnings'])} avertissement(s)"
    else:
        marque = "Pipeline terminé"
    print(f"{marque} : {len(articles)} articles, {concept_count} concept(s) au wiki, "
          f"{signal_count} signal(s) cette semaine")
    print("=" * 60)

    # Verdict tout à la fin, une fois les 10 étapes passées : articles, signaux,
    # brief et fiches sont déjà écrits. Rougir ici alerte sans rien détruire.
    return report_verdict(len(articles), feed_issues, problems, last_seen=last_seen)


if __name__ == "__main__":
    if "--recount-signals" in sys.argv:
        recount_signals(min(26, int(sys.argv[sys.argv.index("--recount-signals") + 1])))
        sys.exit(0)
    sys.exit(main())
