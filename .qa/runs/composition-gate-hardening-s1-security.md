# Composition Gate — hardening-s1-security

- HEAD_SHA: 844b9bf3a9b6619dfd398d8168e460f00f7a9c36
- BASE_SHA: f4d07a87dfde6225549ea289f909e78470d7c916
- HOP_DIGEST: 2703481e23875b7015d7b19079e6739f85d89caa5ee5f677c5a3801acd79b812
- Date: 2026-12-25
- Verdict: CLEAR
- Acceptance tier: host-http-and-store-verified
- Deferred integration: external DNS pinning (`undici` dispatcher) and Lorekeeper cross-module external endpoint existence checks (`character`/`npc`/`creature`/`item`/`session`) remain documented Tech-Debt in `docs/ops/security-mccandless-7-scorecard.md`.

## Event
A client (browser session, remote Better Auth cookie user, solo loopback user, or MCP Bearer token caller) sends HTTP requests to the SagaTree Node/Hono host across auth, MCP, Aiberto, multiplayer session runtime, Lorekeeper, AI settings, and Meshy asset routes.

## Hop chain
Incoming Node HTTP request → `server/src/http/route-registry.ts` (security headers, transport-gated HSTS, exact `/api/auth/` prefix) → `server/src/auth/wrap-auth-handler.ts` (Better Auth 1.7.31 per-IP LRU rate limiter, `SAGATREE_TRUST_PROXY`-gated IP via `server/src/http/request-security.ts`) → `server/src/api/create-app.ts` (global CSP/headers, bounded `readJsonSafe`, non-clobbering `Cache-Control: no-store`) → route adapters (`mcp-routes.ts`, `lorekeeper-routes.ts`, `ai-routes.ts`, `item-model3d-routes.ts`, `session-routes.ts`) → application/domain modules (`aiberto-ask`, `aiberto-tools`, `ai/index.ts` `assertSafeOllamaBaseUrl`, `lorekeeper-store.ts`, `session-board-resolver.ts`, `session-runtime-store.ts`, `projections/index.ts`, `character-avatar-meshy.ts`, `character-lore.ts`, `session-recap-generate.ts`, `item-model3d.ts`, `item-thumbnail.ts`) → SQLite/WAL persistence or outbound `fetch(..., { redirect: 'error' })`.

## Simulations
| Case | Intended | Composed | Result |
|------|----------|----------|--------|
| N-actors | Multiple actors (GM, player with grant, player without grant, spectator, stranger, unauthenticated MCP caller) stay strictly isolated; spoofed `X-Forwarded-For` cannot evade rate limits when `SAGATREE_TRUST_PROXY` is unset. | `resolveClientIpFromHeaders` uses socket IP unless `SAGATREE_TRUST_PROXY=true`; `projections/index.ts` drops `gm_only`/`hidden`/`isHidden`/`hiddenFromPlayers`/`secret` and non-public visibilities for non-GM while preserving `selected_players` only for `revealedObjectIds` on objects (and failing closed on events); `session-board-resolver.ts` enforces `isHiddenTokenRecord` in both `addToken` and `toggleGmOnly`; Lorekeeper checks `allowSameOriginRead: false`, project-scoped FKs, cross-board canvas isolation, and GM-only `PATCH /quests/:id`. | pass |
| Invalid/missing | Malformed URLs, hex IPv4-mapped/NAT64 SSRF, trailing-dot metadata hosts, `127.0.0.2`, oversized >512 KB JSON bodies, empty `before: {}` proposals, non-string visibility values, unknown tool IDs, and prompt-injection delimiter tags must fail closed without leaking secrets. | `assertSafeOllamaBaseUrl` parses numeric IPv4/IPv6 words and strips trailing dots (while still allowing public DNS names starting with `fc`/`fd`); `lorekeeper-routes.ts` propagates HTTP `413 payload-too-large` across all 24 callers; `confirmProposal` rejects empty `before: {}` and non-string `visibility`; `aiberto-ask` strips control chars, enforces length pre-escape, and escapes XML/chat tags + widget fences; `redactLogMessage` preserves `$1=[redacted]` with `\b` boundary and `stripItemModel3dSecrets` truncates past depth 8 with case-insensitive key matching. | pass |
| Two consumers / crash | Concurrent `confirmProposal` or `dismissProposal` requests must never double-apply; `Cache-Control: no-store` middleware must not overwrite explicit route-level caching headers; host restarts keep SQLite state intact. | `confirmProposal` runs inside `BEGIN IMMEDIATE` / `ROLLBACK` / `COMMIT` and asserts `changes === 1` on `WHERE id = ? AND project_id = ? AND status = 'pending' AND revision = ?`; `dismissProposal` asserts `changes === 1` on `project_id` and `status = 'pending'`; `create-app.ts` only sets `Cache-Control: no-store` when `!c.res.headers.has('cache-control')`. | pass |

## Flags
| Tag | Severity | Hops | Why local review missed it | Fix |
|-----|----------|------|----------------------------|-----|
| boundary: `look` → `ai/internal` | flag | `look-reference-vision.ts` → `ollama-url-policy.ts` | Initial SSRF check imported the internal path directly. | done: re-exported `assertSafeOllamaBaseUrl` via `server/src/modules/ai/index.ts`. |
| ssrf: hex IPv4-mapped / NAT64 / `fc*` DNS | flag | `ollama-url-policy.ts` → outbound AI fetches | Regex checks missed Node's hex normalization of IPv4-mapped IPv6 and over-matched DNS names starting with `fc`/`fd`. | done: numeric IPv4/IPv6 expansion + trailing-dot stripping + canonical URL output; verified in `hardening-s1-security.self-test.mjs`. |
| rate-limit: Better Auth 1.7.31 & XFF spoofing | flag | `wrap-auth-handler.ts` → `request-security.ts` | Initial prefix list missed `/api/auth/request-password-reset` and trusted `X-Forwarded-For` unconditionally. | done: expanded prefix list, LRU eviction + pruning, `SAGATREE_TRUST_PROXY` opt-in. |
| redaction: `$1=[redacted]` literal | flag | `create-host.ts` → host logs | Non-capturing group `(?:...)` prevented `$1` substitution. | done: changed to capturing group with `\b` boundary and `[^\s&;"']+`. |

## Skip reason
n/a

## Notes
- Verified locally with `scripts/hardening-s1-security.self-test.mjs` (12/12 PASS), 18 additional Aiberto/Lorekeeper/MIG/MP/CUT-18 self-tests, `npm run checks`, `npm run test-gate`, `npm run composition-gate`, and `npm run check:stack-migration-prep`.
- Full All-Severity Register (High / Medium / Low / Info / Tech-Debt) lives in `docs/ops/security-mccandless-7-scorecard.md`.
- Client bridge (`src/lib/hostAuthBridge.ts`) drains unconsumed `Cache-Control: no-store` response bodies so Chromium closes connections promptly (`e2e/media-optimizer-golden.spec.ts` passes in 4.3s).
