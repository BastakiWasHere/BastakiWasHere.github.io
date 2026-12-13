"""Rebuild Assignment 4 data from its bundled 10 Dec 2026 GeoNames inputs."""

import csv
import hashlib
import json
import math
import unicodedata
import zipfile
from collections import Counter
from decimal import Decimal, ROUND_HALF_UP
from pathlib import Path

ASSETS = Path(__file__).resolve().parents[1]
DATA = ASSETS / "data"
SOURCE = DATA / "source"
RETRIEVED = "2026-12-10"
DUMP = "https://download.geonames.org/export/dump/"
UNKNOWN = "unknown"


def load_reference(path):
    with path.open(encoding="utf-8", newline="") as file:
        return {row[0]: row[1] for row in csv.reader(file, delimiter="\t") if row}


def arabic_script(label):
    """Count Arabic-script letters, excluding isolated digits, marks and punctuation."""
    return any(
        unicodedata.category(char).startswith("L")
        and unicodedata.name(char, "").startswith("ARABIC ")
        for char in label
    )


def names_from(value):
    return list(dict.fromkeys(name.strip() for name in value.split(",") if name.strip()))


def source_rows():
    with zipfile.ZipFile(SOURCE / "AE.zip") as archive:
        content = archive.read("AE.txt").decode("utf-8")
    rows = {}
    duplicate_rows = 0
    for line_num, record in enumerate(csv.reader(content.splitlines(), delimiter="\t", quoting=csv.QUOTE_NONE), 1):
        if len(record) != 19:
            raise ValueError(f"Expected 19 fields on line {line_num}, found {len(record)}")
        identifier = int(record[0])
        if identifier in rows:
            if record != rows[identifier]:
                raise ValueError(f"Conflicting rows for GeoNames ID {identifier}")
            duplicate_rows += 1
            continue
        rows[identifier] = record
    return rows.values(), duplicate_rows


def load_places(rows, emirates, features):
    places = []
    for row in rows:
        identifier, name, ascii_name, raw_aliases, latitude, longitude, kind, code, country, _, admin1, *rest = row
        if country != "AE" or kind != "P":
            continue
        coordinates = tuple(map(float, (latitude, longitude)))
        if not all(math.isfinite(n) for n in coordinates) or not (-90 <= coordinates[0] <= 90 and -180 <= coordinates[1] <= 180):
            raise ValueError(f"Invalid point for GeoNames ID {identifier}")
        if f"P.{code}" not in features:
            raise ValueError(f"Unknown feature code {code} for GeoNames ID {identifier}")
        emirate_code = admin1 if f"AE.{admin1}" in emirates else UNKNOWN
        aliases = names_from(raw_aliases)
        arabic_names = [label for label in dict.fromkeys([name, *aliases]) if arabic_script(label)]
        places.append({
            "id": int(identifier),
            "name": name,
            "asciiName": ascii_name,
            "aliases": aliases,
            "arabicNames": arabic_names,
            "hasArabic": bool(arabic_names),
            "lat": coordinates[0],
            "lon": coordinates[1],
            "featureCode": code,
            "featureLabel": features[f"P.{code}"],
            "admin1Source": admin1,
            "emirateCode": emirate_code,
            "emirate": emirates.get(f"AE.{admin1}", "Unassigned"),
            "modifiedDate": rest[-1],
            "sourceUrl": f"https://www.geonames.org/{identifier}",
        })
    return places


def statistics(places):
    with_arabic = sum(place["hasArabic"] for place in places)
    total = len(places)
    coverage = (
        float((Decimal(100 * with_arabic) / total).quantize(Decimal("0.1"), rounding=ROUND_HALF_UP))
        if total else None
    )
    return {
        "total": total,
        "withArabic": with_arabic,
        "withoutArabic": total - with_arabic,
        "coverage": coverage,
    }


def breakdown(places):
    return {
        "all": statistics(places),
        "ppl": statistics([r for r in places if r["featureCode"] == "PPL"]),
        "without-pplx": statistics([r for r in places if r["featureCode"] != "PPLX"]),
        "without-cohort": statistics([
            r for r in places if not (
                r["emirateCode"] == "01" and r["featureCode"] == "PPLX" and r["modifiedDate"] == "2024-03-14"
            )
        ]),
    }


def search_key(label):
    return "".join(
        char for char in unicodedata.normalize("NFKD", label).casefold()
        if unicodedata.category(char).startswith(("L", "N"))
    )


def examples(places):
    by_id = {r["id"]: r for r in places}
    specs = {
        "positive": (292968, "Abu Dhabi", "أبوظبي"),
        "negative": (291265, "Nahwa", None),
        "sameCategory": (291696, "Khawr Fakkan", "مدينة خور فكان"),
        "section": (12749790, "E13", "شرق 13"),
    }
    result = {}
    for key, (identifier, latin, arabic) in specs.items():
        record = by_id[identifier]
        if latin not in [record["name"], record["asciiName"], *record["aliases"]]:
            raise ValueError(f"Example {identifier} lost its Latin-script name")
        if (arabic is None and record["hasArabic"]) or (arabic and arabic not in record["arabicNames"]):
            raise ValueError(f"Example {identifier} failed its Arabic-script evidence check")
        result[key] = {
            "id": identifier,
            "latin": latin,
            "arabic": arabic,
            "emirateCode": record["emirateCode"],
            "featureCode": record["featureCode"],
            "sourceUrl": record["sourceUrl"],
        }
    verified_external_query = "النحوة"
    key = search_key(verified_external_query)
    if any(
        key in search_key(label)
        for row in places
        for label in (row["name"], row["asciiName"], *row["aliases"])
    ):
        raise ValueError("The documented external spelling matches a record in the snapshot")
    result["negative"]["unmatchedArabic"] = verified_external_query
    result["negative"]["contextUrl"] = (
        "https://www.visitsharjah.com/East%20Coast_Final.pdf#page=5"
    )
    return result


def save_json(filename, value, compact=False):
    text = json.dumps(value, ensure_ascii=False, separators=(",", ":"), indent=None if compact else 2)
    (DATA / filename).write_text(text + "\n", encoding="utf-8")


FIELD_DEFINITIONS = {
    "id": ("integer", "Unique GeoNames record identifier."),
    "name": ("text", "Primary name as stored in GeoNames."),
    "asciiName": ("text", "GeoNames' plaintext ASCII name, which can be a transliteration."),
    "aliases": ("JSON array", "Names split from the convenience alternate names field, trimmed and exactly deduplicated."),
    "arabicNames": ("JSON array", "Primary or alternate labels that contain at least one Arabic-script letter."),
    "hasArabic": ("boolean", "True if arabicNames contains at least one label."),
    "lat": ("decimal", "Latitude from GeoNames in decimal degrees, WGS84."),
    "lon": ("decimal", "Longitude from GeoNames in decimal degrees, WGS84."),
    "featureCode": ("text", "GeoNames feature code within class P. PPL means populated place and PPLX means section of a populated place."),
    "featureLabel": ("text", "English feature label from the GeoNames feature code lookup."),
    "admin1Source": ("text", "Unmodified GeoNames admin1 code. Blank and 00 refer to unassigned records in this snapshot."),
    "emirateCode": ("text", "Recognized admin1 code, or unknown for unmapped codes."),
    "emirate": ("text", "Emirate from the lookup, or Unassigned. Coordinates do not substitute for missing codes."),
    "modifiedDate": ("date", "GeoNames last modification date. It does not establish the age of the place or name."),
    "sourceUrl": ("URL", "Link to the live GeoNames record, which may change after the download."),
}


def save_csv(places):
    with (DATA / "uae-populated-places.csv").open("w", encoding="utf-8-sig", newline="") as file:
        writer = csv.DictWriter(file, fieldnames=list(FIELD_DEFINITIONS))
        writer.writeheader()
        for place in places:
            rendered = {
                key: json.dumps(value, ensure_ascii=False) if isinstance(value, (list, bool)) else value
                for key, value in place.items()
            }
            writer.writerow(rendered)
    with (DATA / "data-dictionary.csv").open("w", encoding="utf-8-sig", newline="") as file:
        writer = csv.writer(file)
        writer.writerow(("field", "type", "meaning"))
        writer.writerows((field, *details) for field, details in FIELD_DEFINITIONS.items())


def main():
    emirates = load_reference(SOURCE / "uae-admin1.tsv")
    features = load_reference(SOURCE / "populated-place-codes.tsv")
    raw_rows, duplicate_rows = source_rows()
    places = load_places(raw_rows, emirates, features)
    emirate_rows = [
        {"code": code[3:], "name": label, **breakdown([r for r in places if r["emirateCode"] == code[3:]])}
        for code, label in sorted(emirates.items())
    ]
    emirate_rows.append({
        "code": UNKNOWN,
        "name": "Unassigned",
        **breakdown([r for r in places if r["emirateCode"] == UNKNOWN]),
    })
    feature_rows = [
        {"code": code, "label": features[f"P.{code}"], **statistics([r for r in places if r["featureCode"] == code])}
        for code in sorted({r["featureCode"] for r in places})
    ]
    abu_dhabi_sections = [r for r in places if r["emirateCode"] == "01" and r["featureCode"] == "PPLX"]
    summary = {
        "retrievedDate": RETRIEVED,
        "datasetCount": len(raw_rows) + duplicate_rows,
        "datasetUniqueCount": len(raw_rows),
        "duplicateRows": duplicate_rows,
        "overall": breakdown(places),
        "byEmirate": emirate_rows,
        "byFeatureCode": feature_rows,
        "examples": examples(places),
        "abuDhabiSections": {
            **statistics(abu_dhabi_sections),
            "modificationDates": dict(Counter(r["modifiedDate"] for r in abu_dhabi_sections).most_common()),
        },
        "provenance": {
            "archive": DUMP + "AE.zip",
            "adminLookup": DUMP + "admin1CodesASCII.txt",
            "featureLookup": DUMP + "featureCodes_en.txt",
            "documentation": DUMP + "readme.txt",
            "license": "https://creativecommons.org/licenses/by/4.0/",
            "sha256": {f.name: hashlib.sha256(f.read_bytes()).hexdigest() for f in sorted(SOURCE.iterdir()) if f.is_file()},
            "unicodeVersion": unicodedata.unidata_version,
        },
    }
    save_json("places.json", places, compact=True)
    save_json("summary.json", summary)
    save_csv(places)
    archive = json.dumps({"places": places, "summary": summary}, ensure_ascii=False, separators=(",", ":"))
    (DATA / "map-data.js").write_text(f"window.UAE_ATLAS = {archive};\n", encoding="utf-8")


if __name__ == "__main__":
    main()
