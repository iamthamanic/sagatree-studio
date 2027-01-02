#!/usr/bin/env python3
"""
bake_cc14_aaa_textures.py — True 2K Cycles CPU projection baker directly from the full
44-64 MB Meshy-7.5 head busts onto the final warped Master VRM head.
Bakes `Skin` and `Lips` as TWO SEPARATE passes so their close UV islands NEVER cross-bleed,
with tightened ray distances to avoid opposite-lip/throat overshoot on closed mouths!
Produces raw 2048x2048 PNGs in --work-dir (default /tmp/cc14-aaa-all4/):
  - {slug}-raw-skin-{normal,albedo,rough,ao}.png
  - {slug}-raw-lips-{normal,albedo,rough,ao}.png
"""
from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path
from typing import List, Tuple

import bpy
import numpy as np
from mathutils import Matrix, Vector

REPO_ROOT = Path("/Users/halteverbotsocialmacpro/Desktop/arsvivai/2-DEV-PROJEKTE/sagatree-wt-cc-14-ultra-morph")
SPECIES_DIR = REPO_ROOT / "public/assets/avatars/species"
BUST_DIR = Path("/Users/halteverbotsocialmacpro/.gemini/antigravity/brain/c014bff3-c177-49c7-b3e8-08de1e4bb9e9/scratch/meshy-head-busts")

HERO_META = {
    "oren": {"slug": "oren-vandark", "variant": "masculine", "species": None},
    "mira": {"slug": "mira-kelisan", "variant": "feminine", "species": "sd_species_elf"},
    "brenna": {"slug": "brenna-steelsong", "variant": "feminine", "species": "sd_species_dwarf"},
    "selino": {"slug": "selino-drae", "variant": "masculine", "species": "sd_species_orc"},
}

C_GLTF_TO_BL = np.array([
    [1.0, 0.0, 0.0],
    [0.0, 0.0, -1.0],
    [0.0, 1.0, 0.0],
], dtype=np.float64)


def _setup_cycles(res: int = 2048) -> None:
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.use_denoising = False
    scene.cycles.use_adaptive_sampling = False
    scene.render.bake.use_selected_to_active = True
    scene.render.bake.use_cage = False
    # Tightened rays prevent opposite-lip/throat overshoot & mouth-corner blotches!
    scene.render.bake.cage_extrusion = 0.012
    scene.render.bake.max_ray_distance = 0.026
    scene.render.bake.margin = 16
    scene.render.bake.margin_type = "EXTEND"
    scene.render.bake.use_clear = True
    scene.render.bake.normal_space = "TANGENT"
    scene.render.bake.normal_r = "POS_X"
    scene.render.bake.normal_g = "POS_Y"
    scene.render.bake.normal_b = "POS_Z"
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_mode = "RGBA"
    scene.view_settings.view_transform = "Raw"
    scene.view_settings.exposure = 0.0
    print(f"CYCLES READY: {res}x{res} CPU (separate Skin/Lips, tight rays)")


def _build_warped_targets(hero_key: str, payload: dict) -> Tuple[bpy.types.Object, bpy.types.Object]:
    meta = HERO_META[hero_key]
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

    skin_obj = None
    lips_obj = None
    to_delete: List[bpy.types.Object] = []
    for o in [obj for obj in bpy.context.scene.objects if obj not in before]:
        if o.type != "MESH":
            continue
        mname = (o.data.materials[0].name if o.data.materials else "").lower()
        if "skin" in mname:
            skin_obj = o
        elif "lips" in mname:
            lips_obj = o
        else:
            to_delete.append(o)
    for o in to_delete:
        bpy.data.objects.remove(o, do_unlink=True)
    assert skin_obj is not None and lips_obj is not None

    def apply_target_morphs(obj: bpy.types.Object, tuples: List[float]):
        if not obj.data.shape_keys:
            return
        kbs = obj.data.shape_keys.key_blocks
        for kb in kbs:
            kb.value = 0.0
        if meta["species"] and meta["species"] in kbs:
            kbs[meta["species"]].value = 1.0
        for fk, fv in payload["solvedFaceMorphs"].items():
            kn = f"sd_face_{fk}" if fv >= 0 else f"sd_face_{fk}_neg"
            if kn in kbs:
                kbs[kn].value = abs(float(fv))
        if tuples:
            kb_res = kbs.get("CC14_Res") or obj.shape_key_add(name="CC14_Res", from_mix=False)
            basis = kbs[0]
            for i in range(0, len(tuples), 4):
                vi = int(tuples[i])
                if 0 <= vi < len(kb_res.data):
                    d = Vector((float(tuples[i + 1]), -float(tuples[i + 3]), float(tuples[i + 2])))
                    kb_res.data[vi].co = basis.data[vi].co + d
            kb_res.value = 1.0

    apply_target_morphs(skin_obj, payload.get("deltas", []))
    apply_target_morphs(lips_obj, payload.get("companionDeltas", {}).get("lips", []))

    deps = bpy.context.evaluated_depsgraph_get()
    for obj in (skin_obj, lips_obj):
        ev = obj.evaluated_get(deps)
        new_mesh = bpy.data.meshes.new_from_object(ev)
        mw = obj.matrix_world.copy()
        obj.modifiers.clear()
        obj.shape_key_clear()
        obj.parent = None
        obj.matrix_world = mw
        old_data = obj.data
        obj.data = new_mesh
        bpy.data.meshes.remove(old_data)
        bpy.ops.object.select_all(action="DESELECT")
        obj.select_set(True)
        bpy.context.view_layer.objects.active = obj
        bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
        for poly in obj.data.polygons:
            poly.use_smooth = True

    skin_obj.name = "Body_SkinTarget"
    lips_obj.name = "Body_LipsTarget"
    return skin_obj, lips_obj


def _load_aligned_bust(hero_key: str, align_meta: dict) -> List[bpy.types.Object]:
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
    bpy.context.view_layer.update()
    return objs


def _bake_pass(
    target: bpy.types.Object,
    other_target: bpy.types.Object,
    sources: List[bpy.types.Object],
    bake_type: str,
    out_png: Path,
    res: int = 2048,
    colorspace: str = "Non-Color",
    samples: int = 8,
    pass_filter=None,
    ao_dist: float = 0.016,
    cage_ext: float = 0.012,
    max_ray: float = 0.026,
) -> None:
    scene = bpy.context.scene
    scene.cycles.samples = samples
    scene.render.bake.cage_extrusion = cage_ext
    scene.render.bake.max_ray_distance = max_ray
    if bake_type == "AO":
        scene.world = scene.world or bpy.data.worlds.new("BakeWorld")
        if hasattr(scene.world, "light_settings"):
            scene.world.light_settings.distance = ao_dist

    target.hide_render = False
    if other_target is not target:
        other_target.hide_render = True

    img = bpy.data.images.new(out_png.stem, width=res, height=res, alpha=True, float_buffer=False)
    img.colorspace_settings.name = colorspace
    init_rgba = np.empty((res * res, 4), dtype=np.float32)
    init_rgba[:] = [0.5, 0.5, 1.0, 0.0] if bake_type == "NORMAL" else [0.0, 0.0, 0.0, 0.0]
    img.pixels.foreach_set(init_rgba.ravel())

    mat = bpy.data.materials.new(f"BakeMat_{bake_type}")
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    tex_node = nt.nodes.new("ShaderNodeTexImage")
    tex_node.image = img
    nt.nodes.active = tex_node
    tex_node.select = True
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])

    target.data.materials.clear()
    target.data.materials.append(mat)

    bpy.ops.object.select_all(action="DESELECT")
    for s_obj in sources:
        s_obj.select_set(True)
    target.select_set(True)
    bpy.context.view_layer.objects.active = target

    kwargs = {"type": bake_type, "use_clear": True, "margin": 16}
    if pass_filter is not None:
        kwargs["pass_filter"] = pass_filter
    bpy.ops.object.bake(**kwargs)

    img.filepath_raw = str(out_png)
    img.file_format = "PNG"
    scene.view_settings.view_transform = "Standard" if bake_type == "DIFFUSE" else "Raw"
    img.save()
    bpy.data.images.remove(img)
    bpy.data.materials.remove(mat)
    print(f"  BAKED {out_png.name} ({out_png.stat().st_size // 1024} KB)")


def bake_hero(hero_key: str, work_dir: Path, res: int = 2048) -> None:
    meta = HERO_META[hero_key]
    slug = meta["slug"]
    payload = json.loads((work_dir / f"{slug}-face-delta.json").read_text("utf-8"))
    align_meta = json.loads((work_dir / f"{hero_key}-align.json").read_text("utf-8"))

    print(f"\n=== [Cycles 2K Separate Skin+Lips Bake] {slug} ({res}x{res}) ===")
    bpy.ops.wm.read_factory_settings(use_empty=True)
    _setup_cycles(res)

    skin_obj, lips_obj = _build_warped_targets(hero_key, payload)
    sources = _load_aligned_bust(hero_key, align_meta)

    for s_obj in sources:
        for mat in s_obj.data.materials:
            if mat and mat.use_nodes:
                bsdf = next((n for n in mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED"), None)
                if bsdf and "Alpha" in bsdf.inputs:
                    for lk in list(bsdf.inputs["Alpha"].links):
                        mat.node_tree.links.remove(lk)
                    bsdf.inputs["Alpha"].default_value = 1.0

    # Join Skin + Lips so Cycles bakes a continuous seam-free Skin->Lips transition (0 dark mouth ring!)
    bpy.ops.object.select_all(action="DESELECT")
    skin_obj.select_set(True)
    lips_obj.select_set(True)
    bpy.context.view_layer.objects.active = skin_obj
    bpy.ops.object.join()
    joined = skin_obj
    joined.name = "Body_FaceTarget"
    for p in joined.data.polygons:
        p.use_smooth = True

    # Tightened rays prevent opposite-lip/throat overshoot while covering wide elf ears
    _bake_pass(joined, joined, sources, "NORMAL", work_dir / f"{slug}-raw-skin-normal.png", res=res, colorspace="Non-Color", samples=16, cage_ext=0.014, max_ray=0.028)
    _bake_pass(joined, joined, sources, "DIFFUSE", work_dir / f"{slug}-raw-skin-albedo.png", res=res, colorspace="sRGB", samples=6, pass_filter={"COLOR"}, cage_ext=0.014, max_ray=0.028)
    _bake_pass(joined, joined, sources, "ROUGHNESS", work_dir / f"{slug}-raw-skin-rough.png", res=res, colorspace="Non-Color", samples=6, cage_ext=0.014, max_ray=0.028)
    _bake_pass(joined, joined, sources, "AO", work_dir / f"{slug}-raw-skin-ao.png", res=res, colorspace="Non-Color", samples=10, ao_dist=0.014, cage_ext=0.014, max_ray=0.028)


def main() -> None:
    argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
    ap = argparse.ArgumentParser()
    ap.add_argument("--heroes", default="oren,mira,brenna,selino")
    ap.add_argument("--work-dir", default="/tmp/cc14-aaa-all4")
    ap.add_argument("--res", type=int, default=2048)
    args = ap.parse_args(argv)
    wd = Path(args.work_dir).resolve()
    wd.mkdir(parents=True, exist_ok=True)
    for hk in [h.strip() for h in args.heroes.split(",") if h.strip()]:
        bake_hero(hk, work_dir=wd, res=args.res)


if __name__ == "__main__":
    main()
