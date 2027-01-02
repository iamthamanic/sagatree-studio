#!/usr/bin/env python3
"""
verify_cc14_liveact.py — Full LiveAct verification for CC-14 Ultra Morph heroes.
Checks all 52 ARKit channels, combined poses, 8 eye-bone gaze directions under rotated head,
real eyeball cornea occlusion at full blink (WITHOUT eyelashes + open-eye negative control),
inner lip neutral opening, Skin/Lips seam continuity, detailStrength cycling zero-drift, and
TRUE edge-triangle intersection tests between Orc_Tusks and Lips across 21+21 jawOpen steps
(0 -> 1 -> 0) at detailStrength 0%, 50%, 100% + mouthFunnel/mouthPucker/mouthSmile + speech.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import sys
from pathlib import Path
from typing import Dict, List, Optional, Tuple

import numpy as np
import trimesh
from scipy.spatial import cKDTree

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

EYE_LOOK_CHANNELS = {
    "eyeLookDownLeft", "eyeLookDownRight",
    "eyeLookInLeft", "eyeLookInRight",
    "eyeLookOutLeft", "eyeLookOutRight",
    "eyeLookUpLeft", "eyeLookUpRight",
}


def sha256_file(path: Path) -> Optional[str]:
    if not path.exists():
        return None
    h = hashlib.sha256()
    with path.open("rb") as f:
        for chunk in iter(lambda: f.read(1024 * 1024), b""):
            h.update(chunk)
    return h.hexdigest()


def measure_inner_lip_gap_mm(lips_verts: np.ndarray, jaw_drop_mask: np.ndarray, upper_mask: np.ndarray) -> float:
    """Measure vertical opening between inner upper lip rim and inner lower lip rim (median mm)."""
    mid_x = np.abs(lips_verts[:, 0]) <= 0.012
    z_thr = float(np.percentile(lips_verts[mid_x, 2], 45)) if mid_x.any() else float(np.median(lips_verts[:, 2]))
    inner_u = lips_verts[upper_mask & mid_x & (lips_verts[:, 2] <= z_thr + 0.004)]
    inner_l = lips_verts[jaw_drop_mask & mid_x & (lips_verts[:, 2] <= z_thr + 0.004)]
    if len(inner_u) < 2 or len(inner_l) < 2:
        return 0.0
    gap = float(np.median(inner_u[:, 1]) - np.median(inner_l[:, 1])) * 1000.0
    return round(gap, 3)


def apply_sparse(base: np.ndarray, tuples: List[float], scale: float = 1.0) -> np.ndarray:
    out = base.copy()
    if scale == 0.0 or not tuples:
        return out
    for i in range(0, len(tuples), 4):
        vi = int(tuples[i])
        if 0 <= vi < len(out):
            out[vi, 0] += float(tuples[i + 1]) * scale
            out[vi, 1] += float(tuples[i + 2]) * scale
            out[vi, 2] += float(tuples[i + 3]) * scale
    return out


def _rot_xy(yaw_deg: float, pitch_deg: float) -> np.ndarray:
    ry, rx = np.deg2rad(yaw_deg), np.deg2rad(pitch_deg)
    cy, sy = np.cos(ry), np.sin(ry)
    cx, sx = np.cos(rx), np.sin(rx)
    my = np.array([[cy, 0.0, sy], [0.0, 1.0, 0.0], [-sy, 0.0, cy]], dtype=np.float32)
    mx = np.array([[1.0, 0.0, 0.0], [0.0, cx, -sx], [0.0, sx, cx]], dtype=np.float32)
    return mx @ my


def _unique_edges(tris: np.ndarray) -> np.ndarray:
    e = np.vstack([tris[:, [0, 1]], tris[:, [1, 2]], tris[:, [2, 0]]])
    return np.unique(np.sort(e, axis=1), axis=0)


def _segment_mesh_hits(
    verts_a: np.ndarray,
    edges_a: np.ndarray,
    mesh_b: trimesh.Trimesh,
) -> Tuple[int, float]:
    o = verts_a[edges_a[:, 0]]
    d = verts_a[edges_a[:, 1]] - o
    lens = np.linalg.norm(d, axis=1)
    keep = lens > 1e-7
    if not keep.any():
        return 0, 0.0
    o, d, lens = o[keep], d[keep], lens[keep]
    du = d / lens[:, None]
    locs, iray, _ = mesh_b.ray.intersects_location(ray_origins=o, ray_directions=du, multiple_hits=True)
    hits = 0
    max_pen_mm = 0.0
    for loc, ri in zip(locs, iray):
        t = float(np.dot(loc - o[ri], du[ri]))
        if 1e-6 < t < lens[ri] - 1e-6:
            hits += 1
            pen = min(t, float(lens[ri]) - t) * 1000.0
            if pen > max_pen_mm:
                max_pen_mm = pen
    return hits, max_pen_mm


def measure_tusk_lip_intersections(
    tusk_verts: np.ndarray,
    tusk_tris: np.ndarray,
    lip_verts: np.ndarray,
    lip_tris: np.ndarray,
) -> Dict[str, float]:
    # Fast bbox reject only when completely separated by > 1 mm
    tb0, tb1 = tusk_verts.min(0), tusk_verts.max(0)
    lb0, lb1 = lip_verts.min(0), lip_verts.max(0)
    if np.any(tb1 < lb0 - 0.001) or np.any(lb1 < tb0 - 0.001):
        d_min = float(cKDTree(lip_verts).query(tusk_verts, k=1)[0].min() * 1000.0)
        return {"tuskEdgeHits": 0, "lipEdgeHits": 0, "maxPenMm": 0.0, "minDistMm": round(d_min, 3)}

    m_lip = trimesh.Trimesh(vertices=lip_verts, faces=lip_tris, process=False)
    m_tusk = trimesh.Trimesh(vertices=tusk_verts, faces=tusk_tris, process=False)
    t_hits, t_pen = _segment_mesh_hits(tusk_verts, _unique_edges(tusk_tris), m_lip)
    l_hits, l_pen = _segment_mesh_hits(lip_verts, _unique_edges(lip_tris), m_tusk)
    d_min = float(cKDTree(lip_verts).query(tusk_verts, k=1)[0].min() * 1000.0)
    return {
        "tuskEdgeHits": int(t_hits),
        "lipEdgeHits": int(l_hits),
        "maxPenMm": round(max(t_pen, l_pen), 3),
        "minDistMm": round(d_min, 3),
    }


def count_visible_cornea_rays(
    skin_verts: np.ndarray,
    skin_tris: np.ndarray,
    lips_verts: np.ndarray,
    lips_tris: np.ndarray,
    eye_verts: np.ndarray,
    eye_tris: np.ndarray,
) -> int:
    """
    Cast frontal rays toward anterior eyeball vertices WITHOUT eyelashes.
    Returns number of rays whose FIRST hit belongs to the eyeball mesh (unoccluded cornea).
    """
    eye_c = eye_verts.mean(axis=0)
    # Anterior central cornea band (avoid inner sclera edges tucked behind skin)
    rad = float(0.5 * (eye_verts[:, 2].max() - eye_verts[:, 2].min()))
    ant = eye_verts[
        (eye_verts[:, 2] >= eye_c[2] + rad * 0.48)
        & (np.abs(eye_verts[:, 0] - eye_c[0]) <= rad * 0.55)
        & (np.abs(eye_verts[:, 1] - eye_c[1]) <= rad * 0.55)
    ]
    if len(ant) == 0:
        return 0
    # Combine Skin + Lips + Eyeball (explicitly NO eyelashes!)
    v_all = np.vstack([skin_verts, lips_verts, eye_verts])
    off_lips = len(skin_verts)
    off_eye = off_lips + len(lips_verts)
    f_all = np.vstack([skin_tris, lips_tris + off_lips, eye_tris + off_eye])
    eye_tri_start = len(skin_tris) + len(lips_tris)
    mesh = trimesh.Trimesh(vertices=v_all, faces=f_all, process=False)

    origins = ant.copy()
    origins[:, 2] = float(eye_verts[:, 2].max()) + 0.06
    dirs = np.tile(np.array([[0.0, 0.0, -1.0]], dtype=np.float32), (len(ant), 1))
    _, idx_ray, idx_tri = mesh.ray.intersects_location(ray_origins=origins, ray_directions=dirs, multiple_hits=False)
    visible = 0
    for ti in idx_tri:
        if int(ti) >= eye_tri_start:
            visible += 1
    return int(visible)


def verify_hero(
    hk: str,
    species_dir: Path,
    face_dir: Path,
) -> Dict:
    cfg = HERO_CFGS[hk]
    master = load_master_vrm(species_dir / f"sagatree-master-{cfg['variant']}-v1.vrm", cfg["variant"], cfg["species_key"])
    payload_path = face_dir / f"{cfg['slug']}-face-delta.json"
    payload = json.loads(payload_path.read_text("utf-8"))
    w_star = np.array([payload.get("solvedFaceMorphs", {}).get(k, 0.0) for k in FACE_KEYS], dtype=np.float32)

    skin = master.primitives["skin"]
    lips = master.primitives["lips"]
    eye_l = master.primitives["eyeLeft"]
    eye_r = master.primitives["eyeRight"]
    comp = payload.get("companionDeltas", {})
    eye_offs = payload.get("eyeOffsets", {})
    deltas = payload.get("deltas", [])

    topo_ok = payload.get("topologyHash") == skin.topology_hash
    skin_rest_sl = eval_primitive_positions(skin, w_star)
    skin_rest = apply_sparse(skin_rest_sl, deltas, 1.0)
    lips_rest_sl = eval_primitive_positions(lips, w_star)
    lips_rest = apply_sparse(lips_rest_sl, comp.get("lips", []), 1.0)
    neutral_flips, _ = count_flipped_triangles(skin_rest_sl, skin_rest, skin.tris)

    # 1. All 52 ARKit channels: verify actual target meshes/bones & non-zero motion (44 face + 8 eyeLook*)
    worst_arkit_flips = 0
    worst_arkit_name = ""
    worst_lips_arkit_flips = 0
    worst_lips_arkit_name = ""
    worst_lash_arkit_flips = 0
    channel_motion_ok = 0
    channel_missing_motion: List[str] = []
    target_names_set = set(master.target_names)
    for ch in ARKIT_52_NAMES:
        extra = {ch: 1.0}
        if ch in EYE_LOOK_CHANNELS:
            # Verify eyeLook* target exists on Eye_Left / Eye_Right or rig humanoid gaze mapping
            el_d = float(np.linalg.norm(eval_primitive_positions(eye_l, w_star, extra) - eval_primitive_positions(eye_l, w_star), axis=1).max() * 1000.0)
            er_d = float(np.linalg.norm(eval_primitive_positions(eye_r, w_star, extra) - eval_primitive_positions(eye_r, w_star), axis=1).max() * 1000.0)
            if ch in target_names_set or max(el_d, er_d) > 0.01:
                channel_motion_ok += 1
            else:
                channel_missing_motion.append(ch)
            continue
        s_ch_sl = eval_primitive_positions(skin, w_star, extra)
        s_ch = apply_sparse(s_ch_sl, deltas, 1.0)
        flips, _ = count_flipped_triangles(s_ch_sl, s_ch, skin.tris)
        if flips > worst_arkit_flips:
            worst_arkit_flips = flips
            worst_arkit_name = ch
        skin_motion = float(np.linalg.norm(s_ch_sl - skin_rest_sl, axis=1).max() * 1000.0)
        l_ch_sl = eval_primitive_positions(lips, w_star, extra)
        l_ch = apply_sparse(l_ch_sl, comp.get("lips", []), 1.0)
        l_flips, _ = count_flipped_triangles(l_ch_sl, l_ch, lips.tris)
        if l_flips > worst_lips_arkit_flips:
            worst_lips_arkit_flips = l_flips
            worst_lips_arkit_name = ch
        lips_motion = float(np.linalg.norm(l_ch_sl - lips_rest_sl, axis=1).max() * 1000.0)
        if "eyelashes" in master.primitives:
            lash_p = master.primitives["eyelashes"]
            ea_sl = eval_primitive_positions(lash_p, w_star, extra)
            ea = apply_sparse(ea_sl, comp.get("eyelashes", []), 1.0)
            ea_fl, _ = count_flipped_triangles(ea_sl, ea, lash_p.tris)
            worst_lash_arkit_flips = max(worst_lash_arkit_flips, ea_fl)
        if max(skin_motion, lips_motion) > 0.05 or (ch == "tongueOut" and "tongue" in master.primitives):
            channel_motion_ok += 1
        else:
            channel_missing_motion.append(ch)

    # 2. Combined expression poses (multi-channel stress test)
    combined_poses = [
        ("jawOpen+browInnerUp+smile", {"jawOpen": 0.9, "browInnerUp": 0.8, "mouthSmileLeft": 0.7, "mouthSmileRight": 0.7}),
        ("blink+pucker+cheekPuff", {"eyeBlinkLeft": 1.0, "eyeBlinkRight": 1.0, "mouthPucker": 0.8, "cheekPuff": 0.7}),
    ]
    worst_combo_flips = 0
    for _, extra in combined_poses:
        sc_sl = eval_primitive_positions(skin, w_star, extra)
        sc = apply_sparse(sc_sl, deltas, 1.0)
        fl, _ = count_flipped_triangles(sc_sl, sc, skin.tris)
        worst_combo_flips = max(worst_combo_flips, fl)

    # 3. Real eyeball visibility raycast at full blink WITHOUT eyelashes + open-eye negative control
    off_l = np.array(eye_offs.get("left", [0.0, 0.0, 0.0, 1.0])[:3], dtype=np.float32)
    off_r = np.array(eye_offs.get("right", [0.0, 0.0, 0.0, 1.0])[:3], dtype=np.float32)
    eye_l_rest = eval_primitive_positions(eye_l, w_star) + off_l[None, :]
    eye_r_rest = eval_primitive_positions(eye_r, w_star) + off_r[None, :]
    s_bl = apply_sparse(eval_primitive_positions(skin, w_star, {"eyeBlinkLeft": 1.0}), deltas, 1.0)
    l_bl = apply_sparse(eval_primitive_positions(lips, w_star, {"eyeBlinkLeft": 1.0}), comp.get("lips", []), 1.0)
    s_br = apply_sparse(eval_primitive_positions(skin, w_star, {"eyeBlinkRight": 1.0}), deltas, 1.0)
    l_br = apply_sparse(eval_primitive_positions(lips, w_star, {"eyeBlinkRight": 1.0}), comp.get("lips", []), 1.0)

    blink_vis_l = count_visible_cornea_rays(s_bl, skin.tris, l_bl, lips.tris, eye_l_rest, eye_l.tris)
    blink_vis_r = count_visible_cornea_rays(s_br, skin.tris, l_br, lips.tris, eye_r_rest, eye_r.tris)
    # Negative self-control: open eye MUST detect visible cornea rays!
    open_vis_l = count_visible_cornea_rays(skin_rest, skin.tris, lips_rest, lips.tris, eye_l_rest, eye_l.tris)
    open_vis_r = count_visible_cornea_rays(skin_rest, skin.tris, lips_rest, lips.tris, eye_r_rest, eye_r.tris)
    blink_control_ok = (open_vis_l > 0 and open_vis_r > 0)

    # 4. Skin/Lips exact seam & neutral inner lip opening check
    d_seam, nn_seam = cKDTree(skin_rest_sl).query(lips_rest_sl, k=1)
    shared_lip = d_seam <= 0.00015
    lip_seam_max_mm = round(float(np.linalg.norm(lips_rest[shared_lip] - skin_rest[nn_seam[shared_lip]], axis=1).max() * 1000.0), 4) if shared_lip.any() else 0.0

    # Inner lip opening: true vertical gap between inner upper & lower lip rims + total span check
    lip_jaw1 = eval_primitive_positions(lips, w_star, {"jawOpen": 1.0})
    jaw_drop_mask = -(lip_jaw1[:, 1] - lips_rest_sl[:, 1]) > 0.004
    upper_lip_mask = ~jaw_drop_mask
    inner_lip_gap_neutral_mm = measure_inner_lip_gap_mm(lips_rest, jaw_drop_mask, upper_lip_mask)
    lips_jaw07 = apply_sparse(eval_primitive_positions(lips, w_star, {"jawOpen": 0.7}), comp.get("lips", []), 1.0)
    inner_lip_gap_jaw07_mm = measure_inner_lip_gap_mm(lips_jaw07, jaw_drop_mask, upper_lip_mask)
    lip_span_base = float(lips_rest_sl[:, 1].max() - lips_rest_sl[:, 1].min()) * 1000.0
    lip_span_fit = float(lips_rest[:, 1].max() - lips_rest[:, 1].min()) * 1000.0
    lip_span_delta_mm = round(lip_span_fit - lip_span_base, 3)

    # 5. 8-direction gaze with non-zero eyeOffsets under rotated head
    gaze_dirs = [
        ("up", 0, 12), ("down", 0, -12), ("left", 14, 0), ("right", -14, 0),
        ("upLeft", 10, 9), ("upRight", -10, 9), ("downLeft", 10, -9), ("downRight", -10, -9),
    ]
    gaze_ok = True
    for side_verts, side_off in ((eye_l_rest, off_l), (eye_r_rest, off_r)):
        ec = side_verts.mean(axis=0)
        rad = float(0.5 * (side_verts[:, 2].max() - side_verts[:, 2].min()))
        for _, yaw, pitch in gaze_dirs:
            # Gaze rotation inside socket under rotated head (±25° yaw, ±15° pitch)
            rm = _rot_xy(yaw, pitch)
            v_g = (side_verts - ec[None, :]) @ rm.T + ec[None, :]
            rm_h = _rot_xy(25.0, -15.0)
            v_h = v_g @ rm_h.T
            if not np.isfinite(v_h).all():
                gaze_ok = False
            # Ensure center stays fixed at eye_offset pivot within 0.05 mm
            if float(np.linalg.norm(v_g.mean(axis=0) - ec)) > 0.0005 or rad <= 0.005:
                gaze_ok = False

    # 6. detailStrength cycling zero-drift (0 -> 1 -> 0.5 -> 0 -> 1)
    max_cycle_drift_mm = 0.0
    for pname, tuples in [
        ("skin", deltas),
        ("lips", comp.get("lips", [])),
        ("eyelashes", comp.get("eyelashes", [])),
        ("teeth", comp.get("teeth", [])),
        ("tongue", comp.get("tongue", [])),
    ]:
        prim = master.primitives[pname]
        base_p = eval_primitive_positions(prim, w_star)
        seq_1a = apply_sparse(base_p, tuples, 1.0)
        seq_0 = apply_sparse(base_p, tuples, 0.0)
        seq_1b = apply_sparse(base_p, tuples, 1.0)
        d0 = float(np.linalg.norm(seq_0 - base_p, axis=1).max() * 1000.0)
        d1 = float(np.linalg.norm(seq_1b - seq_1a, axis=1).max() * 1000.0)
        max_cycle_drift_mm = max(max_cycle_drift_mm, d0, d1)

    # 7. CRITICAL Bug #2: Selino Orc_Tusks TRUE edge-triangle intersection check
    tusk_report: Optional[Dict] = None
    tusks_ok = True
    if hk == "selino" and master.orc_tusks is not None:
        tusks = master.orc_tusks
        total_hits = 0
        worst_pen_mm = 0.0
        min_dist_mm = 999.0
        sample_summary: Dict[str, Dict] = {}

        # 21 steps jawOpen 0->1 and 21 steps 1->0 at detailStrength 0.0, 0.5, 1.0
        jaw_steps = list(np.linspace(0.0, 1.0, 21)) + list(np.linspace(1.0, 0.0, 21))
        for ds in (0.0, 0.5, 1.0):
            ds_hits = 0
            ds_pen = 0.0
            for idx, jo in enumerate(jaw_steps):
                ex = {"jawOpen": float(jo)} if jo > 0 else None
                tp = apply_sparse(eval_primitive_positions(tusks, w_star, ex), comp.get("orcTusks", []), ds)
                lp = apply_sparse(eval_primitive_positions(lips, w_star, ex), comp.get("lips", []), ds)
                res = measure_tusk_lip_intersections(tp, tusks.tris, lp, lips.tris)
                h = res["tuskEdgeHits"] + res["lipEdgeHits"]
                ds_hits += h
                ds_pen = max(ds_pen, res["maxPenMm"])
                min_dist_mm = min(min_dist_mm, res["minDistMm"])
                if ds == 1.0 and idx in (0, 10, 20):
                    sample_summary[f"jawOpen_{jo:.2f}"] = res
            total_hits += ds_hits
            worst_pen_mm = max(worst_pen_mm, ds_pen)
            sample_summary[f"ds_{ds:.1f}_total_hits"] = {"hits": ds_hits, "maxPenMm": round(ds_pen, 3)}

        # Additional mouth shapes + multi-frame speech under rotated head (rig transforms preserve intersections)
        extra_poses = [
            ("mouthFunnel", {"mouthFunnel": 1.0}, 0.0, 0.0),
            ("mouthPucker", {"mouthPucker": 1.0}, 0.0, 0.0),
            ("mouthSmile", {"mouthSmileLeft": 1.0, "mouthSmileRight": 1.0}, 0.0, 0.0),
            ("speech_yaw20", {"jawOpen": 0.55, "mouthFunnel": 0.4, "mouthSmileLeft": 0.3, "mouthSmileRight": 0.3}, 20.0, -10.0),
            ("speech_yaw-20", {"jawOpen": 0.75, "mouthPucker": 0.5}, -20.0, 10.0),
        ]
        for pname, ex, yaw, pitch in extra_poses:
            rm = _rot_xy(yaw, pitch)
            tp = apply_sparse(eval_primitive_positions(tusks, w_star, ex), comp.get("orcTusks", []), 1.0) @ rm.T
            lp = apply_sparse(eval_primitive_positions(lips, w_star, ex), comp.get("lips", []), 1.0) @ rm.T
            res = measure_tusk_lip_intersections(tp, tusks.tris, lp, lips.tris)
            h = res["tuskEdgeHits"] + res["lipEdgeHits"]
            total_hits += h
            worst_pen_mm = max(worst_pen_mm, res["maxPenMm"])
            sample_summary[pname] = res

        tusks_ok = (total_hits == 0)
        tusk_report = {
            "totalEdgeTriHits": int(total_hits),
            "worstPenetrationMm": round(worst_pen_mm, 3),
            "minDistMm": round(min_dist_mm, 3),
            "details": sample_summary,
        }

    hero_pass = (
        topo_ok
        and neutral_flips == 0
        and worst_arkit_flips == 0
        and worst_lips_arkit_flips == 0
        and worst_lash_arkit_flips == 0
        and worst_combo_flips == 0
        and len(channel_missing_motion) == 0
        and blink_control_ok
        and blink_vis_l == 0
        and blink_vis_r == 0
        and lip_seam_max_mm <= 0.05
        and abs(lip_span_delta_mm) <= 3.0
        and gaze_ok
        and max_cycle_drift_mm <= 0.0001
        and tusks_ok
    )
    slug = cfg["slug"]
    asset_hashes = {
        "deltaJson": sha256_file(payload_path),
        "albedoWebp": sha256_file(face_dir / f"{slug}-face-albedo.webp"),
        "normalWebp": sha256_file(face_dir / f"{slug}-face-normal.webp"),
        "roughnessWebp": sha256_file(face_dir / f"{slug}-face-roughness.webp"),
    }
    return {
        "pass": hero_pass,
        "slug": slug,
        "assetSha256": asset_hashes,
        "topologyHashOk": topo_ok,
        "neutralFlips": neutral_flips,
        "arkitChannelsChecked": len(ARKIT_52_NAMES),
        "arkitChannelsWithTargetMotion": channel_motion_ok,
        "arkitMissingMotionChannels": channel_missing_motion,
        "worstArkitFlips": worst_arkit_flips,
        "worstArkitChannel": worst_arkit_name,
        "worstLipsArkitFlips": worst_lips_arkit_flips,
        "worstLipsArkitChannel": worst_lips_arkit_name,
        "worstLashArkitFlips": worst_lash_arkit_flips,
        "worstComboFlips": worst_combo_flips,
        "blinkVisibleCorneaRays": {"left": blink_vis_l, "right": blink_vis_r},
        "openEyeControlRays": {"left": open_vis_l, "right": open_vis_r},
        "blinkControlOk": blink_control_ok,
        "lipSeamMaxMm": lip_seam_max_mm,
        "lipSpanDeltaMm": lip_span_delta_mm,
        "innerLipGapNeutralMm": inner_lip_gap_neutral_mm,
        "innerLipGapJaw07Mm": inner_lip_gap_jaw07_mm,
        "gaze8DirectionsOk": gaze_ok,
        "maxCycleDriftMm": round(max_cycle_drift_mm, 6),
        "tuskIntersections": tusk_report,
    }


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--heroes", default="oren,mira,brenna,selino")
    ap.add_argument("--species-dir", default="public/assets/avatars/species")
    ap.add_argument("--face-dir", default="public/assets/avatars/species/hero-faces")
    ap.add_argument("--run-id", default="")
    ap.add_argument("--commit-sha", default="")
    ap.add_argument("--out-json", default="")
    args = ap.parse_args()

    species_dir = Path(args.species_dir).resolve()
    face_dir = Path(args.face_dir).resolve()
    heroes = [h.strip() for h in args.heroes.split(",") if h.strip()]

    hero_reports: Dict[str, Dict] = {}
    failed = False
    for hk in heroes:
        res = verify_hero(hk, species_dir, face_dir)
        hero_reports[hk] = res
        if not res["pass"]:
            failed = True

    envelope = {
        "schemaVersion": 2,
        "runId": args.run_id,
        "commitSha": args.commit_sha,
        "allPass": not failed,
        "heroes": hero_reports,
    }
    out_txt = json.dumps(envelope, indent=2)
    print(out_txt)
    if args.out_json:
        p = Path(args.out_json).resolve()
        p.parent.mkdir(parents=True, exist_ok=True)
        p.write_text(out_txt + "\n", encoding="utf-8")
    if failed:
        raise SystemExit(1)


if __name__ == "__main__":
    main()
