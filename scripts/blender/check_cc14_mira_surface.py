"""Check serialized Mira residuals relative to the slider pose for skin and lips."""
import json
from pathlib import Path

import numpy as np

from ultra_morph_vrm_io import (
    ARKIT_52_NAMES, FACE_KEYS, count_flipped_triangles, eval_primitive_positions, load_master_vrm,
)


def main():
    directory = Path(__file__).resolve().parents[2] / "public/assets/avatars/species"
    data = json.loads((directory / "hero-faces/mira-kelisan-face-delta.json").read_text())
    master = load_master_vrm(directory / "sagatree-master-feminine-v1.vrm", "feminine", "sd_species_elf")
    if data["topologyHash"] != master.primitives["skin"].topology_hash:
        raise ValueError("Mira topology mismatch")
    w = np.array([data["solvedFaceMorphs"].get(k, 0) for k in FACE_KEYS])
    poses = [{}, *[{k: 1.0} for k in ARKIT_52_NAMES],
             {"mouthSmileLeft": .8, "mouthSmileRight": .8}, {"jawOpen": .7}]
    for name in ("skin", "lips"):
        part = master.primitives[name]
        rows = np.array(data["deltas"] if name == "skin" else data["companionDeltas"][name]).reshape(-1, 4)
        ids = rows[:, 0].astype(int)
        if (not len(ids) or (ids != rows[:, 0]).any() or ids.min() < 0 or ids.max() >= len(part.base_pos)
                or len(set(ids)) != len(ids) or not np.isfinite(rows).all()
                or np.linalg.norm(rows[:, 1:], axis=1).max() > .045):
            raise ValueError(f"{name} invalid vertex data")
        for pose in poses:
            ref = eval_primitive_positions(part, w, pose)
            for strength in (.25, .5, .75, 1.):
                out = ref.copy()
                out[ids] = ref[ids].astype(float) + strength * rows[:, 1:]
                n, bad = count_flipped_triangles(ref, out, part.tris)
                if n:
                    raise ValueError(f"{name} {pose} {strength}: {n} flips at {bad[:8]}")
                if not pose and strength == 1:
                    n, _ = count_flipped_triangles(part.base_pos + part.species_delta, out, part.tris)
                    print(f"{name}: {n} neutral normal reversals relative to the unsolved elf")
        print(f"{name}: {len(poses) * 4} checks, {len(part.arkit_deltas)} populated expression targets")


if __name__ == "__main__":
    main()
