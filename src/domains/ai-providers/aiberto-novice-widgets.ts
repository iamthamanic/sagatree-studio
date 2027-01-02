/**
 * aiberto-novice-widgets — exact probe probability math, interactive roll-calculator payload,
 * visual rule guide block & Build-Check diagnostic builder (Issue #1566 Slice 2 & 3).
 * Location: src/domains/ai-providers/aiberto-novice-widgets.ts
 *
 * Pure domain module: no React, no DOM/window, no HTTP.
 */
import {
  listRecommendedCoreAbilities,
} from '../rulebook/knowledge';
import {
  PROBE_GRADES,
  resolveProbeGrade,
} from '../rules/sagatree/probe';
import {
  computeSagaTreeAppliedExperienceBonus,
} from '../rules/sagatree/derived-stats/core-formulas';
import { carryCapacity as computeCarryCapacity } from '../rules/sagatree/items/carry-capacity';

export type NoviceAttrKey = 'ST' | 'GE' | 'AU' | 'VE' | 'WA' | 'CH';
export type InteractiveRollMode = 'normal' | 'advantage' | 'disadvantage';

export type InteractiveRollSkillOption = {
  readonly key: string;
  readonly label: string;
  readonly attributeKey: NoviceAttrKey;
  readonly attributeValue: number;
  readonly rank: number;
  readonly appliedEb: number;
  readonly specializationBonus: number;
  readonly specializations?: readonly string[];
  readonly totalBonus: number;
};

export type InteractiveRollConfig = {
  readonly skillKey: string;
  readonly targetDc: number;
  readonly mode: InteractiveRollMode;
  readonly characterName: string;
  readonly isExample: boolean;
  readonly activeSpecialization?: string;
  readonly skills: readonly InteractiveRollSkillOption[];
};

export type ProbeOddsResult = {
  readonly hitPct: number;
  readonly critPct: number;
  readonly failPct: number;
  readonly critFailPct: number;
  readonly safeValue: number;
  readonly safeSuccess: boolean;
};

export type BuildCheckArmorItem = {
  readonly name: string;
  readonly protection: number;
  readonly minimumStrength?: number;
  readonly isShield?: boolean;
};

export type BuildCheckContainerSummary = {
  readonly name: string;
  readonly load: number;
  readonly capacity: number;
};

export type BuildCheckAbilitySummary = {
  readonly id: string;
  readonly name: string;
  readonly rank: number;
  readonly minimumLevel: number;
  readonly source: string;
  readonly actionType: string;
  readonly effect: string;
};

export type BuildCheckBlock = {
  readonly type: 'build-check';
  readonly characterName: string;
  readonly level: number;
  readonly isExample: boolean;
  readonly archetype?: string;
  readonly essence?: string;
  readonly speciesLabel?: string;
  readonly completenessIssues: readonly string[];
  readonly strengths: readonly { readonly label: string; readonly value: string }[];
  readonly weaknesses: readonly { readonly label: string; readonly value: string }[];
  readonly armorSummary: {
    readonly highestProtection: number;
    readonly bestArmorName?: string;
    readonly armorCount: number;
    readonly shieldBonus: number;
    readonly minStrengthWarning?: string;
  };
  readonly loadSummary: {
    readonly totalLoad: number;
    readonly carryCapacity: number;
    readonly overloaded: boolean;
    readonly doubleOverloaded: boolean;
    readonly containers: readonly BuildCheckContainerSummary[];
  };
  readonly recommendedAbilities: readonly BuildCheckAbilitySummary[];
  readonly radarData: readonly { readonly stat: string; readonly value: number }[];
};

export type VisualRuleGuideBlock = {
  readonly type: 'visual-rule-guide';
  readonly guideId: string;
  readonly highlightFaqId?: string;
};

export type NoviceBuildCheckCharacterInput = {
  readonly name: string;
  readonly level: number;
  readonly isExample?: boolean;
  readonly archetype?: string;
  readonly archetypeKey?: string;
  readonly essence?: string;
  readonly essenceKey?: string;
  readonly speciesDisplayName?: string;
  readonly attributes: Readonly<Record<NoviceAttrKey, number>>;
  readonly skills?: Readonly<
    Record<
      string,
      {
        readonly rank: number;
        readonly attribute?: NoviceAttrKey;
        readonly specializationBonus?: number;
        readonly specializations?: readonly string[];
      }
    >
  >;
  readonly inventoryItems?: readonly {
    readonly name: string;
    readonly weight: number;
    readonly quantity: number;
  }[];
  readonly equippedArmor?: readonly BuildCheckArmorItem[];
  readonly containers?: readonly BuildCheckContainerSummary[];
  readonly totalLoad?: number;
  readonly maxCarryWeight?: number;
  readonly abilityIds?: readonly string[];
  readonly validationIssues?: readonly string[];
  readonly unspentAttributePoints?: number;
  readonly unspentSkillPoints?: number;
  readonly unspentSpeciesTraitPoints?: number;
};

function cleanBoundedText(value: string, maxLen: number): string {
  let out = '';
  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i);
    if (
      code <= 0x1f ||
      (code >= 0x7f && code <= 0x9f) ||
      (code >= 0x202a && code <= 0x202e) ||
      (code >= 0x2066 && code <= 0x2069)
    ) {
      continue;
    }
    out += value[i];
  }
  return out
    .replace(/<\s*\/?\s*(?:script|iframe|object|embed|svg|math|style|img|a|form|input|template|audio|video|details|marquee|meta|base)\b[^>]*>/gi, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen);
}

/** Exact SagaTree d20 success & critical odds using canonical `resolveProbeGrade`. */
export function computeExactProbeOdds(
  totalBonus: number,
  targetDc: number,
  mode: InteractiveRollMode,
  trained: boolean,
): ProbeOddsResult {
  const safeBonus = Number.isFinite(totalBonus) ? totalBonus : 0;
  const safeDc = Number.isFinite(targetDc) ? targetDc : 15;
  const safeValue = 10 + safeBonus;
  const safeSuccess = trained && safeValue >= safeDc;
  let critSuccess = 0;
  let success = 0;
  let failure = 0;
  let critFailure = 0;
  const totalOutcomes = mode === 'normal' ? 20 : 400;

  if (mode === 'normal') {
    for (let d = 1; d <= 20; d += 1) {
      const grade = resolveProbeGrade(d + safeBonus, safeDc, d);
      if (grade === PROBE_GRADES.CRIT_SUCCESS) critSuccess += 1;
      else if (grade === PROBE_GRADES.SUCCESS) success += 1;
      else if (grade === PROBE_GRADES.CRIT_FAILURE) critFailure += 1;
      else failure += 1;
    }
  } else {
    for (let a = 1; a <= 20; a += 1) {
      for (let b = 1; b <= 20; b += 1) {
        const kept = mode === 'advantage' ? Math.max(a, b) : Math.min(a, b);
        const grade = resolveProbeGrade(kept + safeBonus, safeDc, kept);
        if (grade === PROBE_GRADES.CRIT_SUCCESS) critSuccess += 1;
        else if (grade === PROBE_GRADES.SUCCESS) success += 1;
        else if (grade === PROBE_GRADES.CRIT_FAILURE) critFailure += 1;
        else failure += 1;
      }
    }
  }

  const pct = (n: number) => Math.round((n / totalOutcomes) * 1000) / 10;
  return {
    hitPct: pct(critSuccess + success),
    critPct: pct(critSuccess),
    failPct: pct(failure + critFailure),
    critFailPct: pct(critFailure),
    safeValue,
    safeSuccess,
  };
}

const ATTR_ORDER: readonly NoviceAttrKey[] = ['ST', 'GE', 'AU', 'VE', 'WA', 'CH'];
const ATTR_LABEL: Readonly<Record<NoviceAttrKey, { de: string; en: string }>> = {
  ST: { de: 'Stärke', en: 'Strength' },
  GE: { de: 'Geschicklichkeit', en: 'Dexterity' },
  AU: { de: 'Ausdauer', en: 'Endurance' },
  VE: { de: 'Verstand', en: 'Intellect' },
  WA: { de: 'Wahrnehmung', en: 'Perception' },
  CH: { de: 'Charisma', en: 'Charisma' },
};
const ATTR_SHORT: Readonly<Record<NoviceAttrKey, { de: string; en: string }>> = {
  ST: { de: 'ST', en: 'STR' },
  GE: { de: 'GE', en: 'DEX' },
  AU: { de: 'AU', en: 'END' },
  VE: { de: 'VE', en: 'INT' },
  WA: { de: 'WA', en: 'PER' },
  CH: { de: 'CH', en: 'CHA' },
};

const SKILL_META: readonly {
  readonly key: string;
  readonly attr: NoviceAttrKey;
  readonly de: string;
  readonly en: string;
}[] = [
  { key: 'athletik', attr: 'ST', de: 'Athletik', en: 'Athletics' },
  { key: 'akrobatik', attr: 'GE', de: 'Akrobatik', en: 'Acrobatics' },
  { key: 'fingerfertigkeit', attr: 'GE', de: 'Fingerfertigkeit', en: 'Sleight of Hand' },
  { key: 'heimlichkeit', attr: 'GE', de: 'Heimlichkeit', en: 'Stealth' },
  { key: 'nahkampf', attr: 'ST', de: 'Nahkampf', en: 'Melee' },
  { key: 'fernkampf', attr: 'GE', de: 'Fernkampf', en: 'Ranged' },
  { key: 'aufmerksamkeit', attr: 'WA', de: 'Aufmerksamkeit', en: 'Awareness' },
  { key: 'menschenkenntnis', attr: 'WA', de: 'Menschenkenntnis', en: 'Insight' },
  { key: 'überleben', attr: 'WA', de: 'Überleben', en: 'Survival' },
  { key: 'ermitteln', attr: 'VE', de: 'Ermitteln', en: 'Investigation' },
  { key: 'wissen', attr: 'VE', de: 'Wissen', en: 'Knowledge' },
  { key: 'technik', attr: 'VE', de: 'Technik', en: 'Tech' },
  { key: 'medizin', attr: 'VE', de: 'Medizin', en: 'Medicine' },
  { key: 'fortbewegungsmittel', attr: 'GE', de: 'Fortbewegungsmittel', en: 'Vehicles' },
  { key: 'überzeugen', attr: 'CH', de: 'Überzeugen', en: 'Persuasion' },
  { key: 'täuschen', attr: 'CH', de: 'Täuschen', en: 'Deception' },
  { key: 'einschüchtern', attr: 'CH', de: 'Einschüchtern', en: 'Intimidation' },
  { key: 'auftreten', attr: 'CH', de: 'Auftreten', en: 'Performance' },
];

export function buildInteractiveSkillOptions(
  hero: NoviceBuildCheckCharacterInput,
  locale: 'de' | 'en',
): InteractiveRollSkillOption[] {
  return SKILL_META.map((meta) => {
    const entry = hero.skills?.[meta.key];
    const attrKey = entry?.attribute ?? meta.attr;
    const attrVal = hero.attributes[attrKey] ?? 0;
    const rank = entry?.rank ?? 0;
    const appliedEb = computeSagaTreeAppliedExperienceBonus(rank, hero.level);
    const spec = entry?.specializationBonus ?? 0;
    const seen = new Set<string>();
    const specializations: string[] = [];
    for (const rawName of entry?.specializations ?? []) {
      const cleaned = cleanBoundedText(rawName, 80);
      const dedupeKey = cleaned.toLowerCase();
      if (!cleaned || seen.has(dedupeKey)) continue;
      seen.add(dedupeKey);
      specializations.push(cleaned);
      if (specializations.length >= 6) break;
    }
    return {
      key: meta.key,
      label: meta[locale],
      attributeKey: attrKey,
      attributeValue: attrVal,
      rank,
      appliedEb,
      specializationBonus: spec,
      ...(specializations.length > 0 ? { specializations } : {}),
      totalBonus: attrVal + rank + appliedEb + spec,
    };
  });
}

function signed(n: number): string {
  return n >= 0 ? `+${n}` : `${n}`;
}

/** Build a live Build-Check diagnostic block honoring §8.3 ("Highest Protection wins") & §10.2. */
export function buildCharacterBuildCheckBlock(
  hero: NoviceBuildCheckCharacterInput,
  locale: 'de' | 'en',
): BuildCheckBlock {
  const skills = buildInteractiveSkillOptions(hero, locale);
  const byBonus = [...skills].sort((a, b) => b.totalBonus - a.totalBonus || a.label.localeCompare(b.label));
  const strengths = byBonus.slice(0, 3).map((s) => ({
    label: s.label,
    value: signed(s.totalBonus),
  }));
  const weaknesses = [...skills]
    .sort((a, b) => a.totalBonus - b.totalBonus || a.label.localeCompare(b.label))
    .slice(0, 3)
    .map((s) => ({
      label: s.label,
      value: signed(s.totalBonus),
    }));

  // Armor protection: §8.3 "Höchster Schutz gewinnt" — never stack multiple body armors!
  const equipped = hero.equippedArmor ?? [];
  const bodyArmors = equipped.filter((item) => !item.isShield && item.protection > 0);
  const hasShield = equipped.some((item) => item.isShield);
  let highestProtection = 0;
  let bestArmorName: string | undefined;
  const minStrengthWarnings: string[] = [];
  const safeStrVal = Number.isFinite(hero.attributes.ST) ? hero.attributes.ST : 0;
  for (const armor of equipped) {
    if (!armor.isShield && armor.protection > highestProtection) {
      highestProtection = armor.protection;
      bestArmorName = cleanBoundedText(armor.name, 120) || undefined;
    }
    if (armor.minimumStrength !== undefined && safeStrVal < armor.minimumStrength) {
      const safeName = cleanBoundedText(armor.name, 60) || (locale === 'en' ? 'Armor' : 'Rüstung');
      minStrengthWarnings.push(
        locale === 'en'
          ? `${safeName} requires STR ${armor.minimumStrength} (current ${safeStrVal})`
          : `${safeName} erfordert ST ${armor.minimumStrength} (aktuell ${safeStrVal})`,
      );
    }
  }
  const minStrengthWarning =
    minStrengthWarnings.length > 0
      ? locale === 'en'
        ? `${minStrengthWarnings.join('; ')}: -3 m speed, disadv. Acrobatics/Stealth.`
        : `${minStrengthWarnings.join('; ')}: -3 m Bewegung, Nachteil Akrobatik/Heimlichkeit.`
      : undefined;

  const carryCapacity =
    hero.maxCarryWeight !== undefined && Number.isFinite(hero.maxCarryWeight)
      ? Math.max(0, hero.maxCarryWeight)
      : computeCarryCapacity(Math.max(0, safeStrVal));
  const fallbackLoad = (hero.inventoryItems ?? []).reduce((sum, item) => {
    const w = Number.isFinite(item.weight) ? Math.max(0, item.weight) : 0;
    const q = Number.isFinite(item.quantity) ? Math.max(0, item.quantity) : 0;
    return sum + w * q;
  }, 0);
  const totalLoad = hero.totalLoad !== undefined && Number.isFinite(hero.totalLoad)
    ? Math.max(0, hero.totalLoad)
    : fallbackLoad;

  const issues: string[] = (hero.validationIssues ?? [])
    .map((msg) => cleanBoundedText(msg, 380))
    .filter(Boolean);
  if (hero.unspentAttributePoints && hero.unspentAttributePoints > 0) {
    issues.push(
      locale === 'en'
        ? `${hero.unspentAttributePoints} unspent starting attribute point(s)`
        : `${hero.unspentAttributePoints} offene(r) Attribut-Bonuspunkt(e)`,
    );
  }
  if (hero.unspentSkillPoints && hero.unspentSkillPoints > 0) {
    issues.push(
      locale === 'en'
        ? `${hero.unspentSkillPoints} unspent skill point(s)`
        : `${hero.unspentSkillPoints} offene(r) Fertigkeitspunkt(e)`,
    );
  }
  if (hero.unspentSpeciesTraitPoints && hero.unspentSpeciesTraitPoints > 0) {
    issues.push(
      locale === 'en'
        ? `${hero.unspentSpeciesTraitPoints} unspent species trait point(s)`
        : `${hero.unspentSpeciesTraitPoints} offene(r) Speziesmerkmalspunkt(e)`,
    );
  }

  const recommendedAbilities = listRecommendedCoreAbilities({
    archetypeKey: hero.archetypeKey,
    essenceKey: hero.essenceKey,
    archetype: hero.archetype,
    essence: hero.essence,
    level: hero.level,
    ownedIds: hero.abilityIds,
    limit: 5,
  });

  const radarData = ATTR_ORDER.map((key) => ({
    stat: `${ATTR_SHORT[key][locale]} (${ATTR_LABEL[key][locale].slice(0, 3)})`,
    value: hero.attributes[key] ?? 0,
  }));

  const safeHeroName =
    cleanBoundedText(hero.name, 120) || (locale === 'en' ? 'Sample Hero' : 'Beispiel-Held');
  const safeLevel = Number.isFinite(hero.level) ? Math.max(1, Math.min(20, Math.round(hero.level))) : 1;
  const safeArchetype = hero.archetype ? cleanBoundedText(hero.archetype, 80) : undefined;
  const safeEssence = hero.essence ? cleanBoundedText(hero.essence, 80) : undefined;
  const safeSpecies = hero.speciesDisplayName ? cleanBoundedText(hero.speciesDisplayName, 80) : undefined;

  return {
    type: 'build-check',
    characterName: safeHeroName,
    level: safeLevel,
    isExample: Boolean(hero.isExample),
    ...(safeArchetype ? { archetype: safeArchetype } : {}),
    ...(safeEssence ? { essence: safeEssence } : {}),
    ...(safeSpecies ? { speciesLabel: safeSpecies } : {}),
    completenessIssues: issues.slice(0, 30),
    strengths,
    weaknesses,
    armorSummary: {
      highestProtection,
      ...(bestArmorName ? { bestArmorName } : {}),
      armorCount: bodyArmors.length,
      shieldBonus: hasShield ? 1 : 0,
      ...(minStrengthWarning ? { minStrengthWarning } : {}),
    },
    loadSummary: {
      totalLoad: Math.round(totalLoad * 10) / 10,
      carryCapacity,
      overloaded: totalLoad > carryCapacity,
      doubleOverloaded: totalLoad > carryCapacity * 2,
      containers: (hero.containers ?? []).slice(0, 20).map((c) => ({
        name: cleanBoundedText(c.name, 120) || (locale === 'en' ? 'Container' : 'Container'),
        load: Number.isFinite(c.load) ? Math.max(0, Math.round(c.load * 10) / 10) : 0,
        capacity: Number.isFinite(c.capacity) ? Math.max(0, c.capacity) : 0,
      })),
    },
    recommendedAbilities: recommendedAbilities.map((ab) => ({
      ...ab,
      name: cleanBoundedText(ab.name, 120) || ab.id,
      actionType: cleanBoundedText(ab.actionType, 80),
      effect: cleanBoundedText(ab.effect, 280),
    })),
    radarData,
  };
}

function isObj(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function hasUnsafeText(v: string): boolean {
  for (let i = 0; i < v.length; i += 1) {
    const c = v.charCodeAt(i);
    if (
      c <= 0x1f ||
      (c >= 0x7f && c <= 0x9f) ||
      (c >= 0x202a && c <= 0x202e) ||
      (c >= 0x2066 && c <= 0x2069)
    ) {
      return true;
    }
  }
  return (
    /<\s*\/?\s*(?:script|iframe|object|embed|svg|math|style|img|a|form|input|template|audio|video|details|marquee|meta|base)\b/i.test(v) ||
    /\bon[a-z]+\s*=/i.test(v) ||
    /(?:javascript|vbscript|livescript)\s*:|data\s*:\s*text\/html/i.test(v)
  );
}

function safeStr(v: unknown, maxLen: number): v is string {
  return typeof v === 'string' && v.trim().length > 0 && v.length <= maxLen && !hasUnsafeText(v);
}

function safeOptStr(v: unknown, maxLen: number): string | undefined | null {
  if (v === undefined) return undefined;
  return safeStr(v, maxLen) ? v : null;
}

function boundedNum(v: unknown, min: number, max: number): v is number {
  return typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max;
}

const VALID_ATTR_KEYS = new Set<string>(ATTR_ORDER);

/** Fail-closed validator for interactive roll calculator config (zero unchecked casts). */
export function validateInteractiveRollConfig(raw: unknown): InteractiveRollConfig | null {
  if (!isObj(raw)) return null;
  if (
    !safeStr(raw.skillKey, 64) ||
    !boundedNum(raw.targetDc, 5, 40) ||
    (raw.mode !== 'normal' && raw.mode !== 'advantage' && raw.mode !== 'disadvantage') ||
    !safeStr(raw.characterName, 120) ||
    typeof raw.isExample !== 'boolean' ||
    !Array.isArray(raw.skills) ||
    raw.skills.length === 0 ||
    raw.skills.length > 24
  ) {
    return null;
  }
  const activeSpecialization = safeOptStr(raw.activeSpecialization, 80);
  if (activeSpecialization === null) return null;
  const skills: InteractiveRollSkillOption[] = [];
  for (const s of raw.skills) {
    if (
      !isObj(s) ||
      !safeStr(s.key, 64) ||
      !safeStr(s.label, 80) ||
      typeof s.attributeKey !== 'string' ||
      !VALID_ATTR_KEYS.has(s.attributeKey) ||
      !boundedNum(s.attributeValue, -20, 40) ||
      !boundedNum(s.rank, 0, 20) ||
      !boundedNum(s.appliedEb, 0, 20) ||
      !boundedNum(s.specializationBonus, -10, 20) ||
      !boundedNum(s.totalBonus, -40, 80)
    ) {
      return null;
    }
    let specializations: string[] | undefined;
    if (s.specializations !== undefined) {
      if (!Array.isArray(s.specializations) || s.specializations.length > 6) return null;
      specializations = [];
      for (const specName of s.specializations) {
        if (!safeStr(specName, 80)) return null;
        specializations.push(specName);
      }
    }
    skills.push({
      key: s.key,
      label: s.label,
      attributeKey: s.attributeKey as NoviceAttrKey,
      attributeValue: s.attributeValue,
      rank: s.rank,
      appliedEb: s.appliedEb,
      specializationBonus: s.specializationBonus,
      ...(specializations && specializations.length > 0 ? { specializations } : {}),
      totalBonus: s.totalBonus,
    });
  }
  return {
    skillKey: raw.skillKey,
    targetDc: raw.targetDc,
    mode: raw.mode,
    characterName: raw.characterName,
    isExample: raw.isExample,
    ...(activeSpecialization ? { activeSpecialization } : {}),
    skills,
  };
}

/** Fail-closed validator for visual-rule-guide blocks referencing the curated guide catalog. */
export function validateVisualRuleGuideBlock(
  raw: Record<string, unknown>,
  lookupGuide: (id: string) => { readonly id: string; readonly faqs: readonly { readonly id: string }[] } | null,
): VisualRuleGuideBlock | null {
  if (!safeStr(raw.guideId, 80)) return null;
  const guide = lookupGuide(raw.guideId);
  if (!guide) return null;
  const highlightFaqId =
    raw.highlightFaqId !== undefined &&
    safeStr(raw.highlightFaqId, 100) &&
    guide.faqs.some((f) => f.id === raw.highlightFaqId)
      ? raw.highlightFaqId
      : undefined;
  return {
    type: 'visual-rule-guide',
    guideId: guide.id,
    ...(highlightFaqId ? { highlightFaqId } : {}),
  };
}

/** Fail-closed validator for build-check blocks (zero unchecked casts). */
export function validateBuildCheckBlock(raw: Record<string, unknown>): BuildCheckBlock | null {
  if (
    !safeStr(raw.characterName, 120) ||
    !boundedNum(raw.level, 1, 20) ||
    typeof raw.isExample !== 'boolean' ||
    !Array.isArray(raw.completenessIssues) ||
    raw.completenessIssues.length > 30 ||
    !Array.isArray(raw.strengths) ||
    raw.strengths.length > 10 ||
    !Array.isArray(raw.weaknesses) ||
    raw.weaknesses.length > 10 ||
    !isObj(raw.armorSummary) ||
    !isObj(raw.loadSummary) ||
    !Array.isArray(raw.recommendedAbilities) ||
    raw.recommendedAbilities.length > 10 ||
    !Array.isArray(raw.radarData) ||
    raw.radarData.length > 12
  ) {
    return null;
  }
  const archetype = safeOptStr(raw.archetype, 80);
  const essence = safeOptStr(raw.essence, 80);
  const speciesLabel = safeOptStr(raw.speciesLabel, 80);
  if (archetype === null || essence === null || speciesLabel === null) return null;

  const completenessIssues: string[] = [];
  for (const item of raw.completenessIssues) {
    if (!safeStr(item, 400)) return null;
    completenessIssues.push(item);
  }
  const parsePairs = (arr: readonly unknown[]): { readonly label: string; readonly value: string }[] | null => {
    const out: { label: string; value: string }[] = [];
    for (const entry of arr) {
      if (!isObj(entry) || !safeStr(entry.label, 80) || !safeStr(entry.value, 40)) return null;
      out.push({ label: entry.label, value: entry.value });
    }
    return out;
  };
  const strengths = parsePairs(raw.strengths);
  const weaknesses = parsePairs(raw.weaknesses);
  if (!strengths || !weaknesses) return null;

  const armor = raw.armorSummary;
  const bestArmorName = safeOptStr(armor.bestArmorName, 120);
  const minStrengthWarning = safeOptStr(armor.minStrengthWarning, 300);
  if (
    !boundedNum(armor.highestProtection, 0, 20) ||
    !boundedNum(armor.armorCount, 0, 20) ||
    !boundedNum(armor.shieldBonus, 0, 10) ||
    bestArmorName === null ||
    minStrengthWarning === null
  ) {
    return null;
  }

  const load = raw.loadSummary;
  if (
    !boundedNum(load.totalLoad, 0, 10_000) ||
    !boundedNum(load.carryCapacity, 0, 10_000) ||
    typeof load.overloaded !== 'boolean' ||
    typeof load.doubleOverloaded !== 'boolean' ||
    !Array.isArray(load.containers) ||
    load.containers.length > 20
  ) {
    return null;
  }
  const containers: BuildCheckContainerSummary[] = [];
  for (const c of load.containers) {
    if (!isObj(c) || !safeStr(c.name, 120) || !boundedNum(c.load, 0, 10_000) || !boundedNum(c.capacity, 0, 10_000)) {
      return null;
    }
    containers.push({ name: c.name, load: c.load, capacity: c.capacity });
  }

  const recommendedAbilities: BuildCheckAbilitySummary[] = [];
  for (const ab of raw.recommendedAbilities) {
    if (
      !isObj(ab) ||
      !safeStr(ab.id, 80) ||
      !safeStr(ab.name, 120) ||
      !boundedNum(ab.rank, 1, 10) ||
      !boundedNum(ab.minimumLevel, 1, 20) ||
      !safeStr(ab.source, 60) ||
      typeof ab.actionType !== 'string' ||
      ab.actionType.length > 80 ||
      hasUnsafeText(ab.actionType) ||
      typeof ab.effect !== 'string' ||
      ab.effect.length > 400 ||
      hasUnsafeText(ab.effect)
    ) {
      return null;
    }
    recommendedAbilities.push({
      id: ab.id,
      name: ab.name,
      rank: ab.rank,
      minimumLevel: ab.minimumLevel,
      source: ab.source,
      actionType: ab.actionType,
      effect: ab.effect,
    });
  }

  const radarData: { stat: string; value: number }[] = [];
  for (const r of raw.radarData) {
    if (!isObj(r) || !safeStr(r.stat, 40) || !boundedNum(r.value, -10, 20)) return null;
    radarData.push({ stat: r.stat, value: r.value });
  }

  return {
    type: 'build-check',
    characterName: raw.characterName,
    level: raw.level,
    isExample: raw.isExample,
    ...(archetype ? { archetype } : {}),
    ...(essence ? { essence } : {}),
    ...(speciesLabel ? { speciesLabel } : {}),
    completenessIssues,
    strengths,
    weaknesses,
    armorSummary: {
      highestProtection: armor.highestProtection,
      ...(bestArmorName ? { bestArmorName } : {}),
      armorCount: armor.armorCount,
      shieldBonus: armor.shieldBonus,
      ...(minStrengthWarning ? { minStrengthWarning } : {}),
    },
    loadSummary: {
      totalLoad: load.totalLoad,
      carryCapacity: load.carryCapacity,
      overloaded: load.overloaded,
      doubleOverloaded: load.doubleOverloaded,
      containers,
    },
    recommendedAbilities,
    radarData,
  };
}
