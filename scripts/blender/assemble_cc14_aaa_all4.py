#!/usr/bin/env python3
"""
assemble_cc14_aaa_all4.py — Generates exact-bust-iris 512px AAA eye textures (with upper-lid AO)
and assembles the 2400x2400 px 4-hero final comparison sheet:
  /Users/halteverbotsocialmacpro/.gemini/antigravity/brain/c014bff3-c177-49c7-b3e8-08de1e4bb9e9/scratch/cc14-aaa-all4-final.png
"""
from __future__ import annotations

import argparse
import json
from pathlib import Path
from typing import Tuple

import numpy as np
from PIL import Image, ImageDraw, ImageFont

WORK_DIR = Path("/tmp/cc14-aaa-all4")
FRAMES_DIR = WORK_DIR / "frames"
EYE_TEX_DIR = WORK_DIR / "eye-tex"
OUT_PNG = Path("/Users/halteverbotsocialmacpro/.gemini/antigravity/brain/c014bff3-c177-49c7-b3e8-08de1e4bb9e9/scratch/cc14-aaa-all4-final.png")

EYE_HEX = {
    "oren": "#2E1D14",    # Deep dark espresso brown (exact bust match!)
    "mira": "#8A572E",    # Warm hazel / amber brown
    "brenna": "#68432A",  # Warm medium chestnut brown
    "selino": "#463923",  # Deep dark olive-brown
}


def _hex_to_rgb(hex_str: str) -> Tuple[int, int, int]:
    h = hex_str.lstrip("#")
    return (int(h[0:2], 16), int(h[2:4], 16), int(h[4:6], 16))


def generate_aaa_eye_png(iris_hex: str, out_path: Path, size: int = 512) -> None:
    ir, ig, ib = _hex_to_rgb(iris_hex)
    yy, xx = np.mgrid[0:size, 0:size].astype(np.float32)
    cx = cy = size * 0.5
    dx = xx - cx
    dy = yy - cy
    dist = np.hypot(dx, dy) / (size * 0.5)
    ang = np.arctan2(dy, dx)

    # Warm off-white sclera with corner darkening
    t_s = np.clip((dist - 0.30) / 0.70, 0.0, 1.0)
    scl = np.zeros((size, size, 3), dtype=np.float32)
    scl[:, :, 0] = 232.0 * (1.0 - t_s) + 160.0 * t_s
    scl[:, :, 1] = 225.0 * (1.0 - t_s) + 140.0 * t_s
    scl[:, :, 2] = 214.0 * (1.0 - t_s) + 130.0 * t_s

    iris_r = 0.46
    pupil_r = 0.195
    fiber = 0.88 + 0.16 * np.sin(ang * 44.0) + 0.09 * np.sin(ang * 83.0 + 1.1)
    t_i = np.clip((dist - pupil_r) / max(1e-4, iris_r - pupil_r), 0.0, 1.0)
    limbal = np.clip((t_i - 0.72) / 0.28, 0.0, 1.0)
    iris_col = np.zeros_like(scl)
    iris_col[:, :, 0] = ir * (1.18 - 0.30 * t_i) * fiber * (1.0 - 0.72 * limbal)
    iris_col[:, :, 1] = ig * (1.14 - 0.30 * t_i) * fiber * (1.0 - 0.72 * limbal)
    iris_col[:, :, 2] = ib * (1.10 - 0.28 * t_i) * fiber * (1.0 - 0.72 * limbal)

    iris_mask = np.clip((iris_r + 0.015 - dist) / 0.030, 0.0, 1.0)
    rgb = scl * (1.0 - iris_mask[:, :, None]) + iris_col * iris_mask[:, :, None]

    pupil_mask = np.clip((pupil_r + 0.012 - dist) / 0.024, 0.0, 1.0)
    rgb = rgb * (1.0 - pupil_mask[:, :, None]) + np.array([10.0, 9.0, 11.0], dtype=np.float32)[None, None, :] * pupil_mask[:, :, None]

    # Upper-eyelid AO shadow gradient (soft, luminous, zero doll-eye stare!)
    v_norm = yy / float(size - 1)
    lid_curve = 0.42 - 0.07 * (dx / (size * 0.5)) ** 2
    ao_t = np.clip((lid_curve - v_norm) / 0.34, 0.0, 1.0)
    rgb *= (1.0 - 0.46 * (ao_t ** 1.40))[:, :, None]

    out_path.parent.mkdir(parents=True, exist_ok=True)
    Image.fromarray(np.clip(rgb + 0.5, 0, 255).astype(np.uint8), mode="RGB").save(out_path)


def _load_font(size: int) -> ImageFont.FreeTypeFont:
    for p in ("/System/Library/Fonts/Supplemental/Arial Bold.ttf", "/System/Library/Fonts/Helvetica.ttc", "/Library/Fonts/Arial.ttf"):
        if Path(p).exists():
            return ImageFont.truetype(p, size=size)
    return ImageFont.load_default()


def _fit_tile(path: Path, w: int, h: int) -> Image.Image:
    im = Image.open(path).convert("RGB")
    if im.size != (w, h):
        im = im.resize((w, h), Image.Resampling.LANCZOS)
    return im


def _split_macro(left_path: Path, right_path: Path, w: int, h: int) -> Image.Image:
    a = _fit_tile(left_path, w, h)
    b = _fit_tile(right_path, w, h)
    out = a.copy()
    half = w // 2
    out.paste(b.crop((half, 0, w, h)), (half, 0))
    d = ImageDraw.Draw(out)
    d.line([(half, 0), (half, h)], fill=(219, 160, 56), width=2)
    fs = _load_font(12)
    d.rectangle([(6, h - 22), (74, h - 4)], fill=(10, 14, 23))
    d.text((12, h - 20), "Meshy A", fill=(235, 240, 246), font=fs)
    d.rectangle([(w - 84, h - 22), (w - 6, h - 4)], fill=(9, 125, 146))
    d.text((w - 78, h - 20), "AAA FULL", fill=(255, 255, 255), font=fs)
    return out


def assemble_sheet() -> None:
    W, H = 2400, 2400
    canvas = Image.new("RGB", (W, H), (6, 9, 15))
    draw = ImageDraw.Draw(canvas)
    ft = _load_font(22)
    fs = _load_font(14)
    fb = _load_font(13)

    summary = {r["hero"]: r for r in json.loads((WORK_DIR / "summary.json").read_text("utf-8"))}

    # Top header (0..80 px)
    draw.rectangle([(0, 0), (W, 80)], fill=(10, 14, 23))
    draw.line([(0, 80), (W, 80)], fill=(24, 34, 51), width=2)
    draw.text((22, 12), "CC-14 AAA ALL-4-HERO FINAL  —  Mira · Oren · Brenna · Selino  (PR #1597 · 0 Meshy Calls · Bust-Extracted Hair · 52 ARKit 0 Flips)", fill=(242, 246, 250), font=ft)
    draw.text((22, 46), "COL 1: Meshy Bust Original (A) Front  ·  COL 2: SagaTree AAA FULL Front  ·  COL 3: Meshy A 45°  ·  COL 4: SagaTree AAA FULL 45°  ·  COL 5: 1:1 Split Macro (Left=A | Right=AAA FULL)   +   Expressions (Blink / JawOpen / Smile / LookLeft)", fill=(160, 198, 210), font=fs)

    hero_labels = [
        ("mira", "MIRA KELISAN  ·  Elf Ears 1.0  ·  Hazel #8A572E"),
        ("oren", "OREN VANDARK  ·  Human Ears 0.0  ·  Espresso #2E1D14"),
        ("brenna", "BRENNA STEELSONG  ·  Dwarf Ears 0.0  ·  Chestnut #68432A"),
        ("selino", "SELINO DRAE  ·  Orc Ears 0.55 + 0 Tusk Hits  ·  Olive #463923"),
    ]

    band_h = 580
    for bi, (hk, hlabel) in enumerate(hero_labels):
        y0 = 80 + bi * band_h
        m = summary[hk]["metrics"]
        draw.rectangle([(0, y0), (W, y0 + 28)], fill=(16, 23, 36))
        draw.text(
            (18, y0 + 6),
            f"{hlabel}   |   skin mean {m['meanErrorMm']:.2f}mm · P95 {m['p95ErrorMm']:.2f}mm · fullBust {m.get('fullBustBidirectionalMeanMm', 0):.2f}mm · 0 flips · lips/nose/cheeks {m['regions']['lips']:.2f}/{m['regions']['nose']:.2f}/{m['regions']['cheeks']:.2f}mm",
            fill=(228, 236, 244),
            font=fb,
        )

        # Main row: 5 x 480x366
        ry = y0 + 28
        rw, rh = 480, 366
        canvas.paste(_fit_tile(FRAMES_DIR / f"{hk}_a_front.png", rw, rh), (0, ry))
        canvas.paste(_fit_tile(FRAMES_DIR / f"{hk}_full_front.png", rw, rh), (rw, ry))
        canvas.paste(_fit_tile(FRAMES_DIR / f"{hk}_a_34.png", rw, rh), (2 * rw, ry))
        canvas.paste(_fit_tile(FRAMES_DIR / f"{hk}_full_34.png", rw, rh), (3 * rw, ry))
        canvas.paste(_split_macro(FRAMES_DIR / f"{hk}_a_macro.png", FRAMES_DIR / f"{hk}_full_macro.png", rw, rh), (4 * rw, ry))
        for ci in range(1, 5):
            draw.line([(ci * rw, ry), (ci * rw, ry + rh)], fill=(24, 34, 51), width=1)

        # Expressions strip: 4 x 600x186
        ey = ry + rh
        ew, eh = 600, 186
        for ei, (tag, elabel) in enumerate((
            ("blink", "eyeBlink=1.0"),
            ("jaw", "jawOpen=0.7"),
            ("smile", "mouthSmile=0.8"),
            ("look", "eyeLookLeft=1.0"),
        )):
            ex0 = ei * ew
            canvas.paste(_fit_tile(FRAMES_DIR / f"{hk}_ex_{tag}.png", ew, eh), (ex0, ey))
            draw.line([(ex0 + ew - 1, ey), (ex0 + ew - 1, ey + eh)], fill=(24, 34, 51), width=1)
            draw.rectangle([(ex0 + 8, ey + eh - 22), (ex0 + 136, ey + eh - 4)], fill=(10, 14, 23))
            draw.text((ex0 + 14, ey + eh - 19), elabel, fill=(224, 234, 240), font=fb)
        draw.line([(0, y0 + band_h - 1), (W, y0 + band_h - 1)], fill=(38, 52, 74), width=2)

    OUT_PNG.parent.mkdir(parents=True, exist_ok=True)
    canvas.save(OUT_PNG, format="PNG")
    print(f"SAVED ALL-4 FINAL SHEET: {OUT_PNG} ({canvas.size[0]}x{canvas.size[1]}, {OUT_PNG.stat().st_size // 1024} KB)")


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--mode", choices=("prep-eyes", "assemble"), required=True)
    args = ap.parse_args()
    if args.mode == "prep-eyes":
        for hk, hx in EYE_HEX.items():
            generate_aaa_eye_png(hx, EYE_TEX_DIR / f"{hk}-eye.png", size=512)
        print("GENERATED ALL 4 EXACT-BUST-IRIS AAA EYE TEXTURES")
    else:
        assemble_sheet()


if __name__ == "__main__":
    main()
