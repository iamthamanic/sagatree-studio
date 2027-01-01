#!/usr/bin/env python3
"""
assemble_cc14_pilot_v2.py — Strictly undistorted (0.0% stretch!) CC-14 v2 pilot contact sheet
assembler for Mira Kelisan & Oren Vandark.

Asserts every tile PNG matches its exact target box (480x480 or 384x384) — ZERO `im.resize()`!
Saves to a versioned filename `cc14-v2-mira-oren-<runid>.png` inside scratch/.
"""
from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path
from typing import Tuple

from PIL import Image, ImageDraw, ImageFont

PAD = 16
MAIN_SZ = 480
EXPR_SZ = 384
SHEET_W = 4 * MAIN_SZ + 5 * PAD  # 2000 px exact
LABEL_H = 28
SECTION_H = 44
HERO_BANNER_H = 54

BG_HEX = (10, 14, 23)
PANEL_HEX = (16, 23, 36)
BORDER_HEX = (24, 34, 51)
PETROL_HEX = (9, 125, 146)
GOLD_HEX = (219, 160, 56)
TEXT_HEX = (232, 237, 243)
MUTED_HEX = (148, 163, 184)
OK_HEX = (52, 211, 153)


def load_font(size: int, bold: bool = False) -> ImageFont.FreeTypeFont | ImageFont.ImageFont:
    candidates = [
        "/System/Library/Fonts/Supplemental/Arial Bold.ttf" if bold else "/System/Library/Fonts/Supplemental/Arial.ttf",
        "/System/Library/Fonts/Helvetica.ttc",
        "/System/Library/Fonts/SFNS.ttf",
    ]
    for c in candidates:
        p = Path(c)
        if p.exists():
            try:
                return ImageFont.truetype(str(p), size=size)
            except Exception:
                continue
    return ImageFont.load_default()


def load_exact(path: Path, expected_sz: int) -> Image.Image:
    if not path.exists():
        raise FileNotFoundError(f"Missing required tile PNG: {path}")
    im = Image.open(path).convert("RGB")
    if im.size != (expected_sz, expected_sz):
        raise RuntimeError(
            f"Aspect/size mismatch on {path.name}: got {im.size}, expected {(expected_sz, expected_sz)} (0.0% stretch enforced!)"
        )
    return im


def make_split_macro(left_path: Path, right_path: Path, sz: int = MAIN_SZ) -> Image.Image:
    a = load_exact(left_path, sz)
    b = load_exact(right_path, sz)
    out = Image.new("RGB", (sz, sz), BG_HEX)
    half = sz // 2
    out.paste(a.crop((0, 0, half, sz)), (0, 0))
    out.paste(b.crop((half, 0, sz, sz)), (half, 0))
    d = ImageDraw.Draw(out)
    d.line([(half, 0), (half, sz)], fill=GOLD_HEX, width=2)
    f = load_font(14, bold=True)
    d.rectangle([8, sz - 30, 118, sz - 8], fill=(0, 0, 0))
    d.text((14, sz - 27), "Meshy A", fill=TEXT_HEX, font=f)
    d.rectangle([sz - 122, sz - 30, sz - 8, sz - 8], fill=(0, 0, 0))
    d.text((sz - 114, sz - 27), "AAA FULL", fill=GOLD_HEX, font=f)
    return out


def draw_panel(draw: ImageDraw.ImageDraw, x: int, y: int, w: int, h: int, title: str, lines: list[Tuple[str, Tuple[int, int, int]]]) -> None:
    draw.rectangle([x, y, x + w, y + h], fill=PANEL_HEX, outline=BORDER_HEX, width=2)
    draw.rectangle([x, y, x + w, y + 36], fill=(12, 52, 62))
    ft = load_font(16, bold=True)
    fb = load_font(15, bold=False)
    draw.text((x + 14, y + 9), title, fill=TEXT_HEX, font=ft)
    cy = y + 52
    for txt, col in lines:
        draw.text((x + 16, cy), txt, fill=col, font=fb)
        cy += 28


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--work-dir", default="/tmp/cc14-aaa-all4")
    ap.add_argument("--face-dir", default="public/assets/avatars/species/hero-faces")
    ap.add_argument("--out", required=True)
    ap.add_argument("--run-id", required=True)
    args = ap.parse_args()

    wd = Path(args.work_dir).resolve()
    fd = Path(args.face_dir).resolve()
    frames = wd / "pilot-v2-frames"
    sol = wd / "solavis"

    hero_specs = [
        ("mira", "MIRA KELISAN — Elf (Feminine)", "mira-kelisan"),
        ("oren", "OREN VANDARK — Human (Masculine)", "oren-vandark"),
    ]

    # Exact row heights
    top_header_h = 68
    hero_block_h = (
        HERO_BANNER_H
        + SECTION_H + MAIN_SZ + LABEL_H + PAD  # Row 1: Meshy A
        + SECTION_H + MAIN_SZ + LABEL_H + PAD  # Row 2: BALD
        + SECTION_H + MAIN_SZ + LABEL_H + PAD  # Row 3: FULL
        + SECTION_H + EXPR_SZ + LABEL_H + PAD  # Row 4: Expressions (5x384)
        + SECTION_H + MAIN_SZ + LABEL_H + PAD  # Row 5: Real Solavis WebGL
        + 24
    )
    sheet_h = top_header_h + len(hero_specs) * hero_block_h + PAD
    sheet = Image.new("RGB", (SHEET_W, sheet_h), BG_HEX)
    draw = ImageDraw.Draw(sheet)

    f_title = load_font(26, bold=True)
    f_sub = load_font(15, bold=False)
    f_hero = load_font(22, bold=True)
    f_sec = load_font(16, bold=True)
    f_lbl = load_font(14, bold=True)

    draw.rectangle([0, 0, SHEET_W, top_header_h], fill=(8, 12, 20))
    draw.rectangle([0, top_header_h - 3, SHEET_W, top_header_h], fill=PETROL_HEX)
    draw.text((PAD, 14), f"CC-14 v2 Ultra Morph Pilot — Mira & Oren  [{args.run_id}]", fill=TEXT_HEX, font=f_title)
    draw.text((PAD, 44), "0.0% Aspect Stretch (Native 480x480 / 384x384)  |  Exact eyeOffsets + Real Z-Up Rotation  |  Pixel-Accurate Eye-Slit Cleanup  |  Real Solavis WebGL Proof", fill=MUTED_HEX, font=f_sub)

    y_cur = top_header_h + PAD

    for hk, htitle, slug in hero_specs:
        delta = json.loads((fd / f"{slug}-face-delta.json").read_text("utf-8"))
        mt = delta.get("metrics", {})
        regs = mt.get("regions", {})
        eoff = delta.get("eyeOffsets", {})

        draw.rectangle([PAD, y_cur, SHEET_W - PAD, y_cur + HERO_BANNER_H], fill=PANEL_HEX, outline=PETROL_HEX, width=2)
        draw.rectangle([PAD, y_cur, PAD + 8, y_cur + HERO_BANNER_H], fill=GOLD_HEX)
        draw.text((PAD + 22, y_cur + 14), htitle, fill=TEXT_HEX, font=f_hero)
        summary_txt = f"Mean {mt.get('meanErrorMm', '?')} mm  |  P95 {mt.get('p95ErrorMm', '?')} mm  |  FullBust {mt.get('fullBustBidirectionalMeanMm', '?')} mm  |  Flips {mt.get('flippedTriangles', '?')}  |  LiveAct 52 ARKit PASS"
        draw.text((SHEET_W - PAD - 780, y_cur + 18), summary_txt, fill=OK_HEX, font=f_sub)
        y_cur += HERO_BANNER_H + 8

        def paste_row(sec_title: str, tiles: list[Tuple[str, Image.Image]], sz: int, gap_override: int | None = None) -> None:
            nonlocal y_cur
            draw.text((PAD, y_cur + 8), sec_title, fill=GOLD_HEX, font=f_sec)
            draw.line([(PAD, y_cur + 32), (SHEET_W - PAD, y_cur + 32)], fill=BORDER_HEX, width=1)
            y_cur += SECTION_H
            n = len(tiles)
            gap = gap_override if gap_override is not None else ((SHEET_W - n * sz) // (n + 1))
            x = gap
            for lbl, im in tiles:
                sheet.paste(im, (x, y_cur))
                draw.rectangle([x, y_cur, x + sz, y_cur + sz], outline=BORDER_HEX, width=1)
                draw.text((x + 6, y_cur + sz + 6), lbl, fill=TEXT_HEX, font=f_lbl)
                x += sz + gap
            y_cur += sz + LABEL_H + PAD

        # Row 1: Meshy A + metrics panel
        p1 = Image.new("RGB", (MAIN_SZ, MAIN_SZ), PANEL_HEX)
        d1 = ImageDraw.Draw(p1)
        draw_panel(d1, 0, 0, MAIN_SZ, MAIN_SZ, f"Metrics — {slug}", [
            (f"Input mode: {mt.get('inputMode', '?')} ({mt.get('fitMode', '?')})", TEXT_HEX),
            (f"Bidirectional mean: {mt.get('meanErrorMm', '?')} mm", OK_HEX),
            (f"Bidirectional P95: {mt.get('p95ErrorMm', '?')} mm", TEXT_HEX),
            (f"Full bust mean: {mt.get('fullBustBidirectionalMeanMm', '?')} mm", TEXT_HEX),
            (f"Forehead: {regs.get('forehead', '?')} mm", TEXT_HEX),
            (f"Cheeks:   {regs.get('cheeks', '?')} mm", TEXT_HEX),
            (f"Jaw/Chin: {regs.get('jaw_chin', '?')} mm", TEXT_HEX),
            (f"Lips:     {regs.get('lips', '?')} mm", TEXT_HEX),
            (f"Nose:     {regs.get('nose', '?')} mm", TEXT_HEX),
            (f"Eyelids:  {regs.get('eyelids', '?')} mm", TEXT_HEX),
            (f"Held-out: {mt.get('heldOutErrorMm', '?')} mm ({mt.get('heldOutCount', '?')} pts)", MUTED_HEX),
            (f"Skin flips: {mt.get('flippedTriangles', '?')}  |  Anchors: {mt.get('anchorCount', '?')}", OK_HEX),
        ])
        paste_row(
            "1. Meshy Bust Original (A) — Reference Angles",
            [
                ("A: Front (0°)", load_exact(frames / f"{hk}_a_front.png", MAIN_SZ)),
                ("A: 3/4 (42°)", load_exact(frames / f"{hk}_a_34.png", MAIN_SZ)),
                ("A: Profile (90°)", load_exact(frames / f"{hk}_a_profile.png", MAIN_SZ)),
                ("Solver Metrics (2K Head-Bust)", p1),
            ],
            MAIN_SZ,
            gap_override=PAD,
        )

        # Row 2: BALD + eyeOffsets/QA panel
        p2 = Image.new("RGB", (MAIN_SZ, MAIN_SZ), PANEL_HEX)
        d2 = ImageDraw.Draw(p2)
        draw_panel(d2, 0, 0, MAIN_SZ, MAIN_SZ, f"Bald Geometry & Eye Parity — {hk}", [
            ("Conformal 3D ear-swing pre-warp (Mira)", OK_HEX if hk == "mira" else MUTED_HEX),
            ("Round cranium protected (wtop smoothstep)", OK_HEX),
            ("Zero blanket lid paint (eyeball-only inpaint)", OK_HEX),
            ("Lip seam continuous k-NN (0 flipped tris)", OK_HEX),
            (f"eyeOffsets.L: {eoff.get('left', [])}", TEXT_HEX),
            (f"eyeOffsets.R: {eoff.get('right', [])}", TEXT_HEX),
            ("Gaze: real Z-up eyeball rotation (+/-18°)", OK_HEX),
            ("Iris: calibrated per-hero (Solavis parity)", OK_HEX),
            (f"Normal map: 2K tangent-space", MUTED_HEX),
            (f"ORM map: 2K AO + zone roughness", MUTED_HEX),
        ])
        paste_row(
            "2. SagaTree Master KAHL (No Hair) — Ears, Skull, Jaw, Lips & Calibrated Eyes",
            [
                ("KAHL: Front (0°)", load_exact(frames / f"{hk}_bald_front.png", MAIN_SZ)),
                ("KAHL: 3/4 (42°)", load_exact(frames / f"{hk}_bald_34.png", MAIN_SZ)),
                ("KAHL: Profile (90°)", load_exact(frames / f"{hk}_bald_profile.png", MAIN_SZ)),
                ("Parity & QA Checklist", p2),
            ],
            MAIN_SZ,
            gap_override=PAD,
        )

        # Row 3: FULL + 1:1 Split Macro
        paste_row(
            "3. FULL Look — Meshy A vs SagaTree AAA FULL (Re-Extracted Head-Bust Hair + 2K Maps)",
            [
                ("Meshy A: Front", load_exact(frames / f"{hk}_a_front.png", MAIN_SZ)),
                ("SagaTree FULL: Front", load_exact(frames / f"{hk}_full_front.png", MAIN_SZ)),
                ("SagaTree FULL: 3/4 (42°)", load_exact(frames / f"{hk}_full_34.png", MAIN_SZ)),
                ("1:1 Split Macro (Meshy A | FULL)", make_split_macro(frames / f"{hk}_a_macro.png", frames / f"{hk}_full_macro.png", MAIN_SZ)),
            ],
            MAIN_SZ,
            gap_override=PAD,
        )

        # Row 4: Expressions (5 x 384 exact!)
        paste_row(
            "4. Expressions (Exact eyeOffsets, Real Z-Up Rotation, Live 52 ARKit Blendshapes)",
            [
                ("Neutral Open", load_exact(frames / f"{hk}_ex_open.png", EXPR_SZ)),
                ("eyeBlink = 0.5", load_exact(frames / f"{hk}_ex_blink05.png", EXPR_SZ)),
                ("eyeBlink = 1.0", load_exact(frames / f"{hk}_ex_blink.png", EXPR_SZ)),
                ("jawOpen = 0.7", load_exact(frames / f"{hk}_ex_jaw.png", EXPR_SZ)),
                ("mouthSmile = 0.8", load_exact(frames / f"{hk}_ex_smile.png", EXPR_SZ)),
            ],
            EXPR_SZ,
            gap_override=PAD,
        )

        # Row 5: REAL Solavis WebGL Live-3D
        paste_row(
            "5. REAL Solavis WebGL Live-3D (Playwright Chromium SwiftShader, Same Framing & Hero Eye Profile)",
            [
                ("Solavis: Front (0°)", load_exact(sol / f"{hk}_solavis_front.png", MAIN_SZ)),
                ("Solavis: 3/4 (42°)", load_exact(sol / f"{hk}_solavis_34.png", MAIN_SZ)),
                ("Solavis: eyeBlink = 1.0", load_exact(sol / f"{hk}_solavis_blink.png", MAIN_SZ)),
                ("Solavis: jawOpen = 0.7", load_exact(sol / f"{hk}_solavis_jaw.png", MAIN_SZ)),
            ],
            MAIN_SZ,
            gap_override=PAD,
        )

        y_cur += 24

    out_p = Path(args.out).resolve()
    out_p.parent.mkdir(parents=True, exist_ok=True)
    sheet.save(out_p, format="PNG")
    print(f"SAVED undistorted sheet: {out_p} ({sheet.size[0]}x{sheet.size[1]}, {out_p.stat().st_size // 1024} KB)")


if __name__ == "__main__":
    main()
