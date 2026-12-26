# CityBlueprintV1 Presets — Provenance & Licensing

This directory contains all 207 world-agnostic `CityBlueprintV1` city and settlement presets (`index.json`, `settlements-index.json`, 23 capitals under `capitals/*.json`, and 184 settlements under `settlements/<realmSlug>/*.json`), stored in the lossless compact `lotsCompact` format.

## Licenses

1. **OpenStreetMap-derived street, waterway, coastline, and park geometry extracts**
   - **License:** `ODbL-1.0` (Open Database License 1.0)
   - **Attribution:** `© OpenStreetMap contributors` — https://www.openstreetmap.org/copyright
   - **Scope:** Normalized Overpass API extracts used as real-world structural inspiration (40% OSM hybrid layer for the 23 capitals and 1:1 structural extracts for the 171 OSM-backed settlements).

2. **Hybrid layouts, worldbuilding metadata, landmarks, palettes, and compact codec**
   - **License:** `SagaTree-Original`
   - **Creator:** `iamthamanic` (SagaTree Studio)
   - **Scope:** 60/40 hybrid capital silhouettes (5× scale), fallback layouts for the 13 non-OSM settlements, district and landmark names, `gmOnly` GM notes, `styleZone` color palettes, catalog indexes, and the `CityBlueprintV1` compact tuple format.

## Required Attribution in UI / Exports

Whenever OSM-derived `CityBlueprintV1` data is displayed or exported (e.g. SVG handouts), retain the attribution notice `© OpenStreetMap contributors (ODbL-1.0)`.
