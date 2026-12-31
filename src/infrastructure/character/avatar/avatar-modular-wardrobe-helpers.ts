/**
 * avatar-modular-wardrobe-helpers — Layer ordering, conditional tuck-in morphs & additive
 * multi-slot Body-Hide-Mask collection for CC-11 modular single-piece garments.
 * Location: src/infrastructure/character/avatar/avatar-modular-wardrobe-helpers.ts
 */

import * as THREE from 'three';
import {
  MODULAR_LAYER_PRIORITY,
  MODULAR_WARDROBE_SLOTS,
  resolveModularWardrobeTuckMorphs,
  type AvatarModularWardrobeV1,
  type AvatarViewportOutfitMode,
  type EquipmentHideRegion,
  type ModularWardrobeSlot,
} from '../../../domains/character/avatar';
import {
  decodeSolavisBodyHideMaskBitset,
  type SolavisBodyHideMaskPayload,
  type SolavisUnderwearHideZones,
} from '../../solavis-engine';
import {
  resolveModularTraitGlbUrl,
  resolveModularWardrobePieceSpec,
  type ModularAssetLayerKind,
  type ModularBodyVariant,
  type ModularTraitAssetSpec,
} from './trait-asset-allowlist';

export const MODULAR_SLOT_KEY_PREFIX = 'mod-';

export function modularSlotKey(slot: ModularWardrobeSlot): string {
  return `${MODULAR_SLOT_KEY_PREFIX}${slot}`;
}

export function isModularSlotKey(slotKey: string): boolean {
  return slotKey.startsWith(MODULAR_SLOT_KEY_PREFIX);
}

export function isModularGarmentLayerKind(kind: ModularAssetLayerKind): boolean {
  return kind.startsWith('modular-');
}

export function slotFromModularSlotKey(slotKey: string): ModularWardrobeSlot | null {
  if (!isModularSlotKey(slotKey)) return null;
  const raw = slotKey.slice(MODULAR_SLOT_KEY_PREFIX.length);
  return (MODULAR_WARDROBE_SLOTS as readonly string[]).includes(raw)
    ? (raw as ModularWardrobeSlot)
    : null;
}

export function resolveModularRenderOrder(layerKind: ModularAssetLayerKind): number {
  switch (layerKind) {
    case 'modular-top':
      return MODULAR_LAYER_PRIORITY.top;
    case 'modular-bottom':
      return MODULAR_LAYER_PRIORITY.bottom;
    case 'modular-belt':
      return MODULAR_LAYER_PRIORITY.belt;
    case 'modular-outerwear':
      return MODULAR_LAYER_PRIORITY.outerwear;
    case 'modular-gloves':
      return MODULAR_LAYER_PRIORITY.gloves;
    case 'modular-boots':
      return MODULAR_LAYER_PRIORITY.boots;
    case 'hair':
    case 'beard':
    case 'eyebrows':
      return MODULAR_LAYER_PRIORITY.hair;
    default:
      return MODULAR_LAYER_PRIORITY.outerwear;
  }
}

export function applyModularLayerRenderOrder(root: THREE.Object3D, layerKind: ModularAssetLayerKind): void {
  const order = resolveModularRenderOrder(layerKind);
  root.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      obj.renderOrder = order;
    }
  });
}

export function buildDesiredModularWardrobeItems(
  wardrobe: AvatarModularWardrobeV1 | undefined,
  variant: ModularBodyVariant,
): Array<{ slotKey: string; spec: ModularTraitAssetSpec; url: string }> {
  if (!wardrobe) return [];
  const out: Array<{ slotKey: string; spec: ModularTraitAssetSpec; url: string }> = [];
  for (const slot of MODULAR_WARDROBE_SLOTS) {
    const pieceId = wardrobe[slot];
    if (!pieceId) continue;
    const spec = resolveModularWardrobePieceSpec(slot, pieceId);
    if (!spec) continue;
    out.push({
      slotKey: modularSlotKey(slot),
      spec,
      url: resolveModularTraitGlbUrl(spec, variant),
    });
  }
  return out;
}

export interface MountedModularSlotLike {
  readonly slotKey: string;
  readonly assetUrl: string;
  readonly pieceId?: string;
  readonly layerKind: ModularAssetLayerKind;
  readonly isClothingOrArmor: boolean;
  readonly isArmor?: boolean;
  readonly hideRegions: readonly EquipmentHideRegion[];
  readonly bodyHideMask: SolavisBodyHideMaskPayload | null;
  readonly root: THREE.Object3D;
}

function setMorphWeight(root: THREE.Object3D, targetName: string, weight: number): void {
  root.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    const dict = obj.morphTargetDictionary;
    const inf = obj.morphTargetInfluences;
    if (!dict || !inf) return;
    if (!Object.prototype.hasOwnProperty.call(dict, targetName)) return;
    const idx = dict[targetName];
    if (typeof idx === 'number' && idx >= 0 && idx < inf.length) {
      inf[idx] = weight;
    }
  });
}

/**
 * Reconcile visibility, conditional tuck-in shape keys, and additive multi-slot
 * Body-Hide-Mask inputs across legacy garments, inventory armor, and CC-11 modular wardrobe slots.
 */
export function reconcileWardrobeVisibilityAndMasks(args: {
  mounted: ReadonlyMap<string, MountedModularSlotLike>;
  outfitMode: AvatarViewportOutfitMode;
}): {
  regions: readonly string[];
  masks: readonly SolavisBodyHideMaskPayload[];
  cacheKey: string;
  underwearZones?: SolavisUnderwearHideZones;
} {
  const { mounted, outfitMode } = args;
  const invArmor = mounted.get('inv-armor') ?? null;
  const clothing = mounted.get('clothing') ?? null;

  const mountedModular: MountedModularSlotLike[] = [];
  for (const slot of MODULAR_WARDROBE_SLOTS) {
    const entry = mounted.get(modularSlotKey(slot));
    if (entry) mountedModular.push(entry);
  }
  const hasAnyMountedModular = mountedModular.length > 0;
  const invArmorTakesPrecedence = outfitMode === 'armor' && invArmor !== null;

  const activeModular: MountedModularSlotLike[] = [];
  const visibleWardrobe: AvatarModularWardrobeV1 = {};

  for (const entry of mountedModular) {
    const slot = slotFromModularSlotKey(entry.slotKey);
    if (!slot) continue;
    let show = true;
    if (outfitMode === 'base_underwear' || invArmorTakesPrecedence) {
      show = false;
    } else if (outfitMode === 'casual' && entry.isArmor === true) {
      show = false;
    }
    entry.root.visible = show;
    if (show) {
      activeModular.push(entry);
      visibleWardrobe[slot] = entry.pieceId ?? slot;
    }
  }

  // Apply conditional tuck-in morphs strictly based on visible outer slots
  const tuck = resolveModularWardrobeTuckMorphs(visibleWardrobe);
  for (const entry of activeModular) {
    const slot = slotFromModularSlotKey(entry.slotKey);
    if (slot === 'bottom') setMorphWeight(entry.root, 'sd_tuck_boots', tuck.sd_tuck_boots);
    if (slot === 'top' || slot === 'belt') setMorphWeight(entry.root, 'sd_tuck_outerwear', tuck.sd_tuck_outerwear);
    if (slot === 'outerwear') setMorphWeight(entry.root, 'sd_tuck_gloves', tuck.sd_tuck_gloves);
  }

  // Inventory armor overrides modular wardrobe in 'armor' mode; otherwise mounted modular slots suppress legacy clothing.
  let activeLegacy: MountedModularSlotLike | null = null;
  if (outfitMode === 'base_underwear') {
    if (invArmor) invArmor.root.visible = false;
    if (clothing) clothing.root.visible = false;
  } else if (invArmorTakesPrecedence) {
    invArmor.root.visible = true;
    if (clothing) clothing.root.visible = false;
    activeLegacy = invArmor;
  } else if (hasAnyMountedModular) {
    if (invArmor) invArmor.root.visible = false;
    if (clothing) clothing.root.visible = false;
  } else if (outfitMode === 'casual') {
    if (invArmor) invArmor.root.visible = false;
    if (clothing) {
      const showClothing = clothing.layerKind !== 'armor';
      clothing.root.visible = showClothing;
      activeLegacy = showClothing ? clothing : null;
    }
  } else if (invArmor) {
    invArmor.root.visible = true;
    if (clothing) clothing.root.visible = false;
    activeLegacy = invArmor;
  } else if (clothing) {
    clothing.root.visible = true;
    activeLegacy = clothing;
  }

  const regions = new Set<string>();
  const masks: SolavisBodyHideMaskPayload[] = [];
  const keyParts: string[] = [];
  let underwearZones: SolavisUnderwearHideZones | undefined;

  if (activeModular.length > 0) {
    let hideUpper = false;
    let hideLower = false;
    for (const entry of activeModular) {
      const slot = slotFromModularSlotKey(entry.slotKey);
      const validMask =
        entry.bodyHideMask && decodeSolavisBodyHideMaskBitset(entry.bodyHideMask) !== null
          ? entry.bodyHideMask
          : null;
      if (validMask) {
        masks.push(validMask);
      } else {
        for (const r of entry.hideRegions) regions.add(r);
      }
      if (slot === 'top') {
        if (validMask ? validMask.coverUnderwear : entry.hideRegions.includes('torso')) {
          hideUpper = true;
        }
      } else if (slot === 'bottom') {
        if (validMask ? validMask.coverUnderwear : entry.hideRegions.includes('legs')) {
          hideLower = true;
        }
      } else if (slot === 'outerwear') {
        const covers = validMask ? validMask.coverUnderwear : entry.hideRegions.includes('torso');
        if (covers) {
          hideUpper = true;
          if (entry.hideRegions.includes('legs')) hideLower = true;
        }
      }
      keyParts.push(entry.assetUrl);
    }
    underwearZones = { upper: hideUpper, lower: hideLower };
  } else if (activeLegacy) {
    const validMask =
      activeLegacy.bodyHideMask && decodeSolavisBodyHideMaskBitset(activeLegacy.bodyHideMask) !== null
        ? activeLegacy.bodyHideMask
        : null;
    if (validMask) {
      masks.push(validMask);
    } else {
      for (const r of activeLegacy.hideRegions) regions.add(r);
    }
    keyParts.push(activeLegacy.assetUrl);
  }

  return {
    regions: [...regions],
    masks,
    cacheKey: keyParts.sort().join(','),
    ...(underwearZones ? { underwearZones } : {}),
  };
}
