#!/usr/bin/env python3
"""
terra_cona_outfit_builder.py — CC-09B bespoke 3D starter outfits for the 4 canonical Terra Cona heroes.

100% CC0-1.0, 0 Meshy credits, 100% weapon- and item-free (zero daggers, swords, sheaths,
pouches, scrolls, hammer, tongs, rune bracer, amulet, or folder).

Outfits (each built for masculine, feminine, neutral):
  - mira-coat        (Mira Kelisan): teal open-front high-collar coat + ochre lining + gold trim,
                     brown clasped bodice w/ midriff cutout, dark trousers, laced boots, fingerless gloves.
  - oren-brigandine  (Oren Vandark): charcoal studded brigandine coat w/ splits, crimson cowl scarf,
                     asymmetric LEFT-shoulder layered pauldron, chest cross-strap, crimson sash, armored boots.
  - brenna-cuirass   (Brenna Steelsong): burgundy diamond-quilted rolled short sleeves (exposing arm
                     rune tattoos!), forged iron cuirass w/ stepped brass trim, leather belt, split tassets,
                     dark baggy trousers, heavy cuffed dwarven boots.
  - selino-diplomat  (Selino Drae): deep plum long split-back diplomat coat w/ gold Greek-key meander
                     trim, cream open-V inner tunic, olive waist sash, dark trousers, cuffed boots.
"""
from __future__ import annotations

import math
from pathlib import Path
from typing import Callable, Dict, List, Optional, Sequence, Tuple

import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Vector
from mathutils.kdtree import KDTree

TERRA_CONA_OUTFIT_IDS = (
    "mira-coat",
    "oren-brigandine",
    "brenna-cuirass",
    "selino-diplomat",
)

# ---------------------------------------------------------------------------
# Procedural CC0-1.0 PBR Texture Sheet Generator (numpy + Blender PNG/JPG)
# ---------------------------------------------------------------------------


def _save_image_rgb(arr_u8: np.ndarray, out_path: Path, colorspace: str = "sRGB", jpeg: bool = False) -> Path:
    h, w, _ = arr_u8.shape
    rgba = np.ones((h, w, 4), dtype=np.float32)
    # Blender images store rows bottom-to-top
    rgba[:, :, :3] = np.flipud(arr_u8).astype(np.float32) / 255.0
    img = bpy.data.images.new(out_path.stem, width=w, height=h, alpha=False)
    img.colorspace_settings.name = colorspace
    img.pixels.foreach_set(rgba.ravel())
    img.filepath_raw = str(out_path)
    img.file_format = "JPEG" if jpeg else "PNG"
    scene = bpy.context.scene
    prev_q = scene.render.image_settings.quality
    try:
        if jpeg:
            scene.render.image_settings.quality = 80
        img.save()
    finally:
        scene.render.image_settings.quality = prev_q
    bpy.data.images.remove(img)
    return out_path


def _height_to_normal(height: np.ndarray, strength: float = 2.4) -> np.ndarray:
    """OpenGL (+Y up) tangent-space normal map from periodic heightfield in [0..1]."""
    dy = (np.roll(height, -1, axis=0) - np.roll(height, 1, axis=0)) * 0.5 * strength
    dx = (np.roll(height, -1, axis=1) - np.roll(height, 1, axis=1)) * 0.5 * strength
    nx = -dx
    ny = dy
    nz = np.ones_like(height)
    inv_len = 1.0 / np.sqrt(nx * nx + ny * ny + nz * nz + 1e-8)
    rgb = np.stack([(nx * inv_len * 0.5 + 0.5), (ny * inv_len * 0.5 + 0.5), (nz * inv_len * 0.5 + 0.5)], axis=-1)
    return np.clip(rgb * 255.0, 0, 255).astype(np.uint8)


def _pack_orm(ao: np.ndarray, rough: np.ndarray, metal: np.ndarray) -> np.ndarray:
    rgb = np.stack([ao, rough, metal], axis=-1)
    return np.clip(rgb * 255.0, 0, 255).astype(np.uint8)


def _hex_rgb(h: str) -> np.ndarray:
    s = h.lstrip("#")
    return np.array([int(s[0:2], 16), int(s[2:4], 16), int(s[4:6], 16)], dtype=np.float32) / 255.0


def _tile_noise(sz: int, seed: int, freq: int = 8) -> np.ndarray:
    rng = np.random.default_rng(seed)
    coarse = rng.random((freq, freq), dtype=np.float32)
    yy = np.linspace(0, freq, sz, endpoint=False)
    xx = np.linspace(0, freq, sz, endpoint=False)
    yi = yy.astype(np.int32) % freq
    xi = xx.astype(np.int32) % freq
    yf = (yy - np.floor(yy))[:, None]
    xf = (xx - np.floor(xx))[None, :]
    yf = yf * yf * (3.0 - 2.0 * yf)
    xf = xf * xf * (3.0 - 2.0 * xf)
    y1 = (yi + 1) % freq
    x1 = (xi + 1) % freq
    c00 = coarse[yi[:, None], xi[None, :]]
    c10 = coarse[yi[:, None], x1[None, :]]
    c01 = coarse[y1[:, None], xi[None, :]]
    c11 = coarse[y1[:, None], x1[None, :]]
    return (c00 * (1 - xf) + c10 * xf) * (1 - yf) + (c01 * (1 - xf) + c11 * xf) * yf


def _make_tex_set(
    out_dir: Path,
    key: str,
    albedo: np.ndarray,
    height: np.ndarray,
    ao: np.ndarray,
    rough: np.ndarray,
    metal: np.ndarray,
    *,
    norm_strength: float = 2.2,
    albedo_jpeg: bool = True,
) -> Dict[str, str]:
    # Compact JPEG for albedo/normal/ORM (matching CC-03 prepare-cc03-textures.py budget <= 700 KiB/GLB).
    # Downsample solid grain normal/ORM to 128x128 (4x smaller, crisp under PBR/Soft-Toon shading).
    alb_ext = "jpg" if albedo_jpeg else "png"
    p_alb = _save_image_rgb(np.clip(albedo * 255.0, 0, 255).astype(np.uint8), out_dir / f"{key}_alb.{alb_ext}", "sRGB", jpeg=albedo_jpeg)
    nrm_u8 = _height_to_normal(height, norm_strength)
    orm_u8 = _pack_orm(ao, rough, metal)
    is_detailed = key in ("burgundy_quilted", "charcoal_studded", "greek_key_trim", "stepped_trim", "teal_gold_trim", "laced_bodice")
    if not is_detailed:
        nrm_u8 = nrm_u8[::2, ::2]
        orm_u8 = orm_u8[::2, ::2]
    p_nrm = _save_image_rgb(nrm_u8, out_dir / f"{key}_nrm.jpg", "Non-Color", jpeg=True)
    p_orm = _save_image_rgb(orm_u8, out_dir / f"{key}_orm.jpg", "Non-Color", jpeg=True)
    return {"diffuse": str(p_alb), "normal": str(p_nrm), "orm": str(p_orm)}


def _greek_key_mask(u: np.ndarray, v: np.ndarray) -> np.ndarray:
    """Repeating Greek-key / meander pattern across a horizontal trim band (u=along, v=across)."""
    cell = (u * 10.0) % 1.0
    cv = v
    # Top and bottom frame lines
    m = ((cv > 0.08) & (cv < 0.16)) | ((cv > 0.84) & (cv < 0.92))
    # Meander spiral inside [0.22..0.78]
    in_b = (cv >= 0.22) & (cv <= 0.78)
    s1 = in_b & (cv >= 0.22) & (cv <= 0.31) & (cell >= 0.05) & (cell <= 0.88)
    s2 = in_b & (cell >= 0.79) & (cell <= 0.88) & (cv >= 0.22) & (cv <= 0.78)
    s3 = in_b & (cv >= 0.69) & (cv <= 0.78) & (cell >= 0.32) & (cell <= 0.88)
    s4 = in_b & (cell >= 0.32) & (cell <= 0.41) & (cv >= 0.42) & (cv <= 0.78)
    s5 = in_b & (cv >= 0.42) & (cv <= 0.51) & (cell >= 0.32) & (cell <= 0.63)
    s6 = in_b & (cell >= 0.54) & (cell <= 0.63) & (cv >= 0.42) & (cv <= 0.58)
    s7 = in_b & (cell >= 0.05) & (cell <= 0.14) & (cv >= 0.22) & (cv <= 0.78)
    s8 = in_b & (cv >= 0.69) & (cv <= 0.78) & (cell >= 0.0) & (cell <= 0.14)
    return (m | s1 | s2 | s3 | s4 | s5 | s6 | s7 | s8).astype(np.float32)


def _stepped_dwarven_mask(u: np.ndarray, v: np.ndarray) -> np.ndarray:
    """Repeating stepped dwarven fret border matching Brenna's cuirass/tassets/boots."""
    cell = (u * 8.0) % 1.0
    edge = ((v > 0.06) & (v < 0.16)) | ((v > 0.84) & (v < 0.94))
    step1 = (v >= 0.36) & (v <= 0.64) & (cell >= 0.08) & (cell <= 0.40)
    step2 = (v >= 0.22) & (v <= 0.78) & (cell >= 0.40) & (cell <= 0.68)
    step3 = (v >= 0.36) & (v <= 0.64) & (cell >= 0.68) & (cell <= 0.92)
    cut = (v >= 0.44) & (v <= 0.56) & (cell >= 0.48) & (cell <= 0.60)
    return ((edge | step1 | step2 | step3) & ~cut).astype(np.float32)


def ensure_cc09b_textures(tex_cache: Path) -> Dict[str, Dict[str, str]]:
    """Build deterministic procedural CC0-1.0 PBR texture sheets under tex_cache/cc09b_outfits."""
    out_dir = tex_cache / "cc09b_outfits"
    if out_dir.is_symlink():
        raise RuntimeError(f"Refusing symlinked texture cache directory: {out_dir}")
    out_dir.mkdir(parents=True, exist_ok=True)
    sz = 256
    yy, xx = np.mgrid[0:sz, 0:sz]
    u = xx.astype(np.float32) / sz
    v = yy.astype(np.float32) / sz
    n1 = _tile_noise(sz, 11, 12)
    n2 = _tile_noise(sz, 23, 32)
    weave = 0.5 + 0.5 * np.sin((u + v) * math.pi * 48.0) * np.sin((u - v) * math.pi * 48.0)
    grain = n1 * 0.6 + n2 * 0.4

    sets: Dict[str, Dict[str, str]] = {}

    def cloth_set(key: str, hex_col: str, rough_base: float, seed: int, norm_s: float = 1.6) -> None:
        base = _hex_rgb(hex_col)[None, None, :]
        wn = _tile_noise(sz, seed, 10)
        shade = 0.88 + 0.16 * wn + 0.06 * (weave - 0.5)
        alb = base * shade[:, :, None]
        hgt = 0.45 + 0.25 * weave + 0.22 * wn + 0.08 * n2
        ao = 0.88 + 0.12 * weave * wn
        rough = np.clip(rough_base + (0.08 - 0.16 * weave) * 0.5 + 0.06 * (wn - 0.5), 0.35, 0.96)
        metal = np.full((sz, sz), 0.02, dtype=np.float32)
        sets[key] = _make_tex_set(out_dir, key, alb, hgt, ao, rough, metal, norm_strength=norm_s)

    def leather_set(key: str, hex_col: str, rough_base: float, seed: int) -> None:
        base = _hex_rgb(hex_col)[None, None, :]
        ln = _tile_noise(sz, seed, 16)
        fine = _tile_noise(sz, seed + 5, 48)
        shade = 0.84 + 0.22 * ln + 0.08 * (fine - 0.5)
        alb = base * shade[:, :, None]
        hgt = 0.5 * ln + 0.5 * fine
        ao = 0.84 + 0.16 * ln
        rough = np.clip(rough_base + 0.12 * (0.5 - ln), 0.30, 0.85)
        metal = np.full((sz, sz), 0.06, dtype=np.float32)
        sets[key] = _make_tex_set(out_dir, key, alb, hgt, ao, rough, metal, norm_strength=2.2)

    def metal_set(key: str, hex_col: str, rough_base: float, metallic: float, seed: int) -> None:
        base = _hex_rgb(hex_col)[None, None, :]
        mn = _tile_noise(sz, seed, 14)
        streak = _tile_noise(sz, seed + 7, 32)
        brush = 0.5 + 0.5 * np.sin((u * 40.0 + mn * 4.0) * math.pi)
        shade = 0.86 + 0.18 * mn + 0.06 * (brush - 0.5)
        alb = base * shade[:, :, None]
        hgt = 0.55 * mn + 0.30 * streak + 0.15 * brush
        ao = 0.86 + 0.14 * mn
        rough = np.clip(rough_base + 0.10 * (0.5 - mn) + 0.04 * (brush - 0.5), 0.16, 0.65)
        metal = np.full((sz, sz), metallic, dtype=np.float32)
        sets[key] = _make_tex_set(out_dir, key, alb, hgt, ao, rough, metal, norm_strength=1.8)

    # Solid fabric / leather / metal sheets
    cloth_set("teal_coat", "#2B5B64", 0.72, 101, 1.5)
    cloth_set("ochre_lining", "#B38E4F", 0.68, 102, 1.2)
    cloth_set("cream_tunic", "#DED1BA", 0.82, 103, 1.4)
    cloth_set("plum_coat", "#4E2B37", 0.74, 104, 1.5)
    cloth_set("olive_sash", "#4E5B3A", 0.78, 105, 1.7)
    cloth_set("crimson_cloth", "#7E2E2B", 0.78, 106, 1.8)
    cloth_set("charcoal_trousers", "#3A3533", 0.84, 107, 1.6)
    leather_set("brown_bodice", "#4F3A2F", 0.54, 201)
    leather_set("brown_leather", "#53382B", 0.50, 202)
    leather_set("dark_leather", "#2F2B2A", 0.48, 203)
    metal_set("forged_iron", "#4A4C50", 0.36, 0.86, 301)
    metal_set("gunmetal", "#3D4045", 0.32, 0.88, 302)
    metal_set("brass", "#B9914A", 0.28, 0.90, 303)

    # Diamond-quilted burgundy gambeson (Brenna's tunic & tassets)
    du = ((u * 8.0 + v * 8.0) % 1.0) - 0.5
    dv = ((u * 8.0 - v * 8.0) % 1.0) - 0.5
    seam = np.minimum(np.abs(du), np.abs(dv))
    puff = np.clip(seam * 4.5, 0.0, 1.0)
    puff = np.sqrt(puff)
    bq_base = _hex_rgb("#6B2F30")[None, None, :]
    bq_alb = bq_base * (0.60 + 0.44 * puff + 0.08 * (grain - 0.5))[:, :, None]
    bq_hgt = puff * 0.85 + 0.15 * weave
    bq_ao = 0.58 + 0.42 * puff
    bq_rough = np.clip(0.84 - 0.14 * puff + 0.06 * (grain - 0.5), 0.55, 0.94)
    bq_metal = np.full((sz, sz), 0.02, dtype=np.float32)
    sets["burgundy_quilted"] = _make_tex_set(out_dir, "burgundy_quilted", bq_alb, bq_hgt, bq_ao, bq_rough, bq_metal, norm_strength=3.6)

    # Studded quilted dark charcoal brigandine (Oren's coat)
    panel = (u * 10.0) % 1.0
    seam_v = np.clip(np.minimum(panel, 1.0 - panel) * 14.0, 0.0, 1.0)
    stud_u = (u * 10.0 - 0.5) % 1.0 - 0.5
    stud_v = (v * 12.0 - 0.5) % 1.0 - 0.5
    stud_d = np.sqrt(stud_u * stud_u + stud_v * stud_v)
    stud = (stud_d < 0.13).astype(np.float32)
    ob_base = _hex_rgb("#313434")[None, None, :]
    ob_stud = _hex_rgb("#8B7652")[None, None, :]
    ob_alb = ob_base * (0.72 + 0.30 * seam_v + 0.10 * (grain - 0.5))[:, :, None]
    ob_alb = ob_alb * (1.0 - stud[:, :, None]) + ob_stud * stud[:, :, None]
    ob_hgt = np.maximum(seam_v * 0.65 + 0.15 * grain, stud * 1.0)
    ob_ao = np.maximum(0.68 + 0.32 * seam_v, stud)
    ob_rough = np.clip((0.54 - 0.10 * seam_v) * (1.0 - stud) + 0.28 * stud, 0.22, 0.78)
    ob_metal = np.clip(0.08 * (1.0 - stud) + 0.88 * stud, 0.0, 1.0)
    sets["charcoal_studded"] = _make_tex_set(out_dir, "charcoal_studded", ob_alb, ob_hgt, ob_ao, ob_rough, ob_metal, norm_strength=3.2)

    # Greek-key meander gold border on deep plum (Selino)
    gk = _greek_key_mask(u, v)
    gk_bg = _hex_rgb("#4E2B37")[None, None, :]
    gk_fg = _hex_rgb("#CFA24D")[None, None, :]
    gk_alb = (gk_bg * (1.0 - gk[:, :, None]) + gk_fg * gk[:, :, None]) * (0.90 + 0.14 * grain)[:, :, None]
    gk_hgt = 0.25 + 0.65 * gk + 0.10 * grain
    gk_ao = 0.82 + 0.18 * gk
    gk_rough = np.clip(0.74 * (1.0 - gk) + 0.28 * gk, 0.22, 0.85)
    gk_metal = np.clip(0.02 * (1.0 - gk) + 0.88 * gk, 0.0, 1.0)
    sets["greek_key_trim"] = _make_tex_set(out_dir, "greek_key_trim", gk_alb, gk_hgt, gk_ao, gk_rough, gk_metal, norm_strength=2.4, albedo_jpeg=True)

    # Stepped dwarven fret border on burgundy (Brenna)
    st = _stepped_dwarven_mask(u, v)
    st_bg = _hex_rgb("#5A2829")[None, None, :]
    st_fg = _hex_rgb("#C99E4E")[None, None, :]
    st_alb = (st_bg * (1.0 - st[:, :, None]) + st_fg * st[:, :, None]) * (0.90 + 0.14 * grain)[:, :, None]
    st_hgt = 0.25 + 0.65 * st + 0.10 * grain
    st_ao = 0.80 + 0.20 * st
    st_rough = np.clip(0.72 * (1.0 - st) + 0.28 * st, 0.22, 0.85)
    st_metal = np.clip(0.04 * (1.0 - st) + 0.88 * st, 0.0, 1.0)
    sets["stepped_trim"] = _make_tex_set(out_dir, "stepped_trim", st_alb, st_hgt, st_ao, st_rough, st_metal, norm_strength=2.4, albedo_jpeg=True)

    # Subtle teal geometric gold corner trim (Mira)
    mt_fg = _hex_rgb("#C4A159")[None, None, :]
    mt_bg = _hex_rgb("#264F57")[None, None, :]
    mt_mask = (((v > 0.08) & (v < 0.20)) | ((v > 0.80) & (v < 0.92)) | (np.abs(((u * 8.0) % 1.0) - 0.5) < 0.06)).astype(np.float32)
    mt_alb = (mt_bg * (1.0 - mt_mask[:, :, None]) + mt_fg * mt_mask[:, :, None]) * (0.92 + 0.12 * grain)[:, :, None]
    mt_hgt = 0.30 + 0.55 * mt_mask + 0.10 * grain
    mt_ao = 0.85 + 0.15 * mt_mask
    mt_rough = np.clip(0.72 * (1.0 - mt_mask) + 0.30 * mt_mask, 0.24, 0.84)
    mt_metal = np.clip(0.04 * (1.0 - mt_mask) + 0.82 * mt_mask, 0.0, 1.0)
    sets["teal_gold_trim"] = _make_tex_set(out_dir, "teal_gold_trim", mt_alb, mt_hgt, mt_ao, mt_rough, mt_metal, norm_strength=2.2, albedo_jpeg=True)

    # Laced brown bodice leather (Mira)
    lac = np.zeros((sz, sz), dtype=np.float32)
    dx_c = np.abs(u - 0.5)
    lac_seam = (dx_c < 0.015).astype(np.float32)
    clasp = ((dx_c < 0.11) & (np.abs(((v * 4.0) % 1.0) - 0.5) < 0.065)).astype(np.float32)
    lb_base = _hex_rgb("#4F3A2F")[None, None, :]
    lb_gold = _hex_rgb("#C49B50")[None, None, :]
    lb_alb = lb_base * (0.85 + 0.22 * grain - 0.30 * lac_seam)[:, :, None]
    lb_alb = lb_alb * (1.0 - clasp[:, :, None]) + lb_gold * clasp[:, :, None]
    lb_hgt = 0.5 * grain - 0.25 * lac_seam + 0.50 * clasp
    lb_ao = np.clip(0.84 + 0.16 * grain - 0.25 * lac_seam + 0.15 * clasp, 0.3, 1.0)
    lb_rough = np.clip(0.56 * (1.0 - clasp) + 0.28 * clasp, 0.24, 0.78)
    lb_metal = np.clip(0.05 * (1.0 - clasp) + 0.88 * clasp, 0.0, 1.0)
    sets["laced_bodice"] = _make_tex_set(out_dir, "laced_bodice", lb_alb, lb_hgt, lb_ao, lb_rough, lb_metal, norm_strength=2.5)

    return sets


# ---------------------------------------------------------------------------
# Body Landmark & Skinning Context
# ---------------------------------------------------------------------------


ARM_BONES = {
    "leftUpperArm", "leftLowerArm", "leftHand",
    "rightUpperArm", "rightLowerArm", "rightHand",
}
LEG_BONES = {
    "leftUpperLeg", "leftLowerLeg", "leftFoot", "leftToes",
    "rightUpperLeg", "rightLowerLeg", "rightFoot", "rightToes",
}
HEAD_BONES = {"head", "leftEye", "rightEye", "jaw"}


class OutfitContext:
    def __init__(self, rig: bpy.types.Object, body: bpy.types.Object, tex_sets: Dict[str, Dict[str, str]], make_garment_mat_fn: Callable):
        self.rig = rig
        self.body = body
        self.tex_sets = tex_sets
        self.make_garment_mat_fn = make_garment_mat_fn
        self.mat_cache: Dict[str, bpy.types.Material] = {}

        bpy.context.view_layer.update()
        self.mw = body.matrix_world
        # CRITICAL: MPFB2 macro modifiers/shape keys raise Body_Base by ~11.7 cm (1.667 m -> 1.784 m);
        # ALWAYS sample the evaluated depsgraph mesh so garments match the rigged VRM to 0.000 mm!
        deps = bpy.context.evaluated_depsgraph_get()
        eval_obj = body.evaluated_get(deps)
        eval_mesh = eval_obj.to_mesh()
        self.verts_w = [self.mw @ v.co for v in eval_mesh.vertices]
        nrm_mat = self.mw.to_3x3()
        self.norms_w = [(nrm_mat @ v.normal).normalized() for v in eval_mesh.vertices]
        eval_obj.to_mesh_clear()

        # Precompute per-vertex bone weights dictionary
        vg_names = [g.name for g in body.vertex_groups]
        self.vg_names = vg_names
        self.body_vg_idx = body.vertex_groups.get("body").index if body.vertex_groups.get("body") else -1
        self.is_body_vert = [
            (self.body_vg_idx < 0) or any(g.group == self.body_vg_idx and g.weight > 0.5 for g in v.groups)
            for v in body.data.vertices
        ]
        # Only keep bone weights (exclude non-bone helper groups like "body", "joint-*")
        bone_names = {b.name for b in rig.data.bones}
        self.bone_weights: List[Dict[str, float]] = []
        self.arm_w: List[float] = []
        self.leg_w: List[float] = []
        self.head_w: List[float] = []
        for v in body.data.vertices:
            bw: Dict[str, float] = {}
            aw = lw = hw = 0.0
            for g in v.groups:
                nm = vg_names[g.group]
                if nm in bone_names and g.weight > 0.001:
                    bw[nm] = g.weight
                    if nm in ARM_BONES or ("Thumb" in nm or "Index" in nm or "Middle" in nm or "Ring" in nm or "Little" in nm):
                        aw += g.weight
                    if nm in LEG_BONES:
                        lw += g.weight
                    if nm in HEAD_BONES:
                        hw += g.weight
            self.bone_weights.append(bw)
            self.arm_w.append(aw)
            self.leg_w.append(lw)
            self.head_w.append(hw)

        # KDTree over body vertices for bone-weight transfer & surface snapping
        body_indices = [i for i, ok in enumerate(self.is_body_vert) if ok]
        self.kd = KDTree(len(body_indices))
        for i in body_indices:
            self.kd.insert(self.verts_w[i], i)
        self.kd.balance()
        self.body_pts = [self.verts_w[i] for i in body_indices]

        # Rig bones in world coordinates
        self.bones: Dict[str, Vector] = {
            b.name: rig.matrix_world @ b.head_local for b in rig.data.bones
        }
        self.bone_tails: Dict[str, Vector] = {
            b.name: rig.matrix_world @ b.tail_local for b in rig.data.bones
        }
        # Handedness check: sign of leftUpperArm.x
        self.left_sign = 1.0 if self.bones["leftUpperArm"].x >= 0.0 else -1.0

    def bone(self, name: str) -> Vector:
        return self.bones[name]

    def mat(
        self,
        outfit_id: str,
        zone: str,
        tex_key: str,
        *,
        roughness: float = 0.72,
        metallic: float = 0.06,
        normal_strength: float = 0.65,
        sheen_weight: float = 0.06,
        double_sided: bool = True,
    ) -> bpy.types.Material:
        cache_k = f"{outfit_id}:{zone}:{tex_key}"
        if cache_k in self.mat_cache:
            return self.mat_cache[cache_k]
        t = self.tex_sets[tex_key]
        m = self.make_garment_mat_fn(
            f"Outfit_{outfit_id}_{zone}",
            diffuse_path=t["diffuse"],
            normal_path=t["normal"],
            orm_path=t["orm"],
            roughness=roughness,
            metallic=metallic,
            normal_strength=normal_strength,
            sheen_weight=sheen_weight,
            double_sided=double_sided,
        )
        self.mat_cache[cache_k] = m
        return m

    def slice_ring(self, z_target: float, z_tol: float = 0.032, exclude_arms: bool = True) -> Tuple[float, float, float, float]:
        """Return (cx, cy, rx, ry) of torso/hip/leg cross-section at z_target."""
        pts = [
            self.verts_w[i]
            for i in range(len(self.verts_w))
            if self.is_body_vert[i]
            and abs(self.verts_w[i].z - z_target) <= z_tol
            and (not exclude_arms or self.arm_w[i] < 0.25)
        ]
        if not pts:
            return (0.0, 0.0, 0.14, 0.11)
        min_x = min(p.x for p in pts)
        max_x = max(p.x for p in pts)
        min_y = min(p.y for p in pts)
        max_y = max(p.y for p in pts)
        return ((min_x + max_x) * 0.5, (min_y + max_y) * 0.5, max(0.03, (max_x - min_x) * 0.5), max(0.03, (max_y - min_y) * 0.5))

    def transfer_skin_weights(self, obj: bpy.types.Object, k: int = 4) -> None:
        vg_map: Dict[str, bpy.types.VertexGroup] = {}
        mw_obj = obj.matrix_world
        for vi, v in enumerate(obj.data.vertices):
            p = mw_obj @ v.co
            found = self.kd.find_n(p, k)
            acc: Dict[str, float] = {}
            for _co, bi, dist in found:
                w_d = 1.0 / max(dist, 0.004)
                for bname, bw in self.bone_weights[bi].items():
                    acc[bname] = acc.get(bname, 0.0) + bw * w_d
            if not acc:
                acc = {"hips": 1.0}
            top = sorted(acc.items(), key=lambda kv: kv[1], reverse=True)[:4]
            total = sum(val for _k, val in top) or 1.0
            for bname, val in top:
                vg = vg_map.get(bname)
                if vg is None:
                    vg = obj.vertex_groups.get(bname) or obj.vertex_groups.new(name=bname)
                    vg_map[bname] = vg
                vg.add([vi], val / total, "REPLACE")


# ---------------------------------------------------------------------------
# Mesh Builders: Body-Shell Extraction, Flared Skirts, Collars, Belts, Pauldrons
# ---------------------------------------------------------------------------


def _apply_box_uv(bm: bmesh.types.BMesh, uv_layer, scale: float = 2.6) -> None:
    """Continuous front/back/side planar UV projection to avoid glTF vertex splitting at 45° edges."""
    for f in bm.faces:
        n = f.normal
        # Use side projection only for strong side faces; keeps torso/skirt seams minimal in glTF!
        use_side = abs(n.x) > max(abs(n.y) * 1.25, abs(n.z))
        for loop in f.loops:
            p = loop.vert.co
            if use_side:
                loop[uv_layer].uv = (p.y * scale, p.z * scale)
            else:
                loop[uv_layer].uv = (p.x * scale, p.z * scale)


def _finalize_bm(
    ctx: OutfitContext,
    name: str,
    bm: bmesh.types.BMesh,
    mat: bpy.types.Material,
    *,
    transfer_weights: bool = True,
) -> bpy.types.Object:
    bm.normal_update()
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    for poly in mesh.polygons:
        poly.use_smooth = True
    mesh.materials.append(mat)
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    obj.parent = ctx.rig
    obj.matrix_parent_inverse = ctx.rig.matrix_world.inverted()
    if transfer_weights:
        ctx.transfer_skin_weights(obj, k=4)
    mod = obj.modifiers.new("Armature", "ARMATURE")
    mod.object = ctx.rig
    return obj


def _extract_body_shell(
    ctx: OutfitContext,
    name: str,
    mat: bpy.types.Material,
    predicate: Callable[[int, Vector], bool],
    offset: float | Callable[[Vector], float] = 0.008,
    *,
    uv_scale: float = 3.2,
    decimate_ratio: float = 0.42,
    max_verts: int = 420,
    solidify_rim: bool = False,
) -> Optional[bpy.types.Object]:
    """Extract polygons from Body_Base matching predicate, copy exact bone weights & push outward."""
    body_mesh = ctx.body.data
    src_polys = []
    for p in body_mesh.polygons:
        vidxs = p.vertices
        if not all(ctx.is_body_vert[vi] for vi in vidxs):
            continue
        c = sum((ctx.verts_w[vi] for vi in vidxs), Vector((0, 0, 0))) / len(vidxs)
        if predicate(vidxs[0], c) and all(predicate(vi, ctx.verts_w[vi]) for vi in vidxs):
            src_polys.append(p)
    if not src_polys:
        return None

    used: Dict[int, int] = {}
    verts: List[Vector] = []
    vnorms: List[Vector] = []
    orig_idxs: List[int] = []
    faces: List[Tuple[int, ...]] = []
    for p in src_polys:
        fidx = []
        for vi in p.vertices:
            if vi not in used:
                used[vi] = len(verts)
                pos = ctx.verts_w[vi].copy()
                nrm = ctx.norms_w[vi]
                off = offset(pos) if callable(offset) else offset
                verts.append(pos + nrm * off)
                vnorms.append(nrm)
                orig_idxs.append(vi)
            fidx.append(used[vi])
        faces.append(tuple(fidx))

    bm = bmesh.new()
    bm_verts = [bm.verts.new(p) for p in verts]
    bm.verts.ensure_lookup_table()
    for fidx in faces:
        try:
            bm.faces.new([bm_verts[i] for i in fidx])
        except ValueError:
            pass
    bm.normal_update()
    # Record per-vertex outward push scalar BEFORE decimation, then push AFTER decimation
    # so chord-shrinking never pulls cloth/boots inside the skin!
    uv_layer = bm.loops.layers.uv.new("UVMap")
    _apply_box_uv(bm, uv_layer, uv_scale)

    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    for poly in mesh.polygons:
        poly.use_smooth = True
    mesh.materials.append(mat)
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    obj.parent = ctx.rig
    obj.matrix_parent_inverse = ctx.rig.matrix_world.inverted()

    # Copy exact bone weights from Body_Base vertices before decimation (Blender interpolates them!)
    vg_map: Dict[str, bpy.types.VertexGroup] = {}
    for local_i, src_vi in enumerate(orig_idxs):
        for bname, bw in ctx.bone_weights[src_vi].items():
            vg = vg_map.get(bname)
            if vg is None:
                vg = obj.vertex_groups.new(name=bname)
                vg_map[bname] = vg
            vg.add([local_i], bw, "REPLACE")

    # Gentle decimation preserving silhouette & bone weights
    n_v = len(obj.data.vertices)
    if n_v > max_verts:
        eff_r = max(0.08, min(decimate_ratio, float(max_verts) / float(n_v)))
        bpy.ops.object.select_all(action="DESELECT")
        obj.select_set(True)
        bpy.context.view_layer.objects.active = obj
        mod = obj.modifiers.new("Dec", "DECIMATE")
        mod.ratio = eff_r
        bpy.ops.object.modifier_apply(modifier=mod.name)

    if solidify_rim:
        mod_s = obj.modifiers.new("Sol", "SOLIDIFY")
        mod_s.thickness = 0.006
        mod_s.offset = 1.0
        bpy.ops.object.select_all(action="DESELECT")
        obj.select_set(True)
        bpy.context.view_layer.objects.active = obj
        bpy.ops.object.modifier_apply(modifier=mod_s.name)

    # Push any decimation-sunk chord vertices cleanly outside Body_Base at THIS layer's exact offset
    _ensure_clearance_above_body(ctx, obj, min_clear=max(0.012, base_off))

    arm = obj.modifiers.new("Armature", "ARMATURE")
    arm.object = ctx.rig
    return obj


def _build_panel_skirt(
    ctx: OutfitContext,
    name: str,
    mat: bpy.types.Material,
    z_levels: Sequence[float],
    rx_scales: Sequence[float],
    ry_scales: Sequence[float],
    *,
    angle_start: float,
    angle_end: float,
    segments: int = 16,
    hem_point_fn: Optional[Callable[[float], float]] = None,
    uv_band_mode: bool = False,
    offset_y: float = 0.0,
    radial_flare_fn: Optional[Callable[[float, float], float]] = None,
) -> bpy.types.Object:
    """
    Lofted garment skirt wrapping around torso/hips/legs with exact body-derived radii.
    Angle convention: 0 = +X, -pi/2 = -Y (front!), +pi/2 = +Y (back!).
    """
    rings: List[List[bmesh.types.BMVert]] = []
    bm = bmesh.new()
    n_z = len(z_levels)
    for zi, z in enumerate(z_levels):
        cx, cy, rx, ry = ctx.slice_ring(z, z_tol=0.045, exclude_arms=True)
        # Keep skirt centered near X=0 and at least hip width so legs never poke through
        if zi > 0:
            _, cy0, rx0, ry0 = ctx.slice_ring(z_levels[0], z_tol=0.045, exclude_arms=True)
            rx = max(rx, rx0)
            ry = max(ry, ry0)
            cy = cy * 0.4 + cy0 * 0.6
        r_x = rx * rx_scales[zi]
        r_y = ry * ry_scales[zi]
        row = []
        for si in range(segments + 1):
            t_s = si / segments
            ang = angle_start + (angle_end - angle_start) * t_s
            dz = hem_point_fn(t_s) if (hem_point_fn and zi == n_z - 1) else 0.0
            flare = radial_flare_fn(zi / max(1, n_z - 1), t_s) if radial_flare_fn else 1.0
            x = r_x * flare * math.cos(ang)
            y = cy + offset_y + r_y * flare * math.sin(ang)
            row.append(bm.verts.new(Vector((x, y, z + dz))))
        rings.append(row)

    uv_layer = bm.loops.layers.uv.new("UVMap")
    for zi in range(n_z - 1):
        v0 = zi / max(1, n_z - 1)
        v1 = (zi + 1) / max(1, n_z - 1)
        for si in range(segments):
            u0 = si / segments
            u1 = (si + 1) / segments
            f = bm.faces.new([rings[zi][si], rings[zi][si + 1], rings[zi + 1][si + 1], rings[zi + 1][si]])
            if uv_band_mode:
                uvs = [(u0 * 2.0, v0), (u1 * 2.0, v0), (u1 * 2.0, v1), (u0 * 2.0, v1)]
            else:
                uvs = [(u0 * 2.4, v0 * 2.0), (u1 * 2.4, v0 * 2.0), (u1 * 2.4, v1 * 2.0), (u0 * 2.4, v1 * 2.0)]
            for loop, uv in zip(f.loops, uvs):
                loop[uv_layer].uv = uv

    return _finalize_bm(ctx, name, bm, mat)


def _build_body_collar_or_belt(
    ctx: OutfitContext,
    name: str,
    mat: bpy.types.Material,
    z_center: float,
    height: float,
    out_offset: float,
    *,
    angle_start: float = 0.0,
    angle_end: float = 2.0 * math.pi,
    segments: int = 24,
    closed: bool = True,
    thickness: float = 0.008,
    uv_band: bool = False,
    fixed_rx: Optional[float] = None,
    fixed_ry: Optional[float] = None,
    fixed_cy: Optional[float] = None,
) -> bpy.types.Object:
    """Contour-hugging thick band (belt, collar, scarf wrap, sash) snapped to real body ellipse."""
    cx, cy, rx, ry = ctx.slice_ring(z_center, z_tol=0.032, exclude_arms=True)
    if fixed_rx is not None:
        rx = fixed_rx
    if fixed_ry is not None:
        ry = fixed_ry
    if fixed_cy is not None:
        cy = fixed_cy
    r_xi = rx + out_offset
    r_yi = ry + out_offset
    r_xo = r_xi + thickness
    r_yo = r_yi + thickness
    z0 = z_center - height * 0.5
    z1 = z_center + height * 0.5
    bm = bmesh.new()
    n_pts = segments if closed else segments + 1
    rings = [[], [], [], []]  # inner_bot, outer_bot, outer_top, inner_top
    for i in range(n_pts):
        ang = angle_start + (angle_end - angle_start) * (i / segments)
        ca, sa = math.cos(ang), math.sin(ang)
        rings[0].append(bm.verts.new(Vector((r_xi * ca, cy + r_yi * sa, z0))))
        rings[1].append(bm.verts.new(Vector((r_xo * ca, cy + r_yo * sa, z0))))
        rings[2].append(bm.verts.new(Vector((r_xo * ca, cy + r_yo * sa, z1))))
        rings[3].append(bm.verts.new(Vector((r_xi * ca, cy + r_yi * sa, z1))))

    uv_layer = bm.loops.layers.uv.new("UVMap")
    n_seg = segments
    for i in range(n_seg):
        j = (i + 1) % n_pts if closed else i + 1
        u0, u1 = i / segments, (i + 1) / segments
        for ri in range(4):
            rj = (ri + 1) % 4
            f = bm.faces.new([rings[ri][i], rings[ri][j], rings[rj][j], rings[rj][i]])
            if uv_band:
                uvs = [(u0 * 2.0, 0.0), (u1 * 2.0, 0.0), (u1 * 2.0, 1.0), (u0 * 2.0, 1.0)]
            else:
                uvs = [(u0 * 2.0, 0.0), (u1 * 2.0, 0.0), (u1 * 2.0, 0.4), (u0 * 2.0, 0.4)]
            for loop, uv in zip(f.loops, uvs):
                loop[uv_layer].uv = uv
    if not closed:
        bm.faces.new([rings[0][0], rings[3][0], rings[2][0], rings[1][0]])
        bm.faces.new([rings[0][-1], rings[1][-1], rings[2][-1], rings[3][-1]])

    return _finalize_bm(ctx, name, bm, mat)


def _build_limb_cuff(
    ctx: OutfitContext,
    name: str,
    mat: bpy.types.Material,
    p_start: Vector,
    p_end: Vector,
    r_inner: float,
    thickness: float = 0.011,
    segments: int = 16,
    uv_band: bool = False,
) -> bpy.types.Object:
    """Rounded thick cuff/boot rim/rolled sleeve oriented along arm or leg axis."""
    axis = (p_end - p_start)
    length = axis.length
    if length < 1e-4:
        axis = Vector((0, 0, -1))
    else:
        axis.normalize()
    ref = Vector((0, 1, 0)) if abs(axis.y) < 0.85 else Vector((1, 0, 0))
    u_vec = axis.cross(ref).normalized()
    v_vec = axis.cross(u_vec).normalized()

    bm = bmesh.new()
    r_out = r_inner + thickness
    rings = [[], [], [], []]
    for i in range(segments):
        ang = (2.0 * math.pi * i) / segments
        d = u_vec * math.cos(ang) + v_vec * math.sin(ang)
        rings[0].append(bm.verts.new(p_start + d * r_inner))
        rings[1].append(bm.verts.new(p_start + d * r_out))
        rings[2].append(bm.verts.new(p_end + d * r_out))
        rings[3].append(bm.verts.new(p_end + d * r_inner))

    uv_layer = bm.loops.layers.uv.new("UVMap")
    for i in range(segments):
        j = (i + 1) % segments
        u0, u1 = i / segments, (i + 1) / segments
        for ri in range(4):
            rj = (ri + 1) % 4
            f = bm.faces.new([rings[ri][i], rings[ri][j], rings[rj][j], rings[rj][i]])
            if uv_band:
                uvs = [(u0 * 1.4, 0.0), (u1 * 1.4, 0.0), (u1 * 1.4, 1.0), (u0 * 1.4, 1.0)]
            else:
                uvs = [(u0 * 2.0, 0.0), (u1 * 2.0, 0.0), (u1 * 2.0, 0.6), (u0 * 2.0, 0.6)]
            for loop, uv in zip(f.loops, uvs):
                loop[uv_layer].uv = uv
    return _finalize_bm(ctx, name, bm, mat)


def _build_buckle(ctx: OutfitContext, name: str, mat: bpy.types.Material, z_center: float, w: float, h: float, d: float = 0.014) -> bpy.types.Object:
    _cx, cy, _rx, ry = ctx.slice_ring(z_center, z_tol=0.032, exclude_arms=True)
    co, _, _ = ctx.kd.find(Vector((0.0, cy - ry - 0.04, z_center)))
    bm = bmesh.new()
    m = Matrix.Translation(co + Vector((0.0, -0.018, 0.0))) @ Matrix.Diagonal((w, d, h, 1.0))
    bmesh.ops.create_cube(bm, size=1.0, matrix=m)
    bmesh.ops.bevel(bm, geom=list(bm.edges), offset=0.0025, segments=1, affect="EDGES")
    uv_layer = bm.loops.layers.uv.new("UVMap")
    _apply_box_uv(bm, uv_layer, 8.0)
    return _finalize_bm(ctx, name, bm, mat)


def _build_surface_strap(
    ctx: OutfitContext,
    name: str,
    mat: bpy.types.Material,
    pts_approx: Sequence[Vector],
    half_w: float,
    thickness: float = 0.007,
    surf_offset: float = 0.026,
) -> bpy.types.Object:
    """Thick rectangular strap snapped cleanly onto Body_Base surface via KDTree."""
    bm = bmesh.new()
    snapped: List[Tuple[Vector, Vector]] = []
    for p in pts_approx:
        co, idx, _ = ctx.kd.find(p)
        nrm = ctx.norms_w[idx] if idx < len(ctx.norms_w) else Vector((0, -1, 0))
        snapped.append((co + nrm * surf_offset, nrm))

    rings = []
    for i, (pos, nrm) in enumerate(snapped):
        if i == 0:
            tan = (snapped[1][0] - pos).normalized()
        elif i == len(snapped) - 1:
            tan = (pos - snapped[i - 1][0]).normalized()
        else:
            tan = (snapped[i + 1][0] - snapped[i - 1][0]).normalized()
        side = tan.cross(nrm)
        if side.length < 1e-4:
            side = Vector((1, 0, 0))
        else:
            side.normalize()
        rings.append([
            bm.verts.new(pos - side * half_w),
            bm.verts.new(pos + side * half_w),
            bm.verts.new(pos + side * half_w + nrm * thickness),
            bm.verts.new(pos - side * half_w + nrm * thickness),
        ])
    uv_layer = bm.loops.layers.uv.new("UVMap")
    for i in range(len(rings) - 1):
        v0 = i / max(1, len(rings) - 1)
        v1 = (i + 1) / max(1, len(rings) - 1)
        for k in range(4):
            kn = (k + 1) % 4
            f = bm.faces.new([rings[i][k], rings[i][kn], rings[i + 1][kn], rings[i + 1][k]])
            for loop, uv in zip(f.loops, [(0, v0), (1, v0), (1, v1), (0, v1)]):
                loop[uv_layer].uv = uv
    bm.faces.new([rings[0][3], rings[0][2], rings[0][1], rings[0][0]])
    bm.faces.new([rings[-1][0], rings[-1][1], rings[-1][2], rings[-1][3]])
    return _finalize_bm(ctx, name, bm, mat)


def _build_hanging_ribbon(
    ctx: OutfitContext,
    name: str,
    mat: bpy.types.Material,
    top_pt: Vector,
    drop: float,
    width_top: float,
    width_bot: float,
    out_dir: Vector,
    thickness: float = 0.008,
) -> bpy.types.Object:
    """Hanging sash tail draping outward down the hip/thigh."""
    od = out_dir.normalized()
    side = od.cross(Vector((0, 0, 1)))
    if side.length < 1e-4:
        side = Vector((1, 0, 0))
    else:
        side.normalize()
    bm = bmesh.new()
    rings = []
    steps = 5
    for s in range(steps + 1):
        t = s / steps
        p = top_pt + od * (0.018 * t + 0.012 * t * t) + Vector((0, 0, -drop * t))
        hw = (width_top * (1 - t) + width_bot * t) * 0.5
        rings.append([
            bm.verts.new(p - side * hw),
            bm.verts.new(p + side * hw),
            bm.verts.new(p + side * hw + od * thickness),
            bm.verts.new(p - side * hw + od * thickness),
        ])
    uv_layer = bm.loops.layers.uv.new("UVMap")
    for s in range(steps):
        for k in range(4):
            kn = (k + 1) % 4
            f = bm.faces.new([rings[s][k], rings[s][kn], rings[s + 1][kn], rings[s + 1][k]])
            for loop, uv in zip(f.loops, [(0, s / steps), (1, s / steps), (1, (s + 1) / steps), (0, (s + 1) / steps)]):
                loop[uv_layer].uv = uv
    bm.faces.new([rings[0][3], rings[0][2], rings[0][1], rings[0][0]])
    bm.faces.new([rings[-1][0], rings[-1][1], rings[-1][2], rings[-1][3]])
    return _finalize_bm(ctx, name, bm, mat)


def _build_layered_pauldron(
    ctx: OutfitContext,
    name: str,
    mat_iron: bpy.types.Material,
    mat_brass: bpy.types.Material,
    side_sign: float,
) -> List[bpy.types.Object]:
    """Asymmetric 3-lame dark gunmetal pauldron with small ridge accent on Oren's left shoulder."""
    sh = ctx.bone("leftUpperArm" if side_sign == ctx.left_sign else "rightUpperArm")
    el = ctx.bone("leftLowerArm" if side_sign == ctx.left_sign else "rightLowerArm")
    arm_dir = (el - sh).normalized()
    parts: List[bpy.types.Object] = []

    bm = bmesh.new()
    for li, (r_s, w_s, z_off, d_off) in enumerate([(0.082, 0.082, 0.016, -0.015), (0.078, 0.076, -0.028, 0.042), (0.072, 0.070, -0.068, 0.095)]):
        center = sh + Vector((side_sign * 0.006, 0.0, z_off)) + arm_dir * d_off
        u_segs = 10
        v_segs = 6
        grid = []
        for iv in range(v_segs + 1):
            phi = -math.pi * 0.42 + math.pi * 0.84 * (iv / v_segs)  # front to back arc
            row = []
            for iu in range(u_segs + 1):
                theta = -0.35 + 1.55 * (iu / u_segs)  # top over outside edge
                lx = side_sign * r_s * math.sin(theta)
                ly = w_s * math.sin(phi) * (0.85 + 0.15 * math.cos(theta))
                lz = r_s * 0.72 * math.cos(theta) * math.cos(phi * 0.65)
                row.append(bm.verts.new(center + Vector((lx, ly, lz))))
            grid.append(row)
        for iv in range(v_segs):
            for iu in range(u_segs):
                bm.faces.new([grid[iv][iu], grid[iv + 1][iu], grid[iv + 1][iu + 1], grid[iv][iu + 1]])
    # Small raised ridge spikes on top lame
    for sp_off in (-0.015, 0.022):
        sp_c = sh + Vector((side_sign * (0.055 + sp_off * 0.3), sp_off * 0.5, 0.082 - abs(sp_off) * 0.2))
        bmesh.ops.create_cone(
            bm,
            cap_ends=True,
            cap_tris=True,
            segments=6,
            radius1=0.014,
            radius2=0.002,
            depth=0.036,
            matrix=Matrix.Translation(sp_c) @ Matrix.Rotation(side_sign * -0.45, 4, "Y"),
        )
    uv_layer = bm.loops.layers.uv.new("UVMap")
    _apply_box_uv(bm, uv_layer, 4.0)
    obj = _finalize_bm(ctx, name, bm, mat_iron)
    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    sol = obj.modifiers.new("Sol", "SOLIDIFY")
    sol.thickness = 0.005
    bpy.ops.object.modifier_apply(modifier=sol.name)
    parts.append(obj)

    # Subtle top rim brass accent
    bm_b = bmesh.new()
    m_b = Matrix.Translation(sh + Vector((side_sign * 0.018, 0.0, 0.068))) @ Matrix.Diagonal((0.08, 0.06, 0.012, 1.0))
    bmesh.ops.create_cube(bm_b, size=1.0, matrix=m_b)
    uv_b = bm_b.loops.layers.uv.new("UVMap")
    _apply_box_uv(bm_b, uv_b, 6.0)
    parts.append(_finalize_bm(ctx, f"{name}_brass", bm_b, mat_brass))
    return parts


def _build_trim_strip_vertical(
    ctx: OutfitContext,
    name: str,
    mat: bpy.types.Material,
    z_levels: Sequence[float],
    rx_scales: Sequence[float],
    ry_scales: Sequence[float],
    angle_center: float,
    half_ang: float = 0.085,
) -> bpy.types.Object:
    """Crisp vertical trim band hugging a panel skirt edge (e.g. Selino's Greek-key front lapels)."""
    bm = bmesh.new()
    n_z = len(z_levels)
    rows = []
    for zi, z in enumerate(z_levels):
        _, cy, rx, ry = ctx.slice_ring(z, z_tol=0.045, exclude_arms=True)
        _, cy0, rx0, ry0 = ctx.slice_ring(z_levels[0], z_tol=0.045, exclude_arms=True)
        rx = max(rx, rx0) * rx_scales[zi] + 0.003
        ry = max(ry, ry0) * ry_scales[zi] + 0.003
        cy = cy * 0.4 + cy0 * 0.6
        a0 = angle_center - half_ang
        a1 = angle_center + half_ang
        rows.append([
            bm.verts.new(Vector((rx * math.cos(a0), cy + ry * math.sin(a0), z))),
            bm.verts.new(Vector((rx * math.cos(a1), cy + ry * math.sin(a1), z))),
        ])
    uv_layer = bm.loops.layers.uv.new("UVMap")
    for zi in range(n_z - 1):
        u0 = zi / max(1, n_z - 1) * 2.2
        u1 = (zi + 1) / max(1, n_z - 1) * 2.2
        f = bm.faces.new([rows[zi][0], rows[zi][1], rows[zi + 1][1], rows[zi + 1][0]])
        for loop, uv in zip(f.loops, [(u0, 0.0), (u0, 1.0), (u1, 1.0), (u1, 0.0)]):
            loop[uv_layer].uv = uv
    return _finalize_bm(ctx, name, bm, mat)


# ---------------------------------------------------------------------------
# 1. Mira Kelisan (`mira-coat`) — Teal high-collar coat, ochre lining, midriff cutout
# ---------------------------------------------------------------------------


def build_mira_coat(ctx: OutfitContext) -> List[bpy.types.Object]:
    oid = "mira-coat"
    m_teal = ctx.mat(oid, "coat", "teal_coat", roughness=0.70, metallic=0.04, normal_strength=0.45, sheen_weight=0.10)
    m_lining = ctx.mat(oid, "lining", "ochre_lining", roughness=0.66, metallic=0.08, normal_strength=0.35, sheen_weight=0.08)
    m_ttrim = ctx.mat(oid, "trim", "teal_gold_trim", roughness=0.52, metallic=0.32, normal_strength=0.50, sheen_weight=0.06)
    m_bodice = ctx.mat(oid, "bodice", "laced_bodice", roughness=0.54, metallic=0.14, normal_strength=0.55, sheen_weight=0.0)
    m_leather = ctx.mat(oid, "leather", "brown_leather", roughness=0.50, metallic=0.08, normal_strength=0.55, sheen_weight=0.0)
    m_brass = ctx.mat(oid, "brass", "brass", roughness=0.28, metallic=0.90, normal_strength=0.30, sheen_weight=0.0)
    m_pants = ctx.mat(oid, "pants", "charcoal_trousers", roughness=0.84, metallic=0.02, normal_strength=0.42, sheen_weight=0.06)

    z_hips = ctx.bone("hips").z
    z_spine = ctx.bone("spine").z
    z_chest = ctx.bone("chest").z
    z_u_chest = ctx.bone("upperChest").z
    z_neck = ctx.bone("neck").z
    z_knee = ctx.bone("leftLowerLeg").z
    z_ankle = ctx.bone("leftFoot").z
    z_sh = ctx.bone("leftUpperArm").z
    parts: List[bpy.types.Object] = []

    # Dark charcoal-brown fitted trousers (hips -> ankle)
    p = _extract_body_shell(
        ctx, f"{oid}_pants", m_pants,
        lambda vi, c: (ctx.arm_w[vi] < 0.25) and (z_ankle - 0.02 <= c.z <= z_hips + 0.03),
        offset=0.012, max_verts=320,
    )
    if p: parts.append(p)

    # Dark brown laced/clasped bodice (fills chest cleanly between coat lapels; leaves midriff exposed above belt!)
    z_chest_hi = z_sh + 0.045
    z_bod_lo = z_spine + 0.052
    z_bod_hi = z_chest_hi
    b = _extract_body_shell(
        ctx, f"{oid}_bodice", m_bodice,
        lambda vi, c: (ctx.arm_w[vi] < 0.45) and (z_bod_lo <= c.z <= z_bod_hi) and (c.y < 0.03) and (abs(c.x) < 0.125) and not (c.z > z_sh - 0.015 and abs(c.x) < 0.048),
        offset=0.015, uv_scale=4.0, max_verts=200,
    )
    if b: parts.append(b)

    # Teal open-front coat upper body (extends back cleanly down to hips -> ZERO lower-back sliver!)
    coat_top = _extract_body_shell(
        ctx, f"{oid}_coat_top", m_teal,
        lambda vi, c: (ctx.arm_w[vi] < 0.60) and ((z_hips - 0.005 if c.y >= -0.02 else z_spine + 0.01) <= c.z <= z_neck + 0.015) and not (c.y < -0.02 and abs(c.x) < (0.072 if c.z < z_sh else 0.046)),
        offset=0.022, max_verts=340, solidify_rim=False,
    )
    if coat_top: parts.append(coat_top)

    # 3/4 rolled sleeves (overlap shoulders cleanly, leave lower forearms bare!)
    for side_lbl in ("left", "right"):
        sh = ctx.bone(f"{side_lbl}UpperArm")
        el = ctx.bone(f"{side_lbl}LowerArm")
        wr = ctx.bone(f"{side_lbl}Hand")
        cuff_p = el.lerp(wr, 0.36)
        arm_d = (wr - sh).normalized()
        s_len = (cuff_p - sh).dot(arm_d)
        sl = _extract_body_shell(
            ctx, f"{oid}_sleeve_{side_lbl}", m_teal,
            lambda vi, c, sh=sh, arm_d=arm_d, s_len=s_len, sgn=(1 if side_lbl == "left" else -1): (
                ctx.arm_w[vi] >= 0.08 and (c.x * ctx.left_sign * sgn > 0.02) and (-0.065 <= (c - sh).dot(arm_d) <= s_len)
            ),
            offset=0.020, max_verts=150,
        )
        if sl: parts.append(sl)
        parts.append(_build_limb_cuff(ctx, f"{oid}_cuff_{side_lbl}", m_ttrim, cuff_p - arm_d * 0.038, cuff_p + arm_d * 0.010, 0.046, 0.013, 12, uv_band=True))

        # Fingerless dark brown gloves (wrist -> palm base)
        g_start = el.lerp(wr, 0.78)
        g_end = wr + (wr - el).normalized() * 0.055
        gl = _extract_body_shell(
            ctx, f"{oid}_glove_{side_lbl}", m_leather,
            lambda vi, c, gs=g_start, ge=g_end, wd=(wr - el).normalized(), sgn=(1 if side_lbl == "left" else -1): (
                ctx.arm_w[vi] >= 0.45 and (c.x * ctx.left_sign * sgn > 0.1) and (-0.01 <= (c - gs).dot(wd) <= (ge - gs).length)
            ),
            offset=0.012, max_verts=80,
        )
        if gl: parts.append(gl)

    # High mandarin teal collar + gold rim hugging neck base (NOT jaw!)
    ny = ctx.bone("neck").y
    parts.append(_build_body_collar_or_belt(ctx, f"{oid}_collar", m_teal, z_neck + 0.012, 0.052, 0.008, angle_start=-math.pi * 0.36, angle_end=math.pi * 1.36, segments=18, closed=False, thickness=0.010, fixed_rx=0.064, fixed_ry=0.066, fixed_cy=ny))
    parts.append(_build_body_collar_or_belt(ctx, f"{oid}_collar_trim", m_ttrim, z_neck + 0.036, 0.012, 0.009, angle_start=-math.pi * 0.36, angle_end=math.pi * 1.36, segments=18, closed=False, thickness=0.011, uv_band=True, fixed_rx=0.065, fixed_ry=0.067, fixed_cy=ny))

    # Open-front flared mid-calf coat skirt (wider top ring -> ZERO rear trouser bleed!)
    z_skirt = [z_hips + 0.060, z_hips - 0.08, (z_hips + z_knee) * 0.52, z_knee + 0.02, z_knee - 0.10]
    rx_s = [1.14, 1.24, 1.34, 1.44, 1.56]
    ry_s = [1.18, 1.24, 1.30, 1.36, 1.46]
    # Right wing (front-open to back-split) & Left wing
    for side_lbl, a0, a1 in [("r", -math.pi * 0.28, math.pi * 0.47), ("l", math.pi * 0.53, math.pi * 1.28)]:
        hem_fn = lambda t: -0.055 * (1.0 - abs(t - 0.35) * 1.4)
        parts.append(_build_panel_skirt(ctx, f"{oid}_skirt_{side_lbl}", m_teal, z_skirt, rx_s, ry_s, angle_start=a0, angle_end=a1, segments=12, hem_point_fn=hem_fn))
        parts.append(_build_panel_skirt(ctx, f"{oid}_lining_{side_lbl}", m_lining, z_skirt, [x * 0.97 for x in rx_s], [y * 0.97 for y in ry_s], angle_start=a0, angle_end=a1, segments=10, hem_point_fn=hem_fn))
        # Gold edge hem band
        parts.append(_build_panel_skirt(ctx, f"{oid}_hem_{side_lbl}", m_ttrim, [z_skirt[-2], z_skirt[-1]], [rx_s[-2] * 1.01, rx_s[-1] * 1.01], [ry_s[-2] * 1.01, ry_s[-1] * 1.01], angle_start=a0, angle_end=a1, segments=10, uv_band_mode=True))

    # Waist belt & brass rectangular buckle hugging waist cleanly (NO wide hip hula-hoop!)
    z_belt = z_hips + 0.048
    _cx_b, cy_b, rx_b, ry_b = ctx.slice_ring(z_belt, z_tol=0.032, exclude_arms=True)
    parts.append(_build_body_collar_or_belt(ctx, f"{oid}_belt", m_leather, z_belt, 0.038, 0.014, segments=22, thickness=0.010, fixed_rx=rx_b * 0.92, fixed_ry=ry_b * 0.98, fixed_cy=cy_b))
    parts.append(_build_buckle(ctx, f"{oid}_buckle", m_brass, z_belt, 0.048, 0.038, 0.015))

    # Dark brown laced mid-calf boots + cuffs + soles
    for side_lbl in ("left", "right"):
        knee_p = ctx.bone(f"{side_lbl}LowerLeg")
        ank_p = ctx.bone(f"{side_lbl}Foot")
        z_boot_top = ank_p.z + (knee_p.z - ank_p.z) * 0.78
        bt = _extract_body_shell(
            ctx, f"{oid}_boot_{side_lbl}", m_leather,
            lambda vi, c, zbt=z_boot_top, sgn=(1 if side_lbl == "left" else -1): (
                ctx.leg_w[vi] >= 0.25 and (c.x * ctx.left_sign * sgn > 0.0) and (c.z <= zbt)
            ),
            offset=0.022, max_verts=160,
        )
        if bt: parts.append(bt)
        parts.append(_build_limb_cuff(ctx, f"{oid}_bootcuff_{side_lbl}", m_leather, Vector((ank_p.x, ank_p.y, z_boot_top - 0.052)), Vector((ank_p.x, ank_p.y, z_boot_top + 0.010)), 0.068, 0.014, 14))

    return parts


# ---------------------------------------------------------------------------
# 2. Oren Vandark (`oren-brigandine`) — Charcoal studded brigandine, crimson scarf & sash, LEFT pauldron
# ---------------------------------------------------------------------------


def build_oren_brigandine(ctx: OutfitContext) -> List[bpy.types.Object]:
    oid = "oren-brigandine"
    m_brig = ctx.mat(oid, "brigandine", "charcoal_studded", roughness=0.52, metallic=0.22, normal_strength=0.72, sheen_weight=0.0)
    m_crimson = ctx.mat(oid, "scarf", "crimson_cloth", roughness=0.78, metallic=0.02, normal_strength=0.55, sheen_weight=0.10)
    m_iron = ctx.mat(oid, "pauldron", "gunmetal", roughness=0.32, metallic=0.88, normal_strength=0.45, sheen_weight=0.0)
    m_brass = ctx.mat(oid, "brass", "brass", roughness=0.28, metallic=0.90, normal_strength=0.30, sheen_weight=0.0)
    m_leather = ctx.mat(oid, "leather", "dark_leather", roughness=0.48, metallic=0.08, normal_strength=0.55, sheen_weight=0.0)
    m_pants = ctx.mat(oid, "pants", "charcoal_trousers", roughness=0.84, metallic=0.02, normal_strength=0.42, sheen_weight=0.06)

    z_hips = ctx.bone("hips").z
    z_u_chest = ctx.bone("upperChest").z
    z_neck = ctx.bone("neck").z
    z_knee = ctx.bone("leftLowerLeg").z
    parts: List[bpy.types.Object] = []

    # Torso brigandine shell (covers full upper chest & shoulders!)
    t = _extract_body_shell(
        ctx, f"{oid}_torso", m_brig,
        lambda vi, c: (ctx.arm_w[vi] < 0.55) and (z_hips - 0.01 <= c.z <= z_neck + 0.025),
        offset=0.018, uv_scale=2.8, max_verts=340,
    )
    if t: parts.append(t)

    # Full sleeves + dark leather bracers/gloves (overlap shoulders cleanly!)
    for side_lbl in ("left", "right"):
        sh = ctx.bone(f"{side_lbl}UpperArm")
        el = ctx.bone(f"{side_lbl}LowerArm")
        wr = ctx.bone(f"{side_lbl}Hand")
        sl = _extract_body_shell(
            ctx, f"{oid}_sleeve_{side_lbl}", m_pants,
            lambda vi, c, sh=sh, el=el, wd=(el - sh).normalized(), sgn=(1 if side_lbl == "left" else -1): (
                ctx.arm_w[vi] >= 0.08 and (c.x * ctx.left_sign * sgn > 0.02) and (-0.065 <= (c - sh).dot(wd) <= (el - sh).length + 0.015)
            ),
            offset=0.018, max_verts=140,
        )
        if sl: parts.append(sl)
        # Forearm bracer + full glove
        br = _extract_body_shell(
            ctx, f"{oid}_bracer_{side_lbl}", m_leather,
            lambda vi, c, el=el, sgn=(1 if side_lbl == "left" else -1): (
                ctx.arm_w[vi] >= 0.30 and (c.x * ctx.left_sign * sgn > 0.05) and ((c - el).dot((ctx.bone(f"{side_lbl}Hand") - el).normalized()) >= -0.02)
            ),
            offset=0.015, max_verts=150,
        )
        if br: parts.append(br)

    # Mid-thigh split studded brigandine coat skirt (central front split & rear split)
    z_skirt = [z_hips + 0.02, z_hips - 0.10, (z_hips + z_knee) * 0.56, z_knee + 0.06]
    rx_s = [1.08, 1.14, 1.20, 1.26]
    ry_s = [1.10, 1.14, 1.18, 1.22]
    for side_lbl, a0, a1 in [("r", -math.pi * 0.44, math.pi * 0.45), ("l", math.pi * 0.55, math.pi * 1.44)]:
        parts.append(_build_panel_skirt(ctx, f"{oid}_skirt_{side_lbl}", m_brig, z_skirt, rx_s, ry_s, angle_start=a0, angle_end=a1, segments=12))

    # Trousers (hips -> ankle)
    pa = _extract_body_shell(
        ctx, f"{oid}_pants", m_pants,
        lambda vi, c: (ctx.arm_w[vi] < 0.25) and (ctx.bone("leftFoot").z - 0.02 <= c.z <= z_hips + 0.02),
        offset=0.015, max_verts=260,
    )
    if pa: parts.append(pa)

    # Dark armored shin-guard boots
    for side_lbl in ("left", "right"):
        knee_p = ctx.bone(f"{side_lbl}LowerLeg")
        ank_p = ctx.bone(f"{side_lbl}Foot")
        z_bt = knee_p.z - 0.01
        bt = _extract_body_shell(
            ctx, f"{oid}_boot_{side_lbl}", m_leather,
            lambda vi, c, zbt=z_bt, sgn=(1 if side_lbl == "left" else -1): (
                ctx.leg_w[vi] >= 0.25 and (c.x * ctx.left_sign * sgn > 0.0) and (c.z <= zbt)
            ),
            offset=0.022, max_verts=150,
        )
        if bt: parts.append(bt)
        parts.append(_build_limb_cuff(ctx, f"{oid}_shinguard_{side_lbl}", m_iron, Vector((ank_p.x, ank_p.y, z_bt - 0.042)), Vector((ank_p.x, ank_p.y, z_bt + 0.005)), 0.058, 0.010, 12))

    # Multi-fold wrapped dark crimson cowl neck scarf (fixed neck-base ellipse!)
    ny = ctx.bone("neck").y
    parts.append(_build_body_collar_or_belt(ctx, f"{oid}_scarf_lo", m_crimson, z_neck + 0.008, 0.052, 0.014, segments=22, thickness=0.024, fixed_rx=0.078, fixed_ry=0.080, fixed_cy=ny))
    parts.append(_build_body_collar_or_belt(ctx, f"{oid}_scarf_hi", m_crimson, z_neck + 0.038, 0.036, 0.010, segments=22, thickness=0.018, fixed_rx=0.072, fixed_ry=0.074, fixed_cy=ny))

    # Asymmetric LEFT-shoulder ONLY layered gunmetal pauldron!
    parts.extend(_build_layered_pauldron(ctx, f"{oid}_pauldron_l", m_iron, m_brass, ctx.left_sign))

    # Chest leather cross-strap (right shoulder -> left hip!)
    sh_r = ctx.bone("rightUpperArm")
    z_sh_o = sh_r.z
    z_waist = z_hips + 0.06
    strap_pts = [
        Vector((sh_r.x * 0.55, -0.10, z_sh_o + 0.08)),
        Vector((sh_r.x * 0.20, -0.14, z_sh_o - 0.02)),
        Vector((-sh_r.x * 0.14, -0.14, z_u_chest + 0.04)),
        Vector((-sh_r.x * 0.38, -0.12, z_waist + 0.02)),
    ]
    parts.append(_build_surface_strap(ctx, f"{oid}_xstrap", m_leather, strap_pts, half_w=0.020, thickness=0.010, surf_offset=0.028))

    # Crimson waist sash + hanging left-hip tail + dark buckled leather belt cleanly OUTSIDE sash
    parts.append(_build_body_collar_or_belt(ctx, f"{oid}_sash", m_crimson, z_hips + 0.042, 0.068, 0.018, segments=22, thickness=0.010))
    parts.append(_build_body_collar_or_belt(ctx, f"{oid}_belt", m_leather, z_hips + 0.042, 0.032, 0.028, segments=22, thickness=0.010))
    parts.append(_build_buckle(ctx, f"{oid}_buckle", m_iron, z_hips + 0.042, 0.056, 0.042, 0.018))
    _cx, cy_b, rx_b, _ry_b = ctx.slice_ring(z_hips + 0.042, exclude_arms=True)
    parts.append(_build_hanging_ribbon(
        ctx, f"{oid}_sash_tail", m_crimson,
        Vector((ctx.left_sign * rx_b * 0.96, cy_b - 0.055, z_hips + 0.025)),
        drop=0.22, width_top=0.062, width_bot=0.088, out_dir=Vector((ctx.left_sign * 0.72, -0.68, 0.0)),
    ))

    return parts


# ---------------------------------------------------------------------------
# 3. Brenna Steelsong (`brenna-cuirass`) — Burgundy quilted short sleeves (tattoos visible!),
#    forged iron cuirass w/ stepped brass trim, split tassets, baggy trousers, cuffed boots
# ---------------------------------------------------------------------------


def build_brenna_cuirass(ctx: OutfitContext) -> List[bpy.types.Object]:
    oid = "brenna-cuirass"
    m_quilt = ctx.mat(oid, "tunic", "burgundy_quilted", roughness=0.76, metallic=0.02, normal_strength=0.78, sheen_weight=0.08)
    m_step = ctx.mat(oid, "trim", "stepped_trim", roughness=0.52, metallic=0.38, normal_strength=0.55, sheen_weight=0.04)
    m_iron = ctx.mat(oid, "cuirass", "forged_iron", roughness=0.36, metallic=0.86, normal_strength=0.55, sheen_weight=0.0)
    m_brass = ctx.mat(oid, "brass", "brass", roughness=0.28, metallic=0.90, normal_strength=0.32, sheen_weight=0.0)
    m_leather = ctx.mat(oid, "leather", "brown_leather", roughness=0.50, metallic=0.08, normal_strength=0.55, sheen_weight=0.0)
    m_pants = ctx.mat(oid, "pants", "charcoal_trousers", roughness=0.84, metallic=0.02, normal_strength=0.42, sheen_weight=0.06)

    z_hips = ctx.bone("hips").z
    z_spine = ctx.bone("spine").z
    z_u_chest = ctx.bone("upperChest").z
    z_neck = ctx.bone("neck").z
    z_knee = ctx.bone("leftLowerLeg").z
    parts: List[bpy.types.Object] = []

    # Burgundy diamond-quilted tunic torso (full shoulders, keeps neck cleanly exposed for neck rune tattoos!)
    tu = _extract_body_shell(
        ctx, f"{oid}_tunic", m_quilt,
        lambda vi, c: (ctx.arm_w[vi] < 0.55) and (z_hips - 0.01 <= c.z <= z_neck - 0.008),
        offset=0.016, uv_scale=3.2, max_verts=320,
    )
    if tu: parts.append(tu)

    # Rolled short sleeves ending cleanly at 42% of upper arm -> lower biceps & forearm tattoos 100% VISIBLE!
    for side_lbl in ("left", "right"):
        sh = ctx.bone(f"{side_lbl}UpperArm")
        el = ctx.bone(f"{side_lbl}LowerArm")
        arm_d = (el - sh).normalized()
        s_end = (el - sh).length * 0.42
        cuff_p = sh + arm_d * s_end
        sl = _extract_body_shell(
            ctx, f"{oid}_sleeve_{side_lbl}", m_quilt,
            lambda vi, c, sh=sh, arm_d=arm_d, s_end=s_end, sgn=(1 if side_lbl == "left" else -1): (
                ctx.arm_w[vi] >= 0.08 and (c.x * ctx.left_sign * sgn > 0.02) and (-0.065 <= (c - sh).dot(arm_d) <= s_end)
            ),
            offset=0.018, uv_scale=3.8, max_verts=120,
        )
        if sl: parts.append(sl)
        parts.append(_build_limb_cuff(ctx, f"{oid}_rollcuff_{side_lbl}", m_quilt, cuff_p - arm_d * 0.032, cuff_p + arm_d * 0.016, 0.056, 0.018, 14))

    # Dark forged iron chest & back cuirass + stepped brass trim bands (anchored to shoulder bone height!)
    z_sh_b = ctx.bone("leftUpperArm").z
    cu_lo = z_u_chest + 0.015
    cu_hi = z_sh_b + 0.045
    cu = _extract_body_shell(
        ctx, f"{oid}_cuirass", m_iron,
        lambda vi, c: (ctx.arm_w[vi] < 0.45) and (cu_lo <= c.z <= cu_hi) and (abs(c.x) < 0.155),
        offset=0.030, uv_scale=3.5, max_verts=260, solidify_rim=False,
    )
    if cu: parts.append(cu)
    parts.append(_build_body_collar_or_belt(ctx, f"{oid}_cuirass_bot_trim", m_brass, cu_lo + 0.008, 0.018, 0.030, segments=22, thickness=0.011))
    parts.append(_build_body_collar_or_belt(ctx, f"{oid}_cuirass_top_trim", m_brass, cu_hi - 0.006, 0.016, 0.030, angle_start=-math.pi * 0.78, angle_end=-math.pi * 0.22, segments=10, closed=False, thickness=0.011))

    # Wide brown leather shoulder straps linking front & back cuirass over the shoulders
    for side_s in (-1.0, 1.0):
        sh = ctx.bone("leftUpperArm" if side_s == ctx.left_sign else "rightUpperArm")
        s_pts = [
            Vector((side_s * 0.095, -0.11, cu_hi - 0.02)),
            Vector((side_s * 0.105, -0.05, z_sh_b + 0.09)),
            Vector((side_s * 0.105, 0.03, z_sh_b + 0.09)),
            Vector((side_s * 0.095, 0.095, cu_hi - 0.02)),
        ]
        parts.append(_build_surface_strap(ctx, f"{oid}_strap_{'l' if side_s == ctx.left_sign else 'r'}", m_leather, s_pts, half_w=0.022, thickness=0.009, surf_offset=0.032))

    # Split front & back burgundy diamond-quilted tassets w/ angled pointed hems & stepped gold trim!
    z_tas = [z_hips + 0.042, z_hips - 0.10, (z_hips + z_knee) * 0.56]
    rx_t = [1.20, 1.26, 1.34]
    ry_t = [1.28, 1.32, 1.34]
    hem_pt = lambda t: -0.068 * (1.0 - abs(t - 0.5) * 2.0)
    # Front panel + back panel
    for lbl, a0, a1 in [("front", -math.pi * 0.80, -math.pi * 0.20), ("back_r", math.pi * 0.16, math.pi * 0.46), ("back_l", math.pi * 0.54, math.pi * 0.84)]:
        parts.append(_build_panel_skirt(ctx, f"{oid}_tasset_{lbl}", m_quilt, z_tas, rx_t, ry_t, angle_start=a0, angle_end=a1, segments=10, hem_point_fn=hem_pt))
        parts.append(_build_panel_skirt(ctx, f"{oid}_tasset_trim_{lbl}", m_step, [z_tas[-2], z_tas[-1]], [rx_t[-2] * 1.02, rx_t[-1] * 1.02], [ry_t[-2] * 1.02, ry_t[-1] * 1.02], angle_start=a0, angle_end=a1, segments=10, uv_band_mode=True))

    # Wide brown leather waist belt + heavy square brass buckle
    parts.append(_build_body_collar_or_belt(ctx, f"{oid}_belt", m_leather, z_hips + 0.045, 0.056, 0.017, segments=22, thickness=0.014))
    parts.append(_build_buckle(ctx, f"{oid}_buckle", m_brass, z_hips + 0.045, 0.068, 0.060, 0.020))

    # Dark charcoal baggy tucked trousers
    pa = _extract_body_shell(
        ctx, f"{oid}_pants", m_pants,
        lambda vi, c: (ctx.arm_w[vi] < 0.25) and (ctx.bone("leftFoot").z - 0.01 <= c.z <= z_hips + 0.03),
        offset=0.020, max_verts=260,
    )
    if pa: parts.append(pa)

    # Heavy cuffed dwarven boots w/ stepped brass trim bands
    for side_lbl in ("left", "right"):
        knee_p = ctx.bone(f"{side_lbl}LowerLeg")
        ank_p = ctx.bone(f"{side_lbl}Foot")
        z_bt = ank_p.z + (knee_p.z - ank_p.z) * 0.62
        bt = _extract_body_shell(
            ctx, f"{oid}_boot_{side_lbl}", m_leather,
            lambda vi, c, zbt=z_bt, sgn=(1 if side_lbl == "left" else -1): (
                ctx.leg_w[vi] >= 0.25 and (c.x * ctx.left_sign * sgn > 0.0) and (c.z <= zbt)
            ),
            offset=0.025, max_verts=150,
        )
        if bt: parts.append(bt)
        parts.append(_build_limb_cuff(ctx, f"{oid}_bootcuff_{side_lbl}", m_step, Vector((ank_p.x, ank_p.y, z_bt - 0.058)), Vector((ank_p.x, ank_p.y, z_bt + 0.012)), 0.074, 0.018, 14, uv_band=True))

    return parts


# ---------------------------------------------------------------------------
# 4. Selino Drae (`selino-diplomat`) — Deep plum split-back coat w/ gold Greek-key border,
#    cream open-V inner tunic, olive waist sash, dark trousers, cuffed boots
# ---------------------------------------------------------------------------


def build_selino_diplomat(ctx: OutfitContext) -> List[bpy.types.Object]:
    oid = "selino-diplomat"
    m_plum = ctx.mat(oid, "coat", "plum_coat", roughness=0.72, metallic=0.04, normal_strength=0.45, sheen_weight=0.10)
    m_greek = ctx.mat(oid, "greekkey", "greek_key_trim", roughness=0.46, metallic=0.42, normal_strength=0.55, sheen_weight=0.05)
    m_cream = ctx.mat(oid, "tunic", "cream_tunic", roughness=0.82, metallic=0.02, normal_strength=0.42, sheen_weight=0.08)
    m_olive = ctx.mat(oid, "sash", "olive_sash", roughness=0.78, metallic=0.02, normal_strength=0.50, sheen_weight=0.08)
    m_pants = ctx.mat(oid, "pants", "charcoal_trousers", roughness=0.84, metallic=0.02, normal_strength=0.42, sheen_weight=0.06)
    m_leather = ctx.mat(oid, "boots", "brown_leather", roughness=0.50, metallic=0.08, normal_strength=0.55, sheen_weight=0.0)

    z_hips = ctx.bone("hips").z
    z_spine = ctx.bone("spine").z
    z_u_chest = ctx.bone("upperChest").z
    z_neck = ctx.bone("neck").z
    z_knee = ctx.bone("leftLowerLeg").z
    z_ank = ctx.bone("leftFoot").z
    parts: List[bpy.types.Object] = []

    # Warm cream/ivory open-V inner tunic — FRONT PANEL ONLY so it never pokes through the plum coat back!
    z_sh_s = ctx.bone("leftUpperArm").z
    tu = _extract_body_shell(
        ctx, f"{oid}_inner_tunic", m_cream,
        lambda vi, c: (ctx.arm_w[vi] < 0.45) and (z_hips - 0.02 <= c.z <= z_neck + 0.005) and (c.y < 0.00) and (abs(c.x) < 0.115) and not (c.z > z_sh_s - 0.05 and abs(c.x) < 0.044),
        offset=0.025, max_verts=200,
    )
    if tu: parts.append(tu)
    z_tun = [z_hips + 0.01, (z_hips + z_knee) * 0.62]
    parts.append(_build_panel_skirt(ctx, f"{oid}_tunic_skirt", m_cream, z_tun, [1.12, 1.20], [1.14, 1.20], angle_start=-math.pi * 0.85, angle_end=-math.pi * 0.15, segments=10))

    # Deep plum open-front diplomat coat upper body + full sleeves + Greek-key cuffs (generous offset for orc/muscle morphs!)
    ct = _extract_body_shell(
        ctx, f"{oid}_coat_top", m_plum,
        lambda vi, c: (ctx.arm_w[vi] < 0.55) and (z_hips - 0.01 <= c.z <= z_neck + 0.020) and not (c.y < -0.02 and abs(c.x) < 0.068),
        offset=0.036, max_verts=320, solidify_rim=False,
    )
    if ct: parts.append(ct)
    for side_lbl in ("left", "right"):
        sh = ctx.bone(f"{side_lbl}UpperArm")
        el = ctx.bone(f"{side_lbl}LowerArm")
        wr = ctx.bone(f"{side_lbl}Hand")
        arm_d = (wr - sh).normalized()
        sl = _extract_body_shell(
            ctx, f"{oid}_sleeve_{side_lbl}", m_plum,
            lambda vi, c, sh=sh, wr=wr, arm_d=arm_d, sgn=(1 if side_lbl == "left" else -1): (
                ctx.arm_w[vi] >= 0.08 and (c.x * ctx.left_sign * sgn > 0.02) and (-0.065 <= (c - sh).dot(arm_d) <= (wr - sh).dot(arm_d) - 0.01)
            ),
            offset=0.038, max_verts=160,
        )
        if sl: parts.append(sl)
        parts.append(_build_limb_cuff(ctx, f"{oid}_cuff_{side_lbl}", m_greek, wr - (wr - el).normalized() * 0.068, wr - (wr - el).normalized() * 0.010, 0.048, 0.014, 14, uv_band=True))

    # Tall open collar lined with Greek-key gold trim hugging neck base (NOT jaw!)
    ny = ctx.bone("neck").y
    parts.append(_build_body_collar_or_belt(ctx, f"{oid}_collar", m_plum, z_neck + 0.016, 0.056, 0.014, angle_start=-math.pi * 0.34, angle_end=math.pi * 1.34, segments=20, closed=False, thickness=0.010, fixed_rx=0.072, fixed_ry=0.074, fixed_cy=ny))
    parts.append(_build_body_collar_or_belt(ctx, f"{oid}_collar_gk", m_greek, z_neck + 0.022, 0.032, 0.019, angle_start=-math.pi * 0.34, angle_end=math.pi * 1.34, segments=20, closed=False, thickness=0.008, uv_band=True, fixed_rx=0.074, fixed_ry=0.076, fixed_cy=ny))

    # Long split-back mid-shin diplomat coat skirt with bold Greek-key border hem & front lapels!
    z_skirt = [z_hips + 0.058, z_hips - 0.12, (z_hips + z_knee) * 0.50, z_knee + 0.02, z_knee - 0.16]
    rx_s = [1.18, 1.26, 1.34, 1.42, 1.50]
    ry_s = [1.22, 1.26, 1.32, 1.38, 1.44]
    for side_lbl, a0, a1, lapel_ang in [("r", -math.pi * 0.34, math.pi * 0.47, -math.pi * 0.34), ("l", math.pi * 0.53, math.pi * 1.34, math.pi * 1.34)]:
        parts.append(_build_panel_skirt(ctx, f"{oid}_skirt_{side_lbl}", m_plum, z_skirt, rx_s, ry_s, angle_start=a0, angle_end=a1, segments=12))
        parts.append(_build_panel_skirt(ctx, f"{oid}_hem_gk_{side_lbl}", m_greek, [z_skirt[-2] - 0.08, z_skirt[-1]], [rx_s[-2] * 1.015, rx_s[-1] * 1.015], [ry_s[-2] * 1.015, ry_s[-1] * 1.015], angle_start=a0, angle_end=a1, segments=12, uv_band_mode=True))
        parts.append(_build_trim_strip_vertical(ctx, f"{oid}_lapel_gk_{side_lbl}", m_greek, z_skirt, rx_s, ry_s, lapel_ang, half_ang=0.068))

    # Muted olive-green wrapped waist sash + hanging front ends + matching plum rear belt band
    parts.append(_build_body_collar_or_belt(ctx, f"{oid}_sash_olive", m_olive, z_hips + 0.048, 0.072, 0.015, angle_start=-math.pi * 0.85, angle_end=-math.pi * 0.15, segments=14, closed=False, thickness=0.014))
    parts.append(_build_body_collar_or_belt(ctx, f"{oid}_belt_back", m_plum, z_hips + 0.048, 0.048, 0.018, angle_start=-math.pi * 0.25, angle_end=math.pi * 1.25, segments=16, closed=False, thickness=0.014))
    _cx, cy_s, _rx_s, ry_s_b = ctx.slice_ring(z_hips + 0.048, exclude_arms=True)
    for tx, drop in [(-0.042, 0.28), (0.018, 0.24)]:
        parts.append(_build_hanging_ribbon(
            ctx, f"{oid}_sash_end_{'l' if tx < 0 else 'r'}", m_olive,
            Vector((tx, cy_s - ry_s_b - 0.018, z_hips + 0.025)),
            drop=drop, width_top=0.056, width_bot=0.072, out_dir=Vector((tx * 0.5, -1.0, 0.0)),
        ))

    # Dark charcoal-brown loose trousers + dark brown cuffed mid-calf boots
    pa = _extract_body_shell(
        ctx, f"{oid}_pants", m_pants,
        lambda vi, c: (ctx.arm_w[vi] < 0.25) and (z_ank - 0.02 <= c.z <= z_hips + 0.02),
        offset=0.018, max_verts=260,
    )
    if pa: parts.append(pa)
    for side_lbl in ("left", "right"):
        knee_p = ctx.bone(f"{side_lbl}LowerLeg")
        ank_p = ctx.bone(f"{side_lbl}Foot")
        z_bt = ank_p.z + (knee_p.z - ank_p.z) * 0.68
        bt = _extract_body_shell(
            ctx, f"{oid}_boot_{side_lbl}", m_leather,
            lambda vi, c, zbt=z_bt, sgn=(1 if side_lbl == "left" else -1): (
                ctx.leg_w[vi] >= 0.25 and (c.x * ctx.left_sign * sgn > 0.0) and (c.z <= zbt)
            ),
            offset=0.024, max_verts=140,
        )
        if bt: parts.append(bt)
        parts.append(_build_limb_cuff(ctx, f"{oid}_bootcuff_{side_lbl}", m_leather, Vector((ank_p.x, ank_p.y, z_bt - 0.050)), Vector((ank_p.x, ank_p.y, z_bt + 0.010)), 0.072, 0.016, 14))

    return parts


def _ensure_clearance_above_body(ctx: OutfitContext, obj: bpy.types.Object, min_clear: float = 0.012) -> None:
    """Guarantee zero skin poke-through after decimation by pushing close vertices along Body_Base normal."""
    mw = obj.matrix_world
    mw_inv = mw.inverted()
    pushed = 0
    for v in obj.data.vertices:
        p = mw @ v.co
        co, idx, _dist = ctx.kd.find(p)
        nrm = ctx.norms_w[idx]
        signed = (p - co).dot(nrm)
        if -0.04 < signed < min_clear:
            v.co = mw_inv @ (co + nrm * min_clear)
            pushed += 1
    if pushed:
        obj.data.update()


def build_terra_cona_outfit(
    outfit_id: str,
    rig: bpy.types.Object,
    body: bpy.types.Object,
    tex_sets: Dict[str, Dict[str, str]],
    make_garment_mat_fn: Callable,
    join_meshes_fn: Callable,
) -> bpy.types.Object:
    ctx = OutfitContext(rig, body, tex_sets, make_garment_mat_fn)
    if outfit_id == "mira-coat":
        parts = build_mira_coat(ctx)
    elif outfit_id == "oren-brigandine":
        parts = build_oren_brigandine(ctx)
    elif outfit_id == "brenna-cuirass":
        parts = build_brenna_cuirass(ctx)
    elif outfit_id == "selino-diplomat":
        parts = build_selino_diplomat(ctx)
    else:
        raise ValueError(f"Unknown Terra Cona outfit_id: {outfit_id!r}")
    if not parts:
        raise RuntimeError(f"Built zero mesh parts for Terra Cona outfit {outfit_id!r}")
    joined = join_meshes_fn(parts, f"Outfit_{outfit_id}")
    # Keep total outfit mesh compact (~1,080 verts in Blender -> <= 700 KiB post-Meshopt with 53-60 morphs!)
    # Per-layer clearance already ran before join; only enforce a soft global skin floor here.
    target_v = 960
    if len(joined.data.vertices) > target_v:
        bpy.ops.object.select_all(action="DESELECT")
        joined.select_set(True)
        bpy.context.view_layer.objects.active = joined
        mod = joined.modifiers.new("TC_Budget_Decimate", "DECIMATE")
        mod.ratio = max(0.25, float(target_v) / float(len(joined.data.vertices)))
        bpy.ops.object.modifier_apply(modifier=mod.name)
    _ensure_clearance_above_body(ctx, joined, min_clear=0.015)
    return joined
