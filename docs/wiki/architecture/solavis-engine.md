---
title: Solavis Engine (Web 3D Core)
updated: 2026-12-31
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
  - scripts/solavis-07-graphics-building-blocks.self-test.mjs
  - scripts/solavis-07-world-core.self-test.mjs
  - scripts/solavis-cloth-physics.self-test.mjs
  - scripts/cc-13-ultra-fit-and-cloth-slice2.self-test.mjs
  - scripts/cc-14-ultra-morph-phase1.self-test.mjs
  - Issue #1461
  - Issue #1462
  - Issue #1464
  - Issue #1465
  - Issue #1498
  - Issue #1588
  - Issue #1592
  - Issue #1593
---

# Solavis Engine (`src/infrastructure/solavis-engine/`)

> Canonical architecture contract: [`docs/architecture/solavis-engine.md`](../../architecture/solavis-engine.md).

`Solavis Engine` (*Solanum* + *Vis*) is SagaTree's shared, zero-React Web 3D core over Three.js `0.186.1`, sitting alongside **SagaTree Studio** (App/UI) and **SagaTree Core** (Rules).

## Modules (`index.ts` barrel only)
- `engine.ts` — Sole `THREE.WebGLRenderer` owner (`SolavisEngine`, `createSolavisRenderer`, ACES Filmic, sRGB, DPR cap, context-loss hooks, idempotent `dispose()`).
- `quality.ts` — Unified `high` / `balanced` / `lite` (`Hoch` / `Ausgewogen` / `Sparsam`) profiles, software WebGL (`SwiftShader`/`llvmpipe`) detection, and reduced-motion guard.
- `ibl.ts` — Sole `THREE.PMREMGenerator` owner (`createSolavisEquirectangularEnvTarget`, `computeSolavisGroundBounceColor`, `createSolavisGroundBounceEnvTarget`, `createSolavisGroundBounceEnvMap`, CC0 HDRI async loader with biome/time-of-day ground-bounce fallback disposal, `SolavisSceneIblCache`, neutral studio IBL helper).
- `postfx.ts` — Sole `EffectComposer` owner (`SolavisPostFxPipeline`, `resolveSolavisPostFxSamples`: `RenderPass` + optional `GTAOPass` (`halfRes?: boolean`, single-resize) + `UnrealBloomPass` + optional pre-`OutputPass` grading + `OutputPass` + auto post-`OutputPass` `FXAA` fallback when `high`/`balanced` & `samples === 0`, integer physical sizing, `WebGL2` `EXT_color_buffer_float` MSAA `min(4, MAX_SAMPLES, RGBA16F)` on `high`/`balanced`, `0` on `lite`/WebGL1/software WebGL/`OculusBrowser`, queue-drained post-render `gl.getError()` & MSAA-before-GTAO fallback, `preserveRendererInfo` option).
- `postfx-grading.ts` — Linear-HDR `ShaderPass` (`contrast`, `saturation`, `warmth`, `exposureBias`, `shadowLift`, optional edge-only `tiltShiftStrength`, GLSL-ES-1/3-safe sanitize, default `enabled: false` → `0` extra pass) + `FXAAShader` fallback helper.
- `dynamic-resolution.ts` — `SolavisDynamicResolutionController`: true consecutive-frame & cooldown-gated DPR scaler (`max(0.5, maxPixelRatio * minScale)` .. profile `maxPixelRatio`, inactive on software WebGL; callers invoke `postfx.sync()` after DPR changes).
- `shadows.ts` — `SolavisCsmController` over native `three/addons/csm/CSM.js` (`3` cascades `high`, `2` `balanced`, `fade = true`, surgical `NUM_DIR_LIGHTS` splice preserving `dfg`/`multiScatteringCompensation`/`iridescenceF0Dielectric`, zenith-tilt & `margin` NaN guards, texel-snapped `1`-light follow-shadow fallback on `lite`/software/ortho, ref-counted `ShaderChunk` restore, collision-safe chaining: `soft-toon` → `cloud-shadows` → `CSM`).
- `cloud-shadows.ts` — Deterministic periodic, tileable fBm `DataTexture` (`0` bytes in repo, `Math.imul` hash) + `SolavisCloudShadowController` (default `intensity = 0`, wrapped advection, guarded `pow`, `InstancedMesh`/`BatchedMesh` support).
- `impostor.ts` + `impostor-shaders.ts` — `SolavisOctahedralImpostorBuilder` (upper-hemisphere incl. zenith `(0, 1, 0)`, `LinearSRGBColorSpace` albedo & linear normal clear, DPR-safe `target.viewport`/`scissor`, full state & child-index restore) + `createSolavisImpostorMaterial` / `createSolavisImpostorInstancedMesh` (`1` draw call per tree type, 3-tap barycentric blend with per-cell normal bases, `uCellHalfTexel` clamp, `sunDirection = -lightDirection`, tonemapping/colorspace includes, `mesh.dispose()`).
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
- `cloth-capsule-colliders.ts` — Zero-alloc humanoid capsule collider rig (`SolavisClothCapsuleRig`, `SOLAVIS_HUMANOID_CLOTH_CAPSULE_SPECS`, 13 stature-scaled capsules spanning 15 named bones of the 55-bone VRM-1.0 rig incl. knee spheres, `projectPointOutsideCapsule`, `computeCapsulePenetrationDepth`) for `#1588`.
- `cloth-xpbd-topology.ts` — Internal reduced handle-cage & constraint builder (`buildSolavisClothHandleTopology`, `sanitizeMaxSimHandles`, position welding for UV seams, boundary-pin-inclusive top-3 transfer, dynamic `edgeKey` stride) for `#1588`.
- `cloth-xpbd-solver.ts` — Hybrid Anim-Mesh + XPBD Handle-Cage cloth solver (`SolavisHybridClothSolver`, `extractSolavisClothMaxDistanceMask` accepting both `_SAGATREE_CLOTH_MAXDIST` and lowercase `_sagatree_cloth_maxdist` post-`GLTFLoader`, `resolveSolavisClothTierMode`, `Max Distance = 0` exact `0 mm` drift, O(1) Backstop sphere, Distance/Bending/Tether constraints, Anim Drive, `SkinnedMesh` bindMatrix/world-to-local displacement & normal skinning, teleport reset, `high`/`balanced` XPBD vs `lite` spring + `VRMSpringBone` hook vs `frozen` reduced-motion) for `#1588`.
- `layered-garment-hide-mask.ts` — `SolavisLayeredGarmentHideMaskController` (`#1592`): uniform 3D spatial hash grid (`0.03 m`) + Möller–Trumbore ray-triangle occlusion hiding covered lower-layer garment triangles (`outerwear -> top`, `boots -> bottom`, `gloves -> top/outerwear`) with lossless `originalIndex` restore and LRU caching.
- `postfx-emissive-bloom.ts` — Selective emissive-only bloom helper wired into `postfx.ts` (`selectiveEmissiveOnly?: boolean`, enabled in `character-studio-postfx.ts`, `#1592`): zero-HDR fast path disables bloom completely; active-HDR path renders into a half-res `HalfFloatType` buffer with `scene.environment = null`, all `THREE.Light` intensities zeroed, and `solavisHair` Kajiya-Kay/rim/soft-toon uniforms zeroed in `try/finally` so only real `emissive > 1.0` blooms (never hair specular, skin, eyes, or metal).
- `character-lod.ts` — `SolavisCharacterLodManager` (`LOD0` / `LOD1` / `LOD2`, `evaluateForCamera` + `computeSolavisActorCameraMetrics` with FOV/`actorHeightM` scaling, `NaN` fail-safe to `LOD2`, hysteresis, speaker/focus boost, quality caps `high: 4`, `balanced: 2`, `lite: 1`, shared-material ref-counting, `LOD2 -> LOD1` roughness restore & `reapplyRoot`).
- `telemetry.ts` — `SolavisFrameTelemetry` ring buffer (skips non-positive/`NaN` frame times, drift-free `avgFrameTimeMs`, `fps`, `maxFrameTimeMs`, `triangles`, `drawCalls`, `textures`, `geometries`, `activeSamples`; requires `preserveRendererInfo: true` on PostFX pipelines).
- `vfx-pool.ts` — Fixed-capacity `SolavisVfxPool` (`high: 192`, `balanced: 96`, `lite: 0`; `maxActiveEvents: 24`), `mapSagaTreeCoreOutcomeToVfx`, `#21` fracture hook, disabled in `lite` & `prefersReducedMotion`, idempotent `dispose()`.
- `world-roads.ts` — Terrain-conforming overland road ribbons, sloped dry-bank stone arch bridges with deep vertical piers, subdivided farmland patches, and instanced edge shrubs (PR `#1496`).
- `world-impostor-forest.ts` — `"The Bubble"` continental impostor forests (`high: 18000`, `balanced: 11000`, `lite: 4200`), crossed 2-plane clusters, sRGB bled canopy silhouette texture, upward-biased normals, dither fade, `rebuild()` & idempotent `dispose()` (live `terrainRevKey` resampling is orchestrated in `atlas-three-terra-cona-world-foliage.ts`; PR `#1503`).
- `world-focus-rug.ts` — `"Focus Rug"` near-zoom 3-plane grass tufts (`high: 2400`, `balanced: 1200`, `lite: 0`, `SOLAVIS_FOCUS_RUG_MAX_SPAN = 165`, `span < 165 wu`, `prefersReducedMotion` wind gate; edge shrubs live in `world-roads.ts`; active wind-frame scheduling runs via `atlas-three-terra-cona-world-foliage.ts` `hasActiveWindAnimation()` → `atlas-three-runtime-fx.ts` `hasActiveAnimatedFoliage()` → `atlas-three-runtime-loop.ts` `needsFullRate`; PR `#1503`).
- `world-atmosphere.ts` — `computeSolavisWorldAerialPerspective` (returns `{ fogDensityBoost: 0, horizonBlend: 0, aerialStrength: 0, tintHex }` in political/top-down/indoor views, oblique depth boost) (PR `#1503`).
- `world-terrain-scree.ts` — Reusable GLSL mid-slope scree transition helpers (`solavisComputeScreeBand`, `solavisBlendScree`), zero extra `sampler2D` bindings (PR `#1503`).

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
- `SOLAVIS-06`: `palworld-overwatch-soft-real` Soft-Toon shading (`soft-toon.ts`), `SkinnedMesh` + morph-target silhouette outline (`outline.ts`), and `hair-material.ts` soft-toon/outline alignment (merged in PR `#1484`, `62b2c7fd1`).
- `SOLAVIS-07`: Linear-HDR color-grading + diorama tilt-shift, automatic `FXAA` fallback, half-res `GTAOPass`, dynamic resolution scaler, native `CSM` + texel-snapped follow-shadow, procedural cloud shadows & hemispherical octahedral tree impostors for `#1498` (merged in PR `#1499`, `9726e4a11`).
- `SOLAVIS-07 World Core`: Continental impostor forests (`"The Bubble"`), near-zoom `Focus Rug`, biome/ocean ground-bounce IBL fallback, oblique aerial perspective, terrain scree GLSL helper, live-terrain impostor resampling, forest-bubble roadside outlier exclusion & active wind animation gating (merged in PR `#1503`, `e880756db`).
- `#1588` (`CC-12 Slice 1`): Hybrid XPBD cloth solver (`cloth-xpbd-solver.ts`) + 55-bone humanoid capsule collider rig (`cloth-capsule-colliders.ts`), `Max Distance` handle-cage (`0 mm` drift on pinned verts), Backstop/Tether/Anim Drive, `lite` `VRMSpringBone` tier fallback & reduced-motion freeze (verified in `scripts/solavis-cloth-physics.self-test.mjs`).
- `#1592` / `#1588` (`CC-13 Ultra Fit` + `CC-12 Slice 2`): Live `AvatarClothPhysicsRuntime` wiring over `SolavisHybridClothSolver` + 55-bone `SolavisClothCapsuleRig` (`high=0.669ms <= 3.5ms`, `lite=0.434ms <= 0.8ms`, reduced-motion frozen), `SolavisLayeredGarmentHideMaskController` (`layered-garment-hide-mask.ts`), and strict `selectiveEmissiveOnly` bloom (`postfx-emissive-bloom.ts`, matte showcase material caps) verified in `scripts/cc-13-ultra-fit-and-cloth-slice2.self-test.mjs`.
- `#1593` (`CC-14 Ultra Morph Phase 1`): `hero-face-transfer-math.ts` + `hero-face-transfer.ts` (`SolavisHeroFaceController` v2): synchronous dual-32-bit `computeMeshTopologyHash` fail-closed guard, `setDetailStrength(0..1)` (`"Individuelle Form"` UI slider), synchronized `companionDeltas` (`Lips`, `Eyelashes`, `Teeth`, `Tongue`, `Orc_Tusks`), `eyeOffsets` (`Eye_Left`/`Eye_Right` + `leftEye`/`rightEye` bone rest offsets), and k-NN (`k=4`) transfer onto mounted `cc03-eyebrows-*` roots verified in `scripts/cc-14-ultra-morph-phase1.self-test.mjs`.
