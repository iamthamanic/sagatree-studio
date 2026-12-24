# Auenwelt / Terra Cona public assets

- `terra-cona-world-map-v8-unlabeled.jpg` — finalized clean Terra Cona world surface.
- `terra-cona-world-map-final-labeled.jpg` — labeled reference (23 realms, 23 capitals, 15 geography names).
- `terra-cona-basemap.png` — overview fallback generated from the unlabeled v8 map.
- `terra-cona-3d/game/` + `terra-cona-3d/lod1/` — 54 Meshopt modular building/landmark GLBs.
- `terra-cona-thumbs/` — 54 static 192×192 WebP studio thumbnails (generated via `scripts/generate-terra-cona-thumbnails.mjs` from `terra-cona-3d/game/`).
- `terra-cona-tiles/` — **legacy Azgaar hi-res pack, local only**, gitignored. The v8 painted map no longer uses these tiles.

```bash
node scripts/auenwelt-link-terra-cona-tiles.mjs \
  --src "$HOME/Downloads/Terra Cona 2026-11-30-21-44"
```

Draufsicht loads tiles when zoomed in; overview PNG stays the fallback.
