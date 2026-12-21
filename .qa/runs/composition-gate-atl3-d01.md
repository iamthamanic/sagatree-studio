# Composition Gate — atl3-d01-scene-content-density (#1327)

- HEAD_SHA: af2f2b1315b39d0ae67424d3b5059075386ad384
- BASE_SHA: fb2b0af1341a2b2e0e968dd357f39ce5434e1bf8
- Date: 2026-12-21
- Verdict: CLEAR
- Acceptance tier: feature-integration (host-backed browser E2E + full `npm run test-gate` + FE/Host seed mirror parity)
- Deferred integration: real-hardware GPU frame-time benchmarking (`C-PERF-01`, tracked under `ADR-ST-11` / `ATL3-Q01`) and legacy renderer retirement (`R05`, `#1270`)

## Event

`ATL3-D01` (`#1327`) raises Dornhain (`settlement`, +8 canonical props = 16 total, 0 3D clipping) and Krypta (`interior`, +8 canonical props = 10 total, 0 wall/door/object clipping) scene density, adds deterministic multi-kind crypt scatter (`bone_pile`, `urn`, `pillar_stump`, `rubble`) and pure `computeAtlasSceneDensityMetrics`, enforces pre-scatter `isPlayerView` secret filtering across all 5 entity collections (zero revealing voids), mirrors Golden seed builders to Host (`dornhain-default-world-mirror.ts`, `dornhain-golden-krypta-forge.ts`), and pins legacy upgrade signatures in `dornhain-golden-content-upgrade.ts` without touching user-edited maps.

## Hop chain

1. Domain SoT (`src/domains/world/atlas/atlas-default-world.ts`, `atlas-scene-scatter.ts`, `index.ts`): defines canonical Golden props, deterministic scatter plans (`authority: 'suggestive' | 'atmospheric'`, `scat-*`), exclusions (`doors`, `dcorr-*`, slopes, `exclusionRects`), and `computeAtlasSceneDensityMetrics`.
2. Host seed mirrors (`server/src/bootstrap/dornhain-default-world-mirror.ts`, `dornhain-golden-krypta-forge.ts`): regenerated via `sync-default-world-host-seed.mjs` and `atl3-v01-golden-krypta-forge.mjs --write` with verified deep-equality parity against FE builders.
3. Host upgrade guard (`server/src/bootstrap/dornhain-golden-content-upgrade.ts`): pins pre-D01 shipped signatures (`bccaf84b4a1049ee145cf5230d306207`, `bc8f7f644657b47e557a3fa14753024a`, `f5667b14668bea4e04f1c2e2e1a9c322`, `2b71e7db36f16f1ab8677141812c236e`) and removes the dynamic heightfield-less fallback on the current 16-object Dornhain map so deliberate user edits are never overwritten.
4. Three.js adapter (`src/infrastructure/world/atlas-three/atlas-three-scene.ts`, `atlas-three-multimap.ts`, `atlas-three-runtime.ts`): grounds `bone_pile` flush at `y = 0`, suppresses `castShadow` on `bone_pile`, forwards `isPlayerView` into scatter generation, and encodes `p${isPlayerView ? 1 : 0}` in `sceneKey`.
5. Verification: `atl3-d01-scene-content-density.self-test.mjs` (6/6), `atl3-v01-visual-contract.self-test.mjs` (PASS 15 checks, 26 criteria), `atl2-g04-golden-visual.self-test.mjs` (PASS), `atl3-v01-round3-visual-fixes.self-test.mjs` (OK), `atl3-r01b-three-poc.self-test.mjs` (PASS), `stack-migration-prep-check.mjs` (PASS), full `npm run test-gate` (PASS), and sequential real-host browser E2Es (`atl3-v01` 2/2, `atl2-g04` 2/2, `atl3-d01` 3/3, `atlas-slice7-quality-gate` 4/4).

## Simulations

| Case | Intended | Composed | Result |
|------|----------|----------|--------|
| N-actors | GM sees full rooms/scatter including secret chambers; Player view strips `secret === true` rooms/walls/objects/strokes/doors before scatter & exclusions (no revealing voids) and separates `sceneKey` (`p0`/`p1`) | `buildAtlasSceneScatter` + `sceneKey` + Host `party-map-projection.ts` preserve isolation across both FE and Host | pass |
| Invalid/missing | User-edited legacy maps (including current 16-object Dornhain with heightfield removed) must not be overwritten; invalid/small interior rooms (`w/h < 18`) and non-rectangular polygons never emit out-of-bounds scatter | `isUntouchedLegacyGoldenCanvas` returns `false` for user edits and `true` only for pinned shipped legacy hashes; interior checks `pointInPolygon` and `inExclusionRect` | pass |
| Two consumers / crash | FE Golden builders, Host seed mirror, and Forge mirror match identically; zero `scat-*` IDs are persisted to DB or API snapshots; reload produces identical scatter counts | Verified via self-test, `atl3-v01-golden-krypta-forge.mjs`, and `e2e/atl3-d01-scene-content-density.spec.ts` | pass |

## Flags

(none — `ATLAS_PRODUCT_3D_TARGET` stays `'custom-webgl-prototype-runtime'`; `ADR-ST-10`, `ADR-ST-11`, and archived R01B `results.json` remain unmodified)
