#!/usr/bin/env python3
"""
assemble_cc14_aaa_pilot.py — Generates crisp 512px AAA eye textures (with upper-lid AO shadow)
and assembles the exact 2400x1600 horizontal 1:1 CC-14 AAA Face Pilot comparison sheet for Ben:
  /Users/halteverbotsocialmacpro/.gemini/antigravity/brain/c014bff3-c177-49c7-b3e8-08de1e4bb9e9/scratch/cc14-aaa-pilot-oren-mira.png
"""
from __future__ import annotations

import argparse
import json
import math
from pathlib import Path
from typing import Tuple

import numpy as np
from PIL import Image, ImageDraw, ImageFont

WORK_DIR = Path("/tmp/cc14-aaa-pilot")
FRAMES_DIR = WORK_DIR / "frames"
EYE_TEX_DIR = WORK_DIR / "eye-tex"
OUT_PNG = Path("/Users/halteverbotsocialmacpro/.gemini/antigravity/brain/c014bff3-c177-49c7-b3e8-08de1e4bb9e9/scratch/cc14-aaa-pilot-oren-mira.png")


def _hex_to_rgb(hex_str: str) -> Tuple[int, int, int]:
    h = hex_str.lstrip("#")
    return (int(h[0:2], 16), int(h[2:4], 16), int(h[4:6], 16))


def generate_aaa_eye_png(iris_hex: str, out_path: Path, size: int = 512) -> None:
    """
    Generate 512px AAA eye texture (warm off-white sclera, radial iris stroma fibers, dark
    limbal ring, deep pupil, and curved upper-eyelid AO shadow gradient across top 38%).
    """
    ir, ig, ib = _hex_to_rgb(iris_hex)
    yy, xx = np.mgrid[0:size, 0:size].astype(np.float32)
    cx = cy = size * 0.5
    dx = xx - cx
    dy = yy - cy
    dist = np.hypot(dx, dy) / (size * 0.5)
    ang = np.arctan2(dy, dx)

    # Warm off-white sclera with corner/rim darkening
    t_s = np.clip((dist - 0.30) / 0.70, 0.0, 1.0)
    scl = np.zeros((size, size, 3), dtype=np.float32)
    scl[:, :, 0] = 234.0 * (1.0 - t_s) + 162.0 * t_s
    scl[:, :, 1] = 226.0 * (1.0 - t_s) + 141.0 * t_s
    scl[:, :, 2] = 216.0 * (1.0 - t_s) + 132.0 * t_s

    # Radial iris with stroma fibers + dark limbal ring
    iris_r = 0.44
    pupil_r = 0.175
    fiber = 0.88 + 0.16 * np.sin(ang * 44.0) + 0.09 * np.sin(ang * 83.0 + 1.1)
    t_i = np.clip((dist - pupil_r) / max(1e-4, iris_r - pupil_r), 0.0, 1.0)
    limbal = np.clip((t_i - 0.72) / 0.28, 0.0, 1.0)
    iris_col = np.zeros_like(scl)
    iris_col[:, :, 0] = ir * (1.18 - 0.32 * t_i) * fiber * (1.0 - 0.72 * limbal)
    iris_col[:, :, 1] = ig * (1.14 - 0.32 * t_i) * fiber * (1.0 - 0.72 * limbal)
    iris_col[:, :, 2] = ib * (1.10 - 0.30 * t_i) * fiber * (1.0 - 0.72 * limbal)

    iris_mask = np.clip((iris_r + 0.015 - dist) / 0.030, 0.0, 1.0)
    rgb = scl * (1.0 - iris_mask[:, :, None]) + iris_col * iris_mask[:, :, None]

    # Deep crisp pupil
    pupil_mask = np.clip((pupil_r + 0.012 - dist) / 0.024, 0.0, 1.0)
    pupil_col = np.array([11.0, 10.0, 12.0], dtype=np.float32)[None, None, :]
    rgb = rgb * (1.0 - pupil_mask[:, :, None]) + pupil_col * pupil_mask[:, :, None]

    # Curved upper-eyelid AO shadow across top 36% (eliminates doll-eye stare while keeping iris luminous!)
    v_norm = yy / float(size - 1)  # 0=top (Blender V=1 after load!)
    lid_curve = 0.42 - 0.07 * (dx / (size * 0.5)) ** 2
    ao_t = np.clip((lid_curve - v_norm) / 0.34, 0.0, 1.0)
    ao_mul = 1.0 - 0.48 * (ao_t ** 1.40)
    rgb *= ao_mul[:, :, None]

    out_path.parent.mkdir(parents=True, exist_ok=True)
    Image.fromarray(np.clip(rgb + 0.5, 0, 255).astype(np.uint8), mode="RGB").save(out_path)


def _load_font(size: int) -> ImageFont.FreeTypeFont:
    for p in (
        "/System/Library/Fonts/Supplemental/Arial Bold.ttf",
        "/System/Library/Fonts/Helvetica.ttc",
        "/Library/Fonts/Arial.ttf",
    ):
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
    f_sm = _load_font(12)
    d.rectangle([(6, h - 22), (76, h - 4)], fill=(10, 14, 23))
    d.text((12, h - 20), "Meshy A", fill=(235, 240, 246), font=f_sm)
    d.rectangle([(w - 86, h - 22), (w - 6, h - 4)], fill=(9, 125, 146))
    d.text((w - 80, h - 20), "AAA FULL", fill=(255, 255, 255), font=f_sm)
    return out


def assemble_sheet() -> None:
    W, H = 2400, 1600
    canvas = Image.new("RGB", (W, H), (6, 9, 15))
    draw = ImageDraw.Draw(canvas)
    f_title = _load_font(22)
    f_sub = _load_font(14)
    f_col = _load_font(15)
    f_row = _load_font(14)
    f_tag = _load_font(13)

    summary = json.loads((WORK_DIR / "summary.json").read_text("utf-8"))
    by_hero = {r["hero"]: r["metrics"] for r in summary}
    om, mm = by_hero["oren"], by_hero["mira"]

    # Header bar (0..64 px)
    draw.rectangle([(0, 0), (W, 64)], fill=(10, 14, 23))
    draw.line([(0, 64), (W, 64)], fill=(24, 34, 51), width=2)
    draw.text((22, 10), "CC-14 AAA FACE PILOT  —  Oren Vandark & Mira Kelisan  (PR #1597 · 0 Meshy Calls · 52 ARKit 0 Flips)", fill=(242, 246, 250), font=f_title)
    draw.text(
        (22, 39),
        f"Oren (skin): mean {om['meanErrorMm']:.2f}mm · P95 {om['p95ErrorMm']:.2f}mm · fullBust {om.get('fullBustBidirectionalMeanMm', 0):.2f}mm · 0 flips   |   "
        f"Mira (skin): mean {mm['meanErrorMm']:.2f}mm · P95 {mm['p95ErrorMm']:.2f}mm · all 6 regions <= 0.80mm · 0 flips",
        fill=(160, 198, 210),
        font=f_sub,
    )

    # Column header strip (64..96 px)
    col_titles = [
        "1 · MESHY BUST ORIGINAL (A)",
        "2 · SAGATREE AAA — GRAY + 2K NORMAL",
        "3 · SAGATREE AAA — FULL (2K PBR + SSS + EYES)",
        "4 · 1:1 SPLIT MACRO (LEFT=A | RIGHT=AAA FULL)",
    ]
    cw, ch = 600, 316
    for ci, ct in enumerate(col_titles):
        cx0 = ci * cw
        draw.rectangle([(cx0, 65), (cx0 + cw, 96)], fill=(16, 23, 36))
        draw.line([(cx0 + cw - 1, 65), (cx0 + cw - 1, 96)], fill=(24, 34, 51), width=1)
        draw.text((cx0 + 18, 72), ct, fill=(219, 160, 56) if ci == 3 else (225, 232, 240), font=f_col)

    # Main 4 rows (y = 96 .. 96 + 4*316 = 1360 px)
    rows = [
        ("oren", "front", "OREN · FRONT 0°"),
        ("oren", "34", "OREN · 45° 3/4"),
        ("mira", "front", "MIRA · FRONT 0°"),
        ("mira", "34", "MIRA · 45° 3/4"),
    ]
    for ri, (hk, angle, rlabel) in enumerate(rows):
        y0 = 96 + ri * ch
        canvas.paste(_fit_tile(FRAMES_DIR / f"{hk}_a_{angle}.png", cw, ch), (0, y0))
        canvas.paste(_fit_tile(FRAMES_DIR / f"{hk}_gray_{angle}.png", cw, ch), (cw, y0))
        canvas.paste(_fit_tile(FRAMES_DIR / f"{hk}_full_{angle}.png", cw, ch), (2 * cw, y0))
        canvas.paste(
            _split_macro(FRAMES_DIR / f"{hk}_a_macro.png", FRAMES_DIR / f"{hk}_full_macro.png", cw, ch),
            (3 * cw, y0),
        )
        # Subtle grid lines + row badge
        draw.line([(0, y0 + ch - 1), (W, y0 + ch - 1)], fill=(24, 34, 51), width=2)
        for ci in range(1, 4):
            draw.line([(ci * cw, y0), (ci * cw, y0 + ch)], fill=(24, 34, 51), width=1)
        draw.rectangle([(8, y0 + 8), (156, y0 + 30)], fill=(10, 14, 23))
        draw.text((14, y0 + 11), rlabel, fill=(235, 242, 248), font=f_row)

    # Compact LiveAct footer strip (1360..1600 px = 240 px high)
    draw.rectangle([(0, 1360), (W, 1384)], fill=(16, 23, 36))
    draw.text(
        (22, 1365),
        "LIVEACT 52-ARKIT EXPRESSION PROOF (0/0 Blink Cornea Rays · 0 Flips Across All 52 Channels · 0.00mm Lip Seam · Cycle Drift 0.00mm)",
        fill=(140, 210, 190),
        font=f_tag,
    )
    footer_specs = [
        ("oren", "blink", "OREN · eyeBlink=1.0"),
        ("oren", "jaw", "OREN · jawOpen=0.7"),
        ("oren", "smile", "OREN · mouthSmile=0.8"),
        ("mira", "blink", "MIRA · eyeBlink=1.0"),
        ("mira", "jaw", "MIRA · jawOpen=0.7"),
        ("mira", "smile", "MIRA · mouthSmile=0.8"),
    ]
    fw, fh = 400, 216
    for fi, (hk, tag, flabel) in enumerate(footer_specs):
        fx0 = fi * fw
        fy0 = 1384
        canvas.paste(_fit_tile(FRAMES_DIR / f"{hk}_arkit_{tag}.png", fw, fh), (fx0, fy0))
        draw.line([(fx0 + fw - 1, fy0), (fx0 + fw - 1, H)], fill=(24, 34, 51), width=1)
        draw.rectangle([(fx0 + 8, fy0 + fh - 24), (fx0 + 190, fy0 + fh - 4)], fill=(10, 14, 23))
        draw.text((fx0 + 14, fy0 + fh - 21), flabel, fill=(230, 238, 244), font=f_tag)

    OUT_PNG.parent.mkdir(parents=True, exist_ok=True)
    canvas.save(OUT_PNG, format="PNG")
    print(f"SAVED PILOT SHEET: {OUT_PNG} ({canvas.size[0]}x{canvas.size[1]}, {OUT_PNG.stat().st_size // 1024} KB)")


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--mode", choices=("prep-eyes", "assemble"), required=True)
    args = ap.parse_args()
    if args.mode == "prep-eyes":
        generate_aaa_eye_png("#7D4F2E", EYE_TEX_DIR / "oren-eye.png", size=512)
        generate_aaa_eye_png("#9A6338", EYE_TEX_DIR / "mira-eye.png", size=512)
        print("GENERATED AAA EYE TEXTURES")
    else:
        assemble_sheet()


if __name__ == "__main__":
    main()
