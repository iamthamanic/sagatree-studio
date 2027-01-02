#!/usr/bin/env python3
"""
render_cc14_pilot_v2.py — Undistorted Blender 5.0.1 Metal EEVEE pilot renderer for CC-14 v2
(mira-kelisan & oren-vandark).

Fixes vs legacy render_cc14_aaa_all4.py:
  1. Applies EXACT `eyeOffsets` ([ox, oy, oz, scale] -> Blender (ox, -oz, oy)) matching Solavis
     `hero-face-transfer.ts` 1:1.
  2. Real eyeball Z-up rotation (+/-18 deg around eye center) for gaze instead of UV shifting.
  3. Per-hero calibrated iris/pupil/sclera/lid-AO generated procedurally in pure NumPy (zero PIL dep):
     - Mira: warm golden-hazel #734B2B, iris_r=0.220 (UV), pupil_r=0.085, sclera #EFECE6, lidAo=0.34
     - Oren: deep warm brown #422819, iris_r=0.190 (UV), pupil_r=0.078, sclera #F0ECE6, lidAo=0.30
  4. Renders exact square tile resolutions (480x480 main/bald/macro, 384x384 expressions) for 0.0% stretch.
  5. Writes `/tmp/cc14-aaa-all4/pilot-v2-framing.json` so Solavis WebGL matches framing 1:1.
"""
from __future__ import annotations

import argparse
import json
import math
from pathlib import Path
from typing import Dict, List, Optional, Tuple

import bpy
import numpy as np
from mathutils import Matrix, Vector

REPO_ROOT = Path("/Users/halteverbotsocialmacpro/Desktop/arsvivai/2-DEV-PROJEKTE/sagatree-wt-cc-14-ultra-morph")
SPECIES_DIR = REPO_ROOT / "public/assets/avatars/species"
BUST_DIR = Path("/Users/halteverbotsocialmacpro/.gemini/antigravity/brain/c014bff3-c177-49c7-b3e8-08de1e4bb9e9/scratch/meshy-head-busts")

HERO_META: Dict[str, dict] = {
    "mira": {
        "slug": "mira-kelisan",
        "variant": "feminine",
        "species": "sd_species_elf",
        "skin_hex": "#E0AF92",
        "lash_hex": "#5E402E",
        "iris_hex": "#5C3B22",
        "sclera_hex": "#EFECE6",
        "iris_r_uv": 0.220,
        "pupil_r_uv": 0.085,
        "lid_ao": 0.42,
        "dist_main": 0.90,
        "dist_expr": 0.96,
    },
    "oren": {
        "slug": "oren-vandark",
        "variant": "masculine",
        "species": None,
        "skin_hex": "#DEA98B",
        "lash_hex": "#4B3528",
        "iris_hex": "#382216",
        "sclera_hex": "#F0ECE6",
        "iris_r_uv": 0.190,
        "pupil_r_uv": 0.078,
        "lid_ao": 0.34,
        "dist_main": 0.84,
        "dist_expr": 0.92,
    },
    "brenna": {
        "slug": "brenna-steelsong",
        "variant": "feminine",
        "species": "sd_species_dwarf",
        "skin_hex": "#E8AB8B",
        "lash_hex": "#2E211D",
        "iris_hex": "#68432A",
        "sclera_hex": "#EEEAE3",
        "iris_r_uv": 0.212,
        "pupil_r_uv": 0.082,
        "lid_ao": 0.38,
        "dist_main": 0.92,
        "dist_expr": 0.98,
    },
    "selino": {
        "slug": "selino-drae",
        "variant": "masculine",
        "species": "sd_species_orc",
        "skin_hex": "#92915B",
        "lash_hex": "#2A231E",
        "iris_hex": "#463923",
        "sclera_hex": "#E6E1D4",
        "iris_r_uv": 0.194,
        "pupil_r_uv": 0.076,
        "lid_ao": 0.46,
        "dist_main": 0.94,
        "dist_expr": 1.00,
    },
}

C_GLTF_TO_BL = np.array([
    [1.0, 0.0, 0.0],
    [0.0, 0.0, -1.0],
    [0.0, 1.0, 0.0],
], dtype=np.float64)


def hex_to_rgb01(hex_str: str) -> Tuple[float, float, float]:
    h = hex_str.lstrip("#")
    return (int(h[0:2], 16) / 255.0, int(h[2:4], 16) / 255.0, int(h[4:6], 16) / 255.0)


def hex_to_rgba_lin(hex_str: str) -> Tuple[float, float, float, float]:
    r, g, b = hex_to_rgb01(hex_str)
    def lin(c: float) -> float:
        return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4
    return (lin(r), lin(g), lin(b), 1.0)


def generate_calibrated_eye_png(meta: dict, out_png: Path, size: int = 512) -> Path:
    """Pure NumPy calibrated sRGB eye texture matching Solavis `drawEyeTexture` profile."""
    out_png.parent.mkdir(parents=True, exist_ok=True)
    ir, ig, ib = hex_to_rgb01(meta["iris_hex"])
    sr, sg, sb = hex_to_rgb01(meta["sclera_hex"])
    iris_r = float(meta["iris_r_uv"])
    pupil_r = float(meta["pupil_r_uv"])
    lid_ao = float(meta["lid_ao"])

    yy, xx = np.mgrid[0:size, 0:size].astype(np.float32)
    u = (xx + 0.5) / float(size) - 0.5
    v = (yy + 0.5) / float(size) - 0.5  # Blender image bottom-up: v=+0.5 is TOP!
    r = np.sqrt(u * u + v * v)
    ang = np.arctan2(v, u)

    # Sclera base with soft outer vignette & gentle corner warmth
    vig = np.clip((r - iris_r * 0.92) / max(1e-4, 0.52 - iris_r * 0.92), 0.0, 1.0)
    scl = np.stack([
        sr * (1.0 - 0.24 * vig),
        sg * (1.0 - 0.28 * vig),
        sb * (1.0 - 0.28 * vig),
    ], axis=-1)
    for side in (-1.0, 1.0):
        dv = np.sqrt((u - side * iris_r * 1.95) ** 2 + v * v)
        vw = np.clip(1.0 - dv / (iris_r * 1.15), 0.0, 1.0) * 0.16
        scl[:, :, 0] = scl[:, :, 0] * (1.0 - vw) + 0.70 * vw
        scl[:, :, 1] = scl[:, :, 1] * (1.0 - vw) + 0.34 * vw
        scl[:, :, 2] = scl[:, :, 2] * (1.0 - vw) + 0.34 * vw

    # Iris stroma with collarette, radial fibers & dark limbal ring
    t = np.clip(r / max(1e-4, iris_r), 0.0, 1.0)
    fiber = (
        0.5
        + 0.26 * np.sin(ang * 36.0 + 1.1)
        + 0.14 * np.sin(ang * 71.0 - 0.7)
        + 0.10 * np.cos(ang * 19.0 + 2.3)
    )
    collarette = np.exp(-((t - 0.44) / 0.12) ** 2) * 0.22
    limbal = np.clip((t - 0.78) / 0.20, 0.0, 1.0)
    gain = 0.78 + 0.42 * fiber + collarette
    iris_rgb = np.stack([
        np.clip(ir * gain, 0.0, 1.0),
        np.clip(ig * (gain * 0.96), 0.0, 1.0),
        np.clip(ib * (gain * 0.90), 0.0, 1.0),
    ], axis=-1)
    # Dark limbal ring
    limb_rgb = np.array([0.07, 0.06, 0.06], dtype=np.float32)
    iris_rgb = iris_rgb * (1.0 - 0.80 * limbal[:, :, None]) + limb_rgb[None, None, :] * (0.80 * limbal[:, :, None])
    # Subtle lower-iris caustic scatter (no painted catchlight dot)
    c_dist = np.sqrt(u * u + (v + iris_r * 0.36) ** 2)
    caustic = np.clip(1.0 - c_dist / (iris_r * 0.58), 0.0, 1.0) * 0.10
    iris_rgb = np.clip(iris_rgb + caustic[:, :, None] * np.array([0.28, 0.22, 0.14]), 0.0, 1.0)

    # Anti-aliased iris & pupil transitions
    aa = 1.5 / float(size)
    iris_a = np.clip((iris_r - r) / aa + 0.5, 0.0, 1.0)
    pupil_a = np.clip((pupil_r - r) / aa + 0.5, 0.0, 1.0)
    rgb = scl * (1.0 - iris_a[:, :, None]) + iris_rgb * iris_a[:, :, None]
    rgb = rgb * (1.0 - pupil_a[:, :, None]) + np.array([0.03, 0.03, 0.04])[None, None, :] * pupil_a[:, :, None]

    # Curved upper-eyelid AO shadow (v > 0 is upper half)
    ao_t = np.clip((v + 0.02) / 0.24, 0.0, 1.0)
    ao_a = (ao_t ** 1.30) * lid_ao * 1.48
    ao_a = np.clip(ao_a, 0.0, 0.68)
    shadow_col = np.array([0.11, 0.07, 0.06], dtype=np.float32)
    rgb = rgb * (1.0 - ao_a[:, :, None]) + shadow_col[None, None, :] * ao_a[:, :, None]

    rgba = np.ones((size, size, 4), dtype=np.float32)
    rgba[:, :, :3] = np.clip(rgb, 0.0, 1.0)
    img = bpy.data.images.new("CalibEyeTmp", width=size, height=size, alpha=False, float_buffer=False)
    img.colorspace_settings.name = "sRGB"
    img.pixels.foreach_set(rgba.ravel())
    img.filepath_raw = str(out_png)
    img.file_format = "PNG"
    old_vt = bpy.context.scene.view_settings.view_transform
    bpy.context.scene.view_settings.view_transform = "Standard"
    img.save()
    bpy.context.scene.view_settings.view_transform = old_vt
    bpy.data.images.remove(img)
    return out_png


def reset_scene(res: int = 480) -> bpy.types.Object:
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.engine = "BLENDER_EEVEE"
    scene.render.resolution_x = res
    scene.render.resolution_y = res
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

    world = bpy.data.worlds.new("PilotV2Studio")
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
    cam_data.sensor_fit = "HORIZONTAL"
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


def _set_cam(cam: bpy.types.Object, target: Vector, dist: float, yaw_deg: float, pitch_deg: float, res: int) -> None:
    scene = bpy.context.scene
    scene.render.resolution_x = res
    scene.render.resolution_y = res
    ry = math.radians(yaw_deg)
    rx = math.radians(pitch_deg)
    ox = math.sin(ry) * math.cos(rx) * dist
    oy = -math.cos(ry) * math.cos(rx) * dist
    oz = math.sin(rx) * dist
    cam.location = target + Vector((ox, oy, oz))
    cam.rotation_euler = (target - cam.location).to_track_quat("-Z", "Y").to_euler()


def _render_to(out_png: Path) -> None:
    out_png.parent.mkdir(parents=True, exist_ok=True)
    bpy.context.scene.render.filepath = str(out_png)
    bpy.ops.render.render(write_still=True)


def make_aaa_skin_mat(name: str, base_hex: str, albedo_webp: Path, normal_webp: Path, orm_webp: Path, is_lips: bool = False) -> bpy.types.Material:
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = nt.nodes.get("Principled BSDF")
    base_rgba = hex_to_rgba_lin(base_hex)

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
    mr_rgh.inputs["To Min"].default_value = 0.46 if is_lips else 0.38
    mr_rgh.inputs["To Max"].default_value = 0.62 if is_lips else 0.72
    nt.links.new(sep_orm.outputs["Green"], mr_rgh.inputs["Value"])
    nt.links.new(mr_rgh.outputs["Result"], bsdf.inputs["Roughness"])

    img_nrm = bpy.data.images.load(str(normal_webp), check_existing=True)
    img_nrm.colorspace_settings.name = "Non-Color"
    tex_nrm = nt.nodes.new("ShaderNodeTexImage"); tex_nrm.image = img_nrm
    nmap = nt.nodes.new("ShaderNodeNormalMap"); nmap.space = "TANGENT"
    nmap.inputs["Strength"].default_value = 0.48 if is_lips else 1.05
    nt.links.new(tex_nrm.outputs["Color"], nmap.inputs["Color"])
    nt.links.new(nmap.outputs["Normal"], bsdf.inputs["Normal"])

    if "Specular IOR Level" in bsdf.inputs:
        bsdf.inputs["Specular IOR Level"].default_value = 0.42 if is_lips else 0.44
    if "Subsurface Weight" in bsdf.inputs:
        bsdf.inputs["Subsurface Weight"].default_value = 0.18 if is_lips else 0.22
    if "Subsurface Scale" in bsdf.inputs:
        bsdf.inputs["Subsurface Scale"].default_value = 0.006
    if "Subsurface Radius" in bsdf.inputs:
        bsdf.inputs["Subsurface Radius"].default_value = (1.0, 0.38, 0.22)
    if "Coat Weight" in bsdf.inputs:
        bsdf.inputs["Coat Weight"].default_value = 0.04 if is_lips else 0.03
    if "Coat Roughness" in bsdf.inputs:
        bsdf.inputs["Coat Roughness"].default_value = 0.46 if is_lips else 0.54
    return mat


def make_aaa_eye_mat(name: str, eye_png: Path, eye_center_world: Vector, radius: float) -> bpy.types.Material:
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.inputs["Roughness"].default_value = 0.04
    if "Specular IOR Level" in bsdf.inputs:
        bsdf.inputs["Specular IOR Level"].default_value = 0.50
    if "Coat Weight" in bsdf.inputs:
        bsdf.inputs["Coat Weight"].default_value = 1.0
    if "Coat Roughness" in bsdf.inputs:
        bsdf.inputs["Coat Roughness"].default_value = 0.02

    # Local object coords transformed from eye center so real eyeball rotation moves iris/pupil!
    tex_coord = nt.nodes.new("ShaderNodeTexCoord")
    sub = nt.nodes.new("ShaderNodeVectorMath"); sub.operation = "SUBTRACT"
    sub.inputs[1].default_value = (eye_center_world.x, eye_center_world.y, eye_center_world.z)
    nt.links.new(tex_coord.outputs["Object"], sub.inputs[0])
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
    bsdf.inputs["Base Color"].default_value = hex_to_rgba_lin(hex_str)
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


def load_master_hero(
    hero_key: str,
    payload: dict,
    face_dir: Path,
    eye_png: Path,
    with_hair: bool = True,
    hair_dir: Optional[Path] = None,
    extra_arkit: Optional[dict] = None,
    gaze_yaw_deg: float = 0.0,
) -> None:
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

    alb_p = face_dir / f"{slug}-face-albedo.webp"
    nrm_p = face_dir / f"{slug}-face-normal.webp"
    orm_p = face_dir / f"{slug}-face-roughness.webp"

    mat_skin = make_aaa_skin_mat(f"{hero_key}_Skin", meta["skin_hex"], alb_p, nrm_p, orm_p, False)
    mat_lips = make_aaa_skin_mat(f"{hero_key}_Lips", meta["skin_hex"], alb_p, nrm_p, orm_p, True)
    mat_lash = make_simple_mat(f"{hero_key}_Lash", meta["lash_hex"], roughness=0.72)
    mat_teeth = make_simple_mat(f"{hero_key}_Teeth", "#EAE5DC", roughness=0.24, coat=0.35)
    mat_tongue = make_simple_mat(f"{hero_key}_Tongue", "#9A5656", roughness=0.42, coat=0.25)

    created = [o for o in bpy.context.scene.objects if o not in before]
    arm_obj = next((o for o in created if o.type == "ARMATURE"), None)
    eye_objs: List[Tuple[bpy.types.Object, str]] = []
    comp = payload.get("companionDeltas", {})
    face_dict = payload.get("solvedFaceMorphs", {})
    eye_offsets = payload.get("eyeOffsets", {}) or {}

    for o in created:
        if o.type != "MESH":
            continue
        mname = (o.data.materials[0].name if o.data.materials else "").lower()
        oname = o.name.lower()
        is_selino_tusk = hero_key == "selino" and ("orc_tusks" in oname or "tusk" in mname)
        if "underwear" in oname or "icokugel" in oname or (("orc_tusks" in oname or "tusk" in mname) and not is_selino_tusk):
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
            emb_mat = o.data.materials[0] if o.data.materials else None
            if emb_mat and emb_mat.use_nodes:
                nt = emb_mat.node_tree
                bsdf = next((n for n in nt.nodes if n.type == "BSDF_PRINCIPLED"), None)
                if bsdf and bsdf.inputs["Base Color"].links:
                    src_sock = bsdf.inputs["Base Color"].links[0].from_socket
                    mix = nt.nodes.new("ShaderNodeMix")
                    mix.data_type = "RGBA"
                    mix.blend_type = "MULTIPLY"
                    mix.inputs[0].default_value = 0.90
                    mix.inputs[7].default_value = hex_to_rgba_lin(meta["lash_hex"])
                    nt.links.new(src_sock, mix.inputs[6])
                    nt.links.new(mix.outputs[2], bsdf.inputs["Base Color"])
                    bsdf.inputs["Roughness"].default_value = 0.68
                if hasattr(emb_mat, "blend_method"):
                    emb_mat.blend_method = "CLIP"
                if hasattr(emb_mat, "alpha_threshold"):
                    emb_mat.alpha_threshold = 0.25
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
            side = "left" if "eye_left" in mname else "right"
            eye_objs.append((o, side))

    # Apply EXACT eyeOffsets matching Solavis `hero-face-transfer.ts` (glTF [ox, oy, oz, scale] -> Blender (ox, -oz, oy))
    bpy.context.view_layer.update()
    deps = bpy.context.evaluated_depsgraph_get()
    for eo, side in eye_objs:
        ev = eo.evaluated_get(deps)
        pts_local = np.array([v.co[:] for v in ev.data.vertices], dtype=np.float32)
        ec_local = Vector(pts_local.mean(axis=0).tolist())
        rad = float(0.5 * (pts_local[:, 0].max() - pts_local[:, 0].min()))
        # Material uses Object coords centered on pre-rotation ec_local so rotation carries iris/pupil physically!
        eo.data.materials.clear()
        eo.data.materials.append(make_aaa_eye_mat(f"{hero_key}_{eo.name}_Eye", eye_png, ec_local, max(0.011, rad)))

        off = eye_offsets.get(side)
        if off and len(off) >= 3:
            ox, oy, oz = float(off[0]), float(off[1]), float(off[2])
            sc = float(off[3]) if len(off) >= 4 else 1.0
            delta_bl = Vector((ox, -oz, oy))
        else:
            delta_bl = Vector((0.0, 0.0, 0.0))
            sc = 1.0

        # Transform around eye center in local object space: translate + uniform scale + real Z-up gaze rotation
        ec_world = eo.matrix_world @ ec_local
        m_pre = Matrix.Translation(-ec_world)
        m_scale = Matrix.Diagonal((sc, sc, sc, 1.0))
        m_rot = Matrix.Rotation(math.radians(gaze_yaw_deg), 4, "Z") if abs(gaze_yaw_deg) > 1e-4 else Matrix.Identity(4)
        m_post = Matrix.Translation(ec_world + delta_bl)
        eo.matrix_world = m_post @ m_rot @ m_scale @ m_pre @ eo.matrix_world

    if with_hair and hair_dir is not None:
        hair_path = hair_dir / f"{hero_key}-hair.glb"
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


def render_hero(hero_key: str, mode: str, work_dir: Path, face_dir: Path) -> dict:
    meta = HERO_META[hero_key]
    slug = meta["slug"]
    payload = json.loads((face_dir / f"{slug}-face-delta.json").read_text("utf-8"))
    align_meta = json.loads((work_dir / f"{hero_key}-align.json").read_text("utf-8"))
    frames_dir = work_dir / "pilot-v2-frames"
    frames_dir.mkdir(parents=True, exist_ok=True)
    eye_png = generate_calibrated_eye_png(meta, work_dir / "eye-tex" / f"{hero_key}-v2-eye.png", size=512)

    eye_y_gl = float(align_meta["eyeY"])
    eye_z_gl = float(align_meta["eyeZ"])
    chin_y_gl = float(align_meta["chinY"])
    fhead_y_gl = float(align_meta["foreheadY"])
    head_target = Vector((0.0, -(eye_z_gl - 0.030), 0.5 * (chin_y_gl + fhead_y_gl) + 0.022))
    macro_target = Vector((0.0, -(eye_z_gl + 0.005), 0.5 * (chin_y_gl + eye_y_gl) + 0.015))
    dist_main = float(meta["dist_main"])
    dist_expr = float(meta["dist_expr"])

    # Convert Blender target (x, -z, y) back to glTF (x, y, z) for Solavis WebGL 1:1 parity
    framing = {
        "hero": hero_key,
        "slug": slug,
        "fovDeg": round(math.degrees(2.0 * math.atan(18.0 / 85.0)), 4),
        "lensMm": 85.0,
        "sensorWidthMm": 36.0,
        "headTargetGl": [round(float(head_target.x), 5), round(float(head_target.z), 5), round(float(-head_target.y), 5)],
        "macroTargetGl": [round(float(macro_target.x), 5), round(float(macro_target.z), 5), round(float(-macro_target.y), 5)],
        "distMain": dist_main,
        "distExpr": dist_expr,
        "eyeOffsets": payload.get("eyeOffsets", {}),
        "eyeHex": meta["iris_hex"],
        "irisRadiusUv": meta["iris_r_uv"],
        "pupilRadiusUv": meta["pupil_r_uv"],
        "lidAo": meta["lid_ao"],
    }

    if mode in ("bald", "all"):
        # Meshy Bust Original (A): Front, 45°, 90° Profile, Macro (all exact 480x480!)
        cam = reset_scene(480)
        add_studio_lights(head_target)
        load_aligned_bust(hero_key, align_meta)
        for tag, tgt, dist, yaw, pitch in (
            ("a_front", head_target, dist_main, 0.0, 2.0),
            ("a_34", head_target, dist_main, 42.0, 3.0),
            ("a_profile", head_target, dist_main, 90.0, 2.0),
            ("a_macro", macro_target, 0.46, 0.0, 1.0),
        ):
            _set_cam(cam, tgt, dist, yaw, pitch, 480)
            _render_to(frames_dir / f"{hero_key}_{tag}.png")

        # SagaTree Master BALD (no hair): Front, 45°, 90° Profile (proves ears, jaw, lips, lids & iris!)
        cam = reset_scene(480)
        add_studio_lights(head_target)
        load_master_hero(hero_key, payload, face_dir=face_dir, eye_png=eye_png, with_hair=False)
        for tag, yaw, pitch in (("bald_front", 0.0, 2.0), ("bald_34", 42.0, 3.0), ("bald_profile", 90.0, 2.0)):
            _set_cam(cam, head_target, dist_main, yaw, pitch, 480)
            _render_to(frames_dir / f"{hero_key}_{tag}.png")

    if mode in ("full", "all"):
        hair_dir = work_dir / "hair-unpacked"
        # FULL Front, 45°, Macro (480x480 exact!)
        cam = reset_scene(480)
        add_studio_lights(head_target)
        load_master_hero(hero_key, payload, face_dir=face_dir, eye_png=eye_png, with_hair=True, hair_dir=hair_dir)
        for tag, tgt, dist, yaw, pitch in (
            ("full_front", head_target, dist_main, 0.0, 2.0),
            ("full_34", head_target, dist_main, 42.0, 3.0),
            ("full_macro", macro_target, 0.46, 0.0, 1.0),
        ):
            _set_cam(cam, tgt, dist, yaw, pitch, 480)
            _render_to(frames_dir / f"{hero_key}_{tag}.png")

        # Expressions strip: Open, eyeBlink=0.5, eyeBlink=1.0, jawOpen=0.7, mouthSmile=0.8 (384x384 exact!)
        eye_tgt = Vector((0.0, -(eye_z_gl - 0.010), 0.5 * (chin_y_gl + eye_y_gl) + 0.010))
        mouth_tgt = Vector((0.0, -(eye_z_gl - 0.010), 0.5 * (chin_y_gl + eye_y_gl) - 0.012))
        for tag, ex, g_yaw, tgt in (
            ("ex_open", {}, 0.0, eye_tgt),
            ("ex_blink05", {"eyeBlinkLeft": 0.5, "eyeBlinkRight": 0.5}, 0.0, eye_tgt),
            ("ex_blink", {"eyeBlinkLeft": 1.0, "eyeBlinkRight": 1.0}, 0.0, eye_tgt),
            ("ex_jaw", {"jawOpen": 0.70}, 0.0, mouth_tgt),
            ("ex_smile", {"mouthSmileLeft": 0.80, "mouthSmileRight": 0.80}, 0.0, mouth_tgt),
            ("ex_lookl", {}, 18.0, eye_tgt),
        ):
            cam = reset_scene(384)
            add_studio_lights(tgt)
            load_master_hero(hero_key, payload, face_dir=face_dir, eye_png=eye_png, with_hair=True, hair_dir=hair_dir, extra_arkit=ex, gaze_yaw_deg=g_yaw)
            _set_cam(cam, tgt, dist_expr * 0.72, 0.0, 1.5, 384)
            _render_to(frames_dir / f"{hero_key}_{tag}.png")

    print(f"  [render_cc14_pilot_v2] {hero_key} mode={mode} DONE")
    return framing


def main() -> None:
    import sys
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else sys.argv[1:]
    ap = argparse.ArgumentParser()
    ap.add_argument("--heroes", default="mira,oren")
    ap.add_argument("--mode", choices=("bald", "full", "all"), default="bald")
    ap.add_argument("--work-dir", default="/tmp/cc14-aaa-all4")
    ap.add_argument("--face-dir", default="/tmp/cc14-aaa-all4")
    args = ap.parse_args(argv)
    wd = Path(args.work_dir).resolve()
    fd = Path(args.face_dir).resolve()
    framings = {}
    for hk in [h.strip() for h in args.heroes.split(",") if h.strip()]:
        framings[hk] = render_hero(hk, args.mode, wd, fd)
    fp = wd / "pilot-v2-framing.json"
    fp.write_text(json.dumps(framings, indent=2), encoding="utf-8")
    print(f"  [framing] wrote {fp}")


if __name__ == "__main__":
    main()
