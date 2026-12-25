---
title: Character Creator (CC-01..03) & LiveAct Pipeline
updated: 2026-12-25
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
| Masculine | `public/assets/avatars/species/sagatree-master-masculine-v1.vrm` | 4.99 MB (`5,231,060` B) | 55 bones (21 VRM 1.0 humanoid mapped; 0.00 mm eye-bone error) | 113 (20 body bipolar + 26 face bipolar + `sd_age` + 6 species + 8 face presets + 52 ARKit) |
| Feminine | `public/assets/avatars/species/sagatree-master-feminine-v1.vrm` | 5.33 MB (`5,593,056` B) | same | same |
| Neutral | `public/assets/avatars/species/sagatree-master-neutral-v1.vrm` | 5.33 MB (`5,591,140` B) | same | same |

Sidecars per variant: `*.pack.json` and `*-face-anchors.json` (`SagaTreeFaceAnchorsV1`, targeting `Body_Base` primitive `0`).
Scripts: `scripts/blender/build-master-avatar.py`, `scripts/blender/pack-master-avatars.mjs`.
Supports 7 species and 23+1 bipolar morphs.

## Creator UX & Shaders (CC-02, PR `#1420`)
- Creator shaders, eye studio, lighting presets, idle poses, and face morph triangle (`src/app/character/avatar/AvatarFaceTrianglePicker.tsx`).
- Morph/style UI under `src/app/character/avatar/` (`AvatarMorphEditorPanels.tsx`, `AvatarCreatorStylePanels.tsx`, `AvatarStageControls.tsx`, `AvatarMtoonStyleToggle.tsx`).
- Related E2E: `e2e/cc-01-master-avatar-species-morphs.spec.ts`, `e2e/cc-02-creator-shaders-triangle-stage.spec.ts`.

## Modular CC0-1.0 GLBs (CC-03, PR `#1427`, `#1432`)

Total: **141 modular GLBs** (`27.28 MB` after `EXT_meshopt_compression`), **0 Meshy credits**.
Source: `public/assets/avatars/traits/PROVENANCE.md` + `public/assets/avatars/traits/manifest.json`.
Generators: `scripts/blender/build-avatar-content-pack.py`, `scripts/blender/compact-cc03-glbs.mjs`.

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
- **Legacy reference files:** `human-*-quality-20260921-m5/f5*` and `human-preview-lod-v1*` remain solely for `scripts/liveact-face-human-repro-check.mjs`.
