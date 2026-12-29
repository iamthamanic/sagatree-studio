# Composition Gate — security-hardening-1494

- HEAD_SHA: 144eb1fba2f35fd1660b9b2d51196a620612f92c
- BASE_SHA: 335abc23ad10291f3716bc38e5fe82353a441690
- Date: 2026-12-29
- Verdict: CLEAR
- Acceptance tier: wired-host
- Deferred integration: none — all hardening paths are mounted directly in create-host/create-app and verified by server/src/__tests__/security-guardrails.test.ts

## Event
Unauthenticated, authenticated, and hostile clients hit the SagaTree Host HTTP layer (Better Auth cookie endpoints, asset upload/read endpoints, bounded JSON mutation routes, and Atlas UI panel fold button) under the `#1494` hardening & secure-by-default guardrails.

## Hop chain
`src/App.tsx` (dead `devtrack` removed) + `AtlasNative3dEditor.tsx` → `atlasPanelFoldButton.ts` (safe DOM/SVG, zero `innerHTML`) | `server/src/bootstrap/create-host.ts` → `wrapCookieAuthHandler({ db })` → `resolveNodeClientIp()` (right-side trusted proxy hop) → `createAuthRateLimitStore({ db })` → SQLite `0044_auth_rate_limits.sql` (`auth_ip_rate_limits`, `auth_account_lockouts`, registered under `identity` in `table-ownership.ts`) | `server/src/http/route-registry.ts` → `HOST_ROUTE_SECURITY_POLICIES` (`231` mounted Hono routes) → `server/src/api/{asset,catalog,create-app,item-thumbnail,saga-definition,world-atlas}-routes.ts` → `readBoundedRequestText` + `LocalAssetStore.publish()` → `validateStoredAssetMime()` / `validatedUpload()` → `GET /api/v1/assets/:assetId` (`nosniff` + `Content-Disposition: attachment` for non-inline assets) | CI: `scripts/security-guardrails-check.mjs` in `scripts/architecture-boundary-check.mjs` + `server/src/__tests__/security-guardrails.test.ts` in `scripts/test-gate.mjs` + pinned `gitleaks v8.30.1` in `.github/workflows/verify.yml`.

## Simulations
| Case | Intended | Composed | Result |
|------|----------|----------|--------|
| N-actors / cross-IP lockout & IDOR | Multiple IPs attacking one email trigger identical `429` account lockout without enumeration; user B cannot read user A's assets or escalate via `body.role`/`ownerUserId`. | `auth-rate-limit-store.ts` persists SHA-256 digests in SQLite across handler restarts; only `401` on `/api/auth/sign-in/email` increments lockout; `permissions.authorize` denies stranger reads/touches before handlers execute. | pass |
| Invalid/missing / MIME spoof / oversized body | Spoofed `X-Forwarded-For` left hops, `>16 KiB` sign-in JSON, fake `image/png`, UTF-16 `<script>`, bad GLB v0, invalid `validatedUpload` category `'toString'`, and oversized JSON bodies fail closed. | `resolveClientIpFromHeaders` selects right-side trusted hop; `wrapCookieAuthHandler` returns `413` on `>16 KiB`; `validateStoredAssetMime` checks binary magic bytes first (allowing PNG XMP) and rejects active markup on non-binary types; `Object.hasOwn` guards category lookup; `readBoundedRequestText` caps `catalog`/`item-thumbnail`/`saga-definition`/`world-atlas` (incl. `8192` B presence cap). | pass |
| Two consumers / crash / restart | Auth rate-limit & lockout survive host restarts; `PassThrough` replay proxy strips `transfer-encoding` and normalizes `content-length`; `response.end()` wraps `recordOutcome()` in `try/catch` and caps buffered response at 1 MiB. | SQLite `BEGIN IMMEDIATE` serializes concurrent updates; table pruning caps rows at `5000`; `scrubAuthResponseHeaders` strips `set-auth-token`, `content-length`, `transfer-encoding`; `HEAD`/`204`/`304` skip `content-length` rewrite. | pass |

## Flags
| Tag | Severity | Hops | Why local review missed it | Fix |
|-----|----------|------|----------------------------|-----|
| `auth-lockout-4xx` | high | `wrap-auth-handler` → `auth-rate-limit-store` | Initial draft counted all `4xx` on `/api/auth/sign-in/*`, allowing unauth `400`/`403`/`404` DoS lockout | done: restricted strictly to `/api/auth/sign-in/email` and HTTP `401` |
| `binary-xmp-false-positive` | medium | `local-asset-store` → `asset-mime-guard` | Running `looksLikeActiveMarkup` before magic-byte check could reject valid PNG/JPEG with XMP headers | done: verify raster/GLB/ZIP magic bytes first; run markup scan on non-binary/text types |
| `fixture-glb-v0` | medium | `item-model3d` → `local-asset-store` | Legacy synthetic test fixtures used GLB version `0` and non-PNG bytes | done: updated `item-model3d.ts`, `cut-17`, `mig-409` to glTF v2 headers and `mig-313` to PNG header |
| `codex-implicit-writehead` | medium | `wrap-auth-handler` → Node HTTP response | `end()` flushed `writeHead` only when `deferredStatus !== null`, so implicit `statusCode`/`setHeader()`/`end()` skipped HTTP headers | done: always call original `writeHead(deferredStatus ?? response.statusCode ?? 200, ...)` when `!response.headersSent`, verified with real `node:http` loopback test |

## Skip reason
n/a

## Notes
- Verified: `server/src/__tests__/security-guardrails.test.ts` (8/8 PASS), `architecture-boundary-check.mjs` (PASS), `atlas-prototype-3d-embed.self-test.mjs` (PASS), `no-committed-anon-jwt-check.mjs` (PASS), `cut-17`/`mig-409`/`mig-313`/`mig-500`/`mig-501`/`mig-602` (PASS), `check:docs-runtime-drift` (PASS), `npm run checks` (`lint` + `typecheck` + `vite build`, PASS).
- Zero edits under forbidden parallel-agent paths (`src/app/character/**`, `src/app/session/**`, `src/app/library/**`, `src/domains/homebrew/**`, `src/infrastructure/world/atlas-three/**`).
