---
title: Solavis Engine (Web 3D Core)
updated: 2026-12-26
status: active
sources:
  - docs/architecture/solavis-engine.md
  - src/infrastructure/solavis-engine/index.ts
  - scripts/architecture-boundary-check.mjs
  - scripts/solavis-01-engine.self-test.mjs
  - Issue #1461
---

# Solavis Engine (`src/infrastructure/solavis-engine/`)

> Canonical architecture contract: [`docs/architecture/solavis-engine.md`](../../architecture/solavis-engine.md).

`Solavis Engine` (*Solanum* + *Vis*) is SagaTree's shared, zero-React Web 3D core over Three.js `0.186.1`, sitting alongside **SagaTree Studio** (App/UI) and **SagaTree Core** (Rules).

## Modules (`index.ts` barrel only)
- `engine.ts` — Sole `THREE.WebGLRenderer` owner (`SolavisEngine`, `createSolavisRenderer`, ACES Filmic, sRGB, DPR cap, context-loss hooks, idempotent `dispose()`).
- `quality.ts` — Unified `high` / `balanced` / `lite` (`Hoch` / `Ausgewogen` / `Sparsam`) profiles, software WebGL (`SwiftShader`/`llvmpipe`) detection, and reduced-motion guard.
- `ibl.ts` — Sole `THREE.PMREMGenerator` owner (equirectangular conversion, CC0 HDRI async loader with offline fallback disposal, `SolavisSceneIblCache`, neutral studio IBL helper).
- `postfx.ts` — Sole `EffectComposer` owner (`SolavisPostFxPipeline`: `RenderPass` + `UnrealBloomPass` + `OutputPass`, single-DPR, no double-gamma, `preserveRendererInfo` option).
- `pbr.ts` — `SolavisTextureCache`, `disposeSolavisObject3DGpuResources`, `normalizeSolavisImportedMaterials`, PBR ↔ MToon snapshot/restore helpers.
- `audio-presets.ts` — 4-layer budget (`1` base + `0–2` env + `0–1` focal), 4 room acoustics presets (`open_sky`, `wood_tavern`, `stone_crypt`, `cyber_hall`), deterministic offline IR & 10 procedural generators (`0 KB` CDN).
- `audio.ts` — `SolavisAudio`: sole `THREE.AudioListener` / `THREE.PositionalAudio` owner (lazy unlock), HRTF/`equalpower` panning, lowpass occlusion, LiveKit voice-activity ducking (`4–6 dB`), autoplay unlock, visibility mute, idempotent `dispose()`.

## Enforcement
`scripts/architecture-boundary-check.mjs` (`checkSolavisEngineBoundaries`) runs inside `npm run test-gate` and fails on:
1. Raw `new WebGLRenderer` / `new PMREMGenerator` / `new EffectComposer` / `new AudioListener` / `new PositionalAudio` outside `src/infrastructure/solavis-engine/`.
2. Private sub-imports into `solavis-engine/*` instead of the barrel.
3. React / `src/app/**` / `server/**` imports inside `src/infrastructure/solavis-engine/`.

## Roadmap Sequence
- `#1461` (`SOLAVIS-01`): Core 3D engine & governance consolidation (merged in PR `#1468`, `1f1ca7dcd`).
- `#1462` (`SOLAVIS-02`): `SolavisAudio` (4-layer §13/`IV-16` mixer, HRTF, occlusion, reverb, LiveKit ducking — shipped in this slice).
- `#1464` (`SOLAVIS-03`): Stage, live director, moods & Fog of Imagination reveals in GM Screen / Director Control Room.
- `#1465` (`SOLAVIS-04`): Actors, social gaze, audio lip-sync fallback, 3-tier character LOD & pooled VFX.
