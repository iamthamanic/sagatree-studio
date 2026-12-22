# Acceptance — ATL2-H04 [GATE H] Atlas V2 Release-Abnahme (#1237)

<!-- atlas-v2-epic: #1196; slice: H04; slug: atl2-h04 -->

- **Issue:** [#1237](https://github.com/iamthamanic/sagatree/issues/1237) (`ATL2-H04`, P0)
- **Verified Base `main` SHA:** `38095f46c2f4aa1db6f05d935aa58e0074d5b9ce` (`38095f46c2`) (includes `#1297` `bcab07753`, `#1299` `fb2b0af13`, `#1327` `38095f46c`)
- **Date:** 2026-12-21
- **Surface Classification:** Mixed (`SETUP` World Atlas authoring/persistence + `PERFORMANCE` live 2D/3D exploration), adaptive surface class **Workstation**
- **ATL2-H04 Baseline Release Verdict:** **`READY`** *(with documented non-blocking residuals below; formal ATL3/R05 renderer retirement stays explicitly separated as `RETIREMENT_READY_PENDING_R05_1270`)*
- **Measurement Class:** `software-rendering (not a GPU hardware performance claim)` — real-hardware `C-PERF-01` runs remain explicitly marked pending under `ADR-ST-11` / `ATL3-Q01`.

---

## Scope & ATL3 Coordination Boundary (#1237 / #1294 / #1300)

Per Issue `#1237` (`ATL3 Coordination — 2026-11-14` & `ATL3 final Gate Nachtrag`):
1. **ATL2-H04 Baseline Release (`READY`):** Certifies the end-to-end implemented Atlas product (Gates A–G, H01, H02, H03 Golden Journey, security/AuthZ redaction, 2D↔3D canonical parity, undo/redo persistence, adaptive desktop/tablet/phone chrome, and regression hygiene) verified fresh against `main @ 38095f46c2f4aa1db6f05d935aa58e0074d5b9ce`.
2. **Formal Renderer Retirement (`RETIREMENT_READY_PENDING_R05_1270`):** `ATLAS_PRODUCT_3D_TARGET` stays `'custom-webgl-prototype-runtime'`, `ADR-ST-10` and `ADR-ST-11` remain unmodified, and legacy `AtlasGL` / `AtlasLite3D` / quarantined `AtlasSpatialViewport` remain intact until a dedicated R05 (`#1270`) retirement/cutover PR. This acceptance report does **not** conflate ATL2 baseline release readiness with legacy renderer deletion or real-hardware GPU certification.

---

## Acceptance Checklist

- [x] **Blockers & Prerequisites Closed:** `#1233` (G05, PR `#1292`), `#1234` (H01, PR `#1304`), `#1235` (H02, PR `#1305`), `#1236` (H03, PR `#1307`), `#1295` (ATL3-V01, PR `#1302`), `#1300` (ATL3-Q01, PR `#1340`), `#1318` (ATL4-Q01, PR `#1340`), `#1297` (ATL3-M01, PR `#1349`), `#1299` (ATL3-C01, PR `#1378`), `#1327` (ATL3-D01, PR `#1379`) — all merged on `main` and `CLOSED`. (`#1296` / `ATL3-R01B`, PR `#1326`, is merged on `main` and tracked `OPEN` under `H04-R02`.)
- [x] **Gates A–G Verified Fresh on `38095f46c2`:** All 30 Gate A–F self-tests (`atl2-a03/a04`, `b01–b05`, `c01–c06`, `d01–d07`, `e01–e05`, `f01–f05`), Gate G (`atl2-g01–g05`), H01, H02, H03, ATL3 (`v01`, `r01b`, `m01`, `c01`, `d01`, `q01`), and ATL4 (`q01`) passed on `38095f46c2`.
- [x] **Real-Host Browser E2Es Verified Fresh on `38095f46c2` (strictly sequential):**
  - `e2e/atl2-h03-golden-journey.spec.ts` — **4/4 PASS** (`54.8s`)
  - `e2e/atl2-g05-gate-g.spec.ts` — **5/5 PASS** (`54.2s`)
  - `e2e/atlas-slice7-quality-gate.spec.ts` — **4/4 PASS** (`1.2m`)
- [x] **SHA-Stamped Browser Screenshots Archived:** 7 fresh, settled, non-blank, SHA-256-unique `38095f46c2`-stamped PNG captures covering default `balanced` (`AtlasThreeWorkstation`: Dornhain diorama/top-down, Krypta diorama, Taverne top-down, tablet `768×1024`, phone `390×844`) plus `lite` fallback (`AtlasLite3D`: Welt top-down) in `.qa/evidence/atl2-h04-release-acceptance/manifest.json`.
- [x] **Duplicate / Dead-Code & `#94` Boundary Audit Completed:** Every Atlas 3D module audited and classified honestly (see `.qa/runs/atl2-h04-release-acceptance.md`).
- [x] **Quality & Security Gates Green:** `npm run lint`, `npm run typecheck`, `npm run test-gate` (including `architecture-boundary-check`, secrets diff scan, high+ dependency audit, and `atl2-h04-release-acceptance.self-test.mjs`), `atl2-h02-docs-sync.self-test.mjs`.
- [x] **Zero Type Escape Hatches:** Touched H04 files contain zero `as any`, `as unknown as`, `@ts-ignore`, `@ts-expect-error`, `@ts-nocheck`, `eslint-disable`, or `lucide-react`.

---

## Actual Render Path per Main Feature (Transparent Accounting)

`AtlasNative3dEditor.tsx:478` evaluates `useThreeWorkstation = Boolean(doc) && graphicsPresetId !== 'lite' && !threeFailed`:

| Feature / Preset | Mounted Host Component | Actual Engine / Output | Authority & Redaction Path |
| --- | --- | --- | --- |
| 3D Atlas — `high` preset | `AtlasThreeWorkstation` | `AtlasThreeRuntime` (Three.js PBR, `2048px` shadows, maxDpr `2` / `1.5` indoor) | Host `party-map-projection.ts` + pre-scatter `isPlayerView` filter + `sceneKey` (`p0`/`p1`) |
| 3D Atlas — `balanced` preset (default) | `AtlasThreeWorkstation` | `AtlasThreeRuntime` (Three.js PBR, `1024px` shadows, maxDpr `1.5` / `1.25` indoor) | Same as above |
| 3D Atlas — `lite` preset | `AtlasNative3dLegacyHost` → `mountAtlasPrototype3d` | `AtlasLite3D` (Canvas2D software projection; `preferSoftwareFallback: true`) | Host `party-map-projection.ts` |
| 3D Atlas — mount failure on `high`/`balanced` | `AtlasNative3dLegacyHost` (`threeFailed = true`) | `AtlasGL` (if `webgl2` or `webgl` succeeds) else `AtlasLite3D` | Host `party-map-projection.ts` |
| 2D Authoring Canvas | `UnifiedAtlasEditor` (`surfaceMode === '2d'`) | HTML5 2D Canvas (`UnifiedCanvasDoc` canonical SoT) | Owner-scoped Host write (`42501`/`403` for non-owners) |
| Top-Down Satellite View (`ortho-topdown`) | `AtlasThreeWorkstation` (`high`/`balanced`) / `UnifiedAtlasEditor` 2D (`lite`) | `resolveAtlasSatelliteRenderProfile` (`waterTopDownFactor`/`meadowTopDownFactor = 1` → `uTopDown`, crisp ortho lighting, truthful scale HUD) | Identical canonical IDs across all 3 cameras (`C-CAM-01`) |
| Scene Content Density (`D-DEN-01`, `K-DEN-01`) | `AtlasThreeWorkstation` (`high`/`balanced`) | `buildAtlasSceneScatter` (`InstancedMesh`, non-persisted `scat-*`, `0` violations) + 16 Dornhain / 10 Krypta canonical objects | Pre-scatter `secret === true` stripping (`0` revealing voids) |

---

## All-Severity Residuals Summary

Full detailed table in [`.qa/runs/atl2-h04-release-acceptance.md`](../runs/atl2-h04-release-acceptance.md) and machine-readable [`.qa/runs/atl2-h04-release-acceptance.json`](../runs/atl2-h04-release-acceptance.json):

- **Critical:** 0
- **High (2 governance/tracking items — non-blocking for ATL2 baseline release):** `H04-R01`, `H04-R02`
- **Medium (6 items — audit + carried-forward `atl4-q01` + UI overlaps):** `H04-R03`–`H04-R06`, `ATL4-M1`, `H04-R18`
- **Low (9 items):** `H04-R07`–`H04-R11`, `H04-R15`–`H04-R17`, `ATL4-L1`
- **Info (3 items):** `H04-R12`–`H04-R14`
