# Acceptance — BBB-Engine Wave 1 Euro-Pilot (`#1569`)

- **Feature slug:** `bbb-engine-wave1-euro-pilot`
- **Issue:** `#1569` (BBB-Engine *Bob's Blueprint Builds* Wave 1)
- **Branch:** `feat/bbb-engine-1569-wave1-contract` (rebased onto `origin/main` `d5fc87ce5`)
- **Scope boundary:** Zero character/avatar/face/hair edits (conflict-free with PR `#1597` `ultramorph`). Zero new Meshy API calls.

## Preconditions
- `origin/main` is at `d5fc87ce5` and reachable via Git.
- All 8 pre-generated Meshy-7.5 Euro-pilot GLBs exist locally in `/Users/halteverbotsocialmacpro/.gemini/antigravity/brain/c014bff3-c177-49c7-b3e8-08de1e4bb9e9/scratch/bbb-euro-pilot/`.
- Blender `5.0.1` is installed at `/Applications/Blender.app/Contents/MacOS/Blender`.
- `src/domains/bbb/` contracts, `scripts/blender/fit_modular_kit_piece.py`, and `docs/architecture/bbb-engine-wave1-euro-bom.md` exist on the branch.

## Happy Path (Postconditions)
1. **Clean Rebase:** Branch `feat/bbb-engine-1569-wave1-contract` descends from `origin/main` (`d5fc87ce5`), zero character/avatar/face/hair files touched, `node scripts/bbb-engine-contract.self-test.mjs` passes.
2. **8 Normalized Euro-Pilot GLBs:** All 8 pilot pieces (`euro-plinth-2x1`, `euro-wall-timber-solid-2x3`, `euro-wall-timber-window-2x3`, `euro-wall-timber-door-2x3`, `euro-corner-pillar-03x3`, `euro-roof-slope-2x2`, `euro-gable-timber-4x2`, `euro-staircase-wood-2x3`) are normalized via `scripts/blender/fit_modular_kit_piece.py` (`lod0` + `lod1`), compressed with `EXT_meshopt_compression` via `scripts/blender/compact-bbb-glbs.mjs`, embed valid `asset.extras.sagatree.bbb` (`SagaTreeBbbKitPieceV1`) with `measuredMaxErrorMm < 1.0`, matte PBR calibration, and ship in `public/assets/bbb/euro-pilot/` with `manifest.json` and `PROVENANCE.md`.
3. **License Inventory:** `docs/licensing/asset-classification-rules.json` classifies all 16 pilot GLBs as `cleared` (`Meshy-Generated-Commercial`), and `node scripts/asset-license-inventory-check.mjs` exits 0 with `uncleared=0`.
4. **Solavis `InstancedMesh` Compiler & Pilot Buildings:**
   - `src/infrastructure/solavis-engine/bbb-building-compiler.ts` (zero React/`src/app/**`/`server/**`/`src/domains/**` imports, exported solely through `src/infrastructure/solavis-engine/index.ts`) compiles `BuildingBlueprintV1` into GPU-instanced `THREE.InstancedMesh` groups in `< 30 ms`, supports `by_story` cutaway (`setVisibleMaxStory`) and `flat` batching, and provides idempotent `dispose()`.
   - `src/domains/bbb/euro-pilot-blueprints.ts` provides `BBB_EURO_PILOT_PIECES` (8 specs) and 2 valid deterministic Dornell pilot buildings (`DORNELL_PILOT_TOWNHOUSE_V1`, `DORNELL_PILOT_CANAL_WAREHOUSE_V1`) using all 8 pilot pieces.
5. **Automated Proof:** `scripts/bbb-solavis-compiler.self-test.mjs` verifies all 16 GLB binaries, bounding boxes, pivots, sockets, budgets, pilot blueprints, `< 30 ms` compile benchmark (including 500-piece stress test), cutaway visibility, and fail-closed error handling.
6. **4-Angle Visual Proof:** Rendered review sheet `/Users/halteverbotsocialmacpro/.gemini/antigravity/brain/c014bff3-c177-49c7-b3e8-08de1e4bb9e9/scratch/bbb-wave1-euro-pilot-review.png` (8-piece lineup + front 3/4 + rear 3/4 + seam close-up + cutaway interior) inspected visually with 0 gaps and 0 Z-fighting.
7. **CI & Merge:** PR opened against `main`, `Test Gate`, `Composition Gate`, `Browser E2E`, MIG-602, and `ECC Merge Gate` green, Codex/Bugbot findings resolved, squash-merged without `--delete-branch`.

## Edge Cases
- Unknown `pieceId` in blueprint fails closed (throws unless `allowMissingPieces: true`).
- Invalid `schemaVersion`, `NaN`/`Infinity` position/rotation, or zero scale fails closed.
- Double `dispose()` is idempotent and does not dispose shared `pieceLibrary` geometries/materials.
- Perpendicular corner plinths stay strictly `< 1 mm` without coplanar Z-fighting.
- Pre-existing untracked `.doop/` is never staged or deleted.

## Security Coverage
- **Scope:** Static 3D assets, pure domain schemas, and client-side Three.js geometry compiler. No new HTTP endpoints, auth flows, DB migrations, secrets, or user-controlled file writes.
- **In-scope fail-closed guards:** Strict numeric validation (`Number.isFinite`, non-zero scale), explicit schema version checks, GLB `measuredMaxErrorMm <= 1.0` gate, path confinement in `compact-bbb-glbs.mjs`.
- **Launch Checklist (SC):** N/A — not a launch ticket or API/auth route change.
- **Out-of-scope (F-xx/B-xx auth/SQL/rate-limit/cookies):** No backend routes, cookies, SQL, or HTML/Markdown rendering added.

## Implementation Notes
- Rebased `feat/bbb-engine-1569-wave1-contract` cleanly onto `origin/main` (`d5fc87ce5`); zero character/avatar/face/hair files modified.
- Normalized all 8 Meshy-7.5 pilot GLBs (`fit_modular_kit_piece.py`, `maxErr=0.0000 mm`, matte PBR) and compressed with `EXT_meshopt_compression` (`compact-bbb-glbs.mjs`, `16` GLBs, `7.46 MiB`, `gltf-validator` `0` errors).
- Registered `bbb-euro-pilot-meshy75` rule in `docs/licensing/asset-classification-rules.json` and regenerated inventory (`1074` files, `uncleared=0`).
- Added `src/domains/bbb/euro-pilot-blueprints.ts` (`DORNELL_PILOT_TOWNHOUSE_V1` `47` pcs, `DORNELL_PILOT_CANAL_WAREHOUSE_V1` `72` pcs) and domain-agnostic `src/infrastructure/solavis-engine/bbb-building-compiler.ts` (exported solely via `index.ts`; `p95=2.609 ms`, 500-piece stress `1.420 ms < 30 ms`).
- Verified visually via 5-panel studio render `bbb-wave1-euro-pilot-review.png` (8-piece lineup unclipped + front 3/4 + rear 3/4 + corner seam close-up + cutaway staircase interior; 0 gaps, 0 Z-fighting).
