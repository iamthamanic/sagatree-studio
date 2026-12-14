/**
 * atlas-procedural-materials — ATL3-M01 (#1297) pure deterministic PBR material recipes & CPU channels.
 * Location: src/domains/world/atlas/atlas-procedural-materials.ts
 *
 * Pure domain — zero React, Three.js, DOM Canvas, or Host SDK imports.
 * Defines material categories, seeded variants (>=2 per category), UV/texel-density
 * contracts, `lite`/`balanced`/`high` quality tiers, seamless periodic CPU texture
 * synthesis (albedo, normal, roughness, height), terrain biome/slope/altitude/wetness
 * blending, and fail-closed World/Owner/Visibility cache scoping.
 */

import {
  ATLAS_TERRAIN_BIOME_PALETTE,
  type AtlasBiomeBlendSample,
} from './atlas-biome-brush';
import type { AtlasGraphicsPresetId } from './atlas-renderer-target';

export const ATLAS_MATERIAL_CATEGORIES = ['terrain', 'tree', 'building', 'dungeon'] as const;
export type AtlasMaterialCategory = (typeof ATLAS_MATERIAL_CATEGORIES)[number];

export const ATLAS_MATERIAL_CHANNELS = ['albedo', 'normal', 'roughness', 'height'] as const;
export type AtlasMaterialChannel = (typeof ATLAS_MATERIAL_CHANNELS)[number];

export const ATLAS_PBR_SURFACE_KINDS = [
  'grass',
  'dirt',
  'moss',
  'rock',
  'snow',
  'sand',
  'gravel',
  'cobble',
  'wall',
  'plaster',
  'wood',
  'roofTile',
  'roofSlate',
  'roofMoss',
  'fabric',
] as const;
export type AtlasPbrSurfaceKind = (typeof ATLAS_PBR_SURFACE_KINDS)[number];

export type AtlasTerrainMaterialVariant =
  | 'temperate-meadow'
  | 'highland-moor'
  | 'arid-steppe'
  | 'alpine-frost';

export type AtlasTreeMaterialVariant = 'oak-canopy' | 'birch-grove' | 'pine-conifer';

export type AtlasBuildingMaterialVariant =
  | 'timber-moss'
  | 'plaster-terracotta'
  | 'stone-slate';

export type AtlasDungeonMaterialVariant =
  | 'ancient-ashlar'
  | 'mossy-crypt'
  | 'basalt-forge'
  | 'frost-vault';

export type AtlasMaterialVariantByCategory = {
  readonly terrain: AtlasTerrainMaterialVariant;
  readonly tree: AtlasTreeMaterialVariant;
  readonly building: AtlasBuildingMaterialVariant;
  readonly dungeon: AtlasDungeonMaterialVariant;
};

export type AtlasMaterialVariantId =
  AtlasMaterialVariantByCategory[keyof AtlasMaterialVariantByCategory];

export const ATLAS_MATERIAL_VARIANTS: {
  readonly [K in AtlasMaterialCategory]: readonly AtlasMaterialVariantByCategory[K][];
} = {
  terrain: ['temperate-meadow', 'highland-moor', 'arid-steppe', 'alpine-frost'],
  tree: ['oak-canopy', 'birch-grove', 'pine-conifer'],
  building: ['timber-moss', 'plaster-terracotta', 'stone-slate'],
  dungeon: ['ancient-ashlar', 'mossy-crypt', 'basalt-forge', 'frost-vault'],
} as const;

export type AtlasMaterialQualityTier = {
  readonly presetId: AtlasGraphicsPresetId;
  readonly resolution: number;
  readonly anisotropy: number;
  readonly mipmaps: boolean;
  readonly enableNormalMap: boolean;
  readonly enableRoughnessMap: boolean;
  readonly enableBumpMap: boolean;
  readonly enableTerrainDetailShader: boolean;
  readonly maxCacheBytes: number;
  readonly maxEntries: number;
};

const QUALITY_TIERS: Readonly<Record<AtlasGraphicsPresetId, AtlasMaterialQualityTier>> = {
  high: {
    presetId: 'high',
    resolution: 512,
    anisotropy: 8,
    mipmaps: true,
    enableNormalMap: true,
    enableRoughnessMap: true,
    enableBumpMap: false,
    enableTerrainDetailShader: true,
    maxCacheBytes: 96 * 1024 * 1024,
    maxEntries: 64,
  },
  balanced: {
    presetId: 'balanced',
    resolution: 256,
    anisotropy: 4,
    mipmaps: true,
    enableNormalMap: true,
    enableRoughnessMap: true,
    enableBumpMap: false,
    enableTerrainDetailShader: true,
    maxCacheBytes: 48 * 1024 * 1024,
    maxEntries: 48,
  },
  lite: {
    presetId: 'lite',
    resolution: 64,
    anisotropy: 1,
    mipmaps: false,
    enableNormalMap: false,
    enableRoughnessMap: false,
    enableBumpMap: false,
    enableTerrainDetailShader: false,
    maxCacheBytes: 4 * 1024 * 1024,
    maxEntries: 24,
  },
};

export function resolveAtlasMaterialQualityTier(
  presetId: AtlasGraphicsPresetId,
): AtlasMaterialQualityTier {
  return QUALITY_TIERS[presetId];
}

export type AtlasMaterialUvContract = {
  readonly resolutionPx: number;
  readonly worldUnitsPerTile: number;
  readonly texelsPerWorldUnit: number;
  readonly srgbAlbedo: true;
  readonly linearDataChannels: true;
  readonly repeatWrap: true;
};

export function computeAtlasTexelDensity(
  resolutionPx: number,
  worldUnitsPerTile: number,
): AtlasMaterialUvContract {
  const safeRes = Math.max(16, Math.round(resolutionPx));
  const safeTile = Math.max(1, worldUnitsPerTile);
  return {
    resolutionPx: safeRes,
    worldUnitsPerTile: safeTile,
    texelsPerWorldUnit: Number((safeRes / safeTile).toFixed(4)),
    srgbAlbedo: true,
    linearDataChannels: true,
    repeatWrap: true,
  };
}

export type AtlasMaterialRecipe = {
  readonly category: AtlasMaterialCategory;
  readonly variant: AtlasMaterialVariantId;
  readonly primaryKind: AtlasPbrSurfaceKind;
  readonly secondaryKind: AtlasPbrSurfaceKind;
  readonly seedNumber: number;
  readonly tintHex: string;
  readonly secondaryTintHex: string;
  readonly roughnessBias: number;
  readonly normalStrength: number;
  readonly bumpScale: number;
  readonly uv: AtlasMaterialUvContract;
  readonly presetId: AtlasGraphicsPresetId;
};

export type AtlasMaterialVisibility = 'gm' | 'player';

export type AtlasMaterialCacheScope = {
  readonly worldId: string;
  readonly ownerId?: string | null;
  readonly visibility: AtlasMaterialVisibility;
  readonly sagaPublicId?: string | null;
};

type Rgb = readonly [number, number, number];

type VariantSpec = {
  readonly primaryKind: AtlasPbrSurfaceKind;
  readonly secondaryKind: AtlasPbrSurfaceKind;
  readonly tintHex: string;
  readonly secondaryTintHex: string;
  readonly roughnessBias: number;
  readonly normalStrength: number;
  readonly defaultTileWu: number;
};

const VARIANT_SPECS: Readonly<Record<AtlasMaterialVariantId, VariantSpec>> = {
  'temperate-meadow': {
    primaryKind: 'grass',
    secondaryKind: 'rock',
    tintHex: '#ffffff',
    secondaryTintHex: '#848a80',
    roughnessBias: 0,
    normalStrength: 0.72,
    defaultTileWu: 74,
  },
  'highland-moor': {
    primaryKind: 'moss',
    secondaryKind: 'dirt',
    tintHex: '#c8d6a8',
    secondaryTintHex: '#7e7054',
    roughnessBias: 0.04,
    normalStrength: 0.78,
    defaultTileWu: 68,
  },
  'arid-steppe': {
    primaryKind: 'sand',
    secondaryKind: 'gravel',
    tintHex: '#e6d3a6',
    secondaryTintHex: '#b89464',
    roughnessBias: -0.04,
    normalStrength: 0.68,
    defaultTileWu: 64,
  },
  'alpine-frost': {
    primaryKind: 'snow',
    secondaryKind: 'rock',
    tintHex: '#eaf2f7',
    secondaryTintHex: '#7d8a96',
    roughnessBias: -0.1,
    normalStrength: 0.62,
    defaultTileWu: 72,
  },
  'oak-canopy': {
    primaryKind: 'moss',
    secondaryKind: 'wood',
    tintHex: '#6fa45f',
    secondaryTintHex: '#63462f',
    roughnessBias: 0.02,
    normalStrength: 0.6,
    defaultTileWu: 16,
  },
  'birch-grove': {
    primaryKind: 'moss',
    secondaryKind: 'plaster',
    tintHex: '#a1ca72',
    secondaryTintHex: '#dfd8c8',
    roughnessBias: 0,
    normalStrength: 0.54,
    defaultTileWu: 15,
  },
  'pine-conifer': {
    primaryKind: 'moss',
    secondaryKind: 'wood',
    tintHex: '#3f7356',
    secondaryTintHex: '#4f3827',
    roughnessBias: 0.04,
    normalStrength: 0.66,
    defaultTileWu: 16,
  },
  'timber-moss': {
    primaryKind: 'roofMoss',
    secondaryKind: 'wood',
    tintHex: '#a5bd88',
    secondaryTintHex: '#c8986b',
    roughnessBias: 0.02,
    normalStrength: 0.82,
    defaultTileWu: 16,
  },
  'plaster-terracotta': {
    primaryKind: 'roofTile',
    secondaryKind: 'plaster',
    tintHex: '#e69b78',
    secondaryTintHex: '#f2e3c7',
    roughnessBias: -0.02,
    normalStrength: 0.86,
    defaultTileWu: 18,
  },
  'stone-slate': {
    primaryKind: 'roofSlate',
    secondaryKind: 'wall',
    tintHex: '#90a3b5',
    secondaryTintHex: '#ded7c2',
    roughnessBias: -0.06,
    normalStrength: 0.84,
    defaultTileWu: 18,
  },
  'ancient-ashlar': {
    primaryKind: 'wall',
    secondaryKind: 'cobble',
    tintHex: '#b6b09f',
    secondaryTintHex: '#b0aca0',
    roughnessBias: 0,
    normalStrength: 0.72,
    defaultTileWu: 20,
  },
  'mossy-crypt': {
    primaryKind: 'moss',
    secondaryKind: 'cobble',
    tintHex: '#7d9b76',
    secondaryTintHex: '#788875',
    roughnessBias: 0.04,
    normalStrength: 0.78,
    defaultTileWu: 20,
  },
  'basalt-forge': {
    primaryKind: 'rock',
    secondaryKind: 'cobble',
    tintHex: '#736560',
    secondaryTintHex: '#594b47',
    roughnessBias: -0.05,
    normalStrength: 0.85,
    defaultTileWu: 22,
  },
  'frost-vault': {
    primaryKind: 'snow',
    secondaryKind: 'cobble',
    tintHex: '#8ea4b5',
    secondaryTintHex: '#a3b5c4',
    roughnessBias: -0.12,
    normalStrength: 0.7,
    defaultTileWu: 20,
  },
};

function fnv1a32(input: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

export function hashMaterialSeed(seed: string | number): number {
  if (typeof seed === 'number' && Number.isFinite(seed)) {
    return (Math.trunc(seed) ^ 0x9e3779b9) >>> 0;
  }
  const normalized = String(seed).trim() || 'sagatree-default';
  return fnv1a32(normalized);
}

function clamp01(value: number): number {
  return !(value > 0) ? 0 : value >= 1 ? 1 : value;
}

function clampByte(v: number): number {
  if (!Number.isFinite(v)) return 0;
  return Math.max(0, Math.min(255, Math.round(v)));
}

function mixRgb(a: Rgb, b: Rgb, t: number): Rgb {
  const k = clamp01(t);
  return [
    a[0] + (b[0] - a[0]) * k,
    a[1] + (b[1] - a[1]) * k,
    a[2] + (b[2] - a[2]) * k,
  ];
}

function hexToRgb(hex: string): Rgb {
  const clean = hex.trim().replace(/^#/, '');
  if (clean.length === 3) {
    const r = Number.parseInt(clean[0]! + clean[0]!, 16);
    const g = Number.parseInt(clean[1]! + clean[1]!, 16);
    const b = Number.parseInt(clean[2]! + clean[2]!, 16);
    return Number.isNaN(r + g + b) ? [255, 255, 255] : [r, g, b];
  }
  if (clean.length >= 6) {
    const r = Number.parseInt(clean.slice(0, 2), 16);
    const g = Number.parseInt(clean.slice(2, 4), 16);
    const b = Number.parseInt(clean.slice(4, 6), 16);
    return Number.isNaN(r + g + b) ? [255, 255, 255] : [r, g, b];
  }
  return [255, 255, 255];
}

export function listAtlasMaterialVariants<K extends AtlasMaterialCategory>(
  category: K,
): readonly AtlasMaterialVariantByCategory[K][] {
  return ATLAS_MATERIAL_VARIANTS[category];
}

export function resolveAtlasMaterialVariant<K extends AtlasMaterialCategory>(
  category: K,
  seed: string | number,
  hint?: string,
): AtlasMaterialVariantByCategory[K] {
  const options = ATLAS_MATERIAL_VARIANTS[category];
  if (hint) {
    const found = options.find((variant) => variant === hint);
    if (found) return found;
  }
  const h = hashMaterialSeed(`${category}:${String(seed)}`);
  return options[h % options.length]!;
}

export function buildAtlasMaterialRecipe(input: {
  readonly category: AtlasMaterialCategory;
  readonly seed: string | number;
  readonly variant?: AtlasMaterialVariantId;
  readonly presetId?: AtlasGraphicsPresetId;
  readonly worldUnitsPerTile?: number;
}): AtlasMaterialRecipe {
  const presetId = input.presetId ?? 'balanced';
  const tier = resolveAtlasMaterialQualityTier(presetId);
  const variant = resolveAtlasMaterialVariant(input.category, input.seed, input.variant);
  const spec = VARIANT_SPECS[variant];
  return {
    category: input.category,
    variant,
    primaryKind: spec.primaryKind,
    secondaryKind: spec.secondaryKind,
    seedNumber: hashMaterialSeed(`${variant}:${String(input.seed)}`),
    tintHex: spec.tintHex,
    secondaryTintHex: spec.secondaryTintHex,
    roughnessBias: spec.roughnessBias,
    normalStrength: spec.normalStrength,
    bumpScale: tier.enableBumpMap ? 0.35 : 0,
    uv: computeAtlasTexelDensity(tier.resolution, input.worldUnitsPerTile ?? spec.defaultTileWu),
    presetId,
  };
}

function hash2d(ix: number, iy: number, seed: number): number {
  let h = (Math.imul(ix, 374761393) + Math.imul(iy, 668265263) + Math.imul(seed, 1442695041)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** Tileable value noise on integer period `period` (periodic at u/v=0 and 1). */
function tileNoise(u: number, v: number, period: number, seed: number): number {
  const p = Math.max(1, Math.round(period));
  const x = (((u % 1) + 1) % 1) * p;
  const y = (((v % 1) + 1) % 1) * p;
  const x0 = Math.floor(x) % p;
  const y0 = Math.floor(y) % p;
  const x1 = (x0 + 1) % p;
  const y1 = (y0 + 1) % p;
  const fx = x - Math.floor(x);
  const fy = y - Math.floor(y);
  const sx = fx * fx * (3 - 2 * fx);
  const sy = fy * fy * (3 - 2 * fy);
  const n00 = hash2d(x0, y0, seed);
  const n10 = hash2d(x1, y0, seed);
  const n01 = hash2d(x0, y1, seed);
  const n11 = hash2d(x1, y1, seed);
  const nx0 = n00 + (n10 - n00) * sx;
  const nx1 = n01 + (n11 - n01) * sx;
  return nx0 + (nx1 - nx0) * sy;
}

function tileFbm(u: number, v: number, basePeriod: number, seed: number): number {
  let sum = 0;
  let amp = 0.5;
  let norm = 0;
  let period = basePeriod;
  for (let oct = 0; oct < 4; oct += 1) {
    sum += tileNoise(u, v, period, seed + oct * 31) * amp;
    norm += amp;
    amp *= 0.5;
    period *= 2;
  }
  return sum / norm;
}

type SurfaceSample = { readonly rgb: Rgb; readonly h: number; readonly rough: number };

function samplePbrTexel(
  kind: AtlasPbrSurfaceKind,
  u: number,
  v: number,
  seed: number,
): SurfaceSample {
  const fbm = tileFbm(u, v, 8, seed);
  const fine = tileFbm(u, v, 24, seed + 199);

  switch (kind) {
    case 'grass': {
      const blades = tileNoise(u, v, 48, seed + 7);
      const patch = tileFbm(u, v, 4, seed + 51);
      const base = mixRgb([76, 118, 66], [122, 158, 86], fbm * 0.65 + patch * 0.35);
      return {
        rgb: mixRgb(base, [145, 168, 92], blades * 0.25),
        h: fbm * 0.45 + blades * 0.55,
        rough: 0.92 - blades * 0.1,
      };
    }
    case 'moss': {
      const tuft = tileFbm(u, v, 16, seed + 17);
      return {
        rgb: mixRgb([56, 94, 58], [108, 144, 78], tuft),
        h: tuft * 0.7 + fine * 0.3,
        rough: 0.95,
      };
    }
    case 'dirt': {
      const pebbles = tileNoise(u, v, 32, seed + 9);
      let rgb = mixRgb([112, 86, 60], [164, 134, 96], fbm);
      if (pebbles > 0.82) rgb = mixRgb(rgb, [142, 132, 118], 0.55);
      return { rgb, h: fbm * 0.6 + pebbles * 0.4, rough: 0.96 };
    }
    case 'sand': {
      const ripple = Math.sin((u * 6 + fbm * 0.85) * Math.PI * 2) * 0.5 + 0.5;
      return {
        rgb: mixRgb([196, 178, 136], [224, 209, 168], ripple * 0.55 + fine * 0.45),
        h: ripple * 0.5 + fine * 0.5,
        rough: 0.86,
      };
    }
    case 'gravel': {
      const grit = tileNoise(u, v, 40, seed + 23);
      return {
        rgb: mixRgb([138, 134, 122], [192, 184, 166], grit * 0.6 + fbm * 0.4),
        h: grit * 0.65 + fine * 0.35,
        rough: 0.92,
      };
    }
    case 'rock': {
      const strata = Math.sin((v * 5 + fbm * 1.4) * Math.PI * 2) * 0.5 + 0.5;
      const crack = Math.abs(tileFbm(u, v, 12, seed + 41) - 0.5) * 2;
      let rgb = mixRgb([86, 94, 92], [148, 152, 142], strata * 0.55 + fbm * 0.45);
      if (crack < 0.14) rgb = mixRgb(rgb, [46, 52, 54], 0.7);
      return { rgb, h: strata * 0.5 + crack * 0.35 + fine * 0.15, rough: 0.9 };
    }
    case 'snow': {
      const drift = tileFbm(u, v, 6, seed + 61);
      return {
        rgb: mixRgb([214, 226, 234], [244, 248, 250], drift * 0.7 + fine * 0.3),
        h: drift * 0.75 + fine * 0.25,
        rough: 0.78,
      };
    }
    case 'cobble': {
      const gx = 5;
      const gy = 6;
      const warpU = u + (fbm - 0.5) * 0.045;
      const warpV = v + (fine - 0.5) * 0.045;
      const row = Math.floor((((warpV % 1) + 1) % 1) * gy);
      const su = ((((warpU % 1) + 1) % 1) * gx + (row % 2) * 0.45) % gx;
      const sv = ((((warpV % 1) + 1) % 1) * gy) % 1;
      const cellX = Math.floor(su);
      const fx = su - cellX;
      const edge = Math.min(fx, 1 - fx, sv, 1 - sv);
      const mortar = edge < 0.055 ? 0 : Math.min(1, (edge - 0.055) / 0.11);
      const tone = hash2d(cellX, row, seed + 88);
      const warmHue = hash2d(cellX + 7, row + 3, seed + 141);
      const stoneBase = mixRgb([152, 142, 124], [198, 184, 158], tone * 0.65 + fine * 0.35);
      const stone = mixRgb(stoneBase, [174, 166, 148], warmHue * 0.35);
      const mortarCol: Rgb = fbm > 0.62 ? [98, 108, 82] : [104, 96, 84];
      return {
        rgb: mixRgb(mortarCol, stone, mortar),
        h: mortar * (0.68 + tone * 0.18 + fine * 0.14),
        rough: 0.78 + (1 - mortar) * 0.18,
      };
    }
    case 'wall': {
      const cols = 4;
      const rows = 6;
      const row = Math.floor(v * rows) % rows;
      const su = (u * cols + (row % 2) * 0.48) % cols;
      const cellX = Math.floor(su);
      const fx = su - cellX;
      const fy = (v * rows) % 1;
      const edge = Math.min(fx, 1 - fx, fy, 1 - fy);
      const mortar = edge < 0.045 ? 0 : Math.min(1, (edge - 0.045) / 0.08);
      const tone = hash2d(cellX, row, seed + 77);
      const block = mixRgb([134, 128, 116], [186, 178, 160], tone * 0.62 + fbm * 0.38);
      return {
        rgb: mixRgb([84, 80, 74], block, mortar),
        h: mortar * (0.68 + fine * 0.32),
        rough: 0.86,
      };
    }
    case 'plaster': {
      return {
        rgb: mixRgb([220, 204, 174], [244, 234, 208], fbm * 0.75 + fine * 0.25),
        h: 0.5 + (fbm - 0.5) * 0.32 + (fine - 0.5) * 0.18,
        rough: 0.91,
      };
    }
    case 'wood': {
      const plank = Math.floor(v * 6) % 6;
      const pv = (v * 6) % 1;
      const endJoint = Math.abs((((u * 2 + plank * 0.37) % 1) + 1) % 1 - 0.5) < 0.012 ? 0.35 : 1;
      const seam = pv < 0.04 || pv > 0.96 ? 0.2 : endJoint;
      const grain = Math.sin((v * 46 + fbm * 5.2) * Math.PI) * 0.5 + 0.5;
      const tone = hash2d(plank, 3, seed + 33);
      const board = mixRgb([124, 84, 52], [184, 134, 84], grain * 0.55 + tone * 0.45);
      return {
        rgb: mixRgb([64, 42, 26], board, seam),
        h: seam * (0.58 + grain * 0.32 + fine * 0.1),
        rough: 0.68 + (1 - grain) * 0.18,
      };
    }
    case 'fabric': {
      const weave = Math.sin(u * Math.PI * 64) * Math.sin(v * Math.PI * 64) * 0.5 + 0.5;
      const border =
        u < 0.08 || u > 0.92 || v < 0.08 || v > 0.92
          ? 1
          : u < 0.12 || u > 0.88 || v < 0.12 || v > 0.88
            ? 0.65
            : 0;
      const base = mixRgb([128, 34, 38], [166, 48, 46], fbm * 0.6 + weave * 0.4);
      const trim = mixRgb([196, 152, 68], [228, 188, 96], weave * 0.5 + fine * 0.5);
      return {
        rgb: mixRgb(base, trim, border),
        h: 0.5 + weave * 0.25 + border * 0.15,
        rough: 0.94,
      };
    }
    case 'roofTile':
    case 'roofSlate':
    case 'roofMoss': {
      const cols = 8;
      const rows = 10;
      const row = Math.floor(v * rows) % rows;
      const su = (u * cols + (row % 2) * 0.5) % cols;
      const cellX = Math.floor(su);
      const fx = su - cellX;
      const fy = (v * rows) % 1;
      const gap = fx < 0.06 || fx > 0.94 || fy < 0.08 ? 0.15 : 1;
      const tone = hash2d(cellX, row, seed + 123);
      const pair: readonly [Rgb, Rgb] =
        kind === 'roofTile'
          ? [
              [138, 66, 46],
              [194, 102, 68],
            ]
          : kind === 'roofSlate'
            ? [
                [62, 74, 86],
                [104, 118, 132],
              ]
            : [
                [72, 98, 62],
                [122, 138, 84],
              ];
      const base = mixRgb(pair[0], pair[1], tone * 0.6 + fine * 0.4);
      return {
        rgb: mixRgb([36, 32, 30], base, gap * (0.72 + fy * 0.28)),
        h: gap * (0.3 + fy * 0.65),
        rough: kind === 'roofSlate' ? 0.72 : 0.84,
      };
    }
  }
}

export type AtlasProceduralPbrBuffers = {
  readonly kind: AtlasPbrSurfaceKind;
  readonly seed: number;
  readonly size: number;
  readonly albedo: Uint8ClampedArray;
  readonly normal: Uint8ClampedArray;
  readonly roughness: Uint8ClampedArray;
  readonly height: Float32Array;
  readonly heightRgba: Uint8ClampedArray;
  readonly digest: string;
};

function computeBufferDigest(
  albedo: Uint8ClampedArray,
  normal: Uint8ClampedArray,
  roughness: Uint8ClampedArray,
  heightRgba: Uint8ClampedArray,
): string {
  let hash = 0x811c9dc5;
  // Odd stride samples all RGBA channels cleanly instead of locking onto channel 0 (step % 4 === 0).
  const rawStep = Math.max(1, Math.floor(albedo.length / 4096));
  const step = rawStep > 1 && rawStep % 2 === 0 ? rawStep - 1 : rawStep;
  const fold = (buf: Uint8ClampedArray): void => {
    for (let i = 0; i < buf.length; i += step) {
      hash ^= buf[i]!;
      hash = Math.imul(hash, 0x01000193);
    }
  };
  fold(albedo);
  fold(normal);
  fold(roughness);
  fold(heightRgba);
  return (hash >>> 0).toString(16).padStart(8, '0');
}

export type AtlasPbrSynthesizeChannels = {
  readonly normal?: boolean;
  readonly roughness?: boolean;
  readonly height?: boolean;
};

/** Synthesize deterministic seamless PBR channel buffers usable in Node & Browser WebGL. */
export function synthesizeProceduralPbrBuffers(input: {
  readonly kind: AtlasPbrSurfaceKind;
  readonly seed: string | number;
  readonly size: number;
  readonly tintHex?: string;
  readonly tintWeight?: number;
  readonly roughnessBias?: number;
  readonly normalStrength?: number;
  readonly channels?: AtlasPbrSynthesizeChannels;
}): AtlasProceduralPbrBuffers {
  const size = Math.max(16, Math.round(input.size));
  const needNormal = input.channels?.normal ?? true;
  const needRoughness = input.channels?.roughness ?? true;
  const needHeight = input.channels?.height ?? true;
  const seedNum =
    typeof input.seed === 'number' && Number.isFinite(input.seed)
      ? hashMaterialSeed(`${input.kind}:n:${Math.trunc(input.seed)}`)
      : hashMaterialSeed(`${input.kind}:${String(input.seed)}`);
  const len = size * size;
  const albedo = new Uint8ClampedArray(len * 4);
  const normal = new Uint8ClampedArray(needNormal ? len * 4 : 0);
  const roughness = new Uint8ClampedArray(needRoughness ? len * 4 : 0);
  const height = new Float32Array(needNormal || needHeight ? len : 0);
  const heightRgba = new Uint8ClampedArray(needHeight ? len * 4 : 0);

  const hasTint = Boolean(input.tintHex && (input.tintWeight ?? 0.25) > 0);
  const tintRgb = hasTint ? hexToRgb(input.tintHex!) : null;
  const tintWeight = hasTint ? clamp01(input.tintWeight ?? 0.22) : 0;
  const roughBias = Number.isFinite(input.roughnessBias) ? input.roughnessBias! : 0;

  for (let py = 0; py < size; py += 1) {
    const v = py / size;
    for (let px = 0; px < size; px += 1) {
      const u = px / size;
      const idx = py * size + px;
      const sample = samplePbrTexel(input.kind, u, v, seedNum);
      const tinted = tintRgb ? mixRgb(sample.rgb, tintRgb, tintWeight) : sample.rgb;
      const h = clamp01(sample.h);
      const o = idx * 4;
      albedo[o] = clampByte(tinted[0]);
      albedo[o + 1] = clampByte(tinted[1]);
      albedo[o + 2] = clampByte(tinted[2]);
      albedo[o + 3] = 255;

      if (needRoughness) {
        const rb = clampByte(clamp01(sample.rough + roughBias) * 255);
        roughness[o] = rb;
        roughness[o + 1] = rb;
        roughness[o + 2] = rb;
        roughness[o + 3] = 255;
      }

      if (needNormal || needHeight) {
        height[idx] = h;
      }

      if (needHeight) {
        const hb = clampByte(h * 255);
        heightRgba[o] = hb;
        heightRgba[o + 1] = hb;
        heightRgba[o + 2] = hb;
        heightRgba[o + 3] = 255;
      }
    }
  }

  if (needNormal) {
    // Scale Sobel gradient strength with resolution so tangent slopes stay invariant across 64/256/512px.
    const baseStrength = Number.isFinite(input.normalStrength) ? input.normalStrength! : 2.4;
    const strength = baseStrength * (size / 256);
    for (let py = 0; py < size; py += 1) {
      const ym = (py - 1 + size) % size;
      const yp = (py + 1) % size;
      for (let px = 0; px < size; px += 1) {
        const xm = (px - 1 + size) % size;
        const xp = (px + 1) % size;
        const tl = height[ym * size + xm]!;
        const tc = height[ym * size + px]!;
        const tr = height[ym * size + xp]!;
        const ml = height[py * size + xm]!;
        const mr = height[py * size + xp]!;
        const bl = height[yp * size + xm]!;
        const bc = height[yp * size + px]!;
        const br = height[yp * size + xp]!;
        const dx = (tr + 2 * mr + br - (tl + 2 * ml + bl)) * strength;
        const dy = (bl + 2 * bc + br - (tl + 2 * tc + tr)) * strength;
        const dz = 1.0;
        const invLen = 1 / Math.hypot(dx, dy, dz);
        const o = (py * size + px) * 4;
        normal[o] = clampByte((-dx * invLen * 0.5 + 0.5) * 255);
        normal[o + 1] = clampByte((-dy * invLen * 0.5 + 0.5) * 255);
        normal[o + 2] = clampByte((dz * invLen * 0.5 + 0.5) * 255);
        normal[o + 3] = 255;
      }
    }
  }

  return {
    kind: input.kind,
    seed: seedNum,
    size,
    albedo,
    normal,
    roughness,
    height,
    heightRgba,
    digest: computeBufferDigest(albedo, normal, roughness, heightRgba),
  };
}

/** Measure max periodic wrap discrepancy across horizontal & vertical texture seams. */
export function measurePbrTileSeamDelta(buffers: AtlasProceduralPbrBuffers): {
  readonly maxHeightDelta: number;
  readonly maxAlbedoDelta: number;
} {
  const { size, height, albedo } = buffers;
  let maxHeightDelta = 0;
  let maxAlbedoDelta = 0;
  for (let i = 0; i < size; i += 1) {
    const rowIdxL = i * size;
    const rowIdxR = i * size + (size - 1);
    const colIdxT = i;
    const colIdxB = (size - 1) * size + i;
    if (height.length > rowIdxR && height.length > colIdxB) {
      maxHeightDelta = Math.max(
        maxHeightDelta,
        Math.abs(height[rowIdxL]! - height[rowIdxR]!),
        Math.abs(height[colIdxT]! - height[colIdxB]!),
      );
    }
    for (let ch = 0; ch < 3; ch += 1) {
      maxAlbedoDelta = Math.max(
        maxAlbedoDelta,
        Math.abs(albedo[rowIdxL * 4 + ch]! - albedo[rowIdxR * 4 + ch]!),
        Math.abs(albedo[colIdxT * 4 + ch]! - albedo[colIdxB * 4 + ch]!),
      );
    }
  }
  return {
    maxHeightDelta: Number(maxHeightDelta.toFixed(4)),
    maxAlbedoDelta,
  };
}

export type AtlasTerrainBlendLayer =
  | 'waterbed'
  | 'shore-wet'
  | 'shore-sand'
  | 'meadow'
  | 'forest'
  | 'earth'
  | 'rock-strata'
  | 'snow'
  | 'biome-override';

export type AtlasTerrainBlendInput = {
  readonly elevation: number;
  readonly waterLevel: number;
  readonly slope: number;
  readonly wetness?: number;
  readonly biomeSample?: AtlasBiomeBlendSample | null;
  readonly variant?: AtlasTerrainMaterialVariant;
  readonly seed?: string;
};

export type AtlasTerrainBlendResult = {
  readonly rgb: readonly [number, number, number];
  readonly hex: string;
  readonly roughness: number;
  readonly wetnessFactor: number;
  readonly dominantLayer: AtlasTerrainBlendLayer;
  readonly weights: Readonly<Record<string, number>>;
};

type TerrainPalette = {
  readonly deepWater: Rgb;
  readonly midWater: Rgb;
  readonly wetShore: Rgb;
  readonly sandShore: Rgb;
  readonly meadow: Rgb;
  readonly forest: Rgb;
  readonly earth: Rgb;
  readonly cliff: Rgb;
  readonly alpineBase: Rgb;
  readonly alpinePeak: Rgb;
  readonly snowCap: Rgb;
};

const TERRAIN_PALETTES: Readonly<Record<AtlasTerrainMaterialVariant, TerrainPalette>> = {
  'temperate-meadow': {
    deepWater: [20, 59, 73],
    midWater: [40, 100, 110],
    wetShore: [94, 143, 132],
    sandShore: [216, 199, 154],
    meadow: [132, 166, 96],
    forest: [74, 118, 72],
    earth: [123, 112, 84],
    cliff: [132, 138, 128],
    alpineBase: [100, 118, 90],
    alpinePeak: [142, 149, 141],
    snowCap: [239, 245, 248],
  },
  'highland-moor': {
    deepWater: [22, 48, 56],
    midWater: [48, 86, 84],
    wetShore: [86, 112, 92],
    sandShore: [176, 164, 126],
    meadow: [118, 136, 82],
    forest: [64, 88, 60],
    earth: [112, 92, 68],
    cliff: [112, 114, 110],
    alpineBase: [96, 104, 88],
    alpinePeak: [132, 134, 128],
    snowCap: [226, 232, 234],
  },
  'arid-steppe': {
    deepWater: [28, 78, 88],
    midWater: [64, 124, 122],
    wetShore: [142, 148, 116],
    sandShore: [222, 196, 138],
    meadow: [178, 154, 98],
    forest: [128, 118, 72],
    earth: [164, 112, 74],
    cliff: [152, 126, 104],
    alpineBase: [146, 124, 102],
    alpinePeak: [172, 154, 132],
    snowCap: [236, 228, 214],
  },
  'alpine-frost': {
    deepWater: [18, 52, 74],
    midWater: [48, 94, 118],
    wetShore: [108, 136, 144],
    sandShore: [182, 188, 186],
    meadow: [120, 148, 122],
    forest: [76, 106, 94],
    earth: [112, 114, 108],
    cliff: [126, 136, 146],
    alpineBase: [138, 148, 158],
    alpinePeak: [204, 216, 226],
    snowCap: [244, 249, 252],
  },
};

function rgbToHex(rgb: Rgb): string {
  const hex = (n: number) => clampByte(n).toString(16).padStart(2, '0');
  return `#${hex(rgb[0])}${hex(rgb[1])}${hex(rgb[2])}`;
}

/** Deterministic biome / slope / altitude / wetness terrain surface blend. */
export function evaluateAtlasTerrainMaterialBlend(
  input: AtlasTerrainBlendInput,
): AtlasTerrainBlendResult {
  const variant = input.variant ?? 'temperate-meadow';
  const pal = TERRAIN_PALETTES[variant];
  const { elevation, waterLevel, slope } = input;
  const coastWet = clamp01(1 - (elevation - waterLevel) / 1.8);
  const wetness = clamp01(input.wetness !== undefined ? Math.max(input.wetness, coastWet) : coastWet);
  let rgb: Rgb;
  let roughness = 0.9;
  let dominantLayer: AtlasTerrainBlendLayer = 'meadow';
  const weights: Record<string, number> = {};

  if (elevation < waterLevel - 0.55) {
    const depthT = Math.min(1, (waterLevel - 0.55 - elevation) / 7.5);
    rgb = mixRgb(pal.midWater, pal.deepWater, depthT);
    roughness = 0.35;
    dominantLayer = 'waterbed';
    weights.waterbed = 1;
  } else if (elevation < waterLevel + 1.55) {
    const t = clamp01((elevation - (waterLevel - 0.55)) / 2.1);
    rgb = mixRgb(pal.wetShore, pal.sandShore, t);
    dominantLayer = t < 0.45 ? 'shore-wet' : 'shore-sand';
    weights[dominantLayer] = 1 - Math.min(0.75, Math.max(0, (slope - 0.24) * 2.4));
    if (slope > 0.24) {
      const rockW = Math.min(0.75, (slope - 0.24) * 2.4);
      rgb = mixRgb(rgb, pal.cliff, rockW);
      weights['rock-strata'] = rockW;
      if (rockW > 0.5) dominantLayer = 'rock-strata';
    }
    roughness = 0.88 - wetness * 0.38;
  } else if (elevation < 11.5) {
    const t = clamp01((elevation - (waterLevel + 1.55)) / 10);
    rgb = mixRgb(pal.meadow, pal.forest, t);
    dominantLayer = t > 0.55 ? 'forest' : 'meadow';
    weights.meadow = 1 - t;
    weights.forest = t;
    if (slope > 0.16 && slope <= 0.34) {
      const earthW = Math.min(0.45, (slope - 0.16) * 2.2);
      rgb = mixRgb(rgb, pal.earth, earthW);
      weights.earth = earthW;
      if (earthW > 0.32) dominantLayer = 'earth';
    }
    if (slope > 0.24) {
      const rockW = Math.min(0.86, (slope - 0.24) * 2.3);
      rgb = mixRgb(rgb, pal.cliff, rockW);
      weights['rock-strata'] = rockW;
      if (rockW > 0.45) dominantLayer = 'rock-strata';
    }
    roughness = 0.92 - wetness * 0.28;
  } else if (elevation < 23) {
    const t = clamp01((elevation - 11.5) / 11.5);
    rgb = mixRgb(pal.alpineBase, pal.alpinePeak, t);
    dominantLayer = 'rock-strata';
    weights['rock-strata'] = 1;
    if (slope > 0.26) {
      rgb = mixRgb(rgb, pal.cliff, Math.min(0.82, (slope - 0.26) * 2.1));
    }
    roughness = 0.88 - wetness * 0.22;
  } else {
    const snowT = clamp01((elevation - 23) / 13);
    rgb = mixRgb(pal.alpinePeak, pal.snowCap, snowT);
    dominantLayer = snowT > 0.25 ? 'snow' : 'rock-strata';
    weights.snow = snowT;
    if (slope > 0.42) {
      const cliffW = Math.min(0.55, (slope - 0.42) * 1.6);
      rgb = mixRgb(rgb, pal.cliff, cliffW);
      weights['rock-strata'] = cliffW;
      if (cliffW > snowT) dominantLayer = 'rock-strata';
    }
    roughness = 0.78 - snowT * 0.1 - wetness * 0.15;
  }

  if (wetness > 0.05 && elevation >= waterLevel - 0.55) {
    // Moist darkening on soggy soil/shoreline.
    rgb = [rgb[0] * (1 - wetness * 0.12), rgb[1] * (1 - wetness * 0.11), rgb[2] * (1 - wetness * 0.08)];
  }

  const biome = input.biomeSample;
  if (biome && biome.weight > 0.005) {
    const bw = clamp01(biome.weight);
    const biomeSpec = ATLAS_TERRAIN_BIOME_PALETTE.find((spec) => spec.id === biome.dominantBiome);
    const biomeRoughness = biomeSpec ? biomeSpec.roughness : 0.9;
    rgb = mixRgb(rgb, biome.rgb, bw);
    roughness = roughness * (1 - bw) + clamp01(biomeRoughness) * bw;
    weights['biome-override'] = bw;
    if (bw > 0.5) dominantLayer = 'biome-override';
  }

  const roundedRgb: Rgb = [clampByte(rgb[0]), clampByte(rgb[1]), clampByte(rgb[2])];
  return {
    rgb: roundedRgb,
    hex: rgbToHex(roundedRgb),
    roughness: Number(clamp01(roughness).toFixed(4)),
    wetnessFactor: Number(wetness.toFixed(4)),
    dominantLayer,
    weights,
  };
}

function disambiguateScopeToken(raw: string | null | undefined, fallback: string): string {
  const trimmed = (raw ?? '').trim();
  if (!trimmed) return fallback;
  const safe = trimmed === fallback || trimmed.startsWith('~') ? `~${trimmed}` : trimmed;
  return `${safe.length}:${safe}`;
}

/** Fail-closed injective AuthZ scope key for World/Owner/Visibility GPU material caches. */
export function buildAtlasMaterialCacheScopeKey(scope: AtlasMaterialCacheScope): string {
  return [
    disambiguateScopeToken(scope.worldId, 'default'),
    disambiguateScopeToken(scope.ownerId, 'anon'),
    disambiguateScopeToken(scope.visibility, 'player'),
    disambiguateScopeToken(scope.sagaPublicId, 'root'),
  ].join('|');
}

/** Redact GM-only / secret tokens from seeds when caching or uploading textures in player visibility. */
export function sanitizeMaterialSeedForVisibility(
  seed: string,
  visibility: AtlasMaterialVisibility,
  scopeKey: string,
): string {
  const trimmed = seed.trim() || 'sagatree-default';
  if (visibility === 'gm') return trimmed;
  // Player visibility hashes the full seed under a public domain separator so distinct secrets stay distinct while never appearing in GPU cache keys.
  const publicDigest = fnv1a32(`player-pub|${scopeKey}|${trimmed}`)
    .toString(16)
    .padStart(8, '0');
  return `player-${publicDigest}`;
}
