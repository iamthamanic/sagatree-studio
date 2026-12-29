# Composition Gate — atlas-zone-planner-s2

- HEAD_SHA: 448dd5d9656e03879e9847be0dd754ebb6c4d3f0
- BASE_SHA: 6559086fb863faca7b01493a2f44609913815f6c
- Date: 2026-12-30
- HOP_DIGEST: d6bdf88d19c3cf8edd797d2cee839d9cfe014804950c3bb81eb3adc3eebca63f
- Acceptance tier: product-e2e
- Deferred integration: none
- Verdict: CLEAR

## Event
Implements GitHub Issues `#1500` and `#1485` (Slice 2 of 2): road-snapped (`road_strip`) and `polygon` district zoning with live 3D ghost preview, all 12 `TerraConaStylePackId` packs strictly on real textured Meshy GLBs (zero procedural Python boxes), fail-closed 100% GM manual-edit/locked protection on restyle & delete, bounded non-uniform building stretch (`scaleX`/`scaleZ` `[0.55..2.2]`) with horizontal plinth scaling and 9-point + OBB-road distance clip guard, 6 dry/verge street props (`lantern`, `fountain`, `bench`, `market_stall`, `roadside_tree`, `hedge`), Solavis-Only 3D rendering (`world-zone-prop-preview.ts`), and FE/Host Zero-Spoiler parity.

## Hop chain
`AtlasThreeZonePlannerPanel` / `AtlasThreeStreetPropsPanel` / `useAtlasThreeZoneAndProps` + `TerraConaBuildingAppearanceSection` → `planZoneLotsAlongRoads` / `commitDistrictZone` / `restyleDistrictZone` / `deleteDistrictZone` (`atlas-zone-planner.ts`), `planStreetPropPlacement` / `planStreetPropLineAlongRoad` / `commitStreetProps` (`atlas-street-props.ts`), `validateBuildingStretchPlacement` / `computeBuildingPlinthFootprint` (`terra-cona-building-edits.ts`) → `UnifiedCanvasDoc` (`districtZones`, `objects[].streetPropKind`, `terraConaEdits.{overrides,customBuildings}.{scaleX,scaleZ}`) → `src/domains/world/atlas/party-map-projection.ts` & `server/src/modules/world/internal/party-map-projection.ts` (byte-identical allowlist, strips `secret` / secret-floor / fogged `districtZones` AND their `hiddenZoneBuildingIds`, preserves public buildings with `interiorSecretForPlayers: true` while stripping 6 `interior*` fields) → `AtlasThreeRuntime.sampleTerrainElevation` + `committedStreetPropsHost` (`isPlayerView` filtered, full FNV-1a `sig`) → thin adapter `atlas-three-zone-prop-preview.ts` → public Solavis barrel (`SolavisZonePropPreview`, `buildSolavisCommittedStreetPropsGroup`, `disposeSolavisCommittedStreetPropsGroup`).

## Simulations
| Case | Intended | Composed | Result |
|------|----------|----------|--------|
| N-actors | GM draws road + zone + restyles + stretches + places props; player view omits secret/secret-floor/fogged zones, their generated buildings, `protectedBaselines`, and `secret` street props while keeping public `scaleX`/`scaleZ` and public buildings (minus 6 `interior*` fields). | Both FE & Host `party-map-projection.ts` compute `hiddenZoneBuildingIds` from hidden zones and filter `customBuildings` + `districtZones`; `terra-cona-world-editor.self-test.mjs` and `atlas-zone-planner-styles-stretch-props.self-test.mjs` pass. | pass |
| Invalid/missing | Unedited zone restyled immediately after save/roundtrip must have `0` falsely protected buildings; missing `protectedBaselines` fail closed; OOB/water/road/NaN/mid-edge road straddling fail closed. | `commitDistrictZone` normalizes via `parseTerraConaCustomBuilding` before hashing 18-field 64-bit FNV-1a signature; `getProtectedBuildingIds` iterates `zone.buildingIds`; `validateBuildingStretchPlacement` checks 9 points + local-space OBB road distance. | pass |
| Two consumers / crash | Zone/prop tool switching never leaks stale feedback; unmount clears preview via live `runtimeRef.current`; `SolavisZonePropPreview.dispose()` hides & blocks further updates; hedges share `crownMat` so wind-sway/SSS shaders survive. | Separate `zoneFeedback`/`propFeedback` cleared on tool/permission change; `disposed` guard in `SolavisZonePropPreview`; `ownsMat: trees.length === 0` on hedges; recursive `disposeSolavisCommittedStreetPropsGroup`. | pass |

## Flags
| Tag | Severity | Hops | Why local review missed it | Fix |
|-----|----------|------|----------------------------|-----|
| `Visual QA rotationRad` | high | `atlas-zone-planner` → `terra-cona-building-edits` | `side === -1` emitted `rot + Math.PI > π`, wrapped by `parseTerraConaCustomBuilding` after baseline hash (`9/16` false protected). | done: `wrapAngleRad` + `parseTerraConaCustomBuilding` before baseline hash (`Umgestylt: 8 (geschützt: 0)` in E2E). |
| `Review 0459da18 #1` | high | `party-map-projection` | Stripped secret zone entry without stripping its `buildingIds` from `customBuildings`. | done: `partitionDistrictZonesForParty` returns `hiddenBuildingIds` passed to `sanitizeTerraConaEditsForParty`. |
| `Review 0459da18 #2/#3` | high | `atlas-zone-planner` | Signature omitted 6 editable fields; `getProtectedBuildingIds` iterated baselines instead of `buildingIds`. | done: 18-field JSON-serialized FNV-1a pair + fail-closed iteration over `zone.buildingIds`. |
| `Review 0459da18 #4/#5` | high | `atlas-zone-planner` / `atlas-street-props` | `Math.atan2(tx, tz)` rotated parcels/benches 90°; re-commit left duplicate IDs. | done: `Math.atan2(-tz, tx)` + prior unedited delete + bounded hash-salted IDs. |
| `Review ce7a3ac8 #1/#2/#3` | high | `atlasThreeTerraConaEdits` / `city-blueprint-layer` / `runtime-scene-sync` | Single-axis clip-guard bypass; `toPickHit` dropped `scaleX`/`scaleZ`; secret props rendered in Player View. | done: fixed `isExpanding` + `stretchBlockedReason` inline alert; propagated `scaleX`/`scaleZ` + `radiusWu`; filtered `isPlayerView` secret props. |
| `Codex PRRT_kwDOStABwc7KO42x` | medium | `atlas-product-geometry-plan` → `atlas-three-scene` | Legacy 3D stamp path still emitted fallback primitives for `streetPropKind` objects. | done (`448dd5d96`): skip `obj.streetPropKind` in `buildAtlasProductGeometryPlan` (2D keeps `doc.objects`). |
| `Codex PRRT_kwDOStABwc7KO423` | medium | `useAtlasThreeZoneAndProps` → `atlas-zone-planner` | Settlement zone commits persisted canvas coords directly instead of canonical world coords/scale. | done (`448dd5d96`): added `getSettlementTransform`/`getTerraConaSettlementTransform` + `canvasToWorld`/`worldToCanvas`/`lotScaleDivisor`. |
| `Codex PRRT_kwDOStABwc7KO428` | medium | `useAtlasThreeZoneAndProps` → `atlas-three-runtime` | Absent terrain returned dummy `0` vs default `waterLevel = 0`, rejecting flat maps as water. | done (`448dd5d96`): added `getTerrainWaterLevel(): number | null`; absent terrain omits `sampleY`/`waterLevel`. |
| `Codex PRRT_kwDOStABwc7KO43C` | medium | `atlas-zone-planner` → `terra-cona-building-edits` | Zone commit did not enforce `TERRA_CONA_EDITS_MAX_CUSTOM_BUILDINGS` (500). | done (`448dd5d96`): cap generation at `remainingCapacity`; return `baseDoc` when `newBuildings.length === 0`. |

## Skip reason
n/a

## Notes
- `node scripts/atlas-zone-planner-styles-stretch-props.self-test.mjs`: PASS
- `node scripts/terra-cona-world-editor.self-test.mjs`: PASS (6/6)
- `node scripts/browser-e2e-with-host.mjs e2e/atlas-zone-planner.spec.ts`: PASS (1.0m, 0 console/page/5xx errors; close-up ~104 WE + mobile 390×844 screenshots inspected via `read_file`)
- `npm run test-gate`: PASS (`uncleared=0`, `critical=0, high=0`, `architecture-boundary-check` PASS, `loc-ratchet pinned=58`, `i18n-parity-and-audit-check` 4414 DE/EN keys)
- `unified-canvas-doc.ts` pruned to `795 <= 800` LOC (removed from `.qa/loc-ratchet.json`); `party-map-projection.ts` `1025 <= 1026` LOC; `atlas-three-city-blueprint-meshy.ts` `793 < 800` LOC; `atlas-three-runtime.ts` `940 <= 941` LOC; `AtlasThreeWorkstation.tsx` `963 <= 985` LOC.
