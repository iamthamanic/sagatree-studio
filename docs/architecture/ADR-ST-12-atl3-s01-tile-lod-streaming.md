# ADR-ST-12: Continuous World Zoom & Virtual Tile/LOD Streaming on SWS + Three.js (#1301 / #1319)

- **Status:** Accepted (`GO — Option B`)
- **Date:** 2026-12-07
- **Decision / Follow-on Issues:** [#1301](https://github.com/iamthamanic/sagatree/issues/1301) (`ATL3-S01` Tile/LOD streaming feasibility spike) · [#1319](https://github.com/iamthamanic/sagatree/issues/1319) (`ATL4-S02` Continuous world zoom & tile/LOD streaming)
- **Prerequisite ADR:** [ADR-ST-11](./ADR-ST-11-atl3-r01b-three-renderer-go.md) (`#1296`, Three.js migration conditional GO gates passed 2026-11-25; baseline index [atlas-v2-architecture.md](./atlas-v2-architecture.md), custom WebGL [ADR-ST-10](./ADR-ST-10-atl2-r01-custom-webgl-product-sot.md) remains fallback/retirement-gated per R04/R05/`#1300`)
- **Domain Lock:** `ATLAS_S01_STREAMING_DECISION` (`issue: 1301`, `followOnIssue: 1319`, `adr: 'ADR-ST-12'`, `verdict: 'GO'`, `strategy: 'sws-three-virtual-tile-lod-cache'`) in [`src/domains/world/atlas/atlas-tile-streaming.ts`](../../src/domains/world/atlas/atlas-tile-streaming.ts)
- **Design Spike:** [`.qa/design/atl3-s01-tile-lod-streaming-spike.md`](../../.qa/design/atl3-s01-tile-lod-streaming-spike.md)

## Context

`#1296` (`ADR-ST-11`) unlocked the Three.js scene pipeline (`src/infrastructure/world/atlas-three/`) on top of the Shared World-Space (`SWS-01..08`) architecture (`atlas-world-space.ts`, `atlas-geometry-ownership.ts`, `atlas-world-scene-plan.ts`, `atlas-world-terrain-chunks.ts`, `atlas-three-world-terrain.ts`, `atlas-three-multimap.ts`). Meanwhile, discrete map hierarchy navigation (`atlas-hierarchy-nav.ts`, `atlas-hierarchy-lod.ts`, `map-frame.ts`) remains active for breadcrumb/nav-tree jumps and unlocated child maps.

`#1301` (`ATL3-S01`) evaluated whether SagaTree should:
- **Option A (YAGNI):** Keep SWS SSE LOD without an AuthZ-scoped tile LRU cache or per-preset streaming budgets. Rejected because zoom-out/zoom-in revisits rebuild full chunk `BufferGeometry`, `maxActiveMaps` ignores `lite`/`balanced`/`high` hardware limits, and GM vs Party Player cache boundaries have no structural key guard.
- **Option B (`GO`):** Add deterministic virtual tile/LOD streaming, an AuthZ-scoped LRU geometry/group cache, and preset-governed budgets on top of SWS + Three.js while reusing Host SQLite `UnifiedCanvasDoc` (`unified-canvas-doc.ts`, `server/src/modules/world/index.ts`).
- **Option C (`NO-GO`):** Introduce an external planetary raster/3D-Tiles server or Visumaxx CDN stack. Rejected due to self-host constraint violation, local SQLite / live-edit incompatibility, and YAGNI.

## Decision

**Accept Option B (`GO` for `#1301`, implemented via `#1319`):**

1. **Preserve the Three-Way Boundary (No Conflation):**
   - Discrete `WorldNode` / `ensureRoot` / child-map drill (`atlas-hierarchy-nav.ts`, `world-atlas-service.ts`) stays intact for unlocated maps (`canLodEnterChildMap`), hierarchy breadcrumbs, and no-WebGL fallback.
   - Continuous georeferenced 3D zoom & virtual terrain/map LOD operates exclusively on located maps inside Shared World-Space (`SWS-01..08`) backed by `UnifiedCanvasDoc` in Host SQLite.
   - Planetary WGS84/3D-Tiles streaming (Option C) is an explicit non-goal.

2. **Pure Domain Streaming Contracts (`src/domains/world/atlas/atlas-tile-streaming.ts`):**
   - Zero React, zero Three.js, zero DOM, zero Host SDK imports (`#94` architecture boundary).
   - Owns `ATLAS_S01_STREAMING_DECISION`, `buildAtlasStreamingAuthScopeKey`, `ATLAS_STREAMING_PRESET_BUDGETS`, `resolveAtlasStreamingBudget`, `estimateTerrainChunkGpuBytes`, `buildAtlasTerrainTileCacheKey`, `buildAtlasMapGroupCacheKey`, and `evaluateAtlasStreamingBudgetHealth`.

3. **AuthZ-Scoped Infrastructure LRU Cache (`src/infrastructure/world/atlas-three/atlas-three-tile-cache.ts`):**
   - Caches terrain chunk `BufferGeometry` (`AtlasThreeWorldTerrain`) keyed by deterministic AuthZ + revision + stitch signatures; `AtlasThreeMultiMapGraph` uses `buildAtlasMapGroupCacheKey` as its AuthZ-scoped build signature and disposes exited overlay groups immediately.
   - Enforces hard count and byte caps per `AtlasGraphicsPresetId` via LRU eviction, calling `BufferGeometry.dispose()` on evicted or invalidated GPU resources.
   - Integrates with `#1311` dirty-region remesh (`computeDirtyTerrainChunkIds` + `invalidateByWorldBounds`) so terrain sculpt/biome edits immediately invalidate affected active and parked cached tiles.

## AuthZ Cache Isolation Invariants (`buildAtlasStreamingAuthScopeKey`)

Every cached terrain tile key (`buildAtlasTerrainTileCacheKey`) and map group key (`buildAtlasMapGroupCacheKey`) MUST embed the fail-closed scope prefix produced by `buildAtlasStreamingAuthScopeKey(scope)`:

```
w=<encodedWorldId>|r=<gm|player>|s=<encodedSagaPublicId>
```

Binding invariants:
1. **GM vs Party Player isolation:** `isPlayerView: true` (`r=player`, redacted via `party-map-projection.ts`) and `isPlayerView: false` (`r=gm`) MUST NEVER alias the same cache slot, preventing leaked GM-only overlays or terrain secrets after view toggles.
2. **World & Saga isolation:** Distinct `worldId` values (`empty sentinel: 'default'`) and distinct `sagaPublicId` values (`empty sentinel: 'none'`) MUST NEVER alias each other.
3. **Injective Key Encoding:** Tokens are trimmed, injectively percent-encoded (`[^a-zA-Z0-9._-]` → `%XX`), disambiguated from empty sentinels (`~` prefix), and bounded via deterministic hash suffix beyond 96 chars so punctuation, sentinel literals, or long shared prefixes cannot collide with structural `|` or `::` separators.
4. **Stitch & Revision safety:** Terrain tile keys include `terrainSourceKey`, `chunkId`, `chunkResolution`, and `edgeStitchMask` (`s0..s15`), preventing T-junction stitch mismatches or stale `#1311` dirty-remesh geometry from being reused.

## Budget Governance (`ATLAS_STREAMING_PRESET_BUDGETS`)

All streaming and LRU cache ceilings scale monotonically across `AtlasGraphicsPresetId` (`lite` ≤ `balanced` ≤ `high`), enforced via `resolveAtlasStreamingBudget(presetId, totalMapCount)` and audited by `evaluateAtlasStreamingBudgetHealth`:

| Field | `lite` | `balanced` | `high` |
| --- | --- | --- | --- |
| `maxActiveMaps` (≤ 40 maps / > 40 maps) | `5` / `5` | `10` / `7` | `14` / `7` |
| `maxTerrainChunks` | `12` | `22` | `32` |
| `maxTerrainLod` | `4` | `6` | `6` |
| `terrainChunkResolution` | `16` | `32` | `40` |
| `terrainSplitScreenPx` | `260` | `210` | `175` |
| `maxCachedTerrainTiles` | `16` | `40` | `72` |
| `maxCacheBytes` | `12 MiB` (`12,582,912`) | `48 MiB` (`50,331,648`) | `96 MiB` (`100,663,296`) |
| `maxTrianglesBudget` | `120,000` | `350,000` | `650,000` |
| `sseRefinePx` / `sseCoarsenPx` / `sseReplaceParentPx` | `185 / 125 / 260` | `140 / 95 / 220` | `115 / 78 / 195` |

Default fallback when `presetId` is omitted or unrecognized is `balanced` (with `maxActiveMaps` capped at `7` when `totalMapCount > 40`).

## Consequences

1. **Bounded Memory & Smooth Revisits:** Zoom-out/zoom-in revisits reuse warm chunk `BufferGeometry` within strict per-preset byte/count ceilings without triggering `clearRoot()` or mobile OOM.
2. **Self-Host Purity Preserved:** Zero new backend services, zero external tile CDNs, and zero SQLite schema migrations; `UnifiedCanvasDoc` remains the single persisted source of truth.
3. **Honest Unlocated Handling (`IV-*`):** Maps without spatial placement stay out of World-Space and retain discrete nav-tree access.
4. **Verification Gates:** Domain contracts and cache invariants are gated by [`scripts/atlas-tile-streaming.self-test.mjs`](../../scripts/atlas-tile-streaming.self-test.mjs), `npm run test-gate`, and [`e2e/atlas-slice6-world-zoom-streaming.spec.ts`](../../e2e/atlas-slice6-world-zoom-streaming.spec.ts).

## Rollback

1. **Preset Fallback:** Degrade `AtlasGraphicsPresetId` to `lite` (`12 MiB` cache, `12` chunks, `res=16`, `120k` tris).
2. **Cache Flush / Bypass:** Flushing or bypassing `atlas-three-tile-cache.ts` (`dispose()` / `invalidateByTerrainSourceKeyNot('__flush_all__')`, min-clamped fallback ceiling = `1`) reverts chunk lifetime immediately to non-reused SWS chunk disposal with zero data migration impact.
3. **Renderer Fallback:** While custom WebGL retirement gates (`#1270` R05 + `#1300` CLEAR) remain in effect per `ADR-ST-10` / `ADR-ST-11`, `AtlasNative3dEditor` (`src/app/world/atlas/unified/AtlasNative3dEditor.tsx`) can switch back to `AtlasGL` / `AtlasLite3D` (`src/app/world/atlas/unified/prototype3d/atlas-prototype-runtime.mjs`); `AtlasLite3D` stays the permanent no-WebGL fallback.
