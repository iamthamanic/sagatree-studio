#!/usr/bin/env python3
"""
stylized_base_transfer — CC-08A controlled surface-projection delta transfer from
Blender Studio's official CC0-1.0 `Human Base Meshes` bundle onto `Body_Base`.

Design invariants:
- 0% vertex reordering, 0% vertex count change, 0% topology change.
- Runs BEFORE creating the 217 shape keys & BEFORE adding the rig (0.00 mm eye-bone error!).
- Combines clean adult facial planes from `GEO-body_{male,female}_realistic` (primary,
  matches Palworld x Overwatch soft-real adult proportions) with a gentle planar lift from
  `GEO-body_{male,female}_stylized` (cheekbone/jaw/brow smoothness only; zero chibi inflation).
- Hard 0.0 mask on eyeballs, inner eyelid rims, mouth cavity interior, teeth, tongue,
  ears, and neck seam so ARKit `eyeBlink*`/`jawOpen`/`mouthSmile*` stay 100% intact.
- Strictly X-symmetric & clamped (`<= 11 mm` per vertex) with boundary Laplacian smoothing.
"""
from __future__ import annotations

import math
from pathlib import Path
from typing import Dict, List, Set, Tuple

import bpy
from mathutils import Vector
from mathutils.bvhtree import BVHTree

DEFAULT_BUNDLE_PATH = Path(
    "/tmp/sagatree-blender-base-meshes/extracted/human_base_meshes_bundle.blend"
)


def _clamp01(v: float) -> float:
    return max(0.0, min(1.0, v))


def _smoothstep(edge0: float, edge1: float, x: float) -> float:
    t = _clamp01((x - edge0) / max(1e-6, edge1 - edge0))
    return t * t * (3.0 - 2.0 * t)


def _get_mat_vert_indices(obj: bpy.types.Object, mat_substrs: Tuple[str, ...]) -> Set[int]:
    idxs: Set[int] = set()
    matched = {
        i for i, m in enumerate(obj.data.materials)
        if m and any(s in m.name.lower() for s in mat_substrs)
    }
    if not matched:
        return idxs
    for p in obj.data.polygons:
        if p.material_index in matched:
            idxs.update(p.vertices)
    return idxs


def _get_vg_indices(obj: bpy.types.Object, vg_name: str) -> Set[int]:
    vg = obj.vertex_groups.get(vg_name)
    if vg is None:
        return set()
    gi = vg.index
    return {v.index for v in obj.data.vertices if any(g.group == gi and g.weight > 0.1 for g in v.groups)}


def _measure_head_landmarks(obj: bpy.types.Object) -> Dict[str, float]:
    """Measure key facial frame bounds directly from Body_Base vertices (Blender Z-up, faces -Y)."""
    basis = obj.data.shape_keys.key_blocks["Basis"] if obj.data.shape_keys else None

    def co(vi: int) -> Vector:
        return basis.data[vi].co if basis is not None else obj.data.vertices[vi].co

    # Eye centers via helper vertex groups or material slots
    eye_l_idxs = _get_vg_indices(obj, "l-eye") or _get_mat_vert_indices(obj, ("eye_left", "eye"))
    eye_r_idxs = _get_vg_indices(obj, "r-eye") or _get_mat_vert_indices(obj, ("eye_right",))
    all_eye = [co(i) for i in (eye_l_idxs | eye_r_idxs)] if (eye_l_idxs or eye_r_idxs) else []
    body_idxs = _get_vg_indices(obj, "body") or set(range(len(obj.data.vertices)))
    all_z = [co(i).z for i in body_idxs]
    max_z = max(all_z)

    if all_eye:
        eye_z = sum(p.z for p in all_eye) / len(all_eye)
        eye_y = min(p.y for p in all_eye)
        eye_sep = max(abs(p.x) for p in all_eye if p.z > eye_z - 0.015) * 0.72
    else:
        eye_z = max_z - 0.118
        eye_y = -0.105
        eye_sep = 0.032

    head_pts = [co(i) for i in body_idxs if co(i).z >= eye_z - 0.14]
    chin_pts = [p for p in head_pts if abs(p.x) <= 0.025 and p.y < eye_y + 0.03 and p.z < eye_z - 0.075]
    chin_z = min((p.z for p in chin_pts), default=eye_z - 0.115)
    nose_pts = [p for p in head_pts if abs(p.x) <= 0.014 and eye_z - 0.055 <= p.z <= eye_z - 0.005]
    nose_y = min((p.y for p in nose_pts), default=eye_y - 0.032)
    nose_z = min(nose_pts, key=lambda p: p.y).z if nose_pts else eye_z - 0.036
    head_xs = [abs(p.x) for p in head_pts if p.z >= eye_z - 0.02 and p.y <= eye_y + 0.08]
    half_w = max(head_xs, default=0.082)
    head_back = max((p.y for p in head_pts if p.z >= eye_z - 0.02), default=0.095)

    return {
        "crown_z": max_z,
        "eye_z": eye_z,
        "eye_y": eye_y,
        "eye_sep": max(0.025, min(0.042, eye_sep)),
        "chin_z": chin_z,
        "nose_y": nose_y,
        "nose_z": nose_z,
        "half_w": min(0.095, half_w),
        "head_back": head_back,
        "face_h": max(0.09, eye_z - chin_z),
    }


def _load_target_mesh_copy(
    bundle_path: Path,
    obj_name: str,
) -> Tuple[List[Vector], List[Tuple[int, ...]], Dict[str, float]]:
    """Append a single object temporarily from the CC0 bundle, extract centered head frame, remove."""
    with bpy.data.libraries.load(str(bundle_path), link=False) as (data_from, data_to):
        if obj_name not in data_from.objects:
            raise ValueError(f"Object {obj_name!r} missing from {bundle_path}")
        data_to.objects = [obj_name]
    src_obj = data_to.objects[0]
    bpy.context.scene.collection.objects.link(src_obj)
    bpy.context.view_layer.update()
    # Apply world matrix cleanly (remove mods like Multires/Subsurf so base sculpted planes are crisp)
    src_obj.modifiers.clear()
    mw = src_obj.matrix_world.copy()
    mesh = src_obj.data
    verts = [mw @ v.co for v in mesh.vertices]
    faces = [tuple(p.vertices) for p in mesh.polygons]

    # Measure head center X and landmarks from appended mesh (Bundle meshes also Z-up, facing -Y!)
    cx = (min(p.x for p in verts) + max(p.x for p in verts)) * 0.5
    max_z = max(p.z for p in verts)
    # Restrict to upper head zone (> max_z - 0.30)
    head_v = [Vector((p.x - cx, p.y, p.z)) for p in verts if p.z >= max_z - 0.30]
    # Find eye socket level from most forward forehead-to-nose transition
    # Use paired eye object if present? Fallback: robust proportion + nose tip detection!
    nose_band = [p for p in head_v if abs(p.x) <= 0.015 and max_z - 0.19 <= p.z <= max_z - 0.08]
    nose_pt = min(nose_band, key=lambda p: p.y) if nose_band else Vector((0.0, -0.15, max_z - 0.14))
    chin_band = [p for p in head_v if abs(p.x) <= 0.025 and p.y < nose_pt.y + 0.09 and p.z < nose_pt.z - 0.03]
    chin_pt = min((p for p in chin_band if p.z < nose_pt.z - 0.045), key=lambda p: p.y + (p.z - nose_pt.z) * 0.2, default=Vector((0.0, nose_pt.y + 0.03, nose_pt.z - 0.085)))
    # Estimate eye Z from eye helper objects if available in bundle
    eye_z_est = nose_pt.z + (max_z - nose_pt.z) * 0.28
    eye_y_est = nose_pt.y + 0.026
    eye_sep_est = 0.032

    eye_obj_name = f"{obj_name}.eye.L"
    with bpy.data.libraries.load(str(bundle_path), link=False) as (df2, dt2):
        if eye_obj_name in df2.objects:
            dt2.objects = [eye_obj_name]
    if dt2.objects and dt2.objects[0] is not None:
        eo = dt2.objects[0]
        bpy.context.scene.collection.objects.link(eo)
        bpy.context.view_layer.update()
        emw = eo.matrix_world.copy()
        eo_mesh = eo.data
        ev = [emw @ v.co for v in eo_mesh.vertices]
        eye_z_est = sum(p.z for p in ev) / len(ev)
        eye_y_est = min(p.y for p in ev)
        eye_sep_est = abs((sum(p.x for p in ev) / len(ev)) - cx)
        bpy.data.objects.remove(eo, do_unlink=True)
        if eo_mesh is not None and eo_mesh.users == 0:
            bpy.data.meshes.remove(eo_mesh)

    # Recenter X around cx and keep only head+neck verts/faces
    keep_verts = [Vector((p.x - cx, p.y, p.z)) for p in verts]
    head_xs = [abs(p.x) for p in head_v if p.z >= eye_z_est - 0.02 and p.y <= eye_y_est + 0.09]
    half_w = min(0.11, max(head_xs, default=0.082))
    # Actual chin tip: lowest forward point on the jaw below mouth
    jaw_front = [p for p in head_v if abs(p.x) <= 0.022 and p.y < eye_y_est + 0.025 and p.z < eye_z_est - 0.06]
    chin_z_est = min((p.z for p in jaw_front if p.y < eye_y_est + 0.008), default=chin_pt.z)

    lm = {
        "crown_z": max_z,
        "eye_z": eye_z_est,
        "eye_y": eye_y_est,
        "eye_sep": max(0.024, min(0.048, eye_sep_est)),
        "chin_z": chin_z_est,
        "nose_y": nose_pt.y,
        "nose_z": nose_pt.z,
        "half_w": half_w,
        "face_h": max(0.08, eye_z_est - chin_z_est),
    }

    bpy.data.objects.remove(src_obj, do_unlink=True)
    if mesh is not None and mesh.users == 0:
        bpy.data.meshes.remove(mesh)
    return keep_verts, faces, lm


def _build_aligned_bvh(
    src_verts: List[Vector],
    src_faces: List[Tuple[int, ...]],
    src_lm: Dict[str, float],
    dst_lm: Dict[str, float],
) -> BVHTree:
    """Align target head mesh into Body_Base's exact eye/nose/chin/width frame and build BVHTree."""
    sx = dst_lm["half_w"] / max(0.04, src_lm["half_w"])
    # Blend eye-separation slightly with width so cheekbones and temples match cleanly
    sx = sx * 0.65 + (dst_lm["eye_sep"] / max(0.02, src_lm["eye_sep"])) * 0.35
    sy = sx
    sz_down = dst_lm["face_h"] / max(0.06, src_lm["face_h"])
    sz_up = (dst_lm["crown_z"] - dst_lm["eye_z"]) / max(0.06, src_lm["crown_z"] - src_lm["eye_z"])

    aligned: List[Vector] = []
    for p in src_verts:
        dz = p.z - src_lm["eye_z"]
        nz = dst_lm["eye_z"] + dz * (sz_up if dz >= 0.0 else sz_down)
        nx = p.x * sx
        ny = dst_lm["nose_y"] + (p.y - src_lm["nose_y"]) * sy
        aligned.append(Vector((nx, ny, nz)))

    # Keep only faces touching the head/neck zone for fast, crisp BVH lookup
    head_cut_z = dst_lm["chin_z"] - 0.10
    kept_faces = [f for f in src_faces if all(aligned[i].z >= head_cut_z for i in f)]
    return BVHTree.FromPolygons(aligned, kept_faces, all_triangles=False)


def _compute_face_plane_weight(
    co: Vector,
    dst_lm: Dict[str, float],
    *,
    is_stylized: bool,
) -> float:
    """
    Smooth anatomical mask giving crisp facial planes while locking eyelids, mouth slit,
    ears, crown, and neck seam so ARKit LiveAct & hairlines stay 100% clean.
    """
    ez = dst_lm["eye_z"]
    cz = dst_lm["chin_z"]
    fh = dst_lm["face_h"]
    ny = dst_lm["nose_y"]
    hw = dst_lm["half_w"]

    # Front-of-face gate (exclude back of skull & ears)
    if co.y > dst_lm["eye_y"] + 0.048:
        return 0.0
    front_fade = 1.0 - _smoothstep(dst_lm["eye_y"] + 0.012, dst_lm["eye_y"] + 0.046, co.y)

    # Vertical span: chin bottom -> mid-forehead
    bot_fade = _smoothstep(cz - 0.022, cz + 0.012, co.z)
    top_fade = 1.0 - _smoothstep(ez + 0.052, ez + 0.088, co.z)

    # Lateral span: exclude ears cleanly
    lat_fade = 1.0 - _smoothstep(hw * 0.68, hw * 0.90, abs(co.x))

    # Strict exclusion halo around eyeballs / inner eyelids (keeps 0.00 mm eye-bone error & clean eyeBlink!)
    ex = abs(co.x) - dst_lm["eye_sep"]
    ez_d = co.z - ez
    eye_dist = math.hypot(ex * 0.85, ez_d * 1.25)
    eye_keep = _smoothstep(0.016, 0.028, eye_dist)

    # Exclude mouth opening slit (preserves _seal_resting_lip_cleft & jawOpen)
    mouth_z = cz + fh * 0.42
    mouth_dist = math.hypot(abs(co.x) * 0.55, (co.z - mouth_z) * 1.55)
    mouth_keep = _smoothstep(0.011, 0.026, mouth_dist)

    # Exclude deep nostril interior (outer nose keeps 1.0, deep interior damps smoothly to 0.6)
    nostril_keep = 1.0
    if abs(co.x) < 0.018 and dst_lm["nose_z"] - 0.010 <= co.z <= dst_lm["nose_z"] + 0.008:
        nostril_keep = (1.0 - _smoothstep(ny - 0.012, ny + 0.002, co.y)) * 0.4 + 0.6

    # On the stylized target, further attenuate nose tip so we get smooth cheeks/jaw — zero chibi button nose!
    nose_damp = 1.0
    if is_stylized:
        nd = math.hypot(abs(co.x) * 1.05, (co.z - (dst_lm["nose_z"] + 0.006)) * 0.90)
        nose_damp = _smoothstep(0.018, 0.042, nd)

    return front_fade * bot_fade * top_fade * lat_fade * eye_keep * mouth_keep * nostril_keep * nose_damp


def apply_blender_cc0_stylized_projection(
    obj: bpy.types.Object,
    variant: str,
    bundle_path: Path = DEFAULT_BUNDLE_PATH,
) -> Dict[str, float]:
    """
    Project clean adult & subtle stylized facial planes from Blender Studio's CC0-1.0
    `human_base_meshes_bundle.blend` onto `Body_Base` Basis (symmetrical, vertex-order safe).
    """
    if bundle_path.is_symlink():
        raise ValueError(f"Refusing symlinked CC0 bundle path: {bundle_path}")
    if not bundle_path.is_file():
        raise FileNotFoundError(
            f"[cc08a-base] Missing CC0 Blender Studio bundle at {bundle_path}. "
            "Download human-base-meshes-bundle-v1.0.0.zip (CC0-1.0) per species/PROVENANCE.md."
        )

    basis = obj.data.shape_keys.key_blocks["Basis"] if obj.data.shape_keys else None
    n_verts = len(obj.data.vertices)
    dst_lm = _measure_head_landmarks(obj)

    # Exclude non-skin / internal / ear / eyelid / lip-rim vertex groups explicitly
    exclude_idxs: Set[int] = set()
    for vg_name in ("ears", "l-eye", "r-eye", "lips", "tongue", "teeth"):
        exclude_idxs.update(_get_vg_indices(obj, vg_name))
    exclude_idxs.update(_get_mat_vert_indices(obj, ("eye", "teeth", "tongue", "eyelash", "lip")))

    # Load primary realistic (clean sculpted adult planes) + secondary stylized (smooth cheek/jaw planes)
    if variant == "feminine":
        real_names = [("GEO-body_female_realistic", 1.0)]
        styl_names = [("GEO-body_female_stylized", 1.0)]
        real_strength = 0.34
        styl_strength = 0.16
    elif variant == "masculine":
        real_names = [("GEO-body_male_realistic", 1.0)]
        styl_names = [("GEO-body_male_stylized", 1.0)]
        real_strength = 0.36
        styl_strength = 0.14
    else:
        real_names = [("GEO-body_male_realistic", 0.5), ("GEO-body_female_realistic", 0.5)]
        styl_names = [("GEO-body_male_stylized", 0.5), ("GEO-body_female_stylized", 0.5)]
        real_strength = 0.34
        styl_strength = 0.15

    real_bvhs: List[Tuple[BVHTree, float]] = []
    for name, w in real_names:
        v, f, lm = _load_target_mesh_copy(bundle_path, name)
        real_bvhs.append((_build_aligned_bvh(v, f, lm, dst_lm), w))

    styl_bvhs: List[Tuple[BVHTree, float]] = []
    for name, w in styl_names:
        v, f, lm = _load_target_mesh_copy(bundle_path, name)
        styl_bvhs.append((_build_aligned_bvh(v, f, lm, dst_lm), w))

    def get_co(vi: int) -> Vector:
        return basis.data[vi].co if basis is not None else obj.data.vertices[vi].co

    # Compute raw clamped symmetrical displacement map
    deltas: Dict[int, Vector] = {}
    max_delta = 0.011  # hard 11 mm safety clamp
    head_zone_idxs: List[int] = []
    for vi in range(n_verts):
        if vi in exclude_idxs:
            continue
        co = get_co(vi)
        if co.z < dst_lm["chin_z"] - 0.030 or co.z > dst_lm["eye_z"] + 0.095:
            continue
        if co.y > dst_lm["eye_y"] + 0.055 or abs(co.x) > dst_lm["half_w"] * 0.94:
            continue
        w_real = _compute_face_plane_weight(co, dst_lm, is_stylized=False) * real_strength
        w_styl = _compute_face_plane_weight(co, dst_lm, is_stylized=True) * styl_strength
        if w_real + w_styl <= 1e-4:
            continue

        # Query strictly on positive-X half and mirror X back for exact symmetry
        q = Vector((abs(co.x), co.y, co.z))
        d_acc = Vector((0.0, 0.0, 0.0))

        if w_real > 1e-4:
            p_r = Vector((0.0, 0.0, 0.0))
            w_sum = 0.0
            for bvh, bw in real_bvhs:
                loc, _nrm, _idx, _dist = bvh.find_nearest(q, 0.045)
                if loc is not None:
                    p_r += loc * bw
                    w_sum += bw
            if w_sum > 0.0:
                p_r /= w_sum
                d_acc += (p_r - q) * w_real

        if w_styl > 1e-4:
            p_s = Vector((0.0, 0.0, 0.0))
            w_sum = 0.0
            for bvh, bw in styl_bvhs:
                loc, _nrm, _idx, _dist = bvh.find_nearest(q, 0.045)
                if loc is not None:
                    p_s += loc * bw
                    w_sum += bw
            if w_sum > 0.0:
                p_s /= w_sum
                d_acc += (p_s - q) * w_styl

        if abs(co.x) < 1e-4:
            d_acc.x = 0.0
        elif co.x < 0.0:
            d_acc.x = -d_acc.x

        mag = d_acc.length
        if mag > max_delta:
            d_acc *= max_delta / mag
        if mag > 1e-5:
            deltas[vi] = d_acc
            head_zone_idxs.append(vi)

    # Gentle 2-pass neighbor Laplacian smoothing on the delta field (eliminates any projection ripples)
    adj: Dict[int, List[int]] = {vi: [] for vi in head_zone_idxs}
    if head_zone_idxs:
        zone_set = set(head_zone_idxs)
        for poly in obj.data.polygons:
            pvs = list(poly.vertices)
            if not any(v in zone_set for v in pvs):
                continue
            for i, u in enumerate(pvs):
                if u not in zone_set:
                    continue
                for v in (pvs[(i - 1) % len(pvs)], pvs[(i + 1) % len(pvs)]):
                    if v != u and v not in adj[u]:
                        adj[u].append(v)

        for _ in range(2):
            next_d: Dict[int, Vector] = {}
            for vi in head_zone_idxs:
                nbs = adj[vi]
                if not nbs:
                    next_d[vi] = deltas[vi]
                    continue
                avg = sum((deltas.get(nb, Vector((0.0, 0.0, 0.0))) for nb in nbs), Vector((0.0, 0.0, 0.0))) / len(nbs)
                next_d[vi] = deltas[vi].lerp(avg, 0.45)
            deltas = next_d

    # Apply deltas into Basis + mesh vertices (zero reorder)
    max_applied = 0.0
    for vi, dvec in deltas.items():
        if basis is not None:
            basis.data[vi].co += dvec
        obj.data.vertices[vi].co += dvec
        max_applied = max(max_applied, dvec.length)

    obj.data.update()
    stats = {
        "applied": float(len(deltas)),
        "max_mm": round(max_applied * 1000.0, 2),
        "real_strength": real_strength,
        "styl_strength": styl_strength,
    }
    print(
        f"[cc08a-base] {variant}: projected {len(deltas)} face verts "
        f"(real={real_strength:.2f}, styl={styl_strength:.2f}, max_delta={stats['max_mm']:.2f}mm)"
    )
    return stats
