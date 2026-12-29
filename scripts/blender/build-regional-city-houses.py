#!/usr/bin/env python3
"""
build-regional-city-houses.py — Reproducible Blender 5.0.1 generator for the 20-module
CC0-1.0 Regional City Architecture Kit (5 regional families × 4 modules each).

Usage:
  /Applications/Blender.app/Contents/MacOS/Blender --background \
    --python scripts/blender/build-regional-city-houses.py -- \
    --out public/assets/atlas/regional-kit [--skip-thumbs]

Outputs:
  <out>/game/<id>.glb      (detailed multi-material Principled BSDF architectural module)
  <out>/lod1/<id>.glb      (simplified silhouette preserving primary massing & roof)
  <out>/thumbs/<id>.png    (192×192 studio render; convert to .webp via cwebp)
  <out>/manifest.json      (triangle counts, file sizes)

100% procedural CC0-1.0, 0 Meshy credits, ground-aligned at Z = 0.0 (glTF Y = 0.0).
"""

import json
import math
import os
import sys
import bpy
import bmesh
from mathutils import Matrix, Vector


def parse_args():
    argv = sys.argv
    if "--" in argv:
        argv = argv[argv.index("--") + 1:]
    else:
        argv = []
    out_dir = "public/assets/atlas/regional-kit"
    skip_thumbs = False
    i = 0
    while i < len(argv):
        if argv[i] == "--out" and i + 1 < len(argv):
            out_dir = argv[i + 1]
            i += 2
        elif argv[i] == "--skip-thumbs":
            skip_thumbs = True
            i += 1
        else:
            i += 1
    return os.path.abspath(out_dir), skip_thumbs


def hex_to_linear(hex_str):
    h = hex_str.lstrip("#")
    vals = [int(h[i:i + 2], 16) / 255.0 for i in (0, 2, 4)]
    out = []
    for c in vals:
        out.append(c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4)
    return (out[0], out[1], out[2], 1.0)


MAT_SPECS = {
    "stone_base":   ("#6b665d", 0.90, 0.00, None, 0.0),
    "stone_light":  ("#c9c1b0", 0.86, 0.00, None, 0.0),
    "brick_red":    ("#9b4f3a", 0.89, 0.00, None, 0.0),
    "brick_dark":   ("#6e392d", 0.90, 0.00, None, 0.0),
    "plaster_cream":("#e4d9c3", 0.88, 0.00, None, 0.0),
    "plaster_warm": ("#d9c5a3", 0.88, 0.00, None, 0.0),
    "plaster_ivory":("#ece7dc", 0.84, 0.00, None, 0.0),
    "plaster_ochre":("#d6ab6d", 0.89, 0.00, None, 0.0),
    "adobe_sand":   ("#ccb084", 0.93, 0.00, None, 0.0),
    "adobe_clay":   ("#b58c63", 0.94, 0.00, None, 0.0),
    "timber_dark":  ("#4a3323", 0.86, 0.00, None, 0.0),
    "timber_warm":  ("#8b5a34", 0.85, 0.00, None, 0.0),
    "timber_cedar": ("#3a2c24", 0.84, 0.00, None, 0.0),
    "slate_dark":   ("#383d44", 0.76, 0.00, None, 0.0),
    "slate_blue":   ("#465d6c", 0.74, 0.00, None, 0.0),
    "elven_roof":   ("#3f6d7d", 0.68, 0.00, None, 0.0),
    "tile_terra":   ("#b85d3c", 0.80, 0.00, None, 0.0),
    "tile_brown":   ("#6f4432", 0.83, 0.00, None, 0.0),
    "basalt_dark":  ("#2e2927", 0.88, 0.00, None, 0.0),
    "basalt_mid":   ("#463f3b", 0.87, 0.00, None, 0.0),
    "iron_dark":    ("#25272b", 0.44, 0.78, None, 0.0),
    "glass_dark":   ("#182530", 0.20, 0.00, None, 0.0),
    "shoji_glow":   ("#e7d3ad", 0.72, 0.00, "#d8a85e", 0.35),
    "ember_glow":   ("#e86b24", 0.50, 0.00, "#ff5e14", 2.2),
    "awning_teal":  ("#276a78", 0.90, 0.00, None, 0.0),
    "awning_rust":  ("#a34730", 0.90, 0.00, None, 0.0),
    "shutter_green":("#3b5c42", 0.82, 0.00, None, 0.0),
    "turf_roof":    ("#50683c", 0.95, 0.00, None, 0.0),
}


def make_materials():
    mats = {}
    for name, (hx, rough, metal, em_hex, em_str) in MAT_SPECS.items():
        mat = bpy.data.materials.new(name=name)
        mat.use_nodes = True
        mat.use_backface_culling = True
        bsdf = mat.node_tree.nodes.get("Principled BSDF")
        bsdf.inputs["Base Color"].default_value = hex_to_linear(hx)
        bsdf.inputs["Roughness"].default_value = rough
        bsdf.inputs["Metallic"].default_value = metal
        if em_hex and em_str > 0.0:
            bsdf.inputs["Emission Color"].default_value = hex_to_linear(em_hex)
            bsdf.inputs["Emission Strength"].default_value = em_str
        mats[name] = mat
    return mats


class Builder:
    def __init__(self, mats, name, detail=True):
        self.mats = mats
        self.name = name
        self.detail = detail
        self.bm = bmesh.new()
        self.mat_index_map = {}
        self.mat_list = []

    def mat_idx(self, mat_name):
        if mat_name not in self.mat_index_map:
            self.mat_index_map[mat_name] = len(self.mat_list)
            self.mat_list.append(self.mats[mat_name])
        return self.mat_index_map[mat_name]

    def _assign(self, geom_verts, mat_name):
        mi = self.mat_idx(mat_name)
        vset = set(geom_verts)
        for f in self.bm.faces:
            if all(v in vset for v in f.verts):
                f.material_index = mi

    def box(self, cx, cy, z0, w, d, h, mat_name, rot_z=0.0, rot_y=0.0):
        m = Matrix.Translation((cx, cy, z0 + h * 0.5))
        if abs(rot_z) > 1e-6:
            m = m @ Matrix.Rotation(rot_z, 4, "Z")
        if abs(rot_y) > 1e-6:
            m = m @ Matrix.Rotation(rot_y, 4, "Y")
        m = m @ Matrix.Diagonal((w, d, h, 1.0))
        res = bmesh.ops.create_cube(self.bm, size=1.0, matrix=m)
        self._assign(res["verts"], mat_name)

    def prism_gable(self, cx, cy, z0, w, d, h, mat_name, axis="x"):
        """Symmetric triangular gable prism from z0 to z0+h."""
        hw, hd = w * 0.5, d * 0.5
        if axis == "x":
            coords = [
                (-hw, -hd, 0), (hw, -hd, 0), (hw, hd, 0), (-hw, hd, 0),
                (-hw, 0, h), (hw, 0, h),
            ]
            faces = [(0, 3, 2, 1), (0, 1, 5, 4), (2, 3, 4, 5), (0, 4, 3), (1, 2, 5)]
        else:
            coords = [
                (-hw, -hd, 0), (hw, -hd, 0), (hw, hd, 0), (-hw, hd, 0),
                (0, -hd, h), (0, hd, h),
            ]
            faces = [(0, 3, 2, 1), (0, 4, 5, 3), (1, 2, 5, 4), (0, 1, 4), (3, 5, 2)]
        verts = [self.bm.verts.new((cx + x, cy + y, z0 + z)) for x, y, z in coords]
        mi = self.mat_idx(mat_name)
        for idxs in faces:
            f = self.bm.faces.new([verts[i] for i in idxs])
            f.material_index = mi

    def roof_hip(self, cx, cy, z0, w, d, h, mat_name, inset=0.35):
        hw, hd = w * 0.5, d * 0.5
        if w >= d:
            rw = max(0.05, hw - hd * inset * 2.0)
            rd = 0.04
        else:
            rw = 0.04
            rd = max(0.05, hd - hw * inset * 2.0)
        coords = [
            (-hw, -hd, 0), (hw, -hd, 0), (hw, hd, 0), (-hw, hd, 0),
            (-rw, -rd, h), (rw, -rd, h), (rw, rd, h), (-rw, rd, h),
        ]
        verts = [self.bm.verts.new((cx + x, cy + y, z0 + z)) for x, y, z in coords]
        mi = self.mat_idx(mat_name)
        for idxs in [(0, 3, 2, 1), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7), (4, 5, 6, 7)]:
            f = self.bm.faces.new([verts[i] for i in idxs])
            f.material_index = mi

    def cone(self, cx, cy, z0, r0, r1, h, segs, mat_name):
        m = Matrix.Translation((cx, cy, z0 + h * 0.5))
        res = bmesh.ops.create_cone(
            self.bm, cap_ends=True, cap_tris=False, segments=segs,
            radius1=r0, radius2=r1, depth=h, matrix=m,
        )
        self._assign(res["verts"], mat_name)

    def dome(self, cx, cy, z0, r, h, segs, mat_name):
        # Low-poly closed hemisphere dome using stacked frustum rings
        rings = 4 if self.detail else 2
        prev_ring = None
        first_ring = None
        mi = self.mat_idx(mat_name)
        for ri in range(rings):
            a0 = (ri / rings) * (math.pi * 0.5)
            rad = r * math.cos(a0)
            z = z0 + h * math.sin(a0)
            ring = [
                self.bm.verts.new((cx + rad * math.cos(2 * math.pi * s / segs), cy + rad * math.sin(2 * math.pi * s / segs), z))
                for s in range(segs)
            ]
            if first_ring is None:
                first_ring = ring
            if prev_ring is not None:
                for s in range(segs):
                    n = (s + 1) % segs
                    f = self.bm.faces.new([prev_ring[s], prev_ring[n], ring[n], ring[s]])
                    f.material_index = mi
            prev_ring = ring
        if first_ring is not None:
            cap = self.bm.faces.new(list(reversed(first_ring)))
            cap.material_index = mi
        top = self.bm.verts.new((cx, cy, z0 + h))
        for s in range(segs):
            n = (s + 1) % segs
            f = self.bm.faces.new([prev_ring[s], prev_ring[n], top])
            f.material_index = mi

    def window_row(self, face, span_start, span_end, count, wall_pos, z0, win_w, win_h, glass_mat="glass_dark", frame_mat="stone_light", shutter_mat=None):
        if not self.detail or count <= 0:
            return
        for i in range(count):
            t = (i + 0.5) / count
            p = span_start + (span_end - span_start) * t
            if face == "front":   # -Y
                self.box(p, wall_pos - 0.06, z0, win_w, 0.14, win_h, glass_mat)
                self.box(p, wall_pos - 0.11, z0 - 0.10, win_w + 0.24, 0.20, 0.12, frame_mat)
                self.box(p, wall_pos - 0.10, z0 + win_h, win_w + 0.18, 0.16, 0.10, frame_mat)
                if shutter_mat:
                    self.box(p - win_w * 0.66, wall_pos - 0.09, z0, win_w * 0.32, 0.08, win_h, shutter_mat)
                    self.box(p + win_w * 0.66, wall_pos - 0.09, z0, win_w * 0.32, 0.08, win_h, shutter_mat)
            elif face == "back":  # +Y
                self.box(p, wall_pos + 0.06, z0, win_w, 0.14, win_h, glass_mat)
                self.box(p, wall_pos + 0.11, z0 - 0.10, win_w + 0.24, 0.20, 0.12, frame_mat)
                self.box(p, wall_pos + 0.10, z0 + win_h, win_w + 0.18, 0.16, 0.10, frame_mat)
                if shutter_mat:
                    self.box(p - win_w * 0.66, wall_pos + 0.09, z0, win_w * 0.32, 0.08, win_h, shutter_mat)
                    self.box(p + win_w * 0.66, wall_pos + 0.09, z0, win_w * 0.32, 0.08, win_h, shutter_mat)
            elif face == "right": # +X
                self.box(wall_pos + 0.06, p, z0, 0.14, win_w, win_h, glass_mat)
                self.box(wall_pos + 0.11, p, z0 - 0.10, 0.20, win_w + 0.24, 0.12, frame_mat)
                self.box(wall_pos + 0.10, p, z0 + win_h, 0.16, win_w + 0.18, 0.10, frame_mat)
                if shutter_mat:
                    self.box(wall_pos + 0.09, p - win_w * 0.66, z0, 0.08, win_w * 0.32, win_h, shutter_mat)
                    self.box(wall_pos + 0.09, p + win_w * 0.66, z0, 0.08, win_w * 0.32, win_h, shutter_mat)
            elif face == "left":  # -X
                self.box(wall_pos - 0.06, p, z0, 0.14, win_w, win_h, glass_mat)
                self.box(wall_pos - 0.11, p, z0 - 0.10, 0.20, win_w + 0.24, 0.12, frame_mat)
                self.box(wall_pos - 0.10, p, z0 + win_h, 0.16, win_w + 0.18, 0.10, frame_mat)
                if shutter_mat:
                    self.box(wall_pos - 0.09, p - win_w * 0.66, z0, 0.08, win_w * 0.32, win_h, shutter_mat)
                    self.box(wall_pos - 0.09, p + win_w * 0.66, z0, 0.08, win_w * 0.32, win_h, shutter_mat)

    def build_obj(self):
        bmesh.ops.recalc_face_normals(self.bm, faces=self.bm.faces)
        mesh = bpy.data.meshes.new(self.name)
        self.bm.to_mesh(mesh)
        self.bm.free()
        for mat in self.mat_list:
            mesh.materials.append(mat)
        # Box-project clean UVs so any downstream material reads crisply
        uv_layer = mesh.uv_layers.new(name="UVMap")
        for poly in mesh.polygons:
            n = poly.normal
            ax, ay, az = abs(n.x), abs(n.y), abs(n.z)
            for li in poly.loop_indices:
                v = mesh.vertices[mesh.loops[li].vertex_index].co
                if az >= ax and az >= ay:
                    uv_layer.data[li].uv = (v.x * 0.15, v.y * 0.15)
                elif ax >= ay:
                    uv_layer.data[li].uv = (v.y * 0.15, v.z * 0.15)
                else:
                    uv_layer.data[li].uv = (v.x * 0.15, v.z * 0.15)
        obj = bpy.data.objects.new(self.name, mesh)
        bpy.context.collection.objects.link(obj)
        tris = sum(max(0, len(p.vertices) - 2) for p in mesh.polygons)
        return obj, tris


# ---------------------------------------------------------------------------
# 20 Modular Regional Building Recipes (5 Families × 4)
# ---------------------------------------------------------------------------

def mk_euro_canal_gable(b):
    w, d, h = 7.4, 11.6, 10.6
    b.box(0, 0, 0.0, w + 0.2, d + 0.2, 0.7, "stone_base")
    b.box(0, 0, 0.7, w, d, h - 0.7, "brick_red")
    # Stepped Amsterdam front gable
    b.prism_gable(0, 0, h, w + 0.2, d - 0.2, 3.6, "slate_dark", axis="y")
    for idx, (sw, sz) in enumerate([(w + 0.15, 0.7), (w * 0.74, 1.55), (w * 0.48, 2.4), (w * 0.24, 3.2)]):
        b.box(0, -d * 0.5 + 0.18, h + sz * 0.9 - 0.63, sw, 0.42, 0.92, "brick_red")
        if b.detail:
            b.box(0, -d * 0.5 + 0.18, h + sz * 0.9 + 0.27, sw + 0.16, 0.50, 0.14, "stone_light")
    if b.detail:
        b.box(0, -d * 0.5 - 0.55, h + 2.9, 0.24, 1.25, 0.24, "timber_dark")  # hoist beam
        b.box(-2.15, -d * 0.5 - 0.08, 0.7, 1.35, 0.18, 2.55, "timber_dark")  # front door (left bay)
        b.window_row("front", 0.0, w * 0.42, 2, -d * 0.5, 1.4, 1.0, 1.55, frame_mat="plaster_ivory")
        for fl in range(1, 3):
            b.window_row("front", -w * 0.42, w * 0.42, 3, -d * 0.5, 3.9 + fl * 2.35, 1.15, 1.55, frame_mat="plaster_ivory")
            b.window_row("back", -w * 0.38, w * 0.38, 3, d * 0.5, 3.9 + (fl - 1) * 2.35, 1.1, 1.45, frame_mat="plaster_ivory")
            b.window_row("right", -d * 0.32, d * 0.32, 2, w * 0.5, 3.9 + (fl - 1) * 2.35, 0.95, 1.35, frame_mat="plaster_ivory")
            b.window_row("left", -d * 0.32, d * 0.32, 2, -w * 0.5, 3.9 + (fl - 1) * 2.35, 0.95, 1.35, frame_mat="plaster_ivory")


def mk_euro_berlin_corner(b):
    w, d, h = 13.0, 12.6, 11.4
    b.box(0, 0, 0.0, w + 0.3, d + 0.3, 2.8, "stone_base")
    b.box(0, 0, 2.8, w, d, h - 2.8, "plaster_cream")
    b.box(0, 0, h - 0.3, w + 0.45, d + 0.45, 0.36, "stone_light")
    b.roof_hip(0, 0, h + 0.06, w + 0.2, d + 0.2, 2.8, "slate_dark", inset=0.22)
    # Corner bay turret accent
    b.cone(w * 0.44, -d * 0.44, 0.0, 2.0, 2.0, h + 1.1, 8, "plaster_cream")
    b.cone(w * 0.44, -d * 0.44, h + 1.1, 2.2, 0.12, 3.2, 8, "slate_blue")
    if b.detail:
        for fl in range(3):
            z = 3.5 + fl * 2.5
            b.window_row("front", -w * 0.42, w * 0.26, 4, -d * 0.5, z, 1.15, 1.65, frame_mat="stone_light")
            b.window_row("right", -d * 0.28, d * 0.42, 4, w * 0.5, z, 1.15, 1.65, frame_mat="stone_light")
            b.box(-0.9, -d * 0.5 - 0.35, z - 0.08, 3.4, 0.72, 0.14, "stone_light")
            b.box(-0.9, -d * 0.5 - 0.68, z + 0.06, 3.4, 0.08, 0.58, "iron_dark")
        b.box(-2.4, -d * 0.5 - 0.1, 0.0, 2.1, 0.25, 2.5, "timber_dark")


def mk_euro_berlin_block(b):
    w, d, h = 13.8, 10.0, 10.8
    b.box(0, 0, 0.0, w + 0.25, d + 0.25, 2.6, "stone_base")
    b.box(0, 0, 2.6, w, d, h - 2.6, "plaster_warm")
    b.box(0, 0, 2.55, w + 0.36, d + 0.36, 0.22, "stone_light")
    b.box(0, 0, h - 0.25, w + 0.45, d + 0.45, 0.34, "stone_light")
    b.roof_hip(0, 0, h + 0.09, w + 0.15, d + 0.15, 2.6, "slate_dark", inset=0.2)
    if b.detail:
        for fl in range(3):
            z = 3.3 + fl * 2.4
            b.window_row("front", -w * 0.44, w * 0.44, 5, -d * 0.5, z, 1.1, 1.55, frame_mat="stone_light")
            b.window_row("back", -w * 0.44, w * 0.44, 5, d * 0.5, z, 1.1, 1.55, frame_mat="stone_light")
        for dx in [-3.4, 3.4]:
            b.box(dx, -d * 0.22, h + 0.9, 1.45, 1.8, 1.25, "stone_light")
            b.prism_gable(dx, -d * 0.22, h + 2.15, 1.6, 1.9, 0.65, "slate_dark", axis="y")
        b.box(0.0, -d * 0.5 - 0.1, 0.0, 2.4, 0.26, 2.4, "timber_dark")


def mk_euro_harbor_warehouse(b):
    w, d, h = 11.4, 14.2, 11.8
    b.box(0, 0, 0.0, w + 0.3, d + 0.3, 1.2, "stone_base")
    b.box(0, 0, 1.2, w, d, h - 1.2, "brick_dark")
    b.prism_gable(0, 0, h, w + 0.5, d + 0.6, 4.2, "tile_brown", axis="y")
    b.box(0, -d * 0.5 + 0.2, h, w * 0.72, 0.5, 2.2, "brick_dark")
    if b.detail:
        for fl in range(4):
            z = 1.8 + fl * 2.35
            b.box(0, -d * 0.5 - 0.09, z, 1.8, 0.18, 1.75, "timber_dark")
            b.window_row("front", -w * 0.42, -1.6, 2, -d * 0.5, z + 0.25, 0.95, 1.25, frame_mat="stone_light")
            b.window_row("front", 1.6, w * 0.42, 2, -d * 0.5, z + 0.25, 0.95, 1.25, frame_mat="stone_light")
        b.box(0, -d * 0.5 - 0.9, h + 2.6, 0.28, 1.7, 0.28, "timber_dark")
        b.box(-3.6, 1.8, h + 2.2, 1.1, 1.1, 2.6, "brick_red")


def mk_fachwerk_townhouse(b):
    w, d, h1, h2 = 8.4, 10.2, 3.0, 6.2
    b.box(0, 0, 0.0, w + 0.2, d + 0.2, 0.65, "stone_base")
    b.box(0, 0, 0.65, w, d, h1 - 0.65, "stone_light")
    b.box(0, 0, h1, w + 0.7, d + 0.5, h2, "plaster_cream")  # overhanging upper story
    b.prism_gable(0, 0, h1 + h2, w + 1.3, d + 1.0, 4.0, "tile_terra", axis="y")
    if b.detail:
        # Timber half-timber beams (Fachwerk)
        for z in [h1 + 0.1, h1 + 3.0, h1 + h2 - 0.12]:
            b.box(0, -d * 0.5 - 0.28, z, w + 0.76, 0.16, 0.22, "timber_dark")
        for x in [-w * 0.44, -w * 0.15, w * 0.15, w * 0.44]:
            b.box(x, -d * 0.5 - 0.28, h1, 0.20, 0.16, h2, "timber_dark")
        # True X-Z diagonal braces in outer corner spandrel bands (clear of windows & shutters)
        b.box(-3.68, -d * 0.5 - 0.29, h1 + 0.18, 0.14, 0.14, 0.72, "timber_dark", rot_y=0.45)
        b.box(3.68, -d * 0.5 - 0.29, h1 + 0.18, 0.14, 0.14, 0.72, "timber_dark", rot_y=-0.45)
        b.box(-3.68, -d * 0.5 - 0.29, h1 + 3.12, 0.14, 0.14, 0.68, "timber_dark", rot_y=-0.45)
        b.box(3.68, -d * 0.5 - 0.29, h1 + 3.12, 0.14, 0.14, 0.68, "timber_dark", rot_y=0.45)
        b.window_row("front", -w * 0.4, w * 0.4, 3, -d * 0.5 - 0.25, h1 + 0.9, 1.0, 1.25, frame_mat="timber_dark", shutter_mat="shutter_green")
        b.window_row("front", -w * 0.4, w * 0.4, 3, -d * 0.5 - 0.25, h1 + 3.85, 1.0, 1.25, frame_mat="timber_dark", shutter_mat="shutter_green")
        for s_face, s_pos in [("right", w * 0.5 + 0.35), ("left", -w * 0.5 - 0.35)]:
            b.window_row(s_face, -d * 0.36, d * 0.36, 2, s_pos, h1 + 0.9, 1.0, 1.2, frame_mat="timber_dark")
            b.window_row(s_face, -d * 0.36, d * 0.36, 2, s_pos, h1 + 3.85, 1.0, 1.2, frame_mat="timber_dark")
            for sz in [h1 + 0.1, h1 + 3.0, h1 + h2 - 0.12]:
                b.box(s_pos, 0, sz, 0.14, d + 0.55, 0.2, "timber_dark")
            for sy in [-d * 0.42, 0.0, d * 0.42]:
                b.box(s_pos, sy, h1, 0.14, 0.2, h2, "timber_dark")
        b.box(0, -d * 0.5 - 0.08, 0.65, 1.4, 0.18, 2.1, "timber_dark")
        b.box(2.5, 1.5, h1 + h2 + 1.6, 0.9, 0.9, 2.6, "stone_base")


def mk_fachwerk_corner_tavern(b):
    w, d, h1, h2 = 11.2, 10.6, 3.2, 5.8
    b.box(0, 0, 0.0, w + 0.3, d + 0.3, 0.7, "stone_base")
    b.box(0, 0, 0.7, w, d, h1 - 0.7, "stone_light")
    b.box(0, 0, h1, w + 0.8, d + 0.8, h2, "plaster_warm")
    b.roof_hip(0, 0, h1 + h2, w + 1.4, d + 1.4, 3.8, "slate_dark", inset=0.25)
    if b.detail:
        for x in [-w * 0.46, 0.0, w * 0.46]:
            b.box(x, -d * 0.5 - 0.42, h1, 0.24, 0.16, h2, "timber_dark")
        for z in [h1 + 0.1, h1 + 2.8, h1 + h2 - 0.1]:
            b.box(0, -d * 0.5 - 0.42, z, w + 0.86, 0.18, 0.24, "timber_dark")
        b.window_row("front", -w * 0.4, w * 0.4, 4, -d * 0.5 - 0.4, h1 + 0.8, 1.05, 1.25, glass_mat="shoji_glow", frame_mat="timber_dark")
        b.window_row("right", -d * 0.38, d * 0.38, 3, w * 0.5 + 0.4, h1 + 0.8, 1.05, 1.25, glass_mat="shoji_glow", frame_mat="timber_dark")
        b.box(w * 0.5 + 0.7, -d * 0.5 + 1.0, 3.8, 1.2, 0.12, 0.85, "iron_dark")  # tavern sign
        b.box(-2.8, 2.0, h1 + h2 + 1.4, 1.15, 1.15, 3.0, "stone_base")


def mk_alpine_gable_chalet(b):
    w, d, h1, h2 = 10.6, 12.0, 2.9, 4.4
    b.box(0, 0, 0.0, w + 0.3, d + 0.3, h1, "stone_base")
    b.box(0, 0, h1, w, d, h2, "timber_warm")
    b.prism_gable(0, 0, h1 + h2, w + 2.4, d + 1.8, 3.4, "tile_brown", axis="y")
    if b.detail:
        b.box(0, -d * 0.5 - 0.65, h1 + 0.15, w + 0.4, 1.3, 0.2, "timber_dark")  # balcony deck
        b.box(0, -d * 0.5 - 1.22, h1 + 0.35, w + 0.4, 0.14, 0.88, "timber_warm")  # railing
        b.window_row("front", -w * 0.36, w * 0.36, 3, -d * 0.5, h1 + 1.2, 1.2, 1.35, frame_mat="timber_dark", shutter_mat="shutter_green")
        b.box(0, -d * 0.5 - 0.1, 0.0, 1.6, 0.22, 2.2, "timber_dark")
        b.box(2.4, 1.2, h1 + h2 + 1.2, 1.05, 1.05, 2.8, "stone_base")


def mk_nordic_timber_hall(b):
    w, d, h = 9.2, 14.4, 5.2
    b.box(0, 0, 0.0, w + 0.3, d + 0.3, 0.85, "stone_base")
    b.box(0, 0, 0.85, w, d, h - 0.85, "timber_dark")
    b.prism_gable(0, 0, h, w + 1.6, d + 1.2, 4.6, "turf_roof", axis="y")
    b.box(0, -d * 0.5 - 0.9, 0.0, 4.2, 1.8, 0.42, "stone_base")  # stone entry step
    b.box(0, -d * 0.5 - 0.9, 3.2, 4.4, 1.85, 0.22, "timber_warm")  # open porch canopy
    b.prism_gable(0, -d * 0.5 - 0.9, 3.42, 4.8, 2.1, 1.55, "slate_dark", axis="y")
    for sx in [-1.8, 1.8]:
        b.box(sx, -d * 0.5 - 1.55, 0.42, 0.30, 0.30, 2.78, "timber_dark")  # open porch posts
    if b.detail:
        b.box(0, -d * 0.5 - 0.10, 0.85, 1.8, 0.20, 2.25, "timber_warm")  # front door
        b.window_row("right", -d * 0.38, d * 0.38, 4, w * 0.5, 2.0, 0.95, 1.25, glass_mat="shoji_glow", frame_mat="timber_warm")
        b.window_row("left", -d * 0.38, d * 0.38, 4, -w * 0.5, 2.0, 0.95, 1.25, glass_mat="shoji_glow", frame_mat="timber_warm")
        b.box(0, 0, h + 2.6, 1.2, 1.2, 2.4, "stone_base")


def mk_med_terracotta_villa(b):
    w, d, h = 11.4, 10.6, 7.6
    b.box(0, 0, 0.0, w + 0.25, d + 0.25, 0.7, "stone_light")
    b.box(0, 0, 0.7, w, d, h - 0.7, "plaster_cream")
    b.roof_hip(0, 0, h, w + 1.1, d + 1.1, 2.5, "tile_terra", inset=0.28)
    # Recessed lower wing
    b.box(w * 0.32, -d * 0.38, 0.0, 4.6, 3.8, 4.0, "plaster_warm")
    b.roof_hip(w * 0.32, -d * 0.38, 4.0, 5.2, 4.3, 1.4, "tile_terra", inset=0.2)
    if b.detail:
        for fl in range(2):
            b.window_row("front", -w * 0.42, 0.8, 3, -d * 0.5, 1.6 + fl * 3.0, 1.15, 1.65, frame_mat="stone_light", shutter_mat="shutter_green")
            b.window_row("back", -w * 0.4, w * 0.4, 4, d * 0.5, 1.6 + fl * 3.0, 1.1, 1.5, frame_mat="stone_light", shutter_mat="shutter_green")
        b.box(-2.4, 1.8, h + 1.1, 0.9, 0.9, 2.1, "plaster_warm")


def mk_med_colonnade_corner(b):
    w, d, h = 12.2, 11.8, 9.6
    b.box(0, 0, 0.0, w + 0.3, d + 0.3, 0.5, "stone_light")
    # Recessed ground arcade
    b.box(0, 0, 0.5, w - 1.6, d - 1.6, 3.0, "plaster_warm")
    for px in [-w * 0.46, -w * 0.16, w * 0.16, w * 0.46]:
        b.box(px, -d * 0.46, 0.5, 0.72, 0.72, 3.0, "stone_light")
    for py in [-d * 0.16, d * 0.16, d * 0.46]:
        b.box(w * 0.46, py, 0.5, 0.72, 0.72, 3.0, "stone_light")
    b.box(0, 0, 3.5, w, d, h - 3.5, "plaster_ochre")
    b.roof_hip(0, 0, h, w + 1.0, d + 1.0, 2.7, "tile_terra", inset=0.25)
    if b.detail:
        for fl in range(2):
            b.window_row("front", -w * 0.4, w * 0.4, 4, -d * 0.5, 4.2 + fl * 2.55, 1.1, 1.55, frame_mat="plaster_ivory", shutter_mat="awning_teal")
            b.window_row("right", -d * 0.4, d * 0.4, 4, w * 0.5, 4.2 + fl * 2.55, 1.1, 1.55, frame_mat="plaster_ivory", shutter_mat="awning_teal")


def mk_elven_spire_house(b):
    w, d, h = 8.4, 9.6, 11.2
    b.box(0, 0, 0.0, w + 0.3, d + 0.3, 0.9, "stone_light")
    b.box(0, 0, 0.9, w, d, h - 0.9, "plaster_ivory")
    b.prism_gable(0, 0, h, w + 0.8, d + 0.8, 4.2, "elven_roof", axis="y")
    # Graceful corner turret spire (slightly proud of main eave so zero clipping)
    b.cone(w * 0.48, -d * 0.44, 0.0, 1.85, 1.72, h + 1.8, 10, "plaster_ivory")
    b.cone(w * 0.48, -d * 0.44, h + 1.8, 2.05, 0.06, 5.2, 10, "elven_roof")
    if b.detail:
        for fl in range(3):
            b.window_row("front", -w * 0.38, w * 0.14, 2, -d * 0.5, 1.8 + fl * 2.95, 0.85, 2.05, glass_mat="glass_dark", frame_mat="stone_light")
            b.window_row("back", -w * 0.35, w * 0.35, 3, d * 0.5, 1.8 + fl * 2.95, 0.85, 2.05, frame_mat="stone_light")
            b.window_row("right", -d * 0.18, d * 0.38, 2, w * 0.5, 1.8 + fl * 2.95, 0.85, 2.05, frame_mat="stone_light")
            b.window_row("left", -d * 0.35, d * 0.35, 2, -w * 0.5, 1.8 + fl * 2.95, 0.85, 2.05, frame_mat="stone_light")


def mk_elven_garden_villa(b):
    w, d, h = 12.6, 9.8, 7.8
    b.box(0, 0, 0.0, w + 0.35, d + 0.35, 0.65, "stone_light")
    b.box(0, 0, 0.65, w, d, h - 0.65, "plaster_ivory")
    b.roof_hip(0, 0, h, w + 1.2, d + 1.2, 3.0, "elven_roof", inset=0.3)
    # Slender colonnade porch
    b.box(0, -d * 0.5 - 1.1, 0.0, w * 0.72, 2.2, 0.45, "stone_light")
    b.box(0, -d * 0.5 - 1.1, 3.4, w * 0.74, 2.3, 0.35, "stone_light")
    if b.detail:
        for px in [-w * 0.32, -w * 0.11, w * 0.11, w * 0.32]:
            b.cone(px, -d * 0.5 - 1.8, 0.45, 0.24, 0.22, 3.0, 8, "plaster_ivory")
        b.window_row("front", -w * 0.38, w * 0.38, 4, -d * 0.5, 4.2, 0.95, 2.0, frame_mat="stone_light")
        b.window_row("back", -w * 0.38, w * 0.38, 4, d * 0.5, 1.8, 0.95, 2.0, frame_mat="stone_light")


def mk_desert_courtyard_house(b):
    w, d, h = 13.0, 12.4, 5.4
    b.box(0, 0, 0.0, w, d, 0.6, "adobe_clay")
    if not b.detail:
        # Simplified 2-box massing for low-poly LOD1
        b.box(0, 0, 0.6, w, d, h + 0.65, "adobe_sand")
        b.box(0, d * 0.5 - 1.6, h + 1.25, w, 3.2, h * 0.18 + 0.25, "adobe_clay")
        return
    # 4 wings framing recessed courtyard
    wt = 3.2
    b.box(0, -d * 0.5 + wt * 0.5, 0.6, w, wt, h, "adobe_sand")
    b.box(0, d * 0.5 - wt * 0.5, 0.6, w, wt, h * 1.18, "adobe_sand")
    b.box(-w * 0.5 + wt * 0.5, 0, 0.6, wt, d - wt * 2, h, "adobe_sand")
    b.box(w * 0.5 - wt * 0.5, 0, 0.6, wt, d - wt * 2, h, "adobe_clay")
    # Non-overlapping parapet edges (side parapets trimmed inside front/back corners)
    b.box(0, -d * 0.5 + 0.25, h + 0.6, w, 0.5, 0.75, "adobe_sand")
    b.box(0, d * 0.5 - 0.25, h * 1.18 + 0.6, w, 0.5, 0.85, "adobe_sand")
    b.box(-w * 0.5 + 0.25, 0, h + 0.6, 0.5, d - 1.0, 0.75, "adobe_sand")
    b.box(w * 0.5 - 0.25, 0, h + 0.6, 0.5, d - 1.0, 0.75, "adobe_clay")
    b.box(-2.0, -d * 0.5 - 0.08, 0.6, 1.8, 0.16, 2.4, "timber_dark")
    b.window_row("front", 0.5, w * 0.42, 3, -d * 0.5, 3.2, 0.8, 1.1, frame_mat="adobe_clay")
    # Desert roof timber beam ends
    for x in [-4.5, -2.5, -0.5, 1.5, 3.5, 4.5]:
        b.box(x, -d * 0.5 - 0.22, h + 0.1, 0.18, 0.48, 0.18, "timber_dark")


def mk_desert_windtower_row(b):
    w, d, h = 10.6, 11.4, 7.2
    b.box(0, 0, 0.0, w, d, 0.7, "adobe_clay")
    b.box(0, 0, 0.7, w, d, h - 0.7, "plaster_ochre")
    # Twin badgir windcatcher towers
    for tx in [-2.6, 2.8]:
        b.box(tx, 1.4, h, 2.4, 2.4, 4.6, "adobe_sand")
        b.box(tx, 1.4, h + 4.6, 2.65, 2.65, 0.35, "adobe_clay")
        if b.detail:
            b.box(tx, 0.15, h + 1.4, 0.6, 0.18, 2.6, "timber_dark")
            b.box(tx + 0.8, 0.15, h + 1.4, 0.45, 0.18, 2.6, "timber_dark")
    if b.detail:
        for fl in range(2):
            b.window_row("front", -w * 0.4, w * 0.4, 4, -d * 0.5, 1.6 + fl * 2.8, 0.85, 1.25, frame_mat="adobe_clay")
        b.box(0, -d * 0.5 - 1.1, 3.0, w * 0.78, 2.2, 0.18, "awning_teal")
        for px in [-w * 0.36, w * 0.36]:
            b.box(px, -d * 0.5 - 1.95, 0.0, 0.22, 0.22, 3.0, "timber_dark")


def mk_desert_bazaar_hall(b):
    w, d, h = 15.0, 11.2, 5.2
    # Extended front plinth apron grounds all 6 market awning posts
    b.box(0, -1.1, 0.0, w + 0.4, d + 2.6, 0.55, "adobe_clay")
    b.box(0, 0, 0.55, w, d - 1.2, h, "adobe_sand")
    if b.detail:
        # Triple stepped mudbrick domes
        for dx in [-4.5, 0.0, 4.5]:
            b.dome(dx, 0.2, h + 0.55, 2.4 if dx == 0 else 1.85, 2.6 if dx == 0 else 1.9, 12, "plaster_ochre")
    else:
        b.dome(0.0, 0.2, h + 0.55, 2.5, 2.6, 6, "plaster_ochre")
    # Fabric market awnings
    for ax, mat in [(-4.6, "awning_rust"), (0.0, "awning_teal"), (4.6, "awning_rust")]:
        b.box(ax, -d * 0.5 - 0.55, 2.5, 3.8, 2.4, 0.18, mat)
        if b.detail:
            b.box(ax - 1.7, -d * 0.5 - 1.6, 0.55, 0.22, 0.22, 1.98, "timber_dark")
            b.box(ax + 1.7, -d * 0.5 - 1.6, 0.55, 0.22, 0.22, 1.98, "timber_dark")
            b.box(ax, -d * 0.5 + 0.52, 0.55, 2.1, 0.22, 2.25, "timber_dark")  # recessed bazaar doorway


def mk_colonial_balcony_house(b):
    w, d, h = 11.6, 10.0, 8.2
    # Extended plinth grounds front veranda columns cleanly
    b.box(0, -0.95, 0.0, w + 0.4, d + 2.2, 0.65, "stone_base")
    b.box(0, 0, 0.65, w, d, h - 0.65, "plaster_ochre")
    b.roof_hip(0, 0, h, w + 1.2, d + 1.6, 2.7, "tile_terra", inset=0.25)
    # Full front timber veranda balcony + porch roof connecting wall to columns
    b.box(0, -d * 0.5 - 0.9, 3.8, w + 0.4, 1.8, 0.22, "timber_dark")
    b.box(0, -d * 0.5 - 1.7, 4.02, w + 0.4, 0.14, 0.85, "timber_warm")
    b.box(0, -d * 0.5 - 0.92, 7.95, w + 0.5, 2.05, 0.28, "tile_terra")
    for px in [-w * 0.46, -w * 0.15, w * 0.15, w * 0.46]:
        b.box(px, -d * 0.5 - 1.6, 0.65, 0.24, 0.24, 7.35, "timber_dark")
    if b.detail:
        b.window_row("front", -w * 0.4, w * 0.4, 4, -d * 0.5, 4.4, 1.1, 1.75, frame_mat="plaster_ivory", shutter_mat="awning_teal")
        b.window_row("front", -w * 0.4, w * 0.4, 3, -d * 0.5, 1.3, 1.1, 1.8, frame_mat="plaster_ivory", shutter_mat="awning_rust")


def mk_jp_machiya_row(b):
    w, d, h = 7.4, 12.6, 6.6
    b.box(0, 0, 0.0, w + 0.2, d + 0.2, 0.5, "stone_base")
    b.box(0, 0, 0.5, w, d, h - 0.5, "timber_cedar")
    # Classic kirizuma overhanging tiled gable + ground-floor awning eave
    b.prism_gable(0, 0, h, w + 1.4, d + 1.2, 2.6, "slate_dark", axis="x")
    b.box(0, -d * 0.5 - 0.85, 3.1, w + 0.6, 1.7, 0.24, "slate_dark")
    b.prism_gable(0, 0, h - 0.05, w - 0.2, d - 0.2, 2.4, "plaster_ivory", axis="x")
    if b.detail:
        b.window_row("front", -w * 0.42, w * 0.42, 3, -d * 0.5, 0.9, 1.6, 1.9, glass_mat="shoji_glow", frame_mat="timber_cedar")
        b.window_row("front", -w * 0.42, w * 0.42, 3, -d * 0.5, 4.0, 1.4, 1.5, glass_mat="glass_dark", frame_mat="timber_cedar")


def mk_jp_machiya_corner(b):
    w, d, h = 10.6, 10.6, 7.2
    b.box(0, 0, 0.0, w + 0.25, d + 0.25, 0.55, "stone_base")
    b.box(0, 0, 0.55, w, d, 3.3, "timber_cedar")
    b.box(0, 0, 3.85, w - 0.4, d - 0.4, h - 3.85, "plaster_ivory")
    # Lower wrap-around tiled eave + upper hipped roof
    b.roof_hip(0, 0, 3.6, w + 1.6, d + 1.6, 1.2, "slate_dark", inset=0.15)
    b.roof_hip(0, 0, h, w + 1.4, d + 1.4, 2.9, "slate_dark", inset=0.25)
    if b.detail:
        b.window_row("front", -w * 0.4, w * 0.4, 3, -d * 0.5, 1.0, 1.75, 2.0, glass_mat="shoji_glow", frame_mat="timber_cedar")
        b.window_row("right", -d * 0.4, d * 0.4, 3, w * 0.5, 1.0, 1.75, 2.0, glass_mat="shoji_glow", frame_mat="timber_cedar")
        b.window_row("front", -w * 0.36, w * 0.36, 3, -d * 0.5 + 0.2, 4.9, 1.35, 1.35, glass_mat="glass_dark", frame_mat="timber_cedar")
        b.window_row("right", -d * 0.36, d * 0.36, 3, w * 0.5 - 0.2, 4.9, 1.35, 1.35, glass_mat="glass_dark", frame_mat="timber_cedar")
        # Corner lantern mounted with iron wall bracket & vertical hanger into eave
        lx, ly = w * 0.5 + 0.42, -d * 0.5 - 0.42
        b.box(w * 0.5 + 0.20, -d * 0.5 - 0.20, 3.30, 0.66, 0.10, 0.10, "iron_dark", rot_z=-math.pi * 0.25)
        b.box(lx, ly, 3.25, 0.08, 0.08, 0.45, "iron_dark")
        b.cone(lx, ly, 2.45, 0.35, 0.25, 0.80, 8, "shoji_glow")


def mk_steppe_izba_block(b):
    # Calibrated to 03-shulkrag.jpg: warm brown log/timber izbas, brick chimney & trim
    w, d, h = 9.8, 11.4, 6.2
    b.box(0, 0, 0.0, w + 0.3, d + 0.3, 0.95, "brick_red")
    b.box(0, 0, 0.95, w, d, h - 0.95, "timber_warm")
    b.prism_gable(0, 0, h, w + 1.4, d + 1.2, 3.6, "tile_brown", axis="y")
    b.box(2.2, 1.6, h + 1.4, 1.2, 1.2, 3.0, "brick_red")  # Russian stove chimney
    if b.detail:
        # Horizontal front log-trim courses placed strictly below & above glowing windows (2.1..3.55)
        for z in [1.2, 1.65, 3.85, 5.05]:
            b.box(0, -d * 0.5 - 0.14, z, w + 0.55, 0.26, 0.28, "timber_dark")
        b.window_row("front", -w * 0.38, w * 0.38, 3, -d * 0.5, 2.1, 1.15, 1.45, glass_mat="shoji_glow", frame_mat="plaster_ivory", shutter_mat="awning_teal")
        b.window_row("right", -d * 0.36, d * 0.36, 3, w * 0.5, 2.1, 1.15, 1.45, frame_mat="plaster_ivory", shutter_mat="awning_rust")
        b.box(0, -d * 0.5 - 0.9, 0.0, 3.4, 1.8, 0.65, "stone_base")


def mk_ork_basalt_longhouse(b):
    # Calibrated to 19-biton-axa.jpg: dark volcanic basalt, iron ribs, spiked ridge, ember slit
    w, d, h = 10.6, 13.8, 6.4
    b.box(0, 0, 0.0, w + 0.8, d + 0.8, 1.25, "basalt_dark")
    b.box(0, 0, 1.25, w, d, h - 1.25, "basalt_mid")
    b.prism_gable(0, 0, h, w + 1.2, d + 0.9, 4.4, "basalt_dark", axis="y")
    if b.detail:
        # Heavy basalt buttresses & iron ridge spikes
        for sy in [-d * 0.42, 0.0, d * 0.42]:
            b.box(-w * 0.5 - 0.45, sy, 0.0, 1.0, 1.2, h * 0.85, "basalt_dark")
            b.box(w * 0.5 + 0.45, sy, 0.0, 1.0, 1.2, h * 0.85, "basalt_dark")
            b.cone(0.0, sy, h + 4.3, 0.34, 0.04, 1.8, 6, "iron_dark")
        b.box(0, 0, h + 4.2, 0.38, d + 0.8, 0.45, "iron_dark")  # iron ridge beam
        b.box(0, -d * 0.5 - 0.14, 0.8, 2.2, 0.28, 3.0, "iron_dark")  # armored gate
        # Subtle glowing foundry/hearth slit
        b.box(-2.8, -d * 0.5 - 0.12, 2.8, 0.85, 0.18, 1.4, "ember_glow")
        b.box(2.8, -d * 0.5 - 0.12, 2.8, 0.85, 0.18, 1.4, "ember_glow")
        b.box(0, 2.6, h + 2.4, 1.5, 1.5, 3.4, "basalt_dark")  # smoke stack


RECIPES = [
    ("rk-euro-canal-gable", mk_euro_canal_gable),
    ("rk-euro-berlin-corner", mk_euro_berlin_corner),
    ("rk-euro-berlin-block", mk_euro_berlin_block),
    ("rk-euro-harbor-warehouse", mk_euro_harbor_warehouse),
    ("rk-fachwerk-townhouse", mk_fachwerk_townhouse),
    ("rk-fachwerk-corner-tavern", mk_fachwerk_corner_tavern),
    ("rk-alpine-gable-chalet", mk_alpine_gable_chalet),
    ("rk-nordic-timber-hall", mk_nordic_timber_hall),
    ("rk-med-terracotta-villa", mk_med_terracotta_villa),
    ("rk-med-colonnade-corner", mk_med_colonnade_corner),
    ("rk-elven-spire-house", mk_elven_spire_house),
    ("rk-elven-garden-villa", mk_elven_garden_villa),
    ("rk-desert-courtyard-house", mk_desert_courtyard_house),
    ("rk-desert-windtower-row", mk_desert_windtower_row),
    ("rk-desert-bazaar-hall", mk_desert_bazaar_hall),
    ("rk-colonial-balcony-house", mk_colonial_balcony_house),
    ("rk-jp-machiya-row", mk_jp_machiya_row),
    ("rk-jp-machiya-corner", mk_jp_machiya_corner),
    ("rk-steppe-izba-block", mk_steppe_izba_block),
    ("rk-ork-basalt-longhouse", mk_ork_basalt_longhouse),
]


def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def setup_studio_render(scene):
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.samples = 12
    scene.cycles.use_denoising = False
    scene.render.resolution_x = 192
    scene.render.resolution_y = 192
    scene.render.image_settings.file_format = "PNG"
    scene.view_settings.view_transform = "AgX"

    world = bpy.data.worlds.new("Studio")
    scene.world = world
    if world.node_tree is None:
        world.use_nodes = True
    nt = world.node_tree
    nt.nodes.clear()
    bg = nt.nodes.new("ShaderNodeBackground")
    bg.inputs["Color"].default_value = hex_to_linear("#0a0e17")
    bg.inputs["Strength"].default_value = 0.85
    out = nt.nodes.new("ShaderNodeOutputWorld")
    nt.links.new(bg.outputs["Background"], out.inputs["Surface"])

    def add_sun(name, rot, energy, color):
        ld = bpy.data.lights.new(name=name, type="SUN")
        ld.energy = energy
        ld.color = hex_to_linear(color)[:3]
        lo = bpy.data.objects.new(name, ld)
        lo.rotation_euler = rot
        scene.collection.objects.link(lo)

    add_sun("Key", (math.radians(52), 0, math.radians(-38)), 4.2, "#fff2dc")
    add_sun("Fill", (math.radians(60), 0, math.radians(130)), 1.4, "#bfd7ec")
    add_sun("Rim", (math.radians(40), 0, math.radians(200)), 1.1, "#dba038")

    cam_d = bpy.data.cameras.new("Cam")
    cam_d.type = "PERSP"
    cam_d.lens = 48
    cam_o = bpy.data.objects.new("Cam", cam_d)
    scene.collection.objects.link(cam_o)
    scene.camera = cam_o
    return cam_o


def frame_camera(cam_o, obj):
    pts = [obj.matrix_world @ Vector(c) for c in obj.bound_box]
    min_v = Vector((min(p.x for p in pts), min(p.y for p in pts), min(p.z for p in pts)))
    max_v = Vector((max(p.x for p in pts), max(p.y for p in pts), max(p.z for p in pts)))
    center = (min_v + max_v) * 0.5
    size = max_v - min_v
    radius = max(size.x, size.y, size.z) * 0.58
    dist = radius * 3.45
    dir_vec = Vector((0.72, -0.82, 0.56)).normalized()
    cam_o.location = center + dir_vec * dist
    direction = center - cam_o.location
    cam_o.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()


def main():
    out_dir, skip_thumbs = parse_args()
    game_dir = os.path.join(out_dir, "game")
    lod1_dir = os.path.join(out_dir, "lod1")
    thumbs_dir = os.path.join(out_dir, "thumbs")
    os.makedirs(game_dir, exist_ok=True)
    os.makedirs(lod1_dir, exist_ok=True)
    os.makedirs(thumbs_dir, exist_ok=True)

    manifest = []
    for asset_id, recipe in RECIPES:
        # 1) Game LOD
        clear_scene()
        mats = make_materials()
        b_game = Builder(mats, asset_id, detail=True)
        recipe(b_game)
        obj, game_tris = b_game.build_obj()
        game_path = os.path.join(game_dir, f"{asset_id}.glb")
        bpy.ops.export_scene.gltf(
            filepath=game_path,
            export_format="GLB",
            use_selection=False,
            export_yup=True,
            export_apply=True,
            export_texcoords=True,
            export_normals=True,
            export_materials="EXPORT",
        )
        # Studio thumbnail while game mesh is loaded
        if not skip_thumbs:
            cam_o = setup_studio_render(bpy.context.scene)
            frame_camera(cam_o, obj)
            bpy.context.scene.render.filepath = os.path.join(thumbs_dir, f"{asset_id}.png")
            bpy.ops.render.render(write_still=True)

        # 2) LOD1 simplified silhouette
        clear_scene()
        mats_l = make_materials()
        b_lod = Builder(mats_l, f"{asset_id}-lod1", detail=False)
        recipe(b_lod)
        _, lod1_tris = b_lod.build_obj()
        lod1_path = os.path.join(lod1_dir, f"{asset_id}.glb")
        bpy.ops.export_scene.gltf(
            filepath=lod1_path,
            export_format="GLB",
            use_selection=False,
            export_yup=True,
            export_apply=True,
            export_texcoords=True,
            export_normals=True,
            export_materials="EXPORT",
        )
        manifest.append({
            "id": asset_id,
            "gameTris": game_tris,
            "lod1Tris": lod1_tris,
            "gameBytes": os.path.getsize(game_path),
            "lod1Bytes": os.path.getsize(lod1_path),
        })
        print(f"[regional-kit] {asset_id}: game={game_tris} tris ({os.path.getsize(game_path)} B), lod1={lod1_tris} tris ({os.path.getsize(lod1_path)} B)")

    with open(os.path.join(out_dir, "manifest.json"), "w", encoding="utf-8") as f:
        json.dump({"version": 1, "license": "CC0-1.0", "assets": manifest}, f, indent=2)
        f.write("\n")
    print(f"[regional-kit] DONE: {len(manifest)} modules generated in {out_dir}")


if __name__ == "__main__":
    main()

