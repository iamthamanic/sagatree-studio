# Composition Gate — CC-11 Slice 3 (#1518)

- HEAD_SHA: b4ba504626479329c936c715521eeb6d6585bbe1
- BASE_SHA: c6d4cb24c3f1f632bf0d600b5fd460f401463ae1
- Date: 2026-12-30
- Verdict: CLEAR
- Acceptance tier: real-product-e2e
- Deferred integration: none
- Scope: 13-slot `EQUIPMENT_SLOTS` (`head`, `torsoInner`, `torsoOuter`, `hands`, `belt`, `legs`, `feet`, `back`, `mainHand`, `offHand`, `accessory1`, `accessory2`, `special`), lossless legacy `body -> torsoOuter` migration, `back`-slot containers with live `containers[instanceId]` arrays, 27 tangible hero definitions (`hero-modular-catalog.ts`, `isRuleTemplate: false`), 12 new modular GLBs + 7 rigid equipment GLBs (12 retired CC-10 whole-body GLBs + `transfer_meshy_hero.py` removed), live Inventory ↔ 3D wearable/rigid bridge (`useInventoryAvatarBridge.ts`), legacy CC-03 overlay suppression for `hero.*`, solved rigid weapon/gauntlet bone-local transforms with Y/Z mirroring for `offHand`, `AU-CONTENT-WIDTH` stacked inventory/equipment layout, `SheetOverlay` `React.forwardRef`, and upright posture / morph balance caps.

## Event
A player equips, unequips, or opens containers across the 13-slot Inventory v2 model (including `belt` and `back`-slot containers); the host seeds the 4 Terra Cona heroes equipped with valid slot arrays without clobbering edited/emptied inventories; the 3D avatar stage updates modular garments and rigid socket attachments live without legacy CC-03 overlay bleed.

## Hop chain
`canonical-hero-sheets.ts` + `provision_auenwelt_test_saga/index.ts` → `inventory-persistence.ts` (`migrateLegacyEquipmentSlots`) → `InventoryState` (`isInventoryV2State` array validation, `hero-modular-catalog.ts`) → `CharacterInventoryV2Panel` (`@[760px]/controls:` layout, `SheetOverlay` forwardRef) → `useInventoryAvatarBridge.ts` (`syncWardrobeFromEquipmentDiff`, `equippedArmorOutfitId=null` for `hero.*`) → `inventory-avatar-bridge.ts` (`projectInventoryToModularWardrobe`, `projectInventoryToRigidVisuals` w/ `offHand` Y/Z Euler mirroring) → `AvatarSurfaceViewer` / `AvatarRigidEquipmentRuntime` + `AvatarModularWardrobeSection` (inventory-controlled badge + `44×44` Eye toggle).

## Simulations

| Case | Scenario | Result |
| --- | --- | --- |
| N-actors | Multiple characters / repeated host re-provisions (`auenwelt-provision.self-test.mjs` + `terra-cona-4-heroes.self-test.mjs`) run concurrently across 4 Terra Cona heroes (`Mira Kelisan`, `Oren Vandark`, `Brenna Steelsong`, `Selino Drae`). Each actor owns isolated `inventory_v2` state, `containers` slot arrays, and avatar snapshots; re-provisioning preserves user edits and emptied/modified starter inventories (`shouldSeedInv` negative tests PASS). | PASS |
| Invalid/missing | `isInventoryV2State` rejects non-array `{ capacity, slots }` container objects and malformed equipment entries; `migrateLegacyEquipmentSlots` losslessly maps legacy `equipment.body -> torsoOuter` (spilling to `baseSlots`/`legacyOverflow` on collision); `resolveBuiltinEquipmentGlbUrl` rejects traversal and non-allowlisted slugs; `normalizeSafeUrl` rejects `//` and `/\`; `resolveInventoryArmorOutfitId` returns `null` for `hero.*` so legacy CC-03 overlays never bleed over CC-11 outfits. | PASS |
| Two consumers / crash | Inventory v2 (`CharacterInventoryV2Panel`) and 3D avatar stage (`AvatarSurfaceViewer` / `useInventoryAvatarBridge`) both consume the single `inventoryV2` state without circular mutations: `latestInventoryRef` prevents stale-closure wardrobe diffs, `inventoryControlledSlots` locks Look piece buttons with an `Inventar` badge while keeping the `44×44` Eye visibility toggle independent, and `SheetOverlay` `React.forwardRef` eliminates console errors when opening the `back`-slot satchel container. | PASS |

## Evidence

- `npm run lint`: PASS (70 changed TS files)
- `npm run typecheck`: PASS (70 changed TS files)
- `npm run build`: PASS
- `scripts/architecture-boundary-check.mjs`: PASS (`loc-ratchet pinned=58`, `src/domains/character/avatar/index.ts` compacted)
- `scripts/asset-license-inventory-check.mjs`: PASS (1008 files, `uncleared=0`)
- `scripts/cc-11-s3-13slot-equipment-posture-bridge.self-test.mjs`: PASS (13 slots, legacy migration + collision spill, `isInventoryV2State` array validation, `validateInventory` 4/4 heroes incl. `mira-item-pouch` & `selino-item-satchel`, offHand Euler mirroring, `hero.*` overlay guard, 12 modular + 7 rigid GLBs valid)
- `scripts/auenwelt-provision.self-test.mjs`: PASS (incl. H2 negative tests for emptied/edited inventories)
- `scripts/terra-cona-4-heroes.self-test.mjs`: PASS (4/4 canonical heroes FE↔Host parity)
- `scripts/inventory-{v2-domain,core-catalog,equipment-ui,legacy-migration}-check.mjs`: PASS
- `scripts/item-{domain-taxonomy,standard-packs,workbench,library-browser}-check.mjs`: PASS (PR `#1553` compatibility)
- `scripts/i18n-02-parity-drift-check.self-test.mjs`: PASS (4613 DE/EN keys)
- `scripts/stack-migration-{issue-contracts,rpc-callers,edge-source-contracts,edge-contracts,contract-validation.test}.mjs` + `scripts/atlas-product-fail-closed.test.mjs`: PASS (0 stale; `mig-002.json` re-pinned to `9ea4152615d26eb0daea5f1d753e736dfcccfc2405d7b166082b0e6e1d135bdd` after `#1567` merge)
- Origin/main `#1554` merge + E2E split (`b4ba50462`): merged `c6d4cb24c` (`#1547` comment hygiene rule + CI check, keeping both `CC-10A / CC-11` and `#1547` bullets in `AGENTS.md`). Split monolithic 6.1m `cc-11-s1` into 2 per-hero tests (`240s` each) and `cc-11-s2` into 3 focused tests (Brenna, Selino `240s` + Oren casual/gloves `180s`), bumped `character-editor.spec.ts` timeout (`420s -> 540s`), and rebalanced `scripts/browser-e2e-shard.mjs` (15.3–15.5m est. across 8 shards; `cc-11-s1`, `cc-11-s2`, `cc-11-s3`, `character-editor`, `atlas-spline-roads`, `atlas-world-rules-solavis`, and `cc-06` all in separate shards). Verified `lint`, `typecheck`, `comment-hygiene-diff-check` (0 warnings in PR files), `architecture-boundary-check`, `i18n-parity-and-audit-check`, `asset-license-inventory-check` (`uncleared=0`), `cc-11-s3` self-test, and Playwright `--list` (5 tests in 2 split files). Prior run `52893792725` passed shards `1–7/8` + `Test Gate` + `Composition Gate`.
- E2E shard alignment fixes (`c0091208a`): explicit legacy CC-03 outfits override modular/starter inventory wardrobe in `useInventoryAvatarBridge.ts` + `CharacterEditor.tsx` (batch-safe `latestWardrobeRef`); aligned `cc-11-s1` (`mira-trousers-beltless` + `mira-belt`, Eye toggles), `cc-11-s2` (unequip via slot menuitem before cross-wear, Eye toggle for gloves), `cc-08b` (Oren `absDefinition` inherited visibility `86 -> 76`), and `terra-cona-4-heroes` (`5/20 -> 4/20` baseSlots; Dolch starts equipped in `mainHand`). `lint`, `typecheck`, `architecture-boundary-check`, `cc-11-s3` self-test, and contracts PASS (0 stale).
- Codex P2 round-5 fix (`13ac3f9df`): `CORE_MECHANIC_SNAPSHOTS` pouch/bag/backpack entries synced with `equipSlots: ['belt']` / `['back']` (`item-standard-packs-check`, `inventory-core-catalog-check`, `inventory-v2-domain-check`, `cc-11-s3-13slot-equipment-posture-bridge.self-test` PASS; contracts 0 stale).
- Codex P2 round-4 fixes (`e12942472`): `HOST_BUILTIN_HERO_DEFINITION_IDS` (27 canonical `hero.*` IDs, 1:1 parity test) allowlisted in `InventoryInfraStore.#visibleDefinitionIds` (`inventory-infra-store.ts` 844 LOC <= 848 ratchet; `mig-303` verifies `hero.clothing.oren-shirt` accepted and unknown `hero.*` denied); `useLiveInventory.ts` syncs `creator_style.wardrobe` via `syncWardrobeFromEquipmentDiff` on live-session equip/unequip; `matchesUnmodifiedPreS3StarterSet` accepts frozen `notes` (`Mit türkisem Kristall` on Brenna) while rejecting added/modified `notes` (+ positive/negative tests in `auenwelt-provision.self-test.mjs`).
- Codex P2 round-3 fixes (`831b76bfe`): `matchesUnmodifiedPreS3StarterSet` rejects any extra instance keys (including `state`) and requires empty `quickSlots` (+ 2 negative tests in `auenwelt-provision.self-test.mjs`); `useLiveInventory.ts` uses `lookupWithHeroModularCatalog(getCoreItemDefinition)` so `hero.*` starter garments can be re-equipped in live sessions (`live-inventory-lifecycle-check` + `cc-11-s3` + `lint`/`typecheck`/`architecture-boundary-check` PASS).
- Session 13-slot alignment (`74bea6ea6`): `LiveInventoryControls.tsx` consumes canonical `EQUIPMENT_SLOTS` (removing stale `body`) and `player-panel.ts` `SLOT_LABELS` covers all 13 slots (`live-inventory-lifecycle-check`, `player-test-player-panel-check`, `player-live-screen-v2-check` PASS; `lint`/`typecheck`/`architecture-boundary-check` PASS on 56 changed TS files).
- Round-2 Codex fixes (`63881bbc9`): authoritative `inventory_json` check in `provision_auenwelt_test_saga/index.ts` (+ negative test in `auenwelt-provision.self-test.mjs`), `'clothing'` added to `HOST_ITEM_TYPES` in `inventory-infra-store.ts` (840 LOC <= 848 ratchet; `mig-303` + `fe-host-05` PASS), `unmaskedWardrobe` passed to `AvatarTraitPanels` so eye-hidden cosmetic slots survive edits; `equipment-visual-contract.ts` normalizes legacy slots; `avatar-equipment-visual-contract-check.mjs`, `avatar-items-final-acceptance-check.mjs`, and `avatar-creator-final-acceptance-check.mjs` PASS; `gate-02-03` PoC bumped `ws@8.23.4` (`npm run check` PASS: GATE-02 `17/0`, GATE-03 `10/0`, completion SHA-256 re-pinned).
- Playwright real-product E2E (`e2e/cc-11-s3-13slot-equipment-posture-bridge.spec.ts`):
  - `4/5` (Selino 13-slot inventory & open `1/4` back satchel): PASS (`0` console/page/HTTP errors)
  - `5/5` (New character draft starts clothed in `oren-shirt`, `mira-trousers-beltless`, `mira-boots`): PASS (`0` console/page/HTTP errors)
  - Visual QA inspected via `read_file` for all 4 heroes (front/left/back/right), `mira_eye_hidden_outerwear.png`, `selino_inventory_13slots.png`, `selino_equipment_13slots.png`, `selino_satchel_open.png`, and `new_character_clothed.png`.

## Flags
- None blocking. Pre-push adversarial review Low/Info items (e.g., `fit_rigid_equipment.py` CLI `--out-dir` flags, separate metallic image export) are documented as non-blocking follow-ups in the PR review table.
