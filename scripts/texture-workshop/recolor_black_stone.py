#!/usr/bin/env python3
"""
recolor_black_stone.py — Luminance-preserving contrast recoloring for MapSynth stone/rock.
Creates a dramatic dark basalt / obsidian black stone albedo from a MapSynth rock albedo
WITHOUT naive darkening (which crushes contrast into muddy flat grey).

Algorithm:
1. Convert sRGB -> linear light.
2. Compute Rec.709 perceptual luminance L.
3. Normalize L between robust percentiles (p5..p96) so cracks/crevices anchor near 0
   and ridges/fracture facets anchor near 1.
4. Apply contrast-boosting S-curve + gamma into dark basalt linear luminance [0.018, 0.22].
5. Apply subtle cool volcanic mineral tint [0.92, 0.96, 1.05] while preserving a small
   fraction (12%) of original local chroma variation for natural mineral richness.
6. Convert linear -> sRGB and write PNG.
7. Optionally sharpen roughness slightly (x0.88, clamped [0.18, 0.98]) so grazing specular
   highlights accentuate the dark stone facets under Solavis lighting.
"""
import argparse
import numpy as np
from PIL import Image


def srgb_to_linear(x: np.ndarray) -> np.ndarray:
    return np.where(x <= 0.04045, x / 12.92, ((x + 0.055) / 1.055) ** 2.4)


def linear_to_srgb(x: np.ndarray) -> np.ndarray:
    x = np.clip(x, 0.0, 1.0)
    return np.where(x <= 0.0031308, x * 12.92, 1.055 * (x ** (1.0 / 2.4)) - 0.055)


def recolor_albedo(in_path: str, out_path: str) -> dict:
    img = Image.open(in_path).convert("RGB")
    arr = np.asarray(img, dtype=np.float32) / 255.0
    lin = srgb_to_linear(arr)

    lum = 0.2126 * lin[..., 0] + 0.7152 * lin[..., 1] + 0.0722 * lin[..., 2]
    p_low = float(np.percentile(lum, 5))
    p_high = float(np.percentile(lum, 96))
    span = max(p_high - p_low, 1e-4)

    # Normalized local relief luminance [0..1]
    t = np.clip((lum - p_low) / span, 0.0, 1.0)

    # Filmic contrast S-curve around midtone 0.48
    k = 1.45
    s = np.clip(0.5 + (t - 0.48) * k, 0.0, 1.0)
    s = s * s * (3.0 - 2.0 * s)  # smoothstep
    s = s ** 1.15

    # Map to dark basalt / obsidian linear range [0.018 .. 0.22]
    target_lum = 0.004 + s * (0.085 - 0.004)

    # Subtle cool basalt tint + 12% original relative chroma
    tint = np.array([0.92, 0.96, 1.05], dtype=np.float32)
    orig_chroma = lin / np.maximum(lum[..., None], 1e-4)
    blended_chroma = 0.88 * tint + 0.12 * np.clip(orig_chroma, 0.5, 1.5)
    out_lin = target_lum[..., None] * blended_chroma
    out_srgb = np.clip(np.round(linear_to_srgb(out_lin) * 255.0), 0, 255).astype(np.uint8)

    Image.fromarray(out_srgb, mode="RGB").save(out_path, format="PNG")

    # Compute contrast retention metrics
    in_std = float(np.std(arr))
    out_std = float(np.std(out_srgb.astype(np.float32) / 255.0))
    out_mean = float(np.mean(out_srgb.astype(np.float32) / 255.0))
    in_mean = float(np.mean(arr))
    return {
        "in_mean_srgb": round(in_mean, 4),
        "out_mean_srgb": round(out_mean, 4),
        "in_std_srgb": round(in_std, 4),
        "out_std_srgb": round(out_std, 4),
        "relative_contrast_ratio": round((out_std / max(out_mean, 1e-4)) / max(in_std / max(in_mean, 1e-4), 1e-4), 3),
    }


def tune_roughness(in_path: str, out_path: str, scale: float = 0.88) -> None:
    img = Image.open(in_path).convert("L")
    arr = np.asarray(img, dtype=np.float32) / 255.0
    out = np.clip(arr * scale, 0.18, 0.98)
    Image.fromarray(np.round(out * 255.0).astype(np.uint8), mode="L").save(out_path, format="PNG")


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--in-diff", required=True)
    ap.add_argument("--out-diff", required=True)
    ap.add_argument("--in-rough")
    ap.add_argument("--out-rough")
    args = ap.parse_args()

    stats = recolor_albedo(args.in_diff, args.out_diff)
    if args.in_rough and args.out_rough:
        tune_roughness(args.in_rough, args.out_rough)
    import json
    print(json.dumps(stats))


if __name__ == "__main__":
    main()
