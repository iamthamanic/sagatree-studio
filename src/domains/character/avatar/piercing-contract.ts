/**
 * piercing-contract — Pure domain contract for multi-slot vertex-/landmark-anchored piercings (CC-08C).
 * Location: src/domains/character/avatar/piercing-contract.ts
 *
 * No React, Three.js, HTTP, or host SDK imports.
 */

export const MAX_AVATAR_PIERCINGS = 16 as const;

export const EAR_PIERCING_SLOT_IDS = [
  'ear_lobe',
  'ear_helix',
  'ear_tragus',
  'ear_conch',
  'ear_industrial',
] as const;

export const FACE_PIERCING_SLOT_IDS = [
  'nose_nostril',
  'nose_septum',
  'eyebrow',
  'lip_labret',
  'lip_side',
  'lip_snakebites',
  'nose_bridge',
] as const;

export const PIERCING_SLOT_IDS = [
  ...EAR_PIERCING_SLOT_IDS,
  ...FACE_PIERCING_SLOT_IDS,
] as const;

export type EarPiercingSlotId = (typeof EAR_PIERCING_SLOT_IDS)[number];
export type FacePiercingSlotId = (typeof FACE_PIERCING_SLOT_IDS)[number];
export type PiercingSlotId = (typeof PIERCING_SLOT_IDS)[number];

export const PIERCING_SIDES = ['left', 'right', 'both'] as const;
export type PiercingSide = (typeof PIERCING_SIDES)[number];

export const PIERCING_STYLES = ['ring', 'stud', 'drop', 'barbell', 'horseshoe'] as const;
export type PiercingStyleId = (typeof PIERCING_STYLES)[number];

export const PIERCING_STYLES_BY_SLOT: Readonly<Record<PiercingSlotId, readonly PiercingStyleId[]>> = {
  ear_lobe: ['ring', 'stud', 'drop'],
  ear_helix: ['ring', 'stud'],
  ear_tragus: ['stud', 'ring'],
  ear_conch: ['ring', 'stud'],
  ear_industrial: ['barbell'],
  nose_nostril: ['stud', 'ring'],
  nose_septum: ['ring', 'horseshoe'],
  eyebrow: ['barbell', 'ring'],
  lip_labret: ['stud', 'ring'],
  lip_side: ['ring', 'stud'],
  lip_snakebites: ['ring', 'stud'],
  nose_bridge: ['barbell'],
};

export const PIERCING_SIDE_MODE_BY_SLOT: Readonly<Record<PiercingSlotId, 'selectable' | 'center' | 'both-only'>> = {
  ear_lobe: 'selectable',
  ear_helix: 'selectable',
  ear_tragus: 'selectable',
  ear_conch: 'selectable',
  ear_industrial: 'selectable',
  nose_nostril: 'selectable',
  nose_septum: 'center',
  eyebrow: 'selectable',
  lip_labret: 'center',
  lip_side: 'selectable',
  lip_snakebites: 'both-only',
  nose_bridge: 'center',
};

export const PIERCING_COLOR_PRESETS = [
  { id: 'gold', hex: '#D8B256' },
  { id: 'silver', hex: '#D7DCE2' },
  { id: 'obsidian', hex: '#242830' },
  { id: 'rose-gold', hex: '#D59A8B' },
  { id: 'cyber-cyan', hex: '#22D3EE' },
  { id: 'crimson', hex: '#B83848' },
] as const;

export interface AvatarPiercingItemV1 {
  id: string;
  slot: PiercingSlotId;
  side: PiercingSide;
  style: PiercingStyleId;
  offsetX: number;
  offsetY: number;
  depth: number;
  scale: number;
  rotation: number;
  color: string;
  metallic: number;
  emissiveGlow: number;
}

const PIERCING_ID_RE = /^[a-z0-9][a-z0-9_-]{0,47}$/i;
const FORBIDDEN_PIERCING_IDS = new Set(['__proto__', 'constructor', 'prototype', 'tostring', 'valueof', 'hasownproperty']);
const HEX_RE = /^#[0-9A-Fa-f]{6}$/;

function isSafePiercingId(v: unknown): v is string {
  if (typeof v !== 'string') return false;
  const trimmed = v.trim();
  return PIERCING_ID_RE.test(trimmed) && !FORBIDDEN_PIERCING_IDS.has(trimmed.toLowerCase());
}

function isPlainRecord(v: unknown): v is Record<string, unknown> {
  if (v === null || typeof v !== 'object' || Array.isArray(v)) return false;
  const proto = Object.getPrototypeOf(v);
  return proto === Object.prototype || proto === null;
}

function clampFinite(v: unknown, min: number, max: number, fallback: number): number {
  if (typeof v !== 'number' || !Number.isFinite(v)) return fallback;
  const c = Math.max(min, Math.min(max, v));
  return Object.is(c, -0) ? 0 : c;
}

export function isPiercingSlotId(v: unknown): v is PiercingSlotId {
  return typeof v === 'string' && (PIERCING_SLOT_IDS as readonly string[]).includes(v);
}

export function isEarPiercingSlotId(v: unknown): v is EarPiercingSlotId {
  return typeof v === 'string' && (EAR_PIERCING_SLOT_IDS as readonly string[]).includes(v);
}

export function isPiercingSide(v: unknown): v is PiercingSide {
  return typeof v === 'string' && (PIERCING_SIDES as readonly string[]).includes(v);
}

function normalizePiercingSide(slot: PiercingSlotId, raw: unknown): PiercingSide {
  const mode = PIERCING_SIDE_MODE_BY_SLOT[slot];
  if (mode === 'center' || mode === 'both-only') return 'both';
  return isPiercingSide(raw) ? raw : 'both';
}

function normalizePiercingStyle(slot: PiercingSlotId, raw: unknown): PiercingStyleId {
  const allowed = PIERCING_STYLES_BY_SLOT[slot];
  if (typeof raw === 'string' && (allowed as readonly string[]).includes(raw)) {
    return raw as PiercingStyleId;
  }
  return allowed[0];
}

export function createDefaultPiercingItem(
  slot: PiercingSlotId,
  overrides?: Partial<Omit<AvatarPiercingItemV1, 'slot'>>,
): AvatarPiercingItemV1 {
  const safeSlot: PiercingSlotId = isPiercingSlotId(slot) ? slot : 'ear_lobe';
  const side = normalizePiercingSide(safeSlot, overrides?.side);
  const style = normalizePiercingStyle(safeSlot, overrides?.style);
  const rawColor = typeof overrides?.color === 'string' ? overrides.color.trim() : '';
  return {
    id: isSafePiercingId(overrides?.id) ? overrides.id.trim() : `${safeSlot}-0`,
    slot: safeSlot,
    side,
    style,
    offsetX: clampFinite(overrides?.offsetX, -1, 1, 0),
    offsetY: clampFinite(overrides?.offsetY, -1, 1, 0),
    depth: clampFinite(overrides?.depth, -1, 1, 0),
    scale: clampFinite(overrides?.scale, 0.5, 2.0, 1),
    rotation: clampFinite(overrides?.rotation, -180, 180, 0),
    color: HEX_RE.test(rawColor) ? rawColor.toUpperCase() : '#D8B256',
    metallic: clampFinite(overrides?.metallic, 0, 1, 0.92),
    emissiveGlow: clampFinite(overrides?.emissiveGlow, 0, 1, 0),
  };
}

export function validateAvatarPiercings(input: unknown): AvatarPiercingItemV1[] {
  if (!Array.isArray(input)) return [];
  const out: AvatarPiercingItemV1[] = [];
  const seen = new Set<string>();
  for (const raw of input) {
    if (out.length >= MAX_AVATAR_PIERCINGS) break;
    if (!isPlainRecord(raw)) continue;
    if (!isPiercingSlotId(raw.slot)) continue;
    const slot = raw.slot;
    let id = isSafePiercingId(raw.id) ? raw.id.trim() : `${slot}-${out.length}`;
    let suffix = out.length;
    while (seen.has(id)) {
      id = `${slot}-${suffix}`;
      suffix += 1;
    }
    seen.add(id);
    out.push(
      createDefaultPiercingItem(slot, {
        id,
        side: isPiercingSide(raw.side) ? raw.side : undefined,
        style: typeof raw.style === 'string' ? (raw.style as PiercingStyleId) : undefined,
        offsetX: typeof raw.offsetX === 'number' ? raw.offsetX : undefined,
        offsetY: typeof raw.offsetY === 'number' ? raw.offsetY : undefined,
        depth: typeof raw.depth === 'number' ? raw.depth : undefined,
        scale: typeof raw.scale === 'number' ? raw.scale : undefined,
        rotation: typeof raw.rotation === 'number' ? raw.rotation : undefined,
        color: typeof raw.color === 'string' ? raw.color : undefined,
        metallic: typeof raw.metallic === 'number' ? raw.metallic : undefined,
        emissiveGlow: typeof raw.emissiveGlow === 'number' ? raw.emissiveGlow : undefined,
      }),
    );
  }
  return out;
}

/**
 * Legacy compatibility: characters saved with `traits.accessory === 'earring'`
 * and no explicit `creator_style.piercings` array receive a single vertex-anchored
 * lobe ring (replacing the old static cheek-clipping GLB).
 */
export function resolveEffectiveAvatarPiercings(
  creatorStylePiercings: readonly AvatarPiercingItemV1[] | undefined,
  legacyAccessoryTraitId: string | null | undefined,
): readonly AvatarPiercingItemV1[] {
  if (Array.isArray(creatorStylePiercings)) {
    return creatorStylePiercings;
  }
  if (legacyAccessoryTraitId?.trim().toLowerCase() === 'earring') {
    return [createDefaultPiercingItem('ear_lobe', { id: 'legacy-earring', side: 'both', style: 'ring', color: '#D8B256' })];
  }
  return [];
}
