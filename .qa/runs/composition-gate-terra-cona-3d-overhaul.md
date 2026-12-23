# Composition Gate — terra-cona-3d-overhaul

- Feature slug: `terra-cona-3d-overhaul`
- HEAD_SHA: afcc64ed5672871d38be403f5ec99517c6a7cabb
- BASE_SHA: 0ebff31093f6eac43d0191da0b3849bb35a1bcc9
- Date: 2026-12-23
- Verdict: CLEAR
- Acceptance tier: `scripts/terra-cona-canonical-world.self-test.mjs` (ok), `scripts/terra-cona-cartography-lod.self-test.mjs` (OK), `scripts/terra-cona-3d-overhaul.self-test.mjs` (PASS — 23 capitals, 1197 dry non-overlapping buildings, 128 roads, 1403 trees, relief/heightfield drift < 0.01 wu), `npm run lint` (PASS), `npm run typecheck` (PASS), `npm run test-gate` (PASS), `e2e/atlas-world-zoom-journey.spec.ts` (1/1 PASS, 1.5m), `e2e/atl3-c01-satellite-view.spec.ts` (3/3 PASS, 57.6s), Round-5 visual screenshot inspection (6/6 PNGs verified via `read_file`)
- Deferred integration: none — eliminates the floating 2D basemap poster plane, drives the single authoritative 3D `AtlasThreeWorldTerrain` heightfield from `terra-cona-v8-relief.ts`, adds a Google-Maps zoom shader crossfade to procedural PBR ground, builds structured dry-land capitals with plazas/roads/trees, and dequantizes `KHR_mesh_quantization` `Int16Array` GLB attributes to `Float32Array` before matrix transforms.

## Event

A user opens Terra Cona in the Atlas Three.js workstation and zooms smoothly from continent overview (~1307 WE) to volcano mid-zoom (~470 WE), city overview (~125 WE, Dornell / Deburis), and street close-up (~55 WE).

## Hop chain

1. **Producer:** `AtlasThreeWorkstation` calls `setSceneState(...)` before `setTerraConaPresentation(...)` so `this.mapScale` is always current before evaluating the Terra Cona world heightfield override.
2. **Domain:** `src/domains/world/auenwelt/terra-cona-v8-relief.ts` provides a pure, browser-safe (`atob`, zero Node `Buffer`) 128x128 relief heightfield with `TERRA_CONA_RELIEF_CELL_SIZE = 1000 / 127` (exact `[0, 1000]` node-aligned parity with `sampleHeightfield`). `terra-cona-metropolis.ts` generates deterministic, dry-land-anchored plazas (full `plazaRadius` check), radial avenues + shoreline-trimmed ring streets, waterfront-free dry landmarks, strictly non-overlapping street-aligned buildings, and biome-matched trees across all 23 capitals.
3. **Infrastructure (Terrain & Ocean):** `AtlasThreeMultiMap` overrides the root world heightfield with `buildTerraConaWorldHeightfieldSource()` strictly on Terra Cona world views (reset cleanly in `setAuthScope`, `setTerraConaHeightfieldOverride(null)`, and `dispose`). `AtlasThreeWorldTerrain` renders the single authoritative 3D continent mesh with v8 albedo + valid GLSL ES `1.0 - smoothstep(lo, hi, x)` PBR crossfade, `TextureLoader.crossOrigin = "anonymous"`, and overview/seabed noise skipping. `AtlasThreeRuntime` seats `infiniteOcean.position.y` at `hfTex.waterLevel` (`0.0`) with smooth overview ripples and zero floating poster plane.
4. **Infrastructure (Capitals & GLBs):** `AtlasThreeTerraConaLayer` dequantizes all `KHR_mesh_quantization` normalized integer attributes via `dequantizeGeometryToFloat32()` prior to `applyMatrix4`/`translate`/`scale`/`mergeGeometries`, uses iterative `sync()` with retry-safe `lastSyncKey` and terrain revision tracking, separates plaza (`renderOrder = 2`) and roads (`renderOrder = 3`), computes bounding spheres for frustum-culled trees, and disposes materials/KHR PBR textures cleanly.
5. **Consumer:** Visual verification screenshots (Round 5, 6 PNGs) confirm one continuous ocean, unified 3D volcano relief, structured dry-land cities, and 100% intact 3D buildings with roofs/windows/doors. `atlas-world-zoom-journey.spec.ts` and `atl3-c01-satellite-view.spec.ts` confirm zero regression.

## Simulations

| Case | Intended | Composed | Result |
|---|---|---|---|
| N-actors / scale switch | Switching `world` ↔ `settlement`/`interior` enables/clears Terra Cona override accurately | `setSceneState` runs before `setTerraConaPresentation` + shared `applyTerraConaWorldOverride()` on `scaleChanged` | **PASS** |
| Invalid / transient GLB | Failed GLB fetch retries cleanly; empty merged GLB returns `null`; `mapReady` reflects actual texture state | `lastSyncKey` not latched when `anyFailed`; `if (merged.length === 0) return null`; `hasTerraConaTexture()` | **PASS** |
| Coastal / relief parity | Zero water buildings/roads/trees, dry plaza rims, `< 0.01 wu` drift vs `sampleHeightfield` | `TERRA_CONA_RELIEF_CELL_SIZE = 1000 / 127` + full `plazaRadius` dry-land anchor | **PASS** (`terra-cona-3d-overhaul.self-test`) |

## Flags

| Tag | Severity | Hops | Status | Notes |
|---|---|---|---|---|
| KHR_mesh_quantization Int16 roof collapse | Critical | infra | Fixed | `dequantizeGeometryToFloat32()` unpacks normalized integer buffers before matrix transforms |
| Dornell density self-test (`37 < 40`) | Critical | domain | Fixed | Tightened avenue lot spacing cleanly while preserving strict non-overlap & dry-land checks |
| Stale `mapScale` override order | High | ui → infra | Fixed | `setSceneState` runs before `setTerraConaPresentation` + `applyTerraConaWorldOverride()` on `scaleChanged` |
| `suppressLegacyTerraConaSettlementStamp` scope | High | infra | Fixed | Restricted to `activeEditorMapId === rootMapId` so Dornhain / edited settlements stay visible |
| GLSL inverted `smoothstep` UB | High | shader | Fixed | Replaced all 4 inverted calls with `1.0 - smoothstep(lo, hi, x)` |
| `cellSize` 6.65 wu drift & ocean Y `-0.52` | High | domain/runtime | Fixed | `1000 / 127` cell size + `hfTex.waterLevel` (`0.0`) ocean Y |
| Stack-migration source contracts | Info | qa | Fixed | Regenerated `infra-world`, re-pinned `mig-002.json`, refreshed issue contracts (`stack-migration-prep-check: PASS`) |
