# Design Spike — ATL3-S01 Continuous World Zoom & Virtual Tile/LOD Streaming (#1301 / #1319)

- **Slug:** `atl3-s01-tile-lod-streaming-spike`
- **Issues:** [#1301](https://github.com/iamthamanic/sagatree/issues/1301) (`ATL3-S01` feasibility spike) · [#1319](https://github.com/iamthamanic/sagatree/issues/1319) (`ATL4-S02` continuous world zoom & tile/LOD streaming implementation)
- **Canonical ADR:** [`docs/architecture/ADR-ST-12-atl3-s01-tile-lod-streaming.md`](../../docs/architecture/ADR-ST-12-atl3-s01-tile-lod-streaming.md)
- **Prerequisite renderer decision:** [`docs/architecture/ADR-ST-11-atl3-r01b-three-renderer-go.md`](../../docs/architecture/ADR-ST-11-atl3-r01b-three-renderer-go.md) (`#1296`, GO conditional gates passed 2026-11-25; baseline index [`docs/architecture/atlas-v2-architecture.md`](../../docs/architecture/atlas-v2-architecture.md))
- **Experience & adaptive contracts:** [`docs/concepts/imagination-first-visualization-contract.md`](../../docs/concepts/imagination-first-visualization-contract.md) (`IV-*`), [`docs/concepts/adaptive-ui-experience-contract.md`](../../docs/concepts/adaptive-ui-experience-contract.md) (`AU-*`)
- **Decision:** **GO — Option B** (`ATLAS_S01_STREAMING_DECISION` in [`src/domains/world/atlas/atlas-tile-streaming.ts`](../../src/domains/world/atlas/atlas-tile-streaming.ts))

---

## 1. Ist vs Ziel Analysis (No Conflation)

A core risk in `#1301` is conflating three fundamentally different spatial mechanisms. They MUST stay cleanly separated in domain contracts, host persistence, and UI expectations:

| Dimension | (a) Discrete Hierarchical Map Drill (Ist — ATL2 Baseline) | (b) Continuous Georeferenced 3D Zoom & Virtual Terrain/Map LOD (Ist SWS-01..08 → Ziel `#1301`/`#1319`) | (c) Arbitrary Planetary 3D-Tiles Globe Streaming (Explicit Non-Goal) |
| --- | --- | --- | --- |
| **Spatial model** | Six discrete hierarchy bands (`world` → `continent` → `country` → `place` → `building` → `room`) keyed by `parent_map_id` and `WorldNode` links (`atlas-hierarchy-nav.ts`, `atlas-hierarchy-lod.ts`, `map-frame.ts`) | Single unified planar/heightfield World-Space (`SWS-01` `atlas-world-space.ts`) + single-source geometry ownership (`SWS-02` `atlas-geometry-ownership.ts`) over authored `UnifiedCanvasDoc` maps (`unified-canvas-doc.ts`) | WGS84/ellipsoidal planetary globe, arbitrary satellite/elevation slippy tiles or 3D Tiles (`tileset.json`), external spatial tile servers |
| **Navigation & loading** | Explicit drill/breadcrumb click or threshold swap (`worldAtlasService.ensureRoot` in `src/infrastructure/world/world-atlas-service.ts`, hydrated child map list in `src/app/world/atlas/WorldAtlasWorkbench.tsx`, session snapshots per map) | Continuous wheel/pinch/pan zoom (`SWS-05` `atlas-world-camera.ts`, `SWS-06` `atlas-unified-input.ts`) with SSE + hysteresis (`SWS-03` `atlas-world-scene-plan.ts`, `SWS-07` in `.qa/design/sws-epic-issue-plan.md`), continuous crossfade (`SWS-04` `AtlasThreeMultiMapGraph` in `atlas-three-multimap.ts`), shared quadtree terrain chunks (`AtlasThreeWorldTerrain` in `atlas-three-world-terrain.ts`), batched 3D edit history (`SWS-08` in `AtlasThreeWorkstation.tsx`) | Multi-gigabyte out-of-core network pyramid streaming from third-party CDN / GIS tile pyramids |
| **Geometry & ground** | One active map at a time (`UnifiedCanvasDoc` stored in Host SQLite `world_atlas_maps.generator_meta.unifiedCanvas`) | ONE shared chunked world heightfield (`atlas-world-terrain-chunks.ts`, `atlas-world-terrain-regions.ts`) with keep-coarse L0 base + downward border skirts + Replacement-Refinement cutouts; map groups mount as overlays on that ONE ground | Global geodesic DEM mesh / external photogrammetry meshes |
| **Unlocated maps** | Supported honestly (`HIERARCHY_NAV_UNLOCATED_DE` / `canLodEnterChildMap` in `map-frame.ts`): selectable via breadcrumb/nav tree without fake coordinates | **Explicitly excluded** from World-Space projection until positioned (`WorldAtlasBounds` / `ParentSpatialAnchor` required) — honors `IV-*` ("no invented geography") | N/A (assumes global georeferencing for every asset) |
| **Gap closed by `#1301`/`#1319`** | Remains intact for discrete tree navigation, no-WebGL fallback (`AtlasLite3D`), and unlocated interior/child maps | **Target of `#1301`/`#1319`:** adds **preset-governed streaming budgets**, **AuthZ-scoped LRU tile/group caching**, and **revision/dirty-region cache invalidation** so continuous zoom revisits and multi-preset devices stay bounded and flicker-free | **Rejected (Non-Goal / Option C)** |

### Current SWS Gaps Identified in Ist Code

Inspecting the existing SWS implementation (`atlas-world-scene-plan.ts`, `atlas-world-terrain-chunks.ts`, `atlas-three-world-terrain.ts`, `atlas-three-multimap.ts`, `atlas-three-runtime.ts`) reveals four concrete gaps before `#1319` can be declared production-grade across Desktop, Tablet, and Phone bands:

1. **Full `BufferGeometry` rebuilds on zoom revisits:** When chunks or map groups leave the active frustum/SSE budget during zoom-out/pan and are later re-entered on zoom-in, `AtlasThreeWorldTerrain` and `AtlasThreeMultiMapGraph` dispose and recompute full chunk `BufferGeometry` / group scene plans instead of reusing warm cached entries within an explicit byte/count LRU cap.
2. **Preset-blind budgets:** `atlas-three-runtime.ts` passes `maxActiveMaps` (`7` when `> 40` maps, otherwise `10`) without scaling `maxTerrainChunks`, `maxTerrainLod`, `terrainChunkResolution`, `maxCacheBytes`, `maxTrianglesBudget`, or SSE thresholds across `lite` / `balanced` / `high` (`AtlasGraphicsPresetId` in `atlas-renderer-target.ts`).
3. **Unenforced AuthZ cache boundary:** Party Player view (`party-map-projection.ts` redacts GM secrets) and GM view—and distinct worlds or sagas (`sagaPublicId`)—must never alias cached geometry or terrain tiles in memory if a user toggles view mode or switches worlds/sagas.
4. **Formal health observability:** Runtime callers lack a pure domain health evaluator (`evaluateAtlasStreamingBudgetHealth`) to verify active chunk count, cached tile count, cache bytes, and triangle budget per preset without reading GPU internals.

---

## 2. Three Evaluated Options (Including YAGNI)

### Option A (YAGNI) — Keep SWS SSE LOD As-Is Without AuthZ-Scoped Tile LRU Cache or Preset Streaming Budgets

- **Summary:** Rely solely on existing SWS-03/04 SSE refinement and `AtlasThreeWorldTerrain` immediate mount/dispose cycles (`maxActiveMaps: 10`, fixed `res=32`, no LRU tile cache, no `authScopeKey`).
- **Pros:** Zero new modules; zero cache invalidation surface.
- **Why Rejected:**
  1. Repeated zoom-out ↔ zoom-in across Golden Dornhain/Westmark or multi-region worlds rebuilds full chunk `BufferGeometry` and map overlay groups on every threshold crossing, causing frame spikes on CPU/mobile GPUs.
  2. `maxActiveMaps` and fixed `res=32` (`ATLAS_TERRAIN_CHUNK_DEFAULT_RESOLUTION`) ignore `lite` / `balanced` / `high` hardware tiers, risking mobile/tablet WebGL OOM or frame-time overrun.
  3. Cache isolation between GM and redacted Party Player payloads (`party-map-projection.ts`) has no structural key boundary, relying purely on caller teardown discipline.

### Option B (`GO`) — Deterministic Virtual Tile/LOD Streaming + AuthZ-Scoped LRU Cache + Preset Budgets

- **Summary:** Extend existing `SWS-01..08`, `AtlasThreeWorldTerrain`, and `AtlasThreeMultiMapGraph` with:
  - Pure domain contracts in [`src/domains/world/atlas/atlas-tile-streaming.ts`](../../src/domains/world/atlas/atlas-tile-streaming.ts) (`ATLAS_S01_STREAMING_DECISION`, `buildAtlasStreamingAuthScopeKey`, `ATLAS_STREAMING_PRESET_BUDGETS`, `resolveAtlasStreamingBudget`, `estimateTerrainChunkGpuBytes`, `buildAtlasTerrainTileCacheKey`, `buildAtlasMapGroupCacheKey`, `evaluateAtlasStreamingBudgetHealth`).
  - Infrastructure terrain LRU cache adapter in [`src/infrastructure/world/atlas-three/atlas-three-tile-cache.ts`](../../src/infrastructure/world/atlas-three/atlas-three-tile-cache.ts) wired into `AtlasThreeWorldTerrain` with deterministic `BufferGeometry.dispose()` on eviction/invalidation, paired with AuthZ-scoped `buildAtlasMapGroupCacheKey` signatures on `AtlasThreeMultiMapGraph`.
  - Reuse of Host SQLite `UnifiedCanvasDoc` (`server/src/modules/world/index.ts`, `world-atlas-service.ts`) — **no new DB tables, no tile server, no external CDN**.
  - Unlocated child maps remain honestly excluded from World-Space (`atlas-hierarchy-nav.ts`, `map-frame.ts`) and keep discrete nav-tree access.
- **Pros:**
  - Directly reuses SWS-01..08, `ADR-ST-11` Three.js scene pipeline, and existing revision/dirty-bounds contracts (`#1311` `computeDirtyTerrainChunkIds`).
  - Strictly enforces monotonic `lite` → `balanced` → `high` memory, chunk, resolution, and triangle budgets.
  - Structurally prevents GM/Player/Saga/World cache aliasing via fail-closed `authScopeKey`.
  - Clean rollback to `lite` preset, `AtlasGL`, or `AtlasLite3D` (`atlas-prototype-runtime.mjs`).
- **Verdict:** **GO (Selected for `#1301` and implemented in `#1319`).**

### Option C (`NO-GO`) — External Planetary Raster / 3D-Tiles Server or Visumaxx CDN Stack

- **Summary:** Introduce a dedicated tile baking pipeline, external raster/3D-Tiles HTTP server, or cloud CDN service for pre-baked LOD pyramids.
- **Why Rejected:**
  1. **Self-host violation:** Breaks SagaTree's single-host Node/Hono + local SQLite deployment model (`AGENTS.md`, `server/src/modules/world/index.ts`).
  2. **Offline / local SQLite break:** Live GM heightfield/biome edits (`atlas-biome-brush.ts`, `#1310`/`#1311`) would require asynchronous server-side re-tiling or break offline/local-first authoring.
  3. **High complexity & YAGNI:** SagaTree worlds are authored RPG maps (not WGS84 Earth telemetry), and `AtlasTerrainChunkDescriptor` in `atlas-world-terrain-chunks.ts` already keeps an optional future Visumaxx-compatible descriptor contract without needing external infrastructure today.

---

## 3. Cost / Risk / Performance / Mobile-RAM / AuthZ Matrix

### 3.1 Preset Budget Matrix (`ATLAS_STREAMING_PRESET_BUDGETS`)

| Metric | `lite` (Mobile / Low-End) | `balanced` (Tablet / Default) | `high` (Desktop Hardware WebGL) |
| --- | --- | --- | --- |
| `maxActiveMaps` (≤ 40 maps) | `5` | `10` | `14` |
| `maxActiveMaps` (> 40 maps, `resolveAtlasStreamingBudget`) | `5` | `7` | `7` |
| `maxTerrainChunks` | `12` | `22` | `32` |
| `maxTerrainLod` | `4` | `6` | `6` |
| `terrainChunkResolution` (`res`) | `16` | `32` | `40` |
| Est. bytes / chunk (`estimateTerrainChunkGpuBytes(res)`) | `19,548 B` (~19.1 KiB) | `67,548 B` (~66.0 KiB) | `102,300 B` (~99.9 KiB) |
| Triangles / chunk (grid + 4 skirts) | `640` | `2,304` | `3,520` |
| `maxCachedTerrainTiles` | `16` | `40` | `72` |
| `maxCacheBytes` (LRU cap) | `12 MiB` (`12,582,912 B`) | `48 MiB` (`50,331,648 B`) | `96 MiB` (`100,663,296 B`) |
| `maxTrianglesBudget` | `120,000` | `350,000` | `650,000` |
| `terrainSplitScreenPx` | `260` | `210` | `175` |
| `sseRefinePx` / `sseCoarsenPx` / `sseReplaceParentPx` | `185 / 125 / 260` | `140 / 95 / 220` | `115 / 78 / 195` |

> **Mobile-RAM headroom note:** Even at full `lite` cache saturation (`12 MiB` geometry + vertex/index buffers for ≤ 16 cached terrain tiles + ≤ 5 active map overlay groups), WebGL geometry residency stays well within mobile browser GPU/JS-heap constraints (cf. `ADR-ST-11` baseline JS heap ~26–32 MB on desktop PoC) and leaves headroom for `AtlasLite3D` fallback when WebGL is unavailable or degraded.

### 3.2 Option Comparison & Risk Matrix

| Criterion | Option A (YAGNI) | Option B (GO — Virtual Tile/LOD + AuthZ LRU) | Option C (NO-GO — External 3D-Tiles Server) |
| --- | --- | --- | --- |
| **Implementation cost** | 0 LOC | Low-Moderate (~400–650 LOC across domain + Three cache + tests) | Very High (new tile server, build/bake jobs, CDN/storage sync) |
| **Zoom-revisit CPU/GPU spike** | High (full chunk/group rebuild) | Low (warm LRU hit re-attaches `BufferGeometry` with 0 rebuild) | Low after bake, high network latency & stale edits |
| **Mobile RAM boundedness** | Unbounded across presets | Hard-capped (`12 MiB` / `12` chunks / `120k` tris on `lite`) | Dependent on tile payload size; high JS/texture decode pressure |
| **Dirty-remesh `#1311` coherence** | Rebuilds all dirty chunks on live path | `computeDirtyTerrainChunkIds` + `revisionKey` invalidates affected `terrainSourceKey` / chunk cache entries & disposes old GPU buffers cleanly | Broken or slow (async server re-bake lag) |
| **Tile seams & edge stitching** | Skirts + `stitchChunkGridBoundaryHeights` | `edgeStitchMask` encoded directly into `buildAtlasTerrainTileCacheKey` (`::s${mask}`) so stitch-state changes never serve stale edge heights | Custom border skirts / skirt-mask mismatch risk |
| **Unlocated maps edge case** | Excluded from World-Space | Excluded from World-Space (`canLodEnterChildMap`); discrete nav remains available (`HIERARCHY_NAV_UNLOCATED_DE`) | Incompatible without synthetic coords (violates `IV-*`) |
| **AuthZ isolation (GM vs Player)** | Implicit caller reset only | Fail-closed `authScopeKey` (`w=<world>|r=<gm\|player>|s=<saga>`) inside every terrain & map-group cache key | Requires signed per-role tile URLs + server redaction caches |

### 3.3 Edge Cases Explicitly Handled by Option B

1. **Dirty-Remesh Invalidation (`#1311`):** Sculpting or biome painting (`atlas-biome-brush.ts`) mutates heightfield overlays inside `dirtyWorldBounds`. `AtlasThreeWorldTerrain` computes `computeDirtyTerrainChunkIds(activeDescs, dirtyWorldBounds, 0.5)` and invalidates/evicts matching `terrainSourceKey` / `chunkId` cache entries in `atlas-three-tile-cache.ts`, calling `geometry.dispose()` on replaced buffers so stale terrain never resurfaces on subsequent zoom-out/in.
2. **Tile Seams & Edge Stitch Masks:** Adjacent chunks at differing LOD levels rely on downward skirts (`SKIRT_DROP_INTERNAL` / `SKIRT_DROP_WORLD_EDGE`) plus `computeChunkEdgeStitchFlags` / `stitchChunkGridBoundaryHeights`. Because stitch boundaries depend on neighbor LOD state, `buildAtlasTerrainTileCacheKey` includes `edgeStitchMask` (`s0..s15`), preventing stitched and unstitched geometries from aliasing.
3. **Unlocated Child Maps (`ATL2-E02` / `IV-*`):** Child maps without `WorldAtlasBounds` / `ParentSpatialAnchor` are never assigned synthetic world coordinates and never enter `AtlasThreeMultiMapGraph`; they remain reachable via discrete hierarchy navigation (`atlas-hierarchy-nav.ts`).
4. **GM ↔ Player / Saga / World Switching (`#1229` / `#1316`):** `buildAtlasStreamingAuthScopeKey` normalizes empty/whitespace tokens to deterministic sentinels (`default`, `gm`/`player`, `none`) and sanitizes delimiters so redacted `party-map-projection.ts` player views, distinct sagas (`sagaPublicId`), and distinct worlds never share cached tiles or map groups.

---

## 4. Explicit `#1301` Decision & `#1319` Slice Plan

### `#1301` Decision
- **Verdict:** **GO — Option B** (`ADR-ST-12`), unlocking `#1319` (`ATL4-S02`).

### `#1319` Slice Plan (Slice 6 Deliverables)

| Step | Scope | Target Path(s) | Verification |
| --- | --- | --- | --- |
| **1. Domain Contract** | Streaming decision lock, AuthZ scope keys, monotonic `lite`/`balanced`/`high` budgets, byte estimator, cache key builders, budget health evaluator | [`src/domains/world/atlas/atlas-tile-streaming.ts`](../../src/domains/world/atlas/atlas-tile-streaming.ts) | `scripts/atlas-tile-streaming.self-test.mjs` |
| **2. Three.js LRU Cache Adapter** | AuthZ-scoped LRU cache for terrain chunk geometries (`AtlasThreeWorldTerrain`) + AuthZ-scoped map-group signatures (`AtlasThreeMultiMapGraph`) with byte/count eviction and GPU `dispose()` | [`src/infrastructure/world/atlas-three/atlas-three-tile-cache.ts`](../../src/infrastructure/world/atlas-three/atlas-three-tile-cache.ts) | `scripts/atlas-tile-streaming.self-test.mjs`, `npm run typecheck` |
| **3. SWS Integration** | Wire `resolveAtlasStreamingBudget`, `authScopeKey`, and LRU cache into `AtlasThreeWorldTerrain`, `AtlasThreeMultiMapGraph`, and `AtlasThreeRuntime` (incl. `#1311` dirty-remesh invalidation) | [`src/infrastructure/world/atlas-three/atlas-three-world-terrain.ts`](../../src/infrastructure/world/atlas-three/atlas-three-world-terrain.ts), [`src/infrastructure/world/atlas-three/atlas-three-multimap.ts`](../../src/infrastructure/world/atlas-three/atlas-three-multimap.ts), [`src/infrastructure/world/atlas-three/atlas-three-runtime.ts`](../../src/infrastructure/world/atlas-three/atlas-three-runtime.ts) | `npm run test-gate`, `npm run composition-gate` |
| **4. E2E & Device Tier Verification** | Continuous world zoom + zoom-revisit cache hit + GM/Player AuthZ isolation + preset budget switches in host browser | [`e2e/atlas-slice6-world-zoom-streaming.spec.ts`](../../e2e/atlas-slice6-world-zoom-streaming.spec.ts) | `npm run test:e2e -- e2e/atlas-slice6-world-zoom-streaming.spec.ts --project=chromium` |

---

## 5. Rollback Plan

1. **Preset Degradation (Zero-Code / Runtime):** Any device experiencing GPU pressure or shader/memory degradation switches `AtlasGraphicsPresetId` to `lite` (`12 MiB` cache cap, `12` chunks, `res=16`, `120k` tris ceiling).
2. **Cache Flush / Bypass:** Disposing or flushing `atlas-three-tile-cache.ts` (`dispose()` / `invalidateByTerrainSourceKeyNot('__flush_all__')`, min-clamped capacity = `1`) reverts chunk lifecycle cleanly to non-reused SWS chunk disposal without touching `UnifiedCanvasDoc` or SQLite persistence.
3. **Renderer Fallback (`ADR-ST-10` / `ADR-ST-11`):** Until custom-WebGL retirement gates (`#1270` R05 + `#1300` CLEAR) are completed, `AtlasNative3dEditor` (`src/app/world/atlas/unified/AtlasNative3dEditor.tsx`) retains fallback to `AtlasGL` / `AtlasLite3D` (`src/app/world/atlas/unified/prototype3d/atlas-prototype-runtime.mjs`), and `AtlasLite3D` remains the permanent no-WebGL / software fallback.
