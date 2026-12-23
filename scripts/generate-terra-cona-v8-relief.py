#!/usr/bin/env python3
"""
Generate deterministic 128x128 3D relief heightfield + land mask from
public/auenwelt/terra-cona-world-map-v8-unlabeled.jpg.

Outputs:
  - src/domains/world/auenwelt/terra-cona-v8-relief.ts (pure TS domain data + helpers)
  - /tmp/terra-cona-v8-relief-debug.png (optional visual sanity preview)

Byte encoding:
  - 0..24   : submerged seabed (-12.0 wu .. -0.48 wu, smooth bathymetry via EDT)
  - 25      : exact waterline (0.0 wu)
  - 26..255 : land elevation (+0.16 wu .. +36.8 wu)
"""
from __future__ import annotations

import base64
import re
from pathlib import Path
import numpy as np
from PIL import Image
from scipy import ndimage

ROOT = Path(__file__).resolve().parents[1]
IMG_PATH = ROOT / "public/auenwelt/terra-cona-world-map-v8-unlabeled.jpg"
WORLD_TS = ROOT / "src/domains/world/auenwelt/terra-cona-canonical-world.ts"
OUT_TS = ROOT / "src/domains/world/auenwelt/terra-cona-v8-relief.ts"
GRID = 128
WATER_BYTE = 25


def classify_land_mask(rgb: np.ndarray) -> np.ndarray:
    """Segment land vs ocean/lake/coastal-glow on the painted v8 Terra Cona map."""
    r = rgb[..., 0].astype(np.float32)
    g = rgb[..., 1].astype(np.float32)
    b = rgb[..., 2].astype(np.float32)

    lum = 0.299 * r + 0.587 * g + 0.114 * b
    # Deep navy ocean: blue clearly dominates red & green
    deep_ocean = (b > r + 14.0) & (b > g + 4.0)
    # Bright turquoise coastal halo / shallow sea foam around islands & continents
    cyan_halo = (b > r + 24.0) & (g > r + 14.0) & (b >= g - 12.0)
    # Very dark blue corners & sea shadows
    dark_blue = (b > 22.0) & (r < 20.0) & (b > g * 1.1)
    # Medium cyan-blue rivers/lakes inside continents (keep tiny rivers as low land? Only true lakes/seas open to water)
    blue_water = deep_ocean | cyan_halo | dark_blue

    land = ~blue_water

    # Remove tiny isolated bright sea-foam specks (1..2 px) that aren't islands
    labeled, n = ndimage.label(land)
    sizes = np.bincount(labeled.ravel())
    keep = sizes >= 4
    keep[0] = False
    land = keep[labeled]

    # Force a clean deep-ocean perimeter margin so map edges NEVER clip land as a square!
    land[:2, :] = False
    land[-2:, :] = False
    land[:, :2] = False
    land[:, -2:] = False

    # Close 1px coastline cracks and gently fill inland tiny noise holes (< 4 px)
    land = ndimage.binary_closing(land, structure=np.ones((2, 2)))
    land[:2, :] = False
    land[-2:, :] = False
    land[:, :2] = False
    land[:, -2:] = False
    return land


def build_relief_grid(rgb: np.ndarray, land: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
    """Build smooth continuous elevation in world units [-12..+37] plus byte grid [0..255]."""
    r = rgb[..., 0].astype(np.float32) / 255.0
    g = rgb[..., 1].astype(np.float32) / 255.0
    b = rgb[..., 2].astype(np.float32) / 255.0
    lum = 0.299 * r + 0.587 * g + 0.114 * b

    # Distance from shoreline in grid cells (smooth continental slope + coastal bathymetry)
    dist_land = ndimage.distance_transform_edt(land)
    dist_sea = ndimage.distance_transform_edt(~land)

    # Identify mountain & volcano features from painted shading/color cues:
    # 1) Snow / rocky alpine peaks (bright low-saturation pixels)
    sat = np.maximum(np.maximum(r, g), b) - np.minimum(np.minimum(r, g), b)
    snow_rock = np.clip((lum - 0.36) * 2.4, 0.0, 1.0) * np.clip((0.30 - sat) * 4.5, 0.0, 1.0)
    # 2) Dark eastern volcano massif (centered around world x=675, z=360 — low lum, warm brown/charcoal, far inland)
    yy, xx = np.mgrid[0:GRID, 0:GRID]
    wx = (xx + 0.5) / GRID * 1000.0
    wz = (yy + 0.5) / GRID * 1000.0
    volc_falloff = np.exp(-(((wx - 676.0) / 88.0) ** 2 + ((wz - 365.0) / 68.0) ** 2))
    volc_crater = np.exp(-(((wx - 672.0) / 16.0) ** 2 + ((wz - 352.0) / 14.0) ** 2))
    volc_rim = np.exp(-(((np.hypot((wx - 672.0) / 28.0, (wz - 352.0) / 24.0) - 1.0) / 0.42) ** 2))
    volc_mask = volc_falloff * np.clip((0.46 - lum) * 3.0 + 0.35, 0.0, 1.0)
    # 3) Local luminance texture / ridgeline sharpness (keeps painted valleys & peaks aligned!)
    lum_smooth = ndimage.gaussian_filter(lum, sigma=2.4)
    ridge = np.abs(lum - lum_smooth) * 4.2
    # Northern Alpalan mountain range boost (matches white peaks on v8 map)
    alp_range = np.exp(-(((wx - 285.0) / 130.0) ** 2 + ((wz - 115.0) / 48.0) ** 2))

    # Base inland shelf rises smoothly from 0.25 at coast up to ~5.2 inland
    base_land = 0.25 + 4.5 * (1.0 - np.exp(-dist_land / 4.2))
    # Mountains rise steeply with snow/rock + ridges + volcano caldera
    high_relief = (
        snow_rock * 24.0
        + ridge * (12.0 + 18.0 * volc_falloff + 10.0 * alp_range) * np.clip(dist_land / 2.5, 0.0, 1.0)
        + volc_mask * 19.0
        + volc_rim * 9.5
        - volc_crater * 12.5
    )
    # Gentle rolling variation from macro luminance
    macro = (lum_smooth - 0.22) * 5.0 * np.clip(dist_land / 2.5, 0.0, 1.0)
    land_h = base_land + np.maximum(0.0, high_relief) + np.maximum(-1.2, macro)

    # Smooth land slightly so normals are silky and zero pixel stair-steps show
    land_h_smooth = ndimage.gaussian_filter(np.where(land, land_h, 0.0), sigma=1.15)
    land_w = ndimage.gaussian_filter(land.astype(np.float32), sigma=1.15)
    land_h_norm = np.where(land, land_h_smooth / np.maximum(land_w, 1e-4), 0.0)
    # Taper right at shoreline so land meets water at +0.2..+0.8 wu with gentle beach
    shore_taper = np.clip(dist_land / 1.85, 0.0, 1.0)
    land_final = np.clip(0.22 + (land_h_norm - 0.22) * shore_taper, 0.22, 36.8)

    # Smooth bathymetry dropping from -0.2 wu near shore to -12.0 wu deep ocean
    sea_final = -12.0 * (1.0 - np.exp(-dist_sea / 3.2))
    sea_final = np.clip(sea_final, -12.0, -0.25)

    elev = np.where(land, land_final, sea_final)

    # Encode to uint8 bytes: WATER_BYTE (25) = 0.0 wu
    # 0..24 -> -12.0 .. 0.0 wu (0.5 wu/step)
    # 26..255 -> +0.16 .. +36.8 wu (0.16 wu/step)
    byte_grid = np.zeros((GRID, GRID), dtype=np.uint8)
    sea_bytes = np.clip(np.round(WATER_BYTE + elev / 0.5), 0, WATER_BYTE - 1).astype(np.uint8)
    land_bytes = np.clip(np.round(WATER_BYTE + elev / 0.16), WATER_BYTE + 1, 255).astype(np.uint8)
    byte_grid = np.where(land, land_bytes, sea_bytes)

    return elev, byte_grid


def main() -> None:
    im = Image.open(IMG_PATH).convert("RGB")
    im_small = im.resize((GRID, GRID), Image.Resampling.LANCZOS)
    rgb = np.asarray(im_small)

    land = classify_land_mask(rgb)
    elev, byte_grid = build_relief_grid(rgb, land)

    land_frac = float(land.mean())
    print(
        f"Grid {GRID}x{GRID}: land={land_frac*100:.1f}%, "
        f"minElev={elev.min():.2f}, maxElev={elev.max():.2f}, "
        f"corners={[int(byte_grid[0,0]), int(byte_grid[0,-1]), int(byte_grid[-1,0]), int(byte_grid[-1,-1])]}"
    )

    # Check all 23 capitals against the generated mask
    src = WORLD_TS.read_text(encoding="utf-8")
    caps = re.findall(
        r"capital:\s*'([^']+)'[\s\S]*?capitalX:\s*([0-9.]+),\s*capitalY:\s*([0-9.]+),",
        src,
    )
    print(f"Checking {len(caps)} capitals:")
    for cap, cx, cy in caps:
        gx = max(0, min(GRID - 1, int(float(cx) / 1000.0 * GRID)))
        gz = max(0, min(GRID - 1, int(float(cy) / 1000.0 * GRID)))
        is_l = bool(land[gz, gx])
        e = float(elev[gz, gx])
        flag = "OK " if is_l else "SEA"
        print(f"  [{flag}] {cap:18s} ({float(cx):5.1f},{float(cy):5.1f}) cell=({gx:3d},{gz:3d}) elev={e:5.2f} byte={int(byte_grid[gz,gx]):3d}")

    # Save debug preview image (RGB: blue ocean, green->brown->white land)
    preview = np.zeros((GRID, GRID, 3), dtype=np.uint8)
    for y in range(GRID):
        for x in range(GRID):
            if not land[y, x]:
                t = max(0.0, min(1.0, (elev[y, x] + 12.0) / 12.0))
                preview[y, x] = (int(6 + 20 * t), int(35 + 85 * t), int(70 + 95 * t))
            else:
                h = elev[y, x]
                if h < 1.2:
                    preview[y, x] = (205, 190, 140)
                elif h < 8.0:
                    t = (h - 1.2) / 6.8
                    preview[y, x] = (int(70 + 60 * t), int(125 + 15 * t), int(48 + 12 * t))
                elif h < 18.0:
                    t = (h - 8.0) / 10.0
                    preview[y, x] = (int(130 - 15 * t), int(115 - 15 * t), int(65 + 45 * t))
                else:
                    t = min(1.0, (h - 18.0) / 18.0)
                    preview[y, x] = (int(115 + 125 * t), int(110 + 130 * t), int(110 + 135 * t))
    Image.fromarray(preview).resize((640, 360), Image.Resampling.NEAREST).save("/tmp/terra-cona-v8-relief-debug.png")

    b64 = base64.b64encode(byte_grid.tobytes()).decode("ascii")
    # Wrap cleanly for git diff readability
    lines = [b64[i : i + 96] for i in range(0, len(b64), 96)]
    b64_literal = "\n".join(f"  '{ln}' +" for ln in lines[:-1]) + f"\n  '{lines[-1]}';"

    ts = f"""/**
 * terra-cona-v8-relief — Deterministic {GRID}x{GRID} 3D heightfield & land mask
 * generated from `public/auenwelt/terra-cona-world-map-v8-unlabeled.jpg`.
 * Location: src/domains/world/auenwelt/terra-cona-v8-relief.ts
 *
 * Pure domain — no React / Three.js / Host SDKs.
 * Regenerate with: `python3 scripts/generate-terra-cona-v8-relief.py`
 */
import {{
  ATLAS_HEIGHTFIELD_FORMAT,
  ATLAS_HEIGHTFIELD_VERSION,
  type AtlasHeightfield,
}} from '../atlas/atlas-heightfield';
import {{
  ATLAS_WORLD_TERRAIN_CHUNK_FORMAT,
  type AtlasWorldHeightfieldSource,
}} from '../atlas/atlas-world-terrain-chunks';

export const TERRA_CONA_RELIEF_GRID_SIZE = {GRID} as const;
export const TERRA_CONA_RELIEF_WORLD_EXTENT = 1000 as const;
export const TERRA_CONA_RELIEF_CELL_SIZE = TERRA_CONA_RELIEF_WORLD_EXTENT / TERRA_CONA_RELIEF_GRID_SIZE;
export const TERRA_CONA_RELIEF_WATER_LEVEL = 0 as const;
export const TERRA_CONA_RELIEF_WATER_BYTE = {WATER_BYTE} as const;
export const TERRA_CONA_RELIEF_REVISION_KEY = 'terra-cona-v8-relief-1' as const;

const RELIEF_BYTES_BASE64 =
{b64_literal}

function decodeBase64(b64: string): Uint8Array {{
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i += 1) {{
    out[i] = bin.charCodeAt(i);
  }}
  return out;
}}

let cachedBytes: Uint8Array | null = null;
let cachedHeights: number[] | null = null;
let cachedSource: AtlasWorldHeightfieldSource | null = null;

function byteToElevationWu(byte: number): number {{
  if (byte < TERRA_CONA_RELIEF_WATER_BYTE) {{
    return (byte - TERRA_CONA_RELIEF_WATER_BYTE) * 0.5;
  }}
  if (byte === TERRA_CONA_RELIEF_WATER_BYTE) return 0;
  return (byte - TERRA_CONA_RELIEF_WATER_BYTE) * 0.16;
}}

function reliefBytes(): Uint8Array {{
  if (!cachedBytes) {{
    cachedBytes = decodeBase64(RELIEF_BYTES_BASE64);
  }}
  return cachedBytes;
}}

export function terraConaReliefHeights(): readonly number[] {{
  if (!cachedHeights) {{
    const bytes = reliefBytes();
    const out = new Array<number>(bytes.length);
    for (let i = 0; i < bytes.length; i += 1) {{
      out[i] = byteToElevationWu(bytes[i]!);
    }}
    cachedHeights = out;
  }}
  return cachedHeights;
}}

/** Bilinear terrain elevation (world units) matching the exact 3D Terra Cona mesh. */
export function sampleTerraConaReliefElevation(x: number, z: number): number {{
  if (!Number.isFinite(x) || !Number.isFinite(z)) return -12;
  const max = TERRA_CONA_RELIEF_GRID_SIZE - 1;
  const gx = Math.max(0, Math.min(max, (x / TERRA_CONA_RELIEF_WORLD_EXTENT) * max));
  const gz = Math.max(0, Math.min(max, (z / TERRA_CONA_RELIEF_WORLD_EXTENT) * max));
  const c0 = Math.floor(gx);
  const r0 = Math.floor(gz);
  const c1 = Math.min(max, c0 + 1);
  const r1 = Math.min(max, r0 + 1);
  const tx = gx - c0;
  const tz = gz - r0;
  const h = terraConaReliefHeights();
  const s = TERRA_CONA_RELIEF_GRID_SIZE;
  const h00 = h[r0 * s + c0] ?? -12;
  const h10 = h[r0 * s + c1] ?? -12;
  const h01 = h[r1 * s + c0] ?? -12;
  const h11 = h[r1 * s + c1] ?? -12;
  const top = h00 + (h10 - h00) * tx;
  const bot = h01 + (h11 - h01) * tx;
  return top + (bot - top) * tz;
}}

/** True when (x, z) and its circular margin sit firmly above the Terra Cona waterline. */
export function isTerraConaLand(
  x: number,
  z: number,
  minClearanceWu = 0.25,
  footprintRadiusWu = 0,
): boolean {{
  if (x < 20 || x > 980 || z < 20 || z > 980) return false;
  if (sampleTerraConaReliefElevation(x, z) < TERRA_CONA_RELIEF_WATER_LEVEL + minClearanceWu) {{
    return false;
  }}
  if (footprintRadiusWu <= 0) return true;
  for (let i = 0; i < 8; i += 1) {{
    const a = (i * Math.PI) / 4;
    const sx = x + Math.cos(a) * footprintRadiusWu;
    const sz = z + Math.sin(a) * footprintRadiusWu;
    if (sampleTerraConaReliefElevation(sx, sz) < TERRA_CONA_RELIEF_WATER_LEVEL + minClearanceWu) {{
      return false;
    }}
  }}
  return true;
}}

/** Spiral search for the nearest dry land point around (x, z). */
export function findNearestTerraConaDryLand(
  x: number,
  z: number,
  maxSearchWu = 48,
  minClearanceWu = 0.35,
  footprintRadiusWu = 0,
): {{ readonly x: number; readonly z: number; readonly elevation: number }} {{
  if (isTerraConaLand(x, z, minClearanceWu, footprintRadiusWu)) {{
    return {{ x, z, elevation: sampleTerraConaReliefElevation(x, z) }};
  }}
  for (let r = 2; r <= maxSearchWu; r += 2) {{
    const steps = Math.max(12, Math.round(r * 2.2));
    for (let i = 0; i < steps; i += 1) {{
      const a = (i / steps) * Math.PI * 2;
      const sx = x + Math.cos(a) * r;
      const sz = z + Math.sin(a) * r;
      if (isTerraConaLand(sx, sz, minClearanceWu, footprintRadiusWu)) {{
        return {{ x: sx, z: sz, elevation: sampleTerraConaReliefElevation(sx, sz) }};
      }}
    }}
  }}
  return {{ x, z, elevation: Math.max(0.25, sampleTerraConaReliefElevation(x, z)) }};
}}

/** Canonical AtlasWorldHeightfieldSource driving the ONE shared 3D terrain mesh & ocean shoreline. */
export function buildTerraConaWorldHeightfieldSource(): AtlasWorldHeightfieldSource {{
  if (cachedSource) return cachedSource;
  const rootHeightfield: AtlasHeightfield = {{
    format: ATLAS_HEIGHTFIELD_FORMAT,
    version: ATLAS_HEIGHTFIELD_VERSION,
    assetRef: {{ kind: 'inline', version: 1 }},
    originX: 0,
    originZ: 0,
    cellSize: TERRA_CONA_RELIEF_CELL_SIZE,
    cols: TERRA_CONA_RELIEF_GRID_SIZE,
    rows: TERRA_CONA_RELIEF_GRID_SIZE,
    heights: terraConaReliefHeights(),
    waterLevel: TERRA_CONA_RELIEF_WATER_LEVEL,
  }};
  cachedSource = {{
    format: ATLAS_WORLD_TERRAIN_CHUNK_FORMAT,
    revisionKey: TERRA_CONA_RELIEF_REVISION_KEY,
    worldBounds: {{ minX: 0, minZ: 0, maxX: TERRA_CONA_RELIEF_WORLD_EXTENT, maxZ: TERRA_CONA_RELIEF_WORLD_EXTENT }},
    rootHeightfield,
    waterLevel: TERRA_CONA_RELIEF_WATER_LEVEL,
    detailSeed: 138608,
    overlays: [],
  }};
  return cachedSource;
}}
"""
    OUT_TS.write_text(ts, encoding="utf-8")
    print(f"Wrote {OUT_TS} ({OUT_TS.stat().st_size} bytes)")


if __name__ == "__main__":
    main()
