# Composition Gate — cc-14-ultra-morph-phase1

- HEAD_SHA: ec6a9bdd7a1af9e2ff48230604abac8011d0a9e6
- BASE_SHA: 55f77da8f87d4c6081c1593146a76b72c8b28d4b
- HOP_DIGEST: 3b1b12e1bd9acf87cb9e60ba707d508b919de7de1b375541e004b8c1d638a8ac
- Date: 2026-12-31
- Verdict: CLEAR
- Acceptance tier: unit-self-test-visual-and-liveact-verified
- Deferred integration: private user photo upload, local MediaPipe fitting, and live Meshy head adapter are explicitly scoped to `#1555` (Ultra Morph Phase 2) and will reuse this core solver.

## Event
A user loads any of the 4 canonical Terra Cona heroes (`Mira Kelisan`, `Oren Vandark`, `Brenna Steelsong`, `Selino Drae`) in the Character Creator or adjusts the `Individuelle Form` (`heroFaceDetailStrength`, `0–100%`) slider, or runs the provisioning/backfill path against `reference-character-avatars.ts`.

## Hop chain
`scripts/blender/ultra_morph_{vrm_io,landmarks,face_solver}.py` + `bake_hero_face.py` → 4 v2 face-delta JSONs + 4 `1024×1024` delighted RGBA WebPs (`public/assets/avatars/species/hero-faces/`) + solved 39-slider `morph.face` values (`server/src/application/terra-cona-provision/provision_auenwelt_test_saga/reference-character-avatars.ts`) → `src/domains/character/avatar/creator-style-contract.ts` (`heroFaceDetailStrength?: number` clamped `[0, 1]`) → `src/infrastructure/solavis-engine/hero-face-transfer{,-math}.ts` (exported via `index.ts`) → `src/infrastructure/character/avatar/avatar-creator-shader-{hero-face,runtime}.ts` → `src/app/character/avatar/{HeroFaceDetailSlider,AvatarMorphEditorPanels}.tsx` + `src/app/character/edit/CharacterEditor.tsx` + DE/EN i18n → `scripts/cc-14-ultra-morph-phase1.self-test.mjs`, `scripts/auenwelt-provision.self-test.mjs`, and `scripts/blender/verify_cc14_liveact.py`.

## Simulations
| Case | Intended | Composed | Result |
|------|----------|----------|--------|
| N-actors | All 4 heroes apply their own species base, solved 39-slider `morph.face`, topology-matched v2 residual delta, companion deltas (`lips`, `eyelashes`, `teeth`, `tongue`, `orcTusks`), eye offsets, k-NN eyebrows, and delighted albedo without cross-hero leaks or double-application at `0%`, `50%`, `100%`. | `SolavisHeroFaceController` snapshots base buffers per rig, scales residual & companion deltas cleanly by `heroFaceDetailStrength` (`[0, 1]`), keeps `hasEyebrow` registration idempotent, and applies single bone-only eye offsets on skinned rigs (unskinned mesh fallback). | pass |
| Invalid/missing | Mismatched `masterVersion`, `vertexCount`, or `topologyHash` (incl. `skinTopologyHash === null`) must fail closed without corrupting geometry; legacy CC-09/CC-10/CC-11 backfill fixtures must preserve their frozen historical SHA-256 digests. | Dual-32-bit FNV `topologyHash` verified synchronously before mutation across `feminine` (`40dc2aab51fd6851`), `masculine` (`024846f4fbd7a8e6`), and `neutral`; all 7 legacy backfill self-tests (`cc-09a`, `cc-09b`, `cc-10a`, `cc-10b`, `cc-11-s1`, `cc-11-s2`, `auenwelt-provision`) restore historical CC-11 `morph.face` dicts and pass. | pass |
| Two consumers / crash | Character Creator (`HeroFaceDetailSlider`, `44px` touch target) and LiveAct 52-ARKit + 8-gaze rig share the exact same deformed head & lip seam without opening eyelid blink gaps, tearing lips, or clipping Selino tusks. | Exact `Skin` residual copy at coincident `Skin`/`Lips` seam vertices yields `0.0 mm` max seam delta on Mira/Brenna/Selino and `0.0413 mm` on Oren; `verify_cc14_liveact.py` passes `4/4` heroes with measured deformed eyelid blink gaps and `0` flips; `HeroFaceDetailSlider` uses `h-11 min-h-11` hit area on the `<input type="range">` itself. | pass |

## Flags
| Tag | Severity | Hops | Why local review missed it | Fix |
|-----|----------|------|----------------------------|-----|
| solver: `nricp_amberg` singular matrix & mouth-gap leak | flag | `ultra_morph_{vrm_io,landmarks,face_solver}.py` | Initial `build_head_submesh` included 3 detached internal islands; Skin-only raycast leaked through mouth gap. | done: `keep_largest_component=True` + combined head raycast (`Skin`+`Lips`+`Eyes`+`Teeth`+`Eyelashes`) + front-face depth guard + `macro-preserve` mode for coarse (`>= 6 mm`) full-body Meshy-7.5 refs. |
| solver: coincident `Skin`/`Lips` boundary delta mismatch (Codex P2) | flag | `ultra_morph_face_solver.py` | Gaussian k-NN averaging differed slightly from the exact coincident Skin vertex residual. | done (`b4b25d900`): exact residual copy when `dists[:, 0] <= 0.00015`, regenerated all 4 payloads (`0.0 mm` Mira/Brenna/Selino, `0.0413 mm` Oren). |
| runtime: double eye offset on skinned rigs (Codex P2) | flag | `hero-face-transfer.ts` | Moved both eyeball vertex buffer and eye bone on skinned rigs. | done (`b4b25d900`): single bone-only eye offset on skinned rigs (unskinned buffer fallback) + skinned-rig coverage in `cc-14-ultra-morph-phase1.self-test.mjs`. |
| verify: blink gap cancellation (Codex P2) | flag | `verify_cc14_liveact.py` | Subtracting shared residuals canceled out residual-induced eyelid opening. | done (`b4b25d900`): measure actual deformed upper-to-lower lid gap at full blink + `Skin`/`Lips` seam distance. |
| ui: slider touch target height (Codex P2) | flag | `HeroFaceDetailSlider.tsx` | Wrapper `min-h-11` did not expand `h-2` `<input type="range">` hit area. | done (`b4b25d900`): `h-11 min-h-11` on the `<input>` itself over a separate visual track. |
| test: legacy Slice-3 Brenna fixture digest drift | flag | `scripts/auenwelt-provision.self-test.mjs` | Fixture cloned updated CC-14 `morph.face` while asserting historical CC-11 digest. | done (`b4b25d900`): restored historical CC-11 `morph.face` in the legacy test fixture. |

## Skip reason
n/a

## Notes
- Synthetic blind recovery (`fine-nricp`): `mean = 0.518 mm`, `P95 = 1.366 mm`, `max = 2.839 mm`, `holdout = 2.395 mm`, `flippedTriangles = 0`.
- Real full-body Meshy-7.5 hero refs (`macro-preserve`, `10.32–13.25 mm` median head edge):
  - `oren`: `mean = 2.731 mm`, `P95 = 7.735 mm`, `holdout = 3.836 mm`, `flips = 0`
  - `mira`: `mean = 3.148 mm`, `P95 = 11.456 mm`, `holdout = 4.283 mm`, `flips = 0`
  - `brenna`: `mean = 3.675 mm`, `P95 = 14.520 mm`, `holdout = 5.159 mm`, `flips = 0`
  - `selino`: `mean = 2.711 mm`, `P95 = 6.739 mm`, `holdout = 5.561 mm`, `flips = 0`
- Local verification on `b4b25d900`: CI `Test Gate` PASS (`53039121272`), `Stack migration baseline` PASS (`53039121337`), `Stack migration isolated candidates` PASS (`53039121249`), `0` unresolved review threads.
