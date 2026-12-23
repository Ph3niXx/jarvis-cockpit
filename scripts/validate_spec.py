#!/usr/bin/env python3
"""
Valide jarvis/spec.json, le catalogue des onglets lu par Jarvis Lab :
- structure et rythmes conformes, ids uniques
- mêmes onglets dans la sidebar (cockpit/nav.js), dans l'index des specs
  (docs/specs/index.json, dom_id des entrées actives) et dans le catalogue
- même nom et même groupe que la sidebar, dans la fiche, l'index et le catalogue
- description et tables recopiées de la fiche de l'onglet (docs/specs/tab-*.md) :
  la phrase « > » qui l'ouvre, et la première colonne de ses sources de données
- date de l'index égale à celle de la section « Dernière MAJ » de la fiche

    python scripts/validate_spec.py          contrôle, code 1 au premier écart
    python scripts/validate_spec.py --fix    recopie la sidebar et les fiches dans le catalogue et l'index
"""
import json
import re
import sys
from datetime import date
from pathlib import Path

REPO_ROOT = Path(__file__).parent.parent
SPEC_PATH = REPO_ROOT / "jarvis" / "spec.json"
SPECS_DIR = REPO_ROOT / "docs" / "specs"
INDEX_PATH = SPECS_DIR / "index.json"
NAV_PATH = REPO_ROOT / "cockpit" / "nav.js"

RHYTHMS = {"realtime", "daily", "weekly", "manual", "mixed"}
TAB_FIELDS = {"id", "label", "description", "data_sources", "frequency", "panel_file"}
GROUP_FIELDS = {"id", "label", "tabs"}


def is_iso_date(s: object) -> bool:
    try:
        date.fromisoformat(s)
        return True
    except (ValueError, TypeError):
        return False


def catalogue(spec: dict) -> list[dict]:
    """Les onglets du catalogue, à plat ; ce qui est mal formé est signalé par validate."""
    ctabs = spec.get("cockpit_tabs")
    groups = ctabs.get("groups") if isinstance(ctabs, dict) else None
    tabs = []
    for group in groups if isinstance(groups, list) else []:
        inner = group.get("tabs") if isinstance(group, dict) else None
        tabs += [t for t in inner if isinstance(t, dict)] if isinstance(inner, list) else []
    return tabs


def validate(spec: dict) -> list[str]:
    errors = []
    if not is_iso_date((spec.get("meta") or {}).get("updated_at")):
        errors.append("meta.updated_at : date ISO attendue")
    groups = (spec.get("cockpit_tabs") or {}).get("groups")
    if not isinstance(groups, list) or not groups:
        return errors + ["cockpit_tabs.groups : liste attendue"]
    seen = set()
    for gi, group in enumerate(groups):
        where = f"cockpit_tabs.groups[{gi}]"
        missing = GROUP_FIELDS - set(group) if isinstance(group, dict) else GROUP_FIELDS
        if missing or not isinstance(group["tabs"], list):
            errors.append(f"{where} : il manque {', '.join(sorted(missing)) or 'une liste tabs'}")
            continue
        for ti, tab in enumerate(group["tabs"]):
            at = f"{where}.tabs[{ti}]"
            missing = TAB_FIELDS - set(tab) if isinstance(tab, dict) else TAB_FIELDS
            if missing:
                errors.append(f"{at} : il manque {', '.join(sorted(missing))}")
                continue
            if tab["id"] in seen:
                errors.append(f"{at} : onglet « {tab['id']} » en double")
            seen.add(tab["id"])
            if tab["frequency"] not in RHYTHMS:
                errors.append(f"{at}.frequency : « {tab['frequency']} » pas dans {sorted(RHYTHMS)}")
            if not isinstance(tab["data_sources"], list) or not tab["data_sources"]:
                errors.append(f"{at}.data_sources : liste non vide attendue")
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


def read_nav(nav_path: Path = NAV_PATH) -> dict[str, tuple[str, str]]:
    """{ id: (nom, groupe) } de chaque onglet de window.COCKPIT_NAV."""
    src = strip_js_comments(nav_path.read_text(encoding="utf-8"))
    tabs, group = {}, ""
    for found in re.finditer(r"""\bgroup\s*:\s*"([^"]*)"|\{\s*id\s*:\s*"([^"]+)"\s*,\s*label\s*:\s*"([^"]*)\"""", src[src.find("window.COCKPIT_NAV"):]):
        if found.group(2):
            tabs[found.group(2)] = (found.group(3), group)
        else:
            group = found.group(1)
    return tabs


def compare_to_nav(label: str, ids: list[str], nav_ids: list[str], hint_extra: str, hint_missing: str) -> list[str]:
    errors = []
    extra = sorted(set(ids) - set(nav_ids))
    missing = sorted(set(nav_ids) - set(ids))
    if extra:
        errors.append(f"{label} : {len(extra)} onglet(s) absent(s) de cockpit/nav.js : {', '.join(extra)} ({hint_extra})")
    if missing:
        errors.append(f"{label} : {len(missing)} onglet(s) de cockpit/nav.js manquant(s) : {', '.join(missing)} ({hint_missing})")
    return errors


def read_index(index_path: Path = INDEX_PATH) -> tuple[dict[str, str], list[str]]:
    """{ dom_id: slug } des entrées actives de docs/specs/index.json, et les écarts trouvés."""
    try:
        index = json.loads(index_path.read_text(encoding="utf-8"))
    except FileNotFoundError:
        return {}, [f"docs/specs/index.json introuvable ({index_path})"]
    except json.JSONDecodeError as e:
        return {}, [f"docs/specs/index.json : JSON invalide ({e})"]
    entries = index.get("tabs") if isinstance(index, dict) else None
    if not isinstance(entries, list):
        return {}, ["docs/specs/index.json : liste 'tabs' absente"]
    slugs, errors = {}, []
    for k, entry in enumerate(entries):
        if not isinstance(entry, dict):
            errors.append(f"docs/specs/index.json : tabs[{k}] n'est pas un objet")
        elif entry.get("status") != "archived":
            dom_id = entry.get("dom_id")
            if not isinstance(dom_id, str) or not dom_id:
                errors.append(f"docs/specs/index.json : entrée active « {entry.get('slug', k)} » sans dom_id")
            elif dom_id in slugs:
                errors.append(f"docs/specs/index.json : dom_id « {dom_id} » en double parmi les entrées actives")
            else:
                slugs[dom_id] = entry.get("slug") or dom_id
    return slugs, errors


def validate_tab_sync(spec: dict, index_path: Path = INDEX_PATH, nav_path: Path = NAV_PATH) -> tuple[list[str], int]:
    """cockpit/nav.js est la référence : un onglet retiré y disparaît, son entrée d'index
    passe au statut "archived" et il sort du catalogue. Rend les écarts et le nombre d'onglets."""
    nav_ids = read_nav_ids(nav_path) if nav_path.exists() else None
    if not nav_ids:
        return [f"aucun onglet lu dans window.COCKPIT_NAV ({nav_path}), synchro impossible"], 0
    errors = []
    dup = sorted({i for i in nav_ids if nav_ids.count(i) > 1})
    if dup:
        errors.append(f"cockpit/nav.js : id(s) en double : {', '.join(dup)}")
    slugs, index_errors = read_index(index_path)
    errors += index_errors
    if slugs:
        errors += compare_to_nav(
            "docs/specs/index.json (entrées actives, dom_id)", list(slugs), nav_ids,
            "onglet retiré : passer son entrée au statut \"archived\"",
            "ajouter une entrée active dont le dom_id est l'id de nav.js",
        )
    errors += compare_to_nav(
        "jarvis/spec.json (cockpit_tabs)", [t.get("id") for t in catalogue(spec) if t.get("id")], nav_ids,
        "onglet retiré : le sortir de cockpit_tabs",
        "ajouter l'onglet dans cockpit_tabs.groups[].tabs",
    )
    return errors, len(nav_ids)


def read_sheet(path: Path) -> tuple[str | None, list[str]]:
    """La phrase qui ouvre une fiche (`> …`), et les tables de sa section « sources de données »."""
    text = path.read_text(encoding="utf-8")
    opening = re.search(r"^> (.+)$", text, re.M)
    section = re.search(r"^## [^\n]*sources de données[^\n]*\n(.*?)(?=^## |\Z)", text, re.M | re.S)
    tables = []
    for row in re.findall(r"^\|([^|\n]+)\|", section.group(1), re.M) if section else []:
        tables += [t for t in re.findall(r"`([a-z_][a-z0-9_]*)`", row) if t not in tables]
    return (opening.group(1).strip() if opening else None), tables


def sync_sheets(spec: dict, fix: bool = False, specs_dir: Path = SPECS_DIR, index_path: Path = INDEX_PATH) -> list[str]:
    """Écarts entre le catalogue et les fiches ; `fix` les corrige dans `spec` et rend une liste vide."""
    slugs, _ = read_index(index_path)
    errors = []
    for tab in catalogue(spec):
        path = specs_dir / f"tab-{slugs.get(tab.get('id'), tab.get('id'))}.md"
        if not path.exists():
            errors.append(f"{tab.get('id')} : fiche {path.name} introuvable")
            continue
        opening, tables = read_sheet(path)
        if not opening:
            errors.append(f"{path.name} : pas de phrase d'ouverture (« > … ») sous le titre")
            continue
        for field, value in (("description", opening), ("data_sources", tables)):
            if value and tab.get(field) != value:
                if fix:
                    tab[field] = value
                else:
                    errors.append(f"jarvis/spec.json, onglet « {tab['id']} » : {field} ne reprend plus {path.name} (python scripts/validate_spec.py --fix)")
    return errors


def sync_names(spec: dict, index: dict, fix: bool = False, specs_dir: Path = SPECS_DIR, nav_path: Path = NAV_PATH) -> list[str]:
    """Nom, groupe et date de chaque onglet, d'un fichier à l'autre ; `fix` corrige `spec` et `index`."""
    nav, errors = read_nav(nav_path), []

    def same(where: str, holder: dict, field: str, value: str) -> None:
        if holder.get(field) == value:
            return
        if fix:
            holder[field] = value
        else:
            errors.append(f"{where} : {field} « {holder.get(field)} » au lieu de « {value} » (python scripts/validate_spec.py --fix)")

    for group in (spec.get("cockpit_tabs") or {}).get("groups") or []:
        for tab in group.get("tabs") or []:
            label, home = nav.get(tab.get("id"), (None, None))
            if label:
                same(f"jarvis/spec.json, onglet « {tab['id']} »", tab, "label", label)
                if group.get("label") != home:
                    errors.append(f"jarvis/spec.json, onglet « {tab['id']} » : rangé dans « {group.get('label')} » au lieu de « {home} »")
    for entry in index.get("tabs") or []:
        label, home = nav.get(entry.get("dom_id"), (None, None))
        path = specs_dir / f"tab-{entry.get('slug')}.md"
        if not label or entry.get("status") == "archived" or not path.exists():
            continue
        where, text = f"docs/specs/index.json, « {entry['slug']} »", path.read_text(encoding="utf-8")
        same(where, entry, "title", label)
        same(where, entry, "group", home)
        title = re.match(r"# (.+)", text)
        if not title or title.group(1).strip() != label:
            errors.append(f"{path.name} : titre « {title.group(1).strip() if title else ''} » au lieu de « {label} »")
        dated = re.search(r"^## Dernière MAJ\n+\W*(\d{4}-\d{2}-\d{2})", text, re.M)
        if not dated:
            errors.append(f"{path.name} : pas de date sous « ## Dernière MAJ »")
        else:
            same(where, entry, "last_updated", dated.group(1))
    return errors


def main(argv: list[str]) -> int:
    try:
        spec = json.loads(SPEC_PATH.read_text(encoding="utf-8"))
    except (FileNotFoundError, json.JSONDecodeError) as e:
        print(f"❌ {SPEC_PATH} illisible : {e}")
        return 1
    fix = "--fix" in argv
    errors = sync_sheets(spec, fix=fix)
    try:
        index = json.loads(INDEX_PATH.read_text(encoding="utf-8"))
        errors += sync_names(spec, index, fix=fix)
    except (FileNotFoundError, json.JSONDecodeError):
        index = None   # read_index le dit plus bas
    if fix:
        for path, data in ((SPEC_PATH, spec), (INDEX_PATH, index)):
            if data is not None:
                path.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8", newline="\n")
    errors += validate(spec)
    sync_errors, n = validate_tab_sync(spec)
    errors += sync_errors
    if errors:
        print("❌ Catalogue des onglets :\n")
        for e in errors:
            print(f"  - {e}")
        return 1
    print(f"✅ {n} onglets : mêmes ids, noms et dates dans nav.js, index.json, spec.json et les fiches")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
