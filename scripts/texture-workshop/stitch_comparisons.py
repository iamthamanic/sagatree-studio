#!/usr/bin/env python3
"""
stitch_comparisons.py — Stitches side-by-side Terra Cona screenshots for #1522 report.
"""
import argparse
import json
import os
from PIL import Image, ImageDraw


def stitch_row(items: list, title: str, out_path: str, cell_w: int = 440, cell_h: int = 275) -> None:
    if not items:
        return
    cols = len(items)
    pad = 10
    top_h = 34
    label_h = 26
    w = cols * cell_w + (cols + 1) * pad
    h = top_h + label_h + cell_h + pad * 2
    canvas = Image.new("RGB", (w, h), (15, 19, 26))
    draw = ImageDraw.Draw(canvas)
    draw.text((pad, 9), title, fill=(241, 245, 249))
    for i, item in enumerate(items):
        x0 = pad + i * (cell_w + pad)
        y0 = top_h + label_h
        draw.text((x0 + 2, top_h + 4), item["label"], fill=(203, 213, 225))
        if os.path.exists(item["path"]):
            im = Image.open(item["path"]).convert("RGB").resize((cell_w, cell_h), Image.Resampling.LANCZOS)
            canvas.paste(im, (x0, y0))
        else:
            draw.rectangle([x0, y0, x0 + cell_w, y0 + cell_h], outline=(239, 68, 68), width=2)
            draw.text((x0 + 10, y0 + 10), "missing", fill=(239, 68, 68))
    os.makedirs(os.path.dirname(out_path), exist_ok=True)
    canvas.save(out_path, format="WEBP", quality=86)


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--results-json", required=True)
    ap.add_argument("--out-dir", required=True)
    args = ap.parse_args()

    with open(args.results_json, "r", encoding="utf-8") as f:
        data = json.load(f)

    by_variant = {v["variantId"]: v for v in data["variants"]}
    sheets = [
        ("compare-cobble-closeup.webp", "Pflaster (Walhaven) – Nahzoom (Qualität: high)", "cobble_closeup", [
            ("A_today_512_webp", "A: Heute 512 WebP"),
            ("B_polyhaven_1k_webp", "B: Poly Haven 1k WebP"),
            ("C_mapsynth_1k_webp", "C: MapSynth 1k WebP"),
            ("C_mapsynth_1k_ktx2", "C: MapSynth 1k KTX2"),
        ]),
        ("compare-cobble-medium.webp", "Pflaster (Walhaven) – Mittlere Kamera (Qualität: high)", "cobble_medium", [
            ("A_today_512_webp", "A: Heute 512 WebP"),
            ("B_polyhaven_1k_webp", "B: Poly Haven 1k WebP"),
            ("C_mapsynth_1k_webp", "C: MapSynth 1k WebP"),
            ("C_mapsynth_2k_webp", "C: MapSynth 2k WebP"),
        ]),
        ("compare-rock-closeup.webp", "Fels (Fusai-Vulkan) – Nahzoom inkl. Schwarzer Stein (Qualität: high)", "rock_closeup", [
            ("A_today_512_webp", "A: Heute 512 WebP"),
            ("B_polyhaven_1k_webp", "B: Poly Haven 1k WebP"),
            ("C_mapsynth_1k_webp", "C: MapSynth 1k WebP"),
            ("C_blackstone_1k_webp", "C+: Schwarzer Stein 1k"),
        ]),
        ("compare-forest-closeup.webp", "Waldboden – Nahzoom (Qualität: high)", "forest_closeup", [
            ("A_today_512_webp", "A: Heute 512 WebP"),
            ("B_polyhaven_1k_webp", "B: Poly Haven 1k WebP"),
            ("C_mapsynth_1k_webp", "C: MapSynth 1k WebP"),
            ("C_mapsynth_2k_webp", "C: MapSynth 2k WebP"),
        ]),
    ]
    created = []
    for filename, title, view_id, cols in sheets:
        items = []
        for vid, lbl in cols:
            v = by_variant.get(vid)
            shot = v["views"].get(view_id, {}).get("screenshot") if v else None
            if shot:
                items.append({"label": lbl, "path": shot})
        if items:
            out_p = os.path.join(args.out_dir, filename)
            stitch_row(items, title, out_p)
            created.append(out_p)
    print(json.dumps({"created": created}, indent=2))


if __name__ == "__main__":
    main()
