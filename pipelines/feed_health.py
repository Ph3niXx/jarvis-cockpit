"""Ce qu'une collecte de flux RSS dit de ses pannes (sport, gaming, anime, actualités).

Ces collectes notaient « FAIL » dans un journal que personne n'ouvre, et sortaient
vertes quoi qu'il arrive : IGN muet trois semaines, les annonces de MyAnimeList
figées cinq mois. Même convention que la veille IA (ADR-61, ADR-71) :
- une source qui échoue, ou muette depuis 14 jours : un avertissement ;
- aucune source ne répond, ou la base refuse un envoi : le passage est rouge.

Chaque passage retire aussi les articles de plus de six mois : ces quatre corpus
prenaient 80 Mo en huit mois, et aucun écran ne lit au-delà des derniers jours.
"""
from datetime import date, datetime, timedelta, timezone

import requests

SILENT_DAYS = 14
KEEP_DAYS = 180


def reason(exc):
    """Le motif d'un échec, sans l'adresse complète que `requests` y met."""
    status = getattr(getattr(exc, "response", None), "status_code", None)
    return f"HTTP {status}" if status else type(exc).__name__


class FeedHealth:
    def __init__(self, table):
        self.table = table
        self.reset()

    def reset(self):
        self.failed = {}    # source -> motif
        self.refused = []   # lots refusés par la base

    def last_seen(self, url, key, source, **more):
        """Jour du dernier article reçu d'une source, None s'il n'y en a jamais eu."""
        resp = requests.get(f"{url}/rest/v1/{self.table}", timeout=15,
                            headers={"apikey": key, "Authorization": f"Bearer {key}"},
                            params={"select": "fetch_date", "source": f"eq.{source}", **more,
                                    "order": "fetch_date.desc", "limit": 1})
        resp.raise_for_status()
        rows = resp.json()
        return rows[0]["fetch_date"] if rows and rows[0].get("fetch_date") else None

    def purge(self, url, key, today=None):
        """Retire ce qui a été reçu ET publié il y a plus de KEEP_DAYS jours : une sortie
        annoncée de longue date, encore à venir, reste. Un refus n'arrête rien."""
        today = today or datetime.now(timezone.utc).date()
        limit = (today - timedelta(days=KEEP_DAYS)).isoformat()
        try:
            resp = requests.delete(f"{url}/rest/v1/{self.table}", timeout=60,
                                   headers={"apikey": key, "Authorization": f"Bearer {key}",
                                            "Prefer": "return=minimal,count=exact"},
                                   params={"fetch_date": f"lt.{limit}",
                                           "or": f"(date_published.is.null,date_published.lt.{limit})"})
            resp.raise_for_status()
        except Exception as exc:  # noqa: BLE001 (reprise au passage suivant)
            print(f"::warning::{self.table} : purge des articles de plus de {KEEP_DAYS} jours refusée ({reason(exc)})")
            return
        gone = (resp.headers.get("Content-Range") or "").rpartition("/")[2]
        print(f"  purge : {gone or '?'} article(s) d'avant le {limit} retiré(s)")

    def verdict(self, url, key, sources, today=None):
        """Imprime les pannes ; rend le code de sortie. À appeler après les écritures."""
        today = today or datetime.now(timezone.utc).date()
        names = list(dict.fromkeys(sources))
        for name in names:
            why = self.failed.get(name)
            try:
                seen = self.last_seen(url, key, name)
                age = (today - date.fromisoformat(seen[:10])).days if seen else None
            except Exception as exc:  # noqa: BLE001 (simple précision de l'avertissement)
                print(f"  (dernier article de {name} illisible : {reason(exc)})")
                seen, age = None, 0
            if not why and age is not None and age < SILENT_DAYS:
                continue
            tail = f"dernier article reçu le {seen}, il y a {age} j" if seen else "aucun article en base" if age is None else ""
            print(f"::warning::{name} : " + ", ".join(filter(None, [why or "répond, mais rien de neuf", tail]))
                  + (" : vérifie l'adresse ou remplace la source" if age is None or age >= SILENT_DAYS else ""))
        code = 0
        if names and all(name in self.failed for name in names):
            print("::error::Aucune source n'a répondu : panne de réseau, ou adresses toutes refusées.")
            code = 1
        if self.refused:
            print(f"::error::Écriture refusée par la base : {' ; '.join(self.refused[:3])}")
            code = 1
        return code
