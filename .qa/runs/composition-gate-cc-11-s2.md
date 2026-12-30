# Composition Gate — cc-11-s2

- HEAD_SHA: cac7a7234e7ea8ef80402839b1bd93b905833af3
- BASE_SHA: b121417bbaeb3fcee2fafb5b2b2f129bc08d327c
- Date: 2026-12-30
- Verdict: CLEAR
- Acceptance tier: real-product-e2e
- Deferred integration: 20 modular clothing + 6 starter weapon/item Inventory v2 registrations, rigid socket bridge (`hand_r`, `hand_l`, `forearm_l`, `neck`, `hip_l`), and retired CC-10 whole-body outfit GLB / `transfer_meshy_hero.py` cleanup deferred to Slice 3 (Issue #1518).

## Event
Provisioned and user-edited Terra Cona canonical heroes **Brenna Steelsong** (`137 cm`, Dwarf) and **Selino Drae** (`198 cm`, Orc) equip modular single-piece Meshy-7.5 garments (`top`, `outerwear`, `bottom`, `boots`) and standalone hair GLBs (`brenna-hair`, `selino-hair`) with delighted `1024×1024` face-albedo WebPs, cross-wear compatibility across all 4 heroes (`mira-petrol-coat` on Dwarf Brenna, `oren-boots` on Orc Selino), zero Blender dummy `neutral_bone` exports across all 231 modular GLBs, and pure-domain `ModularWardrobeLabelKey` DE/EN i18n with accessible `<section>`/`<fieldset>`/`<legend>` selectors — while preserving frozen CC-10B non-destructive backfill and never overwriting user edits.

## Hop chain
`scripts/blender/{fit_modular_garment,render_modular_qa}.py` → `public/assets/avatars/{wearables/modular/**,traits/hair/{brenna-hair,selino-hair}/*,species/hero-faces/{brenna-steelsong,selino-drae}-*,thumbs/{hair/{brenna-hair,selino-hair},portraits/{brenna-steelsong,selino-drae}}.webp,traits/manifest.json}` | `server/src/application/terra-cona-provision/provision_auenwelt_test_saga/reference-character-avatars.ts` (modular `wardrobe`, frozen CC-10B SHA-256 backfill) → `src/domains/character/avatar/{modular-wardrobe-contract,content-pack-v1}.ts` (`ModularWardrobeLabelKey` union) → `src/infrastructure/character/avatar/trait-asset-allowlist.ts` (`brenna-hair`, `selino-hair`, `brenna-chestplate`) → `src/app/character/avatar/AvatarModularWardrobeSection.tsx` (`section`/`fieldset`/`legend`, `t(piece.labelKey)`) → `src/lib/i18n/locales/{de,en}/editors.ts` → `e2e/cc-11-s2-modular-brenna-selino.spec.ts` + `e2e/{cc-09a,cc-09b,cc-10b}*.spec.ts` (real host, Brenna `137 cm`, Selino `198 cm`, Cross-Wear, Oren `casual`/`armor`, LiveAct, Desktop + Mobile).

## Simulations
| Case | Intended | Composed | Result |
|------|----------|----------|--------|
| N-actors / cross-wear fit & tattoo visibility | Brenna (`137 cm` Dwarf) wears `brenna-doublet` + `brenna-chestplate` + `brenna-trousers` + `brenna-boots` + `brenna-hair` with arm/neck rune tattoos unmasked; Selino (`198 cm` Orc) wears `selino-tunic` + open `selino-coat` (mannequin center strip removed, sleeves wrapping wrists) + `selino-trousers` + `selino-boots` + `selino-hair`; Cross-Wear `mira-petrol-coat` fits Brenna and `oren-boots` fits Selino; unmodified CC-10B profiles upgrade without touching user edits. | All 30 Slice 2 GLBs export `<= 2.5 MiB`, `buffers=2`, `weights=0`, `NEUTRAL_BONE_TOTAL=0`; decoded `bodyHideMask` bitsets verify Brenna's forearms remain visible; Blender 8-angle & Cross-Wear renders and live WebGL E2E screenshots visually verified via `read_file`; `cc-11-s2` (`7/7`) & `auenwelt-provision` PASS. | pass |
| Invalid/missing / zero-weight `neutral_bone`, allowlist & i18n parity | Unweighted garment vertices must never produce Blender's dummy `neutral_bone` (which `AvatarModularTraitsRuntime.rebindCloneToHostSkeleton()` silently drops); malformed variant/unknown trait IDs fail closed; all 16 `ModularWardrobeLabelKey` values stay strictly checked in DE/EN bundles without unused keys or `TS2345`. | `fit_modular_garment.py` adds `"LowerArm"/"Hand"` to `top` allowlist + nearest-allowed-bone fallback + fail-closed `export_part_glb()` `neutral_bone` rejection; `cc-11-s2` tests negative allowlists, real bundled DE/EN keys & `Array.isArray` guard; `i18n-02` scans `modular-wardrobe-contract.ts` (`4,516` keys, `0` missing, `0` unused); `npm run test-gate` PASS. | pass |
| Two consumers / crash (Brenna/Selino/Oren E2E, `armor` vs `casual` vs `base_underwear`, LiveAct) | Switching between `armor`, `casual`, `base_underwear`, Cross-Wear pieces, LiveAct expressions, and Desktop ↔ Mobile renders all 5 modular slots cleanly with zero crashes, zero console errors, zero `neutral_bone` warnings, and zero missing garment meshes. | `e2e/cc-11-s2-modular-brenna-selino.spec.ts` (`1 passed, 1.4m` post-fix) and legacy E2E suite `cc-09a` (`2.1m`), `cc-09b` (`3.8m`), `cc-10b` (`4.1m`) all PASS (`3/3, 10.0m`, zero flakes). | pass |

## Flags
| Tag | Severity | Hops | Why local review missed it | Fix |
|-----|----------|------|----------------------------|-----|
| `blender-neutral-bone-drop` | high | `fit_modular_garment.py` → `brenna-chestplate`/`selino-tunic`/`selino-coat` → `AvatarModularTraitsRuntime` | Zero-weight vertices triggered Blender's dummy `neutral_bone`, silently dropped by host skeleton rebind | done: added `"LowerArm"/"Hand"` to `top` allowed bones + nearest-allowed-bone fallback + fail-closed `neutral_bone` assertion (`NEUTRAL_BONE_TOTAL=0` globally) |
| `ts2345-widened-labelkey` | high | `modular-wardrobe-contract.ts` → `AvatarModularWardrobeSection.tsx` | Reviewer 2 flagged `labelKey: string` failing strict `t()` literal key typing | done: introduced `ModularWardrobeLabelKey` union type |
| `stale-glb-counts-self-tests` | high | `scripts/cc-{05c,06,07,08a,09a}*.mjs` | Slice 2 added 30 GLBs (6 hair, 24 wearables: `201 → 231`, `51 → 57` hair, `16 → 22` Meshy hair) | done: updated all 5 self-tests + verified full `npm run test-gate` exit `0` |
| `i18n-02-domain-labelkey-scan` | medium | `scripts/i18n-02-parity-drift-check.self-test.mjs` | Script only scanned `src/app/`, not `src/domains/character/avatar/modular-wardrobe-contract.ts` | done: added contract path to `domainLabelKeySources` (`0` unused keys, no duplicate literals) |
| `brenna-doublet-wings-and-tuck` | medium | `fit_modular_garment.py` → `brenna-doublet/*`, `brenna-chestplate/*` | Missing shoulder `z_floor` gate & coarse `sd_tuck_outerwear` caused waist wings and chest poke-through | done: shoulder-based `z_floor` gate + BVH radial tuck + `fit_pad=0.082`, `clearance=0.028` |
| `selino-coat-cuffs-and-chest-bridge` | medium | `fit_modular_garment.py` → `selino-coat/*` | Hard elbow kink tore cuffs; Meshy mannequin center bridge covered open ivory tunic | done: removed kink, added `sleeve_align_to_hand: True`, added `strip_mannequin_center_panel()` + `strippedCenterFaces` metadata |
| `wardrobe-a11y-grouping` | medium | `AvatarModularWardrobeSection.tsx` | Reviewer 2 flagged `<div>` instead of semantic group elements | done: upgraded to `<section aria-labelledby>` + `<fieldset><legend>` per slot |
| `mig-002-edge-contract-hash` | medium | `.qa/intake/edge-infra-contracts/*`, `mig-002.json` | `trait-asset-allowlist.ts` change shifted `infra-character` & `inventory.json` SHA-256 | done: regenerated source/edge/issue contracts, re-pinned `mig-002.json` (`42/42` PASS) |
| `stale-licensing-inventory` | medium | `docs/licensing/asset-classification-rules.json`, `asset-inventory.json` | New Slice 2 GLBs & thumbs needed explicit slug classification | done: added anchored Slice 2 slug rules, staged media, regenerated `1001` files (`cleared=582`, `uncleared=0`) |

## Skip reason
n/a

## Notes
- Verified: `npm run test-gate` PASS (exit `0`; `1001` tracked media files, `cleared=582`, `uncleared=0`, `i18n-02` PASS `4,516` keys, `stack-migration-prep` PASS `42/42`, `cc-03..cc-11-s2` PASS).
- Live E2E: `cc-11-s2` (`1 passed, 1.4m` post-fix) + `cc-09a` (`2.1m`), `cc-09b` (`3.8m`), `cc-10b` (`4.1m`) = `3 passed (10.0m)`.
- Master VRMs untouched (`55` bones, `217` shape keys, `52` ARKit).
- Open carried-forward Low/Medium/Info findings from both parallel read-only adversarial reviews are transparently listed in the PR #2 All-Severities Review Table.
