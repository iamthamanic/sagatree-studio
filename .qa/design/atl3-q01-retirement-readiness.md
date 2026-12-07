# Design Spec — ATL3-Q01 Independent Three.js Quality & Renderer-Retirement Readiness Gate (#1300)

- **Slug:** `atl3-q01-retirement-readiness`
- **Issue:** [#1300](https://github.com/iamthamanic/sagatree/issues/1300) (`ATL3-Q01` Independent Quality & Retirement Readiness Gate)
- **Companion Worldbuilding Gate:** [#1318](https://github.com/iamthamanic/sagatree/issues/1318) (`ATL4-Q01` — [`atl4-q01-worldbuilding-gate.md`](./atl4-q01-worldbuilding-gate.md))
- **Architecture & ADRs:** [`atlas-v2-architecture.md`](../../docs/architecture/atlas-v2-architecture.md) · [`ADR-ST-10`](../../docs/architecture/ADR-ST-10-atl2-r01-custom-webgl-product-sot.md) · [`ADR-ST-11`](../../docs/architecture/ADR-ST-11-atl3-r01b-three-renderer-go.md) · [`ADR-ST-12`](../../docs/architecture/ADR-ST-12-atl3-s01-tile-lod-streaming.md)
- **Contracts:** [`conductor-experience-contract.md`](../../docs/concepts/conductor-experience-contract.md) (`CE-*`) · [`imagination-first-visualization-contract.md`](../../docs/concepts/imagination-first-visualization-contract.md) (`IV-*`) · [`adaptive-ui-experience-contract.md`](../../docs/concepts/adaptive-ui-experience-contract.md) (`AU-*`)

---

## 1. Decision Scope & Non-Deletion Boundary

`ATL3-Q01` (`#1300`) assesses whether the Three.js renderer pipeline and streaming subsystems meet independent quality, stability, memory disposal, telemetry, and fallback standards **before** executing the final legacy renderer retirement (`R05`).

Critical boundary constraints enforced by this gate:

1. **Architecture Target Invariant:** `ATLAS_PRODUCT_3D_TARGET` stays `'custom-webgl-prototype-runtime'`. `ADR-ST-10` and `ADR-ST-11` (`#1296`, accepted on `main`) remain unmodified in their authoritative wording and status.
2. **Zero Premature Deletion:** `AtlasGL`, `AtlasLite3D` ([`atlas-prototype-runtime.mjs`](../../src/app/world/atlas/unified/prototype3d/atlas-prototype-runtime.mjs)), and `AtlasSpatialViewport` remain intact. Deletion belongs strictly to a dedicated `R05` (`#1270`) retirement execution PR after `#1297` (`ATL3-M01`) and `#1299` (`ATL3-C01`) / release sign-off.
3. **Golden Fixture Invariance:** `.qa/fixtures/atl3-v01-visual-contract/golden-scenes.json` and ATL2 golden visual snapshots stay untouched.

---

## 2. Independent Verification Verdict Model

[`atl3-q01-three-quality-gate.self-test.mjs`](../../scripts/atl3-q01-three-quality-gate.self-test.mjs) produces an explicit structured assessment:

- `threeProductQualityVerdict`: **`"CLEAR"`** — Scene plans (`Dornhain`, `Schankraum`, `Krypta`) across all 3 canonical cameras (`ortho-topdown`, `diorama-oblique`, `perspective`), preset transitions (`lite` ↔ `balanced`), GPU disposal & LRU caps (`AtlasThreeWorldTerrain`, `AtlasThreeMultiMapGraph`, `AtlasThreeTerrainTileCache`), AuthZ scope purges (`buildAtlasStreamingAuthScopeKey`), and WebGL telemetry + context-loss contracts (`geometries`, `textures`, `contextLost`, `data-atlas-context-lost="true"`) pass deterministically.
- `atlasGlRetirementStatus`: **`"RETIREMENT_READY_PENDING_R05_1270"`** — Technical quality prerequisites verified cleanly; actual legacy code removal remains intentionally deferred to the dedicated `R05` (`#1270`) execution PR and respects remaining open `ATL3` issues:
  - `#1297` (`ATL3-M01` procedural materials — **open**)
  - `#1299` (`ATL3-C01` satellite camera — **open**)
  - `#1270` (`ATL2-R05` historical closed / separate retirement execution PR pending)

---

## 3. Runtime Telemetry, Fallback & Experience Contracts

- **`AtlasThreeRuntime.getStats()` & `window.__sagatreeAtlas.getState()`:** Exposes `calls`, `triangles`, `geometries`, `textures`, `contextLost`, `lodTier`, `scatterInstances`, `activeMapCount`, `terrain`, and `multiMap` without type escape hatches.
- **`IV-*` (Visual Fidelity & Fidelity Continuity):** Deterministic scene graph builders produce finite bounds across all 3 cameras (`ortho-topdown`, `diorama-oblique`, `perspective`); `lite` preset downscales chunk resolution and memory caps safely without state loss.
- **`CE-*` (Live Context-Loss Recovery):** WebGL context loss sets `contextLost === true`, renders `[data-atlas-context-lost="true"]` (`role="alert"`), and clears automatically on `webglcontextrestored`.
- **`AU-*` (Adaptive Device Support):** Workstation responsive bands preserve touch accessibility (`>= 44px`) and prevent viewport overflow across desktop, tablet (`768×1024`), and phone (`390×844`).

---

## 4. All-Severity Residuals & Risks Table

| Severity | Item | Impact & Disposition |
| --- | --- | --- |
| **Critical** | None | Clear |
| **High** | None | Clear |
| **Medium** | None | Clear |
| **Low** | Software WebGL (SwiftShader) in Chromium CI measures functional correctness, shader/scene graph integrity, and pixel non-emptiness rather than hardware GPU frame-time saturation; synthetic context-loss events validate JS lifecycle wiring rather than physical GPU driver resets | Documented transparently via `softwareVsHardwareCaveat` in `.qa/runs/atl3-q01-three-quality-gate.json`; hardware baseline already anchored in `ADR-ST-11` |
| **Info** | `AtlasGL` / `AtlasLite3D` / `AtlasSpatialViewport` remain present; `#1297` (`ATL3-M01`) and `#1299` (`ATL3-C01`) stay open; R05 (`#1270`) requires a separate retirement PR | Honest status emitted as `RETIREMENT_READY_PENDING_R05_1270` |
