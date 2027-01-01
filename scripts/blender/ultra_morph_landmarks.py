#!/usr/bin/env python3
"""
ultra_morph_landmarks.py — Multi-view MediaPipe-478 landmark raycaster, CIELAB skin/accessory
separation (works on green-skinned orc Selino!), and Umeyama/Kabsch IRLS similarity alignment.
"""
from __future__ import annotations

from dataclasses import dataclass
from pathlib import Path
from typing import Dict, List, Optional, Tuple

import cv2
import mediapipe as mp
import numpy as np
import trimesh
from mediapipe.tasks.python import BaseOptions, vision

# Canonical MediaPipe-478 anatomical landmark groups (used for weighted alignment, solve & NRICP)
MP_LEFT_EYE_UPPER = [33, 246, 161, 160, 159, 158, 157, 173, 133]
MP_LEFT_EYE_LOWER = [33, 7, 163, 144, 145, 153, 154, 155, 133]
MP_RIGHT_EYE_UPPER = [362, 398, 384, 385, 386, 387, 388, 466, 263]
MP_RIGHT_EYE_LOWER = [362, 382, 381, 380, 374, 373, 390, 249, 263]
MP_LEFT_BROW = [70, 63, 105, 66, 107, 46, 53, 52, 65, 55]
MP_RIGHT_BROW = [300, 293, 334, 296, 336, 276, 283, 282, 295, 285]
MP_NOSE_BRIDGE = [168, 6, 197, 195, 5, 4, 1]
MP_NOSE_WINGS = [98, 97, 2, 326, 327, 129, 49, 64, 358, 279, 294, 48, 278]
MP_OUTER_LIP_UPPER = [61, 185, 40, 39, 37, 0, 267, 269, 270, 409, 291]
MP_OUTER_LIP_LOWER = [61, 146, 91, 181, 84, 17, 314, 405, 321, 375, 291]
MP_INNER_LIP_UPPER = [78, 191, 80, 81, 82, 13, 312, 311, 310, 415, 308]
MP_INNER_LIP_LOWER = [78, 95, 88, 178, 87, 14, 317, 402, 318, 324, 308]
MP_JAW_OVAL = [10, 338, 297, 332, 284, 251, 389, 356, 454, 323, 361, 288, 397, 365, 379, 378, 400, 377, 152, 148, 176, 149, 150, 136, 172, 58, 132, 93, 234, 127, 162, 21, 54, 103, 67, 109]
MP_CHEEK_SAMPLES = [116, 117, 118, 123, 205, 345, 346, 347, 352, 425, 10, 151, 9]

# Robust core anchors for Stage 1 similarity alignment (hair/beard/tusk free; includes chin & brow-bridge for scale)
MP_ALIGN_ANCHORS = sorted(set(
    [33, 133, 362, 263, 168, 6, 197, 195, 5, 4, 1, 2, 98, 327, 61, 291, 0, 17, 152, 172, 397, 151]
    + MP_LEFT_EYE_UPPER + MP_LEFT_EYE_LOWER + MP_RIGHT_EYE_UPPER + MP_RIGHT_EYE_LOWER
    + MP_NOSE_BRIDGE
))

# Disjoint independent held-out checkpoints fixed BEFORE Stage 1 alignment (never used in align or Stage 2/3 train!)
MP_FIXED_HOLDOUT = sorted(set(
    [116, 117, 118, 123, 205, 187, 207, 214, 138, 150, 149, 176, 148,
     345, 346, 347, 352, 425, 411, 427, 434, 367, 379, 378, 400, 377,
     67, 103, 109, 297, 332, 338, 108, 337, 9, 8]
) - set(MP_ALIGN_ANCHORS))

# Weighted landmark priorities for Stage 2 & Stage 3
LANDMARK_PRIORITY_WEIGHTS: Dict[int, float] = {}
for _i in MP_LEFT_EYE_UPPER + MP_LEFT_EYE_LOWER + MP_RIGHT_EYE_UPPER + MP_RIGHT_EYE_LOWER:
    LANDMARK_PRIORITY_WEIGHTS[_i] = 3.2
for _i in [33, 133, 362, 263]:
    LANDMARK_PRIORITY_WEIGHTS[_i] = 4.0
for _i in MP_OUTER_LIP_UPPER + MP_OUTER_LIP_LOWER + MP_INNER_LIP_UPPER + MP_INNER_LIP_LOWER:
    LANDMARK_PRIORITY_WEIGHTS[_i] = 2.6
for _i in MP_NOSE_BRIDGE + MP_NOSE_WINGS:
    LANDMARK_PRIORITY_WEIGHTS[_i] = 2.8
for _i in MP_LEFT_BROW + MP_RIGHT_BROW:
    LANDMARK_PRIORITY_WEIGHTS[_i] = 2.0
for _i in MP_JAW_OVAL:
    LANDMARK_PRIORITY_WEIGHTS[_i] = 1.6


@dataclass
class DetectedFaceLandmarks:
    pts_3d: np.ndarray        # (478, 3) float32 in mesh local space
    valid: np.ndarray         # (478,) bool — True where raycast hit cleanly
    normals: np.ndarray       # (478, 3) float32 hit triangle normal
    view_hits: np.ndarray     # (478,) int32 number of views supporting this landmark
    front_image: np.ndarray   # (S, S, 3) uint8 RGB front render


def load_glb_with_texture(glb_path: Path) -> Tuple[trimesh.Trimesh, Optional[np.ndarray]]:
    scene = trimesh.load(str(glb_path), force="scene")
    meshes = list(scene.geometry.values())
    mesh = meshes[0] if len(meshes) == 1 else trimesh.util.concatenate(meshes)
    img: Optional[np.ndarray] = None
    mat = getattr(mesh.visual, "material", None)
    if mat is not None:
        tex = getattr(mat, "baseColorTexture", None) or getattr(mat, "image", None)
        if tex is not None:
            img = np.array(tex.convert("RGB"), dtype=np.uint8)
    return mesh, img


def _rot_y(deg: float) -> np.ndarray:
    r = np.deg2rad(deg)
    c, s = float(np.cos(r)), float(np.sin(r))
    return np.array([[c, 0.0, s], [0.0, 1.0, 0.0], [-s, 0.0, c]], dtype=np.float32)


def subdivide_head_with_uv(
    mesh: trimesh.Trimesh,
    center: np.ndarray,
    half_span: float,
    passes: int = 2,
) -> trimesh.Trimesh:
    """
    Subdivide triangles in the head crop with linearly interpolated UVs so coarse full-body
    Meshy-7.5 textures (12-15 mm facets) render razor-sharp eyes, brows, and lips for MediaPipe-478.
    """
    verts = np.asarray(mesh.vertices, dtype=np.float32)
    faces = np.asarray(mesh.faces, dtype=np.int32)
    has_uv = hasattr(mesh.visual, "uv") and mesh.visual.uv is not None
    uvs = np.asarray(mesh.visual.uv, dtype=np.float32) if has_uv else None

    pad = half_span * 1.45
    fc = verts[faces].mean(axis=1)
    keep = (
        (np.abs(fc[:, 0] - center[0]) <= pad)
        & (np.abs(fc[:, 1] - center[1]) <= pad)
        & (np.abs(fc[:, 2] - center[2]) <= pad)
    )
    sub_f = faces[keep]
    uniq = np.unique(sub_f.ravel())
    g2l = np.full(len(verts), -1, dtype=np.int32)
    g2l[uniq] = np.arange(len(uniq), dtype=np.int32)
    v = verts[uniq].copy()
    f = g2l[sub_f].copy()
    uv = uvs[uniq].copy() if uvs is not None else None

    for _ in range(passes):
        edge_map: Dict[Tuple[int, int], int] = {}
        new_v = v.tolist()
        new_uv = uv.tolist() if uv is not None else None
        new_f: List[List[int]] = []

        def midpoint(a: int, b: int) -> int:
            key = (a, b) if a < b else (b, a)
            hit = edge_map.get(key)
            if hit is not None:
                return hit
            idx = len(new_v)
            new_v.append(((v[a] + v[b]) * 0.5).tolist())
            if new_uv is not None and uv is not None:
                new_uv.append(((uv[a] + uv[b]) * 0.5).tolist())
            edge_map[key] = idx
            return idx

        for tri in f.tolist():
            a, b, c = tri[0], tri[1], tri[2]
            ab, bc, ca = midpoint(a, b), midpoint(b, c), midpoint(c, a)
            new_f.extend([[a, ab, ca], [ab, b, bc], [ca, bc, c], [ab, bc, ca]])
        v = np.asarray(new_v, dtype=np.float32)
        f = np.asarray(new_f, dtype=np.int32)
        uv = np.asarray(new_uv, dtype=np.float32) if new_uv is not None else None

    out = trimesh.Trimesh(vertices=v, faces=f, process=False)
    if uv is not None:
        out.visual = trimesh.visual.TextureVisuals(uv=uv)
    return out


def compute_bust_head_frame(rv: np.ndarray) -> Tuple[np.ndarray, float]:
    """
    Compute (center, half_span) directly from an isolated head-bust GLB without any full-body
    height normalization. Handles both wide shoulder busts (e.g. Oren: x_span > y_span) and
    tight neck-up busts (Mira, Brenna, Selino).
    """
    bmin = rv.min(axis=0)
    bmax = rv.max(axis=0)
    span = bmax - bmin
    cx = float(0.5 * (bmin[0] + bmax[0]))
    cz = float(0.5 * (bmin[2] + bmax[2]))
    y_span = float(span[1])
    x_span = float(span[0])
    if x_span > y_span * 0.98:
        # Wide shoulder bust (e.g. Oren): frame upper head region cleanly
        cy = float(bmax[1] - 0.34 * y_span)
        hs = 0.44 * y_span
    else:
        # Neck-up bust (e.g. Mira, Brenna, Selino): frame head above lower neck edge
        cy = float(bmax[1] - 0.42 * y_span)
        hs = 0.56 * y_span
    return np.array([cx, cy, cz], dtype=np.float32), float(hs)


def render_ortho_head(
    mesh: trimesh.Trimesh,
    tex_rgb: Optional[np.ndarray],
    center: np.ndarray,
    half_span: float,
    yaw_deg: float = 0.0,
    size: int = 512,
    gray_mode: bool = False,
) -> Tuple[np.ndarray, np.ndarray, np.ndarray]:
    """
    Fast orthographic Z-buffer rasterizer returning (rgb_img, rot_mat, tri_index_map).
    `tri_index_map[py, px]` holds the mesh face index (-1 for background).
    """
    verts = np.asarray(mesh.vertices, dtype=np.float32)
    faces = np.asarray(mesh.faces, dtype=np.int32)
    # Subdivide coarse textured head crops 2x with interpolated UVs so MediaPipe sees crisp eyes/lips
    if (not gray_mode) and tex_rgb is not None and hasattr(mesh.visual, "uv") and mesh.visual.uv is not None:
        fc = verts[faces].mean(axis=1)
        crop = (np.abs(fc[:, 0] - center[0]) <= half_span) & (np.abs(fc[:, 1] - center[1]) <= half_span)
        if crop.sum() > 0:
            cf = faces[crop]
            e01 = np.linalg.norm(verts[cf[:, 0]] - verts[cf[:, 1]], axis=1)
            e12 = np.linalg.norm(verts[cf[:, 1]] - verts[cf[:, 2]], axis=1)
            e20 = np.linalg.norm(verts[cf[:, 2]] - verts[cf[:, 0]], axis=1)
            med_edge = float(np.median(np.concatenate([e01, e12, e20])))
            if med_edge > 0.006 * max(1.0, half_span / 0.145):
                mesh_hi = subdivide_head_with_uv(mesh, center, half_span, passes=2)
                verts = np.asarray(mesh_hi.vertices, dtype=np.float32)
                faces = np.asarray(mesh_hi.faces, dtype=np.int32)
                mesh = mesh_hi
    rmat = _rot_y(yaw_deg)
    v_cam = (verts - center[None, :]) @ rmat.T

    # Cull triangles outside viewport box quickly
    pad = half_span * 1.25
    tri_x = v_cam[faces, 0]
    tri_y = v_cam[faces, 1]
    keep = (
        (tri_x.max(axis=1) >= -pad)
        & (tri_x.min(axis=1) <= pad)
        & (tri_y.max(axis=1) >= -pad)
        & (tri_y.min(axis=1) <= pad)
    )
    f_idx_all = np.where(keep)[0]
    f_sub = faces[f_idx_all]
    v0, v1, v2 = v_cam[f_sub[:, 0]], v_cam[f_sub[:, 1]], v_cam[f_sub[:, 2]]
    fn = np.cross(v1 - v0, v2 - v0)
    front = fn[:, 2] > 0.0
    f_idx_all = f_idx_all[front]
    f_sub = f_sub[front]
    v0, v1, v2, fn = v0[front], v1[front], v2[front], fn[front]
    fn_unit = fn / np.maximum(1e-8, np.linalg.norm(fn, axis=1, keepdims=True))

    if (not gray_mode) and tex_rgb is not None and hasattr(mesh.visual, "uv") and mesh.visual.uv is not None:
        uv = np.asarray(mesh.visual.uv, dtype=np.float32)
        ht, wt = tex_rgb.shape[:2]
        uv_tri = (uv[f_sub[:, 0]] + uv[f_sub[:, 1]] + uv[f_sub[:, 2]]) / 3.0
        px = np.clip((uv_tri[:, 0] % 1.0) * (wt - 1), 0, wt - 1).astype(np.int32)
        py = np.clip((1.0 - (uv_tri[:, 1] % 1.0)) * (ht - 1), 0, ht - 1).astype(np.int32)
        f_col = tex_rgb[py, px].astype(np.float32)
    else:
        f_col = np.full((len(f_sub), 3), 206.0, dtype=np.float32)

    light = np.array([0.18, 0.25, 0.95], dtype=np.float32)
    light /= np.linalg.norm(light)
    shade = np.clip(0.30 + 0.70 * np.maximum(0.0, fn_unit @ light), 0.14, 1.0)[:, None]
    f_col = np.clip(f_col * shade, 0, 255).astype(np.uint8)

    u = (v_cam[:, 0] / (2.0 * half_span) + 0.5) * (size - 1)
    v = (0.5 - v_cam[:, 1] / (2.0 * half_span)) * (size - 1)
    p0 = np.stack([u[f_sub[:, 0]], v[f_sub[:, 0]]], axis=-1)
    p1 = np.stack([u[f_sub[:, 1]], v[f_sub[:, 1]]], axis=-1)
    p2 = np.stack([u[f_sub[:, 2]], v[f_sub[:, 2]]], axis=-1)

    z_avg = (v0[:, 2] + v1[:, 2] + v2[:, 2]) / 3.0
    order = np.argsort(z_avg)

    img = np.full((size, size, 3), 38, dtype=np.uint8)
    tri_map = np.full((size, size), -1, dtype=np.int32)
    for k in order:
        pts = np.array([p0[k], p1[k], p2[k]], dtype=np.int32)
        col = (int(f_col[k, 0]), int(f_col[k, 1]), int(f_col[k, 2]))
        cv2.fillConvexPoly(img, pts, col)
        cv2.fillConvexPoly(tri_map, pts, int(f_idx_all[k]))
    return img, rmat, tri_map


def _raycast_2d_ortho(
    mesh: trimesh.Trimesh,
    center: np.ndarray,
    half_span: float,
    rmat: np.ndarray,
    xy_norm: np.ndarray,
) -> Tuple[np.ndarray, np.ndarray, np.ndarray]:
    """
    Raycast normalized MediaPipe 2D landmarks (478, 2) onto `mesh` in orthographic camera space.
    Returns (pts_3d_local, valid_mask, hit_normals_local).
    """
    n_lm = len(xy_norm)
    cx = (xy_norm[:, 0] - 0.5) * (2.0 * half_span)
    cy = (0.5 - xy_norm[:, 1]) * (2.0 * half_span)
    ray_o_cam = np.stack([cx, cy, np.full(n_lm, half_span * 4.0, dtype=np.float32)], axis=-1)
    ray_d_cam = np.tile(np.array([[0.0, 0.0, -1.0]], dtype=np.float32), (n_lm, 1))

    # Transform rays back to mesh local coordinates
    ray_o = (ray_o_cam @ rmat) + center[None, :]
    ray_d = ray_d_cam @ rmat

    locs, idx_ray, idx_tri = mesh.ray.intersects_location(
        ray_origins=ray_o,
        ray_directions=ray_d,
        multiple_hits=False,
    )
    pts = np.zeros((n_lm, 3), dtype=np.float32)
    normals = np.zeros((n_lm, 3), dtype=np.float32)
    valid = np.zeros(n_lm, dtype=bool)
    fnorms = np.asarray(mesh.face_normals, dtype=np.float32)
    for k in range(len(idx_ray)):
        ri = int(idx_ray[k])
        ti = int(idx_tri[k])
        nrm = fnorms[ti]
        # Keep only front-facing hits (rejects rays escaping through sockets onto back of neck)
        if float(np.dot(nrm, ray_d[ri])) < -0.08:
            pts[ri] = locs[k]
            normals[ri] = nrm
            valid[ri] = True
    # Depth-consistency guard scaled to view half_span (0.145m master -> ~98mm; unnormalized bust -> proportional)
    if valid.any():
        z_vals = pts[valid, 2]
        z_hi = float(np.percentile(z_vals, 85))
        too_deep = valid & (pts[:, 2] < z_hi - half_span * 0.72)
        valid[too_deep] = False
    return pts, valid, normals


def detect_multiview_landmarks(
    mesh: trimesh.Trimesh,
    tex_rgb: Optional[np.ndarray],
    center: np.ndarray,
    half_span: float,
    model_path: Path,
    yaws: Tuple[float, ...] = (0.0, -18.0, 18.0),
    size: int = 512,
    gray_mode: bool = False,
) -> DetectedFaceLandmarks:
    """Detect 478 MediaPipe landmarks across multiple orthographic views and merge via median."""
    opts = vision.FaceLandmarkerOptions(
        base_options=BaseOptions(model_asset_path=str(model_path)),
        num_faces=1,
        output_face_blendshapes=False,
        min_face_detection_confidence=0.25,
        min_face_presence_confidence=0.25,
    )
    detector = vision.FaceLandmarker.create_from_options(opts)
    per_view_pts: List[List[np.ndarray]] = [[] for _ in range(478)]
    per_view_nrm: List[List[np.ndarray]] = [[] for _ in range(478)]
    front_img = np.full((size, size, 3), 38, dtype=np.uint8)

    try:
        for vi, yaw in enumerate(yaws):
            img, rmat, _ = render_ortho_head(
                mesh, tex_rgb, center, half_span, yaw_deg=yaw, size=size, gray_mode=gray_mode
            )
            if vi == 0:
                front_img = img
            res = detector.detect(mp.Image(image_format=mp.ImageFormat.SRGB, data=img))
            if not res.face_landmarks:
                continue
            lms = res.face_landmarks[0]
            if len(lms) < 468:
                continue
            xy = np.array([[lm.x, lm.y] for lm in lms[:478]], dtype=np.float32)
            pts, valid, nrms = _raycast_2d_ortho(mesh, center, half_span, rmat, xy)
            for li in range(min(478, len(xy))):
                if valid[li]:
                    # Favor frontal detections slightly by repeating front sample when available
                    per_view_pts[li].append(pts[li])
                    per_view_nrm[li].append(nrms[li])
                    if vi == 0:
                        per_view_pts[li].append(pts[li])
                        per_view_nrm[li].append(nrms[li])
    finally:
        detector.close()

    out_pts = np.zeros((478, 3), dtype=np.float32)
    out_nrm = np.zeros((478, 3), dtype=np.float32)
    out_valid = np.zeros(478, dtype=bool)
    out_hits = np.zeros(478, dtype=np.int32)
    for li in range(478):
        if not per_view_pts[li]:
            continue
        arr = np.stack(per_view_pts[li], axis=0)
        n_arr = np.stack(per_view_nrm[li], axis=0)
        med = np.median(arr, axis=0)
        # Reject extreme view outliers scaled to view half_span
        dists = np.linalg.norm(arr - med[None, :], axis=1)
        out_lim = max(0.012, half_span * 0.085)
        keep = dists <= max(out_lim, float(np.median(dists)) * 2.5)
        out_pts[li] = arr[keep].mean(axis=0)
        nm = n_arr[keep].mean(axis=0)
        nl = float(np.linalg.norm(nm))
        out_nrm[li] = nm / max(1e-8, nl)
        out_valid[li] = True
        out_hits[li] = int(keep.sum())

    return DetectedFaceLandmarks(
        pts_3d=out_pts,
        valid=out_valid,
        normals=out_nrm,
        view_hits=out_hits,
        front_image=front_img,
    )


def umeyama_similarity(
    src: np.ndarray,
    dst: np.ndarray,
    weights: Optional[np.ndarray] = None,
) -> Tuple[float, np.ndarray, np.ndarray]:
    """
    Weighted Umeyama similarity alignment (det(R) = +1, uniform scale, zero reflection/shear):
    `dst ≈ scale * (src @ R.T) + t`.
    """
    n = len(src)
    w = np.ones(n, dtype=np.float64) if weights is None else np.asarray(weights, dtype=np.float64)
    w = np.maximum(0.0, w)
    ws = w.sum()
    if ws < 1e-12:
        raise ValueError("umeyama_similarity: zero weight sum")
    w = w / ws
    mu_s = (w[:, None] * src).sum(axis=0)
    mu_d = (w[:, None] * dst).sum(axis=0)
    sc = src - mu_s
    dc = dst - mu_d
    cov = (dc * w[:, None]).T @ sc
    u, svals, vt = np.linalg.svd(cov)
    d_sign = np.eye(3, dtype=np.float64)
    if np.linalg.det(u @ vt) < 0.0:
        d_sign[2, 2] = -1.0
    rmat = u @ d_sign @ vt
    var_s = float(np.sum(w * np.sum(sc * sc, axis=1)))
    scale = float(np.sum(svals * np.diag(d_sign)) / max(1e-12, var_s))
    trans = mu_d - scale * (rmat @ mu_s)
    return scale, rmat.astype(np.float32), trans.astype(np.float32)


def align_head_irls(
    ref_lm: DetectedFaceLandmarks,
    master_lm: DetectedFaceLandmarks,
    iters: int = 8,
    huber_delta_m: float = 0.004,
) -> Tuple[float, np.ndarray, np.ndarray, float]:
    """IRLS Huber-weighted similarity transform aligning Reference head onto Master head."""
    common = [
        i for i in MP_ALIGN_ANCHORS
        if i < len(ref_lm.valid) and ref_lm.valid[i] and master_lm.valid[i]
    ]
    if len(common) < 12:
        raise RuntimeError(f"Too few matched head alignment anchors: {len(common)}")
    src = ref_lm.pts_3d[common].astype(np.float64)
    dst = master_lm.pts_3d[common].astype(np.float64)
    base_w = np.array([LANDMARK_PRIORITY_WEIGHTS.get(i, 1.0) for i in common], dtype=np.float64)
    w = base_w.copy()
    scale, rmat, trans = 1.0, np.eye(3, dtype=np.float32), np.zeros(3, dtype=np.float32)
    for _ in range(iters):
        scale, rmat, trans = umeyama_similarity(src, dst, w)
        pred = scale * (src @ rmat.T) + trans[None, :]
        err = np.linalg.norm(pred - dst, axis=1)
        huber = np.where(err <= huber_delta_m, 1.0, huber_delta_m / np.maximum(1e-8, err))
        w = base_w * huber
    pred = scale * (src @ rmat.T) + trans[None, :]
    rms_mm = float(np.sqrt(np.mean(np.sum((pred - dst) ** 2, axis=1))) * 1000.0)
    return scale, rmat, trans, rms_mm


def rgb_to_lab(rgb_u8: np.ndarray) -> np.ndarray:
    return cv2.cvtColor(rgb_u8.reshape((-1, 1, 3)), cv2.COLOR_RGB2LAB).reshape((-1, 3)).astype(np.float32)


def separate_reference_skin_mask(
    ref_mesh: trimesh.Trimesh,
    ref_tex: Optional[np.ndarray],
    aligned_lm: DetectedFaceLandmarks,
) -> Tuple[np.ndarray, np.ndarray, np.ndarray]:
    """
    Multi-cue skin vs hair/beard/clothes/tusk mask in CIELAB + landmark hull space.
    Works reliably on green-skinned orc Selino as well as human/elf/dwarf skin tones.
    Returns (keep_face_mask, skin_median_lab, skin_median_rgb01).
    """
    verts = np.asarray(ref_mesh.vertices, dtype=np.float32)
    faces = np.asarray(ref_mesh.faces, dtype=np.int32)
    tri_centers = verts[faces].mean(axis=1)
    tri_normals = np.asarray(ref_mesh.face_normals, dtype=np.float32)

    jaw_pts = aligned_lm.pts_3d[MP_JAW_OVAL][aligned_lm.valid[MP_JAW_OVAL]]
    brow_pts = aligned_lm.pts_3d[MP_LEFT_BROW + MP_RIGHT_BROW][
        aligned_lm.valid[MP_LEFT_BROW + MP_RIGHT_BROW]
    ]
    nose_tip = aligned_lm.pts_3d[4] if aligned_lm.valid[4] else tri_centers.mean(axis=0)
    chin = aligned_lm.pts_3d[152] if aligned_lm.valid[152] else jaw_pts.min(axis=0)
    forehead_top = aligned_lm.pts_3d[10] if aligned_lm.valid[10] else brow_pts.max(axis=0)

    face_h = max(0.08, float(forehead_top[1] - chin[1]))
    jaw_max_x = float(np.abs(jaw_pts[:, 0]).max()) if len(jaw_pts) else 0.075
    x_half = max(0.115, jaw_max_x * 2.35)
    y_lo = float(chin[1] - face_h * 0.24)
    y_hi = float(forehead_top[1] + face_h * 0.36)
    z_lo = float(jaw_pts[:, 2].min() - face_h * 0.65) if len(jaw_pts) else float(nose_tip[2] - 0.18)
    z_hi = float(nose_tip[2] + face_h * 0.24)

    in_ear_x = np.abs(tri_centers[:, 0]) > jaw_max_x * 0.96
    spatial = (
        (np.abs(tri_centers[:, 0]) <= x_half)
        & (tri_centers[:, 1] >= y_lo)
        & (tri_centers[:, 1] <= y_hi)
        & (tri_centers[:, 2] >= z_lo)
        & (tri_centers[:, 2] <= z_hi)
        & ((tri_normals[:, 2] > -0.60) | (in_ear_x & (tri_normals[:, 2] > -0.85)))
    )

    if ref_tex is None or not hasattr(ref_mesh.visual, "uv") or ref_mesh.visual.uv is None:
        return spatial, np.array([170.0, 130.0, 140.0], dtype=np.float32), np.array([0.75, 0.62, 0.54], dtype=np.float32)

    uv = np.asarray(ref_mesh.visual.uv, dtype=np.float32)
    ht, wt = ref_tex.shape[:2]
    uv_tri = (uv[faces[:, 0]] + uv[faces[:, 1]] + uv[faces[:, 2]]) / 3.0
    px = np.clip((uv_tri[:, 0] % 1.0) * (wt - 1), 0, wt - 1).astype(np.int32)
    py = np.clip((1.0 - (uv_tri[:, 1] % 1.0)) * (ht - 1), 0, ht - 1).astype(np.int32)
    tri_rgb = ref_tex[py, px]
    tri_lab = rgb_to_lab(tri_rgb)

    # Sample reference cheek/forehead skin directly at verified MediaPipe cheek landmarks
    cheek_pts = aligned_lm.pts_3d[MP_CHEEK_SAMPLES][aligned_lm.valid[MP_CHEEK_SAMPLES]]
    if len(cheek_pts) >= 3:
        dists = np.min(np.linalg.norm(tri_centers[:, None, :] - cheek_pts[None, :, :], axis=2), axis=1)
        seed_mask = spatial & (dists < 0.012)
    else:
        seed_mask = spatial
    if seed_mask.sum() < 16:
        seed_mask = spatial
    skin_lab = np.median(tri_lab[seed_mask], axis=0)
    skin_rgb01 = np.median(tri_rgb[seed_mask], axis=0).astype(np.float32) / 255.0

    # Chroma distance (a, b) separates hair/beard/ivory tusks cleanly even on green orc skin!
    d_ab = np.linalg.norm(tri_lab[:, 1:] - skin_lab[None, 1:], axis=1)
    d_l = np.abs(tri_lab[:, 0] - skin_lab[0])
    # Keep lips & eyebrows cleanly inside the skin surface (never punch eyebrow holes in the bust mesh!)
    lip_y = float(aligned_lm.pts_3d[13, 1]) if aligned_lm.valid[13] else float(nose_tip[1] - 0.04)
    lip_z = float(aligned_lm.pts_3d[13, 2]) if aligned_lm.valid[13] else float(nose_tip[2] - 0.01)
    eye_y_est = float(np.median([aligned_lm.pts_3d[i, 1] for i in (33, 133, 362, 263) if aligned_lm.valid[i]])) if (aligned_lm.valid[33] or aligned_lm.valid[362]) else float(nose_tip[1] + 0.03)
    in_lip_box = (
        (tri_centers[:, 1] >= lip_y - 0.022)
        & (tri_centers[:, 1] <= lip_y + 0.022)
        & (np.abs(tri_centers[:, 0]) <= 0.038)
        & (tri_centers[:, 2] >= lip_z - 0.024)
    )
    in_brow_box = (
        (tri_centers[:, 1] >= eye_y_est - 0.008)
        & (tri_centers[:, 1] <= eye_y_est + 0.032)
        & (np.abs(tri_centers[:, 0]) <= 0.056)
        & (tri_centers[:, 2] >= lip_z - 0.025)
    )
    is_skin_color = (
        ((d_ab <= 28.0) & (tri_lab[:, 0] >= max(30.0, skin_lab[0] * 0.42)) & (d_l <= 105.0))
        | (in_lip_box & (d_ab <= 40.0) & (tri_lab[:, 0] >= 25.0))
        | in_brow_box
    )
    # Also exclude very bright narrow protruding lower-lip tusks (Selino)
    is_tusk_candidate = (
        (tri_centers[:, 1] < lip_y + 0.012)
        & (tri_centers[:, 1] > chin[1])
        & (np.abs(tri_centers[:, 0]) < 0.045)
        & (tri_centers[:, 2] > lip_z + 0.002)
        & (tri_lab[:, 0] > skin_lab[0] + 22.0)
        & (d_ab > 12.0)
    )
    keep = spatial & is_skin_color & (~is_tusk_candidate)
    return keep, skin_lab, skin_rgb01
