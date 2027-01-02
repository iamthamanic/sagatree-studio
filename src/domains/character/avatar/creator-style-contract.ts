/**
 * SagaTree Avatar Creator Style Contract v1 — pure domain (no React / Three / network).
 * Location: src/domains/character/avatar/creator-style-contract.ts
 * Defines morph triangle, skin/eye/hair shaders, skin decal layers & stage preview enums.
 */

import type { AvatarMorphFaceKey } from './morph-contract';
import type { CharacterAvatarDto } from '../domain/character.entity';
import { validateAvatarPiercings, type AvatarPiercingItemV1 } from './piercing-contract';
import { normalizeModularWardrobe, type AvatarModularWardrobeV1 } from './modular-wardrobe-contract';
import { normalizeHiddenEquipmentSlots } from './inventory-avatar-bridge';
import type { EquipmentSlot } from '../inventory-v2/primitives';
import {
  isCyberwareSeamPatternId,
  isEyebrowTraitId,
  isHeroFacePresetId,
  isLipPatternStyleId,
  isRuneTattooPatternId,
  sanitizeCustomDecalDataUrl,
  validateHornStyle,
  validateMuscleVisibility,
  type AvatarHornStyleV1,
  type AvatarMuscleVisibilityMapV1,
  type HeroFacePresetId,
} from './creator-style-catalog';

const ALLOWED_FACE_MORPH_KEY_MAP: Readonly<Record<AvatarMorphFaceKey, true>> = {
  faceWidth: true,
  faceLength: true,
  jawWidth: true,
  chin: true,
  cheekbones: true,
  noseWidth: true,
  noseLength: true,
  eyeSize: true,
  eyeSpacing: true,
  eyeAngle: true,
  mouthWidth: true,
  lipFullness: true,
  earSize: true,
  headDepth: true,
  foreheadHeight: true,
  foreheadSlope: true,
  browHeight: true,
  browAngle: true,
  eyeDepth: true,
  eyeHeight: true,
  upperEyelid: true,
  eyeShape: true,
  noseBridge: true,
  noseHump: true,
  noseTipAngle: true,
  noseTipDepth: true,
  nostrilWidth: true,
  upperLipSize: true,
  lowerLipSize: true,
  mouthHeight: true,
  mouthCorners: true,
  mouthDepth: true,
  cheekFullness: true,
  jawHeight: true,
  chinPrognathism: true,
  earPoint: true,
  earFlare: true,
  earHeight: true,
  earLobe: true,
};
const ALLOWED_FACE_MORPH_KEYS = Object.keys(ALLOWED_FACE_MORPH_KEY_MAP) as readonly AvatarMorphFaceKey[];

export const CREATOR_STYLE_CONTRACT_VERSION = 'SagaTreeAvatarCreatorStyleV1' as const;

export const FACE_PRESET_IDS = [
  'heroic',
  'noble',
  'rugged',
  'elven',
  'soft',
  'stern',
  'mystic',
  'cyber',
] as const;

export type FacePresetId = (typeof FACE_PRESET_IDS)[number];

export interface FacePresetMeta {
  id: FacePresetId;
  targetName: `sd_face_preset_${number}`;
  labelDe: string;
  effectDe: string;
  thumbnailPath: string;
}

export const FACE_PRESET_CATALOG: readonly FacePresetMeta[] = [
  { id: 'heroic', targetName: 'sd_face_preset_0', labelDe: 'Heroisch', effectDe: 'Markanter Kiefer, breite Stirn, entschlossener Blick', thumbnailPath: '/assets/avatars/thumbs/face-presets/heroic.webp' },
  { id: 'noble', targetName: 'sd_face_preset_1', labelDe: 'Edel', effectDe: 'Schlankes Gesicht, hohe Wangenknochen, feine Nase', thumbnailPath: '/assets/avatars/thumbs/face-presets/noble.webp' },
  { id: 'rugged', targetName: 'sd_face_preset_2', labelDe: 'Markant', effectDe: 'Kräftiger Kiefer, tiefere Brauen, breiter Nasenrücken', thumbnailPath: '/assets/avatars/thumbs/face-presets/rugged.webp' },
  { id: 'elven', targetName: 'sd_face_preset_3', labelDe: 'Elfenhaft', effectDe: 'Schmales Kinn, mandelförmige Augen, spitze Ohren-Anmutung', thumbnailPath: '/assets/avatars/thumbs/face-presets/elven.webp' },
  { id: 'soft', targetName: 'sd_face_preset_4', labelDe: 'Sanft', effectDe: 'Weiche Wangen, rundere Konturen, größere Augen', thumbnailPath: '/assets/avatars/thumbs/face-presets/soft.webp' },
  { id: 'stern', targetName: 'sd_face_preset_5', labelDe: 'Streng', effectDe: 'Abgesenkte Brauen, schmalere Lippen, kantige Linien', thumbnailPath: '/assets/avatars/thumbs/face-presets/stern.webp' },
  { id: 'mystic', targetName: 'sd_face_preset_6', labelDe: 'Mystisch', effectDe: 'Hohe Stirn, tief liegende Augen, geheimnisvolles Profil', thumbnailPath: '/assets/avatars/thumbs/face-presets/mystic.webp' },
  { id: 'cyber', targetName: 'sd_face_preset_7', labelDe: 'Cyber', effectDe: 'Präzise, symmetrische Kantigkeit & schmale Augenpartie', thumbnailPath: '/assets/avatars/thumbs/face-presets/cyber.webp' },
] as const;

export interface AvatarFaceTriangleStateV1 {
  /** When false, no `sd_face_preset_*` blend is forced (neutral rest face). */
  enabled: boolean;
  corners: readonly [FacePresetId, FacePresetId, FacePresetId];
  /** Normalized barycentric weights summing to 1. */
  weights: readonly [number, number, number];
}

export interface SkinColorPreset {
  id: string;
  labelDe: string;
  hex: string;
  group: 'natural' | 'fantasy';
  defaultMetallic?: number;
}

export const SKIN_COLOR_PRESETS: readonly SkinColorPreset[] = [
  { id: 'porcelain', labelDe: 'Porzellan', hex: '#F5E6D3', group: 'natural' },
  { id: 'fair', labelDe: 'Hell', hex: '#E8C6A8', group: 'natural' },
  { id: 'warm', labelDe: 'Warm', hex: '#D4A37A', group: 'natural' },
  { id: 'olive', labelDe: 'Olive', hex: '#B98A5C', group: 'natural' },
  { id: 'bronze', labelDe: 'Bronze', hex: '#8D5B3C', group: 'natural' },
  { id: 'deep', labelDe: 'Tiefbraun', hex: '#5A3825', group: 'natural' },
  { id: 'orc-green', labelDe: 'Ork-Grün', hex: '#7FA06B', group: 'fantasy' },
  { id: 'forest-orc', labelDe: 'Wald-Ork', hex: '#567448', group: 'fantasy' },
  { id: 'drow-violet', labelDe: 'Drow-Violett', hex: '#6D5B84', group: 'fantasy' },
  { id: 'tiefling-red', labelDe: 'Tiefling-Rot', hex: '#A8443F', group: 'fantasy' },
  { id: 'alien-blue', labelDe: 'Alien-Eisblau', hex: '#A9C8D4', group: 'fantasy' },
  { id: 'ash-grey', labelDe: 'Asche-Grau', hex: '#8C939E', group: 'fantasy' },
  { id: 'cyborg-chrome', labelDe: 'Cyborg-Chrom', hex: '#B8C4D0', group: 'fantasy', defaultMetallic: 0.72 },
] as const;

export interface AvatarSkinStyleV1 {
  metallic: number;
  wrinkleIntensity: number;
  muscleVisibility?: AvatarMuscleVisibilityMapV1;
}

export const EYE_PUPIL_TYPES = ['normal', 'cat', 'demon', 'cyber', 'blind'] as const;
export type EyePupilType = (typeof EYE_PUPIL_TYPES)[number];

export const EYE_PUPIL_LABELS_DE: Readonly<Record<EyePupilType, string>> = {
  normal: 'Normal',
  cat: 'Katze',
  demon: 'Dämon',
  cyber: 'Cyber-Fadenkreuz',
  blind: 'Blind / Trüb',
};

export const EYE_SCLERA_COLORS = ['white', 'black', 'red'] as const;
export type EyeScleraColor = (typeof EYE_SCLERA_COLORS)[number];

export const EYE_SCLERA_HEX: Readonly<Record<EyeScleraColor, string>> = {
  white: '#F4F6F8',
  black: '#111318',
  red: '#7A1F26',
};

export const EYE_SCLERA_LABELS_DE: Readonly<Record<EyeScleraColor, string>> = {
  white: 'Weiß',
  black: 'Schwarz',
  red: 'Rot',
};

export interface EyeIrisPreset {
  id: string;
  labelDe: string;
  hex: string;
}

export const EYE_IRIS_PRESETS: readonly EyeIrisPreset[] = [
  { id: 'sky', labelDe: 'Eisblau', hex: '#3B9AD9' },
  { id: 'cyber-cyan', labelDe: 'Cyber-Cyan', hex: '#22D3EE' },
  { id: 'emerald', labelDe: 'Smaragd', hex: '#2E9F6A' },
  { id: 'amber', labelDe: 'Bernstein', hex: '#DBA038' },
  { id: 'crimson', labelDe: 'Purpurrot', hex: '#C83B3E' },
  { id: 'amethyst', labelDe: 'Amethyst', hex: '#8F5CD6' },
  { id: 'obsidian', labelDe: 'Obsidian', hex: '#262B35' },
  { id: 'hazel', labelDe: 'Haselnuss', hex: '#7A5430' },
] as const;

export interface AvatarEyeStyleV1 {
  heterochromia: boolean;
  leftIrisColor: string;
  rightIrisColor: string;
  pupilType: EyePupilType;
  scleraColor: EyeScleraColor;
  emissiveGlow: number;
}

export const SKIN_LAYER_KINDS = [
  'scar',
  'rune_tattoo',
  'warpaint',
  'freckles',
  'makeup_lips',
  'makeup_eyeshadow',
  'cyberware_seams',
] as const;

export type SkinLayerKind = (typeof SKIN_LAYER_KINDS)[number];

export const SKIN_LAYER_LABELS_DE: Readonly<Record<SkinLayerKind, string>> = {
  scar: 'Narbe',
  rune_tattoo: 'Runen-Tattoo',
  warpaint: 'Kriegsbemalung',
  freckles: 'Sommersprossen',
  makeup_lips: 'Lippen-Make-up',
  makeup_eyeshadow: 'Lidschatten',
  cyberware_seams: 'Cyberware-Gesichtsfugen',
};

export const MAX_SKIN_LAYERS = 8;

export interface AvatarSkinLayerV1 {
  id: string;
  kind: SkinLayerKind;
  enabled: boolean;
  color: string;
  opacity: number;
  offsetX: number;
  offsetY: number;
  scale: number;
  rotationDeg: number;
  patternId?: string;
  metallic?: number;
  secondaryColor?: string;
  customDataUrl?: string;
}

export interface AvatarHairShaderV1 {
  baseColor: string;
  highlightColor: string;
  highlightStrength: number;
  graying: number;
  /** Optional independent beard color (hex). Undefined means match head hair. */
  beardColor?: string;
  /** Optional independent eyebrow color (hex). Undefined means match head hair. */
  eyebrowColor?: string;
  /** Optional independent beard trait id so Hair and Beard can be worn simultaneously. */
  beardTraitId?: string;
  /** Optional independent 3D eyebrow trait id (synced to eyebrow/hair color & graying). */
  eyebrowTraitId?: string;
}

export const AVATAR_LIGHTING_MODES = ['daylight', 'tavern', 'cyberpunk_neon'] as const;
export type AvatarLightingModeId = (typeof AVATAR_LIGHTING_MODES)[number];

export const AVATAR_LIGHTING_MODE_LABELS_DE: Readonly<Record<AvatarLightingModeId, string>> = {
  daylight: 'Tageslicht',
  tavern: 'Taverne',
  cyberpunk_neon: 'Cyberpunk-Neon',
};

export const AVATAR_IDLE_POSES = ['relaxed', 'proud', 'combat_ready', 'stealth', 'arcane'] as const;
export type AvatarIdlePoseId = (typeof AVATAR_IDLE_POSES)[number];

export const AVATAR_IDLE_POSE_LABELS_DE: Readonly<Record<AvatarIdlePoseId, string>> = {
  relaxed: 'Entspannt',
  proud: 'Stolz',
  combat_ready: 'Kampfbereit',
  stealth: 'Schleichend',
  arcane: 'Arkan',
};

export const AVATAR_VIEWPORT_OUTFIT_MODES = ['armor', 'casual', 'base_underwear'] as const;
export type AvatarViewportOutfitMode = (typeof AVATAR_VIEWPORT_OUTFIT_MODES)[number];

export const AVATAR_VIEWPORT_OUTFIT_LABELS_DE: Readonly<Record<AvatarViewportOutfitMode, string>> = {
  armor: 'Rüstung / Outfit',
  casual: 'Alltag',
  base_underwear: 'Basis (Unterwäsche)',
};

export interface AvatarCreatorStyleV1 {
  contractVersion: typeof CREATOR_STYLE_CONTRACT_VERSION;
  faceTriangle: AvatarFaceTriangleStateV1;
  skin: AvatarSkinStyleV1;
  eyes: AvatarEyeStyleV1;
  skinLayers: readonly AvatarSkinLayerV1[];
  hair: AvatarHairShaderV1;
  horns?: AvatarHornStyleV1;
  piercings?: readonly AvatarPiercingItemV1[];
  heroFacePresetId?: HeroFacePresetId;
  heroFaceDetailStrength?: number;
  wardrobe?: AvatarModularWardrobeV1;
  hiddenEquipmentSlots?: readonly EquipmentSlot[];
}

const HEX_RE = /^#[0-9A-Fa-f]{6}$/;
const LAYER_ID_RE = /^[a-z0-9][a-z0-9_-]{0,47}$/;

function isPlainRecord(v: unknown): v is Record<string, unknown> {
  if (v === null || typeof v !== 'object' || Array.isArray(v)) return false;
  const proto = Object.getPrototypeOf(v);
  return proto === Object.prototype || proto === null;
}

function clamp(v: unknown, min: number, max: number, fallback: number): number {
  if (typeof v !== 'number' || !Number.isFinite(v)) return fallback;
  const c = Math.max(min, Math.min(max, v));
  return Object.is(c, -0) ? 0 : c;
}

function sanitizeRng(rng: () => number): number {
  const value = rng();
  if (typeof value !== 'number' || !Number.isFinite(value)) return 0.5;
  return Math.max(0, Math.min(0.999999999, value));
}

function sanitizeHex(v: unknown, fallback: string): string {
  if (typeof v !== 'string') return fallback;
  const trimmed = v.trim();
  return HEX_RE.test(trimmed) ? trimmed.toUpperCase() : fallback;
}

function isFacePresetId(v: unknown): v is FacePresetId {
  return typeof v === 'string' && (FACE_PRESET_IDS as readonly string[]).includes(v);
}

function isEyePupilType(v: unknown): v is EyePupilType {
  return typeof v === 'string' && (EYE_PUPIL_TYPES as readonly string[]).includes(v);
}

function isEyeScleraColor(v: unknown): v is EyeScleraColor {
  return typeof v === 'string' && (EYE_SCLERA_COLORS as readonly string[]).includes(v);
}

function isSkinLayerKind(v: unknown): v is SkinLayerKind {
  return typeof v === 'string' && (SKIN_LAYER_KINDS as readonly string[]).includes(v);
}

export function getFacePresetMeta(id: FacePresetId): FacePresetMeta {
  return FACE_PRESET_CATALOG.find((p) => p.id === id) ?? FACE_PRESET_CATALOG[0];
}

export function normalizeTriangleWeights(
  wA: number,
  wB: number,
  wC: number,
): readonly [number, number, number] {
  const a = Math.max(0, Number.isFinite(wA) ? wA : 0);
  const b = Math.max(0, Number.isFinite(wB) ? wB : 0);
  const c = Math.max(0, Number.isFinite(wC) ? wC : 0);
  const maxVal = Math.max(a, b, c);
  if (maxVal <= 1e-12) return [1 / 3, 1 / 3, 1 / 3];
  // Scale by maxVal before summing so finite inputs near Number.MAX_VALUE never overflow to Infinity.
  const sa = a / maxVal;
  const sb = b / maxVal;
  const sc = c / maxVal;
  const sum = sa + sb + sc;
  if (!Number.isFinite(sum) || sum <= 1e-12) return [1 / 3, 1 / 3, 1 / 3];
  return [sa / sum, sb / sum, sc / sum];
}

/**
 * Triangle vertices in normalized [0..1] SVG space:
 * A (top), B (bottom-left), C (bottom-right).
 */
export const TRIANGLE_VERTICES = {
  a: { x: 0.5, y: 0.08 },
  b: { x: 0.1, y: 0.88 },
  c: { x: 0.9, y: 0.88 },
} as const;

export function trianglePointFromWeights(
  weights: readonly [number, number, number],
): { x: number; y: number } {
  const [wa, wb, wc] = normalizeTriangleWeights(weights[0], weights[1], weights[2]);
  return {
    x: wa * TRIANGLE_VERTICES.a.x + wb * TRIANGLE_VERTICES.b.x + wc * TRIANGLE_VERTICES.c.x,
    y: wa * TRIANGLE_VERTICES.a.y + wb * TRIANGLE_VERTICES.b.y + wc * TRIANGLE_VERTICES.c.y,
  };
}

/** Project any pointer point in [0..1] SVG space onto the closest point of the triangle (Voronoi regions). */
export function barycentricFromTrianglePoint(
  px: number,
  py: number,
): readonly [number, number, number] {
  if (!Number.isFinite(px) || !Number.isFinite(py)) return [1 / 3, 1 / 3, 1 / 3];
  const { a, b, c } = TRIANGLE_VERTICES;
  const abx = b.x - a.x;
  const aby = b.y - a.y;
  const acx = c.x - a.x;
  const acy = c.y - a.y;
  const apx = px - a.x;
  const apy = py - a.y;

  const d1 = abx * apx + aby * apy;
  const d2 = acx * apx + acy * apy;
  if (d1 <= 0 && d2 <= 0) return [1, 0, 0];

  const bpx = px - b.x;
  const bpy = py - b.y;
  const d3 = abx * bpx + aby * bpy;
  const d4 = acx * bpx + acy * bpy;
  if (d3 >= 0 && d4 <= d3) return [0, 1, 0];

  const vc = d1 * d4 - d3 * d2;
  if (vc <= 0 && d1 >= 0 && d3 <= 0) {
    const v = d1 / (d1 - d3);
    return [1 - v, v, 0];
  }

  const cpx = px - c.x;
  const cpy = py - c.y;
  const d5 = abx * cpx + aby * cpy;
  const d6 = acx * cpx + acy * cpy;
  if (d6 >= 0 && d5 <= d6) return [0, 0, 1];

  const vb = d5 * d2 - d1 * d6;
  if (vb <= 0 && d2 >= 0 && d6 <= 0) {
    const w = d2 / (d2 - d6);
    return [1 - w, 0, w];
  }

  const va = d3 * d6 - d5 * d4;
  if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) {
    const w = (d4 - d3) / (d4 - d3 + (d5 - d6));
    return [0, 1 - w, w];
  }

  const sum = va + vb + vc;
  if (sum <= 1e-12) return [1 / 3, 1 / 3, 1 / 3];
  const inv = 1 / sum;
  return normalizeTriangleWeights(va * inv, vb * inv, vc * inv);
}

/**
 * Expand an active triangle into `sd_face_preset_0..7` morph target weights.
 * Sums duplicate corners cleanly when a user picks the same preset on two corners.
 */
export function resolveFacePresetTargetWeights(
  triangle: AvatarFaceTriangleStateV1 | undefined,
): Record<string, number> {
  const result: Record<string, number> = {};
  for (const preset of FACE_PRESET_CATALOG) {
    result[preset.targetName] = 0;
  }
  if (!triangle || !triangle.enabled) return result;
  if (!Array.isArray(triangle.weights) || !Array.isArray(triangle.corners)) return result;
  const weights = normalizeTriangleWeights(
    triangle.weights[0],
    triangle.weights[1],
    triangle.weights[2],
  );
  for (let i = 0; i < 3; i += 1) {
    const corner = triangle.corners[i];
    if (!isFacePresetId(corner)) continue;
    const meta = getFacePresetMeta(corner);
    result[meta.targetName] = Math.min(1, (result[meta.targetName] ?? 0) + weights[i]);
  }
  return result;
}

/**
 * Produce a subtle "similar variation" around the current face triangle and expert face sliders.
 * Always enables the resulting triangle (`enabled: true`). Uses deterministic injected `rng` for tests.
 */
export function generateSimilarFaceVariation(
  triangle: AvatarFaceTriangleStateV1,
  currentFaceMorphs: Readonly<Partial<Record<AvatarMorphFaceKey, number>>>,
  rng: () => number = Math.random,
): {
  triangle: AvatarFaceTriangleStateV1;
  faceOverrides: Partial<Record<AvatarMorphFaceKey, number>>;
} {
  const baseWeights = Array.isArray(triangle.weights)
    ? normalizeTriangleWeights(triangle.weights[0], triangle.weights[1], triangle.weights[2])
    : ([1 / 3, 1 / 3, 1 / 3] as const);
  const jitter = () => (sanitizeRng(rng) * 2 - 1) * 0.16;
  const nextWeights = normalizeTriangleWeights(
    baseWeights[0] + jitter(),
    baseWeights[1] + jitter(),
    baseWeights[2] + jitter(),
  );
  const faceOverrides: Partial<Record<AvatarMorphFaceKey, number>> = {};
  if (isPlainRecord(currentFaceMorphs)) {
    for (const key of ALLOWED_FACE_MORPH_KEYS) {
      if (!Object.prototype.hasOwnProperty.call(currentFaceMorphs, key)) continue;
      const prev = currentFaceMorphs[key];
      const safePrev = typeof prev === 'number' && Number.isFinite(prev) ? prev : 0;
      const raw = safePrev + (sanitizeRng(rng) * 2 - 1) * 0.14;
      const snapped = Math.round(Math.max(-1, Math.min(1, raw)) * 20) / 20;
      faceOverrides[key] = Object.is(snapped, -0) ? 0 : snapped;
    }
  }
  const corners = Array.isArray(triangle.corners) ? triangle.corners : (['heroic', 'noble', 'soft'] as const);
  return {
    triangle: {
      enabled: true,
      corners: [
        isFacePresetId(corners[0]) ? corners[0] : 'heroic',
        isFacePresetId(corners[1]) ? corners[1] : 'noble',
        isFacePresetId(corners[2]) ? corners[2] : 'soft',
      ],
      weights: nextWeights,
    },
    faceOverrides,
  };
}

export function createDefaultSkinLayer(
  kind: SkinLayerKind,
  id?: string,
  existingIds?: ReadonlySet<string>,
): AvatarSkinLayerV1 {
  const trimmed = typeof id === 'string' ? id.trim() : '';
  let layerId = trimmed && LAYER_ID_RE.test(trimmed) ? trimmed : '';
  if (!layerId || existingIds?.has(layerId)) {
    if (existingIds) {
      let n = existingIds.size;
      layerId = `${kind}-${n}`;
      while (existingIds.has(layerId)) {
        n += 1;
        layerId = `${kind}-${n}`;
      }
    } else {
      layerId = `${kind}-${Math.floor(Math.random() * 1e6)}`;
    }
  }
  switch (kind) {
    case 'scar':
      return {
        id: layerId,
        kind,
        enabled: true,
        color: '#8E433C',
        opacity: 0.78,
        offsetX: 0.16,
        offsetY: 0.02,
        scale: 1,
        rotationDeg: -14,
      };
    case 'rune_tattoo':
      return {
        id: layerId,
        kind,
        enabled: true,
        color: '#22D3EE',
        opacity: 0.85,
        offsetX: 0,
        offsetY: -0.22,
        scale: 1,
        rotationDeg: 0,
      };
    case 'warpaint':
      return {
        id: layerId,
        kind,
        enabled: true,
        color: '#1C2430',
        opacity: 0.76,
        offsetX: 0,
        offsetY: 0.04,
        scale: 1,
        rotationDeg: 0,
      };
    case 'freckles':
      return {
        id: layerId,
        kind,
        enabled: true,
        color: '#9A6B4A',
        opacity: 0.55,
        offsetX: 0,
        offsetY: 0.06,
        scale: 1,
        rotationDeg: 0,
      };
    case 'makeup_lips':
      return {
        id: layerId,
        kind,
        enabled: true,
        color: '#8F2D45',
        opacity: 0.7,
        offsetX: 0,
        offsetY: 0,
        scale: 1,
        rotationDeg: 0,
        patternId: 'solid',
        metallic: 0.12,
        secondaryColor: '#3B1826',
      };
    case 'makeup_eyeshadow':
      return {
        id: layerId,
        kind,
        enabled: true,
        color: '#3B2852',
        opacity: 0.68,
        offsetX: 0,
        offsetY: -0.02,
        scale: 1,
        rotationDeg: 0,
      };
    case 'cyberware_seams':
      return {
        id: layerId,
        kind,
        enabled: true,
        color: '#22D3EE',
        opacity: 0.9,
        offsetX: 0,
        offsetY: 0.18,
        scale: 1,
        rotationDeg: 0,
        patternId: 'netrunner-classic',
      };
  }
}

export function createDefaultAvatarCreatorStyle(): AvatarCreatorStyleV1 {
  return {
    contractVersion: CREATOR_STYLE_CONTRACT_VERSION,
    faceTriangle: {
      enabled: false,
      corners: ['heroic', 'noble', 'soft'],
      weights: [1 / 3, 1 / 3, 1 / 3],
    },
    skin: {
      metallic: 0,
      wrinkleIntensity: 0,
    },
    eyes: {
      heterochromia: false,
      leftIrisColor: '#3B9AD9',
      rightIrisColor: '#3B9AD9',
      pupilType: 'normal',
      scleraColor: 'white',
      emissiveGlow: 0,
    },
    skinLayers: [],
    hair: {
      baseColor: '#231D1A',
      highlightColor: '#6C5442',
      highlightStrength: 0.25,
      graying: 0,
    },
  };
}

export function validateAvatarCreatorStyle(input: unknown): AvatarCreatorStyleV1 {
  const defaults = createDefaultAvatarCreatorStyle();
  if (!isPlainRecord(input)) return defaults;
  const raw = input;

  // faceTriangle
  let faceTriangle = defaults.faceTriangle;
  if (isPlainRecord(raw.faceTriangle)) {
    const t = raw.faceTriangle;
    const rawCorners = Array.isArray(t.corners) ? t.corners : [];
    const c0 = isFacePresetId(rawCorners[0]) ? rawCorners[0] : defaults.faceTriangle.corners[0];
    const c1 = isFacePresetId(rawCorners[1]) ? rawCorners[1] : defaults.faceTriangle.corners[1];
    const c2 = isFacePresetId(rawCorners[2]) ? rawCorners[2] : defaults.faceTriangle.corners[2];
    const rawW = Array.isArray(t.weights) ? t.weights : [];
    faceTriangle = {
      enabled: Boolean(t.enabled),
      corners: [c0, c1, c2],
      weights: normalizeTriangleWeights(
        typeof rawW[0] === 'number' ? rawW[0] : 1 / 3,
        typeof rawW[1] === 'number' ? rawW[1] : 1 / 3,
        typeof rawW[2] === 'number' ? rawW[2] : 1 / 3,
      ),
    };
  }

  // skin
  const rawSkin = isPlainRecord(raw.skin) ? raw.skin : {};
  const muscleVisibility = validateMuscleVisibility(rawSkin.muscleVisibility);
  const skin: AvatarSkinStyleV1 = {
    metallic: clamp(rawSkin.metallic, 0, 1, defaults.skin.metallic),
    wrinkleIntensity: clamp(rawSkin.wrinkleIntensity, 0, 1, defaults.skin.wrinkleIntensity),
    ...(muscleVisibility ? { muscleVisibility } : {}),
  };

  // eyes
  const rawEyes = isPlainRecord(raw.eyes) ? raw.eyes : {};
  const leftIrisColor = sanitizeHex(rawEyes.leftIrisColor, defaults.eyes.leftIrisColor);
  const heterochromia = Boolean(rawEyes.heterochromia);
  const rightIrisColor = heterochromia
    ? sanitizeHex(rawEyes.rightIrisColor, leftIrisColor)
    : leftIrisColor;
  const eyes: AvatarEyeStyleV1 = {
    heterochromia,
    leftIrisColor,
    rightIrisColor,
    pupilType: isEyePupilType(rawEyes.pupilType) ? rawEyes.pupilType : defaults.eyes.pupilType,
    scleraColor: isEyeScleraColor(rawEyes.scleraColor) ? rawEyes.scleraColor : defaults.eyes.scleraColor,
    emissiveGlow: clamp(rawEyes.emissiveGlow, 0, 1, defaults.eyes.emissiveGlow),
  };

  // skinLayers
  const skinLayers: AvatarSkinLayerV1[] = [];
  if (Array.isArray(raw.skinLayers)) {
    const seenIds = new Set<string>();
    for (const item of raw.skinLayers) {
      if (skinLayers.length >= MAX_SKIN_LAYERS) break;
      if (!isPlainRecord(item)) continue;
      const l = item;
      if (!isSkinLayerKind(l.kind)) continue;
      const preset = createDefaultSkinLayer(l.kind);
      let candidate =
        typeof l.id === 'string' && LAYER_ID_RE.test(l.id.trim())
          ? l.id.trim()
          : `${l.kind}-${skinLayers.length}`;
      let suffix = skinLayers.length;
      while (seenIds.has(candidate)) {
        candidate = `${l.kind}-${suffix}`;
        suffix += 1;
      }
      seenIds.add(candidate);
      const patternId =
        l.kind === 'cyberware_seams' && isCyberwareSeamPatternId(l.patternId)
          ? l.patternId
          : l.kind === 'makeup_lips' && isLipPatternStyleId(l.patternId)
            ? l.patternId
            : l.kind === 'rune_tattoo' && isRuneTattooPatternId(l.patternId)
              ? l.patternId
              : preset.patternId;
      const metallic =
        l.kind === 'makeup_lips'
          ? clamp(l.metallic, 0, 1, preset.metallic ?? 0.12)
          : undefined;
      const secondaryColor =
        l.kind === 'makeup_lips'
          ? sanitizeHex(l.secondaryColor, preset.secondaryColor ?? '#3B1826')
          : undefined;
      const canCarryCustomDecal =
        l.kind === 'rune_tattoo' ||
        l.kind === 'warpaint' ||
        l.kind === 'scar' ||
        l.kind === 'makeup_lips';
      const customDataUrl = canCarryCustomDecal ? sanitizeCustomDecalDataUrl(l.customDataUrl) : undefined;
      skinLayers.push({
        id: candidate,
        kind: l.kind,
        enabled: typeof l.enabled === 'boolean' ? l.enabled : true,
        color: sanitizeHex(l.color, preset.color),
        opacity: clamp(l.opacity, 0, 1, preset.opacity),
        offsetX: clamp(l.offsetX, -1, 1, preset.offsetX),
        offsetY: clamp(l.offsetY, -1, 1, preset.offsetY),
        scale: clamp(l.scale, 0.25, 2.5, preset.scale),
        rotationDeg: clamp(l.rotationDeg, -180, 180, preset.rotationDeg),
        ...(patternId ? { patternId } : {}),
        ...(metallic !== undefined ? { metallic } : {}),
        ...(secondaryColor ? { secondaryColor } : {}),
        ...(customDataUrl ? { customDataUrl } : {}),
      });
    }
  }

  // hair — beard IDs kept in sync with FACIAL_HAIR in content-pack-v1.ts (bundled via esbuild in Node self-tests).
  const rawHair = isPlainRecord(raw.hair) ? raw.hair : {};
  const allowedBeardIds = new Set(['beard-short', 'beard-full', 'beard-braided', 'goatee', 'stubble-cyber', 'mustache-thin']);
  const optHex = (v: unknown) => (typeof v === 'string' && HEX_RE.test(v.trim()) ? v.trim().toUpperCase() : undefined);
  const rawBeardId = typeof rawHair.beardTraitId === 'string' ? rawHair.beardTraitId.trim().toLowerCase() : '';
  const beardTraitId = rawBeardId && rawBeardId !== 'none' && allowedBeardIds.has(rawBeardId) ? rawBeardId : undefined;
  const rawEyebrowId = typeof rawHair.eyebrowTraitId === 'string' ? rawHair.eyebrowTraitId.trim().toLowerCase() : '';
  const eyebrowTraitId = rawEyebrowId && rawEyebrowId !== 'none' && isEyebrowTraitId(rawEyebrowId) ? rawEyebrowId : undefined;
  const beardColor = optHex(rawHair.beardColor);
  const eyebrowColor = optHex(rawHair.eyebrowColor);
  const hair: AvatarHairShaderV1 = {
    baseColor: sanitizeHex(rawHair.baseColor, defaults.hair.baseColor),
    highlightColor: sanitizeHex(rawHair.highlightColor, defaults.hair.highlightColor),
    highlightStrength: clamp(rawHair.highlightStrength, 0, 1, defaults.hair.highlightStrength),
    graying: clamp(rawHair.graying, 0, 1, defaults.hair.graying),
    ...(beardColor ? { beardColor } : {}),
    ...(eyebrowColor ? { eyebrowColor } : {}),
    ...(beardTraitId ? { beardTraitId } : {}),
    ...(eyebrowTraitId ? { eyebrowTraitId } : {}),
  };
  const horns = isPlainRecord(raw.horns) ? validateHornStyle(raw.horns) : undefined;
  const hasPiercingsArray = Array.isArray(raw.piercings);
  const piercings = hasPiercingsArray ? validateAvatarPiercings(raw.piercings) : undefined;
  const heroFacePresetId = isHeroFacePresetId(raw.heroFacePresetId) ? raw.heroFacePresetId : undefined;
  const heroFaceDetailStrength = heroFacePresetId && typeof raw.heroFaceDetailStrength === 'number' && Number.isFinite(raw.heroFaceDetailStrength) ? clamp(raw.heroFaceDetailStrength, 0, 1, 1) : undefined;
  const wardrobe = normalizeModularWardrobe(raw.wardrobe);
  const hiddenEquipmentSlots = normalizeHiddenEquipmentSlots(raw.hiddenEquipmentSlots);
  return {
    contractVersion: CREATOR_STYLE_CONTRACT_VERSION,
    faceTriangle, skin, eyes, skinLayers, hair,
    ...(horns ? { horns } : {}), ...(hasPiercingsArray ? { piercings } : {}),
    ...(heroFacePresetId ? { heroFacePresetId } : {}), ...(heroFaceDetailStrength !== undefined ? { heroFaceDetailStrength } : {}), ...(wardrobe ? { wardrobe } : {}),
    ...(hiddenEquipmentSlots ? { hiddenEquipmentSlots } : {}),
  };
}

/** Attach a validated `creator_style` snapshot onto a `CharacterAvatarDto` (matches `withAvatarMorphState`). */
export function withAvatarCreatorStyle(avatar: CharacterAvatarDto, creatorStyle: unknown): CharacterAvatarDto {
  return { ...avatar, creator_style: validateAvatarCreatorStyle(creatorStyle) };
}
