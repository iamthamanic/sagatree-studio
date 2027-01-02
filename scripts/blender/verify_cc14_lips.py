#!/usr/bin/env python3
"""
verify_cc14_lips.py — Reproducible Lips flip, seam, orientation & self-intersection verifier
across detailStrength in {0.0, 0.5, 1.0} and full mouth expression suite (neutral, 21-step
jawOpen 0->1->0, mouthPucker, mouthClose, mouthSmile, mouthFunnel, speech & combinations).
Outputs structured JSON via `--out-json` with SHA-256 asset checksums & commit/run-id linkage.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import sys
from pathlib import Path
from typing import Dict, List, Tuple

import numpy as np
import trimesh
from scipy.spatial import cKDTree

SCRIPT_DIR = Path(__file__).resolve().parent
if str(SCRIPT_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPT_DIR))

from ultra_morph_face_solver import HERO_CFGS
from ultra_morph_vrm_io import (
    ARKIT_52_NAMES,
    FACE_KEYS,
    count_flipped_triangles,
    eval_primitive_positions,
    load_master_vrm,
)


def sha256_file(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as f:
        for chunk in iter(lambda: f.read(1024 * 1024), b""):
            h.update(chunk)
    return h.hexdigest()


def apply_sparse(base: np.ndarray, tuples: List[float], scale: float) -> np.ndarray:
    out = base.copy()
    if scale == 0.0 or not tuples:
        return out
    for i in range(0, len(tuples), 4):
        vi = int(tuples[i])
        if 0 <= vi < len(out):
            out[vi, 0] += float(tuples[i + 1]) * scale
            out[vi, 1] += float(tuples[i + 2]) * scale
            out[vi, 2] += float(tuples[i + 3]) * scale
    return out


def tri_normals_and_areas(verts: np.ndarray, tris: np.ndarray) -> Tuple[np.ndarray, np.ndarray]:
    v0 = verts[tris[:, 0]]
    v1 = verts[tris[:, 1]]
    v2 = verts[tris[:, 2]]
    cross = np.cross(v1 - v0, v2 - v0)
    dbl_area = np.linalg.norm(cross, axis=1)
    n = cross / np.maximum(1e-12, dbl_area[:, None])
    return n, 0.5 * dbl_area


def check_lip_self_intersections(verts: np.ndarray, tris: np.ndarray, hit_tris: np.ndarray) -> int:
    if len(hit_tris) == 0:
        return 0
    mesh = trimesh.Trimesh(vertices=verts, faces=tris, process=False)
    intersections = 0
    for ti in hit_tris.tolist():
        t_idx = tris[ti]
        t_set = {int(t_idx[0]), int(t_idx[1]), int(t_idx[2])}
        edges = [(t_idx[0], t_idx[1]), (t_idx[1], t_idx[2]), (t_idx[2], t_idx[0])]
        origins = np.array([verts[a] for a, _ in edges], dtype=np.float32)
        dirs_raw = np.array([verts[b] - verts[a] for a, b in edges], dtype=np.float32)
        lens = np.linalg.norm(dirs_raw, axis=1)
        keep = lens > 1e-7
        if not keep.any():
            continue
        origins, dirs_raw, lens = origins[keep], dirs_raw[keep], lens[keep]
        du = dirs_raw / lens[:, None]
        locs, ri, tri_hit = mesh.ray.intersects_location(ray_origins=origins, ray_directions=du, multiple_hits=True)
        for loc, r_i, th in zip(locs, ri, tri_hit):
            if int(th) == int(ti):
                continue
            other_v = tris[int(th)]
            if any(int(ov) in t_set for ov in other_v):
                continue
            t = float(np.dot(loc - origins[r_i], du[r_i]))
            if 1e-6 < t < float(lens[r_i]) - 1e-6:
                intersections += 1
    return intersections


def build_pose_suite() -> List[Tuple[str, Dict[str, float]]]:
    poses: List[Tuple[str, Dict[str, float]]] = [("neutral", {})]
    for i, jo in enumerate(np.linspace(0.0, 1.0, 21)):
        if i == 0:
            continue
        poses.append((f"jawOpen_up_{jo:.2f}", {"jawOpen": float(jo)}))
    for i, jo in enumerate(np.linspace(1.0, 0.0, 21)):
        if i == 0:
            continue
        poses.append((f"jawOpen_dn_{jo:.2f}", {"jawOpen": float(jo)}))
    poses.extend([
        ("mouthPucker_1.0", {"mouthPucker": 1.0}),
        ("mouthClose_1.0", {"mouthClose": 1.0}),
        ("mouthFunnel_1.0", {"mouthFunnel": 1.0}),
        ("mouthSmile_0.8", {"mouthSmileLeft": 0.8, "mouthSmileRight": 0.8}),
        ("mouthSmile_1.0", {"mouthSmileLeft": 1.0, "mouthSmileRight": 1.0}),
        ("mouthFrown_0.8", {"mouthFrownLeft": 0.8, "mouthFrownRight": 0.8}),
        ("speech_A", {"jawOpen": 0.55, "mouthFunnel": 0.25}),
        ("speech_O", {"jawOpen": 0.45, "mouthPucker": 0.70}),
        ("speech_E", {"jawOpen": 0.25, "mouthSmileLeft": 0.55, "mouthSmileRight": 0.55}),
        ("combo_jaw_smile", {"jawOpen": 0.85, "mouthSmileLeft": 0.8, "mouthSmileRight": 0.8}),
        ("combo_pucker_funnel", {"mouthPucker": 0.7, "mouthFunnel": 0.6}),
        ("combo_jaw_close", {"jawOpen": 0.5, "mouthClose": 0.8}),
    ])
    for name in ARKIT_52_NAMES:
        if not name.startswith("eyeLook"):
            poses.append((f"arkit_{name}_1.0", {name: 1.0}))
    return poses


def verify_hero_lips(hk: str, species_dir: Path, face_dir: Path) -> Dict:
    cfg = HERO_CFGS[hk]
    slug = cfg["slug"]
    master = load_master_vrm(species_dir / f"sagatree-master-{cfg['variant']}-v1.vrm", cfg["variant"], cfg["species_key"])
    delta_path = face_dir / f"{slug}-face-delta.json"
    payload = json.loads(delta_path.read_text("utf-8"))
    w_star = np.array([payload.get("solvedFaceMorphs", {}).get(k, 0.0) for k in FACE_KEYS], dtype=np.float32)

    skin = master.primitives["skin"]
    lips = master.primitives["lips"]
    skin_deltas = payload.get("deltas", [])
    lip_deltas = payload.get("companionDeltas", {}).get("lips", [])

    # Seam check on neutral pose
    s_base = eval_primitive_positions(skin, w_star)
    l_base = eval_primitive_positions(lips, w_star)
    d_seam, nn_seam = cKDTree(s_base).query(l_base, k=1)
    shared = d_seam <= 0.00015

    poses = build_pose_suite()
    by_strength: Dict[str, Dict] = {}
    total_flips = 0
    max_seam_gap_mm = 0.0

    for ds in (0.0, 0.5, 1.0):
        s_fit_n = apply_sparse(s_base, skin_deltas, ds)
        l_fit_n = apply_sparse(l_base, lip_deltas, ds)
        seam_gap = float(np.linalg.norm(l_fit_n[shared] - s_fit_n[nn_seam[shared]], axis=1).max() * 1000.0) if shared.any() else 0.0
        max_seam_gap_mm = max(max_seam_gap_mm, seam_gap)

        pose_hits: Dict[str, Dict] = {}
        ds_flip_total = 0
        for pname, arkit in poses:
            l_sl = eval_primitive_positions(lips, w_star, arkit or None)
            l_d = apply_sparse(l_sl, lip_deltas, ds)
            n_flips, hit_tris = count_flipped_triangles(l_sl, l_d, lips.tris)
            if n_flips > 0:
                ds_flip_total += int(n_flips)
                n_ref, a_ref = tri_normals_and_areas(l_sl, lips.tris)
                n_cur, a_cur = tri_normals_and_areas(l_d, lips.tris)
                dots = np.einsum("ij,ij->i", n_ref[hit_tris], n_cur[hit_tris])
                self_int = check_lip_self_intersections(l_d, lips.tris, hit_tris)
                pose_hits[pname] = {
                    "count": int(n_flips),
                    "triIndices": [int(t) for t in sorted(hit_tris.tolist())],
                    "minDot": round(float(dots.min()), 4),
                    "maxAreaMm2": round(float(a_cur[hit_tris].max() * 1e6), 4),
                    "minRefAreaMm2": round(float(a_ref[hit_tris].min() * 1e6), 4),
                    "selfIntersections": int(self_int),
                }
        total_flips += ds_flip_total
        by_strength[f"{ds:.1f}"] = {
            "seamMaxGapMm": round(seam_gap, 4),
            "totalFlipInstances": int(ds_flip_total),
            "failingPoses": pose_hits,
        }

    return {
        "hero": hk,
        "slug": slug,
        "assetSha256": {
            "deltaJson": sha256_file(delta_path),
        },
        "sharedSeamVerts": int(shared.sum()),
        "maxSeamGapMm": round(max_seam_gap_mm, 4),
        "totalFlipInstances": int(total_flips),
        "pass": (total_flips == 0 and max_seam_gap_mm <= 0.05),
        "byDetailStrength": by_strength,
    }


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--heroes", default="mira,oren,brenna,selino")
    ap.add_argument("--species-dir", default="public/assets/avatars/species")
    ap.add_argument("--face-dir", default="public/assets/avatars/species/hero-faces")
    ap.add_argument("--run-id", default="")
    ap.add_argument("--commit-sha", default="")
    ap.add_argument("--out-json", default="")
    args = ap.parse_args()

    species_dir = Path(args.species_dir).resolve()
    face_dir = Path(args.face_dir).resolve()
    report: Dict = {
        "schemaVersion": 1,
        "runId": args.run_id,
        "commitSha": args.commit_sha,
        "heroes": {},
        "allPass": True,
    }
    for hk in [x.strip() for x in args.heroes.split(",") if x.strip()]:
        res = verify_hero_lips(hk, species_dir, face_dir)
        report["heroes"][hk] = res
        if not res["pass"]:
            report["allPass"] = False
        ds1 = res["byDetailStrength"]["1.0"]
        print(
            f"[verify-lips] {hk}: {'PASS' if res['pass'] else 'FAIL'} "
            f"seamMax={res['maxSeamGapMm']}mm totalFlips={res['totalFlipInstances']} "
            f"ds1_failing={list(ds1['failingPoses'].keys())[:8]}"
        )
        for p_name in ("neutral", "jawOpen_up_0.70", "jawOpen_up_1.00", "mouthPucker_1.0", "mouthClose_1.0", "mouthSmile_0.8"):
            if p_name in ds1["failingPoses"]:
                info = ds1["failingPoses"][p_name]
                print(f"    ds=1.0 {p_name}: {info['count']} tris {info['triIndices']} minDot={info['minDot']} selfInt={info['selfIntersections']}")

    if args.out_json:
        out_p = Path(args.out_json).resolve()
        out_p.parent.mkdir(parents=True, exist_ok=True)
        out_p.write_text(json.dumps(report, indent=2), encoding="utf-8")
        print(f"[verify-lips] SAVED {out_p}")

    if not report["allPass"]:
        sys.exit(1)


if __name__ == "__main__":
    main()
