---
title: Character Creator (CC-01..03) & LiveAct Pipeline
updated: 2026-12-26
status: active
sources:
  - public/assets/avatars/species/PROVENANCE.md
  - public/assets/avatars/traits/PROVENANCE.md
  - src/app/character/avatar/AvatarFaceTrianglePicker.tsx
  - src/app/character/liveact/index.ts
  - src/app/session/liveact/useLiveActSessionTransport.ts
  - PR #1417, #1420, #1427, #1432
---

# Character Creator (CC-01..03) & LiveAct Pipeline

All CC-01/CC-03 avatar assets are generated **100% locally with 0 Meshy credits** under **CC0-1.0** using Blender `5.0.1` + MPFB2 (`bl_ext.blender_org.mpfb` `2.0.14`, build `20260225`).

## Master VRMs (CC-01, PR `#1417`)

Source: `public/assets/avatars/species/PROVENANCE.md`.

| Variant | File | Size | Rig | Shape Keys on `Body_Base` |
| --- | --- | ---: | --- | --- |
| Masculine | `public/assets/avatars/species/sagatree-master-masculine-v1.vrm` | 4.85 MiB (`5,080,752` B) | 55 bones (21 VRM 1.0 humanoid mapped; 0.00 mm eye-bone error) | 113 (20 body bipolar + 26 face bipolar + `sd_age` + 6 species + 8 face presets + 52 ARKit) |
| Feminine | `public/assets/avatars/species/sagatree-master-feminine-v1.vrm` | 5.20 MiB (`5,448,716` B) | same | same |
| Neutral | `public/assets/avatars/species/sagatree-master-neutral-v1.vrm` | 5.19 MiB (`5,443,452` B) | same | same |

Sidecars per variant: `*.pack.json` and `*-face-anchors.json` (`SagaTreeFaceAnchorsV1`, targeting `Body_Base` primitive `0`).
Scripts: `scripts/blender/build-master-avatar.py`, `scripts/blender/pack-master-avatars.mjs`.
Supports 7 species and 23+1 bipolar morphs.

### Character Quality Rescue PR 1 (`fix/character-golden-ref-rescue-p1`)
- **Pivot-safe species proportions:** Removed vertical limb/torso length vertex morphs and non-uniform vertex squash from `SPECIES_SPECS` / `enhance_species_shape_key` so glTF morphs never shift shoulders off unmoved bone pivots (fixing Dwarf/Halfling ribcage tearing). Uniform species stature scaling runs on `modelContainer.scale` inside `CharacterStudioRuntime.syncModelContainerScale()` (`dwarf: 0.78`, `halfling: 0.68`, `elf: 1.02`, `orc: 1.05`, `alien: 1.05`; ignoring `manifest.modelScale` for first-party masters). Orc drops `torso-vshape-incr` and anchors tusks cleanly to the lower lip.
- **Golden-Ref underwear, skin & lips:** 1024px matte gray underwear (`Roughness=0.86`, normal `offset=0.0038`; masculine boxer briefs, feminine/neutral curved scoop sports bra with aligned front `neck_w` + briefs), soft-real skin shading (`drawSoftRealFaceShading`), and sRGB-converted skin-derived natural lips (`computeNaturalLipRgb`).
- **Stage, pose & lighting:** `PerspectiveCamera` FOV `35°`, relaxed arms hero idle pose (`avatar-idle-pose-runtime.ts`), 3-point studio lighting (`daylight`/`tavern`/`cyberpunk_neon`), soft-real `SagaTreeMToonProfileV1` tuning, and `bindHumanoidBones` / `rebuildLiveActAvatarOutput` ordered before load-time `idlePoseRuntime.applyImmediate()`.
- **Split-pane editor UI (`CharacterEditor.tsx`):** `@[768px]/editor:` `56fr`/`44fr` split with sticky 3D stage and independently scrollable `@container/controls` settings pane (`scroll-pt-28 @[560px]/controls:scroll-pt-16`), sticky tab bar, and container-query responsive grids (`SpeciesTraitsPanel`, `CharacterAttributesTab`, `AvatarTraitPanels`).

## Creator UX & Shaders (CC-02, PR `#1420`)
- Creator shaders, eye studio, lighting presets, idle poses, and face morph triangle (`src/app/character/avatar/AvatarFaceTrianglePicker.tsx`).
- Morph/style UI under `src/app/character/avatar/` (`AvatarMorphEditorPanels.tsx`, `AvatarCreatorStylePanels.tsx`, `AvatarStageControls.tsx`, `AvatarMtoonStyleToggle.tsx`).
- Related E2E: `e2e/cc-01-master-avatar-species-morphs.spec.ts`, `e2e/cc-02-creator-shaders-triangle-stage.spec.ts`.

## Modular CC0-1.0 GLBs (CC-03, PR `#1427`, `#1432`)

Total: **141 modular GLBs** (`39.50 MiB` / `41,415,876` B after `EXT_meshopt_compression`, max single `672.20 KiB` / `688,328` B <= `700 KiB` budget), **0 Meshy credits**.
Source: `public/assets/avatars/traits/PROVENANCE.md` + `public/assets/avatars/traits/manifest.json`.
Generators: `scripts/blender/prepare-cc03-textures.py` (host Pillow texture cache), `scripts/blender/build-avatar-content-pack.py`, `scripts/blender/compact-cc03-glbs.mjs`.

### Character Quality Rescue PR 2 (`fix/character-hair-outfits-rescue-p2`)
- **Hair & beard alpha-strand pipeline:** Host-Python Pillow preprocessor (`scripts/blender/prepare-cc03-textures.py`, relative paths + symlink/containment guards + inline CC0 validation) normalizes CC0-1.0 hair/beard diffuse textures into neutral luminance-preserving strand shading (`[0.52..1.0]`), peaks alpha to `255`, optimizes RGBA PNGs (`alphaMode="MASK"`, `alphaCutoff=0.42`, `doubleSided=true` enforced by `compact-cc03-glbs.mjs`), and validates normal maps numerically as tangent-space Z-up blue (`mean_b >= 200`, rejecting `wild`, `buzz-undercut`, and `zero-g-float` object-space maps). Note: 9 hair GLBs (`braided`, `ponytail-tech`, `silver-cascade` × 3) are opaque `image/jpeg` without `alphaMode="MASK"`. `AvatarCreatorShaderRuntime.applyHairOnly()` anchors hair/beard material matching so `Hair_Neon_Accent*`, `Beard_Gold_Ring`, and `Beard_Cyber_LED` keep their authored metallic/emissive finishes, preserves `baseline.originalMap`, enforces `alphaTest`/`transparent`/`depthWrite`/`side` flags, and tints live in sRGB (`hairBase` / `hairHi` / `graying`).
- **7-species head conformance:** Replaced centroid-only translation in `transfer_shape_keys_knn` (`rigid_head_group=True`) with smooth `k=12` head-surface inverse-distance-squared weighting blended smoothly at long hair tips (`> 0.05 m`) toward the per-key head bounding-box affine transform (`skip_thresh=1e-5`). Rigid hair/beard accessories (`data_cables`, `hair_neon_band`, `beard_rings`, `cyber_chin_led`) receive `head_affine_only=True` before joining. Zero missing `sd_species_orc` across all hair & beard GLBs; procedural head-props/cyberware carry bbox-affine `HEAD_MORPH_KEYS` (`amulet` uses `OUTFIT_MORPH_KEYS`).
- **Multi-zone CC0-1.0 PBR outfits & floating belt removal:** Preserves separate per-piece material slots before `join_meshes()` (e.g., `leather`: `TUNIC_Viking` ≠ `PantsViking` ≠ `BootsViking`; `armor`: dark slate gambeson ≠ brushed steel `Helios` plate ≠ gold pauldrons; color-graded `robe`, `ranger-cloak`, `monk-wraps`, `noble`, `corpo-suit`, `flight-suit`, `void-cloak`, `street-synth`, `casual`, `lab-coat`) using `image/jpeg` `baseColorTexture` + `normalTexture` + calibrated scalar `metallicFactor`/`roughnessFactor` (`0` `metallicRoughnessTexture` maps). Removed all detached floating waist torus rings from `add_outfit_detail_parts()`. Coplanar `dissolve_limit(12°)` fallback keeps all 22 morph targets on `armor` under the `700 KiB` budget.

| Category | Directory | GLB Count |
| --- | --- | ---: |
| `hair` | `public/assets/avatars/traits/hair/` | 45 |
| `head-props` | `public/assets/avatars/traits/head-props/` | 24 |
| `beard` | `public/assets/avatars/traits/beard/` | 18 |
| `cyberware` | `public/assets/avatars/traits/cyberware/` | 15 |
| `outfit` | `public/assets/avatars/wearables/` | 39 |
| **Total** | | **141** |

Each asset is built for `masculine`, `feminine`, and `neutral`. Follow-ups (`#1432`): custom catalog armor, live GLB retry, MToon snapshots. Related E2E: `e2e/cc-03-modular-hair-outfits-cyberware.spec.ts`.

## LiveAct Face Tracking
- **Gaze contract:** `gazeMode: "bones"` — canonical `leftEye` / `rightEye` LookAt bones handle 8 `eyeLook*` channels; remaining 44 ARKit channels bind as VRM 1.0 expressions (`blinkLeft`/`blinkRight` + 44 custom).
- **UI & transport:** `src/app/character/liveact/*` (camera preview, calibration, overlay, diagnostics), `src/app/session/liveact/useLiveActSessionTransport.ts`.
- **Pure domain:** `src/domains/character/liveact/*` and `src/domains/character/avatar/face-anchor-contract.ts`, `face-tracking-contract.ts`.
- **Legacy reference files:** Removed in Slice 1 (PR `#1446`, `chore/deep-clean-s1-legacy-avatars`); `public/` shrank from `504.00 MiB` (`528.48 MB`) to `110.35 MiB` (`115.71 MB`; `public/assets/avatars/` = `54.83 MiB`), `docs/licensing/asset-inventory.json` covers `584` tracked media files (`uncleared=0`), and all LiveAct checks plus `e2e/liveact-face-setup-e2e.spec.ts` validate the three CC-01 master VRMs (`sagatree-master-*-v1.vrm`).
