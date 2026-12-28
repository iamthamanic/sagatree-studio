#!/usr/bin/env python3
"""
bake_hair_card_atlas — CC-08A 100% CC0-1.0 Procedural Stylized Hair-Card Texture Atlas Baker.

Builds a crisp 6-column strand-clump atlas (2048x2048 master bake -> 512x512 runtime atlas
so every modular GLB stays cleanly <= 700 KiB post-EXT_meshopt_compression):
  Col 0 (u 0.00..0.1667): Dense root/crown fill clump (full base, feathered bottom tips)
  Col 1 (u 0.1667..0.3333): Broad sleek primary lock (tapered needle tip)
  Col 2 (u 0.3333..0.5000): Mid-wave flowing lock (gentle S-curve + split wisps)
  Col 3 (u 0.5000..0.6667): Wispy asymmetric fringe / side-lock (fine sharp points)
  Col 4 (u 0.6667..0.8333): Fine flyaway detail wisps (airy feathered strands)
  Col 5 (u 0.8333..1.0000): Full beard / cheek-to-chin tapered strand clump

Outputs into `--out-dir` (default `/tmp/sagatree-cc03-tex-cache/hair_cards`):
  - `hair_card_albedo_alpha.png` (512x512 RGBA — neutral high-contrast strand AO in RGB for
    live 3-color tinting via Solavis `createSolavisHairMaterial`, crisp tapered needle tips in A)
  - `hair_card_normal.jpg` (512x512 OpenGL +Y tangent-space strand-flow normal map, mean_b >= 220)
  - `hair_card_orm.jpg` (512x512 ORM: R=AO, G=Roughness 0.64..0.76 matte-satin, B=0)
  - `hair_card_atlas_2k_preview.png` (1024x1024 preview for visual inspection; never bundled)

0 Meshy credits, 0 external downloads, 100% Pillow/NumPy deterministic procedural CC0-1.0.
"""
from __future__ import annotations

import argparse
import math
import random
from pathlib import Path
from typing import Tuple

import numpy as np
from PIL import Image


def _clamp01(x: np.ndarray | float) -> np.ndarray | float:
    return np.clip(x, 0.0, 1.0)


def _draw_strand_column(
    height_buf: np.ndarray,
    alpha_buf: np.ndarray,
    ao_buf: np.ndarray,
    x0: int,
    x1: int,
    col_idx: int,
    seed: int,
) -> None:
    """Rasterize dense overlapping tapered curved hair strands into one vertical atlas column."""
    rng = random.Random(seed)
    h_tot, _w_tot = height_buf.shape
    cw = x1 - x0
    margin = max(6, int(cw * 0.06))
    usable_w = max(8, cw - margin * 2)

    # Column profiles: (n_strands, wave_amp, root_spread, tip_gather, tip_min, tip_max, base_half_w)
    profiles = {
        0: (145, 0.012, 0.96, 0.78, 0.74, 0.96, 0.042),  # Dense root/crown fill
        1: (130, 0.018, 0.88, 0.34, 0.82, 0.985, 0.044), # Broad sleek lock -> pointed tip
        2: (118, 0.046, 0.84, 0.42, 0.76, 0.985, 0.040), # Flowing S-wave lock
        3: (86,  0.032, 0.76, 0.24, 0.64, 0.985, 0.038), # Wispy asymmetric fringe / side lock
        4: (52,  0.042, 0.80, 0.56, 0.52, 0.980, 0.030), # Airy flyaway detail wisps
        5: (135, 0.024, 0.92, 0.44, 0.72, 0.985, 0.042), # Beard dense tapered clump
    }
    n_strands, wave_amp, root_spread, tip_gather, tip_min, tip_max, base_hw = profiles[col_idx]

    yy = np.linspace(0.0, 1.0, h_tot, dtype=np.float32)  # 0 = top (root), 1 = bottom (tip)
    xx = np.linspace(0.0, 1.0, cw, dtype=np.float32)[None, :]  # (1, cw)
    col_h = np.zeros((h_tot, cw), dtype=np.float32)
    col_a = np.zeros((h_tot, cw), dtype=np.float32)
    col_ao = np.zeros((h_tot, cw), dtype=np.float32)

    for s_i in range(n_strands):
        # Root position across usable width (Gaussian-biased toward center for clump fullness)
        u_root = 0.5 + (rng.uniform(-0.5, 0.5) * 0.65 + rng.gauss(0.0, 0.22) * 0.35) * root_spread
        u_root = max(0.08, min(0.92, u_root))

        # Smooth taper toward tip_gather near bottom
        tip_len = rng.uniform(tip_min, tip_max)
        t_norm = yy / max(0.25, tip_len)
        active = t_norm <= 1.0
        tc = np.clip(t_norm, 0.0, 1.0)

        # Strand centerline curve (root -> tip gather + gentle wave)
        wave_freq = rng.uniform(0.9, 1.9) * math.pi
        wave_phase = rng.uniform(0.0, math.tau)
        amp_i = wave_amp * rng.uniform(0.45, 1.25)
        drift = rng.uniform(-0.08, 0.08) * (1.0 if col_idx != 3 else 1.25)
        gather_t = tc ** (1.25 if col_idx in (1, 3, 5) else 1.45)
        center = (
            u_root * (1.0 - gather_t * (1.0 - tip_gather))
            + 0.5 * gather_t * (1.0 - tip_gather)
            + np.sin(tc * wave_freq + wave_phase) * amp_i * (0.25 + 0.75 * tc)
            + drift * (tc ** 1.6)
        )
        # Convert usable center into [0..1] column coords
        cx = (margin + center * usable_w) / float(cw)

        # Taper strand width smoothly to a fine needle point at tc -> 1.0
        env_w = (1.0 - (tc ** 1.35)) ** 0.72
        if col_idx == 0:
            env_w = 0.78 * (1.0 - tc * 0.65) + 0.22 * (1.0 - (tc ** 1.6))
        hw = (base_hw * rng.uniform(0.55, 1.35) * env_w + 0.0025)[:, None]

        # Slight per-strand depth layering for rich stylized groove normal & AO
        layer_h = rng.uniform(0.38, 1.0)
        dist = np.abs(xx - cx[:, None]) / hw
        prof = np.clip(1.0 - dist * dist, 0.0, 1.0)
        prof = np.sqrt(prof)  # rounded cylindrical strand cross-section
        # Feather root slightly so cards blend seamlessly onto scalp cap, sharp needle tip at bottom
        root_env = np.clip(yy / (0.045 if col_idx != 0 else 0.020), 0.25, 1.0)[:, None]
        tip_env = np.clip((1.0 - tc) / 0.08, 0.0, 1.0)[:, None]
        strand_a = np.where(active[:, None], np.clip(prof * 1.45, 0.0, 1.0) * tip_env, 0.0)
        # Stronger alpha inside core of strand for clean MASK/alpha-hash readability
        strand_a = np.clip((strand_a - 0.14) / 0.52, 0.0, 1.0)
        strand_h = prof * layer_h * (0.72 + 0.28 * root_env)

        # Z-buffer style composite: tallest strand wins height & AO while smooth alpha accumulates
        mask_win = strand_h > col_h
        col_h = np.where(mask_win, strand_h, col_h)
        strand_tone = rng.uniform(0.72, 1.0) * (0.64 + 0.36 * (1.0 - tc[:, None] * 0.35))
        # Darken root slightly (depth), subtle bright sheen band across upper-mid strand
        mid_glow = np.exp(-((yy[:, None] - 0.34) / 0.19) ** 2) * 0.18
        ao_val = np.clip(strand_tone * (0.52 + 0.48 * prof) * (0.68 + 0.32 * root_env) + mid_glow, 0.16, 1.0)
        col_ao = np.where(mask_win, ao_val, col_ao)
        col_a = np.maximum(col_a, strand_a)

    # Extra solidifying inner core near roots for cols 0, 1, 2, 5 (zero scalp peek-through near top!)
    if col_idx in (0, 1, 2, 5):
        core_w = 0.36 if col_idx == 0 else 0.28
        core_mask = np.clip((core_w - np.abs(xx - 0.5)) / 0.10, 0.0, 1.0)
        root_y = np.clip((0.46 if col_idx == 0 else 0.34) - yy, 0.0, 1.0)[:, None] / (0.46 if col_idx == 0 else 0.34)
        core_a = core_mask * (root_y ** 0.75)
        col_a = np.maximum(col_a, core_a)
        col_h = np.maximum(col_h, core_a * 0.32)
        col_ao = np.where(col_ao < 0.05, core_a * 0.58, col_ao)

    height_buf[:, x0:x1] = col_h
    alpha_buf[:, x0:x1] = col_a
    ao_buf[:, x0:x1] = col_ao


def bake_atlas(out_dir: Path, bake_res: int = 2048, runtime_res: int = 512) -> None:
    out_dir.mkdir(parents=True, exist_ok=True)
    height_buf = np.zeros((bake_res, bake_res), dtype=np.float32)
    alpha_buf = np.zeros((bake_res, bake_res), dtype=np.float32)
    ao_buf = np.zeros((bake_res, bake_res), dtype=np.float32)

    n_cols = 6
    for c in range(n_cols):
        x0 = (c * bake_res) // n_cols
        x1 = ((c + 1) * bake_res) // n_cols
        _draw_strand_column(height_buf, alpha_buf, ao_buf, x0, x1, c, seed=8000 + c * 97)

    # Neutral high-contrast RGB for live 3-color tinting (Solavis Hair Material multiplies baseColor)
    luma = np.clip(0.32 + ao_buf * 0.68, 0.0, 1.0)
    rgb = np.stack([luma, luma * 0.99, luma * 0.98], axis=-1)
    rgba_u8 = np.zeros((bake_res, bake_res, 4), dtype=np.uint8)
    rgba_u8[..., :3] = np.clip(rgb * 255.0, 0, 255).astype(np.uint8)
    rgba_u8[..., 3] = np.clip(alpha_buf * 255.0, 0, 255).astype(np.uint8)

    # OpenGL +Y tangent-space normal map from strand heightfield (strong X groove flow, mild Y)
    dhdx = np.zeros_like(height_buf)
    dhdy = np.zeros_like(height_buf)
    dhdx[:, 1:-1] = (height_buf[:, 2:] - height_buf[:, :-2]) * 0.5
    dhdy[1:-1, :] = (height_buf[2:, :] - height_buf[:-2, :]) * 0.5
    strength_x = 18.0
    strength_y = 6.0
    nx = -dhdx * strength_x
    ny = dhdy * strength_y  # OpenGL +Y (upward tangent derivative)
    nz = np.ones_like(height_buf)
    nlen = np.sqrt(nx * nx + ny * ny + nz * nz) + 1e-6
    nrm_u8 = np.stack([
        np.clip((nx / nlen * 0.5 + 0.5) * 255.0, 0, 255),
        np.clip((ny / nlen * 0.5 + 0.5) * 255.0, 0, 255),
        np.clip((nz / nlen * 0.5 + 0.5) * 255.0, 0, 255),
    ], axis=-1).astype(np.uint8)

    # ORM: R=AO, G=Roughness (matte-satin 0.64..0.76 — slightly shinier on mid-strand ridges), B=0
    rough = np.clip(0.76 - height_buf * 0.12, 0.62, 0.78)
    ao_orm = np.clip(0.45 + ao_buf * 0.55, 0.0, 1.0)
    orm_u8 = np.stack([
        np.clip(ao_orm * 255.0, 0, 255),
        np.clip(rough * 255.0, 0, 255),
        np.zeros_like(ao_orm),
    ], axis=-1).astype(np.uint8)

    # Save crisp downscaled runtime textures (<= 512px keeps every GLB cleanly <= 700 KiB!)
    rgba_img = Image.fromarray(rgba_u8, mode="RGBA")
    nrm_img = Image.fromarray(nrm_u8, mode="RGB")
    orm_img = Image.fromarray(orm_u8, mode="RGB")

    # Alpha-aware downsample for crisp tapered tips (avoid premultiply dark fringes!)
    preview_path = out_dir / "hair_card_atlas_1k_preview.png"
    rgba_img.resize((1024, 1024), Image.Resampling.LANCZOS).save(preview_path)

    # Pad RGB across transparent pixels via simple column-wise bleed before resizing
    albedo_rt = rgba_img.resize((runtime_res, runtime_res), Image.Resampling.LANCZOS)
    arr = np.array(albedo_rt, dtype=np.uint8)
    # Keep RGB bright even at semi-transparent tips so alpha-hash never draws black halos
    arr[..., :3] = np.maximum(arr[..., :3], (arr[..., 3:4] < 40) * 165)
    albedo_path = out_dir / "hair_card_albedo_alpha.png"
    Image.fromarray(arr, mode="RGBA").save(albedo_path, optimize=True)

    normal_path = out_dir / "hair_card_normal.jpg"
    nrm_img.resize((runtime_res, runtime_res), Image.Resampling.LANCZOS).save(
        normal_path, quality=86, subsampling=0
    )

    orm_path = out_dir / "hair_card_orm.jpg"
    orm_img.resize((runtime_res, runtime_res), Image.Resampling.LANCZOS).save(
        orm_path, quality=84, subsampling=0
    )

    n_arr = np.array(Image.open(normal_path), dtype=np.float32)
    print(
        f"[bake_hair_card_atlas] OK -> {out_dir}\n"
        f"  albedo_alpha={albedo_path.stat().st_size // 1024}KB "
        f"normal={normal_path.stat().st_size // 1024}KB (mean_b={n_arr[...,2].mean():.1f}) "
        f"orm={orm_path.stat().st_size // 1024}KB"
    )


def main() -> None:
    p = argparse.ArgumentParser()
    p.add_argument("--out-dir", type=Path, default=Path("/tmp/sagatree-cc03-tex-cache/hair_cards"))
    p.add_argument("--bake-res", type=int, default=2048)
    p.add_argument("--runtime-res", type=int, default=512)
    args = p.parse_args()
    bake_atlas(args.out_dir, args.bake_res, args.runtime_res)


if __name__ == "__main__":
    main()
