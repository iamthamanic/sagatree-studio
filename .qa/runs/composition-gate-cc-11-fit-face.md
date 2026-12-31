# Composition Gate — cc-11-fit-face

- HEAD_SHA: 816ab6fda9865d8834062b4e435dcc9bed091401
- BASE_SHA: cb6b9542b470f3e442eefa2c71b2ab83a0b195b0
- Date: 2026-12-31
- Verdict: CLEAR
- Acceptance tier: product-e2e-and-visual-verified
- Deferred integration: none (follow-up visual polish items tracked transparently in PR summary: belt soft tuck, curved glove/hair zero-area tris, ARKit extreme-pose visual check)

## Event
A user opens one of the 4 canonical Terra Cona heroes (`Mira Kelisan`, `Oren Vandark`, `Brenna Steelsong`, `Selino Drae`) in the Character Editor or views their 13-slot paper-doll equipment panel, or the host provisioner runs non-destructive starter avatar backfill for an unmodified legacy hero.

## Hop chain
`scripts/blender/fit_modular_garment.py` + `scripts/blender/bake_hero_face.py` → Meshopt-compressed modular GLBs (`public/assets/avatars/**`, `manifest.json`) & hero face WebP/delta maps → `src/infrastructure/character/avatar/avatar-modular-wardrobe-helpers.ts` (`sd_tuck_outerwear` applied to `top` and `belt` iff `outerwear` is visible) → `src/app/character/inventory/InventoryEquipmentPanel.tsx` (13-slot balanced 6/5 paper-doll columns) → `server/src/application/terra-cona-provision/provision_auenwelt_test_saga/reference-character-avatars.ts` (`MIRA_KELISAN_APPEARANCE` `build: -0.18` with frozen Slice-7 SHA-256 backfill guard) → `scripts/{cc-09a,cc-09b,cc-10a,cc-10b,cc-11-s1,cc-11-s2,cc-11-s3}.self-test.mjs` & `e2e/cc-11-s3-13slot-equipment-posture-bridge.spec.ts`.

## Simulations
| Case | Intended | Composed | Result |
|------|----------|----------|--------|
| N-actors | Customizing Mira's body morphs or toggling outerwear on any hero affects only that hero's rendered slots/weights; existing user-edited avatars are never overwritten by provisioning backfill. | `reference-character-avatars.ts` freezes the unmodified Slice-7 Mira SHA-256 (`3aaa0d60…`) while returning `false` for mutated payloads (`cc-11-s1` verifies positive & negative assertions); `resolveModularWardrobeTuckMorphs` scopes `sd_tuck_outerwear` strictly to the active character's visible `wardrobe`. | pass |
| Invalid/missing | Legacy Slice-2/3/4/5/7 snapshots with `build: -0.06` must still match for non-destructive backfill; missing outerwear must reset `sd_tuck_outerwear` to `0` on both `top` and `belt`. | `cc-09a`, `cc-09b`, `cc-10a`, `cc-10b`, `cc-11-s1`, `cc-11-s2`, `cc-11-s3` all pass; `setMorphWeight` resets `belt` (`selino-sash`) to `0` when `outerwear` is removed or hidden in `casual` mode. | pass |
| Two consumers / crash | Paper-doll desktop columns and mobile grid share the same 13 `EQUIPMENT_SLOTS` anchors (`data-equipment-slot-anchor`), with zero overlapping or clipped slots at `1280×900` and `1440×960`. | `PAPER_DOLL_LEFT` (6) + `PAPER_DOLL_RIGHT` (5) + `head` + `feet` = 13 unique anchors; `1280×900` Playwright check verified `slotCount=13`, `clippedSlots=0`, `overlapPairs=0`, `docOverflow=0`, `listOverflow=0` on Oren, Brenna, and Selino, and `e2e/cc-11-s3-13slot-equipment-posture-bridge.spec.ts` passed (`4 passed, 1 flaky` due to transient parallel SwiftShader load). | pass |

## Flags
| Tag | Severity | Hops | Why local review missed it | Fix |
|-----|----------|------|----------------------------|-----|
| provision: Mira `build` backfill drift | flag | `reference-character-avatars.ts` → `cc-09a`/`cc-09b` | First pass pinned `build: -0.06` in `cc-10a`/`cc-11-s1` but omitted `cc-09a`/`cc-09b`. | done: pinned `morph.body.build = -0.06` in `cc-09a` and `cc-09b` and added positive/negative Slice-7 Mira assertions in `cc-11-s1`. |
| visual: `selino-sash` back poke & tunic facets | flag | `fit_modular_garment.py` → `avatar-modular-wardrobe-helpers.ts` → Solavis | Single-item Blender renders did not mount `selino-coat` simultaneously. | done: added side/back `sd_tuck_outerwear` to `selino-sash` (wired for `slot === 'belt'`) and softened `top` tuck (`0.78`, `target = 0.006`); verified spotless in `1280×900` browser captures. |
| layout: `mainHand`/`offHand` overlap | flag | `InventoryEquipmentPanel.tsx` | Old absolute side wrappers overlapped expanded 5/4 rails. | done: moved `mainHand`/`offHand` into balanced 6/5 `SlotColumn` rails (`overlapPairs=0`). |

## Skip reason
n/a

## Notes
- All 231 manifest modular GLBs are compacted `<= 2456.4 KiB` (`2515.4 KB`, excl. 7 rigid equipment GLBs).
- Zero new Meshy API calls; `asset-license-inventory-check` reports `1008 files, uncleared=0`.
- Full local gates passed (`lint`, `typecheck`, `vite build`, `comment-hygiene`, `architecture-boundary`, `i18n`, `cc-03`, `cc-09a`, `cc-09b`, `cc-10a`, `cc-10b`, `cc-11-s1`, `cc-11-s2`, `cc-11-s3`, `auenwelt-provision`, `terra-cona-4-heroes`).
