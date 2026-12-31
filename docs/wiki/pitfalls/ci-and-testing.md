---
title: CI & Testing Pitfalls
updated: 2026-12-29
status: active
sources:
  - .github/workflows/verify.yml
  - .github/workflows/stack-migration-baseline.yml
  - .github/workflows/stack-migration-pocs.yml
  - .github/workflows/ecc-merge-gate.yml
  - scripts/stack-migration-db/atlas-product.spec.ts
  - scripts/stack-migration-prep-check.mjs
  - scripts/browser-e2e-shard.mjs
  - .qa/merge-gate.yaml
---

# CI & Testing Pitfalls

## 1. SwiftShader Software WebGL Timeout (`atlas-product.spec.ts:73`)
- **Symptom:** `Atlas isolated real product journey` failed with `Test timeout of 90000ms exceeded` in `scripts/stack-migration-db/atlas-product.spec.ts:73` (historically testing two concurrent atlas copies), e.g. CI run `51762605170`.
- **Root cause:** `ownerContext` stayed open (`document.hidden === false`) while `playerContext` opened a second concurrent Three.js WebGL atlas on the same SwiftShader software GPU process (2 vCPUs). `src/infrastructure/world/atlas-three/atlas-three-runtime-loop.ts` (L60, L140; extracted from `atlas-three-runtime.ts` in Slice 3 `#1448`) continued rendering idle frames every `250ms` in `ownerContext`, causing contention until teardown hit 90s (`ownerContext.close()`).
- **Fix:** `ownerContext` is now closed in its own `try/finally` before opening `playerContext`, `expectProductAtlasSurface` uses a `60s` surface wait, and Test 3 sets `test.setTimeout(150_000)` for two sequential SwiftShader boots with zero overlap. Never open concurrent live WebGL contexts in SwiftShader CI specs.

## 2. Stack-Migration Contract Hashes (`mig-002.json`)
- Changes under `src/infrastructure/**`, RPC signatures, or Edge/infra inventories can fail `npm run check:stack-migration-prep` (note: `.github/workflows/stack-migration-contracts.yml` and the legacy `RPC source regeneration and migration contracts` check were retired in Slice 4 / `#1328` after Ben removed the two legacy Supabase checks from ruleset `25743850` on 2026-12-25; the SQLite atomicity/crash proof `scripts/stack-migration-pocs/gate-04/check.mjs --check` moved to `.github/workflows/stack-migration-pocs.yml`).
- When those files legitimately change, refresh the generated `.qa/intake/edge-infra-contracts/*` inventories and re-pin `.qa/evidence/stack-migration-prep/completion/mig-002.json`, then verify `npm run check:stack-migration-prep` passes.

## 3. Git Worktree Isolation & `no --delete-branch`
- **Never** edit the active main checkout when parallel agents/sessions run on it; create a fresh worktree off `origin/main` (`git worktree add ../sagatree-wt-<name> -b <branch> origin/main`).
- **Never** pass `--delete-branch` to `gh pr merge` from a worktree: `gh` attempts to switch/delete the local branch while `main` is checked out in another worktree. Use `gh pr merge <num> --repo iamthamanic/sagatree-studio --squash`; `.github/workflows/branch-hygiene.yml` deletes merged remote branches automatically, then remove the worktree and local branch via `git worktree remove` + `git branch -D`.

## 4. `npm run test-gate` Local Artifact Noise
- Local runs of `npm run test-gate` may modify generated files under `.qa/evidence/`, `.qa/runs/`, or `.qa/fixtures/`.
- Always check `git status` / `git diff --stat` before committing and restore unintended generated `.qa/` outputs.

## 5. 8-Shard Browser E2E, Docs-Only Fast-Path & Merge Gate Policy
- `.github/workflows/verify.yml` runs a lightweight `changes` job (`scripts/ci-docs-only-check.mjs`). Pull requests touching **only** root `*.md` or `docs/**/*.md` (excluding runtime-consumed `docs/sagatree core rules.md`, empty diffs, or push events) skip the 8 Browser E2E shards while `test-gate` and `composition-gate` still run. The `Browser E2E` aggregator fails closed if `changes` fails or if shards are skipped without `docs_only=true`.
- Otherwise, `verify.yml` shards Playwright across 8 parallel jobs using LPT duration balancing (`scripts/browser-e2e-shard.mjs`) + `~/.cache/ms-playwright` Chromium cache (`npx playwright install-deps chromium` always runs for OS shared libs).
- Required GitHub check name stays `Browser E2E` via the lightweight aggregator job (`needs: [changes, browser-e2e-shard]`).
- `.qa/merge-gate.yaml` sets `requireKodusReview: false` (owner decision 2026-12-22, PR `#1383`): `ECC Merge Gate` skips Kody polling immediately while keeping unresolved review threads and required checks fail-closed.
- `scripts/stack-migration-db/product-run.mjs` enforces fail-closed reporting (`expected >= 3`, `unexpected === 0`, `skipped === 0`, `flaky === 0`; tested by `scripts/atlas-product-fail-closed.test.mjs`).

## 6. Hardening Sprint Pitfalls (PRs `#1438`–`#1440` & Slice 4)
- **Vite `__vitePreload` hoist (`vite.config.ts`):** Rollup can hoist Vite's preload helper into a heavy manual chunk (e.g. `gltf-transform`), forcing an eager `<link rel="modulepreload">` on boot. Always route `vite/preload-helper` and `\0vite/` to `'vendor'`.
- **Reused `<canvas>` + `forceContextLoss()`:** Calling `renderer.forceContextLoss()` inside `dispose()` kills subsequent runtimes mounted onto the same DOM element (e.g. `ItemModelPreview` on `modelUrl` change) unless keyed (`key={modelUrl}`) or recreated.
- **Asset/doc retention (`#1328`):** `archive/supabase-legacy/` (`1.58 MiB` / `1,656,515 B`) has zero runtime references from `src/` or `server/`, but is **retained read-only** as fixture data for `GATE-01`, `GATE-04`, `PostgreSQL baseline`, the licensing audit (`docs/licensing/status.json`), and `102` scripts wired in `scripts/test-gate.mjs` (including `mig-*.self-test.mjs` parity tests). The two legacy Supabase checks were removed from ruleset `25743850` on 2026-12-25 and from `.qa/merge-gate.yaml` in Slice 4 (PR `#1449`, `chore/deep-clean-s4-close-1328`). `public/terra-cona/` (`40.95 MiB`, renamed from `public/auenwelt/`) and `server/src/application/terra-cona-provision/` (renamed from `auenwelt-provision/`) are active runtime assets — keep them; `dornhain-default-world-mirror.ts` and Dornhain bootstrap seeders were removed in Slice 2 (PR `#1447`, `chore/deep-clean-s2-dornhain-cutover`).
- **Legacy `isInertSupabaseEnv()` E2E skip:** `e2e/saga-workspace-phase-2-3-verify-ui.spec.ts` still skips under the Node/SQLite host due to a legacy Supabase guard (tracked as Tech-Debt under `#568`).

## 7. 800-LOC Ratchet Gate (`#1448`) & Known CI Timing Flakes
- **Rule:** `scripts/loc-ratchet-check.mjs` (wired into `scripts/architecture-boundary-check.mjs` and `scripts/test-gate.mjs`) enforces a **hard `800` LOC cap** on every new product code file under `src/` and `server/src/` (`.ts/.tsx/.mts/.cts/.js/.jsx/.mjs/.cjs`, excluding only `node_modules`, `src/lib/i18n/locales/**`, `__tests__/**`, `*.test.*`, `*.spec.*`).
- **Ratchet pins:** Existing files `> 800` LOC live in `.qa/loc-ratchet.json` (`59` files pinned as of `2026-12-29`: `18 > 1,000` LOC, `3 > 1,200` LOC generated/retiring only, `0` handwritten `> 1,200` LOC). Pinned files may only shrink; when shrunk below `800` LOC, prune their stale pin.
- **Self-test:** `scripts/loc-ratchet.self-test.mjs` (8/8 PASS).
- **Known CI timing flakes (Low/Medium tech-debt):**
  - `e2e/mp-u02-dice-ui.spec.ts:260` checks that `hintText` does not contain `'47'` (roll modifier `+47`), which collides with wall-clock timestamps like `03:47:54`.
  - `e2e/terra-cona-city-interiors.spec.ts:297` previously failed under heavy SwiftShader load because `WorldAtlasWorkbench.tsx:801` omitted the `editor.map?.id === pendingBuildingRestore.mapId` guard and `useAtlasThreeTerraConaLifecycle.ts:119` expired after `40 × 100ms = 4s` before Dornell re-mounted. Fixed in PR `#1451` (`editor.map?.id` guard + `150 × 100ms = 15s` poll budget).

## 8. Security Guardrails & Hardening (`#1494`)
- **No ESLint dependency:** Repo uses custom `scripts/lint.mjs` + `scripts/architecture-boundary-check.mjs`. Security rules run natively via `scripts/security-guardrails-check.mjs` inside `architecture-boundary-check.mjs` (and therefore `npm run test-gate`):
  - Bans `VITE_*` env vars matching underscore-bounded `SECRET|TOKEN|KEY|PASSWORD|PRIVATE|AUTH` (allowlist: `VITE_SAGATREE_HOST_AUTH_URL`).
  - Bans `innerHTML`, `outerHTML`, `insertAdjacentHTML`, `document.write`, `dangerouslySetInnerHTML`, `eval()`, and `new Function()` in `src/` (frozen retiring allowlist: `atlas-prototype-runtime.mjs`, `src/shared/ui/chart.tsx`).
  - Bans `node:fs`/`fs` imports, direct `fs` writes, and `assets/internal/*` imports inside `server/src/api/**`.
  - Bans unsafe `${...}` template interpolation inside `.prepare(...)`, `.exec(...)`, and `sql.raw(...)` across `server/src/**` (allows pure `?` placeholders, compile-time `ALL_CAPS` constants, and a frozen 5-file migration/internal allowlist).
- **Route security policy registry:** `server/src/http/route-security-policy.ts` (re-exported from `server/src/http/route-registry.ts`) declares explicit `access`, `rateLimit`, and `requestSchema` for all `231` mounted Hono routes + Better Auth `/api/auth/*` (no open default). Enforced 1:1 by `server/src/__tests__/security-guardrails.test.ts` (wired in `scripts/test-gate.mjs`).
- **Auth & Upload hardening:** Persistent SQLite IP rate limits and cross-IP per-account exponential lockouts live in `server/migrations/0044_auth_rate_limits.sql` (SHA-256 digests only, no raw PII). `resolveClientIpFromHeaders()` selects the right-side hop via `SAGATREE_TRUST_PROXY_HOPS`. Uploads validate through `validatedUpload()` / `validateStoredAssetMime()` (magic bytes + active-markup rejection incl. UTF-16) and non-inline assets return `Content-Disposition: attachment` + `X-Content-Type-Options: nosniff`.
- **CI secret scan:** `.github/workflows/verify.yml` runs pinned `gitleaks v8.30.1` (SHA-256 verified) inside the `Test Gate` job.

## 9. Local Host Error Diagnostics (`#1558`)
- Every Host HTTP request carries `X-Request-Id` (`resolveOrCreateRequestId()` in `server/src/http/host-error-logger.ts`). Unhandled/5xx errors in `create-app.ts` (skipping expected `/health` `503`), `route-registry.ts`, and `create-host.ts` write redacted JSON Lines (redacts credentials, headers, quoted/JSON/prefixed key-value secrets, URL creds, emails; omits bodies/cookies/query params) to `SAGATREE_DATA_DIR/logs/host-errors.jsonl` with `O_NOFOLLOW` symlink rejection and size rotation (`.1..3`, default `5 MiB`).
- Read-only CLI: `npm run logs:errors -- --since 1h`, `--request <id>`, `--limit <n>`, `--json`, `--stack`, `--data-dir <path>` (`scripts/read-host-logs.mjs`, ANSI-stripped output, rejects symlinks and invalid flags).
- Shared redactor `redactLogSecret()` also powers `server/src/bootstrap/main.ts` (`redactStartupError`) and `server/src/bootstrap/create-host-lifecycle.ts` (`redactLogMessage`).
