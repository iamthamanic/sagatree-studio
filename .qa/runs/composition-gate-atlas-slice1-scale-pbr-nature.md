# Composition Gate — atlas-slice1-scale-pbr-nature

- HEAD_SHA: 3e8d344e291cb760ac97c7321ac65c1bddd9ce3c
- BASE_SHA: 34c6d2b1b7a6f14f3855a39a54230238f5d455c0
- Date: 2026-12-26
- Verdict: CLEAR
- Acceptance tier: REAL_HOST_AND_PLAYWRIGHT_E2E
- Deferred integration: None — FE & Host `party-map-projection.ts`, v1→v2 `terraConaEdits` migration, and legacy heightfield migration are all live and tested in this PR.

## Event
A GM or player loads/views the scaled `1.55×` Terra Cona 3D world atlas (`[-1450..+3000]`), sculpts terrain, or edits building overrides/custom buildings — including worlds containing legacy pre-`1.55×` `terraConaEdits` or delta heightfields — while party projection continues to redact all GM secrets identically on FE and Host.

## Hop chain
`terra-cona-building-edits.ts` (`coordScaleVersion: 2`, `0..1550` bounds, one-time `1.55×` v1→v2 migration) + `terra-cona-heightfield-migration.ts` (`WeakMap`-cached one-time `1.55×` resample onto `-1450..+3000`) → `src/domains/world/atlas/party-map-projection.ts` & `server/src/modules/world/internal/party-map-projection.ts` (parity allowlist for `coordScaleVersion: 2`, strict rejection of other values, zero secret leakage) → `terra-cona-v8-relief.ts` (`buildTerraConaWorldHeightfieldSource` / `sampleTerraConaCombinedElevation`) → `atlasThreePointerDown.ts` (migrates legacy heightfield before sculpting commit) → `atlas-three-postfx.ts` & `atlas-three-terrain-shader.ts` & `atlas-three-nature-kit.ts`.

## Simulations
| Case | Intended | Composed | Result |
|------|----------|----------|--------|
| N-actors | Multiple independent worlds mix legacy v1 and scaled v2 `terraConaEdits` and heightfields with zero cross-world bleed. | Both migrations are pure, deterministic transforms with `WeakMap` keying by object identity and no global mutable world state. | pass |
| Invalid/missing | Invalid `coordScaleVersion` (e.g. `99`), `gmNote`, or unknown extra keys must be rejected/stripped in party projection; out-of-range coords clamp to `[0, 1550]`. | FE & Server `party-map-projection.ts` both allow only `coordScaleVersion === 2`, reject invalid versions via `partyPayloadLeaksSecrets`, and strip `gmNote`/extras identically (`terra-cona-world-editor.self-test` 6/6). | pass |
| Two consumers / crash | Repeated parses/reads of migrated v2 building edits and migrated heightfields must be idempotent and never double-scale coordinates (`1.55²`). | `parseTerraConaBuildingEdits` stamps `coordScaleVersion: 2` so subsequent reads use scale `1.0`. `isLegacyTerraConaHeightfield` returns `false` on `-1450..+3000` (`4450`) grids so re-reads return the exact same object. | pass |

## Flags
| Tag | Severity | Hops | Why local review missed it | Fix |
|-----|----------|------|----------------------------|-----|
| migration: `terraConaEdits` v1→v2 | flag | `terra-cona-building-edits.ts` → FE/Server `party-map-projection.ts` | Legacy persisted edits had no scale version marker and stayed clamped at `[0, 1000]`. | done: expanded bounds to `[0, 1550]`, added idempotent `coordScaleVersion: 2` migration and FE/Server parity allowlist (both `1025` LOC <= `1026` cap). |
| migration: legacy delta heightfield | flag | `terra-cona-v8-relief.ts` → `atlasThreePointerDown.ts` | Legacy `[-1200..+2200]` (`3400 wu`) delta heightfields remained at pre-scale absolute coordinates. | done: added pure `terra-cona-heightfield-migration.ts` with lossless `1.55×` affine transform for legacy `deltaMode` grids (plus `worldBounds` union for outer islands) and forward-splat mapping for legacy `[0..1000]` biome masks on read and prior to sculpt commits. |

## Skip reason
n/a

## Notes
- Verified locally with `atlas-slice1-scale-pbr-nature.self-test` (incl. legacy heightfield migration & PostFX DPR/stats checks), `terra-cona-world-editor.self-test` (6/6), `terra-cona-s1-terrain-overhaul.self-test`, `npm run checks`, `npm run check:stack-migration-prep`, `npm run test-gate` (`uncleared=0`), and all 8/8 GitHub CI `Browser E2E` shards + `Test Gate` on `29c01c3c5`.
- No Meshy credits consumed; all new CC0 assets cleared in `docs/licensing/asset-inventory.json`.
