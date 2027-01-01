# SagaTree Master Avatar Assets — Provenance (CC-01 / CC-04 / CC-07 / CC-07B / CC-08A / CC-08B)

All `sagatree-master-*-v1.{vrm,pack.json}` and `sagatree-master-*-v1-face-anchors.json` files in this directory are generated **100% locally with 0 Meshy credits** from **CC0-1.0** MPFB2 (MakeHuman Community) base mesh & morph targets via Blender `5.0.1` + host Python 3 Pillow.

## License
- **License:** `CC0-1.0` (Public Domain Dedication)
- **Origin mesh & morph targets:** MakeHuman / MPFB2 (`bl_ext.blender_org.mpfb` `2.0.14`, build `20260225`, `base.obj` + `data/targets/`) + Blender Studio `Human Base Meshes Bundle v1.0.0` (`CC0-1.0`, `https://download.blender.org/demo/bundles/bundles-3.6/human-base-meshes-bundle-v1.0.0.zip`, SHA-256 `46a912c0524072ac3b78c35d5d2471df7b8df102394a050ca8cd7184e3393648`, local build-cache only; facial-plane surface-projection delta transfer via `scripts/blender/stylized_base_transfer.py` — raw `.blend`/`.zip` never committed)
- **Additional geometry:** Opaque 3D `Underwear_Garment` athletic underwear shell (`scripts/blender/underwear_3d_builder.py`, replacing legacy 2D painted pixels; `512×512` cotton-jersey weave albedo + OpenGL `+Y` normal, zero alpha cutout, body/species shape-key parity) + `Orc_Tusks` sculpted lower canines authored directly in `scripts/blender/build-master-avatar.py` (CC0-1.0)
- **CC-04 PBR & Alpha Maps (100% local CC0-1.0):**
  - Baked 2K Cycles Ambient Occlusion (`CYCLES` CPU, `2048×2048`, `20` samples, `margin=8`) + exact triangle-rasterized zone roughness mask (`eyelids 0.34`, `T-zone 0.43`, `lips 0.42`, `cheeks/jaw 0.60`, `body/neck 0.64`; `eyelids_px=12,645` on masculine) packed into shared `metallicRoughnessTexture` / `occlusionTexture` ORM JPEG (`R=AO`, `G=Roughness`, `B=0`, `subsampling=0`).
  - Synthesized 2K macro (AO curvature) + micro-pore tangent-space OpenGL `+Y` normal map (`normalTexture`, validated `mean_b >= 200`, `|mean_r-128| <= 12`, `|mean_g-128| <= 12`, `corr_x=-4,953,447.0`, `corr_y=+4,232,072.0`).
  - Procedural `512×256` RGBA alpha-strand eyelashes (`sagatree-master-eyelashes.png`, upper band `helper-*-eyelashes-2` `v ∈ [0.52..0.98]`, lower band `helper-*-eyelashes-1` `v ∈ [0.02..0.46]`, enforced `alphaMode: "MASK"`, `alphaCutoff: 0.35`, `doubleSided: true`).
  - Vertex-order-safe anatomical `Basis` micro-target calibration (eye fold/depth, cheekbones, jawline, nose bridge/alae, philtrum, cupids bow, dimples, ear tuck) preserving vertex count/order, `217` shape keys (`75×2` bipolar incl. 9 CC-07B muscles + `sd_age` + `6` species + `8` face presets + `52` ARKit), `55` bones, and `0.00 mm` eye-bone error.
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
| `sagatree-master-masculine-v1.vrm` | `8,628,296` B (8.23 MiB) | `a654f857c7bb9ec448a2970704959cbfadfd0432fca3c594245fc6a296bbbcf7` | 55 bones (21 VRM 1.0 humanoid mapped; eye-bone error `0.00 mm`) | 217 shape keys on `Body_Base` (`75×2` bipolar incl. 9 CC-07B muscles + `sd_age` + 6 species + 8 presets + 52 ARKit; `677` opaque 3D underwear verts) | 2K ORM + 2K OpenGL `+Y` Normal + `512×256` Alpha Eyelashes + Opaque 3D Cotton-Jersey Underwear + 6 CC-08B muscle maps |
| `sagatree-master-feminine-v1.vrm` | `9,327,348` B (8.89 MiB) | `22305639e11b08a2f5858851d2d58a538d1fc88dc1c14a7d18c5d2bc7f993427` | 55 bones (21 VRM 1.0 humanoid mapped; eye-bone error `0.00 mm`) | 217 shape keys on `Body_Base` (`75×2` bipolar incl. 9 CC-07B muscles + `sd_age` + 6 species + 8 presets + 52 ARKit; `1,717` opaque 3D underwear verts, stacked-extreme bra clearance `8.49 mm`) | 2K ORM + 2K OpenGL `+Y` Normal + `512×256` Alpha Eyelashes + Opaque 3D Cotton-Jersey Underwear + 6 CC-08B muscle maps |
| `sagatree-master-neutral-v1.vrm` | `9,328,780` B (8.90 MiB) | `9663618a83a57b11d4d95c8ab8c362daa62731129d5760150899ef911c6c1c6b` | 55 bones (21 VRM 1.0 humanoid mapped; eye-bone error `0.00 mm`) | 217 shape keys on `Body_Base` (`75×2` bipolar incl. 9 CC-07B muscles + `sd_age` + 6 species + 8 presets + 52 ARKit; `1,723` opaque 3D underwear verts, stacked-extreme bra clearance `8.44 mm`) | 2K ORM + 2K OpenGL `+Y` Normal + `512×256` Alpha Eyelashes + Opaque 3D Cotton-Jersey Underwear + 6 CC-08B muscle maps |

### CC-07B / CC-08B Per-Part Muscle Relief Maps (`muscle-maps/`, `CC0-1.0`, `0` Meshy credits)
18 rig-anchored 3D-to-UV rasterized maps compiled via `scripts/blender/anatomy_muscle_sculpt.py` + `scripts/blender/prepare-master-textures.py --muscle-mode` (`sagatree-master-{masculine,feminine,neutral}-muscle-{normal.jpg,ao.jpg,mask-a.png,mask-b.png,mask-c.png,mask-back.png}`): per-pixel interpolated heightfield -> `1024×1024` OpenGL `+Y` tangent normal (`mean_b >= 252`), `1024×1024` anatomical crease AO, opaque `512×512` RGB `mask-a` (`R=chest, G=abs, B=shoulder`), opaque `512×512` RGB `mask-b` (`R=forearm, G=thigh, B=calf`), opaque `512×512` RGB `mask-c` (`R=back, G=upperArm, B=glute` — split shoulder vs upper-arm + dedicated glute channel in CC-08B), plus `256×256` grayscale `mask-back.png` mirrored from `mask-c.R` for backward compatibility.

### CC-09A Body Rune Tattoo Maps (`tattoo-maps/`, `CC0-1.0`, `0` Meshy credits)
- `tattoo-maps/dwarven-arms-neck-mask.png` (`1024×1024` lossless PNG, `CC0-1.0`): procedurally projected via `scripts/blender/bake_body_tattoo_maps.py` directly from `sagatree-master-feminine-v1.vrm` neck, upper-arm, and forearm bone frames onto `Body_Base` Skin UV space with 4 px seam dilation (symmetrical geometric dwarven chevron & diamond rune bands for Brenna Steelsong; live color/opacity composited via `AvatarBodyTattooCache`).

## LiveAct & Gaze Contract
- `gazeMode: "bones"` (canonical `leftEye` / `rightEye` LookAt bones; 8 `eyeLook*` channels handled via bones, 44 unique non-`eyeLook*` ARKit channels bound across 46 VRM 1.0 expression entries: 2 preset `blinkLeft`/`blinkRight` mirroring `eyeBlinkLeft`/`eyeBlinkRight` + 44 custom).
- Face anchor sidecars (`*-face-anchors.json`) use `SagaTreeFaceAnchorsV1` targeting `Body_Base` primitive `0` (skin).

## Legacy Files
Historical `human-*-quality-20260921-m5/f5*` and `human-preview-lod-v1*` files were removed in Slice 1 (`chore/deep-clean-s1-legacy-avatars`); all active LiveAct checks and E2E specs validate the three CC-01/CC-04 master VRMs above.
