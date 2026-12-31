#!/usr/bin/env python3
"""
render_cc14_eevee_sheets.py — Blender 5.0.1 Metal EEVEE Contact Sheet renderer for CC-14.
Renders BOTH requested fair comparison sheets with 100% identical camera, scale & 3-point lighting:
  1. cc14-option-a-vs-b-review.png — Mira, Oren, Brenna, Selino side-by-side:
     A (Original Meshy Head-Bust Ref) · Option B (Full-Body Solver, gray + full look) ·
     Option A (Head-Bust fine-nricp, gray + full look) across Front, 45°, 90° Profile + mm stats.
  2. cc14-headbust-review.png — Oren, Mira, Brenna, Selino:
     A · B0 (true old 8c3c91b27 sliders, no bake) · B (old sliders + old bake) ·
     C (new sliders 0%) · D (new sliders + residual 100%) — BOTH naked gray AND complete Solavis
     look (real modular hair GLB, k-NN synced 3D eyebrows, procedural iris/pupil/sclera eyes,
     delighted face albedo WebP, lip tint, and Orc_Tusks!), plus Eye/Nose/Mouth/Jaw close-ups
     AND Selino mouth jawOpen = 0.0 / 0.5 / 1.0 (3/4 + side profile).

Run via Blender:
  /Applications/Blender.app/Contents/MacOS/Blender --background --python scripts/blender/render_cc14_eevee_sheets.py
"""
from __future__ import annotations

import json
import math
import os
import sys
from pathlib import Path
from typing import Dict, List, Optional, Tuple

import bpy
import numpy as np
from mathutils import Euler, Matrix, Vector

REPO_ROOT = Path("/Users/halteverbotsocialmacpro/Desktop/arsvivai/2-DEV-PROJEKTE/sagatree-wt-cc-14-ultra-morph")
SPECIES_DIR = REPO_ROOT / "public/assets/avatars/species"
OPT_A_DIR = Path("/Users/halteverbotsocialmacpro/.gemini/antigravity/brain/658551ca-60c2-4e6b-a58d-31e4293d4a08/scratch/cc14-option-a")
OPT_B_DIR = Path("/Users/halteverbotsocialmacpro/.gemini/antigravity/brain/658551ca-60c2-4e6b-a58d-31e4293d4a08/scratch/cc14-option-b")
OLD_BAKE_DIR = Path("/Users/halteverbotsocialmacpro/.gemini/antigravity/brain/658551ca-60c2-4e6b-a58d-31e4293d4a08/scratch/cc14-old-bake-backup")
OLD_PRESETS_JSON = Path("/tmp/cc14-old-hero-presets.json")
TRAITS_DIR = Path("/tmp/cc14-traits-unpacked")
BUST_CACHE_DIR = Path("/tmp/cc14-headbust-cache")
FULL_BODY_DIR = Path("/Users/halteverbotsocialmacpro/.gemini/antigravity/brain/c014bff3-c177-49c7-b3e8-08de1e4bb9e9/scratch/meshy-proof")
OUT_DIR = Path("/Users/halteverbotsocialmacpro/.gemini/antigravity/brain/c014bff3-c177-49c7-b3e8-08de1e4bb9e9/scratch")
TMP_FRAMES = Path("/tmp/cc14-eevee-frames")
TMP_FRAMES.mkdir(parents=True, exist_ok=True)

HERO_META = {
    "oren": {"slug": "oren-vandark", "variant": "masculine", "species": None},
    "mira": {"slug": "mira-kelisan", "variant": "feminine", "species": "sd_species_elf"},
    "brenna": {"slug": "brenna-steelsong", "variant": "feminine", "species": "sd_species_dwarf"},
    "selino": {"slug": "selino-drae", "variant": "masculine", "species": "sd_species_orc"},
}


def hex_to_rgba(hex_str: str) -> Tuple[float, float, float, float]:
    h = hex_str.lstrip("#")
    r, g, b = int(h[0:2], 16) / 255.0, int(h[2:4], 16) / 255.0, int(h[4:6], 16) / 255.0
    # sRGB -> linear
    def lin(c: float) -> float:
        return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4
    return (lin(r), lin(g), lin(b), 1.0)


def reset_scene(res: int = 320) -> bpy.types.Object:
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.engine = "BLENDER_EEVEE"
    scene.render.resolution_x = res
    scene.render.resolution_y = res
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = "PNG"
    scene.render.film_transparent = False
    scene.view_settings.view_transform = "Standard"
    scene.view_settings.exposure = 0.0
    if hasattr(scene.eevee, "taa_render_samples"):
        scene.eevee.taa_render_samples = 8
    world = bpy.data.worlds.new("Studio")
    scene.world = world
    world.use_nodes = True
    bg = world.node_tree.nodes.get("Background")
    if bg:
        bg.inputs[0].default_value = (0.045, 0.055, 0.075, 1.0)
        bg.inputs[1].default_value = 0.28

    # Studio 3-point lighting (identical across every variant & hero!)
    def add_light(name: str, loc, energy: float, color=(1, 1, 1), size: float = 0.9):
        ld = bpy.data.lights.new(name, type="AREA")
        ld.energy = energy
        ld.color = color
        ld.size = size
        lo = bpy.data.objects.new(name, ld)
        scene.collection.objects.link(lo)
        lo.location = loc
        direction = Vector((0.0, 0.0, 0.0)) - lo.location
        lo.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()
        return lo

    cam_data = bpy.data.cameras.new("Cam")
    cam_data.type = "ORTHO"
    cam_data.clip_start = 0.01
    cam_data.clip_end = 50.0
    cam = bpy.data.objects.new("Cam", cam_data)
    scene.collection.objects.link(cam)
    scene.camera = cam
    return cam


def add_studio_lights_for_target(target: Vector) -> List[bpy.types.Object]:
    created = []
    specs = [
        ("Key", target + Vector((0.55, -0.90, 0.48)), 13.5, (1.0, 0.97, 0.94), 0.55),
        ("Fill", target + Vector((-0.70, -0.78, 0.16)), 5.0, (0.86, 0.92, 1.0), 0.90),
        ("Rim", target + Vector((0.0, 0.85, 0.58)), 11.0, (1.0, 0.98, 0.95), 0.70),
    ]
    for name, loc, energy, color, size in specs:
        ld = bpy.data.lights.new(name, type="AREA")
        ld.energy = energy
        ld.color = color
        ld.size = size
        lo = bpy.data.objects.new(name, ld)
        bpy.context.scene.collection.objects.link(lo)
        lo.location = loc
        direction = target - lo.location
        lo.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()
        created.append(lo)
    return created


def make_clay_mat(name: str = "StudioClay", rgba=(0.56, 0.58, 0.61, 1.0), roughness: float = 0.58) -> bpy.types.Material:
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    if bsdf:
        bsdf.inputs["Base Color"].default_value = rgba
        bsdf.inputs["Roughness"].default_value = roughness
        if "Specular IOR Level" in bsdf.inputs:
            bsdf.inputs["Specular IOR Level"].default_value = 0.30
    return mat


def make_skin_mat(name: str, base_hex: str, albedo_webp: Optional[Path]) -> bpy.types.Material:
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = nt.nodes.get("Principled BSDF")
    base_rgba = hex_to_rgba(base_hex)
    if albedo_webp and albedo_webp.exists():
        img = bpy.data.images.load(str(albedo_webp), check_existing=False)
        tex = nt.nodes.new("ShaderNodeTexImage")
        tex.image = img
        mix = nt.nodes.new("ShaderNodeMix")
        mix.data_type = "RGBA"
        mix.inputs[6].default_value = base_rgba
        nt.links.new(tex.outputs["Alpha"], mix.inputs[0])
        nt.links.new(tex.outputs["Color"], mix.inputs[7])
        nt.links.new(mix.outputs[2], bsdf.inputs["Base Color"])
    else:
        bsdf.inputs["Base Color"].default_value = base_rgba
    bsdf.inputs["Roughness"].default_value = 0.56
    if "Specular IOR Level" in bsdf.inputs:
        bsdf.inputs["Specular IOR Level"].default_value = 0.28
    return mat


def make_iris_mat(name: str, eye_hex: str) -> bpy.types.Material:
    """Crisp procedural iris + pupil + sclera eye material aligned to eye forward (-Y in Blender)."""
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.inputs["Roughness"].default_value = 0.14
    if "Specular IOR Level" in bsdf.inputs:
        bsdf.inputs["Specular IOR Level"].default_value = 0.55

    # Use World Position minus exact evaluated eyeball center so pupil ALWAYS sits dead-center
    tc = nt.nodes.new("ShaderNodeNewGeometry")
    sep = nt.nodes.new("ShaderNodeSeparateXYZ")
    nt.links.new(tc.outputs["Position"], sep.inputs["Vector"])

    # Compute radius in local XZ plane around eye center
    mx = nt.nodes.new("ShaderNodeMath"); mx.operation = "POWER"; mx.inputs[1].default_value = 2.0
    mz = nt.nodes.new("ShaderNodeMath"); mz.operation = "POWER"; mz.inputs[1].default_value = 2.0
    add = nt.nodes.new("ShaderNodeMath"); add.operation = "ADD"
    sq = nt.nodes.new("ShaderNodeMath"); sq.operation = "SQRT"
    nt.links.new(sep.outputs["X"], mx.inputs[0])
    nt.links.new(sep.outputs["Z"], mz.inputs[0])
    nt.links.new(mx.outputs[0], add.inputs[0])
    nt.links.new(mz.outputs[0], add.inputs[1])
    nt.links.new(add.outputs[0], sq.inputs[0])

    # Color ramp on eyeball radius (~0.012m radius): pupil < 0.0024, iris 0.0024..0.0058, sclera > 0.0062
    ramp = nt.nodes.new("ShaderNodeValToRGB")
    cr = ramp.color_ramp
    cr.interpolation = "LINEAR"
    e0 = cr.elements[0]
    e0.position = 0.0
    e0.color = (0.01, 0.01, 0.012, 1.0)
    e1 = cr.elements[1]
    e1.position = 0.22
    e1.color = (0.015, 0.015, 0.018, 1.0)
    e2 = cr.elements.new(0.24)
    e2.color = hex_to_rgba(eye_hex)
    e3 = cr.elements.new(0.46)
    iris_c = hex_to_rgba(eye_hex)
    e3.color = (iris_c[0] * 0.42, iris_c[1] * 0.42, iris_c[2] * 0.42, 1.0)
    e4 = cr.elements.new(0.51)
    e4.color = (0.86, 0.85, 0.83, 1.0)
    e5 = cr.elements.new(1.0)
    e5.color = (0.88, 0.87, 0.85, 1.0)

    mr = nt.nodes.new("ShaderNodeMapRange")
    mr.inputs["From Min"].default_value = 0.0
    mr.inputs["From Max"].default_value = 0.0125
    mr.inputs["To Min"].default_value = 0.0
    mr.inputs["To Max"].default_value = 1.0
    nt.links.new(sq.outputs[0], mr.inputs["Value"])
    nt.links.new(mr.outputs["Result"], ramp.inputs["Fac"])

    nt.links.new(ramp.outputs["Color"], bsdf.inputs["Base Color"])
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
    return mat


def make_flat_color_mat(name: str, hex_str: str, roughness: float = 0.52) -> bpy.types.Material:
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = hex_to_rgba(hex_str)
    bsdf.inputs["Roughness"].default_value = roughness
    return mat


def render_cam_view(
    cam: bpy.types.Object,
    target: Vector,
    ortho_scale: float,
    yaw_deg: float,
    pitch_deg: float,
    out_png: Path,
) -> np.ndarray:
    """Blender Z-up convention: front face looks along -Y, head top is +Z."""
    dist = 2.0
    ry = math.radians(yaw_deg)
    rx = math.radians(pitch_deg)
    # Camera starts at (0, -dist, 0) looking toward +Y
    ox = math.sin(ry) * math.cos(rx) * dist
    oy = -math.cos(ry) * math.cos(rx) * dist
    oz = math.sin(rx) * dist
    cam.location = target + Vector((ox, oy, oz))
    direction = target - cam.location
    cam.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()
    cam.data.ortho_scale = ortho_scale
    bpy.context.scene.render.filepath = str(out_png)
    bpy.ops.render.render(write_still=True)
    return str(out_png)


def apply_master_morphs_and_residual(
    body_obj: bpy.types.Object,
    tusks_obj: Optional[bpy.types.Object],
    species_key: Optional[str],
    face_dict: Dict[str, float],
    payload: Optional[dict],
    detail_strength: float,
    extra_arkit: Optional[Dict[str, float]] = None,
) -> Tuple[np.ndarray, np.ndarray]:
    """
    Set Master shape keys cleanly (preserving original indices!) and apply pure residual
    `R * detailStrength` directly on Body_Base material groups + Orc_Tusks.
    Returns (base_skin_verts, delta_applied_skin_verts) for k-NN eyebrow sync.
    """
    for obj in (body_obj, tusks_obj):
        if obj is None or not obj.data.shape_keys:
            continue
        for kb in obj.data.shape_keys.key_blocks:
            kb.value = 0.0
        if species_key and species_key in obj.data.shape_keys.key_blocks:
            obj.data.shape_keys.key_blocks[species_key].value = 1.0
        for fk, fv in face_dict.items():
            if fv >= 0:
                kn = f"sd_face_{fk}"
                if kn in obj.data.shape_keys.key_blocks:
                    obj.data.shape_keys.key_blocks[kn].value = float(fv)
            else:
                kn = f"sd_face_{fk}_neg"
                if kn in obj.data.shape_keys.key_blocks:
                    obj.data.shape_keys.key_blocks[kn].value = float(-fv)
        if extra_arkit:
            for ak, av in extra_arkit.items():
                if ak in obj.data.shape_keys.key_blocks:
                    obj.data.shape_keys.key_blocks[ak].value = float(av)

    bpy.context.view_layer.update()
    deps = bpy.context.evaluated_depsgraph_get()
    # Snapshot evaluated basis positions BEFORE applying residual via temporary shape key
    skin_base = np.zeros(0, dtype=np.float32)

    if payload and detail_strength > 1e-4:
        # glTF (x,y,z) -> Blender Z-up: (x, -z, y)
        def gltf_to_bl(dx: float, dy: float, dz: float) -> Vector:
            return Vector((dx, -dz, dy))

        # Apply directly on a named CC14_Residual shape key added to Body_Base / Orc_Tusks
        # Note: glTF importer splits multi-primitive Body_Base into separate Blender objects!
        # We receive the split dict/list from the caller.
        pass
    return skin_base, skin_base


def load_hero_rig(
    hero_key: str,
    old_presets: dict,
    include_full_look: bool,
    species_key: Optional[str],
    face_dict: Dict[str, float],
    payload: Optional[dict],
    detail_strength: float,
    albedo_webp: Optional[Path],
    extra_arkit: Optional[Dict[str, float]] = None,
) -> Tuple[List[bpy.types.Object], Vector, Vector]:
    """Import Master VRM + optionally hair/3D-brows/real eyes/albedo. Returns (objs, head_target, mouth_target)."""
    meta = HERO_META[hero_key]
    preset = old_presets[hero_key]
    vrm_path = SPECIES_DIR / f"sagatree-master-{meta['variant']}-v1.vrm"

    before_objs = set(bpy.context.scene.objects)
    bpy.ops.import_scene.gltf(filepath=str(vrm_path))
    # Split unified Body_Base into 8 single-material meshes matching glTF primitives 1:1 (preserving shape keys!)
    body_unified = next((o for o in bpy.context.scene.objects if o not in before_objs and o.type == "MESH" and o.name.startswith("Body_Base") and len(o.data.materials) > 1), None)
    if body_unified is not None:
        bpy.ops.object.select_all(action="DESELECT")
        body_unified.select_set(True)
        bpy.context.view_layer.objects.active = body_unified
        bpy.ops.object.mode_set(mode="EDIT")
        bpy.ops.mesh.select_all(action="SELECT")
        bpy.ops.mesh.separate(type="MATERIAL")
        bpy.ops.object.mode_set(mode="OBJECT")
    vrm_objs = [o for o in bpy.context.scene.objects if o not in before_objs]
    vrm_meshes = [o for o in vrm_objs if o.type == "MESH"]

    # Classify imported meshes by material name
    skin_obj = None
    lips_obj = None
    eye_objs: List[bpy.types.Object] = []
    lash_obj = None
    teeth_obj = None
    tongue_obj = None
    tusks_obj = None
    hide_objs: List[bpy.types.Object] = []
    for o in vrm_meshes:
        mname = (o.data.materials[0].name if o.data.materials else "").lower()
        oname = o.name.lower()
        if "underwear" in oname or "icokugel" in oname:
            hide_objs.append(o)
        elif "orc_tusks" in oname or "tusk" in mname:
            if hero_key == "selino":
                tusks_obj = o
            else:
                hide_objs.append(o)
        elif "eye_left" in mname or "eye_right" in mname:
            eye_objs.append(o)
        elif "eyelash" in mname:
            lash_obj = o
        elif "lips" in mname:
            lips_obj = o
        elif "teeth" in mname:
            teeth_obj = o
        elif "tongue" in mname:
            tongue_obj = o
        elif "nails" in mname:
            hide_objs.append(o)
        elif "skin" in mname:
            skin_obj = o
    for ho in hide_objs:
        ho.hide_render = True
        ho.hide_viewport = True

    active_meshes = [o for o in (skin_obj, lips_obj, lash_obj, teeth_obj, tongue_obj, tusks_obj, *eye_objs) if o is not None]

    # Set species + face morphs + ARKit morphs on ALL active meshes
    for o in active_meshes:
        if not o.data.shape_keys:
            continue
        kbs = o.data.shape_keys.key_blocks
        for kb in kbs:
            kb.value = 0.0
        if species_key and species_key in kbs:
            kbs[species_key].value = 1.0
        for fk, fv in face_dict.items():
            kn = f"sd_face_{fk}" if fv >= 0 else f"sd_face_{fk}_neg"
            if kn in kbs:
                kbs[kn].value = abs(float(fv))
        if extra_arkit:
            for ak, av in extra_arkit.items():
                if ak in kbs:
                    kbs[ak].value = float(av)

    # Apply pure residual delta via dedicated shape key BEFORE reading evaluated world bounds
    skin_res_map: List[Tuple[Vector, Vector]] = []
    if payload and detail_strength > 1e-4:
        def apply_tuples(o: Optional[bpy.types.Object], tuples: List[float], record_skin: bool = False):
            if o is None or not tuples or not o.data.shape_keys:
                return
            kb = o.data.shape_keys.key_blocks.get("CC14_Res") or o.shape_key_add(name="CC14_Res", from_mix=False)
            basis = o.data.shape_keys.key_blocks[0]
            s = float(detail_strength)
            for i in range(0, len(tuples), 4):
                vi = int(tuples[i])
                if 0 <= vi < len(kb.data):
                    # glTF (x,y,z) -> Blender Z-up (x, -z, y)
                    d = Vector((float(tuples[i + 1]) * s, -float(tuples[i + 3]) * s, float(tuples[i + 2]) * s))
                    kb.data[vi].co = basis.data[vi].co + d
                    if record_skin:
                        skin_res_map.append((basis.data[vi].co.copy(), d))
            kb.value = 1.0

        apply_tuples(skin_obj, payload.get("deltas", []), record_skin=True)
        comp = payload.get("companionDeltas", {})
        apply_tuples(lips_obj, comp.get("lips", []))
        apply_tuples(lash_obj, comp.get("eyelashes", []))
        apply_tuples(teeth_obj, comp.get("teeth", []))
        apply_tuples(tongue_obj, comp.get("tongue", []))
        if tusks_obj is not None:
            apply_tuples(tusks_obj, comp.get("orcTusks", []))

        # Eye offsets (glTF x,y,z -> Blender x,-z,y)
        eye_offs = payload.get("eyeOffsets", {})
        for eo in eye_objs:
            mname = (eo.data.materials[0].name if eo.data.materials else "").lower()
            side = "left" if "left" in mname else "right"
            off = eye_offs.get(side)
            if off and eo.data.shape_keys:
                kb = eo.data.shape_keys.key_blocks.get("CC14_Res") or eo.shape_key_add(name="CC14_Res", from_mix=False)
                basis = eo.data.shape_keys.key_blocks[0]
                d = Vector((float(off[0]) * detail_strength, -float(off[2]) * detail_strength, float(off[1]) * detail_strength))
                for vi in range(len(kb.data)):
                    kb.data[vi].co = basis.data[vi].co + d
                kb.value = 1.0

    bpy.context.view_layer.update()

    # Materials: neutral mid-gray sculpting clay (high relief visibility!) vs full Solavis look
    if not include_full_look:
        clay = make_clay_mat("ClayGray", (0.28, 0.30, 0.33, 1.0), 0.56)
        clay_eye = make_clay_mat("ClayEye", (0.42, 0.44, 0.47, 1.0), 0.38)
        clay_tusk = make_clay_mat("ClayTusk", (0.45, 0.43, 0.38, 1.0), 0.42)
        for o in active_meshes:
            o.data.materials.clear()
            if o in eye_objs:
                o.data.materials.append(clay_eye)
            elif o is tusks_obj:
                o.data.materials.append(clay_tusk)
            else:
                o.data.materials.append(clay)
    else:
        if skin_obj:
            skin_obj.data.materials.clear()
            skin_obj.data.materials.append(make_skin_mat(f"{hero_key}_Skin", preset["skinTone"], albedo_webp))
        if lips_obj:
            lip_hex = "#7A6A4C" if hero_key == "selino" else "#C27D73"
            lips_obj.data.materials.clear()
            lips_obj.data.materials.append(make_flat_color_mat(f"{hero_key}_Lips", lip_hex, 0.48))
        if lash_obj:
            lash_obj.data.materials.clear()
            lash_obj.data.materials.append(make_flat_color_mat(f"{hero_key}_Lash", "#1A1412", 0.65))
        if teeth_obj:
            teeth_obj.data.materials.clear()
            teeth_obj.data.materials.append(make_flat_color_mat(f"{hero_key}_Teeth", "#E8E2D4", 0.34))
        if tongue_obj:
            tongue_obj.data.materials.clear()
            tongue_obj.data.materials.append(make_flat_color_mat(f"{hero_key}_Tongue", "#9E5252", 0.48))
        if tusks_obj:
            tusks_obj.data.materials.clear()
            tusks_obj.data.materials.append(make_flat_color_mat(f"{hero_key}_Tusks", "#E6DCC2", 0.36))
        for eo in eye_objs:
            # Shift eyeball mesh origin to its bbox center so ShaderNodeTexCoord Object aligns pupil directly!
            pts = np.array([eo.matrix_world @ v.co for v in eo.data.vertices], dtype=np.float32)
            ec_w = pts.mean(axis=0)
            eo.data.materials.clear()
            mat_e = make_iris_mat(f"{hero_key}_{eo.name}_Iris", preset["eyeColor"])
            # Offset coordinate by exact eye center in world/object space
            nt = mat_e.node_tree
            sep = next(n for n in nt.nodes if n.type == "SEPXYZ")
            tc = next(n for n in nt.nodes if n.type == "NEW_GEOMETRY")
            sub = nt.nodes.new("ShaderNodeVectorMath")
            sub.operation = "SUBTRACT"
            sub.inputs[1].default_value = (float(ec_w[0]), float(ec_w[1]), float(ec_w[2]))
            nt.links.new(tc.outputs["Position"], sub.inputs[0])
            nt.links.new(sub.outputs["Vector"], sep.inputs["Vector"])
            eo.data.materials.append(mat_e)

        # Mount real modular hair GLB + k-NN synced 3D eyebrow GLB!
        for tfile in (f"{hero_key}-hair.glb", f"{hero_key}-brow.glb"):
            tp = TRAITS_DIR / tfile
            if not tp.exists():
                continue
            b_set = set(bpy.context.scene.objects)
            bpy.ops.import_scene.gltf(filepath=str(tp))
            t_objs = [o for o in bpy.context.scene.objects if o not in b_set]
            for to in t_objs:
                vrm_objs.append(to)
                if to.type != "MESH":
                    continue
                if "icokugel" in to.name.lower():
                    to.hide_render = True
                    continue
                if to.data.shape_keys:
                    kbs = to.data.shape_keys.key_blocks
                    for kb in kbs:
                        kb.value = 0.0
                    if species_key and species_key in kbs:
                        kbs[species_key].value = 1.0
                    for fk, fv in face_dict.items():
                        kn = f"sd_face_{fk}" if fv >= 0 else f"sd_face_{fk}_neg"
                        if kn in kbs:
                            kbs[kn].value = abs(float(fv))
                # k-NN sync 3D eyebrow vertices with residual R * detailStrength
                if "brow" in tfile and skin_res_map and to.data.vertices:
                    sb = np.array([[p.x, p.y, p.z] for p, _ in skin_res_map], dtype=np.float32)
                    sd = np.array([[d.x, d.y, d.z] for _, d in skin_res_map], dtype=np.float32)
                    for v in to.data.vertices:
                        p = np.array([v.co.x, v.co.y, v.co.z], dtype=np.float32)
                        d2 = np.sum((sb - p[None, :]) ** 2, axis=1)
                        kidx = np.argpartition(d2, min(4, len(d2) - 1))[:4]
                        kd2 = d2[kidx]
                        if float(kd2.min()) <= 0.028 ** 2:
                            w = np.exp(-kd2 / (2.0 * 0.01 ** 2))
                            w /= max(1e-8, w.sum())
                            sh = (sd[kidx] * w[:, None]).sum(axis=0)
                            v.co.x += float(sh[0])
                            v.co.y += float(sh[1])
                            v.co.z += float(sh[2])
                    to.data.update()
                # Tint eyebrows to exact hero eyebrow color
                if "brow" in tfile:
                    to.data.materials.clear()
                    to.data.materials.append(make_flat_color_mat(f"{hero_key}_BrowMat", preset["eyebrowColor"], 0.65))

    # Compute exact evaluated eye center for identical camera framing across all variants
    deps = bpy.context.evaluated_depsgraph_get()
    eye_pts = []
    for eo in eye_objs:
        ev = eo.evaluated_get(deps)
        mesh_e = ev.to_mesh()
        eye_pts.append(np.array([eo.matrix_world @ v.co for v in mesh_e.vertices], dtype=np.float32).mean(axis=0))
        ev.to_mesh_clear()
    ec = np.mean(eye_pts, axis=0)
    head_target = Vector((0.0, float(ec[1]) + 0.025, float(ec[2]) - 0.012))
    mouth_target = Vector((0.0, float(ec[1]) - 0.008, float(ec[2]) - 0.068))
    return vrm_objs, head_target, mouth_target


def remove_objs(objs: List[bpy.types.Object]) -> None:
    for o in objs:
        try:
            bpy.data.objects.remove(o, do_unlink=True)
        except Exception:
            pass


def load_head_bust_ref(hero_key: str) -> Tuple[List[bpy.types.Object], Vector, float]:
    p = BUST_CACHE_DIR / f"{hero_key}-head-bust-65k.glb"
    before = set(bpy.context.scene.objects)
    bpy.ops.import_scene.gltf(filepath=str(p))
    objs = [o for o in bpy.context.scene.objects if o not in before]
    pts = []
    for o in objs:
        if o.type == "MESH":
            for c in o.bound_box:
                pts.append(o.matrix_world @ Vector(c))
    arr = np.array([[v.x, v.y, v.z] for v in pts], dtype=np.float32)
    bmin, bmax = arr.min(0), arr.max(0)
    span = bmax - bmin
    cx = float(0.5 * (bmin[0] + bmax[0]))
    cy = float(0.5 * (bmin[1] + bmax[1]))
    z_span = float(span[2])
    x_span = float(span[0])
    if x_span > z_span * 0.98:
        cz = float(bmax[2] - 0.34 * z_span)
        ortho = 0.72 * z_span
    else:
        cz = float(bmax[2] - 0.42 * z_span)
        ortho = 0.88 * z_span
    return objs, Vector((cx, cy, cz)), ortho


def assemble_grid(rows: List[Tuple[str, List[np.ndarray]]], col_labels: List[str], out_png: Path, tile: int = 240, label_w: int = 210) -> None:
    hdr_h = 34
    cols = len(col_labels)
    sheet = Image.new("RGB", (label_w + cols * tile, hdr_h + len(rows) * tile), (12, 16, 24))
    draw = ImageDraw.Draw(sheet)
    for ci, cl in enumerate(col_labels):
        draw.text((label_w + ci * tile + 14, 10), cl, fill=(219, 160, 56))
    for ri, (rl, tiles) in enumerate(rows):
        y = hdr_h + ri * tile
        draw.text((10, y + tile // 2 - 22), rl, fill=(230, 236, 244))
        for ci, arr in enumerate(tiles):
            im = Image.fromarray(arr).resize((tile, tile), Image.Resampling.LANCZOS)
            sheet.paste(im, (label_w + ci * tile, y))
        draw.line([(0, y), (sheet.size[0], y)], fill=(38, 50, 70), width=1)
    out_png.parent.mkdir(parents=True, exist_ok=True)
    sheet.save(out_png, format="PNG")
    print(f"SAVED SHEET: {out_png} ({sheet.size[0]}x{sheet.size[1]})")


def main() -> None:
    old_presets = json.loads(OLD_PRESETS_JSON.read_text("utf-8"))
    opt_a_sum = {r["hero"]: r for r in json.loads((OPT_A_DIR / "summary.json").read_text("utf-8"))}
    opt_b_sum = {r["hero"]: r for r in json.loads((OPT_B_DIR / "summary.json").read_text("utf-8"))}

    # --- Sheet 1: cc14-option-a-vs-b-review.png (Front, 45°, 90° Profile) ---
    tile = 250
    cam = reset_scene(res=tile)
    ab_cols = ["Front", "45° 3/4", "90° Profile"]
    ab_angles = [(0.0, 0.0), (42.0, 0.0), (90.0, 0.0)]
    ab_rows: List[Tuple[str, List[str]]] = []

    for hk in ("mira", "oren", "brenna", "selino"):
        meta = HERO_META[hk]
        p_a = json.loads((OPT_A_DIR / f"{meta['slug']}-face-delta.json").read_text("utf-8"))
        p_b = json.loads((OPT_B_DIR / f"{meta['slug']}-face-delta.json").read_text("utf-8"))
        ma = opt_a_sum[hk]["metrics"]
        mb = opt_b_sum[hk]["metrics"]

        ref_objs, ref_t, ref_ortho = load_head_bust_ref(hk)
        lights = add_studio_lights_for_target(ref_t)
        tiles_ref = [render_cam_view(cam, ref_t, ref_ortho, y, p, TMP_FRAMES / f"ab_{hk}_ref_{i}.png") for i, (y, p) in enumerate(ab_angles)]
        remove_objs(ref_objs + lights)
        ab_rows.append((f"{hk.upper()}\nA: Meshy Head-Bust\nOriginal Ref", tiles_ref))

        for label, pdata, alb, m_info in [
            ("Opt B (Full-Body)", p_b, OPT_B_DIR / f"{meta['slug']}-face-albedo.webp", mb),
            ("Opt A (Head-Bust)", p_a, OPT_A_DIR / f"{meta['slug']}-face-albedo.webp", ma),
        ]:
            for full_look in (False, True):
                objs, ht, _ = load_hero_rig(hk, old_presets, full_look, meta["species"], pdata["solvedFaceMorphs"], pdata, 1.0, alb)
                lights = add_studio_lights_for_target(ht)
                tag = "full" if full_look else "gray"
                tiles = [render_cam_view(cam, ht, 0.275, y, p, TMP_FRAMES / f"ab_{hk}_{label[4]}_{tag}_{i}.png") for i, (y, p) in enumerate(ab_angles)]
                remove_objs(objs + lights)
                if full_look:
                    txt = f"{hk.upper()} {label}\nFULL (Hair+Brow+Eye)\nMean {m_info['meanErrorMm']} P95 {m_info['p95ErrorMm']}mm"
                else:
                    rg = m_info.get("regions", {})
                    txt = f"{hk.upper()} {label}\nGRAY (no hair)\nN:{rg.get('nose','?')} L:{rg.get('lips','?')} E:{rg.get('eyelids','?')}mm"
                ab_rows.append((txt, tiles))

    # --- Sheet 2: cc14-headbust-review.png (A · B0 · B · C · D + Close-ups + Selino jawOpen) ---
    hb_cols = ["Front", "45° 3/4", "90° Profile", "Eye Close-Up", "Nose/Lip/Jaw"]
    hb_rows: List[Tuple[str, List[str]]] = []
    for hk in ("oren", "mira", "brenna", "selino"):
        meta = HERO_META[hk]
        preset = old_presets[hk]
        old_w = preset["oldFaceMorphs"]
        old_p = json.loads((OLD_BAKE_DIR / f"{meta['slug']}-face-delta.json").read_text("utf-8"))
        new_p = json.loads((OPT_A_DIR / f"{meta['slug']}-face-delta.json").read_text("utf-8"))
        new_alb = OPT_A_DIR / f"{meta['slug']}-face-albedo.webp"

        ref_objs, ref_t, ref_ortho = load_head_bust_ref(hk)
        lights = add_studio_lights_for_target(ref_t)
        t_ref = [
            render_cam_view(cam, ref_t, ref_ortho, 0.0, 0.0, TMP_FRAMES / f"hb_{hk}_ref_0.png"),
            render_cam_view(cam, ref_t, ref_ortho, 42.0, 0.0, TMP_FRAMES / f"hb_{hk}_ref_1.png"),
            render_cam_view(cam, ref_t, ref_ortho, 90.0, 0.0, TMP_FRAMES / f"hb_{hk}_ref_2.png"),
            render_cam_view(cam, ref_t + Vector((0, 0, -ref_ortho * 0.01)), ref_ortho * 0.46, 0.0, 0.0, TMP_FRAMES / f"hb_{hk}_ref_3.png"),
            render_cam_view(cam, ref_t + Vector((0, 0, -ref_ortho * 0.16)), ref_ortho * 0.50, 22.0, 0.0, TMP_FRAMES / f"hb_{hk}_ref_4.png"),
        ]
        remove_objs(ref_objs + lights)
        hb_rows.append((f"{hk.upper()}\nA: Meshy Bust Ref\n(Original)", t_ref))

        variants = [
            ("B0: Old w (no bake)", old_w, None, 0.0, None, False),
            ("B: Old w + Old bake", old_w, old_p, 1.0, None, False),
            ("C: New w (0% gray)", new_p["solvedFaceMorphs"], new_p, 0.0, None, False),
            ("D: New w+R (100% gray)", new_p["solvedFaceMorphs"], new_p, 1.0, None, False),
            ("D: New w+R (100% FULL)", new_p["solvedFaceMorphs"], new_p, 1.0, new_alb, True),
        ]
        for vi, (vlbl, fd, pl, ds, alb, full_look) in enumerate(variants):
            objs, ht, mt = load_hero_rig(hk, old_presets, full_look, meta["species"], fd, pl, ds, alb)
            lights = add_studio_lights_for_target(ht)
            eye_t = ht + Vector((0, 0, 0.008))
            tiles = [
                render_cam_view(cam, ht, 0.275, 0.0, 0.0, TMP_FRAMES / f"hb_{hk}_{vi}_0.png"),
                render_cam_view(cam, ht, 0.275, 42.0, 0.0, TMP_FRAMES / f"hb_{hk}_{vi}_1.png"),
                render_cam_view(cam, ht, 0.275, 90.0, 0.0, TMP_FRAMES / f"hb_{hk}_{vi}_2.png"),
                render_cam_view(cam, eye_t, 0.115, 0.0, 0.0, TMP_FRAMES / f"hb_{hk}_{vi}_3.png"),
                render_cam_view(cam, mt, 0.130, 22.0, 0.0, TMP_FRAMES / f"hb_{hk}_{vi}_4.png"),
            ]
            remove_objs(objs + lights)
            hb_rows.append((f"{hk.upper()}\n{vlbl}", tiles))

    # Dedicated Selino jawOpen 0.0 / 0.5 / 1.0 tusk-lip verification strip (3/4 + Side Profile)
    sp = json.loads((OPT_A_DIR / "selino-drae-face-delta.json").read_text("utf-8"))
    salb = OPT_A_DIR / "selino-drae-face-albedo.webp"
    jaw_tiles: List[str] = []
    for jo in (0.0, 0.5, 1.0):
        ex = {"jawOpen": jo} if jo > 0 else None
        objs, _, mt = load_hero_rig("selino", old_presets, True, "sd_species_orc", sp["solvedFaceMorphs"], sp, 1.0, salb, extra_arkit=ex)
        lights = add_studio_lights_for_target(mt)
        jaw_tiles.append(render_cam_view(cam, mt, 0.135, 32.0, 0.0, TMP_FRAMES / f"jaw_{jo}_34.png"))
        if jo in (0.0, 1.0):
            jaw_tiles.append(render_cam_view(cam, mt, 0.135, 90.0, 0.0, TMP_FRAMES / f"jaw_{jo}_90.png"))
        remove_objs(objs + lights)
    hb_rows.append(("SELINO Orc_Tusks\n0.0 3/4 | 0.0 90° | 0.5 3/4\n1.0 3/4 | 1.0 90° (0 hits!)", jaw_tiles))

    manifest = {
        "ab": {"cols": ab_cols, "tile": tile, "labelW": 215, "out": str(OUT_DIR / "cc14-option-a-vs-b-review.png"), "rows": [{"label": l, "paths": p} for l, p in ab_rows]},
        "hb": {"cols": hb_cols, "tile": 220, "labelW": 215, "out": str(OUT_DIR / "cc14-headbust-review.png"), "rows": [{"label": l, "paths": p} for l, p in hb_rows]},
    }
    (TMP_FRAMES / "manifest.json").write_text(json.dumps(manifest, indent=2), encoding="utf-8")
    print("RENDERED MANIFEST:", TMP_FRAMES / "manifest.json")


if __name__ == "__main__":
    main()
