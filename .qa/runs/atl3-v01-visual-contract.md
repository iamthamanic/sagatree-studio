# ATL3-V01 visual contract — self-test report (#1295)

- Contract: `.qa/fixtures/atl3-v01-visual-contract/golden-scenes.json`
- Baseline: `.qa/evidence/atl3-v01-visual-contract/baseline` (build 651c90afd8, balanced=software-webgl, high=software-webgl, lite=lite3d-fallback, 36 captures)
- Measurement class: software-rendering (not a GPU product measurement)

| Check | Status | Detail |
|---|---|---|
| contract-shape | PASS | scenes=2 cameras=3 |
| stored-data-dornhain-block | PASS | seed=dornhain.map.place.dornhain fp=4473d0326b7cb586 features=21 |
| stored-data-krypta | PASS | seed=dornhain.map.loc.crypt fp=96d32913a77f565f features=209 |
| host-seed-parity | PASS | dornhain-block=4473d0326b7cb586 krypta=96d32913a77f565f |
| golden-terrain | PASS | hills=4 peak=28 underFeaturesMax=-1.65 |
| golden-forge-krypta | PASS | seed=1425 rooms=11 walls=161 doors=27 objects=10 |
| light-profiles | PASS | diorama=balanced dungeon=ancient/balanced |
| cameras-zoom | PASS | dornhain-block:100/240/480% krypta:100/175/330% |
| ist-facts | PASS | {"dornhainRoofTokens":2,"dornhainTreeVariants":3,"dornhainHeightfield":"present","dornhainHeightMax":28,"kryptaRooms":11,"kryptaWalls":161,"kryptaDoors":27,"kryptaDungeonLookTorches":4,"kryptaDungeonLookInstances":205,"kryptaDungeonLookTruncatedLite":0,"runtimeShadowPass":false,"runtimeLocalLightFalloff":true,"runtimeDepthBias":true,"runtimeLiteGroundPass":true,"kryptaCorridorStubWalls":0,"kryptaCorridorFloors":6,"dioramaDoors":0,"dornhainCanonicalObjects":16,"dornhainScatterBalanced":358,"dornhainScatterExclusionViolations":0,"dornhainScatterBudgetUtilization":0.7783,"kryptaCanonicalObjects":10,"kryptaScatterBalanced":28,"kryptaScatterKinds":["bone_pile","pillar_stump","rubble","urn"],"kryptaScatterExclusionViolations":0,"kryptaPlayerScatterExclusionViolations":0} |
| soll-ist-matrix | PASS | criteria=26 {"MET":15,"PARTIAL":4,"GAP":5,"NOT_RUN":2,"ACCEPTED_EXCEPTION":0} |
| budgets | PASS | tiers=desktop-reference,tablet,phone-low-end ciCeiling=120ms (software only) |
| quality-switch | PASS | default=balanced rows=6 |
| baseline-set | PASS | captures=36 sha=651c90afd8 renderers=balanced:software-webgl,high:software-webgl,lite:lite3d-fallback |
| matrix-not-stale | PASS | evidence-rules=20 visual-only=6 digest=2921f1e20c6e8fa5 |
| docs-gates | PASS | design + acceptance + e2e + test-gate |

## Soll/Ist status

| Criterion | Scene | Area | Status |
|---|---|---|---|
| D-GEO-01 | dornhain-block | geometry | GAP |
| D-GEO-02 | dornhain-block | geometry | PARTIAL |
| D-GEO-03 | dornhain-block | geometry | PARTIAL |
| D-MAT-01 | dornhain-block | material | GAP |
| D-SHD-01 | dornhain-block | light | GAP |
| D-LOD-01 | dornhain-block | lod | PARTIAL |
| D-READ-01 | dornhain-block | readability | MET |
| D-ART-01 | dornhain-block | artifact | MET |
| K-GEO-01 | krypta | geometry | MET |
| K-GEO-02 | krypta | geometry | MET |
| K-MAT-01 | krypta | material | GAP |
| K-LIT-01 | krypta | light | MET |
| K-SHD-01 | krypta | light | GAP |
| K-ATM-01 | krypta | atmosphere | PARTIAL |
| K-ART-01 | krypta | artifact | MET |
| C-CAM-01 | * | camera | MET |
| C-DET-01 | * | determinism | MET |
| C-CAM-02 | * | camera | MET |
| C-DATA-01 | * | data | MET |
| D-DEN-01 | dornhain-block | density | MET |
| K-DEN-01 | krypta | density | MET |
| C-AU-01 | * | adaptive | MET |
| C-PROF-01 | * | quality-profile | MET |
| C-PERF-01 | * | performance | NOT_RUN |
| C-AUTH-01 | * | authority | MET |
| C-SEC-01 | * | security | NOT_RUN |

Totals: MET=15, PARTIAL=4, GAP=5, NOT_RUN=2, ACCEPTED_EXCEPTION=0. GAP rows are the target for R01B/M01/G01 — not failures of this contract.
