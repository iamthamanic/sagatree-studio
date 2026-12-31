/**
 * Helper adapters for HomebrewLibraryBrowser (Geisterjäger dedup, skilltree mapping, fixed core adapter).
 * Location: src/app/library/homebrew/homebrewCatalogHelpers.ts
 */
import {
  GEISTERJAEGER_IDS,
  SAGATREE_CORE_CATALOG_V01,
  type HomebrewEntry,
  type HomebrewPackRecord,
} from '../../../domains/homebrew';
import { getCoreAbilityAppearance } from '../../../domains/rules/sagatree/abilities/appearance-descriptions';
import { normalizeAbilityArchetypeKey } from '../../../domains/rules/sagatree/abilities/guided-profiles';
import type { SkillTreeFixedCoreMeta, SkillTreeNodeData } from './AbilitySkillTree';
import { getEntryEffectPreviewText } from './homebrewUiHelpers';

export function findExistingGeisterjaegerPack(
  packs: readonly HomebrewPackRecord[],
): HomebrewPackRecord | undefined {
  return packs.find((pack) => {
    const normalizedName = pack.name.trim().toLowerCase();
    if (normalizedName === 'geisterjäger' || normalizedName === 'spirit hunter') return true;
    const hasWolfsbiss = pack.entries.some((entry) => entry.id === GEISTERJAEGER_IDS.wolfsbiss);
    return hasWolfsbiss && pack.manifest.origin.sourceId === 's-animal';
  });
}

export function fixedCoreToHomebrewEntry(core: {
  readonly id: string;
  readonly source: string;
  readonly name: string;
  readonly effect: string;
  readonly rank: number;
}): HomebrewEntry {
  return {
    id: core.id,
    kind: 'ability',
    name: core.name,
    icon: core.id,
    source: core.source,
    sourceType: 'core_fixed',
    rank: core.rank,
    rankName: 'Novize',
    minimumLevel: 1,
    minimumLowerSourceAbilities: 0,
    fixedCore: true,
    readOnlyBuiltin: true,
    origin: {
      kind: 'core_catalog',
      sourceEntryId: core.id,
      sourceName: core.name,
      catalogSourceVersion: SAGATREE_CORE_CATALOG_V01.schemaVersion,
      catalogSourceSha: SAGATREE_CORE_CATALOG_V01.sourceCommitSha,
    },
    narrativeText: core.effect,
    failureText: '',
    scalingText: '',
    requirements: [],
    tags: [core.source, 'core_fixed'],
    references: [],
    trigger: { phase: 'own_turn', description: '' },
    cost: {
      actionType: 'main',
      limitLabel: 'Kernfähigkeit (fest)',
      maxUsesPerScene: null,
      signature: false,
      consumeOnFailure: false,
      maintained: false,
    },
    target: { group: 'self_or_trigger', count: 1, rangeLabel: '—', rangeMeters: null },
    check: { kind: 'none', perTarget: false, specializationAllowed: false, description: '' },
    effects: [],
    duration: { kind: 'instant', label: 'sofort' },
    gates: {
      magicMin: 0,
      technologyMin: 0,
      requiresBinding: false,
      extraordinaryBiology: false,
      fictionApproval: false,
    },
    variants: [],
    support: 'auto',
  };
}

export function buildHomebrewSkillTreeItems(
  entries: readonly HomebrewEntry[],
  locale: 'de' | 'en',
  t: (key: string) => string,
): readonly SkillTreeNodeData[] {
  return entries.map((entry) => {
    const rank = Math.min(5, Math.max(1, entry.rank)) as 1 | 2 | 3 | 4 | 5;
    const sourceType =
      entry.sourceType === 'essence'
        ? 'essence'
        : entry.sourceType === 'archetype'
          ? 'archetype'
          : 'custom';
    const appearance =
      entry.visualDescription?.trim() ||
      getCoreAbilityAppearance(entry.id, locale) ||
      getEntryEffectPreviewText(entry);
    const damageFx = entry.effects.find((fx) => fx.type === 'damage');
    const healFx = entry.effects.find((fx) => fx.type === 'heal');
    const effectShort = damageFx
      ? damageFx.formula
      : healFx
        ? healFx.formula
        : entry.effects[0]?.summary;
    return {
      id: entry.id,
      name: entry.name,
      source: entry.source,
      sourceType,
      rank,
      minimumLevel: entry.minimumLevel,
      minimumLowerSourceAbilities: entry.minimumLowerSourceAbilities,
      signature: entry.cost.signature,
      actionType: entry.cost.actionType,
      limitLabel: entry.cost.limitLabel,
      checkShort:
        entry.check.kind === 'none'
          ? undefined
          : entry.check.resistance
            ? t(`homebrew.resistanceShort.${entry.check.resistance}`)
            : t(`homebrew.checkShort.${entry.check.kind}`),
      effectShort,
      appearanceLine: appearance,
    };
  });
}

export function buildFixedCoreByArchetype(): Readonly<Record<string, SkillTreeFixedCoreMeta>> {
  const out: Record<string, SkillTreeFixedCoreMeta> = {};
  for (const core of SAGATREE_CORE_CATALOG_V01.fixedCoreAbilities) {
    const key = normalizeAbilityArchetypeKey(core.source);
    if (key) {
      out[key] = {
        id: core.id,
        name: core.name,
        source: core.source,
        effect: core.effect,
      };
    }
  }
  return out;
}
