# Feature: ATL3-Q01 Independent Three.js Quality & Retirement Readiness Gate (#1300)

<!-- atlas-v2-epic: #1196; slice: ATL3-Q01; slug: atl3-q01 -->

## Intent

Provide independent, reproducible verification of Three.js atlas scene quality, resource disposal, AuthZ cache-scope isolation, WebGL telemetry + context-loss recovery, and honest retirement readiness for `#1300` (`ATL3-Q01`) — without prematurely deleting `AtlasGL`, `AtlasLite3D`, or `AtlasSpatialViewport`.

## Preconditions

- `#1296` (`ATL3-R01B`): `ADR-ST-11` accepted on `main`
- `#1295` (`ATL3-V01`), `#1298` (`ATL3-G01`), `#1301` (`ATL3-S01`), `#1319` (`ATL4-S02`) closed on `main`
- `#1297` (`ATL3-M01`) and `#1299` (`ATL3-C01`) open; `#1270` (`ATL2-R05`) separate retirement execution PR still pending
- `ATLAS_PRODUCT_3D_TARGET` remains `'custom-webgl-prototype-runtime'`

## Happy Path

- [x] Golden scene plans for `Dornhain`, `Schankraum`, and `Krypta` validated across `ortho-topdown`, `diorama-oblique`, and `perspective` cameras with finite bounds and non-empty geometry
- [x] `lite` ↔ `balanced` preset transitions preserve valid scene/budget invariants without resource leakage
- [x] `AtlasThreeWorldTerrain`, `AtlasThreeMultiMapGraph`, and `AtlasThreeTerrainTileCache` `dispose()` zero live resource counts, respect LRU caps (`maxEntries <= 40` balanced, byte budget enforcement), and execute `scopePurges` on AuthZ scope switch (`buildAtlasStreamingAuthScopeKey`)
- [x] Live WebGL telemetry (`calls`, `triangles`, `geometries`, `textures`, `contextLost`) verified via `AtlasThreeRuntime.getStats()`, `window.__sagatreeAtlas.getState()`, and browser E2E (`[data-atlas-context-lost="true"]` alert on `webglcontextlost` → clean recovery on `webglcontextrestored`)
- [x] Hard immutability preserved: `ADR-ST-10`, `ADR-ST-11`, `.qa/fixtures/atl3-v01-visual-contract/golden-scenes.json`, and legacy `AtlasGL`/`AtlasLite3D`/`AtlasSpatialViewport` symbols remain intact
- [x] Zero type/lint escape hatches (`as any`, `as unknown as`, `@ts-ignore`, `@ts-expect-error`, `@ts-nocheck`, `eslint-disable`) in Slice 7 gate files and `src/infrastructure/world/atlas-three/**`
- [x] Honest verdict recorded in [`atl3-q01-three-quality-gate.md`](../runs/atl3-q01-three-quality-gate.md):
  - `threeProductQualityVerdict`: **`CLEAR`**
  - `atlasGlRetirementStatus`: **`RETIREMENT_READY_PENDING_R05_1270`**

## Contracts Covered

- **`IV-*`:** Camera invariants (`ortho-topdown`, `diorama-oblique`, `perspective`), finite scene geometry, honest non-invented fallback
- **`CE-*`:** Live WebGL `webglcontextlost` non-blocking `[data-atlas-context-lost="true"]` banner + automatic `webglcontextrestored` recovery + `lite` fallback rollback
- **`AU-BANDS` / `AU-TOUCH` / `AU-CONTENT-WIDTH` / `AU-A11Y`:** Phone (`390×844`) & Tablet (`768×1024`) minimum `44px` interactive touch targets, zero horizontal overflow, accessible alert role

## Verification Artifacts

- Self-test: [`scripts/atl3-q01-three-quality-gate.self-test.mjs`](../../scripts/atl3-q01-three-quality-gate.self-test.mjs)
- Browser E2E: [`e2e/atlas-slice7-quality-gate.spec.ts`](../../e2e/atlas-slice7-quality-gate.spec.ts)
- Design spec: [`atl3-q01-retirement-readiness.md`](../design/atl3-q01-retirement-readiness.md)
- Evidence run: [`atl3-q01-three-quality-gate.md`](../runs/atl3-q01-three-quality-gate.md)
- Architecture index: [`atlas-v2-architecture.md`](../../docs/architecture/atlas-v2-architecture.md)

## All-Severity Residuals & Risks

| Severity | Finding | Status / Rationale |
| --- | --- | --- |
| **Critical** | None | Clear |
| **High** | None | Clear |
| **Medium** | None | Clear |
| **Low** | Headless CI runs under SwiftShader software WebGL and validates context-loss recovery via synthetic `webglcontextlost`/`webglcontextrestored` events rather than native GPU driver resets | Explicitly recorded under `softwareVsHardwareCaveat`; hardware PoC measurements remain archived in `ADR-ST-11` |
| **Info** | `#1297` (`ATL3-M01`) & `#1299` (`ATL3-C01`) remain open; `AtlasGL`/`AtlasLite3D`/`AtlasSpatialViewport` deletion waits for the separate `R05` (`#1270`) PR | Reflected accurately by `atlasGlRetirementStatus: RETIREMENT_READY_PENDING_R05_1270` |
