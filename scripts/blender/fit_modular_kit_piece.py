#!/usr/bin/env python3
"""
fit_modular_kit_piece.py — BBB-Engine Modular 3D Kit Piece Normalizer (#1569).

Analogous to `fit_modular_garment.py` / `fit_rigid_equipment.py`, this headless
Blender 5.x script normalizes modular building/prop GLBs onto the canonical
SagaTree BBB grid (2.0m x 3.0m x 0.25m) with:
  - < 1.0 mm boundary plane snap & post-export glTF accessor verification (fail-closed)
  - exact Blender Z-up -> glTF Y-up pivot mapping
  - matte PBR roughness/metallic calibration (linked ORM textures AND scalar BSDF inputs)
  - dual-LOD export (lod0 + lod1) with post-decimation boundary re-snap
  - embedded `asset.extras.sagatree.bbb` contract (`SagaTreeBbbKitPieceV1`)

Zero paid Meshy API calls.
"""
from __future__ import annotations

import argparse
import json
import math
import shutil
import struct
import subprocess
import sys
import tempfile
from pathlib import Path
from typing import Dict, List, Optional, Tuple

import bpy
import numpy as np
from mathutils import Vector

CONTRACT_VERSION = "SagaTreeBbbKitPieceV1"
DEFAULT_KIT_ID = "euro-dornell-v1"

# Must stay aligned with BBB_MATERIAL_PBR_PRESETS in src/domains/bbb/grid-and-sockets.ts
MATERIAL_PBR_PRESETS: Dict[str, Dict[str, float]] = {
    "plaster_stone": {
        "min_roughness": 0.78,
        "max_roughness": 0.94,
        "max_metallic": 0.05,
        "default_roughness": 0.86,
        "default_metallic": 0.0,
    },
    "brick_masonry": {
        "min_roughness": 0.76,
        "max_roughness": 0.94,
        "max_metallic": 0.05,
        "default_roughness": 0.85,
        "default_metallic": 0.0,
    },
    "timber_wood": {
        "min_roughness": 0.68,
        "max_roughness": 0.88,
        "max_metallic": 0.08,
        "default_roughness": 0.78,
        "default_metallic": 0.02,
    },
    "roof_slate": {
        "min_roughness": 0.62,
        "max_roughness": 0.84,
        "max_metallic": 0.12,
        "default_roughness": 0.74,
        "default_metallic": 0.05,
    },
    "wrought_iron": {
        "min_roughness": 0.34,
        "max_roughness": 0.62,
        "max_metallic": 0.85,
        "default_roughness": 0.46,
        "default_metallic": 0.78,
    },
    "civic_mixed": {
        "min_roughness": 0.65,
        "max_roughness": 0.92,
        "max_metallic": 0.25,
        "default_roughness": 0.80,
        "default_metallic": 0.08,
    },
}


def parse_args() -> argparse.Namespace:
    argv = sys.argv
    argv = argv[argv.index("--") + 1 :] if "--" in argv else []
    p = argparse.ArgumentParser(description="Normalize modular BBB kit pieces onto the 2x3m grid.")
    p.add_argument("--input", type=Path, help="Input GLB path")
    p.add_argument("--piece-id", default="", help="Canonical piece ID")
    p.add_argument("--kit-id", default=DEFAULT_KIT_ID)
    p.add_argument("--pillar", default="building", choices=["building", "asset", "garment"])
    p.add_argument("--category", default="wall")
    p.add_argument("--nominal-size", default="2.0,3.0,0.25", help="glTF W,H,D in meters")
    p.add_argument("--footprint-units", default="", help="Optional grid units W,H,D")
    p.add_argument(
        "--pivot-rule",
        default="bottom_center_front_flush",
        choices=["bottom_center_front_flush", "bottom_center", "bottom_corner_min", "socket_origin"],
    )
    p.add_argument("--material-preset", default="plaster_stone", choices=sorted(MATERIAL_PBR_PRESETS.keys()))
    p.add_argument("--uniform-scale", action="store_true")
    p.add_argument("--snap-band-m", type=float, default=0.008)
    p.add_argument("--tolerance-mm", type=float, default=1.0)
    p.add_argument("--lod0-max-tris", type=int, default=4000)
    p.add_argument("--lod1-max-tris", type=int, default=900)
    p.add_argument("--tex-size", type=int, default=1024)
    p.add_argument("--tex-quality", type=int, default=82)
    p.add_argument("--provenance", default="meshy-generated")
    p.add_argument("--spec", type=Path, help="JSON spec file for a single piece")
    p.add_argument("--kit-manifest", type=Path, help="JSON manifest for batch normalization")
    p.add_argument("--out-dir", type=Path, required=True)
    p.add_argument("--fixture-smoke-test", type=Path, help="Imported Meshy/artist GLB fixture for smoke testing")
    return p.parse_args(argv)


def parse_vec3(raw: str) -> Tuple[float, float, float]:
    parts = [float(x.strip()) for x in raw.split(",")]
    if len(parts) != 3 or any(not math.isfinite(v) or v <= 0.0 for v in parts):
        raise ValueError(f"Expected 3 positive finite floats, got: {raw}")
    return (parts[0], parts[1], parts[2])


def derive_footprint_units(nominal: Tuple[float, float, float]) -> Tuple[int, int, int]:
    w, h, d = nominal
    return (max(1, round(w / 2.0)), max(1, round(h / 3.0)), max(1, round(d / 2.0)))


def target_blender_bounds(
    nominal_gltf: Tuple[float, float, float],
    pivot_rule: str,
) -> Tuple[Tuple[float, float], Tuple[float, float], Tuple[float, float]]:
    """
    Blender Z-up -> glTF Y-up (`export_yup=True`) maps (x, y, z) -> (x, z, -y).
    Returns ((bx_min, bx_max), (by_min, by_max), (bz_min, bz_max)).
    """
    w, h, d = nominal_gltf
    if pivot_rule == "bottom_center_front_flush":
        # glTF Z in [-D, 0] -> Blender Y in [0, +D] (exterior face flush at glTF Z = 0)
        return ((-w * 0.5, w * 0.5), (0.0, d), (0.0, h))
    if pivot_rule == "bottom_corner_min":
        # glTF X in [0, W], Y in [0, H], Z in [0, D] -> Blender Y in [-D, 0]
        return ((0.0, w), (-d, 0.0), (0.0, h))
    # bottom_center & socket_origin
    return ((-w * 0.5, w * 0.5), (-d * 0.5, d * 0.5), (0.0, h))


def blender_bounds_to_gltf(
    bounds_b: Tuple[Tuple[float, float], Tuple[float, float], Tuple[float, float]],
) -> Tuple[Tuple[float, float], Tuple[float, float], Tuple[float, float]]:
    (bx0, bx1), (by0, by1), (bz0, bz1) = bounds_b
    return ((bx0, bx1), (bz0, bz1), (-by1, -by0))


def blender_image_to_numpy(img: bpy.types.Image) -> np.ndarray:
    w, h = img.size[0], img.size[1]
    buf = np.empty(w * h * 4, dtype=np.float32)
    img.pixels.foreach_get(buf)
    return buf.reshape((h, w, 4))[::-1].copy()


def resize_np_bilinear(img: np.ndarray, out_h: int, out_w: int) -> np.ndarray:
    in_h, in_w = img.shape[:2]
    if in_h == out_h and in_w == out_w:
        return img
    ys = np.linspace(0, in_h - 1, out_h, dtype=np.float32)
    xs = np.linspace(0, in_w - 1, out_w, dtype=np.float32)
    y0 = np.floor(ys).astype(np.int32)
    x0 = np.floor(xs).astype(np.int32)
    y1 = np.minimum(y0 + 1, in_h - 1)
    x1 = np.minimum(x0 + 1, in_w - 1)
    wy = (ys - y0)[:, None, None]
    wx = (xs - x0)[None, :, None]
    top = img[y0][:, x0] * (1.0 - wx) + img[y0][:, x1] * wx
    bot = img[y1][:, x0] * (1.0 - wx) + img[y1][:, x1] * wx
    return (top * (1.0 - wy) + bot * wy).astype(np.float32)


def save_np_jpeg(rgb: np.ndarray, out_path: Path, quality: int = 82, colorspace: str = "sRGB") -> Path:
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
        img.filepath_raw = str(out_path)
        img.file_format = "JPEG"
        img.save()
        return out_path
    finally:
        if tmp_png.exists():
            tmp_png.unlink()
        bpy.data.images.remove(img)


def save_np_rgba_png(rgba: np.ndarray, out_path: Path, colorspace: str = "sRGB") -> Path:
    h, w = rgba.shape[:2]
    data = np.clip(rgba, 0.0, 1.0)[::-1].astype(np.float32)
    img = bpy.data.images.new(out_path.name, width=w, height=h, alpha=True)
    try:
        img.colorspace_settings.name = colorspace
        img.pixels.foreach_set(data.ravel())
        img.filepath_raw = str(out_path)
        img.file_format = "PNG"
        img.save()
        return out_path
    finally:
        bpy.data.images.remove(img)


def find_linked_image(bsdf, socket_name: str) -> Optional[bpy.types.Image]:
    sock = bsdf.inputs.get(socket_name)
    if not sock or not sock.is_linked:
        return None
    visited = set()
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


def find_socket_multiply_factor(bsdf, socket_name: str) -> float:
    sock = bsdf.inputs.get(socket_name)
    if not sock or not sock.is_linked:
        return 1.0
    factor = 1.0
    visited = set()
    queue = [sock.links[0].from_node]
    while queue:
        cur = queue.pop(0)
        if cur in visited:
            continue
        visited.add(cur)
        if cur.type == "MATH" and cur.operation == "MULTIPLY":
            for inp in cur.inputs:
                if inp.is_linked:
                    queue.append(inp.links[0].from_node)
                elif hasattr(inp, "default_value"):
                    factor *= float(inp.default_value)
            continue
        for inp in cur.inputs:
            if inp.is_linked:
                queue.append(inp.links[0].from_node)
    return factor


def find_base_color_factor(bsdf) -> Tuple[float, float, float, float]:
    sock = bsdf.inputs.get("Base Color")
    if not sock or not sock.is_linked:
        col = sock.default_value if sock else (1.0, 1.0, 1.0, 1.0)
        return (float(col[0]), float(col[1]), float(col[2]), float(col[3]))
    factor = [1.0, 1.0, 1.0, 1.0]
    visited = set()
    queue = [sock.links[0].from_node]
    while queue:
        cur = queue.pop(0)
        if cur in visited:
            continue
        visited.add(cur)
        if cur.type == "MIX" and getattr(cur, "data_type", "") == "RGBA" and getattr(cur, "blend_type", "") == "MULTIPLY":
            fac = float(cur.inputs["Factor"].default_value) if "Factor" in cur.inputs and not cur.inputs["Factor"].is_linked else 1.0
            if fac > 0.0:
                for name in ("A", "B"):
                    inp = cur.inputs.get(name)
                    if inp is None:
                        continue
                    if inp.is_linked:
                        queue.append(inp.links[0].from_node)
                    else:
                        c = inp.default_value
                        for i in range(4):
                            factor[i] *= (1.0 - fac) + fac * float(c[i])
            continue
        for inp in cur.inputs:
            if inp.is_linked:
                queue.append(inp.links[0].from_node)
    return (factor[0], factor[1], factor[2], factor[3])


def calibrate_material_matte(
    obj: bpy.types.Object,
    preset_id: str,
    work_dir: Path,
    tex_size: int,
    quality: int,
) -> Dict[str, object]:
    preset = MATERIAL_PBR_PRESETS[preset_id]
    min_r = float(preset["min_roughness"])
    max_r = float(preset["max_roughness"])
    max_m = float(preset["max_metallic"])
    def_r = float(preset["default_roughness"])
    def_m = float(preset["default_metallic"])

    report: Dict[str, object] = {
        "preset": preset_id,
        "minRoughness": min_r,
        "maxRoughness": max_r,
        "maxMetallic": max_m,
        "mode": "scalar",
    }
    if not obj.data.materials:
        mat = bpy.data.materials.new(name=f"Mat_{obj.name}")
        mat.use_nodes = True
        bsdf = mat.node_tree.nodes.get("Principled BSDF")
        bsdf.inputs["Base Color"].default_value = (0.76, 0.72, 0.65, 1.0)
        bsdf.inputs["Roughness"].default_value = def_r
        bsdf.inputs["Metallic"].default_value = def_m
        obj.data.materials.append(mat)
        return report

    work_dir.mkdir(parents=True, exist_ok=True)
    for m_idx, mat in enumerate(obj.data.materials):
        if mat is None or not mat.use_nodes:
            continue
        bsdf = next((n for n in mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED"), None)
        if bsdf is None:
            continue

        r_img = find_linked_image(bsdf, "Roughness")
        m_img = find_linked_image(bsdf, "Metallic")
        base_img = find_linked_image(bsdf, "Base Color")
        norm_img = find_linked_image(bsdf, "Normal")

        if base_img or r_img or m_img or norm_img:
            report["mode"] = "textured_orm"
            tex_dir = work_dir / f"mat_{m_idx}"
            tex_dir.mkdir(parents=True, exist_ok=True)
            base_path = None
            base_has_alpha = False
            orm_path = None
            norm_path = None
            alpha_linked = bool(bsdf.inputs.get("Alpha") and bsdf.inputs["Alpha"].is_linked)
            if base_img:
                base_rgba = resize_np_bilinear(blender_image_to_numpy(base_img), tex_size, tex_size)
                base_has_alpha = alpha_linked or bool(float(base_rgba[:, :, 3].min()) < 0.999)
                if base_has_alpha:
                    base_path = save_np_rgba_png(base_rgba, tex_dir / "base.png", colorspace="sRGB")
                    report["preservedAlpha"] = True
                else:
                    base_path = save_np_jpeg(base_rgba[:, :, :3], tex_dir / "base.jpg", quality=quality, colorspace="sRGB")
            aux_sz = min(512, tex_size)
            if norm_img:
                nrm_sz = resize_np_bilinear(blender_image_to_numpy(norm_img)[:, :, :3], aux_sz, aux_sz)
                norm_path = save_np_jpeg(nrm_sz, tex_dir / "normal.jpg", quality=quality, colorspace="Non-Color")
            if r_img or m_img:
                ref = r_img or m_img
                arr = resize_np_bilinear(blender_image_to_numpy(ref)[:, :, :3], aux_sz, aux_sz)
                r_factor = find_socket_multiply_factor(bsdf, "Roughness") if r_img else 1.0
                m_factor = find_socket_multiply_factor(bsdf, "Metallic") if m_img else 1.0
                ao = np.clip(arr[:, :, 0], 0.30, 1.0)
                rough = np.clip(arr[:, :, 1] * r_factor, min_r, max_r)
                metal = np.clip(arr[:, :, 2] * m_factor, 0.0, max_m)
                orm_path = save_np_jpeg(np.stack([ao, rough, metal], axis=-1), tex_dir / "orm.jpg", quality=quality, colorspace="Non-Color")
                report["clampedRoughnessMin"] = float(rough.min())
                report["clampedRoughnessMax"] = float(rough.max())
                report["clampedMetallicMax"] = float(metal.max())

            base_col = tuple(bsdf.inputs["Base Color"].default_value[:])
            base_factor = find_base_color_factor(bsdf) if base_img else (1.0, 1.0, 1.0, 1.0)
            scalar_r = float(np.clip(bsdf.inputs["Roughness"].default_value, min_r, max_r))
            scalar_m = float(np.clip(bsdf.inputs["Metallic"].default_value, 0.0, max_m))
            nt = mat.node_tree
            nt.nodes.clear()
            out_node = nt.nodes.new("ShaderNodeOutputMaterial")
            new_bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
            nt.links.new(new_bsdf.outputs["BSDF"], out_node.inputs["Surface"])

            def load_packed(p: Path, cs: str) -> bpy.types.Image:
                img = bpy.data.images.load(str(p), check_existing=False)
                img.colorspace_settings.name = cs
                img.pack()
                return img

            if base_path:
                tn = nt.nodes.new("ShaderNodeTexImage")
                tn.image = load_packed(base_path, "sRGB")
                if any(abs(c - 1.0) > 1e-4 for c in base_factor[:3]):
                    mix = nt.nodes.new("ShaderNodeMix")
                    mix.data_type = "RGBA"
                    mix.blend_type = "MULTIPLY"
                    mix.inputs["Factor"].default_value = 1.0
                    mix.inputs["B"].default_value = base_factor
                    nt.links.new(tn.outputs["Color"], mix.inputs["A"])
                    nt.links.new(mix.outputs["Result"], new_bsdf.inputs["Base Color"])
                    report["preservedBaseColorFactor"] = [round(c, 4) for c in base_factor]
                else:
                    nt.links.new(tn.outputs["Color"], new_bsdf.inputs["Base Color"])
                if base_has_alpha:
                    nt.links.new(tn.outputs["Alpha"], new_bsdf.inputs["Alpha"])
            else:
                new_bsdf.inputs["Base Color"].default_value = base_col
            if orm_path:
                tn = nt.nodes.new("ShaderNodeTexImage")
                tn.image = load_packed(orm_path, "Non-Color")
                sep = nt.nodes.new("ShaderNodeSeparateColor")
                nt.links.new(tn.outputs["Color"], sep.inputs["Color"])
                nt.links.new(sep.outputs["Green"], new_bsdf.inputs["Roughness"])
                nt.links.new(sep.outputs["Blue"], new_bsdf.inputs["Metallic"])
            else:
                new_bsdf.inputs["Roughness"].default_value = scalar_r
                new_bsdf.inputs["Metallic"].default_value = scalar_m
            if norm_path:
                tn = nt.nodes.new("ShaderNodeTexImage")
                tn.image = load_packed(norm_path, "Non-Color")
                nm = nt.nodes.new("ShaderNodeNormalMap")
                nt.links.new(tn.outputs["Color"], nm.inputs["Color"])
                nt.links.new(nm.outputs["Normal"], new_bsdf.inputs["Normal"])
        else:
            raw_r = float(bsdf.inputs["Roughness"].default_value)
            raw_m = float(bsdf.inputs["Metallic"].default_value)
            clamped_r = float(np.clip(raw_r, min_r, max_r))
            clamped_m = float(np.clip(raw_m, 0.0, max_m))
            bsdf.inputs["Roughness"].default_value = clamped_r
            bsdf.inputs["Metallic"].default_value = clamped_m
            report["clampedRoughness"] = clamped_r
            report["clampedMetallic"] = clamped_m
    return report


def import_single_mesh(src: Path) -> bpy.types.Object:
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=str(src))
    meshes = [o for o in bpy.data.objects if o.type == "MESH"]
    if not meshes:
        raise RuntimeError(f"No mesh found in {src}")
    bpy.ops.object.select_all(action="DESELECT")
    for o in meshes:
        o.select_set(True)
    bpy.context.view_layer.objects.active = meshes[0]
    if len(meshes) > 1:
        bpy.ops.object.join()
    obj = bpy.context.view_layer.objects.active
    world_mat = obj.matrix_world.copy()
    obj.parent = None
    obj.matrix_world = world_mat
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    return obj


def perturb_imported_fixture(obj: bpy.types.Object) -> None:
    """Apply transform drift and glossy BSDF test values onto an imported artist/Meshy mesh."""
    for v in obj.data.vertices:
        v.co.x = v.co.x * 1.04 + 0.37
        v.co.y = v.co.y * 1.08 - 0.19
        v.co.z = v.co.z * 0.97 + 0.23
    obj.data.update()

    # Replace with scalar glossy BSDF so matte PBR clamping is exercised deterministically.
    obj.data.materials.clear()
    mat = bpy.data.materials.new("Mat_GlossyTest")
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = (0.85, 0.81, 0.74, 1.0)
    bsdf.inputs["Roughness"].default_value = 0.05
    bsdf.inputs["Metallic"].default_value = 0.45
    obj.data.materials.append(mat)


def normalize_and_snap(
    obj: bpy.types.Object,
    nominal_gltf: Tuple[float, float, float],
    pivot_rule: str,
    uniform_scale: bool,
    snap_band_m: float,
) -> Tuple[Tuple[float, float], Tuple[float, float], Tuple[float, float]]:
    bounds_b = target_blender_bounds(nominal_gltf, pivot_rule)
    (tx0, tx1), (ty0, ty1), (tz0, tz1) = bounds_b
    tw, td, th = tx1 - tx0, ty1 - ty0, tz1 - tz0

    co = np.array([v.co[:] for v in obj.data.vertices], dtype=np.float64)
    if not np.isfinite(co).all():
        raise RuntimeError(f"Non-finite vertex coordinates in {obj.name}")
    mn = co.min(axis=0)
    mx = co.max(axis=0)
    ext = np.maximum(mx - mn, 1e-6)

    if uniform_scale:
        s = th / ext[2]
        cx = 0.5 * (mn[0] + mx[0])
        cy = 0.5 * (mn[1] + mx[1])
        co[:, 0] = (co[:, 0] - cx) * s + 0.5 * (tx0 + tx1)
        if pivot_rule == "bottom_center_front_flush":
            co[:, 1] = (co[:, 1] - mn[1]) * s + ty0
        else:
            co[:, 1] = (co[:, 1] - cy) * s + 0.5 * (ty0 + ty1)
        co[:, 2] = (co[:, 2] - mn[2]) * s + tz0
    else:
        co[:, 0] = (co[:, 0] - mn[0]) * (tw / ext[0]) + tx0
        co[:, 1] = (co[:, 1] - mn[1]) * (td / ext[1]) + ty0
        co[:, 2] = (co[:, 2] - mn[2]) * (th / ext[2]) + tz0

    snap_vertices_to_bounds(co, bounds_b, snap_band_m, uniform_scale=uniform_scale)
    for i, v in enumerate(obj.data.vertices):
        v.co = Vector((float(co[i, 0]), float(co[i, 1]), float(co[i, 2])))
    obj.data.update()
    return bounds_b


def snap_vertices_to_bounds(
    co: np.ndarray,
    bounds_b: Tuple[Tuple[float, float], Tuple[float, float], Tuple[float, float]],
    snap_band_m: float,
    uniform_scale: bool,
) -> None:
    (tx0, tx1), (ty0, ty1), (tz0, tz1) = bounds_b
    # Always snap ground plane (Z min)
    z_mask = np.abs(co[:, 2] - tz0) <= snap_band_m
    co[z_mask, 2] = tz0
    if not uniform_scale:
        co[np.abs(co[:, 2] - tz1) <= snap_band_m, 2] = tz1
        co[np.abs(co[:, 0] - tx0) <= snap_band_m, 0] = tx0
        co[np.abs(co[:, 0] - tx1) <= snap_band_m, 0] = tx1
        co[np.abs(co[:, 1] - ty0) <= snap_band_m, 1] = ty0
        co[np.abs(co[:, 1] - ty1) <= snap_band_m, 1] = ty1
        # Hard-clamp residual drift outside nominal envelope
        co[:, 0] = np.clip(co[:, 0], tx0, tx1)
        co[:, 1] = np.clip(co[:, 1], ty0, ty1)
        co[:, 2] = np.clip(co[:, 2], tz0, tz1)
    else:
        co[:, 2] = np.maximum(co[:, 2], tz0)


def count_tris(obj: bpy.types.Object) -> int:
    return sum(max(1, len(p.vertices) - 2) for p in obj.data.polygons)


def duplicate_and_decimate(
    src_obj: bpy.types.Object,
    max_tris: int,
    bounds_b: Tuple[Tuple[float, float], Tuple[float, float], Tuple[float, float]],
    snap_band_m: float,
    uniform_scale: bool,
    suffix: str,
) -> bpy.types.Object:
    dup = src_obj.copy()
    dup.data = src_obj.data.copy()
    dup.name = f"{src_obj.name}_{suffix}"
    bpy.context.collection.objects.link(dup)

    for _ in range(5):
        tris = count_tris(dup)
        if tris <= max_tris:
            break
        ratio = max(0.02, min(0.92, (float(max_tris) / float(tris)) * 0.92))
        mod = dup.modifiers.new("Decimate", "DECIMATE")
        mod.ratio = ratio
        bpy.ops.object.select_all(action="DESELECT")
        dup.select_set(True)
        bpy.context.view_layer.objects.active = dup
        bpy.ops.object.modifier_apply(modifier=mod.name)
        if count_tris(dup) >= tris:
            break

    co = np.array([v.co[:] for v in dup.data.vertices], dtype=np.float64)
    snap_vertices_to_bounds(co, bounds_b, snap_band_m, uniform_scale=uniform_scale)
    if not uniform_scale:
        # Ensure at least one vertex anchors each exact boundary plane after decimation
        (tx0, tx1), (ty0, ty1), (tz0, tz1) = bounds_b
        co[int(np.argmin(co[:, 0])), 0] = tx0
        co[int(np.argmax(co[:, 0])), 0] = tx1
        co[int(np.argmin(co[:, 1])), 1] = ty0
        co[int(np.argmax(co[:, 1])), 1] = ty1
        co[int(np.argmin(co[:, 2])), 2] = tz0
        co[int(np.argmax(co[:, 2])), 2] = tz1
    else:
        (tx0, tx1), (ty0, ty1), (tz0, tz1) = bounds_b
        co[int(np.argmin(co[:, 2])), 2] = tz0
        co[int(np.argmax(co[:, 2])), 2] = tz1
    for i, v in enumerate(dup.data.vertices):
        v.co = Vector((float(co[i, 0]), float(co[i, 1]), float(co[i, 2])))
    dup.data.update()
    return dup


def read_glb_json(glb_path: Path) -> Dict:
    raw = glb_path.read_bytes()
    if len(raw) < 20:
        raise RuntimeError(f"GLB too short: {glb_path}")
    jlen = struct.unpack_from("<I", raw, 12)[0]
    return json.loads(raw[20 : 20 + jlen].decode("utf-8"))


def _node_local_matrix(node: Dict) -> np.ndarray:
    if "matrix" in node:
        return np.array(node["matrix"], dtype=np.float64).reshape((4, 4), order="F")
    m = np.eye(4, dtype=np.float64)
    if "scale" in node:
        sx, sy, sz = node["scale"]
        m[0, 0], m[1, 1], m[2, 2] = sx, sy, sz
    if "rotation" in node:
        x, y, z, w = node["rotation"]
        r = np.array(
            [
                [1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w), 0.0],
                [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w), 0.0],
                [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y), 0.0],
                [0.0, 0.0, 0.0, 1.0],
            ],
            dtype=np.float64,
        )
        m = r @ m
    if "translation" in node:
        tx, ty, tz = node["translation"]
        m[0, 3], m[1, 3], m[2, 3] = tx, ty, tz
    return m


def compute_gltf_world_bounds(gltf: Dict) -> Tuple[List[float], List[float]]:
    accessors = gltf.get("accessors", [])
    meshes = gltf.get("meshes", [])
    nodes = gltf.get("nodes", [])
    scenes = gltf.get("scenes", [])
    roots = scenes[gltf.get("scene", 0)].get("nodes", []) if scenes else list(range(len(nodes)))

    gmin = np.array([math.inf, math.inf, math.inf], dtype=np.float64)
    gmax = np.array([-math.inf, -math.inf, -math.inf], dtype=np.float64)
    visited = False

    def visit(node_idx: int, parent_m: np.ndarray) -> None:
        nonlocal gmin, gmax, visited
        node = nodes[node_idx]
        world_m = parent_m @ _node_local_matrix(node)
        mesh_idx = node.get("mesh")
        if mesh_idx is not None:
            for prim in meshes[mesh_idx].get("primitives", []):
                pos_idx = prim.get("attributes", {}).get("POSITION")
                if pos_idx is None:
                    continue
                acc = accessors[pos_idx]
                lo, hi = acc["min"], acc["max"]
                corners = np.array(
                    [
                        [x, y, z, 1.0]
                        for x in (lo[0], hi[0])
                        for y in (lo[1], hi[1])
                        for z in (lo[2], hi[2])
                    ],
                    dtype=np.float64,
                )
                transformed = (world_m @ corners.T).T[:, :3]
                gmin = np.minimum(gmin, transformed.min(axis=0))
                gmax = np.maximum(gmax, transformed.max(axis=0))
                visited = True
        for child_idx in node.get("children", []):
            visit(child_idx, world_m)

    identity = np.eye(4, dtype=np.float64)
    for r in roots:
        visit(r, identity)
    if not visited:
        raise RuntimeError("Exported GLB contains no POSITION accessors")
    return gmin.tolist(), gmax.tolist()


def patch_glb_extras_and_verify(
    glb_path: Path,
    meta: Dict,
    expected_gltf_bounds: Tuple[Tuple[float, float], Tuple[float, float], Tuple[float, float]],
    uniform_scale: bool,
    pivot_rule: str,
    tolerance_mm: float,
) -> float:
    raw = glb_path.read_bytes()
    jlen = struct.unpack_from("<I", raw, 12)[0]
    gltf = json.loads(raw[20 : 20 + jlen].decode("utf-8"))
    gmin, gmax = compute_gltf_world_bounds(gltf)

    (ex0, ex1), (ey0, ey1), (ez0, ez1) = expected_gltf_bounds
    if uniform_scale:
        z_err = (
            abs(gmax[2] - ez1)
            if pivot_rule == "bottom_center_front_flush"
            else abs(0.5 * (gmin[2] + gmax[2]) - 0.5 * (ez0 + ez1))
        )
        errs = [
            abs(gmin[1] - ey0),
            abs(gmax[1] - ey1),
            abs(0.5 * (gmin[0] + gmax[0]) - 0.5 * (ex0 + ex1)),
            z_err,
        ]
    else:
        errs = [
            abs(gmin[0] - ex0),
            abs(gmax[0] - ex1),
            abs(gmin[1] - ey0),
            abs(gmax[1] - ey1),
            abs(gmin[2] - ez0),
            abs(gmax[2] - ez1),
        ]
    measured_error_mm = round(float(max(errs) * 1000.0), 4)
    if measured_error_mm > tolerance_mm:
        raise RuntimeError(
            f"BBB grid tolerance FAILED for {glb_path.name}: "
            f"{measured_error_mm:.4f} mm > {tolerance_mm:.4f} mm "
            f"(min={gmin}, max={gmax}, expected={expected_gltf_bounds})"
        )

    patched_meta = dict(meta)
    patched_meta["measuredMaxErrorMm"] = measured_error_mm
    gltf.setdefault("asset", {}).setdefault("extras", {}).setdefault("sagatree", {})["bbb"] = patched_meta

    json_bytes = json.dumps(gltf, separators=(",", ":")).encode("utf-8")
    pad = (-len(json_bytes)) % 4
    if pad:
        json_bytes += b" " * pad
    rest = raw[20 + jlen :]
    total = 12 + 8 + len(json_bytes) + len(rest)
    out = bytearray()
    out += struct.pack("<III", 0x46546C67, 2, total)
    out += struct.pack("<II", len(json_bytes), 0x4E4F534A)
    out += json_bytes
    out += rest
    glb_path.write_bytes(bytes(out))
    return measured_error_mm


def export_obj_glb(obj: bpy.types.Object, out_path: Path) -> int:
    out_path.parent.mkdir(parents=True, exist_ok=True)
    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    bpy.ops.export_scene.gltf(
        filepath=str(out_path),
        export_format="GLB",
        use_selection=True,
        export_apply=True,
        export_texcoords=True,
        export_normals=True,
        export_materials="EXPORT",
        export_yup=True,
    )
    return out_path.stat().st_size


def process_piece(spec: Dict, src_obj: bpy.types.Object, out_dir: Path, work_dir: Path) -> Dict:
    piece_id = str(spec["pieceId"])
    nominal = tuple(float(v) for v in spec["nominalSizeM"])
    pivot_rule = str(spec.get("pivotRule", "bottom_center_front_flush"))
    uniform_scale = bool(spec.get("uniformScale", False))
    snap_band_m = float(spec.get("snapBandM", 0.008))
    tolerance_mm = float(spec.get("toleranceMm", 1.0))
    lod0_max = int(spec.get("lod0MaxTris", 4000))
    lod1_max = int(spec.get("lod1MaxTris", 900))
    material_preset = str(spec.get("materialPreset", "plaster_stone"))
    tex_size = int(spec.get("texSize", 1024))
    tex_quality = int(spec.get("texQuality", 82))

    src_obj.name = f"BBB_{piece_id}"
    bounds_b = normalize_and_snap(src_obj, nominal, pivot_rule, uniform_scale, snap_band_m)
    expected_gltf = blender_bounds_to_gltf(bounds_b)
    mat_report = calibrate_material_matte(src_obj, material_preset, work_dir / piece_id, tex_size, tex_quality)

    lod0_obj = duplicate_and_decimate(src_obj, lod0_max, bounds_b, snap_band_m, uniform_scale, "LOD0")
    lod0_tris = count_tris(lod0_obj)
    if lod0_tris > lod0_max:
        raise RuntimeError(f"{piece_id} LOD0 exceeds triangle budget: {lod0_tris} > {lod0_max}")
    lod1_target = min(lod1_max, max(12, lod0_tris // 3))
    lod1_obj = duplicate_and_decimate(src_obj, lod1_target, bounds_b, snap_band_m, uniform_scale, "LOD1")
    lod1_tris = count_tris(lod1_obj)
    if lod1_tris > lod1_max:
        raise RuntimeError(f"{piece_id} LOD1 exceeds triangle budget: {lod1_tris} > {lod1_max}")
    if lod1_tris > lod0_tris:
        raise RuntimeError(f"{piece_id} LOD1 exceeds LOD0 triangle count: {lod1_tris} > {lod0_tris}")

    lod0_path = out_dir / "lod0" / f"{piece_id}.glb"
    lod1_path = out_dir / "lod1" / f"{piece_id}.glb"
    lod0_bytes = export_obj_glb(lod0_obj, lod0_path)
    lod1_bytes = export_obj_glb(lod1_obj, lod1_path)

    footprint_units = spec.get("footprintUnits") or list(derive_footprint_units(nominal))
    meta = {
        "contractVersion": CONTRACT_VERSION,
        "pieceId": piece_id,
        "kitId": str(spec.get("kitId", DEFAULT_KIT_ID)),
        "pillar": str(spec.get("pillar", "building")),
        "category": str(spec.get("category", "wall")),
        "footprintUnits": list(footprint_units),
        "nominalSizeM": list(nominal),
        "pivotRule": pivot_rule,
        "snapToleranceMm": tolerance_mm,
        "measuredMaxErrorMm": 0.0,
        "sockets": spec.get("sockets", []),
        "materialZones": spec.get("materialZones", []),
        "lods": {
            "lod0Tris": lod0_tris,
            "lod1Tris": lod1_tris,
            "maxLod0Tris": lod0_max,
            "maxLod1Tris": lod1_max,
        },
        "provenance": str(spec.get("provenance", "meshy-generated")),
    }

    err0 = patch_glb_extras_and_verify(lod0_path, meta, expected_gltf, uniform_scale, pivot_rule, tolerance_mm)
    err1 = patch_glb_extras_and_verify(lod1_path, meta, expected_gltf, uniform_scale, pivot_rule, tolerance_mm)
    max_err = max(err0, err1)

    bpy.data.objects.remove(lod0_obj, do_unlink=True)
    bpy.data.objects.remove(lod1_obj, do_unlink=True)

    qa = {
        "pieceId": piece_id,
        "kitId": meta["kitId"],
        "passed": True,
        "nominalSizeM": list(nominal),
        "expectedGltfBounds": {
            "min": [expected_gltf[0][0], expected_gltf[1][0], expected_gltf[2][0]],
            "max": [expected_gltf[0][1], expected_gltf[1][1], expected_gltf[2][1]],
        },
        "measuredMaxErrorMm": max_err,
        "lod0": {"path": str(lod0_path), "bytes": lod0_bytes, "tris": lod0_tris, "errorMm": err0},
        "lod1": {"path": str(lod1_path), "bytes": lod1_bytes, "tris": lod1_tris, "errorMm": err1},
        "materialCalibration": mat_report,
    }
    qa_path = out_dir / f"{piece_id}.qa.json"
    qa_path.parent.mkdir(parents=True, exist_ok=True)
    qa_path.write_text(json.dumps(qa, indent=2), encoding="utf-8")
    print(
        f"[bbb-fit] {piece_id}: maxErr={max_err:.4f}mm "
        f"lod0={lod0_tris}t/{lod0_bytes/1024:.1f}KiB "
        f"lod1={lod1_tris}t/{lod1_bytes/1024:.1f}KiB -> {qa_path}"
    )
    return qa


def main() -> None:
    args = parse_args()
    out_dir = args.out_dir.resolve()
    out_dir.mkdir(parents=True, exist_ok=True)

    with tempfile.TemporaryDirectory(prefix="sagatree-bbb-fit-") as td:
        work_dir = Path(td)
        if args.fixture_smoke_test:
            spec = {
                "pieceId": args.piece_id or "fixture-euro-wall-window",
                "kitId": args.kit_id,
                "pillar": "building",
                "category": "wall",
                "nominalSizeM": [2.0, 3.0, 0.25],
                "footprintUnits": [1, 1, 1],
                "pivotRule": "bottom_center_front_flush",
                "uniformScale": False,
                "materialPreset": "plaster_stone",
                "snapBandM": args.snap_band_m,
                "toleranceMm": args.tolerance_mm,
                "lod0MaxTris": 2600,
                "lod1MaxTris": 650,
                "provenance": "meshy-fixture-smoke-test",
                "sockets": [
                    {"id": "left", "kind": "wall_left", "position": [-1.0, 1.5, 0.0], "normal": [-1, 0, 0]},
                    {"id": "right", "kind": "wall_right", "position": [1.0, 1.5, 0.0], "normal": [1, 0, 0]},
                    {"id": "top", "kind": "wall_top", "position": [0.0, 3.0, 0.0], "normal": [0, 1, 0]},
                    {"id": "bottom", "kind": "wall_bottom", "position": [0.0, 0.0, 0.0], "normal": [0, -1, 0]},
                ],
                "materialZones": [{"zoneId": "plaster", "preset": "plaster_stone", "defaultHex": "#D9D0BF"}],
            }
            obj = import_single_mesh(args.fixture_smoke_test)
            perturb_imported_fixture(obj)
            process_piece(spec, obj, out_dir, work_dir)
            return

        if args.kit_manifest:
            manifest = json.loads(args.kit_manifest.read_text(encoding="utf-8"))
            for item in manifest.get("pieces", []):
                src = Path(item["input"])
                obj = import_single_mesh(src)
                process_piece(item, obj, out_dir, work_dir)
            return

        if not args.input or not args.piece_id:
            if not args.spec or not args.input:
                raise SystemExit("Provide --fixture-smoke-test, --kit-manifest, or --input with --piece-id/--spec")

        spec = json.loads(args.spec.read_text(encoding="utf-8")) if args.spec else {
            "pieceId": args.piece_id,
            "kitId": args.kit_id,
            "pillar": args.pillar,
            "category": args.category,
            "nominalSizeM": list(parse_vec3(args.nominal_size)),
            "footprintUnits": list(parse_vec3(args.footprint_units)) if args.footprint_units else None,
            "pivotRule": args.pivot_rule,
            "uniformScale": args.uniform_scale,
            "materialPreset": args.material_preset,
            "snapBandM": args.snap_band_m,
            "toleranceMm": args.tolerance_mm,
            "lod0MaxTris": args.lod0_max_tris,
            "lod1MaxTris": args.lod1_max_tris,
            "texSize": args.tex_size,
            "texQuality": args.tex_quality,
            "provenance": args.provenance,
            "sockets": [],
            "materialZones": [],
        }
        obj = import_single_mesh(args.input)
        process_piece(spec, obj, out_dir, work_dir)


if __name__ == "__main__":
    main()
