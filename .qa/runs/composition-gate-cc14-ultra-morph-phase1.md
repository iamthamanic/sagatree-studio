# Composition Gate — CC-14 Ultra Morph Phase 1 (All 4 Heroes, #1593)

- HEAD_SHA: 71927c636194ea1532290d8aecda32f893f8942c
- BASE_SHA: d5fc87ce59c07243569ee2c0167bac48e6ff51ca
- Verdict: CLEAR
- HOP_DIGEST: 4832697a37b2ca64f187366bbc4390bad161d3b69c65ebe63b9bac8062fa9b27

Acceptance tier: local-runtime + real-editor WebGL proof + deterministic self-tests (PR #1597 stays open for visual sign-off)
Deferred integration: User-uploaded photo fitting, local MediaPipe runtime fitting, and live Meshy adapter stay scoped to #1555 (Ultra Morph Phase 2) and reuse this core solver and V2 delta contract.

## Event
CC-14 Ultra Morph Phase 1 persists solved 39-slider face presets (`solvedFaceMorphs`) for all 4 Terra Cona heroes (`mira-kelisan`, `oren-vandark`, `brenna-steelsong`, `selino-drae`), exports strict V2 face-delta JSON + lossless 2K tangent-space normal maps + 2K albedo/roughness maps + watertight bust-extracted hair GLBs, and renders them through the real Character Editor pipeline (`CharacterStudioRuntime` → `AvatarCreatorShaderRuntime` → `SolavisHeroFaceController` → WebGL).

## Hop chain
1. **Provisioned preset (`server/src/application/terra-cona-provision/provision_auenwelt_test_saga/reference-character-avatars.ts`)**: Exposes exact solved `morph.face` values matching `public/assets/avatars/species/hero-faces/*-face-delta.json` verbatim across all 4 heroes (`LEGACY_SLICE_SHA256` untouched so existing user-edited avatars are never overwritten).
2. **Avatar DTO & editor load (`src/infrastructure/character/avatar/character-studio-runtime.ts`)**: Loads VRM, passes `SolavisQualityTier` (`'high' | 'balanced' | 'lite'`) into `creatorShaderRuntime.applyStyle(...)`, applies `morph` state and `heroFacePresetId`, and drives live `vrm.update()` + `expressionManager`.
3. **2K Hero Face Canvas (`src/infrastructure/character/avatar/avatar-creator-shader-hero-res.ts`, `avatar-creator-shader-canvas.ts`, `avatar-creator-shader-stubble.ts`, `avatar-creator-shader-runtime.ts`)**: Resolves `2048²` hero skin/lip canvas in high/balanced tiers (`1024²` fallback for `lite`, `detailStrength <= 0.01`, or non-hero faces), maintains per-size `uvLutBySize` and `stubbleMaskBySize` caches, recreates/disposes `THREE.CanvasTexture` cleanly on size switch, and suppresses duplicate procedural eyebrow shading (`drawSoftRealFaceShading` + baseline `age` wrinkles) while `heroFaceImg` is active.
4. **Solavis Face & Companion Transfer (`src/infrastructure/solavis-engine/hero-face-transfer-math.ts`, `hero-face-transfer.ts`, `face-aaa-materials.ts`)**: Strictly validates V2 payloads (`masterVersion`, `topologyHash`, `vertexCount`, `solavisOriginalIndex`, companion vertex bounds, delta/eyeOffset limits), applies sparse deltas synchronously across `Skin`, `Lips`, `Eyelashes`, `Teeth`, `Tongue`, and `Orc_Tusks`, recomputes vertex normals on deformed `Lips`/`Eyelashes`/`Orc_Tusks` (restoring exact `baseNormals` at `detailStrength = 0`), applies `eyeOffsets` exactly once on the driving bone, and applies per-hero calibrated eye profiles for all 4 heroes.
5. **Face Anchor Integrity (`src/infrastructure/character/avatar/face-anchor-runtime.ts`)**: Resolves triangle/vertex indices against `mesh.userData.solavisOriginalIndex ?? geometry.index` so outfit changes and `bodyHideMask` compaction cause `<= 0.01 mm` drift on bound anchors.
6. **Fail-Closed Verification & Proof (`scripts/blender/verify_cc14_lips.py`, `verify_cc14_liveact.py`, `assemble_cc14_pilot_v2.py`, `scripts/capture-cc14-editor-proof.mjs`)**: Verifies all 4 heroes for seam gap `<= 0.05 mm`, `0` flipped triangles across neutral + 21+21 `jawOpen` + all 44 non-`eyeLook` ARKit channels + combos, `52/52` ARKit target motion, `blinkVisibleCorneaRays = 0/0`, `gaze8DirectionsOk = true`, Selino `0` `Orc_Tusks` edge-triangle intersections, and gates proof-sheet assembly on matching `runId`, `commitSha`, and asset SHA-256 checksums.

## Simulations
- **N-actors**: Tested all 4 canonical heroes concurrently/sequentially across `feminine` (`mira`, `brenna`) and `masculine` (`oren`, `selino`) master VRMs with distinct species morphs (`sd_species_elf`, human, `sd_species_dwarf`, `sd_species_orc`) and dual-LOD hair packs (`23/23` showcase GLBs = `73.77 MiB`, `231` LOD1 GLBs). `cc-14-ultra-morph-phase1.self-test.mjs` verifies zero cross-hero state leakage, `solavis-character-showcase.self-test.mjs` verifies allowlist parity, and `verify_cc14_lips.py` + `verify_cc14_liveact.py` pass across all 4 heroes (`0` flips, `0` Selino tusk intersections).
- **Invalid/missing**: Negative tests in `cc-14-ultra-morph-phase1.self-test.mjs` and `cc-14-face-anchors-and-v2-guard.self-test.mjs` prove that unknown `formatVersion`, missing/invalid `topologyHash`, mismatched `vertexCount`, out-of-bounds companion indices, missing verifier reports, and stale `runId`/`commitSha`/SHA-256 reports all fail closed with zero partial mutation on `Skin`/`Lips`/`Eyes`/`Orc_Tusks`/`Eyebrows` and non-zero exit codes in `assemble_cc14_pilot_v2.py --check-only`.
- **Two consumers / crash**: Verified canvas/texture resize transitions (`1024 ↔ 2048`) safely dispose prior `THREE.CanvasTexture` instances, `unbind()`/`dispose()` restore original materials and clear per-size LUT caches, `detailStrength` cycling `0 → 1 → 0.5 → 0 → 1` yields `0.0 mm` drift, and `applyUrl()` abort controllers prevent stale in-flight fetches from overwriting a newer active hero preset.

## Flags
- No new feature flags introduced.
- Existing `detailStrength` (`0.0–1.0`, default `1.0`) scales residual vertex deltas, companion deltas, `eyeOffsets`, and `normalScale` synchronously; `0.0` restores the pure solved 39-slider parametric head.
- Existing Solavis quality tier (`'high' | 'balanced' | 'lite'`) governs hero canvas resolution (`2048²` for `high`/`balanced`, `1024²` for `lite`).
- `LEGACY_SLICE_SHA256` in `reference-character-avatars.ts` remains frozen so user-edited avatars are preserved.
