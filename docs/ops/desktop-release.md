# Desktop release (Mac / Windows / Linux)

How SagaTree ships **installers** after product Tauri exists (MIG-703).  
This is **separate** from Quality Gates (`verify.yml`) and from VPS/host deploys.

## Mental model

| Path | What users get |
| --- | --- |
| Develop / PR | Browser (Vite) + `verify.yml` — no installers |
| Merge to `main` | Code is integrated — desktop users **do not** auto-get it yet |
| **Desktop Release** | Tag `vX.Y.Z` → CI builds `.dmg` / `.msi` / AppImage → GitHub Release |
| Later | In-app auto-update (Tauri updater + signing) |

Browser/VPS users follow host deploy docs. Desktop downloaders follow this page.

## Pipeline

Workflow: [`.github/workflows/desktop-release.yml`](../../.github/workflows/desktop-release.yml)  
Readiness probe: [`scripts/desktop-release-readiness.mjs`](../../scripts/desktop-release-readiness.mjs)

```text
feature/fix → PR → verify + ECC → merge main
                         │
                         ▼
              tag v1.2.3  (or Actions → Run workflow)
                         │
                         ▼
              Desktop Release
                readiness → test-gate → matrix build → GitHub Release assets
```

### Current state (Tauri 2 Alpha — #788)

- Product `src-tauri/` + `@tauri-apps/{api,plugin-updater,cli}` are active on `main`.
- `workflow_dispatch` with `dry_run=false` builds **macOS + Windows + Linux** installers into a **GitHub Draft Release** tagged `v{version}-alpha.{run_number}` and reports exact installer sizes in `$GITHUB_STEP_SUMMARY`.
- Tag pushes matching `v*-alpha.*` stay **Draft Releases**; non-alpha `vX.Y.Z` tags undraft only after all 3 OS legs succeed.
- One-time Ed25519 updater key setup & unsigned Alpha tester hints (macOS Gatekeeper / Windows SmartScreen): see [`desktop/README.md`](desktop/README.md).

### After product Tauri

1. Bump `package.json` / Tauri version as needed.
2. Ensure `main` is green.
3. Tag and push:

```bash
git checkout main && git pull
git tag -a v0.2.0 -m "SagaTree v0.2.0"
git push origin v0.2.0
```

4. Watch **Desktop Release** on GitHub Actions.
5. Confirm assets on the GitHub Release page.

Or: Actions → **Desktop Release** → Run workflow → `dry_run=false` creates a **draft** GitHub Release tagged `v{package.json version}-alpha.{run_number}` with installers attached. Prefer a real `v*` tag push for public ships — the publish job undrafts only non-alpha tags after every OS matrix leg succeeds, and the tag must match `package.json` version (`v1.2.3` or `v1.2.3-alpha.1`).

## Bugfix / feature → users

1. Fix or feature lands on `main` via normal PR.
2. When desktop users should receive it: cut a **patch** (`v1.2.4`) or **minor** (`v1.3.0`) tag.
3. CI attaches new installers; new downloads get that version.
4. Once updater + signing secrets are configured, installed apps pull the same release automatically.

Do **not** release on every merge unless you explicitly want that velocity.

## Secrets (later)

Configure when public signed builds are required (see Tauri signing docs):

- Apple notarization: `APPLE_CERTIFICATE`, `APPLE_CERTIFICATE_PASSWORD`, `APPLE_SIGNING_IDENTITY`, `APPLE_ID`, `APPLE_PASSWORD`, `APPLE_TEAM_ID`
- Updater: `TAURI_SIGNING_PRIVATE_KEY`, `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`
- Windows Authenticode as applicable

Unsigned internal drafts can ship before certificates exist; store / SmartScreen trust needs signing.

## Related

- Host update/rollback (server binary): [`host/update-rollback.md`](host/update-rollback.md)
- GATE-05 PoC: `.qa/design/gates/GATE-05-tauri-packaging.md`
- Product unlock: MIG-703
