# Composition Gate — mp-u03-combat-ui (#1362 / MP-U03)

- HEAD_SHA: 805d9b24cc5a68364de200d9eb5ecc80adcccdec
- BASE_SHA: 1ac07163fd02878160890f752ea1190609965191
- Date: 2026-12-23
- Verdict: CLEAR
- Note: Delivers `[MP-U03]` Combat UI on 100% SagaTree Design System tokens (`Darker Grotesque`, `@phosphor-icons/react` explicit named imports, `src/shared/ui/*` incl. Radix `Checkbox`, semantic `primary`/`accent`/`destructive` tokens, zero hex hardcodes, zero `lucide-react`, zero `as any` / `@ts-ignore`, zero client RNG): `InitiativeBar.tsx` (round badge, semantic `<ul>`/`<li>` turn pills, `aria-live="polite"` turn/round announcer, Cyan active turn + orthogonal Gold selection ring, Cyan `focus-visible` ring, defense-in-depth `hidden !== true` filter for non-GM, fail-closed stage-only HP for non-GM NPCs & `hpRedacted`, neutral `Verdeckter Zug` when `currentTurnIndex === -1`, GM `Verdeckt` badge & `Nächster Zug` button, `>=44px` touch targets), `CombatActionBar.tsx` (ruleset `combat.actionSlots`, off-turn `reaction` allowed vs `main`/`move`/`free` disabled, unconscious/0 HP/kampfunfähig disables all actions, single Cyan primary CTA on `Komplett-Wurf` with step-specific partial-failure reporting, host-only rolls), `PlaytableGmCarousel.tsx` (active-turn ring, GM `Verdeckt` icon with `role="img"`, localized conditions via shared `resolveConditionLabel`, inline `Label`+`Input` quick Damage/Heal with `inFlightRef`, strict `/^\d+$/` 0–9999 validation, `CircleNotch` busy state & `role="alert"` error feedback), `CombatEncounterGmPanel.tsx` (`rulesetKey`, `hidden` NPC toggle, condition presets, `min-h-11` primary controls & Radix `Checkbox`, semantic tokens, reconciled `targetId` preventing stale `DeathLifecycleControls` fallback, lifted `instances` prop avoiding duplicate fetches), `GmActionPalette.tsx` (PC/NPC start-encounter picker with `hidden` toggle, Radix `Checkbox`, `inFlightRef` guard, `errorDetail` & `role="alert"` error feedback, zero `JSON.stringify`/`<textarea`/`Textarea`), `useCombatEncounter.ts` (`enabled`, `rulesetKey`, `inFlightRef`, session-generation guard, exposes `runtime.commandError`), `usePlayerPanel.ts` (`mutationInFlightRef`, own-PC + slot validation in `spendAction`), and `session-combat-resolver.ts` (closes cross-owner PC existence oracle on `start` fallback, case-insensitive unconscious/dead check & heal removal). Also adds `scripts/mp-u03-combat-ui.self-test.mjs` (6/6, wired into `scripts/test-gate.mjs`) and real-host 4-client Playwright E2E `e2e/mp-u03-combat-ui.spec.ts` (1/1, 0 retries, 13.9s).

## Event

GM starts an encounter via `GmActionPalette` start-encounter picker (or `CombatEncounterGmPanel`) with PCs, visible NPCs, and optional `hidden: true` NPCs; active player spends action slots (`spendAction`) and triggers host-authoritative combat rolls; GM advances turns (`nextTurn`), applies Damage/Heal (via `PlaytableGmCarousel` or `CombatEncounterGmPanel`), and applies conditions; all connected GM, Player, and Spectator clients receive live role-projected SSE updates.

## Hop chain

1. Producer: `GmActionPalette`, `CombatEncounterGmPanel`, `PlaytableGmCarousel`, `InitiativeBar`, and `CombatActionBar` dispatch validated commands with synchronous `inFlightRef` guards (zero client RNG; `errorDetailRef` prevents stale post-`await` closure reads).
2. Transport: `useSessionRuntime.applyCommand` sends commands over the single multiplexed `/runtime` hub per `sessionId` with `latestRevisionRef` and `crypto.randomUUID()` idempotency keys.
3. Service: `session-combat-resolver.ts` strips forged keys, validates owner-in-project before character-type check (closing cross-owner PC oracle), restricts `spendAction` to own conscious PC (case-insensitive `bewusstlos`/`unconscious`/`kampfunfähig`/`tot`/`dead`), allows off-turn `reaction` only, and returns uniform `422 INVALID_OPERATION` for hidden-target and unknown-ID probing.
4. Persistence: `session_runtime`, `session_events`, and `command_idempotency` commit atomically in SQLite; `readEncounterState` reads authoritative state with ruleset-aware action slots across reloads.
5. Consumer: `GamemasterLiveScreen` (gated on `canUseGmControls`, lifted `gmNpcInstances`), `PlayerLiveScreen` (reusing single `usePlayerPanel` SSE instance), and `ViewerLiveScreen` (read-only `role="spectator"`) render `InitiativeBar` / `CombatActionBar` with defense-in-depth `hidden !== true` filtering and stage-only NPC HP.

## Simulations

### N-actors
GM, Player 1, Player 2, and Spectator in 4 isolated Playwright contexts against real Better Auth + SQLite host: GM seeds visible NPC (`Goblin-Späher`, 24 TP) and hidden NPC (`Schatten-Assassine`, 24 TP) and starts encounter via `GmActionPalette` picker; GM sees all 4 participants and 1 `Verdeckt` badge; Player 1, Player 2, and Spectator see zero hidden NPC name/ID in DOM and raw `GET /runtime` JSON, and see `Unverletzt` (never numeric `24/24` or `0/0`) for the visible NPC. Turns advance via SSE without reload: off-turn PC has `main`/`move`/`free` disabled and `reaction` enabled; active PC spends `move` slot and rolls attack (visible in `RollFeed`); hidden NPC turn displays neutral `Verdeckter Zug` (`currentTurnIndex === -1`). GM deals 14 damage to visible NPC (`Unverletzt` -> `Angeschlagen`), knocks PC1 to `0` HP (`Bewusstlos`, all `CombatActionBar` buttons disabled), heals PC1 back (`reaction` re-enabled), and reloads Player 1 (`Angeschlagen` persists). Direct HTTP negative tests assert Spectator `spendAction` -> `403`, Player `nextTurn`/`damage`/`condition` -> `403`, Player `spendAction` on hidden NPC vs unknown ID -> uniform `422`, and Player `spendAction` on visible NPC or other PC -> `403`.

### Invalid/missing
Unknown `rulesetKey` falls back safely to `'sagatree-core'`; NPC missing numeric HP fails closed to `hpRedacted: true` in `readEncounterState` and stage-only display in `InitiativeBar`; `hidden: true` on `kind: 'pc'` is stripped in both `parseCombatCommandInput` and `resolveGmActionCommand`; non-integer or `> 9999` damage/heal amounts rejected inline before dispatch; `FORGED_ENCOUNTER_KEYS` preserves exact MP-R04 contract parity.

### Two consumers / crash
Synchronous `inFlightRef` guards prevent double-click races in `InitiativeBar`, `CombatActionBar`, `PlaytableGmCarousel`, `GmActionPalette`, `useCombatEncounter`, and `usePlayerPanel`; `CombatEncounterGmPanel` reconciles `targetId` whenever `encounter.participants` or `sessionId` changes so `DeathLifecycleControls` never silently falls back to a wrong PC; `useCombatEncounter` respects `enabled: canUseGmControls` and a session-generation ref.

## Flags

- Acceptance tier: real-host-browser-e2e
- Pre-push adversarial reviews: 3 parallel read-only reviewers completed (`d57d7f28` AuthZ/Leaks, `dcc78e73` State/SSE/Races, `016dcf68` DS/CE/AU/Arch); all Critical, High, Medium, and targeted Low findings resolved prior to push.
- Residuals (all-severity disclosure, deferred/pre-existing):
  - Medium (server stealth tradeoff): non-GM streams still receive `nextTurn` `hiddenTurn: true` tick and `redacted: true` events for hidden NPC actions (intentional for neutral `Verdeckter Zug` indicator).
  - Medium (follow-up): `session-combat-resolver.ts` heal from `0 -> >0` removes `bewusstlos`/`unconscious` conditions but does not auto-reset `shared.lifeByCharacter`; full atomic `full-attack` host command remains a follow-up.
  - Low: `gmNpcInstances` does not yet auto-refresh on NPC spawn inside `AdventureNpcCreatureInstancesPanel`; `useSessionRuntime` sibling hooks can still share the same `latestRevisionRef` on simultaneous clicks across panels; shared `EncounterParticipantPicker` extraction deferred; `CombatActionBar` quick rolls use default weapon formulas (`'melee'`, `'1d6'`, `'2d6'`) pending `#1363` full sheet wiring.
  - Info: `AdvanceEncounterTurn` helper requires unredacted GM state (`currentTurnIndex >= 0`); pre-existing `items` tab stub on `GamemasterLiveScreen`.
- Deferred integration: Full in-game character sheet + GM controls (`#1363` / `MP-U04`), simple 2D board (`#1364` / `MP-U05`), full Phase 1 Multiplayer acceptance E2E (`#1365` / `MP-Q01`).
