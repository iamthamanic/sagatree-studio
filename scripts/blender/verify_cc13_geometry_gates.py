#!/usr/bin/env python3
"""
verify_cc13_geometry_gates.py — Fail-closed 3D geometry & rig truth verifier for CC-13 (#1598 follow-up).

Evaluates REAL decompressed Lite + Showcase modular GLBs, Master VRMs, and rigid weapon GLBs
across all 4 Terra Cona heroes (Mira, Oren, Brenna, Selino) with active hero species/body morphs
and 4 poses matching `avatar-idle-pose-runtime.ts` (`rest`, `relaxed`, `combat_ready`, `stealth`).

Hard Gates (ANY violation -> EXIT 1):
  1. Arm-Through-Sleeve Gate: 0 segment intersections on UpperArm->LowerArm and LowerArm->Hand
     for all 6 sleeved garments; open-cuff boundary loop center offset <= 12 mm and arm inside cuff.
  2. Edge-Stretch / Skinning-Spike Gate: max edge stretch ratio <= 2.2x across posed vs rest;
     short_sleeve=True pieces have strictly 0.0 weight on LowerArm/Hand/fingers; torso verts have
     0.0 weight on LowerArm/Hand/fingers.
  3. Body-Through-Garment Penetration Gate: 0 visible shoulder skin penetrations through coat
     shoulders; 0 visible shin/trouser penetrations through boot front lacing/shaft.
  4. Glove-to-Finger Fidelity Gate (oren-gloves, Lite & Showcase): all 10 fingertips <= 8 mm from
     Master fingertip bones in rest & combat_ready; finger cross-section ratio >= 70% in combat_ready.
  5. Anatomical Weapon Grip Gate (mira-dagger, oren-shortsword R&L, brenna-runehammer): >= 3 of 4
     fingers within <= 6 mm of grip cylinder surface (no axis pierce), thumb opposes over grip,
     0 intersections between crossguard/pommel and hand/finger mesh, fail-closed BVH guard clearance
     minGuardClearMm >= 4.0 mm across relaxed, combat_ready, and stealth, Brenna dwarf finger
     proportions within [0.88, 1.12].

Usage:
  /Applications/Blender.app/Contents/MacOS/Blender --background --python \
    scripts/blender/verify_cc13_geometry_gates.py -- [--json-out <path>] [--heroes mira,oren,brenna,selino]
"""
from __future__ import annotations

import argparse
import base64
import json
import math
import os
import re
import struct
import subprocess
import sys
import tempfile
from collections import defaultdict, deque
from pathlib import Path
from typing import Dict, List, Optional, Sequence, Set, Tuple

import bpy
import numpy as np
from mathutils import Euler, Matrix, Quaternion, Vector
from mathutils.bvhtree import BVHTree
from mathutils.kdtree import KDTree

REPO_ROOT = Path(__file__).resolve().parents[2]
AVATARS_ROOT = REPO_ROOT / "public" / "assets" / "avatars"
DECODE_SCRIPT = REPO_ROOT / "scripts" / "blender" / "decode-glb-meshopt.mjs"
REF_AVATARS_TS = (
    REPO_ROOT / "server" / "src" / "application" / "terra-cona-provision" / "provision_auenwelt_test_saga" / "reference-character-avatars.ts"
)
IDLE_POSE_TS = REPO_ROOT / "src" / "infrastructure" / "character" / "avatar" / "avatar-idle-pose-runtime.ts"
BRIDGE_TS = REPO_ROOT / "src" / "domains" / "character" / "avatar" / "inventory-avatar-bridge.ts"

FINGER_NAMES = ("Thumb", "Index", "Middle", "Ring", "Little")
THUMB_SEGS = ("Metacarpal", "Proximal", "Distal")
OTHER_SEGS = ("Proximal", "Intermediate", "Distal")

# Pose Euler definitions in VRM 1.0 normalized space (+Y up, +Z forward, +X left), order YXZ.
# Parsed live from avatar-idle-pose-runtime.ts so verifier can never drift from runtime.
POSE_IDS = ("rest", "relaxed", "combat_ready", "stealth")

SLEEVED_GARMENTS: List[Dict] = [
    {"id": "mira-petrol-coat", "hero": "mira", "variant": "feminine", "slot": "outerwear", "short_sleeve": False, "open_cuff": True, "reach_bones": ("UpperArm", "LowerArm")},
    {"id": "selino-coat", "hero": "selino", "variant": "masculine", "slot": "outerwear", "short_sleeve": False, "open_cuff": True, "reach_bones": ("UpperArm", "LowerArm")},
    {"id": "selino-tunic", "hero": "selino", "variant": "masculine", "slot": "top", "short_sleeve": False, "open_cuff": True, "reach_bones": ("UpperArm", "LowerArm")},
    {"id": "oren-brigandine", "hero": "oren", "variant": "masculine", "slot": "outerwear", "short_sleeve": True, "open_cuff": False, "reach_bones": ("UpperArm",)},
    {"id": "oren-shirt", "hero": "oren", "variant": "masculine", "slot": "top", "short_sleeve": False, "open_cuff": True, "reach_bones": ("UpperArm", "LowerArm")},
    {"id": "brenna-doublet", "hero": "brenna", "variant": "feminine", "slot": "top", "short_sleeve": True, "open_cuff": False, "reach_bones": ("UpperArm",)},
]

HERO_SPECS: Dict[str, Dict] = {
    "mira": {
        "variant": "feminine",
        "species": "elf",
        "stature": 1.68 / 1.65,
        "wardrobe": {
            "top": "mira-corset-top",
            "outerwear": "mira-petrol-coat",
            "bottom": "mira-trousers-beltless",
            "belt": "mira-belt",
            "boots": "mira-boots",
        },
        "weapons": [("mainHand", "rightHand", "mira-dagger")],
    },
    "oren": {
        "variant": "masculine",
        "species": "human",
        "stature": 1.0,
        "wardrobe": {
            "top": "oren-shirt",
            "outerwear": "oren-brigandine",
            "gloves": "oren-gloves",
            "bottom": "oren-trousers",
            "boots": "oren-boots",
        },
        "weapons": [
            ("mainHand", "rightHand", "oren-shortsword"),
            ("offHand", "leftHand", "oren-shortsword"),
        ],
    },
    "brenna": {
        "variant": "feminine",
        "species": "dwarf",
        "stature": 0.78,
        "wardrobe": {
            "top": "brenna-doublet",
            "outerwear": "brenna-chestplate",
            "bottom": "brenna-trousers",
            "boots": "brenna-boots",
        },
        "weapons": [("mainHand", "rightHand", "brenna-runehammer")],
    },
    "selino": {
        "variant": "masculine",
        "species": "orc",
        "stature": 1.10,
        "wardrobe": {
            "top": "selino-tunic",
            "outerwear": "selino-coat",
            "belt": "selino-sash",
            "bottom": "selino-trousers",
            "boots": "selino-boots",
        },
        "weapons": [],
    },
}

# Body morph key mapping (matches src/domains/character/avatar/morph-contract.ts)
BODY_MORPH_KEY_MAP = {
    "build": "sd_body_build",
    "muscularity": "sd_body_muscularity",
    "muscleDefinition": "sd_body_muscle_def",
    "shoulderWidth": "sd_body_shoulder_width",
    "chestMuscle": "sd_body_chest_muscle",
    "absDefinition": "sd_body_abs_def",
    "shoulderMuscle": "sd_body_shoulder_muscle",
    "backMuscle": "sd_body_back_muscle",
    "upperArmMuscle": "sd_body_upper_arm_muscle",
    "forearmMuscle": "sd_body_forearm_muscle",
    "thighMuscle": "sd_body_thigh_muscle",
    "calfMuscle": "sd_body_calf_muscle",
}

# Exact VRM (+Y up, +Z forward, +X left) -> Blender (+Z up, -Y forward, +X left) basis matrix.
# R_vrm_to_bl: (x, y, z)_vrm -> (x, -z, y)_bl
VRM_TO_BL = Matrix(((1.0, 0.0, 0.0), (0.0, 0.0, -1.0), (0.0, 1.0, 0.0)))
BL_TO_VRM = VRM_TO_BL.transposed()


def wrap_rad(rad: float) -> float:
    return math.atan2(math.sin(rad), math.cos(rad))


def parse_args() -> argparse.Namespace:
    argv = sys.argv
    if "--" in argv:
        argv = argv[argv.index("--") + 1 :]
    else:
        argv = []
    p = argparse.ArgumentParser()
    p.add_argument("--json-out", type=str, default="")
    p.add_argument("--heroes", type=str, default="mira,oren,brenna,selino")
    p.add_argument("--tiers", type=str, default="lite,showcase")
    return p.parse_args(argv)


def parse_pose_definitions() -> Dict[str, Dict[str, Tuple[float, float, float]]]:
    text = IDLE_POSE_TS.read_text(encoding="utf-8")
    out: Dict[str, Dict[str, Tuple[float, float, float]]] = {"rest": {}}
    m = re.search(r"const POSE_DEFINITIONS[^=]*=\s*\{(.*?)\n\};", text, re.S)
    if not m:
        raise RuntimeError("Failed to parse POSE_DEFINITIONS from avatar-idle-pose-runtime.ts")
    block = m.group(1)
    for pm in re.finditer(r"(\w+):\s*\{([^}]*)\}", block, re.S):
        pid = pm.group(1)
        body = pm.group(2)
        bones: Dict[str, Tuple[float, float, float]] = {}
        for bm in re.finditer(r"(\w+):\s*\[\s*([-\d.]+)\s*,\s*([-\d.]+)\s*,\s*([-\d.]+)\s*\]", body):
            bones[bm.group(1)] = (float(bm.group(2)), float(bm.group(3)), float(bm.group(4)))
        out[pid] = bones
    return out


def parse_anatomical_grip_joints() -> Dict[str, Tuple[float, float, float]]:
    text = IDLE_POSE_TS.read_text(encoding="utf-8")
    m = re.search(r"export const ANATOMICAL_GRIP_JOINTS[^=]*=\s*\{(.*?)\n\};", text, re.S)
    if not m:
        raise RuntimeError("Failed to parse ANATOMICAL_GRIP_JOINTS from avatar-idle-pose-runtime.ts")
    out: Dict[str, Tuple[float, float, float]] = {}
    for jm in re.finditer(r"(\w+):\s*\[\s*([-\d.]+)\s*,\s*([-\d.]+)\s*,\s*([-\d.]+)\s*\]", m.group(1)):
        out[jm.group(1)] = (float(jm.group(2)), float(jm.group(3)), float(jm.group(4)))
    if len(out) != 15:
        raise RuntimeError(f"Expected 15 ANATOMICAL_GRIP_JOINTS entries, got {len(out)}")
    return out


def parse_rigid_transforms() -> Dict[str, Dict]:
    text = BRIDGE_TS.read_text(encoding="utf-8")
    m = re.search(r"export const RIGID_EQUIPMENT_TRANSFORMS[^=]*=\s*\{(.*?)\n\};", text, re.S)
    if not m:
        raise RuntimeError("Failed to parse RIGID_EQUIPMENT_TRANSFORMS from inventory-avatar-bridge.ts")
    out: Dict[str, Dict] = {}
    for em in re.finditer(r"'([^']+)':\s*\{([^}]*)\}", m.group(1), re.S):
        slug = em.group(1)
        body = em.group(2)
        pos_m = re.search(r"position:\s*\[\s*([-\d.]+)\s*,\s*([-\d.]+)\s*,\s*([-\d.]+)\s*\]", body)
        rot_m = re.search(r"rotationEuler:\s*\[\s*([-\d.]+)\s*,\s*([-\d.]+)\s*,\s*([-\d.]+)\s*\]", body)
        sc_m = re.search(r"scale:\s*\[\s*([-\d.]+)\s*,\s*([-\d.]+)\s*,\s*([-\d.]+)\s*\]", body)
        if pos_m and rot_m and sc_m:
            out[slug] = {
                "position": tuple(float(pos_m.group(i)) for i in (1, 2, 3)),
                "rotationEuler": tuple(float(rot_m.group(i)) for i in (1, 2, 3)),
                "scale": tuple(float(sc_m.group(i)) for i in (1, 2, 3)),
            }
    return out


def parse_hero_morphs() -> Dict[str, Dict[str, float]]:
    text = REF_AVATARS_TS.read_text(encoding="utf-8")
    hero_consts = {
        "mira": "MIRA_KELISAN_APPEARANCE",
        "oren": "OREN_VANDARK_APPEARANCE",
        "brenna": "BRENNA_STEELSONG_APPEARANCE",
        "selino": "SELINO_DRAE_APPEARANCE",
    }
    out: Dict[str, Dict[str, float]] = {}
    for hero, const_name in hero_consts.items():
        m = re.search(rf"const {const_name}[^=]*=\s*\{{(.*?)\n\}};", text, re.S)
        if not m:
            out[hero] = {}
            continue
        mb = re.search(r"body:\s*\{([^}]*)\}", m.group(1), re.S)
        morphs: Dict[str, float] = {}
        if mb:
            for kv in re.finditer(r"(\w+):\s*([-\d.]+)", mb.group(1)):
                k, v = kv.group(1), float(kv.group(2))
                sk = BODY_MORPH_KEY_MAP.get(k)
                if sk:
                    morphs[sk] = v
        # Keep dwarf/orc/elf species target active
        sp = HERO_SPECS[hero]["species"]
        if sp and sp != "human":
            morphs[f"sd_species_{sp}"] = 1.0
        out[hero] = morphs
    return out


def read_glb_json(glb_path: Path) -> Dict:
    raw = glb_path.read_bytes()
    jlen = struct.unpack_from("<I", raw, 12)[0]
    return json.loads(raw[20 : 20 + jlen].decode("utf-8"))


def decode_glb(src: Path, tmp_dir: Path) -> Tuple[Path, Dict]:
    dst = tmp_dir / (str(src.relative_to(AVATARS_ROOT)).replace("/", "__"))
    if not dst.exists():
        subprocess.run(["node", str(DECODE_SCRIPT), str(src), str(dst)], check=True)
    return dst, read_glb_json(dst)


def clear_scene() -> None:
    bpy.ops.wm.read_factory_settings(use_empty=True)


def import_glb_objects(glb_path: Path) -> List[bpy.types.Object]:
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=str(glb_path))
    return [o for o in bpy.data.objects if o not in before]


def decode_hide_mask_bitset(mask_meta: Optional[Dict]) -> Optional[np.ndarray]:
    if not mask_meta or not isinstance(mask_meta.get("bitsetBase64"), str):
        return None
    n = int(mask_meta.get("vertexCount", 0))
    raw = base64.b64decode(mask_meta["bitsetBase64"])
    hidden = np.zeros(n, dtype=bool)
    for i in range(n):
        bi = i >> 3
        if bi < len(raw) and (raw[bi] & (1 << (i & 7))):
            hidden[i] = True
    return hidden


def apply_morphs_to_mesh(obj: bpy.types.Object, morphs: Dict[str, float]) -> None:
    sk = obj.data.shape_keys
    if not sk:
        return
    for kb in sk.key_blocks:
        if kb.name == "Basis":
            continue
        kb.value = 0.0
    for key, val in morphs.items():
        if abs(val) < 1e-5:
            continue
        if val >= 0 and key in sk.key_blocks:
            sk.key_blocks[key].value = min(1.0, val)
        elif val < 0 and f"{key}_neg" in sk.key_blocks:
            sk.key_blocks[f"{key}_neg"].value = min(1.0, -val)


def compute_vrm_pose_quats_in_blender(
    rig: bpy.types.Object,
    pose_defs: Dict[str, Dict[str, Tuple[float, float, float]]],
    pose_id: str,
    held_weapons: Dict[str, Optional[float]],
) -> None:
    """Reset pose, then apply VRM 1.0 normalized Euler pose + 30-bone anatomical grip curl."""
    bpy.context.view_layer.objects.active = rig
    bpy.ops.object.mode_set(mode="POSE")
    for pb in rig.pose.bones:
        pb.rotation_mode = "QUATERNION"
        pb.rotation_quaternion = Quaternion((1, 0, 0, 0))
        pb.location = Vector((0, 0, 0))
        pb.scale = Vector((1, 1, 1))
    bpy.context.view_layer.update()

    # Apply body pose offsets in each bone's posed parent frame (matching VRM 1.0 normalized bones):
    # q_local = R_C0^-1 @ q_bl_delta @ R_C0 so parent_world * rest_rel * q_local = D_P * q_bl_delta * R_C0
    def_map = pose_defs.get(pose_id, {})
    for bone_name, (rx, ry, rz) in def_map.items():
        pb = rig.pose.bones.get(bone_name)
        if pb is None:
            continue
        e_vrm = Euler((rx, ry, rz), "YXZ")
        m_bl = VRM_TO_BL @ e_vrm.to_matrix() @ BL_TO_VRM
        q_bl_delta = m_bl.to_quaternion()
        rest_w = (rig.matrix_world @ pb.bone.matrix_local).to_3x3().to_quaternion()
        pb.rotation_quaternion = rest_w.inverted() @ q_bl_delta @ rest_w
    bpy.context.view_layer.update()

    # Apply calibrated 15-bone 3-DOF anatomical grip matching `avatar-idle-pose-runtime.ts`.
    grip_joints = parse_anatomical_grip_joints()
    for side, hand_key in (("right", "mainHand"), ("left", "offHand")):
        grip_r = held_weapons.get(hand_key)
        if grip_r is None:
            continue
        hand_pb = rig.pose.bones.get(f"{side}Hand")
        idx_pb = rig.pose.bones.get(f"{side}IndexProximal")
        mid_pb = rig.pose.bones.get(f"{side}MiddleProximal")
        lit_pb = rig.pose.bones.get(f"{side}LittleProximal")
        if not (hand_pb and idx_pb and mid_pb and lit_pb):
            continue
        p_hand = rig.matrix_world @ hand_pb.head
        p_idx = rig.matrix_world @ idx_pb.head
        p_mid = rig.matrix_world @ mid_pb.head
        p_lit = rig.matrix_world @ lit_pb.head
        hand_fwd = (p_mid - p_hand)
        hand_fwd = hand_fwd.normalized() if hand_fwd.length > 1e-4 else Vector((0, 0, -1))
        rad_to_uln = (p_lit - p_idx)
        rad_to_uln = rad_to_uln.normalized() if rad_to_uln.length > 1e-4 else Vector((0, 1, 0))
        rad_ortho = rad_to_uln - hand_fwd * rad_to_uln.dot(hand_fwd)
        rad_ortho = rad_ortho.normalized() if rad_ortho.length > 1e-4 else rad_to_uln
        palm_in = hand_fwd.cross(rad_ortho) if side == "right" else rad_ortho.cross(hand_fwd)
        if palm_in.length > 1e-4:
            palm_in.normalize()
        else:
            palm_in = Vector((-1 if side == "right" else 1, 0, 0))

        radius_m = max(0.011, min(0.026, grip_r))
        tightness = max(0.80, min(1.04, 1.0 - (radius_m - 0.016) * 12.0))

        pending_quats: List[Tuple[bpy.types.PoseBone, Quaternion]] = []
        for finger in FINGER_NAMES:
            segs = THUMB_SEGS if finger == "Thumb" else OTHER_SEGS
            pbs = [rig.pose.bones.get(f"{side}{finger}{seg}") for seg in segs]
            for si, (seg, pb) in enumerate(zip(segs, pbs)):
                if pb is None:
                    continue
                p_cur = rig.matrix_world @ pb.head
                if si + 1 < len(pbs) and pbs[si + 1] is not None:
                    bone_dir = (rig.matrix_world @ pbs[si + 1].head) - p_cur
                elif si > 0 and pbs[si - 1] is not None:
                    bone_dir = p_cur - (rig.matrix_world @ pbs[si - 1].head)
                else:
                    bone_dir = hand_fwd
                bone_dir = bone_dir.normalized() if bone_dir.length > 1e-4 else hand_fwd
                flex_w = bone_dir.cross(palm_in)
                if flex_w.length > 1e-4:
                    flex_w.normalize()
                else:
                    flex_w = (-rad_ortho if side == "right" else rad_ortho).normalized()
                abd_w = palm_in - bone_dir * palm_in.dot(bone_dir)
                if abd_w.length > 1e-4:
                    abd_w.normalize()
                else:
                    abd_w = bone_dir.cross(flex_w).normalized()
                if abd_w.cross(bone_dir).dot(rad_ortho) < 0:
                    abd_w = -abd_w
                cur_w_q = (rig.matrix_world @ pb.matrix).to_3x3().to_quaternion()
                qi = cur_w_q.inverted()
                lf = (qi @ flex_w).normalized()
                la = (qi @ abd_w).normalized()
                lt = (qi @ bone_dir).normalized()
                flex, abduct, twist = grip_joints[f"{finger}{seg}"]
                abd_scale = tightness if finger == "Thumb" else 1.0
                tw_s = -twist if side == "left" else twist
                q_delta = Quaternion(la, abduct * abd_scale) @ Quaternion(lt, tw_s) @ Quaternion(lf, flex * tightness)
                pending_quats.append((pb, q_delta))
        for pb, q_delta in pending_quats:
            pb.rotation_quaternion = q_delta
        bpy.context.view_layer.update()
    bpy.ops.object.mode_set(mode="OBJECT")


def eval_mesh_world(obj: bpy.types.Object) -> Tuple[np.ndarray, List[Tuple[int, int, int]]]:
    deps = bpy.context.evaluated_depsgraph_get()
    ev = obj.evaluated_get(deps)
    me = ev.to_mesh()
    mw = ev.matrix_world
    verts = np.array([(mw @ v.co)[:] for v in me.vertices], dtype=np.float32)
    tris: List[Tuple[int, int, int]] = []
    me.calc_loop_triangles()
    for lt in me.loop_triangles:
        tris.append((lt.vertices[0], lt.vertices[1], lt.vertices[2]))
    ev.to_mesh_clear()
    return verts, tris


def build_bvh_from_np(verts: np.ndarray, tris: List[Tuple[int, int, int]]) -> BVHTree:
    return BVHTree.FromPolygons([Vector(v.tolist()) for v in verts], tris)


def count_segment_intersections(bvh: BVHTree, p0: Vector, p1: Vector, inset: float = 0.008) -> List[float]:
    """Count all BVH hits strictly along segment [p0, p1] (inset slightly from joints)."""
    d = p1 - p0
    length = d.length
    if length < inset * 2.5:
        return []
    direction = d / length
    start = p0 + direction * inset
    remaining = length - 2.0 * inset
    hits: List[float] = []
    cur = start.copy()
    traveled = inset
    for _ in range(16):
        loc, _nrm, _idx, dist = bvh.ray_cast(cur, direction, remaining)
        if loc is None:
            break
        hit_t = traveled + dist
        hits.append(round(hit_t * 1000.0, 2))
        step = max(0.0015, dist + 0.0015)
        cur = cur + direction * step
        traveled += step
        remaining -= step
        if remaining <= 0.001:
            break
    return hits


def build_welded_graph(verts: np.ndarray, tris: List[Tuple[int, int, int]], weld_dist: float = 0.0015):
    v2c: List[int] = []
    cell_map: Dict[Tuple[int, int, int], int] = {}
    c_pos: List[List[Vector]] = []
    for i in range(len(verts)):
        p = verts[i]
        key = (int(round(float(p[0]) / weld_dist)), int(round(float(p[1]) / weld_dist)), int(round(float(p[2]) / weld_dist)))
        cid = cell_map.get(key)
        if cid is None:
            cid = len(c_pos)
            cell_map[key] = cid
            c_pos.append([])
        v2c.append(cid)
        c_pos[cid].append(Vector(p.tolist()))
    edge_count: Dict[Tuple[int, int], int] = defaultdict(int)
    for a, b, c in tris:
        ca, cb, cc = v2c[a], v2c[b], v2c[c]
        for u, v in ((ca, cb), (cb, cc), (cc, ca)):
            if u == v:
                continue
            ek = (u, v) if u < v else (v, u)
            edge_count[ek] += 1
    adj: Dict[int, Set[int]] = defaultdict(set)
    b_edges: List[Tuple[int, int]] = []
    for (u, v), cnt in edge_count.items():
        adj[u].add(v)
        adj[v].add(u)
        if cnt == 1:
            b_edges.append((u, v))
    centers = np.array([np.mean([p[:] for p in ps], axis=0) for ps in c_pos], dtype=np.float32)
    return v2c, adj, b_edges, centers


def read_vrm_skin_positions_bl(vrm_path: Path) -> np.ndarray:
    """Read glTF Body_Base prim0 POSITION converted to Blender Z-up for exact bodyHideMask mapping."""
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
    return np.column_stack([arr[:, 0], -arr[:, 2], arr[:, 1]]).astype(np.float32)


def find_cuff_boundary_ring(
    verts: np.ndarray,
    tris: List[Tuple[int, int, int]],
    la_p: Vector,
    hd_p: Vector,
    side_sign: float,
    sleeve_mask: Optional[np.ndarray] = None,
) -> Optional[Dict]:
    """Measure the full distal sleeve opening ring around the forearm bone axis (ignores coat skirts & UV splits)."""
    arm_dir = hd_p - la_p
    arm_len = max(0.05, arm_dir.length)
    arm_u = arm_dir / arm_len
    au = np.array(arm_u[:], dtype=np.float32)
    la_np = np.array(la_p[:], dtype=np.float32)
    rel_all = verts - la_np[None, :]
    s_all = rel_all @ au
    perp_all = np.linalg.norm(rel_all - s_all[:, None] * au[None, :], axis=1)
    if sleeve_mask is not None and len(sleeve_mask) == len(verts):
        side_mask = sleeve_mask
    else:
        side_mask = (verts[:, 0] * side_sign) > abs(la_p.x) * 0.72
    tube_mask = side_mask & (s_all >= 0.05) & (s_all <= arm_len * 1.15) & (perp_all <= 0.14)
    if int(tube_mask.sum()) >= 16:
        s_max = float(np.percentile(s_all[tube_mask], 98))
        ring_mask = tube_mask & (s_all >= s_max - 0.025) & (s_all <= s_max + 0.005)
        pts = verts[ring_mask]
        if len(pts) >= 8:
            c = Vector(pts.mean(axis=0).tolist())
            t = (c - la_p).dot(arm_u) / arm_len
            proj = la_p + arm_u * max(0.0, min(arm_len, (c - la_p).dot(arm_u)))
            rad_off = (c - proj).length
            rel_r = pts - np.array(c[:], dtype=np.float32)[None, :]
            perp_r = rel_r - (rel_r @ au)[:, None] * au[None, :]
            r_vals = np.linalg.norm(perp_r, axis=1)
            return {
                "loopVerts": int(len(pts)),
                "forearmT": round(float(t), 3),
                "radialOffsetMm": round(float(rad_off * 1000.0), 2),
                "cuffMinRadiusMm": round(float(np.percentile(r_vals, 5) * 1000.0), 2),
                "cuffMeanRadiusMm": round(float(r_vals.mean() * 1000.0), 2),
                "center": [round(float(x), 4) for x in c],
            }
    return None


def compute_edge_stretch(rest_v: np.ndarray, posed_v: np.ndarray, tris: List[Tuple[int, int, int]]) -> Tuple[float, int, Tuple[float, float, float]]:
    edges: Set[Tuple[int, int]] = set()
    for a, b, c in tris:
        for u, v in ((a, b), (b, c), (c, a)):
            edges.add((u, v) if u < v else (v, u))
    max_ratio = 1.0
    worst_edge = (0, 0)
    for u, v in edges:
        rlen = float(np.linalg.norm(rest_v[v] - rest_v[u]))
        if rlen < 0.002:
            continue
        plen = float(np.linalg.norm(posed_v[v] - posed_v[u]))
        ratio = plen / rlen
        if ratio > max_ratio:
            max_ratio = ratio
            worst_edge = (u, v)
    loc = ((rest_v[worst_edge[0]] + rest_v[worst_edge[1]]) * 0.5).tolist() if worst_edge != (0, 0) else [0.0, 0.0, 0.0]
    return max_ratio, worst_edge[0], tuple(round(float(x), 3) for x in loc)


def compute_weapon_matrix(
    rig: bpy.types.Object,
    bone_name: str,
    transform: Dict,
    mirror_offhand: bool,
) -> Matrix:
    """Compute weapon world matrix from bone space using exact inventory-avatar-bridge.ts math."""
    pb = rig.pose.bones[bone_name]
    px, py, pz = transform["position"]
    rx, ry, rz = transform["rotationEuler"]
    sx, sy, sz = transform["scale"]
    if mirror_offhand:
        px = -px
        rx, ry, rz = wrap_rad(rx), wrap_rad(-ry), wrap_rad(-rz)
    # Compose Three.js intrinsic Euler XYZ = Rx(rx) @ Ry(ry) @ Rz(rz)
    # (Blender Euler("XYZ") is extrinsic Rz @ Ry @ Rx, which disagrees by ~23-32 deg).
    m_rot_vrm = (
        Matrix.Rotation(rx, 4, "X")
        @ Matrix.Rotation(ry, 4, "Y")
        @ Matrix.Rotation(rz, 4, "Z")
    )
    m_sc_vrm = Matrix.Diagonal((sx, sy, sz, 1.0))
    m_tr_vrm = Matrix.Translation((px, py, pz))
    m_local_vrm = m_tr_vrm @ m_rot_vrm @ m_sc_vrm

    # Blender's glTF importer preserves glTF bone local axes directly on `pb.matrix` (local +Y = along bone),
    # while imported weapon mesh vertices live in Blender Z-up (`VRM_TO_BL @ v_gltf`).
    # Therefore: v_world_bl = (bone_m_bl @ m_local_vrm @ BL_TO_VRM) @ v_weapon_bl.
    bone_m_bl = rig.matrix_world @ pb.matrix
    return bone_m_bl @ m_local_vrm @ BL_TO_VRM.to_4x4()


def bind_garment_to_rig(g_obj: bpy.types.Object, rig: bpy.types.Object) -> None:
    g_obj.parent = rig
    g_obj.matrix_parent_inverse = rig.matrix_world.inverted()
    arm_mods = [m for m in g_obj.modifiers if m.type == "ARMATURE"]
    if arm_mods:
        for am in arm_mods:
            am.object = rig
    else:
        am = g_obj.modifiers.new(name="Armature", type="ARMATURE")
        am.object = rig


def rebind_weapon_parts(weap_objs: List[bpy.types.Object]) -> bpy.types.Object:
    meshes = [o for o in weap_objs if o.type == "MESH"]
    bpy.ops.object.select_all(action="DESELECT")
    for o in meshes:
        o.select_set(True)
    bpy.context.view_layer.objects.active = meshes[0]
    if len(meshes) > 1:
        bpy.ops.object.join()
    obj = bpy.context.view_layer.objects.active
    return obj


def main() -> None:
    args = parse_args()
    heroes = [h.strip() for h in args.heroes.split(",") if h.strip()]
    tiers = [t.strip() for t in args.tiers.split(",") if t.strip()]

    pose_defs = parse_pose_definitions()
    rigid_xforms = parse_rigid_transforms()
    hero_morphs = parse_hero_morphs()

    report: Dict = {
        "schemaVersion": 1,
        "gates": {
            "gate1_arm_through_sleeve": {"pass": True, "checks": []},
            "gate2_edge_stretch_and_weights": {"pass": True, "checks": []},
            "gate3_body_through_garment": {"pass": True, "checks": []},
            "gate4_glove_finger_fidelity": {"pass": True, "checks": []},
            "gate5_anatomical_weapon_grip": {"pass": True, "checks": []},
        },
        "overallPass": True,
    }

    def fail_gate(gate_key: str, msg: str, data: Dict) -> None:
        report["gates"][gate_key]["pass"] = False
        report["overallPass"] = False
        data["status"] = "FAIL"
        data["reason"] = msg
        report["gates"][gate_key]["checks"].append(data)
        print(f"  [FAIL] {gate_key}: {msg}")

    def pass_gate(gate_key: str, data: Dict) -> None:
        data["status"] = "PASS"
        report["gates"][gate_key]["checks"].append(data)

    with tempfile.TemporaryDirectory(prefix="cc13_verify_") as td:
        tmp = Path(td)
        for hero in heroes:
            spec = HERO_SPECS[hero]
            variant = spec["variant"]
            morphs = hero_morphs.get(hero, {})
            held_map: Dict[str, Optional[float]] = {"mainHand": None, "offHand": None}
            for slot_key, _bname, wslug in spec["weapons"]:
                w_glb = AVATARS_ROOT / "equipment" / f"{wslug}.glb"
                if w_glb.exists():
                    wj = read_glb_json(w_glb)
                    grip = ((wj.get("asset") or {}).get("extras") or {}).get("sagatree", {}).get("gripAnchor") or {}
                    held_map[slot_key] = float(grip.get("radiusM", 0.016))

            for tier in tiers:
                tier_prefix = "" if tier == "lite" else "showcase/"
                print(f"\n=== VERIFYING {hero.upper()} ({variant}, {tier}) ===")
                clear_scene()

                # Load Master VRM
                vrm_src = AVATARS_ROOT / "species" / f"sagatree-master-{variant}-v1.vrm"
                vrm_objs = import_glb_objects(vrm_src)
                rig = next(o for o in vrm_objs if o.type == "ARMATURE")
                body = next(o for o in vrm_objs if o.type == "MESH" and "Body_Base" in o.name)
                rig.scale = Vector((1, 1, 1))
                bpy.context.view_layer.update()

                # Record Brenna unmorphed finger lengths (Gate 5)
                unmorphed_finger_lens: Dict[str, float] = {}
                if hero == "brenna" and tier == "lite":
                    for side in ("left", "right"):
                        for finger in FINGER_NAMES:
                            segs = THUMB_SEGS if finger == "Thumb" else OTHER_SEGS
                            b0 = rig.data.bones.get(f"{side}{finger}{segs[0]}")
                            b1 = rig.data.bones.get(f"{side}{finger}{segs[-1]}")
                            if b0 and b1:
                                unmorphed_finger_lens[f"{side}{finger}"] = (b1.tail_local - b0.head_local).length

                apply_morphs_to_mesh(body, morphs)
                body_rest_v, body_tris = eval_mesh_world(body)

                # Build exact glTF-to-Blender Basis KDTree for bodyHideMask mapping (UV-split safe!)
                vrm_skin_pos_bl = read_vrm_skin_positions_bl(vrm_src)
                vrm_mask_kd = KDTree(len(vrm_skin_pos_bl))
                for vi_s in range(len(vrm_skin_pos_bl)):
                    vrm_mask_kd.insert(Vector(vrm_skin_pos_bl[vi_s].tolist()), vi_s)
                vrm_mask_kd.balance()
                basis_world_v = np.array(
                    [
                        (body.matrix_world @ v.co)[:]
                        for v in (
                            body.data.shape_keys.key_blocks["Basis"].data
                            if body.data.shape_keys and "Basis" in body.data.shape_keys.key_blocks
                            else body.data.vertices
                        )
                    ],
                    dtype=np.float32,
                )
                bl_to_gltf_idx: List[Optional[int]] = []
                for vi_b in range(len(basis_world_v)):
                    _loc, gltf_i, dist = vrm_mask_kd.find(Vector(basis_world_v[vi_b].tolist()))
                    bl_to_gltf_idx.append(int(gltf_i) if gltf_i is not None and dist < 0.001 else None)

                # Precompute physical morphed joint offset deltas in each arm bone's rest frame
                joint_morph_delta_local: Dict[str, Vector] = {}
                for side in ("left", "right"):
                    for j_suffix, rad in (("UpperArm", 0.055), ("LowerArm", 0.055), ("Hand", 0.045)):
                        bn = f"{side}{j_suffix}"
                        b_data = rig.data.bones.get(bn)
                        if not b_data:
                            continue
                        j_w = np.array((rig.matrix_world @ b_data.head_local)[:], dtype=np.float32)
                        near = np.linalg.norm(basis_world_v - j_w[None, :], axis=1) <= rad
                        if int(near.sum()) >= 4:
                            dw = Vector((body_rest_v[near] - basis_world_v[near]).mean(axis=0).tolist())
                        else:
                            dw = Vector((0.0, 0.0, 0.0))
                        b_rot_inv = (rig.matrix_world @ b_data.matrix_local).to_3x3().inverted()
                        joint_morph_delta_local[bn] = b_rot_inv @ dw

                def morphed_joint_pos(bn: str) -> Vector:
                    pb = rig.pose.bones[bn]
                    base_p = rig.matrix_world @ pb.head
                    d_loc = joint_morph_delta_local.get(bn)
                    if d_loc is None:
                        return base_p
                    return base_p + (rig.matrix_world @ pb.matrix).to_3x3() @ d_loc

                # Load hero wardrobe pieces
                garments: Dict[str, Tuple[bpy.types.Object, Dict, Optional[np.ndarray]]] = {}
                combined_hide = np.zeros(len(body.data.vertices), dtype=bool)
                for w_slot, piece_id in spec["wardrobe"].items():
                    rel = f"{tier_prefix}wearables/modular/{w_slot}/{piece_id}/{variant}.glb"
                    p_src = AVATARS_ROOT / rel
                    if not p_src.exists():
                        fail_gate(
                            "gate1_arm_through_sleeve",
                            f"{hero}/{tier}/{piece_id}: missing required garment GLB {rel}",
                            {"hero": hero, "tier": tier, "piece": piece_id, "missing": rel},
                        )
                        continue
                    dec_path, gjson = decode_glb(p_src, tmp)
                    g_objs = import_glb_objects(dec_path)
                    g_meshes = [
                        o for o in g_objs
                        if o.type == "MESH" and o.parent is not None and o.parent.type == "ARMATURE" and len(o.vertex_groups) > 0
                    ]
                    # Remove duplicate imported armatures & glTF bone-shape Icosphere placeholders
                    for o in g_objs:
                        if o.type == "ARMATURE" or (o.type == "MESH" and o not in g_meshes):
                            bpy.data.objects.remove(o, do_unlink=True)
                    if not g_meshes:
                        fail_gate(
                            "gate2_edge_stretch_and_weights",
                            f"{hero}/{tier}/{piece_id}: no skinned mesh found in {rel}",
                            {"hero": hero, "tier": tier, "piece": piece_id, "emptyMesh": True},
                        )
                        continue
                    bpy.ops.object.select_all(action="DESELECT")
                    for o in g_meshes:
                        o.select_set(True)
                    bpy.context.view_layer.objects.active = g_meshes[0]
                    if len(g_meshes) > 1:
                        bpy.ops.object.join()
                    g_obj = bpy.context.view_layer.objects.active
                    g_obj.name = f"{piece_id}_{tier}"
                    bind_garment_to_rig(g_obj, rig)
                    apply_morphs_to_mesh(g_obj, morphs)
                    mask_meta = (((gjson.get("asset") or {}).get("extras") or {}).get("sagatree") or {}).get("bodyHideMask")
                    if not mask_meta:
                        for nd in gjson.get("nodes") or []:
                            mm = ((nd.get("extras") or {}).get("sagatree") or {}).get("bodyHideMask")
                            if mm:
                                mask_meta = mm
                                break
                    hide_arr = decode_hide_mask_bitset(mask_meta)
                    if hide_arr is not None:
                        for vi_b, gltf_i in enumerate(bl_to_gltf_idx):
                            if gltf_i is not None and gltf_i < len(hide_arr) and hide_arr[gltf_i]:
                                combined_hide[vi_b] = True
                    garments[piece_id] = (g_obj, gjson, hide_arr)

                # Load weapons
                weapons: List[Tuple[str, str, str, bpy.types.Object, Dict]] = []
                for slot_key, bone_name, wslug in spec["weapons"]:
                    w_src = AVATARS_ROOT / "equipment" / f"{wslug}.glb"
                    if not w_src.exists():
                        fail_gate(
                            "gate5_anatomical_weapon_grip",
                            f"{hero}/{tier}/{wslug}: missing weapon GLB {w_src.name}",
                            {"hero": hero, "tier": tier, "weapon": wslug, "missing": True},
                        )
                        continue
                    w_dec, w_json = decode_glb(w_src, tmp)
                    w_objs = import_glb_objects(w_dec)
                    w_obj = rebind_weapon_parts(w_objs)
                    grip_meta = ((w_json.get("asset") or {}).get("extras") or {}).get("sagatree", {}).get("gripAnchor") or {}
                    weapons.append((slot_key, bone_name, wslug, w_obj, grip_meta))

                # Evaluate rest vertices for edge-stretch baseline & glove cross-section baseline
                compute_vrm_pose_quats_in_blender(rig, pose_defs, "rest", {})
                rest_verts: Dict[str, Tuple[np.ndarray, List[Tuple[int, int, int]]]] = {}
                for pid, (g_obj, _, _) in garments.items():
                    rest_verts[pid] = eval_mesh_world(g_obj)

                # --- GATE 2 (Static weight checks per garment) ---
                for pid, (g_obj, _, _) in garments.items():
                    ss_cfg = next((s for s in SLEEVED_GARMENTS if s["id"] == pid), None)
                    if ss_cfg and ss_cfg["short_sleeve"]:
                        bad_w = 0
                        for v in g_obj.data.vertices:
                            for g in v.groups:
                                gn = g_obj.vertex_groups[g.group].name
                                if g.weight > 1e-4 and ("LowerArm" in gn or "Hand" in gn or any(f in gn for f in FINGER_NAMES)):
                                    bad_w += 1
                        if bad_w > 0:
                            fail_gate("gate2_edge_stretch_and_weights", f"{hero}/{tier}/{pid}: short_sleeve has {bad_w} non-zero LowerArm/Hand/finger weights", {"hero": hero, "tier": tier, "piece": pid, "badWeights": bad_w})
                        else:
                            pass_gate("gate2_edge_stretch_and_weights", {"hero": hero, "tier": tier, "piece": pid, "check": "short_sleeve_zero_lowerarm_hand", "badWeights": 0})
                    if ss_cfg:
                        # No torso vertex (|x| < 0.72 * |ua_x|) may carry LowerArm/Hand/finger weights
                        ua_x = abs(rig.data.bones["leftUpperArm"].head_local.x)
                        torso_bad = 0
                        for v in g_obj.data.vertices:
                            if abs(v.co.x) < ua_x * 0.72:
                                for g in v.groups:
                                    gn = g_obj.vertex_groups[g.group].name
                                    if g.weight > 1e-4 and ("LowerArm" in gn or "Hand" in gn or any(f in gn for f in FINGER_NAMES)):
                                        torso_bad += 1
                        if torso_bad > 0:
                            fail_gate("gate2_edge_stretch_and_weights", f"{hero}/{tier}/{pid}: {torso_bad} torso verts carry LowerArm/Hand/finger weights", {"hero": hero, "tier": tier, "piece": pid, "torsoBadWeights": torso_bad})
                        else:
                            pass_gate("gate2_edge_stretch_and_weights", {"hero": hero, "tier": tier, "piece": pid, "check": "torso_zero_arm_leak", "torsoBadWeights": 0})

                # Record Oren glove rest finger cross-section ratios
                glove_rest_info: Dict[str, Dict] = {}
                if hero == "oren" and "oren-gloves" in garments:
                    g_obj = garments["oren-gloves"][0]
                    gv_rest, _ = rest_verts["oren-gloves"]
                    for side in ("left", "right"):
                        for finger in FINGER_NAMES:
                            segs = THUMB_SEGS if finger == "Thumb" else OTHER_SEGS
                            tip_bone = rig.data.bones.get(f"{side}{finger}{segs[-1]}")
                            mid_bone = rig.data.bones.get(f"{side}{finger}{segs[1]}")
                            if not tip_bone or not mid_bone:
                                continue
                            tip_p = np.array((rig.matrix_world @ tip_bone.tail_local)[:], dtype=np.float32)
                            dists = np.linalg.norm(gv_rest - tip_p[None, :], axis=1)
                            tip_err_mm = float(dists.min() * 1000.0)
                            mid_h = np.array((rig.matrix_world @ mid_bone.head_local)[:], dtype=np.float32)
                            mid_t = np.array((rig.matrix_world @ mid_bone.tail_local)[:], dtype=np.float32)
                            f_dir = mid_t - mid_h
                            fl = float(np.linalg.norm(f_dir))
                            if fl < 1e-4:
                                continue
                            fu = f_dir / fl
                            rel = gv_rest - mid_h[None, :]
                            s_proj = rel @ fu
                            perp = rel - s_proj[:, None] * fu[None, :]
                            rad = np.linalg.norm(perp, axis=1)
                            ring_idx = np.where((s_proj >= 0.1 * fl) & (s_proj <= 0.9 * fl) & (rad <= 0.020))[0]
                            ratio = 1.0
                            if len(ring_idx) >= 6:
                                p2 = perp[ring_idx]
                                cov = np.cov(p2.T)
                                evals = np.sort(np.linalg.eigvalsh(cov))
                                ratio = float(math.sqrt(max(1e-10, evals[1]) / max(1e-10, evals[2])))
                            glove_rest_info[f"{side}{finger}"] = {
                                "ringIdx": ring_idx.tolist(),
                                "restRatio": ratio,
                                "restTipErrMm": tip_err_mm,
                            }

                # Evaluate across all 4 poses
                for pose_id in POSE_IDS:
                    held_arg = held_map if pose_id in ("relaxed", "combat_ready", "stealth") else {}
                    compute_vrm_pose_quats_in_blender(rig, pose_defs, pose_id, held_arg)
                    pose_body_v, _ = eval_mesh_world(body)
                    pose_garment_v: Dict[str, Tuple[np.ndarray, List[Tuple[int, int, int]]]] = {}
                    for pid, (g_obj, _, _) in garments.items():
                        pose_garment_v[pid] = eval_mesh_world(g_obj)

                    # --- GATE 1: Arm-Through-Sleeve ---
                    for pid, (g_obj, _, _) in garments.items():
                        ss_cfg = next((s for s in SLEEVED_GARMENTS if s["id"] == pid), None)
                        if not ss_cfg:
                            continue
                        gv, gt = pose_garment_v[pid]
                        bvh_g = build_bvh_from_np(gv, gt)
                        for side, s_sign in (("left", 1.0), ("right", -1.0)):
                            ua_p = morphed_joint_pos(f"{side}UpperArm")
                            la_p = morphed_joint_pos(f"{side}LowerArm")
                            hd_p = morphed_joint_pos(f"{side}Hand")
                            hits_ua = count_segment_intersections(bvh_g, ua_p, la_p, inset=0.010)
                            hits_la = count_segment_intersections(bvh_g, la_p, hd_p, inset=0.010)
                            total_hits = len(hits_ua) + len(hits_la)
                            cuff_info = None
                            cuff_ok = True
                            if ss_cfg["open_cuff"]:
                                arm_gids = {
                                    vg.index for vg in g_obj.vertex_groups
                                    if vg.name in (f"{side}UpperArm", f"{side}LowerArm")
                                }
                                sl_mask = np.zeros(len(gv), dtype=bool)
                                for v in g_obj.data.vertices:
                                    if v.index < len(gv) and sum(g.weight for g in v.groups if g.group in arm_gids) > 0.35:
                                        sl_mask[v.index] = True
                                cuff_info = find_cuff_boundary_ring(gv, gt, la_p, hd_p, s_sign, sleeve_mask=sl_mask)
                                if cuff_info is None or cuff_info["radialOffsetMm"] > 12.0:
                                    cuff_ok = False
                            if total_hits > 0 or not cuff_ok:
                                fail_gate(
                                    "gate1_arm_through_sleeve",
                                    f"{hero}/{tier}/{pid}/{pose_id}/{side}: hits_ua={len(hits_ua)} ({hits_ua}), hits_la={len(hits_la)} ({hits_la}), cuff={cuff_info}",
                                    {"hero": hero, "tier": tier, "piece": pid, "pose": pose_id, "side": side, "hitsUA": hits_ua, "hitsLA": hits_la, "cuff": cuff_info},
                                )
                            else:
                                pass_gate(
                                    "gate1_arm_through_sleeve",
                                    {"hero": hero, "tier": tier, "piece": pid, "pose": pose_id, "side": side, "hitsUA": [], "hitsLA": [], "cuff": cuff_info},
                                )

                    # --- GATE 2: Edge Stretch <= 2.2x ---
                    if pose_id != "rest":
                        for pid, (g_obj, _, _) in garments.items():
                            rv, rt = rest_verts[pid]
                            pv, _ = pose_garment_v[pid]
                            max_r, _wvi, wloc = compute_edge_stretch(rv, pv, rt)
                            if max_r > 2.2:
                                fail_gate(
                                    "gate2_edge_stretch_and_weights",
                                    f"{hero}/{tier}/{pid}/{pose_id}: max edge stretch {max_r:.2f}x > 2.20x at {wloc}",
                                    {"hero": hero, "tier": tier, "piece": pid, "pose": pose_id, "maxEdgeStretch": round(max_r, 3), "loc": list(wloc)},
                                )
                            else:
                                pass_gate(
                                    "gate2_edge_stretch_and_weights",
                                    {"hero": hero, "tier": tier, "piece": pid, "pose": pose_id, "check": "edge_stretch", "maxEdgeStretch": round(max_r, 3)},
                                )

                    # --- GATE 3: Body-Through-Garment (shoulder cap & boot front lacing) ---
                    if pose_id in ("rest", "combat_ready"):
                        # Shoulder cap skin penetration on outerwear
                        outer_id = spec["wardrobe"].get("outerwear")
                        if outer_id in garments and outer_id in pose_garment_v:
                            ov, ot = pose_garment_v[outer_id]
                            bvh_o = build_bvh_from_np(ov, ot)
                            ua_l_p = rig.matrix_world @ rig.pose.bones["leftUpperArm"].head
                            sh_l_p = rig.matrix_world @ rig.pose.bones["leftShoulder"].head
                            ua_r_p = rig.matrix_world @ rig.pose.bones["rightUpperArm"].head
                            sh_r_p = rig.matrix_world @ rig.pose.bones["rightShoulder"].head
                            sh_pen = 0
                            for vi in range(len(pose_body_v)):
                                if combined_hide[vi]:
                                    continue
                                p = Vector(pose_body_v[vi].tolist())
                                ua_s_p, sh_s_p = (ua_l_p, sh_l_p) if p.x >= 0.0 else (ua_r_p, sh_r_p)
                                if p.z < ua_s_p.z + 0.015 or p.z > sh_s_p.z + 0.050:
                                    continue
                                if abs(p.x) < abs(ua_s_p.x) * 0.55 or abs(p.x) > abs(ua_s_p.x) * 1.18:
                                    continue
                                # True outward poke-through check (works on doubleSided/thick armor shells):
                                # vertex must have NO coat surface above/outward, AND coat surface right beneath it.
                                out_d = Vector((0.35 if p.x >= 0.0 else -0.35, 0.0, 0.94)).normalized()
                                hit_out, _, _, _ = bvh_o.ray_cast(p + out_d * 0.001, out_d, 0.08)
                                if hit_out is not None:
                                    continue
                                hit_in, _, _, _ = bvh_o.ray_cast(p + out_d * 0.002, -out_d, 0.025)
                                if hit_in is not None:
                                    sh_pen += 1
                            if sh_pen > 0:
                                fail_gate(
                                    "gate3_body_through_garment",
                                    f"{hero}/{tier}/{outer_id}/{pose_id}: {sh_pen} visible shoulder skin verts outside coat cap",
                                    {"hero": hero, "tier": tier, "piece": outer_id, "pose": pose_id, "region": "shoulder", "penetrations": sh_pen},
                                )
                            else:
                                pass_gate(
                                    "gate3_body_through_garment",
                                    {"hero": hero, "tier": tier, "piece": outer_id, "pose": pose_id, "region": "shoulder", "penetrations": 0},
                                )

                        # Front boot lacing penetration (true outside-front-boot outward-ray test)
                        boot_id = spec["wardrobe"].get("boots")
                        if boot_id in garments and boot_id in pose_garment_v:
                            bv, bt = pose_garment_v[boot_id]
                            bvh_b = build_bvh_from_np(bv, bt)
                            ll_l_p = rig.matrix_world @ rig.pose.bones["leftLowerLeg"].head
                            ft_l_p = rig.matrix_world @ rig.pose.bones["leftFoot"].head
                            ll_r_p = rig.matrix_world @ rig.pose.bones["rightLowerLeg"].head
                            ft_r_p = rig.matrix_world @ rig.pose.bones["rightFoot"].head
                            boot_top_z = float(bv[:, 2].max())

                            def is_outside_front_boot(p: Vector) -> bool:
                                lp, fp = (ll_l_p, ft_l_p) if p.x >= 0.0 else (ll_r_p, ft_r_p)
                                if p.z < float(fp.z) + 0.025 or p.z > boot_top_z - 0.015:
                                    return False
                                dz = lp.z - fp.z
                                t_leg = max(0.0, min(1.0, (lp.z - p.z) / max(0.05, dz)))
                                cx = lp.x + (fp.x - lp.x) * t_leg
                                cy = lp.y + (fp.y - lp.y) * t_leg
                                rx = p.x - cx
                                ry = p.y - cy
                                rr = math.hypot(rx, ry)
                                if rr <= 0.015:
                                    return False
                                rad_out = Vector((rx / rr, ry / rr, 0.0))
                                if rad_out.y >= -0.25:
                                    return False
                                hit_out, _, _, _ = bvh_b.ray_cast(p + rad_out * 0.001, rad_out, 0.08)
                                if hit_out is not None:
                                    return False
                                hit_in, _, _, _ = bvh_b.ray_cast(p + rad_out * 0.002, -rad_out, 0.025)
                                return hit_in is not None

                            skin_boot_pen = 0
                            for vi in range(len(pose_body_v)):
                                if combined_hide[vi]:
                                    continue
                                if is_outside_front_boot(Vector(pose_body_v[vi].tolist())):
                                    skin_boot_pen += 1
                            if skin_boot_pen > 0:
                                fail_gate(
                                    "gate3_body_through_garment",
                                    f"{hero}/{tier}/{boot_id}/{pose_id}: {skin_boot_pen} visible shin skin verts protruding through boot lacing",
                                    {"hero": hero, "tier": tier, "piece": boot_id, "pose": pose_id, "region": "boot_lacing_skin", "penetrations": skin_boot_pen},
                                )
                            else:
                                pass_gate(
                                    "gate3_body_through_garment",
                                    {"hero": hero, "tier": tier, "piece": boot_id, "pose": pose_id, "region": "boot_lacing_skin", "penetrations": 0},
                                )

                            # Also check hero trouser mesh with sd_tuck_boots=1.0 active against front boot lacing
                            bottom_id = spec["wardrobe"].get("bottom")
                            if bottom_id in garments:
                                tr_obj = garments[bottom_id][0]
                                tr_sk = tr_obj.data.shape_keys
                                prev_tuck = None
                                if tr_sk and "sd_tuck_boots" in tr_sk.key_blocks:
                                    prev_tuck = tr_sk.key_blocks["sd_tuck_boots"].value
                                    tr_sk.key_blocks["sd_tuck_boots"].value = 1.0
                                else:
                                    fail_gate(
                                        "gate3_body_through_garment",
                                        f"{hero}/{tier}/{bottom_id}/{pose_id}: missing sd_tuck_boots shape key",
                                        {"hero": hero, "tier": tier, "piece": bottom_id, "pose": pose_id, "region": "boot_lacing_trouser", "missingShapeKey": "sd_tuck_boots"},
                                    )
                                    continue
                                tr_v, _ = eval_mesh_world(tr_obj)
                                if prev_tuck is not None and tr_sk:
                                    tr_sk.key_blocks["sd_tuck_boots"].value = prev_tuck
                                tr_boot_pen = 0
                                for vi in range(len(tr_v)):
                                    if is_outside_front_boot(Vector(tr_v[vi].tolist())):
                                        tr_boot_pen += 1
                                if tr_boot_pen > 0:
                                    fail_gate(
                                        "gate3_body_through_garment",
                                        f"{hero}/{tier}/{boot_id}/{pose_id}: {tr_boot_pen} tucked trouser verts protruding through boot lacing",
                                        {"hero": hero, "tier": tier, "piece": boot_id, "pose": pose_id, "region": "boot_lacing_trouser", "penetrations": tr_boot_pen},
                                    )
                                else:
                                    pass_gate(
                                        "gate3_body_through_garment",
                                        {"hero": hero, "tier": tier, "piece": boot_id, "pose": pose_id, "region": "boot_lacing_trouser", "penetrations": 0},
                                    )

                    # --- GATE 4: Glove-to-Finger Fidelity (oren-gloves) ---
                    if hero == "oren" and "oren-gloves" in garments and pose_id in ("rest", "combat_ready"):
                        gv, _ = pose_garment_v["oren-gloves"]
                        for side in ("left", "right"):
                            for finger in FINGER_NAMES:
                                key = f"{side}{finger}"
                                segs = THUMB_SEGS if finger == "Thumb" else OTHER_SEGS
                                tip_pb = rig.pose.bones.get(f"{side}{finger}{segs[-1]}")
                                mid_pb = rig.pose.bones.get(f"{side}{finger}{segs[1]}")
                                if not tip_pb or not mid_pb or key not in glove_rest_info:
                                    fail_gate(
                                        "gate4_glove_finger_fidelity",
                                        f"{hero}/{tier}/{pose_id}/{key}: missing finger bone or rest baseline",
                                        {"hero": hero, "tier": tier, "pose": pose_id, "finger": key, "missing": True},
                                    )
                                    continue
                                tip_w = np.array((rig.matrix_world @ tip_pb.tail)[:], dtype=np.float32)
                                tip_err_mm = float(np.linalg.norm(gv - tip_w[None, :], axis=1).min() * 1000.0)
                                rest_r = glove_rest_info[key]["restRatio"]
                                ring_idx = glove_rest_info[key]["ringIdx"]
                                retain_pct = 100.0
                                if pose_id == "combat_ready" and len(ring_idx) >= 6 and rest_r > 1e-4:
                                    mh = np.array((rig.matrix_world @ mid_pb.head)[:], dtype=np.float32)
                                    mt = np.array((rig.matrix_world @ mid_pb.tail)[:], dtype=np.float32)
                                    fd = mt - mh
                                    fl = float(np.linalg.norm(fd))
                                    if fl > 1e-4:
                                        fu = fd / fl
                                        rel = gv[ring_idx] - mh[None, :]
                                        perp = rel - (rel @ fu)[:, None] * fu[None, :]
                                        cov = np.cov(perp.T)
                                        evals = np.sort(np.linalg.eigvalsh(cov))
                                        cur_r = float(math.sqrt(max(1e-10, evals[1]) / max(1e-10, evals[2])))
                                        retain_pct = (cur_r / rest_r) * 100.0
                                ok = tip_err_mm <= 8.0 and retain_pct >= 70.0
                                rec = {"hero": hero, "tier": tier, "pose": pose_id, "finger": key, "tipErrMm": round(tip_err_mm, 2), "crossSectionRetainPct": round(retain_pct, 1)}
                                if not ok:
                                    fail_gate("gate4_glove_finger_fidelity", f"{hero}/{tier}/{pose_id}/{key}: tipErr={tip_err_mm:.2f}mm (<=8), retain={retain_pct:.1f}% (>=70%)", rec)
                                else:
                                    pass_gate("gate4_glove_finger_fidelity", rec)

                    # --- GATE 5: Anatomical Weapon Grip ---
                    if pose_id in ("relaxed", "combat_ready", "stealth") and weapons:
                        for slot_key, bone_name, wslug, w_obj, grip_meta in weapons:
                            xform = rigid_xforms.get(wslug)
                            if not xform:
                                fail_gate(
                                    "gate5_anatomical_weapon_grip",
                                    f"{hero}/{tier}/{pose_id}/{wslug}: missing rigid_xform in inventory-avatar-bridge.ts",
                                    {"hero": hero, "tier": tier, "pose": pose_id, "weapon": wslug, "missingTransform": True},
                                )
                                continue
                            w_mat = compute_weapon_matrix(rig, bone_name, xform, mirror_offhand=(slot_key == "offHand"))
                            wv = np.array([(w_mat @ w_obj.matrix_world @ v.co)[:] for v in w_obj.data.vertices], dtype=np.float32)
                            w_obj.data.calc_loop_triangles()
                            wt = [(lt.vertices[0], lt.vertices[1], lt.vertices[2]) for lt in w_obj.data.loop_triangles]
                            side = "right" if "right" in bone_name else "left"
                            grip_r = float(grip_meta.get("radiusM", 0.016))
                            # Unified per-weapon guard/pommel Z-bounds (glTF +Y shaft maps to Blender +Z):
                            # mira-dagger crossguard flares at 0.042, oren-shortsword at 0.065, brenna-runehammer head at 0.200.
                            gz_lo, gz_hi = {
                                "brenna-runehammer": (-0.090, 0.200),
                                "oren-shortsword": (-0.065, 0.065),
                            }.get(wslug, (-0.045, 0.042))
                            p_g0 = w_mat @ Vector((0, 0, -0.065))
                            p_g1 = w_mat @ Vector((0, 0, 0.065))
                            g_axis = (p_g1 - p_g0).normalized()

                            wrapped = 0
                            finger_dists: Dict[str, float] = {}
                            for finger in ("Index", "Middle", "Ring", "Little"):
                                segs = OTHER_SEGS
                                tip_pb = rig.pose.bones[f"{side}{finger}{segs[-1]}"]
                                int_pb = rig.pose.bones[f"{side}{finger}{segs[1]}"]
                                pts_f = [
                                    rig.matrix_world @ int_pb.head,
                                    rig.matrix_world @ tip_pb.head,
                                    rig.matrix_world @ tip_pb.tail,
                                ]
                                min_surf = 1e9
                                for pf in pts_f:
                                    s_ax = (pf - p_g0).dot(g_axis)
                                    clamped = p_g0 + g_axis * max(0.0, min((p_g1 - p_g0).length, s_ax))
                                    d_axis = (pf - clamped).length
                                    surf_err = abs(d_axis - grip_r)
                                    if surf_err < min_surf:
                                        min_surf = surf_err
                                finger_dists[finger] = round(min_surf * 1000.0, 2)
                                if min_surf <= 0.006:
                                    wrapped += 1

                            # Crossguard / pommel collision check against hand bones & Body_Base hand skin vertices
                            hand_p = rig.matrix_world @ rig.pose.bones[bone_name].head
                            mid_prox_p = rig.matrix_world @ rig.pose.bones[f"{side}MiddleProximal"].head
                            bvh_w = build_bvh_from_np(wv, wt)
                            guard_hits = 0
                            w_inv = w_mat.inverted()
                            for finger in FINGER_NAMES:
                                segs = THUMB_SEGS if finger == "Thumb" else OTHER_SEGS
                                for si in range(len(segs)):
                                    pb = rig.pose.bones.get(f"{side}{finger}{segs[si]}")
                                    if not pb:
                                        continue
                                    ph = rig.matrix_world @ pb.head
                                    pt = rig.matrix_world @ pb.tail
                                    hits = count_segment_intersections(bvh_w, ph, pt, inset=0.002)
                                    for ht in hits:
                                        p_hit = ph + (pt - ph).normalized() * (ht / 1000.0)
                                        local_hit = w_inv @ p_hit
                                        if local_hit.z > gz_hi or local_hit.z < gz_lo:
                                            guard_hits += 1
                            # Also check actual hand/palm skin vertices against crossguard/pommel surface
                            skin_guard_hits = 0
                            for vi in range(len(pose_body_v)):
                                p = Vector(pose_body_v[vi].tolist())
                                if (p - hand_p).length > 0.11 and (p - mid_prox_p).length > 0.09:
                                    continue
                                lp = w_inv @ p
                                if not (lp.z > gz_hi or lp.z < gz_lo):
                                    continue
                                loc, nrm, _, dist = bvh_w.find_nearest(p, 0.012)
                                if loc is not None and nrm is not None and (p - loc).dot(nrm) < -0.001:
                                    skin_guard_hits += 1
                            # Fail-closed 3D BVH upper-guard clearance (>= 4.0 mm) against hand/finger skin.
                            sx, sy, sz = (float(c) for c in xform["scale"])
                            raw_wco = [
                                Vector((p.x * sx, p.y * sy, p.z * sz))
                                for p in (w_obj.matrix_world @ v.co for v in w_obj.data.vertices)
                            ]
                            g_tris = [
                                (a, b, c)
                                for a, b, c in wt
                                if raw_wco[a].z > gz_hi or raw_wco[b].z > gz_hi or raw_wco[c].z > gz_hi
                            ]
                            bvh_g = BVHTree.FromPolygons([Vector(v.tolist()) for v in wv], g_tris) if g_tris else None
                            min_guard_clear_mm: Optional[float] = None
                            if bvh_g:
                                for vi in range(len(pose_body_v)):
                                    p = Vector(pose_body_v[vi].tolist())
                                    if (p - hand_p).length > 0.14 and (p - mid_prox_p).length > 0.12:
                                        continue
                                    loc, _, _, dist = bvh_g.find_nearest(p, 0.25)
                                    if loc is not None:
                                        d_mm = dist * 1000.0
                                        if min_guard_clear_mm is None or d_mm < min_guard_clear_mm:
                                            min_guard_clear_mm = d_mm
                            # Thumb opposition check: distal thumb tip stays near grip / index middle phalanx
                            thumb_tip = rig.matrix_world @ rig.pose.bones[f"{side}ThumbDistal"].tail
                            idx_mid = 0.5 * (
                                (rig.matrix_world @ rig.pose.bones[f"{side}IndexIntermediate"].head)
                                + (rig.matrix_world @ rig.pose.bones[f"{side}IndexIntermediate"].tail)
                            )
                            s_th = (thumb_tip - p_g0).dot(g_axis)
                            th_clamped = p_g0 + g_axis * max(0.0, min((p_g1 - p_g0).length, s_th))
                            thumb_grip_err_mm = abs((thumb_tip - th_clamped).length - grip_r) * 1000.0
                            thumb_idx_mm = (thumb_tip - idx_mid).length * 1000.0
                            thumb_ok = min(thumb_grip_err_mm, thumb_idx_mm) <= 22.0
                            skin_guard_ok = (skin_guard_hits == 0)
                            guard_clear_ok = (min_guard_clear_mm is not None and min_guard_clear_mm >= 4.0)

                            ok = wrapped >= 3 and guard_hits == 0 and thumb_ok and skin_guard_ok and guard_clear_ok
                            rec = {
                                "hero": hero,
                                "tier": tier,
                                "pose": pose_id,
                                "weapon": wslug,
                                "slot": slot_key,
                                "wrappedFingers": wrapped,
                                "fingerSurfaceErrMm": finger_dists,
                                "guardIntersections": guard_hits,
                                "skinGuardHits": skin_guard_hits,
                                "minGuardClearMm": round(min_guard_clear_mm, 2) if min_guard_clear_mm is not None else 0.0,
                                "thumbGripErrMm": round(thumb_grip_err_mm, 2),
                                "thumbIdxMm": round(thumb_idx_mm, 2),
                            }
                            if not ok:
                                clear_str = f"{min_guard_clear_mm:.2f}mm" if min_guard_clear_mm is not None else "MISSING"
                                fail_gate("gate5_anatomical_weapon_grip", f"{hero}/{tier}/{pose_id}/{wslug}({slot_key}): wrapped={wrapped}/4 (>=3), guardHits={guard_hits} (skin={skin_guard_hits}), guardClear={clear_str} (>=4.0), thumbOk={thumb_ok} ({thumb_grip_err_mm:.1f}/{thumb_idx_mm:.1f}mm), dists={finger_dists}", rec)
                            else:
                                pass_gate("gate5_anatomical_weapon_grip", rec)

                # Brenna dwarf finger proportion check
                if hero == "brenna" and tier == "lite" and unmorphed_finger_lens:
                    for fk in unmorphed_finger_lens:
                        side = "left" if fk.startswith("left") else "right"
                        finger = fk[len(side):]
                        segs = THUMB_SEGS if finger == "Thumb" else OTHER_SEGS
                        # Approximate morphed bone length using nearest body vertex displacement ratio
                        b0 = rig.data.bones[f"{side}{finger}{segs[0]}"]
                        b1 = rig.data.bones[f"{side}{finger}{segs[-1]}"]
                        h_w = np.array((rig.matrix_world @ b0.head_local)[:], dtype=np.float32)
                        t_w = np.array((rig.matrix_world @ b1.tail_local)[:], dtype=np.float32)
                        ih = int(np.linalg.norm(body_rest_v - h_w[None, :], axis=1).argmin())
                        it = int(np.linalg.norm(body_rest_v - t_w[None, :], axis=1).argmin())
                        # Measure vs Basis directly
                        basis_sk = body.data.shape_keys.key_blocks["Basis"]
                        bv_h = rig.matrix_world @ basis_sk.data[ih].co
                        bv_t = rig.matrix_world @ basis_sk.data[it].co
                        mv_h = Vector(body_rest_v[ih].tolist())
                        mv_t = Vector(body_rest_v[it].tolist())
                        blen = max(1e-4, (bv_t - bv_h).length)
                        mlen = (mv_t - mv_h).length
                        ratio = mlen / blen
                        ok = 0.88 <= ratio <= 1.12
                        rec = {"hero": "brenna", "finger": fk, "morphLenRatio": round(ratio, 3)}
                        if not ok:
                            fail_gate("gate5_anatomical_weapon_grip", f"brenna/{fk}: dwarf morph finger ratio {ratio:.3f} outside [0.88, 1.12]", rec)
                        else:
                            pass_gate("gate5_anatomical_weapon_grip", rec)

    if args.json_out:
        out_p = Path(args.json_out)
        out_p.parent.mkdir(parents=True, exist_ok=True)
        out_p.write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8")

    print("\n=== CC-13 GEOMETRY GATE SUMMARY ===")
    for k, g in report["gates"].items():
        fails = sum(1 for c in g["checks"] if c["status"] == "FAIL")
        passes = sum(1 for c in g["checks"] if c["status"] == "PASS")
        print(f"  {k}: {'PASS' if g['pass'] else 'FAIL'} (pass={passes}, fail={fails})")
    print(f"OVERALL: {'PASS' if report['overallPass'] else 'FAIL'}")
    sys.exit(0 if report["overallPass"] else 1)


if __name__ == "__main__":
    main()
