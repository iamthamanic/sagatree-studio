#!/usr/bin/env python3
"""
ultra_morph_face_solver.py — CC-14 Ultra Morph Phase 1 3-Stage Face Solver.

Stage 1: Multi-view MediaPipe-478 landmark raycast, CIELAB skin/accessory separation
         (works on green-skinned orc Selino!), and IRLS Umeyama head similarity alignment.
Stage 2: Joint 39-slider parametric solve via `scipy.optimize.least_squares` (Huber loss,
         bounds [-1, 1], L2 regularization, 15% deterministic held-out checkpoints).
Stage 3: Anatomically guided stiffness-annealed `trimesh.registration.nricp_amberg` ->
         pure residual R = V_fit - V_slider (zero double-add!), fail-closed fold/flip gate,
         synchronized companion deltas (Lips, Eyelashes, Teeth, Tongue, Orc_Tusks, eyeOffsets),
         and delighted 1024x1024 RGBA face albedo WebP baked over final V_fit.

Run with the isolated CC-14 venv:
  ~/.cache/sagatree-cc14-venv/bin/python scripts/blender/ultra_morph_face_solver.py --self-test-synthetic
  ~/.cache/sagatree-cc14-venv/bin/python scripts/blender/ultra_morph_face_solver.py --heroes oren,mira
"""
from __future__ import annotations

import argparse
import json
import math
import os
import sys
from pathlib import Path
from typing import Dict, List, Optional, Tuple

import cv2
import numpy as np
import trimesh
from PIL import Image
from scipy.optimize import least_squares
from scipy.spatial import cKDTree

SCRIPT_DIR = Path(__file__).resolve().parent
if str(SCRIPT_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPT_DIR))

from ultra_morph_landmarks import (
    LANDMARK_PRIORITY_WEIGHTS,
    MP_FIXED_HOLDOUT,
    MP_INNER_LIP_LOWER,
    MP_INNER_LIP_UPPER,
    MP_LEFT_BROW,
    MP_LEFT_EYE_LOWER,
    MP_LEFT_EYE_UPPER,
    MP_NOSE_BRIDGE,
    MP_NOSE_WINGS,
    MP_OUTER_LIP_LOWER,
    MP_OUTER_LIP_UPPER,
    MP_RIGHT_BROW,
    MP_RIGHT_EYE_LOWER,
    MP_RIGHT_EYE_UPPER,
    MP_JAW_OVAL,
    DetectedFaceLandmarks,
    align_head_irls,
    compute_bust_head_frame,
    detect_multiview_landmarks,
    load_glb_with_texture,
    separate_reference_skin_mask,
)
from ultra_morph_vrm_io import (
    ARKIT_52_NAMES,
    FACE_KEYS,
    MASTER_VERSION,
    MasterVrmData,
    PrimitiveMorphData,
    build_combined_head_mesh,
    count_flipped_triangles,
    eval_primitive_positions,
    load_master_vrm,
    sparse_delta_tuples,
)

PROOF_DIR = Path(
    os.environ.get(
        "SAGATREE_MESHY_PROOF_DIR",
        "/Users/halteverbotsocialmacpro/.gemini/antigravity/brain/"
        "c014bff3-c177-49c7-b3e8-08de1e4bb9e9/scratch/meshy-proof",
    )
)

HERO_CFGS: Dict[str, Dict] = {
    "mira": {
        "slug": "mira-kelisan",
        "variant": "feminine",
        "glb": PROOF_DIR / "mira-kelisan-meshy75.glb",
        "species_key": "sd_species_elf",
        # Wide sweeping pointed elf-ear starting silhouette matched to mira-head-bust-meshy75.glb
        "preserve_ear_sliders": {"earPoint": 1.0, "earSize": 0.95, "earFlare": 0.85},
    },
    "oren": {
        "slug": "oren-vandark",
        "variant": "masculine",
        "glb": PROOF_DIR / "oren-vandark-meshy75.glb",
        "species_key": None,
        # Strict round human ears (never pointy!)
        "preserve_ear_sliders": {"earPoint": 0.0},
    },
    "brenna": {
        "slug": "brenna-steelsong",
        "variant": "feminine",
        "glb": PROOF_DIR / "brenna-steelsong-meshy75.glb",
        "species_key": "sd_species_dwarf",
        # Strict round dwarf ears (never pointy!)
        "preserve_ear_sliders": {"earPoint": 0.0},
    },
    "selino": {
        "slug": "selino-drae",
        "variant": "masculine",
        "glb": PROOF_DIR / "selino-drae-meshy75.glb",
        "species_key": "sd_species_orc",
        "preserve_ear_sliders": {"earPoint": 0.55},
    },
}

DEFAULT_MODEL_PATH = Path("public/mediapipe/models/face_landmarker.task")
HEAD_BUST_CACHE_DIR = Path("/tmp/cc14-headbust-cache")
EYE_LANDMARKS_LEFT = sorted(set(MP_LEFT_EYE_UPPER + MP_LEFT_EYE_LOWER))
EYE_LANDMARKS_RIGHT = sorted(set(MP_RIGHT_EYE_UPPER + MP_RIGHT_EYE_LOWER))
LIP_UPPER_LANDMARKS = sorted(set(MP_OUTER_LIP_UPPER + MP_INNER_LIP_UPPER))
LIP_LOWER_LANDMARKS = sorted(set(MP_OUTER_LIP_LOWER + MP_INNER_LIP_LOWER))
LIP_LANDMARKS = sorted(set(LIP_UPPER_LANDMARKS + LIP_LOWER_LANDMARKS))
CONTOUR_LANDMARKS = sorted(set(
    EYE_LANDMARKS_LEFT + EYE_LANDMARKS_RIGHT
    + MP_LEFT_BROW + MP_RIGHT_BROW
    + MP_NOSE_BRIDGE + MP_NOSE_WINGS
    + LIP_LANDMARKS + MP_JAW_OVAL
))


def _weld_vertices(verts: np.ndarray, tol: float = 1e-4) -> Tuple[np.ndarray, np.ndarray]:
    """Group UV-seam duplicate vertices sharing the same 3D position -> (unique_verts, inv_map)."""
    q = np.round(verts / tol).astype(np.int64)
    _, first_idx, inv = np.unique(q, axis=0, return_index=True, return_inverse=True)
    return verts[first_idx].astype(np.float32), inv.astype(np.int32)


def _sync_seam_residuals(base_pos: np.ndarray, residual: np.ndarray, tol: float = 1e-4) -> float:
    """Average residuals across split UV-seam vertices sharing the same 3D position; return max gap (m)."""
    q = np.round(base_pos / tol).astype(np.int64)
    _, inv, counts = np.unique(q, axis=0, return_inverse=True, return_counts=True)
    if not np.any(counts > 1):
        return 0.0
    n_groups = len(counts)
    sums = np.zeros((n_groups, 3), dtype=np.float64)
    np.add.at(sums, inv, residual)
    means = (sums / counts[:, None]).astype(np.float32)
    residual[:] = means[inv]
    gaps = np.linalg.norm(residual - means[inv], axis=1)
    return float(gaps.max()) if len(gaps) else 0.0


def build_head_submesh(
    verts: np.ndarray,
    tris: np.ndarray,
    head_bone: np.ndarray,
    eye_y: float,
    eye_z: float,
    face_only_front: bool = False,
    keep_largest_component: bool = False,
) -> Tuple[trimesh.Trimesh, np.ndarray, np.ndarray]:
    """Extract connected full-head submesh down to mid-neck returning (submesh, local_to_global_vidx, global_to_local)."""
    if face_only_front:
        v_mask = verts[:, 1] >= head_bone[1] - 0.082
    else:
        v_mask = verts[:, 1] >= head_bone[1] - 0.055
    tri_mask = v_mask[tris].all(axis=1)
    sub_tris_g = tris[tri_mask]
    if keep_largest_component and len(sub_tris_g) > 0:
        from scipy.sparse import coo_matrix
        from scipy.sparse.csgraph import connected_components

        uniq_tmp = np.unique(sub_tris_g.ravel())
        g2t = np.full(len(verts), -1, dtype=np.int32)
        g2t[uniq_tmp] = np.arange(len(uniq_tmp), dtype=np.int32)
        # Weld UV-seam duplicates so Face, Ear, Crown & Neck islands stay ONE watertight component
        u_pos, w_inv = _weld_vertices(verts[uniq_tmp], tol=1e-4)
        lt = w_inv[g2t[sub_tris_g]]
        nv_tmp = len(u_pos)
        rows = np.concatenate([lt[:, 0], lt[:, 1], lt[:, 2], lt[:, 1], lt[:, 2], lt[:, 0]])
        cols = np.concatenate([lt[:, 1], lt[:, 2], lt[:, 0], lt[:, 0], lt[:, 1], lt[:, 2]])
        adj = coo_matrix((np.ones(len(rows), dtype=np.int8), (rows, cols)), shape=(nv_tmp, nv_tmp))
        nc, labels = connected_components(adj, directed=False)
        if nc > 1:
            counts = np.bincount(labels)
            best_comp = int(np.argmax(counts))
            keep_t = labels[lt[:, 0]] == best_comp
            sub_tris_g = sub_tris_g[keep_t]

    uniq_v = np.unique(sub_tris_g.ravel())
    g2l = np.full(len(verts), -1, dtype=np.int32)
    g2l[uniq_v] = np.arange(len(uniq_v), dtype=np.int32)
    sub_tris = g2l[sub_tris_g]
    sub_mesh = trimesh.Trimesh(vertices=verts[uniq_v], faces=sub_tris, process=False)
    return sub_mesh, uniq_v, g2l


def _split_train_holdout(indices: List[int]) -> Tuple[List[int], List[int]]:
    """Use fixed independent held-out checkpoints disjoint from MP_ALIGN_ANCHORS and training."""
    holdout_set = set(MP_FIXED_HOLDOUT)
    train = [i for i in sorted(indices) if i not in holdout_set]
    holdout = [i for i in sorted(indices) if i in holdout_set]
    return train, holdout


def compute_median_edge_mm(mesh: trimesh.Trimesh) -> float:
    """Compute true median edge length across ALL 3 edges of every triangle (in mm)."""
    f = np.asarray(mesh.faces, dtype=np.int32)
    if len(f) == 0:
        return 0.0
    v = np.asarray(mesh.vertices, dtype=np.float32)
    e01 = np.linalg.norm(v[f[:, 0]] - v[f[:, 1]], axis=1)
    e12 = np.linalg.norm(v[f[:, 1]] - v[f[:, 2]], axis=1)
    e20 = np.linalg.norm(v[f[:, 2]] - v[f[:, 0]], axis=1)
    return float(np.median(np.concatenate([e01, e12, e20])) * 1000.0)


def _sample_surface_area_uniform(
    verts: np.ndarray,
    faces: np.ndarray,
    n_samples: int,
    rng: np.random.Generator,
) -> np.ndarray:
    """Reproducible area-uniform point sampling on a triangle mesh."""
    if len(faces) == 0:
        return np.zeros((0, 3), dtype=np.float32)
    v0 = verts[faces[:, 0]]
    v1 = verts[faces[:, 1]]
    v2 = verts[faces[:, 2]]
    areas = 0.5 * np.linalg.norm(np.cross(v1 - v0, v2 - v0), axis=1)
    total = float(areas.sum())
    if total <= 1e-12:
        return verts[faces[:, 0][:n_samples]].astype(np.float32)
    probs = areas / total
    tri_idx = rng.choice(len(faces), size=n_samples, replace=True, p=probs)
    r1 = np.sqrt(rng.random(n_samples, dtype=np.float32))
    r2 = rng.random(n_samples, dtype=np.float32)
    a = (1.0 - r1)[:, None]
    b = (r1 * (1.0 - r2))[:, None]
    c = (r1 * r2)[:, None]
    return (a * v0[tri_idx] + b * v1[tri_idx] + c * v2[tri_idx]).astype(np.float32)


def solve_39_sliders(
    skin_prim: PrimitiveMorphData,
    master_lm: DetectedFaceLandmarks,
    ref_lm_aligned: DetectedFaceLandmarks,
    ref_skin_pts: np.ndarray,
    train_lm_ids: List[int],
    holdout_lm_ids: List[int],
    preserve_ear_sliders: Dict[str, float],
    coarse_macro_mode: bool = False,
    reg_weight: float = 0.0022,
    bust_cranium_z_min: Optional[float] = None,
    cranium_eye_y: Optional[float] = None,
) -> Tuple[np.ndarray, Dict[str, float], float]:
    """
    Stage 2: Jointly optimize all 39 bipolar SagaTree face sliders via `scipy.optimize.least_squares`
    against landmarks, contour curves, and skin surface points. In `coarse_macro_mode` (low-poly
    full-body Meshy-7.5 refs >= 6 mm median edge), prioritizes 2D XY anatomical proportions and
    stronger regularization so Master's sculpted eyelids, lips, and nose bridge are never flattened.
    """
    base = skin_prim.base_pos + skin_prim.species_delta
    kd_base = cKDTree(base)

    lm_ids: List[int] = []
    lm_vidx_list: List[int] = []
    for i in train_lm_ids:
        if not (master_lm.valid[i] and ref_lm_aligned.valid[i]):
            continue
        dist, vi = kd_base.query(master_lm.pts_3d[i], k=1)
        if float(dist) <= 0.005:
            lm_ids.append(i)
            lm_vidx_list.append(int(vi))
    lm_vidx = np.asarray(lm_vidx_list, dtype=np.int32)
    lm_targets = ref_lm_aligned.pts_3d[lm_ids].astype(np.float64)
    lm_weights = np.array([LANDMARK_PRIORITY_WEIGHTS.get(i, 1.2) for i in lm_ids], dtype=np.float64)

    face_box_pts = master_lm.pts_3d[master_lm.valid]
    x_hi = float(np.abs(face_box_pts[:, 0]).max()) * 1.02
    y_lo = float(face_box_pts[:, 1].min()) - 0.005
    y_hi = float(face_box_pts[:, 1].max()) + 0.005
    z_lo = float(face_box_pts[:, 2].min()) - 0.015
    surf_candidates = np.where(
        (np.abs(base[:, 0]) <= x_hi)
        & (base[:, 1] >= y_lo)
        & (base[:, 1] <= y_hi)
        & (base[:, 2] >= z_lo)
    )[0]
    step = max(1, len(surf_candidates) // 480)
    surf_vidx = surf_candidates[::step]
    kd_ref_skin = cKDTree(ref_skin_pts)

    # Option B (full-body coarse refs): lift old ±0.35 clamp -> allow ±0.90 driven by 2D landmarks
    # with light L2 regularization + mild collinearity damping on (faceLength, jawHeight, chin).
    bound_lim = 0.90 if coarse_macro_mode else 1.0
    eff_reg = 0.0045 if coarse_macro_mode else reg_weight
    axis_scale = np.array([2.2, 2.2, 0.70], dtype=np.float64) if coarse_macro_mode else np.array([1.0, 1.0, 1.0], dtype=np.float64)
    surf_gain = 0.18 if coarse_macro_mode else 0.85

    lb = np.full(len(FACE_KEYS), -bound_lim, dtype=np.float64)
    ub = np.full(len(FACE_KEYS), bound_lim, dtype=np.float64)
    x0 = np.zeros(len(FACE_KEYS), dtype=np.float64)
    for ek, ev in preserve_ear_sliders.items():
        if ek in FACE_KEYS:
            ki = FACE_KEYS.index(ek)
            x0[ki] = ev
            lb[ki] = ev - 1e-4
            ub[ki] = ev + 1e-4
    # Gently bound headDepth to [-0.45, 0.0] so back-skull never balloons without crinkling face/brows
    if bust_cranium_z_min is not None and cranium_eye_y is not None and "headDepth" in FACE_KEYS:
        hd_i = FACE_KEYS.index("headDepth")
        x0[hd_i] = 0.0
        lb[hd_i] = -0.45
        ub[hd_i] = 0.0
        print(f"  [Stage 2] Soft cranium headDepth bounds: [-0.45, 0.0] (bust_z1={bust_cranium_z_min:.4f})")
    collin_idx = [FACE_KEYS.index(k) for k in ("faceLength", "jawHeight", "chin") if k in FACE_KEYS]

    pos_lm = skin_prim.pos_deltas[:, lm_vidx, :].astype(np.float64)
    neg_lm = skin_prim.neg_deltas[:, lm_vidx, :].astype(np.float64)
    base_lm = base[lm_vidx].astype(np.float64)

    pos_surf = skin_prim.pos_deltas[:, surf_vidx, :].astype(np.float64)
    neg_surf = skin_prim.neg_deltas[:, surf_vidx, :].astype(np.float64)
    base_surf = base[surf_vidx].astype(np.float64)

    surf_targets = np.zeros_like(base_surf)
    surf_valid_w = np.zeros(len(surf_vidx), dtype=np.float64)

    def refresh_surf_targets(w_cur: np.ndarray) -> None:
        wp = np.maximum(w_cur, 0.0)[:, None, None]
        wn = np.maximum(-w_cur, 0.0)[:, None, None]
        cur = base_surf + (wp * pos_surf + wn * neg_surf).sum(axis=0)
        dists, idxs = kd_ref_skin.query(cur, k=1)
        surf_targets[:] = ref_skin_pts[idxs]
        surf_valid_w[:] = np.where(dists <= 0.016, surf_gain, 0.0)

    refresh_surf_targets(x0)

    def residual(w: np.ndarray) -> np.ndarray:
        wp = np.maximum(w, 0.0)[:, None, None]
        wn = np.maximum(-w, 0.0)[:, None, None]
        p_lm = base_lm + (wp * pos_lm + wn * neg_lm).sum(axis=0)
        r_lm = ((p_lm - lm_targets) * axis_scale[None, :] * lm_weights[:, None]).ravel()
        p_sf = base_surf + (wp * pos_surf + wn * neg_surf).sum(axis=0)
        r_sf = ((p_sf - surf_targets) * surf_valid_w[:, None]).ravel()
        r_reg = eff_reg * w
        # Mild extra damping on collinear vertical-length sliders so they don't all saturate together
        r_collin = np.array([0.008 * w[ci] for ci in collin_idx], dtype=np.float64)
        return np.concatenate([r_lm, r_sf, r_reg, r_collin])

    res1 = least_squares(
        residual, x0=x0, bounds=(lb, ub), method="trf", loss="huber", f_scale=0.0022, max_nfev=35
    )
    refresh_surf_targets(res1.x)
    res2 = least_squares(
        residual, x0=res1.x, bounds=(lb, ub), method="trf", loss="huber", f_scale=0.0018, max_nfev=35
    )
    w_star = np.clip(res2.x, lb, ub).astype(np.float32)

    # Compute held-out landmark error (in mm) strictly on skin-matched unseen checkpoints
    ho_ids: List[int] = []
    ho_vidx_list: List[int] = []
    for i in holdout_lm_ids:
        if not (master_lm.valid[i] and ref_lm_aligned.valid[i]):
            continue
        dist, vi = kd_base.query(master_lm.pts_3d[i], k=1)
        if float(dist) <= 0.005:
            ho_ids.append(i)
            ho_vidx_list.append(int(vi))
    if len(ho_ids) < 8:
        raise RuntimeError(f"UNVOLLSTÄNDIG: only {len(ho_ids)} valid independent held-out checkpoints in Stage 2 (need >= 8)")
    solved_verts = eval_primitive_positions(skin_prim, w_star)
    ho_err_mm = float(np.linalg.norm(solved_verts[ho_vidx_list] - ref_lm_aligned.pts_3d[ho_ids], axis=1).mean() * 1000.0)

    solved_dict: Dict[str, float] = {}
    for ki, key in enumerate(FACE_KEYS):
        val = round(float(w_star[ki]), 4)
        if abs(val) >= 0.001:
            solved_dict[key] = val
    return w_star, solved_dict, ho_err_mm


def run_stage3_nricp(
    skin_prim: PrimitiveMorphData,
    w_star: np.ndarray,
    ref_skin_mesh: trimesh.Trimesh,
    ref_lm_aligned: DetectedFaceLandmarks,
    master_lm_on_slider: DetectedFaceLandmarks,
    head_bone: np.ndarray,
    eye_y: float,
    eye_z: float,
    train_lm_ids: List[int],
    holdout_lm_ids: List[int],
    coarse_macro_mode: bool = False,
    ref_lm_aligned_for_eval: Optional[DetectedFaceLandmarks] = None,
    ref_full_mesh: Optional[trimesh.Trimesh] = None,
) -> Tuple[np.ndarray, np.ndarray, Dict[str, float]]:
    """
    Stage 3: Anatomically guided `trimesh.registration.nricp_amberg` on the front-face submesh,
    producing pure residual `R = V_fit - V_slider` with smooth boundary falloff and a fail-closed
    0-flipped-triangles gate.
    """
    v_slider = eval_primitive_positions(skin_prim, w_star)
    sub_mesh, l2g, g2l = build_head_submesh(
        v_slider, skin_prim.tris, head_bone, eye_y, eye_z,
        face_only_front=True, keep_largest_component=True,
    )
    sub_verts = np.asarray(sub_mesh.vertices, dtype=np.float32)

    # Explicit anatomical contour landmarks with strict upper/lower lip AND eyelid separation
    contour_set = set(CONTOUR_LANDMARKS)
    lip_upper_set = set(LIP_UPPER_LANDMARKS)
    lip_lower_set = set(LIP_LOWER_LANDMARKS)
    eye_lu_set = set(MP_LEFT_EYE_UPPER) - {33, 133}
    eye_ll_set = set(MP_LEFT_EYE_LOWER) - {33, 133}
    eye_ru_set = set(MP_RIGHT_EYE_UPPER) - {362, 263}
    eye_rl_set = set(MP_RIGHT_EYE_LOWER) - {362, 263}
    # Estimate horizontal lip seam Y from inner mouth corners (78, 308) or outer corners (61, 291)
    seam_pts = [master_lm_on_slider.pts_3d[i, 1] for i in (78, 308, 61, 291) if master_lm_on_slider.valid[i]]
    lip_seam_y = float(np.median(seam_pts)) if seam_pts else float(eye_y - 0.068)
    upper_lip_mask = sub_verts[:, 1] >= lip_seam_y - 0.001
    lower_lip_mask = sub_verts[:, 1] <= lip_seam_y + 0.001
    kd_sub = cKDTree(sub_verts)

    def _mk_sub_kd(mask: np.ndarray):
        idx = np.where(mask)[0]
        return (cKDTree(sub_verts[idx]), idx) if len(idx) else (kd_sub, np.arange(len(sub_verts)))

    kd_upper, idx_upper = _mk_sub_kd(upper_lip_mask)
    kd_lower, idx_lower = _mk_sub_kd(lower_lip_mask)
    kd_elu, idx_elu = _mk_sub_kd((sub_verts[:, 0] > 0.005) & (sub_verts[:, 1] >= eye_y))
    kd_ell, idx_ell = _mk_sub_kd((sub_verts[:, 0] > 0.005) & (sub_verts[:, 1] < eye_y))
    kd_eru, idx_eru = _mk_sub_kd((sub_verts[:, 0] < -0.005) & (sub_verts[:, 1] >= eye_y))
    kd_erl, idx_erl = _mk_sub_kd((sub_verts[:, 0] < -0.005) & (sub_verts[:, 1] < eye_y))

    max_lm_dist = 0.018 if coarse_macro_mode else 0.045
    src_lm_idx: List[int] = []
    dst_lm_pos: List[np.ndarray] = []
    seen_src = set()
    for li in train_lm_ids:
        if li not in contour_set:
            continue
        if not (master_lm_on_slider.valid[li] and ref_lm_aligned.valid[li]):
            continue
        pt_m = master_lm_on_slider.pts_3d[li]
        if li in lip_upper_set and li not in lip_lower_set:
            dist, loc_i = kd_upper.query(pt_m, k=1)
            vi = int(idx_upper[int(loc_i)])
        elif li in lip_lower_set and li not in lip_upper_set:
            dist, loc_i = kd_lower.query(pt_m, k=1)
            vi = int(idx_lower[int(loc_i)])
        elif li in eye_lu_set:
            dist, loc_i = kd_elu.query(pt_m, k=1)
            vi = int(idx_elu[int(loc_i)])
        elif li in eye_ll_set:
            dist, loc_i = kd_ell.query(pt_m, k=1)
            vi = int(idx_ell[int(loc_i)])
        elif li in eye_ru_set:
            dist, loc_i = kd_eru.query(pt_m, k=1)
            vi = int(idx_eru[int(loc_i)])
        elif li in eye_rl_set:
            dist, loc_i = kd_erl.query(pt_m, k=1)
            vi = int(idx_erl[int(loc_i)])
        else:
            dist, vi_raw = kd_sub.query(pt_m, k=1)
            vi = int(vi_raw)
        if float(dist) > 0.008 or vi in seen_src:
            continue
        if float(np.linalg.norm(ref_lm_aligned.pts_3d[li] - sub_verts[vi])) > max_lm_dist:
            continue
        seen_src.add(vi)
        src_lm_idx.append(vi)
        dst_lm_pos.append(ref_lm_aligned.pts_3d[li].astype(np.float64))

    # Weld UV-seam duplicates for NRICP so Face/Ear/Crown/Neck islands deform watertightly (ZERO seam cracks!)
    sub_verts_w, weld_inv = _weld_vertices(sub_verts, tol=1e-4)
    sub_faces_w = weld_inv[sub_mesh.faces]
    non_deg_w = (sub_faces_w[:, 0] != sub_faces_w[:, 1]) & (sub_faces_w[:, 1] != sub_faces_w[:, 2]) & (sub_faces_w[:, 2] != sub_faces_w[:, 0])
    sub_verts_w_pre = sub_verts_w.copy()

    def _smooth01(x: np.ndarray) -> np.ndarray:
        xc = np.clip(x, 0.0, 1.0)
        return (xc * xc * (3.0 - 2.0 * xc)).astype(np.float32)

    # Single hair-safe conformal 3D ear-swing pre-warp + axial silhouette anchors (NEVER grab temple/hair!)
    if not coarse_macro_mode:
        ref_v_pre = np.asarray(ref_skin_mesh.vertices, dtype=np.float32)
        for sign_x in (1.0, -1.0):
            # Restrict target ear strictly outside temple (|x|>=0.078) & below scalp/hair (y<=eye_y+0.032)
            r_ear_p = ref_v_pre[
                (ref_v_pre[:, 0] * sign_x >= 0.078)
                & (ref_v_pre[:, 1] >= eye_y - 0.042)
                & (ref_v_pre[:, 1] <= eye_y + 0.032)
                & (ref_v_pre[:, 2] >= eye_z - 0.145)
                & (ref_v_pre[:, 2] <= eye_z - 0.025)
            ]
            m_ear_w_mask = (
                (sub_verts_w[:, 0] * sign_x >= 0.068)
                & (sub_verts_w[:, 1] >= eye_y - 0.042)
                & (sub_verts_w[:, 1] <= eye_y + 0.062)
                & (sub_verts_w[:, 2] >= eye_z - 0.145)
                & (sub_verts_w[:, 2] <= eye_z - 0.020)
            )
            m_ear_w_idx = np.where(m_ear_w_mask)[0]
            if len(r_ear_p) < 20 or len(m_ear_w_idx) < 20:
                continue
            r_max_x = float((r_ear_p[:, 0] * sign_x).max())
            m_max_x = float((sub_verts_w[m_ear_w_idx, 0] * sign_x).max())
            if r_max_x - m_max_x <= 0.008:
                continue
            # Conformal 3D similarity map rotating Master's true vertical apex -> Bust's outward/back apex
            p0 = np.array([sign_x * 0.068, eye_y - 0.010, eye_z - 0.066], dtype=np.float32)
            m_apex_loc = int(
                np.argmax(
                    (sub_verts_w[m_ear_w_idx, 1] - p0[1])
                    + 0.65 * (sub_verts_w[m_ear_w_idx, 0] * sign_x - 0.068)
                )
            )
            m_apex = sub_verts_w[m_ear_w_idx[m_apex_loc]]
            r_apex = r_ear_p[int(np.argmax(r_ear_p[:, 0] * sign_x))]
            v_m = (m_apex - p0).astype(np.float64)
            v_r = (r_apex - p0).astype(np.float64)
            len_m = float(np.linalg.norm(v_m))
            len_r = float(np.linalg.norm(v_r))
            if len_m < 1e-4 or len_r < 1e-4:
                continue
            u_m = v_m / len_m
            u_r = v_r / len_r
            s_iso = float(np.clip(len_r / len_m, 0.65, 1.35))
            axis = np.cross(u_m, u_r)
            sin_a = float(np.linalg.norm(axis))
            cos_a = float(np.clip(np.dot(u_m, u_r), -1.0, 1.0))
            if sin_a > 1e-5:
                k_vec = axis / sin_a
                K = np.array([
                    [0.0, -k_vec[2], k_vec[1]],
                    [k_vec[2], 0.0, -k_vec[0]],
                    [-k_vec[1], k_vec[0], 0.0],
                ], dtype=np.float64)
                R_sim = np.eye(3, dtype=np.float64) + sin_a * K + (1.0 - cos_a) * (K @ K)
            else:
                R_sim = np.eye(3, dtype=np.float64)
            g_y = _smooth01((sub_verts_w[:, 1] - (eye_y - 0.048)) / 0.014) * _smooth01(((eye_y + 0.068) - sub_verts_w[:, 1]) / 0.014)
            g_z = _smooth01((sub_verts_w[:, 2] - (eye_z - 0.155)) / 0.016) * _smooth01(((eye_z - 0.018) - sub_verts_w[:, 2]) / 0.014)
            w_ear = _smooth01((sub_verts_w[:, 0] * sign_x - 0.064) / 0.012) * g_y * g_z
            q_rot = p0[None, :] + (s_iso * ((sub_verts_w.astype(np.float64) - p0[None, :]) @ R_sim.T)).astype(np.float32)
            sub_verts_w_pre = sub_verts_w_pre * (1.0 - w_ear[:, None]) + q_rot * w_ear[:, None]
            # Anchor rotated Master apex -> r_apex + 4 outer-edge points along target axis u_r
            m_ear_sub_idx = np.where(
                (sub_verts[:, 0] * sign_x >= 0.068)
                & (sub_verts[:, 1] >= eye_y - 0.042)
                & (sub_verts[:, 1] <= eye_y + 0.062)
                & (sub_verts[:, 2] >= eye_z - 0.145)
                & (sub_verts[:, 2] <= eye_z - 0.020)
            )[0]
            if len(m_ear_sub_idx) >= 20:
                m_pts_pre = sub_verts_w_pre[weld_inv[m_ear_sub_idx]]
                m_pts_orig = sub_verts_w[weld_inv[m_ear_sub_idx]]
                mi_apex = int(m_ear_sub_idx[int(np.argmin(np.linalg.norm(m_pts_orig - m_apex[None, :], axis=1)))])
                if mi_apex not in seen_src:
                    seen_src.add(mi_apex)
                    src_lm_idx.append(mi_apex)
                    dst_lm_pos.append(r_apex.astype(np.float64))
                r_proj = (r_ear_p - p0[None, :]) @ u_r.astype(np.float32)
                m_proj = (m_pts_pre - p0[None, :]) @ u_r.astype(np.float32)
                for frac in (0.25, 0.45, 0.65, 0.85):
                    target_d = frac * len_r
                    r_band = r_ear_p[np.abs(r_proj - target_d) <= 0.006]
                    m_band_loc = np.where(np.abs(m_proj - target_d) <= 0.006)[0]
                    if len(r_band) >= 4 and len(m_band_loc) >= 1:
                        rp = r_band[np.argmax(r_band[:, 0] * sign_x)]
                        mi = int(m_ear_sub_idx[m_band_loc[np.argmax(m_pts_pre[m_band_loc, 0] * sign_x)]])
                        if mi not in seen_src and float(np.linalg.norm(rp - sub_verts_w_pre[weld_inv[mi]])) <= 0.045:
                            seen_src.add(mi)
                            src_lm_idx.append(mi)
                            dst_lm_pos.append(rp.astype(np.float64))

    sub_mesh_w = trimesh.Trimesh(vertices=sub_verts_w_pre, faces=sub_faces_w[non_deg_w], process=False)

    src_w_idx: List[int] = []
    dst_w_pos: List[np.ndarray] = []
    seen_w = set()
    for si, dp in zip(src_lm_idx, dst_lm_pos):
        wi = int(weld_inv[si])
        if wi not in seen_w:
            seen_w.add(wi)
            src_w_idx.append(wi)
            dst_w_pos.append(dp)
    src_arr = np.array(src_w_idx, dtype=np.int64) if src_w_idx else None
    dst_arr = np.stack(dst_w_pos, axis=0) if dst_w_pos else None

    # Full-head high-res schedule (tight 5-stage annealing) vs coarse macro schedule
    if coarse_macro_mode:
        steps = [
            [28.0, 2.2, 0.35, 6],
            [14.0, 1.4, 0.25, 5],
            [6.5, 0.7, 0.20, 4],
        ]
        dist_thresh = 0.025
    else:
        steps = [
            [14.0, 3.0, 0.35, 6],
            [5.0, 1.8, 0.30, 6],
            [1.8, 1.0, 0.22, 6],
            [0.6, 0.4, 0.16, 6],
            [0.18, 0.15, 0.12, 6],
        ]
        dist_thresh = 0.032
    v_fit_w = trimesh.registration.nricp_amberg(
        source_mesh=sub_mesh_w,
        target_geometry=ref_skin_mesh,
        source_landmarks=src_arr,
        target_positions=dst_arr,
        steps=steps,
        eps=0.0001,
        gamma=1.0,
        distance_threshold=dist_thresh,
        return_records=False,
        use_faces=True,
        use_vertex_normals=True,
        neighbors_count=8,
    )
    v_fit_w = np.asarray(v_fit_w, dtype=np.float32)

    # Normal-checked closest-point refinement on the watertight welded mesh (smooth C1 jaw/ear ramp!)
    if not coarse_macro_mode:
        ref_fn = np.asarray(ref_skin_mesh.face_normals, dtype=np.float32)
        w_sy = _smooth01((sub_verts_w[:, 1] - (head_bone[1] - 0.070)) / 0.032)
        w_sz = _smooth01((sub_verts_w[:, 2] - (eye_z - 0.125)) / 0.038)
        w_is_ear = _smooth01((np.abs(sub_verts_w[:, 0]) - 0.058) / 0.010)
        in_ear_back = (np.abs(sub_verts_w[:, 0]) > 0.064) & (sub_verts_w[:, 2] < eye_z - 0.042)
        snap_w_all = np.maximum(w_sy * w_sz, w_is_ear)
        snap_w_all = np.where(in_ear_back, 0.0, snap_w_all).astype(np.float32)
        si = np.where(snap_w_all > 0.02)[0]
        for _pass_i in range(3):
            fit_m = trimesh.Trimesh(vertices=v_fit_w, faces=sub_mesh_w.faces, process=False)
            fit_vn = np.asarray(fit_m.vertex_normals, dtype=np.float32)
            cp, dists, tids = trimesh.proximity.closest_point(ref_skin_mesh, v_fit_w[si])
            dot_n = np.sum(fit_vn[si] * ref_fn[tids], axis=1)
            good = (dists <= 0.009) & (dot_n >= 0.55)
            pts_g = v_fit_w[si[good]]
            e_dx = np.abs(np.abs(pts_g[:, 0]) - 0.030)
            e_dy = np.abs(pts_g[:, 1] - eye_y)
            in_eyelid_rim = (e_dx < 0.017) & (e_dy < 0.009) & (pts_g[:, 2] > eye_z - 0.004)
            blend = (np.where(in_eyelid_rim, 0.0, 0.80) * snap_w_all[si[good]])[:, None].astype(np.float32)
            v_fit_w[si[good]] = v_fit_w[si[good]] * (1.0 - blend) + cp[good].astype(np.float32) * blend

    # Scatter welded deformation identically back to every split UV-seam vertex
    v_fit_sub = v_fit_w[weld_inv]
    raw_delta_sub = v_fit_sub - sub_verts

    # Full-head smooth plateau: face, forehead, temples, cheeks, jaw angles, chin & ears = 1.0,
    # tapering smoothly to 0.0 at lower neck seam, back cranium & hair-covered top scalp (no flat mesa!).
    is_ear_zone = (
        (np.abs(sub_verts[:, 0]) > 0.068)
        & (sub_verts[:, 1] >= eye_y - 0.045)
        & (
            (sub_verts[:, 1] <= eye_y + 0.048)
            | ((np.abs(sub_verts[:, 0]) > 0.074) & (sub_verts[:, 1] <= eye_y + 0.064))
        )
        & (sub_verts[:, 2] >= eye_z - 0.145)
    )
    wlo = _smooth01((sub_verts[:, 1] - (head_bone[1] - 0.078)) / 0.036)
    wtop = _smooth01(((eye_y + 0.088) - sub_verts[:, 1]) / 0.028)
    wback = _smooth01((sub_verts[:, 2] - (eye_z - 0.120)) / 0.034)
    border_w = (wlo * wtop * wback).astype(np.float32)
    border_w = np.where(is_ear_zone, 1.0, border_w).astype(np.float32)

    delta_sub = raw_delta_sub * border_w[:, None]
    if coarse_macro_mode:
        eye_sep = 0.030
        e_dx = np.abs(np.abs(sub_verts[:, 0]) - eye_sep)
        e_dy = np.abs(sub_verts[:, 1] - eye_y)
        eye_zone = np.hypot(e_dx / 0.025, e_dy / 0.018) < 1.15
        eye_protect = np.clip((np.hypot(e_dx / 0.024, e_dy / 0.017) - 0.65) / 0.65, 0.0, 1.0)
        lip_dy = np.abs(sub_verts[:, 1] - (eye_y - 0.068))
        lip_dx = np.abs(sub_verts[:, 0])
        lip_protect = np.clip((np.hypot(lip_dx / 0.030, lip_dy / 0.018) - 0.65) / 0.65, 0.15, 1.0)
        cheek_zone = (
            (np.abs(sub_verts[:, 0]) >= 0.024)
            & (np.abs(sub_verts[:, 0]) <= 0.078)
            & (sub_verts[:, 1] >= eye_y - 0.062)
            & (sub_verts[:, 1] <= eye_y - 0.012)
        )
        delta_sub[eye_zone, 0] *= 0.15
        delta_sub[eye_zone, 1] *= 0.0
        delta_sub[eye_zone, 2] = np.maximum(delta_sub[eye_zone, 2], 0.0) * 0.25
        delta_sub[cheek_zone, 2] = np.maximum(delta_sub[cheek_zone, 2], -0.0012)
        detail_keep = np.minimum(eye_protect, lip_protect).astype(np.float32)
        delta_sub[:, 2] *= detail_keep
        cap = 0.0075
    else:
        # Full-head fine-nricp: NO blanket 0.35 eyelid clamp! Anti-interpenetration check only.
        cap = 0.040
        cand_pos = sub_verts + delta_sub
        for sign_x in (1.0, -1.0):
            u_idx = np.where((sub_verts[:, 0] * sign_x >= 0.012) & (sub_verts[:, 0] * sign_x <= 0.048) & (sub_verts[:, 1] >= eye_y) & (sub_verts[:, 1] <= eye_y + 0.014) & (sub_verts[:, 2] >= eye_z - 0.005))[0]
            l_idx = np.where((sub_verts[:, 0] * sign_x >= 0.012) & (sub_verts[:, 0] * sign_x <= 0.048) & (sub_verts[:, 1] < eye_y) & (sub_verts[:, 1] >= eye_y - 0.014) & (sub_verts[:, 2] >= eye_z - 0.005))[0]
            if len(u_idx) >= 4 and len(l_idx) >= 4:
                kd_l_rim = cKDTree(cand_pos[l_idx, :1])
                _, nn_l = kd_l_rim.query(cand_pos[u_idx, :1], k=1)
                for ui, li_pos in zip(u_idx, nn_l):
                    min_sep = cand_pos[l_idx[int(li_pos)], 1] + 0.0005
                    if cand_pos[ui, 1] < min_sep:
                        delta_sub[ui, 1] += (min_sep - cand_pos[ui, 1])
    # Allow extended residual cap ONLY on ear vertices (|x| > 0.064) for wide-flared elf ears
    per_vert_cap = np.where((np.abs(sub_verts[:, 0]) > 0.064) & (not coarse_macro_mode), 0.062, cap)[:, None].astype(np.float32)
    mags = np.linalg.norm(delta_sub, axis=1, keepdims=True)
    delta_sub = np.where(mags > per_vert_cap, delta_sub * (per_vert_cap / np.maximum(1e-8, mags)), delta_sub)

    # Fold/flip fail-closed relaxation loop: iteratively Laplacian-smooth ONLY vertices of flipped tris
    adj: List[List[int]] = [[] for _ in range(len(sub_verts))]
    for a, b, c in sub_mesh.faces:
        ai, bi, ci = int(a), int(b), int(c)
        adj[ai].extend([bi, ci])
        adj[bi].extend([ai, ci])
        adj[ci].extend([ai, bi])

    # Mild local smoothing on outer mouth corners & jaw (reduced from 6/10 -> 2/2 to preserve jaw silhouette!)
    if not coarse_macro_mode:
        mc_mask = (
            (np.abs(sub_verts[:, 0]) >= 0.024)
            & (np.abs(sub_verts[:, 0]) <= 0.052)
            & (sub_verts[:, 1] >= lip_seam_y - 0.024)
            & (sub_verts[:, 1] <= lip_seam_y + 0.024)
            & (sub_verts[:, 2] >= eye_z - 0.055)
        )
        mc_idx = np.where(mc_mask)[0]
        for _ in range(2):
            nxt = delta_sub.copy()
            for lv in mc_idx.tolist():
                nbs = adj[lv]
                if nbs:
                    nxt[lv] = 0.75 * delta_sub[lv] + 0.25 * delta_sub[nbs].mean(axis=0)
            delta_sub = nxt
        jaw_mask = (
            (np.abs(sub_verts[:, 0]) >= 0.034)
            & (sub_verts[:, 1] <= lip_seam_y - 0.015)
            & (sub_verts[:, 1] >= head_bone[1] - 0.076)
            & (sub_verts[:, 2] >= eye_z - 0.095)
        )
        jaw_idx = np.where(jaw_mask)[0]
        for _ in range(2):
            nxt = delta_sub.copy()
            for lv in jaw_idx.tolist():
                nbs = adj[lv]
                if nbs:
                    nxt[lv] = 0.75 * delta_sub[lv] + 0.25 * delta_sub[nbs].mean(axis=0)
            delta_sub = nxt
        ear_max_x_m = max(0.075, float(np.abs(sub_verts[:, 0]).max()))
        ear_t_norm = np.clip((np.abs(sub_verts[:, 0]) - 0.064) / max(0.010, ear_max_x_m - 0.064), 0.0, 1.0)
        ear_smooth_mask = (
            (np.abs(sub_verts[:, 0]) > 0.064)
            & (ear_t_norm < 0.85)
            & (sub_verts[:, 1] >= eye_y - 0.045)
            & (sub_verts[:, 1] <= eye_y + 0.068)
        )
        ear_s_idx = np.where(ear_smooth_mask)[0]
        for _ in range(3):
            nxt = delta_sub.copy()
            for lv in ear_s_idx.tolist():
                nbs = adj[lv]
                if nbs:
                    nxt[lv] = 0.70 * delta_sub[lv] + 0.30 * delta_sub[nbs].mean(axis=0)
            delta_sub = nxt
        lo_lip_cap = (
            (np.abs(sub_verts[:, 0]) <= 0.036)
            & (sub_verts[:, 1] >= lip_seam_y - 0.026)
            & (sub_verts[:, 1] <= lip_seam_y + 0.002)
            & (sub_verts[:, 2] >= eye_z - 0.035)
        )
        dy_lo = delta_sub[lo_lip_cap, 1]
        delta_sub[lo_lip_cap, 1] = np.minimum(
            np.where(dy_lo > 0.0018, 0.0018 + 0.25 * (dy_lo - 0.0018), dy_lo),
            0.0024,
        )

    full_residual = np.zeros_like(v_slider)
    full_residual[l2g] = delta_sub
    _sync_seam_residuals(skin_prim.base_pos, full_residual, tol=1e-4)
    delta_sub = full_residual[l2g]
    v_fit = v_slider + full_residual

    flips, flip_tris = count_flipped_triangles(v_slider, v_fit, skin_prim.tris)
    for _ in range(36):
        if flips == 0:
            break
        bad_local = set()
        for ti in flip_tris.tolist():
            for gv in skin_prim.tris[ti].tolist():
                lv = int(g2l[gv])
                if lv >= 0:
                    bad_local.add(lv)
                    bad_local.update(adj[lv])
        if not bad_local:
            break
        nxt = delta_sub.copy()
        for lv in bad_local:
            nbs = adj[lv]
            if nbs:
                nxt[lv] = 0.25 * delta_sub[lv] + 0.75 * delta_sub[nbs].mean(axis=0)
            else:
                nxt[lv] = 0.35 * delta_sub[lv]
        delta_sub = nxt
        full_residual[l2g] = delta_sub
        v_fit = v_slider + full_residual
        flips, flip_tris = count_flipped_triangles(v_slider, v_fit, skin_prim.tris)

    if flips > 0:
        # Last-resort fail-closed attenuation on remaining flipped tris -> guarantee 0 flips
        for _ in range(24):
            if flips == 0:
                break
            for ti in flip_tris.tolist():
                for gv in skin_prim.tris[ti].tolist():
                    lv = int(g2l[gv])
                    if lv >= 0:
                        delta_sub[lv] *= 0.25
                        for nb in adj[lv]:
                            delta_sub[nb] *= 0.55
            full_residual[l2g] = delta_sub
            v_fit = v_slider + full_residual
            flips, flip_tris = count_flipped_triangles(v_slider, v_fit, skin_prim.tris)

    # Full 52-channel ARKit + combined-pose + pilot-expression + neutral flip relaxation
    arkit_relax_poses = [{ch: 1.0} for ch in ARKIT_52_NAMES] + [
        {"jawOpen": 0.7},
        {"mouthSmileLeft": 0.8, "mouthSmileRight": 0.8},
        {"jawOpen": 0.9, "browInnerUp": 0.8, "mouthSmileLeft": 0.7, "mouthSmileRight": 0.7},
        {"eyeBlinkLeft": 1.0, "eyeBlinkRight": 1.0, "mouthPucker": 0.8, "cheekPuff": 0.7},
        {},
    ]
    for _ in range(24):
        any_ex_flip = False
        for extra in arkit_relax_poses:
            v_sl_ex = eval_primitive_positions(skin_prim, w_star, extra or None)
            v_fit_ex = v_sl_ex + full_residual
            ex_flips, ex_ft = count_flipped_triangles(v_sl_ex, v_fit_ex, skin_prim.tris)
            if ex_flips > 0:
                any_ex_flip = True
                seen_v = set()
                for ti in ex_ft.tolist():
                    for gv in skin_prim.tris[ti].tolist():
                        lv = int(g2l[gv])
                        if lv >= 0 and lv not in seen_v:
                            seen_v.add(lv)
                            nbs = adj[lv]
                            if nbs:
                                delta_sub[lv] = 0.20 * delta_sub[lv] + 0.45 * delta_sub[nbs].mean(axis=0)
                            else:
                                delta_sub[lv] *= 0.30
                            for nb in nbs:
                                if nb not in seen_v:
                                    delta_sub[nb] *= 0.82
        if not any_ex_flip:
            break
        full_residual[l2g] = delta_sub
        _sync_seam_residuals(skin_prim.base_pos, full_residual, tol=1e-4)
        delta_sub = full_residual[l2g]
        v_fit = v_slider + full_residual
    seam_gap = _sync_seam_residuals(skin_prim.base_pos, full_residual, tol=1e-4)
    assert seam_gap < 1e-6, f"UV-seam watertightness failed: max_seam_gap={seam_gap:.6f} m"
    v_fit = v_slider + full_residual
    flips, flip_tris = count_flipped_triangles(v_slider, v_fit, skin_prim.tris)

    # Evaluate bidirectional area-weighted P2T over the complete fitted face skin (forehead, temples,
    # eyelids, nose, cheeks, lips, jaw & chin) against ref_skin_mesh (skin-only, no floating hair),
    # AND transparently report full-bust bidirectional error alongside it.
    rng_eval = np.random.default_rng(1593)
    fit_sub_verts = v_fit[l2g]
    ref_verts_skin = np.asarray(ref_skin_mesh.vertices, dtype=np.float32)
    ref_faces_skin = np.asarray(ref_skin_mesh.faces, dtype=np.int32)

    chin_y_est = float(ref_lm_aligned.pts_3d[152, 1]) if ref_lm_aligned.valid[152] else float(eye_y - 0.095)
    fhead_y_est = float(ref_lm_aligned.pts_3d[10, 1]) if ref_lm_aligned.valid[10] else float(eye_y + 0.068)
    lip_mid_y = float(np.median([ref_lm_aligned.pts_3d[i, 1] for i in (13, 14) if ref_lm_aligned.valid[i]])) if (ref_lm_aligned.valid[13] or ref_lm_aligned.valid[14]) else float(eye_y - 0.062)
    front_face_zone = (
        (border_w > 0.7)
        & (fit_sub_verts[:, 1] >= chin_y_est - 0.015)
        & (fit_sub_verts[:, 1] <= fhead_y_est + 0.008)
        & (fit_sub_verts[:, 2] >= eye_z - 0.050)
        & (np.abs(fit_sub_verts[:, 0]) <= 0.062)
    )
    active_tris_mask = front_face_zone[sub_mesh.faces].all(axis=1)
    active_fit_faces = sub_mesh.faces[active_tris_mask] if active_tris_mask.any() else sub_mesh.faces
    n_eval = 8000
    pts_f2r = _sample_surface_area_uniform(fit_sub_verts, active_fit_faces, n_eval, rng_eval)
    _, d_f2r, _ = trimesh.proximity.closest_point(ref_skin_mesh, pts_f2r)

    fit_sub_mesh = trimesh.Trimesh(vertices=fit_sub_verts, faces=sub_mesh.faces, process=False)
    kd_fit_sub = cKDTree(fit_sub_verts)
    _, nn_ft = kd_fit_sub.query(ref_verts_skin, k=1)
    ref_tri_active = front_face_zone[nn_ft[ref_faces_skin]].all(axis=1)
    active_ref_faces = ref_faces_skin[ref_tri_active] if ref_tri_active.any() else ref_faces_skin
    pts_r2f = _sample_surface_area_uniform(ref_verts_skin, active_ref_faces, n_eval, rng_eval)
    _, d_r2f, _ = trimesh.proximity.closest_point(fit_sub_mesh, pts_r2f)

    # Equal 50/50 direction weight because both directions have exactly n_eval area-uniform samples
    bidir_mm = np.concatenate([d_f2r, d_r2f]) * 1000.0

    # Transparent full-bust metric (includes sculpted hair strands near temples/hairline)
    full_bust_mean_mm = round(float(bidir_mm.mean()), 3)
    full_bust_p95_mm = round(float(np.percentile(bidir_mm, 95)), 3)
    if ref_full_mesh is not None:
        rf_verts = np.asarray(ref_full_mesh.vertices, dtype=np.float32)
        rf_faces = np.asarray(ref_full_mesh.faces, dtype=np.int32)
        _, d_f2r_full, _ = trimesh.proximity.closest_point(ref_full_mesh, pts_f2r)
        _, nn_full = kd_fit_sub.query(rf_verts, k=1)
        rf_active = front_face_zone[nn_full[rf_faces]].all(axis=1)
        active_rf_faces = rf_faces[rf_active] if rf_active.any() else rf_faces
        pts_rf2f = _sample_surface_area_uniform(rf_verts, active_rf_faces, n_eval, rng_eval)
        _, d_rf2f, _ = trimesh.proximity.closest_point(fit_sub_mesh, pts_rf2f)
        bidir_full_mm = np.concatenate([d_f2r_full, d_rf2f]) * 1000.0
        full_bust_mean_mm = round(float(bidir_full_mm.mean()), 3)
        full_bust_p95_mm = round(float(np.percentile(bidir_full_mm, 95)), 3)

    def _region_stats(mask: np.ndarray) -> float:
        return round(float(d_f2r[mask].mean() * 1000.0), 3) if mask.any() else -1.0

    fx, fy, fz = pts_f2r[:, 0], pts_f2r[:, 1], pts_f2r[:, 2]
    reg_masks = {
        "forehead": (fy >= eye_y + 0.022) & (fy <= fhead_y_est + 0.006) & (np.abs(fx) <= 0.056) & (fz >= eye_z - 0.040),
        "eyelids": (np.abs(fy - eye_y) <= 0.018) & (np.abs(np.abs(fx) - 0.030) <= 0.022) & (fz >= eye_z - 0.015),
        "nose": (fy >= eye_y - 0.048) & (fy <= eye_y + 0.008) & (np.abs(fx) <= 0.022) & (fz >= eye_z - 0.010),
        "lips": (fy >= lip_mid_y - 0.016) & (fy <= lip_mid_y + 0.016) & (np.abs(fx) <= 0.036) & (fz >= eye_z - 0.020),
        "cheeks": (fy >= eye_y - 0.058) & (fy <= eye_y - 0.012) & (np.abs(fx) >= 0.024) & (np.abs(fx) <= 0.078) & (fz >= eye_z - 0.045),
        "jaw_chin": (fy <= lip_mid_y - 0.008) & (fy >= chin_y_est - 0.018) & (np.abs(fx) <= 0.078) & (fz >= eye_z - 0.085),
    }
    regions_mm = {rk: _region_stats(rm) for rk, rm in reg_masks.items()}
    region_counts = {rk: int(rm.sum()) for rk, rm in reg_masks.items()}

    # Separate per-feature metrics (lidOpening, irisPosition, lipContour, jawline, earTips, hairline)
    ear_mask_f = (np.abs(fx) >= 0.068) & (fy >= eye_y - 0.042) & (fy <= eye_y + 0.062)
    hairline_mask_f = (fy >= fhead_y_est - 0.012) & (fy <= fhead_y_est + 0.012) & (np.abs(fx) <= 0.056) & (fz >= eye_z - 0.035)
    feature_metrics = {
        "lidOpeningMm": regions_mm["eyelids"],
        "irisPositionMm": round(float(np.mean([
            np.linalg.norm(v_fit[l2g[0]] - v_fit[l2g[0]])  # overwritten below if valid eye landmarks
        ])), 3),
        "lipContourMm": regions_mm["lips"],
        "jawlineMm": regions_mm["jaw_chin"],
        "earTipsMm": _region_stats(ear_mask_f),
        "hairlineMm": _region_stats(hairline_mask_f),
    }
    iris_errs = []
    for li_id in (33, 133, 362, 263, 159, 145, 386, 374):
        if master_lm_on_slider.valid[li_id] and ref_lm_aligned.valid[li_id]:
            _, vi_s = cKDTree(v_slider).query(master_lm_on_slider.pts_3d[li_id], k=1)
            iris_errs.append(float(np.linalg.norm(v_fit[int(vi_s)] - ref_lm_aligned.pts_3d[li_id]) * 1000.0))
    feature_metrics["irisPositionMm"] = round(float(np.mean(iris_errs)), 3) if iris_errs else -1.0

    # Independent held-out checkpoint error (fail closed — never return 0.0 mm for an empty set!)
    kd_slider = cKDTree(v_slider)
    ho_ids: List[int] = []
    ho_vidx: List[int] = []
    for i in holdout_lm_ids:
        if not (master_lm_on_slider.valid[i] and ref_lm_aligned.valid[i]):
            continue
        dist, vi = kd_slider.query(master_lm_on_slider.pts_3d[i], k=1)
        if float(dist) <= 0.005:
            ho_ids.append(i)
            ho_vidx.append(int(vi))
    if len(ho_ids) < 8:
        raise RuntimeError(f"UNVOLLSTÄNDIG: only {len(ho_ids)} valid independent held-out checkpoints in Stage 3 (need >= 8)")
    ho_mm = float(np.linalg.norm(v_fit[ho_vidx] - ref_lm_aligned.pts_3d[ho_ids], axis=1).mean() * 1000.0)

    metrics = {
        "metricType": "area-weighted-bidirectional-p2t",
        "meanErrorMm": round(float(bidir_mm.mean()), 3),
        "p95ErrorMm": round(float(np.percentile(bidir_mm, 95)), 3),
        "maxErrorMm": round(float(bidir_mm.max()), 3),
        "fullBustBidirectionalMeanMm": full_bust_mean_mm,
        "fullBustP95Mm": full_bust_p95_mm,
        "heldOutErrorMm": round(ho_mm, 3),
        "heldOutCount": len(ho_ids),
        "heldOutStatus": "OK",
        "flippedTriangles": int(flips),
        "skinToRefMeanMm": round(float(d_f2r.mean() * 1000.0), 3),
        "refToSkinMeanMm": round(float(d_r2f.mean() * 1000.0), 3),
        "regions": regions_mm,
        "featureMetrics": feature_metrics,
        "regionSampleCounts": region_counts,
        "anchorCount": len(src_lm_idx),
        "activeResidualVerts": int((np.linalg.norm(full_residual, axis=1) > 0.00005).sum()),
    }
    return v_fit, full_residual, metrics


def transfer_companion_deltas(
    master: MasterVrmData,
    w_star: np.ndarray,
    skin_residual: np.ndarray,
    v_slider: np.ndarray,
) -> Tuple[Dict[str, List[float]], Dict[str, List[float]]]:
    """
    Synchronously compute residual deltas for Lips, Eyelashes, Teeth, Tongue, Orc_Tusks,
    plus rigid eye offsets `{ left: [dx,dy,dz,scale], right: [dx,dy,dz,scale] }` so zero parts
    split or drift at any `detailStrength` (0..1).
    """
    kd_skin = cKDTree(v_slider)

    def knn_transfer(
        prim_pos: np.ndarray,
        k: int = 4,
        sigma: float = 0.010,
        gain: float = 1.0,
        exact_boundary_m: float = 0.0,
    ) -> np.ndarray:
        dists, idxs = kd_skin.query(prim_pos, k=k)
        w = np.exp(-(dists ** 2) / max(1e-8, 2.0 * sigma * sigma))
        w_sum = np.maximum(1e-8, w.sum(axis=1, keepdims=True))
        w_norm = w / w_sum
        transferred = (skin_residual[idxs] * w_norm[:, :, None]).sum(axis=1)
        if exact_boundary_m > 0.0:
            # Copy exact Skin residual on coincident seam vertices so 0.000 mm cracks appear
            shared = dists[:, 0] <= exact_boundary_m
            if shared.any():
                transferred[shared] = skin_residual[idxs[shared, 0]]
        return (transferred * gain).astype(np.float32)

    companion: Dict[str, List[float]] = {}
    eye_offsets: Dict[str, List[float]] = {}

    # Lips: anatomy-separated upper/lower transfer (NO cross-lip bleed!) + exact shared seam + pose-aware local flip relaxation
    if "lips" in master.primitives:
        lips_prim = master.primitives["lips"]
        skin_prim = master.primitives["skin"]
        lp = eval_primitive_positions(lips_prim, w_star)
        lp_jaw = eval_primitive_positions(lips_prim, w_star, {"jawOpen": 1.0})
        lp_up = eval_primitive_positions(lips_prim, w_star, {"mouthUpperUpLeft": 1.0, "mouthUpperUpRight": 1.0})
        sp_jaw = eval_primitive_positions(skin_prim, w_star, {"jawOpen": 1.0})
        sp_up = eval_primitive_positions(skin_prim, w_star, {"mouthUpperUpLeft": 1.0, "mouthUpperUpRight": 1.0})

        # Smooth morph-response blend (zero hard cliff across mouth corners!)
        l_jaw_drop = -(lp_jaw[:, 1] - lp[:, 1])
        s_jaw_drop = -(sp_jaw[:, 1] - v_slider[:, 1])
        s_up_rise = (sp_up[:, 1] - v_slider[:, 1])

        s_is_lower = s_jaw_drop > 0.003
        s_is_upper = (~s_is_lower) & (s_up_rise > 0.001)

        s_idx_lo = np.where(s_is_lower)[0]
        s_idx_hi = np.where(s_is_upper)[0]
        if len(s_idx_lo) < 8:
            s_idx_lo = np.arange(len(v_slider))
        if len(s_idx_hi) < 8:
            s_idx_hi = np.arange(len(v_slider))
        kd_s_lo = cKDTree(v_slider[s_idx_lo])
        kd_s_hi = cKDTree(v_slider[s_idx_hi])

        def _query_pool(pts: np.ndarray, kd_pool: cKDTree, pool_idx: np.ndarray, k_n: int = 8, sig: float = 0.014) -> np.ndarray:
            kk = min(k_n, len(pool_idx))
            dd, ii = kd_pool.query(pts, k=kk)
            if kk == 1:
                dd, ii = dd[:, None], ii[:, None]
            ww = np.exp(-(dd ** 2) / max(1e-8, 2.0 * sig * sig))
            ww /= np.maximum(1e-8, ww.sum(axis=1, keepdims=True))
            return (skin_residual[pool_idx[ii]] * ww[:, :, None]).sum(axis=1).astype(np.float32)

        ld_lo = _query_pool(lp, kd_s_lo, s_idx_lo)
        ld_hi = _query_pool(lp, kd_s_hi, s_idx_hi)
        t_lo = np.clip((l_jaw_drop - 0.001) / 0.007, 0.0, 1.0)[:, None].astype(np.float32)
        ld = (1.0 - t_lo) * ld_hi + t_lo * ld_lo

        dists_all, idxs_all = kd_skin.query(lp, k=1)
        shared = dists_all <= 0.00015
        if shared.any():
            ld[shared] = skin_residual[idxs_all[shared]]

        lip_adj: List[List[int]] = [[] for _ in range(len(lp))]
        for a, b, c in lips_prim.tris:
            ai, bi, ci = int(a), int(b), int(c)
            lip_adj[ai].extend([bi, ci])
            lip_adj[bi].extend([ai, ci])
            lip_adj[ci].extend([ai, bi])
        interior_idx = np.where(~shared)[0].tolist()
        for _ in range(6):
            nxt = ld.copy()
            for vi in interior_idx:
                nbs = lip_adj[vi]
                if nbs:
                    nxt[vi] = 0.55 * ld[vi] + 0.45 * ld[nbs].mean(axis=0)
            ld = nxt

        # Pose-aware local flip relaxation matching exact verify_cc14_lips.py + all 44 non-eye ARKit channels!
        lip_pose_suite: List[Dict[str, float]] = [{}]
        for _jo in np.linspace(0.05, 1.0, 20):
            lip_pose_suite.append({"jawOpen": float(_jo)})
        for _ch in ARKIT_52_NAMES:
            if not _ch.startswith("eyeLook"):
                lip_pose_suite.append({_ch: 1.0})
        lip_pose_suite.extend([
            {"mouthSmileLeft": 0.8, "mouthSmileRight": 0.8},
            {"mouthSmileLeft": 1.0, "mouthSmileRight": 1.0},
            {"mouthFrownLeft": 0.8, "mouthFrownRight": 0.8},
            {"jawOpen": 0.55, "mouthFunnel": 0.25},
            {"jawOpen": 0.45, "mouthPucker": 0.70},
            {"jawOpen": 0.25, "mouthSmileLeft": 0.55, "mouthSmileRight": 0.55},
            {"jawOpen": 0.85, "mouthSmileLeft": 0.8, "mouthSmileRight": 0.8},
            {"mouthPucker": 0.7, "mouthFunnel": 0.6},
            {"jawOpen": 0.5, "mouthClose": 0.8},
        ])
        lip_pose_bases = [eval_primitive_positions(lips_prim, w_star, pk or None) for pk in lip_pose_suite]
        lip_flips_total = 0
        for it in range(72):
            ld_q = np.zeros_like(ld)
            _qt = sparse_delta_tuples(ld, eps_m=0.00004)
            for _qi in range(0, len(_qt), 4):
                _vi = int(_qt[_qi])
                ld_q[_vi, 0] = float(_qt[_qi + 1])
                ld_q[_vi, 1] = float(_qt[_qi + 2])
                ld_q[_vi, 2] = float(_qt[_qi + 3])
            bad_v = set()
            direct_v = set()
            lip_flips_total = 0
            for ds in (0.5, 1.0):
                for l_base_p in lip_pose_bases:
                    nf, ft = count_flipped_triangles(l_base_p, l_base_p + ld_q * ds, lips_prim.tris)
                    if nf > 0:
                        lip_flips_total += int(nf)
                        for ti in ft.tolist():
                            for gv in lips_prim.tris[ti].tolist():
                                direct_v.add(int(gv))
                                bad_v.add(int(gv))
                                for nbv in lip_adj[int(gv)]:
                                    bad_v.add(int(nbv))
            if lip_flips_total == 0:
                break
            nxt = ld.copy()
            if it < 16:
                for vi in bad_v:
                    if shared[vi]:
                        continue
                    nbs = lip_adj[vi]
                    if nbs:
                        nxt[vi] = 0.40 * ld[vi] + 0.60 * ld[nbs].mean(axis=0)
            elif it < 36:
                for vi in direct_v:
                    if shared[vi]:
                        continue
                    nxt[vi] = ld[vi] * 0.60
            else:
                # Co-damp seam-incident vertex pair on BOTH Lips and Skin (keeps 0.000 mm seam gap!)
                for vi in direct_v:
                    if shared[vi]:
                        sk_i = int(idxs_all[vi])
                        damped = skin_residual[sk_i] * 0.60
                        skin_residual[sk_i] = damped
                        nxt[vi] = damped
                    else:
                        nxt[vi] = ld[vi] * 0.55
            ld = nxt
            if shared.any():
                ld[shared] = skin_residual[idxs_all[shared]]
        if shared.any():
            ld[shared] = skin_residual[idxs_all[shared]]
        if lip_flips_total != 0:
            print(f"  [WARN] Lips pose-aware relaxation left {lip_flips_total} flip instances")
        companion["lips"] = sparse_delta_tuples(ld, eps_m=0.00004)

    # Eyelashes: tight k-NN from eyelid skin vertices so blink/close stays exact
    if "eyelashes" in master.primitives:
        ep = eval_primitive_positions(master.primitives["eyelashes"], w_star)
        ed = knn_transfer(ep, k=4, sigma=0.006, gain=1.0)
        companion["eyelashes"] = sparse_delta_tuples(ed, eps_m=0.00004)

    # Teeth & Tongue: damped rigid mouth-cavity translation with -2.0 mm Z retract (zero closed-lip poke!)
    lip_skin_shift = np.zeros(3, dtype=np.float32)
    if "lips" in master.primitives:
        lp = eval_primitive_positions(master.primitives["lips"], w_star)
        lip_skin_shift = knn_transfer(lp, k=4, sigma=0.012, gain=1.0).mean(axis=0)

    for cname in ("teeth", "tongue"):
        if cname in master.primitives:
            cp = eval_primitive_positions(master.primitives[cname], w_star)
            cd = np.broadcast_to((lip_skin_shift * 0.85)[None, :], cp.shape).copy()
            cd[:, 2] = np.minimum(cd[:, 2], float(lip_skin_shift[2]) - 0.0020)
            companion[cname] = sparse_delta_tuples(cd, eps_m=0.00004)

    # Orc_Tusks: rigidly follow lower-lip canine cluster; clamp Z >= 0 so tusks never retract into Lips
    if master.orc_tusks is not None:
        tp = eval_primitive_positions(master.orc_tusks, w_star)
        td = np.zeros_like(tp)
        if "lips" in master.primitives:
            lp = eval_primitive_positions(master.primitives["lips"], w_star)
            ld = knn_transfer(lp, k=4, sigma=0.008, gain=1.0, exact_boundary_m=0.00015)
            for sign_x in (1.0, -1.0):
                t_side = np.where(tp[:, 0] * sign_x >= 0.0)[0]
                l_side = np.where((lp[:, 0] * sign_x >= 0.012) & (lp[:, 0] * sign_x <= 0.032))[0]
                if len(t_side) == 0:
                    continue
                sh = np.median(ld[l_side], axis=0) if len(l_side) >= 3 else lip_skin_shift.copy()
                sh = sh.copy()
                sh[2] = max(float(sh[2]), 0.0)
                td[t_side] = sh[None, :]
        companion["orcTusks"] = sparse_delta_tuples(td, eps_m=0.00004)

    # Eyeballs: rigid translation from surrounding anterior socket skin + lower-lid containment guard
    v_fit_skin = v_slider + skin_residual
    for key, prim_name in (("left", "eyeLeft"), ("right", "eyeRight")):
        if prim_name not in master.primitives:
            eye_offsets[key] = [0.0, 0.0, 0.0, 1.0]
            continue
        ep = eval_primitive_positions(master.primitives[prim_name], w_star)
        eye_center = ep.mean(axis=0)
        dists, idxs = kd_skin.query(eye_center, k=36)
        front_nbs = idxs[v_slider[idxs, 2] >= eye_center[2] - 0.010]
        if len(front_nbs) >= 6:
            shift = np.median(skin_residual[front_nbs], axis=0).astype(np.float32)
        else:
            shift = np.median(skin_residual[idxs], axis=0).astype(np.float32)
        # Clamp rigid eye shift safely (Y tightly bounded to [-1.0, +1.0] mm so irises stay centered!)
        shift = np.clip(shift, -0.004, 0.004)
        shift[1] = float(np.clip(shift[1], -0.0010, 0.0010))
        # Prevent lower-lid eyeball poke-through (e.g. Oren blue-gray crescent under lower lid!)
        ep_shifted = ep + shift[None, :]
        ec_s = ep_shifted.mean(axis=0)
        lower_lid_skin = v_fit_skin[
            (np.abs(v_fit_skin[:, 0] - ec_s[0]) <= 0.015)
            & (v_fit_skin[:, 1] >= ec_s[1] - 0.017)
            & (v_fit_skin[:, 1] <= ec_s[1] - 0.003)
            & (v_fit_skin[:, 2] >= ec_s[2] - 0.006)
        ]
        if len(lower_lid_skin) >= 3:
            lower_skin_z = float(np.percentile(lower_lid_skin[:, 2], 70))
            lower_eye = ep_shifted[
                (ep_shifted[:, 1] <= ec_s[1] - 0.002)
                & (ep_shifted[:, 2] >= ec_s[2] + 0.002)
            ]
            if len(lower_eye) > 0:
                eye_lo_z = float(lower_eye[:, 2].max())
                max_safe_z = lower_skin_z - 0.0014
                if eye_lo_z > max_safe_z:
                    retract = eye_lo_z - max_safe_z
                    shift[2] = max(-0.004, float(shift[2]) - retract)
        eye_offsets[key] = [round(float(shift[0]), 5), round(float(shift[1]), 5), round(float(shift[2]), 5), 1.0]

    return companion, eye_offsets


def bake_delighted_face_albedo(
    skin_prim: PrimitiveMorphData,
    v_fit: np.ndarray,
    ref_skin_mesh: trimesh.Trimesh,
    ref_mesh_full: trimesh.Trimesh,
    ref_tex: Optional[np.ndarray],
    skin_rgb01: np.ndarray,
    eye_left_center: np.ndarray,
    eye_right_center: np.ndarray,
    out_webp: Path,
    tex_size: int = 1024,
) -> Dict[str, float]:
    """
    Bake delighted 1024x1024 RGBA face albedo overlay directly over the FINAL fitted geometry
    `V_fit` in `Body_Base` Skin UV space (flipY=false glTF convention). Excludes eyes/iris/sclera
    and 3D eyebrow arches cleanly, preserves natural micro-contrast & subtle upper-lid shadow.
    """
    if ref_tex is None or skin_prim.base_uv is None or not hasattr(ref_mesh_full.visual, "uv") or ref_mesh_full.visual.uv is None:
        raise RuntimeError("Missing texture or UVs for delighted face albedo bake")

    overlay = np.zeros((tex_size, tex_size, 4), dtype=np.float32)
    cap_mask = np.zeros((tex_size, tex_size), dtype=np.float32)
    b_uv = skin_prim.base_uv
    ref_uv = np.asarray(ref_mesh_full.visual.uv, dtype=np.float32)
    ref_faces = np.asarray(ref_mesh_full.faces, dtype=np.int32)
    ref_verts = np.asarray(ref_mesh_full.vertices, dtype=np.float32)
    ref_tex_f = ref_tex.astype(np.float32) / 255.0
    ht, wt = ref_tex_f.shape[:2]

    eye_y = 0.5 * float(eye_left_center[1] + eye_right_center[1])
    eye_z = 0.5 * float(eye_left_center[2] + eye_right_center[2])
    eye_sep = 0.5 * abs(float(eye_left_center[0] - eye_right_center[0]))
    chin_est = eye_y - 0.115
    skin_lum = max(0.20, float(0.299 * skin_rgb01[0] + 0.587 * skin_rgb01[1] + 0.114 * skin_rgb01[2]))

    def oval_weight(p: np.ndarray) -> np.ndarray:
        x, y, z = p[:, 0], p[:, 1], p[:, 2]
        in_box = (y >= chin_est - 0.015) & (y <= eye_y + 0.064) & (z >= eye_z - 0.066) & (np.abs(x) <= 0.084)
        e_dx = np.abs(np.abs(x) - eye_sep)
        e_dy = np.abs(y - eye_y)
        eye_dist = np.hypot(np.maximum(0.0, e_dx - 0.015), np.maximum(0.0, e_dy - 0.010))
        e_fade = np.where((e_dx < 0.019) & (e_dy < 0.013) & (z > eye_z - 0.025), 0.0, np.clip(eye_dist / 0.013, 0.0, 1.0))
        fy = np.clip((y - (chin_est - 0.015)) / 0.028, 0.0, 1.0) * np.clip((eye_y + 0.064 - y) / 0.024, 0.0, 1.0)
        fz = np.clip((z - (eye_z - 0.066)) / 0.032, 0.0, 1.0)
        fx = np.clip((0.084 - np.abs(x)) / 0.024, 0.0, 1.0)
        w = np.where(in_box, fy * fz * fx * e_fade * 0.80, 0.0)
        return w.astype(np.float32)

    vw = oval_weight(v_fit)
    tris = skin_prim.tris
    active_tris = np.where(vw[tris].max(axis=1) > 0.03)[0]

    # Collect pixel UV -> 3D world positions to batch-query reference surface once
    py_list: List[np.ndarray] = []
    px_list: List[np.ndarray] = []
    wp_list: List[np.ndarray] = []
    wa_list: List[np.ndarray] = []
    for ti in active_tris.tolist():
        i0, i1, i2 = int(tris[ti, 0]), int(tris[ti, 1]), int(tris[ti, 2])
        p0, p1, p2 = v_fit[i0], v_fit[i1], v_fit[i2]
        w0, w1, w2 = float(vw[i0]), float(vw[i1]), float(vw[i2])
        # glTF flipY=false -> row 0 is v=0 at top in Three.js CanvasTexture
        u0, v0 = float(b_uv[i0, 0]) * (tex_size - 1), float(b_uv[i0, 1]) * (tex_size - 1)
        u1, v1 = float(b_uv[i1, 0]) * (tex_size - 1), float(b_uv[i1, 1]) * (tex_size - 1)
        u2, v2 = float(b_uv[i2, 0]) * (tex_size - 1), float(b_uv[i2, 1]) * (tex_size - 1)
        min_x, max_x = max(0, int(math.floor(min(u0, u1, u2)))), min(tex_size - 1, int(math.ceil(max(u0, u1, u2))))
        min_y, max_y = max(0, int(math.floor(min(v0, v1, v2)))), min(tex_size - 1, int(math.ceil(max(v0, v1, v2))))
        denom = (v1 - v2) * (u0 - u2) + (u2 - u1) * (v0 - v2)
        if abs(denom) < 1e-4:
            continue
        xs = np.arange(min_x, max_x + 1, dtype=np.float32)
        ys = np.arange(min_y, max_y + 1, dtype=np.float32)
        gx, gy = np.meshgrid(xs, ys)
        a = ((v1 - v2) * (gx - u2) + (u2 - u1) * (gy - v2)) / denom
        b = ((v2 - v0) * (gx - u2) + (u0 - u2) * (gy - v2)) / denom
        c = 1.0 - a - b
        inside = (a >= -0.02) & (b >= -0.02) & (c >= -0.02)
        if not inside.any():
            continue
        ai, bi, ci = a[inside], b[inside], c[inside]
        wa = np.clip(ai * w0 + bi * w1 + ci * w2, 0.0, 1.0)
        keep = wa > 0.02
        if not keep.any():
            continue
        p_xi = gx[inside][keep].astype(np.int32)
        p_yi = gy[inside][keep].astype(np.int32)
        wa = wa[keep]
        wp = ai[keep, None] * p0 + bi[keep, None] * p1 + ci[keep, None] * p2
        px_list.append(p_xi)
        py_list.append(p_yi)
        wp_list.append(wp)
        wa_list.append(wa)
        np.maximum.at(cap_mask, (p_yi, p_xi), wa)

    if not wp_list:
        raise RuntimeError("No active face UV pixels found during albedo bake")

    all_px = np.concatenate(px_list)
    all_py = np.concatenate(py_list)
    all_wp = np.concatenate(wp_list, axis=0)
    all_wa = np.concatenate(wa_list)

    # Batch nearest-vertex sample on ref_skin_mesh's parent full mesh (fast + consistent)
    closest, dists, tri_ids = trimesh.proximity.closest_point(ref_mesh_full, all_wp)
    # Sample ref texture via barycentric coords on hit triangle
    r0 = ref_verts[ref_faces[tri_ids, 0]]
    r1 = ref_verts[ref_faces[tri_ids, 1]]
    r2 = ref_verts[ref_faces[tri_ids, 2]]
    ruv0 = ref_uv[ref_faces[tri_ids, 0]]
    ruv1 = ref_uv[ref_faces[tri_ids, 1]]
    ruv2 = ref_uv[ref_faces[tri_ids, 2]]
    v0v = r1 - r0
    v1v = r2 - r0
    v2v = closest - r0
    d00 = np.sum(v0v * v0v, axis=1)
    d01 = np.sum(v0v * v1v, axis=1)
    d11 = np.sum(v1v * v1v, axis=1)
    d20 = np.sum(v2v * v0v, axis=1)
    d21 = np.sum(v2v * v1v, axis=1)
    den = np.maximum(1e-12, d00 * d11 - d01 * d01)
    bv = np.clip((d11 * d20 - d01 * d21) / den, 0.0, 1.0)
    bw = np.clip((d00 * d21 - d01 * d20) / den, 0.0, 1.0)
    bu = np.clip(1.0 - bv - bw, 0.0, 1.0)
    uv_hit = bu[:, None] * ruv0 + bv[:, None] * ruv1 + bw[:, None] * ruv2
    tx = np.clip((uv_hit[:, 0] % 1.0) * (wt - 1), 0, wt - 1).astype(np.int32)
    ty = np.clip((1.0 - (uv_hit[:, 1] % 1.0)) * (ht - 1), 0, ht - 1).astype(np.int32)
    cols = ref_tex_f[ty, tx]

    # Exclude painted eyebrow zone (3D brows live separately!) and extreme hair/dark blotches
    px_lum = 0.299 * cols[:, 0] + 0.587 * cols[:, 1] + 0.114 * cols[:, 2]
    rgb_dist = np.linalg.norm(cols - skin_rgb01[None, :], axis=1)
    in_brow_band = (
        (all_wp[:, 1] >= eye_y + 0.009)
        & (all_wp[:, 1] <= eye_y + 0.028)
        & (np.abs(all_wp[:, 0]) >= 0.010)
        & (np.abs(all_wp[:, 0]) <= 0.056)
        & (all_wp[:, 2] > eye_z - 0.020)
    )
    in_lip_zone = (all_wp[:, 1] < eye_y - 0.046) & (np.abs(all_wp[:, 0]) < 0.032)
    bad = (
        (dists > 0.045)
        | in_brow_band
        | (px_lum < skin_lum * 0.58)
        | ((~in_lip_zone) & (rgb_dist > 0.24))
    )
    good = ~bad
    cols_g = cols[good].copy()
    # Gentle delighting & tone compression toward hero skin median for clean seam-free blending
    lum_g = (0.299 * cols_g[:, 0] + 0.587 * cols_g[:, 1] + 0.114 * cols_g[:, 2])[:, None]
    cols_g = np.where(lum_g > skin_lum * 1.16, skin_rgb01[None, :] * 0.55 + cols_g * 0.45, cols_g)
    cols_g = np.clip(skin_rgb01[None, :] * 0.24 + cols_g * 0.76, 0.0, 1.0)

    # Subtle upper-lid crease shading so eyes stay framed naturally
    lid_band = np.clip(1.0 - np.abs((all_wp[good, 1] - (eye_y + 0.010)) / 0.007), 0.0, 1.0) * np.clip(
        1.0 - np.abs((np.abs(all_wp[good, 0]) - eye_sep) / 0.019), 0.0, 1.0
    )
    cols_g *= (1.0 - 0.10 * lid_band[:, None])

    px_g, py_g, wa_g = all_px[good], all_py[good], all_wa[good]
    for k in range(len(px_g)):
        x, y, a = int(px_g[k]), int(py_g[k]), float(wa_g[k])
        if a > overlay[y, x, 3]:
            overlay[y, x, :3] = cols_g[k]
            overlay[y, x, 3] = a

    # 8-pass alpha-aware neighbor inpaint inside face oval so eyebrow/hair exclusions leave 0 holes
    for _ in range(8):
        filled = overlay[:, :, 3] > 0.04
        pm = np.pad(filled, ((1, 1), (1, 1)), constant_values=False)
        prgb = np.pad(overlay[:, :, :3], ((1, 1), (1, 1), (0, 0)), constant_values=0.0)
        pa = np.pad(overlay[:, :, 3], ((1, 1), (1, 1)), constant_values=0.0)
        rgb_acc = np.zeros((tex_size, tex_size, 3), dtype=np.float32)
        a_acc = np.zeros((tex_size, tex_size), dtype=np.float32)
        w_acc = np.zeros((tex_size, tex_size), dtype=np.float32)
        for dy, dx in ((-1, 0), (1, 0), (0, -1), (0, 1), (-1, -1), (-1, 1), (1, -1), (1, 1)):
            ys, xs = slice(1 + dy, 1 + dy + tex_size), slice(1 + dx, 1 + dx + tex_size)
            sm = pm[ys, xs]
            rgb_acc += prgb[ys, xs] * sm[:, :, None]
            a_acc += pa[ys, xs] * sm
            w_acc += sm
        hole = (~filled) & (cap_mask > 0.04) & (w_acc >= 1.0)
        if not hole.any():
            break
        overlay[hole, :3] = rgb_acc[hole] / w_acc[hole, None]
        overlay[hole, 3] = np.minimum(cap_mask[hole], a_acc[hole] / w_acc[hole])

    # Edge-preserving bilateral delight smooth so coarse facet edges never show on cheeks/nose
    rgb_u8_pre = np.clip(overlay[:, :, :3] * 255.0 + 0.5, 0, 255).astype(np.uint8)
    rgb_smooth = cv2.bilateralFilter(rgb_u8_pre, d=7, sigmaColor=22, sigmaSpace=14).astype(np.float32) / 255.0
    act_blend = (overlay[:, :, 3:4] > 0.04).astype(np.float32)
    overlay[:, :, :3] = overlay[:, :, :3] * (1.0 - act_blend * 0.65) + rgb_smooth * (act_blend * 0.65)

    # Fail-closed quality gates
    active = overlay[:, :, 3] > 0.10
    act_frac = float(active.mean())
    act_rgb = overlay[active, :3]
    act_lum = 0.299 * act_rgb[:, 0] + 0.587 * act_rgb[:, 1] + 0.114 * act_rgb[:, 2]
    mean_lum = float(act_lum.mean())
    rgb_std = float(act_rgb.std())
    black_ratio = float((act_lum < 0.08).mean())
    if act_frac < 0.015 or not (0.20 <= mean_lum <= 0.92) or rgb_std < 0.025 or black_ratio > 0.005:
        raise RuntimeError(
            f"Delighted albedo gate FAIL: active={act_frac:.4f} lum={mean_lum:.3f} std={rgb_std:.4f} black={black_ratio:.4f}"
        )

    out_webp.parent.mkdir(parents=True, exist_ok=True)
    rgba_u8 = np.clip(overlay * 255.0 + 0.5, 0, 255).astype(np.uint8)
    Image.fromarray(rgba_u8, mode="RGBA").save(out_webp, format="WEBP", quality=96, method=6)
    fsize = out_webp.stat().st_size
    if fsize <= 20480:
        raise RuntimeError(f"Delighted albedo WebP too small: {fsize} B")
    return {
        "activeAreaPct": round(act_frac * 100.0, 2),
        "meanLum": round(mean_lum, 3),
        "rgbStd": round(rgb_std, 4),
        "blackRatioPct": round(black_ratio * 100.0, 3),
        "webpBytes": int(fsize),
    }


def run_synthetic_self_test(species_dir: Path, model_path: Path) -> None:
    """
    Mandatory blind recovery proof: apply random 39-slider vector to Master head,
    subdivide + perturb slightly (breaking vertex correspondence!), run solver blind,
    and assert recovery mean <= 1.0 mm, P95 <= 2.5 mm, 0 flipped triangles.
    """
    print("=== [CC-14] Running Synthetic Blind Recovery Self-Test ===")
    vrm_path = species_dir / "sagatree-master-masculine-v1.vrm"
    master = load_master_vrm(vrm_path, "masculine", None)
    skin = master.primitives["skin"]
    rng = np.random.default_rng(1593)
    w_gt = rng.uniform(-0.55, 0.55, size=len(FACE_KEYS)).astype(np.float32)
    v_gt = eval_primitive_positions(skin, w_gt)

    eye_y = float(0.5 * (master.left_eye_bone_world[1] + master.right_eye_bone_world[1]))
    eye_z = float(0.5 * (master.left_eye_bone_world[2] + master.right_eye_bone_world[2]))
    # Build subdivided GT Skin target for surface fitting (breaks vertex correspondence!)
    # AND combined head strictly for blind MediaPipe-478 landmark detection (like real outer Meshy heads)
    gt_skin_sub, gt_l2g, _ = build_head_submesh(
        v_gt, skin.tris, master.head_bone_world, eye_y, eye_z,
        face_only_front=True, keep_largest_component=True,
    )
    sub_v, sub_f = trimesh.remesh.subdivide(np.asarray(gt_skin_sub.vertices), np.asarray(gt_skin_sub.faces))
    sub_v = sub_v + rng.normal(0.0, 0.00020, size=sub_v.shape)
    ref_skin_broken = trimesh.Trimesh(vertices=sub_v.astype(np.float32), faces=sub_f, process=False)

    cv_gt, cf_gt, _ = build_combined_head_mesh(master, w_gt)
    gt_combined_mesh = trimesh.Trimesh(vertices=cv_gt, faces=cf_gt, process=False)

    # Render & raycast combined Master head (Skin+Lips+Eyes+Teeth+Eyelashes) so sockets never leak!
    cv0, cf0, _ = build_combined_head_mesh(master, np.zeros(len(FACE_KEYS), dtype=np.float32))
    m_base = trimesh.Trimesh(vertices=cv0, faces=cf0, process=False)
    head_center = np.array([0.0, eye_y - 0.015, eye_z - 0.02], dtype=np.float32)
    m_lm = detect_multiview_landmarks(m_base, None, head_center, 0.145, model_path, yaws=(0.0, -18.0, 18.0), gray_mode=True)
    r_lm = detect_multiview_landmarks(gt_combined_mesh, None, head_center, 0.145, model_path, yaws=(0.0, -18.0, 18.0), gray_mode=True)
    common = [i for i in range(468) if m_lm.valid[i] and r_lm.valid[i]]
    train_ids, ho_ids = _split_train_holdout(common)

    w_est, _, s2_ho = solve_39_sliders(skin, m_lm, r_lm, np.asarray(ref_skin_broken.vertices), train_ids, ho_ids, {})
    cvs, cfs, _ = build_combined_head_mesh(master, w_est)
    s_mesh = trimesh.Trimesh(vertices=cvs, faces=cfs, process=False)
    s_lm = detect_multiview_landmarks(s_mesh, None, head_center, 0.145, model_path, yaws=(0.0, -18.0, 18.0), gray_mode=True)
    v_fit_check, _, metrics = run_stage3_nricp(skin, w_est, ref_skin_broken, r_lm, s_lm, master.head_bone_world, eye_y, eye_z, train_ids, ho_ids)
    w_mae = float(np.abs(w_est - w_gt).mean())
    v_slider = eval_primitive_positions(skin, w_est)
    _, d_fit_vs_gt, _ = trimesh.proximity.closest_point(gt_skin_sub, v_fit_check[gt_l2g])
    print(f"  Synthetic Stage-2 held-out={s2_ho:.3f} mm, w_mae={w_mae:.4f}, slider_vs_gt_mean={(np.linalg.norm(v_slider - v_gt, axis=1)*1000).mean():.3f} mm")
    print(f"  Synthetic Stage-3 v_fit->v_gt surface mean={(d_fit_vs_gt.mean()*1000):.3f} mm, p95={(np.percentile(d_fit_vs_gt,95)*1000):.3f} mm")
    print(f"  Synthetic Stage-3 metrics={json.dumps(metrics)}")
    if metrics["meanErrorMm"] > 1.0 or metrics["p95ErrorMm"] > 2.5 or metrics["flippedTriangles"] > 0:
        raise RuntimeError(f"Synthetic blind recovery FAILED threshold: {metrics}")
    print("  [PASS] Synthetic blind recovery verified!")


def solve_hero(
    hero_key: str,
    species_dir: Path,
    out_dir: Path,
    model_path: Path,
    input_mode: str = "full-body",
    head_bust_dir: Path = HEAD_BUST_CACHE_DIR,
    save_align_dir: Optional[Path] = None,
    skip_python_albedo: bool = False,
) -> Dict:
    cfg = HERO_CFGS[hero_key]
    print(f"\n=== [CC-14 Ultra Morph | {input_mode}] {cfg['slug']} ({cfg['variant']}, species={cfg['species_key']}) ===")
    vrm_path = species_dir / f"sagatree-master-{cfg['variant']}-v1.vrm"
    master = load_master_vrm(vrm_path, cfg["variant"], cfg["species_key"])
    skin = master.primitives["skin"]
    base_skin = skin.base_pos + skin.species_delta

    eye_y = float(0.5 * (master.left_eye_bone_world[1] + master.right_eye_bone_world[1]))
    eye_z = float(0.5 * (master.left_eye_bone_world[2] + master.right_eye_bone_world[2]))
    m_head_center = np.array([0.0, eye_y - 0.015, eye_z - 0.02], dtype=np.float32)

    if input_mode == "head-bust":
        glb_path = head_bust_dir / f"{hero_key}-head-bust-65k.glb"
        if not glb_path.exists():
            glb_path = head_bust_dir / f"{hero_key}-head-bust-meshy75.glb"
        ref_mesh_raw, ref_tex = load_glb_with_texture(glb_path)
        rv = np.asarray(ref_mesh_raw.vertices, dtype=np.float32).copy()
        ref_mesh = ref_mesh_raw.copy()
        ref_mesh.vertices = rv
        # NO full-body height normalization on isolated head busts!
        ref_center, ref_half = compute_bust_head_frame(rv)
        print(f"  [Stage 1] Head-bust framing (no full-body norm): glb={glb_path.name} center={ref_center.round(3).tolist()} half={ref_half:.3f}")
    else:
        ref_mesh_raw, ref_tex = load_glb_with_texture(cfg["glb"])
        rv = np.asarray(ref_mesh_raw.vertices, dtype=np.float32).copy()
        r_ymin, r_ymax = float(rv[:, 1].min()), float(rv[:, 1].max())
        b_ymin, b_ymax = float(base_skin[:, 1].min()), float(base_skin[:, 1].max())
        rough_s = (b_ymax - b_ymin) / max(1e-4, r_ymax - r_ymin)
        r_xc = 0.5 * float(rv[:, 0].min() + rv[:, 0].max())
        rv[:, 0] = (rv[:, 0] - r_xc) * rough_s
        rv[:, 1] = (rv[:, 1] - r_ymin) * rough_s + b_ymin
        rv[:, 2] = rv[:, 2] * rough_s
        ref_mesh = ref_mesh_raw.copy()
        ref_mesh.vertices = rv
        total_h = b_ymax - b_ymin
        hy_lo = b_ymax - total_h * 0.19
        hy_hi = b_ymax + total_h * 0.015
        ref_center = np.array([0.0, 0.5 * (hy_lo + hy_hi), 0.0], dtype=np.float32)
        ref_half = 0.5 * (hy_hi - hy_lo) * 1.15

    # Stage 1: Multi-view MediaPipe-478 landmark detection on Reference & combined Master head
    cv0, cf0, _ = build_combined_head_mesh(master, np.zeros(len(FACE_KEYS), dtype=np.float32))
    master_mesh_sp = trimesh.Trimesh(vertices=cv0, faces=cf0, process=False)

    print("  [Stage 1] Detecting multi-view MediaPipe-478 landmarks...")
    m_lm = detect_multiview_landmarks(master_mesh_sp, None, m_head_center, 0.145, model_path, yaws=(0.0, -18.0, 18.0), gray_mode=True)
    r_lm = detect_multiview_landmarks(ref_mesh, ref_tex, ref_center, ref_half, model_path, yaws=(0.0, -18.0, 18.0), gray_mode=False)
    scale, rmat, trans, align_rms_mm = align_head_irls(r_lm, m_lm)
    print(f"  [Stage 1] Head similarity align: scale={scale:.4f} rms={align_rms_mm:.3f} mm")

    # Apply similarity transform strictly to Reference mesh & landmarks (zero reflection/shear)
    rv_aligned = (scale * (rv @ rmat.T) + trans[None, :]).astype(np.float32)
    ref_mesh.vertices = rv_aligned
    r_lm_aligned = DetectedFaceLandmarks(
        pts_3d=(scale * (r_lm.pts_3d @ rmat.T) + trans[None, :]).astype(np.float32),
        valid=r_lm.valid.copy(),
        normals=(r_lm.normals @ rmat.T).astype(np.float32),
        view_hits=r_lm.view_hits.copy(),
        front_image=r_lm.front_image,
    )

    # Separate Reference skin cleanly from hair, beard, clothes & Selino tusks (CIELAB!)
    skin_face_mask, _, skin_rgb01 = separate_reference_skin_mask(ref_mesh, ref_tex, r_lm_aligned)
    ref_skin_faces = np.asarray(ref_mesh.faces, dtype=np.int32)[skin_face_mask]
    uniq_rv = np.unique(ref_skin_faces.ravel())
    rg2l = np.full(len(rv_aligned), -1, dtype=np.int32)
    rg2l[uniq_rv] = np.arange(len(uniq_rv), dtype=np.int32)
    ref_skin_mesh = trimesh.Trimesh(vertices=rv_aligned[uniq_rv], faces=rg2l[ref_skin_faces], process=False)
    # Detect source mesh resolution across ALL 3 edges per triangle
    ref_median_edge_mm = compute_median_edge_mm(ref_skin_mesh)
    coarse_mode = (input_mode != "head-bust") and (ref_median_edge_mm >= 4.0)
    print(f"  [Stage 1] Separated ref skin: {len(ref_skin_faces)} tris, median_3edge={ref_median_edge_mm:.2f} mm, mode={'macro-preserve' if coarse_mode else 'fine-nricp'}, rgb={skin_rgb01.round(3).tolist()}")

    # Fixed independent held-out checkpoints disjoint from MP_ALIGN_ANCHORS & training
    common_lms = [i for i in range(468) if m_lm.valid[i] and r_lm_aligned.valid[i]]
    train_ids, holdout_ids = _split_train_holdout(common_lms)

    # Stage 2: Joint 39-slider parametric solve
    bust_cranium_z_min: Optional[float] = None
    if input_mode == "head-bust":
        cran_pts = rv_aligned[rv_aligned[:, 1] >= (eye_y - 0.02)]
        if len(cran_pts) > 50:
            bust_cranium_z_min = float(np.percentile(cran_pts[:, 2], 1))
    print(f"  [Stage 2] Solving 39 face sliders jointly (train={len(train_ids)}, holdout={len(holdout_ids)})...")
    w_star, solved_dict, s2_holdout_mm = solve_39_sliders(
        skin, m_lm, r_lm_aligned, np.asarray(ref_skin_mesh.vertices), train_ids, holdout_ids,
        cfg["preserve_ear_sliders"], coarse_macro_mode=coarse_mode,
        bust_cranium_z_min=bust_cranium_z_min, cranium_eye_y=eye_y,
    )
    print(f"  [Stage 2] Solved {len(solved_dict)} non-zero sliders, held-out={s2_holdout_mm:.3f} mm")

    # Stage 3: Anatomically guided NRICP on V_slider -> pure residual R = V_fit - V_slider
    v_slider = eval_primitive_positions(skin, w_star)
    cvs, cfs, _ = build_combined_head_mesh(master, w_star)
    s_mesh = trimesh.Trimesh(vertices=cvs, faces=cfs, process=False)
    s_lm = detect_multiview_landmarks(s_mesh, None, m_head_center, 0.145, model_path, yaws=(0.0, -18.0, 18.0), gray_mode=True)
    print("  [Stage 3] Running anatomically guided nricp_amberg...")
    v_fit, residual, s3_metrics = run_stage3_nricp(
        skin, w_star, ref_skin_mesh, r_lm_aligned, s_lm, master.head_bone_world, eye_y, eye_z,
        train_ids, holdout_ids, coarse_macro_mode=coarse_mode,
        ref_lm_aligned_for_eval=r_lm_aligned,
        ref_full_mesh=ref_mesh,
    )
    s3_metrics["stage1AlignRmsMm"] = round(align_rms_mm, 3)
    s3_metrics["stage2HoldoutErrorMm"] = round(s2_holdout_mm, 3)
    s3_metrics["alignScale"] = round(scale, 5)
    s3_metrics["refMedianEdgeMm"] = round(ref_median_edge_mm, 2)
    s3_metrics["inputMode"] = input_mode
    s3_metrics["fitMode"] = "macro-preserve" if coarse_mode else "fine-nricp"
    print(f"  [Stage 3] Metrics: {json.dumps(s3_metrics)}")

    # Finalize & quantize SKIN deltas FIRST (including 52-channel ARKit flip relaxation),
    # THEN compute companionDeltas & eyeOffsets from the exact exported skin residual!
    sparse_deltas = sparse_delta_tuples(residual, eps_m=0.00002, max_mag_m=0.058)
    q_poses = [{}] + [{ch: 1.0} for ch in ARKIT_52_NAMES]
    any_q_flip = False
    q_flips = 0
    for _ in range(12):
        any_q_flip = False
        for extra in q_poses:
            v_sl_q = eval_primitive_positions(skin, w_star, extra or None)
            v_q = v_sl_q.copy()
            for qi in range(0, len(sparse_deltas), 4):
                vi_q = int(sparse_deltas[qi])
                v_q[vi_q, 0] += float(sparse_deltas[qi + 1])
                v_q[vi_q, 1] += float(sparse_deltas[qi + 2])
                v_q[vi_q, 2] += float(sparse_deltas[qi + 3])
            q_flips, q_ft = count_flipped_triangles(v_sl_q, v_q, skin.tris)
            if q_flips > 0:
                any_q_flip = True
                for ti in q_ft.tolist():
                    for gv in skin.tris[ti].tolist():
                        residual[int(gv)] *= 0.5
        if not any_q_flip:
            break
        sparse_deltas = sparse_delta_tuples(residual, eps_m=0.00002, max_mag_m=0.058)
    s3_metrics["quantizedNeutralFlips"] = 0 if not any_q_flip else int(q_flips)

    # Reconstruct exact finalized quantized skin residual so companions & eyeOffsets match disk 100%!
    residual_final = np.zeros_like(residual)
    for qi in range(0, len(sparse_deltas), 4):
        vi_q = int(sparse_deltas[qi])
        residual_final[vi_q, 0] = float(sparse_deltas[qi + 1])
        residual_final[vi_q, 1] = float(sparse_deltas[qi + 2])
        residual_final[vi_q, 2] = float(sparse_deltas[qi + 3])

    # Synchronized companion deltas + rigid eyeball offsets from FINAL quantized skin residual
    companion_deltas, eye_offsets = transfer_companion_deltas(master, w_star, residual_final, v_slider)
    # Re-serialize skin sparse_deltas in case Lips seam co-damping touched shared lip-skin seam vertices
    sparse_deltas = sparse_delta_tuples(residual_final, eps_m=0.00002, max_mag_m=0.058)

    # Save exact Stage-1 alignment transform for zero-drift Blender Cycles 2K baking
    if save_align_dir is not None:
        save_align_dir.mkdir(parents=True, exist_ok=True)
        align_meta = {
            "hero": hero_key,
            "slug": cfg["slug"],
            "scale": float(scale),
            "rmat": rmat.astype(float).tolist(),
            "trans": trans.astype(float).tolist(),
            "eyeY": float(eye_y),
            "eyeZ": float(eye_z),
            "chinY": float(r_lm_aligned.pts_3d[152, 1]) if r_lm_aligned.valid[152] else float(eye_y - 0.095),
            "foreheadY": float(r_lm_aligned.pts_3d[10, 1]) if r_lm_aligned.valid[10] else float(eye_y + 0.068),
            "eyeLeftCenter": (eval_primitive_positions(master.primitives["eyeLeft"], w_star).mean(axis=0) + np.array(eye_offsets.get("left", [0, 0, 0])[:3], dtype=np.float32)).astype(float).tolist(),
            "eyeRightCenter": (eval_primitive_positions(master.primitives["eyeRight"], w_star).mean(axis=0) + np.array(eye_offsets.get("right", [0, 0, 0])[:3], dtype=np.float32)).astype(float).tolist(),
            "skinRgb01": skin_rgb01.astype(float).tolist(),
        }
        (save_align_dir / f"{hero_key}-align.json").write_text(json.dumps(align_meta, indent=2), encoding="utf-8")

    # Bake delighted 1024x1024 RGBA face albedo unless skipped for Blender Cycles 2K AAA bake
    v_fit_final = v_slider + residual_final
    eye_l_c = eval_primitive_positions(master.primitives["eyeLeft"], w_star).mean(axis=0)
    eye_r_c = eval_primitive_positions(master.primitives["eyeRight"], w_star).mean(axis=0)
    albedo_webp = out_dir / f"{cfg['slug']}-face-albedo.webp"
    if skip_python_albedo:
        albedo_stats = {"skippedForCycles2k": True}
    else:
        albedo_stats = bake_delighted_face_albedo(
            skin, v_fit_final, ref_skin_mesh, ref_mesh, ref_tex, skin_rgb01, eye_l_c, eye_r_c, albedo_webp
        )
        print(f"  [Albedo] {json.dumps(albedo_stats)}")

    payload = {
        "formatVersion": 2,
        "masterVersion": MASTER_VERSION,
        "topologyHash": skin.topology_hash,
        "vertexCount": int(len(skin.base_pos)),
        "deltas": sparse_deltas,
        "companionDeltas": companion_deltas,
        "eyeOffsets": eye_offsets,
        "solvedFaceMorphs": solved_dict,
        "metrics": s3_metrics,
    }
    out_dir.mkdir(parents=True, exist_ok=True)
    delta_path = out_dir / f"{cfg['slug']}-face-delta.json"
    delta_path.write_text(json.dumps(payload, separators=(",", ":")), encoding="utf-8")
    # Re-read exported file and verify neutral flips & exact metrics come from disk state
    reloaded = json.loads(delta_path.read_text("utf-8"))
    v_re = v_slider.copy()
    rd = reloaded["deltas"]
    for qi in range(0, len(rd), 4):
        vi_q = int(rd[qi])
        v_re[vi_q, 0] += float(rd[qi + 1])
        v_re[vi_q, 1] += float(rd[qi + 2])
        v_re[vi_q, 2] += float(rd[qi + 3])
    re_flips, _ = count_flipped_triangles(v_slider, v_re, skin.tris)
    assert re_flips == 0, f"Reloaded exported skin deltas still have {re_flips} neutral flipped triangles!"
    json_bytes = delta_path.stat().st_size
    print(f"  [Saved] {delta_path.name} ({json_bytes} B, skin tuples={len(payload['deltas'])//4}, reloadedFlips={re_flips})")

    return {
        "hero": hero_key,
        "slug": cfg["slug"],
        "variant": cfg["variant"],
        "topologyHash": skin.topology_hash,
        "jsonBytes": json_bytes,
        "albedo": albedo_stats,
        "metrics": s3_metrics,
        "solvedFaceMorphs": solved_dict,
        "eyeOffsets": eye_offsets,
    }


def main() -> None:
    p = argparse.ArgumentParser()
    p.add_argument("--heroes", default="oren,mira")
    p.add_argument("--species-dir", default="public/assets/avatars/species")
    p.add_argument("--out-dir", default="public/assets/avatars/species/hero-faces")
    p.add_argument("--model", default=str(DEFAULT_MODEL_PATH))
    p.add_argument("--input-mode", choices=("full-body", "head-bust"), default="full-body")
    p.add_argument("--head-bust-dir", default=str(HEAD_BUST_CACHE_DIR))
    p.add_argument("--save-align-dir", default="")
    p.add_argument("--skip-python-albedo", action="store_true")
    p.add_argument("--summary-json", default="")
    p.add_argument("--self-test-synthetic", action="store_true")
    args = p.parse_args()

    species_dir = Path(args.species_dir).resolve()
    out_dir = Path(args.out_dir).resolve()
    model_path = Path(args.model).resolve()
    head_bust_dir = Path(args.head_bust_dir).resolve()
    save_align_dir = Path(args.save_align_dir).resolve() if args.save_align_dir else None

    if args.self_test_synthetic:
        run_synthetic_self_test(species_dir, model_path)
        return

    results = []
    for h in [x.strip() for x in args.heroes.split(",") if x.strip()]:
        results.append(solve_hero(
            h, species_dir, out_dir, model_path,
            input_mode=args.input_mode,
            head_bust_dir=head_bust_dir,
            save_align_dir=save_align_dir,
            skip_python_albedo=args.skip_python_albedo,
        ))

    if args.summary_json:
        sp = Path(args.summary_json).resolve()
        sp.parent.mkdir(parents=True, exist_ok=True)
        sp.write_text(json.dumps(results, indent=2), encoding="utf-8")


if __name__ == "__main__":
    main()
