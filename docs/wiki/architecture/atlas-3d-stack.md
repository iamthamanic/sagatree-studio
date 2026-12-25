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
  - PR #1402..#1434
---

# Atlas 3D Stack & Terra Cona Slices

> Canonical ATL2 architecture index & ADR status: [`docs/architecture/atlas-v2-architecture.md`](../../architecture/atlas-v2-architecture.md).

## Core UI Entrypoints

| File | Lines | DOM Marker / Role |
| --- | ---: | --- |
| `src/app/world/atlas/WorldAtlasWorkbench.tsx` | 3,214 | `data-world-atlas-workbench` (L2212) — top-level Atlas workstation shell, layout chrome, boot state, fold panels |
| `src/app/world/atlas/unified/UnifiedAtlasEditor.tsx` | 4,655 | 2D authoring canvas (`Canvas 2D`), hierarchy navigation, unified document bridge |
| `src/app/world/atlas/unified/AtlasThreeWorkstation.tsx` | 7,190 | `data-atlas-three-workstation` (L4230) — Three.js workstation mount, controls, camera flights, inspectors |
| `src/app/world/atlas/unified/AtlasNative3dEditor.tsx` | 1,003 | `data-atlas-native-3d` (L515, L928), `data-atlas-controlled` — native-3d shell host container |

## Three.js Infrastructure (`src/infrastructure/world/atlas-three/`)

15 modules (15,643 lines total):

| Module | Lines | Responsibility |
| --- | ---: | --- |
| `atlas-three-runtime.ts` | 3,389 | WebGL renderer lifecycle, DPR, `requestAnimationFrame` loop (`IDLE_RENDER_INTERVAL_MS = 250` at L3159 / L3242), context loss, pin projection |
| `atlas-three-terra-cona.ts` | 2,905 | Terra Cona world scene, 23 realms, metropolises, walls, canals, semantic POIs |
| `atlas-three-scene.ts` | 2,340 | Core Three.js scene graph & object sync |
| `atlas-three-multimap.ts` | 1,639 | Multi-map elevation & active editor terrain sampling |
| `atlas-three-world-terrain.ts` | 1,537 | Expandable 3400×3400 terrain mesh, relief, biomes |
| `atlas-three-material-kit.ts` | 942 | Procedural PBR materials & biome palette mapping |
| `atlas-three-prefabs.ts` | 729 | Instanced prefab placement & LOD switching |
| `atlas-three-camera.ts` | 612 | Camera interpolation, damping, anchor zoom |
| `atlas-three-play-objects.ts` | 354 | Playable tokens / runtime objects |
| `atlas-three-tile-cache.ts` | 303 | Tile / chunk caching |
| `atlas-unified-input.ts` | 234 | Unified pointer/wheel/keyboard input |
| `atlas-three-atmosphere.ts` | 206 | Sky, fog, lighting atmosphere |
| `atlas-three-reference-image.ts` | 194 | Reference map overlay layer |
| `pbr-textures.ts` | 130 | Shared PBR texture generators |
| `index.ts` | 129 | Public barrel for `atlas-three` infrastructure |

## Terra Cona Slices (S1–S9 on `main`)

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

Note: S10 (`feat/atlas-s10-pbr-ground-geometry-effects`) is in development outside `main` at the time of this snapshot.

## Related Tests & Pitfalls
- Product isolated WebGL journey: `scripts/stack-migration-db/atlas-product.spec.ts` (see [`../pitfalls/ci-and-testing.md`](../pitfalls/ci-and-testing.md)).
- Self-tests: `scripts/atlas-three-workstation.self-test.mjs`, `scripts/atlas-three-authoring-lod.self-test.mjs`.
