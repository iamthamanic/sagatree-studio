#!/usr/bin/env python3
"""
render_modular_qa.py — CC-11 8-Angle Blender QA Renderer for Assembled Modular Heroes.
Renders Front, Back, Left, Right, Front-45-Up, Back-45-Up, Low-30-Up, and Face/Shoulder Close-up
so every rim cap, joint, sole contact, and hair hairline can be visually verified via `read_file`.
"""
from __future__ import annotations

import argparse
import base64
import json
import math
import struct
import sys
from pathlib import Path
from typing import Dict, List, Set, Tuple

import bpy
from mathutils import Vector


def parse_args() -> argparse.Namespace:
    argv = sys.argv
    argv = argv[argv.index("--") + 1 :] if "--" in argv else []
    p = argparse.ArgumentParser()
    p.add_argument("--vrm", required=True)
    p.add_argument("--glbs", required=True, help="Comma-separated modular GLBs to mount")
    p.add_argument("--out-dir", required=True)
    p.add_argument("--label", default="hero")
    p.add_argument("--res", type=int, default=640)
    p.add_argument("--hide-body-mask", action="store_true")
    p.add_argument("--tuck-boots", action="store_true")
    p.add_argument("--tuck-outerwear", action="store_true")
    p.add_argument("--species-morph", default="", help="Optional species shape key name (e.g. sd_species_dwarf, sd_species_orc)")
    return p.parse_args(argv)


def look_at(cam_obj: bpy.types.Object, target: Vector) -> None:
    direction = target - cam_obj.location
    cam_obj.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()


def main() -> None:
    args = parse_args()
    out_dir = Path(args.out_dir).resolve()
    out_dir.mkdir(parents=True, exist_ok=True)

    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=str(Path(args.vrm).resolve()))
    body_obj = next(o for o in bpy.data.objects if o.type == "MESH" and "Body_Base" in o.name)
    if body_obj.data.shape_keys:
        for kb in body_obj.data.shape_keys.key_blocks:
            if kb.name != "Basis":
                kb.value = 0.0
        if args.species_morph and args.species_morph in body_obj.data.shape_keys.key_blocks:
            body_obj.data.shape_keys.key_blocks[args.species_morph].value = 1.0
    rig_obj = next(o for o in bpy.data.objects if o.type == "ARMATURE")
    for o in list(bpy.data.objects):
        if o.type == "MESH" and ("Underwear" in o.name or "Orc_Tusks" in o.name):
            o.hide_render = True

    def read_vrm_skin_positions(vrm_path: Path):
        import numpy as np
        raw = vrm_path.read_bytes()
        jlen = struct.unpack_from("<I", raw, 12)[0]
        doc = json.loads(raw[20 : 20 + jlen].decode("utf-8"))
        bin_off = 20 + jlen + 8
        mesh = next(m for m in doc["meshes"] if "Body_Base" in m.get("name", ""))
        prim = mesh["primitives"][0]
        acc = doc["accessors"][prim["attributes"]["POSITION"]]
        bv = doc["bufferViews"][acc["bufferView"]]
        off = bin_off + bv.get("byteOffset", 0) + acc.get("byteOffset", 0)
        arr = np.frombuffer(raw, dtype="<f4", count=int(acc["count"]) * 3, offset=off).reshape((-1, 3)).copy()
        return np.column_stack([arr[:, 0], -arr[:, 2], arr[:, 1]]).astype(np.float32)

    def read_hide_mask(glb_path: Path) -> Set[int]:
        raw = glb_path.read_bytes()
        if len(raw) < 28 or raw[:4] != b"glTF":
            return set()
        jlen = struct.unpack_from("<I", raw, 12)[0]
        if jlen % 4 != 0 or 20 + jlen > len(raw) or raw[16:20] != b"JSON":
            return set()
        doc = json.loads(raw[20 : 20 + jlen].decode("utf-8"))
        extras = (doc.get("asset", {}).get("extras", {}) or {}).get("sagatree") or (doc.get("asset", {}).get("extras", {}) or {})
        hm = extras.get("bodyHideMask") or {}
        b64 = hm.get("bitsetBase64")
        if not isinstance(b64, str) or not b64:
            return set()
        try:
            bits = base64.b64decode(b64, validate=True)
        except Exception:
            return set()
        out: Set[int] = set()
        for bi, byte in enumerate(bits):
            if byte == 0:
                continue
            for bit in range(8):
                if byte & (1 << bit):
                    out.add(bi * 8 + bit)
        return out

    hidden_skin_verts: Set[int] = set()
    for gpath in [p.strip() for p in args.glbs.split(",") if p.strip()]:
        gp = Path(gpath).resolve()
        if args.hide_body_mask:
            hidden_skin_verts |= read_hide_mask(gp)
        before = set(bpy.data.objects)
        bpy.ops.import_scene.gltf(filepath=str(gp))
        added = [o for o in bpy.data.objects if o not in before]
        for o in added:
            if o.type == "MESH" and ("icokugel" in o.name.lower() or "icosphere" in o.name.lower()):
                o.hide_render = True
            if o.type == "MESH" and o.data.shape_keys:
                for kb in o.data.shape_keys.key_blocks:
                    if kb.name != "Basis":
                        kb.value = 0.0
                if args.tuck_boots and "sd_tuck_boots" in o.data.shape_keys.key_blocks:
                    o.data.shape_keys.key_blocks["sd_tuck_boots"].value = 1.0
                if args.tuck_outerwear and "sd_tuck_outerwear" in o.data.shape_keys.key_blocks:
                    o.data.shape_keys.key_blocks["sd_tuck_outerwear"].value = 1.0
                if args.species_morph and args.species_morph in o.data.shape_keys.key_blocks:
                    o.data.shape_keys.key_blocks[args.species_morph].value = 1.0
            if o.type == "ARMATURE":
                o.hide_render = True

    if args.hide_body_mask and hidden_skin_verts:
        # Map glTF Skin primitive 0 vertex indices onto Blender Body_Base vertices via spatial KDTree
        import bmesh
        from mathutils.kdtree import KDTree
        skin_pos = read_vrm_skin_positions(Path(args.vrm).resolve())
        kd = KDTree(len(skin_pos))
        for si in range(len(skin_pos)):
            kd.insert(Vector((float(skin_pos[si, 0]), float(skin_pos[si, 1]), float(skin_pos[si, 2]))), si)
        kd.balance()
        bm = bmesh.new()
        bm.from_mesh(body_obj.data)
        bm.verts.ensure_lookup_table()
        skin_mat_idx = next(
            (i for i, slot in enumerate(body_obj.material_slots) if slot.material and "skin" in slot.material.name.lower()),
            0,
        )
        mapped_hidden: Set[int] = set()
        for v in bm.verts:
            wp = body_obj.matrix_world @ v.co
            _, si, d = kd.find(wp)
            if si in hidden_skin_verts and d < 0.004:
                mapped_hidden.add(v.index)
        to_del = [
            f for f in bm.faces
            if (f.material_index == skin_mat_idx or (body_obj.material_slots[f.material_index].material and "nail" in body_obj.material_slots[f.material_index].material.name.lower()))
            and any(v.index in mapped_hidden for v in f.verts)
        ]
        if to_del:
            bmesh.ops.delete(bm, geom=to_del, context="FACES")
            bm.to_mesh(body_obj.data)
            body_obj.data.update()
        bm.free()
        print(f"  [mask] hidden_skin_verts={len(hidden_skin_verts)} mapped={len(mapped_hidden)} deleted_faces={len(to_del)}")

    bpy.context.view_layer.update()
    # Evaluate deformed bounds so Dwarf/Orc camera framing matches actual height
    depsgraph = bpy.context.evaluated_depsgraph_get()
    body_eval = body_obj.evaluated_get(depsgraph)
    eval_mesh = body_eval.to_mesh()
    try:
        zs = [(body_obj.matrix_world @ v.co).z for v in eval_mesh.vertices]
    finally:
        body_eval.to_mesh_clear()
    if not zs:
        raise RuntimeError("Evaluated Body_Base mesh has no vertices")
    h = max(zs) - min(zs)
    mid_z = 0.5 * (max(zs) + min(zs))
    head_z = (rig_obj.matrix_world @ rig_obj.data.bones["head"].head_local).z
    if args.species_morph == "sd_species_dwarf":
        head_z = max(zs) - 0.24
    elif args.species_morph == "sd_species_orc":
        head_z = max(zs) - 0.26

    # Configure fast clean EEVEE Next studio lighting
    scene = bpy.context.scene
    scene.render.engine = "BLENDER_EEVEE"
    scene.render.resolution_x = args.res
    scene.render.resolution_y = args.res
    scene.render.film_transparent = False
    scene.view_settings.view_transform = "AgX"

    world = bpy.data.worlds.new("QA_World")
    scene.world = world
    nt = world.node_tree
    nt.nodes.clear()
    bg = nt.nodes.new("ShaderNodeBackground")
    bg.inputs["Color"].default_value = (0.14, 0.16, 0.20, 1.0)
    bg.inputs["Strength"].default_value = 0.9
    w_out = nt.nodes.new("ShaderNodeOutputWorld")
    nt.links.new(bg.outputs["Background"], w_out.inputs["Surface"])

    def add_light(name: str, loc: Tuple[float, float, float], energy: float, color: Tuple[float, float, float], size: float = 2.0):
        ld = bpy.data.lights.new(name, type="AREA")
        ld.energy = energy
        ld.color = color
        ld.size = size
        lo = bpy.data.objects.new(name, ld)
        scene.collection.objects.link(lo)
        lo.location = loc
        look_at(lo, Vector((0.0, 0.0, mid_z)))

    add_light("Key", (2.2, -3.0, h * 1.35), 260.0, (1.0, 0.96, 0.90))
    add_light("Fill", (-2.6, -2.0, h * 0.85), 110.0, (0.82, 0.90, 1.0))
    add_light("Rim", (0.2, 2.8, h * 1.30), 210.0, (0.76, 0.95, 1.0))

    cam_data = bpy.data.cameras.new("QA_Cam")
    cam_data.lens = 45.0
    cam_obj = bpy.data.objects.new("QA_Cam", cam_data)
    scene.collection.objects.link(cam_obj)
    scene.camera = cam_obj

    dist = h * 1.95
    shots: List[tuple] = [
        ("01_front", Vector((0.0, -dist, mid_z + 0.05)), Vector((0.0, 0.0, mid_z))),
        ("02_back", Vector((0.0, dist, mid_z + 0.05)), Vector((0.0, 0.0, mid_z))),
        ("03_left", Vector((dist, 0.0, mid_z + 0.05)), Vector((0.0, 0.0, mid_z))),
        ("04_right", Vector((-dist, 0.0, mid_z + 0.05)), Vector((0.0, 0.0, mid_z))),
        ("05_front_45_up", Vector((dist * 0.65, -dist * 0.72, mid_z + h * 0.55)), Vector((0.0, 0.0, mid_z))),
        ("06_back_45_up", Vector((-dist * 0.65, dist * 0.72, mid_z + h * 0.55)), Vector((0.0, 0.0, mid_z))),
        ("07_low_30", Vector((dist * 0.45, -dist * 0.82, h * 0.14)), Vector((0.0, 0.0, mid_z * 0.72))),
        ("08_closeup_face", Vector((0.0, -0.78, head_z + 0.02)), Vector((0.0, 0.0, head_z - 0.04))),
    ]

    import re
    safe_label = re.sub(r"[^A-Za-z0-9._-]+", "_", args.label).strip("._") or "hero"
    for name, loc, tgt in shots:
        cam_obj.location = loc
        look_at(cam_obj, tgt)
        out_file = (out_dir / f"{safe_label}_{name}.png").resolve()
        if not out_file.is_relative_to(out_dir):
            raise ValueError(f"Output path escapes out_dir: {out_file}")
        scene.render.filepath = str(out_file)
        bpy.ops.render.render(write_still=True)
        print(f"  [render] {out_file.name}")


if __name__ == "__main__":
    main()
