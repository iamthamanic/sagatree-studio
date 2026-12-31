/**
 * Declarative validation & balance hints for Homebrew packs (HB-01).
 * Location: src/domains/homebrew/validation.ts
 *
 * Delegates dice formula validation and ruleset-specific rules to RulesetPackage.contentExtension.
 * Rejects executable script patterns, prototype pollution keys, unbounded payloads, and cycles.
 */
import { parseDiceFormula } from '../rules/kernel/dice.ts';
import { defaultRulesetRegistry } from '../rules/kernel/registry.ts';
import { utf8ByteLength } from './checksum.ts';
import {
  HOMEBREW_MAX_DEPENDENCIES,
  HOMEBREW_MAX_EFFECTS_PER_ENTRY,
  HOMEBREW_MAX_ENTRIES,
  HOMEBREW_MAX_PAYLOAD_BYTES,
  HOMEBREW_PACK_SCHEMA_VERSION,
  type HomebrewBalanceHint,
  type HomebrewEffectStep,
  type HomebrewEntry,
  type HomebrewPackContent,
  type HomebrewSupportTier,
  type HomebrewValidationIssue,
  type HomebrewValidationReport,
} from './types.ts';

const SAFE_ID_PATTERN = /^[a-zA-Z0-9][a-zA-Z0-9._:-]{0,95}$/;
const FORBIDDEN_OBJECT_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const VALID_EFFECT_TYPES = new Set([
  'damage',
  'heal',
  'apply_condition',
  'modify_probe',
  'movement',
  'damage_reduction',
  'boon',
  'summon',
  'item_ability_ref',
  'narrative',
  'unsupported_placeholder',
]);

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function validateEntryRuntimeShape(
  raw: unknown,
  entryPath: string,
  issues: HomebrewValidationIssue[],
): raw is HomebrewEntry {
  if (!isPlainRecord(raw)) {
    issues.push({
      path: entryPath,
      code: 'malformed_entry_shape',
      message: `Entry at ${entryPath} must be an object.`,
      severity: 'error',
    });
    return false;
  }

  let ok = true;
  if (typeof raw.id !== 'string' || typeof raw.kind !== 'string' || typeof raw.name !== 'string') {
    issues.push({
      path: entryPath,
      code: 'malformed_entry_shape',
      message: `Entry at ${entryPath} must include string id, kind, and name.`,
      severity: 'error',
    });
    ok = false;
  }

  if (raw.visualDescription !== undefined) {
    if (typeof raw.visualDescription !== 'string' || raw.visualDescription.length > 2000) {
      issues.push({
        path: `${entryPath}.visualDescription`,
        entryId: typeof raw.id === 'string' ? raw.id : undefined,
        code: 'malformed_entry_shape',
        message: 'Entry field "visualDescription" must be a string up to 2000 characters.',
        severity: 'error',
      });
      ok = false;
    }
  }

  for (const field of ['trigger', 'cost', 'target', 'check', 'duration', 'gates', 'origin'] as const) {
    if (!isPlainRecord(raw[field])) {
      issues.push({
        path: `${entryPath}.${field}`,
        entryId: typeof raw.id === 'string' ? raw.id : undefined,
        code: 'malformed_entry_shape',
        message: `Entry field "${field}" must be a non-null object.`,
        severity: 'error',
      });
      ok = false;
    }
  }

  if (isPlainRecord(raw.gates)) {
    if (
      typeof raw.gates.magicMin !== 'number' ||
      !Number.isFinite(raw.gates.magicMin) ||
      typeof raw.gates.technologyMin !== 'number' ||
      !Number.isFinite(raw.gates.technologyMin)
    ) {
      issues.push({
        path: `${entryPath}.gates`,
        entryId: typeof raw.id === 'string' ? raw.id : undefined,
        code: 'malformed_entry_shape',
        message: 'gates.magicMin and gates.technologyMin must be finite numbers.',
        severity: 'error',
      });
      ok = false;
    }
  }

  for (const arrField of ['effects', 'references', 'requirements', 'tags', 'variants'] as const) {
    if (!Array.isArray(raw[arrField])) {
      issues.push({
        path: `${entryPath}.${arrField}`,
        entryId: typeof raw.id === 'string' ? raw.id : undefined,
        code: 'malformed_entry_shape',
        message: `Entry field "${arrField}" must be an array.`,
        severity: 'error',
      });
      ok = false;
    }
  }

  if (Array.isArray(raw.effects)) {
    for (let i = 0; i < raw.effects.length; i += 1) {
      const fx = raw.effects[i];
      if (!isPlainRecord(fx) || typeof fx.type !== 'string' || !VALID_EFFECT_TYPES.has(fx.type)) {
        issues.push({
          path: `${entryPath}.effects[${i}]`,
          entryId: typeof raw.id === 'string' ? raw.id : undefined,
          code: 'malformed_effect_shape',
          message: `Effect at ${entryPath}.effects[${i}] has missing or unsupported type.`,
          severity: 'error',
        });
        ok = false;
      } else if (
        (fx.type === 'damage' || fx.type === 'heal') &&
        typeof fx.formula !== 'string'
      ) {
        issues.push({
          path: `${entryPath}.effects[${i}].formula`,
          entryId: typeof raw.id === 'string' ? raw.id : undefined,
          code: 'malformed_effect_shape',
          message: `Effect "${fx.type}" requires a string formula.`,
          severity: 'error',
        });
        ok = false;
      } else if (fx.type === 'item_ability_ref' && typeof fx.targetEntryId !== 'string') {
        issues.push({
          path: `${entryPath}.effects[${i}].targetEntryId`,
          entryId: typeof raw.id === 'string' ? raw.id : undefined,
          code: 'malformed_effect_shape',
          message: 'Effect "item_ability_ref" requires a string targetEntryId.',
          severity: 'error',
        });
        ok = false;
      }
    }
  }

  return ok;
}
const FORBIDDEN_CODE_PATTERNS: readonly RegExp[] = [
  /\beval\s*\(/i,
  /\bnew\s+Function\s*\(/i,
  /\bFunction\s*\(/,
  /<\s*script\b/i,
  /\bjavascript\s*:/i,
  /\bonerror\s*=/i,
  /\bonload\s*=/i,
];

export function deriveEntrySupportTier(effects: readonly HomebrewEffectStep[]): HomebrewSupportTier {
  if (effects.some((effect) => effect.support === 'unsupported')) {
    return 'unsupported';
  }
  if (effects.some((effect) => effect.support === 'gm_decision')) {
    return 'gm_decision';
  }
  return 'auto';
}

export function estimateDiceAverage(formula: string): number | null {
  try {
    const parsed = parseDiceFormula(formula);
    const avgPerDie = (parsed.sides + 1) / 2;
    const keptCount = parsed.keepHighest ?? parsed.keepLowest ?? parsed.count;
    return Math.round((keptCount * avgPerDie + parsed.modifier) * 100) / 100;
  } catch {
    return null;
  }
}

function scanForUnsafeValues(
  value: unknown,
  path: string,
  issues: HomebrewValidationIssue[],
  depth = 0,
): void {
  if (depth > 24) {
    issues.push({
      path,
      code: 'max_depth_exceeded',
      message: 'Pack nesting exceeds maximum allowed depth.',
      severity: 'error',
    });
    return;
  }
  if (typeof value === 'string') {
    for (const pattern of FORBIDDEN_CODE_PATTERNS) {
      if (pattern.test(value)) {
        issues.push({
          path,
          code: 'forbidden_script_content',
          message: `Executable script or unsafe URL pattern rejected at ${path}.`,
          severity: 'error',
        });
        return;
      }
    }
    return;
  }
  if (!value || typeof value !== 'object') return;
  if (Array.isArray(value)) {
    for (let i = 0; i < value.length; i += 1) {
      scanForUnsafeValues(value[i], `${path}[${i}]`, issues, depth + 1);
    }
    return;
  }
  const obj = value as Record<string, unknown>;
  for (const key of Object.keys(obj)) {
    if (FORBIDDEN_OBJECT_KEYS.has(key)) {
      issues.push({
        path: `${path}.${key}`,
        code: 'forbidden_prototype_key',
        message: `Forbidden object key "${key}" rejected.`,
        severity: 'error',
      });
      continue;
    }
    scanForUnsafeValues(obj[key], `${path}.${key}`, issues, depth + 1);
  }
}

function detectDependencyCycles(
  rootPackId: string,
  deps: readonly { readonly packId: string }[],
  externalGraph?: ReadonlyMap<string, readonly string[]>,
): string | null {
  const visiting = new Set<string>([rootPackId]);
  const visited = new Set<string>();

  function dfs(packId: string): string | null {
    const nextList = externalGraph?.get(packId) ?? [];
    for (const nextId of nextList) {
      if (visiting.has(nextId)) return `${packId} -> ${nextId}`;
      if (visited.has(nextId)) continue;
      visiting.add(nextId);
      const cycle = dfs(nextId);
      if (cycle) return cycle;
      visiting.delete(nextId);
      visited.add(nextId);
    }
    return null;
  }

  for (const dep of deps) {
    if (dep.packId === rootPackId) return `${rootPackId} -> ${dep.packId}`;
    visiting.add(dep.packId);
    const cycle = dfs(dep.packId);
    if (cycle) return cycle;
    visiting.delete(dep.packId);
    visited.add(dep.packId);
  }
  return null;
}

function detectEntryCycles(entries: readonly HomebrewEntry[]): readonly HomebrewValidationIssue[] {
  const adjacency = new Map<string, string[]>();
  const entryIds = new Set(entries.map((entry) => entry.id));
  for (const entry of entries) {
    const refs = new Set<string>();
    for (const ref of entry.references) {
      if (entryIds.has(ref)) refs.add(ref);
    }
    for (const effect of entry.effects) {
      if (effect.type === 'item_ability_ref' && entryIds.has(effect.targetEntryId)) {
        refs.add(effect.targetEntryId);
      }
    }
    adjacency.set(entry.id, [...refs]);
  }

  const issues: HomebrewValidationIssue[] = [];
  const state = new Map<string, 'visiting' | 'done'>();

  function dfs(nodeId: string, trail: string[]): void {
    state.set(nodeId, 'visiting');
    for (const next of adjacency.get(nodeId) ?? []) {
      if (state.get(next) === 'visiting') {
        issues.push({
          path: `entries[${nodeId}].references`,
          entryId: nodeId,
          code: 'cyclic_reference',
          message: `Cyclic reference detected: ${[...trail, next].join(' -> ')}.`,
          severity: 'error',
        });
        continue;
      }
      if (!state.has(next)) {
        dfs(next, [...trail, next]);
      }
    }
    state.set(nodeId, 'done');
  }

  for (const entry of entries) {
    if (!state.has(entry.id)) {
      dfs(entry.id, [entry.id]);
    }
  }
  return issues;
}

export interface ValidateHomebrewPackOptions {
  readonly externalDependencyGraph?: ReadonlyMap<string, readonly string[]>;
}

export function validateHomebrewPack(
  pack: HomebrewPackContent,
  options: ValidateHomebrewPackOptions = {},
): HomebrewValidationReport {
  const issues: HomebrewValidationIssue[] = [];
  const balanceHints: HomebrewBalanceHint[] = [];
  const serialized = JSON.stringify(pack);
  const payloadBytes = utf8ByteLength(serialized);

  if (payloadBytes > HOMEBREW_MAX_PAYLOAD_BYTES) {
    issues.push({
      path: 'pack',
      code: 'payload_too_large',
      message: `Pack payload (${payloadBytes} bytes) exceeds maximum of ${HOMEBREW_MAX_PAYLOAD_BYTES} bytes.`,
      severity: 'error',
    });
  }

  scanForUnsafeValues(pack, 'pack', issues);

  const { manifest, entries } = pack;

  if (manifest.schemaVersion !== HOMEBREW_PACK_SCHEMA_VERSION) {
    issues.push({
      path: 'manifest.schemaVersion',
      code: 'unsupported_schema_version',
      message: `Unsupported schema version "${String(manifest.schemaVersion)}". Expected "${HOMEBREW_PACK_SCHEMA_VERSION}".`,
      severity: 'error',
    });
  }

  if (!manifest.name || manifest.name.trim().length === 0) {
    issues.push({
      path: 'manifest.name',
      code: 'missing_pack_name',
      message: 'Pack name is required.',
      severity: 'error',
    });
  }

  if (!SAFE_ID_PATTERN.test(manifest.packId)) {
    issues.push({
      path: 'manifest.packId',
      code: 'invalid_pack_id',
      message: `Invalid packId "${manifest.packId}".`,
      severity: 'error',
    });
  }

  const ruleset = defaultRulesetRegistry.find(manifest.rulesetKey);
  if (!ruleset) {
    issues.push({
      path: 'manifest.rulesetKey',
      code: 'unknown_ruleset',
      message: `Unknown or unsupported ruleset "${manifest.rulesetKey}".`,
      severity: 'error',
    });
  }

  if (manifest.dependencies.length > HOMEBREW_MAX_DEPENDENCIES) {
    issues.push({
      path: 'manifest.dependencies',
      code: 'too_many_dependencies',
      message: `Dependency count exceeds maximum of ${HOMEBREW_MAX_DEPENDENCIES}.`,
      severity: 'error',
    });
  }

  const depCycle = detectDependencyCycles(
    manifest.packId,
    manifest.dependencies,
    options.externalDependencyGraph,
  );
  if (depCycle) {
    issues.push({
      path: 'manifest.dependencies',
      code: 'cyclic_reference',
      message: `Cyclic pack dependency detected: ${depCycle}.`,
      severity: 'error',
    });
  }

  if (entries.length > HOMEBREW_MAX_ENTRIES) {
    issues.push({
      path: 'entries',
      code: 'too_many_entries',
      message: `Entry count (${entries.length}) exceeds maximum of ${HOMEBREW_MAX_ENTRIES}.`,
      severity: 'error',
    });
  }

  const seenIds = new Set<string>();
  const validEntries: HomebrewEntry[] = [];
  for (let i = 0; i < entries.length; i += 1) {
    const candidate: unknown = entries[i];
    if (validateEntryRuntimeShape(candidate, `entries[${i}]`, issues)) {
      validEntries.push(candidate);
    }
  }
  const entryById = new Map<string, HomebrewEntry>();
  for (const entry of validEntries) {
    entryById.set(entry.id, entry);
  }

  let autoCount = 0;
  let gmDecisionCount = 0;
  let unsupportedCount = 0;

  for (const entry of validEntries) {
    const entryPath = `entries[${entry.id}]`;

    if (!SAFE_ID_PATTERN.test(entry.id)) {
      issues.push({
        path: `${entryPath}.id`,
        entryId: entry.id,
        code: 'invalid_entry_id',
        message: `Entry id "${entry.id}" contains invalid characters.`,
        severity: 'error',
      });
    } else if (seenIds.has(entry.id)) {
      issues.push({
        path: `${entryPath}.id`,
        entryId: entry.id,
        code: 'duplicate_entry_id',
        message: `Duplicate entry id "${entry.id}".`,
        severity: 'error',
      });
    } else {
      seenIds.add(entry.id);
    }

    if (!entry.name || entry.name.trim().length === 0) {
      issues.push({
        path: `${entryPath}.name`,
        entryId: entry.id,
        code: 'missing_entry_name',
        message: `Entry "${entry.id}" requires a name.`,
        severity: 'error',
      });
    }

    if (entry.effects.length > HOMEBREW_MAX_EFFECTS_PER_ENTRY) {
      issues.push({
        path: `${entryPath}.effects`,
        entryId: entry.id,
        code: 'too_many_effects',
        message: `Entry "${entry.name}" has ${entry.effects.length} effects (max ${HOMEBREW_MAX_EFFECTS_PER_ENTRY}).`,
        severity: 'error',
      });
    }

    const derivedSupport = deriveEntrySupportTier(entry.effects);
    if (derivedSupport === 'unsupported') unsupportedCount += 1;
    else if (derivedSupport === 'gm_decision') gmDecisionCount += 1;
    else autoCount += 1;

    const diceFormulas: string[] = [];
    let primaryDamageFormula: string | null = null;
    let maxAvgDamage: number | null = null;
    let specializationBonus: number | undefined;

    for (const effect of entry.effects) {
      if (effect.type === 'damage') {
        diceFormulas.push(effect.formula);
        const avg = estimateDiceAverage(effect.formula);
        if (avg !== null && (maxAvgDamage === null || avg > maxAvgDamage)) {
          maxAvgDamage = avg;
          primaryDamageFormula = effect.formula;
        }
      } else if (effect.type === 'heal') {
        diceFormulas.push(effect.formula);
      } else if (effect.type === 'modify_probe') {
        if (effect.bonus > (specializationBonus ?? -Infinity)) {
          specializationBonus = effect.bonus;
        }
      } else if (effect.type === 'item_ability_ref') {
        if (!entryById.has(effect.targetEntryId)) {
          issues.push({
            path: `${entryPath}.effects`,
            entryId: entry.id,
            code: 'unresolved_reference',
            message: `Item rule "${entry.name}" references unknown entry "${effect.targetEntryId}".`,
            severity: 'error',
          });
        }
      } else if (effect.type === 'unsupported_placeholder') {
        issues.push({
          path: `${entryPath}.effects`,
          entryId: entry.id,
          code: 'unsupported_effect_present',
          message: `Entry "${entry.name}" includes unsupported effect: ${effect.reason}`,
          severity: 'warning',
        });
      }
    }

    const fixedCoreConflictId =
      entry.fixedCore === true ? null : (entry.id.startsWith('core-') ? entry.id : null);

    if (ruleset?.contentExtension) {
      const extIssues = ruleset.contentExtension.validateEntryForRuleset({
        id: entry.id,
        kind: entry.kind,
        name: entry.name,
        rank: entry.kind === 'ability' ? entry.rank : undefined,
        minimumLevel: entry.kind === 'ability' ? entry.minimumLevel : undefined,
        minimumLowerSourceAbilities:
          entry.kind === 'ability' ? entry.minimumLowerSourceAbilities : undefined,
        source: entry.source,
        specializationBonus,
        resistance: entry.check.kind !== 'none' ? entry.check.resistance : undefined,
        diceFormulas,
        averageDamage: maxAvgDamage,
        targetCount: entry.target.count,
        fixedCoreConflictId,
      });

      for (const issue of extIssues) {
        issues.push({
          path: issue.path,
          entryId: entry.id,
          code: issue.code,
          message: issue.message,
          severity: issue.severity,
        });
        if (
          issue.code === 'balance_above_rank_guidance' &&
          maxAvgDamage !== null &&
          primaryDamageFormula !== null
        ) {
          const guidance = ruleset.contentExtension.rankDamageGuidance[entry.rank] ?? 0;
          balanceHints.push({
            entryId: entry.id,
            entryName: entry.name,
            rank: entry.rank,
            expectedAverageDamage: maxAvgDamage,
            guidanceAverageDamage: guidance,
            delta: Math.round((maxAvgDamage - guidance) * 10) / 10,
            formula: primaryDamageFormula,
            message: issue.message,
          });
        }
      }
    } else {
      for (const formula of diceFormulas) {
        try {
          parseDiceFormula(formula);
        } catch (err) {
          issues.push({
            path: `${entryPath}.effects`,
            entryId: entry.id,
            code: 'invalid_dice_formula',
            message: err instanceof Error ? err.message : String(err),
            severity: 'error',
          });
        }
      }
    }
  }

  for (const cycleIssue of detectEntryCycles(validEntries)) {
    issues.push(cycleIssue);
  }

  const hasErrors = issues.some((issue) => issue.severity === 'error');
  return {
    valid: !hasErrors,
    canRelease: !hasErrors,
    payloadBytes,
    entryCount: entries.length,
    supportCounts: {
      auto: autoCount,
      gmDecision: gmDecisionCount,
      unsupported: unsupportedCount,
    },
    issues,
    balanceHints,
  };
}
