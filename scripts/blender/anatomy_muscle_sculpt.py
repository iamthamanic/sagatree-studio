#!/usr/bin/env python3
"""
anatomy_muscle_sculpt.py — CC-07B Basis anatomy sculpting, per-part muscle shape keys,
and rig-anchored 3D-to-UV muscle relief map / region mask rasterization for SagaTree masters.

Strictly vertex-order- and eye-bone-pivot-safe: operates in-place on `Basis` and adds
pure symmetric procedural deltas on top of MPFB2 muscle targets.

0 Meshy credits. 100% CC0-1.0 local pipeline.
"""

from __future__ import annotations

import math
from pathlib import Path
from typing import Callable, Dict, List, Optional, Sequence, Tuple

import bmesh
import bpy
import numpy as np
from mathutils import Vector

# ---------------------------------------------------------------------------
# 9 Per-Part Muscle Bipolar Morph Specs (all verified MPFB2 targets)
# ---------------------------------------------------------------------------

MUSCLE_MORPH_SPECS: Dict[str, Tuple[List[Tuple[str, float]], List[Tuple[str, float]]]] = {
    "muscleDefinition": (
        [
            ("torso/torso-muscle-pectoral-incr", 0.35),
            ("stomach/stomach-tone-incr", 0.65),
            ("torso/torso-muscle-dorsi-incr", 0.30),
            ("arms/l-upperarm-muscle-incr", 0.30),
            ("arms/r-upperarm-muscle-incr", 0.30),
            ("arms/l-lowerarm-muscle-incr", 0.25),
            ("arms/r-lowerarm-muscle-incr", 0.25),
            ("legs/l-upperleg-muscle-incr", 0.30),
            ("legs/r-upperleg-muscle-incr", 0.30),
            ("legs/l-lowerleg-muscle-incr", 0.25),
            ("legs/r-lowerleg-muscle-incr", 0.25),
        ],
        [
            ("stomach/stomach-tone-decr", 0.50),
            ("torso/torso-muscle-pectoral-decr", 0.25),
            ("arms/l-upperarm-muscle-decr", 0.25),
            ("arms/r-upperarm-muscle-decr", 0.25),
            ("legs/l-upperleg-muscle-decr", 0.25),
            ("legs/r-upperleg-muscle-decr", 0.25),
        ],
    ),
    "chestMuscle": (
        [
            ("torso/torso-muscle-pectoral-incr", 1.0),
            ("torso/measure-frontchest-dist-incr", 0.35),
        ],
        [
            ("torso/torso-muscle-pectoral-decr", 0.85),
            ("torso/measure-frontchest-dist-decr", 0.30),
        ],
    ),
    "absDefinition": (
        [
            ("stomach/stomach-tone-incr", 1.0),
            ("torso/measure-waist-circ-decr", 0.22),
        ],
        [
            ("stomach/stomach-tone-decr", 0.75),
            ("torso/measure-waist-circ-incr", 0.16),
        ],
    ),
    "shoulderMuscle": (
        [
            ("arms/l-upperarm-shoulder-muscle-incr", 1.0),
            ("arms/r-upperarm-shoulder-muscle-incr", 1.0),
            ("torso/measure-shoulder-dist-incr", 0.30),
        ],
        [
            ("arms/l-upperarm-shoulder-muscle-decr", 0.85),
            ("arms/r-upperarm-shoulder-muscle-decr", 0.85),
            ("torso/measure-shoulder-dist-decr", 0.25),
        ],
    ),
    "backMuscle": (
        [
            ("torso/torso-muscle-dorsi-incr", 1.0),
            ("torso/torso-vshape-incr", 0.65),
        ],
        [
            ("torso/torso-muscle-dorsi-decr", 0.85),
            ("torso/torso-vshape-decr", 0.50),
        ],
    ),
    "upperArmMuscle": (
        [
            ("arms/l-upperarm-muscle-incr", 1.0),
            ("arms/r-upperarm-muscle-incr", 1.0),
            ("arms/measure-upperarm-circ-incr", 0.28),
        ],
        [
            ("arms/l-upperarm-muscle-decr", 0.85),
            ("arms/r-upperarm-muscle-decr", 0.85),
            ("arms/measure-upperarm-circ-decr", 0.25),
        ],
    ),
    "forearmMuscle": (
        [
            ("arms/l-lowerarm-muscle-incr", 1.0),
            ("arms/r-lowerarm-muscle-incr", 1.0),
            ("hands/measure-wrist-circ-incr", 0.20),
        ],
        [
            ("arms/l-lowerarm-muscle-decr", 0.85),
            ("arms/r-lowerarm-muscle-decr", 0.85),
            ("hands/measure-wrist-circ-decr", 0.15),
        ],
    ),
    "thighMuscle": (
        [
            ("legs/l-upperleg-muscle-incr", 1.0),
            ("legs/r-upperleg-muscle-incr", 1.0),
            ("legs/measure-thigh-circ-incr", 0.25),
        ],
        [
            ("legs/l-upperleg-muscle-decr", 0.85),
            ("legs/r-upperleg-muscle-decr", 0.85),
            ("legs/measure-thigh-circ-decr", 0.22),
        ],
    ),
    "calfMuscle": (
        [
            ("legs/l-lowerleg-muscle-incr", 1.0),
            ("legs/r-lowerleg-muscle-incr", 1.0),
            ("legs/measure-calf-circ-incr", 0.25),
        ],
        [
            ("legs/l-lowerleg-muscle-decr", 0.85),
            ("legs/r-lowerleg-muscle-decr", 0.85),
            ("legs/measure-calf-circ-decr", 0.22),
        ],
    ),
}


# ---------------------------------------------------------------------------
# Math helpers
# ---------------------------------------------------------------------------

def _clamp01(v: float) -> float:
    if v <= 0.0:
        return 0.0
    if v >= 1.0:
        return 1.0
    return v


def _smoothstep(e0: float, e1: float, x: float) -> float:
    if e0 == e1:
        return 0.0
    t = _clamp01((x - e0) / (e1 - e0))
    return t * t * (3.0 - 2.0 * t)


def _gauss(x: float, mu: float, sigma: float) -> float:
    d = (x - mu) / max(1e-6, sigma)
    return math.exp(-0.5 * d * d)


def _seg_param(p: Vector, a: Vector, b: Vector) -> Tuple[float, Vector, float]:
    """Project `p` onto segment `a->b`, returning (t in [0..1], closest point, dist)."""
    ab = b - a
    len_sq = ab.length_squared
    if len_sq < 1e-10:
        return 0.0, a.copy(), (p - a).length
    t = max(0.0, min(1.0, (p - a).dot(ab) / len_sq))
    q = a + ab * t
    return t, q, (p - q).length


def _laplacian_smooth_subset(
    obj: bpy.types.Object,
    indices: Sequence[int],
    iters: int,
    factor: float,
) -> None:
    """Smooth only the specified vertex indices inside Basis (never alters topology/order)."""
    if not indices:
        return
    basis = obj.data.shape_keys.key_blocks["Basis"] if obj.data.shape_keys else None
    n = len(obj.data.vertices)
    adj: Dict[int, List[int]] = {i: [] for i in indices}
    idx_set = set(indices)
    for e in obj.data.edges:
        a, b = e.vertices[0], e.vertices[1]
        if a in idx_set:
            adj[a].append(b)
        if b in idx_set:
            adj[b].append(a)

    pts = [basis.data[i].co.copy() if basis else obj.data.vertices[i].co.copy() for i in range(n)]
    for _ in range(iters):
        updates: List[Tuple[int, Vector]] = []
        for i in indices:
            nbrs = adj[i]
            if not nbrs:
                continue
            avg = Vector((0.0, 0.0, 0.0))
            for nb in nbrs:
                avg += pts[nb]
            avg /= len(nbrs)
            updates.append((i, pts[i].lerp(avg, factor)))
        for i, co in updates:
            pts[i] = co

    for i in indices:
        if basis is not None:
            basis.data[i].co = pts[i]
        obj.data.vertices[i].co = pts[i]
    obj.data.update()


# ---------------------------------------------------------------------------
# Body coordinate normalization (works before rig creation using body bbox)
# ---------------------------------------------------------------------------

def _measure_body_frame(obj: bpy.types.Object, body_idxs: set[int]) -> Dict[str, float]:
    basis = obj.data.shape_keys.key_blocks["Basis"] if obj.data.shape_keys else None
    cos = [basis.data[i].co if basis else obj.data.vertices[i].co for i in body_idxs]
    z0 = min(c.z for c in cos)
    z1 = max(c.z for c in cos)
    h = max(0.5, z1 - z0)
    # Estimate front chest & navel Y depth from torso midline
    chest_front = [
        c for c in cos if abs(c.x) < 0.14 * h / 1.75 and z0 + 0.67 * h <= c.z <= z0 + 0.78 * h and c.y < 0.0
    ]
    chest_y = min((c.y for c in chest_front), default=-0.13)
    belly_front = [
        c for c in cos if abs(c.x) < 0.11 * h / 1.75 and z0 + 0.56 * h <= c.z <= z0 + 0.68 * h and c.y < 0.0
    ]
    belly_y = min((c.y for c in belly_front), default=-0.11)
    # Estimate shoulder X half-width at ~0.80h
    sh_pts = [c for c in cos if z0 + 0.76 * h <= c.z <= z0 + 0.83 * h and abs(c.x) < 0.25]
    sh_half_w = max((abs(c.x) for c in sh_pts), default=0.19)
    return {
        "z0": z0,
        "z1": z1,
        "h": h,
        "s": h / 1.775,  # scale relative to masculine baseline
        "chest_y": chest_y,
        "belly_y": belly_y,
        "sh_half_w": min(0.24, max(0.14, sh_half_w)),
    }


def _compute_ab_and_pec_heights(
    co: Vector,
    f: Dict[str, float],
    is_male: bool,
) -> Tuple[float, float]:
    """
    Return (pec_height, abs_height) in [-1..+1] for a torso front vertex/sample.
    Shared by both Basis sculpting, shape-key enhancement, and UV heightfield baking
    so 3D geometry and normal/AO maps line up millimeter-exact!
    """
    h = f["h"]
    z0 = f["z0"]
    s = f["s"]
    zn = (co.z - z0) / h
    ax = abs(co.x) / max(0.08, s)

    # Pectoral plate & lower crease (heroic flat/convex plate matching Golden Refs)
    pec_z_lo = 0.695 if is_male else 0.700
    pec_z_hi = 0.790 if is_male else 0.785
    pec_x_in = 0.011 if is_male else 0.014
    pec_x_out = 0.132 if is_male else 0.112
    pec_h = 0.0
    if pec_z_lo - 0.025 <= zn <= pec_z_hi + 0.02 and ax <= pec_x_out + 0.03:
        in_x = _smoothstep(pec_x_in - 0.008, pec_x_in + 0.018, ax) * (
            1.0 - _smoothstep(pec_x_out - 0.020, pec_x_out + 0.018, ax)
        )
        # Slightly higher lateral sweep toward deltoid
        z_curve_lo = pec_z_lo + 0.016 * (ax / pec_x_out) ** 1.8
        in_z = _smoothstep(z_curve_lo - 0.008, z_curve_lo + 0.022, zn) * (
            1.0 - _smoothstep(pec_z_hi - 0.026, pec_z_hi + 0.012, zn)
        )
        plateau = in_x * in_z
        # Crisp lower pectoral shelf groove + subtle sternum midline groove
        lower_groove = _gauss(zn, z_curve_lo - 0.002, 0.0075) * in_x * 0.95
        sternum_groove = _gauss(ax, 0.0, 0.011) * _smoothstep(pec_z_lo, pec_z_lo + 0.025, zn) * (
            1.0 - _smoothstep(pec_z_hi - 0.020, pec_z_hi + 0.005, zn)
        ) * 0.65
        pec_h = plateau * 0.65 - lower_groove - sternum_groove

    # Six-pack Rectus Abdominis + Linea Alba + Linea Semilunaris + Obliques + Serratus
    abs_z_lo = 0.545
    abs_z_hi = 0.692 if is_male else 0.678
    abs_h = 0.0
    if abs_z_lo - 0.02 <= zn <= abs_z_hi + 0.02 and ax <= 0.145:
        rect_w = 0.064 if is_male else 0.056
        # Vertical taper slightly narrower toward pelvis (athletic V-frame)
        t_v = _clamp01((zn - abs_z_lo) / max(1e-4, abs_z_hi - abs_z_lo))
        local_w = rect_w * (0.76 + 0.24 * math.sqrt(t_v))
        in_rect_x = 1.0 - _smoothstep(local_w - 0.014, local_w + 0.009, ax)
        in_rect_z = _smoothstep(abs_z_lo, abs_z_lo + 0.025, zn) * (
            1.0 - _smoothstep(abs_z_hi - 0.018, abs_z_hi + 0.008, zn)
        )
        # 3 crisp abdominal bellies per side (6-pack) + lower ab block — silky smooth rounded pillows!
        belly_zs = (0.668, 0.630, 0.594, 0.558) if is_male else (0.656, 0.622, 0.588, 0.558)
        belly_bump = 0.0
        for bz in belly_zs:
            belly_bump += _gauss(zn, bz, 0.0155)
        belly_bump = min(1.0, belly_bump)
        # Soft horizontal tendinous intersections (curved subtly like real anatomy)
        tendon = (
            _gauss(zn, (0.649 if is_male else 0.639) - 0.004 * (ax / 0.06), 0.0068)
            + _gauss(zn, (0.612 if is_male else 0.605) - 0.003 * (ax / 0.06), 0.0068)
            + _gauss(zn, (0.576 if is_male else 0.572) - 0.002 * (ax / 0.06), 0.0074)
        ) * in_rect_x * (1.0 - _gauss(ax, 0.0, 0.004) * 0.15)
        linea_alba = _gauss(ax, 0.0, 0.0095) * in_rect_z
        # Outer vertical ab border (linea semilunaris — smooth golden-ref silhouette)
        semi_lunaris = _gauss(ax, local_w, 0.0115) * in_rect_z
        # Obliques (soft outer V diagonal sweep)
        oblique_line = _gauss(ax, local_w + 0.032 + 0.018 * t_v, 0.017) * _smoothstep(0.545, 0.580, zn) * (
            1.0 - _smoothstep(0.645, 0.680, zn)
        )
        oblique_groove = _gauss(ax, local_w + 0.018 + 0.016 * t_v, 0.0105) * _smoothstep(0.542, 0.578, zn) * (
            1.0 - _smoothstep(0.638, 0.665, zn)
        )
        # Lower Apollo's belt / iliac furrow
        v_line = _gauss(zn - 0.548, 0.042 * (ax / 0.085), 0.0082) * _smoothstep(0.025, 0.052, ax) * (
            1.0 - _smoothstep(0.095, 0.125, ax)
        )
        # Soft serratus on upper ribcage flanks
        serratus = 0.0
        if 0.085 <= ax <= 0.138 and 0.638 <= zn <= 0.702:
            serr_phase = math.sin((zn - 0.638 - (ax - 0.085) * 0.25) * 165.0)
            serr_env = _smoothstep(0.085, 0.102, ax) * (1.0 - _smoothstep(0.124, 0.140, ax)) * (
                _smoothstep(0.638, 0.654, zn) * (1.0 - _smoothstep(0.688, 0.704, zn))
            )
            serratus = serr_phase * serr_env * 0.18

        abs_h = (
            belly_bump * in_rect_x * in_rect_z * (1.0 - _gauss(ax, 0.0, 0.012)) * 0.58
            - tendon * 0.52
            - linea_alba * 0.58
            - semi_lunaris * 0.56
            + oblique_line * 0.28
            - oblique_groove * 0.34
            - v_line * 0.48
            + serratus
        )

    return pec_h, abs_h


# ---------------------------------------------------------------------------
# 1. Basis Body Anatomy Sculpt (called BEFORE rig creation, vertex-order safe)
# ---------------------------------------------------------------------------

def sculpt_anatomical_body_basis(
    obj: bpy.types.Object,
    variant: str,
    targets_root: Path,
    get_vg_indices_fn: Callable[[bpy.types.Object, str], set[int]],
    accumulate_targets_fn,
) -> None:
    """
    CC-07B Basis anatomy refinement (strictly vertex-order & eye-pivot safe):
    - `masculine`: eliminate MPFB2 nipple/areola depression rings completely, sculpt clean
      heroic Pectoralis Major plate + sternum + clavicles + athletic delts/V-taper + toned abs.
    - `feminine`: athletic smooth clavicles, toned waist/legs/knees matching Mira Golden Ref.
    - All variants: sharpen forearms, wrists, knuckles, quads, kneecaps & calves subtly.
    """
    body_idxs = get_vg_indices_fn(obj, "body")
    if not body_idxs:
        return
    is_male = variant == "masculine"
    is_female = variant == "feminine"

    # A. MPFB2 target refinements (real symmetrical anatomy!)
    if is_male:
        mpfb_specs = [
            ("breast/nipple-point-decr", 1.35),
            ("breast/nipple-size-decr", 1.0),
            ("breast/breast-point-decr", 1.15),
            ("torso/torso-muscle-pectoral-incr", 0.58),
            ("torso/torso-vshape-incr", 0.34),
            ("arms/l-upperarm-shoulder-muscle-incr", 0.30),
            ("arms/r-upperarm-shoulder-muscle-incr", 0.30),
            ("stomach/stomach-tone-incr", 0.40),
            ("torso/torso-muscle-dorsi-incr", 0.28),
            ("legs/l-upperleg-muscle-incr", 0.24),
            ("legs/r-upperleg-muscle-incr", 0.24),
        ]
    elif is_female:
        mpfb_specs = [
            ("breast/nipple-point-decr", 0.85),
            ("breast/nipple-size-decr", 0.55),
            ("stomach/stomach-tone-incr", 0.38),
            ("arms/l-upperarm-shoulder-muscle-incr", 0.14),
            ("arms/r-upperarm-shoulder-muscle-incr", 0.14),
            ("legs/l-upperleg-muscle-incr", 0.20),
            ("legs/r-upperleg-muscle-incr", 0.20),
            ("legs/l-lowerleg-muscle-incr", 0.14),
            ("legs/r-lowerleg-muscle-incr", 0.14),
        ]
    else:
        mpfb_specs = [
            ("breast/nipple-point-decr", 0.92),
            ("breast/nipple-size-decr", 0.65),
            ("breast/breast-point-decr", 0.45),
            ("torso/torso-muscle-pectoral-incr", 0.22),
            ("stomach/stomach-tone-incr", 0.30),
            ("arms/l-upperarm-shoulder-muscle-incr", 0.18),
            ("arms/r-upperarm-shoulder-muscle-incr", 0.18),
        ]

    deltas = accumulate_targets_fn(targets_root, mpfb_specs, strict=False)
    basis = obj.data.shape_keys.key_blocks["Basis"] if obj.data.shape_keys else None
    n_verts = len(obj.data.vertices)
    for vi, dvec in deltas.items():
        if 0 <= vi < n_verts:
            if basis is not None:
                basis.data[vi].co += dvec
            obj.data.vertices[vi].co += dvec
    obj.data.update()

    # B. Localized Laplacian smoothing over MPFB2 chest nipple/areola depression rings
    f = _measure_body_frame(obj, body_idxs)
    h, z0, s = f["h"], f["z0"], f["s"]
    if is_male:
        chest_smooth_verts = [
            vi for vi in body_idxs
            if (basis.data[vi].co if basis else obj.data.vertices[vi].co).y < -0.048
            and 0.020 <= abs((basis.data[vi].co if basis else obj.data.vertices[vi].co).x) / max(0.08, s) <= 0.145
            and 0.690 <= ((basis.data[vi].co if basis else obj.data.vertices[vi].co).z - z0) / h <= 0.778
        ]
        if chest_smooth_verts:
            _laplacian_smooth_subset(obj, chest_smooth_verts, iters=16, factor=0.72)
    elif not is_female:
        chest_smooth_verts = [
            vi for vi in body_idxs
            if (basis.data[vi].co if basis else obj.data.vertices[vi].co).y < -0.052
            and 0.030 <= abs((basis.data[vi].co if basis else obj.data.vertices[vi].co).x) / max(0.08, s) <= 0.128
            and 0.698 <= ((basis.data[vi].co if basis else obj.data.vertices[vi].co).z - z0) / h <= 0.770
        ]
        if chest_smooth_verts:
            _laplacian_smooth_subset(obj, chest_smooth_verts, iters=6, factor=0.60)

    # C. Subtle symmetric Basis surface sculpt (heroic pec plate, clavicles, hands, knees, calves)
    for vi in body_idxs:
        co = (basis.data[vi].co if basis else obj.data.vertices[vi].co).copy()
        zn = (co.z - z0) / h
        ax = abs(co.x) / max(0.08, s)
        d = Vector((0.0, 0.0, 0.0))

        # 1. Heroic Pectoralis Major plate + crisp lower fold + straight sternum groove (masculine)
        if is_male and co.y < -0.045 and 0.675 <= zn <= 0.815 and ax <= 0.155:
            pec_h, _ = _compute_ab_and_pec_heights(co, f, is_male=True)
            d.y -= pec_h * 0.0082 * s
            # Slight upper chest shelf fill (removes concave MPFB2 upper-chest hollow)
            upper_fill = _gauss(zn, 0.765, 0.024) * _smoothstep(0.015, 0.045, ax) * (1.0 - _smoothstep(0.115, 0.150, ax))
            d.y -= upper_fill * 0.0038 * s
            # Clean clavicle prominence ridge on both male & female
            clav_z = 0.806 - 0.004 * (ax / 0.12)
            clav = _gauss(zn, clav_z, 0.0075) * _smoothstep(0.020, 0.038, ax) * (1.0 - _smoothstep(0.125, 0.150, ax))
            d.y -= clav * 0.0024 * s
        elif is_female and co.y < -0.045 and 0.775 <= zn <= 0.822 and ax <= 0.140:
            clav_z = 0.804 - 0.003 * (ax / 0.11)
            clav = _gauss(zn, clav_z, 0.0070) * _smoothstep(0.016, 0.032, ax) * (1.0 - _smoothstep(0.112, 0.135, ax))
            d.y -= clav * 0.0022 * s

        # 2. Subtle front athletic core contour on Basis (male & female)
        if co.y < -0.040 and 0.535 <= zn <= 0.700 and ax <= 0.120:
            _, abs_h = _compute_ab_and_pec_heights(co, f, is_male=is_male)
            amp = 0.0026 if is_male else 0.0014
            d.y -= abs_h * amp * s

        # 3. Clean patella (kneecap) definition on front knee
        if co.y < -0.015 and 0.255 <= zn <= 0.315 and 0.035 <= ax <= 0.145:
            knee_z = 0.285
            knee_x = 0.088 if is_male else 0.075
            patella = _gauss(zn, knee_z, 0.014) * _gauss(ax, knee_x, 0.018)
            d.y -= patella * (0.0028 if is_male else 0.0020) * s

        # 4. Crisp dorsal hand knuckles & wrist taper
        hand_vg_x = abs(co.x)
        if hand_vg_x > 0.34 * s and 0.56 <= zn <= 0.66:
            knuckle_env = _smoothstep(0.42 * s, 0.49 * s, hand_vg_x) * (1.0 - _smoothstep(0.55 * s, 0.59 * s, hand_vg_x))
            if knuckle_env > 0.05:
                d.z += 0.0014 * knuckle_env * s * math.sin((co.y / max(0.01, s)) * 120.0) * 0.35

        if d.length_squared > 1e-12:
            if basis is not None:
                basis.data[vi].co += d
            obj.data.vertices[vi].co += d

    obj.data.update()


# ---------------------------------------------------------------------------
# 2. Procedural 3D Enhancement for the 9 Muscle Shape Keys
# ---------------------------------------------------------------------------

def enhance_muscle_shape_key(
    obj: bpy.types.Object,
    sk_name: str,
    variant: str,
    get_vg_indices_fn: Callable[[bpy.types.Object, str], set[int]],
) -> None:
    """
    Layer sharp, vertex-order-safe procedural 3D muscle ridges/grooves onto the 9
    per-part muscle shape keys so moving ANY slider from 0% -> 100% creates unmistakable
    real 3D geometry (pec plate, sixpack/obliques, deltoids, lats, biceps, forearms, quads, calves).
    """
    if not obj.data.shape_keys or sk_name not in obj.data.shape_keys.key_blocks:
        return
    base_name = sk_name[:-4] if sk_name.endswith("_neg") else sk_name
    sign = -1.0 if sk_name.endswith("_neg") else 1.0
    if not base_name.startswith("sd_body_"):
        return
    key = base_name[len("sd_body_"):]
    if key not in MUSCLE_MORPH_SPECS:
        return

    body_idxs = get_vg_indices_fn(obj, "body")
    basis = obj.data.shape_keys.key_blocks["Basis"]
    kb = obj.data.shape_keys.key_blocks[sk_name]
    f = _measure_body_frame(obj, body_idxs)
    h, z0, s = f["h"], f["z0"], f["s"]
    is_male = variant == "masculine"
    amp_scale = 1.0 if is_male else (0.72 if variant == "feminine" else 0.86)
    neg_scale = 0.55 if sign < 0 else 1.0

    for vi in body_idxs:
        co = basis.data[vi].co
        zn = (co.z - z0) / h
        ax = abs(co.x) / max(0.08, s)
        d = Vector((0.0, 0.0, 0.0))

        # Chest (Pectoralis Major)
        if key in ("chestMuscle", "muscleDefinition") and co.y < -0.045 and 0.67 <= zn <= 0.805 and ax <= 0.16:
            pec_h, _ = _compute_ab_and_pec_heights(co, f, is_male=is_male)
            w = 0.0085 if key == "chestMuscle" else 0.0055
            d.y -= sign * neg_scale * amp_scale * pec_h * w * s

        # Abs & Six-Pack (Rectus Abdominis + Obliques + Serratus)
        if key in ("absDefinition", "muscleDefinition") and co.y < -0.038 and 0.535 <= zn <= 0.708 and ax <= 0.148:
            _, abs_h = _compute_ab_and_pec_heights(co, f, is_male=is_male)
            w = 0.0072 if key == "absDefinition" else 0.0052
            d.y -= sign * neg_scale * amp_scale * abs_h * w * s

        # Shoulders / Deltoids & Traps
        if key in ("shoulderMuscle", "muscleDefinition") and 0.76 <= zn <= 0.845 and 0.06 <= ax <= 0.255:
            sx = math.copysign(1.0, co.x)
            delt = _gauss(zn, 0.798, 0.025) * _smoothstep(0.11, 0.16, ax) * (1.0 - _smoothstep(0.22, 0.26, ax))
            trap = _gauss(zn, 0.822, 0.016) * _smoothstep(0.04, 0.08, ax) * (1.0 - _smoothstep(0.13, 0.16, ax))
            w = 0.0115 if key == "shoulderMuscle" else 0.0068
            d.x += sx * sign * neg_scale * amp_scale * delt * w * s
            d.z += sign * neg_scale * amp_scale * (delt * 0.0045 + trap * 0.0060) * s

        # Back / Latissimus V-Taper
        if key in ("backMuscle", "muscleDefinition") and co.y > 0.035 and 0.57 <= zn <= 0.80 and ax <= 0.20:
            sx = math.copysign(1.0, co.x)
            lat = _gauss(zn, 0.705, 0.055) * _smoothstep(0.055, 0.115, ax) * (1.0 - _smoothstep(0.17, 0.21, ax))
            spine_furrow = _gauss(ax, 0.0, 0.012) * _smoothstep(0.58, 0.62, zn) * (1.0 - _smoothstep(0.76, 0.80, zn))
            w = 0.0120 if key == "backMuscle" else 0.0065
            d.x += sx * sign * neg_scale * amp_scale * lat * w * s
            d.y += sign * neg_scale * amp_scale * (lat * 0.0065 - spine_furrow * 0.0048) * s

        # Upper Arms (Biceps & Triceps)
        if key in ("upperArmMuscle", "muscleDefinition") and 0.68 <= zn <= 0.79 and 0.18 <= ax <= 0.37:
            bicep = _gauss(ax, 0.265, 0.040) * _smoothstep(0.68, 0.71, zn) * (1.0 - _smoothstep(0.77, 0.80, zn))
            w = 0.0075 if key == "upperArmMuscle" else 0.0042
            d.y -= sign * neg_scale * amp_scale * bicep * (0.6 if co.y < -0.015 else -0.5) * w * s
            d.z += sign * neg_scale * amp_scale * bicep * 0.0038 * s

        # Forearms & Hands
        if key in ("forearmMuscle", "muscleDefinition") and 0.59 <= zn <= 0.72 and 0.34 <= ax <= 0.50:
            fa = _gauss(ax, 0.405, 0.036)
            w = 0.0048 if key == "forearmMuscle" else 0.0028
            d.z += sign * neg_scale * amp_scale * fa * w * s

        # Thighs / Quadriceps
        if key in ("thighMuscle", "muscleDefinition") and 0.31 <= zn <= 0.48 and 0.025 <= ax <= 0.19:
            quad = _gauss(zn, 0.395, 0.055) * _smoothstep(0.03, 0.07, ax) * (1.0 - _smoothstep(0.16, 0.195, ax))
            w = 0.0085 if key == "thighMuscle" else 0.0048
            if co.y < -0.015:
                d.y -= sign * neg_scale * amp_scale * quad * w * s
            elif co.y > 0.02:
                d.y += sign * neg_scale * amp_scale * quad * w * 0.65 * s

        # Calves / Gastrocnemius
        if key in ("calfMuscle", "muscleDefinition") and 0.12 <= zn <= 0.25 and 0.06 <= ax <= 0.18:
            calf = _gauss(zn, 0.192, 0.032) * _smoothstep(0.065, 0.095, ax) * (1.0 - _smoothstep(0.155, 0.185, ax))
            w = 0.0072 if key == "calfMuscle" else 0.0042
            if co.y > 0.0:
                d.y += sign * neg_scale * amp_scale * calf * w * s
            sx = math.copysign(1.0, co.x)
            d.x += sx * sign * neg_scale * amp_scale * calf * 0.0038 * s

        if d.length_squared > 1e-12:
            kb.data[vi].co += d


# ---------------------------------------------------------------------------
# 3. Rig-Anchored 3D-to-UV Muscle Heightfield & Region Masks
# ---------------------------------------------------------------------------

def _eval_muscle_height_and_masks(
    co: Vector,
    f: Dict[str, float],
    bones: Dict[str, Tuple[Vector, Vector]],
    is_male: bool,
) -> Tuple[float, float, float, float, float, float, float, float, float, float]:
    """
    Evaluate exact anatomical muscle relief height `h in [-1..+1]` and 9 independent region masks:
      (height, m_chest, m_abs, m_shoulder, m_forearm, m_thigh, m_calf, m_back, m_upper_arm, m_glute)
    """
    h = f["h"]
    z0 = f["z0"]
    s = f["s"]
    zn = (co.z - z0) / h
    ax = abs(co.x) / max(0.08, s)
    is_front = co.y < -0.025
    is_back = co.y > 0.025

    m_chest = 0.0
    m_abs = 0.0
    m_shoulder = 0.0
    m_back = 0.0
    m_upper_arm = 0.0
    m_glute = 0.0
    m_fa = 0.0
    m_thigh = 0.0
    m_calf = 0.0
    relief = 0.0

    # Chest + clavicles (front upper torso)
    if is_front and 0.680 <= zn <= 0.822 and ax <= 0.155:
        pec_h, _ = _compute_ab_and_pec_heights(co, f, is_male=is_male)
        clav_z = (0.806 if is_male else 0.804) - 0.004 * (ax / 0.12)
        clav_h = _gauss(zn, clav_z, 0.0068) * _smoothstep(0.018, 0.036, ax) * (1.0 - _smoothstep(0.122, 0.148, ax))
        clav_sub = _gauss(zn, clav_z - 0.010, 0.0062) * _smoothstep(0.020, 0.038, ax) * (1.0 - _smoothstep(0.120, 0.144, ax))
        w = _smoothstep(0.680, 0.700, zn) * (1.0 - _smoothstep(0.810, 0.824, zn)) * (1.0 - _smoothstep(0.130, 0.155, ax))
        # Soften pec groove inside feminine sports-bra area so exposed clavicle/upper-chest still shines
        pec_w = 1.0 if is_male else 0.45
        m_chest = w
        relief += (pec_h * pec_w * 0.95 + (clav_h * 0.75 - clav_sub * 0.82)) * w

    # Abs + six-pack + obliques + serratus (front mid/lower torso)
    if is_front and 0.538 <= zn <= 0.705 and ax <= 0.148:
        _, abs_h = _compute_ab_and_pec_heights(co, f, is_male=is_male)
        w = _smoothstep(0.538, 0.556, zn) * (1.0 - _smoothstep(0.688, 0.706, zn)) * (1.0 - _smoothstep(0.122, 0.148, ax))
        m_abs = w
        relief += abs_h * (1.0 if is_male else 0.82) * w

    # Back / Latissimus / Spine furrow
    if is_back and 0.560 <= zn <= 0.810 and ax <= 0.195:
        w = _smoothstep(0.560, 0.585, zn) * (1.0 - _smoothstep(0.790, 0.812, zn)) * (1.0 - _smoothstep(0.165, 0.195, ax))
        spine_g = _gauss(ax, 0.0, 0.011) * 0.92
        lat_edge = _gauss(ax, 0.088 + (zn - 0.58) * 0.25, 0.012) * 0.58
        scap = _gauss(zn, 0.755, 0.022) * _gauss(ax, 0.068, 0.022) * 0.52
        m_back = w
        relief += (scap - spine_g - lat_edge) * w

    # Shoulders (deltoid/trapezius dome) and Upper Arms (biceps/triceps) — FULLY SEPARATE masks!
    ua_a, ua_b = bones["leftUpperArm"]
    t_ua, _q_ua, d_ua = _seg_param(Vector((abs(co.x), co.y, co.z)), ua_a, ua_b)
    if d_ua < 0.078 * s and 0.0 <= t_ua <= 1.0:
        w = 1.0 - _smoothstep(0.055 * s, 0.078 * s, d_ua)
        sh_env = 1.0 - _smoothstep(0.31, 0.45, t_ua)
        ua_env = _smoothstep(0.31, 0.45, t_ua)
        m_shoulder = max(m_shoulder, w * sh_env)
        m_upper_arm = max(m_upper_arm, w * ua_env)
        delt_split = _gauss(t_ua, 0.36, 0.095) * _smoothstep(-0.045, 0.010, -(co.y - ua_a.y) / max(0.01, s)) * 0.46
        bi_tri = _gauss((co.y - ua_a.y) / max(0.01, s), 0.008, 0.014) * _smoothstep(0.28, 0.45, t_ua) * (
            1.0 - _smoothstep(0.82, 0.98, t_ua)
        ) * 0.38
        relief += (-delt_split - bi_tri) * w

    # Glutes / Hips (separate posterior pelvis contour & infragluteal fold)
    if is_back and 0.420 <= zn <= 0.575 and ax <= 0.168:
        gw = _smoothstep(0.420, 0.445, zn) * (1.0 - _smoothstep(0.550, 0.575, zn)) * (1.0 - _smoothstep(0.142, 0.168, ax))
        m_glute = max(m_glute, gw)
        cleft = _gauss(ax, 0.0, 0.014) * _smoothstep(0.44, 0.48, zn) * (1.0 - _smoothstep(0.55, 0.575, zn)) * 0.62
        infraglute = _gauss(zn, 0.452, 0.010) * _smoothstep(0.015, 0.040, ax) * (1.0 - _smoothstep(0.125, 0.155, ax)) * 0.48
        glute_dome = _gauss(zn, 0.502, 0.028) * _gauss(ax, 0.072, 0.032) * 0.42
        relief += (glute_dome - cleft - infraglute) * gw

    # Forearms & dorsal hand tendons
    la_a, la_b = bones["leftLowerArm"]
    t_la, _q_la, d_la = _seg_param(Vector((abs(co.x), co.y, co.z)), la_a, la_b)
    if d_la < 0.062 * s and 0.0 <= t_la <= 1.0:
        w = 1.0 - _smoothstep(0.045 * s, 0.062 * s, d_la)
        m_fa = max(m_fa, w)
        fa_ridge = math.sin(t_la * math.pi) * _gauss((co.y - la_a.y) / max(0.01, s), -0.012, 0.014) * -0.34
        relief += fa_ridge * w

    # Thighs / Quadriceps & Kneecap (clean full-length teardrop sweep matching Golden Refs)
    ul_a, ul_b = bones["leftUpperLeg"]
    t_ul, _q_ul, d_ul = _seg_param(Vector((abs(co.x), co.y, co.z)), ul_a, ul_b)
    if d_ul < 0.120 * s and 0.04 <= t_ul <= 1.0:
        w = (1.0 - _smoothstep(0.092 * s, 0.120 * s, d_ul)) * _smoothstep(0.04, 0.16, t_ul)
        m_thigh = max(m_thigh, w)
        if is_front:
            # Rectus femoris / vastus lateralis & medialis teardrop relative to leg bone center `x`!
            rel_x = (abs(co.x) - (ul_a.x + (ul_b.x - ul_a.x) * t_ul)) / max(0.08, s)
            lat_split = _gauss(rel_x, 0.028, 0.013) * _smoothstep(0.18, 0.34, t_ul) * (
                1.0 - _smoothstep(0.84, 0.96, t_ul)
            )
            med_split = _gauss(rel_x, -0.026, 0.012) * _smoothstep(0.28, 0.44, t_ul) * (
                1.0 - _smoothstep(0.86, 0.97, t_ul)
            )
            patella_bump = _gauss(t_ul, 0.96, 0.042) * _gauss(rel_x, 0.0, 0.022)
            patella_rim = _gauss(t_ul, 0.91, 0.032) * _gauss(rel_x, 0.0, 0.028)
            relief += (-lat_split * 0.48 - med_split * 0.42 + patella_bump * 0.46 - patella_rim * 0.36) * w

    # Calves / Gastrocnemius & Tibia shin (relative to lower leg bone center `x`!)
    ll_a, ll_b = bones["leftLowerLeg"]
    t_ll, _q_ll, d_ll = _seg_param(Vector((abs(co.x), co.y, co.z)), ll_a, ll_b)
    if d_ll < 0.086 * s and 0.02 <= t_ll <= 0.95:
        w = (1.0 - _smoothstep(0.064 * s, 0.086 * s, d_ll)) * _smoothstep(0.02, 0.14, t_ll) * (1.0 - _smoothstep(0.82, 0.95, t_ll))
        m_calf = max(m_calf, w)
        rel_x = (abs(co.x) - (ll_a.x + (ll_b.x - ll_a.x) * t_ll)) / max(0.08, s)
        if is_back:
            calf_split = _gauss(rel_x, 0.0, 0.011) * _gauss(t_ll, 0.32, 0.16)
            relief += -calf_split * 0.48 * w
        elif is_front:
            shin_line = _gauss(rel_x, 0.016, 0.012) * _gauss(t_ll, 0.40, 0.24)
            relief += -shin_line * 0.34 * w

    relief = max(-1.0, min(1.0, relief))
    return (
        relief,
        _clamp01(m_chest),
        _clamp01(m_abs),
        _clamp01(m_shoulder),
        _clamp01(m_fa),
        _clamp01(m_thigh),
        _clamp01(m_calf),
        _clamp01(m_back),
        _clamp01(m_upper_arm),
        _clamp01(m_glute),
    )


def rasterize_muscle_maps(
    human: bpy.types.Object,
    rig: bpy.types.Object,
    variant: str,
    out_dir: Path,
    height_size: int = 1024,
    mask_size: int = 512,
) -> Dict[str, Path]:
    """
    Rasterize exact 3D-to-UV muscle heightfield + 2 RGBA/RGB region masks from `Body_Base`.
    Returns raw PNG paths for `prepare-master-textures.py --muscle-mode` to compile into
    OpenGL `+Y` normal + AO + compact final masks.
    """
    out_dir.mkdir(parents=True, exist_ok=True)
    uv_layer = human.data.uv_layers.active
    if not uv_layer:
        raise RuntimeError("Body_Base missing active UV layer for muscle map rasterization")

    is_male = variant == "masculine"
    basis = human.data.shape_keys.key_blocks["Basis"] if human.data.shape_keys else None
    all_pts = [basis.data[i].co if basis else human.data.vertices[i].co for i in range(len(human.data.vertices))]
    z0 = min(p.z for p in all_pts)
    z1 = max(p.z for p in all_pts)
    h = max(0.5, z1 - z0)
    f = {"z0": z0, "z1": z1, "h": h, "s": h / 1.775, "chest_y": -0.14, "belly_y": -0.12, "sh_half_w": 0.19}

    bones: Dict[str, Tuple[Vector, Vector]] = {}
    for bn in ("leftUpperArm", "leftLowerArm", "leftUpperLeg", "leftLowerLeg"):
        b = rig.data.bones.get(bn)
        if b is None:
            raise RuntimeError(f"Missing canonical bone {bn} for muscle map rasterization")
        bones[bn] = (b.head_local.copy(), b.tail_local.copy())

    # Evaluate per-vertex height + 9 masks once (super fast ~15k verts!)
    n_verts = len(all_pts)
    v_vals = np.zeros((n_verts, 10), dtype=np.float32)
    for i in range(n_verts):
        v_vals[i] = _eval_muscle_height_and_masks(all_pts[i], f, bones, is_male=is_male)

    # Rasterize exact per-pixel 3D coordinates (zero triangle faceting across abs, pecs, thighs!)
    pos_buf = np.zeros((height_size, height_size, 3), dtype=np.float32)
    cov_buf = np.zeros((height_size, height_size), dtype=bool)
    ma_buf = np.zeros((mask_size, mask_size, 4), dtype=np.float32)
    mb_buf = np.zeros((mask_size, mask_size, 4), dtype=np.float32)
    mc_buf = np.zeros((mask_size, mask_size, 4), dtype=np.float32)
    ma_buf[:, :, 3] = 1.0
    mb_buf[:, :, 3] = 1.0
    mc_buf[:, :, 3] = 1.0

    # Pre-filter active skin polygons using coarse vertex bbox
    v_cos = np.array([(p.x, p.y, p.z) for p in all_pts], dtype=np.float32)
    skin_polys = [p for p in human.data.polygons if p.material_index == 0]

    def raster_poly_fan_pos(xs: np.ndarray, ys: np.ndarray, pts3: np.ndarray) -> None:
        for ti in range(1, len(xs) - 1):
            ax_u, ay_u = float(xs[0]), float(ys[0])
            bx_u, by_u = float(xs[ti]), float(ys[ti])
            cx_u, cy_u = float(xs[ti + 1]), float(ys[ti + 1])
            min_x = max(0, int(math.floor(min(ax_u, bx_u, cx_u))))
            max_x = min(height_size - 1, int(math.ceil(max(ax_u, bx_u, cx_u))))
            min_y = max(0, int(math.floor(min(ay_u, by_u, cy_u))))
            max_y = min(height_size - 1, int(math.ceil(max(ay_u, by_u, cy_u))))
            denom = (by_u - cy_u) * (ax_u - cx_u) + (cx_u - bx_u) * (ay_u - cy_u)
            if abs(denom) < 1e-6 or max_x < min_x or max_y < min_y:
                continue
            gx, gy = np.meshgrid(
                np.arange(min_x, max_x + 1, dtype=np.float32),
                np.arange(min_y, max_y + 1, dtype=np.float32),
            )
            w1 = ((by_u - cy_u) * (gx - cx_u) + (cx_u - bx_u) * (gy - cy_u)) / denom
            w2 = ((cy_u - ay_u) * (gx - cx_u) + (ax_u - cx_u) * (gy - cy_u)) / denom
            w3 = 1.0 - w1 - w2
            hit = (w1 >= -0.025) & (w2 >= -0.025) & (w3 >= -0.025)
            if not np.any(hit):
                continue
            p_interp = (
                pts3[0][None, :] * w1[hit][:, None]
                + pts3[ti][None, :] * w2[hit][:, None]
                + pts3[ti + 1][None, :] * w3[hit][:, None]
            )
            pos_buf[min_y : max_y + 1, min_x : max_x + 1][hit] = p_interp
            cov_buf[min_y : max_y + 1, min_x : max_x + 1][hit] = True

    def raster_poly_fan_mask(buf: np.ndarray, xs: np.ndarray, ys: np.ndarray, vals: np.ndarray) -> None:
        for ti in range(1, len(xs) - 1):
            ax_u, ay_u = float(xs[0]), float(ys[0])
            bx_u, by_u = float(xs[ti]), float(ys[ti])
            cx_u, cy_u = float(xs[ti + 1]), float(ys[ti + 1])
            min_x = max(0, int(math.floor(min(ax_u, bx_u, cx_u))))
            max_x = min(mask_size - 1, int(math.ceil(max(ax_u, bx_u, cx_u))))
            min_y = max(0, int(math.floor(min(ay_u, by_u, cy_u))))
            max_y = min(mask_size - 1, int(math.ceil(max(ay_u, by_u, cy_u))))
            denom = (by_u - cy_u) * (ax_u - cx_u) + (cx_u - bx_u) * (ay_u - cy_u)
            if abs(denom) < 1e-6 or max_x < min_x or max_y < min_y:
                continue
            gx, gy = np.meshgrid(
                np.arange(min_x, max_x + 1, dtype=np.float32),
                np.arange(min_y, max_y + 1, dtype=np.float32),
            )
            w1 = ((by_u - cy_u) * (gx - cx_u) + (cx_u - bx_u) * (gy - cy_u)) / denom
            w2 = ((cy_u - ay_u) * (gx - cx_u) + (ax_u - cx_u) * (gy - cy_u)) / denom
            w3 = 1.0 - w1 - w2
            hit = (w1 >= -0.025) & (w2 >= -0.025) & (w3 >= -0.025)
            if not np.any(hit):
                continue
            interp = (
                vals[0][None, :] * w1[hit][:, None]
                + vals[ti][None, :] * w2[hit][:, None]
                + vals[ti + 1][None, :] * w3[hit][:, None]
            )
            buf[min_y : max_y + 1, min_x : max_x + 1][hit] = interp

    for poly in skin_polys:
        lis = poly.loop_indices
        vis = [human.data.loops[li].vertex_index for li in lis]
        uvs = [uv_layer.data[li].uv for li in lis]
        # Skip head/feet polygons cleanly to speed up per-pixel eval
        p_zs = v_cos[vis, 2]
        if float(np.min(p_zs)) > z0 + 0.85 * h or float(np.max(p_zs)) < z0 + 0.06 * h:
            continue

        xs_h = np.array([max(0.0, min(1.0, uv.x)) * (height_size - 1) for uv in uvs], dtype=np.float32)
        ys_h = np.array([max(0.0, min(1.0, uv.y)) * (height_size - 1) for uv in uvs], dtype=np.float32)
        raster_poly_fan_pos(xs_h, ys_h, v_cos[vis])

        vals = v_vals[vis]
        if np.max(np.abs(vals[:, 1:])) > 1e-4:
            xs_m = np.array([max(0.0, min(1.0, uv.x)) * (mask_size - 1) for uv in uvs], dtype=np.float32)
            ys_m = np.array([max(0.0, min(1.0, uv.y)) * (mask_size - 1) for uv in uvs], dtype=np.float32)
            ma_vals = np.ones((len(vis), 4), dtype=np.float32)
            ma_vals[:, :3] = vals[:, 1:4]  # chest, abs, shoulder
            raster_poly_fan_mask(ma_buf, xs_m, ys_m, ma_vals)
            mb_vals = np.ones((len(vis), 4), dtype=np.float32)
            mb_vals[:, :3] = vals[:, 4:7]  # forearm, thigh, calf
            raster_poly_fan_mask(mb_buf, xs_m, ys_m, mb_vals)
            mc_vals = np.ones((len(vis), 4), dtype=np.float32)
            mc_vals[:, :3] = vals[:, 7:10]  # back, upperArm, glute
            raster_poly_fan_mask(mc_buf, xs_m, ys_m, mc_vals)

    # Evaluate silky-smooth per-pixel height directly from interpolated 3D position!
    h_buf = np.full((height_size, height_size), 0.5, dtype=np.float32)
    hy, hx = np.nonzero(cov_buf)
    for k in range(len(hy)):
        py, px = int(hy[k]), int(hx[k])
        p = pos_buf[py, px]
        rv = _eval_muscle_height_and_masks(Vector((float(p[0]), float(p[1]), float(p[2]))), f, bones, is_male=is_male)[0]
        h_buf[py, px] = 0.5 + 0.5 * rv

    def save_rgba(arr: np.ndarray, out_path: Path, alpha: bool = True) -> None:
        sz = arr.shape[0]
        img = bpy.data.images.new(name=f"Tmp_{out_path.stem}", width=sz, height=sz, alpha=alpha)
        img.pixels.foreach_set(np.clip(arr, 0.0, 1.0).ravel())
        img.filepath_raw = str(out_path)
        img.file_format = "PNG"
        img.save()
        bpy.data.images.remove(img)

    height_rgba = np.ones((height_size, height_size, 4), dtype=np.float32)
    height_rgba[:, :, 0] = h_buf
    height_rgba[:, :, 1] = h_buf
    height_rgba[:, :, 2] = h_buf

    raw_height = out_dir / f"muscle-height-{variant}.png"
    raw_mask_a = out_dir / f"muscle-mask-a-{variant}.png"
    raw_mask_b = out_dir / f"muscle-mask-b-{variant}.png"
    raw_mask_c = out_dir / f"muscle-mask-c-{variant}.png"
    save_rgba(height_rgba, raw_height, alpha=False)
    save_rgba(ma_buf, raw_mask_a, alpha=False)
    save_rgba(mb_buf, raw_mask_b, alpha=False)
    save_rgba(mc_buf, raw_mask_c, alpha=False)
    return {"height": raw_height, "mask_a": raw_mask_a, "mask_b": raw_mask_b, "mask_c": raw_mask_c}
