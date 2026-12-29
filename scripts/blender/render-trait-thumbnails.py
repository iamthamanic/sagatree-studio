#!/usr/bin/env python3
"""
render-trait-thumbnails.py — Paket C (CC-05C) Studio WebP Thumbnail Renderer.
Renders 61 studio-lit 160x160 WebP thumbnails directly from shipped CC0-1.0 master VRM +
modular CC-03/CC-05C GLBs (0 Meshy credits, 0 external downloads, zero .blend dependency).

Usage:
  /Applications/Blender.app/Contents/MacOS/Blender --background \
    --python scripts/blender/render-trait-thumbnails.py -- \
    --avatars-root public/assets/avatars
"""
from __future__ import annotations

import math
import sys
from pathlib import Path
from typing import Dict, List, Optional, Tuple

import bpy
from mathutils import Euler, Vector

GROUPS: List[Tuple[str, List[Tuple[str, Optional[str], str]]]] = [
    (
        "hair",
        [
            ("bald", None, "head"),
            *[
                (hid, f"traits/hair/{hid}/masculine.glb", "head")
                for hid in (
                    "short", "long", "braided", "wild", "topknot",
                    "silver-cascade", "warrior-mohawk", "dwarf-braids",
                    "mage-hood-hair", "buzz-undercut", "neon-spikes",
                    "data-cables", "zero-g-float", "crew-cut", "ponytail-tech",
                )
            ],
        ],
    ),
    (
        "beard",
        [
            ("none", None, "jaw"),
            *[
                (bid, f"traits/beard/{bid}/masculine.glb", "jaw")
                for bid in (
                    "beard-short", "beard-full", "beard-braided",
                    "goatee", "stubble-cyber", "mustache-thin",
                )
            ],
        ],
    ),
    (
        "eyebrows",
        [
            ("none", None, "brow"),
            *[
                (ebid, f"traits/eyebrows/{ebid}/masculine.glb", "brow")
                for ebid in (
                    "eyebrow-natural", "eyebrow-thick", "eyebrow-arched",
                    "eyebrow-sharp", "eyebrow-scarred", "eyebrow-noble",
                )
            ],
        ],
    ),
    (
        "ears",
        [
            ("none", None, "ear"),
            ("round", None, "ear"),
            ("elf-long", "morph:sd_species_elf", "ear"),
            ("orc-pointed", "morph:sd_species_orc", "ear"),
            ("horns-curved", "traits/head-props/horns-curved/masculine.glb", "head_high"),
            ("horns-small", "traits/head-props/horns-small/masculine.glb", "head_high"),
            ("antennae", "traits/head-props/antennae/masculine.glb", "head_high"),
        ],
    ),
    (
        "clothing",
        [
            ("none", None, "body"),
            *[
                (oid, f"wearables/outfits/{oid}/masculine.glb", "body")
                for oid in (
                    "robe", "armor", "leather", "noble", "ranger-cloak",
                    "monk-wraps", "casual", "flight-suit", "corpo-suit",
                    "street-synth", "marine-armor", "lab-coat", "void-cloak",
                    "mira-coat", "oren-brigandine", "brenna-cuirass", "selino-diplomat",
                )
            ],
        ],
    ),
    (
        "accessory",
        [
            ("none", None, "head"),
            *[
                (pid, f"traits/head-props/{pid}/masculine.glb", "chest" if pid == "amulet" else "head")
                for pid in ("tiara", "eyepatch", "goggles", "earring", "amulet")
            ],
            *[
                (cid, f"traits/cyberware/{cid}/masculine.glb", "head")
                for cid in ("optic-implant", "jaw-plate", "cranial-ports", "hud-lens", "neural-lace")
            ],
        ],
    ),
]


def parse_args() -> Tuple[Path, Path, Optional[set]]:
    argv = sys.argv
    argv = argv[argv.index("--") + 1 :] if "--" in argv else []
    avatars_root = None
    glb_root = None
    only_keys: Optional[set] = None
    i = 0
    while i < len(argv):
        if argv[i] == "--avatars-root" and i + 1 < len(argv):
            avatars_root = Path(argv[i + 1]).resolve()
            i += 2
        elif argv[i] == "--glb-root" and i + 1 < len(argv):
            glb_root = Path(argv[i + 1]).resolve()
            i += 2
        elif argv[i] == "--only" and i + 1 < len(argv):
            only_keys = {s.strip() for s in argv[i + 1].split(",") if s.strip()}
            if not only_keys:
                raise SystemExit("--only requires at least one <group>/<id> entry")
            i += 2
        else:
            i += 1
    if not avatars_root:
        raise SystemExit("Usage: --avatars-root <public/assets/avatars> [--glb-root <unpacked_dir>] [--only hair/short,beard/beard-full]")
    return avatars_root, (glb_root or avatars_root), only_keys


def setup_scene_lighting(scene: bpy.types.Scene) -> None:
    scene.render.engine = "BLENDER_EEVEE"
    scene.render.resolution_x = 160
    scene.render.resolution_y = 160
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = "WEBP"
    scene.render.image_settings.quality = 84

    if scene.world is None:
        scene.world = bpy.data.worlds.new("TraitThumbWorld")
    scene.world.use_nodes = True
    bg = scene.world.node_tree.nodes.get("Background")
    if bg:
        bg.inputs["Color"].default_value = (0.0005, 0.0009, 0.0020, 1.0)
        bg.inputs["Strength"].default_value = 0.30

    for lname, loc, rot, energy, color in (
        ("Key", (1.35, -1.25, 1.95), (62, 0, 46), 42.0, (1.0, 0.93, 0.84)),
        ("Fill", (-1.45, -1.15, 1.45), (78, 0, -48), 14.0, (0.64, 0.80, 1.0)),
        ("Rim", (-0.30, 1.45, 1.90), (108, 0, 192), 62.0, (0.14, 0.82, 0.96)),
    ):
        ld = bpy.data.lights.new(lname, type="AREA")
        ld.energy = energy
        ld.color = color
        ld.size = 0.95
        lo = bpy.data.objects.new(lname, ld)
        lo.location = Vector(loc)
        lo.rotation_euler = Euler(tuple(math.radians(a) for a in rot), "XYZ")
        scene.collection.objects.link(lo)


def aim_camera(cam: bpy.types.Object, target: Vector, offset: Vector, lens: float) -> None:
    cam.data.lens = lens
    cam.location = target + offset
    cam.rotation_euler = (target - cam.location).to_track_quat("-Z", "Y").to_euler()


def tint_hair_materials(objs: List[bpy.types.Object]) -> None:
    for obj in objs:
        if obj.type != "MESH":
            continue
        for slot in obj.material_slots:
            mat = slot.material
            if not mat or not mat.use_nodes:
                continue
            low = mat.name.lower()
            if any(x in low for x in ("accent", "led", "cuff", "ring", "cable")):
                continue
            if "hair" in low or "beard" in low or "eyebrow" in low:
                bsdf = next((n for n in mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED"), None)
                if bsdf:
                    # Insert warm chestnut Multiply node so strand albedo stays textured at thumbnail render
                    bc_in = bsdf.inputs["Base Color"]
                    if bc_in.is_linked:
                        src_sock = bc_in.links[0].from_socket
                        mix = mat.node_tree.nodes.new("ShaderNodeMix")
                        mix.data_type = "RGBA"
                        mix.blend_type = "MULTIPLY"
                        mix.inputs["Factor"].default_value = 1.0
                        mix.inputs[7].default_value = (0.36, 0.24, 0.16, 1.0)
                        mat.node_tree.links.new(src_sock, mix.inputs[6])
                        mat.node_tree.links.new(mix.outputs[2], bc_in)
                    else:
                        bc_in.default_value = (0.36, 0.24, 0.16, 1.0)


def main() -> None:
    avatars_root, glb_root, only_keys = parse_args()
    vrm_path = avatars_root / "species" / "sagatree-master-masculine-v1.vrm"
    if not vrm_path.exists():
        raise FileNotFoundError(f"Missing master VRM: {vrm_path}")

    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    setup_scene_lighting(scene)

    bpy.ops.import_scene.gltf(filepath=str(vrm_path))
    body = bpy.data.objects.get("Body_Base")
    tusks = bpy.data.objects.get("Orc_Tusks")
    if tusks:
        tusks.hide_render = True

    # Measure head & body bounds directly from imported glTF meshes
    if body is not None:
        bbox = [body.matrix_world @ Vector(c) for c in body.bound_box]
        max_z = max(v.z for v in bbox)
        min_z = min(v.z for v in bbox)
        h = max_z - min_z
    else:
        max_z, min_z, h = 1.77, 0.0, 1.77
    head_z = max_z - 0.125

    cam_data = bpy.data.cameras.new("TraitThumbCam")
    cam = bpy.data.objects.new("TraitThumbCam", cam_data)
    scene.collection.objects.link(cam)
    scene.camera = cam

    # Camera presets per framing mode
    frames: Dict[str, Tuple[Vector, Vector, float]] = {
        "head": (Vector((0.0, 0.0, head_z - 0.005)), Vector((0.16, -0.62, 0.03)), 60.0),
        "head_high": (Vector((0.0, 0.0, head_z + 0.045)), Vector((0.18, -0.78, 0.03)), 56.0),
        "jaw": (Vector((0.0, -0.02, head_z - 0.068)), Vector((0.13, -0.58, -0.01)), 68.0),
        "brow": (Vector((0.0, -0.02, head_z + 0.012)), Vector((0.05, -0.52, 0.01)), 74.0),
        "ear": (Vector((0.065, 0.01, head_z - 0.005)), Vector((0.40, -0.22, 0.01)), 70.0),
        "chest": (Vector((0.0, -0.04, max_z - 0.34)), Vector((0.18, -0.78, 0.05)), 56.0),
        "body": (Vector((0.0, 0.0, min_z + h * 0.50)), Vector((0.48, -2.75, 0.14)), 50.0),
    }

    rendered = 0
    for group_name, items in GROUPS:
        if only_keys is not None and not any(f"{group_name}/{iid}" in only_keys for iid, _, _ in items):
            continue
        out_dir = avatars_root / "thumbs" / group_name
        out_dir.mkdir(parents=True, exist_ok=True)
        for item_id, src, mode in items:
            if only_keys is not None and f"{group_name}/{item_id}" not in only_keys:
                continue
            # Reset morphs on Body_Base
            if body and body.data.shape_keys:
                for kb in body.data.shape_keys.key_blocks:
                    if kb.name.startswith("sd_species_"):
                        kb.value = 0.0

            imported: List[bpy.types.Object] = []
            if src and src.startswith("morph:"):
                sk_name = src.split(":", 1)[1]
                if body and body.data.shape_keys and sk_name in body.data.shape_keys.key_blocks:
                    body.data.shape_keys.key_blocks[sk_name].value = 1.0
            elif src:
                glb = (glb_root / src).resolve()
                if not glb.is_relative_to(glb_root.resolve()):
                    raise ValueError(f"Thumbnail GLB path escapes glb_root: {src}")
                if not glb.exists():
                    glb = (avatars_root / src).resolve()
                    if not glb.is_relative_to(avatars_root.resolve()):
                        raise ValueError(f"Thumbnail GLB path escapes avatars_root: {src}")
                if not glb.exists():
                    raise FileNotFoundError(f"Missing trait GLB for thumbnail: {glb}")
                before = set(bpy.data.objects)
                bpy.ops.import_scene.gltf(filepath=str(glb))
                imported = [o for o in bpy.data.objects if o not in before]
                tint_hair_materials(imported)

            tgt, off, lens = frames[mode]
            aim_camera(cam, tgt, off, lens)
            out_path = out_dir / f"{item_id}.webp"
            scene.render.filepath = str(out_path)
            bpy.ops.render.render(write_still=True)
            rendered += 1

            for obj in imported:
                bpy.data.objects.remove(obj, do_unlink=True)
            for block_col in (bpy.data.meshes, bpy.data.armatures, bpy.data.materials, bpy.data.images):
                for blk in list(block_col):
                    if blk.users == 0:
                        block_col.remove(blk)

        print(f"  [thumbs] {group_name}: {len(items)} rendered")

    print(f"Rendered {rendered} studio WebP thumbnails under {avatars_root / 'thumbs'}")


if __name__ == "__main__":
    main()
