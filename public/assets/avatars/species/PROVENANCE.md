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
| `sagatree-master-masculine-v1.vrm` | `5,231,060` B (4.99 MB) | `7de4c0a3119eeb7da7d20c26d854585c76962b987373f08f506261b81afe6bf1` | 55 bones (21 VRM 1.0 humanoid mapped; eye-bone error `0.00 mm`) | 113 shape keys on `Body_Base` (20 body bipolar + 26 face bipolar + `sd_age` + 6 species + 8 face presets + 52 ARKit) |
| `sagatree-master-feminine-v1.vrm` | `5,593,056` B (5.33 MB) | `a8b7559b3d9588c7ca89f614e5dbed6646dd5e58501513472d70a325e543e6da` | 55 bones (21 VRM 1.0 humanoid mapped; eye-bone error `0.00 mm`) | 113 shape keys on `Body_Base` (20 body bipolar + 26 face bipolar + `sd_age` + 6 species + 8 face presets + 52 ARKit) |
| `sagatree-master-neutral-v1.vrm` | `5,591,140` B (5.33 MB) | `59b54e27e6bf5904e1502c93d7ba5da9207639022f017c33ad2810387f0348b5` | 55 bones (21 VRM 1.0 humanoid mapped; eye-bone error `0.00 mm`) | 113 shape keys on `Body_Base` (20 body bipolar + 26 face bipolar + `sd_age` + 6 species + 8 face presets + 52 ARKit) |

## LiveAct & Gaze Contract
- `gazeMode: "bones"` (canonical `leftEye` / `rightEye` LookAt bones; 8 `eyeLook*` channels handled via bones, 44 remaining ARKit channels bound as VRM 1.0 expressions: `blinkLeft`/`blinkRight` preset + 44 custom).
- Face anchor sidecars (`*-face-anchors.json`) use `SagaTreeFaceAnchorsV1` targeting `Body_Base` primitive `0` (skin).

## Legacy Files
Historical `human-*-quality-20260921-m5/f5*` and `human-preview-lod-v1*` files remain on disk solely for historical LiveAct regression scripts (`scripts/liveact-face-human-repro-check.mjs`).
