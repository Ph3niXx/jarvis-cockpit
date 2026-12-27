"""Garder le jeton tourné de Withings et de Strava.

Le fournisseur a déjà émis le nouveau quand la base est appelée : une coupure
d'une seconde à ce moment-là condamnait la collecte à une autorisation manuelle.
"""
import time

import requests

PAUSES = (2, 8)


def persist(post, source, advice):
    """`post` envoie le jeton. Trois essais si la base est indisponible, un seul si
    elle refuse. Lève avec la marche à suivre si rien n'est écrit."""
    for pause in (*PAUSES, None):
        try:
            resp = post()
            if resp.status_code in (200, 201, 204):
                return
            why, passing = f"{resp.status_code}): {resp.text}", resp.status_code == 429 or resp.status_code >= 500
        except requests.RequestException as exc:
            why, passing = f"{type(exc).__name__})", True
        if pause is None or not passing:
            raise RuntimeError(f"Persistance du refresh_token {source} échouée ({why} {advice}")
        print(f"[supabase] refresh_token {source} non écrit ({why}, nouvel essai dans {pause} s")
        time.sleep(pause)
