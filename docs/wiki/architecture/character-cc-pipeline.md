---
title: Character Creator (CC-01..05B) & LiveAct Pipeline
updated: 2026-12-27
status: active
sources:
  - public/assets/avatars/species/PROVENANCE.md
  - public/assets/avatars/traits/PROVENANCE.md
  - src/app/character/avatar/AvatarFaceTrianglePicker.tsx
  - src/app/character/avatar/AvatarSkinLayersPanel.tsx
  - src/app/character/avatar/AvatarHornStudioPanel.tsx
  - src/app/character/avatar/RuneTattooDrawingPad.tsx
  - src/app/character/liveact/index.ts
  - src/app/session/liveact/useLiveActSessionTransport.ts
  - PR #1417, #1420, #1427, #1432, #1466, #1469
  - branch feat/cc-05b-skin-layers-and-horn-studio
---

# Character Creator (CC-01..05B) & LiveAct Pipeline

All CC-01/CC-03/CC-04/CC-05A avatar assets are generated **100% locally with 0 Meshy credits** under **CC0-1.0** using Blender `5.0.1` + MPFB2 (`bl_ext.blender_org.mpfb` `2.0.14`, build `20260225`).

## Master VRMs (CC-01 / CC-04 / CC-05A, PR `#1417`, `#1466`)

Source: `public/assets/avatars/species/PROVENANCE.md`.

| Variant | File | Size | Rig | Shape Keys on `Body_Base` |
| --- | --- | ---: | --- | --- |
| Masculine | `public/assets/avatars/species/sagatree-master-masculine-v1.vrm` | 7.35 MiB (`7,703,188` B) | 55 bones (21 VRM 1.0 humanoid mapped; 0.00 mm eye-bone error) | 199 (27 body bipolar + 39 face bipolar + `sd_age` + 6 species + 8 face presets + 52 ARKit) |
| Feminine | `public/assets/avatars/species/sagatree-master-feminine-v1.vrm` | 7.87 MiB (`8,257,032` B) | same | same |
| Neutral | `public/assets/avatars/species/sagatree-master-neutral-v1.vrm` | 7.86 MiB (`8,245,916` B) | same | same |

Sidecars per variant: `*.pack.json` and `*-face-anchors.json` (`SagaTreeFaceAnchorsV1`, targeting `Body_Base` primitive `0`).
Scripts: `scripts/blender/build-master-avatar.py`, `scripts/blender/prepare-master-textures.py`, `scripts/blender/pack-master-avatars.mjs`, `scripts/blender/render-face-preset-thumbnails.py`.
Supports 7 species, 66 bipolar anatomical morphs (27 body + 39 face), real-world age (`0–1000` Jahre) and height (`0.45–5.00 m` with 5 D&D size bands), plus 8 studio-lit `160×160` WebP face-preset thumbnails (`public/assets/avatars/thumbs/face-presets/*.webp`).

### CC-05B Skin Layers, Decal Uploads, Lip/Eyeshadow Studio & Skull-Socketed Horns (`feat/cc-05b-skin-layers-and-horn-studio`)
- **Domain Catalog & Security (`creator-style-catalog.ts`, `creator-style-contract.ts`):** Added `20` curated cyberware face-seam patterns (`CYBERWARE_SEAM_PATTERNS`), `6` lip makeup patterns (`LIP_PATTERN_STYLES`) + `randomizeLipLayer()`, `5` horn shapes (`HORN_SHAPES`) + `6` presets + `AvatarHornStyleV1` clamping, and strict base64 raster upload sanitization (`sanitizeCustomDecalDataUrl`, `<= 180,000` chars `PNG/JPEG/WebP`, rejects SVG/XSS/remote URLs).
- **Decal & Lip Runtimes (`avatar-creator-shader-decals.ts`, `avatar-creator-shader-canvas.ts`, `avatar-creator-shader-pbr-maps.ts`, `avatar-creator-shader-runtime.ts`, `avatar-idle-pose-runtime.ts`):** Added 20 emissive+diffuse cyberware seam patterns (`tear-tracks`/`eye-ring-dual` aligned to exact 4×4 matrix eye projection `fx = 0.5 ± 0.173`, `fy = 0.514`), curved upper-eyelid eyeshadow with auto-close eyes preview (`setEyesClosedPreview()` / `forceEyesClosed`), `256×256` lip pattern albedo + `metalness` scaling, bounded custom-image cache (`<= 16`, cleared on `dispose()`), and zero changes to Solavis Engine v1 or frozen Renderer/IBL/PostFX files.
- **Skull-Socketed Horns (`build-avatar-content-pack.py`, `avatar-horn-style-runtime.ts`):** Rebuilt all 6 horn GLBs (`horns-curved` `~97 KiB`, `horns-small` `~82 KiB`, `<= 700 KiB` budget, `0.00 mm` eye error) with brow-socket embed (`-6.5/-7 mm`), flared keratin collars, smooth `sd_horn_ram` curl, and **9 skinning-safe `sd_horn_*` shape keys** (`swept`, `ram`, `crown`, `spread_pos/neg`, `scale_pos/neg`, `y_pos/neg` → `19` total shape keys per GLB; horn materials cloned per mounted slot, zero floor-origin root scaling).
- **Split UI Panels (`HexColorField.tsx`, `RuneTattooDrawingPad.tsx`, `AvatarSkinLayersPanel.tsx`, `AvatarHornStudioPanel.tsx`, `AvatarCreatorStylePanels.tsx`):** Split `AvatarCreatorStylePanels.tsx` cleanly below `800` LOC, kept `CharacterEditor.tsx` at `981 / 981` LOC, added interactive `256×256` mirrored freestyle rune pad, custom decal uploads, metallic lip controls + randomizer, eyeshadow eyes-closed toggle with ref-based unmount release, and quick horn equip + live tuning.

### CC-05A Full Anatomical Sculptor & UI Metrics (`feat/cc-05a-full-sculptor-and-ui-metrics`)
- **66-Morph Catalog (`src/domains/character/avatar/morph-sculptor-catalog.ts`, `morph-contract.ts`, `creator-style-contract.ts`):** Expanded from 23 to **66** MPFB2-backed bipolar morphs (`27` body across 6 regions + `39` face across 6 regions incl. nose hump/bridge/wings/tip, upper/lower lip thickness, eye depth/tilt/spacing, ear point/size/angle, bust/back/stomach/buttocks/pelvis/neck/upper arm/forearm/hand/fingers/thighs/calves/feet). Enforces strict target resolution (`accumulate_targets(..., strict=True)`) yielding `199` shape keys on `Body_Base` (55 bones, `0.00 mm` eye error).
- **Real Metrics & D&D Scale (`DndHeightAndAgeControls.tsx`, `MorphSliderField.tsx`, `character-studio-model-helpers.ts`):** Age in years (`0–1000` Jahre + life-stage badge + direct numeric input; preserves `data-testid="avatar-morph-age"`), Height in `m`/`cm` (`0.45–5.00 m` + 5 color-coded D&D size bands `Winzig..Riesig` + `computeAvatarStatureScale()`), `cm`/`%` toggle + direct numeric inputs + named `@phosphor-icons/react` icons per morph, and 6+6 collapsible region accordions.
- **Face Preset Thumbnails & Tooltips (`AvatarFaceTrianglePicker.tsx`):** Rendered 8 framed studio-lit `160×160` WebP portraits (`~1.4 KB` each) under `public/assets/avatars/thumbs/face-presets/` (`cleared` under `avatar-thumbs-mpfb2-cc0` in `docs/licensing/asset-classification-rules.json`) with accessible corner tooltips (`effectDe`).
- **Renderer Freeze Honored:** Left `character-studio-lighting.ts`, `character-studio-postfx.ts`, `character-studio-scene-ops.ts`, and `mtoon-style-applier.ts` untouched after CC-04 (`#1466`).

### CC-04 Real-Time PBR, Asset Fidelity & Issue `#1429` Effects (`feat/cc-04-aaa-character-fidelity`)
- **Studio-IBL & Shadows (`character-studio-lighting.ts`, `mtoon-style-applier.ts`, `mtoon-profile.ts`):** Offline `StudioEnvironmentIblManager` (`THREE.PMREMGenerator` softbox lightformers centered at `(0, 1.3, 0)` + dual cornea catchlight panels + lower bounce strip cached per preset `daylight`/`tavern`/`cyberpunk_neon`, zero CDN HDRIs, `disposed` guard, `resetForContextRestore()`, GPU `dispose()`). Directional shadow frustum (`±1.35`, `top 2.3`, `bottom -0.2`, `near 0.5`, `far 10`, `normalBias=0.015`, `bias=-0.0004`, `radius=3.0`, desktop `2048×2048` / mobile `1024×1024`) + `256×256` ground contact shadow (`studio-contact-shadow`, texture disposed on teardown).
- **Selective HDR Emissive Bloom (`character-studio-postfx.ts`, `host-mtoon-look-adapter.ts`, `#1429 #11`):** `CharacterStudioPostFx` (`EffectComposer` + `HalfFloatType` logical RT + `setPixelRatio(dpr)` once + `RenderPass` + `UnrealBloomPass` + `OutputPass` — single ACES Filmic pass, zero double-gamma; thresholds `0.94`/`0.98`/`1.02` per preset). Implements `LookPostFxController.setEnabled()` and bypasses on software WebGL (`SwiftShader`/`llvmpipe`/`lavapipe`), `prefers-reduced-motion`, or lost context (`contextLost` guard). `host-mtoon-look-adapter.ts` reports live `applied` / `partial` status instead of `no-op`.
- **Backlit SSS (`#1429 #6`), Secondary Motion (`#1429 #17`) & Context Loss:** `avatar-creator-shader-sss.ts` attaches a single-pass `onBeforeCompile` wrap-diffuse + hue-preserving backlit subsurface scatter & luminance-scaled Fresnel rim (`#9`) to upgraded `MeshPhysicalMaterial` Skin (zeroed at `metallic=1`). `avatar-secondary-motion-runtime.ts` drives quadratic vertex sway & damped yaw-inertia spring on robes/cloaks/long hair (`maxAmp=0.010m`/`0.0055m`, reuses `userData.sagaTreeSecMotionUniforms` across `SkeletonUtils.clone()` shared materials, syncs `Void_Seam_HDR` with cloth, strictly zeroed on `prefers-reduced-motion` and `unregisterSlot()`). `attachStudioContextLossHandlers()` coordinates `postFx.handleContextLost()` / `handleContextRestored()` and `iblManager.resetForContextRestore()`.
- **Physical Skin/Lips/Nails & 512px Eye Studio v2 (`avatar-creator-shader-materials.ts`, `avatar-creator-shader-pbr-maps.ts`, `avatar-creator-shader-canvas.ts`, `avatar-creator-shader-runtime.ts`):** Non-MToon `Skin`/`Lips`/`Nails`/`Eye_Left`/`Eye_Right` upgrade to `THREE.MeshPhysicalMaterial` preserving standard fields (`opacity`, `normalMapType`, `alphaMap`, `toneMapped`, `flatShading`, `visible`, `userData`) with original-material restore & disposal on `unbind()` (all files under the 800-LOC ratchet; `character-studio-runtime.ts` `988 <= 991` LOC). Preserves baked 2K VRM maps (`metalnessMap` cleared when `metallic > 0.01` so the metallic skin slider operates; `roughness = Math.max(0.55, 1.0 - metallic * 0.45)` when `roughnessMap` bound; additive perturbed wrinkle blending when `bakedNormal.image` is a `CanvasImageSource`) with deterministic procedural fallbacks; luminance-adaptive 3-zone facial tinting (`coolShadow` scaled by luminance), peach-fuzz sheen, matte unpainted lips (`roughness 0.44`, `clearcoat` `0.08` PBR / `0.05` MToon unless `makeup_lips`), and `512×512` eyes (84 radial stroma fibers, scalloped collarette, limbal ring, corner vascularity, upper-lid AO shadow, `clearcoat 1.0`, `clearcoatRoughness` `0.025` PBR / `0.032` MToon, `envMapIntensity` `1.4` PBR / `1.25` MToon, zero painted white dot).
- **Blender 5.0 Master VRMs (`build-master-avatar.py`, `prepare-master-textures.py`, `pack-master-avatars.mjs`):** Vertex-order-safe anatomical `Basis` calibration, 8 face presets (`sd_face_preset_0..7`), Cycles CPU 2K AO bake + exact triangle-rasterized zone roughness mask (`eyelids 0.34`, `T-zone 0.43`, `lips 0.42`, `cheeks/jaw 0.60`, `body/neck 0.64`) → shared 2K ORM (`metallicRoughnessTexture` + `occlusionTexture`, `subsampling=0`) + 2K OpenGL `+Y` macro/micro-pore tangent-space normal (`mean_b >= 200`, `corr_y > 0`), and `512×256` RGBA alpha-strand eyelashes (`helper-*-eyelashes-2` upper, `helper-*-eyelashes-1` lower, `alphaMode="MASK"`, `alphaCutoff=0.35`, `doubleSided=true`). All 3 VRMs preserve `skinVerts=13,872`, `Body_Base=15,629`, total verts `16,440`/`17,773`/`17,751`, `113` shape keys, `55` bones, and `0.00 mm` eye-bone error.

### Character Quality Rescue PR 1 (`fix/character-golden-ref-rescue-p1`)
- **Pivot-safe species proportions:** Removed vertical limb/torso length vertex morphs and non-uniform vertex squash from `SPECIES_SPECS` / `enhance_species_shape_key` so glTF morphs never shift shoulders off unmoved bone pivots (fixing Dwarf/Halfling ribcage tearing). Uniform species stature scaling runs on `modelContainer.scale` inside `CharacterStudioRuntime.syncModelContainerScale()` (`dwarf: 0.78`, `halfling: 0.68`, `elf: 1.02`, `orc: 1.05`, `alien: 1.05`; ignoring `manifest.modelScale` for first-party masters). Orc drops `torso-vshape-incr` and anchors tusks to the lower lip.
- **Golden-Ref underwear, skin & lips:** 1024px matte gray underwear (`Roughness=0.86`, normal `offset=0.0038`; masculine boxer briefs, feminine/neutral curved scoop sports bra with aligned front `neck_w` + briefs), zone-tinted skin shading (`drawSoftRealFaceShading`), and sRGB-converted skin-derived lips (`computeNaturalLipRgb`).
- **Stage, pose & lighting:** `PerspectiveCamera` FOV `35°`, relaxed arms hero idle pose (`avatar-idle-pose-runtime.ts`), 3-point studio lighting (`daylight`/`tavern`/`cyberpunk_neon`), `SagaTreeMToonProfileV1` tuning, and `bindHumanoidBones` / `rebuildLiveActAvatarOutput` ordered before load-time `idlePoseRuntime.applyImmediate()`.
- **Split-pane editor UI (`CharacterEditor.tsx`):** `@[768px]/editor:` `56fr`/`44fr` split with sticky 3D stage and independently scrollable `@container/controls` settings pane (`scroll-pt-28 @[560px]/controls:scroll-pt-16`), sticky tab bar, and container-query responsive grids (`SpeciesTraitsPanel`, `CharacterAttributesTab`, `AvatarTraitPanels`).

## Creator UX & Shaders (CC-02, PR `#1420`)
- Creator shaders, eye studio, lighting presets, idle poses, and face morph triangle (`src/app/character/avatar/AvatarFaceTrianglePicker.tsx`).
- Morph/style UI under `src/app/character/avatar/` (`AvatarMorphEditorPanels.tsx`, `AvatarCreatorStylePanels.tsx`, `AvatarStageControls.tsx`, `AvatarMtoonStyleToggle.tsx`).
- Related E2E: `e2e/cc-01-master-avatar-species-morphs.spec.ts`, `e2e/cc-02-creator-shaders-triangle-stage.spec.ts`.

## Modular CC0-1.0 GLBs (CC-03, PR `#1427`, `#1432`)

Total: **141 modular GLBs** (`41.00 MiB` / `42,995,996` B after `EXT_meshopt_compression`, max single `693.75 KiB` / `710,400` B <= `700 KiB` budget; **all 39 outfits + 63 hair/beard GLBs ship OpenGL `+Y` `normalTexture` + packed ORM `metallicRoughnessTexture` & `occlusionTexture`**, `subsampling=0`, `0` white `[1,1,1]` `KHR_materials_sheen` washouts; `void-cloak` & all 5 cyberware props ship `#1429 #26` HDR emissive seams `3.14–4.80`; only 6 `hair/data-cables` cable accents and 3 `beard/stubble-cyber` LED strips omit PBR maps), **0 Meshy credits**.
Source: `public/assets/avatars/traits/PROVENANCE.md` + `public/assets/avatars/traits/manifest.json`.
Generators: `scripts/blender/prepare-cc03-textures.py` (host Pillow texture cache), `scripts/blender/build-avatar-content-pack.py`, `scripts/blender/compact-cc03-glbs.mjs`.

### Character Quality Rescue PR 2 (`fix/character-hair-outfits-rescue-p2`) & CC-04 PBR Maps
- **Hair & beard alpha-strand pipeline:** Host-Python Pillow preprocessor (`scripts/blender/prepare-cc03-textures.py`, relative paths + symlink/containment guards + inline CC0 validation) normalizes CC0-1.0 hair/beard diffuse textures into neutral luminance-preserving strand shading (`[0.52..1.0]`), peaks alpha to `255`, optimizes RGBA PNGs (`alphaMode="MASK"`, `alphaCutoff=0.42`, `doubleSided=true` enforced by `compact-cc03-glbs.mjs`), and validates normal maps numerically as tangent-space Z-up blue (`mean_b >= 200`, replacing `wild`, `buzz-undercut`, and `zero-g-float` object-space maps with tileable anisotropic vertical strand flow normals). Hair/beard materials use dielectric matte ORM (`rough=0.70..0.84`, `metal=0.0`, `sheen_weight=0.0`). Note: 9 hair GLBs (`braided`, `ponytail-tech`, `silver-cascade` × 3) are opaque `image/jpeg` without `alphaMode="MASK"`. `AvatarCreatorShaderRuntime.applyHairOnly()` anchors hair/beard material matching so `Hair_Neon_Accent*`, `Beard_Gold_Ring`, and `Beard_Cyber_LED` keep their authored metallic/emissive finishes, preserves `baseline.originalMap`, enforces `alphaTest`/`transparent`/`depthWrite`/`side` flags, and tints live in sRGB (`hairBase` / `hairHi` / `graying`).
- **7-species head conformance:** Replaced centroid-only translation in `transfer_shape_keys_knn` (`rigid_head_group=True`) with `k=12` head-surface inverse-distance-squared weighting blended at long hair tips (`> 0.05 m`) toward the per-key head bounding-box affine transform (`skip_thresh=1e-5`). Rigid hair/beard accessories (`data_cables`, `hair_neon_band`, `beard_rings`, `cyber_chin_led`) receive `head_affine_only=True` before joining. Zero missing `sd_species_orc` across all hair & beard GLBs; procedural head-props/cyberware carry bbox-affine `HEAD_MORPH_KEYS` (`amulet` uses `OUTFIT_MORPH_KEYS`).
- **Multi-zone CC0-1.0 PBR outfits & floating belt removal:** Preserves separate per-piece material slots before `join_meshes()` (e.g., `leather`: `TUNIC_Viking` ≠ `PantsViking` ≠ `BootsViking`; `armor`: dark slate gambeson ≠ brushed steel `Helios` plate ≠ gold pauldrons; color-graded `robe`, `ranger-cloak`, `monk-wraps`, `noble`, `corpo-suit`, `flight-suit`, `void-cloak`, `street-synth`, `casual`, `lab-coat`) using `image/jpeg` `baseColorTexture` + OpenGL `+Y` `normalTexture` + packed ORM `metallicRoughnessTexture`/`occlusionTexture` (`subsampling=0`, tileable anisotropic procedural cloth/leather/metal noise, `Sheen Tint` scaled directly by `sheen_weight` so `0` `[1,1,1]` sheen washouts export). Removed detached floating waist torus rings from `add_outfit_detail_parts()`. Coplanar `dissolve_limit(12°)` fallback keeps all 22 morph targets on `armor` under the `700 KiB` budget.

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
- **Gaze contract:** `gazeMode: "bones"` — canonical `leftEye` / `rightEye` LookAt bones handle 8 `eyeLook*` channels; remaining 44 unique ARKit channels bind across 46 VRM 1.0 expressions (2 preset `blinkLeft`/`blinkRight` mirroring `eyeBlinkLeft`/`eyeBlinkRight` + 44 custom).
- **UI & transport:** `src/app/character/liveact/*` (camera preview, calibration, overlay, diagnostics), `src/app/session/liveact/useLiveActSessionTransport.ts`.
- **Pure domain:** `src/domains/character/liveact/*` and `src/domains/character/avatar/face-anchor-contract.ts`, `face-tracking-contract.ts`.
- **Asset totals & legacy files:** Legacy reference files were removed in Slice 1 (PR `#1446`, `chore/deep-clean-s1-legacy-avatars`). Current totals after CC-05A + CC-04 + CityBlueprintV1: `public/` = `147.21 MiB` (`757` files), `public/assets/avatars/` = `64.20 MiB` (`166` files), `docs/licensing/asset-inventory.json` covers `810` files (`uncleared=0`). All LiveAct checks plus `e2e/liveact-face-setup-e2e.spec.ts` validate the three CC-01/CC-04/CC-05A master VRMs (`sagatree-master-*-v1.vrm`).
