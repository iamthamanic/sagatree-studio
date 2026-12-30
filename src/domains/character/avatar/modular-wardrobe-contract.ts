/**
 * SagaTree Modular Wardrobe Contract v1 — pure domain (no React / Three / HTTP).
 * Location: src/domains/character/avatar/modular-wardrobe-contract.ts
 *
 * Replaces monolithic full-body outfits with composable single-piece slots
 * (`top`, `outerwear`, `gloves`, `bottom`, `boots`), layer ordering, and
 * conditional tuck-in shape-key resolution (`sd_tuck_boots`, `sd_tuck_outerwear`, `sd_tuck_gloves`).
 */

export const MODULAR_WARDROBE_SLOTS = [
  'top',
  'outerwear',
  'gloves',
  'bottom',
  'boots',
] as const;

export type ModularWardrobeSlot = (typeof MODULAR_WARDROBE_SLOTS)[number];

export const MODULAR_LAYER_PRIORITY = {
  skin: 0,
  underwear: 1,
  top: 2,
  bottom: 2,
  belt: 3,
  outerwear: 4,
  gloves: 4,
  boots: 4,
  hair: 4,
} as const;

export const MODULAR_TUCK_MORPHS = {
  boots: 'sd_tuck_boots',
  outerwear: 'sd_tuck_outerwear',
  gloves: 'sd_tuck_gloves',
} as const;

export interface ModularWardrobePieceMeta {
  readonly id: string;
  readonly slot: ModularWardrobeSlot;
  readonly labelDe: string;
  readonly labelEn: string;
  readonly heroOwner: 'mira-kelisan' | 'oren-vandark';
}

export const MODULAR_WARDROBE_PIECES: readonly ModularWardrobePieceMeta[] = [
  {
    id: 'mira-corset-top',
    slot: 'top',
    labelDe: 'Korsett-Oberteil (Mira)',
    labelEn: 'Corset Top (Mira)',
    heroOwner: 'mira-kelisan',
  },
  {
    id: 'mira-petrol-coat',
    slot: 'outerwear',
    labelDe: 'Salzwege-Mantel (Mira)',
    labelEn: 'Saltway Coat (Mira)',
    heroOwner: 'mira-kelisan',
  },
  {
    id: 'mira-trousers',
    slot: 'bottom',
    labelDe: 'Lederhose (Mira)',
    labelEn: 'Leather Trousers (Mira)',
    heroOwner: 'mira-kelisan',
  },
  {
    id: 'mira-boots',
    slot: 'boots',
    labelDe: 'Schnürstiefel (Mira)',
    labelEn: 'Laced Boots (Mira)',
    heroOwner: 'mira-kelisan',
  },
  {
    id: 'oren-brigandine',
    slot: 'outerwear',
    labelDe: 'Schatten-Brigandine (Oren)',
    labelEn: 'Shadow Brigandine (Oren)',
    heroOwner: 'oren-vandark',
  },
  {
    id: 'oren-gloves',
    slot: 'gloves',
    labelDe: 'Stulpenhandschuhe (Oren)',
    labelEn: 'Gauntlet Gloves (Oren)',
    heroOwner: 'oren-vandark',
  },
  {
    id: 'oren-trousers',
    slot: 'bottom',
    labelDe: 'Streunerhose (Oren)',
    labelEn: 'Strider Trousers (Oren)',
    heroOwner: 'oren-vandark',
  },
  {
    id: 'oren-boots',
    slot: 'boots',
    labelDe: 'Schnallenstiefel (Oren)',
    labelEn: 'Buckled Boots (Oren)',
    heroOwner: 'oren-vandark',
  },
] as const;

const PIECE_BY_ID = new Map<string, ModularWardrobePieceMeta>(
  MODULAR_WARDROBE_PIECES.map((p) => [p.id, p]),
);

export const MODULAR_WARDROBE_PIECE_IDS: Readonly<Record<ModularWardrobeSlot, readonly string[]>> = {
  top: MODULAR_WARDROBE_PIECES.filter((p) => p.slot === 'top').map((p) => p.id),
  outerwear: MODULAR_WARDROBE_PIECES.filter((p) => p.slot === 'outerwear').map((p) => p.id),
  gloves: MODULAR_WARDROBE_PIECES.filter((p) => p.slot === 'gloves').map((p) => p.id),
  bottom: MODULAR_WARDROBE_PIECES.filter((p) => p.slot === 'bottom').map((p) => p.id),
  boots: MODULAR_WARDROBE_PIECES.filter((p) => p.slot === 'boots').map((p) => p.id),
};

export interface AvatarModularWardrobeV1 {
  top?: string | null;
  outerwear?: string | null;
  gloves?: string | null;
  bottom?: string | null;
  boots?: string | null;
}

export function isAllowedModularWardrobePieceId(
  slot: ModularWardrobeSlot,
  id: unknown,
): id is string {
  if (typeof id !== 'string') return false;
  const clean = id.trim().toLowerCase();
  const meta = PIECE_BY_ID.get(clean);
  return meta !== undefined && meta.slot === slot;
}

export function getModularWardrobePieceMeta(id: string | null | undefined): ModularWardrobePieceMeta | undefined {
  if (!id) return undefined;
  return PIECE_BY_ID.get(id.trim().toLowerCase());
}

export function listModularWardrobePiecesForSlot(
  slot: ModularWardrobeSlot,
): readonly ModularWardrobePieceMeta[] {
  return MODULAR_WARDROBE_PIECES.filter((p) => p.slot === slot);
}

function isPlainRecord(v: unknown): v is Record<string, unknown> {
  if (v === null || typeof v !== 'object' || Array.isArray(v)) return false;
  const proto = Object.getPrototypeOf(v);
  return proto === Object.prototype || proto === null;
}

/**
 * Sanitize an untrusted modular wardrobe object against the allowlisted pieces per slot.
 * Returns `undefined` when no valid slots are equipped so persisted JSON stays compact.
 */
export function normalizeModularWardrobe(raw: unknown): AvatarModularWardrobeV1 | undefined {
  if (!isPlainRecord(raw)) return undefined;
  const out: AvatarModularWardrobeV1 = {};
  let hasAny = false;
  for (const slot of MODULAR_WARDROBE_SLOTS) {
    if (!Object.prototype.hasOwnProperty.call(raw, slot)) continue;
    const val = raw[slot];
    if (typeof val === 'string') {
      const clean = val.trim().toLowerCase();
      if (clean && clean !== 'none' && isAllowedModularWardrobePieceId(slot, clean)) {
        out[slot] = clean;
        hasAny = true;
      }
    }
  }
  return hasAny ? out : undefined;
}

export interface ResolvedModularTuckMorphs {
  readonly sd_tuck_boots: number;
  readonly sd_tuck_outerwear: number;
  readonly sd_tuck_gloves: number;
}

/**
 * Resolve conditional tuck-in shape-key weights strictly from the currently visible modular slots:
 * - `sd_tuck_boots` active on `bottom` iff `boots` is equipped
 * - `sd_tuck_outerwear` active on `top` iff `outerwear` is equipped
 * - `sd_tuck_gloves` active on `outerwear` iff `gloves` is equipped
 */
export function resolveModularWardrobeTuckMorphs(
  wardrobe: AvatarModularWardrobeV1 | undefined,
): ResolvedModularTuckMorphs {
  const hasBoots = Boolean(wardrobe?.boots);
  const hasOuterwear = Boolean(wardrobe?.outerwear);
  const hasGloves = Boolean(wardrobe?.gloves);
  return {
    sd_tuck_boots: hasBoots ? 1 : 0,
    sd_tuck_outerwear: hasOuterwear ? 1 : 0,
    sd_tuck_gloves: hasGloves ? 1 : 0,
  };
}
