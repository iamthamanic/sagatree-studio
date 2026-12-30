#!/usr/bin/env python3
"""stitch_comparisons.py — Stitches side-by-side Terra Cona screenshots for #1522 report."""
import argparse
import json
import os
from PIL import Image, ImageDraw, ImageFont


def font(size):
    for candidate in [
        "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
        "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf",
        "/System/Library/Fonts/Supplemental/Arial Unicode.ttf",
        "/System/Library/Fonts/Supplemental/Arial.ttf",
        "/System/Library/Fonts/Helvetica.ttc",
    ]:
        if os.path.exists(candidate):
            try:
                return ImageFont.truetype(candidate, size)
            except OSError:
                pass
    try:
        return ImageFont.load_default(size=size)
    except TypeError:
        return ImageFont.load_default()


def stitch_row(items: list, title: str, out_path: str, cell_w: int = 720) -> None:
    if not items:
        return
    cols = min(2, len(items))
    rows = (len(items) + cols - 1) // cols
    pad = 12
    top_h = 44
    label_h = 32
    first = next((i for i in items if os.path.exists(i["path"])), None)

    def load(p):
        im = Image.open(p).convert("RGB")
        w, h = im.size
        # The benchmark runs at 1280x800; crop away the application sidebars.
        if (w, h) == (1280, 800):
            im = im.crop((144, 0, 1280, 800))
            # Keep the whole map area, including top and bottom overlays.
        return im

    if first:
        fw, fh = load(first["path"]).size
    else:
        fw, fh = 16, 10
    cell_h = round(cell_w * fh / fw)
    w = cols * cell_w + (cols + 1) * pad
    h = top_h + rows * (label_h + cell_h + pad) + pad
    canvas = Image.new("RGB", (w, h), (15, 19, 26))
    draw = ImageDraw.Draw(canvas)
    draw.text((pad, 10), title, fill=(241, 245, 249), font=font(24))
    for i, item in enumerate(items):
        x0 = pad + (i % cols) * (cell_w + pad)
        y0 = top_h + (i // cols) * (label_h + cell_h + pad)
        draw.text((x0 + 2, y0), item["label"], fill=(226, 232, 240), font=font(21))
        y = y0 + label_h
        if os.path.exists(item["path"]):
            canvas.paste(load(item["path"]).resize((cell_w, cell_h), Image.Resampling.LANCZOS), (x0, y))
        else:
            draw.rectangle([x0, y, x0 + cell_w, y + cell_h], outline=(239, 68, 68), width=2)
            draw.text((x0 + 10, y + 10), "missing", fill=(239, 68, 68), font=font(21))
    os.makedirs(os.path.dirname(os.path.abspath(out_path)), exist_ok=True)
    canvas.save(out_path, format="WEBP", quality=82)


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--results-json", required=True)
    ap.add_argument("--out-dir", required=True)
    args = ap.parse_args()

    with open(args.results_json, "r", encoding="utf-8") as f:
        data = json.load(f)

    by_variant = {v["variantId"]: v for v in data["variants"]}
    materials = [("cobble", "Pflaster (Walhaven)"), ("rock", "Fels (Fusai-Vulkan)"), ("forest", "Waldboden")]
    cameras = [("closeup", "Nahzoom"), ("medium", "Mittlere Kamera")]
    created = []
    for material, material_label in materials:
        for camera, camera_label in cameras:
            view_id = f"{material}_{camera}"
            groups = [
                ("", "1k", [
                    ("A_today_512_webp", "A: Heute 512 WebP"),
                    ("B_polyhaven_1k_webp", "B: Poly Haven 1k WebP"),
                    ("C_mapsynth_1k_webp", "C: MapSynth 1k WebP"),
                    ("C_mapsynth_1k_ktx2", "C: MapSynth 1k KTX2"),
                ]),
                ("-2k", "2k", [
                    ("A_today_512_webp", "A: Heute 512 WebP"),
                    ("B_polyhaven_2k_webp", "B: Poly Haven 2k WebP"),
                    ("C_mapsynth_2k_webp", "C: MapSynth 2k WebP"),
                    ("C_mapsynth_2k_ktx2", "C: MapSynth 2k KTX2"),
                ]),
            ]
            if material == "rock":
                groups.append(("-black", "Schwarzer Stein", [
                    ("C_mapsynth_1k_webp", "C: MapSynth 1k WebP"),
                    ("C_blackstone_1k_webp", "C+: Schwarzer Stein 1k WebP"),
                    ("C_blackstone_2k_webp", "C+: Schwarzer Stein 2k WebP"),
                    ("C_blackstone_1k_ktx2", "C+: Schwarzer Stein 1k KTX2"),
                ]))
            for suffix, group_label, columns in groups:
                items = []
                for vid, lbl in columns:
                    v = by_variant.get(vid)
                    shot = v["views"].get(view_id, {}).get("screenshot") if v else None
                    if shot:
                        items.append({"label": lbl, "path": shot})
                if items:
                    out_p = os.path.join(args.out_dir, f"compare-{material}{suffix}-{camera}.webp")
                    title = f"{material_label} – {camera_label} – {group_label} (Qualität: high)"
                    stitch_row(items, title, out_p)
                    created.append(out_p)
    print(json.dumps({"created": created}, indent=2))


if __name__ == "__main__":
    main()
