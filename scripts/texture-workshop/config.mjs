/**
 * config.mjs — Single source of truth for the #1522 MapSynth Texture Workshop spike.
 * Defines pinned external MapSynth commit, presets, Poly Haven CC0 hi-res sources,
 * Terra Cona camera presets (via setView), and GPU memory estimation formulas.
 */
import os from 'node:os';
import path from 'node:path';

export const MAPSYNTH_REPO_URL = 'https://github.com/xirtus/Mapsynth.git';
export const MAPSYNTH_PINNED_COMMIT = '8b407c5f54c63415d3c180255ff3d35b8b10f9b9';
export const MAPSYNTH_LICENSE = 'MPL-2.0';

export const WORKSHOP_TMP_ROOT = path.join(
  process.env.SAGATREE_TEXTURE_WORKSHOP_DIR || path.join(os.tmpdir(), 'sagatree-texture-workshop'),
);

export const MATERIALS = [
  {
    key: 'cobble',
    labelDe: 'Pflaster',
    polyhavenId: 'cobblestone_floor_04',
    polyhavenPage: 'https://polyhaven.com/a/cobblestone_floor_04',
    mapsynthPreset: 'cobblestone_square',
    mapsynthEngine: 'masonry',
    mapsynthSeed: 7,
  },
  {
    key: 'rock',
    labelDe: 'Fels',
    polyhavenId: 'rock_face',
    polyhavenPage: 'https://polyhaven.com/a/rock_face',
    mapsynthPreset: 'rock_face',
    mapsynthEngine: 'rock',
    mapsynthSeed: 7,
  },
  {
    key: 'forest',
    labelDe: 'Waldboden',
    polyhavenId: 'forest_leaves_02',
    polyhavenPage: 'https://polyhaven.com/a/forest_leaves_02',
    mapsynthPreset: 'forest_floor',
    mapsynthEngine: 'ground',
    mapsynthSeed: 7,
  },
];

export const BLACK_STONE_VARIANT = {
  key: 'rock_black_stone',
  baseMaterialKey: 'rock',
  labelDe: 'Schwarzer Stein (Kontrast-Umfärbung)',
  mapsynthPreset: 'rock_face',
  mapsynthEngine: 'rock',
  mapsynthSeed: 7,
  recolorParams: {
    method: 'luminance-preserving-contrast-s-curve',
    lowPercentile: 5,
    highPercentile: 96,
    targetMinLinear: 0.018,
    targetMaxLinear: 0.22,
    gamma: 1.15,
    contrastBoost: 1.35,
    tintRgb: [0.92, 0.96, 1.05],
    roughnessScale: 0.88,
  },
};

export const RESOLUTIONS = [
  { tag: '1k', size: 1024 },
  { tag: '2k', size: 2048 },
];

export const CHANNELS = ['diff', 'nor', 'rough'];

/**
 * Terra Cona camera views passed to window.__sagatreeAtlas.setView(..., false).
 * Covers Nahzoom (close-up) and mittlere Kamera (medium) for Pflaster, Fels, Waldboden.
 * Coordinates are in Terra Cona world space (0..1550).
 */
export const TERRA_CONA_VIEWS = [
  {
    id: 'cobble_closeup',
    material: 'cobble',
    labelDe: 'Pflaster – Nahzoom',
    blueprintSlug: '05-walhaven',
    view: { span: 4.5, pitchRad: 0.62, yawRad: 0.42 },
  },
  {
    id: 'cobble_medium',
    material: 'cobble',
    labelDe: 'Pflaster – Mittlere Kamera',
    blueprintSlug: '05-walhaven',
    view: { span: 16, pitchRad: 0.78, yawRad: 0.42 },
  },
  {
    id: 'rock_closeup',
    material: 'rock',
    labelDe: 'Fels (Fusai-Vulkan) – Nahzoom',
    // FUSAI_VOLCANO_CENTER: terraConaMapX(914.5)=1417.475, terraConaMapZ(352.7)=596.767
    view: { x: 1417.5, z: 596.8, span: 5, pitchRad: 0.58, yawRad: 0.55 },
  },
  {
    id: 'rock_medium',
    material: 'rock',
    labelDe: 'Fels (Fusai-Vulkan) – Mittlere Kamera',
    view: { x: 1417.5, z: 596.8, span: 18, pitchRad: 0.76, yawRad: 0.55 },
  },
  {
    id: 'forest_closeup',
    material: 'forest',
    labelDe: 'Waldboden – Nahzoom',
    // Dense forested region in northern/central Terra Cona
    view: { x: 400, z: 1256, span: 5, pitchRad: 0.60, yawRad: 0.35 },
  },
  {
    id: 'forest_medium',
    material: 'forest',
    labelDe: 'Waldboden – Mittlere Kamera',
    view: { x: 400, z: 1256, span: 18, pitchRad: 0.78, yawRad: 0.35 },
  },
];

/**
 * Estimate GPU VRAM (bytes) for a square texture with full mipmap chain (factor 4/3).
 * - WebP / PNG / JPG decode on CPU and upload as uncompressed RGBA8 (4 B/px).
 * - KTX2 UASTC transcodes on GPU to BC7 (Desktop) or ASTC 4x4 (Apple Silicon / Mobile) = 1 B/px (8 bpp).
 * - KTX2 ETC1S transcodes to BC1/ETC2/ASTC ≈ 0.5 B/px (4 bpp).
 */
export function estimateGpuMemoryBytes(sizePx, format, channelsCount = 3) {
  const mipFactor = 4 / 3;
  const px = sizePx * sizePx;
  const bytesPerPixel = format === 'ktx2-uastc' ? 1.0 : format === 'ktx2-etc1s' ? 0.5 : 4.0;
  return Math.round(px * bytesPerPixel * mipFactor * channelsCount);
}
