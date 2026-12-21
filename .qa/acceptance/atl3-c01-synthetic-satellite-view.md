# Acceptance — ATL3-C01 Synthetic Satellite Top-Down View (#1299)

<!-- atlas-v2-epic: #1294; slice: ATL3-C01; slug: atl3-c01-synthetic-satellite-view -->

**Design:** [`.qa/design/atl3-c01-synthetic-satellite-view.md`](../design/atl3-c01-synthetic-satellite-view.md) · **V01 Oracle:** [`.qa/fixtures/atl3-v01-visual-contract/golden-scenes.json`](../fixtures/atl3-v01-visual-contract/golden-scenes.json)

## Intent

Deliver a calibrated, high-contrast synthetic satellite top-down view (`ortho-topdown`, `pitchRad = π / 2`) over the **single shared 3D world scene** for `#1299` (`ATL3-C01`), reusing `ATL3-M01` procedural PBR materials (`#1297`, `bcab07753` / PR `#1349`) and `ATL3-G01` geometry/LOD (`#1298`) while keeping `#94` layer boundaries, `SWS-05` camera continuity, `C-CAM-01` scene parity, `IV-07` AuthZ redaction, and `ADR-ST-10` / `ADR-ST-11` / `#1270` non-deletion rules intact.

## Preconditions

- `ATL3-V01` (`#1295`) visual contract and `golden-scenes.json` present on `main`
- `ADR-ST-11` (`#1296`) conditional GO accepted on `main`; `ATLAS_PRODUCT_3D_TARGET` remains `'custom-webgl-prototype-runtime'`
- `ATL3-M01` (`#1297`, commit `bcab07753` / PR `#1349`) procedural PBR material kit merged on `main`
- `ATL3-G01` (`#1298`) procedural geometry & LOD contract present
- Pure domain SoT `src/domains/world/atlas/atlas-satellite-view.ts` (and barrel exports in `src/domains/world/atlas/index.ts`) present on branch `feat/atl3-c01-synthetic-satellite-view`

## Acceptance Criteria

### 1. Architecture & Domain Source of Truth (#94)

- [x] `src/domains/world/atlas/atlas-satellite-view.ts` contains zero React, Three.js, DOM, or Host SDK imports and is re-exported via `src/domains/world/atlas/index.ts`
- [x] `src/infrastructure/world/atlas-three/atlas-three-camera.ts` delegates `buildAtlasThreeFogBand` to `resolveAtlasSatelliteRenderProfile`
- [x] `src/infrastructure/world/atlas-three/atlas-three-runtime.ts` consumes `resolveAtlasSatelliteRenderProfile` for `uTopDown` uniforms, diagonal aspect-aware ortho shadow frustum, and terrain-aware `gridElevationY`
- [x] `src/infrastructure/world/atlas-three/atlas-three-multimap.ts` syncs `uTopDown` in `syncWaterUniforms` (called unconditionally when `worldMaps.length > 0`)
- [x] `src/app/world/atlas/unified/AtlasThreeWorkstation.tsx` preserves `'ortho-topdown'` in `navRestoreView` handling (while guarding untouched default `{500,500,530}` sentinel and non-finite coords)
- [x] Zero `as any`, `as unknown as`, `@ts-ignore`, `@ts-expect-error`, `@ts-nocheck`, or `eslint-disable` introduced in `ATL3-C01` files
- [x] `docs/architecture/ADR-ST-10*`, `docs/architecture/ADR-ST-11*`, `docs/architecture/atlas-v2-architecture.md`, and `.qa/fixtures/atl3-v01-visual-contract/golden-scenes.json` remain unmodified

### 2. Calibrated Multi-Scale Presets & Truthful Fallback (`1000m`, `200m`, `30m`)

- [x] `ATLAS_SATELLITE_CALIBRATED_PRESETS` defines `sat-1000m` (`1000 m`), `sat-200m` (`200 m`), and `sat-30m` (`30 m`) with explicit `fallbackSpanWu` (`500`, `100`, `15`)
- [x] `resolveAtlasSatelliteSpanForMeters` computes `spanWu = clamp(targetGroundMeters / (2 * metersPerUnit), 0.08, 2400)` with `calibrated: true` and `fallbackReason: 'none'` when `metersPerUnit` is finite and `> 0`
- [x] Uncalibrated (`null` / `undefined` / `<= 0` / `NaN`) or invalid target inputs return `calibrated: false`, `groundMeters: null`, and `'uncalibrated'` / `'invalid-target'` — **never inventing meters**
- [ ] Visual A/B captures confirm crisp legibility at `1000m`, `200m`, and `30m` calibrated spans (plus truthful uncalibrated HUD readout when `metersPerUnit` is unset)

### 3. Top-Down Rendering Upgrades (`resolveAtlasSatelliteRenderProfile`)

- [x] **Fog attenuation:** `ortho-topdown` returns `0.015 / d` outdoor and `0.04 / d` indoor (`d = max(80, distance)`), while `diorama-oblique` and `perspective` retain baseline `0.155 / d` outdoor and `0.2 / d` indoor
- [x] **Water / meadow factors:** `waterTopDownFactor` and `meadowTopDownFactor` are `1` in `ortho-topdown` and `0` in oblique/perspective
- [x] **`uTopDown` shader wiring:** `waterMat` and `meadowMat` in `atlas-three-runtime.ts` apply `uTopDown` to suppress horizon tinting and outer-corner distance melt in `ortho-topdown`
- [x] **Aspect-aware ortho shadow frustum contract:** `shadowHalf = clamp(hypot(span, span * aspect) * 1.05, 1.4, shadowCap)` with `shadowCap = 1600` outdoor / `78` indoor, elevation-safe `sunDist` / `shadowFar`, and contract `shadowNormalBias = clamp(shadowHalf * 0.0007, 0.002, 0.028)`
- [x] **Shadow frustum runtime wiring:** `atlas-three-runtime.ts` applies the profile's `shadowHalf`, `sunDist`, `shadowNear`, `shadowFar`, and `shadowNormalBias` so 16:10 / 16:9 / portrait captures show zero unshadowed corner cutoffs
- [x] **Terrain-aware grid elevation contract:** `gridElevationY` clears `max(baseGridY, focusElev + focusClearance, maxElev + 0.65)` clamped to `[baseGridY, 120]` in `ortho-topdown`
- [x] **Grid elevation runtime wiring:** `atlas-three-runtime.ts` caches revision/camera/aspect-keyed focus + corner terrain elevations (`span * max(1, aspect) * 0.5`) and positions `gridMesh.position.y` using `profile.gridElevationY`

### 4. Single-Scene Parity, Camera Continuity & AuthZ / Redaction

- [x] `evaluateAtlasSatelliteModeParity` verifies:
  - `deltaCount === 0` (`missingCanonicalIds` and `extraCanonicalIds` empty) — `C-CAM-01`
  - `clearRootViolations === 0` (`clearRootCount === 0` across all modes) — single 3D scene
  - `unauthorizedGmLeaks.length === 0` when `isPlayerView === true` — `IV-07`, `C-SEC-01`
  - `nonCanonicalPromotions.length === 0` (`scat-*` IDs never marked `authority: 'canonical'`) — `IV-02`
  - `cameraDriftModes.length === 0` (`focusX`, `focusZ`, `span` within `0.05`; shortest-arc `yawRad` within `0.01`) — `SWS-05` (`E1`/`E2`)
  - `topDownPitchViolations.length === 0` (`ortho-topdown` `|pitchRad - π/2| <= 1e-3`)
- [x] Pure Node tests and browser E2E verify live `ortho-topdown` ↔ `diorama-oblique` ↔ `perspective` round-trips preserve `focusWorld`, `yawRad`, `span`, and `clearRootCount === 0` (`e2e/atl3-c01-satellite-view.spec.ts`, 3/3 passed)
- [ ] `navRestoreView` browser round-trip confirms returning to a top-down view stays in `'ortho-topdown'`

### 5. Readability, Live Continuity & Adaptive UI (`D-READ-01`, `CE-*`, `AU-*`)

- [ ] **`D-READ-01`:** Small landmark (`g.watch`, size `0.45`) remains `>= 16×16 px` in Z1 Desktop (`1280×800`) without complete occlusion by HTML pins/labels
- [x] **`CE-*` (WebGL Context-Loss Continuity):** `webglcontextlost` triggers non-blocking `[data-atlas-context-lost="true"]` state while retaining camera mode/view; `webglcontextrestored` recovers rendering in `'ortho-topdown'` without data loss or uncaught errors (`e2e/atl3-c01-satellite-view.spec.ts`, Test 3 passed)
- [x] **`AU-BANDS`, `AU-TOUCH`, `AU-CONTENT-WIDTH`, `AU-A11Y`:** Controls expose `min-h-11 min-w-11` (`>= 44px` touch target), explicit `focus-visible` Cyan ring + Gold active hover, `aria-pressed` state, and zero horizontal overflow across Desktop (`1280×800`), Tablet (`768×1024`), and Phone (`390×844`)

## Contracts Covered

- **`C-CAM-01`:** Identical canonical feature IDs across `ortho-topdown`, `diorama-oblique`, and `perspective` (`deltaCount === 0`, `clearRootCount === 0`)
- **`SWS-05` (`E1`/`E2`):** Shared world camera preserving `focusWorld`, `yawRad`, and `span` across mode switches and `navRestoreView`
- **`IV-01`, `IV-02`, `IV-07`, `IV-09`, `IV-14`, `IV-18`:** Canonical geometry fidelity, non-promoted `scat-*` suggestive props, `isPlayerView` GM-only redaction, atmospheric-only top-down tuning
- **`D-READ-01`:** Small-object screen footprint and non-occluded readability in Z1 Desktop
- **`CE-*`:** Non-blocking WebGL context-loss continuity and restore inside `'ortho-topdown'`
- **`AU-BANDS`, `AU-TOUCH`, `AU-CONTENT-WIDTH`, `AU-A11Y`:** `>= 44px` (`min-h-11`) touch targets, responsive Workstation recomposition, content-width safety, keyboard/ARIA accessibility

## Verification & Acceptance Gate Commands

- **Domain & Integration Self-Tests:**
  - `node --test scripts/atl3-c01-satellite-view.self-test.mjs`
  - `node --test scripts/atl3-m01-procedural-pbr.self-test.mjs`
  - `node --test scripts/atl3-v01-visual-contract.self-test.mjs`
  - `node --test scripts/atl2-h02-docs-sync.self-test.mjs`
  - `node --test scripts/sws-renderer-input-history.self-test.mjs`
  - `node --test scripts/atlas-world-scene-plan.self-test.mjs`
- **Architecture & Quality Gates:**
  - `npm run test-gate` (includes `architecture-boundary-check`)
  - `npm run typecheck` and `npm run lint`
- **Host-Backed Browser E2E:**
  - `node scripts/browser-e2e-with-host.mjs e2e/atl3-c01-satellite-view.spec.ts`
  - `node scripts/browser-e2e-with-host.mjs e2e/atl3-m01-procedural-pbr.spec.ts`

## All-Severity Residuals & Risks

| Severity | Finding | Status / Rationale |
| --- | --- | --- |
| **Critical** | None | Clear |
| **High** | None remaining after runtime wiring, diagonal `shadowHalf` (`shadowCap = 1600`), real focus+corner terrain sampling, `uTopDown` sync, and `defaultAtlasNavCameraView()` sentinel guard | Resolved on branch `feat/atl3-c01-synthetic-satellite-view` |
| **Medium** | Real-Host `e2e/atl3-c01-satellite-view.spec.ts` exercises GM/admin session; dedicated `isPlayerView` / GM-secret browser assertion and container-query narrow-pane chrome tightening remain tracked follow-ups (domain/self-test contracts + G05/H03/ATL4-Q01 cover AuthZ) | Documented residual |
| **Low** | Headless Chromium CI runs on SwiftShader software WebGL; physical GPU timing for `shadowCap = 1600` ortho shadow maps and anisotropic filtering requires real hardware spot-checks | Covered by `ADR-ST-11` / `ATL3-Q01` `softwareVsHardwareCaveat` |
| **Low** | Flat elevated tactical grid plane (`gridElevationY`, capped at `120 wu`) avoids terrain clipping in `ortho-topdown` but can show minor parallax against low valleys if inspected mid-transition at oblique angles | Acceptable for planar tactical overlays; clamped lower in oblique/perspective modes |
| **Low** | Full `page.reload()` resets ephemeral React `cameraMode` / `hierarchyNav` state (`navRestoreView` preserves `'ortho-topdown'` on in-app navigation) | Documented intentional scope |
| **Low** | Pre-existing `AtlasNative3dLegacyHost` (`AtlasLite3D` fallback) inherits tiny world-space span (`~4 wu`) when switching to `Sparsam` (`lite`) while tightly focused inside a child settlement | Legacy host intentionally untouched until `R05` (`#1270`); `lite` E2E restores overview span `430` |
| **Info** | `ATLAS_PRODUCT_3D_TARGET` stays `'custom-webgl-prototype-runtime'` and legacy `AtlasGL` / `AtlasLite3D` / `AtlasSpatialViewport` remain intact until separate `R05` (`#1270`) retirement PR | Intentional boundary preserved by `#1299` |
