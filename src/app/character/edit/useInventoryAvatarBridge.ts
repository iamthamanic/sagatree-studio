/**
 * useInventoryAvatarBridge — Keeps 13-slot Inventory v2 `equipment` in sync with
 * the 3D avatar's modular wardrobe, rigid socket visuals, and Look-tab eye toggles (CC-11 S3 / #1518).
 * Location: src/app/character/edit/useInventoryAvatarBridge.ts
 */
import { useCallback, useEffect, useMemo, useRef, type Dispatch, type SetStateAction } from 'react';
import type { CharacterAvatarDto } from '../../../domains/character';
import {
  normalizeModularWardrobe,
  projectInventoryToModularWardrobe,
  projectInventoryToRigidVisuals,
  syncWardrobeFromEquipmentDiff,
  type AvatarCreatorStyleV1,
  type AvatarEquipmentVisual,
  type AvatarModularWardrobeV1,
  type ModularWardrobeSlot,
} from '../../../domains/character/avatar';
import {
  MODULAR_PIECE_ID_BY_DEF_ID,
  getCoreItemDefinition,
  lookupWithHeroModularCatalog,
  type EquipmentSlot,
  type InventoryState,
  type ItemDefinitionLookup,
} from '../../../domains/character/inventory-v2';
import { resolveInventoryArmorOutfitId } from '../../../infrastructure/character/avatar/trait-asset-allowlist';
import { loadCharacterItemCatalog } from '../../../infrastructure/inventory/item-catalog-service';

export { syncWardrobeFromEquipmentDiff };

const WEARABLE_SLOT_MAP: ReadonlyArray<readonly [EquipmentSlot, ModularWardrobeSlot]> = [
  ['torsoInner', 'top'],
  ['torsoOuter', 'outerwear'],
  ['hands', 'gloves'],
  ['belt', 'belt'],
  ['legs', 'bottom'],
  ['feet', 'boots'],
];

const coreAndHeroLookup = lookupWithHeroModularCatalog(getCoreItemDefinition);

export interface UseInventoryAvatarBridgeArgs {
  editorUserId: string;
  savedCharacterId: string | null;
  inventoryV2: InventoryState;
  currentAvatar: CharacterAvatarDto;
  creatorStyle: AvatarCreatorStyleV1;
  itemCatalogLookup: ItemDefinitionLookup | null;
  setItemCatalogLookup: Dispatch<SetStateAction<ItemDefinitionLookup | null>>;
  handleInventoryChange: (next: InventoryState) => void;
  handleCreatorStyleChange: (updater: (prev: AvatarCreatorStyleV1) => AvatarCreatorStyleV1) => void;
  onClearLegacyClothing?: () => void;
}

export interface InventoryAvatarBridgeResult {
  hiddenEquipmentSlots: readonly EquipmentSlot[] | undefined;
  inventoryControlledWardrobeSlots: readonly ModularWardrobeSlot[];
  unmaskedWardrobe: AvatarModularWardrobeV1 | undefined;
  equippedArmorOutfitId: string | null;
  rigidEquipmentVisuals: readonly AvatarEquipmentVisual[];
  stageAvatar: CharacterAvatarDto;
  toggleHiddenEquipmentSlot: (slot: EquipmentSlot) => void;
  handleInventoryChangeSynced: (next: InventoryState) => void;
}

export function useInventoryAvatarBridge({
  editorUserId,
  savedCharacterId,
  inventoryV2,
  currentAvatar,
  creatorStyle,
  itemCatalogLookup,
  setItemCatalogLookup,
  handleInventoryChange,
  handleCreatorStyleChange,
  onClearLegacyClothing,
}: UseInventoryAvatarBridgeArgs): InventoryAvatarBridgeResult {
  const attemptedCatalogKeyRef = useRef<string | null>(null);
  const prevScopeRef = useRef<{ userId: string; charId: string | null }>({ userId: '', charId: null });

  useEffect(() => {
    const prev = prevScopeRef.current;
    const isInitialDraftSave = prev.userId === editorUserId && prev.charId === null && savedCharacterId !== null;
    prevScopeRef.current = { userId: editorUserId, charId: savedCharacterId };
    if (isInitialDraftSave) return;
    if (prev.userId !== editorUserId || prev.charId !== savedCharacterId) {
      attemptedCatalogKeyRef.current = null;
    }
  }, [editorUserId, savedCharacterId]);

  const equippedBodyDefId = useMemo(() => {
    const bodyInstanceId =
      inventoryV2?.equipment?.torsoOuter ??
      (inventoryV2?.equipment as Record<string, string | undefined>)?.body;
    return bodyInstanceId ? inventoryV2.instances?.[bodyInstanceId]?.definitionId : undefined;
  }, [inventoryV2]);

  useEffect(() => {
    if (!editorUserId || !equippedBodyDefId) return;
    if (coreAndHeroLookup(equippedBodyDefId) || itemCatalogLookup?.(equippedBodyDefId)) return;
    const fetchKey = `${editorUserId}:${savedCharacterId ?? ''}:${equippedBodyDefId}`;
    if (attemptedCatalogKeyRef.current === fetchKey) return;
    attemptedCatalogKeyRef.current = fetchKey;
    let cancelled = false;
    let settled = false;
    void loadCharacterItemCatalog(savedCharacterId, editorUserId)
      .then((next) => {
        settled = true;
        if (!cancelled) setItemCatalogLookup(() => next.lookup);
      })
      .catch(() => {
        settled = true;
      });
    return () => {
      cancelled = true;
      if (!settled && attemptedCatalogKeyRef.current === fetchKey) {
        attemptedCatalogKeyRef.current = null;
      }
    };
  }, [editorUserId, savedCharacterId, equippedBodyDefId, itemCatalogLookup, setItemCatalogLookup]);

  const hiddenEquipmentSlots = creatorStyle.hiddenEquipmentSlots;

  const equippedArmorOutfitId = useMemo(() => {
    if (hiddenEquipmentSlots?.includes('torsoOuter')) return null;
    const bodyInstanceId =
      inventoryV2?.equipment?.torsoOuter ??
      (inventoryV2?.equipment as Record<string, string | undefined>)?.body;
    const inst = bodyInstanceId ? inventoryV2?.instances?.[bodyInstanceId] : undefined;
    if (!inst) return null;
    if (Object.prototype.hasOwnProperty.call(MODULAR_PIECE_ID_BY_DEF_ID, inst.definitionId)) {
      return null;
    }
    const def = itemCatalogLookup?.(inst.definitionId) ?? coreAndHeroLookup(inst.definitionId);
    return resolveInventoryArmorOutfitId({ id: inst.definitionId, name: def?.name, category: def?.type });
  }, [hiddenEquipmentSlots, inventoryV2, itemCatalogLookup]);

  const inventoryModularWardrobeUnmasked = useMemo(
    () => projectInventoryToModularWardrobe(inventoryV2, undefined),
    [inventoryV2],
  );

  const inventoryControlledWardrobeSlots = useMemo<readonly ModularWardrobeSlot[]>(() => {
    if (!inventoryModularWardrobeUnmasked) return [];
    const out: ModularWardrobeSlot[] = [];
    for (const [, modularSlot] of WEARABLE_SLOT_MAP) {
      if (inventoryModularWardrobeUnmasked[modularSlot]) out.push(modularSlot);
    }
    return out;
  }, [inventoryModularWardrobeUnmasked]);

  const unmaskedWardrobe = useMemo(
    () =>
      normalizeModularWardrobe({
        ...(creatorStyle.wardrobe ?? {}),
        ...(inventoryModularWardrobeUnmasked ?? {}),
      }),
    [creatorStyle.wardrobe, inventoryModularWardrobeUnmasked],
  );

  const inventoryModularWardrobe = useMemo(
    () => projectInventoryToModularWardrobe(inventoryV2, hiddenEquipmentSlots),
    [hiddenEquipmentSlots, inventoryV2],
  );

  const rigidEquipmentVisuals = useMemo(
    () => projectInventoryToRigidVisuals(inventoryV2, hiddenEquipmentSlots),
    [hiddenEquipmentSlots, inventoryV2],
  );

  const stageAvatar = useMemo(() => {
    const hasExplicitLegacyOutfit = Boolean(
      currentAvatar.traits?.clothing && currentAvatar.traits.clothing !== 'none',
    );
    const mergedWardrobe = hasExplicitLegacyOutfit
      ? undefined
      : normalizeModularWardrobe({
          ...(creatorStyle.wardrobe ?? {}),
          ...(inventoryModularWardrobe ?? {}),
        });
    const hidden = new Set(hiddenEquipmentSlots ?? []);
    if (mergedWardrobe) {
      for (const [equipSlot, modularSlot] of WEARABLE_SLOT_MAP) {
        if (hidden.has(equipSlot)) delete mergedWardrobe[modularSlot];
      }
    }
    const nextStyle: AvatarCreatorStyleV1 = { ...creatorStyle };
    if (mergedWardrobe) {
      nextStyle.wardrobe = mergedWardrobe;
    } else {
      delete (nextStyle as { wardrobe?: AvatarModularWardrobeV1 }).wardrobe;
    }
    return { ...currentAvatar, creator_style: nextStyle };
  }, [creatorStyle, currentAvatar, hiddenEquipmentSlots, inventoryModularWardrobe]);

  const toggleHiddenEquipmentSlot = useCallback(
    (slot: EquipmentSlot) => {
      handleCreatorStyleChange((prev) => {
        const next = new Set<EquipmentSlot>(prev.hiddenEquipmentSlots ?? []);
        if (next.has(slot)) next.delete(slot);
        else next.add(slot);
        const { hiddenEquipmentSlots: _, ...rest } = prev;
        return next.size > 0 ? { ...rest, hiddenEquipmentSlots: [...next] } : rest;
      });
    },
    [handleCreatorStyleChange],
  );

  const latestInventoryRef = useRef(inventoryV2);
  const latestWardrobeRef = useRef(creatorStyle.wardrobe);
  useEffect(() => {
    latestInventoryRef.current = inventoryV2;
  }, [inventoryV2]);
  useEffect(() => {
    latestWardrobeRef.current = creatorStyle.wardrobe;
  }, [creatorStyle.wardrobe]);

  const handleInventoryChangeSynced = useCallback(
    (next: InventoryState) => {
      const prevInv = latestInventoryRef.current;
      latestInventoryRef.current = next;
      const syncCheck = syncWardrobeFromEquipmentDiff(latestWardrobeRef.current, prevInv, next);
      handleInventoryChange(next);
      handleCreatorStyleChange((prev) => {
        const diff = syncWardrobeFromEquipmentDiff(prev.wardrobe, prevInv, next);
        if (!diff.changed) return prev;
        const { wardrobe: _, ...rest } = prev;
        return diff.nextWardrobe ? { ...rest, wardrobe: diff.nextWardrobe } : rest;
      });
      if (syncCheck.changed) onClearLegacyClothing?.();
    },
    [handleCreatorStyleChange, handleInventoryChange, onClearLegacyClothing],
  );

  return {
    hiddenEquipmentSlots,
    inventoryControlledWardrobeSlots,
    unmaskedWardrobe,
    equippedArmorOutfitId,
    rigidEquipmentVisuals,
    stageAvatar,
    toggleHiddenEquipmentSlot,
    handleInventoryChangeSynced,
  };
}
