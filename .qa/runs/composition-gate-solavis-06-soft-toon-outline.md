# Composition Gate — solavis-06-soft-toon-outline

- HEAD_SHA: a50685966ebc938a72dac05c20f67c05e00249cf
- BASE_SHA: ae27bf9c6db9ad4f9d5ef96758c737a61c710625
- Date: 2026-12-27
- Verdict: CLEAR
- Acceptance tier: UNIT_SELF_TEST_AND_BOUNDARY_GATES
- Deferred integration: Character/Atlas runtime adoption of `applySolavisSoftToonShading`, `SolavisSilhouetteOutlineController`, and `softToon` hair options is intentionally deferred per exclusive-scope task contract (`src/app/character/**`, `src/infrastructure/character/**`, `public/assets/avatars/**`, `src/app/world/atlas/**`, and `src/infrastructure/world/**` remain untouched in this PR). Note: `GTAOPass` override pass ignores custom vertex extrusion & `alphaHash`; follow-up required when wiring outline + AO G-buffer together.

## Event
A Solavis Engine caller applies `palworld-overwatch-soft-real` Soft-Toon shading to character/garment/metal materials (with live `soft-toon` <-> `pbr` toggle and mood presets), attaches a `SkinnedMesh` + `morphTargetInfluences` silhouette outline controller across `high`/`balanced`/`lite` tiers, or configures synchronized Soft-Toon shading and outline exclusion on `createSolavisHairMaterial`.

## Hop chain
`src/infrastructure/solavis-engine/{soft-toon,outline,hair-material,pbr}.ts` (zero React/`src/app`/`server` imports, zero loose typing / `!` assertions, `< 800` LOC each) -> barrel `src/infrastructure/solavis-engine/index.ts` -> enforcement (`scripts/architecture-boundary-check.mjs`, `scripts/solavis-06-soft-toon-outline.self-test.mjs`, `scripts/test-gate.mjs`, `scripts/stack-migration-prep-check.mjs`).

## Simulations
| Case | Intended | Composed | Result |
|------|----------|----------|--------|
| Soft-Toon shading (`ShaderLib.physical` & `standard`) | `skin`/`garment`/`hair`/`metal` presets, linear-calibrated warm shadow tints (`daylight`/`tavern`/`cyberpunk_neon`), lit/non-metal-gated specular sheen, collision-safe `customProgramCacheKey` chaining, skips `solavisHair`, `.clone()` fresh uniforms, live `soft-toon` <-> `pbr` toggle with zero texture loss, LIFO-safe restore/dispose. | Verified in `solavis-06-soft-toon-outline.self-test.mjs` Group 1 (`prevHookCalls === 1`, `customProgramCacheKey` contains `SOLAVIS_SOFT_TOON_CACHE_KEY`, `texDisposes === 0`, hair skipped, `.clone()` isolated, double dispose returns `0`). | pass |
| Skinned/Morph Silhouette Outline | Shares exact `BufferGeometry`, `Skeleton`, `bindMode`/`bindMatrix`, `layers.mask`, and `morphTargetInfluences`; injects unconditional `#if 1` normals + `FLIP_SIDED` reversal on `THREE.ShaderLib.basic`; enforces `minWorldWidth <= maxWorldWidth`; excludes eyes/cornea/lashes/transparent/cutout/`alphaHash`/`alphaMap`/`InstancedMesh`/`BatchedMesh`/missing-`normal`/gizmos/env helpers while keeping `eyebrow`/`earring`/`spring`/`slash`/`shadow_cloak`/`floor_length_cloak`; `lite` = `0` draw calls; `detach(root)` + idempotent `dispose()` leave source geometry & skeleton untouched (also skipped by `pbr.ts`). | Verified in `solavis-06-soft-toon-outline.self-test.mjs` Group 2 (`geoDisposes === 0`, `skelDisposes === 0`, morph array replacement synced on `update()`, `activeDrawCalls: lite=0, balanced=1`, `/g` regex safe). | pass |
| Hair Soft-Toon alignment & outline rules | GLSL thresholds/blend/rim-scale derived from `SOLAVIS_SOFT_TOON_SURFACE_DEFAULTS.hair`; `.clone()` preserves full PBR props + `name`; `NaN` `softToon.strength` preserves prior value; `opaque -> alpha-hash` marks `solavisOutlineExclude` and hides hull in `outline.update()`; `getSolavisHairMaterialHandle` returns `null` after dispose. | Verified in `solavis-06-soft-toon-outline.self-test.mjs` Group 3 (`uHairSoftToonStrength === 0.9` preserved, live hull draw calls `1 -> 0`, disposed handle `null`). | pass |
| Boundaries, typed-strict & contract gates | Zero React/`src/app`/`server` imports, zero `any`/suppressions/non-null `!` assertions, all Solavis modules `< 800` LOC, contracts & `mig-002.json` SHA-256 fresh, `test-gate` & `checks` green. | Verified in `solavis-06-soft-toon-outline.self-test.mjs` Group 4, `npm run checks` (`lint`, `typecheck`, `build`), `npm run check:stack-migration-prep` (`42/42`, 0 stale), and `npm run test-gate` (`890` assets `uncleared=0`, `critical=0`, `high=0`). | pass |
