# Composition Gate — TOOL-02 (PERFORMANCE Live Playtable Toolboxes, Reveal Reduction & Aiberto SETUP Shortcuts)

- BASE_SHA: 1205676b28844fcbd8955e546e7928648ce5290e
- HEAD_SHA: 6d877f9a1ec49a55eeea60a5443c861e8fdf51c9
- HOP_DIGEST: 3612ce7111c56614bc6ffce2d51f7dd082e1628d2b8cdaf6f9d5d6f496d037d5
- Acceptance tier: browser-e2e
- Deferred integration: None (final slice of LORE-01 → TOOL-01 → TOOL-02 stack)
- Verdict: CLEAR

## Event
- In `PERFORMANCE` mode (live playtable), GM uses `GmQuickImproToolbox` (Instant-NPC w/ save + optional public Lorekeeper entry, live-catalog Shop/Loot, Atlas-place Travel/Weather, Encounter Check w/ Recharts bar chart, wall-clock Turn Timer, Quick Spoiler-Reveal via authoritative `kind: 'reveal'` command) and Player uses `PlayerQuickToolsPanel` (Quick-Math check toggles, Condition Cheat-Sheet, Encumbrance Quick-Check, deterministic 3-point "Wo waren wir?" recap).
- In `SETUP` mode (outside live sessions: Lorekeeper, Atlas, Saga prep, Character Editor), `AibertoChatPanel` displays role-/context-appropriate shortcut buttons (`AibertoSetupShortcutsBar`) and debounced server-filtered `@`-autocomplete (`AibertoMentionMenu`). During live sessions, `AibertoSetupShortcutsBar` is strictly suppressed.

## Hop chain
- GM UI: `GamemasterLiveScreen` (`impro` tab, `forceMount`, `canUseGmControls`-gated) → `GmQuickImproToolbox` → `createNpcCreatureDefinition` / `createArticle` (public face only, never `secretMotive`) / `knowledge.reveal` (`visibility: 'discovered'`).
- Server runtime: `session-runtime-store.ts` (`reduceRevealKnowledge` under `kind: 'reveal'`, GM-only via `writeAccess === true`, caps facts=200 / reveals=400 / discoveries=400, emits `{ id: factId, visibility }` in `eventPayload`) → `session-infra-ports.ts` (`projectRuntimeSnapshotForRole`: collects `players`/`everyone` reveal grants for `actor.role === 'player'`, strips unrevealed/gm_only/character-specific facts, reveals & discoveries for non-GMs, hides `players`-only clues from spectators).
- Player UI: `PlayerLiveScreen` → `PlaytablePlayerDock` (balanced `grid-cols-3`, i18n `tabLabel`) → `PlayerQuickToolsPanel` (pins `viewerRole: 'player'`, receives server-projected `knowledge.projection.facts`, derives strength/weighted load from `panel.model`/`ownSheetEntry`).
- SETUP UI: `AibertoChatPanel` → `resolveAibertoSetupMode` (real `ShellViewId`/`ResolvedRoute` mapping incl. `saga-section`, `character-public`, `player-resolve`, `display`, `session-phase`) → `AibertoSetupShortcutsBar` (suppressed when `isLiveSession`) & `AibertoMentionMenu` (debounced `listMentionCandidates`, WAI-ARIA combobox, `insertAtMention` control/bidi/newline/120-char sanitizer).

## Simulations
- **N-actors:** Real-host Playwright E2E (`e2e/tool-02-live-toolbox-and-setup-shortcuts.spec.ts`, **1/1 PASS in 19.2s**) signs in GM + Player 1 against isolated Hono + SQLite host: GM seeds party article `Stahlpakt Public` + `gm_only` article `GM_SECRET_FACTION_TOOL02`, saves generated NPC, cycles Shop/Travel/Encounter SVG/60s Turn Timer, executes Quick Spoiler-Reveal `"Geheime Falltür unter dem Teppich"`, verifies Aiberto `SETUP` shortcut bar count is `0` in live mode; Player 1 toggles Advantage (chance changes), verifies Recap receives `"Geheime Falltür unter dem Teppich"` and zero `GM_SECRET_FACTION_TOOL02`; GM on `/sagas/:id/lore/wiki` sees `gm-npc` + `@`-mention; Player 1 on `/sagas/:id/lore/wiki` sees `Stahlpakt Public` and NOT `GM_SECRET_FACTION_TOOL02`; Player 1 on `/characters/:id/edit` sees `char-probe`.
- **Invalid/missing:** `scripts/tool-02-live-ui-and-setup-shortcuts.self-test.mjs` proves: Player `reveal` returns `FORBIDDEN`; `gm_only` facts are stripped from BOTH player and spectator projections (JSON-string check); `players`-only `discovered` reveals are visible to players and stripped from BOTH spectator snapshots and spectator event payloads; `insertAtMention` strips `\n`/`\r`/`\u0000`/`\u202E`/`[]`/`@`, clamps to 120 chars, leaves empty labels unchanged, and avoids double spaces; `extractActiveAtMentionQuery` ignores ASCII, Unicode, and plus-addressed emails.
- **Two consumers / crash:** `GmQuickImproToolbox` guards dual NPC + Lorekeeper save with `saveInFlightRef` + `savedNpcSignatureRef` and nested `try/catch` (distinguishes partial success so retries cannot duplicate NPCs), uses wall-clock `deadlineMsRef` with pure state updates on the Turn Timer, preserves tab state via `forceMount`, and guards Recharts `<ResponsiveContainer>` mounting to the active tab with `minWidth={150} minHeight={96}` and `isAnimationActive={false}`.

## Flags
- Reuses existing default-off `AIBERTO_TOOLS_READ_ENABLED` and `AIBERTO_TOOLS_WRITE_ENABLED` / live session membership gates; no new feature flags required.
- `node --experimental-strip-types scripts/tool-02-live-ui-and-setup-shortcuts.self-test.mjs`: PASS.
- `npm run lint`: PASS (13 changed TypeScript files).
- `npm run typecheck`: PASS (13 changed TypeScript files).
- `node scripts/browser-e2e-with-host.mjs e2e/tool-02-live-toolbox-and-setup-shortcuts.spec.ts`: PASS (1/1 in 19.2s).
- `node scripts/stack-migration-prep-check.mjs`: PASS (0 stale).
- `npm run test-gate`: PASS (exit 0).
- Pre-push adversarial review (3 parallel read-only reviewers — Spoilers/AuthZ, State/Timers/Races, DS/CE/AU/i18n): all Critical/High/Medium + key Low findings resolved prior to commit.
