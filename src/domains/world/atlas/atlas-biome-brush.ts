/**
 * atlas-biome-brush — ATL4-B01/B02 (#1310/#1311) biome & terrain sculpt helpers.
 * Location: src/domains/world/atlas/atlas-biome-brush.ts
 *
 * Pure domain — no React, no Three.js, no Host SDKs.
 * Applies deterministic terrain heightfield sculpting (raise, lower, smooth,
 * flatten), persisted seed-blended biome masks, and path-conforming slope
 * grading directly onto canonical `UnifiedCanvasDoc`.
 */

import {
  applyHeightBrush,
  applyShoreRule,
  emptyAtlasHeightfield,
  heightfieldIndex,
  sampleHeightfield,
  type AtlasHeightBrushMode,
  type AtlasHeightfield,
} from './atlas-heightfield';
import type { UnifiedCanvasDoc, UnifiedCanvasMaterial } from './unified-canvas-doc';

export type AtlasBiomeBrushId =
  | 'gras'
  | 'erde'
  | 'sand'
  | 'stein'
  | 'pflaster'
  | 'holz'
  | 'wasser';

export type AtlasBiomeBrushSpec = {
  readonly id: AtlasBiomeBrushId;
  readonly labelDe: string;
  readonly swatchHex: string;
  readonly material: UnifiedCanvasMaterial;
};

export const ATLAS_BIOME_BRUSHES: readonly AtlasBiomeBrushSpec[] = [
  { id: 'gras', labelDe: 'Wiese / Wald', swatchHex: '#5f8754', material: 'gras' },
  { id: 'erde', labelDe: 'Erde / Pfad', swatchHex: '#9c7c57', material: 'erde' },
  { id: 'sand', labelDe: 'Strand / Sand', swatchHex: '#d5c191', material: 'sand' },
  { id: 'stein', labelDe: 'Fels / Gebirge', swatchHex: '#848d88', material: 'stein' },
  { id: 'pflaster', labelDe: 'Pflaster', swatchHex: '#a59e8d', material: 'pflaster' },
  { id: 'holz', labelDe: 'Holzboden', swatchHex: '#a47249', material: 'holz' },
  { id: 'wasser', labelDe: 'Wasser / Fluss', swatchHex: '#2f7c8e', material: 'wasser' },
] as const;

export type AtlasTerrainBiomeId =
  | 'auto'
  | 'gras'
  | 'wald'
  | 'sumpf'
  | 'fels'
  | 'schnee'
  | 'sand'
  | 'erde';

export type AtlasTerrainBiomeCode = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7;

export type AtlasTerrainBiomeSpec = {
  readonly id: AtlasTerrainBiomeId;
  readonly code: AtlasTerrainBiomeCode;
  readonly labelDe: string;
  readonly swatchHex: string;
  /** Primary sRGB color `[0..255]` shared identically by 2D Canvas and 3D Three.js. */
  readonly rgb: readonly [number, number, number];
  /** Secondary macro variation sRGB color `[0..255]`. */
  readonly secondaryRgb: readonly [number, number, number];
  readonly roughness: number;
};

export const ATLAS_TERRAIN_BIOME_PALETTE: readonly AtlasTerrainBiomeSpec[] = [
  {
    id: 'auto',
    code: 0,
    labelDe: 'Radierer / Auto',
    swatchHex: '#7e9962',
    rgb: [126, 153, 98],
    secondaryRgb: [110, 138, 86],
    roughness: 0.9,
  },
  {
    id: 'gras',
    code: 1,
    labelDe: 'Gras / Wiese',
    swatchHex: '#7ca859',
    rgb: [124, 168, 89],
    secondaryRgb: [148, 182, 98],
    roughness: 0.88,
  },
  {
    id: 'wald',
    code: 2,
    labelDe: 'Wald / Moos',
    swatchHex: '#3f6b3d',
    rgb: [63, 107, 61],
    secondaryRgb: [86, 114, 62],
    roughness: 0.92,
  },
  {
    id: 'sumpf',
    code: 3,
    labelDe: 'Sumpf / Moor',
    swatchHex: '#566444',
    rgb: [86, 100, 68],
    secondaryRgb: [72, 82, 61],
    roughness: 0.72,
  },
  {
    id: 'fels',
    code: 4,
    labelDe: 'Fels / Geröll',
    swatchHex: '#808782',
    rgb: [128, 135, 130],
    secondaryRgb: [106, 111, 107],
    roughness: 0.94,
  },
  {
    id: 'schnee',
    code: 5,
    labelDe: 'Schnee / Firn',
    swatchHex: '#e6eff4',
    rgb: [230, 239, 244],
    secondaryRgb: [204, 219, 229],
    roughness: 0.65,
  },
  {
    id: 'sand',
    code: 6,
    labelDe: 'Sand / Strand',
    swatchHex: '#d5c191',
    rgb: [213, 193, 145],
    secondaryRgb: [192, 169, 119],
    roughness: 0.86,
  },
  {
    id: 'erde',
    code: 7,
    labelDe: 'Erde / Acker',
    swatchHex: '#8c6e4c',
    rgb: [140, 110, 76],
    secondaryRgb: [115, 88, 60],
    roughness: 0.93,
  },
] as const;

export const ATLAS_TERRAIN_BIOME_BRUSHES: readonly AtlasTerrainBiomeSpec[] = [
  ATLAS_TERRAIN_BIOME_PALETTE[2]!, // wald
  ATLAS_TERRAIN_BIOME_PALETTE[1]!, // gras
  ATLAS_TERRAIN_BIOME_PALETTE[3]!, // sumpf
  ATLAS_TERRAIN_BIOME_PALETTE[4]!, // fels
  ATLAS_TERRAIN_BIOME_PALETTE[5]!, // schnee
  ATLAS_TERRAIN_BIOME_PALETTE[6]!, // sand
  ATLAS_TERRAIN_BIOME_PALETTE[7]!, // erde
  ATLAS_TERRAIN_BIOME_PALETTE[0]!, // auto (erase)
] as const;

export function atlasTerrainBiomeFromCode(code: number): AtlasTerrainBiomeId {
  return ATLAS_TERRAIN_BIOME_PALETTE[Math.max(0, Math.min(7, Math.round(code)))]?.id ?? 'auto';
}

export function getAtlasTerrainBiomeSpec(
  idOrCode: AtlasTerrainBiomeId | number,
): AtlasTerrainBiomeSpec {
  if (typeof idOrCode === 'number') {
    const idx = Math.max(0, Math.min(7, Math.round(idOrCode)));
    return ATLAS_TERRAIN_BIOME_PALETTE[idx] ?? ATLAS_TERRAIN_BIOME_PALETTE[0]!;
  }
  return (
    ATLAS_TERRAIN_BIOME_PALETTE.find((spec) => spec.id === idOrCode) ??
    ATLAS_TERRAIN_BIOME_PALETTE[0]!
  );
}

export type AtlasTerrainSculptMode = AtlasHeightBrushMode;

export const ATLAS_TERRAIN_SCULPT_MODES: readonly {
  readonly id: AtlasTerrainSculptMode;
  readonly labelDe: string;
  readonly hintDe: string;
}[] = [
  { id: 'raise', labelDe: 'Anheben', hintDe: 'Hügel und Berge aufbauen' },
  { id: 'lower', labelDe: 'Absenken', hintDe: 'Täler und Flussbetten graben' },
  { id: 'smooth', labelDe: 'Glätten', hintDe: 'Kanten und Hänge weichzeichnen' },
  { id: 'flatten', labelDe: 'Einebnen', hintDe: 'Plateau auf Starthöhe angleichen' },
] as const;

function hash2D(ix: number, iz: number, seed: number): number {
  let n = Math.imul(ix, 374761393) + Math.imul(iz, 668265263) + Math.imul(seed, 1442695041);
  n = (n ^ (n >>> 13)) >>> 0;
  n = Math.imul(n, 1274126177) >>> 0;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
}

function valueNoise2D(x: number, z: number, seed: number): number {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fz = z - iz;
  const u = fx * fx * (3 - 2 * fx);
  const v = fz * fz * (3 - 2 * fz);
  const a = hash2D(ix, iz, seed);
  const b = hash2D(ix + 1, iz, seed);
  const c = hash2D(ix, iz + 1, seed);
  const d = hash2D(ix + 1, iz + 1, seed);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

/**
 * Paint or erase persisted terrain biome mask cells onto `doc.heightfield` (#1310).
 * Seeded edge modulation keeps transitions organic and completely reproducible.
 */
function resolveEffectiveHeightfield(
  existing: AtlasHeightfield | null | undefined,
  defaultHf?: AtlasHeightfield,
): AtlasHeightfield {
  if (!existing) return defaultHf ?? emptyAtlasHeightfield();
  if (defaultHf?.deltaMode === true && existing.deltaMode !== true) {
    // Auto-upgrade legacy non-deltaMode heightfields (e.g. seeded [0..1000] grid) to Terra Cona
    // additive deltaMode while preserving any non-zero painted biome mask cells by world coord.
    const oldMask = existing.biomeMask;
    const oldWeights = existing.biomeWeights;
    const oldLen = existing.cols * existing.rows;
    if (oldMask && oldWeights && oldMask.length === oldLen && oldWeights.length === oldLen) {
      let hasPainted = false;
      for (let i = 0; i < oldLen; i += 1) {
        if ((oldMask[i] ?? 0) > 0 && (oldWeights[i] ?? 0) > 0) {
          hasPainted = true;
          break;
        }
      }
      if (hasPainted) {
        const len = defaultHf.cols * defaultHf.rows;
        const mask = Array.from({ length: len }, () => 0);
        const weights = Array.from({ length: len }, () => 0);
        for (let r = 0; r < existing.rows; r += 1) {
          const wz = existing.originZ + (r + 0.5) * existing.cellSize;
          const nr = Math.floor((wz - defaultHf.originZ) / defaultHf.cellSize);
          if (nr < 0 || nr >= defaultHf.rows) continue;
          for (let c = 0; c < existing.cols; c += 1) {
            const oi = heightfieldIndex(existing.cols, c, r);
            const code = oldMask[oi] ?? 0;
            const weight = oldWeights[oi] ?? 0;
            if (code <= 0 || weight <= 0) continue;
            const wx = existing.originX + (c + 0.5) * existing.cellSize;
            const nc = Math.floor((wx - defaultHf.originX) / defaultHf.cellSize);
            if (nc < 0 || nc >= defaultHf.cols) continue;
            const ni = heightfieldIndex(defaultHf.cols, nc, nr);
            if (weight >= (weights[ni] ?? 0)) {
              mask[ni] = code;
              weights[ni] = weight;
            }
          }
        }
        return {
          ...defaultHf,
          biomeMask: mask,
          biomeWeights: weights,
          ...(existing.biomeSeed !== undefined ? { biomeSeed: existing.biomeSeed } : {}),
        };
      }
    }
    return defaultHf;
  }
  return existing;
}

export function applyAtlasBiomeMaskBrush(
  doc: UnifiedCanvasDoc,
  input: {
    readonly x: number;
    readonly y: number;
    readonly radius: number;
    readonly strength: number;
    readonly biome: AtlasTerrainBiomeId;
    readonly seed?: number;
    readonly defaultHeightfield?: AtlasHeightfield;
  },
): UnifiedCanvasDoc {
  if (!Number.isFinite(input.x) || !Number.isFinite(input.y)) return doc;
  const baseHf = resolveEffectiveHeightfield(doc.heightfield, input.defaultHeightfield);
  const isBiomeOnly = !baseHf.deltaMode && (!doc.heightfield || Boolean(doc.heightfield.biomeOnly));
  const len = baseHf.cols * baseHf.rows;
  const radius = Math.max(12, Math.min(420, Number.isFinite(input.radius) ? input.radius : 42));
  const strength = Math.max(
    0.05,
    Math.min(1, Number.isFinite(input.strength) ? input.strength : 0.75),
  );
  const seed = Math.round(
    Number.isFinite(input.seed) ? (input.seed as number) : (baseHf.biomeSeed ?? 1310),
  );
  const spec = getAtlasTerrainBiomeSpec(input.biome);

  const nextMask =
    baseHf.biomeMask && baseHf.biomeMask.length === len
      ? baseHf.biomeMask.slice()
      : Array.from({ length: len }, () => 0);
  const nextWeights =
    baseHf.biomeWeights && baseHf.biomeWeights.length === len
      ? baseHf.biomeWeights.slice()
      : Array.from({ length: len }, () => 0);

  const r2 = radius * radius;
  let changed = false;
  for (let row = 0; row < baseHf.rows; row += 1) {
    const cz = baseHf.originZ + (row + 0.5) * baseHf.cellSize;
    const dz = cz - input.y;
    if (Math.abs(dz) > radius) continue;
    for (let col = 0; col < baseHf.cols; col += 1) {
      const cx = baseHf.originX + (col + 0.5) * baseHf.cellSize;
      const dx = cx - input.x;
      const d2 = dx * dx + dz * dz;
      if (d2 > r2) continue;

      const u = Math.sqrt(d2) / radius;
      const jitter = (hash2D(col, row, seed) - 0.5) * 0.24;
      const eu = Math.max(0, Math.min(1, u + jitter * Math.max(0, u - 0.2)));
      const falloff = 1 - eu * eu * (3 - 2 * eu);
      const deltaW = Math.round(falloff * strength * 100);
      if (deltaW <= 0) continue;

      const i = heightfieldIndex(baseHf.cols, col, row);
      const prevCode = nextMask[i] ?? 0;
      const prevWeight = nextWeights[i] ?? 0;

      if (spec.code === 0) {
        const nextW = Math.max(0, prevWeight - deltaW);
        const nextC = nextW === 0 ? 0 : prevCode;
        if (nextW !== prevWeight || nextC !== prevCode) {
          nextWeights[i] = nextW;
          nextMask[i] = nextC;
          changed = true;
        }
      } else {
        let nextC = prevCode;
        let nextW = prevWeight;
        if (prevCode === 0 || prevCode === spec.code || falloff * strength >= 0.32 || prevWeight <= 30) {
          nextC = spec.code;
          nextW = Math.min(
            100,
            prevCode === spec.code
              ? Math.max(prevWeight, Math.round(falloff * 100)) + Math.round(deltaW * 0.45)
              : Math.max(deltaW, Math.round(falloff * strength * 95 + 18)),
          );
        } else {
          nextW = Math.max(0, prevWeight - Math.round(deltaW * 0.7));
          if (nextW <= 12) {
            nextC = spec.code;
            nextW = Math.min(100, Math.max(deltaW, 25));
          }
        }
        if (nextW !== prevWeight || nextC !== prevCode) {
          nextWeights[i] = nextW;
          nextMask[i] = nextC;
          changed = true;
        }
      }
    }
  }

  if (!changed) return doc;
  const nextHf: AtlasHeightfield = {
    ...baseHf,
    biomeMask: nextMask,
    biomeWeights: nextWeights,
    biomeSeed: seed,
    ...(isBiomeOnly ? { biomeOnly: true } : {}),
    assetRef: { ...baseHf.assetRef, version: baseHf.assetRef.version + 1 },
  };
  if (baseHf.deltaMode && 'biomeOnly' in nextHf) {
    delete (nextHf as { biomeOnly?: boolean }).biomeOnly;
  }
  return {
    ...doc,
    heightfield: nextHf,
    demoSeed: false,
  };
}

export type AtlasBiomeBlendSample = {
  readonly dominantBiome: AtlasTerrainBiomeId;
  /** Normalized `[0..1]` overlay blend factor (`0` = pure procedural elevation terrain). */
  readonly weight: number;
  /** Seeded blended sRGB color `[0..255]`. */
  readonly rgb: readonly [number, number, number];
};

/**
 * Sample deterministic seed-warped biome mask blending at `(x, z)` (#1310).
 * Returns `null` in O(1) when no biome mask is stored on `hf`.
 */
export function sampleAtlasBiomeBlend(
  hf: AtlasHeightfield | null | undefined,
  x: number,
  z: number,
  seedOverride?: number,
): AtlasBiomeBlendSample | null {
  if (!hf || !hf.biomeMask || !hf.biomeWeights) return null;
  const len = hf.cols * hf.rows;
  if (hf.biomeMask.length !== len || hf.biomeWeights.length !== len) return null;

  const seed = Math.round(seedOverride ?? hf.biomeSeed ?? 1310);
  const invCell = 1 / Math.max(1e-3, hf.cellSize);
  const warpAmp = 0.42 * hf.cellSize;
  const wx = x + (valueNoise2D(x * invCell * 0.65, z * invCell * 0.65, seed + 17) - 0.5) * 2 * warpAmp;
  const wz = z + (valueNoise2D(x * invCell * 0.65, z * invCell * 0.65, seed + 73) - 0.5) * 2 * warpAmp;

  const gx = Math.max(0, Math.min(hf.cols - 1, (wx - hf.originX) * invCell - 0.5));
  const gz = Math.max(0, Math.min(hf.rows - 1, (wz - hf.originZ) * invCell - 0.5));
  const c0 = Math.floor(gx);
  const r0 = Math.floor(gz);
  const c1 = Math.min(hf.cols - 1, c0 + 1);
  const r1 = Math.min(hf.rows - 1, r0 + 1);
  const tx = gx - c0;
  const tz = gz - r0;

  const corners: readonly [number, number, number][] = [
    [c0, r0, (1 - tx) * (1 - tz)],
    [c1, r0, tx * (1 - tz)],
    [c0, r1, (1 - tx) * tz],
    [c1, r1, tx * tz],
  ];

  const macroMix = valueNoise2D(x * invCell * 0.35 + 1.7, z * invCell * 0.35 - 2.3, seed + 199) * 0.48;
  let totalBiomeWeight = 0;
  let rAcc = 0;
  let gAcc = 0;
  let bAcc = 0;
  const codeVotes = [0, 0, 0, 0, 0, 0, 0, 0];

  for (const [col, row, bilinearW] of corners) {
    const idx = heightfieldIndex(hf.cols, col, row);
    const code = hf.biomeMask[idx] ?? 0;
    const rawW = hf.biomeWeights[idx] ?? 0;
    if (code <= 0 || rawW <= 0) continue;
    const w = bilinearW * (rawW / 100);
    if (w <= 0) continue;
    const spec = getAtlasTerrainBiomeSpec(code);
    const r = spec.rgb[0] * (1 - macroMix) + spec.secondaryRgb[0] * macroMix;
    const g = spec.rgb[1] * (1 - macroMix) + spec.secondaryRgb[1] * macroMix;
    const b = spec.rgb[2] * (1 - macroMix) + spec.secondaryRgb[2] * macroMix;
    rAcc += r * w;
    gAcc += g * w;
    bAcc += b * w;
    totalBiomeWeight += w;
    codeVotes[spec.code] = (codeVotes[spec.code] ?? 0) + w;
  }

  if (totalBiomeWeight <= 0.005) return null;
  let bestCode = 0;
  let bestVote = -1;
  for (let c = 1; c < codeVotes.length; c += 1) {
    if ((codeVotes[c] ?? 0) > bestVote) {
      bestVote = codeVotes[c] ?? 0;
      bestCode = c;
    }
  }
  const clampedWeight = Math.max(0, Math.min(1, totalBiomeWeight));
  return {
    dominantBiome: atlasTerrainBiomeFromCode(bestCode),
    weight: clampedWeight,
    rgb: [
      Math.max(0, Math.min(255, rAcc / totalBiomeWeight)),
      Math.max(0, Math.min(255, gAcc / totalBiomeWeight)),
      Math.max(0, Math.min(255, bAcc / totalBiomeWeight)),
    ],
  };
}

/**
 * Apply a terrain sculpt brush dab onto `doc.heightfield` (lazily creating a
 * default heightfield when none exists yet).
 */
export function applyAtlasTerrainSculptDab(
  doc: UnifiedCanvasDoc,
  input: {
    readonly x: number;
    readonly y: number;
    readonly radius: number;
    readonly strength: number;
    readonly op: AtlasTerrainSculptMode;
    readonly targetHeight?: number;
    readonly plateauRatio?: number;
    readonly defaultHeightfield?: AtlasHeightfield;
    readonly baseElevationSampler?: (x: number, z: number) => number;
  },
): UnifiedCanvasDoc {
  const baseHf = resolveEffectiveHeightfield(doc.heightfield, input.defaultHeightfield);
  const targetHeight =
    input.op === 'flatten'
      ? (input.targetHeight ??
          ((baseHf.deltaMode && input.baseElevationSampler
            ? input.baseElevationSampler(input.x, input.y)
            : 0) + (sampleHeightfield(baseHf, input.x, input.y) ?? 0)))
      : input.targetHeight;
  const nextHf = applyHeightBrush(baseHf, {
    mode: input.op,
    x: input.x,
    z: input.y,
    radius: Math.max(12, Math.min(420, input.radius)),
    strength: Math.max(0.2, Math.min(18, input.strength)),
    targetHeight,
    ...(input.op === 'flatten' && input.plateauRatio !== undefined
      ? { plateauRatio: input.plateauRatio }
      : {}),
    ...(input.baseElevationSampler ? { baseElevationSampler: input.baseElevationSampler } : {}),
  });
  return {
    ...doc,
    heightfield: nextHf,
    demoSeed: false,
  };
}

/**
 * Conform heightfield cells along a road/path polyline:
 *  - Clamps longitudinal grade cleanly along the polyline (`maxGrade`)
 *  - Levels terrain across the road bed (`width / 2`)
 *  - Smoothly blends side embankments (`bankWidth`) into surrounding slopes (#1311)
 */
export function applyAtlasPathSlopeConform(
  hf: AtlasHeightfield,
  input: {
    readonly points: readonly (readonly [number, number])[];
    readonly width: number;
    readonly bankWidth?: number;
    readonly maxGrade?: number;
    readonly strength?: number;
  },
): AtlasHeightfield {
  if (input.points.length < 2) return hf;
  const roadWidth = Math.max(4, Number.isFinite(input.width) ? input.width : 14);
  const halfRoad = roadWidth * 0.5;
  const bankWidth = Math.max(
    hf.cellSize * 1.25,
    Number.isFinite(input.bankWidth) ? (input.bankWidth as number) : roadWidth * 0.85,
  );
  const maxReach = halfRoad + bankWidth;
  const maxGrade = Math.max(
    0.05,
    Math.min(1.5, Number.isFinite(input.maxGrade) ? (input.maxGrade as number) : 0.35),
  );
  const strength = Math.max(
    0.1,
    Math.min(1, Number.isFinite(input.strength) ? (input.strength as number) : 1),
  );

  // 1) Subdivide polyline segments densely so grade clamping follows terrain continuously
  const stepMax = Math.max(4, hf.cellSize * 0.5);
  const dense: [number, number][] = [];
  for (let i = 0; i < input.points.length; i += 1) {
    const p = input.points[i]!;
    if (!Number.isFinite(p[0]) || !Number.isFinite(p[1])) continue;
    if (dense.length === 0) {
      dense.push([p[0], p[1]]);
      continue;
    }
    const prev = dense[dense.length - 1]!;
    const dist = Math.hypot(p[0] - prev[0], p[1] - prev[1]);
    const steps = Math.max(1, Math.ceil(dist / stepMax));
    for (let s = 1; s <= steps; s += 1) {
      const t = s / steps;
      dense.push([prev[0] + (p[0] - prev[0]) * t, prev[1] + (p[1] - prev[1]) * t]);
    }
  }
  if (dense.length < 2) return hf;

  // 2) Sample initial centerline elevation & run deterministic grade-clamping + longitudinal smoothing
  const centerH = dense.map(([px, pz]) => sampleHeightfield(hf, px, pz));
  const segLen: number[] = [0];
  for (let i = 1; i < dense.length; i += 1) {
    segLen.push(Math.hypot(dense[i]![0] - dense[i - 1]![0], dense[i]![1] - dense[i - 1]![1]));
  }
  for (let pass = 0; pass < 6; pass += 1) {
    for (let i = 1; i < dense.length; i += 1) {
      const maxDelta = maxGrade * Math.max(0.5, segLen[i] ?? stepMax);
      const diff = centerH[i]! - centerH[i - 1]!;
      if (Math.abs(diff) > maxDelta) {
        centerH[i] = centerH[i - 1]! + Math.sign(diff) * maxDelta;
      }
    }
    for (let i = dense.length - 2; i >= 0; i -= 1) {
      const maxDelta = maxGrade * Math.max(0.5, segLen[i + 1] ?? stepMax);
      const diff = centerH[i]! - centerH[i + 1]!;
      if (Math.abs(diff) > maxDelta) {
        centerH[i] = centerH[i + 1]! + Math.sign(diff) * maxDelta;
      }
    }
  }
  for (let pass = 0; pass < 2; pass += 1) {
    const snap = centerH.slice();
    for (let i = 1; i + 1 < centerH.length; i += 1) {
      centerH[i] = snap[i - 1]! * 0.25 + snap[i]! * 0.5 + snap[i + 1]! * 0.25;
    }
  }

  // 3) Restrict rasterization strictly to padded path AABB
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (const [px, pz] of dense) {
    if (px < minX) minX = px;
    if (px > maxX) maxX = px;
    if (pz < minZ) minZ = pz;
    if (pz > maxZ) maxZ = pz;
  }
  const pad = maxReach + hf.cellSize;
  const col0 = Math.max(0, Math.floor((minX - pad - hf.originX) / hf.cellSize));
  const col1 = Math.min(hf.cols - 1, Math.ceil((maxX + pad - hf.originX) / hf.cellSize));
  const row0 = Math.max(0, Math.floor((minZ - pad - hf.originZ) / hf.cellSize));
  const row1 = Math.min(hf.rows - 1, Math.ceil((maxZ + pad - hf.originZ) / hf.cellSize));

  const next = hf.heights.slice();
  let changed = false;

  for (let row = row0; row <= row1; row += 1) {
    // Match sampleHeightfield grid coordinates (`origin + index * cellSize`) so repeated conforming is idempotent.
    const cz = hf.originZ + row * hf.cellSize;
    for (let col = col0; col <= col1; col += 1) {
      const cx = hf.originX + col * hf.cellSize;
      let bestDist2 = Infinity;
      let targetH = 0;

      for (let i = 0; i + 1 < dense.length; i += 1) {
        const ax = dense[i]![0];
        const az = dense[i]![1];
        const bx = dense[i + 1]![0];
        const bz = dense[i + 1]![1];
        const dx = bx - ax;
        const dz = bz - az;
        const len2 = dx * dx + dz * dz;
        const t = len2 > 1e-9 ? Math.max(0, Math.min(1, ((cx - ax) * dx + (cz - az) * dz) / len2)) : 0;
        const projX = ax + dx * t;
        const projZ = az + dz * t;
        const d2 = (cx - projX) * (cx - projX) + (cz - projZ) * (cz - projZ);
        if (d2 < bestDist2) {
          bestDist2 = d2;
          targetH = centerH[i]! * (1 - t) + centerH[i + 1]! * t;
        }
      }

      const d = Math.sqrt(bestDist2);
      if (d > maxReach) continue;
      let w = 1;
      if (d > halfRoad) {
        const u = Math.max(0, Math.min(1, 1 - (d - halfRoad) / bankWidth));
        w = u * u * (3 - 2 * u);
      }
      const idx = heightfieldIndex(hf.cols, col, row);
      const cur = next[idx] ?? 0;
      const wasSubmerged = cur < hf.waterLevel;
      const blended = cur + (targetH - cur) * Math.min(1, strength * w);
      const clamped = applyShoreRule(blended, hf.waterLevel, { wasSubmerged });
      const rounded = Math.round(clamped * 1000) / 1000;
      if (Math.abs(rounded - cur) > 1e-4) {
        next[idx] = rounded;
        changed = true;
      }
    }
  }

  if (!changed) return hf;
  const { biomeOnly: _dropBiomeOnly, ...rest } = hf;
  return {
    ...rest,
    heights: next,
    assetRef: { ...hf.assetRef, version: hf.assetRef.version + 1 },
  };
}

export function applyAtlasPathSlopeConformToDoc(
  doc: UnifiedCanvasDoc,
  input: {
    readonly points: readonly (readonly [number, number])[];
    readonly width: number;
    readonly bankWidth?: number;
    readonly maxGrade?: number;
    readonly strength?: number;
  },
): UnifiedCanvasDoc {
  const baseHf = doc.heightfield;
  if (!baseHf || baseHf.biomeOnly) return doc;
  const nextHf = applyAtlasPathSlopeConform(baseHf, input);
  if (nextHf === baseHf) return doc;
  return {
    ...doc,
    heightfield: nextHf,
    demoSeed: false,
  };
}

export function isAtlasConformableRoadStroke(
  stroke: UnifiedCanvasDoc['strokes'][number],
): boolean {
  const floorLevel =
    typeof stroke.floorLevel === 'number' && Number.isFinite(stroke.floorLevel)
      ? Math.round(stroke.floorLevel)
      : 0;
  if (floorLevel !== 0) return false;
  if (stroke.points.length < 2 || stroke.material === 'wasser') return false;
  return (
    stroke.material === 'pflaster' ||
    stroke.material === 'erde' ||
    stroke.id.startsWith('settle-street-') ||
    stroke.id.startsWith('road.')
  );
}

/** True when `doc` has authored absolute elevation (not missing/biome-only/deltaMode) and at least one conformable ground road (#1311). */
export function canConformRoadsToHeightfield(doc: UnifiedCanvasDoc): boolean {
  return Boolean(
    doc.heightfield &&
      !doc.heightfield.biomeOnly &&
      !doc.heightfield.deltaMode &&
      doc.strokes.some(isAtlasConformableRoadStroke),
  );
}

/** Conform all road/street strokes on `doc` against `doc.heightfield` (#1311). */
export function applyAtlasAllRoadsSlopeConform(
  doc: UnifiedCanvasDoc,
  opts?: { readonly bankWidth?: number; readonly maxGrade?: number; readonly strength?: number },
): UnifiedCanvasDoc {
  const baseHf = doc.heightfield;
  if (!baseHf || baseHf.biomeOnly || baseHf.deltaMode) return doc;
  const roads = doc.strokes.filter(isAtlasConformableRoadStroke);
  if (roads.length === 0) return doc;
  let curHf = baseHf;
  for (const road of roads) {
    curHf = applyAtlasPathSlopeConform(curHf, {
      points: road.points,
      width: road.width,
      ...(opts?.bankWidth !== undefined ? { bankWidth: opts.bankWidth } : {}),
      ...(opts?.maxGrade !== undefined ? { maxGrade: opts.maxGrade } : {}),
      ...(opts?.strength !== undefined ? { strength: opts.strength } : {}),
    });
  }
  if (curHf === baseHf) return doc;
  return {
    ...doc,
    heightfield: curHf,
    demoSeed: false,
  };
}

/**
 * Bilinearly resample persisted `biomeMask`/`biomeWeights` onto a target heightfield grid so
 * `ensure_heightfield` preserves painted biome data even when grid dimensions change (#1310).
 */
export function resampleAtlasBiomeMaskToGrid(
  src: AtlasHeightfield,
  target: AtlasHeightfield,
): {
  readonly biomeMask?: readonly number[];
  readonly biomeWeights?: readonly number[];
  readonly biomeSeed?: number;
} {
  const srcLen = src.cols * src.rows;
  if (
    !src.biomeMask ||
    !src.biomeWeights ||
    src.biomeMask.length !== srcLen ||
    src.biomeWeights.length !== srcLen
  ) {
    return {};
  }
  const sameGrid =
    src.cols === target.cols &&
    src.rows === target.rows &&
    Math.abs(src.cellSize - target.cellSize) <= 1e-6 &&
    Math.abs(src.originX - target.originX) <= 1e-6 &&
    Math.abs(src.originZ - target.originZ) <= 1e-6;
  if (sameGrid) {
    return {
      biomeMask: [...src.biomeMask],
      biomeWeights: [...src.biomeWeights],
      ...(src.biomeSeed !== undefined ? { biomeSeed: src.biomeSeed } : {}),
    };
  }

  const dstLen = target.cols * target.rows;
  const nextMask = new Array<number>(dstLen).fill(0);
  const nextWeights = new Array<number>(dstLen).fill(0);
  const srcMaxX = src.originX + src.cols * src.cellSize;
  const srcMaxZ = src.originZ + src.rows * src.cellSize;

  for (let row = 0; row < target.rows; row += 1) {
    const wz = target.originZ + (row + 0.5) * target.cellSize;
    if (wz < src.originZ || wz > srcMaxZ) continue;
    const gz = Math.max(0, Math.min(src.rows - 1, (wz - src.originZ) / src.cellSize - 0.5));
    const r0 = Math.floor(gz);
    const r1 = Math.min(src.rows - 1, r0 + 1);
    const tz = gz - r0;

    for (let col = 0; col < target.cols; col += 1) {
      const wx = target.originX + (col + 0.5) * target.cellSize;
      if (wx < src.originX || wx > srcMaxX) continue;
      const gx = Math.max(0, Math.min(src.cols - 1, (wx - src.originX) / src.cellSize - 0.5));
      const c0 = Math.floor(gx);
      const c1 = Math.min(src.cols - 1, c0 + 1);
      const tx = gx - c0;

      const corners: readonly [number, number, number][] = [
        [c0, r0, (1 - tx) * (1 - tz)],
        [c1, r0, tx * (1 - tz)],
        [c0, r1, (1 - tx) * tz],
        [c1, r1, tx * tz],
      ];
      let wSum = 0;
      const codeVotes = [0, 0, 0, 0, 0, 0, 0, 0];
      for (const [sc, sr, bw] of corners) {
        const sIdx = heightfieldIndex(src.cols, sc, sr);
        const sCode = src.biomeMask[sIdx] ?? 0;
        const sWeight = src.biomeWeights[sIdx] ?? 0;
        if (sCode <= 0 || sWeight <= 0) continue;
        const w = bw * sWeight;
        wSum += w;
        codeVotes[sCode] = (codeVotes[sCode] ?? 0) + w;
      }

      const dstIdx = heightfieldIndex(target.cols, col, row);
      const clampedW = Math.max(0, Math.min(100, Math.round(wSum)));
      if (clampedW <= 0) continue;
      let bestCode = 0;
      let bestVote = -1;
      for (let c = 1; c < codeVotes.length; c += 1) {
        if ((codeVotes[c] ?? 0) > bestVote) {
          bestVote = codeVotes[c] ?? 0;
          bestCode = c;
        }
      }
      if (bestCode > 0) {
        nextMask[dstIdx] = bestCode;
        nextWeights[dstIdx] = clampedW;
      }
    }
  }

  return {
    biomeMask: nextMask,
    biomeWeights: nextWeights,
    ...(src.biomeSeed !== undefined ? { biomeSeed: src.biomeSeed } : {}),
  };
}
