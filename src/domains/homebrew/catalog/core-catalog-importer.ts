/**
 * Reproducible SagaTree Core Ability Catalog v0.1 importer (HB-02).
 * Location: src/domains/homebrew/catalog/core-catalog-importer.ts
 *
 * Maps ALL 150 mechanics, 450 setting variants, 75 example paths, and 5 fixed core
 * abilities into declarative HomebrewEntry records with honest support tiers
 * (auto | gm_decision | unsupported) and a deterministic coverage report.
 */
import type {
  CoreCatalogCoverageReport,
  CoreCatalogPathValidationIssue,
  HomebrewActionType,
  HomebrewCheck,
  HomebrewCheckKind,
  HomebrewDamageType,
  HomebrewDuration,
  HomebrewEffectStep,
  HomebrewEntry,
  HomebrewEntryVariant,
  HomebrewExamplePath,
  HomebrewFixedCoreAbility,
  HomebrewResistanceKey,
  HomebrewSourceType,
  HomebrewTargetGroup,
  HomebrewWorldGates,
  ImportedCoreCatalog,
} from '../types.ts';
import { deriveEntrySupportTier } from '../validation.ts';

export const CORE_CATALOG_V01_SOURCE_META = Object.freeze({
  sourceRepo: 'iamthamanic/SagaTree-Core-',
  sourcePath: 'docs/abilities/v0.1/SagaTree-Faehigkeitsdaten-v0.1.json',
  sourceCommitSha: '37a26139fa8271a852bc2fdaf2488fb77e4dd826',
  sourceBlobSha: '8bb5d151cd184a290bbad1d10fe05f45df56ecca',
});

interface RawCatalogGates {
  readonly magic_min?: number;
  readonly technology_min?: number;
  readonly requires_binding?: boolean;
  readonly extraordinary_biology?: boolean;
  readonly fiction_approval?: boolean;
}

interface RawCatalogVariant {
  readonly name?: string;
  readonly gates?: RawCatalogGates;
  readonly interpretation?: string;
}

interface RawCatalogCheck {
  readonly type?: string;
  readonly skill?: string;
  readonly attribute?: string;
  readonly resistance?: string;
}

interface RawCatalogAbility {
  readonly id: string;
  readonly source: string;
  readonly source_type: string;
  readonly rank: number;
  readonly rank_name: string;
  readonly minimum_level: number;
  readonly minimum_lower_source_abilities: number;
  readonly name: string;
  readonly variants?: Readonly<Record<string, RawCatalogVariant>>;
  readonly kind: string;
  readonly action: string;
  readonly trigger?: string;
  readonly target_count?: number;
  readonly target_group?: string;
  readonly range_m?: number | string;
  readonly duration?: string;
  readonly limit?: string;
  readonly signature?: boolean;
  readonly check?: RawCatalogCheck | null;
  readonly check_description?: string;
  readonly effect?: string;
  readonly failure?: string;
  readonly requirements?: readonly string[];
  readonly params?: Readonly<Record<string, unknown>>;
  readonly scaling?: string;
}

interface RawCatalogFixedCore {
  readonly id: string;
  readonly source: string;
  readonly name: string;
  readonly effect: string;
  readonly rank: number;
  readonly fixed: boolean;
}

interface RawCatalogProfile {
  readonly id: string;
  readonly name: string;
  readonly world: string;
  readonly archetype: string;
  readonly essence: string;
  readonly ability_path: Readonly<Record<string, readonly { readonly id: string; readonly name: string }[]>>;
  readonly available_pool: readonly string[];
  readonly recommended_skills: readonly string[];
  readonly focus: string;
}

export interface RawCoreCatalogJson {
  readonly schema_version: string;
  readonly status: string;
  readonly fixed_core_abilities: readonly RawCatalogFixedCore[];
  readonly abilities: readonly RawCatalogAbility[];
  readonly profiles: readonly RawCatalogProfile[];
}

export interface CatalogImportSourceMeta {
  readonly sourceRepo: string;
  readonly sourcePath: string;
  readonly sourceCommitSha: string;
  readonly sourceBlobSha: string;
}

const RANK_MIN_LEVELS: Readonly<Record<number, number>> = Object.freeze({
  1: 1,
  2: 5,
  3: 9,
  4: 13,
  5: 17,
});

const RANK_MIN_LOWER_SOURCE: Readonly<Record<number, number>> = Object.freeze({
  1: 0,
  2: 0,
  3: 2,
  4: 3,
  5: 4,
});

const ACTION_MAP: Readonly<Record<string, HomebrewActionType>> = Object.freeze({
  Hauptaktion: 'main',
  Bewegung: 'move',
  Interaktion: 'interaction',
  Reaktion: 'reaction',
  Passiv: 'passive',
  Erkundungsaktion: 'exploration',
});

const TARGET_GROUP_MAP: Readonly<Record<string, HomebrewTargetGroup>> = Object.freeze({
  hostile_or_object: 'hostile_or_object',
  self_or_trigger: 'self_or_trigger',
  declared_plausible_target: 'declared_plausible_target',
  willing: 'willing',
  ally: 'ally',
});

const DAMAGE_TAG_MAP: Readonly<Record<string, HomebrewDamageType>> = Object.freeze({
  kinetisch: 'kinetic',
  elektrisch: 'electrical',
  mental: 'mental',
  spirituell: 'spiritual',
});

const RESISTANCE_MAP: Readonly<Record<string, HomebrewResistanceKey>> = Object.freeze({
  Verteidigung: 'defense',
  Körperwiderstand: 'body',
  Reflexwiderstand: 'reflex',
  Geistwiderstand: 'mind',
  Manöverwiderstand: 'maneuver',
});

const ICON_BY_KIND: Readonly<Record<string, string>> = Object.freeze({
  D: 'sword',
  G: 'shield',
  M: 'wind',
  C: 'anchor',
  U: 'wrench',
  B: 'sparkle',
  V: 'arrows-out',
  R: 'lightning',
  P: 'star',
  H: 'heart',
  X: 'first-aid',
  S: 'paw-print',
});

function mapSourceType(raw: string): HomebrewSourceType {
  if (raw === 'archetype') return 'archetype';
  if (raw === 'essence') return 'essence';
  return 'custom';
}

function mapGates(raw?: RawCatalogGates): HomebrewWorldGates {
  return {
    magicMin: typeof raw?.magic_min === 'number' ? raw.magic_min : 0,
    technologyMin: typeof raw?.technology_min === 'number' ? raw.technology_min : 0,
    requiresBinding: raw?.requires_binding === true,
    extraordinaryBiology: raw?.extraordinary_biology === true,
    fictionApproval: raw?.fiction_approval !== false,
  };
}

function mapResistance(raw?: string): { resistance: HomebrewResistanceKey; targetNumber?: number } {
  if (!raw) return { resistance: 'target_number', targetNumber: 15 };
  const direct = RESISTANCE_MAP[raw];
  if (direct) return { resistance: direct };
  const tnMatch = /^ZW\s+(\d+)$/i.exec(raw.trim());
  if (tnMatch) {
    return { resistance: 'target_number', targetNumber: Number.parseInt(tnMatch[1]!, 10) };
  }
  return { resistance: 'target_number', targetNumber: 15 };
}

function mapCheck(raw?: RawCatalogCheck | null, description?: string): HomebrewCheck {
  if (!raw || !raw.type) {
    return {
      kind: 'none',
      perTarget: false,
      specializationAllowed: false,
      description: description ?? '',
    };
  }
  const kind: HomebrewCheckKind =
    raw.type === 'weapon' || raw.type === 'skill' || raw.type === 'power' ? raw.type : 'skill';
  const mappedRes = mapResistance(raw.resistance);
  return {
    kind,
    ...(raw.attribute ? { attribute: raw.attribute } : {}),
    ...(raw.skill ? { skill: raw.skill } : {}),
    resistance: mappedRes.resistance,
    ...(mappedRes.targetNumber !== undefined ? { targetNumber: mappedRes.targetNumber } : {}),
    perTarget: true,
    specializationAllowed: kind === 'skill' || kind === 'weapon',
    description: description ?? '',
  };
}

function mapDuration(raw?: string): HomebrewDuration {
  const label = raw?.trim() || 'sofort';
  if (label === 'sofort') return { kind: 'instant', label };
  if (label.includes('aufrechterhalten')) return { kind: 'maintained', label };
  if (label.includes('Beginn des nächsten eigenen Zuges')) return { kind: 'until_next_turn', label };
  if (label.includes('Szenenende')) return { kind: 'scene', label };
  return { kind: 'instant', label };
}

function mapRange(raw?: number | string): { label: string; meters: number | null } {
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    return { label: `${raw} m`, meters: raw };
  }
  if (typeof raw === 'string' && raw.trim().length > 0) {
    return { label: raw.trim(), meters: null };
  }
  return { label: 'Nahkampf', meters: null };
}

function mapEffects(raw: RawCatalogAbility): readonly HomebrewEffectStep[] {
  const p = raw.params ?? {};
  const steps: HomebrewEffectStep[] = [];
  const baseId = raw.id;

  switch (raw.kind) {
    case 'D': {
      const formula = typeof p.damage === 'string' ? p.damage : '';
      const damageTag = typeof p.damage_tag === 'string' ? p.damage_tag : 'kinetisch';
      if (!formula) {
        steps.push({
          id: `${baseId}-err`,
          type: 'unsupported_placeholder',
          support: 'unsupported',
          reason: 'Missing damage formula in catalog entry.',
          rawKind: raw.kind,
          summary: 'Fehlende Schadensformel',
        });
      } else {
        steps.push({
          id: `${baseId}-dmg`,
          type: 'damage',
          support: 'auto',
          formula,
          damageType: DAMAGE_TAG_MAP[damageTag] ?? 'custom',
          mode: p.damage_mode === 'bonus' ? 'bonus' : 'replacement',
          doubleDiceOnlyOnCrit: true,
          summary: `${formula} ${damageTag} Schaden (Krit: nur Würfel verdoppeln)`,
        });
      }
      break;
    }
    case 'G': {
      const amount = typeof p.reduction === 'number' ? p.reduction : 0;
      steps.push({
        id: `${baseId}-guard`,
        type: 'damage_reduction',
        support: 'auto',
        amount,
        summary: `Schaden nach Rüstung um bis zu ${amount} reduzieren`,
      });
      break;
    }
    case 'M': {
      const meters = typeof p.meters === 'number' ? p.meters : 0;
      const mode = typeof p.mode === 'string' ? p.mode : 'ground';
      const extraActions = typeof p.extra_actions === 'number' ? p.extra_actions : 0;
      steps.push({
        id: `${baseId}-move`,
        type: 'movement',
        support: 'auto',
        meters,
        mode,
        extraActions,
        summary: `Bewegung um +${meters} m (${mode})`,
      });
      break;
    }
    case 'C': {
      const condition = typeof p.condition === 'string' ? p.condition : 'Zustand';
      const maxRounds = typeof p.max_duration_rounds === 'number' ? p.max_duration_rounds : null;
      steps.push({
        id: `${baseId}-cond`,
        type: 'apply_condition',
        support: 'auto',
        condition,
        maxDurationRounds: maxRounds,
        summary: `Zustand „${condition}“ anwenden${maxRounds ? ` (max. ${maxRounds} R.)` : ''}`,
      });
      break;
    }
    case 'U': {
      const utility = typeof p.utility === 'string' ? p.utility : (raw.effect ?? 'Situative Wirkung');
      steps.push({
        id: `${baseId}-util`,
        type: 'narrative',
        support: 'gm_decision',
        prompt: utility,
        summary: `Spielleitung entscheidet: ${utility}`,
      });
      break;
    }
    case 'B':
    case 'R': {
      const boonKind = typeof p.boon === 'string' ? p.boon : 'advantage';
      const opportunities = typeof p.opportunities === 'number' ? p.opportunities : 1;
      const scope = typeof p.check_scope === 'string' ? p.check_scope : 'passende Probe';
      steps.push({
        id: `${baseId}-boon`,
        type: 'boon',
        support: 'gm_decision',
        boonKind,
        opportunities,
        scope,
        summary: `Boon (${boonKind}) für ${scope} — Spielleitung bestätigt Auslöser`,
      });
      break;
    }
    case 'V': {
      steps.push({
        id: `${baseId}-shift`,
        type: 'narrative',
        support: 'gm_decision',
        prompt: raw.effect ?? 'Williges Verschieben oder Zug-Tausch im Rahmen der Szene.',
        summary: `Positions-/Zugwirkung (Spielleitung prüft Lage)`,
      });
      break;
    }
    case 'P': {
      const benefit = typeof p.benefit === 'string' ? p.benefit : (raw.effect ?? 'Passiver Bonus');
      steps.push({
        id: `${baseId}-passive`,
        type: 'narrative',
        support: 'gm_decision',
        prompt: benefit,
        summary: `Passiver Vorteil: ${benefit}`,
      });
      break;
    }
    case 'H': {
      const formula = typeof p.healing === 'string' ? p.healing : '';
      if (!formula) {
        steps.push({
          id: `${baseId}-heal-err`,
          type: 'unsupported_placeholder',
          support: 'unsupported',
          reason: 'Missing healing formula in catalog entry.',
          rawKind: raw.kind,
          summary: 'Fehlende Heilungsformel',
        });
      } else {
        steps.push({
          id: `${baseId}-heal`,
          type: 'heal',
          support: 'auto',
          formula,
          critIncreasesHealing: false,
          sharedPerTargetLimit: true,
          summary: `${formula} Heilung (1 Katalogheilung je Ziel/Szene)`,
        });
      }
      break;
    }
    case 'X': {
      const condition = typeof p.cleanse === 'string' ? p.cleanse : 'Zustand';
      steps.push({
        id: `${baseId}-cleanse`,
        type: 'apply_condition',
        support: 'auto',
        condition,
        maxDurationRounds: null,
        cleanse: true,
        summary: `Zustand „${condition}“ beenden`,
      });
      break;
    }
    case 'S': {
      const formula = typeof p.damage === 'string' ? p.damage : '';
      const damageTag = typeof p.damage_tag === 'string' ? p.damage_tag : 'spirituell';
      steps.push({
        id: `${baseId}-summon`,
        type: 'summon',
        support: 'gm_decision',
        maxCommands: typeof p.max_commands === 'number' ? p.max_commands : 2,
        autonomousActions: typeof p.autonomous_actions === 'number' ? p.autonomous_actions : 0,
        commandActionType: 'main',
        maintained: p.maintained !== false,
        signaturePerCommand: p.signature_per_command !== false,
        summary: 'Stellvertreter beschwören (keine eigene Initiative, Spielleitung prüft Position)',
      });
      if (formula) {
        steps.push({
          id: `${baseId}-summon-dmg`,
          type: 'damage',
          support: 'auto',
          formula,
          damageType: DAMAGE_TAG_MAP[damageTag] ?? 'custom',
          mode: 'replacement',
          doubleDiceOnlyOnCrit: true,
          summary: `Befehlsangriff: ${formula} ${damageTag} Schaden`,
        });
      }
      break;
    }
    default: {
      steps.push({
        id: `${baseId}-unsupported`,
        type: 'unsupported_placeholder',
        support: 'unsupported',
        reason: `Unrecognized catalog kind "${raw.kind}".`,
        rawKind: raw.kind,
        summary: `Nicht unterstützte Katalogart: ${raw.kind}`,
      });
    }
  }

  return steps;
}

function mapVariants(raw?: Readonly<Record<string, RawCatalogVariant>>): readonly HomebrewEntryVariant[] {
  const settings: readonly ('fantasy' | 'gegenwart' | 'scifi')[] = ['fantasy', 'gegenwart', 'scifi'];
  const out: HomebrewEntryVariant[] = [];
  for (const setting of settings) {
    const item = raw?.[setting];
    if (!item) continue;
    out.push({
      setting,
      name: item.name ?? setting,
      gates: mapGates(item.gates),
      interpretation: item.interpretation ?? '',
    });
  }
  return out;
}

function mergeMostPermissiveBaseGates(variants: readonly HomebrewEntryVariant[]): HomebrewWorldGates {
  if (variants.length === 0) {
    return {
      magicMin: 0,
      technologyMin: 0,
      requiresBinding: false,
      extraordinaryBiology: false,
      fictionApproval: true,
    };
  }
  return {
    magicMin: Math.min(...variants.map((v) => v.gates.magicMin)),
    technologyMin: Math.min(...variants.map((v) => v.gates.technologyMin)),
    requiresBinding: variants.some((v) => v.gates.requiresBinding),
    extraordinaryBiology: variants.some((v) => v.gates.extraordinaryBiology),
    fictionApproval: variants.some((v) => v.gates.fictionApproval),
  };
}

export function importCoreAbilityCatalogV01(
  raw: RawCoreCatalogJson,
  sourceMeta: CatalogImportSourceMeta = CORE_CATALOG_V01_SOURCE_META,
): ImportedCoreCatalog {
  const fixedCoreAbilities: HomebrewFixedCoreAbility[] = raw.fixed_core_abilities.map((item) => ({
    id: item.id,
    source: item.source,
    name: item.name,
    effect: item.effect,
    rank: item.rank,
    fixed: true,
  }));
  const fixedIds = new Set(fixedCoreAbilities.map((item) => item.id));

  const entries: HomebrewEntry[] = raw.abilities.map((ability) => {
    const variants = mapVariants(ability.variants);
    const range = mapRange(ability.range_m);
    const effects = mapEffects(ability);
    const support = deriveEntrySupportTier(effects);
    const limitLabel = ability.limit ?? '1× pro Szene';
    const maxUsesPerScene = limitLabel.includes('1×') || limitLabel.includes('einmal') || limitLabel.includes('maximal 1')
      ? 1
      : null;

    return {
      id: ability.id,
      kind: 'ability',
      name: ability.name,
      icon: ICON_BY_KIND[ability.kind] ?? 'sparkle',
      source: ability.source,
      sourceType: mapSourceType(ability.source_type),
      rank: ability.rank,
      rankName: ability.rank_name,
      minimumLevel: ability.minimum_level,
      minimumLowerSourceAbilities: ability.minimum_lower_source_abilities,
      catalogCode: ability.kind,
      fixedCore: false,
      readOnlyBuiltin: true,
      origin: {
        kind: 'core_catalog',
        sourceEntryId: ability.id,
        sourceName: ability.name,
        catalogSourceVersion: raw.schema_version,
        catalogSourceSha: sourceMeta.sourceCommitSha,
      },
      narrativeText: ability.effect ?? '',
      failureText: ability.failure ?? 'Kein Effekt; Einsatz zählt als verbraucht.',
      scalingText: ability.scaling ?? '',
      requirements: [...(ability.requirements ?? [])],
      tags: [ability.source, ability.source_type, `rank:${ability.rank}`, `kind:${ability.kind}`],
      references: [],
      trigger: {
        phase:
          ability.action === 'Reaktion'
            ? 'reaction'
            : ability.action === 'Passiv'
              ? 'passive'
              : ability.action === 'Erkundungsaktion'
                ? 'exploration'
                : 'own_turn',
        description: ability.trigger ?? 'Eigener Zug, bei plausibler Reichweite und Zugang.',
      },
      cost: {
        actionType: ACTION_MAP[ability.action] ?? 'main',
        limitLabel,
        maxUsesPerScene,
        signature: ability.signature === true,
        consumeOnFailure: ability.check !== null && ability.check !== undefined,
        maintained: ability.duration?.includes('aufrechterhalten') === true,
      },
      target: {
        group: TARGET_GROUP_MAP[ability.target_group ?? ''] ?? 'hostile_or_object',
        count: typeof ability.target_count === 'number' ? ability.target_count : 1,
        rangeLabel: range.label,
        rangeMeters: range.meters,
      },
      check: mapCheck(ability.check, ability.check_description),
      effects,
      duration: mapDuration(ability.duration),
      gates: mergeMostPermissiveBaseGates(variants),
      variants,
      support,
    };
  });

  const entryById = new Map<string, HomebrewEntry>();
  let fixedCoreDuplicates = 0;
  let variantsImported = 0;
  let autoCount = 0;
  let gmDecisionCount = 0;
  let unsupportedCount = 0;
  const incompleteEntryIds: string[] = [];

  for (const entry of entries) {
    entryById.set(entry.id, entry);
    if (fixedIds.has(entry.id)) fixedCoreDuplicates += 1;
    variantsImported += entry.variants.length;
    if (entry.support === 'unsupported') {
      unsupportedCount += 1;
      incompleteEntryIds.push(entry.id);
    } else if (entry.support === 'gm_decision') {
      gmDecisionCount += 1;
    } else {
      autoCount += 1;
    }
  }

  const paths: HomebrewExamplePath[] = raw.profiles.map((profile) => ({
    id: profile.id,
    name: profile.name,
    world:
      profile.world === 'fantasy' || profile.world === 'gegenwart' || profile.world === 'scifi'
        ? profile.world
        : 'fantasy',
    archetype: profile.archetype,
    essence: profile.essence,
    abilityPath: profile.ability_path,
    availablePool: [...profile.available_pool],
    recommendedSkills: [...profile.recommended_skills],
    focus: profile.focus,
  }));

  const pathIssues: CoreCatalogPathValidationIssue[] = [];
  let pathsValid = 0;

  for (const path of paths) {
    const pool = new Set(path.availablePool);
    const chosenBySource = new Map<string, HomebrewEntry[]>();
    const chosenIds = new Set<string>();
    const levels = Object.keys(path.abilityPath)
      .map((k) => Number.parseInt(k, 10))
      .filter((n) => Number.isFinite(n))
      .sort((a, b) => a - b);

    let isPathValid = true;
    for (const level of levels) {
      const picks = path.abilityPath[String(level)] ?? [];
      for (const pick of picks) {
        if (fixedIds.has(pick.id)) {
          if (level !== 1) {
            isPathValid = false;
            pathIssues.push({
              pathId: path.id,
              level,
              abilityId: pick.id,
              code: 'fixed_core_wrong_level',
              message: `Fixed core ability "${pick.id}" should only appear at level 1.`,
            });
          }
          if (chosenIds.has(pick.id)) {
            isPathValid = false;
            pathIssues.push({
              pathId: path.id,
              level,
              abilityId: pick.id,
              code: 'duplicate_fixed_core',
              message: `Fixed core ability "${pick.id}" assigned twice in path "${path.id}".`,
            });
          }
          chosenIds.add(pick.id);
          continue;
        }

        const entry = entryById.get(pick.id);
        if (!entry) {
          isPathValid = false;
          pathIssues.push({
            pathId: path.id,
            level,
            abilityId: pick.id,
            code: 'unknown_ability',
            message: `Path "${path.id}" references missing ability "${pick.id}".`,
          });
          continue;
        }
        if (!pool.has(pick.id)) {
          isPathValid = false;
          pathIssues.push({
            pathId: path.id,
            level,
            abilityId: pick.id,
            code: 'outside_available_pool',
            message: `Ability "${pick.id}" at level ${level} is outside available pool of "${path.id}".`,
          });
        }
        const minLevel = RANK_MIN_LEVELS[entry.rank] ?? 1;
        if (level < minLevel) {
          isPathValid = false;
          pathIssues.push({
            pathId: path.id,
            level,
            abilityId: pick.id,
            code: 'rank_min_level_violated',
            message: `Ability "${pick.id}" (rank ${entry.rank}) requires level ${minLevel}, picked at ${level}.`,
          });
        }
        const minLower = RANK_MIN_LOWER_SOURCE[entry.rank] ?? 0;
        const priorFromSource = (chosenBySource.get(entry.source) ?? []).filter(
          (prior) => prior.rank < entry.rank,
        ).length;
        if (priorFromSource < minLower) {
          isPathValid = false;
          pathIssues.push({
            pathId: path.id,
            level,
            abilityId: pick.id,
            code: 'lower_source_prereq_violated',
            message: `Ability "${pick.id}" requires ${minLower} lower "${entry.source}" abilities, had ${priorFromSource}.`,
          });
        }
        const list = chosenBySource.get(entry.source) ?? [];
        list.push(entry);
        chosenBySource.set(entry.source, list);
        chosenIds.add(pick.id);
      }
    }
    if (isPathValid) pathsValid += 1;
  }

  const coverage: CoreCatalogCoverageReport = {
    catalogVersion: raw.schema_version,
    sourceRepo: sourceMeta.sourceRepo,
    sourcePath: sourceMeta.sourcePath,
    sourceCommitSha: sourceMeta.sourceCommitSha,
    sourceBlobSha: sourceMeta.sourceBlobSha,
    mechanicsExpected: raw.abilities.length,
    mechanicsImported: entries.length,
    variantsExpected: raw.abilities.length * 3,
    variantsImported,
    pathsExpected: paths.length,
    pathsValidated: paths.length,
    pathsValid,
    fixedCoreCount: fixedCoreAbilities.length,
    fixedCoreDuplicates,
    supportCounts: {
      auto: autoCount,
      gmDecision: gmDecisionCount,
      unsupported: unsupportedCount,
    },
    incompleteEntryIds,
    pathIssues,
    coverageComplete:
      entries.length === 150 &&
      variantsImported === 450 &&
      paths.length === 75 &&
      pathsValid === 75 &&
      fixedCoreAbilities.length === 5 &&
      fixedCoreDuplicates === 0 &&
      unsupportedCount === 0,
  };

  return {
    schemaVersion: raw.schema_version,
    status: raw.status,
    sourceRepo: sourceMeta.sourceRepo,
    sourcePath: sourceMeta.sourcePath,
    sourceCommitSha: sourceMeta.sourceCommitSha,
    sourceBlobSha: sourceMeta.sourceBlobSha,
    fixedCoreAbilities,
    entries,
    paths,
    coverage,
  };
}

export function cloneCatalogEntryToPack(
  catalogEntry: HomebrewEntry,
  overrides: {
    readonly id: string;
    readonly name?: string;
    readonly narrativeText?: string;
    readonly catalogVersion?: string;
    readonly catalogCommitSha?: string;
  },
): HomebrewEntry {
  return {
    ...catalogEntry,
    id: overrides.id,
    name: overrides.name ?? `${catalogEntry.name} (Kopie)`,
    narrativeText: overrides.narrativeText ?? catalogEntry.narrativeText,
    readOnlyBuiltin: false,
    fixedCore: false,
    origin: {
      kind: 'template_copy',
      sourceEntryId: catalogEntry.origin.sourceEntryId ?? catalogEntry.id,
      sourceName: catalogEntry.origin.sourceName ?? catalogEntry.name,
      catalogSourceVersion:
        overrides.catalogVersion ?? catalogEntry.origin.catalogSourceVersion ?? '0.1.0-playtest',
      catalogSourceSha:
        overrides.catalogCommitSha ?? catalogEntry.origin.catalogSourceSha ?? CORE_CATALOG_V01_SOURCE_META.sourceCommitSha,
    },
    references: [...catalogEntry.references],
    requirements: [...catalogEntry.requirements],
    tags: [...catalogEntry.tags, 'homebrew-copy'],
    effects: catalogEntry.effects.map((effect, idx) => ({
      ...effect,
      id: `${overrides.id}-fx-${idx + 1}`,
    })),
    variants: catalogEntry.variants.map((variant) => ({
      ...variant,
      gates: { ...variant.gates },
    })),
    trigger: { ...catalogEntry.trigger },
    cost: { ...catalogEntry.cost },
    target: { ...catalogEntry.target },
    check: { ...catalogEntry.check },
    duration: { ...catalogEntry.duration },
    gates: { ...catalogEntry.gates },
    support: deriveEntrySupportTier(catalogEntry.effects),
  };
}
