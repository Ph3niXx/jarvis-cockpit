#!/usr/bin/env python3
"""
Sélection quotidienne de la veille + recalibration par le feedback.

Remplace le « Top du jour » par une vraie sélection. Avant : buildTop() prenait
`order=date_fetched.desc` puis `.slice(0, 3)` — les trois derniers articles
aspirés par le crawler — et affichait un score `94 - i * 6` calculé à partir
de rien. 40 000 articles ingérés, 24 clics au total.

Deux étapes, dans cet ordre :
  1. RECALIBRAGE : quand assez de votes se sont accumulés, réécrire
     user_profile.veille_pref_rules à partir d'eux, pour que la sélection du
     jour suive déjà ces règles.
  2. PICK : choisir les 3 articles du jour et dire POURQUOI pour cet
     utilisateur précis. Le « pourquoi » remplace le score : une raison lisible
     vaut mieux qu'un nombre sans référent.

C'est la boucle de Jobs Radar (jobs_feedback → job_pref_rules), reproduite :
c'est la seule du cockpit dont on ait la preuve qu'elle fonctionne.

DÉLIBÉRÉMENT UN PIPELINE À PART, pas une étape de main.py : si cette sélection
casse, le brief doit continuer sans elle. Elle démarre à la fin de chaque run de
daily_digest (workflow_run, .github/workflows/veille-picks.yml), sans cron de
repli : chaque passage retire une nouvelle sélection et remplace celle du jour.

Cette tolérance ne couvre QUE la sélection. Si la table `articles` du jour est
vide, ce n'est pas une journée sans pick : c'est l'amont qui est mort et la
sélection qui ne peut pas tourner — on sort en erreur. Sortir vert sur ce cas a
laissé daily_digest en panne à partir du 2026-08-18 sans qu'un seul run rouge ne
le signale ; seule la sonde de fraîcheur de pipeline_health l'a vu.

Usage:
    python pipelines/veille_picks.py
    python pipelines/veille_picks.py --dry-run      (rien d'enregistré que ses appels à Gemini)
    python pipelines/veille_picks.py --date 2026-07-26
    python pipelines/veille_picks.py --recalibrate-only
    python pipelines/veille_picks.py --dry-run --verbose   (titres et raisons)

Sans --verbose, le journal ne montre que des identifiants et des comptes : il est
public, et les raisons parlent du profil.
"""

import json
import os
import re
import sys
import time
from datetime import date, datetime, timedelta, timezone

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from media_tracker_common import ask_gemini, sb_delete, sb_env, sb_get, sb_upsert, short_id  # noqa: E402

import requests  # noqa: E402
from google import genai  # noqa: E402

MODEL = "gemini-2.5-flash-lite"
N_PICKS = 3
# La lecture et le prompt : à 45 dans le prompt, un jour sur deux une partie de
# la veille n'était jamais proposée.
MAX_ARTICLES = 100

# Nouvelles tentatives sur 429 et 5xx. Le 503 « model is currently experiencing
# high demand » a laissé le 2026-11-16 sans sélection (et les 2026-11-05 et
# 2026-11-16 en rouge) faute de second essai.
RETRY_DELAYS_S = (10, 30)
RETRYABLE_CODES = frozenset({429, 500, 502, 503, 504})
_sleep = time.sleep  # remplacé par les tests


def _error_code(exc):
    code = getattr(exc, "code", None)
    if isinstance(code, int):
        return code
    m = re.match(r"\s*(\d{3})\b", str(exc))
    return int(m.group(1)) if m else None


def is_retryable(exc):
    code = _error_code(exc)
    if code is not None:
        return code in RETRYABLE_CODES and "perday" not in str(exc).lower().replace(" ", "")
    if isinstance(exc, (TimeoutError, ConnectionError)):
        return True
    name = type(exc).__name__.lower()
    return any(k in name for k in ("timeout", "connect", "remoteprotocol", "network"))


def generate_with_retry(client, url, headers, step, contents, delays=RETRY_DELAYS_S):
    """Un appel à Gemini, noté en base, avec attente croissante sur 429 / 5xx."""
    for attempt in range(len(delays) + 1):
        try:
            return ask_gemini(client, url, headers, "veille_picks.py", step, MODEL, contents)
        except Exception as exc:  # noqa: BLE001 (trié juste en dessous)
            if attempt >= len(delays) or not is_retryable(exc):
                raise
            print(f"   Gemini indisponible ({str(exc)[:80]}), "
                  f"nouvel essai dans {delays[attempt]} s")
            _sleep(delays[attempt])

# En dessous, le signal est trop mince pour réécrire des règles : on écrirait
# surtout du bruit, et une règle fausse est plus coûteuse qu'une règle absente.
MIN_VOTES_TO_RECALIBRATE = 8

PROFILE_KEYS_FOR_PROMPT = [
    "identity", "ambitions", "interests", "what_excites_me",
    "what_frustrates_me", "sectors_of_interest", "current_projects",
]

DOWN_REASONS = {
    "seen": "déjà vu ailleurs",
    "off_topic": "pas mon sujet",
    "shallow": "trop superficiel",
    "not_actionable": "rien d'actionnable",
}


def safe_json_parse(text):
    if not text:
        return None
    cleaned = re.sub(r"^```(?:json)?\s*", "", text.strip())
    cleaned = re.sub(r"\s*```$", "", cleaned)
    try:
        return json.loads(cleaned)
    except json.JSONDecodeError:
        return None


def upsert_profile(url, headers, key, value):
    h = {**headers, "Prefer": "resolution=merge-duplicates"}
    r = requests.post(
        f"{url}/rest/v1/user_profile?on_conflict=key", headers=h,
        json=[{"key": key, "value": value,
               "updated_at": datetime.now(timezone.utc).isoformat()}], timeout=30)
    r.raise_for_status()


# ── La sélection ────────────────────────────────────────────────

PICK_PROMPT = """Tu sélectionnes la veille IA du jour pour UNE personne précise.

QUI C'EST :
{profile}

CE QU'IL A APPRIS DE SES PROPRES VOTES (autorité supérieure au reste) :
{rules}

SES DERNIERS VERDICTS :
{votes}

LES ARTICLES DU JOUR :
{articles}

Choisis les {n} articles qui comptent VRAIMENT pour lui aujourd'hui, et seulement ceux-là.

Règles :
- Tu choisis parmi les articles ci-dessus UNIQUEMENT, en reprenant leur `id` exact.
- Le `why` dit pourquoi CET article compte pour LUI — pas un résumé de l'article.
  Une phrase, concrète, à la deuxième personne. Interdit : « intéressant »,
  « pertinent », « à suivre », et toute formule qui marcherait pour n'importe qui.
- Si la journée est faible, n'en retiens que 2, ou 1. Ne complète jamais pour
  faire le compte : trois articles médiocres coûtent plus cher qu'un seul bon.
- `confidence` = high seulement si l'article recoupe explicitement ses règles.

Réponds UNIQUEMENT par un tableau JSON, sans texte autour, sans backticks :
[{{"id":"<id exact>","why":"…","confidence":"low|medium|high"}}]
"""


def build_pick_prompt(profile_rows, rules, votes, articles):
    kv = {r["key"]: r.get("value") or "" for r in profile_rows}
    profile = "\n".join(f"- {k} : {kv[k]}" for k in PROFILE_KEYS_FOR_PROMPT if kv.get(k)) or "—"

    if votes:
        votes_txt = "\n".join(
            f"- {'👍' if v['verdict'] == 'up' else '👎'} « {v.get('_title', '?')} »"
            + (f" — {DOWN_REASONS.get(v.get('reason'), v.get('reason'))}" if v.get("reason") else "")
            for v in votes[:25])
    else:
        votes_txt = "(aucun vote encore — première sélection)"

    arts = "\n".join(
        f"- id={a['id']}\n  [{a.get('source') or '?'} | {a.get('section') or '?'}] {a.get('title') or ''}"
        f"\n  {(a.get('summary') or '')[:220]}"
        for a in articles[:MAX_ARTICLES])

    return PICK_PROMPT.format(profile=profile, rules=rules or "(pas encore de règles apprises)",
                              votes=votes_txt, articles=arts, n=N_PICKS)


def clean_picks(raw, articles):
    """Ne garde que des picks pointant sur un article RÉEL du jour.

    Même discipline que jp_vocab_sync : un id inventé est plausible à l'œil et
    produirait une ligne orpheline que la contrainte de clé étrangère
    rejetterait de toute façon — autant le dire ici, clairement.
    """
    if not isinstance(raw, list):
        return []
    by_id = {a["id"]: a for a in articles}
    out, seen = [], set()
    for item in raw[:N_PICKS]:
        if not isinstance(item, dict):
            continue
        aid = (item.get("id") or "").strip()
        why = (item.get("why") or "").strip()
        if aid not in by_id:
            print(f"      ✗ rejeté (id absent des articles du jour) : {aid[:40]}")
            continue
        if not why or aid in seen:
            continue
        seen.add(aid)
        conf = item.get("confidence")
        out.append({
            "article_id": aid,
            "rank": len(out) + 1,
            "why": why,
            "confidence": conf if conf in ("low", "medium", "high") else None,
        })
    return out


# ── Le recalibrage ──────────────────────────────────────────────

RECAL_PROMPT = """Voici les verdicts d'un utilisateur sur sa veille IA quotidienne.

{votes}

Écris les RÈGLES DE SÉLECTION que ces verdicts révèlent, pour guider les
prochaines sélections. Écris à la deuxième personne, comme un mémo qu'il
relirait.

Règles de rédaction :
- Ne déduis que ce que les verdicts soutiennent réellement. Un seul 👎 sur un
  sujet n'est pas une règle, c'est un cas.
- Sépare clairement CE QU'IL VEUT de CE QU'IL REJETTE.
- Sois spécifique : « tu rejettes les annonces de levées de fonds sans produit
  derrière » est utile, « tu aimes le concret » ne l'est pas.
- Maximum 12 lignes. Si les verdicts ne soutiennent que 3 règles, n'en écris que 3.

Réponds en texte brut, sans titre ni préambule."""


def recalibrate(client, url, headers, votes, dry_run):
    if len(votes) < MIN_VOTES_TO_RECALIBRATE:
        print(f"   {len(votes)} vote(s) — seuil de recalibrage à {MIN_VOTES_TO_RECALIBRATE}, on attend.")
        return False

    votes_txt = "\n".join(
        f"- {'👍 gardé' if v['verdict'] == 'up' else '👎 rejeté'} : « {v.get('_title', '?')} »"
        + (f" ({DOWN_REASONS.get(v.get('reason'), v.get('reason'))})" if v.get("reason") else "")
        + (f" [{v.get('_section')}]" if v.get("_section") else "")
        for v in votes[:80])

    resp = generate_with_retry(client, url, headers, "recalibrage", RECAL_PROMPT.format(votes=votes_txt))
    rules = (resp.text or "").strip()
    if not rules:
        print("   [ERREUR] Recalibrage : réponse vide, règles inchangées.")
        return False

    print(f"   Règles réécrites : {len(rules.splitlines())} ligne(s).")
    if "--verbose" in sys.argv:
        for line in rules.splitlines():
            print(f"      {line}")

    if not dry_run:
        upsert_profile(url, headers, "veille_pref_rules", rules)
        upsert_profile(url, headers, "veille_pref_updated_at",
                       f"{date.today().isoformat()} (sur {len(votes)} votes)")
    return True


def replace_picks(url, headers, day, rows):
    """Remplace la sélection du jour, et remet l'ancienne si l'écriture échoue.

    Effacer d'abord, puis écrire : l'upsert seul sur (pick_date, rank) laissait un
    rang 3 périmé quand le second tirage n'en gardait que 2, et levait sur la
    contrainte unique (pick_date, article_id) dès que deux articles échangeaient
    leur rang. Chaque relance de daily_digest relance aussi la sélection
    (workflow_run).
    """
    old = sb_get(url, headers, "daily_picks", f"pick_date=eq.{day}&select=*")
    sb_delete(url, headers, "daily_picks", f"pick_date=eq.{day}")
    for wait in (5, 15, None):
        try:
            return sb_upsert(url, headers, "daily_picks", rows, "pick_date,rank")
        except requests.RequestException:
            if wait is None:
                if old:
                    sb_upsert(url, headers, "daily_picks", old, "pick_date,rank")
                raise
            _sleep(wait)


def main():
    dry_run = "--dry-run" in sys.argv
    verbose = "--verbose" in sys.argv
    recal_only = "--recalibrate-only" in sys.argv
    day = date.today().isoformat()
    if "--date" in sys.argv:
        day = sys.argv[sys.argv.index("--date") + 1]

    api_key = os.environ.get("GEMINI_API_KEY")
    if not api_key:
        print("FATAL: GEMINI_API_KEY manquant")
        sys.exit(1)

    url, headers = sb_env()
    client = genai.Client(api_key=api_key, http_options={"timeout": 120_000})

    print("=" * 60)
    print(f"📰 VEILLE — sélection du {day}")
    print("=" * 60)

    profile_rows = sb_get(url, headers, "user_profile", "select=key,value")
    kv = {r["key"]: r.get("value") or "" for r in profile_rows}
    rules = kv.get("veille_pref_rules") or ""

    # Feedback + titres des articles votés (le verdict seul n'apprend rien).
    fb = sb_get(url, headers, "article_feedback",
                "select=article_id,verdict,reason&order=created_at.desc&limit=80")
    votes = []
    if fb:
        ids = ",".join(f['article_id'] for f in fb)
        voted = sb_get(url, headers, "articles",
                       f"id=in.({ids})&select=id,title,section")
        by_id = {a["id"]: a for a in voted}
        for f in fb:
            a = by_id.get(f["article_id"])
            votes.append({**f,
                          "_title": (a or {}).get("title", "?"),
                          "_section": (a or {}).get("section")})

    # ── Recalibrage d'abord : les règles fraîches servent à la sélection
    # du jour même. L'ordre inverse ferait perdre une journée à chaque cycle.
    print(f"\n🎯 Recalibrage ({len(votes)} votes en base)")
    try:
        recalibrated = recalibrate(client, url, headers, votes, dry_run)
    except Exception as exc:  # noqa: BLE001 (la sélection se fait avec les règles en place)
        print(f"   [ERREUR] Recalibrage : {str(exc)[:160]}, règles inchangées.")
        recalibrated = False
    if recalibrated and not dry_run:
        rules = sb_get(url, headers, "user_profile",
                       "key=eq.veille_pref_rules&select=value")[0]["value"]

    if recal_only:
        return 0

    # ── Sélection
    def articles_of(d):
        return sb_get(url, headers, "articles",
                      f"fetch_date=eq.{d}&select=id,title,summary,section,source"
                      f"&order=date_fetched.desc&limit={MAX_ARTICLES}")

    articles = articles_of(day)
    if not articles and "--date" not in sys.argv:
        # Le digest a fini avant minuit UTC et ce passage a attendu sa place :
        # ses articles sont ceux d'hier, s'ils n'ont pas déjà leur sélection.
        eve = (date.fromisoformat(day) - timedelta(days=1)).isoformat()
        if not sb_get(url, headers, "daily_picks", f"pick_date=eq.{eve}&select=rank&limit=1"):
            left = articles_of(eve)
            if left:
                day, articles = eve, left
    if not articles:
        # Premier vide : la table du jour est remplie par daily_digest, donc zéro
        # article ne dit rien de la journée — il dit que l'amont n'a pas écrit.
        # Rendre 0 ici rendait cette panne indiscernable d'un succès.
        print(f"\n[ERREUR] Aucun article pour le {day} — daily_digest n'a rien "
              f"écrit ce jour-là. La sélection ne peut pas tourner : vérifier le "
              f"run de daily_digest avant de relancer celui-ci.")
        return 1

    print(f"\n📥 {len(articles)} articles du jour")
    try:
        resp = generate_with_retry(client, url, headers, "selection",
                                   build_pick_prompt(profile_rows, rules, votes, articles))
        picks = clean_picks(safe_json_parse(resp.text), articles)
    except Exception as exc:
        print(f"[ERREUR] Sélection Gemini : {exc}")
        return 1

    if not picks:
        # Second vide, à ne pas confondre avec le précédent : l'amont a livré,
        # c'est la sélection qui n'a rien retenu. Échec bruyant lui aussi — le
        # front retombera sur l'ancien comportement, mais on veut le savoir
        # plutôt que le découvrir par un Top redevenu arbitraire.
        print(f"[ERREUR] Aucun pick valide sur {len(articles)} articles du jour — "
              f"le front retombera sur l'ordre de crawl.")
        return 1

    by_id = {a["id"]: a for a in articles}
    print()
    for p in picks:
        print(f"   {p['rank']}. [{p['confidence'] or '?'}] article {short_id(p['article_id'])}")
        if verbose:
            print(f"      {by_id[p['article_id']]['title'][:70]}\n      {p['why']}")

    if not dry_run:
        replace_picks(url, headers, day, [{**p, "pick_date": day} for p in picks])
        print(f"\n✓ {len(picks)} picks écrits pour le {day}")
    else:
        print("\n[dry-run] sélection non enregistrée")

    return 0


if __name__ == "__main__":
    sys.exit(main())
