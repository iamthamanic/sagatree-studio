#!/usr/bin/env python3
"""
bake_hero_face.py — CC-11 Real Delighted Face-Albedo & Geometry-Delta Baker.
Replaces the empty transparent 2,012 B face-albedo WebP from CC-10A/CC-10B.

Extracts a clean `<= 10 mm` face geometry delta JSON AND a delighted feathered `1024×1024`
RGBA face albedo WebP (`<slug>-face-albedo.webp`) onto `Body_Base` Skin UV space.
Enforces a fail-closed luminance / variance / byte-size / zero-black-blotch quality gate.

Usage:
  /Applications/Blender.app/Contents/MacOS/Blender --background --python \
    scripts/blender/bake_hero_face.py -- \
    --heroes mira,oren \
    --out-dir public/assets/avatars/species/hero-faces
"""
from __future__ import annotations

import argparse
import json
import math
import os
import struct
import subprocess
import sys
import tempfile
from pathlib import Path
from typing import Dict, List, Optional, Tuple

import bmesh
import bpy
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree
from mathutils.kdtree import KDTree

PROOF_DIR = Path(
    os.environ.get(
        "SAGATREE_MESHY_PROOF_DIR",
        "/Users/halteverbotsocialmacpro/.gemini/antigravity/brain/"
        "c014bff3-c177-49c7-b3e8-08de1e4bb9e9/scratch/meshy-proof",
    )
)

HERO_FACE_CFGS: Dict[str, Dict] = {
    "mira": {
        "slug": "mira-kelisan",
        "variant": "feminine",
        "glb": PROOF_DIR / "mira-kelisan-meshy75.glb",
        "species_key": "sd_species_elf",
        "target_height": 1.5519,
    },
    "oren": {
        "slug": "oren-vandark",
        "variant": "masculine",
        "glb": PROOF_DIR / "oren-vandark-meshy75.glb",
        "species_key": None,
        "target_height": 1.7714,
    },
    "brenna": {
        "slug": "brenna-steelsong",
        "variant": "feminine",
        "glb": PROOF_DIR / "brenna-steelsong-meshy75.glb",
        "species_key": "sd_species_dwarf",
        "target_height": 1.5519,
    },
    "selino": {
        "slug": "selino-drae",
        "variant": "masculine",
        "glb": PROOF_DIR / "selino-drae-meshy75.glb",
        "species_key": "sd_species_orc",
        "target_height": 1.7714,
    },
}


def parse_args() -> argparse.Namespace:
    argv = sys.argv
    argv = argv[argv.index("--") + 1 :] if "--" in argv else []
    p = argparse.ArgumentParser()
    p.add_argument("--heroes", default="mira,oren")
    p.add_argument("--species-dir", default="public/assets/avatars/species")
    p.add_argument("--out-dir", default="public/assets/avatars/species/hero-faces")
    p.add_argument("--max-delta-m", type=float, default=0.010)
    return p.parse_args(argv)


def img_to_np(img: bpy.types.Image) -> np.ndarray:
    w, h = img.size[0], img.size[1]
    buf = np.empty(w * h * 4, dtype=np.float32)
    img.pixels.foreach_get(buf)
    return buf.reshape((h, w, 4))[::-1].copy()


def sample_bilinear(arr: np.ndarray, u: float, v: float) -> np.ndarray:
    h, w = arr.shape[:2]
    x = (u % 1.0) * (w - 1)
    y = (1.0 - (v % 1.0)) * (h - 1)
    x0 = int(math.floor(x))
    y0 = int(math.floor(y))
    x1 = min(w - 1, x0 + 1)
    y1 = min(h - 1, y0 + 1)
    fx = x - x0
    fy = y - y0
    top = arr[y0, x0] * (1 - fx) + arr[y0, x1] * fx
    bot = arr[y1, x0] * (1 - fx) + arr[y1, x1] * fx
    return top * (1 - fy) + bot * fy


def barycentric(p: Vector, a: Vector, b: Vector, c: Vector) -> Tuple[float, float, float]:
    v0 = b - a
    v1 = c - a
    v2 = p - a
    d00 = v0.dot(v0)
    d01 = v0.dot(v1)
    d11 = v1.dot(v1)
    d20 = v2.dot(v0)
    d21 = v2.dot(v1)
    denom = d00 * d11 - d01 * d01
    if abs(denom) < 1e-12:
        return (1.0 / 3.0, 1.0 / 3.0, 1.0 / 3.0)
    v = (d11 * d20 - d01 * d21) / denom
    w = (d00 * d21 - d01 * d20) / denom
    u = 1.0 - v - w
    return (u, v, w)


def read_vrm_skin_primitive(vrm_path: Path, species_key: Optional[str]) -> Tuple[np.ndarray, np.ndarray]:
    raw = vrm_path.read_bytes()
    jlen = struct.unpack_from("<I", raw, 12)[0]
    gltf = json.loads(raw[20 : 20 + jlen].decode("utf-8"))
    bin_off = 20 + jlen + 8
    mesh = next(m for m in gltf["meshes"] if "Body_Base" in m.get("name", ""))
    prim = mesh["primitives"][0]

    def read_acc(idx: int, comps: int) -> np.ndarray:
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

    pos = read_acc(prim["attributes"]["POSITION"], 3)
    if species_key and prim.get("targets"):
        names = mesh.get("extras", {}).get("targetNames", [])
        if species_key in names:
            ti = names.index(species_key)
            pos = pos + read_acc(prim["targets"][ti]["POSITION"], 3)
    # glTF Y-up (x, y, z) -> Blender Z-up (x, -z, y)
    pos_zup = np.column_stack([pos[:, 0], -pos[:, 2], pos[:, 1]]).astype(np.float32)

    idx_acc = gltf["accessors"][prim["indices"]]
    idx_bv = gltf["bufferViews"][idx_acc["bufferView"]]
    idx_off = bin_off + idx_bv.get("byteOffset", 0) + idx_acc.get("byteOffset", 0)
    dtype = "<u2" if idx_acc["componentType"] == 5123 else "<u4"
    tris = np.frombuffer(raw, dtype=dtype, count=int(idx_acc["count"]), offset=idx_off).reshape((-1, 3)).copy()
    return pos_zup, tris


def save_rgba_png(rgba: np.ndarray, out_path: Path) -> None:
    h, w = rgba.shape[:2]
    img = bpy.data.images.new(out_path.name, width=w, height=h, alpha=True)
    try:
        img.colorspace_settings.name = "sRGB"
        img.pixels.foreach_set(rgba[::-1].ravel())
        img.filepath_raw = str(out_path)
        img.file_format = "PNG"
        img.save()
    finally:
        if img.name in bpy.data.images:
            bpy.data.images.remove(img)


def find_base_image(obj: bpy.types.Object) -> bpy.types.Image:
    mat = obj.data.materials[0]
    bsdf = next(n for n in mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    visited = set()
    queue = [bsdf.inputs["Base Color"].links[0].from_node]
    while queue:
        node = queue.pop(0)
        if node in visited:
            continue
        visited.add(node)
        if node.type == "TEX_IMAGE" and node.image is not None:
            return node.image
        for inp in node.inputs:
            if inp.is_linked:
                queue.append(inp.links[0].from_node)
    raise RuntimeError(f"No Base Color texture on {obj.name}")


def bake_one_hero(slug_key: str, species_dir: Path, out_dir: Path, max_delta_m: float) -> None:
    cfg = HERO_FACE_CFGS[slug_key]
    print(f"\n=== [bake_hero_face] {cfg['slug']} ({cfg['variant']}) ===")
    bpy.ops.wm.read_factory_settings(use_empty=True)
    vrm_path = species_dir / f"sagatree-master-{cfg['variant']}-v1.vrm"
    bpy.ops.import_scene.gltf(filepath=str(vrm_path))
    exclude = set(bpy.data.objects)
    body_obj = next(o for o in exclude if o.type == "MESH" and "Body_Base" in o.name)
    rig_obj = next(o for o in exclude if o.type == "ARMATURE")
    vrm_pos, _ = read_vrm_skin_primitive(vrm_path, cfg["species_key"])

    head_b = rig_obj.data.bones["head"]
    eye_l_b = rig_obj.data.bones["leftEye"]
    head_z = (rig_obj.matrix_world @ head_b.head_local).z
    eye_pos = rig_obj.matrix_world @ eye_l_b.head_local
    eye_z, eye_y, eye_sep = eye_pos.z, eye_pos.y, abs(eye_pos.x)

    # Import full-body Meshy proof GLB as pure face reference
    bpy.ops.import_scene.gltf(filepath=str(cfg["glb"]))
    m_obj = max(
        (o for o in bpy.data.objects if o.type == "MESH" and o not in exclude),
        key=lambda o: len(o.data.vertices),
    )
    bpy.ops.object.select_all(action="DESELECT")
    m_obj.select_set(True)
    bpy.context.view_layer.objects.active = m_obj
    bpy.ops.object.parent_clear(type="CLEAR_KEEP_TRANSFORM")
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)

    base_np = img_to_np(find_base_image(m_obj))[:, :, :3]
    # Scale & align Meshy body to Master height so head aligns directly
    m_co = np.array([v.co[:] for v in m_obj.data.vertices], dtype=np.float32)
    m_zmin, m_zmax = float(m_co[:, 2].min()), float(m_co[:, 2].max())
    b_zmin, b_zmax = float(vrm_pos[:, 2].min()), float(vrm_pos[:, 2].max())
    s = (b_zmax - b_zmin) / max(1e-4, m_zmax - m_zmin)
    m_xc = 0.5 * float(m_co[:, 0].min() + m_co[:, 0].max())
    m_co[:, 0] = (m_co[:, 0] - m_xc) * s
    m_co[:, 1] = m_co[:, 1] * s
    m_co[:, 2] = (m_co[:, 2] - m_zmin) * s + b_zmin
    for i, v in enumerate(m_obj.data.vertices):
        v.co = Vector((float(m_co[i, 0]), float(m_co[i, 1]), float(m_co[i, 2])))
    m_obj.data.update()

    # Align Meshy nose tip directly to Master nose tip first so skin sampling hits the real face!
    b_nose_band = vrm_pos[(np.abs(vrm_pos[:, 0]) < 0.018) & (vrm_pos[:, 2] >= head_z + 0.01) & (vrm_pos[:, 2] <= eye_z - 0.010)]
    m_nose_band = [
        v.co for v in m_obj.data.vertices
        if abs(v.co.x) < 0.025 and head_z - 0.02 <= v.co.z <= eye_z + 0.02
    ]
    if len(b_nose_band) > 0 and m_nose_band:
        b_nose = b_nose_band[int(np.argmin(b_nose_band[:, 1]))]
        m_nose = min(m_nose_band, key=lambda c: c.y)
        shift = Vector((float(b_nose[0]) - m_nose.x, float(b_nose[1]) - m_nose.y, float(b_nose[2]) - m_nose.z))
        shift.x = max(-0.015, min(0.015, shift.x))
        shift.y = max(-0.080, min(0.080, shift.y))
        shift.z = max(-0.040, min(0.040, shift.z))
        for v in m_obj.data.vertices:
            v.co += shift
        m_obj.data.update()
        print(f"  nose alignment shift=({shift.x:.4f}, {shift.y:.4f}, {shift.z:.4f})")

    # Measure median face skin RGB on Meshy face oval (front center, cheeks/nose below eyes)
    uv_layer = m_obj.data.uv_layers.active
    skin_samples: List[np.ndarray] = []
    poly_rgb: Dict[int, np.ndarray] = {}
    for poly in m_obj.data.polygons:
        c = poly.center
        if c.z < head_z - 0.06:
            continue
        uvs = [uv_layer.data[li].uv for li in poly.loop_indices]
        u_m = sum(u.x for u in uvs) / len(uvs)
        v_m = sum(u.y for u in uvs) / len(uvs)
        col = sample_bilinear(base_np, u_m, v_m)
        poly_rgb[poly.index] = col
        if abs(c.x) < 0.044 and c.y < eye_y + 0.045 and head_z + 0.008 <= c.z <= eye_z - 0.012:
            skin_samples.append(col)

    skin_med = np.median(np.array(skin_samples), axis=0) if skin_samples else np.array([0.82, 0.65, 0.54], dtype=np.float32)
    skin_lum = max(0.18, float(0.299 * skin_med[0] + 0.587 * skin_med[1] + 0.114 * skin_med[2]))
    print(f"  median Meshy face skin RGB={skin_med.round(3).tolist()} lum={skin_lum:.3f} (samples={len(skin_samples)})")

    def is_non_skin_sample(pt: Vector, col: np.ndarray) -> bool:
        lum = float(0.299 * col[0] + 0.587 * col[1] + 0.114 * col[2])
        rgb_dist = float(np.linalg.norm(col - skin_med))
        # Mask out raw eyebrow arches so 3D eyebrows never double up.
        if (eye_z + 0.009 <= pt.z <= eye_z + 0.028) and (0.010 <= abs(pt.x) <= 0.056) and pt.y < eye_y + 0.030:
            return True
        if pt.z >= eye_z + 0.006 or abs(pt.x) >= 0.056:
            return rgb_dist > 0.19 or lum < skin_lum * 0.74
        in_lip_zone = pt.z < eye_z - 0.048 and abs(pt.x) < 0.030
        if lum < skin_lum * 0.62:
            return True
        return (not in_lip_zone) and rgb_dist > 0.24

    # Build clean hair-free face BMesh + BVH + triangle UV table
    bm = bmesh.new()
    bm.from_mesh(m_obj.data)
    bm.faces.ensure_lookup_table()
    uv_lay = bm.loops.layers.uv.active
    to_del = []
    for f in bm.faces:
        c = f.calc_center_median()
        if c.z < head_z - 0.045 or c.z > eye_z + 0.095:
            to_del.append(f)
            continue
        col = poly_rgb.get(f.index, skin_med)
        if is_non_skin_sample(c, col):
            to_del.append(f)
    if to_del:
        bmesh.ops.delete(bm, geom=to_del, context="FACES")
    bmesh.ops.triangulate(bm, faces=bm.faces)
    bm.faces.ensure_lookup_table()
    bm.faces.index_update()
    tri_verts: List[Tuple[Vector, Vector, Vector]] = []
    tri_uvs: List[Tuple[Tuple[float, float], Tuple[float, float], Tuple[float, float]]] = []
    for f in bm.faces:
        vs = [l.vert.co.copy() for l in f.loops]
        uvs = [(float(l[uv_lay].uv.x), float(l[uv_lay].uv.y)) for l in f.loops]
        tri_verts.append((vs[0], vs[1], vs[2]))
        tri_uvs.append((uvs[0], uvs[1], uvs[2]))
    bvh_face = BVHTree.FromBMesh(bm)
    bm.free()

    # 1) Geometry delta JSON (<= max_delta_m, smooth 2-pass KDTree)
    n = len(vrm_pos)
    deltas_vec = np.zeros((n, 3), dtype=np.float32)
    for i in range(n):
        x, y, z = float(vrm_pos[i, 0]), float(vrm_pos[i, 1]), float(vrm_pos[i, 2])
        if z < head_z - 0.020 or z > eye_z + 0.055 or y > eye_y + 0.058 or abs(x) > 0.075:
            continue
        eye_dx = max(0.0, abs(abs(x) - eye_sep) - 0.022)
        eye_dz = max(0.0, abs(z - eye_z) - 0.018)
        eye_fade = min(1.0, math.hypot(eye_dx, eye_dz) / 0.022) if y < eye_y + 0.028 else 1.0
        mouth_dx = max(0.0, abs(x) - 0.028)
        mouth_dz = max(0.0, abs(z - (eye_z - 0.068)) - 0.015)
        mouth_fade = min(1.0, math.hypot(mouth_dx, mouth_dz) / 0.018) if y < eye_y + 0.022 else 1.0
        fz = max(0.0, min(1.0, (z - (head_z - 0.020)) / 0.030)) * max(0.0, min(1.0, (eye_z + 0.055 - z) / 0.025))
        fy = max(0.0, min(1.0, (eye_y + 0.058 - y) / 0.034))
        fx = max(0.0, min(1.0, (0.075 - abs(x)) / 0.025))
        w = fz * fy * fx * eye_fade * mouth_fade * 0.72
        if w < 0.03:
            continue
        hit, _, _, dist = bvh_face.find_nearest(Vector((x, y, z)))
        if hit is None or dist > 0.045:
            continue
        d = (hit - Vector((x, y, z))) * w
        if d.length > max_delta_m:
            d *= max_delta_m / d.length
        deltas_vec[i] = (d.x, d.y, d.z)

    active = np.where(np.linalg.norm(deltas_vec, axis=1) > 0.0002)[0]
    if len(active) > 8:
        kd = KDTree(len(active))
        for k_i, vi in enumerate(active):
            kd.insert(Vector((float(vrm_pos[vi, 0]), float(vrm_pos[vi, 1]), float(vrm_pos[vi, 2]))), k_i)
        kd.balance()
        for _ in range(2):
            nxt = deltas_vec.copy()
            for vi in active:
                hits = kd.find_n(Vector((float(vrm_pos[vi, 0]), float(vrm_pos[vi, 1]), float(vrm_pos[vi, 2]))), 7)
                acc = np.zeros(3, dtype=np.float32)
                wsum = 0.0
                for _, nk, nd in hits:
                    nw = 1.0 / max(0.004, nd)
                    acc += deltas_vec[active[nk]] * nw
                    wsum += nw
                if wsum > 0:
                    nxt[vi] = 0.35 * deltas_vec[vi] + 0.65 * (acc / wsum)
            deltas_vec = nxt

    deltas_flat: List[float] = []
    for i in range(n):
        dx, dy, dz = float(deltas_vec[i, 0]), float(deltas_vec[i, 1]), float(deltas_vec[i, 2])
        if math.sqrt(dx * dx + dy * dy + dz * dz) > 0.0003:
            deltas_flat.extend([i, round(dx, 5), round(dz, 5), round(-dy, 5)])

    out_dir.mkdir(parents=True, exist_ok=True)
    delta_path = out_dir / f"{cfg['slug']}-face-delta.json"
    delta_path.write_text(json.dumps({"vertexCount": n, "deltas": deltas_flat}, separators=(",", ":")), encoding="utf-8")

    # 2) REAL delighted feathered 1024x1024 RGBA face albedo WebP in Body_Base Skin UV space
    tex_sz = 1024
    overlay = np.zeros((tex_sz, tex_sz, 4), dtype=np.float32)
    b_uv = body_obj.data.uv_layers.active
    b_mw = body_obj.matrix_world
    b_sp = body_obj.data.shape_keys.key_blocks.get(cfg["species_key"]) if (cfg["species_key"] and body_obj.data.shape_keys) else None
    skin_mat_idx = next((idx for idx, m in enumerate(body_obj.data.materials) if m and m.name.lower().startswith("skin")), 0)

    def body_wp(vi: int) -> Vector:
        co = b_sp.data[vi].co if b_sp is not None else body_obj.data.vertices[vi].co
        return b_mw @ co

    def face_oval_weight(p: Vector) -> float:
        x, y, z = p.x, p.y, p.z
        # Clean front face oval including nose, cheeks, forehead center, chin & lips (excludes eyes & hairline)
        if z < head_z - 0.030 or z > eye_z + 0.062 or y > eye_y + 0.068 or abs(x) > 0.082:
            return 0.0
        # Soft exclusion inside eye sockets so Master 3D eyes remain razor sharp
        e_dx = abs(abs(x) - eye_sep)
        e_dz = abs(z - eye_z)
        if e_dx < 0.020 and e_dz < 0.014 and y < eye_y + 0.026:
            return 0.0
        e_fade = min(1.0, max(0.0, math.hypot(max(0.0, e_dx - 0.016), max(0.0, e_dz - 0.011)) / 0.014))
        fz = min(1.0, (z - (head_z - 0.030)) / 0.028) * min(1.0, (eye_z + 0.062 - z) / 0.024)
        fy = min(1.0, (eye_y + 0.068 - y) / 0.032)
        fx = min(1.0, (0.082 - abs(x)) / 0.026)
        return max(0.0, min(1.0, fz * fy * fx * e_fade)) * 0.78

    for poly in body_obj.data.polygons:
        if poly.material_index != skin_mat_idx:
            continue
        pvs = [body_wp(vi) for vi in poly.vertices]
        ws = [face_oval_weight(p) for p in pvs]
        if max(ws) < 0.02:
            continue
        uvs = [b_uv.data[li].uv for li in poly.loop_indices]
        # Fan triangulate polygon in UV space
        for k in range(1, len(pvs) - 1):
            uv0, uv1, uv2 = uvs[0], uvs[k], uvs[k + 1]
            p0, p1, p2 = pvs[0], pvs[k], pvs[k + 1]
            w0, w1, w2 = ws[0], ws[k], ws[k + 1]
            x0, y0 = min(1.0, max(0.0, uv0.x)) * (tex_sz - 1), (1.0 - min(1.0, max(0.0, uv0.y))) * (tex_sz - 1)
            x1, y1 = min(1.0, max(0.0, uv1.x)) * (tex_sz - 1), (1.0 - min(1.0, max(0.0, uv1.y))) * (tex_sz - 1)
            x2, y2 = min(1.0, max(0.0, uv2.x)) * (tex_sz - 1), (1.0 - min(1.0, max(0.0, uv2.y))) * (tex_sz - 1)
            min_x, max_x = max(0, int(math.floor(min(x0, x1, x2)))), min(tex_sz - 1, int(math.ceil(max(x0, x1, x2))))
            min_y, max_y = max(0, int(math.floor(min(y0, y1, y2)))), min(tex_sz - 1, int(math.ceil(max(y0, y1, y2))))
            denom = (y1 - y2) * (x0 - x2) + (x2 - x1) * (y0 - y2)
            if abs(denom) < 1e-4:
                continue
            for py in range(min_y, max_y + 1):
                for px in range(min_x, max_x + 1):
                    a = ((y1 - y2) * (px - x2) + (x2 - x1) * (py - y2)) / denom
                    b = ((y2 - y0) * (px - x2) + (x0 - x2) * (py - y2)) / denom
                    c = 1.0 - a - b
                    if a < -0.02 or b < -0.02 or c < -0.02:
                        continue
                    wa = max(0.0, min(1.0, a * w0 + b * w1 + c * w2))
                    if wa <= overlay[py, px, 3] or wa < 0.02:
                        continue
                    wp = p0 * a + p1 * b + p2 * c
                    hit, _, fi, dist = bvh_face.find_nearest(wp)
                    if hit is None or fi is None or dist > 0.055:
                        continue
                    tv0, tv1, tv2 = tri_verts[fi]
                    tuv0, tuv1, tuv2 = tri_uvs[fi]
                    ba, bb, bc = barycentric(hit, tv0, tv1, tv2)
                    col = sample_bilinear(base_np, ba * tuv0[0] + bb * tuv1[0] + bc * tuv2[0], ba * tuv0[1] + bb * tuv1[1] + bc * tuv2[1])
                    if is_non_skin_sample(wp, col):
                        continue
                    px_lum = float(0.299 * col[0] + 0.587 * col[1] + 0.114 * col[2])
                    if px_lum > skin_lum * 1.18:
                        col = skin_med * 0.55 + col * 0.45
                    # Soft tone-compress around hero skin median for uniform, non-seamed blending
                    col = np.clip(skin_med * 0.22 + col * 0.78, 0.0, 1.0)
                    overlay[py, px, :3] = col
                    overlay[py, px, 3] = wa

    # Build UV-space face-oval cap mask (excludes eye sockets) so 6-pass inpaint fills hair-exclusion holes cleanly
    inpaint_cap = np.zeros((tex_sz, tex_sz), dtype=np.float32)
    for poly in body_obj.data.polygons:
        if poly.material_index != skin_mat_idx:
            continue
        pvs = [body_wp(vi) for vi in poly.vertices]
        ws = [face_oval_weight(p) for p in pvs]
        if max(ws) < 0.02:
            continue
        uvs = [b_uv.data[li].uv for li in poly.loop_indices]
        for k in range(1, len(pvs) - 1):
            uv0, uv1, uv2 = uvs[0], uvs[k], uvs[k + 1]
            w0, w1, w2 = ws[0], ws[k], ws[k + 1]
            x0, y0 = min(1.0, max(0.0, uv0.x)) * (tex_sz - 1), (1.0 - min(1.0, max(0.0, uv0.y))) * (tex_sz - 1)
            x1, y1 = min(1.0, max(0.0, uv1.x)) * (tex_sz - 1), (1.0 - min(1.0, max(0.0, uv1.y))) * (tex_sz - 1)
            x2, y2 = min(1.0, max(0.0, uv2.x)) * (tex_sz - 1), (1.0 - min(1.0, max(0.0, uv2.y))) * (tex_sz - 1)
            min_x, max_x = max(0, int(math.floor(min(x0, x1, x2)))), min(tex_sz - 1, int(math.ceil(max(x0, x1, x2))))
            min_y, max_y = max(0, int(math.floor(min(y0, y1, y2)))), min(tex_sz - 1, int(math.ceil(max(y0, y1, y2))))
            denom = (y1 - y2) * (x0 - x2) + (x2 - x1) * (y0 - y2)
            if abs(denom) < 1e-4:
                continue
            for py in range(min_y, max_y + 1):
                for px in range(min_x, max_x + 1):
                    a = ((y1 - y2) * (px - x2) + (x2 - x1) * (py - y2)) / denom
                    b = ((y2 - y0) * (px - x2) + (x0 - x2) * (py - y2)) / denom
                    c = 1.0 - a - b
                    if a >= -0.02 and b >= -0.02 and c >= -0.02:
                        wa = max(0.0, min(1.0, a * w0 + b * w1 + c * w2))
                        if wa > inpaint_cap[py, px]:
                            inpaint_cap[py, px] = wa

    # 6-pass alpha-aware neighbor inpaint/dilation inside the face oval (zero-padded, no border wrap)
    for _ in range(6):
        filled = overlay[:, :, 3] > 0.04
        padded_m = np.pad(filled, ((1, 1), (1, 1)), mode="constant", constant_values=False)
        padded_rgb = np.pad(overlay[:, :, :3], ((1, 1), (1, 1), (0, 0)), mode="constant", constant_values=0.0)
        padded_a = np.pad(overlay[:, :, 3], ((1, 1), (1, 1)), mode="constant", constant_values=0.0)
        rgb_acc = np.zeros((tex_sz, tex_sz, 3), dtype=np.float32)
        w_acc = np.zeros((tex_sz, tex_sz), dtype=np.float32)
        a_acc = np.zeros((tex_sz, tex_sz), dtype=np.float32)
        for dy, dx in ((-1, 0), (1, 0), (0, -1), (0, 1), (-1, -1), (-1, 1), (1, -1), (1, 1)):
            ys = slice(1 + dy, 1 + dy + tex_sz)
            xs = slice(1 + dx, 1 + dx + tex_sz)
            sh_m = padded_m[ys, xs]
            rgb_acc += padded_rgb[ys, xs] * sh_m[:, :, None]
            a_acc += padded_a[ys, xs] * sh_m
            w_acc += sh_m
        hole = (~filled) & (inpaint_cap > 0.05) & (w_acc >= 1.0)
        if not hole.any():
            break
        overlay[hole, :3] = rgb_acc[hole] / w_acc[hole, None]
        overlay[hole, 3] = np.minimum(inpaint_cap[hole], a_acc[hole] / w_acc[hole])

    # Validate active pixels (FAIL-CLOSED Quality Gate 3!)
    active_mask = overlay[:, :, 3] > 0.10
    active_frac = float(active_mask.mean())
    if active_frac < 0.015:
        raise RuntimeError(f"Face bake FAIL ({cfg['slug']}): active alpha area too small ({active_frac:.4f})")
    act_rgb = overlay[active_mask, :3]
    act_lum = 0.299 * act_rgb[:, 0] + 0.587 * act_rgb[:, 1] + 0.114 * act_rgb[:, 2]
    mean_lum = float(act_lum.mean())
    rgb_std = float(act_rgb.std())
    black_ratio = float((act_lum < 0.08).mean())
    print(f"  [gate] active={active_frac*100:.2f}% mean_lum={mean_lum:.3f} rgb_std={rgb_std:.4f} black_ratio={black_ratio*100:.3f}%")
    if not (0.20 <= mean_lum <= 0.92):
        raise RuntimeError(f"Face bake FAIL ({cfg['slug']}): mean luminance {mean_lum:.3f} outside [0.20, 0.92]")
    if rgb_std < 0.025:
        raise RuntimeError(f"Face bake FAIL ({cfg['slug']}): RGB std {rgb_std:.4f} too flat (< 0.025)")
    if black_ratio > 0.005:
        raise RuntimeError(f"Face bake FAIL ({cfg['slug']}): black blotch ratio {black_ratio:.4f} > 0.5%")

    albedo_webp = out_dir / f"{cfg['slug']}-face-albedo.webp"
    with tempfile.NamedTemporaryFile(suffix=".png", delete=False) as tf:
        tmp_png = Path(tf.name)
    try:
        save_rgba_png(overlay, tmp_png)
        subprocess.run(["cwebp", "-quiet", "-q", "98", "-alpha_q", "99", str(tmp_png), "-o", str(albedo_webp)], check=True)
    finally:
        if tmp_png.exists():
            tmp_png.unlink()
    wb_bytes = albedo_webp.stat().st_size
    print(f"  [face] {cfg['slug']} delta={len(deltas_flat)//4} tuples, albedo={wb_bytes} B")
    if wb_bytes <= 20480:
        raise RuntimeError(f"Face bake FAIL ({cfg['slug']}): WebP {wb_bytes} B <= 20480 B")


def main() -> None:
    args = parse_args()
    heroes = [h.strip() for h in args.heroes.split(",") if h.strip()]
    species_dir = Path(args.species_dir).resolve()
    out_dir = Path(args.out_dir).resolve()
    for h in heroes:
        bake_one_hero(h, species_dir, out_dir, args.max_delta_m)


if __name__ == "__main__":
    main()
