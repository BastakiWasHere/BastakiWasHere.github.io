#!/usr/bin/env python3
"""Build the standalone UAE map from the bundled snapshot and map sources."""

import argparse
from base64 import b64encode
import json
from pathlib import Path
import re

from prepare import prepare


def read(path):
    return path.read_text(encoding="utf-8")


def json_script(value):
    return json.dumps(value, ensure_ascii=False, separators=(",", ":"), allow_nan=False).replace(
        "<", "\\u003c"
    )


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("output", type=Path, help="Destination HTML file")
    parser.add_argument("--outline-script", type=Path, help="Also write the outline for the names map")
    args = parser.parse_args()

    source = Path(__file__).resolve().parent
    assets = source.parents[1]
    vendor = assets / "vendor"
    fonts = vendor / "fonts"
    data = prepare(assets / "data/source/AE.zip", source / "featureCodes_en.txt")
    outline = json_script(json.loads(read(source / "outline.geojson")))
    leaflet_js = read(vendor / "leaflet.js").split("//# sourceMappingURL=", 1)[0]
    # This map uses vector symbols and never requests Leaflet's marker images.
    leaflet_css = "\n".join(
        line for line in read(vendor / "leaflet.css").splitlines() if "url(images/" not in line
    )
    font_css = read(fonts / "fonts.css")
    for font in fonts.glob("*.woff2"):
        base64 = b64encode(font.read_bytes()).decode("ascii")
        font_css = font_css.replace(f'url("{font.name}")', f'url("data:font/woff2;base64,{base64}")')
    parts = {
        "LEAFLET_LICENSE": read(vendor / "LEAFLET-LICENSE.txt"),
        "FONT_LICENSES": "\n\n".join(read(path) for path in sorted(fonts.glob("*-OFL.txt"))),
        "FONT_CSS": font_css,
        "LEAFLET_CSS": leaflet_css,
        "MAP_CSS": read(source / "map.css"),
        "LEAFLET_JS": leaflet_js,
        "VIEW_LINKS_JS": read(assets / "view-links.js"),
        "HEX_JS": read(source / "hex.js"),
        "DATA": json_script(data),
        "GEOMETRY": outline,
        "APP": read(source / "map.js"),
    }
    html = re.sub(r"@@([A-Z_]+)@@", lambda match: parts[match[1]], read(source / "template.html"))
    args.output.write_text(html, encoding="utf-8")
    if args.outline_script:
        args.outline_script.write_text(f"window.UAE_OUTLINE = {outline};\n", encoding="utf-8")


if __name__ == "__main__":
    main()
