#!/usr/bin/env python3
"""
ultra_morph_vrm_io.py — glTF/VRM reader, topology hash, and fold/flip helpers for CC-14.
Reads exact Master VRM primitives (all 8 Body_Base primitives + Orc_Tusks), all 78 bipolar
face shape keys (39 sliders), species shape keys, and all 52 ARKit expression targets.
"""
from __future__ import annotations

import json
import struct
from dataclasses import dataclass
from pathlib import Path
from typing import Dict, List, Optional, Tuple

import numpy as np

MASTER_VERSION = "cc01-master1"

FACE_KEYS: List[str] = [
    "faceWidth", "faceLength", "jawWidth", "chin", "cheekbones",
    "noseWidth", "noseLength", "eyeSize", "eyeSpacing", "eyeAngle",
    "mouthWidth", "lipFullness", "earSize", "headDepth", "foreheadHeight",
    "foreheadSlope", "browHeight", "browAngle", "eyeDepth", "eyeHeight",
    "upperEyelid", "eyeShape", "noseBridge", "noseHump", "noseTipAngle",
    "noseTipDepth", "nostrilWidth", "upperLipSize", "lowerLipSize", "mouthHeight",
    "mouthCorners", "mouthDepth", "cheekFullness", "jawHeight", "chinPrognathism",
    "earPoint", "earFlare", "earHeight", "earLobe",
]

# Indices inside Body_Base primitives (identical across feminine, masculine, neutral)
PRIM_INDEX_MAP: Dict[str, int] = {
    "skin": 0,
    "lips": 1,
    "nails": 2,
    "eyeLeft": 3,
    "eyeRight": 4,
    "teeth": 5,
    "tongue": 6,
    "eyelashes": 7,
}

ARKIT_52_NAMES: List[str] = [
    "browDownLeft", "browDownRight", "browInnerUp", "browOuterUpLeft", "browOuterUpRight",
    "cheekPuff", "cheekSquintLeft", "cheekSquintRight",
    "eyeBlinkLeft", "eyeBlinkRight", "eyeLookDownLeft", "eyeLookDownRight",
    "eyeLookInLeft", "eyeLookInRight", "eyeLookOutLeft", "eyeLookOutRight",
    "eyeLookUpLeft", "eyeLookUpRight", "eyeSquintLeft", "eyeSquintRight",
    "eyeWideLeft", "eyeWideRight",
    "jawForward", "jawLeft", "jawOpen", "jawRight",
    "mouthClose", "mouthDimpleLeft", "mouthDimpleRight",
    "mouthFrownLeft", "mouthFrownRight", "mouthFunnel", "mouthLeft",
    "mouthLowerDownLeft", "mouthLowerDownRight", "mouthPressLeft", "mouthPressRight",
    "mouthPucker", "mouthRight", "mouthRollLower", "mouthRollUpper",
    "mouthShrugLower", "mouthShrugUpper", "mouthSmileLeft", "mouthSmileRight",
    "mouthStretchLeft", "mouthStretchRight", "mouthUpperUpLeft", "mouthUpperUpRight",
    "noseSneerLeft", "noseSneerRight", "tongueOut",
]


@dataclass
class PrimitiveMorphData:
    name: str
    base_pos: np.ndarray        # (V, 3) float32 glTF Y-up
    base_uv: Optional[np.ndarray]  # (V, 2) float32 glTF UV (flipY=false)
    tris: np.ndarray            # (F, 3) uint32
    pos_deltas: np.ndarray      # (39, V, 3) float32 positive slider deltas
    neg_deltas: np.ndarray      # (39, V, 3) float32 negative slider deltas
    arkit_deltas: Dict[str, np.ndarray]  # name -> (V, 3) float32
    species_delta: np.ndarray   # (V, 3) float32
    topology_hash: str


@dataclass
class MasterVrmData:
    variant: str
    species_key: Optional[str]
    target_names: List[str]
    primitives: Dict[str, PrimitiveMorphData]
    orc_tusks: Optional[PrimitiveMorphData]
    head_bone_world: np.ndarray
    left_eye_bone_world: np.ndarray
    right_eye_bone_world: np.ndarray


def compute_topology_hash(vertex_count: int, indices_flat: np.ndarray) -> str:
    """
    Deterministic dual-32-bit hash matching TypeScript `computeMeshTopologyHash` bit-for-bit.
    Returns 16 lowercase hex chars without BigInt or async crypto.
    """
    h1 = 0x811C9DC5
    h2 = 0x9E3779B9
    mask = 0xFFFFFFFF
    fnv_prime = 0x01000193
    c_mix = 0x9E3779B9

    def mix(val: int) -> None:
        nonlocal h1, h2
        u = val & mask
        h1 = ((h1 ^ u) * fnv_prime) & mask
        h2 = (((h2 * 33) & mask) ^ ((u + c_mix) & mask)) & mask

    flat = np.asarray(indices_flat, dtype=np.uint32).ravel()
    mix(int(vertex_count))
    mix(int(len(flat)))
    for v in flat.tolist():
        mix(v)
    return f"{h1:08x}{h2:08x}"


def _read_glb(path: Path) -> Tuple[dict, bytes, int]:
    raw = path.read_bytes()
    jlen = struct.unpack_from("<I", raw, 12)[0]
    gltf = json.loads(raw[20 : 20 + jlen].decode("utf-8"))
    bin_off = 20 + jlen + 8
    return gltf, raw, bin_off


def _read_accessor(gltf: dict, raw: bytes, bin_off: int, idx: int, comps: int) -> np.ndarray:
    acc = gltf["accessors"][idx]
    cnt = int(acc["count"])
    if "bufferView" in acc:
        bv = gltf["bufferViews"][acc["bufferView"]]
        off = bin_off + bv.get("byteOffset", 0) + acc.get("byteOffset", 0)
        out = np.frombuffer(raw, dtype="<f4", count=cnt * comps, offset=off).reshape((cnt, comps)).copy()
    else:
        out = np.zeros((cnt, comps), dtype=np.float32)
    sp = acc.get("sparse")
    if sp:
        scnt = int(sp["count"])
        idx_bv = gltf["bufferViews"][sp["indices"]["bufferView"]]
        idx_off = bin_off + idx_bv.get("byteOffset", 0) + sp["indices"].get("byteOffset", 0)
        ict = sp["indices"]["componentType"]
        idtype = "<u1" if ict == 5121 else "<u2" if ict == 5123 else "<u4"
        s_idx = np.frombuffer(raw, dtype=idtype, count=scnt, offset=idx_off)
        val_bv = gltf["bufferViews"][sp["values"]["bufferView"]]
        val_off = bin_off + val_bv.get("byteOffset", 0) + sp["values"].get("byteOffset", 0)
        s_val = np.frombuffer(raw, dtype="<f4", count=scnt * comps, offset=val_off).reshape((scnt, comps))
        out[s_idx] = s_val
    return out


def _read_indices(gltf: dict, raw: bytes, bin_off: int, idx: int) -> np.ndarray:
    acc = gltf["accessors"][idx]
    bv = gltf["bufferViews"][acc["bufferView"]]
    off = bin_off + bv.get("byteOffset", 0) + acc.get("byteOffset", 0)
    ct = acc["componentType"]
    dtype = "<u1" if ct == 5121 else "<u2" if ct == 5123 else "<u4"
    return np.frombuffer(raw, dtype=dtype, count=int(acc["count"]), offset=off).astype(np.uint32).copy()


def _node_world_positions(gltf: dict) -> Dict[int, np.ndarray]:
    nodes = gltf.get("nodes", [])
    parents: Dict[int, int] = {}
    for pi, n in enumerate(nodes):
        for ci in n.get("children", []):
            parents[ci] = pi

    def local_mat(ni: int) -> np.ndarray:
        n = nodes[ni]
        if "matrix" in n:
            return np.array(n["matrix"], dtype=np.float64).reshape((4, 4), order="F")
        m = np.eye(4, dtype=np.float64)
        s = n.get("scale", [1.0, 1.0, 1.0])
        r = n.get("rotation", [0.0, 0.0, 0.0, 1.0])  # x, y, z, w
        t = n.get("translation", [0.0, 0.0, 0.0])
        x, y, z, w = r
        rot = np.array([
            [1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)],
            [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)],
            [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)],
        ], dtype=np.float64)
        m[:3, :3] = rot * np.array(s, dtype=np.float64)[None, :]
        m[:3, 3] = np.array(t, dtype=np.float64)
        return m

    cache: Dict[int, np.ndarray] = {}

    def world_mat(ni: int) -> np.ndarray:
        if ni in cache:
            return cache[ni]
        lm = local_mat(ni)
        wm = (world_mat(parents[ni]) @ lm) if ni in parents else lm
        cache[ni] = wm
        return wm

    return {i: world_mat(i)[:3, 3].astype(np.float32) for i in range(len(nodes))}


def _build_primitive_data(
    name: str,
    gltf: dict,
    raw: bytes,
    bin_off: int,
    prim: dict,
    target_names: List[str],
    species_key: Optional[str],
) -> PrimitiveMorphData:
    base_pos = _read_accessor(gltf, raw, bin_off, prim["attributes"]["POSITION"], 3)
    base_uv = (
        _read_accessor(gltf, raw, bin_off, prim["attributes"]["TEXCOORD_0"], 2)
        if "TEXCOORD_0" in prim["attributes"]
        else None
    )
    idx_flat = _read_indices(gltf, raw, bin_off, prim["indices"])
    tris = idx_flat.reshape((-1, 3))
    topo_hash = compute_topology_hash(len(base_pos), idx_flat)

    targets = prim.get("targets", [])
    species_delta = np.zeros_like(base_pos)
    if species_key and species_key in target_names:
        ti = target_names.index(species_key)
        species_delta = _read_accessor(gltf, raw, bin_off, targets[ti]["POSITION"], 3)

    pos_list: List[np.ndarray] = []
    neg_list: List[np.ndarray] = []
    for k in FACE_KEYS:
        pn = f"sd_face_{k}"
        nn = f"sd_face_{k}_neg"
        p_d = (
            _read_accessor(gltf, raw, bin_off, targets[target_names.index(pn)]["POSITION"], 3)
            if pn in target_names
            else np.zeros_like(base_pos)
        )
        n_d = (
            _read_accessor(gltf, raw, bin_off, targets[target_names.index(nn)]["POSITION"], 3)
            if nn in target_names
            else np.zeros_like(base_pos)
        )
        pos_list.append(p_d)
        neg_list.append(n_d)

    arkit: Dict[str, np.ndarray] = {}
    for an in ARKIT_52_NAMES:
        if an in target_names:
            d = _read_accessor(gltf, raw, bin_off, targets[target_names.index(an)]["POSITION"], 3)
            if np.linalg.norm(d, axis=1).max() > 1e-6:
                arkit[an] = d

    return PrimitiveMorphData(
        name=name,
        base_pos=base_pos,
        base_uv=base_uv,
        tris=tris,
        pos_deltas=np.stack(pos_list, axis=0),
        neg_deltas=np.stack(neg_list, axis=0),
        arkit_deltas=arkit,
        species_delta=species_delta,
        topology_hash=topo_hash,
    )


def load_master_vrm(vrm_path: Path, variant: str, species_key: Optional[str]) -> MasterVrmData:
    gltf, raw, bin_off = _read_glb(vrm_path)
    body_mesh = next(m for m in gltf["meshes"] if "Body_Base" in m.get("name", ""))
    target_names = list(body_mesh.get("extras", {}).get("targetNames", []))
    primitives: Dict[str, PrimitiveMorphData] = {}
    for pname, pi in PRIM_INDEX_MAP.items():
        if pi < len(body_mesh["primitives"]):
            primitives[pname] = _build_primitive_data(
                pname, gltf, raw, bin_off, body_mesh["primitives"][pi], target_names, species_key
            )

    tusk_mesh = next((m for m in gltf["meshes"] if "Orc_Tusks" in m.get("name", "")), None)
    orc_tusks: Optional[PrimitiveMorphData] = None
    if tusk_mesh and tusk_mesh["primitives"]:
        t_names = list(tusk_mesh.get("extras", {}).get("targetNames", target_names))
        orc_tusks = _build_primitive_data(
            "orcTusks", gltf, raw, bin_off, tusk_mesh["primitives"][0], t_names, species_key
        )

    wpos = _node_world_positions(gltf)
    hum = gltf.get("extensions", {}).get("VRMC_vrm", {}).get("humanoid", {}).get("humanBones", {})
    head_bone = wpos[hum["head"]["node"]] if "head" in hum else np.array([0.0, 1.6, 0.0], dtype=np.float32)
    le_bone = wpos[hum["leftEye"]["node"]] if "leftEye" in hum else head_bone + np.array([0.03, 0.035, 0.08], dtype=np.float32)
    re_bone = wpos[hum["rightEye"]["node"]] if "rightEye" in hum else head_bone + np.array([-0.03, 0.035, 0.08], dtype=np.float32)

    return MasterVrmData(
        variant=variant,
        species_key=species_key,
        target_names=target_names,
        primitives=primitives,
        orc_tusks=orc_tusks,
        head_bone_world=head_bone,
        left_eye_bone_world=le_bone,
        right_eye_bone_world=re_bone,
    )


def eval_primitive_positions(
    prim: PrimitiveMorphData,
    weights: np.ndarray,
    extra_arkit: Optional[Dict[str, float]] = None,
) -> np.ndarray:
    """Evaluate V_master(species, w) [+ optional ARKit expression weights] in glTF Y-up."""
    w = np.asarray(weights, dtype=np.float32)
    wp = np.maximum(w, 0.0)[:, None, None]
    wn = np.maximum(-w, 0.0)[:, None, None]
    pos = prim.base_pos + prim.species_delta + (wp * prim.pos_deltas + wn * prim.neg_deltas).sum(axis=0)
    if extra_arkit:
        for name, val in extra_arkit.items():
            if val != 0.0 and name in prim.arkit_deltas:
                pos = pos + float(val) * prim.arkit_deltas[name]
    return pos.astype(np.float32)


def build_combined_head_mesh(
    master: MasterVrmData,
    weights: np.ndarray,
    include_names: Tuple[str, ...] = ("skin", "lips", "eyeLeft", "eyeRight", "teeth", "eyelashes"),
) -> Tuple[np.ndarray, np.ndarray, np.ndarray]:
    """
    Combine Skin + Lips + Eyes + Teeth + Eyelashes so MediaPipe renders and raycasts
    never shoot through open mouth/eye sockets onto the back of the neck.
    Returns (verts, tris, skin_vert_count).
    """
    verts_list: List[np.ndarray] = []
    tris_list: List[np.ndarray] = []
    v_offset = 0
    skin_vcount = 0
    for name in include_names:
        prim = master.primitives.get(name)
        if prim is None:
            continue
        p = eval_primitive_positions(prim, weights)
        if name == "skin":
            skin_vcount = len(p)
        verts_list.append(p)
        tris_list.append(prim.tris + v_offset)
        v_offset += len(p)
    return (
        np.concatenate(verts_list, axis=0).astype(np.float32),
        np.concatenate(tris_list, axis=0).astype(np.int32),
        skin_vcount,
    )


def compute_triangle_normals(verts: np.ndarray, tris: np.ndarray) -> np.ndarray:
    v0 = verts[tris[:, 0]]
    v1 = verts[tris[:, 1]]
    v2 = verts[tris[:, 2]]
    n = np.cross(v1 - v0, v2 - v0)
    ln = np.linalg.norm(n, axis=1, keepdims=True)
    return n / np.maximum(1e-12, ln)


def count_flipped_triangles(
    ref_verts: np.ndarray,
    deformed_verts: np.ndarray,
    tris: np.ndarray,
    min_area: float = 1e-10,
) -> Tuple[int, np.ndarray]:
    """Count triangles whose normal flips past 90 deg (dot <= 0) relative to ref_verts."""
    r0, r1, r2 = ref_verts[tris[:, 0]], ref_verts[tris[:, 1]], ref_verts[tris[:, 2]]
    d0, d1, d2 = deformed_verts[tris[:, 0]], deformed_verts[tris[:, 1]], deformed_verts[tris[:, 2]]
    rn = np.cross(r1 - r0, r2 - r0)
    dn = np.cross(d1 - d0, d2 - d0)
    r_area = np.linalg.norm(rn, axis=1)
    d_area = np.linalg.norm(dn, axis=1)
    valid = (r_area > min_area) & (d_area > min_area)
    dots = np.sum(rn * dn, axis=1)
    flipped_mask = valid & (dots <= 0.0)
    return int(flipped_mask.sum()), np.where(flipped_mask)[0]


def sparse_delta_tuples(
    delta_arr: np.ndarray,
    eps_m: float = 0.00005,
    decimals: int = 5,
    max_mag_m: float = 0.035,
) -> List[float]:
    """Encode a (V, 3) delta array as flat `[idx, dx, dy, dz, ...]` rounded sparse tuples."""
    mags = np.linalg.norm(delta_arr, axis=1)
    active = np.where(mags > eps_m)[0]
    out: List[float] = []
    for vi in active.tolist():
        dx, dy, dz = float(delta_arr[vi, 0]), float(delta_arr[vi, 1]), float(delta_arr[vi, 2])
        mag = float(mags[vi])
        if mag > max_mag_m:
            scale = max_mag_m / mag
            dx *= scale
            dy *= scale
            dz *= scale
        out.extend([vi, round(dx, decimals), round(dy, decimals), round(dz, decimals)])
    return out
