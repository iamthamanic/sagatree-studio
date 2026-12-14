# Acceptance — ATL3-M01 Procedural Fantasy PBR Material Library & Shader Integration (#1297)

<!-- atlas-v2-epic: #1294; slice: ATL3-M01; slug: atl3-m01-procedural-pbr-materials -->

**Design:** [`.qa/design/atl3-m01-procedural-pbr-materials.md`](../design/atl3-m01-procedural-pbr-materials.md) · **V01 Oracle:** [`.qa/fixtures/atl3-v01-visual-contract/golden-scenes.json`](../fixtures/atl3-v01-visual-contract/golden-scenes.json)

## Intent

Provide deterministic, zero-external-asset, AuthZ-scoped procedural PBR materials and terrain/surface shaders across `high`, `balanced`, and `lite` quality presets for `#1297` (`ATL3-M01`), bridging pure domain recipes in `src/domains/world/atlas/atlas-procedural-materials.ts` to Three.js infrastructure (`AtlasThreeMaterialKit`, `AtlasPbrTextureLibrary`, `atlas-three-scene.ts`, `atlas-three-world-terrain.ts`, `atlas-three-runtime.ts`) without violating `#94` boundaries or modifying `ADR-ST-10`, `ADR-ST-11`, or legacy `AtlasGL`/`AtlasLite3D` retirement boundaries (`#1270`).

## Preconditions

- `ADR-ST-11` (`#1296`) conditional GO accepted on `main`; `ATLAS_PRODUCT_3D_TARGET` remains `'custom-webgl-prototype-runtime'`
- `ATL3-V01` (`#1295`), `ATL3-G01` (`#1298`), `ATL3-S01` (`#1301`), `ATL4-S02` (`#1319`), and `ATL3-Q01` (`#1300`) present on `main`
- Pure domain SoT `src/domains/world/atlas/atlas-procedural-materials.ts` (and `src/domains/world/atlas/index.ts` barrel export) present on branch `feat/atl3-m01-procedural-pbr`

## Acceptance Criteria

### 1. Architecture & Domain Source of Truth (#94)

- [x] `src/domains/world/atlas/atlas-procedural-materials.ts` contains zero React, Three.js, DOM Canvas, or Host SDK imports and is re-exported via `src/domains/world/atlas/index.ts`
- [x] `src/infrastructure/world/atlas-three/atlas-three-material-kit.ts` (`AtlasThreeMaterialKit`) consumes `atlas-procedural-materials.ts` recipes/buffers and enforces cache caps, AuthZ scope disposal, and synthesis fault fallback
- [x] `src/infrastructure/world/atlas-three/pbr-textures.ts` keeps `AtlasPbrTextureLibrary` (`ATLAS_PBR_KINDS`, `AtlasPbrTextureSet`) backwards-compatible while delegating synthesis to the canonical domain recipes
- [x] `src/infrastructure/world/atlas-three/atlas-three-scene.ts`, `atlas-three-world-terrain.ts`, and `atlas-three-runtime.ts` integrate `AtlasThreeMaterialKit` & quality-tier gating cleanly with zero `as any`, `as unknown as`, `@ts-ignore`, `@ts-expect-error`, `@ts-nocheck`, or `eslint-disable`
- [x] `docs/architecture/ADR-ST-10*`, `docs/architecture/ADR-ST-11*`, `docs/architecture/atlas-v2-architecture.md`, and `.qa/fixtures/atl3-v01-visual-contract/golden-scenes.json` remain unmodified

### 2. Material Categories, Seeded Variants & Surface Kinds (`4 × ≥ 2`)

- [x] All 4 categories provide `>= 2` seeded variants in `ATLAS_MATERIAL_VARIANTS` (`atlas-procedural-materials.ts`):
  - `terrain` (4): `temperate-meadow`, `highland-moor`, `arid-steppe`, `alpine-frost`
  - `tree` (3): `oak-canopy`, `birch-grove`, `pine-conifer`
  - `building` (3): `timber-moss`, `plaster-terracotta`, `stone-slate`
  - `dungeon` (4): `ancient-ashlar`, `mossy-crypt`, `basalt-forge`, `frost-vault`
- [x] All 15 procedural surface kinds (`grass`, `dirt`, `moss`, `rock`, `snow`, `sand`, `gravel`, `cobble`, `wall`, `plaster`, `wood`, `roofTile`, `roofSlate`, `roofMoss`, `fabric`) synthesize all 4 channels (`albedo`, `normal`, `roughness`, `height` / `heightRgba`) + deterministic `digest` via `synthesizeProceduralPbrBuffers`
- [x] `evaluateAtlasTerrainMaterialBlend` deterministically computes elevation/slope/wetness/biome blends across `waterbed`, `shore-wet`, `shore-sand`, `meadow`, `forest`, `earth`, `rock-strata`, `snow`, and `biome-override`
- [ ] Pure Node verification confirms deterministic repeatability (same inputs -> identical `digest`), variant spread across seeds, and bounded periodic tile seam continuity (`measurePbrTileSeamDelta`) across all 15 kinds

### 3. UV, Texel-Density & Quality Tiers (`high` / `balanced` / `lite`)

- [x] `computeAtlasTexelDensity` computes deterministic `texelsPerWorldUnit`, enforcing `srgbAlbedo: true`, `linearDataChannels: true`, and `repeatWrap: true`
- [x] `resolveAtlasMaterialQualityTier` defines exact `high` / `balanced` / `lite` parameters:
  - `high`: `512` px, anisotropy `8`, mipmaps `true`, normal + roughness + terrain detail shader (`enableBumpMap: false`, `bumpScale: 0` by default per V01 specular/perf contract), `96 MiB` / `64` entries
  - `balanced`: `256` px, anisotropy `4`, mipmaps `true`, normal + roughness + terrain detail shader (no bump map), `48 MiB` / `48` entries
  - `lite`: `64` px, anisotropy `1`, mipmaps `false`, flat/scalar PBR (`enableNormalMap: false`, `enableRoughnessMap: false`, `enableBumpMap: false`, `enableTerrainDetailShader: false`), `4 MiB` / `24` entries
- [x] Runtime wiring (`atlas-three-runtime.ts`, `atlas-three-world-terrain.ts`) applies `lite` scalar PBR (no normal/roughness/bump maps and no expensive terrain detail shader) and cleanly disposes/rebuilds materials on `high` ↔ `balanced` ↔ `lite` transitions with zero leaked textures/materials

### 4. World / Owner / Visibility AuthZ Cache Scoping (`IV-07`)

- [x] `buildAtlasMaterialCacheScopeKey` emits length-prefixed injective tokens (`${raw.length}:${raw}`) across `worldId`, `ownerId`, `visibility`, and `sagaPublicId` (immune to delimiter injection collisions)
- [x] `sanitizeMaterialSeedForVisibility` redacts `gm-secret` / `hidden` tokens and hashes player-mode seeds with domain-separated FNV-1a (`player-${publicDigest}`)
- [x] `AtlasThreeMaterialKit.setAuthScope` / `AtlasThreeRuntime.setStreamingAuthScope` immediately `.dispose()` all cached GPU textures and materials when the scope key changes (`scopePurges` incremented, `0` leaked GPU entries)

### 5. V01 Topdown vs Oblique Verification & Edge Cases

- [x] **V01 Fixed Camera & Light Parity:** `dornhain-block` and `krypta` rendered with fixed cameras (`ortho-topdown`, `diorama-oblique`, `perspective`) and fixed V01 lighting pass `D-MAT-01` (`Luma-σ >= 4`, soft terrain transitions), `K-MAT-01` (`Luma-σ >= 6`, wall/floor `ΔLuma >= 10`), and `C-DET-01` (pixel-identical repeats)
- [x] **WebGL Context Loss / Restore (`CE-*`):** `webglcontextlost` triggers non-blocking `[data-atlas-context-lost="true"]` alert while preserving pure recipes; `webglcontextrestored` restores `envMap`, re-uploads procedural textures cleanly, and clears alert state
- [x] **Synthesis Fault Fallback:** Forced 2D-context / buffer synthesis error falls back gracefully to a valid scalar `MeshStandardMaterial` without throwing or leaking partial GPU textures
- [x] **Tile Seam Continuity:** Periodic `tileNoise` / `tileFbm` + Sobel edge wrap pass `measurePbrTileSeamDelta` continuity assertions in pure Node

## Contracts Covered

- **`IV-01`, `IV-02`, `IV-07`, `IV-14`:** Suggestive deterministic material recipes derived from canonical IDs/seeds; zero invented geometry; strict GM/Player cache & seed isolation
- **`CE-*`:** Non-blocking live WebGL context-loss recovery & `lite` fallback continuity
- **`AU-BANDS`, `AU-TOUCH`, `AU-CONTENT-WIDTH`, `AU-A11Y`:** Preserved across `lite` / `balanced` / `high` workstation preset switching
- **`V01` Matrix Targets:** `D-MAT-01`, `K-MAT-01`, `D-GEO-03`, `C-PROF-01`, `C-DET-01`, `C-SEC-01`

## Verification & Acceptance Gate Commands

- **Targeted Unit / Self-Test:** `node --test scripts/atl3-m01-procedural-pbr.self-test.mjs` (verifies 4×>=2 variants, 15 surface kinds, 4 channels, `high`/`balanced`/`lite` tiers, `measurePbrTileSeamDelta`, injective `buildAtlasMaterialCacheScopeKey`, `sanitizeMaterialSeedForVisibility`, `AtlasThreeMaterialKit` disposal & fault fallback, `AtlasPbrTextureLibrary`, `AtlasThreeWorldTerrain`, canonical geometry parity)
- **Architecture & Quality Gates:**
  - `npm run test-gate` (includes `architecture-boundary-check`, `atl3-m01-procedural-pbr.self-test.mjs`, `atl3-v01-visual-contract.self-test.mjs`, and `atl3-q01-three-quality-gate.self-test.mjs` including the forbidden productive-renderer wording check)
  - `npm run typecheck` and `npm run lint`
- **Host-Backed Browser E2E:**
  - `node scripts/browser-e2e-with-host.mjs e2e/atl3-m01-procedural-pbr.spec.ts`
  - `node scripts/browser-e2e-with-host.mjs e2e/atlas-slice7-quality-gate.spec.ts`

## All-Severity Residuals & Risks

| Severity | Finding | Status / Rationale |
| --- | --- | --- |
| **Critical** | None | Clear |
| **High** | None | Infrastructure adapter, terrain/runtime integration, AuthZ scope purge, context-loss recovery, and `ownerId` wiring implemented and verified |
| **Medium** | None | `AtlasPbrTextureLibrary` delegates to `synthesizeProceduralPbrBuffers`, `lite` omits normal/roughness maps and terrain detail shader, and `webglcontextrestored` refreshes GPU texture state |
| **Low** | Headless Chromium CI runs on SwiftShader software WebGL; anisotropic filtering (`aniso 8` vs `4`) and physical GPU memory budgets require real hardware spot-checks | Documented under `ADR-ST-11` / `ATL3-Q01` `softwareVsHardwareCaveat` |
| **Info** | `ATLAS_PRODUCT_3D_TARGET` stays `'custom-webgl-prototype-runtime'` and `AtlasGL` / `AtlasLite3D` / `AtlasSpatialViewport` remain intact until separate `R05` (`#1270`) retirement PR | Intentional boundary preserved by `#1297` |
