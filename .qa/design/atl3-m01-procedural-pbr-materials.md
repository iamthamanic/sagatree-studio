# Design Spec — ATL3-M01 Procedural Fantasy PBR Material Library & Shader Integration (#1297)

- **Slug:** `atl3-m01-procedural-pbr-materials`
- **Issue:** [#1297](https://github.com/iamthamanic/sagatree/issues/1297) (`ATL3-M01` Procedural Materials & PBR Surface Library)
- **Epic:** [#1294](https://github.com/iamthamanic/sagatree/issues/1294) (`ATL3` Procedural Fantasy Rendering)
- **Architecture & ADRs:** [`atlas-v2-architecture.md`](../../docs/architecture/atlas-v2-architecture.md) · [`ADR-ST-10`](../../docs/architecture/ADR-ST-10-atl2-r01-custom-webgl-product-sot.md) · [`ADR-ST-11`](../../docs/architecture/ADR-ST-11-atl3-r01b-three-renderer-go.md) · [`ADR-ST-12`](../../docs/architecture/ADR-ST-12-atl3-s01-tile-lod-streaming.md)
- **Contracts:** [`atl3-procedural-fantasy-rendering.md`](./atl3-procedural-fantasy-rendering.md) (`V01`: `D-MAT-01`, `K-MAT-01`, `D-GEO-03`, `C-PROF-01`, `C-SEC-01`, `C-DET-01`) · [`imagination-first-visualization-contract.md`](../../docs/concepts/imagination-first-visualization-contract.md) (`IV-01`, `IV-02`, `IV-07`, `IV-14`) · [`conductor-experience-contract.md`](../../docs/concepts/conductor-experience-contract.md) (`CE-*`) · [`adaptive-ui-experience-contract.md`](../../docs/concepts/adaptive-ui-experience-contract.md) (`AU-*`)
- **Non-Deletion & Renderer Boundary:** `ATLAS_PRODUCT_3D_TARGET` stays `'custom-webgl-prototype-runtime'` until dedicated `R04`/`R05` (`#1270`) retirement; `ADR-ST-10`, `ADR-ST-11`, and `.qa/fixtures/atl3-v01-visual-contract/golden-scenes.json` remain unmodified.

---

## 1. Purpose, Visual Authority & Architectural Scope

`ATL3-M01` (`#1297`) closes the V01 procedural material gaps (`D-MAT-01` soft/textured terrain & ground transitions, `K-MAT-01` dungeon stone/mortar relief & roughness variation) with **100% deterministic, CPU-synthesized, zero-external-asset procedural PBR recipes and GPU material adapters**.

### 1.1 Layered Architecture & Domain Source of Truth (#94)

All material semantics, variants, texel-density math, quality tiers, CPU buffer synthesis, and AuthZ cache-scope sanitization live in pure TypeScript under `src/domains/world/atlas/`, while Three.js texture/shader/material lifecycle lives strictly in `src/infrastructure/world/atlas-three/`:

```
src/domains/world/atlas/atlas-procedural-materials.ts   (Pure Domain SoT — zero React / Three / DOM / Host)
  ├─ Categories, 15 Surface Kinds, 14 Seeded Variants (4× >=3)
  ├─ Quality Tiers (high / balanced / lite) & UV/Texel-Density Contract
  ├─ Deterministic CPU Channel Synthesis (albedo, normal, roughness, height + Sobel + seam check)
  ├─ Terrain Biome / Slope / Altitude / Wetness Blend (`evaluateAtlasTerrainMaterialBlend`)
  └─ Fail-Closed AuthZ Cache Scope Key & Player-Visibility Seed Redaction
        │
        ▼  (barrel-exported via src/domains/world/atlas/index.ts)
src/infrastructure/world/atlas-three/atlas-three-material-kit.ts  (Target Adapter: `AtlasThreeMaterialKit`)
  & src/infrastructure/world/atlas-three/pbr-textures.ts          (Backwards-compatible `AtlasPbrTextureLibrary`)
  ├─ Converts CPU `AtlasProceduralPbrBuffers` into `THREE.DataTexture` / `THREE.CanvasTexture`
  ├─ Configures sRGB (`albedo`) vs linear (`normal`, `roughness`, `height`/bump) color spaces & wrap
  ├─ Enforces per-tier GPU byte/entry LRU caps, synthesis fault fallback & immediate scope-switch `dispose()`
        │
        ▼
  ├─ src/infrastructure/world/atlas-three/atlas-three-scene.ts
  │    (`ATLAS_THREE_SURFACES`, `AtlasThreeGeoBuilder` triplanar world-space UV projection, `terrainColorAt`, `blendTerrainVertexColor`)
  ├─ src/infrastructure/world/atlas-three/atlas-three-world-terrain.ts
  │    (`AtlasThreeWorldTerrain`, `enhanceWorldTerrainMaterial` tri-scale GLSL detail shader gated by `enableTerrainDetailShader`)
  └─ src/infrastructure/world/atlas-three/atlas-three-runtime.ts
       (`AtlasThreeRuntime` preset lifecycle, `setStreamingAuthScope`, `webglcontextlost`/`webglcontextrestored`, `dispose()`)
```

### 1.2 Visual Authority Classification (`IV-01`, `IV-02`, `IV-07`, `IV-14`)

- **`suggestive` (`IV-02`):** Material variant selection (when not pinned by map/biome data), micro-grain, cobble/masonry variation, roof patina, and wood grain are deterministically derived from `category + featureId/seed` via FNV-1a hashing (`hashMaterialSeed`, `resolveAtlasMaterialVariant`). They are never persisted as new canonical geometry or gameplay truth.
- **`canonical` (`IV-01`):** Stored `UnifiedCanvasDoc` floor material tokens (`holz`/`wood`, `pflaster`/`paving`, `stein`/`stone`, `erde`/`earth`, `sand`, `moos`/`moss`, `schnee`/`snow`, `wasser`/`water`) and painted biome brush weights (`AtlasBiomeBlendSample`) drive deterministic material mapping without inventing geometry.
- **Hidden-info safety (`IV-07`):** Material cache keys include injective `worldId` / `ownerId` / `visibility` / `sagaPublicId` scope tokens, and `player` visibility redacts GM-only / hidden tokens before hashing seeds for GPU synthesis or cache lookup.

---

## 2. Material Category & Seeded Variant Matrix (`4 × ≥ 2`)

Defined in `src/domains/world/atlas/atlas-procedural-materials.ts` (`ATLAS_MATERIAL_CATEGORIES`, `ATLAS_MATERIAL_VARIANTS`, `VARIANT_SPECS`). Every category provides at least 3 distinct seeded variants (total: 14 variants across 4 categories):

| Category | Variant ID | Primary Surface Kind | Secondary Surface Kind | Primary Tint (`tintHex`) | Secondary Tint (`secondaryTintHex`) | Roughness Bias | Normal Strength | Default Tile (`defaultTileWu`) |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `terrain` (4) | `temperate-meadow` | `grass` | `rock` | `#ffffff` | `#848a80` | `0.00` | `0.72` | `74` |
| `terrain` | `highland-moor` | `moss` | `dirt` | `#c8d6a8` | `#7e7054` | `+0.04` | `0.78` | `68` |
| `terrain` | `arid-steppe` | `sand` | `gravel` | `#e6d3a6` | `#b89464` | `-0.04` | `0.68` | `64` |
| `terrain` | `alpine-frost` | `snow` | `rock` | `#eaf2f7` | `#7d8a96` | `-0.10` | `0.62` | `72` |
| `tree` (3) | `oak-canopy` | `moss` | `wood` | `#6fa45f` | `#63462f` | `+0.02` | `0.60` | `16` |
| `tree` | `birch-grove` | `moss` | `plaster` | `#a1ca72` | `#dfd8c8` | `0.00` | `0.54` | `15` |
| `tree` | `pine-conifer` | `moss` | `wood` | `#3f7356` | `#4f3827` | `+0.04` | `0.66` | `16` |
| `building` (3) | `timber-moss` | `roofMoss` | `wood` | `#a5bd88` | `#c8986b` | `+0.02` | `0.82` | `16` |
| `building` | `plaster-terracotta` | `roofTile` | `plaster` | `#e69b78` | `#f2e3c7` | `-0.02` | `0.86` | `18` |
| `building` | `stone-slate` | `roofSlate` | `wall` | `#90a3b5` | `#ded7c2` | `-0.06` | `0.84` | `18` |
| `dungeon` (4) | `ancient-ashlar` | `wall` | `cobble` | `#b6b09f` | `#b0aca0` | `0.00` | `0.72` | `20` |
| `dungeon` | `mossy-crypt` | `moss` | `cobble` | `#7d9b76` | `#788875` | `+0.04` | `0.78` | `20` |
| `dungeon` | `basalt-forge` | `rock` | `cobble` | `#736560` | `#594b47` | `-0.05` | `0.85` | `22` |
| `dungeon` | `frost-vault` | `snow` | `cobble` | `#8ea4b5` | `#a3b5c4` | `-0.12` | `0.70` | `20` |

### 2.1 Seeded Variant Resolution

- `resolveAtlasMaterialVariant(category, seed, hint?)` returns `hint` when it matches a valid variant in `ATLAS_MATERIAL_VARIANTS[category]`, otherwise deterministically selects `options[hashMaterialSeed("${category}:${seed}") % options.length]`.
- `hashMaterialSeed(seed)`:
  - Finite numbers: `(Math.trunc(seed) ^ 0x9e3779b9) >>> 0`.
  - Strings: 32-bit FNV-1a (`0x811c9dc5` offset basis, `0x01000193` prime) over trimmed string (fallback `'sagatree-default'`).

### 2.2 All 15 Procedural Surface Kinds & 4 Synthesized Channels

`ATLAS_PBR_SURFACE_KINDS` defines 15 procedural surface generators in `samplePbrTexel` (`atlas-procedural-materials.ts`), matching `ATLAS_PBR_KINDS` in `pbr-textures.ts`:

| # | Surface Kind | Procedural Pattern & Features | Roughness Range / Base | Heightfield Signal (`h`) |
| --- | --- | --- | --- | --- |
| 1 | `grass` | 4-oct FBM + patch macro + 48-period blade noise | `0.82 – 0.92` (`0.92 - blades * 0.1`) | `fbm * 0.45 + blades * 0.55` |
| 2 | `dirt` | Soil FBM + 32-period pebble threshold (`> 0.82`) | `0.96` | `fbm * 0.6 + pebbles * 0.4` |
| 3 | `moss` | Soft tuft 16-period FBM + fine detail | `0.95` | `tuft * 0.7 + fine * 0.3` |
| 4 | `rock` | Warped strata bands + crack ridge dark veins (`< 0.14`) | `0.90` | `strata * 0.5 + crack * 0.35 + fine * 0.15` |
| 5 | `snow` | Smooth 6-period wind-drift FBM + fine crystalline grain | `0.78` | `drift * 0.75 + fine * 0.25` |
| 6 | `sand` | Periodic 6-wave wind ripples warped by FBM + fine grit | `0.86` | `ripple * 0.5 + fine * 0.5` |
| 7 | `gravel` | 40-period high-frequency aggregate grit + FBM | `0.92` | `grit * 0.65 + fine * 0.35` |
| 8 | `cobble` | Warped 5×5 running-bond sandstone flagstones + warm/moss mortar | `0.78` (stone) – `0.96` (mortar) | `mortar * (0.68 + tone * 0.18 + fine * 0.14)` |
| 9 | `wall` | 4×6 ashlar masonry blocks with staggered courses & recessed mortar | `0.86` | `mortar * (0.68 + fine * 0.32)` |
| 10 | `plaster` | Smooth warm lime-plaster troweled FBM + fine speckle | `0.91` | `0.5 + (fbm - 0.5) * 0.32 + (fine - 0.5) * 0.18` |
| 11 | `wood` | 6-plank horizontal boards, staggered end-joints, wavy wood grain | `0.68 – 0.86` (`0.68 + (1 - grain) * 0.18`) | `seam * (0.58 + grain * 0.32 + fine * 0.1)` |
| 12 | `roofTile` | 8×10 overlapping terracotta barrel tiles with seam gaps | `0.84` | `gap * (0.3 + fy * 0.65)` |
| 13 | `roofSlate` | 8×10 overlapping blue-grey slate shingles with seam gaps | `0.72` | `gap * (0.3 + fy * 0.65)` |
| 14 | `roofMoss` | 8×10 weathered mossy roof shingles with seam gaps | `0.84` | `gap * (0.3 + fy * 0.65)` |
| 15 | `fabric` | 64-period woven crimson cloth with gold-trimmed border (`u/v < 0.12`) | `0.94` | `0.5 + weave * 0.25 + border * 0.15` |

Each `synthesizeProceduralPbrBuffers` call outputs all 4 channels (`ATLAS_MATERIAL_CHANNELS = ['albedo', 'normal', 'roughness', 'height']`):

1. **`albedo` (`Uint8ClampedArray`, RGBA):** Base sRGB color optionally blended toward `tintHex` by `tintWeight` (default `0.22` when `tintHex` provided).
2. **`normal` (`Uint8ClampedArray`, RGBA):** Periodic 3×3 Sobel gradient over `height` (`(px ± 1 + size) % size`, `(py ± 1 + size) % size`) scaled by `normalStrength` (default `2.4`), normalized to tangent-space RGB `[0..255]`.
3. **`roughness` (`Uint8ClampedArray`, RGBA):** Scalar roughness `clamp01(sample.rough + roughnessBias)` replicated to RGB + `255` alpha.
4. **`height` (`Float32Array` normalized `[0..1]` + `heightRgba` `Uint8ClampedArray`):** Periodic surface elevation used both for Sobel normal generation and `bumpMap` upload on `high` tier.
5. **`digest` (`string`):** 8-char FNV-1a checksum folded across `albedo`, `normal`, `roughness`, and `heightRgba` for deterministic regression & cache verification.

### 2.3 Terrain Biome, Slope, Altitude & Wetness Blending

`evaluateAtlasTerrainMaterialBlend` (`atlas-procedural-materials.ts`) evaluates deterministic terrain surface color, roughness, wetness factor, and dominant layer (`waterbed`, `shore-wet`, `shore-sand`, `meadow`, `forest`, `earth`, `rock-strata`, `snow`, `biome-override`) across all 4 `TERRAIN_PALETTES` (`temperate-meadow`, `highland-moor`, `arid-steppe`, `alpine-frost`):

- **Elevation bands:** `elevation < waterLevel - 0.55` (`waterbed`, roughness `0.35`) -> `[waterLevel - 0.55, waterLevel + 1.55)` (`shore-wet` / `shore-sand`, coastal wetness roughness `0.88 - wetness * 0.38`) -> `[waterLevel + 1.55, 11.5)` (`meadow` / `forest` / `earth` / `rock-strata`) -> `[11.5, 23)` (`rock-strata` alpine transition) -> `>= 23` (`snow` / steep `rock-strata` cliffs).
- **Wetness darkening:** Above waterbed (`wetness > 0.05`), moist soil/shorelines darken asymmetrically (`[0.88, 0.89, 0.92]` at full wetness) to preserve natural contrast.
- **Painted biome override:** When `biomeSample.weight > 0.005`, `rgb` and `roughness` interpolate toward `biomeSample.rgb` and `ATLAS_TERRAIN_BIOME_PALETTE` roughness, matching `blendTerrainVertexColor` in `atlas-three-scene.ts`.

---

## 3. UV, Texel-Density & Quality Tiers

### 3.1 UV & Texel-Density Contract (`computeAtlasTexelDensity`)

- **Triplanar World-Space UV Projection (`AtlasThreeGeoBuilder.tri`):** Faces whose dominant normal axis is `Y` map `(x / tile, z / tile)`; `Z`-dominant faces map `(x / tile, y / tile)`; `X`-dominant faces map `(z / tile, y / tile)`. This keeps bricks, planks, cobblestones, and roof tiles proportional in world units without UV stretching across non-uniform building/wall dimensions.
- **Texel Density Formula:** `texelsPerWorldUnit = Number((safeRes / safeTile).toFixed(4))` where `safeRes = Math.max(16, Math.round(resolutionPx))` and `safeTile = Math.max(1, worldUnitsPerTile)`.
  - Example (`temperate-meadow` `tile = 74 wu`): `high` `6.9189 tx/wu`, `balanced` `3.4595 tx/wu`, `lite` `0.8649 tx/wu`.
  - Example (`ancient-ashlar` / `floor-cobble` `tile = 20 wu`): `high` `25.6 tx/wu`, `balanced` `12.8 tx/wu`, `lite` `3.2 tx/wu`.
  - Example (`oak-canopy` / `roof-tile` `tile = 16 wu`): `high` `32.0 tx/wu`, `balanced` `16.0 tx/wu`, `lite` `4.0 tx/wu`.
- **Texture Sampling & Color Space Contract:**
  - `albedo` (`map`): `THREE.SRGBColorSpace`, `RepeatWrapping` (`repeatWrap: true`).
  - `normal` (`normalMap`), `roughness` (`roughnessMap`), `height` (`bumpMap`): `THREE.NoColorSpace` (`linearDataChannels: true`), `RepeatWrapping`.

### 3.2 Quality Tiers (`high` / `balanced` / `lite`)

Defined by `resolveAtlasMaterialQualityTier(presetId)` in `src/domains/world/atlas/atlas-procedural-materials.ts`:

| Capability / Budget | `high` (Desktop Hardware WebGL) | `balanced` (Default / Tablet) | `lite` (Low-End / Mobile / Fallback) |
| --- | --- | --- | --- |
| `resolution` (px per tile side) | `512` (`512×512`) | `256` (`256×256`) | `64` (`64×64`) |
| `anisotropy` | `8` (clamped by `renderer.capabilities.getMaxAnisotropy()`) | `4` (clamped) | `1` |
| `mipmaps` (`generateMipmaps`) | `true` (`LinearMipmapLinearFilter`) | `true` (`LinearMipmapLinearFilter`) | `false` (`LinearFilter` min/mag) |
| `albedo` (`map`) | Procedural `512×512` sRGB | Procedural `256×256` sRGB | Lightweight `64×64` or flat/scalar PBR |
| `enableNormalMap` (`normalMap`) | `true` | `true` | `false` (flat scalar normal) |
| `enableRoughnessMap` (`roughnessMap`) | `true` | `true` | `false` (scalar `mat.roughness`) |
| `enableBumpMap` (`bumpMap`) | `false` (`bumpScale: 0` by default for V01 specular balance; `HIGH_PRESET_BUMP_SCALE = 0.35` when explicitly enabled by tier/spec) | `false` (`bumpScale: 0`) | `false` (`bumpScale: 0`) |
| `enableTerrainDetailShader` (`enhanceWorldTerrainMaterial`) | `true` (tri-scale GLSL noise + strata + wet shore) | `true` (tri-scale GLSL noise + strata + wet shore) | `false` (vertex-colored / scalar PBR without expensive terrain detail shader) |
| `maxCacheBytes` | `96 MiB` (`100,663,296` B) | `48 MiB` (`50,331,648` B) | `4 MiB` (`4,194,304` B) |
| `maxEntries` | `64` | `48` | `24` |

**Integration summary (`pbr-textures.ts`, `atlas-three-material-kit.ts`, `atlas-three-world-terrain.ts`, `atlas-three-runtime.ts`):** `AtlasThreeMaterialKit` drives procedural buffer synthesis, GPU texture/material LRU budgets (`3` textures/set in `balanced`/`high`, `1` albedo texture/set in `lite`), AuthZ scope isolation, and synthesis fault fallback. `AtlasPbrTextureLibrary` delegates texture generation to `synthesizeProceduralPbrBuffers` for backwards compatibility, `atlas-three-world-terrain.ts` skips `onBeforeCompile` when `enableTerrainDetailShader` is `false` on `lite` and clears `enhancedMaterial` across all preset changes, and `AtlasThreeRuntime` synchronizes `setStreamingAuthScope` + `webglcontextrestored` recovery.

---

## 4. World / Owner / Visibility AuthZ Cache Scoping (`IV-07`)

GPU material and texture caches MUST enforce the same fail-closed isolation as `AtlasThreeTerrainTileCache` (`buildAtlasStreamingAuthScopeKey`), preventing cross-world, cross-owner, cross-saga, or GM-to-Player leakage.

### 4.1 Length-Prefixed Injective Scope Keys

`buildAtlasMaterialCacheScopeKey(scope: AtlasMaterialCacheScope)` encodes every tuple field with an explicit byte/char length prefix (`encodeScopeToken(raw) = "${raw.length}:${raw}"`):

```ts
// Example: { worldId: 'w1', ownerId: 'u_42', visibility: 'player', sagaPublicId: 'SA-00012' }
// => "2:w1|4:u_42|6:player|8:SA-00012"
```

Because each field is length-prefixed, values containing `|` or `:` (for instance `worldId = "a|b"` vs `worldId = "a"`, `ownerId = "b"`) can **never collide** (`encodeScopeToken` is strictly injective). Empty/missing fields normalize deterministically (`worldId -> 'default'`, `ownerId -> 'anon'`, `sagaPublicId -> 'root'`).

### 4.2 Player Visibility GM-Secret Seed Redaction

`sanitizeMaterialSeedForVisibility(seed, visibility, scopeKey)` prevents GM-only or hidden feature identifiers from leaking into GPU texture cache keys, shader labels, or synthesized texture fingerprints when rendering in `'player'` mode:

- When `visibility === 'gm'`: returns `seed.trim() || 'sagatree-default'`.
- When `visibility === 'player'`:
  1. Scrubs tokens matching `/(gm[-_:]?secret[^\s|]*|hidden[-_:]?[^\s|]*)/gi` to `'redacted'`.
  2. Hashes `fnv1a32("player-pub|${scopeKey}|${scrubbed}")` into an opaque 8-hex-digit digest and returns `"player-${publicDigest}"`.
  - Consequence: two distinct GM-secret tokens produce no plaintext secret in GPU memory/keys, and `'player'` never shares cache entries with `'gm'`.

### 4.3 Immediate Disposal on Scope Switches

When `AtlasThreeRuntime.setStreamingAuthScope(...)` (or an equivalent world/owner/visibility switch) produces a new scope key:

1. `AtlasThreeMaterialKit.setAuthScope(nextScope)` compares the computed `buildAtlasMaterialCacheScopeKey(...)` against the active scope key.
2. On any mismatch, **all cached `THREE.Texture` and `THREE.Material` instances belonging to the prior scope are immediately `.dispose()`d**, the cache map is cleared, `scopePurges` is incremented, and `sceneKey` is invalidated so the next render builds cleanly under the new scope.
3. No un-disposed GPU texture/material handles may survive across scope transitions or `AtlasThreeRuntime.dispose()`.

---

## 5. V01 Topdown vs Oblique Verification & Edge Cases

### 5.1 Fixed Camera & Lighting Protocol (V01 Reference)

Material verification uses the V01 canonical scenes (`dornhain-block` and `krypta` in `.qa/fixtures/atl3-v01-visual-contract/golden-scenes.json`) under fixed camera and lighting profiles so visual deltas reflect material/shader changes rather than camera drift:

- **Fixed Cameras (`atlas-product-camera.ts` / V01 §4):**
  - `ortho-topdown`: yaw `0°`, pitch `1.5708 rad` (≈ `90.0°`), orthographic top-down projection. Verifies `D-MAT-01` (soft terrain/ground transitions, `Luma-σ >= 4` inside material surfaces), `K-MAT-01` (stone flagstone/mortar variation in Krypta), and zero periodic tiling artifacts across large plazas/meadows.
  - `diorama-oblique`: yaw `20°`, pitch `1.0500 rad` (≈ `60.2°`), orthographic oblique projection. Verifies grazing-angle normal-map relief, anisotropy filtering (`aniso 8` vs `4` vs `1`), `bumpMap` depth (`high`), roof shingle/slate/moss differentiation, and slope rock strata (`D-GEO-03` / `D-MAT-01`).
  - `perspective`: yaw `20°`, pitch `0.9500 rad` (≈ `54.4°`), `FOV-Y = 50°`. Verifies mipmap stability without shimmer and perspective roughness response under directional sun + warm torch falloff (`K-LIT-01`).
- **Fixed Lighting (`atlas-three-runtime.ts` / V01 §4):**
  - `OUTDOOR_LIGHTING.day`: `sunDir [-12, 16, 10]`, `sunColor #ffe4bc` (`3.15`), `hemiSky #dfece2` / `hemiGround #4a5f42` (`1.62`), `fillColor #91bcd4` (`0.68`), `exposure 1.06`, `ACESFilmicToneMapping`, `PCFShadowMap`.
  - Indoor `krypta`: `resolveAtlasDungeonLightProfile('ancient', preset)` with warm torch `#ffc17b` point-light attenuation + `ambient <= 0.28` (`balanced`) / `0.22` (`high`).

### 5.2 Edge Cases & Fault Handling

| Edge Case | Expected Behavior | Verification Mechanism |
| --- | --- | --- |
| **WebGL context loss / restore** | `webglcontextlost` calls `ev.preventDefault()`, sets `contextLost = true`, fires `onContextLostChange(true)` (`[data-atlas-context-lost="true"]` alert), pauses rAF rendering, and retains pure CPU recipes/seeds. `webglcontextrestored` disposes stale `envMap`, rebuilds procedural `envMap`, invalidates cached GPU textures/materials (re-uploading deterministic buffers), clears `contextLost`, and sets `renderDirty = true`. | `atl3-q01` source/telemetry checks + browser E2E `WEBGL_lose_context` / synthetic event test |
| **Synthesis fault fallback** | If buffer synthesis or 2D-canvas/DataTexture creation throws or returns invalid/NaN/zero-sized dimensions (e.g., restricted headless canvas or allocation failure), `AtlasThreeMaterialKit` catches the fault, disposes any partial textures, logs a structured non-fatal warning, and returns a deterministic flat/scalar `MeshStandardMaterial` using the recipe's `tintHex` and clamped `roughness` — never throwing into the render loop. | Unit self-test simulating synthesis failure / null 2D context |
| **Tile seam continuity** | `tileNoise` wraps indices modulo integer `period` (`(x0 + 1) % p`, `(y0 + 1) % p`), `tileFbm` only uses integer octaves (`basePeriod * 2^oct`), and Sobel normal computation wraps pixel coordinates modulo `size`. `measurePbrTileSeamDelta(buffers)` verifies bounded periodic continuity across `u=0/1` and `v=0/1` edges for all 15 surface kinds. | Pure Node self-test running `measurePbrTileSeamDelta` across all 15 `ATLAS_PBR_SURFACE_KINDS` |
| **Preset transitions (`high` ↔ `balanced` ↔ `lite`)** | Switching quality tier updates resolution, anisotropy, mipmaps, map flags (`normalMap`/`roughnessMap`/`bumpMap`), and `enableTerrainDetailShader`, purges/rebuilds tier-dependent GPU textures with full `.dispose()` of superseded textures, and enforces `maxCacheBytes` / `maxEntries` LRU caps. | Pure Node cache/disposal test + runtime preset toggle E2E |
| **Zero-dimension / extreme `tile` inputs** | `computeAtlasTexelDensity` clamps `resolutionPx >= 16` and `worldUnitsPerTile >= 1`; `synthesizeProceduralPbrBuffers` clamps `size >= 16`, preventing divide-by-zero or `NaN` UVs/texels. | Unit boundary test |

---

## 6. Residual Findings & Risks (All Severities)

| Severity | Finding | Status & Disposition |
| --- | --- | --- |
| **Critical** | None identified in pure domain design (`atlas-procedural-materials.ts`) | Clear |
| **High** | None identified after `AtlasThreeMaterialKit`, `AtlasPbrTextureLibrary` delegation, `AtlasThreeWorldTerrain` `lite` shader gate, `webglcontextrestored` recovery, and `ownerId` wiring | Implemented on `feat/atl3-m01-procedural-pbr` and verified via `scripts/atl3-m01-procedural-pbr.self-test.mjs` + `e2e/atl3-m01-procedural-pbr.spec.ts` |
| **Low** | Seamless periodic checks in `measurePbrTileSeamDelta` compare `size - 1` against `0` (one texel step apart, so small smooth differences scale with `1 / size`); high-frequency patterns (`gravel`, `grass` 48-period blades) exhibit expected single-texel gradient deltas proportional to `1 / size` while still wrapping seamlessly across `u=1.0 -> 0.0` | Expected mathematical behavior of discrete pixel grids; upper bounds verified in self-test across all 15 kinds |
| **Low** | Headless CI runs under SwiftShader software WebGL; anisotropic filtering (`aniso 8` vs `4`) and GPU texture memory pressure cannot be hardware-benchmarked in CI | Documented under `ADR-ST-11` / `ATL3-Q01` `softwareVsHardwareCaveat`; hardware V01 check remains part of device validation |
| **Info** | `src/domains/world/atlas/atlas-procedural-materials.ts` exists on branch `feat/atl3-m01-procedural-pbr` and is exported from `src/domains/world/atlas/index.ts`; `ADR-ST-10`, `ADR-ST-11`, and `ATLAS_PRODUCT_3D_TARGET` (`'custom-webgl-prototype-runtime'`) remain untouched until `R04`/`R05` (`#1270`) | Intentional milestone boundary (`#1297` isolated from `#1270` retirement) |
