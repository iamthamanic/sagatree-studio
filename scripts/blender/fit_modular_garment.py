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
import heapq
import json
import math
import os
import shutil
import struct
import subprocess
import sys
import tempfile
from collections import deque
from pathlib import Path
from typing import Dict, List, Optional, Sequence, Set, Tuple

import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Quaternion, Vector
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
        "clearance": 0.019,
        "fit_pad": 0.068,
        "lining_rgb": (0.12, 0.09, 0.06),
        "collar_above_neck": 0.038,
        "hem_above_knee": 0.02,
        "open_front": True,
        "strip_front_chest_plug": {"x_top": 0.030, "x_bot": 0.056, "z_min_below_neck": 0.112, "z_max_below_neck": 0.005},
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
        "boot_tuck_top_offset": -0.006,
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
        "sleeve_len_mult": 0.64,
        "sleeve_radial_ease": 0.020,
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
        "boot_tuck_top_offset": -0.006,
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
        "boot_tuck_top_offset": -0.020,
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
        "sleeve_len_mult": 0.86,
        "sleeve_align_to_hand": True,
        "sleeve_flared_bell": True,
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
        "boot_tuck_top_offset": 0.004,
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
        "boot_tuck_top_offset": -0.006,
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
        hair_lo, hair_hi = 0.74, 0.86
        rough = np.where(is_brass, 0.30, np.clip(raw_rough, hair_lo, hair_hi))
        metal = np.where(is_brass, 0.86, 0.0)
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


def make_gltf_pbr_material(name: str, tex: Dict[str, Path], double_sided: bool, mat_mode: str = "outfit") -> bpy.types.Material:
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
        bsdf.inputs["Specular IOR Level"].default_value = 0.22 if mat_mode == "hair" else 0.35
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
    weight_fn=None,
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
        w_v = float(weight_fn(p)) if weight_fn is not None else 1.0
        if w_v <= 0.001:
            continue
        loc, nrm, _, _ = bvh.find_nearest(p)
        if loc is None or nrm is None:
            continue
        signed = (p - loc).dot(nrm)
        if signed < min_clearance:
            push_len = min(max_shift, min_clearance - signed) * w_v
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


def _eval_arm_polyline(
    piv_u: Vector,
    piv_l: Vector,
    piv_h: Vector,
    short_sleeve: bool,
    align_to_hand: bool,
    two_segment: bool,
    sleeve_len_mult: float,
    forearm_frac: float,
    n_samples: int = 32,
) -> Tuple[np.ndarray, np.ndarray, float]:
    """Build C1-filleted Master arm centerline polyline `C_dst(s)` and unit tangents `T_dst(s)`."""
    upper_vec = piv_l - piv_u
    lower_vec = piv_h - piv_l
    u_len = max(1e-4, upper_vec.length)
    l_len = max(1e-4, lower_vec.length)
    u_dir = upper_vec / u_len
    l_dir = lower_vec / l_len

    if short_sleeve:
        end_p = piv_u + u_dir * (u_len * sleeve_len_mult)
        ts = np.linspace(0.0, 1.0, n_samples, dtype=np.float32)
        pts = np.array([(piv_u + (end_p - piv_u) * float(t))[:] for t in ts], dtype=np.float32)
        tans = np.repeat(np.array(u_dir[:], dtype=np.float32)[None, :], n_samples, axis=0)
        return pts, tans, float((end_p - piv_u).length)

    if two_segment or align_to_hand:
        target_fore = (
            max(0.04, (u_len + l_len) * sleeve_len_mult - u_len)
            if align_to_hand
            else l_len * forearm_frac
        )
        target_fore = max(0.04, min(l_len * 0.96, target_fore))
        fillet_r = min(0.045, u_len * 0.22, target_fore * 0.45)
        p_a = piv_l - u_dir * fillet_r
        p_b = piv_l + l_dir * fillet_r
        end_p = piv_l + l_dir * target_fore
        # Sample piecewise C1 polyline: ua -> p_a, quadratic Bezier(p_a, piv_l, p_b), p_b -> end_p
        raw_pts: List[Vector] = []
        for k in range(10):
            raw_pts.append(piv_u.lerp(p_a, k / 9.0))
        for k in range(1, 12):
            bt = k / 11.0
            omt = 1.0 - bt
            raw_pts.append(p_a * (omt * omt) + piv_l * (2.0 * omt * bt) + p_b * (bt * bt))
        for k in range(1, 11):
            raw_pts.append(p_b.lerp(end_p, k / 10.0))
        arr = np.array([p[:] for p in raw_pts], dtype=np.float32)
        seg_l = np.linalg.norm(arr[1:] - arr[:-1], axis=1)
        arc = np.concatenate(([0.0], np.cumsum(seg_l)))
        total_len = float(arc[-1])
        u_arc = np.linspace(0.0, total_len, n_samples)
        pts = np.column_stack([
            np.interp(u_arc, arc, arr[:, 0]),
            np.interp(u_arc, arc, arr[:, 1]),
            np.interp(u_arc, arc, arr[:, 2]),
        ]).astype(np.float32)
        tans = np.zeros_like(pts)
        tans[0] = pts[1] - pts[0]
        tans[-1] = pts[-1] - pts[-2]
        if n_samples > 2:
            tans[1:-1] = pts[2:] - pts[:-2]
        norms = np.maximum(1e-6, np.linalg.norm(tans, axis=1))
        tans /= norms[:, None]
        return pts, tans, total_len

    # Fallback straight shoulder->hand
    end_p = piv_u.lerp(piv_h, sleeve_len_mult)
    dir_v = (end_p - piv_u).normalized()
    ts = np.linspace(0.0, 1.0, n_samples, dtype=np.float32)
    pts = np.array([(piv_u + (end_p - piv_u) * float(t))[:] for t in ts], dtype=np.float32)
    tans = np.repeat(np.array(dir_v[:], dtype=np.float32)[None, :], n_samples, axis=0)
    return pts, tans, float((end_p - piv_u).length)


def _segment_sleeve_geodesic(
    co_s: np.ndarray,
    v2c: List[int],
    adj: List[List[int]],
    c_count: int,
    hips: Vector,
    ua: Vector,
    la: Vector,
    sign: float,
    align_to_hand: bool,
) -> np.ndarray:
    """Geodesic BFS from the distal sleeve tip back to the armhole crease (never grabs coat skirts)."""
    c_sum = np.zeros((c_count, 3), dtype=np.float32)
    c_cnt = np.zeros(c_count, dtype=np.int32)
    for vi, cid in enumerate(v2c):
        c_sum[cid] += co_s[vi]
        c_cnt[cid] += 1
    c_pos = c_sum / np.maximum(1, c_cnt)[:, None]

    # Eligible sleeve zone excludes coat skirts (low Z close to torso midline) and head/neck.
    z_floor = (hips.z + 0.08) if align_to_hand else max(hips.z + 0.14, la.z - 0.14)
    z_ceil = ua.z + 0.12
    x_gate = abs(ua.x) * 0.78
    cand = (c_pos[:, 0] * sign >= x_gate) & (c_pos[:, 2] >= z_floor) & (c_pos[:, 2] <= z_ceil)
    cand_ids = np.where(cand)[0]
    if len(cand_ids) < 12:
        return np.zeros(len(co_s), dtype=bool)

    # Start BFS from the distal-most cluster (max outward X*sign in candidate arm zone)
    tip_order = cand_ids[np.argsort(c_pos[cand_ids, 0] * sign)[::-1]]
    seed = int(tip_order[0])
    # Collect all connected clusters inside the outer sleeve gate (handles split UV/rim pieces)
    seed_x = float(c_pos[seed, 0] * sign)
    visited: Set[int] = set()
    q: deque[int] = deque()
    for cid in tip_order:
        if float(c_pos[cid, 0] * sign) >= max(abs(ua.x) * 1.12, seed_x - 0.07):
            visited.add(int(cid))
            q.append(int(cid))
    if not q:
        visited.add(seed)
        q.append(seed)
    while q:
        u = q.popleft()
        for nb in adj[u]:
            if nb in visited or not cand[nb]:
                continue
            visited.add(nb)
            q.append(nb)

    # Reject any cluster falling inside the skirt zone far below the armhole near the torso wall
    sleeve_c = np.zeros(c_count, dtype=bool)
    for cid in visited:
        p = c_pos[cid]
        if float(p[2]) < ua.z - 0.14 and abs(float(p[0])) < abs(ua.x) * 0.92:
            continue
        sleeve_c[cid] = True

    return np.array([sleeve_c[cid] for cid in v2c], dtype=bool)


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
    obj: Optional[bpy.types.Object] = None,
    body_pts: Optional[np.ndarray] = None,
) -> np.ndarray:
    """
    Skeleton-driven tubular cross-section arm-fitting with parallel-transport frames.
    Transports every sleeve cross-section concentrically onto the C1 Master `upperArm -> lowerArm -> hand`
    polyline and enforces real radial arm clearance >= r_arm(s) + ease (0 bone intersections, centered cuff).
    Returns a boolean per-vertex sleeve mask for exact downstream weight isolation.
    """
    sleeve_len_mult = float(cfg.get("sleeve_len_mult", 0.90))
    align_to_hand = bool(cfg.get("sleeve_align_to_hand", False))
    two_segment = bool(cfg.get("sleeve_two_segment", False))
    short_sleeve = bool(cfg.get("short_sleeve", False))
    flared_bell = bool(cfg.get("sleeve_flared_bell", False))
    forearm_frac = max(0.0, min(1.0, float(cfg.get("sleeve_forearm_frac", 0.48))))
    min_ease = float(cfg.get("sleeve_radial_ease", 0.020 if flared_bell else (0.015 if cfg.get("slot") == "outerwear" else 0.011)))

    full_sleeve_mask = np.zeros(len(co_s), dtype=bool)
    v2c: Optional[List[int]] = None
    adj: Optional[List[List[int]]] = None
    c_count = 0
    if obj is not None:
        v2c, adj, c_count = build_welded_adjacency(obj)

    for sign, piv_u, piv_l, piv_h in ((1.0, ua_l, la_l, hd_l), (-1.0, ua_r, la_r, hd_r)):
        upper_vec = piv_l - piv_u
        lower_vec = piv_h - piv_l
        if upper_vec.length < 0.04 or lower_vec.length < 0.04:
            continue

        if v2c is not None and adj is not None and c_count > 0:
            sl_mask = _segment_sleeve_geodesic(co_s, v2c, adj, c_count, hips, piv_u, piv_l, sign, align_to_hand)
        else:
            z_floor = (hips.z + 0.08) if align_to_hand else max(hips.z + 0.14, piv_l.z - 0.14)
            sl_mask = (
                (co_s[:, 0] * sign > abs(piv_u.x) * 0.85)
                & (co_s[:, 2] > z_floor)
                & (co_s[:, 2] < piv_u.z + 0.11)
            )
        sl_idx = np.where(sl_mask)[0]
        if len(sl_idx) < 35:
            continue
        full_sleeve_mask |= sl_mask
        sl_pts = co_s[sl_idx]

        # Estimate principal sleeve axis from shoulder opening (inner end) to distal cuff (outer end)
        rel_x = sl_pts[:, 0] * sign
        x_lo = float(np.percentile(rel_x, 8))
        x_hi = float(np.percentile(rel_x, 94))
        prox_pts = sl_pts[rel_x <= x_lo + 0.045]
        dist_pts = sl_pts[rel_x >= x_hi - 0.045]
        if len(prox_pts) < 5 or len(dist_pts) < 5:
            continue
        src_start = prox_pts.mean(axis=0)
        # Keep start anchored near shoulder height while using the real sleeve mouth centroid for Y/Z
        src_end = dist_pts.mean(axis=0)
        src_vec = src_end - src_start
        src_len = float(np.linalg.norm(src_vec))
        if src_len < 0.045:
            continue
        src_axis = src_vec / src_len

        # Compute smoothed 3D source sleeve centerline C_src(s) in N_BINS along src_axis
        n_bins = 18
        proj_s = np.clip(((sl_pts - src_start[None, :]) @ src_axis) / src_len, 0.0, 1.0)
        c_src_raw = np.zeros((n_bins, 3), dtype=np.float32)
        valid_b = np.zeros(n_bins, dtype=bool)
        for bi in range(n_bins):
            s0 = max(0.0, (bi - 0.6) / (n_bins - 1))
            s1 = min(1.0, (bi + 0.6) / (n_bins - 1))
            bm = (proj_s >= s0) & (proj_s <= s1)
            if int(bm.sum()) >= 5:
                pts_bi = sl_pts[bm]
                if flared_bell:
                    # For hanging bell cuffs (e.g. Selino's robe), track the upper arm-bore axis rather
                    # than the full hanging-drape mean so the upper sleeve roof never dips into the arm.
                    m_x = float(pts_bi[:, 0].mean())
                    y_lo = float(np.percentile(pts_bi[:, 1], 8))
                    y_hi = float(np.percentile(pts_bi[:, 1], 92))
                    z_top = float(np.percentile(pts_bi[:, 2], 95))
                    r_bore = max(0.056, 0.044 + min_ease)
                    c_src_raw[bi] = np.array([m_x, 0.5 * (y_lo + y_hi), max(float(pts_bi[:, 2].mean()), z_top - r_bore)], dtype=np.float32)
                else:
                    c_src_raw[bi] = pts_bi.mean(axis=0)
                valid_b[bi] = True
        if int(valid_b.sum()) < 2:
            continue
        s_grid = np.linspace(0.0, 1.0, n_bins, dtype=np.float32)
        v_s = s_grid[valid_b]
        c_src = np.column_stack([
            np.interp(s_grid, v_s, c_src_raw[valid_b, 0]),
            np.interp(s_grid, v_s, c_src_raw[valid_b, 1]),
            np.interp(s_grid, v_s, c_src_raw[valid_b, 2]),
        ]).astype(np.float32)
        # 3-tap binomial smooth (2 passes) for C1 centerline
        for _ in range(2):
            for ch in range(3):
                pad = np.pad(c_src[:, ch], 1, mode="edge")
                c_src[:, ch] = (pad[:-2] + 2.0 * pad[1:-1] + pad[2:]) * 0.25

        # Compute source tangents T_src(s)
        t_src = np.zeros_like(c_src)
        t_src[0] = c_src[1] - c_src[0]
        t_src[-1] = c_src[-1] - c_src[-2]
        t_src[1:-1] = c_src[2:] - c_src[:-2]
        t_src /= np.maximum(1e-6, np.linalg.norm(t_src, axis=1))[:, None]

        # Build target C1 Master arm centerline C_dst(s), T_dst(s)
        dst_pts, dst_tans, _dst_len = _eval_arm_polyline(
            piv_u, piv_l, piv_h,
            short_sleeve=short_sleeve,
            align_to_hand=align_to_hand,
            two_segment=two_segment,
            sleeve_len_mult=sleeve_len_mult,
            forearm_frac=forearm_frac,
            n_samples=n_bins,
        )

        # Measure real Master arm skin radius r_arm(s) around each target centerline station
        r_arm = np.full(n_bins, 0.044 if short_sleeve else 0.038, dtype=np.float32)
        if body_pts is not None and len(body_pts) > 50:
            arm_skin = body_pts[body_pts[:, 0] * sign > abs(piv_u.x) * 0.72]
            if len(arm_skin) > 20:
                for bi in range(n_bins):
                    cp = dst_pts[bi]
                    tv = dst_tans[bi]
                    rel = arm_skin - cp[None, :]
                    ax_d = rel @ tv
                    perp_d = np.linalg.norm(rel - ax_d[:, None] * tv[None, :], axis=1)
                    band = (np.abs(ax_d) < 0.035) & (perp_d < 0.095)
                    if int(band.sum()) >= 6:
                        r_arm[bi] = float(np.percentile(perp_d[band], 92))
                pad_r = np.pad(r_arm, 1, mode="edge")
                r_arm = (pad_r[:-2] + 2.0 * pad_r[1:-1] + pad_r[2:]) * 0.25

        # Parallel-transport every vertex cross-section concentrically onto C_dst(s)
        out_pts = np.empty_like(sl_pts)
        rad_ratios = np.ones(len(sl_idx), dtype=np.float32)
        for k in range(len(sl_idx)):
            sk = float(proj_s[k])
            cs_k = np.array([
                float(np.interp(sk, s_grid, c_src[:, 0])),
                float(np.interp(sk, s_grid, c_src[:, 1])),
                float(np.interp(sk, s_grid, c_src[:, 2])),
            ], dtype=np.float32)
            ts_k = Vector((
                float(np.interp(sk, s_grid, t_src[:, 0])),
                float(np.interp(sk, s_grid, t_src[:, 1])),
                float(np.interp(sk, s_grid, t_src[:, 2])),
            ))
            ts_k = ts_k.normalized() if ts_k.length > 1e-5 else Vector(src_axis.tolist())
            cd_k = np.array([
                float(np.interp(sk, s_grid, dst_pts[:, 0])),
                float(np.interp(sk, s_grid, dst_pts[:, 1])),
                float(np.interp(sk, s_grid, dst_pts[:, 2])),
            ], dtype=np.float32)
            td_k = Vector((
                float(np.interp(sk, s_grid, dst_tans[:, 0])),
                float(np.interp(sk, s_grid, dst_tans[:, 1])),
                float(np.interp(sk, s_grid, dst_tans[:, 2])),
            ))
            td_k = td_k.normalized() if td_k.length > 1e-5 else ts_k
            q = ts_k.rotation_difference(td_k)
            off_src = Vector((sl_pts[k] - cs_k).tolist())
            off_dst = q @ off_src
            # Enforce minimum radial clearance strictly around the bone centerline (no arm poke-through!)
            td_np = np.array(td_k[:], dtype=np.float32)
            off_np = np.array(off_dst[:], dtype=np.float32)
            axial_comp = float(np.dot(off_np, td_np))
            rad_vec = off_np - td_np * axial_comp
            rad_len = float(np.linalg.norm(rad_vec))
            req_r = float(np.interp(sk, s_grid, r_arm)) + min_ease
            if sk >= 0.08 and rad_len > 1e-4 and rad_len < req_r:
                raw_ratio = min(1.45, req_r / rad_len)
                ramp_sk = smoothstep(0.08, 0.28, sk)
                rad_ratios[k] = 1.0 + (raw_ratio - 1.0) * ramp_sk
            out_pts[k] = cd_k + off_np

        # Smooth radial expansion factor smoothly across welded sleeve topology
        if v2c is not None and adj is not None and (rad_ratios > 1.001).any():
            cid_ratio = np.ones(c_count, dtype=np.float32)
            cid_seen: Set[int] = set()
            for k, vi in enumerate(sl_idx):
                cid = v2c[int(vi)]
                cid_seen.add(cid)
                if rad_ratios[k] > cid_ratio[cid]:
                    cid_ratio[cid] = rad_ratios[k]
            for _ in range(10):
                nxt = cid_ratio.copy()
                for cid in cid_seen:
                    nbs = [nb for nb in adj[cid] if nb in cid_seen]
                    if not nbs:
                        continue
                    avg = float(cid_ratio[nbs].mean())
                    nxt[cid] = max(cid_ratio[cid] * 0.88, cid_ratio[cid] * 0.50 + avg * 0.50)
                cid_ratio = nxt
            for k, vi in enumerate(sl_idx):
                rr = float(cid_ratio[v2c[int(vi)]])
                if rr <= 1.001:
                    continue
                sk = float(proj_s[k])
                cd_k = np.array([
                    float(np.interp(sk, s_grid, dst_pts[:, 0])),
                    float(np.interp(sk, s_grid, dst_pts[:, 1])),
                    float(np.interp(sk, s_grid, dst_pts[:, 2])),
                ], dtype=np.float32)
                td_k = np.array([
                    float(np.interp(sk, s_grid, dst_tans[:, 0])),
                    float(np.interp(sk, s_grid, dst_tans[:, 1])),
                    float(np.interp(sk, s_grid, dst_tans[:, 2])),
                ], dtype=np.float32)
                td_k /= max(1e-6, float(np.linalg.norm(td_k)))
                off_np = out_pts[k] - cd_k
                ax = float(np.dot(off_np, td_k))
                rad_v = off_np - td_k * ax
                out_pts[k] = cd_k + td_k * ax + rad_v * rr

        # Smoothly blend armhole root [0, 0.28] into stationary shoulder so seam never buckles or tears
        for k, vi in enumerate(sl_idx):
            blend = smoothstep(0.0, 0.28, float(proj_s[k]))
            co_s[vi] = co_s[vi] * (1.0 - blend) + out_pts[k] * blend

        # Gentle Laplacian fairing inside armhole seam transition ring (0.02..0.32) to eliminate shoulder folds
        if v2c is not None and adj is not None:
            sl_cid_pos: Dict[int, List[int]] = {}
            for k, vi in enumerate(sl_idx):
                sk = float(proj_s[k])
                if 0.02 <= sk <= 0.34:
                    sl_cid_pos.setdefault(v2c[int(vi)], []).append(int(vi))
            if len(sl_cid_pos) >= 8:
                sl_c_set = set(sl_cid_pos.keys())
                all_sl_cids: Dict[int, List[int]] = {}
                for vi in sl_idx:
                    all_sl_cids.setdefault(v2c[int(vi)], []).append(int(vi))
                all_sl_set = set(all_sl_cids.keys())
                for _ in range(14):
                    updates_f: Dict[int, np.ndarray] = {}
                    for cid, vis in sl_cid_pos.items():
                        nbs = [nb for nb in adj[cid] if nb in all_sl_set]
                        if len(nbs) < 2:
                            continue
                        cur_p = co_s[vis].mean(axis=0)
                        nb_p = np.mean([co_s[all_sl_cids[nb]].mean(axis=0) for nb in nbs], axis=0)
                        sk_avg = float(np.mean([proj_s[np.searchsorted(sl_idx, v)] for v in vis]))
                        t_ring = max(0.0, min(1.0, (sk_avg - 0.02) / 0.30))
                        wf = 0.34 * math.sin(math.pi * t_ring)
                        if wf > 0.01:
                            updates_f[cid] = (nb_p - cur_p) * wf
                    for cid, dv in updates_f.items():
                        co_s[sl_cid_pos[cid]] += dv

        # Final distal cuff recentering onto C_dst so forearm bone sits inside the cuff bore
        if not short_sleeve:
            end_c = dst_pts[-1]
            end_t = dst_tans[-1]
            rel_end = co_s[sl_idx] - end_c[None, :]
            s_end = rel_end @ end_t
            cuff_band = np.abs(s_end) <= 0.032
            if int(cuff_band.sum()) >= 8:
                cuff_pts = co_s[sl_idx[cuff_band]]
                if flared_bell:
                    # Center upper hemisphere Y midpoint onto bone and keep roof >= 50 mm above bone.
                    upper = cuff_pts[cuff_pts[:, 2] >= end_c[2] - 0.02]
                    ref_pts = upper if len(upper) >= 6 else cuff_pts
                    cc_y = 0.5 * (float(np.percentile(ref_pts[:, 1], 8)) + float(np.percentile(ref_pts[:, 1], 92)))
                    z_roof = float(np.percentile(cuff_pts[:, 2], 95))
                    dz_lift = max(0.0, (float(end_c[2]) + 0.052) - z_roof)
                    shift_v = np.array([0.0, cc_y - float(end_c[1]), -dz_lift], dtype=np.float32)
                    perp_err = shift_v - end_t * float(np.dot(shift_v, end_t))
                else:
                    cc = cuff_pts.mean(axis=0)
                    perp_err = (cc - end_c) - end_t * float(np.dot(cc - end_c, end_t))
                for k, vi in enumerate(sl_idx):
                    w_cuff = smoothstep(-0.10, -0.005, float(s_end[k]))
                    if w_cuff > 0.001:
                        co_s[vi] -= perp_err * w_cuff

    return full_sleeve_mask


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
        for i, v in enumerate(obj.data.vertices):
            v.co = Vector((float(co_s[i, 0]), float(co_s[i, 1]), float(co_s[i, 2])))
        obj.data.update()
        align_sleeves_to_arms(co_s, hips, ua_l, la_l, hd_l, ua_r, la_r, hd_r, cfg, obj=obj, body_pts=body_pts)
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
    fit_with_layered_cage(
        obj,
        bvh,
        min_clearance=float(cfg.get("clearance", LAYER_EASE_M["top"])),
        mask_fn=(
            (lambda p: abs(p.x) <= abs(ua_l.x) * 1.05 or p.z <= hips.z + 0.08)
            if cfg.get("has_sleeves")
            else None
        ),
    )


def recenter_sleeve_cuffs(obj: bpy.types.Object, rig: bpy.types.Object, cfg: Dict) -> None:
    """Recenter non-short sleeve distal cuffs onto the exact forearm bone centerline (<= 3 mm)."""
    if not cfg.get("has_sleeves") or cfg.get("short_sleeve", False):
        return
    flared_bell = bool(cfg.get("sleeve_flared_bell", False))
    perp_max = 0.14
    co = np.array([v.co[:] for v in obj.data.vertices], dtype=np.float32)
    if len(co) == 0:
        return
    for sign, side in ((1.0, "left"), (-1.0, "right")):
        ua = bone_pos(rig, f"{side}UpperArm")
        la = bone_pos(rig, f"{side}LowerArm")
        hd = bone_pos(rig, f"{side}Hand")
        arm_dir = hd - la
        arm_len = max(0.05, arm_dir.length)
        arm_u = arm_dir / arm_len
        au = np.array(arm_u[:], dtype=np.float32)
        la_np = np.array(la[:], dtype=np.float32)
        rel = co - la_np[None, :]
        s_all = rel @ au
        perp = np.linalg.norm(rel - s_all[:, None] * au[None, :], axis=1)
        side_mask = (co[:, 0] * sign > abs(ua.x) * 0.85) & (perp <= perp_max)
        shift_idx = np.where(side_mask & (s_all >= 0.0) & (s_all <= arm_len * 1.18))[0]
        # Apply minimum forearm radial clearance BEFORE measuring/recentering cuff_mask so expansion never introduces a post-center offset.
        for vi in shift_idx:
            sv = float(s_all[vi])
            if 0.01 <= sv <= arm_len + 0.03:
                rel_v = co[vi] - la_np
                sv_n = float(np.dot(rel_v, au))
                rad_v = rel_v - au * sv_n
                r_len = float(np.linalg.norm(rad_v))
                if 0.018 <= r_len < 0.042:
                    w_exp = smoothstep(0.0, 0.04, sv_n)
                    co[vi] += (rad_v / r_len) * ((0.042 - r_len) * w_exp)
        rel = co - la_np[None, :]
        s_all = rel @ au
        perp = np.linalg.norm(rel - s_all[:, None] * au[None, :], axis=1)
        side_mask = (co[:, 0] * sign > abs(ua.x) * 0.85) & (perp <= perp_max)
        tube_mask = side_mask & (s_all >= 0.05) & (s_all <= arm_len * 1.15)
        if int(tube_mask.sum()) < 12:
            continue
        s_max = float(np.percentile(s_all[tube_mask], 98))
        cuff_mask = tube_mask & (s_all >= s_max - 0.025) & (s_all <= s_max + 0.005)
        if int(cuff_mask.sum()) < 8:
            continue
        cuff_pts = co[cuff_mask]
        if flared_bell:
            cc_all = cuff_pts.mean(axis=0)
            bone_at_cuff = la_np + au * float(np.dot(cc_all - la_np, au))
            off = cc_all - bone_at_cuff
            perp_err = off - au * float(np.dot(off, au))
            z_roof_after = float(np.percentile(cuff_pts[:, 2], 95)) - float(perp_err[2])
            min_roof = float(bone_at_cuff[2]) + 0.030
            if z_roof_after < min_roof:
                perp_err[2] -= (min_roof - z_roof_after)
                perp_err = perp_err - au * float(np.dot(perp_err, au))
        else:
            cc = cuff_pts.mean(axis=0)
            off = cc - la_np
            perp_err = off - au * float(np.dot(off, au))
        shift_idx = np.where(side_mask & (s_all >= 0.0) & (s_all <= arm_len * 1.18))[0]
        s_hi = max(0.03, s_max - 0.045)
        len_scale = (arm_len * 0.985) / s_max if s_max > arm_len * 0.995 else 1.0
        for vi in shift_idx:
            sv = float(s_all[vi])
            w = smoothstep(0.0, s_hi, sv)
            if w > 0.001:
                co[vi] -= perp_err * w
                if len_scale < 1.0:
                    co[vi] -= au * (sv * (1.0 - len_scale))
    for i, v in enumerate(obj.data.vertices):
        v.co = Vector((float(co[i, 0]), float(co[i, 1]), float(co[i, 2])))
    obj.data.update()


def strip_sleeve_end_caps(obj: bpy.types.Object, rig: bpy.types.Object, cfg: Dict) -> int:
    """
    Remove Meshy 7.5's solid mannequin-wrist stump cap faces blocking the distal sleeve opening
    so the real forearm exits through a genuine hollow cuff (zero procedural geometry added).
    """
    if not cfg.get("has_sleeves"):
        return 0
    short_sleeve = bool(cfg.get("short_sleeve", False))
    align_to_hand = bool(cfg.get("sleeve_align_to_hand", False))
    two_segment = bool(cfg.get("sleeve_two_segment", False))
    sleeve_len_mult = float(cfg.get("sleeve_len_mult", 0.90))
    forearm_frac = max(0.0, min(1.0, float(cfg.get("sleeve_forearm_frac", 0.48))))

    bm = bmesh.new()
    bm.from_mesh(obj.data)
    bm.faces.ensure_lookup_table()
    bm.normal_update()
    to_remove: Set[bmesh.types.BMFace] = set()

    for sign in (1.0, -1.0):
        side = "left" if sign > 0 else "right"
        ua = bone_pos(rig, f"{side}UpperArm")
        la = bone_pos(rig, f"{side}LowerArm")
        hd = bone_pos(rig, f"{side}Hand")
        pts, tans, _ = _eval_arm_polyline(
            ua, la, hd,
            short_sleeve=short_sleeve,
            align_to_hand=align_to_hand,
            two_segment=two_segment,
            sleeve_len_mult=sleeve_len_mult,
            forearm_frac=forearm_frac,
            n_samples=16,
        )
        end_p = Vector(pts[-1].tolist())
        end_t = Vector(tans[-1].tolist()).normalized()
        # Collect vertices belonging to the distal cuff region
        sleeve_verts = [
            v for v in bm.verts
            if (v.co.x * sign > abs(ua.x) * 0.80) and (v.co - end_p).length < 0.16
        ]
        if len(sleeve_verts) < 12:
            continue
        s_vals = [(v.co - end_p).dot(end_t) for v in sleeve_verts]
        s_max = float(np.percentile(s_vals, 98))
        # Estimate hollow tube radius around the sleeve just behind the tip
        band_r = [
            (v.co - (end_p + end_t * (v.co - end_p).dot(end_t))).length
            for v in sleeve_verts
            if s_max - 0.085 <= (v.co - end_p).dot(end_t) <= s_max - 0.025
        ]
        tube_r = float(np.median(band_r)) if len(band_r) >= 8 else 0.055
        cut_r = min(0.034, tube_r * 0.72)
        cut_s = s_max - 0.025

        for f in bm.faces:
            fc = f.calc_center_median()
            if fc.x * sign <= abs(ua.x) * 0.80 or (fc - end_p).length > 0.16:
                continue
            fs = (fc - end_p).dot(end_t)
            fr = (fc - (end_p + end_t * fs)).length
            # Only strip genuine transverse end-cap/diaphragm faces (never outer flared cuff walls!)
            if abs(f.normal.dot(end_t)) < 0.50:
                continue
            if fs >= cut_s and fr <= cut_r:
                to_remove.add(f)
            elif (not short_sleeve) and abs(fs) <= 0.12 and fr <= 0.022:
                to_remove.add(f)
            elif short_sleeve and abs(fs) <= 0.055 and fr <= 0.022:
                to_remove.add(f)

    removed = len(to_remove)
    if removed > 0:
        bmesh.ops.delete(bm, geom=list(to_remove), context="FACES")
        bm.to_mesh(obj.data)
        obj.data.update()
    bm.free()
    return removed


def strip_arm_axis_bore_faces(obj: bpy.types.Object, rig: bpy.types.Object, cfg: Dict) -> int:
    """Remove only stray central forearm-bore triangles (<= 18 mm) and tight wrist-end caps (>= 85%)."""
    if not cfg.get("has_sleeves") or cfg.get("short_sleeve", False):
        return 0
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    bm.faces.ensure_lookup_table()
    bm.normal_update()
    to_remove: Set[bmesh.types.BMFace] = set()
    for side in ("left", "right"):
        la = bone_pos(rig, f"{side}LowerArm")
        hd = bone_pos(rig, f"{side}Hand")
        arm_dir = hd - la
        arm_len = arm_dir.length
        if arm_len < 0.04:
            continue
        arm_u = arm_dir / arm_len
        p0 = la + arm_u * 0.02
        ref_up = Vector((0.0, 0.0, 1.0)) if abs(arm_u.z) < 0.9 else Vector((0.0, 1.0, 0.0))
        oa = arm_u.cross(ref_up).normalized()
        ob = arm_u.cross(oa).normalized()
        wrist_rays = [p0 + oa * 0.008, p0 - oa * 0.008, p0 + ob * 0.008, p0 - ob * 0.008]
        for f in bm.faces:
            fc = f.calc_center_median()
            fs = (fc - la).dot(arm_u)
            if 0.01 <= fs <= arm_len + 0.01:
                fr = (fc - (la + arm_u * fs)).length
                if fr <= 0.018:
                    to_remove.add(f)
                    continue
                if fs >= 0.02 and fr <= 0.032 and len(f.verts) >= 3:
                    rad_vecs = [(v.co - la) - arm_u * (v.co - la).dot(arm_u) for v in f.verts]
                    if any(rad_vecs[a].dot(rad_vecs[b]) < -0.0004 for a in range(len(rad_vecs)) for b in range(a + 1, len(rad_vecs))):
                        to_remove.add(f)
                        continue
            if len(f.verts) >= 3:
                v0 = f.verts[0].co
                removed_f = False
                for i in range(1, len(f.verts) - 1):
                    hit = mathutils_intersect_ray_tri(v0, f.verts[i].co, f.verts[i + 1].co, arm_u, p0)
                    if hit is not None:
                        hs = (hit - la).dot(arm_u)
                        if 0.02 <= hs <= arm_len:
                            to_remove.add(f)
                            removed_f = True
                            break
                if removed_f:
                    continue
                # Tight ±8 mm 4-ray cross ONLY at the wrist end (>= 85%) — never touches 3/4 cuffs!
                for wr in wrist_rays:
                    for i in range(1, len(f.verts) - 1):
                        hit = mathutils_intersect_ray_tri(v0, f.verts[i].co, f.verts[i + 1].co, arm_u, wr)
                        if hit is not None:
                            hs = (hit - la).dot(arm_u)
                            if arm_len * 0.85 <= hs <= arm_len:
                                to_remove.add(f)
                                removed_f = True
                                break
                    if removed_f:
                        break
    removed = len(to_remove)
    if removed > 0:
        bmesh.ops.delete(bm, geom=list(to_remove), context="FACES")
        bm.to_mesh(obj.data)
        obj.data.update()
    bm.free()
    return removed


def mathutils_intersect_ray_tri(v0: Vector, v1: Vector, v2: Vector, ray_dir: Vector, ray_orig: Vector) -> Optional[Vector]:
    from mathutils.geometry import intersect_ray_tri
    return intersect_ray_tri(v0, v1, v2, ray_dir, ray_orig, True)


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

    # Skeleton-driven parallel-transport cross-section sleeve alignment onto Master arm chain
    if cfg.get("has_sleeves"):
        for i, v in enumerate(obj.data.vertices):
            v.co = Vector((float(co_s[i, 0]), float(co_s[i, 1]), float(co_s[i, 2])))
        obj.data.update()
        align_sleeves_to_arms(co_s, hips, ua_l, la_l, hd_l, ua_r, la_r, hd_r, cfg, obj=obj, body_pts=body_pts)

    for i, v in enumerate(obj.data.vertices):
        v.co = Vector((float(co_s[i, 0]), float(co_s[i, 1]), float(co_s[i, 2])))
    obj.data.update()
    fit_with_layered_cage(
        obj,
        bvh,
        min_clearance=float(cfg.get("clearance", LAYER_EASE_M["outerwear"])),
        mask_fn=(
            (lambda p: abs(p.x) <= abs(ua_l.x) * 1.05 or p.z <= hips.z + 0.08)
            if cfg.get("has_sleeves")
            else None
        ),
    )
    if cfg.get("has_sleeves"):
        # Smooth-weighted shoulder-cap clearance pass (no binary box ridge!) so caps stay round and crisp.
        sh_l = bone_pos(rig, "leftShoulder")
        x_in = abs(sh_l.x) * 0.60
        x_out = abs(ua_l.x) * 1.25
        z_lo = ua_l.z - 0.03

        def _shoulder_w(p: Vector) -> float:
            ax = abs(p.x)
            wz = smoothstep(z_lo - 0.06, z_lo + 0.02, p.z)
            win = smoothstep(x_in - 0.04, x_in + 0.04, ax)
            wout = 1.0 - smoothstep(x_out - 0.04, x_out + 0.06, ax)
            return wz * win * wout

        fit_with_layered_cage(
            obj,
            bvh,
            min_clearance=max(0.015, float(cfg.get("clearance", 0.014))),
            weight_fn=_shoulder_w,
            smooth_iters=36,
            max_shift=0.016,
        )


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
            min_clearance=max(0.012, float(cfg.get("clearance", LAYER_EASE_M["boots"]))),
            mask_fn=lambda p: p.x >= 0.0,
            smooth_iters=26,
            max_shift=0.024,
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
        min_clearance=max(0.012, float(cfg.get("clearance", LAYER_EASE_M["boots"]))),
        smooth_iters=26,
        max_shift=0.024,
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

    # Exact orthonormal 3D hand frame mapping: (wrist->4-fingers, index->little spread, palm normal)
    # Replaces the noisy roll heuristic so all 4 fingers & thumb land coaxially on the Master bones.
    li_p = bone_pos(rig, "leftIndexProximal") if "leftIndexProximal" in rig.data.bones else (hd_l + Vector((0, -0.02, -0.08)))
    ll_p = bone_pos(rig, "leftLittleProximal") if "leftLittleProximal" in rig.data.bones else (hd_l + Vector((0, 0.04, -0.08)))
    dst_fwd = (mid_tip - hd_l).normalized()
    dst_sp_raw = ll_p - li_p
    dst_sp_raw -= dst_fwd * dst_sp_raw.dot(dst_fwd)
    dst_spread = dst_sp_raw.normalized() if dst_sp_raw.length > 1e-5 else Vector((0.0, 1.0, 0.0))
    dst_palm = dst_fwd.cross(dst_spread).normalized()

    # On raw glove (already mirrored to left): 4 fingers lie at z_frac < 0.14 (-0.42 below wrist 0.56),
    # thumb sticks out at z_frac 0.18..0.38 (-0.38..-0.18 below wrist 0.56).
    fg_pts = co[co[:, 2] < -0.42 * s * z_span]
    if len(fg_pts) < 30:
        fg_pts = co[co[:, 2] < float(np.percentile(co[:, 2], 14))]
    src_fwd_v = Vector(fg_pts.mean(axis=0).tolist()).normalized() if len(fg_pts) >= 10 else src_wrist_to_tip.normalized()
    # 2D PCA across distal 4-finger tips (projected perpendicular to src_fwd_v) gives exact spread axis.
    sf_np = np.array(src_fwd_v[:], dtype=np.float32)
    fg_perp = fg_pts - (fg_pts @ sf_np)[:, None] * sf_np[None, :]
    cov = np.cov(fg_perp.T)
    eigvals, eigvecs = np.linalg.eigh(cov)
    src_sp_np = eigvecs[:, int(np.argmax(eigvals))]
    src_spread = Vector(src_sp_np.tolist())
    src_spread -= src_fwd_v * src_spread.dot(src_fwd_v)
    src_spread = src_spread.normalized() if src_spread.length > 1e-5 else Vector((-1.0, 0.0, 0.0))

    # Orient src_spread AWAY from the thumb bulge (so thumb lies on the Index side, negative src_spread!).
    th_zone = co[(co[:, 2] > -0.38 * s * z_span) & (co[:, 2] < -0.18 * s * z_span)]
    if len(th_zone) >= 20:
        t_perp = th_zone - (th_zone @ sf_np)[:, None] * sf_np[None, :]
        t_lat = t_perp @ np.array(src_spread[:], dtype=np.float32)
        p_lo, p_hi = float(np.percentile(t_lat, 5)), float(np.percentile(t_lat, 95))
        # Thumb creates the widest asymmetric excursion away from the 4-finger centerline.
        if abs(p_hi) > abs(p_lo):
            src_spread = -src_spread
        th_side_pts = th_zone[(t_perp @ np.array(src_spread[:], dtype=np.float32)) < float(np.percentile(t_perp @ np.array(src_spread[:], dtype=np.float32), 18))]
        src_palm = src_fwd_v.cross(src_spread).normalized()
        # Match palm-normal sign against thumb excursion relative to the 4-finger plane center.
        if len(th_side_pts) >= 5:
            th_rel = Vector(th_side_pts.mean(axis=0).tolist()) - Vector(fg_pts.mean(axis=0).tolist())
            dst_th_rel = (thumb_p - hd_l)
            src_th_sign = 1.0 if th_rel.dot(src_palm) >= 0.0 else -1.0
            dst_th_sign = 1.0 if dst_th_rel.dot(dst_palm) >= 0.0 else -1.0
            if src_th_sign != dst_th_sign:
                src_palm = -src_palm
                src_spread = -src_spread
    else:
        src_palm = src_fwd_v.cross(src_spread).normalized()

    # Right-handed rotation matrix mapping (src_fwd_v, src_spread, src_palm) -> (dst_fwd, dst_spread, dst_palm)
    src_b = np.column_stack([src_fwd_v[:], src_spread[:], src_palm[:]]).astype(np.float32)
    dst_b = np.column_stack([dst_fwd[:], dst_spread[:], dst_palm[:]]).astype(np.float32)
    if np.linalg.det(src_b) < 0.0:
        src_b[:, 2] *= -1.0
    if np.linalg.det(dst_b) < 0.0:
        dst_b[:, 2] *= -1.0
    rot_frame = dst_b @ src_b.T
    co = co @ rot_frame.T

    # Anchor wrist centroid strictly onto Master leftHand bone!
    co[:, 0] += hd_l.x
    co[:, 1] += hd_l.y
    co[:, 2] += hd_l.z

    # Per-finger skeleton alignment: map each glove finger onto its exact Master finger chain
    # (Thumb, Index, Middle, Ring, Little) so all 5 fingertips sit within <= 4 mm of the bone tips.
    finger_defs = (
        ("Thumb", ("leftThumbMetacarpal", "leftThumbProximal", "leftThumbDistal")),
        ("Index", ("leftIndexProximal", "leftIndexIntermediate", "leftIndexDistal")),
        ("Middle", ("leftMiddleProximal", "leftMiddleIntermediate", "leftMiddleDistal")),
        ("Ring", ("leftRingProximal", "leftRingIntermediate", "leftRingDistal")),
        ("Little", ("leftLittleProximal", "leftLittleIntermediate", "leftLittleDistal")),
    )
    chains: List[Tuple[str, Vector, Vector, Vector, float]] = []
    for fname, bnames in finger_defs:
        if all(bn in rig.data.bones for bn in bnames):
            bh = bone_pos(rig, bnames[0])
            bt = bone_pos(rig, bnames[-1], tail=True)
            bdir = bt - bh
            if bdir.length > 0.015:
                chains.append((fname, bh, bt, bdir.normalized(), bdir.length))

    if len(chains) == 5:
        hand_fwd = (mid_tip - hd_l).normalized()
        hd_np = np.array(hd_l[:], dtype=np.float32)
        hf_np = np.array(hand_fwd[:], dtype=np.float32)
        rel_hd = co - hd_np[None, :]
        dist_fwd = rel_hd @ hf_np
        # Assign vertices beyond each finger's base knuckle cleanly to nearest chain segment
        best_f = np.full(len(co), -1, dtype=np.int32)
        best_d = np.full(len(co), 1e9, dtype=np.float32)
        best_s = np.zeros(len(co), dtype=np.float32)
        for fi, (fname, bh, bt, bu, blen) in enumerate(chains):
            bh_np = np.array(bh[:], dtype=np.float32)
            bu_np = np.array(bu[:], dtype=np.float32)
            rel_f = co - bh_np[None, :]
            sf = rel_f @ bu_np
            # Thumb starts closer to the wrist than the 4 knuckles
            s_min = -0.008 if fname == "Thumb" else -0.010
            s_clamped = np.clip(sf, 0.0, blen * 1.45)
            perp = np.linalg.norm(rel_f - s_clamped[:, None] * bu_np[None, :], axis=1)
            valid = (sf >= s_min) & (perp <= (0.044 if fname != "Thumb" else 0.042))
            if fname != "Thumb":
                valid &= dist_fwd >= (bh - hd_l).dot(hand_fwd) - 0.016
            better = valid & (perp < best_d)
            best_f[better] = fi
            best_d[better] = perp[better]
            best_s[better] = sf[better]

        new_co = co.copy()
        for fi, (fname, bh, bt, bu, blen) in enumerate(chains):
            f_idx = np.where(best_f == fi)[0]
            if len(f_idx) < 10:
                continue
            pts = co[f_idx]
            sf = best_s[f_idx]
            s_max = float(np.percentile(sf, 99))
            if s_max < blen * 0.45:
                continue
            # Use the actual extreme tip region (top 6%) so glove tip lands strictly at bt + 1 mm
            tip_mask = sf >= s_max * 0.94
            base_mask = sf <= max(0.012, s_max * 0.18)
            if int(tip_mask.sum()) < 2 or int(base_mask.sum()) < 2:
                continue
            src_base = pts[base_mask].mean(axis=0)
            src_tip = pts[tip_mask].mean(axis=0)
            src_vec = Vector((src_tip - src_base).tolist())
            if src_vec.length < 0.015:
                continue
            # Target tip extends strictly 1 mm beyond bone tail so fingertip skin stays covered
            tgt_base = bh.lerp(bt, 0.05)
            tgt_tip = bt + bu * 0.001
            tgt_vec = tgt_tip - tgt_base
            q_f = src_vec.normalized().rotation_difference(tgt_vec.normalized())
            s_len = max(0.70, min(1.65, tgt_vec.length / max(0.015, src_vec.length)))
            rot_f = np.array(q_f.to_matrix(), dtype=np.float32)
            tgt_b_np = np.array(tgt_base[:], dtype=np.float32)
            bu_np = np.array(bu[:], dtype=np.float32)
            # Blend smoothly at finger base (w=0 at knuckle, w=1 by 24% finger length)
            for k, vi in enumerate(f_idx):
                w = smoothstep(-0.005, blen * 0.24, float(sf[k]))
                if w <= 0.001:
                    continue
                local_v = pts[k] - src_base
                aligned = (rot_f @ local_v)
                ax = float(np.dot(aligned, bu_np))
                rad_v = aligned - bu_np * ax
                r_len = float(np.linalg.norm(rad_v))
                # Radial floor (6.5 mm) keeps finger tube aligned, stopping 10 mm before distal dome cap
                if r_len > 1e-4 and r_len < 0.0065 and ax > 0.004 and ax * s_len < tgt_vec.length - 0.010:
                    rad_v = rad_v * (0.0065 / r_len)
                dst_p = tgt_b_np + bu_np * (ax * s_len) + rad_v
                new_co[vi] = pts[k] * (1.0 - w) + dst_p * w
        co = new_co

    for i, v in enumerate(obj.data.vertices):
        v.co = Vector((float(co[i, 0]), float(co[i, 1]), float(co[i, 2])))
    obj.data.update()
    tip_pts = [bt for _, _, bt, _, _ in chains]
    fit_with_layered_cage(
        obj,
        bvh,
        min_clearance=0.0045,
        mask_fn=lambda p: p.x > 0.20 and all((p - tp).length >= 0.025 for tp in tip_pts),
        smooth_iters=10,
        max_shift=0.008,
    )
    mirror_mesh_pair_on_x(obj)


# ---------------------------------------------------------------------------
# Conditional tuck-in shape keys + bone-isolated weights + morph transfer
# ---------------------------------------------------------------------------

def strip_mannequin_center_panel(
    obj: bpy.types.Object,
    rig: Optional[bpy.types.Object] = None,
    cfg: Optional[Dict] = None,
    bvh: Optional[BVHTree] = None,
) -> int:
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
    open_front_chest = bool(cfg and cfg.get("open_front") and rig is not None)
    hips_z = bone_pos(rig, "hips").z if open_front_chest and rig is not None else -1e9
    neck_z = bone_pos(rig, "neck").z if open_front_chest and rig is not None else -1e9
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    bm.faces.ensure_lookup_table()
    to_del = []
    for f in bm.faces:
        c = f.calc_center_median()
        if open_front_chest and bvh is not None:
            if abs(c.x) < 0.085 and c.y < -0.04 and hips_z + 0.16 <= c.z <= neck_z - 0.005:
                loc, nrm, _, _ = bvh.find_nearest(c)
                if loc is not None and nrm is not None and (c - loc).dot(nrm) <= 0.004:
                    to_del.append(f)
                    continue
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


def strip_front_chest_plug(
    obj: bpy.types.Object,
    rig: bpy.types.Object,
    plug_cfg: Dict,
    bvh: Optional[BVHTree] = None,
) -> int:
    """Remove Meshy's V-shaped flat mannequin chest fill spanning an open coat front without cutting the collar ring."""
    neck_z = bone_pos(rig, "neck").z
    x_top = float(plug_cfg.get("x_top", plug_cfg.get("x_half", 0.030)))
    x_bot = float(plug_cfg.get("x_bot", plug_cfg.get("x_half", 0.056)))
    z_lo = neck_z - float(plug_cfg.get("z_min_below_neck", 0.112))
    z_hi = neck_z - float(plug_cfg.get("z_max_below_neck", 0.005))
    z_span = max(1e-4, z_hi - z_lo)
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    bm.faces.ensure_lookup_table()
    to_del = []
    for f in bm.faces:
        c = f.calc_center_median()
        if c.y >= -0.04 or not (z_lo <= c.z <= z_hi):
            continue
        t_v = max(0.0, min(1.0, (z_hi - c.z) / z_span))
        x_half_z = x_top + (x_bot - x_top) * t_v
        if abs(c.x) < x_half_z:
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
    boot_tuck_top_offset: float = -0.020,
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
        # Keep trousers 100% full width down to `z_start` (flush with the boot top rim),
        # then tuck crisply inside the boot shaft over 12 mm so zero fabric pokes through boot lacing.
        z_start = knee_z + boot_tuck_top_offset
        z_full = z_start - 0.012
        lift_target_z = ankle_z + 0.075
        for i in range(len(co)):
            x, y, z = float(co[i, 0]), float(co[i, 1]), float(co[i, 2])
            if z >= z_start:
                continue
            w = smoothstep(z_start, z_full, z)
            knee_p = ll_l if x >= 0.0 else ll_r
            ank_p = ft_l if x >= 0.0 else ft_r
            t_leg = max(0.0, min(1.0, (knee_z - z) / leg_span))
            cx = knee_p.x + (ank_p.x - knee_p.x) * t_leg
            cy = knee_p.y + (ank_p.y - knee_p.y) * t_leg
            dx = x - cx
            dy = y - cy
            rad = math.hypot(dx, dy)
            if rad > 0.002:
                shrink = (rad - 0.002) * 0.995 * w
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
        min_arm_d = min(d_ua, d_la)
        dist_mix = 1.0 - smoothstep(0.09, 0.18, min_arm_d)
        if dist_mix <= 1e-4:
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
        # Smooth seam from torso weights into sleeve across [0.78, 0.98] * ua_x with radial falloff
        sleeve_mix = smoothstep(ua_x_gate, abs(ua_l.x) * 0.98, abs(p.x)) * dist_mix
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
        for gi in [int(g.group) for g in v.groups]:
            obj.vertex_groups[gi].remove([vi])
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


def assign_finger_isolated_glove_weights(
    obj: bpy.types.Object,
    rig: bpy.types.Object,
) -> None:
    """
    Finger-isolated bone-axis skinning for gloves:
    cuff/wrist -> LowerArm/Hand; palm -> Hand; Thumb & tip-locked finger zones strictly isolated
    to their own 3-bone chain, with smooth non-thumb webbing across Meshy's fused inter-finger wall
    to keep LBS edge stretch <= 2.2x.
    """
    finger_names = ("Thumb", "Index", "Middle", "Ring", "Little")
    thumb_segs = ("Metacarpal", "Proximal", "Distal")
    other_segs = ("Proximal", "Intermediate", "Distal")

    # Ensure clean vertex groups for left/right LowerArm, Hand, and all 30 finger bones
    for vg in list(obj.vertex_groups):
        obj.vertex_groups.remove(vg)
    vg_map: Dict[str, bpy.types.VertexGroup] = {}
    for side in ("left", "right"):
        for bn in (f"{side}LowerArm", f"{side}Hand"):
            if bn in rig.data.bones:
                vg_map[bn] = obj.vertex_groups.new(name=bn)
        for fn in finger_names:
            for seg in (thumb_segs if fn == "Thumb" else other_segs):
                bn = f"{side}{fn}{seg}"
                if bn in rig.data.bones:
                    vg_map[bn] = obj.vertex_groups.new(name=bn)

    side_data = {}
    for side in ("left", "right"):
        la = bone_pos(rig, f"{side}LowerArm")
        hd = bone_pos(rig, f"{side}Hand")
        mid_tip = bone_pos(rig, f"{side}MiddleDistal", tail=True) if f"{side}MiddleDistal" in rig.data.bones else (hd + (hd - la).normalized() * 0.16)
        hand_fwd = (mid_tip - hd).normalized()
        chains = []
        for fn in finger_names:
            segs = thumb_segs if fn == "Thumb" else other_segs
            bnames = [f"{side}{fn}{s}" for s in segs]
            if all(bn in rig.data.bones for bn in bnames):
                seg_info = []
                for bn in bnames:
                    bh = bone_pos(rig, bn)
                    bt = bone_pos(rig, bn, tail=True)
                    seg_info.append((bn, bh, bt))
                chains.append((fn, seg_info, seg_info[0][1], seg_info[-1][2]))
        side_data[side] = (la, hd, hand_fwd, chains)

    min_knuckle_fwd_by_side: Dict[str, float] = {}
    for side in ("left", "right"):
        _la, hd, hand_fwd, chains = side_data[side]
        min_knuckle_fwd_by_side[side] = min(
            ((bh - hd).dot(hand_fwd) for fn, _si, bh, _bt in chains if fn != "Thumb"),
            default=0.045,
        )

    # Build welded cluster graph & centroids first for multi-source geodesic Dijkstra finger ownership
    v2c, adj, c_count = build_welded_adjacency(obj)
    c_pos_sum = np.zeros((c_count, 3), dtype=np.float32)
    c_cnt = [0] * c_count
    for v in obj.data.vertices:
        cid = v2c[v.index]
        c_cnt[cid] += 1
        c_pos_sum[cid, 0] += v.co.x
        c_pos_sum[cid, 1] += v.co.y
        c_pos_sum[cid, 2] += v.co.z
    c_pos = c_pos_sum / np.maximum(1, np.array(c_cnt, dtype=np.float32))[:, None]

    def _glove_nb_dist(a: int, b: int) -> float:
        dx = float(c_pos[b, 0] - c_pos[a, 0])
        dy = float(c_pos[b, 1] - c_pos[a, 1])
        dz = float(c_pos[b, 2] - c_pos[a, 2])
        return math.sqrt(dx * dx + dy * dy + dz * dz)

    c_owner: List[Optional[Tuple[str, str]]] = [None] * c_count
    chain_lookup: Dict[Tuple[str, str], Tuple[List[Tuple[str, Vector, Vector]], Vector, Vector]] = {}
    c_palm_s = np.zeros(c_count, dtype=np.float32)
    thumb_geom_by_side: Dict[str, Tuple[Vector, Vector, float]] = {}

    def _seg_dist(pt: Vector, a: Vector, b: Vector) -> Tuple[float, float, float]:
        ax = b - a
        ln = max(1e-5, ax.length)
        u = ax / ln
        s = (pt - a).dot(u)
        sc = max(0.0, min(ln, s))
        return s, ln, (pt - (a + u * sc)).length

    for side, sign in (("left", 1.0), ("right", -1.0)):
        _la, hd, hand_fwd, chains = side_data[side]
        min_knuckle = min_knuckle_fwd_by_side[side]
        four_chains = []
        thumb_chain = None
        index_chain = None
        for fn, seg_info, bh, bt in chains:
            chain_lookup[(side, fn)] = (seg_info, bh, bt)
            if fn == "Thumb":
                thumb_chain = (bh, bt)
                t_dir = (bt - bh).normalized() if (bt - bh).length > 1e-5 else hand_fwd
                thumb_geom_by_side[side] = (bh, t_dir, max(1e-4, (bt - bh).length))
            else:
                four_chains.append((fn, seg_info, bh, bt))
                if fn == "Index":
                    index_chain = (bh, bt)

        side_cids = [cid for cid in range(c_count) if float(c_pos[cid, 0]) * sign >= 0.0]
        # 1. Tight Thumb cylinder ownership (prevents Thumb from flooding palm / Index wall)
        for cid in side_cids:
            cp = Vector((float(c_pos[cid, 0]), float(c_pos[cid, 1]), float(c_pos[cid, 2])))
            c_palm_s[cid] = (cp - hd).dot(hand_fwd)
            if thumb_chain is not None:
                s_th, th_len, perp_th = _seg_dist(cp, thumb_chain[0], thumb_chain[1])
                if 0.010 <= s_th <= th_len * 1.25 and perp_th <= 0.036:
                    ix_d = _seg_dist(cp, index_chain[0], index_chain[1])[2] if index_chain is not None else 1e9
                    if perp_th < ix_d * 0.85:
                        c_owner[cid] = (side, "Thumb")

        # 2. 4-finger geodesic Dijkstra strictly for Index/Middle/Ring/Little
        eligible_4: Set[int] = {
            cid for cid in side_cids
            if c_owner[cid] is None and float(c_palm_s[cid]) > min_knuckle - 0.012
        }
        best_dist: Dict[int, float] = {}
        pq: List[Tuple[float, int, str]] = []
        tail_pts_4 = [(fn, bt) for fn, _si, _bh, bt in four_chains]
        for fn, bt in tail_pts_4:
            if not eligible_4:
                continue
            nearest_cid = min(
                eligible_4,
                key=lambda cid: (Vector((float(c_pos[cid, 0]), float(c_pos[cid, 1]), float(c_pos[cid, 2]))) - bt).length,
            )
            seeds = {nearest_cid}
            for cid in eligible_4:
                cp = Vector((float(c_pos[cid, 0]), float(c_pos[cid, 1]), float(c_pos[cid, 2])))
                if (cp - bt).length <= 0.012:
                    nearest_fn = min(tail_pts_4, key=lambda pair: (cp - pair[1]).length)[0]
                    if nearest_fn == fn:
                        seeds.add(cid)
            for sc in seeds:
                best_dist[sc] = 0.0
                c_owner[sc] = (side, fn)
                heapq.heappush(pq, (0.0, sc, fn))

        while pq:
            d_cur, u, fn_cur = heapq.heappop(pq)
            if d_cur > best_dist.get(u, 1e9) + 1e-9:
                continue
            for nb in adj[u]:
                if nb not in eligible_4:
                    continue
                nd = d_cur + _glove_nb_dist(u, nb)
                if nd < best_dist.get(nb, 1e9):
                    best_dist[nb] = nd
                    c_owner[nb] = (side, fn_cur)
                    heapq.heappush(pq, (nd, nb, fn_cur))

        # Fallback only for tiny disconnected islands inside the 4-finger eligible zone
        for cid in eligible_4:
            if c_owner[cid] is not None:
                continue
            cp = Vector((float(c_pos[cid, 0]), float(c_pos[cid, 1]), float(c_pos[cid, 2])))
            best_fn_fb = None
            best_d_fb = 1e9
            for fn, _si, bh, bt in four_chains:
                f_axis = bt - bh
                f_len = max(1e-4, f_axis.length)
                fu = f_axis / f_len
                s_cl = max(0.0, min(f_len * 1.45, (cp - bh).dot(fu)))
                d = (cp - (bh + fu * s_cl)).length
                if d < best_d_fb:
                    best_d_fb = d
                    best_fn_fb = fn
            if best_fn_fb is not None:
                c_owner[cid] = (side, best_fn_fb)

    # 3. Per-vertex initial weights strictly on each finger's OWN 3-bone chain
    c_w: List[Dict[str, float]] = [{} for _ in range(c_count)]
    for v in obj.data.vertices:
        cid = v2c[v.index]
        p = v.co
        side = "left" if p.x >= 0.0 else "right"
        _la, hd, hand_fwd, _chains = side_data[side]
        s_palm = (p - hd).dot(hand_fwd)
        own = c_owner[cid]
        weights: Dict[str, float] = {}
        if own is None:
            if s_palm <= 0.016:
                w_hand = smoothstep(-0.035, 0.016, s_palm)
                weights[f"{side}LowerArm"] = 1.0 - w_hand
                weights[f"{side}Hand"] = w_hand
            else:
                weights[f"{side}Hand"] = 1.0
        else:
            seg_info, best_bh, best_bt = chain_lookup[own]
            f_axis = best_bt - best_bh
            f_len = max(1e-4, f_axis.length)
            fu = f_axis / f_len
            sf = (p - best_bh).dot(fu)
            if own[1] == "Thumb":
                w_finger = smoothstep(0.010, 0.032, sf)
                blend_r = 0.012
            else:
                w_finger = smoothstep(-0.010, 0.016, sf)
                blend_r = 0.011
            if w_finger < 0.999:
                weights[f"{side}Hand"] = 1.0 - w_finger
            b0_n, _b0_h, _ = seg_info[0]
            b1_n, b1_h, _ = seg_info[1]
            b2_n, b2_h, _ = seg_info[2]
            j01 = (b1_h - best_bh).dot(fu)
            j12 = (b2_h - best_bh).dot(fu)
            w_to_1 = smoothstep(j01 - blend_r, j01 + blend_r, sf)
            w_to_2 = smoothstep(j12 - blend_r, j12 + blend_r, sf)
            weights[b0_n] = weights.get(b0_n, 0.0) + w_finger * (1.0 - w_to_1)
            weights[b1_n] = weights.get(b1_n, 0.0) + w_finger * (w_to_1 * (1.0 - w_to_2))
            weights[b2_n] = weights.get(b2_n, 0.0) + w_finger * w_to_2
        for k, val in weights.items():
            c_w[cid][k] = c_w[cid].get(k, 0.0) + val

    for cid in range(c_count):
        cnt = max(1, c_cnt[cid])
        for k in list(c_w[cid].keys()):
            c_w[cid][k] /= cnt

    # 4. Precompute neighbor weights, tip locks & mid/distal Hand exclusion locks
    c_nb_weights: List[List[Tuple[int, float]]] = [[] for _ in range(c_count)]
    c_is_tip_locked = [False] * c_count
    c_is_mid_ring = [False] * c_count
    c_no_hand = [False] * c_count
    c_palm_allows_thumb = [False] * c_count
    non_thumb_names = ("Index", "Middle", "Ring", "Little")

    for cid in range(c_count):
        nbs = adj[cid]
        if nbs:
            raw_nw = [(nb, 1.0 / max(0.0015, _glove_nb_dist(cid, nb))) for nb in nbs]
            nw_sum = sum(w for _, w in raw_nw)
            c_nb_weights[cid] = [(nb, w / nw_sum) for nb, w in raw_nw]
        cp = Vector((float(c_pos[cid, 0]), float(c_pos[cid, 1]), float(c_pos[cid, 2])))
        own = c_owner[cid]
        if own is not None:
            _si, bh, bt = chain_lookup[own]
            max_td = 0.022 if own[1] == "Thumb" else 0.015
            if (cp - bt).length <= max_td:
                c_is_tip_locked[cid] = True
            f_axis = bt - bh
            f_len = max(1e-4, f_axis.length)
            if (cp - bh).dot(f_axis / f_len) > 0.30 * f_len:
                c_no_hand[cid] = True
        else:
            side_c = "left" if float(c_pos[cid, 0]) >= 0.0 else "right"
            tg = thumb_geom_by_side.get(side_c)
            if tg is not None:
                th_h, th_u, th_len = tg
                s_th, _ln, perp_th = _seg_dist(cp, th_h, th_h + th_u * th_len)
                if s_th >= 0.004 and perp_th <= 0.032:
                    c_palm_allows_thumb[cid] = True
        side_m = "left" if float(c_pos[cid, 0]) >= 0.0 else "right"
        for fn in finger_names:
            cl = chain_lookup.get((side_m, fn))
            if cl is None:
                continue
            _bn, mh, mt = cl[0][1]
            fd = mt - mh
            fl = fd.length
            if fl < 1e-4:
                continue
            fu = fd / fl
            rel = cp - mh
            sp = rel.dot(fu)
            if 0.05 * fl <= sp <= 0.95 * fl and (rel - fu * sp).length <= 0.020:
                c_is_mid_ring[cid] = True
                break

    c_is_webbing = [False] * c_count
    c_is_finger_shaft = [False] * c_count
    for cid in range(c_count):
        own_w = c_owner[cid]
        if own_w is None:
            continue
        _si_w, bh_w, bt_w = chain_lookup[own_w]
        ax_w = bt_w - bh_w
        ln_w = max(1e-4, ax_w.length)
        cp_w = Vector((float(c_pos[cid, 0]), float(c_pos[cid, 1]), float(c_pos[cid, 2])))
        sf_frac = (cp_w - bh_w).dot(ax_w / ln_w) / ln_w
        if sf_frac <= 0.22:
            c_is_webbing[cid] = True
        else:
            c_is_finger_shaft[cid] = True

    def _allowed(k: str, cid: int) -> bool:
        own_t = c_owner[cid]
        side_c = "left" if float(c_pos[cid, 0]) >= 0.0 else "right"
        if c_is_tip_locked[cid] and own_t is not None:
            return k.startswith(f"{own_t[0]}{own_t[1]}")
        if own_t is not None:
            if "LowerArm" in k:
                return False
            if c_is_finger_shaft[cid]:
                # Strict per-finger chain isolation beyond the webbing so fingers curl cleanly without merging.
                return k.startswith(f"{own_t[0]}{own_t[1]}")
            if own_t[1] == "Thumb":
                if any(fn in k for fn in non_thumb_names):
                    return False
            else:
                if "Thumb" in k:
                    return False
            if c_no_hand[cid] and k == f"{side_c}Hand":
                return False
            return True
        if float(c_palm_s[cid]) <= min_knuckle_fwd_by_side[side_c] - 0.035:
            if "Thumb" in k:
                return c_palm_allows_thumb[cid]
            if any(fn in k for fn in non_thumb_names):
                return False
        return True

    def _smooth_step(cids: List[int], self_alpha: float) -> Dict[int, Dict[str, float]]:
        out: Dict[int, Dict[str, float]] = {}
        for cid in cids:
            nws = c_nb_weights[cid]
            if not nws:
                out[cid] = c_w[cid]
                continue
            acc: Dict[str, float] = {
                k: val * self_alpha for k, val in c_w[cid].items() if _allowed(k, cid)
            }
            nb_acc: Dict[str, float] = {}
            used_w = 0.0
            for nb, nw in nws:
                for k, val in c_w[nb].items():
                    if not _allowed(k, cid):
                        continue
                    nb_acc[k] = nb_acc.get(k, 0.0) + val * nw
                    used_w += val * nw
            if used_w > 1e-6:
                sc = (1.0 - self_alpha) / used_w
                for k, val in nb_acc.items():
                    acc[k] = acc.get(k, 0.0) + val * sc
            else:
                acc = dict(c_w[cid])
            out[cid] = acc
        return out

    all_cids = list(range(c_count))
    for _ in range(15):
        updates = _smooth_step(all_cids, 0.45)
        for cid, acc in updates.items():
            c_w[cid] = acc

    for _ in range(35):
        hot: Set[int] = set()
        for cid in all_cids:
            w0 = c_w[cid]
            for nb in adj[cid]:
                if nb <= cid:
                    continue
                w1 = c_w[nb]
                keys = set(w0.keys()) | set(w1.keys())
                l1 = sum(abs(w0.get(k, 0.0) - w1.get(k, 0.0)) for k in keys)
                if l1 / max(0.002, _glove_nb_dist(cid, nb)) > 1.9:
                    hot.add(cid)
                    hot.add(nb)
        if not hot:
            break
        updates = _smooth_step(list(hot), 0.35)
        for cid, acc in updates.items():
            c_w[cid] = acc

    def _prune_glove_top4(wd: Dict[str, float], cid: int) -> Dict[str, float]:
        items = sorted(
            [(k, val) for k, val in wd.items() if val > 1e-4 and k in vg_map and _allowed(k, cid)],
            key=lambda pair: pair[1],
            reverse=True,
        )[:4]
        ws = sum(val for _, val in items)
        return {k: val / ws for k, val in items} if ws > 1e-6 else {}

    for cid in all_cids:
        c_w[cid] = _prune_glove_top4(c_w[cid], cid) or c_w[cid]

    # Unconstrained webbing cliff harmonization (strictly confined to palm + inter-finger webbing <= 22%!)
    for _ in range(45):
        hot_post: Set[int] = set()
        for cid in all_cids:
            if c_is_finger_shaft[cid]:
                continue
            w0 = c_w[cid]
            for nb in adj[cid]:
                if nb <= cid or c_is_finger_shaft[nb]:
                    continue
                w1 = c_w[nb]
                keys = set(w0.keys()) | set(w1.keys())
                l1 = sum(abs(w0.get(k, 0.0) - w1.get(k, 0.0)) for k in keys)
                if l1 / max(0.002, _glove_nb_dist(cid, nb)) > 2.3:
                    hot_post.add(cid)
                    hot_post.add(nb)
        if not hot_post:
            break
        post_updates: Dict[int, Dict[str, float]] = {}
        for cid in hot_post:
            if c_is_tip_locked[cid] or c_is_mid_ring[cid] or c_is_finger_shaft[cid]:
                continue
            nws = c_nb_weights[cid]
            if not nws:
                continue
            acc: Dict[str, float] = {k: val * 0.40 for k, val in c_w[cid].items() if k in vg_map}
            nb_acc: Dict[str, float] = {}
            used_w = 0.0
            for nb, nw in nws:
                for k, val in c_w[nb].items():
                    if k not in vg_map:
                        continue
                    nb_acc[k] = nb_acc.get(k, 0.0) + val * nw
                    used_w += val * nw
            if used_w > 1e-6:
                sc = 0.60 / used_w
                for k, val in nb_acc.items():
                    acc[k] = acc.get(k, 0.0) + val * sc
                items = sorted(
                    [(k, val) for k, val in acc.items() if val > 1e-4],
                    key=lambda pair: pair[1],
                    reverse=True,
                )[:4]
                ws = sum(val for _, val in items)
                if ws > 1e-6:
                    post_updates[cid] = {k: val / ws for k, val in items}
        for cid, acc in post_updates.items():
            c_w[cid] = acc

    # Analytical fist-pose LBS edge-stretch refinement (touches only violating edges > 2.02x)
    id_aff = np.eye(3, 4, dtype=np.float32)
    bone_delta: Dict[str, np.ndarray] = {}
    for side in ("left", "right"):
        bone_delta[f"{side}LowerArm"] = id_aff
        bone_delta[f"{side}Hand"] = id_aff
        hand_b = rig.data.bones.get(f"{side}Hand")
        idx_b = rig.data.bones.get(f"{side}IndexProximal")
        idx_m_b = rig.data.bones.get(f"{side}IndexIntermediate")
        mid_b = rig.data.bones.get(f"{side}MiddleProximal")
        lit_b = rig.data.bones.get(f"{side}LittleProximal")
        if not (hand_b and idx_b and mid_b and lit_b):
            continue
        p_hand = rig.matrix_world @ hand_b.head_local
        p_idx = rig.matrix_world @ idx_b.head_local
        p_mid = rig.matrix_world @ mid_b.head_local
        p_lit = rig.matrix_world @ lit_b.head_local
        p_idx_mid = (rig.matrix_world @ idx_m_b.head_local) if idx_m_b else p_mid
        hf = p_mid - p_hand
        hf = hf.normalized() if hf.length > 1e-4 else Vector((0, 0, -1))
        ru = p_lit - p_idx
        ru = ru.normalized() if ru.length > 1e-4 else Vector((0, 1, 0))
        palm_in = hf.cross(ru) if side == "right" else ru.cross(hf)
        palm_in = palm_in.normalized() if palm_in.length > 1e-4 else Vector((-1 if side == "right" else 1, 0, 0))
        for fn in finger_names:
            segs = thumb_segs if fn == "Thumb" else other_segs
            bs = [rig.data.bones.get(f"{side}{fn}{seg}") for seg in segs]
            d_parent = Matrix.Identity(4)
            for si, (seg, bone) in enumerate(zip(segs, bs)):
                if bone is None:
                    continue
                head = rig.matrix_world @ bone.head_local
                if si + 1 < len(bs) and bs[si + 1] is not None:
                    bdir = (rig.matrix_world @ bs[si + 1].head_local) - head
                elif si > 0 and bs[si - 1] is not None:
                    bdir = head - (rig.matrix_world @ bs[si - 1].head_local)
                else:
                    bdir = hf
                bdir = bdir.normalized() if bdir.length > 1e-4 else hf
                if fn == "Thumb":
                    tgt = (p_idx_mid + palm_in * 0.024 + hf * 0.012) - head
                    tgt = tgt.normalized() if tgt.length > 1e-4 else palm_in
                    ang = 0.38 if seg == "Metacarpal" else (0.44 if seg == "Proximal" else 0.36)
                else:
                    tgt = palm_in
                    f_sc = 1.06 if fn == "Little" else (1.02 if fn == "Ring" else (1.0 if fn == "Middle" else 1.02))
                    seg_c = 0.96 if seg == "Proximal" else (1.04 if seg == "Intermediate" else 0.56)
                    ang = seg_c * f_sc
                ax_w = bdir.cross(tgt)
                ax_w = ax_w.normalized() if ax_w.length > 1e-4 else hf.cross(palm_in).normalized()
                d_loc = Matrix.Translation(head) @ Quaternion(ax_w, ang).to_matrix().to_4x4() @ Matrix.Translation(-head)
                d_cur = d_parent @ d_loc
                d_parent = d_cur
                bone_delta[f"{side}{fn}{seg}"] = np.array(d_cur[:3], dtype=np.float32)

    edges_chk = [(cid, nb, _glove_nb_dist(cid, nb)) for cid in all_cids for nb in adj[cid] if nb > cid]
    edges_chk = [(a, b, d) for a, b, d in edges_chk if d > 0.0015]
    for _ in range(20):
        p_def = np.zeros_like(c_pos)
        for cid in all_cids:
            cp = c_pos[cid]
            acc_p = np.zeros(3, dtype=np.float32)
            wsum_p = 0.0
            for k, val in c_w[cid].items():
                dm = bone_delta.get(k)
                if dm is None:
                    continue
                acc_p += (dm[:, :3] @ cp + dm[:, 3]) * val
                wsum_p += val
            p_def[cid] = (acc_p / wsum_p) if wsum_p > 1e-6 else cp
        relax_t: Dict[int, List[Dict[str, float]]] = {}
        for a, b, rlen in edges_chk:
            d_def = float(np.linalg.norm(p_def[b] - p_def[a]))
            if d_def / rlen <= 2.02:
                continue
            w0, w1 = c_w[a], c_w[b]
            keys = set(w0.keys()) | set(w1.keys())
            avg = {k: 0.5 * (w0.get(k, 0.0) + w1.get(k, 0.0)) for k in keys}
            top4 = sorted(
                [(k, val) for k, val in avg.items() if val > 1e-4 and k in vg_map],
                key=lambda pair: pair[1],
                reverse=True,
            )[:4]
            sw = sum(val for _, val in top4)
            if sw <= 1e-6:
                continue
            w_sh = {k: val / sw for k, val in top4}
            if not c_is_tip_locked[a]:
                relax_t.setdefault(a, []).append(w_sh)
            if not c_is_tip_locked[b]:
                relax_t.setdefault(b, []).append(w_sh)
        if not relax_t:
            break
        for cid, targets in relax_t.items():
            merged: Dict[str, float] = {}
            inv_n = 1.0 / len(targets)
            for t in targets:
                for k, val in t.items():
                    merged[k] = merged.get(k, 0.0) + val * inv_n
            cur = c_w[cid]
            blended = {k: 0.45 * cur.get(k, 0.0) + 0.55 * merged.get(k, 0.0) for k in set(cur.keys()) | set(merged.keys())}
            top4 = sorted(
                [(k, val) for k, val in blended.items() if val > 1e-4 and k in vg_map],
                key=lambda pair: pair[1],
                reverse=True,
            )[:4]
            sw = sum(val for _, val in top4)
            if sw > 1e-6:
                c_w[cid] = {k: val / sw for k, val in top4}

    # Prune to top-4 normalized weights
    for v in obj.data.vertices:
        items = [(k, val) for k, val in c_w[v2c[v.index]].items() if val > 1e-4 and k in vg_map]
        items.sort(key=lambda pair: pair[1], reverse=True)
        items = items[:4]
        wsum = sum(val for _, val in items)
        if wsum > 1e-6:
            for k, val in items:
                vg_map[k].add([v.index], val / wsum, "REPLACE")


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
    elif slot == "gloves":
        assign_finger_isolated_glove_weights(obj, rig)
    else:
        has_sleeves = bool(cfg and cfg.get("has_sleeves"))
        short_sleeve = bool(cfg and cfg.get("short_sleeve", False))
        # Strict bone-domain isolation per slot:
        # - NEVER allow Hand or finger bones on top/outerwear
        # - NEVER allow LowerArm on short_sleeve or sleeveless garments
        # - NEVER allow UpperArm on sleeveless garments (fixes 53x brenna-chestplate spikes!)
        allowed_substrings: Tuple[str, ...]
        if slot == "boots":
            allowed_substrings = ("UpperLeg", "LowerLeg", "Foot", "Toes")
        elif slot == "bottom":
            allowed_substrings = ("hips", "spine", "UpperLeg", "LowerLeg", "Foot")
        elif slot == "belt":
            allowed_substrings = ("hips", "spine", "UpperLeg")
        elif slot == "top":
            if has_sleeves and not short_sleeve:
                allowed_substrings = ("hips", "spine", "chest", "upperChest", "neck", "Shoulder", "UpperArm", "LowerArm")
            elif has_sleeves and short_sleeve:
                allowed_substrings = ("hips", "spine", "chest", "upperChest", "neck", "Shoulder", "UpperArm")
            else:
                allowed_substrings = ("hips", "spine", "chest", "upperChest", "neck", "Shoulder")
        else:  # outerwear
            if has_sleeves and not short_sleeve:
                allowed_substrings = (
                    "hips", "spine", "chest", "upperChest", "neck",
                    "Shoulder", "UpperArm", "LowerArm", "UpperLeg", "LowerLeg",
                )
            elif has_sleeves and short_sleeve:
                allowed_substrings = (
                    "hips", "spine", "chest", "upperChest", "neck",
                    "Shoulder", "UpperArm", "UpperLeg", "LowerLeg",
                )
            elif cfg and cfg.get("sleeveless") and not cfg.get("cloth_sim"):
                # Rigid sleeveless cuirass stays strictly on torso bones (eliminates 5.32x midline stealth tear)
                allowed_substrings = ("hips", "spine", "chest", "upperChest", "neck", "Shoulder")
            else:
                allowed_substrings = (
                    "hips", "spine", "chest", "upperChest", "neck",
                    "Shoulder", "UpperLeg", "LowerLeg",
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
        torso_only_indices: Set[int] = set()
        no_lower_arm_indices: Set[int] = set()
        for vg in obj.vertex_groups:
            if any(sub in vg.name for sub in allowed_substrings):
                keep_indices.add(vg.index)
                if not any(sub in vg.name for sub in ("LowerArm", "Hand", "Thumb", "Index", "Middle", "Ring", "Little")):
                    no_lower_arm_indices.add(vg.index)
                if not any(sub in vg.name for sub in ("UpperArm", "LowerArm", "Hand")):
                    torso_only_indices.add(vg.index)
            if slot == "outerwear" and has_sleeves and any(sub in vg.name for sub in ("Shoulder", "UpperArm", "LowerArm")):
                if vg.index in keep_indices:
                    arm_only_indices.add(vg.index)
        ua_x_raw = abs(bone_pos(rig, "leftUpperArm").x)
        ua_x_cut = ua_x_raw * 1.12
        torso_x_cut = ua_x_raw * 0.78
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
        torso_bone_heads = [
            (vg.index, bone_pos(rig, vg.name))
            for vg in obj.vertex_groups
            if vg.index in torso_only_indices and vg.name in rig.data.bones
        ]
        hips_vg = obj.vertex_groups.get("hips")
        for v in obj.data.vertices:
            all_groups = [(int(g.group), float(g.weight)) for g in v.groups]
            if slot == "outerwear" and has_sleeves and abs(v.co.x) > ua_x_cut and v.co.z > hips_z_cut and arm_only_indices:
                allowed_v = arm_only_indices
                fb_bones = arm_bone_heads or allowed_bone_heads
            elif slot in ("top", "outerwear") and abs(v.co.x) < torso_x_cut and torso_only_indices:
                # Strictly forbid UpperArm/LowerArm/Hand leaks on torso core vertices!
                allowed_v = torso_only_indices
                fb_bones = torso_bone_heads or allowed_bone_heads
            else:
                allowed_v = keep_indices
                fb_bones = allowed_bone_heads
            kept = [(gi, gw) for gi, gw in all_groups if gi in allowed_v and gw > 1e-4]

            # Symmetric cross-midline pelvis blend prevents hard leftUpperLeg/rightUpperLeg tears across x=0!
            # Loose coats & sashes (outerwear/belt) use a wider skirt blend so hems never rip >2.2x in stealth/combat.
            if slot in ("outerwear", "bottom", "belt") and hips_vg is not None:
                mid_w = 0.18 if slot in ("outerwear", "belt") else 0.21
                if abs(v.co.x) < mid_w:
                    leg_blend = smoothstep(0.0, mid_w, abs(v.co.x))
                    if slot in ("outerwear", "belt"):
                        leg_blend *= 0.25
                    hips_add = 0.0
                    blended: List[Tuple[int, float]] = []
                    for gi, gw in kept:
                        gn = obj.vertex_groups[gi].name
                        if "UpperLeg" in gn or "LowerLeg" in gn:
                            blended.append((gi, gw * leg_blend))
                            hips_add += gw * (1.0 - leg_blend)
                        else:
                            blended.append((gi, gw))
                    if hips_add > 1e-4:
                        merged_m: Dict[int, float] = {}
                        for gi, gw in blended:
                            if gw > 1e-4:
                                merged_m[gi] = merged_m.get(gi, 0.0) + gw
                        merged_m[hips_vg.index] = merged_m.get(hips_vg.index, 0.0) + hips_add
                        kept = list(merged_m.items())
                elif slot in ("outerwear", "belt"):
                    # Soften outer coat skirt/sash leg pull so adjacent pleats never stretch >2.2x
                    hips_add = 0.0
                    blended = []
                    for gi, gw in kept:
                        gn = obj.vertex_groups[gi].name
                        if "UpperLeg" in gn or "LowerLeg" in gn:
                            blended.append((gi, gw * 0.25))
                            hips_add += gw * 0.75
                        else:
                            blended.append((gi, gw))
                    if hips_add > 1e-4:
                        merged_m = {}
                        for gi, gw in blended:
                            if gw > 1e-4:
                                merged_m[gi] = merged_m.get(gi, 0.0) + gw
                        merged_m[hips_vg.index] = merged_m.get(hips_vg.index, 0.0) + hips_add
                        kept = list(merged_m.items())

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

        if has_sleeves and slot in ("top", "outerwear"):
            assign_bone_axis_sleeve_weights(obj, rig, short_sleeve=short_sleeve)

        # Inverse-distance weighted spatial-gradient Jacobi smoothing (LBS stretch ~ ||dw||_1 / L_edge)
        if slot in ("top", "outerwear", "bottom", "belt"):
            v2c, adj, c_count = build_welded_adjacency(obj)
            c_w: List[Dict[int, float]] = [{} for _ in range(c_count)]
            c_pos_sum = np.zeros((c_count, 3), dtype=np.float32)
            c_cnt = [0] * c_count
            for v in obj.data.vertices:
                cid = v2c[v.index]
                c_cnt[cid] += 1
                c_pos_sum[cid, 0] += v.co.x
                c_pos_sum[cid, 1] += v.co.y
                c_pos_sum[cid, 2] += v.co.z
                for g in v.groups:
                    if g.weight > 1e-4 and int(g.group) in keep_indices:
                        c_w[cid][int(g.group)] = c_w[cid].get(int(g.group), 0.0) + float(g.weight)
            c_pos = c_pos_sum / np.maximum(1, np.array(c_cnt, dtype=np.float32))[:, None]
            for cid in range(c_count):
                cnt = max(1, c_cnt[cid])
                for gi in list(c_w[cid].keys()):
                    c_w[cid][gi] /= cnt

            # Collapse redundant middle `chest` into 50% `spine` + 50% `upperChest` on top/outerwear
            # so torso uses 3 bones and slot 4 stays permanently free for UpperArm/Shoulder/UpperLeg
            if slot in ("top", "outerwear"):
                vg_chest = obj.vertex_groups.get("chest")
                vg_spine = obj.vertex_groups.get("spine")
                vg_uchest = obj.vertex_groups.get("upperChest")
                if (
                    vg_chest is not None
                    and vg_spine is not None
                    and vg_uchest is not None
                    and vg_spine.index in keep_indices
                    and vg_uchest.index in keep_indices
                ):
                    gi_c, gi_s, gi_u = vg_chest.index, vg_spine.index, vg_uchest.index
                    for cid in range(c_count):
                        cw_val = c_w[cid].pop(gi_c, 0.0)
                        if cw_val > 0.0:
                            c_w[cid][gi_s] = c_w[cid].get(gi_s, 0.0) + cw_val * 0.5
                            c_w[cid][gi_u] = c_w[cid].get(gi_u, 0.0) + cw_val * 0.5
                    keep_indices.discard(gi_c)
                    allowed_bone_heads = [pair for pair in allowed_bone_heads if pair[0] != gi_c]

            flared_bell_w = bool(cfg and cfg.get("sleeve_flared_bell", False))
            ua_z_raw = bone_pos(rig, "leftUpperArm").z
            la_l_w = bone_pos(rig, "leftLowerArm") if flared_bell_w else None
            hd_l_w = bone_pos(rig, "leftHand") if flared_bell_w else None
            la_r_w = bone_pos(rig, "rightLowerArm") if flared_bell_w else None
            hd_r_w = bone_pos(rig, "rightHand") if flared_bell_w else None
            lower_arm_only_l = {gi for gi in keep_indices if obj.vertex_groups[gi].name == "leftLowerArm"} if flared_bell_w else set()
            lower_arm_only_r = {gi for gi in keep_indices if obj.vertex_groups[gi].name == "rightLowerArm"} if flared_bell_w else set()
            knee_z_bottom = bone_pos(rig, "leftLowerLeg").z if slot == "bottom" and "leftLowerLeg" in rig.data.bones else -1e9
            c_allowed_gi: List[Set[int]] = []
            for cid in range(c_count):
                cx = abs(float(c_pos[cid, 0]))
                cz = float(c_pos[cid, 2])
                if flared_bell_w and cx > ua_x_raw * 1.15 and cz > hips_z_cut and la_l_w is not None and hd_l_w is not None and la_r_w is not None and hd_r_w is not None:
                    sgn_c = 1.0 if float(c_pos[cid, 0]) >= 0.0 else -1.0
                    la_c = la_l_w if sgn_c > 0 else la_r_w
                    hd_c = hd_l_w if sgn_c > 0 else hd_r_w
                    av_c = hd_c - la_c
                    al_c = max(1e-4, av_c.length)
                    p_c = Vector((float(c_pos[cid, 0]), float(c_pos[cid, 1]), float(c_pos[cid, 2])))
                    t_c = (p_c - la_c).dot(av_c / al_c) / al_c
                    only_la = lower_arm_only_l if sgn_c > 0 else lower_arm_only_r
                    if t_c >= 0.56 and only_la:
                        # Keep distal flared cuff 100% on LowerArm so sharp elbow bends never drift the cuff off-axis.
                        c_allowed_gi.append(only_la)
                        continue
                if slot == "outerwear" and has_sleeves and cx > ua_x_cut and cz > (ua_z_raw - 0.06 if flared_bell_w else hips_z_cut) and arm_only_indices:
                    c_allowed_gi.append(arm_only_indices & keep_indices)
                elif slot in ("top", "outerwear") and short_sleeve and no_lower_arm_indices:
                    c_allowed_gi.append(no_lower_arm_indices & keep_indices)
                elif slot in ("top", "outerwear") and cx < ua_x_raw * 0.72 and no_lower_arm_indices:
                    # Strictly forbid LowerArm/Hand/Finger inside torso while letting UpperArm fade smoothly across the armpit seam
                    c_allowed_gi.append(no_lower_arm_indices & keep_indices)
                elif flared_bell_w and cx < ua_x_raw * 1.28 and cz < hips_z_cut + 0.14 and no_lower_arm_indices:
                    # Keep drooping bell-sleeve armpit web off LowerArm so hips<->LowerArm edges never rip > 2.2x.
                    c_allowed_gi.append(no_lower_arm_indices & keep_indices)
                else:
                    c_allowed_gi.append(keep_indices)

            def _cluster_dist(a: int, b: int) -> float:
                dx = float(c_pos[b, 0] - c_pos[a, 0])
                dy = float(c_pos[b, 1] - c_pos[a, 1])
                dz = float(c_pos[b, 2] - c_pos[a, 2])
                return math.sqrt(dx * dx + dy * dy + dz * dz)

            c_nb_weights: List[List[Tuple[int, float]]] = [[] for _ in range(c_count)]
            for cid in range(c_count):
                nbs = adj[cid]
                if not nbs:
                    continue
                raw_nw = [(nb, 1.0 / max(0.0015, _cluster_dist(cid, nb))) for nb in nbs]
                nw_sum = sum(w for _, w in raw_nw)
                c_nb_weights[cid] = [(nb, w / nw_sum) for nb, w in raw_nw]

            # Smoothly fade hips/spine into UpperLeg across the mid-thigh BEFORE Jacobi passes on trousers
            # so hips never bleeds down into knee bends and zero binary cutoff cliff forms at crotch or knee.
            if slot == "bottom":
                hips_gi_pre = hips_vg.index if hips_vg is not None else -1
                spine_vg_pre = obj.vertex_groups.get("spine")
                spine_gi_pre = spine_vg_pre.index if spine_vg_pre is not None else -1
                lul_vg = obj.vertex_groups.get("leftUpperLeg")
                rul_vg = obj.vertex_groups.get("rightUpperLeg")
                lll_vg = obj.vertex_groups.get("leftLowerLeg")
                rll_vg = obj.vertex_groups.get("rightLowerLeg")
                lul_gi = lul_vg.index if lul_vg is not None else -1
                rul_gi = rul_vg.index if rul_vg is not None else -1
                lll_gi = lll_vg.index if lll_vg is not None else -1
                rll_gi = rll_vg.index if rll_vg is not None else -1
                for cid in range(c_count):
                    cz = float(c_pos[cid, 2])
                    if cz > knee_z_bottom + 0.12:
                        removed_ll = 0.0
                        for g_ll in (lll_gi, rll_gi):
                            if g_ll >= 0 and g_ll in c_w[cid]:
                                removed_ll += c_w[cid].pop(g_ll)
                        if removed_ll > 1e-5:
                            if hips_gi_pre >= 0 and hips_gi_pre in keep_indices:
                                c_w[cid][hips_gi_pre] = c_w[cid].get(hips_gi_pre, 0.0) + removed_ll
                            else:
                                tgt_leg = lul_gi if float(c_pos[cid, 0]) >= 0.0 else rul_gi
                                if tgt_leg >= 0 and tgt_leg in keep_indices:
                                    c_w[cid][tgt_leg] = c_w[cid].get(tgt_leg, 0.0) + removed_ll
                    if cz >= knee_z_bottom + 0.10:
                        continue
                    keep_hs = smoothstep(knee_z_bottom + 0.02, knee_z_bottom + 0.10, cz)
                    removed_w = 0.0
                    for g_rem in (hips_gi_pre, spine_gi_pre):
                        if g_rem >= 0 and g_rem in c_w[cid]:
                            old_v = c_w[cid][g_rem]
                            new_v = old_v * keep_hs
                            removed_w += old_v - new_v
                            if new_v > 1e-5:
                                c_w[cid][g_rem] = new_v
                            else:
                                c_w[cid].pop(g_rem, None)
                    if removed_w > 1e-5:
                        tgt_leg = lul_gi if float(c_pos[cid, 0]) >= 0.0 else rul_gi
                        if tgt_leg >= 0 and tgt_leg in keep_indices:
                            c_w[cid][tgt_leg] = c_w[cid].get(tgt_leg, 0.0) + removed_w

            # 30 inverse-distance weighted Jacobi passes (respecting per-region bone isolation)
            for _ in range(30):
                nxt_cw: List[Dict[int, float]] = [{} for _ in range(c_count)]
                for cid in range(c_count):
                    nws = c_nb_weights[cid]
                    if not nws:
                        nxt_cw[cid] = c_w[cid]
                        continue
                    allow_c = c_allowed_gi[cid]
                    acc: Dict[int, float] = {gi: gw * 0.45 for gi, gw in c_w[cid].items() if gi in allow_c}
                    for nb, nw in nws:
                        for gi, gw in c_w[nb].items():
                            if gi in allow_c:
                                acc[gi] = acc.get(gi, 0.0) + gw * (0.55 * nw)
                    nxt_cw[cid] = acc or c_w[cid]
                c_w = nxt_cw

            hot_passes = 100 if flared_bell_w else 60
            hot_thresh = 1.7 if flared_bell_w else 2.6
            for _ in range(hot_passes):
                hot: Set[int] = set()
                for cid in range(c_count):
                    w0 = c_w[cid]
                    for nb in adj[cid]:
                        if nb <= cid:
                            continue
                        w1 = c_w[nb]
                        keys = set(w0.keys()) | set(w1.keys())
                        l1 = sum(abs(w0.get(k, 0.0) - w1.get(k, 0.0)) for k in keys)
                        if l1 / max(0.002, _cluster_dist(cid, nb)) > hot_thresh:
                            hot.add(cid)
                            hot.add(nb)
                if not hot:
                    break
                updates: Dict[int, Dict[int, float]] = {}
                for cid in hot:
                    nws = c_nb_weights[cid]
                    if not nws:
                        continue
                    allow_c = c_allowed_gi[cid]
                    acc = {gi: gw * 0.40 for gi, gw in c_w[cid].items() if gi in allow_c}
                    for nb, nw in nws:
                        for gi, gw in c_w[nb].items():
                            if gi in allow_c:
                                acc[gi] = acc.get(gi, 0.0) + gw * (0.60 * nw)
                    if acc:
                        updates[cid] = acc
                for cid, acc in updates.items():
                    c_w[cid] = acc

            def _prune_top4(wd: Dict[int, float], allow_set: Set[int]) -> Dict[int, float]:
                items = sorted(
                    [(gi, gw) for gi, gw in wd.items() if gi in allow_set and gw > 1e-4],
                    key=lambda pair: pair[1],
                    reverse=True,
                )[:4]
                ws = sum(gw for _, gw in items)
                return {gi: gw / ws for gi, gw in items} if ws > 1e-6 else {}

            # Quantize to top-4 normalized bones
            for cid in range(c_count):
                c_w[cid] = _prune_top4(c_w[cid], c_allowed_gi[cid])

            post_passes = 50 if flared_bell_w else 25
            post_thresh = 1.8 if flared_bell_w else 2.8
            for _ in range(post_passes):
                hot_post: Set[int] = set()
                for cid in range(c_count):
                    w0 = c_w[cid]
                    for nb in adj[cid]:
                        if nb <= cid:
                            continue
                        w1 = c_w[nb]
                        keys = set(w0.keys()) | set(w1.keys())
                        l1 = sum(abs(w0.get(k, 0.0) - w1.get(k, 0.0)) for k in keys)
                        if l1 / max(0.002, _cluster_dist(cid, nb)) > post_thresh:
                            hot_post.add(cid)
                            hot_post.add(nb)
                if not hot_post:
                    break
                post_updates: Dict[int, Dict[int, float]] = {}
                for cid in hot_post:
                    nws = c_nb_weights[cid]
                    if not nws:
                        continue
                    allow_c = c_allowed_gi[cid]
                    acc = {gi: gw * 0.45 for gi, gw in c_w[cid].items() if gi in allow_c}
                    for nb, nw in nws:
                        for gi, gw in c_w[nb].items():
                            if gi in allow_c:
                                acc[gi] = acc.get(gi, 0.0) + gw * (0.55 * nw)
                    pruned = _prune_top4(acc, allow_c)
                    if pruned:
                        post_updates[cid] = pruned
                for cid, acc in post_updates.items():
                    c_w[cid] = acc
            knee_z_bottom = bone_pos(rig, "leftLowerLeg").z if slot == "bottom" and "leftLowerLeg" in rig.data.bones else -1e9
            hips_gi_bottom = hips_vg.index if (slot == "bottom" and hips_vg is not None) else -1
            for v in obj.data.vertices:
                # Snapshot group indices before mutating live VertexGroupElement proxies
                for gi in [int(g.group) for g in v.groups]:
                    obj.vertex_groups[gi].remove([v.index])
                cid_v = v2c[v.index]
                allow_v = c_allowed_gi[cid_v]
                w_dict = dict(c_w[cid_v])
                if hips_gi_bottom >= 0 and hips_gi_bottom in w_dict and v.co.z < knee_z_bottom + 0.04:
                    keep_f = smoothstep(knee_z_bottom - 0.04, knee_z_bottom + 0.04, v.co.z)
                    w_dict[hips_gi_bottom] *= keep_f
                items = [
                    (gi, gw)
                    for gi, gw in w_dict.items()
                    if gi in allow_v and gw > 1e-4
                ]
                items.sort(key=lambda pair: pair[1], reverse=True)
                items = items[:4]
                wsum = sum(gw for _, gw in items)
                if wsum <= 1e-6:
                    fb_list = [pair for pair in allowed_bone_heads if v.co.z >= knee_z_bottom - 0.04 or pair[0] != hips_gi_bottom] or allowed_bone_heads
                    if fb_list:
                        nearest_gi, _ = min(fb_list, key=lambda pair: (v.co - pair[1]).length)
                        obj.vertex_groups[nearest_gi].add([v.index], 1.0, "REPLACE")
                    continue
                for gi, gw in items:
                    obj.vertex_groups[gi].add([v.index], gw / wsum, "REPLACE")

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

    # For sleeved outerwear/top, build an arm-only KDTree so torso/ribcage species morphs (e.g. Orc)
    # never drag wide hanging sleeve cuffs sideways or backward.
    use_arm_morph_kd = bool(cfg and cfg.get("has_sleeves")) and slot in ("top", "outerwear")
    ua_x_m = abs(bone_pos(rig, "leftUpperArm").x) if use_arm_morph_kd else 0.0
    hips_z_m = bone_pos(rig, "hips").z if use_arm_morph_kd else 0.0
    kd_arm: Dict[float, KDTree] = {}
    if use_arm_morph_kd:
        for sign in (1.0, -1.0):
            arm_pts_idx = [
                (i, b_world[i]) for i in range(b_n)
                if b_world[i].x * sign > ua_x_m * 0.85 and b_world[i].z > hips_z_m + 0.06
            ]
            if len(arm_pts_idx) >= 12:
                kt = KDTree(len(arm_pts_idx))
                for bi, wp in arm_pts_idx:
                    kt.insert(wp, bi)
                kt.balance()
                kd_arm[sign] = kt

    g_n = len(obj.data.vertices)
    g_base = np.array([v.co[:] for v in obj.data.vertices], dtype=np.float32)
    # Precompute 6 nearest body vertices & inverse-distance weights
    k = 6
    nb_idx = np.empty((g_n, k), dtype=np.int32)
    nb_w = np.empty((g_n, k), dtype=np.float32)
    for gi in range(g_n):
        gx, gy, gz = float(g_base[gi, 0]), float(g_base[gi, 1]), float(g_base[gi, 2])
        p_g = Vector((gx, gy, gz))
        sign_g = 1.0 if gx >= 0.0 else -1.0
        tree = kd_arm[sign_g] if (use_arm_morph_kd and abs(gx) > ua_x_m * 0.92 and gz > hips_z_m + 0.08 and sign_g in kd_arm) else kd
        hits = tree.find_n(p_g, k)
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
    sh_l = bone_pos(rig, "leftShoulder")
    boot_top_z = max((float(v.co.z) for v in garment_obj.data.vertices), default=knee_z - 0.02) if slot == "boots" and len(garment_obj.data.vertices) > 0 else knee_z - 0.02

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
        # Never hide head/face/neck above collarbone; allow sleeved coat outer shoulder caps up to neck_z - 0.018
        is_outer_sh_cap = (
            slot == "outerwear"
            and bool(cfg.get("has_sleeves"))
            and abs(x) >= abs(sh_l.x) * 0.65
            and abs(x) <= abs(ua_l.x) * 1.28
        )
        if z >= (neck_z - 0.018 if is_outer_sh_cap else neck_z - 0.036):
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
            if z > boot_top_z - 0.008:
                continue
            if z <= 0.14:
                loc, _, _, dist = bvh.find_nearest(p)
                if loc is not None and dist < 0.18:
                    raw_hidden[i] = True
            elif ray_hits(ray_orig, bn, 0.090) or ray_hits(p + bn * 0.014, -bn, 0.045):
                raw_hidden[i] = True
            else:
                loc, _, _, dist = bvh.find_nearest(p)
                if loc is not None and dist < 0.045 and (loc - p).dot(bn) > -0.006:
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
            # Force-hide shoulder/acromion skin directly under sleeved coat caps ABOVE open_front skip
            if cfg.get("has_sleeves") and z >= ua_l.z - 0.04 and z <= neck_z - 0.018 and abs(x) >= abs(sh_l.x) * 0.65 and abs(x) <= abs(ua_l.x) * 1.28:
                if ray_hits(ray_orig, bn, 0.14) or ray_hits(p + Vector((0.0, 0.0, -0.015)), Vector((0.0, 0.0, 1.0)), 0.125):
                    arm_forced[i] = True
                    raw_hidden[i] = True
                    continue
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
                    stripped_faces = strip_mannequin_center_panel(piece_obj, rig=rig_obj, cfg=cfg, bvh=bvh)
                    print(f"    [open-front] stripped {stripped_faces} recessed mannequin center faces")
                if cfg.get("strip_front_chest_plug"):
                    plug_stripped = strip_front_chest_plug(piece_obj, rig_obj, cfg["strip_front_chest_plug"], bvh=bvh)
                    stripped_faces += plug_stripped
                    if plug_stripped > 0:
                        print(f"    [chest-plug] stripped {plug_stripped} front-center mannequin plug faces")
                if cfg.get("has_sleeves"):
                    cuff_stripped = strip_sleeve_end_caps(piece_obj, rig_obj, cfg)
                    stripped_faces += cuff_stripped
                    if cuff_stripped > 0:
                        print(f"    [cuff-open] stripped {cuff_stripped} solid Meshy wrist/sleeve end-cap faces")
                    recenter_sleeve_cuffs(piece_obj, rig_obj, cfg)

                rim_count = 0
                if quality_tier == "showcase":
                    # align_gloves/align_boots mirror BEFORE decimate_object, so apply the full pair cap directly.
                    # Keeps hero sculpt detail (20-25k tris) with 71-morph WebP+Meshopt GLBs <= 5 MiB each / <= 85 MB total.
                    target_max_tris = int(cfg.get("showcase_max_tris", 25000 if cfg["slot"] == "outerwear" else 22000))
                else:
                    target_max_tris = int(cfg["max_tris"])
                decimate_object(piece_obj, target_max_tris)
                if cfg.get("has_sleeves"):
                    recenter_sleeve_cuffs(piece_obj, rig_obj, cfg)
                    bore_stripped = strip_arm_axis_bore_faces(piece_obj, rig_obj, cfg)
                    stripped_faces += bore_stripped
                    if bore_stripped > 0:
                        print(f"    [bore-open] stripped {bore_stripped} post-decimation forearm bore faces")
                    recenter_sleeve_cuffs(piece_obj, rig_obj, cfg)
                    bore_safety = strip_arm_axis_bore_faces(piece_obj, rig_obj, cfg)
                    if bore_safety > 0:
                        stripped_faces += bore_safety
                        print(f"    [bore-safety] stripped {bore_safety} post-recenter forearm bore faces")
                if slot == "boots":
                    min_z_after = min(v.co.z for v in piece_obj.data.vertices)
                    if abs(min_z_after) > 1e-5:
                        for v in piece_obj.data.vertices:
                            v.co.z -= min_z_after
                        piece_obj.data.update()

                main_mat = make_gltf_pbr_material(
                    f"Mat_{slug}",
                    tex,
                    double_sided=bool(cfg.get("double_sided", True)),
                    mat_mode=str(cfg.get("mat_mode", "outfit")),
                )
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
                        boot_tuck_top_offset=float(cfg.get("boot_tuck_top_offset", -0.020)),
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
