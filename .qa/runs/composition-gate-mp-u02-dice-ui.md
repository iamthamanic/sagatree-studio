# Composition Gate — mp-u02-dice-ui (#1361 / MP-U02)

- HEAD_SHA: c14f6ba19fc489220971b96043d1d7d7c0111d40
- BASE_SHA: 0ebff31093f6eac43d0191da0b3849bb35a1bcc9
- Date: 2026-12-23
- Verdict: CLEAR
- Note: Delivers `[MP-U02]` Dice UI on 100% SagaTree Design System tokens (`Darker Grotesque`, `@phosphor-icons/react` explicit imports, `src/shared/ui/*`, Cyan active / Gold hover / Danger Nat 1, zero hex hardcodes, zero client RNG): `DiceConsole.tsx` (d4–d100 quickbar with container-safe `auto-fit` grid, custom formula validated via `parseDiceFormula`, Normal/Vorteil/Nachteil auto-normalizing non-1d20 quick dice, GM-only `Verdeckt` toggle, damage follow-up bar), `RollFeed.tsx` (live `gameplay.shared.rollFeed`, Nat 20/Nat 1 WCAG AA contrast, redacted `secret-hint` with zero leaked fields, secret-check damage follow-up button hidden, active group-check SG hidden for non-GMs, inline error handling), `GroupCheckBanner.tsx` (single authoritative banner per player, shared `Checkbox` primitive, case-insensitive `hasOwnProperty` response matching, prompt-change state reset, zero SG display), `GmGroupCheckPromptCard.tsx` (rejects empty SG, container-safe layout, `min-h-11` SelectItems, live response tally, clear button), 1-click skill tiles in `PlaytablePlayerDock.tsx`, read-only `RollFeed` in `ViewerLiveScreen.tsx`, and topbar quick-actions + Escape/focus-restoring single-instance drawer + Phone section switcher in `GamemasterLiveScreen.tsx`. Fixes Critical HTTP/1.1 6-connection SSE exhaustion by multiplexing `subscribeSessionRuntime` per `sessionId` in `src/infrastructure/session/session-runtime-channel.ts` (regenerated `edge-infra-contracts` + updated `mig-002.json` SHA-256), syncs `session_runtime.state_json.status` in `session-lifecycle-store.ts`, separates transient `commandError` from connection `error` with `latestRevisionRef` in `useSessionRuntime.ts`, fails closed on `readActiveGroupCheck` target, and adds `scripts/mp-u02-dice-ui.self-test.mjs` (3/3) + real-host 4-client Playwright E2E `e2e/mp-u02-dice-ui.spec.ts` (1/1, 0 retries, 8.6s).

## Event

GM requests a group check (`action: 'promptGroupCheck'`) or rolls a secret/public die (`intent: 'dice-formula'`, optional `gmOnly: true`); Players click `Probe würfeln`, 1-click skill tiles, `DiceConsole` quick dice/custom formula, or `Schaden nachwürfeln`; all connected GM/Player/Spectator clients receive live role-filtered SSE updates via `gameplay.shared.rollFeed` and `gameplay.shared.groupCheck`.

## Hop chain

1. Producer: `DiceConsole`, `GroupCheckBanner`, `GmGroupCheckPromptCard`, `PlaytablePlayerDock` quick-skill buttons, and `RollFeed` inline damage trigger dispatch commands via `useSessionRuntime.applyCommand` (zero client RNG; `inFlightRef` guards against double submit).
2. Transport: `src/infrastructure/session/session-runtime-channel.ts` multiplexes at most 1 `/api/v1/sessions/:sessionId/runtime/stream` SSE connection per `sessionId` per tab and fans out role-filtered frames plus `publishLocalRuntimeSnapshot` updates; `server/src/api/session-routes.ts` accepts commands with `expectedRevision` (`latestRevisionRef`) and unique `idempotencyKey`.
3. Service: `session-lifecycle-store.ts` keeps `session_runtime.state_json.status` synced with `play_sessions.status`; `session-roll-resolver.ts` enforces GM-only `gmOnly`/`promptGroupCheck`/`clearGroupCheck`, ignores forged keys, and resolves authoritative RNG server-side.
4. Persistence: `session_runtime`, `session_events`, and `command_idempotency` commit atomically inside SQLite `BEGIN IMMEDIATE`.
5. Consumer: `usePlayerPanel` (single shared instance via `externalPanel`), `GamemasterLiveScreen` (gated on `canUseGmControls`), and `ViewerLiveScreen` (read-only `role="spectator"`) render `RollFeed` & `GroupCheckBanner` with role-appropriate redaction.

## Simulations

### N-actors
GM, Player 1, Player 2, and Spectator in 4 isolated Playwright browser contexts against real Better Auth + SQLite host: GM prompts group check with secret SG `19`; Player 1 & Player 2 see exactly 1 `GroupCheckBanner` each with zero `SG 19`; Player 1 rolls via banner, Player 2 rolls via 1-click skill tile; all 4 clients update live via SSE without reload; GM rolls secret `3d100+47`, GM sees formula & total, Player 1/Player 2/Spectator DOM and raw `GET /runtime` show strictly `Verdeckter Wurf der Spielleitung` with zero leaked formula/total/SG. Direct HTTP negative tests verify Player 1 sending `gmOnly: true` or `promptGroupCheck` receives `403`.

### Invalid/missing
Empty SG string rejected client-side; custom/damage formulas validated against `parseDiceFormula` (`maxLength=128`); non-`1d20` quick dice auto-normalize `Vorteil`/`Nachteil` to `normal`; invalid commands populate `commandError` without flipping `connection.kind='error'` or locking out the player dock; `readActiveGroupCheck` fails closed to `target: null` when `includeGmTarget !== true`.

### Two consumers / crash
Multiplexed SSE hub keeps 1 `/runtime/stream` socket per `sessionId` even with 6+ concurrent hooks on `GamemasterLiveScreen` (fixing HTTP/1.1 socket starvation); `latestRevisionRef` prevents stale-revision races across rapid commands; `GroupCheckBanner` resets state and ignores stale async resolutions on `prompt.id` change.

## Flags

- Acceptance tier: real-host-browser-e2e
- Pre-push adversarial reviews: 3 parallel read-only reviewers completed (`f74a52a6`, `bd7332b1`, `bbe27403`); all Critical/High/Medium and key Low findings resolved prior to push.
- Residuals (all-severity disclosure, deferred/pre-existing):
  - Medium (server contract): `session-roll-resolver.ts` still attaches `target` to resolved public check entries while group check is open (UI suppresses display in `RollFeed` & `PlayerPanel` during active group check; server-side deferral optional follow-up).
  - Low: BE/FE character sheet mismatch (`isCompleteSheetPayload` checks `sagatree_profile` vs FE reads `sagatreeProfile`) — fixture writes both; align cleanly in `#1363`.
  - Low: Pre-existing primitive items (`badge.tsx` dark destructive text contrast, `input.tsx`/`select.tsx` focus ring color token, `PlayerPanel.tsx` legacy raw checkbox & form consolidation, `PlaytableGmWorldFactsCard.tsx` mixed labels, `PlaytablePlayerDock.tsx` hardcoded `'0'` gold, `followUpToRollId` existence check server-side).
  - Info: `e2e/helpers/mp-playtable-fixture.ts` uses ephemeral local password and random suffix.
- Deferred integration: Combat UI (`#1362` / `MP-U03`), full in-game sheet (`#1363` / `MP-U04`), 2D board (`#1364` / `MP-U05`), full Phase 1 Multiplayer acceptance E2E (`#1365` / `MP-Q01`).
