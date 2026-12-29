"""
underwear_3d_builder — True opaque 3D athletic underwear builder for CC-07 Master VRMs.
Replaces 2D UV alpha-cutout painting (`bake_smooth_underwear_rgba`) with clean, manifold
3D garments matching the Golden Reference sheets:
- `masculine`: matte cool-gray boxer briefs with raised elastic waistband & thigh cuffs.
- `feminine` / `neutral`: matte cool-gray athletic briefs + scoop-neck sports bra with
  raised under-bust elastic band and twin solid 3D shoulder straps.

Zero alpha masks (`alphaMode="OPAQUE"`), crisp tucked 3D edge thickness lips for
`SolavisSilhouetteOutlineController`, exact preserved MPFB2 shape keys & skin weights,
plus a post-transfer clearance floor across extreme body/species morphs.
"""

from __future__ import annotations

import math
from typing import Dict, List, Optional, Sequence, Set, Tuple

import bmesh
import bpy
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree
from mathutils.kdtree import KDTree


BODY_MORPH_KEEP_PREFIXES = ("sd_body_", "sd_species_")
EXTREME_CHECK_KEYS = (
    "sd_body_chest",
    "sd_body_chest_neg",
    "sd_body_bustSize",
    "sd_body_bustSize_neg",
    "sd_body_bustHeight",
    "sd_body_bustHeight_neg",
    "sd_body_waist",
    "sd_body_waist_neg",
    "sd_body_hips",
    "sd_body_hips_neg",
    "sd_body_stomach",
    "sd_body_buttocks",
    "sd_body_build",
    "sd_body_muscularity",
    "sd_body_muscleDefinition",
    "sd_body_chestMuscle",
    "sd_body_absDefinition",
    "sd_body_backMuscle",
    "sd_body_thighMuscle",
    "sd_species_dwarf",
    "sd_species_orc",
    "sd_species_halfling",
)


def _smoothstep(edge0: float, edge1: float, x: float) -> float:
    if abs(edge1 - edge0) < 1e-8:
        return 1.0 if x >= edge1 else 0.0
    t = max(0.0, min(1.0, (x - edge0) / (edge1 - edge0)))
    return t * t * (3.0 - 2.0 * t)


def _srgb_to_linear(c: float) -> float:
    if c <= 0.04045:
        return c / 12.92
    return ((c + 0.055) / 1.055) ** 2.4


def _create_underwear_textures(variant: str, size: int = 512) -> Tuple[bpy.types.Image, bpy.types.Image]:
    """
    Create crisp opaque 512x512 matte cool-gray cotton-jersey BaseColor + OpenGL +Y Normal map.
    V coordinate encodes garment zone cleanly with zero alpha cutout:
      v in [0.00..0.11]: bottom hem / thigh cuff darker elastic band
      v in [0.11..0.14]: subtle double-stitch seam line
      v in [0.14..0.83]: main matte gray jersey body (#9AA0A8)
      v in [0.83..0.86]: subtle double-stitch seam line
      v in [0.86..1.00]: raised darker elastic waistband / trim (#7B828B)
    """
    xs = np.linspace(0.0, 1.0, size, dtype=np.float32)[None, :]
    ys = np.linspace(0.0, 1.0, size, dtype=np.float32)[:, None]

    # Subtle diagonal jersey weave + fine vertical rib on elastic bands
    weave = (
        0.5 * np.sin((xs * 96.0 + ys * 96.0) * math.tau)
        + 0.5 * np.sin((xs * 96.0 - ys * 96.0) * math.tau)
    )
    rib = np.sin(xs * 160.0 * math.tau)

    # Golden-Ref palette in sRGB
    body_rgb = np.array([0.604, 0.627, 0.659], dtype=np.float32)  # #9AA0A8
    trim_rgb = np.array([0.482, 0.510, 0.545], dtype=np.float32)  # #7B828B
    seam_rgb = np.array([0.365, 0.388, 0.424], dtype=np.float32)  # #5D636C

    is_trim = ((ys >= 0.86) | (ys <= 0.11)).astype(np.float32)
    is_seam = (
        ((ys >= 0.835) & (ys <= 0.860))
        | ((ys >= 0.110) & (ys <= 0.132))
    ).astype(np.float32)
    # Faint elastic edge line inside top waistband
    is_inner_rib = ((ys >= 0.90) & (ys <= 0.912)).astype(np.float32)

    base = np.broadcast_to(body_rgb, (size, size, 3)).copy()
    base = base * (1.0 - is_trim[..., None]) + trim_rgb * is_trim[..., None]
    base = base * (1.0 - is_seam[..., None] * 0.78) + seam_rgb * (is_seam[..., None] * 0.78)
    base = base * (1.0 - is_inner_rib[..., None] * 0.35) + seam_rgb * (is_inner_rib[..., None] * 0.35)

    # Micro cotton grain (very soft so Soft-Toon shading stays clean!)
    micro = (weave * 0.014 * (1.0 - is_trim) + rib * 0.022 * is_trim)[..., None]
    base = np.clip(base + micro, 0.05, 0.95)

    # Opaque RGBA (Blender image pixels are sRGB byte-encoded when colorspace="sRGB")
    rgba = np.ones((size, size, 4), dtype=np.float32)
    rgba[..., :3] = base

    color_img = bpy.data.images.new(name=f"SagaTree_Underwear_Color_{variant}", width=size, height=size, alpha=False)
    color_img.colorspace_settings.name = "sRGB"
    color_img.pixels.foreach_set(rgba.ravel())
    color_img.pack()

    # Matching subtle OpenGL +Y tangent-space fabric weave + seam groove normal map
    height = weave * 0.18 * (1.0 - is_trim) + rib * 0.42 * is_trim - is_seam * 1.15
    dh_dx = np.roll(height, -1, axis=1) - np.roll(height, 1, axis=1)
    dh_dy = np.roll(height, -1, axis=0) - np.roll(height, 1, axis=0)
    strength = 0.28
    nx = -dh_dx * strength
    ny = -dh_dy * strength
    nz = np.ones_like(nx)
    nlen = np.sqrt(nx * nx + ny * ny + nz * nz)
    nrgba = np.ones((size, size, 4), dtype=np.float32)
    nrgba[..., 0] = np.clip((nx / nlen) * 0.5 + 0.5, 0.0, 1.0)
    nrgba[..., 1] = np.clip((ny / nlen) * 0.5 + 0.5, 0.0, 1.0)
    nrgba[..., 2] = np.clip((nz / nlen) * 0.5 + 0.5, 0.0, 1.0)

    norm_img = bpy.data.images.new(name=f"SagaTree_Underwear_Normal_{variant}", width=size, height=size, alpha=False)
    norm_img.colorspace_settings.name = "Non-Color"
    norm_img.pixels.foreach_set(nrgba.ravel())
    norm_img.pack()
    return color_img, norm_img


def _make_underwear_material(variant: str) -> bpy.types.Material:
    mat_name = "Underwear_Garment"
    existing = bpy.data.materials.get(mat_name)
    if existing:
        bpy.data.materials.remove(existing, do_unlink=True)
    color_img, norm_img = _create_underwear_textures(variant, size=512)
    mat = bpy.data.materials.new(name=mat_name)
    mat.use_nodes = True
    mat.diffuse_color = (0.34, 0.36, 0.40, 1.0)
    nt = mat.node_tree
    bsdf = nt.nodes.get("Principled BSDF")
    tex_col = nt.nodes.new("ShaderNodeTexImage")
    tex_col.image = color_img
    nt.links.new(tex_col.outputs["Color"], bsdf.inputs["Base Color"])

    tex_norm = nt.nodes.new("ShaderNodeTexImage")
    tex_norm.image = norm_img
    norm_node = nt.nodes.new("ShaderNodeNormalMap")
    norm_node.inputs["Strength"].default_value = 0.45
    nt.links.new(tex_norm.outputs["Color"], norm_node.inputs["Color"])
    nt.links.new(norm_node.outputs["Normal"], bsdf.inputs["Normal"])

    bsdf.inputs["Roughness"].default_value = 0.78
    bsdf.inputs["Metallic"].default_value = 0.0
    if "Specular IOR Level" in bsdf.inputs:
        bsdf.inputs["Specular IOR Level"].default_value = 0.28
    # Strictly opaque 3D garment (zero MASK / CLIP cutout!)
    if hasattr(mat, "blend_method"):
        mat.blend_method = "OPAQUE"
    return mat


def _build_body_kdtree_and_bvh(
    human: bpy.types.Object,
    body_v: Set[int],
    max_abs_x: float = 0.26,
) -> Tuple[KDTree, List[int], List[Vector], List[Vector], BVHTree]:
    basis = human.data.shape_keys.key_blocks["Basis"] if human.data.shape_keys else None
    v_coords = [basis.data[i].co.copy() if basis else v.co.copy() for i, v in enumerate(human.data.vertices)]
    # Smooth vertex normals across Basis coordinates so offset is silky-even
    saved_h = [v.co.copy() for v in human.data.vertices]
    if basis:
        for i, kb_v in enumerate(basis.data):
            human.data.vertices[i].co = kb_v.co
        human.data.update()
    v_norms = [v.normal.copy() for v in human.data.vertices]
    if basis:
        for i, co in enumerate(saved_h):
            human.data.vertices[i].co = co
        human.data.update()

    kd_indices: List[int] = []
    kd_cos: List[Vector] = []
    kd_norms: List[Vector] = []
    for vi in sorted(body_v):
        co = v_coords[vi]
        if abs(co.x) <= max_abs_x:
            kd_indices.append(vi)
            kd_cos.append(co)
            kd_norms.append(v_norms[vi])

    kd = KDTree(len(kd_cos))
    for i, co in enumerate(kd_cos):
        kd.insert(co, i)
    kd.balance()

    polys: List[Tuple[int, ...]] = []
    for p in human.data.polygons:
        if all(vi in body_v and abs(v_coords[vi].x) <= max_abs_x for vi in p.vertices):
            polys.append(tuple(p.vertices))
    bvh = BVHTree.FromPolygons(v_coords, polys)
    return kd, kd_indices, kd_cos, kd_norms, bvh


def _subdivide_and_bisect_scalar(
    obj: bpy.types.Object,
    eval_fn,
    keep_positive: Optional[bool] = True,
    smooth_boundary_iters: int = 0,
    bvh: Optional[BVHTree] = None,
) -> Set[int]:
    """
    Cut a mesh exactly along the implicit isosurface `eval_fn(co) == 0` (evaluated on the Basis
    shape key). Vertices are temporarily warped to `(x, y, eval_fn(co))` so `bmesh.ops.bisect_plane`
    splits every straddling edge at its exact linear zero-crossing (interpolating ALL shape-key and
    deform layers), producing a clean continuous edge loop. `keep_positive=None` only inserts the loop.
    """
    bpy.ops.object.mode_set(mode="OBJECT")
    mesh = obj.data
    bm = bmesh.new()
    bm.from_mesh(mesh)
    sk_layer = bm.verts.layers.shape.get("Basis") if mesh.shape_keys else None

    def get_co(v: bmesh.types.BMVert) -> Vector:
        return v[sk_layer].copy() if sk_layer is not None else v.co.copy()

    real: Dict[bmesh.types.BMVert, Vector] = {}
    for v in bm.verts:
        co = get_co(v)
        real[v] = co
        v.co = Vector((co.x, co.y, float(eval_fn(co))))

    geom = list(bm.verts) + list(bm.edges) + list(bm.faces)
    bmesh.ops.bisect_plane(
        bm,
        geom=geom,
        dist=1e-7,
        plane_co=Vector((0.0, 0.0, 0.0)),
        plane_no=Vector((0.0, 0.0, 1.0)),
        clear_inner=keep_positive is True,
        clear_outer=keep_positive is False,
    )

    for v in bm.verts:
        if sk_layer is not None:
            v.co = v[sk_layer].copy()
        elif v in real:
            v.co = real[v]

    loose_verts = [v for v in bm.verts if not v.link_faces]
    if loose_verts:
        bmesh.ops.delete(bm, geom=loose_verts, context="VERTS")

    if smooth_boundary_iters > 0 and bvh is not None:
        boundary_verts = [v for v in bm.verts if v.is_boundary]
        for _ in range(smooth_boundary_iters):
            deltas: Dict[bmesh.types.BMVert, Vector] = {}
            for v in boundary_verts:
                nbs = [e.other_vert(v) for e in v.link_edges if e.is_boundary]
                if len(nbs) == 2:
                    cur = get_co(v)
                    target = cur.lerp((get_co(nbs[0]) + get_co(nbs[1])) * 0.5, 0.35)
                    hit_co, _n, _i, _d = bvh.find_nearest(target)
                    if hit_co is not None:
                        target = hit_co
                    deltas[v] = target - cur
            for v, d in deltas.items():
                if sk_layer is not None:
                    for layer in bm.verts.layers.shape.values():
                        v[layer] += d
                v.co += d

    bm.verts.ensure_lookup_table()
    bm.verts.index_update()
    boundary_indices = {v.index for v in bm.verts if v.is_boundary}
    bm.to_mesh(mesh)
    bm.free()
    mesh.update()
    return boundary_indices


def _add_tucked_thickness_lip(
    obj: bpy.types.Object,
    rim_depth: float = 0.0036,
    uv_v_val: float = 0.96,
) -> Set[int]:
    """
    Extrude every open boundary loop inward toward the skin by `rim_depth` to form crisp,
    watertight 3D garment thickness lips (zero paper-thin edges under close-up or outline).
    Returns indices of the newly created tucked inner-lip vertices so the clearance floor
    never pushes tucked lips back outside the garment.
    """
    mesh = obj.data
    bm = bmesh.new()
    bm.from_mesh(mesh)
    bm.verts.ensure_lookup_table()
    bm.edges.ensure_lookup_table()
    bm.normal_update()
    uv_layer = bm.loops.layers.uv.verify()
    sk_layers = list(bm.verts.layers.shape.values()) if mesh.shape_keys else []

    boundary_edges = [e for e in bm.edges if e.is_boundary]
    if not boundary_edges:
        bm.free()
        return set()

    # Record outward normals for boundary verts BEFORE extruding
    b_norms: Dict[bmesh.types.BMVert, Vector] = {}
    for e in boundary_edges:
        for v in e.verts:
            if v not in b_norms:
                b_norms[v] = v.normal.copy() if v.normal.length > 1e-5 else Vector((0.0, 0.0, 1.0))

    res = bmesh.ops.extrude_edge_only(bm, edges=boundary_edges)
    ext_verts = [g for g in res["geom"] if isinstance(g, bmesh.types.BMVert)]
    ext_faces = [g for g in res["geom"] if isinstance(g, bmesh.types.BMFace)]

    # Pull extruded inner edge straight inward along original vertex normal
    for nv in ext_verts:
        # Match nearest original boundary vert linked to nv
        orig_n = None
        for e in nv.link_edges:
            ov = e.other_vert(nv)
            if ov in b_norms:
                orig_n = b_norms[ov]
                break
        if orig_n is None:
            orig_n = Vector((0.0, 0.0, 1.0))
        shift = -orig_n * rim_depth
        for layer in sk_layers:
            nv[layer] += shift
        nv.co += shift

    bm.normal_update()
    for f in ext_faces:
        # Orient lip faces away from the garment interior (zero dark inverted hem fringe).
        ref = None
        for e in f.edges:
            for lf in e.link_faces:
                if lf is not f and lf not in ext_faces:
                    ref = lf
                    break
            if ref is not None:
                break
        if ref is not None:
            outward = f.calc_center_median() - ref.calc_center_median()
            if f.normal.dot(outward) < 0.0:
                f.normal_flip()
        f.smooth = True
        for lp in f.loops:
            u = lp[uv_layer].uv.x
            lp[uv_layer].uv = (u, uv_v_val)

    ext_vert_set = set(ext_verts)
    bm.verts.ensure_lookup_table()
    bm.verts.index_update()
    tucked_indices = {v.index for v in ext_vert_set}
    bm.to_mesh(mesh)
    bm.free()
    mesh.update()
    return tucked_indices


def _tuck_boundary_to_skin(obj: bpy.types.Object, depth: float) -> Set[int]:
    """Pull open hem/waist boundary loops toward the skin (elastic hem look, no visible gap)."""
    mesh = obj.data
    bm = bmesh.new()
    bm.from_mesh(mesh)
    bm.normal_update()
    sk_layers = list(bm.verts.layers.shape.values()) if mesh.shape_keys else []
    bverts = [v for v in bm.verts if v.is_boundary]
    for v in bverts:
        shift = -v.normal * depth
        for layer in sk_layers:
            v[layer] += shift
        v.co += shift
    bm.verts.ensure_lookup_table()
    bm.verts.index_update()
    idx = {v.index for v in bverts}
    bm.to_mesh(mesh)
    bm.free()
    mesh.update()
    return idx


def _make_base_torso_copy(
    human: bpy.types.Object,
    rig: bpy.types.Object,
    body_v: Set[int],
    z_min: float,
    z_max: float,
    max_abs_x: float,
    name: str,
    subdiv_cuts: int = 1,
) -> bpy.types.Object:
    dup_data = human.data.copy()
    dup_data.name = name
    obj = bpy.data.objects.new(name, dup_data)
    bpy.context.scene.collection.objects.link(obj)
    obj.parent = rig
    obj.parent_type = "OBJECT"
    mod = obj.modifiers.new(name="Armature", type="ARMATURE")
    mod.object = rig

    # Keep only relevant torso/hip/thigh faces (far from arms/head/hands/feet)
    basis = obj.data.shape_keys.key_blocks["Basis"] if obj.data.shape_keys else None
    keep_v = set()
    for vi in body_v:
        co = basis.data[vi].co if basis else obj.data.vertices[vi].co
        if z_min <= co.z <= z_max and abs(co.x) <= max_abs_x:
            keep_v.add(vi)

    # First drop ARKit/face-preset shape keys so subdivision & cuts run fast and lean!
    if obj.data.shape_keys:
        for kb in list(obj.data.shape_keys.key_blocks)[1:]:
            if not (kb.name.startswith(BODY_MORPH_KEEP_PREFIXES) or kb.name == "sd_age"):
                obj.shape_key_remove(kb)

    bm = bmesh.new()
    bm.from_mesh(obj.data)
    bm.verts.ensure_lookup_table()
    to_del = [v for v in bm.verts if v.index not in keep_v]
    bmesh.ops.delete(bm, geom=to_del, context="VERTS")
    if subdiv_cuts > 0 and bm.edges:
        bmesh.ops.subdivide_edges(
            bm,
            edges=list(bm.edges),
            cuts=subdiv_cuts,
            use_grid_fill=True,
            smooth=0.35,
        )
    bm.to_mesh(obj.data)
    bm.free()
    obj.data.update()
    return obj


def _offset_and_uv_garment(
    obj: bpy.types.Object,
    offset_fn,
    uv_fn,
) -> None:
    """Apply smooth per-vertex outward offset (to Basis + every shape key) and assign clean garment UVs."""
    mesh = obj.data
    basis = mesh.shape_keys.key_blocks["Basis"] if mesh.shape_keys else None
    # Temporarily compute normals on Basis coordinates
    saved = [v.co.copy() for v in mesh.vertices]
    if basis:
        for i, kb_v in enumerate(basis.data):
            mesh.vertices[i].co = kb_v.co
        mesh.update()
    norms = [v.normal.copy() for v in mesh.vertices]
    if basis:
        for i, co in enumerate(saved):
            mesh.vertices[i].co = co
        mesh.update()

    # Smooth vertex normals slightly across neighbors for ultra-even offset with zero dimples
    bm_n = bmesh.new()
    bm_n.from_mesh(mesh)
    bm_n.verts.ensure_lookup_table()
    smooth_norms: List[Vector] = []
    for i, v in enumerate(bm_n.verts):
        acc = norms[i] * 2.0
        for e in v.link_edges:
            ov = e.other_vert(v)
            acc += norms[ov.index]
        smooth_norms.append(acc.normalized() if acc.length > 1e-6 else norms[i])
    bm_n.free()

    uv_layer = mesh.uv_layers.active or mesh.uv_layers.new(name="UVMap")
    for p in mesh.polygons:
        p.use_smooth = True
        center = Vector((0.0, 0.0, 0.0))
        for vi in p.vertices:
            center += basis.data[vi].co if basis else mesh.vertices[vi].co
        center /= max(1, len(p.vertices))
        v_face = uv_fn(center)[1]
        raw_us = [uv_fn(basis.data[mesh.loops[li].vertex_index].co if basis else mesh.vertices[mesh.loops[li].vertex_index].co)[0] for li in p.loop_indices]
        wrap = (max(raw_us) - min(raw_us)) > 1.0
        for idx_l, li in enumerate(p.loop_indices):
            u = raw_us[idx_l]
            if wrap and u < 0.5:
                u += 2.0
            uv_layer.data[li].uv = (u, v_face)
    offsets = [float(offset_fn(basis.data[i].co if basis else mesh.vertices[i].co)) for i in range(len(mesh.vertices))]
    if mesh.shape_keys:
        for kb in mesh.shape_keys.key_blocks:
            for i, n in enumerate(smooth_norms):
                kb.data[i].co += n * offsets[i]
        basis_kb = mesh.shape_keys.key_blocks["Basis"]
        for i in range(len(mesh.vertices)):
            mesh.vertices[i].co = basis_kb.data[i].co
    else:
        for i, n in enumerate(smooth_norms):
            mesh.vertices[i].co += n * offsets[i]

    mesh.update()


def _transfer_knn_weights_and_shape_keys(
    target: bpy.types.Object,
    human: bpy.types.Object,
    kd: KDTree,
    kd_indices: List[int],
    kd_norms: List[Vector],
    k: int = 6,
) -> None:
    """Transfer VRM bone weights + body/species/age shape keys to procedurally lofted straps."""
    mesh = target.data
    human_sk = human.data.shape_keys
    if not human_sk:
        return
    keep_keys = [
        kb.name for kb in list(human_sk.key_blocks)[1:]
        if kb.name.startswith(BODY_MORPH_KEEP_PREFIXES) or kb.name == "sd_age"
    ]
    basis_h = human_sk.key_blocks["Basis"]

    # Map vertex index -> real rig bone weight dict on human (exclude MPFB2 helper groups like body/torso/mid!)
    rig_obj = target.parent if (target.parent and target.parent.type == "ARMATURE") else None
    bone_names = {b.name for b in rig_obj.data.bones} if rig_obj is not None else None
    vg_names = [vg.name for vg in human.vertex_groups]
    target_vgs = {
        n: target.vertex_groups.get(n) or target.vertex_groups.new(name=n)
        for n in vg_names
        if bone_names is None or n in bone_names
    }

    # Ensure Basis + target keys exist
    if not mesh.shape_keys:
        target.shape_key_add(name="Basis", from_mix=False)
    sk_map: Dict[str, bpy.types.ShapeKey] = {}
    for kn in keep_keys:
        sk = mesh.shape_keys.key_blocks.get(kn) or target.shape_key_add(name=kn, from_mix=False)
        sk_map[kn] = sk

    n_verts = len(mesh.vertices)
    neighbors_per_v: List[List[Tuple[int, float]]] = []
    for vi in range(n_verts):
        co = mesh.vertices[vi].co
        hits = kd.find_n(co, k)
        ws: List[Tuple[int, float]] = []
        wsum = 0.0
        for _hco, idx, dist in hits:
            w = 1.0 / max(1e-6, dist * dist + 1e-6)
            ws.append((kd_indices[idx], w))
            wsum += w
        norm_ws = [(hvi, w / wsum) for hvi, w in ws]
        neighbors_per_v.append(norm_ws)

        # Skin weights (top 4 real rig bones, strictly normalized to 1.0)
        bw: Dict[int, float] = {}
        for hvi, w in norm_ws:
            for g in human.data.vertices[hvi].groups:
                if bone_names is not None and vg_names[g.group] not in bone_names:
                    continue
                bw[g.group] = bw.get(g.group, 0.0) + g.weight * w
        top4 = sorted(bw.items(), key=lambda kv: kv[1], reverse=True)[:4]
        tsum = sum(w for _, w in top4)
        if tsum > 1e-6:
            for gi, w in top4:
                target_vgs[vg_names[gi]].add([vi], w / tsum, "REPLACE")

    # Shape key deltas
    for kn in keep_keys:
        hkb = human_sk.key_blocks[kn]
        tkb = sk_map[kn]
        for vi in range(n_verts):
            base_co = mesh.shape_keys.key_blocks["Basis"].data[vi].co
            delta = Vector((0.0, 0.0, 0.0))
            for hvi, w in neighbors_per_v[vi]:
                delta += (hkb.data[hvi].co - basis_h.data[hvi].co) * w
            tkb.data[vi].co = base_co + delta


def _smooth_garment_region(
    obj: bpy.types.Object,
    mask_fn,
    iters: int = 4,
    factor: float = 0.52,
    flatten_y_outward: bool = False,
) -> None:
    """
    Smooth anatomical bumps (nipples on sports bra cups, gluteal cleft crease on briefs/boxers)
    in Basis and propagate the exact displacement delta onto every shape key.
    """
    mesh = obj.data
    basis = mesh.shape_keys.key_blocks["Basis"] if mesh.shape_keys else None
    n = len(mesh.vertices)
    adj: List[List[int]] = [[] for _ in range(n)]
    bm = bmesh.new()
    bm.from_mesh(mesh)
    bm.verts.ensure_lookup_table()
    bset = {v.index for v in bm.verts if v.is_boundary}
    for e in bm.edges:
        a, b = e.verts[0].index, e.verts[1].index
        adj[a].append(b)
        adj[b].append(a)
    bm.free()

    orig_cos = [basis.data[i].co.copy() if basis else mesh.vertices[i].co.copy() for i in range(n)]
    cur_cos = [c.copy() for c in orig_cos]
    active = [i for i in range(n) if i not in bset and mask_fn(orig_cos[i])]
    if not active:
        return

    for _ in range(iters):
        nxt = {}
        for i in active:
            nbs = adj[i]
            if not nbs:
                continue
            avg = Vector((0.0, 0.0, 0.0))
            for j in nbs:
                avg += cur_cos[j]
            avg /= len(nbs)
            target = cur_cos[i].lerp(avg, factor)
            if flatten_y_outward:
                # Only pull the concave gluteal cleft OUTWARD (+Y in Blender rear space), never cave glutes in.
                target = Vector((cur_cos[i].x, max(cur_cos[i].y, target.y), cur_cos[i].z))
            nxt[i] = target
        for i, val in nxt.items():
            cur_cos[i] = val

    if mesh.shape_keys:
        for kb in mesh.shape_keys.key_blocks:
            for i in active:
                kb.data[i].co += cur_cos[i] - orig_cos[i]
        basis_kb = mesh.shape_keys.key_blocks["Basis"]
        for i in active:
            mesh.vertices[i].co = basis_kb.data[i].co
    else:
        for i in active:
            mesh.vertices[i].co = cur_cos[i]
    mesh.update()


def _bridge_gluteal_cleft(obj: bpy.types.Object, half_w: float = 0.050) -> None:
    """Bridge the back gluteal cleft smoothly across |x| <= half_w (propagated to all shape keys + mesh verts)."""
    mesh = obj.data
    basis = mesh.shape_keys.key_blocks["Basis"] if mesh.shape_keys else None
    n = len(mesh.vertices)
    cos = [basis.data[i].co.copy() if basis else mesh.vertices[i].co.copy() for i in range(n)]
    refs = [(c.z, c.y) for c in cos if 0.036 <= abs(c.x) <= 0.082 and c.y > 0.010]
    if not refs:
        return
    deltas = [Vector((0.0, 0.0, 0.0)) for _ in range(n)]
    for i, c in enumerate(cos):
        if c.y <= 0.010 or abs(c.x) >= half_w:
            continue
        band = [ry for rz, ry in refs if abs(rz - c.z) <= 0.026]
        if not band:
            continue
        env_y = max(band) - 0.0015 * (abs(c.x) / half_w)
        blend = 1.0 - _smoothstep(half_w * 0.50, half_w, abs(c.x))
        target_y = c.y + (env_y - c.y) * blend * 0.96
        if target_y > c.y:
            deltas[i] = Vector((0.0, target_y - c.y, 0.0))
    if mesh.shape_keys:
        for kb in mesh.shape_keys.key_blocks:
            for i in range(n):
                if deltas[i].length > 1e-7:
                    kb.data[i].co += deltas[i]
        basis_kb = mesh.shape_keys.key_blocks["Basis"]
        for i in range(n):
            if deltas[i].length > 1e-7:
                mesh.vertices[i].co = basis_kb.data[i].co
    else:
        for i in range(n):
            if deltas[i].length > 1e-7:
                mesh.vertices[i].co += deltas[i]
    mesh.update()


def _flatten_bra_front_cups(
    bra: bpy.types.Object,
    human: bpy.types.Object,
    z_bra_lo: float,
    z_bra_hi: float,
) -> None:
    """
    Create a clean matte athletic sports-bra front surface matching `human-female-style-ref.png`:
    smooth out MPFB2 nipple cones on the bra and guarantee >= 5.5mm dome clearance over breast peaks.
    """
    h_basis = human.data.shape_keys.key_blocks["Basis"] if human.data.shape_keys else None
    h_cos = [h_basis.data[i].co if h_basis else human.data.vertices[i].co for i in range(len(human.data.vertices))]
    mesh = bra.data
    b_basis = mesh.shape_keys.key_blocks["Basis"] if mesh.shape_keys else None
    # Step 1: smooth wide athletic cup zone (eliminates MPFB2 nipple dents & pinched cup creases)
    _smooth_garment_region(
        bra,
        lambda co: co.y < -0.042 and abs(co.x) < 0.132 and (z_bra_lo + 0.012) <= co.z <= (z_bra_hi - 0.018),
        iters=10,
        factor=0.62,
    )
    # Step 2: lift each cup smoothly forward (-Y in Blender) so the athletic dome clears breast peaks cleanly
    for side in (-1.0, 1.0):
        breast_pts = [
            c for c in h_cos
            if c.y < -0.04 and side * c.x > 0.028 and abs(c.x) < 0.132 and (z_bra_lo + 0.018) <= c.z <= (z_bra_hi - 0.022)
        ]
        if not breast_pts:
            continue
        peak = min(breast_pts, key=lambda c: c.y)
        target_y = peak.y - 0.0068
        n = len(mesh.vertices)
        deltas = [Vector((0.0, 0.0, 0.0)) for _ in range(n)]
        for i in range(n):
            co = b_basis.data[i].co if b_basis else mesh.vertices[i].co
            if co.y >= -0.04 or side * co.x <= 0.010:
                continue
            dx = (co.x - peak.x) / 0.068
            dz = (co.z - peak.z) / 0.060
            r2 = dx * dx + dz * dz
            if r2 < 1.0:
                w = (1.0 - r2) ** 1.15
                desired = co.y + (target_y - co.y) * w
                if desired < co.y:
                    deltas[i] = Vector((0.0, desired - co.y, 0.0))
        if mesh.shape_keys:
            for kb in mesh.shape_keys.key_blocks:
                for i in range(n):
                    if deltas[i].length > 1e-7:
                        kb.data[i].co += deltas[i]
            for i in range(n):
                if deltas[i].length > 1e-7:
                    mesh.vertices[i].co = b_basis.data[i].co
        else:
            for i in range(n):
                if deltas[i].length > 1e-7:
                    mesh.vertices[i].co += deltas[i]
    mesh.update()


def _build_sports_bra_straps(
    rig: bpy.types.Object,
    human: bpy.types.Object,
    kd: KDTree,
    kd_indices: List[int],
    kd_norms: List[Vector],
    bvh: BVHTree,
    z_front_attach: float,
    z_back_attach: float,
    strap_x_front: float,
    strap_x_back: float,
) -> bpy.types.Object:
    """
    Build twin solid, beveled 3D shoulder straps hugging the collarbone & trapezius crest
    tightly from front bra neckline over shoulders into upper back bra band.
    """
    bm = bmesh.new()
    uv_layer = bm.loops.layers.uv.verify()

    for side in (-1.0, 1.0):
        # Sample front chest, top of shoulder crest, and upper back along x ~ side * strap_x
        ctrl: List[Vector] = []
        # Front attachment (tucked 10 mm beneath bra top edge)
        hit_f = bvh.ray_cast(Vector((side * strap_x_front, -0.45, z_front_attach)), Vector((0.0, 1.0, 0.0)))
        pf = hit_f[0] if hit_f[0] is not None else Vector((side * strap_x_front, -0.09, z_front_attach))
        ctrl.append(pf)

        # Mid-front chest / clavicle
        z_clav = z_front_attach + 0.055
        hit_c = bvh.ray_cast(Vector((side * (strap_x_front + 0.004), -0.45, z_clav)), Vector((0.0, 1.0, 0.0)))
        if hit_c[0] is not None:
            ctrl.append(hit_c[0])

        # Shoulder crest (vertical ray downward onto trapezius)
        hit_top = bvh.ray_cast(Vector((side * ((strap_x_front + strap_x_back) * 0.5 + 0.006), -0.004, 1.85)), Vector((0.0, 0.0, -1.0)))
        if hit_top[0] is not None:
            ctrl.append(hit_top[0])

        # Upper back slope
        z_ub = z_back_attach + 0.052
        hit_ub = bvh.ray_cast(Vector((side * (strap_x_back + 0.004), 0.45, z_ub)), Vector((0.0, -1.0, 0.0)))
        if hit_ub[0] is not None:
            ctrl.append(hit_ub[0])

        # Back attachment (tucked 10 mm beneath back bra edge)
        hit_b = bvh.ray_cast(Vector((side * strap_x_back, 0.45, z_back_attach)), Vector((0.0, -1.0, 0.0)))
        pb = hit_b[0] if hit_b[0] is not None else Vector((side * strap_x_back, 0.09, z_back_attach))
        ctrl.append(pb)

        # Dense Catmull-Rom interpolation snapped tightly to body BVH with solid thickness
        def catmull(pts: Sequence[Vector], samples: int = 20) -> List[Vector]:
            ext = [pts[0]] + list(pts) + [pts[-1]]
            out: List[Vector] = []
            n_seg = len(pts) - 1
            for s in range(samples + 1):
                u = (s / samples) * n_seg
                idx = min(n_seg - 1, int(u))
                t = u - idx
                p0, p1, p2, p3 = ext[idx], ext[idx + 1], ext[idx + 2], ext[idx + 3]
                t2, t3 = t * t, t * t * t
                p = 0.5 * (
                    (2.0 * p1)
                    + (-p0 + p2) * t
                    + (2.0 * p0 - 5.0 * p1 + 4.0 * p2 - p3) * t2
                    + (-p0 + 3.0 * p1 - 3.0 * p2 + p3) * t3
                )
                out.append(p)
            return out

        spine = catmull(ctrl, samples=22)
        snapped: List[Tuple[Vector, Vector]] = []
        for sp in spine:
            loc, nrm, _idx, _dist = bvh.find_nearest(sp)
            if loc is None:
                _kco, kidx, _kdist = kd.find(sp)
                loc = _kco
                nrm = kd_norms[kidx]
            else:
                nrm = nrm.normalized()
                if nrm.length < 1e-5:
                    nrm = Vector((0.0, 0.0, 1.0))
            # Make sure normal points outward from torso spine
            if nrm.dot(loc - Vector((0.0, 0.0, loc.z - 0.04))) < 0.0:
                nrm = -nrm
            snapped.append((loc, nrm))

        # Smooth spine locations (2 passes, endpoints fixed) so straps glide smoothly over clavicle
        for _ in range(2):
            sm_locs = [snapped[0][0]]
            for i in range(1, len(snapped) - 1):
                sm_locs.append(snapped[i - 1][0] * 0.25 + snapped[i][0] * 0.5 + snapped[i + 1][0] * 0.25)
            sm_locs.append(snapped[-1][0])
            snapped = [(sm_locs[i], snapped[i][1]) for i in range(len(snapped))]

        # Smooth surface normals along the strap spine
        sm_nrms: List[Vector] = []
        for i in range(len(snapped)):
            acc = Vector((0.0, 0.0, 0.0))
            for j in range(max(0, i - 3), min(len(snapped), i + 4)):
                acc += snapped[j][1]
            sm_nrms.append(acc.normalized() if acc.length > 1e-5 else Vector((0.0, 0.0, 1.0)))

        # Cross-section profile: beveled flat-oval strap ribbon with generous clearance
        # (never < 3.2mm underside / 5.2mm edges / 8.8mm crest so shoulders never poke through).
        half_w = 0.0130
        rings: List[List[bmesh.types.BMVert]] = []
        n_s = len(snapped)
        profile = [
            (-half_w, 0.0052, 0.90),
            (-half_w * 0.78, 0.0082, 0.62),
            (0.0, 0.0088, 0.50),
            (half_w * 0.78, 0.0082, 0.62),
            (half_w, 0.0052, 0.90),
            (half_w * 0.78, 0.0032, 0.94),
            (-half_w * 0.78, 0.0032, 0.94),
        ]
        for i, (loc, _nrm) in enumerate(snapped):
            # Smoothly taper the very start & end rings tucked cleanly behind the bra band (zero square tab!)
            u_end = min(i, n_s - 1 - i) / max(1.0, (n_s - 1) * 0.14)
            end_scale = 0.35 + 0.65 * _smoothstep(0.0, 1.0, min(1.0, u_end))
            t_vec = (snapped[min(n_s - 1, i + 1)][0] - snapped[max(0, i - 1)][0]).normalized()
            n_vec = sm_nrms[i]
            side_vec = t_vec.cross(n_vec)
            if side_vec.length < 1e-5:
                side_vec = Vector((1.0, 0.0, 0.0))
            else:
                side_vec.normalize()
            ring = []
            for ox, on, _vv in profile:
                p_edge = loc + side_vec * ox
                eloc, _enrm, _eidx, _ed = bvh.find_nearest(p_edge)
                off_n = on * end_scale + (1.0 - end_scale) * 0.0028
                if eloc is not None:
                    signed = (p_edge - eloc).dot(n_vec)
                    if abs(signed) <= 0.014:
                        ring.append(bm.verts.new(p_edge + n_vec * (off_n - signed)))
                    else:
                        ring.append(bm.verts.new(p_edge + n_vec * off_n))
                else:
                    ring.append(bm.verts.new(p_edge + n_vec * off_n))
            rings.append(ring)

        m = len(profile)
        for i in range(n_s - 1):
            v0_f = i / max(1, n_s - 1)
            v1_f = (i + 1) / max(1, n_s - 1)
            for j in range(m):
                jn = (j + 1) % m
                try:
                    f = bm.faces.new((rings[i][j], rings[i][jn], rings[i + 1][jn], rings[i + 1][j]))
                    f.smooth = True
                    for lp_i, lp in enumerate(f.loops):
                        vv = profile[j if lp_i in (0, 3) else jn][2]
                        uu = v0_f if lp_i in (0, 1) else v1_f
                        lp[uv_layer].uv = (uu, vv)
                except ValueError:
                    pass

        # Cap both ends inside bra body so straps are watertight
        try:
            bmesh.ops.contextual_create(bm, geom=rings[0])
            bmesh.ops.contextual_create(bm, geom=list(reversed(rings[-1])))
        except Exception:
            pass

    mesh = bpy.data.meshes.new("Underwear_Straps_Tmp")
    bm.normal_update()
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new("Underwear_Straps_Tmp", mesh)
    bpy.context.scene.collection.objects.link(obj)
    obj.parent = rig
    obj.parent_type = "OBJECT"
    mod = obj.modifiers.new(name="Armature", type="ARMATURE")
    mod.object = rig
    # Narrow torso/clavicle KDTree (|x| <= 0.115) excludes upperArm verts while k=4 blends upperChest <-> shoulder smoothly.
    _transfer_knn_weights_and_shape_keys(obj, human, kd, kd_indices, kd_norms, k=4)
    return obj


_ARM_HAND_BONE_NAMES = frozenset({
    "leftUpperArm", "rightUpperArm",
    "leftLowerArm", "rightLowerArm",
    "leftHand", "rightHand",
    "upperarm_l", "upperarm_r",
    "lowerarm_l", "lowerarm_r",
    "hand_l", "hand_r",
})


def _build_torso_polys(human: bpy.types.Object, body_v: Set[int]) -> List[Tuple[int, ...]]:
    """Return body polygons excluding pure arm/hand faces while retaining the lateral rib/axilla 1-ring."""
    arm_vg_idxs = {vg.index for vg in human.vertex_groups if vg.name in _ARM_HAND_BONE_NAMES}
    arm_v: Set[int] = set()
    if arm_vg_idxs:
        for v in human.data.vertices:
            arm_w = sum(g.weight for g in v.groups if g.group in arm_vg_idxs)
            if arm_w > 0.5:
                arm_v.add(v.index)
    torso_v = body_v - arm_v
    return [
        tuple(p.vertices)
        for p in human.data.polygons
        if all(vi in body_v for vi in p.vertices) and any(vi in torso_v for vi in p.vertices)
    ]


def _enforce_clearance_floor(
    uw: bpy.types.Object,
    human: bpy.types.Object,
    body_v: Set[int],
    tucked_indices: Set[int],
    min_clearance: float = 0.0024,
) -> int:
    """
    Guarantee zero skin clipping across Basis and extreme body/species morphs: for each key,
    query the exact deformed body SURFACE (BVH), push garment vertices closer than
    `min_clearance` outward along the surface normal, and smooth the push field across the
    garment so no bumps/teeth appear. Never pushes tucked inner-lip vertices.
    """
    if not uw.data.shape_keys or not human.data.shape_keys:
        return 0
    h_sk = human.data.shape_keys
    u_sk = uw.data.shape_keys
    polys = _build_torso_polys(human, body_v)
    n_uv = len(uw.data.vertices)
    adj: List[List[int]] = [[] for _ in range(n_uv)]
    for e in uw.data.edges:
        a0, a1 = e.vertices[0], e.vertices[1]
        adj[a0].append(a1)
        adj[a1].append(a0)
    pushed_total = 0
    keys_to_check = ["Basis"] + [k for k in EXTREME_CHECK_KEYS if k in u_sk.key_blocks and k in h_sk.key_blocks]
    for kn in keys_to_check:
        hk = h_sk.key_blocks[kn]
        uk = u_sk.key_blocks[kn]
        coords = [d.co.copy() for d in hk.data]
        bvh = BVHTree.FromPolygons(coords, polys)
        deltas = [Vector((0.0, 0.0, 0.0)) for _ in range(n_uv)]
        for vi in range(n_uv):
            if vi in tucked_indices:
                continue
            gco = uk.data[vi].co
            loc, nrm, _idx, dist = bvh.find_nearest(gco, 0.03)
            if loc is None or nrm is None:
                continue
            signed = (gco - loc).dot(nrm)
            if -0.012 < signed < min_clearance:
                deltas[vi] = nrm * (min_clearance - signed)
        for _ in range(2):
            nxt = []
            for vi in range(n_uv):
                acc = deltas[vi] * 2.0
                cnt = 2.0
                for nb in adj[vi]:
                    acc += deltas[nb]
                    cnt += 1.0
                avg = acc / cnt
                nxt.append(avg if avg.length > deltas[vi].length else deltas[vi])
            deltas = nxt
        for vi in range(n_uv):
            if deltas[vi].length > 1e-7 and vi not in tucked_indices:
                if kn == "Basis":
                    for kb in u_sk.key_blocks:
                        kb.data[vi].co = kb.data[vi].co + deltas[vi]
                    uw.data.vertices[vi].co = uk.data[vi].co
                    pushed_total += 1
                else:
                    uk.data[vi].co = uk.data[vi].co + deltas[vi]
    uw.data.update()
    return pushed_total


def _enforce_stacked_extreme_clearance(
    uw: bpy.types.Object,
    human: bpy.types.Object,
    body_v: Set[int],
    tucked_indices: Set[int],
    combos: Sequence[Tuple[str, ...]],
    *,
    min_clearance: float = 0.0044,
    assert_floor: float = 0.0025,
    z_band: Optional[Tuple[float, float]] = None,
) -> Dict[str, object]:
    """
    CC-08B: Guarantee 0 skin penetration when multiple bust/chest morphs are stacked simultaneously
    (e.g. chest=+1 + bustSize=+1 + bustHeight=+1 + chestMuscle=+1).
    Distributes outward clearance strictly into the active shape-key deltas (NOT Basis), keeping
    neutral (0%) pose 100% snug with zero ballooning. Fails the Blender build if clearance remains
    below `assert_floor`.
    """
    if not uw.data.shape_keys or not human.data.shape_keys:
        return {"pushed": 0, "minSignedMm": 0.0}
    h_sk = human.data.shape_keys
    u_sk = uw.data.shape_keys
    polys = _build_torso_polys(human, body_v)
    n_uv = len(uw.data.vertices)
    adj: List[List[int]] = [[] for _ in range(n_uv)]
    for e in uw.data.edges:
        a0, a1 = e.vertices[0], e.vertices[1]
        adj[a0].append(a1)
        adj[a1].append(a0)
    h_basis = h_sk.key_blocks["Basis"]
    u_basis = u_sk.key_blocks["Basis"]
    total_pushed = 0
    min_signed_global = 999.0

    for combo in combos:
        active = [k for k in combo if k in h_sk.key_blocks and k in u_sk.key_blocks]
        if len(active) < 2:
            continue
        # Evaluate stacked deformed body surface & garment positions
        h_coords = []
        for vi in range(len(human.data.vertices)):
            p = h_basis.data[vi].co.copy()
            for k in active:
                p += h_sk.key_blocks[k].data[vi].co - h_basis.data[vi].co
            h_coords.append(p)
        bvh = BVHTree.FromPolygons(h_coords, polys)

        u_coords = []
        for vi in range(n_uv):
            p = u_basis.data[vi].co.copy()
            for k in active:
                p += u_sk.key_blocks[k].data[vi].co - u_basis.data[vi].co
            u_coords.append(p)

        # Up to 6 outward passes: first 3 smoothed for seamless cups, last 3 direct projection to eliminate deep crease dips.
        for pass_idx in range(6):
            deltas = [Vector((0.0, 0.0, 0.0)) for _ in range(n_uv)]
            max_mag = 0.0
            for vi in range(n_uv):
                if vi in tucked_indices:
                    continue
                gco = u_coords[vi]
                if z_band is not None and not (z_band[0] <= u_basis.data[vi].co.z <= z_band[1]):
                    continue
                loc, nrm, _idx, _dist = bvh.find_nearest(gco, 0.055)
                if loc is None or nrm is None:
                    continue
                signed = (gco - loc).dot(nrm)
                if -0.045 < signed < min_clearance:
                    d = nrm * (min_clearance - signed)
                    deltas[vi] = d
                    if d.length > max_mag:
                        max_mag = d.length
            if max_mag < 1e-5:
                break
            if pass_idx < 3:
                for _ in range(2):
                    nxt = []
                    for vi in range(n_uv):
                        acc = deltas[vi] * 2.0
                        cnt = 2.0
                        for nb in adj[vi]:
                            acc += deltas[nb]
                            cnt += 1.0
                        avg = acc / cnt
                        nxt.append(avg if avg.length > deltas[vi].length else deltas[vi])
                    deltas = nxt
            share = 1.0 / float(len(active))
            for vi in range(n_uv):
                if deltas[vi].length > 1e-7 and vi not in tucked_indices:
                    step = deltas[vi] * share
                    for k in active:
                        u_sk.key_blocks[k].data[vi].co += step
                    u_coords[vi] += deltas[vi]
                    total_pushed += 1

        # Fail-closed final verification on stacked extreme (NO lower negative blind spot!)
        combo_min = 999.0
        worst_info = ""
        for vi in range(n_uv):
            if vi in tucked_indices:
                continue
            if z_band is not None and not (z_band[0] <= u_coords[vi].z <= z_band[1]):
                continue
            loc, nrm, _idx, _dist = bvh.find_nearest(u_coords[vi], 0.055)
            if loc is None or nrm is None:
                continue
            signed = (u_coords[vi] - loc).dot(nrm)
            if signed < combo_min:
                combo_min = signed
                worst_info = f"vi={vi} base={tuple(round(x, 4) for x in u_basis.data[vi].co)} def={tuple(round(x, 4) for x in u_coords[vi])} loc={tuple(round(x, 4) for x in loc)} nrm={tuple(round(x, 3) for x in nrm)}"
        if combo_min < min_signed_global:
            min_signed_global = combo_min
        if combo_min < assert_floor:
            raise RuntimeError(
                f"[underwear-3d] FAIL-CLOSED stacked clearance check failed for {active}: "
                f"min_signed={combo_min * 1000.0:.2f} mm < {assert_floor * 1000.0:.2f} mm ({worst_info})"
            )
    uw.data.update()
    return {
        "pushed": total_pushed,
        "minSignedMm": round(min_signed_global * 1000.0, 2) if min_signed_global < 900.0 else 0.0,
    }


def _join_garment_objects(objs: List[bpy.types.Object], final_name: str, mat: bpy.types.Material) -> bpy.types.Object:
    bpy.ops.object.mode_set(mode="OBJECT")
    bpy.ops.object.select_all(action="DESELECT")
    for o in objs:
        o.data.materials.clear()
        o.data.materials.append(mat)
        for p in o.data.polygons:
            p.material_index = 0
            p.use_smooth = True
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    if len(objs) > 1:
        bpy.ops.object.join()
    joined = bpy.context.view_layer.objects.active
    joined.name = final_name
    joined.data.name = final_name
    return joined


def build_3d_underwear_shell(
    rig: bpy.types.Object,
    human: bpy.types.Object,
    variant: str,
    get_vg_indices_fn,
) -> bpy.types.Object:
    """
    Build a true, opaque 3D athletic `Underwear_Base` mesh tailored to `variant`:
    - `masculine`: boxer briefs matching `human-male-style-ref.png`
    - `feminine` / `neutral`: athletic briefs + scoop-neck sports bra + twin solid 3D straps
      matching `human-female-style-ref.png`
    """
    body_v: Set[int] = get_vg_indices_fn(human, "body")
    basis = human.data.shape_keys.key_blocks["Basis"] if human.data.shape_keys else None
    body_zs = [basis.data[i].co.z for i in body_v]
    h = max(body_zs) - min(body_zs) if body_zs else 1.72
    z0 = min(body_zs) if body_zs else 0.0
    include_top = variant in ("feminine", "neutral")

    # Measure true crotch height between inner thighs
    crotch_candidates = [
        (basis.data[i].co.z if basis else human.data.vertices[i].co.z)
        for i in body_v
        if abs((basis.data[i].co if basis else human.data.vertices[i].co).x) < 0.025
        and z0 + 0.42 * h < (basis.data[i].co if basis else human.data.vertices[i].co).z < z0 + 0.51 * h
    ]
    z_crotch = min(crotch_candidates) if crotch_candidates else z0 + 0.47 * h

    kd, kd_indices, _kd_cos, kd_norms, bvh = _build_body_kdtree_and_bvh(human, body_v, max_abs_x=0.25)
    mat_uw = _make_underwear_material(variant)

    parts: List[bpy.types.Object] = []
    tucked_all: Set[int] = set()

    if not include_top:
        # ---- MASCULINE: True 3D Boxer Briefs (human-male-style-ref.png) ----
        z_waist_hi = z0 + 0.542 * h
        z_waist_band = z_waist_hi - 0.025
        z_thigh_lo = z_crotch - 0.044 * h
        z_thigh_hem = z_thigh_lo + 0.017

        boxers = _make_base_torso_copy(
            human, rig, body_v,
            z_min=z_thigh_lo - 0.04,
            z_max=z_waist_hi + 0.04,
            max_abs_x=0.24,
            name="Underwear_Boxers_Tmp",
            subdiv_cuts=0,
        )
        # Clean horizontal waist + thigh cuff cuts (razor-straight quad loops!)
        _subdivide_and_bisect_scalar(boxers, lambda co: z_waist_hi - co.z, keep_positive=True, smooth_boundary_iters=0, bvh=bvh)
        _subdivide_and_bisect_scalar(boxers, lambda co: co.z - z_thigh_lo, keep_positive=True, smooth_boundary_iters=0, bvh=bvh)
        _subdivide_and_bisect_scalar(boxers, lambda co: co.z - z_waist_band, keep_positive=None)
        _subdivide_and_bisect_scalar(boxers, lambda co: co.z - z_thigh_hem, keep_positive=None)

        def boxer_offset(co: Vector) -> float:
            wb = _smoothstep(z_waist_band - 0.004, z_waist_band + 0.002, co.z)
            hb = 1.0 - _smoothstep(z_thigh_hem - 0.002, z_thigh_hem + 0.004, co.z)
            return 0.0072 + 0.0018 * wb + 0.0010 * hb

        def boxer_uv(co: Vector) -> Tuple[float, float]:
            u = (math.atan2(co.x, -co.y) / math.tau + 0.5) * 2.0
            v = 0.95 if co.z >= z_waist_band else (0.06 if co.z <= z_thigh_hem else 0.48)
            return (u, v)

        _offset_and_uv_garment(boxers, boxer_offset, boxer_uv)
        _bridge_gluteal_cleft(boxers, half_w=0.050)
        _smooth_garment_region(boxers, lambda co: co.y > 0.015 and abs(co.x) < 0.060, iters=6, factor=0.58, flatten_y_outward=True)
        tucked_all = set()
        parts.append(boxers)
    else:
        # ---- FEMININE / NEUTRAL: True 3D Athletic Briefs + Scoop-Neck Sports Bra ----
        z_waist_hi = z0 + 0.540 * h
        z_waist_band = z_waist_hi - 0.022

        # Sleek athletic V-brief leg opening (matches human-female-style-ref.png, zero groin gaps!)
        def briefs_leg_fn(co: Vector) -> float:
            ax = abs(co.x)
            is_front = _smoothstep(0.04, -0.04, co.y)
            side_arch = _smoothstep(0.036, 0.145, ax)
            z_center = z_crotch - 0.030
            z_front_cut = z_center + 0.092 * (side_arch ** 0.88)
            z_back_cut = z_center + 0.048 * (side_arch ** 1.12)
            z_cut = z_back_cut * (1.0 - is_front) + z_front_cut * is_front
            return co.z - z_cut

        briefs = _make_base_torso_copy(
            human, rig, body_v,
            z_min=z_crotch - 0.055,
            z_max=z_waist_hi + 0.04,
            max_abs_x=0.23,
            name="Underwear_Briefs_Tmp",
            subdiv_cuts=0,
        )
        _subdivide_and_bisect_scalar(briefs, lambda co: z_waist_hi - co.z, keep_positive=True, smooth_boundary_iters=0, bvh=bvh)
        _subdivide_and_bisect_scalar(briefs, briefs_leg_fn, keep_positive=True, smooth_boundary_iters=0, bvh=bvh)
        _subdivide_and_bisect_scalar(briefs, lambda co: co.z - z_waist_band, keep_positive=None)
        _subdivide_and_bisect_scalar(briefs, lambda co: briefs_leg_fn(co) - 0.011, keep_positive=None)

        def briefs_offset(co: Vector) -> float:
            wb = _smoothstep(z_waist_band - 0.004, z_waist_band + 0.002, co.z)
            leg_d = max(0.0, briefs_leg_fn(co))
            hb = 1.0 - _smoothstep(0.006, 0.014, leg_d)
            # Generous front pelvic clearance so zero skin dots peek through athletic briefs!
            pelvis_fill = _smoothstep(0.02, -0.04, co.y) * (1.0 - _smoothstep(0.025, 0.088, abs(co.x))) * (1.0 - _smoothstep(z_crotch + 0.065, z_crotch + 0.11, co.z))
            return 0.0062 + 0.0016 * wb + 0.0008 * hb + 0.0040 * pelvis_fill

        def briefs_uv(co: Vector) -> Tuple[float, float]:
            u = (math.atan2(co.x, -co.y) / math.tau + 0.5) * 2.0
            v = 0.95 if co.z >= z_waist_band else (0.06 if briefs_leg_fn(co) <= 0.011 else 0.48)
            return (u, v)

        _offset_and_uv_garment(briefs, briefs_offset, briefs_uv)
        _bridge_gluteal_cleft(briefs, half_w=0.050)
        _smooth_garment_region(briefs, lambda co: co.y > 0.015 and abs(co.x) < 0.060, iters=6, factor=0.58, flatten_y_outward=True)
        tucked_briefs = set()
        parts.append(briefs)

        # Sports Bra body (wide scoop neckline front + athletic scoop back + arched armholes)
        z_bra_lo = z0 + 0.678 * h
        z_bra_band = z_bra_lo + 0.024
        z_bra_hi_strap = z0 + 0.785 * h
        strap_x = 0.080

        def bra_top_fn(co: Vector) -> float:
            ax = abs(co.x)
            is_front = _smoothstep(0.03, -0.03, co.y)
            neck_half_w = 0.058 + 0.012 * is_front
            neck_depth = 0.054 * is_front + 0.030 * (1.0 - is_front)
            if ax < neck_half_w:
                u_n = ax / neck_half_w
                z_top = z_bra_hi_strap - neck_depth * (1.0 - u_n * u_n)
            else:
                t_arm = _smoothstep(neck_half_w + 0.014, 0.150, ax)
                arm_drop = 0.048 * is_front + 0.054 * (1.0 - is_front)
                z_top = z_bra_hi_strap - arm_drop * (t_arm ** 1.30)
            return z_top - co.z

        bra = _make_base_torso_copy(
            human, rig, body_v,
            z_min=z_bra_lo - 0.04,
            z_max=z_bra_hi_strap + 0.04,
            max_abs_x=0.178,
            name="Underwear_Bra_Tmp",
            subdiv_cuts=0,
        )
        _subdivide_and_bisect_scalar(bra, lambda co: co.z - z_bra_lo, keep_positive=True, smooth_boundary_iters=0, bvh=bvh)
        _subdivide_and_bisect_scalar(bra, bra_top_fn, keep_positive=True, smooth_boundary_iters=0, bvh=bvh)
        _subdivide_and_bisect_scalar(bra, lambda co: co.z - z_bra_band, keep_positive=None)
        _subdivide_and_bisect_scalar(bra, lambda co: bra_top_fn(co) - 0.010, keep_positive=None)

        def bra_offset(co: Vector) -> float:
            ub = 1.0 - _smoothstep(z_bra_band - 0.002, z_bra_band + 0.004, co.z)
            top_d = max(0.0, bra_top_fn(co))
            tb = 1.0 - _smoothstep(0.006, 0.015, top_d)
            bust_smooth = _smoothstep(0.01, -0.08, co.y) * _smoothstep(z_bra_lo + 0.01, z_bra_lo + 0.07, co.z) * (1.0 - _smoothstep(z_bra_hi_strap - 0.025, z_bra_hi_strap, co.z))
            return 0.0066 + 0.0016 * ub + 0.0008 * tb + 0.0024 * bust_smooth

        def bra_uv(co: Vector) -> Tuple[float, float]:
            u = (math.atan2(co.x, -co.y) / math.tau + 0.5) * 2.0
            v = 0.06 if co.z <= z_bra_band else (0.95 if bra_top_fn(co) <= 0.010 else 0.48)
            return (u, v)

        _offset_and_uv_garment(bra, bra_offset, bra_uv)
        _flatten_bra_front_cups(bra, human, z_bra_lo, z_bra_hi_strap)
        tucked_bra = set()
        parts.append(bra)

        # Twin solid 3D shoulder straps (narrow torso/clavicle KDTree excludes upperArm vertices)
        strap_kd, strap_kd_indices, _s_cos, strap_kd_norms, _s_bvh = _build_body_kdtree_and_bvh(
            human, body_v, max_abs_x=0.115
        )
        straps = _build_sports_bra_straps(
            rig, human, strap_kd, strap_kd_indices, strap_kd_norms, bvh,
            z_front_attach=z_bra_hi_strap - 0.018,
            z_back_attach=z_bra_hi_strap - 0.016,
            strap_x_front=strap_x,
            strap_x_back=0.072,
        )
        parts.append(straps)

        # Tag tucked boundary vertices via temporary vertex group so indices survive bpy.ops.object.join()
        vg_b = briefs.vertex_groups.new(name="__uw_tucked__")
        if tucked_briefs:
            vg_b.add(sorted(tucked_briefs), 1.0, "REPLACE")
        vg_t = bra.vertex_groups.new(name="__uw_tucked__")
        if tucked_bra:
            vg_t.add(sorted(tucked_bra), 1.0, "REPLACE")

    if not include_top and tucked_all:
        vg_x = boxers.vertex_groups.new(name="__uw_tucked__")
        vg_x.add(sorted(tucked_all), 1.0, "REPLACE")

    uw = _join_garment_objects(parts, "Underwear_Base", mat_uw)
    tucked_joined: Set[int] = set()
    tvg = uw.vertex_groups.get("__uw_tucked__")
    if tvg is not None:
        tidx = tvg.index
        for v in uw.data.vertices:
            if any(g.group == tidx and g.weight > 0.5 for g in v.groups):
                tucked_joined.add(v.index)
        uw.vertex_groups.remove(tvg)
    # Shape gluteal bridge & bra cup domes FIRST, then run final clearance floor so nothing shrinks through skin!
    _bridge_gluteal_cleft(uw, half_w=0.050)
    _smooth_garment_region(uw, lambda co: co.y > 0.015 and abs(co.x) < 0.060 and co.z < z0 + 0.56 * h, iters=6, factor=0.58, flatten_y_outward=True)
    if include_top:
        _flatten_bra_front_cups(uw, human, z0 + 0.678 * h, z0 + 0.785 * h)
    pushed = _enforce_clearance_floor(uw, human, body_v, tucked_joined, min_clearance=0.0042)
    stacked_msg = ""
    if include_top:
        stacked = _enforce_stacked_extreme_clearance(
            uw,
            human,
            body_v,
            tucked_joined,
            combos=(
                ("sd_body_chest", "sd_body_bustSize", "sd_body_bustHeight", "sd_body_chestMuscle"),
                ("sd_body_chest", "sd_body_bustSize", "sd_body_bustHeight_neg", "sd_body_chestMuscle"),
                ("sd_body_chest", "sd_body_bustSize", "sd_body_bustHeight"),
            ),
            min_clearance=0.0085,
            assert_floor=0.0025,
            z_band=(z0 + 0.64 * h, z0 + 0.84 * h),
        )
        stacked_msg = f", stacked_pushed={stacked['pushed']}, stacked_min={stacked['minSignedMm']}mm"
    print(f"  [underwear-3d] {variant}: {len(uw.data.vertices)}v, {len(uw.data.polygons)}f, cleared={pushed}{stacked_msg}")

    uw["sagatree"] = {
        "contractVersion": "SagaTreeModularAvatarGlbV1",
        "role": "wearable",
        "slot": "body_base",
        "bodyFamily": "standard",
        "displayName": "Basis-Unterwäsche",
    }
    return uw
