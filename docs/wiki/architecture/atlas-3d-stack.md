---
title: Atlas 3D Stack & Terra Cona Slices
updated: 2026-12-31
status: active
sources:
  - docs/architecture/atlas-v2-architecture.md
  - src/app/world/atlas/WorldAtlasWorkbench.tsx
  - src/app/world/atlas/unified/UnifiedAtlasEditor.tsx
  - src/app/world/atlas/unified/AtlasThreeWorkstation.tsx
  - src/app/world/atlas/unified/AtlasNative3dEditor.tsx
  - src/infrastructure/world/atlas-three/atlas-three-runtime.ts
  - src/infrastructure/world/atlas-three/atlas-three-runtime-loop.ts
  - .qa/loc-ratchet.json
  - scripts/terra-cona-map-calibration.self-test.mjs
  - scripts/atlas-world-rules.self-test.mjs
  - scripts/solavis-07-world-core.self-test.mjs
  - scripts/atlas-1498-s1-csm-clouds-idle.self-test.mjs
  - scripts/atlas-1498-s2-dirty-bake-coast-water.self-test.mjs
  - scripts/atlas-1498-s3-impostors-grass-overlays.self-test.mjs
  - scripts/atlas-city-ground-streets-blockfront.self-test.mjs
  - scripts/atlas-regional-architecture-kit.self-test.mjs
  - PR #1402..#1513 (+ Regional Kit Slice 2)
---

# Atlas 3D Stack & Terra Cona Slices

> **Solavis-Only Rule:** All new 3D/IBL/PostFX/Audio/Stage/Mood/LOD/VFX work MUST extend [`solavis-engine.md`](./solavis-engine.md) via `src/infrastructure/solavis-engine/index.ts`.
> Canonical ATL2 architecture index & ADR status: [`docs/architecture/atlas-v2-architecture.md`](../../architecture/atlas-v2-architecture.md).

## Core UI Entrypoints (post Deep-Clean Slice 3 `#1448`)

All 32 handwritten product files `> 1,200` LOC were decomposed strictly `< 1,000` LOC and pinned by the **800-LOC Ratchet Gate** (`scripts/loc-ratchet-check.mjs` + `.qa/loc-ratchet.json`: `65` pinned files, `20 > 1,000` LOC, `3 > 1,200` LOC generated/retiring only, `0` handwritten `> 1,200` LOC):

| File | Lines | Role |
| --- | ---: | --- |
| `src/app/world/atlas/WorldAtlasWorkbench.tsx` | 942 | Atlas workbench shell & state orchestration |
| `src/app/world/atlas/unified/UnifiedAtlasEditor.tsx` | 939 | Unified 2D/3D editor shell |
| `src/app/world/atlas/unified/AtlasThreeWorkstation.tsx` | 985 | Three.js workstation chrome, drawers & lifecycle hooks |
| `src/app/world/atlas/unified/AtlasNative3dEditor.tsx` | 1,003 | Native 3D editor bridge (ratchet-pinned) |
| `src/app/character/edit/CharacterEditor.tsx` | 981 | Split-pane character studio composition root |
| `server/src/api/library-routes.ts` | 25 | Barrel over 6 modules in `server/src/api/library/` (50/50 routes preserved) |

## Spieleransicht Scope Sync (Hardening S4 `#1411`)
- Toggling `effectivePlayerView` updates `cacheScopeKey` immediately while `editor.summaries` reloads asynchronously.
- `useWorldAtlasEditor.ts` exports `isListScopeSynced`, guards `prefetchChildMap` (closed-over scope key + list sync + summary membership), and guards `reloadActiveMap`.
- `useWorldAtlasChildSceneMaps.ts` gates child map loading on `isListScopeSynced` (clearing stale GM child VMs immediately), evicts `revokedIds` on `401`/`403`/`404`, and trusts numeric `error.status` (attached via `httpStatusError` in `host-world-http.ts`) without falling through to a fragile regex on `5xx`.
- Regression contracts: `scripts/hardening-s3-webgl-dispose.self-test.mjs` (15/15) and `scripts/hardening-s4-ux-and-404.self-test.mjs` (22/22), both wired into `scripts/test-gate.mjs`.

## Three.js Infrastructure (`src/infrastructure/world/atlas-three/`)

66 TypeScript modules (post `#1498` Slice 3; `atlas-three-runtime.ts` `933 <= 941`, `atlas-three-terra-cona.ts` `954 <= 976`, `atlas-three-city-blueprint-meshy.ts` `792 <= 800`). Core legacy modules listed below, followed by the Slices 1–5, Terra Cona Slices A–D, and `#1498` Graphics Level-Up tables:

| Module | Lines | Responsibility |
| --- | ---: | --- |
| `atlas-three-world-terrain.ts` | 987 | Expandable 3400×3400 terrain mesh, relief, biomes, PBR crossfade |
| `atlas-three-terra-cona.ts` | 976 | Terra Cona world scene coordinator (23 realms, metropolises, walls, canals, semantic POIs) |
| `atlas-three-scene.ts` | 972 | Core Three.js scene graph & object sync |
| `atlas-three-material-kit.ts` | 942 | Procedural PBR materials & biome palette mapping |
| `atlas-three-runtime.ts` | 941 | WebGL renderer lifecycle, DPR, context loss, pin projection, idempotent `dispose()` |
| `atlas-three-prefabs.ts` | 729 | Instanced prefab placement & LOD switching |
| `atlas-three-terra-cona-mount.ts` | 630 | Terra Cona city/site/forest/custom mounting |
| `atlas-three-multimap-sync.ts` | 629 | Multi-map scene synchronization |
| `atlas-three-camera.ts` | 612 | Camera interpolation, damping, anchor zoom |
| `atlas-three-terra-cona-meshes.ts` | 593 | Terra Cona wall/canal/tower/city mesh builders |
| `atlas-three-scene-props.ts` | 590 | Scene prop syncing & instancing |
| `atlas-three-lighting-sync.ts` | 551 | Lighting & sun/shadow synchronization |
| `atlas-three-terra-cona-picking.ts` | 503 | Terra Cona building raycast picking, metadata sync & highlight rings |
| `atlas-three-runtime-state.ts` | 477 | Runtime shared state & lifecycle helpers |
| `atlas-three-multimap-helpers.ts` | 470 | Multi-map math/geometry helpers |
| `atlas-three-runtime-shaders.ts` | 469 | Extracted runtime shaders |
| `atlas-three-multimap.ts` | 451 | Multi-map coordinator |
| `atlas-three-runtime-viewport.ts` | 446 | Viewport sizing, DPR & projection helpers |
| `atlas-three-runtime-scene-sync.ts` | 414 | Runtime scene-sync orchestration |
| `atlas-three-terra-cona-types.ts` | 408 | Shared Terra Cona runtime types |
| `atlas-three-world-terrain-sync.ts` | 398 | Terrain chunk/relief/biome sync |
| `atlas-three-world-terrain-lifecycle.ts` | 388 | Terrain allocation & disposal lifecycle |
| `atlas-three-terra-cona-materials.ts` | 358 | Terra Cona PBR road/wall/canal/apron/tree materials |
| `atlas-three-play-objects.ts` | 354 | Playable tokens / runtime objects |
| `atlas-three-world-terrain-geometry.ts` | 317 | Terrain geometry builders |
| `atlas-three-environment-rig.ts` | 309 | Sky dome, horizon, environment rig |
| `atlas-three-scene-surfaces.ts` | 309 | Scene surface/water/floor helpers |
| `atlas-three-scene-terrain.ts` | 304 | Single-map terrain helpers |
| `atlas-three-tile-cache.ts` | 303 | Tile / chunk caching |
| `atlas-three-single-scene-builder.ts` | 289 | Single-doc scene builder |
| `atlas-three-multimap-terrain-source.ts` | 267 | Multi-map terrain height sampling |
| `atlas-three-scene-scatter.ts` | 259 | Scene scatter / vegetation |
| `atlas-three-camera-ops.ts` | 246 | Camera fly/reset helpers |
| `atlas-unified-input.ts` | 234 | Unified pointer/wheel/keyboard input |
| `atlas-three-atmosphere.ts` | 206 | Sky, fog, lighting atmosphere |
| `atlas-three-reference-image.ts` | 194 | Reference map overlay layer |
| `atlas-three-runtime-loop.ts` | 182 | `requestAnimationFrame` loop (`IDLE_RENDER_INTERVAL_MS = 250` at L60 / L140) |
| `atlas-three-runtime-stats.ts` | 174 | Telemetry & renderer diagnostics |
| `atlas-three-pbr-maps.ts` | 157 | CC0-1.0 Poly Haven PBR texture map cache with deferred disposal |
| `pbr-textures.ts` | 146 | Shared PBR texture generators (LRU cap 32) |
| `atlas-three-runtime-terra-cona.ts` | 140 | Terra Cona runtime adapter bridge |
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

## CityBlueprintV1 Stack (PR `#1452`, PR `#1453`, PR 3)

World-agnostic city/settlement blueprint system covering all **207 Terra Cona places** (23 capitals at 60%-image / 40%-OSM / 5× scale + 69 medium + 115 small) stored losslessly in compact tuple format under `public/assets/city-blueprints/` (`7.775 MB`, cleared `ODbL-1.0` / `SagaTree-Original`, `uncleared=0`):

- **Domain (`src/domains/world/city-blueprint/`):** `types.ts`, `codec.ts` (lossless `lotsCompact` roundtrip), `projection.ts` (`projectCityBlueprintForViewer` Zero-Spoiler redaction), `auto-layout.ts` (`snapBuildingToNearestStreet`, `addManualLot`, `addManualLandmark`, `cloneCityBlueprintAsPreset`, `generateCustomCityBlueprint`).
- **Loader (`src/infrastructure/world/city-blueprint/city-blueprint-loader.ts`):** Lazy fetch, LRU-24 cache, abort-safe shared requests, fail-closed `isPlayerView` redaction.
- **3D Atlas Layer (`src/infrastructure/world/atlas-three/atlas-three-city-blueprint-*.ts`):** World-level 207 dry-land nodes (23 capital rings + 184 settlements) + lazy `InstancedMesh` city detail with lazy PBR `CanvasTexture` kit, `handleContextRestored()`, distance-sorted raycast picking (`pickBuildingWithDistance`), edit-fingerprint invalidation & idempotent `dispose()`.
- **2D Stadtplan UI (`src/app/world/atlas/city-blueprint/`):** All files `< 500` LOC — Retina Canvas2D viewport (800% zoom, `Pergament / Nacht`), `Orte im Reich` (`1 + 3 + 5`) switcher, `Preset-Picker` (all 207 templates + custom generator), `GM / Spieler` Zero-Spoiler toggle, `+ Haus` street-snap, `+ Pin`, inspector linked to 3D interior/dungeon generator, and ODbL-attributed SVG handout export. Seamless toolbar switch `3D | Split | Stadtplan 2D | Draufsicht` inside `UnifiedAtlas3dSurfaceControls.tsx` (`UnifiedAtlasEditor.tsx` reduced to `925 <= 939` LOC).
- **Verification:** `scripts/city-blueprint-v1.self-test.mjs`, `scripts/city-blueprint-atlas-3d.self-test.mjs`, `scripts/city-blueprint-ui.self-test.mjs` (all wired into `npm run test-gate`), plus Playwright E2E `e2e/city-blueprint-atlas.spec.ts`.

## Atlas Overhaul Slices 1–5 (`#1457`–`#1476`)

| Slice | PR | Key Outcome |
| --- | --- | --- |
| Slice 1 | `#1457` (`f9a6e54a8`) | `1.55×` world scale, multi-layer CC0 PBR terrain + triplanar rock + cobblestone hubs, Poly Haven HDRI IBL, 6-biome instanced foliage (SSS, zero lollipop trees), upgraded water (depth absorption, caustics, Gerstner waves, crest foam), mist/night lights & `UnrealBloomPass` |
| Slice 2 | `#1467` (`04054611e`) | Single unified 3D city pipeline for all 207 Terra Cona places using real instanced Meshy GLBs (**0 `BoxGeometry` houses/landmarks/villages**), 54 physical asset specs (`widthM`/`depthM`/`heightM`/`archetype`), and reference-capital alignment |
| Slice 3 | `#1470` (`e8ae3a8a2`) | Direct 3D building drag-&-drop (terrain-snapped + `R`/`Q`/`E` rotate + Undo/Redo), live terrain sculpt brush ring + continuous hold sculpting, and 14 typed multi-floor interior generators with coherent stairs & `carveCellarWallsAndDoors` |
| Slice 4 | `#1473` (`b6c1ad557`) | Decomposed `TerraConaBuildingInspector.tsx` (`1,159 → 22` LOC barrel; pruned from `.qa/loc-ratchet.json`), distinct Phosphor icons on terrain/camera/hierarchy controls, 207 `>= 44px` `CityBlueprintModal` triggers from `TerraConaHierarchyTree.tsx`, and symmetric DE/EN i18n (`editors.ts`) |
| Slice 5 | `#1476` (`feffb6030`) | Fixed Apple Metal WebGL `MAX_TEXTURE_IMAGE_UNITS(16)` (`13 → 9` custom terrain samplers, cache key `-v12`), added High-tier Nahzoom `GTAOPass` (`solavis-engine/postfx.ts`, software-GL guard & full material dispose), sky-dome storm clouds (`STORM_DOME_RADIUS = 18500`, `renderOrder = -9`), pooled zero-alloc local particles (embers/snow/spray), wind-animated banners (`prefers-reduced-motion` zeroed), and selective HDR magma/frost/arcane landmark seams |
| Slice 7 | `feat/atlas-s7-building-variety-rivers-volcano-polish` | Replaced index-modulo `CityBlueprintV1` mapping with versioned FNV-1a/Murmur3 `lot.id` hashing (`CITY_BLUEPRINT_ASSET_MAPPING_VERSION = 2`: `high<balanced` `16/23 → 0/23`, `balanced>70%` `2/23 → 0/23`, Chesterbury `98.1% → 34.2%` max, max preload `7.06 MB`), bumped `TERRA_CONA_RELIEF_REVISION_KEY` to `terra-cona-v8-relief-5`, smoothed all 6 canonical rivers via Catmull-Rom S-meanders + two-stage banks, added sculpted 3D `Der Fusai Vulkan` cone + glowing caldera (`terra-cona-volcano-relief.ts` + `atlas-three-volcano-landmark.ts`, `1,008` tris, `555/555` upward CCW normals, visible on `lite`/`balanced`/`high`), softened Mora See/Fontana mist, fixed diagonal ocean/terrain/shadow striping (`-v15`, 9 samplers intact, domain-warped albedo/normal/roughness), lifted diorama terrain contrast & clustered instanced groves (`high: 1850`, `balanced: 1050`, `lite: 280`). Apple M4 Pro Metal: Dornell `balanced` `60.2 FPS` (`16.6 ms`, `313` calls, `748k` tris), Chesterbury `balanced` `60.2 FPS` (`16.61 ms`, `247` calls, `721k` tris), `lite` `60.1 FPS` (`16.64 ms`). |

## Terra Cona Domain, World-Rules & Solavis-07 Overhaul (Slices A–D)

| Slice | PR | Key Outcome |
| --- | --- | --- |
| Slice A | `#1493` (`9af735f7c`) | Renamed `src/domains/world/auenwelt/` → `src/domains/world/terra-cona/`, 1:1 relief calibration (`256×256` `1.28:1`), multi-lobe lakes + 6 continuous widening rivers, v3 building edits & heightfield `projectionVersion: 3` migration |
| Slice B | `#1496` (`c989b0364`) | World-rules overland road network (`src/infrastructure/solavis-engine/world-roads.ts` barrel + thin `atlas-three-world-roads.ts`), sloped dry-bank stone arch bridges with deep vertical piers, strict road grade (`maxSlope 0.36`), settlement deflection & wet/farmland/world-site exclusions, terrain-conforming farmlands & ecology scatter (`roads=52, bridges=2, farmlands=48, trees=2,758, shrubs=736, 0 violations`) |
| Slice C | `#1503` (`e880756db`) | Solavis-07 world rendering (`src/infrastructure/solavis-engine/{world-impostor-forest,world-focus-rug,world-atmosphere,world-terrain-scree,ibl}.ts` incl. `createSolavisGroundBounceEnvTarget` / `computeSolavisGroundBounceColor`): continental `"The Bubble"` impostors (live `terrainRevKey` resample in `atlas-three-terra-cona-world-foliage.ts`, roadside outlier exclusion), near-zoom `Focus Rug` 3-plane grass tufts (`span < 165 wu`, `prefersReducedMotion` wind gate, active wind-frame scheduling via `hasActiveWindAnimation()` → `needsFullRate`), biome/ocean ground-bounce, zero-output political/top-down/indoor aerial perspective, `9+1=10` terrain samplers |
| Slice D | `test/atlas-world-rules-visual-qa-and-wiki` | Terra Cona `L0` ocean-bridge shader clipping (`atlas-three-terrain-shader.ts` `-v20`: zero-bounds guard, `!matchedFallbackBounds` branch, `seaHeightY <= -0.5` & `vAtlasWorldPos.y > -0.04`, `fallbackHeightBounds` disposal reset), authenticated `e2e/atlas-world-rules-solavis.spec.ts` covering presets (`Hoch`/`Ausgewogen`/`Sparsam`), lighting (`Tag`/`Abend`/`Nacht`), political `Karte` with zero oblique aerial haze, Dornell/Silvesse/Focus Rug & 5-region visual gallery (`0` console/HTTP errors), regenerated `.qa/` contracts, plus Solavis/Atlas doc & wiki sync |

## Atlas Graphics Level-Up (`#1498`, Solavis-Only WebGL2)

| Slice | PR | Key Outcome |
| --- | --- | --- |
| Slice 1 | `#1507` (`a21503582`) | `atlas-three-csm-clouds.ts` (`467` LOC): `SolavisCsmController` (3 cascades `high`, 2 `balanced`, texel-snapped follow-shadow `lite`) + `SolavisCloudShadowController` drifting shadows (faded smoothly in top-down/political), dynamic tree & near-zoom city-fabric shadows (`span <= 140` `high` / `<= 85` `balanced`, 2D shadow blobs suppressed when real shadows run), warmer oblique `OUTDOOR_LIGHTING.day` + diorama color-grading/`shadowLift` + half-res `GTAO` on `high`, and `atlas-three-runtime-loop.ts` lifting the `250 ms` idle cap while ambient water/wind/clouds animate |
| Slice 2 | `#1509` (`035eac06d`) | `atlas-three-terrain-bake.ts` (`431` LOC): incremental dirty-chunk/dirty-rect horizon/hillshade AO + cross-chunk padded signed coast SDF + cavity (single padded `scratch.h` buffer), terrain shader `-v22` (`9+1` custom samplers / `15/16` worst-case `high`) with distance-faded near micro-detail & wet shoreline, and SDF-driven turquoise shallow water, surf foam & analytical Fresnel (`2` samplers, `0` SSR) |
| Slice 3 | `feat/atlas-1498-s3-impostors-grass-overlays-readability` | `atlas-three-octahedral-forest.ts` (`415` LOC, 4-archetype `SolavisOctahedralImpostorBuilder` atlases, static non-swaying bake mat, `uPostFxActive` guard, bubble/opacity dither cutout, software-GL fallback, deduped load/error listeners), `atlas-three-grass-tufts.ts` (`378 < 400` LOC, crossed grass blades strictly biomes `1\|2`, smooth `uZoomFade` `135..165`, `high: 2600` / `balanced: 1300` / `lite: 0`, wind-synced, `prefers-reduced-motion` aware), `atlas-three-view-curves.ts` (`143` LOC, continuous zoom/pitch fades & subtle diorama tilt-shift `<= 0.30` `high` / `<= 0.20` `balanced`), dedicated Post-PostFX layer-1 overlay pass in `atlas-three-runtime-fx.ts` (`632` LOC, `gridMesh` in layer 1 in `topDown` with `GRID_FRAGMENT` `uPostFxActive` guard; `depthTest: false` gizmo/brush leaves only; oblique depth preserved), and `SolavisDynamicResolutionController` (starts disabled, disabled indoors/`lite`/SW, `reset()` on re-enable, consecutive full-rate non-resize frame gating) |

## City-Ground, Connected-Streets & Regional Architecture Kit (207 Places)

| Slice | PR | Key Outcome |
| --- | --- | --- |
| Slice 1 | `#1513` (`8ddb81141`) | Unified culture-calibrated city ground (`atlas-three-terrain-shader.ts` `-v23`, `0` new samplers), smooth `shoreFade` urban-core terracing, precomputed 207-place hub resolver, merged terrain-conforming street/canal ribbons (`atlas-three-city-ground-streets.ts`), radial-grid plazas, dry-land-verified short overland connectors, chamfered 8-sided foundation plinths, spatial bucket lot distribution, and 23-capital harmonious palettes |
| Slice 2 | `#1514` (`2adef54b4`, superseded) | Initially shipped 20 procedural Blender-Python `rk-*` modules (`54 → 74`). Reverted by Slice 1 `fix/atlas-ban-procedural-boxes-and-restore-meshy-assets` after close-up QA showed untextured flat blocks vs textured Meshy GLBs. |
| No-Boxes Slice 1 | `#1515` (`2e27dd322`) | Added permanent **No procedural Python 3D art** non-negotiable rule to `AGENTS.md` (prospective; legacy `scripts/blender/` frozen); deleted `scripts/blender/build-regional-city-houses.py`, `public/assets/atlas/regional-kit/`, `terra-cona-regional-kit-catalog.ts`, and `atlas-regional-architecture-kit-cc0` licensing rule; restored **54 real textured Meshy GLBs** (`CITY_BLUEPRINT_ASSET_MAPPING_VERSION = 4`, `LEGACY_REGIONAL_KIT_ASSET_REMAP` for all 20 deleted `rk-*` IDs, `0` `rk-*` boxes, `0` `infra` lot floods, non-infra landmark filter + `jp-harbor-house-v1`/`port-warehouse-v1` house/warehouse targets, `0` `p3-st-fortress-gate` leak in `Biton Axa`, `maxTopShare=51.8%`, `maxPreload=7.02MB`, `uncleared=0`); added uniform per-city storey-normalized residential scaling (`dornellScaleRatio=1.15 [0.99..1.14]`, removed distorting `heightComp`, guarded `worldDiameter`/`ov.scale`/`floors=0`); repurposed `scripts/atlas-regional-architecture-kit.self-test.mjs` as a fail-closed anti-Python-box & Meshy-purity guard. |
| Placement Slice 2 | `fix/atlas-city-water-bridge-and-blockfront-placement` | Pure domain `src/domains/world/city-blueprint/city-placement-rules.ts`: exact 2D Liang-Barsky OBB-vs-segment/lake-edge + 9-point terrain/slope exclusion (`waterMarginWu=0.62`, `streetClearanceWu=0.14`, `maxSlope=0.42`) against terrain water, rendered `bp.water.lakes` (+ islands), `bp.water.canals`, `bp.streets`, and `bp.plazas`; strict street/canal-parallel yaw + dry setback + 2D SAT wall-to-wall OBB packing; water-crossing bridge validator (wet midpoint + 2 dry abutments + `deckY`). Wired into `atlas-three-city-blueprint-meshy.ts` (canonical world-space evaluation, updated `worldX`/`worldZ` on relocated buildings, metadata-only overrides preserve auto-placement, `OPEN_ARCH_NO_PLINTH`, `ov.scale` guard in settlements, `NaN`-safe gates/quays), `meshes.ts` (`clipWaterY` on wall tops + `NaN`-safe masonry + dry towers), `ground-streets.ts` (`clipWaterY` kills severed coastal street stubs), and `landmark-fx.ts` (dry-land flagpole stepping, 0 floating poles). `Der Fusai Vulkan` softened with noise-modulated terrain-shader mask (`-v24`, `10` samplers) + native `MeshStandardMaterial` `DataTexture` `alphaMap` on `uv1` (0 `onBeforeCompile` GLSL, 0 `solavis-engine/` edits, unfeathered cone shadow disabled). Verified by `scripts/atlas-city-placement-and-volcano.self-test.mjs` (`23/23` capitals: `lots=7595`, `lm=332`, `bridges=19`, `flagpoles=90` dry, `Dornell: 274 lots / 11 lm`, `Shima Bay: 161 lots / 13 lm`) + Playwright `Hoch` screenshots (`0` console/page/HTTP errors) and raycast-verified `projectRuntimeTerraConaBuilding`. |

## Citystate-Metropolis / CityRT Authoring Tools (`#1500` / `#1485`, Solavis-Only)

| Slice | PR | Key Outcome |
| --- | --- | --- |
| Slice 1 | `#1529` (`6559086fb`) | Pure domain `src/domains/world/atlas/atlas-road-splines.ts` (Catmull-Rom curve/straight bevel, `3 m`/`8 m`/`14 m` presets, 4 verges, `90°` ortho + T-junction snap, gentle-bank `#1516` bridge detection, demolish terrain restore, Zero-Spoiler `terrainBackup` stripping). Reusable `src/infrastructure/solavis-engine/world-road-spline-preview.ts` (exported via barrel) + thin adapter `atlas-three-road-spline-preview.ts`. Added `AtlasThreeRuntime.sampleTerrainElevation()`, scene-level `committedSplineRoadsHost` with FNV-1a coordinate hashing, `AtlasThreeRoadToolPanel.tsx` / `useAtlasThreeRoadSpline.ts`, `scripts/atlas-spline-roads-snap-preview.self-test.mjs`, and `e2e/atlas-spline-roads.spec.ts`. |
| Slice 2 | `feat/atlas-zone-planner-district-styles-and-stretch` | Pure domain `atlas-zone-planner.ts` (`road_strip`/`polygon` road-snapped zoning, 12 `TerraConaStylePackId` packs strictly on real textured Meshy GLBs, 100% GM manual-edit/locked protection with hashed `protectedBaselines`), `atlas-street-props.ts` (6 prop kinds: `lantern`/`fountain`/`bench`/`market_stall`/`roadside_tree`/`hedge`, dry single + along-road verge placement skipping water/bridges/intersections), bounded non-uniform `scaleX`/`scaleZ` (`[0.55..2.2]`) + plinth/clip-guard in `terra-cona-building-edits.ts`, and `unified-canvas-doc.ts` pruned below `800` LOC (`794`, removed from `.qa/loc-ratchet.json`). Reusable `src/infrastructure/solavis-engine/world-zone-prop-preview.ts` + thin adapter `atlas-three-zone-prop-preview.ts` + scene-level `committedStreetPropsHost` + horizontal plinth scaling across `mount.ts`/`meshy.ts`/`ground-streets.ts`. UI panels `AtlasThreeZonePlannerPanel.tsx`, `AtlasThreeStreetPropsPanel.tsx`, `useAtlasThreeZoneAndProps.ts`, X/Z stretch sliders in `TerraConaBuildingAppearanceSection.tsx`, FE/Host `party-map-projection.ts` parity (`secret` & secret-floor zones stripped), `scripts/atlas-zone-planner-styles-stretch-props.self-test.mjs`, and `e2e/atlas-zone-planner.spec.ts`. |

## Related Tests & Pitfalls
- Product isolated WebGL journey: `scripts/stack-migration-db/atlas-product.spec.ts` (see [`../pitfalls/ci-and-testing.md`](../pitfalls/ci-and-testing.md)).
- Self-tests: `scripts/atlas-slice1-scale-pbr-nature.self-test.mjs` .. `scripts/atlas-slice5-1429-high-realism.self-test.mjs`, `scripts/atlas-slice7-variety-rivers-volcano.self-test.mjs`, `scripts/atlas-1498-s1-csm-clouds-idle.self-test.mjs`, `scripts/atlas-1498-s2-dirty-bake-coast-water.self-test.mjs`, `scripts/atlas-1498-s3-impostors-grass-overlays.self-test.mjs`, `scripts/atlas-city-ground-streets-blockfront.self-test.mjs`, `scripts/atlas-regional-architecture-kit.self-test.mjs`, `scripts/atlas-blueprint-3d-city-compiler.self-test.mjs`, `scripts/terra-cona-map-calibration.self-test.mjs`, `scripts/atlas-world-rules.self-test.mjs`, `scripts/solavis-07-world-core.self-test.mjs`, `scripts/atlas-three-workstation.self-test.mjs`, `scripts/atlas-three-authoring-lod.self-test.mjs`.

## Deterministic Blueprint-to-3D-City Compiler (`3D-Stadt`, Slice 2)
- Pure domain compiler (`src/domains/world/city-blueprint/city-3d-compiler.ts`) compiles ANY `CityBlueprintV1` (all 207 Terra Cona places + custom worlds, zero city hardcodes) into a dedicated `512×512` carved heightfield (`water.lakes` + dry `lake.islands` + `water.canals`/rivers, parks, cliffs), stone quay embankments, dry-clipped streets, tessellated plazas, 100% water-spanning bridges with dry abutments, masonry walls/towers, landmarks (Zero-Spoiler `gmOnly` filtered), dry/street-clear spatial-hashed building lots, and park/island trees.
- Cultural Meshy asset resolver (`src/domains/world/terra-cona/terra-cona-city-3d-assets.ts`) maps exclusively to real textured Meshy GLBs in `TERRA_CONA_ASSET_BY_ID` (zero grey fallback boxes, zero `BoxGeometry` buildings).
- Solavis-Only runtime (`src/infrastructure/world/atlas-three/atlas-three-city-scene-{terrain,assets,runtime}.ts`): depth-shaded water `DataTexture` + seamless outer ocean plane (`y = waterLevel - 1.4`, `camera.near = 12`), battered masonry curtain walls, `InstancedMesh` `game`/`lod1` lots, foliage-card trees, demand/throttled rendering on software WebGL, synchronous `resize()` repaint during `Split` toggles, and shared-texture-safe `dispose()`.
- UI & Single Source of Truth (`src/app/world/atlas/city-blueprint/{CityBlueprint3dCanvas,CityBlueprint3dPanel,AtlasCityBlueprintStage}.tsx`): `3D` | `Split` | `3D-Stadt` | `Stadtplan 2D` share live `activeSlug` + `editedBySlug` (`UnifiedAtlasEditor.tsx` pinned at `925` LOC). Verified via `e2e/atlas-blueprint-3d-city.spec.ts` (Dornell `512×512` overview, Split 2D+3D, Triumph-Brücke, Dom/Lindenallee & Shima Bay generic proof; `0` console/page/HTTP errors).

## Flicker-Free In-Place GPU Sculpt, Giant Mountains & Contour Lines
- **Domain bounds & presets:** `ATLAS_HEIGHT_MIN = -120`, `ATLAS_HEIGHT_MAX = 450` (`src/domains/world/atlas/atlas-heightfield.ts`), backward-compatible with `-80..120` saves; `ATLAS_SCULPT_STRENGTH_PRESETS` (`fine: 1.5`, `normal: 6.0`, `mountain: 22.0`) with dab clamp `48` and slider `0.5..30`. Shadow/grid clearance scales up to `455` (`atlas-satellite-view.ts`) and `ortho-topdown` eye Y clears `targetY + ATLAS_HEIGHT_MAX + 220` (`atlas-three-camera.ts`).
- **HalfFloat precision & zero-flicker GPU updates (Solavis-Only):** `heightTex` upgraded to `Uint16Array` + `THREE.HalfFloatType` (`RGBA16F`, `HEIGHT_TEX_MIN/MAX = -120..450`, `FALLBACK_HEIGHT_TOLERANCE = 0.6`), keeping dual `Uint8Array | Uint16Array` parity in `atlas-three-terrain-bake.ts`. Reusable GPU helpers live in `src/infrastructure/solavis-engine/world-terrain-live-sculpt.ts` (consumed by `atlas-three-world-terrain-live-sculpt.ts`) to mutate affected chunk `position`, `normal`, `color`, and `skirtMeta` vertices plus `heightTex` R channel in-place during active drags while preserving `revisionKey` (`chunkDisposeCount === 0` mid-drag), merging only `heightfield` on `pointerup` so concurrent edits (e.g. `Delete`) survive.
- **Stable raycasting, live height HUD & contours (Solavis-Only):** `resolveSculptGroundPoint` uses live `pickWorldPointAtScreen` (`hitKind === 'terrain'`) falling back to `anchorElevation` (never `y = 0`), and stationary hold anchors `(lastGroundX, lastGroundZ)`. Bottom taskbar (`[data-atlas-hud-coords]`) shows `X · Z · H +... m`, `AtlasThreeSculptCursorBadge.tsx` renders live height + `Δ` / flatten target near the cursor, and `src/infrastructure/solavis-engine/world-terrain-contours.ts` generates zero-sampler anti-aliased `fwidth(wy)` `10 m` minor / `50 m` major contour GLSL consumed by `atlas-three-terrain-shader.ts` (`-v25`, controlled by `[data-atlas-sculpt-contours-toggle]`).
- **Verification:** `scripts/atlas-sculpt-mountains-contours.self-test.mjs` + `e2e/atlas-sculpt-mountains-contours.spec.ts`.

## Unified World Cities, Cobblestone Ground, UX Overhaul & Third-Person Walk (`Spaziergang`)
- **1:1 Blueprint cities inside the single unified world map (no `3D-Stadt` tab):**
  - `src/domains/world/city-blueprint/city-world-carver.ts` carves local lakes, dry islands, canals, parks, streets, and plazas directly into Terra Cona world coordinates with organic radial feathering, `sampleBaseElevation` deep-water guard (zero ghost underwater streets/foam bars), and 3-pass sloped banks — preserving all continent relief and user `deltaMode` edits.
  - `atlas-three-city-world-carver-state.ts` publishes a `256×256` HalfFloat `uCityWaterHeightTex` with a 2-pass Chamfer signed distance-to-shore in G and carved-water-only blend weight in B, flowing directly through the ONE animated Solavis water shader (`src/infrastructure/solavis-engine/world-city-surface-shader.ts`).
  - `aCitySurface` vertex attribute blends tiled CC0 cobblestone city ground, darker contrasted streets, grass parks, and damp waterbeds with **0 extra terrain samplers** (terrain shader cache key `-v26`).
  - `city-world-obb-layout.ts` enforces strict SAT OBB zero-overlap placement and proportional landmark scaling (no double-scaled Triumphbogen). Proximity LOD streams capitals at `<= 180 WE` (`210/135` hysteresis), stripping self-emitted `:cv<N>` from `loadKey` to prevent rebuild loops.
  - `src/domains/world/terra-cona/terra-cona-settlement-layout.ts` replaces clumped secondary settlements (`Moraport`, `Kuusi`, etc.) with deterministic main-street + plaza + coast-oriented spaced village layouts.
- **Simplified Top-Bar, Werkzeuge Clarity & MacBook Touchpad Rotation:**
  - `UnifiedAtlas3dSurfaceControls.tsx`: strictly 2 view modes (`3D | Stadtplan`; clicking `Stadtplan` auto-detects the city under camera via `resolveTerraConaCityUnderCamera` and opens Split 2D + 3D with a `2D Vollbild` toggle).
  - `AtlasThreeTopHud.tsx`: strictly 3 camera modes (`Übersicht | Draufsicht | Spaziergang`).
  - `AtlasThreeToolsSections.tsx` / `AtlasThreeWorkstation.tsx`: distinct `Maus-Modus` (`Ansicht` read-only) separated from softer `Bereiche` tabs with `scroll-pt-44` so scrolled/focused controls never clip under the sticky header.
  - `atlas-unified-input.ts`: Safari `gesturestart`/`gesturechange` twist-to-yaw, `Alt+wheel` orbit, macOS `Shift+wheel` fix, `ctrlKey+wheel` pinch-zoom, and localized compass-dial tooltip.
- **Third-Person `Spaziergang` (Solavis-Only, `#1552` compliant):**
  - `src/infrastructure/solavis-engine/world-third-person-actor.ts` loads canonical 55-Bone VRM + lightweight LOD1 Mira wearables via `MeshoptDecoder` (zero `showcase/` URLs), auto-grounds boots, hides `Underwear_Base`/`Orc_Tusks`, and drives procedural Idle/Walk/Run animation.
  - `src/domains/world/atlas/atlas-third-person.ts` + `atlas-three-third-person.ts` scale actor to street proportions (`radius: 0.22`, `heightScale: 0.42`, `dist: 3.4`), follow terrain + bridge deck heights, slide softly along building OBBs, block deep water, pull chase camera clear of wall OBBs, and bind `WASD`/Arrows (`ev.code` + `ev.key`), `Shift` sprint, `V` toggle, and `Esc` exit.
- **Verification:** `scripts/atlas-unified-world-cities-ux-thirdperson.self-test.mjs`, `e2e/atlas-blueprint-3d-city.spec.ts`, and `e2e/atlas-unified-world-ux-thirdperson.spec.ts`.
