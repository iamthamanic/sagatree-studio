#!/usr/bin/env python3
"""
Generate deterministic 128x128 3D relief heightfield + canonical biome grid from
public/terra-cona/terra-cona-world-map-v8-unlabeled.jpg for the expandable
3400x3400 Terra Cona 3D world (`[-1200..+2200]`).

Outputs:
  - src/domains/world/auenwelt/terra-cona-v8-relief.ts (pure TS domain data + helpers)
  - /tmp/terra-cona-v8-relief-debug.png (optional visual sanity preview)

Height byte encoding:
  - 0..24   : submerged seabed (-12.0 wu .. -0.5 wu, smooth bathymetry via EDT)
  - 25      : exact waterline (0.0 wu)
  - 26..255 : land elevation (+0.22 wu .. +50.6 wu, dramatic alpine peaks & volcanoes)

Biome code encoding (matches `ATLAS_TERRAIN_BIOME_PALETTE`):
  - 1: gras (lush meadow / steppe)
  - 2: wald (forest / moss / jungle)
  - 3: sumpf (swamp / marsh / lagoon)
  - 4: fels (rock / cliff / volcanic massif)
  - 5: schnee (alpine snow peaks)
  - 6: sand (desert / dunes / warm shore)
  - 7: erde (arid earth / Mediterranean / volcanic ash)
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
WORLD_TS = ROOT / "src/domains/world/auenwelt/terra-cona-canonical-world.ts"
OUT_TS = ROOT / "src/domains/world/auenwelt/terra-cona-v8-relief.ts"
GRID = 128
WATER_BYTE = 25
LAND_STEP = 0.22  # 230 * 0.22 = +50.6 wu max (+ dramatic peaks & volcanoes)
SEA_STEP = 0.5


def classify_land_mask(rgb: np.ndarray) -> np.ndarray:
    """Segment land vs ocean/lake/coastal-glow on the painted v8 Terra Cona map."""
    r = rgb[..., 0].astype(np.float32)
    g = rgb[..., 1].astype(np.float32)
    b = rgb[..., 2].astype(np.float32)

    deep_ocean = (b > r + 14.0) & (b > g + 4.0)
    cyan_halo = (b > r + 24.0) & (g > r + 14.0) & (b >= g - 12.0)
    dark_blue = (b > 22.0) & (r < 20.0) & (b > g * 1.1)
    blue_water = deep_ocean | cyan_halo | dark_blue
    land = ~blue_water

    labeled, _ = ndimage.label(land)
    sizes = np.bincount(labeled.ravel())
    keep = sizes >= 4
    keep[0] = False
    land = keep[labeled]

    land[:2, :] = False
    land[-2:, :] = False
    land[:, :2] = False
    land[:, -2:] = False
    land = ndimage.binary_closing(land, structure=np.ones((2, 2)))
    land[:2, :] = False
    land[-2:, :] = False
    land[:, :2] = False
    land[:, -2:] = False
    return land


def build_relief_grid(rgb: np.ndarray, land: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
    """Build dramatic continuous elevation in world units [-12..+50.6] plus byte grid [0..255]."""
    r = rgb[..., 0].astype(np.float32) / 255.0
    g = rgb[..., 1].astype(np.float32) / 255.0
    b = rgb[..., 2].astype(np.float32) / 255.0
    lum = 0.299 * r + 0.587 * g + 0.114 * b

    dist_land = ndimage.distance_transform_edt(land)
    dist_sea = ndimage.distance_transform_edt(~land)

    sat = np.maximum(np.maximum(r, g), b) - np.minimum(np.minimum(r, g), b)
    snow_rock = np.clip((lum - 0.34) * 2.5, 0.0, 1.0) * np.clip((0.30 - sat) * 4.5, 0.0, 1.0)

    yy, xx = np.mgrid[0:GRID, 0:GRID]
    wx = (xx + 0.5) / GRID * 1000.0
    wz = (yy + 0.5) / GRID * 1000.0

    # Dramatic volcanic calderas (eastern Ledir volcano + Warnock/Biton Axa + Shima Bay peak)
    volc_falloff = np.exp(-(((wx - 676.0) / 88.0) ** 2 + ((wz - 365.0) / 68.0) ** 2))
    volc_crater = np.exp(-(((wx - 672.0) / 14.0) ** 2 + ((wz - 352.0) / 12.0) ** 2))
    volc_rim = np.exp(-(((np.hypot((wx - 672.0) / 28.0, (wz - 352.0) / 24.0) - 1.0) / 0.38) ** 2))
    volc_mask = volc_falloff * np.clip((0.46 - lum) * 3.2 + 0.38, 0.0, 1.0)

    # Secondary alpine ranges (northern Raudanor/Nurgond + southern/central ridges)
    alp_north = np.exp(-(((wx - 285.0) / 135.0) ** 2 + ((wz - 115.0) / 52.0) ** 2))
    alp_east = np.exp(-(((wx - 820.0) / 95.0) ** 2 + ((wz - 250.0) / 70.0) ** 2))
    shima_peak = np.exp(-(((wx - 845.0) / 38.0) ** 2 + ((wz - 525.0) / 34.0) ** 2))

    lum_smooth = ndimage.gaussian_filter(lum, sigma=2.4)
    ridge = np.abs(lum - lum_smooth) * 4.8

    # Lush rolling lowlands (+0.35 -> +6.8 wu) with distinct mountain rises (+20 -> +50 wu)
    base_land = 0.35 + 5.8 * (1.0 - np.exp(-dist_land / 4.0))
    high_relief = (
        snow_rock * 36.0
        + ridge * (15.0 + 22.0 * volc_falloff + 14.0 * alp_north + 10.0 * alp_east) * np.clip(dist_land / 2.2, 0.0, 1.0)
        + volc_mask * 28.0
        + volc_rim * 14.0
        - volc_crater * 18.0
        + alp_north * 14.0 * np.clip(dist_land / 3.0, 0.0, 1.0)
        + shima_peak * 16.0 * np.clip(dist_land / 2.0, 0.0, 1.0)
    )
    macro = (lum_smooth - 0.22) * 5.8 * np.clip(dist_land / 2.2, 0.0, 1.0)
    land_h = base_land + np.maximum(0.0, high_relief) + np.maximum(-1.4, macro)

    land_h_smooth = ndimage.gaussian_filter(np.where(land, land_h, 0.0), sigma=1.05)
    land_w = ndimage.gaussian_filter(land.astype(np.float32), sigma=1.05)
    land_h_norm = np.where(land, land_h_smooth / np.maximum(land_w, 1e-4), 0.0)
    shore_taper = np.clip(dist_land / 1.75, 0.0, 1.0)
    land_final = np.clip(0.32 + (land_h_norm - 0.32) * shore_taper, 0.32, 50.6)

    sea_final = -12.0 * (1.0 - np.exp(-dist_sea / 3.2))
    sea_final = np.clip(sea_final, -12.0, -0.25)

    elev = np.where(land, land_final, sea_final)

    sea_bytes = np.clip(np.round(WATER_BYTE + elev / SEA_STEP), 0, WATER_BYTE - 1).astype(np.uint8)
    land_bytes = np.clip(np.round(WATER_BYTE + elev / LAND_STEP), WATER_BYTE + 1, 255).astype(np.uint8)
    byte_grid = np.where(land, land_bytes, sea_bytes)
    return elev, byte_grid


def build_biome_grid(rgb: np.ndarray, land: np.ndarray, elev: np.ndarray, realms: list[tuple[str, str, float, float]]) -> np.ndarray:
    """
    Build deterministic canonical 128x128 biome codes (1..7):
      1=gras, 2=wald, 3=sumpf, 4=fels, 5=schnee, 6=sand, 7=erde
    Combines painted map color cues with canonical realm biome hints + elevation/slope.
    """
    r = rgb[..., 0].astype(np.float32) / 255.0
    g = rgb[..., 1].astype(np.float32) / 255.0
    b = rgb[..., 2].astype(np.float32) / 255.0
    lum = 0.299 * r + 0.587 * g + 0.114 * b

    yy, xx = np.mgrid[0:GRID, 0:GRID]
    wx = (xx + 0.5) / GRID * 1000.0
    wz = (yy + 0.5) / GRID * 1000.0

    # Nearest realm center in world coordinates for regional biome authenticity
    style_hint = np.full((GRID, GRID), 1, dtype=np.uint8)
    if realms:
        best_d2 = np.full((GRID, GRID), 1e12, dtype=np.float32)
        for name, style_pack, rx, rz in realms:
            d2 = (wx - rx) ** 2 + (wz - rz) ** 2
            closer = d2 < best_d2
            best_d2 = np.where(closer, d2, best_d2)
            code = 1
            if style_pack in ("desert-gulf", "west-africa"):
                code = 6  # sand
            elif style_pack in ("orkland",):
                code = 4  # fels (volcanic basalt)
            elif name == "Fontana":
                code = 3  # sumpf (lagoon/swamp)
            elif style_pack in ("mediterranean",):
                code = 7  # erde (warm sunlit earth/maquis)
            elif style_pack in ("euro-canal", "japan-harbor", "elven-paris", "nordic-lakes"):
                code = 2  # wald (lush forested realms)
            elif style_pack in ("latam-colonial",):
                code = 2  # tropical forest
            style_hint = np.where(closer, code, style_hint)

    biome = np.full((GRID, GRID), 1, dtype=np.uint8)  # default gras

    # Apply regional base first on land
    biome = np.where(land, style_hint, 6)  # submerged sea floor defaults to sand

    # Override strongly green painted regions to wald / gras
    is_lush_green = (g > r + 0.03) & (g > b + 0.03)
    is_deep_forest = is_lush_green & (lum < 0.36)
    is_bright_meadow = is_lush_green & (lum >= 0.36)
    biome = np.where(land & is_bright_meadow & (style_hint != 3), 1, biome)
    biome = np.where(land & is_deep_forest & (style_hint != 3), 2, biome)

    # Warm golden desert / arid pixels
    is_warm_sand = (r > b + 0.14) & (g > b + 0.06) & (lum > 0.38)
    biome = np.where(land & is_warm_sand & (style_hint != 2), 6, biome)

    # Eastern volcanic massif around Ledir/Deburis & Warnock (Biton Axa)
    volc_zone = np.exp(-(((wx - 676.0) / 76.0) ** 2 + ((wz - 365.0) / 58.0) ** 2))
    biome = np.where(land & (volc_zone > 0.38) & (elev > 8.0), 4, biome)
    biome = np.where(land & (volc_zone > 0.55) & (elev > 16.0), 7, biome)
    biton_volc = np.exp(-(((wx - 683.4) / 68.0) ** 2 + ((wz - 581.1) / 56.0) ** 2))
    biome = np.where(land & (biton_volc > 0.42), 4, biome)
    biome = np.where(land & (biton_volc > 0.68), 7, biome)

    # Subtle sunlit beach sand right at the shoreline (elev < 1.15 wu)
    biome = np.where(land & (elev < 1.15) & (style_hint != 3) & (style_hint != 4), 6, biome)

    # Elevation-driven rock cliffs & alpine snow peaks (real 3D relief readability!)
    biome = np.where(land & (elev >= 22.0), 4, biome)
    biome = np.where(land & (elev >= 30.0), 5, biome)

    return biome


def main() -> None:
    im = Image.open(IMG_PATH).convert("RGB")
    im_small = im.resize((GRID, GRID), Image.Resampling.LANCZOS)
    rgb = np.asarray(im_small)

    src = WORLD_TS.read_text(encoding="utf-8")
    realm_blocks = re.findall(
        r"name:\s*'([^']+)'[\s\S]*?stylePack:\s*'([^']+)'[\s\S]*?capitalX:\s*([0-9.]+),\s*capitalY:\s*([0-9.]+),",
        src,
    )
    realms = [(n, sp, float(cx), float(cy)) for n, sp, cx, cy in realm_blocks]

    land = classify_land_mask(rgb)
    elev, byte_grid = build_relief_grid(rgb, land)
    biome_grid = build_biome_grid(rgb, land, elev, realms)

    land_frac = float(land.mean())
    counts = {c: int((biome_grid[land] == c).sum()) for c in range(1, 8)}
    print(
        f"Grid {GRID}x{GRID}: land={land_frac*100:.1f}%, "
        f"minElev={elev.min():.2f}, maxElev={elev.max():.2f}, biomes={counts}"
    )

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
        bc = int(biome_grid[gz, gx])
        flag = "OK " if is_l else "SEA"
        print(f"  [{flag}] {cap:18s} ({float(cx):5.1f},{float(cy):5.1f}) elev={e:5.2f} biome={bc}")

    def wrap_b64(data: bytes) -> str:
        b64 = base64.b64encode(data).decode("ascii")
        lines = [b64[i : i + 96] for i in range(0, len(b64), 96)]
        return "\n".join(f"  '{ln}' +" for ln in lines[:-1]) + f"\n  '{lines[-1]}';"

    relief_b64 = wrap_b64(byte_grid.tobytes())
    biome_b64 = wrap_b64(biome_grid.tobytes())

    ts = f"""/**
 * terra-cona-v8-relief — Deterministic {GRID}x{GRID} 3D heightfield, land mask & canonical
 * biome grid for the expandable 3400x3400 Terra Cona 3D world (`[-1200..+2200]`).
 * Location: src/domains/world/auenwelt/terra-cona-v8-relief.ts
 *
 * Pure domain — no React / Three.js / Host SDKs.
 * Regenerate with: `python3 scripts/generate-terra-cona-v8-relief.py`
 */
import {{
  ATLAS_HEIGHTFIELD_FORMAT,
  ATLAS_HEIGHTFIELD_VERSION,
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

export const TERRA_CONA_RELIEF_GRID_SIZE = {GRID} as const;
export const TERRA_CONA_RELIEF_WORLD_EXTENT = 1000 as const;
export const TERRA_CONA_RELIEF_CELL_SIZE = TERRA_CONA_RELIEF_WORLD_EXTENT / (TERRA_CONA_RELIEF_GRID_SIZE - 1);
export const TERRA_CONA_RELIEF_WATER_LEVEL = 0 as const;
export const TERRA_CONA_RELIEF_WATER_BYTE = {WATER_BYTE} as const;
export const TERRA_CONA_RELIEF_REVISION_KEY = 'terra-cona-v8-relief-2' as const;

/** Expandable 3400x3400 world bounds giving Terra Cona wide open 3D ocean for new islands/continents. */
export const TERRA_CONA_WORLD_BOUNDS: AtlasWorldTerrainBounds = {{
  minX: -1200,
  minZ: -1200,
  maxX: 2200,
  maxZ: 2200,
}} as const;
export const TERRA_CONA_WORLD_SPAN_EXTENT = 3400 as const;
export const TERRA_CONA_DEFAULT_OCEAN_ELEVATION = -10 as const;

const RELIEF_BYTES_BASE64 =
{relief_b64}

const BIOME_BYTES_BASE64 =
{biome_b64}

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
  if (!cachedBytes) {{
    cachedBytes = decodeBase64(RELIEF_BYTES_BASE64);
  }}
  return cachedBytes;
}}

function biomeBytes(): Uint8Array {{
  if (!cachedBiomeBytes) {{
    cachedBiomeBytes = decodeBase64(BIOME_BYTES_BASE64);
  }}
  return cachedBiomeBytes;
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

/** Bilinear terrain elevation (world units) inside Terra Cona core `[0..1000]` (clamped). */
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

/** Base elevation across the entire expandable `3400x3400` ocean/continent world (`-10` outside `[0..1000]`). */
export function sampleTerraConaBaseElevation(x: number, z: number): number {{
  if (!Number.isFinite(x) || !Number.isFinite(z)) return TERRA_CONA_DEFAULT_OCEAN_ELEVATION;
  if (x < 0 || x > TERRA_CONA_RELIEF_WORLD_EXTENT || z < 0 || z > TERRA_CONA_RELIEF_WORLD_EXTENT) {{
    return TERRA_CONA_DEFAULT_OCEAN_ELEVATION;
  }}
  const edge = Math.min(
    x,
    TERRA_CONA_RELIEF_WORLD_EXTENT - x,
    z,
    TERRA_CONA_RELIEF_WORLD_EXTENT - z,
  );
  const core = sampleTerraConaReliefElevation(x, z);
  if (edge >= 24) return core;
  const t = Math.max(0, Math.min(1, edge / 24));
  const s = t * t * (3 - 2 * t);
  return TERRA_CONA_DEFAULT_OCEAN_ELEVATION * (1 - s) + core * s;
}}

/** Canonical biome code (1..7) across `3400x3400`; newly raised outer-ocean islands default to gras (1). */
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

/** Empty additive delta heightfield covering the full expandable `3400x3400` Terra Cona world. */
export function emptyTerraConaDeltaHeightfield(): AtlasHeightfield {{
  return emptyAtlasHeightfield({{
    originX: TERRA_CONA_WORLD_BOUNDS.minX,
    originZ: TERRA_CONA_WORLD_BOUNDS.minZ,
    cols: TERRA_CONA_RELIEF_GRID_SIZE,
    rows: TERRA_CONA_RELIEF_GRID_SIZE,
    cellSize: TERRA_CONA_WORLD_SPAN_EXTENT / (TERRA_CONA_RELIEF_GRID_SIZE - 1),
    waterLevel: TERRA_CONA_RELIEF_WATER_LEVEL,
    deltaMode: true,
  }});
}}

/** Combined canonical + user-sculpted elevation at `(x, z)` across the expandable world. */
export function sampleTerraConaCombinedElevation(
  userHf: AtlasHeightfield | null | undefined,
  x: number,
  z: number,
): number {{
  const base = sampleTerraConaBaseElevation(x, z);
  if (!userHf || userHf.biomeOnly) return base;
  if (userHf.deltaMode) return base + sampleHeightfield(userHf, x, z);
  return sampleHeightfield(userHf, x, z);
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

/**
 * Canonical AtlasWorldHeightfieldSource driving the ONE shared 3D terrain mesh & ocean shoreline.
 * Composes the expandable `3400x3400` ocean, Terra Cona `128x128` relief + biome grid, and any
 * user-sculpted `deltaMode` heightfield / painted biome masks seamlessly.
 */
export function buildTerraConaWorldHeightfieldSource(
  userHf?: AtlasHeightfield | null,
): AtlasWorldHeightfieldSource {{
  const hasUserEdit = Boolean(userHf && (userHf.deltaMode || userHf.biomeMask));
  if (!hasUserEdit && cachedDefaultSource) return cachedDefaultSource;

  const rootHeightfield = userHf && hasUserEdit ? userHf : emptyTerraConaDeltaHeightfield();
  const fp = userHf && hasUserEdit ? heightfieldContentFingerprint(userHf) : 'base';
  const source: AtlasWorldHeightfieldSource = {{
    format: ATLAS_WORLD_TERRAIN_CHUNK_FORMAT,
    revisionKey: `${{TERRA_CONA_RELIEF_REVISION_KEY}}:${{fp}}`,
    worldBounds: TERRA_CONA_WORLD_BOUNDS,
    rootHeightfield,
    waterLevel: TERRA_CONA_RELIEF_WATER_LEVEL,
    detailSeed: 138608,
    overlays: [],
    baseRelief: {{
      bounds: {{
        minX: 0,
        minZ: 0,
        maxX: TERRA_CONA_RELIEF_WORLD_EXTENT,
        maxZ: TERRA_CONA_RELIEF_WORLD_EXTENT,
      }},
      sampleElevation: sampleTerraConaBaseElevation,
      sampleBiomeCode: sampleTerraConaCanonicalBiomeCode,
      defaultOceanElevation: TERRA_CONA_DEFAULT_OCEAN_ELEVATION,
    }},
  }};
  if (!hasUserEdit) {{
    cachedDefaultSource = source;
  }}
  return source;
}}
"""
    OUT_TS.write_text(ts, encoding="utf-8")
    print(f"Wrote {OUT_TS} ({OUT_TS.stat().st_size} bytes)")


if __name__ == "__main__":
    main()
