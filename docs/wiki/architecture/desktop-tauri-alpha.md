---
title: Desktop Tauri 2 Alpha & Node Sidecar (#788)
updated: 2026-12-25
status: active
sources:
  - src-tauri/Cargo.toml
  - src-tauri/tauri.conf.json
  - src-tauri/capabilities/default.json
  - src-tauri/src/lib.rs
  - src-tauri/resources/host-sidecar.mjs
  - .github/workflows/desktop-release.yml
  - scripts/desktop-product-tauri.self-test.mjs
  - docs/ops/desktop/README.md
---

# Desktop Tauri 2 Alpha & Node Sidecar (#788)

> Operational guide (signing key setup + Gatekeeper/SmartScreen tester notes): [`docs/ops/desktop/README.md`](../../ops/desktop/README.md).

## Architecture
- **Shell:** Tauri 2 (`src-tauri/`, `@tauri-apps/api@^2`, `@tauri-apps/plugin-updater@^2`, `@tauri-apps/cli@^2`), `withGlobalTauri: false`, capabilities restricted to `["core:default", "updater:default"]`.
- **Sidecar:** `src-tauri/resources/host-sidecar.mjs` launches the **same** Node/Hono `server/src/bootstrap/main.ts` (`--experimental-strip-types`) on `127.0.0.1` using OS `app_data_dir()` as `SAGATREE_DATA_DIR`. No second backend runtime.
- **Secrets:** Better Auth secret stored in `SAGATREE_DATA_DIR/.host-auth-secret` (mode `0o600`), never echoed to stdout or renderer.
- **Ports & lifecycle:** Ephemeral free loopback port by default; fallback on collision unless `SAGATREE_STRICT_PORT=1` (exit `4`); graceful `SIGTERM` on Unix (`5s` wait in `src-tauri/src/lib.rs`, covering the `3s` grandchild timer in `host-sidecar.mjs`, then `SIGKILL` fallback; Windows uses `taskkill /T /F`) on `RunEvent::Exit`.
- **Assets:** Offline bundled SPA assets inside the installer (no external downloader).
- **Known Alpha follow-ups (tracked on `#788`):** Bundling a self-contained `externalBin` Node + `server/` runtime inside the installer and wiring the ephemeral loopback port + `tauri://localhost` origin into the renderer/host auth origin check are required before external tester shipping.

## Auto-Updater & 3-OS Release Workflow
- `tauri-plugin-updater` targets `https://github.com/iamthamanic/sagatree-studio/releases/latest/download/latest.json` (Ed25519; fail-closed without valid signature/pubkey).
- `.github/workflows/desktop-release.yml` builds `macos-latest` (`.dmg`, `.app.tar.gz`), `windows-latest` (`.msi`, `.exe`), and `ubuntu-22.04` (`.AppImage`, `.deb`, `.rpm`, plus `.sig` when signed) into a **GitHub Draft Release** on `workflow_dispatch` (`dry_run=false`) or `v*-alpha.*` tags, reporting exact installer sizes; non-alpha `v*` tags trigger the `publish` job to undraft only when all 3 OS legs pass.
- `createUpdaterArtifacts: false` by default; CI flips it to `true` only when `TAURI_SIGNING_PRIVATE_KEY` secret is present.

## Verification
- `cd src-tauri && cargo check`
- `npm run desktop:self-test` (wired into `npm run test-gate`)
- `node scripts/stack-migration-pocs/gate-05/check.mjs --check`
- Issue `#788` remains open until the 3-OS CI run completes and owner signs off.
