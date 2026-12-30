/**
 * Shared UI helpers and blank entry factory for Homebrew editor (HB-03).
 * Location: src/app/library/homebrew/homebrewUiHelpers.ts
 */
import type {
  HomebrewEntry,
  HomebrewEntryKind,
  HomebrewSupportTier,
} from '../../../domains/homebrew';
import { hasAbilityIcon } from '../../../shared/ui/icons/AbilityIcon';

export function resolveHomebrewAbilityIconId(
  entry: Pick<HomebrewEntry, 'id' | 'icon' | 'origin'>,
): string {
  if (hasAbilityIcon(entry.icon)) return entry.icon;
  if (hasAbilityIcon(entry.id)) return entry.id;
  if (entry.origin.kind === 'core_catalog' || entry.origin.kind === 'template_copy') {
    if (entry.origin.sourceEntryId && hasAbilityIcon(entry.origin.sourceEntryId)) {
      return entry.origin.sourceEntryId;
    }
    return entry.origin.sourceEntryId || entry.icon;
  }
  return entry.icon;
}

export function supportBadgeClasses(support: HomebrewSupportTier): string {
  switch (support) {
    case 'auto':
      return 'border-primary/40 bg-primary/15 text-[#085A68] dark:text-[#5CD0E3]';
    case 'gm_decision':
      return 'border-accent/50 bg-accent/15 text-[#7F5109] dark:text-[#EBB95E]';
    case 'unsupported':
      return 'border-destructive/50 bg-destructive/15 text-[#9E2A23] dark:text-[#F28480]';
  }
}

export function createEntryId(prefix = 'hb'): string {
  const rand =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().slice(0, 8)
      : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
  return `${prefix}-${rand}`;
}

export function createBlankEntry(kind: HomebrewEntryKind = 'ability'): HomebrewEntry {
  const id = createEntryId(kind === 'specialization' ? 'spec' : kind === 'item_rule' ? 'item' : 'ab');
  const isPassive = kind === 'specialization';
  return {
    id,
    kind,
    name: kind === 'specialization' ? 'Neue Spezialisierung' : kind === 'item_rule' ? 'Neue Gegenstandsregel' : 'Neue Fähigkeit',
    icon: kind === 'item_rule' ? 'moon' : kind === 'specialization' ? 'compass' : 'sparkle',
    source: kind === 'item_rule' ? 'item' : 'custom',
    sourceType: kind === 'item_rule' ? 'item' : 'custom',
    rank: 1,
    rankName: 'Novize',
    minimumLevel: 1,
    minimumLowerSourceAbilities: 0,
    readOnlyBuiltin: false,
    origin: { kind: 'original' },
    narrativeText: '',
    failureText: 'Kein Effekt; Einsatz zählt als verbraucht.',
    scalingText: '',
    requirements: [],
    tags: [kind],
    references: [],
    trigger: {
      phase: isPassive ? 'passive' : 'own_turn',
      description: isPassive ? 'Passiv bei passender Situation.' : 'Eigener Zug, in Reichweite.',
    },
    cost: {
      actionType: isPassive ? 'passive' : 'main',
      limitLabel: isPassive ? 'Situativ (+2)' : '1× pro Szene',
      maxUsesPerScene: isPassive ? null : 1,
      signature: !isPassive,
      consumeOnFailure: !isPassive,
      maintained: false,
    },
    target: {
      group: isPassive ? 'self_or_trigger' : 'hostile_or_object',
      count: 1,
      rangeLabel: isPassive ? 'Selbst' : '6 m',
      rangeMeters: isPassive ? 0 : 6,
    },
    check: isPassive
      ? {
          kind: 'skill',
          attribute: 'Wahrnehmung',
          skill: 'survival',
          resistance: 'target_number',
          targetNumber: 15,
          perTarget: false,
          specializationAllowed: true,
          description: 'W20 + Fertigkeit + Attribut + EB (+2 situativ)',
        }
      : {
          kind: 'power',
          attribute: 'Wahrnehmung',
          resistance: 'mind',
          perTarget: true,
          specializationAllowed: false,
          description: 'W20 + Wahrnehmung + globaler EB gegen Geistwiderstand',
        },
    effects: isPassive
      ? [
          {
            id: `${id}-fx-1`,
            type: 'modify_probe',
            support: 'gm_decision',
            bonus: 2,
            situational: true,
            skillKey: 'survival',
            conditionLabel: 'Situative Bedingung',
            summary: '+2 situativ (Spielleitung bestätigt)',
          },
        ]
      : [
          {
            id: `${id}-fx-1`,
            type: 'damage',
            support: 'auto',
            formula: '1d6+2',
            damageType: 'spiritual',
            mode: 'replacement',
            doubleDiceOnlyOnCrit: true,
            summary: '1d6+2 spiritueller Schaden',
          },
        ],
    duration: isPassive ? { kind: 'passive', label: 'Passiv' } : { kind: 'instant', label: 'sofort' },
    gates: {
      magicMin: 0,
      technologyMin: 0,
      requiresBinding: false,
      extraordinaryBiology: false,
      fictionApproval: false,
    },
    variants: [],
    support: isPassive ? 'gm_decision' : 'auto',
    ...(isPassive ? { skillKey: 'survival', specializationCondition: 'Situative Bedingung' } : {}),
  };
}
