/**
 * SagaTree Avatar Creator Style Catalog — pure domain (no React / Three / HTTP).
 * Location: src/domains/character/avatar/creator-style-catalog.ts
 *
 * Paket B (CC-05B):
 * - 20 curated cyberware face-seam patterns
 * - 6 lip makeup patterns + deterministic-capable randomizer
 * - 5 horn shapes, presets & validation (`AvatarHornStyleV1`)
 * - Strict base64 raster decal sanitizer (rejects SVG/XSS/remote URLs/oversized payloads)
 */

export const CYBERWARE_SEAM_PATTERNS = [
  { id: 'netrunner-classic', labelDe: 'Netrunner Klassisch', descriptionDe: 'Symmetrische Schläfen- & Wangenfugen mit Stirn-Knoten' },
  { id: 'cheek-circuit', labelDe: 'Wangen-Schaltkreis', descriptionDe: 'Feine parallele Datenbahnen entlang beider Jochbeine' },
  { id: 'temple-optic', labelDe: 'Schläfen-Optik', descriptionDe: 'Verstärkte Sensorlinien von der Schläfe bis zum Augenwinkel' },
  { id: 'jaw-hinge', labelDe: 'Kiefer-Scharnier', descriptionDe: 'Mechanische Gelenkfugen an Kieferwinkel & Kinnbogen' },
  { id: 'brow-bridge', labelDe: 'Brauen-Brücke', descriptionDe: 'Horizontale Stirn- & Brauenschnittstelle mit Mittelkern' },
  { id: 'nose-ridge', labelDe: 'Nasenrücken-Bus', descriptionDe: 'Zentrale Datenleitung über Nasenrücken bis Stirn' },
  { id: 'tear-tracks', labelDe: 'Tränen-Spuren', descriptionDe: 'Vertikale Kühl- & Sensorleitungen unter beiden Augen' },
  { id: 'cheekbone-hex', labelDe: 'Jochbein-Hex', descriptionDe: 'Hexagonale Implantat-Knoten auf den Wangenknochen' },
  { id: 'mandible-split', labelDe: 'Unterkiefer-Split', descriptionDe: 'Markante Segmentierung für kybernetische Kieferplatten' },
  { id: 'subdermal-grid', labelDe: 'Subdermal-Raster', descriptionDe: 'Geometrisches Mikronetz über Stirn und Schläfen' },
  { id: 'forehead-crown', labelDe: 'Stirn-Krone', descriptionDe: 'Diadem-artige Neuralbahn rund um die obere Stirn' },
  { id: 'eye-ring-dual', labelDe: 'Doppel-Augenring', descriptionDe: 'Umlaufende Zielerfassungs-Ringe um beide Augenhöhlen' },
  { id: 'asym-left-jack', labelDe: 'Asymmetrisch Links', descriptionDe: 'Linker Schläfen-Port mit abzweigender Wangenleitung' },
  { id: 'asym-right-trace', labelDe: 'Asymmetrisch Rechts', descriptionDe: 'Rechte Diagnose-Spur von der Stirn bis zum Kinn' },
  { id: 'synth-chin-plate', labelDe: 'Synth-Kinnplatte', descriptionDe: 'Geschlossene Kinn- & Unterlippen-Kapselung' },
  { id: 'nasolabial-bus', labelDe: 'Nasolabial-Linien', descriptionDe: 'Klare Segmentfugen von Nase bis Mundwinkel' },
  { id: 'chrono-nodes', labelDe: 'Chrono-Knoten', descriptionDe: 'Rhythmische Impulspunkte entlang Stirn und Kiefer' },
  { id: 'v-contour', labelDe: 'V-Kontur', descriptionDe: 'Dynamische V-förmige Leuchtspuren zur Gesichtsmitte' },
  { id: 'orbital-frame', labelDe: 'Orbital-Rahmen', descriptionDe: 'Kantiger Visor-Rahmen über Nasenwurzel und Augen' },
  { id: 'full-chrome-mask', labelDe: 'Voll-Maske', descriptionDe: 'Vollständige Gesichts-Segmentierung im Synth-Look' },
] as const;

export type CyberwareSeamPatternId = (typeof CYBERWARE_SEAM_PATTERNS)[number]['id'];

export function isCyberwareSeamPatternId(v: unknown): v is CyberwareSeamPatternId {
  return typeof v === 'string' && CYBERWARE_SEAM_PATTERNS.some((p) => p.id === v);
}

export const LIP_PATTERN_STYLES = [
  { id: 'solid', labelDe: 'Vollton' },
  { id: 'ombre', labelDe: 'Ombré' },
  { id: 'split', labelDe: 'Split (Ober-/Unterlippe)' },
  { id: 'metallic-edge', labelDe: 'Metallic-Kontur' },
  { id: 'cyber-line', labelDe: 'Cyber-Linie' },
  { id: 'gloss-tint', labelDe: 'Gloss-Tint' },
] as const;

export type LipPatternStyleId = (typeof LIP_PATTERN_STYLES)[number]['id'];

export function isLipPatternStyleId(v: unknown): v is LipPatternStyleId {
  return typeof v === 'string' && LIP_PATTERN_STYLES.some((p) => p.id === v);
}

export const RUNE_TATTOO_PATTERNS = [
  { id: 'face-sigil', labelDe: 'Gesichts-Rune' },
  { id: 'dwarven-arms-neck', labelDe: 'Zwergische Arm- & Halsrunen' },
] as const;

export type RuneTattooPatternId = (typeof RUNE_TATTOO_PATTERNS)[number]['id'];

export function isRuneTattooPatternId(v: unknown): v is RuneTattooPatternId {
  return typeof v === 'string' && RUNE_TATTOO_PATTERNS.some((p) => p.id === v);
}

export const HERO_FACE_PRESET_IDS = [
  'mira-kelisan',
  'oren-vandark',
  'brenna-steelsong',
  'selino-drae',
] as const;

export type HeroFacePresetId = (typeof HERO_FACE_PRESET_IDS)[number];

export function isHeroFacePresetId(v: unknown): v is HeroFacePresetId {
  return typeof v === 'string' && (HERO_FACE_PRESET_IDS as readonly string[]).includes(v);
}

const LIP_RANDOM_PALETTE: readonly string[] = [
  '#8F2D45', '#B03A48', '#5C223B', '#22D3EE', '#DBA038',
  '#7D3C98', '#1F2937', '#C25B56', '#3A6B7C', '#9E3223',
];

function safeRngUnit(rng: () => number): number {
  const n = rng();
  if (typeof n !== 'number' || !Number.isFinite(n)) return 0.5;
  return Math.max(0, Math.min(0.999999, n));
}

export function randomizeLipLayer(rng: () => number = Math.random): {
  color: string;
  secondaryColor: string;
  metallic: number;
  patternId: LipPatternStyleId;
  opacity: number;
} {
  const pick = () => LIP_RANDOM_PALETTE[Math.floor(safeRngUnit(rng) * LIP_RANDOM_PALETTE.length)];
  const pattern = LIP_PATTERN_STYLES[Math.floor(safeRngUnit(rng) * LIP_PATTERN_STYLES.length)];
  const color = pick();
  let secondaryColor = pick();
  if (secondaryColor === color) {
    secondaryColor = LIP_RANDOM_PALETTE[(LIP_RANDOM_PALETTE.indexOf(color) + 3) % LIP_RANDOM_PALETTE.length];
  }
  const metallic = Math.round(safeRngUnit(rng) * 20) / 20;
  const opacity = Math.round((0.55 + safeRngUnit(rng) * 0.45) * 20) / 20;
  return { color, secondaryColor, metallic, patternId: pattern.id, opacity };
}

export const HORN_SHAPES = [
  { id: 'curved', labelDe: 'Gebogen' },
  { id: 'small', labelDe: 'Klein' },
  { id: 'swept', labelDe: 'Nach hinten' },
  { id: 'ram', labelDe: 'Widder' },
  { id: 'crown', labelDe: 'Krone' },
] as const;

export type HornShapeId = (typeof HORN_SHAPES)[number]['id'];

export function isHornShapeId(v: unknown): v is HornShapeId {
  return typeof v === 'string' && HORN_SHAPES.some((h) => h.id === v);
}

export const HORN_TRAIT_IDS = [
  'horns-small',
  'horns-curved',
  'horns-ram',
  'antennae',
] as const;

export type HornTraitId = 'none' | (typeof HORN_TRAIT_IDS)[number];

export function isHornTraitId(v: unknown): v is HornTraitId {
  return v === 'none' || (typeof v === 'string' && (HORN_TRAIT_IDS as readonly string[]).includes(v));
}

export function isLegacyHornEarsTraitId(v: unknown): boolean {
  return typeof v === 'string' && (v === 'horns-small' || v === 'horns-curved' || v === 'antennae');
}

export interface AvatarHornStyleV1 {
  traitId?: HornTraitId;
  color: string;
  scale: number;
  offsetX: number;
  offsetY: number;
  tilt?: number;
  shape: HornShapeId;
}

export const HORN_COLOR_PRESETS = [
  { id: 'obsidian', labelDe: 'Obsidian', hex: '#28201E' },
  { id: 'bone', labelDe: 'Knochen', hex: '#D8CDB8' },
  { id: 'crimson', labelDe: 'Karmin', hex: '#6B2428' },
  { id: 'gold-bronze', labelDe: 'Goldbronze', hex: '#B5893D' },
  { id: 'ice-cyan', labelDe: 'Eis-Cyan', hex: '#38A2B8' },
  { id: 'void-violet', labelDe: 'Void-Violett', hex: '#5A3A7A' },
] as const;

const HORN_HEX_RE = /^#[0-9A-Fa-f]{6}$/;

function clampHorn(v: unknown, min: number, max: number, fallback: number): number {
  if (typeof v !== 'number' || !Number.isFinite(v)) return fallback;
  const c = Math.max(min, Math.min(max, v));
  return Object.is(c, -0) ? 0 : c;
}

export function createDefaultHornStyle(): AvatarHornStyleV1 {
  return {
    color: '#28201E',
    scale: 1,
    offsetX: 0,
    offsetY: 0,
    tilt: 0,
    shape: 'curved',
  };
}

export function validateHornStyle(input: unknown): AvatarHornStyleV1 {
  const def = createDefaultHornStyle();
  if (input === null || typeof input !== 'object' || Array.isArray(input)) return def;
  const proto = Object.getPrototypeOf(input);
  if (proto !== Object.prototype && proto !== null) return def;
  const r = input as Record<string, unknown>;
  const rawColor = typeof r.color === 'string' ? r.color.trim() : '';
  const traitId = isHornTraitId(r.traitId) ? r.traitId : undefined;
  return {
    ...(traitId ? { traitId } : {}),
    color: HORN_HEX_RE.test(rawColor) ? rawColor.toUpperCase() : def.color,
    scale: clampHorn(r.scale, 0.5, 1.8, def.scale),
    offsetX: clampHorn(r.offsetX, -0.4, 0.4, def.offsetX),
    offsetY: clampHorn(r.offsetY, -0.4, 0.4, def.offsetY),
    tilt: clampHorn(r.tilt, -35, 35, 0),
    shape: isHornShapeId(r.shape) ? r.shape : def.shape,
  };
}

export const MUSCLE_VISIBILITY_KEYS = [
  'chestDefinition',
  'absDefinition',
  'shoulderDefinition',
  'upperArmDefinition',
  'forearmDefinition',
  'backDefinition',
  'gluteDefinition',
  'thighDefinition',
  'calfDefinition',
] as const;

export type MuscleVisibilityKey = (typeof MUSCLE_VISIBILITY_KEYS)[number];
export type AvatarMuscleVisibilityMapV1 = Partial<Record<MuscleVisibilityKey, number>>;

function clampUnit01(v: number): number {
  if (!Number.isFinite(v)) return 0;
  return v <= 0 ? 0 : v >= 1 ? 1 : v;
}

function morphToMuscleRelief(raw: number | undefined, baseline: number): number {
  if (typeof raw !== 'number' || !Number.isFinite(raw)) return baseline;
  const clamped = Math.max(-1, Math.min(1, raw));
  if (clamped >= 0) return clampUnit01(baseline + (1 - baseline) * clamped);
  return clampUnit01(baseline * (1 + clamped));
}

/**
 * Single source of truth for inherited per-region muscle visibility (`0..1`) derived from
 * variant baseline + legacy bipolar body muscle morphs. Shared by shader runtime and UI controls.
 */
export function resolveDefaultMuscleRegionVisibility(
  body: Readonly<Record<string, number | undefined>> | undefined,
  variant: 'masculine' | 'feminine' | 'neutral' | null,
): Record<MuscleVisibilityKey, number> {
  const base = variant === 'masculine' ? 0.36 : variant === 'feminine' ? 0.24 : 0.29;
  const global = morphToMuscleRelief(body?.muscleDefinition, base);
  const pick = (legacyRaw: number | undefined): number =>
    typeof legacyRaw === 'number' && Number.isFinite(legacyRaw) && Math.abs(legacyRaw) >= 0.005
      ? morphToMuscleRelief(legacyRaw, base)
      : global;
  return {
    chestDefinition: pick(body?.chestMuscle),
    absDefinition: pick(body?.absDefinition),
    shoulderDefinition: pick(body?.shoulderMuscle),
    upperArmDefinition: pick(body?.upperArmMuscle),
    forearmDefinition: pick(body?.forearmMuscle),
    backDefinition: pick(body?.backMuscle),
    gluteDefinition: global,
    thighDefinition: pick(body?.thighMuscle),
    calfDefinition: pick(body?.calfMuscle),
  };
}

export function validateMuscleVisibility(input: unknown): AvatarMuscleVisibilityMapV1 | undefined {
  if (input === null || typeof input !== 'object' || Array.isArray(input)) return undefined;
  const proto = Object.getPrototypeOf(input);
  if (proto !== Object.prototype && proto !== null) return undefined;
  const raw = input as Record<string, unknown>;
  const out: AvatarMuscleVisibilityMapV1 = {};
  let count = 0;
  for (const key of MUSCLE_VISIBILITY_KEYS) {
    if (!Object.prototype.hasOwnProperty.call(raw, key)) continue;
    const val = raw[key];
    if (typeof val !== 'number' || !Number.isFinite(val)) continue;
    const clamped = Math.max(0, Math.min(1, val));
    const rounded = Math.round(clamped * 100) / 100;
    out[key] = Object.is(rounded, -0) ? 0 : rounded;
    count += 1;
  }
  return count > 0 ? out : undefined;
}

export const EYEBROW_TRAIT_IDS = [
  'eyebrow-natural',
  'eyebrow-thick',
  'eyebrow-arched',
  'eyebrow-sharp',
  'eyebrow-scarred',
  'eyebrow-noble',
] as const;

export type EyebrowTraitId = (typeof EYEBROW_TRAIT_IDS)[number];

export const EYEBROW_TRAIT_LABELS_DE: Readonly<Record<EyebrowTraitId, string>> = {
  'eyebrow-natural': 'Natürlich',
  'eyebrow-thick': 'Dicht',
  'eyebrow-arched': 'Geschwungen',
  'eyebrow-sharp': 'Markant',
  'eyebrow-scarred': 'Vernarbt',
  'eyebrow-noble': 'Edel',
};

export function isEyebrowTraitId(v: unknown): v is EyebrowTraitId {
  return typeof v === 'string' && (EYEBROW_TRAIT_IDS as readonly string[]).includes(v);
}

export const MAX_CUSTOM_DECAL_DATA_URL_LENGTH = 180_000;
export const MAX_CUSTOM_DECAL_DIMENSION = 1024;
const CUSTOM_DECAL_RE = /^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/]+={0,2})$/;
const B64_ALPHA = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

function decodePrefixBytes(b64: string, maxBytes: number): Uint8Array | null {
  if (b64.length === 0 || b64.length % 4 !== 0) return null;
  const chars = Math.min(b64.length, Math.ceil(maxBytes / 3) * 4);
  const out: number[] = [];
  for (let i = 0; i < chars; i += 4) {
    const c0 = B64_ALPHA.indexOf(b64[i]);
    const c1 = B64_ALPHA.indexOf(b64[i + 1]);
    const p2 = b64[i + 2] === '=';
    const p3 = b64[i + 3] === '=';
    const c2 = p2 ? 0 : B64_ALPHA.indexOf(b64[i + 2]);
    const c3 = p3 ? 0 : B64_ALPHA.indexOf(b64[i + 3]);
    if (c0 < 0 || c1 < 0 || (!p2 && c2 < 0) || (!p3 && c3 < 0)) return null;
    if (p2 && !p3) return null;
    const n = (c0 << 18) | (c1 << 12) | (c2 << 6) | c3;
    out.push((n >> 16) & 0xff);
    if (!p2) out.push((n >> 8) & 0xff);
    if (!p3) out.push(n & 0xff);
  }
  return Uint8Array.from(out);
}

function readU32BE(b: Uint8Array, off: number): number {
  return ((b[off] << 24) | (b[off + 1] << 16) | (b[off + 2] << 8) | b[off + 3]) >>> 0;
}

function readU16BE(b: Uint8Array, off: number): number {
  return ((b[off] << 8) | b[off + 1]) >>> 0;
}

function readU16LE(b: Uint8Array, off: number): number {
  return (b[off] | (b[off + 1] << 8)) >>> 0;
}

function readU32LE(b: Uint8Array, off: number): number {
  return (b[off] | (b[off + 1] << 8) | (b[off + 2] << 16) | (b[off + 3] << 24)) >>> 0;
}

function isValidDecalDims(w: number, h: number): boolean {
  return w >= 1 && h >= 1 && w <= MAX_CUSTOM_DECAL_DIMENSION && h <= MAX_CUSTOM_DECAL_DIMENSION;
}

function decodeBase64All(b64: string): Uint8Array | null {
  try {
    const bin = atob(b64);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  } catch {
    return null;
  }
}

function readJpegDimensions(bytes: Uint8Array): { w: number; h: number } | null {
  let i = 2;
  while (i + 3 < bytes.length) {
    if (bytes[i] !== 0xff) {
      i += 1;
      continue;
    }
    while (i < bytes.length && bytes[i] === 0xff) i += 1;
    if (i >= bytes.length) break;
    const marker = bytes[i++];
    if (marker === 0x00) return null;
    if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) continue;
    if (marker === 0xd9 || marker === 0xda) break;
    if (i + 1 >= bytes.length) break;
    const segLen = readU16BE(bytes, i);
    if (segLen < 2 || i + segLen > bytes.length) break;
    if (marker === 0xc0 || marker === 0xc1 || marker === 0xc2) {
      if (segLen < 7) return null;
      return { h: readU16BE(bytes, i + 3), w: readU16BE(bytes, i + 5) };
    }
    i += segLen;
  }
  return null;
}

function readWebpDimensions(head: Uint8Array): { w: number; h: number } | null {
  if (head.length < 21) return null;
  const tag = String.fromCharCode(head[12], head[13], head[14], head[15]);
  if (tag === 'VP8X' && head.length >= 30) {
    if (readU32LE(head, 16) !== 10) return null;
    const w = (head[24] | (head[25] << 8) | (head[26] << 16)) + 1;
    const h = (head[27] | (head[28] << 8) | (head[29] << 16)) + 1;
    return { w, h };
  }
  if (tag === 'VP8L' && head.length >= 25 && head[20] === 0x2f) {
    const bits = readU32LE(head, 21);
    return { w: (bits & 0x3fff) + 1, h: ((bits >> 14) & 0x3fff) + 1 };
  }
  if (tag === 'VP8 ' && head.length >= 30 && head[23] === 0x9d && head[24] === 0x01 && head[25] === 0x2a) {
    return { w: readU16LE(head, 26) & 0x3fff, h: readU16LE(head, 28) & 0x3fff };
  }
  return null;
}

/** Strict base64 raster data-URL validator (blocks SVG/XSS/remote URLs/spoofed magic bytes/oversized dimensions). */
export function sanitizeCustomDecalDataUrl(v: unknown): string | undefined {
  if (typeof v !== 'string') return undefined;
  const trimmed = v.trim();
  if (!trimmed || trimmed.length > MAX_CUSTOM_DECAL_DATA_URL_LENGTH) return undefined;
  const m = CUSTOM_DECAL_RE.exec(trimmed);
  if (!m) return undefined;
  const mime = m[1];
  const b64 = m[2];
  const head = decodePrefixBytes(b64, 48);
  if (!head || head.length < 12) return undefined;
  if (mime === 'png') {
    if (
      head.length < 24 ||
      head[0] !== 0x89 || head[1] !== 0x50 || head[2] !== 0x4e || head[3] !== 0x47 ||
      head[4] !== 0x0d || head[5] !== 0x0a || head[6] !== 0x1a || head[7] !== 0x0a ||
      readU32BE(head, 8) !== 13 ||
      head[12] !== 0x49 || head[13] !== 0x48 || head[14] !== 0x44 || head[15] !== 0x52
    ) {
      return undefined;
    }
    if (!isValidDecalDims(readU32BE(head, 16), readU32BE(head, 20))) return undefined;
  } else if (mime === 'jpeg') {
    if (head[0] !== 0xff || head[1] !== 0xd8 || head[2] !== 0xff) return undefined;
    const all = decodeBase64All(b64);
    const dims = all ? readJpegDimensions(all) : null;
    if (!dims || !isValidDecalDims(dims.w, dims.h)) return undefined;
  } else if (mime === 'webp') {
    if (
      head[0] !== 0x52 || head[1] !== 0x49 || head[2] !== 0x46 || head[3] !== 0x46 ||
      head[8] !== 0x57 || head[9] !== 0x45 || head[10] !== 0x42 || head[11] !== 0x50
    ) {
      return undefined;
    }
    const dims = readWebpDimensions(head);
    if (!dims || !isValidDecalDims(dims.w, dims.h)) return undefined;
  }
  return trimmed;
}
