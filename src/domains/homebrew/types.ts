/**
 * Homebrew pure domain types — declarative ruleset content packages (HB-01).
 * Location: src/domains/homebrew/types.ts
 *
 * Pure TypeScript (erasable syntax, zero React/HTTP/Node imports).
 * Shared identically by Node Host (--experimental-strip-types) and Vite Frontend.
 */
import type { RulesetKey } from '../rules/kernel/types.ts';

export const HOMEBREW_PACK_SCHEMA_VERSION = '1.0.0' as const;
export const HOMEBREW_MAX_ENTRIES = 500;
export const HOMEBREW_MAX_EFFECTS_PER_ENTRY = 20;
export const HOMEBREW_MAX_PAYLOAD_BYTES = 512 * 1024;
export const HOMEBREW_MAX_DEPENDENCIES = 32;

export type HomebrewSupportTier = 'auto' | 'gm_decision' | 'unsupported';

export type HomebrewEntryKind =
  | 'ability'
  | 'specialization'
  | 'item_rule'
  | 'condition'
  | 'resource'
  | 'house_rule';

export type HomebrewSourceType =
  | 'archetype'
  | 'essence'
  | 'core_fixed'
  | 'item'
  | 'custom';

export type HomebrewActionType =
  | 'main'
  | 'move'
  | 'interaction'
  | 'reaction'
  | 'passive'
  | 'exploration';

export type HomebrewTargetGroup =
  | 'hostile_or_object'
  | 'self_or_trigger'
  | 'declared_plausible_target'
  | 'willing'
  | 'ally';

export type HomebrewResistanceKey =
  | 'defense'
  | 'body'
  | 'reflex'
  | 'mind'
  | 'maneuver'
  | 'target_number';

export type HomebrewDamageType =
  | 'kinetic'
  | 'electrical'
  | 'mental'
  | 'spiritual'
  | 'custom';

export interface HomebrewDependencyRef {
  readonly packId: string;
  readonly version: string;
  readonly optional?: boolean;
}

export interface HomebrewPackOrigin {
  readonly kind: 'original' | 'core_catalog_import' | 'template_copy' | 'pack_clone';
  readonly sourceId?: string;
  readonly sourceName?: string;
  readonly sourceRepo?: string;
  readonly sourcePath?: string;
  readonly sourceCommitSha?: string;
  readonly sourceBlobSha?: string;
  readonly catalogVersion?: string;
}

export interface HomebrewPackManifest {
  readonly packId: string;
  readonly publicId: string;
  readonly schemaVersion: typeof HOMEBREW_PACK_SCHEMA_VERSION;
  readonly contentVersion: number;
  readonly rulesetKey: RulesetKey;
  readonly rulesetVersionRange: string;
  readonly name: string;
  readonly description: string;
  readonly author: string;
  readonly license: string;
  readonly attribution: string;
  readonly origin: HomebrewPackOrigin;
  readonly dependencies: readonly HomebrewDependencyRef[];
  readonly checksum: string;
}

export interface HomebrewEntryOrigin {
  readonly kind: 'original' | 'core_catalog' | 'template_copy';
  readonly sourceEntryId?: string;
  readonly sourceName?: string;
  readonly catalogSourceVersion?: string;
  readonly catalogSourceSha?: string;
}

export interface HomebrewWorldGates {
  readonly magicMin: number;
  readonly technologyMin: number;
  readonly requiresBinding: boolean;
  readonly extraordinaryBiology: boolean;
  readonly fictionApproval: boolean;
}

export interface HomebrewEntryVariant {
  readonly setting: 'fantasy' | 'gegenwart' | 'scifi';
  readonly name: string;
  readonly gates: HomebrewWorldGates;
  readonly interpretation: string;
}

export interface HomebrewTrigger {
  readonly phase: 'own_turn' | 'reaction' | 'passive' | 'exploration' | 'on_hit' | 'on_equip';
  readonly description: string;
}

export interface HomebrewCost {
  readonly actionType: HomebrewActionType;
  readonly limitLabel: string;
  readonly maxUsesPerScene: number | null;
  readonly signature: boolean;
  readonly consumeOnFailure: boolean;
  readonly maintained: boolean;
  readonly customResourceKey?: string;
  readonly customResourceAmount?: number;
}

export interface HomebrewTarget {
  readonly group: HomebrewTargetGroup;
  readonly count: number;
  readonly rangeLabel: string;
  readonly rangeMeters: number | null;
}

export type HomebrewCheckKind = 'none' | 'weapon' | 'skill' | 'power';

export interface HomebrewCheck {
  readonly kind: HomebrewCheckKind;
  readonly attribute?: string;
  readonly skill?: string;
  readonly resistance?: HomebrewResistanceKey;
  readonly targetNumber?: number;
  readonly perTarget: boolean;
  readonly specializationAllowed: boolean;
  readonly description: string;
}

export interface HomebrewDuration {
  readonly kind: 'instant' | 'until_next_turn' | 'rounds' | 'scene' | 'maintained' | 'passive';
  readonly rounds?: number;
  readonly label: string;
}

export type HomebrewEffectStep =
  | {
      readonly id: string;
      readonly type: 'damage';
      readonly support: HomebrewSupportTier;
      readonly formula: string;
      readonly damageType: HomebrewDamageType;
      readonly mode: 'replacement' | 'bonus';
      readonly doubleDiceOnlyOnCrit: boolean;
      readonly summary: string;
    }
  | {
      readonly id: string;
      readonly type: 'heal';
      readonly support: HomebrewSupportTier;
      readonly formula: string;
      readonly critIncreasesHealing: boolean;
      readonly sharedPerTargetLimit: boolean;
      readonly summary: string;
    }
  | {
      readonly id: string;
      readonly type: 'apply_condition';
      readonly support: HomebrewSupportTier;
      readonly condition: string;
      readonly maxDurationRounds: number | null;
      readonly cleanse?: boolean;
      readonly summary: string;
    }
  | {
      readonly id: string;
      readonly type: 'modify_probe';
      readonly support: HomebrewSupportTier;
      readonly bonus: number;
      readonly situational: boolean;
      readonly skillKey?: string;
      readonly conditionLabel: string;
      readonly summary: string;
    }
  | {
      readonly id: string;
      readonly type: 'movement';
      readonly support: HomebrewSupportTier;
      readonly meters: number;
      readonly mode: string;
      readonly extraActions: number;
      readonly summary: string;
    }
  | {
      readonly id: string;
      readonly type: 'damage_reduction';
      readonly support: HomebrewSupportTier;
      readonly amount: number;
      readonly summary: string;
    }
  | {
      readonly id: string;
      readonly type: 'boon';
      readonly support: HomebrewSupportTier;
      readonly boonKind: string;
      readonly opportunities: number;
      readonly scope: string;
      readonly summary: string;
    }
  | {
      readonly id: string;
      readonly type: 'summon';
      readonly support: HomebrewSupportTier;
      readonly maxCommands: number;
      readonly autonomousActions: number;
      readonly commandActionType: HomebrewActionType;
      readonly maintained: boolean;
      readonly signaturePerCommand: boolean;
      readonly summary: string;
    }
  | {
      readonly id: string;
      readonly type: 'item_ability_ref';
      readonly support: HomebrewSupportTier;
      readonly targetEntryId: string;
      readonly shareUsageCounter: boolean;
      readonly ownChargeCount: number | null;
      readonly summary: string;
    }
  | {
      readonly id: string;
      readonly type: 'narrative';
      readonly support: 'gm_decision';
      readonly prompt: string;
      readonly summary: string;
    }
  | {
      readonly id: string;
      readonly type: 'unsupported_placeholder';
      readonly support: 'unsupported';
      readonly reason: string;
      readonly rawKind?: string;
      readonly summary: string;
    };

export interface HomebrewEntry {
  readonly id: string;
  readonly kind: HomebrewEntryKind;
  readonly name: string;
  readonly icon: string;
  readonly source: string;
  readonly sourceType: HomebrewSourceType;
  readonly rank: number;
  readonly rankName: string;
  readonly minimumLevel: number;
  readonly minimumLowerSourceAbilities: number;
  readonly catalogCode?: string;
  readonly fixedCore?: boolean;
  readonly readOnlyBuiltin: boolean;
  readonly origin: HomebrewEntryOrigin;
  /** Optional vivid scene-oriented visual appearance shown in the "Beschreibung & Aussehen" tab. */
  readonly visualDescription?: string;
  readonly narrativeText: string;
  readonly failureText: string;
  readonly scalingText: string;
  readonly requirements: readonly string[];
  readonly tags: readonly string[];
  readonly references: readonly string[];
  readonly trigger: HomebrewTrigger;
  readonly cost: HomebrewCost;
  readonly target: HomebrewTarget;
  readonly check: HomebrewCheck;
  readonly effects: readonly HomebrewEffectStep[];
  readonly duration: HomebrewDuration;
  readonly gates: HomebrewWorldGates;
  readonly variants: readonly HomebrewEntryVariant[];
  readonly support: HomebrewSupportTier;
  readonly skillKey?: string;
  readonly specializationCondition?: string;
}

export interface HomebrewPackContent {
  readonly manifest: HomebrewPackManifest;
  readonly entries: readonly HomebrewEntry[];
}

export interface HomebrewValidationIssue {
  readonly path: string;
  readonly entryId?: string;
  readonly code: string;
  readonly message: string;
  readonly severity: 'error' | 'warning' | 'info';
}

export interface HomebrewBalanceHint {
  readonly entryId: string;
  readonly entryName: string;
  readonly rank: number;
  readonly expectedAverageDamage: number;
  readonly guidanceAverageDamage: number;
  readonly delta: number;
  readonly formula: string;
  readonly message: string;
}

export interface HomebrewValidationReport {
  readonly valid: boolean;
  readonly canRelease: boolean;
  readonly payloadBytes: number;
  readonly entryCount: number;
  readonly supportCounts: {
    readonly auto: number;
    readonly gmDecision: number;
    readonly unsupported: number;
  };
  readonly issues: readonly HomebrewValidationIssue[];
  readonly balanceHints: readonly HomebrewBalanceHint[];
}

export interface HomebrewTestCharacter {
  readonly id: string;
  readonly name: string;
  readonly level: number;
  readonly attributes: Readonly<Record<string, number>>;
  readonly skills: Readonly<Record<string, number>>;
  readonly globalExperienceBonus: number;
  readonly applicableExperienceBonus: number;
  readonly learnedEntryIds: readonly string[];
  readonly resistances: Readonly<Record<HomebrewResistanceKey, number>>;
}

export interface HomebrewTestWorldProfile {
  readonly id: string;
  readonly nameDe: string;
  readonly nameEn: string;
  readonly setting: 'fantasy' | 'gegenwart' | 'scifi';
  readonly magic: number;
  readonly technology: number;
  readonly binding: boolean;
  readonly extraordinaryBiology: boolean;
  readonly fictionApproved: boolean;
}

export interface HomebrewPreviewBlockReason {
  readonly code:
    | 'world_magic_too_low'
    | 'world_technology_too_low'
    | 'world_binding_disabled'
    | 'world_biology_disabled'
    | 'level_too_low'
    | 'limit_exhausted'
    | 'target_entry_missing'
    | 'target_ability_not_learned'
    | 'unsupported_rule';
  readonly messageDe: string;
  readonly messageEn: string;
}

export interface HomebrewModifierBreakdown {
  readonly labelDe: string;
  readonly labelEn: string;
  readonly value: number;
  readonly source: string;
}

export interface HomebrewPreviewRequest {
  readonly pack: HomebrewPackContent;
  readonly entryId: string;
  readonly character: HomebrewTestCharacter;
  readonly worldProfile: HomebrewTestWorldProfile;
  readonly targetResistance?: number;
  readonly usedCount?: number;
  readonly d20Natural?: number;
  readonly damageRolls?: readonly number[];
  readonly situationalConfirmed?: boolean;
  readonly mode?: 'normal' | 'advantage' | 'disadvantage';
  readonly rng?: () => number;
}

export interface HomebrewPreviewResult {
  readonly entryId: string;
  readonly entryName: string;
  readonly resolvedEntryId: string;
  readonly resolvedViaItemRef: boolean;
  readonly support: HomebrewSupportTier;
  readonly blocked: boolean;
  readonly blockReasons: readonly HomebrewPreviewBlockReason[];
  readonly isTestOnly: true;
  readonly liveDataMutated: false;
  readonly usedBefore: number;
  readonly usedAfter: number;
  readonly maxUsesPerScene: number | null;
  readonly roll: {
    readonly formula: string;
    readonly natural: number | null;
    readonly flatBonus: number;
    readonly total: number;
    readonly target: number;
    readonly grade: 'crit-success' | 'success' | 'failure' | 'crit-failure';
    readonly breakdown: readonly HomebrewModifierBreakdown[];
  } | null;
  readonly damage: {
    readonly formula: string;
    readonly appliedFormula: string;
    readonly rolls: readonly number[];
    readonly modifier: number;
    readonly total: number;
    readonly damageType: HomebrewDamageType;
    readonly doubledDiceForCrit: boolean;
  } | null;
  readonly gmDecisionTasks: readonly string[];
  readonly unsupportedReasons: readonly string[];
}

export interface HomebrewFixedCoreAbility {
  readonly id: string;
  readonly source: string;
  readonly name: string;
  readonly effect: string;
  readonly rank: number;
  readonly fixed: true;
}

export interface HomebrewExamplePath {
  readonly id: string;
  readonly name: string;
  readonly world: 'fantasy' | 'gegenwart' | 'scifi';
  readonly archetype: string;
  readonly essence: string;
  readonly abilityPath: Readonly<Record<string, readonly { readonly id: string; readonly name: string }[]>>;
  readonly availablePool: readonly string[];
  readonly recommendedSkills: readonly string[];
  readonly focus: string;
}

export interface CoreCatalogPathValidationIssue {
  readonly pathId: string;
  readonly level: number;
  readonly abilityId: string;
  readonly code: string;
  readonly message: string;
}

export interface CoreCatalogCoverageReport {
  readonly catalogVersion: string;
  readonly sourceRepo: string;
  readonly sourcePath: string;
  readonly sourceCommitSha: string;
  readonly sourceBlobSha: string;
  readonly mechanicsExpected: number;
  readonly mechanicsImported: number;
  readonly variantsExpected: number;
  readonly variantsImported: number;
  readonly pathsExpected: number;
  readonly pathsValidated: number;
  readonly pathsValid: number;
  readonly fixedCoreCount: number;
  readonly fixedCoreDuplicates: number;
  readonly supportCounts: {
    readonly auto: number;
    readonly gmDecision: number;
    readonly unsupported: number;
  };
  readonly incompleteEntryIds: readonly string[];
  readonly pathIssues: readonly CoreCatalogPathValidationIssue[];
  readonly coverageComplete: boolean;
}

export interface ImportedCoreCatalog {
  readonly schemaVersion: string;
  readonly status: string;
  readonly sourceRepo: string;
  readonly sourcePath: string;
  readonly sourceCommitSha: string;
  readonly sourceBlobSha: string;
  readonly fixedCoreAbilities: readonly HomebrewFixedCoreAbility[];
  readonly entries: readonly HomebrewEntry[];
  readonly paths: readonly HomebrewExamplePath[];
  readonly coverage: CoreCatalogCoverageReport;
}

export interface HomebrewPackRecord {
  readonly id: string;
  readonly publicId: string;
  readonly ownerUserId: string;
  readonly rulesetKey: RulesetKey;
  readonly name: string;
  readonly description: string;
  readonly draftVersion: number;
  readonly latestReleaseVersion: number | null;
  readonly manifest: HomebrewPackManifest;
  readonly entries: readonly HomebrewEntry[];
  readonly validation: HomebrewValidationReport;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface HomebrewPackReleaseRecord {
  readonly id: string;
  readonly packId: string;
  readonly version: number;
  readonly manifest: HomebrewPackManifest;
  readonly entries: readonly HomebrewEntry[];
  readonly checksum: string;
  readonly releaseNotes: string;
  readonly releasedByUserId: string;
  readonly releasedAt: string;
}

export type HomebrewSagaReleaseStatus = 'proposed' | 'approved' | 'rejected' | 'revoked';

export interface HomebrewSagaReleaseRecord {
  readonly id: string;
  readonly sagaProjectId: string;
  readonly packId: string;
  readonly packPublicId: string;
  readonly packName: string;
  readonly releaseVersion: number;
  readonly status: HomebrewSagaReleaseStatus;
  readonly decisionNote: string;
  readonly proposedByUserId: string;
  readonly decidedByUserId: string | null;
  readonly createdAt: string;
  readonly updatedAt: string;
}
