#!/usr/bin/env python3
"""
Santé des pipelines → Supabase.

Observe les workflows GitHub Actions DE L'EXTÉRIEUR et écrit le verdict dans
`pipeline_health`, que le cockpit lit en Tier 1 pour afficher un bandeau sur
les onglets concernés.

Pourquoi une observation externe : un pipeline qui plante sur un token expiré
ne peut pas rapporter son propre échec. Le 2026-07-26, strava/withings/tft
échouaient tous les jours depuis des semaines sans qu'aucune surface ne le dise.

Trois signaux indépendants, parce qu'un run vert ne prouve pas qu'il a produit
et qu'un pipeline qui ne tourne plus n'a même pas de run rouge à montrer :
  1. Verdict du dernier run      (API GitHub Actions)  → `failing` ou `degraded`
  2. Fraîcheur de la donnée      (max(date_column))    → `stale`
  3. Âge du dernier run          (API GitHub Actions)  → `stale`

Le deuxième attrape le no-op silencieux : le run weekly du 2026-07-19 s'est
terminé en succès avec 0 token, 0 appel et 0 recommandation.

Le troisième attrape le cron qui cesse d'être déclenché, angle mort total
pour `backup_supabase`, hebdomadaire et sans table de sortie (ADR-37) : les
deux premiers signaux le laissaient vert indéfiniment sur la foi d'un succès
vieux de plusieurs mois, et c'est le seul pipeline dont la panne serait
irrattrapable.

Six statuts, depuis le 2026-11-24 (migration sql/040) :
  ok        tout va bien, ou rien à sanctionner ;
  failing   le dernier run a échoué ET la donnée n'est pas à jour (ou n'est
            pas mesurée) : une vraie panne, visible dans le bandeau du Brief ;
  degraded  le dernier run a échoué MAIS la donnée est à jour sous son seuil.
            Le 2026-11-21, daily_digest était `failing` depuis septembre (flux
            muet, puis mail refusé) alors que les articles et le brief étaient
            du jour : douze onglets annonçaient des « données figées » qui ne
            l'étaient pas. Visible dans Santé, ignoré par le bandeau ;
  stale     le run est vert (ou absent) mais la donnée ne bouge plus ;
  paused    pause DÉCLARÉE dans pipelines.yaml (`status: paused`). La ligne
            reste dans la table avec sa raison au lieu d'être élaguée : Strava,
            en pause depuis août, avait tout simplement disparu de Santé ;
  unknown   aucun run décisif, aucune mesure : on ne sait pas.

Le contrat de surveillance est déclaré dans docs/architecture/pipelines.yaml
sous la clé `health` de chaque pipeline (cf. l'en-tête du fichier).

Usage:
    python pipelines/pipeline_health.py
    python pipelines/pipeline_health.py --dry-run   # n'écrit pas en base
"""

import json
import os
import sys
import time
from datetime import datetime, timezone
from pathlib import Path

import requests
import yaml

REPO_ROOT = Path(__file__).resolve().parent.parent
PIPELINES_YAML = REPO_ROOT / "docs" / "architecture" / "pipelines.yaml"

GITHUB_API = "https://api.github.com"
TIMEOUT = 30

# Combien de runs récents on inspecte pour compter les échecs consécutifs.
# Fenêtre en NOMBRE de runs, donc de durée très variable : 30 heures pour un
# workflow bihoraire, quinze semaines pour un hebdomadaire. Quand elle est
# saturée d'échecs, elle ne dit plus rien du dernier succès, d'où le
# rattrapage ciblé de github_last_success().
RUNS_TO_INSPECT = 15

# Seules ces conclusions valent une panne. GitHub en renvoie d'autres,
# `cancelled`, `skipped`, `neutral`, qui ne disent RIEN sur la santé du
# pipeline : un run annulé à la main afficherait « en panne » et la première
# fausse alerte suffirait à décrédibiliser le bandeau. On les ignore comme on
# ignorerait un run encore en cours : ni succès, ni échec.
FAILING_CONCLUSIONS = {"failure", "timed_out", "action_required"}
DECISIVE_CONCLUSIONS = FAILING_CONCLUSIONS | {"success"}

# Statuts du catalogue qui entrent dans la surveillance. `paused` y est depuis
# le 2026-11-24 : une pause déclarée se montre (avec sa raison), elle ne
# s'efface plus. `draft` et `archived` restent dehors : leur ligne est élaguée.
WATCHED_STATUSES = ("active", "paused")

# Les seuls statuts qui alertent : bandeau du Brief (cockpit/shell.jsx) et issue
# GitHub. `degraded` et `paused` se lisent dans l'onglet Santé, sans alarme.
ALARM_STATUSES = ("failing", "stale")

# Repli tant que la migration sql/040 n'est pas appliquée : la contrainte
# CHECK de 023 n'accepte que ok/failing/stale/unknown, et un seul statut
# inconnu fait échouer l'upsert ENTIER, donc geler toute la table. Dans ce
# cas on réécrit avec l'ancien vocabulaire (degraded → failing, lignes en
# pause écartées comme avant) plutôt que de perdre le relevé du jour.
LEGACY_STATUS = {"degraded": "failing"}

# Code SQLSTATE d'une violation de contrainte CHECK, renvoyé par PostgREST.
CHECK_VIOLATION = "23514"

MONTHS_FR = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet",
             "août", "septembre", "octobre", "novembre", "décembre"]

# État d'un workflow que GitHub n'exécute plus. Lu seulement quand une brique
# est figée : « le cron ne se déclenche plus » était une supposition, l'API
# sait dire pourquoi. Le 2026-11-24, backup_supabase était `disabled_manually`
# depuis le 2026-09-20 sans que rien ne l'écrive.
DISABLED_STATE_TEXT = {
    "disabled_manually": ("Workflow désactivé à la main sur GitHub",
                          "Le réactiver dans l'onglet Actions du dépôt"),
    "disabled_inactivity": ("Workflow désactivé par GitHub après 60 jours sans "
                            "activité du dépôt",
                            "Le réactiver dans l'onglet Actions du dépôt"),
    "disabled_fork": ("Workflow désactivé sur ce fork",
                      "Le réactiver dans l'onglet Actions du dépôt"),
    "deleted": ("Workflow supprimé du dépôt",
                "Retirer la brique du catalogue ou restaurer le fichier"),
}


class StatusVocabularyError(RuntimeError):
    """La base refuse un statut : la migration sql/040 n'est pas appliquée."""


def env_required(name):
    """Read a required environment variable or exit."""
    value = os.environ.get(name)
    if not value:
        print(f"FATAL: Missing required environment variable: {name}")
        sys.exit(1)
    return value


# ---------------------------------------------------------------------------
# Parsing
# ---------------------------------------------------------------------------

def parse_ts(raw):
    """Parse an ISO timestamp or a bare date into an aware UTC datetime.

    Les colonnes surveillées sont hétérogènes : `fetch_date` est un DATE nu
    ('2026-07-26'), `updated_at` un timestamptz. On ramène tout en UTC.
    """
    if not raw:
        return None
    text = str(raw).strip()
    if not text:
        return None
    try:
        if len(text) == 10 and text[4] == "-":
            dt = datetime.strptime(text, "%Y-%m-%d")
        else:
            dt = datetime.fromisoformat(text.replace("Z", "+00:00"))
    except ValueError:
        return None
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


def fmt_hours(hours):
    """Durée lisible : heures sous 48 h, jours au-delà.

    « Aucun run depuis 1571.1 h » ne se lit pas ; « 65 j » si. Même convention
    que l'onglet Santé (jours au-delà de 48 h, heures en deçà).
    """
    if hours is None:
        return "?"
    if hours >= 48:
        return f"{int(hours // 24)} j"
    if hours < 1:
        # Jamais « 0 h » : la donnée existe, elle est juste toute récente.
        return "moins d'1 h"
    # « 30 h » plutôt que « 30.0 h », et la virgule décimale française.
    return f"{round(float(hours), 1):g} h".replace(".", ",")


def fmt_date_fr(raw):
    """'2026-08-25' → '25 août 2026'. Rend le texte tel quel s'il ne se lit pas."""
    dt = parse_ts(raw)
    if not dt:
        return str(raw)
    return f"{dt.day} {MONTHS_FR[dt.month - 1]} {dt.year}"


def load_pipelines():
    """Return the watched pipelines and remote routines declaring a `health` contract.

    Les routines distantes vivent sous `external_routines:` : elles n'ont pas
    de `workflow_file` et sont marquées `remote: True` pour que le contrôle
    saute l'appel GitHub et juge sur la seule fraîcheur.

    Une brique `status: paused` est chargée avec `paused: True` : elle reste
    affichée, en pause, au lieu d'être élaguée.
    """
    with open(PIPELINES_YAML, "r", encoding="utf-8") as fh:
        data = yaml.safe_load(fh)
    out = []
    for key, remote in (("pipelines", False), ("external_routines", True)):
        for p in data.get(key) or []:
            if not isinstance(p, dict) or not p.get("health"):
                continue
            status = p.get("status")
            if status not in WATCHED_STATUSES:
                continue
            out.append({**p, "remote": remote, "paused": status == "paused"})
    return out


# ---------------------------------------------------------------------------
# GitHub Actions
# ---------------------------------------------------------------------------

def github_headers(token):
    return {
        "Authorization": f"Bearer {token}",
        "Accept": "application/vnd.github+json",
        "X-GitHub-Api-Version": "2022-11-28",
    }


def github_runs(repo, token, workflow_file):
    """Fetch recent runs for a workflow, most recent first.

    None quand l'API ne répond pas après trois essais (à ne pas confondre avec
    [], un workflow sans run qui tranche).
    """
    name = os.path.basename(workflow_file)
    url = f"{GITHUB_API}/repos/{repo}/actions/workflows/{name}/runs"
    for pause in (3, 10, None):
        try:
            resp = requests.get(
                url,
                headers=github_headers(token),
                params={"per_page": RUNS_TO_INSPECT},
                timeout=TIMEOUT,
            )
            resp.raise_for_status()
            break
        except requests.RequestException as exc:
            print(f"   ! API GitHub indisponible pour {name}: {exc}")
            if pause is None:
                return None
            time.sleep(pause)
    # On ne garde que les runs qui tranchent : ni ceux encore en cours (pas de
    # conclusion), ni les annulés/ignorés (cf. DECISIVE_CONCLUSIONS).
    return [r for r in resp.json().get("workflow_runs", [])
            if r.get("conclusion") in DECISIVE_CONCLUSIONS]


def run_date(run):
    """Quand un passage a eu lieu : son départ.

    Jamais `updated_at`, que GitHub réécrit des mois plus tard en effaçant les
    journaux du passage. Constaté le 2026-12-22 : le dernier succès de Withings,
    du 24 avril, ressortait au 30 novembre, et celui de Strava, du 30 juin, au
    8 décembre.
    """
    return run.get("run_started_at") or run.get("created_at")


def github_last_success(repo, token, workflow_file):
    """Date du dernier succès, SANS limite de fenêtre. None si aucun.

    Un appel ciblé (filtré côté GitHub, un seul run rendu), réservé au cas où
    la fenêtre d'inspection ne suffit plus (cf. collect_run_info()).
    """
    name = os.path.basename(workflow_file)
    url = f"{GITHUB_API}/repos/{repo}/actions/workflows/{name}/runs"
    try:
        resp = requests.get(
            url,
            headers=github_headers(token),
            params={"status": "success", "per_page": 1},
            timeout=TIMEOUT,
        )
        resp.raise_for_status()
    except requests.RequestException as exc:
        print(f"   ! Dernier succès introuvable pour {name}: {exc}")
        return None
    runs = resp.json().get("workflow_runs", [])
    if not runs:
        return None
    return run_date(runs[0])


def github_workflow_state(repo, token, workflow_file):
    """État du workflow (`active`, `disabled_manually`, …). None si illisible.

    Un appel par brique figée seulement : c'est la seule situation où la
    réponse change la phrase affichée.
    """
    name = os.path.basename(workflow_file or "")
    if not name:
        return None
    try:
        resp = requests.get(
            f"{GITHUB_API}/repos/{repo}/actions/workflows/{name}",
            headers=github_headers(token),
            timeout=TIMEOUT,
        )
        resp.raise_for_status()
    except requests.RequestException as exc:
        print(f"   ! État du workflow illisible pour {name}: {exc}")
        return None
    return resp.json().get("state")


def summarize_runs(runs):
    """Condense a run list into the execution-side health fields."""
    if not runs:
        return {
            "last_run_at": None,
            "last_run_conclusion": None,
            "last_run_url": None,
            "last_success_at": None,
            "consecutive_failures": 0,
        }

    last = runs[0]
    success = next((r for r in runs if r.get("conclusion") == "success"), None)

    # Échecs consécutifs depuis le plus récent : on s'arrête au premier succès.
    consecutive = 0
    for run in runs:
        if run.get("conclusion") == "success":
            break
        consecutive += 1

    return {
        "last_run_at": run_date(last),
        "last_run_conclusion": last.get("conclusion"),
        "last_run_url": last.get("html_url"),
        "last_success_at": run_date(success) if success else None,
        "consecutive_failures": consecutive,
    }


def collect_run_info(repo, token, workflow_file):
    """run_info d'un pipeline GitHub, fenêtre saturée comprise.

    Quand les RUNS_TO_INSPECT derniers runs sont TOUS des échecs, on ne sait
    pas si le pipeline n'a jamais réussi ou si son dernier succès est juste
    derrière la fenêtre, et écrire `last_success_at: null` affirme le premier.
    Le 2026-08-21, tft_sync était NULL en base alors que son dernier succès
    datait du 2026-04-24 : la ligne disait « n'a jamais marché » d'un pipeline
    qui a marché quatre mois. Un appel de rattrapage, uniquement dans ce cas.
    """
    runs = github_runs(repo, token, workflow_file)
    info = summarize_runs(runs or [])
    info["unreadable"] = runs is None
    if info["last_success_at"] is None and info["consecutive_failures"] >= RUNS_TO_INSPECT:
        info["last_success_at"] = github_last_success(repo, token, workflow_file)
    return info


# ---------------------------------------------------------------------------
# Supabase
# ---------------------------------------------------------------------------

def supabase_headers(service_key):
    return {
        "apikey": service_key,
        "Authorization": f"Bearer {service_key}",
        "Content-Type": "application/json",
    }


def _filter_params(filter_expr):
    """Convertit un fragment de requête PostgREST en params `requests`.

    'source=eq.anilist'              -> {'source': 'eq.anilist'}
    'source=in.(tmdb_tv,tmdb_movie)' -> {'source': 'in.(tmdb_tv,tmdb_movie)'}

    Découpage sur le PREMIER '=' seulement : la valeur d'un filtre PostgREST
    peut en contenir. Un fragment sans '=' est ignoré plutôt que de produire
    une requête bancale : la sonde vaut mieux large que fausse.
    """
    out = {}
    for part in str(filter_expr or "").split("&"):
        part = part.strip()
        if not part or "=" not in part:
            continue
        key, value = part.split("=", 1)
        key = key.strip()
        if key:
            out[key] = value.strip()
    return out


def data_freshness(url, service_key, table, date_column, filter_expr=None):
    """Return the most recent value of date_column, or None.

    `filter_expr` restreint la sonde aux lignes qu'écrit CE pipeline. Sans lui,
    une table à plusieurs écrivains rend la panne de l'un invisible : le
    2026-08-20, `anime_tracker_sync` mesurait `media_entries`, que
    `tmdb_tracker_sync` alimente aussi.
    """
    params = {
        "select": date_column,
        "order": f"{date_column}.desc.nullslast",
        "limit": 1,
    }
    params.update(_filter_params(filter_expr))
    try:
        resp = requests.get(
            f"{url}/rest/v1/{table}",
            headers=supabase_headers(service_key),
            params=params,
            timeout=TIMEOUT,
        )
        resp.raise_for_status()
    except requests.RequestException as exc:
        print(f"   ! Fraîcheur illisible sur {table}.{date_column}: {exc}")
        return None
    rows = resp.json()
    return parse_ts(rows[0].get(date_column)) if rows else None


def previous_degraded(url, service_key):
    """Les pipeline_id dégradés au contrôle PRÉCÉDENT. Doit être appelé AVANT
    l'upsert, qui écrase justement cet état.

    Pourquoi lire la table plutôt que tenir un état dédié : l'information est
    déjà là, à un GET de distance. Une colonne `alerted_at` ou une table
    d'historique demanderait une migration SQL pour ce qui se déduit de la
    ligne courante.

    Renvoie None, et non un ensemble vide, quand la lecture échoue : « je ne
    sais pas » et « rien n'était dégradé » ne doivent pas mener à la même
    conclusion, sinon une panne de Supabase notifierait comme *nouvelle*
    chaque brique déjà connue.
    """
    try:
        resp = requests.get(
            f"{url}/rest/v1/pipeline_health",
            headers=supabase_headers(service_key),
            params={"select": "pipeline_id", "status": "in.(failing,stale)"},
            timeout=TIMEOUT,
        )
        resp.raise_for_status()
    except requests.RequestException as exc:
        print(f"   ! État précédent illisible : {exc}")
        return None
    return {r.get("pipeline_id") for r in resp.json() if r.get("pipeline_id")}


def prune_health(url, service_key, known_ids):
    """Efface les lignes des pipelines absents du catalogue surveillé.

    Le catalogue est filtré À LA LECTURE (WATCHED_STATUSES), mais la ligne
    déjà écrite survivait : un pipeline archivé restait `failing` pour
    l'éternité dans le bandeau, sans plus aucun run pour le repasser au vert.
    Une brique en pause n'est plus élaguée : elle est dans `known_ids`.

    Garde-fou : un catalogue vide (YAML illisible, clé renommée, erreur de
    parsing) ne doit surtout PAS vider la table. On ne supprime que si on sait
    ce qu'on garde.
    """
    ids = sorted({str(i) for i in known_ids if i})
    if not ids:
        print("   ! catalogue vide : aucun élagage (on ne purge pas à l'aveugle)")
        return []
    # Valeurs entre guillemets : forme documentée de PostgREST pour `in.()`,
    # qui évite qu'un id contenant une virgule casse la liste en deux.
    quoted = ",".join(f'"{i}"' for i in ids)
    headers = supabase_headers(service_key)
    headers["Prefer"] = "return=representation"
    try:
        resp = requests.delete(
            f"{url}/rest/v1/pipeline_health",
            headers=headers,
            params={"pipeline_id": f"not.in.({quoted})"},
            timeout=TIMEOUT,
        )
        resp.raise_for_status()
        removed = [r.get("pipeline_id") for r in (resp.json() or [])]
    except requests.RequestException as exc:
        print(f"   ! Élagage impossible : {exc}")
        return []
    except ValueError:
        # Réponse sans corps JSON : la suppression a eu lieu, on ne sait juste
        # pas nommer les lignes parties.
        return []
    return [r for r in removed if r]


def upsert_health(url, service_key, rows):
    """Upsert the health rows (conflict on pipeline_id).

    Lève StatusVocabularyError quand la base refuse un statut (contrainte
    CHECK de la migration 023, élargie par 040) : l'appelant sait alors
    réécrire dans l'ancien vocabulaire au lieu de perdre tout le relevé.
    """
    if not rows:
        return
    headers = supabase_headers(service_key)
    headers["Prefer"] = "resolution=merge-duplicates"
    resp = requests.post(
        f"{url}/rest/v1/pipeline_health",
        headers=headers,
        data=json.dumps(rows, default=str),
        timeout=TIMEOUT,
    )
    if resp.status_code in (200, 201, 204):
        return
    text = resp.text or ""
    if resp.status_code == 400 and (CHECK_VIOLATION in text or "status_check" in text):
        raise StatusVocabularyError(text[:300])
    raise RuntimeError(
        f"Supabase upsert pipeline_health failed ({resp.status_code}): {text}"
    )


def legacy_rows(rows):
    """Les lignes réécrites pour une base sans la migration sql/040.

    `degraded` redevient `failing` (sa cause dit toujours que les données sont
    à jour) et les briques en pause sont écartées, exactement comme avant :
    on revient au comportement connu, sans rien inventer.
    """
    out = []
    for r in rows:
        status = r.get("status")
        if status == "paused":
            continue
        if status in LEGACY_STATUS:
            r = {**r, "status": LEGACY_STATUS[status]}
        out.append(r)
    return out


# ---------------------------------------------------------------------------
# Verdict
# ---------------------------------------------------------------------------

def data_is_fresh(age_hours, max_age_hours):
    """Vrai seulement si la fraîcheur est mesurée ET sous un seuil déclaré.

    Sans seuil (pipeline piloté par l'activité) ou sans mesure, on ne peut pas
    affirmer que la donnée est à jour : un run rouge reste alors `failing`.
    """
    return (max_age_hours is not None and age_hours is not None
            and age_hours <= max_age_hours)


def verdict(run_info, age_hours, max_age_hours, remote=False, has_probe=False,
            run_age_hours=None, max_run_age_hours=None, paused=False):
    """Consolidate the three signals into one status.

    `paused` = pause déclarée dans le catalogue : elle prime sur tout, parce
    qu'elle est une décision et non une mesure. Un pipeline en pause dont le
    dernier run est rouge n'est pas « en panne » : il ne tourne plus exprès.

    Un run rouge donne `failing`, sauf si la donnée est à jour sous son seuil :
    il donne alors `degraded`. Le pipeline a un problème (une étape échoue),
    mais ce que les onglets affichent est frais ; dire « données figées »
    serait faux. Sans seuil ou sans mesure, impossible de l'affirmer : on
    reste sur `failing`. Et l'échec de run prime toujours sur la péremption :
    si le pipeline plante, dire « données périmées » masquerait la cause.

    `max_age_hours` absent = fraîcheur mesurée mais jamais sanctionnée. C'est
    ce qui permet de dater la panne d'un pipeline piloté par l'activité
    (Withings, le vocabulaire japonais…) sans le déclarer en panne quand
    l'utilisateur n'a simplement rien fait cette semaine.

    `remote` = routine hors GitHub Actions (claude.ai) : il n'existe aucun run
    à interroger, donc la fraîcheur est le SEUL signal. Sans elle on ne sait
    rien, et `unknown` est la réponse honnête : c'est le seul cas où l'absence
    de run ne doit pas condamner la brique au silence perpétuel.

    `max_run_age_hours` = âge maximal toléré pour le DERNIER RUN, quelle que
    soit sa conclusion. Sans lui, un pipeline dont le cron cesse d'être
    déclenché reste `ok` à vie : les deux autres signaux ne regardent que la
    conclusion du dernier run (verte, mais datée) et une table (que ce
    pipeline-là n'écrit pas forcément). Seuil optionnel, parce que la plupart
    des pipelines n'en ont pas besoin : leur silence se voit déjà dans leur
    table.

    Pourquoi `stale` et non `failing` quand il est dépassé : rien n'a échoué,
    et c'est précisément le problème. `failing` promet un run rouge à ouvrir,
    qui n'existe pas. `stale` dit déjà, dans ce fichier, « vert sur le papier
    et muet en vrai » : c'est exactement le cas.
    """
    if paused:
        return "paused"

    if remote:
        if not has_probe or age_hours is None:
            return "unknown"
        if max_age_hours is not None and age_hours > max_age_hours:
            return "stale"
        return "ok"

    conclusion = run_info["last_run_conclusion"]
    if conclusion is None:
        return "unknown"
    if conclusion in FAILING_CONCLUSIONS:
        return "degraded" if data_is_fresh(age_hours, max_age_hours) else "failing"
    # L'âge du run avant la péremption de la table : quand plus rien ne tourne,
    # la table qui ne bouge plus en est la conséquence, pas la cause.
    if (max_run_age_hours is not None and run_age_hours is not None
            and run_age_hours > max_run_age_hours):
        return "stale"
    if max_age_hours is not None and age_hours is not None and age_hours > max_age_hours:
        return "stale"
    return "ok"


def pause_sentence(health):
    """La cause affichée d'une brique en pause : depuis quand, et pourquoi."""
    since = health.get("paused_since")
    reason = " ".join(str(health.get("paused_reason") or "").split())
    head = f"En pause depuis le {fmt_date_fr(since)}" if since else "En pause"
    return f"{head} : {reason}" if reason else f"{head} (cron retiré, reprise manuelle)"


def build_row(pipe, run_info, last_seen, age_hours, status, now, run_age_hours=None,
              workflow_state=None):
    """Compose la ligne upsertée. Extrait de main() pour être testable seul.

    `workflow_state` = état GitHub du workflow (cf. github_workflow_state),
    lu seulement pour une brique figée : il remplace la supposition « le cron
    ne se déclenche plus » par la cause réelle quand GitHub ne lance plus rien.
    """
    health = pipe.get("health") or {}
    table = health.get("table")

    # `last_error` reste court et lisible : le détail vit dans le run GitHub.
    last_error = None
    if status in ("failing", "degraded"):
        n = run_info["consecutive_failures"]
        # On n'inspecte que RUNS_TO_INSPECT runs : au plafond, on ne sait pas
        # combien il y en a eu avant. Dire « 15 » serait un chiffre faux.
        count = f"au moins {n}" if n >= RUNS_TO_INSPECT else str(n)
        last_error = f"Dernier run : {run_info['last_run_conclusion']} ({count} échec{'s' if n > 1 else ''} d'affilée)"
        if status == "degraded":
            # La phrase qui distingue ce statut de la panne : sans elle, la
            # ligne ressemblerait à toutes les autres lignes rouges.
            last_error += (f". Données à jour malgré tout : {table} a reçu des "
                           f"lignes il y a {fmt_hours(age_hours)} "
                           f"(seuil : {fmt_hours(health.get('max_age_hours'))})")
    elif status == "paused":
        last_error = pause_sentence(health)
    elif status == "stale":
        max_run_age = health.get("max_run_age_hours")
        disabled = DISABLED_STATE_TEXT.get(workflow_state or "")
        if disabled and not pipe.get("remote"):
            cause, action = disabled
            silence = (f"aucun run depuis {fmt_hours(run_age_hours)}"
                       if run_age_hours is not None else "aucun run récent")
            last_error = f"{cause} : {silence}. {action}"
        elif (max_run_age is not None and run_age_hours is not None
                and run_age_hours > max_run_age):
            # Ni run rouge ni table à incriminer : c'est le déclencheur qui a
            # disparu. Le dire explicitement, sinon on cherche la panne dans
            # le script alors qu'il n'a simplement jamais été lancé.
            last_error = (f"Aucun run depuis {fmt_hours(run_age_hours)} "
                          f"(seuil : {fmt_hours(max_run_age)}) : le cron ne se déclenche plus")
        elif pipe.get("remote"):
            # Pas de run à incriminer : la seule chose qu'on sache est le silence.
            last_error = f"Aucune écriture dans {table} depuis {fmt_hours(age_hours)}"
        else:
            last_error = f"Runs au vert mais {table} n'a rien reçu depuis {fmt_hours(age_hours)}"

    return {
        "pipeline_id": pipe["id"],
        "label": pipe.get("name") or pipe["id"],
        "domain": health.get("domain"),
        "panels": health.get("panels") or [],
        "remediation": health.get("remediation"),
        "impact": health.get("impact"),
        "last_run_at": run_info["last_run_at"],
        "last_run_conclusion": run_info["last_run_conclusion"],
        "last_run_url": run_info["last_run_url"],
        "last_success_at": run_info["last_success_at"],
        "consecutive_failures": run_info["consecutive_failures"],
        "last_error": last_error,
        "data_last_seen": last_seen,
        "data_age_hours": age_hours,
        "max_age_hours": health.get("max_age_hours"),
        "status": status,
        "checked_at": now,
    }


ALERT_TITLE = "[pipelines] Pipelines dégradés"
ALERT_MARKER = "<!-- pipeline-health-alert -->"


def _gh(method, repo, token, path, **kwargs):
    """Appel GitHub API. Renvoie None sur problème, jamais d'exception ici :
    l'alerte est un service rendu au run, elle ne doit pas le faire échouer."""
    try:
        resp = requests.request(
            method,
            f"{GITHUB_API}/repos/{repo}{path}",
            headers={
                "Authorization": f"Bearer {token}",
                "Accept": "application/vnd.github+json",
                "X-GitHub-Api-Version": "2022-11-28",
            },
            timeout=TIMEOUT,
            **kwargs,
        )
        resp.raise_for_status()
        return resp.json()
    except requests.RequestException as exc:
        print(f"   ! Alerte GitHub indisponible ({method} {path}) : {exc}")
        return None


def classify_left(rows, left):
    """Pourquoi chaque brique a quitté l'ensemble en alarme.

    « Sortie de l'alarme » ne veut pas dire « réparée ». Le 2026-08-22,
    l'issue annonçait « repassés au vert : tft_sync » alors qu'il venait
    d'être mis en pause ; le 2026-08-31, « strava_sync » alors que ses trois
    derniers runs étaient rouges et qu'il venait de quitter le catalogue.
    Seule une brique encore surveillée et `ok` est repassée au vert.
    """
    by_id = {r.get("pipeline_id"): r for r in rows or []}
    out = {"recovered": [], "degraded": [], "paused": [], "unknown": [], "removed": []}
    for pid in left or []:
        row = by_id.get(pid)
        if row is None:
            out["removed"].append(pid)
            continue
        status = row.get("status")
        if status == "ok":
            out["recovered"].append(pid)
        elif status == "degraded":
            out["degraded"].append(pid)
        elif status == "paused":
            out["paused"].append(pid)
        else:
            out["unknown"].append(pid)
    return out


_LEFT_SENTENCES = (
    ("recovered", "sont repassés au vert"),
    ("degraded", "ne comptent plus comme pannes : leur dernier run échoue encore, "
                 "mais leurs données sont à jour (détail dans l'onglet Santé)"),
    ("paused", "ont été mis en pause : la raison est affichée dans l'onglet Santé"),
    ("removed", "sont sortis du catalogue surveillé : retirés, pas réparés"),
    ("unknown", "n'ont plus de verdict lisible (aucun run décisif) : à vérifier"),
)


def left_lines(rows, left):
    """Les lignes Markdown qui disent ce que sont devenues les briques sorties."""
    groups = classify_left(rows, left)
    lines = []
    for key, sentence in _LEFT_SENTENCES:
        ids = groups[key]
        if ids:
            lines.append(f"**{len(ids)} pipeline(s) {sentence} :** "
                         + ", ".join(f"`{p}`" for p in ids))
    return lines


def transition_comment(rows, entered, left):
    """Le commentaire qui dit ce qui a CHANGÉ, pas le tableau : il est juste
    au-dessus dans le corps de l'issue, et le répéter noierait la nouvelle."""
    by_id = {r["pipeline_id"]: r for r in rows}
    lines = []
    if entered:
        lines.append(f"**{len(entered)} pipeline(s) viennent de se dégrader :**")
        for pid in entered:
            r = by_id.get(pid, {})
            lines.append(f"- `{pid}` : {r.get('last_error') or r.get('status') or '?'}")
    for line in left_lines(rows, left):
        if lines:
            lines.append("")
        lines.append(line)
    lines += ["", "Le tableau complet est dans le corps de l'issue, réécrit à chaque contrôle."]
    return "\n".join(lines)


def sync_alert_issue(repo, token, rows, degraded, previously_degraded=None):
    """Tient à jour UNE issue GitHub qui reflète l'état dégradé du moment.

    Pourquoi ici plutôt que dans chaque workflow : un hook `if: failure()` ne
    voit que les runs rouges. La panne qui s'est cachée cinq semaines
    (weekly_analysis, crédit Anthropic épuisé) sortait **verte** : seul le
    statut `stale`, calculé ici, la voyait. L'alerte doit donc vivre là où les
    deux cas sont connus.

    Une seule issue, dont le corps est réécrit à chaque passage : le cron est
    quotidien, commenter à chaque contrôle produirait 365 notifications par an.

    Mais GitHub ne notifie QUE sur création et sur commentaire : réécrire un
    corps ne prévient personne. L'issue #9, ouverte le 17/08 et parfaitement
    exacte, listait six pipelines dégradés sans avoir alerté qui que ce soit :
    la panne du 18/08 n'a été vue par personne. L'anti-spam avait rendu
    l'alerte silencieuse au point de ne plus alerter.

    D'où le commentaire de TRANSITION : on commente une fois, quand l'ENSEMBLE
    des pipelines dégradés change (un id y entre ou en sort), zéro le reste du
    temps. Le cron reste quotidien, la notification redevient un événement.
    `previously_degraded=None` = état précédent inconnu : on ne commente pas,
    faute de savoir ce qui a bougé.

    `degraded` ne contient que les statuts d'alarme (ALARM_STATUSES) : une
    brique `degraded` (run rouge, données à jour) ou `paused` n'ouvre ni ne
    garde l'issue ouverte. Sa sortie est nommée pour ce qu'elle est.
    """
    existing = _gh("GET", repo, token, "/issues",
                   params={"state": "open", "per_page": 100})
    if existing is None:
        return
    issue = next((i for i in existing
                  if i.get("title") == ALERT_TITLE and "pull_request" not in i), None)

    if not degraded:
        if issue:
            body = ["Plus aucun pipeline en panne ni figé. Fermeture automatique."]
            if previously_degraded:
                details = left_lines(rows, sorted(set(previously_degraded)))
                if details:
                    body += [""] + details
            _gh("POST", repo, token, f"/issues/{issue['number']}/comments",
                json={"body": "\n".join(body)})
            _gh("PATCH", repo, token, f"/issues/{issue['number']}", json={"state": "closed"})
            print("   ✓ alerte fermée (plus aucun pipeline dégradé)")
        return

    by_id = {r["pipeline_id"]: r for r in rows}
    lines = [
        ALERT_MARKER,
        f"**{len(degraded)} pipeline(s) dégradé(s)** au dernier contrôle.",
        "",
        "| Pipeline | Statut | Cause | Run |",
        "|---|---|---|---|",
    ]
    for pid in degraded:
        r = by_id.get(pid, {})
        url = r.get("last_run_url") or ""
        link = f"[voir]({url})" if url else "aucun"
        lines.append(f"| `{pid}` | {r.get('status', '?')} | {r.get('last_error') or 'non renseignée'} | {link} |")
    lines += [
        "",
        "`failing` = le run échoue et les données ne sont plus à jour. `stale` = **le run est",
        "vert mais la table n'a rien reçu** : c'est le cas qu'aucune alerte d'échec classique",
        "ne peut voir.",
        "",
        "Hors de cette liste : `degraded` (dernier run rouge, données à jour) et `paused`",
        "(pause déclarée dans pipelines.yaml). Ils se lisent dans l'onglet Santé du cockpit.",
        "",
        "Cette issue est réécrite à chaque contrôle quotidien et se ferme d'elle-même",
        "quand plus rien n'est en panne ni figé. Un commentaire, la seule chose qui",
        "notifie, n'est ajouté que lorsque la liste ci-dessus change.",
    ]
    body = "\n".join(lines)

    entered, left = [], []
    if previously_degraded is not None:
        before = set(previously_degraded)
        entered = [p for p in degraded if p not in before]
        left = sorted(before - set(degraded))

    if issue:
        _gh("PATCH", repo, token, f"/issues/{issue['number']}", json={"body": body})
        if entered or left:
            _gh("POST", repo, token, f"/issues/{issue['number']}/comments",
                json={"body": transition_comment(rows, entered, left)})
            print(f"   ✓ transition signalée (issue #{issue['number']}) : "
                  f"+{len(entered)} / -{len(left)}")
        else:
            print(f"   ✓ alerte mise à jour (issue #{issue['number']}) : "
                  "ensemble inchangé, personne n'est notifié")
    else:
        # Créer l'issue notifie déjà : pas de commentaire de transition en plus.
        created = _gh("POST", repo, token, "/issues",
                      json={"title": ALERT_TITLE, "body": body})
        if created:
            print(f"   ✓ alerte ouverte (issue #{created['number']})")


STATUS_ICONS = {"ok": "✅", "failing": "🔴", "degraded": "🟡", "stale": "🟠",
                "paused": "⏸️", "unknown": "⚪"}


def main():
    dry_run = "--dry-run" in sys.argv

    supabase_url = env_required("SUPABASE_URL").rstrip("/")
    service_key = env_required("SUPABASE_SERVICE_KEY")
    gh_token = env_required("GITHUB_TOKEN")
    repo = env_required("GITHUB_REPOSITORY")

    pipelines = load_pipelines()
    paused_count = sum(1 for p in pipelines if p.get("paused"))
    print("=" * 60)
    print("🩺 SANTÉ DES PIPELINES")
    print(f"   Repo : {repo}")
    print(f"   {len(pipelines)} briques sous surveillance, dont {paused_count} en pause")
    print("=" * 60)

    now = datetime.now(timezone.utc)
    rows = []
    degraded = []

    for pipe in pipelines:
        pid = pipe["id"]
        health = pipe["health"]
        remote = pipe.get("remote", False)
        paused = pipe.get("paused", False)

        # Une routine distante n'a pas de run GitHub : l'interroger renverrait
        # systématiquement une liste vide et coûterait un appel API pour rien.
        # Une brique en pause garde le sien : il donne le lien du dernier run.
        run_info = (summarize_runs([]) if remote
                    else collect_run_info(repo, gh_token, pipe.get("workflow_file", "")))
        if run_info.get("unreadable"):
            # Un « unknown » fermerait l'alerte d'une panne toujours là : rien
            # n'est écrit, l'état d'hier et l'issue restent.
            print(f"FATAL: GitHub ne répond pas pour {pid} après trois essais, rien n'est écrit")
            return 1

        # Âge du dernier run, quelle que soit sa conclusion : le seul signal
        # qui reste quand un cron cesse d'être déclenché.
        last_run_at = parse_ts(run_info["last_run_at"])
        run_age_hours = (round((now - last_run_at).total_seconds() / 3600, 1)
                         if last_run_at else None)

        # Fraîcheur : uniquement si le pipeline est censé écrire à chaque run.
        # Mesurée aussi en pause : c'est elle qui date la dernière donnée.
        table = health.get("table")
        date_column = health.get("date_column")
        has_probe = bool(table and date_column)
        last_seen = age_hours = None
        if has_probe:
            last_seen = data_freshness(supabase_url, service_key, table, date_column,
                                       health.get("filter"))
            if last_seen:
                age_hours = round((now - last_seen).total_seconds() / 3600, 1)

        status = verdict(run_info, age_hours, health.get("max_age_hours"),
                         remote=remote, has_probe=has_probe,
                         run_age_hours=run_age_hours,
                         max_run_age_hours=health.get("max_run_age_hours"),
                         paused=paused)

        # Brique figée côté GitHub : demander à GitHub s'il lance encore le
        # workflow, au lieu de supposer.
        workflow_state = None
        if status == "stale" and not remote:
            workflow_state = github_workflow_state(repo, gh_token, pipe.get("workflow_file", ""))

        row = build_row(pipe, run_info, last_seen, age_hours, status, now,
                        run_age_hours=run_age_hours, workflow_state=workflow_state)
        rows.append(row)
        last_error = row["last_error"]

        icon = STATUS_ICONS.get(status, "?")
        detail = f" : {last_error}" if last_error else ""
        print(f"{icon} {pid:22} {status:8}{detail}")
        if status in ALARM_STATUSES:
            degraded.append(pid)

    previously = None
    if dry_run:
        print("\n[dry-run] aucune écriture en base")
    else:
        # Impérativement AVANT l'upsert, qui écrase l'état précédent : c'est
        # lui qui dit si l'ensemble dégradé a changé, donc s'il faut notifier.
        previously = previous_degraded(supabase_url, service_key)
        written = rows
        try:
            upsert_health(supabase_url, service_key, rows)
        except StatusVocabularyError as exc:
            # La base n'a pas la migration sql/040 : on garde le relevé du jour
            # dans l'ancien vocabulaire plutôt que de geler toute la table.
            print("   ! La base refuse les statuts degraded/paused (migration "
                  f"sql/040 non appliquée) : réécriture en ancien vocabulaire. {exc}")
            written = legacy_rows(rows)
            upsert_health(supabase_url, service_key, written)
            # En ancien vocabulaire, un `degraded` (ou `paused`) est relu au
            # contrôle suivant comme une alarme qu'il n'est pas : sans ce filtre,
            # l'issue recevrait chaque jour « ne comptent plus comme pannes ».
            if previously is not None:
                computed = {r["pipeline_id"]: r.get("status") for r in rows}
                previously = [p for p in previously
                              if computed.get(p) not in ("degraded", "paused")]
        print(f"\n✓ {len(written)} lignes écrites dans pipeline_health")
        removed = prune_health(supabase_url, service_key,
                               [r["pipeline_id"] for r in written])
        if removed:
            print(f"✓ {len(removed)} ligne(s) élaguée(s) : {', '.join(removed)}")

    print(f"\n{len(degraded)} pipeline(s) dégradé(s)" + (f" : {', '.join(degraded)}" if degraded else ""))

    # Canal d'alerte hors cockpit. Le bandeau front existe déjà mais s'affiche
    # sur l'onglet propriétaire du pipeline, donc, pour les pipelines en panne,
    # sur des onglets désertés. Une issue GitHub se voit sans ouvrir le cockpit.
    if dry_run:
        print("[dry-run] alerte GitHub non synchronisée")
    else:
        sync_alert_issue(repo, gh_token, rows, degraded,
                         previously_degraded=previously)

    # Sortie 0 même en cas de pipeline dégradé : ce workflow rapporte l'état,
    # il n'échoue pas à cause de l'état qu'il rapporte. Sinon on remplacerait
    # un échec silencieux par un autre.
    return 0


if __name__ == "__main__":
    sys.exit(main())
