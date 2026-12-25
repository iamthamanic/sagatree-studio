---
title: Atlas 3D Stack & Terra Cona Slices
updated: 2026-12-25
status: active
sources:
  - docs/architecture/atlas-v2-architecture.md
  - src/app/world/atlas/WorldAtlasWorkbench.tsx
  - src/app/world/atlas/unified/UnifiedAtlasEditor.tsx
  - src/app/world/atlas/unified/AtlasThreeWorkstation.tsx
  - src/app/world/atlas/unified/AtlasNative3dEditor.tsx
  - src/infrastructure/world/atlas-three/atlas-three-runtime.ts
  - PR #1402..#1440
---

# Atlas 3D Stack & Terra Cona Slices

> Canonical ATL2 architecture index & ADR status: [`docs/architecture/atlas-v2-architecture.md`](../../architecture/atlas-v2-architecture.md).

## Core UI Entrypoints (post Hardening S2 `#1439`)

All 6 former >2,000 LOC god-files were decomposed into boundary-compliant sibling modules strictly `< 2,000 LOC`:

| File | Lines | Decomposition & Role |
| --- | ---: | --- |
| `src/app/world/atlas/WorldAtlasWorkbench.tsx` | 1,991 | + 5 siblings (`worldAtlasSpatialHelpers`, `useWorldAtlasChildSceneMaps`, `useWorldAtlasTerraConaBuildings`, `useWorldAtlasPlaceNav`, `WorldAtlasWorkbenchChrome`) |
| `src/app/world/atlas/unified/UnifiedAtlasEditor.tsx` | 1,956 | + 11 sibling modules |
| `src/app/world/atlas/unified/AtlasThreeWorkstation.tsx` | 1,961 | + 19 sibling modules (incl. `atlasThreeWindowBridge.ts`) |
| `src/infrastructure/world/atlas-three/atlas-three-runtime.ts` | 1,977 | + 8 sibling modules; idempotent `dispose()`, `worldSources.clear()`, `scene.environment = null`, `sun.shadow.map.dispose()`, `forceContextLoss()` (S3 `#1440`) |
| `src/app/character/edit/CharacterEditor.tsx` | 1,905 | + 2 siblings (`characterEditorHelpers`, `CharacterAttributesTab`) |
| `server/src/api/library-routes.ts` | 25 | Barrel over 6 modules in `server/src/api/library/` (50/50 routes preserved) |

## Spieleransicht Scope Sync (Hardening S4 `#1411`)
- Toggling `effectivePlayerView` updates `cacheScopeKey` immediately while `editor.summaries` reloads asynchronously.
- `useWorldAtlasEditor.ts` exports `isListScopeSynced`, guards `prefetchChildMap` (closed-over scope key + list sync + summary membership), and guards `reloadActiveMap`.
- `useWorldAtlasChildSceneMaps.ts` gates child map loading on `isListScopeSynced` (clearing stale GM child VMs immediately), evicts `revokedIds` on `401`/`403`/`404`, and trusts numeric `error.status` (attached via `httpStatusError` in `host-world-http.ts`) without falling through to a fragile regex on `5xx`.
- Regression contracts: `scripts/hardening-s3-webgl-dispose.self-test.mjs` (15/15) and `scripts/hardening-s4-ux-and-404.self-test.mjs` (22/22), both wired into `scripts/test-gate.mjs`.

## Three.js Infrastructure (`src/infrastructure/world/atlas-three/`)

24 modules (17,150 lines total):

| Module | Lines | Responsibility |
| --- | ---: | --- |
| `atlas-three-terra-cona.ts` | 3,125 | Terra Cona world scene, 23 realms, metropolises, walls, canals, semantic POIs |
| `atlas-three-scene.ts` | 2,340 | Core Three.js scene graph & object sync |
| `atlas-three-runtime.ts` | 1,977 | WebGL renderer lifecycle, DPR, `requestAnimationFrame` loop (`IDLE_RENDER_INTERVAL_MS = 250` at L1810 / L1893), context loss, pin projection |
| `atlas-three-world-terrain.ts` | 1,733 | Expandable 3400×3400 terrain mesh, relief, biomes, PBR crossfade |
| `atlas-three-multimap.ts` | 1,655 | Multi-map elevation & active editor terrain sampling |
| `atlas-three-material-kit.ts` | 942 | Procedural PBR materials & biome palette mapping |
| `atlas-three-prefabs.ts` | 729 | Instanced prefab placement & LOD switching |
| `atlas-three-camera.ts` | 612 | Camera interpolation, damping, anchor zoom |
| `atlas-three-lighting-sync.ts` | 551 | Extracted lighting & sun/shadow synchronization |
| `atlas-three-runtime-shaders.ts` | 469 | Extracted runtime shaders |
| `atlas-three-play-objects.ts` | 354 | Playable tokens / runtime objects |
| `atlas-three-environment-rig.ts` | 309 | Sky dome, horizon, environment rig |
| `atlas-three-tile-cache.ts` | 303 | Tile / chunk caching |
| `atlas-three-single-scene-builder.ts` | 289 | Single-doc scene builder |
| `atlas-three-camera-ops.ts` | 246 | Camera fly/reset helpers |
| `atlas-unified-input.ts` | 234 | Unified pointer/wheel/keyboard input |
| `atlas-three-atmosphere.ts` | 206 | Sky, fog, lighting atmosphere |
| `atlas-three-reference-image.ts` | 194 | Reference map overlay layer |
| `atlas-three-runtime-stats.ts` | 174 | Telemetry & renderer diagnostics |
| `atlas-three-pbr-maps.ts` | 157 | CC0-1.0 Poly Haven PBR texture map cache with deferred disposal |
| `pbr-textures.ts` | 146 | Shared PBR texture generators (LRU cap 32) |
| `atlas-three-picking.ts` | 136 | Raycast picking & hit sanitization |
| `index.ts` | 136 | Public barrel for `atlas-three` infrastructure |
| `atlas-three-gizmo.ts` | 133 | Transform/orientation gizmo helpers |

## Terra Cona Slices (S1–S10 on `main`)

| Slice | PR | Key Outcome |
| --- | --- | --- |
| S1 | `#1402` | Expandable 3400×3400 3D world, delta relief, PBR biomes, stylized trees |
| S2 | `#1409` | Karte/Satellit toggle, 23 stable country labels, expandable Ebenen tree |
| S3 | `#1415` | Dense organic 3D metropolises, 3-tier LOD, ring walls & canals |
| S4 | `#1419` | 54 asset WebP thumbnails, deduplicated labels, Werkzeuge UX split |
| S5 | `#1423` | Radix graphics `Select`, smooth 1024px Karte, PBR terrain/hydrology/forests |
| S6 | `#1428` | Zero untextured `lod2` boxes, terrain-conforming ring, biome match, layered trees |
| S7 | `#1430` | Semantic topological POIs, lake-island exclusion, space-safe IDs, residential interiors |
| S8 | `#1433` | Tomarak volcano basalt, toolbar clearance, 23-realm palette purity, safe player building entry, `1. OG` label |
| S9 | `#1434` | Audit bugfixes: `playerView` 404, interior LOD/floors, drawers, split view, Radix selects |
| S10 | `#1435` | CC0-1.0 PBR ground/interior textures, connected dry-land walls, feathered aprons & `#1429` effects |

## Related Tests & Pitfalls
- Product isolated WebGL journey: `scripts/stack-migration-db/atlas-product.spec.ts` (see [`../pitfalls/ci-and-testing.md`](../pitfalls/ci-and-testing.md)).
- Self-tests: `scripts/atlas-three-workstation.self-test.mjs`, `scripts/atlas-three-authoring-lod.self-test.mjs`.
