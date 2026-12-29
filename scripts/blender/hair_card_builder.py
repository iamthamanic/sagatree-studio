#!/usr/bin/env python3
"""
hair_card_builder — CC-08A Multi-Layer Curved Stylized Hair-Card Geometry Builder.

Builds real game-ready layered hair cards + tight opaque scalp under-shell (0% scalp holes
even on violet/dark fantasy skin, 0% frontal/eye verts in CC-06 eye box at rest & 33/67 mix).

Material naming contract (picked up automatically by `avatar-creator-shader-hair.ts`):
- `Hair_3D_Scalp_Tintable` / `Beard_3D_Scalp_Tintable`: opaque tight base under-volume
- `Hair_Card_Strand_Tintable` / `Beard_Card_Strand_Tintable`: glTF `alphaMode="MASK"`
  (`alphaCutoff=0.42`, `doubleSided=True`), upgraded at runtime to `SOLAVIS-05` `alpha-hash`
  with live 3-color tinting, Kajiya-Kay sheen & Soft-Toon sync.
- `Hair_Neon_Accent`: glowing tech cuff on `ponytail-tech` (excluded from hair tinting).

0 Meshy credits, 100% CC0-1.0.
"""
from __future__ import annotations

import math
import random
import zlib
from pathlib import Path
from typing import Dict, List, Optional, Sequence, Tuple

import bmesh
import bpy
from mathutils import Matrix, Vector
from mathutils.kdtree import KDTree

ATLAS_DIR = Path("/tmp/sagatree-cc03-tex-cache/hair_cards")
CARD_COLS = 6


def _clamp01(v: float) -> float:
    return max(0.0, min(1.0, v))


def _body_skin_indices(body: bpy.types.Object) -> set[int]:
    vg = body.vertex_groups.get("body")
    if vg is None:
        return set(range(len(body.data.vertices)))
    gi = vg.index
    return {v.index for v in body.data.vertices if any(g.group == gi and g.weight > 0.1 for g in v.groups)}


def _build_body_kdtree(body: bpy.types.Object) -> Tuple[KDTree, List[Vector], List[Vector]]:
    mw = body.matrix_world
    nmat = mw.to_3x3().inverted_safe().transposed()
    basis = body.data.shape_keys.key_blocks["Basis"] if body.data.shape_keys else None
    allowed = _body_skin_indices(body)
    pts: List[Tuple[int, Vector, Vector]] = []
    for vi, v in enumerate(body.data.vertices):
        if vi not in allowed:
            continue
        co = mw @ (basis.data[vi].co if basis is not None else v.co)
        no = (nmat @ v.normal).normalized()
        pts.append((vi, co, no))
    kd = KDTree(len(pts))
    cos: List[Vector] = []
    nrms: List[Vector] = []
    for k, (_vi, co, no) in enumerate(pts):
        kd.insert(co, k)
        cos.append(co)
        nrms.append(no)
    kd.balance()
    return kd, cos, nrms


def _sample_spline(ctrl: Sequence[Vector], steps: int) -> List[Vector]:
    """Catmull-Rom spline sampling across control points."""
    n = len(ctrl)
    if n < 2:
        return list(ctrl)
    if n == 2:
        return [ctrl[0].lerp(ctrl[1], i / max(1, steps)) for i in range(steps + 1)]
    pts: List[Vector] = []
    segs = n - 1
    for i in range(steps + 1):
        u = (i / max(1, steps)) * segs
        idx = min(segs - 1, int(u))
        t = u - idx
        p0 = ctrl[max(0, idx - 1)]
        p1 = ctrl[idx]
        p2 = ctrl[idx + 1]
        p3 = ctrl[min(n - 1, idx + 2)]
        t2 = t * t
        t3 = t2 * t
        p = 0.5 * (
            (2.0 * p1)
            + (-p0 + p2) * t
            + (2.0 * p0 - 5.0 * p1 + 4.0 * p2 - p3) * t2
            + (-p0 + 3.0 * p1 - 3.0 * p2 + p3) * t3
        )
        pts.append(p)
    return pts


def _load_image_cached(path: Path, colorspace: str, allowed_root: Optional[Path] = None) -> bpy.types.Image:
    if path.is_symlink():
        raise ValueError(f"Refusing symlinked hair-card texture: {path}")
    resolved = path.resolve()
    if allowed_root is not None and not resolved.is_relative_to(allowed_root.resolve()):
        raise ValueError(f"Hair-card texture escapes cache directory: {path}")
    if not resolved.is_file():
        raise FileNotFoundError(f"Missing hair-card atlas texture: {resolved}")
    for img in bpy.data.images:
        if img.filepath and Path(img.filepath).resolve() == resolved:
            img.colorspace_settings.name = colorspace
            return img
    img = bpy.data.images.load(str(resolved), check_existing=True)
    img.colorspace_settings.name = colorspace
    try:
        img.pack()
    except RuntimeError:
        pass
    return img


def make_hair_card_material(name: str, atlas_dir: Path = ATLAS_DIR) -> bpy.types.Material:
    """Create glTF-exportable alpha-masked hair-card PBR material (upgraded to alpha-hash in Solavis)."""
    existing = bpy.data.materials.get(name)
    if existing is not None:
        return existing
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    mat.use_backface_culling = False
    if hasattr(mat, "blend_method"):
        mat.blend_method = "CLIP"
    if hasattr(mat, "alpha_threshold"):
        mat.alpha_threshold = 0.42
    nt = mat.node_tree
    nt.nodes.clear()

    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.inputs["Base Color"].default_value = (1.0, 1.0, 1.0, 1.0)
    bsdf.inputs["Roughness"].default_value = 0.72
    if "Specular IOR Level" in bsdf.inputs:
        bsdf.inputs["Specular IOR Level"].default_value = 0.32
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])

    albedo_path = atlas_dir / "hair_card_albedo_alpha.png"
    normal_path = atlas_dir / "hair_card_normal.jpg"
    orm_path = atlas_dir / "hair_card_orm.jpg"

    if albedo_path.exists():
        tex_a = nt.nodes.new("ShaderNodeTexImage")
        tex_a.image = _load_image_cached(albedo_path, "sRGB", atlas_dir)
        tex_a.extension = "CLIP"
        nt.links.new(tex_a.outputs["Color"], bsdf.inputs["Base Color"])
        # Route alpha through threshold math -> Blender glTF exporter sets alphaMode="MASK", alphaCutoff=0.42
        nt.links.new(tex_a.outputs["Alpha"], bsdf.inputs["Alpha"])
    else:
        raise FileNotFoundError(f"Missing hair-card albedo/alpha atlas: {albedo_path}")

    if orm_path.exists():
        tex_orm = nt.nodes.new("ShaderNodeTexImage")
        tex_orm.image = _load_image_cached(orm_path, "Non-Color", atlas_dir)
        sep = nt.nodes.new("ShaderNodeSeparateColor")
        nt.links.new(tex_orm.outputs["Color"], sep.inputs["Color"])
        nt.links.new(sep.outputs["Green"], bsdf.inputs["Roughness"])
        # glTF ORM occlusion hook via dummy mix node recognized by Blender exporter
        gltf_settings = bpy.data.node_groups.get("glTF Material Output")
        if gltf_settings is None:
            gltf_settings = bpy.data.node_groups.new("glTF Material Output", "ShaderNodeTree")
            gltf_settings.interface.new_socket("Occlusion", in_out="INPUT", socket_type="NodeSocketFloat")
        gn = nt.nodes.new("ShaderNodeGroup")
        gn.node_tree = gltf_settings
        nt.links.new(sep.outputs["Red"], gn.inputs["Occlusion"])

    if normal_path.exists():
        tex_n = nt.nodes.new("ShaderNodeTexImage")
        tex_n.image = _load_image_cached(normal_path, "Non-Color", atlas_dir)
        nmap = nt.nodes.new("ShaderNodeNormalMap")
        nmap.inputs["Strength"].default_value = 0.72
        nt.links.new(tex_n.outputs["Color"], nmap.inputs["Color"])
        nt.links.new(nmap.outputs["Normal"], bsdf.inputs["Normal"])

    return mat


def make_opaque_scalp_material(name: str, atlas_dir: Path = ATLAS_DIR) -> bpy.types.Material:
    """Opaque root-toned scalp under-shell matching the hair cards seamlessly (0 scalp holes!)."""
    existing = bpy.data.materials.get(name)
    if existing is not None:
        return existing
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.inputs["Base Color"].default_value = (0.42, 0.41, 0.40, 1.0)
    bsdf.inputs["Roughness"].default_value = 0.84
    if "Specular IOR Level" in bsdf.inputs:
        bsdf.inputs["Specular IOR Level"].default_value = 0.14
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])

    orm_path = atlas_dir / "hair_card_orm.jpg"
    normal_path = atlas_dir / "hair_card_normal.jpg"
    if orm_path.exists():
        tex_orm = nt.nodes.new("ShaderNodeTexImage")
        tex_orm.image = _load_image_cached(orm_path, "Non-Color", atlas_dir)
        sep = nt.nodes.new("ShaderNodeSeparateColor")
        nt.links.new(tex_orm.outputs["Color"], sep.inputs["Color"])
        nt.links.new(sep.outputs["Green"], bsdf.inputs["Roughness"])
        gltf_settings = bpy.data.node_groups.get("glTF Material Output")
        if gltf_settings is None:
            gltf_settings = bpy.data.node_groups.new("glTF Material Output", "ShaderNodeTree")
            gltf_settings.interface.new_socket("Occlusion", in_out="INPUT", socket_type="NodeSocketFloat")
        gn = nt.nodes.new("ShaderNodeGroup")
        gn.node_tree = gltf_settings
        nt.links.new(sep.outputs["Red"], gn.inputs["Occlusion"])
    if normal_path.exists():
        tex_n = nt.nodes.new("ShaderNodeTexImage")
        tex_n.image = _load_image_cached(normal_path, "Non-Color", atlas_dir)
        nmap = nt.nodes.new("ShaderNodeNormalMap")
        nmap.inputs["Strength"].default_value = 0.35
        nt.links.new(tex_n.outputs["Color"], nmap.inputs["Color"])
        nt.links.new(nmap.outputs["Normal"], bsdf.inputs["Normal"])
    return mat


def _add_card_strip(
    bm: bmesh.types.BMesh,
    pts: Sequence[Vector],
    widths: Sequence[float],
    ref_center: Vector,
    col_idx: int,
    *,
    camber: float = 0.22,
    flip_u: bool = False,
    normal_override: Optional[Sequence[Vector]] = None,
    v_start: float = 0.99,
    v_end: float = 0.01,
) -> None:
    """Emit a smooth 3-column cambered curved hair-card strip mapped to atlas column `col_idx`."""
    uv_layer = bm.loops.layers.uv.verify()
    n = len(pts)
    if n < 2:
        return
    u0 = (col_idx + 0.14) / float(CARD_COLS)
    u1 = (col_idx + 0.86) / float(CARD_COLS)
    if flip_u:
        u0, u1 = u1, u0
    u_mid = (u0 + u1) * 0.5

    rows: List[Tuple[bmesh.types.BMVert, bmesh.types.BMVert, bmesh.types.BMVert]] = []
    for i in range(n):
        p = pts[i]
        if i == 0:
            tangent = (pts[1] - pts[0]).normalized()
        elif i == n - 1:
            tangent = (pts[-1] - pts[-2]).normalized()
        else:
            tangent = (pts[i + 1] - pts[i - 1]).normalized()
        if normal_override is not None:
            out_n = normal_override[i].normalized()
        else:
            out_n = p - ref_center
            if out_n.length < 1e-5:
                out_n = Vector((0.0, -1.0, 0.2))
            out_n.normalize()
        side = tangent.cross(out_n)
        if side.length < 1e-5:
            side = Vector((1.0, 0.0, 0.0))
        else:
            side.normalize()
        # Re-orthogonalize outward normal cleanly
        out_n = side.cross(tangent).normalized()
        hw = max(0.002, widths[i] * 0.5)
        arch = hw * camber
        v_l = bm.verts.new(p - side * hw - out_n * arch * 0.45)
        v_m = bm.verts.new(p + out_n * arch * 0.55)
        v_r = bm.verts.new(p + side * hw - out_n * arch * 0.45)
        rows.append((v_l, v_m, v_r))

    for i in range(n - 1):
        # Default root at Blender V=0.99 (image top), tip at V=0.01 (image bottom)
        v0 = v_start + (v_end - v_start) * (i / max(1, n - 1))
        v1 = v_start + (v_end - v_start) * ((i + 1) / max(1, n - 1))
        l0, m0, r0 = rows[i]
        l1, m1, r1 = rows[i + 1]
        for (a, b, c, d, ua, ub) in (
            (l0, m0, m1, l1, u0, u_mid),
            (m0, r0, r1, m1, u_mid, u1),
        ):
            try:
                f = bm.faces.new((a, b, c, d))
                f.smooth = True
                f.loops[0][uv_layer].uv = (ua, v0)
                f.loops[1][uv_layer].uv = (ub, v0)
                f.loops[2][uv_layer].uv = (ub, v1)
                f.loops[3][uv_layer].uv = (ua, v1)
            except ValueError:
                pass


def _build_scalp_shell_bm(
    body: bpy.types.Object,
    lm: Dict[str, Vector],
    *,
    variant: str,
    offset_m: float = 0.0020,
    nape_drop: float = 0.010,
    side_width_frac: float = 0.98,
    high_ponytail: bool = False,
) -> bmesh.types.BMesh:
    """
    Tight opaque scalp under-shell derived directly from `body_vg` polygons.
    Guarantees 0 verts in CC-06 frontal eye box (|x|<=55mm, z in [eye_z-10mm, eye_z+30mm])
    AND 0 purple/skin scalp holes on top/back/temples.
    """
    bm = bmesh.new()
    uv_layer = bm.loops.layers.uv.verify()
    mw = body.matrix_world
    nmat = mw.to_3x3().inverted_safe().transposed()
    allowed = _body_skin_indices(body)
    basis = body.data.shape_keys.key_blocks["Basis"] if body.data.shape_keys else None

    def v_world(vi: int) -> Vector:
        return mw @ (basis.data[vi].co if basis is not None else body.data.vertices[vi].co)

    hc = lm["head_center"]
    eye_z = lm["eye_l"].z
    crown_z = lm["crown_z"]
    hb = lm["head_back_y"]
    hr = lm["head_rx"]

    forehead_pts = [
        v_world(vi) for vi in allowed
        if eye_z + 0.045 <= v_world(vi).z <= eye_z + 0.090 and abs(v_world(vi).x) <= 0.048
    ]
    forehead_y = min((p.y for p in forehead_pts), default=lm["head_front_y"] + 0.032)
    h_span_y = max(0.10, hb - forehead_y)
    safe_front_min_z = eye_z + (0.072 if high_ponytail else (0.068 if variant == "feminine" else 0.066))

    def vert_in_shell(co: Vector) -> bool:
        if co.z < eye_z - (0.044 + nape_drop) or abs(co.x) > hr * (1.18 * side_width_frac):
            return False
        # Strict CC-06 frontal clearance + recessed behind card hairline so jagged shell border never peeks out
        if abs(co.x) <= 0.068 and co.y < forehead_y + 0.068 and co.z < safe_front_min_z:
            return False
        if co.y < forehead_y + (0.036 if high_ponytail else 0.030) and co.z < eye_z + (0.088 if high_ponytail else 0.084):
            return False
        t_back = _clamp01((co.y - (forehead_y + 0.022)) / h_span_y)
        if t_back < 0.30:
            tb = t_back / 0.30
            min_z = safe_front_min_z * (1.0 - tb) + (eye_z + (0.044 if high_ponytail else 0.026)) * tb
        elif t_back < 0.58:
            tb = (t_back - 0.30) / 0.28
            min_z = (eye_z + (0.044 if high_ponytail else 0.026)) * (1.0 - tb) + (eye_z + (0.026 if high_ponytail else 0.006)) * tb
        else:
            tb2 = (t_back - 0.58) / 0.42
            min_z = (eye_z + (0.026 if high_ponytail else 0.006)) * (1.0 - tb2) + (eye_z - (0.032 + nape_drop)) * tb2
        # Clean ear cutout so ears emerge without stair-stepped black quads
        if abs(co.x) > hr * 0.78 and forehead_y + 0.062 < co.y < forehead_y + 0.104 and co.z < eye_z + 0.018:
            return False
        return co.z >= min_z

    vmap: Dict[int, bmesh.types.BMVert] = {}
    for poly in body.data.polygons:
        if not all(vi in allowed for vi in poly.vertices):
            continue
        if not all(vert_in_shell(v_world(vi)) for vi in poly.vertices):
            continue
        f_verts = []
        for vi in poly.vertices:
            bv = vmap.get(vi)
            if bv is None:
                v = body.data.vertices[vi]
                co = v_world(vi)
                no = (nmat @ v.normal).normalized()
                if no.dot(co - hc) < 0.0:
                    no = -no
                h_fac = _clamp01((co.z - eye_z) / max(0.06, crown_z - eye_z))
                bv = bm.verts.new(co + no * (offset_m + 0.0012 * h_fac))
                vmap[vi] = bv
            f_verts.append(bv)
        try:
            f = bm.faces.new(f_verts)
            f.smooth = True
            f.normal_update()
            if f.normal.dot(f.calc_center_median() - hc) < 0.0:
                f.normal_flip()
            for lp in f.loops:
                lv = lp.vert.co
                lp[uv_layer].uv = (
                    (lv.x / max(0.05, hr)) * 0.08 + 0.08,
                    _clamp01(0.95 - (crown_z - lv.z) / max(0.10, crown_z - eye_z + 0.08) * 0.45),
                )
        except ValueError:
            pass
    return bm


def _build_smooth_scalp_cap(
    kd: KDTree,
    nrms: List[Vector],
    lm: Dict[str, Vector],
    forehead_y: float,
    h_mid_y: float,
    h_span_y: float,
    rim_fn,
    *,
    n_theta: int = 28,
    n_rings: int = 6,
    offset_m: float = 0.0020,
) -> bmesh.types.BMesh:
    """
    Smooth polar dome scalp cap snapped onto the skull KDTree with a continuous rim curve.
    Eliminates jagged raw-quad MakeHuman polygon staircases while guaranteeing 0 frontal eye-box verts.
    """
    bm = bmesh.new()
    uv_l = bm.loops.layers.uv.verify()
    hc = lm["head_center"]
    eye_z = lm["eye_l"].z
    crown_z = lm["crown_z"]
    hr = lm["head_rx"]
    apex_y = h_mid_y + 0.010

    def snap(pt: Vector, off: float) -> Vector:
        co, idx, _ = kd.find(pt)
        n = nrms[idx]
        if n.dot(co - hc) < 0.0:
            n = -n
        return co + n * off

    v_apex = bm.verts.new(snap(Vector((0.0, apex_y, crown_z + 0.006)), offset_m))
    rings: List[List[bmesh.types.BMVert]] = []
    for ri in range(1, n_rings + 1):
        t = ri / float(n_rings)  # 0=apex, 1=rim
        row: List[bmesh.types.BMVert] = []
        for ti in range(n_theta):
            ang = (ti / float(n_theta)) * math.tau
            frontness = math.cos(ang)  # +1 front forehead, -1 back nape
            z_rim = float(rim_fn(ang))
            # Enforce CC-06 frontal eye-box clearance (|x|<=55mm, z in [eye_z-10mm, eye_z+30mm])
            if frontness > 0.35:
                z_rim = max(z_rim, eye_z + 0.060)
            rx = math.sin(ang) * hr * 1.02
            ry = h_mid_y - frontness * h_span_y * 0.56
            # Interpolate along spherical latitude arc so dome hugs skull cleanly
            lat_ang = t * math.pi * 0.5
            s = math.sin(lat_ang)
            c = math.cos(lat_ang)
            gx = rx * s
            gy = apex_y * (1.0 - s) + ry * s
            gz = z_rim + (crown_z - z_rim) * c
            row.append(bm.verts.new(snap(Vector((gx, gy, gz)), offset_m + (1.0 - t) * 0.0008)))
        rings.append(row)

    # Triangle fan at apex
    r0 = rings[0]
    for ti in range(n_theta):
        tn = (ti + 1) % n_theta
        f = bm.faces.new((v_apex, r0[tn], r0[ti]))
        f.smooth = True
        for lp in f.loops:
            lp[uv_l].uv = (0.08, 0.78)
    # Smooth quad rings down to continuous rim
    for ri in range(len(rings) - 1):
        ra, rb = rings[ri], rings[ri + 1]
        for ti in range(n_theta):
            tn = (ti + 1) % n_theta
            f = bm.faces.new((ra[ti], ra[tn], rb[tn], rb[ti]))
            f.smooth = True
            for lp in f.loops:
                lp[uv_l].uv = (0.08, 0.78)
    for f in bm.faces:
        f.normal_update()
        if f.normal.dot(f.calc_center_median() - hc) < 0.0:
            f.normal_flip()
    return bm


def _add_braid_tube_core(
    bm: bmesh.types.BMesh,
    sampled: Sequence[Vector],
    *,
    sides: int = 6,
    base_r: float = 0.0125,
) -> None:
    """Compact closed 6-sided braided rope core with sinusoidal lobe modulation (0 angular zig-zags)."""
    uv_l = bm.loops.layers.uv.verify()
    rings: List[List[bmesh.types.BMVert]] = []
    n = len(sampled)
    for i, pt in enumerate(sampled):
        t = i / max(1, n - 1)
        if i == 0:
            tan = (sampled[1] - sampled[0]).normalized()
        elif i == n - 1:
            tan = (sampled[-1] - sampled[-2]).normalized()
        else:
            tan = (sampled[i + 1] - sampled[i - 1]).normalized()
        ref = Vector((0.0, -1.0, 0.0)) if abs(tan.y) < 0.85 else Vector((1.0, 0.0, 0.0))
        u_ax = ref.cross(tan).normalized()
        v_ax = tan.cross(u_ax).normalized()
        r_mod = base_r * (1.0 - 0.18 * t) * (0.94 + 0.12 * math.sin(t * math.tau * 3.5))
        row: List[bmesh.types.BMVert] = []
        for s in range(sides):
            ang = (s / sides) * math.tau
            oval = 1.0 + 0.08 * math.cos(ang * 2.0 + t * math.tau * 3.5)
            pos = pt + (u_ax * math.cos(ang) + v_ax * math.sin(ang)) * (r_mod * oval)
            row.append(bm.verts.new(pos))
        rings.append(row)
    for i in range(n - 1):
        ra, rb = rings[i], rings[i + 1]
        for s in range(sides):
            sn = (s + 1) % sides
            f = bm.faces.new((ra[s], ra[sn], rb[sn], rb[s]))
            f.smooth = True
            for lp in f.loops:
                lp[uv_l].uv = (0.08, 0.78)
    for cap in (list(reversed(rings[0])), rings[-1]):
        fc = bm.faces.new(cap)
        fc.smooth = True
        for lp in fc.loops:
            lp[uv_l].uv = (0.08, 0.78)


def _finalize_obj(
    name: str,
    bm: bmesh.types.BMesh,
    mat: bpy.types.Material,
    rig: bpy.types.Object,
    *,
    recalc_normals: bool = True,
    bone_name: str = "head",
) -> bpy.types.Object:
    mesh = bpy.data.meshes.new(name)
    if recalc_normals and len(bm.faces) > 0:
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.normal_update()
    bm.to_mesh(mesh)
    bm.free()
    for p in mesh.polygons:
        p.use_smooth = True
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(obj)
    obj.parent = rig
    obj.data.materials.append(mat)
    vg = obj.vertex_groups.new(name=bone_name)
    vg.add(list(range(len(mesh.vertices))), 1.0, "REPLACE")
    mod = obj.modifiers.new(name="Armature", type="ARMATURE")
    mod.object = rig
    return obj


def _assign_long_hair_weights(obj: bpy.types.Object, lm: Dict[str, Vector]) -> None:
    """Smooth head -> neck -> upperChest -> shoulders skinning for flowing long hair cards."""
    eye_z = lm["eye_l"].z
    rig = obj.parent
    available = {b.name for b in rig.data.bones} if rig and rig.data else {"head"}
    vg_map: Dict[str, bpy.types.VertexGroup] = {}
    for bn in ("head", "neck", "upperChest", "leftShoulder", "rightShoulder"):
        if bn in available:
            vg_map[bn] = obj.vertex_groups.get(bn) or obj.vertex_groups.new(name=bn)
    for v in obj.data.vertices:
        z = v.co.z
        x = v.co.x
        t = _clamp01((eye_z - 0.06 - z) / 0.24)  # 0 = head, 1 = upper torso/shoulders
        w_head = 1.0 - t * 0.72
        w_neck = t * (1.0 - t) * 1.1
        w_chest = max(0.0, t - 0.35) * 0.65
        w_lsh = max(0.0, t - 0.28) * max(0.0, x / 0.14) * 0.45 if "leftShoulder" in vg_map else 0.0
        w_rsh = max(0.0, t - 0.28) * max(0.0, -x / 0.14) * 0.45 if "rightShoulder" in vg_map else 0.0
        weights = {
            "head": w_head,
            "neck": w_neck,
            "upperChest": w_chest,
            "leftShoulder": w_lsh,
            "rightShoulder": w_rsh,
        }
        tot = sum(val for k, val in weights.items() if k in vg_map and val > 1e-4) or 1.0
        # Clear previous assignments cleanly
        for g in vg_map.values():
            g.remove([v.index])
        for k, val in weights.items():
            if k in vg_map and val > 1e-4:
                vg_map[k].add([v.index], val / tot, "REPLACE")


def _skull_helpers(body: bpy.types.Object, lm: Dict[str, Vector]):
    allowed = _body_skin_indices(body)
    mw = body.matrix_world
    basis = body.data.shape_keys.key_blocks["Basis"] if body.data.shape_keys else None

    def v_w(vi: int) -> Vector:
        return mw @ (basis.data[vi].co if basis is not None else body.data.vertices[vi].co)

    eye_z = lm["eye_l"].z
    crown_z = lm["crown_z"]
    hb = lm["head_back_y"]
    hr = lm["head_rx"]
    fh_pts = [v_w(vi) for vi in allowed if eye_z + 0.045 <= v_w(vi).z <= eye_z + 0.090 and abs(v_w(vi).x) <= 0.048]
    forehead_y = min((p.y for p in fh_pts), default=lm["head_front_y"] + 0.032)
    h_mid_y = (forehead_y + hb) * 0.5
    h_span_y = max(0.10, hb - forehead_y)

    def skull_pt(x_norm: float, deg: float, r_scale: float = 1.0) -> Vector:
        ang = math.radians(deg)
        return Vector((
            x_norm * hr * r_scale,
            h_mid_y - math.cos(ang) * (h_span_y * 0.54 * r_scale),
            eye_z + 0.008 + math.sin(ang) * ((crown_z - eye_z + 0.010) * r_scale),
        ))

    return forehead_y, h_mid_y, h_span_y, skull_pt


def _drape_card(
    bm: bmesh.types.BMesh,
    kd: KDTree,
    nrms: List[Vector],
    hc: Vector,
    ctrl_pts: Sequence[Vector],
    off_curve: Sequence[float],
    base_w: float,
    col_idx: int,
    *,
    steps: int = 8,
    snap_frac_end: float = 1.0,
    camber: float = 0.24,
    flip_u: bool = False,
    tip_flare: float = 1.0,
    v_start: float = 0.99,
    v_end: float = 0.01,
) -> None:
    pts_s = _sample_spline(ctrl_pts, steps)
    snapped: List[Vector] = []
    n_out: List[Vector] = []
    ws: List[float] = []
    n_p = len(pts_s)
    for k, pg in enumerate(pts_s):
        f = k / max(1, n_p - 1)
        op = f * (len(off_curve) - 1)
        oi = min(len(off_curve) - 2, int(op))
        ot = op - oi
        off = off_curve[oi] * (1.0 - ot) + off_curve[oi + 1] * ot
        co, idx, _ = kd.find(pg)
        snapped_pt = co + nrms[idx] * off
        if snap_frac_end < 1.0:
            blend = 1.0 - _clamp01((f - snap_frac_end) / 0.24)
            blend = blend * blend * (3.0 - 2.0 * blend)
            # Keep free hanging hair safely outside shoulders, chest & sports-bra straps
            min_clear = 0.024 if pg.z < hc.z - 0.12 else 0.012
            free_pt = pg if (pg - co).dot(nrms[idx]) >= min_clear else co + nrms[idx] * min_clear
            pt = snapped_pt.lerp(free_pt, 1.0 - blend)
        else:
            pt = snapped_pt
        snapped.append(pt)
        n_out.append((nrms[idx] * 0.65 + (pt - hc).normalized() * 0.35).normalized())
        w_env = 1.0 + (tip_flare - 1.0) * f
        ws.append(base_w * w_env)
    _add_card_strip(bm, snapped, ws, hc, col_idx, camber=camber, flip_u=flip_u, normal_override=n_out, v_start=v_start, v_end=v_end)


def build_hair_card_asset(
    hair_id: str,
    body: bpy.types.Object,
    rig: bpy.types.Object,
    lm: Dict[str, Vector],
    make_accent_mat,
    *,
    variant: str = "masculine",
    atlas_dir: Path = ATLAS_DIR,
) -> Tuple[bpy.types.Object, List[bpy.types.Object]]:
    """Build multi-layer curved stylized hair cards + opaque scalp shell for CC-08A."""
    kd, _cos, nrms = _build_body_kdtree(body)
    hc = lm["head_center"]
    eye_z = lm["eye_l"].z
    crown_z = lm["crown_z"]
    hb = lm["head_back_y"]
    hr = lm["head_rx"]
    forehead_y, h_mid_y, h_span_y, skull_pt = _skull_helpers(body, lm)
    rng = random.Random(zlib.crc32(f"{hair_id}:{variant}".encode("utf-8")))

    scalp_mat = make_opaque_scalp_material("Hair_3D_Scalp_Tintable", atlas_dir)
    card_mat = make_hair_card_material("Hair_Card_Strand_Tintable", atlas_dir)

    if hair_id == "topknot":
        scalp_bm = _build_smooth_scalp_cap(
            kd, nrms, lm, forehead_y, h_mid_y, h_span_y,
            lambda ang: (
                (eye_z + 0.064) * max(0.0, math.cos(ang))
                + (eye_z + 0.022) * max(0.0, -math.cos(ang))
                + (eye_z + 0.044) * abs(math.sin(ang))
            ) / max(1e-5, abs(math.cos(ang)) + abs(math.sin(ang))),
            n_theta=28, n_rings=6, offset_m=0.0018,
        )
    elif hair_id == "buzz-undercut":
        scalp_bm = _build_smooth_scalp_cap(
            kd, nrms, lm, forehead_y, h_mid_y, h_span_y,
            lambda ang: (
                (eye_z + 0.064) * max(0.0, math.cos(ang))
                + (eye_z - 0.004) * max(0.0, -math.cos(ang))
                + (eye_z + 0.036) * abs(math.sin(ang))
            ) / max(1e-5, abs(math.cos(ang)) + abs(math.sin(ang))),
            n_theta=28, n_rings=6, offset_m=0.0018,
        )
    elif hair_id == "dwarf-braids":
        scalp_bm = _build_smooth_scalp_cap(
            kd, nrms, lm, forehead_y, h_mid_y, h_span_y,
            lambda ang: (
                (eye_z + 0.066) * max(0.0, math.cos(ang))
                + (eye_z - 0.046) * max(0.0, -math.cos(ang))
                + (eye_z + 0.010) * abs(math.sin(ang))
            ) / max(1e-5, abs(math.cos(ang)) + abs(math.sin(ang))),
            n_theta=28, n_rings=6, offset_m=0.0020,
        )
    else:
        scalp_bm = _build_scalp_shell_bm(
            body,
            lm,
            variant=variant,
            nape_drop=(0.016 if hair_id == "long" else (0.014 if variant == "feminine" else 0.008)),
            side_width_frac=0.98,
            offset_m=0.0020,
            high_ponytail=(hair_id == "ponytail-tech"),
        )
    cards_bm = bmesh.new()
    streaks_bm = bmesh.new()
    extras: List[bpy.types.Object] = []

    if hair_id == "short" and variant == "feminine":
        # Mira Kelisan — sleek copper-blonde side-parted short cut tucked behind slim pointed elf ears
        part_x = 0.34
        # Layer 1: full crown coverage cards sweeping smoothly from side part
        for i in range(15):
            u = (i / 14.0) * 2.0 - 1.0
            sweep = -0.14 if u > part_x else 0.10
            sd = 34.0 + abs(u - part_x) * 5.0
            ctrl = [
                skull_pt(u * 0.84, sd),
                skull_pt(u * 0.90 + sweep * 0.4, sd + 40.0),
                skull_pt(u * 0.94 + sweep, sd + 86.0),
                skull_pt(u * 0.84 + sweep * 0.7, 174.0),
            ]
            _drape_card(cards_bm, kd, nrms, hc, ctrl, [0.005, 0.011, 0.012, 0.006], 0.062, 0 if i % 2 == 0 else 1, steps=5, camber=0.14, flip_u=(i % 2 == 1))
        # Layer 2: elevated silhouette-breaking locks for layered soft-real volume
        for i in range(9):
            u = (i / 8.0) * 2.0 - 1.0
            sweep = -0.16 if u > part_x else 0.12
            sd = 42.0 + (i % 2) * 5.0
            ctrl = [
                skull_pt(u * 0.68, sd),
                skull_pt(u * 0.82 + sweep * 0.5, sd + 38.0),
                skull_pt(u * 0.88 + sweep, sd + 78.0),
                skull_pt(u * 0.76 + sweep * 0.5, 168.0),
            ]
            _drape_card(cards_bm, kd, nrms, hc, ctrl, [0.006, 0.016, 0.018, 0.008], 0.052, 2 if i % 2 == 0 else 3, steps=5, camber=0.18, flip_u=(i % 3 == 0))
        # Softened diagonal side-parted bangs sweeping gracefully across upper forehead (safely above eye box)
        for k, (x_root, x_tip, z_root, z_tip, w, col) in enumerate([
            (0.036, 0.060, 0.104, 0.042, 0.038, 4),
            (0.028, 0.022, 0.106, 0.040, 0.040, 3),
            (0.022, -0.012, 0.106, 0.038, 0.042, 3),
            (0.014, -0.040, 0.104, 0.036, 0.044, 1),
            (0.004, -0.064, 0.100, 0.036, 0.042, 4),
            (-0.010, -0.078, 0.096, 0.038, 0.038, 3),
        ]):
            ctrl = [
                Vector((x_root, forehead_y + 0.044, eye_z + z_root)),
                Vector((x_root * 0.55 + x_tip * 0.45, forehead_y + 0.004, eye_z + z_root * 0.45 + z_tip * 0.55 + 0.010)),
                Vector((x_root * 0.20 + x_tip * 0.80, forehead_y - 0.001, eye_z + z_tip + 0.014)),
                Vector((x_tip, forehead_y + 0.012 + abs(x_tip) * 0.22, eye_z + z_tip)),
            ]
            _drape_card(cards_bm, kd, nrms, hc, ctrl, [0.007, 0.014, 0.015, 0.009], w, col, steps=5, camber=0.14, flip_u=(k % 2 == 1))
        # Sleek temple locks tucked ABOVE/BEHIND the ears so slim pointed elf ears stay 100% clear!
        for side in (-1.0, 1.0):
            for j in range(4):
                fj = j / 3.0
                y0 = forehead_y + 0.020 + fj * 0.046
                z0 = eye_z + 0.076 - fj * 0.008
                ctrl = [
                    Vector((side * hr * 0.80, y0, z0 + 0.012)),
                    Vector((side * hr * 0.96, y0 + 0.016, z0 - 0.018 - fj * 0.004)),
                    Vector((side * hr * 0.98, y0 + 0.036, eye_z + 0.030 - fj * 0.008)),
                    Vector((side * hr * 0.90, y0 + 0.052, eye_z + 0.012 - fj * 0.010)),
                ]
                _drape_card(cards_bm, kd, nrms, hc, ctrl, [0.005, 0.011, 0.011, 0.006], 0.042, 3 if j % 2 == 0 else 4, steps=5, camber=0.15, flip_u=(side < 0))
            # Behind-ear / lower-nape fill cards so zero bare patch peeks behind elf ear
            for j in range(4):
                fj = j / 3.0
                y_be = h_mid_y + 0.028 + fj * 0.040
                ctrl = [
                    Vector((side * hr * (0.86 - fj * 0.14), y_be, eye_z + 0.052)),
                    Vector((side * hr * (0.88 - fj * 0.14), y_be + 0.018, eye_z + 0.002)),
                    Vector((side * hr * (0.76 - fj * 0.12), y_be + 0.024, eye_z - 0.058)),
                ]
                _drape_card(cards_bm, kd, nrms, hc, ctrl, [0.004, 0.009, 0.006], 0.048, 0 if j % 2 == 0 else 2, steps=4, camber=0.14, flip_u=(side < 0))
        # Tapered pixie nape cards hugging cleanly above collar line
        for i in range(9):
            ang = (-0.54 + (i / 8.0) * 1.08) * math.pi
            is_side = abs(ang) > 0.36 * math.pi
            sx = math.sin(ang) * hr * 0.96
            sy = h_mid_y + math.cos(ang) * h_span_y * 0.54
            zt = eye_z + 0.064
            zb = eye_z + (-0.002 if is_side else -0.064)
            ctrl = [
                Vector((sx, sy, zt)),
                Vector((sx * 1.03, sy + 0.006 * math.cos(ang), (zt * 2 + zb) / 3)),
                Vector((sx * 0.98, sy + 0.008 * math.cos(ang), (zt + zb * 2) / 3)),
                Vector((sx * 0.86, sy + 0.004 * math.cos(ang), zb)),
            ]
            _drape_card(cards_bm, kd, nrms, hc, ctrl, [0.005, 0.011, 0.012, 0.006], 0.048, 0 if i % 2 == 0 else 1, steps=5, camber=0.16)

    elif hair_id == "buzz-undercut":
        # Oren Vandark — smooth modern Fauxhawk matching oren_vandark_turnaround_v4_clean.jpg
        # 20 wide overlapping feathered fade cards completely soften the smooth dome cap (0 vertical skin gaps!)
        def _buzz_rim_z(ang: float) -> float:
            w = max(1e-5, abs(math.cos(ang)) + abs(math.sin(ang)))
            return (
                (eye_z + 0.064) * max(0.0, math.cos(ang))
                + (eye_z - 0.004) * max(0.0, -math.cos(ang))
                + (eye_z + 0.036) * abs(math.sin(ang))
            ) / w

        for i in range(20):
            ang = (i / 20.0) * math.tau
            frontness = math.cos(ang)
            sx = math.sin(ang) * hr * 0.98
            sy = h_mid_y - frontness * h_span_y * 0.54
            zb = _buzz_rim_z(ang) - 0.002
            zt = eye_z + 0.098 if frontness > 0.1 else (eye_z + 0.088)
            ctrl = [
                Vector((sx * 0.58, sy * 0.72 + h_mid_y * 0.28, zt + 0.016)),
                Vector((sx * 0.88, sy * 0.92 + h_mid_y * 0.08, (zt + zb) * 0.54)),
                Vector((sx * 0.96, sy, zb)),
            ]
            _drape_card(
                cards_bm, kd, nrms, hc, ctrl,
                [0.0042, 0.0040, 0.0028],
                0.054,
                0 if i % 2 == 0 else 1,
                steps=4,
                camber=0.10,
                flip_u=(i % 2 == 1),
                v_start=0.90,
                v_end=0.06,
            )
        # Smooth opaque Fauxhawk crest under-core tucked strictly inside cards (zero sky-gaps!)
        core_bm = bmesh.new()
        core_uv = core_bm.loops.layers.uv.verify()
        core_pts = [
            (forehead_y + 0.018, eye_z + 0.086, 0.044, 0.016),
            (forehead_y + 0.056, crown_z - 0.006, 0.048, 0.020),
            (h_mid_y + 0.026, crown_z - 0.008, 0.044, 0.018),
            (hb - 0.008, eye_z + 0.068, 0.032, 0.012),
        ]
        core_rings = []
        for cy, cz, hw, hh in core_pts:
            core_rings.append([
                core_bm.verts.new(Vector((-hw, cy, cz - 0.006))),
                core_bm.verts.new(Vector((-hw * 0.70, cy, cz + hh))),
                core_bm.verts.new(Vector((0.0, cy, cz + hh * 1.15))),
                core_bm.verts.new(Vector((hw * 0.70, cy, cz + hh))),
                core_bm.verts.new(Vector((hw, cy, cz - 0.006))),
            ])
        for ri in range(len(core_rings) - 1):
            a_r, b_r = core_rings[ri], core_rings[ri + 1]
            for ci in range(4):
                f = core_bm.faces.new((a_r[ci], a_r[ci + 1], b_r[ci + 1], b_r[ci]))
                f.smooth = True
                for lp in f.loops:
                    lp[core_uv].uv = (0.08, 0.80)
        for cap_r in (core_rings[0], list(reversed(core_rings[-1]))):
            fc = core_bm.faces.new(cap_r)
            fc.smooth = True
            for lp in fc.loops:
                lp[core_uv].uv = (0.08, 0.80)
        extras.append(_finalize_obj("hair_fauxhawk_core", core_bm, scalp_mat, rig))
        # Fuller modern Fauxhawk center ridge (wider |x|<=0.056m, balanced natural height <= 0.038m!)
        for row_idx in range(8):
            tr = row_idx / 7.0
            y_base = forehead_y + 0.016 + tr * (h_span_y * 0.72)
            z_base = crown_z - 0.008 - (tr * tr) * 0.024 - ((1.0 - tr) ** 2) * 0.022
            peak_h = 0.038 - tr * 0.012 + (0.006 if tr < 0.28 else 0.0)
            for col_i in (-1, 0, 1):
                x_off = col_i * (0.030 - tr * 0.008)
                lift_c = 1.0 if col_i == 0 else 0.76
                tip_y_shift = -0.022 + tr * 0.038
                ctrl = [
                    Vector((x_off, y_base + 0.012, z_base - 0.006)),
                    Vector((x_off * 0.92, y_base + tip_y_shift * 0.35, z_base + peak_h * 0.62 * lift_c)),
                    Vector((x_off * 0.76, y_base + tip_y_shift, z_base + peak_h * lift_c)),
                ]
                col_tex = 3 if col_i == 0 else (4 if row_idx % 2 == 0 else 2)
                _drape_card(
                    cards_bm, kd, nrms, hc, ctrl,
                    [0.006, 0.020 * lift_c, 0.030 * lift_c],
                    0.048 if col_i == 0 else 0.040,
                    col_tex,
                    steps=3,
                    snap_frac_end=0.0,
                    camber=0.22,
                    flip_u=(col_i < 0 or row_idx % 2 == 1),
                    tip_flare=0.90,
                )
        # Balanced front quiff cards (h_tip <= 0.040m, natural modern swept-up profile)
        for k, (xr, xt, h_tip, w_tip, col_t) in enumerate([
            (0.0, 0.002, 0.040, 0.044, 4),
            (-0.024, -0.012, 0.036, 0.040, 3),
            (0.024, 0.012, 0.036, 0.040, 5),
            (-0.042, -0.028, 0.028, 0.036, 2),
            (0.042, 0.028, 0.028, 0.036, 2),
            (-0.012, -0.006, 0.038, 0.040, 1),
            (0.012, 0.006, 0.038, 0.040, 3),
        ]):
            y_r = forehead_y + 0.018 + (0.014 if k >= 5 else 0.0)
            ctrl = [
                Vector((xr, y_r, eye_z + 0.072)),
                Vector((xr * 0.78 + xt * 0.22, y_r - 0.012, eye_z + 0.092 + h_tip * 0.45)),
                Vector((xt, y_r - 0.020, eye_z + 0.092 + h_tip)),
            ]
            _drape_card(cards_bm, kd, nrms, hc, ctrl, [0.006, 0.018, 0.026], w_tip, col_t, steps=3, snap_frac_end=0.0, camber=0.24, flip_u=(k % 2 == 1), tip_flare=0.86)

    elif hair_id == "dwarf-braids":
        # Brenna Steelsong — sealed center part, full smooth temple coverage, smooth rounded braided tubes!
        # Seal forehead center-part gap (x=0) cleanly with 2 overlapping curved bridge cards
        for side in (-1.0, 1.0):
            bridge = [
                Vector((-side * 0.004, forehead_y + 0.020, eye_z + 0.098)),
                Vector((side * 0.016, forehead_y + 0.010, eye_z + 0.088)),
                Vector((side * 0.044, forehead_y + 0.018, eye_z + 0.068)),
                Vector((side * 0.068, forehead_y + 0.036, eye_z + 0.042)),
            ]
            _drape_card(cards_bm, kd, nrms, hc, bridge, [0.0055, 0.0095, 0.010, 0.008], 0.044, 0 if side > 0 else 1, steps=4, camber=0.14, flip_u=(side < 0))
        # Layer 1: center-parted crown cards sweeping smoothly back toward low bun
        for i in range(12):
            u = (i / 11.0) * 2.0 - 1.0
            is_streak = i in (3, 8)
            target_bm = streaks_bm if is_streak else cards_bm
            ang = u * math.pi * 0.56
            sx = math.sin(ang) * hr * 0.96
            ctrl = [
                Vector((u * hr * 0.14, forehead_y + 0.020 + abs(u) * 0.032, crown_z + 0.002 - abs(u) * 0.010)),
                skull_pt(u * 0.92, 70.0 + abs(u) * 16.0),
                Vector((sx * 0.84, hb + 0.016, eye_z + 0.008 + (1.0 - abs(u)) * 0.022)),
                Vector((u * 0.030, hb + 0.028, eye_z - 0.022)),
            ]
            _drape_card(target_bm, kd, nrms, hc, ctrl, [0.005, 0.011, 0.012, 0.010], 0.058, 2 if is_streak else (0 if i % 2 == 0 else 1), steps=4, camber=0.14, flip_u=(i % 2 == 1))
        # Layer 2: full side/temple sweep cards covering EVERYTHING above/around ears into low bun
        for side in (-1.0, 1.0):
            for s_idx in range(5):
                fs = s_idx / 4.0
                is_st = s_idx == 1
                t_bm = streaks_bm if is_st else cards_bm
                ctrl = [
                    Vector((side * (0.010 + fs * hr * 0.72), forehead_y + 0.020 + fs * 0.038, eye_z + 0.098 - fs * 0.020)),
                    Vector((side * hr * (0.86 + 0.14 * (1.0 - fs * 0.3)), forehead_y + 0.044 + fs * 0.028, eye_z + 0.052 - fs * 0.018)),
                    Vector((side * hr * (0.94 - fs * 0.08), h_mid_y + 0.056, eye_z + 0.018 - fs * 0.024)),
                    Vector((side * 0.034, hb + 0.026, eye_z - 0.016)),
                ]
                _drape_card(t_bm, kd, nrms, hc, ctrl, [0.005, 0.010, 0.010, 0.008] if not is_st else [0.0065, 0.0125, 0.0125, 0.010], 0.054 if not is_st else 0.028, 4 if is_st else (0 if s_idx % 2 == 0 else 1), steps=4, camber=0.14, flip_u=(side < 0))
        # Lower-nape fill cards tucked behind ears straight into low bun
        for i in range(6):
            ang = (-0.50 + (i / 5.0) * 1.00) * math.pi
            sx = math.sin(ang) * hr * 0.88
            sy = h_mid_y + math.cos(ang) * h_span_y * 0.52
            ctrl = [
                Vector((sx, sy, eye_z - 0.044)),
                Vector((sx * 0.82, sy + 0.016, eye_z - 0.030)),
                Vector((sx * 0.36, hb + 0.030, eye_z - 0.022)),
            ]
            _drape_card(cards_bm, kd, nrms, hc, ctrl, [0.004, 0.008, 0.009], 0.048, 0 if i % 2 == 0 else 1, steps=3, camber=0.14)
        # Smooth rounded 6-sided braided rope cores wrapped by lush high-step dark & purple ribbons (0 zig-zags!)
        band_bm = bmesh.new()
        braid_core_bm = bmesh.new()
        for side in (-1.0, 1.0):
            braid_pts = [
                Vector((side * hr * 0.86, forehead_y + 0.056, eye_z - 0.036)),
                Vector((side * (hr * 0.96 + 0.008), forehead_y + 0.038, eye_z - 0.098)),
                Vector((side * (hr * 0.94 + 0.014), forehead_y + 0.010, eye_z - 0.158)),
                Vector((side * (hr * 0.84 + 0.010), forehead_y - 0.016, eye_z - 0.214)),
                Vector((side * (hr * 0.78 + 0.006), forehead_y - 0.026, eye_z - 0.264)),
            ]
            sampled = _sample_spline(braid_pts, 13)
            _add_braid_tube_core(braid_core_bm, sampled, sides=6, base_r=0.0125)
            # 2 smooth gentle-twist ribbons cleanly hugging the tubular core (1 dark + 1 purple streak)
            for plait, (p_bm, col_p, w_p, phase) in enumerate((
                (cards_bm, 1, 0.018, 0.0),
                (streaks_bm, 4, 0.015, math.pi),
            )):
                p_ctrl: List[Vector] = []
                p_ws: List[float] = []
                for k, pt in enumerate(sampled):
                    t = k / max(1, len(sampled) - 1)
                    ang = t * math.tau * 2.2 + phase
                    rad = 0.0120 * (1.0 - 0.18 * t) + 0.0025
                    p_ctrl.append(pt + Vector((math.cos(ang) * rad, math.sin(ang) * rad * 0.82, 0.0)))
                    p_ws.append(w_p * (1.0 - 0.16 * t))
                _add_card_strip(p_bm, p_ctrl, p_ws, hc, col_p, camber=0.35, flip_u=(plait == 1), v_start=0.96, v_end=0.18)
            tie_pt = sampled[-2]
            bmesh.ops.create_cone(
                band_bm, cap_ends=True, cap_tris=False, segments=10,
                radius1=0.0145, radius2=0.0135, depth=0.012,
                matrix=Matrix.Translation(tie_pt) @ Matrix.Rotation(math.radians(14), 4, "X"),
            )
            tip_base = sampled[-2]
            for f_i in (-1, 0, 1):
                t_bm = streaks_bm if f_i == 1 else cards_bm
                tip_ctrl = [
                    tip_base + Vector((f_i * 0.004, 0.0, 0.002)),
                    tip_base + Vector((f_i * 0.008, -0.004, -0.024)),
                    tip_base + Vector((f_i * 0.011, -0.005, -0.048)),
                ]
                _add_card_strip(t_bm, tip_ctrl, [0.022, 0.020, 0.014], hc, 3 if f_i == 0 else 4, camber=0.22, v_start=0.80, v_end=0.01)
        extras.append(_finalize_obj("hair_braid_cores", braid_core_bm, scalp_mat, rig))
        extras.append(_finalize_obj(
            "hair_braid_bands",
            band_bm,
            make_accent_mat("Hair_Cord_Band", (0.14, 0.10, 0.09), roughness=0.72, metallic=0.10),
            rig,
        ))
        # Large full braided low back bun: dark coils strictly at r=0.050, purple ribbons cleanly outside at r=0.0555
        bun_center = Vector((0.0, hb + 0.042, eye_z - 0.020))
        bun_core_bm = bmesh.new()
        bmesh.ops.create_uvsphere(
            bun_core_bm, u_segments=12, v_segments=8, radius=0.042,
            matrix=Matrix.Translation(bun_center) @ Matrix.Diagonal((1.05, 0.86, 0.92, 1.0)),
        )
        bun_core_uv = bun_core_bm.loops.layers.uv.verify()
        for f in bun_core_bm.faces:
            f.smooth = True
            for lp in f.loops:
                lp[bun_core_uv].uv = (0.08, 0.75)
        extras.append(_finalize_obj("hair_bun_core", bun_core_bm, scalp_mat, rig))
        for ring_i in range(3):
            lat = -0.34 + ring_i * 0.36
            ring_pts: List[Vector] = []
            for s in range(13):
                ang = (s / 12.0) * math.tau + ring_i * 0.65
                rr = 0.050 * math.cos(lat * 0.85) * (0.95 + 0.06 * math.sin(ang * 3.0))
                ring_pts.append(bun_center + Vector((
                    math.cos(ang) * rr,
                    math.sin(ang) * rr * 0.80,
                    math.sin(lat) * 0.046 + 0.005 * math.sin(ang * 3.0),
                )))
            _add_card_strip(cards_bm, ring_pts, [0.036] * len(ring_pts), bun_center, 0 if ring_i % 2 == 0 else 1, camber=0.38, flip_u=(ring_i % 2 == 1), v_start=0.92, v_end=0.22)
        for st_i in range(2):
            lat_s = -0.18 + st_i * 0.42
            st_pts: List[Vector] = []
            for s in range(13):
                ang = (s / 12.0) * math.tau + st_i * 1.15
                rr = 0.0555 * math.cos(lat_s * 0.80)
                st_pts.append(bun_center + Vector((
                    math.cos(ang) * rr,
                    math.sin(ang) * rr * 0.82,
                    math.sin(lat_s) * 0.048 + 0.006 * math.cos(ang * 2.0),
                )))
            _add_card_strip(streaks_bm, st_pts, [0.018] * len(st_pts), bun_center, 3 + st_i, camber=0.34, flip_u=(st_i == 1), v_start=0.88, v_end=0.26)

    elif hair_id == "topknot":
        # Selino Drae — smooth high-fade dome cap + 20 wide overlapping swept cards + flush brass ring + round bun
        def _topknot_rim_z(ang: float) -> float:
            w = max(1e-5, abs(math.cos(ang)) + abs(math.sin(ang)))
            return (
                (eye_z + 0.064) * max(0.0, math.cos(ang))
                + (eye_z + 0.022) * max(0.0, -math.cos(ang))
                + (eye_z + 0.044) * abs(math.sin(ang))
            ) / w

        knot = Vector((0.0, hb - 0.020, crown_z + 0.006))
        for i in range(20):
            ang = (i / 20.0) * math.tau
            frontness = math.cos(ang)
            sx = math.sin(ang) * hr * 0.98
            sy = h_mid_y - frontness * h_span_y * 0.54
            sz = _topknot_rim_z(ang) - 0.003
            start = Vector((sx, sy, sz))
            mid = Vector((sx * 0.62, (sy + knot.y) * 0.5 + 0.008, max(crown_z - 0.006, (start.z + knot.z) * 0.5 + 0.014)))
            _drape_card(
                cards_bm, kd, nrms, hc, [start, mid, knot],
                [0.0030, 0.0068, 0.0068],
                0.052,
                0 if i % 2 == 0 else 1,
                steps=5,
                snap_frac_end=0.78,
                camber=0.10,
                flip_u=(i % 2 == 1),
                v_start=0.06,
                v_end=0.94,
            )
        # Flush antique-brass cuff/ring encircling the topknot gather base (excluded by `ring` regex!)
        ring_bm = bmesh.new()
        ring_rot = Matrix.Rotation(math.radians(32), 4, "X")
        ring_center = knot + Vector((0.0, 0.006, 0.008))
        segs_u = 20
        segs_v = 8
        major_r = 0.024
        minor_r = 0.0062
        ring_verts = []
        for iu in range(segs_u):
            au = (iu / segs_u) * math.tau
            ca, sa = math.cos(au), math.sin(au)
            row = []
            for iv in range(segs_v):
                av = (iv / segs_v) * math.tau
                cv, sv = math.cos(av), math.sin(av)
                rr = major_r + minor_r * cv
                pt = ring_center + (ring_rot @ Vector((ca * rr, sa * rr, minor_r * sv * 1.45)))
                row.append(ring_bm.verts.new(pt))
            ring_verts.append(row)
        for iu in range(segs_u):
            iun = (iu + 1) % segs_u
            for iv in range(segs_v):
                ivn = (iv + 1) % segs_v
                f = ring_bm.faces.new((
                    ring_verts[iu][iv], ring_verts[iun][iv],
                    ring_verts[iun][ivn], ring_verts[iu][ivn],
                ))
                f.smooth = True
        extras.append(_finalize_obj(
            "hair_brass_ring",
            ring_bm,
            make_accent_mat("Hair_Brass_Ring", (0.78, 0.59, 0.24), roughness=0.28, metallic=0.88),
            rig,
        ))
        # Smooth tied round topknot bun sitting cleanly above & behind the brass ring (14 layered cards)
        bun_center = knot + Vector((0.0, 0.016, 0.036))
        bun_core_bm = bmesh.new()
        bmesh.ops.create_uvsphere(
            bun_core_bm, u_segments=14, v_segments=10, radius=0.034,
            matrix=Matrix.Translation(bun_center) @ Matrix.Diagonal((1.02, 0.96, 1.00, 1.0)),
        )
        bun_core_uv = bun_core_bm.loops.layers.uv.verify()
        for f in bun_core_bm.faces:
            f.smooth = True
            for lp in f.loops:
                lp[bun_core_uv].uv = (0.08, 0.78)
        extras.append(_finalize_obj("hair_topknot_core", bun_core_bm, scalp_mat, rig))
        for k in range(14):
            ang = (k / 14.0) * math.tau
            dx = math.cos(ang)
            dy = math.sin(ang)
            ctrl = [
                knot + Vector((dx * 0.012, dy * 0.012 + 0.004, 0.006)),
                bun_center + Vector((dx * 0.041, dy * 0.039, 0.006)),
                bun_center + Vector((dx * 0.020, dy * 0.020, 0.037)),
                bun_center + Vector((-dx * 0.005, -dy * 0.005, 0.024)),
            ]
            _add_card_strip(cards_bm, ctrl, [0.024, 0.036, 0.030, 0.018], bun_center, k % 5, camber=0.34, flip_u=(k % 2 == 1), v_start=0.92, v_end=0.18)

    elif hair_id == "short":
        # Oren Vask — clean modern cropped cut matching human-male-style-ref.png
        # Layer 1: dense crown cards safely outside scalp shell (zero sinking/blotches!)
        for i in range(16):
            u = (i / 15.0) * 2.0 - 1.0
            sd = 34.0 + (u * u) * 5.0
            sweep = 0.05 * u
            ctrl = [
                skull_pt(u * 0.86, sd),
                skull_pt(u * 0.92 + sweep * 0.4, sd + 38.0),
                skull_pt(u * 0.95 + sweep, sd + 82.0),
                skull_pt(u * 0.86 + sweep * 0.6, 172.0),
            ]
            _drape_card(cards_bm, kd, nrms, hc, ctrl, [0.005, 0.010, 0.011, 0.005], 0.058, 0 if i % 2 == 0 else 1, steps=6, camber=0.14, flip_u=(i % 2 == 1))
        # Layer 2: forward-feathered hairline cards (tips softly rounded above brow, roots safely raised!)
        for i in range(10):
            u = (i / 9.0) * 2.0 - 1.0
            tip_z = eye_z + 0.055 + (u * u) * 0.008
            root_z = eye_z + 0.100 + (u * u) * 0.004
            rx = u * hr * 0.82
            tx = u * hr * 0.88
            ctrl = [
                Vector((rx, forehead_y + 0.056 + (u * u) * 0.010, root_z)),
                Vector((rx * 1.02, forehead_y + 0.022 + (u * u) * 0.016, root_z * 0.60 + tip_z * 0.40)),
                Vector((tx, forehead_y + 0.008 + (u * u) * 0.022, tip_z + 0.008)),
                Vector((tx, forehead_y + 0.004 + (u * u) * 0.026, tip_z)),
            ]
            _drape_card(cards_bm, kd, nrms, hc, ctrl, [0.006, 0.011, 0.011, 0.006], 0.046, 3 if i % 2 == 0 else 4, steps=5, camber=0.14, flip_u=(i % 2 == 1))
        # Layer 3: full temple, sideburn & pre-ear coverage
        for side in (-1.0, 1.0):
            for j in range(6):
                fj = j / 5.0
                ys = forehead_y + 0.022 + fj * 0.046
                zs = eye_z + 0.072 - fj * 0.012
                ctrl = [
                    Vector((side * hr * 0.82, ys, zs + 0.008)),
                    Vector((side * hr * 0.99, ys + 0.016, zs - 0.018 - fj * 0.004)),
                    Vector((side * hr * 1.01, ys + 0.032, eye_z + 0.022 - fj * 0.008)),
                    Vector((side * hr * 0.95, ys + 0.038, eye_z + 0.000 - fj * 0.006)),
                ]
                _drape_card(cards_bm, kd, nrms, hc, ctrl, [0.005, 0.010, 0.010, 0.005], 0.042, 1 if j % 2 == 0 else 3, steps=5, camber=0.14, flip_u=(side < 0))
        # Clean tailored nape cards
        for i in range(10):
            ang = (-0.54 + (i / 9.0) * 1.08) * math.pi
            is_side = abs(ang) > 0.36 * math.pi
            sx = math.sin(ang) * hr * 0.98
            sy = h_mid_y + math.cos(ang) * h_span_y * 0.54
            zt = eye_z + 0.062
            zb = eye_z + (0.004 if is_side else -0.052)
            ctrl = [
                Vector((sx, sy, zt)),
                Vector((sx * 1.02, sy + 0.005 * math.cos(ang), (zt * 2 + zb) / 3)),
                Vector((sx * 0.98, sy + 0.007 * math.cos(ang), (zt + zb * 2) / 3)),
                Vector((sx * 0.88, sy + 0.003 * math.cos(ang), zb)),
            ]
            _drape_card(cards_bm, kd, nrms, hc, ctrl, [0.005, 0.010, 0.010, 0.005], 0.048, 0 if i % 2 == 0 else 1, steps=5, camber=0.14)

    elif hair_id == "long":
        # Flowing multi-layered long hair cards with CLOSED center-part hairline & shoulder/bra clearance
        for i in range(16):
            u = (i / 15.0) * 2.0 - 1.0
            au = abs(u)
            ang = u * math.pi * 0.58
            sx = math.sin(ang) * hr * 0.96
            sy_top = h_mid_y + math.cos(ang) * h_span_y * 0.42
            drop = 0.40 - au * 0.06 + rng.uniform(-0.02, 0.02)
            sway_x = u * 0.052
            part_y = forehead_y + 0.024 + au * 0.046
            ctrl = [
                Vector((u * hr * 0.16, part_y, crown_z + 0.002 - au * 0.012)),
                Vector((sx * 1.05, sy_top + 0.014, eye_z + 0.050)),
                Vector((sx * 1.18 + sway_x * 0.5, hb + 0.046, eye_z - 0.10)),
                Vector((sx * 1.28 + sway_x, hb + 0.058 + (1.0 - au) * 0.018, eye_z - drop * 0.68)),
                Vector((sx * 1.22 + sway_x * 1.1, hb + 0.050 + (1.0 - au) * 0.024, eye_z - drop)),
            ]
            _drape_card(cards_bm, kd, nrms, hc, ctrl, [0.005, 0.012, 0.018, 0.022, 0.018], 0.064, 1 if i % 2 == 0 else 2, steps=8, snap_frac_end=0.28, camber=0.18, flip_u=(i % 2 == 1), tip_flare=1.08)
        for side in (-1.0, 1.0):
            for k in range(6):
                fk = k / 5.0
                p0 = Vector((side * (0.004 + fk * 0.016), forehead_y + 0.024 + fk * 0.048, crown_z + 0.000 - fk * 0.010))
                p1 = Vector((side * hr * (0.64 + fk * 0.28), forehead_y + 0.012 + fk * 0.038, eye_z + 0.068 - fk * 0.012))
                p2 = Vector((side * hr * (1.05 + fk * 0.12), forehead_y + 0.026 + fk * 0.044, eye_z + 0.002 - fk * 0.020))
                drop = 0.29 + fk * 0.08
                p3 = Vector((side * hr * (1.26 + fk * 0.12), forehead_y + 0.036 + fk * 0.046, eye_z - drop * 0.52))
                p4 = Vector((side * hr * (1.30 + fk * 0.10), forehead_y + 0.028 + fk * 0.048, eye_z - drop))
                _drape_card(cards_bm, kd, nrms, hc, [p0, p1, p2, p3, p4], [0.005, 0.012, 0.016, 0.022, 0.020], 0.056, 2 if k % 2 == 0 else 3, steps=7, snap_frac_end=0.22, camber=0.18, flip_u=(side < 0))
        for side in (-1.0, 1.0):
            for b_idx, (x_start, x_mid, z_mid, w, col) in enumerate([
                (0.002, 0.032, 0.068, 0.048, 3),
                (0.008, 0.050, 0.058, 0.046, 4),
            ]):
                ctrl = [
                    Vector((side * x_start, forehead_y + 0.028 + b_idx * 0.006, eye_z + 0.108)),
                    Vector((side * x_mid, forehead_y + 0.006, eye_z + z_mid)),
                    Vector((side * (hr * 1.02), forehead_y + 0.022, eye_z + 0.008)),
                    Vector((side * (hr * 1.24), forehead_y + 0.016, eye_z - 0.14 - b_idx * 0.06)),
                ]
                _drape_card(cards_bm, kd, nrms, hc, ctrl, [0.005, 0.011, 0.014, 0.018], w, col, steps=6, snap_frac_end=0.22, camber=0.18, flip_u=(side < 0))

    elif hair_id == "ponytail-tech":
        # Sleek pulled-back crown converging at high ponytail tie — positive root offset + low camber
        # so zero card edges sink through forehead/temples creating dark jagged horns!
        knot = Vector((0.0, hb + 0.030, eye_z + 0.066))
        for i in range(24):
            ang = (i / 24.0) * math.tau
            frontness = math.cos(ang)
            sx = math.sin(ang) * hr * 0.94
            sy = h_mid_y - frontness * h_span_y * 0.50
            # Smooth continuous hairline: +0.060 front forehead -> +0.016 temples -> -0.026 nape
            t_f = 0.5 * (frontness + 1.0)
            sz = eye_z - 0.026 + 0.086 * (t_f ** 0.92)
            start = Vector((sx, sy, sz))
            mid = Vector((sx * 0.62, (sy + knot.y) * 0.5 + 0.014, max(eye_z + 0.066, (start.z + knot.z) * 0.5 + 0.028)))
            _drape_card(cards_bm, kd, nrms, hc, [start, mid, knot], [0.005, 0.010, 0.009], 0.056, 0 if i % 2 == 0 else 1, steps=6, snap_frac_end=0.72, camber=0.11, flip_u=(i % 2 == 1), v_start=0.14, v_end=0.99)
        # High glowing HDR tech cuff at ponytail root
        bm_c = bmesh.new()
        bmesh.ops.create_cone(
            bm_c, cap_ends=True, cap_tris=False, segments=16,
            radius1=0.025, radius2=0.023, depth=0.022,
            matrix=Matrix.Translation(knot + Vector((0.0, 0.004, 0.0))) @ Matrix.Rotation(math.radians(70), 4, "X"),
        )
        extras.append(_finalize_obj(
            "hair_tech_cuff",
            bm_c,
            make_accent_mat("Hair_Neon_Accent", (0.14, 0.84, 0.96), roughness=0.22, metallic=0.72, emission=(0.14, 0.84, 0.96), emission_strength=3.6),
            rig,
        ))
        # Lush multi-layered arched hair-card ponytail
        for k in range(15):
            u = (k / 14.0) * 2.0 - 1.0
            layer = k % 3
            spread = 0.036 + layer * 0.016
            arch_y = 0.072 + layer * 0.018
            drop = 0.30 + (1.0 - abs(u)) * 0.07 + (layer == 2) * 0.03
            ctrl = [
                knot + Vector((u * 0.010, 0.004, 0.006)),
                knot + Vector((u * spread * 0.8, arch_y, -0.024)),
                knot + Vector((u * spread * 1.15, arch_y + 0.022, -drop * 0.56)),
                knot + Vector((u * spread * 0.95, arch_y + 0.008, -drop)),
            ]
            col = (1, 2, 3 if abs(u) > 0.45 else 4)[layer]
            _drape_card(cards_bm, kd, nrms, hc, ctrl, [0.008, 0.014, 0.018, 0.014], 0.052 - layer * 0.006, col, steps=7, snap_frac_end=0.0, camber=0.22, flip_u=(k % 2 == 1))

    scalp_obj = _finalize_obj(f"Hair_{hair_id}_Scalp", scalp_bm, scalp_mat, rig, recalc_normals=False)
    cards_obj = _finalize_obj(f"Hair_{hair_id}_Cards", cards_bm, card_mat, rig, recalc_normals=True)
    if len(streaks_bm.verts) > 0:
        streak_mat = make_hair_card_material("Hair_Card_Streak_Tintable", atlas_dir)
        extras.append(_finalize_obj(f"Hair_{hair_id}_Streaks", streaks_bm, streak_mat, rig, recalc_normals=True))
    else:
        streaks_bm.free()
    if hair_id in ("long", "dwarf-braids"):
        _assign_long_hair_weights(cards_obj, lm)
        _assign_long_hair_weights(scalp_obj, lm)
        for ex in extras:
            if ex.name.endswith(("_Streaks", "_braid_cores", "_braid_bands")):
                _assign_long_hair_weights(ex, lm)
    return scalp_obj, [cards_obj, *extras]


def build_beard_card_asset(
    beard_id: str,
    body: bpy.types.Object,
    rig: bpy.types.Object,
    lm: Dict[str, Vector],
    *,
    atlas_dir: Path = ATLAS_DIR,
) -> Tuple[bpy.types.Object, List[bpy.types.Object]]:
    """Build opaque jaw/cheek under-shell + layered hair-card full beard & joined mustache."""
    kd, _cos, nrms = _build_body_kdtree(body)
    allowed = _body_skin_indices(body)
    mw = body.matrix_world
    nmat = mw.to_3x3().inverted_safe().transposed()
    basis = body.data.shape_keys.key_blocks["Basis"] if body.data.shape_keys else None

    def v_world(vi: int) -> Vector:
        return mw @ (basis.data[vi].co if basis is not None else body.data.vertices[vi].co)

    hc = lm["head_center"]
    eye_z = lm["eye_l"].z
    jz = lm["jaw_z"]
    jy = lm["jaw_front_y"]
    hr = lm["head_rx"]

    chin_pts = [v_world(vi) for vi in allowed if jz - 0.010 <= v_world(vi).z <= jz + 0.024 and abs(v_world(vi).x) <= 0.030]
    chin_y = min((p.y for p in chin_pts), default=jy)
    mouth_z = jz + (eye_z - jz) * 0.42
    lip_pts = [v_world(vi) for vi in allowed if mouth_z - 0.002 <= v_world(vi).z <= mouth_z + 0.016 and abs(v_world(vi).x) <= 0.018]
    lip_y = min((p.y for p in lip_pts), default=chin_y - 0.006)
    ear_y = chin_y + 0.094

    scalp_mat = make_opaque_scalp_material("Beard_3D_Scalp_Tintable", atlas_dir)
    card_mat = make_hair_card_material("Beard_Card_Strand_Tintable", atlas_dir)

    # Layer 0: tight opaque cheek/jaw under-shell with clean mouth ellipse for ARKit jawOpen
    under_bm = bmesh.new()
    uv_l = under_bm.loops.layers.uv.verify()

    def in_beard_shell(co: Vector) -> bool:
        if co.y > ear_y or co.z < jz - 0.018 or abs(co.x) > hr * 0.96:
            return False
        ax = abs(co.x)
        ts = _clamp01((co.y - chin_y) / max(0.05, ear_y - chin_y))
        cmax = (mouth_z - 0.008) * (1.0 - ts) + (eye_z - 0.022) * ts
        if ax < 0.036:
            cmax = min(cmax, mouth_z - 0.012)
        if co.z > cmax:
            return False
        if co.y < chin_y + 0.042:
            mx = ax / 0.032
            mz = (co.z - (mouth_z + 0.001)) / 0.016
            if mx * mx + mz * mz < 1.0:
                return False
        return True

    vmap: Dict[int, bmesh.types.BMVert] = {}
    for poly in body.data.polygons:
        if not all(vi in allowed for vi in poly.vertices):
            continue
        if not all(in_beard_shell(v_world(vi)) for vi in poly.vertices):
            continue
        fvs = []
        for vi in poly.vertices:
            bv = vmap.get(vi)
            if bv is None:
                v = body.data.vertices[vi]
                co = v_world(vi)
                no = (nmat @ v.normal).normalized()
                if no.dot(co - hc) < 0.0:
                    no = -no
                bv = under_bm.verts.new(co + no * 0.0022)
                vmap[vi] = bv
            fvs.append(bv)
        try:
            f = under_bm.faces.new(fvs)
            f.smooth = True
            f.normal_update()
            if f.normal.dot(f.calc_center_median() - hc) < 0.0:
                f.normal_flip()
            for lp in f.loops:
                lv = lp.vert.co
                lp[uv_l].uv = ((lv.x / max(0.04, hr)) * 0.08 + 0.90, _clamp01(0.95 - (eye_z - lv.z) / 0.16 * 0.45))
        except ValueError:
            pass

    cards_bm = bmesh.new()
    # Cohesive joined upper-lip mustache hair cards (overlapping at x=0, zero gap!)
    for side in (-1.0, 1.0):
        m_ctrl = [
            Vector((-side * 0.004, lip_y - 0.002 - (0.0004 if side > 0 else 0.0), mouth_z + 0.010)),
            Vector((side * 0.016, lip_y + 0.002, mouth_z + 0.008)),
            Vector((side * 0.030, lip_y + 0.012, mouth_z - 0.001)),
            Vector((side * 0.041, lip_y + 0.026, mouth_z - 0.018)),
            Vector((side * 0.044, lip_y + 0.036, mouth_z - 0.038)),
        ]
        _drape_card(cards_bm, kd, nrms, hc, m_ctrl, [0.003, 0.006, 0.007, 0.006], 0.018, 5, steps=8, snap_frac_end=1.0, camber=0.22, flip_u=(side < 0))
    # Cheek sideburn-to-jaw transition cards (tucked smoothly inside cheek contour — zero ear floater!)
    for side in (-1.0, 1.0):
        for j in range(6):
            fj = j / 5.0
            rx = side * (hr * (0.60 + fj * 0.22))
            ry = chin_y + 0.024 + fj * 0.054
            rz = mouth_z - 0.006 + fj * 0.030
            drop_j = 0.074 * (1.0 - 0.38 * fj)
            ctrl = [
                Vector((rx, ry, rz)),
                Vector((rx * 0.96, ry - 0.008, (rz + jz) * 0.5)),
                Vector((rx * 0.88, ry - 0.014, jz - drop_j * 0.22)),
                Vector((rx * 0.72, ry - 0.012, jz - drop_j * 0.65)),
            ]
            _drape_card(cards_bm, kd, nrms, hc, ctrl, [0.003, 0.008, 0.010, 0.007], 0.034, 5 if j % 2 == 0 else 3, steps=6, snap_frac_end=0.68, camber=0.16, flip_u=(side < 0))
    # Tailored warrior chin beard hair-card curtain
    n_chin = 11
    for i in range(n_chin):
        u = (i / (n_chin - 1)) * 2.0 - 1.0
        au = abs(u)
        rx = u * 0.054
        ry = chin_y + (au * au) * 0.028
        rz = jz + 0.026 - au * 0.003
        drop = 0.078 * (1.0 - 0.38 * (au ** 1.35))
        ctrl = [
            Vector((rx, ry, rz)),
            Vector((rx * 0.94, ry - 0.009, jz - drop * 0.20)),
            Vector((rx * 0.78, ry - 0.012, jz - drop * 0.60)),
            Vector((rx * 0.50, ry - 0.006, jz - drop)),
        ]
        _drape_card(cards_bm, kd, nrms, hc, ctrl, [0.002, 0.010, 0.011, 0.007], 0.036, 5 if i % 2 == 0 else 1, steps=6, snap_frac_end=0.35, camber=0.28, flip_u=(i % 2 == 1))

    under_obj = _finalize_obj(f"Beard_{beard_id}_Scalp", under_bm, scalp_mat, rig, recalc_normals=False)
    cards_obj = _finalize_obj(f"Beard_{beard_id}_Cards", cards_bm, card_mat, rig, recalc_normals=True)
    return under_obj, [cards_obj]
