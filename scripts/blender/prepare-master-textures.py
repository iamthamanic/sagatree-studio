#!/usr/bin/env python3
"""
Deterministic host-Python 3 (Pillow) PBR texture builder for SagaTree CC-04 Master VRMs (WS 3).
Runs under host Python 3 because Blender 5.0's bundled Python lacks PIL/Pillow.

Generates 100% CC0-1.0 procedural + baked-AO maps:
  1. <out-dir>/sagatree-master-<variant>-orm-2k.jpg   (R=Cycles 2K AO, G=Zone Roughness, B=0)
  2. <out-dir>/sagatree-master-<variant>-normal-2k.jpg (2K macro curvature + fine micro-pore tangent normal)
  3. <out-dir>/sagatree-master-eyelashes.png           (512x256 RGBA alpha-strand upper/lower lashes)

0 Meshy credits. 100% CC0-1.0 local pipeline.
"""

from __future__ import annotations

import argparse
import math
import random
from pathlib import Path
from typing import Tuple

from PIL import Image, ImageDraw, ImageFilter


def build_eyelashes_rgba(out_path: Path, width: int = 512, height: int = 256) -> Path:
    """Render crisp antialiased upper (top half, v 0.5..1.0) & lower (bottom half, v 0.0..0.5) lash strands."""
    ss = 2
    W, H = width * ss, height * ss
    img = Image.new("RGBA", (W, H), (18, 14, 13, 0))
    draw = ImageDraw.Draw(img, "RGBA")
    rng = random.Random(4207)

    # Upper lash band: Blender v in [0.52..0.99] -> Pillow y in [H*0.01 .. H*0.48]
    # Root near y = H*0.48 (v=0.52), tips extend upward toward y = H*0.02 (v=0.98)
    upper_root_y = H * 0.48
    # Very thin lash-line root darkening (never a solid block!)
    for i in range(96):
        u = 0.03 + 0.94 * (i / 95.0)
        x0 = u * W
        # Taper fullness naturally: delicate inner corner, lush center-outer
        taper = math.sin(math.pow(u, 0.72) * math.pi)
        length = H * (0.14 + 0.30 * (0.35 + 0.65 * u) * (0.45 + 0.55 * taper)) * rng.uniform(0.78, 1.12)
        sway = (u - 0.35) * W * 0.022 + rng.uniform(-W * 0.008, W * 0.008)
        base_w = max(2, int(round(ss * rng.uniform(1.6, 2.8) * (0.55 + 0.45 * taper))))
        alpha = int(round(rng.uniform(210, 250) * (0.55 + 0.45 * taper)))
        color = (rng.randint(14, 24), rng.randint(10, 18), rng.randint(9, 16), alpha)

        steps = 8
        for s in range(steps):
            t0 = s / steps
            t1 = (s + 1) / steps
            px0 = x0 + sway * (t0 * t0)
            py0 = upper_root_y - length * t0
            px1 = x0 + sway * (t1 * t1)
            py1 = upper_root_y - length * t1
            w = max(1, int(round(base_w * (1.0 - 0.85 * t0))))
            draw.line([(px0, py0), (px1, py1)], fill=color, width=w)

    # Lower lash band: Blender v in [0.02..0.46] -> Pillow y in [H*0.54 .. H*0.98]
    # Ultra-delicate sparse short wisps so NO thick dark lower bar appears!
    lower_root_y = H * 0.54
    for i in range(42):
        u = 0.08 + 0.84 * (i / 41.0)
        x0 = u * W
        taper = math.sin(u * math.pi)
        length = H * (0.06 + 0.14 * taper) * rng.uniform(0.7, 1.15)
        sway = (u - 0.45) * W * 0.015 + rng.uniform(-W * 0.006, W * 0.006)
        base_w = max(1, int(round(ss * rng.uniform(0.9, 1.5))))
        alpha = int(round(rng.uniform(120, 175) * (0.45 + 0.55 * taper)))
        color = (rng.randint(24, 38), rng.randint(18, 28), rng.randint(16, 25), alpha)

        steps = 6
        for s in range(steps):
            t0 = s / steps
            t1 = (s + 1) / steps
            px0 = x0 + sway * (t0 * t0)
            py0 = lower_root_y + length * t0
            px1 = x0 + sway * (t1 * t1)
            py1 = lower_root_y + length * t1
            w = max(1, int(round(base_w * (1.0 - 0.80 * t0))))
            draw.line([(px0, py0), (px1, py1)], fill=color, width=w)

    out_img = img.resize((width, height), Image.Resampling.LANCZOS)
    out_img.save(out_path, format="PNG", optimize=True)
    return out_path


def validate_tangent_normal(path: Path) -> Tuple[float, float, float]:
    img = Image.open(path).convert("RGB")
    px = list(img.resize((256, 256)).getdata())
    n = len(px)
    mr = sum(p[0] for p in px) / n
    mg = sum(p[1] for p in px) / n
    mb = sum(p[2] for p in px) / n
    if mb < 200 or abs(mr - 128) > 12 or abs(mg - 128) > 12:
        raise RuntimeError(f"Invalid tangent-space normal {path}: mean=({mr:.1f}, {mg:.1f}, {mb:.1f})")
    return mr, mg, mb


def build_master_2k_maps(variant: str, ao_png: Path, zone_png: Path, out_dir: Path) -> None:
    size = 2048
    out_dir.mkdir(parents=True, exist_ok=True)

    # 1. Load & softly normalize Cycles 2K baked AO (prevent black cavity smudges)
    ao_img = Image.open(ao_png).convert("L").resize((size, size), Image.Resampling.BILINEAR)
    ao_img = ao_img.filter(ImageFilter.GaussianBlur(radius=1.0))
    ao_raw = bytearray(ao_img.tobytes())
    ao_lifted = bytearray(size * size)
    for i in range(size * size):
        v = ao_raw[i] / 255.0
        # Map [0..1] -> [0.42..1.0] with slight contrast curve so cavities stay crisp & clean
        lifted = 0.42 + 0.58 * math.pow(max(0.0, min(1.0, v)), 0.78)
        ao_lifted[i] = max(0, min(255, int(round(lifted * 255.0))))

    # 2. Load 2K zone roughness mask (rasterized in Blender from actual face/body geometry)
    # R channel encodes target roughness (0.0..1.0); G channel encodes face-pore strength (0..1)
    if zone_png.exists():
        zone_rgb = Image.open(zone_png).convert("RGB").resize((size, size), Image.Resampling.BILINEAR)
        zone_rgb = zone_rgb.filter(ImageFilter.GaussianBlur(radius=2.5))
        zone_bytes = zone_rgb.tobytes()
    else:
        zone_bytes = None

    # Deterministic tileable fine skin pore micro-height field (256x256 tiled cleanly across 2K -> delicate pores!)
    tile = 256
    rng = random.Random(9001 if variant == "masculine" else 9002 if variant == "feminine" else 9003)
    h_base = Image.new("L", (tile, tile))
    h_px = [rng.randint(104, 152) for _ in range(tile * tile)]
    h_base.putdata(h_px)
    h_soft = h_base.filter(ImageFilter.GaussianBlur(radius=0.85))
    h_med_raw = Image.new("L", (tile, tile))
    h_med_raw.putdata([rng.randint(96, 160) for _ in range(tile * tile)])
    h_med = h_med_raw.filter(ImageFilter.GaussianBlur(radius=1.8))
    ht1 = h_soft.tobytes()
    ht2 = h_med.tobytes()

    rough_bytes = bytearray(size * size)
    metal_bytes = bytearray(size * size)  # dielectric = 0

    for y in range(size):
        ty = (y & (tile - 1)) * tile
        row = y * size
        for x in range(size):
            idx = row + x
            micro = (ht1[ty + (x & (tile - 1))] - 128) / 128.0
            if zone_bytes is not None:
                base_r = zone_bytes[idx * 3] / 255.0
                # Default fallback if UV island outside mask: 0.63 body matte
                if base_r < 0.05:
                    base_r = 0.63
            else:
                base_r = 0.63
            r_val = max(0.28, min(0.82, base_r + micro * 0.025))
            rough_bytes[idx] = int(round(r_val * 255.0))

    ao_out = Image.frombytes("L", (size, size), bytes(ao_lifted))
    r_out = Image.frombytes("L", (size, size), bytes(rough_bytes))
    m_out = Image.frombytes("L", (size, size), bytes(metal_bytes))
    orm_path = out_dir / f"sagatree-master-{variant}-orm-2k.jpg"
    Image.merge("RGB", (ao_out, r_out, m_out)).save(
        orm_path, format="JPEG", quality=92, subsampling=0, optimize=True
    )

    # 3. 2K Macro (AO curvature) + Fine Micro-Pore Tangent-Space Normal Map
    # Keep pores delicate & silky (zero stucco/orange peel in close-up!).
    ao_smooth = ao_out.filter(ImageFilter.GaussianBlur(radius=1.4)).tobytes()
    norm_buf = bytearray(size * size * 3)
    pore_scale = 0.34 if variant == "masculine" else 0.25 if variant == "feminine" else 0.29

    for y in range(size):
        ym = ((y - 1) if y > 0 else 0) * size
        yp = ((y + 1) if y < size - 1 else size - 1) * size
        row = y * size
        ty = (y & (tile - 1)) * tile
        ty_d = ((y + 1) & (tile - 1)) * tile
        for x in range(size):
            xm = x - 1 if x > 0 else 0
            xp = x + 1 if x < size - 1 else size - 1
            idx = row + x

            # Subtle macro cavity normal from baked Cycles AO gradient (OpenGL/glTF +Y up; Pillow y increases down)
            ao_dx = (ao_smooth[row + xm] - ao_smooth[row + xp]) / 255.0
            ao_dy = (ao_smooth[yp + x] - ao_smooth[ym + x]) / 255.0

            # Fine organic micro-pore gradient scaled by face-zone strength (G channel)
            face_w = (zone_bytes[idx * 3 + 1] / 255.0) if zone_bytes is not None else 0.5
            ps = pore_scale * (0.45 + 0.85 * face_w)

            tx = x & (tile - 1)
            tx_r = (x + 1) & (tile - 1)
            hc = (ht1[ty + tx] * 0.65 + ht2[ty + tx] * 0.35) / 255.0
            hr = (ht1[ty + tx_r] * 0.65 + ht2[ty + tx_r] * 0.35) / 255.0
            hd = (ht1[ty_d + tx] * 0.65 + ht2[ty_d + tx] * 0.35) / 255.0

            nx = max(-0.32, min(0.32, ao_dx * 0.95 + (hc - hr) * ps * 1.4))
            ny = max(-0.32, min(0.32, ao_dy * 0.95 + (hd - hc) * ps * 1.4))
            nz = math.sqrt(max(0.25, 1.0 - nx * nx - ny * ny))

            p = idx * 3
            norm_buf[p] = int(round((nx * 0.5 + 0.5) * 255.0))
            norm_buf[p + 1] = int(round((ny * 0.5 + 0.5) * 255.0))
            norm_buf[p + 2] = int(round((nz * 0.5 + 0.5) * 255.0))

    norm_path = out_dir / f"sagatree-master-{variant}-normal-2k.jpg"
    Image.frombytes("RGB", (size, size), bytes(norm_buf)).save(norm_path, format="JPEG", quality=93, optimize=True)
    mr, mg, mb = validate_tangent_normal(norm_path)
    print(
        f"[prepare-master-textures] {variant}: orm={orm_path.stat().st_size // 1024}KB "
        f"normal={norm_path.stat().st_size // 1024}KB mean=({mr:.1f},{mg:.1f},{mb:.1f})"
    )


def build_muscle_maps(
    variant: str,
    height_png: Path,
    mask_a_png: Path,
    mask_b_png: Path,
    mask_c_png: Path,
    out_dir: Path,
) -> None:
    """
    CC-07B / CC-08B: Compile Blender-rasterized 3D-to-UV muscle heightfield & 9 separate masks:
      - sagatree-master-<variant>-muscle-normal.jpg  (1024x1024 OpenGL +Y tangent normal)
      - sagatree-master-<variant>-muscle-ao.jpg      (1024x1024 anatomical crease/cavity AO)
      - sagatree-master-<variant>-muscle-mask-a.png  (512x512 RGB: R=chest, G=abs, B=shoulder)
      - sagatree-master-<variant>-muscle-mask-b.png  (512x512 RGB: R=forearm, G=thigh, B=calf)
      - sagatree-master-<variant>-muscle-mask-c.png  (512x512 RGB: R=back, G=upperArm, B=glute)
      - sagatree-master-<variant>-muscle-mask-back.png (256x256 L: back mirror for CC-07B compat)
    """
    out_dir.mkdir(parents=True, exist_ok=True)
    h_size = 1024
    m_size = 512

    h_img = Image.open(height_png).convert("L").resize((h_size, h_size), Image.Resampling.BILINEAR)
    # Softly smooth heightfield so anatomical muscle planes & grooves flow organically (zero stairstep!)
    h_smooth = h_img.filter(ImageFilter.GaussianBlur(radius=3.2))
    h_bytes = h_smooth.tobytes()

    norm_buf = bytearray(h_size * h_size * 3)
    ao_buf = bytearray(h_size * h_size)
    slope_gain = 10.5 if variant == "masculine" else (8.5 if variant == "feminine" else 9.5)

    for y in range(h_size):
        ym = (y - 1 if y > 0 else 0) * h_size
        yp = (y + 1 if y < h_size - 1 else h_size - 1) * h_size
        row = y * h_size
        for x in range(h_size):
            xm = x - 1 if x > 0 else 0
            xp = x + 1 if x < h_size - 1 else h_size - 1
            idx = row + x

            # OpenGL / glTF +Y up (Pillow y increases down)
            dx = (h_bytes[row + xm] - h_bytes[row + xp]) / 255.0
            dy = (h_bytes[yp + x] - h_bytes[ym + x]) / 255.0
            nx = max(-0.82, min(0.82, dx * slope_gain))
            ny = max(-0.82, min(0.82, dy * slope_gain))
            nz = math.sqrt(max(0.18, 1.0 - nx * nx - ny * ny))

            p = idx * 3
            norm_buf[p] = int(round((nx * 0.5 + 0.5) * 255.0))
            norm_buf[p + 1] = int(round((ny * 0.5 + 0.5) * 255.0))
            norm_buf[p + 2] = int(round((nz * 0.5 + 0.5) * 255.0))

            # Anatomical crease AO: depressions (h < 128) darken softly; peaks remain bright (255)
            hv = (h_bytes[idx] - 128.0) / 128.0  # [-1..+1]
            if hv < 0.0:
                ao_v = max(0.32, 1.0 + hv * 0.85)
            else:
                ao_v = 1.0
            ao_buf[idx] = int(round(ao_v * 255.0))

    norm_path = out_dir / f"sagatree-master-{variant}-muscle-normal.jpg"
    ao_path = out_dir / f"sagatree-master-{variant}-muscle-ao.jpg"
    ma_path = out_dir / f"sagatree-master-{variant}-muscle-mask-a.png"
    mb_path = out_dir / f"sagatree-master-{variant}-muscle-mask-b.png"

    Image.frombytes("RGB", (h_size, h_size), bytes(norm_buf)).save(
        norm_path, format="JPEG", quality=92, subsampling=0, optimize=True
    )
    Image.frombytes("L", (h_size, h_size), bytes(ao_buf)).filter(
        ImageFilter.GaussianBlur(radius=1.0)
    ).save(ao_path, format="JPEG", quality=90, optimize=True)

    # Keep mask PNGs strictly opaque RGB (Canvas2D premultiplied alpha destroys RGB where A=0!).
    # mask-a.png (RGB): R=chest/clavicle, G=abs/obliques/serratus, B=shoulder (deltoid)
    # mask-b.png (RGB): R=forearms/hands, G=thighs/knees, B=calves
    # mask-c.png (RGB): R=back/latissimus, G=upperArm (biceps/triceps), B=glutes
    # mask-back.png (L): back mirror for backward compatibility
    ma_img = Image.open(mask_a_png).convert("RGB").resize((m_size, m_size), Image.Resampling.BILINEAR)
    ma_img.save(ma_path, format="PNG", optimize=True)
    mb_img = Image.open(mask_b_png).convert("RGB").resize((m_size, m_size), Image.Resampling.BILINEAR)
    mb_img.save(mb_path, format="PNG", optimize=True)
    mc_path = out_dir / f"sagatree-master-{variant}-muscle-mask-c.png"
    mc_img = Image.open(mask_c_png).convert("RGB").resize((m_size, m_size), Image.Resampling.BILINEAR)
    mc_img.save(mc_path, format="PNG", optimize=True)
    back_ch, _, _ = mc_img.split()
    mback_path = out_dir / f"sagatree-master-{variant}-muscle-mask-back.png"
    back_ch.resize((256, 256), Image.Resampling.BILINEAR).save(mback_path, format="PNG", optimize=True)

    mr, mg, mb = validate_tangent_normal(norm_path)
    print(
        f"[prepare-master-textures] muscle {variant}: "
        f"normal={norm_path.stat().st_size // 1024}KB mean=({mr:.1f},{mg:.1f},{mb:.1f}) "
        f"ao={ao_path.stat().st_size // 1024}KB "
        f"maskA={ma_path.stat().st_size // 1024}KB maskB={mb_path.stat().st_size // 1024}KB "
        f"maskC={mc_path.stat().st_size // 1024}KB maskBack={mback_path.stat().st_size // 1024}KB"
    )


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--variant", required=True, choices=["masculine", "feminine", "neutral"])
    parser.add_argument("--muscle-mode", action="store_true")
    parser.add_argument("--ao-png")
    parser.add_argument("--zone-png")
    parser.add_argument("--height-png")
    parser.add_argument("--mask-a-png")
    parser.add_argument("--mask-b-png")
    parser.add_argument("--mask-c-png")
    parser.add_argument("--out-dir", required=True)
    args = parser.parse_args()

    out_dir = Path(args.out_dir)
    out_dir.mkdir(parents=True, exist_ok=True)
    if args.muscle_mode:
        if not args.height_png or not args.mask_a_png or not args.mask_b_png or not args.mask_c_png:
            raise SystemExit("--muscle-mode requires --height-png, --mask-a-png, --mask-b-png, --mask-c-png")
        build_muscle_maps(
            args.variant,
            Path(args.height_png),
            Path(args.mask_a_png),
            Path(args.mask_b_png),
            Path(args.mask_c_png),
            out_dir,
        )
        return

    if not args.ao_png or not args.zone_png:
        raise SystemExit("Standard mode requires --ao-png and --zone-png")
    lash_path = out_dir / "sagatree-master-eyelashes.png"
    build_eyelashes_rgba(lash_path)
    print(f"[prepare-master-textures] eyelashes={lash_path.stat().st_size // 1024}KB")
    build_master_2k_maps(args.variant, Path(args.ao_png), Path(args.zone_png), out_dir)


if __name__ == "__main__":
    main()
