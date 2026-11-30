#!/usr/bin/env python3
"""Собрать посевной каталог: правка имён, SMILES через PubChem/CIR/OPSIN, проверка RDKit."""

import csv
import json
import re
import time
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

from rdkit import Chem
from rdkit.Chem import rdMolDescriptors

ROOT = Path(__file__).resolve().parents[1]
SOURCE = Path("/home/ubuntu/.cursor/projects/workspace/uploads/reagents_import_9a4f.csv")
MAP = Path(__file__).with_name("name_map.tsv")
CACHE = ROOT / "data" / "pubchem_cache.json"
CAS_RE = re.compile(r"\b\d{2,7}-\d{2}-\d\b")
UA = {"User-Agent": "ichnm-reagent-inventory/1.0"}


def load_map():
    with MAP.open(encoding="utf-8") as handle:
        rows = list(csv.DictReader(handle, delimiter="\t"))
    return {int(row["num"]): row for row in rows}


def load_cache():
    if CACHE.exists():
        return json.loads(CACHE.read_text(encoding="utf-8"))
    return {}


def save_cache(cache):
    CACHE.parent.mkdir(parents=True, exist_ok=True)
    CACHE.write_text(json.dumps(cache, ensure_ascii=False), encoding="utf-8")


def fetch(url, timeout=40):
    request = urllib.request.Request(url, headers=UA)
    with urllib.request.urlopen(request, timeout=timeout) as response:
        return response.read().decode("utf-8", "replace")


def fetch_retry(url):
    delay = 1.0
    for attempt in range(4):
        try:
            return fetch(url), None
        except urllib.error.HTTPError as err:
            if err.code == 404:
                return None, "not_found"
            if err.code in (429, 500, 503) and attempt < 3:
                time.sleep(delay)
                delay *= 2
                continue
            return None, "http_%s" % err.code
        except Exception as err:  # noqa: BLE001 — сеть
            if attempt < 3:
                time.sleep(delay)
                delay *= 2
                continue
            return None, str(err)
    return None, "failed"


def pubchem(query, cache):
    key = "pubchem:" + query
    if key in cache:
        return cache[key]
    url = (
        "https://pubchem.ncbi.nlm.nih.gov/rest/pug/compound/name/"
        + urllib.parse.quote(query)
        + "/property/SMILES,MolecularFormula,IUPACName,Title/JSON"
    )
    body, error = fetch_retry(url)
    result = {"ok": False, "error": error}
    if body:
        try:
            props = json.loads(body)["PropertyTable"]["Properties"][0]
            result = {
                "ok": True,
                "smiles": props.get("SMILES") or "",
                "formula": props.get("MolecularFormula") or "",
                "iupac": props.get("IUPACName") or "",
                "title": props.get("Title") or "",
                "cid": props.get("CID"),
            }
        except (KeyError, IndexError, json.JSONDecodeError):
            result = {"ok": False, "error": "bad_json"}
    cache[key] = result
    time.sleep(0.2)
    return result


def pubchem_cas(cid, cache):
    if not cid:
        return ""
    key = "cas:%s" % cid
    if key in cache:
        return cache[key]
    url = "https://pubchem.ncbi.nlm.nih.gov/rest/pug/compound/cid/%s/synonyms/TXT" % cid
    body, _error = fetch_retry(url)
    cas = ""
    if body:
        found = CAS_RE.findall(body[:200000])
        cas = found[0] if found else ""
    cache[key] = cas
    time.sleep(0.2)
    return cas


def cir(query, cache):
    key = "cir:" + query
    if key in cache:
        return cache[key]
    base = "https://cactus.nci.nih.gov/chemical/structure/" + urllib.parse.quote(query)
    smiles_body, error = fetch_retry(base + "/smiles")
    result = {"ok": False, "error": error}
    if smiles_body and "Page not found" not in smiles_body and "<html" not in smiles_body[:200].lower():
        smiles = smiles_body.strip().splitlines()[0].strip()
        cas_body, _ = fetch_retry(base + "/cas")
        cas = ""
        if cas_body:
            found = CAS_RE.findall(cas_body)
            cas = found[0] if found else ""
        result = {"ok": True, "smiles": smiles, "cas": cas}
        time.sleep(0.15)
    cache[key] = result
    return result


def opsin(query, cache):
    key = "opsin:" + query
    if key in cache:
        return cache[key]
    url = "https://opsin.ch.cam.ac.uk/opsin/" + urllib.parse.quote(query) + ".json"
    body, error = fetch_retry(url)
    result = {"ok": False, "error": error}
    if body:
        try:
            data = json.loads(body)
            smiles = data.get("smiles") or ""
            if smiles and data.get("status") == "SUCCESS":
                result = {"ok": True, "smiles": smiles}
        except json.JSONDecodeError:
            result = {"ok": False, "error": "bad_json"}
    cache[key] = result
    time.sleep(0.1)
    return result


def rdkit_check(smiles):
    mol = Chem.MolFromSmiles(smiles)
    if mol is None:
        return None
    canonical = Chem.MolToSmiles(mol, canonical=True, isomericSmiles=True)
    formula = rdMolDescriptors.CalcMolFormula(mol)
    return canonical, formula


def formulas_compatible(pubchem_formula, rdkit_formula):
    if not pubchem_formula or not rdkit_formula:
        return True
    return pubchem_formula.replace(" ", "") == rdkit_formula.replace(" ", "")


def main():
    overrides = load_map()
    cache = load_cache()
    with SOURCE.open(encoding="utf-8") as handle:
        source_rows = list(csv.DictReader(handle))
    resolutions = []
    corrections = []
    seed = []
    try:
        for row in source_rows:
            number = int(row["№"])
            spec = overrides[number]
            original = row["Название"]
            corrected = original if spec["corrected"] in ("", "-") else spec["corrected"]
            changed = "да" if corrected != original else "нет"
            corrections.append({
                "catalog_no": number,
                "category": row["Категория"],
                "original": original,
                "corrected": corrected,
                "confidence": spec["name_confidence"],
                "changed": changed,
                "note": spec["note"],
            })
            smiles = ""
            formula = ""
            cas = ""
            source = ""
            status = "skipped"
            confidence = spec["name_confidence"]
            extra = spec["note"]
            if spec["resolve"] == "y":
                found = pubchem(spec["english"], cache)
                if found.get("ok") and found.get("smiles"):
                    checked = rdkit_check(found["smiles"])
                    if checked:
                        smiles, rdkit_formula = checked
                        formula = found.get("formula") or rdkit_formula
                        if not formulas_compatible(found.get("formula") or "", rdkit_formula):
                            formula = rdkit_formula
                            extra = (extra + " " if extra else "") + "Формула взята из RDKit."
                        cas = pubchem_cas(found.get("cid"), cache)
                        source = "pubchem"
                        status = "resolved"
                    else:
                        status = "unresolved"
                        extra = (extra + " " if extra else "") + "PubChem вернул SMILES, RDKit его не принял."
                        confidence = "low"
                else:
                    backup = cir(spec["english"], cache)
                    origin = "cir"
                    if not backup.get("ok"):
                        backup = opsin(spec["english"], cache)
                        origin = "opsin"
                    if backup.get("ok") and backup.get("smiles"):
                        checked = rdkit_check(backup["smiles"])
                        if checked:
                            smiles, formula = checked
                            cas = backup.get("cas") or ""
                            source = origin
                            status = "resolved"
                        else:
                            status = "unresolved"
                            extra = (extra + " " if extra else "") + "Запасной источник дал SMILES, RDKit его не принял."
                            confidence = "low"
                    else:
                        status = "unresolved"
                        extra = (extra + " " if extra else "") + "Не найдено в PubChem, CIR и OPSIN."
                        confidence = "low"
            resolutions.append({
                "catalog_no": number,
                "original_name": original,
                "corrected_name": corrected,
                "query": "" if spec["english"] == "-" else spec["english"],
                "status": status,
                "confidence": confidence if status == "resolved" else spec["name_confidence"],
                "smiles": smiles,
                "formula": formula,
                "cas": cas,
                "source": source,
                "note": extra.strip(),
            })
            synonyms = original if corrected != original else ""
            seed.append({
                "№": number,
                "Категория": row["Категория"],
                "Название": corrected,
                "Синонимы": synonyms,
                "CAS": cas,
                "Формула": formula,
                "SMILES": smiles,
                "Местонахождение": row["Местонахождение"],
                "Файл-источник": row["Файл-источник"],
                "Примечание": row["Примечание"],
                "structure_source": source,
                "structure_confidence": confidence if smiles else "",
            })
            if number % 25 == 0:
                save_cache(cache)
                print("готово", number, status, corrected, flush=True)
    finally:
        save_cache(cache)

    data = ROOT / "data"
    data.mkdir(exist_ok=True)
    write_csv(data / "name_corrections.csv", corrections, [
        "catalog_no", "category", "original", "corrected", "confidence", "changed", "note",
    ])
    write_csv(data / "structure_resolution.csv", resolutions, [
        "catalog_no", "original_name", "corrected_name", "query", "status", "confidence",
        "smiles", "formula", "cas", "source", "note",
    ])
    write_csv(data / "reagents_seed.csv", seed, [
        "№", "Категория", "Название", "Синонимы", "CAS", "Формула", "SMILES",
        "Местонахождение", "Файл-источник", "Примечание", "structure_source", "structure_confidence",
    ])
    seed_text = (data / "reagents_seed.csv").read_text(encoding="utf-8")
    (ROOT / "apps-script" / "Seed.html").write_text(seed_text, encoding="utf-8")
    resolved = sum(1 for item in resolutions if item["status"] == "resolved")
    print("resolved", resolved, "of", len(resolutions))


def write_csv(path, rows, fields):
    with path.open("w", encoding="utf-8", newline="") as handle:
        writer = csv.DictWriter(handle, fieldnames=fields)
        writer.writeheader()
        writer.writerows(rows)


if __name__ == "__main__":
    main()
