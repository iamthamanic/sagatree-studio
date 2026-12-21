# Design Spec — ATL3-C01 Synthetic Satellite Top-Down View (#1299)

- **Slug:** `atl3-c01-synthetic-satellite-view`
- **Issue:** [#1299](https://github.com/iamthamanic/sagatree/issues/1299) (`ATL3-C01` Synthetic Satellite Top-Down View)
- **Epic:** [#1294](https://github.com/iamthamanic/sagatree/issues/1294) (`ATL3` Procedural Fantasy Rendering)
- **Prerequisites:**
  - `#1295` (`ATL3-V01` Visual Contract) — [`atl3-procedural-fantasy-rendering.md`](./atl3-procedural-fantasy-rendering.md) · [`golden-scenes.json`](../fixtures/atl3-v01-visual-contract/golden-scenes.json)
  - `#1296` (`ATL3-R01B`) — [`ADR-ST-11`](../../docs/architecture/ADR-ST-11-atl3-r01b-three-renderer-go.md) (conditional GO under hardware caveats)
  - `#1297` (`ATL3-M01` Procedural PBR Materials, commit `bcab07753` / PR `#1349`) — [`atl3-m01-procedural-pbr-materials.md`](./atl3-m01-procedural-pbr-materials.md)
  - `#1298` (`ATL3-G01` Procedural Geometry Kit & LOD)
- **Architecture & ADRs:** [`atlas-v2-architecture.md`](../../docs/architecture/atlas-v2-architecture.md) · [`ADR-ST-10`](../../docs/architecture/ADR-ST-10-atl2-r01-custom-webgl-product-sot.md) · [`ADR-ST-11`](../../docs/architecture/ADR-ST-11-atl3-r01b-three-renderer-go.md) · [`ADR-ST-12`](../../docs/architecture/ADR-ST-12-atl3-s01-tile-lod-streaming.md)
- **Contracts:** `C-CAM-01`, `D-READ-01`, `D-MAT-01`, `D-SHD-01`, `D-LOD-01`, `C-SEC-01`, `C-DET-01` ([`atl3-procedural-fantasy-rendering.md`](./atl3-procedural-fantasy-rendering.md)) · `SWS-05` (`E1`/`E2` Unified World Camera) · [`imagination-first-visualization-contract.md`](../../docs/concepts/imagination-first-visualization-contract.md) (`IV-01`, `IV-02`, `IV-07`, `IV-09`, `IV-14`, `IV-18`) · [`conductor-experience-contract.md`](../../docs/concepts/conductor-experience-contract.md) (`CE-*`) · [`adaptive-ui-experience-contract.md`](../../docs/concepts/adaptive-ui-experience-contract.md) (`AU-*`)
- **Surface Classification:** Mixed (`SETUP` authoring + `PERFORMANCE` live read/pan/zoom/mode switch), adaptive surface class **Workstation** (World Atlas Editor)
- **Non-Deletion & Renderer Boundary:** `ATLAS_PRODUCT_3D_TARGET` stays `'custom-webgl-prototype-runtime'` until dedicated `R04`/`R05` (`#1270`) retirement; `ADR-ST-10`, `ADR-ST-11`, and `.qa/fixtures/atl3-v01-visual-contract/golden-scenes.json` remain unmodified.

---

## 1. Purpose, Visual Authority & Single-Scene Scope

`ATL3-C01` (`#1299`) turns the existing orthographic top-down camera (`ortho-topdown`, `pitchRad = π / 2`) over the **single shared 3D world scene** into a calibrated, high-contrast synthetic satellite top-down view — without introducing a second 2D/tile renderer, external map tiles, or raster satellite imagery.

It builds directly on the procedural PBR surfaces and terrain detail shader landed in `ATL3-M01` (`#1297`, `bcab07753` / PR `#1349`) and the procedural geometry/LOD kit in `ATL3-G01` (`#1298`).

### 1.1 Layered Architecture (#94)

All scale-calibration math, top-down render profile curves, and cross-mode parity/AuthZ checks live in pure TypeScript under `src/domains/world/atlas/`, while Three.js camera/shader/shadow/grid wiring stays strictly inside `src/infrastructure/world/atlas-three/`, and workstation UI/restore logic stays in `src/app/world/atlas/unified/`:

```
src/domains/world/atlas/atlas-satellite-view.ts      (Pure Domain SoT — zero React / Three / DOM / Host)
  ├─ ATLAS_SATELLITE_CALIBRATED_PRESETS (`sat-1000m`, `sat-200m`, `sat-30m`)
  ├─ resolveAtlasSatelliteSpanForMeters(targetGroundMeters, metersPerUnit, fallbackSpanWu)
  ├─ resolveAtlasSatelliteRenderProfile(input) -> fog / water / meadow / shadow / grid profile
  └─ evaluateAtlasSatelliteModeParity(input) -> C-CAM-01 / SWS-05 / IV-07 / canonical parity gate
        │
        ▼  (barrel-exported via src/domains/world/atlas/index.ts)
src/infrastructure/world/atlas-three/
  ├─ atlas-three-camera.ts   (`buildAtlasThreeFogBand` delegates to `resolveAtlasSatelliteRenderProfile`)
  └─ atlas-three-runtime.ts  (fog band, `uTopDown` uniforms on water/meadow shaders,
                              aspect-aware ortho shadow frustum, terrain-aware `gridElevationY`,
                              `clearRootCount === 0`, WebGL context-loss recovery)
        │
        ▼
src/app/world/atlas/unified/AtlasThreeWorkstation.tsx
  ├─ SWS-05 (`E1`/`E2`) `switchCameraMode` preserving `focusWorld`, `yawRad`, and `span`
  ├─ `navRestoreView` preserving `'ortho-topdown'` (never coercing back to `'diorama-oblique'`)
  └─ Calibrated top-down preset controls (`min-h-11` / `>= 44px`, responsive `AU-*` bands)
```

### 1.2 Visual Authority Classification (`IV-01`, `IV-02`, `IV-07`, `IV-09`, `IV-14`, `IV-18`)

- **`canonical` (`IV-01`, `IV-09`, `IV-18`):** Stored `UnifiedCanvasDoc` geometry (rooms, walls, doors, objects, roads/strokes, heightfield, tokens). `ortho-topdown`, `diorama-oblique`, and `perspective` MUST render the exact same canonical ID set (`deltaCount === 0`, `clearRootCount === 0`). Interactive hit-testing and affordances bind exclusively to canonical elements.
- **`suggestive` (`IV-02`):** Procedural scatter props (`scat-*`), material micro-grain (`ATL3-M01`), roof silhouettes, and canopy variation (`ATL3-G01`). Deterministically seeded from feature ID + map seed and never persisted or promoted to `authority: 'canonical'` (`nonCanonicalPromotions.length === 0`).
- **`atmospheric` (`IV-14`):** Fog attenuation, sun shadow direction/coverage, water horizon tinting, and outer meadow distance fade. Tuned per camera mode via `resolveAtlasSatelliteRenderProfile` so top-down pixels stay legible without changing canonical world state.
- **Hidden-info safety (`IV-07`, `C-SEC-01`):** In player view (`isPlayerView: true`), no `gmOnly === true` feature may enter any mode snapshot (`unauthorizedGmLeaks.length === 0`), complementing `ATL3-M01`'s AuthZ-scoped material cache keys and `player` seed redaction.

---

## 2. Calibrated Multi-Scale Verification (`1000m`, `200m`, `30m`)

In orthographic top-down projection (`pitchRad = Math.PI / 2`), the exact visible vertical ground height in world units is `2 * spanWu`. Given a persisted world calibration `metersPerUnit`, the required half-height is:

```ts
spanWu = clamp(targetGroundMeters / (2 * metersPerUnit), 0.08, 2400)
```

### 2.1 Canonical Presets (`ATLAS_SATELLITE_CALIBRATED_PRESETS`)

| Preset ID | Target Ground Span | Label (`labelDe`) | Fallback Span (`fallbackSpanWu`) | Primary Visual Check |
| --- | --- | --- | --- | --- |
| `sat-1000m` | `1000 m` | `1000 m` | `500` | Macro landforms, coastline, rivers/roads, settlement footprints, full-screen shadow coverage |
| `sat-200m` | `200 m` | `200 m` | `100` | District/block structure, roof variety, tree clusters, soft terrain/path transitions (`D-MAT-01`) |
| `sat-30m` | `30 m` | `30 m` | `15` | Close tactical clarity, small building readability (`D-READ-01`), PBR mortar/plank relief, contact shadows |

### 2.2 Truthful Uncalibrated Fallback (`resolveAtlasSatelliteSpanForMeters`)

`resolveAtlasSatelliteSpanForMeters(targetGroundMeters, metersPerUnit, fallbackSpanWu = 200)` **never invents meters**:

| Input Condition | `calibrated` | `groundMeters` | `fallbackReason` | `spanWu` |
| --- | --- | --- | --- | --- |
| Valid `targetGroundMeters > 0` and finite `metersPerUnit > 0` | `true` | `clampedSpan * 2 * metersPerUnit` | `'none'` | `clamp(targetGroundMeters / (2 * metersPerUnit), 0.08, 2400)` |
| Missing / `null` / `undefined` / `<= 0` / non-finite `metersPerUnit` | `false` | `null` | `'uncalibrated'` | `clamp(fallbackSpanWu, 0.08, 2400)` |
| Non-finite or `<= 0` `targetGroundMeters` | `false` | `null` | `'invalid-target'` | `clamp(fallbackSpanWu, 0.08, 2400)` |

HUD readouts (`formatAtlasTruthfulScaleHud`) and preset captions MUST surface uncalibrated state honestly when `calibrated === false` (displaying no fabricated meter value).

---

## 3. Technical Upgrades (`resolveAtlasSatelliteRenderProfile`)

`resolveAtlasSatelliteRenderProfile(input)` returns a pure, renderer-neutral profile shared by `atlas-three-camera.ts` and `atlas-three-runtime.ts`. For `diorama-oblique` and `perspective`, it preserves exact existing baseline formulas (`waterTopDownFactor = 0`, `meadowTopDownFactor = 0`).

### 3.1 Top-Down Fog Attenuation

Uniform atmospheric haze designed for oblique horizons causes ~14% washout across straight-down satellite views, flattening PBR normal/roughness relief and directional shadows.

| Mode | Outdoor `fogExpDensity` | Indoor `fogExpDensity` | Linear `fogNear` / `fogFar` |
| --- | --- | --- | --- |
| `ortho-topdown` | `0.015 / d` | `0.04 / d` | Outdoor: `1.1d` / `7.0d` · Indoor: `1.15d` / `4.2d` |
| `diorama-oblique` / `perspective` | `0.155 / d` | `0.2 / d` | Outdoor: `1.1d` / `7.0d` · Indoor: `1.15d` / `4.2d` |

Here `d = max(80, distance)` when finite (default `80`). `buildAtlasThreeFogBand(rig, look, mode)` in `atlas-three-camera.ts` already delegates directly to `resolveAtlasSatelliteRenderProfile`.

### 3.2 `uTopDown` Water & Meadow Horizon-Melt Suppression

`resolveAtlasSatelliteRenderProfile` emits:
- `waterTopDownFactor`: `1` in `ortho-topdown`, `0` otherwise.
- `meadowTopDownFactor`: `1` in `ortho-topdown`, `0` otherwise.

In `atlas-three-runtime.ts`, these factors drive the `uTopDown` uniform on `waterMat` and `meadowMat`:
- **`waterMat`:** suppresses horizon-sky Fresnel washout and corner distance melt so lakes, rivers, and coastal shelves retain crisp bathymetric contrast straight-down.
- **`meadowMat`:** suppresses outer distance fog-melt so perimeter meadow pixels stay sharp and texture-coherent up to the viewport corners on `16:10` / `16:9` displays.

### 3.3 Aspect-Aware Orthographic Shadow Frustum

A square `span * 1.55` shadow frustum leaves unshadowed cutoff corners on wide viewports when looking straight down at wide spans, while risking shadow acne or excessive depth bias at high altitude.

| Parameter | `ortho-topdown` | `diorama-oblique` / `perspective` |
| --- | --- | --- |
| `rawShadowHalf` | `hypot(span, span * aspect) * 1.05` | `span * 1.55` |
| `shadowCap` | `1600` (outdoor) / `78` (indoor) | `680` (outdoor) / `78` (indoor) |
| `shadowHalf` | `clamp(rawShadowHalf, 1.4, shadowCap)` | `clamp(rawShadowHalf, 1.4, shadowCap)` |
| `sunDist` | `max(18, shadowHalf * 2.1, maxElev * 3 + 40)` | `max(12, shadowHalf * 2.1)` |
| `shadowNear` | `max(0.5, sunDist * 0.08)` | `max(0.5, sunDist * 0.08)` |
| `shadowFar` | `max(80, sunDist * 3.2 + maxElev * 2)` | `max(40, sunDist * 3.0)` |
| `shadowNormalBias` | `clamp(shadowHalf * 0.0007, 0.002, 0.028)` | `clamp(shadowHalf * 0.0007, 0.002, 0.028)` |

`aspect` is clamped to `[0.25, 4.0]` and `span` to `[0.08, 2400]` to prevent degenerate frustums.

### 3.4 Terrain-Aware Tactical Grid Elevation (`gridElevationY`)

Previously, `atlas-three-runtime.ts` positioned `gridMesh` at a fixed height (`2.2` for `world` scale, `0.72` otherwise), causing grid lines to clip underneath Dornhain hills (peaks up to `28 wu`) and elevated terrain chunks in straight-down views.

```ts
const baseGridY = mapScale === 'world' ? 2.2 : 0.72;
const focusClearance = mapScale === 'world' ? 1.2 : 0.5;
const rawGridY = isTopDown
  ? Math.max(baseGridY, focusElev + focusClearance, maxElev + 0.65)
  : Math.max(baseGridY, focusElev + (mapScale === 'world' ? 0.6 : 0.35));
const gridElevationY = clamp(rawGridY, baseGridY, 120);
```

This keeps the tactical overlay cleanly above peak terrain elevation without floating wildly beyond `120 wu`.

### 3.5 `navRestoreView` Preserving `'ortho-topdown'`

In `src/app/world/atlas/unified/AtlasThreeWorkstation.tsx`, hierarchy/navigation view restoration explicitly preserves `'ortho-topdown'` instead of falling back to `'diorama-oblique'`:

```ts
const targetMode: AtlasThreeCameraMode =
  navRestoreView.mode === 'perspective'
    ? 'perspective'
    : navRestoreView.mode === 'ortho-topdown'
      ? 'ortho-topdown'
      : 'diorama-oblique';
```

Combined with `SWS-05` (`E1`/`E2`), switching between `ortho-topdown`, `diorama-oblique`, and `perspective` preserves `focusWorld`, `yawRad`, and `span` (never resetting `yaw` to `0`).

---

## 4. Single-Scene Parity, AuthZ & Readability Contracts

### 4.1 `evaluateAtlasSatelliteModeParity` Gate (`C-CAM-01`, `SWS-05`, `IV-01`, `IV-02`, `IV-07`)

`evaluateAtlasSatelliteModeParity` verifies every mode transition snapshot (`reference` + `candidates`) and returns `ok: true` if and only if **all six** invariants pass:

1. **Zero canonical drift (`C-CAM-01`):** `deltaCount === 0` (`missingCanonicalIds` and `extraCanonicalIds` both empty).
2. **Single live 3D root (`C-CAM-01`):** `clearRootViolations === 0` (`clearRootCount === 0` across reference and all candidates — no scene teardown/rebuild on mode switch).
3. **Zero GM-only leaks (`IV-07`, `C-SEC-01`):** when `isPlayerView === true`, no feature with `gmOnly === true` appears in any snapshot (`unauthorizedGmLeaks.length === 0`).
4. **Zero suggestive-as-canon promotions (`IV-02`):** no feature whose ID starts with `'scat-'` may carry `authority: 'canonical'` (`nonCanonicalPromotions.length === 0`).
5. **Zero camera drift (`SWS-05` E1/E2):** `|ΔfocusX| <= 0.05`, `|ΔfocusZ| <= 0.05`, `|Δspan| <= 0.05`, and shortest-arc `|ΔyawRad| <= 0.01` (`cameraDriftModes.length === 0`).
6. **True top-down pitch:** every `'ortho-topdown'` snapshot satisfies `|pitchRad - π/2| <= 1e-3` (`topDownPitchViolations.length === 0`).

### 4.2 Readability (`D-READ-01`), Live Continuity (`CE-*`) & Adaptive UI (`AU-*`)

- **`D-READ-01`:** Small landmark buildings (e.g., `g.watch`, size `0.45`) remain `>= 16×16 px` in Z1 Desktop (`1280×800`), and HTML labels/pins must not completely occlude the target.
- **`CE-*` (WebGL Context-Loss Continuity):** `webglcontextlost` sets the non-blocking `[data-atlas-context-lost="true"]` state, pauses rAF rendering, and preserves pure camera/preset state (`mode`, `focusWorld`, `yawRad`, `span`, calibrated preset). `webglcontextrestored` restores GPU resources/textures (`ATL3-M01`) and resumes cleanly in the same camera view without losing `'ortho-topdown'`.
- **`AU-*` (Workstation Surface):**
  - **`AU-BANDS`:** Desktop (`1280×800`), Tablet (`768×1024`), and Phone (`390×844`) with zero horizontal overflow (`AU-01`) and usable canvas area (`AU-06`).
  - **`AU-TOUCH`:** Interactive satellite-view / camera-mode / scale-preset buttons enforce `min-h-11` (`>= 44px` height; icon-only primary controls `min-w-11` / `>= 44px` width).
  - **`AU-CONTENT-WIDTH`:** Main-pane recomposition respects container width (`w-full min-w-0`), including split previews and collapsed sidebars.
  - **`AU-A11Y`:** Keyboard focus ring (Cyan/Teal), `aria-label` / `aria-pressed` states on mode and preset buttons, WCAG AA contrast (`>= 4.5:1` text, `>= 3:1` UI boundaries).

### 4.3 Code Hygiene & Zero Type Escape Hatches

All `ATL3-C01` domain, infrastructure, and UI files MUST maintain zero `as any`, zero `as unknown as`, zero `@ts-ignore`, zero `@ts-expect-error`, zero `@ts-nocheck`, and zero `eslint-disable` comments.

---

## 5. Edge Cases & Fault Handling

| Edge Case | Expected Behavior | Verification Mechanism |
| --- | --- | --- |
| **Uncalibrated world (`metersPerUnit = null` / `0` / `NaN`)** | `resolveAtlasSatelliteSpanForMeters` returns `calibrated: false`, `groundMeters: null`, `fallbackReason: 'uncalibrated'`, safe clamped `fallbackSpanWu` — never invents meters | Pure Node unit self-test + HUD caption check |
| **Invalid target span (`targetGroundMeters <= 0` / `NaN`)** | Returns `calibrated: false`, `groundMeters: null`, `fallbackReason: 'invalid-target'`, safe clamped `fallbackSpanWu` | Pure Node unit self-test |
| **Extreme viewport aspect ratio (`0.25` to `4.0`)** | `resolveAtlasSatelliteRenderProfile` clamps `aspect` to `[0.25, 4.0]` and derives `shadowHalf = hypot(span, span * aspect) * 1.05` capped at `1600` outdoor / `78` indoor | Pure Node boundary test + wide-aspect visual capture |
| **High terrain peaks (`maxElev = 28 wu`, Dornhain hills)** | `gridElevationY >= maxElev + 0.65` (clamped `<= 120`) so tactical grid renders cleanly above terrain instead of clipping underground | Pure Node test + `ortho-topdown` grid-on visual check |
| **Mode switch (`ortho-topdown` ↔ `diorama-oblique` ↔ `perspective`)** | `clearRootCount === 0`, `deltaCount === 0` canonical IDs, preserved `focusWorld`/`yawRad`/`span` (`SWS-05` E1/E2) | `evaluateAtlasSatelliteModeParity` + E2E round-trip |
| **Player view with GM-only features & `scat-*` props** | `gmOnly` features stripped before render; `scat-*` remain `authority: 'suggestive'` | `evaluateAtlasSatelliteModeParity` (`isPlayerView: true`) |
| **WebGL context loss during `ortho-topdown`** | Non-blocking alert, camera view/mode retained across restore, zero uncaught exceptions | Browser E2E context-loss / restore simulation |

---

## 6. Residual Findings & Risks (All Severities)

| Severity | Finding | Status & Disposition |
| --- | --- | --- |
| **Critical** | None | Clear |
| **High** | None remaining after wiring `resolveAtlasSatelliteRenderProfile` into `atlas-three-runtime.ts`, diagonal `shadowHalf` (`shadowCap = 1600`), local terrain sampling for `maxTerrainElevation`, `uTopDown` sync in `atlas-three-multimap.ts`, and `defaultAtlasNavCameraView()` sentinel guard in `AtlasThreeWorkstation.tsx` | Resolved on branch `feat/atl3-c01-synthetic-satellite-view` |
| **Medium** | Real-Host Browser E2E runs as GM/admin; dedicated `isPlayerView` / GM-secret Browser E2E verification, `defaultAtlasNavCameraView` integration round-trip E2E, and container-query narrow-pane chrome tightening remain tracked as follow-ups (covered today by pure domain/self-test contracts and existing G05/H03/ATL4-Q01 AuthZ suites) | Documented residual; non-blocking for single-scene parity |
| **Low** | Headless CI runs under SwiftShader software WebGL; hardware-dependent fill-rate, anisotropic filtering, and real GPU shadow-map timing at `shadowCap = 1600` cannot be benchmarked in CI | Documented under `ADR-ST-11` / `ATL3-Q01` `softwareVsHardwareCaveat`; spot-check on target hardware remains recommended |
| **Low** | `gridElevationY` uses a flat world-aligned plane lifted above `maxElev + 0.65` (capped at `120 wu`), which can show minor parallax against valleys if viewed mid-transition at oblique angles | Expected property of a planar grid; acceptable in straight-down `ortho-topdown` |
| **Low** | `cameraMode` / `hierarchyNav` remain in-memory React state across full `page.reload()`; `navRestoreView` preserves `'ortho-topdown'` during in-app navigation except untouched default `{500,500,530}` sentinel and `mapScale === 'interior'` | Documented intentional scope |
| **Low** | Pre-existing `AtlasNative3dLegacyHost` (`AtlasLite3D` fallback) inherits tiny world-space span (`~4 wu` -> extreme zoom) if switching to `Sparsam` (`lite`) while tightly focused inside a child settlement | Legacy host intentionally untouched until `R05` (`#1270`); `lite` E2E restores overview span `430` |
| **Info** | `ATLAS_PRODUCT_3D_TARGET` stays `'custom-webgl-prototype-runtime'` and legacy `AtlasGL` / `AtlasLite3D` / `AtlasSpatialViewport` remain untouched until dedicated `R05` (`#1270`) retirement; `ADR-ST-10`, `ADR-ST-11`, and `golden-scenes.json` remain unmodified | Intentional milestone boundary (`#1299` isolated from `#1270` retirement) |
