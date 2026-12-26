/**
 * SagaTree Avatar Morph Sculptor Catalog — pure domain (no React / Three / HTTP).
 * Location: src/domains/character/avatar/morph-sculptor-catalog.ts
 *
 * Single source of truth for:
 * - All 27 anatomical body morph keys (6 regions) & 39 face morph keys (6 regions)
 * - Measurement specs (`cm` / `%`) with bidirectional converters
 * - Real-world Age (`0..1000` years) <-> `sd_age` (`0..1`) perceptual mapping
 * - Real-world Height (`0.45..5.00 m`) <-> D&D size bands (`Tiny`..`Huge`)
 */

export const AVATAR_MORPH_BODY_REGION_IDS = [
  'overall',
  'neck_shoulders',
  'chest_back_stomach',
  'hips_glutes',
  'arms_hands',
  'legs_feet',
] as const;

export type AvatarMorphBodyRegionId = (typeof AVATAR_MORPH_BODY_REGION_IDS)[number];

export const AVATAR_MORPH_FACE_REGION_IDS = [
  'head_brow',
  'eyes',
  'nose',
  'mouth_lips',
  'cheeks_jaw_chin',
  'ears',
] as const;

export type AvatarMorphFaceRegionId = (typeof AVATAR_MORPH_FACE_REGION_IDS)[number];

export interface AvatarMorphRegionMeta<Id extends string = string> {
  id: Id;
  labelDe: string;
  descriptionDe: string;
  iconKey: string;
}

export const AVATAR_MORPH_BODY_REGIONS: readonly AvatarMorphRegionMeta<AvatarMorphBodyRegionId>[] = [
  { id: 'overall', labelDe: 'Gesamt & Proportionen', descriptionDe: 'Grundstatur, Muskulatur & Kopfgröße', iconKey: 'person' },
  { id: 'neck_shoulders', labelDe: 'Hals & Schultern', descriptionDe: 'Halsbreite, -länge, Schultern & Gefälle', iconKey: 'shoulders' },
  { id: 'chest_back_stomach', labelDe: 'Brust, Rücken & Bauch', descriptionDe: 'Brustkorb, Oberweite, Rücken, Bauch & Taille', iconKey: 'torso' },
  { id: 'hips_glutes', labelDe: 'Hüfte & Po', descriptionDe: 'Hüftbreite, Gesäßvolumen & Becken', iconKey: 'hips' },
  { id: 'arms_hands', labelDe: 'Arme & Hände', descriptionDe: 'Oberarm, Unterarm, Armlänge, Hand & Finger', iconKey: 'hand' },
  { id: 'legs_feet', labelDe: 'Beine & Füße', descriptionDe: 'Beinlänge, Oberschenkel, Wade & Fußgröße', iconKey: 'foot' },
] as const;

export const AVATAR_MORPH_FACE_REGIONS: readonly AvatarMorphRegionMeta<AvatarMorphFaceRegionId>[] = [
  { id: 'head_brow', labelDe: 'Kopf & Stirn', descriptionDe: 'Schädelform, Stirnhöhe/-neigung & Brauen', iconKey: 'brain' },
  { id: 'eyes', labelDe: 'Augen', descriptionDe: 'Größe, Abstand, Winkel, Tiefe, Lider & Form', iconKey: 'eye' },
  { id: 'nose', labelDe: 'Nase', descriptionDe: 'Breite, Länge, Rücken, Höcker, Spitze & Flügel', iconKey: 'nose' },
  { id: 'mouth_lips', labelDe: 'Mund & Lippen', descriptionDe: 'Breite, Ober-/Unterlippe, Höhe, Winkel & Tiefe', iconKey: 'mouth' },
  { id: 'cheeks_jaw_chin', labelDe: 'Wangen, Kiefer & Kinn', descriptionDe: 'Wangenknochen, Fülle, Kiefer & Kinn', iconKey: 'jaw' },
  { id: 'ears', labelDe: 'Ohren', descriptionDe: 'Größe, Spitze (Elf/Ork), Abstehen & Läppchen', iconKey: 'ear' },
] as const;

export const AVATAR_MORPH_BODY_KEYS = [
  'height',
  'headSize',
  'shoulderWidth',
  'chest',
  'waist',
  'hips',
  'armLength',
  'legLength',
  'build',
  'muscularity',
  'neckWidth',
  'neckLength',
  'shoulderSlope',
  'bustSize',
  'bustHeight',
  'backWidth',
  'torsoDepth',
  'stomach',
  'buttocks',
  'pelvisWidth',
  'upperArmSize',
  'forearmSize',
  'handSize',
  'fingerLength',
  'thighSize',
  'calfSize',
  'footSize',
] as const;

export const AVATAR_MORPH_FACE_KEYS = [
  'faceWidth',
  'faceLength',
  'jawWidth',
  'chin',
  'cheekbones',
  'noseWidth',
  'noseLength',
  'eyeSize',
  'eyeSpacing',
  'eyeAngle',
  'mouthWidth',
  'lipFullness',
  'earSize',
  'headDepth',
  'foreheadHeight',
  'foreheadSlope',
  'browHeight',
  'browAngle',
  'eyeDepth',
  'eyeHeight',
  'upperEyelid',
  'eyeShape',
  'noseBridge',
  'noseHump',
  'noseTipAngle',
  'noseTipDepth',
  'nostrilWidth',
  'upperLipSize',
  'lowerLipSize',
  'mouthHeight',
  'mouthCorners',
  'mouthDepth',
  'cheekFullness',
  'jawHeight',
  'chinPrognathism',
  'earPoint',
  'earFlare',
  'earHeight',
  'earLobe',
] as const;

export type AvatarMorphBodyKey = (typeof AVATAR_MORPH_BODY_KEYS)[number];
export type AvatarMorphFaceKey = (typeof AVATAR_MORPH_FACE_KEYS)[number];
export type AvatarMorphParamKey = AvatarMorphBodyKey | AvatarMorphFaceKey;

export interface AvatarMorphMeasurementSpec {
  region: AvatarMorphBodyRegionId | AvatarMorphFaceRegionId;
  iconKey: string;
  baseCm: number;
  deltaCm: number;
  labelDe: string;
}

export const AVATAR_MORPH_MEASUREMENT_SPECS: Readonly<
  Record<AvatarMorphParamKey, AvatarMorphMeasurementSpec>
> = {
  // Body — overall
  height: { region: 'overall', iconKey: 'ruler', baseCm: 175, deltaCm: 30, labelDe: 'Körpergröße' },
  build: { region: 'overall', iconKey: 'scale', baseCm: 76, deltaCm: 22, labelDe: 'Statur / Körperbau' },
  muscularity: { region: 'overall', iconKey: 'barbell', baseCm: 34, deltaCm: 12, labelDe: 'Muskulatur' },
  headSize: { region: 'overall', iconKey: 'user-circle', baseCm: 56, deltaCm: 8, labelDe: 'Kopfgröße' },
  // Body — neck & shoulders
  neckWidth: { region: 'neck_shoulders', iconKey: 'arrows-out-line-horizontal', baseCm: 38, deltaCm: 8, labelDe: 'Halsbreite' },
  neckLength: { region: 'neck_shoulders', iconKey: 'arrows-vertical', baseCm: 11, deltaCm: 3.5, labelDe: 'Halslänge' },
  shoulderWidth: { region: 'neck_shoulders', iconKey: 'arrows-horizontal', baseCm: 44, deltaCm: 9, labelDe: 'Schulterbreite' },
  shoulderSlope: { region: 'neck_shoulders', iconKey: 'angle', baseCm: 18, deltaCm: 6, labelDe: 'Schultergefälle' },
  // Body — chest, back & stomach
  chest: { region: 'chest_back_stomach', iconKey: 'shield', baseCm: 96, deltaCm: 18, labelDe: 'Brustumfang' },
  bustSize: { region: 'chest_back_stomach', iconKey: 'heart', baseCm: 92, deltaCm: 18, labelDe: 'Oberweite' },
  bustHeight: { region: 'chest_back_stomach', iconKey: 'arrow-up-down', baseCm: 24, deltaCm: 5, labelDe: 'Brusthöhe' },
  backWidth: { region: 'chest_back_stomach', iconKey: 'align-justify', baseCm: 40, deltaCm: 10, labelDe: 'Rückenbreite' },
  torsoDepth: { region: 'chest_back_stomach', iconKey: 'cube', baseCm: 24, deltaCm: 6, labelDe: 'Rumpftiefe' },
  stomach: { region: 'chest_back_stomach', iconKey: 'circle', baseCm: 84, deltaCm: 22, labelDe: 'Bauch' },
  waist: { region: 'chest_back_stomach', iconKey: 'arrows-in-line-horizontal', baseCm: 78, deltaCm: 18, labelDe: 'Taille' },
  // Body — hips & glutes
  hips: { region: 'hips_glutes', iconKey: 'arrows-horizontal', baseCm: 96, deltaCm: 18, labelDe: 'Hüftumfang' },
  buttocks: { region: 'hips_glutes', iconKey: 'circle-half', baseCm: 98, deltaCm: 16, labelDe: 'Po / Gesäß' },
  pelvisWidth: { region: 'hips_glutes', iconKey: 'arrows-out-line-horizontal', baseCm: 34, deltaCm: 7, labelDe: 'Beckenbreite' },
  // Body — arms & hands
  armLength: { region: 'arms_hands', iconKey: 'arrows-vertical', baseCm: 60, deltaCm: 10, labelDe: 'Armlänge' },
  upperArmSize: { region: 'arms_hands', iconKey: 'barbell', baseCm: 31, deltaCm: 9, labelDe: 'Oberarm' },
  forearmSize: { region: 'arms_hands', iconKey: 'wrench', baseCm: 26, deltaCm: 6, labelDe: 'Unterarm' },
  handSize: { region: 'arms_hands', iconKey: 'hand', baseCm: 19, deltaCm: 4, labelDe: 'Handgröße' },
  fingerLength: { region: 'arms_hands', iconKey: 'hand-pointing', baseCm: 8.5, deltaCm: 2.2, labelDe: 'Fingerlänge' },
  // Body — legs & feet
  legLength: { region: 'legs_feet', iconKey: 'arrows-vertical', baseCm: 86, deltaCm: 14, labelDe: 'Beinlänge' },
  thighSize: { region: 'legs_feet', iconKey: 'barbell', baseCm: 56, deltaCm: 12, labelDe: 'Oberschenkel' },
  calfSize: { region: 'legs_feet', iconKey: 'sneaker', baseCm: 37, deltaCm: 8, labelDe: 'Wade' },
  footSize: { region: 'legs_feet', iconKey: 'footprints', baseCm: 26, deltaCm: 5, labelDe: 'Fußgröße' },
  // Face — head & brow
  faceWidth: { region: 'head_brow', iconKey: 'arrows-horizontal', baseCm: 14.5, deltaCm: 2.5, labelDe: 'Gesichtsbreite' },
  faceLength: { region: 'head_brow', iconKey: 'arrows-vertical', baseCm: 19.5, deltaCm: 3.0, labelDe: 'Gesichtslänge' },
  headDepth: { region: 'head_brow', iconKey: 'cube', baseCm: 19.0, deltaCm: 3.2, labelDe: 'Kopftiefe' },
  foreheadHeight: { region: 'head_brow', iconKey: 'arrows-vertical', baseCm: 6.5, deltaCm: 1.8, labelDe: 'Stirnhöhe' },
  foreheadSlope: { region: 'head_brow', iconKey: 'angle', baseCm: 10.0, deltaCm: 4.0, labelDe: 'Stirnneigung' },
  browHeight: { region: 'head_brow', iconKey: 'arrow-up-down', baseCm: 2.4, deltaCm: 1.0, labelDe: 'Brauenhöhe' },
  browAngle: { region: 'head_brow', iconKey: 'angle', baseCm: 12.0, deltaCm: 6.0, labelDe: 'Brauenwinkel' },
  // Face — eyes
  eyeSize: { region: 'eyes', iconKey: 'eye', baseCm: 3.1, deltaCm: 0.9, labelDe: 'Augengröße' },
  eyeSpacing: { region: 'eyes', iconKey: 'arrows-horizontal', baseCm: 3.2, deltaCm: 1.0, labelDe: 'Augenabstand' },
  eyeAngle: { region: 'eyes', iconKey: 'angle', baseCm: 6.0, deltaCm: 6.0, labelDe: 'Augenwinkel' },
  eyeDepth: { region: 'eyes', iconKey: 'cube', baseCm: 2.2, deltaCm: 0.9, labelDe: 'Augentiefe' },
  eyeHeight: { region: 'eyes', iconKey: 'arrow-up-down', baseCm: 11.5, deltaCm: 1.2, labelDe: 'Augenhöhe' },
  upperEyelid: { region: 'eyes', iconKey: 'eye-slash', baseCm: 1.0, deltaCm: 0.5, labelDe: 'Oberlid' },
  eyeShape: { region: 'eyes', iconKey: 'sparkle', baseCm: 1.2, deltaCm: 0.5, labelDe: 'Augenform / Mandel' },
  // Face — nose
  noseWidth: { region: 'nose', iconKey: 'arrows-horizontal', baseCm: 3.5, deltaCm: 1.2, labelDe: 'Nasenbreite' },
  noseLength: { region: 'nose', iconKey: 'arrows-vertical', baseCm: 5.4, deltaCm: 1.4, labelDe: 'Nasenlänge' },
  noseBridge: { region: 'nose', iconKey: 'ruler', baseCm: 1.8, deltaCm: 0.8, labelDe: 'Nasenrücken' },
  noseHump: { region: 'nose', iconKey: 'wave-sine', baseCm: 0.4, deltaCm: 0.8, labelDe: 'Nasenhöcker' },
  noseTipAngle: { region: 'nose', iconKey: 'angle', baseCm: 10.0, deltaCm: 6.0, labelDe: 'Nasenspitze (Winkel)' },
  noseTipDepth: { region: 'nose', iconKey: 'cube', baseCm: 2.6, deltaCm: 1.0, labelDe: 'Nasenspitze (Tiefe)' },
  nostrilWidth: { region: 'nose', iconKey: 'arrows-out-line-horizontal', baseCm: 3.3, deltaCm: 1.0, labelDe: 'Nasenflügel' },
  // Face — mouth & lips
  mouthWidth: { region: 'mouth_lips', iconKey: 'arrows-horizontal', baseCm: 5.1, deltaCm: 1.6, labelDe: 'Mundbreite' },
  lipFullness: { region: 'mouth_lips', iconKey: 'smiley', baseCm: 1.8, deltaCm: 0.8, labelDe: 'Lippenfülle' },
  upperLipSize: { region: 'mouth_lips', iconKey: 'caret-up', baseCm: 0.8, deltaCm: 0.5, labelDe: 'Oberlippe' },
  lowerLipSize: { region: 'mouth_lips', iconKey: 'caret-down', baseCm: 1.0, deltaCm: 0.5, labelDe: 'Unterlippe' },
  mouthHeight: { region: 'mouth_lips', iconKey: 'arrow-up-down', baseCm: 4.0, deltaCm: 1.0, labelDe: 'Mundhöhe' },
  mouthCorners: { region: 'mouth_lips', iconKey: 'smiley', baseCm: 0.0, deltaCm: 1.0, labelDe: 'Mundwinkel' },
  mouthDepth: { region: 'mouth_lips', iconKey: 'cube', baseCm: 1.6, deltaCm: 0.8, labelDe: 'Mundtiefe' },
  // Face — cheeks, jaw & chin
  cheekbones: { region: 'cheeks_jaw_chin', iconKey: 'diamond', baseCm: 13.8, deltaCm: 2.2, labelDe: 'Wangenknochen' },
  cheekFullness: { region: 'cheeks_jaw_chin', iconKey: 'circle', baseCm: 12.2, deltaCm: 2.4, labelDe: 'Wangenfülle' },
  jawWidth: { region: 'cheeks_jaw_chin', iconKey: 'arrows-horizontal', baseCm: 11.2, deltaCm: 2.6, labelDe: 'Kieferbreite' },
  jawHeight: { region: 'cheeks_jaw_chin', iconKey: 'arrows-vertical', baseCm: 4.2, deltaCm: 1.4, labelDe: 'Kieferhöhe' },
  chin: { region: 'cheeks_jaw_chin', iconKey: 'shield', baseCm: 3.4, deltaCm: 1.4, labelDe: 'Kinn' },
  chinPrognathism: { region: 'cheeks_jaw_chin', iconKey: 'cube', baseCm: 1.8, deltaCm: 1.4, labelDe: 'Kinnvorsprung' },
  // Face — ears
  earSize: { region: 'ears', iconKey: 'ear', baseCm: 6.2, deltaCm: 2.2, labelDe: 'Ohrgröße' },
  earPoint: { region: 'ears', iconKey: 'sparkle', baseCm: 1.0, deltaCm: 3.0, labelDe: 'Ohrspitze (Elf/Ork)' },
  earFlare: { region: 'ears', iconKey: 'arrows-out-line-horizontal', baseCm: 1.8, deltaCm: 1.6, labelDe: 'Ohren abstehen' },
  earHeight: { region: 'ears', iconKey: 'arrow-up-down', baseCm: 11.0, deltaCm: 1.8, labelDe: 'Ohrhöhe' },
  earLobe: { region: 'ears', iconKey: 'circle', baseCm: 1.4, deltaCm: 0.8, labelDe: 'Ohrläppchen' },
};

export const BODY_LABELS_DE: Readonly<Record<AvatarMorphBodyKey, string>> = Object.fromEntries(
  AVATAR_MORPH_BODY_KEYS.map((k) => [k, AVATAR_MORPH_MEASUREMENT_SPECS[k].labelDe]),
) as Readonly<Record<AvatarMorphBodyKey, string>>;

export const FACE_LABELS_DE: Readonly<Record<AvatarMorphFaceKey, string>> = Object.fromEntries(
  AVATAR_MORPH_FACE_KEYS.map((k) => [k, AVATAR_MORPH_MEASUREMENT_SPECS[k].labelDe]),
) as Readonly<Record<AvatarMorphFaceKey, string>>;

function clampUnitMorph(v: number): number {
  if (!Number.isFinite(v)) return 0;
  return Math.max(-1, Math.min(1, v));
}

export function morphToCm(key: AvatarMorphParamKey, value: number): number {
  const spec = AVATAR_MORPH_MEASUREMENT_SPECS[key];
  const raw = spec.baseCm + clampUnitMorph(value) * spec.deltaCm;
  return Math.round(raw * 10) / 10;
}

export function cmToMorph(key: AvatarMorphParamKey, cm: number): number {
  const spec = AVATAR_MORPH_MEASUREMENT_SPECS[key];
  if (!Number.isFinite(cm) || spec.deltaCm <= 0) return 0;
  return Math.round(clampUnitMorph((cm - spec.baseCm) / spec.deltaCm) * 100) / 100;
}

export function morphToPercent(value: number): number {
  return Math.round(clampUnitMorph(value) * 100);
}

export function percentToMorph(pct: number): number {
  if (!Number.isFinite(pct)) return 0;
  return Math.round(clampUnitMorph(pct / 100) * 100) / 100;
}

// ---------------------------------------------------------------------------
// Age in real years (0..1000) <-> sd_age (0..1)
// ---------------------------------------------------------------------------

export const AGE_YEARS_MIN = 0;
export const AGE_YEARS_MAX = 1000;
export const AGE_YEARS_DEFAULT = 28;

export function clampAgeYears(years: number): number {
  if (!Number.isFinite(years)) return AGE_YEARS_DEFAULT;
  return Math.max(AGE_YEARS_MIN, Math.min(AGE_YEARS_MAX, Math.round(years)));
}

export function ageYearsToMorphWeight(years: number): number {
  const y = clampAgeYears(years);
  if (y <= 20) return 0;
  if (y <= 90) return Math.round(((y - 20) / 70) * 0.92 * 1000) / 1000;
  return Math.round((0.92 + ((y - 90) / 910) * 0.08) * 1000) / 1000;
}

export function morphWeightToAgeYears(weight: number): number {
  if (!Number.isFinite(weight) || weight <= 0) return 20;
  const w = Math.max(0, Math.min(1, weight));
  if (w <= 0.92) return Math.round(20 + (w / 0.92) * 70);
  return Math.round(90 + ((w - 0.92) / 0.08) * 910);
}

export function getAgeStageLabelDe(years: number): string {
  const y = clampAgeYears(years);
  if (y < 14) return 'Kind';
  if (y < 22) return 'Jung';
  if (y < 46) return 'Erwachsen';
  if (y < 68) return 'Reif';
  if (y < 120) return 'Alt';
  return 'Uralt';
}

// ---------------------------------------------------------------------------
// Height in meters (0.45..5.00 m) + colored D&D size bands
// ---------------------------------------------------------------------------

export const HEIGHT_METERS_MIN = 0.45;
export const HEIGHT_METERS_MAX = 5.0;
export const HEIGHT_METERS_DEFAULT = 1.75;

export type DndSizeBandId = 'tiny' | 'small' | 'medium' | 'large' | 'huge';

export interface DndSizeBand {
  id: DndSizeBandId;
  labelDe: string;
  shortDe: string;
  minMeters: number;
  maxMeters: number;
  colorHex: string;
}

export const DND_SIZE_BANDS: readonly DndSizeBand[] = [
  { id: 'tiny', labelDe: 'Winzig (Tiny)', shortDe: 'Tiny', minMeters: 0.45, maxMeters: 0.9, colorHex: '#38BDF8' },
  { id: 'small', labelDe: 'Klein (Small)', shortDe: 'Small', minMeters: 0.9, maxMeters: 1.35, colorHex: '#34D399' },
  { id: 'medium', labelDe: 'Mittel (Medium)', shortDe: 'Medium', minMeters: 1.35, maxMeters: 2.25, colorHex: '#097D92' },
  { id: 'large', labelDe: 'Groß (Large)', shortDe: 'Large', minMeters: 2.25, maxMeters: 3.6, colorHex: '#DBA038' },
  { id: 'huge', labelDe: 'Riesig (Huge)', shortDe: 'Huge', minMeters: 3.6, maxMeters: 5.0, colorHex: '#D44E4A' },
] as const;

export function clampHeightMeters(meters: number): number {
  if (!Number.isFinite(meters)) return HEIGHT_METERS_DEFAULT;
  return Math.round(Math.max(HEIGHT_METERS_MIN, Math.min(HEIGHT_METERS_MAX, meters)) * 100) / 100;
}

export function resolveDndSizeBand(meters: number): DndSizeBand {
  const m = clampHeightMeters(meters);
  for (let i = 0; i < DND_SIZE_BANDS.length; i += 1) {
    const band = DND_SIZE_BANDS[i];
    if (m < band.maxMeters || i === DND_SIZE_BANDS.length - 1) return band;
  }
  return DND_SIZE_BANDS[2];
}

export function heightMetersToBodyHeightMorph(meters: number): number {
  const m = clampHeightMeters(meters);
  return Math.round(clampUnitMorph((m - HEIGHT_METERS_DEFAULT) / 0.3) * 100) / 100;
}

export function bodyHeightMorphToHeightMeters(morphValue: number): number {
  return clampHeightMeters(HEIGHT_METERS_DEFAULT + clampUnitMorph(morphValue) * 0.3);
}
