/**
 * Ruleset Kernel Registry — Keyed lookup for pluggable RulesetPackages (#1354, #1367).
 * Location: src/domains/rules/kernel/registry.ts
 *
 * Pre-registers 'sagatree-core' and 'dnd-5.5e' ('D&D 5e (SRD 5.2)', CC-BY-4.0)
 * in the default registry.
 */
import { DND_5E_SRD_52_RULESET } from '../dnd5e/package.ts';
import { SAGATREE_CORE_RULESET } from './sagatree-core.ts';
import type {
  RulesetKey,
  RulesetPackage,
  RulesetRegisterOptions,
  RulesetRegistry,
} from './types.ts';

export class RulesetNotFoundError extends Error {
  readonly key: string;
  readonly registeredKeys: readonly string[];

  constructor(key: string, registeredKeys: readonly string[]) {
    const available = registeredKeys.length > 0 ? registeredKeys.join(', ') : '(none)';
    super(`Unknown ruleset "${key}". Registered rulesets: ${available}.`);
    this.name = 'RulesetNotFoundError';
    this.key = key;
    this.registeredKeys = registeredKeys;
  }
}

export class RulesetAlreadyRegisteredError extends Error {
  readonly key: string;

  constructor(key: string) {
    super(`Ruleset "${key}" is already registered. Pass { overwrite: true } to replace it.`);
    this.name = 'RulesetAlreadyRegisteredError';
    this.key = key;
  }
}

function normalizeRulesetKey(key: string): string {
  if (typeof key !== 'string' || key.trim().length === 0) {
    throw new TypeError('Ruleset key must be a non-empty string.');
  }
  return key.trim();
}

export function createRulesetRegistry(
  initialPackages: readonly RulesetPackage[] = [],
): RulesetRegistry {
  const packages = new Map<string, RulesetPackage>();

  const register = (pkg: RulesetPackage, options?: RulesetRegisterOptions): void => {
    const normalizedKey = normalizeRulesetKey(pkg.key);
    if (packages.has(normalizedKey) && !options?.overwrite) {
      throw new RulesetAlreadyRegisteredError(normalizedKey);
    }
    packages.set(normalizedKey, pkg);
  };

  for (const pkg of initialPackages) {
    register(pkg);
  }

  return Object.freeze({
    register,
    get(key: RulesetKey): RulesetPackage {
      const normalizedKey = normalizeRulesetKey(key);
      const found = packages.get(normalizedKey);
      if (!found) {
        throw new RulesetNotFoundError(normalizedKey, Array.from(packages.keys()));
      }
      return found;
    },
    find(key: RulesetKey): RulesetPackage | undefined {
      if (typeof key !== 'string' || key.trim().length === 0) {
        return undefined;
      }
      return packages.get(key.trim());
    },
    has(key: RulesetKey): boolean {
      if (typeof key !== 'string' || key.trim().length === 0) {
        return false;
      }
      return packages.has(key.trim());
    },
    list(): readonly RulesetPackage[] {
      return Array.from(packages.values());
    },
    keys(): readonly RulesetKey[] {
      return Array.from(packages.keys()) as RulesetKey[];
    },
  });
}

export const defaultRulesetRegistry: RulesetRegistry = createRulesetRegistry([
  SAGATREE_CORE_RULESET,
  DND_5E_SRD_52_RULESET,
]);

export function registerRuleset(
  pkg: RulesetPackage,
  options?: RulesetRegisterOptions,
): void {
  defaultRulesetRegistry.register(pkg, options);
}

export function getRuleset(key: RulesetKey): RulesetPackage {
  return defaultRulesetRegistry.get(key);
}

export function findRuleset(key: RulesetKey): RulesetPackage | undefined {
  return defaultRulesetRegistry.find(key);
}

export function hasRuleset(key: RulesetKey): boolean {
  return defaultRulesetRegistry.has(key);
}

export function listRulesets(): readonly RulesetPackage[] {
  return defaultRulesetRegistry.list();
}

export function listRulesetKeys(): readonly RulesetKey[] {
  return defaultRulesetRegistry.keys();
}
