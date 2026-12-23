# Composition Gate — terra-cona-city-interiors

- Feature slug: `terra-cona-city-interiors`
- HEAD_SHA: 37217b9ccd45951db3d062f4cc65f6492a74e985
- BASE_SHA: 79bba02ceb97cee8a7027b67d9929193d0f4171d
- HOP_DIGEST: 539ad8f86aa8ff2be49dd72e3cbae8b721587a5496792183784f8f9cc2492717
- Date: 2026-12-23
- Verdict: CLEAR
- Acceptance tier: `scripts/terra-cona-city-interiors.self-test.mjs` (5/5 PASS), `scripts/terra-cona-3d-overhaul.self-test.mjs` (PASS), `scripts/atl2-h01-cleanup.self-test.mjs` (PASS), `scripts/atl2-f05-gate-f.self-test.mjs` (PASS), `npm run lint` (PASS), `npm run typecheck` (PASS), `npm run test-gate` (PASS), `e2e/terra-cona-city-interiors.spec.ts` (1/1 PASS, 37.0s), `e2e/atl3-c01-satellite-view.spec.ts` (3/3 PASS, 57.8s)
- Deferred integration: none — makes every building in all 23 Terra Cona capitals clickable via `InstancedMesh` raycasting with Gold hover / Cyan selected rings, deterministically generates on-demand multi-floor interiors + cellar + GM-secret dungeon with zero pre-seeding, lazily persists to SQLite on first GM edit via `useWorldAtlasEditor.upsertBuildingInteriorMap` (idempotent CAS), enforces strict FE/Host player redaction, restores exact camera `(x, z, span, mode)` on return, and satisfies `390×844` phone touch-target and non-overlap checks.

## Event

A GM clicks a 3D Meshopt building in Dornell (or any of the 23 Terra Cona capitals), inspects the building card, enters the virtual on-demand multi-floor interior + cellar + secret dungeon, makes an edit (triggering lazy SQLite persistence), verifies player redaction and reload persistence, and returns to the exact city camera position.

## Hop chain

1. **Producer (3D Picking):** `AtlasThreeTerraConaLayer` registers strictly building `InstancedMesh` objects (`Array.isArray(obj.userData.terraConaInstances)` — excluding tree trunks/crowns), updates world matrices before raycast (`updateMatrixWorld(true)`), derives ring radii from `LoadedAsset.maxHorizRadius`, tracks `hoveredCapital`/`selectedCapital` for safe cleanup on `disposeCity`/`clearCities`, and renders lazy Gold/Cyan highlight rings with clean disposal.
2. **Domain (Deterministic Generator):** `src/domains/world/auenwelt/terra-cona-building-interior.ts` deterministically synthesizes multi-floor interiors (`-2` secret dungeon, `-1` cellar with secret trapdoor `ug2-stair-base`, `0` EG, `1` OG) matched to capital architecture/biome style packs with strict key validation (`isValidTerraConaBuildingKey`).
3. **Security / Projection:** Both FE (`src/domains/world/atlas/party-map-projection.ts`) and Host (`server/src/modules/world/internal/party-map-projection.ts`) strip level `-2`, `secret: true` entities, and `ug2-stair-base` identically. Unrevealed building maps fail closed on `playerView=true`.
4. **Persistence (Lazy SQLite CAS):** `WorldAtlasStore` rejects invalid building keys (`22023`), player writes (`42501`), and duplicate `expectedRevision: null` creation races (`40001`). Viewing creates zero SQLite rows. First GM edit persists lazily via the single canonical app writer (`useWorldAtlasEditor.upsertBuildingInteriorMap`) with a concurrent-edit CAS flush loop.
5. **Consumer (UI & Camera Restore):** `AtlasThreeWorkstation` renders the building card (`>= 44×44` touch targets, clearing mobile bottom taskbar), handles `forceRestore` camera restoration across child-document edit mode once the city map finishes loading, and gates hover/dblclick to `'hand' | 'select'` tools.

## Simulations

| Case | Intended | Composed | Result |
|---|---|---|---|
| N-actors / AuthZ | Player cannot write building map or read unrevealed/secret `-2` floor | `upsertMap` returns `42501`; `getMap(playerView=true)` fails closed unrevealed and strips `-2`/`ug2-stair-base` when revealed | **PASS** (`terra-cona-city-interiors.self-test` + Real-Host E2E) |
| Invalid/missing key & duplicate CAS | Invalid building key fails; duplicate `expectedRevision: null` creation fails closed | Returns `22023` on invalid key; returns `40001` on duplicate creation | **PASS** (`terra-cona-city-interiors.self-test`) |
| Two consumers / crash recovery | Concurrent GM edits flush via CAS; list reload failure cannot drop persisted map handle; reload shows `Gespeichert` with 0 duplicates | `while` CAS flush loop + isolated `try/catch` around `reloadList()` + `forceRestore` `useEffect` | **PASS** (Real-Host E2E 37.0s) |
| Phone `390×844` AU-* | Touch targets `>= 44×44`, card in viewport & clears taskbar, 0 horizontal overflow | Verified live on `390×844` viewport inside Real-Host E2E | **PASS** (Real-Host E2E 37.0s) |

## Flags

| Tag | Severity | Hops | Status | Notes |
|---|---|---|---|---|
| Single app writer invariant (`atl2-h01`) | High | ui | Fixed | Routed both lazy-save `upsertMap` calls in `WorldAtlasWorkbench.tsx` through `useWorldAtlasEditor.upsertBuildingInteriorMap` |
| `pendingCityRestore` race (`84.72 wu` drift) | High | ui | Fixed | Gated `pendingCityRestore` on `editor.map?.id === pendingCityRestore.mapId` and added dedicated `forceRestore` `useEffect` in `AtlasThreeWorkstation.tsx` |
| `R2-H3` / `R2-M5` / `R2-M11` 3D picking | Medium | infra | Fixed | Capital-tracked ring hiding on city dispose, `updateMatrixWorld(true)` before raycast, `maxHorizRadius`-derived ring scale, building-only `pickableMeshes` filter |
| `atl2-f05` `onDungeonMetaChange` guard check | Low | qa | Fixed | Updated regex in `scripts/atl2-f05-gate-f.self-test.mjs` to accept `virtualBuilding ? undefined : editor.updateDungeonMeta` |
| E2E `DELETE` cleanup route | Low | qa | Fixed | Switched to canonical `/api/v1/worlds/:worldId/atlas/maps/:mapId` asserting `[200, 204]` |
| Stack-migration source contracts | Info | qa | Fixed | Regenerated `infra-world`, re-pinned `mig-002.json` (`5055c054...`), refreshed issue contracts (`stack-migration-prep-check: PASS`) |
