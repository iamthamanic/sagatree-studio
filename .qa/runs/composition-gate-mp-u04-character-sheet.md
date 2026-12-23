# Composition Gate — mp-u04-character-sheet (#1363 / MP-U04)

- HEAD_SHA: 40e006434b0317a0ebf3193eb66b470c86c3cf38
- BASE_SHA: bc9ceb1ae58bfcb375cbd8746ff00b4d6eb12de7
- Date: 2026-12-23
- Verdict: CLEAR
- Note: Delivers `[MP-U04]` Full In-Game Character Sheet & GM Controls on 100% SagaTree Design System tokens (`Darker Grotesque`, `@phosphor-icons/react` explicit named imports, `src/shared/ui/*` incl. Radix `Dialog`, `Switch`, `Label`, `Badge`, semantic `primary`/`accent`/`destructive` tokens, zero hex hardcodes, zero `lucide-react`, zero `as any` / `@ts-ignore`, zero client RNG): `GET /api/v1/sessions/:sessionId/character-sheets` (`Cache-Control: no-store`, checks `linkedSoloActorIds`, non-GM without assigned session PC returns `200 { role: 'spectator', sheets: [] }`, player own-PC stripped of GM secrets, `?characterId=` mismatch returns `403`, GM sees all session PCs + `gmNotes`, missing/soft-deleted `?characterId=` returns `404`), `session-sheet-resolver.ts` (`shortRest`/`longRest`/`resetResources`/`setTempHp`/`setDrive`/`setGmNote`/`setSceneVisible`, player blocked from `longRest`/`resetResources` during active combat, `driveByCharacter` + `resourcesByCharacter[id].drive` strictly synced, `setDrive` enforces `driveMax`, `setGmNote` rejects non-string `note` & deletes empty key, `longRest`/`resetResources` sync `hpByCharacter` + `conditionsByCharacter`, `sanitizeCharacterSheetForPlayer` strips `FORBIDDEN_KEYS` & drops `gmOnly` containers, `projectSheetDataForRole` strips `gmNotesByCharacter` from top-level/`shared`/`gameplay.shared`/`events`), `session-combat-resolver.ts` GM-only `action: 'setHidden'` on NPC participants, `src/infrastructure/session/session-character-sheets.ts` (`credentials: 'include'`, `cache: 'no-store'`), `src/domains/session/contracts/character-sheet-overlay.ts` (pure SagaTree rules-kernel 6-vitals builder with `mind`, `SagaTreeSkillRankMap`, `computeSagaTreeDerivedStats`, `getSagaTreeExperienceBonus`, `tempHp` capped `0..999`), `FullCharacterSheetOverlay.tsx` (`max-w-[calc(100%-1.5rem)] sm:max-w-4xl`, `max-h-[90dvh]`, `min-h-11` controls, `sm:grid-cols-3 lg:grid-cols-6`, dirty-tracking refs on `noteDraft`/`tempHpInput`, resets feedback on `[characterId, open]`, `busyKey` locks `DiceConsole`, `aria-busy`, `aria-invalid`, `React.useId()`, `"Zurücksetzen"`), and wiring in `PlaytablePlayerDock`, `PlaytableGmCarousel`, `usePlayerPanel`, `PlayerLiveScreen`, and `GamemasterLiveScreen`. Also adds `scripts/mp-u04-character-sheet.self-test.mjs` (6/6, wired into `scripts/test-gate.mjs`) and real-host 4-client Playwright E2E `e2e/mp-u04-character-sheet.spec.ts` (1/1 PASS, 0 retries, 10.1s). Refreshes `.qa/intake/edge-infra-contracts/{infra-session.md,inventory.json,source-contracts/infra-session.json}` and `.qa/evidence/stack-migration-prep/completion/mig-002.json` for `session-character-sheets.ts`.

## Event

Player opens own full character sheet via `PlaytablePlayerDock` (6 vitals, Temp-TP, short/long rest, drive, 1-click attribute/skill rolls via host-authoritative `DiceConsole`) or GM opens any session PC sheet via `PlaytableGmCarousel` (same controls plus secret `gmNotes`, `sceneVisible` toggle, and encounter NPC `setHidden` toggles). All mutations go through `POST /api/v1/sessions/:sessionId/runtime/commands` and propagate via role-projected SSE.

## Hop chain

1. Producer: `FullCharacterSheetOverlay` dispatches validated `gameplay` sheet commands (`sheetAction`), `combat` (`setHidden`), and host-only `roll` commands with `busyKey` / `inFlightRef` guards (zero client RNG) and fetches sheets via `listSessionCharacterSheets` (`AbortController`, `cache: 'no-store'`).
2. Transport: Commands use the multiplexed `/runtime` hub per `sessionId` with fresh `latestRevisionRef` and `crypto.randomUUID()` idempotency keys; sheet reads use `GET /api/v1/sessions/:sessionId/character-sheets` with `credentials: 'include'`.
3. Service: `session-sheet-resolver.ts` enforces role gates (spectator `403`, player own-PC only, blocks player `longRest`/`resetResources` during active combat, GM-only `setGmNote`/`setSceneVisible`), clamps `tempHp` (`0..999`) and `drive` (`0..driveMax`), and strips `gmNotesByCharacter` / `gmOnly` containers in `projectSheetDataForRole`. `session-routes.ts` returns `200 { role: 'spectator', sheets: [] }` for non-GMs without an assigned session PC and `403` on mismatched `?characterId=`.
4. Persistence: `session_runtime`, `session_events`, and `command_idempotency` commit atomically in SQLite; `session-runtime-store.ts` strips `gmNotesByCharacter`, `resourcesByCharacter`, `driveByCharacter`, and `sceneVisible` from blind `scene`/`gameplay` merges.
5. Consumer: `GamemasterLiveScreen` (all session PCs + `gmNotes` + `setHidden` NPC toggles), `PlayerLiveScreen` (own PC only, zero GM tab/notes), and `ViewerLiveScreen` (zero sheet trigger, zero fetch, zero sheet DOM).

## Simulations

### N-actors
GM, Player 1, Player 2, and Spectator in 4 isolated Playwright contexts against real Better Auth + SQLite host: GM opens PC1 full sheet, confirms 6 vitals, saves secret GM note (`gmNotes`), toggles scene visibility; raw HTTP `GET /character-sheets` returns full sheet + secret note for GM, own stripped sheet for Player 1, `200 { role: 'spectator', sheets: [] }` for Spectator, and `403` for Player 1 requesting `?characterId=<pc2>`. Raw `GET /runtime` for Player 1 and Spectator contains zero secret note text or `gmNotesByCharacter`. Player 1 opens own sheet via `PlaytablePlayerDock`, confirms 6 vitals, zero GM tab/notes, settled touch targets `>= 44px`, updates Temp-TP to `6`, runs `Kurze Rast`, executes 1-click `strength` roll. Spectator sees zero sheet trigger or secret note. Direct negative AuthZ HTTP checks (with fresh revision) confirm `403` for P1 `setGmNote`, P1 `setSceneVisible`, P1 cross-PC `longRest`, P1 `setHidden`, and Spectator `shortRest`.

### Invalid/missing
Non-string `setGmNote` payload rejected; empty note deletes key; `tempHp` clamped `0..999`; `drive` clamped `0..driveMax`; missing/soft-deleted `?characterId=` for GM returns `404`; `sagatreeProfile`/`sagaTreeProfile`/`sagatree_profile`/`profile` normalized consistently without legacy product name; `Number.isFinite` guards prevent `NaN` vitals.

### Two consumers / crash
Dirty-tracking refs on `noteDraft` and `tempHpInput` prevent background SSE snapshots from overwriting unsaved edits; feedback resets on `[characterId, open]`; `AbortController` cancels stale sheet fetches on session/character switch; `GamemasterLiveScreen` avoids refetch storms on dialog close; `busyKey` locks `DiceConsole` during in-flight mutations.

## Flags

- Acceptance tier: real-host-browser-e2e
- Pre-push adversarial reviews: 3 parallel read-only reviewers completed (`7ec3aa00` AuthZ/Projection, `52ff6cb9` State/SSE/Races, `0d381d4b` DS/CE/AU/Arch); all Critical, High, and targeted Medium/Low findings resolved prior to push.
- Residuals (all-severity disclosure, deferred/pre-existing):
  - Medium (follow-up policy): player `setTempHp` currently allows `0..999` cap rather than GM-only or ruleset-derived max cap.
  - Medium (follow-up): `sceneVisible` state is persisted and role-gated server-side; dedicated stage-overlay hide/show UI wiring across all views remains a follow-up.
  - Medium (follow-up): `tempHp` is displayed and persisted in `resourcesByCharacter`; automatic `tempHp` absorption inside `session-combat-resolver.ts` damage math remains a follow-up.
  - Low: `setGmNote`/`setHidden` emit metadata-shell SSE events to non-GM listeners (zero secret values leaked); pre-existing `Math.random()` idempotency fallback in `session-routes.ts`; `src/shared/ui/dialog.tsx` default Close button size/`"Close"` label; `src/shared/ui/input.tsx`/`textarea.tsx` focus ring token parity; `PlayerLiveScreen`/`GamemasterLiveScreen` inline sheet-fetch error banner follow-up; `character-service.ts` intentionally kept untouched to preserve `infra-character.json` hash pin.
  - Info: `sagatree-name-ban-check` passed after removing legacy `sagadrive_profile` fallback from `character-sheet-overlay.ts` and restoring `character-service.ts`; `npm run test-gate` passed (`stack-migration-prep-check: PASS`).
- Deferred integration: Simple 2D board (`#1364` / `MP-U05`), full Phase 1 Multiplayer acceptance E2E (`#1365` / `MP-Q01`).
