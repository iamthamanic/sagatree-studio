# Desktop Ops — Tauri 2 Alpha (#788 / MIG-703)

SagaTree ships a **Tauri 2** desktop shell (`src-tauri/`) wrapping the existing Vite SPA (`build/`) and launching the **same Node/Hono `server/` host** via `src-tauri/resources/host-sidecar.mjs` (zero second backend, zero external asset downloader, 100% offline bundled assets).

## Alpha Decisions (Owner, 2026-12-25)
- **Targets:** macOS (`.dmg`), Windows (`.msi` / `.exe`), Linux (`.AppImage` / `.deb`).
- **Signing:** Unsigned Alpha for own testers; clear Gatekeeper/SmartScreen notes below.
- **Auto-Updater:** GitHub Releases Ed25519 updater (`tauri-plugin-updater`, endpoint `https://github.com/iamthamanic/sagatree-studio/releases/latest/download/latest.json`). Fails closed when signing key / public key is absent or invalid.
- **Assets:** 100% bundled offline inside the installer.

## One-Time Updater Signing Key Setup (for Ben)

1. Generate an Ed25519 keypair **locally (never commit the private key!)**:
   ```bash
   npx tauri signer generate -w ~/.tauri/sagatree.key
   ```
2. Save the private key contents as GitHub Repository Secret **`TAURI_SIGNING_PRIVATE_KEY`** (and optional password as **`TAURI_SIGNING_PRIVATE_KEY_PASSWORD`**).
3. Copy the printed **public key** string into `src-tauri/tauri.conf.json` → `plugins.updater.pubkey`.
4. Trigger Actions → **Desktop Release** → `dry_run=false` (or push tag `v0.1.0-alpha.1`). When `TAURI_SIGNING_PRIVATE_KEY` is present, CI automatically enables `createUpdaterArtifacts: true` and attaches `.sig` + `latest.json` to the Draft Release.

## Unsigned Alpha Tester Instructions

- **macOS (Gatekeeper):** `xattr -cr /Applications/SagaTree.app` oder Rechtsklick auf *SagaTree* → **Öffnen**.
- **Windows (SmartScreen):** Auf **Weitere Informationen** → **Trotzdem ausführen** klicken.
- **Linux:** `.AppImage` ausführbar machen (`chmod +x *.AppImage`) oder `.deb` installieren.

## Security & Sidecar Invariants
- Binds strictly to loopback (`127.0.0.1`) on an ephemeral free port (port fallback in default mode; exit `4` when `SAGATREE_STRICT_PORT=1`).
- Persists SQLite data and `.host-auth-secret` (`0600`) inside OS `app_data_dir()` (`SAGATREE_DATA_DIR`); zero secrets printed to stdout or exposed to the renderer (`withGlobalTauri: false`).
- Capabilities (`src-tauri/capabilities/default.json`) allow only `core:default` and `updater:default` (no wildcard `shell`/`fs`/`http`).
- Browser dev workflow (`npm run dev` / `npm run host:dev`) stays 100% unchanged.

## Local Verification
```bash
(cd src-tauri && cargo check)
npm run desktop:self-test
node --experimental-strip-types scripts/mig-703-tauri-integration.self-test.mjs
```

## Governance
- Unlocked by **GATE-05 APPROVED** (`ADR-ST-09`, `.qa/evidence/stack-migration-prep/pocs/gate-05/report.json`).
- Public distribution / store release is separately governed by owner release **`releases.DESKTOP-PRODUCT-STORE`** (`Product/Store RELEASE`, approved `2026-11-01`).

## Non-Claims & Open Follow-Ups Before External Alpha Ship
- **Host bundling (Critical follow-up on `#788`):** `src-tauri/tauri.conf.json` currently bundles `resources/host-sidecar.mjs` (not yet a standalone `externalBin` Node + `server/` binary). In a checkout/dev launch `host-sidecar.mjs` boots the real `server/src/bootstrap/main.ts` host; installed GUI builds without a bundled host runtime fall back to the health stand-in until the follow-up bundles `server/` + pinned Node and exposes the dynamic loopback port to the renderer (incl. `tauri://localhost` origin support in `server/src/auth/origin.ts`).
- Linux/Windows installer binaries are only verified once the 3-OS GitHub Actions `Desktop Release` workflow runs.
- Issue `#788` stays open until after the real 3-OS `workflow_dispatch` run, host bundling follow-up, and Ben's explicit Alpha sign-off.
