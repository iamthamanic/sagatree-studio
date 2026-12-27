#!/usr/bin/env python3
"""
render-face-preset-thumbnails.py — Render 8 studio-lit 160x160 WebP head portraits
for `sd_face_preset_0..7` from the local CC0-1.0 master `.blend` (0 Meshy credits).

Usage:
  /Applications/Blender.app/Contents/MacOS/Blender --background \
    --python scripts/blender/render-face-preset-thumbnails.py -- \
    --work-dir .qa/runs/blender-master \
    --out-dir public/assets/avatars/thumbs/face-presets
"""
from __future__ import annotations

import math
import sys
from pathlib import Path

import bpy
from mathutils import Euler, Vector

PRESETS = [
    ("sd_face_preset_0", "heroic"),
    ("sd_face_preset_1", "noble"),
    ("sd_face_preset_2", "rugged"),
    ("sd_face_preset_3", "elven"),
    ("sd_face_preset_4", "soft"),
    ("sd_face_preset_5", "stern"),
    ("sd_face_preset_6", "mystic"),
    ("sd_face_preset_7", "cyber"),
]


def parse_args() -> tuple[Path, Path]:
    argv = sys.argv
    if "--" in argv:
        argv = argv[argv.index("--") + 1 :]
    else:
        argv = []
    work_dir = None
    out_dir = None
    i = 0
    while i < len(argv):
        if argv[i] == "--work-dir" and i + 1 < len(argv):
            work_dir = Path(argv[i + 1]).resolve()
            i += 2
        elif argv[i] == "--out-dir" and i + 1 < len(argv):
            out_dir = Path(argv[i + 1]).resolve()
            i += 2
        else:
            i += 1
    if not work_dir or not out_dir:
        raise SystemExit("Usage: --work-dir <dir> --out-dir <dir>")
    return work_dir, out_dir


def main() -> None:
    work_dir, out_dir = parse_args()
    blend_path = work_dir / "sagatree-master-masculine-v1.blend"
    if not blend_path.exists():
        raise FileNotFoundError(f"Missing master blend: {blend_path}")

    out_dir.mkdir(parents=True, exist_ok=True)
    bpy.ops.wm.open_mainfile(filepath=str(blend_path))

    scene = bpy.context.scene
    scene.render.engine = "BLENDER_EEVEE"
    scene.render.resolution_x = 160
    scene.render.resolution_y = 160
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = "WEBP"
    scene.render.image_settings.quality = 86

    if scene.world is None:
        scene.world = bpy.data.worlds.new("ThumbWorld")
    scene.world.use_nodes = True
    bg = scene.world.node_tree.nodes.get("Background")
    if bg:
        bg.inputs["Color"].default_value = (0.018, 0.026, 0.048, 1.0)
        bg.inputs["Strength"].default_value = 0.25

    for lname, loc, rot, energy, color in (
        ("ThumbKey", (1.25, -1.15, 1.82), (66, 0, 44), 38.0, (1.0, 0.92, 0.82)),
        ("ThumbFill", (-1.35, -1.25, 1.55), (76, 0, -48), 12.0, (0.62, 0.78, 1.0)),
        ("ThumbRim", (-0.35, 1.35, 1.85), (108, 0, 195), 48.0, (0.18, 0.78, 0.92)),
    ):
        ld = bpy.data.lights.new(lname, type="AREA")
        ld.energy = energy
        ld.color = color
        ld.size = 0.85
        lo = bpy.data.objects.new(lname, ld)
        lo.location = Vector(loc)
        lo.rotation_euler = Euler(tuple(math.radians(a) for a in rot), "XYZ")
        scene.collection.objects.link(lo)

    body = bpy.data.objects.get("Body_Base")
    if body is None or not body.data.shape_keys:
        raise RuntimeError("Body_Base with shape keys missing in master blend")

    # Compute world-space head bone center for exact framing (full face: brow to chin)
    rig = bpy.data.objects.get("SagaTree_Master_Rig")
    head_bone = rig.data.bones.get("head") if rig else None
    if head_bone is not None:
        head_center = rig.matrix_world @ ((head_bone.head_local + head_bone.tail_local) * 0.5)
    else:
        head_center = Vector((0.0, 0.0, 1.58))

    cam_data = bpy.data.cameras.new("ThumbCam")
    cam_data.lens = 78
    cam = bpy.data.objects.new("ThumbCam", cam_data)
    scene.collection.objects.link(cam)
    scene.camera = cam

    # Hide orc tusks on neutral preset portraits
    tusks = bpy.data.objects.get("Orc_Tusks")
    if tusks:
        tusks.hide_render = True

    kbs = body.data.shape_keys.key_blocks
    depsgraph = bpy.context.evaluated_depsgraph_get()
    for sk_name, slug in PRESETS:
        for kb in kbs:
            if kb.name.startswith("sd_face_preset_"):
                kb.value = 1.0 if kb.name == sk_name else 0.0
        bpy.context.view_layer.update()
        # Center camera straight on evaluated face midpoint (prevents crooked/off-center noble crop).
        eval_body = body.evaluated_get(depsgraph)
        eval_me = eval_body.to_mesh()
        face_pts = [
            eval_body.matrix_world @ v.co
            for v in eval_me.vertices
            if (eval_body.matrix_world @ v.co).z >= head_center.z - 0.14
            and (eval_body.matrix_world @ v.co).z <= head_center.z + 0.14
            and (eval_body.matrix_world @ v.co).y < head_center.y - 0.01
            and abs((eval_body.matrix_world @ v.co).x) <= 0.095
        ]
        eval_body.to_mesh_clear()
        if face_pts:
            cx = sum(p.x for p in face_pts) / len(face_pts)
            cy = sum(p.y for p in face_pts) / len(face_pts)
            cz = (min(p.z for p in face_pts) + max(p.z for p in face_pts)) * 0.5
            target = Vector((cx, cy + 0.04, cz + 0.01))
        else:
            target = head_center + Vector((0.0, -0.02, -0.045))
        cam.location = target + Vector((0.04, -0.68, 0.008))
        direction = target - cam.location
        cam.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()
        out_path = out_dir / f"{slug}.webp"
        scene.render.filepath = str(out_path)
        bpy.ops.render.render(write_still=True)
        print(f"  rendered {out_path.name} ({out_path.stat().st_size} B)")

    for kb in kbs:
        if kb.name.startswith("sd_face_preset_"):
            kb.value = 0.0


if __name__ == "__main__":
    main()
