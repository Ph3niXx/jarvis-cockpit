#!/usr/bin/env python3
"""Le temps joué se déduit de deux relevés qui se suivent, même séparés d'un jour.

Le relevé quotidien part avec des heures de retard et glisse parfois après minuit
UTC : aucun relevé ne porte alors la date du jour sauté. Comparé à la seule
veille, l'écart de deux jours se perdait.

Aucun accès réseau.

Run: python tests/test_steam_sync.py
"""
import contextlib
import datetime as real
import io
import sys
from pathlib import Path

if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "pipelines"))
import steam_sync as sync  # noqa: E402

failures = 0


def check(name, got, expected):
    global failures
    if got != expected:
        failures += 1
        print(f"FAIL {name}\n  attendu : {expected!r}\n  obtenu  : {got!r}")
    else:
        print(f"ok   {name}")


class Clock(real.datetime):
    at = None

    @classmethod
    def now(cls, tz=None):
        return cls.at


def play(days):
    """days : [(instant UTC, {appid: (cumul, deux semaines)})]. Rend {jour: minutes écrites}."""
    snaps, wrote = {}, {}

    def sb_get(url, key, table, params=None):
        op, _, day = params["snapshot_date"].partition(".")
        if op == "lt":
            before = sorted((d for d in snaps if d < day), reverse=True)
            return [{"snapshot_date": d} for d in before[:1]]
        return snaps.get(day, [])

    sync.sb_get = sb_get
    sync.sb_upsert = lambda url, key, table, rows: wrote.update({r["stat_date"]: r["total_playtime_minutes"] for r in rows})
    sync.datetime = Clock
    for at, games in days:
        Clock.at = real.datetime.fromisoformat(at + "+00:00")
        snaps[at[:10]] = [{"appid": i, "name": f"Jeu {i}", "playtime_forever_minutes": total, "playtime_2weeks_minutes": recent}
                          for i, (total, recent) in games.items()]
        with contextlib.redirect_stdout(io.StringIO()):
            sync.compute_daily_stats("https://exemple.invalid", "cle", False)
    return wrote


check("un relevé glissé après minuit : les deux jours comptent, au relevé suivant",
      play([("2026-11-29T17:00", {1: (100, 0)}), ("2026-11-30T17:17", {1: (145, 0)}), ("2026-12-02T00:10", {1: (235, 0)}), ("2026-12-03T06:00", {1: (370, 0)})]),
      {"2026-11-30": 45, "2026-12-02": 90, "2026-12-03": 135})
check("plus de sept jours sans relevé : l'écart n'est la journée de personne",
      play([("2026-11-01T09:00", {1: (100, 0)}), ("2026-11-20T09:00", {1: (900, 0)})]), {})
check("premier relevé : rien à comparer", play([("2026-11-01T09:00", {1: (100, 60)})]), {})
check("un jeu entré depuis compte son temps récent, jamais tout son cumul",
      play([("2026-12-10T09:00", {1: (600, 0)}), ("2026-12-11T09:00", {1: (600, 0), 2: (240, 240), 3: (9000, 30), 4: (50, None)})]),
      {"2026-12-11": 270})

print(f"\n{failures} échec(s)" if failures else "\nTous les tests passent")
sys.exit(1 if failures else 0)
