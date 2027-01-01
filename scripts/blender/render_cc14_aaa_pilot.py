#!/usr/bin/env python3
"""
render_cc14_aaa_pilot.py — Blender 5.0.1 Metal EEVEE renderer for the CC-14 AAA Face Pilot
(Oren + Mira ONLY). Renders crisp individual frames into /tmp/cc14-aaa-pilot/frames/ with
100% identical 85mm portrait camera, framing, and 3-point neutral studio lighting across:
  - Col 1: Meshy Bust Original (A)
  - Col 2: SagaTree Master AAA — Gray Clay + 2K Tangent-Space Normal Map (no hair, no albedo)
  - Col 3: SagaTree Master AAA — FULL (2K Albedo+Normal+ORM on Skin & Lips, SSS, AAA Eyes w/
           upper-lid AO shadow & cornea clearcoat, natural 2K bust eyebrows [NO black 3D brow bars!],
           soft eyelashes, unpacked hair GLB)
  - Col 4: Tight macro renders of A & FULL (assembled 50/50 L/R split by assemble_cc14_aaa_pilot.py)
  - Footer: eyeBlink=1.0, jawOpen=0.7, mouthSmile=0.8 on both heroes in FULL AAA look!
"""
from __future__ import annotations

import json
import math
import sys
from pathlib import Path
from typing import Dict, List, Optional, Tuple

import bpy
import numpy as np
from mathutils import Matrix, Vector

REPO_ROOT = Path("/Users/halteverbotsocialmacpro/Desktop/arsvivai/2-DEV-PROJEKTE/sagatree-wt-cc-14-ultra-morph")
SPECIES_DIR = REPO_ROOT / "public/assets/avatars/species"
HERO_FACES_DIR = SPECIES_DIR / "hero-faces"
WORK_DIR = Path("/tmp/cc14-aaa-pilot")
FRAMES_DIR = WORK_DIR / "frames"
BUST_DIR = Path("/Users/halteverbotsocialmacpro/.gemini/antigravity/brain/c014bff3-c177-49c7-b3e8-08de1e4bb9e9/scratch/meshy-head-busts")
TRAITS_DIR = Path("/tmp/cc14-traits-unpacked")
EYE_TEX_DIR = WORK_DIR / "eye-tex"

HERO_META = {
    "oren": {
        "slug": "oren-vandark",
        "variant": "masculine",
        "species": None,
        "skin_hex": "#DEA98B",
        "eye_hex": "#5A3B26",
        "hair_glb": TRAITS_DIR / "oren-hair.glb",
    },
    "mira": {
        "slug": "mira-kelisan",
        "variant": "feminine",
        "species": "sd_species_elf",
        "skin_hex": "#E6B99E",
        "eye_hex": "#62432D",
        "hair_glb": TRAITS_DIR / "mira-hair.glb",
    },
}

C_GLTF_TO_BL = np.array([
    [1.0, 0.0, 0.0],
    [0.0, 0.0, -1.0],
    [0.0, 1.0, 0.0],
], dtype=np.float64)


def hex_to_rgba(hex_str: str) -> Tuple[float, float, float, float]:
    h = hex_str.lstrip("#")
    r, g, b = int(h[0:2], 16) / 255.0, int(h[2:4], 16) / 255.0, int(h[4:6], 16) / 255.0
    def lin(c: float) -> float:
        return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4
    return (lin(r), lin(g), lin(b), 1.0)


def reset_scene(res_x: int = 600, res_y: int = 330) -> bpy.types.Object:
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.engine = "BLENDER_EEVEE"
    scene.render.resolution_x = res_x
    scene.render.resolution_y = res_y
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = "PNG"
    scene.render.film_transparent = False
    scene.view_settings.view_transform = "AgX"
    try:
        scene.view_settings.look = "AgX - Medium High Contrast"
    except Exception:
        scene.view_settings.look = "None"
    scene.view_settings.exposure = 0.25
    if hasattr(scene.eevee, "taa_render_samples"):
        scene.eevee.taa_render_samples = 16
    if hasattr(scene.eevee, "use_raytracing"):
        scene.eevee.use_raytracing = True

    world = bpy.data.worlds.new("AAAStudioWorld")
    scene.world = world
    world.use_nodes = True
    bg = world.node_tree.nodes.get("Background")
    if bg:
        bg.inputs[0].default_value = (0.052, 0.060, 0.075, 1.0)
        bg.inputs[1].default_value = 0.45

    cam_data = bpy.data.cameras.new("PortraitCam")
    cam_data.type = "PERSP"
    cam_data.lens = 85.0
    cam_data.sensor_width = 36.0
    cam_data.clip_start = 0.02
    cam_data.clip_end = 25.0
    cam = bpy.data.objects.new("PortraitCam", cam_data)
    scene.collection.objects.link(cam)
    scene.camera = cam
    return cam


def add_studio_lights(target: Vector) -> None:
    specs = [
        ("Key", target + Vector((0.62, -0.95, 0.42)), 26.0, (1.0, 0.96, 0.92), 0.60),
        ("Fill", target + Vector((-0.78, -0.82, 0.14)), 10.5, (0.85, 0.92, 1.0), 1.05),
        ("Rim", target + Vector((0.05, 0.85, 0.56)), 18.0, (1.0, 0.98, 0.95), 0.72),
    ]
    for name, loc, energy, color, size in specs:
        ld = bpy.data.lights.new(name, type="AREA")
        ld.energy = energy
        ld.color = color
        ld.size = size
        lo = bpy.data.objects.new(name, ld)
        bpy.context.scene.collection.objects.link(lo)
        lo.location = loc
        lo.rotation_euler = (target - lo.location).to_track_quat("-Z", "Y").to_euler()


def _set_cam(cam: bpy.types.Object, target: Vector, dist: float, yaw_deg: float, pitch_deg: float, res_x: int, res_y: int) -> None:
    scene = bpy.context.scene
    scene.render.resolution_x = res_x
    scene.render.resolution_y = res_y
    ry = math.radians(yaw_deg)
    rx = math.radians(pitch_deg)
    ox = math.sin(ry) * math.cos(rx) * dist
    oy = -math.cos(ry) * math.cos(rx) * dist
    oz = math.sin(rx) * dist
    cam.location = target + Vector((ox, oy, oz))
    cam.rotation_euler = (target - cam.location).to_track_quat("-Z", "Y").to_euler()


def _render_to(out_png: Path) -> None:
    bpy.context.scene.render.filepath = str(out_png)
    bpy.ops.render.render(write_still=True)


def _add_normal_node(nt, normal_webp: Path, strength: float = 1.0):
    img = bpy.data.images.load(str(normal_webp), check_existing=True)
    img.colorspace_settings.name = "Non-Color"
    tex = nt.nodes.new("ShaderNodeTexImage")
    tex.image = img
    nmap = nt.nodes.new("ShaderNodeNormalMap")
    nmap.space = "TANGENT"
    nmap.inputs["Strength"].default_value = strength
    nt.links.new(tex.outputs["Color"], nmap.inputs["Color"])
    return nmap


def make_gray_normal_mat(name: str, normal_webp: Path, is_lips: bool = False) -> bpy.types.Material:
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = nt.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = (0.48, 0.47, 0.45, 1.0)
    bsdf.inputs["Roughness"].default_value = 0.56 if is_lips else 0.60
    if "Specular IOR Level" in bsdf.inputs:
        bsdf.inputs["Specular IOR Level"].default_value = 0.34
    nmap = _add_normal_node(nt, normal_webp, strength=0.95 if is_lips else 1.15)
    nt.links.new(nmap.outputs["Normal"], bsdf.inputs["Normal"])
    return mat


def make_aaa_skin_mat(
    name: str,
    base_hex: str,
    albedo_webp: Path,
    normal_webp: Path,
    orm_webp: Path,
    is_lips: bool = False,
) -> bpy.types.Material:
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = nt.nodes.get("Principled BSDF")

    base_rgba = hex_to_rgba(base_hex)
    img_alb = bpy.data.images.load(str(albedo_webp), check_existing=True)
    img_alb.colorspace_settings.name = "sRGB"
    tex_alb = nt.nodes.new("ShaderNodeTexImage")
    tex_alb.image = img_alb

    mix_alb = nt.nodes.new("ShaderNodeMix")
    mix_alb.data_type = "RGBA"
    mix_alb.inputs[6].default_value = base_rgba
    nt.links.new(tex_alb.outputs["Alpha"], mix_alb.inputs[0])
    nt.links.new(tex_alb.outputs["Color"], mix_alb.inputs[7])

    # Crevice AO from ORM R-channel multiplied gently into Base Color (deepens lid fold & nostril crease!)
    img_orm = bpy.data.images.load(str(orm_webp), check_existing=True)
    img_orm.colorspace_settings.name = "Non-Color"
    tex_orm = nt.nodes.new("ShaderNodeTexImage")
    tex_orm.image = img_orm
    sep_orm = nt.nodes.new("ShaderNodeSeparateColor")
    nt.links.new(tex_orm.outputs["Color"], sep_orm.inputs["Color"])

    mix_ao = nt.nodes.new("ShaderNodeMix")
    mix_ao.data_type = "RGBA"
    mix_ao.blend_type = "MULTIPLY"
    mix_ao.inputs[0].default_value = 0.55 if is_lips else 0.70
    nt.links.new(mix_alb.outputs[2], mix_ao.inputs[6])
    nt.links.new(sep_orm.outputs["Red"], mix_ao.inputs[7])
    nt.links.new(mix_ao.outputs[2], bsdf.inputs["Base Color"])

    # ORM G-channel roughness (scaled slightly silkier on lips)
    mr_rgh = nt.nodes.new("ShaderNodeMapRange")
    mr_rgh.inputs["From Min"].default_value = 0.0
    mr_rgh.inputs["From Max"].default_value = 1.0
    mr_rgh.inputs["To Min"].default_value = 0.34 if is_lips else 0.38
    mr_rgh.inputs["To Max"].default_value = 0.58 if is_lips else 0.72
    nt.links.new(sep_orm.outputs["Green"], mr_rgh.inputs["Value"])
    nt.links.new(mr_rgh.outputs["Result"], bsdf.inputs["Roughness"])

    # Tangent-space 2K Normal Map
    nmap = _add_normal_node(nt, normal_webp, strength=0.90 if is_lips else 1.05)
    nt.links.new(nmap.outputs["Normal"], bsdf.inputs["Normal"])

    # Calibrated SSS skin response & subtle dual-lobe specular/coat
    if "Specular IOR Level" in bsdf.inputs:
        bsdf.inputs["Specular IOR Level"].default_value = 0.55 if is_lips else 0.45
    if "Subsurface Weight" in bsdf.inputs:
        bsdf.inputs["Subsurface Weight"].default_value = 0.20 if is_lips else 0.22
    if "Subsurface Scale" in bsdf.inputs:
        bsdf.inputs["Subsurface Scale"].default_value = 0.006
    if "Subsurface Radius" in bsdf.inputs:
        bsdf.inputs["Subsurface Radius"].default_value = (1.0, 0.38, 0.22)
    if "Coat Weight" in bsdf.inputs:
        bsdf.inputs["Coat Weight"].default_value = 0.14 if is_lips else 0.03
    if "Coat Roughness" in bsdf.inputs:
        bsdf.inputs["Coat Roughness"].default_value = 0.32 if is_lips else 0.52
    return mat


def make_aaa_eye_mat(name: str, eye_png: Path, eye_center_world: Vector, radius: float = 0.0125) -> bpy.types.Material:
    """
    Map pre-generated 512px AAA eye PNG (warm sclera + radial iris + limbal ring + upper-lid AO shadow)
    directly onto the front hemisphere (-Y in Blender) relative to the exact eyeball center!
    """
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.inputs["Roughness"].default_value = 0.08
    if "Specular IOR Level" in bsdf.inputs:
        bsdf.inputs["Specular IOR Level"].default_value = 0.85
    if "Coat Weight" in bsdf.inputs:
        bsdf.inputs["Coat Weight"].default_value = 1.0
    if "Coat Roughness" in bsdf.inputs:
        bsdf.inputs["Coat Roughness"].default_value = 0.03

    geom = nt.nodes.new("ShaderNodeNewGeometry")
    sub = nt.nodes.new("ShaderNodeVectorMath")
    sub.operation = "SUBTRACT"
    sub.inputs[1].default_value = (eye_center_world.x, eye_center_world.y, eye_center_world.z)
    nt.links.new(geom.outputs["Position"], sub.inputs[0])

    sep = nt.nodes.new("ShaderNodeSeparateXYZ")
    nt.links.new(sub.outputs["Vector"], sep.inputs["Vector"])

    # Map local X -> U [0..1] and local Z -> V [0..1] (centered at 0.5, 0.5)
    mr_u = nt.nodes.new("ShaderNodeMapRange")
    mr_u.inputs["From Min"].default_value = -radius * 1.12
    mr_u.inputs["From Max"].default_value = radius * 1.12
    mr_u.inputs["To Min"].default_value = 0.0
    mr_u.inputs["To Max"].default_value = 1.0
    nt.links.new(sep.outputs["X"], mr_u.inputs["Value"])

    mr_v = nt.nodes.new("ShaderNodeMapRange")
    mr_v.inputs["From Min"].default_value = -radius * 1.12
    mr_v.inputs["From Max"].default_value = radius * 1.12
    mr_v.inputs["To Min"].default_value = 0.0
    mr_v.inputs["To Max"].default_value = 1.0
    nt.links.new(sep.outputs["Z"], mr_v.inputs["Value"])

    comb = nt.nodes.new("ShaderNodeCombineXYZ")
    nt.links.new(mr_u.outputs["Result"], comb.inputs["X"])
    nt.links.new(mr_v.outputs["Result"], comb.inputs["Y"])

    img = bpy.data.images.load(str(eye_png), check_existing=True)
    img.colorspace_settings.name = "sRGB"
    tex = nt.nodes.new("ShaderNodeTexImage")
    tex.image = img
    tex.extension = "EXTEND"
    nt.links.new(comb.outputs["Vector"], tex.inputs["Vector"])
    nt.links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
    return mat


def make_soft_lash_mat(name: str, hex_str: str = "#2B1E18") -> bpy.types.Material:
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = hex_to_rgba(hex_str)
    bsdf.inputs["Roughness"].default_value = 0.68
    return mat


def apply_morphs_and_residual(
    obj: bpy.types.Object,
    species: Optional[str],
    face_dict: dict,
    tuples: list,
    extra_arkit: Optional[dict] = None,
) -> None:
    if not obj.data.shape_keys:
        return
    kbs = obj.data.shape_keys.key_blocks
    for kb in kbs:
        kb.value = 0.0
    if species and species in kbs:
        kbs[species].value = 1.0
    for fk, fv in face_dict.items():
        kn = f"sd_face_{fk}" if fv >= 0 else f"sd_face_{fk}_neg"
        if kn in kbs:
            kbs[kn].value = abs(float(fv))
    if tuples:
        kb_res = kbs.get("CC14_Res") or obj.shape_key_add(name="CC14_Res", from_mix=False)
        basis = kbs[0]
        for i in range(0, len(tuples), 4):
            vi = int(tuples[i])
            if 0 <= vi < len(kb_res.data):
                kb_res.data[vi].co = basis.data[vi].co + Vector((float(tuples[i + 1]), -float(tuples[i + 3]), float(tuples[i + 2])))
        kb_res.value = 1.0
    if extra_arkit:
        for ak, av in extra_arkit.items():
            if ak in kbs:
                kbs[ak].value = float(av)


def load_aligned_bust(hero_key: str, align_meta: dict) -> List[bpy.types.Object]:
    bust_path = BUST_DIR / f"{hero_key}-head-bust-meshy75.glb"
    before = set(bpy.context.scene.objects)
    bpy.ops.import_scene.gltf(filepath=str(bust_path))
    objs = [o for o in bpy.context.scene.objects if o not in before and o.type == "MESH"]

    s = float(align_meta["scale"])
    rg = np.array(align_meta["rmat"], dtype=np.float64)
    tg = np.array(align_meta["trans"], dtype=np.float64)
    r_bl = C_GLTF_TO_BL @ rg @ C_GLTF_TO_BL.T
    t_bl = C_GLTF_TO_BL @ tg
    m_align = Matrix.Identity(4)
    for r in range(3):
        for c in range(3):
            m_align[r][c] = float(s * r_bl[r, c])
        m_align[r][3] = float(t_bl[r])

    for o in objs:
        o.matrix_world = m_align @ o.matrix_world
        for poly in o.data.polygons:
            poly.use_smooth = True
        # Tone down plastic sheen on Meshy bust slightly so studio light comparison is fair
        for mat in o.data.materials:
            if mat and mat.use_nodes:
                bsdf = mat.node_tree.nodes.get("Principled BSDF")
                if bsdf and "Specular IOR Level" in bsdf.inputs:
                    bsdf.inputs["Specular IOR Level"].default_value = 0.42
    bpy.context.view_layer.update()
    return objs


def load_master_hero(hero_key: str, payload: dict, mode: str, extra_arkit: Optional[dict] = None) -> Tuple[List[bpy.types.Object], Vector, Vector]:
    meta = HERO_META[hero_key]
    slug = meta["slug"]
    vrm_path = SPECIES_DIR / f"sagatree-master-{meta['variant']}-v1.vrm"
    before = set(bpy.context.scene.objects)
    bpy.ops.import_scene.gltf(filepath=str(vrm_path))

    body_unified = next(
        o for o in bpy.context.scene.objects
        if o not in before and o.type == "MESH" and o.name.startswith("Body_Base") and len(o.data.materials) > 1
    )
    bpy.ops.object.select_all(action="DESELECT")
    body_unified.select_set(True)
    bpy.context.view_layer.objects.active = body_unified
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.mesh.separate(type="MATERIAL")
    bpy.ops.object.mode_set(mode="OBJECT")

    alb_p = HERO_FACES_DIR / f"{slug}-face-albedo.webp"
    nrm_p = HERO_FACES_DIR / f"{slug}-face-normal.webp"
    orm_p = HERO_FACES_DIR / f"{slug}-face-roughness.webp"
    eye_png = EYE_TEX_DIR / f"{hero_key}-eye.png"

    mat_skin = make_gray_normal_mat(f"{hero_key}_GraySkin", nrm_p, False) if mode == "gray" else make_aaa_skin_mat(f"{hero_key}_AaaSkin", meta["skin_hex"], alb_p, nrm_p, orm_p, False)
    mat_lips = make_gray_normal_mat(f"{hero_key}_GrayLips", nrm_p, True) if mode == "gray" else make_aaa_skin_mat(f"{hero_key}_AaaLips", meta["skin_hex"], alb_p, nrm_p, orm_p, True)
    mat_clay_eye = make_gray_normal_mat(f"{hero_key}_GrayEye", nrm_p, False)
    mat_lash = make_soft_lash_mat(f"{hero_key}_Lash", "#4B3528" if hero_key == "oren" else "#5F4232")

    created = [o for o in bpy.context.scene.objects if o not in before]
    arm_obj = next((o for o in created if o.type == "ARMATURE"), None)
    skin_obj = None
    eye_objs: List[bpy.types.Object] = []
    comp = payload.get("companionDeltas", {})
    face_dict = payload.get("solvedFaceMorphs", {})

    for o in created:
        if o.type != "MESH":
            continue
        mname = (o.data.materials[0].name if o.data.materials else "").lower()
        oname = o.name.lower()
        if "underwear" in oname or "orc_tusks" in oname or "icokugel" in oname:
            o.hide_render = True
            o.hide_viewport = True
            continue
        for poly in o.data.polygons:
            poly.use_smooth = True

        if "skin" in mname:
            apply_morphs_and_residual(o, meta["species"], face_dict, payload.get("deltas", []), extra_arkit)
            o.data.materials.clear()
            o.data.materials.append(mat_skin)
            skin_obj = o
        elif "lips" in mname:
            apply_morphs_and_residual(o, meta["species"], face_dict, comp.get("lips", []), extra_arkit)
            o.data.materials.clear()
            o.data.materials.append(mat_lips)
        elif "eyelash" in mname:
            apply_morphs_and_residual(o, meta["species"], face_dict, comp.get("eyelashes", []), extra_arkit)
            if mode == "gray":
                o.hide_render = True
            else:
                o.data.materials.clear()
                o.data.materials.append(mat_lash)
        elif "teeth" in mname:
            apply_morphs_and_residual(o, meta["species"], face_dict, comp.get("teeth", []), extra_arkit)
        elif "tongue" in mname:
            apply_morphs_and_residual(o, meta["species"], face_dict, comp.get("tongue", []), extra_arkit)
        elif "eye_left" in mname or "eye_right" in mname:
            apply_morphs_and_residual(o, meta["species"], face_dict, [], extra_arkit)
            eye_objs.append(o)

    bpy.context.view_layer.update()
    deps = bpy.context.evaluated_depsgraph_get()

    # Bind AAA eye shader centered on each evaluated eyeball world center
    for eo in eye_objs:
        ev = eo.evaluated_get(deps)
        pts = np.array([ev.matrix_world @ v.co for v in ev.data.vertices], dtype=np.float32)
        ec = Vector(pts.mean(axis=0).tolist())
        rad = float(0.5 * (pts[:, 0].max() - pts[:, 0].min()))
        eo.data.materials.clear()
        if mode == "gray":
            eo.data.materials.append(mat_clay_eye)
        else:
            eo.data.materials.append(make_aaa_eye_mat(f"{hero_key}_{eo.name}_Eye", eye_png, ec, max(0.011, rad)))

    # Mount unpacked 3D hair GLB in FULL mode ONLY (NO black 3D brow bars — natural 2K baked brows shine!)
    if mode == "full" and meta["hair_glb"].exists():
        hb = set(bpy.context.scene.objects)
        bpy.ops.import_scene.gltf(filepath=str(meta["hair_glb"]))
        hair_objs = [o for o in bpy.context.scene.objects if o not in hb and o.type == "MESH"]
        for ho in hair_objs:
            if ho.data.shape_keys:
                apply_morphs_and_residual(ho, meta["species"], face_dict, [], None)
            for poly in ho.data.polygons:
                poly.use_smooth = True
            for mat in ho.data.materials:
                if mat and mat.use_nodes:
                    bsdf = mat.node_tree.nodes.get("Principled BSDF")
                    if bsdf:
                        bsdf.inputs["Roughness"].default_value = 0.72
                        if "Specular IOR Level" in bsdf.inputs:
                            bsdf.inputs["Specular IOR Level"].default_value = 0.28
        # Transfer hair parent/armature binding to match head bone height if needed
        if arm_obj:
            for ho in hair_objs:
                ho.parent = arm_obj
                for mod in ho.modifiers:
                    if mod.type == "ARMATURE":
                        mod.object = arm_obj
        created.extend(hair_objs)

    bpy.context.view_layer.update()
    # Compute consistent portrait framing center from align metadata
    align_meta = json.loads((WORK_DIR / f"{hero_key}-align.json").read_text("utf-8"))
    eye_y_gl = float(align_meta["eyeY"])
    eye_z_gl = float(align_meta["eyeZ"])
    chin_y_gl = float(align_meta["chinY"])
    fhead_y_gl = float(align_meta["foreheadY"])
    # glTF (0, y, z) -> Blender (0, -z, y)
    head_target = Vector((0.0, -(eye_z_gl - 0.030), 0.5 * (chin_y_gl + fhead_y_gl) + 0.018))
    macro_target = Vector((0.0, -(eye_z_gl + 0.005), 0.5 * (chin_y_gl + eye_y_gl) + 0.012))
    return created, head_target, macro_target


def render_hero(hero_key: str) -> None:
    meta = HERO_META[hero_key]
    slug = meta["slug"]
    payload = json.loads((HERO_FACES_DIR / f"{slug}-face-delta.json").read_text("utf-8"))
    align_meta = json.loads((WORK_DIR / f"{hero_key}-align.json").read_text("utf-8"))
    eye_y_gl = float(align_meta["eyeY"])
    eye_z_gl = float(align_meta["eyeZ"])
    chin_y_gl = float(align_meta["chinY"])
    fhead_y_gl = float(align_meta["foreheadY"])
    head_target = Vector((0.0, -(eye_z_gl - 0.030), 0.5 * (chin_y_gl + fhead_y_gl) + 0.022))
    macro_target = Vector((0.0, -(eye_z_gl + 0.005), 0.5 * (chin_y_gl + eye_y_gl) + 0.015))

    # 1. Col 1: Meshy Bust Original (A)
    cam = reset_scene(600, 330)
    add_studio_lights(head_target)
    load_aligned_bust(hero_key, align_meta)
    _set_cam(cam, head_target, 0.88, 0.0, 2.0, 600, 330)
    _render_to(FRAMES_DIR / f"{hero_key}_a_front.png")
    _set_cam(cam, head_target, 0.88, 42.0, 3.0, 600, 330)
    _render_to(FRAMES_DIR / f"{hero_key}_a_34.png")
    _set_cam(cam, macro_target, 0.48, 0.0, 1.0, 600, 330)
    _render_to(FRAMES_DIR / f"{hero_key}_a_macro.png")

    # 2. Col 2: SagaTree Master AAA — Gray Clay + 2K Normal Map
    cam = reset_scene(600, 330)
    add_studio_lights(head_target)
    load_master_hero(hero_key, payload, mode="gray")
    _set_cam(cam, head_target, 0.88, 0.0, 2.0, 600, 330)
    _render_to(FRAMES_DIR / f"{hero_key}_gray_front.png")
    _set_cam(cam, head_target, 0.88, 42.0, 3.0, 600, 330)
    _render_to(FRAMES_DIR / f"{hero_key}_gray_34.png")

    # 3. Col 3: SagaTree Master AAA — FULL (+ Macro + 3 LiveAct expressions!)
    cam = reset_scene(600, 330)
    add_studio_lights(head_target)
    load_master_hero(hero_key, payload, mode="full")
    _set_cam(cam, head_target, 0.88, 0.0, 2.0, 600, 330)
    _render_to(FRAMES_DIR / f"{hero_key}_full_front.png")
    _set_cam(cam, head_target, 0.88, 42.0, 3.0, 600, 330)
    _render_to(FRAMES_DIR / f"{hero_key}_full_34.png")
    _set_cam(cam, macro_target, 0.48, 0.0, 1.0, 600, 330)
    _render_to(FRAMES_DIR / f"{hero_key}_full_macro.png")

    # Footer LiveAct ARKit expression proof (eyeBlink=1.0, jawOpen=0.7, mouthSmile=0.8)
    for tag, ex in (
        ("blink", {"eyeBlinkLeft": 1.0, "eyeBlinkRight": 1.0}),
        ("jaw", {"jawOpen": 0.70}),
        ("smile", {"mouthSmileLeft": 0.80, "mouthSmileRight": 0.80}),
    ):
        cam = reset_scene(400, 220)
        add_studio_lights(head_target)
        load_master_hero(hero_key, payload, mode="full", extra_arkit=ex)
        _set_cam(cam, head_target - Vector((0.0, 0.0, 0.012)), 0.88, 10.0, 2.0, 400, 220)
        _render_to(FRAMES_DIR / f"{hero_key}_arkit_{tag}.png")

    print(f"DONE RENDERING {hero_key} AAA PILOT FRAMES")


def main() -> None:
    FRAMES_DIR.mkdir(parents=True, exist_ok=True)
    for hk in ("oren", "mira"):
        render_hero(hk)


if __name__ == "__main__":
    main()
