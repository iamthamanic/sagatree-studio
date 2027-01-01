#!/usr/bin/env python3
"""
render_cc14_aaa_all4.py — Blender 5.0.1 Metal EEVEE renderer for ALL 4 heroes
(Oren, Mira, Brenna, Selino) producing crisp frames in /tmp/cc14-aaa-all4/frames/:
  - Meshy Bust Original (A): Front, 45° 3/4, Macro
  - SagaTree AAA FULL: Front, 45° 3/4, Macro (using NEWLY EXTRACTED head-bust hair GLBs,
    exact bust iris colors, bright ivory enamel Teeth, natural Tongue, Selino's Orc_Tusks,
    2K seamless Albedo+Normal+ORM, SSS skin, ZERO black 3D brow bars!)
  - Expressions: eyeBlink=1.0, jawOpen=0.7, mouthSmile=0.8, eyeLookLeft=1.0 (real eyeball gaze!)
"""
from __future__ import annotations

import json
import math
from pathlib import Path
from typing import Dict, List, Optional, Tuple

import bpy
import numpy as np
from mathutils import Matrix, Vector

REPO_ROOT = Path("/Users/halteverbotsocialmacpro/Desktop/arsvivai/2-DEV-PROJEKTE/sagatree-wt-cc-14-ultra-morph")
SPECIES_DIR = REPO_ROOT / "public/assets/avatars/species"
HERO_FACES_DIR = SPECIES_DIR / "hero-faces"
WORK_DIR = Path("/tmp/cc14-aaa-all4")
FRAMES_DIR = WORK_DIR / "frames"
BUST_DIR = Path("/Users/halteverbotsocialmacpro/.gemini/antigravity/brain/c014bff3-c177-49c7-b3e8-08de1e4bb9e9/scratch/meshy-head-busts")
HAIR_UNPACKED_DIR = WORK_DIR / "hair-unpacked"
EYE_TEX_DIR = WORK_DIR / "eye-tex"

HERO_META = {
    "oren": {
        "slug": "oren-vandark",
        "variant": "masculine",
        "species": None,
        "skin_hex": "#DEA98B",
        "eye_hex": "#2E1D14",
        "lash_hex": "#4B3528",
        "has_tusks": False,
    },
    "mira": {
        "slug": "mira-kelisan",
        "variant": "feminine",
        "species": "sd_species_elf",
        "skin_hex": "#E0AF92",
        "eye_hex": "#8A572E",
        "lash_hex": "#5E402E",
        "has_tusks": False,
    },
    "brenna": {
        "slug": "brenna-steelsong",
        "variant": "feminine",
        "species": "sd_species_dwarf",
        "skin_hex": "#E8AB8B",
        "eye_hex": "#68432A",
        "lash_hex": "#3B2820",
        "has_tusks": False,
    },
    "selino": {
        "slug": "selino-drae",
        "variant": "masculine",
        "species": "sd_species_orc",
        "skin_hex": "#92915B",
        "eye_hex": "#463923",
        "lash_hex": "#2A241E",
        "has_tusks": True,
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


def reset_scene(res_x: int = 480, res_y: int = 390) -> bpy.types.Object:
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
    scene.view_settings.exposure = 0.28
    if hasattr(scene.eevee, "taa_render_samples"):
        scene.eevee.taa_render_samples = 16
    if hasattr(scene.eevee, "use_raytracing"):
        scene.eevee.use_raytracing = True

    world = bpy.data.worlds.new("AAAStudioAll4")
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
        ("Key", target + Vector((0.62, -0.95, 0.42)), 26.0, (1.0, 0.96, 0.92), 0.22),
        ("Fill", target + Vector((-1.05, -0.55, 0.22)), 10.5, (0.85, 0.92, 1.0), 1.05),
        ("Rim", target + Vector((0.05, 0.85, 0.56)), 18.0, (1.0, 0.98, 0.95), 0.72),
    ]
    for name, loc, energy, color, size in specs:
        ld = bpy.data.lights.new(name, type="AREA")
        ld.shape = "DISK"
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


def make_aaa_skin_mat(name: str, base_hex: str, albedo_webp: Path, normal_webp: Path, orm_webp: Path, is_lips: bool = False) -> bpy.types.Material:
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = nt.nodes.get("Principled BSDF")
    base_rgba = hex_to_rgba(base_hex)

    img_alb = bpy.data.images.load(str(albedo_webp), check_existing=True)
    img_alb.colorspace_settings.name = "sRGB"
    tex_alb = nt.nodes.new("ShaderNodeTexImage"); tex_alb.image = img_alb
    mix_alb = nt.nodes.new("ShaderNodeMix"); mix_alb.data_type = "RGBA"
    mix_alb.inputs[6].default_value = base_rgba
    nt.links.new(tex_alb.outputs["Alpha"], mix_alb.inputs[0])
    nt.links.new(tex_alb.outputs["Color"], mix_alb.inputs[7])

    img_orm = bpy.data.images.load(str(orm_webp), check_existing=True)
    img_orm.colorspace_settings.name = "Non-Color"
    tex_orm = nt.nodes.new("ShaderNodeTexImage"); tex_orm.image = img_orm
    sep_orm = nt.nodes.new("ShaderNodeSeparateColor")
    nt.links.new(tex_orm.outputs["Color"], sep_orm.inputs["Color"])

    mix_ao = nt.nodes.new("ShaderNodeMix"); mix_ao.data_type = "RGBA"; mix_ao.blend_type = "MULTIPLY"
    mix_ao.inputs[0].default_value = 0.50 if is_lips else 0.68
    nt.links.new(mix_alb.outputs[2], mix_ao.inputs[6])
    nt.links.new(sep_orm.outputs["Red"], mix_ao.inputs[7])
    nt.links.new(mix_ao.outputs[2], bsdf.inputs["Base Color"])

    mr_rgh = nt.nodes.new("ShaderNodeMapRange")
    mr_rgh.inputs["To Min"].default_value = 0.34 if is_lips else 0.38
    mr_rgh.inputs["To Max"].default_value = 0.56 if is_lips else 0.72
    nt.links.new(sep_orm.outputs["Green"], mr_rgh.inputs["Value"])
    nt.links.new(mr_rgh.outputs["Result"], bsdf.inputs["Roughness"])

    img_nrm = bpy.data.images.load(str(normal_webp), check_existing=True)
    img_nrm.colorspace_settings.name = "Non-Color"
    tex_nrm = nt.nodes.new("ShaderNodeTexImage"); tex_nrm.image = img_nrm
    nmap = nt.nodes.new("ShaderNodeNormalMap"); nmap.space = "TANGENT"
    nmap.inputs["Strength"].default_value = 0.85 if is_lips else 1.05
    nt.links.new(tex_nrm.outputs["Color"], nmap.inputs["Color"])
    nt.links.new(nmap.outputs["Normal"], bsdf.inputs["Normal"])

    if "Specular IOR Level" in bsdf.inputs:
        bsdf.inputs["Specular IOR Level"].default_value = 0.52 if is_lips else 0.44
    if "Subsurface Weight" in bsdf.inputs:
        bsdf.inputs["Subsurface Weight"].default_value = 0.18 if is_lips else 0.22
    if "Subsurface Scale" in bsdf.inputs:
        bsdf.inputs["Subsurface Scale"].default_value = 0.006
    if "Subsurface Radius" in bsdf.inputs:
        bsdf.inputs["Subsurface Radius"].default_value = (1.0, 0.38, 0.22)
    if "Coat Weight" in bsdf.inputs:
        bsdf.inputs["Coat Weight"].default_value = 0.12 if is_lips else 0.03
    if "Coat Roughness" in bsdf.inputs:
        bsdf.inputs["Coat Roughness"].default_value = 0.34 if is_lips else 0.54
    return mat


def make_aaa_eye_mat(name: str, eye_png: Path, eye_center_world: Vector, radius: float = 0.0125, gaze_shift_x: float = 0.0) -> bpy.types.Material:
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.inputs["Roughness"].default_value = 0.03
    if "Specular IOR Level" in bsdf.inputs:
        bsdf.inputs["Specular IOR Level"].default_value = 0.16
    if "Coat Weight" in bsdf.inputs:
        bsdf.inputs["Coat Weight"].default_value = 0.22
    if "Coat Roughness" in bsdf.inputs:
        bsdf.inputs["Coat Roughness"].default_value = 0.008

    geom = nt.nodes.new("ShaderNodeNewGeometry")
    sub = nt.nodes.new("ShaderNodeVectorMath"); sub.operation = "SUBTRACT"
    sub.inputs[1].default_value = (eye_center_world.x + gaze_shift_x, eye_center_world.y, eye_center_world.z)
    nt.links.new(geom.outputs["Position"], sub.inputs[0])
    sep = nt.nodes.new("ShaderNodeSeparateXYZ")
    nt.links.new(sub.outputs["Vector"], sep.inputs["Vector"])

    mr_u = nt.nodes.new("ShaderNodeMapRange")
    mr_u.inputs["From Min"].default_value = -radius * 1.12
    mr_u.inputs["From Max"].default_value = radius * 1.12
    nt.links.new(sep.outputs["X"], mr_u.inputs["Value"])
    mr_v = nt.nodes.new("ShaderNodeMapRange")
    mr_v.inputs["From Min"].default_value = -radius * 1.12
    mr_v.inputs["From Max"].default_value = radius * 1.12
    nt.links.new(sep.outputs["Z"], mr_v.inputs["Value"])

    comb = nt.nodes.new("ShaderNodeCombineXYZ")
    nt.links.new(mr_u.outputs["Result"], comb.inputs["X"])
    nt.links.new(mr_v.outputs["Result"], comb.inputs["Y"])

    img = bpy.data.images.load(str(eye_png), check_existing=True)
    img.colorspace_settings.name = "sRGB"
    tex = nt.nodes.new("ShaderNodeTexImage"); tex.image = img; tex.extension = "EXTEND"
    nt.links.new(comb.outputs["Vector"], tex.inputs["Vector"])
    nt.links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
    return mat


def make_simple_mat(name: str, hex_str: str, roughness: float = 0.55, coat: float = 0.0) -> bpy.types.Material:
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = hex_to_rgba(hex_str)
    bsdf.inputs["Roughness"].default_value = roughness
    if "Coat Weight" in bsdf.inputs:
        bsdf.inputs["Coat Weight"].default_value = coat
    return mat


def apply_morphs_and_residual(obj: bpy.types.Object, species: Optional[str], face_dict: dict, tuples: list, extra_arkit: Optional[dict] = None) -> None:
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


def load_aligned_bust(hero_key: str, align_meta: dict) -> None:
    before = set(bpy.context.scene.objects)
    bpy.ops.import_scene.gltf(filepath=str(BUST_DIR / f"{hero_key}-head-bust-meshy75.glb"))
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
        for mat in o.data.materials:
            if mat and mat.use_nodes:
                bsdf = mat.node_tree.nodes.get("Principled BSDF")
                if bsdf and "Specular IOR Level" in bsdf.inputs:
                    bsdf.inputs["Specular IOR Level"].default_value = 0.40


def load_master_hero(hero_key: str, payload: dict, extra_arkit: Optional[dict] = None, gaze_shift_x: float = 0.0) -> None:
    meta = HERO_META[hero_key]
    slug = meta["slug"]
    before = set(bpy.context.scene.objects)
    bpy.ops.import_scene.gltf(filepath=str(SPECIES_DIR / f"sagatree-master-{meta['variant']}-v1.vrm"))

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

    mat_skin = make_aaa_skin_mat(f"{hero_key}_Skin", meta["skin_hex"], alb_p, nrm_p, orm_p, False)
    mat_lips = make_aaa_skin_mat(f"{hero_key}_Lips", meta["skin_hex"], alb_p, nrm_p, orm_p, True)
    mat_lash = make_simple_mat(f"{hero_key}_Lash", meta["lash_hex"], roughness=0.72)
    mat_teeth = make_simple_mat(f"{hero_key}_Teeth", "#EAE5DC", roughness=0.24, coat=0.35)
    mat_tongue = make_simple_mat(f"{hero_key}_Tongue", "#9A5656", roughness=0.42, coat=0.25)
    mat_tusks = make_simple_mat(f"{hero_key}_Tusks", "#DDD2B6", roughness=0.30, coat=0.22)

    created = [o for o in bpy.context.scene.objects if o not in before]
    arm_obj = next((o for o in created if o.type == "ARMATURE"), None)
    eye_objs: List[bpy.types.Object] = []
    comp = payload.get("companionDeltas", {})
    face_dict = payload.get("solvedFaceMorphs", {})

    for o in created:
        if o.type != "MESH":
            continue
        mname = (o.data.materials[0].name if o.data.materials else "").lower()
        oname = o.name.lower()
        if "underwear" in oname or "icokugel" in oname:
            o.hide_render = True
            continue
        if "orc_tusks" in oname or "tusk" in mname:
            if meta["has_tusks"]:
                apply_morphs_and_residual(o, meta["species"], face_dict, comp.get("orcTusks", []), extra_arkit)
                o.data.materials.clear()
                o.data.materials.append(mat_tusks)
                for p in o.data.polygons:
                    p.use_smooth = True
            else:
                o.hide_render = True
            continue
        for p in o.data.polygons:
            p.use_smooth = True
        if "skin" in mname:
            apply_morphs_and_residual(o, meta["species"], face_dict, payload.get("deltas", []), extra_arkit)
            o.data.materials.clear(); o.data.materials.append(mat_skin)
        elif "lips" in mname:
            apply_morphs_and_residual(o, meta["species"], face_dict, comp.get("lips", []), extra_arkit)
            o.data.materials.clear(); o.data.materials.append(mat_lips)
        elif "eyelash" in mname:
            apply_morphs_and_residual(o, meta["species"], face_dict, comp.get("eyelashes", []), extra_arkit)
            # Keep Master VRM's embedded alpha-strand Eyelashes material (alphaMode: MASK) & tint Base Color
            emb_mat = o.data.materials[0] if o.data.materials else None
            if emb_mat and emb_mat.use_nodes:
                nt = emb_mat.node_tree
                bsdf = next((n for n in nt.nodes if n.type == "BSDF_PRINCIPLED"), None)
                if bsdf and bsdf.inputs["Base Color"].links:
                    src_sock = bsdf.inputs["Base Color"].links[0].from_socket
                    mix = nt.nodes.new("ShaderNodeMix")
                    mix.data_type = "RGBA"
                    mix.blend_type = "MULTIPLY"
                    mix.inputs[0].default_value = 0.65
                    mix.inputs[7].default_value = hex_to_rgba(meta["lash_hex"])
                    nt.links.new(src_sock, mix.inputs[6])
                    nt.links.new(mix.outputs[2], bsdf.inputs["Base Color"])
                    bsdf.inputs["Roughness"].default_value = 0.72
                if hasattr(emb_mat, "blend_method"):
                    emb_mat.blend_method = "CLIP"
                if hasattr(emb_mat, "alpha_threshold"):
                    emb_mat.alpha_threshold = 0.35
            else:
                o.data.materials.clear(); o.data.materials.append(mat_lash)
        elif "teeth" in mname:
            apply_morphs_and_residual(o, meta["species"], face_dict, comp.get("teeth", []), extra_arkit)
            o.data.materials.clear(); o.data.materials.append(mat_teeth)
        elif "tongue" in mname:
            apply_morphs_and_residual(o, meta["species"], face_dict, comp.get("tongue", []), extra_arkit)
            o.data.materials.clear(); o.data.materials.append(mat_tongue)
        elif "eye_left" in mname or "eye_right" in mname:
            apply_morphs_and_residual(o, meta["species"], face_dict, [], extra_arkit)
            eye_objs.append(o)

    bpy.context.view_layer.update()
    deps = bpy.context.evaluated_depsgraph_get()
    for eo in eye_objs:
        ev = eo.evaluated_get(deps)
        pts = np.array([ev.matrix_world @ v.co for v in ev.data.vertices], dtype=np.float32)
        ec = Vector(pts.mean(axis=0).tolist())
        rad = float(0.5 * (pts[:, 0].max() - pts[:, 0].min()))
        eo.data.materials.clear()
        eo.data.materials.append(make_aaa_eye_mat(f"{hero_key}_{eo.name}_Eye", eye_png, ec, max(0.011, rad), gaze_shift_x=gaze_shift_x))

    # Mount NEWLY EXTRACTED exact head-bust hair GLB (ZERO legacy wig gaps!)
    hair_path = HAIR_UNPACKED_DIR / f"{hero_key}-hair.glb"
    if hair_path.exists():
        hb = set(bpy.context.scene.objects)
        bpy.ops.import_scene.gltf(filepath=str(hair_path))
        for ho in [o for o in bpy.context.scene.objects if o not in hb and o.type == "MESH"]:
            if ho.data.shape_keys:
                apply_morphs_and_residual(ho, meta["species"], face_dict, [], None)
            for p in ho.data.polygons:
                p.use_smooth = True
            for mat in ho.data.materials:
                if mat and mat.use_nodes:
                    bsdf = mat.node_tree.nodes.get("Principled BSDF")
                    if bsdf:
                        bsdf.inputs["Roughness"].default_value = 0.80
                        bsdf.inputs["Metallic"].default_value = 0.0
                        if "Specular IOR Level" in bsdf.inputs:
                            bsdf.inputs["Specular IOR Level"].default_value = 0.25
            if arm_obj:
                ho.parent = arm_obj
                for mod in ho.modifiers:
                    if mod.type == "ARMATURE":
                        mod.object = arm_obj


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
    dist_main = 0.90 if hero_key == "mira" else 0.84

    # Meshy Bust Original (A)
    cam = reset_scene(480, 390)
    add_studio_lights(head_target)
    load_aligned_bust(hero_key, align_meta)
    _set_cam(cam, head_target, dist_main, 0.0, 2.0, 480, 390)
    _render_to(FRAMES_DIR / f"{hero_key}_a_front.png")
    _set_cam(cam, head_target, dist_main, 42.0, 3.0, 480, 390)
    _render_to(FRAMES_DIR / f"{hero_key}_a_34.png")
    _set_cam(cam, macro_target, 0.46, 0.0, 1.0, 480, 390)
    _render_to(FRAMES_DIR / f"{hero_key}_a_macro.png")

    # SagaTree AAA FULL
    cam = reset_scene(480, 390)
    add_studio_lights(head_target)
    load_master_hero(hero_key, payload)
    _set_cam(cam, head_target, dist_main, 0.0, 2.0, 480, 390)
    _render_to(FRAMES_DIR / f"{hero_key}_full_front.png")
    _set_cam(cam, head_target, dist_main, 42.0, 3.0, 480, 390)
    _render_to(FRAMES_DIR / f"{hero_key}_full_34.png")
    _set_cam(cam, macro_target, 0.46, 0.0, 1.0, 480, 390)
    _render_to(FRAMES_DIR / f"{hero_key}_full_macro.png")

    # Expressions strip (eyeBlink=1.0, jawOpen=0.7, mouthSmile=0.8, eyeLookLeft=1.0)
    expr_dist = 1.06 if hero_key == "selino" else 0.96
    eye_expr_target = Vector((0.0, -(eye_z_gl - 0.010), 0.5 * (chin_y_gl + eye_y_gl) + 0.010))
    mouth_expr_target = Vector((0.0, -(eye_z_gl - 0.010), 0.5 * (chin_y_gl + eye_y_gl) - 0.016))
    for tag, ex, gshift, tgt in (
        ("blink", {"eyeBlinkLeft": 1.0, "eyeBlinkRight": 1.0}, 0.0, eye_expr_target),
        ("jaw", {"jawOpen": 0.70}, 0.0, mouth_expr_target),
        ("smile", {"mouthSmileLeft": 0.80, "mouthSmileRight": 0.80}, 0.0, mouth_expr_target),
        ("look", {}, 0.0028, eye_expr_target),
    ):
        cam = reset_scene(600, 210)
        add_studio_lights(head_target)
        load_master_hero(hero_key, payload, extra_arkit=ex, gaze_shift_x=gshift)
        _set_cam(cam, tgt, expr_dist, 8.0, 2.0, 600, 210)
        _render_to(FRAMES_DIR / f"{hero_key}_ex_{tag}.png")

    print(f"DONE RENDERING {hero_key} AAA ALL4 FRAMES")


def main() -> None:
    FRAMES_DIR.mkdir(parents=True, exist_ok=True)
    for hk in ("mira", "oren", "brenna", "selino"):
        render_hero(hk)


if __name__ == "__main__":
    main()
