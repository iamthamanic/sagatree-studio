/**
 * useCharacterAbilityBuild — Owns SagaTree v0.1 ability catalog selection state for CharacterEditor.
 * Location: src/app/character/edit/useCharacterAbilityBuild.ts
 */
import { useMemo, useState } from 'react';
import type { AbilityDto, SagaTreeProfileDto } from '../../../domains/character';
import type {
  SagaTreeArchetypeKey,
  SagaTreeEssenceKey,
} from '../../../domains/rules/sagatree/character-creation';
import {
  SAGATREE_ABILITY_CATALOG_VERSION,
  applyRecommendedDevelopmentPath,
  materializeSagaTreeAbilityDtos,
  normalizeSagaTreeAbilityBuild,
  type SagaTreeAbilityChoicesByLevel,
  type SagaTreeAbilityLevelSlot,
  type SagaTreeAbilitySettingKey,
} from '../../../domains/rules/sagatree/abilities';

export function useCharacterAbilityBuild({
  archetype,
  essence,
  level,
  onDirty,
}: {
  archetype?: SagaTreeArchetypeKey;
  essence?: SagaTreeEssenceKey;
  level: number;
  onDirty: () => void;
}) {
  const [abilitySetting, setAbilitySettingState] = useState<SagaTreeAbilitySettingKey>('fantasy');
  const [level1EssenceAbilityId, setLevel1EssenceAbilityIdState] = useState<string | undefined>(
    undefined,
  );
  const [abilityChoicesByLevel, setAbilityChoicesByLevel] =
    useState<SagaTreeAbilityChoicesByLevel>({});

  const setAbilitySetting = (next: SagaTreeAbilitySettingKey) => {
    setAbilitySettingState(next);
    onDirty();
  };

  const setLevel1EssenceAbilityId = (id: string | undefined) => {
    setLevel1EssenceAbilityIdState(id);
    onDirty();
  };

  const setAbilityChoice = (slot: SagaTreeAbilityLevelSlot, id: string | undefined) => {
    setAbilityChoicesByLevel((prev) => {
      const next = { ...prev };
      if (!id) delete next[slot];
      else next[slot] = id;
      return next;
    });
    onDirty();
  };

  const resetForArchetypeOrEssence = () => {
    setLevel1EssenceAbilityIdState(undefined);
    setAbilityChoicesByLevel({});
  };

  const applyRecommendedPath = () => {
    const applied = applyRecommendedDevelopmentPath({
      archetype,
      essence,
      setting: abilitySetting,
      level,
    });
    if (!applied) return;
    setLevel1EssenceAbilityIdState(applied.level1EssenceAbilityId);
    setAbilityChoicesByLevel(applied.abilityChoicesByLevel);
    onDirty();
  };

  const hydrateFromProfile = (profile: SagaTreeProfileDto) => {
    const normalized = normalizeSagaTreeAbilityBuild(profile);
    setAbilitySettingState(normalized.abilitySetting ?? 'fantasy');
    setLevel1EssenceAbilityIdState(normalized.level1EssenceAbilityId);
    setAbilityChoicesByLevel(normalized.abilityChoicesByLevel ?? {});
  };

  const abilities = useMemo<AbilityDto[]>(
    () =>
      materializeSagaTreeAbilityDtos({
        archetype,
        essence,
        level,
        setting: abilitySetting,
        level1EssenceAbilityId,
        abilityChoicesByLevel,
      }),
    [abilityChoicesByLevel, abilitySetting, archetype, essence, level, level1EssenceAbilityId],
  );

  const profileFields = useMemo(() => {
    const visibleChoices: SagaTreeAbilityChoicesByLevel = {};
    for (const [key, val] of Object.entries(abilityChoicesByLevel)) {
      const slotNum = Number(key);
      if (val && Number.isFinite(slotNum) && slotNum <= level) {
        visibleChoices[slotNum as SagaTreeAbilityLevelSlot] = val;
      }
    }
    const hasChoices = Object.keys(visibleChoices).length > 0;
    const hasSelections = Boolean(level1EssenceAbilityId) || hasChoices;
    if (!hasSelections && abilitySetting === 'fantasy') return {};
    return {
      ...(hasSelections ? { abilityCatalogVersion: SAGATREE_ABILITY_CATALOG_VERSION } : {}),
      abilitySetting,
      ...(level1EssenceAbilityId ? { level1EssenceAbilityId } : {}),
      ...(hasChoices ? { abilityChoicesByLevel: visibleChoices } : {}),
    };
  }, [abilityChoicesByLevel, abilitySetting, level, level1EssenceAbilityId]);

  return {
    abilitySetting,
    level1EssenceAbilityId,
    abilityChoicesByLevel,
    setAbilitySetting,
    setLevel1EssenceAbilityId,
    setAbilityChoice,
    resetForArchetypeOrEssence,
    applyRecommendedPath,
    hydrateFromProfile,
    abilities,
    profileFields,
  };
}
