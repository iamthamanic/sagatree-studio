#!/usr/bin/env python3
"""
hair_strand_builder.py — Paket C (CC-05C) Sculpted 3D Hair, Beard & Eyebrow Builder.
0 Meshy credits. 100% local CC0-1.0 procedural Blender 5.0 geometry + generated strand PBR maps.

Eliminates jagged MakeHuman alpha-cutout planes with:
- Exact Body_Base skull-extracted scalp caps (zero bald gaps, guaranteed variant fit)
- Lenticular/diamond tapered 3D strand clumps snapped via KDTree (zero forehead clipping)
- Tileable 512x512 anisotropic vertical strand-flow OpenGL +Y normal, ORM & root-to-tip albedo
- Material names `Hair_3D_Strand_Tintable` / `Hair_Eyebrow_Tintable` for live 3-color runtime tinting
"""
from __future__ import annotations

import math
import random
from pathlib import Path
from typing import Dict, List, Optional, Sequence, Tuple

import bmesh
import bpy
from mathutils import Matrix, Vector
from mathutils.kdtree import KDTree

STRAND_TEX_SIZE = 512


def _clamp01(v: float) -> float:
    return 0.0 if v < 0.0 else (1.0 if v > 1.0 else v)


def _write_jpeg_pixels(path: Path, width: int, height: int, rgba_bytes: List[float], colorspace: str) -> Path:
    img = bpy.data.images.new(name=path.stem, width=width, height=height, alpha=False, float_buffer=False)
    img.colorspace_settings.name = colorspace
    img.pixels.foreach_set(rgba_bytes)
    img.filepath_raw = str(path)
    img.file_format = "JPEG"
    img.save()
    bpy.data.images.remove(img)
    return path


def ensure_strand_textures(tex_cache_dir: Path) -> Dict[str, Path]:
    """Generate CC0-1.0 512x512 neutral strand albedo, OpenGL +Y normal & ORM (AO/Rough/Metal)."""
    out_dir = tex_cache_dir / "cc05c_strand_pbr"
    out_dir.mkdir(parents=True, exist_ok=True)
    albedo_p = out_dir / "strand_albedo_neutral.jpg"
    normal_p = out_dir / "strand_normal_opengl.jpg"
    orm_p = out_dir / "strand_orm.jpg"
    if albedo_p.exists() and normal_p.exists() and orm_p.exists():
        return {"albedo": albedo_p, "normal": normal_p, "orm": orm_p}

    s = STRAND_TEX_SIZE
    rng = random.Random(20261227)
    # Precompute 1D periodic strand height profile across X (horizontal across clump width)
    col_freq = [rng.random() for _ in range(s)]
    smooth_h = [0.0] * s
    for x in range(s):
        v = 0.0
        v += 0.55 * math.sin((x / s) * math.tau * 22.0 + 0.4)
        v += 0.30 * math.sin((x / s) * math.tau * 47.0 + 1.9)
        v += 0.15 * math.sin((x / s) * math.tau * 89.0 + 3.1)
        v += 0.18 * (col_freq[x] - 0.5)
        smooth_h[x] = v
    # Light 3-tap blur across X for clean normals
    h_prof = [
        0.25 * smooth_h[(x - 1) % s] + 0.50 * smooth_h[x] + 0.25 * smooth_h[(x + 1) % s]
        for x in range(s)
    ]

    alb: List[float] = [1.0] * (s * s * 4)
    nrm: List[float] = [1.0] * (s * s * 4)
    orm: List[float] = [1.0] * (s * s * 4)

    for y in range(s):
        v_coord = y / max(1, s - 1)  # 0 = root, 1 = tip
        root_ao = 0.58 + 0.42 * _clamp01(v_coord / 0.28)
        tip_soft = 0.88 + 0.12 * (1.0 - _clamp01((v_coord - 0.72) / 0.28))
        # Silky Kajiya-Kay-like sheen band in mid-length (lower roughness)
        sheen_band = math.exp(-((v_coord - 0.42) ** 2) / 0.06)
        base_rough = 0.56 - 0.18 * sheen_band

        row_off = y * s * 4
        for x in range(s):
            idx = row_off + x * 4
            h = h_prof[x]
            dh_dx = (h_prof[(x + 1) % s] - h_prof[(x - 1) % s]) * 0.55
            # Slight wavy flow along Y
            dh_dy = 0.04 * math.sin(v_coord * math.tau * 2.0 + (x / s) * math.tau * 6.0)
            nx, ny, nz = -dh_dx, -dh_dy, 1.0
            nlen = math.sqrt(nx * nx + ny * ny + nz * nz)
            nx, ny, nz = nx / nlen, ny / nlen, nz / nlen

            lum = _clamp01((0.80 + 0.14 * h) * root_ao * tip_soft)
            alb[idx] = lum
            alb[idx + 1] = lum
            alb[idx + 2] = lum

            nrm[idx] = _clamp01(nx * 0.5 + 0.5)
            nrm[idx + 1] = _clamp01(ny * 0.5 + 0.5)
            nrm[idx + 2] = _clamp01(nz * 0.5 + 0.5)

            ao = _clamp01(root_ao * (0.90 + 0.10 * h))
            rough = _clamp01(base_rough - 0.06 * h)
            orm[idx] = ao       # R = Occlusion
            orm[idx + 1] = rough  # G = Roughness
            orm[idx + 2] = 0.0    # B = Metalness

    _write_jpeg_pixels(albedo_p, s, s, alb, "sRGB")
    _write_jpeg_pixels(normal_p, s, s, nrm, "Non-Color")
    _write_jpeg_pixels(orm_p, s, s, orm, "Non-Color")
    return {"albedo": albedo_p, "normal": normal_p, "orm": orm_p}


def _load_img(path: Path, colorspace: str) -> bpy.types.Image:
    key = str(path.resolve())
    for img in bpy.data.images:
        if img.filepath == key or img.filepath_raw == key:
            return img
    img = bpy.data.images.load(key, check_existing=True)
    img.colorspace_settings.name = colorspace
    try:
        img.pack()
    except Exception as exc:
        print(f"[WARN] Failed to pack image {path.name}: {exc}")
    return img


def make_strand_material(
    name: str,
    strand_tex: Dict[str, Path],
    base_rgb: Tuple[float, float, float] = (1.0, 1.0, 1.0),
    *,
    roughness_scale: float = 1.0,
) -> bpy.types.Material:
    """Opaque PBR strand material named with `Hair`/`Beard`/`Eyebrow` for live runtime tinting."""
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    mat.use_backface_culling = False
    nodes = mat.node_tree.nodes
    links = mat.node_tree.links
    nodes.clear()

    out = nodes.new("ShaderNodeOutputMaterial")
    bsdf = nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.inputs["Base Color"].default_value = (*base_rgb, 1.0)
    bsdf.inputs["Metallic"].default_value = 0.0
    bsdf.inputs["Roughness"].default_value = 0.48 * roughness_scale
    if "Specular IOR Level" in bsdf.inputs:
        bsdf.inputs["Specular IOR Level"].default_value = 0.62
    links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])

    tex_alb = nodes.new("ShaderNodeTexImage")
    tex_alb.image = _load_img(strand_tex["albedo"], "sRGB")
    links.new(tex_alb.outputs["Color"], bsdf.inputs["Base Color"])

    tex_nrm = nodes.new("ShaderNodeTexImage")
    tex_nrm.image = _load_img(strand_tex["normal"], "Non-Color")
    nrm_node = nodes.new("ShaderNodeNormalMap")
    nrm_node.inputs["Strength"].default_value = 0.85
    links.new(tex_nrm.outputs["Color"], nrm_node.inputs["Color"])
    links.new(nrm_node.outputs["Normal"], bsdf.inputs["Normal"])

    tex_orm = nodes.new("ShaderNodeTexImage")
    tex_orm.image = _load_img(strand_tex["orm"], "Non-Color")
    sep = nodes.new("ShaderNodeSeparateColor")
    links.new(tex_orm.outputs["Color"], sep.inputs["Color"])
    links.new(sep.outputs["Green"], bsdf.inputs["Roughness"])
    links.new(sep.outputs["Blue"], bsdf.inputs["Metallic"])

    # glTF exporter recognizes AO via a group named "glTF Settings" -> Occlusion
    gltf_grp = bpy.data.node_groups.get("glTF Settings")
    if gltf_grp is None:
        gltf_grp = bpy.data.node_groups.new("glTF Settings", "ShaderNodeTree")
        gltf_grp.interface.new_socket(name="Occlusion", in_out="INPUT", socket_type="NodeSocketFloat")
    grp_node = nodes.new("ShaderNodeGroup")
    grp_node.node_tree = gltf_grp
    links.new(sep.outputs["Red"], grp_node.inputs["Occlusion"])

    return mat


def _body_skin_vertex_indices(body: bpy.types.Object) -> Optional[set]:
    body_vg = body.vertex_groups.get("body")
    if body_vg is None:
        return None
    idx = body_vg.index
    return {
        v.index
        for v in body.data.vertices
        if any(g.group == idx and g.weight > 0.5 for g in v.groups)
    }


def _build_body_kdtree(body: bpy.types.Object) -> Tuple[KDTree, List[Vector], List[Vector]]:
    mw = body.matrix_world
    nmat = mw.to_3x3().inverted_safe().transposed()
    verts = body.data.vertices
    allowed = _body_skin_vertex_indices(body)
    valid_ids = [i for i in range(len(verts)) if allowed is None or i in allowed]
    kd = KDTree(len(valid_ids))
    cos: List[Vector] = []
    nrms: List[Vector] = []
    for k, i in enumerate(valid_ids):
        v = verts[i]
        co = mw @ v.co
        no = (nmat @ v.normal).normalized()
        cos.append(co)
        nrms.append(no)
        kd.insert(co, k)
    kd.balance()
    return kd, cos, nrms


def _build_brow_surface_samples(body: bpy.types.Object, lm: Dict[str, Vector]) -> List[Tuple[Vector, Vector]]:
    """Collect outermost body_vg forehead/brow-ridge skin vertices (never eye socket interiors)."""
    body.data.update()
    mw = body.matrix_world
    nmat = mw.to_3x3().inverted_safe().transposed()
    basis = body.data.shape_keys.key_blocks["Basis"] if body.data.shape_keys else None
    verts = body.data.vertices
    allowed = _body_skin_vertex_indices(body)
    eye_l = lm["eye_l"]
    hr = lm["head_rx"]
    # Evaluate on Basis shape key (matches exported VRM rest mesh!)
    def world_co(i: int) -> Vector:
        return mw @ (basis.data[i].co if basis is not None else verts[i].co)
    # Supraorbital ridge sits ~16-50 mm above eyeball center, strictly on the outer front face.
    z_min = eye_l.z + 0.016
    z_max = eye_l.z + 0.050
    out: List[Tuple[Vector, Vector]] = []
    fallback: List[Tuple[Vector, Vector]] = []
    for i, v in enumerate(verts):
        if allowed is not None and i not in allowed:
            continue
        co = world_co(i)
        if co.z < z_min or co.z > z_max or co.y >= eye_l.y + 0.025 or abs(co.x) > hr * 0.96:
            continue
        no = (nmat @ v.normal).normalized()
        if no.length < 1e-4:
            no = Vector((0.0, -1.0, 0.0))
        elif no.y > 0.0:
            no = -no
        fallback.append((co, no))
        if no.y <= -0.25:
            out.append((co, no))
    samples = out if out else fallback
    if not samples:
        raise ValueError(
            f"No brow surface samples found (eye_l={eye_l}, hr={hr}, allowed={0 if allowed is None else len(allowed)})"
        )
    return samples


def _frontmost_brow_hit(samples: List[Tuple[Vector, Vector]], x: float, z: float) -> Tuple[Vector, Vector]:
    """Return the outermost (-Y) skin point near (x, z) along with averaged local outward normal."""
    band = [(co, no) for co, no in samples if abs(co.x - x) <= 0.012 and abs(co.z - z) <= 0.010]
    if not band:
        band = sorted(samples, key=lambda item: (item[0].x - x) ** 2 + (item[0].z - z) ** 2)[:6]
    # Take the frontmost vertex (minimum Y in Blender -Y-forward coords)
    front_co, front_no = min(band, key=lambda item: item[0].y)
    # Use the requested (x, z) projected slightly onto frontmost Y so the brow arc stays silky smooth
    smooth_y = sum(co.y for co, _ in sorted(band, key=lambda item: item[0].y)[:3]) / min(3, len(band))
    avg_n = Vector((0.0, 0.0, 0.0))
    for _, no in sorted(band, key=lambda item: item[0].y)[:4]:
        avg_n += no
    if avg_n.length < 1e-5:
        avg_n = front_no
    else:
        avg_n.normalize()
    return Vector((x, smooth_y, z)), avg_n


def _snap_outside(pt: Vector, kd: KDTree, nrms: List[Vector], min_offset: float) -> Vector:
    co, idx, dist = kd.find(pt)
    n = nrms[idx]
    delta = pt - co
    # If inside skull or closer than min_offset, push along surface normal
    if delta.dot(n) < min_offset:
        return co + n * min_offset
    return pt


def _sample_spline(ctrl: Sequence[Vector], steps: int) -> List[Vector]:
    n = len(ctrl)
    if n < 2:
        return list(ctrl)
    out: List[Vector] = []
    for k in range(steps + 1):
        t_all = (k / steps) * (n - 1)
        seg = min(n - 2, int(t_all))
        t = t_all - seg
        p0 = ctrl[max(0, seg - 1)]
        p1 = ctrl[seg]
        p2 = ctrl[seg + 1]
        p3 = ctrl[min(n - 1, seg + 2)]
        t2 = t * t
        t3 = t2 * t
        pt = 0.5 * (
            (2.0 * p1)
            + (-p0 + p2) * t
            + (2.0 * p0 - 5.0 * p1 + 4.0 * p2 - p3) * t2
            + (-p0 + 3.0 * p1 - 3.0 * p2 + p3) * t3
        )
        out.append(pt)
    return out


def _add_strand_clump(
    bm: bmesh.types.BMesh,
    pts: Sequence[Vector],
    widths: Sequence[float],
    thicknesses: Sequence[float],
    head_center: Vector,
    *,
    segs: int = 6,
    twist_total: float = 0.0,
) -> None:
    """Lenticular/diamond tapered 3D hair lock with parallel-transported frame & clean UVs."""
    uv_layer = bm.loops.layers.uv.verify()
    n_pts = len(pts)
    if n_pts < 2:
        return
    rings = []
    prev_out: Optional[Vector] = None
    for i, p in enumerate(pts):
        frac = i / max(1, n_pts - 1)
        if i == 0:
            t = (pts[1] - pts[0]).normalized()
        elif i == n_pts - 1:
            t = (pts[-1] - pts[-2]).normalized()
        else:
            t = (pts[i + 1] - pts[i - 1]).normalized()
        if t.length < 1e-6:
            t = Vector((0, 0, -1))

        # Orient flat face perpendicular to outward vector from head center
        radial = p - head_center
        if radial.length < 1e-4:
            radial = Vector((0, -1, 0))
        out_dir = radial - t * radial.dot(t)
        if out_dir.length < 1e-4:
            out_dir = prev_out if prev_out is not None else Vector((0, 1, 0))
        out_dir.normalize()
        if prev_out is not None and out_dir.dot(prev_out) < 0.0:
            out_dir = -out_dir
        prev_out = out_dir

        side_dir = t.cross(out_dir).normalized()
        if abs(twist_total) > 1e-4:
            ang = twist_total * frac
            ca, sa = math.cos(ang), math.sin(ang)
            side_dir, out_dir = side_dir * ca + out_dir * sa, -side_dir * sa + out_dir * ca

        w = max(0.0008, widths[i])
        th = max(0.0006, thicknesses[i])
        ring = []
        for j in range(segs):
            a = (j / segs) * math.tau
            # Crisp lenticular ridge profile: flat-ish inner side, softly peaked outer ridge
            ca, sa = math.cos(a), math.sin(a)
            ridge = 1.15 if sa > 0 else 0.65
            off = side_dir * (ca * w) + out_dir * (sa * th * ridge)
            ring.append(bm.verts.new(p + off))
        rings.append(ring)

    for i in range(n_pts - 1):
        v0 = i / max(1, n_pts - 1)
        v1 = (i + 1) / max(1, n_pts - 1)
        for j in range(segs):
            jn = (j + 1) % segs
            f = bm.faces.new((rings[i][j], rings[i + 1][j], rings[i + 1][jn], rings[i][jn]))
            f.smooth = True
            u0 = j / segs
            u1 = (j + 1) / segs
            f.loops[0][uv_layer].uv = (u0, v0)
            f.loops[1][uv_layer].uv = (u0, v1)
            f.loops[2][uv_layer].uv = (u1, v1)
            f.loops[3][uv_layer].uv = (u1, v0)

    # Cap root & tip cleanly
    try:
        rf = bm.faces.new(list(reversed(rings[0])))
        for lp in rf.loops:
            lp[uv_layer].uv = (0.5, 0.0)
        tf = bm.faces.new(rings[-1])
        for lp in tf.loops:
            lp[uv_layer].uv = (0.5, 1.0)
    except ValueError:
        pass


def _add_scalp_cap(
    bm: bmesh.types.BMesh,
    body: bpy.types.Object,
    lm: Dict[str, Vector],
    *,
    offset_m: float = 0.0024,
    forehead_drop: float = 0.0,
    side_width_frac: float = 0.98,
    nape_drop: float = 0.0,
) -> None:
    """Extract clean scalp cap strictly from body_vg polygons (zero helper cages, outward normals)."""
    uv_layer = bm.loops.layers.uv.verify()
    mw = body.matrix_world
    nmat = mw.to_3x3().inverted_safe().transposed()
    allowed = _body_skin_vertex_indices(body)
    if allowed is None:
        raise ValueError("build_scalp_under_cap requires 'body' vertex group to exclude helper cages")
    basis = body.data.shape_keys.key_blocks["Basis"] if body.data.shape_keys else None
    hc = lm["head_center"]
    eye_z = lm["eye_l"].z
    crown_z = lm["crown_z"]
    hy = lm["head_front_y"]
    hb = lm["head_back_y"]
    hr = lm["head_rx"]
    h_mid_y = (hy + hb) * 0.5
    h_span_y = max(0.08, hb - hy)

    vmap: Dict[int, bmesh.types.BMVert] = {}
    for poly in body.data.polygons:
        if not all(vi in allowed for vi in poly.vertices):
            continue
        pc = mw @ poly.center
        if pc.z < eye_z - 0.055 - nape_drop:
            continue
        # Smooth hairline boundary: high at front forehead, curves down at temples & nape
        t_back = _clamp01((pc.y - hy) / h_span_y)
        min_z = (eye_z + 0.050 - forehead_drop) * (1.0 - t_back) + (eye_z - 0.042 - nape_drop) * t_back
        if pc.z < min_z:
            continue
        if abs(pc.x) > hr * 1.18:
            continue
        if side_width_frac < 0.99 and pc.y < h_mid_y + 0.075 and pc.z < crown_z - 0.015:
            if abs(pc.x) > hr * side_width_frac:
                continue
        verts = []
        for vi in poly.vertices:
            bv = vmap.get(vi)
            if bv is None:
                v = body.data.vertices[vi]
                raw_co = basis.data[vi].co if basis is not None else v.co
                co = mw @ raw_co
                no = (nmat @ v.normal).normalized()
                if no.dot(co - hc) < 0.0:
                    no = -no
                bv = bm.verts.new(co + no * offset_m)
                vmap[vi] = bv
            verts.append(bv)
        try:
            f = bm.faces.new(verts)
            f.smooth = True
            f.normal_update()
            if f.normal.dot(f.calc_center_median() - hc) < 0.0:
                f.normal_flip()
            for lp in f.loops:
                lv = lp.vert.co
                u = (lv.x / max(0.05, hr)) * 0.45 + 0.5
                v_c = _clamp01((crown_z - lv.z) / max(0.08, crown_z - eye_z + 0.06))
                lp[uv_layer].uv = (u, v_c)
        except ValueError:
            pass


def _finalize_bmesh_obj(
    name: str,
    bm: bmesh.types.BMesh,
    mat: bpy.types.Material,
    rig: bpy.types.Object,
    *,
    recalc_normals: bool = True,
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
    vg = obj.vertex_groups.new(name="head")
    vg.add(list(range(len(mesh.vertices))), 1.0, "REPLACE")
    mod = obj.modifiers.new(name="Armature", type="ARMATURE")
    mod.object = rig
    return obj


def build_scalp_under_cap(
    body: bpy.types.Object,
    rig: bpy.types.Object,
    lm: Dict[str, Vector],
    strand_tex: Dict[str, Path],
    *,
    side_width_frac: float = 0.98,
    forehead_drop: float = 0.0,
    nape_drop: float = 0.0,
    offset_m: float = 0.0024,
) -> bpy.types.Object:
    """Build a fitted opaque Hair_3D_Scalp_Tintable under-cap strictly from body_vg skin faces."""
    mat = make_strand_material("Hair_3D_Scalp_Tintable", strand_tex, roughness_scale=1.18)
    bm = bmesh.new()
    _add_scalp_cap(
        bm,
        body,
        lm,
        offset_m=offset_m,
        forehead_drop=forehead_drop,
        side_width_frac=side_width_frac,
        nape_drop=nape_drop,
    )
    return _finalize_bmesh_obj("Hair_Scalp_Cap", bm, mat, rig, recalc_normals=False)


def _make_clump_profile(steps: int, base_w: float, base_t: float, tip_frac: float = 0.14) -> Tuple[List[float], List[float]]:
    ws: List[float] = []
    ts: List[float] = []
    for k in range(steps + 1):
        f = k / max(1, steps)
        # Plump near root/mid, smoothly tapered pointed tip
        env = math.sin(min(1.0, f * 1.15 + 0.12) * math.pi * 0.5) * (1.0 - f * f * (1.0 - tip_frac))
        if f > 0.78:
            t_t = (f - 0.78) / 0.22
            env *= (1.0 - t_t * 0.65)
        ws.append(base_w * max(0.12, env))
        ts.append(base_t * max(0.12, env))
    return ws, ts


def _add_crown_lock(
    bm: bmesh.types.BMesh,
    kd: KDTree,
    nrms: List[Vector],
    head_c: Vector,
    root_guess: Vector,
    waypoints: Sequence[Vector],
    width: float,
    thick: float,
    *,
    steps: int = 8,
    min_off: float = 0.006,
    twist: float = 0.0,
) -> None:
    r_co, r_idx, _ = kd.find(root_guess)
    root = r_co + nrms[r_idx] * 0.0015
    ctrl = [root] + list(waypoints)
    pts = _sample_spline(ctrl, steps)
    for i in range(1, len(pts)):
        pts[i] = _snap_outside(pts[i], kd, nrms, min_off)
    ws, ts = _make_clump_profile(steps, width, thick)
    _add_strand_clump(bm, pts, ws, ts, head_c, segs=6, twist_total=twist)


def build_sculpted_hair(
    hair_id: str,
    body: bpy.types.Object,
    rig: bpy.types.Object,
    lm: Dict[str, Vector],
    strand_tex: Dict[str, Path],
    make_accent_mat,
) -> Tuple[bpy.types.Object, List[bpy.types.Object]]:
    """Build sculpted 3D hair locks + fitted scalp cap. Returns (main_hair_obj, extra_accent_objs)."""
    kd, _cos, nrms = _build_body_kdtree(body)
    mat_h = make_strand_material("Hair_3D_Strand_Tintable", strand_tex)
    bm = bmesh.new()
    extras: List[bpy.types.Object] = []

    hc = lm["head_center"]
    eye_z = lm["eye_l"].z
    crown_z = lm["crown_z"]
    hy = lm["head_front_y"]
    hb = lm["head_back_y"]
    hr = lm["head_rx"]
    h_span_y = hb - hy

    is_shaved_sides = hair_id in ("warrior-mohawk", "buzz-undercut")
    _add_scalp_cap(
        bm,
        body,
        lm,
        offset_m=0.0028,
        forehead_drop=0.006 if hair_id in ("short", "crew-cut") else 0.0,
        side_width_frac=0.98,
        nape_drop=0.008 if hair_id in ("long", "silver-cascade", "dwarf-braids") else 0.0,
    )

    if hair_id == "warrior-mohawk":
        for i in range(11):
            t = i / 10.0
            y = hy + 0.032 + t * (h_span_y - 0.048)
            z = crown_z - 0.015 * ((t - 0.45) ** 2) * 3.0
            h_spike = 0.072 - 0.025 * abs(t - 0.35)
            _add_crown_lock(
                bm, kd, nrms, hc, Vector((0.0, y, z)),
                [Vector((0.0, y + 0.012, z + h_spike * 0.6)), Vector((0.0, y + 0.032, z + h_spike))],
                0.018, 0.016, steps=5,
            )

    elif hair_id in ("short", "crew-cut"):
        n_locks = 12 if hair_id == "crew-cut" else 14
        lock_len = 0.032 if hair_id == "crew-cut" else 0.056
        for i in range(n_locks):
            u = (i / max(1, n_locks - 1)) * 2.0 - 1.0
            x = u * hr * 0.78
            # Swept front bangs + crown volume
            y0 = hy + 0.040 + (1.0 - abs(u)) * 0.022
            z0 = crown_z - 0.018 - abs(u) * 0.025
            _add_crown_lock(
                bm, kd, nrms, hc, Vector((x, y0, z0)),
                [
                    Vector((x * 1.05, y0 - 0.024, z0 + 0.016)),
                    Vector((x * 1.08 + 0.014, y0 - lock_len, z0 - 0.012)),
                ],
                0.019, 0.011, steps=6,
            )
        # Side & back short layering
        for i in range(10):
            ang = -0.35 * math.pi + (i / 9.0) * 1.7 * math.pi
            sx = math.sin(ang) * hr * 0.92
            sy = (hy + hb) * 0.5 + math.cos(ang) * h_span_y * 0.44
            sz = crown_z - 0.028
            _add_crown_lock(
                bm, kd, nrms, hc, Vector((sx, sy, sz)),
                [
                    Vector((sx * 1.06, sy + 0.012, sz - 0.035)),
                    Vector((sx * 1.02, sy + 0.010, sz - 0.068 - (0.014 if hair_id == "short" else 0.0))),
                ],
                0.021, 0.010, steps=6,
            )

    elif hair_id == "buzz-undercut":
        # Swept-over thick undercut top locks
        for i in range(11):
            t = i / 10.0
            x = -hr * 0.35 + (i % 3) * 0.018
            y = hy + 0.028 + t * (h_span_y * 0.68)
            z = crown_z - 0.008 - abs(t - 0.4) * 0.02
            _add_crown_lock(
                bm, kd, nrms, hc, Vector((x, y, z)),
                [
                    Vector((x + hr * 0.42, y - 0.014, z + 0.034)),
                    Vector((x + hr * 0.68, y - 0.006, z + 0.012)),
                ],
                0.020, 0.013, steps=6,
            )

    elif hair_id in ("long", "silver-cascade", "mage-hood-hair"):
        length = 0.34 if hair_id == "long" else (0.38 if hair_id == "silver-cascade" else 0.19)
        wave_amp = 0.026 if hair_id == "silver-cascade" else (0.016 if hair_id == "long" else 0.022)
        # Curtain of back + side sweeping locks
        n_back = 16
        for i in range(n_back):
            frac = i / (n_back - 1)
            ang = math.pi * (0.28 + frac * 1.44)  # sweeps left ear -> back -> right ear
            sx = math.sin(ang) * hr * 0.90
            sy = (hy + hb) * 0.5 + math.cos(ang) * h_span_y * 0.42
            # Wait: cos(pi) = -1 -> negative Y is FRONT! Flip cos sign so pi = back (+Y)!
            sy = (hy + hb) * 0.5 - math.cos(ang) * h_span_y * 0.42
            sz = crown_z - 0.012
            swirl = math.sin(frac * math.tau * 2.0) * wave_amp
            _add_crown_lock(
                bm, kd, nrms, hc, Vector((sx * 0.6, sy, sz)),
                [
                    Vector((sx * 1.08, sy + 0.028, eye_z + 0.03)),
                    Vector((sx * 1.18 + swirl, sy + 0.052, eye_z - length * 0.45)),
                    Vector((sx * 1.24 - swirl * 0.6, sy + 0.058, eye_z - length)),
                ],
                0.025, 0.013, steps=8, min_off=0.008,
            )
        # Parted front bangs framing face
        for side in (-1.0, 1.0):
            for k in range(3):
                off_x = side * (0.016 + k * 0.026)
                _add_crown_lock(
                    bm, kd, nrms, hc, Vector((side * 0.008, hy + 0.044, crown_z - 0.008)),
                    [
                        Vector((off_x * 1.1, hy + 0.008, eye_z + 0.068)),
                        Vector((side * (hr + 0.012 + k * 0.005), hy + 0.028, eye_z - 0.03 - k * 0.03)),
                    ],
                    0.019, 0.010, steps=7, min_off=0.006,
                )

    elif hair_id in ("braided", "dwarf-braids"):
        # Crown swept locks
        for i in range(10):
            u = (i / 9.0) * 2.0 - 1.0
            _add_crown_lock(
                bm, kd, nrms, hc, Vector((u * hr * 0.45, hy + 0.042, crown_z - 0.012)),
                [
                    Vector((u * hr * 0.85, (hy + hb) * 0.5, crown_z - 0.005)),
                    Vector((u * hr * 0.72, hb + 0.016, eye_z - 0.01)),
                ],
                0.023, 0.012, steps=6,
            )
        # Heavy twisted braids
        for side in (-1.0, 1.0):
            b_y = hy + 0.045 if hair_id == "dwarf-braids" else hb + 0.022
            b_x = side * (hr + 0.016 if hair_id == "dwarf-braids" else 0.042)
            _add_crown_lock(
                bm, kd, nrms, hc, Vector((side * hr * 0.72, b_y, eye_z + 0.02)),
                [
                    Vector((b_x, b_y - (0.024 if hair_id == "dwarf-braids" else -0.025), eye_z - 0.09)),
                    Vector((b_x * 0.96, b_y - (0.036 if hair_id == "dwarf-braids" else -0.032), eye_z - 0.21)),
                    Vector((b_x * 0.92, b_y - (0.030 if hair_id == "dwarf-braids" else -0.028), eye_z - 0.29)),
                ],
                0.021, 0.019, steps=10, twist=math.pi * 4.5, min_off=0.009,
            )
            if hair_id == "dwarf-braids":
                bm_r = bmesh.new()
                bmesh.ops.create_cone(
                    bm_r, cap_ends=True, cap_tris=False, segments=12,
                    radius1=0.020, radius2=0.020, depth=0.018,
                    matrix=Matrix.Translation(Vector((b_x * 0.96, b_y - 0.035, eye_z - 0.205))),
                )
                extras.append(_finalize_bmesh_obj(f"hair_gold_cuff_{int(side)}", bm_r, make_accent_mat("Hair_Gold_Cuff", (0.86, 0.65, 0.24), roughness=0.25, metallic=0.90), rig))

    elif hair_id in ("topknot", "ponytail-tech"):
        # Sleek swept-back scalp locks converging at knot anchor
        knot_z = crown_z + (0.036 if hair_id == "topknot" else 0.008)
        knot_y = hb + (0.010 if hair_id == "topknot" else 0.036)
        for i in range(12):
            ang = (i / 12.0) * math.tau
            rx = math.sin(ang) * hr * 0.78
            ry = (hy + hb) * 0.5 - math.cos(ang) * h_span_y * 0.40
            _add_crown_lock(
                bm, kd, nrms, hc, Vector((rx, ry, eye_z + 0.05)),
                [Vector((rx * 0.5, (ry + knot_y) * 0.5, crown_z)), Vector((0.0, knot_y, knot_z))],
                0.020, 0.010, steps=6,
            )
        if hair_id == "topknot":
            bmesh.ops.create_uvsphere(
                bm, u_segments=12, v_segments=8, radius=0.042,
                matrix=Matrix.Translation(Vector((0.0, knot_y, knot_z + 0.014))) @ Matrix.Diagonal((1.05, 0.95, 0.88, 1.0)),
            )
        else:
            bm_c = bmesh.new()
            bmesh.ops.create_cone(
                bm_c, cap_ends=True, cap_tris=False, segments=12,
                radius1=0.024, radius2=0.022, depth=0.022,
                matrix=Matrix.Translation(Vector((0.0, knot_y + 0.005, knot_z))) @ Matrix.Rotation(math.radians(70), 4, "X"),
            )
            extras.append(_finalize_bmesh_obj("hair_tech_cuff", bm_c, make_accent_mat("Hair_Neon_Accent", (0.14, 0.84, 0.96), roughness=0.22, metallic=0.72, emission=(0.14, 0.84, 0.96), emission_strength=3.2), rig))
        for k in range(5):
            ox = (k - 2) * 0.014
            _add_crown_lock(
                bm, kd, nrms, hc, Vector((ox * 0.4, knot_y + 0.006, knot_z)),
                [
                    Vector((ox * 1.1, knot_y + 0.058, knot_z - 0.05)),
                    Vector((ox * 1.3, knot_y + 0.072, knot_z - 0.17)),
                    Vector((ox * 1.1, knot_y + 0.056, knot_z - 0.27)),
                ],
                0.018, 0.012, steps=8, min_off=0.009,
            )

    else:  # wild, neon-spikes, data-cables, zero-g-float
        n_sp = 18 if hair_id in ("wild", "zero-g-float") else 14
        rng = random.Random(hash(hair_id) & 0xFFFF)
        for i in range(n_sp):
            ang = -0.78 * math.pi + (i / max(1, n_sp - 1)) * 1.56 * math.pi
            sx = math.sin(ang) * hr * 0.85
            sy = (hy + hb) * 0.5 - math.cos(ang) * h_span_y * 0.42
            sz = crown_z - 0.018 - rng.uniform(0.0, 0.025)
            out = Vector((sx, sy - (hy + hb) * 0.5, 0.06)).normalized()
            if hair_id == "zero-g-float":
                p1 = Vector((sx, sy, sz)) + out * 0.06 + Vector((0, 0.015, 0.08))
                p2 = p1 + out * 0.07 + Vector((rng.uniform(-0.02, 0.02), 0.02, 0.09))
            elif hair_id == "neon-spikes":
                p1 = Vector((sx, sy, sz)) + out * 0.045 + Vector((0, -0.02, 0.045))
                p2 = p1 + out * 0.055 + Vector((0.01, -0.01, 0.03))
            elif hair_id == "data-cables":
                p1 = Vector((sx * 1.05, sy, sz)) + Vector((0, -0.018, 0.018))
                p2 = p1 + Vector((sx * 0.08, -0.022, -0.025))
            else:  # wild
                p1 = Vector((sx, sy, sz)) + out * 0.048 + Vector((0, 0.01, 0.02))
                p2 = p1 + out * 0.045 + Vector((rng.uniform(-0.02, 0.02), 0.025, -0.055))
            _add_crown_lock(bm, kd, nrms, hc, Vector((sx, sy, sz)), [p1, p2], 0.020, 0.012, steps=6, min_off=0.007)
        if hair_id == "neon-spikes":
            bm_n = bmesh.new()
            for side in (-1.0, 1.0):
                _add_crown_lock(
                    bm_n, kd, nrms, hc, Vector((side * 0.028, hy + 0.036, crown_z - 0.006)),
                    [Vector((side * 0.045, hy - 0.012, crown_z + 0.052)), Vector((side * 0.056, hy - 0.028, crown_z + 0.088))],
                    0.010, 0.009, steps=5,
                )
            extras.append(_finalize_bmesh_obj("hair_neon_spikes_accent", bm_n, make_accent_mat("Hair_Neon_Accent", (0.12, 0.88, 0.98), roughness=0.16, emission=(0.12, 0.88, 0.98), emission_strength=3.6), rig))

    main_obj = _finalize_bmesh_obj(f"Hair_{hair_id}", bm, mat_h, rig)
    return main_obj, extras


def build_sculpted_beard(
    beard_id: str,
    body: bpy.types.Object,
    rig: bpy.types.Object,
    lm: Dict[str, Vector],
    strand_tex: Dict[str, Path],
    make_accent_mat,
) -> Tuple[bpy.types.Object, List[bpy.types.Object]]:
    kd, _cos, nrms = _build_body_kdtree(body)
    mat_b = make_strand_material("Beard_3D_Strand_Tintable", strand_tex, roughness_scale=1.08)
    bm = bmesh.new()
    extras: List[bpy.types.Object] = []

    hc = lm["head_center"]
    hy = lm["head_front_y"]
    jz = lm["jaw_z"]
    jy = lm["jaw_front_y"]
    hr = lm["head_rx"]
    eye_z = lm["eye_l"].z
    mouth_z = jz + (eye_z - jz) * 0.36

    # Mustache locks (all beard styles except pure goatee still benefit; mustache-thin is solo)
    if beard_id in ("mustache-thin", "beard-short", "beard-full", "beard-braided", "goatee"):
        m_w = 0.0052 if beard_id == "mustache-thin" else 0.0078
        m_len = 0.048 if beard_id == "mustache-thin" else 0.056
        for side in (-1.0, 1.0):
            _add_crown_lock(
                bm, kd, nrms, hc, Vector((side * 0.008, jy - 0.008, mouth_z + 0.011)),
                [
                    Vector((side * 0.026, jy - 0.004, mouth_z + 0.008)),
                    Vector((side * m_len * 0.85, jy + 0.012, mouth_z - 0.006)),
                    Vector((side * m_len, jy + 0.022, mouth_z - (0.002 if beard_id == "mustache-thin" else 0.018))),
                ],
                m_w, m_w * 0.72, steps=6, min_off=0.0032,
            )

    if beard_id in ("beard-short", "beard-full", "beard-braided"):
        drop = 0.032 if beard_id == "beard-short" else (0.145 if beard_id == "beard-full" else 0.165)
        n_locks = 9 if beard_id == "beard-short" else 13
        for i in range(n_locks):
            u = (i / (n_locks - 1)) * 2.0 - 1.0
            rx = u * hr * 0.68
            ry = jy + abs(u) * 0.046
            rz = jz + 0.026 + abs(u) * 0.024
            d_i = drop * (1.0 - 0.42 * abs(u))
            _add_crown_lock(
                bm, kd, nrms, hc, Vector((rx, ry, rz)),
                [
                    Vector((rx * 0.92, ry - 0.012, jz - d_i * 0.45)),
                    Vector((rx * (0.45 if beard_id == "beard-braided" else 0.75), ry - 0.010, jz - d_i)),
                ],
                0.012 if beard_id == "beard-short" else 0.017,
                0.009 if beard_id == "beard-short" else 0.014,
                steps=7,
                min_off=0.0038,
                twist=(math.pi * 3.0 if (beard_id == "beard-braided" and abs(u) < 0.35) else 0.0),
            )
        if beard_id == "beard-braided":
            bm_r = bmesh.new()
            for side in (-1.0, 1.0):
                bmesh.ops.create_cone(
                    bm_r, cap_ends=True, cap_tris=False, segments=12,
                    radius1=0.016, radius2=0.016, depth=0.014,
                    matrix=Matrix.Translation(Vector((side * 0.018, jy - 0.008, jz - 0.115))),
                )
            extras.append(_finalize_bmesh_obj("beard_gold_ring", bm_r, make_accent_mat("Beard_Gold_Ring", (0.86, 0.65, 0.24), roughness=0.25, metallic=0.90), rig))

    elif beard_id == "goatee":
        for u in (-0.6, 0.0, 0.6):
            rx = u * 0.022
            _add_crown_lock(
                bm, kd, nrms, hc, Vector((rx, jy - 0.005, jz + 0.022)),
                [Vector((rx * 0.85, jy - 0.012, jz - 0.012)), Vector((rx * 0.5, jy - 0.010, jz - 0.048))],
                0.011, 0.008, steps=5, min_off=0.0032,
            )

    elif beard_id == "stubble-cyber":
        for i in range(9):
            u = (i / 8.0) * 2.0 - 1.0
            rx = u * hr * 0.64
            ry = jy + abs(u) * 0.042
            rz = jz + 0.022 + abs(u) * 0.022
            _add_crown_lock(
                bm, kd, nrms, hc, Vector((rx, ry, rz)),
                [Vector((rx * 0.96, ry - 0.003, rz - 0.016))],
                0.011, 0.0045, steps=3, min_off=0.0028,
            )
        bm_led = bmesh.new()
        bmesh.ops.create_cube(
            bm_led, size=1.0,
            matrix=Matrix.Translation(Vector((0.0, jy - 0.006, jz + 0.015))) @ Matrix.Diagonal((0.036, 0.007, 0.006, 1.0)),
        )
        extras.append(_finalize_bmesh_obj("beard_cyber_led", bm_led, make_accent_mat("Beard_Cyber_LED", (0.12, 0.88, 0.98), roughness=0.15, emission=(0.12, 0.88, 0.98), emission_strength=3.2), rig))

    main_obj = _finalize_bmesh_obj(f"Beard_{beard_id}", bm, mat_b, rig)
    return main_obj, extras


def _add_brow_ribbon(
    bm: bmesh.types.BMesh,
    pts: Sequence[Vector],
    normals: Sequence[Vector],
    half_heights: Sequence[float],
    thicknesses: Sequence[float],
) -> None:
    """Flat, gently tapered 3D eyebrow ribbon oriented cleanly to forehead normals."""
    uv_layer = bm.loops.layers.uv.verify()
    n_pts = len(pts)
    if n_pts < 2:
        return
    segs = 6
    rings = []
    for i in range(n_pts):
        p = pts[i]
        out_dir = normals[i].normalized()
        if i == 0:
            t = (pts[1] - pts[0]).normalized()
        elif i == n_pts - 1:
            t = (pts[-1] - pts[-2]).normalized()
        else:
            t = (pts[i + 1] - pts[i - 1]).normalized()
        up_dir = out_dir.cross(t)
        if up_dir.length < 1e-5:
            up_dir = Vector((0.0, 0.0, 1.0))
        else:
            up_dir.normalize()
        if up_dir.z < 0.0:
            up_dir = -up_dir
        hh = max(0.0005, half_heights[i])
        th = max(0.0004, thicknesses[i])
        ring = []
        for j in range(segs):
            a = (j / segs) * math.tau
            ca, sa = math.cos(a), math.sin(a)
            # Soft rounded cross-section hugging forehead closely (flat back, domed front)
            depth = sa * th if sa > 0.0 else sa * th * 0.30
            ring.append(bm.verts.new(p + up_dir * (ca * hh) + out_dir * depth))
        rings.append(ring)

    for i in range(n_pts - 1):
        u0 = i / max(1, n_pts - 1)
        u1 = (i + 1) / max(1, n_pts - 1)
        for j in range(segs):
            jn = (j + 1) % segs
            f = bm.faces.new((rings[i][j], rings[i + 1][j], rings[i + 1][jn], rings[i][jn]))
            f.smooth = True
            v0 = j / segs
            v1 = (j + 1) / segs
            f.loops[0][uv_layer].uv = (v0, u0)
            f.loops[1][uv_layer].uv = (v0, u1)
            f.loops[2][uv_layer].uv = (v1, u1)
            f.loops[3][uv_layer].uv = (v1, u0)
    try:
        rf = bm.faces.new(list(reversed(rings[0])))
        for lp in rf.loops:
            lp[uv_layer].uv = (0.5, 0.0)
        tf = bm.faces.new(rings[-1])
        for lp in tf.loops:
            lp[uv_layer].uv = (0.5, 1.0)
    except ValueError:
        pass


def build_sculpted_eyebrows(
    brow_id: str,
    body: bpy.types.Object,
    rig: bpy.types.Object,
    lm: Dict[str, Vector],
    strand_tex: Dict[str, Path],
) -> bpy.types.Object:
    """Build flat sculpted 3D eyebrow ribbons snapped to outermost body_vg supraorbital ridge."""
    samples = _build_brow_surface_samples(body, lm)
    mat_eb = make_strand_material("Hair_Eyebrow_Tintable", strand_tex, roughness_scale=1.08)
    bm = bmesh.new()
    eye_l = lm["eye_l"]
    eye_x = abs(eye_l.x)
    brow_z = eye_l.z + 0.025

    # (half_height_m, thickness_m, arch_lift_m, outer_span_m)
    params = {
        "eyebrow-natural": (0.0036, 0.0022, 0.0038, 0.024),
        "eyebrow-thick": (0.0048, 0.0026, 0.0028, 0.025),
        "eyebrow-arched": (0.0032, 0.0020, 0.0068, 0.024),
        "eyebrow-sharp": (0.0033, 0.0021, 0.0052, 0.025),
        "eyebrow-scarred": (0.0042, 0.0024, 0.0036, 0.024),
        "eyebrow-noble": (0.0028, 0.0018, 0.0056, 0.026),
    }.get(brow_id, (0.0036, 0.0022, 0.0038, 0.024))
    base_hh, base_th, arch_lift, span_out = params

    def sample_brow_arc(side: float, t_start: float, t_end: float, steps: int) -> None:
        inner_x = side * (eye_x * 0.44)
        outer_x = side * (eye_x + span_out)
        pts: List[Vector] = []
        n_list: List[Vector] = []
        hhs: List[float] = []
        ths: List[float] = []
        for k in range(steps + 1):
            t = t_start + (k / max(1, steps)) * (t_end - t_start)
            x = inner_x + (outer_x - inner_x) * t
            if brow_id == "eyebrow-sharp":
                arch = (t / 0.66) * arch_lift if t <= 0.66 else (1.0 - (t - 0.66) / 0.34) * arch_lift
            else:
                # Smooth natural supraorbital peak at ~64% outward
                arch = arch_lift * math.sin(min(1.0, t / 0.96) * math.pi) * (0.75 + 0.35 * t)
            tail_drop = -0.0022 * max(0.0, (t - 0.68) / 0.32)
            inner_dip = -0.0010 * (1.0 - min(1.0, t / 0.25)) if brow_id == "eyebrow-sharp" else 0.0
            z = brow_z + arch + tail_drop + inner_dip
            co, no = _frontmost_brow_hit(samples, x, z)
            pts.append(co + no * 0.0022)
            n_list.append(no)
            # Soft rounded inner head, fuller body, fine tapered outer tail
            if t < 0.14:
                env = 0.72 + 0.28 * (t / 0.14)
            elif t < 0.58:
                env = 1.0
            else:
                u = (t - 0.58) / 0.42
                env = 1.0 - 0.70 * (u * u)
            hhs.append(base_hh * env)
            ths.append(base_th * (0.82 + 0.18 * env))
        _add_brow_ribbon(bm, pts, n_list, hhs, ths)

    for side in (-1.0, 1.0):
        if brow_id == "eyebrow-scarred" and side < 0:
            # Clean 3.5 mm diagonal scar gap inside the character's right brow
            sample_brow_arc(side, 0.0, 0.49, 4)
            sample_brow_arc(side, 0.60, 1.0, 4)
        else:
            sample_brow_arc(side, 0.0, 1.0, 8)

    return _finalize_bmesh_obj(f"Eyebrow_{brow_id}", bm, mat_eb, rig)
