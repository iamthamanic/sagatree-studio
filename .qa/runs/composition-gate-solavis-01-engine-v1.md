# Composition Gate — solavis-01-engine-v1

- HEAD_SHA: 716eccc3db9fe926363f33c7d4924f169385c76f
- BASE_SHA: 04054611e07b78d00e7af77b27ff847310cf35f9
- Date: 2026-12-26
- Verdict: CLEAR
- Acceptance tier: REAL_HOST_AND_PLAYWRIGHT_E2E
- Deferred integration: None — all 10 WebGL/PMREM/EffectComposer consumer sites across Atlas, Character Studio, Item Preview, and PoC delegate to `src/infrastructure/solavis-engine/`, enforced fail-closed by `scripts/architecture-boundary-check.mjs` in `npm run test-gate`.

## Event
A user opens Atlas 3D, Character Studio (`PBR` or `MToon`), Item Model Preview, or `AtlasSpatialViewport` across `Hoch` / `Ausgewogen` / `Sparsam` quality profiles (including software WebGL and `prefers-reduced-motion` detection), switches lighting/fog/atmosphere, triggers WebGL context loss/restore, or unmounts the viewport.

## Hop chain
`src/infrastructure/solavis-engine/{quality,engine,ibl,postfx,pbr}.ts` (sole owner of `new THREE.WebGLRenderer`, `new THREE.PMREMGenerator`, `new EffectComposer`) → barrel `src/infrastructure/solavis-engine/index.ts` → consumers (`atlas-three-runtime.ts`, `atlas-three-ibl.ts`, `atlas-three-postfx.ts`, `atlas-three-runtime-shaders.ts`, `character-studio-runtime.ts`, `character-studio-lighting.ts`, `character-studio-postfx.ts`, `ItemModelPreviewRuntime.ts`, `AtlasSpatialViewport.tsx`, `r01b-poc-runtime.ts`) → enforcement (`scripts/architecture-boundary-check.mjs`, `scripts/solavis-01-engine.self-test.mjs`, `scripts/avatar-runtime-regression-check.mjs`, `scripts/hardening-s3-webgl-dispose.self-test.mjs`, `scripts/test-gate.mjs`).

## Simulations
| Case | Intended | Composed | Result |
|------|----------|----------|--------|
| N-actors | Multiple independent 3D viewports (Atlas 3D, Character Studio, Item Preview) run concurrently with independent `SolavisEngine`, IBL caches, PostFX pipelines, and quality tiers without cross-instance leaks. | Each consumer instantiates its own `SolavisEngine` via `createSolavisRenderer`, own `SolavisSceneIblCache` / `SolavisPostFxPipeline`, and `SolavisTextureCache`; no global mutable WebGL renderer singleton exists. | pass |
| Invalid/missing | Direct `new WebGLRenderer`, `new PMREMGenerator`, or `new EffectComposer` outside `src/infrastructure/solavis-engine/`, private sub-imports into `solavis-engine/*`, or React/`app`/`server` imports inside `solavis-engine` must fail closed. | `checkSolavisEngineBoundaries` in `scripts/architecture-boundary-check.mjs` rejects all three synthetic violation classes (`solavis-01-engine.self-test.mjs` verified). Software WebGL and `prefers-reduced-motion` resolve deterministically to `Sparsam`. | pass |
| Two consumers / crash | Unmount or `webglcontextlost` / restore must dispose renderer, PostFX passes, IBL render targets, and cached textures idempotently without double-free errors or stuck animation loops. | `SolavisEngine.dispose({ forceContextLoss })` is idempotent, detaches context listeners, and delegates cleanly from Atlas and Character Studio. Real WebGL context-loss recovery verified in `e2e/atl4-l01-atmosphere.spec.ts` and `hardening-s3-webgl-dispose.self-test.mjs` (15/15). | pass |

## Flags
| Tag | Severity | Hops | Why local review missed it | Fix |
|-----|----------|------|----------------------------|-----|
| test-gate: literal renderer regex | flag | `character-studio-runtime.ts` → `scripts/avatar-runtime-regression-check.mjs` | Script asserted literal `new THREE.WebGLRenderer(` and `this.renderer.forceContextLoss()` in consumer file after ownership moved into `solavis-engine/engine.ts`. | done: updated `avatar-runtime-regression-check.mjs` to assert delegation in `character-studio-runtime.ts` and native ownership in `solavis-engine/engine.ts`; wired `solavis-01-engine.self-test.mjs` into `scripts/test-gate.mjs`. |
| contracts: legacy edge inventory mapping | flag | `src/infrastructure/solavis-engine/` → `scripts/stack-migration-edge-*.mjs` | Contract generator expected every `src/infrastructure/<area>` to map to a legacy Supabase Edge domain. | done: excluded `solavis-engine` alongside `host` in `stack-migration-edge-source-contracts.mjs` and `stack-migration-edge-contracts.mjs`, regenerated contracts, and refreshed `.qa/evidence/stack-migration-prep/completion/mig-002.json` SHA-256 (`stack-migration-prep-check` PASS 42/42 + 6/6). |
| context-restore: Atlas PostFX & Item Preview IBL | flag | `atlas-three-postfx.ts` / `atlas-three-runtime-fx.ts` & `solavis-engine/ibl.ts` / `ItemModelPreviewRuntime.ts` | PR #1468 Codex P2 review caught that `AtlasThreePostFx` did not forward `handleContextRestored()` and `createSolavisNeutralStudioIbl` returned only a dispose callback without regenerating `scene.environment` on restore. | done (`698d7ef13`): forwarded `handleContextRestored()` through both Atlas adapters; returned `SolavisNeutralStudioIblHandle` and wired `onContextLost`/`onContextRestored` in `ItemModelPreviewRuntime`; added regression assertions in `solavis-01-engine.self-test.mjs`. |
| software-webgl: Character Studio SwiftShader starvation | flag | `solavis-engine/engine.ts` → `character-studio-runtime.ts` / `character-studio-camera.ts` | Continuous 60 Hz `tickFrame` + `2048×2048` `PCFSoftShadowMap` on 2-core CI SwiftShader pushed `cc-01`/`cc-02` over the 240s test timeout. | done (`7bebbf01d`): added `applySoftwareShadowGuard` and `shouldRenderContinuousFrame` (~8 FPS idle pacing, immediate render on mutations) on `SolavisEngine` (zero change on hardware GPUs) and passed `maxPixelRatio` through `resizeStudioRenderer`. |
| animation-delta: preserve elapsed time when paced | flag | `solavis-engine/engine.ts` → `character-studio-runtime.ts` | PR #1468 Codex P2 review caught that clamping `this.clock.getDelta()` to `0.1s` after a `120ms` paced interval discarded ~33ms per frame. | done (`716eccc3d`): added `stepSolavisClampedDelta` (bounded `<= 0.1s` substeps, `0.5s` tab-safety cap) and wrapped simulation updates in `tickFrame`; merged `origin/main` (`04054611e`, PR #1467). |

## Skip reason
n/a

## Notes
- Verified locally on `716eccc3db9fe926363f33c7d4924f169385c76f`:
  - `node scripts/solavis-01-engine.self-test.mjs` — PASS
  - `node scripts/avatar-runtime-regression-check.mjs` — PASS
  - `npm run test-gate` — PASS (`Test Gate passed.`, `uncleared=0`, `critical=0`, `high=0`)
  - `npm run check:stack-migration-prep` — PASS (`contracts=90, RPC=57, Edge=25, Infra=13`)
  - `npx ecc-agentshield scan --path .cursor` — PASS (Grade A, 99/100; 0 critical, 0 high, 1 medium, 1 low, 2 info)
  - `PLAYWRIGHT_HARDWARE_WEBGL=1 node scripts/browser-e2e-with-host.mjs --project=chromium e2e/cc-01-master-avatar-species-morphs.spec.ts e2e/cc-02-creator-shaders-triangle-stage.spec.ts e2e/cc-03-modular-hair-outfits-cyberware.spec.ts` — 4/4 PASS (1.1m)
  - `PLAYWRIGHT_HARDWARE_WEBGL=1 node scripts/browser-e2e-with-host.mjs --project=chromium e2e/atl4-l01-atmosphere.spec.ts` — 1/1 PASS (8.8s, includes context-loss test)
  - `PLAYWRIGHT_HARDWARE_WEBGL=1 node scripts/browser-e2e-with-host.mjs --project=chromium e2e/terra-cona-s5-ui-pbr.spec.ts` — 1/1 PASS (7.7s, screenshots visually inspected for satellite, mountain peaks, and political overview rendering)
- Zero Meshy credits consumed; zero external runtime CDNs added.
