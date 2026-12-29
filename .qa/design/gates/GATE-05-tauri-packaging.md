# GATE-05 — Tauri + sidecar vs Electron (deferred)

> **Status:** Tauri+Node sidecar **APPROVED** (2026-11-01 owner); PoC fixture PASS; MIG-703 unlocked — desktop **product ship** still requires a further RELEASE  
> **GitHub:** #852 / GATE issue #788 · Prep criteria: #776  
> **Unlocks:** MIG-703 integration — **not** wave-1..6; **not** store ship by silence  
> **Evidence:** `.qa/evidence/stack-migration-prep/pocs/gate-05` · entry `scripts/stack-migration-pocs/gate-05/check.mjs` · release `docs/architecture/migration-owner-release-2026-11-01-gate-05-approved.md`

## Variants

| ID | Approach |
| --- | --- |
| A | **Tauri** shell + Node/sidecar host process (same `server/` binary as Docker) |
| B | **Electron** with embedded or sibling host |

## Reproducible setup (when executed)

1. Package host that serves health + one authenticated read.  
2. Platforms: **macOS, Windows and Linux required** for release; no invented pass if untested.  
3. Measure: cold start, update path, code signing story (notes), SQLite path locations.

## Metrics / PASS criteria

| # | Test | PASS |
| --- | --- | --- |
| 1 | Same host binary as Docker VPS profile | No second backend |
| 2 | Solo mode without network | Works |
| 3 | Secrets not in renderer | Audit |
| 4 | Auto-update threat model documented | Notes |
| 5 | Does not regress browser-dev workflow | AGENTS.md still Vite-first |

## Negative tests

- Renderer process cannot read host DB path or service-role secrets  
- Packaged app cannot silently talk to production URLs by default  
- Update channel mismatch fails closed  

## Decision criteria

Owner selected Variant A Tauri+Node sidecar on 2026-10-23. After wave-6 host+CI green, execute real three-OS PoC; Electron is fallback only on documented mandatory-criterion failure; release still requires explicit evidence and approval.

## On APPROVED

[ADR-ST-09](../../../docs/architecture/ADR-ST-09-gate-05-tauri-sidecar.md); unblock MIG-703.
(Recorded 2026-11-01 — see owner release + architecture-approvals `GATE-05: APPROVED`.)

## Owner source / timing

[Owner target selection #788](https://github.com/iamthamanic/sagatree/issues/788#issuecomment-6364773974) is implementation direction only, not a verified platform acceptance.

## Explicit non-decision / timing

**Do not run this PoC during normal browser migration waves.** No Tauri dependency in product `package.json` until APPROVED.

## Live macOS PoC & Comparison Summary (2026-12-29, Refs #788)

Real release-build execution on **macOS `26.3.1 (a)` (`arm64`, Apple M4 Pro, `24 GiB`)**, baseline `2eab508c17115cdfa34ecfaa3f0a2cf8caeb7feb`.  
Evidence: [`macos-live-poc-report.json`](../../evidence/stack-migration-prep/pocs/gate-05/macos-live-poc-report.json) · [`tauri-vs-electron-comparison.md`](../../evidence/stack-migration-prep/pocs/gate-05/tauri-vs-electron-comparison.md) · [`security-audit.md`](../../evidence/stack-migration-prep/pocs/gate-05/security-audit.md).  
*(Existing fixture-only `report.json` / `observations.json` remain unchanged for `scripts/stack-migration-pocs/gate-05/check.mjs --check`.)*

### Platform Matrix
- **macOS (`darwin arm64`):** `RUN` (Tauri `2.13.1` `.app` + `.dmg` built & executed; isolated Electron `45.8.2` benchmarked in `/tmp` and removed)
- **Linux (`linux`):** `NOT RUN`
- **Windows (`win32`):** `NOT RUN`

### Measured Tauri 2.13 + Sidecar vs. Electron 45.8.2 Highlights
- **Bundle / projected uncompressed size:** Tauri `SagaTree.app` = **`125.73 MiB`** (`.dmg` = **`123.23 MiB`**, projected with `externalBin` Node + `server/` = **`290.53 MiB`**) vs. Electron bare `Electron.app` = **`253.63 MiB`** (projected with `build/` + `server/` = **`528.55 MiB`** — Tauri ~45% smaller).
- **Cold-start → `/health` 200 (3 runs):** Tauri median **`1,156 ms`** (`3,290` / `794` / `1,156 ms`) vs. Electron median **`614 ms`** (`1,953` / `614` / `611 ms`; `did-finish-load` `715 ms`).
- **RSS settled (incl. shared `~248.5 MiB` wrapper + Node host):** Tauri **`579.59 MiB`** (shell+WebKit **`331.11 MiB`**) vs. Electron **`616.14 MiB`** (`4` procs **`367.22 MiB`**).

### PASS / FAIL / NOT RUN Matrix (no masking)

| ID | Criterion | Surface | Status | Key Observation |
| --- | --- | --- | --- | --- |
| G5-LIVE-01 | Same `server/` Node/Hono host (no second backend) | macOS Tauri release | **PASS** | `host-sidecar.mjs` runs `server/src/bootstrap/main.ts` (checkout fallback + `node` in `PATH`; see G5-GAP-01). |
| G5-LIVE-02 | Strict `127.0.0.1` loopback bind | macOS Tauri release | **PASS** | `lsof` confirmed `127.0.0.1:<port>` on all 3 runs. |
| G5-LIVE-03 | Clean AppleEvent quit (0 orphans) | macOS Tauri release | **PASS** | Runs 1–2 exited `0`, port released, `sidecar-alive.json` removed. |
| G5-LIVE-04 | Clean raw `SIGTERM` to Tauri shell (0 orphans) | macOS Tauri release | **FAIL** | Run 3 left both `host-sidecar.mjs` & `server/` orphaned holding port (`SEC-G5-02`). |
| G5-LIVE-05 | Cookie-only Better Auth, `/api/auth/token` disabled | Live sidecar HTTP | **PASS** | `HttpOnly; SameSite=Lax`, `404 JWT_ISSUANCE_DISABLED`, unauth `403`. |
| G5-LIVE-06 | macOS `Origin: tauri://localhost` accepted | Live sidecar HTTP | **FAIL** | `403 INVALID_ORIGIN` / preflight `403 ORIGIN_DENIED` (`SEC-G5-03`). Windows `http://tauri.localhost` → `200`/`204`. |
| G5-LIVE-07 | SQLite WAL persistence in `SAGATREE_DATA_DIR` | macOS Tauri release | **PASS** | `auth.sqlite` + `host.sqlite` WAL, `foreign_keys=1`, `.host-auth-secret` `0600`, world `WO-2NT4E` persisted across restart. |
| G5-LIVE-08 | Asset upload/read + cross-site/unauth fail-closed | Live sidecar HTTP | **PASS** | Upload `201`, authorized/same-origin `200` (`nosniff`, exact bytes), cross-site `403` (requires proxy for `tauri://localhost` `<img>`, `SEC-G5-03`), unauth `401`, persisted after restart. |
| G5-LIVE-09 | Offline bundled SPA (`build/` + Terra Cona assets) | macOS Tauri bundle | **PASS** | `217.80 MiB` compressed into Mach-O binary (`125.34 MiB`). |
| G5-LIVE-10 | WebGL / Solavis E2E against local Node/SQLite host | Playwright Chromium | **PASS** | `e2e/solavis-02-audio-smoke.spec.ts` passed (`34.6s`, 0 Solavis errors). |
| G5-LIVE-11 | Electron 45.8.2 WebGL2 & WebGPU probe | Electron `/tmp` bench | **PASS** | `webgl2=true` (`ANGLE Metal M4 Pro`), `webgpuAdapter=true`, `sandbox=true`. |
| G5-GAP-01 | Standalone `externalBin` Node + `server/` inside `.app` | macOS Tauri bundle | **FAIL** | Only `host-sidecar.mjs` (`10,574 B`) bundled (`SEC-G5-01`). |
| G5-GAP-02 | Dynamic sidecar port exposed to renderer | macOS Tauri shell | **NOT RUN** | Missing Tauri command / same-origin proxy (`SEC-G5-04`). |
| G5-GAP-03 | Ed25519 updater key & mismatch runtime check | 3-OS CI / Owner | **NOT RUN** | `plugins.updater.pubkey` intentionally empty until owner keygen (`SEC-G5-17`). |
| G5-GAP-04 | Windows & Linux native packaging/runtime | Win32 / Linux | **NOT RUN** | Pending 3-OS `Desktop Release` `workflow_dispatch`. |
| G5-GAP-05 | Native WKWebView automated WebGL/Solavis DOM suite | macOS WKWebView | **NOT RUN** | Only Playwright Chromium & Electron probed automatically (`SEC-G5-19`). |

### Security Findings Summary (all severities in [`security-audit.md`](../../evidence/stack-migration-prep/pocs/gate-05/security-audit.md))
- **Critical (1):** `SEC-G5-01` missing standalone `externalBin` Node + `server/` runtime in `.app`.
- **High (3):** `SEC-G5-02` raw `SIGTERM` orphan leak; `SEC-G5-03` `tauri://localhost` rejected (`403`) & cross-site `<img>` blocked; `SEC-G5-04` dynamic port not exposed to renderer.
- **Medium (4):** `SEC-G5-05` floating CI action tags; `SEC-G5-06` double TOCTOU port probe; `SEC-G5-07` CSP loopback wildcard ports & style/wasm directives; `SEC-G5-08` `Secure=false` on loopback HTTP cookies.
- **Low (6):** `SEC-G5-09`..`SEC-G5-14` (`updater:default` scoping, Windows ACL no-op, synchronous setup `sleep`, concurrent draft release jobs / `--locked`, readiness script heredoc, silent SPA-only fallback + pre-health marker / stand-in headers).
- **Info (3):** `SEC-G5-15`..`SEC-G5-17` (`dataDir` username in stdout, 2-process Node wrapper `~55 MiB` overhead, empty `pubkey` fail-closed).
- **Tech-Debt (2):** `SEC-G5-18`..`SEC-G5-19` (fixture-only `check.mjs` + unrun Linux/Win32 & WKWebView DOM automation).

**Decision:** Keep **Variant A (Tauri 2 + Node sidecar)**; keep `#788` **OPEN** until `SEC-G5-01..04`, 3-OS `workflow_dispatch`, Ed25519 key setup, and owner Alpha sign-off are complete.
