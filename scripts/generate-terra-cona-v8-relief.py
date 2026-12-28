#!/usr/bin/env python3
"""
Generate deterministic 256x256 3D relief heightfield + canonical biome grid from
public/terra-cona/terra-cona-world-map-v8-unlabeled.jpg projected at TRUE landscape
proportions (`1550 × 1210 wu` centered at `z ∈ [170..1380]` inside the `1550×1550`
world core, leaving `170 wu` deep ocean N & S -> 1.281:1 top-down, ~16:9 in diorama).

Outputs:
  - src/domains/world/terra-cona/terra-cona-v8-relief-data.ts (base64 grids, < 400 LOC)
  - src/domains/world/terra-cona/terra-cona-v8-relief.ts (pure TS domain module, < 250 LOC)
  - /tmp/terra-cona-v8-relief-debug.png (optional visual sanity preview)
"""
from __future__ import annotations

import base64
import re
from pathlib import Path
import numpy as np
from PIL import Image
from scipy import ndimage

ROOT = Path(__file__).resolve().parents[1]
IMG_PATH = ROOT / "public/terra-cona/terra-cona-world-map-v8-unlabeled.jpg"
WORLD_TS = ROOT / "src/domains/world/terra-cona/terra-cona-canonical-world.ts"
OUT_DATA_TS = ROOT / "src/domains/world/terra-cona/terra-cona-v8-relief-data.ts"
OUT_TS = ROOT / "src/domains/world/terra-cona/terra-cona-v8-relief.ts"

GRID = 256
DELTA_GRID = 128
WORLD_SCALE = 1.55
WORLD_EXTENT = 1550
MAP_Z_OFFSET = 170.0
MAP_Z_SPAN = 1210.0
WORLD_SPAN = 4450
OCEAN_MIN = -1450
OCEAN_MAX = 3000
WATER_BYTE = 25
LAND_STEP = 0.22
SEA_STEP = 0.5
REVISION_KEY = "terra-cona-v8-relief-6"


def build_embedded_canvas() -> tuple[np.ndarray, np.ndarray]:
    """Embed 1280×720 map cleanly into 256×256 world grid (`z ∈ [170..1380]`)."""
    im = Image.open(IMG_PATH).convert("RGB")
    map_rows = int(round((MAP_Z_SPAN / WORLD_EXTENT) * GRID))
    row_start = int(round((MAP_Z_OFFSET / WORLD_EXTENT) * GRID))
    row_end = row_start + map_rows

    im_resized = im.resize((GRID, map_rows), Image.Resampling.LANCZOS)
    canvas = np.zeros((GRID, GRID, 3), dtype=np.uint8)
    canvas[..., 0] = 6
    canvas[..., 1] = 28
    canvas[..., 2] = 56
    canvas[row_start:row_end, :, :] = np.asarray(im_resized)

    in_map = np.zeros((GRID, GRID), dtype=bool)
    in_map[row_start:row_end, :] = True
    return canvas, in_map


def classify_land_mask(rgb: np.ndarray, in_map: np.ndarray) -> np.ndarray:
    r = rgb[..., 0].astype(np.float32)
    g = rgb[..., 1].astype(np.float32)
    b = rgb[..., 2].astype(np.float32)

    deep_ocean = (b > r + 14.0) & (b > g + 4.0)
    cyan_halo = (b > r + 24.0) & (g > r + 14.0) & (b >= g - 12.0)
    dark_blue = (b > 22.0) & (r < 20.0) & (b > g * 1.1)
    blue_water = deep_ocean | cyan_halo | dark_blue
    land = (~blue_water) & in_map

    # Remove tiny speckled foam islands
    labeled, _ = ndimage.label(land)
    sizes = np.bincount(labeled.ravel())
    keep = sizes >= 14
    keep[0] = False
    land = keep[labeled]

    # Keep clean ocean border margin around all four sides
    land[:4, :] = False
    land[-4:, :] = False
    land[:, :4] = False
    land[:, -4:] = False
    land = ndimage.binary_closing(land, structure=np.ones((2, 2)))
    # Fill tiny dark-shadow speckles mistakenly classified as water (keep real ocean connected to border)
    water = ~land
    wlab, _ = ndimage.label(water)
    border_labels = set(np.unique(np.concatenate([wlab[0, :], wlab[-1, :], wlab[:, 0], wlab[:, -1]]))) - {0}
    w_sizes = np.bincount(wlab.ravel())
    small_inland_hole = (~np.isin(wlab, list(border_labels))) & (wlab > 0) & (w_sizes[wlab] < 40)
    land = land | small_inland_hole
    land = land & in_map
    land[:4, :] = False
    land[-4:, :] = False
    land[:, :4] = False
    land[:, -4:] = False
    return land


def build_relief_grid(rgb: np.ndarray, land: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
    r = rgb[..., 0].astype(np.float32) / 255.0
    g = rgb[..., 1].astype(np.float32) / 255.0
    b = rgb[..., 2].astype(np.float32) / 255.0
    lum = 0.299 * r + 0.587 * g + 0.114 * b

    dist_land = ndimage.distance_transform_edt(land)
    dist_sea = ndimage.distance_transform_edt(~land)

    sat = np.maximum(np.maximum(r, g), b) - np.minimum(np.minimum(r, g), b)
    snow_rock = np.clip((lum - 0.34) * 2.5, 0.0, 1.0) * np.clip((0.30 - sat) * 4.5, 0.0, 1.0)

    yy, xx = np.mgrid[0:GRID, 0:GRID]
    wx_wu = (xx + 0.5) / GRID * WORLD_EXTENT
    wz_wu = (yy + 0.5) / GRID * WORLD_EXTENT
    nx = wx_wu / WORLD_SCALE
    ny = (wz_wu - MAP_Z_OFFSET) / (MAP_Z_SPAN / 1000.0)

    # Tomarak volcanic massif (center 670, 362)
    volc_falloff = np.exp(-(((nx - 670.0) / 86.0) ** 2 + ((ny - 362.0) / 72.0) ** 2))
    volc_crater = np.exp(-(((nx - 666.0) / 14.0) ** 2 + ((ny - 350.0) / 12.0) ** 2))
    volc_rim = np.exp(-(((np.hypot((nx - 666.0) / 28.0, (ny - 350.0) / 24.0) - 1.0) / 0.38) ** 2))
    volc_mask = volc_falloff * np.clip((0.46 - lum) * 3.2 + 0.38, 0.0, 1.0)

    # Key canonical mountain ranges matched to Original Map
    alp_alpalan = np.exp(-(((nx - 200.0) / 58.0) ** 2 + ((ny - 210.0) / 92.0) ** 2))
    alp_nordgrat = np.exp(-(((nx - 420.0) / 145.0) ** 2 + ((ny - 48.0) / 36.0) ** 2))
    alp_kulria = np.exp(-(((nx - 692.0) / 78.0) ** 2 + ((ny - 658.0) / 28.0) ** 2))
    alp_dunkel = np.exp(-(((nx - 102.0) / 34.0) ** 2 + ((ny - 735.0) / 85.0) ** 2))

    lum_smooth = ndimage.gaussian_filter(lum, sigma=3.6)
    ridge = np.abs(lum - lum_smooth) * 4.8

    base_land = 0.42 + 6.0 * (1.0 - np.exp(-dist_land / 8.0))
    high_relief = (
        snow_rock * 36.0
        + ridge * (13.0 + 20.0 * volc_falloff + 12.0 * alp_alpalan + 12.0 * alp_nordgrat + 10.0 * alp_kulria + 8.0 * alp_dunkel) * np.clip(dist_land / 4.2, 0.0, 1.0)
        + volc_mask * 26.0
        + volc_rim * 12.0
        - volc_crater * 16.0
        + alp_alpalan * 14.0 * np.clip(dist_land / 4.0, 0.0, 1.0)
        + alp_nordgrat * 12.0 * np.clip(dist_land / 4.5, 0.0, 1.0)
        + alp_kulria * 11.0 * np.clip(dist_land / 3.5, 0.0, 1.0)
    )
    macro = (lum_smooth - 0.22) * 5.2 * np.clip(dist_land / 4.0, 0.0, 1.0)
    land_h = base_land + np.maximum(0.0, high_relief) + np.maximum(-1.4, macro)

    land_h_smooth = ndimage.gaussian_filter(np.where(land, land_h, 0.0), sigma=1.6)
    land_w = ndimage.gaussian_filter(land.astype(np.float32), sigma=1.6)
    land_h_norm = np.where(land, land_h_smooth / np.maximum(land_w, 1e-4), 0.0)
    shore_taper = np.clip(dist_land / 3.2, 0.0, 1.0)
    land_final = np.clip(0.35 + (land_h_norm - 0.35) * shore_taper, 0.35, 50.6)

    sea_final = -12.0 * (1.0 - np.exp(-dist_sea / 6.2))
    sea_final = np.clip(sea_final, -12.0, -0.25)

    elev = np.where(land, land_final, sea_final)
    sea_bytes = np.clip(np.round(WATER_BYTE + elev / SEA_STEP), 0, WATER_BYTE - 1).astype(np.uint8)
    land_bytes = np.clip(np.round(WATER_BYTE + elev / LAND_STEP), WATER_BYTE + 1, 255).astype(np.uint8)
    byte_grid = np.where(land, land_bytes, sea_bytes)
    return elev, byte_grid


def build_biome_grid(rgb: np.ndarray, land: np.ndarray, elev: np.ndarray, realms: list[tuple[str, str, float, float]]) -> np.ndarray:
    r = rgb[..., 0].astype(np.float32) / 255.0
    g = rgb[..., 1].astype(np.float32) / 255.0
    b = rgb[..., 2].astype(np.float32) / 255.0
    lum = 0.299 * r + 0.587 * g + 0.114 * b

    yy, xx = np.mgrid[0:GRID, 0:GRID]
    nx = ((xx + 0.5) / GRID * WORLD_EXTENT) / WORLD_SCALE
    ny = (((yy + 0.5) / GRID * WORLD_EXTENT) - MAP_Z_OFFSET) / (MAP_Z_SPAN / 1000.0)

    style_hint = np.full((GRID, GRID), 1, dtype=np.uint8)
    if realms:
        best_d2 = np.full((GRID, GRID), 1e12, dtype=np.float32)
        for name, style_pack, rx, ry in realms:
            d2 = (nx - rx) ** 2 + (ny - ry) ** 2
            closer = d2 < best_d2
            best_d2 = np.where(closer, d2, best_d2)
            code = 1
            if style_pack in ("desert-gulf", "west-africa"):
                code = 6
            elif style_pack == "orkland":
                code = 4
            elif name == "Fontana":
                code = 3
            elif style_pack == "mediterranean":
                code = 7
            elif style_pack in ("euro-canal", "japan-harbor", "elven-paris", "nordic-lakes", "latam-colonial"):
                code = 2
            style_hint = np.where(closer, code, style_hint)

    biome = np.where(land, style_hint, 6).astype(np.uint8)

    is_lush_green = (g > r + 0.03) & (g > b + 0.03)
    is_deep_forest = is_lush_green & (lum < 0.36)
    is_bright_meadow = is_lush_green & (lum >= 0.36)
    biome = np.where(land & is_bright_meadow & (style_hint != 3), 1, biome)
    biome = np.where(land & is_deep_forest & (style_hint != 3), 2, biome)

    is_warm_sand = (r > b + 0.14) & (g > b + 0.06) & (lum > 0.38)
    biome = np.where(land & is_warm_sand & (style_hint != 2), 6, biome)

    # Tomarak volcanic massif
    volc_zone = np.exp(-(((nx - 670.0) / 80.0) ** 2 + ((ny - 362.0) / 68.0) ** 2))
    biome = np.where(land & (volc_zone > 0.36) & (elev > 7.0), 4, biome)
    biome = np.where(land & (volc_zone > 0.56) & (elev > 14.0), 7, biome)

    # Mora See emerald swamp basin
    mora_zone = np.exp(-(((nx - 370.0) / 56.0) ** 2 + ((ny - 668.0) / 96.0) ** 2))
    biome = np.where(land & (mora_zone > 0.35), 3, biome)

    # Beach sand along coastlines
    biome = np.where(land & (elev < 1.2) & (style_hint != 3) & (style_hint != 4), 6, biome)

    # Elevation-driven rock cliffs & snow caps
    biome = np.where(land & (elev >= 22.0), 4, biome)
    biome = np.where(land & (elev >= 30.0), 5, biome)
    return biome


def wrap_b64(data: bytes) -> str:
    b64 = base64.b64encode(data).decode("ascii")
    lines = [b64[i : i + 512] for i in range(0, len(b64), 512)]
    return "\n".join(f"  '{ln}' +" for ln in lines[:-1]) + f"\n  '{lines[-1]}';"


def main() -> None:
    rgb, in_map = build_embedded_canvas()
    src = WORLD_TS.read_text(encoding="utf-8")
    realm_blocks = re.findall(
        r"name:\s*'([^']+)'[\s\S]*?stylePack:\s*'([^']+)'[\s\S]*?capitalX:\s*([0-9.]+),\s*capitalY:\s*([0-9.]+),",
        src,
    )
    realms = [(n, sp, float(cx), float(cy)) for n, sp, cx, cy in realm_blocks]

    land = classify_land_mask(rgb, in_map)
    elev, byte_grid = build_relief_grid(rgb, land)
    biome_grid = build_biome_grid(rgb, land, elev, realms)

    print(f"Grid {GRID}x{GRID}: land={land.mean()*100:.1f}%, min={elev.min():.2f}, max={elev.max():.2f}")

    # Debug sanity PNG
    dbg = np.zeros((GRID, GRID, 3), dtype=np.uint8)
    dbg[~land] = [20, 62, 110]
    norm_h = np.clip(elev / 40.0, 0.0, 1.0)
    dbg[land, 0] = (40 + norm_h[land] * 190).astype(np.uint8)
    dbg[land, 1] = (110 + norm_h[land] * 120).astype(np.uint8)
    dbg[land, 2] = (55 + norm_h[land] * 140).astype(np.uint8)
    Image.fromarray(dbg).save("/tmp/terra-cona-v8-relief-debug.png")

    caps = re.findall(
        r"capital:\s*'([^']+)'[\s\S]*?capitalX:\s*([0-9.]+),\s*capitalY:\s*([0-9.]+),",
        src,
    )
    sea_caps = []
    for cap, cx_s, cy_s in caps:
        cx, cy = float(cx_s), float(cy_s)
        wx = cx * WORLD_SCALE
        wz = MAP_Z_OFFSET + cy * (MAP_Z_SPAN / 1000.0)
        gx = max(0, min(GRID - 1, int(wx / WORLD_EXTENT * GRID)))
        gz = max(0, min(GRID - 1, int(wz / WORLD_EXTENT * GRID)))
        is_l = bool(land[gz, gx])
        if not is_l:
            sea_caps.append((cap, cx, cy, float(elev[gz, gx])))
        print(f"  [{'OK ' if is_l else 'SEA'}] {cap:14s} ({cx:5.1f},{cy:5.1f}) elev={elev[gz,gx]:5.2f} biome={biome_grid[gz,gx]}")
    if sea_caps:
        print(f"WARNING: {len(sea_caps)} capitals sit on sea pixel: {sea_caps}")

    data_ts = f"""/**
 * terra-cona-v8-relief-data — Base64-encoded {GRID}x{GRID} heightfield & biome bytes.
 * Location: src/domains/world/terra-cona/terra-cona-v8-relief-data.ts
 * Generated by: `python3 scripts/generate-terra-cona-v8-relief.py`
 */

export const TERRA_CONA_RELIEF_BYTES_BASE64 =
{wrap_b64(byte_grid.tobytes())}

export const TERRA_CONA_BIOME_BYTES_BASE64 =
{wrap_b64(biome_grid.tobytes())}
"""
    OUT_DATA_TS.write_text(data_ts, encoding="utf-8")

    ts = f"""/**
 * terra-cona-v8-relief — Deterministic {GRID}x{GRID} 3D heightfield, land mask & canonical
 * biome grid projected at true 1.281:1 landscape proportions (`1550×1210 wu`, `z ∈ [170..1380]`).
 * Location: src/domains/world/terra-cona/terra-cona-v8-relief.ts
 *
 * Pure domain — no React / Three.js / Host SDKs.
 * Regenerate with: `python3 scripts/generate-terra-cona-v8-relief.py`
 */
import {{
  emptyAtlasHeightfield,
  heightfieldContentFingerprint,
  sampleHeightfield,
  type AtlasHeightfield,
}} from '../atlas/atlas-heightfield';
import {{
  ATLAS_WORLD_TERRAIN_CHUNK_FORMAT,
  type AtlasWorldHeightfieldSource,
  type AtlasWorldTerrainBounds,
}} from '../atlas/atlas-world-terrain-chunks';
import {{ TERRA_CONA_WORLD_SCALE, applyTerraConaHydrologyElevation }} from './terra-cona-hydrology';
import {{ applyTerraConaVolcanoRelief }} from './terra-cona-volcano-relief';
import {{ TERRA_CONA_HEIGHTFIELD_PROJECTION_VERSION, migrateLegacyTerraConaHeightfield }} from './terra-cona-heightfield-migration';
import {{ TERRA_CONA_BIOME_BYTES_BASE64, TERRA_CONA_RELIEF_BYTES_BASE64 }} from './terra-cona-v8-relief-data';

export {{ TERRA_CONA_HEIGHTFIELD_PROJECTION_VERSION, TERRA_CONA_WORLD_SCALE }};

export const TERRA_CONA_RELIEF_GRID_SIZE = {GRID} as const;
export const TERRA_CONA_DELTA_GRID_SIZE = {DELTA_GRID} as const;
export const TERRA_CONA_RELIEF_WORLD_EXTENT = {WORLD_EXTENT} as const;
export const TERRA_CONA_RELIEF_CELL_SIZE = TERRA_CONA_RELIEF_WORLD_EXTENT / (TERRA_CONA_RELIEF_GRID_SIZE - 1);
export const TERRA_CONA_RELIEF_WATER_LEVEL = 0 as const;
export const TERRA_CONA_RELIEF_WATER_BYTE = {WATER_BYTE} as const;
export const TERRA_CONA_RELIEF_REVISION_KEY = '{REVISION_KEY}' as const;

export const TERRA_CONA_WORLD_BOUNDS: AtlasWorldTerrainBounds = {{
  minX: {OCEAN_MIN},
  minZ: {OCEAN_MIN},
  maxX: {OCEAN_MAX},
  maxZ: {OCEAN_MAX},
}} as const;
export const TERRA_CONA_WORLD_SPAN_EXTENT = {WORLD_SPAN} as const;
export const TERRA_CONA_DEFAULT_OCEAN_ELEVATION = -10 as const;

function decodeBase64(b64: string): Uint8Array {{
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i += 1) {{
    out[i] = bin.charCodeAt(i);
  }}
  return out;
}}

let cachedBytes: Uint8Array | null = null;
let cachedBiomeBytes: Uint8Array | null = null;
let cachedHeightsF32: Float32Array | null = null;
let cachedHeights: number[] | null = null;
let cachedDefaultSource: AtlasWorldHeightfieldSource | null = null;

function byteToElevationWu(byte: number): number {{
  if (byte < TERRA_CONA_RELIEF_WATER_BYTE) {{
    return (byte - TERRA_CONA_RELIEF_WATER_BYTE) * {SEA_STEP};
  }}
  if (byte === TERRA_CONA_RELIEF_WATER_BYTE) return 0;
  return (byte - TERRA_CONA_RELIEF_WATER_BYTE) * {LAND_STEP};
}}

function reliefBytes(): Uint8Array {{
  if (!cachedBytes) cachedBytes = decodeBase64(TERRA_CONA_RELIEF_BYTES_BASE64);
  return cachedBytes;
}}

function biomeBytes(): Uint8Array {{
  if (!cachedBiomeBytes) cachedBiomeBytes = decodeBase64(TERRA_CONA_BIOME_BYTES_BASE64);
  return cachedBiomeBytes;
}}

function ensureReliefHeightsF32(): Float32Array {{
  if (!cachedHeightsF32) {{
    const bytes = reliefBytes();
    const out = new Float32Array(bytes.length);
    for (let i = 0; i < bytes.length; i += 1) out[i] = byteToElevationWu(bytes[i]!);
    cachedHeightsF32 = out;
  }}
  return cachedHeightsF32;
}}

function catmullRom(p0: number, p1: number, p2: number, p3: number, t: number): number {{
  const t2 = t * t;
  const t3 = t2 * t;
  return (
    0.5 *
    (2 * p1 +
      (-p0 + p2) * t +
      (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 +
      (-p0 + 3 * p1 - 3 * p2 + p3) * t3)
  );
}}

function fastCoastWave(x: number, z: number): number {{
  const sx = x / TERRA_CONA_WORLD_SCALE;
  const sz = z / TERRA_CONA_WORLD_SCALE;
  return (
    Math.sin(sx * 0.13 + sz * 0.087) * 0.22 +
    Math.cos(sx * 0.21 - sz * 0.173) * 0.14 +
    Math.sin(sx * 0.37 + sz * 0.29) * 0.06
  );
}}

function mountainRidgeBoost(baseElev: number, x: number, z: number): number {{
  if (baseElev <= 9.5) return 0;
  const sx = x / TERRA_CONA_WORLD_SCALE;
  const sz = z / TERRA_CONA_WORLD_SCALE;
  const maskT = Math.min(1, (baseElev - 9.5) / 14.0);
  const mask = maskT * maskT * (3 - 2 * maskT);
  const r1 = 1 - Math.abs(Math.sin(sx * 0.052 + Math.cos(sz * 0.041) * 1.15));
  const r2 = 1 - Math.abs(Math.sin(sz * 0.094 - sx * 0.073 + r1 * 1.1));
  const r3 = 1 - Math.abs(Math.cos((sx + sz) * 0.145 - r2 * 0.8));
  const ridge = r1 * r1 * 0.56 + r2 * r2 * 0.30 + r3 * r3 * 0.14;
  return mask * (6.0 + ridge * 21.0 + (baseElev - 9.5) * 0.38) * 1.12;
}}

export function terraConaReliefHeights(): readonly number[] {{
  if (!cachedHeights) {{
    const f32 = ensureReliefHeightsF32();
    const out = new Array<number>(f32.length);
    for (let i = 0; i < f32.length; i += 1) out[i] = f32[i]!;
    cachedHeights = out;
  }}
  return cachedHeights;
}}

export function sampleTerraConaReliefElevation(x: number, z: number): number {{
  if (!Number.isFinite(x) || !Number.isFinite(z)) return -12;
  const max = TERRA_CONA_RELIEF_GRID_SIZE - 1;
  const s = TERRA_CONA_RELIEF_GRID_SIZE;
  const gx = Math.max(0, Math.min(max, (x / TERRA_CONA_RELIEF_WORLD_EXTENT) * max));
  const gz = Math.max(0, Math.min(max, (z / TERRA_CONA_RELIEF_WORLD_EXTENT) * max));
  const c1 = Math.floor(gx);
  const r1 = Math.floor(gz);
  const tx = gx - c1;
  const tz = gz - r1;
  const h = ensureReliefHeightsF32();
  const c0 = c1 > 0 ? c1 - 1 : 0;
  const c2 = c1 < max ? c1 + 1 : max;
  const c3 = c1 + 2 <= max ? c1 + 2 : max;
  const r0 = r1 > 0 ? r1 - 1 : 0;
  const r2 = r1 < max ? r1 + 1 : max;
  const r3 = r1 + 2 <= max ? r1 + 2 : max;
  const o0 = r0 * s;
  const o1 = r1 * s;
  const o2 = r2 * s;
  const o3 = r3 * s;
  const v0 = catmullRom(h[o0 + c0]!, h[o0 + c1]!, h[o0 + c2]!, h[o0 + c3]!, tx);
  const v1 = catmullRom(h[o1 + c0]!, h[o1 + c1]!, h[o1 + c2]!, h[o1 + c3]!, tx);
  const v2 = catmullRom(h[o2 + c0]!, h[o2 + c1]!, h[o2 + c2]!, h[o2 + c3]!, tx);
  const v3 = catmullRom(h[o3 + c0]!, h[o3 + c1]!, h[o3 + c2]!, h[o3 + c3]!, tx);
  let elev = catmullRom(v0, v1, v2, v3, tz);
  if (elev > -2.5 && elev < 3.5) {{
    const shoreAmt = 1 - Math.min(1, Math.abs(elev) / 3.0);
    elev += fastCoastWave(x, z) * shoreAmt;
  }}
  elev += mountainRidgeBoost(elev, x, z);
  return Math.max(-12.0, applyTerraConaVolcanoRelief(applyTerraConaHydrologyElevation(elev, x, z), x, z));
}}

export function sampleTerraConaBaseElevation(x: number, z: number): number {{
  if (!Number.isFinite(x) || !Number.isFinite(z)) return TERRA_CONA_DEFAULT_OCEAN_ELEVATION;
  if (x < 0 || x > TERRA_CONA_RELIEF_WORLD_EXTENT || z < 0 || z > TERRA_CONA_RELIEF_WORLD_EXTENT) {{
    return TERRA_CONA_DEFAULT_OCEAN_ELEVATION;
  }}
  const edge = Math.min(x, TERRA_CONA_RELIEF_WORLD_EXTENT - x, z, TERRA_CONA_RELIEF_WORLD_EXTENT - z);
  const core = sampleTerraConaReliefElevation(x, z);
  const edgeFadeWu = 24 * TERRA_CONA_WORLD_SCALE;
  if (edge >= edgeFadeWu) return core;
  const t = Math.max(0, Math.min(1, edge / edgeFadeWu));
  const s = t * t * (3 - 2 * t);
  return TERRA_CONA_DEFAULT_OCEAN_ELEVATION * (1 - s) + core * s;
}}

export function sampleTerraConaCanonicalBiomeCode(x: number, z: number): number {{
  if (!Number.isFinite(x) || !Number.isFinite(z)) return 1;
  if (x < 0 || x > TERRA_CONA_RELIEF_WORLD_EXTENT || z < 0 || z > TERRA_CONA_RELIEF_WORLD_EXTENT) {{
    return 1;
  }}
  const max = TERRA_CONA_RELIEF_GRID_SIZE - 1;
  const col = Math.max(0, Math.min(max, Math.round((x / TERRA_CONA_RELIEF_WORLD_EXTENT) * max)));
  const row = Math.max(0, Math.min(max, Math.round((z / TERRA_CONA_RELIEF_WORLD_EXTENT) * max)));
  const code = biomeBytes()[row * TERRA_CONA_RELIEF_GRID_SIZE + col] ?? 1;
  return code >= 1 && code <= 7 ? code : 1;
}}

export function emptyTerraConaDeltaHeightfield(): AtlasHeightfield {{
  return emptyAtlasHeightfield({{
    originX: TERRA_CONA_WORLD_BOUNDS.minX,
    originZ: TERRA_CONA_WORLD_BOUNDS.minZ,
    cols: TERRA_CONA_DELTA_GRID_SIZE,
    rows: TERRA_CONA_DELTA_GRID_SIZE,
    cellSize: TERRA_CONA_WORLD_SPAN_EXTENT / (TERRA_CONA_DELTA_GRID_SIZE - 1),
    waterLevel: TERRA_CONA_RELIEF_WATER_LEVEL,
    deltaMode: true,
    projectionVersion: TERRA_CONA_HEIGHTFIELD_PROJECTION_VERSION,
  }});
}}

export function sampleTerraConaCombinedElevation(
  userHf: AtlasHeightfield | null | undefined,
  x: number,
  z: number,
): number {{
  const base = sampleTerraConaBaseElevation(x, z);
  if (!userHf || userHf.biomeOnly) return base;
  const eff = migrateLegacyTerraConaHeightfield(userHf, emptyTerraConaDeltaHeightfield()) ?? userHf;
  return eff.deltaMode ? base + sampleHeightfield(eff, x, z) : sampleHeightfield(eff, x, z);
}}

export function isTerraConaLand(
  x: number,
  z: number,
  minClearanceWu = 0.25,
  footprintRadiusWu = 0,
): boolean {{
  const margin = 20 * TERRA_CONA_WORLD_SCALE;
  const maxCoord = TERRA_CONA_RELIEF_WORLD_EXTENT - margin;
  if (x < margin || x > maxCoord || z < margin || z > maxCoord) return false;
  if (sampleTerraConaReliefElevation(x, z) < TERRA_CONA_RELIEF_WATER_LEVEL + minClearanceWu) return false;
  if (footprintRadiusWu <= 0) return true;
  for (let i = 0; i < 8; i += 1) {{
    const a = (i * Math.PI) / 4;
    if (sampleTerraConaReliefElevation(x + Math.cos(a) * footprintRadiusWu, z + Math.sin(a) * footprintRadiusWu) < TERRA_CONA_RELIEF_WATER_LEVEL + minClearanceWu) {{
      return false;
    }}
  }}
  return true;
}}

export function findNearestTerraConaDryLand(
  x: number,
  z: number,
  maxSearchWu = 48 * TERRA_CONA_WORLD_SCALE,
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

export function buildTerraConaWorldHeightfieldSource(
  userHf?: AtlasHeightfield | null,
): AtlasWorldHeightfieldSource {{
  const hasUserEdit = Boolean(userHf && (userHf.deltaMode || userHf.biomeMask));
  if (!hasUserEdit && cachedDefaultSource) return cachedDefaultSource;
  const tmpl = emptyTerraConaDeltaHeightfield();
  const eff = userHf && hasUserEdit ? (migrateLegacyTerraConaHeightfield(userHf, tmpl) ?? tmpl) : tmpl;
  const fp = hasUserEdit ? heightfieldContentFingerprint(eff) : 'base';
  const worldBounds: AtlasWorldTerrainBounds = hasUserEdit
    ? {{
        minX: Math.min(TERRA_CONA_WORLD_BOUNDS.minX, eff.originX),
        minZ: Math.min(TERRA_CONA_WORLD_BOUNDS.minZ, eff.originZ),
        maxX: Math.max(TERRA_CONA_WORLD_BOUNDS.maxX, eff.originX + (eff.cols - 1) * eff.cellSize),
        maxZ: Math.max(TERRA_CONA_WORLD_BOUNDS.maxZ, eff.originZ + (eff.rows - 1) * eff.cellSize),
      }}
    : TERRA_CONA_WORLD_BOUNDS;
  const source: AtlasWorldHeightfieldSource = {{
    format: ATLAS_WORLD_TERRAIN_CHUNK_FORMAT,
    revisionKey: `${{TERRA_CONA_RELIEF_REVISION_KEY}}:${{fp}}`,
    worldBounds,
    rootHeightfield: eff,
    waterLevel: TERRA_CONA_RELIEF_WATER_LEVEL,
    detailSeed: 138608,
    overlays: [],
    baseRelief: {{
      bounds: {{ minX: 0, minZ: 0, maxX: TERRA_CONA_RELIEF_WORLD_EXTENT, maxZ: TERRA_CONA_RELIEF_WORLD_EXTENT }},
      sampleElevation: sampleTerraConaBaseElevation,
      sampleBiomeCode: sampleTerraConaCanonicalBiomeCode,
      defaultOceanElevation: TERRA_CONA_DEFAULT_OCEAN_ELEVATION,
    }},
  }};
  if (!hasUserEdit) cachedDefaultSource = source;
  return source;
}}
"""
    OUT_TS.write_text(ts, encoding="utf-8")
    print(f"Wrote {OUT_DATA_TS} ({OUT_DATA_TS.stat().st_size} B) and {OUT_TS} ({OUT_TS.stat().st_size} B)")


if __name__ == "__main__":
    main()
