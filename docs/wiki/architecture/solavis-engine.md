---
title: Solavis Engine (Web 3D Core)
updated: 2026-12-27
status: active
sources:
  - docs/architecture/solavis-engine.md
  - src/infrastructure/solavis-engine/index.ts
  - scripts/architecture-boundary-check.mjs
  - scripts/solavis-01-engine.self-test.mjs
  - scripts/solavis-02-audio.self-test.mjs
  - scripts/solavis-03-stage-director.self-test.mjs
  - scripts/solavis-04-actors-lod-vfx.self-test.mjs
  - scripts/solavis-05-hair-shading-msaa-lod.self-test.mjs
  - scripts/solavis-06-soft-toon-outline.self-test.mjs
  - Issue #1461
  - Issue #1462
  - Issue #1464
  - Issue #1465
---

# Solavis Engine (`src/infrastructure/solavis-engine/`)

> Canonical architecture contract: [`docs/architecture/solavis-engine.md`](../../architecture/solavis-engine.md).

`Solavis Engine` (*Solanum* + *Vis*) is SagaTree's shared, zero-React Web 3D core over Three.js `0.186.1`, sitting alongside **SagaTree Studio** (App/UI) and **SagaTree Core** (Rules).

## Modules (`index.ts` barrel only)
- `engine.ts` — Sole `THREE.WebGLRenderer` owner (`SolavisEngine`, `createSolavisRenderer`, ACES Filmic, sRGB, DPR cap, context-loss hooks, idempotent `dispose()`).
- `quality.ts` — Unified `high` / `balanced` / `lite` (`Hoch` / `Ausgewogen` / `Sparsam`) profiles, software WebGL (`SwiftShader`/`llvmpipe`) detection, and reduced-motion guard.
- `ibl.ts` — Sole `THREE.PMREMGenerator` owner (equirectangular conversion, CC0 HDRI async loader with offline fallback disposal, `SolavisSceneIblCache`, neutral studio IBL helper).
- `postfx.ts` — Sole `EffectComposer` owner (`SolavisPostFxPipeline`, `resolveSolavisPostFxSamples`: `RenderPass` + `UnrealBloomPass` + `OutputPass`, integer physical sizing, `WebGL2` `EXT_color_buffer_float` MSAA `min(4, MAX_SAMPLES, RGBA16F)` on `high`/`balanced`, `0` on `lite`/WebGL1/software WebGL/`OculusBrowser`, post-render `gl.getError()` & MSAA-before-GTAO fallback, `preserveRendererInfo` option).
- `hair-material.ts` — Reusable stylized hair/beard/eyebrow factory (`createSolavisHairMaterial`, `updateSolavisHairMaterial`, `upgradeObject3DHairMaterials`, `disposeSolavisHairMaterial`, `getSolavisHairMaterialHandle`): `opaque` or `alphaHash` (`alphaTest = 0`), skinned Kajiya-Kay-like anisotropic highlight band with `NaN` guards, top-rooted polarity AO, optional Soft-Toon & rim sync, automatic `alphaHash` outline exclusion, `.clone()` safety, borrowed PBR maps untouched via `ownsTextures: false` (honored by `pbr.ts`).
- `soft-toon.ts` — `palworld-overwatch-soft-real` Soft-Toon shading (`applySolavisSoftToonShading`, `updateSolavisSoftToonShading`, `disposeSolavisSoftToonShading`, `getSolavisSoftToonHandle`, `SOLAVIS_SOFT_TOON_CACHE_KEY`, `SolavisSoftToonUpdatePatch`): `skin`/`garment`/`hair`/`metal` presets, linear-space calibrated warm shadow tint & soft terminator, non-metal/lit-gated specular sheen, view-space mood rim light (`daylight`, `tavern`, `cyberpunk_neon`), collision-safe chained `onBeforeCompile`/`customProgramCacheKey`, skips `solavisHair`, `.clone()` safe, LIFO-safe dispose, live `soft-toon` ↔ `pbr` toggle with zero texture loss.
- `outline.ts` — `SolavisSilhouetteOutlineController` & `isSolavisOutlineExcludedMesh`: fine `BackSide` inverted-hull outline (`#241A18`, distance-clamped width) sharing exact `SkinnedMesh` skeleton, `bindMode`/`bindMatrix`, `layers.mask` & `morphTargetInfluences`, excluding eyes/lashes/alpha/`alphaMap`/`floor`/`ring`/`shadow`/`vfx`/gizmos/`InstancedMesh`/`BatchedMesh`/missing-`normal` geometries, re-checking exclusions in `update()`, `0` extra draw calls on `lite`, `detach(root)` + idempotent `dispose()` (call before `disposeSolavisObject3DGpuResources`; `GTAOPass` override ignores custom extrusion/`alphaHash`).
- `pbr.ts` — `SolavisTextureCache`, `disposeSolavisObject3DGpuResources`, `normalizeSolavisImportedMaterials`, PBR ↔ MToon snapshot/restore helpers.
- `audio-presets.ts` — 4-layer budget (`1` base + `0–2` env + `0–1` focal), 4 room acoustics presets (`open_sky`, `wood_tavern`, `stone_crypt`, `cyber_hall`), deterministic offline IR & 10 procedural generators (`0 KB` CDN).
- `audio.ts` — `SolavisAudio`: sole owned Web Audio `AudioContext` / `createPositionalBus()` owner (lazy unlock), HRTF/`equalpower` panning, lowpass occlusion via real Web Audio ramps, LiveKit voice-activity ducking (`4–6 dB`), autoplay unlock, visibility mute, idempotent `dispose()`.
- `moods.ts` — `SolavisMoodController` & 5 synchronized presets (`day`, `tavern`, `storm`, `crypt`, `combat_alarm`) crossfading lighting/IBL/fog/PostFX + `SolavisAudio` within `<= 900 ms`.
- `director.ts` — `SolavisDirector` & 5 camera presets (`establishing`, `speaker_closeup`, `over_the_shoulder`, `reveal_zoom`, `overview`), hard auto-reframe throttle (`<= 1 / 4000 ms`), speech lock, manual override (`IV-08`), `prefersReducedMotion` instant cut.
- `stage.ts` — `SolavisStage` Dual-Output (`preview` vs `program`), Fog of Imagination & Progressive Reveals `L0`–`L5` (`<= 900 ms`, `IV-12`), focus budget `1` primary + `2` secondary (`IV-06`), fail-closed `IV-07` secret stripping across GM Screen, `DirectorControlRoomScreen`, `PlayerLiveScreen`, and `ViewerLiveScreen`.
- `actors.ts` — `SolavisSocialGazeController`, `SolavisAudioLipSyncController` (yields to LiveAct webcam), `resolveSolavisSecondaryMotionEnabled`, `solveSolavisTwoBoneIk`, and unified `SolavisActorRigController` (`pc` / `npc` / `creature`).
- `character-lod.ts` — `SolavisCharacterLodManager` (`LOD0` / `LOD1` / `LOD2`, `evaluateForCamera` + `computeSolavisActorCameraMetrics` with FOV/`actorHeightM` scaling, `NaN` fail-safe to `LOD2`, hysteresis, speaker/focus boost, quality caps `high: 4`, `balanced: 2`, `lite: 1`, shared-material ref-counting, `LOD2 -> LOD1` roughness restore & `reapplyRoot`).
- `telemetry.ts` — `SolavisFrameTelemetry` ring buffer (skips non-positive/`NaN` frame times, drift-free `avgFrameTimeMs`, `fps`, `maxFrameTimeMs`, `triangles`, `drawCalls`, `textures`, `geometries`, `activeSamples`; requires `preserveRendererInfo: true` on PostFX pipelines).
- `vfx-pool.ts` — Fixed-capacity `SolavisVfxPool` (`high: 192`, `balanced: 96`, `lite: 0`; `maxActiveEvents: 24`), `mapSagaTreeCoreOutcomeToVfx`, `#21` fracture hook, disabled in `lite` & `prefersReducedMotion`, idempotent `dispose()`.

## Mandatory Extension Rule
All future 3D rendering, lighting/IBL, PostFX, audio, stage/director, mood, character-LOD, and VFX capabilities across Atlas, Character, Live Table, Items, and Dungeons **MUST** extend `src/infrastructure/solavis-engine/` and be consumed solely via `src/infrastructure/solavis-engine/index.ts`. Parallel stacks outside Solavis are forbidden and fail `npm run test-gate`.

## Enforcement
`scripts/architecture-boundary-check.mjs` (`checkSolavisEngineBoundaries`) runs inside `npm run test-gate` and fails on:
1. Raw `new WebGLRenderer` / `new PMREMGenerator` / `new EffectComposer` / `new UnrealBloomPass` / `new GTAOPass` / `new AudioListener` / `new PositionalAudio` outside `src/infrastructure/solavis-engine/`.
2. `new AudioContext` / `new webkitAudioContext` (or `window`/`globalThis` constructor references) outside `src/infrastructure/solavis-engine/` except the explicit legacy allowlist (`src/app/session/hooks/useLobbyMediaPreview.ts`, `src/app/character/liveact/liveact-calibration-cues.ts`).
3. Private sub-imports into `solavis-engine/*` instead of the barrel.
4. React / `src/app/**` / `server/**` imports inside `src/infrastructure/solavis-engine/`.

## Roadmap Sequence
- `#1461` (`SOLAVIS-01`): Core 3D engine & governance consolidation (merged in PR `#1468`, `1f1ca7dcd`).
- `#1462` (`SOLAVIS-02`): `SolavisAudio` (4-layer §13/`IV-16` mixer, HRTF, occlusion, reverb, LiveKit ducking — merged in PR `#1471`, `57caeb6bc`).
- `#1464` (`SOLAVIS-03`): Stage, live director, moods & Fog of Imagination reveals in GM Screen / Director Control Room / Program output (merged in PR `#1474`, `0c1bdc4b0`).
- `#1465` (`SOLAVIS-04`): Actors, social gaze, audio lip-sync fallback, 3-tier character LOD & pooled VFX (merged in PR `#1478`, `8376d2d86`).
- `SOLAVIS-05`: MSAA PostFX (`WebGL2` `min(4, MAX_SAMPLES)` / fallback `0`), stylized hair/beard/eyebrow material factory, live camera-distance/screen-size LOD, and frame/GPU telemetry (merged in PR `#1481`, `f4a042793`).
- `SOLAVIS-06`: `palworld-overwatch-soft-real` Soft-Toon shading (`soft-toon.ts`), `SkinnedMesh` + morph-target silhouette outline (`outline.ts`), and `hair-material.ts` soft-toon/outline alignment (branch `feat/solavis-06-soft-toon-and-silhouette-outline`).
