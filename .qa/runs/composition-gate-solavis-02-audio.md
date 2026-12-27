# Composition Gate — solavis-02-audio

- HEAD_SHA: f560b6df7d850775d1d646e94c7b253f0a798600
- BASE_SHA: e8ae3a8a2cdb6b9e7d1b1e9e66de8d600428c6dc
- Date: 2026-12-27
- Verdict: CLEAR
- Acceptance tier: REAL_HOST_AND_PLAYWRIGHT_E2E
- Deferred integration: None — `SolavisAudio` is exported via `src/infrastructure/solavis-engine/index.ts`, wired into `AtlasThreeRuntimeFx` / `AtlasThreeRuntime` / `AtlasThreeAtmosphereAndSearch.tsx`, and enforced fail-closed by `scripts/architecture-boundary-check.mjs` in `npm run test-gate`.

## Event
A GM or player opens the 3D Atlas, toggles scene audio (`Ton aus` / `Ton an`), adjusts master volume, switches indoor/outdoor or weather presets (`clear` / `rain` / `storm`), triggers quality tier changes (`high` / `balanced` / `lite`), sends a voice-activity ducking signal, or unmounts the 3D canvas while a LiveKit call remains active.

## Hop chain
`src/infrastructure/solavis-engine/{audio-presets,audio-types,audio}.ts` (sole owner of Web Audio `AudioContext` + `createPositionalBus()`, hard 4-layer budget, offline IR & procedural generators) → barrel `src/infrastructure/solavis-engine/index.ts` → `atlas-three-runtime-fx.ts` / `atlas-three-runtime-loop.ts` / `atlas-three-runtime.ts` → `AtlasThreeAtmosphereAndSearch.tsx` (`data-solavis-audio-toggle`, `data-solavis-audio-volume`) → enforcement (`scripts/architecture-boundary-check.mjs`, `scripts/solavis-02-audio.self-test.mjs`, `scripts/test-gate.mjs`).

## Simulations
| Case | Intended | Composed | Result |
|------|----------|----------|--------|
| N-actors | Multiple independent Atlas/session viewports keep independent `SolavisAudio` instances, layer slots, occlusion flags, and ducking state; LiveKit transport stays strictly separate. | `SolavisAudio` holds zero global mutable state; `livekit-media-plane-adapter.ts` has zero `solavis-engine` imports (asserted in `solavis-02-audio.self-test.mjs`). | pass |
| Invalid/missing | Adding a 3rd environmental layer or 2nd focal event must never exceed 4 total layers; blocked `AudioContext.resume()` must never throw uncaught rejections; raw `AudioListener`/`PositionalAudio` outside `solavis-engine` must fail closed. | Oldest env slot is deterministically evicted (`['env-2', 'env-3']`), focal replaces active, `unlock()` resolves `false` on rejected `resume()`, and `checkSolavisEngineBoundaries` rejects synthetic leaks. | pass |
| Two consumers / crash | Unmount/dispose must stop & disconnect all active and fading nodes, clear cleanup timers, detach listeners/camera, and close the owned `AudioContext` idempotently while keeping WebGL and LiveKit untouched. | `SolavisAudio.dispose()` is idempotent and closes `AudioContext`; `AtlasThreeRuntimeFx.dispose()` disposes audio before PostFX/IBL. Verified in `solavis-02-audio.self-test.mjs` and Playwright `solavis-02-audio-smoke.spec.ts`. | pass |

## Flags
| Tag | Severity | Hops | Why local review missed it | Fix |
|-----|----------|------|----------------------------|-----|
| loc-ratchet: `audio.ts` 835 > 800 LOC | flag | `src/infrastructure/solavis-engine/audio.ts` | Initial single file exceeded the 800 LOC cap for new files. | done: extracted structural Web Audio interfaces and `syncSolavisAudioListenerFromCamera` into `audio-types.ts`. |
| types: `AtlasGraphicsPresetId` literal | flag | `atlas-three-runtime-fx.ts` | Initial mapper compared against `'low'` instead of `'lite'`. | done: updated `mapAtlasPresetToSolavisTier` to check `presetId === 'lite'`, refreshed contracts & `mig-002.json` SHA-256. |
| web-audio: `rampParam` / positional bus / drawer state | flag | `audio.ts` & `AtlasThreeAtmosphereAndSearch.tsx` | PR #1471 Codex P2 review caught (1) immediate `param.value = target` after `linearRampToValueAtTime`, (2) `THREE.AudioListener` bypassing owned mixer context, and (3) tools-drawer remount resetting mute/volume state. | done (`9082d65b5`): removed immediate `.value` write after ramp, replaced `createPositionalAnchor()` with owned-context `createPositionalBus()` routed into `duckGain` and tracked for `dispose()`, added `getAudioState()` hydration on drawer remount, verified in self-test + Playwright `solavis-02-audio-smoke.spec.ts`. |
| web-audio: ended slots & 44px volume touch target | flag | `audio.ts` & `AtlasThreeAtmosphereAndSearch.tsx` | PR #1471 Codex P2/P3 re-review caught (1) non-looping `base`/`env` slots staying occupied after `onended`, and (2) range input itself being `h-2` instead of `>=44px` tall. | done (`8991d7f4b`): cleared `baseLayer` and `envLayers`/`envOrder` inside `source.onended`; expanded range input interactive box to `h-11 min-h-11` with styled track/thumb; verified in self-test + Playwright `boundingBox.height >= 44`. |
| info: pre-existing Metal shader notice | info | Atlas terrain `MeshStandardMaterial` | Unrelated to `SolavisAudio` (0 GPU textures added): Apple Metal reports `MAX_TEXTURE_IMAGE_UNITS(16)` on Atlas terrain. | noted: tracked as pre-existing Low/Info; `audioErrors()` and `badResponses` post-login are empty (`[]`). |

## Skip reason
n/a

## Notes
- Verified locally on `f560b6df7d850775d1d646e94c7b253f0a798600` (after merging `origin/main` `e8ae3a8a2`):
  - `node scripts/stack-migration-prep-check.mjs` — PASS (42/42 + 6/6)
  - `npm run test-gate` — PASS (`Test Gate passed.`, `810` assets `uncleared=0`, `critical=0`, `high=0`)
- Previously verified on `5d3c07d7ec49e095f17ad437835f157ff8b2671c` (after merging `origin/main` `2527756f0`):
  - `node scripts/stack-migration-prep-check.mjs` — PASS (42/42 + 6/6)
  - `npm run test-gate` — PASS (`Test Gate passed.`, `810` assets `uncleared=0`, `critical=0`, `high=0`)
- Previously verified on `8991d7f4b96f7b3bdb13fcffd36ba6a46036533e` (same Solavis Audio source):
  - `node scripts/solavis-02-audio.self-test.mjs` — PASS
  - `node scripts/solavis-01-engine.self-test.mjs` — PASS
  - `node scripts/architecture-boundary-check.mjs` — PASS
  - `npm run check:stack-migration-prep` — PASS (42/42 + 6/6)
  - `npm run test-gate` — PASS (`Test Gate passed.`, `uncleared=0`, `critical=0`, `high=0`)
  - `PLAYWRIGHT_HARDWARE_WEBGL=1 node scripts/browser-e2e-with-host.mjs --project=chromium e2e/atl4-l01-atmosphere.spec.ts` — PASS (9.5s)
  - `PLAYWRIGHT_HARDWARE_WEBGL=1 node scripts/browser-e2e-with-host.mjs --project=chromium e2e/solavis-02-audio-smoke.spec.ts` — PASS (4.4s; screenshot visually inspected)
- Zero external runtime CDNs; zero Meshy credits consumed; `0 %` additional GPU load.
