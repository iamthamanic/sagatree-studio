# SagaTree Master Avatar Assets — Provenance (CC-01)

All `sagatree-master-*-v1.{vrm,pack.json}` and `sagatree-master-*-v1-face-anchors.json` files in this directory are generated **100% locally with 0 Meshy credits** from **CC0-1.0** MPFB2 (MakeHuman Community) base mesh & morph targets via Blender `5.0.1`.

## License
- **License:** `CC0-1.0` (Public Domain Dedication)
- **Origin mesh & morph targets:** MakeHuman / MPFB2 (`bl_ext.blender_org.mpfb` `2.0.14`, build `20260225`, `base.obj` + `data/targets/`)
- **Additional geometry:** `Underwear_Base` athletic base shell + `Orc_Tusks` sculpted lower canines authored directly in `scripts/blender/build-master-avatar.py` (CC0-1.0)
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
| File | Size | SHA-256 | Skeleton | Morph Targets |
|------|------|---------|----------|---------------|
| `sagatree-master-masculine-v1.vrm` | `5,080,752` B (4.85 MiB) | `c7a9455e3cf8846b17f96f875d374d018a43335d28aa36d8c7180088e90a689a` | 55 bones (21 VRM 1.0 humanoid mapped; eye-bone error `0.00 mm`) | 113 shape keys on `Body_Base` (20 body bipolar + 26 face bipolar + `sd_age` + 6 species + 8 face presets + 52 ARKit) |
| `sagatree-master-feminine-v1.vrm` | `5,448,716` B (5.20 MiB) | `4c4a66d26e9149860401d105bae98ada400ee914891ec6cf5aa55ec29ccffe98` | 55 bones (21 VRM 1.0 humanoid mapped; eye-bone error `0.00 mm`) | 113 shape keys on `Body_Base` (20 body bipolar + 26 face bipolar + `sd_age` + 6 species + 8 face presets + 52 ARKit) |
| `sagatree-master-neutral-v1.vrm` | `5,443,452` B (5.19 MiB) | `e57e5740bf49c59a60b1f7583d8bbce9027d23590ae31483f80ec0f5829be21a` | 55 bones (21 VRM 1.0 humanoid mapped; eye-bone error `0.00 mm`) | 113 shape keys on `Body_Base` (20 body bipolar + 26 face bipolar + `sd_age` + 6 species + 8 face presets + 52 ARKit) |

## LiveAct & Gaze Contract
- `gazeMode: "bones"` (canonical `leftEye` / `rightEye` LookAt bones; 8 `eyeLook*` channels handled via bones, 44 remaining ARKit channels bound as VRM 1.0 expressions: `blinkLeft`/`blinkRight` preset + 44 custom).
- Face anchor sidecars (`*-face-anchors.json`) use `SagaTreeFaceAnchorsV1` targeting `Body_Base` primitive `0` (skin).

## Legacy Files
Historical `human-*-quality-20260921-m5/f5*` and `human-preview-lod-v1*` files were removed in Slice 1 (`chore/deep-clean-s1-legacy-avatars`); all active LiveAct checks and E2E specs validate the three CC-01 master VRMs above.
