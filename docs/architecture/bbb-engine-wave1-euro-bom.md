# BBB-Engine Wave 1 — Euro/Dornell Kit BOM & Credit Estimate (#1569)

> **Status:** Stufe A abgeschlossen (0 Meshy-Credits ausgegeben). **STOPP vor Stufe B:** Bezahltes Meshy-Batching erst nach ausdrücklicher Freigabe durch Ben.

## Architektur-Verweis
- Pure Domain-Verträge & Schemas: [`src/domains/bbb/`](../../src/domains/bbb/index.ts)
  - `BuildingBlueprintV1` (`building-blueprint.ts`), `AssetBlueprintV1` (`asset-blueprint.ts`), `GarmentBlueprintV1` (`garment-blueprint.ts`)
  - Raster- & glTF-Socket-Standard (`grid-and-sockets.ts`: `2,0 m × 3,0 m × 0,25 m`, Sub-Grid `0,5 m`, Toleranz `<= 1,0 mm`, Compile-Budget `< 30 ms`)
  - Fail-closed Validatoren (`validate.ts`) + Wave-1-BOM & Credit-Rechner (`euro-dornell-kit-bom.ts`)
- Blender-Normalisierer: [`scripts/blender/fit_modular_kit_piece.py`](../../scripts/blender/fit_modular_kit_piece.py) (Blender 5.0.1, `< 1 mm` Snap + Post-Export-glTF-Prüfung, matte PBR-Kalibrierung, Dual-LOD `lod0`/`lod1`, `asset.extras.sagatree.bbb`)
- Automatisierter Vertragstest: [`scripts/bbb-engine-contract.self-test.mjs`](../../scripts/bbb-engine-contract.self-test.mjs) (registriert in `npm run test-gate`)

## 1. Wave-1-Baustein-Stückliste (`euro-dornell-v1` · 28 Bausteine)

Verteilung: **21× `standard`** (davon **3× `proceduralAlternativeEligible`**) + **7× `hero`** = **28 Bausteine**.

| # | Piece ID | Bezeichnung | Kat. | Größe W×H×D (m) | Pivot | PBR-Preset | LOD0 / LOD1 Tris | Tier | Prozedural? |
|---|---|---|---|---|---|---|---|---|---|
| 1 | `euro-wall-plaster-solid` | Putz-Wandmodul (geschlossen) | `wall` | 2,0 × 3,0 × 0,25 | `front_flush` | `plaster_stone` | 1600 / 400 | standard | – |
| 2 | `euro-wall-plaster-window` | Putz-Wandmodul (Bogenfenster) | `wall` | 2,0 × 3,0 × 0,25 | `front_flush` | `plaster_stone` | 2600 / 650 | standard | – |
| 3 | `euro-wall-plaster-balcony` | Putz-Wandmodul (Schmiedeeisen-Balkon) | `wall` | 2,0 × 3,0 × 0,90 | `front_flush` | `civic_mixed` | 4200 / 1000 | **hero** | – |
| 4 | `euro-wall-plaster-shopfront` | Putz-Wandmodul (Arkaden-Ladenfront) | `wall` | 2,0 × 3,0 × 0,35 | `front_flush` | `civic_mixed` | 3000 / 750 | standard | – |
| 5 | `euro-wall-brick-solid` | Backstein-Wandmodul (geschlossen) | `wall` | 2,0 × 3,0 × 0,25 | `front_flush` | `brick_masonry` | 1600 / 400 | standard | – |
| 6 | `euro-wall-brick-window` | Backstein-Wandmodul (Sprossenfenster) | `wall` | 2,0 × 3,0 × 0,25 | `front_flush` | `brick_masonry` | 2600 / 650 | standard | – |
| 7 | `euro-wall-door-portal` | Portal-Wandmodul (Doppeltür) | `wall` | 2,0 × 3,0 × 0,35 | `front_flush` | `civic_mixed` | 3200 / 800 | standard | – |
| 8 | `euro-wall-interior-partition` | Innenwand-Modul (Putz & Sockel) | `wall` | 2,0 × 3,0 × 0,20 | `bottom_center` | `plaster_stone` | 900 / 220 | standard | **ja** |
| 9 | `euro-corner-90-quoin` | 90°-Eckpfeiler (Bossenwerk) | `corner_pier` | 0,6 × 3,0 × 0,60 | `bottom_center` | `plaster_stone` | 1400 / 360 | standard | – |
| 10 | `euro-corner-chamfer-45` | 45°-Eixample-Eckfassade (Fase) | `corner_pier` | 2,0 × 3,0 × 1,20 | `bottom_center` | `plaster_stone` | 2600 / 650 | standard | – |
| 11 | `euro-column-classical-arcade` | Klassische Arkaden-Säule | `corner_pier` | 0,8 × 3,0 × 0,80 | `bottom_center` | `plaster_stone` | 2200 / 550 | standard | – |
| 12 | `euro-buttress-gothic-pier` | Gotischer Strebepfeiler | `corner_pier` | 1,2 × 6,0 × 1,80 | `front_flush` | `plaster_stone` | 2800 / 700 | standard | – |
| 13 | `euro-floor-timber-2x2` | Holzdielen-Bodenplatte (2×2 m) | `floor_stair` | 2,0 × 0,25 × 2,0 | `bottom_center` | `timber_wood` | 600 / 160 | standard | **ja** |
| 14 | `euro-floor-stone-2x2` | Steinplatten-Boden (2×2 m) | `floor_stair` | 2,0 × 0,25 × 2,0 | `bottom_center` | `plaster_stone` | 600 / 160 | standard | **ja** |
| 15 | `euro-stair-straight-3m` | Holztreppe (3,0 m Geschosshöhe) | `floor_stair` | 2,0 × 3,0 × 4,0 | `bottom_center` | `timber_wood` | 2600 / 650 | standard | – |
| 16 | `euro-plinth-basement-2m` | Naturstein-Kellersockel (2,0 m) | `floor_stair` | 2,0 × 1,5 × 0,35 | `front_flush` | `plaster_stone` | 1600 / 400 | standard | – |
| 17 | `euro-roof-gable-slope-2m` | Satteldach-Element (Schiefer, 2 m) | `roof_gable` | 2,0 × 2,2 × 2,0 | `bottom_center` | `roof_slate` | 1500 / 380 | standard | – |
| 18 | `euro-roof-hip-corner-2m` | Walmdach-Ecke (Schiefer, 2 m) | `roof_gable` | 2,0 × 2,2 × 2,0 | `bottom_center` | `roof_slate` | 1800 / 450 | standard | – |
| 19 | `euro-roof-mansard-dormer-2m` | Mansarddach mit Gaube (2 m) | `roof_gable` | 2,0 × 2,8 × 2,0 | `front_flush` | `roof_slate` | 2600 / 650 | standard | – |
| 20 | `euro-gable-stepped-brick-4m` | Treppengiebel (Backstein, 4 m) | `roof_gable` | 4,0 × 4,5 × 0,45 | `front_flush` | `brick_masonry` | 3600 / 900 | **hero** | – |
| 21 | `euro-roof-terrace-parapet-2m` | Flachdach-Balustrade (2 m) | `roof_gable` | 2,0 × 1,1 × 0,35 | `front_flush` | `plaster_stone` | 1600 / 400 | standard | – |
| 22 | `euro-landmark-dome-drum-8m` | Kathedral-Kuppel mit Tambour (8 m) | `landmark` | 8,0 × 10,0 × 8,0 | `bottom_center` | `civic_mixed` | 7500 / 1800 | **hero** | – |
| 23 | `euro-landmark-spire-gothic-4m` | Gotischer Turmhelm / Spitze (4 m) | `landmark` | 4,0 × 12,0 × 4,0 | `bottom_center` | `plaster_stone` | 6800 / 1600 | **hero** | – |
| 24 | `euro-landmark-triumph-arch-6m` | Triumphbogen-Torbogen (6 m) | `landmark` | 6,0 × 9,0 × 4,0 | `bottom_center` | `plaster_stone` | 6200 / 1500 | **hero** | – |
| 25 | `euro-landmark-clock-gable-4m` | Rathaus-Uhrgiebel (4 m) | `landmark` | 4,0 × 6,0 × 1,5 | `front_flush` | `civic_mixed` | 5000 / 1200 | **hero** | – |
| 26 | `euro-infra-bridge-arch-6m` | Steinbrücken-Bogenfeld (6 m) | `infra` | 6,0 × 4,5 × 8,0 | `bottom_center` | `plaster_stone` | 3600 / 900 | standard | – |
| 27 | `euro-infra-quay-wall-4m` | Kaimauer-Werksteinsegment (4 m) | `infra` | 4,0 × 4,5 × 2,0 | `front_flush` | `plaster_stone` | 2200 / 550 | standard | – |
| 28 | `euro-infra-harbor-crane-top-6m` | Hafenkran-Holzaufsatz (6 m) | `infra` | 6,0 × 9,0 × 6,0 | `bottom_center` | `civic_mixed` | 5800 / 1400 | **hero** | – |

`uniformScale: true` gilt für die 7 hero-/axialen Stücke: `euro-column-classical-arcade`, `euro-buttress-gothic-pier`, `euro-landmark-dome-drum-8m`, `euro-landmark-spire-gothic-4m`, `euro-landmark-triumph-arch-6m`, `euro-landmark-clock-gable-4m`, `euro-infra-harbor-crane-top-6m`.

## 2. 1:1-Nachbau-Matrix der 17 Euro/Dornell-Gebäude (`TERRA_CONA_ASSET_CATALOG`)

| # | Reference Asset ID | Maße W×D×H (m) | Archetyp / Dach | BBB-Raster (Zellen) | Geschosse / Keller | Innenraum-Konzept |
|---|---|---|---|---|---|---|
| 1 | `euro-karree-straight-v1` | 13 × 10 × 11,2 | `townhouse` / `gable` | 7 × 5 | 3 / ja | EG Ladenzeile + 2 Wohnetagen + Keller |
| 2 | `euro-karree-straight-v2` | 13 × 11 × 11,8 | `manor` / `hip` | 7 × 6 | 3 / ja | EG Kontor + 2 Balkonetagen + Keller |
| 3 | `euro-karree-corner-90` | 14 × 14 × 12,8 | `townhouse` / `hip` | 7 × 7 | 4 / ja | EG Eckladen + 3 Wohnetagen + Keller |
| 4 | `euro-karree-corner-chamfer` | 15 × 15 × 13,2 | `townhouse` / `hip` | 8 × 8 | 4 / ja | Innenhof-Eckblock mit 45°-Fase, EG + 3 OG |
| 5 | `euro-karree-haussmann-v1` | 14 × 11 × 13,0 | `townhouse` / `hip` | 7 × 6 | 4 / ja | EG Arkaden + 2 Balkonetagen + Mansard-DG |
| 6 | `euro-canal-brick-v1` | 9 × 14 × 12,5 | `canal_house` / `gable` | 5 × 7 | 4 / ja | Schmales Grachtenhaus: EG + 2 OG + Giebelboden |
| 7 | `euro-canal-brick-v2` | 10 × 15 × 13,5 | `warehouse` / `gable` | 5 × 8 | 4 / ja | Offene Lagerböden mit Aufzugsgiebel + Keller |
| 8 | `euro-cathedral-dome-v1` | 26 × 36 × 26,0 | `temple_cathedral` / `dome` | 13 × 18 | 3 / ja | Säulenhalle, Hauptschiff, Empore, Krypta & Kuppel |
| 9 | `euro-cathedral-gothic-v1` | 28 × 44 × 32,0 | `temple_cathedral` / `spire` | 14 × 22 | 3 / ja | Dreischiffiges Langhaus, Triforium, Doppeltürme & Krypta |
| 10 | `euro-rathaus-bavaria-v1` | 24 × 18 × 19,5 | `palace_civic` / `gable` | 12 × 9 | 4 / ja | Arkadenhalle, Ratssaal, Kanzleien, Uhrgiebel & Ratskeller |
| 11 | `euro-triumph-gate-v1` | 20 × 9 × 16,5 | `fortress_gate` / `flat_terrace` | 10 × 5 | 3 / nein | Begehbare Durchfahrt, Wachstuben & Aussichtsplattform |
| 12 | `p7-lm-dornell-gate` | 24 × 10 × 18,0 | `fortress_gate` / `flat_terrace` | 12 × 5 | 4 / nein | Haupttor-Durchfahrt, Flankentürme, Wehrgang & Torhalle |
| 13 | `p7-lm-marble-duomo` | 26 × 40 × 29,0 | `temple_cathedral` / `spire` | 13 × 20 | 3 / ja | Marmor-Hauptschiff, Seitenkapellen, Empore & Krypta |
| 14 | `p7-lm-elven-spire` | 16 × 16 × 30,0 | `tower` / `spire` | 8 × 8 | 5 / ja | Vertikale Turmebenen: Halle, Bibliothek, Observatorium & Spitze |
| 15 | `p7-lm-portabell-harbor-crane` | 12 × 12 × 19,5 | `academy_guild` / `hip` | 6 × 6 | 3 / ja | Backstein-Kaisockel, Windenraum & drehbarer Holzkranaufsatz |
| 16 | `infra-city-bridge-arch` | 28 × 8 × 6,5 | `harbor_infra` / `open_infra` | 14 × 4 | 1 / nein | Offene, begehbare Brückendeck-Ebene (3–4 Bogenfelder) |
| 17 | `infra-quay-wall-stone` | 20 × 6 × 4,5 | `harbor_infra` / `open_infra` | 10 × 3 | 1 / nein | Begehbare Uferkante mit Poller-Kaimauer |

Die vollständigen `requiredPieceIds`-Zuordnungen stehen typisiert und testgesichert in [`euro-dornell-buildings.ts`](../../src/domains/bbb/euro-dornell-buildings.ts).

## 3. Exakte Meshy-Credit-Schätzung (Live-Preisliste `get_balance` vom 2026-12-31)

- **Aktuelles Guthaben:** `5.292 Credits` (Plan: `pro`)
- **Live-Einzelpreise (`get_balance`):**
  - `meshy-t2.5` Geometrie: `5 Cr` · `meshy-t3` Geometrie: `10 Cr` · `meshy-7.5` Geometrie: `20 Cr`
  - Textur `2K` (`texture_model` / `text_to_3d_refine`): `10 Cr`
  - `text_to_image`: `9 Cr` · `image_to_3d` (inkl. 2K-Textur): `30 Cr` · `remesh_model`: `5 Cr`

| Option | Strategie | Alle 28 Bausteine (Basis) | +20 % Retry-Puffer | Restguthaben nach Puffer | Ohne 3 prozedurale Platten (25 Stk., Basis / +20 %) |
|---|---|---:|---:|---:|---:|
| **A** | `budget_t25` — 28× `meshy-t2.5` + `meshy-n1` 2K (je `15 Cr`) | **420 Cr** | **504 Cr** | 4.788 Cr | 375 Cr / 450 Cr (−45 Cr) |
| **B (empfohlen)** | `hybrid_t3_75` — 21× `meshy-t3`+2K (`20 Cr`) + 7× `meshy-7.5`+2K (`30 Cr`) | **630 Cr** | **756 Cr** | 4.536 Cr | 570 Cr / 684 Cr (−60 Cr) |
| **C** | `full_75` — 28× `meshy-7.5` Preview+Refine (`30 Cr`) | **840 Cr** | **1.008 Cr** | 4.284 Cr | 750 Cr / 900 Cr (−90 Cr) |
| **D** | `hybrid_image_first_hero` — 21× `meshy-t3`+2K (`20 Cr`) + 7× `text_to_image`+`image_to_3d` (`39 Cr`) | **693 Cr** | **832 Cr** | 4.460 Cr | 633 Cr / 760 Cr (−60 Cr) |

## 4. Freigabe-Gate für Stufe B (STOPP vor bezahlten Calls)

Es wurden **0 bezahlte Meshy-Aufrufe** ausgeführt. Vor dem Start von Stufe B benötigt der Agent Bens ausdrückliche Entscheidung:
1. **Preis-/Qualitäts-Option:** `A` (420 Cr), **`B` (630 Cr, empfohlen)**, `C` (840 Cr) oder `D` (693 Cr, Image-First für die 7 Hero-Teile).
2. **Einsparung einfacher Platten:** Sollen die 3 einfachen Innen-/Bodenplatten (`euro-wall-interior-partition`, `euro-floor-timber-2x2`, `euro-floor-stone-2x2`) über handmodellierte CC0-3D-Artist-Packs statt Meshy bezogen werden (−45 bis −90 Credits Basis)? *(Hinweis: Prozedurale Blender-Python-Geometrie ist gemäß `AGENTS.md` ausgeschlossen.)*

## 5. Wave 1 Euro-Pilot Ingest (`euro-dornell-pilot-v1`, 0 neue Meshy-Calls)

Alle **8 fertigen Meshy-7.5 Euro-Pilot-Bauteile** wurden über [`scripts/blender/fit_modular_kit_piece.py`](../../scripts/blender/fit_modular_kit_piece.py) normiert (`maxErr = 0.0000 mm`, matte PBR-Kalibrierung, Dual-LOD) und mit [`scripts/blender/compact-bbb-glbs.mjs`](../../scripts/blender/compact-bbb-glbs.mjs) Meshopt-komprimiert (`public/assets/bbb/euro-pilot/`, `16` GLBs, `7,46 MiB`, `gltf-validator` `0` Fehler, Lizenzstatus `cleared` / `Meshy-Generated-Commercial`). Details stehen in [`public/assets/bbb/euro-pilot/PROVENANCE.md`](../../public/assets/bbb/euro-pilot/PROVENANCE.md) und den beiden Pilot-Blueprints in [`src/domains/bbb/euro-pilot-blueprints.ts`](../../src/domains/bbb/euro-pilot-blueprints.ts).
