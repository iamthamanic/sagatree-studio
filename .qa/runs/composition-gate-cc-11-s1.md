# Composition Gate — cc-11-s1

- HEAD_SHA: ce9ce30911f11c873c91dadf6457ca482dfd0d7d
- BASE_SHA: b80c131dc402749684b44d92e670551c721f88f8
- Date: 2026-12-30
- Verdict: CLEAR
- Acceptance tier: real-product-e2e
- Deferred integration: Brenna & Selino modular garments + cross-wear proof deferred to Slice 2; 26 Inventory v2 starter items + 6 weapon/item socket bridge + CC-10 whole-body cleanup deferred to Slice 3 (Issue #1518).

## Event
Provisioned and user-edited Terra Cona canonical heroes **Mira Kelisan** (`168 cm`, Elf) and **Oren Vandark** (`180 cm`, Human) equip modular single-piece Meshy-7.5 garments (`top`, `outerwear`, `gloves`, `bottom`, `boots`) and standalone hair GLBs (`mira-hair`, `oren-hair`) with delighted `1024×1024` face-albedo WebPs, additive bitwise-OR `bodyHideMask` bitsets, conditional tuck-in morphs (`sd_tuck_boots`, `sd_tuck_gloves`, `sd_tuck_outerwear`), and DE/EN `AvatarModularWardrobeSection` UI — while preserving unmodified Slice-2/3/4/5 non-destructive backfill and never overwriting user edits.

## Hop chain
`scripts/blender/{fit_modular_garment,bake_hero_face,render_modular_qa}.py` (`transfer_meshy_hero.py` retired stub) → `scripts/blender/compact-cc03-glbs.mjs` → `public/assets/avatars/{wearables/modular/**,traits/hair/{mira-hair,oren-hair}/*,species/hero-faces/{mira-kelisan,oren-vandark}-*,thumbs/{hair/{mira-hair,oren-hair},portraits/{mira-kelisan,oren-vandark}}.webp}` | `server/src/application/terra-cona-provision/provision_auenwelt_test_saga/reference-character-avatars.ts` (modular `wardrobe`, frozen Slice-5 CC-10A SHA-256 backfill) → `src/domains/character/avatar/{modular-wardrobe-contract,creator-style-contract,content-pack-v1,index}.ts` → `src/infrastructure/solavis-engine/body-hide-mask.ts` (additive `masks[]`, validation, mixed mask/coarse fallback) → `src/infrastructure/character/avatar/{avatar-modular-wardrobe-helpers,avatar-modular-traits-runtime,avatar-creator-shader-hair,character-studio-runtime,trait-asset-allowlist}.ts` → `src/app/character/{avatar/{AvatarModularWardrobeSection,AvatarTraitPanels},edit/CharacterEditor}.tsx` → `src/lib/i18n/locales/{de,en}/editors.ts` → `e2e/cc-11-s1-modular-mira-oren.spec.ts` (real host, Desktop + Mobile + modular swap + `base_underwear` toggle + LiveAct).

## Simulations
| Case | Intended | Composed | Result |
|------|----------|----------|--------|
| N-actors / additive multi-slot `bodyHideMask` & user-edit preservation | Wearing multiple modular slots simultaneously (`top` + `outerwear` + `gloves` + `bottom` + `boots`) unions hidden Skin vertex bitsets without overwriting earlier slots; clearing all modular slots clears legacy `clothing`; re-provisioning upgrades unmodified Slice-2/3/4/5 Mira & Oren without touching user edits. | `body-hide-mask.ts` bitwise-ORs validated `masks[]` with length-prefixed `cacheKey`; `CharacterEditor.tsx` normalizes `wardrobe` and clears `clothing` to `'none'` when all modular slots clear; `reference-character-avatars.ts` freezes Slice-5 SHA-256 digests (`61609ede...` / `71dfc384...`). Verified in `cc-11-s1` (`7/7`), `cc-10a` (`7/7`), `cc-09b` (`5/5`). | pass |
| Invalid/missing / malformed mask & `Nails` / `inv-armor` precedence | Unbound/malformed bitsets fall back safely to coarse regions without hiding `Nails` unexpectedly or overflowing base64 decode; `inv-armor` keeps precedence in `'armor'` viewport mode; `hasOwnProperty` guards prevent prototype key lookup. | `body-hide-mask.ts` validates exact base64 length and pre-replace cap before `coverUnderwear`/`nextKey`, and mixes valid-mask + coarse-region triangle hiding; `avatar-modular-wardrobe-helpers.ts` enforces `isArmor` & `hasOwnProperty`. Verified in `cc-11-s1` (`7/7`) & `cc-10b` (`5/5`). | pass |
| Two consumers / crash (Desktop, Mobile, LiveAct, `base_underwear`) | Switching `armor` ↔ `base_underwear`, swapping modular slots live, toggling LiveAct expressions, and resizing Desktop ↔ Mobile render zero holes, zero neck/elbow clipping, clean trouser-in-boot tuck, and crisp hair colors (`MESHY_HAIR_MATERIAL_RE`). | Passed `e2e/cc-11-s1-modular-mira-oren.spec.ts` (`1 passed, 1.2m` post-review-fixes) and `cc-09b` + `cc-10a` (`2/2, 2.4m`); Blender 8-angle QA (`mira_v4`, `oren_v4`) and Playwright captures inspected via `read_file`. | pass |

## Flags
| Tag | Severity | Hops | Why local review missed it | Fix |
|-----|----------|------|----------------------------|-----|
| `double-walled-shell-crush` | high | `fit_modular_garment.py` → `mira-petrol-coat/*` | `push_outside_body()` pushed inner lining through outer shell causing gold-through-teal blotches | done: double-walled shell thickness preservation + ray-cast `compute_slot_body_hide_mask()` with V-neck `+Z` double-hit check |
| `descending-smoothstep-zero` | high | `fit_modular_garment.py` → `sd_tuck_boots` / `sd_tuck_gloves` | `smoothstep()` returned `0.0` when `edge1 < edge0` | done: symmetric handling for descending bounds & equality |
| `baked-hair-color-stripped` | high | `avatar-creator-shader-hair.ts` → `mira-hair`/`oren-hair` | Regex only matched `hair_meshy_*`, not `mat_*-hair` | done: `MESHY_HAIR_MATERIAL_RE` matches both conventions |
| `wrong-section-id-wardrobe` | medium | `AvatarTraitPanels.tsx` → `AvatarModularWardrobeSection` | Checked `section.id === 'wardrobe'` instead of `'clothing'` | done: updated lines 198, 204, 236 to `'clothing'` |
| `body-hide-mask-validation` | medium | `solavis-engine/body-hide-mask.ts` | Pre-validation state mutation and unprefixed cache key | done: strict raw/decoded base64 bounds, length-prefixed `cacheKey`, clean `delete userData.solavisOriginalIndex` in `reset()` |
| `test-gate-execfilesync-arity` | medium | `scripts/test-gate.mjs` | Broken 4-arg `execFileSync` call | done: split into 2 separate `execFileSync` calls |
| `stack-migration-stale-sha256` | medium | `.qa/intake/edge-infra-contracts/*`, `mig-002.json` | New modular helpers shifted `infra-character` hash | done: refreshed contracts & `mig-002.json` (`contracts=90`, `execution-blocked=0`) |
| `codex-p2-hair-prefix-anchor` | medium | `avatar-creator-shader-hair.ts` | End anchor `$` applied to `hair_meshy_` alternative, breaking `Hair_Meshy_dwarf-braids` / `topknot` / `buzz-undercut` | done: `/^(?:hair_meshy_.*\|mat_[a-z0-9-]+-hair)$/i` + unit tests in `cc-11-s1` |
| `codex-p2-legacy-outfit-clear-wardrobe` | medium | `CharacterEditor.tsx` → `avatar-modular-traits-runtime.ts` | Choosing a full-body outfit didn't clear `creatorStyle.wardrobe` | done: `onBaseTraitChange` clears `wardrobe` when `group === 'clothing'` |
| `codex-p2-underwear-zone-mask` | medium | `solavis-engine/body-hide-mask.ts`, `avatar-modular-wardrobe-helpers.ts`, `avatar-modular-traits-runtime.ts` | Whole-mesh `coverUnderwear` hid bra when only trousers equipped (and vice versa) | done: triangle-zone `Underwear_Base` masking (`upper` vs `lower` split at `0.61 * h`) + per-slot `underwearZones` + unit tests |
| `stale-licensing-inventory-969` | high | `docs/licensing/asset-inventory.json` | `--write` originally ran before `git add` staged the 32 new GLB/WebP files | done: regenerated `969` tracked files (`cleared=550`, `uncleared=0`) |

## Skip reason
n/a

## Notes
- Verified: `npm run test-gate` code/self-tests PASS (`cc-11-s1` 7/7, `cc-10a` 7/7, `cc-10b` 5/5) + `asset-license-inventory-check.mjs` PASS (`969` files, `cleared=550`, `uncleared=0`) + `stack-migration-prep-check.mjs` PASS (`contracts=90`, `execution-blocked=0`).
- Post-fix E2E: `cc-11-s1` (`1.3m`), `cc-09a` (`1.1m`), `cc-07b` (`52.3s`, real `data-outfit-mode="base_underwear"` selector), `cc-09b` (`1.2m`), `cc-10a` (`1.0m`) — all PASS locally.
- Master VRMs untouched (`55` bones, `217` shape keys, `52` ARKit, `13,872` Skin verts).
- Open Low/Info items documented transparently in PR #1 All-Severities Review Table (tracked for Slice 2/3).
