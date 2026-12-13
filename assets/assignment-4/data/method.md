# UAE GeoNames data and reproduction

**Source snapshot.** The original GeoNames UAE archive was retrieved on December 10, 2026. The included UAE admin lookup and class P code lookup were excerpted from the GeoNames files below on the same date. The map and chart describe this snapshot. A live record page can change after the download.

- [UAE country file, AE.zip](https://download.geonames.org/export/dump/AE.zip)
- [Administrative division lookup](https://download.geonames.org/export/dump/admin1CodesASCII.txt)
- [Feature code lookup](https://download.geonames.org/export/dump/featureCodes_en.txt)
- [GeoNames data format](https://download.geonames.org/export/dump/readme.txt)
- [GeoNames feature definitions](https://www.geonames.org/export/codes.html)

Source data © GeoNames contributors, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). This project filters the archive and adds a script-based coverage measure. The bundled original ZIP remains unchanged.

On 12 December 2026, the latest downloadable archive was timestamped 11 December. Its 8,584 data rows matched the bundled `AE.txt` byte for byte. The maps retain the dated 10 December archive to reproduce the documented process.

## Rebuild

From the project folder, run the following with Python 3. The script uses only the standard library and the bundled files, so no network requests are required.

```sh
python3 assets/assignment-4/processing/build_data.py
```

The script validates the 19-column country file, skips exact copies of a record by GeoNames ID, and raises an error on conflicting rows that share an ID. This download contained 8,584 rows and 8,584 distinct IDs. The analysis uses 2,406 UAE records in feature class P. Distinct GeoNames IDs remain separate records even when their names or coordinates match. Each map record retains its feature code and source link.

## Measure

A label contributes to coverage when its primary name or a comma-separated alternate contains at least one Unicode character from a letter category whose Unicode name begins with “ARABIC ”. A mixed-script label qualifies. Arabic-script digits, punctuation and combining marks by themselves do not qualify. The calculation uses the scripts of the stored labels. The country file's convenience alternate-name column does not supply language tags, so the calculation cannot establish the language, official status, or contemporary usage of an individual spelling. The ASCII field is retained for search and may contain a GeoNames transliteration.

The numerator counts distinct GeoNames records with at least one qualifying label, not the number of aliases. The denominator is all qualifying records in the active subset. The “all class P” comparison includes every class P subtype in the snapshot. The “PPL only” comparison uses exactly the PPL code and excludes codes such as PPLC, PPLA and PPLX. In particular, PPLX describes sections of populated places. Counts describe database records rather than a census of distinct physical settlements or residents.

The seven emirate groups come from GeoNames admin1 codes. One blank and four general code `00` entries remain in the national totals under “Unassigned”. This analysis leaves their emirates unknown. Coordinates and labels remain available so readers can inspect those records.

Percentages are rounded to one decimal place with halves rounded up. Exact numerators and denominators are provided alongside them.

## Outputs

- `uae-populated-places.csv` contains one row per mapped record. It is UTF-8 with a byte order mark so spreadsheet readers recognize the script. Array fields contain JSON.
- `data-dictionary.csv` describes every column in the download.
- `places.json` contains the map records. `map-data.js` bundles those records and the summary for a preview opened directly from a local file.
- `summary.json` contains the chart counts and percentages, source-file SHA-256 checksums, and verified demo record IDs.

## Name search

Search uses the recorded primary, ASCII and alternate labels. It normalizes Unicode, ignores case, combining marks, tatweel and join controls, and treats punctuation as word separators. It sorts exact normalized matches ahead of partial matches. The popup presents the original text. Filters narrow the searchable set, while example buttons reset to the national view so the paired searches can be reproduced.

The Wikimapia outlink centers that site on the selected record’s GeoNames latitude and longitude. It is an external map view for readers. The coverage analysis and the search index use the GeoNames snapshot.

## What drives the Abu Dhabi–Sharjah reversal?

In the full class P set, Abu Dhabi has 1,687 Arabic-script matches among 1,699 PPLX records. Sharjah has 0 among 82. Removing only PPLX gives Abu Dhabi (1,701 − 1,687) ÷ (1,812 − 1,699) = 14/113 (12.4%), and Sharjah (8 − 0) ÷ (122 − 82) = 8/40 (20.0%). To reproduce that check, group the downloaded CSV by emirate, remove rows with feature code PPLX, and count the remaining rows flagged as having an Arabic-script name. The map’s PPL-only button uses a narrower set with exactly the PPL code.

## Independent check and display layers

A separate check unpacked AE.txt and classified code points using JavaScript Unicode script and letter properties. Its Arabic-script flags matched all 2,406 published GeoNames records. In the 1,676 Abu Dhabi PPLX rows with last-modified date 2024-03-14, 1,671 had an Arabic-script label. They account for 1,671/1,893 of all Arabic-script matches in the national class P set, or 88.3%. The date group is defined by emirate code 01, feature code PPLX, and the supplied last-modified field.

To isolate the date effect, drop only rows where `emirateCode` is `01`, `featureCode` is `PPLX`, and `modifiedDate` is `2024-03-14`. Count `hasArabic=true` in the remaining rows. The national result becomes 222/730 (30.4%). Abu Dhabi is 30/136 (22.1%), and Sharjah remains 8/122 (6.6%). The shared date explains much of the gap’s size. The separate check excluding every PPLX record changes the ordering. The date field identifies only the latest recorded modification.

Many spellings counts distinct trimmed primary and alternate names after NFC normalization. This can include translations and different scripts. It uses the same GeoNames records and current filters. Satellite imagery provides geographic context and does not enter the calculations.

## Dominant place type

The map assigns the coordinates of GeoNames records to a fixed 0.125-degree grid with origin at 90° S, 180° W. In the UAE these squares are about 14 km north–south and 13 km east–west. The emirate filter applies before tallying PPL and PPLX. A square is shown if it has at least two eligible records. Its color identifies the code with more records or indicates a tie. These counts describe the features recorded in GeoNames.
