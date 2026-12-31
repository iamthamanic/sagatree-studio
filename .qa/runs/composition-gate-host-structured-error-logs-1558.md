# Composition Gate — host-structured-error-logs-1558

- HEAD_SHA: 1d09c300c21307de54001381ccd96ecba7fa3207
- BASE_SHA: 686662e3510298eb50db2e7e69e3f5d2fe239655
- Date: 2026-12-31
- HOP_DIGEST: c8d338ece380d9e1eb409d3e3d3b4398a56e0f203e676faae18b702396386ea8
- Acceptance tier: host-integration
- Deferred integration: None (100% local-first diagnostic logging per `#673` & `#1558`)
- Verdict: CLEAR

## Event
Implements Issue `#1558`: local structured JSONL host error logging (`SAGATREE_DATA_DIR/logs/host-errors.jsonl`, `0o700`/`0o600`, `O_NOFOLLOW`, `5 MiB × 3` rotation), `X-Request-Id` generation/propagation across Hono/route-registry/http-server error boundaries, shared `redactLogSecret()` fixing the `server/src/bootstrap/main.ts` `$1=[redacted]` regex bug, and read-only CLI `npm run logs:errors` (`scripts/read-host-logs.mjs`).

## Hop chain
`create-host.ts` (`createHostErrorLogger({ dataDir })`, `handleHttpServerFallbackError`) → `route-registry.ts` (`resolveOrCreateRequestId`, `req.headers['x-request-id']`, `res.setHeader('X-Request-Id', requestId)`, `catch` → `source: 'route-registry'`) → `create-app.ts` (`WeakMap<Request, RequestLogContext>`, `safeSetHeader`, `resolvePattern`, `app.onError` → `source: 'hono-onError'`, unlogged `>= 500` excluding `/health` `503` → `source: 'hono-5xx'`) → `server/src/http/host-error-logger.ts` (`redactLogSecret`, `sanitizeRouteForLog`, `O_NOFOLLOW` append, `ENOENT`-safe rotation, non-throw stderr fallback) → `SAGATREE_DATA_DIR/logs/host-errors.jsonl` → `scripts/read-host-logs.mjs` (read-only `--since`/`--request`/`--limit`/`--json`/`--stack`, symlink rejection, ANSI stripping).

## Simulations
| Case | Intended | Composed | Result |
|------|----------|----------|--------|
| N-actors | Thrown route returns `500` with `X-Request-Id` and `{ error: 'internal-error', requestId }`, writes exactly 1 redacted JSONL entry (no double log), preserves field names (`token=[redacted]`, never `$1=[redacted]`), redacts JSON/quoted/env-prefix/multi-cookie/PEM/URL creds/emails. | Verified in `server/src/__tests__/host-error-logs.test.ts` (8/8 PASS) across `redactLogSecret`, `redactStartupError`, `redactLogMessage`, `createHostApi`, `route-registry`, and `handleHttpServerFallbackError`. | pass |
| Invalid/missing | CRLF/oversized/malformed `X-Request-Id` replaced with UUID; symlink targets rejected by `O_NOFOLLOW`/`lstatSync` on writer and skipped on reader; `Object.create(null)` thrown values safely logged as `NonErrorThrown`; unwritable targets emit redacted stderr fallback without throwing; invalid CLI args exit `1`; `/health` `503` skipped. | Verified in `host-error-logs.test.ts` (symlink test, `Object.create(null)`, stderr fallback, invalid CLI flags, `/health` `503` skip, proxy-form URL creds & `%3F` percent-encoded query stripping). | pass |
| Two consumers / crash | Concurrent rotation ignores `ENOENT`; `maxBytes`/`maxFiles` clamped to finite positive bounds; `readHostErrorLogs` reads rotated `.N..1` + active chronologically without creating/modifying files; corrupt JSONL lines skipped safely (`--json` warns on stderr). | Verified in `host-error-logs.test.ts` (rotation `.1..2`, read-only mtime check, corrupt-line tolerance, ANSI escape stripping). | pass |

## Flags
| Tag | Severity | Hops | Why local review missed it | Fix |
|-----|----------|------|----------------------------|-----|
| `Pre-push #1/#2 (Redaction)` | high | `host-error-logger.ts`, `main.ts` | JSON-quoted secrets, spaced quoted values, underscore/camelCase env keys, multi-cookie headers, and URL creds before `//` collapse. | done (`53911e441`): expanded `redactLogSecret`, ran redaction before `//` collapse, stripped `%3F`/`%23`, covered by regression test. |
| `Pre-push #3 (FS/symlink/TOCTOU)` | medium | `host-error-logger.ts`, `read-host-logs.mjs` | Symlink follow, rotation `ENOENT` race, `Object.create(null)` stringify throw, non-throw catch placement. | done (`53911e441`): `O_NOFOLLOW`, `lstatSync`, `ignoreEnoent`, `safeToString`, inner `try/catch` stderr fallback. |
| `Pre-push #4 (Hono/CLI edge cases)` | medium | `create-app.ts`, `read-host-logs.mjs`, `main.ts` | `routePath` `'*'`, immutable `c.res` header throw, `parseSinceDuration` overflow/`Date.parse('5')`, empty `--request ""`, ANSI output, symlink `isMain`. | done (`3a6c9e31c`): `resolvePattern`, `safeSetHeader`, strict ISO regex + lookback cap, empty-arg error, ANSI strip, `realpathSync`. |
| `Codex P2 (#1578 auth 5xx)` | medium | `route-registry.ts` | Resolved `/api/auth/*` 5xx responses (e.g. `503 AUTH_THROTTLE_UNAVAILABLE`) bypassed Hono and catch handler. | done (`3a6c9e31c`): `logAuth5xxIfNeeded` via `res.once('finish', ...)` + post-`await` check, deduped via `errorLogged`. |
| `Codex P2 (#1578 .env)` | medium | `package.json` | `logs:errors` did not load `.env` like `host:dev`, missing custom `SAGATREE_DATA_DIR`. | done (`3a6c9e31c`): `node --env-file-if-exists=.env scripts/read-host-logs.mjs` + regression test. |
| `Codex P2 (#1578 stderr fallback)` | medium | `host-error-logger.ts` | Write-failure stderr fallback discarded original exception's redacted `errorName`/`errorMessage`/`stack`. | done (`3a6c9e31c`): hoisted `normalized` before FS `try/catch` and emitted alongside `writeError`. |
| `CI gitleaks (#1578)` | medium | `host-error-logs.test.ts` | Synthetic secret-shaped test literals triggered `gitleaks v8.30.1`. | done (`3a6c9e31c`): constructed test inputs dynamically on clean branch `feat/host-structured-error-logs-1558-v2`. |
| `Codex P2 (#1579 linear redaction)` | medium | `host-error-logger.ts` | Unanchored/unbounded regexes caused quadratic backtracking on long alphanumeric strings (~1s for 16k). | done (5a626bb64): left-anchored & bounded email/URL/prefix/PEM regexes + fast substring guards (1.02ms on 50k inputs). |

## Skip reason
n/a

## Notes
- `node --experimental-strip-types --test server/src/__tests__/host-error-logs.test.ts`: PASS (8/8)
- `node --experimental-strip-types --test server/src/__tests__/security-guardrails.test.ts`: PASS (13/13)
- `node --test scripts/comment-hygiene-diff-check.self-test.mjs && node scripts/comment-hygiene-diff-check.mjs`: PASS (5/5, 0 warnings)
- `node --experimental-strip-types scripts/mig-010-host-skeleton.self-test.mjs`: PASS
- `node --experimental-strip-types scripts/mig-014-better-auth-host.self-test.mjs`: PASS
- `node --experimental-strip-types scripts/lan-qr-join-and-mobile-lite.self-test.mjs`: PASS
- `node --experimental-strip-types scripts/mobile-performance-budget-check.mjs`: PASS
- `node scripts/architecture-boundary-check.mjs`: PASS (`create-host.ts` = `791` LOC <= `800`)
- `node scripts/security-guardrails-check.mjs`: PASS (0 `node:fs` in `server/src/api/**`)
- `npm run checks` (`lint` + `typecheck` + `build`): PASS (exit `0`)
