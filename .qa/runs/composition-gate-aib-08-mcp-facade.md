# Composition Gate — aib-08-mcp-facade (#1131 / AIB-08)

- HEAD_SHA: e2cff0305573ff4cbd7b0793c30b22f4ab8a6924
- BASE_SHA: 41c7851f9ef35e6c60c194127e598d58a6c65e18
- Date: 2026-12-23
- Verdict: CLEAR
- Note: Delivers `#1131` (`AIB-08` — MCP facade over the exact same `AIBERTO_TOOL_REGISTRY`) with zero changes to `src/**`, zero changes to forbidden Atlas paths (`src/app/world/atlas/**`, `src/infrastructure/world/atlas-three/**`, `src/domains/world/auenwelt/**`), and zero duplicate tool catalogs: `server/migrations/0042_mcp_delegation_tokens.sql` (`mcp_delegation_tokens`, STRICT, SHA-256 `token_hash` UNIQUE, registered in `TABLE_OWNERSHIP` under `'ai'`), `server/src/application/mcp/token-store.ts` (256-bit `st_mcp_` tokens hashed SHA-256 at rest, atomic `BEGIN IMMEDIATE` 25-active-token cap excluding expired rows, active-first listing omitting hashes, throttled `touchLastUsed`, fail-closed `NaN`/expired/revoked checks, control-char rejection), `server/src/application/mcp/index.ts` (JSON-RPC 2.0 `initialize`/`ping`/`tools/list`/`tools/call`, strict `id`/`params`/notification validation, per-token + per-actor rate limit before `touchLastUsed` and dispatch, `solo-local` tokens blocked in `remote` mode, `linkedSoloActorIds` resolution, `nonce` withheld from MCP write-proposal responses, `app.navigate` excluded), `server/src/application/aiberto-tools/index.ts` (defense-in-depth `SAGATREE_MCP_ENABLED` + no-`nav` guard on `channel: 'mcp'`), `server/src/application/aiberto-tools/write-handlers.ts` (owner's real browser session may dismiss/confirm MCP-originated proposals while MCP sessions cannot), `server/src/api/mcp-routes.ts` (Bearer-only `POST /api/v1/mcp`, `405 Allow: POST` on other verbs, auth-before-body-parse & arbitrary `Authorization` rejection on `/api/v1/mcp/tokens*`, `Cache-Control: no-store`, exact media-type check), `server/src/http/cors.ts` (allows `authorization` in preflight), `create-app.ts` / `route-registry.ts` / `create-host.ts` wiring, `scripts/sagatree-mcp-bridge.mjs` (`https://` enforced for non-loopback, `redirect: 'error'`, timeout, serialized queue, JSON-RPC error wrapping), `docs/mcp-setup.md` (port `8787`, Antigravity/Claude/Grok Build), and `scripts/aiberto-aib-08-mcp-facade.self-test.mjs` (`T-009`, wired into `scripts/test-gate.mjs`).

## Event

Authenticated owner creates a scoped personal delegation token (`POST /api/v1/mcp/tokens` via Better Auth cookie / solo loopback), configures an external MCP client (Antigravity, Claude, or Grok Build) with `Authorization: Bearer st_mcp_...`, and invokes JSON-RPC 2.0 tools on `POST /api/v1/mcp`. Feature flag `SAGATREE_MCP_ENABLED` defaults OFF.

## Hop chain

1. Producer: External MCP client (or `scripts/sagatree-mcp-bridge.mjs` stdio<->HTTP bridge) sends `POST /api/v1/mcp` with `Authorization: Bearer st_mcp_...` (never browser cookies).
2. Transport: `server/src/api/mcp-routes.ts` gates on `SAGATREE_MCP_ENABLED`, validates Bearer token (returning `401` + `WWW-Authenticate: Bearer`), enforces exact `application/json` and 64 KB streaming byte cap, and returns `405 Allow: POST` on non-POST requests. Owner-only `/api/v1/mcp/tokens*` rejects any `Authorization` header before parsing body and sets `Cache-Control: no-store`.
3. Service: `server/src/application/mcp/index.ts` validates JSON-RPC 2.0 framing, enforces per-token + per-actor rate limits, throttles `touchLastUsed`, reconstructs `Actor` with `linkedSoloActorIds` and `sessionId: mcp:<tokenId>`, enforces explicit token scopes, routes read tools to `aibertoTools.invoke(..., { channel: 'mcp' })`, and routes write tools strictly to `aibertoTools.propose(...)` while withholding plaintext `nonce`.
4. Persistence: `mcp_delegation_tokens` (SHA-256 `token_hash` only) in SQLite with `BEGIN IMMEDIATE` active-token limit enforcement and immediate atomic revocation (`revoked_at`). Domain reads/proposals reuse the exact existing `aiberto-tools` / module ports.
5. Consumer: MCP JSON-RPC 2.0 response (`initialize`, `ping`, `tools/list`, `tools/call`) or `202` empty body for notifications. In-app `/api/v1/ai/aiberto-tools/*` stays unchanged.

## Simulations

### N-actors
- Owner, Stranger, and MCP Bearer token tested against real SQLite + Hono routes (`scripts/aiberto-aib-08-mcp-facade.self-test.mjs`): cookie/session headers WITHOUT Bearer on `/api/v1/mcp` -> `401`; MCP Bearer / arbitrary Bearer on `/api/v1/mcp/tokens*` -> `403` (before body parse); Stranger cannot list or revoke Owner tokens (`404`); MCP `character.list` returns only own PC; cross-owner `character.get` via MCP -> `FORBIDDEN`; out-of-scope `inventory.list` -> `SCOPE_DENIED`.

### Invalid/missing
- `SAGATREE_MCP_ENABLED` off -> `503 FLAG_DISABLED`; in-app path remains `503` when `AIBERTO_TOOLS_READ_ENABLED` is off; `app.navigate` rejected at token creation and on `channel: 'mcp'`; `GET /api/v1/mcp` -> `405 Allow: POST`; non-JSON `Content-Type` -> `415`; invalid `id` type & `notifications/initialized` with `id` -> `400 -32600`; non-object `params` -> `-32602`; expired token -> `401`; revoked token -> immediate `401`.

### Two consumers / crash
- MCP `inventory.add` creates a pending proposal only (inventory untouched, `nonce` withheld from MCP response); another MCP session cannot dismiss it (`403`), while the owner's real browser session can dismiss it (`200`). `touchLastUsed` is throttled and runs only after rate limiting. Active-token 25-cap executes atomically inside `BEGIN IMMEDIATE`.

## Flags

- Acceptance tier: sqlite-integration-self-test (T-009) + architecture-boundary-check
- Pre-push adversarial reviews: 3 parallel read-only reviewers completed (`88fa9c4a` AuthZ/Tokens/Bridge, `239ac80e` SQLite/JSON-RPC/Channel, `ed8fee44` Arch/Contracts/Docs). Zero Critical findings; High #1 (`mcp:` proposal confirmation dead-end) and all confirmed Medium/Low findings resolved prior to push.
- Residuals (all-severity disclosure, deferred/pre-existing):
  - Medium (deferred): In-app pending MCP-proposal review inbox UI (`GET /api/v1/ai/aiberto-tools/proposals`) is not yet built (proposals are withheld from MCP `nonce` and dismissed/confirmed via host UI in a follow-up).
  - Low: `server/src/http/cors.ts` allows `authorization` header globally for trusted-origin preflights (untrusted origins still `403`, cookie routes still reject `Bearer`); `server/src/application/mcp/token-store.ts` executes SQL directly on `ai`-owned table (matching `write-proposals.ts` convention); no background purge cron for expired/revoked tokens (excluded from active cap & sorted after active rows); `rateLimitStore` Map does not evict expired keys (pre-existing); `resolveLinkedSoloActorIds` reads `solo-account-links.json` synchronously per remote call; `GET /api/v1/mcp/tokens` returns write scopes in `allowedScopes` even when write flag is off (call-time checks still fail closed); no DB `CHECK` on `length(token_hash) = 64` / `json_valid(scopes_json)` (enforced in TS); JSON-RPC batch arrays return `400 -32600` (single-request mode); no runtime stdio test yet for `sagatree-mcp-bridge.mjs` beyond static checks.
  - Info: Untracked `.doop/` directory excluded from commits; `tokenPrefix` stores first 12 chars (`st_mcp_` + 5 chars); `initialize` protocol version pinned to `2025-03-26`; `server/src/api/mcp-routes.ts` returns `404` on unknown subpaths.
- Deferred integration: Atlas Tool-Pack registration (`atlas.list_maps`, `atlas.get_map`, `atlas.list_places`, `atlas.upsert_map_metadata`, `atlas.update_fog_of_war`, `atlas.upsert_building_override`, `atlas.add_pin_or_poi`) follows immediately in Slice 3, plus optional in-app pending MCP-proposal inbox UI.
