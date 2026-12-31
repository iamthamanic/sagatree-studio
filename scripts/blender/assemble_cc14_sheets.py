#!/usr/bin/env python3
"""Assemble labeled CC-14 contact sheets from Blender EEVEE frame manifest via PIL."""
from __future__ import annotations

import json
from pathlib import Path
from PIL import Image, ImageDraw

MANIFEST = Path("/tmp/cc14-eevee-frames/manifest.json")


def build_sheet(spec: dict) -> None:
    cols = spec["cols"]
    tile = int(spec["tile"])
    label_w = int(spec["labelW"])
    rows = spec["rows"]
    hdr_h = 34
    sheet = Image.new("RGB", (label_w + len(cols) * tile, hdr_h + len(rows) * tile), (12, 16, 24))
    draw = ImageDraw.Draw(sheet)
    for ci, cl in enumerate(cols):
        draw.text((label_w + ci * tile + 14, 10), cl, fill=(219, 160, 56))
    for ri, row in enumerate(rows):
        y = hdr_h + ri * tile
        draw.text((10, y + tile // 2 - 22), row["label"], fill=(230, 236, 244))
        for ci, p in enumerate(row["paths"]):
            im = Image.open(p).convert("RGB").resize((tile, tile), Image.Resampling.LANCZOS)
            sheet.paste(im, (label_w + ci * tile, y))
        draw.line([(0, y), (sheet.size[0], y)], fill=(38, 50, 70), width=1)
    out = Path(spec["out"])
    out.parent.mkdir(parents=True, exist_ok=True)
    sheet.save(out, format="PNG")
    print(f"SAVED SHEET: {out} ({sheet.size[0]}x{sheet.size[1]})")


def main() -> None:
    data = json.loads(MANIFEST.read_text("utf-8"))
    build_sheet(data["ab"])
    build_sheet(data["hb"])


if __name__ == "__main__":
    main()
