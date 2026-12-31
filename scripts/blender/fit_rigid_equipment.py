#!/usr/bin/env python3
"""
fit_rigid_equipment.py — Export 7 Meshy-7.5 rigid weapon/item/container GLBs for CC-11 Slice 3 (#1518).

Zero new Meshy API calls; consumes local staged GLBs under SAGATREE_MESHY_PARTY_DIR.
Produces single-mesh, PBR roughness-clamped, pivot-normalized GLBs under
`public/assets/avatars/equipment/<slug>.glb` with `extras.sagatree.provenance = "meshy-generated"`.
"""
from __future__ import annotations

import argparse
import io
import json
import os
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

PARTY_SRC = Path(
    os.environ.get(
        "SAGATREE_MESHY_PARTY_DIR",
        "/Users/halteverbotsocialmacpro/.gemini/antigravity/brain/"
        "c014bff3-c177-49c7-b3e8-08de1e4bb9e9/scratch/meshy-party-modular",
    )
)

RIGID_ITEMS: Dict[str, Dict] = {
    "mira-dagger": {
        "src": PARTY_SRC / "mira-dagger-meshy75.glb",
        "anchor": "rightHand",
        "slot": "mainHand",
        "label": "Dolch (Mira)",
        "max_tris": 6500,
        "target_height": 0.34,
        "pivot_mode": "grip",
        "grip_z_range": (0.06, 0.22),
        "grip_z_frac": 0.145,
        "min_roughness": 0.32,
        "max_roughness": 0.85,
        "clamp_metal": 0.85,
    },
    "oren-shortsword": {
        "src": PARTY_SRC / "oren-shortsword-meshy75.glb",
        "anchor": "rightHand",
        "slot": "mainHand",
        "label": "Kurzschwert (Oren)",
        "max_tris": 7000,
        "target_height": 0.64,
        "pivot_mode": "grip",
        "grip_z_range": (0.14, 0.33),
        "grip_z_frac": 0.235,
        "min_roughness": 0.32,
        "max_roughness": 0.86,
        "clamp_metal": 0.86,
    },
    "brenna-runehammer": {
        "src": PARTY_SRC / "brenna-runehammer-meshy75.glb",
        "anchor": "rightHand",
        "slot": "mainHand",
        "label": "Runenhammer (Brenna)",
        "max_tris": 8200,
        "target_height": 0.58,
        "pivot_mode": "grip",
        "grip_z_range": (0.18, 0.42),
        "grip_z_frac": 0.29,
        "min_roughness": 0.34,
        "max_roughness": 0.88,
        "clamp_metal": 0.84,
    },
    "brenna-runegauntlet": {
        "src": PARTY_SRC / "brenna-runegauntlet-meshy75.glb",
        "anchor": "leftLowerArm",
        "slot": "special",
        "label": "Runen-Armschutz (Brenna)",
        "max_tris": 8200,
        "target_height": 0.19,
        "pivot_mode": "center",
        "min_roughness": 0.36,
        "max_roughness": 0.86,
        "clamp_metal": 0.82,
    },
    "selino-amulet": {
        "src": PARTY_SRC / "selino-amulet-meshy75.glb",
        "anchor": "chest",
        "slot": "accessory1",
        "label": "Flussknoten-Amulett (Selino)",
        "max_tris": 6500,
        "target_height": 0.20,
        "pivot_mode": "top_center",
        "min_roughness": 0.34,
        "max_roughness": 0.88,
        "clamp_metal": 0.86,
    },
    "selino-satchel": {
        "src": PARTY_SRC / "selino-satchel-meshy75.glb",
        "anchor": "hips",
        "slot": "back",
        "label": "Umhängetasche (Selino)",
        "max_tris": 7600,
        "target_height": 0.24,
        "pivot_mode": "back_panel",
        "min_roughness": 0.62,
        "max_roughness": 0.90,
        "clamp_metal": 0.72,
    },
    "traveler-backpack": {
        "src": PARTY_SRC / "traveler-backpack-meshy75.glb",
        "anchor": "back",
        "slot": "back",
        "label": "Reiserucksack",
        "max_tris": 8500,
        "target_height": 0.44,
        "pivot_mode": "back_panel",
        "min_roughness": 0.64,
        "max_roughness": 0.94,
        "clamp_metal": 0.68,
    },
}


def parse_args() -> argparse.Namespace:
    argv = sys.argv
    argv = argv[argv.index("--") + 1 :] if "--" in argv else []
    p = argparse.ArgumentParser()
    p.add_argument("--items", default=",".join(RIGID_ITEMS.keys()))
    p.add_argument("--out-dir", default="public/assets/avatars/equipment")
    p.add_argument("--tex-size", type=int, default=768)
    p.add_argument("--tex-quality", type=int, default=80)
    return p.parse_args(argv)


def import_single_mesh(src: Path) -> bpy.types.Object:
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=str(src))
    meshes = [o for o in bpy.data.objects if o.type == "MESH"]
    if not meshes:
        raise RuntimeError(f"No mesh in {src}")
    bpy.ops.object.select_all(action="DESELECT")
    for o in meshes:
        o.select_set(True)
    bpy.context.view_layer.objects.active = meshes[0]
    if len(meshes) > 1:
        bpy.ops.object.join()
    obj = bpy.context.view_layer.objects.active
    obj.parent = None
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    return obj


def blender_image_to_numpy(img: bpy.types.Image) -> np.ndarray:
    w, h = img.size[0], img.size[1]
    buf = np.empty(w * h * 4, dtype=np.float32)
    img.pixels.foreach_get(buf)
    # Flip vertically (Blender bottom-left origin -> top-left origin)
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


def calibrate_textures(obj: bpy.types.Object, cfg: Dict, work_dir: Path, tex_size: int, quality: int) -> Dict[str, Optional[Path]]:
    work_dir.mkdir(parents=True, exist_ok=True)
    out: Dict[str, Optional[Path]] = {"base": None, "orm": None, "normal": None}
    mat = obj.data.materials[0] if obj.data.materials else None
    if not mat or not mat.use_nodes:
        return out
    bsdf = next((n for n in mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED"), None)
    if not bsdf:
        return out

    base_img = find_linked_image(bsdf, "Base Color")
    if base_img:
        base_sz = resize_np_bilinear(blender_image_to_numpy(base_img)[:, :, :3], tex_size, tex_size)
        out["base"] = save_np_jpeg(base_sz, work_dir / "base.jpg", quality=quality, colorspace="sRGB")

    aux_sz = min(512, tex_size)
    norm_img = find_linked_image(bsdf, "Normal")
    if norm_img:
        nrm_sz = resize_np_bilinear(blender_image_to_numpy(norm_img)[:, :, :3], aux_sz, aux_sz)
        out["normal"] = save_np_jpeg(nrm_sz, work_dir / "normal.jpg", quality=quality, colorspace="Non-Color")

    # Build ORM (R=AO, G=clamped Roughness, B=clamped Metallic)
    r_img = find_linked_image(bsdf, "Roughness")
    m_img = find_linked_image(bsdf, "Metallic")
    if r_img or m_img:
        ref = r_img or m_img
        arr_r = resize_np_bilinear(blender_image_to_numpy(ref)[:, :, :3], aux_sz, aux_sz)
        # Meshy packs glTF ORM as R=AO, G=Roughness, B=Metallic
        rough = np.clip(arr_r[:, :, 1], float(cfg["min_roughness"]), float(cfg["max_roughness"]))
        metal = np.clip(arr_r[:, :, 2], 0.0, float(cfg["clamp_metal"]))
        ao = np.clip(arr_r[:, :, 0], 0.25, 1.0)
        orm = np.stack([ao, rough, metal], axis=-1)
        out["orm"] = save_np_jpeg(orm, work_dir / "orm.jpg", quality=quality, colorspace="Non-Color")
    return out


def make_pbr_material(name: str, tex: Dict[str, Optional[Path]]) -> bpy.types.Material:
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out_node = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    nt.links.new(bsdf.outputs["BSDF"], out_node.inputs["Surface"])

    def load_packed(p: Path, cs: str) -> bpy.types.Image:
        img = bpy.data.images.load(str(p), check_existing=False)
        img.colorspace_settings.name = cs
        img.pack()
        return img

    if tex["base"]:
        tn = nt.nodes.new("ShaderNodeTexImage")
        tn.image = load_packed(tex["base"], "sRGB")
        nt.links.new(tn.outputs["Color"], bsdf.inputs["Base Color"])
    if tex["orm"]:
        tn = nt.nodes.new("ShaderNodeTexImage")
        tn.image = load_packed(tex["orm"], "Non-Color")
        sep = nt.nodes.new("ShaderNodeSeparateColor")
        nt.links.new(tn.outputs["Color"], sep.inputs["Color"])
        nt.links.new(sep.outputs["Green"], bsdf.inputs["Roughness"])
        nt.links.new(sep.outputs["Blue"], bsdf.inputs["Metallic"])
    else:
        bsdf.inputs["Roughness"].default_value = 0.65
        bsdf.inputs["Metallic"].default_value = 0.1
    if tex["normal"]:
        tn = nt.nodes.new("ShaderNodeTexImage")
        tn.image = load_packed(tex["normal"], "Non-Color")
        nm = nt.nodes.new("ShaderNodeNormalMap")
        nt.links.new(tn.outputs["Color"], nm.inputs["Color"])
        nt.links.new(nm.outputs["Normal"], bsdf.inputs["Normal"])
    return mat


def normalize_transform(obj: bpy.types.Object, cfg: Dict) -> Optional[Dict]:
    co = np.array([v.co[:] for v in obj.data.vertices], dtype=np.float32)
    z_min, z_max = float(co[:, 2].min()), float(co[:, 2].max())
    x_min, x_max = float(co[:, 0].min()), float(co[:, 0].max())
    y_min, y_max = float(co[:, 1].min()), float(co[:, 1].max())
    h = max(1e-4, z_max - z_min)
    scale = float(cfg["target_height"]) / h
    cx = 0.5 * (x_min + x_max)
    cy = 0.5 * (y_min + y_max)
    mode = cfg["pivot_mode"]
    grip_meta: Optional[Dict] = None
    if mode == "grip":
        pz = z_min + float(cfg.get("grip_z_frac", 0.2)) * h
        lo_f, hi_f = cfg.get("grip_z_range", (0.10, 0.28))
        g_band = co[(co[:, 2] >= z_min + lo_f * h) & (co[:, 2] <= z_min + hi_f * h)]
        if len(g_band) >= 16:
            # Anchor X/Y strictly to the actual handle centerline (immune to curved blades or heavy hammer heads).
            cx = float(np.median(g_band[:, 0]))
            cy = float(np.median(g_band[:, 1]))
            radii = np.hypot(g_band[:, 0] - cx, g_band[:, 1] - cy) * scale
            radius_m = float(np.clip(np.median(radii), 0.011, 0.026))
        else:
            radius_m = 0.016
        py = cy
        grip_meta = {
            "origin": [0.0, 0.0, 0.0],
            "shaftAxis": [0.0, 1.0, 0.0],
            "forwardAxis": [0.0, 0.0, 1.0],
            "radiusM": round(radius_m, 4),
            "lengthM": round(float(cfg["target_height"]), 4),
        }
    elif mode == "top_center":
        pz = z_max
        py = cy
    elif mode == "back_panel":
        pz = 0.5 * (z_min + z_max)
        # Blender Z-up: +Y is back (faces torso for backpack/satchel); put inner panel near y=0
        py = y_max
    else:
        pz = 0.5 * (z_min + z_max)
        py = cy

    co[:, 0] = (co[:, 0] - cx) * scale
    co[:, 1] = (co[:, 1] - py) * scale
    co[:, 2] = (co[:, 2] - pz) * scale
    for i, v in enumerate(obj.data.vertices):
        v.co = Vector((float(co[i, 0]), float(co[i, 1]), float(co[i, 2])))
    obj.data.update()
    return grip_meta


def decimate(obj: bpy.types.Object, max_tris: int) -> None:
    tris = sum(max(1, len(p.vertices) - 2) for p in obj.data.polygons)
    if tris <= max_tris:
        return
    ratio = max(0.05, min(0.99, float(max_tris) / float(tris)))
    mod = obj.modifiers.new("Decimate", "DECIMATE")
    mod.ratio = ratio
    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.modifier_apply(modifier=mod.name)


def export_glb_with_meta(obj: bpy.types.Object, out_path: Path, meta: Dict) -> Tuple[int, int]:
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
        export_image_format="AUTO",
        export_yup=True,
    )
    raw = out_path.read_bytes()
    jlen = struct.unpack_from("<I", raw, 12)[0]
    gltf = json.loads(raw[20 : 20 + jlen].decode("utf-8"))
    gltf.setdefault("asset", {}).setdefault("extras", {})["sagatree"] = meta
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
    out_path.write_bytes(bytes(out))
    pos_acc = gltf["meshes"][0]["primitives"][0]["attributes"]["POSITION"]
    return len(out), int(gltf["accessors"][pos_acc]["count"])


def main() -> None:
    args = parse_args()
    items = [s.strip() for s in args.items.split(",") if s.strip()]
    out_dir = Path(args.out_dir).resolve()
    out_dir.mkdir(parents=True, exist_ok=True)

    with tempfile.TemporaryDirectory(prefix="sagatree-rigid-eq-") as td:
        td_path = Path(td)
        for slug in items:
            if slug not in RIGID_ITEMS:
                raise KeyError(f"Unknown rigid item: {slug}")
            cfg = RIGID_ITEMS[slug]
            src = cfg["src"]
            if not src.exists():
                raise FileNotFoundError(src)
            obj = import_single_mesh(src)
            obj.name = f"Equip_{slug}"
            tex = calibrate_textures(obj, cfg, td_path / slug, args.tex_size, args.tex_quality)
            grip_meta = normalize_transform(obj, cfg)
            decimate(obj, int(cfg["max_tris"]))
            mat = make_pbr_material(f"Mat_Equip_{slug}", tex)
            obj.data.materials.clear()
            obj.data.materials.append(mat)
            for p in obj.data.polygons:
                p.material_index = 0
                p.use_smooth = True
            meta = {
                "contractVersion": "SagaTreeModularAvatarGlbV1",
                "role": "prop",
                "slot": cfg["slot"],
                "anchor": cfg["anchor"],
                "provenance": "meshy-generated",
                "displayName": cfg["label"],
                "source": f"meshy-7.5-modular-{slug}",
                **({"gripAnchor": grip_meta} if grip_meta is not None else {}),
            }
            out_path = out_dir / f"{slug}.glb"
            sz, vc = export_glb_with_meta(obj, out_path, meta)
            print(f"[rigid-export] {slug}: {sz / 1024:.1f} KiB, {vc}v -> {out_path}")


if __name__ == "__main__":
    main()
