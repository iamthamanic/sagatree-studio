# BBB-Engine (Bob's Blueprint Builds, #1569)

Pure modular blueprint architecture shared by human editors, procedural generators, and AI across three pillars:

1. **`BuildingBlueprintV1`** (`src/domains/bbb/building-blueprint.ts`) — `#1521` Building Designer on the `2.0 m × 3.0 m × 0.25 m` grid (`0.5 m` sub-grid, `<= 1.0 mm` snap tolerance, `< 30 ms` Solavis compile budget).
2. **`AssetBlueprintV1`** (`src/domains/bbb/asset-blueprint.ts`) — `#1520` Item Designer socket-tree assemblies (furniture, props, weapons) with cycle-checked attachment graphs.
3. **`GarmentBlueprintV1`** (`src/domains/bbb/garment-blueprint.ts`) — pattern-kit garments over the canonical CC-11 55-bone master rig (`SagaTreeMasterVrm55V1`).

## Key Entry Points
- **Contracts & Validators:** [`src/domains/bbb/index.ts`](../../../src/domains/bbb/index.ts) (domain-pure, fail-closed `validate*` functions, zero React/Three.js imports).
- **Blender Normalizer:** [`scripts/blender/fit_modular_kit_piece.py`](../../../scripts/blender/fit_modular_kit_piece.py) — Blender 5.0.1 headless script aligning Z-up → glTF Y-up pivots, snapping boundary vertices to `< 1 mm`, calibrating matte PBR roughness/metallic clamps, exporting `lod0`/`lod1` GLBs with `asset.extras.sagatree.bbb` (`SagaTreeBbbKitPieceV1`).
- **Wave 1 Euro/Dornell BOM & Credits:** [`docs/architecture/bbb-engine-wave1-euro-bom.md`](../../architecture/bbb-engine-wave1-euro-bom.md) — 28 kit pieces mapped 1:1 to all 17 Euro/Dornell Meshy reference buildings in `TERRA_CONA_ASSET_CATALOG`.
- **Self-Test:** [`scripts/bbb-engine-contract.self-test.mjs`](../../../scripts/bbb-engine-contract.self-test.mjs) (wired in `scripts/test-gate.mjs`).

## Wave 1 Status
- **Stufe A (Contract & BOM):** Rebased cleanly onto `origin/main` (`d5fc87ce5`), zero character/avatar/face/hair edits.
- **Euro-Pilot Ingest (`euro-dornell-pilot-v1`, 0 new Meshy calls):** All 8 pre-generated Meshy-7.5 pilot pieces (`euro-plinth-2x1`, `euro-wall-timber-solid-2x3`, `euro-wall-timber-window-2x3`, `euro-wall-timber-door-2x3`, `euro-corner-pillar-03x3`, `euro-roof-slope-2x2`, `euro-gable-timber-4x2`, `euro-staircase-wood-2x3`) normalized via [`scripts/blender/fit_modular_kit_piece.py`](../../../scripts/blender/fit_modular_kit_piece.py) (`maxErr=0.0000 mm`, matte PBR clamped, dual-LOD) and Meshopt-compressed via [`scripts/blender/compact-bbb-glbs.mjs`](../../../scripts/blender/compact-bbb-glbs.mjs) into `public/assets/bbb/euro-pilot/` (`16` GLBs, `7.46 MiB` total, `gltf-validator` 0 errors, `asset-license-inventory-check` `uncleared=0`).
- **Solavis Compiler & Pilot Buildings:** [`src/infrastructure/solavis-engine/bbb-building-compiler.ts`](../../../src/infrastructure/solavis-engine/bbb-building-compiler.ts) (exported solely via `index.ts`) compiles `BuildingBlueprintV1` into GPU-instanced `THREE.InstancedMesh` layers (`by_story` cutaway + `flat` batching). Two complete Dornell pilot assemblies live in [`src/domains/bbb/euro-pilot-blueprints.ts`](../../../src/domains/bbb/euro-pilot-blueprints.ts): `DORNELL_PILOT_TOWNHOUSE_V1` (`47 pcs`, `8` draw calls, `p95=2.609 ms < 30 ms`) and `DORNELL_PILOT_CANAL_WAREHOUSE_V1` (`72 pcs`, `8` draw calls, `12 m` peak); 500-piece stress test compiles in `1.420 ms`. Verified by [`scripts/bbb-solavis-compiler.self-test.mjs`](../../../scripts/bbb-solavis-compiler.self-test.mjs) and 5-panel studio render (`bbb-wave1-euro-pilot-review.png`).
- **Remaining 20 BOM Pieces:** Pending Ben's approval before any paid Meshy generation.
