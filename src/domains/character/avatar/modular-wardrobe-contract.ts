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
  'belt',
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

export type ModularWardrobeLabelKey =
  | 'editors.character.avatar.modularWardrobe.piece.miraCorsetTop'
  | 'editors.character.avatar.modularWardrobe.piece.miraPetrolCoat'
  | 'editors.character.avatar.modularWardrobe.piece.miraBelt'
  | 'editors.character.avatar.modularWardrobe.piece.miraTrousersBeltless'
  | 'editors.character.avatar.modularWardrobe.piece.miraTrousers'
  | 'editors.character.avatar.modularWardrobe.piece.miraBoots'
  | 'editors.character.avatar.modularWardrobe.piece.orenShirt'
  | 'editors.character.avatar.modularWardrobe.piece.orenBrigandine'
  | 'editors.character.avatar.modularWardrobe.piece.orenGloves'
  | 'editors.character.avatar.modularWardrobe.piece.orenTrousers'
  | 'editors.character.avatar.modularWardrobe.piece.orenBoots'
  | 'editors.character.avatar.modularWardrobe.piece.brennaDoublet'
  | 'editors.character.avatar.modularWardrobe.piece.brennaChestplate'
  | 'editors.character.avatar.modularWardrobe.piece.brennaTrousers'
  | 'editors.character.avatar.modularWardrobe.piece.brennaBoots'
  | 'editors.character.avatar.modularWardrobe.piece.selinoTunic'
  | 'editors.character.avatar.modularWardrobe.piece.selinoCoat'
  | 'editors.character.avatar.modularWardrobe.piece.selinoSash'
  | 'editors.character.avatar.modularWardrobe.piece.selinoTrousers'
  | 'editors.character.avatar.modularWardrobe.piece.selinoBoots';

export interface ModularWardrobePieceMeta {
  readonly id: string;
  readonly slot: ModularWardrobeSlot;
  readonly labelKey: ModularWardrobeLabelKey;
  readonly heroOwner: 'mira-kelisan' | 'oren-vandark' | 'brenna-steelsong' | 'selino-drae';
}

export const MODULAR_WARDROBE_PIECES: readonly ModularWardrobePieceMeta[] = [
  {
    id: 'mira-corset-top',
    slot: 'top',
    labelKey: 'editors.character.avatar.modularWardrobe.piece.miraCorsetTop',
    heroOwner: 'mira-kelisan',
  },
  {
    id: 'mira-petrol-coat',
    slot: 'outerwear',
    labelKey: 'editors.character.avatar.modularWardrobe.piece.miraPetrolCoat',
    heroOwner: 'mira-kelisan',
  },
  {
    id: 'mira-trousers',
    slot: 'bottom',
    labelKey: 'editors.character.avatar.modularWardrobe.piece.miraTrousers',
    heroOwner: 'mira-kelisan',
  },
  {
    id: 'mira-boots',
    slot: 'boots',
    labelKey: 'editors.character.avatar.modularWardrobe.piece.miraBoots',
    heroOwner: 'mira-kelisan',
  },
  {
    id: 'oren-brigandine',
    slot: 'outerwear',
    labelKey: 'editors.character.avatar.modularWardrobe.piece.orenBrigandine',
    heroOwner: 'oren-vandark',
  },
  {
    id: 'oren-gloves',
    slot: 'gloves',
    labelKey: 'editors.character.avatar.modularWardrobe.piece.orenGloves',
    heroOwner: 'oren-vandark',
  },
  {
    id: 'oren-trousers',
    slot: 'bottom',
    labelKey: 'editors.character.avatar.modularWardrobe.piece.orenTrousers',
    heroOwner: 'oren-vandark',
  },
  {
    id: 'oren-boots',
    slot: 'boots',
    labelKey: 'editors.character.avatar.modularWardrobe.piece.orenBoots',
    heroOwner: 'oren-vandark',
  },
  {
    id: 'brenna-doublet',
    slot: 'top',
    labelKey: 'editors.character.avatar.modularWardrobe.piece.brennaDoublet',
    heroOwner: 'brenna-steelsong',
  },
  {
    id: 'brenna-chestplate',
    slot: 'outerwear',
    labelKey: 'editors.character.avatar.modularWardrobe.piece.brennaChestplate',
    heroOwner: 'brenna-steelsong',
  },
  {
    id: 'brenna-trousers',
    slot: 'bottom',
    labelKey: 'editors.character.avatar.modularWardrobe.piece.brennaTrousers',
    heroOwner: 'brenna-steelsong',
  },
  {
    id: 'brenna-boots',
    slot: 'boots',
    labelKey: 'editors.character.avatar.modularWardrobe.piece.brennaBoots',
    heroOwner: 'brenna-steelsong',
  },
  {
    id: 'selino-tunic',
    slot: 'top',
    labelKey: 'editors.character.avatar.modularWardrobe.piece.selinoTunic',
    heroOwner: 'selino-drae',
  },
  {
    id: 'selino-coat',
    slot: 'outerwear',
    labelKey: 'editors.character.avatar.modularWardrobe.piece.selinoCoat',
    heroOwner: 'selino-drae',
  },
  {
    id: 'selino-trousers',
    slot: 'bottom',
    labelKey: 'editors.character.avatar.modularWardrobe.piece.selinoTrousers',
    heroOwner: 'selino-drae',
  },
  {
    id: 'selino-boots',
    slot: 'boots',
    labelKey: 'editors.character.avatar.modularWardrobe.piece.selinoBoots',
    heroOwner: 'selino-drae',
  },
  {
    id: 'mira-belt',
    slot: 'belt',
    labelKey: 'editors.character.avatar.modularWardrobe.piece.miraBelt',
    heroOwner: 'mira-kelisan',
  },
  {
    id: 'mira-trousers-beltless',
    slot: 'bottom',
    labelKey: 'editors.character.avatar.modularWardrobe.piece.miraTrousersBeltless',
    heroOwner: 'mira-kelisan',
  },
  {
    id: 'oren-shirt',
    slot: 'top',
    labelKey: 'editors.character.avatar.modularWardrobe.piece.orenShirt',
    heroOwner: 'oren-vandark',
  },
  {
    id: 'selino-sash',
    slot: 'belt',
    labelKey: 'editors.character.avatar.modularWardrobe.piece.selinoSash',
    heroOwner: 'selino-drae',
  },
] as const;

const PIECE_BY_ID = new Map<string, ModularWardrobePieceMeta>(
  MODULAR_WARDROBE_PIECES.map((p) => [p.id, p]),
);

export const MODULAR_WARDROBE_PIECE_IDS: Readonly<Record<ModularWardrobeSlot, readonly string[]>> = {
  top: MODULAR_WARDROBE_PIECES.filter((p) => p.slot === 'top').map((p) => p.id),
  outerwear: MODULAR_WARDROBE_PIECES.filter((p) => p.slot === 'outerwear').map((p) => p.id),
  gloves: MODULAR_WARDROBE_PIECES.filter((p) => p.slot === 'gloves').map((p) => p.id),
  belt: MODULAR_WARDROBE_PIECES.filter((p) => p.slot === 'belt').map((p) => p.id),
  bottom: MODULAR_WARDROBE_PIECES.filter((p) => p.slot === 'bottom').map((p) => p.id),
  boots: MODULAR_WARDROBE_PIECES.filter((p) => p.slot === 'boots').map((p) => p.id),
};

export interface AvatarModularWardrobeV1 {
  top?: string | null;
  outerwear?: string | null;
  gloves?: string | null;
  belt?: string | null;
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
 * - `sd_tuck_outerwear` active on `top` and `belt` iff `outerwear` is equipped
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
