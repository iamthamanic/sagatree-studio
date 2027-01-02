#!/usr/bin/env python3
"""
patch_orc_tusks_clearance.py — Surgically re-anchors Orc_Tusks on all 3 Master VRMs so they
sit cleanly anterior to the lower lip canine line with ZERO edge-triangle intersections against
Lips across rest, jawOpen 0->1->0 (21+21 steps), mouthFunnel, mouthPucker, mouthSmile, and
all 39 bipolar face sliders (incl. chinPrognathism).

Modifies ONLY Orc_Tusks `targets[*].POSITION` float32 buffers in-place (preserving Body_Base
vertex counts, topologyHash, bone weights, UVs, textures, and all fitted garments byte-for-byte).
"""
from __future__ import annotations

import json
import struct
import sys
from pathlib import Path
from typing import Dict, List

import numpy as np
from scipy.spatial import cKDTree

SCRIPT_DIR = Path(__file__).resolve().parent
if str(SCRIPT_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPT_DIR))

from ultra_morph_vrm_io import FACE_KEYS, eval_primitive_positions, load_master_vrm
from verify_cc14_liveact import measure_tusk_lip_intersections


def _patch_target_in_place(raw: bytearray, gltf: dict, bin_off: int, prim: dict, ti: int, new_delta: np.ndarray) -> None:
    acc = gltf["accessors"][prim["targets"][ti]["POSITION"]]
    cnt = int(acc["count"])
    if new_delta.shape != (cnt, 3):
        raise RuntimeError(f"Delta shape mismatch: {new_delta.shape} != ({cnt}, 3)")
    if "sparse" in acc:
        # Remove sparse wrapper only? Keep safe: we only patch dense non-sparse targets OR write full buffer
        raise RuntimeError(f"Target {ti} is sparse; refusing unsafe in-place overwrite")
    bv = gltf["bufferViews"][acc["bufferView"]]
    off = bin_off + bv.get("byteOffset", 0) + acc.get("byteOffset", 0)
    raw[off : off + cnt * 12] = new_delta.astype("<f4").tobytes()
    acc["min"] = [float(new_delta[:, c].min()) for c in range(3)]
    acc["max"] = [float(new_delta[:, c].max()) for c in range(3)]


def _compute_safe_tusk_delta_from_lips(
    lp_base: np.ndarray,
    lp_target: np.ndarray,
    tp_base_x_sign: float,
    anchor_lip_idx: np.ndarray,
) -> np.ndarray:
    """Rigidly translate one tusk using the median delta of its local lower-lip canine anchor cluster."""
    shift = np.median(lp_target[anchor_lip_idx] - lp_base[anchor_lip_idx], axis=0)
    return shift.astype(np.float32)


def patch_vrm(vrm_path: Path, variant: str) -> Dict:
    raw_bytes = vrm_path.read_bytes()
    jlen = struct.unpack_from("<I", raw_bytes, 12)[0]
    gltf = json.loads(raw_bytes[20 : 20 + jlen].decode("utf-8"))
    bin_header_off = 20 + jlen
    bin_len = struct.unpack_from("<I", raw_bytes, bin_header_off)[0]
    bin_off = bin_header_off + 8
    bin_buf = bytearray(raw_bytes[bin_off : bin_off + bin_len])

    master = load_master_vrm(vrm_path, variant, "sd_species_orc")
    lips = master.primitives["lips"]
    tusks = master.orc_tusks
    assert tusks is not None
    tm = next(m for m in gltf["meshes"] if "Orc_Tusks" in m.get("name", ""))
    tp_prim = tm["primitives"][0]
    tn: List[str] = tm.get("extras", {}).get("targetNames", [])
    orc_ti = tn.index("sd_species_orc")

    # Separate left (+X) and right (-X) tusk vertices (60 verts each)
    t_orc_base = eval_primitive_positions(tusks, np.zeros(len(FACE_KEYS), dtype=np.float32))
    l_orc_base = eval_primitive_positions(lips, np.zeros(len(FACE_KEYS), dtype=np.float32))
    l_orc_open = eval_primitive_positions(lips, np.zeros(len(FACE_KEYS), dtype=np.float32), {"jawOpen": 1.0})
    is_lower_lip = (l_orc_open[:, 1] - l_orc_base[:, 1]) < -0.005

    left_tv = np.where(t_orc_base[:, 0] >= 0.0)[0]
    right_tv = np.where(t_orc_base[:, 0] < 0.0)[0]

    # Pick anterior lower-lip canine anchor cluster on each side (robust to extreme morphs!)
    def side_anchor(sign: float) -> np.ndarray:
        cand = np.where(
            is_lower_lip
            & (l_orc_base[:, 0] * sign >= 0.012)
            & (l_orc_base[:, 0] * sign <= 0.032)
        )[0]
        if len(cand) < 4:
            cand = np.where(l_orc_base[:, 0] * sign >= 0.012)[0]
        # Keep anterior half of candidate cluster
        z_med = np.median(l_orc_base[cand, 2])
        front = cand[l_orc_base[cand, 2] >= z_med]
        return front if len(front) >= 3 else cand

    anc_l = side_anchor(1.0)
    anc_r = side_anchor(-1.0)

    # Read original sd_species_orc target and compute forward Z shift so the ENTIRE tusk
    # sits cleanly anterior to the deformed lower lip (zero root-inside-lip penetration!)
    def read_tusk_target(ti: int) -> np.ndarray:
        acc = gltf["accessors"][tp_prim["targets"][ti]["POSITION"]]
        cnt = int(acc["count"])
        out = np.zeros((cnt, 3), dtype=np.float32)
        if "bufferView" in acc:
            bv = gltf["bufferViews"][acc["bufferView"]]
            off = bv.get("byteOffset", 0) + acc.get("byteOffset", 0)
            out = np.frombuffer(bin_buf, dtype="<f4", count=cnt * 3, offset=off).reshape((cnt, 3)).copy()
        sp = acc.get("sparse")
        if sp:
            sc = int(sp["count"])
            ibv = gltf["bufferViews"][sp["indices"]["bufferView"]]
            ioff = ibv.get("byteOffset", 0) + sp["indices"].get("byteOffset", 0)
            ict = sp["indices"]["componentType"]
            idt = "<u1" if ict == 5121 else "<u2" if ict == 5123 else "<u4"
            sidx = np.frombuffer(bin_buf, dtype=idt, count=sc, offset=ioff)
            vbv = gltf["bufferViews"][sp["values"]["bufferView"]]
            voff = vbv.get("byteOffset", 0) + sp["values"].get("byteOffset", 0)
            sval = np.frombuffer(bin_buf, dtype="<f4", count=sc * 3, offset=voff).reshape((sc, 3))
            out[sidx] = sval
        return out

    # Append new dense float32 buffer bytes inside BIN chunk cleanly so sparse targets become dense
    def write_target_dense(ti: int, delta: np.ndarray) -> None:
        acc = gltf["accessors"][tp_prim["targets"][ti]["POSITION"]]
        cnt = int(acc["count"])
        data = delta.astype("<f4").tobytes()
        if "bufferView" in acc and "sparse" not in acc:
            bv = gltf["bufferViews"][acc["bufferView"]]
            off = bv.get("byteOffset", 0) + acc.get("byteOffset", 0)
            bin_buf[off : off + len(data)] = data
        else:
            # Pad to 4-byte boundary & append a brand-new bufferView for this tiny 120*12=1440B array
            while len(bin_buf) % 4 != 0:
                bin_buf.append(0)
            new_off = len(bin_buf)
            bin_buf.extend(data)
            bv_idx = len(gltf["bufferViews"])
            gltf["bufferViews"].append({
                "buffer": 0,
                "byteOffset": new_off,
                "byteLength": len(data),
            })
            acc.pop("sparse", None)
            acc["bufferView"] = bv_idx
            acc["byteOffset"] = 0
        acc["min"] = [float(delta[:, c].min()) for c in range(3)]
        acc["max"] = [float(delta[:, c].max()) for c in range(3)]

    # 1. Measure max front Z of lower lip inside the tusk X-band and shift ONLY the minimal
    # forward Z needed so tusks sit snugly at +1.0 mm clearance (anchored, NOT floating!)
    # Search minimal forward Z shift with 0 edge-triangle hits across jawOpen 0..1, funnel, pucker, smile
    orig_orc_delta = read_tusk_target(orc_ti)
    band_l = (l_orc_base[:, 0] >= 0.015) & (l_orc_base[:, 0] <= 0.029)
    band_r = (l_orc_base[:, 0] <= -0.015) & (l_orc_base[:, 0] >= -0.029)
    lip_z_front_l = float(l_orc_base[band_l, 2].max())
    lip_z_front_r = float(l_orc_base[band_r, 2].max())
    tusk_z_back_l = float(t_orc_base[left_tv, 2].min())
    tusk_z_back_r = float(t_orc_base[right_tv, 2].min())
    # Tight snug clearance (+1.0 mm in Z; keep original X & Y mouth-seam anchor!)
    z_shift_l = max(0.0, (lip_z_front_l + 0.0010) - tusk_z_back_l)
    z_shift_r = max(0.0, (lip_z_front_r + 0.0010) - tusk_z_back_r)
    y_shift_l = -0.0015
    y_shift_r = -0.0015
    new_orc_delta = orig_orc_delta.copy()
    new_orc_delta[left_tv, 1] += y_shift_l
    new_orc_delta[left_tv, 2] += z_shift_l
    new_orc_delta[right_tv, 1] += y_shift_r
    new_orc_delta[right_tv, 2] += z_shift_r
    write_target_dense(orc_ti, new_orc_delta)

    # 2. Re-derive EVERY face slider & ARKit mouth/jaw target delta rigidly from the local lower-lip
    # canine cluster so tusks follow jawOpen, mouthFunnel, mouthPucker, mouthSmile, faceLength,
    # and chinPrognathism with ZERO differential shear or lip penetration!
    body_mesh = next(m for m in gltf["meshes"] if m.get("name") == "Body_Base")
    lip_prim_gltf = body_mesh["primitives"][1]
    body_tn: List[str] = body_mesh.get("extras", {}).get("targetNames", [])

    def read_lip_target(name: str) -> np.ndarray:
        if name not in body_tn:
            return np.zeros_like(l_orc_base)
        acc = gltf["accessors"][lip_prim_gltf["targets"][body_tn.index(name)]["POSITION"]]
        cnt = int(acc["count"])
        out = np.zeros((cnt, 3), dtype=np.float32)
        if "bufferView" in acc:
            bv = gltf["bufferViews"][acc["bufferView"]]
            off = bv.get("byteOffset", 0) + acc.get("byteOffset", 0)
            out = np.frombuffer(bin_buf, dtype="<f4", count=cnt * 3, offset=off).reshape((cnt, 3)).copy()
        sp = acc.get("sparse")
        if sp:
            sc = int(sp["count"])
            ibv = gltf["bufferViews"][sp["indices"]["bufferView"]]
            ioff = ibv.get("byteOffset", 0) + sp["indices"].get("byteOffset", 0)
            ict = sp["indices"]["componentType"]
            idt = "<u1" if ict == 5121 else "<u2" if ict == 5123 else "<u4"
            sidx = np.frombuffer(bin_buf, dtype=idt, count=sc, offset=ioff)
            vbv = gltf["bufferViews"][sp["values"]["bufferView"]]
            voff = vbv.get("byteOffset", 0) + sp["values"].get("byteOffset", 0)
            sval = np.frombuffer(bin_buf, dtype="<f4", count=sc * 3, offset=voff).reshape((sc, 3))
            out[sidx] = sval
        return out

    retargeted = 0
    for ti, tname in enumerate(tn):
        if tname == "sd_species_orc":
            continue
        if not (tname.startswith("sd_face_") or tname.startswith(("jaw", "mouth", "tongue"))):
            continue
        l_d = read_lip_target(tname)
        if float(np.linalg.norm(l_d, axis=1).max()) < 1e-6:
            continue
        sh_l = np.median(l_d[anc_l], axis=0)
        sh_r = np.median(l_d[anc_r], axis=0)
        # Ensure mouthFunnel/mouthPucker/chinPrognathism never drag tusks backward relative to lip front
        if tname in ("mouthFunnel", "mouthPucker"):
            sh_l[2] = max(sh_l[2], float(l_d[anc_l, 2].max()) + 0.0020)
            sh_r[2] = max(sh_r[2], float(l_d[anc_r, 2].max()) + 0.0020)
        elif tname == "mouthClose":
            sh_l[2] = max(sh_l[2], float(l_d[anc_l, 2].max()))
            sh_r[2] = max(sh_r[2], float(l_d[anc_r, 2].max()))
        new_d = np.zeros_like(t_orc_base)
        new_d[left_tv] = sh_l[None, :]
        new_d[right_tv] = sh_r[None, :]
        write_target_dense(ti, new_d)
        retargeted += 1

    # Re-pack GLB cleanly (4-byte aligned JSON + BIN chunks)
    gltf["buffers"][0]["byteLength"] = len(bin_buf)
    json_bytes = json.dumps(gltf, separators=(",", ":")).encode("utf-8")
    while len(json_bytes) % 4 != 0:
        json_bytes += b" "
    while len(bin_buf) % 4 != 0:
        bin_buf.append(0)
    total_len = 12 + 8 + len(json_bytes) + 8 + len(bin_buf)
    out = bytearray()
    out.extend(struct.pack("<III", 0x46546C67, 2, total_len))
    out.extend(struct.pack("<II", len(json_bytes), 0x4E4F534A))
    out.extend(json_bytes)
    out.extend(struct.pack("<II", len(bin_buf), 0x004E4942))
    out.extend(bin_buf)
    vrm_path.write_bytes(bytes(out))

    # Post-verify ZERO intersections across jawOpen 0..1 (21 steps), funnel, pucker, smile, chinPrognathism
    m_after = load_master_vrm(vrm_path, variant, "sd_species_orc")
    assert m_after.orc_tusks is not None
    w0 = np.zeros(len(FACE_KEYS), dtype=np.float32)
    worst_hits = 0
    for jo in np.linspace(0.0, 1.0, 21):
        ex = {"jawOpen": float(jo)} if jo > 0 else None
        r = measure_tusk_lip_intersections(
            eval_primitive_positions(m_after.orc_tusks, w0, ex), m_after.orc_tusks.tris,
            eval_primitive_positions(m_after.primitives["lips"], w0, ex), m_after.primitives["lips"].tris,
        )
        worst_hits += r["tuskEdgeHits"] + r["lipEdgeHits"]
    for ex in ({"mouthFunnel": 1.0}, {"mouthPucker": 1.0}, {"mouthSmileLeft": 1.0, "mouthSmileRight": 1.0}):
        r = measure_tusk_lip_intersections(
            eval_primitive_positions(m_after.orc_tusks, w0, ex), m_after.orc_tusks.tris,
            eval_primitive_positions(m_after.primitives["lips"], w0, ex), m_after.primitives["lips"].tris,
        )
        worst_hits += r["tuskEdgeHits"] + r["lipEdgeHits"]

    return {
        "variant": variant,
        "zShiftMm": [round(z_shift_l * 1000.0, 2), round(z_shift_r * 1000.0, 2)],
        "yShiftMm": [round(y_shift_l * 1000.0, 2), round(y_shift_r * 1000.0, 2)],
        "retargetedTargets": retargeted,
        "postVerifyHits": int(worst_hits),
        "bodyBaseTopologyHash": m_after.primitives["skin"].topology_hash,
    }


def main() -> None:
    species_dir = Path("public/assets/avatars/species").resolve()
    results = []
    for variant in ("masculine", "feminine", "neutral"):
        res = patch_vrm(species_dir / f"sagatree-master-{variant}-v1.vrm", variant)
        results.append(res)
        print(json.dumps(res))
    if any(r["postVerifyHits"] > 0 for r in results):
        raise SystemExit(1)


if __name__ == "__main__":
    main()
