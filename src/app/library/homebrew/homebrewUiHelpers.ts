/**
 * Shared UI helpers, balance math, and blank entry factory for Homebrew editor (HB-03).
 * Location: src/app/library/homebrew/homebrewUiHelpers.ts
 */
import {
  estimateDiceAverage,
  type HomebrewEntry,
  type HomebrewEntryKind,
  type HomebrewSupportTier,
} from '../../../domains/homebrew';
import { SAGATREE_CORE_RULESET } from '../../../domains/rules/kernel';
import { hasAbilityIcon } from '../../../shared/ui/icons/AbilityIcon';

export function resolveHomebrewAbilityIconId(
  entry: Pick<HomebrewEntry, 'id' | 'icon' | 'origin'>,
): string {
  const sourceEntryId = entry.origin.sourceEntryId?.trim() ?? '';
  const icon = entry.icon.trim();
  const id = entry.id.trim();
  if (sourceEntryId && hasAbilityIcon(sourceEntryId)) return sourceEntryId;
  if (hasAbilityIcon(icon)) return icon;
  if (hasAbilityIcon(id)) return id;
  if (entry.origin.kind === 'core_catalog' || entry.origin.kind === 'template_copy') {
    return sourceEntryId || icon || id || 'fallback';
  }
  return icon || id || 'fallback';
}

export type HomebrewCanonicalSourceKey =
  | 'fighter'
  | 'thinker'
  | 'healer'
  | 'rebel'
  | 'diplomat'
  | 'physical'
  | 'mental'
  | 'spiritual'
  | 'technological'
  | 'bound'
  | 'item'
  | 'custom';

const SOURCE_KEY_MAP: Readonly<Record<string, HomebrewCanonicalSourceKey>> = Object.freeze({
  kämpfer: 'fighter',
  fighter: 'fighter',
  denker: 'thinker',
  thinker: 'thinker',
  heiler: 'healer',
  healer: 'healer',
  rebell: 'rebel',
  rebel: 'rebel',
  diplomat: 'diplomat',
  körperlich: 'physical',
  physical: 'physical',
  mental: 'mental',
  spirituell: 'spiritual',
  spiritual: 'spiritual',
  technologisch: 'technological',
  technological: 'technological',
  gebunden: 'bound',
  bound: 'bound',
  item: 'item',
  gegenstand: 'item',
  custom: 'custom',
});

export function normalizeHomebrewSourceKey(source: string): HomebrewCanonicalSourceKey {
  const normalized = source.trim().toLowerCase();
  return SOURCE_KEY_MAP[normalized] ?? 'custom';
}

export function getEntryEffectPreviewText(entry: HomebrewEntry): string {
  const narrative = entry.narrativeText.trim();
  if (narrative) return narrative;
  return entry.effects
    .map((fx) => fx.summary.trim())
    .filter(Boolean)
    .join(' · ');
}

export const RANK_ROMAN: Readonly<Record<number, string>> = Object.freeze({
  1: 'I',
  2: 'II',
  3: 'III',
  4: 'IV',
  5: 'V',
});

export const RANK_MIN_LEVELS: Readonly<Record<number, number>> = Object.freeze({
  1: 1,
  2: 5,
  3: 9,
  4: 13,
  5: 17,
});

export const RANK_CANONICAL_NAMES_DE: Readonly<Record<number, string>> = Object.freeze({
  1: 'Novize',
  2: 'Spezialist',
  3: 'Experte',
  4: 'Meister',
  5: 'Legende',
});

const FALLBACK_RANK_DAMAGE_GUIDANCE: Readonly<Record<number, number>> = Object.freeze({
  1: 5.5,
  2: 9,
  3: 13.5,
  4: 18,
  5: 22.5,
});

export type HomebrewBalanceStatus = 'ok' | 'warning' | 'outlier';

export interface HomebrewBalanceMetrics {
  readonly formula: string;
  readonly expected: number;
  readonly guidance: number;
  readonly delta: number;
  readonly ratio: number;
  readonly status: HomebrewBalanceStatus;
}

export function getRankRoman(rank: number): string {
  return RANK_ROMAN[rank] ?? String(rank);
}

export function getCoreRankDamageGuidance(rank: number): number {
  const fromKernel = SAGATREE_CORE_RULESET.contentExtension?.rankDamageGuidance[rank];
  return typeof fromKernel === 'number' && Number.isFinite(fromKernel)
    ? fromKernel
    : (FALLBACK_RANK_DAMAGE_GUIDANCE[rank] ?? 5.5);
}

export function computeEntryBalanceMetrics(entry: HomebrewEntry): HomebrewBalanceMetrics | null {
  let primaryFormula: string | null = null;
  let maxExpected: number | null = null;

  for (const effect of entry.effects) {
    if (effect.type !== 'damage') continue;
    const avg = estimateDiceAverage(effect.formula);
    if (avg === null) continue;
    if (maxExpected === null || avg > maxExpected) {
      maxExpected = avg;
      primaryFormula = effect.formula;
    }
  }

  if (primaryFormula === null || maxExpected === null) return null;

  const guidance = getCoreRankDamageGuidance(entry.rank);
  const delta = Math.round((maxExpected - guidance) * 10) / 10;
  const ratio = guidance > 0 ? maxExpected / guidance : 1;
  const status: HomebrewBalanceStatus =
    maxExpected <= guidance ? 'ok' : maxExpected <= guidance * 1.5 ? 'warning' : 'outlier';

  return {
    formula: primaryFormula,
    expected: maxExpected,
    guidance,
    delta,
    ratio,
    status,
  };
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

export function supportDotClass(support: HomebrewSupportTier): string {
  switch (support) {
    case 'auto':
      return 'bg-primary';
    case 'gm_decision':
      return 'bg-accent';
    case 'unsupported':
      return 'bg-destructive';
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
