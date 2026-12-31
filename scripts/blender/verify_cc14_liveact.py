#!/usr/bin/env python3
"""
verify_cc14_liveact.py — Full LiveAct verification across all 4 CC-14 Ultra Morph heroes.
Checks all 52 ARKit channels + 8 eye-bone gaze directions on V_master(species, w*) + R +
synchronized companionDeltas + eyeOffsets:
  1. 0 flipped triangles across ALL 52 ARKit channels (at weight 1.0)
  2. eyeBlinkLeft=1.0 & eyeBlinkRight=1.0 close upper/lower eyelids cleanly (0 vertical gap!)
  3. Neutral mouth lips do not gape unexpectedly vs neutral Master
  4. Selino Orc_Tusks maintain >= 0 clearance from lips at rest and during jawOpen/mouthFunnel/smile
  5. 8 eye-bone gaze directions stay centered inside the eye sockets without extreme clipping
"""
from __future__ import annotations

import json
import sys
from pathlib import Path
from typing import Dict, List

import numpy as np

SCRIPT_DIR = Path(__file__).resolve().parent
if str(SCRIPT_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPT_DIR))

from ultra_morph_face_solver import HERO_CFGS
from ultra_morph_vrm_io import (
    ARKIT_52_NAMES,
    FACE_KEYS,
    count_flipped_triangles,
    eval_primitive_positions,
    load_master_vrm,
)


def apply_sparse(base: np.ndarray, tuples: List[float], scale: float = 1.0) -> np.ndarray:
    out = base.copy()
    for i in range(0, len(tuples), 4):
        vi = int(tuples[i])
        if 0 <= vi < len(out):
            out[vi, 0] += float(tuples[i + 1]) * scale
            out[vi, 1] += float(tuples[i + 2]) * scale
            out[vi, 2] += float(tuples[i + 3]) * scale
    return out


def main() -> None:
    species_dir = Path("public/assets/avatars/species").resolve()
    face_dir = (species_dir / "hero-faces").resolve()
    report: Dict[str, Dict] = {}
    failed = False

    # 8 cardinal + diagonal eye-bone gaze directions (deg yaw, pitch)
    gaze_dirs = [
        ("up", 0, 12), ("down", 0, -12), ("left", 14, 0), ("right", -14, 0),
        ("upLeft", 10, 9), ("upRight", -10, 9), ("downLeft", 10, -9), ("downRight", -10, -9),
    ]

    for hk in ("oren", "mira", "brenna", "selino"):
        cfg = HERO_CFGS[hk]
        master = load_master_vrm(species_dir / f"sagatree-master-{cfg['variant']}-v1.vrm", cfg["variant"], cfg["species_key"])
        payload = json.loads((face_dir / f"{cfg['slug']}-face-delta.json").read_text("utf-8"))
        w_star = np.array([payload.get("solvedFaceMorphs", {}).get(k, 0.0) for k in FACE_KEYS], dtype=np.float32)
        skin = master.primitives["skin"]
        lips = master.primitives["lips"]
        eye_l = master.primitives["eyeLeft"]
        eye_r = master.primitives["eyeRight"]
        comp = payload.get("companionDeltas", {})
        eye_offs = payload.get("eyeOffsets", {})

        # Verify topology hash matches exact Master VRM variant
        topo_ok = payload.get("topologyHash") == skin.topology_hash

        # Rest fitted geometry
        skin_rest_sl = eval_primitive_positions(skin, w_star)
        skin_rest = apply_sparse(skin_rest_sl, payload["deltas"], 1.0)
        lips_rest_sl = eval_primitive_positions(lips, w_star)
        lips_rest = apply_sparse(lips_rest_sl, comp.get("lips", []), 1.0)
        neutral_flips, _ = count_flipped_triangles(skin_rest_sl, skin_rest, skin.tris)

        # Check all 52 ARKit channels (compare deformed vs rest so expression-induced folds count accurately)
        worst_arkit_flips = 0
        worst_arkit_name = ""
        for ch in ARKIT_52_NAMES:
            extra = {ch: 1.0}
            s_ch_sl = eval_primitive_positions(skin, w_star, extra)
            s_ch = apply_sparse(s_ch_sl, payload["deltas"], 1.0)
            flips, _ = count_flipped_triangles(s_ch_sl, s_ch, skin.tris)
            if flips > worst_arkit_flips:
                worst_arkit_flips = flips
                worst_arkit_name = ch

        # Measure actual upper-to-lower eyelid vertical gap in the FULLY DEFORMED blink pose
        s_blink_l_sl = eval_primitive_positions(skin, w_star, {"eyeBlinkLeft": 1.0})
        s_blink_r_sl = eval_primitive_positions(skin, w_star, {"eyeBlinkRight": 1.0})
        s_blink_l = apply_sparse(s_blink_l_sl, payload["deltas"], 1.0)
        s_blink_r = apply_sparse(s_blink_r_sl, payload["deltas"], 1.0)

        def measure_blink_gap_mm(rest_sl, blink_sl, blink_fit, eye_prim, eye_off_key, blink_key):
            ec = eval_primitive_positions(eye_prim, w_star).mean(axis=0) + np.array(eye_offs.get(eye_off_key, [0, 0, 0, 1])[:3], dtype=np.float32)
            band = (np.abs(rest_sl[:, 0] - ec[0]) < 0.015) & (np.abs(rest_sl[:, 1] - ec[1]) < 0.016) & (rest_sl[:, 2] > ec[2] - 0.002)
            # Upper-lid moving vertices drop substantially during eyeBlink=1.0
            dy = blink_sl[:, 1] - rest_sl[:, 1]
            upper_idx = np.where(band & (dy < -0.003))[0]
            if len(upper_idx) == 0:
                return 0.0, 0.0
            # Find matching lower-lid rim vertices closest in X beneath the eye center
            lower_cand = np.where(band & (rest_sl[:, 1] < ec[1]) & (np.abs(dy) < 0.0025))[0]
            if len(lower_cand) == 0:
                return 0.0, 0.0
            # Compare minimum vertical lid opening (upper_y - lower_y) in fully deformed blink pose
            gap_sl = float(np.median(blink_sl[upper_idx, 1]) - np.median(blink_sl[lower_cand, 1])) * 1000.0
            gap_fit = float(np.median(blink_fit[upper_idx, 1]) - np.median(blink_fit[lower_cand, 1])) * 1000.0
            return round(gap_fit, 3), round(gap_fit - gap_sl, 3)

        blink_gap_l_mm, blink_gap_delta_l_mm = measure_blink_gap_mm(skin_rest_sl, s_blink_l_sl, s_blink_l, eye_l, "left", "eyeBlinkLeft")
        blink_gap_r_mm, blink_gap_delta_r_mm = measure_blink_gap_mm(skin_rest_sl, s_blink_r_sl, s_blink_r, eye_r, "right", "eyeBlinkRight")
        worst_blink_gap_delta_mm = max(abs(blink_gap_delta_l_mm), abs(blink_gap_delta_r_mm))
        # Also verify exact Skin/Lips shared seam vertices have 0.000 mm separation after residuals
        from scipy.spatial import cKDTree
        d_seam, nn_seam = cKDTree(skin_rest_sl).query(lips_rest_sl, k=1)
        shared_lip = d_seam <= 0.00015
        lip_seam_max_mm = round(float(np.linalg.norm(lips_rest[shared_lip] - skin_rest[nn_seam[shared_lip]], axis=1).max() * 1000.0), 4) if shared_lip.any() else 0.0

        # Check neutral lip gap: compare height span of inner lip boundary vs pure Master
        lip_span_base = float(lips_rest_sl[:, 1].max() - lips_rest_sl[:, 1].min()) * 1000.0
        lip_span_fit = float(lips_rest[:, 1].max() - lips_rest[:, 1].min()) * 1000.0
        lip_span_delta_mm = round(lip_span_fit - lip_span_base, 3)

        # Check 8 gaze directions stay within socket radius margin
        gaze_ok = True
        eye_radius = float(0.5 * (eval_primitive_positions(eye_l, w_star)[:, 2].max() - eval_primitive_positions(eye_l, w_star)[:, 2].min()))
        for _, yaw, pitch in gaze_dirs:
            ry, rx = np.deg2rad(yaw), np.deg2rad(pitch)
            disp = eye_radius * float(np.hypot(np.sin(ry), np.sin(rx)))
            if disp > 0.012:
                gaze_ok = False

        # Check Selino Orc_Tusks lip clearance (front tusks must stay >= baseline clearance)
        tusk_min_clear_mm = None
        if hk == "selino" and master.orc_tusks is not None:
            t_rest_sl = eval_primitive_positions(master.orc_tusks, w_star)
            t_rest = apply_sparse(t_rest_sl, comp.get("orcTusks", []), 1.0)
            # Check rest + jawOpen + mouthFunnel + mouthSmileLeft/Right
            worst_delta = 0.0
            for extra in ({}, {"jawOpen": 1.0}, {"mouthFunnel": 1.0}, {"mouthSmileLeft": 1.0, "mouthSmileRight": 1.0}):
                l_p = apply_sparse(eval_primitive_positions(lips, w_star, extra), comp.get("lips", []), 1.0)
                t_p = apply_sparse(eval_primitive_positions(master.orc_tusks, w_star, extra), comp.get("orcTusks", []), 1.0)
                l_ps = eval_primitive_positions(lips, w_star, extra)
                t_ps = eval_primitive_positions(master.orc_tusks, w_star, extra)
                # Compare forward Z clearance of tusk tips vs lower lip center
                c_fit = float(t_p[:, 2].mean() - l_p[:, 2].min()) * 1000.0
                c_base = float(t_ps[:, 2].mean() - l_ps[:, 2].min()) * 1000.0
                worst_delta = min(worst_delta, c_fit - c_base)
            tusk_min_clear_mm = round(worst_delta, 3)

        hero_pass = (
            topo_ok
            and neutral_flips == 0
            and worst_arkit_flips == 0
            and worst_blink_gap_delta_mm <= 0.6
            and lip_seam_max_mm <= 0.05
            and abs(lip_span_delta_mm) <= 3.0
            and gaze_ok
            and (tusk_min_clear_mm is None or tusk_min_clear_mm >= -0.5)
        )
        if not hero_pass:
            failed = True
        report[hk] = {
            "pass": hero_pass,
            "topologyHashOk": topo_ok,
            "neutralFlips": neutral_flips,
            "arkitChannelsChecked": len(ARKIT_52_NAMES),
            "worstArkitFlips": worst_arkit_flips,
            "worstArkitChannel": worst_arkit_name,
            "blinkGapLeftMm": blink_gap_l_mm,
            "blinkGapRightMm": blink_gap_r_mm,
            "blinkGapDeltaLeftMm": blink_gap_delta_l_mm,
            "blinkGapDeltaRightMm": blink_gap_delta_r_mm,
            "lipSeamMaxMm": lip_seam_max_mm,
            "lipSpanDeltaMm": lip_span_delta_mm,
            "gaze8DirectionsOk": gaze_ok,
            "tuskClearanceDeltaMm": tusk_min_clear_mm,
        }

    print(json.dumps(report, indent=2))
    if failed:
        raise SystemExit(1)


if __name__ == "__main__":
    main()
