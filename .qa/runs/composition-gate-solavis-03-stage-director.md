# Composition Gate — solavis-03-stage-director

- HEAD_SHA: d4c9fa9131d5763620c0d0d86a9e18fbcefba180
- BASE_SHA: 3b4e7d8f47733994ea164f0aa445211fdbcedf17
- Date: 2026-12-27
- Verdict: CLEAR
- Acceptance tier: REAL_HOST_AND_PLAYWRIGHT_E2E
- Deferred integration: None — `SolavisMoodController`, `SolavisDirector`, and `SolavisStage` are exported via `src/infrastructure/solavis-engine/index.ts`, wired into `useProgramPresentation.ts`, `SolavisStageControls.tsx`, `SolavisProgramStageBanner.tsx`, `ProgramGmControls.tsx`, `ProgramDisplayShell.tsx`, `ProgramOutputView.tsx`, `GamemasterLiveScreen.tsx`, `DirectorControlRoomScreen.tsx`, `PlayerLiveScreen.tsx`, and `ViewerLiveScreen.tsx`, and enforced fail-closed by `scripts/architecture-boundary-check.mjs` + `scripts/solavis-03-stage-director.self-test.mjs` in `npm run test-gate`.

## Event
A GM or Director selects a 1-click Mood (`day`, `tavern`, `storm`, `crypt`, `combat_alarm`), switches a camera framing preset (`establishing`, `speaker_closeup`, `over_the_shoulder`, `reveal_zoom`, `overview`), adjusts the Fog of Imagination reveal level (`L0`–`L5`), or clicks `Auf Sendung (Program)` (`Take to Program`) in `DirectorControlRoomScreen`. Player and Viewer live screens receive the synchronized, sanitized `audience: 'program'` stage output.

## Hop chain
`src/infrastructure/solavis-engine/{moods,director,stage}.ts` (zero React/`src/app`/`server` imports; `<= 900 ms` mood/reveal clamping, `<= 1` auto-reframe / `4000 ms`, `1` primary + `2` secondary focus budget, deep fail-closed `IV-07` secret stripping) → barrel `src/infrastructure/solavis-engine/index.ts` → `useProgramPresentation.ts` (`readSolavisProgramState` / `serializeSolavisProgramState` via `kind: 'scene'` `payload.shared.solavisStage`) → `SolavisStageControls.tsx` (`GamemasterLiveScreen.tsx` / `ProgramGmControls.tsx` + `DirectorControlRoomScreen.tsx` `previewStaged`) → `ProgramDisplayShell.tsx` / `ProgramOutputView.tsx` / `SolavisProgramStageBanner.tsx` (`PlayerLiveScreen.tsx`, `ViewerLiveScreen.tsx`, `GamemasterLiveScreen.tsx`, `DirectorControlRoomScreen.tsx`) → enforcement (`scripts/architecture-boundary-check.mjs`, `scripts/solavis-03-stage-director.self-test.mjs`, `scripts/i18n-parity-and-audit-check.mjs`, `scripts/test-gate.mjs`).

## Simulations
| Case | Intended | Composed | Result |
|------|----------|----------|--------|
| N-actors | Multiple independent session roles (GM, Director, Player, Viewer) see role-appropriate state; GM/Director publish updates via authorized `kind: 'scene'` writes while Players/Viewers stay read-only. | Verified across real-host GM, Player, Viewer, and Director browser contexts in `e2e/solavis-03-stage-director.spec.ts` (`1 passed`, `0 consoleErrors`, `0 badResponses`). | pass |
| Invalid/missing | Tampered/nested `gm_only`, `gm_only.*`, `character_specific`, `character_specific.*`, `gmNote`, `secret`, `hidden`, `undiscovered` keys must never enter `program` output or `focus`; auto-cuts must respect `4000 ms` throttle and speech lock; reveals must clamp to `<= 900 ms`; excessive focus IDs must drop deterministically. | Deep-stripping runs on both `serializeSolavisProgramState` (write) and `readSolavisProgramState` (read) plus inside `SolavisProgramStageBanner`. Auto-cut throttle (`4000 ms`), speech lock, manual override (`IV-08`), `prefersReducedMotion` (`0 ms`), `L0` label obscuring, and `1 + 2` focus cap all asserted in `solavis-03-stage-director.self-test.mjs`. | pass |
| Two consumers / crash | Preview edits in `DirectorControlRoomScreen` must not be overwritten when `programStage` hydrates asynchronously after mount, and must not publish until `Auf Sendung (Program)` is clicked. | Added `isDirty` guard in `SolavisStageControls.tsx` (`useEffect` hydrates when `!previewStaged || !isDirty`, resets on successful publish). Verified reload persistence on `ViewerLiveScreen` (`crypt` + `reveal_zoom` + `L4`). | pass |

## Flags
| Tag | Severity | Hops | Why local review missed it | Fix |
|-----|----------|------|----------------------------|-----|
| i18n: hardcoded German strings | flag | `SolavisStageControls.tsx` | Initial draft used inline German labels instead of `useLocale()` keys. | done: moved all labels/hints/statuses into `src/lib/i18n/locales/{de,en}/sagaSession.ts` (`program.solavis.*`, `3444` DE/EN keys, `0` hardcoded strings). |
| ui: narrow-rail button truncation | flag | `SolavisStageControls.tsx` | `sm:grid-cols-3` truncated `Taverne`/`Gewitter` in `DirectorControlRoomScreen`'s right rail. | done: switched Mood/Camera grids to `grid-cols-2`; visually verified zero truncation in `director-control-room-crypt-l4.png`. |
| state: preview hydration race | flag | `SolavisStageControls.tsx` | When `previewStaged={true}`, skipping all hydration left initial defaults stale when `programStage` loaded asynchronously. | done: added `isDirty` flag guarding hydration only after local edits. |
| security: dotted `character_specific.*` | flag | `stage.ts` | `isForbiddenProgramKey` checked `gm_only.` prefix but not `character_specific.`. | done: added `key.startsWith('character_specific.')` + self-test coverage. |
| ui: fallback `ProgramDisplayShell` missing prop | flag | `GamemasterLiveScreen.tsx` | Read-only fallback `ProgramDisplayShell` on line 884 lacked `solavisStage`. | done: wired inline (0 added lines; file stays at `973` LOC). |
| runtime: Codex P1 live runtime wiring | flag | `useSolavisLiveStage.ts`, `ProgramOutputView.tsx`, `atlas-three-runtime-fx.ts`, `atlas-three-runtime.ts` | Initial slice rendered badges/tints without instantiating `SolavisStage`/`SolavisAudio` in live runtimes. | done (`f73877cdc`): added `useSolavisLiveStage` (live `SolavisStage` + lazy `SolavisAudio`, RAF crossfade + FOV framing + `>=44px` audio toggle) and `AtlasThreeRuntimeFx.applySolavisStage` (`applyToThreeScene` + camera FOV). |
| auth: Codex P2 director capability command | flag | `session-solavis-stage-resolver.ts`, `session-runtime-store.ts`, `useProgramPresentation.ts` | Generic `kind: 'scene'` command rejected read-only `director`-capability viewers with `FORBIDDEN`. | done (`f73877cdc`): added capability-scoped `kind: 'cue'` / `op: 'publish_solavis_stage'` allowing GM or DB-verified `director`, enforcing `IV-07` server-side, atomically bumping `director.program.revision` (`session-runtime-store.ts` shrunk `1051` → `1040` LOC). |
| a11y: Codex P2 light-mode badge contrast | flag | `SolavisProgramStageBanner.tsx` | `text-foreground` (`#141618` in light mode) on dark `surfaceTintHex` yielded ~1.14:1 contrast. | done (`f73877cdc`): switched banner to explicit `#F4F1EA` ink and `#0A0E17/90` chips (>12:1 in both dark & light themes). |
| audio/motion/touch: Codex P2 re-review fixes | flag | `useSolavisLiveStage.ts`, `ProgramOutputView.tsx`, `SolavisStageControls.tsx` | (1) Clearing `incomingStage` left prior looping audio active without a toggle; (2) 300 ms CSS framing transition lacked reduced-motion override; (3) 6-col reveal buttons shrank to ~27px in 224px tablet rail. | done (`b55192989`): disposed/detached audio and reset `audioMuted` on stage clear; added `motion-reduce:transition-none`; reflowed reveal grid to `grid-cols-3 gap-1.5` with `min-h-11 min-w-11` (`width >= 44px` & `height >= 44px` verified in E2E). |
| iv-10: scene reveal content & PR #1472 merge | flag | `ProgramOutputView.tsx`, `sagaSession.ts` | Banner fog strip covered only top 64px while `SharedScenePresentationView` still exposed full backdrop/description/actors at `L0`/`L1`; `origin/main` also advanced with PR `#1472` (CC-05B). | done (`6a68579c8`): merged `origin/main` (`3b4e7d8f4`, 0 source conflicts, refreshed contracts + `mig-002.json`); added `projectSceneForRevealLevel` + full-stage fog overlay in `ProgramOutputView.tsx` (`L0` obscures scene completely, `L1`/`L2` silhouette/blur, `L3` omits description, `L5` full). |
| display: Codex P1 `/live/display` missing `solavisStage` | flag | `SessionResourceScreen.tsx` | Dedicated `SessionDisplayView` (`/live/display`) was the sole remaining `ProgramDisplayShell` caller not forwarding `solavisStage`, defaulting to reveal level `5`. | done (`088673b7f`): forwarded `solavisStage={solavisStage}` from `useProgramPresentation` into `ProgramDisplayShell` + verified all 6 callers (`self-test` group 9). |
| paint/perf/a11y: Codex edge-case fixes | flag | `ProgramOutputView.tsx`, `useSolavisLiveStage.ts` | (1) Effect-delayed `safeStage` could briefly render L5 before hiding L0; (2) unstable object dep restarted transitions on unrelated roll/presence updates; (3) L0 text on bright `day` fog `#CBDCE8` had low contrast. | done (`d4c9fa913`): derived `effectiveStage` synchronously from incoming prop; keyed effect by deterministic `stageSignature`; wrapped L0 message in `bg-[#0A0E17]/95` card (>14:1 contrast). |
| info: pre-existing `PlayerLiveScreen` stat spacing | info | `PlayerLiveScreen.tsx` | Pre-existing UI spacing (`Körperwiderstand13` / `Manöverwiderstand16`). | noted: out of scope for `#1464`; reported in summary. |
| info: pre-existing GM webcam tile inset overlap | info | `GamemasterLiveScreen.tsx` | Pre-existing avatar inset chip slightly overlaps `Kamera aus` on 3-up tiles. | noted: out of scope for `#1464`; reported in summary. |
| info: pre-existing `kind: 'cue'` no-op in `applyOp` | info | `server/src/modules/session/internal/session-runtime-store.ts` | `kind: 'cue'` appends audit event without mutating `shared.director`, so `DirectorControlRoomScreen` header shows `Program · Rev 0` while `SolavisStageControls` persists `Rev. 4` cleanly via `kind: 'scene'`. | noted: out of scope for `#1464`; reported in summary. |

## Skip reason
n/a

## Notes
- Verified locally on `1c0750e3c435b0ab3f3b8e65522389b973746fde`:
  - `node scripts/solavis-03-stage-director.self-test.mjs` — PASS (8/8 groups)
  - `node scripts/architecture-boundary-check.mjs` — PASS (`loc-ratchet pinned=60` unchanged, `GamemasterLiveScreen.tsx` `973` LOC)
  - `node scripts/i18n-parity-and-audit-check.mjs` — PASS (`3444` DE/EN keys, `0` hardcoded German UI strings)
  - `node scripts/browser-e2e-with-host.mjs --project=chromium e2e/solavis-03-stage-director.spec.ts` — PASS (`1 passed (10.6s)`, `0 consoleErrors`, `0 pageErrors`, `0 badResponses`)
  - `npm run test-gate` — PASS (`810` assets `uncleared=0`, `critical=0`, `high=0`)
- Zero external runtime CDNs; zero Meshy credits consumed.
