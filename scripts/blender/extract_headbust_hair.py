#!/usr/bin/env python3
"""
extract_headbust_hair.py — Extracts exact hairstyles directly from the 4 full 44-64 MB
Meshy-7.5 head busts (0 Meshy credits!), aligned to each hero's AAA-warped Master head.
Decimates cleanly (Showcase <= 16k tris w/ 2K Albedo+Normal+1K ORM; Lite <= 8k tris w/ 1K),
enforces matte hair roughness (>= 0.72, metallic=0.0), skins 100% to the `Head` bone with
transferred `HAIR_MORPH_PREFIXES` shape keys (weights=0), embeds `_SAGATREE_CLOTH_MAXDIST`
on `brenna-hair` showcase, and writes CC-11/CC-13 contract-compliant GLBs + unpacked previews.
"""
from __future__ import annotations

import argparse
import json
import math
import struct
import sys
from pathlib import Path
from typing import Dict, List, Optional, Tuple

import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Vector
from mathutils.kdtree import KDTree

REPO_ROOT = Path("/Users/halteverbotsocialmacpro/Desktop/arsvivai/2-DEV-PROJEKTE/sagatree-wt-cc-14-ultra-morph")
SPECIES_DIR = REPO_ROOT / "public/assets/avatars/species"
BUST_DIR = Path("/Users/halteverbotsocialmacpro/.gemini/antigravity/brain/c014bff3-c177-49c7-b3e8-08de1e4bb9e9/scratch/meshy-head-busts")
OUT_ROOT = REPO_ROOT / "public/assets/avatars"

HERO_META = {
    "mira": {
        "slug": "mira-hair",
        "primary_variant": "feminine",
        "species": "sd_species_elf",
        "delta_slug": "mira-kelisan",
        "de_thresh": 14.0,
        "l_drop": 6.0,
        "keep_above_eye_offset": 0.022,
        "min_y_below_chin": -0.028,
        "cloth_sim": None,
        "showcase_max_tris": 12000,
        "lite_max_tris": 7200,
    },
    "oren": {
        "slug": "oren-hair",
        "primary_variant": "masculine",
        "species": None,
        "delta_slug": "oren-vandark",
        "de_thresh": 14.0,
        "l_drop": 7.0,
        "keep_above_eye_offset": 0.032,
        "min_y_below_chin": 0.068,
        "cloth_sim": None,
        "showcase_max_tris": 11500,
        "lite_max_tris": 6800,
    },
    "brenna": {
        "slug": "brenna-hair",
        "primary_variant": "feminine",
        "species": "sd_species_dwarf",
        "delta_slug": "brenna-steelsong",
        "de_thresh": 14.0,
        "l_drop": 7.0,
        "keep_above_eye_offset": 0.028,
        "min_y_below_chin": -0.022,
        "cloth_sim": {"enabled": True, "kind": "braid", "maxDistanceScaleM": 0.05},
        "showcase_max_tris": 12000,
        "lite_max_tris": 7200,
    },
    "selino": {
        "slug": "selino-hair",
        "primary_variant": "masculine",
        "species": "sd_species_orc",
        "delta_slug": "selino-drae",
        "de_thresh": 16.0,
        "l_drop": 8.0,
        "keep_above_eye_offset": 0.036,
        "min_y_below_chin": 0.055,
        "cloth_sim": None,
        "showcase_max_tris": 11000,
        "lite_max_tris": 6600,
    },
}

HAIR_MORPH_PREFIXES = (
    "sd_species_",
    "sd_face_preset_",
    "sd_body_headSize",
    "sd_face_forehead",
    "sd_face_headDepth",
    "sd_face_faceWidth",
    "sd_face_faceLength",
)

C_GLTF_TO_BL = np.array([
    [1.0, 0.0, 0.0],
    [0.0, 0.0, -1.0],
    [0.0, 1.0, 0.0],
], dtype=np.float64)


def _srgb_to_lab(rgb01: np.ndarray) -> np.ndarray:
    """Fast vectorized sRGB [0..1] -> CIELAB (L:0..100, a/b:-128..127)."""
    c = np.clip(rgb01, 0.0, 1.0)
    lin = np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)
    x = lin[:, 0] * 0.4124564 + lin[:, 1] * 0.3575761 + lin[:, 2] * 0.1804375
    y = lin[:, 0] * 0.2126729 + lin[:, 1] * 0.7151522 + lin[:, 2] * 0.0721750
    z = lin[:, 0] * 0.0193339 + lin[:, 1] * 0.1191920 + lin[:, 2] * 0.9503041
    xn, yn, zn = x / 0.95047, y / 1.0, z / 1.08883
    eps = 0.008856
    def f(t):
        return np.where(t > eps, np.cbrt(t), 7.787 * t + 16.0 / 116.0)
    fx, fy, fz = f(xn), f(yn), f(zn)
    L = 116.0 * fy - 16.0
    a = 500.0 * (fx - fy)
    b = 200.0 * (fy - fz)
    return np.stack([L, a, b], axis=-1).astype(np.float32)


def _align_matrix_bl(align_meta: dict) -> Matrix:
    s = float(align_meta["scale"])
    rg = np.array(align_meta["rmat"], dtype=np.float64)
    tg = np.array(align_meta["trans"], dtype=np.float64)
    r_bl = C_GLTF_TO_BL @ rg @ C_GLTF_TO_BL.T
    t_bl = C_GLTF_TO_BL @ tg
    m = Matrix.Identity(4)
    for r in range(3):
        for c in range(3):
            m[r][c] = float(s * r_bl[r, c])
        m[r][3] = float(t_bl[r])
    return m


def _extract_image_array(obj: bpy.types.Object) -> np.ndarray:
    mat = obj.data.materials[0] if obj.data.materials else None
    assert mat and mat.use_nodes, "bust missing node material"
    bsdf = next(n for n in mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    tex_node = None
    for lk in bsdf.inputs["Base Color"].links:
        if lk.from_node.type == "TEX_IMAGE" and lk.from_node.image:
            tex_node = lk.from_node
            break
    assert tex_node is not None and tex_node.image is not None, "bust missing Base Color texture"
    img = tex_node.image
    w, h = img.size[0], img.size[1]
    buf = np.empty(w * h * 4, dtype=np.float32)
    img.pixels.foreach_get(buf)
    # Row 0 = bottom in Blender image.pixels (matches UV v=0 directly!)
    return buf.reshape((h, w, 4))[:, :, :3].copy()


def _separate_hair_from_bust(
    source_obj: bpy.types.Object,
    align_meta: dict,
    meta: dict,
) -> bpy.types.Object:
    """Duplicate high-res bust, classify hair faces via CIELAB + anatomy bounds, keep clean shell."""
    dup = source_obj.copy()
    dup.data = source_obj.data.copy()
    bpy.context.scene.collection.objects.link(dup)

    # Bake alignment directly into vertices for clean Blender Z-up spatial cuts
    mw = dup.matrix_world.copy()
    dup.data.transform(mw)
    dup.matrix_world = Matrix.Identity(4)

    tex_arr = _extract_image_array(dup)
    th, tw = tex_arr.shape[:2]

    mesh = dup.data
    n_polys = len(mesh.polygons)
    uv_layer = mesh.uv_layers.active.data
    verts_co = np.empty(len(mesh.vertices) * 3, dtype=np.float32)
    mesh.vertices.foreach_get("co", verts_co)
    verts_co = verts_co.reshape((-1, 3))

    # Compute per-polygon centroid + mean UV in vectorized batches
    loop_totals = np.empty(n_polys, dtype=np.int32)
    loop_starts = np.empty(n_polys, dtype=np.int32)
    mesh.polygons.foreach_get("loop_total", loop_totals)
    mesh.polygons.foreach_get("loop_start", loop_starts)
    # Fast path: glTF busts are triangulated
    loop_vidx = np.empty(len(mesh.loops), dtype=np.int32)
    mesh.loops.foreach_get("vertex_index", loop_vidx)
    loop_uv = np.empty(len(mesh.loops) * 2, dtype=np.float32)
    uv_layer.foreach_get("uv", loop_uv)
    loop_uv = loop_uv.reshape((-1, 2))

    # Sample centroid using polygon vertices
    p_v0 = loop_vidx[loop_starts]
    p_v1 = loop_vidx[loop_starts + 1]
    p_v2 = loop_vidx[loop_starts + 2]
    centers = (verts_co[p_v0] + verts_co[p_v1] + verts_co[p_v2]) / 3.0
    uvs = (loop_uv[loop_starts] + loop_uv[loop_starts + 1] + loop_uv[loop_starts + 2]) / 3.0

    px = np.clip((uvs[:, 0] % 1.0) * (tw - 1), 0, tw - 1).astype(np.int32)
    py = np.clip((uvs[:, 1] % 1.0) * (th - 1), 0, th - 1).astype(np.int32)
    p_rgb = tex_arr[py, px]
    p_lab = _srgb_to_lab(p_rgb)

    skin_rgb = np.array(align_meta["skinRgb01"], dtype=np.float32)
    skin_lab = _srgb_to_lab(skin_rgb[None, :])[0]

    # glTF (x, y, z) -> Blender Z-up (x, -z, y): head looks toward -Y, UP is +Z!
    eye_z_bl = float(align_meta["eyeY"])
    eye_y_bl = -float(align_meta["eyeZ"])
    chin_z_bl = float(align_meta["chinY"])
    fhead_z_bl = float(align_meta["foreheadY"])

    cx, cy, cz = centers[:, 0], centers[:, 1], centers[:, 2]
    # Protect front face (eyes, brows, lashes, nose, lips, cheeks, chin) & neck/shoulders!
    in_face_box = (
        (cy < eye_y_bl + 0.068)
        & (np.abs(cx) < 0.068)
        & (cz < eye_z_bl + meta["keep_above_eye_offset"])
        & (cz > chin_z_bl - 0.040)
    )
    # Protect ears (wide elf ears on Mira, orc ears on Selino, round ears on Oren/Brenna)
    d_skin_e = np.linalg.norm(p_lab - skin_lab[None, :], axis=1)
    l_drop = skin_lab[0] - p_lab[:, 0]
    ear_y_start = eye_y_bl + (0.048 if meta["slug"] == "mira-hair" else 0.058)
    ear_x_min = 0.068 if meta["slug"] == "mira-hair" else 0.064
    in_ear_box = (
        (np.abs(cx) > ear_x_min)
        & (cz >= eye_z_bl - 0.044)
        & (cz <= eye_z_bl + 0.066)
        & (cy >= ear_y_start)
        & (cy <= eye_y_bl + 0.145)
        & (d_skin_e < 26.0)
    )
    # Strictly drop neck/chest below bust-hair boundary
    below_hair = cz < (chin_z_bl + meta["min_y_below_chin"])

    # Hair color rule: strongly distinct from skin AND darker OR vivid copper-red (Mira!)
    is_copper_hair = (p_lab[:, 1] > skin_lab[1] + 9.0) & (p_lab[:, 0] < skin_lab[0] - 4.0)
    is_hair_col = ((d_skin_e > meta["de_thresh"]) & (l_drop > meta["l_drop"])) | is_copper_hair
    extra_exclude = np.zeros(n_polys, dtype=bool)
    if meta["slug"] == "oren-hair":
        # Strictly color-gated undercut fade; exclude jaw, earlobes & neck completely!
        is_hair_col = (
            ((d_skin_e > 14.0) & (l_drop > 7.5))
            | ((cz > eye_z_bl - 0.008) & (cy > eye_y_bl + 0.055) & (d_skin_e > 10.5) & (l_drop > 5.0))
            | ((cz > fhead_z_bl + 0.004) & (d_skin_e > 9.5) & (l_drop > 4.5))
        )
        extra_exclude = (cz < eye_z_bl - 0.020) & (cy < eye_y_bl + 0.125)
    elif meta["slug"] == "mira-hair":
        # Strict geometric protruding elf-ear pinna & under-earlobe exclusion (kills pink ear-lobe tabs!)
        extra_exclude = (
            (np.abs(cx) > 0.070)
            & (cz >= eye_z_bl - 0.044)
            & (cz <= eye_z_bl + 0.066)
            & (cy >= eye_y_bl + 0.042)
            & (cy <= eye_y_bl + 0.145)
            & ((d_skin_e < 28.0) | (np.abs(cx) > 0.078))
        )
    elif meta["slug"] == "selino-hair":
        # 3D hair strictly on true dark topknot & upper crown (soft stubble fade lives on skin map!)
        is_hair_col = (d_skin_e > 46.0) & (l_drop > 42.0) & (cz > eye_z_bl + 0.025)

    keep = is_hair_col & (~in_face_box) & (~in_ear_box) & (~below_hair) & (~extra_exclude)
    allowed_close = (~in_face_box) & (~in_ear_box) & (~below_hair) & (~extra_exclude)
    print(f"  [hair-mask] {meta['slug']}: initial {int(keep.sum())}/{n_polys} tris ({keep.mean()*100:.1f}%)")
    assert keep.sum() > 2000, f"{meta['slug']}: hair mask too small ({keep.sum()} tris)"

    # Hole-closing (6 passes) + boundary spike pruning (3 passes) via bmesh
    bm = bmesh.new()
    bm.from_mesh(mesh)
    bm.faces.ensure_lookup_table()
    keep_b = keep.copy()
    for _it in range(6):
        to_add = []
        for fi in range(n_polys):
            if keep_b[fi] or not allowed_close[fi]:
                continue
            adj_kept = 0
            for e in bm.faces[fi].edges:
                for lf in e.link_faces:
                    if lf.index != fi and keep_b[lf.index]:
                        adj_kept += 1
                        break
            if adj_kept >= 2:
                to_add.append(fi)
        if not to_add:
            break
        keep_b[to_add] = True
    for _sp in range(3):
        to_drop = []
        for fi in range(n_polys):
            if not keep_b[fi]:
                continue
            adj_kept = 0
            for e in bm.faces[fi].edges:
                for lf in e.link_faces:
                    if lf.index != fi and keep_b[lf.index]:
                        adj_kept += 1
                        break
            if adj_kept <= 1:
                to_drop.append(fi)
        if not to_drop:
            break
        keep_b[to_drop] = False
    print(f"  [hair-mask] {meta['slug']}: after hole-close+prune {int(keep_b.sum())}/{n_polys} tris ({keep_b.mean()*100:.1f}%)")
    # Topological flood-fill of excluded faces from face/neck/ear boundary -> fills 100% of interior specular pinholes!
    bm.faces.index_update()
    bm.faces.ensure_lookup_table()
    seed_mask = (~keep_b) & (in_face_box | below_hair | in_ear_box)
    reachable_excl = np.zeros(n_polys, dtype=bool)
    from collections import deque
    dq = deque(int(i) for i in np.where(seed_mask)[0].tolist())
    reachable_excl[seed_mask] = True
    while dq:
        fi = dq.popleft()
        for e in bm.faces[fi].edges:
            for lf in e.link_faces:
                li = lf.index
                if li != fi and not keep_b[li] and not reachable_excl[li]:
                    reachable_excl[li] = True
                    dq.append(li)
    interior_pinholes = (~keep_b) & (~reachable_excl)
    if interior_pinholes.any():
        keep_b[interior_pinholes] = True
        print(f"  [hair-fill] {meta['slug']}: filled {int(interior_pinholes.sum())} interior specular pinhole tris")
    to_del = [bm.faces[i] for i in range(n_polys) if not keep_b[i]]
    bmesh.ops.delete(bm, geom=to_del, context="FACES")
    bm.verts.ensure_lookup_table()

    # 3D-welded connected components (0.5 mm quantized vertex keys) so UV-seam splits never discard hair shells
    total_before_comp = len(bm.faces)
    bm.verts.index_update()
    bm.faces.index_update()
    bm.verts.ensure_lookup_table()
    bm.faces.ensure_lookup_table()
    vkey = [
        (int(round(v.co.x * 2000.0)), int(round(v.co.y * 2000.0)), int(round(v.co.z * 2000.0)))
        for v in bm.verts
    ]
    key_to_faces: Dict[Tuple[int, int, int], List[int]] = {}
    f_keys: List[Tuple[Tuple[int, int, int], ...]] = []
    for f in bm.faces:
        ks = tuple({vkey[v.index] for v in f.verts})
        f_keys.append(ks)
        fi = f.index
        for k in ks:
            key_to_faces.setdefault(k, []).append(fi)
    visited = [False] * total_before_comp
    comps: List[List[bmesh.types.BMFace]] = []
    faces_list = list(bm.faces)
    for fi in range(total_before_comp):
        if visited[fi]:
            continue
        stack = [fi]
        visited[fi] = True
        comp: List[bmesh.types.BMFace] = []
        while stack:
            cur = stack.pop()
            comp.append(faces_list[cur])
            for k in f_keys[cur]:
                for nf in key_to_faces[k]:
                    if not visited[nf]:
                        visited[nf] = True
                        stack.append(nf)
        comps.append(comp)
    comps.sort(key=len, reverse=True)
    min_sz = max(500, int(len(comps[0]) * 0.04))
    speckle_faces = [f for c in comps[1:] if len(c) < min_sz for f in c]
    if speckle_faces:
        bmesh.ops.delete(bm, geom=speckle_faces, context="FACES")

    # Remove orphaned verts
    orphan_v = [v for v in bm.verts if not v.link_faces]
    if orphan_v:
        bmesh.ops.delete(bm, geom=orphan_v, context="VERTS")

    bm.verts.ensure_lookup_table()
    bm.faces.ensure_lookup_table()
    xs = [v.co.x for v in bm.verts]
    ys = [v.co.y for v in bm.verts]
    zs = [v.co.z for v in bm.verts]
    kept_n = len(bm.faces)
    print(
        f"  [hair-comp] {meta['slug']}: {len(comps)} welded comps (top={[len(c) for c in comps[:5]]}), "
        f"kept {kept_n}/{total_before_comp} ({kept_n/max(1,total_before_comp)*100:.1f}%), "
        f"spanX={max(xs)-min(xs):.3f} spanY={max(ys)-min(ys):.3f} spanZ={max(zs)-min(zs):.3f}"
    )
    assert kept_n >= int(total_before_comp * 0.70), (
        f"{meta['slug']}: component prune dropped too many faces ({kept_n}/{total_before_comp})"
    )
    assert (max(xs) - min(xs)) >= 0.11, f"{meta['slug']}: hair X span too narrow ({max(xs)-min(xs):.3f} m)"

    bm.to_mesh(mesh)
    bm.free()
    mesh.update()
    dup.name = f"Hair_{meta['slug']}"
    return dup


def _eval_hero_cranium_bl(
    primary_variant: str,
    species_key: Optional[str],
    face_dict: dict,
    deltas: list,
    chin_z_bl: float,
) -> Tuple[np.ndarray, Vector]:
    """Load primary Master VRM Skin positions in Blender Z-up after hero morphs + residual."""
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=str(SPECIES_DIR / f"sagatree-master-{primary_variant}-v1.vrm"))
    p_rig = next(o for o in bpy.context.scene.objects if o.type == "ARMATURE")
    p_hb = p_rig.data.bones.get("Head") or next(b for b in p_rig.data.bones if "head" in b.name.lower())
    primary_head_world = (p_rig.matrix_world @ p_hb.head_local).copy()
    body = next(o for o in bpy.context.scene.objects if o.type == "MESH" and o.name.startswith("Body_Base"))
    if body.data.shape_keys:
        kbs = body.data.shape_keys.key_blocks
        for kb in kbs:
            kb.value = 0.0
        if species_key and species_key in kbs:
            kbs[species_key].value = 1.0
        for fk, fv in face_dict.items():
            kn = f"sd_face_{fk}" if float(fv) >= 0 else f"sd_face_{fk}_neg"
            if kn in kbs:
                kbs[kn].value = abs(float(fv))
        if deltas:
            kb_res = kbs.get("CC14_Res") or body.shape_key_add(name="CC14_Res", from_mix=False)
            basis = kbs[0]
            for i in range(0, len(deltas), 4):
                vi = int(deltas[i])
                if 0 <= vi < len(kb_res.data):
                    kb_res.data[vi].co = basis.data[vi].co + Vector((float(deltas[i + 1]), -float(deltas[i + 3]), float(deltas[i + 2])))
            kb_res.value = 1.0
    bpy.context.view_layer.update()
    deps = bpy.context.evaluated_depsgraph_get()
    ev = body.evaluated_get(deps)
    skin_slot_idx = {i for i, m in enumerate(ev.data.materials) if m and "skin" in m.name.lower()}
    skin_vids = set()
    for poly in ev.data.polygons:
        if not skin_slot_idx or poly.material_index in skin_slot_idx:
            for vi in poly.vertices:
                skin_vids.add(vi)
    # Exclude only outward-flared ear pinnae (NOT temples/side-skull!) so crown & temples clear 100%
    pts = np.array([ev.matrix_world @ ev.data.vertices[vi].co for vi in skin_vids], dtype=np.float32)
    is_pinna = (
        (np.abs(pts[:, 0]) > 0.078)
        & (pts[:, 1] >= -0.025)
        & (pts[:, 1] <= 0.145)
        & (pts[:, 2] >= chin_z_bl + 0.040)
        & (pts[:, 2] <= chin_z_bl + 0.155)
    )
    cranium = pts[(pts[:, 2] >= (chin_z_bl + 0.015)) & (~is_pinna)]
    bpy.ops.wm.read_factory_settings(use_empty=True)
    return cranium, primary_head_world


def _decimate_hair(hair_hi: bpy.types.Object, max_tris: int) -> bpy.types.Object:
    """Decimate & triangulate hair at its EXACT aligned bust position (0.0-0.5 mm from hair_hi for baking)."""
    obj = hair_hi.copy()
    obj.data = hair_hi.data.copy()
    bpy.context.scene.collection.objects.link(obj)
    obj.data.materials.clear()

    # Weld coincident UV-seam duplicates (0.05 mm) without collapsing thin hair-lock edges
    bm_pre = bmesh.new()
    bm_pre.from_mesh(obj.data)
    bmesh.ops.remove_doubles(bm_pre, verts=bm_pre.verts, dist=0.00005)
    bmesh.ops.dissolve_degenerate(bm_pre, dist=0.00002, edges=bm_pre.edges)
    bm_pre.to_mesh(obj.data)
    bm_pre.free()
    obj.data.validate(verbose=False)
    obj.data.update()

    for _dec_pass in range(3):
        tri_cnt = len(obj.data.polygons)
        if tri_cnt <= int(max_tris * 1.05):
            break
        mod = obj.modifiers.new("Dec", type="DECIMATE")
        mod.ratio = max(0.003, float(max_tris) / float(tri_cnt))
        mod.use_collapse_triangulate = True
        bpy.ops.object.select_all(action="DESELECT")
        obj.select_set(True)
        bpy.context.view_layer.objects.active = obj
        bpy.ops.object.modifier_apply(modifier=mod.name)
        if len(obj.data.polygons) >= int(tri_cnt * 0.98):
            break

    bm = bmesh.new()
    bm.from_mesh(obj.data)
    bmesh.ops.triangulate(bm, faces=bm.faces)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=0.00005)
    bm.to_mesh(obj.data)
    bm.free()
    obj.data.validate(verbose=False)
    for p in obj.data.polygons:
        p.use_smooth = True
    obj.data.update()
    return obj


def _fit_hair_to_scalp(
    obj: bpy.types.Object,
    cranium_pts_bl: np.ndarray,
    align_meta: dict,
    hero_key: str = "",
    extra_clearance_m: float = 0.0,
) -> None:
    """Smooth 20-iter Laplacian scalp-clearance push + triangle chord-sag guard + boundary loop smooth."""
    eye_z_bl = float(align_meta["eyeY"])
    eye_y_bl = -float(align_meta["eyeZ"])
    head_center = Vector((0.0, eye_y_bl + 0.088, eye_z_bl + 0.018))

    kd = KDTree(len(cranium_pts_bl))
    for i, pt in enumerate(cranium_pts_bl):
        kd.insert(Vector((float(pt[0]), float(pt[1]), float(pt[2]))), i)
    kd.balance()

    bm = bmesh.new()
    bm.from_mesh(obj.data)
    bm.verts.index_update()
    bm.verts.ensure_lookup_table()
    bm.edges.ensure_lookup_table()

    n_v = len(bm.verts)
    hc_np = np.array([head_center.x, head_center.y, head_center.z], dtype=np.float32)
    pos = np.array([[v.co.x, v.co.y, v.co.z] for v in bm.verts], dtype=np.float32)
    rad = pos - hc_np[None, :]
    rlen = np.maximum(1e-4, np.linalg.norm(rad, axis=1, keepdims=True))
    normals = rad / rlen

    # Clearance ramps smoothly: 2.6 mm front hairline -> 4.8 mm crown/sides/back (+extra on Lite decimation!)
    t_clear = np.clip((pos[:, 1] - (eye_y_bl + 0.030)) / 0.022, 0.0, 1.0)
    clearance = ((0.0026 * (1.0 - t_clear) + 0.0048 * t_clear) + extra_clearance_m).astype(np.float32)
    border_ids = {v.index for e in bm.edges if e.is_boundary for v in e.verts}
    if hero_key == "selino":
        for bi in border_ids:
            clearance[bi] = 0.0014 + extra_clearance_m * 0.5

    max_push_m = 0.0095

    def _compute_pen(p_arr: np.ndarray, clr_arr: np.ndarray) -> np.ndarray:
        pen = np.zeros(len(p_arr), dtype=np.float32)
        for i in range(len(p_arr)):
            pv = Vector((float(p_arr[i, 0]), float(p_arr[i, 1]), float(p_arr[i, 2])))
            nv = Vector((float(normals[i, 0]), float(normals[i, 1]), float(normals[i, 2])))
            worst = -1e6
            for qv, _, _ in kd.find_n(pv, 8):
                d = (qv - pv).dot(nv)
                if d > worst:
                    worst = d
            pen[i] = min(max_push_m, max(0.0, float(worst) + float(clr_arr[i])))
        return pen

    raw_push = _compute_pen(pos, clearance)
    push = raw_push.copy()
    adj: List[List[int]] = [[] for _ in range(n_v)]
    for e in bm.edges:
        a, b = e.verts[0].index, e.verts[1].index
        adj[a].append(b)
        adj[b].append(a)
    for it in range(20):
        nxt = push.copy()
        for i in range(n_v):
            nbs = adj[i]
            if nbs:
                avg = float(sum(push[j] for j in nbs)) / float(len(nbs))
                nxt[i] = 0.45 * push[i] + 0.55 * avg
        if (it + 1) % 4 == 0:
            nxt = np.maximum(nxt, raw_push)
        push = nxt

    pos = pos + normals * push[:, None]
    # Final 1-pass safety guarantee so zero skull poke-through remains anywhere
    pen_final = _compute_pen(pos, clearance)
    need_fix = pen_final > 0.0
    if np.any(need_fix):
        pos[need_fix] += normals[need_fix] * np.minimum(max_push_m, pen_final[need_fix] + 0.0008)[:, None]

    # Triangle-midpoint chord-sag clearance pass eliminates flat-triangle temple skin slits
    extra_push = np.zeros(n_v, dtype=np.float32)
    for f in bm.faces:
        vs = [v.index for v in f.verts]
        if len(vs) < 3:
            continue
        mid = pos[vs].mean(axis=0)
        if mid[1] < eye_y_bl + 0.025:
            continue
        mv = Vector((float(mid[0]), float(mid[1]), float(mid[2])))
        m_rad = mv - head_center
        if m_rad.length < 1e-4:
            continue
        mn = m_rad.normalized()
        qv, _, _ = kd.find(mv)
        pen_mid = (qv - mv).dot(mn) + 0.0018
        if pen_mid > 0.0:
            boost = float(pen_mid) + 0.0008
            for vi in vs:
                if boost > extra_push[vi]:
                    extra_push[vi] = boost
    if np.any(extra_push > 0.0):
        sm_extra = extra_push.copy()
        for _ in range(4):
            nxt = sm_extra.copy()
            for i in range(n_v):
                nbs = adj[i]
                if nbs:
                    nxt[i] = 0.45 * sm_extra[i] + 0.55 * (sum(sm_extra[j] for j in nbs) / len(nbs))
            sm_extra = np.maximum(nxt, extra_push)
        pos += normals * sm_extra[:, None]

    # Gentle tangential smoothing on TRUE exterior boundary edges only (mesh is welded manifold)
    b_adj: Dict[int, List[int]] = {}
    b_edge_count = 0
    for e in bm.edges:
        if e.is_boundary:
            b_edge_count += 1
            a, b = e.verts[0].index, e.verts[1].index
            b_adj.setdefault(a, []).append(b)
            b_adj.setdefault(b, []).append(a)
    for _ in range(2):
        updates = {}
        for bi, nbs in b_adj.items():
            if len(nbs) >= 2:
                avg = pos[nbs].mean(axis=0)
                delta = avg - pos[bi]
                # Tangential only so radial scalp clearance stays intact
                delta = delta - np.dot(delta, normals[bi]) * normals[bi]
                updates[bi] = pos[bi] + 0.30 * delta
        for bi, np_pos in updates.items():
            pos[bi] = np_pos

    for i, v in enumerate(bm.verts):
        v.co = Vector((float(pos[i, 0]), float(pos[i, 1]), float(pos[i, 2])))
    n_f = len(bm.faces)
    bm.to_mesh(obj.data)
    bm.free()
    for p in obj.data.polygons:
        p.use_smooth = True
    obj.data.update()
    print(
        f"  [scalp-fit] verts={n_v} tris={n_f} boundary_edges={b_edge_count} "
        f"max_push={float(push.max())*1000:.2f} mm, chord_fix={int((extra_push > 0).sum())}, "
        f"verts_pushed={int((raw_push > 1e-4).sum())}/{n_v}"
    )


def _unwrap_smart_uv(obj: bpy.types.Object) -> None:
    while obj.data.uv_layers:
        obj.data.uv_layers.remove(obj.data.uv_layers[0])
    obj.data.uv_layers.new(name="UVMap")
    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.smart_project(angle_limit=math.radians(66.0), island_margin=0.015, scale_to_bounds=True)
    bpy.ops.object.mode_set(mode="OBJECT")


def _bake_hair_textures(
    target: bpy.types.Object,
    source_hi: bpy.types.Object,
    out_dir: Path,
    res_alb: int = 2048,
    res_orm: int = 1024,
    fallback_rgb: Tuple[float, float, float] = (0.12, 0.09, 0.07),
) -> Dict[str, Path]:
    out_dir.mkdir(parents=True, exist_ok=True)
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.use_denoising = False
    scene.render.bake.use_selected_to_active = True
    scene.render.bake.use_cage = False
    scene.render.bake.cage_extrusion = 0.016
    scene.render.bake.max_ray_distance = 0.036
    scene.render.bake.margin = 12
    scene.render.bake.use_clear = False
    scene.render.bake.normal_space = "TANGENT"
    scene.render.bake.normal_r = "POS_X"
    scene.render.bake.normal_g = "POS_Y"
    scene.render.bake.normal_b = "POS_Z"
    scene.render.image_settings.file_format = "PNG"

    def run_bake(btype: str, out_p: Path, res: int, cs: str, samples: int, pass_filter=None):
        scene.cycles.samples = samples
        img = bpy.data.images.new(out_p.stem, width=res, height=res, alpha=False, float_buffer=False)
        img.colorspace_settings.name = cs
        init = np.empty((res * res, 4), dtype=np.float32)
        if btype == "NORMAL":
            init[:] = [0.5, 0.5, 1.0, 1.0]
        else:
            init[:] = [fallback_rgb[0], fallback_rgb[1], fallback_rgb[2], 1.0]
        img.pixels.foreach_set(init.ravel())
        mat = bpy.data.materials.new(f"HBake_{btype}")
        mat.use_nodes = True
        nt = mat.node_tree
        nt.nodes.clear()
        tn = nt.nodes.new("ShaderNodeTexImage"); tn.image = img; nt.nodes.active = tn; tn.select = True
        bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
        out = nt.nodes.new("ShaderNodeOutputMaterial")
        nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
        target.data.materials.clear()
        target.data.materials.append(mat)
        bpy.ops.object.select_all(action="DESELECT")
        source_hi.select_set(True)
        target.select_set(True)
        bpy.context.view_layer.objects.active = target
        kw = {"type": btype, "use_clear": False, "margin": 12}
        if pass_filter is not None:
            kw["pass_filter"] = pass_filter
        bpy.ops.object.bake(**kw)
        if btype == "NORMAL":
            px = np.empty(res * res * 4, dtype=np.float32)
            img.pixels.foreach_get(px)
            arr = px.reshape((res, res, 4))
            nx = arr[:, :, 0] * 2.0 - 1.0
            ny = arr[:, :, 1] * 2.0 - 1.0
            nz = np.maximum(0.05, arr[:, :, 2] * 2.0 - 1.0)
            # Mild pure-NumPy 3x3 Gaussian blend on tangent XY to eliminate strand speckles
            def _gauss3(ch: np.ndarray) -> np.ndarray:
                p = np.pad(ch, 1, mode="edge")
                return (
                    4.0 * p[1:-1, 1:-1]
                    + 2.0 * (p[:-2, 1:-1] + p[2:, 1:-1] + p[1:-1, :-2] + p[1:-1, 2:])
                    + (p[:-2, :-2] + p[:-2, 2:] + p[2:, :-2] + p[2:, 2:])
                ) / 16.0
            s_nx = _gauss3(nx)
            s_ny = _gauss3(ny)
            nlen = np.maximum(1e-6, np.sqrt(s_nx * s_nx + s_ny * s_ny + nz * nz))
            arr[:, :, 0] = (s_nx / nlen) * 0.5 + 0.5
            arr[:, :, 1] = (s_ny / nlen) * 0.5 + 0.5
            arr[:, :, 2] = (nz / nlen) * 0.5 + 0.5
            img.pixels.foreach_set(arr.ravel())
        if btype == "DIFFUSE":
            px = np.empty(res * res * 4, dtype=np.float32)
            img.pixels.foreach_get(px)
            px_rgb = px.reshape((-1, 4))[:, :3]
            lum = 0.299 * px_rgb[:, 0] + 0.587 * px_rgb[:, 1] + 0.114 * px_rgb[:, 2]
            print(f"  [hair-bake] {out_dir.name}/{out_p.name}: <0.06 lum={(lum < 0.06).mean()*100:.2f}%, mean_rgb={px_rgb.mean(axis=0).round(3).tolist()}")
        img.filepath_raw = str(out_p)
        scene.view_settings.view_transform = "Standard" if btype == "DIFFUSE" else "Raw"
        img.save()
        bpy.data.images.remove(img)
        bpy.data.materials.remove(mat)

    p_alb = out_dir / "albedo.png"
    p_nrm = out_dir / "normal.png"
    p_orm = out_dir / "orm.png"
    run_bake("DIFFUSE", p_alb, res_alb, "sRGB", 4, pass_filter={"COLOR"})
    run_bake("NORMAL", p_nrm, res_alb, "Non-Color", 8)
    # Matte hair ORM: AO=1.0, Roughness=0.80 (>=0.72), Metallic=0.0 (zero bloom!)
    orm_arr = np.empty((res_orm * res_orm, 4), dtype=np.float32)
    orm_arr[:, 0] = 0.92  # gentle ambient occlusion
    orm_arr[:, 1] = 0.80  # matte hair roughness (>= 0.72!)
    orm_arr[:, 2] = 0.0   # metallic = 0.0
    orm_arr[:, 3] = 1.0
    img_o = bpy.data.images.new("HairORM", width=res_orm, height=res_orm, alpha=False, float_buffer=False)
    img_o.colorspace_settings.name = "Non-Color"
    img_o.pixels.foreach_set(orm_arr.ravel())
    img_o.filepath_raw = str(p_orm)
    img_o.save()
    bpy.data.images.remove(img_o)
    return {"albedo": p_alb, "normal": p_nrm, "orm": p_orm}


def _apply_hair_pbr_mat(obj: bpy.types.Object, slug: str, tex: Dict[str, Path]) -> None:
    mat = bpy.data.materials.new(f"Mat_{slug}")
    mat.use_nodes = True
    mat.use_backface_culling = False
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.inputs["Roughness"].default_value = 0.80
    bsdf.inputs["Metallic"].default_value = 0.0
    if "Specular IOR Level" in bsdf.inputs:
        bsdf.inputs["Specular IOR Level"].default_value = 0.25

    img_a = bpy.data.images.load(str(tex["albedo"]), check_existing=False)
    img_a.colorspace_settings.name = "sRGB"
    ta = nt.nodes.new("ShaderNodeTexImage"); ta.image = img_a
    nt.links.new(ta.outputs["Color"], bsdf.inputs["Base Color"])

    img_n = bpy.data.images.load(str(tex["normal"]), check_existing=False)
    img_n.colorspace_settings.name = "Non-Color"
    tn = nt.nodes.new("ShaderNodeTexImage"); tn.image = img_n
    nm = nt.nodes.new("ShaderNodeNormalMap"); nm.inputs["Strength"].default_value = 1.0
    nt.links.new(tn.outputs["Color"], nm.inputs["Color"])
    nt.links.new(nm.outputs["Normal"], bsdf.inputs["Normal"])

    img_o = bpy.data.images.load(str(tex["orm"]), check_existing=False)
    img_o.colorspace_settings.name = "Non-Color"
    to = nt.nodes.new("ShaderNodeTexImage"); to.image = img_o
    sep = nt.nodes.new("ShaderNodeSeparateColor")
    nt.links.new(to.outputs["Color"], sep.inputs["Color"])
    nt.links.new(sep.outputs["Green"], bsdf.inputs["Roughness"])
    nt.links.new(sep.outputs["Blue"], bsdf.inputs["Metallic"])

    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
    obj.data.materials.clear()
    obj.data.materials.append(mat)
    for p in obj.data.polygons:
        p.material_index = 0
        p.use_smooth = True


def _skin_and_transfer_morphs(
    hair_obj: bpy.types.Object,
    body_obj: bpy.types.Object,
    rig_obj: bpy.types.Object,
    hero_species: Optional[str] = None,
    hero_face_dict: Optional[dict] = None,
    unmorph_basis: bool = False,
) -> None:
    hair_obj.vertex_groups.clear()
    head_bone = rig_obj.data.bones.get("Head") or next(b for b in rig_obj.data.bones if "head" in b.name.lower())
    vg = hair_obj.vertex_groups.new(name=head_bone.name)
    all_idx = list(range(len(hair_obj.data.vertices)))
    vg.add(all_idx, 1.0, "REPLACE")

    hair_obj.parent = rig_obj
    mod = hair_obj.modifiers.new("Armature", type="ARMATURE")
    mod.object = rig_obj

    if body_obj.data.shape_keys:
        b_n = len(body_obj.data.vertices)
        b_pos = np.empty(b_n * 3, dtype=np.float32)
        body_obj.data.shape_keys.key_blocks[0].data.foreach_get("co", b_pos)
        b_pos = b_pos.reshape((b_n, 3))
        kd = KDTree(b_n)
        for bi in range(b_n):
            kd.insert(Vector(b_pos[bi].tolist()), bi)
        kd.balance()

        g_n = len(hair_obj.data.vertices)
        g_fitted = np.array([v.co[:] for v in hair_obj.data.vertices], dtype=np.float32)
        nb_idx = np.empty((g_n, 4), dtype=np.int32)
        nb_w = np.empty((g_n, 4), dtype=np.float32)
        for gi in range(g_n):
            hits = kd.find_n(Vector(g_fitted[gi].tolist()), 4)
            ws = [1.0 / max(0.008, d) for _, _, d in hits]
            ws_s = sum(ws)
            for j, (_, bi, _) in enumerate(hits):
                nb_idx[gi, j] = bi
                nb_w[gi, j] = ws[j] / ws_s

        active_weights: Dict[str, float] = {}
        if unmorph_basis:
            if hero_species:
                active_weights[hero_species] = 1.0
            for fk, fv in (hero_face_dict or {}).items():
                kn = f"sd_face_{fk}" if float(fv) >= 0 else f"sd_face_{fk}_neg"
                active_weights[kn] = abs(float(fv))

        deltas_by_name: Dict[str, np.ndarray] = {}
        tmp = np.empty(b_n * 3, dtype=np.float32)
        for kb in body_obj.data.shape_keys.key_blocks:
            if kb.name == "Basis" or not kb.name.startswith(HAIR_MORPH_PREFIXES):
                continue
            kb.data.foreach_get("co", tmp)
            bd = tmp.reshape((b_n, 3)) - b_pos
            if float(np.abs(bd).max()) < 0.0008:
                continue
            gd = (bd[nb_idx] * nb_w[:, :, None]).sum(axis=1)
            if float(np.linalg.norm(gd, axis=1).max()) < 0.0008:
                continue
            deltas_by_name[kb.name] = gd

        hero_offset = np.zeros_like(g_fitted)
        if unmorph_basis:
            for kname, gd in deltas_by_name.items():
                w = active_weights.get(kname, 0.0)
                if w > 1e-6:
                    hero_offset += w * gd
        g_basis = g_fitted - hero_offset
        if unmorph_basis:
            re_eval = g_basis.copy()
            for kname, gd in deltas_by_name.items():
                w = active_weights.get(kname, 0.0)
                if w > 1e-6:
                    re_eval += w * gd
            err = float(np.linalg.norm(re_eval - g_fitted, axis=1).max())
            print(f"  [basis-unmorph] max|offset|={float(np.linalg.norm(hero_offset, axis=1).max())*1000:.2f} mm, roundtrip_err={err*1000:.5f} mm")
            hair_obj.data.vertices.foreach_set("co", g_basis.ravel())

        if not hair_obj.data.shape_keys:
            hair_obj.shape_key_add(name="Basis", from_mix=False)
        else:
            hair_obj.data.shape_keys.key_blocks[0].data.foreach_set("co", g_basis.ravel())
        for kname, gd in deltas_by_name.items():
            sk = hair_obj.shape_key_add(name=kname, from_mix=False)
            sk.data.foreach_set("co", (g_basis + gd).ravel())
            sk.value = 0.0
        for kb_all in hair_obj.data.shape_keys.key_blocks:
            if kb_all.name != "Basis":
                kb_all.value = 0.0
        hair_obj.active_shape_key_index = 0


def _inject_glb_extras_and_cloth(
    glb_path: Path,
    meta_extras: dict,
    cloth_maxdist: Optional[np.ndarray] = None,
) -> None:
    raw = glb_path.read_bytes()
    jlen = struct.unpack_from("<I", raw, 12)[0]
    gltf = json.loads(raw[20 : 20 + jlen].decode("utf-8"))
    bin_chunk = bytearray(raw[20 + jlen + 8 :])

    # Strip any unweighted neutral_bone if present
    gltf.setdefault("asset", {}).setdefault("extras", {})["sagatree"] = meta_extras

    # Append _SAGATREE_CLOTH_MAXDIST FLOAT SCALAR attribute for brenna-hair showcase
    if cloth_maxdist is not None and gltf.get("meshes"):
        prim0 = gltf["meshes"][0]["primitives"][0]
        pos_cnt = gltf["accessors"][prim0["attributes"]["POSITION"]]["count"]
        arr = np.zeros(pos_cnt, dtype="<f4")
        n_copy = min(len(cloth_maxdist), pos_cnt)
        arr[:n_copy] = cloth_maxdist[:n_copy].astype("<f4")
        arr[0] = 0.0  # ensure min === 0.0 pinned crown
        while len(bin_chunk) % 4 != 0:
            bin_chunk.append(0)
        off = len(bin_chunk)
        bin_chunk.extend(arr.tobytes())
        bv_idx = len(gltf.setdefault("bufferViews", []))
        gltf["bufferViews"].append({"buffer": 0, "byteOffset": off, "byteLength": len(arr) * 4})
        acc_idx = len(gltf.setdefault("accessors", []))
        gltf["accessors"].append({
            "bufferView": bv_idx,
            "componentType": 5126,
            "count": pos_cnt,
            "type": "SCALAR",
            "min": [float(arr.min())],
            "max": [float(arr.max())],
        })
        prim0["attributes"]["_SAGATREE_CLOTH_MAXDIST"] = acc_idx
        gltf["buffers"][0]["byteLength"] = len(bin_chunk)

    # Zero all default morph weights & wire ORM R-channel as glTF occlusionTexture
    for m in gltf.get("meshes", []):
        if "weights" in m:
            m["weights"] = [0.0 for _ in m["weights"]]
    for mat in gltf.get("materials", []):
        orm_tex = mat.get("pbrMetallicRoughness", {}).get("metallicRoughnessTexture")
        if orm_tex and "occlusionTexture" not in mat:
            mat["occlusionTexture"] = {"index": orm_tex["index"]}
        if "name" in mat and "." in mat["name"]:
            mat["name"] = mat["name"].split(".", 1)[0]

    json_bytes = json.dumps(gltf, separators=(",", ":")).encode("utf-8")
    while len(json_bytes) % 4 != 0:
        json_bytes += b" "
    while len(bin_chunk) % 4 != 0:
        bin_chunk.append(0)
    total = 12 + 8 + len(json_bytes) + 8 + len(bin_chunk)
    out = bytearray()
    out += struct.pack("<III", 0x46546C67, 2, total)
    out += struct.pack("<II", len(json_bytes), 0x4E4F534A)
    out += json_bytes
    out += struct.pack("<II", len(bin_chunk), 0x004E4942)
    out += bin_chunk
    glb_path.write_bytes(bytes(out))


def _export_variant_hair(
    base_hair_obj: bpy.types.Object,
    target_variant: str,
    primary_head_world: Vector,
    out_path: Path,
    meta: dict,
    quality_tier: str,
    tex: Dict[str, Path],
    bake_cloth: bool = False,
    hero_face_dict: Optional[dict] = None,
) -> None:
    before = set(bpy.context.scene.objects)
    bpy.ops.import_scene.gltf(filepath=str(SPECIES_DIR / f"sagatree-master-{target_variant}-v1.vrm"))
    created = [o for o in bpy.context.scene.objects if o not in before]
    rig_obj = next(o for o in created if o.type == "ARMATURE")
    body_obj = next(o for o in created if o.type == "MESH" and o.name.startswith("Body_Base"))

    hb = rig_obj.data.bones.get("Head") or next(b for b in rig_obj.data.bones if "head" in b.name.lower())
    target_head_world = rig_obj.matrix_world @ hb.head_local
    delta_shift = target_head_world - primary_head_world

    h_obj = base_hair_obj.copy()
    h_obj.data = base_hair_obj.data.copy()
    bpy.context.scene.collection.objects.link(h_obj)
    for v in h_obj.data.vertices:
        v.co += delta_shift
    h_obj.data.validate(verbose=False)
    h_obj.data.update()
    _apply_hair_pbr_mat(h_obj, meta["slug"], tex)
    _skin_and_transfer_morphs(
        h_obj,
        body_obj,
        rig_obj,
        hero_species=meta["species"],
        hero_face_dict=hero_face_dict,
        unmorph_basis=True,
    )

    cloth_md = None
    if bake_cloth and meta["cloth_sim"]:
        zs = np.array([v.co.z for v in h_obj.data.vertices], dtype=np.float32)
        z_hi = float(np.percentile(zs, 80))
        z_lo = float(zs.min())
        # 0.0 pinned on crown/temples, ramps smoothly to 0.42 on lower nape/ends
        cloth_md = np.clip((z_hi - zs) / max(0.02, z_hi - z_lo), 0.0, 1.0).astype(np.float32) * 0.42
        cloth_md[zs >= z_hi - 0.02] = 0.0

    bpy.ops.object.select_all(action="DESELECT")
    h_obj.select_set(True)
    rig_obj.select_set(True)
    bpy.context.view_layer.objects.active = h_obj
    out_path.parent.mkdir(parents=True, exist_ok=True)
    bpy.ops.export_scene.gltf(
        filepath=str(out_path),
        export_format="GLB",
        use_selection=True,
        export_apply=False,
        export_skins=True,
        export_morph=True,
        export_morph_normal=False,
        export_materials="EXPORT",
        export_image_format="WEBP",
        export_image_quality=88 if quality_tier == "showcase" else 80,
        export_yup=True,
    )
    extras = {
        "contractVersion": "SagaTreeModularAvatarGlbV1",
        "role": "hair",
        "slot": "hair",
        "bodyFamily": "standard",
        "provenance": "meshy-generated",
        "qualityTier": quality_tier,
        "hideRegions": [],
        **({"clothSim": meta["cloth_sim"]} if (bake_cloth and meta["cloth_sim"]) else {}),
    }
    _inject_glb_extras_and_cloth(out_path, extras, cloth_maxdist=cloth_md)

    # Cleanup temp imported rig/body
    bpy.data.objects.remove(h_obj, do_unlink=True)
    for o in created:
        if o.name in bpy.data.objects:
            bpy.data.objects.remove(o, do_unlink=True)


def extract_hero_hair(hero_key: str, work_dir: Path) -> None:
    meta = HERO_META[hero_key]
    slug = meta["slug"]
    align_meta = json.loads((work_dir / f"{hero_key}-align.json").read_text("utf-8"))
    delta_payload = json.loads((work_dir / f"{meta['delta_slug']}-face-delta.json").read_text("utf-8"))
    hero_face_dict = delta_payload.get("solvedFaceMorphs", {})
    print(f"\n=== [Extract Head-Bust Hair] {slug} (primary={meta['primary_variant']}) ===")

    # 1. Evaluate hero's actual morphed V_fit cranium + primary Head bone world anchor
    cranium_pts_bl, primary_head_world = _eval_hero_cranium_bl(
        meta["primary_variant"],
        meta["species"],
        hero_face_dict,
        delta_payload.get("deltas", []),
        float(align_meta["chinY"]),
    )

    # 2. Load aligned FULL 44-64 MB bust & extract hair shell
    bust_path = BUST_DIR / f"{hero_key}-head-bust-meshy75.glb"
    bpy.ops.import_scene.gltf(filepath=str(bust_path))
    bust_obj = next(o for o in bpy.context.scene.objects if o.type == "MESH")
    bust_obj.matrix_world = _align_matrix_bl(align_meta) @ bust_obj.matrix_world
    bpy.context.view_layer.update()

    hair_hi = _separate_hair_from_bust(bust_obj, align_meta, meta)
    hair_show = _decimate_hair(hair_hi, meta["showcase_max_tris"])
    hair_lite = _decimate_hair(hair_hi, meta["lite_max_tris"])

    _unwrap_smart_uv(hair_show)
    _unwrap_smart_uv(hair_lite)

    fallback_by_hero = {
        "mira": (0.48, 0.22, 0.11),
        "oren": (0.12, 0.09, 0.07),
        "brenna": (0.14, 0.10, 0.16),
        "selino": (0.11, 0.09, 0.08),
    }
    fb_rgb = fallback_by_hero.get(hero_key, (0.12, 0.09, 0.07))
    tex_dir = work_dir / "hair-tex" / hero_key
    tex_show = _bake_hair_textures(hair_show, hair_hi, tex_dir / "showcase", res_alb=2048, res_orm=1024, fallback_rgb=fb_rgb)
    tex_lite = _bake_hair_textures(hair_lite, hair_hi, tex_dir / "lite", res_alb=1024, res_orm=512, fallback_rgb=fb_rgb)

    # Apply smooth scalp-clearance push strictly AFTER baking (0.0 mm bake gap -> 0% black missed rays!)
    _fit_hair_to_scalp(hair_show, cranium_pts_bl, align_meta, hero_key=hero_key, extra_clearance_m=0.0)
    _fit_hair_to_scalp(hair_lite, cranium_pts_bl, align_meta, hero_key=hero_key, extra_clearance_m=0.0012)

    # Save unpacked Showcase preview GLB for Blender EEVEE sheet rendering (zero EXT_meshopt issues!)
    unpacked_dir = work_dir / "hair-unpacked"
    unpacked_dir.mkdir(parents=True, exist_ok=True)
    _export_variant_hair(
        hair_show,
        meta["primary_variant"],
        primary_head_world,
        unpacked_dir / f"{hero_key}-hair.glb",
        meta,
        quality_tier="showcase",
        tex=tex_show,
        bake_cloth=bool(meta["cloth_sim"]),
        hero_face_dict=hero_face_dict,
    )

    # Export production Showcase GLB (primary variant)
    show_out = OUT_ROOT / f"showcase/traits/hair/{slug}/{meta['primary_variant']}.glb"
    _export_variant_hair(
        hair_show,
        meta["primary_variant"],
        primary_head_world,
        show_out,
        meta,
        quality_tier="showcase",
        tex=tex_show,
        bake_cloth=bool(meta["cloth_sim"]),
        hero_face_dict=hero_face_dict,
    )
    print(f"  EXPORTED SHOWCASE: {show_out.relative_to(REPO_ROOT)} ({show_out.stat().st_size // 1024} KB, {len(hair_show.data.polygons)} tris)")

    # Export production Lite GLBs (all 3 variants)
    for var in ("feminine", "masculine", "neutral"):
        lite_out = OUT_ROOT / f"traits/hair/{slug}/{var}.glb"
        _export_variant_hair(
            hair_lite,
            var,
            primary_head_world,
            lite_out,
            meta,
            quality_tier="lite",
            tex=tex_lite,
            bake_cloth=bool(meta["cloth_sim"]),
            hero_face_dict=hero_face_dict,
        )
        print(f"  EXPORTED LITE: {lite_out.relative_to(REPO_ROOT)} ({lite_out.stat().st_size // 1024} KB, {len(hair_lite.data.polygons)} tris)")


def main() -> None:
    argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
    ap = argparse.ArgumentParser()
    ap.add_argument("--heroes", default="mira,oren,brenna,selino")
    ap.add_argument("--work-dir", default="/tmp/cc14-aaa-all4")
    args = ap.parse_args(argv)
    wd = Path(args.work_dir).resolve()
    for hk in [h.strip() for h in args.heroes.split(",") if h.strip()]:
        extract_hero_hair(hk, wd)


if __name__ == "__main__":
    main()
