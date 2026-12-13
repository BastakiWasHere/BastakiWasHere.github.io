#!/usr/bin/env python3
"""Prepare a compact set of mapped UAE features from a GeoNames AE.zip.

The output retains each record ID, coordinate pair, code and primary name.
It keeps one representative Arabic-script label when available. The original
archive supplies the other fields for reproduction.
"""

from argparse import ArgumentParser
from collections import Counter
from datetime import date
from hashlib import sha256
import json
from math import isfinite
from pathlib import Path
import unicodedata
from zipfile import ZipFile

ARCHIVE_URL = "https://download.geonames.org/export/dump/AE.zip"
DICTIONARY_URL = "https://download.geonames.org/export/dump/featureCodes_en.txt"
SELECTED_CODES = ("PPLX", "PPL", "HTL", "SCH", "WLL", "WAD", "DUNE", "MT")
POINT_LAYERS = {"schools": ["SCH"], "hotels": ["HTL"]}


def arabic_label(primary, alternates):
    """Keep the first recorded Arabic-script label, including Arabic-script exonyms."""
    for label in (primary, *alternates.split(",")):
        if any(
            unicodedata.category(char).startswith("L")
            and unicodedata.name(char, "").startswith("ARABIC")
            for char in label
        ):
            return label.strip()
    return ""


def read_feature_codes(path):
    names = {}
    for entry in path.read_text(encoding="utf-8-sig").splitlines():
        if not entry.strip():
            continue
        code, name, *_ = entry.split("\t")
        names[code] = name
    return names


def prepare(archive_path, code_path):
    all_codes = read_feature_codes(code_path)
    counts = Counter()
    classifications = {}
    points = []
    seen = set()
    with ZipFile(archive_path) as archive:
        info = archive.getinfo("AE.txt")
        snapshot = date(*info.date_time[:3]).isoformat()
        content = archive.read(info).decode("utf-8-sig")
    for line_number, line in enumerate(content.splitlines(), start=1):
        fields = line.split("\t")
        if len(fields) != 19 or fields[8] != "AE":
            raise ValueError(f"Line {line_number} is not a 19-column AE record")
        entity_id = int(fields[0])
        if entity_id in seen:
            raise ValueError(f"Repeated GeoNames ID {entity_id} at line {line_number}")
        seen.add(entity_id)
        lat, lon = map(float, fields[4:6])
        if not (isfinite(lat) and isfinite(lon) and -90 <= lat <= 90 and -180 <= lon <= 180):
            raise ValueError(f"Invalid coordinates for GeoNames ID {entity_id}")
        feature_class, code = fields[6:8]
        feature_key = f"{feature_class}.{code}"
        if code in classifications and classifications[code] != feature_class:
            raise ValueError(f"Ambiguous feature code {code}")
        classifications[code] = feature_class
        if feature_key not in all_codes:
            raise ValueError(f"Missing official definition for {feature_key}")
        counts[code] += 1
        recorded_elevation = int(fields[15]) if fields[15] else None
        points.append(
            [
                entity_id,
                lat,
                lon,
                code,
                fields[1],
                arabic_label(fields[1], fields[3]),
                recorded_elevation,
            ]
        )
    frequency = [
        {"code": code, "name": all_codes[f"{classifications[code]}.{code}"], "count": amount}
        for code, amount in sorted(counts.items(), key=lambda pair: (-pair[1], pair[0]))
    ]
    return {
        "meta": {
            "sourceUrl": ARCHIVE_URL,
            "featureCodeUrl": DICTIONARY_URL,
            "sha256": sha256(archive_path.read_bytes()).hexdigest(),
            "snapshot": snapshot,
            "snapshotNote": "Archive member date (time zone unspecified)",
            "total": len(points),
            "columns": ["id", "lat", "lon", "code", "name", "arabic", "elevation"],
        },
        "featureCounts": frequency,
        "selectedCodes": [code for code in SELECTED_CODES if code in classifications],
        "pointLayers": POINT_LAYERS,
        "points": points,
    }


def main():
    parser = ArgumentParser(description=__doc__)
    parser.add_argument("archive", type=Path, help="Official GeoNames AE.zip")
    parser.add_argument("output", type=Path, help="Output JSON file")
    parser.add_argument(
        "--codes",
        type=Path,
        default=Path(__file__).with_name("featureCodes_en.txt"),
        help="Official GeoNames featureCodes_en.txt (default: adjacent to this script)",
    )
    args = parser.parse_args()
    payload = prepare(args.archive, args.codes)
    content = json.dumps(payload, ensure_ascii=False, allow_nan=False, separators=(",", ":"))
    # Escape the opening characters of HTML tags and preserve valid JSON when inlined.
    args.output.write_text(content.replace("<", "\\u003c") + "\n", encoding="utf-8")


if __name__ == "__main__":
    main()
