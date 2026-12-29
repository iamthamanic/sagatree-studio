# Composition Gate — cc-10a

- HEAD_SHA: abf60d216dda1116d8d51f128025e450a2c206dd
- BASE_SHA: 2adef54b4b22de2536d346729b9585abfd7cc1c1
- Date: 2026-12-29
- Verdict: CLEAR
- Acceptance tier: real-product-e2e
- Deferred integration: CC-10B (Slice 2) integrates Brenna Steelsong and Selino Drae via the same transfer pipeline.

## Event
A user opens a seeded Terra Cona canonical hero (`Mira Kelisan` or `Oren Vandark`) in the Character Editor or creates/selects an archetype skill; the host provisioner upgrades unmodified Slice-4 profiles non-destructively with `heroFacePresetId`, and the frontend loads the Meshy-7.5 transferred outfit/hair GLBs, exact per-vertex `bodyHideMask`, and additive hero-face Shrinkwrap delta via the public Solavis API.

## Hop chain
`scripts/blender/transfer_meshy_hero.py` + `scripts/blender/compact-cc03-glbs.mjs` → `public/assets/avatars/{wearables/outfits,traits/hair,species/hero-faces,thumbs/portraits}` (`manifest.json` + `PROVENANCE.md` + `docs/licensing/asset-inventory.json`) → `server/src/application/terra-cona-provision/provision_auenwelt_test_saga/reference-character-avatars.ts` (adds `heroFacePresetId`, frozen Slice-4 SHA-256 backfill) → `src/domains/character/avatar/{creator-style-catalog,creator-style-contract}.ts` (`isHeroFacePresetId`, shipped allowlist `['mira-kelisan', 'oren-vandark']`) → `src/infrastructure/character/avatar/{avatar-modular-traits-runtime,avatar-creator-shader-hero-face,avatar-creator-shader-hair,avatar-creator-shader-runtime}.ts` → `src/infrastructure/solavis-engine/{body-hide-mask,hero-face-transfer}.ts` (`SolavisBodyHideMaskController`, `SolavisHeroFaceController`). No new network/DB tables, queues, or workers.

## Simulations
| Case | Intended | Composed | Result |
|------|----------|----------|--------|
| N-actors | Provisioning backfill is owner-scoped and never overwrites user-customized hero avatars across multiple users/sagas. | `isUnmodifiedLegacyReferenceAvatar` compares canonical JSON SHA-256 against exact frozen Slice-2/3/4 signatures; any user edit (`colors`, `traits`, `morph`, etc.) fails the digest check and is preserved verbatim. | pass |
| Invalid/missing | Untrusted `heroFacePresetId`, malformed `bodyHideMask` base64/vertexCount, missing/external delta URL, or oversized JSON must fail closed without crashing WebGL or leaking fetches. | `creator-style-contract.ts` strips unknown `heroFacePresetId`; `avatar-creator-shader-hero-face.ts` validates `isHeroFacePresetId` at runtime; `SolavisHeroFaceController` enforces relative `/assets/avatars/species/hero-faces/...` regex, `credentials: 'same-origin'`, `AbortController`, `<= 512 KiB`, unique indices, magnitude cap, and `failedUrls`; `SolavisBodyHideMaskController` enforces plain-object, strict base64, vertexCount bounds, and falls back to `r:${maskBits}` without aliasing. | pass |
| Two consumers / crash | Switching `base_underwear` ↔ `armor` or unmounting mid-load must leave pristine normals, original index buffer, visible nails/underwear, and zero GPU buffer leaks. | `SolavisHeroFaceController` saves/restores `baseNormals` and recomputes normals over `userData.solavisOriginalIndex`; `SolavisBodyHideMaskController` reuses a single `workingIndex` `BufferAttribute` with `setDrawRange` and separates `reset()` from `dispose()`; `avatar-modular-traits-runtime.ts` aborts in-flight template fetches on `dispose()`. | pass |

## Flags
| Tag | Severity | Hops | Why local review missed it | Fix |
|-----|----------|------|----------------------------|-----|
| normals: recompute on masked index | High | `SolavisBodyHideMaskController` → `SolavisHeroFaceController` | Recomputing normals while `Body_Base.geometry.index` was masked zeroed hidden vertex normals on `base_underwear` restore. | done: save/restore `baseNormals`, recompute against `userData.solavisOriginalIndex`. |
| allowlist: runtime `presetId` guard | High | `creator-style-catalog` → `avatar-creator-shader-hero-face` → `SolavisHeroFaceController` | Narrowed `HERO_FACE_PRESET_IDS` to shipped Slice-1 slugs and added runtime `isHeroFacePresetId` + strict URL regex. | done. |
| licensing: over-matching Meshy regex | Medium | `asset-classification-rules.json` → `asset-inventory.json` | 12 untouched CC0-1.0 GLBs (`brenna-cuirass`, `selino-diplomat`, `dwarf-braids`, `topknot`) matched the Meshy rule, and portraits/delta JSONs lacked explicit rules. | done: restricted regex, added portrait rule and `hero-faces` `.json` scoped root (`993` files, `uncleared=0`). |
| dom-nesting: `ArchetypeSkillChoice` | High | `ArchetypeSkillChoice.tsx` → `ArchetypeConnector` + E2E | Wrapping `<RuleHelp>` out of `<button>` broke `:scope > button` connector selector and `hasText` button locators. | done: `[data-archetype-skill-card]` selector, `aria-describedby`, `onFocusCapture`/`onBlurCapture`, updated E2E locators. |

## Skip reason
n/a

## Notes
- Verified full `npm run test-gate` (`PASS`, including `lint`, `typecheck`, `vite build`, `architecture-boundary-check`, `loc-ratchet`, `cc-03..cc-10a`, `stack-migration-prep-check` with `pglast`, `asset-license-inventory-check` `993` files `uncleared=0`, secrets scan, dependency audit).
- Verified 7/7 Playwright E2E tests (`cc-09a`, `cc-09b`, `cc-10a`, `character-editor`, `validate-character-editor-rules-ux`).
- Slice 2 (`cc-10b`) will integrate `Brenna Steelsong` and `Selino Drae`.
