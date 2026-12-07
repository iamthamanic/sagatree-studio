# Feature: ATL4-Q01 Unified Worldbuilding Quality Gate (#1318)

<!-- atlas-v2-epic: #1196; slice: ATL4-Q01; slug: atl4-q01 -->

## Intent

Independent Real-Host, domain, and browser quality gate for `#1318` (`ATL4-Q01`): verify golden 6-tier worldbuilding persistence (`Dornhain` → `Taverne` / `Schankraum` → `Krypta` / `Gruftkammer`), `409` revision protection, strict GM/Player/Outsider AuthZ & redaction, adaptive UI compliance (`AU-*`), live resilience (`CE-*`), and visual telemetry parity (`IV-*`).

## Preconditions

- `main` includes `#1296` (`ADR-ST-11` accepted on `main`), `#1295` (`ATL3-V01` closed), `#1298` (`ATL3-G01` closed), and `#1301` / `#1319` (`ATL3-S01` / `ATL4-S02` closed)
- `#1297` (`ATL3-M01`) and `#1299` (`ATL3-C01`) remain open follow-up visual features; `#1270` (`ATL2-R05`) separate retirement execution PR remains pending
- Host Better Auth + SQLite runtime available for self-test and `browser-e2e-with-host`

## Happy Path

- [x] Golden Dornhain world hierarchy (`Welt` → `Kontinent Westmark` → `Nordreich` → `Dornhain` → `Taverne Zum Flüstern` / `Schankraum` → `Krypta unter dem Hügel` / `Gruftkammer`) verified in Host + Browser E2E
- [x] Non-destructive save → reload round-trip preserves stable element/resource IDs (`2D`/`3D` ID parity)
- [x] Stale-revision write rejected cleanly with HTTP `409 Conflict` (no silent overwrite)
- [x] Streaming cache budgets (`maxEntries <= 40` balanced / preset-scaled `maxCacheBytes`) and AuthZ scope isolation (`buildAtlasStreamingAuthScopeKey`) enforced
- [x] All 3 camera modes (`ortho-topdown`, `diorama-oblique`, `perspective`) render non-blank frames with active telemetry (`calls`, `triangles`, `geometries`, `textures`, `contextLost === false`)
- [x] Zero TypeScript/ESLint escape hatches (`as any`, `as unknown as`, `@ts-ignore`, `@ts-expect-error`, `@ts-nocheck`, `eslint-disable`) in Slice 7 deliverables and `src/infrastructure/world/atlas-three/**`

## Security & Redaction Coverage

- [x] Unauthenticated Host API access denied (`401`)
- [x] Outsider/stranger access denied (`403` / `404`)
- [x] Player view (`?playerView=true&sagaPublicId=...` + active Host player projection) strips `Krypta` and GM secret metadata from HTTP payloads, DOM, `getState().ids`, and LRU cache keys (`authScopeKey`)

## Adaptive UI (`AU-*`), Conductor (`CE-*`) & Imagination-First (`IV-*`)

- [x] **`AU-BANDS` / `AU-TOUCH` / `AU-CONTENT-WIDTH` / `AU-A11Y`:** Mobile (`390×844`) and Tablet (`768×1024`) workstation controls meet `>= 44px` minimum touch target and `scrollWidth <= innerWidth + 1`; alert banners use semantic `role="alert"`
- [x] **`CE-*` (Live Continuity):** Synthetic `webglcontextlost` triggers `contextLost === true` and visible `[data-atlas-context-lost="true"]` alert; `webglcontextrestored` restores live rendering (`contextLost === false`, `calls > 0`); `lite` ↔ `balanced` preset toggle recovers cleanly with zero uncaught errors
- [x] **`IV-01` / `IV-02`:** Rendered scenes derive strictly from persisted geometry and honor player redaction without fabricated locations

## Verification Artifacts

- Self-test: [`scripts/atl4-q01-worldbuilding-gate.self-test.mjs`](../../scripts/atl4-q01-worldbuilding-gate.self-test.mjs)
- Browser E2E: [`e2e/atlas-slice7-quality-gate.spec.ts`](../../e2e/atlas-slice7-quality-gate.spec.ts)
- Design spec: [`atl4-q01-worldbuilding-gate.md`](../design/atl4-q01-worldbuilding-gate.md)
- Evidence run: [`atl4-q01-worldbuilding-gate.md`](../runs/atl4-q01-worldbuilding-gate.md)
- Architecture index: [`atlas-v2-architecture.md`](../../docs/architecture/atlas-v2-architecture.md)

## All-Severity Residuals & Caveats

| Severity | Item | Disposition |
| --- | --- | --- |
| **Critical** | None | Clear |
| **High** | None | Clear |
| **Medium** | Pre-existing workbench multi-map `spatialHistory` reset & conflict-retry UI edges observed in Slice 7 audit | Preserved unchanged in Slice 7 gate PR (separate hardening item so existing ATL2 durability contracts stay green) |
| **Low** | Chromium CI executes over SwiftShader software WebGL; `webglcontextlost`/`webglcontextrestored` uses synthetic DOM events in headless E2E; pre-existing `ensure-starter` race & metadata ref sync noted | Documented non-blocking caveats alongside hardware evidence in `ADR-ST-11` |
| **Info** | `AtlasGL`/`AtlasLite3D`/`AtlasSpatialViewport` remain preserved until dedicated `#1270` (`R05`) PR; `#1297` and `#1299` remain open | Preserved by design (`RETIREMENT_READY_PENDING_R05_1270`) |
