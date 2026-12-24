# Composition Gate — atlas-s6-zero-boxes

- Feature slug: `atlas-s6-zero-boxes`
- HEAD_SHA: 796264a6059f53717b1b7b1b21daf72f86c3b4bd
- BASE_SHA: 1f9c6731c03cf918b1a52aac788c630544489532
- Date: 2026-12-24
- Verdict: CLEAR
- Acceptance tier: `npm run lint` (PASS), `npm run typecheck` (PASS), `npm run test-gate` (PASS), `scripts/terra-cona-s6-zero-boxes.self-test.mjs` (PASS — `realmsChecked: 23`, `desertWindtowerRealms: ["Turia","Damakul"]`, `highlightDisposedAfterDispose: 5`), all 9 additional Terra Cona self-tests (PASS), `e2e/terra-cona-s6-zero-boxes.spec.ts` (PASS, 27.8s), `e2e/terra-cona-metropolises.spec.ts` (PASS, 43.1s), `e2e/terra-cona-world-editor.spec.ts` (PASS, 11.0s), screenshots `s6-01-durgai-zero-boxes.png` and `s6-02-selection-ring-clean.png` visually inspected via `read_file`
- Deferred integration: PR 3 (`feat/atlas-s7-semantic-pois-and-interiors`) fixes island/lake/river/mountain POI topology & semantics, excludes lake sanctuary islands from capital sprawl, enables space-safe building IDs across all 23 capitals, and verifies enterable residential interiors + cellar/dungeon layers.

## Event

A GM zooms into any Terra Cona capital (e.g. `Durgai`, `Dornell`, `Uson`, `Shima Bay`, `Biton Axa`) in `Satellit` mode, views 100%-textured Meshy buildings surrounded by layered multi-lobe 3D trees with contact shadows, and hovers/selects a building to see a clean terrain-conforming Cyan/Gold selection ring without half-circle clipping or water z-fighting.

## Hop chain

1. **Domain Biome/Culture Catalog (`terra-cona-canonical-world.ts`):** Removed cross-culture/role mismatches (`p4-la-colonial-house-ochre`/`desert-windtower-house-v1` from `Porasiam`/`Durgai`, `desert-windtower-house-v1` from `Rossa`/`Adakan`, `p4-la-hillside-house-b` from `Ledir`/`Deburis`, `p7-ork-foundry-forge` from `Warnock`/`Biton Axa` `fabricIds`, `desert-windtower-house-v1` from `Turia`/`Damakul` `landmarkIds`, `p4-la-colonial-house-ochre` from `Beonis`, `p4-la-hillside-house-b` from `Rossa`).
2. **Infrastructure 2-Tier Meshy Rendering (`atlas-three-terra-cona.ts`):** Removed ALL untextured `lod2` box geometry/materials/fields/disposal. Replaced with 2-tier 100%-textured Meshy `game`/`lod1` with radial preset caps (`36/22/12`, `180/110/56`, `140/88/44`, `72/44/20`), `gameItems` backfill, honest `gameItems.length + lod1Items.length` return, `HEAVY_FABRIC_SUBSTITUTE_ASSET = 'p2-jp-machiya-narrow'` guarded by `!item.hasOverride && !item.isCustom` + preload parity in `ensureWorldSite`, and `MAX_CACHED_ASSETS = 28`.
3. **Infrastructure Selection Rings & Trees (`atlas-three-terra-cona.ts`):** Replaced flat ring geometry with a terrain-conforming 48-segment ribbon clamped above `WATER_RING_FLOOR_Y = 0.18` with `cityScale`-scaled `liftY`, `Number.isFinite` and exact seam guards, `polygonOffsetFactor: -4`, and clean disposal. Upgraded trees to layered multi-lobe vertically-shaded crowns (`0.86..1.06`) with brighter botanical tints and slope-tilted contact-shadow discs (`polygonOffsetFactor: -3`).
4. **Tests & CI Sharding (`scripts/terra-cona-s6-zero-boxes.self-test.mjs`, `e2e/terra-cona-s6-zero-boxes.spec.ts`, `scripts/terra-cona-s3-metropolises.self-test.mjs`, `e2e/terra-cona-metropolises.spec.ts`, `scripts/test-gate.mjs`, `scripts/browser-e2e-shard.mjs`):** Added automated S6 regressions & updated metropolises thresholds to honest 100%-textured counts; weighted S6 E2E at `90s`.

## Simulations

| Case | Intended | Composed | Result |
|---|---|---|---|
| Zero untextured `lod2` boxes | 100% textured Meshy `game`/`lod1` only; zero `lod2` references/materials | All `lod2` paths removed; radial caps + `gameItems` backfill | **PASS** (`s6-01`, self-test) |
| Terrain-conforming selection ring | Unbroken ring above terrain & water (`>= 0.18`) without blue half-circle glitch | 48-segment ribbon clamped above water floor, `polygonOffsetFactor: -4`, clean disposal | **PASS** (`s6-02`, `highlightDisposedAfterDispose: 5`) |
| Biome/culture matching | `desert-windtower-house-v1` strictly confined to `desert-gulf`; zero `foundry-forge` in `Biton Axa` fabric | Cleaned `terra-cona-canonical-world.ts` | **PASS** (`desertWindtowerRealms: ["Turia","Damakul"]`) |
| Layered trees & contact shadows | Multi-lobe shaded crowns, slope-tilted shadow discs without road z-fighting | `polygonOffsetFactor: -3`, brighter botanical tints | **PASS** (`s6-01`) |

## Flags

| Tag | Severity | Hops | Status | Notes |
|---|---|---|---|---|
| E2E wrong inspector selector `[data-terra-cona-building-inspector]` | Critical | e2e | Fixed | Switched to `[data-terra-cona-building-card]` and verified `<select>.inputValue()` |
| `HEAVY_FABRIC_SUBSTITUTE_ASSET` on custom buildings & preload gap | High | infra | Fixed | Guarded by `!item.hasOverride && !item.isCustom`, added preload parity in `ensureWorldSite` |
| `Biton Axa` `foundry-forge` in `fabricIds` + `Turia`/`Damakul` windtower in `landmarkIds` | High/Medium | domain | Fixed | Removed `p7-ork-foundry-forge` from `fabricIds` and `desert-windtower-house-v1` from `landmarkIds` |
| `lod2` removal drops outer fabric beyond caps | High/Medium | infra | Accepted | Intentional 100%-textured trade-off; honest `gameItems.length + lod1Items.length` return + radial preset caps |
| Cross-culture secondary mixes in remaining realms (`Al-Dakar`, `Qasab`, `Uson`, `Walhaven`, `Portabell`, `Trapolis`, `Adakan`, `Kuputh`, `Margheritano`) | High | domain | Noted | Follow-up palette curation outside S6's core `Porasiam`/`Rossa`/`Ledir`/`Warnock` fixes (no untextured boxes or desert windtower leaks) |
| Ring seam, water floor, `Number.isFinite`, road z-fighting, stale `lod2` comments | Low/Info | infra | Fixed | Fixed in `796264a60` |
| `POI` cross-culture asset selection (`terra-cona-world-pois.ts`) | Medium | domain | Deferred | Addressed in PR 3 (`feat/atlas-s7-semantic-pois-and-interiors`) |
| Ring geometry churn on unrelated `sync()` pans | Low | infra | Noted | Non-blocking; tiny 48-segment ribbon only when building highlighted |
| Stack-migration contracts | Info | qa | Fixed | Refreshed `infra-world`, `mig-002.json`, and rendered issue contracts |
