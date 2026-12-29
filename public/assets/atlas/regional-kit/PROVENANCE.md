# Regional Modular Architecture Kit — Provenance (CC0-1.0)

- **Origin:** 100% procedurally modeled and rendered locally in **Blender 5.0.1** by `scripts/blender/build-regional-city-houses.py` (0 Meshy credits, 0 external stock textures or meshes).
- **License:** **CC0-1.0** Public Domain Dedication — free to copy, modify, redistribute, and use commercially or non-commercially without attribution.
- **Contents (20 modules, 5 regional families × 4):**
  - `game/<id>.glb` — Detailed multi-material Principled BSDF architectural modules (`Y`-up, ground at `Y = 0.0`).
  - `lod1/<id>.glb` — Simplified architectural silhouettes omitting fine trim, windows, balconies, columns, and chimneys.
  - `thumbs/<id>.webp` — 192×192 Cycles studio thumbnails converted via `cwebp`.
  - `manifest.json` — Deterministic triangle counts and byte sizes.
- **Regenerate:**
  ```bash
  /Applications/Blender.app/Contents/MacOS/Blender --background \
    --python scripts/blender/build-regional-city-houses.py -- \
    --out public/assets/atlas/regional-kit
  for f in public/assets/atlas/regional-kit/thumbs/*.png; do
    cwebp -quiet -q 86 -resize 192 192 "$f" -o "${f%.png}.webp" && rm -f "$f"
  done
  ```
