/**
 * SagaTree Avatar Morph Sculptor Catalog — pure domain (no React / Three / HTTP).
 * Location: src/domains/character/avatar/morph-sculptor-catalog.ts
 *
 * Single source of truth for:
 * - All 36 anatomical body morph keys (7 regions incl. 9 per-part muscles) & 39 face morph keys (6 regions)
 * - Measurement specs (`cm` / `%`) with bidirectional converters
 * - Real-world Age (`0..1000` years) <-> `sd_age` (`0..1`) perceptual mapping
 * - Real-world Height (`0.45..5.00 m`) <-> D&D size bands (`Tiny`..`Huge`)
 */

export const AVATAR_MORPH_BODY_REGION_IDS = [
  'overall',
  'muscles',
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
  { id: 'overall', labelDe: 'Gesamt & Proportionen', descriptionDe: 'Grundstatur, Muskulatur & Kopfgröße', iconKey: 'region_overall' },
  { id: 'muscles', labelDe: 'Muskulatur & Definition', descriptionDe: 'Brust, Sixpack, Schultern, Rücken, Arme & Beine', iconKey: 'region_muscles' },
  { id: 'neck_shoulders', labelDe: 'Hals & Schultern', descriptionDe: 'Halsbreite, -länge, Schultern & Gefälle', iconKey: 'region_neck_shoulders' },
  { id: 'chest_back_stomach', labelDe: 'Brust, Rücken & Bauch', descriptionDe: 'Brustkorb, Oberweite, Rücken, Bauch & Taille', iconKey: 'region_chest_back_stomach' },
  { id: 'hips_glutes', labelDe: 'Hüfte & Po', descriptionDe: 'Hüftbreite, Gesäßvolumen & Becken', iconKey: 'region_hips_glutes' },
  { id: 'arms_hands', labelDe: 'Arme & Hände', descriptionDe: 'Oberarm, Unterarm, Armlänge, Hand & Finger', iconKey: 'region_arms_hands' },
  { id: 'legs_feet', labelDe: 'Beine & Füße', descriptionDe: 'Beinlänge, Oberschenkel, Wade & Fußgröße', iconKey: 'region_legs_feet' },
] as const;

export const AVATAR_MORPH_FACE_REGIONS: readonly AvatarMorphRegionMeta<AvatarMorphFaceRegionId>[] = [
  { id: 'head_brow', labelDe: 'Kopf & Stirn', descriptionDe: 'Schädelform, Stirnhöhe/-neigung & Brauen', iconKey: 'region_head_brow' },
  { id: 'eyes', labelDe: 'Augen', descriptionDe: 'Größe, Abstand, Winkel, Tiefe, Lider & Form', iconKey: 'region_eyes' },
  { id: 'nose', labelDe: 'Nase', descriptionDe: 'Breite, Länge, Rücken, Höcker, Spitze & Flügel', iconKey: 'region_nose' },
  { id: 'mouth_lips', labelDe: 'Mund & Lippen', descriptionDe: 'Breite, Ober-/Unterlippe, Höhe, Winkel & Tiefe', iconKey: 'region_mouth_lips' },
  { id: 'cheeks_jaw_chin', labelDe: 'Wangen, Kiefer & Kinn', descriptionDe: 'Wangenknochen, Fülle, Kiefer & Kinn', iconKey: 'region_cheeks_jaw_chin' },
  { id: 'ears', labelDe: 'Ohren', descriptionDe: 'Größe, Spitze (Elf/Ork), Abstehen & Läppchen', iconKey: 'region_ears' },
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
  'muscleDefinition',
  'chestMuscle',
  'absDefinition',
  'shoulderMuscle',
  'backMuscle',
  'upperArmMuscle',
  'forearmMuscle',
  'thighMuscle',
  'calfMuscle',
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
  unitlessPercent?: boolean;
}

export const AVATAR_MORPH_MEASUREMENT_SPECS: Readonly<
  Record<AvatarMorphParamKey, AvatarMorphMeasurementSpec>
> = {
  // Body — overall
  height: { region: 'overall', iconKey: 'height', baseCm: 175, deltaCm: 30, labelDe: 'Körpergröße' },
  build: { region: 'overall', iconKey: 'build', baseCm: 76, deltaCm: 22, labelDe: 'Statur / Körperbau' },
  muscularity: { region: 'overall', iconKey: 'muscularity', baseCm: 34, deltaCm: 12, labelDe: 'Muskulatur' },
  headSize: { region: 'overall', iconKey: 'headSize', baseCm: 56, deltaCm: 8, labelDe: 'Kopfgröße' },
  // Body — neck & shoulders
  neckWidth: { region: 'neck_shoulders', iconKey: 'neckWidth', baseCm: 38, deltaCm: 8, labelDe: 'Halsbreite' },
  neckLength: { region: 'neck_shoulders', iconKey: 'neckLength', baseCm: 11, deltaCm: 3.5, labelDe: 'Halslänge' },
  shoulderWidth: { region: 'neck_shoulders', iconKey: 'shoulderWidth', baseCm: 44, deltaCm: 9, labelDe: 'Schulterbreite' },
  shoulderSlope: { region: 'neck_shoulders', iconKey: 'shoulderSlope', baseCm: 18, deltaCm: 6, labelDe: 'Schultergefälle' },
  // Body — chest, back & stomach
  chest: { region: 'chest_back_stomach', iconKey: 'chest', baseCm: 96, deltaCm: 18, labelDe: 'Brustumfang' },
  bustSize: { region: 'chest_back_stomach', iconKey: 'bustSize', baseCm: 92, deltaCm: 18, labelDe: 'Oberweite' },
  bustHeight: { region: 'chest_back_stomach', iconKey: 'bustHeight', baseCm: 24, deltaCm: 5, labelDe: 'Brusthöhe' },
  backWidth: { region: 'chest_back_stomach', iconKey: 'backWidth', baseCm: 40, deltaCm: 10, labelDe: 'Rückenbreite' },
  torsoDepth: { region: 'chest_back_stomach', iconKey: 'torsoDepth', baseCm: 24, deltaCm: 6, labelDe: 'Rumpftiefe' },
  stomach: { region: 'chest_back_stomach', iconKey: 'stomach', baseCm: 84, deltaCm: 22, labelDe: 'Bauch' },
  waist: { region: 'chest_back_stomach', iconKey: 'waist', baseCm: 78, deltaCm: 18, labelDe: 'Taille' },
  // Body — hips & glutes
  hips: { region: 'hips_glutes', iconKey: 'hips', baseCm: 96, deltaCm: 18, labelDe: 'Hüftumfang' },
  buttocks: { region: 'hips_glutes', iconKey: 'buttocks', baseCm: 98, deltaCm: 16, labelDe: 'Po / Gesäß' },
  pelvisWidth: { region: 'hips_glutes', iconKey: 'pelvisWidth', baseCm: 34, deltaCm: 7, labelDe: 'Beckenbreite' },
  // Body — arms & hands
  armLength: { region: 'arms_hands', iconKey: 'armLength', baseCm: 60, deltaCm: 10, labelDe: 'Armlänge' },
  upperArmSize: { region: 'arms_hands', iconKey: 'upperArmSize', baseCm: 31, deltaCm: 9, labelDe: 'Oberarm' },
  forearmSize: { region: 'arms_hands', iconKey: 'forearmSize', baseCm: 26, deltaCm: 6, labelDe: 'Unterarm' },
  handSize: { region: 'arms_hands', iconKey: 'handSize', baseCm: 19, deltaCm: 4, labelDe: 'Handgröße' },
  fingerLength: { region: 'arms_hands', iconKey: 'fingerLength', baseCm: 8.5, deltaCm: 2.2, labelDe: 'Fingerlänge' },
  // Body — legs & feet
  legLength: { region: 'legs_feet', iconKey: 'legLength', baseCm: 86, deltaCm: 14, labelDe: 'Beinlänge' },
  thighSize: { region: 'legs_feet', iconKey: 'thighSize', baseCm: 56, deltaCm: 12, labelDe: 'Oberschenkel' },
  calfSize: { region: 'legs_feet', iconKey: 'calfSize', baseCm: 37, deltaCm: 8, labelDe: 'Wade' },
  footSize: { region: 'legs_feet', iconKey: 'footSize', baseCm: 26, deltaCm: 5, labelDe: 'Fußgröße' },
  // Body — per-part muscles & definition (CC-07B)
  muscleDefinition: { region: 'muscles', iconKey: 'muscleDefinition', baseCm: 50, deltaCm: 50, labelDe: 'Gesamt-Muskeldefinition', unitlessPercent: true },
  chestMuscle: { region: 'muscles', iconKey: 'chestMuscle', baseCm: 98, deltaCm: 14, labelDe: 'Brustmuskulatur (Pectoralis)' },
  absDefinition: { region: 'muscles', iconKey: 'absDefinition', baseCm: 50, deltaCm: 50, labelDe: 'Bauch & Sixpack', unitlessPercent: true },
  shoulderMuscle: { region: 'muscles', iconKey: 'shoulderMuscle', baseCm: 45, deltaCm: 8, labelDe: 'Schultern & Nacken' },
  backMuscle: { region: 'muscles', iconKey: 'backMuscle', baseCm: 42, deltaCm: 9, labelDe: 'Rücken & V-Form' },
  upperArmMuscle: { region: 'muscles', iconKey: 'upperArmMuscle', baseCm: 33, deltaCm: 8, labelDe: 'Oberarme (Bizeps & Trizeps)' },
  forearmMuscle: { region: 'muscles', iconKey: 'forearmMuscle', baseCm: 27, deltaCm: 5, labelDe: 'Unterarme & Hände' },
  thighMuscle: { region: 'muscles', iconKey: 'thighMuscle', baseCm: 57, deltaCm: 10, labelDe: 'Oberschenkel (Quadriceps)' },
  calfMuscle: { region: 'muscles', iconKey: 'calfMuscle', baseCm: 38, deltaCm: 6, labelDe: 'Waden' },
  // Face — head & brow
  faceWidth: { region: 'head_brow', iconKey: 'faceWidth', baseCm: 14.5, deltaCm: 2.5, labelDe: 'Gesichtsbreite' },
  faceLength: { region: 'head_brow', iconKey: 'faceLength', baseCm: 19.5, deltaCm: 3.0, labelDe: 'Gesichtslänge' },
  headDepth: { region: 'head_brow', iconKey: 'headDepth', baseCm: 19.0, deltaCm: 3.2, labelDe: 'Kopftiefe' },
  foreheadHeight: { region: 'head_brow', iconKey: 'foreheadHeight', baseCm: 6.5, deltaCm: 1.8, labelDe: 'Stirnhöhe' },
  foreheadSlope: { region: 'head_brow', iconKey: 'foreheadSlope', baseCm: 10.0, deltaCm: 4.0, labelDe: 'Stirnneigung' },
  browHeight: { region: 'head_brow', iconKey: 'browHeight', baseCm: 2.4, deltaCm: 1.0, labelDe: 'Brauenhöhe' },
  browAngle: { region: 'head_brow', iconKey: 'browAngle', baseCm: 12.0, deltaCm: 6.0, labelDe: 'Brauenwinkel' },
  // Face — eyes
  eyeSize: { region: 'eyes', iconKey: 'eyeSize', baseCm: 3.1, deltaCm: 0.9, labelDe: 'Augengröße' },
  eyeSpacing: { region: 'eyes', iconKey: 'eyeSpacing', baseCm: 3.2, deltaCm: 1.0, labelDe: 'Augenabstand' },
  eyeAngle: { region: 'eyes', iconKey: 'eyeAngle', baseCm: 6.0, deltaCm: 6.0, labelDe: 'Augenwinkel' },
  eyeDepth: { region: 'eyes', iconKey: 'eyeDepth', baseCm: 2.2, deltaCm: 0.9, labelDe: 'Augentiefe' },
  eyeHeight: { region: 'eyes', iconKey: 'eyeHeight', baseCm: 11.5, deltaCm: 1.2, labelDe: 'Augenhöhe' },
  upperEyelid: { region: 'eyes', iconKey: 'upperEyelid', baseCm: 1.0, deltaCm: 0.5, labelDe: 'Oberlid' },
  eyeShape: { region: 'eyes', iconKey: 'eyeShape', baseCm: 1.2, deltaCm: 0.5, labelDe: 'Augenform / Mandel' },
  // Face — nose
  noseWidth: { region: 'nose', iconKey: 'noseWidth', baseCm: 3.5, deltaCm: 1.2, labelDe: 'Nasenbreite' },
  noseLength: { region: 'nose', iconKey: 'noseLength', baseCm: 5.4, deltaCm: 1.4, labelDe: 'Nasenlänge' },
  noseBridge: { region: 'nose', iconKey: 'noseBridge', baseCm: 1.8, deltaCm: 0.8, labelDe: 'Nasenrücken' },
  noseHump: { region: 'nose', iconKey: 'noseHump', baseCm: 0.4, deltaCm: 0.8, labelDe: 'Nasenhöcker' },
  noseTipAngle: { region: 'nose', iconKey: 'noseTipAngle', baseCm: 10.0, deltaCm: 6.0, labelDe: 'Nasenspitze (Winkel)' },
  noseTipDepth: { region: 'nose', iconKey: 'noseTipDepth', baseCm: 2.6, deltaCm: 1.0, labelDe: 'Nasenspitze (Tiefe)' },
  nostrilWidth: { region: 'nose', iconKey: 'nostrilWidth', baseCm: 3.3, deltaCm: 1.0, labelDe: 'Nasenflügel' },
  // Face — mouth & lips
  mouthWidth: { region: 'mouth_lips', iconKey: 'mouthWidth', baseCm: 5.1, deltaCm: 1.6, labelDe: 'Mundbreite' },
  lipFullness: { region: 'mouth_lips', iconKey: 'lipFullness', baseCm: 1.8, deltaCm: 0.8, labelDe: 'Lippenfülle' },
  upperLipSize: { region: 'mouth_lips', iconKey: 'upperLipSize', baseCm: 0.8, deltaCm: 0.5, labelDe: 'Oberlippe' },
  lowerLipSize: { region: 'mouth_lips', iconKey: 'lowerLipSize', baseCm: 1.0, deltaCm: 0.5, labelDe: 'Unterlippe' },
  mouthHeight: { region: 'mouth_lips', iconKey: 'mouthHeight', baseCm: 4.0, deltaCm: 1.0, labelDe: 'Mundhöhe' },
  mouthCorners: { region: 'mouth_lips', iconKey: 'mouthCorners', baseCm: 0.0, deltaCm: 1.0, labelDe: 'Mundwinkel' },
  mouthDepth: { region: 'mouth_lips', iconKey: 'mouthDepth', baseCm: 1.6, deltaCm: 0.8, labelDe: 'Mundtiefe' },
  // Face — cheeks, jaw & chin
  cheekbones: { region: 'cheeks_jaw_chin', iconKey: 'cheekbones', baseCm: 13.8, deltaCm: 2.2, labelDe: 'Wangenknochen' },
  cheekFullness: { region: 'cheeks_jaw_chin', iconKey: 'cheekFullness', baseCm: 12.2, deltaCm: 2.4, labelDe: 'Wangenfülle' },
  jawWidth: { region: 'cheeks_jaw_chin', iconKey: 'jawWidth', baseCm: 11.2, deltaCm: 2.6, labelDe: 'Kieferbreite' },
  jawHeight: { region: 'cheeks_jaw_chin', iconKey: 'jawHeight', baseCm: 4.2, deltaCm: 1.4, labelDe: 'Kieferhöhe' },
  chin: { region: 'cheeks_jaw_chin', iconKey: 'chin', baseCm: 3.4, deltaCm: 1.4, labelDe: 'Kinn' },
  chinPrognathism: { region: 'cheeks_jaw_chin', iconKey: 'chinPrognathism', baseCm: 1.8, deltaCm: 1.4, labelDe: 'Kinnvorsprung' },
  // Face — ears
  earSize: { region: 'ears', iconKey: 'earSize', baseCm: 6.2, deltaCm: 2.2, labelDe: 'Ohrgröße' },
  earPoint: { region: 'ears', iconKey: 'earPoint', baseCm: 1.0, deltaCm: 3.0, labelDe: 'Ohrspitze (Elf/Ork)' },
  earFlare: { region: 'ears', iconKey: 'earFlare', baseCm: 1.8, deltaCm: 1.6, labelDe: 'Ohren abstehen' },
  earHeight: { region: 'ears', iconKey: 'earHeight', baseCm: 11.0, deltaCm: 1.8, labelDe: 'Ohrhöhe' },
  earLobe: { region: 'ears', iconKey: 'earLobe', baseCm: 1.4, deltaCm: 0.8, labelDe: 'Ohrläppchen' },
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
