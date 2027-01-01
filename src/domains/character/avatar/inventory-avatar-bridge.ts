/**
 * inventory-avatar-bridge — Pure 1:1 mapping from 13-slot Inventory v2 `equipment`
 * to modular skinned wardrobe slots and rigid bone-socket visuals (CC-11 Slice 3 / #1518).
 * Location: src/domains/character/avatar/inventory-avatar-bridge.ts
 */

import {
  EQUIPMENT_SLOTS,
  type EquipmentSlot,
} from '../inventory-v2/primitives';
import type { InventoryState } from '../inventory-v2/types';
import {
  MODULAR_PIECE_ID_BY_DEF_ID,
  RIGID_EQUIPMENT_GLB_SLUG_BY_DEF_ID,
} from '../inventory-v2/hero-modular-catalog';
import {
  EQUIPMENT_VISUAL_CONTRACT_VERSION,
  type AvatarEquipmentLocalTransform,
  type AvatarEquipmentVisual,
} from './equipment-visual-contract';
import {
  normalizeModularWardrobe,
  type AvatarModularWardrobeV1,
  type ModularWardrobeSlot,
} from './modular-wardrobe-contract';
import type { SagaTreeHumanoidAnchorId } from './rig-contract';

const WEARABLE_EQUIP_TO_MODULAR_SLOT: Readonly<Partial<Record<EquipmentSlot, ModularWardrobeSlot>>> = {
  torsoInner: 'top',
  torsoOuter: 'outerwear',
  hands: 'gloves',
  belt: 'belt',
  legs: 'bottom',
  feet: 'boots',
};

const RIGID_ANCHOR_BY_SLOT: Readonly<Partial<Record<EquipmentSlot, SagaTreeHumanoidAnchorId>>> = {
  mainHand: 'rightHand',
  offHand: 'leftHand',
  back: 'back',
  accessory1: 'chest',
  special: 'leftLowerArm',
};

const RIGID_ANCHOR_BY_SLUG: Readonly<Partial<Record<string, SagaTreeHumanoidAnchorId>>> = {
  'selino-satchel': 'hips',
};

/** Calibrated local attachment transforms in raw VRM bone space (meters, intrinsic Three.js Euler XYZ = Rx * Ry * Rz). */
export const RIGID_EQUIPMENT_TRANSFORMS: Readonly<Record<string, AvatarEquipmentLocalTransform>> = {
  'mira-dagger': {
    position: [-0.0163, 0.0878, 0.0211],
    rotationEuler: [-0.09, -0.7934, -1.1527],
    scale: [1, 1, 1],
  },
  'oren-shortsword': {
    position: [-0.0212, 0.1177, 0.0241],
    rotationEuler: [-0.0735, -0.6745, -1.1333],
    scale: [1, 1, 1],
  },
  'brenna-runehammer': {
    position: [-0.0606, 0.065, -0.0201],
    rotationEuler: [-0.0899, -0.7934, -1.1876],
    scale: [1, 1, 1],
  },
  'brenna-runegauntlet': {
    position: [-0.029, 0.100, -0.016],
    rotationEuler: [3.1416, 1.5708, 0.0],
    scale: [1.10, 1.04, 1.58],
  },
  'selino-amulet': {
    position: [0.0, 0.2495, 0.1211],
    rotationEuler: [-0.1412, 0.0, 0.0],
    scale: [1, 1, 1],
  },
  'selino-satchel': {
    position: [-0.240, -0.070, -0.032],
    rotationEuler: [-2.5501, -1.3614, -3.1416],
    scale: [1, 1, 1],
  },
  'traveler-backpack': {
    position: [0.0, 0.04, -0.07],
    rotationEuler: [0.0, 0.0, 0.0],
    scale: [1, 1, 1],
  },
};

const EQUIPMENT_SLOT_SET: ReadonlySet<string> = new Set(EQUIPMENT_SLOTS);
const ALLOWED_EQUIPMENT_SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const ALLOWED_RIGID_EQUIPMENT_SLUGS: ReadonlySet<string> = new Set(
  Object.values(RIGID_EQUIPMENT_GLB_SLUG_BY_DEF_ID),
);

function wrapRad(rad: number): number {
  return Math.atan2(Math.sin(rad), Math.cos(rad));
}

function ownGet<T>(record: Readonly<Record<string, T>> | undefined, key: string): T | undefined {
  if (!record || !Object.prototype.hasOwnProperty.call(record, key)) return undefined;
  return record[key];
}

function getEquippedSlotInstanceId(
  eq: Readonly<Partial<Record<EquipmentSlot, string>>> | undefined,
  slot: EquipmentSlot,
): string | undefined {
  if (!eq) return undefined;
  const direct = ownGet(eq as Readonly<Record<string, string | undefined>>, slot);
  if (direct) return direct;
  if (slot === 'torsoOuter') {
    return ownGet(eq as Readonly<Record<string, string | undefined>>, 'body');
  }
  return undefined;
}

/** Sanitize persisted `hiddenEquipmentSlots` array (visibility eye toggle in Look tab). */
export function normalizeHiddenEquipmentSlots(raw: unknown): EquipmentSlot[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const seen = new Set<EquipmentSlot>();
  for (const entry of raw) {
    if (typeof entry === 'string' && EQUIPMENT_SLOT_SET.has(entry)) {
      seen.add(entry as EquipmentSlot);
    }
  }
  return seen.size > 0 ? [...seen] : undefined;
}

/** Resolve allowlisted public URL for a `model3d:builtin/<slug>` rigid equipment asset key. */
export function resolveBuiltinEquipmentGlbUrl(assetKey: string): string | null {
  if (typeof assetKey !== 'string') return null;
  const trimmed = assetKey.trim();
  if (!trimmed.startsWith('model3d:builtin/')) return null;
  const slug = trimmed.slice('model3d:builtin/'.length);
  if (!ALLOWED_EQUIPMENT_SLUG_RE.test(slug)) return null;
  if (!ALLOWED_RIGID_EQUIPMENT_SLUGS.has(slug)) return null;
  return `/assets/avatars/equipment/${slug}.glb`;
}

/**
 * Derive active modular skinned wardrobe slots from Inventory v2 `equipment`.
 * Slots present in `hiddenSlots` are suppressed visually (still remain equipped in Inventory).
 */
export function projectInventoryToModularWardrobe(
  inventory: Pick<InventoryState, 'equipment' | 'instances'> | undefined,
  hiddenSlots: readonly EquipmentSlot[] | undefined,
): AvatarModularWardrobeV1 | undefined {
  if (!inventory?.equipment) return undefined;
  const hidden = new Set(hiddenSlots ?? []);
  const out: AvatarModularWardrobeV1 = {};
  let hasAny = false;
  for (const [equipSlot, modularSlot] of Object.entries(WEARABLE_EQUIP_TO_MODULAR_SLOT) as Array<
    [EquipmentSlot, ModularWardrobeSlot]
  >) {
    if (hidden.has(equipSlot)) continue;
    const instanceId = getEquippedSlotInstanceId(inventory.equipment, equipSlot);
    if (!instanceId) continue;
    const defId = ownGet(inventory.instances, instanceId)?.definitionId;
    if (!defId) continue;
    const pieceId = ownGet(MODULAR_PIECE_ID_BY_DEF_ID, defId);
    if (!pieceId) continue;
    out[modularSlot] = pieceId;
    hasAny = true;
  }
  return hasAny ? out : undefined;
}

/**
 * Derive ready rigid socket visuals (weapons, forearm bracer, amulet, satchel, backpack)
 * from Inventory v2 `equipment`, honoring `hiddenSlots`.
 */
export function projectInventoryToRigidVisuals(
  inventory: Pick<InventoryState, 'equipment' | 'instances'> | undefined,
  hiddenSlots: readonly EquipmentSlot[] | undefined,
): readonly AvatarEquipmentVisual[] {
  if (!inventory?.equipment) return [];
  const hidden = new Set(hiddenSlots ?? []);
  const visuals: AvatarEquipmentVisual[] = [];
  for (const [equipSlot, anchor] of Object.entries(RIGID_ANCHOR_BY_SLOT) as Array<
    [EquipmentSlot, SagaTreeHumanoidAnchorId]
  >) {
    if (hidden.has(equipSlot)) continue;
    const instanceId = getEquippedSlotInstanceId(inventory.equipment, equipSlot);
    if (!instanceId) continue;
    const defId = ownGet(inventory.instances, instanceId)?.definitionId;
    if (!defId) continue;
    const slug = ownGet(RIGID_EQUIPMENT_GLB_SLUG_BY_DEF_ID, defId);
    if (!slug) continue;
    const resolvedAnchor = ownGet(RIGID_ANCHOR_BY_SLUG, slug) ?? anchor;
    const baseTransform = ownGet(RIGID_EQUIPMENT_TRANSFORMS, slug) ?? {
      position: [0, 0, 0] as readonly [number, number, number],
      rotationEuler: [0, 0, 0] as readonly [number, number, number],
      scale: [1, 1, 1] as readonly [number, number, number],
    };
    const transform =
      equipSlot === 'offHand' && resolvedAnchor === 'leftHand'
        ? {
            // Exact det=+1 mirror for Master VRM raw hand frames (M_r^-1 * M_x * M_l = diag(-1, 1, 1)):
            // conj by diag(-1,1,1) maps (px,py,pz) -> (-px,py,pz) and Euler XYZ (rx,ry,rz) -> (rx,-ry,-rz).
            position: [-baseTransform.position[0], baseTransform.position[1], baseTransform.position[2]] as const,
            rotationEuler: [
              wrapRad(baseTransform.rotationEuler[0]),
              wrapRad(-baseTransform.rotationEuler[1]),
              wrapRad(-baseTransform.rotationEuler[2]),
            ] as const,
            scale: baseTransform.scale,
          }
        : baseTransform;
    visuals.push({
      instanceId: `${equipSlot}:${instanceId}`,
      definitionId: defId,
      bindingId: `builtin:${slug}`,
      assetKey: `model3d:builtin/${slug}`,
      attachment: 'rigid',
      anchor: resolvedAnchor,
      slots: [equipSlot],
      primarySlot: equipSlot,
      transform,
      hideRegions: [],
      status: 'ready',
      reasonDe: 'Aus Inventar ausgerüstet.',
    });
  }
  return visuals;
}

/**
 * Pure diff helper: whenever a wearable slot changes in `nextInventory.equipment`
 * compared to `prevInventory.equipment`, syncs the matching `creatorStyle.wardrobe` slot
 * (setting newly equipped modular piece IDs or deleting slots that were unequipped).
 */
export function syncWardrobeFromEquipmentDiff(
  prevWardrobe: AvatarModularWardrobeV1 | undefined,
  prevInventory: Pick<InventoryState, 'equipment' | 'instances'>,
  nextInventory: Pick<InventoryState, 'equipment' | 'instances'>,
): { changed: boolean; nextWardrobe: AvatarModularWardrobeV1 | undefined } {
  const prevEq = prevInventory.equipment ?? {};
  const nextEq = nextInventory.equipment ?? {};
  const draft: Partial<Record<ModularWardrobeSlot, string>> = { ...(prevWardrobe ?? {}) };
  let changed = false;

  for (const [equipSlot, modularSlot] of Object.entries(WEARABLE_EQUIP_TO_MODULAR_SLOT) as Array<
    [EquipmentSlot, ModularWardrobeSlot]
  >) {
    const prevInstId = getEquippedSlotInstanceId(prevEq, equipSlot);
    const nextInstId = getEquippedSlotInstanceId(nextEq, equipSlot);
    const prevDefId = prevInstId ? ownGet(prevInventory.instances, prevInstId)?.definitionId : undefined;
    const nextDefId = nextInstId ? ownGet(nextInventory.instances, nextInstId)?.definitionId : undefined;
    if (prevInstId === nextInstId && prevDefId === nextDefId) continue;

    const nextPieceId = nextDefId ? ownGet(MODULAR_PIECE_ID_BY_DEF_ID, nextDefId) : undefined;
    if (nextPieceId) {
      if (draft[modularSlot] !== nextPieceId) {
        draft[modularSlot] = nextPieceId;
        changed = true;
      }
    } else if (draft[modularSlot] !== undefined) {
      delete draft[modularSlot];
      changed = true;
    }
  }

  if (!changed) {
    return { changed: false, nextWardrobe: prevWardrobe };
  }
  return { changed: true, nextWardrobe: normalizeModularWardrobe(draft) };
}

export const INVENTORY_AVATAR_BRIDGE_CONTRACT_VERSION = EQUIPMENT_VISUAL_CONTRACT_VERSION;
