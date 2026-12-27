# Solavis Engine — Shared Web 3D Core Architecture Contract

> **Origin:** *Solanum* (botanical genus of the potato) + *Vis* (power/energy) — maximum Web 3D fidelity scaled cleanly down to low-end hardware (`Sparsam`).
> **Tracking:** [`#1461`](https://github.com/iamthamanic/sagatree-studio/issues/1461) (`SOLAVIS-01`), [`#1462`](https://github.com/iamthamanic/sagatree-studio/issues/1462) (`SOLAVIS-02` Audio), [`#1464`](https://github.com/iamthamanic/sagatree-studio/issues/1464) (`SOLAVIS-03` Stage/Director/Moods), [`#1465`](https://github.com/iamthamanic/sagatree-studio/issues/1465) (`SOLAVIS-04` Actors/LOD/VFX), `SOLAVIS-05` (PR `#1481`), `SOLAVIS-06` (Soft-Toon shading & skinned/morph silhouette outline), [`#1429`](https://github.com/iamthamanic/sagatree-studio/issues/1429) (Visual Effects checklist).

## 1. Three-Layer Product Architecture

| Layer | Name | Responsibility |
| --- | --- | --- |
| **Platform / App** | **SagaTree Studio** | UI, Sessions, Lore, Quests, Multiplayer (React + Tailwind + Radix) |
| **Rules & Domain Kernel** | **SagaTree Core** | Deterministic rules (SagaTree Core, SRD 5.2, dice, combat) |
| **3D & Audio-Visual Core** | **Solavis Engine** | Shared Three.js renderer, quality tiers, IBL, PostFX, PBR cache, and subsequent 3D audio/stage/actor modules |

Voice/video transport (`LiveKit`) remains strictly outside Solavis Engine (`src/infrastructure/session/media/livekit-media-plane-adapter.ts`) so WebGL loss or canvas unmounts never drop an active call.

## 2. Public Boundary & Modules (`src/infrastructure/solavis-engine/`)

- **Zero React / Zero `src/app/**` / Zero `server/**` imports.**
- **Public barrel only:** External callers must import from `src/infrastructure/solavis-engine` (`index.ts`).
- **Machine enforcement:** `scripts/architecture-boundary-check.mjs` blocks raw `new THREE.WebGLRenderer`, `new THREE.PMREMGenerator`, `new EffectComposer`, `new THREE.AudioListener`, or `new THREE.PositionalAudio` outside `src/infrastructure/solavis-engine/`, private sub-imports into `solavis-engine/*`, and forbidden React/app/server imports inside it.

| Module | Public API | Responsibility |
| --- | --- | --- |
| `index.ts` | Barrel re-export | Single public entrypoint for future standalone package extraction |
| `engine.ts` | `SolavisEngine`, `createSolavisRenderer`, `stepSolavisClampedDelta`, `SolavisEngineConfig` | Single `THREE.WebGLRenderer` factory (`SRGBColorSpace`, `ACESFilmicToneMapping`, shadows, DPR cap, software-WebGL shadow/DPR guard & idle frame pacer, delta substepper, context-loss lifecycle, idempotent `dispose()`) |
| `quality.ts` | `SolavisQualityTier`, `SOLAVIS_QUALITY_PROFILES`, `detectSoftwareWebGlRenderer`, `detectPrefersReducedMotion`, `resolveSolavisQualityTier`, `getSolavisQualityProfile` | Unified `high` / `balanced` / `lite` (`Hoch` / `Ausgewogen` / `Sparsam`) profiles & software WebGL / reduced-motion guards |
| `ibl.ts` | `createSolavisEquirectangularEnvMap`, `createSolavisHdriIblController`, `SolavisSceneIblCache`, `createSolavisNeutralStudioIbl` | Single `THREE.PMREMGenerator` owner, offline CC0 HDRI upgrade with fallback disposal, cached studio softbox PMREM targets, neutral studio handle with context restore |
| `postfx.ts` | `SolavisPostFxPipeline`, `resolveSolavisPostFxSamples`, `SolavisBloomParams`, `SolavisContactAoParams`, `SolavisPostFxOptions` | Single `EffectComposer` + `RenderPass` + `UnrealBloomPass` + `OutputPass` pipeline (integer physical sizing, `WebGL2` `EXT_color_buffer_float` MSAA `min(4, MAX_SAMPLES, RGBA16F)` on `high`/`balanced`, `0` on `lite`/WebGL1/software WebGL/`OculusBrowser`, post-render `gl.getError()` & MSAA-before-GTAO fallback, `preserveRendererInfo` option, clean bypass/dispose) |
| `hair-material.ts` | `createSolavisHairMaterial`, `updateSolavisHairMaterial`, `upgradeObject3DHairMaterials`, `disposeSolavisHairMaterial`, `getSolavisHairMaterialHandle`, `SolavisHairSlot`, `SolavisHairAlphaMode`, `SolavisHairRootPolarity`, `SolavisHairSoftToonOptions` | Reusable stylized hair/beard/eyebrow `MeshStandardMaterial` factory (`opaque` or dithered `alphaHash` with `alphaTest = 0`, skinned Kajiya-Kay-like anisotropic highlight band with `NaN` guards, top-rooted polarity AO, optional Soft-Toon curve & mood rim sync, automatic outline exclusion for `alphaHash`, `.clone()` safety, borrowed PBR maps untouched via `ownsTextures: false`) |
| `soft-toon.ts` | `applySolavisSoftToonShading`, `updateSolavisSoftToonShading`, `disposeSolavisSoftToonShading`, `getSolavisSoftToonHandle`, `SOLAVIS_SOFT_TOON_CACHE_KEY`, `SOLAVIS_SOFT_TOON_MOOD_PRESETS`, `SOLAVIS_SOFT_TOON_SURFACE_DEFAULTS`, `SolavisSoftToonUpdatePatch` | `palworld-overwatch-soft-real` Soft-Toon shading helper (`skin`/`garment`/`hair`/`metal` defaults, linear-space calibrated warm shadow tints, soft wrapped terminator, controlled specular sheen attenuated by non-metal/lit gate, mood-scalable view-space rim light for `daylight`/`tavern`/`cyberpunk_neon`, collision-safe chained `onBeforeCompile`/`customProgramCacheKey`, skips `solavisHair` materials, `.clone()` safe, LIFO-safe restore/dispose, live `soft-toon` ↔ `pbr` toggle via `uSoftToonWeight` without texture loss) |
| `outline.ts` | `SolavisSilhouetteOutlineController`, `isSolavisOutlineExcludedMesh`, `SolavisOutlineOptions`, `SolavisOutlineStats` | Fine `BackSide` inverted-hull silhouette outline (`#241A18`, view-space distance-clamped width with `minWorldWidth <= maxWorldWidth`) sharing exact `BufferGeometry`, `Skeleton`, `bindMode`/`bindMatrix`, `layers.mask`, and `morphTargetInfluences` on `SkinnedMesh` + morph targets (`raycast` no-op, `renderOrder = source.renderOrder - 1`); excludes eyes/cornea/lashes/transparent/cutout/`alphaHash`/`alphaMap`/`floor`/`ring`/`shadow`/`vfx`/gizmos/`InstancedMesh`/`BatchedMesh`/missing-`normal` geometries; re-checks exclusions in `update()`; `0` draw calls on `lite`; `detach(root)` and `dispose()` must run before `disposeSolavisObject3DGpuResources(root)` (note: `GTAOPass` override pass ignores custom extrusion & `alphaHash` — follow-up) |
| `pbr.ts` | `SolavisTextureCache`, `disposeSolavisObject3DGpuResources`, `normalizeSolavisImportedMaterials`, `captureSolavisMaterialSnapshots`, `restoreSolavisMaterialSnapshots` | Keyed GPU texture cache, traversal disposal, imported GLB/VRM material normalization, PBR ↔ MToon snapshot/restore helpers |
| `audio-presets.ts` | `SOLAVIS_AUDIO_LAYER_BUDGET`, `SOLAVIS_ACOUSTIC_PRESETS`, `dbToLinearGain`, `resolveSolavisDuckingGain`, `resolveSolavisOcclusionCutoffHz`, `generateSolavisImpulseResponse`, `generateSolavisProceduralBuffer` | 4-layer budget constants (`1` base + `0–2` env + `0–1` focal), 4 room acoustics presets (`open_sky`, `wood_tavern`, `stone_crypt`, `cyber_hall`), deterministic offline IR & 10 procedural generators (`0 KB` CDN) |
| `audio.ts` | `SolavisAudio`, `SolavisAudioConfig`, `SolavisAudioLayerSpec`, `SolavisAudioSnapshot` | Sole Web Audio `AudioContext` / `createPositionalBus()` owner (lazy creation after user unlock), hard 4-layer mixer with oldest-slot eviction & `onended` clearing, HRTF/`equalpower` spatial panning, lowpass `BiquadFilterNode` occlusion (`20 kHz` ↔ `550 Hz`), LiveKit voice-activity ducking (`4–6 dB`), autoplay unlock, visibility mute, idempotent `dispose()` |
| `moods.ts` | `SOLAVIS_MOOD_PRESETS`, `SolavisMoodController`, `interpolateSolavisMoodPresets`, `lerpSolavisHexColor` | 5 1-click Mood presets (`day`, `tavern`, `storm`, `crypt`, `combat_alarm`) crossfading lighting, IBL, fog, PostFX & `SolavisAudio` within `<= 900 ms` (`0 ms` on `prefersReducedMotion`) |
| `director.ts` | `SOLAVIS_CAMERA_PRESETS`, `SOLAVIS_DIRECTOR_AUTO_REFRAME_MIN_INTERVAL_MS`, `SolavisDirector`, `mapDirectorCueToCameraPreset` | 5 camera presets (`establishing`, `speaker_closeup`, `over_the_shoulder`, `reveal_zoom`, `overview`), hard throttle `<= 1` auto-reframe / `4000 ms`, speech lock, manual override (`IV-08`), `prefersReducedMotion` instant cut |
| `stage.ts` | `SOLAVIS_REVEAL_LEVEL_LABELS_DE`, `SolavisStage`, `projectSolavisStageForAudience`, `serializeSolavisProgramState`, `readSolavisProgramState`, `normalizeFocusBudget` | Dual-Output (`preview` vs `program`), Fog of Imagination & Progressive Reveals `L0`–`L5` (`<= 900 ms`, `IV-12`), focus budget max `1` primary + `2` secondary (`IV-06`), deep fail-closed `IV-07` stripping of `gm_only` / `character_specific` / secret keys |
| `actors.ts` | `SolavisActorKind`, `SolavisSocialGazeController`, `SolavisAudioLipSyncController`, `SolavisActorRigController`, `resolveSolavisSecondaryMotionEnabled`, `solveSolavisTwoBoneIk` | Unified `pc` / `npc` / `creature` actor rig controller: damped Social Gaze (`leftEye`/`rightEye` + head), audio `jawOpen` lip-sync fallback (strictly yields to active LiveAct webcam), secondary motion gate (`lite` & `prefersReducedMotion` off), lightweight analytic 2-bone IK |
| `character-lod.ts` | `SolavisCharacterLodTier`, `SOLAVIS_CHARACTER_LOD_CONFIG`, `SOLAVIS_CHARACTER_LOD_POLICIES`, `computeSolavisActorCameraMetrics`, `resolveSolavisCharacterLod`, `SolavisCharacterLodManager` | Deterministic 3-tier Character-LOD (`LOD0`/`LOD1`/`LOD2`) with live camera-distance/FOV/`actorHeightM` `evaluateForCamera`, `NaN` fail-safe to `LOD2`, hysteresis, speaker/focus boost, quality `LOD0` caps (`high: 4`, `balanced: 2`, `lite: 1`), shared-material ref-counting, `LOD2 -> LOD1` roughness restore & `reapplyRoot` |
| `telemetry.ts` | `SolavisFrameTelemetry`, `SolavisFrameTelemetrySnapshot`, `SolavisRendererInfoLike` | Pre-allocated `Float64Array` ring-buffered frame & GPU telemetry helper (skips non-positive/`NaN` frame times, drift-free `avgFrameTimeMs`, `fps`, `maxFrameTimeMs`, `triangles`, `drawCalls`, `textures`, `geometries`, `activeSamples`; requires `preserveRendererInfo: true` on PostFX pipelines) |
| `vfx-pool.ts` | `SolavisVfxKind`, `SOLAVIS_VFX_CAPACITY_BY_QUALITY`, `mapSagaTreeCoreOutcomeToVfx`, `SolavisVfxPool` | Fixed-capacity GC-safe VFX particle & event pool (`high: 192`, `balanced: 96`, `lite: 0`; `maxActiveEvents: 24`), in-place slot recycling, `#21` Voronoi fracture hook registration, disabled in `lite` & `prefersReducedMotion`, optional `InstancedMesh` attach & idempotent `dispose()` |

## 3. Quality Tier Matrix (`Hoch` / `Ausgewogen` / `Sparsam`)

| Tier | Label | Max DPR | Antialias | Shadow Map | PostFX | Near GTAO | Secondary Motion |
| --- | --- | ---: | :---: | ---: | :---: | :---: | :---: |
| `high` | `Hoch` | `2` | `true` | `2048` | `true` | `true` | `true` |
| `balanced` | `Ausgewogen` | `1.5` | `true` | `1024` | `true` | `false` | `true` |
| `lite` | `Sparsam` | `1` | `false` | `1024` | `false` | `false` | `false` |

Software WebGL renderers (SwiftShader / llvmpipe / Softpipe) resolve to `lite` automatically in `resolveSolavisQualityTier`.

## 4. Consumers Migrated in `SOLAVIS-01`

- `src/infrastructure/world/atlas-three/{atlas-three-runtime,atlas-three-ibl,atlas-three-postfx,atlas-three-runtime-shaders}.ts`
- `src/infrastructure/character/avatar/{character-studio-runtime,character-studio-lighting,character-studio-postfx}.ts`
- `src/app/items/workbench/ItemModelPreviewRuntime.ts`
- `src/app/world/atlas/unified/AtlasSpatialViewport.tsx` (quarantined inventory)
- `src/infrastructure/world/atlas-r01b-three-poc/r01b-poc-runtime.ts` (isolated PoC)
- `src/infrastructure/look/adapters/host-mtoon-look-adapter.ts` consumes `CharacterStudioPostFx` backed by `SolavisPostFxPipeline`.

## 5. Future `WebGPURenderer` Switch Path

`src/infrastructure/solavis-engine/engine.ts` is the sole constructor site for `THREE.WebGLRenderer`. Future migration to `THREE.WebGPURenderer` + TSL happens behind `SolavisEngine` without rewriting Atlas, Character Studio, or Item Preview lifecycle code.

## 6. Explicit Non-Goals

- No custom physics engine, no raytracing, no Three.js rewrite.
- No external runtime CDN assets (100% offline / self-host capable).
- No coupling to `SagaTree Core` game rules, React UI state, or LiveKit WebRTC transport.
