#!/usr/bin/env python3
"""
bake_body_tattoo_maps.py — CC-09A Symmetrical Dwarven Arm & Neck Rune Tattoo UV Mask Baker.

Loads `public/assets/avatars/species/sagatree-master-feminine-v1.vrm` in Blender 5.0, projects
crisp geometric dwarven rune bands (neck collar + symmetric upper-arm & forearm cuffs matching
`brenna_steelsong_turnaround_v4_clean.jpg`) directly from 3D bone-relative cylindrical coordinates
into `1024x1024` `Body_Base` Skin UV space with seam dilation.

Outputs:
  public/assets/avatars/species/tattoo-maps/dwarven-arms-neck-mask.png
  (1024x1024 grayscale/RGB PNG, white = ink, black = transparent; 100% CC0-1.0, 0 Meshy credits)

Usage:
  /Applications/Blender.app/Contents/MacOS/Blender --background \
    --python scripts/blender/bake_body_tattoo_maps.py -- \
    --vrm public/assets/avatars/species/sagatree-master-feminine-v1.vrm \
    --out public/assets/avatars/species/tattoo-maps/dwarven-arms-neck-mask.png
"""
from __future__ import annotations

import math
import sys
from pathlib import Path
from typing import Dict, List, Tuple

import bpy
import numpy as np
from mathutils import Vector


def parse_args() -> Tuple[Path, Path, int]:
    argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
    vrm_raw = Path("public/assets/avatars/species/sagatree-master-feminine-v1.vrm")
    out_raw = Path("public/assets/avatars/species/tattoo-maps/dwarven-arms-neck-mask.png")
    size = 1024
    i = 0
    while i < len(argv):
        if argv[i] == "--vrm" and i + 1 < len(argv):
            vrm_raw = Path(argv[i + 1])
            i += 2
        elif argv[i] == "--out" and i + 1 < len(argv):
            out_raw = Path(argv[i + 1])
            i += 2
        elif argv[i] == "--size" and i + 1 < len(argv):
            size = int(argv[i + 1])
            i += 2
        else:
            raise SystemExit(f"Unknown or incomplete CLI argument: {argv[i]}")
    if vrm_raw.is_symlink():
        raise SystemExit(f"Refusing symlinked --vrm input: {vrm_raw}")
    if out_raw.is_symlink():
        raise SystemExit(f"Refusing symlinked --out target: {out_raw}")
    if not (128 <= size <= 4096):
        raise SystemExit(f"--size must be in [128, 4096], got {size}")
    return vrm_raw.resolve(), out_raw.resolve(), size


def _dist_to_line_seg(p: Vector, a: Vector, b: Vector) -> Tuple[float, float, Vector]:
    """Return (t in [0..1] unclamped, radial_dist, closest_pt) onto segment a->b."""
    ab = b - a
    len_sq = ab.length_squared
    if len_sq < 1e-10:
        return 0.0, (p - a).length, a.copy()
    t = (p - a).dot(ab) / len_sq
    proj = a + ab * t
    return t, (p - proj).length, proj


def _dwarven_chevron_band(u_norm: float, theta: float, reps: float, style: str) -> float:
    """
    Evaluate crisp geometric dwarven knot/chevron/diamond ink density in [0..1].
    `u_norm` runs 0..1 across band width; `theta` is angle around limb/neck in radians.
    """
    if u_norm < 0.0 or u_norm > 1.0:
        return 0.0

    # Double parallel outer border rails
    if u_norm < 0.095 or u_norm > 0.905:
        return 1.0
    if 0.145 < u_norm < 0.195 or 0.805 < u_norm < 0.855:
        return 0.90

    # Normalized repeating tile coordinate along circumference [0..1)
    phi = ((theta / math.tau) * reps) % 1.0
    inner = (u_norm - 0.195) / (0.805 - 0.195)  # 0..1 interior band

    # Triangular sawtooth wave for crisp geometric chevrons
    tri = 1.0 - abs(2.0 * phi - 1.0)  # 0 -> 1 -> 0
    tri_half = 1.0 - abs(2.0 * ((phi + 0.5) % 1.0) - 1.0)

    if style == "forearm_wide":
        # Three sub-zones matching Brenna's v4 clean forearm cuff:
        # outer interlocking chevrons + bold center diamond/rune track
        if inner < 0.28:
            sub = inner / 0.28
            d = abs(sub - tri)
            return 1.0 if d < 0.19 else (0.95 if abs(sub - 0.5) < 0.06 and abs(phi - 0.5) < 0.10 else 0.0)
        if inner > 0.72:
            sub = (1.0 - inner) / 0.28
            d = abs(sub - tri_half)
            return 1.0 if d < 0.19 else (0.95 if abs(sub - 0.5) < 0.06 and abs(phi - 0.5) < 0.10 else 0.0)
        if 0.28 <= inner < 0.34 or 0.66 < inner <= 0.72:
            return 0.92
        mid = (inner - 0.34) / 0.32  # 0..1 center track
        d_diamond = abs(mid - 0.5) + abs(phi - 0.5)
        if 0.26 < d_diamond < 0.42:
            return 1.0
        if d_diamond < 0.12:
            return 0.95
        # Flanking angular vertical rune ticks between diamonds
        if abs(phi - 0.06) < 0.055 or abs(phi - 0.94) < 0.055:
            if 0.12 < mid < 0.88:
                return 0.92
        return 0.0

    if style == "upper_arm":
        # Bold geometric interlocking zig-zag & diamond frieze
        d1 = abs(inner - (0.14 + 0.72 * tri))
        d2 = abs(inner - (0.86 - 0.72 * tri))
        if d1 < 0.13 or d2 < 0.13:
            return 1.0
        if abs(inner - 0.5) < 0.12 and abs(phi - 0.5) < 0.12:
            return 0.95
        return 0.0

    # "neck_collar": delicate geometric stepped chevron + tiny center dots
    d_chev = abs(inner - (0.18 + 0.64 * tri))
    if d_chev < 0.14:
        return 1.0
    if abs(inner - 0.22) < 0.10 and abs(phi - 0.5) < 0.08:
        return 0.90
    if abs(inner - 0.78) < 0.10 and (phi < 0.08 or phi > 0.92):
        return 0.90
    return 0.0


def _limb_basis(axis: Vector) -> Tuple[Vector, Vector]:
    up = axis.normalized()
    ref = Vector((0.0, -1.0, 0.0)) if abs(up.y) < 0.85 else Vector((0.0, 0.0, 1.0))
    u = ref.cross(up).normalized()
    v = up.cross(u).normalized()
    return u, v


def _raster_tri_3d(
    pos_buf: np.ndarray,
    cov_buf: np.ndarray,
    size: int,
    uvs: Tuple[Tuple[float, float], Tuple[float, float], Tuple[float, float]],
    pts: Tuple[Vector, Vector, Vector],
) -> None:
    (u0, v0), (u1, v1), (u2, v2) = uvs
    x0, y0 = u0 * (size - 1), v0 * (size - 1)
    x1, y1 = u1 * (size - 1), v1 * (size - 1)
    x2, y2 = u2 * (size - 1), v2 * (size - 1)
    denom = (y1 - y2) * (x0 - x2) + (x2 - x1) * (y0 - y2)
    if abs(denom) < 1e-6:
        return
    min_x = max(0, int(math.floor(min(x0, x1, x2))))
    max_x = min(size - 1, int(math.ceil(max(x0, x1, x2))))
    min_y = max(0, int(math.floor(min(y0, y1, y2))))
    max_y = min(size - 1, int(math.ceil(max(y0, y1, y2))))
    p0, p1, p2 = pts
    for py in range(min_y, max_y + 1):
        for px in range(min_x, max_x + 1):
            w0 = ((y1 - y2) * (px - x2) + (x2 - x1) * (py - y2)) / denom
            w1 = ((y2 - y0) * (px - x2) + (x0 - x2) * (py - y2)) / denom
            w2 = 1.0 - w0 - w1
            if w0 >= -0.002 and w1 >= -0.002 and w2 >= -0.002:
                pos_buf[py, px, 0] = w0 * p0.x + w1 * p1.x + w2 * p2.x
                pos_buf[py, px, 1] = w0 * p0.y + w1 * p1.y + w2 * p2.y
                pos_buf[py, px, 2] = w0 * p0.z + w1 * p1.z + w2 * p2.z
                cov_buf[py, px] = True


def _bone_world_head(rig: bpy.types.Object, names: List[str]) -> Vector:
    for n in names:
        b = rig.data.bones.get(n)
        if b is not None:
            return rig.matrix_world @ b.head_local
    raise RuntimeError(f"Missing bone among {names}")


def _dilate_mask(mask: np.ndarray, cov: np.ndarray, iters: int = 4) -> np.ndarray:
    """Fill tiny border texels outside UV islands using zero-padded shifts (no toroidal wrap)."""
    out = mask.copy()
    filled = cov.copy()
    h, w = out.shape
    for _ in range(iters):
        empty = ~filled
        if not np.any(empty):
            break
        acc = np.zeros_like(out)
        cnt = np.zeros_like(out)
        for dy, dx in ((-1, 0), (1, 0), (0, -1), (0, 1)):
            sy0 = max(0, -dy)
            sy1 = h - max(0, dy)
            sx0 = max(0, -dx)
            sx1 = w - max(0, dx)
            dy0 = max(0, dy)
            dy1 = h - max(0, -dy)
            dx0 = max(0, dx)
            dx1 = w - max(0, -dx)
            sc = filled[sy0:sy1, sx0:sx1]
            acc[dy0:dy1, dx0:dx1] += np.where(sc, out[sy0:sy1, sx0:sx1], 0.0)
            cnt[dy0:dy1, dx0:dx1] += sc.astype(np.float32)
        upd = empty & (cnt > 0.0)
        out[upd] = acc[upd] / cnt[upd]
        filled[upd] = True
    return out


def main() -> None:
    vrm_path, out_path, size = parse_args()
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=str(vrm_path))

    rig = next((o for o in bpy.data.objects if o.type == "ARMATURE"), None)
    body = next((o for o in bpy.data.objects if o.type == "MESH" and "Body_Base" in o.name), None)
    if rig is None or body is None:
        raise RuntimeError(f"Missing rig or Body_Base in {vrm_path}")

    bpy.context.view_layer.update()
    neck_a = _bone_world_head(rig, ["neck", "Neck"])
    neck_b = _bone_world_head(rig, ["head", "Head"])
    l_ua = _bone_world_head(rig, ["leftUpperArm", "LeftUpperArm"])
    l_la = _bone_world_head(rig, ["leftLowerArm", "LeftLowerArm"])
    l_ha = _bone_world_head(rig, ["leftHand", "LeftHand"])
    r_ua = _bone_world_head(rig, ["rightUpperArm", "RightUpperArm"])
    r_la = _bone_world_head(rig, ["rightLowerArm", "RightLowerArm"])
    r_ha = _bone_world_head(rig, ["rightHand", "RightHand"])
    print(f"neck={neck_a}->{neck_b} l_ua={l_ua} l_la={l_la} l_ha={l_ha}")

    skin_mat_idx = None
    for i, m in enumerate(body.data.materials):
        if m and m.name.lower().startswith("skin"):
            skin_mat_idx = i
            break
    if skin_mat_idx is None:
        raise RuntimeError("Skin material not found on Body_Base")

    uv_layer = body.data.uv_layers.active
    mw = body.matrix_world
    basis = body.data.shape_keys.key_blocks["Basis"] if body.data.shape_keys else None

    def v_pos(vi: int) -> Vector:
        return mw @ (basis.data[vi].co if basis is not None else body.data.vertices[vi].co)

    pos_buf = np.zeros((size, size, 3), dtype=np.float32)
    cov_buf = np.zeros((size, size), dtype=bool)
    mesh = body.data
    loops = mesh.loops
    uv_data = uv_layer.data

    tri_count = 0
    for poly in mesh.polygons:
        if poly.material_index != skin_mat_idx:
            continue
        li = poly.loop_indices
        if len(li) < 3:
            continue
        p0 = v_pos(loops[li[0]].vertex_index)
        u0 = uv_data[li[0]].uv
        # Quick 3D filter: only rasterize neck & arm triangles to keep script blazing fast!
        p_mid = sum((v_pos(loops[k].vertex_index) for k in li), Vector((0, 0, 0))) / len(li)
        in_arm = abs(p_mid.x) >= 0.14 and (neck_a.z - 0.55) <= p_mid.z <= (l_ua.z + 0.10)
        in_neck = abs(p_mid.x) <= 0.11 and (neck_a.z - 0.08) <= p_mid.z <= (neck_b.z + 0.04)
        if not (in_arm or in_neck):
            continue
        for t in range(1, len(li) - 1):
            p1 = v_pos(loops[li[t]].vertex_index)
            p2 = v_pos(loops[li[t + 1]].vertex_index)
            u1 = uv_data[li[t]].uv
            u2 = uv_data[li[t + 1]].uv
            _raster_tri_3d(
                pos_buf,
                cov_buf,
                size,
                ((u0.x, u0.y), (u1.x, u1.y), (u2.x, u2.y)),
                (p0, p1, p2),
            )
            tri_count += 1

    print(f"Rasterized {tri_count} arm/neck triangles onto {size}x{size} UV buffer ({int(np.sum(cov_buf))} texels)")

    # Build exact limb frames for symmetric pattern evaluation
    neck_axis = (neck_b - neck_a)
    n_u, n_v = _limb_basis(neck_axis)
    arms = [
        ("L", l_ua, l_la, l_ha, 1.0),
        ("R", r_ua, r_la, r_ha, -1.0),
    ]
    arm_frames = []
    for label, ua, la, ha, sx in arms:
        u_bu, u_bv = _limb_basis(la - ua)
        l_bu, l_bv = _limb_basis(ha - la)
        arm_frames.append((label, ua, la, ha, sx, u_bu, u_bv, l_bu, l_bv))

    mask = np.zeros((size, size), dtype=np.float32)
    ys, xs = np.nonzero(cov_buf)
    neck_hits = 0
    upper_hits = 0
    forearm_hits = 0

    for k in range(len(ys)):
        py, px = int(ys[k]), int(xs[k])
        p = Vector((float(pos_buf[py, px, 0]), float(pos_buf[py, px, 1]), float(pos_buf[py, px, 2])))
        val = 0.0

        # 1. Symmetrical neck collar rune band
        tn, rn, pn = _dist_to_line_seg(p, neck_a, neck_b)
        if 0.02 <= tn <= 0.72 and rn <= 0.075 and abs(p.x) <= 0.085:
            dv = p - pn
            theta = math.atan2(dv.dot(n_v), dv.dot(n_u))
            u_norm = (tn - 0.14) / 0.42
            nv = _dwarven_chevron_band(u_norm, theta, 8.0, "neck_collar")
            if nv > val:
                val = nv
                if nv > 0.2:
                    neck_hits += 1

        # 2. Symmetrical upper-arm & forearm geometric dwarven rune bands (L & R mirrored cleanly!)
        for _label, ua, la, ha, sx, u_bu, u_bv, l_bu, l_bv in arm_frames:
            if p.x * sx < 0.11:
                continue
            # Upper arm band: sits neatly mid-lower bicep so visible in underwear AND below rolled sleeves!
            tu, ru, pu = _dist_to_line_seg(p, ua, la)
            if 0.36 <= tu <= 0.78 and ru <= 0.085:
                dv = p - pu
                theta = math.atan2(dv.dot(u_bv), dv.dot(u_bu) * sx)
                u_norm = (tu - 0.44) / 0.28
                uv_val = _dwarven_chevron_band(u_norm, theta, 6.0, "upper_arm")
                if uv_val > val:
                    val = uv_val
                    if uv_val > 0.2:
                        upper_hits += 1

            # Forearm bold cuff: wraps mid-upper forearm down toward wrist (signature Brenna tattoo!)
            tf, rf, pf = _dist_to_line_seg(p, la, ha)
            if 0.12 <= tf <= 0.86 and rf <= 0.072:
                dv = p - pf
                theta = math.atan2(dv.dot(l_bv), dv.dot(l_bu) * sx)
                u_norm = (tf - 0.20) / 0.56
                fv = _dwarven_chevron_band(u_norm, theta, 5.0, "forearm_wide")
                if fv > val:
                    val = fv
                    if fv > 0.2:
                        forearm_hits += 1

        mask[py, px] = val

    mask = _dilate_mask(mask, cov_buf, iters=4)
    print(f"Ink coverage texels: neck={neck_hits}, upper_arm={upper_hits}, forearm={forearm_hits}, total_ink={int(np.sum(mask > 0.2))}")

    out_path.parent.mkdir(parents=True, exist_ok=True)
    rgba = np.ones((size, size, 4), dtype=np.float32)
    rgba[:, :, 0] = mask
    rgba[:, :, 1] = mask
    rgba[:, :, 2] = mask
    img = bpy.data.images.new(name="dwarven_arms_neck_mask", width=size, height=size, alpha=False)
    img.pixels.foreach_set(np.clip(rgba, 0.0, 1.0).ravel())
    img.filepath_raw = str(out_path)
    img.file_format = "PNG"
    img.save()
    bpy.data.images.remove(img)
    print(f"Saved {out_path} ({out_path.stat().st_size} bytes)")


if __name__ == "__main__":
    main()
