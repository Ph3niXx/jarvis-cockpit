#!/usr/bin/env python3
"""La zone d'une actualité est celle du flux le plus précis qui la porte.

La base garde la première ligne d'une adresse. Un article international mis à la
une par sa rédaction doit donc être lu d'abord dans le flux international.

Aucun accès réseau.

Run: python tests/test_news_sync.py
"""
import os
import sys
import types
from pathlib import Path

if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")

# La CI n'installe que requests et pyyaml.
if "feedparser" not in sys.modules:
    sys.modules["feedparser"] = types.ModuleType("feedparser")

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "pipelines"))
import news_sync as sync  # noqa: E402

os.environ["SUPABASE_URL"] = "https://exemple.invalid"
os.environ["SUPABASE_SERVICE_KEY"] = "factice"

sent = []
sync.fetch_feed = lambda source, url, category: [{"source": source, "url": "https://exemple.invalid/partage", "category": category}]
sync.upsert_batch = lambda rows, *_: sent.extend(rows) or len(rows)
sync.requests.get = lambda *_, **k: types.SimpleNamespace(raise_for_status=lambda: None, json=lambda: [{"fetch_date": "2999-01-01"}])
sync.time.sleep = lambda *_: None
sys.argv = ["news_sync.py"]
try:
    sync.main()
except SystemExit as stop:
    if stop.code:
        raise

zones = list(dict.fromkeys(row["category"] for row in sent))
if zones != ["paris", "international", "france"]:
    print(f"FAIL zones, de la plus précise à la plus générale : {zones!r}")
    sys.exit(1)
print("ok   zones, de la plus précise à la plus générale")
print("\nTous les tests passent")
