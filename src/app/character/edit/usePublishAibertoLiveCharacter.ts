/**
 * usePublishAibertoLiveCharacter — publishes the open CharacterEditor hero into AIberto's
 * live character bridge with memoized signature deps and owner-scoped cleanup (Issue #1566).
 * Location: src/app/character/edit/usePublishAibertoLiveCharacter.ts
 */
import { useEffect, useMemo, useRef } from 'react';
import { setAibertoLiveCharacter } from '../../ai-assistant';
import type {
  NoviceAttributeKey,
  NoviceCharacterContext,
  NoviceCharacterSkillContext,
} from '../../../domains/ai-providers/aiberto-tiers';
import {
  getCoreItemDefinition,
  listPlacements,
  type InventoryState,
  type ItemDefinitionLookup,
} from '../../../domains/character/inventory-v2';
import type { SagaTreeRaceKey, SagaTreeSkillKey } from '../../../domains/rules/sagatree/character-creation';

const SKILL_KEY_MAP: Readonly<Record<SagaTreeSkillKey, { key: string; attr: NoviceAttributeKey }>> = {
  athletics: { key: 'athletik', attr: 'ST' },
  acrobatics: { key: 'akrobatik', attr: 'GE' },
  sleight: { key: 'fingerfertigkeit', attr: 'GE' },
  stealth: { key: 'heimlichkeit', attr: 'GE' },
  melee: { key: 'nahkampf', attr: 'ST' },
  ranged: { key: 'fernkampf', attr: 'GE' },
  awareness: { key: 'aufmerksamkeit', attr: 'WA' },
  insight: { key: 'menschenkenntnis', attr: 'WA' },
  survival: { key: 'überleben', attr: 'WA' },
  investigation: { key: 'ermitteln', attr: 'VE' },
  knowledge: { key: 'wissen', attr: 'VE' },
  technology: { key: 'technik', attr: 'VE' },
  medicine: { key: 'medizin', attr: 'VE' },
  driving: { key: 'fortbewegungsmittel', attr: 'GE' },
  persuasion: { key: 'überzeugen', attr: 'CH' },
  deception: { key: 'täuschen', attr: 'CH' },
  intimidation: { key: 'einschüchtern', attr: 'CH' },
  performance: { key: 'auftreten', attr: 'CH' },
};

export type PublishAibertoLiveCharacterInput = {
  readonly id: string;
  readonly name: string;
  readonly level: number;
  readonly race: SagaTreeRaceKey | string;
  readonly speciesDisplayName: string;
  readonly archetype?: string;
  readonly archetypeKey?: string;
  readonly essence?: string;
  readonly essenceKey?: string;
  readonly attributes: Readonly<{
    strength: number;
    dexterity: number;
    endurance: number;
    mind: number;
    perception: number;
    charisma: number;
  }>;
  readonly finalSkillRanks: Readonly<Record<SagaTreeSkillKey, number>>;
  readonly specializations: readonly { readonly skill: SagaTreeSkillKey; readonly name: string }[];
  readonly inventoryV2: InventoryState;
  readonly itemCatalogLookup: ItemDefinitionLookup | null;
  readonly inventoryLoad: number;
  readonly carryCapacity: number;
  readonly abilityIds: readonly string[];
  readonly validationIssues: readonly string[];
  readonly unspentAttributePoints: number;
  readonly unspentSkillPoints: number;
  readonly unspentSpeciesTraitPoints: number;
};

function safeQty(value: number): number {
  return Number.isFinite(value) ? Math.max(1, value) : 1;
}

export function usePublishAibertoLiveCharacter(input: PublishAibertoLiveCharacterInput): void {
  const ownerRef = useRef<symbol>(Symbol('aiberto-char-editor'));
  const abilityIds = useMemo(() => input.abilityIds, [input.abilityIds.join(',')]);
  const validationIssues = useMemo(() => input.validationIssues, [input.validationIssues.join('||')]);
  const specializations = useMemo(
    () => input.specializations,
    [input.specializations.map((s) => `${s.skill}:${s.name.trim()}`).sort().join(',')],
  );

  const snapshot = useMemo<NoviceCharacterContext>(() => {
    const specsBySkill = new Map<SagaTreeSkillKey, string[]>();
    for (const s of specializations) {
      const trimmed = s.name.trim();
      if (!trimmed) continue;
      const list = specsBySkill.get(s.skill) ?? [];
      if (list.length < 6 && !list.some((existing) => existing.toLowerCase() === trimmed.toLowerCase())) {
        list.push(trimmed);
        specsBySkill.set(s.skill, list);
      }
    }
    const skills: Record<string, NoviceCharacterSkillContext> = {};
    for (const [enKey, mapped] of Object.entries(SKILL_KEY_MAP) as [
      SagaTreeSkillKey,
      { key: string; attr: NoviceAttributeKey },
    ][]) {
      const rank = input.finalSkillRanks[enKey] ?? 0;
      const skillSpecs = specsBySkill.get(enKey);
      skills[mapped.key] = {
        rank,
        attribute: mapped.attr,
        ...(skillSpecs && skillSpecs.length > 0 ? { specializations: skillSpecs } : {}),
      };
    }

    const resolveDef = (definitionId: string) =>
      input.itemCatalogLookup?.(definitionId) ?? getCoreItemDefinition(definitionId);

    const placements = listPlacements(input.inventoryV2);
    const inventoryItems: { name: string; weight: number; quantity: number }[] = [];
    const equippedArmor: {
      name: string;
      protection: number;
      minimumStrength?: number;
      isShield?: boolean;
    }[] = [];
    const containers: { name: string; load: number; capacity: number }[] = [];

    for (const placement of placements) {
      const instance = input.inventoryV2.instances[placement.instanceId];
      if (!instance) continue;
      const def = resolveDef(instance.definitionId);
      const name = def?.name ?? instance.definitionId;
      const unitLoad = def?.load !== undefined && Number.isFinite(def.load) ? def.load : 0;
      const qty = safeQty(instance.quantity);
      inventoryItems.push({ name, weight: unitLoad, quantity: qty });

      if (placement.location.kind === 'equipment' && def) {
        const isShield = def.type === 'shield' || def.kindKey === 'shield';
        const protection = def.protection ?? 0;
        const minStr = def.requirements?.minimumStrength;
        if (isShield || protection > 0) {
          equippedArmor.push({
            name,
            protection,
            ...(minStr !== undefined ? { minimumStrength: minStr } : {}),
            ...(isShield ? { isShield: true } : {}),
          });
        }
      }

      if (def?.containerCapacity && def.containerCapacity > 0) {
        const childIds = input.inventoryV2.containers[instance.instanceId] ?? [];
        const innerLoad = childIds.reduce((sum, childId) => {
          const child = input.inventoryV2.instances[childId];
          if (!child) return sum;
          const childDef = resolveDef(child.definitionId);
          const childLoad = childDef?.load !== undefined && Number.isFinite(childDef.load) ? childDef.load : 0;
          return sum + childLoad * safeQty(child.quantity);
        }, 0);
        containers.push({
          name,
          load: Math.round(innerLoad * 10) / 10,
          capacity: def.containerCapacity,
        });
      }
    }

    return {
      id: input.id,
      name: input.name,
      level: input.level,
      isExample: false,
      archetype: input.archetype,
      archetypeKey: input.archetypeKey,
      essence: input.essence,
      essenceKey: input.essenceKey,
      speciesDisplayName: input.speciesDisplayName,
      attributes: {
        ST: input.attributes.strength,
        GE: input.attributes.dexterity,
        AU: input.attributes.endurance,
        VE: input.attributes.mind,
        WA: input.attributes.perception,
        CH: input.attributes.charisma,
      },
      skills,
      inventoryItems,
      equippedArmor,
      containers,
      totalLoad: Number.isFinite(input.inventoryLoad) ? input.inventoryLoad : 0,
      maxCarryWeight: Number.isFinite(input.carryCapacity) ? input.carryCapacity : 5,
      abilityIds,
      validationIssues,
      unspentAttributePoints: input.unspentAttributePoints,
      unspentSkillPoints: input.unspentSkillPoints,
      unspentSpeciesTraitPoints: input.unspentSpeciesTraitPoints,
    };
  }, [
    abilityIds,
    input.archetype,
    input.archetypeKey,
    input.attributes,
    input.carryCapacity,
    input.essence,
    input.essenceKey,
    input.finalSkillRanks,
    input.id,
    input.inventoryLoad,
    input.inventoryV2,
    input.itemCatalogLookup,
    input.level,
    input.name,
    input.speciesDisplayName,
    input.unspentAttributePoints,
    input.unspentSkillPoints,
    input.unspentSpeciesTraitPoints,
    specializations,
    validationIssues,
  ]);

  useEffect(() => {
    setAibertoLiveCharacter(snapshot, ownerRef.current);
  }, [snapshot]);

  useEffect(() => {
    const owner = ownerRef.current;
    return () => setAibertoLiveCharacter(null, owner);
  }, []);
}
