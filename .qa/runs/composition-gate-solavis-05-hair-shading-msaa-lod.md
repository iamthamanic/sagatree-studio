# Composition Gate — solavis-05-hair-shading-msaa-lod

- HEAD_SHA: d1f5ec9911a1b44e8385ff1382d335e261eed9ab
- BASE_SHA: 88faea0eabc636ad205891b2c37463242dce7009
- Date: 2026-12-27
- Verdict: CLEAR
- Acceptance tier: UNIT_SELF_TEST_AND_BOUNDARY_GATES
- Deferred integration: Character/Atlas runtime adoption of `createSolavisHairMaterial`, `evaluateForCamera`, `SolavisFrameTelemetry`, and explicit `qualityTier` forwarding into `SolavisPostFxPipeline.sync(...)` is intentionally deferred per exclusive-scope task contract (`src/app/character/**`, `src/infrastructure/character/**`, `public/assets/avatars/**`, `src/app/world/atlas/**`, and `src/infrastructure/world/**` remain untouched in this PR).

## Event
A Solavis Engine caller enables PostFX across WebGL2/WebGL1/software-WebGL hardware, creates or updates stylized hair/beard/eyebrow materials (`opaque` or `alpha-hash`), updates actor LOD tiers from live camera position/FOV/height, or records frame & GPU telemetry across low-end hardware.

## Hop chain
`src/infrastructure/solavis-engine/{postfx,hair-material,character-lod,telemetry,pbr}.ts` (zero React/`src/app`/`server` imports, zero loose typing / `!` assertions, `< 800` LOC each) → barrel `src/infrastructure/solavis-engine/index.ts` → existing PostFX consumers (`CharacterStudioPostFx`, `AtlasThreePostFx`, backward-compatible optional `qualityTier`) + enforcement (`scripts/architecture-boundary-check.mjs`, `scripts/solavis-05-hair-shading-msaa-lod.self-test.mjs`, `scripts/test-gate.mjs`, `scripts/stack-migration-prep-check.mjs`).

## Simulations
| Case | Intended | Composed | Result |
|------|----------|----------|--------|
| WebGL2 / WebGL1 / Software / `lite` MSAA | `high`/`balanced` on WebGL2 with `EXT_color_buffer_float` select `min(4, MAX_SAMPLES, RGBA16F)`; `lite`, WebGL1, software WebGL, missing extension, and `OculusBrowser` select `0`; runtime `gl.getError()` falls back to `0` before disabling GTAO. | Verified in `solavis-05-hair-shading-msaa-lod.self-test.mjs` Groups 1 & 2 (`maxSamples=8 -> 4`, `maxSamples=2 -> 2`, `internalFormat=[1,2] -> 2`, `noExt -> 0`, `lite -> 0`, `WebGL1 -> 0`, `glError 0x0502 -> 0`, context-loss/restore & double `dispose()`). | pass |
| Stylized hair/beard/eyebrow material lifecycle | `opaque` & `alpha-hash` (`alphaTest = 0`), real Three.js `0.186.1` `ShaderLib.physical` anchors, skinned strand axis, `NaN` guards, top-rooted polarity AO, `.clone()` safety, shared-material deduplication, borrowed PBR maps never disposed (incl. `pbr.ts`). | Verified in `solavis-05-hair-shading-msaa-lod.self-test.mjs` Group 3 (`mapDisposes === 0` after `disposeSolavisObject3DGpuResources` and double `disposeSolavisHairMaterial`). | pass |
| Camera-distance, FOV & `actorHeightM` LOD | Live `evaluateForCamera` scales effective distance by FOV and `actorHeightM`, fails safe on `NaN` to `LOD2`, prevents `LOD2` from degrading shared `LOD0` materials, restores roughness on `LOD2 -> LOD1`, caps `lite` `LOD0` at `1`, and restores all roots on `dispose()`. | Verified in `solavis-05-hair-shading-msaa-lod.self-test.mjs` Group 4 (`dragonMetrics < humanMetrics`, `sharedMat.envMapIntensity === 1.0`, `soloMat.roughness === 0.3`). | pass |
| Telemetry ring buffer & boundaries | `SolavisFrameTelemetry` guards `NaN` `windowSize` and non-positive/`NaN` `frameTimeMs`, computes drift-free averages across 5,000 frames, resets cleanly; all Solavis modules stay `< 800` LOC with zero forbidden imports or escape hatches. | Verified in `solavis-05-hair-shading-msaa-lod.self-test.mjs` Groups 5 & 6, `npm run checks`, `npm run check:stack-migration-prep`, and `npm run test-gate` (`890` assets `uncleared=0`, `critical=0`, `high=0`). | pass |
