# Composition Gate — terra-cona-slice-a-calibration

- HEAD_SHA: 1280cc59ea2a6fd9a86b3950fdcae00ee4690e00
- BASE_SHA: 94deb284ced935ba4228f22949d2c666c6de0a32
- HOP_DIGEST: a9e260c43c205fb92cd93ce6e574f776fd33ecfcbca6556a9940974921226ae2
- Date: 2026-12-28
- Verdict: CLEAR
- Acceptance tier: REAL_HOST_AND_PLAYWRIGHT_E2E
- Deferred integration: None — FE & Host `party-map-projection.ts` parity, v1/v2→v3 building-edit migration, and v1/v2→v3 heightfield migration are all live and tested in this PR.

## Event
A GM or player opens, sculpts, or edits buildings in a Terra Cona 3D world calibrated at the true `1.281:1` Original-Map projection (`1550 × 1210 wu`, `z ∈ [170..1380]`) — including persisted worlds saved under legacy unversioned v1 (`[0..1000]`) or v2 (`1.55×` square `[0..1550]`) coordinates — while FE and Host party projections redact GM secrets identically.

## Hop chain
`src/domains/world/terra-cona/` (renamed from `auenwelt/`, `256×256` `terra-cona-v8-relief-6`, multi-lobe lakes + 6 widening rivers + 23 calibrated capitals + Fusai on Marosan) + `terra-cona-building-edits.ts` (`coordScaleVersion: 3`, lossless v1/v2→v3 coordinate projection) + `terra-cona-heightfield-migration.ts` (`projectionVersion: 3`, `WeakMap`-cached v1/v2→v3 delta & biome heightfield resampling with outer-island expansion) → `src/domains/world/atlas/party-map-projection.ts` & `server/src/modules/world/internal/party-map-projection.ts` (byte-identical allowlist accepting `coordScaleVersion` `2 | 3`, rejecting invalid values, stripping `gmNote`/`interior*`/extras) → `atlasThreeInteractiveTools.ts` / `atlasThreePointerDown.ts` (migrating legacy heightfields against `emptyTerraConaDeltaHeightfield()`) → `atlas-three-*` (calibrated `terraConaMapX/Z` coordinates across shader, mist, night lights, nahzoom FX, landmark FX, nature kit, volcano).

## Simulations
| Case | Intended | Composed | Result |
|------|----------|----------|--------|
| N-actors | Multiple independent worlds mix unversioned v1, square v2, and calibrated v3 `terraConaEdits` and heightfields with zero cross-world bleed and identical FE/Host player redaction. | Both migrations are pure deterministic functions (`WeakMap` keyed by heightfield object identity); FE & Host `party-map-projection.ts` are byte-identical (`diff -u` empty, `1025` LOC). | pass |
| Invalid/missing | Invalid `coordScaleVersion` (e.g. `99`), invalid `projectionVersion` (non-integer or `< 1`), `gmNote`, or unknown keys must fail leak checks / be stripped; out-of-range coords clamp to `[0, 1550]`. | FE & Host `partyPayloadLeaksSecrets` reject any `coordScaleVersion` other than `2 | 3` and strip `gmNote`/extras identically; `parseAtlasHeightfield` rejects malformed `projectionVersion` (`terra-cona-world-editor.self-test` 6/6). | pass |
| Two consumers / crash | Repeated parses/reads of migrated v3 building edits and migrated heightfields must be idempotent and never double-shift Z (`170 + ...`). | `parseTerraConaBuildingEdits` stamps `coordScaleVersion: 3` (identity transform on re-read); `migrateLegacyTerraConaHeightfield` stamps `projectionVersion: 3` so `isLegacyTerraConaHeightfield` returns `false` and returns the exact same reference (`===`). | pass |

## Flags
| Tag | Severity | Hops | Why local review missed it | Fix |
|-----|----------|------|----------------------------|-----|
| migration: persisted v1/v2 edits & heightfields | P2 (Codex `5072862059`) | `terra-cona-building-edits.ts` + `terra-cona-heightfield-migration.ts` → FE/Host `party-map-projection.ts` → `atlasThreeInteractiveTools.ts` | Initial calibration commit shifted Terra Cona Z coordinates (`z' = 170 + normY * 1.21`) without migrating existing v2 building edits (e.g. Misani `(870, 167.1)` submerged at `-9.8`) or v2 `-1450..3000` delta heightfields. | done (`5985b5acd`..`94c21641e`): bumped `TERRA_CONA_EDITS_COORD_SCALE_VERSION` to `3`, added `projectionVersion: 3` to `AtlasHeightfield` & `emptyTerraConaDeltaHeightfield()`, migrated v1 & v2 building edits and heightfields idempotently, updated FE/Host `party-map-projection.ts` (`2 | 3` parity), and added unit/self-test coverage. |
| e2e: stale v2 capital coordinates | CI failure (shards 6/7) | `e2e/terra-cona-metropolises.spec.ts`, `e2e/terra-cona-terrain-sculpt.spec.ts` | Specs hardcoded legacy v2 Z coordinates (e.g. Dornell `z: 236.1`), which are now open ocean north of calibrated Dornell `z: 354.28`. | done (`8608092c3`): updated camera targets for Dornell, Uson, Shima Bay, and Biton Axa to calibrated v3 coordinates. |

## Skip reason
n/a

## Notes
- Verified locally: `diff -u` FE/Host `party-map-projection.ts` empty, `terra-cona-world-editor.self-test` (6/6), `atlas-slice1-scale-pbr-nature.self-test`, `terra-cona-map-calibration.self-test`, `terra-cona-s1-terrain-overhaul.self-test`, `atlas-terrain-biome-sculpt.self-test`, `stack-migration-prep-check` (42/42 + 6/6), `npm run checks` (84 TS files), `npm run test-gate` (892 assets, `uncleared=0`, `critical=0, high=0`).
- GitHub CI on `94c21641e`: `Test Gate` (`5m40s`), `Detect Changes`, `Stack migration baseline`, `Stack migration isolated`, and `Browser E2E` shards 1–5 all PASS.
