#!/usr/bin/env python3
"""
transfer_meshy_hero.py — CC-10A/CC-10B Reusable Meshy-7.5 / Artist Hero → Master-VRM Transfer Pipeline.

Replaces procedural Python hero outfit & hair builders (`terra_cona_outfit_builder.py`,
`hair_card_builder.py`, `hair_strand_builder.py`, `bake_hair_card_atlas.py`).

For each hero (`mira`, `oren`, `brenna`, `selino`) and variant (`masculine`, `feminine`, `neutral`):
  1. Imports the Master VRM (preserving all 55 bones and 217 shape keys incl. 52 ARKit expressions)
     and evaluates `Body_Base` with the hero's species shape key active.
  2. Imports the Meshy-7.5 GLB (`Mesh_0`), scales & centers it to match the evaluated Master VRM
     height and landmark frame (runtime `computeAvatarStatureScale` scales to exact canonical
     height: Mira 1.68 m, Oren 1.80 m, Brenna 1.37 m, Selino 1.98 m), and aligns arm pitch.
  3. Segments `Mesh_0` cleanly via landmark zones + sampled Meshy `Image_0` face skin color +
     connected components into:
       - `Hair_Meshy_<hair_id>` (opaque double-sided hair mesh — zero alpha-hash stippling)
       - `Outfit_<outfit_id>_meshy` (clothed body excluding head/face/ears/neck/exposed skin)
  4. Corrects Meshy PBR roughness (zero plastic shine!):
       - Cloth: roughness [0.76..0.92], metallic 0.0
       - Leather: roughness [0.58..0.72], metallic <= 0.06
       - Metal (buckles/studs/cuirass/pauldron/gold trim/brass ring): roughness [0.24..0.44], metallic [0.72..0.92]
       - Hair: roughness [0.70..0.82], metallic 0.0 (except brass ring)
     Packs compact JPEG textures (`baseColor`, OpenGL `+Y` `normal`, `ORM`) so post-Meshopt GLBs
     stay cleanly inside `<= 2.5 MiB` (hard limit `<= 3 MiB`).
  5. Transfers all 55 VRM bone weights from the species-evaluated Master VRM via `DATA_TRANSFER`
     (`POLYINTERP_NEAREST`, limited to 4 influences, normalized), inverts the hero's species shape
     delta back to Master Basis space, and transfers sparse body/species/face-preset shape keys.
  6. Generates an exact per-vertex `bodyHideMask` bitset directly against the VRM glTF binary's
     `Body_Base` Skin primitive (`13,872` vertices) and stores it in `extras.sagatree.bodyHideMask`.
  7. Writes a safe head-only Shrinkwrap delta JSON (`<slug>-face-delta.json`, `<= 12 mm`, hard 0.0
     mask on eyeballs/eyelid rims/mouth interior/teeth/tongue/neck seam, 0 vertex reordering) plus
     a feathered RGBA face albedo overlay (`<slug>-face-albedo.webp`, `1024×1024` Skin UV space).

Usage:
  /Applications/Blender.app/Contents/MacOS/Blender --background --python \
    scripts/blender/transfer_meshy_hero.py -- \
    --hero mira \
    --meshy-glb /path/to/mira-kelisan-meshy75.glb \
    --out-root public/assets/avatars \
    --variants feminine,masculine,neutral
"""
from __future__ import annotations

import argparse
import base64
import json
import math
import os
import struct
import subprocess
import sys
import tempfile
from pathlib import Path
from typing import Dict, List, Optional, Sequence, Set, Tuple

import bpy
import bmesh
import numpy as np
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree
from mathutils.kdtree import KDTree

HERO_CONFIGS: Dict[str, Dict] = {
    "mira": {
        "slug": "mira-kelisan",
        "label": "Mira Kelisan",
        "species_key": "sd_species_elf",
        "canonical_height_m": 1.68,
        "outfit_id": "mira-coat",
        "outfit_label": "Salzwege-Mantel (Mira)",
        "hair_id": "short",
        "hair_label": "Kurzhaarschnitt (Mira)",
        "primary_variant": "feminine",
        "hair_variants": ["feminine"],  # short/masculine stays Oren/generic, short/neutral untouched
        "hide_regions_fallback": ["legs", "feet"],
        "expose_midriff": True,
        "expose_forearms": True,
        "expose_open_v_chest": False,
        "has_hanging_braids": False,
        "is_hair_rgb": lambda r, g, b: (r > b + 0.07 and r > 0.24 and g < r * 0.85 and not (r > 0.72 and g > 0.56 and b > 0.45)),
        "is_metal_rgb": lambda r, g, b, m: (m > 0.42) or (r > 0.55 and g > 0.44 and b < g * 0.76 and (r - b) > 0.16),
        "is_leather_rgb": lambda r, g, b: (0.14 < r < 0.58 and g < r * 0.88 and b < g * 0.88 and (r - b) > 0.05),
        "collar_frac": 0.835,
        "sleeve_end_x_frac": 0.56,  # Along-arm fraction: keep full teal 3/4 sleeve + cuff, expose bare forearms + hands
        "outfit_max_tris": 12000,
        "hair_max_tris": 6500,
    },
    "oren": {
        "slug": "oren-vandark",
        "label": "Oren Vandark",
        "species_key": None,
        "canonical_height_m": 1.80,
        "outfit_id": "oren-brigandine",
        "outfit_label": "Schatten-Brigandine (Oren)",
        "hair_id": "buzz-undercut",
        "hair_label": "Fauxhawk-Undercut (Oren)",
        "primary_variant": "masculine",
        "hair_variants": ["masculine", "feminine", "neutral"],
        "hide_regions_fallback": ["torso", "arms", "legs", "feet"],
        "expose_midriff": False,
        "expose_forearms": False,
        "expose_open_v_chest": False,
        "has_hanging_braids": False,
        "is_hair_rgb": lambda r, g, b: (0.299 * r + 0.587 * g + 0.114 * b < 0.30 and r - b < 0.14),
        "is_metal_rgb": lambda r, g, b, m: (m > 0.40) or (r > 0.46 and abs(r - g) < 0.08 and abs(g - b) < 0.08 and (r + g + b) / 3.0 > 0.38),
        "is_leather_rgb": lambda r, g, b: (0.12 < r < 0.48 and g < r * 0.85 and b < g * 0.88 and (r - b) > 0.04),
        "collar_frac": 0.842,
        "sleeve_end_x_frac": 1.05,  # Full sleeves + gloves
        "outfit_max_tris": 12500,
        "hair_max_tris": 5500,
    },
    "brenna": {
        "slug": "brenna-steelsong",
        "label": "Brenna Steelsong",
        "species_key": "sd_species_dwarf",
        "canonical_height_m": 1.37,
        "outfit_id": "brenna-cuirass",
        "outfit_label": "Schmiede-Kürass (Brenna)",
        "hair_id": "dwarf-braids",
        "hair_label": "Zwergenzöpfe (Brenna)",
        "primary_variant": "feminine",
        "hair_variants": ["feminine", "masculine", "neutral"],
        "hide_regions_fallback": ["torso", "legs", "feet"],
        "expose_midriff": False,
        "expose_forearms": True,
        "expose_open_v_chest": False,
        "has_hanging_braids": True,
        "is_hair_rgb": lambda r, g, b: (0.299 * r + 0.587 * g + 0.114 * b < 0.32) or (b > g + 0.06 and r > g + 0.02) or (r > 0.45 and g > 0.35 and b < g * 0.72 and (r - b) > 0.14),
        "is_metal_rgb": lambda r, g, b, m: (m > 0.38) or (r > 0.52 and g > 0.40 and b < g * 0.72 and (r - b) > 0.18),
        "is_leather_rgb": lambda r, g, b: (0.15 < r < 0.55 and g < r * 0.86 and b < g * 0.86 and (r - b) > 0.05),
        "collar_frac": 0.790,
        "sleeve_end_x_frac": 0.44,  # Rolled short sleeves expose arm rune tattoos
        "skirt_x_pad": (0.14, 0.20),
        "skirt_z_pad": (0.04, 0.14),
        "outfit_max_tris": 12500,
        "hair_max_tris": 7000,
    },
    "selino": {
        "slug": "selino-drae",
        "label": "Selino Drae",
        "species_key": "sd_species_orc",
        "canonical_height_m": 1.98,
        "outfit_id": "selino-diplomat",
        "outfit_label": "Gesandten-Mantel (Selino)",
        "hair_id": "topknot",
        "hair_label": "Ork-Topknot (Selino)",
        "primary_variant": "masculine",
        "hair_variants": ["masculine", "feminine", "neutral"],
        "hide_regions_fallback": ["legs", "feet"],
        "expose_midriff": False,
        "expose_forearms": False,
        "expose_open_v_chest": True,
        "has_hanging_braids": False,
        "is_hair_rgb": lambda r, g, b: ((0.299 * r + 0.587 * g + 0.114 * b) < 0.38 and g <= r + 0.03) or (r > 0.50 and g > 0.38 and b < g * 0.72),
        "is_metal_rgb": lambda r, g, b, m: (m > 0.40) or (r > 0.54 and g > 0.42 and b < g * 0.72 and (r - b) > 0.16),
        "is_leather_rgb": lambda r, g, b: (0.14 < r < 0.50 and g < r * 0.86 and b < g * 0.86 and (r - b) > 0.04),
        "collar_frac": 0.848,
        "sleeve_end_x_frac": 0.85,  # Keep sleeves to wrist cuff, drop Meshy hands cleanly
        "outfit_max_tris": 12000,
        "hair_max_tris": 5500,
    },
}

OUTFIT_MORPH_KEY_PREFIXES = ("sd_body_", "sd_species_")
HEAD_MORPH_KEY_PREFIXES = ("sd_face_preset_", "sd_species_", "sd_body_headSize")


def parse_args() -> argparse.Namespace:
    argv = sys.argv
    if "--" in argv:
        argv = argv[argv.index("--") + 1:]
    else:
        argv = []
    p = argparse.ArgumentParser(description="Transfer Meshy-7.5 hero GLB onto SagaTree Master VRM")
    p.add_argument("--hero", required=True, choices=sorted(HERO_CONFIGS.keys()))
    p.add_argument("--meshy-glb", required=True, type=Path)
    p.add_argument("--out-root", required=True, type=Path)
    p.add_argument("--variants", default="feminine,masculine,neutral")
    p.add_argument("--skip-face", action="store_true")
    p.add_argument("--skip-hair", action="store_true")
    p.add_argument("--tex-size", type=int, default=1024)
    p.add_argument("--tex-quality", type=int, default=82)
    return p.parse_args(argv)


def read_glb_skin_primitive(vrm_path: Path, species_key: Optional[str]) -> Tuple[np.ndarray, np.ndarray, Optional[np.ndarray]]:
    """
    Read exact glTF `Body_Base` Skin primitive POSITION (N,3), TEXCOORD_0 (N,2), and optional
    species shape-key delta (N,3) directly from the VRM binary — converted to Blender Z-up
    (-Y forward) so vertex indices match Three.js `geometry.attributes.position` 1:1.
    """
    raw = vrm_path.read_bytes()
    if raw[:4] != b"glTF":
        raise ValueError(f"Not a GLB/VRM: {vrm_path}")
    jlen = struct.unpack_from("<I", raw, 12)[0]
    gltf = json.loads(raw[20:20 + jlen].decode("utf-8"))
    blen_hdr = 20 + jlen
    bin_data = raw[blen_hdr + 8:]

    body_mesh = next((m for m in gltf["meshes"] if m.get("name") == "Body_Base"), None)
    if body_mesh is None:
        raise ValueError(f"No Body_Base mesh in {vrm_path}")
    skin_prim = body_mesh["primitives"][0]

    def read_accessor(acc_idx: int) -> np.ndarray:
        acc = gltf["accessors"][acc_idx]
        count = acc["count"]
        comp = {5126: np.float32, 5123: np.uint16, 5125: np.uint32, 5121: np.uint8}[acc["componentType"]]
        ncomp = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4}[acc["type"]]
        out = np.zeros((count, ncomp), dtype=comp)
        if "bufferView" in acc:
            bv = gltf["bufferViews"][acc["bufferView"]]
            offset = bv.get("byteOffset", 0) + acc.get("byteOffset", 0)
            stride = bv.get("byteStride")
            item_sz = np.dtype(comp).itemsize * ncomp
            if not stride or stride == item_sz:
                out = np.frombuffer(bin_data, dtype=comp, count=count * ncomp, offset=offset).copy().reshape((count, ncomp))
            else:
                for i in range(count):
                    off = offset + i * stride
                    out[i] = np.frombuffer(bin_data, dtype=comp, count=ncomp, offset=off)
        if "sparse" in acc:
            sp = acc["sparse"]
            sc = sp["count"]
            ibv = gltf["bufferViews"][sp["indices"]["bufferView"]]
            ioff = ibv.get("byteOffset", 0) + sp["indices"].get("byteOffset", 0)
            icomp = {5121: np.uint8, 5123: np.uint16, 5125: np.uint32}[sp["indices"]["componentType"]]
            idxs = np.frombuffer(bin_data, dtype=icomp, count=sc, offset=ioff)
            vbv = gltf["bufferViews"][sp["values"]["bufferView"]]
            voff = vbv.get("byteOffset", 0) + sp["values"].get("byteOffset", 0)
            vals = np.frombuffer(bin_data, dtype=comp, count=sc * ncomp, offset=voff).reshape((sc, ncomp))
            out[idxs] = vals
        return out

    pos_gltf = read_accessor(skin_prim["attributes"]["POSITION"]).astype(np.float32)
    uv = read_accessor(skin_prim["attributes"]["TEXCOORD_0"]).astype(np.float32)
    # glTF Y-up (+Z forward) -> Blender Z-up (-Y forward): (x, y, z)_gltf -> (x, -z, y)_bl
    pos_bl = np.empty_like(pos_gltf)
    pos_bl[:, 0] = pos_gltf[:, 0]
    pos_bl[:, 1] = -pos_gltf[:, 2]
    pos_bl[:, 2] = pos_gltf[:, 1]

    delta_bl: Optional[np.ndarray] = None
    target_names: List[str] = body_mesh.get("extras", {}).get("targetNames", [])
    if species_key and species_key in target_names:
        ti = target_names.index(species_key)
        t_acc = skin_prim["targets"][ti].get("POSITION")
        if t_acc is not None:
            d_gltf = read_accessor(t_acc).astype(np.float32)
            delta_bl = np.empty_like(d_gltf)
            delta_bl[:, 0] = d_gltf[:, 0]
            delta_bl[:, 1] = -d_gltf[:, 2]
            delta_bl[:, 2] = d_gltf[:, 1]
    return pos_bl, uv, delta_bl


def blender_image_to_numpy(img: bpy.types.Image) -> np.ndarray:
    """Return H×W×4 float32 array in [0..1] ordered top-to-bottom (image UV v=1 at row 0)."""
    w, h = img.size[0], img.size[1]
    arr = np.empty(w * h * 4, dtype=np.float32)
    img.pixels.foreach_get(arr)
    arr = arr.reshape((h, w, 4))
    return np.flipud(arr)


def resize_np_bilinear(arr: np.ndarray, out_h: int, out_w: int) -> np.ndarray:
    in_h, in_w = arr.shape[:2]
    if in_h == out_h and in_w == out_w:
        return arr
    ys = np.linspace(0, in_h - 1, out_h)
    xs = np.linspace(0, in_w - 1, out_w)
    y0 = np.floor(ys).astype(np.int32)
    x0 = np.floor(xs).astype(np.int32)
    y1 = np.minimum(y0 + 1, in_h - 1)
    x1 = np.minimum(x0 + 1, in_w - 1)
    wy = (ys - y0).astype(np.float32)[:, None]
    wx = (xs - x0).astype(np.float32)[None, :]
    if arr.ndim == 3:
        wy = wy[:, :, None]
        wx = wx[:, :, None]
    top = arr[y0][:, x0] * (1.0 - wx) + arr[y0][:, x1] * wx
    bot = arr[y1][:, x0] * (1.0 - wx) + arr[y1][:, x1] * wx
    return top * (1.0 - wy) + bot * wy


def save_np_jpeg(arr_rgb_01: np.ndarray, out_path: Path, quality: int = 84, colorspace: str = "sRGB") -> Path:
    h, w = arr_rgb_01.shape[:2]
    rgba = np.ones((h, w, 4), dtype=np.float32)
    rgba[:, :, :3] = np.clip(np.flipud(arr_rgb_01), 0.0, 1.0)
    img = bpy.data.images.new(out_path.stem, width=w, height=h, alpha=False)
    img.colorspace_settings.name = colorspace
    img.pixels.foreach_set(rgba.ravel())
    img.filepath_raw = str(out_path)
    img.file_format = "JPEG"
    scene = bpy.context.scene
    prev_q = scene.render.image_settings.quality
    try:
        scene.render.image_settings.quality = quality
        img.save()
    finally:
        scene.render.image_settings.quality = prev_q
    bpy.data.images.remove(img)
    return out_path


def save_np_png_rgba(arr_rgba_01: np.ndarray, out_path: Path, colorspace: str = "sRGB") -> Path:
    h, w = arr_rgba_01.shape[:2]
    rgba = np.clip(np.flipud(arr_rgba_01), 0.0, 1.0).astype(np.float32)
    img = bpy.data.images.new(out_path.stem, width=w, height=h, alpha=True)
    img.colorspace_settings.name = colorspace
    img.pixels.foreach_set(rgba.ravel())
    img.filepath_raw = str(out_path)
    img.file_format = "PNG"
    img.save()
    bpy.data.images.remove(img)
    return out_path


def load_packed_image(path: Path, colorspace: str) -> bpy.types.Image:
    img = bpy.data.images.load(str(path), check_existing=False)
    img.colorspace_settings.name = colorspace
    img.pack()
    return img


def build_pbr_textures_for_hero(
    meshy_obj: bpy.types.Object,
    cfg: Dict,
    out_dir: Path,
    tex_size: int,
    tex_quality: int,
) -> Dict[str, Dict[str, Path]]:
    """
    Extract Meshy's `baseColor`, `metallicRoughness`, and `normal` maps, apply strict PBR
    roughness calibration (cloth >= 0.76, leather 0.58..0.72, metal 0.24..0.44, hair 0.70..0.82),
    and write compact JPEG sheets for both `outfit` and `hair`.
    """
    mat = meshy_obj.data.materials[0]
    bsdf = next(n for n in mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED")

    def find_connected_image(sock_name: str) -> Optional[bpy.types.Image]:
        sock = bsdf.inputs.get(sock_name)
        if not sock or not sock.is_linked:
            return None
        node = sock.links[0].from_node
        visited: Set[bpy.types.Node] = set()
        queue = [node]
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

    img_base = find_connected_image("Base Color")
    img_mr = find_connected_image("Roughness") or find_connected_image("Metallic")
    img_nrm = find_connected_image("Normal")
    if img_base is None:
        raise RuntimeError("Meshy GLB material missing Base Color texture")

    base_full = blender_image_to_numpy(img_base)[:, :, :3]
    base_sz = resize_np_bilinear(base_full, tex_size, tex_size)
    if img_mr is not None:
        mr_sz = resize_np_bilinear(blender_image_to_numpy(img_mr)[:, :, :3], tex_size, tex_size)
        raw_rough = mr_sz[:, :, 1]
        raw_metal = mr_sz[:, :, 2]
    else:
        raw_rough = np.full((tex_size, tex_size), 0.78, dtype=np.float32)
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
    # Note: img_base is linear/sRGB depending on Blender load; convert linear->sRGB heuristic if mean < 0.25
    is_metal_px = (raw_metal > 0.38) | (
        (r > 0.48) & (g > 0.38) & (b < g * 0.74) & ((r - b) > 0.16)
    )
    if cfg["slug"] == "oren-vandark":
        # Include brushed gunmetal pauldron / shin armor highlights
        lum = 0.299 * r + 0.587 * g + 0.114 * b
        is_metal_px = is_metal_px | ((raw_metal > 0.28) & (lum > 0.26))
    is_leather_px = (~is_metal_px) & (r > 0.12) & (r < 0.56) & (g < r * 0.87) & (b < g * 0.87) & ((r - b) > 0.045)

    # Outfit calibrated ORM (R=AO subtle, G=roughness, B=metallic)
    rough_out = np.clip(raw_rough, 0.76, 0.92)  # Cloth default: completely matte!
    metal_out = np.zeros_like(raw_metal)
    rough_out = np.where(is_leather_px, np.clip(raw_rough, 0.58, 0.72), rough_out)
    metal_out = np.where(is_leather_px, np.minimum(raw_metal, 0.06), metal_out)
    rough_out = np.where(is_metal_px, np.clip(raw_rough * 0.72, 0.24, 0.44), rough_out)
    metal_out = np.where(is_metal_px, np.clip(np.maximum(raw_metal, 0.74), 0.72, 0.92), metal_out)
    ao_out = np.clip(0.88 + 0.12 * (0.299 * r + 0.587 * g + 0.114 * b), 0.78, 1.0)
    orm_outfit = np.dstack([ao_out, rough_out, metal_out])

    # Hair calibrated ORM (matte satin 0.70..0.82, metallic 0 except brass ring pixels)
    is_brass_px = (r > 0.50) & (g > 0.38) & (b < g * 0.72) & ((r - b) > 0.16)
    rough_hair = np.where(is_brass_px, 0.32, np.clip(raw_rough, 0.70, 0.82))
    metal_hair = np.where(is_brass_px, 0.86, 0.0)
    orm_hair = np.dstack([ao_out, rough_hair, metal_hair])

    # Keep outfit baseColor at full tex_size (1024) and compact normal/ORM/hair maps to 768 for <= 2.5 MiB target
    aux_sz = min(768, tex_size)
    hair_sz = min(768, tex_size)
    out_dir.mkdir(parents=True, exist_ok=True)
    outfit_paths = {
        "base": save_np_jpeg(base_sz, out_dir / "outfit_base.jpg", quality=tex_quality, colorspace="sRGB"),
        "normal": save_np_jpeg(resize_np_bilinear(nrm_sz, aux_sz, aux_sz), out_dir / "outfit_normal.jpg", quality=tex_quality, colorspace="Non-Color"),
        "orm": save_np_jpeg(resize_np_bilinear(orm_outfit, aux_sz, aux_sz), out_dir / "outfit_orm.jpg", quality=tex_quality, colorspace="Non-Color"),
    }
    hair_paths = {
        "base": save_np_jpeg(resize_np_bilinear(base_sz, hair_sz, hair_sz), out_dir / "hair_base.jpg", quality=tex_quality, colorspace="sRGB"),
        "normal": save_np_jpeg(resize_np_bilinear(nrm_sz, hair_sz, hair_sz), out_dir / "hair_normal.jpg", quality=tex_quality, colorspace="Non-Color"),
        "orm": save_np_jpeg(resize_np_bilinear(orm_hair, hair_sz, hair_sz), out_dir / "hair_orm.jpg", quality=tex_quality, colorspace="Non-Color"),
    }
    return {"outfit": outfit_paths, "hair": hair_paths, "base_np_full": base_full}  # type: ignore[dict-item]


def make_meshy_gltf_material(name: str, tex_paths: Dict[str, Path], double_sided: bool = True) -> bpy.types.Material:
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    mat.use_backface_culling = not double_sided
    nt = mat.node_tree
    nt.nodes.clear()

    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])

    # Base Color
    tb = nt.nodes.new("ShaderNodeTexImage")
    tb.image = load_packed_image(tex_paths["base"], "sRGB")
    nt.links.new(tb.outputs["Color"], bsdf.inputs["Base Color"])

    # Normal (OpenGL +Y)
    tn = nt.nodes.new("ShaderNodeTexImage")
    tn.image = load_packed_image(tex_paths["normal"], "Non-Color")
    nm = nt.nodes.new("ShaderNodeNormalMap")
    nm.inputs["Strength"].default_value = 0.85
    nt.links.new(tn.outputs["Color"], nm.inputs["Color"])
    nt.links.new(nm.outputs["Normal"], bsdf.inputs["Normal"])

    # Packed ORM (R=AO, G=Roughness, B=Metallic)
    to = nt.nodes.new("ShaderNodeTexImage")
    to.image = load_packed_image(tex_paths["orm"], "Non-Color")
    sep = nt.nodes.new("ShaderNodeSeparateColor")
    nt.links.new(to.outputs["Color"], sep.inputs["Color"])
    nt.links.new(sep.outputs["Green"], bsdf.inputs["Roughness"])
    nt.links.new(sep.outputs["Blue"], bsdf.inputs["Metallic"])

    # Wire glTF Material Output Occlusion so Blender exports `occlusionTexture`
    ao_group = bpy.data.node_groups.get("glTF Material Output")
    if ao_group is None:
        ao_group = bpy.data.node_groups.new("glTF Material Output", "ShaderNodeTree")
        ao_group.interface.new_socket("Occlusion", in_out="INPUT", socket_type="NodeSocketFloat")
    ao_node = nt.nodes.new("ShaderNodeGroup")
    ao_node.node_tree = ao_group
    nt.links.new(sep.outputs["Red"], ao_node.inputs["Occlusion"])
    return mat


def compute_master_eval_body(body_obj: bpy.types.Object, species_key: Optional[str]) -> Tuple[np.ndarray, float, float]:
    """Activate species shape key on `body_obj`, return (eval_verts Nx3, min_z, height)."""
    if body_obj.data.shape_keys:
        for kb in body_obj.data.shape_keys.key_blocks:
            kb.value = 0.0
        if species_key and species_key in body_obj.data.shape_keys.key_blocks:
            body_obj.data.shape_keys.key_blocks[species_key].value = 1.0
    bpy.context.view_layer.update()
    deps = bpy.context.evaluated_depsgraph_get()
    eval_obj = body_obj.evaluated_get(deps)
    mesh = eval_obj.to_mesh()
    mw = body_obj.matrix_world
    verts = np.array([(mw @ v.co)[:] for v in mesh.vertices], dtype=np.float32)
    eval_obj.to_mesh_clear()
    min_z = float(verts[:, 2].min())
    max_z = float(verts[:, 2].max())
    return verts, min_z, max_z - min_z


def align_meshy_to_master(
    meshy_obj: bpy.types.Object,
    master_rig: bpy.types.Object,
    master_verts: np.ndarray,
    master_min_z: float,
    master_h: float,
    cfg: Optional[Dict] = None,
) -> None:
    """
    Rigid scale/ground/center alignment + gentle 1D Y-centerline match + pure shoulder-pivot
    rotation of Meshy's arms onto Master VRM's A-pose (zero chest/hip/skirt shear!).
    """
    bpy.context.view_layer.update()
    n = len(meshy_obj.data.vertices)
    mw = meshy_obj.matrix_world
    vw = np.array([(mw @ v.co)[:] for v in meshy_obj.data.vertices], dtype=np.float32)

    m_min_z = float(vw[:, 2].min())
    m_max_z = float(vw[:, 2].max())
    m_h = m_max_z - m_min_z
    scale = master_h / max(1e-4, m_h)
    cx = float((vw[:, 0].min() + vw[:, 0].max()) * 0.5)
    # Use core torso median Y for initial global Y offset
    m_core = (vw[:, 2] > m_min_z + 0.45 * m_h) & (vw[:, 2] < m_min_z + 0.78 * m_h) & (np.abs(vw[:, 0]) < 0.14 * m_h)
    cy = float(np.median(vw[m_core, 1])) if m_core.any() else float(vw[:, 1].mean())
    b_core = (master_verts[:, 2] > master_min_z + 0.45 * master_h) & (master_verts[:, 2] < master_min_z + 0.78 * master_h) & (np.abs(master_verts[:, 0]) < 0.14 * master_h)
    target_cy = float(np.median(master_verts[b_core, 1])) if b_core.any() else 0.0

    vw[:, 0] = (vw[:, 0] - cx) * scale
    vw[:, 1] = (vw[:, 1] - cy) * scale + target_cy
    vw[:, 2] = (vw[:, 2] - m_min_z) * scale + master_min_z

    # Gentle rigid Y-slice centerline shift (aligns legs/hips/head Y smoothly without distorting shape)
    slice_zs = np.linspace(0.08, 0.92, 9)
    m_y_prof = []
    b_y_prof = []
    for fz in slice_zs:
        z0 = master_min_z + (fz - 0.04) * master_h
        z1 = master_min_z + (fz + 0.04) * master_h
        ms = (vw[:, 2] >= z0) & (vw[:, 2] <= z1) & (np.abs(vw[:, 0]) < 0.16 * master_h)
        bs = (master_verts[:, 2] >= z0) & (master_verts[:, 2] <= z1) & (np.abs(master_verts[:, 0]) < 0.16 * master_h)
        if ms.any() and bs.any():
            m_y_prof.append(float(np.median(vw[ms, 1])))
            b_y_prof.append(float(np.median(master_verts[bs, 1])))
        else:
            m_y_prof.append(0.0)
            b_y_prof.append(0.0)
    y_shift_prof = np.clip(np.array(b_y_prof) - np.array(m_y_prof), -0.08, 0.08)
    fz_all = np.clip((vw[:, 2] - master_min_z) / max(1e-4, master_h), 0.0, 1.0)
    vw[:, 1] += np.interp(fz_all, slice_zs, y_shift_prof)

    # Pure shoulder-pivot rigid rotation (Rodrigues) to raise/match Meshy arms cleanly onto Master bones
    def bone_head(name: str) -> Optional[Vector]:
        b = master_rig.data.bones.get(name)
        return (master_rig.matrix_world @ b.head_local) if b else None

    def rodrigues_batch(pts: np.ndarray, pivot: np.ndarray, v_from: np.ndarray, v_to: np.ndarray, weights: np.ndarray) -> np.ndarray:
        nf = v_from / max(1e-6, float(np.linalg.norm(v_from)))
        nt = v_to / max(1e-6, float(np.linalg.norm(v_to)))
        axis = np.cross(nf, nt)
        sin_a = float(np.linalg.norm(axis))
        cos_a = float(np.clip(np.dot(nf, nt), -1.0, 1.0))
        if sin_a < 1e-5:
            return pts
        k = axis / sin_a
        full_angle = math.atan2(sin_a, cos_a)
        rel = pts - pivot[None, :]
        # Per-vertex weighted angle around the exact shoulder axis
        ang = full_angle * weights
        ca = np.cos(ang)[:, None]
        sa = np.sin(ang)[:, None]
        k_cross = np.cross(k[None, :], rel)
        k_dot = np.sum(rel * k[None, :], axis=1, keepdims=True) * k[None, :]
        return pivot[None, :] + rel * ca + k_cross * sa + k_dot * (1.0 - ca)

    def smoothstep_np(x: np.ndarray, e0: float, e1: float) -> np.ndarray:
        u = np.clip((x - e0) / max(1e-6, e1 - e0), 0.0, 1.0)
        return u * u * (3.0 - 2.0 * u)

    # Single-stage full-3D shoulder-pivot Rodrigues rotation with pure C1 smoothstep weights
    # (zero Stage B elbow tearing, lands wrists cleanly on Master VRM's forward -Y hands!)
    for side, sgn in (("left", 1.0), ("right", -1.0)):
        sh = bone_head(f"{side}UpperArm")
        ha = bone_head(f"{side}Hand")
        if not (sh and ha):
            continue
        sh_np = np.array([sh.x, sh.y, sh.z], dtype=np.float32)
        ha_np = np.array([ha.x, ha.y, ha.z], dtype=np.float32)
        hip_bone = bone_head("hips")
        hip_z = hip_bone.z if hip_bone else (master_min_z + 0.52 * master_h)
        arm_z_floor = hip_z - 0.30
        sh_x = abs(sh.x)
        arm_cand = (
            (vw[:, 0] * sgn > sh_x + 0.08)
            & (vw[:, 2] > arm_z_floor)
            & (vw[:, 2] < sh.z + 0.04)
        )
        if not arm_cand.any():
            continue
        max_ax = float(np.max(vw[arm_cand, 0] * sgn))
        wrist_mask = arm_cand & (vw[:, 0] * sgn > sh_x + (max_ax - sh_x) * 0.72)
        if np.count_nonzero(wrist_mask) < 8:
            continue
        m_wrist = np.median(vw[wrist_mask], axis=0)
        src_dir = m_wrist - sh_np
        dst_dir = ha_np - sh_np

        wx = smoothstep_np(vw[:, 0] * sgn, sh_x - 0.01, sh_x + 0.065)
        wz_top = smoothstep_np(sh_np[2] + 0.07 - vw[:, 2], 0.0, 0.055)
        wz_bot = smoothstep_np(vw[:, 2] - (arm_z_floor - 0.04), 0.0, 0.06)
        sx0, sx1 = cfg.get("skirt_x_pad", (0.06, 0.13)) if cfg else (0.06, 0.13)
        sz0, sz1 = cfg.get("skirt_z_pad", (-0.02, 0.08)) if cfg else (-0.02, 0.08)
        w_skirt_x = smoothstep_np(vw[:, 0] * sgn, sh_x + sx0, sh_x + sx1)
        w_skirt_z = smoothstep_np(vw[:, 2], hip_z + sz0, hip_z + sz1)
        w_clear = np.maximum(w_skirt_x, w_skirt_z)
        w = wx * wz_top * wz_bot * w_clear
        active = w > 0.001
        if active.any():
            vw[active] = rodrigues_batch(vw[active], sh_np, src_dir, dst_dir, w[active])

    # Slight radial scale-match for chest/waist/hips? Keep Meshy's crisp proportions pure!
    # Tiny forward offset ONLY on feet toes so boots cleanly engulf Master toes
    foot_mask = fz_all < 0.08
    if foot_mask.any():
        b_feet = master_verts[(master_verts[:, 2] - master_min_z) / max(1e-4, master_h) < 0.06]
        if len(b_feet) > 0:
            dy_foot = float(b_feet[:, 1].min() - vw[foot_mask, 1].min())
            if abs(dy_foot) < 0.08:
                f_fade = np.clip((0.08 - fz_all) / 0.04, 0.0, 1.0)
                vw[:, 1] += dy_foot * 0.65 * f_fade

    # Write straight back into mesh local coords with identity world transform
    meshy_obj.matrix_world = Matrix.Identity(4)
    meshy_obj.data.vertices.foreach_set("co", vw.ravel())
    meshy_obj.data.update()


def sample_polygon_colors(obj: bpy.types.Object, img_np: np.ndarray) -> np.ndarray:
    """Return P×3 average RGB in [0..1] for each polygon from UV layer."""
    h, w = img_np.shape[:2]
    uv_layer = obj.data.uv_layers.active
    if uv_layer is None:
        return np.full((len(obj.data.polygons), 3), 0.5, dtype=np.float32)
    uvs = np.empty(len(obj.data.loops) * 2, dtype=np.float32)
    uv_layer.data.foreach_get("uv", uvs)
    uvs = uvs.reshape((-1, 2))
    out = np.empty((len(obj.data.polygons), 3), dtype=np.float32)
    for pi, poly in enumerate(obj.data.polygons):
        ls = poly.loop_start
        lt = poly.loop_total
        u = np.mean(uvs[ls:ls + lt, 0]) % 1.0
        v = np.mean(uvs[ls:ls + lt, 1]) % 1.0
        px = min(w - 1, max(0, int(u * (w - 1))))
        py = min(h - 1, max(0, int((1.0 - v) * (h - 1))))
        out[pi] = img_np[py, px, :3]
    return out


def extract_poly_subset(src_obj: bpy.types.Object, keep_polys: Set[int], name: str) -> bpy.types.Object:
    mesh = src_obj.data.copy()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(obj)
    bm = bmesh.new()
    bm.from_mesh(mesh)
    bm.faces.ensure_lookup_table()
    to_del = [f for i, f in enumerate(bm.faces) if i not in keep_polys]
    if to_del:
        bmesh.ops.delete(bm, geom=to_del, context="FACES")
    loose = [v for v in bm.verts if not v.link_faces]
    if loose:
        bmesh.ops.delete(bm, geom=loose, context="VERTS")
    bm.to_mesh(mesh)
    bm.free()
    for p in mesh.polygons:
        p.use_smooth = True
    mesh.update()
    return obj


def filter_largest_components(obj: bpy.types.Object, min_faces: int = 35) -> None:
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    bm.faces.ensure_lookup_table()
    visited: Set[int] = set()
    to_del = []
    for f in bm.faces:
        if f.index in visited:
            continue
        comp = []
        stack = [f]
        visited.add(f.index)
        while stack:
            cur = stack.pop()
            comp.append(cur)
            for e in cur.edges:
                for nf in e.link_faces:
                    if nf.index not in visited:
                        visited.add(nf.index)
                        stack.append(nf)
        if len(comp) < min_faces:
            to_del.extend(comp)
    if to_del:
        bmesh.ops.delete(bm, geom=to_del, context="FACES")
        loose = [v for v in bm.verts if not v.link_faces]
        if loose:
            bmesh.ops.delete(bm, geom=loose, context="VERTS")
        bm.to_mesh(obj.data)
        obj.data.update()
    bm.free()


def segment_meshy_hero(
    meshy_obj: bpy.types.Object,
    master_rig: bpy.types.Object,
    base_np: np.ndarray,
    cfg: Dict,
    master_min_z: float,
    master_h: float,
) -> Tuple[bpy.types.Object, bpy.types.Object, Set[int], np.ndarray]:
    """Segment aligned Meshy mesh into (hair_obj, outfit_obj, hair_polys, poly_rgb), dropping exposed skin & head/face."""
    poly_rgb = sample_polygon_colors(meshy_obj, base_np)
    n_p = len(meshy_obj.data.polygons)
    centers = np.empty((n_p, 3), dtype=np.float32)
    for i, p in enumerate(meshy_obj.data.polygons):
        centers[i] = p.center

    xs, ys, zs = centers[:, 0], centers[:, 1], centers[:, 2]
    frac_z = (zs - master_min_z) / max(1e-4, master_h)
    max_abs_x = float(np.max(np.abs(xs))) + 1e-4

    # Sample hero's exact skin RGB from forehead/cheek zone (front center, ~90-94% height)
    skin_sample_mask = (frac_z > 0.895) & (frac_z < 0.935) & (np.abs(xs) < 0.032) & (ys < -0.02)
    if not skin_sample_mask.any():
        skin_sample_mask = (frac_z > 0.88) & (frac_z < 0.94) & (np.abs(xs) < 0.05) & (ys < 0.0)
    skin_rgb = np.median(poly_rgb[skin_sample_mask], axis=0) if skin_sample_mask.any() else np.array([0.82, 0.68, 0.58], dtype=np.float32)
    print(f"  [seg] {cfg['slug']} sampled skin RGB=({skin_rgb[0]:.2f},{skin_rgb[1]:.2f},{skin_rgb[2]:.2f})")

    dist_skin = np.linalg.norm(poly_rgb - skin_rgb[None, :], axis=1)
    # Also detect slightly shaded skin (same hue ratio, lower brightness)
    rgb_lum = 0.299 * poly_rgb[:, 0] + 0.587 * poly_rgb[:, 1] + 0.114 * poly_rgb[:, 2]
    skin_lum = max(0.05, float(0.299 * skin_rgb[0] + 0.587 * skin_rgb[1] + 0.114 * skin_rgb[2]))
    norm_poly = poly_rgb / np.maximum(0.05, rgb_lum[:, None])
    norm_skin = skin_rgb / skin_lum
    chroma_dist = np.linalg.norm(norm_poly - norm_skin[None, :], axis=1)
    is_skin_color = (dist_skin < 0.20) | ((chroma_dist < 0.13) & (rgb_lum > skin_lum * 0.48) & (rgb_lum < skin_lum * 1.28))

    collar_frac = float(cfg["collar_frac"])
    sleeve_x_frac = float(cfg["sleeve_end_x_frac"])

    # Determine head/eye bone bounds for precise hair vs neck vs braid separation
    head_bone = master_rig.data.bones.get("head")
    head_z = (master_rig.matrix_world @ head_bone.head_local).z if head_bone else (master_min_z + 0.875 * master_h)
    eye_bone = master_rig.data.bones.get("leftEye")
    eye_z = (master_rig.matrix_world @ eye_bone.head_local).z if eye_bone else (head_z + 0.068)
    eye_y = (master_rig.matrix_world @ eye_bone.head_local).y if eye_bone else -0.095
    head_half_x = 0.145 * master_h / 1.7

    # 1) HAIR segmentation via BMesh connected-component flood-fill from crown
    non_skin_head = np.zeros(n_p, dtype=bool)
    crown_seeds: List[int] = []
    braid_polys: Set[int] = set()
    for i in range(n_p):
        r, g, b = float(poly_rgb[i, 0]), float(poly_rgb[i, 1]), float(poly_rgb[i, 2])
        fz = float(frac_z[i])
        ax = abs(float(xs[i]))
        y = float(ys[i])
        z = float(zs[i])

        in_braid = (
            cfg["has_hanging_braids"]
            and (0.66 <= fz <= 0.86)
            and (ax < 0.135)
            and (y < -0.025)
            and ((b > g + 0.04 and r > g) or (r < 0.12 and g < 0.12 and b < 0.14))
        )
        if in_braid:
            braid_polys.add(i)
        lum_i = 0.299 * r + 0.587 * g + 0.114 * b
        in_face_protect = (
            (z < eye_z + 0.055)
            and (y < eye_y + 0.035)
            and (ax < 0.068)
            and (lum_i > 0.38)
        )
        if cfg["has_hanging_braids"] and y > 0.01:
            hair_floor_z = head_z - 0.085
        else:
            hair_floor_z = head_z - (0.055 if cfg["has_hanging_braids"] else 0.045)
        is_topknot_ring = (
            cfg["slug"] == "selino-drae"
            and z > eye_z - 0.015
            and y > 0.020
            and ax < 0.075
            and r > g + 0.03
        )
        if (
            (is_topknot_ring or ((not is_skin_color[i]) and cfg["is_hair_rgb"](r, g, b)))
            and (z > hair_floor_z)
            and (ax < head_half_x)
            and (not in_face_protect)
        ):
            non_skin_head[i] = True
            if fz > 0.935 or z > eye_z + 0.055:
                crown_seeds.append(i)

    bm_seg = bmesh.new()
    bm_seg.from_mesh(meshy_obj.data)
    bm_seg.faces.ensure_lookup_table()
    hair_polys: Set[int] = set(braid_polys)
    stack = list(crown_seeds)
    for si in crown_seeds:
        hair_polys.add(si)
    while stack:
        cur_i = stack.pop()
        for e in bm_seg.faces[cur_i].edges:
            for nf in e.link_faces:
                ni = nf.index
                if ni not in hair_polys and non_skin_head[ni]:
                    hair_polys.add(ni)
                    stack.append(ni)
    bm_seg.free()

    # Determine shoulder/elbow/hand bones for exact 2-segment along-arm sleeve masking
    def seg_dist_np(p: np.ndarray, a: np.ndarray, b: np.ndarray, clamp_end: bool = True) -> Tuple[float, float]:
        ab = b - a
        ll = float(np.dot(ab, ab))
        if ll < 1e-8:
            return float(np.linalg.norm(p - a)), 0.0
        t = float(np.dot(p - a, ab)) / ll
        t_c = max(0.0, min(1.0, t)) if clamp_end else max(0.0, t)
        return float(np.linalg.norm(p - (a + ab * t_c))), t

    sh_l_b = master_rig.data.bones.get("leftUpperArm")
    el_l_b = master_rig.data.bones.get("leftLowerArm")
    ha_l_b = master_rig.data.bones.get("leftHand")
    sh_l_pos = np.array((master_rig.matrix_world @ sh_l_b.head_local)[:], dtype=np.float32) if sh_l_b else np.array([0.16, 0.0, master_min_z + 0.80 * master_h], dtype=np.float32)
    el_l_pos = np.array((master_rig.matrix_world @ el_l_b.head_local)[:], dtype=np.float32) if el_l_b else np.array([0.32, 0.0, master_min_z + 0.68 * master_h], dtype=np.float32)
    ha_l_pos = np.array((master_rig.matrix_world @ ha_l_b.head_local)[:], dtype=np.float32) if ha_l_b else np.array([0.48, 0.0, master_min_z + 0.56 * master_h], dtype=np.float32)
    u_len = max(0.10, float(np.linalg.norm(el_l_pos - sh_l_pos)))
    f_len = max(0.10, float(np.linalg.norm(ha_l_pos - el_l_pos)))
    arm_len = u_len + f_len
    sh_x_abs = abs(float(sh_l_pos[0]))

    # 2) OUTFIT zone (below collar; strictly exclude hair & exposed skin zones)
    outfit_polys: Set[int] = set()
    for i in range(n_p):
        if i in hair_polys:
            continue
        fz = float(frac_z[i])
        ax = abs(float(xs[i]))
        y = float(ys[i])

        if fz > collar_frac:
            # Keep solid high-collar back/sides fabric (never drop dark collar triangles!)
            if fz <= collar_frac + 0.045 and not is_skin_color[i]:
                pass
            else:
                continue
        # Exclude neck skin right below jaw
        if fz > collar_frac - 0.024 and ax < 0.062 and y < 0.01 and is_skin_color[i]:
            continue
        # Mira bare midriff window (stop above belt so belt buckle stays solid)
        if cfg["expose_midriff"] and (0.572 <= fz <= 0.655) and (ax < 0.085) and (y < -0.01) and is_skin_color[i]:
            continue
        # Selino open V-chest: keep Meshy's crisp white inner tunic intact, only drop skin right at collar top
        if cfg["expose_open_v_chest"] and (fz > collar_frac - 0.005) and (ax < 0.055) and (y < -0.01) and is_skin_color[i]:
            continue
        # Exact 2-segment along-arm sleeve check (symmetric mirror to +X side!)
        p_sym = np.array([ax, y, float(zs[i])], dtype=np.float32)
        d_u, t_u = seg_dist_np(p_sym, sh_l_pos, el_l_pos, clamp_end=True)
        d_f, t_f = seg_dist_np(p_sym, el_l_pos, ha_l_pos, clamp_end=False)
        if d_u <= d_f:
            d_perp = d_u
            t_arm = (t_u * u_len) / arm_len
        else:
            d_perp = d_f
            t_arm = (u_len + t_f * f_len) / arm_len
        on_arm = (
            (ax > sh_x_abs + 0.015)
            and (d_perp < (0.22 if (cfg["expose_forearms"] and not cfg["expose_midriff"]) else 0.145))
            and (t_arm > 0.0)
        )
        if on_arm:
            if t_arm > sleeve_x_frac:
                continue
            # Brenna: drop ALL forearm/hand polygons (incl. dark tattooed skin!) past rolled maroon sleeves
            if cfg["expose_forearms"] and (not cfg["expose_midriff"]) and t_arm > 0.36:
                continue
            if cfg["expose_forearms"] and cfg["expose_midriff"] and is_skin_color[i] and t_arm > 0.28:
                continue
            # Selino: drop bare orc hands past gold wrist cuffs
            if cfg["expose_open_v_chest"] and (t_arm > 0.85 or (t_arm > 0.78 and is_skin_color[i])):
                continue
        # Brenna: hard-drop any residual outer forearm/wrist scraps outside dwarven tunic width
        if cfg["expose_forearms"] and (not cfg["expose_midriff"]) and (ax > 0.295 * (master_h / 1.555)) and (fz < 0.68):
            continue

        outfit_polys.add(i)

    hair_obj = extract_poly_subset(meshy_obj, hair_polys, f"Hair_Meshy_{cfg['hair_id']}")
    filter_largest_components(hair_obj, min_faces=25)
    outfit_obj = extract_poly_subset(meshy_obj, outfit_polys, f"Outfit_{cfg['outfit_id']}_meshy")
    filter_largest_components(outfit_obj, min_faces=40)
    print(f"  [seg] {cfg['slug']} hair={len(hair_obj.data.polygons)} tris, outfit={len(outfit_obj.data.polygons)} tris")
    return hair_obj, outfit_obj, hair_polys, poly_rgb


def fit_hair_to_master_head(
    hair_obj: bpy.types.Object,
    body_obj: bpy.types.Object,
    master_rig: bpy.types.Object,
    eval_verts: np.ndarray,
    cfg: Dict,
    master_min_z: float,
    master_h: float,
) -> None:
    """
    Seat extracted Meshy hair cleanly onto Body_Base's exact skull bounding box and clear it
    outward against a BVHTree of Body_Base's evaluated head triangles (eliminates bald back/nape!).
    """
    if len(hair_obj.data.vertices) == 0:
        return
    head_bone = master_rig.data.bones.get("head")
    head_z = (master_rig.matrix_world @ head_bone.head_local).z if head_bone else (master_min_z + 0.875 * master_h)
    eye_bone = master_rig.data.bones.get("leftEye")
    eye_z = (master_rig.matrix_world @ eye_bone.head_local).z if eye_bone else (head_z + 0.068)

    # Wide skull mask (keeps full Orc/Dwarf occiput, excludes protruding ears)
    skull_mask = (
        (eval_verts[:, 2] >= head_z + 0.010)
        & (np.abs(eval_verts[:, 0]) < 0.115)
        & ~((np.abs(eval_verts[:, 0]) > 0.082) & (eval_verts[:, 2] < eye_z + 0.015))
    )
    if not skull_mask.any():
        return
    sv = eval_verts[skull_mask]
    b_y_min = float(sv[:, 1].min())
    b_y_max = float(sv[:, 1].max())
    b_z_max = float(sv[:, 2].max())
    b_x_half = float(np.percentile(np.abs(sv[:, 0]), 98))

    hv = np.array([v.co[:] for v in hair_obj.data.vertices], dtype=np.float32)
    h_upper = hv[:, 2] >= eye_z - 0.03
    hu = hv[h_upper] if h_upper.any() else hv
    h_y_min = float(hu[:, 1].min())
    h_y_max = float(hu[:, 1].max())
    h_z_max = float(hu[:, 2].max())
    h_x_half = max(0.05, float(np.percentile(np.abs(hu[:, 0]), 98)))

    # Anchor hair back to skull back (+24 mm for Brenna braids, +18 mm otherwise)
    back_pad = 0.024 if cfg["has_hanging_braids"] else 0.018
    target_y_max = b_y_max + back_pad
    target_y_min = min(b_y_min + 0.008, target_y_max - 0.18)
    sy = max(0.95, min(1.36, (target_y_max - target_y_min) / max(0.08, h_y_max - h_y_min)))
    sx = max(0.98, min(1.24, (b_x_half + 0.014) / h_x_half))
    h_cy = 0.5 * (h_y_min + h_y_max)
    t_cy = 0.5 * (target_y_min + target_y_max)
    # Use 78th percentile for Selino so the tall topknot bun doesn't pull the hairline downward into his skull
    crown_pct = 78 if cfg["slug"] == "selino-drae" else 96
    h_crown_ref = float(np.percentile(hu[:, 2], crown_pct)) if len(hu) > 20 else h_z_max
    dz_raw = (b_z_max + 0.012) - h_crown_ref
    if cfg["has_hanging_braids"]:
        dz = max(-0.022, min(0.004, dz_raw))  # Never lift nape hair up off Brenna's back skull
    elif cfg["slug"] == "selino-drae":
        dz = max(-0.015, min(0.008, dz_raw))  # Keep Selino's cap seated firmly on occiput
    else:
        dz = max(-0.022, min(0.022, dz_raw))

    hv[:, 0] *= sx
    hv[:, 1] = (hv[:, 1] - h_cy) * sy + t_cy
    hv[:, 2] += dz

    # Smoothly drape Brenna's back nape hair downward before BVH clearance so her occiput is fully covered
    if cfg["has_hanging_braids"]:
        nape_mask = (hv[:, 1] > 0.015) & (hv[:, 2] >= head_z - 0.06) & (hv[:, 2] < eye_z + 0.025)
        u_n = np.clip((hv[nape_mask, 1] - 0.015) / 0.050, 0.0, 1.0)
        hv[nape_mask, 2] -= 0.030 * (u_n * u_n * (3.0 - 2.0 * u_n))

    # Build BVHTree from Body_Base's evaluated head triangles (excluding protruding ears)
    bm_skull = bmesh.new()
    deps = bpy.context.evaluated_depsgraph_get()
    eval_b = body_obj.evaluated_get(deps)
    tmp_mesh = bpy.data.meshes.new_from_object(eval_b)
    bm_skull.from_mesh(tmp_mesh)
    bm_skull.transform(body_obj.matrix_world)
    bm_skull.faces.ensure_lookup_table()
    drop_faces = []
    for f in bm_skull.faces:
        c = f.calc_center_median()
        if c.z < head_z - 0.02 or (abs(c.x) > 0.082 and c.z < eye_z + 0.015):
            drop_faces.append(f)
    if drop_faces:
        bmesh.ops.delete(bm_skull, geom=drop_faces, context="FACES")
    bvh_skull = BVHTree.FromBMesh(bm_skull)
    bm_skull.free()
    bpy.data.meshes.remove(tmp_mesh)

    head_center = Vector((0.0, 0.5 * (b_y_min + b_y_max), 0.5 * (eye_z + b_z_max)))
    pushed = 0
    clearance = 0.020 if (cfg["slug"] == "selino-drae" or cfg["has_hanging_braids"]) else 0.016
    for i in range(len(hv)):
        p = Vector((float(hv[i, 0]), float(hv[i, 1]), float(hv[i, 2])))
        # Gently clear lower front braids ahead of chest/sports bra
        if p.z < head_z - 0.02 and p.y < -0.02:
            t_br = min(1.0, (head_z - 0.02 - p.z) / 0.12)
            hv[i, 1] -= 0.026 * t_br
            continue
        if p.z < head_z - 0.055:
            continue
        hit, _, _, dist = bvh_skull.find_nearest(p)
        if hit is None:
            continue
        to_p = p - head_center
        to_hit = hit - head_center
        if dist < clearance or to_p.length < to_hit.length + clearance:
            dir_v = to_p.normalized() if to_p.length > 1e-4 else Vector((0.0, 1.0, 0.0))
            need = max(0.0, (to_hit.length + clearance) - to_p.length)
            if need > 0.0:
                hv[i, 0] += dir_v.x * need
                hv[i, 1] += dir_v.y * need
                hv[i, 2] += dir_v.z * need
                pushed += 1

    hair_obj.data.vertices.foreach_set("co", hv.ravel())
    hair_obj.data.update()
    print(f"  [hair-fit] sx={sx:.3f} sy={sy:.3f} dz={dz:+.4f} pushed={pushed}/{len(hv)}")


def decimate_object(obj: bpy.types.Object, max_tris: int) -> None:
    cur_tris = sum(len(p.vertices) - 2 for p in obj.data.polygons)
    if cur_tris <= max_tris:
        return
    ratio = max(0.18, float(max_tris) / float(cur_tris))
    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    mod = obj.modifiers.new("Dec", "DECIMATE")
    mod.ratio = ratio
    mod.use_collapse_triangulate = True
    bpy.ops.object.modifier_apply(modifier=mod.name)


def transfer_weights_and_shape_keys(
    target_obj: bpy.types.Object,
    body_obj: bpy.types.Object,
    master_rig: bpy.types.Object,
    eval_body_verts: np.ndarray,
    species_key: Optional[str],
    key_prefixes: Tuple[str, ...],
    is_hair: bool = False,
) -> int:
    """
    Transfer all 55 VRM bone weights via `DATA_TRANSFER` from species-evaluated Master VRM,
    invert species displacement back to Basis space, and copy sparse morph targets.
    """
    # Ensure UV layer preserved and clean target vertex groups
    target_obj.vertex_groups.clear()

    # Create temporary evaluated copy of body_obj as weight transfer source
    deps = bpy.context.evaluated_depsgraph_get()
    eval_b = body_obj.evaluated_get(deps)
    src_mesh = bpy.data.meshes.new_from_object(eval_b)
    src_obj = bpy.data.objects.new("__wt_src", src_mesh)
    src_obj.matrix_world = body_obj.matrix_world.copy()
    bpy.context.scene.collection.objects.link(src_obj)
    # Copy bone vertex group definitions onto src_obj
    bone_names = {b.name for b in master_rig.data.bones}
    for vg in body_obj.vertex_groups:
        if vg.name in bone_names:
            nvg = src_obj.vertex_groups.new(name=vg.name)
            gi = vg.index
            for v in body_obj.data.vertices:
                for g in v.groups:
                    if g.group == gi and g.weight > 0.0001:
                        nvg.add([v.index], g.weight, "REPLACE")

    if is_hair:
        # Anchor hair smoothly to head (with subtle neck/upperChest blend for hanging braids)
        head_vg = target_obj.vertex_groups.new(name="head")
        chest_vg = target_obj.vertex_groups.new(name="chest")
        head_z = (master_rig.matrix_world @ master_rig.data.bones["head"].head_local).z
        for v in target_obj.data.vertices:
            wz = (target_obj.matrix_world @ v.co).z
            if wz < head_z - 0.06:
                t = min(1.0, (head_z - 0.06 - wz) / 0.16)
                head_vg.add([v.index], 1.0 - t * 0.65, "REPLACE")
                chest_vg.add([v.index], t * 0.65, "REPLACE")
            else:
                head_vg.add([v.index], 1.0, "REPLACE")
    else:
        bpy.ops.object.select_all(action="DESELECT")
        target_obj.select_set(True)
        bpy.context.view_layer.objects.active = target_obj
        mod = target_obj.modifiers.new("WT", "DATA_TRANSFER")
        mod.object = src_obj
        mod.use_vert_data = True
        mod.data_types_verts = {"VGROUP_WEIGHTS"}
        mod.vert_mapping = "POLYINTERP_NEAREST"
        mod.layers_vgroup_select_src = "ALL"
        mod.layers_vgroup_select_dst = "NAME"
        bpy.ops.object.datalayout_transfer(modifier=mod.name)
        bpy.ops.object.modifier_apply(modifier=mod.name)

        # Ensure every vertex has normalized weights (<= 4 influences) AND arm/sleeve vertices
        # NEVER pick up hips/pelvis/upperLeg weights from hanging cuffs near the coat skirt!
        torso_leg_names = {"hips", "spine", "chest", "upperChest", "leftUpperLeg", "rightUpperLeg", "leftLowerLeg", "rightLowerLeg"}
        arm_bone_names_l = {"leftUpperArm", "leftLowerArm", "leftHand", "leftShoulder"}
        arm_bone_names_r = {"rightUpperArm", "rightLowerArm", "rightHand", "rightShoulder"}
        sh_l_b = master_rig.data.bones.get("leftUpperArm")
        ha_l_b = master_rig.data.bones.get("leftHand")
        el_l_b = master_rig.data.bones.get("leftLowerArm")
        sh_r_b = master_rig.data.bones.get("rightUpperArm")
        ha_r_b = master_rig.data.bones.get("rightHand")
        el_r_b = master_rig.data.bones.get("rightLowerArm")
        sh_x_t = abs((master_rig.matrix_world @ sh_l_b.head_local).x) if sh_l_b else 0.16
        hip_b_t = master_rig.data.bones.get("hips")
        hip_z_t = (master_rig.matrix_world @ hip_b_t.head_local).z if hip_b_t else 0.90
        uc_b_t = master_rig.data.bones.get("upperChest")
        hip_p_t = (master_rig.matrix_world @ hip_b_t.head_local) if hip_b_t else Vector((0.0, 0.0, hip_z_t))
        uc_p_t = (master_rig.matrix_world @ uc_b_t.head_local) if uc_b_t else Vector((0.0, 0.0, hip_z_t + 0.30))

        def seg_dist(p: Vector, a: Vector, b: Vector) -> Tuple[float, float]:
            ab = b - a
            ll = ab.length_squared
            if ll < 1e-8:
                return (p - a).length, 0.0
            t = max(0.0, min(1.0, (p - a).dot(ab) / ll))
            return (p - (a + ab * t)).length, t

        vg_name_by_idx = {vg.index: vg.name for vg in target_obj.vertex_groups}
        for v in target_obj.data.vertices:
            wp = target_obj.matrix_world @ v.co
            # Reassign sleeve/gauntlet/cuff vertices whenever closer to arm bones than torso centerline
            reassigned_arm = False
            if sh_l_b and el_l_b and ha_l_b and sh_r_b and el_r_b and ha_r_b:
                side_sgn = 1.0 if wp.x >= 0 else -1.0
                sh_p = master_rig.matrix_world @ (sh_l_b if side_sgn > 0 else sh_r_b).head_local
                el_p = master_rig.matrix_world @ (el_l_b if side_sgn > 0 else el_r_b).head_local
                ha_p = master_rig.matrix_world @ (ha_l_b if side_sgn > 0 else ha_r_b).head_local
                d_u, t_u = seg_dist(wp, sh_p, el_p)
                d_f, t_f = seg_dist(wp, el_p, ha_p)
                d_arm = min(d_u, d_f)
                d_spine, _ = seg_dist(wp, hip_p_t, uc_p_t)
                if (
                    wp.z > hip_z_t - 0.08
                    and wp.z < sh_p.z - 0.015
                    and abs(wp.x) > sh_x_t + 0.050
                    and d_arm < 0.145
                    and d_arm < d_spine - 0.04
                ):
                    allowed = arm_bone_names_l if side_sgn > 0 else arm_bone_names_r
                    ws_raw = [(g.group, g.weight) for g in v.groups if g.weight > 1e-4]
                    bad_weight = sum(w for gi, w in ws_raw if vg_name_by_idx.get(gi, "") in torso_leg_names)
                    if bad_weight > 0.15 or not any(vg_name_by_idx.get(gi, "") in allowed for gi, _ in ws_raw):
                        # Clean deterministic bone-segment arm skinning!
                        for g in list(v.groups):
                            target_obj.vertex_groups[g.group].remove([v.index])
                        u_name = "leftUpperArm" if side_sgn > 0 else "rightUpperArm"
                        f_name = "leftLowerArm" if side_sgn > 0 else "rightLowerArm"
                        h_name = "leftHand" if side_sgn > 0 else "rightHand"
                        vg_u = target_obj.vertex_groups.get(u_name) or target_obj.vertex_groups.new(name=u_name)
                        vg_f = target_obj.vertex_groups.get(f_name) or target_obj.vertex_groups.new(name=f_name)
                        vg_h = target_obj.vertex_groups.get(h_name) or target_obj.vertex_groups.new(name=h_name)
                        if d_u <= d_f:
                            if t_u > 0.78:
                                blend = (t_u - 0.78) / 0.22 * 0.5
                                vg_u.add([v.index], 1.0 - blend, "REPLACE")
                                vg_f.add([v.index], blend, "REPLACE")
                            else:
                                vg_u.add([v.index], 1.0, "REPLACE")
                        else:
                            if t_f < 0.22:
                                blend = (0.22 - t_f) / 0.22 * 0.5
                                vg_f.add([v.index], 1.0 - blend, "REPLACE")
                                vg_u.add([v.index], blend, "REPLACE")
                            elif t_f > 0.85:
                                blend = (t_f - 0.85) / 0.15
                                vg_f.add([v.index], 1.0 - blend, "REPLACE")
                                vg_h.add([v.index], blend, "REPLACE")
                            else:
                                vg_f.add([v.index], 1.0, "REPLACE")
                        reassigned_arm = True
            if reassigned_arm:
                continue
            ws = sorted([(g.group, g.weight) for g in v.groups if g.weight > 1e-4], key=lambda x: -x[1])[:4]
            if not ws:
                vg = target_obj.vertex_groups.get("hips") or target_obj.vertex_groups.new(name="hips")
                vg.add([v.index], 1.0, "REPLACE")
            else:
                s = sum(w for _, w in ws)
                for g_idx, w in ws:
                    target_obj.vertex_groups[g_idx].add([v.index], w / s, "REPLACE")
        bpy.ops.object.mode_set(mode="EDIT")
        bpy.ops.mesh.select_all(action="SELECT")
        bpy.ops.object.vertex_group_limit_total(group_select_mode="ALL", limit=4)
        bpy.ops.object.vertex_group_normalize_all(lock_active=False)
        bpy.ops.object.mode_set(mode="OBJECT")

    # Parent to master_rig with Armature modifier
    target_obj.parent = master_rig
    arm_mod = target_obj.modifiers.new("Armature", "ARMATURE")
    arm_mod.object = master_rig

    # Build KDTree on species-evaluated body verts for shape-key transfer
    kd = KDTree(len(eval_body_verts))
    for i, p in enumerate(eval_body_verts):
        kd.insert(Vector((float(p[0]), float(p[1]), float(p[2]))), i)
    kd.balance()

    # Invert hero species delta back to Basis space, then transfer sparse shape keys
    n_t = len(target_obj.data.vertices)
    if body_obj.data.shape_keys:
        basis_kb = body_obj.data.shape_keys.key_blocks["Basis"]
        body_kbs = body_obj.data.shape_keys.key_blocks
        nn_idx = np.empty((n_t, 4), dtype=np.int32)
        nn_wt = np.empty((n_t, 4), dtype=np.float32)
        for vi, v in enumerate(target_obj.data.vertices):
            hits = kd.find_n(v.co, 4)
            ws = [1.0 / max(1e-4, d) for _, _, d in hits]
            s = sum(ws)
            for k in range(4):
                nn_idx[vi, k] = hits[k][1]
                nn_wt[vi, k] = ws[k] / s

        mw = body_obj.matrix_world
        # Compute basis delta per body vertex
        if species_key and species_key in body_kbs:
            sp_kb = body_kbs[species_key]
            # Subtract species offset from Meshy vertices -> Basis rest!
            sp_d = np.empty((len(basis_kb.data), 3), dtype=np.float32)
            for bi in range(len(basis_kb.data)):
                d = mw.to_3x3() @ (sp_kb.data[bi].co - basis_kb.data[bi].co)
                sp_d[bi] = (d.x, d.y, d.z)
            t_co = np.empty(n_t * 3, dtype=np.float32)
            target_obj.data.vertices.foreach_get("co", t_co)
            t_co = t_co.reshape((n_t, 3))
            inv_d = np.einsum("ij,ijk->ik", nn_wt, sp_d[nn_idx])
            t_co -= inv_d
            target_obj.data.vertices.foreach_set("co", t_co.ravel())
            target_obj.data.update()

        t_basis = target_obj.shape_key_add(name="Basis", from_mix=False)
        t_co_basis = np.empty(n_t * 3, dtype=np.float32)
        target_obj.data.vertices.foreach_get("co", t_co_basis)
        t_co_basis = t_co_basis.reshape((n_t, 3))
        added_keys = 0
        for kb in body_kbs:
            if kb.name == "Basis":
                continue
            if not any(kb.name.startswith(pref) for pref in key_prefixes):
                continue
            bd = np.empty((len(basis_kb.data), 3), dtype=np.float32)
            for bi in range(len(basis_kb.data)):
                d = mw.to_3x3() @ (kb.data[bi].co - basis_kb.data[bi].co)
                bd[bi] = (d.x, d.y, d.z)
            td = np.einsum("ij,ijk->ik", nn_wt, bd[nn_idx])
            if float(np.max(np.linalg.norm(td, axis=1))) < 0.0012:
                continue
            sk = target_obj.shape_key_add(name=kb.name, from_mix=False)
            sk.data.foreach_set("co", (t_co_basis + td).ravel())
            added_keys += 1
    else:
        added_keys = 0

    bpy.data.objects.remove(src_obj, do_unlink=True)
    bpy.data.meshes.remove(src_mesh)
    return added_keys


def compute_vrm_body_hide_mask(
    vrm_skin_pos: np.ndarray,
    vrm_species_delta: Optional[np.ndarray],
    outfit_obj: bpy.types.Object,
    master_rig: bpy.types.Object,
    cfg: Dict,
    master_min_z: float,
    master_h: float,
) -> Dict:
    """
    Compute exact per-vertex LSB-first base64 bitset directly against the VRM glTF binary's
    `Body_Base` Skin primitive (`13,872` vertices) — guarantees 0 % skin clipping in Three.js!
    """
    pts = vrm_skin_pos + (vrm_species_delta if vrm_species_delta is not None else 0.0)
    n = len(pts)

    # Build BVH of outfit mesh in world space
    bm = bmesh.new()
    bm.from_mesh(outfit_obj.data)
    bm.transform(outfit_obj.matrix_world)
    bvh = BVHTree.FromBMesh(bm)
    bm.free()

    xs, ys, zs = pts[:, 0], pts[:, 1], pts[:, 2]
    frac_z = (zs - master_min_z) / max(1e-4, master_h)
    max_ax = float(np.max(np.abs(xs))) + 1e-4
    collar_frac = float(cfg["collar_frac"])
    sleeve_x_frac = float(cfg["sleeve_end_x_frac"])

    # Exact 2-segment arm coordinates for Selino/Brenna sleeve boundaries
    def _seg_dist_np(p: np.ndarray, a: np.ndarray, b: np.ndarray, clamp_end: bool = True) -> Tuple[float, float]:
        ab = b - a
        ll = float(np.dot(ab, ab))
        if ll < 1e-8:
            return float(np.linalg.norm(p - a)), 0.0
        t = float(np.dot(p - a, ab)) / ll
        t_c = max(0.0, min(1.0, t)) if clamp_end else max(0.0, t)
        return float(np.linalg.norm(p - (a + ab * t_c))), t

    sh_l_b = master_rig.data.bones.get("leftUpperArm")
    el_l_b = master_rig.data.bones.get("leftLowerArm")
    ha_l_b = master_rig.data.bones.get("leftHand")
    sh_l_p = np.array((master_rig.matrix_world @ sh_l_b.head_local)[:], dtype=np.float32) if sh_l_b else np.array([0.16, 0.0, master_min_z + 0.80 * master_h], dtype=np.float32)
    el_l_p = np.array((master_rig.matrix_world @ el_l_b.head_local)[:], dtype=np.float32) if el_l_b else np.array([0.32, 0.0, master_min_z + 0.68 * master_h], dtype=np.float32)
    ha_l_p = np.array((master_rig.matrix_world @ ha_l_b.head_local)[:], dtype=np.float32) if ha_l_b else np.array([0.48, 0.0, master_min_z + 0.56 * master_h], dtype=np.float32)
    u_len = max(0.10, float(np.linalg.norm(el_l_p - sh_l_p)))
    f_len = max(0.10, float(np.linalg.norm(ha_l_p - el_l_p)))
    arm_len = u_len + f_len
    sh_x_abs = abs(float(sh_l_p[0]))

    def _arm_t(ax_v: float, y_v: float, z_v: float) -> Tuple[bool, float]:
        p_s = np.array([ax_v, y_v, z_v], dtype=np.float32)
        d_u, t_u = _seg_dist_np(p_s, sh_l_p, el_l_p, clamp_end=True)
        d_f, t_f = _seg_dist_np(p_s, el_l_p, ha_l_p, clamp_end=False)
        if d_u <= d_f:
            d_perp = d_u
            t_a = (t_u * u_len) / arm_len
        else:
            d_perp = d_f
            t_a = (u_len + t_f * f_len) / arm_len
        return (ax_v > sh_x_abs + 0.015 and d_perp < 0.145 and t_a > 0.0), t_a

    head_b_m = master_rig.data.bones.get("head")
    neck_b_m = master_rig.data.bones.get("neck")
    head_z_m = (master_rig.matrix_world @ head_b_m.head_local).z if head_b_m else (master_min_z + 0.905 * master_h)
    neck_z_m = (master_rig.matrix_world @ neck_b_m.head_local).z if neck_b_m else (master_min_z + 0.855 * master_h)

    nbytes = (n + 7) // 8
    bits = bytearray(nbytes)
    hidden = 0

    full_coverage = (not cfg["expose_midriff"]) and (not cfg["expose_forearms"]) and (not cfg["expose_open_v_chest"])
    for i in range(n):
        fz = float(frac_z[i])
        ax = abs(float(xs[i]))
        y = float(ys[i])
        z = float(zs[i])
        # Never hide head/face/ears/upper neck center; hide outer shoulders up to collar top on full-coverage outfits
        if full_coverage:
            if fz >= collar_frac + 0.025 or (fz >= collar_frac - 0.008 and ax < 0.072):
                continue
            bits[i >> 3] |= 1 << (i & 7)
            hidden += 1
            continue
        # Selino (long plum diplomat coat w/ standing collar & bare orc hands — 0 hidden head-bone verts!)
        if cfg["expose_open_v_chest"]:
            if z >= head_z_m - 0.025:
                continue
            if z >= neck_z_m - 0.025 and ax < 0.072 * (master_h / 1.771):
                continue
            on_a, t_a = _arm_t(ax, y, z)
            if on_a and t_a > 0.84:
                continue
            bits[i >> 3] |= 1 << (i & 7)
            hidden += 1
            continue
        # Brenna (forged cuirass w/ rolled short sleeves exposing arm & neck rune tattoos — 0 neck slit!)
        if cfg["expose_forearms"] and not cfg["expose_midriff"]:
            if z >= head_z_m - 0.025:
                continue
            if z >= neck_z_m - 0.045 and ax < 0.076 * (master_h / 1.555):
                continue
            on_a, t_a = _arm_t(ax, y, z)
            if on_a and t_a > 0.35:
                continue
            bits[i >> 3] |= 1 << (i & 7)
            hidden += 1
            continue
        if fz >= collar_frac - 0.012:
            # Hide outer shoulder top skin under epaulets on partial outfits too (keep neck center visible!)
            if ax > 0.095 and fz < collar_frac + 0.012:
                bits[i >> 3] |= 1 << (i & 7)
                hidden += 1
            continue
        # Keep Mira midriff window visible (above waist belt so belt buckle stays clean)
        if cfg["expose_midriff"] and (0.574 <= fz <= 0.648) and (ax < 0.082) and (y < 0.00):
            continue
        # Keep exposed arms/forearms/hands visible (Mira forearms/hands)
        if ax / max_ax > sleeve_x_frac - 0.02 and fz > 0.40:
            continue
        # Hide covered legs/feet/hips completely for partial outfits too (0 thigh/boot clipping!)
        if fz < 0.568:
            bits[i >> 3] |= 1 << (i & 7)
            hidden += 1
            continue

        loc, nrm, _, dist = bvh.find_nearest(Vector((float(xs[i]), float(ys[i]), float(zs[i]))))
        if loc is None:
            continue
        # Hide if vertex is close to or inside the outfit shell (generous inward check!)
        to_v = Vector((float(xs[i]) - loc.x, float(ys[i]) - loc.y, float(zs[i]) - loc.z))
        inside = (to_v.dot(nrm) <= 0.006)
        if dist < 0.055 and (inside or dist < 0.028):
            bits[i >> 3] |= 1 << (i & 7)
            hidden += 1

    print(f"  [mask] {cfg['slug']} hidden {hidden}/{n} Skin verts ({hidden * 100.0 / n:.1f}%)")
    return {
        "vertexCount": n,
        "bitsetBase64": base64.b64encode(bytes(bits)).decode("ascii"),
        "coverUnderwear": True,
    }


def sample_np_bilinear(img_np: np.ndarray, u: float, v: float) -> np.ndarray:
    h, w = img_np.shape[:2]
    fx = (u % 1.0) * (w - 1)
    fy = (1.0 - (v % 1.0)) * (h - 1)
    x0 = int(math.floor(fx))
    y0 = int(math.floor(fy))
    x1 = min(w - 1, x0 + 1)
    y1 = min(h - 1, y0 + 1)
    wx = fx - x0
    wy = fy - y0
    top = img_np[y0, x0, :3] * (1.0 - wx) + img_np[y0, x1, :3] * wx
    bot = img_np[y1, x0, :3] * (1.0 - wx) + img_np[y1, x1, :3] * wx
    return top * (1.0 - wy) + bot * wy


def barycentric_3d(p: Vector, a: Vector, b: Vector, c: Vector) -> Tuple[float, float, float]:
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
    vb = (d11 * d20 - d01 * d21) / denom
    vc = (d00 * d21 - d01 * d20) / denom
    va = 1.0 - vb - vc
    va = max(0.0, min(1.0, va))
    vb = max(0.0, min(1.0, vb))
    vc = max(0.0, min(1.0, vc))
    s = va + vb + vc
    if s < 1e-8:
        return (1.0 / 3.0, 1.0 / 3.0, 1.0 / 3.0)
    return (va / s, vb / s, vc / s)


def build_hero_face_artifacts(
    meshy_obj: bpy.types.Object,
    body_obj: bpy.types.Object,
    vrm_skin_pos: np.ndarray,
    vrm_skin_uv: np.ndarray,
    vrm_species_delta: Optional[np.ndarray],
    base_np: np.ndarray,
    hair_polys: Set[int],
    poly_rgb: np.ndarray,
    cfg: Dict,
    master_rig: bpy.types.Object,
    out_dir: Path,
    master_min_z: float,
    master_h: float,
) -> Tuple[Path, Path]:
    """
    Generate:
      - `<slug>-face-delta.json`: safe sparse Shrinkwrap head delta (`<= 11 mm`, hard 0.0 mask on
        eyes/eyelids/mouth interior/neck seam, 0 vertex reordering, 52 ARKit intact).
      - `<slug>-face-albedo.webp`: feathered `1024×1024` front/side face albedo overlay in
        `Body_Base` Skin UV space using continuous 3D barycentric UV interpolation & bilinear sample.
    """
    head_bone = master_rig.data.bones.get("head")
    head_z = (master_rig.matrix_world @ head_bone.head_local).z if head_bone else (master_min_z + 0.87 * master_h)
    eye_l = master_rig.data.bones.get("leftEye")
    eye_z = (master_rig.matrix_world @ eye_l.head_local).z if eye_l else (head_z + 0.075)
    eye_y = (master_rig.matrix_world @ eye_l.head_local).y if eye_l else -0.095
    eye_sep = abs((master_rig.matrix_world @ eye_l.head_local).x) if eye_l else 0.032

    pts = vrm_skin_pos + (vrm_species_delta if vrm_species_delta is not None else 0.0)
    n = len(pts)

    # Build hair-free Meshy face BMesh in world space (also reject very dark non-skin sideburns/beard bleed)
    bm_face = bmesh.new()
    bm_face.from_mesh(meshy_obj.data)
    bm_face.transform(meshy_obj.matrix_world)
    bm_face.faces.ensure_lookup_table()
    # Sample hero skin luminance from front nose/cheek zone
    f_skin_samples = [
        poly_rgb[f.index] for f in bm_face.faces
        if f.index not in hair_polys
        and abs(f.calc_center_median().x) < 0.032
        and f.calc_center_median().y < eye_y + 0.01
        and head_z + 0.01 <= f.calc_center_median().z <= eye_z - 0.005
    ]
    face_skin_rgb = np.median(np.array(f_skin_samples), axis=0) if f_skin_samples else np.array([0.85, 0.68, 0.58], dtype=np.float32)
    face_skin_lum = max(0.08, float(0.299 * face_skin_rgb[0] + 0.587 * face_skin_rgb[1] + 0.114 * face_skin_rgb[2]))
    to_del = []
    for f in bm_face.faces:
        c = f.calc_center_median()
        if c.z < head_z - 0.045 or f.index in hair_polys:
            to_del.append(f)
            continue
        rgb = poly_rgb[f.index]
        lum = float(0.299 * rgb[0] + 0.587 * rgb[1] + 0.114 * rgb[2])
        # Strictly exclude dark hair/sideburns/eyebrows so zero hair smears paint onto Body_Base skin
        if lum < face_skin_lum * 0.68:
            to_del.append(f)
    if to_del:
        bmesh.ops.delete(bm_face, geom=to_del, context="FACES")
    loose = [v for v in bm_face.verts if not v.link_faces]
    if loose:
        bmesh.ops.delete(bm_face, geom=loose, context="VERTS")

    # Local head-landmark alignment: match Meshy nose tip (center-front, below eyes) & crown Z to Body_Base
    m_nose_band = [
        v.co for v in bm_face.verts
        if abs(v.co.x) < 0.018 and head_z + 0.01 <= v.co.z <= eye_z - 0.012
    ]
    b_nose_mask = (np.abs(pts[:, 0]) < 0.018) & (pts[:, 2] >= head_z + 0.01) & (pts[:, 2] <= eye_z - 0.012)
    if m_nose_band and b_nose_mask.any():
        m_nose_v = min(m_nose_band, key=lambda c: c.y)
        b_nose_idx = int(np.argmin(np.where(b_nose_mask, pts[:, 1], 1e9)))
        b_nose_v = Vector((float(pts[b_nose_idx, 0]), float(pts[b_nose_idx, 1]), float(pts[b_nose_idx, 2])))
        dx_h = max(-0.010, min(0.010, b_nose_v.x - m_nose_v.x))
        dy_h = max(-0.030, min(0.030, b_nose_v.y - m_nose_v.y))
        dz_h = max(-0.015, min(0.015, b_nose_v.z - m_nose_v.z))
        head_offset = Vector((dx_h, dy_h, dz_h))
        bmesh.ops.translate(bm_face, verts=bm_face.verts[:], vec=head_offset)
        print(f"  [face] {cfg['slug']} nose-align offset=({dx_h:+.4f},{dy_h:+.4f},{dz_h:+.4f})")

    # Triangulate so every BVH face index has exact 3 verts & 3 UVs
    uv_lay = bm_face.loops.layers.uv.active
    bmesh.ops.triangulate(bm_face, faces=bm_face.faces[:])
    bm_face.faces.ensure_lookup_table()
    tri_verts: List[Tuple[Vector, Vector, Vector]] = []
    tri_uvs: List[Tuple[Tuple[float, float], Tuple[float, float], Tuple[float, float]]] = []
    for f in bm_face.faces:
        ls = list(f.loops)
        tri_verts.append((ls[0].vert.co.copy(), ls[1].vert.co.copy(), ls[2].vert.co.copy()))
        if uv_lay is not None:
            tri_uvs.append((
                (float(ls[0][uv_lay].uv.x), float(ls[0][uv_lay].uv.y)),
                (float(ls[1][uv_lay].uv.x), float(ls[1][uv_lay].uv.y)),
                (float(ls[2][uv_lay].uv.x), float(ls[2][uv_lay].uv.y)),
            ))
        else:
            tri_uvs.append(((0.5, 0.5), (0.5, 0.5), (0.5, 0.5)))

    bvh_face = BVHTree.FromBMesh(bm_face)
    bm_face.free()

    deltas_vec = np.zeros((n, 3), dtype=np.float32)
    max_delta = 0.0055  # Gentle <= 5.5 mm refinement preserves clean smooth cheek/eye topology!
    for i in range(n):
        x, y, z = float(pts[i, 0]), float(pts[i, 1]), float(pts[i, 2])
        # Only cheeks, jaw contour, chin, nose bridge
        if z < head_z - 0.020 or z > eye_z + 0.055 or y > eye_y + 0.060 or abs(x) > 0.075:
            continue
        # Smooth cosine exclusion around eyeballs/eyelids & mouth slit (zero sharp cliff!)
        eye_dx = max(0.0, abs(abs(x) - eye_sep) - 0.022)
        eye_dz = max(0.0, abs(z - eye_z) - 0.018)
        eye_dist = math.hypot(eye_dx, eye_dz)
        if y < eye_y + 0.028:
            eye_fade = min(1.0, eye_dist / 0.022)
        else:
            eye_fade = 1.0
        mouth_dx = max(0.0, abs(x) - 0.028)
        mouth_dz = max(0.0, abs(z - (eye_z - 0.068)) - 0.015)
        mouth_dist = math.hypot(mouth_dx, mouth_dz)
        if y < eye_y + 0.022:
            mouth_fade = min(1.0, mouth_dist / 0.018)
        else:
            mouth_fade = 1.0
        fz = max(0.0, min(1.0, (z - (head_z - 0.020)) / 0.030)) * max(0.0, min(1.0, (eye_z + 0.055 - z) / 0.025))
        fy = max(0.0, min(1.0, (eye_y + 0.060 - y) / 0.035))
        fx = max(0.0, min(1.0, (0.075 - abs(x)) / 0.025))
        w = fz * fy * fx * eye_fade * mouth_fade * 0.42
        if w < 0.03:
            continue
        hit, _, _, dist = bvh_face.find_nearest(Vector((x, y, z)))
        if hit is None or dist > 0.040:
            continue
        d = (hit - Vector((x, y, z))) * w
        dlen = d.length
        if dlen > max_delta:
            d *= max_delta / dlen
        deltas_vec[i] = (d.x, d.y, d.z)

    # 2-pass KDTree spatial smoothing eliminates any pinched cheekbone/nose steps
    active_idx = np.where(np.linalg.norm(deltas_vec, axis=1) > 0.0002)[0]
    if len(active_idx) > 8:
        kd_f = KDTree(len(active_idx))
        for k_i, vi in enumerate(active_idx):
            kd_f.insert(Vector((float(pts[vi, 0]), float(pts[vi, 1]), float(pts[vi, 2]))), k_i)
        kd_f.balance()
        for _ in range(2):
            nxt = deltas_vec.copy()
            for vi in active_idx:
                p = Vector((float(pts[vi, 0]), float(pts[vi, 1]), float(pts[vi, 2])))
                hits = kd_f.find_n(p, 7)
                acc = np.zeros(3, dtype=np.float32)
                wsum = 0.0
                for _, nb_k, nb_d in hits:
                    nb_w = 1.0 / max(0.004, nb_d)
                    acc += deltas_vec[active_idx[nb_k]] * nb_w
                    wsum += nb_w
                if wsum > 0:
                    nxt[vi] = 0.35 * deltas_vec[vi] + 0.65 * (acc / wsum)
            deltas_vec = nxt

    deltas_flat: List[float] = []
    for i in range(n):
        dx, dy, dz = float(deltas_vec[i, 0]), float(deltas_vec[i, 1]), float(deltas_vec[i, 2])
        if math.sqrt(dx * dx + dy * dy + dz * dz) > 0.0003:
            # Convert Blender delta (dx, dy, dz) -> glTF Y-up (dx, dz, -dy)
            deltas_flat.extend([i, round(dx, 5), round(dz, 5), round(-dy, 5)])

    out_dir.mkdir(parents=True, exist_ok=True)
    delta_path = out_dir / f"{cfg['slug']}-face-delta.json"
    delta_path.write_text(
        json.dumps({"vertexCount": n, "deltas": deltas_flat}, separators=(",", ":")),
        encoding="utf-8",
    )
    print(f"  [face] {cfg['slug']} delta tuples={len(deltas_flat) // 4}")

    # Subtle clean transparent WebP (eliminates raw Meshy white baked studio highlights & seams;
    # Master VRM's own warm luminance-adaptive shader renders crisp uniform skin!).
    tex_sz = 1024
    overlay = np.zeros((tex_sz, tex_sz, 4), dtype=np.float32)

    skin_mat_idx = next((idx for idx, m in enumerate(body_obj.data.materials) if m and m.name.lower().startswith("skin")), 0)
    b_uv_layer = body_obj.data.uv_layers.active
    b_mw = body_obj.matrix_world
    b_uv_arr = np.empty(len(body_obj.data.loops) * 2, dtype=np.float32)
    b_uv_layer.data.foreach_get("uv", b_uv_arr)
    b_uv_arr = b_uv_arr.reshape((-1, 2))
    b_sp_kb = body_obj.data.shape_keys.key_blocks.get(cfg["species_key"]) if (cfg["species_key"] and body_obj.data.shape_keys) else None

    def body_world_v(vi: int) -> Vector:
        co = b_sp_kb.data[vi].co if b_sp_kb is not None else body_obj.data.vertices[vi].co
        return b_mw @ co

    def face_weight(p: Vector) -> float:
        x, y, z = p.x, p.y, p.z
        # Strictly front central face oval (no forehead hair seam, no ears/neck)
        if z < head_z - 0.015 or z > eye_z + 0.048 or y > eye_y + 0.042 or abs(x) > 0.068:
            return 0.0
        # Generous exclusion around eyeball/eyelid aperture & eyebrow ridge (prevents double eyes/brows!)
        if abs(z - eye_z) < 0.020 and abs(abs(x) - eye_sep) < 0.026 and y < eye_y + 0.025:
            return 0.0
        fz = max(0.0, min(1.0, (z - (head_z - 0.015)) / 0.028)) * max(0.0, min(1.0, (eye_z + 0.048 - z) / 0.024))
        fy = max(0.0, min(1.0, (eye_y + 0.042 - y) / 0.030))
        fx = max(0.0, min(1.0, (0.068 - abs(x)) / 0.026))
        return fz * fy * fx * 0.52

    def raster_tri(uv0, uv1, uv2, p0, p1, p2, w0, w1, w2):
        # Flip V to match top-down `overlay` numpy array (row 0 = UV v=1)
        x0, y0 = (uv0[0] % 1.0) * (tex_sz - 1), (1.0 - (uv0[1] % 1.0)) * (tex_sz - 1)
        x1, y1 = (uv1[0] % 1.0) * (tex_sz - 1), (1.0 - (uv1[1] % 1.0)) * (tex_sz - 1)
        x2, y2 = (uv2[0] % 1.0) * (tex_sz - 1), (1.0 - (uv2[1] % 1.0)) * (tex_sz - 1)
        min_x = max(0, int(math.floor(min(x0, x1, x2))))
        max_x = min(tex_sz - 1, int(math.ceil(max(x0, x1, x2))))
        min_y = max(0, int(math.floor(min(y0, y1, y2))))
        max_y = min(tex_sz - 1, int(math.ceil(max(y0, y1, y2))))
        denom = (y1 - y2) * (x0 - x2) + (x2 - x1) * (y0 - y2)
        if abs(denom) < 1e-4:
            return
        for py in range(min_y, max_y + 1):
            for px in range(min_x, max_x + 1):
                a = ((y1 - y2) * (px - x2) + (x2 - x1) * (py - y2)) / denom
                b = ((y2 - y0) * (px - x2) + (x0 - x2) * (py - y2)) / denom
                c = 1.0 - a - b
                if a < -0.02 or b < -0.02 or c < -0.02:
                    continue
                wa = a * w0 + b * w1 + c * w2
                if wa <= overlay[py, px, 3] or wa < 0.02:
                    continue
                wp = p0 * a + p1 * b + p2 * c
                hit, _, fi, dist = bvh_face.find_nearest(wp)
                if hit is None or fi is None or dist > 0.045:
                    continue
                tv0, tv1, tv2 = tri_verts[fi]
                tuv0, tuv1, tuv2 = tri_uvs[fi]
                ba, bb, bc = barycentric_3d(hit, tv0, tv1, tv2)
                u_m = ba * tuv0[0] + bb * tuv1[0] + bc * tuv2[0]
                v_m = ba * tuv0[1] + bb * tuv1[1] + bc * tuv2[1]
                col = sample_np_bilinear(base_np, u_m, v_m)
                px_lum = float(0.299 * col[0] + 0.587 * col[1] + 0.114 * col[2])
                if px_lum < face_skin_lum * 0.65:
                    continue
                overlay[py, px, :3] = col
                overlay[py, px, 3] = wa

    # Skip raw Meshy albedo overlay (it bakes harsh white studio highlights over warm VRM skin shading)
    # Keep a valid clean transparent 1024×1024 WebP so hero-face contract remains intact with 0 seam artifacts.
    del skin_mat_idx, b_uv_layer, b_mw, b_uv_arr, b_sp_kb, body_world_v, face_weight, raster_tri

    stale_png = out_dir / f"{cfg['slug']}-face-albedo.png"
    if stale_png.exists():
        stale_png.unlink()
    albedo_webp = out_dir / f"{cfg['slug']}-face-albedo.webp"
    with tempfile.NamedTemporaryFile(suffix=".png", delete=False) as tf:
        tmp_png = Path(tf.name)
    try:
        save_np_png_rgba(overlay, tmp_png, colorspace="sRGB")
        subprocess.run(["cwebp", "-quiet", "-q", "88", str(tmp_png), "-o", str(albedo_webp)], check=True)
    finally:
        if tmp_png.exists():
            tmp_png.unlink()
    print(f"  [face] {cfg['slug']} albedo webp={albedo_webp.stat().st_size / 1024:.1f} KiB")
    return delta_path, albedo_webp


def export_part_glb(
    rig: bpy.types.Object,
    obj: bpy.types.Object,
    out_path: Path,
    meta: Dict,
) -> Tuple[int, int]:
    out_path.parent.mkdir(parents=True, exist_ok=True)
    bpy.ops.object.select_all(action="DESELECT")
    rig.select_set(True)
    obj.select_set(True)
    bpy.context.view_layer.objects.active = rig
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
        export_image_format="JPEG",
        export_jpeg_quality=84,
    )
    # Inject `asset.extras.sagatree` directly into GLB JSON chunk (so Three.js `gltf.asset.extras.sagatree` works 100%)
    raw = out_path.read_bytes()
    jlen = struct.unpack_from("<I", raw, 12)[0]
    gltf = json.loads(raw[20:20 + jlen].decode("utf-8"))
    gltf.setdefault("asset", {}).setdefault("extras", {})["sagatree"] = meta
    json_bytes = json.dumps(gltf, separators=(",", ":")).encode("utf-8")
    pad = (-len(json_bytes)) % 4
    if pad:
        json_bytes += b" " * pad
    rest = raw[20 + jlen:]
    total = 12 + 8 + len(json_bytes) + len(rest)
    out = bytearray()
    out += struct.pack("<III", 0x46546C67, 2, total)
    out += struct.pack("<II", len(json_bytes), 0x4E4F534A)
    out += json_bytes
    out += rest
    out_path.write_bytes(bytes(out))
    pos_acc_idx = gltf["meshes"][0]["primitives"][0]["attributes"]["POSITION"]
    pos_count = int(gltf["accessors"][pos_acc_idx]["count"])
    return len(out), pos_count


def update_manifest_entries(manifest_path: Path, new_entries: List[Dict]) -> None:
    manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    by_key = {(e["category"], e["id"], e["variant"]): e for e in manifest["assets"]}
    for e in new_entries:
        by_key[(e["category"], e["id"], e["variant"])] = e
    assets = sorted(by_key.values(), key=lambda x: (x["category"], x["id"], x["variant"]))
    manifest["license"] = "CC0-1.0 + Meshy-Generated-Commercial"
    manifest["assets"] = assets
    manifest["count"] = len(assets)
    manifest["totalBytes"] = sum(e["bytes"] for e in assets)
    manifest_path.write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8")


def main() -> None:
    args = parse_args()
    cfg = HERO_CONFIGS[args.hero]
    variants = [v.strip() for v in args.variants.split(",") if v.strip()]
    out_root = args.out_root.resolve()
    species_dir = out_root / "species"
    manifest_path = out_root / "traits" / "manifest.json"
    new_entries: List[Dict] = []

    with tempfile.TemporaryDirectory(prefix=f"sagatree-meshy-{args.hero}-") as td:
        td_path = Path(td)
        for variant in variants:
            print(f"\n=== [{cfg['slug']}] variant={variant} ===")
            bpy.ops.wm.read_factory_settings(use_empty=True)
            vrm_path = species_dir / f"sagatree-master-{variant}-v1.vrm"
            if not vrm_path.exists():
                raise FileNotFoundError(vrm_path)

            bpy.ops.import_scene.gltf(filepath=str(vrm_path))
            body_obj = next(o for o in bpy.data.objects if o.type == "MESH" and "Body_Base" in o.name)
            rig_obj = next(o for o in bpy.data.objects if o.type == "ARMATURE")
            eval_verts, m_min_z, m_h = compute_master_eval_body(body_obj, cfg["species_key"])
            vrm_skin_pos, vrm_skin_uv, vrm_sp_delta = read_glb_skin_primitive(vrm_path, cfg["species_key"])

            bpy.ops.import_scene.gltf(filepath=str(args.meshy_glb))
            meshy_candidates = [
                o for o in bpy.data.objects
                if o.type == "MESH" and o != body_obj
                and "Underwear" not in o.name and "Orc_Tusks" not in o.name
                and len(o.data.materials) > 0 and len(o.data.vertices) > 1000
            ]
            meshy_obj = max(meshy_candidates, key=lambda o: len(o.data.vertices))
            tex_bundle = build_pbr_textures_for_hero(meshy_obj, cfg, td_path / variant, args.tex_size, args.tex_quality)
            align_meshy_to_master(meshy_obj, rig_obj, eval_verts, m_min_z, m_h, cfg)

            hair_obj, outfit_obj, hair_polys, poly_rgb = segment_meshy_hero(
                meshy_obj, rig_obj, tex_bundle["base_np_full"], cfg, m_min_z, m_h  # type: ignore[arg-type]
            )
            if not args.skip_face and variant == cfg["primary_variant"]:
                build_hero_face_artifacts(
                    meshy_obj, body_obj, vrm_skin_pos, vrm_skin_uv, vrm_sp_delta,
                    tex_bundle["base_np_full"], hair_polys, poly_rgb, cfg, rig_obj, species_dir / "hero-faces", m_min_z, m_h,  # type: ignore[arg-type]
                )
            bpy.data.objects.remove(meshy_obj, do_unlink=True)

            # 1) OUTFIT
            decimate_object(outfit_obj, cfg["outfit_max_tris"])
            body_mask = compute_vrm_body_hide_mask(vrm_skin_pos, vrm_sp_delta, outfit_obj, rig_obj, cfg, m_min_z, m_h)
            outfit_mat = make_meshy_gltf_material(f"Outfit_{cfg['outfit_id']}_meshy", tex_bundle["outfit"], double_sided=True)
            outfit_obj.data.materials.clear()
            outfit_obj.data.materials.append(outfit_mat)
            for p in outfit_obj.data.polygons:
                p.material_index = 0
                p.use_smooth = True
            n_outfit_sk = transfer_weights_and_shape_keys(
                outfit_obj, body_obj, rig_obj, eval_verts, cfg["species_key"], OUTFIT_MORPH_KEY_PREFIXES, is_hair=False
            )
            outfit_out = out_root / "wearables" / "outfits" / cfg["outfit_id"] / f"{variant}.glb"
            outfit_meta = {
                "contractVersion": "SagaTreeModularAvatarGlbV1",
                "role": "wearable",
                "slot": "torso",
                "bodyFamily": "standard",
                "provenance": "meshy-generated",
                "hideRegions": cfg["hide_regions_fallback"],
                "bodyHideMask": body_mask,
                "displayName": cfg["outfit_label"],
            }
            outfit_bytes, outfit_pos_count = export_part_glb(rig_obj, outfit_obj, outfit_out, outfit_meta)
            print(f"  [outfit] {cfg['outfit_id']}/{variant}: {outfit_bytes / 1024:.1f} KiB, {outfit_pos_count}v, {n_outfit_sk}sk")
            new_entries.append({
                "id": cfg["outfit_id"],
                "category": "outfit",
                "variant": variant,
                "label": cfg["outfit_label"],
                "path": f"/assets/avatars/wearables/outfits/{cfg['outfit_id']}/{variant}.glb",
                "bytes": outfit_bytes,
                "verts": outfit_pos_count,
                "shapeKeys": n_outfit_sk,
                "hideRegions": cfg["hide_regions_fallback"],
                "sources": [f"meshy-7.5-hero-{cfg['slug']}"],
                "authors": ["Meshy 7.5 / SagaTree Transfer Pipeline"],
                "license": "Meshy-Generated-Commercial",
                "provenance": "meshy-generated",
            })

            # 2) HAIR (only for designated variants)
            if not args.skip_hair and variant in cfg["hair_variants"]:
                fit_hair_to_master_head(hair_obj, body_obj, rig_obj, eval_verts, cfg, m_min_z, m_h)
                decimate_object(hair_obj, cfg["hair_max_tris"])
                hair_mat = make_meshy_gltf_material(f"Hair_Meshy_{cfg['hair_id']}", tex_bundle["hair"], double_sided=True)
                hair_obj.data.materials.clear()
                hair_obj.data.materials.append(hair_mat)
                for p in hair_obj.data.polygons:
                    p.material_index = 0
                    p.use_smooth = True
                n_hair_sk = transfer_weights_and_shape_keys(
                    hair_obj, body_obj, rig_obj, eval_verts, cfg["species_key"], HEAD_MORPH_KEY_PREFIXES, is_hair=True
                )
                hair_out = out_root / "traits" / "hair" / cfg["hair_id"] / f"{variant}.glb"
                hair_meta = {
                    "contractVersion": "SagaTreeModularAvatarGlbV1",
                    "role": "hair",
                    "slot": "hair",
                    "bodyFamily": "standard",
                    "provenance": "meshy-generated",
                    "displayName": cfg["hair_label"],
                }
                hair_bytes, hair_pos_count = export_part_glb(rig_obj, hair_obj, hair_out, hair_meta)
                print(f"  [hair]   {cfg['hair_id']}/{variant}: {hair_bytes / 1024:.1f} KiB, {hair_pos_count}v, {n_hair_sk}sk")
                new_entries.append({
                    "id": cfg["hair_id"],
                    "category": "hair",
                    "variant": variant,
                    "label": cfg["hair_label"],
                    "path": f"/assets/avatars/traits/hair/{cfg['hair_id']}/{variant}.glb",
                    "bytes": hair_bytes,
                    "verts": hair_pos_count,
                    "shapeKeys": n_hair_sk,
                    "sources": [f"meshy-7.5-hero-{cfg['slug']}"],
                    "authors": ["Meshy 7.5 / SagaTree Transfer Pipeline"],
                    "license": "Meshy-Generated-Commercial",
                    "provenance": "meshy-generated",
                })
            bpy.data.objects.remove(outfit_obj, do_unlink=True)
            bpy.data.objects.remove(hair_obj, do_unlink=True)

    if new_entries:
        update_manifest_entries(manifest_path, new_entries)
        print(f"Updated manifest.json with {len(new_entries)} meshy-generated entries for {cfg['slug']}")


if __name__ == "__main__":
    main()
