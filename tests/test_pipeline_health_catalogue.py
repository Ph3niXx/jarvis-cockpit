"""Le catalogue surveillé : 18 briques, toutes classées, toutes réparables.

Ce test garde l'invariant que l'onglet Santé suppose : chaque brique du
catalogue sait dire à quelle section elle appartient et quel geste la répare.
Sans lui, une brique ajoutée sans `domain` finirait en « Non classé » et une
brique sans `remediation` afficherait une panne sans issue.

Run: python tests/test_pipeline_health_catalogue.py
"""
import sys
from pathlib import Path

if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")

REPO = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(REPO / "pipelines"))
sys.path.insert(0, str(REPO / "scripts"))

import pipeline_health as ph  # noqa: E402
from validate_architecture import HEALTH_DOMAINS  # noqa: E402

failures = 0


def check(name, got, expected):
    global failures
    if got != expected:
        print(f"  FAIL {name}\n       attendu: {expected!r}\n       obtenu : {got!r}")
        failures += 1
    else:
        print(f"  ok   {name}")


pipes = ph.load_pipelines()
by_id = {p["id"]: p for p in pipes}

print("-- le catalogue")

# 18 depuis le 2026-11-24 au soir : 16 actives, plus strava_sync, en pause
# depuis le 2026-08-25 (ADR-48) et de nouveau AFFICHÉ en pause au lieu d'être
# élagué, plus la routine distante Miroir du soir, enfin surveillée.
# Le matin même : 16, weekly_analysis (ADR-58) et lastfm_sync (ADR-60) ayant
# quitté le dépôt. 18 depuis le 2026-10-08 (creator_sync, ADR-54) ; 17
# depuis le 2026-08-25, après 18 le 2026-08-21 et 19 avant.
# Ce compteur est un inventaire, pas un seuil : il doit bouger quand le catalogue
# bouge, et c'est précisément ce qu'on veut voir.
check("18 briques surveillees", len(pipes), 18)
# backup_supabase en pause depuis le 2026-11-24 : désactivé exprès en attendant
# le secret BACKUP_PASSPHRASE (ADR-68).
check("dont deux en pause", sorted(p["id"] for p in pipes if p.get("paused")),
      ["backup_supabase", "strava_sync"])

EXPECTED = {
    "veille_ia": {"daily_digest", "veille_picks"},
    # Vide du retrait de weekly_analysis (ADR-58) jusqu'à l'arrivée du Miroir
    # du soir, dont l'onglet veut « transformer la consommation passive en
    # apprentissage actif ».
    "apprentissage": {"daily_mirror_routine"},
    "veille_satellite": {"sport_sync", "gaming_sync", "anime_sync", "news_sync"},
    "mediatheque": {"anime_tracker_sync", "tmdb_tracker_sync", "jp_vocab_sync"},
    # tft_sync, passé en `status: paused` le 2026-08-21 (ADR-45), a été retiré
    # du dépôt le 2026-11-24 avec le bloc TFT de Gaming (ADR-59). lastfm_sync
    # est parti le même jour avec l'onglet Musique (ADR-60).
    #
    # strava_sync est en pause depuis le 2026-08-25 (ADR-48) : les appels à
    # l'API Strava sont devenus réservés aux abonnés. Il revient dans la section
    # le 2026-11-24, affiché « en pause » avec sa raison et son geste de reprise.
    # withings_sync RESTE actif : lui est réparable ici.
    "perso": {"withings_sync", "steam_sync", "igdb_tracker_sync", "strava_sync"},
    "business": {"jobs_radar_routine", "creator_sync"},
    "socle": {"backup_supabase", "pipeline_health"},
}
actual = {}
for p in pipes:
    actual.setdefault(p["health"]["domain"], set()).add(p["id"])
for domain in sorted(EXPECTED):
    check(f"section {domain}", actual.get(domain), EXPECTED[domain])

print("-- les invariants de l'onglet")

no_domain = sorted(p["id"] for p in pipes if p["health"].get("domain") not in HEALTH_DOMAINS)
check("aucune brique hors vocabulaire", no_domain, [])

no_reme = sorted(p["id"] for p in pipes if not p["health"].get("remediation"))
check("chaque brique porte un geste", no_reme, [])

# Santé en fait une cause, puis une liste d'étapes : une phrase, puis « 1. », « 2. »…
def ill_formed(text):
    cause, *steps = str(text or "").split("\n")
    return not cause.strip() or cause[:1].isdigit() or not steps or any(
        not line.startswith(f"{i}. ") for i, line in enumerate(steps, 1))

check("chaque geste dit la cause, puis ses étapes",
      sorted(p["id"] for p in pipes if ill_formed(p["health"].get("remediation"))), [])

no_effect = sorted(p["id"] for p in pipes
                   if not (p["health"].get("panels") or p["health"].get("impact")))
check("chaque brique sait dire ce qu'elle coute", no_effect, [])

print("-- les trois angles morts sont couverts")

check("la routine Jobs Radar est distante", by_id["jobs_radar_routine"]["remote"], True)
check("elle est jugee sur job_scans", by_id["jobs_radar_routine"]["health"]["table"], "job_scans")
check("la sauvegarde est surveillee sur son run seul",
      by_id["backup_supabase"]["health"].get("table"), None)
# Corollaire indispensable du check precedent : sans table de sortie, l'age du
# dernier RUN est le seul signal possible. Si cette cle disparaissait d'un
# refacto YAML, la sauvegarde redeviendrait la seule brique que rien ne
# surveille — et c'est la seule dont la panne est irrattrapable (ADR-45).
check("et sur l'age de son dernier run",
      by_id["backup_supabase"]["health"].get("max_run_age_hours"), 192)
check("le surveillant s'inscrit lui-meme",
      by_id["pipeline_health"]["health"]["domain"], "socle")

print("-- les sondes corrigees")

check("anilist filtre sa sonde",
      by_id["anime_tracker_sync"]["health"]["filter"], "source=eq.anilist")
check("tmdb filtre sa sonde",
      by_id["tmdb_tracker_sync"]["health"]["filter"], "source=in.(tmdb_season,tmdb_movie)")
check("le vocabulaire japonais est mesure sans etre sanctionne",
      (by_id["jp_vocab_sync"]["health"]["table"],
       by_id["jp_vocab_sync"]["health"].get("max_age_hours")),
      ("jp_words", None))
check("igdb reste sans sonde, assume",
      by_id["igdb_tracker_sync"]["health"].get("table"), None)
check("sans seuil de fraicheur, une brique lancee par GitHub alerte sur l'age de son run",
      sorted(p["id"] for p in by_id.values() if p.get("status") == "active" and p.get("cron") and p.get("workflow_file")
             and p["id"] != "pipeline_health" and not p.get("health", {}).get("max_age_hours")
             and not p.get("health", {}).get("max_run_age_hours")), [])
check("igdb alerte aussi l'onglet Gaming",
      sorted(by_id["igdb_tracker_sync"]["health"]["panels"]), ["brief", "gaming"])

# Les annonces de MyAnimeList sont redatées à chaque passage : elles diraient la
# collecte vivante quand plus aucun flux ne rend d'article.
check("anime mesure ses articles, pas ses annonces",
      by_id["anime_sync"]["health"]["filter"], "source=neq.MyAnimeList")
check("une selection en panne se dit dans chaque onglet qui la montre",
      by_id["veille_picks"]["health"]["panels"], ["brief", "updates", "top", "review"])

print("-- les pauses disent pourquoi, et comment reprendre")

# validate-arch ne regarde que les briques actives : ce test tient le contrat
# des briques en pause, qui s'affichent elles aussi dans Santé.
for p in (p for p in pipes if p.get("paused")):
    h = p["health"]
    check(f"{p['id']} : raison de la pause", bool(str(h.get("paused_reason") or "").strip()), True)
    check(f"{p['id']} : date de la pause lisible",
          ph.parse_ts(h.get("paused_since")) is not None, True)
    check(f"{p['id']} : geste de reprise", bool(h.get("remediation")), True)
check("la phrase de Strava se lit d'un trait",
      ph.pause_sentence(by_id["strava_sync"]["health"]).startswith(
          "En pause depuis le 25 août 2026 : les appels à l'API Strava"), True)

print("-- le Miroir du soir est surveille sur sa propre table")

mirror = by_id["daily_mirror_routine"]
check("routine distante", mirror["remote"], True)
check("jugee sur daily_mirror.generated_at",
      (mirror["health"]["table"], mirror["health"]["date_column"]), ("daily_mirror", "generated_at"))
check("seuil de 36 h (un passage par jour, un soir saute se voit)",
      mirror["health"]["max_age_hours"], 36)
check("alerte l'onglet Miroir du soir", mirror["health"]["panels"], ["evening"])

print("-- le remede de la veille quotidienne ne presume plus de la cause")

digest = by_id["daily_digest"]["health"]["remediation"]
check("daily_digest envoie au verdict du journal, plus d'office au quota Gemini",
      ("[ÉCHEC]" in digest, "Gemini" in digest), (True, False))

print()
if failures:
    print(f"{failures} echec(s)")
    sys.exit(1)
print("Tous les checks passent.")
