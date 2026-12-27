# SagaTree Master Avatar Assets — Provenance (CC-01 / CC-04)

All `sagatree-master-*-v1.{vrm,pack.json}` and `sagatree-master-*-v1-face-anchors.json` files in this directory are generated **100% locally with 0 Meshy credits** from **CC0-1.0** MPFB2 (MakeHuman Community) base mesh & morph targets via Blender `5.0.1` + host Python 3 Pillow.

## License
- **License:** `CC0-1.0` (Public Domain Dedication)
- **Origin mesh & morph targets:** MakeHuman / MPFB2 (`bl_ext.blender_org.mpfb` `2.0.14`, build `20260225`, `base.obj` + `data/targets/`)
- **Additional geometry:** `Underwear_Base` athletic base shell + `Orc_Tusks` sculpted lower canines authored directly in `scripts/blender/build-master-avatar.py` (CC0-1.0)
- **CC-04 PBR & Alpha Maps (100% local CC0-1.0):**
  - Baked 2K Cycles Ambient Occlusion (`CYCLES` CPU, `2048×2048`, `20` samples, `margin=8`) + exact triangle-rasterized zone roughness mask (`eyelids 0.34`, `T-zone 0.43`, `lips 0.42`, `cheeks/jaw 0.60`, `body/neck 0.64`; `eyelids_px=12,645` on masculine) packed into shared `metallicRoughnessTexture` / `occlusionTexture` ORM JPEG (`R=AO`, `G=Roughness`, `B=0`, `subsampling=0`).
  - Synthesized 2K macro (AO curvature) + micro-pore tangent-space OpenGL `+Y` normal map (`normalTexture`, validated `mean_b >= 200`, `|mean_r-128| <= 12`, `|mean_g-128| <= 12`, `corr_x=-4,953,447.0`, `corr_y=+4,232,072.0`).
  - Procedural `512×256` RGBA alpha-strand eyelashes (`sagatree-master-eyelashes.png`, upper band `helper-*-eyelashes-2` `v ∈ [0.52..0.98]`, lower band `helper-*-eyelashes-1` `v ∈ [0.02..0.46]`, enforced `alphaMode: "MASK"`, `alphaCutoff: 0.35`, `doubleSided: true`).
  - Vertex-order-safe anatomical `Basis` micro-target calibration (eye fold/depth, cheekbones, jawline, nose bridge/alae, philtrum, cupids bow, dimples, ear tuck) preserving vertex count/order, `199` shape keys (`66×2` bipolar + `sd_age` + `6` species + `8` face presets + `52` ARKit, expanded from `113` in Paket A), `55` bones, and `0.00 mm` eye-bone error.
  - Eight studio-lit `160×160` WebP face-preset portrait thumbnails (`public/assets/avatars/thumbs/face-presets/{heroic,noble,rugged,elven,soft,stern,mystic,cyber}.webp`) rendered locally via `scripts/blender/render-face-preset-thumbnails.py` (`CC0-1.0`, `0` Meshy credits).
- **Attribution required:** No (`CC0-1.0`)
- **Redistributable:** Yes

## Reproduction Command
```bash
/Applications/Blender.app/Contents/MacOS/Blender --background \
  --python scripts/blender/build-master-avatar.py -- \
  --out-dir public/assets/avatars/species \
  --work-dir .qa/blender-master \
  --variants masculine,feminine,neutral

node scripts/blender/pack-master-avatars.mjs \
  --work-dir .qa/blender-master \
  --out-dir public/assets/avatars/species
```

## Published Artifacts
| File | Size | SHA-256 | Skeleton | Morph Targets | PBR Maps |
|------|------|---------|----------|---------------|----------|
| `sagatree-master-masculine-v1.vrm` | `7,703,188` B (7.35 MiB) | `01eb0d8625076f2dc8ba79095f1c3ec84e8d33d16be0c5befdebaef80b09720c` | 55 bones (21 VRM 1.0 humanoid mapped; eye-bone error `0.00 mm`) | 199 shape keys on `Body_Base` (`13,872` skin / `15,629` `Body_Base` / `16,440` all-mesh verts) | 2K ORM (`AO`+`Roughness`, `subsampling=0`) + 2K OpenGL `+Y` Normal + `512×256` Alpha Eyelashes |
| `sagatree-master-feminine-v1.vrm` | `8,386,980` B (8.00 MiB) | `f6986ab6325c8a24cd329863a6cadb553d2297f83a4bd1fe1f8822c8641d9e13` | 55 bones (21 VRM 1.0 humanoid mapped; eye-bone error `0.00 mm`) | 199 shape keys on `Body_Base` (`13,872` skin / `15,629` `Body_Base` / `17,773` all-mesh verts) | 2K ORM (`AO`+`Roughness`, `subsampling=0`) + 2K OpenGL `+Y` Normal + `512×256` Alpha Eyelashes + 2K AA-SDF Underwear |
| `sagatree-master-neutral-v1.vrm` | `8,375,132` B (7.99 MiB) | `bf62e0341168600e34183cfc5cbadd0d0748f02b0527693159506cf0ae302627` | 55 bones (21 VRM 1.0 humanoid mapped; eye-bone error `0.00 mm`) | 199 shape keys on `Body_Base` (`13,872` skin / `15,629` `Body_Base` / `17,751` all-mesh verts) | 2K ORM (`AO`+`Roughness`, `subsampling=0`) + 2K OpenGL `+Y` Normal + `512×256` Alpha Eyelashes + 2K AA-SDF Underwear |

## LiveAct & Gaze Contract
- `gazeMode: "bones"` (canonical `leftEye` / `rightEye` LookAt bones; 8 `eyeLook*` channels handled via bones, 44 unique non-`eyeLook*` ARKit channels bound across 46 VRM 1.0 expression entries: 2 preset `blinkLeft`/`blinkRight` mirroring `eyeBlinkLeft`/`eyeBlinkRight` + 44 custom).
- Face anchor sidecars (`*-face-anchors.json`) use `SagaTreeFaceAnchorsV1` targeting `Body_Base` primitive `0` (skin).

## Legacy Files
Historical `human-*-quality-20260921-m5/f5*` and `human-preview-lod-v1*` files were removed in Slice 1 (`chore/deep-clean-s1-legacy-avatars`); all active LiveAct checks and E2E specs validate the three CC-01/CC-04 master VRMs above.
