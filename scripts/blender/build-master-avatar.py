#!/usr/bin/env python3
"""
SagaTree CC-01 — Reproducible Blender 5.0.1 + MPFB2 Canonical Master Avatar Generator.
0 Meshy credits. 100% local CC0-1.0 MakeHuman/MPFB2 pipeline.

Usage:
  /Applications/Blender.app/Contents/MacOS/Blender --background \
    --python scripts/blender/build-master-avatar.py -- \
    --out-dir public/assets/avatars/species \
    --work-dir .qa/runs/blender-master \
    [--variants masculine,feminine,neutral] \
    [--render-previews]
"""

from __future__ import annotations

import addon_utils
import importlib
import json
import math
import os
import subprocess
import sys
from pathlib import Path
from typing import Dict, List, Optional, Sequence, Tuple

import bmesh
import bpy
import numpy as np
from mathutils import Euler, Matrix, Vector

# ---------------------------------------------------------------------------
# Parse CLI arguments after `--`
# ---------------------------------------------------------------------------

def parse_args() -> dict:
    argv = sys.argv
    if "--" in argv:
        argv = argv[argv.index("--") + 1 :]
    else:
        argv = []
    out_dir = None
    work_dir = None
    variants = ["masculine", "feminine", "neutral"]
    render_previews = False
    i = 0
    while i < len(argv):
        a = argv[i]
        if a == "--out-dir" and i + 1 < len(argv):
            out_dir = Path(argv[i + 1]).resolve()
            i += 2
        elif a == "--work-dir" and i + 1 < len(argv):
            work_dir = Path(argv[i + 1]).resolve()
            i += 2
        elif a == "--variants" and i + 1 < len(argv):
            variants = [v.strip() for v in argv[i + 1].split(",") if v.strip()]
            i += 2
        elif a == "--render-previews":
            render_previews = True
            i += 1
        else:
            i += 1
    if not out_dir:
        raise SystemExit("Missing --out-dir")
    if not work_dir:
        work_dir = out_dir / "_work"
    return {
        "out_dir": out_dir,
        "work_dir": work_dir,
        "variants": variants,
        "render_previews": render_previews,
    }


# ---------------------------------------------------------------------------
# Enable MPFB2 & resolve target directory
# ---------------------------------------------------------------------------

def load_mpfb():
    addon_name = "bl_ext.blender_org.mpfb"
    addon_utils.enable(addon_name, default_set=False, persistent=False)
    hs = importlib.import_module(f"{addon_name}.services.humanservice").HumanService
    ts = importlib.import_module(f"{addon_name}.services.targetservice").TargetService
    mod_root = Path(importlib.import_module(addon_name).__file__).resolve().parent
    targets_root = mod_root / "data" / "targets"
    return hs, ts, targets_root


def resolve_target_path(targets_root: Path, rel_no_ext: str) -> Optional[Path]:
    for ext in (".target.gz", ".target"):
        p = targets_root / f"{rel_no_ext}{ext}"
        if p.exists():
            return p
    return None


def load_target_deltas(path: Path) -> List[Tuple[int, Vector]]:
    """Parse a MakeHuman .target or .target.gz file into (vertex_index, delta_vec) in Blender meters."""
    import gzip

    opener = gzip.open if str(path).endswith(".gz") else open
    deltas: List[Tuple[int, Vector]] = []
    # MakeHuman target units are decimeters (scale=0.1 -> meters).
    # MakeHuman axes are (X right, Y up, Z forward). Blender Z-up axes are (X, -Z, Y).
    with opener(path, "rt", encoding="utf-8", errors="ignore") as f:
        for line in f:
            line = line.strip()
            if not line or line.startswith("#"):
                continue
            parts = line.split()
            if len(parts) < 4:
                continue
            try:
                idx = int(parts[0])
                mx, my, mz = float(parts[1]), float(parts[2]), float(parts[3])
            except ValueError:
                continue
            # Convert MH (X, Y_up, Z_fwd) -> Blender (X, -Z, Y) * 0.1
            deltas.append((idx, Vector((mx * 0.1, -mz * 0.1, my * 0.1))))
    return deltas


def add_shapekey_from_deltas(
    obj: bpy.types.Object,
    name: str,
    delta_map: Dict[int, Vector],
    *,
    min_mag: float = 1e-6,
) -> bool:
    """Create a shape key on obj relative to Basis from a dict of {vert_idx: Vector}."""
    if not obj.data.shape_keys:
        obj.shape_key_add(name="Basis", from_mix=False)
    basis = obj.data.shape_keys.key_blocks["Basis"]
    sk = obj.data.shape_keys.key_blocks.get(name)
    if sk is None:
        sk = obj.shape_key_add(name=name, from_mix=False)
    n_verts = len(obj.data.vertices)
    # Always seed the full buffer from Basis so untouched verts never drift from Basis.
    buf = [0.0] * (n_verts * 3)
    basis.data.foreach_get("co", buf)
    applied = 0
    for idx, d in delta_map.items():
        if idx < 0 or idx >= n_verts:
            continue
        if d.length < min_mag:
            continue
        base = idx * 3
        buf[base] += d.x
        buf[base + 1] += d.y
        buf[base + 2] += d.z
        applied += 1
    sk.data.foreach_set("co", buf)
    sk.value = 0.0
    return applied > 0


def accumulate_targets(
    targets_root: Path,
    specs: Sequence[Tuple[str, float]],
    base_scale: float = 1.0,
    strict: bool = False,
) -> Dict[int, Vector]:
    """Sum weighted MPFB2 target files into a single {vert_idx: Vector} delta map."""
    acc: Dict[int, Vector] = {}
    for rel, weight in specs:
        p = resolve_target_path(targets_root, rel)
        if not p:
            if strict:
                raise RuntimeError(f"Missing required MPFB2 target: {rel}")
            print(f"[WARN] Missing MPFB2 target: {rel}")
            continue
        for idx, d in load_target_deltas(p):
            scaled = d * (weight * base_scale)
            prev = acc.get(idx)
            if prev is None:
                acc[idx] = scaled
            else:
                prev.x += scaled.x
                prev.y += scaled.y
                prev.z += scaled.z
    return acc


def mirror_delta_map(
    delta_map: Dict[int, Vector],
    verts: Sequence[bpy.types.MeshVertex],
    target_is_positive_x: bool,
) -> Dict[int, Vector]:
    """Keep deltas on one side (for soft-masking fallback when needed)."""
    out: Dict[int, Vector] = {}
    for idx, d in delta_map.items():
        if 0 <= idx < len(verts):
            x = verts[idx].co.x
            if (x >= 0.0) == target_is_positive_x:
                out[idx] = d.copy()
    return out


# ---------------------------------------------------------------------------
# Canonical VRM 1.0 Bone Renaming & Master Skeleton
# ---------------------------------------------------------------------------

GAME_ENGINE_TO_VRM_BONE: Dict[str, str] = {
    "Root": "root",
    "pelvis": "hips",
    "spine_01": "spine",
    "spine_02": "chest",
    "spine_03": "upperChest",
    "neck_01": "neck",
    "head": "head",
    "clavicle_l": "leftShoulder",
    "upperarm_l": "leftUpperArm",
    "lowerarm_l": "leftLowerArm",
    "hand_l": "leftHand",
    "clavicle_r": "rightShoulder",
    "upperarm_r": "rightUpperArm",
    "lowerarm_r": "rightLowerArm",
    "hand_r": "rightHand",
    "thigh_l": "leftUpperLeg",
    "calf_l": "leftLowerLeg",
    "foot_l": "leftFoot",
    "ball_l": "leftToes",
    "thigh_r": "rightUpperLeg",
    "calf_r": "rightLowerLeg",
    "foot_r": "rightFoot",
    "ball_r": "rightToes",
    # Fingers (left)
    "thumb_01_l": "leftThumbMetacarpal",
    "thumb_02_l": "leftThumbProximal",
    "thumb_03_l": "leftThumbDistal",
    "index_01_l": "leftIndexProximal",
    "index_02_l": "leftIndexIntermediate",
    "index_03_l": "leftIndexDistal",
    "middle_01_l": "leftMiddleProximal",
    "middle_02_l": "leftMiddleIntermediate",
    "middle_03_l": "leftMiddleDistal",
    "ring_01_l": "leftRingProximal",
    "ring_02_l": "leftRingIntermediate",
    "ring_03_l": "leftRingDistal",
    "pinky_01_l": "leftLittleProximal",
    "pinky_02_l": "leftLittleIntermediate",
    "pinky_03_l": "leftLittleDistal",
    # Fingers (right)
    "thumb_01_r": "rightThumbMetacarpal",
    "thumb_02_r": "rightThumbProximal",
    "thumb_03_r": "rightThumbDistal",
    "index_01_r": "rightIndexProximal",
    "index_02_r": "rightIndexIntermediate",
    "index_03_r": "rightIndexDistal",
    "middle_01_r": "rightMiddleProximal",
    "middle_02_r": "rightMiddleIntermediate",
    "middle_03_r": "rightMiddleDistal",
    "ring_01_r": "rightRingProximal",
    "ring_02_r": "rightRingIntermediate",
    "ring_03_r": "rightRingDistal",
    "pinky_01_r": "rightLittleProximal",
    "pinky_02_r": "rightLittleIntermediate",
    "pinky_03_r": "rightLittleDistal",
}


def get_vertex_group_indices(obj: bpy.types.Object, vg_name: str) -> set[int]:
    vg = obj.vertex_groups.get(vg_name)
    if not vg:
        return set()
    gi = vg.index
    out = set()
    for v in obj.data.vertices:
        for g in v.groups:
            if g.group == gi and g.weight > 0.5:
                out.add(v.index)
                break
    return out


def vg_center(obj: bpy.types.Object, vg_name: str) -> Optional[Vector]:
    idxs = get_vertex_group_indices(obj, vg_name)
    if not idxs:
        return None
    basis = obj.data.shape_keys.key_blocks["Basis"] if obj.data.shape_keys else None
    acc = Vector((0.0, 0.0, 0.0))
    for i in idxs:
        acc += basis.data[i].co if basis else obj.data.vertices[i].co
    return acc / len(idxs)


def rename_rig_to_vrm_and_add_eyes(rig: bpy.types.Object, human: bpy.types.Object) -> None:
    """Rename game_engine bones to VRM 1.0 canonical names & add leftEye/rightEye bones aligned to Basis centroids."""
    bpy.context.view_layer.update()
    human_to_rig = rig.matrix_world.inverted() @ human.matrix_world
    left_eye_local = vg_center(human, "helper-l-eye")
    right_eye_local = vg_center(human, "helper-r-eye")
    left_eye_c = (human_to_rig @ left_eye_local) if left_eye_local else None
    right_eye_c = (human_to_rig @ right_eye_local) if right_eye_local else None

    # Rename bones in edit mode (Blender automatically keeps matching vertex groups in sync).
    bpy.ops.object.mode_set(mode="OBJECT")
    bpy.ops.object.select_all(action="DESELECT")
    rig.select_set(True)
    bpy.context.view_layer.objects.active = rig
    bpy.ops.object.mode_set(mode="EDIT")

    for old_name, new_name in GAME_ENGINE_TO_VRM_BONE.items():
        eb = rig.data.edit_bones.get(old_name)
        if eb:
            eb.name = new_name

    head_eb = rig.data.edit_bones.get("head")
    if head_eb and left_eye_c and right_eye_c:
        for eye_bone_name, center in (("leftEye", left_eye_c), ("rightEye", right_eye_c)):
            eb = rig.data.edit_bones.new(eye_bone_name)
            eb.head = center
            eb.tail = center + Vector((0.0, -0.025, 0.0))  # forward (-Y in Blender)
            eb.parent = head_eb
            eb.use_deform = True

    bpy.ops.object.mode_set(mode="OBJECT")
    bpy.context.view_layer.update()

    # Assert world-space eye bone alignment < 5mm against Basis eyeball vertex centroids
    for eye_bone_name, eye_local in (("leftEye", left_eye_local), ("rightEye", right_eye_local)):
        bone = rig.data.bones.get(eye_bone_name)
        if bone and eye_local:
            bone_world = rig.matrix_world @ bone.head_local
            eye_world = human.matrix_world @ eye_local
            err_m = (bone_world - eye_world).length
            print(f"  eye-bone check {eye_bone_name}: err={err_m*1000:.2f} mm")
            if err_m >= 0.005:
                raise RuntimeError(f"{eye_bone_name} misaligned by {err_m:.4f} m (>= 0.005 m)")

    # Assign eyeball vertices 100% to leftEye/rightEye vertex groups
    for eye_bone_name, helper_vg in (("leftEye", "helper-l-eye"), ("rightEye", "helper-r-eye")):
        idxs = get_vertex_group_indices(human, helper_vg)
        if not idxs:
            continue
        eye_vg = human.vertex_groups.get(eye_bone_name) or human.vertex_groups.new(name=eye_bone_name)
        # Remove old bone weights from eyeball verts so eyes rotate cleanly
        for vg in list(human.vertex_groups):
            if vg.name in GAME_ENGINE_TO_VRM_BONE.values():
                vg.remove(list(idxs))
        eye_vg.add(list(idxs), 1.0, "REPLACE")


def symmetrize_a_pose(rig: bpy.types.Object, human: bpy.types.Object) -> None:
    """Keep a clean, natural, symmetric A-pose (~32 deg down from T-pose)."""
    # MPFB2's default rest pose is already a symmetric ~40 deg A-pose.
    # Enforce exact left/right X symmetry on paired bone heads/tails? No, leave MPFB2 exact
    # (MPFB2 base.obj and rig.game_engine are already authored symmetrically).
    pass


# ---------------------------------------------------------------------------
# Morph Definition Tables (23 Contract Morphs + Age + 6 Species + 8 Face Presets)
# ---------------------------------------------------------------------------

# Each entry: key -> (pos_targets, neg_targets)
BODY_MORPH_SPECS: Dict[str, Tuple[List[Tuple[str, float]], List[Tuple[str, float]]]] = {
    "height": (
        [("legs/upperlegs-height-incr", 0.55),
         ("legs/lowerlegs-height-incr", 0.55),
         ("torso/torso-scale-vert-incr", 0.45),
         ("neck/neck-scale-vert-incr", 0.25)],
        [("legs/upperlegs-height-decr", 0.55),
         ("legs/lowerlegs-height-decr", 0.55),
         ("torso/torso-scale-vert-decr", 0.45),
         ("neck/neck-scale-vert-decr", 0.25)],
    ),
    "headSize": (
        [("head/head-scale-horiz-incr", 0.85),
         ("head/head-scale-vert-incr", 0.85),
         ("head/head-scale-depth-incr", 0.85)],
        [("head/head-scale-horiz-decr", 0.85),
         ("head/head-scale-vert-decr", 0.85),
         ("head/head-scale-depth-decr", 0.85)],
    ),
    "shoulderWidth": (
        [("torso/measure-shoulder-dist-incr", 0.9),
         ("torso/torso-vshape-incr", 0.45),
         ("arms/l-upperarm-shoulder-muscle-incr", 0.35),
         ("arms/r-upperarm-shoulder-muscle-incr", 0.35)],
        [("torso/measure-shoulder-dist-decr", 0.9),
         ("torso/torso-vshape-decr", 0.45)],
    ),
    "chest": (
        [("torso/measure-bust-circ-incr", 0.85),
         ("torso/torso-muscle-pectoral-incr", 0.65),
         ("torso/torso-scale-depth-incr", 0.25)],
        [("torso/measure-bust-circ-decr", 0.85),
         ("torso/torso-muscle-pectoral-decr", 0.65),
         ("torso/torso-scale-depth-decr", 0.25)],
    ),
    "waist": (
        [("torso/measure-waist-circ-incr", 0.95),
         ("stomach/stomach-tone-decr", 0.35)],
        [("torso/measure-waist-circ-decr", 0.95),
         ("stomach/stomach-tone-incr", 0.35)],
    ),
    "hips": (
        [("hip/hip-scale-horiz-incr", 0.8),
         ("hip/hip-scale-depth-incr", 0.45),
         ("torso/measure-hips-circ-incr", 0.65)],
        [("hip/hip-scale-horiz-decr", 0.8),
         ("hip/hip-scale-depth-decr", 0.45),
         ("torso/measure-hips-circ-decr", 0.65)],
    ),
    "armLength": (
        [("arms/measure-upperarm-length-incr", 0.8),
         ("arms/measure-lowerarm-length-incr", 0.8)],
        [("arms/measure-upperarm-length-decr", 0.8),
         ("arms/measure-lowerarm-length-decr", 0.8)],
    ),
    "legLength": (
        [("legs/measure-upperleg-height-incr", 0.8),
         ("legs/measure-lowerleg-height-incr", 0.8)],
        [("legs/measure-upperleg-height-decr", 0.8),
         ("legs/measure-lowerleg-height-decr", 0.8)],
    ),
    "build": (
        [("torso/torso-scale-horiz-incr", 0.55),
         ("torso/torso-scale-depth-incr", 0.45),
         ("arms/l-upperarm-fat-incr", 0.65),
         ("arms/r-upperarm-fat-incr", 0.65),
         ("arms/l-lowerarm-fat-incr", 0.5),
         ("arms/r-lowerarm-fat-incr", 0.5),
         ("legs/l-upperleg-fat-incr", 0.65),
         ("legs/r-upperleg-fat-incr", 0.65),
         ("legs/l-lowerleg-fat-incr", 0.5),
         ("legs/r-lowerleg-fat-incr", 0.5),
         ("head/head-fat-incr", 0.45)],
        [("torso/torso-scale-horiz-decr", 0.45),
         ("torso/torso-scale-depth-decr", 0.35),
         ("arms/l-upperarm-fat-decr", 0.65),
         ("arms/r-upperarm-fat-decr", 0.65),
         ("arms/l-lowerarm-fat-decr", 0.5),
         ("arms/r-lowerarm-fat-decr", 0.5),
         ("legs/l-upperleg-fat-decr", 0.65),
         ("legs/r-upperleg-fat-decr", 0.65),
         ("legs/l-lowerleg-fat-decr", 0.5),
         ("legs/r-lowerleg-fat-decr", 0.5),
         ("head/head-fat-decr", 0.35)],
    ),
    "muscularity": (
        [("torso/torso-muscle-dorsi-incr", 0.85),
         ("torso/torso-muscle-pectoral-incr", 0.85),
         ("arms/l-upperarm-muscle-incr", 0.9),
         ("arms/r-upperarm-muscle-incr", 0.9),
         ("arms/l-lowerarm-muscle-incr", 0.8),
         ("arms/r-lowerarm-muscle-incr", 0.8),
         ("arms/l-upperarm-shoulder-muscle-incr", 0.85),
         ("arms/r-upperarm-shoulder-muscle-incr", 0.85),
         ("legs/l-upperleg-muscle-incr", 0.85),
         ("legs/r-upperleg-muscle-incr", 0.85),
         ("legs/l-lowerleg-muscle-incr", 0.8),
         ("legs/r-lowerleg-muscle-incr", 0.8)],
        [("torso/torso-muscle-dorsi-decr", 0.7),
         ("torso/torso-muscle-pectoral-decr", 0.7),
         ("arms/l-upperarm-muscle-decr", 0.75),
         ("arms/r-upperarm-muscle-decr", 0.75),
         ("arms/l-lowerarm-muscle-decr", 0.65),
         ("arms/r-lowerarm-muscle-decr", 0.65),
         ("legs/l-upperleg-muscle-decr", 0.75),
         ("legs/r-upperleg-muscle-decr", 0.75),
         ("legs/l-lowerleg-muscle-decr", 0.65),
         ("legs/r-lowerleg-muscle-decr", 0.65)],
    ),
    # --- Paket A: Full anatomical body sculptor (+17 bipolar keys) ---
    "neckWidth": (
        [("neck/neck-scale-horiz-incr", 0.9), ("neck/neck-scale-depth-incr", 0.65), ("neck/measure-neck-circ-incr", 0.55)],
        [("neck/neck-scale-horiz-decr", 0.9), ("neck/neck-scale-depth-decr", 0.65), ("neck/measure-neck-circ-decr", 0.55)],
    ),
    "neckLength": (
        [("neck/neck-scale-vert-incr", 0.9), ("neck/measure-neck-height-incr", 0.55)],
        [("neck/neck-scale-vert-decr", 0.9), ("neck/measure-neck-height-decr", 0.55)],
    ),
    "shoulderSlope": (
        [("arms/l-upperarm-shoulder-muscle-decr", 0.55), ("arms/r-upperarm-shoulder-muscle-decr", 0.55), ("torso/measure-napetowaist-dist-decr", 0.45)],
        [("arms/l-upperarm-shoulder-muscle-incr", 0.85), ("arms/r-upperarm-shoulder-muscle-incr", 0.85), ("torso/measure-napetowaist-dist-incr", 0.35)],
    ),
    "bustSize": (
        [("breast/female-young-averagemuscle-averageweight-maxcup-averagefirmness", 0.75), ("torso/measure-bust-circ-incr", 0.45)],
        [("breast/female-young-averagemuscle-averageweight-mincup-averagefirmness", 0.75), ("torso/measure-bust-circ-decr", 0.45)],
    ),
    "bustHeight": (
        [("breast/breast-trans-up", 0.95), ("breast/breast-volume-vert-up", 0.7)],
        [("breast/breast-trans-down", 0.95), ("breast/breast-volume-vert-down", 0.7)],
    ),
    "backWidth": (
        [("torso/torso-muscle-dorsi-incr", 0.9), ("torso/torso-vshape-incr", 0.65), ("torso/measure-shoulder-dist-incr", 0.35)],
        [("torso/torso-muscle-dorsi-decr", 0.9), ("torso/torso-vshape-decr", 0.65)],
    ),
    "torsoDepth": (
        [("torso/torso-scale-depth-incr", 0.95), ("torso/measure-frontchest-dist-incr", 0.55)],
        [("torso/torso-scale-depth-decr", 0.95), ("torso/measure-frontchest-dist-decr", 0.55)],
    ),
    "stomach": (
        [("stomach/stomach-pregnant-incr", 0.65), ("stomach/stomach-tone-decr", 0.65)],
        [("stomach/stomach-tone-incr", 0.95), ("torso/measure-waist-circ-decr", 0.35)],
    ),
    "buttocks": (
        [("buttocks/buttocks-volume-incr", 1.0), ("hip/hip-scale-depth-incr", 0.45)],
        [("buttocks/buttocks-volume-decr", 1.0), ("hip/hip-scale-depth-decr", 0.45)],
    ),
    "pelvisWidth": (
        [("hip/hip-scale-horiz-incr", 0.9), ("pelvis/pelvis-tone-decr", 0.35)],
        [("hip/hip-scale-horiz-decr", 0.9), ("pelvis/pelvis-tone-incr", 0.45)],
    ),
    "upperArmSize": (
        [("arms/l-upperarm-scale-horiz-incr", 0.75), ("arms/r-upperarm-scale-horiz-incr", 0.75),
         ("arms/l-upperarm-scale-depth-incr", 0.75), ("arms/r-upperarm-scale-depth-incr", 0.75),
         ("arms/measure-upperarm-circ-incr", 0.45)],
        [("arms/l-upperarm-scale-horiz-decr", 0.75), ("arms/r-upperarm-scale-horiz-decr", 0.75),
         ("arms/l-upperarm-scale-depth-decr", 0.75), ("arms/r-upperarm-scale-depth-decr", 0.75),
         ("arms/measure-upperarm-circ-decr", 0.45)],
    ),
    "forearmSize": (
        [("arms/l-lowerarm-scale-horiz-incr", 0.8), ("arms/r-lowerarm-scale-horiz-incr", 0.8),
         ("arms/l-lowerarm-scale-depth-incr", 0.8), ("arms/r-lowerarm-scale-depth-incr", 0.8)],
        [("arms/l-lowerarm-scale-horiz-decr", 0.8), ("arms/r-lowerarm-scale-horiz-decr", 0.8),
         ("arms/l-lowerarm-scale-depth-decr", 0.8), ("arms/r-lowerarm-scale-depth-decr", 0.8)],
    ),
    "handSize": (
        [("hands/l-hand-scale-incr", 0.95), ("hands/r-hand-scale-incr", 0.95), ("hands/measure-wrist-circ-incr", 0.45)],
        [("hands/l-hand-scale-decr", 0.95), ("hands/r-hand-scale-decr", 0.95), ("hands/measure-wrist-circ-decr", 0.45)],
    ),
    "fingerLength": (
        [("hands/l-hand-fingers-length-incr", 0.95), ("hands/r-hand-fingers-length-incr", 0.95)],
        [("hands/l-hand-fingers-length-decr", 0.95), ("hands/r-hand-fingers-length-decr", 0.95)],
    ),
    "thighSize": (
        [("legs/l-upperleg-scale-horiz-incr", 0.8), ("legs/r-upperleg-scale-horiz-incr", 0.8),
         ("legs/l-upperleg-scale-depth-incr", 0.8), ("legs/r-upperleg-scale-depth-incr", 0.8),
         ("legs/measure-thigh-circ-incr", 0.4)],
        [("legs/l-upperleg-scale-horiz-decr", 0.8), ("legs/r-upperleg-scale-horiz-decr", 0.8),
         ("legs/l-upperleg-scale-depth-decr", 0.8), ("legs/r-upperleg-scale-depth-decr", 0.8),
         ("legs/measure-thigh-circ-decr", 0.4)],
    ),
    "calfSize": (
        [("legs/l-lowerleg-scale-horiz-incr", 0.8), ("legs/r-lowerleg-scale-horiz-incr", 0.8),
         ("legs/l-lowerleg-scale-depth-incr", 0.8), ("legs/r-lowerleg-scale-depth-incr", 0.8),
         ("legs/measure-calf-circ-incr", 0.4)],
        [("legs/l-lowerleg-scale-horiz-decr", 0.8), ("legs/r-lowerleg-scale-horiz-decr", 0.8),
         ("legs/l-lowerleg-scale-depth-decr", 0.8), ("legs/r-lowerleg-scale-depth-decr", 0.8),
         ("legs/measure-calf-circ-decr", 0.4)],
    ),
    "footSize": (
        [("feet/l-foot-scale-incr", 0.95), ("feet/r-foot-scale-incr", 0.95), ("feet/measure-ankle-circ-incr", 0.4)],
        [("feet/l-foot-scale-decr", 0.95), ("feet/r-foot-scale-decr", 0.95), ("feet/measure-ankle-circ-decr", 0.4)],
    ),
}

FACE_MORPH_SPECS: Dict[str, Tuple[List[Tuple[str, float]], List[Tuple[str, float]]]] = {
    "faceWidth": (
        [("head/head-scale-horiz-incr", 0.8)],
        [("head/head-scale-horiz-decr", 0.8)],
    ),
    "faceLength": (
        [("head/head-scale-vert-incr", 0.8)],
        [("head/head-scale-vert-decr", 0.8)],
    ),
    "jawWidth": (
        [("chin/chin-width-incr", 0.85), ("chin/chin-bones-incr", 0.65), ("head/head-square", 0.35)],
        [("chin/chin-width-decr", 0.85), ("chin/chin-bones-decr", 0.65), ("head/head-invertedtriangular", 0.35)],
    ),
    "chin": (
        [("chin/chin-height-incr", 0.75), ("chin/chin-prominent-incr", 0.7)],
        [("chin/chin-height-decr", 0.75), ("chin/chin-prominent-decr", 0.7)],
    ),
    "cheekbones": (
        [("cheek/l-cheek-bones-incr", 0.9), ("cheek/r-cheek-bones-incr", 0.9)],
        [("cheek/l-cheek-bones-decr", 0.9), ("cheek/r-cheek-bones-decr", 0.9)],
    ),
    "noseWidth": (
        [("nose/nose-scale-horiz-incr", 0.8), ("nose/nose-nostrils-width-incr", 0.65)],
        [("nose/nose-scale-horiz-decr", 0.8), ("nose/nose-nostrils-width-decr", 0.65)],
    ),
    "noseLength": (
        [("nose/nose-scale-vert-incr", 0.8), ("nose/nose-scale-depth-incr", 0.5)],
        [("nose/nose-scale-vert-decr", 0.8), ("nose/nose-scale-depth-decr", 0.5)],
    ),
    "eyeSize": (
        [("eyes/l-eye-scale-incr", 0.9), ("eyes/r-eye-scale-incr", 0.9)],
        [("eyes/l-eye-scale-decr", 0.9), ("eyes/r-eye-scale-decr", 0.9)],
    ),
    "eyeSpacing": (
        [("eyes/l-eye-trans-out", 0.9), ("eyes/r-eye-trans-out", 0.9)],
        [("eyes/l-eye-trans-in", 0.9), ("eyes/r-eye-trans-in", 0.9)],
    ),
    "eyeAngle": (
        [("eyes/l-eye-corner2-up", 0.9), ("eyes/r-eye-corner2-up", 0.9),
         ("eyes/l-eye-corner1-down", 0.45), ("eyes/r-eye-corner1-down", 0.45)],
        [("eyes/l-eye-corner2-down", 0.9), ("eyes/r-eye-corner2-down", 0.9),
         ("eyes/l-eye-corner1-up", 0.45), ("eyes/r-eye-corner1-up", 0.45)],
    ),
    "mouthWidth": (
        [("mouth/mouth-scale-horiz-incr", 0.9)],
        [("mouth/mouth-scale-horiz-decr", 0.9)],
    ),
    "lipFullness": (
        [("mouth/mouth-upperlip-volume-incr", 0.85), ("mouth/mouth-lowerlip-volume-incr", 0.85)],
        [("mouth/mouth-upperlip-volume-decr", 0.85), ("mouth/mouth-lowerlip-volume-decr", 0.85)],
    ),
    "earSize": (
        [("ears/l-ear-scale-incr", 0.95), ("ears/r-ear-scale-incr", 0.95)],
        [("ears/l-ear-scale-decr", 0.95), ("ears/r-ear-scale-decr", 0.95)],
    ),
    # --- Paket A: Full anatomical face sculptor (+26 bipolar keys) ---
    "headDepth": (
        [("head/head-scale-depth-incr", 0.9), ("head/head-back-scale-depth-incr", 0.55)],
        [("head/head-scale-depth-decr", 0.9), ("head/head-back-scale-depth-decr", 0.55)],
    ),
    "foreheadHeight": (
        [("forehead/forehead-scale-vert-incr", 0.95)],
        [("forehead/forehead-scale-vert-decr", 0.95)],
    ),
    "foreheadSlope": (
        [("forehead/forehead-trans-forward", 0.85), ("forehead/forehead-nubian-incr", 0.45)],
        [("forehead/forehead-trans-backward", 0.85), ("forehead/forehead-nubian-decr", 0.45)],
    ),
    "browHeight": (
        [("eyebrows/eyebrows-trans-up", 0.95)],
        [("eyebrows/eyebrows-trans-down", 0.95)],
    ),
    "browAngle": (
        [("eyebrows/eyebrows-angle-up", 0.95)],
        [("eyebrows/eyebrows-angle-down", 0.95)],
    ),
    "eyeDepth": (
        [("eyes/l-eye-push1-out", 0.85), ("eyes/r-eye-push1-out", 0.85), ("eyes/l-eye-push2-out", 0.55), ("eyes/r-eye-push2-out", 0.55)],
        [("eyes/l-eye-push1-in", 0.85), ("eyes/r-eye-push1-in", 0.85), ("eyes/l-eye-push2-in", 0.55), ("eyes/r-eye-push2-in", 0.55)],
    ),
    "eyeHeight": (
        [("eyes/l-eye-trans-up", 0.9), ("eyes/r-eye-trans-up", 0.9)],
        [("eyes/l-eye-trans-down", 0.9), ("eyes/r-eye-trans-down", 0.9)],
    ),
    "upperEyelid": (
        [("eyes/l-eye-eyefold-up", 0.85), ("eyes/r-eye-eyefold-up", 0.85), ("eyes/l-eye-height2-incr", 0.55), ("eyes/r-eye-height2-incr", 0.55)],
        [("eyes/l-eye-eyefold-down", 0.85), ("eyes/r-eye-eyefold-down", 0.85), ("eyes/l-eye-height2-decr", 0.55), ("eyes/r-eye-height2-decr", 0.55)],
    ),
    "eyeShape": (
        [("eyes/l-eye-epicanthus-in", 0.75), ("eyes/r-eye-epicanthus-in", 0.75), ("eyes/l-eye-corner2-up", 0.55), ("eyes/r-eye-corner2-up", 0.55)],
        [("eyes/l-eye-epicanthus-out", 0.75), ("eyes/r-eye-epicanthus-out", 0.75), ("eyes/l-eye-height1-incr", 0.65), ("eyes/r-eye-height1-incr", 0.65)],
    ),
    "noseBridge": (
        [("nose/nose-width1-incr", 0.9), ("nose/nose-width2-incr", 0.65)],
        [("nose/nose-width1-decr", 0.9), ("nose/nose-width2-decr", 0.65)],
    ),
    "noseHump": (
        [("nose/nose-hump-incr", 0.95), ("nose/nose-curve-convex", 0.5)],
        [("nose/nose-hump-decr", 0.95), ("nose/nose-curve-concave", 0.5)],
    ),
    "noseTipAngle": (
        [("nose/nose-point-up", 0.95), ("nose/nose-septumangle-incr", 0.55)],
        [("nose/nose-point-down", 0.95), ("nose/nose-septumangle-decr", 0.55)],
    ),
    "noseTipDepth": (
        [("nose/nose-scale-depth-incr", 0.95), ("nose/nose-trans-forward", 0.45)],
        [("nose/nose-scale-depth-decr", 0.95), ("nose/nose-trans-backward", 0.45)],
    ),
    "nostrilWidth": (
        [("nose/nose-nostrils-width-incr", 0.9), ("nose/nose-flaring-incr", 0.7)],
        [("nose/nose-nostrils-width-decr", 0.9), ("nose/nose-flaring-decr", 0.7)],
    ),
    "upperLipSize": (
        [("mouth/mouth-upperlip-volume-incr", 0.95), ("mouth/mouth-upperlip-height-incr", 0.7)],
        [("mouth/mouth-upperlip-volume-decr", 0.95), ("mouth/mouth-upperlip-height-decr", 0.7)],
    ),
    "lowerLipSize": (
        [("mouth/mouth-lowerlip-volume-incr", 0.95), ("mouth/mouth-lowerlip-height-incr", 0.7)],
        [("mouth/mouth-lowerlip-volume-decr", 0.95), ("mouth/mouth-lowerlip-height-decr", 0.7)],
    ),
    "mouthHeight": (
        [("mouth/mouth-trans-up", 0.95)],
        [("mouth/mouth-trans-down", 0.95)],
    ),
    "mouthCorners": (
        [("mouth/mouth-angles-up", 0.95)],
        [("mouth/mouth-angles-down", 0.95)],
    ),
    "mouthDepth": (
        [("mouth/mouth-trans-forward", 0.9), ("mouth/mouth-scale-depth-incr", 0.55)],
        [("mouth/mouth-trans-backward", 0.9), ("mouth/mouth-scale-depth-decr", 0.55)],
    ),
    "cheekFullness": (
        [("cheek/l-cheek-volume-incr", 0.95), ("cheek/r-cheek-volume-incr", 0.95)],
        [("cheek/l-cheek-volume-decr", 0.95), ("cheek/r-cheek-volume-decr", 0.95)],
    ),
    "jawHeight": (
        [("chin/chin-jaw-drop-incr", 0.9), ("chin/chin-height-incr", 0.45)],
        [("chin/chin-jaw-drop-decr", 0.9), ("chin/chin-height-decr", 0.45)],
    ),
    "chinPrognathism": (
        [("chin/chin-prognathism-incr", 0.95), ("chin/chin-prominent-incr", 0.45)],
        [("chin/chin-prognathism-decr", 0.95), ("chin/chin-prominent-decr", 0.45)],
    ),
    "earPoint": (
        [("ears/l-ear-shape-pointed", 1.2), ("ears/r-ear-shape-pointed", 1.2), ("ears/l-ear-scale-depth-incr", 0.45), ("ears/r-ear-scale-depth-incr", 0.45)],
        [("ears/l-ear-shape-round", 1.0), ("ears/r-ear-shape-round", 1.0)],
    ),
    "earFlare": (
        [("ears/l-ear-flap-incr", 0.95), ("ears/r-ear-flap-incr", 0.95)],
        [("ears/l-ear-flap-decr", 0.95), ("ears/r-ear-flap-decr", 0.95)],
    ),
    "earHeight": (
        [("ears/l-ear-trans-up", 0.95), ("ears/r-ear-trans-up", 0.95)],
        [("ears/l-ear-trans-down", 0.95), ("ears/r-ear-trans-down", 0.95)],
    ),
    "earLobe": (
        [("ears/l-ear-lobe-incr", 0.95), ("ears/r-ear-lobe-incr", 0.95)],
        [("ears/l-ear-lobe-decr", 0.95), ("ears/r-ear-lobe-decr", 0.95)],
    ),
}

# Age (0 = ~25 adult, 1 = ~70 elder)
AGE_SPECS: List[Tuple[str, float]] = [
    ("head/head-age-incr", 1.0),
    ("cheek/l-cheek-volume-decr", 0.4),
    ("cheek/r-cheek-volume-decr", 0.4),
    ("eyes/l-eye-bag-incr", 0.65),
    ("eyes/r-eye-bag-incr", 0.65),
    ("mouth/mouth-laugh-lines-out", 0.65),
    ("neck/neck-double-incr", 0.3),
    ("stomach/stomach-tone-decr", 0.45),
]

# 6 Species shape keys on the SAME master mesh/skeleton
SPECIES_SPECS: Dict[str, List[Tuple[str, float]]] = {
    "elf": [
        ("ears/l-ear-shape-pointed", 1.0),
        ("ears/r-ear-shape-pointed", 1.0),
        ("ears/l-ear-scale-depth-incr", 0.65),
        ("ears/r-ear-scale-depth-incr", 0.65),
        ("ears/l-ear-scale-incr", 0.5),
        ("ears/r-ear-scale-incr", 0.5),
        ("ears/l-ear-rot-backward", 0.4),
        ("ears/r-ear-rot-backward", 0.4),
        ("head/head-invertedtriangular", 0.35),
        ("cheek/l-cheek-bones-incr", 0.65),
        ("cheek/r-cheek-bones-incr", 0.65),
        ("eyes/l-eye-corner2-up", 0.45),
        ("eyes/r-eye-corner2-up", 0.45),
        ("torso/torso-scale-horiz-decr", 0.25),
    ],
    "dwarf": [
        # Pivot-safe anatomical dwarf: stocky cross-section, strong muscle, isotropic +14% head.
        # Uniform stature scale (0.78x) lives on modelContainer in Three.js so bone pivots stay
        # 100% locked (ZERO arm/shoulder tearing through the ribcage!).
        ("torso/torso-scale-horiz-incr", 0.65),
        ("torso/torso-scale-depth-incr", 0.50),
        ("torso/measure-shoulder-dist-incr", 0.52),
        ("torso/measure-waist-circ-incr", 0.72),
        ("torso/measure-hips-circ-incr", 0.58),
        ("torso/torso-muscle-dorsi-incr", 0.68),
        ("torso/torso-muscle-pectoral-incr", 0.58),
        ("arms/l-upperarm-muscle-incr", 0.68),
        ("arms/r-upperarm-muscle-incr", 0.68),
        ("arms/l-lowerarm-muscle-incr", 0.58),
        ("arms/r-lowerarm-muscle-incr", 0.58),
        ("legs/l-upperleg-muscle-incr", 0.68),
        ("legs/r-upperleg-muscle-incr", 0.68),
        ("legs/l-lowerleg-muscle-incr", 0.58),
        ("legs/r-lowerleg-muscle-incr", 0.58),
        ("neck/neck-scale-horiz-incr", 0.45),
        ("head/head-scale-horiz-incr", 0.14),
        ("head/head-scale-vert-incr", 0.14),
        ("head/head-scale-depth-incr", 0.14),
        ("chin/chin-width-incr", 0.48),
        ("nose/nose-scale-horiz-incr", 0.42),
        ("nose/nose-volume-incr", 0.35),
        ("eyebrows/eyebrows-trans-down", 0.35),
    ],
    "halfling": [
        # Pivot-safe anatomical halfling: slim compact frame, friendly face, isotropic +12% head.
        # Uniform stature scale (0.68x) lives on modelContainer in Three.js so bone pivots stay
        # 100% locked (ZERO arm/chest folding!).
        ("torso/torso-scale-horiz-decr", 0.35),
        ("torso/torso-scale-depth-decr", 0.25),
        ("torso/measure-shoulder-dist-decr", 0.38),
        ("hip/hip-scale-horiz-decr", 0.25),
        ("arms/l-upperarm-scale-horiz-decr", 0.25),
        ("arms/r-upperarm-scale-horiz-decr", 0.25),
        ("legs/l-upperleg-scale-horiz-decr", 0.22),
        ("legs/r-upperleg-scale-horiz-decr", 0.22),
        ("head/head-scale-horiz-incr", 0.12),
        ("head/head-scale-vert-incr", 0.12),
        ("head/head-scale-depth-incr", 0.12),
        ("cheek/l-cheek-volume-incr", 0.24),
        ("cheek/r-cheek-volume-incr", 0.24),
        ("ears/l-ear-shape-pointed", 0.28),
        ("ears/r-ear-shape-pointed", 0.28),
        ("eyes/l-eye-scale-incr", 0.20),
        ("eyes/r-eye-scale-incr", 0.20),
    ],
    "orc": [
        # Heavy heroic orc: NO torso-vshape-incr (avoids Barbie wasp waist!).
        # Broad shoulders balanced with thick waist, strong hips & thick neck.
        ("torso/torso-scale-horiz-incr", 0.52),
        ("torso/torso-scale-depth-incr", 0.45),
        ("torso/measure-shoulder-dist-incr", 0.72),
        ("torso/measure-waist-circ-incr", 0.78),
        ("torso/measure-hips-circ-incr", 0.68),
        ("hip/hip-scale-horiz-incr", 0.52),
        ("hip/hip-scale-depth-incr", 0.35),
        ("neck/neck-scale-horiz-incr", 0.68),
        ("neck/neck-scale-depth-incr", 0.52),
        ("neck/measure-neck-circ-incr", 0.58),
        ("torso/torso-muscle-dorsi-incr", 0.85),
        ("torso/torso-muscle-pectoral-incr", 0.82),
        ("arms/l-upperarm-muscle-incr", 0.85),
        ("arms/r-upperarm-muscle-incr", 0.85),
        ("arms/l-lowerarm-muscle-incr", 0.78),
        ("arms/r-lowerarm-muscle-incr", 0.78),
        ("arms/l-upperarm-shoulder-muscle-incr", 0.82),
        ("arms/r-upperarm-shoulder-muscle-incr", 0.82),
        ("legs/l-upperleg-muscle-incr", 0.78),
        ("legs/r-upperleg-muscle-incr", 0.78),
        ("chin/chin-width-incr", 0.78),
        ("chin/chin-bones-incr", 0.72),
        ("chin/chin-prognathism-incr", 0.62),
        ("chin/chin-height-incr", 0.38),
        ("eyebrows/eyebrows-trans-down", 0.58),
        ("eyebrows/eyebrows-angle-down", 0.38),
        ("ears/l-ear-shape-pointed", 0.65),
        ("ears/r-ear-shape-pointed", 0.65),
        ("nose/nose-scale-horiz-incr", 0.52),
        ("nose/nose-nostrils-width-incr", 0.45),
    ],
    "cyborg": [
        ("head/head-square", 0.45),
        ("cheek/l-cheek-bones-incr", 0.6),
        ("cheek/r-cheek-bones-incr", 0.6),
        ("chin/chin-bones-incr", 0.55),
        ("chin/chin-prominent-incr", 0.4),
        ("torso/torso-vshape-incr", 0.4),
        ("torso/torso-muscle-pectoral-incr", 0.35),
        ("eyes/l-eye-corner2-up", 0.25),
        ("eyes/r-eye-corner2-up", 0.25),
    ],
    "alien": [
        # Sleek sculpted alien: pivot-safe (no vertical leg/neck shift), no egghead inflation.
        ("head/head-invertedtriangular", 0.26),
        ("head/head-scale-horiz-decr", 0.10),
        ("head/head-back-scale-depth-incr", 0.16),
        ("forehead/forehead-scale-vert-incr", 0.14),
        ("cheek/l-cheek-bones-incr", 0.72),
        ("cheek/r-cheek-bones-incr", 0.72),
        ("eyes/l-eye-scale-incr", 0.52),
        ("eyes/r-eye-scale-incr", 0.52),
        ("eyes/l-eye-corner2-up", 0.42),
        ("eyes/r-eye-corner2-up", 0.42),
        ("eyes/l-eye-trans-out", 0.16),
        ("eyes/r-eye-trans-out", 0.16),
        ("nose/nose-scale-horiz-decr", 0.45),
        ("nose/nose-scale-depth-decr", 0.38),
        ("nose/nose-flaring-decr", 0.35),
        ("chin/chin-width-decr", 0.28),
        ("ears/l-ear-scale-decr", 0.45),
        ("ears/r-ear-scale-decr", 0.45),
        ("neck/neck-scale-horiz-decr", 0.18),
        ("torso/torso-scale-horiz-decr", 0.25),
    ],
}

# Subtle CC-04 anatomical base calibration (vertex-order & eye-bone pivot safe!).
ANATOMICAL_CALIBRATION_BASE: List[Tuple[str, float]] = [
    ("eyes/l-eye-eyefold-concave", 0.22),
    ("eyes/r-eye-eyefold-concave", 0.22),
    ("eyes/l-eye-push1-in", 0.14),
    ("eyes/r-eye-push1-in", 0.14),
    ("nose/nose-compression-compress", 0.18),
    ("nose/nose-flaring-incr", 0.10),
    ("mouth/mouth-philtrum-volume-incr", 0.26),
    ("mouth/mouth-dimples-in", 0.16),
    ("mouth/mouth-angles-up", 0.08),
    ("ears/l-ear-wing-decr", 0.15),
    ("ears/r-ear-wing-decr", 0.15),
]

ANATOMICAL_CALIBRATION_VARIANT: Dict[str, List[Tuple[str, float]]] = {
    "masculine": [
        ("cheek/l-cheek-bones-incr", 0.28),
        ("cheek/r-cheek-bones-incr", 0.28),
        ("chin/chin-bones-incr", 0.30),
        ("chin/chin-prominent-incr", 0.14),
        ("mouth/mouth-cupidsbow-incr", 0.18),
    ],
    "feminine": [
        ("cheek/l-cheek-bones-incr", 0.24),
        ("cheek/r-cheek-bones-incr", 0.24),
        ("chin/chin-bones-incr", 0.18),
        ("chin/chin-prominent-incr", 0.08),
        ("mouth/mouth-cupidsbow-incr", 0.28),
    ],
    "neutral": [
        ("cheek/l-cheek-bones-incr", 0.26),
        ("cheek/r-cheek-bones-incr", 0.26),
        ("chin/chin-bones-incr", 0.24),
        ("chin/chin-prominent-incr", 0.11),
        ("mouth/mouth-cupidsbow-incr", 0.22),
    ],
}


def apply_anatomical_base_calibration(
    obj: bpy.types.Object,
    variant: str,
    targets_root: Path,
) -> None:
    """Apply subtle, symmetrical MPFB2 micro-target refinements directly into Basis (zero vert reorder)."""
    specs = list(ANATOMICAL_CALIBRATION_BASE) + list(ANATOMICAL_CALIBRATION_VARIANT.get(variant, []))
    deltas = accumulate_targets(targets_root, specs)
    if not deltas:
        return
    basis = obj.data.shape_keys.key_blocks["Basis"] if obj.data.shape_keys else None
    n_verts = len(obj.data.vertices)
    for vi, dvec in deltas.items():
        if 0 <= vi < n_verts:
            if basis is not None:
                basis.data[vi].co += dvec
            obj.data.vertices[vi].co += dvec
    obj.data.update()


# 8 Curated Face Presets for CC-02's 3-Face Morph Triangle (refined CC-04 balanced proportions)
FACE_PRESET_SPECS: List[Tuple[str, List[Tuple[str, float]]]] = [
    ("sd_face_preset_0", [("head/head-square", 0.45), ("chin/chin-bones-incr", 0.45), ("cheek/l-cheek-bones-incr", 0.36), ("cheek/r-cheek-bones-incr", 0.36), ("eyebrows/eyebrows-trans-down", 0.22)]),  # Heroic
    ("sd_face_preset_1", [("head/head-oval", 0.45), ("nose/nose-greek-incr", 0.38), ("cheek/l-cheek-bones-incr", 0.42), ("cheek/r-cheek-bones-incr", 0.42), ("chin/chin-height-incr", 0.18)]),  # Noble
    ("sd_face_preset_2", [("head/head-rectangular", 0.42), ("chin/chin-width-incr", 0.48), ("nose/nose-hump-incr", 0.40), ("mouth/mouth-angles-down", 0.24), ("head/head-age-incr", 0.20)]),  # Rugged
    ("sd_face_preset_3", [("head/head-invertedtriangular", 0.46), ("eyes/l-eye-corner2-up", 0.38), ("eyes/r-eye-corner2-up", 0.38), ("cheek/l-cheek-bones-incr", 0.48), ("cheek/r-cheek-bones-incr", 0.48), ("nose/nose-scale-horiz-decr", 0.30)]),  # Elven-Sharp
    ("sd_face_preset_4", [("head/head-round", 0.45), ("cheek/l-cheek-volume-incr", 0.42), ("cheek/r-cheek-volume-incr", 0.42), ("eyes/l-eye-scale-incr", 0.34), ("eyes/r-eye-scale-incr", 0.34), ("mouth/mouth-lowerlip-volume-incr", 0.32)]),  # Soft
    ("sd_face_preset_5", [("eyebrows/eyebrows-trans-down", 0.48), ("eyebrows/eyebrows-angle-down", 0.42), ("chin/chin-cleft-incr", 0.36), ("mouth/mouth-angles-down", 0.30), ("nose/nose-curve-convex", 0.28)]),  # Stern
    ("sd_face_preset_6", [("head/head-diamond", 0.45), ("eyes/l-eye-scale-incr", 0.32), ("eyes/r-eye-scale-incr", 0.32), ("nose/nose-scale-depth-decr", 0.26), ("mouth/mouth-cupidsbow-incr", 0.42), ("cheek/l-cheek-bones-incr", 0.38), ("cheek/r-cheek-bones-incr", 0.38)]),  # Mystic
    ("sd_face_preset_7", [("head/head-triangular", 0.38), ("chin/chin-prominent-incr", 0.42), ("eyes/l-eye-epicanthus-in", 0.32), ("eyes/r-eye-epicanthus-in", 0.32), ("eyes/l-eye-corner2-up", 0.28), ("eyes/r-eye-corner2-up", 0.28), ("mouth/mouth-upperlip-volume-decr", 0.24)]),  # Cyber
]


# ---------------------------------------------------------------------------
# Sculpt subtle Orc Tusks & Elf Ear Tip enhancement right in shape key!
# ---------------------------------------------------------------------------

def enhance_species_shape_key(
    obj: bpy.types.Object,
    sk_name: str,
    species: str,
) -> None:
    """Add unmistakable stylized silhouette boosts onto the baked species shape key."""
    if not obj.data.shape_keys or sk_name not in obj.data.shape_keys.key_blocks:
        return
    sk = obj.data.shape_keys.key_blocks[sk_name]
    basis = obj.data.shape_keys.key_blocks["Basis"]
    ear_idxs = get_vertex_group_indices(obj, "ears")
    lip_idxs = get_vertex_group_indices(obj, "lips")
    n_verts = len(obj.data.vertices)

    if species == "elf" and ear_idxs:
        # Extend outer/upper ear tips gracefully backwards & upwards (BG3/Overwatch elf silhouette)
        for i in ear_idxs:
            b = basis.data[i].co
            cur = sk.data[i].co
            out_amt = max(0.0, (abs(b.x) - 0.086) / 0.025)
            up_amt = max(0.0, (cur.z - 1.500) / 0.05)
            factor = min(1.0, out_amt * 1.15) * min(1.0, up_amt + 0.4)
            if factor > 0.05:
                sign_x = 1.0 if b.x >= 0 else -1.0
                sk.data[i].co = cur + Vector((sign_x * 0.028 * factor, 0.058 * factor, 0.032 * factor))
    elif species == "orc":
        # Stronger pointed orc ear flare only — uniform stature scale (1.05x) lives on modelContainer.
        if ear_idxs:
            for i in ear_idxs:
                b = basis.data[i].co
                cur = sk.data[i].co
                out_amt = max(0.0, (abs(b.x) - 0.088) / 0.025)
                if out_amt > 0.08:
                    sign_x = 1.0 if b.x >= 0 else -1.0
                    sk.data[i].co = cur + Vector((sign_x * 0.015 * out_amt, 0.024 * out_amt, 0.014 * out_amt))
    elif species in ("dwarf", "halfling", "alien"):
        # 100% pivot-safe: NO vertex scaling here! Uniform species stature scale is applied on
        # `modelContainer.scale` in Three.js so mesh, skeleton bones, and CC-03 wearables scale together.
        pass

    # Log quantitative height & head aspect ratio check (unsquashed head invariant).
    body_idxs = get_vertex_group_indices(obj, "body") or set(range(n_verts))
    b_zs = [basis.data[i].co.z for i in body_idxs]
    s_zs = [sk.data[i].co.z for i in body_idxs]
    b_h = max(b_zs) - min(b_zs)
    s_h = max(s_zs) - min(s_zs)
    b_min_z = min(b_zs)
    s_min_z = min(s_zs)
    b_head = [basis.data[i].co for i in body_idxs if basis.data[i].co.z >= b_min_z + 0.86 * b_h]
    s_head = [sk.data[i].co for i in body_idxs if basis.data[i].co.z >= b_min_z + 0.86 * b_h]
    def head_ratio(pts):
        if len(pts) < 10:
            return 1.0
        hw = max(p.x for p in pts) - min(p.x for p in pts)
        hh = max(p.z for p in pts) - min(p.z for p in pts)
        return hh / max(hw, 1e-4)
    print(f"  [species] {species}: height={s_h:.3f}m (basis={b_h:.3f}m), head_h/w={head_ratio(s_head):.3f} (basis={head_ratio(b_head):.3f})")


# ---------------------------------------------------------------------------
# Full ARKit52 Blendshapes (combining MPFB2 FACS units + clean procedural fallbacks)
# ---------------------------------------------------------------------------

MPFB_EXPR_PREFIX = "expression/units/caucasian/"

# Map ARKit52 -> list of (mpfb_unit_name, weight) or special procedural tag
ARKIT_TO_MPFB: Dict[str, List[Tuple[str, float]]] = {
    "eyeBlinkLeft": [("eye-left-closure", 1.0)],
    "eyeBlinkRight": [("eye-right-closure", 1.0)],
    "eyeSquintLeft": [("eye-left-slit", 0.9)],
    "eyeSquintRight": [("eye-right-slit", 0.9)],
    "eyeWideLeft": [("eye-left-opened-up", 1.0)],
    "eyeWideRight": [("eye-right-opened-up", 1.0)],
    "browDownLeft": [("eyebrows-left-down", 1.0)],
    "browDownRight": [("eyebrows-right-down", 1.0)],
    "browInnerUp": [("eyebrows-left-inner-up", 1.0), ("eyebrows-right-inner-up", 1.0)],
    "browOuterUpLeft": [("eyebrows-left-extern-up", 1.0)],
    "browOuterUpRight": [("eyebrows-right-extern-up", 1.0)],
    "jawOpen": [("mouth-open", 1.0)],
    "mouthClose": [("mouth-compression", 0.85)],
    "mouthFunnel": [("mouth-protusion", 0.75), ("mouth-open", 0.3)],
    "mouthPucker": [("mouth-pursing", 1.0)],
    "mouthSmileLeft": [("mouth-corner-puller", 1.0)],  # masked to left
    "mouthSmileRight": [("mouth-corner-puller", 1.0)],  # masked to right
    "mouthFrownLeft": [("mouth-depression", 1.0)],  # masked to left
    "mouthFrownRight": [("mouth-depression", 1.0)],  # masked to right
    "mouthDimpleLeft": [("mouth-retraction", 0.75)],
    "mouthDimpleRight": [("mouth-retraction", 0.75)],
    "mouthStretchLeft": [("mouth-depression-retraction", 0.85)],
    "mouthStretchRight": [("mouth-depression-retraction", 0.85)],
    "mouthRollLower": [("mouth-eversion", -0.6)],
    "mouthRollUpper": [("mouth-eversion", -0.45)],
    "mouthShrugLower": [("mouth-elevation", 0.75)],
    "mouthShrugUpper": [("mouth-elevation", 0.6)],
    "mouthPressLeft": [("mouth-compression", 0.7)],
    "mouthPressRight": [("mouth-compression", 0.7)],
    "mouthLowerDownLeft": [("mouth-part-later", 0.85)],
    "mouthLowerDownRight": [("mouth-part-later", 0.85)],
    "mouthUpperUpLeft": [("mouth-upward-retraction", 0.85)],
    "mouthUpperUpRight": [("mouth-upward-retraction", 0.85)],
    "noseSneerLeft": [("nose-left-elevation", 1.0)],
    "noseSneerRight": [("nose-right-elevation", 1.0)],
    "cheekPuff": [("nose-left-dilatation", 0.5), ("nose-right-dilatation", 0.5)],
    "cheekSquintLeft": [("nose-left-elevation", 0.45), ("eye-left-slit", 0.45)],
    "cheekSquintRight": [("nose-right-elevation", 0.45), ("eye-right-slit", 0.45)],
    "jawForward": [("mouth-protusion", 0.35)],
    "jawLeft": [("mouth-open", 0.15)],
    "jawRight": [("mouth-open", 0.15)],
    "mouthLeft": [("mouth-retraction", 0.45)],
    "mouthRight": [("mouth-retraction", 0.45)],
    "tongueOut": [("mouth-open", 0.25)],
    # eyeLook* procedural fallbacks below
    "eyeLookDownLeft": [],
    "eyeLookDownRight": [],
    "eyeLookInLeft": [],
    "eyeLookInRight": [],
    "eyeLookOutLeft": [],
    "eyeLookOutRight": [],
    "eyeLookUpLeft": [],
    "eyeLookUpRight": [],
}

ARKIT_52_NAMES: List[str] = [
    "browDownLeft", "browDownRight", "browInnerUp", "browOuterUpLeft", "browOuterUpRight",
    "cheekPuff", "cheekSquintLeft", "cheekSquintRight",
    "eyeBlinkLeft", "eyeBlinkRight", "eyeLookDownLeft", "eyeLookDownRight",
    "eyeLookInLeft", "eyeLookInRight", "eyeLookOutLeft", "eyeLookOutRight",
    "eyeLookUpLeft", "eyeLookUpRight", "eyeSquintLeft", "eyeSquintRight",
    "eyeWideLeft", "eyeWideRight",
    "jawForward", "jawLeft", "jawOpen", "jawRight",
    "mouthClose", "mouthDimpleLeft", "mouthDimpleRight", "mouthFrownLeft", "mouthFrownRight",
    "mouthFunnel", "mouthLeft", "mouthLowerDownLeft", "mouthLowerDownRight",
    "mouthPressLeft", "mouthPressRight", "mouthPucker", "mouthRight",
    "mouthRollLower", "mouthRollUpper", "mouthShrugLower", "mouthShrugUpper",
    "mouthSmileLeft", "mouthSmileRight", "mouthStretchLeft", "mouthStretchRight",
    "mouthUpperUpLeft", "mouthUpperUpRight",
    "noseSneerLeft", "noseSneerRight",
    "tongueOut",
]

SYMMETRIC_SPLIT_LEFT = {
    "mouthSmileLeft", "mouthFrownLeft", "mouthDimpleLeft", "mouthStretchLeft",
    "mouthPressLeft", "mouthLowerDownLeft", "mouthUpperUpLeft", "mouthLeft", "jawLeft",
}
SYMMETRIC_SPLIT_RIGHT = {
    "mouthSmileRight", "mouthFrownRight", "mouthDimpleRight", "mouthStretchRight",
    "mouthPressRight", "mouthLowerDownRight", "mouthUpperUpRight", "mouthRight", "jawRight",
}


def smooth_side_mask(x: float, side: str, fade: float = 0.012) -> float:
    """In Blender Z-up facing -Y, character's LEFT is +X."""
    if side == "left":
        if x >= fade:
            return 1.0
        if x <= -fade:
            return 0.0
        return (x + fade) / (2.0 * fade)
    else:
        if x <= -fade:
            return 1.0
        if x >= fade:
            return 0.0
        return (-x + fade) / (2.0 * fade)


def bake_arkit52(obj: bpy.types.Object, targets_root: Path) -> List[str]:
    verts = obj.data.vertices
    l_eye_idxs = get_vertex_group_indices(obj, "helper-l-eye")
    r_eye_idxs = get_vertex_group_indices(obj, "helper-r-eye")
    tongue_idxs = get_vertex_group_indices(obj, "helper-tongue")
    l_eye_c = vg_center(obj, "helper-l-eye") or Vector((0.032, -0.105, 1.545))
    r_eye_c = vg_center(obj, "helper-r-eye") or Vector((-0.032, -0.105, 1.545))

    created: List[str] = []
    for name in ARKIT_52_NAMES:
        specs = [(f"{MPFB_EXPR_PREFIX}{u}", w) for u, w in ARKIT_TO_MPFB.get(name, [])]
        deltas = accumulate_targets(targets_root, specs) if specs else {}

        # Side masking for symmetric unilateral mouth/jaw targets
        if name in SYMMETRIC_SPLIT_LEFT:
            deltas = {i: d * smooth_side_mask(verts[i].co.x, "left") for i, d in deltas.items()}
        elif name in SYMMETRIC_SPLIT_RIGHT:
            deltas = {i: d * smooth_side_mask(verts[i].co.x, "right") for i, d in deltas.items()}

        # Procedural enhancements for channels MPFB2 lacks directly
        if name == "cheekPuff":
            for i, v in enumerate(verts):
                if 1.47 < v.co.z < 1.54 and v.co.y < -0.075 and 0.025 < abs(v.co.x) < 0.078:
                    side = 1.0 if v.co.x >= 0 else -1.0
                    w = math.sin(max(0.0, min(1.0, (v.co.z - 1.47) / 0.07)) * math.pi)
                    w *= math.sin(max(0.0, min(1.0, (abs(v.co.x) - 0.025) / 0.053)) * math.pi)
                    d = deltas.get(i, Vector((0, 0, 0)))
                    deltas[i] = d + Vector((side * 0.008 * w, -0.009 * w, 0.0))
        elif name == "jawForward":
            for i, v in enumerate(verts):
                if 1.42 < v.co.z < 1.49 and v.co.y < -0.075:
                    w = max(0.0, 1.0 - abs(v.co.z - 1.45) / 0.04)
                    deltas[i] = deltas.get(i, Vector((0, 0, 0))) + Vector((0.0, -0.008 * w, 0.0))
        elif name in ("jawLeft", "jawRight", "mouthLeft", "mouthRight"):
            dir_x = 0.009 if "Left" in name else -0.009
            z_lo, z_hi = (1.42, 1.50) if name.startswith("jaw") else (1.465, 1.515)
            for i, v in enumerate(verts):
                if z_lo < v.co.z < z_hi and v.co.y < -0.085 and abs(v.co.x) < 0.06:
                    w = math.sin(max(0.0, min(1.0, (v.co.z - z_lo) / (z_hi - z_lo))) * math.pi)
                    deltas[i] = deltas.get(i, Vector((0, 0, 0))) + Vector((dir_x * w, 0.0, 0.0))
        elif name == "tongueOut" and tongue_idxs:
            for i in tongue_idxs:
                deltas[i] = deltas.get(i, Vector((0, 0, 0))) + Vector((0.0, -0.032, -0.006))
        elif name.startswith("eyeLook"):
            is_left = name.endswith("Left")
            eye_idxs = l_eye_idxs if is_left else r_eye_idxs
            center = l_eye_c if is_left else r_eye_c
            # Small eye rotation encoded as vertex delta (backup for expression-based lookAt)
            angle = math.radians(16.0)
            if "Up" in name:
                rot = Euler((angle, 0.0, 0.0)).to_matrix()
            elif "Down" in name:
                rot = Euler((-angle, 0.0, 0.0)).to_matrix()
            elif "In" in name:
                rot = Euler((0.0, 0.0, -angle if is_left else angle)).to_matrix()
            else:  # Out
                rot = Euler((0.0, 0.0, angle if is_left else -angle)).to_matrix()
            for i in eye_idxs:
                rel = verts[i].co - center
                deltas[i] = (rot @ rel) - rel

        ok = add_shapekey_from_deltas(obj, name, deltas, min_mag=1e-7)
        if not ok:
            # Ensure key always exists on mesh so ARKit52 inventory is 52/52 complete
            if obj.data.shape_keys and name not in obj.data.shape_keys.key_blocks:
                obj.shape_key_add(name=name, from_mix=False)
        created.append(name)
    return created


# ---------------------------------------------------------------------------
# Stylized Materials (Palworld x Overwatch 2 soft-real) & Clean Underwear Base
# ---------------------------------------------------------------------------

def make_principled_material(
    name: str,
    base_color: Tuple[float, float, float, float],
    roughness: float = 0.55,
    metallic: float = 0.0,
    subsurface: float = 0.0,
) -> bpy.types.Material:
    mat = bpy.data.materials.new(name=name)
    mat.diffuse_color = base_color
    mat.roughness = roughness
    mat.metallic = metallic
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = nt.nodes.get("Principled BSDF")
    if bsdf:
        bsdf.inputs["Base Color"].default_value = base_color
        bsdf.inputs["Roughness"].default_value = roughness
        bsdf.inputs["Metallic"].default_value = metallic
        if "Subsurface Weight" in bsdf.inputs and subsurface > 0.0:
            bsdf.inputs["Subsurface Weight"].default_value = subsurface
    return mat


def create_eye_iris_image(name: str, iris_rgb=(65, 130, 175)) -> bpy.types.Image:
    """Create a crisp 512x512 procedural soft-real eye texture (sclera + iris + pupil)."""
    size = 512
    img = bpy.data.images.new(name=name, width=size, height=size, alpha=False)
    pixels = [1.0] * (size * size * 4)
    cx = cy = size * 0.5
    for y in range(size):
        dy = (y - cy) / (size * 0.5)
        for x in range(size):
            dx = (x - cx) / (size * 0.5)
            r = math.sqrt(dx * dx + dy * dy)
            idx = (y * size + x) * 4
            if r < 0.19:
                # Pupil
                pixels[idx] = 0.03
                pixels[idx + 1] = 0.03
                pixels[idx + 2] = 0.05
            elif r < 0.44:
                # Iris with subtle radial gradient + dark limbal ring
                t = (r - 0.19) / 0.25
                ring = max(0.0, min(1.0, (t - 0.8) / 0.2))
                shade = (0.85 + 0.35 * (1.0 - t)) * (1.0 - 0.65 * ring)
                pixels[idx] = min(1.0, (iris_rgb[0] / 255.0) * shade)
                pixels[idx + 1] = min(1.0, (iris_rgb[1] / 255.0) * shade)
                pixels[idx + 2] = min(1.0, (iris_rgb[2] / 255.0) * shade)
                # Specular catchlight dot
                if (dx - 0.11) ** 2 + (dy - 0.12) ** 2 < 0.0045:
                    pixels[idx] = pixels[idx + 1] = pixels[idx + 2] = 1.0
            else:
                # Warm soft sclera with subtle outer shadow
                vignette = max(0.82, 1.0 - max(0.0, r - 0.45) * 0.28)
                pixels[idx] = 0.96 * vignette
                pixels[idx + 1] = 0.95 * vignette
                pixels[idx + 2] = 0.93 * vignette
            pixels[idx + 3] = 1.0
    img.pixels.foreach_set(pixels)
    img.pack()
    return img


def bake_smooth_underwear_rgba(
    obj: bpy.types.Object,
    variant: str,
    size: int = 2048,
) -> bpy.types.Image:
    """
    Rasterize a smooth, matte gray athletic underwear garment RGBA texture in UV space
    matching the Golden Reference sheets (human-male-style-ref.png / human-female-style-ref.png).
    Uses signed-distance smoothstep AA alpha over ±2.2 mm at 2048x2048 so alphaMode:MASK
    renders crisp, non-pixelated curved straps and hems via GPU bilinear interpolation.
    """
    img = bpy.data.images.new(name=f"SagaTree_Underwear_{variant}", width=size, height=size, alpha=True)
    pixels = [0.0] * (size * size * 4)
    uv_layer = obj.data.uv_layers.active
    body_v = get_vertex_group_indices(obj, "body")
    if not uv_layer:
        img.pack()
        return img

    basis = obj.data.shape_keys.key_blocks["Basis"] if obj.data.shape_keys else None
    def vco(vi: int) -> Vector:
        return basis.data[vi].co if basis else obj.data.vertices[vi].co

    body_zs = [vco(i).z for i in body_v]
    h = max(body_zs) - min(body_zs) if body_zs else 1.7
    z0 = min(body_zs) if body_zs else 0.0

    # Normalized body height fractions (0 = floor, 1 = crown)
    include_top = variant in ("feminine", "neutral")
    if include_top:
        shorts_lo = z0 + 0.435 * h
        shorts_hi = z0 + 0.540 * h
        shorts_base = (0.255, 0.280, 0.325)
        shorts_trim = (0.190, 0.210, 0.250)
        bra_base = (0.360, 0.390, 0.440)
        bra_trim = (0.270, 0.295, 0.340)
    else:
        shorts_lo = z0 + 0.415 * h
        shorts_hi = z0 + 0.540 * h
        shorts_base = (0.340, 0.360, 0.400)
        shorts_trim = (0.220, 0.240, 0.280)
        bra_base = shorts_base
        bra_trim = shorts_trim
    shorts_max_x = 0.22
    top_lo = z0 + 0.678 * h
    top_hi = z0 + 0.778 * h
    top_max_x = 0.152
    strap_hi = z0 + 0.848 * h
    aa_w = 0.0022

    def smooth01(t: float) -> float:
        if t <= 0.0:
            return 0.0
        if t >= 1.0:
            return 1.0
        return t * t * (3.0 - 2.0 * t)

    def sdf_to_alpha(signed_dist_inside_pos: float) -> float:
        return smooth01((signed_dist_inside_pos + aa_w) / (2.0 * aa_w))

    def garment_sample(px: float, py: float, pz: float) -> Tuple[float, float, float, float]:
        ax = abs(px)
        best_a = 0.0
        best_rgb = shorts_base

        # Shorts SDF (inside > 0)
        d_shorts = min(pz - shorts_lo, shorts_hi - pz, shorts_max_x - ax)
        a_shorts = sdf_to_alpha(d_shorts)
        if a_shorts > best_a:
            best_a = a_shorts
            best_rgb = shorts_trim if (pz >= shorts_hi - 0.020 or pz <= shorts_lo + 0.008) else shorts_base

        if include_top:
            strap_base_center = 0.072
            strap_base_half_w = 0.017
            strap_base_outer = strap_base_center + strap_base_half_w
            # Continuous top body + strap SDF (no horizontal step seam!)
            d_top = -1.0
            if pz <= top_hi:
                t_y = max(0.0, min(1.0, (pz - top_lo) / max(top_hi - top_lo, 1e-4)))
                max_ax = top_max_x + (strap_base_outer - top_max_x) * (t_y ** 1.35)
                d_body = min(pz - top_lo, max_ax - ax)
                neck_w = strap_base_center - strap_base_half_w if py < -0.01 else 0.055
                neck_d = 0.056 if py < -0.01 else 0.032
                if ax < neck_w:
                    scoop_z = top_hi - neck_d * (1.0 - (ax / neck_w) ** 2)
                    d_body = min(d_body, scoop_z - pz)
                d_top = d_body
            if pz >= top_hi - 0.010:
                t_s = max(0.0, min(1.0, (pz - top_hi) / max(strap_hi - top_hi, 1e-4)))
                center_ax = strap_base_center + 0.005 * t_s
                half_w = strap_base_half_w - 0.002 * t_s
                d_strap = min(half_w - abs(ax - center_ax), strap_hi - pz)
                d_top = max(d_top, d_strap)
            a_top = sdf_to_alpha(d_top)
            if a_top > best_a:
                best_a = a_top
                best_rgb = bra_trim if pz <= top_lo + 0.014 else bra_base

        if best_a <= 0.0:
            return (0.0, 0.0, 0.0, 0.0)
        return (best_rgb[0], best_rgb[1], best_rgb[2], best_a)

    def fill_tri_uv(uv0, uv1, uv2, c0, c1, c2):
        # Convert UV [0..1] to pixel coords
        x0, y0 = uv0[0] * (size - 1), uv0[1] * (size - 1)
        x1, y1 = uv1[0] * (size - 1), uv1[1] * (size - 1)
        x2, y2 = uv2[0] * (size - 1), uv2[1] * (size - 1)
        min_x = max(0, int(math.floor(min(x0, x1, x2))))
        max_x = min(size - 1, int(math.ceil(max(x0, x1, x2))))
        min_y = max(0, int(math.floor(min(y0, y1, y2))))
        max_y = min(size - 1, int(math.ceil(max(y0, y1, y2))))
        denom = (y1 - y2) * (x0 - x2) + (x2 - x1) * (y0 - y2)
        if abs(denom) < 1e-8:
            return
        inv = 1.0 / denom
        for py_i in range(min_y, max_y + 1):
            for px_i in range(min_x, max_x + 1):
                w0 = ((y1 - y2) * (px_i - x2) + (x2 - x1) * (py_i - y2)) * inv
                w1 = ((y2 - y0) * (px_i - x2) + (x0 - x2) * (py_i - y2)) * inv
                w2 = 1.0 - w0 - w1
                if w0 >= -0.002 and w1 >= -0.002 and w2 >= -0.002:
                    px = w0 * c0.x + w1 * c1.x + w2 * c2.x
                    py = w0 * c0.y + w1 * c1.y + w2 * c2.y
                    pz = w0 * c0.z + w1 * c1.z + w2 * c2.z
                    r, g, b, a = garment_sample(px, py, pz)
                    if a > 0.0:
                        idx = (py_i * size + px_i) * 4
                        pixels[idx] = r
                        pixels[idx + 1] = g
                        pixels[idx + 2] = b
                        pixels[idx + 3] = a

    for poly in obj.data.polygons:
        vs = list(poly.vertices)
        if not all(vi in body_v for vi in vs):
            continue
        # Quick reject polygons completely outside garment bands
        pzs = [vco(vi).z for vi in vs]
        in_shorts = max(pzs) >= shorts_lo - 0.02 and min(pzs) <= shorts_hi + 0.02
        in_top = include_top and max(pzs) >= top_lo - 0.02 and min(pzs) <= strap_hi + 0.02
        if not in_shorts and not in_top:
            continue
        lis = list(poly.loop_indices)
        uvs = [uv_layer.data[li].uv for li in lis]
        cos = [vco(vi) for vi in vs]
        for k in range(1, len(vs) - 1):
            fill_tri_uv(uvs[0], uvs[k], uvs[k + 1], cos[0], cos[k], cos[k + 1])

    # 4-pass RGB gutter bleed avoids dark/jagged bilinear fringes on curved straps & hems
    for _pass in range(4):
        updates = []
        for py_i in range(size):
            row = py_i * size
            for px_i in range(size):
                idx = (row + px_i) * 4
                if pixels[idx + 3] > 0.01 or (pixels[idx] + pixels[idx + 1] + pixels[idx + 2]) > 0.0:
                    continue
                for nx, ny in ((px_i - 1, py_i), (px_i + 1, py_i), (px_i, py_i - 1), (px_i, py_i + 1)):
                    if 0 <= nx < size and 0 <= ny < size:
                        nidx = (ny * size + nx) * 4
                        if pixels[nidx + 3] > 0.25 or (pixels[nidx] + pixels[nidx + 1] + pixels[nidx + 2]) > 0.0:
                            updates.append((idx, pixels[nidx], pixels[nidx + 1], pixels[nidx + 2]))
                            break
        if not updates:
            break
        for idx, r, g, b in updates:
            pixels[idx] = r
            pixels[idx + 1] = g
            pixels[idx + 2] = b

    img.pixels.foreach_set(pixels)
    img.pack()
    return img


def build_underwear_shell(
    rig: bpy.types.Object,
    human: bpy.types.Object,
    variant: str,
) -> Optional[bpy.types.Object]:
    """
    Create a separate razor-smooth `Underwear_Base` mesh duplicated from the torso/hip faces
    with matching body/species/age shape keys, skin weights, normal offset (0.0028m) & RGBA mask.
    Drops the 52 zero-delta ARKit expression keys to eliminate bloat and unused expression binds.
    """
    # Duplicate body mesh object (shares armature modifier + ALL 113 shape keys!)
    dup_data = human.data.copy()
    dup_data.name = "Underwear_Base"
    uw = bpy.data.objects.new("Underwear_Base", dup_data)
    bpy.context.scene.collection.objects.link(uw)
    uw.parent = rig
    uw.parent_type = "OBJECT"
    mod = uw.modifiers.new(name="Armature", type="ARMATURE")
    mod.object = rig

    # Keep ONLY polygons touching torso/hip bands (tiny mesh, ultra fast, zero extra bloat!)
    body_v = get_vertex_group_indices(uw, "body")
    basis = uw.data.shape_keys.key_blocks["Basis"] if uw.data.shape_keys else None
    body_zs = [basis.data[i].co.z for i in body_v] if basis else [v.co.z for v in uw.data.vertices]
    h = max(body_zs) - min(body_zs) if body_zs else 1.7
    z0 = min(body_zs) if body_zs else 0.0
    include_top = variant in ("feminine", "neutral")

    def keep_vert(vi: int) -> bool:
        if vi not in body_v:
            return False
        p = basis.data[vi].co if basis else uw.data.vertices[vi].co
        if z0 + 0.38 * h <= p.z <= z0 + 0.58 * h and abs(p.x) <= 0.25:
            return True
        if include_top and z0 + 0.64 * h <= p.z <= z0 + 0.87 * h and abs(p.x) <= 0.175:
            return True
        return False

    keep_indices = {i for i in range(len(uw.data.vertices)) if keep_vert(i)}

    # Bake smooth 2048px AA-SDF RGBA mask BEFORE deleting verts so UV matches 1:1
    uw_img = bake_smooth_underwear_rgba(uw, variant, size=2048)

    bpy.ops.object.mode_set(mode="OBJECT")
    bpy.ops.object.select_all(action="DESELECT")
    uw.select_set(True)
    bpy.context.view_layer.objects.active = uw
    bpy.ops.object.mode_set(mode="EDIT")
    bm = bmesh.from_edit_mesh(uw.data)
    bm.verts.ensure_lookup_table()
    to_del = [v for v in bm.verts if v.index not in keep_indices]
    bmesh.ops.delete(bm, geom=to_del, context="VERTS")
    bmesh.update_edit_mesh(uw.data)
    bpy.ops.object.mode_set(mode="OBJECT")

    # Push Basis + all shape keys slightly outward along vertex normals to eliminate Z-fighting
    uw.data.update()
    normals = [v.normal.copy() for v in uw.data.vertices]
    offset = 0.0038
    if uw.data.shape_keys:
        for kb in uw.data.shape_keys.key_blocks:
            for i, n in enumerate(normals):
                kb.data[i].co += n * offset
    else:
        for i, n in enumerate(normals):
            uw.data.vertices[i].co += n * offset

    mat_uw = bpy.data.materials.new(name="Underwear_Garment")
    mat_uw.use_nodes = True
    mat_uw.diffuse_color = (0.32, 0.35, 0.40, 1.0) if include_top else (0.34, 0.36, 0.40, 1.0)
    nt = mat_uw.node_tree
    bsdf = nt.nodes.get("Principled BSDF")
    tex = nt.nodes.new("ShaderNodeTexImage")
    tex.image = uw_img
    nt.links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])
    nt.links.new(tex.outputs["Alpha"], bsdf.inputs["Alpha"])
    bsdf.inputs["Roughness"].default_value = 0.86
    mat_uw.blend_method = "CLIP" if hasattr(mat_uw, "blend_method") else "OPAQUE"
    if hasattr(mat_uw, "alpha_threshold"):
        mat_uw.alpha_threshold = 0.5
    uw.data.materials.clear()
    uw.data.materials.append(mat_uw)
    for p in uw.data.polygons:
        p.material_index = 0
        p.use_smooth = True

    # Remove non-body ARKit/face-preset shape keys from Underwear_Base (zero-delta bloat)
    if uw.data.shape_keys:
        for kb in list(uw.data.shape_keys.key_blocks)[1:]:
            if not (kb.name.startswith("sd_body_") or kb.name.startswith("sd_species_") or kb.name == "sd_age"):
                uw.shape_key_remove(kb)

    uw["sagatree"] = {
        "contractVersion": "SagaTreeModularAvatarGlbV1",
        "role": "wearable",
        "slot": "body_base",
        "bodyFamily": "standard",
        "displayName": "Basis-Unterwäsche",
    }
    return uw


def build_orc_tusks(
    rig: bpy.types.Object,
    human: bpy.types.Object,
) -> Optional[bpy.types.Object]:
    """
    Create a compact pair of ivory lower-canine Orc tusks tucked cleanly behind the
    lower lip/teeth on Basis and pushed forward/upward on `sd_species_orc`.
    Copies all shape-key deltas and bone weights from the nearest lower-jaw anchor
    vertex on `Body_Base` so tusks track `jawOpen`, `height`, `headSize`, `jawWidth`,
    `chin`, `mouthWidth`, and every species morph without floating.
    """
    if not human.data.shape_keys or "sd_species_orc" not in human.data.shape_keys.key_blocks:
        return None
    basis = human.data.shape_keys.key_blocks["Basis"]
    orc_sk = human.data.shape_keys.key_blocks["sd_species_orc"]
    lip_idxs = get_vertex_group_indices(human, "lips")
    lower_teeth_idxs = get_vertex_group_indices(human, "helper-lower-teeth")
    # Anchor tusks to outer lower-lip vertices so they track jawWidth, chin, sd_age,
    # mouthWidth, jawOpen, and all species morphs (teeth helper ignores jaw/chin/age).
    candidates = lip_idxs if lip_idxs else lower_teeth_idxs
    if not candidates:
        return None

    # Find left (+X) and right (-X) outer lower-lip/teeth anchor vertices on Basis
    # (MPFB2 faces -Y in Blender Z-up).
    cand_list = list(candidates)
    mean_z = sum(basis.data[i].co.z for i in cand_list) / len(cand_list)
    mean_y = sum(basis.data[i].co.y for i in cand_list) / len(cand_list)

    def pick_anchor(sign_x: float) -> int:
        best_i = cand_list[0]
        best_score = -1e9
        for i in cand_list:
            p = basis.data[i].co
            if sign_x * p.x <= 0.004 or p.z > mean_z:
                continue
            # Prefer lower-lip forward (-Y), ~0.014-0.022m off midline
            dx = abs(abs(p.x) - 0.018)
            dz = abs(p.z - (mean_z - 0.002))
            score = -dx * 2.5 - dz * 1.5 - (p.y - mean_y) * 1.2
            if score > best_score:
                best_score = score
                best_i = i
        return best_i

    anchor_l = pick_anchor(1.0)
    anchor_r = pick_anchor(-1.0)

    # Compute exact lower-lip front surface on sd_species_orc so tusks cleanly clear the jaw & lips
    lip_list = list(lip_idxs) if lip_idxs else cand_list
    lip_orc_min_y = min(orc_sk.data[i].co.y for i in lip_list)
    lip_orc_mid_z = sum(orc_sk.data[i].co.z for i in lip_list) / len(lip_list)
    print(f"  [orc_tusks] lip_orc_min_y={lip_orc_min_y:.4f}, lip_orc_mid_z={lip_orc_mid_z:.4f}")

    # Build two curved tapered tusks (6 rings x 10 sides each = tiny compact mesh)
    bm = bmesh.new()
    vert_anchor: list[int] = []
    vert_orc_offset: list[Vector] = []
    rings = 6
    sides = 10
    length = 0.024
    base_radius = 0.0048

    for sign_x, anchor_i in ((1.0, anchor_l), (-1.0, anchor_r)):
        p0 = basis.data[anchor_i].co.copy()
        p0_orc = orc_sk.data[anchor_i].co.copy()
        # Tucked cleanly inside mouth behind closed lips on Basis
        tuck_base = p0 + Vector((0.0, 0.018, -0.006))
        # On sd_species_orc, root seats INSIDE the mouth seam between lower/upper lip so tusks
        # NEVER pierce the chin skin below the lower lip — curving cleanly forward & up past the upper lip.
        orc_root_x = sign_x * max(0.016, min(0.026, abs(p0_orc.x) + 0.003))
        orc_root = Vector((
            orc_root_x,
            lip_orc_min_y + 0.005,
            lip_orc_mid_z + 0.001,
        ))
        ring_verts = []
        for r in range(rings):
            t = r / (rings - 1)
            rad = max(0.0008, base_radius * (1.0 - 0.84 * (t ** 1.25)))
            orc_center = orc_root + Vector((
                sign_x * 0.003 * (t ** 1.3),
                -0.014 * (t ** 0.72),
                length * (t ** 1.15),
            ))
            basis_center = tuck_base + Vector((0.0, 0.0, 0.006 * t))
            row = []
            for s in range(sides):
                ang = (2.0 * math.pi * s) / sides
                local = Vector((math.cos(ang) * rad, math.sin(ang) * rad * 0.82, 0.0))
                basis_v_co = basis_center + local * 0.25
                v = bm.verts.new(basis_v_co)
                row.append(v)
                vert_anchor.append(anchor_i)
                # Desired final world pos when sd_species_orc=1: orc_center + local
                # Since shape-key builder adds (p0_orc - p0), subtract that anchor delta here.
                vert_orc_offset.append((orc_center + local) - (basis_v_co + (p0_orc - p0)))
            ring_verts.append(row)
        for r in range(rings - 1):
            for s in range(sides):
                sn = (s + 1) % sides
                bm.faces.new((
                    ring_verts[r][s],
                    ring_verts[r][sn],
                    ring_verts[r + 1][sn],
                    ring_verts[r + 1][s],
                ))
        # Cap tip & base
        bm.faces.new(ring_verts[-1])
        bm.faces.new(list(reversed(ring_verts[0])))

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    tusk_data = bpy.data.meshes.new("Orc_Tusks")
    bm.to_mesh(tusk_data)
    bm.free()

    tusks = bpy.data.objects.new("Orc_Tusks", tusk_data)
    bpy.context.scene.collection.objects.link(tusks)
    tusks.parent = rig
    tusks.parent_type = "OBJECT"
    mod = tusks.modifiers.new(name="Armature", type="ARMATURE")
    mod.object = rig

    # Copy exact bone weights from Body_Base anchor vertex (head/jaw tracking)
    vg_names = {vg.index: vg.name for vg in human.vertex_groups}
    for v_idx, anchor_i in enumerate(vert_anchor):
        anchor_v = human.data.vertices[anchor_i]
        for g in anchor_v.groups:
            if g.weight < 1e-4:
                continue
            gname = vg_names.get(g.group)
            if not gname:
                continue
            vg = tusks.vertex_groups.get(gname) or tusks.vertex_groups.new(name=gname)
            vg.add([v_idx], g.weight, "REPLACE")

    # Add matching shape keys so tusks follow EVERY morph + ARKit jawOpen + species shift
    tusks.shape_key_add(name="Basis", from_mix=False)
    for kb in human.data.shape_keys.key_blocks[1:]:
        new_kb = tusks.shape_key_add(name=kb.name, from_mix=False)
        for v_idx, anchor_i in enumerate(vert_anchor):
            delta = kb.data[anchor_i].co - basis.data[anchor_i].co
            if kb.name == "sd_species_orc":
                # Keep tusk displacement relative to orc anchor (orc_sk already includes stature boost)
                delta = delta + vert_orc_offset[v_idx]
            new_kb.data[v_idx].co = tusks.data.shape_keys.key_blocks["Basis"].data[v_idx].co + delta

    mat_tusks = make_principled_material("Tusks", (0.84, 0.79, 0.66, 1.0), roughness=0.38)
    tusks.data.materials.clear()
    tusks.data.materials.append(mat_tusks)
    for p in tusks.data.polygons:
        p.material_index = 0
        p.use_smooth = True

    tusks["sagatree"] = {
        "contractVersion": "SagaTreeModularAvatarGlbV1",
        "role": "species_feature",
        "slot": "face_extra",
        "bodyFamily": "standard",
        "displayName": "Ork-Hauer",
    }
    return tusks


def assign_materials_and_strip_unused_helpers(obj: bpy.types.Object) -> None:
    """
    Keep body + eyes + teeth + tongue + eyelashes.
    Remove invisible joint cubes, skirt/tights/hair/genital helper shells.
    Assign clean stylized Palworld x Overwatch soft-real materials (100% pure tintable Skin!).
    """
    keep_helper_vgs = {
        "body",
        "helper-l-eye",
        "helper-r-eye",
        "helper-upper-teeth",
        "helper-lower-teeth",
        "helper-tongue",
        "helper-l-eyelashes-1",
        "helper-l-eyelashes-2",
        "helper-r-eyelashes-1",
        "helper-r-eyelashes-2",
    }
    drop_helper_vgs = {
        "JointCubes",
        "helper-genital",
        "helper-hair",
        "helper-skirt",
        "helper-tights",
    }

    drop_verts = set()
    for vgn in drop_helper_vgs:
        drop_verts |= get_vertex_group_indices(obj, vgn)
    all_helpers = get_vertex_group_indices(obj, "HelperGeometry")
    keep_verts = set()
    for vgn in keep_helper_vgs:
        keep_verts |= get_vertex_group_indices(obj, vgn)
    drop_verts |= (all_helpers - keep_verts)

    if drop_verts:
        bpy.ops.object.mode_set(mode="OBJECT")
        bpy.ops.object.select_all(action="DESELECT")
        obj.select_set(True)
        bpy.context.view_layer.objects.active = obj
        bpy.ops.object.mode_set(mode="EDIT")
        bm = bmesh.from_edit_mesh(obj.data)
        bm.verts.ensure_lookup_table()
        to_del = [v for v in bm.verts if v.index in drop_verts]
        bmesh.ops.delete(bm, geom=to_del, context="VERTS")
        bmesh.update_edit_mesh(obj.data)
        bpy.ops.object.mode_set(mode="OBJECT")

    # Create stylized material slots (Skin is warm soft-real, lips natural skin-close matte nude)
    mat_skin = make_principled_material("Skin", (0.76, 0.54, 0.40, 1.0), roughness=0.78, subsurface=0.04)
    mat_lips = make_principled_material("Lips", (0.62, 0.39, 0.33, 1.0), roughness=0.66)
    mat_nails = make_principled_material("Nails", (0.74, 0.50, 0.40, 1.0), roughness=0.35)
    mat_eye_l = make_principled_material("Eye_Left", (1.0, 1.0, 1.0, 1.0), roughness=0.08)
    mat_eye_r = make_principled_material("Eye_Right", (1.0, 1.0, 1.0, 1.0), roughness=0.08)
    mat_teeth = make_principled_material("Teeth", (0.94, 0.92, 0.87, 1.0), roughness=0.25)
    mat_tongue = make_principled_material("Tongue", (0.70, 0.34, 0.34, 1.0), roughness=0.45)
    mat_lashes = make_principled_material("Eyelashes", (0.08, 0.06, 0.06, 1.0), roughness=0.65)

    eye_img = create_eye_iris_image("SagaTree_Eye_Default", iris_rgb=(56, 152, 178))
    for emat in (mat_eye_l, mat_eye_r):
        nt = emat.node_tree
        tex = nt.nodes.new("ShaderNodeTexImage")
        tex.image = eye_img
        bsdf = nt.nodes.get("Principled BSDF")
        nt.links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])

    obj.data.materials.clear()
    mats = [mat_skin, mat_lips, mat_nails, mat_eye_l, mat_eye_r, mat_teeth, mat_tongue, mat_lashes]
    for m in mats:
        obj.data.materials.append(m)

    lips_v = get_vertex_group_indices(obj, "lips")
    nail_v = get_vertex_group_indices(obj, "fingernails") | get_vertex_group_indices(obj, "toenails")
    le_v = get_vertex_group_indices(obj, "helper-l-eye")
    re_v = get_vertex_group_indices(obj, "helper-r-eye")
    teeth_v = get_vertex_group_indices(obj, "helper-upper-teeth") | get_vertex_group_indices(obj, "helper-lower-teeth")
    tongue_v = get_vertex_group_indices(obj, "helper-tongue")
    lash_v = (
        get_vertex_group_indices(obj, "helper-l-eyelashes-1")
        | get_vertex_group_indices(obj, "helper-l-eyelashes-2")
        | get_vertex_group_indices(obj, "helper-r-eyelashes-1")
        | get_vertex_group_indices(obj, "helper-r-eyelashes-2")
    )

    uv_layer = obj.data.uv_layers.active
    if uv_layer:
        for eye_set in (le_v, re_v):
            if not eye_set:
                continue
            pts = [obj.data.vertices[i].co for i in eye_set]
            cx = sum(p.x for p in pts) / len(pts)
            cz = sum(p.z for p in pts) / len(pts)
            rx = max(0.012, max(abs(p.x - cx) for p in pts))
            rz = max(0.012, max(abs(p.z - cz) for p in pts))
            radius = max(rx, rz) * 1.15
            for poly in obj.data.polygons:
                if all(vi in eye_set for vi in poly.vertices):
                    for li in poly.loop_indices:
                        v = obj.data.vertices[obj.data.loops[li].vertex_index].co
                        u = 0.5 + (v.x - cx) / (2.0 * radius)
                        vv = 0.5 + (v.z - cz) / (2.0 * radius)
                        uv_layer.data[li].uv = (u, vv)

    lash_lower_v = get_vertex_group_indices(obj, "helper-l-eyelashes-1") | get_vertex_group_indices(obj, "helper-r-eyelashes-1")
    lash_upper_v = get_vertex_group_indices(obj, "helper-l-eyelashes-2") | get_vertex_group_indices(obj, "helper-r-eyelashes-2")
    if uv_layer:
        # Remap upper/lower eyelash strips cleanly so alpha-strand eyelash texture tapers naturally:
        # upper lashes (helper-*-eyelashes-2) -> v in [0.52..0.98], root at 0.52
        # lower lashes (helper-*-eyelashes-1) -> v in [0.02..0.46], root at 0.46
        for vg_name, is_upper in (
            ("helper-l-eyelashes-2", True),
            ("helper-r-eyelashes-2", True),
            ("helper-l-eyelashes-1", False),
            ("helper-r-eyelashes-1", False),
        ):
            vset = get_vertex_group_indices(obj, vg_name)
            if not vset:
                continue
            pts = [obj.data.vertices[i].co for i in vset]
            ax_vals = [abs(p.x) for p in pts]
            y_vals = [p.y for p in pts]
            min_ax, max_ax = min(ax_vals), max(ax_vals)
            span_ax = max(1e-5, max_ax - min_ax)
            # Eyelash roots attach closer to head (larger y in Blender -Y forward); tips project toward smaller y.
            min_y, max_y = min(y_vals), max(y_vals)
            span_y = max(1e-5, max_y - min_y)
            for poly in obj.data.polygons:
                if all(vi in vset for vi in poly.vertices):
                    for li in poly.loop_indices:
                        co = obj.data.vertices[obj.data.loops[li].vertex_index].co
                        t_u = (abs(co.x) - min_ax) / span_ax
                        t_tip = max(0.0, min(1.0, (max_y - co.y) / span_y))
                        u = 0.03 + 0.94 * t_u
                        vv = (0.52 + 0.46 * t_tip) if is_upper else (0.46 - 0.44 * t_tip)
                        uv_layer.data[li].uv = (u, vv)

    for poly in obj.data.polygons:
        vs = poly.vertices
        if all(vi in le_v for vi in vs):
            poly.material_index = 3
        elif all(vi in re_v for vi in vs):
            poly.material_index = 4
        elif all(vi in teeth_v for vi in vs):
            poly.material_index = 5
        elif all(vi in tongue_v for vi in vs):
            poly.material_index = 6
        elif all(vi in lash_v for vi in vs) or all(vi in lash_lower_v for vi in vs) or all(vi in lash_upper_v for vi in vs):
            poly.material_index = 7
        elif sum(1 for vi in vs if vi in lips_v) >= 2:
            poly.material_index = 1
        elif all(vi in nail_v for vi in vs):
            poly.material_index = 2
        else:
            poly.material_index = 0  # Pure tintable skin!


def rasterize_skin_zone_mask(obj: bpy.types.Object, out_png: Path, size: int = 1024) -> None:
    """Rasterize face/body roughness (R) & pore-weight (G) zone mask onto Body_Base UVs."""
    uv_layer = obj.data.uv_layers.active
    if not uv_layer:
        return
    arr = np.zeros((size, size, 4), dtype=np.float32)
    arr[:, :, 0] = 0.64  # body/neck matte baseline
    arr[:, :, 1] = 0.28  # gentle body pore weight
    arr[:, :, 3] = 1.0

    head_vg = get_vertex_group_indices(obj, "head")
    lips_vg = get_vertex_group_indices(obj, "lips")
    le_vg = get_vertex_group_indices(obj, "helper-l-eye")
    re_vg = get_vertex_group_indices(obj, "helper-r-eye")
    eye_pts = [obj.data.vertices[i].co for i in (le_vg | re_vg)]
    if eye_pts:
        eye_z = sum(p.z for p in eye_pts) / len(eye_pts)
        eye_y = min(p.y for p in eye_pts)
    else:
        eye_z, eye_y = 1.54, -0.11

    skin_polys = [p for p in obj.data.polygons if p.material_index in (0, 1)]
    for poly in skin_polys:
        pts_uv = [uv_layer.data[li].uv for li in poly.loop_indices]
        pts_co = [obj.data.vertices[obj.data.loops[li].vertex_index].co for li in poly.loop_indices]
        cx = sum(c.x for c in pts_co) / len(pts_co)
        cy = sum(c.y for c in pts_co) / len(pts_co)
        cz = sum(c.z for c in pts_co) / len(pts_co)
        is_lip = poly.material_index == 1 or sum(1 for vi in poly.vertices if vi in lips_vg) >= 2
        is_head = any(vi in head_vg for vi in poly.vertices) or cz > eye_z - 0.10

        rough = 0.64
        pore_w = 0.28
        if is_lip:
            rough = 0.42
            pore_w = 0.35
        elif is_head and cy < eye_y + 0.08:
            # Front face zones (eyelids checked BEFORE T-zone so moisture mask is reachable!)
            abs_x = abs(cx)
            if 0.015 <= abs_x <= 0.052 and abs(cz - eye_z) < 0.022:
                # Eyelids / tear duct slight moisture
                rough = 0.34
                pore_w = 0.40
            elif abs_x < 0.055 and eye_z - 0.065 <= cz <= eye_z + 0.095:
                # Forehead / nose T-zone
                rough = 0.43
                pore_w = 1.0
            elif abs_x <= 0.075 and eye_z - 0.08 <= cz <= eye_z + 0.025:
                # Cheeks / jaw
                rough = 0.60
                pore_w = 0.85
            else:
                rough = 0.62
                pore_w = 0.55

        # Exact polygon-fan triangle rasterization (avoids bbox bleed into UV gutters).
        xs = np.array([max(0.0, min(1.0, uv.x)) * (size - 1) for uv in pts_uv], dtype=np.float32)
        ys = np.array([max(0.0, min(1.0, uv.y)) * (size - 1) for uv in pts_uv], dtype=np.float32)
        for ti in range(1, len(xs) - 1):
            ax, ay = float(xs[0]), float(ys[0])
            bx, by = float(xs[ti]), float(ys[ti])
            cx_u, cy_u = float(xs[ti + 1]), float(ys[ti + 1])
            min_x = max(0, int(math.floor(min(ax, bx, cx_u))))
            max_x = min(size - 1, int(math.ceil(max(ax, bx, cx_u))))
            min_y = max(0, int(math.floor(min(ay, by, cy_u))))
            max_y = min(size - 1, int(math.ceil(max(ay, by, cy_u))))
            denom = (by - cy_u) * (ax - cx_u) + (cx_u - bx) * (ay - cy_u)
            if abs(denom) < 1e-6 or max_x < min_x or max_y < min_y:
                continue
            gx, gy = np.meshgrid(
                np.arange(min_x, max_x + 1, dtype=np.float32),
                np.arange(min_y, max_y + 1, dtype=np.float32),
            )
            w1 = ((by - cy_u) * (gx - cx_u) + (cx_u - bx) * (gy - cy_u)) / denom
            w2 = ((cy_u - ay) * (gx - cx_u) + (ax - cx_u) * (gy - cy_u)) / denom
            w3 = 1.0 - w1 - w2
            mask = (w1 >= -0.02) & (w2 >= -0.02) & (w3 >= -0.02)
            sub = arr[min_y : max_y + 1, min_x : max_x + 1]
            sub[mask, 0] = rough
            sub[mask, 1] = pore_w

    img = bpy.data.images.new(name="TempZoneMask", width=size, height=size, alpha=False)
    img.pixels.foreach_set(arr.ravel())
    img.filepath_raw = str(out_png)
    img.file_format = "PNG"
    img.save()
    bpy.data.images.remove(img)


def get_or_create_gltf_output_group() -> bpy.types.NodeTree:
    ng = bpy.data.node_groups.get("glTF Material Output")
    if ng is None:
        ng = bpy.data.node_groups.new("glTF Material Output", "ShaderNodeTree")
        ng.interface.new_socket(name="Occlusion", in_out="INPUT", socket_type="NodeSocketFloat")
    return ng


def bake_and_attach_master_2k_pbr_maps(
    human: bpy.types.Object,
    underwear: Optional[bpy.types.Object],
    tusks: Optional[bpy.types.Object],
    variant: str,
    work_dir: Path,
) -> None:
    """
    Bake true geometric 2K Cycles AO on Body_Base UV, invoke host-Python prepare-master-textures.py
    for 2K ORM + macro/micro-pore tangent normal + alpha-strand eyelashes, and wire glTF 2.0 PBR nodes.
    """
    tex_dir = work_dir / "master-tex"
    tex_dir.mkdir(parents=True, exist_ok=True)
    ao_png = tex_dir / f"baked-ao-{variant}.png"
    zone_png = tex_dir / f"zone-mask-{variant}.png"

    rasterize_skin_zone_mask(human, zone_png, size=1024)

    # Bake 2K Cycles AO on Body_Base Skin (hide Underwear_Base & Orc_Tusks from bake rays)
    prev_underwear_hide = underwear.hide_render if underwear else None
    prev_tusks_hide = tusks.hide_render if tusks else None
    if underwear:
        underwear.hide_render = True
    if tusks:
        tusks.hide_render = True

    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.samples = 20
    scene.cycles.use_denoising = False
    scene.cycles.bake_type = "AO"
    scene.render.bake.margin = 8
    scene.render.bake.use_clear = True

    ao_img = bpy.data.images.new(name=f"TempBakeAO_{variant}", width=2048, height=2048, alpha=False)
    ao_img.colorspace_settings.name = "Non-Color"
    temp_nodes = []
    mat_skin = bpy.data.materials.get("Skin")
    target_mats = [m for m in (mat_skin, bpy.data.materials.get("Lips"), bpy.data.materials.get("Nails")) if m]
    for m in target_mats:
        nt = m.node_tree
        tn = nt.nodes.new("ShaderNodeTexImage")
        tn.image = ao_img
        for n in nt.nodes:
            n.select = False
        tn.select = True
        nt.nodes.active = tn
        temp_nodes.append((nt, tn))

    bpy.ops.object.mode_set(mode="OBJECT")
    bpy.ops.object.select_all(action="DESELECT")
    human.select_set(True)
    bpy.context.view_layer.objects.active = human
    bpy.ops.object.bake(type="AO", margin=8, use_clear=True)

    ao_img.filepath_raw = str(ao_png)
    ao_img.file_format = "PNG"
    ao_img.save()

    for nt, tn in temp_nodes:
        nt.nodes.remove(tn)
    bpy.data.images.remove(ao_img)
    if underwear and prev_underwear_hide is not None:
        underwear.hide_render = prev_underwear_hide
    if tusks and prev_tusks_hide is not None:
        tusks.hide_render = prev_tusks_hide

    # Build final 2K ORM + 2K Normal + 512x256 Alpha Eyelashes via host Python 3 + Pillow
    prep_script = Path(__file__).resolve().parent / "prepare-master-textures.py"
    subprocess.run(
        [
            "python3",
            str(prep_script),
            "--variant", variant,
            "--ao-png", str(ao_png),
            "--zone-png", str(zone_png),
            "--out-dir", str(tex_dir),
        ],
        check=True,
    )

    orm_jpg = tex_dir / f"sagatree-master-{variant}-orm-2k.jpg"
    norm_jpg = tex_dir / f"sagatree-master-{variant}-normal-2k.jpg"
    lash_png = tex_dir / "sagatree-master-eyelashes.png"

    # Wire Skin PBR nodes (SeparateColor + glTF Material Output Occlusion + NormalMap)
    if mat_skin and orm_jpg.exists() and norm_jpg.exists():
        nt = mat_skin.node_tree
        bsdf = nt.nodes.get("Principled BSDF")
        if bsdf:
            orm_img = bpy.data.images.load(str(orm_jpg), check_existing=False)
            orm_img.colorspace_settings.name = "Non-Color"
            orm_img.pack()
            orm_node = nt.nodes.new("ShaderNodeTexImage")
            orm_node.image = orm_img
            sep = nt.nodes.new("ShaderNodeSeparateColor")
            nt.links.new(orm_node.outputs["Color"], sep.inputs["Color"])
            nt.links.new(sep.outputs["Green"], bsdf.inputs["Roughness"])
            nt.links.new(sep.outputs["Blue"], bsdf.inputs["Metallic"])

            gltf_out = nt.nodes.new("ShaderNodeGroup")
            gltf_out.node_tree = get_or_create_gltf_output_group()
            nt.links.new(sep.outputs["Red"], gltf_out.inputs["Occlusion"])

            n_img = bpy.data.images.load(str(norm_jpg), check_existing=False)
            n_img.colorspace_settings.name = "Non-Color"
            n_img.pack()
            n_node = nt.nodes.new("ShaderNodeTexImage")
            n_node.image = n_img
            nmap = nt.nodes.new("ShaderNodeNormalMap")
            nmap.inputs["Strength"].default_value = 0.55
            nt.links.new(n_node.outputs["Color"], nmap.inputs["Color"])
            nt.links.new(nmap.outputs["Normal"], bsdf.inputs["Normal"])

    # Wire Alpha-Strand Eyelashes texture
    mat_lashes = bpy.data.materials.get("Eyelashes")
    if mat_lashes and lash_png.exists():
        nt = mat_lashes.node_tree
        bsdf = nt.nodes.get("Principled BSDF")
        if bsdf:
            l_img = bpy.data.images.load(str(lash_png), check_existing=False)
            l_img.colorspace_settings.name = "sRGB"
            l_img.pack()
            l_node = nt.nodes.new("ShaderNodeTexImage")
            l_node.image = l_img
            bsdf.inputs["Base Color"].default_value = (1.0, 1.0, 1.0, 1.0)
            nt.links.new(l_node.outputs["Color"], bsdf.inputs["Base Color"])
            nt.links.new(l_node.outputs["Alpha"], bsdf.inputs["Alpha"])
            mat_lashes.use_backface_culling = False


# ---------------------------------------------------------------------------
# Build One Master Variant (masculine / feminine / neutral)
# ---------------------------------------------------------------------------

VARIANT_MACRO_MAP: Dict[str, dict] = {
    "masculine": {"gender": 1.0, "age": 0.48, "muscle": 0.60, "weight": 0.48, "proportions": 0.55, "height": 0.56, "cupsize": 0.0, "firmness": 0.6},
    "feminine":  {"gender": 0.0, "age": 0.46, "muscle": 0.42, "weight": 0.44, "proportions": 0.62, "height": 0.48, "cupsize": 0.45, "firmness": 0.65},
    "neutral":   {"gender": 0.5, "age": 0.47, "muscle": 0.50, "weight": 0.46, "proportions": 0.58, "height": 0.52, "cupsize": 0.12, "firmness": 0.6},
}


def bake_master_shape_keys_before_strip(obj: bpy.types.Object, targets_root: Path, variant: str = "masculine") -> dict:
    """Bake ALL morph targets on the raw 19,158-vert MPFB2 mesh before deleting helper verts."""
    # Ensure existing macro shape keys are applied into Basis first
    bpy.ops.object.mode_set(mode="OBJECT")
    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj

    if obj.data.shape_keys:
        # Bake current mix into a clean single Basis
        bpy.ops.object.shape_key_add(from_mix=True)
        mix_key = obj.data.shape_keys.key_blocks[-1]
        basis = obj.data.shape_keys.key_blocks["Basis"]
        for i in range(len(obj.data.vertices)):
            basis.data[i].co = mix_key.data[i].co
        # Remove all old macro keys
        while len(obj.data.shape_keys.key_blocks) > 1:
            kb = obj.data.shape_keys.key_blocks[-1]
            obj.shape_key_remove(kb)
    else:
        obj.shape_key_add(name="Basis", from_mix=False)

    # Re-ground feet to Z=0 on Basis + raw mesh vertices consistently
    basis = obj.data.shape_keys.key_blocks["Basis"]
    body_idxs = get_vertex_group_indices(obj, "body")
    min_z = min((basis.data[i].co.z for i in body_idxs), default=0.0)
    if abs(min_z) > 1e-5:
        n_verts = len(obj.data.vertices)
        buf = [0.0] * (n_verts * 3)
        basis.data.foreach_get("co", buf)
        for i in range(n_verts):
            buf[i * 3 + 2] -= min_z
        basis.data.foreach_set("co", buf)
        obj.data.vertices.foreach_set("co", buf)
        obj.data.update()

    # Apply subtle CC-04 anatomical base calibration into Basis (vertex-order & eye-bone safe!)
    apply_anatomical_base_calibration(obj, variant, targets_root)

    created_body = []
    for key, (pos_specs, neg_specs) in BODY_MORPH_SPECS.items():
        pos_name = f"sd_body_{key}"
        neg_name = f"sd_body_{key}_neg"
        add_shapekey_from_deltas(obj, pos_name, accumulate_targets(targets_root, pos_specs, strict=True))
        add_shapekey_from_deltas(obj, neg_name, accumulate_targets(targets_root, neg_specs, strict=True))
        created_body.append(pos_name)

    created_face = []
    for key, (pos_specs, neg_specs) in FACE_MORPH_SPECS.items():
        pos_name = f"sd_face_{key}"
        neg_name = f"sd_face_{key}_neg"
        add_shapekey_from_deltas(obj, pos_name, accumulate_targets(targets_root, pos_specs, strict=True))
        add_shapekey_from_deltas(obj, neg_name, accumulate_targets(targets_root, neg_specs, strict=True))
        created_face.append(pos_name)

    add_shapekey_from_deltas(obj, "sd_age", accumulate_targets(targets_root, AGE_SPECS))

    created_species = []
    for species, specs in SPECIES_SPECS.items():
        sk_name = f"sd_species_{species}"
        add_shapekey_from_deltas(obj, sk_name, accumulate_targets(targets_root, specs))
        enhance_species_shape_key(obj, sk_name, species)
        created_species.append(sk_name)

    created_presets = []
    for preset_name, specs in FACE_PRESET_SPECS:
        add_shapekey_from_deltas(obj, preset_name, accumulate_targets(targets_root, specs))
        created_presets.append(preset_name)

    created_arkit = bake_arkit52(obj, targets_root)

    return {
        "body": created_body,
        "face": created_face,
        "age": "sd_age",
        "species": created_species,
        "presets": created_presets,
        "arkit": created_arkit,
    }


def render_preview_png(
    out_png: Path,
    rig: bpy.types.Object,
    mesh: bpy.types.Object,
    underwear: Optional[bpy.types.Object] = None,
    species_sk: Optional[str] = None,
    tusks: Optional[bpy.types.Object] = None,
    face_closeup: bool = False,
) -> None:
    """Quick EEVEE studio render to visually inspect silhouettes, materials, eyes & underwear."""
    scene = bpy.context.scene
    scene.render.engine = "BLENDER_EEVEE"
    scene.render.resolution_x = 512
    scene.render.resolution_y = 640
    scene.render.image_settings.file_format = "PNG"
    scene.render.filepath = str(out_png)
    if scene.world is None:
        scene.world = bpy.data.worlds.new("PreviewWorld")
    scene.world.use_nodes = True
    bg = scene.world.node_tree.nodes.get("Background")
    if bg:
        bg.inputs["Color"].default_value = (0.04, 0.06, 0.10, 1.0)
        bg.inputs["Strength"].default_value = 0.6

    # Ensure 3-point preview lighting (Key + Fill + Cyan Rim)
    if not bpy.data.objects.get("PreviewKey"):
        for lname, loc, rot, energy, color in (
            ("PreviewKey", (1.6, -2.6, 2.2), (62, 0, 28), 180.0, (1.0, 0.96, 0.90)),
            ("PreviewFill", (-2.0, -2.0, 1.5), (72, 0, -45), 90.0, (0.78, 0.88, 1.0)),
            ("PreviewRim", (0.2, 2.4, 2.0), (115, 0, 175), 140.0, (0.25, 0.85, 1.0)),
        ):
            ld = bpy.data.lights.new(lname, type="AREA")
            ld.energy = energy
            ld.color = color
            ld.size = 1.6
            lo = bpy.data.objects.new(lname, ld)
            lo.location = Vector(loc)
            lo.rotation_euler = Euler(tuple(math.radians(a) for a in rot), "XYZ")
            scene.collection.objects.link(lo)

    for target in (mesh, underwear, tusks):
        if target and target.data.shape_keys:
            for kb in target.data.shape_keys.key_blocks:
                if kb.name.startswith("sd_species_"):
                    kb.value = 1.0 if kb.name == species_sk else 0.0

    cam = bpy.data.objects.get("PreviewCam")
    if cam is None:
        cam_data = bpy.data.cameras.new("PreviewCam")
        cam_data.lens = 45
        cam = bpy.data.objects.new("PreviewCam", cam_data)
        scene.collection.objects.link(cam)
    if face_closeup:
        cam.data.lens = 70
        head_z = 1.72 if species_sk == "sd_species_orc" else 1.56
        cam.location = Vector((0.22, -0.82, head_z))
        cam.rotation_euler = Euler((math.radians(90.0), 0.0, math.radians(15.0)), "XYZ")
    else:
        cam.data.lens = 45
        cam.location = Vector((0.0, -3.15, 0.95))
        cam.rotation_euler = Euler((math.radians(88.0), 0.0, 0.0), "XYZ")
    scene.camera = cam

    bpy.ops.render.render(write_still=True)

    for target in (mesh, underwear, tusks):
        if target and target.data.shape_keys:
            for kb in target.data.shape_keys.key_blocks:
                if kb.name.startswith("sd_species_"):
                    kb.value = 0.0


def build_variant(variant: str, hs, ts, targets_root: Path, work_dir: Path, render_previews: bool) -> dict:
    print(f"\n=== Building SagaTree master variant: {variant} ===")
    bpy.ops.wm.read_factory_settings(use_empty=True)

    macro = ts.get_default_macro_info_dict()
    overrides = VARIANT_MACRO_MAP[variant]
    for k, v in overrides.items():
        macro[k] = v
    # Balanced neutral ancestry mix
    macro["race"] = {"asian": 0.25, "caucasian": 0.50, "african": 0.25}

    human = hs.create_human(
        mask_helpers=False,
        detailed_helpers=True,
        extra_vertex_groups=True,
        feet_on_ground=True,
        scale=0.1,
        macro_detail_dict=macro,
    )
    human.name = "Body_Base"
    human.data.name = "Body_Base"

    # Bake ALL morph targets BEFORE deleting helper geometry (preserves exact 1:1 MPFB2 vertex indices)
    inventory = bake_master_shape_keys_before_strip(human, targets_root, variant)

    # Attach canonical MPFB2 game_engine rig (with full finger bones & imported weights)
    rig = hs.add_builtin_rig(human, "game_engine", import_weights=True)
    rig.name = "SagaTree_Master_Rig"

    # Rename bones to VRM 1.0 canonical names & add leftEye/rightEye
    rename_rig_to_vrm_and_add_eyes(rig, human)

    # Clean unused helper shells & assign soft-real materials + eye & eyelash UVs
    assign_materials_and_strip_unused_helpers(human)

    # Build razor-smooth separate athletic Underwear_Base shell sharing body/species/age shape keys & weights
    underwear = build_underwear_shell(rig, human, variant)

    # Build subtle lower-canine Orc_Tusks hidden inside mouth on Basis & protruding on sd_species_orc
    tusks = build_orc_tusks(rig, human)

    # Bake 2K Cycles AO + generate 2K ORM/Normal + 512x256 alpha eyelashes (requires helper vgs before clear!)
    bake_and_attach_master_2k_pbr_maps(human, underwear, tusks, variant, work_dir)

    # Clear helper vertex groups so glTF export stays super tidy
    keep_vgs = set(GAME_ENGINE_TO_VRM_BONE.values()) | {"leftEye", "rightEye"}
    for mesh_obj in (human, underwear, tusks):
        if not mesh_obj:
            continue
        for vg in list(mesh_obj.vertex_groups):
            if vg.name not in keep_vgs:
                mesh_obj.vertex_groups.remove(vg)

    # Smooth shade polygons for clean soft-real look
    bpy.ops.object.mode_set(mode="OBJECT")
    for p in human.data.polygons:
        p.use_smooth = True

    # Attach SagaTreeModularAvatarGlbV1 metadata via custom property (exported as extras)
    human["sagatree"] = {
        "contractVersion": "SagaTreeModularAvatarGlbV1",
        "role": "body",
        "slot": "body_base",
        "bodyFamily": "standard",
        "displayName": f"SagaTree Master {variant.capitalize()}",
    }

    work_dir.mkdir(parents=True, exist_ok=True)
    blend_path = work_dir / f"sagatree-master-{variant}-v1.blend"
    bpy.ops.wm.save_as_mainfile(filepath=str(blend_path))

    if render_previews:
        prev_dir = work_dir / "previews"
        prev_dir.mkdir(parents=True, exist_ok=True)
        render_preview_png(prev_dir / f"{variant}-human.png", rig, human, underwear, None, tusks)
        if variant == "masculine":
            render_preview_png(prev_dir / f"{variant}-human-face.png", rig, human, underwear, None, tusks, True)
            for sp in ("elf", "dwarf", "halfling", "orc", "cyborg", "alien"):
                render_preview_png(prev_dir / f"{variant}-{sp}.png", rig, human, underwear, f"sd_species_{sp}", tusks)
            render_preview_png(prev_dir / f"{variant}-orc-face.png", rig, human, underwear, "sd_species_orc", tusks, True)

    glb_path = work_dir / f"sagatree-master-{variant}-v1.raw.glb"
    bpy.ops.object.select_all(action="DESELECT")
    rig.select_set(True)
    human.select_set(True)
    if underwear:
        underwear.select_set(True)
    if tusks:
        tusks.select_set(True)
    bpy.context.view_layer.objects.active = rig
    bpy.ops.export_scene.gltf(
        filepath=str(glb_path),
        export_format="GLB",
        use_selection=True,
        export_yup=True,
        export_apply=False,
        export_texcoords=True,
        export_normals=True,
        export_materials="EXPORT",
        export_skins=True,
        export_all_influences=False,
        export_def_bones=False,
        export_morph=True,
        export_morph_normal=False,
        export_morph_tangent=False,
        export_extras=True,
    )

    total_sk = len(human.data.shape_keys.key_blocks) - 1 if human.data.shape_keys else 0
    info = {
        "variant": variant,
        "verts": len(human.data.vertices),
        "faces": len(human.data.polygons),
        "bones": len(rig.data.bones),
        "shapeKeys": total_sk,
        "glbBytes": glb_path.stat().st_size,
        "glbPath": str(glb_path),
        "blendPath": str(blend_path),
        "inventory": inventory,
    }
    print(json.dumps({k: v for k, v in info.items() if k != "inventory"}, indent=2))
    return info


def main():
    args = parse_args()
    hs, ts, targets_root = load_mpfb()
    results = []
    for variant in args["variants"]:
        if variant not in VARIANT_MACRO_MAP:
            raise SystemExit(f"Unknown variant: {variant}")
        results.append(build_variant(variant, hs, ts, targets_root, args["work_dir"], args["render_previews"]))

    summary_path = args["work_dir"] / "master-build-summary.json"
    summary_path.write_text(json.dumps(results, indent=2) + "\n", encoding="utf-8")
    print(f"\nMaster build complete -> {summary_path}")


if __name__ == "__main__":
    main()
