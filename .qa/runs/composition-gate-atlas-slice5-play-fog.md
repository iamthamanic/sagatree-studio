# Composition Gate — atlas-slice5-play-fog
- HEAD_SHA: 3c34ba347ec0c8a721862042b9bd9574cf93705a
- BASE_SHA: e32a66dc54a7240f5fb1b1c5bed1b375302d597b
- HOP_DIGEST: e9992c84058728153b50750f41ece40839655314e78321d7d4db626746975315
- Date: 2026-12-07
- Verdict: CLEAR
- Acceptance tier: product-runtime (`npm run test-gate` + Host Browser E2Es: `e2e/atlas-slice5-play-fog.spec.ts` + `e2e/atlas-slice4-prefabs.spec.ts`)
- Deferred integration: None for Slice 5 (#1316); encounter combat turn/HP sync remains encounter-owned via spatial `refId`

## Event
GM authors interactive doors (`doorState`: `closed`/`open`/`locked`), spatial tabletop tokens (`pc`/`npc`/`creature`/`marker` with drag movement, angle, radius, `refId`, and `secret` flag), and authoritative Fog-of-War (`enabled`, `defaultHidden`, `revealedZones`) in `AtlasThreeWorkstation`, persisted via Host `upsertWorldAtlasMap` and server-side redacted for Party view (`party-map-projection.ts` + `WorldAtlasStore.getMap`).

## Hop chain
AtlasThreeWorkstation / UnifiedAtlasEditor → domain (`atlas-play-objects.ts`, `unified-canvas-doc.ts`, `map-edit-ops.ts`, `atlas-building-interior.ts`, `atlas-product-geometry-plan.ts`) → useWorldAtlasEditor / WorldAtlasWorkbench → worldAtlasService (`upsertWorldAtlasMap` / `getWorldAtlasMap`) → Host SQLite (`server/src/modules/world/`) + redaction (`server/src/modules/world/internal/party-map-projection.ts`) → Three.js / Canvas2D (`atlas-three-play-objects.ts`, `atlas-three-scene.ts`, `atlas-three-runtime.ts`, `atlas-three-multimap.ts`, `atlas-2d-object-draw.ts`).

## Simulations
| Case | Intended | Composed | Result |
|------|----------|----------|--------|
| N-actors / Party redaction | Server Host `WorldAtlasStore.getMap(..., playerView=true)` strips secret tokens/floors and all Fog-of-War unrevealed entities (tokens, objects, rooms incl. polygon/negative bounds, walls, doors, strokes) before network response | Symmetric FE + Host `redactUnifiedCanvasForParty` & `partyPayloadLeaksSecrets`, verified against real Host SQLite in `scripts/atlas-play-objects-fog.self-test.mjs` and `scripts/atl2-g01-scopes.self-test.mjs` | pass |
| Invalid/missing / Undo & Floor Cut | Malformed token kinds, negative zones, unanchored doors without wallIds (when fog active), and cross-floor leakage are rejected; Undo/Redo and `lite` preset survival preserve play state | Pure validation in `atlas-play-objects.ts` / `map-edit-ops.ts`, floor-level filtering in `filterDocForActiveFloor` + `AtlasSplit2dCanvas`, verified in `atlas-play-objects-fog.self-test.mjs` and `e2e/atlas-slice5-play-fog.spec.ts` | pass |
| Two consumers / crash (2D + 3D + Multi-Map Reload) | Placing/dragging tokens, toggling door state, painting Fog-of-War reveal zones, Split-2D/3D parity, explicit Save + reload, and `lite -> balanced` roundtrip preserve state and dispose WebGL resources cleanly | Shared `UnifiedCanvasDoc` schema + `AtlasThreeRuntime` / `AtlasThreeMultiMapGraph` fog overlay mount & disposal + `drawAtlasCanvasToken2d` / `drawAtlasCanvasFog2d`, proved in `e2e/atlas-slice5-play-fog.spec.ts` (43.2s) | pass |

## Flags
| Tag | Severity | Hops | Why | Fix |
|-----|----------|------|-----|-----|
| (none) | | | | |
