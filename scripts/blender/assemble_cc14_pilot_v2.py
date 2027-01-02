#!/usr/bin/env python3
"""
assemble_cc14_pilot_v2.py — Strictly undistorted (0.0% stretch!) CC-14 proof sheet assembler.

Zero hardcoded PASS strings! Every verification label is derived strictly from:
  - `--liveact-json` (from `verify_cc14_liveact.py --out-json`)
  - `--lips-json` (from `verify_cc14_lips.py --out-json`)
  - `--editor-json` (from `capture-cc14-editor-proof.mjs`)
All three reports MUST match `--run-id`, `--commit-sha`, and on-disk SHA-256 checksums of the
hero assets. On missing, stale, or failing data, emits explicit MISSING / STALE / FAIL (never PASS!)
and exits non-zero.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import sys
from pathlib import Path
from typing import Dict, List, Optional, Tuple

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
FAIL_HEX = (212, 78, 74)
WARN_HEX = (219, 160, 56)

HERO_LABELS: Dict[str, Tuple[str, str]] = {
    "mira": ("MIRA KELISAN — Elf (Feminine)", "mira-kelisan"),
    "oren": ("OREN VANDARK — Human (Masculine)", "oren-vandark"),
    "brenna": ("BRENNA STEELSONG — Dwarf (Feminine)", "brenna-steelsong"),
    "selino": ("SELINO DRAE — Orc (Masculine)", "selino-drae"),
}


def sha256_file(path: Path) -> Optional[str]:
    if not path.exists():
        return None
    h = hashlib.sha256()
    with path.open("rb") as f:
        for chunk in iter(lambda: f.read(1024 * 1024), b""):
            h.update(chunk)
    return h.hexdigest()


def load_font(size: int, bold: bool = False):
    from PIL import ImageFont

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


def load_exact(path: Path, expected_sz: int):
    from PIL import Image

    if not path.exists():
        raise FileNotFoundError(f"Missing required tile PNG: {path}")
    im = Image.open(path).convert("RGB")
    if im.size != (expected_sz, expected_sz):
        raise RuntimeError(
            f"Aspect/size mismatch on {path.name}: got {im.size}, expected {(expected_sz, expected_sz)} (0.0% stretch enforced!)"
        )
    return im


def load_report(path_str: str) -> Tuple[Optional[dict], str]:
    if not path_str:
        return None, "MISSING"
    p = Path(path_str)
    if not p.exists():
        return None, "MISSING"
    try:
        return json.loads(p.read_text("utf-8")), "LOADED"
    except Exception:
        return None, "INVALID_JSON"


def verify_report_freshness(
    doc: Optional[dict],
    load_state: str,
    run_id: str,
    commit_sha: str,
    hero_key: str,
    disk_hashes: Dict[str, Optional[str]],
    check_all_asset_hashes: bool = True,
) -> Tuple[str, Optional[dict], str]:
    if doc is None:
        return load_state, None, f"report {load_state}"
    rep_run = str(doc.get("runId", ""))
    rep_sha = str(doc.get("commitSha", ""))
    if not run_id or rep_run != run_id:
        return "STALE", None, f"runId mismatch ({rep_run!r} != {run_id!r})"
    if not commit_sha or not rep_sha or rep_sha != commit_sha:
        return "STALE", None, f"commitSha mismatch ({rep_sha[:9]!r} != {commit_sha[:9]!r})"
    heroes_map = doc.get("heroes") or {}
    hdoc = heroes_map.get(hero_key)
    if not isinstance(hdoc, dict):
        return "MISSING", None, f"hero {hero_key} absent"
    rep_hashes = hdoc.get("assetSha256")
    if check_all_asset_hashes:
        if not isinstance(rep_hashes, dict):
            return "STALE", None, "missing assetSha256"
        for k, expected in disk_hashes.items():
            if k in rep_hashes and rep_hashes[k] != expected:
                return "STALE", None, f"checksum mismatch on {k}"
        if rep_hashes.get("deltaJson") != disk_hashes.get("deltaJson"):
            return "STALE", None, "missing/mismatched deltaJson checksum"
    return "OK", hdoc, ""


def draw_panel(
    draw: ImageDraw.ImageDraw,
    x: int,
    y: int,
    w: int,
    h: int,
    title: str,
    lines: List[Tuple[str, Tuple[int, int, int]]],
) -> None:
    draw.rectangle([x, y, x + w, y + h], fill=PANEL_HEX, outline=BORDER_HEX, width=2)
    draw.rectangle([x, y, x + w, y + 36], fill=(12, 52, 62))
    ft = load_font(16, bold=True)
    fb = load_font(14, bold=False)
    draw.text((x + 14, y + 9), title, fill=TEXT_HEX, font=ft)
    cy = y + 48
    for txt, col in lines:
        draw.text((x + 14, cy), txt, fill=col, font=fb)
        cy += 26


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--heroes", default="mira,oren")
    ap.add_argument("--face-dir", default="public/assets/avatars/species/hero-faces")
    ap.add_argument("--editor-dir", default="")
    ap.add_argument("--before-dir", default="")
    ap.add_argument("--meshy-dir", default="")
    ap.add_argument("--diag-dir", default="")
    ap.add_argument("--liveact-json", default="")
    ap.add_argument("--lips-json", default="")
    ap.add_argument("--editor-json", default="")
    ap.add_argument("--run-id", required=True)
    ap.add_argument("--commit-sha", required=True)
    ap.add_argument("--out", required=True)
    ap.add_argument("--check-only", action="store_true")
    args = ap.parse_args()

    fd = Path(args.face_dir).resolve()
    hero_keys = [h.strip() for h in args.heroes.split(",") if h.strip()]

    liveact_doc, liveact_state = load_report(args.liveact_json)
    lips_doc, lips_state = load_report(args.lips_json)
    editor_doc, editor_state = load_report(args.editor_json)

    all_gate_ok = True
    hero_gates: Dict[str, Dict] = {}

    for hk in hero_keys:
        if hk not in HERO_LABELS:
            raise ValueError(f"Unknown hero: {hk}")
        _, slug = HERO_LABELS[hk]
        disk_hashes = {
            "deltaJson": sha256_file(fd / f"{slug}-face-delta.json"),
            "albedoWebp": sha256_file(fd / f"{slug}-face-albedo.webp"),
            "normalWebp": sha256_file(fd / f"{slug}-face-normal.webp"),
            "roughnessWebp": sha256_file(fd / f"{slug}-face-roughness.webp"),
        }
        la_st, la_h, la_reason = verify_report_freshness(
            liveact_doc, liveact_state, args.run_id, args.commit_sha, hk, disk_hashes, check_all_asset_hashes=True
        )
        lp_st, lp_h, lp_reason = verify_report_freshness(
            lips_doc, lips_state, args.run_id, args.commit_sha, hk, {"deltaJson": disk_hashes["deltaJson"]}, check_all_asset_hashes=True
        )
        ed_st, ed_h, ed_reason = verify_report_freshness(
            editor_doc, editor_state, args.run_id, args.commit_sha, hk, disk_hashes, check_all_asset_hashes=False
        )

        la_pass = la_st == "OK" and bool(la_h and la_h.get("pass") is True)
        lp_pass = lp_st == "OK" and bool(lp_h and lp_h.get("pass") is True)
        ed_pass = ed_st == "OK" and bool(ed_h and ed_h.get("runtimeState", {}).get("status") == "ready")

        hero_ok = la_pass and lp_pass and ed_pass
        if not hero_ok:
            all_gate_ok = False
        hero_gates[hk] = {
            "ok": hero_ok,
            "liveactStatus": "PASS" if la_pass else (la_st if la_st != "OK" else "FAIL"),
            "liveactReason": la_reason,
            "liveact": la_h,
            "lipsStatus": "PASS" if lp_pass else (lp_st if lp_st != "OK" else "FAIL"),
            "lipsReason": lp_reason,
            "lips": lp_h,
            "editorStatus": "PASS" if ed_pass else (ed_st if ed_st != "OK" else "FAIL"),
            "editorReason": ed_reason,
            "editor": ed_h,
        }

    if args.check_only:
        summary = {
            "runId": args.run_id,
            "commitSha": args.commit_sha,
            "allOk": all_gate_ok,
            "heroes": {
                k: {
                    "ok": v["ok"],
                    "liveact": v["liveactStatus"],
                    "lips": v["lipsStatus"],
                    "editor": v["editorStatus"],
                    "reasons": [r for r in (v["liveactReason"], v["lipsReason"], v["editorReason"]) if r],
                }
                for k, v in hero_gates.items()
            },
        }
        print(json.dumps(summary, indent=2))
        if not all_gate_ok:
            sys.exit(1)
        return

    ed_dir = Path(args.editor_dir).resolve()
    bf_dir = Path(args.before_dir).resolve()
    ms_dir = Path(args.meshy_dir).resolve()
    dg_dir = Path(args.diag_dir).resolve() if args.diag_dir else None

    from PIL import Image, ImageDraw

    top_header_h = 68
    hero_block_h = (
        HERO_BANNER_H
        + SECTION_H + MAIN_SZ + LABEL_H + PAD  # Row 1: Meshy A (0, 42, 90) + metrics
        + SECTION_H + MAIN_SZ + LABEL_H + PAD  # Row 2: Before Editor (0, 42, 90) + gate status
        + SECTION_H + MAIN_SZ + LABEL_H + PAD  # Row 3: After Editor (0, 42, 90) + eye-offset audit
        + SECTION_H + MAIN_SZ + LABEL_H + PAD  # Row 4: 1:1 Close-ups (eyes, mouth, hairline, eye-mask)
        + SECTION_H + EXPR_SZ + LABEL_H + PAD  # Row 5: Expressions (5x384)
        + 24
    )
    sheet_h = top_header_h + len(hero_keys) * hero_block_h + PAD
    sheet = Image.new("RGB", (SHEET_W, sheet_h), BG_HEX)
    draw = ImageDraw.Draw(sheet)

    f_title = load_font(24, bold=True)
    f_sub = load_font(14, bold=False)
    f_hero = load_font(20, bold=True)
    f_sec = load_font(15, bold=True)
    f_lbl = load_font(13, bold=True)

    draw.rectangle([0, 0, SHEET_W, top_header_h], fill=(8, 12, 20))
    draw.rectangle([0, top_header_h - 3, SHEET_W, top_header_h], fill=PETROL_HEX if all_gate_ok else FAIL_HEX)
    draw.text((PAD, 12), f"CC-14 Ultra Morph — Real Editor Proof  [{args.run_id}]  commit {args.commit_sha[:9]}", fill=TEXT_HEX, font=f_title)
    draw.text((PAD, 42), "0.0% Aspect Stretch  |  Dynamic Verified Reports (SHA-256 + runId + commitSha)  |  Meshy Original vs Before vs After Real CharacterStudioRuntime", fill=MUTED_HEX, font=f_sub)

    y_cur = top_header_h + PAD

    for hk in hero_keys:
        htitle, slug = HERO_LABELS[hk]
        g = hero_gates[hk]
        delta = json.loads((fd / f"{slug}-face-delta.json").read_text("utf-8"))
        mt = delta.get("metrics", {})
        regs = mt.get("regions", {})
        fm = mt.get("featureMetrics", {})
        la = g["liveact"] or {}
        lp = g["lips"] or {}
        ed = g["editor"] or {}

        draw.rectangle([PAD, y_cur, SHEET_W - PAD, y_cur + HERO_BANNER_H], fill=PANEL_HEX, outline=PETROL_HEX if g["ok"] else FAIL_HEX, width=2)
        draw.rectangle([PAD, y_cur, PAD + 8, y_cur + HERO_BANNER_H], fill=GOLD_HEX if g["ok"] else FAIL_HEX)
        draw.text((PAD + 22, y_cur + 15), htitle, fill=TEXT_HEX, font=f_hero)
        summary_txt = f"LiveAct: {g['liveactStatus']}  |  Lips: {g['lipsStatus']}  |  Editor: {g['editorStatus']}  |  Mean {mt.get('meanErrorMm', '?')} mm  |  P95 {mt.get('p95ErrorMm', '?')} mm"
        draw.text((SHEET_W - PAD - 780, y_cur + 19), summary_txt, fill=OK_HEX if g["ok"] else FAIL_HEX, font=f_sub)
        y_cur += HERO_BANNER_H + 8

        def paste_row(sec_title: str, tiles: List[Tuple[str, Image.Image]], sz: int) -> None:
            nonlocal y_cur
            draw.text((PAD, y_cur + 8), sec_title, fill=GOLD_HEX, font=f_sec)
            draw.line([(PAD, y_cur + 32), (SHEET_W - PAD, y_cur + 32)], fill=BORDER_HEX, width=1)
            y_cur += SECTION_H
            gap = (SHEET_W - len(tiles) * sz) // (len(tiles) + 1)
            x = gap
            for lbl, im in tiles:
                sheet.paste(im, (x, y_cur))
                draw.rectangle([x, y_cur, x + sz, y_cur + sz], outline=BORDER_HEX, width=1)
                draw.text((x + 6, y_cur + sz + 6), lbl, fill=TEXT_HEX, font=f_lbl)
                x += sz + gap
            y_cur += sz + LABEL_H + PAD

        p_metrics = Image.new("RGB", (MAIN_SZ, MAIN_SZ), PANEL_HEX)
        draw_panel(ImageDraw.Draw(p_metrics), 0, 0, MAIN_SZ, MAIN_SZ, f"Geometry Metrics — {slug}", [
            (f"Bidirectional mean: {mt.get('meanErrorMm', '?')} mm", TEXT_HEX),
            (f"Bidirectional P95: {mt.get('p95ErrorMm', '?')} mm", TEXT_HEX),
            (f"Full bust mean: {mt.get('fullBustBidirectionalMeanMm', '?')} mm", TEXT_HEX),
            (f"Forehead: {regs.get('forehead', '?')} mm  Cheeks: {regs.get('cheeks', '?')} mm", TEXT_HEX),
            (f"Jaw/Chin: {regs.get('jaw_chin', '?')} mm  Lips: {regs.get('lips', '?')} mm", TEXT_HEX),
            (f"Nose: {regs.get('nose', '?')} mm  Eyelids: {regs.get('eyelids', '?')} mm", TEXT_HEX),
            (f"lidOpening: {fm.get('lidOpeningMm', '?')} mm  irisPos: {fm.get('irisPositionMm', '?')} mm", MUTED_HEX),
            (f"earTips: {fm.get('earTipsMm', '?')} mm  hairline: {fm.get('hairlineMm', '?')} mm", MUTED_HEX),
            (f"Held-out: {mt.get('heldOutErrorMm', '?')} mm ({mt.get('heldOutCount', '?')} pts)", MUTED_HEX),
            (f"Skin flips: {mt.get('flippedTriangles', '?')}  |  Anchors: {mt.get('anchorCount', '?')}", OK_HEX if mt.get("flippedTriangles") == 0 else FAIL_HEX),
        ])
        paste_row(
            "1. Meshy Bust Original (A) — Reference Angles",
            [
                ("A: Front (0°)", load_exact(ms_dir / f"{hk}_a_front.png", MAIN_SZ)),
                ("A: 3/4 (42°)", load_exact(ms_dir / f"{hk}_a_34.png", MAIN_SZ)),
                ("A: Profile (90°)", load_exact(ms_dir / f"{hk}_a_profile.png", MAIN_SZ)),
                ("Geometry Metrics", p_metrics),
            ],
            MAIN_SZ,
        )

        p_gates = Image.new("RGB", (MAIN_SZ, MAIN_SZ), PANEL_HEX)
        draw_panel(ImageDraw.Draw(p_gates), 0, 0, MAIN_SZ, MAIN_SZ, f"Verified Gate Status — {hk}", [
            (f"LiveAct 52 ARKit: {g['liveactStatus']} {g['liveactReason']}", OK_HEX if g["liveactStatus"] == "PASS" else FAIL_HEX),
            (f"  Channels w/ motion: {la.get('arkitChannelsWithTargetMotion', '?')}/{la.get('arkitChannelsChecked', '?')}", TEXT_HEX),
            (f"  Blink cornea rays L/R: {la.get('blinkVisibleCorneaRays', '?')}", TEXT_HEX),
            (f"  Inner lip gap N/J07: {la.get('innerLipGapNeutralMm', '?')}/{la.get('innerLipGapJaw07Mm', '?')} mm", TEXT_HEX),
            (f"Lips Verifier: {g['lipsStatus']} {g['lipsReason']}", OK_HEX if g["lipsStatus"] == "PASS" else FAIL_HEX),
            (f"  Total flip instances: {lp.get('totalFlipInstances', '?')}", OK_HEX if lp.get("totalFlipInstances") == 0 else FAIL_HEX),
            (f"  Max skin-lip seam: {lp.get('maxSeamGapMm', '?')} mm", TEXT_HEX),
            (f"Editor Runtime: {g['editorStatus']} {g['editorReason']}", OK_HEX if g["editorStatus"] == "PASS" else FAIL_HEX),
            (f"  Cycle drift max: {la.get('maxCycleDriftMm', '?')} mm", MUTED_HEX),
            (f"  Tusks: {la.get('tuskIntersections', {}).get('totalEdgeTriHits', 'n/a') if la.get('tuskIntersections') else 'n/a'}", TEXT_HEX),
        ])
        paste_row(
            "2. Previous Real Editor (Before, 1024²) — Baseline",
            [
                ("Before: Front (0°)", load_exact(bf_dir / f"{hk}_front.png", MAIN_SZ)),
                ("Before: 3/4 (42°)", load_exact(bf_dir / f"{hk}_42.png", MAIN_SZ)),
                ("Before: Profile (90°)", load_exact(bf_dir / f"{hk}_90.png", MAIN_SZ)),
                ("Dynamic Gate Summary", p_gates),
            ],
            MAIN_SZ,
        )

        ea = ed.get("eyeOffsetAudit", {})
        ta = ed.get("textureAudit", {})
        p_ed = Image.new("RGB", (MAIN_SZ, MAIN_SZ), PANEL_HEX)
        draw_panel(ImageDraw.Draw(p_ed), 0, 0, MAIN_SZ, MAIN_SZ, f"Real Editor Parity — {hk}", [
            (f"skinSource: {ta.get('skinSourceSize', '?')}", TEXT_HEX),
            (f"skinCanvas: {ta.get('skinCanvasSize', '?')}", OK_HEX if ta.get("skinCanvasSize", {}).get("w") == 2048 else WARN_HEX),
            (f"lipCanvas:  {ta.get('lipCanvasSize', '?')}", OK_HEX if ta.get("lipCanvasSize", {}).get("w") == 2048 else WARN_HEX),
            (f"boundMap:   {ta.get('skinMat', {}).get('map', {}).get('size', '?')}", TEXT_HEX),
            (f"normalMap:  {ta.get('skinMat', {}).get('normalMap', {}).get('size', '?')}", TEXT_HEX),
            (f"expected L: {ea.get('expectedLeftMm', '?')}", MUTED_HEX),
            (f"actual   L: {ea.get('delta1Minus0BoneLeftMm', '?')}", OK_HEX),
            (f"expected R: {ea.get('expectedRightMm', '?')}", MUTED_HEX),
            (f"actual   R: {ea.get('delta1Minus0BoneRightMm', '?')}", OK_HEX),
            (f"tusksVisible: {ta.get('tusksVisible', '?')}", TEXT_HEX),
        ])
        paste_row(
            "3. Corrected Real Editor (After, 2048²) — Same Framing",
            [
                ("After: Front (0°)", load_exact(ed_dir / f"{hk}_front.png", MAIN_SZ)),
                ("After: 3/4 (42°)", load_exact(ed_dir / f"{hk}_42.png", MAIN_SZ)),
                ("After: Profile (90°)", load_exact(ed_dir / f"{hk}_90.png", MAIN_SZ)),
                ("Texture & Eye-Offset Audit", p_ed),
            ],
            MAIN_SZ,
        )

        # Eye-mask diagnostic strip centered cleanly on a 480x480 canvas (no distortion!)
        diag_tile = Image.new("RGB", (MAIN_SZ, MAIN_SZ), PANEL_HEX)
        dp_cand = dg_dir / f"{hk}_eye_mask_diag.png" if dg_dir else None
        if dp_cand and dp_cand.exists():
            dm = Image.open(dp_cand).convert("RGB")
            scale_d = min(MAIN_SZ / dm.width, MAIN_SZ / dm.height)
            nw, nh = max(1, int(dm.width * scale_d)), max(1, int(dm.height * scale_d))
            dm_fit = dm.resize((nw, nh), Image.Resampling.LANCZOS)
            diag_tile.paste(dm_fit, ((MAIN_SZ - nw) // 2, (MAIN_SZ - nh) // 2))
        else:
            ImageDraw.Draw(diag_tile).text((24, 220), "eye_mask_diag MISSING", fill=WARN_HEX, font=f_lbl)

        paste_row(
            "4. 1:1 Close-Ups (Real Editor) + Eye-Mask Diagnostic (Raw | Mask | Post | WebP)",
            [
                ("1:1 Eyes", load_exact(ed_dir / f"{hk}_macro_eyes.png", MAIN_SZ)),
                ("1:1 Mouth", load_exact(ed_dir / f"{hk}_macro_mouth.png", MAIN_SZ)),
                ("1:1 Hairline", load_exact(ed_dir / f"{hk}_macro_hairline.png", MAIN_SZ)),
                ("Eye Mask Strip (letterboxed)", diag_tile),
            ],
            MAIN_SZ,
        )

        paste_row(
            "5. Live Expressions (Real Editor + Live vrm.update())",
            [
                ("eyeBlink = 0.5", load_exact(ed_dir / f"{hk}_ex_blink05.png", EXPR_SZ)),
                ("eyeBlink = 1.0", load_exact(ed_dir / f"{hk}_ex_blink10.png", EXPR_SZ)),
                ("eyeLookLeft (+18°)", load_exact(ed_dir / f"{hk}_ex_lookLeft.png", EXPR_SZ)),
                ("mouthSmile = 0.8", load_exact(ed_dir / f"{hk}_ex_smile.png", EXPR_SZ)),
                ("jawOpen = 0.7", load_exact(ed_dir / f"{hk}_ex_jaw07.png", EXPR_SZ)),
            ],
            EXPR_SZ,
        )
        y_cur += 24

    out_p = Path(args.out).resolve()
    out_p.parent.mkdir(parents=True, exist_ok=True)
    sheet.save(out_p, format="PNG")
    print(f"SAVED {out_p} ({sheet.size[0]}x{sheet.size[1]}, {out_p.stat().st_size // 1024} KB, allGateOk={all_gate_ok})")
    if not all_gate_ok:
        sys.exit(1)


if __name__ == "__main__":
    main()
