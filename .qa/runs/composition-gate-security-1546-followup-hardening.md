# Composition Gate — security-1546-followup-hardening

- HEAD_SHA: da65d582a274183d033c79bee5ebc6d6d062cf9c
- BASE_SHA: b80c131dc402749684b44d92e670551c721f88f8
- Date: 2026-12-30
- HOP_DIGEST: fc2f4f3a0ed7592ce94f86fb4b529e43965a39d99db067b1ca2999b3fce8b942
- Acceptance tier: product-e2e
- Deferred integration: none
- Verdict: CLEAR

## Event
Implements Issue `#1546` security follow-up hardening (after `#1494` / PR `#1519`):
1. Stream-based upload byte caps without relying on `Content-Length` across `asset-routes.ts` and `world-atlas-routes.ts`, plus `deployment/Caddyfile.host.example` (`24MB`) and CI guardrail banning unbounded body reads in `server/src/api/**`.
2. Persistent SQLite rate-limiting on `POST /api/v1/projects/join` (coarse IP limit `20/min` before parsing/auth, per-actor limit `10/min`, fail-closed `503` on throttle store error).
3. `NODE_ENV`-independent 12-char password floor (`resolveMinPasswordLength` + explicit `allowDemoPasswords` propagation from `create-host.ts`).
4. Shared `prompt-safety.ts` (`<untrusted_data>` delimiting, zero-width/bidi/tag/fullwidth/chat-token sanitization, idempotent sentinel escaping, fail-closed depth > 8 bypass detection) wired across `aiberto-ask`, `session-recap-generate`, `character-lore`, `look-reference-vision`, and `aiberto-tools`.
5. Web frontend CSP (`index.html` aligned with `wss:` + stricter production `Caddyfile.host.example`) and lexically-scoped TypeScript AST SQL guardrail check.

## Hop chain
`HTTP multipart/JSON/raw upload` → `readBoundedFormData` / `readBoundedRequestText` / `readBoundedRequestBytes` (cancels stream on overflow with `413`, releases lock in `finally`) → `asset-routes.ts` / `world-atlas-routes.ts` → `AssetPorts.publish`.
`POST /api/v1/projects/join` → `authRateLimitStore.checkAndConsumeBucket('project-join-ip', ...)` (`429`/`503`) → `readJsonSafe` → `resolveProjectActor` → `checkAndConsumeBucket('project-join-actor', ...)` (`429`/`503`) → `projectInfra.joinProjectByCode`.
`createHost(env)` → `createCookieAuthProfile({ allowDemoPasswords: env.SAGATREE_ALLOW_DEMO_PASSWORDS === '1' })` → `DEFAULT_MIN_PASSWORD_LENGTH = 12` regardless of `NODE_ENV`.
`aiberto-ask` / `session-recap-generate` / `character-lore` / `look-reference-vision` → `modules/ai/index.ts` (`sanitizeUntrustedPromptText`, `wrapUntrustedDataBlock`, `UNTRUSTED_DATA_SYSTEM_GUARD_*`).
`aiberto-tools` `invoke()` / `propose()` → `stripElevatedArgs` (top-level SCN-014) → `hasActionChainBypassAttempt` (nested/action-chain/depth > 8 fail-closed).

## Simulations
| Case | Intended | Composed | Result |
|------|----------|----------|--------|
| N-actors | Rotating actors on same IP hit persistent `20/min` IP cap; single actor hits `10/min` actor cap across restart. | Reuses SQLite `auth_ip_rate_limits` with hashed `project-join-ip` / `project-join-actor` namespaces; IP checked before body read/auth lookup. | pass |
| Invalid/missing | Oversized streams without `Content-Length` abort with `413`; passwords <12 chars rejected when demo flag unset regardless of `NODE_ENV`; nested bypass keys rejected; AST SQL catches concat/variable/`+=`. | Stream reader cancels immediately on overflow; `resolveMinPasswordLength` ignores `NODE_ENV`; `hasActionChainBypassAttempt` fails closed at depth > 8; `security-guardrails-check.mjs` walks scoped TS AST. | pass |
| Two consumers / crash | Throttle store failure fails closed `503`; top-level `autoConfirm` stripped per `AIB-07` SCN-014 while nested/action-chain keys return `400`; `index.html` CSP keeps `wss:` for Caddy intersection. | `try/catch` returns `503 THROTTLE_UNAVAILABLE`; `aiberto-aib-07-write-pilot.self-test.mjs` and `mp-1479` browser E2E pass. | pass |

## Flags
| Tag | Severity | Hops | Why local review missed it | Fix |
|-----|----------|------|----------------------------|-----|
| `CSP-WSS`: `index.html` lacked `wss:` | high | `index.html` → `Caddyfile.host.example` | Browser CSP intersection blocks `wss:` in prod. | done: added `wss:` to `index.html`. |
| `BYPASS-DEPTH`: `hasActionChainBypassAttempt` failed open > depth 8 / missed snake_case | medium | `prompt-safety.ts` → `aiberto-tools` | Depth guard returned `false`; keys only lowercased. | done: fail-closed `true`, `Object.getOwnPropertyNames()`, strip `[-_]`, expanded aliases. |
| `AIB07-STRIP`: `propose()` rejected top-level `autoConfirm` expected to strip | medium | `write-handlers.ts` → `aiberto-aib-07-write-pilot` | Checked `hasActionChainBypassAttempt` before `stripElevatedArgs`. | done: strip top-level claims first (SCN-014), then reject nested/action-chain bypasses. |
| `JOIN-ORDER`: `/projects/join` lacked `503` catch & ran IP limit after parse/auth | medium | `project-routes.ts` → `auth-rate-limit-store.ts` | Checked actor first without `try/catch`. | done: IP limit first, `try/catch` -> `503`, `maxSeenWindowMs` pruning guard. |
| `CADDY-CAP`: `20MB` < 16 MiB base64 JSON (~22.44 MB) | medium | `Caddyfile.host.example` → `asset-routes.ts` | Base64 expansion exceeded 20 MB. | done: bumped to `24MB` / `24m`, added HSTS, `-X-Real-IP`, static-only compression. |
| `AST-SCOPE`: flat `localVars` map & missing `+=`/`.concat` | medium | `security-guardrails-check.mjs` | Single file-wide map masked shadowing. | done: lexical scope stack, `+=`, `.concat`, bracket access, `.req.blob`/`.req.raw.*`. |
| `CODEX-P2-CSP-IMG`: `img-src` blocked HTTPS backdrops (`PRRT_kwDOStABwc7Keu04`) | medium | `index.html` → `Caddyfile.host.example` | GM-published HTTPS scene backdrops require `https:` in `img-src`. | done (`da65d582a`): added `https:` to `img-src` in both `index.html` and `Caddyfile.host.example`. |
| `CODEX-P2-PERM`: `Permissions-Policy` disabled camera/mic for same origin (`PRRT_kwDOStABwc7Keu1A`) | medium | `Caddyfile.host.example` | Lobby preview, LiveAct & Aiberto recording call `getUserMedia`. | done (`da65d582a`): changed to `camera=(self), microphone=(self), geolocation=()`. |
| `E2E-CSP-FONTS-BLOB`: `cc-08a` blocked Google Fonts CSS & GLTF `blob:` textures | medium | `index.html` → `Caddyfile.host.example` | `src/index.css:1` imports Google Fonts; `THREE.GLTFLoader` fetches `blob:` textures. | done (`da65d582a`): added `https://fonts.googleapis.com` (`style-src`), `https://fonts.gstatic.com` (`font-src`), and `data: blob:` (`connect-src`); `cc-08a` passed (58.0s). |

## Skip reason
n/a

## Notes
- `node scripts/security-guardrails-check.mjs`: **PASS** (`sqlAllowlisted=6`)
- `node scripts/architecture-boundary-check.mjs`: **PASS**
- `node --experimental-strip-types --test server/src/__tests__/security-guardrails.test.ts`: **13/13 PASS**
- `node scripts/fe-host-07-product-auth.self-test.mjs`: **PASS**
- `node scripts/aiberto-aib-07-write-pilot.self-test.mjs`: **PASS**
- `browser-e2e-with-host.mjs e2e/host-negative-authz-parity.spec.ts`: **1/1 PASS**
- `browser-e2e-with-host.mjs e2e/mp-1479-timer-optimistic-board.spec.ts`: **1/1 PASS (10.3s)**
- `STACK_MIGRATION_PYTHON=/usr/bin/python3 npm run test-gate`: **PASS** (`secrets clean`, `critical=0, high=0, moderate=1, low=0`, `uncleared=0`, `937` assets)
