# Composition Gate — atl4-l01

- Feature slug: `atl4-l01`
- HEAD_SHA: 203d2ace1b523d9820c8a956e010e864585091a2
- BASE_SHA: 67ef9c9fc56a326bcc1b9cffea6863dd002f408f
- HOP_DIGEST: 6787367757a71022df47c44e0c6d2965c6f77f478af72153ad9f65068cee6469
- Date: 2026-12-23
- Verdict: CLEAR
- Acceptance tier: `scripts/atl4-l01-atmosphere.self-test.mjs` (6/6), `e2e/atl4-l01-atmosphere.spec.ts` (1/1, 24.0s), `e2e/atl3-c01-satellite-view.spec.ts` (3/3, 59.6s), `npm run test-gate`, `node scripts/composition-gate.mjs`
- Deferred integration: none — dynamic time-of-day (`day`, `dusk`, `night`), fog (`none`, `mist`, `dense`), and weather/rain (`clear`, `rain`, `storm`) run on the canonical Three.js workstation with explicit Low/Balanced/High particle budgets, indoor/top-down guards, Undo/Redo, Save/Reload, and player-view secret redaction parity.

## Event

An authenticated GM selects a time-of-day, fog preset, or weather/rain preset inside the Atlas Three.js workstation. The change updates the single canonical `UnifiedCanvasDoc.atmosphere` payload via an atomic updater against unmasked `docRef.current` (never overwriting LOD-masked `layers`), persists via host save, renders deterministically in Three.js with reusable scratch objects and `LineSegments` rain particles, and respects player-view projection redaction and `authority: 'atmospheric'`.

## Hop chain

1. **Producer:** `AtlasThreeWorkstation` emits `onCommitAtmosphere(next)` (disabled when `!canEdit`, `min-h-11` buttons, Phosphor `size-4` icons, Cyan active / Gold hover tokens).
2. **Authorize:** Read-only viewers / players cannot mutate atmosphere (`disabled={!canEdit}` in UI; host `canEditWorld` authoritative on writes).
3. **Domain:** `src/domains/world/atlas/atlas-atmosphere.ts` provides pure deterministic FNV-1a + Mulberry32 render spec resolution, explicit Low (`0`) / Balanced (`360`) / High (`900`) rain budgets, and indoor/top-down guards. `unified-canvas-doc.ts` parses/serializes optional `atmosphere` and drops invalid optional payloads without wiping maps.
4. **Projection Parity:** `src/domains/world/atlas/party-map-projection.ts` and mirror `server/src/modules/world/internal/party-map-projection.ts` stay byte-identical (except header comment) and strictly allowlist `authority: 'atmospheric'`, enums, and bounded numeric ranges, flagging secret leaks in `partyPayloadLeaksSecrets`.
5. **Infrastructure:** `src/infrastructure/world/atlas-three/atlas-three-atmosphere.ts` (`AtlasThreeRainSystem`) and `atlas-three-runtime.ts` update sky/fog/light/rain in-place using reusable scratch objects (zero per-frame allocations), release GPU buffers cleanly on context loss, multimap transitions, and `dispose()`.
6. **Consumer:** Real-Host E2Es verify Undo/Redo, Save/Reload, Low/Balanced/High budgets, WebGL context loss/restore, phone `44x44` touch targets without overflow, and zero regression on `atl3-c01-satellite-view.spec.ts`.

## Simulations

| Case | Intended | Composed | Result |
|---|---|---|---|
| N-actors | GM edits persist; player view receives only allowlisted atmospheric fields and cannot edit | `canEdit` guard + mirrored FE/Host `party-map-projection` allowlist | **PASS** (`atl4-l01-atmosphere.self-test`, `atl4-l01-atmosphere.spec.ts`) |
| Invalid/missing | Invalid optional `atmosphere` dropped without losing map; legacy docs default cleanly | `parseUnifiedCanvasDoc` drops malformed `atmosphere`; `normalizeAtlasAtmosphere` defaults | **PASS** (`atl4-l01-atmosphere.self-test`) |
| Two consumers / crash | LOD-masked `lodAwareDisplayDoc.layers` never persisted on atmosphere edit; WebGL context loss clears rain GPU resources cleanly | `commitAtmosphere` mutates unmasked `docRef.current`; `releaseGpuResources()` + `handleContextLost()` | **PASS** (`atl4-l01-atmosphere.self-test`, `atl4-l01-atmosphere.spec.ts`) |

## Flags

| Tag | Severity | Hops | Status | Notes |
|---|---|---|---|---|
| Unmasked doc update | High | ui → persistence | Fixed | Switched from `onCommitDoc({ ...doc })` to atomic `onCommitAtmosphere` against `docRef.current` |
| Per-frame allocations | High | runtime | Fixed | Reusable `tmpHorizon`/`tmpMist`/`sceneBg`/`sceneFog` + memoized `atmSpec` |
| Fog buttons `canEdit` & icon size | Medium | ui | Fixed | Added `disabled={!canEdit}`, disabled styles, `size-4 shrink-0` |
| Malformed optional `atmosphere` | High | domain | Fixed | Drops invalid optional `atmosphere` instead of returning `null` doc |
| `infra-world` source contracts | Info | qa | Fixed | Regenerated `infra-world.json`, `infra-world.md`, `inventory.json`, re-pinned `mig-002.json`, refreshed issue contracts |
