#!/usr/bin/env python3
"""
fit_modular_garment.py — CC-11 Reusable Single-Piece Modular Garment & Hair Fit Pipeline.
Replaces full-body RGB slicing (`segment_meshy_hero`) completely.

Inputs: isolated hollow Meshy-7.5 single-piece GLBs (0 new Meshy calls).
Outputs: Meshopt-ready glTF 2.0 GLBs skinned to the canonical 55-bone SagaTree Master VRM
(`feminine`, `masculine`, `neutral`) with:
  - exact Master A-pose alignment (zero twisted shoulders/elbows/wrists, soles at z=0.000m)
  - closed inward-turned rim caps on genuine open boundary loops + DoubleSide dark lining
  - bone-domain-isolated Data Transfer skin weights + cross-body k-NN morph transfer
  - conditional tuck-in shape keys (`sd_tuck_boots`, `sd_tuck_outerwear`, `sd_tuck_gloves`)
  - per-slot exact 13,872-vertex `bodyHideMask` bitsets in `asset.extras.sagatree`
  - calibrated matte PBR roughness maps (cloth 0.80-0.92, leather 0.58-0.72, hair 0.65-0.78)

Usage:
  /Applications/Blender.app/Contents/MacOS/Blender --background --python \
    scripts/blender/fit_modular_garment.py -- \
    --pieces mira-hair,mira-corset-top,mira-petrol-coat,mira-trousers,mira-boots \
    --variants feminine,masculine,neutral \
    --out-root public/assets/avatars
"""
from __future__ import annotations

import argparse
import base64
import json
import math
import os
import shutil
import struct
import subprocess
import sys
import tempfile
from pathlib import Path
from typing import Dict, List, Optional, Sequence, Set, Tuple

import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree
from mathutils.kdtree import KDTree

MIRA_SRC = Path(
    os.environ.get(
        "SAGATREE_MESHY_MIRA_DIR",
        "/Users/halteverbotsocialmacpro/.gemini/antigravity/brain/"
        "c014bff3-c177-49c7-b3e8-08de1e4bb9e9/scratch/meshy-mira-modular",
    )
)
PARTY_SRC = Path(
    os.environ.get(
        "SAGATREE_MESHY_PARTY_DIR",
        "/Users/halteverbotsocialmacpro/.gemini/antigravity/brain/"
        "c014bff3-c177-49c7-b3e8-08de1e4bb9e9/scratch/meshy-party-modular",
    )
)
PROOF_SRC = Path(
    os.environ.get(
        "SAGATREE_MESHY_PROOF_DIR",
        "/Users/halteverbotsocialmacpro/.gemini/antigravity/brain/"
        "c014bff3-c177-49c7-b3e8-08de1e4bb9e9/scratch/meshy-proof",
    )
)
LAYER_EASE_M: Dict[str, float] = {
    "hair": 0.003,
    "top": 0.004,
    "bottom": 0.004,
    "gloves": 0.004,
    "outerwear": 0.010,
    "belt": 0.010,
    "boots": 0.008,
}

# Canonical single-piece definitions (Slice 1: Mira + Oren; Slice 2 extends with Brenna + Selino).
MODULAR_PIECES: Dict[str, Dict] = {
    "mira-hair": {
        "src": MIRA_SRC / "mira-hair-meshy75.glb",
        "slot": "hair",
        "category": "hair",
        "label": "Kurzhaar (Mira)",
        "out_rel": "traits/hair/mira-hair/{variant}.glb",
        "max_tris": 7800,
        "mat_mode": "hair",
        "double_sided": True,
        "cover_underwear": False,
        "hide_regions": [],
        "crown_offset": 0.022,
        "width_pad": 0.022,
        "depth_pad": 0.024,
        "rim_cap": False,
    },
    "mira-corset-top": {
        "src": MIRA_SRC / "mira-corset-top-meshy75.glb",
        "slot": "top",
        "category": "modular-top",
        "label": "Korsett-Oberteil (Mira)",
        "out_rel": "wearables/modular/top/mira-corset-top/{variant}.glb",
        "max_tris": 9000,
        "mat_mode": "outfit",
        "double_sided": True,
        "cover_underwear": True,
        "hide_regions": ["torso"],
        "rim_cap": True,
        "tuck_key": "sd_tuck_outerwear",
        "clearance": 0.007,
        "lining_rgb": (0.09, 0.07, 0.06),
        "top_neck_offset": 0.011,
        "bottom_hip_offset": 0.074,
    },
    "mira-petrol-coat": {
        "src": MIRA_SRC / "mira-petrol-coat-meshy75.glb",
        "slot": "outerwear",
        "category": "modular-outerwear",
        "label": "Salzwege-Mantel (Mira)",
        "out_rel": "wearables/modular/outerwear/mira-petrol-coat/{variant}.glb",
        "max_tris": 10500,
        "mat_mode": "outfit",
        "force_cloth_matte": True,
        "double_sided": True,
        "cover_underwear": False,
        "hide_regions": ["arms"],
        "rim_cap": True,
        "has_sleeves": True,
        "short_sleeve": False,
        "sleeve_two_segment": True,
        "sleeve_forearm_frac": 0.48,
        "sleeve_len_mult": 0.96,
        "hide_arm_segment": (-0.12, 1.32),
        "tuck_key": "sd_tuck_gloves",
        "clearance": 0.015,
        "fit_pad": 0.068,
        "lining_rgb": (0.12, 0.09, 0.06),
        "collar_above_neck": 0.038,
        "hem_above_knee": 0.02,
        "open_front": True,
        "cloth_sim": {"kind": "coat", "maxDistanceScaleM": 0.16},
    },
    "mira-trousers": {
        "src": MIRA_SRC / "mira-trousers-meshy75.glb",
        "slot": "bottom",
        "category": "modular-bottom",
        "label": "Lederhose (Mira)",
        "out_rel": "wearables/modular/bottom/mira-trousers/{variant}.glb",
        "max_tris": 9500,
        "mat_mode": "outfit",
        "double_sided": True,
        "cover_underwear": True,
        "hide_regions": ["legs"],
        "rim_cap": True,
        "tuck_key": "sd_tuck_boots",
        "clearance": 0.009,
        "lining_rgb": (0.08, 0.07, 0.06),
        "waist_above_hips": 0.115,
        "hem_above_ankle": 0.025,
    },
    "mira-boots": {
        "src": MIRA_SRC / "mira-boots-meshy75.glb",
        "slot": "boots",
        "category": "modular-boots",
        "label": "Schnürstiefel (Mira)",
        "out_rel": "wearables/modular/boots/mira-boots/{variant}.glb",
        "max_tris": 10500,
        "mat_mode": "outfit",
        "double_sided": True,
        "cover_underwear": False,
        "hide_regions": ["feet"],
        "rim_cap": True,
        "clearance": 0.012,
        "lining_rgb": (0.08, 0.06, 0.05),
        "top_below_knee": -0.020,
    },
    "oren-hair": {
        "src": PARTY_SRC / "oren-hair-meshy75.glb",
        "slot": "hair",
        "category": "hair",
        "label": "Fauxhawk (Oren)",
        "out_rel": "traits/hair/oren-hair/{variant}.glb",
        "max_tris": 7800,
        "mat_mode": "hair",
        "double_sided": True,
        "cover_underwear": False,
        "hide_regions": [],
        "crown_offset": 0.008,
        "cap_z_min_frac": 0.25,
        "cap_z_max_frac": 0.85,
        "width_pad": 0.022,
        "depth_pad": 0.024,
        "rim_cap": False,
    },
    "oren-brigandine": {
        "src": PARTY_SRC / "oren-brigandine-meshy75.glb",
        "slot": "outerwear",
        "category": "modular-outerwear",
        "label": "Schatten-Brigandine (Oren)",
        "out_rel": "wearables/modular/outerwear/oren-brigandine/{variant}.glb",
        "max_tris": 7600,
        "showcase_max_tris": 21500,
        "mat_mode": "outfit",
        "double_sided": True,
        "cover_underwear": True,
        "hide_regions": ["torso", "arms"],
        "rim_cap": True,
        "has_sleeves": True,
        "short_sleeve": True,
        "sleeve_len_mult": 0.72,
        "hide_arm_segment": (-0.14, 0.65),
        "tuck_key": "sd_tuck_gloves",
        "clearance": 0.014,
        "fit_pad": 0.066,
        "lining_rgb": (0.08, 0.06, 0.06),
        "collar_above_neck": 0.036,
        "hem_below_hips": 0.18,
        "open_front": False,
        "cloth_sim": {"kind": "skirt", "maxDistanceScaleM": 0.12},
    },
    "oren-gloves": {
        "src": PARTY_SRC / "oren-gloves-meshy75.glb",
        "slot": "gloves",
        "category": "modular-gloves",
        "label": "Stulpenhandschuhe (Oren)",
        "out_rel": "wearables/modular/gloves/oren-gloves/{variant}.glb",
        "max_tris": 9500,
        "mat_mode": "outfit",
        "double_sided": True,
        "cover_underwear": False,
        "hide_regions": ["hands"],
        "rim_cap": True,
        "single_side_mirror": True,
        "mirror_raw_right_to_left": True,
        "clearance": 0.009,
        "lining_rgb": (0.07, 0.06, 0.05),
    },
    "oren-trousers": {
        "src": PARTY_SRC / "oren-trousers-meshy75.glb",
        "slot": "bottom",
        "category": "modular-bottom",
        "label": "Streunerhose (Oren)",
        "out_rel": "wearables/modular/bottom/oren-trousers/{variant}.glb",
        "max_tris": 9500,
        "mat_mode": "outfit",
        "double_sided": True,
        "cover_underwear": True,
        "hide_regions": ["legs"],
        "rim_cap": True,
        "tuck_key": "sd_tuck_boots",
        "clearance": 0.009,
        "lining_rgb": (0.07, 0.07, 0.07),
        "waist_above_hips": 0.110,
        "hem_above_ankle": 0.025,
    },
    "oren-boots": {
        "src": PARTY_SRC / "oren-boots-meshy75.glb",
        "slot": "boots",
        "category": "modular-boots",
        "label": "Schnallenstiefel (Oren)",
        "out_rel": "wearables/modular/boots/oren-boots/{variant}.glb",
        "max_tris": 10500,
        "mat_mode": "outfit",
        "double_sided": True,
        "cover_underwear": False,
        "hide_regions": ["feet"],
        "rim_cap": True,
        "single_side_mirror": True,
        "auto_orient_boot_to_neg_y": True,
        "clearance": 0.012,
        "lining_rgb": (0.07, 0.06, 0.05),
        "top_below_knee": -0.020,
    },
    "brenna-hair": {
        "src": PARTY_SRC / "brenna-hair-meshy75.glb",
        "slot": "hair",
        "category": "hair",
        "label": "Flechtzöpfe (Brenna)",
        "out_rel": "traits/hair/brenna-hair/{variant}.glb",
        "max_tris": 8200,
        "mat_mode": "hair",
        "double_sided": True,
        "cover_underwear": False,
        "hide_regions": [],
        "crown_offset": 0.016,
        "cap_z_min_frac": 0.42,
        "cap_z_max_frac": 1.0,
        "width_pad": 0.036,
        "depth_pad": 0.034,
        "braid_forward_push": 0.082,
        "rim_cap": False,
        "cloth_sim": {"kind": "braid", "maxDistanceScaleM": 0.11},
    },
    "brenna-doublet": {
        "src": PARTY_SRC / "brenna-doublet-meshy75.glb",
        "slot": "top",
        "category": "modular-top",
        "label": "Schmiede-Wams (Brenna)",
        "out_rel": "wearables/modular/top/brenna-doublet/{variant}.glb",
        "max_tris": 9200,
        "mat_mode": "outfit",
        "force_cloth_matte": True,
        "double_sided": True,
        "cover_underwear": True,
        "hide_regions": ["torso"],
        "rim_cap": True,
        "has_sleeves": True,
        "short_sleeve": True,
        "sleeve_len_mult": 0.58,
        "tuck_key": "sd_tuck_outerwear",
        "tuck_sleeves": True,
        "clearance": 0.011,
        "hip_skirt_pad": 0.018,
        "lining_rgb": (0.14, 0.07, 0.11),
        "top_neck_offset": 0.010,
        "bottom_hip_offset": -0.020,
    },
    "brenna-chestplate": {
        "src": PARTY_SRC / "brenna-chestplate-meshy75.glb",
        "slot": "outerwear",
        "category": "modular-outerwear",
        "label": "Schmiede-Brustpanzer (Brenna)",
        "out_rel": "wearables/modular/outerwear/brenna-chestplate/{variant}.glb",
        "max_tris": 5400,
        "showcase_max_tris": 18500,
        "mat_mode": "outfit",
        "double_sided": True,
        "cover_underwear": True,
        "hide_regions": ["torso"],
        "rim_cap": True,
        "has_sleeves": False,
        "sleeveless": True,
        "clearance": 0.022,
        "fit_pad": 0.060,
        "lining_rgb": (0.10, 0.08, 0.09),
        "collar_above_neck": -0.006,
        "hem_below_hips": 0.22,
        "open_front": False,
    },
    "brenna-trousers": {
        "src": PARTY_SRC / "brenna-trousers-meshy75.glb",
        "slot": "bottom",
        "category": "modular-bottom",
        "label": "Lederhose (Brenna)",
        "out_rel": "wearables/modular/bottom/brenna-trousers/{variant}.glb",
        "max_tris": 9200,
        "mat_mode": "outfit",
        "double_sided": True,
        "cover_underwear": True,
        "hide_regions": ["legs"],
        "rim_cap": True,
        "tuck_key": "sd_tuck_boots",
        "clearance": 0.009,
        "lining_rgb": (0.08, 0.07, 0.07),
        "waist_above_hips": 0.110,
        "hem_above_ankle": 0.025,
    },
    "brenna-boots": {
        "src": PARTY_SRC / "brenna-boots-meshy75.glb",
        "slot": "boots",
        "category": "modular-boots",
        "label": "Zwergenstiefel (Brenna)",
        "out_rel": "wearables/modular/boots/brenna-boots/{variant}.glb",
        "max_tris": 9800,
        "mat_mode": "outfit",
        "double_sided": True,
        "cover_underwear": False,
        "hide_regions": ["feet"],
        "rim_cap": True,
        "clearance": 0.012,
        "lining_rgb": (0.08, 0.06, 0.05),
        "top_below_knee": -0.035,
    },
    "selino-hair": {
        "src": PARTY_SRC / "selino-hair-meshy75.glb",
        "slot": "hair",
        "category": "hair",
        "label": "Topknot (Selino)",
        "out_rel": "traits/hair/selino-hair/{variant}.glb",
        "max_tris": 7800,
        "mat_mode": "hair",
        "double_sided": True,
        "cover_underwear": False,
        "hide_regions": [],
        "crown_offset": 0.018,
        "cap_z_min_frac": 0.30,
        "cap_z_max_frac": 0.80,
        "width_pad": 0.034,
        "depth_pad": 0.032,
        "rim_cap": False,
    },
    "selino-tunic": {
        "src": PARTY_SRC / "selino-tunic-plain-meshy75.glb",
        "slot": "top",
        "category": "modular-top",
        "label": "Leinentunika (Selino)",
        "out_rel": "wearables/modular/top/selino-tunic/{variant}.glb",
        "max_tris": 9200,
        "mat_mode": "outfit",
        "force_cloth_matte": True,
        "double_sided": True,
        "cover_underwear": True,
        "hide_regions": ["torso"],
        "rim_cap": True,
        "has_sleeves": True,
        "sleeve_two_segment": True,
        "sleeve_align_to_hand": True,
        "sleeve_len_mult": 0.90,
        "tuck_key": "sd_tuck_outerwear",
        "tuck_sleeves": True,
        "clearance": 0.004,
        "lining_rgb": (0.14, 0.13, 0.11),
        "top_neck_offset": 0.012,
        "bottom_hip_offset": -0.045,
    },
    "selino-coat": {
        "src": PARTY_SRC / "selino-coat-meshy75.glb",
        "slot": "outerwear",
        "category": "modular-outerwear",
        "label": "Gesandten-Mantel (Selino)",
        "out_rel": "wearables/modular/outerwear/selino-coat/{variant}.glb",
        "max_tris": 9600,
        "mat_mode": "outfit",
        "force_cloth_matte": True,
        "deep_wine_coat": True,
        "double_sided": True,
        "cover_underwear": False,
        "hide_regions": ["arms"],
        "rim_cap": True,
        "strip_mannequin_center": True,
        "has_sleeves": True,
        "sleeve_two_segment": True,
        "sleeve_len_mult": 0.92,
        "sleeve_align_to_hand": True,
        "tuck_key": "sd_tuck_gloves",
        "clearance": 0.012,
        "fit_pad": 0.082,
        "lining_rgb": (0.14, 0.05, 0.08),
        "collar_above_neck": 0.042,
        "hem_above_knee": -0.06,
        "open_front": True,
        "cloth_sim": {"kind": "coat", "maxDistanceScaleM": 0.18},
    },
    "selino-trousers": {
        "src": PARTY_SRC / "selino-trousers-meshy75.glb",
        "slot": "bottom",
        "category": "modular-bottom",
        "label": "Gesandten-Hose (Selino)",
        "out_rel": "wearables/modular/bottom/selino-trousers/{variant}.glb",
        "max_tris": 9200,
        "mat_mode": "outfit",
        "double_sided": True,
        "cover_underwear": True,
        "hide_regions": ["legs"],
        "rim_cap": True,
        "tuck_key": "sd_tuck_boots",
        "clearance": 0.009,
        "lining_rgb": (0.07, 0.07, 0.07),
        "waist_above_hips": 0.110,
        "hem_above_ankle": 0.025,
    },
    "selino-boots": {
        "src": PARTY_SRC / "selino-boots-meshy75.glb",
        "slot": "boots",
        "category": "modular-boots",
        "label": "Gesandten-Stiefel (Selino)",
        "out_rel": "wearables/modular/boots/selino-boots/{variant}.glb",
        "max_tris": 9800,
        "mat_mode": "outfit",
        "double_sided": True,
        "cover_underwear": False,
        "hide_regions": ["feet"],
        "rim_cap": True,
        "clearance": 0.012,
        "lining_rgb": (0.08, 0.06, 0.05),
        "top_below_knee": -0.010,
    },
    # Slice 3 (#1518): complete 20 modular garments (beltless trousers, belts/sash, Oren shirt)
    "mira-trousers-beltless": {
        "src": MIRA_SRC / "mira-trousers-beltless-meshy75.glb",
        "slot": "bottom",
        "category": "modular-bottom",
        "label": "Lederhose ohne Gürtel (Mira)",
        "out_rel": "wearables/modular/bottom/mira-trousers-beltless/{variant}.glb",
        "max_tris": 9200,
        "mat_mode": "outfit",
        "double_sided": True,
        "cover_underwear": True,
        "hide_regions": ["legs"],
        "rim_cap": True,
        "tuck_key": "sd_tuck_boots",
        "clearance": 0.009,
        "lining_rgb": (0.08, 0.07, 0.07),
        "waist_above_hips": 0.105,
        "hem_above_ankle": 0.025,
    },
    "mira-belt": {
        "src": MIRA_SRC / "mira-belt-meshy75.glb",
        "slot": "belt",
        "category": "modular-belt",
        "label": "Leder-Gürtel (Mira)",
        "out_rel": "wearables/modular/belt/mira-belt/{variant}.glb",
        "max_tris": 6200,
        "mat_mode": "outfit",
        "double_sided": True,
        "cover_underwear": False,
        "hide_regions": [],
        "rim_cap": False,
        "tuck_key": "sd_tuck_outerwear",
        "clearance": 0.011,
        "belt_height_above_hips": 0.075,
        "belt_band_frac": (0.0, 1.0),
        "belt_target_height": 0.044,
        "belt_pad": 0.022,
    },
    "oren-shirt": {
        "src": PARTY_SRC / "oren-shirt-meshy75.glb",
        "slot": "top",
        "category": "modular-top",
        "label": "Leinenhemd (Oren)",
        "out_rel": "wearables/modular/top/oren-shirt/{variant}.glb",
        "max_tris": 8200,
        "mat_mode": "outfit",
        "force_cloth_matte": True,
        "double_sided": True,
        "cover_underwear": True,
        "hide_regions": ["torso"],
        "rim_cap": True,
        "has_sleeves": True,
        "sleeve_two_segment": True,
        "sleeve_align_to_hand": True,
        "sleeve_len_mult": 0.90,
        "hide_arm_segment": (-0.14, 1.72),
        "tuck_key": "sd_tuck_outerwear",
        "tuck_sleeves": True,
        "clearance": 0.004,
        "lining_rgb": (0.14, 0.14, 0.16),
        "top_neck_offset": 0.012,
        "bottom_hip_offset": -0.025,
    },
    "selino-sash": {
        "src": PARTY_SRC / "selino-sash-meshy75.glb",
        "slot": "belt",
        "category": "modular-belt",
        "label": "Olivgrüne Schärpe (Selino)",
        "out_rel": "wearables/modular/belt/selino-sash/{variant}.glb",
        "max_tris": 7200,
        "mat_mode": "outfit",
        "force_cloth_matte": True,
        "double_sided": True,
        "cover_underwear": False,
        "hide_regions": [],
        "rim_cap": False,
        "tuck_key": "sd_tuck_outerwear",
        "clearance": 0.010,
        "belt_height_above_hips": 0.080,
        "belt_band_frac": (0.68, 1.0),
        "belt_target_height": 0.115,
        "belt_pad": 0.120,
        "belt_y_offset": -0.015,
        "cloth_sim": {"kind": "sash", "maxDistanceScaleM": 0.14},
    },
}

MORPH_TRANSFER_PREFIXES = (
    "sd_species_",
    "sd_body_",
)
HAIR_MORPH_PREFIXES = (
    "sd_species_",
    "sd_face_preset_",
    "sd_body_headSize",
    "sd_face_forehead",
    "sd_face_headDepth",
)


def parse_args() -> argparse.Namespace:
    argv = sys.argv
    argv = argv[argv.index("--") + 1 :] if "--" in argv else []
    p = argparse.ArgumentParser()
    p.add_argument("--pieces", required=True, help="Comma-separated slugs from MODULAR_PIECES")
    p.add_argument("--variants", default="feminine,masculine,neutral")
    p.add_argument("--out-root", default="public/assets/avatars")
    p.add_argument("--tex-size", type=int, default=1024)
    p.add_argument("--tex-quality", type=int, default=84)
    p.add_argument(
        "--quality",
        choices=("lite", "showcase"),
        default="lite",
        help="lite = compact LOD1 (default, <=10k tris, 1K JPEG); showcase = desktop LOD0 (24-32k tris, 2K Base+Normal, 1K ORM, WebP).",
    )
    return p.parse_args(argv)


# ---------------------------------------------------------------------------
# Image & PBR texture calibration helpers (matte cloth/leather/hair clamp)
# ---------------------------------------------------------------------------

def blender_image_to_numpy(img: bpy.types.Image) -> np.ndarray:
    w, h = img.size[0], img.size[1]
    buf = np.empty(w * h * 4, dtype=np.float32)
    img.pixels.foreach_get(buf)
    # Flip vertically so row 0 is top of image (v=1).
    return buf.reshape((h, w, 4))[::-1].copy()


def resize_np_bilinear(arr: np.ndarray, out_h: int, out_w: int) -> np.ndarray:
    h, w = arr.shape[:2]
    if h == out_h and w == out_w:
        return arr.copy()
    ys = np.linspace(0, h - 1, out_h)
    xs = np.linspace(0, w - 1, out_w)
    y0 = np.floor(ys).astype(np.int32)
    x0 = np.floor(xs).astype(np.int32)
    y1 = np.minimum(y0 + 1, h - 1)
    x1 = np.minimum(x0 + 1, w - 1)
    wy = (ys - y0)[:, None, None]
    wx = (xs - x0)[None, :, None]
    top = arr[y0[:, None], x0[None, :]] * (1 - wx) + arr[y0[:, None], x1[None, :]] * wx
    bot = arr[y1[:, None], x0[None, :]] * (1 - wx) + arr[y1[:, None], x1[None, :]] * wx
    return (top * (1 - wy) + bot * wy).astype(np.float32)


def save_np_png(rgb: np.ndarray, out_path: Path, colorspace: str = "sRGB") -> Path:
    h, w = rgb.shape[:2]
    rgba = np.ones((h, w, 4), dtype=np.float32)
    rgba[:, :, :3] = np.clip(rgb, 0.0, 1.0)
    rgba = rgba[::-1]
    img = bpy.data.images.new(out_path.name, width=w, height=h, alpha=False)
    try:
        img.colorspace_settings.name = colorspace
        img.pixels.foreach_set(rgba.ravel())
        img.filepath_raw = str(out_path)
        img.file_format = "PNG"
        img.save()
        return out_path
    finally:
        if img.name in bpy.data.images:
            bpy.data.images.remove(img)


def save_np_jpeg(rgb: np.ndarray, out_path: Path, quality: int = 80, colorspace: str = "sRGB") -> Path:
    h, w = rgb.shape[:2]
    rgba = np.ones((h, w, 4), dtype=np.float32)
    rgba[:, :, :3] = np.clip(rgb, 0.0, 1.0)
    rgba = rgba[::-1]
    img = bpy.data.images.new(out_path.name, width=w, height=h, alpha=False)
    tmp_png = out_path.with_suffix(".tmp.png")
    try:
        img.colorspace_settings.name = colorspace
        img.pixels.foreach_set(rgba.ravel())
        if shutil.which("sips"):
            img.filepath_raw = str(tmp_png)
            img.file_format = "PNG"
            img.save()
            subprocess.run(
                ["sips", "-s", "format", "jpeg", "-s", "formatOptions", str(quality), str(tmp_png), "--out", str(out_path)],
                check=True,
                stdout=subprocess.DEVNULL,
                stderr=subprocess.DEVNULL,
            )
            return out_path
        bpy.context.scene.render.image_settings.quality = quality
        img.filepath_raw = str(out_path)
        img.file_format = "JPEG"
        img.save()
        return out_path
    finally:
        if img.name in bpy.data.images:
            bpy.data.images.remove(img)
        if tmp_png.exists():
            tmp_png.unlink()


def find_connected_image(bsdf: bpy.types.Node, sock_name: str) -> Optional[bpy.types.Image]:
    sock = bsdf.inputs.get(sock_name)
    if not sock or not sock.is_linked:
        return None
    visited: Set[bpy.types.Node] = set()
    queue = [sock.links[0].from_node]
    while queue:
        cur = queue.pop(0)
        if cur in visited:
            continue
        visited.add(cur)
        if cur.type == "TEX_IMAGE" and cur.image is not None:
            return cur.image
        for inp in cur.inputs:
            if inp.is_linked:
                queue.append(inp.links[0].from_node)
    return None


def calibrate_piece_textures(
    obj: bpy.types.Object,
    mat_mode: str,
    out_dir: Path,
    tex_size: int,
    tex_quality: int,
    quality_tier: str = "lite",
    force_cloth_matte: bool = False,
    deep_wine_coat: bool = False,
) -> Dict[str, Path]:
    mat = obj.data.materials[0]
    bsdf = next(n for n in mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    img_base = find_connected_image(bsdf, "Base Color")
    img_mr = find_connected_image(bsdf, "Roughness") or find_connected_image(bsdf, "Metallic")
    img_nrm = find_connected_image(bsdf, "Normal")
    if img_base is None:
        raise RuntimeError(f"Piece {obj.name} missing Base Color texture")

    base_sz = resize_np_bilinear(blender_image_to_numpy(img_base)[:, :, :3], tex_size, tex_size)
    if img_mr is not None:
        mr_sz = resize_np_bilinear(blender_image_to_numpy(img_mr)[:, :, :3], tex_size, tex_size)
        raw_rough = mr_sz[:, :, 1]
        raw_metal = mr_sz[:, :, 2]
    else:
        raw_rough = np.full((tex_size, tex_size), 0.84, dtype=np.float32)
        raw_metal = np.zeros((tex_size, tex_size), dtype=np.float32)

    if img_nrm is not None:
        nrm_sz = resize_np_bilinear(blender_image_to_numpy(img_nrm)[:, :, :3], tex_size, tex_size)
    else:
        nrm_sz = np.dstack([
            np.full((tex_size, tex_size), 0.5, dtype=np.float32),
            np.full((tex_size, tex_size), 0.5, dtype=np.float32),
            np.ones((tex_size, tex_size), dtype=np.float32),
        ])

    r, g, b = base_sz[:, :, 0], base_sz[:, :, 1], base_sz[:, :, 2]
    lum = 0.299 * r + 0.587 * g + 0.114 * b
    ao = np.clip(0.86 + 0.14 * lum, 0.76, 1.0)

    if mat_mode == "hair":
        is_brass = (r > 0.52) & (g > 0.40) & (b < g * 0.72) & ((r - b) > 0.16)
        hair_lo, hair_hi = (0.62, 0.76) if quality_tier == "showcase" else (0.65, 0.78)
        rough = np.where(is_brass, 0.28 if quality_tier == "showcase" else 0.30, np.clip(raw_rough, hair_lo, hair_hi))
        metal = np.where(is_brass, 0.88 if quality_tier == "showcase" else 0.86, 0.0)
    else:
        is_metal = (raw_metal > 0.38) | (
            (r > 0.50) & (g > 0.38) & (b < g * 0.76) & ((r - b) > 0.14)
        )
        if deep_wine_coat:
            # Keep gold meander embroidery untouched; deepen non-gold cloth into rich matte wine-red.
            cloth_mask = ~is_metal
            base_sz[:, :, 0] = np.where(cloth_mask, np.clip(r * 0.92, 0.0, 1.0), r)
            base_sz[:, :, 1] = np.where(cloth_mask, np.clip(g * 0.68, 0.0, 1.0), g)
            base_sz[:, :, 2] = np.where(cloth_mask, np.clip(b * 0.78, 0.0, 1.0), b)
        is_leather = (
            (not force_cloth_matte)
            & (~is_metal)
            & (r > 0.10)
            & (r < 0.56)
            & (g < r * 0.89)
            & (b < g * 0.89)
            & ((r - b) > 0.04)
        )
        if quality_tier == "showcase":
            cloth_lo = 0.82 if force_cloth_matte else 0.78
            cloth_hi = 0.92 if force_cloth_matte else 0.90
            rough = np.clip(raw_rough, cloth_lo, cloth_hi)
            metal = np.zeros_like(raw_metal)
            rough = np.where(is_leather, np.clip(raw_rough, 0.50, 0.64), rough)
            metal = np.where(is_leather, np.minimum(raw_metal, 0.04), metal)
            rough = np.where(is_metal, np.clip(raw_rough * 0.72, 0.28, 0.42), rough)
            metal = np.where(is_metal, np.clip(np.maximum(raw_metal, 0.78), 0.76, 0.92), metal)
        else:
            cloth_lo = 0.82 if force_cloth_matte else 0.80
            rough = np.clip(raw_rough, cloth_lo, 0.92)
            metal = np.zeros_like(raw_metal)
            rough = np.where(is_leather, np.clip(raw_rough, 0.58, 0.72), rough)
            metal = np.where(is_leather, np.minimum(raw_metal, 0.05), metal)
            rough = np.where(is_metal, np.clip(raw_rough * 0.74, 0.30, 0.44), rough)
            metal = np.where(is_metal, np.clip(np.maximum(raw_metal, 0.74), 0.72, 0.90), metal)

    orm = np.dstack([ao, rough, metal])
    out_dir.mkdir(parents=True, exist_ok=True)
    if quality_tier == "showcase":
        orm_sz = min(1024, tex_size)
        return {
            "base": save_np_png(base_sz, out_dir / "base.png", colorspace="sRGB"),
            "normal": save_np_png(nrm_sz, out_dir / "normal.png", colorspace="Non-Color"),
            "orm": save_np_png(resize_np_bilinear(orm, orm_sz, orm_sz), out_dir / "orm.png", colorspace="Non-Color"),
        }
    aux_sz = min(512, tex_size)
    return {
        "base": save_np_jpeg(base_sz, out_dir / "base.jpg", quality=min(tex_quality, 80), colorspace="sRGB"),
        "normal": save_np_jpeg(resize_np_bilinear(nrm_sz, aux_sz, aux_sz), out_dir / "normal.jpg", quality=min(tex_quality, 80), colorspace="Non-Color"),
        "orm": save_np_jpeg(resize_np_bilinear(orm, aux_sz, aux_sz), out_dir / "orm.jpg", quality=min(tex_quality, 80), colorspace="Non-Color"),
    }


def make_gltf_pbr_material(name: str, tex: Dict[str, Path], double_sided: bool) -> bpy.types.Material:
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    mat.use_backface_culling = not double_sided
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])

    def load_img(p: Path, cs: str) -> bpy.types.Image:
        im = bpy.data.images.load(str(p), check_existing=False)
        im.colorspace_settings.name = cs
        im.pack()
        return im

    t_base = nt.nodes.new("ShaderNodeTexImage")
    t_base.image = load_img(tex["base"], "sRGB")
    nt.links.new(t_base.outputs["Color"], bsdf.inputs["Base Color"])

    t_orm = nt.nodes.new("ShaderNodeTexImage")
    t_orm.image = load_img(tex["orm"], "Non-Color")
    sep = nt.nodes.new("ShaderNodeSeparateColor")
    nt.links.new(t_orm.outputs["Color"], sep.inputs["Color"])
    nt.links.new(sep.outputs["Green"], bsdf.inputs["Roughness"])
    nt.links.new(sep.outputs["Blue"], bsdf.inputs["Metallic"])

    t_nrm = nt.nodes.new("ShaderNodeTexImage")
    t_nrm.image = load_img(tex["normal"], "Non-Color")
    nrm_node = nt.nodes.new("ShaderNodeNormalMap")
    nrm_node.inputs["Strength"].default_value = 0.85
    nt.links.new(t_nrm.outputs["Color"], nrm_node.inputs["Color"])
    nt.links.new(nrm_node.outputs["Normal"], bsdf.inputs["Normal"])

    # Also route Red (AO) via glTF Settings node if available, else keep clean Base Color.
    if "Specular IOR Level" in bsdf.inputs:
        bsdf.inputs["Specular IOR Level"].default_value = 0.35
    return mat


def make_lining_material(name: str, rgb: Tuple[float, float, float]) -> bpy.types.Material:
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    mat.use_backface_culling = False
    bsdf = next(n for n in mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    bsdf.inputs["Base Color"].default_value = (rgb[0], rgb[1], rgb[2], 1.0)
    bsdf.inputs["Roughness"].default_value = 0.90
    bsdf.inputs["Metallic"].default_value = 0.0
    if "Specular IOR Level" in bsdf.inputs:
        bsdf.inputs["Specular IOR Level"].default_value = 0.15
    return mat


# ---------------------------------------------------------------------------
# Geometry normalization, inward-turned rim caps & decimation
# ---------------------------------------------------------------------------

def import_single_piece_mesh(src_path: Path, exclude_objs: Set[bpy.types.Object]) -> bpy.types.Object:
    bpy.ops.import_scene.gltf(filepath=str(src_path))
    meshes = [o for o in bpy.data.objects if o.type == "MESH" and o not in exclude_objs]
    if not meshes:
        raise RuntimeError(f"No mesh imported from {src_path}")
    if len(meshes) > 1:
        bpy.ops.object.select_all(action="DESELECT")
        for m in meshes:
            m.select_set(True)
        bpy.context.view_layer.objects.active = meshes[0]
        bpy.ops.object.join()
    obj = bpy.context.view_layer.objects.active if len(meshes) > 1 else meshes[0]
    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.parent_clear(type="CLEAR_KEEP_TRANSFORM")
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    # Remove any extra armature/empty brought in by glTF
    for o in list(bpy.data.objects):
        if o not in exclude_objs and o != obj and o.type in ("ARMATURE", "EMPTY"):
            bpy.data.objects.remove(o, do_unlink=True)
    return obj


def orient_single_boot_to_neg_y(obj: bpy.types.Object) -> None:
    """Rotate a single sideways Meshy boot so its toe points toward Blender -Y (Master forward)."""
    co = np.array([v.co[:] for v in obj.data.vertices], dtype=np.float32)
    span_x = float(co[:, 0].max() - co[:, 0].min())
    span_y = float(co[:, 1].max() - co[:, 1].min())
    if span_x <= span_y:
        return  # already along Y
    z_min, z_max = float(co[:, 2].min()), float(co[:, 2].max())
    low_x = float(co[co[:, 2] < z_min + 0.18 * (z_max - z_min), 0].mean())
    high_x = float(co[co[:, 2] > z_max - 0.25 * (z_max - z_min), 0].mean())
    # Toe sticks out further horizontally than shaft center.
    # If toe is at -X (low_x < high_x), +90 deg around Z maps (-1, 0) -> (0, -1) = -Y!
    angle = math.pi / 2.0 if low_x < high_x else -math.pi / 2.0
    rot = Matrix.Rotation(angle, 4, "Z")
    obj.data.transform(rot)
    obj.data.update()


def mirror_mesh_pair_on_x(obj: bpy.types.Object) -> None:
    """Duplicate a single left-side piece mirrored cleanly across X with flipped winding & normals."""
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    bm.verts.ensure_lookup_table()
    bm.faces.ensure_lookup_table()
    geom = list(bm.verts) + list(bm.edges) + list(bm.faces)
    dup = bmesh.ops.duplicate(bm, geom=geom)
    dup_verts = [g for g in dup["geom"] if isinstance(g, bmesh.types.BMVert)]
    dup_faces = [g for g in dup["geom"] if isinstance(g, bmesh.types.BMFace)]
    for v in dup_verts:
        v.co.x = -v.co.x
    bmesh.ops.reverse_faces(bm, faces=dup_faces)
    bm.normal_update()
    bm.to_mesh(obj.data)
    bm.free()
    obj.data.update()


def add_inward_rim_caps(obj: bpy.types.Object, lining_mat_idx: int, rim_depth: float = 0.008) -> int:
    """
    Detect TRUE geometric open boundary edges (immune to glTF UV-seam vertex splits AND grid-boundary
    aliasing) by welding a temporary copy via `remove_doubles(dist=0.002)` and checking edge midpoints
    against a KDTree of genuine welded open edges.
    Watertight single-piece Meshy garments return 0 (zero bogus internal flaps!).
    """
    # Build scratch welded mesh to identify genuine open edges
    wm = bmesh.new()
    wm.from_mesh(obj.data)
    bmesh.ops.remove_doubles(wm, verts=wm.verts, dist=0.002)
    wm.edges.ensure_lookup_table()
    true_mids = [
        (e.verts[0].co + e.verts[1].co) * 0.5
        for e in wm.edges
        if len(e.link_faces) == 1
    ]
    wm.free()
    if not true_mids:
        return 0

    kd_open = KDTree(len(true_mids))
    for i, mp in enumerate(true_mids):
        kd_open.insert(mp, i)
    kd_open.balance()

    bm = bmesh.new()
    bm.from_mesh(obj.data)
    bm.verts.ensure_lookup_table()
    bm.edges.ensure_lookup_table()
    bm.faces.ensure_lookup_table()

    open_edges: List[bmesh.types.BMEdge] = []
    for e in bm.edges:
        if len(e.link_faces) != 1:
            continue
        mp = (e.verts[0].co + e.verts[1].co) * 0.5
        _, _, dist = kd_open.find(mp)
        if dist < 0.0025:
            open_edges.append(e)

    if not open_edges:
        bm.free()
        return 0

    # Extrude boundary edges inward along negative averaged adjacent face normal
    vert_samples: Dict[int, Tuple[Vector, Vector]] = {}
    for e in open_edges:
        fn = e.link_faces[0].normal.copy()
        for v in e.verts:
            prev = vert_samples.get(v.index)
            if prev is None:
                vert_samples[v.index] = (v.co.copy(), fn)
            else:
                vert_samples[v.index] = (prev[0], prev[1] + fn)

    ret = bmesh.ops.extrude_edge_only(bm, edges=open_edges)
    new_verts = [g for g in ret["geom"] if isinstance(g, bmesh.types.BMVert)]
    new_faces = [g for g in ret["geom"] if isinstance(g, bmesh.types.BMFace)]

    # Build nearest original vert lookup from saved coordinates (immune to bmesh index invalidation)
    nv_list = list(vert_samples.values())
    kd = KDTree(len(nv_list))
    for k_i, (orig_co, _) in enumerate(nv_list):
        kd.insert(orig_co, k_i)
    kd.balance()

    for v in new_verts:
        _, k_i, _ = kd.find(v.co)
        n = nv_list[k_i][1]
        if n.length > 1e-6:
            n = n.normalized()
            v.co -= n * rim_depth
        # Also tuck very slightly toward centerline so collar/hem turns smoothly inward
        radial = Vector((v.co.x, v.co.y, 0.0))
        if radial.length > 0.02:
            v.co -= radial.normalized() * (rim_depth * 0.35)

    for f in new_faces:
        f.material_index = lining_mat_idx
        f.smooth = True

    bm.normal_update()
    bm.to_mesh(obj.data)
    bm.free()
    obj.data.update()
    return len(open_edges)


def decimate_object(obj: bpy.types.Object, max_tris: int) -> None:
    tri_count = sum(max(1, len(p.vertices) - 2) for p in obj.data.polygons)
    if tri_count <= max_tris:
        return
    ratio = max(0.18, min(0.99, max_tris / float(tri_count)))
    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    mod = obj.modifiers.new(name="CC11_Decimate", type="DECIMATE")
    mod.ratio = ratio
    mod.use_collapse_triangulate = True
    bpy.ops.object.modifier_apply(modifier=mod.name)


# ---------------------------------------------------------------------------
# Master VRM helpers & Bone-domain alignment
# ---------------------------------------------------------------------------

def smoothstep(edge0: float, edge1: float, x: float) -> float:
    if edge0 == edge1:
        return 1.0 if x >= edge0 else 0.0
    if edge1 < edge0:
        return 1.0 - smoothstep(edge1, edge0, x)
    t = max(0.0, min(1.0, (x - edge0) / (edge1 - edge0)))
    return t * t * (3.0 - 2.0 * t)


def rodrigues_batch(vecs: np.ndarray, a: Vector, b: Vector, weights: np.ndarray) -> np.ndarray:
    na = a.normalized()
    nb = b.normalized()
    dot = max(-1.0, min(1.0, na.dot(nb)))
    angle_full = math.acos(dot)
    if angle_full < 1e-4:
        return vecs
    axis = na.cross(nb)
    if axis.length < 1e-6:
        return vecs
    k = np.array(axis.normalized()[:], dtype=np.float32)
    ang = (weights * angle_full)[:, None]
    ca = np.cos(ang)
    sa = np.sin(ang)
    cross_kv = np.cross(k[None, :], vecs)
    dot_kv = (vecs @ k)[:, None]
    return vecs * ca + cross_kv * sa + k[None, :] * dot_kv * (1.0 - ca)


def build_body_bvh(body_obj: bpy.types.Object) -> Tuple[BVHTree, np.ndarray, float, float]:
    bm = bmesh.new()
    bm.from_mesh(body_obj.data)
    bm.transform(body_obj.matrix_world)
    bmesh.ops.triangulate(bm, faces=bm.faces)
    bm.verts.ensure_lookup_table()
    pts = np.array([v.co[:] for v in bm.verts], dtype=np.float32)
    bvh = BVHTree.FromBMesh(bm)
    bm.free()
    z_min = float(pts[:, 2].min())
    z_max = float(pts[:, 2].max())
    return bvh, pts, z_min, z_max - z_min


def bone_pos(rig: bpy.types.Object, name: str, tail: bool = False) -> Vector:
    b = rig.data.bones[name]
    return rig.matrix_world @ (b.tail_local if tail else b.head_local)


def build_welded_adjacency(obj: bpy.types.Object, weld_dist: float = 0.0012) -> Tuple[List[int], List[List[int]], int]:
    """Map split UV-seam vertices into welded clusters and build cluster-level 1-ring adjacency."""
    n = len(obj.data.vertices)
    if n == 0:
        return [], [], 0
    cell = 1.0 / max(1e-4, weld_dist)
    buckets: Dict[Tuple[int, int, int], int] = {}
    vert_to_cluster = [0] * n
    next_cid = 0
    for i, v in enumerate(obj.data.vertices):
        key = (int(round(v.co.x * cell)), int(round(v.co.y * cell)), int(round(v.co.z * cell)))
        cid = buckets.get(key)
        if cid is None:
            cid = next_cid
            buckets[key] = cid
            next_cid += 1
        vert_to_cluster[i] = cid
    adj_sets: List[Set[int]] = [set() for _ in range(next_cid)]
    for poly in obj.data.polygons:
        vs = poly.vertices
        m = len(vs)
        for k in range(m):
            c0 = vert_to_cluster[vs[k]]
            c1 = vert_to_cluster[vs[(k + 1) % m]]
            if c0 != c1:
                adj_sets[c0].add(c1)
                adj_sets[c1].add(c0)
    return vert_to_cluster, [sorted(s) for s in adj_sets], next_cid


def fit_with_layered_cage(
    obj: bpy.types.Object,
    bvh: BVHTree,
    min_clearance: float,
    mask_fn=None,
    smooth_iters: int = 22,
    max_shift: float = 0.026,
) -> int:
    """
    Form-preserving Harmonic/Laplacian Cage Displacement (replaces destructive per-vertex push).
    Computes outward displacement needs against the Layer Proxy (`Body_Base + ease`), diffuses
    them over welded cluster topology for C2 smoothness (>= 3 cm wavelength) so laces, eyelets,
    buckles, and sleeve hems move rigidly together with zero shredding or dents.
    """
    obj.data.update()
    n = len(obj.data.vertices)
    if n == 0:
        return 0
    vert_to_cluster, adj, c_count = build_welded_adjacency(obj)
    disp = np.zeros((c_count, 3), dtype=np.float32)
    need_mag = np.zeros(c_count, dtype=np.float32)
    active_count = 0

    for i, v in enumerate(obj.data.vertices):
        p = v.co
        if mask_fn is not None and not mask_fn(p):
            continue
        loc, nrm, _, _ = bvh.find_nearest(p)
        if loc is None or nrm is None:
            continue
        signed = (p - loc).dot(nrm)
        if signed < min_clearance:
            push_len = min(max_shift, min_clearance - signed)
            cid = vert_to_cluster[i]
            if push_len > need_mag[cid]:
                need_mag[cid] = push_len
                disp[cid, 0] = nrm.x * push_len
                disp[cid, 1] = nrm.y * push_len
                disp[cid, 2] = nrm.z * push_len
                active_count += 1

    if active_count == 0:
        return 0

    # Propagate & smooth displacement field smoothly across welded topology (zero high-freq tearing).
    for _ in range(smooth_iters):
        next_disp = disp.copy()
        for cid in range(c_count):
            nbs = adj[cid]
            if not nbs:
                continue
            avg = disp[nbs].mean(axis=0)
            blended = disp[cid] * 0.42 + avg * 0.58
            # Preserve smooth positive clearance envelope gently on originally intersecting clusters.
            if need_mag[cid] > 0.0:
                mag_b = float(np.linalg.norm(blended))
                if mag_b > 1e-6 and mag_b < need_mag[cid] * 0.82:
                    blended = blended * (need_mag[cid] * 0.82 / mag_b)
            next_disp[cid] = blended
        disp = next_disp

    # Final clamping so displacement never balloons detail geometry.
    mags = np.linalg.norm(disp, axis=1)
    too_big = mags > max_shift
    if too_big.any():
        disp[too_big] *= (max_shift / mags[too_big])[:, None]

    moved = 0
    for i, v in enumerate(obj.data.vertices):
        d = disp[vert_to_cluster[i]]
        if float(d[0] * d[0] + d[1] * d[1] + d[2] * d[2]) > 1e-10:
            v.co.x += float(d[0])
            v.co.y += float(d[1])
            v.co.z += float(d[2])
            moved += 1
    if moved > 0:
        obj.data.update()
    return moved


def align_hair(obj: bpy.types.Object, rig: bpy.types.Object, bvh: BVHTree, body_pts: np.ndarray, cfg: Dict) -> None:
    eye_l = bone_pos(rig, "leftEye")
    head_h = bone_pos(rig, "head")
    # Skull vertices above brow line
    skull = body_pts[body_pts[:, 2] >= eye_l.z - 0.018]
    sk_w = float(skull[:, 0].max() - skull[:, 0].min())
    sk_y_min, sk_y_max = float(skull[:, 1].min()), float(skull[:, 1].max())
    sk_z_max = float(skull[:, 2].max())
    sk_yc = 0.5 * (sk_y_min + sk_y_max)

    co = np.array([v.co[:] for v in obj.data.vertices], dtype=np.float32)
    z_min_all, z_max_all = float(co[:, 2].min()), float(co[:, 2].max())
    z_span_all = max(1e-4, z_max_all - z_min_all)
    cap_lo = z_min_all + float(cfg.get("cap_z_min_frac", 0.0)) * z_span_all
    cap_hi = z_min_all + float(cfg.get("cap_z_max_frac", 1.0)) * z_span_all
    cap_mask = (co[:, 2] >= cap_lo) & (co[:, 2] <= cap_hi)
    cap_co = co[cap_mask] if int(cap_mask.sum()) >= 50 else co
    hx_span = float(cap_co[:, 0].max() - cap_co[:, 0].min())
    hy_span = float(cap_co[:, 1].max() - cap_co[:, 1].min())
    hz_max = float(cap_co[:, 2].max())
    h_xc = 0.5 * float(cap_co[:, 0].min() + cap_co[:, 0].max())
    h_yc = 0.5 * float(cap_co[:, 1].min() + cap_co[:, 1].max())

    # Snug skull-hugging scale (prevents temple gaps & flared side walls)
    target_w = sk_w + float(cfg.get("width_pad", 0.042))
    target_d = (sk_y_max - sk_y_min) + float(cfg.get("depth_pad", 0.040))
    s = max(target_w / max(1e-4, hx_span), target_d / max(1e-4, hy_span))
    crown_off = float(cfg.get("crown_offset", 0.020))
    co[:, 0] = (co[:, 0] - h_xc) * s
    co[:, 1] = (co[:, 1] - h_yc) * s + sk_yc + 0.006
    co[:, 2] = (co[:, 2] - hz_max) * s + sk_z_max + crown_off

    for i, v in enumerate(obj.data.vertices):
        v.co = Vector((float(co[i, 0]), float(co[i, 1]), float(co[i, 2])))
    obj.data.update()
    braid_push = float(cfg.get("braid_forward_push", 0.0))
    if braid_push > 0.0:
        neck_z = bone_pos(rig, "neck").z
        for v in obj.data.vertices:
            if v.co.z < neck_z + 0.03 and v.co.y < -0.01:
                t = smoothstep(neck_z + 0.03, neck_z - 0.16, v.co.z)
                v.co.y -= braid_push * t
        obj.data.update()
    fit_with_layered_cage(obj, bvh, min_clearance=0.003, mask_fn=lambda p: p.z >= head_h.z - 0.025, smooth_iters=14, max_shift=0.018)


def align_sleeves_to_arms(
    co_s: np.ndarray,
    hips: Vector,
    ua_l: Vector,
    la_l: Vector,
    hd_l: Vector,
    ua_r: Vector,
    la_r: Vector,
    hd_r: Vector,
    cfg: Dict,
) -> None:
    """Smooth C1 shoulder->elbow->wrist sleeve alignment onto Master arm chain (1- or 2-segment)."""
    sleeve_len_mult = float(cfg.get("sleeve_len_mult", 0.90))
    align_to_hand = bool(cfg.get("sleeve_align_to_hand", False))
    two_segment = bool(cfg.get("sleeve_two_segment", False))
    forearm_frac = max(0.0, min(1.0, float(cfg.get("sleeve_forearm_frac", 0.48))))

    for sign, piv_u, piv_l, piv_h in ((1.0, ua_l, la_l, hd_l), (-1.0, ua_r, la_r, hd_r)):
        upper_vec = piv_l - piv_u
        lower_vec = piv_h - piv_l
        if upper_vec.length < 0.04 or lower_vec.length < 0.04:
            continue
        upper_dir = upper_vec.normalized()
        lower_dir = lower_vec.normalized()
        # Keep cuff_pts Z-floor aligned with deformation gate so coat skirts never skew cur_dir.
        z_floor = (hips.z + 0.08) if align_to_hand else max(hips.z + 0.16, piv_l.z - 0.11)
        sl_mask = (
            (co_s[:, 0] * sign > abs(piv_u.x) * 0.92)
            & (co_s[:, 2] > z_floor)
            & (co_s[:, 2] < piv_u.z + 0.09)
        )
        if int(sl_mask.sum()) < 35:
            continue
        piv_np = np.array(piv_u[:], dtype=np.float32)
        sl_pts = co_s[sl_mask]
        dists = np.linalg.norm(sl_pts - piv_np[None, :], axis=1)
        cuff_pts = sl_pts[dists >= np.percentile(dists, 82)]
        if len(cuff_pts) < 5:
            continue
        cur_dir = Vector((
            float(cuff_pts[:, 0].mean()) - piv_u.x,
            float(cuff_pts[:, 1].mean()) - piv_u.y,
            float(cuff_pts[:, 2].mean()) - piv_u.z,
        ))
        if cur_dir.length < 0.04:
            continue
        rel_x = co_s[:, 0] * sign
        wx = np.array([smoothstep(abs(piv_u.x) * (0.98 if align_to_hand else 0.94), abs(piv_u.x) * 1.18, float(x)) for x in rel_x], dtype=np.float32)
        wz_lo = np.array([smoothstep(z_floor, z_floor + 0.05, float(z)) for z in co_s[:, 2]], dtype=np.float32)
        wz_hi = np.array([1.0 - smoothstep(piv_u.z + 0.04, piv_u.z + 0.13, float(z)) for z in co_s[:, 2]], dtype=np.float32)
        w = wx * wz_lo * wz_hi
        active = w > 0.002
        if not active.any():
            continue

        vecs = co_s[active] - piv_np[None, :]
        if two_segment:
            target_dir = upper_dir
            target_len = (
                (upper_vec.length + lower_vec.length) * sleeve_len_mult
                if align_to_hand
                else upper_vec.length + lower_vec.length * forearm_frac
            )
        elif align_to_hand:
            hand_vec = piv_h - piv_u
            if hand_vec.length < 0.04:
                continue
            target_dir = hand_vec.normalized()
            target_len = hand_vec.length * sleeve_len_mult
        else:
            target_dir = upper_dir
            target_len = upper_vec.length * sleeve_len_mult
        co_s[active] = piv_np[None, :] + rodrigues_batch(vecs, cur_dir, target_dir, w[active])
        s_len = max(0.72, min(1.32, target_len / max(0.05, cur_dir.length)))
        co_s[active] = piv_np[None, :] + (co_s[active] - piv_np[None, :]) * (1.0 + (s_len - 1.0) * w[active][:, None])

        if two_segment:
            # Second-segment C1 Rodrigues bend around elbow pivot `piv_l` onto `lower_dir` (forearm).
            piv_l_np = np.array(piv_l[:], dtype=np.float32)
            ud_np = np.array(upper_dir[:], dtype=np.float32)
            rel_el = co_s - piv_l_np[None, :]
            s_el = rel_el @ ud_np
            perp_el = np.linalg.norm(rel_el - s_el[:, None] * ud_np[None, :], axis=1)
            w_rad = np.array([1.0 - smoothstep(0.095, 0.145, float(d)) for d in perp_el], dtype=np.float32)
            w_el = np.array([smoothstep(-0.045, 0.045, float(s)) for s in s_el], dtype=np.float32) * w * w_rad
            el_active = w_el > 0.002
            if el_active.any():
                co_s[el_active] = piv_l_np[None, :] + rodrigues_batch(
                    co_s[el_active] - piv_l_np[None, :],
                    upper_dir,
                    lower_dir,
                    w_el[el_active],
                )


def align_top(obj: bpy.types.Object, rig: bpy.types.Object, bvh: BVHTree, body_pts: np.ndarray, cfg: Dict) -> None:
    neck = bone_pos(rig, "neck")
    hips = bone_pos(rig, "hips")
    ua_l = bone_pos(rig, "leftUpperArm")
    la_l = bone_pos(rig, "leftLowerArm")
    hd_l = bone_pos(rig, "leftHand")
    ua_r = bone_pos(rig, "rightUpperArm")
    la_r = bone_pos(rig, "rightLowerArm")
    hd_r = bone_pos(rig, "rightHand")
    target_z_top = neck.z + cfg.get("top_neck_offset", -0.045)
    target_z_bot = hips.z + cfg.get("bottom_hip_offset", -0.010)

    # Strictly exclude arms/elbows bending forward (-Y)
    torso_pts = body_pts[
        (body_pts[:, 2] >= target_z_bot)
        & (body_pts[:, 2] <= target_z_top)
        & (np.abs(body_pts[:, 0]) < ua_l.x * 0.86)
    ]
    t_w = float(torso_pts[:, 0].max() - torso_pts[:, 0].min()) + 0.024
    t_y_min, t_y_max = float(torso_pts[:, 1].min()), float(torso_pts[:, 1].max())
    t_d = (t_y_max - t_y_min) + 0.024
    t_yc = 0.5 * (t_y_min + t_y_max)

    co = np.array([v.co[:] for v in obj.data.vertices], dtype=np.float32)
    z_min, z_max = float(co[:, 2].min()), float(co[:, 2].max())
    x_min, x_max = float(co[:, 0].min()), float(co[:, 0].max())
    y_min, y_max = float(co[:, 1].min()), float(co[:, 1].max())
    sz = (target_z_top - target_z_bot) / max(1e-4, z_max - z_min)

    if cfg.get("has_sleeves"):
        co_s = co.copy()
        x_c = 0.5 * (x_min + x_max)
        y_c = 0.5 * (y_min + y_max)
        co_s[:, 0] = (co_s[:, 0] - x_c) * sz
        co_s[:, 1] = (co_s[:, 1] - y_c) * sz + t_yc
        co_s[:, 2] = (co_s[:, 2] - z_min) * sz + target_z_bot
        chest_band = (co_s[:, 2] >= hips.z + 0.06) & (co_s[:, 2] <= ua_l.z - 0.01)
        if chest_band.any():
            core_x_cut = float(np.percentile(np.abs(co_s[chest_band, 0]), 55))
            core_pts = co_s[chest_band & (np.abs(co_s[:, 0]) <= max(0.08, core_x_cut))]
            if len(core_pts) > 20:
                gy_min, gy_max = float(core_pts[:, 1].min()), float(core_pts[:, 1].max())
                gy_c = 0.5 * (gy_min + gy_max)
                gx_span = max(1e-4, core_x_cut * 2.0)
                sy_adj = max(0.84, min(1.22, (t_d + 0.022) / max(1e-4, gy_max - gy_min)))
                sx_adj = max(0.84, min(1.22, (t_w + 0.018) / gx_span))
                co_s[:, 0] *= sx_adj
                co_s[:, 1] = (co_s[:, 1] - gy_c) * sy_adj + t_yc - 0.002
        align_sleeves_to_arms(co_s, hips, ua_l, la_l, hd_l, ua_r, la_r, hd_r, cfg)
        co = co_s
    else:
        sx = max(sz * 0.80, min(sz * 1.25, t_w / max(1e-4, x_max - x_min)))
        sy = max(sz * 0.80, min(sz * 1.25, t_d / max(1e-4, y_max - y_min)))
        co[:, 0] = (co[:, 0] - 0.5 * (x_min + x_max)) * sx
        co[:, 1] = (co[:, 1] - 0.5 * (y_min + y_max)) * sy + t_yc - 0.002
        co[:, 2] = (co[:, 2] - z_min) * sz + target_z_bot

    hip_skirt_pad = float(cfg.get("hip_skirt_pad", 0.0))
    if hip_skirt_pad > 0.0:
        for i in range(len(co)):
            z = float(co[i, 2])
            if z < hips.z + 0.03:
                w = smoothstep(hips.z + 0.03, target_z_bot, z)
                dx = float(co[i, 0])
                dy = float(co[i, 1] - t_yc)
                rad = math.hypot(dx, dy)
                if rad > 0.01:
                    push = hip_skirt_pad * w
                    co[i, 0] += (dx / rad) * push
                    co[i, 1] += (dy / rad) * push

    for i, v in enumerate(obj.data.vertices):
        v.co = Vector((float(co[i, 0]), float(co[i, 1]), float(co[i, 2])))
    obj.data.update()
    fit_with_layered_cage(obj, bvh, min_clearance=float(cfg.get("clearance", LAYER_EASE_M["top"])))


def align_outerwear(obj: bpy.types.Object, rig: bpy.types.Object, bvh: BVHTree, body_pts: np.ndarray, cfg: Dict) -> None:
    neck = bone_pos(rig, "neck")
    hips = bone_pos(rig, "hips")
    knee_l = bone_pos(rig, "leftLowerLeg")
    ua_l = bone_pos(rig, "leftUpperArm")
    la_l = bone_pos(rig, "leftLowerArm")
    hd_l = bone_pos(rig, "leftHand")
    ua_r = bone_pos(rig, "rightUpperArm")
    la_r = bone_pos(rig, "rightLowerArm")
    hd_r = bone_pos(rig, "rightHand")

    target_z_top = neck.z + cfg.get("collar_above_neck", 0.036)
    if "hem_below_hips" in cfg:
        target_z_bot = hips.z - float(cfg["hem_below_hips"])
    else:
        target_z_bot = knee_l.z + float(cfg.get("hem_above_knee", 0.02))

    # Measure torso core strictly excluding arms & bent elbows (|x| < ua_l.x * 0.88)
    torso_pts = body_pts[
        (body_pts[:, 2] >= hips.z + 0.04)
        & (body_pts[:, 2] <= ua_l.z - 0.02)
        & (np.abs(body_pts[:, 0]) < ua_l.x * 0.88)
    ]
    t_w = float(torso_pts[:, 0].max() - torso_pts[:, 0].min())
    t_y_min, t_y_max = float(torso_pts[:, 1].min()), float(torso_pts[:, 1].max())
    t_yc = 0.5 * (t_y_min + t_y_max)
    t_d = t_y_max - t_y_min

    co = np.array([v.co[:] for v in obj.data.vertices], dtype=np.float32)
    z_min, z_max = float(co[:, 2].min()), float(co[:, 2].max())
    x_c = 0.5 * float(co[:, 0].min() + co[:, 0].max())
    sz = (target_z_top - target_z_bot) / max(1e-4, z_max - z_min)

    # First scale ALL 3 axes uniformly by sz around garment center (CRITICAL: prevents Y-depth collapse!)
    co_s = co.copy()
    y_c_raw = 0.5 * float(co[:, 1].min() + co[:, 1].max())
    co_s[:, 0] = (co_s[:, 0] - x_c) * sz
    co_s[:, 1] = (co_s[:, 1] - y_c_raw) * sz + t_yc
    co_s[:, 2] = (co_s[:, 2] - z_min) * sz + target_z_bot
    # Measure garment chest core strictly excluding outward sleeves (already in meters!)
    chest_band = (co_s[:, 2] >= hips.z + 0.08) & (co_s[:, 2] <= ua_l.z - 0.01)
    if chest_band.any():
        core_x_cut = float(np.percentile(np.abs(co_s[chest_band, 0]), 55))
        core_pts = co_s[chest_band & (np.abs(co_s[:, 0]) <= max(0.08, core_x_cut))]
        if len(core_pts) > 20:
            gy_min, gy_max = float(core_pts[:, 1].min()), float(core_pts[:, 1].max())
            gy_span = max(1e-4, gy_max - gy_min)
            gy_c = 0.5 * (gy_min + gy_max)
            gx_span = max(1e-4, core_x_cut * 2.0)
            fit_pad = float(cfg.get("fit_pad", 0.056))
            sy_adj = max(0.86, min(1.24, (t_d + fit_pad) / gy_span))
            sx_adj = max(0.86, min(1.24, (t_w + fit_pad) / gx_span))
            co_s[:, 0] *= sx_adj
            co_s[:, 1] = (co_s[:, 1] - gy_c) * sy_adj + t_yc - 0.002

    # Smooth C1 3D shoulder-pivot sleeve alignment onto exact Master upperArm -> lowerArm vector
    if cfg.get("has_sleeves"):
        align_sleeves_to_arms(co_s, hips, ua_l, la_l, hd_l, ua_r, la_r, hd_r, cfg)

    for i, v in enumerate(obj.data.vertices):
        v.co = Vector((float(co_s[i, 0]), float(co_s[i, 1]), float(co_s[i, 2])))
    obj.data.update()
    fit_with_layered_cage(obj, bvh, min_clearance=float(cfg.get("clearance", LAYER_EASE_M["outerwear"])))


def align_belt(obj: bpy.types.Object, rig: bpy.types.Object, bvh: BVHTree, body_pts: np.ndarray, cfg: Dict) -> None:
    """Wrap belt/sash around waist/hip ring measured from torso/pelvis core (excluding arms)."""
    hips = bone_pos(rig, "hips")
    ul_l = bone_pos(rig, "leftUpperLeg")
    z_center = hips.z + float(cfg.get("belt_height_above_hips", 0.075))
    target_band_h = float(cfg.get("belt_target_height", 0.05))
    pad = float(cfg.get("belt_pad", 0.036))

    waist_pts = body_pts[
        (body_pts[:, 2] >= z_center - 0.045)
        & (body_pts[:, 2] <= z_center + 0.045)
        & (np.abs(body_pts[:, 0]) < max(0.14, abs(ul_l.x) * 2.05))
    ]
    if len(waist_pts) < 20:
        waist_pts = body_pts[np.abs(body_pts[:, 0]) < 0.22]
    t_w = float(waist_pts[:, 0].max() - waist_pts[:, 0].min()) + pad
    t_y_min, t_y_max = float(waist_pts[:, 1].min()), float(waist_pts[:, 1].max())
    t_d = (t_y_max - t_y_min) + pad
    t_yc = 0.5 * (t_y_min + t_y_max)

    co = np.array([v.co[:] for v in obj.data.vertices], dtype=np.float32)
    z_min, z_max = float(co[:, 2].min()), float(co[:, 2].max())
    z_span = max(1e-4, z_max - z_min)
    lo_f, hi_f = cfg.get("belt_band_frac", (0.0, 1.0))
    band_lo = z_min + float(lo_f) * z_span
    band_hi = z_min + float(hi_f) * z_span
    band_mask = (co[:, 2] >= band_lo) & (co[:, 2] <= band_hi)
    band_pts = co[band_mask] if band_mask.sum() >= 20 else co

    bx_c = 0.5 * float(band_pts[:, 0].min() + band_pts[:, 0].max())
    by_c = 0.5 * float(band_pts[:, 1].min() + band_pts[:, 1].max())
    bz_c = 0.5 * float(band_pts[:, 2].min() + band_pts[:, 2].max())
    bw = max(1e-4, float(band_pts[:, 0].max() - band_pts[:, 0].min()))
    bd = max(1e-4, float(band_pts[:, 1].max() - band_pts[:, 1].min()))
    bh = max(1e-4, float(band_pts[:, 2].max() - band_pts[:, 2].min()))

    sx = t_w / bw
    sy = t_d / bd
    sz = max(min(sx, sy) * 0.72, min(max(sx, sy) * 1.25, target_band_h / bh))
    co[:, 0] = (co[:, 0] - bx_c) * sx
    co[:, 1] = (co[:, 1] - by_c) * sy + t_yc + float(cfg.get("belt_y_offset", 0.0))
    co[:, 2] = (co[:, 2] - bz_c) * sz + z_center

    for i, v in enumerate(obj.data.vertices):
        v.co = Vector((float(co[i, 0]), float(co[i, 1]), float(co[i, 2])))
    obj.data.update()
    fit_with_layered_cage(obj, bvh, min_clearance=float(cfg.get("clearance", LAYER_EASE_M["belt"])))


def align_trousers(obj: bpy.types.Object, rig: bpy.types.Object, bvh: BVHTree, body_pts: np.ndarray, cfg: Dict) -> None:
    hips = bone_pos(rig, "hips")
    ul_l = bone_pos(rig, "leftUpperLeg")
    ll_l = bone_pos(rig, "leftLowerLeg")
    ft_l = bone_pos(rig, "leftFoot")
    ul_r = bone_pos(rig, "rightUpperLeg")
    ll_r = bone_pos(rig, "rightLowerLeg")
    ft_r = bone_pos(rig, "rightFoot")

    target_z_top = hips.z + cfg.get("waist_above_hips", 0.11)
    target_z_bot = ft_l.z + cfg.get("hem_above_ankle", 0.025)

    # STRICT arm/hand exclusion (hands are at |x| ~ 0.41..0.51 m at hips.z!)
    pelvis_pts = body_pts[
        (body_pts[:, 2] >= hips.z - 0.08)
        & (body_pts[:, 2] <= hips.z + 0.10)
        & (np.abs(body_pts[:, 0]) < ul_l.x * 2.05)
    ]
    p_w = float(pelvis_pts[:, 0].max() - pelvis_pts[:, 0].min()) + 0.028
    p_y_min, p_y_max = float(pelvis_pts[:, 1].min()), float(pelvis_pts[:, 1].max())
    p_d = (p_y_max - p_y_min) + 0.028
    p_yc = 0.5 * (p_y_min + p_y_max)

    co = np.array([v.co[:] for v in obj.data.vertices], dtype=np.float32)
    z_min, z_max = float(co[:, 2].min()), float(co[:, 2].max())
    x_c = 0.5 * float(co[:, 0].min() + co[:, 0].max())
    sz = (target_z_top - target_z_bot) / max(1e-4, z_max - z_min)

    # Measure garment hip/pelvis band (0.72..0.88 of garment height)
    hip_band = (co[:, 2] >= z_min + 0.72 * (z_max - z_min)) & (co[:, 2] <= z_min + 0.88 * (z_max - z_min))
    gw = float(co[hip_band, 0].max() - co[hip_band, 0].min())
    gd = float(co[hip_band, 1].max() - co[hip_band, 1].min())
    gy_c = 0.5 * float(co[hip_band, 1].min() + co[hip_band, 1].max())
    sx = max(sz * 0.78, min(sz * 1.18, p_w / max(1e-4, gw)))
    sy = max(sz * 0.78, min(sz * 1.18, p_d / max(1e-4, gd)))

    co[:, 0] = (co[:, 0] - x_c) * sx
    co[:, 1] = (co[:, 1] - gy_c) * sy + p_yc
    co[:, 2] = (co[:, 2] - z_min) * sz + target_z_bot

    # Shift each leg centerline smoothly toward Master thigh->knee->ankle stance X/Y
    for sign, ank_p in ((1.0, ft_l), (-1.0, ft_r)):
        leg_mask = (co[:, 0] * sign > 0.004) & (co[:, 2] < hips.z - 0.04)
        if not leg_mask.any():
            continue
        ank_mask = leg_mask & (co[:, 2] < target_z_bot + 0.14)
        if ank_mask.sum() < 10:
            continue
        dx = ank_p.x - float(co[ank_mask, 0].mean())
        dy = ank_p.y - float(co[ank_mask, 1].mean())
        w_arr = np.array([smoothstep(hips.z - 0.04, target_z_bot, float(z)) for z in co[leg_mask, 2]], dtype=np.float32)
        idxs = np.where(leg_mask)[0]
        co[idxs, 0] += dx * w_arr
        co[idxs, 1] += dy * w_arr

    for i, v in enumerate(obj.data.vertices):
        v.co = Vector((float(co[i, 0]), float(co[i, 1]), float(co[i, 2])))
    obj.data.update()
    fit_with_layered_cage(obj, bvh, min_clearance=float(cfg.get("clearance", LAYER_EASE_M["bottom"])))


def taper_boot_upper_shaft(
    co: np.ndarray,
    rig: bpy.types.Object,
    body_pts: np.ndarray,
    cfg: Dict,
    sides: Sequence[float] = (1.0, -1.0),
) -> None:
    """Shape-preserving scalar radial taper + recenter over the upper boot shaft so laces stay crisp."""
    ft_l = bone_pos(rig, "leftFoot")
    ft_r = bone_pos(rig, "rightFoot")
    shaft_ease = float(cfg.get("shaft_ease_m", 0.011))
    slices = 10
    for sign in sides:
        z_ank = float(ft_l.z if sign > 0 else ft_r.z) + 0.04
        side_mask = co[:, 0] * sign > 0.005
        if int(side_mask.sum()) < 30:
            continue
        z_vals = co[side_mask, 2]
        finite_z = z_vals[np.isfinite(z_vals)]
        if len(finite_z) == 0:
            continue
        z_top = float(finite_z.max())
        if not math.isfinite(z_top) or z_top <= z_ank + 0.06:
            continue
        zs = np.linspace(z_ank, z_top, slices)
        leg_cx = np.full(slices, np.nan, dtype=np.float32)
        leg_cy = np.full(slices, np.nan, dtype=np.float32)
        leg_r = np.full(slices, np.nan, dtype=np.float32)
        boot_cx = np.full(slices, np.nan, dtype=np.float32)
        boot_cy = np.full(slices, np.nan, dtype=np.float32)
        boot_r = np.full(slices, np.nan, dtype=np.float32)
        band_h = max(0.022, (z_top - z_ank) / slices * 1.15)
        leg_side = body_pts[body_pts[:, 0] * sign > 0.01]
        boot_side = co[side_mask]
        for k, zc in enumerate(zs):
            lr_pts = leg_side[np.abs(leg_side[:, 2] - zc) < band_h]
            br_pts = boot_side[np.abs(boot_side[:, 2] - zc) < band_h]
            if len(lr_pts) >= 6:
                lc = lr_pts[:, :2].mean(axis=0)
                leg_cx[k], leg_cy[k] = float(lc[0]), float(lc[1])
                leg_r[k] = float(np.percentile(np.linalg.norm(lr_pts[:, :2] - lc, axis=1), 90))
            if len(br_pts) >= 6:
                bc = br_pts[:, :2].mean(axis=0)
                boot_cx[k], boot_cy[k] = float(bc[0]), float(bc[1])
                boot_r[k] = float(np.percentile(np.linalg.norm(br_pts[:, :2] - bc, axis=1), 90))
        valid = np.isfinite(leg_r) & np.isfinite(boot_r)
        if int(valid.sum()) < 2:
            continue
        zv = zs[valid]
        lcx = np.interp(zs, zv, leg_cx[valid])
        lcy = np.interp(zs, zv, leg_cy[valid])
        lr = np.interp(zs, zv, leg_r[valid])
        bcx = np.interp(zs, zv, boot_cx[valid])
        bcy = np.interp(zs, zv, boot_cy[valid])
        br = np.interp(zs, zv, boot_r[valid])
        # 3-tap smooth across slices to reduce high-frequency shaft ripple.
        for arr in (lcx, lcy, lr, bcx, bcy, br):
            padded = np.pad(arr, 1, mode="edge")
            arr[:] = (padded[:-2] + 2.0 * padded[1:-1] + padded[2:]) * 0.25

        idx_all = np.where(side_mask & (co[:, 2] > z_ank))[0]
        if len(idx_all) == 0:
            continue
        vz = co[idx_all, 2]
        t_frac = np.clip((vz - z_ank) / max(1e-4, z_top - z_ank), 0.0, 1.0)
        ramp = np.array([smoothstep(0.32, 0.88, float(tf)) for tf in t_frac], dtype=np.float32)
        v_lcx = np.interp(vz, zs, lcx)
        v_lcy = np.interp(vz, zs, lcy)
        v_lr = np.interp(vz, zs, lr)
        v_bcx = np.interp(vz, zs, bcx)
        v_bcy = np.interp(vz, zs, bcy)
        v_br = np.interp(vz, zs, br)
        target_r = v_lr + shaft_ease
        s_raw = np.clip(target_r / np.maximum(0.025, v_br), 0.62, 1.0)
        s_rad = 1.0 + (s_raw - 1.0) * ramp
        dx = co[idx_all, 0] - v_bcx
        dy = co[idx_all, 1] - v_bcy
        cx_t = v_bcx + (v_lcx - v_bcx) * ramp
        cy_t = v_bcy + (v_lcy - v_bcy) * ramp
        co[idx_all, 0] = cx_t + dx * s_rad
        co[idx_all, 1] = cy_t + dy * s_rad


def align_boots(obj: bpy.types.Object, rig: bpy.types.Object, bvh: BVHTree, body_pts: np.ndarray, cfg: Dict) -> None:
    ll_l = bone_pos(rig, "leftLowerLeg")
    ft_l = bone_pos(rig, "leftFoot")
    ft_r = bone_pos(rig, "rightFoot")

    # Measure exact Master left foot mesh vertices (heel to toes, flush heel with 0 overhang!)
    foot_l = body_pts[(body_pts[:, 2] < ft_l.z + 0.030) & (body_pts[:, 0] > 0.010)]
    f_xmin, f_xmax = float(foot_l[:, 0].min()), float(foot_l[:, 0].max())
    f_ymin, f_ymax = float(foot_l[:, 1].min()), float(foot_l[:, 1].max())
    f_xc = 0.5 * (f_xmin + f_xmax)
    tgt_ymin = f_ymin - 0.014
    tgt_ymax = f_ymax + 0.008
    tgt_flen = tgt_ymax - tgt_ymin
    tgt_fwid = (f_xmax - f_xmin) + 0.020

    target_z_bot = 0.0  # Strict floor contact: zero floating shoes!
    target_z_top = ll_l.z + cfg.get("top_below_knee", -0.020)

    co = np.array([v.co[:] for v in obj.data.vertices], dtype=np.float32)
    z_min, z_max = float(co[:, 2].min()), float(co[:, 2].max())
    sz = (target_z_top - target_z_bot) / max(1e-4, z_max - z_min)

    if cfg.get("single_side_mirror"):
        y_min, y_max = float(co[:, 1].min()), float(co[:, 1].max())
        x_min, x_max = float(co[:, 0].min()), float(co[:, 0].max())
        sy = max(sz * 0.85, min(sz * 1.40, tgt_flen / max(1e-4, y_max - y_min)))
        sx = max(sz * 0.90, min(sz * 1.35, tgt_fwid / max(1e-4, (x_max - x_min) * 0.72)))
        co[:, 0] = (co[:, 0] - 0.5 * (x_min + x_max)) * sx + f_xc
        # Align heel (+Y) flush to Master heel so zero sole overhangs behind heel!
        co[:, 1] = (co[:, 1] - y_max) * sy + tgt_ymax
        co[:, 2] = (co[:, 2] - z_min) * sz + target_z_bot
        taper_boot_upper_shaft(co, rig, body_pts, cfg, sides=(1.0,))
        for i, v in enumerate(obj.data.vertices):
            v.co = Vector((float(co[i, 0]), float(co[i, 1]), float(co[i, 2])))
        obj.data.update()
        fit_with_layered_cage(
            obj,
            bvh,
            min_clearance=float(cfg.get("clearance", LAYER_EASE_M["boots"])),
            mask_fn=lambda p: p.x >= 0.0,
            smooth_iters=26,
            max_shift=0.022,
        )
        mirror_mesh_pair_on_x(obj)
        min_z_after = min(v.co.z for v in obj.data.vertices)
        for v in obj.data.vertices:
            v.co.z -= min_z_after
        obj.data.update()
        return

    # Full pair already (mira-boots, brenna-boots, selino-boots)
    y_min, y_max = float(co[:, 1].min()), float(co[:, 1].max())
    x_c = 0.5 * float(co[:, 0].min() + co[:, 0].max())
    sy = max(sz * 0.85, min(sz * 1.38, tgt_flen / max(1e-4, y_max - y_min)))
    co[:, 0] = (co[:, 0] - x_c) * (sz * 1.04)
    # Anchor heel (+Y) flush to Master heel (prevents overhanging sole behind Brenna's heel!)
    co[:, 1] = (co[:, 1] - y_max) * sy + tgt_ymax
    co[:, 2] = (co[:, 2] - z_min) * sz + target_z_bot

    for sign, target_xc in ((1.0, f_xc), (-1.0, -f_xc)):
        mask = co[:, 0] * sign > 0.005
        if mask.any():
            co[mask, 0] += target_xc - float(co[mask, 0].mean())

    taper_boot_upper_shaft(co, rig, body_pts, cfg, sides=(1.0, -1.0))

    for i, v in enumerate(obj.data.vertices):
        v.co = Vector((float(co[i, 0]), float(co[i, 1]), float(co[i, 2])))
    obj.data.update()
    fit_with_layered_cage(
        obj,
        bvh,
        min_clearance=float(cfg.get("clearance", LAYER_EASE_M["boots"])),
        smooth_iters=26,
        max_shift=0.022,
    )
    min_z_after = min(v.co.z for v in obj.data.vertices)
    for v in obj.data.vertices:
        v.co.z -= min_z_after
    obj.data.update()


def align_gloves(obj: bpy.types.Object, rig: bpy.types.Object, bvh: BVHTree, cfg: Dict) -> None:
    """Optionally mirror raw right glove to left, align wrist onto Master `leftHand`, then mirror pair to right."""
    if cfg.get("mirror_raw_right_to_left", False):
        bm = bmesh.new()
        bm.from_mesh(obj.data)
        for v in bm.verts:
            v.co.x = -v.co.x
        bmesh.ops.reverse_faces(bm, faces=bm.faces)
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        bm.to_mesh(obj.data)
        bm.free()
        obj.data.update()

    la_l = bone_pos(rig, "leftLowerArm")
    hd_l = bone_pos(rig, "leftHand")
    hd_l_tail = bone_pos(rig, "leftHand", tail=True)
    mid_tip = bone_pos(rig, "leftMiddleDistal", tail=True) if "leftMiddleDistal" in rig.data.bones else hd_l_tail
    thumb_p = bone_pos(rig, "leftThumbProximal") if "leftThumbProximal" in rig.data.bones else (hd_l + Vector((-0.02, -0.05, 0.0)))

    # Raw glove: z_max = flared gauntlet cuff, z_frac ~ 0.56 = narrow wrist, z_min = fingertips
    co = np.array([v.co[:] for v in obj.data.vertices], dtype=np.float32)
    z_min, z_max = float(co[:, 2].min()), float(co[:, 2].max())
    z_span = max(1e-4, z_max - z_min)
    wrist_z = z_min + 0.56 * z_span
    wrist_band = np.abs(co[:, 2] - wrist_z) < 0.05 * z_span
    w_cx = float(co[wrist_band, 0].mean()) if wrist_band.any() else 0.0
    w_cy = float(co[wrist_band, 1].mean()) if wrist_band.any() else 0.0
    cuff_band = co[:, 2] > z_max - 0.12 * z_span
    tip_band = co[:, 2] < z_min + 0.12 * z_span
    cuff_c = co[cuff_band].mean(axis=0)
    tip_c = co[tip_band].mean(axis=0)
    src_wrist_to_tip = Vector((float(tip_c[0] - w_cx), float(tip_c[1] - w_cy), float(tip_c[2] - wrist_z)))
    if src_wrist_to_tip.length < 1e-4:
        src_wrist_to_tip = Vector((0.0, 0.0, -1.0))

    # Scale so wrist -> fingertip matches Master leftHand -> leftMiddleDistal tail + 16 mm ease
    dst_hand_vec = mid_tip - hd_l
    dst_forearm_vec = hd_l - la_l
    dst_axis = (dst_hand_vec.normalized() * 0.65 + dst_forearm_vec.normalized() * 0.35).normalized()
    s = (dst_hand_vec.length + 0.026) / max(1e-4, wrist_z - z_min)

    # Shift wrist centroid to origin & uniformly scale
    co[:, 0] = (co[:, 0] - w_cx) * s
    co[:, 1] = (co[:, 1] - w_cy) * s
    co[:, 2] = (co[:, 2] - wrist_z) * s

    q = src_wrist_to_tip.normalized().rotation_difference(dst_axis)
    rot_m = np.array(q.to_matrix(), dtype=np.float32)
    co = co @ rot_m.T

    # Check thumb roll alignment around dst_axis (small 1D roll to match thumb_p direction)
    palm_band = (co[:, 2] < 0.01) & (np.linalg.norm(co, axis=1) < dst_hand_vec.length * 0.70)
    if palm_band.sum() > 20:
        # Project distal-ish thumb bulge perpendicular to dst_axis
        ax = np.array(dst_axis[:], dtype=np.float32)
        p_pts = co[palm_band]
        perp = p_pts - (p_pts @ ax)[:, None] * ax[None, :]
        norms = np.linalg.norm(perp, axis=1)
        top_p = perp[norms > np.percentile(norms, 85)]
        if len(top_p) > 5:
            cur_th = Vector(top_p.mean(axis=0).tolist())
            t_raw = thumb_p - hd_l
            tgt_th = t_raw - dst_axis * t_raw.dot(dst_axis)
            if cur_th.length > 0.005 and tgt_th.length > 0.005:
                ang = math.atan2(cur_th.cross(tgt_th).dot(dst_axis), cur_th.dot(tgt_th))
                # Snap cleanly within small roll offset (keeps natural hand orientation)
                roll = max(-math.pi, min(math.pi, ang))
                q_roll = Matrix.Rotation(roll, 3, dst_axis)
                co = co @ np.array(q_roll, dtype=np.float32).T

    # Anchor wrist centroid strictly onto Master leftHand bone!
    co[:, 0] += hd_l.x
    co[:, 1] += hd_l.y
    co[:, 2] += hd_l.z

    for i, v in enumerate(obj.data.vertices):
        v.co = Vector((float(co[i, 0]), float(co[i, 1]), float(co[i, 2])))
    obj.data.update()
    fit_with_layered_cage(
        obj,
        bvh,
        min_clearance=float(cfg.get("clearance", LAYER_EASE_M["gloves"])),
        mask_fn=lambda p: p.x > 0.20,
        smooth_iters=16,
        max_shift=0.016,
    )
    mirror_mesh_pair_on_x(obj)


# ---------------------------------------------------------------------------
# Conditional tuck-in shape keys + bone-isolated weights + morph transfer
# ---------------------------------------------------------------------------

def strip_mannequin_center_panel(obj: bpy.types.Object) -> int:
    """Remove Meshy's dark recessed mannequin torso bridge strictly behind open-front coat lapels."""
    co = np.array([v.co[:] for v in obj.data.vertices], dtype=np.float32)
    if len(co) == 0:
        return 0
    z_min, z_max = float(co[:, 2].min()), float(co[:, 2].max())
    z_span = max(1e-4, z_max - z_min)
    # Find front-most lapel Y across chest band so we only delete the RECESSED center panel behind lapels!
    chest_front = co[(co[:, 2] > z_min + 0.45 * z_span) & (co[:, 2] < z_min + 0.80 * z_span) & (np.abs(co[:, 0]) > 0.08) & (np.abs(co[:, 0]) < 0.24) & (co[:, 1] < 0.0)]
    if len(chest_front) < 20:
        return 0
    lapel_y = float(np.percentile(chest_front[:, 1], 10))
    y_cut = lapel_y + 0.008
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    bm.faces.ensure_lookup_table()
    to_del = []
    for f in bm.faces:
        c = f.calc_center_median()
        if c.z >= z_max - 0.08 * z_span:
            continue
        if abs(c.x) < 0.086 and c.y < 0.04 and c.y > y_cut:
            to_del.append(f)
    if to_del:
        bmesh.ops.delete(bm, geom=to_del, context="FACES")
        bm.to_mesh(obj.data)
        obj.data.update()
    bm.free()
    return len(to_del)


def bake_tuck_shapekey(
    obj: bpy.types.Object,
    rig: bpy.types.Object,
    tuck_key: str,
    bvh: Optional[BVHTree] = None,
    tuck_sleeves: bool = False,
    slot: str = "top",
) -> None:
    if not tuck_key:
        return
    if not obj.data.shape_keys:
        obj.shape_key_add(name="Basis", from_mix=False)
    sk = obj.shape_key_add(name=tuck_key, from_mix=False)
    co = np.array([v.co[:] for v in obj.data.vertices], dtype=np.float32)

    if tuck_key == "sd_tuck_boots":
        ll_l = bone_pos(rig, "leftLowerLeg")
        ll_r = bone_pos(rig, "rightLowerLeg")
        ft_l = bone_pos(rig, "leftFoot")
        ft_r = bone_pos(rig, "rightFoot")
        knee_z = ll_l.z
        ankle_z = ft_l.z
        leg_span = max(0.05, knee_z - ankle_z)
        lift_target_z = ankle_z + 0.075
        for i in range(len(co)):
            x, y, z = float(co[i, 0]), float(co[i, 1]), float(co[i, 2])
            if z >= knee_z + 0.005:
                continue
            w = smoothstep(knee_z + 0.005, knee_z - 0.055, z)
            knee_p = ll_l if x >= 0.0 else ll_r
            ank_p = ft_l if x >= 0.0 else ft_r
            t_leg = max(0.0, min(1.0, (knee_z - z) / leg_span))
            cx = knee_p.x + (ank_p.x - knee_p.x) * t_leg
            cy = knee_p.y + (ank_p.y - knee_p.y) * t_leg
            dx = x - cx
            dy = y - cy
            rad = math.hypot(dx, dy)
            if rad > 0.012:
                shrink = max(0.0, rad - 0.012) * 0.85 * w
                co[i, 0] -= (dx / rad) * shrink
                co[i, 1] -= (dy / rad) * shrink
            if z < lift_target_z:
                co[i, 2] += (lift_target_z - z) * w
    elif tuck_key == "sd_tuck_outerwear":
        neck_z = bone_pos(rig, "neck").z
        ua_x = abs(bone_pos(rig, "leftUpperArm").x)
        if bvh is not None and slot == "belt":
            # Keep the front knot and front wrap untouched inside open coats; tuck sides and back cleanly.
            for i in range(len(co)):
                x, y, z = float(co[i, 0]), float(co[i, 1]), float(co[i, 2])
                w_back = smoothstep(-0.08, 0.02, y)
                w_side = smoothstep(0.11, 0.16, abs(x))
                w_tuck = max(w_back, w_side)
                if w_tuck <= 0.001:
                    continue
                p = Vector((x, y, z))
                loc, nrm, _, _ = bvh.find_nearest(p)
                if loc is None or nrm is None:
                    continue
                signed = (p - loc).dot(nrm)
                target = 0.005
                if signed > target:
                    np_pt = loc + nrm * target
                    t_pt = p.lerp(np_pt, w_tuck)
                    co[i] = (t_pt.x, t_pt.y, t_pt.z)
        elif bvh is not None:
            # Pull inner top softly toward Body_Base + 6 mm (torso) / 5 mm (sleeves) so open-front chests
            # keep double-wall separation (no grey z-fighting facets) while clearing outerwear bulk.
            for i in range(len(co)):
                x, y, z = float(co[i, 0]), float(co[i, 1]), float(co[i, 2])
                if z > neck_z - 0.004:
                    continue
                is_sleeve = abs(x) > ua_x * 0.98
                if is_sleeve and not tuck_sleeves:
                    continue
                w_neck = smoothstep(neck_z - 0.004, neck_z - 0.032, z)
                p = Vector((x, y, z))
                loc, nrm, _, _ = bvh.find_nearest(p)
                if loc is None or nrm is None:
                    continue
                signed = (p - loc).dot(nrm)
                target = 0.005 if is_sleeve else 0.006
                if signed > target:
                    excess = (signed - target) * 0.78 * w_neck
                    t_pt = p - nrm * excess
                    co[i] = (t_pt.x, t_pt.y, t_pt.z)
        else:
            for i in range(len(co)):
                x, y = float(co[i, 0]), float(co[i, 1])
                rad = math.hypot(x, y)
                if rad > 0.03:
                    shrink = min(0.024, rad * 0.22)
                    co[i, 0] -= (x / rad) * shrink
                    co[i, 1] -= (y / rad) * shrink
    elif tuck_key == "sd_tuck_gloves":
        hd_l = bone_pos(rig, "leftHand")
        hd_r = bone_pos(rig, "rightHand")
        la_l = bone_pos(rig, "leftLowerArm")
        la_r = bone_pos(rig, "rightLowerArm")
        for i in range(len(co)):
            p = Vector((float(co[i, 0]), float(co[i, 1]), float(co[i, 2])))
            if abs(p.x) < 0.22:
                continue
            if p.x >= 0.0:
                d = (p - hd_l).length
                center = la_l.lerp(hd_l, 0.7)
            else:
                d = (p - hd_r).length
                center = la_r.lerp(hd_r, 0.7)
            if d < 0.19:
                w = smoothstep(0.19, 0.06, d)
                off = p - center
                if off.length > 0.01:
                    co[i] = np.array((p - off.normalized() * (0.008 * w))[:], dtype=np.float32)

    sk.data.foreach_set("co", co.ravel())
    sk.value = 0.0


def project_param_on_segment(p: Vector, a: Vector, b: Vector) -> Tuple[float, float]:
    ab = b - a
    denom = ab.dot(ab)
    if denom < 1e-8:
        return 0.0, (p - a).length
    t = max(0.0, min(1.0, (p - a).dot(ab) / denom))
    proj = a + ab * t
    return t, (p - proj).length


def assign_bone_axis_sleeve_weights(
    obj: bpy.types.Object,
    rig: bpy.types.Object,
    short_sleeve: bool = False,
) -> None:
    """
    CC-13 Bone-Axis Segment-Projection sleeve skinning replacing POLYINTERP_NEAREST on arms.
    Projects sleeve vertices onto `Shoulder -> UpperArm -> LowerArm -> Hand` with a C1 ±4 cm
    elbow blend and 3-pass welded Laplacian weight smoothing.
    Short sleeves (`short_sleeve=True`) strictly force 0.0% LowerArm and 0.0% Hand weight.
    """
    hips_z = bone_pos(rig, "hips").z
    sh_l, ua_l, la_l, hd_l = (
        bone_pos(rig, "leftShoulder"),
        bone_pos(rig, "leftUpperArm"),
        bone_pos(rig, "leftLowerArm"),
        bone_pos(rig, "leftHand"),
    )
    sh_r, ua_r, la_r, hd_r = (
        bone_pos(rig, "rightShoulder"),
        bone_pos(rig, "rightUpperArm"),
        bone_pos(rig, "rightLowerArm"),
        bone_pos(rig, "rightHand"),
    )
    arm_names = (
        "leftShoulder", "leftUpperArm", "leftLowerArm", "leftHand",
        "rightShoulder", "rightUpperArm", "rightLowerArm", "rightHand",
    )
    vg_map: Dict[str, bpy.types.VertexGroup] = {}
    for nm in arm_names:
        if nm in rig.data.bones:
            vg = obj.vertex_groups.get(nm) or obj.vertex_groups.new(name=nm)
            vg_map[nm] = vg

    ua_x_gate = abs(ua_l.x) * 0.78
    elbow_blend = 0.040
    z_floor = hips_z + 0.06
    z_ceil = max(sh_l.z, ua_l.z) + 0.14

    vert_weights: Dict[int, Dict[str, float]] = {}
    sleeve_vids: Set[int] = set()

    for v in obj.data.vertices:
        p = v.co
        if abs(p.x) < ua_x_gate or p.z < z_floor or p.z > z_ceil:
            continue
        side_prefix = "left" if p.x >= 0.0 else "right"
        sh, ua, la, hd = (sh_l, ua_l, la_l, hd_l) if p.x >= 0.0 else (sh_r, ua_r, la_r, hd_r)
        t_ua, d_ua = project_param_on_segment(p, ua, la)
        t_la, d_la = project_param_on_segment(p, la, hd)
        if min(d_ua, d_la) > 0.16:
            continue
        # Signed distance along arm past elbow toward wrist.
        la_dir = (hd - la).normalized() if (hd - la).length > 1e-5 else Vector((1.0 if p.x >= 0 else -1.0, 0.0, 0.0))
        ua_dir = (la - ua).normalized() if (la - ua).length > 1e-5 else la_dir
        arm_axis_mid = (ua_dir + la_dir)
        arm_axis_mid = arm_axis_mid.normalized() if arm_axis_mid.length > 1e-5 else ua_dir
        elbow_s = (p - la).dot(arm_axis_mid)

        # Blend Shoulder -> UpperArm across deltoid cap.
        w_sh_cap = 1.0 - smoothstep(0.0, 0.08, (p - ua).dot(ua_dir))
        # Blend UpperArm -> LowerArm strictly across ±4 cm elbow zone (0 on short sleeves!).
        w_lower = 0.0 if short_sleeve else smoothstep(-elbow_blend, elbow_blend, elbow_s)
        w_hand = 0.0 if short_sleeve else smoothstep(0.76, 1.0, t_la) * w_lower

        raw: Dict[str, float] = {
            f"{side_prefix}Shoulder": w_sh_cap * (1.0 - w_lower) * 0.45,
            f"{side_prefix}UpperArm": (1.0 - w_sh_cap * 0.45) * (1.0 - w_lower),
        }
        if not short_sleeve:
            raw[f"{side_prefix}LowerArm"] = max(0.0, w_lower - w_hand)
            raw[f"{side_prefix}Hand"] = w_hand
        # Smooth seam from torso weights into sleeve across [0.78, 0.98] * ua_x
        sleeve_mix = smoothstep(ua_x_gate, abs(ua_l.x) * 0.98, abs(p.x))
        existing: Dict[str, float] = {}
        for g in v.groups:
            gn = obj.vertex_groups[g.group].name
            if short_sleeve and ("LowerArm" in gn or "Hand" in gn):
                continue
            existing[gn] = float(g.weight)
        combined: Dict[str, float] = {}
        for k, val in existing.items():
            combined[k] = combined.get(k, 0.0) + val * (1.0 - sleeve_mix)
        for k, val in raw.items():
            if val > 1e-4:
                combined[k] = combined.get(k, 0.0) + val * sleeve_mix
        vert_weights[v.index] = combined
        sleeve_vids.add(v.index)

    if not sleeve_vids:
        if short_sleeve:
            for v in obj.data.vertices:
                bad = [(g.group, float(g.weight)) for g in v.groups if "LowerArm" in obj.vertex_groups[g.group].name or "Hand" in obj.vertex_groups[g.group].name]
                if not bad:
                    continue
                for gi, _ in bad:
                    obj.vertex_groups[gi].remove([v.index])
                ua_name = "leftUpperArm" if v.co.x >= 0.0 else "rightUpperArm"
                if ua_name in rig.data.bones:
                    vg = obj.vertex_groups.get(ua_name) or obj.vertex_groups.new(name=ua_name)
                    vg.add([v.index], sum(w for _, w in bad), "ADD")
        return

    # 3-pass welded Laplacian weight smoothing strictly across sleeve vertices.
    v2c, adj, c_count = build_welded_adjacency(obj)
    sleeve_clusters = {v2c[vi] for vi in sleeve_vids}
    c_weights: List[Dict[str, float]] = [{} for _ in range(c_count)]
    c_counts = [0] * c_count
    for vi in sleeve_vids:
        cid = v2c[vi]
        c_counts[cid] += 1
        for k, val in vert_weights[vi].items():
            c_weights[cid][k] = c_weights[cid].get(k, 0.0) + val
    for cid in sleeve_clusters:
        cnt = max(1, c_counts[cid])
        for k in list(c_weights[cid].keys()):
            c_weights[cid][k] /= cnt

    for _ in range(3):
        next_cw: Dict[int, Dict[str, float]] = {}
        for cid in sleeve_clusters:
            nbs = [nb for nb in adj[cid] if nb in sleeve_clusters]
            if not nbs:
                continue
            acc: Dict[str, float] = {}
            for k, val in c_weights[cid].items():
                acc[k] = acc.get(k, 0.0) + val * 0.55
            nb_scale = 0.45 / len(nbs)
            for nb in nbs:
                for k, val in c_weights[nb].items():
                    acc[k] = acc.get(k, 0.0) + val * nb_scale
            next_cw[cid] = acc
        for cid, acc in next_cw.items():
            c_weights[cid] = acc

    # Write top-4 normalized weights back (strictly 0% LowerArm/Hand when short_sleeve=True).
    for vi in sleeve_vids:
        v = obj.data.vertices[vi]
        for g in list(v.groups):
            obj.vertex_groups[g.group].remove([vi])
        wdict = c_weights[v2c[vi]]
        items = [
            (k, val)
            for k, val in wdict.items()
            if val > 1e-4 and (not short_sleeve or ("LowerArm" not in k and "Hand" not in k))
        ]
        items.sort(key=lambda pair: pair[1], reverse=True)
        items = items[:4]
        wsum = sum(val for _, val in items)
        if wsum <= 1e-6:
            continue
        for k, val in items:
            vg = obj.vertex_groups.get(k) or obj.vertex_groups.new(name=k)
            vg.add([vi], val / wsum, "REPLACE")

    if short_sleeve:
        # Guarantee strictly 0.0% LowerArm/Hand weight on EVERY vertex of short-sleeve pieces.
        for v in obj.data.vertices:
            bad = [(g.group, float(g.weight)) for g in v.groups if "LowerArm" in obj.vertex_groups[g.group].name or "Hand" in obj.vertex_groups[g.group].name]
            if not bad:
                continue
            for gi, _ in bad:
                obj.vertex_groups[gi].remove([v.index])
            keep = [(g.group, float(g.weight)) for g in v.groups if g.weight > 1e-4]
            ua_name = "leftUpperArm" if v.co.x >= 0.0 else "rightUpperArm"
            if ua_name in rig.data.bones:
                ua_vg = obj.vertex_groups.get(ua_name) or obj.vertex_groups.new(name=ua_name)
                ua_w = sum(w for _, w in bad)
                keep.append((ua_vg.index, ua_w))
            merged: Dict[int, float] = {}
            for gi, gw in keep:
                merged[gi] = merged.get(gi, 0.0) + gw
            wsum = sum(merged.values())
            if wsum > 1e-6:
                for gi, gw in sorted(merged.items(), key=lambda pair: pair[1], reverse=True)[:4]:
                    obj.vertex_groups[gi].add([v.index], gw / wsum, "REPLACE")


def bake_cloth_max_distance_mask(
    obj: bpy.types.Object,
    rig: bpy.types.Object,
    cfg: Dict,
) -> Optional[np.ndarray]:
    """Compute per-vertex [0.0..1.0] Max Distance mask for CC-12 Slice 2 Solavis XPBD cloth."""
    spec = cfg.get("cloth_sim")
    if not spec:
        return None
    kind = spec["kind"]
    n = len(obj.data.vertices)
    if n == 0:
        return None
    mask = np.zeros(n, dtype=np.float32)
    co = np.array([v.co[:] for v in obj.data.vertices], dtype=np.float32)
    z_min = float(co[:, 2].min())
    hips_z = bone_pos(rig, "hips").z
    neck_z = bone_pos(rig, "neck").z
    ua_x = abs(bone_pos(rig, "leftUpperArm").x)

    if kind in ("coat", "skirt"):
        lock_z = hips_z + (0.02 if kind == "coat" else -0.02)
        span = max(0.08, lock_z - z_min)
        for i in range(n):
            x, z = float(co[i, 0]), float(co[i, 2])
            # Strictly pin shoulders, torso, and sleeves (0 mm drift from Anim-Mesh).
            if z >= lock_z or abs(x) > ua_x * 1.45:
                continue
            t = max(0.0, min(1.0, (lock_z - z) / span))
            mask[i] = t * t * (3.0 - 2.0 * t)
    elif kind == "sash":
        lock_z = hips_z + 0.015
        span = max(0.08, lock_z - z_min)
        for i in range(n):
            z = float(co[i, 2])
            if z >= lock_z:
                continue
            t = max(0.0, min(1.0, (lock_z - z) / span))
            mask[i] = 0.85 * (t * t * (3.0 - 2.0 * t))
    elif kind == "braid":
        lock_z = neck_z + 0.015
        span = max(0.06, lock_z - z_min)
        for i in range(n):
            y, z = float(co[i, 1]), float(co[i, 2])
            if z >= lock_z or y > -0.01:
                continue
            t = max(0.0, min(1.0, (lock_z - z) / span))
            mask[i] = 0.65 * (t * t * (3.0 - 2.0 * t))
    return mask


def transfer_weights_and_morphs(
    obj: bpy.types.Object,
    body_obj: bpy.types.Object,
    rig: bpy.types.Object,
    slot: str,
    cfg: Optional[Dict] = None,
) -> int:
    # Ensure armature parent
    obj.parent = rig
    obj.matrix_parent_inverse = rig.matrix_world.inverted()

    if slot == "hair":
        # Rigid clean head skinning (zero neck/shoulder pulling on hairstyles)
        vg = obj.vertex_groups.new(name="head")
        vg.add(list(range(len(obj.data.vertices))), 1.0, "REPLACE")
    else:
        # Allowed bone groups per slot (prevents sleeves pulling hips or boots pulling opposite leg)
        allowed_substrings: Tuple[str, ...]
        if slot == "boots":
            allowed_substrings = ("UpperLeg", "LowerLeg", "Foot", "Toes")
        elif slot == "bottom":
            allowed_substrings = ("hips", "spine", "UpperLeg", "LowerLeg", "Foot")
        elif slot == "belt":
            allowed_substrings = ("hips", "spine", "UpperLeg")
        elif slot == "gloves":
            allowed_substrings = ("LowerArm", "Hand", "Thumb", "Index", "Middle", "Ring", "Little")
        elif slot == "top":
            allowed_substrings = ("hips", "spine", "chest", "upperChest", "neck", "Shoulder", "UpperArm", "LowerArm", "Hand")
        else:
            allowed_substrings = (
                "hips", "spine", "chest", "upperChest", "neck",
                "Shoulder", "UpperArm", "LowerArm", "Hand", "UpperLeg", "LowerLeg",
            )
        bpy.ops.object.select_all(action="DESELECT")
        obj.select_set(True)
        bpy.context.view_layer.objects.active = obj
        dt = obj.modifiers.new(name="DT_Weights", type="DATA_TRANSFER")
        dt.object = body_obj
        dt.use_vert_data = True
        dt.data_types_verts = {"VGROUP_WEIGHTS"}
        dt.vert_mapping = "POLYINTERP_NEAREST"
        dt.layers_vgroup_select_src = "ALL"
        dt.layers_vgroup_select_dst = "NAME"
        bpy.ops.object.datalayout_transfer(modifier=dt.name)
        bpy.ops.object.modifier_apply(modifier=dt.name)

        # Prune disallowed groups per slot + limit to 4 bones + normalize
        # Capture plain (group_idx, weight) tuples BEFORE mutating vertex groups!
        keep_indices: Set[int] = set()
        arm_only_indices: Set[int] = set()
        for vg in obj.vertex_groups:
            if any(sub in vg.name for sub in allowed_substrings):
                keep_indices.add(vg.index)
            if slot == "outerwear" and any(sub in vg.name for sub in ("Shoulder", "UpperArm", "LowerArm", "Hand")):
                arm_only_indices.add(vg.index)
        ua_x_cut = abs(bone_pos(rig, "leftUpperArm").x) * 1.12
        hips_z_cut = bone_pos(rig, "hips").z + 0.08
        allowed_bone_heads = [
            (vg.index, bone_pos(rig, vg.name))
            for vg in obj.vertex_groups
            if vg.index in keep_indices and vg.name in rig.data.bones
        ]
        arm_bone_heads = [
            (vg.index, bone_pos(rig, vg.name))
            for vg in obj.vertex_groups
            if vg.index in arm_only_indices and vg.name in rig.data.bones
        ]
        for v in obj.data.vertices:
            all_groups = [(int(g.group), float(g.weight)) for g in v.groups]
            if slot == "outerwear" and abs(v.co.x) > ua_x_cut and v.co.z > hips_z_cut and arm_only_indices:
                allowed_v = arm_only_indices
                fb_bones = arm_bone_heads or allowed_bone_heads
            else:
                allowed_v = keep_indices
                fb_bones = allowed_bone_heads
            kept = [(gi, gw) for gi, gw in all_groups if gi in allowed_v and gw > 1e-4]
            kept.sort(key=lambda pair: pair[1], reverse=True)
            kept = kept[:4]
            wsum = sum(gw for _, gw in kept)
            for gi, _ in all_groups:
                obj.vertex_groups[gi].remove([v.index])
            if wsum <= 1e-6:
                if fb_bones:
                    nearest_gi, _ = min(fb_bones, key=lambda pair: (v.co - pair[1]).length)
                    obj.vertex_groups[nearest_gi].add([v.index], 1.0, "REPLACE")
                continue
            for gi, gw in kept:
                obj.vertex_groups[gi].add([v.index], gw / wsum, "REPLACE")

        if cfg and cfg.get("has_sleeves") and slot in ("top", "outerwear"):
            assign_bone_axis_sleeve_weights(obj, rig, short_sleeve=bool(cfg.get("short_sleeve", False)))

    # Add Armature modifier AFTER Data Transfer is applied
    arm_mod = obj.modifiers.new(name="Armature", type="ARMATURE")
    arm_mod.object = rig

    # Cross-body smooth k-NN morph transfer (species + body + face presets)
    if not body_obj.data.shape_keys:
        return len(obj.data.shape_keys.key_blocks) - 1 if obj.data.shape_keys else 0
    b_basis = body_obj.data.shape_keys.key_blocks["Basis"]
    b_n = len(body_obj.data.vertices)
    b_pos = np.empty(b_n * 3, dtype=np.float32)
    b_basis.data.foreach_get("co", b_pos)
    b_pos = b_pos.reshape((b_n, 3))
    b_mw = body_obj.matrix_world
    b_world = [b_mw @ Vector((float(b_pos[i, 0]), float(b_pos[i, 1]), float(b_pos[i, 2]))) for i in range(b_n)]

    kd = KDTree(b_n)
    for i, wp in enumerate(b_world):
        kd.insert(wp, i)
    kd.balance()

    g_n = len(obj.data.vertices)
    g_base = np.array([v.co[:] for v in obj.data.vertices], dtype=np.float32)
    # Precompute 6 nearest body vertices & inverse-distance weights
    k = 6
    nb_idx = np.empty((g_n, k), dtype=np.int32)
    nb_w = np.empty((g_n, k), dtype=np.float32)
    for gi in range(g_n):
        hits = kd.find_n(Vector((float(g_base[gi, 0]), float(g_base[gi, 1]), float(g_base[gi, 2]))), k)
        ws = [1.0 / max(0.008, d) for _, _, d in hits]
        ws_sum = sum(ws)
        for j, (_, bi, _) in enumerate(hits):
            nb_idx[gi, j] = bi
            nb_w[gi, j] = ws[j] / ws_sum

    prefixes = HAIR_MORPH_PREFIXES if slot == "hair" else MORPH_TRANSFER_PREFIXES
    if not obj.data.shape_keys:
        obj.shape_key_add(name="Basis", from_mix=False)
    sk_count = 0
    tmp_buf = np.empty(b_n * 3, dtype=np.float32)
    for kb in body_obj.data.shape_keys.key_blocks:
        if kb.name == "Basis" or not kb.name.startswith(prefixes):
            continue
        kb.data.foreach_get("co", tmp_buf)
        b_delta = tmp_buf.reshape((b_n, 3)) - b_pos
        if float(np.abs(b_delta).max()) < 0.0008:
            continue
        g_delta = (b_delta[nb_idx] * nb_w[:, :, None]).sum(axis=1)
        if float(np.linalg.norm(g_delta, axis=1).max()) < 0.0008:
            continue
        g_sk = obj.shape_key_add(name=kb.name, from_mix=False)
        g_sk.data.foreach_set("co", (g_base + g_delta).ravel())
        g_sk.value = 0.0
        sk_count += 1
    if obj.data.shape_keys:
        for kb_all in obj.data.shape_keys.key_blocks:
            if kb_all.name != "Basis":
                kb_all.value = 0.0
        obj.active_shape_key_index = 0
    return sk_count + (len(obj.data.shape_keys.key_blocks) - 1 - sk_count)


# ---------------------------------------------------------------------------
# Per-slot exact 13,872-vertex Body-Hide-Mask computation
# ---------------------------------------------------------------------------

def read_vrm_skin_positions(vrm_path: Path) -> Tuple[np.ndarray, List[Set[int]]]:
    raw = vrm_path.read_bytes()
    jlen = struct.unpack_from("<I", raw, 12)[0]
    gltf = json.loads(raw[20 : 20 + jlen].decode("utf-8"))
    bin_off = 20 + jlen + 8
    mesh = next(m for m in gltf["meshes"] if "Body_Base" in m.get("name", ""))
    prim0 = mesh["primitives"][0]
    acc = gltf["accessors"][prim0["attributes"]["POSITION"]]
    bv = gltf["bufferViews"][acc["bufferView"]]
    off = bin_off + bv.get("byteOffset", 0) + acc.get("byteOffset", 0)
    cnt = int(acc["count"])
    arr = np.frombuffer(raw, dtype="<f4", count=cnt * 3, offset=off).reshape((cnt, 3)).copy()
    # Build 1-ring vertex adjacency across all triangle primitives sharing prim0's POSITION accessor.
    pos_idx = prim0["attributes"]["POSITION"]
    adj: List[Set[int]] = [set() for _ in range(cnt)]
    for prim in mesh["primitives"]:
        if "indices" not in prim or prim.get("mode", 4) != 4:
            continue
        if prim["attributes"].get("POSITION") != pos_idx:
            continue
        i_acc = gltf["accessors"][prim["indices"]]
        if int(i_acc["count"]) % 3 != 0:
            continue
        i_bv = gltf["bufferViews"][i_acc["bufferView"]]
        i_off = bin_off + i_bv.get("byteOffset", 0) + i_acc.get("byteOffset", 0)
        ctype = int(i_acc["componentType"])
        dtype = "<u2" if ctype == 5123 else ("<u4" if ctype == 5125 else "u1")
        idx = np.frombuffer(raw, dtype=dtype, count=int(i_acc["count"]), offset=i_off).reshape((-1, 3))
        for a, b, c in idx:
            ia, ib, ic = int(a), int(b), int(c)
            adj[ia].add(ib); adj[ia].add(ic)
            adj[ib].add(ia); adj[ib].add(ic)
            adj[ic].add(ia); adj[ic].add(ib)
    # glTF Y-up (x, y, z) -> Blender Z-up (x, -z, y)
    return np.column_stack([arr[:, 0], -arr[:, 2], arr[:, 1]]).astype(np.float32), adj


def compute_slot_body_hide_mask(
    vrm_skin_pos: np.ndarray,
    body_obj: bpy.types.Object,
    garment_obj: bpy.types.Object,
    rig: bpy.types.Object,
    cfg: Dict,
    vrm_adj: Optional[List[Set[int]]] = None,
) -> Optional[Dict]:
    slot = cfg["slot"]
    if slot in ("hair", "belt"):
        return None
    n = len(vrm_skin_pos)
    bm = bmesh.new()
    bm.from_mesh(garment_obj.data)
    bmesh.ops.triangulate(bm, faces=bm.faces)
    bvh = BVHTree.FromBMesh(bm)
    bm.free()

    # Map each VRM skin vertex to its nearest Body_Base outward normal for ray-cast checks
    body_mw = body_obj.matrix_world
    body_rot = body_mw.to_3x3()
    body_verts = body_obj.data.vertices
    kd_body = KDTree(len(body_verts))
    body_norms: List[Vector] = []
    for bi, bv in enumerate(body_verts):
        kd_body.insert(body_mw @ bv.co, bi)
        bn = body_rot @ bv.normal
        if bn.length > 1e-6:
            bn.normalize()
        else:
            bn = Vector((0.0, -1.0, 0.0))
        body_norms.append(bn)
    kd_body.balance()

    def ray_hits(origin: Vector, direction: Vector, dist_max: float) -> bool:
        loc, _, _, _ = bvh.ray_cast(origin, direction, dist_max)
        return loc is not None

    neck_z = bone_pos(rig, "neck").z
    hips_z = bone_pos(rig, "hips").z
    knee_z = bone_pos(rig, "leftLowerLeg").z
    ua_l = bone_pos(rig, "leftUpperArm")
    la_l = bone_pos(rig, "leftLowerArm")
    hd_l = bone_pos(rig, "leftHand")
    ua_r = bone_pos(rig, "rightUpperArm")
    la_r = bone_pos(rig, "rightLowerArm")
    hd_r = bone_pos(rig, "rightHand")
    raw_hidden = [False] * n
    arm_forced = [False] * n
    arm_seg_cfg = cfg.get("hide_arm_segment")

    def sleeve_arm_x(slot_name: str) -> float:
        sleeve_mult = float(cfg.get("sleeve_len_mult", 0.90 if slot_name == "outerwear" else 0.65))
        if cfg.get("sleeve_align_to_hand"):
            return abs(ua_l.x) + (abs(hd_l.x) - abs(ua_l.x)) * min(0.94, sleeve_mult)
        return abs(ua_l.x) + (abs(la_l.x) - abs(ua_l.x)) * min(
            1.0,
            max(0.45, sleeve_mult) if slot_name == "outerwear" else max(0.28, sleeve_mult - 0.12),
        )

    for i in range(n):
        x, y, z = float(vrm_skin_pos[i, 0]), float(vrm_skin_pos[i, 1]), float(vrm_skin_pos[i, 2])
        p = Vector((x, y, z))
        # Never hide head/face/neck above collarbone (clears high scarf/collar rims cleanly)
        if z >= neck_z - 0.036:
            continue
        if arm_seg_cfg is not None:
            seg_min, seg_max = float(arm_seg_cfg[0]), float(arm_seg_cfg[1])
            in_open_chest = abs(x) < abs(ua_l.x) * 0.85 and y < 0.0 and z > ua_l.z - 0.03
            if not in_open_chest:
                ua, la, hd = (ua_l, la_l, hd_l) if x >= 0.0 else (ua_r, la_r, hd_r)
                ua_vec = la - ua
                ua_len_sq = ua_vec.dot(ua_vec)
                if ua_len_sq > 1e-6:
                    t_ua = (p - ua).dot(ua_vec) / ua_len_sq
                    perp_ua = (p - (ua + ua_vec * max(0.0, min(1.0, t_ua)))).length
                    if seg_min <= t_ua <= min(1.0, seg_max) and perp_ua <= 0.115:
                        arm_forced[i] = True
                        raw_hidden[i] = True
                        continue
                if seg_max > 1.0:
                    la_vec = hd - la
                    la_len_sq = la_vec.dot(la_vec)
                    if la_len_sq > 1e-6:
                        t_la = (p - la).dot(la_vec) / la_len_sq
                        perp_la = (p - (la + la_vec * max(0.0, min(1.0, t_la)))).length
                        if -0.08 <= t_la <= (seg_max - 1.0) and perp_la <= 0.095:
                            arm_forced[i] = True
                            raw_hidden[i] = True
                            continue
        _, bi, _ = kd_body.find(p)
        bn = body_norms[bi]
        ray_orig = p - bn * 0.005
        if slot == "boots":
            if z > knee_z + 0.02:
                continue
            if z <= 0.14:
                loc, _, _, dist = bvh.find_nearest(p)
                if loc is not None and dist < 0.18:
                    raw_hidden[i] = True
            elif z <= knee_z - 0.035 and ray_hits(ray_orig, bn, 0.085):
                raw_hidden[i] = True
        elif slot == "bottom":
            if z > hips_z + 0.085 or z < 0.060:
                continue
            if ray_hits(ray_orig, bn, 0.075):
                raw_hidden[i] = True
        elif slot == "gloves":
            if abs(x) < abs(la_l.x) + (abs(hd_l.x) - abs(la_l.x)) * 0.30:
                continue
            hand_dist = min((p - hd_l).length, (p - hd_r).length)
            if ray_hits(ray_orig, bn, 0.045):
                raw_hidden[i] = True
            elif abs(x) >= abs(hd_l.x) - 0.055 or hand_dist < 0.22:
                loc, _, _, dist = bvh.find_nearest(p)
                if loc is not None and dist < 0.060:
                    raw_hidden[i] = True
        elif slot == "top":
            if z < hips_z - 0.010:
                continue
            in_sleeve_zone = False
            if cfg.get("has_sleeves"):
                max_arm_x = sleeve_arm_x("top")
                if abs(x) > max_arm_x:
                    continue
                in_sleeve_zone = abs(x) >= abs(ua_l.x) * 0.82
            elif abs(x) > abs(ua_l.x) * 0.96:
                continue
            if in_sleeve_zone:
                if not (ray_hits(ray_orig, bn, 0.095) or ray_hits(p + bn * 0.018, -bn, 0.055)):
                    continue
            elif not ray_hits(ray_orig, bn, 0.065):
                continue
            # Preserve bare collarbone/chest skin inside V-necklines
            if y < 0.0 and z > hips_z + 0.20 and not ray_hits(ray_orig + Vector((0.0, 0.0, 0.015)), bn, 0.065):
                continue
            raw_hidden[i] = True
        elif slot == "outerwear":
            # Open-front coats keep front torso unhidden so inner top/corset & neckline show cleanly!
            if cfg.get("open_front") and abs(x) < 0.125 and y < 0.0 and z > hips_z - 0.05:
                continue
            in_sleeve_zone = False
            if cfg.get("sleeveless"):
                if abs(x) > abs(ua_l.x) * 0.94:
                    continue
            else:
                # Never hide bare forearms/elbows below actual sleeve reach!
                max_arm_x = sleeve_arm_x("outerwear")
                if abs(x) > max_arm_x:
                    continue
                in_sleeve_zone = bool(cfg.get("has_sleeves")) and abs(x) >= abs(ua_l.x) * 0.82
            if z < hips_z - 0.02 and not cfg.get("cover_underwear"):
                continue
            if z < knee_z + 0.05:
                continue
            if in_sleeve_zone:
                if not (ray_hits(ray_orig, bn, 0.095) or ray_hits(p + bn * 0.018, -bn, 0.055)):
                    continue
            elif not ray_hits(ray_orig, bn, 0.095):
                continue
            if y < 0.0 and z > hips_z + 0.22 and not ray_hits(ray_orig + Vector((0.0, 0.0, 0.012)), bn, 0.095):
                continue
            raw_hidden[i] = True

    # Erode open-edge garment masks (top/outerwear) by 1 vertex ring so deleting hidden verts
    # never rips sawtooth holes into adjacent visible skin along V-necks, straps, or hems.
    # Keep vertices deep inside covered sleeves un-eroded so deltoid/bicep/elbow skin stays hidden.
    final_hidden = raw_hidden
    if vrm_adj is not None and slot in ("top", "outerwear"):
        has_slv = bool(cfg.get("has_sleeves"))
        slv_max_x = sleeve_arm_x(slot)
        final_hidden = []
        for i in range(n):
            if not raw_hidden[i]:
                final_hidden.append(False)
                continue
            if arm_forced[i]:
                final_hidden.append(True)
                continue
            ax = abs(float(vrm_skin_pos[i, 0]))
            deep_in_sleeve = has_slv and ax >= abs(ua_l.x) * 0.84 and ax <= slv_max_x - 0.020
            final_hidden.append(True if deep_in_sleeve else all(raw_hidden[j] for j in vrm_adj[i]))
        # Sync UV-seam duplicate vertices so one side of a seam never hides while its twin stays visible.
        pos_groups: Dict[Tuple[int, int, int], List[int]] = {}
        for i in range(n):
            key = (
                int(round(float(vrm_skin_pos[i, 0]) * 100000.0)),
                int(round(float(vrm_skin_pos[i, 1]) * 100000.0)),
                int(round(float(vrm_skin_pos[i, 2]) * 100000.0)),
            )
            pos_groups.setdefault(key, []).append(i)
        for idxs in pos_groups.values():
            if len(idxs) > 1 and not all(final_hidden[k] for k in idxs):
                if any(arm_forced[k] for k in idxs):
                    for k in idxs:
                        final_hidden[k] = True
                else:
                    for k in idxs:
                        final_hidden[k] = False

    bits = bytearray((n + 7) // 8)
    hidden_count = 0
    for i, flag in enumerate(final_hidden):
        if flag:
            bits[i >> 3] |= 1 << (i & 7)
            hidden_count += 1

    print(f"    [mask] {slot}: hidden={hidden_count}/{n}")
    return {
        "vertexCount": n,
        "bitsetBase64": base64.b64encode(bytes(bits)).decode("ascii"),
        "coverUnderwear": bool(cfg.get("cover_underwear", False)),
    }


def export_part_glb(
    rig: bpy.types.Object,
    obj: bpy.types.Object,
    out_path: Path,
    meta: Dict,
    quality_tier: str = "lite",
    cloth_maxdist: Optional[np.ndarray] = None,
) -> Tuple[int, int]:
    check_co = np.array([v.co[:] for v in obj.data.vertices], dtype=np.float32)
    if not np.isfinite(check_co).all():
        raise RuntimeError(f"Non-finite vertex coordinates in {obj.name}")
    out_path.parent.mkdir(parents=True, exist_ok=True)
    bpy.ops.object.select_all(action="DESELECT")
    rig.select_set(True)
    obj.select_set(True)
    bpy.context.view_layer.objects.active = rig
    img_kwargs = (
        {"export_image_format": "WEBP", "export_image_quality": 86, "export_image_webp_fallback": False}
        if quality_tier == "showcase"
        else {"export_image_format": "JPEG", "export_jpeg_quality": 78}
    )
    bpy.ops.export_scene.gltf(
        filepath=str(out_path),
        export_format="GLB",
        use_selection=True,
        export_yup=True,
        export_apply=False,
        export_texcoords=True,
        export_normals=True,
        export_materials="EXPORT",
        export_skins=True,
        export_morph=True,
        export_morph_normal=False,
        export_morph_tangent=False,
        export_extras=True,
        **img_kwargs,
    )
    raw = out_path.read_bytes()
    jlen = struct.unpack_from("<I", raw, 12)[0]
    gltf = json.loads(raw[20 : 20 + jlen].decode("utf-8"))
    if any("neutral_bone" in (n.get("name") or "") for n in gltf.get("nodes", [])):
        raise RuntimeError(f"Exported GLB {out_path.name} contains unweighted dummy neutral_bone")
    for gm in gltf.get("meshes", []):
        if "weights" in gm and isinstance(gm["weights"], list):
            gm["weights"] = [0.0] * len(gm["weights"])
    bin_off = 20 + jlen + 8
    bin_len = struct.unpack_from("<I", raw, 20 + jlen)[0]
    bin_data = bytearray(raw[bin_off : bin_off + bin_len])

    if cloth_maxdist is not None and len(cloth_maxdist) == len(obj.data.vertices):
        # Match every exported glTF Y-up POSITION vertex to its exact Blender Z-up source vertex.
        src_kd = KDTree(len(obj.data.vertices))
        for si, sv in enumerate(obj.data.vertices):
            src_kd.insert(Vector((sv.co.x, sv.co.z, -sv.co.y)), si)
        src_kd.balance()
        for gm in gltf.get("meshes", []):
            for prim in gm.get("primitives", []):
                pos_idx = prim.get("attributes", {}).get("POSITION")
                if pos_idx is None:
                    continue
                p_acc = gltf["accessors"][pos_idx]
                p_bv = gltf["bufferViews"][p_acc["bufferView"]]
                p_off = p_bv.get("byteOffset", 0) + p_acc.get("byteOffset", 0)
                p_cnt = int(p_acc["count"])
                p_arr = np.frombuffer(bytes(bin_data), dtype="<f4", count=p_cnt * 3, offset=p_off).reshape((p_cnt, 3))
                md_out = np.empty(p_cnt, dtype="<f4")
                for pi in range(p_cnt):
                    _, si, _ = src_kd.find(Vector((float(p_arr[pi, 0]), float(p_arr[pi, 1]), float(p_arr[pi, 2]))))
                    md_out[pi] = float(cloth_maxdist[si])
                while len(bin_data) % 4 != 0:
                    bin_data.append(0)
                new_off = len(bin_data)
                md_bytes = md_out.tobytes()
                bin_data.extend(md_bytes)
                bv_idx = len(gltf["bufferViews"])
                gltf["bufferViews"].append({
                    "buffer": 0,
                    "byteOffset": new_off,
                    "byteLength": len(md_bytes),
                })
                acc_idx = len(gltf["accessors"])
                gltf["accessors"].append({
                    "bufferView": bv_idx,
                    "componentType": 5126,
                    "count": p_cnt,
                    "type": "SCALAR",
                    "min": [float(md_out.min())],
                    "max": [float(md_out.max())],
                })
                prim["attributes"]["_SAGATREE_CLOTH_MAXDIST"] = acc_idx

    gltf["buffers"][0]["byteLength"] = len(bin_data)
    while len(bin_data) % 4 != 0:
        bin_data.append(0)
    gltf["buffers"][0]["byteLength"] = len(bin_data)
    gltf.setdefault("asset", {}).setdefault("extras", {})["sagatree"] = meta
    json_bytes = json.dumps(gltf, separators=(",", ":")).encode("utf-8")
    pad = (-len(json_bytes)) % 4
    if pad:
        json_bytes += b" " * pad
    total = 12 + 8 + len(json_bytes) + 8 + len(bin_data)
    out = bytearray()
    out += struct.pack("<III", 0x46546C67, 2, total)
    out += struct.pack("<II", len(json_bytes), 0x4E4F534A)
    out += json_bytes
    out += struct.pack("<II", len(bin_data), 0x004E4942)
    out += bin_data
    out_path.write_bytes(bytes(out))
    pos_acc = gltf["meshes"][0]["primitives"][0]["attributes"]["POSITION"]
    return len(out), int(gltf["accessors"][pos_acc]["count"])


def update_manifest_entries(manifest_path: Path, new_entries: List[Dict], quality_tier: str = "lite") -> None:
    if manifest_path.exists():
        manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    else:
        manifest = {"version": 1, "qualityTier": quality_tier, "assets": []}
    by_key = {(e["category"], e["id"], e["variant"]): e for e in manifest["assets"]}
    for e in new_entries:
        by_key[(e["category"], e["id"], e["variant"])] = e
    assets = sorted(by_key.values(), key=lambda x: (x["category"], x["id"], x["variant"]))
    manifest["license"] = (
        "Meshy-Generated-Commercial"
        if quality_tier == "showcase"
        else "CC0-1.0 + Meshy-Generated-Commercial"
    )
    if quality_tier == "showcase":
        manifest["qualityTier"] = "showcase"
    manifest["assets"] = assets
    manifest["count"] = len(assets)
    manifest["totalBytes"] = sum(e["bytes"] for e in assets)
    manifest_path.parent.mkdir(parents=True, exist_ok=True)
    manifest_path.write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8")


def main() -> None:
    args = parse_args()
    quality_tier: str = args.quality
    effective_tex_size = 2048 if quality_tier == "showcase" and args.tex_size == 1024 else args.tex_size
    pieces = [p.strip() for p in args.pieces.split(",") if p.strip()]
    variants = [v.strip() for v in args.variants.split(",") if v.strip()]
    allowed_variants = {"feminine", "masculine", "neutral"}
    for v in variants:
        if v not in allowed_variants:
            raise ValueError(f"Unsupported variant: {v}")
    out_root = Path(args.out_root).resolve()
    species_dir = out_root / "species"
    manifest_path = (
        out_root / "showcase" / "manifest.json"
        if quality_tier == "showcase"
        else out_root / "traits" / "manifest.json"
    )
    new_entries: List[Dict] = []

    with tempfile.TemporaryDirectory(prefix="sagatree-cc11-fit-") as td:
        td_path = Path(td)
        for slug in pieces:
            if slug not in MODULAR_PIECES:
                raise KeyError(f"Unknown piece slug: {slug}")
            cfg = MODULAR_PIECES[slug]
            src_path: Path = cfg["src"]
            if not src_path.exists():
                raise FileNotFoundError(src_path)
            for variant in variants:
                print(f"\n=== [CC-11] {slug} / {variant} (slot={cfg['slot']}) ===")
                bpy.ops.wm.read_factory_settings(use_empty=True)
                vrm_path = species_dir / f"sagatree-master-{variant}-v1.vrm"
                bpy.ops.import_scene.gltf(filepath=str(vrm_path))
                exclude = set(bpy.data.objects)
                body_obj = next(o for o in exclude if o.type == "MESH" and "Body_Base" in o.name)
                rig_obj = next(o for o in exclude if o.type == "ARMATURE")
                bvh, body_pts, _, _ = build_body_bvh(body_obj)
                vrm_skin_pos, vrm_adj = read_vrm_skin_positions(vrm_path)

                piece_obj = import_single_piece_mesh(src_path, exclude)
                piece_obj.name = f"Modular_{slug}"
                raw_open_count = 0
                if cfg.get("rim_cap"):
                    # Measure genuine open edges on raw imported mesh BEFORE scaling/push/decimation
                    # (push_outside_body & UV-seam-split DECIMATE open fake cracks between split verts!)
                    wm_pre = bmesh.new()
                    wm_pre.from_mesh(piece_obj.data)
                    bmesh.ops.remove_doubles(wm_pre, verts=wm_pre.verts, dist=0.002)
                    raw_open_count = sum(1 for e in wm_pre.edges if len(e.link_faces) == 1)
                    wm_pre.free()
                tex = calibrate_piece_textures(
                    piece_obj,
                    cfg["mat_mode"],
                    td_path / slug / variant,
                    effective_tex_size,
                    args.tex_quality,
                    quality_tier=quality_tier,
                    force_cloth_matte=bool(cfg.get("force_cloth_matte", False)),
                    deep_wine_coat=bool(cfg.get("deep_wine_coat", False)),
                )

                if cfg.get("auto_orient_boot_to_neg_y"):
                    orient_single_boot_to_neg_y(piece_obj)

                slot = cfg["slot"]
                if slot == "hair":
                    align_hair(piece_obj, rig_obj, bvh, body_pts, cfg)
                elif slot == "top":
                    align_top(piece_obj, rig_obj, bvh, body_pts, cfg)
                elif slot == "outerwear":
                    align_outerwear(piece_obj, rig_obj, bvh, body_pts, cfg)
                elif slot == "bottom":
                    align_trousers(piece_obj, rig_obj, bvh, body_pts, cfg)
                elif slot == "belt":
                    align_belt(piece_obj, rig_obj, bvh, body_pts, cfg)
                elif slot == "boots":
                    align_boots(piece_obj, rig_obj, bvh, body_pts, cfg)
                elif slot == "gloves":
                    align_gloves(piece_obj, rig_obj, bvh, cfg)
                else:
                    raise ValueError(f"Unsupported slot: {slot}")

                stripped_faces = 0
                if cfg.get("strip_mannequin_center"):
                    stripped_faces = strip_mannequin_center_panel(piece_obj)
                    print(f"    [open-front] stripped {stripped_faces} recessed mannequin center faces")

                rim_count = 0
                if quality_tier == "showcase":
                    # align_gloves/align_boots mirror BEFORE decimate_object, so apply the full pair cap directly.
                    # Keeps hero sculpt detail (20-25k tris) with 71-morph WebP+Meshopt GLBs <= 5 MiB each / <= 85 MB total.
                    target_max_tris = int(cfg.get("showcase_max_tris", 25000 if cfg["slot"] == "outerwear" else 22000))
                else:
                    target_max_tris = int(cfg["max_tris"])
                decimate_object(piece_obj, target_max_tris)
                if slot == "boots":
                    min_z_after = min(v.co.z for v in piece_obj.data.vertices)
                    if abs(min_z_after) > 1e-5:
                        for v in piece_obj.data.vertices:
                            v.co.z -= min_z_after
                        piece_obj.data.update()

                main_mat = make_gltf_pbr_material(f"Mat_{slug}", tex, double_sided=bool(cfg.get("double_sided", True)))
                piece_obj.data.materials.clear()
                piece_obj.data.materials.append(main_mat)
                for p in piece_obj.data.polygons:
                    p.material_index = 0
                    p.use_smooth = True

                if cfg.get("rim_cap") and raw_open_count > 20:
                    lining_mat = make_lining_material(f"Lining_{slug}", cfg.get("lining_rgb", (0.08, 0.07, 0.06)))
                    piece_obj.data.materials.append(lining_mat)
                    rim_count = add_inward_rim_caps(piece_obj, lining_mat_idx=1, rim_depth=0.008)
                    if rim_count == 0:
                        piece_obj.data.materials.pop(index=1)
                        bpy.data.materials.remove(lining_mat)
                        print("    [rim] watertight mesh (0 genuine open boundary edges)")
                    else:
                        print(f"    [rim] closed {rim_count} boundary edges with inward lining lip")
                elif cfg.get("rim_cap"):
                    print(f"    [rim] pre-decimation watertight ({raw_open_count} micro edges <= 20, doubleSided=True, single primitive)")

                if cfg.get("tuck_key"):
                    bake_tuck_shapekey(
                        piece_obj,
                        rig_obj,
                        cfg["tuck_key"],
                        bvh=bvh,
                        tuck_sleeves=bool(cfg.get("tuck_sleeves", False)),
                        slot=slot,
                    )

                n_sk = transfer_weights_and_morphs(piece_obj, body_obj, rig_obj, slot, cfg=cfg)
                cloth_maxdist = bake_cloth_max_distance_mask(piece_obj, rig_obj, cfg)
                body_mask = compute_slot_body_hide_mask(vrm_skin_pos, body_obj, piece_obj, rig_obj, cfg, vrm_adj=vrm_adj)

                out_rel = (
                    f"showcase/{cfg['out_rel'].format(variant=variant)}"
                    if quality_tier == "showcase"
                    else cfg["out_rel"].format(variant=variant)
                )
                out_path = (out_root / out_rel).resolve()
                if not out_path.is_relative_to(out_root):
                    raise ValueError(f"Output path escapes out_root: {out_path}")
                meta = {
                    "contractVersion": "SagaTreeModularAvatarGlbV1",
                    "role": "hair" if slot == "hair" else "wearable",
                    "slot": slot,
                    "bodyFamily": "standard",
                    "provenance": "meshy-generated",
                    "qualityTier": quality_tier,
                    "hideRegions": cfg["hide_regions"],
                    **({"bodyHideMask": body_mask} if body_mask is not None else {}),
                    **({"tuckKey": cfg["tuck_key"]} if cfg.get("tuck_key") else {}),
                    **(
                        {
                            "clothSim": {
                                "enabled": True,
                                "kind": cfg["cloth_sim"]["kind"],
                                "maxDistanceScaleM": float(cfg["cloth_sim"]["maxDistanceScaleM"]),
                                "attribute": "_SAGATREE_CLOTH_MAXDIST",
                            }
                        }
                        if cloth_maxdist is not None
                        else {}
                    ),
                    "displayName": cfg["label"],
                    "rimCappedEdges": rim_count,
                    "strippedCenterFaces": stripped_faces,
                    "watertight": rim_count == 0 and stripped_faces == 0,
                }
                size_bytes, pos_count = export_part_glb(
                    rig_obj,
                    piece_obj,
                    out_path,
                    meta,
                    quality_tier=quality_tier,
                    cloth_maxdist=cloth_maxdist,
                )
                print(f"  [export:{quality_tier}] {slug}/{variant}: {size_bytes / 1024:.1f} KiB, {pos_count}v, {n_sk}sk -> {out_path}")
                new_entries.append({
                    "id": slug,
                    "category": cfg["category"],
                    "variant": variant,
                    "label": cfg["label"],
                    "path": f"/assets/avatars/{out_rel}",
                    "bytes": size_bytes,
                    "verts": pos_count,
                    "shapeKeys": n_sk,
                    "hideRegions": cfg["hide_regions"],
                    "qualityTier": quality_tier,
                    "sources": [f"meshy-7.5-modular-{slug}"],
                    "authors": ["Meshy 7.5", "SagaTree CC-11 Fit Pipeline"],
                    "license": "Meshy-Generated-Commercial",
                    "provenance": "meshy-generated",
                })

    update_manifest_entries(manifest_path, new_entries, quality_tier=quality_tier)
    print(f"\n[CC-11:{quality_tier}] Updated {manifest_path.name} with {len(new_entries)} entries.")


if __name__ == "__main__":
    main()
