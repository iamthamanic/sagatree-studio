# GATE-05 Comparison: Tauri 2 + Node Sidecar vs. Electron (#788)

> **Baseline:** `main` @ `2eab508c17115cdfa34ecfaa3f0a2cf8caeb7feb`  
> **Host:** macOS `26.3.1 (a)` (`arm64`, Apple M4 Pro, `24 GiB` RAM), Node `v22.22.3`, Rust `1.101.0`, Tauri `2.13.1`, Electron `45.8.2` (`Chromium 156.0.8078.159`).  
> **Structured data:** [`macos-live-poc-report.json`](macos-live-poc-report.json) · **Security audit:** [`security-audit.md`](security-audit.md)

## Measured Side-by-Side Comparison

| Dimension | Variant A: Tauri 2.13 + Node Sidecar | Variant B: Electron 45.8.2 + Node Sidecar | Winner / Note |
| --- | --- | --- | --- |
| **Bare Shell / Bundle (before SPA+server)** | Full `SagaTree.app` (incl. compressed `build/`) = **`125.73 MiB`** (Mach-O binary alone = `125.34 MiB`; `.dmg` = **`123.23 MiB`**; `host-sidecar.mjs` = `10,574 B`) | Bare `Electron.app` = **`253.63 MiB`** (before `build/` or `server/`) | **Tauri** (~2× smaller base) |
| **Projected Uncompressed (with `build/` + `server/` + Node)** | **`290.53 MiB`** (`125.73` `.app` + `107.68` Node + `3.88` `server/src` + `53.05` `server/node_modules` + `0.19` `migrations`) | **`528.55 MiB`** (`253.63` `Electron.app` + `217.80` `build/` + `57.12` `server/`; reuses Electron Node) | **Tauri** (~**45% smaller**) |
| **Cold-Start → `/health` 200 (3 runs)** | Run 1: `3,290 ms` (DB init) · Run 2: `794 ms` · Run 3: `1,156 ms` · **Median: `1,156 ms`** | Run 1: `1,953 ms` (DB init) · Run 2: `614 ms` · Run 3: `611 ms` · **Median: `614 ms`** (`did-finish-load`: `715 ms`) | **Electron** slightly faster on warm cache (no embedded asset decompression; Tauri ran first on cold OS cache) |
| **RAM / RSS (idle settled, total)** | **`579.59 MiB`** median (Run 3: Shell `121.67` + WebKit XPC `207.59` + wrapper `55.59` + host `194.73`; Run 2 total `579.08`, Run 1 `579.94`) | **`616.14 MiB`** median (Run 3: `4` Electron procs `366.72` + wrapper `55.28` + host `194.14`; Run 2 total `616.66`, Run 1 `615.58`) | **Tauri** (~**36.5 MiB** / 6% lower total; **~10% lower** shell+webview) |
| **Wrapper Overhead Observation** | Both stacks currently spawn **2 Node processes** (`host-sidecar.mjs` ~`55.5 MiB` + `server/src/bootstrap/main.ts` ~`193 MiB` = **`~248.5 MiB`**) | Same `~248.5 MiB` shared sidecar | Removing the wrapper hop saves **~`55 MiB`** RSS in both |
| **Shutdown: AppleEvent Quit** | **PASS** — exit `0`, 0 orphans, port released, `sidecar-alive.json` removed | **PASS** — exit `0`, 0 orphans, `sidecar-alive.json` removed | Tie |
| **Shutdown: Raw `SIGTERM` to Shell** | **FAIL** — `sagatree` exits immediately on `SIGTERM` without `RunEvent::Exit`; **both Node processes stay orphaned** holding `127.0.0.1:<port>` | **PASS** — `before-quit` handler ran and terminated sidecar cleanly (0 orphans) | **Electron** (Tauri needs Unix signal handler in `lib.rs`!) |
| **WebGL2 / WebGPU** | Uses OS WebView: **WKWebView** (macOS), **WebView2/Chromium** (Windows), **WebKitGTK** (Linux). Native WebKit differs across OSes; `e2e/solavis-02-audio-smoke.spec.ts` **PASS** (`34.6s`) in Playwright Chromium against the local host. Native WKWebView DOM probe = **`NOT RUN`**. | Unified **Chromium `156` / ANGLE** across all 3 OSes. Verified live: `webgl2=true` (`ANGLE Metal Renderer: Apple M4 Pro`), `webgpuApi=true`, `webgpuAdapter=true`. | **Electron** on renderer consistency; **Tauri** requires explicit WebKitGTK/WKWebView test matrix |
| **Code Signing & Auto-Update** | Built-in `tauri-plugin-updater` (`2.14.1`) with **Ed25519** + `latest.json` via GitHub Releases (fail-closed if key/pubkey absent). OS signing: macOS Developer ID + Notarization, Windows Authenticode, Linux AppImage/deb (`NOT RUN` yet). | `electron-updater` / Squirrel.Mac (typically requires external package + publisher config). Same OS signing requirements. | **Tauri** (native lightweight Ed25519 updater) |
| **Security Model & Attack Surface** | Rust shell, explicit CSP, `withGlobalTauri: false`, capabilities `["core:default", "updater:default"]` (zero wildcard `shell`/`fs`/`http`). No bundled Node in renderer. **Gaps:** `tauri://localhost` rejected by `server/src/auth/origin.ts`; cross-site `<img src>` to `127.0.0.1` rejected (`403`). | Chromium multi-process sandbox (`contextIsolation: true`, `nodeIntegration: false`, `sandbox: true` verified via `ReferenceError: process is not defined`). Larger Chromium CVE surface (~254 MiB binary); requires explicit IPC bridge discipline. | **Tauri** (smaller default privilege surface) |
| **Platform Packaging Status** | macOS `arm64`: **RUN (`SagaTree.app`, `.dmg`)** · Linux: **`NOT RUN`** · Windows: **`NOT RUN`** | macOS `arm64`: **RUN (unbundled dev bench in `/tmp`)** · Linux: **`NOT RUN`** · Windows: **`NOT RUN`** | Neither has 3-OS release proof yet |

## Architectural Conclusion (per Owner Decisions `2026-10-23` / `2026-11-01`)

**Variant A (Tauri 2 + Node Sidecar) remains confirmed** — no mandatory criterion requires switching to Electron:
- Same `server/` Node/Hono + Better Auth + SQLite host as Docker/VPS (zero second backend).
- **~45% smaller** projected uncompressed footprint (`290.53 MiB` vs `528.55 MiB`) and lower shell+webview RAM (`~331 MiB` vs `~367 MiB`).
- Native Ed25519 GitHub Releases updater already wired in `.github/workflows/desktop-release.yml`.

**However, desktop product ship is NOT ready until these verified gaps are closed (tracked on `#788`):**
1. **Standalone `externalBin` bundling** of pinned Node + built `server/` inside `SagaTree.app` (currently only `host-sidecar.mjs` is bundled; release worked locally only via `CARGO_MANIFEST_DIR` checkout fallback).
2. **macOS `SIGTERM` orphan fix** in `src-tauri/src/lib.rs` (catch `SIGTERM`/`SIGINT` on Unix or supervise parent PID inside `host-sidecar.mjs` so raw `SIGTERM` never leaks Node processes).
3. **Renderer ↔ Sidecar same-origin / port wiring** (fixes both `Origin: tauri://localhost` → `403 INVALID_ORIGIN` and cross-site `<img src>` → `403 ORIGIN_DENIED` in one architecture move — serving the SPA from the loopback host or proxying via a Tauri command/custom protocol avoids weakening `server/src/auth/origin.ts`).
4. **3-OS packaging & WKWebView/WebKitGTK WebGL2 smoke** (`workflow_dispatch` `dry_run=false` on macOS, Windows, Linux) + one-time Ed25519 `TAURI_SIGNING_PRIVATE_KEY` / `plugins.updater.pubkey` setup + Ben's Alpha sign-off.
