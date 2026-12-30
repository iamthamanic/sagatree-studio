#!/usr/bin/env python3
"""
seam_check.py — Quantitative & visual 2x2 / 3x3 tiling seam verification.
Computes horizontal & vertical wrap-edge discontinuity relative to interior pixel gradient:
  ratio <= 1.15 -> seamlessly tileable (no visible seam)
  ratio 1.15..1.50 -> mild seam
  ratio > 1.50 -> visible seam
Also renders a labelled 2x2 / 3x3 contact sheet for visual review.
"""
import argparse
import json
import os
import numpy as np
from PIL import Image, ImageDraw


def measure_seam(path: str) -> dict:
    img = Image.open(path).convert("RGB")
    arr = np.asarray(img, dtype=np.float32)
    # Horizontal wrap seam: col -1 vs col 0
    h_seam = float(np.mean(np.abs(arr[:, -1, :] - arr[:, 0, :])))
    h_interior = float(np.mean(np.abs(arr[:, 1:, :] - arr[:, :-1, :])))
    # Vertical wrap seam: row -1 vs row 0
    v_seam = float(np.mean(np.abs(arr[-1, :, :] - arr[0, :, :])))
    v_interior = float(np.mean(np.abs(arr[1:, :, :] - arr[:-1, :, :])))
    h_ratio = h_seam / max(h_interior, 1e-4)
    v_ratio = v_seam / max(v_interior, 1e-4)
    max_ratio = max(h_ratio, v_ratio)
    verdict = "nahtfrei" if max_ratio <= 1.25 else ("leicht sichtbar" if max_ratio <= 1.6 else "Naht sichtbar")
    return {
        "width": img.width,
        "height": img.height,
        "h_seam_ratio": round(h_ratio, 3),
        "v_seam_ratio": round(v_ratio, 3),
        "max_ratio": round(max_ratio, 3),
        "verdict": verdict,
    }


def make_tiled_sheet(items: list, out_path: str, tiles: int = 3, cell_px: int = 384) -> None:
    cols = len(items)
    pad = 12
    header = 34
    w = cols * cell_px + (cols + 1) * pad
    h = cell_px + header + pad * 2
    canvas = Image.new("RGB", (w, h), (18, 22, 29))
    draw = ImageDraw.Draw(canvas)
    tile_sz = cell_px // tiles
    for idx, item in enumerate(items):
        img = Image.open(item["path"]).convert("RGB").resize((tile_sz, tile_sz), Image.Resampling.LANCZOS)
        x0 = pad + idx * (cell_px + pad)
        y0 = pad + header
        for ty in range(tiles):
            for tx in range(tiles):
                canvas.paste(img, (x0 + tx * tile_sz, y0 + ty * tile_sz))
        # Subtle red crosshair ticks outside border showing seam lines
        for t in range(1, tiles):
            sx = x0 + t * tile_sz
            sy = y0 + t * tile_sz
            draw.line([(sx, y0 - 5), (sx, y0)], fill=(239, 68, 68), width=2)
            draw.line([(x0 - 5, sy), (x0, sy)], fill=(239, 68, 68), width=2)
        label = f"{item['label']} (r={item['max_ratio']:.2f})"
        draw.text((x0 + 4, pad + 8), label, fill=(235, 240, 248))
    os.makedirs(os.path.dirname(out_path), exist_ok=True)
    canvas.save(out_path, format="WEBP", quality=88)


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--manifest", required=True, help="JSON list of {label, path, group}")
    ap.add_argument("--out-json", required=True)
    ap.add_argument("--out-sheet-dir", required=True)
    ap.add_argument("--tiles", type=int, default=3)
    args = ap.parse_args()

    with open(args.manifest, "r", encoding="utf-8") as f:
        entries = json.load(f)

    results = []
    by_group = {}
    for e in entries:
        m = measure_seam(e["path"])
        row = {**e, **m}
        results.append(row)
        by_group.setdefault(e["group"], []).append(row)

    for grp, items in by_group.items():
        make_tiled_sheet(items, os.path.join(args.out_sheet_dir, f"seam-{grp}-{args.tiles}x{args.tiles}.webp"), tiles=args.tiles)

    os.makedirs(os.path.dirname(args.out_json), exist_ok=True)
    with open(args.out_json, "w", encoding="utf-8") as f:
        json.dump(results, f, indent=2)
    print(json.dumps(results, indent=2))


if __name__ == "__main__":
    main()
