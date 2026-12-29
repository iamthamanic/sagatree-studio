# Composition Gate — atlas-spline-roads-s1

- HEAD_SHA: daa9c3e0c5bffb167483acc994bc70004c4208c1
- BASE_SHA: a199c8b1f8e885abd5ccf6da444a3faccbc465b2
- Date: 2026-12-29
- HOP_DIGEST: 4d703b5832d727eebb5df9e130f04ad595bbfee3968b64dfb1d984308297b757
- Acceptance tier: product-e2e
- Deferred integration: none
- Verdict: CLEAR

## Event
Implements GitHub Issues `#1500` and `#1485` (Slice 1 of 2): editable spline roads (straight/curve, 90-degree ortho snap + guides, endpoint/T-junction auto-connect with acute `< 30°` fillet), 3 presets (`alley` 3m / `street` 8m / `avenue` 14m), 4 verges (`none`/`cobble`/`green`/`alley_trees`), live ghost preview (length, bridges, cost hint), demolish-with-restore/smoothing, strict `#1516` water-bridge detection (incl. gentle riverbank abutment search), Solavis-Only 3D rendering (`world-road-spline-preview.ts`), scene-level `committedSplineRoadsHost`, and FE+Host Zero-Spoiler projection parity.

## Hop chain
`AtlasThreeRoadToolPanel` / `useAtlasThreeRoadSpline` → `buildAtlasRoadPreview` / `commitAtlasSplineRoad` / `demolishAtlasSplineRoadWithSmoothing` (`src/domains/world/atlas/atlas-road-splines.ts`) → `UnifiedCanvasDoc.strokes[].roadMeta` → `src/domains/world/atlas/party-map-projection.ts` & `server/src/modules/world/internal/party-map-projection.ts` (identical allowlist `PARTY_ROAD_META_KEYS` strips `terrainBackup` and omits `secret: true` roads) → `AtlasThreeRuntime.sampleTerrainElevation` + `syncRuntimeCommittedSplineRoads` (FNV-1a coordinate & bridge-span cache key) → thin adapter `atlas-three-road-spline-preview.ts` → public Solavis barrel (`SolavisRoadSplinePreview`, `buildSolavisCommittedSplineRoadsGroup`, `buildSolavisWorldRoadsGroup`, `disposeSolavisCommittedSplineRoadsGroup`).

## Simulations
| Case | Intended | Composed | Result |
|------|----------|----------|--------|
| N-actors | GM draws/edits/demolishes road; player view sees public road geometry without `secret` roads or `terrainBackup`. | Both FE & Host `party-map-projection.ts` strip `terrainBackup` via `PARTY_ROAD_META_KEYS` and drop `secret: true` strokes; `partyPayloadLeaksSecrets` detects unredacted `terrainBackup` and passes redacted payloads. | pass |
| Invalid/missing | Non-string `kind`, out-of-range coords, dry/flat water levels, and acute `< 30°` joins do not emit corrupt geometry or phantom bridges; gentle riverbanks still bridge when dry abutments exist. | `parseAtlasRoadSplineMeta` rejects non-strings/out-of-bounds; `detectAtlasRoadWaterBridges` searches outward past shoreline transition samples to verify dry abutments `> waterLevel + 0.10` and wet midpoint `< waterLevel - 0.02`. | pass |
| Two consumers / crash | Moving a control point without changing array length updates committed 3D deck/verge/trees/bridges; double-click/Enter never double-commits; Terra Cona non-`deltaMode` heightfields align identically with rendered terrain; unmount disposes all Solavis buffers. | FNV-1a hash covers all points/controlPoints/bridgeSpans; synchronous `draftRef.current = []` prevents double-commit; `runtime.sampleTerrainElevation` queries `worldTerrain.sampleElevation`; `disposeSolavisCommittedSplineRoadsGroup` cleans up GPU resources with zero double-dispose. | pass |

## Flags
| Tag | Severity | Hops | Why local review missed it | Fix |
|-----|----------|------|----------------------------|-----|
| `Codex P1 5089404579` | high | `atlas-three-road-spline-preview` → `solavis-engine` | Initial plan excluded `solavis-engine/**`; AGENTS.md Solavis-Only Rule requires reusable 3D rendering inside Solavis. | done: moved to `src/infrastructure/solavis-engine/world-road-spline-preview.ts`; Atlas module is thin adapter. |
| `Codex P2 5089404585` | medium | `syncRuntimeCommittedSplineRoads` → Solavis rebuild | Signature checked array lengths, not coordinates. | done: added FNV-1a coordinate + bridge-span hash. |
| `Codex P2 5089404595` | medium | `detectAtlasRoadWaterBridges` → bridge spans | Only checked immediate adjacent sample before/after wet run. | done: searches outward up to 40 samples for dry abutments `> waterLevel + 0.10`. |
| `Visual QA elevation` | high | `useAtlasThreeRoadSpline` → `worldTerrain` | Provisioned Terra Cona heightfield lacks `deltaMode`, causing buried road ribbon on land. | done: added `AtlasThreeRuntime.sampleTerrainElevation` + scene-level `committedSplineRoadsHost` + stone deck ribbon. |

## Skip reason
n/a

## Notes
- `node scripts/atlas-spline-roads-snap-preview.self-test.mjs`: PASS (incl. gentle riverbank regression & redacted no-leak assertions)
- `node scripts/browser-e2e-with-host.mjs e2e/atlas-spline-roads.spec.ts`: PASS (Desktop preview + committed + Mobile 390×844 screenshots inspected via `read_file`, 0 post-login errors)
- `npm run test-gate`: PASS (`uncleared=0`, `critical=0, high=0`, `architecture-boundary-check` PASS, `loc-ratchet` PASS)
- `party-map-projection.ts` (FE & Host) compacted identically to `993 <= 1026` LOC; `atlas-three-runtime.ts` `937 <= 941` LOC; `unified-canvas-doc.ts` `810 <= 831` LOC.
