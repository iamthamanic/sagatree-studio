/**
 * Deterministic preview evaluation & rule text formatter for Homebrew (HB-01 / HB-03).
 * Location: src/domains/homebrew/execution.ts
 *
 * Uses the canonical RulesetPackage from src/domains/rules/kernel/ (ZERO second dice engine).
 * Purely read-only — never mutates live character or session records.
 */
import { parseDiceFormula } from '../rules/kernel/dice.ts';
import { defaultRulesetRegistry } from '../rules/kernel/registry.ts';
import { createSeededRng } from '../rules/kernel/rng.ts';
import type {
  HomebrewEntry,
  HomebrewModifierBreakdown,
  HomebrewPreviewBlockReason,
  HomebrewPreviewRequest,
  HomebrewPreviewResult,
  HomebrewResistanceKey,
  HomebrewTestCharacter,
  HomebrewTestWorldProfile,
} from './types.ts';
import { deriveEntrySupportTier } from './validation.ts';

export const DEFAULT_TEST_WORLD_PROFILES: readonly HomebrewTestWorldProfile[] = Object.freeze([
  {
    id: 'fantasy',
    nameDe: 'Fantasy (Magie 2 · Technik 2)',
    nameEn: 'Fantasy (Magic 2 · Tech 2)',
    setting: 'fantasy',
    magic: 2,
    technology: 2,
    binding: true,
    extraordinaryBiology: true,
    fictionApproved: true,
  },
  {
    id: 'gegenwart_urban',
    nameDe: 'Gegenwart Urban Fantasy (Magie 1 · Technik 3)',
    nameEn: 'Modern Urban Fantasy (Magic 1 · Tech 3)',
    setting: 'gegenwart',
    magic: 1,
    technology: 3,
    binding: true,
    extraordinaryBiology: true,
    fictionApproved: true,
  },
  {
    id: 'gegenwart_no_magic',
    nameDe: 'Gegenwart ohne Magie (Magie 0 · Realismus)',
    nameEn: 'Modern No-Magic (Magic 0 · Realism)',
    setting: 'gegenwart',
    magic: 0,
    technology: 3,
    binding: false,
    extraordinaryBiology: false,
    fictionApproved: false,
  },
  {
    id: 'scifi_hard',
    nameDe: 'Hard Sci-Fi (Magie 0 · Technik 4)',
    nameEn: 'Hard Sci-Fi (Magic 0 · Tech 4)',
    setting: 'scifi',
    magic: 0,
    technology: 4,
    binding: false,
    extraordinaryBiology: false,
    fictionApproved: true,
  },
]);

export const DEFAULT_TEST_CHARACTERS: readonly HomebrewTestCharacter[] = Object.freeze([
  {
    id: 'mira-lvl6',
    name: 'Mira (Stufe 6 · Geisterjägerin)',
    level: 6,
    attributes: {
      strength: 1,
      dexterity: 2,
      endurance: 2,
      mind: 1,
      perception: 3,
      charisma: 1,
    },
    skills: {
      survival: 2,
      melee: 1,
      awareness: 2,
      insight: 1,
      investigation: 1,
      stealth: 2,
      medicine: 1,
      technology: 0,
    },
    globalExperienceBonus: 2,
    applicableExperienceBonus: 2,
    learnedEntryIds: [],
    resistances: {
      defense: 13,
      body: 13,
      reflex: 14,
      mind: 14,
      maneuver: 13,
      target_number: 15,
    },
  },
  {
    id: 'oren-lvl1',
    name: 'Oren (Stufe 1 · Novize)',
    level: 1,
    attributes: {
      strength: 2,
      dexterity: 1,
      endurance: 2,
      mind: 1,
      perception: 1,
      charisma: 0,
    },
    skills: {
      melee: 2,
      athletics: 2,
      awareness: 1,
      survival: 1,
      medicine: 0,
      technology: 0,
    },
    globalExperienceBonus: 1,
    applicableExperienceBonus: 1,
    learnedEntryIds: [],
    resistances: {
      defense: 13,
      body: 13,
      reflex: 12,
      mind: 11,
      maneuver: 13,
      target_number: 15,
    },
  },
]);

const ATTRIBUTE_LABEL_DE: Readonly<Record<string, string>> = Object.freeze({
  strength: 'Stärke',
  dexterity: 'Geschicklichkeit',
  endurance: 'Ausdauer',
  mind: 'Verstand',
  perception: 'Wahrnehmung',
  charisma: 'Charisma',
});

const SKILL_LABEL_DE: Readonly<Record<string, string>> = Object.freeze({
  athletics: 'Athletik',
  acrobatics: 'Akrobatik',
  sleight: 'Fingerfertigkeit',
  stealth: 'Heimlichkeit',
  melee: 'Nahkampf',
  ranged: 'Fernkampf',
  awareness: 'Aufmerksamkeit',
  insight: 'Menschenkenntnis',
  survival: 'Überleben',
  investigation: 'Ermitteln',
  knowledge: 'Wissen',
  technology: 'Technik',
  medicine: 'Medizin',
  driving: 'Fortbewegungsmittel',
  intimidation: 'Einschüchtern',
  deception: 'Täuschen',
  persuasion: 'Überzeugen',
  performance: 'Auftreten',
});

const RESISTANCE_LABEL_DE: Readonly<Record<HomebrewResistanceKey, string>> = Object.freeze({
  defense: 'Verteidigung',
  body: 'Körperwiderstand',
  reflex: 'Reflexwiderstand',
  mind: 'Geistwiderstand',
  maneuver: 'Manöverwiderstand',
  target_number: 'Zielwert',
});

const ACTION_LABEL_DE: Readonly<Record<HomebrewEntry['cost']['actionType'], string>> = Object.freeze({
  main: 'Hauptaktion',
  move: 'Bewegung',
  interaction: 'Interaktion',
  reaction: 'Reaktion',
  passive: 'Passiv',
  exploration: 'Erkundungsaktion',
});

const ACTION_LABEL_EN: Readonly<Record<HomebrewEntry['cost']['actionType'], string>> = Object.freeze({
  main: 'Main Action',
  move: 'Movement',
  interaction: 'Interaction',
  reaction: 'Reaction',
  passive: 'Passive',
  exploration: 'Exploration Action',
});

function resolveAttributeKey(raw: string | undefined): string {
  if (!raw) return 'perception';
  const normalized = raw.trim().toLowerCase();
  if (normalized.includes('stärke') || normalized === 'strength') return 'strength';
  if (normalized.includes('geschick') || normalized === 'dexterity') return 'dexterity';
  if (normalized.includes('ausdauer') || normalized === 'endurance') return 'endurance';
  if (normalized.includes('verstand') || normalized === 'mind') return 'mind';
  if (normalized.includes('wahrnehmung') || normalized === 'perception') return 'perception';
  if (normalized.includes('charisma')) return 'charisma';
  return normalized;
}

function resolveSkillKey(raw: string | undefined): string | null {
  if (!raw) return null;
  const normalized = raw.trim().toLowerCase();
  const entries = Object.entries(SKILL_LABEL_DE);
  for (const [key, label] of entries) {
    if (normalized === key || normalized === label.toLowerCase()) return key;
  }
  return normalized;
}

function checkWorldGates(
  entry: HomebrewEntry,
  world: HomebrewTestWorldProfile,
): HomebrewPreviewBlockReason[] {
  const reasons: HomebrewPreviewBlockReason[] = [];
  if (world.magic < entry.gates.magicMin) {
    reasons.push({
      code: 'world_magic_too_low',
      messageDe: `Weltprofil „${world.nameDe}“ hat Magiestufe ${world.magic} (benötigt mindestens ${entry.gates.magicMin}).`,
      messageEn: `World profile "${world.nameEn}" has magic level ${world.magic} (requires at least ${entry.gates.magicMin}).`,
    });
  }
  if (world.technology < entry.gates.technologyMin) {
    reasons.push({
      code: 'world_technology_too_low',
      messageDe: `Weltprofil „${world.nameDe}“ hat Technikstufe ${world.technology} (benötigt mindestens ${entry.gates.technologyMin}).`,
      messageEn: `World profile "${world.nameEn}" has technology level ${world.technology} (requires at least ${entry.gates.technologyMin}).`,
    });
  }
  if (entry.gates.requiresBinding && !world.binding) {
    reasons.push({
      code: 'world_binding_disabled',
      messageDe: `Weltprofil „${world.nameDe}“ erlaubt keine Bindungsquellen.`,
      messageEn: `World profile "${world.nameEn}" does not allow bound sources.`,
    });
  }
  if (entry.gates.extraordinaryBiology && !world.extraordinaryBiology) {
    reasons.push({
      code: 'world_biology_disabled',
      messageDe: `Weltprofil „${world.nameDe}“ schließt außergewöhnliche Biologie aus.`,
      messageEn: `World profile "${world.nameEn}" excludes extraordinary biology.`,
    });
  }
  return reasons;
}

function rollDamageFormulaDeterministic(
  formula: string,
  doubledDiceForCrit: boolean,
  rng: () => number,
  explicitRolls?: readonly number[],
): {
  readonly appliedFormula: string;
  readonly rolls: readonly number[];
  readonly modifier: number;
  readonly total: number;
} {
  const parsed = parseDiceFormula(formula);
  const diceCount = doubledDiceForCrit ? parsed.count * 2 : parsed.count;
  const keepHighest =
    parsed.keepHighest !== undefined
      ? (doubledDiceForCrit ? parsed.keepHighest * 2 : parsed.keepHighest)
      : undefined;
  const keepLowest =
    parsed.keepLowest !== undefined
      ? (doubledDiceForCrit ? parsed.keepLowest * 2 : parsed.keepLowest)
      : undefined;
  const keepPart =
    keepHighest !== undefined
      ? `kh${keepHighest}`
      : keepLowest !== undefined
        ? `kl${keepLowest}`
        : '';
  const modPart = parsed.modifier > 0 ? `+${parsed.modifier}` : parsed.modifier < 0 ? `${parsed.modifier}` : '';
  const appliedFormula = `${diceCount}d${parsed.sides}${keepPart}${modPart}`;

  let rolls: number[];
  if (explicitRolls && explicitRolls.length > 0) {
    const rawRolls = Array.from({ length: diceCount }, (_, idx) => {
      const value = explicitRolls[idx];
      if (typeof value === 'number' && Number.isFinite(value)) {
        return Math.min(parsed.sides, Math.max(1, Math.trunc(value)));
      }
      return Math.floor(rng() * parsed.sides) + 1;
    });
    if (keepHighest !== undefined) {
      rolls = [...rawRolls].sort((a, b) => b - a).slice(0, keepHighest);
    } else if (keepLowest !== undefined) {
      rolls = [...rawRolls].sort((a, b) => a - b).slice(0, keepLowest);
    } else {
      rolls = rawRolls;
    }
  } else {
    const rolled = defaultRulesetRegistry.get('sagatree-core').dice.rollFormula(appliedFormula, rng);
    rolls = [...rolled.keptRolls];
  }

  const subtotal = rolls.reduce((sum, val) => sum + val, 0);
  return {
    appliedFormula,
    rolls,
    modifier: parsed.modifier,
    total: subtotal + parsed.modifier,
  };
}

export function evaluateHomebrewEntryPreview(request: HomebrewPreviewRequest): HomebrewPreviewResult {
  const { pack, entryId, character, worldProfile } = request;
  const originalEntry = pack.entries.find((item) => item.id === entryId);
  const usedBefore = Math.max(0, Math.trunc(request.usedCount ?? 0));

  if (!originalEntry) {
    return {
      entryId,
      entryName: entryId,
      resolvedEntryId: entryId,
      resolvedViaItemRef: false,
      support: 'unsupported',
      blocked: true,
      blockReasons: [
        {
          code: 'target_entry_missing',
          messageDe: `Eintrag „${entryId}“ wurde im Paket nicht gefunden.`,
          messageEn: `Entry "${entryId}" was not found in pack.`,
        },
      ],
      isTestOnly: true,
      liveDataMutated: false,
      usedBefore,
      usedAfter: usedBefore,
      maxUsesPerScene: null,
      roll: null,
      damage: null,
      gmDecisionTasks: [],
      unsupportedReasons: [],
    };
  }

  const blockReasons: HomebrewPreviewBlockReason[] = [];
  let resolvedEntry = originalEntry;
  let resolvedViaItemRef = false;

  const itemRef = originalEntry.effects.find((effect) => effect.type === 'item_ability_ref');
  if (itemRef && itemRef.type === 'item_ability_ref') {
    const targetEntry = pack.entries.find((item) => item.id === itemRef.targetEntryId);
    if (!targetEntry) {
      blockReasons.push({
        code: 'target_entry_missing',
        messageDe: `Verknüpfte Fähigkeit „${itemRef.targetEntryId}“ fehlt im Paket.`,
        messageEn: `Referenced ability "${itemRef.targetEntryId}" is missing from pack.`,
      });
    } else {
      resolvedEntry = targetEntry;
      resolvedViaItemRef = true;
      if (
        character.learnedEntryIds.length > 0 &&
        !character.learnedEntryIds.includes(targetEntry.id)
      ) {
        blockReasons.push({
          code: 'target_ability_not_learned',
          messageDe: `${character.name} hat „${targetEntry.name}“ noch nicht erlernt.`,
          messageEn: `${character.name} has not learned "${targetEntry.name}" yet.`,
        });
      }
      if (
        character.learnedEntryIds.length === 0 &&
        !itemRef.ownChargeCount
      ) {
        blockReasons.push({
          code: 'target_ability_not_learned',
          messageDe: `Zugriff über „${originalEntry.name}“ erfordert, dass ${character.name} „${targetEntry.name}“ erlernt hat.`,
          messageEn: `Access via "${originalEntry.name}" requires ${character.name} to have learned "${targetEntry.name}".`,
        });
      }
    }
  }

  const support = deriveEntrySupportTier(resolvedEntry.effects);
  const gmDecisionTasks = resolvedEntry.effects
    .filter((effect) => effect.support === 'gm_decision')
    .map((effect) => (effect.type === 'narrative' ? effect.prompt : effect.summary));
  const unsupportedReasons = resolvedEntry.effects
    .filter((effect) => effect.type === 'unsupported_placeholder')
    .map((effect) => (effect.type === 'unsupported_placeholder' ? effect.reason : effect.summary));

  if (support === 'unsupported') {
    blockReasons.push({
      code: 'unsupported_rule',
      messageDe: 'Dieser Eintrag enthält eine technisch noch nicht unterstützte Regelwirkung.',
      messageEn: 'This entry includes a rule effect that is not yet supported.',
    });
  }

  if (resolvedEntry.kind === 'ability' && character.level < resolvedEntry.minimumLevel) {
    blockReasons.push({
      code: 'level_too_low',
      messageDe: `Stufe ${character.level} liegt unter der Mindeststufe ${resolvedEntry.minimumLevel}.`,
      messageEn: `Level ${character.level} is below minimum level ${resolvedEntry.minimumLevel}.`,
    });
  }

  blockReasons.push(...checkWorldGates(resolvedEntry, worldProfile));

  const maxUsesPerScene =
    resolvedViaItemRef && itemRef && itemRef.type === 'item_ability_ref' && !itemRef.shareUsageCounter
      ? itemRef.ownChargeCount
      : resolvedEntry.cost.maxUsesPerScene;

  if (maxUsesPerScene !== null && usedBefore >= maxUsesPerScene) {
    blockReasons.push({
      code: 'limit_exhausted',
      messageDe: `Szenenlimit erschöpft (${usedBefore}/${maxUsesPerScene}).`,
      messageEn: `Scene limit exhausted (${usedBefore}/${maxUsesPerScene}).`,
    });
  }

  if (blockReasons.length > 0) {
    return {
      entryId: originalEntry.id,
      entryName: originalEntry.name,
      resolvedEntryId: resolvedEntry.id,
      resolvedViaItemRef,
      support,
      blocked: true,
      blockReasons,
      isTestOnly: true,
      liveDataMutated: false,
      usedBefore,
      usedAfter: usedBefore,
      maxUsesPerScene,
      roll: null,
      damage: null,
      gmDecisionTasks,
      unsupportedReasons,
    };
  }

  const ruleset = defaultRulesetRegistry.get(pack.manifest.rulesetKey);
  const activeRng = request.rng ?? createSeededRng(1502);

  if (resolvedEntry.check.kind === 'none') {
    const consume = resolvedEntry.cost.maxUsesPerScene !== null ? 1 : 0;
    return {
      entryId: originalEntry.id,
      entryName: originalEntry.name,
      resolvedEntryId: resolvedEntry.id,
      resolvedViaItemRef,
      support,
      blocked: false,
      blockReasons: [],
      isTestOnly: true,
      liveDataMutated: false,
      usedBefore,
      usedAfter: usedBefore + consume,
      maxUsesPerScene,
      roll: null,
      damage: null,
      gmDecisionTasks,
      unsupportedReasons,
    };
  }

  const attrKey = resolveAttributeKey(resolvedEntry.check.attribute);
  const attrValue = character.attributes[attrKey] ?? 0;
  const skillKey = resolveSkillKey(resolvedEntry.skillKey ?? resolvedEntry.check.skill);
  const isPowerCheck = resolvedEntry.check.kind === 'power';
  const skillValue = isPowerCheck || !skillKey ? 0 : (character.skills[skillKey] ?? 0);
  const ebValue = isPowerCheck ? character.globalExperienceBonus : character.applicableExperienceBonus;

  const modifyProbeEffect = resolvedEntry.effects.find((effect) => effect.type === 'modify_probe');
  const specBonus =
    resolvedEntry.check.specializationAllowed &&
    modifyProbeEffect?.type === 'modify_probe' &&
    (!modifyProbeEffect.situational || request.situationalConfirmed === true)
      ? Math.min(2, Math.max(0, modifyProbeEffect.bonus))
      : 0;

  const breakdown: HomebrewModifierBreakdown[] = [
    {
      labelDe: ATTRIBUTE_LABEL_DE[attrKey] ?? attrKey,
      labelEn: attrKey,
      value: attrValue,
      source: 'attribute',
    },
  ];
  if (!isPowerCheck && skillKey) {
    breakdown.push({
      labelDe: SKILL_LABEL_DE[skillKey] ?? skillKey,
      labelEn: skillKey,
      value: skillValue,
      source: 'skill',
    });
  }
  breakdown.push({
    labelDe: isPowerCheck ? 'Globaler EB' : 'Anwendbarer EB',
    labelEn: isPowerCheck ? 'Global EB' : 'Applicable EB',
    value: ebValue,
    source: 'experience_bonus',
  });
  if (specBonus > 0) {
    breakdown.push({
      labelDe: 'Spezialisierung (situativ)',
      labelEn: 'Specialization (situational)',
      value: specBonus,
      source: 'specialization',
    });
  }

  const resistanceKey: HomebrewResistanceKey = resolvedEntry.check.resistance ?? 'target_number';
  const target =
    typeof request.targetResistance === 'number' && Number.isFinite(request.targetResistance)
      ? Math.trunc(request.targetResistance)
      : (resolvedEntry.check.targetNumber ?? character.resistances[resistanceKey] ?? 15);

  const mode = request.mode ?? 'normal';
  const naturals: number[] =
    typeof request.d20Natural === 'number' && Number.isFinite(request.d20Natural)
      ? mode === 'normal'
        ? [Math.min(20, Math.max(1, Math.trunc(request.d20Natural)))]
        : [
            Math.min(20, Math.max(1, Math.trunc(request.d20Natural))),
            Math.min(20, Math.max(1, Math.trunc(request.d20Natural))),
          ]
      : mode === 'normal'
        ? [Math.floor(activeRng() * 20) + 1]
        : [Math.floor(activeRng() * 20) + 1, Math.floor(activeRng() * 20) + 1];

  const probe = ruleset.dice.resolveProbeFromDice({
    profile: {
      attribute: attrValue,
      skill: skillValue,
      experienceBonus: ebValue,
      specialization: specBonus,
    },
    target,
    mode,
    naturals,
    trained: skillValue > 0,
  });

  const succeeded = probe.grade === 'success' || probe.grade === 'crit-success';
  const isCrit = probe.grade === 'crit-success';
  const damageEffect = resolvedEntry.effects.find((effect) => effect.type === 'damage');
  let damage: HomebrewPreviewResult['damage'] = null;
  if (succeeded && damageEffect && damageEffect.type === 'damage') {
    const rolledDamage = rollDamageFormulaDeterministic(
      damageEffect.formula,
      isCrit && damageEffect.doubleDiceOnlyOnCrit,
      activeRng,
      request.damageRolls,
    );
    damage = {
      formula: damageEffect.formula,
      appliedFormula: rolledDamage.appliedFormula,
      rolls: rolledDamage.rolls,
      modifier: rolledDamage.modifier,
      total: rolledDamage.total,
      damageType: damageEffect.damageType,
      doubledDiceForCrit: isCrit && damageEffect.doubleDiceOnlyOnCrit,
    };
  }

  const consumesUse =
    maxUsesPerScene !== null && (succeeded || resolvedEntry.cost.consumeOnFailure);

  return {
    entryId: originalEntry.id,
    entryName: originalEntry.name,
    resolvedEntryId: resolvedEntry.id,
    resolvedViaItemRef,
    support,
    blocked: false,
    blockReasons: [],
    isTestOnly: true,
    liveDataMutated: false,
    usedBefore,
    usedAfter: usedBefore + (consumesUse ? 1 : 0),
    maxUsesPerScene,
    roll: {
      formula: probe.flatBonus >= 0 ? `W20+${probe.flatBonus}` : `W20${probe.flatBonus}`,
      natural: probe.natural,
      flatBonus: probe.flatBonus,
      total: probe.total,
      target,
      grade: probe.grade,
      breakdown,
    },
    damage,
    gmDecisionTasks,
    unsupportedReasons,
  };
}

export function formatHomebrewRuleSummary(entry: HomebrewEntry, locale: 'de' | 'en' = 'de'): string {
  const action = locale === 'de' ? ACTION_LABEL_DE[entry.cost.actionType] : ACTION_LABEL_EN[entry.cost.actionType];
  const parts: string[] = [action];

  if (entry.cost.limitLabel) {
    parts.push(entry.cost.limitLabel);
  }
  if (entry.target.rangeLabel) {
    parts.push(locale === 'de' ? `Reichweite: ${entry.target.rangeLabel}` : `Range: ${entry.target.rangeLabel}`);
  }
  if (entry.check.kind !== 'none') {
    const resistance =
      entry.check.resistance && locale === 'de'
        ? RESISTANCE_LABEL_DE[entry.check.resistance]
        : (entry.check.resistance ?? '');
    parts.push(
      locale === 'de'
        ? `Probe gegen ${resistance || `ZW ${entry.check.targetNumber ?? 15}`}`
        : `Check vs ${resistance || `TN ${entry.check.targetNumber ?? 15}`}`,
    );
  }
  for (const effect of entry.effects) {
    parts.push(effect.summary);
  }
  return parts.join(' · ');
}
