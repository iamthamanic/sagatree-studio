#!/usr/bin/env python3
"""
bake_hero_face.py — Thin canonical entrypoint delegating to CC-14 Ultra Morph 3-Stage Solver
(`scripts/blender/ultra_morph_face_solver.py`). Preserves single source of truth.
"""
from __future__ import annotations

import os
import subprocess
import sys
from pathlib import Path

DEFAULT_VENV_PY = Path.home() / ".cache" / "sagatree-cc14-venv" / "bin" / "python"


def main() -> None:
    solver = Path(__file__).resolve().parent / "ultra_morph_face_solver.py"
    py_bin = os.environ.get("SAGATREE_CC14_PYTHON") or (
        str(DEFAULT_VENV_PY) if DEFAULT_VENV_PY.exists() else sys.executable
    )
    argv = sys.argv[1:]
    if "--" in argv:
        argv = argv[argv.index("--") + 1 :]
    cmd = [py_bin, str(solver), *argv]
    raise SystemExit(subprocess.call(cmd))


if __name__ == "__main__":
    main()
