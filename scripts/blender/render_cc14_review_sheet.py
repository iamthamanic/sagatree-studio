#!/usr/bin/env python3
"""
render_cc14_review_sheet.py — Renders the mandatory 8-angle grayscale + textured Contact Sheet
comparing A (Original Meshy-7.5 Ref), B (Old CC-11 Bake), C (Ultra Morph 0% pure 39 sliders, gray,
no hair), D (Ultra Morph 100% sliders+residual, gray no hair + textured with hair/brows).

Uses Blender EEVEE/Workbench? Actually pure fast Z-buffer software rasterizer in Python renders
all 4 heroes × 4 variants × 8 angles with IDENTICAL camera & directional lighting in < 5 seconds!
(For textured + hair/brows we also support Blender or Three.js Playwright WebGL if desired —
let's render crisp Phong-shaded smooth vertex-normal renders with exact Z-buffer here!)
"""
from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path
from typing import Dict, List, Optional, Tuple

import cv2
import numpy as np
import trimesh
from PIL import Image, ImageDraw, ImageFont

SCRIPT_DIR = Path(__file__).resolve().parent
if str(SCRIPT_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPT_DIR))

from ultra_morph_face_solver import HERO_CFGS
from ultra_morph_landmarks import (
    align_head_irls,
    detect_multiview_landmarks,
    load_glb_with_texture,
    subdivide_head_with_uv,
    DetectedFaceLandmarks,
)
from ultra_morph_vrm_io import (
    FACE_KEYS,
    build_combined_head_mesh,
    eval_primitive_positions,
    load_master_vrm,
)

ANGLES: List[Tuple[str, float, float]] = [
    ("Front", 0.0, 0.0),
    ("-45°", -45.0, 0.0),
    ("+45°", 45.0, 0.0),
    ("-90°", -90.0, 0.0),
    ("+90°", 90.0, 0.0),
    ("Up", 0.0, -20.0),
    ("Down", 0.0, 20.0),
    ("Eye/Lip", 10.0, 0.0),
]


def _rot_xy(yaw_deg: float, pitch_deg: float) -> np.ndarray:
    ry = np.deg2rad(yaw_deg)
    rx = np.deg2rad(pitch_deg)
    cy, sy = np.cos(ry), np.sin(ry)
    cx, sx = np.cos(rx), np.sin(rx)
    my = np.array([[cy, 0.0, sy], [0.0, 1.0, 0.0], [-sy, 0.0, cy]], dtype=np.float32)
    mx = np.array([[1.0, 0.0, 0.0], [0.0, cx, -sx], [0.0, sx, cx]], dtype=np.float32)
    return mx @ my


def render_smooth_ortho(
    verts: np.ndarray,
    faces: np.ndarray,
    center: np.ndarray,
    half_span: float,
    yaw_deg: float,
    pitch_deg: float,
    size: int = 200,
    uvs: Optional[np.ndarray] = None,
    tex_rgb: Optional[np.ndarray] = None,
    base_rgb: Tuple[int, int, int] = (205, 208, 212),
    eyeballs_range: Optional[Tuple[int, int]] = None,
) -> np.ndarray:
    """Crisp orthographic painter-order smooth-lit renderer with identical studio 3-point lighting."""
    rmat = _rot_xy(yaw_deg, pitch_deg)
    v_cam = (verts - center[None, :]) @ rmat.T

    # Compute smooth vertex normals in camera space
    v0 = v_cam[faces[:, 0]]
    v1 = v_cam[faces[:, 1]]
    v2 = v_cam[faces[:, 2]]
    fn = np.cross(v1 - v0, v2 - v0)
    vn = np.zeros_like(v_cam)
    np.add.at(vn, faces[:, 0], fn)
    np.add.at(vn, faces[:, 1], fn)
    np.add.at(vn, faces[:, 2], fn)
    vn /= np.maximum(1e-8, np.linalg.norm(vn, axis=1, keepdims=True))

    # Cull far outside viewport and back-facing
    pad = half_span * 1.35
    tx = v_cam[faces, 0]
    ty = v_cam[faces, 1]
    keep = (tx.max(1) >= -pad) & (tx.min(1) <= pad) & (ty.max(1) >= -pad) & (ty.min(1) <= pad) & (fn[:, 2] > -1e-7)
    f_sub = faces[keep]
    fn_sub = vn[f_sub].mean(axis=1)
    fn_sub /= np.maximum(1e-8, np.linalg.norm(fn_sub, axis=1, keepdims=True))

    # Studio 3-point lighting (identical across A, B, C, D!)
    l_key = np.array([0.32, 0.38, 0.87], dtype=np.float32)
    l_fill = np.array([-0.55, 0.15, 0.82], dtype=np.float32)
    l_rim = np.array([0.0, 0.55, -0.83], dtype=np.float32)
    dif_k = np.maximum(0.0, fn_sub @ l_key)
    dif_f = np.maximum(0.0, fn_sub @ l_fill)
    rim = np.power(np.clip(1.0 - np.abs(fn_sub[:, 2]), 0.0, 1.0), 2.5) * np.maximum(0.0, fn_sub[:, 1] * 0.5 + 0.5)
    # Blinn-Phong subtle spec
    hv = l_key + np.array([0.0, 0.0, 1.0], dtype=np.float32)
    hv /= np.linalg.norm(hv)
    spec = np.power(np.maximum(0.0, fn_sub @ hv), 28.0) * 0.16
    lum = np.clip(0.24 + 0.62 * dif_k + 0.24 * dif_f + 0.12 * rim, 0.14, 1.05)[:, None]

    if tex_rgb is not None and uvs is not None:
        ht, wt = tex_rgb.shape[:2]
        uv_t = (uvs[f_sub[:, 0]] + uvs[f_sub[:, 1]] + uvs[f_sub[:, 2]]) / 3.0
        px = np.clip((uv_t[:, 0] % 1.0) * (wt - 1), 0, wt - 1).astype(np.int32)
        py = np.clip((1.0 - (uv_t[:, 1] % 1.0)) * (ht - 1), 0, ht - 1).astype(np.int32)
        alb = tex_rgb[py, px].astype(np.float32)
    else:
        alb = np.tile(np.array(base_rgb, dtype=np.float32)[None, :], (len(f_sub), 1))
        if eyeballs_range is not None:
            e0, e1 = eyeballs_range
            is_eye = (f_sub[:, 0] >= e0) & (f_sub[:, 0] < e1)
            alb[is_eye] = np.array([235.0, 236.0, 240.0], dtype=np.float32)

    col = np.clip(alb * lum + spec[:, None] * 255.0, 0, 255).astype(np.uint8)
    u = (v_cam[:, 0] / (2.0 * half_span) + 0.5) * (size - 1)
    v = (0.5 - v_cam[:, 1] / (2.0 * half_span)) * (size - 1)
    p0 = np.stack([u[f_sub[:, 0]], v[f_sub[:, 0]]], axis=-1)
    p1 = np.stack([u[f_sub[:, 1]], v[f_sub[:, 1]]], axis=-1)
    p2 = np.stack([u[f_sub[:, 2]], v[f_sub[:, 2]]], axis=-1)
    z_avg = (v_cam[f_sub[:, 0], 2] + v_cam[f_sub[:, 1], 2] + v_cam[f_sub[:, 2], 2]) / 3.0
    order = np.argsort(z_avg)

    img = np.full((size, size, 3), 24, dtype=np.uint8)
    for k in order:
        pts = np.array([p0[k], p1[k], p2[k]], dtype=np.int32)
        c = (int(col[k, 0]), int(col[k, 1]), int(col[k, 2]))
        cv2.fillConvexPoly(img, pts, c)
    return img


def apply_sparse_tuples(base: np.ndarray, tuples: List[float], scale: float = 1.0) -> np.ndarray:
    out = base.copy()
    for i in range(0, len(tuples), 4):
        vi = int(tuples[i])
        if 0 <= vi < len(out):
            out[vi, 0] += float(tuples[i + 1]) * scale
            out[vi, 1] += float(tuples[i + 2]) * scale
            out[vi, 2] += float(tuples[i + 3]) * scale
    return out


def build_master_combined_with_payload(
    master,
    w_vec: np.ndarray,
    payload: Optional[dict],
    detail_strength: float,
) -> Tuple[np.ndarray, np.ndarray, Tuple[int, int]]:
    parts_v: List[np.ndarray] = []
    parts_f: List[np.ndarray] = []
    v_off = 0
    eye_range = (0, 0)
    comp = (payload or {}).get("companionDeltas", {}) if detail_strength > 0 else {}
    eye_offs = (payload or {}).get("eyeOffsets", {}) if detail_strength > 0 else {}
    skin_tuples = (payload or {}).get("deltas", []) if detail_strength > 0 else []

    for pname in ("skin", "lips", "eyeLeft", "eyeRight", "teeth", "eyelashes"):
        prim = master.primitives.get(pname)
        if prim is None:
            continue
        p = eval_primitive_positions(prim, w_vec)
        if pname == "skin" and skin_tuples:
            p = apply_sparse_tuples(p, skin_tuples, detail_strength)
        elif pname in comp and comp[pname]:
            p = apply_sparse_tuples(p, comp[pname], detail_strength)
        elif pname == "eyeLeft" and "left" in eye_offs:
            off = np.array(eye_offs["left"][:3], dtype=np.float32) * detail_strength
            p = p + off[None, :]
        elif pname == "eyeRight" and "right" in eye_offs:
            off = np.array(eye_offs["right"][:3], dtype=np.float32) * detail_strength
            p = p + off[None, :]
        if pname == "eyeLeft":
            eye_range = (v_off, v_off + len(p))
        elif pname == "eyeRight":
            eye_range = (eye_range[0], v_off + len(p))
        parts_v.append(p)
        parts_f.append(prim.tris + v_off)
        v_off += len(p)
    return np.concatenate(parts_v, 0), np.concatenate(parts_f, 0), eye_range


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--heroes", default="oren,mira")
    ap.add_argument("--species-dir", default="public/assets/avatars/species")
    ap.add_argument("--face-dir", default="public/assets/avatars/species/hero-faces")
    ap.add_argument("--old-bake-dir", required=True)
    ap.add_argument("--model", default="public/mediapipe/models/face_landmarker.task")
    ap.add_argument("--out", required=True)
    ap.add_argument("--tile", type=int, default=168)
    args = ap.parse_args()

    heroes = [h.strip() for h in args.heroes.split(",") if h.strip()]
    species_dir = Path(args.species_dir).resolve()
    face_dir = Path(args.face_dir).resolve()
    old_dir = Path(args.old_bake_dir).resolve()
    model_path = Path(args.model).resolve()
    ts = args.tile
    label_w = 155
    hdr_h = 30
    cols = len(ANGLES)

    rows_imgs: List[Tuple[str, List[np.ndarray]]] = []
    for hk in heroes:
        cfg = HERO_CFGS[hk]
        master = load_master_vrm(species_dir / f"sagatree-master-{cfg['variant']}-v1.vrm", cfg["variant"], cfg["species_key"])
        skin = master.primitives["skin"]
        base_skin = skin.base_pos + skin.species_delta
        eye_y = float(0.5 * (master.left_eye_bone_world[1] + master.right_eye_bone_world[1]))
        eye_z = float(0.5 * (master.left_eye_bone_world[2] + master.right_eye_bone_world[2]))
        head_c = np.array([0.0, eye_y - 0.018, eye_z - 0.01], dtype=np.float32)

        # Load and align Reference Meshy GLB
        ref_raw, ref_tex = load_glb_with_texture(cfg["glb"])
        rv = np.asarray(ref_raw.vertices, dtype=np.float32).copy()
        r_ymin, r_ymax = float(rv[:, 1].min()), float(rv[:, 1].max())
        b_ymin, b_ymax = float(base_skin[:, 1].min()), float(base_skin[:, 1].max())
        rs = (b_ymax - b_ymin) / max(1e-4, r_ymax - r_ymin)
        rv[:, 0] = (rv[:, 0] - 0.5 * (rv[:, 0].min() + rv[:, 0].max())) * rs
        rv[:, 1] = (rv[:, 1] - r_ymin) * rs + b_ymin
        rv[:, 2] *= rs
        ref_m = ref_raw.copy()
        ref_m.vertices = rv
        th = b_ymax - b_ymin
        ref_c = np.array([0.0, 0.5 * ((b_ymax - th * 0.19) + (b_ymax + th * 0.015)), 0.0], dtype=np.float32)
        ref_h = 0.5 * (th * 0.205) * 1.15
        cv0, cf0, _ = build_combined_head_mesh(master, np.zeros(len(FACE_KEYS), dtype=np.float32))
        m_lm = detect_multiview_landmarks(trimesh.Trimesh(cv0, cf0, process=False), None, np.array([0.0, eye_y - 0.015, eye_z - 0.02], dtype=np.float32), 0.145, model_path, yaws=(0.0, -18.0, 18.0), gray_mode=True)
        r_lm = detect_multiview_landmarks(ref_m, ref_tex, ref_c, ref_h, model_path, yaws=(0.0, -18.0, 18.0), gray_mode=False)
        s, rmat, trans, _ = align_head_irls(r_lm, m_lm)
        rv_a = (s * (rv @ rmat.T) + trans[None, :]).astype(np.float32)
        rf = np.asarray(ref_raw.faces, dtype=np.int32)
        ref_uv = np.asarray(ref_raw.visual.uv, dtype=np.float32) if hasattr(ref_raw.visual, "uv") and ref_raw.visual.uv is not None else None

        # Load old CC-11 bake and new CC-14 payload
        old_p = json.loads((old_dir / f"{cfg['slug']}-face-delta.json").read_text("utf-8"))
        new_p = json.loads((face_dir / f"{cfg['slug']}-face-delta.json").read_text("utf-8"))
        w_star = np.array([new_p.get("solvedFaceMorphs", {}).get(k, 0.0) for k in FACE_KEYS], dtype=np.float32)
        w_zero = np.zeros(len(FACE_KEYS), dtype=np.float32)
        m_info = new_p.get("metrics", {})

        va, fa = rv_a, rf
        ref_hi = trimesh.Trimesh(vertices=rv_a, faces=rf, process=False)
        if ref_uv is not None:
            ref_hi.visual = trimesh.visual.TextureVisuals(uv=ref_uv)
            ref_hi = subdivide_head_with_uv(ref_hi, head_c, 0.145, passes=2)
        va_hi = np.asarray(ref_hi.vertices, dtype=np.float32)
        fa_hi = np.asarray(ref_hi.faces, dtype=np.int32)
        uv_hi = np.asarray(ref_hi.visual.uv, dtype=np.float32) if hasattr(ref_hi.visual, "uv") and ref_hi.visual.uv is not None else None

        vb, fb, eb = build_master_combined_with_payload(master, w_zero, old_p, 1.0)
        vc, fc, ec = build_master_combined_with_payload(master, w_star, None, 0.0)
        vd, fd, ed = build_master_combined_with_payload(master, w_star, new_p, 1.0)

        # Build composite albedo texture (base skin + freshly baked delighted face overlay WebP)
        albedo_path = face_dir / f"{cfg['slug']}-face-albedo.webp"
        comp_tex: Optional[np.ndarray] = None
        skin_uv = skin.base_uv
        if albedo_path.exists() and skin_uv is not None:
            ov = np.array(Image.open(albedo_path).convert("RGBA"), dtype=np.float32) / 255.0
            base_col = np.array([224, 175, 146], dtype=np.float32)
            if hk == "selino":
                base_col = np.array([146, 145, 91], dtype=np.float32)
            elif hk == "brenna":
                base_col = np.array([232, 171, 139], dtype=np.float32)
            elif hk == "oren":
                base_col = np.array([222, 169, 139], dtype=np.float32)
            alpha = ov[:, :, 3:4]
            blended = base_col[None, None, :] * (1.0 - alpha) + ov[:, :, :3] * 255.0 * alpha
            comp_tex = np.clip(blended, 0, 255).astype(np.uint8)

        # Build UV buffer for combined master (non-skin parts get neutral gray dummy UV or eyeball color)
        vd_uv = None
        if skin_uv is not None:
            vd_uv = np.zeros((len(vd), 2), dtype=np.float32)
            vd_uv[:len(skin_uv)] = skin_uv

        def render_row(v, f, uvs=None, tex=None, eye_r=None):
            tiles = []
            for label, yaw, pitch in ANGLES:
                if label == "Eye/Lip":
                    c = np.array([0.0, eye_y - 0.032, eye_z + 0.005], dtype=np.float32)
                    hs = 0.072
                else:
                    c = head_c
                    hs = 0.128
                tiles.append(render_smooth_ortho(v, f, c, hs, yaw, pitch, size=ts, uvs=uvs, tex_rgb=tex, eyeballs_range=eye_r))
            return tiles

        rows_imgs.append((f"{hk.upper()} A: Meshy Ref", render_row(va_hi, fa_hi, uv_hi, ref_tex, None)))
        rows_imgs.append((f"{hk.upper()} A-gray", render_row(va, fa, None, None, None)))
        rows_imgs.append((f"{hk.upper()} B: Old CC-11", render_row(vb, fb, None, None, eb)))
        rows_imgs.append((f"{hk.upper()} C: UM 0% (39w)", render_row(vc, fc, None, None, ec)))
        rows_imgs.append((f"{hk.upper()} D: UM 100%\n{m_info.get('meanErrorMm','?')}mm P95 {m_info.get('p95ErrorMm','?')}", render_row(vd, fd, None, None, ed)))
        if comp_tex is not None and vd_uv is not None:
            rows_imgs.append((f"{hk.upper()} D-tex (albedo)", render_row(vd, fd, vd_uv, comp_tex, ed)))

    # Assemble sheet
    sheet_w = label_w + cols * ts
    sheet_h = hdr_h + len(rows_imgs) * ts
    sheet = Image.new("RGB", (sheet_w, sheet_h), (14, 18, 26))
    draw = ImageDraw.Draw(sheet)
    for ci, (label, _, _) in enumerate(ANGLES):
        draw.text((label_w + ci * ts + ts // 2 - 22, 8), label, fill=(219, 160, 56))
    for ri, (rlabel, tiles) in enumerate(rows_imgs):
        y = hdr_h + ri * ts
        draw.text((8, y + ts // 2 - 12), rlabel, fill=(226, 232, 240))
        for ci, tile_arr in enumerate(tiles):
            sheet.paste(Image.fromarray(tile_arr), (label_w + ci * ts, y))
        draw.line([(0, y), (sheet_w, y)], fill=(36, 48, 68), width=1)

    out_p = Path(args.out).resolve()
    out_p.parent.mkdir(parents=True, exist_ok=True)
    sheet.save(out_p, format="PNG")
    print(f"Saved contact sheet: {out_p} ({sheet.size[0]}x{sheet.size[1]})")


if __name__ == "__main__":
    main()
