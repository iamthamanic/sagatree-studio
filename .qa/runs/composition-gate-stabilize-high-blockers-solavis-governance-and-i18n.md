# Composition Gate — stabilize-high-blockers-solavis-governance-and-i18n

- HEAD_SHA: b01be19dbb73373b502934d536b03bc5c3aae846
- BASE_SHA: 4616a4a55923a53b51f54127e47e9231ad40cb5a
- Date: 2026-12-27
- HOP_DIGEST: d49223900ef83e048025d316311570513fc2eaf8b38bd65745b575de1b9cf6aa
- Acceptance tier: product-e2e
- Deferred integration: none
- Verdict: CLEAR

## Event
Hardens high/medium security & live blockers (`F-01`, `F-02`/`F-02b`, `F-04`, `F-06`, `F-07`, `F-08`), fixes runtime UI bugs (CharacterEditor auth error, ThemeProvider reload persistence, AibertoHatchModal opacity, Lorekeeper `forwardRef` warnings), closes DE/EN rest-i18n gaps across Character Editor / Atlas / Library / Lorekeeper / Lobby, and enforces the Solavis-Only governance rule (`SOLAVIS-01..04`).

## Hop chain
Better Auth cookie session (`hostAuthBridge.ts` bounded 60s TTL actor cache) → `authenticatedUser.ts` / `CharacterEditor.tsx` (`useAuth()` primary) → `project-routes.ts` / `session-routes.ts` (bounded 512 KB `readBoundedRequestText`, `413` on overflow) → `session/index.ts` / `session-infra-ports.ts` / `realtime/index.ts` (`linkedSoloActorIds` preserved across join, `onCommitted`, `getSnapshot`, `listEventsSince`, `applyCommand`, `resolveMembership`, `hasDirectorStageAccess`, `resolveSolavisStageCueCommand`) → SQLite (`project_members.active = 1`, `session_players.left_at IS NULL`, `session_events LIMIT 201`) → SSE resync (`eventsTruncated` authoritative snapshot fallback) → UI (`SessionLobbyScreen`, `ProgramDisplayShell`, `WorldAtlasWorkbench*`, `CharacterEditor`, `LibraryEntityCards`, `StatusChip`, `AibertoHatchModal`).

## Simulations
| Case | Intended | Composed | Result |
|------|----------|----------|--------|
| N-actors | Migrated `remote-account` owner/director with `linkedSoloActorIds` gets `200` on `/members`, `/runtime`, `/runtime/commands`, `resolveSolavisStageCueCommand`, and stays joined in `realtime.onCommitted`; unrelated outsider gets `403`. | `collectActorIds` / `normalizeActorIdList` (trimmed, deduped) feed `actor_user_id IN (...)` / `user_id IN (...)` across project routes, session ports, runtime store, director resolver, and realtime `Occupant`. `active = 0` denies director access and blocks `session_players` fallthrough. | pass |
| Invalid/missing | XSS payloads in Atlas prototype nav/tools/palette are escaped; oversized (>512 KB) JSON bodies return `413`; oversized/malformed PNG/JPEG/WebP decal data URLs are rejected; rogue `UnrealBloomPass`/`GTAOPass`/`AudioContext` outside `solavis-engine/` fail `architecture-boundary-check`. | `escapeHtml` escapes `& < > " '`; `readBoundedRequestText` enforces 512 KB streaming byte cap returning `413`; `sanitizeCustomDecalDataUrl` validates PNG `IHDR`, JPEG `SOF0`/`SOF1`/`SOF2` (fail-closed on `0x00`), and WebP `VP8X` (`chunkSize === 10`), `VP8L`, `VP8 `; `checkSolavisEngineBoundaries` rejects forbidden ctors/APIs outside the 2-file legacy allowlist. | pass |
| Two consumers / crash | >200 missed events on SSE reconnect must not OOM or drop state; Light Mode must survive reload; account switch / `401` / `403` / `signOut` must never reuse stale `cachedHostActor`; leaving a session revokes both primary and linked solo rows. | `listEventsSince` queries `LIMIT 201` returning `truncated: true` and skips projecting discarded rows; SSE tracks `eventsTruncated` to emit authoritative tip snapshot. `ThemeProvider` persists `'sagatree-theme'` with safe `try/catch`. `cachedHostActor` uses 60s TTL, `Object.freeze`, monotonic `hostAuthCacheEpoch`, and clears on `signIn`/`signUp` start, `401`/`403`, invalid `200`, and `signOut`. `SessionAccessStore.leavePlaySession` deletes all normalized `actorIds` from both `session_players` and `session_members`. | pass |

## Flags
| Tag | Severity | Hops | Why local review missed it | Fix |
|-----|----------|------|----------------------------|-----|
| `H-01`: `resolveSolavisStageCueCommand` dropped `actorIds` | high | `session-runtime-store` → `session-solavis-stage-resolver` | Pre-gate passed `actorIdList`, resolver re-checked only `actorUserId`. | done: added `actorIds` param and forwarded `actorIdList`. |
| `H-02`: `realtime.onCommitted` dropped `linkedSoloActorIds` | high | `realtime.join` → `room.occupants` → `onCommitted` | `Occupant` only stored `{ actorId, role }`. | done: stored normalized `linkedSoloActorIds` on `Occupant` and forwarded on re-check. |
| `H-03`: unbounded `c.req.text()` in `project-routes.ts` | high | HTTP body → `readJsonSafe` → 9 project write routes | Only `session-routes-helpers.ts` was updated initially. | done: switched to `readBoundedRequestText(c.req, 512KB)` returning `413`. |
| `M-01..M-04`: actor cache TTL/clearing, `active = 0` fallthrough, `applyCommand` normalization, WebP/PNG header checks | medium | `hostAuthBridge`, `session-solavis-stage-resolver`, `session-runtime-store`, `creator-style-catalog` | Edge cases found by adversarial Security review. | done: all 4 patched and verified via `stabilization-high-blockers.self-test.mjs` (10/10 PASS). |
| `i18n`: remaining DE strings & prototype lookup in `LibraryEntityCards` | medium | `LibraryEntityCards`, `WorldAtlasWorkbench*`, `AvatarSkinLayersPanel`, `AtlasThreeWorldbuildingPanels` | Found by adversarial Architecture/i18n review. | done: module-scope `new Map(...)` lookups + localized keys in `editors.{de,en}.ts` (3834 keys). |

## Skip reason
n/a

## Notes
- `npm run test-gate`: PASS (incl. `architecture-boundary-check`, `loc-ratchet`, `i18n-parity-and-audit-check`, `i18n-02-parity-drift-check`, `stabilization-high-blockers.self-test.mjs` 12/12, `solavis-03` 9/9, `solavis-04` 8/8, `cc-05b` 4/4, `character-editor-regression-check`, `terra-cona-s9-audit-bugfixes`, `stack-migration-prep-check` PASS, secrets scan clean, `critical=0, high=0`).
- `e2e/stabilization-live-blockers-and-i18n.spec.ts` (`--workers=1 --retries=0`): **2/2 PASS (29.2s)** against live Node/SQLite host; `e2e/character-editor.spec.ts` + `e2e/validate-character-editor-rules-ux.spec.ts` (`--workers=1 --retries=0`): **4/4 PASS (3.3m)** after updating tab selector to localized `Archetyp`.
- `npx --yes ecc-agentshield scan --path .cursor`: exit 0 (`0` critical/high).
- `AGENTS.md`: `11,202` bytes (`< 11,500` budget). `CharacterEditor.tsx`: `981 / 981` LOC. `atlas-prototype-runtime.mjs`: `2099 / 2099` LOC.
- `edge-infra-contracts/*` + `mig-002.json` (`edge-infra-contracts/inventory.json` SHA-256 only) refreshed; `rpc-contracts/inventory.json` untouched.
