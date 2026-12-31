# Composition Gate — lan-qr-join-and-mobile-lite-1552

- HEAD_SHA: 6b472affbaab0c493a477d90aab6ad17e71fb660
- BASE_SHA: d564be2e00fe80aeddfdf27451b8ee13f0818fc4
- Date: 2026-12-31
- HOP_DIGEST: ab9ef54ea8f567bf89a3cab5c42c21a09b3727561f21478a41df2b435ab266ae
- Acceptance tier: product-e2e
- Deferred integration: Part 2 Internet-Tunnel / Relay of Issue `#1552` intentionally deferred to a follow-up PR after Security PR `#1556`
- Verdict: CLEAR

## Event
Implements Issue `#1552` (Slice 1 & 2): opt-in GM-only LAN QR join (`GET/POST /api/v1/ops/lan-join/:sessionId[/open|/close]`, short-lived `XXXX-XXXX` codes, pure ISO/IEC 18004 SVG QR encoder, `/join/:code` deep link, `SessionLanJoinCard`), automatic mobile/low-memory `lite` graphics profile with runtime `maxTextureSize` / `vramBudgetMb` enforcement (`SolavisTextureCache` LRU + `applySolavisTextureBudget` + `ItemModelPreviewRuntime`), lazy-split dialogs/atlas panels, and deterministic `mobile-performance-budget-check.mjs` wired into `test-gate`.

## Hop chain
`SessionLanJoinCard` / `SessionJoin` → `src/infrastructure/ops/lan-join-service.ts` (`credentials: 'include'`, `frontendPort`, `frontendProtocol`) → `server/src/api/ops-lan-routes.ts` (`route-security-policy.ts`, 20/min rate limit, `permissions.authorize('session.gm', actor, { projectId, sessionId })`) → `server/src/modules/ops/lan-access.ts` (RFC-1918 filter, `bindHost` reachability, `trustedOrigins` validation before revoking prior grant, bounded pruning, expiry race guard) → `POST /api/v1/sessions/join` (`server/src/api/session-routes.ts`, resolves active LAN grant, returns `410 LAN_JOIN_REVOKED`/`LAN_JOIN_EXPIRED`, sets `includeJoinCode: !isLanJoin`) · `Profile` (`/settings/appearance`) & `SolavisEngine` → `src/infrastructure/solavis-engine/quality.ts` (`lite` defaults, mobile/low-memory auto-detection, `localStorage` override) → `src/infrastructure/solavis-engine/pbr.ts` (`enforceSolavisTextureMaxSize`, `applySolavisTextureBudget`, `SolavisTextureCache` LRU VRAM budget) → `src/app/items/workbench/ItemModelPreviewRuntime.ts`.

## Simulations
| Case | Intended | Composed | Result |
|------|----------|----------|--------|
| N-actors | GM opens LAN join, gets `XXXX-XXXX` + QR URL; player joins via LAN code with non-GM role and never receives permanent canonical `joinCode`; unauthenticated (`401`), non-GM/spoofed role (`403`), linked solo actor (`403` MIG-015), missing session (`404`), non-RFC1918 IP (`422`) all denied. | `ops-lan-routes.ts` enforces `permissions.authorize('session.gm', ...)`; `session-routes.ts` sets `includeJoinCode: !isLanJoin`; `lan-qr-join-and-mobile-lite.self-test.mjs` and `security-guardrails.test.ts` (13/13) pass. | pass |
| Invalid/missing | Loopback listener fails closed (`409 LAN_LISTENER_LOCAL_ONLY`), missing private IP fails closed (`409 LAN_IP_UNAVAILABLE`), untrusted origin fails closed (`409 LAN_ORIGIN_NOT_TRUSTED`) without revoking active grant; revoked/expired codes return `410`; oversized textures clamp to `lite.maxTextureSize` (1024px) and excess VRAM evicts secondary slots / LRU entries with `dispose()`. | Verified in `lan-qr-join-and-mobile-lite.self-test.mjs` (IP filter, loopback, trusted-origin preservation, expiry race, 429 rate-limit, QR independent BCH+UTF-8 round-trip, texture clamping & VRAM eviction). | pass |
| Two consumers / crash | Opening a replacement grant validates the new origin before revoking the prior grant; resolving an old expired code never clears a newer active grant (`activeBySession.get(grant.sessionId) === grant`); mobile auto-`lite` coexists with explicit user override (`auto | lite | balanced | high`) and software WebGL fallback; `mobile-performance-budget-check.mjs` uses filename-agnostic chunk markers. | Verified via `lan-qr-join-and-mobile-lite.self-test.mjs`, `solavis-01-engine.self-test.mjs`, `npm run build && mobile-performance-budget-check.mjs`, and `e2e/lan-qr-join-mobile-lite.spec.ts` (5 screenshots inspected under `.qa/evidence/lan-qr-mobile-lite-1552/`). | pass |

## Flags
| Tag | Severity | Hops | Why local review missed it | Fix |
|-----|----------|------|----------------------------|-----|
| `Codex R1 (QR format bits)` | high | `qr-encoder.ts` | Transposed `(row, col)` format-bit placement in Copy 1/2. | done (`851c81eb5`): fixed ISO/IEC 18004 coordinates + independent BCH(15,5) round-trip decoder (V3/V5/V6). |
| `Codex R1 (loopback & leak)` | high | `lan-access.ts` / `session-routes.ts` | Advertised LAN URL on loopback listeners; leaked canonical `joinCode` on LAN join. | done (`851c81eb5`): `LAN_LISTENER_LOCAL_ONLY` guard + `includeJoinCode: !isLanJoin`. |
| `Codex R2–R4 (origin/expiry/UI)` | medium | `lan-access.ts` / `SessionLanJoinCard.tsx` | HTTPS scheme omission, `trustedOrigins` check ordering, expiry race guard, pre-open IP picker. | done (`403aab7f1`, `3b83b0fee`): validated origin before revoking, guarded `activeBySession`, rendered IP selector in `local-only`. |
| `Codex PRRT_kwDOStABwc7KraSf` | medium | `quality.ts` → `pbr.ts` → `ItemModelPreviewRuntime.ts` | `maxTextureSize` and `vramBudgetMb` lacked runtime enforcement. | done (`d837c123a`): added `enforceSolavisTextureMaxSize`, `applySolavisTextureBudget`, `SolavisTextureCache` LRU budget, wired `ItemModelPreviewRuntime`. |
| `CI chunk markers` | low | `mobile-performance-budget-check.mjs` | Rollup emitted `index-*.js` names on Linux instead of `session-*`/`profile-*`/`project-*`. | done (`39462139f`): unique content markers + filename-agnostic quality chunk check. |

## Skip reason
n/a

## Notes
- `node --experimental-strip-types --test server/src/__tests__/security-guardrails.test.ts`: PASS (13/13 after merging `origin/main` `d564be2e0` / `#1556`)
- `node --experimental-strip-types scripts/lan-qr-join-and-mobile-lite.self-test.mjs`: PASS
- `node --experimental-strip-types scripts/solavis-01-engine.self-test.mjs`: PASS
- `npm run typecheck`: PASS (24 changed TypeScript files)
- `node scripts/architecture-boundary-check.mjs`: PASS
- `npm run build && node --experimental-strip-types scripts/mobile-performance-budget-check.mjs`: PASS
