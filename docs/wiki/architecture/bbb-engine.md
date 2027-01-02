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
- **Stufe A:** Complete on branch `feat/bbb-engine-1569-wave1-contract` (0 Meshy credits spent).
- **Stufe B:** Blocked pending Ben's explicit approval of credit option (`A` 420 / `B` 630 / `C` 840 / `D` 693 base credits).
