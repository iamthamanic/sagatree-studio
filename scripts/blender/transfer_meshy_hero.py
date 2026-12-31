#!/usr/bin/env python3
"""
transfer_meshy_hero.py — RETIRED in CC-11 (#1518).

Full-body RGB slicing has been completely removed from the active SagaTree character pipeline.
Use the modular single-piece pipeline instead:
  - `scripts/blender/fit_modular_garment.py` — isolated hollow garments, hair, rim caps,
    bone-domain weights, cross-body morph transfer, conditional tuck-in keys, per-slot masks
  - `scripts/blender/bake_hero_face.py` — delighted real RGBA face albedo & <= 6 mm face delta
  - `scripts/blender/render_modular_qa.py` — 8-angle Blender QA renderer
"""
from __future__ import annotations

import sys


def main() -> None:
    print(
        "ERROR: scripts/blender/transfer_meshy_hero.py (full-body RGB slicing) was retired in CC-11 (#1518).\n"
        "Use scripts/blender/fit_modular_garment.py and scripts/blender/bake_hero_face.py instead.",
        file=sys.stderr,
    )
    raise SystemExit(2)


if __name__ == "__main__":
    main()
