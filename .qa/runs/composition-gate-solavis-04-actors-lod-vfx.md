# Composition Gate — solavis-04-actors-lod-vfx

- HEAD_SHA: 8ced74100b62a450550d0429040645faa1987cb6
- BASE_SHA: e0be5444b1393617a29e4d05ed0c411050559545
- Date: 2026-12-27
- Verdict: CLEAR
- Acceptance tier: REAL_HOST_AND_PLAYWRIGHT_E2E
- Deferred integration: None — `SolavisActorRigController`, `SolavisSocialGazeController`, `SolavisAudioLipSyncController`, `resolveSolavisSecondaryMotionEnabled`, `solveSolavisTwoBoneIk`, `SolavisCharacterLodManager`, and `SolavisVfxPool` are exported via `src/infrastructure/solavis-engine/index.ts`, wired into `CharacterStudioRuntime` via `src/infrastructure/character/avatar/character-studio-solavis-actors.ts`, and enforced fail-closed by `scripts/architecture-boundary-check.mjs` + `scripts/solavis-04-actors-lod-vfx.self-test.mjs` in `npm run test-gate`.

## Event
A live scene or Character Studio runtime renders one or more actors (`pc`, `npc`, `creature`), switches quality tiers (`high` / `balanced` / `lite`), receives a LiveKit speaker/audio-level signal or `SagaTree Core` outcome (`spell_cast`, `dice_roll`, `torch_pulse`, `seam_glow`, `structure_fracture`), or enables `prefers-reduced-motion`.

## Hop chain
`src/infrastructure/solavis-engine/{actors,character-lod,vfx-pool}.ts` (zero React/`src/app`/`server` imports; damped Social Gaze, LiveAct-yielding audio `jawOpen`, secondary motion gate, analytic 2-bone IK, 3-tier LOD with hysteresis/speaker priority/caps, fixed-capacity GC-safe VFX pool with `#21` fracture hook) → barrel `src/infrastructure/solavis-engine/index.ts` → `src/infrastructure/character/avatar/character-studio-solavis-actors.ts` → `src/infrastructure/character/avatar/character-studio-runtime.ts` (`991/991` LOC, preserves VRM-1.0 55 bones / 21 humanoid / shape keys / 52 ARKit / `gazeMode: "bones"`) → enforcement (`scripts/architecture-boundary-check.mjs`, `scripts/solavis-04-actors-lod-vfx.self-test.mjs`, `scripts/liveact-face-human-repro-check.mjs`, `scripts/test-gate.mjs`).

## Simulations
| Case | Intended | Composed | Result |
|------|----------|----------|--------|
| N-actors | Multiple actors (`pc`, `npc`, `creature`) share one rig/LOD/VFX pipeline; active speaker wins priority LOD slot; `lite` caps `LOD0` at `1`. | Verified in `solavis-04-actors-lod-vfx.self-test.mjs` (6-actor crowd) and `e2e/solavis-04-actors-lod-vfx.spec.ts` (real-host WebGL 3-actor scene across `Hoch`, `Ausgewogen`, `Sparsam`). | pass |
| Invalid/missing | Active LiveAct webcam must suppress audio lip-sync & eye writes; `lite` and `prefers-reduced-motion` must disable secondary motion and VFX (`0` active particles); 5,000 bursts must not grow pool memory. | Verified in `solavis-04-actors-lod-vfx.self-test.mjs` Groups 2, 3, 6 (`expressionWrites === 0`, `eyeWrites === 0` under webcam; `activeParticles <= capacity`; `droppedDisabled > 0` in `lite`/`reducedMotion`) and visually confirmed in `solavis-04-lite.png` (`VFX: 0/192`). | pass |
| Quality downgrade / cleanup | Downgrading `high` → `balanced` → `lite` clears excess VFX slots without reallocating buffers, restores `Object3D` shadows/materials on `LOD0`/`restoreObject3D`, and frees GPU geometry/material/hooks on idempotent `dispose()`. | Verified in `solavis-04-actors-lod-vfx.self-test.mjs` Groups 5 & 6 (`scene.children.length === 0`, double `dispose()` safe) and `e2e/solavis-04-actors-lod-vfx.spec.ts` (`creature-drake` shadow removed in `LOD2`). | pass |
| Regression | CC-01, CC-02, CC-03 and LiveAct face/human repro remain green with zero console/page/5xx errors. | `liveact-face-human-repro-check.mjs` PASS (masculine/feminine/neutral); `cc-01`, `cc-02`, `cc-03` (×2), `solavis-04` all PASS (`5 passed`, `1.2m`, `0 consoleErrors`, `0 pageErrors`, `0 badResponses`). | pass |
