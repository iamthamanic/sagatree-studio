"""Transfer driver shape displacements to named, aligned, static GLB surfaces."""
import argparse
import json
from pathlib import Path
import sys

import bpy
import numpy as np
from mathutils import Matrix
from mathutils.bvhtree import BVHTree


def load_glb(path):
    existing = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=str(path), merge_vertices=False)
    return [obj for obj in bpy.data.objects if obj not in existing]


def surface(objects, name):
    hits = [o for o in objects if o.type == 'MESH' and o.name == name]
    if len(hits) != 1:
        raise ValueError(f'Expected a single {name} surface')
    return hits[0]


def coordinates(points):
    out = np.empty(3 * len(points), dtype=np.float32)
    points.foreach_get('co', out)
    return out.reshape(-1, 3).astype(float)


def bind(driver, target, limit):
    block = driver.data.shape_keys
    if not block or not block.use_relative or target.data.shape_keys:
        raise ValueError('Expected relative driver keys and a static reference surface')
    if target.find_armature() or driver.find_armature() or target.data.users != 1:
        raise ValueError('Apply armatures and make the target mesh single-user first')
    transform = np.asarray(target.matrix_world.inverted() @ driver.matrix_world)
    rotation = transform[:3, :3].T
    world = np.asarray(target.matrix_world)[:3, :3].T
    base = coordinates(block.reference_key.data)
    mapped = base @ rotation + transform[:3, 3]
    target_base = coordinates(target.data.vertices)
    driver.data.calc_loop_triangles()
    faces = np.array([tuple(f.vertices) for f in driver.data.loop_triangles])
    tree = BVHTree.FromPolygons(mapped @ world, faces, all_triangles=True)
    hits = [tree.find_nearest(v) for v in target_base @ world]
    if any(hit[0] is None for hit in hits):
        raise ValueError('Driver surface is empty')
    distances = np.array([hit[3] for hit in hits]) * 1000
    if not np.all(np.isfinite(distances)) or distances.max() > limit:
        raise ValueError(f'{target.name} exceeds {limit} mm, max {distances.max():.3f} mm')
    indices = faces[[hit[2] for hit in hits]]
    a, b, c = np.moveaxis((mapped @ world)[indices], 1, 0)
    u, v = b - a, c - a
    d = np.array([tuple(hit[0]) for hit in hits]) - a
    n = np.cross(u, v)
    denom = np.sum(n * n, axis=1)
    if np.any(denom < 1e-24):
        raise ValueError('Degenerate binding triangle')
    beta = np.sum(np.cross(d, v) * n, axis=1) / denom
    gamma = np.sum(np.cross(u, d) * n, axis=1) / denom
    weights = np.stack((1 - beta - gamma, beta, gamma), axis=1)
    if not np.isfinite(weights).all() or weights.min() < -0.005:
        raise ValueError('Invalid barycentric binding')
    weights = np.clip(weights, 0, 1)
    weights /= weights.sum(axis=1, keepdims=True)
    basis = target.shape_key_add(name='Basis', from_mix=False)
    for key in block.key_blocks:
        if key == block.reference_key:
            continue
        if key.relative_key != block.reference_key or key.vertex_group:
            raise ValueError(f'Unsupported relative or masked key {key.name}')
        diff = (coordinates(key.data) - base) @ rotation
        moved = target_base + np.einsum('ij,ijk->ik', weights, diff[indices])
        if not np.isfinite(moved).all():
            raise ValueError(f'Non-finite pose {key.name}')
        dest = target.shape_key_add(name=key.name, from_mix=False)
        dest.data.foreach_set('co', moved.astype(np.float32).ravel())
        dest.value = 0
    if not np.array_equal(coordinates(basis.data), target_base):
        raise ValueError('Neutral reference moved')
    return dict(vertices=len(target_base), keys=len(block.key_blocks) - 1,
                maxDistanceMm=float(distances.max()), p95DistanceMm=float(np.percentile(distances, 95)))


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--driver', type=Path, required=True)
    parser.add_argument('--reference', type=Path, required=True)
    parser.add_argument('--output', type=Path, required=True)
    parser.add_argument('--align', type=Path)
    parser.add_argument('--pair', action='append', required=True, help='driver-name=reference-name')
    parser.add_argument('--max-mm', type=float, default=8.)
    args = parser.parse_args(sys.argv[sys.argv.index('--') + 1:])
    if args.output.exists() or args.output.suffix != '.glb' or not 0 < args.max_mm <= 25:
        raise ValueError('Use a new .glb path and a distance in (0,25] mm')
    if bpy.data.filepath or not bpy.app.background:
        raise RuntimeError('Run in an empty Blender background process')
    bpy.ops.wm.read_factory_settings(use_empty=True)
    driver = load_glb(args.driver.resolve())
    pairs = [p.split('=', 1) for p in args.pair]
    sources = [surface(driver, name) for name, _ in pairs]
    for obj in driver:
        obj.name = 'CC14-driver-' + obj.name
    reference = load_glb(args.reference.resolve())
    if args.align:
        meta = json.loads(args.align.read_text())
        sim = np.eye(4)
        sim[:3, :3] = float(meta['scale']) * np.asarray(meta['rmat'])
        sim[:3, 3] = meta['trans']
        yup = Matrix.Rotation(np.pi / 2, 4, 'X')
        transform = yup @ Matrix(sim.tolist()) @ yup.inverted()
        for obj in reference:
            if obj.parent is None:
                obj.matrix_world = transform @ obj.matrix_world
    bpy.context.view_layer.update()
    report = {}
    for src, (_, name) in zip(sources, pairs):
        report[name] = bind(src, surface(reference, name), args.max_mm)
    for obj in bpy.context.scene.objects:
        obj.select_set(obj in reference)
    bpy.ops.export_scene.gltf(filepath=str(args.output.resolve()), export_format='GLB', use_selection=True,
                              export_morph=True, export_animations=False, export_image_format='AUTO')
    print('CC14_BIND', json.dumps(report, sort_keys=True))


if __name__ == '__main__':
    main()
