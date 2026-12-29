# Composition Gate — cc-10b

- HEAD_SHA: a03314b5eea9bcf83732ca7ff94d62f6b268b042
- BASE_SHA: b7512cee9e1a082d25f30715d97c0f86546e7d27
- Date: 2026-12-29
- Verdict: CLEAR
- Acceptance tier: real-product-e2e
- Deferred integration: None — all 4 canonical Terra Cona heroes integrated.

## Event
Provisioned and user-customized Terra Cona canonical heroes **Brenna Steelsong** (`137 cm`, Dwarf) and **Selino Drae** (`198 cm`, Orc) load in Character Studio & LiveAct with Meshy-7.5 transferred outfits/hair, additive Shrinkwrap hero face deltas, bone-anchored `bodyHideMask` bitsets, and `512×512` WebP portraits — while preserving unmodified Slice-2/3/4 non-destructive backfill and never overwriting user edits.

## Hop chain
`scripts/blender/transfer_meshy_hero.py` → `scripts/blender/compact-cc03-glbs.mjs` → `public/assets/avatars/{wearables/outfits/{brenna-cuirass,selino-diplomat}/*,traits/hair/{dwarf-braids,topknot}/*,species/hero-faces/{brenna-steelsong,selino-drae}-*,thumbs/portraits/{brenna-steelsong,selino-drae}.webp}` | `server/src/application/terra-cona-provision/provision_auenwelt_test_saga/reference-character-avatars.ts` (`heroFacePresetId`, frozen Slice-4 SHA-256 backfill) → `src/domains/character/avatar/creator-style-catalog.ts` (`HERO_FACE_PRESET_IDS`) → `src/infrastructure/character/avatar/avatar-modular-traits-runtime.ts` (`castShadow = !isHairAsset`) → `src/infrastructure/solavis-engine/{body-hide-mask,hero-face-transfer,character-lod}.ts` (`Nails` visible on unbound/coarse/malformed fallback, `maskBits===0` restores `originalIndex`, `LOD1` respects `savedMesh.castShadow`, normal-delta blending) → `e2e/cc-10b-meshy75-brenna-selino.spec.ts` (real host, Desktop `1440×960` + Mobile `390×844` + `base_underwear` toggle + LiveAct).

## Simulations
| Case | Intended | Composed | Result |
|------|----------|----------|--------|
| N-actors / user-customized hero preservation | Re-provisioning upgrades unmodified Slice-4 Brenna & Selino payloads to `heroFacePresetId`, while leaving user-edited avatars untouched and rejecting prototype keys (`__proto__`, `constructor`, `toString`). | `reference-character-avatars.ts` uses `Object.prototype.hasOwnProperty.call` and frozen SHA-256 digests (`37b619a8...` / `e535d35e...`). Verified in `auenwelt-provision.self-test.mjs` and `cc-10b-meshy75-brenna-selino.self-test.mjs`. | pass |
| Invalid/missing / malformed `bodyHideMask` & `Nails` | Unbound, bound coarse `arms`, and malformed bitset masks must keep sibling `Nails` visible; malformed bitset with `maskBits === 0` must restore `state.originalIndex` without caching under `'none'`. | `body-hide-mask.ts` verified across all 3 paths in `cc-10b-meshy75-brenna-selino.self-test.mjs` (forcing `nails.visible = false` beforehand). | pass |
| Two consumers / crash (switching `base_underwear` ↔ `armor`, `LOD1`, dispose, E2E) | Switching `base_underwear` ↔ `armor`, entering `LOD1`, or unmounting mid-load must leave pristine normals, original index buffer, hair `castShadow=false`, visible nails/underwear, and zero GPU buffer leaks; both heroes pass Desktop + Mobile + LiveAct real-product E2E. | `character-lod.ts:528` preserves `savedMesh.castShadow && policy.castShadow`; `hero-face-transfer.ts` blends normal deltas against `baseComputedNormals`; `body-hide-mask.ts` separates `reset()`/`dispose()`. Passed `cc-09a`, `cc-09b`, `cc-10a`, and `cc-10b` (`4/4` in `5.4m` via `browser-e2e-with-host.mjs`). All 16 v6 screenshots inspected via `read_file`. | pass |

## Flags
| Tag | Severity | Hops | Why local review missed it | Fix |
|-----|----------|------|----------------------------|-----|
| `stale-licensing-inventory` | high | `hero-faces/*` → `asset-license-inventory-check` | `--write` originally ran before `git add` | done: regenerated `937` tracked files (`cleared=518`, `uncleared=0`) |
| `brenna-hip-asym-and-neck-slit` | high | `transfer_meshy_hero.py` → `brenna-cuirass/*` | Dwarf wide skirt & arm radius left outer cuff scraps (`0.112 m` asym) and hard `fz` collar slit | done: `d_perp < 0.22` + outer forearm drop (`asym=0.001–0.003 m`) + bone-anchored `neck_z`/`head_z` mask |
| `selino-head-verts-and-brass-ring` | high | `transfer_meshy_hero.py` → `selino-diplomat/*`, `topknot/*` | Hard `fz` hid 8 `head`-bone verts; `is_skin_color` rejected sunlit brass ring | done: bone-anchored mask (`0` hidden head verts) + `is_topknot_ring` allowed (`341v`, brass ring visible) |
| `lod1-hair-shadow-override` | medium | `avatar-modular-traits-runtime.ts` → `character-lod.ts` | `LOD1` unconditionally assigned `obj.castShadow = policy.castShadow` | done: `savedMesh.castShadow && policy.castShadow` at `character-lod.ts:528` |
| `malformed-mask-none-cache` | medium | `body-hide-mask.ts` | Malformed bitset with `maskBits === 0` cached a full copy under `'none'` | done: restores `state.originalIndex` directly |

## Skip reason
n/a

## Notes
- Verified: `cc-10b-meshy75-brenna-selino.self-test.mjs` (`5/5`), `auenwelt-provision.self-test.mjs`, `security-guardrails-check.mjs`, `stack-migration-prep-check.mjs` (`pglast==7.21`), `asset-license-inventory-check.mjs` (`937`, `uncleared=0`), and 4 Playwright specs (`cc-09a`, `cc-09b`, `cc-10a`, `cc-10b`, `4/4` PASS).
- Master VRMs untouched (`55` bones, `217` shape keys, `52` ARKit, `13,872` Skin verts).
