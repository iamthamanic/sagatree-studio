#!/usr/bin/env python3
"""
postprocess_cc14_aaa_maps.py — Postprocesses joined Blender Cycles 2K Skin+Lips passes into
production glTF/Three.js `flipY=false` WebP textures for ALL 4 heroes (Oren, Mira, Brenna, Selino):
  - {slug}-face-albedo.webp (2048x2048 RGBA, natural eyebrows, crisp blotch-free lips, clean neck!)
  - {slug}-face-normal.webp (2048x2048 RGB tangent-space OpenGL +Y, zero collar/crevice artifacts)
  - {slug}-face-roughness.webp (2048x2048 RGB ORM: R=crevice AO, G=zone roughness 0.38-0.68, B=0)
"""
from __future__ import annotations

import argparse
import json
import sys
from collections import deque
from pathlib import Path
from typing import Dict

import cv2
import numpy as np
from PIL import Image

SCRIPT_DIR = Path(__file__).resolve().parent
if str(SCRIPT_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPT_DIR))

from ultra_morph_vrm_io import FACE_KEYS, eval_primitive_positions, load_master_vrm

SPECIES_DIR = Path("public/assets/avatars/species").resolve()
OUT_DIR = (SPECIES_DIR / "hero-faces").resolve()

HERO_META = {
    "oren": {"slug": "oren-vandark", "variant": "masculine", "species": None, "skin_hex": "#DEA98B"},
    "mira": {"slug": "mira-kelisan", "variant": "feminine", "species": "sd_species_elf", "skin_hex": "#E0AF92"},
    "brenna": {"slug": "brenna-steelsong", "variant": "feminine", "species": "sd_species_dwarf", "skin_hex": "#E8AB8B"},
    "selino": {"slug": "selino-drae", "variant": "masculine", "species": "sd_species_orc", "skin_hex": "#92915B"},
}


def _hex_to_rgb01(hex_str: str) -> np.ndarray:
    h = hex_str.lstrip("#")
    return np.array([int(h[0:2], 16), int(h[2:4], 16), int(h[4:6], 16)], dtype=np.float32) / 255.0


def _apply_sparse_deltas(base_pos: np.ndarray, tuples: list) -> np.ndarray:
    out = base_pos.copy()
    for i in range(0, len(tuples), 4):
        vi = int(tuples[i])
        if 0 <= vi < len(out):
            out[vi, 0] += float(tuples[i + 1])
            out[vi, 1] += float(tuples[i + 2])
            out[vi, 2] += float(tuples[i + 3])
    return out


def _largest_head_component_mask(tris: np.ndarray, v_pos: np.ndarray, chin_y: float) -> np.ndarray:
    head_verts = np.where(v_pos[:, 1] >= chin_y - 0.06)[0]
    head_set = set(int(v) for v in head_verts.tolist())
    adj: Dict[int, list] = {}
    for a, b, c in tris:
        ai, bi, ci = int(a), int(b), int(c)
        if ai in head_set and bi in head_set and ci in head_set:
            adj.setdefault(ai, []).extend((bi, ci))
            adj.setdefault(bi, []).extend((ai, ci))
            adj.setdefault(ci, []).extend((ai, bi))
    visited = set()
    best_comp: list = []
    for start in adj:
        if start in visited:
            continue
        q = deque([start])
        visited.add(start)
        comp = []
        while q:
            u = q.popleft()
            comp.append(u)
            for nb in adj.get(u, ()):
                if nb not in visited:
                    visited.add(nb)
                    q.append(nb)
        if len(comp) > len(best_comp):
            best_comp = comp
    keep = np.zeros(len(v_pos), dtype=bool)
    if best_comp:
        keep[np.array(best_comp, dtype=np.int32)] = True
    return keep


def _rgb01_to_lab(rgb01: np.ndarray) -> np.ndarray:
    rgb_u8 = np.clip(rgb01 * 255.0 + 0.5, 0, 255).astype(np.uint8)
    lab = cv2.cvtColor(rgb_u8, cv2.COLOR_RGB2LAB).astype(np.float32)
    lab[:, :, 0] *= (100.0 / 255.0)
    lab[:, :, 1] -= 128.0
    lab[:, :, 2] -= 128.0
    return lab


def _clean_normal(raw_nrm: np.ndarray, valid_mask: np.ndarray) -> np.ndarray:
    """Backface/grazing-only guard: keep 100% of front-facing normals (nz >= 0.20) untouched."""
    nrm_f = raw_nrm[:, :, :3].astype(np.float32)
    hit = (raw_nrm[:, :, 3] > 24)
    miss = valid_mask & (~hit)
    if miss.any():
        nrm_f[miss] = np.array([128.0, 128.0, 255.0], dtype=np.float32)
    nv = (nrm_f / 127.5) - 1.0
    nv /= np.maximum(1e-6, np.linalg.norm(nv, axis=2, keepdims=True))
    keep = np.clip((nv[:, :, 2] + 0.05) / 0.25, 0.0, 1.0)
    nv[:, :, 0] *= keep
    nv[:, :, 1] *= keep
    nv[:, :, 2] = np.maximum(nv[:, :, 2], 0.20)
    nv /= np.maximum(1e-6, np.linalg.norm(nv, axis=2, keepdims=True))
    return (nv * 0.5 + 0.5) * 255.0


def build_uv_masks(
    master,
    w_star: np.ndarray,
    payload: dict,
    align_meta: dict,
    tex_size: int = 2048,
    meta_is_elf: bool = False,
    hero_key: str = "",
) -> tuple[np.ndarray, np.ndarray, np.ndarray, np.ndarray, np.ndarray, np.ndarray, np.ndarray, np.ndarray]:
    """Return (skin, lips, hair_zone, lower_neck, ear, eyelid_blink, upper_lid_sample, mouth_corner) masks."""
    skin = master.primitives["skin"]
    lips = master.primitives["lips"]
    v_neut = eval_primitive_positions(skin, w_star)
    v_blink = eval_primitive_positions(skin, w_star, {"eyeBlinkLeft": 1.0, "eyeBlinkRight": 1.0})
    v_skin = _apply_sparse_deltas(v_neut, payload.get("deltas", []))
    uv_skin = skin.base_uv
    eye_y = float(align_meta["eyeY"])
    eye_z = float(align_meta["eyeZ"])
    chin_y = float(align_meta["chinY"])
    fhead_y = float(align_meta["foreheadY"])

    outer_comp = _largest_head_component_mask(skin.tris, v_skin, chin_y)
    x, y, z = v_skin[:, 0], v_skin[:, 1], v_skin[:, 2]

    # Slanted jawline neck-fade: rises toward the side of neck behind the jaw to eliminate dark collar band!
    y_jaw_cut = (chin_y + 0.002) + np.maximum(0.0, (eye_z - 0.012) - z) * 0.42
    w_lo = np.clip((y - y_jaw_cut) / 0.036, 0.0, 1.0)
    w_hi = np.clip(((fhead_y + 0.022) - y) / 0.022, 0.0, 1.0)
    w_z = np.clip((z - (eye_z - 0.115)) / 0.038, 0.0, 1.0)
    # Keep wide-flared elf/orc ears at 1.0 without dragging temple hair behind round ears!
    ear_x_min = 0.060 if meta_is_elf else 0.072
    is_ear = (np.abs(x) > ear_x_min) & (y >= eye_y - 0.042) & (y <= eye_y + 0.064)
    vw = (w_lo * w_hi * w_z).astype(np.float32)
    vw = vw * vw * (3.0 - 2.0 * vw)
    vw = np.where(is_ear & outer_comp, 1.0, vw)
    vw = np.where(outer_comp, vw, 0.0)

    # Lower neck zone where normal/AO MUST flatten to neutral so zero bust-edge seam ever renders
    neck_flat_v = np.where((y < y_jaw_cut + 0.012) & outer_comp, 1.0, 0.0).astype(np.float32)
    ear_v = np.where(is_ear & outer_comp, 1.0, 0.0).astype(np.float32)

    # Hair suppression zone (never touches eyebrows, lashes, or lips; also suppresses dark sub-jaw collar)
    el_c = np.array(align_meta["eyeLeftCenter"], dtype=np.float32)
    er_c = np.array(align_meta["eyeRightCenter"], dtype=np.float32)
    eye_sep = 0.5 * abs(float(el_c[0] - er_c[0]))
    in_brow_protect = (
        (y >= eye_y + 0.008)
        & (y <= eye_y + 0.038)
        & (np.abs(np.abs(x) - eye_sep) <= 0.026)
        & (z >= eye_z - 0.015)
    )
    in_hair_zone = (
        (y > eye_y + 0.026)
        | (np.abs(x) > 0.056)
        | (z < eye_z - 0.036)
        | (y < y_jaw_cut + 0.028)
    ) & outer_comp
    hw = np.where(in_hair_zone & (~in_brow_protect), 1.0, 0.0).astype(np.float32)
    # Selino: keep soft shaved-side stubble fade on skin texture (replaces old floating 3D temple slab)
    if hero_key == "selino":
        in_selino_fade = (y >= eye_y + 0.008) & (y <= fhead_y + 0.024) & (np.abs(x) > 0.055) & outer_comp
        hw = np.where(in_selino_fade, 0.25, hw).astype(np.float32)

    # Strictly limit blink cleanup to movable eyelid pocket BELOW the brow crease & upper lash root
    eye_offs = payload.get("eyeOffsets", {})
    eye_l_y = float(eval_primitive_positions(master.primitives["eyeLeft"], w_star)[:, 1].mean()) + float(
        eye_offs.get("left", [0.0, 0.0, 0.0])[1]
    )
    eye_r_y = float(eval_primitive_positions(master.primitives["eyeRight"], w_star)[:, 1].mean()) + float(
        eye_offs.get("right", [0.0, 0.0, 0.0])[1]
    )
    actual_eye_y = 0.5 * (eye_l_y + eye_r_y)
    blink_move = np.linalg.norm(v_blink - v_neut, axis=1) > 0.0028
    in_eye_slit_rim = (
        (np.abs(np.abs(x) - eye_sep) <= 0.020)
        & (y >= actual_eye_y - 0.005)
        & (y <= actual_eye_y + 0.0025)
        & (z >= eye_z - 0.012)
    )
    lid_top_cap = 0.0075 if (meta_is_elf or hero_key == "brenna") else 0.0055
    in_lid_band = (
        (np.abs(np.abs(x) - eye_sep) <= 0.023)
        & (y >= actual_eye_y - 0.009)
        & (y <= actual_eye_y + lid_top_cap)
        & (z >= eye_z - 0.012)
    )
    blink_v = np.where((blink_move | in_eye_slit_rim) & in_lid_band & outer_comp, 1.0, 0.0).astype(np.float32)
    upper_lid_sample_v = np.where(
        (np.abs(np.abs(x) - eye_sep) <= 0.018)
        & (y >= eye_y + 0.011)
        & (y <= eye_y + 0.020)
        & (z >= eye_z - 0.012)
        & (~blink_move)
        & outer_comp,
        1.0,
        0.0,
    ).astype(np.float32)
    mouth_corner_v = np.where(
        (np.abs(x) >= 0.016)
        & (np.abs(x) <= 0.044)
        & (y >= chin_y + 0.018)
        & (y <= eye_y - 0.045)
        & (z >= eye_z - 0.045)
        & outer_comp,
        1.0,
        0.0,
    ).astype(np.float32)

    # Independent pre-processing UV protection masks: brows, lid crease, lash root & lid rims
    brow_protect_v = np.where(
        (y >= eye_y + 0.009)
        & (y <= eye_y + 0.038)
        & (np.abs(np.abs(x) - eye_sep) <= 0.026)
        & (z >= eye_z - 0.015)
        & outer_comp,
        1.0,
        0.0,
    ).astype(np.float32)
    lid_crease_protect_v = np.where(
        (np.abs(np.abs(x) - eye_sep) <= 0.022)
        & (y >= actual_eye_y + 0.0045)
        & (y <= actual_eye_y + 0.0125)
        & (z >= eye_z - 0.012)
        & (~blink_move)
        & outer_comp,
        1.0,
        0.0,
    ).astype(np.float32)
    lash_root_protect_v = np.where(
        (np.abs(np.abs(x) - eye_sep) <= 0.021)
        & (y >= actual_eye_y + 0.0038)
        & (y <= actual_eye_y + 0.0068)
        & (z >= eye_z - 0.012)
        & (~blink_move)
        & outer_comp,
        1.0,
        0.0,
    ).astype(np.float32)
    lid_rim_protect_v = np.where(
        (np.abs(np.abs(x) - eye_sep) <= 0.021)
        & (y >= actual_eye_y - 0.0075)
        & (y <= actual_eye_y - 0.0038)
        & (z >= eye_z - 0.012)
        & (~blink_move)
        & outer_comp,
        1.0,
        0.0,
    ).astype(np.float32)
    protect_v = np.maximum.reduce([brow_protect_v, lid_crease_protect_v, lash_root_protect_v, lid_rim_protect_v])

    skin_mask = np.zeros((tex_size, tex_size), dtype=np.float32)
    hair_zone_mask = np.zeros((tex_size, tex_size), dtype=np.float32)
    lower_neck_mask = np.zeros((tex_size, tex_size), dtype=np.float32)
    ear_mask = np.zeros((tex_size, tex_size), dtype=np.float32)
    eyelid_blink_mask = np.zeros((tex_size, tex_size), dtype=np.float32)
    upper_lid_sample_mask = np.zeros((tex_size, tex_size), dtype=np.float32)
    mouth_corner_mask = np.zeros((tex_size, tex_size), dtype=np.float32)
    protect_mask = np.zeros((tex_size, tex_size), dtype=np.float32)
    for tri in skin.tris:
        ws = vw[tri]
        if ws.max() < 0.02:
            continue
        pts = np.stack([uv_skin[tri, 0] * (tex_size - 1), uv_skin[tri, 1] * (tex_size - 1)], axis=-1).astype(np.int32)
        cv2.fillConvexPoly(skin_mask, pts, float(ws.mean()))
        hv = float(hw[tri].mean())
        if hv > 0.01:
            cv2.fillConvexPoly(hair_zone_mask, pts, hv)
        nv = float(neck_flat_v[tri].mean())
        if nv > 0.01:
            cv2.fillConvexPoly(lower_neck_mask, pts, nv)
        ev = float(ear_v[tri].mean())
        if ev > 0.01:
            cv2.fillConvexPoly(ear_mask, pts, ev)
        if float(blink_v[tri].sum()) >= 2.0:
            cv2.fillConvexPoly(eyelid_blink_mask, pts, float(blink_v[tri].mean()))
        uv_lid = float(upper_lid_sample_v[tri].mean())
        if uv_lid > 0.1:
            cv2.fillConvexPoly(upper_lid_sample_mask, pts, uv_lid)
        mcv = float(mouth_corner_v[tri].mean())
        if mcv > 0.01:
            cv2.fillConvexPoly(mouth_corner_mask, pts, mcv)
        pv = float(protect_v[tri].mean())
        if pv > 0.1:
            cv2.fillConvexPoly(protect_mask, pts, pv)

    lips_mask = np.zeros((tex_size, tex_size), dtype=np.float32)
    uv_lips = lips.base_uv
    for tri in lips.tris:
        pts = np.stack([uv_lips[tri, 0] * (tex_size - 1), uv_lips[tri, 1] * (tex_size - 1)], axis=-1).astype(np.int32)
        cv2.fillConvexPoly(lips_mask, pts, 1.0)

    skin_mask = cv2.GaussianBlur(skin_mask, (0, 0), sigmaX=10.0, sigmaY=10.0)
    hair_zone_mask = cv2.GaussianBlur(hair_zone_mask, (0, 0), sigmaX=6.5, sigmaY=6.5)
    lower_neck_mask = cv2.GaussianBlur(lower_neck_mask, (0, 0), sigmaX=15.0, sigmaY=15.0)
    ear_mask = cv2.GaussianBlur(ear_mask, (0, 0), sigmaX=4.0, sigmaY=4.0)
    eyelid_blink_mask = cv2.GaussianBlur(eyelid_blink_mask, (0, 0), sigmaX=1.8, sigmaY=1.8)
    mouth_corner_mask = cv2.GaussianBlur(mouth_corner_mask, (0, 0), sigmaX=6.0, sigmaY=6.0)
    lips_mask = cv2.GaussianBlur(lips_mask, (0, 0), sigmaX=2.2, sigmaY=2.2)
    protect_mask = cv2.GaussianBlur(protect_mask, (0, 0), sigmaX=1.2, sigmaY=1.2)
    return (
        np.clip(skin_mask, 0.0, 1.0),
        np.clip(lips_mask, 0.0, 1.0),
        np.clip(hair_zone_mask, 0.0, 1.0),
        np.clip(lower_neck_mask, 0.0, 1.0),
        np.clip(ear_mask, 0.0, 1.0),
        np.clip(eyelid_blink_mask, 0.0, 1.0),
        np.clip(upper_lid_sample_mask, 0.0, 1.0),
        np.clip(mouth_corner_mask, 0.0, 1.0),
        np.clip(protect_mask, 0.0, 1.0),
    )


def process_hero(hero_key: str, work_dir: Path, res: int = 2048) -> Dict:
    meta = HERO_META[hero_key]
    slug = meta["slug"]
    payload_path = work_dir / f"{slug}-face-delta.json"
    payload = json.loads(payload_path.read_text("utf-8"))
    align_meta = json.loads((work_dir / f"{hero_key}-align.json").read_text("utf-8"))
    w_star = np.array([payload.get("solvedFaceMorphs", {}).get(k, 0.0) for k in FACE_KEYS], dtype=np.float32)
    master = load_master_vrm(SPECIES_DIR / f"sagatree-master-{meta['variant']}-v1.vrm", meta["variant"], meta["species"])

    def load_raw(kind: str, suffix: str) -> np.ndarray:
        arr = np.array(Image.open(work_dir / f"{slug}-raw-{kind}-{suffix}.png").convert("RGBA")).copy()
        if arr.shape[0] != res:
            arr = cv2.resize(arr, (res, res), interpolation=cv2.INTER_AREA)
        return arr

    skin_alb = load_raw("skin", "albedo")
    skin_nrm = load_raw("skin", "normal")
    skin_rgh = load_raw("skin", "rough")
    skin_ao = load_raw("skin", "ao")

    (
        skin_mask,
        lips_mask,
        hair_zone_mask,
        lower_neck_mask,
        ear_mask,
        eyelid_blink_mask,
        upper_lid_sample_mask,
        mouth_corner_mask,
        protect_mask,
    ) = build_uv_masks(
        master, w_star, payload, align_meta, tex_size=res, meta_is_elf=(hero_key == "mira"), hero_key=hero_key
    )
    skin_rgb = np.array(align_meta["skinRgb01"], dtype=np.float32)
    target_skin_rgb = _hex_to_rgb01(meta["skin_hex"])
    combined_mask = np.maximum(skin_mask, lips_mask)

    # --- Process joined SKIN+LIPS bake cleanly ---
    s_hit = (skin_alb[:, :, 3] > 24).astype(np.uint8)
    s_inp = ((combined_mask > 0.05) & (s_hit == 0)).astype(np.uint8)
    s_rgb = skin_alb[:, :, :3].copy()
    if s_inp.any():
        s_rgb = cv2.inpaint(s_rgb, s_inp, inpaintRadius=5, flags=cv2.INPAINT_TELEA)
    s_f = s_rgb.astype(np.float32) / 255.0
    s_lum = 0.299 * s_f[:, :, 0] + 0.587 * s_f[:, :, 1] + 0.114 * s_f[:, :, 2]
    over = np.clip((s_lum - 0.92) / 0.12, 0.0, 1.0)
    s_f *= (1.0 - 0.10 * over[:, :, None])

    s_lab = _rgb01_to_lab(s_f)
    ref_lab = _rgb01_to_lab(skin_rgb[None, None, :])[0, 0, :]
    delta_e = np.linalg.norm(s_lab - ref_lab[None, None, :], axis=2)
    l_diff = ref_lab[0] - s_lab[:, :, 0]
    hair_prob = np.clip((delta_e - 17.0) / 14.0, 0.0, 1.0) * np.clip((l_diff - 9.0) / 14.0, 0.0, 1.0)
    hair_sup = cv2.GaussianBlur(np.clip(hair_prob * hair_zone_mask, 0.0, 1.0), (0, 0), sigmaX=5.0, sigmaY=5.0)
    hair_keep = 1.0 - np.clip(hair_sup * 1.15, 0.0, 1.0)

    # Clean dark hair/shadow mud baked onto the back rim of ears (keep natural ear cartilage!)
    ear_mud = (ear_mask > 0.15) & ((s_lab[:, :, 0] < ref_lab[0] - 8.5) | (delta_e > 16.0))
    if ear_mud.any():
        ear_mud_f = cv2.GaussianBlur(ear_mud.astype(np.float32) * ear_mask, (0, 0), sigmaX=4.0, sigmaY=4.0)
        ear_blend = np.clip(ear_mud_f * 1.15, 0.0, 1.0)[:, :, None]
        s_f = s_f * (1.0 - ear_blend) + target_skin_rgb[None, None, :] * ear_blend

    # Anti-dead-black lift on occluded nostril/ear creases ONLY
    too_dark = (s_lum < 0.06) & (skin_mask > 0.2) & (hair_keep > 0.3)
    if too_dark.any():
        s_f[too_dark] = skin_rgb * 0.38

    # Outer-perimeter skin-tone harmonization -> eliminates sharp vertical pre-ear tone step!
    clean_cheek = (
        (skin_mask > 0.80)
        & (hair_zone_mask < 0.05)
        & (lower_neck_mask < 0.05)
        & (lips_mask < 0.05)
        & (ear_mask < 0.05)
        & (s_hit > 0)
    )
    cheek_skin_rgb = target_skin_rgb.copy()
    if clean_cheek.any():
        baked_skin_rgb = np.median(s_f[clean_cheek], axis=0)
        cheek_skin_rgb = baked_skin_rgb.copy()
        gain = np.clip(target_skin_rgb / np.maximum(0.15, baked_skin_rgb), 0.78, 1.25)
        harm_w = (np.clip(1.0 - (skin_mask - 0.15) / 0.70, 0.0, 1.0) * 0.85 + 0.15)[:, :, None]
        s_f = np.clip(s_f * ((1.0 - harm_w) + gain[None, None, :] * harm_w), 0.0, 1.0)

    # Pixel-accurate eye-slit inpainting ONLY, strictly excluded from independent protection masks!
    s_raw_rgb_diag = s_f.copy()
    s_raw_lum = 0.299 * s_f[:, :, 0] + 0.587 * s_f[:, :, 1] + 0.114 * s_f[:, :, 2]
    eb_zone = (eyelid_blink_mask > 0.25) & (protect_mask < 0.35) & (s_hit > 0)
    d_ab_eb = np.linalg.norm(s_lab[:, :, 1:] - ref_lab[1:], axis=2)
    l_r_eb = s_lab[:, :, 0] - ref_lab[0]
    chroma_eb = np.sqrt(s_lab[:, :, 1] ** 2 + s_lab[:, :, 2] ** 2)
    is_sclera_px = eb_zone & (l_r_eb > 4.0) & (chroma_eb < 18.0)
    is_iris_blob_px = eb_zone & (l_r_eb < -14.0) & ((d_ab_eb > 5.0) | (l_r_eb < -24.0))
    eyeball_px = (is_sclera_px | is_iris_blob_px).astype(np.uint8)
    eyeball_dil = cv2.dilate(eyeball_px, np.ones((3, 3), np.uint8), iterations=1)
    eb_inpaint_mask = ((eyeball_dil > 0) & (eyelid_blink_mask > 0.10) & (protect_mask < 0.45) & (s_hit > 0)).astype(np.uint8)
    if eb_inpaint_mask.any():
        lid_valid = (upper_lid_sample_mask > 0.3) & (s_hit > 0)
        lid_skin_rgb = np.median(s_f[lid_valid], axis=0) if int(lid_valid.sum()) >= 20 else cheek_skin_rgb
        s_u8 = np.clip(s_f * 255.0 + 0.5, 0, 255).astype(np.uint8)
        s_inp_u8 = cv2.inpaint(s_u8, eb_inpaint_mask, inpaintRadius=7, flags=cv2.INPAINT_TELEA)
        inp_blend = 0.50 * (s_inp_u8.astype(np.float32) / 255.0) + 0.50 * lid_skin_rgb[None, None, :]
        eb_inpaint_w = cv2.GaussianBlur(eb_inpaint_mask.astype(np.float32), (0, 0), sigmaX=1.4, sigmaY=1.4)
        eb_inpaint_w = np.clip(eb_inpaint_w * (1.0 - protect_mask), 0.0, 1.0)
        s_f = s_f * (1.0 - eb_inpaint_w[:, :, None]) + inp_blend * eb_inpaint_w[:, :, None]
    else:
        eb_inpaint_w = np.zeros_like(eyelid_blink_mask)
    # Record crease/brow ring contrast retention (strictly outside inpainted eyeball pixels; UNGEPRÜFT if <50 px)
    crease_ring = (
        (cv2.dilate((eyelid_blink_mask > 0.10).astype(np.uint8), np.ones((29, 29), np.uint8)) > 0)
        & (eb_inpaint_mask == 0)
        & (s_hit > 0)
    )
    if int(crease_ring.sum()) >= 50:
        raw_p = np.percentile(s_raw_lum[crease_ring], [10, 90])
        s_cur_lum = 0.299 * s_f[:, :, 0] + 0.587 * s_f[:, :, 1] + 0.114 * s_f[:, :, 2]
        fin_p = np.percentile(s_cur_lum[crease_ring], [10, 90])
        raw_contrast = max(1e-4, float(raw_p[1] - raw_p[0]))
        fin_contrast = float(fin_p[1] - fin_p[0])
        crease_retention_pct: float | None = round((fin_contrast / raw_contrast) * 100.0, 2)
        crease_retention_status = "OK"
    else:
        crease_retention_pct = None
        crease_retention_status = "UNGEPRÜFT"
    if crease_retention_pct is not None and crease_retention_pct < 80.0:
        raise RuntimeError(f"{slug}: eyelid crease/brow contrast retention dropped to {crease_retention_pct}% (< 80%)")
    eb_w = eb_inpaint_w[:, :, None]
    lid_base_rgb = cheek_skin_rgb.copy()

    s_alpha = np.clip(skin_mask * s_hit.astype(np.float32) * hair_keep, 0.0, 1.0)
    # Full smooth lower-neck fade so ZERO dark bust-cut / jawline band can show in 45° 3/4!
    s_alpha *= (1.0 - 0.96 * lower_neck_mask)
    s_nrm_c = _clean_normal(skin_nrm, combined_mask > 0.04)
    s_ao_f = np.where(skin_ao[:, :, 3] > 24, np.clip((skin_ao[:, :, 0].astype(np.float32) / 255.0) * 0.72 + 0.28, 0.38, 1.0), 1.0)
    s_ao_f = s_ao_f * (1.0 - lower_neck_mask) + 1.0 * lower_neck_mask
    s_ao_f = s_ao_f * (1.0 - ear_mask) + np.maximum(s_ao_f, 0.78) * ear_mask
    s_ao_f = s_ao_f * (1.0 - eb_inpaint_w) + np.maximum(s_ao_f, 0.84) * eb_inpaint_w
    s_ao_f = s_ao_f * (1.0 - 0.55 * lips_mask) + np.maximum(s_ao_f, 0.72) * (0.55 * lips_mask)
    s_rgh_f = np.clip(0.38 + 0.30 * np.clip(((skin_rgh[:, :, 1].astype(np.float32) / 255.0) - 0.25) / 0.55, 0.0, 1.0), 0.38, 0.68)
    s_rgh_f = s_rgh_f * (1.0 - eb_inpaint_w) + 0.48 * eb_inpaint_w
    s_rgh_f = s_rgh_f * (1.0 - 0.50 * lips_mask) + np.clip(s_rgh_f, 0.48, 0.58) * (0.50 * lips_mask)

    # --- Composite from continuous joined Skin+Lips bake (ZERO dark mouth ring!) ---
    if hero_key == "selino":
        # Remove painted 2D ivory tusks from Selino's lower lip (real 3D Orc_Tusks replace them!)
        s_lab_post = _rgb01_to_lab(s_f)
        lip_near = cv2.dilate((lips_mask > 0.05).astype(np.uint8), np.ones((27, 27), np.uint8)) > 0
        s_tusk = (s_lab_post[:, :, 0] > ref_lab[0] + 12.0) & (s_lab_post[:, :, 1] > ref_lab[1] - 1.5) & lip_near
        if s_tusk.any():
            su8 = np.clip(s_f * 255.0 + 0.5, 0, 255).astype(np.uint8)
            su8 = cv2.inpaint(su8, s_tusk.astype(np.uint8), inpaintRadius=10, flags=cv2.INPAINT_TELEA)
            s_f = su8.astype(np.float32) / 255.0
    # Pull baked specular highlight spikes on lips down toward median lip luminance (fixes Oren lip spot)
    lip_valid = (lips_mask > 0.35) & (s_hit > 0)
    if lip_valid.any():
        cur_lum = 0.299 * s_f[:, :, 0] + 0.587 * s_f[:, :, 1] + 0.114 * s_f[:, :, 2]
        lip_med_lum = float(np.median(cur_lum[lip_valid]))
        hi_cap = lip_med_lum * 1.05
        hi_tgt = lip_med_lum * 1.02
        hi_mask = (lips_mask > 0.20) & (cur_lum > hi_cap)
        if hi_mask.any():
            gain_lip = np.where(hi_mask, hi_tgt / np.maximum(1e-4, cur_lum), 1.0)
            bl_lip = np.clip(lips_mask, 0.0, 1.0)
            s_f = np.clip(s_f * ((1.0 - bl_lip) + gain_lip * bl_lip)[:, :, None], 0.0, 1.0)
    # Mild bilateral denoise strictly inside inner lips (eliminates oval halo ring around Oren's mouth!)
    lip_inner_m = np.clip((lips_mask - 0.35) / 0.50, 0.0, 1.0)
    lip_soft_u8 = cv2.bilateralFilter(np.clip(s_f * 255.0 + 0.5, 0, 255).astype(np.uint8), d=7, sigmaColor=20, sigmaSpace=8).astype(np.float32) / 255.0
    lm_w = (lip_inner_m * 0.45)[:, :, None]
    out_alb_f = s_f * (1.0 - lm_w) + lip_soft_u8 * lm_w
    # Keep BOTH face mouth oval and bottom-right lip strip fully opaque from the joined bake
    final_alpha = np.clip(np.maximum(s_alpha, lips_mask), 0.0, 1.0)
    final_alpha = np.where((skin_mask > 0.65) & (hair_zone_mask < 0.08) & (lower_neck_mask < 0.15) & (s_hit > 0), np.maximum(final_alpha, skin_mask), final_alpha)
    nrm_src = s_nrm_c
    # Preserve baked ear concha/helix, lip contour & nasolabial depth; soften only tiny residuals
    neutral = np.array([128.0, 128.0, 255.0], dtype=np.float32)[None, None, :]
    nrm_src = nrm_src * (1.0 - 0.22 * lm_w) + neutral * (0.22 * lm_w)
    nrm_src = nrm_src * (1.0 - 0.35 * eb_w) + neutral * (0.35 * eb_w)
    nrm_src = nrm_src * (1.0 - 0.12 * mouth_corner_mask[:, :, None]) + neutral * (0.12 * mouth_corner_mask[:, :, None])
    # Flatten normals cleanly at lower neck cut (ZERO dark collar line!)
    nrm_src = nrm_src * (1.0 - lower_neck_mask[:, :, None]) + neutral * lower_neck_mask[:, :, None]
    nrm_blend = neutral * (1.0 - final_alpha[:, :, None]) + nrm_src * final_alpha[:, :, None]
    nv = (nrm_blend / 127.5) - 1.0
    nv /= np.maximum(1e-6, np.linalg.norm(nv, axis=2, keepdims=True))
    out_nrm_rgb = np.clip((nv * 0.5 + 0.5) * 255.0 + 0.5, 0, 255).astype(np.uint8)

    ao_out = 1.0 * (1.0 - final_alpha) + s_ao_f * final_alpha
    rgh_out = 0.58 * (1.0 - final_alpha) + s_rgh_f * final_alpha

    out_alb_rgba = np.dstack([
        np.clip(out_alb_f * 255.0 + 0.5, 0, 255).astype(np.uint8),
        np.clip(final_alpha * 255.0 + 0.5, 0, 255).astype(np.uint8),
    ])
    out_orm_rgb = np.dstack([
        np.clip(ao_out * 255.0 + 0.5, 0, 255).astype(np.uint8),
        np.clip(rgh_out * 255.0 + 0.5, 0, 255).astype(np.uint8),
        np.zeros((res, res), dtype=np.uint8),
    ])

    OUT_DIR.mkdir(parents=True, exist_ok=True)
    p_alb = OUT_DIR / f"{slug}-face-albedo.webp"
    p_nrm = OUT_DIR / f"{slug}-face-normal.webp"
    p_rgh = OUT_DIR / f"{slug}-face-roughness.webp"
    Image.fromarray(out_alb_rgba, mode="RGBA").save(p_alb, format="WEBP", quality=94, method=5)
    # Lossless WebP prevents 4:2:0 chroma subsampling from smearing tangent-space X/Y pore normals
    Image.fromarray(out_nrm_rgb, mode="RGB").save(p_nrm, format="WEBP", lossless=True, quality=100, method=6)
    Image.fromarray(out_orm_rgb, mode="RGB").save(p_rgh, format="WEBP", quality=95, method=5)

    payload["normalMapUrl"] = f"/assets/avatars/species/hero-faces/{slug}-face-normal.webp"
    payload["roughnessMapUrl"] = f"/assets/avatars/species/hero-faces/{slug}-face-roughness.webp"
    out_json = OUT_DIR / f"{slug}-face-delta.json"
    out_json.write_text(json.dumps(payload, separators=(",", ":")), encoding="utf-8")
    payload_path.write_text(json.dumps(payload, separators=(",", ":")), encoding="utf-8")

    active_n = final_alpha > 0.5
    active_raw_n = active_n & (s_hit > 0)
    raw_nz = (skin_nrm[:, :, 2].astype(np.float32) / 127.5) - 1.0
    active_front_n = active_raw_n & (raw_nz >= 0.20)
    mean_b = float(out_nrm_rgb[active_n, 2].mean()) if active_n.any() else 255.0
    if active_front_n.any():
        n_xy_raw_all = float(np.hypot(skin_nrm[active_raw_n, 0].astype(np.float32) - 128.0, skin_nrm[active_raw_n, 1].astype(np.float32) - 128.0).mean())
        n_xy_raw = float(np.hypot(skin_nrm[active_front_n, 0].astype(np.float32) - 128.0, skin_nrm[active_front_n, 1].astype(np.float32) - 128.0).mean())
        n_xy_fin = float(np.hypot(out_nrm_rgb[active_front_n, 0].astype(np.float32) - 128.0, out_nrm_rgb[active_front_n, 1].astype(np.float32) - 128.0).mean())
        n_ret_pct = round((n_xy_fin / max(1e-4, n_xy_raw)) * 100.0, 2)
        n_backface_pct = round(float((raw_nz[active_raw_n] < 0.0).mean() * 100.0), 2)
        dx_mask = active_front_n[:, :-1] & active_front_n[:, 1:]
        n_gx_raw = float(np.abs(np.diff(skin_nrm[:, :, 0].astype(np.float32), axis=1))[dx_mask].mean()) if dx_mask.any() else 0.0
        n_gx_fin = float(np.abs(np.diff(out_nrm_rgb[:, :, 0].astype(np.float32), axis=1))[dx_mask].mean()) if dx_mask.any() else 0.0
    else:
        n_xy_raw_all, n_xy_raw, n_xy_fin, n_ret_pct, n_backface_pct, n_gx_raw, n_gx_fin = 0.0, 0.0, 0.0, 100.0, 0.0, 0.0, 0.0
    out_lum = (
        0.299 * out_alb_rgba[:, :, 0].astype(np.float32)
        + 0.587 * out_alb_rgba[:, :, 1].astype(np.float32)
        + 0.114 * out_alb_rgba[:, :, 2].astype(np.float32)
    ) / 255.0
    dark_px = int(((skin_mask > 0.5) & (final_alpha > 0.5) & (out_lum < 0.18)).sum())
    # Save 1:1 eye-mask diagnostic strip (raw | protect+inpaint masks | postprocessed | post-WebP decoded)
    ys_e, xs_e = np.where(eyelid_blink_mask > 0.15)
    if len(ys_e) > 0:
        pad_e = 64
        y0, y1 = max(0, int(ys_e.min()) - pad_e), min(res, int(ys_e.max()) + pad_e)
        x0, x1 = max(0, int(xs_e.min()) - pad_e), min(res, int(xs_e.max()) + pad_e)
        webp_dec = np.array(Image.open(p_alb).convert("RGB"))
        raw_crop = np.clip(s_raw_rgb_diag[y0:y1, x0:x1] * 255.0 + 0.5, 0, 255).astype(np.uint8)
        msk_crop = raw_crop.copy()
        pm = protect_mask[y0:y1, x0:x1] > 0.35
        im = eb_inpaint_mask[y0:y1, x0:x1] > 0
        msk_crop[pm] = (msk_crop[pm].astype(np.float32) * 0.55 + np.array([30, 210, 110]) * 0.45).astype(np.uint8)
        msk_crop[im] = (msk_crop[im].astype(np.float32) * 0.35 + np.array([255, 50, 60]) * 0.65).astype(np.uint8)
        post_crop = out_alb_rgba[y0:y1, x0:x1, :3]
        webp_crop = webp_dec[y0:y1, x0:x1]
        diag_strip = np.hstack([raw_crop, msk_crop, post_crop, webp_crop])
        diag_path = work_dir / f"{hero_key}_eye_mask_diag.png"
        Image.fromarray(diag_strip, mode="RGB").save(diag_path)

    stats = {
        "hero": hero_key,
        "albedoBytes": p_alb.stat().st_size,
        "normalBytes": p_nrm.stat().st_size,
        "roughnessBytes": p_rgh.stat().st_size,
        "normalMeanBlue": round(mean_b, 1),
        "normalXyRawAllMean": round(n_xy_raw_all, 2),
        "normalXyFrontRawMean": round(n_xy_raw, 2),
        "normalXyFrontFinalMean": round(n_xy_fin, 2),
        "normalSignalRetentionPct": n_ret_pct,
        "normalBackfaceClampedPct": n_backface_pct,
        "normalGradDxRaw": round(n_gx_raw, 3),
        "normalGradDxFinal": round(n_gx_fin, 3),
        "activeMaskPct": round(float((final_alpha > 0.2).mean() * 100.0), 2),
        "roughMean": round(float(rgh_out[active_n].mean()), 3) if active_n.any() else 0.58,
        "aoMean": round(float(ao_out[active_n].mean()), 3) if active_n.any() else 1.0,
        "lidBaseRgb": [round(float(x), 3) for x in lid_base_rgb],
        "eyeballInpaintPx": int(eb_inpaint_mask.sum()),
        "eyelidCreaseContrastRetentionPct": crease_retention_pct,
        "eyelidCreaseRetentionStatus": crease_retention_status,
        "darkPxLt018": dark_px,
    }
    print(json.dumps(stats))
    if mean_b < 220.0:
        raise RuntimeError(f"{slug}: invalid tangent-space normal map mean_b={mean_b:.1f}")
    if n_ret_pct < 75.0:
        raise RuntimeError(f"{slug}: normal-map signal retention dropped to {n_ret_pct}% (< 75%)")
    return stats


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--heroes", default="oren,mira,brenna,selino")
    ap.add_argument("--work-dir", default="/tmp/cc14-aaa-all4")
    ap.add_argument("--res", type=int, default=2048)
    args = ap.parse_args()
    wd = Path(args.work_dir).resolve()
    for hk in [h.strip() for h in args.heroes.split(",") if h.strip()]:
        process_hero(hk, work_dir=wd, res=args.res)


if __name__ == "__main__":
    main()
