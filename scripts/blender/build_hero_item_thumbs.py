#!/usr/bin/env python3
"""
build_hero_item_thumbs.py — Export 27 tight-cropped 256×256 transparent WebP thumbnails
for all CC-11 hero modular clothing/armor pieces (20), weapons/items (6), and traveler-backpack (1).

Uses Blender's bundled bpy image loader + numpy + cwebp (zero external pip packages, 0 Meshy credits).
Outputs directly to `public/assets/items/heroes/<slug>.webp`.

Usage:
  /Applications/Blender.app/Contents/MacOS/Blender --background --python \
    scripts/blender/build_hero_item_thumbs.py
"""
from __future__ import annotations

import os
import subprocess
import sys
import tempfile
from pathlib import Path
from typing import Dict, Tuple

import bpy
import numpy as np

BRAIN_SCRATCH = Path(
    os.environ.get(
        "SAGATREE_SCRATCH_DIR",
        "/Users/halteverbotsocialmacpro/.gemini/antigravity/brain/"
        "c014bff3-c177-49c7-b3e8-08de1e4bb9e9/scratch",
    )
)
MIRA_DIR = BRAIN_SCRATCH / "meshy-mira-modular"
PARTY_DIR = BRAIN_SCRATCH / "meshy-party-modular"

THUMB_SOURCES: Dict[str, Path] = {
    # 20 modular clothing/armor pieces
    "mira-corset-top": MIRA_DIR / "mira-corset-top-preview.png",
    "mira-petrol-coat": MIRA_DIR / "mira-petrol-coat-preview.png",
    "mira-belt": MIRA_DIR / "mira-belt-preview.png",
    "mira-trousers-beltless": MIRA_DIR / "mira-trousers-beltless-preview.png",
    "mira-trousers": MIRA_DIR / "mira-trousers-preview.png",
    "mira-boots": MIRA_DIR / "mira-boots-preview.png",
    "oren-shirt": PARTY_DIR / "oren-shirt-preview.png",
    "oren-brigandine": PARTY_DIR / "oren-brigandine-preview.png",
    "oren-gloves": PARTY_DIR / "oren-gloves-preview.png",
    "oren-trousers": PARTY_DIR / "oren-trousers-preview.png",
    "oren-boots": PARTY_DIR / "oren-boots-preview.png",
    "brenna-doublet": PARTY_DIR / "brenna-doublet-preview.png",
    "brenna-chestplate": PARTY_DIR / "brenna-chestplate-preview.png",
    "brenna-trousers": PARTY_DIR / "brenna-trousers-preview.png",
    "brenna-boots": PARTY_DIR / "brenna-boots-preview.png",
    "selino-tunic": PARTY_DIR / "selino-tunic-plain-preview.png",
    "selino-coat": PARTY_DIR / "selino-coat-preview.png",
    "selino-sash": PARTY_DIR / "selino-sash-preview.png",
    "selino-trousers": PARTY_DIR / "selino-trousers-preview.png",
    "selino-boots": PARTY_DIR / "selino-boots-preview.png",
    # 6 starter weapons/items + traveler-backpack
    "mira-dagger": PARTY_DIR / "mira-dagger-preview.png",
    "oren-shortsword": PARTY_DIR / "oren-shortsword-preview.png",
    "brenna-runehammer": PARTY_DIR / "brenna-runehammer-preview.png",
    "brenna-runegauntlet": PARTY_DIR / "brenna-runegauntlet-preview.png",
    "selino-amulet": PARTY_DIR / "selino-amulet-preview.png",
    "selino-satchel": PARTY_DIR / "selino-satchel-preview.png",
    "traveler-backpack": PARTY_DIR / "traveler-backpack-preview.png",
}


def load_rgba_topdown(src: Path) -> np.ndarray:
    img = bpy.data.images.load(str(src), check_existing=False)
    try:
        w, h = img.size[0], img.size[1]
        buf = np.empty(w * h * 4, dtype=np.float32)
        img.pixels.foreach_get(buf)
        return buf.reshape((h, w, 4))[::-1].copy()
    finally:
        bpy.data.images.remove(img)


def remove_flat_background_if_opaque(rgba: np.ndarray) -> np.ndarray:
    alpha = rgba[:, :, 3]
    if float((alpha < 0.90).mean()) > 0.05:
        return rgba
    h, w = rgba.shape[:2]
    corners = np.concatenate([
        rgba[:8, :8, :3].reshape(-1, 3),
        rgba[:8, w - 8 :, :3].reshape(-1, 3),
        rgba[h - 8 :, :8, :3].reshape(-1, 3),
        rgba[h - 8 :, w - 8 :, :3].reshape(-1, 3),
    ], axis=0)
    bg = np.median(corners, axis=0)
    dist = np.linalg.norm(rgba[:, :, :3] - bg[None, None, :], axis=2)
    # Soft feather matte strictly around border-connected background pixels (preserves interior whites/greys!).
    bg_seed = dist < 0.08
    visited = np.zeros((h, w), dtype=bool)
    stack = []
    for x in range(w):
        if bg_seed[0, x]:
            stack.append((0, x))
        if bg_seed[h - 1, x]:
            stack.append((h - 1, x))
    for y in range(h):
        if bg_seed[y, 0]:
            stack.append((y, 0))
        if bg_seed[y, w - 1]:
            stack.append((y, w - 1))
    while stack:
        cy, cx = stack.pop()
        if visited[cy, cx]:
            continue
        visited[cy, cx] = True
        for ny, nx in ((cy - 1, cx), (cy + 1, cx), (cy, cx - 1), (cy, cx + 1)):
            if 0 <= ny < h and 0 <= nx < w and not visited[ny, nx] and dist[ny, nx] < 0.11:
                stack.append((ny, nx))
    out = rgba.copy()
    out[visited, 3] = 0.0
    # Slight 1-pixel anti-alias feather on rim touching removed background
    pad_v = np.pad(visited, ((1, 1), (1, 1)), mode="constant", constant_values=False)
    adj_bg = (
        pad_v[:-2, 1:-1] | pad_v[2:, 1:-1] | pad_v[1:-1, :-2] | pad_v[1:-1, 2:]
    ) & (~visited)
    soft_edge = adj_bg & (dist < 0.18)
    out[soft_edge, 3] = np.clip((dist[soft_edge] - 0.08) / 0.10, 0.25, 1.0)
    return out


def tight_square_crop_and_resize(rgba: np.ndarray, out_size: int = 256, pad_frac: float = 0.08) -> np.ndarray:
    alpha = rgba[:, :, 3]
    ys, xs = np.where(alpha > 0.08)
    if len(xs) == 0:
        crop = rgba
    else:
        x0, x1 = int(xs.min()), int(xs.max()) + 1
        y0, y1 = int(ys.min()), int(ys.max()) + 1
        crop = rgba[y0:y1, x0:x1]
    ch, cw = crop.shape[:2]
    side = int(np.ceil(max(ch, cw) * (1.0 + 2.0 * pad_frac)))
    side = max(side, 16)
    canvas = np.zeros((side, side, 4), dtype=np.float32)
    oy = (side - ch) // 2
    ox = (side - cw) // 2
    canvas[oy : oy + ch, ox : ox + cw] = crop

    # Premultiplied bilinear area downscale avoids dark halos on transparent edges.
    src_h, src_w = canvas.shape[:2]
    premul = canvas.copy()
    premul[:, :, :3] *= premul[:, :, 3:4]
    y_coords = (np.arange(out_size, dtype=np.float32) + 0.5) * (src_h / out_size) - 0.5
    x_coords = (np.arange(out_size, dtype=np.float32) + 0.5) * (src_w / out_size) - 0.5
    y0 = np.clip(np.floor(y_coords).astype(np.int32), 0, src_h - 1)
    x0 = np.clip(np.floor(x_coords).astype(np.int32), 0, src_w - 1)
    y1 = np.clip(y0 + 1, 0, src_h - 1)
    x1 = np.clip(x0 + 1, 0, src_w - 1)
    fy = np.clip(y_coords - y0, 0.0, 1.0)[:, None, None]
    fx = np.clip(x_coords - x0, 0.0, 1.0)[None, :, None]
    top = premul[y0][:, x0] * (1.0 - fx) + premul[y0][:, x1] * fx
    bot = premul[y1][:, x0] * (1.0 - fx) + premul[y1][:, x1] * fx
    out_p = top * (1.0 - fy) + bot * fy
    out = np.zeros_like(out_p)
    out[:, :, 3] = np.clip(out_p[:, :, 3], 0.0, 1.0)
    nz = out[:, :, 3] > 1e-4
    out[nz, :3] = np.clip(out_p[nz, :3] / out[nz, 3:4], 0.0, 1.0)
    return out


def save_webp(rgba: np.ndarray, out_path: Path) -> int:
    out_path.parent.mkdir(parents=True, exist_ok=True)
    h, w = rgba.shape[:2]
    with tempfile.NamedTemporaryFile(suffix=".png", delete=False) as tf:
        tmp_png = Path(tf.name)
    try:
        img = bpy.data.images.new(tmp_png.name, width=w, height=h, alpha=True)
        try:
            img.colorspace_settings.name = "sRGB"
            img.pixels.foreach_set(np.ascontiguousarray(rgba[::-1].ravel(), dtype=np.float32))
            img.filepath_raw = str(tmp_png)
            img.file_format = "PNG"
            img.save()
        finally:
            if img.name in bpy.data.images:
                bpy.data.images.remove(img)
        subprocess.run(
            ["cwebp", "-quiet", "-q", "90", "-alpha_q", "95", str(tmp_png), "-o", str(out_path)],
            check=True,
        )
    finally:
        if tmp_png.exists():
            tmp_png.unlink()
    return out_path.stat().st_size


def main() -> None:
    out_dir = Path("public/assets/items/heroes").resolve()
    out_dir.mkdir(parents=True, exist_ok=True)
    total = 0
    for slug, src in THUMB_SOURCES.items():
        if not src.exists():
            raise FileNotFoundError(f"Missing preview PNG for {slug}: {src}")
        rgba = load_rgba_topdown(src)
        rgba = remove_flat_background_if_opaque(rgba)
        thumb = tight_square_crop_and_resize(rgba, out_size=256, pad_frac=0.08)
        sz = save_webp(thumb, out_dir / f"{slug}.webp")
        total += sz
        print(f"  [thumb] {slug}.webp ({sz / 1024:.1f} KiB)")
    print(f"[build_hero_item_thumbs] DONE — {len(THUMB_SOURCES)} thumbs, {total / 1024:.1f} KiB total -> {out_dir}")


if __name__ == "__main__":
    main()
