#!/usr/bin/env python3
"""
Valide jarvis/spec.json :
- Structure conforme au schéma
- IDs uniques par phase et globalement
- depends_on référencent des features qui existent
- progress cohérent avec status (done => 100, backlog => 0)
- Dates ISO valides
- Synchro des onglets : les ids de la sidebar (cockpit/nav.js), les dom_id
  des entrées actives (status différent de "archived") de docs/specs/index.json
  et les ids de jarvis/spec.json::cockpit_tabs forment le même ensemble

Exit code 0 si tout est OK, 1 sinon.
"""
import json
import re
import sys
from datetime import date
from pathlib import Path

REPO_ROOT = Path(__file__).parent.parent
SPEC_PATH = REPO_ROOT / "jarvis" / "spec.json"
INDEX_PATH = REPO_ROOT / "docs" / "specs" / "index.json"
NAV_PATH = REPO_ROOT / "cockpit" / "nav.js"

VALID_PHASE_STATUS = {"done", "in_progress", "backlog", "blocked"}
VALID_FEATURE_STATUS = {"done", "in_progress", "backlog", "blocked"}
VALID_SCOPE = {"perso", "pro"}
VALID_TAB_FREQUENCY = {"realtime", "daily", "weekly", "manual", "mixed"}

REQUIRED_FEATURE_FIELDS = {
    "id", "name", "status", "scope", "progress",
    "description", "implementation", "depends_on", "updated_at"
}
REQUIRED_IMPL_FIELDS = {"files", "dependencies", "key_decisions"}
REQUIRED_PHASE_FIELDS = {"id", "name", "status", "order", "features"}
REQUIRED_TAB_FIELDS = {"id", "label", "description", "data_sources", "frequency", "panel_file"}
REQUIRED_TAB_GROUP_FIELDS = {"id", "label", "tabs"}


def fail(errors: list[str]) -> None:
    print("❌ Validation failed:\n")
    for e in errors:
        print(f"  - {e}")
    sys.exit(1)


def is_iso_date(s: str) -> bool:
    try:
        date.fromisoformat(s)
        return True
    except (ValueError, TypeError):
        return False


def validate(spec: dict) -> list[str]:
    errors = []

    # Meta
    if "meta" not in spec:
        errors.append("Missing 'meta'")
    else:
        for k in ("version", "updated_at"):
            if k not in spec["meta"]:
                errors.append(f"Missing meta.{k}")
        if "updated_at" in spec["meta"] and not is_iso_date(spec["meta"]["updated_at"]):
            errors.append(f"meta.updated_at is not ISO date: {spec['meta']['updated_at']}")

    # Phases
    if "phases" not in spec or not isinstance(spec["phases"], list):
        errors.append("Missing or invalid 'phases' array")
        return errors

    phase_ids = set()
    all_feature_refs = set()  # "phase-id.feature-id"
    orders_seen = []

    for i, phase in enumerate(spec["phases"]):
        prefix = f"phases[{i}]"
        missing = REQUIRED_PHASE_FIELDS - phase.keys()
        if missing:
            errors.append(f"{prefix} missing fields: {missing}")
            continue

        if phase["id"] in phase_ids:
            errors.append(f"{prefix} duplicate phase id: {phase['id']}")
        phase_ids.add(phase["id"])

        if phase["status"] not in VALID_PHASE_STATUS:
            errors.append(f"{prefix} invalid status: {phase['status']}")

        if not isinstance(phase["order"], int):
            errors.append(f"{prefix} order must be int")
        else:
            orders_seen.append(phase["order"])

        feature_ids_in_phase = set()
        for j, feat in enumerate(phase.get("features", [])):
            fprefix = f"{prefix}.features[{j}]"
            missing_f = REQUIRED_FEATURE_FIELDS - feat.keys()
            if missing_f:
                errors.append(f"{fprefix} missing fields: {missing_f}")
                continue

            if feat["id"] in feature_ids_in_phase:
                errors.append(f"{fprefix} duplicate feature id in phase: {feat['id']}")
            feature_ids_in_phase.add(feat["id"])
            all_feature_refs.add(f"{phase['id']}.{feat['id']}")

            if feat["status"] not in VALID_FEATURE_STATUS:
                errors.append(f"{fprefix} invalid status: {feat['status']}")
            if feat["scope"] not in VALID_SCOPE:
                errors.append(f"{fprefix} invalid scope: {feat['scope']}")

            if not isinstance(feat["progress"], int) or not (0 <= feat["progress"] <= 100):
                errors.append(f"{fprefix} progress must be int 0-100")
            else:
                if feat["status"] == "done" and feat["progress"] != 100:
                    errors.append(f"{fprefix} status=done but progress={feat['progress']}")
                if feat["status"] == "backlog" and feat["progress"] != 0:
                    errors.append(f"{fprefix} status=backlog but progress={feat['progress']}")

            # Implementation block
            impl = feat.get("implementation", {})
            missing_impl = REQUIRED_IMPL_FIELDS - impl.keys()
            if missing_impl:
                errors.append(f"{fprefix}.implementation missing: {missing_impl}")
            for key in ("files", "dependencies", "key_decisions"):
                if key in impl and not isinstance(impl[key], list):
                    errors.append(f"{fprefix}.implementation.{key} must be array")

            if not is_iso_date(feat.get("updated_at", "")):
                errors.append(f"{fprefix}.updated_at invalid ISO date")

            if not isinstance(feat.get("depends_on", []), list):
                errors.append(f"{fprefix}.depends_on must be array")

    # Phase orders unique
    if len(orders_seen) != len(set(orders_seen)):
        errors.append(f"Duplicate phase orders: {orders_seen}")

    # Dependency integrity
    for phase in spec["phases"]:
        for feat in phase.get("features", []):
            for dep in feat.get("depends_on", []):
                if dep not in all_feature_refs:
                    errors.append(
                        f"{phase['id']}.{feat['id']} depends_on unknown ref: '{dep}'"
                    )

    # Optional: cockpit_tabs catalog
    ctabs = spec.get("cockpit_tabs")
    if ctabs is not None:
        if not isinstance(ctabs, dict):
            errors.append("cockpit_tabs must be an object")
        else:
            groups = ctabs.get("groups")
            if not isinstance(groups, list):
                errors.append("cockpit_tabs.groups must be a list")
            else:
                tab_ids_seen = set()
                group_ids_seen = set()
                for gi, group in enumerate(groups):
                    gprefix = f"cockpit_tabs.groups[{gi}]"
                    if not isinstance(group, dict):
                        errors.append(f"{gprefix} must be an object")
                        continue
                    missing_g = REQUIRED_TAB_GROUP_FIELDS - group.keys()
                    if missing_g:
                        errors.append(f"{gprefix} missing fields: {missing_g}")
                        continue
                    if group["id"] in group_ids_seen:
                        errors.append(f"{gprefix} duplicate group id: {group['id']}")
                    group_ids_seen.add(group["id"])
                    if not isinstance(group["tabs"], list):
                        errors.append(f"{gprefix}.tabs must be a list")
                        continue
                    for ti, tab in enumerate(group["tabs"]):
                        tprefix = f"{gprefix}.tabs[{ti}]"
                        if not isinstance(tab, dict):
                            errors.append(f"{tprefix} must be an object")
                            continue
                        missing_t = REQUIRED_TAB_FIELDS - tab.keys()
                        if missing_t:
                            errors.append(f"{tprefix} missing fields: {missing_t}")
                            continue
                        if tab["id"] in tab_ids_seen:
                            errors.append(f"{tprefix} duplicate tab id: {tab['id']}")
                        tab_ids_seen.add(tab["id"])
                        if tab["frequency"] not in VALID_TAB_FREQUENCY:
                            errors.append(
                                f"{tprefix} invalid frequency: {tab['frequency']} "
                                f"(must be one of {sorted(VALID_TAB_FREQUENCY)})"
                            )
                        if not isinstance(tab["data_sources"], list):
                            errors.append(f"{tprefix}.data_sources must be a list")
                        elif not tab["data_sources"]:
                            errors.append(f"{tprefix}.data_sources is empty")

    return errors


def strip_js_comments(src: str) -> str:
    """Retire les commentaires // et /* */ situés hors des chaînes (suffisant pour nav.js)."""
    out = []
    i, n = 0, len(src)
    quote = None
    while i < n:
        c = src[i]
        if quote:
            out.append(c)
            if c == "\\" and i + 1 < n:
                out.append(src[i + 1])
                i += 2
                continue
            if c == quote:
                quote = None
            i += 1
            continue
        if c in "\"'`":
            quote = c
            out.append(c)
            i += 1
            continue
        if src.startswith("//", i):
            j = src.find("\n", i)
            i = n if j == -1 else j
            continue
        if src.startswith("/*", i):
            j = src.find("*/", i + 2)
            i = n if j == -1 else j + 2
            continue
        out.append(c)
        i += 1
    return "".join(out)


def read_nav_ids(nav_path: Path) -> list[str] | None:
    """Ids des onglets déclarés dans window.COCKPIT_NAV, dans l'ordre ; None si le tableau est introuvable."""
    src = strip_js_comments(nav_path.read_text(encoding="utf-8"))
    start = src.find("window.COCKPIT_NAV")
    if start == -1:
        return None
    return re.findall(r"\{\s*id\s*:\s*[\"']([^\"']+)[\"']", src[start:])


def spec_tab_ids(spec: dict) -> list[str]:
    """Ids de jarvis/spec.json::cockpit_tabs (les erreurs de structure sont signalées par validate)."""
    ctabs = spec.get("cockpit_tabs")
    groups = ctabs.get("groups") if isinstance(ctabs, dict) else None
    ids = []
    for group in groups if isinstance(groups, list) else []:
        tabs = group.get("tabs") if isinstance(group, dict) else None
        for tab in tabs if isinstance(tabs, list) else []:
            if isinstance(tab, dict) and isinstance(tab.get("id"), str):
                ids.append(tab["id"])
    return ids


def compare_to_nav(label: str, ids: list[str], nav_ids: list[str], hint_extra: str, hint_missing: str) -> list[str]:
    errors = []
    extra = sorted(set(ids) - set(nav_ids))
    missing = sorted(set(nav_ids) - set(ids))
    if extra:
        errors.append(f"{label} : {len(extra)} onglet(s) absent(s) de cockpit/nav.js : {', '.join(extra)} ({hint_extra})")
    if missing:
        errors.append(f"{label} : {len(missing)} onglet(s) de cockpit/nav.js manquant(s) : {', '.join(missing)} ({hint_missing})")
    return errors


def validate_tab_sync(spec: dict, index_path: Path = INDEX_PATH, nav_path: Path = NAV_PATH) -> tuple[list[str], int]:
    """Compare les onglets de la sidebar, de l'index des specs et du catalogue spec.json.

    cockpit/nav.js est la référence : un onglet retiré y disparaît, son entrée
    d'index passe au statut "archived" et il sort de cockpit_tabs. Renvoie les
    erreurs et le nombre d'onglets de la sidebar.
    """
    errors = []
    if not nav_path.exists():
        return [f"Synchro des onglets impossible : {nav_path.name} introuvable ({nav_path})"], 0
    nav_ids = read_nav_ids(nav_path)
    if not nav_ids:
        return ["cockpit/nav.js : aucun onglet lu dans window.COCKPIT_NAV (format inattendu ?), synchro des onglets impossible"], 0
    dup_nav = sorted({i for i in nav_ids if nav_ids.count(i) > 1})
    if dup_nav:
        errors.append(f"cockpit/nav.js : id(s) en double : {', '.join(dup_nav)}")

    try:
        with open(index_path, encoding="utf-8") as f:
            index = json.load(f)
    except FileNotFoundError:
        return errors + [f"Synchro des onglets impossible : docs/specs/index.json introuvable ({index_path})"], len(nav_ids)
    except json.JSONDecodeError as e:
        return errors + [f"docs/specs/index.json : JSON invalide ({e})"], len(nav_ids)
    entries = index.get("tabs") if isinstance(index, dict) else None
    if not isinstance(entries, list):
        return errors + ["docs/specs/index.json : liste 'tabs' absente"], len(nav_ids)

    active = []
    for k, entry in enumerate(entries):
        if not isinstance(entry, dict):
            errors.append(f"docs/specs/index.json : tabs[{k}] n'est pas un objet")
            continue
        if entry.get("status") == "archived":
            continue
        dom_id = entry.get("dom_id")
        if not isinstance(dom_id, str) or not dom_id:
            errors.append(f"docs/specs/index.json : entrée active « {entry.get('slug', k)} » sans dom_id")
            continue
        active.append(dom_id)
    dup_idx = sorted({i for i in active if active.count(i) > 1})
    if dup_idx:
        errors.append(f"docs/specs/index.json : dom_id en double parmi les entrées actives : {', '.join(dup_idx)}")

    errors += compare_to_nav(
        "docs/specs/index.json (entrées actives, dom_id)", active, nav_ids,
        "onglet retiré : passer son entrée au statut \"archived\"",
        "ajouter une entrée active dont le dom_id est l'id de nav.js",
    )
    errors += compare_to_nav(
        "jarvis/spec.json (cockpit_tabs)", spec_tab_ids(spec), nav_ids,
        "onglet retiré : le sortir de cockpit_tabs",
        "ajouter l'onglet dans cockpit_tabs.groups[].tabs",
    )
    return errors, len(nav_ids)


def main() -> None:
    if not SPEC_PATH.exists():
        fail([f"Spec file not found: {SPEC_PATH}"])

    try:
        with open(SPEC_PATH, encoding="utf-8") as f:
            spec = json.load(f)
    except json.JSONDecodeError as e:
        fail([f"Invalid JSON: {e}"])

    errors = validate(spec)
    sync_errors, n_nav_tabs = validate_tab_sync(spec)
    errors += sync_errors
    if errors:
        fail(errors)

    # Summary
    n_phases = len(spec["phases"])
    n_features = sum(len(p.get("features", [])) for p in spec["phases"])
    summary = f"✅ spec.json valid — {n_phases} phases, {n_features} features"
    ctabs = spec.get("cockpit_tabs")
    if ctabs and isinstance(ctabs, dict):
        groups = ctabs.get("groups") or []
        n_tabs = sum(len(g.get("tabs", [])) for g in groups)
        summary += f", {len(groups)} cockpit groups, {n_tabs} cockpit tabs"
    summary += f" ; synchro onglets OK ({n_nav_tabs} ids identiques dans nav.js, index.json et spec.json)"
    print(summary)


if __name__ == "__main__":
    main()
