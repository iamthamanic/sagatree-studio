# Design Spec — ATL4-Q01 Unified Worldbuilding Quality Gate (#1318)

- **Slug:** `atl4-q01-worldbuilding-gate`
- **Issue:** [#1318](https://github.com/iamthamanic/sagatree/issues/1318) (`ATL4-Q01` Unified Worldbuilding Gate)
- **Companion Gate:** [#1300](https://github.com/iamthamanic/sagatree/issues/1300) (`ATL3-Q01` — [`atl3-q01-retirement-readiness.md`](./atl3-q01-retirement-readiness.md))
- **Architecture Baseline:** [`atlas-v2-architecture.md`](../../docs/architecture/atlas-v2-architecture.md) · [`ADR-ST-10`](../../docs/architecture/ADR-ST-10-atl2-r01-custom-webgl-product-sot.md) · [`ADR-ST-11`](../../docs/architecture/ADR-ST-11-atl3-r01b-three-renderer-go.md) (`#1296` accepted on `main`) · [`ADR-ST-12`](../../docs/architecture/ADR-ST-12-atl3-s01-tile-lod-streaming.md) (`#1301`/`#1319` closed)
- **Experience & Adaptive Contracts:** [`conductor-experience-contract.md`](../../docs/concepts/conductor-experience-contract.md) (`CE-*`) · [`imagination-first-visualization-contract.md`](../../docs/concepts/imagination-first-visualization-contract.md) (`IV-*`) · [`adaptive-ui-experience-contract.md`](../../docs/concepts/adaptive-ui-experience-contract.md) (`AU-*`)

---

## 1. Purpose & Gate Scope

`ATL4-Q01` is the end-to-end quality gate for Unified Worldbuilding on Real Host SQLite + Better Auth across all 6 SagaTree map hierarchy tiers (`Welt`, `Kontinent Westmark`, `Nordreich`, `Dornhain`, `Taverne Zum Flüstern` / `Schankraum`, `Krypta unter dem Hügel` / `Gruftkammer`).

It ensures that the completed Three.js workstation + continuous world-zoom/streaming slices (`#1301`/`#1319` closed) preserve:

1. **Deterministic Host Persistence & Data Integrity:** Save → reload round-trips keep stable resource and element IDs (`2D`/`3D` parity) and enforce optimistic locking (`409 Conflict` on stale revisions).
2. **Owner / GM / Player / Outsider AuthZ & Redaction:** Unauthenticated HTTP calls return `401`, non-members/outsiders are denied (`403`/`404`), and active player view (`?playerView=true&sagaPublicId=...`) strips GM-only `Krypta` / secret payloads cleanly from HTTP JSON, rendered DOM, scene IDs, and streaming LRU cache keys (`buildAtlasStreamingAuthScopeKey`).
3. **Preset & Streaming Budget Discipline:** `lite` / `balanced` / `high` tiers enforce bounded chunk counts, terrain resolutions, and LRU cache byte/entry caps without unbounded GPU memory growth.
4. **Adaptive UI & Conductor Continuity:** Touch targets stay `>= 44px` with zero horizontal overflow across Phone (`390×844`) and Tablet (`768×1024`) bands (`AU-BANDS`, `AU-TOUCH`, `AU-CONTENT-WIDTH`, `AU-A11Y`), while live WebGL context loss renders non-blocking recovery feedback (`CE-*`) and quality fallback (`lite` ↔ `balanced`) preserves editing continuity.

Custom WebGL (`ADR-ST-10`, `ATLAS_PRODUCT_3D_TARGET === 'custom-webgl-prototype-runtime'`) remains the architectural renderer SoT in docs until separate retirement execution (`R05 #1270` PR); this gate adds independent host/domain/browser verification without touching `AtlasGL`/`AtlasLite3D` removal.

---

## 2. Verification Architecture

| Layer | Artifact | Verified Guarantees |
| --- | --- | --- |
| **Self-Test (Node + Ephemeral Host SQLite)** | [`atl4-q01-worldbuilding-gate.self-test.mjs`](../../scripts/atl4-q01-worldbuilding-gate.self-test.mjs) | Dornhain/Krypta hierarchy & preset streaming caps, `buildAtlasStreamingAuthScopeKey` isolation, Real-Host save/reload ID parity, stale revision `409`, `401`/`403` AuthZ, player redaction, zero escape hatches |
| **Browser E2E (Playwright + Real Host)** | [`atlas-slice7-quality-gate.spec.ts`](../../e2e/atlas-slice7-quality-gate.spec.ts) | Golden Dornhain → Schankraum → Krypta journey across `ortho-topdown` / `diorama-oblique` / `perspective`, non-blank pixel + telemetry assertions, save/reload ID parity, `401` + `?playerView=true` zero-leak check, synthetic `webglcontextlost` → `webglcontextrestored`, `lite` ↔ `balanced` rollback, `390×844` / `768×1024` AU-Gate checks |
| **Pinned Evidence Report** | [`atl4-q01-worldbuilding-gate.md`](../runs/atl4-q01-worldbuilding-gate.md) | Machine-generated run summary + JSON metrics from `ATL4_Q01_WRITE_EVIDENCE=1` |

---

## 3. Contract & Experience Gate Mapping

- **`IV-01` / `IV-02` (Imagination-First):** Unlocated child maps keep honest discrete navigation without fabricated coordinates; camera modes (`ortho-topdown`, `diorama-oblique`, `perspective`) reflect persisted `UnifiedCanvasDoc` geometry; player redaction reveals no hidden room geometry or secrets.
- **`CE-*` (Conductor Experience):** Context-loss alert (`role="alert"`, `[data-atlas-context-lost="true"]`) surfaces clearly during WebGL teardown and clears immediately upon restore without destructive session reset; quality preset downgrade (`lite`) maintains live workflow continuity.
- **`AU-BANDS` / `AU-TOUCH` / `AU-CONTENT-WIDTH` / `AU-A11Y`:** Phone (`390×844`) and Tablet (`768×1024`) workstation controls stay `>= 44px` on primary interactive targets, fit within `scrollWidth <= innerWidth + 1`, and preserve accessible alert/ARIA semantics.

---

## 4. All-Severity Residuals & Risks Table

Per repository policy, every severity band (Critical through Info) is reported transparently below:

| Severity | Status / Item | Impact & Mitigation |
| --- | --- | --- |
| **Critical** | None observed in `ATL4-Q01` scope | — |
| **High** | None observed in `ATL4-Q01` scope | — |
| **Medium** | Pre-existing `WorldAtlasWorkbench`/`useWorldAtlasEditor`/`UnifiedAtlasEditor` edgecases (`spatialHistory` reset on root canvas edits, sticky-conflict retry semantics vs `atl2-c04`/`durability-check`, non-serialized `saveLayers`/`locateChild`) observed during Slice 7 audit | Intentionally kept out of Slice 7 gate-only diff so existing ATL2 durability contracts remain intact; tracked for dedicated follow-up hardening |
| **Low** | Headless Chromium CI uses SwiftShader software WebGL rather than native desktop/mobile GPUs; synthetic `webglcontextlost`/`webglcontextrestored` events exercise JS/DOM recovery paths rather than hardware driver eviction; non-atomic `ensure-starter` creation & metadata `dirtyCanvasRef` sync noted | Mitigated by pairing hardware-evidenced `ADR-ST-11` checks (`M4 Pro`) with CI deterministic functional/state assertions; recommend periodic native GPU spot checks & follow-up starter lock |
| **Info** | Historical `R05` (`#1270`) retirement execution PR and open `#1297` / `#1299` visual milestones remain separate from Slice 7 (`#1318`) | `AtlasGL`, `AtlasLite3D`, and `AtlasSpatialViewport` remain intentionally intact (`RETIREMENT_READY_PENDING_R05_1270`) |
