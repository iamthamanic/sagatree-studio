/**
 * visual-rule-guides — typed contract, validator & live-example formatter for the
 * Dice-Throne-style bilingual rule lexicon (Issue #1566 Slice 1).
 * Location: src/domains/rulebook/visual-rule-guides.ts
 *
 * Pure domain module: no React, no DOM/window, no HTTP.
 */
import type { RulebookIndex } from './contracts';
import rawGuides from './visual-rule-guides.json';

export const VISUAL_RULE_CATEGORIES = Object.freeze([
  'checks-dice',
  'combat-damage',
  'conditions-recovery',
  'resources-drive',
  'character-progression',
  'equipment-gm',
] as const);

export type VisualRuleCategoryId = (typeof VISUAL_RULE_CATEGORIES)[number];

export type VisualRuleIconKey =
  | 'dice'
  | 'scales'
  | 'shield'
  | 'sword'
  | 'lightning'
  | 'heart'
  | 'flame'
  | 'backpack'
  | 'sparkle'
  | 'compass'
  | 'users'
  | 'book'
  | 'clock'
  | 'warning';

export type VisualRuleFaqVerdict = 'yes' | 'no' | 'depends';

export type LocalizedText = {
  readonly de: string;
  readonly en: string;
};

export type VisualRuleStep = {
  readonly label: LocalizedText;
  readonly detail: LocalizedText;
};

export type VisualRuleFaq = {
  readonly id: string;
  readonly question: LocalizedText;
  readonly verdict: VisualRuleFaqVerdict;
  readonly answer: LocalizedText;
  readonly citationId: string;
};

export type VisualRuleLiveExampleTemplate = {
  readonly de: string;
  readonly en: string;
  readonly skillKey?: string;
  readonly attributeKey?: 'ST' | 'GE' | 'AU' | 'VE' | 'WA' | 'CH';
  readonly dc?: number;
};

export type VisualRuleGuide = {
  readonly id: string;
  readonly category: VisualRuleCategoryId;
  readonly icon: VisualRuleIconKey;
  readonly title: LocalizedText;
  readonly plainSummary: LocalizedText;
  readonly visualSchema: {
    readonly formula?: LocalizedText;
    readonly steps: readonly VisualRuleStep[];
  };
  readonly liveExampleTemplate: VisualRuleLiveExampleTemplate;
  readonly ruleCitations: readonly string[];
  readonly keywords: readonly string[];
  readonly faqs: readonly VisualRuleFaq[];
};

export type VisualRuleCategoryMeta = {
  readonly id: VisualRuleCategoryId;
  readonly label: LocalizedText;
};

export const VISUAL_RULE_CATEGORY_META: readonly VisualRuleCategoryMeta[] = Object.freeze([
  { id: 'checks-dice', label: { de: 'Proben & Würfel', en: 'Checks & Dice' } },
  { id: 'combat-damage', label: { de: 'Kampf & Schaden', en: 'Combat & Damage' } },
  { id: 'conditions-recovery', label: { de: 'Zustände & Erholung', en: 'Conditions & Recovery' } },
  { id: 'resources-drive', label: { de: 'Drive, Momentum & Kräfte', en: 'Drive, Momentum & Powers' } },
  { id: 'character-progression', label: { de: 'Charakter & Aufstieg', en: 'Character & Advancement' } },
  { id: 'equipment-gm', label: { de: 'Ausrüstung & Spielleitung', en: 'Gear & Gamemaster' } },
]);

const VALID_CATEGORIES = new Set<string>(VISUAL_RULE_CATEGORIES);
const VALID_VERDICTS = new Set<string>(['yes', 'no', 'depends']);

const VALID_ICONS = new Set<string>([
  'dice', 'scales', 'shield', 'sword', 'lightning', 'heart', 'flame',
  'backpack', 'sparkle', 'compass', 'users', 'book', 'clock', 'warning',
]);

function isLocalizedText(value: unknown): value is LocalizedText {
  if (!value || typeof value !== 'object') return false;
  const r = value as Record<string, unknown>;
  return (
    typeof r.de === 'string' &&
    r.de.trim().length > 0 &&
    typeof r.en === 'string' &&
    r.en.trim().length > 0
  );
}

function hasRawFence(text: string): boolean {
  return text.includes('```');
}

/**
 * Validate the visual rule guides dataset against structural rules and the canonical
 * SagaTree Core rulebook section IDs.
 */
export function assertVisualRuleGuides(
  raw: unknown,
  rulebookIndex: RulebookIndex,
): asserts raw is readonly VisualRuleGuide[] {
  if (!Array.isArray(raw)) {
    throw new Error('visual-rule-guides must be an array');
  }
  if (raw.length < 25) {
    throw new Error(`Expected >= 25 visual rule guides, got ${raw.length}`);
  }
  const sectionIds = new Set(rulebookIndex.sections.map((s) => s.id));
  const seenGuideIds = new Set<string>();
  const seenFaqIds = new Set<string>();
  const coveredCategories = new Set<string>();

  for (const entry of raw) {
    if (!entry || typeof entry !== 'object') {
      throw new Error('Visual rule guide entry must be an object');
    }
    const g = entry as Record<string, unknown>;
    const id = typeof g.id === 'string' ? g.id : '';
    if (!id || seenGuideIds.has(id)) {
      throw new Error(`Invalid or duplicate guide id: ${id}`);
    }
    seenGuideIds.add(id);

    if (typeof g.category !== 'string' || !VALID_CATEGORIES.has(g.category)) {
      throw new Error(`Guide ${id}: invalid category ${String(g.category)}`);
    }
    coveredCategories.add(g.category);

    if (!isLocalizedText(g.title)) throw new Error(`Guide ${id}: missing de/en title`);
    if (typeof g.icon !== 'string' || !VALID_ICONS.has(g.icon)) {
      throw new Error(`Guide ${id}: invalid icon ${String(g.icon)}`);
    }
    if (!isLocalizedText(g.plainSummary)) throw new Error(`Guide ${id}: missing de/en plainSummary`);
    if (
      hasRawFence(g.title.de) || hasRawFence(g.title.en) ||
      hasRawFence(g.plainSummary.de) || hasRawFence(g.plainSummary.en)
    ) {
      throw new Error(`Guide ${id}: raw markdown fence in title or plainSummary`);
    }

    const schema = g.visualSchema as Record<string, unknown> | undefined;
    if (!schema || !Array.isArray(schema.steps) || schema.steps.length < 2 || schema.steps.length > 5) {
      throw new Error(`Guide ${id}: visualSchema.steps must have 2–5 steps`);
    }
    if (schema.formula !== undefined && (!isLocalizedText(schema.formula) || hasRawFence(schema.formula.de) || hasRawFence(schema.formula.en))) {
      throw new Error(`Guide ${id}: invalid visualSchema.formula`);
    }
    for (const step of schema.steps) {
      if (!step || typeof step !== 'object') {
        throw new Error(`Guide ${id}: invalid step object`);
      }
      const s = step as Record<string, unknown>;
      if (!isLocalizedText(s.label) || !isLocalizedText(s.detail)) {
        throw new Error(`Guide ${id}: step missing de/en label or detail`);
      }
      if (hasRawFence(s.label.de) || hasRawFence(s.label.en) || hasRawFence(s.detail.de) || hasRawFence(s.detail.en)) {
        throw new Error(`Guide ${id}: raw markdown fence in step`);
      }
    }

    const liveEx = g.liveExampleTemplate as Record<string, unknown> | undefined;
    if (!liveEx || !isLocalizedText(liveEx) || hasRawFence(liveEx.de) || hasRawFence(liveEx.en)) {
      throw new Error(`Guide ${id}: missing/invalid de/en liveExampleTemplate`);
    }

    if (!Array.isArray(g.ruleCitations) || g.ruleCitations.length === 0) {
      throw new Error(`Guide ${id}: missing ruleCitations`);
    }
    for (const cite of g.ruleCitations) {
      if (typeof cite !== 'string' || !sectionIds.has(cite)) {
        throw new Error(`Guide ${id}: invalid citationId ${String(cite)}`);
      }
    }

    if (!Array.isArray(g.keywords) || g.keywords.length === 0) {
      throw new Error(`Guide ${id}: missing keywords`);
    }

    if (!Array.isArray(g.faqs) || g.faqs.length !== 5) {
      throw new Error(`Guide ${id}: must have exactly 5 FAQs, got ${Array.isArray(g.faqs) ? g.faqs.length : 'non-array'}`);
    }
    for (const faq of g.faqs) {
      if (!faq || typeof faq !== 'object') {
        throw new Error(`Guide ${id}: invalid faq object`);
      }
      const f = faq as Record<string, unknown>;
      const faqId = typeof f.id === 'string' ? f.id : '';
      if (!faqId || seenFaqIds.has(faqId)) {
        throw new Error(`Guide ${id}: invalid or duplicate faq id ${faqId}`);
      }
      seenFaqIds.add(faqId);
      if (!isLocalizedText(f.question)) throw new Error(`FAQ ${faqId}: missing de/en question`);
      if (!isLocalizedText(f.answer)) throw new Error(`FAQ ${faqId}: missing de/en answer`);
      if (
        hasRawFence(f.question.de) || hasRawFence(f.question.en) ||
        hasRawFence(f.answer.de) || hasRawFence(f.answer.en)
      ) {
        throw new Error(`FAQ ${faqId}: raw markdown fence in question or answer`);
      }
      if (typeof f.verdict !== 'string' || !VALID_VERDICTS.has(f.verdict)) {
        throw new Error(`FAQ ${faqId}: invalid verdict ${String(f.verdict)}`);
      }
      if (typeof f.citationId !== 'string' || !sectionIds.has(f.citationId)) {
        throw new Error(`FAQ ${faqId}: invalid citationId ${String(f.citationId)}`);
      }
    }
  }

  for (const cat of VISUAL_RULE_CATEGORIES) {
    if (!coveredCategories.has(cat)) {
      throw new Error(`Missing visual rule guides for category: ${cat}`);
    }
  }
}

const VISUAL_RULE_GUIDES: readonly VisualRuleGuide[] = Object.freeze(
  rawGuides as unknown as VisualRuleGuide[],
);

const GUIDE_BY_ID = new Map<string, VisualRuleGuide>(
  VISUAL_RULE_GUIDES.map((g) => [g.id, g]),
);

export function listVisualRuleGuides(): readonly VisualRuleGuide[] {
  return VISUAL_RULE_GUIDES;
}

export function getVisualRuleGuideById(id: string): VisualRuleGuide | null {
  return GUIDE_BY_ID.get(id) ?? null;
}

export function listVisualRuleGuidesByCategory(
  category: VisualRuleCategoryId | 'all',
): readonly VisualRuleGuide[] {
  if (category === 'all') return VISUAL_RULE_GUIDES;
  return VISUAL_RULE_GUIDES.filter((g) => g.category === category);
}

export type VisualGuideLiveCharacterSnapshot = {
  readonly name: string;
  readonly level: number;
  readonly isExample?: boolean;
  readonly attributes: Readonly<Record<'ST' | 'GE' | 'AU' | 'VE' | 'WA' | 'CH', number>>;
  readonly skills?: Readonly<Record<string, { readonly rank: number; readonly attribute?: 'ST' | 'GE' | 'AU' | 'VE' | 'WA' | 'CH'; readonly specializationBonus?: number }>>;
  readonly maxCarryWeight?: number;
  readonly defense?: number;
  readonly health?: number;
};

import {
  computeSagaTreeAppliedExperienceBonus,
  computeSagaTreeExperienceBonus,
  computeSagaTreeInitiativeBonus,
} from '../rules/sagatree/derived-stats/core-formulas';
import { carryCapacity as computeCarryCapacity } from '../rules/sagatree/items/carry-capacity';

function safeFinite(value: number, fallback = 0): number {
  return Number.isFinite(value) ? value : fallback;
}

function signed(value: number): string {
  const n = safeFinite(value);
  return n >= 0 ? `+${n}` : `${n}`;
}

const DEFAULT_ATTR_FOR_SKILL: Readonly<Record<string, 'ST' | 'GE' | 'AU' | 'VE' | 'WA' | 'CH'>> = {
  athletik: 'ST',
  akrobatik: 'GE',
  fingerfertigkeit: 'GE',
  heimlichkeit: 'GE',
  nahkampf: 'ST',
  fernkampf: 'GE',
  aufmerksamkeit: 'WA',
  menschenkenntnis: 'WA',
  überleben: 'WA',
  ermitteln: 'VE',
  wissen: 'VE',
  technik: 'VE',
  medizin: 'VE',
  fortbewegungsmittel: 'GE',
  überzeugen: 'CH',
  täuschen: 'CH',
  einschüchtern: 'CH',
  auftreten: 'CH',
};

const SKILL_DISPLAY: Readonly<Record<string, LocalizedText>> = {
  athletik: { de: 'Athletik', en: 'Athletics' },
  akrobatik: { de: 'Akrobatik', en: 'Acrobatics' },
  fingerfertigkeit: { de: 'Fingerfertigkeit', en: 'Sleight of Hand' },
  heimlichkeit: { de: 'Heimlichkeit', en: 'Stealth' },
  nahkampf: { de: 'Nahkampf', en: 'Melee' },
  fernkampf: { de: 'Fernkampf', en: 'Ranged' },
  aufmerksamkeit: { de: 'Aufmerksamkeit', en: 'Awareness' },
  menschenkenntnis: { de: 'Menschenkenntnis', en: 'Insight' },
  überleben: { de: 'Überleben', en: 'Survival' },
  ermitteln: { de: 'Ermitteln', en: 'Investigation' },
  wissen: { de: 'Wissen', en: 'Knowledge' },
  technik: { de: 'Technik', en: 'Tech' },
  medizin: { de: 'Medizin', en: 'Medicine' },
  fortbewegungsmittel: { de: 'Fortbewegungsmittel', en: 'Vehicles' },
  überzeugen: { de: 'Überzeugen', en: 'Persuasion' },
  täuschen: { de: 'Täuschen', en: 'Deception' },
  einschüchtern: { de: 'Einschüchtern', en: 'Intimidation' },
  auftreten: { de: 'Auftreten', en: 'Performance' },
};

const DEFAULT_SNAPSHOT: VisualGuideLiveCharacterSnapshot = {
  name: 'Beispiel-Held',
  level: 3,
  isExample: true,
  attributes: { ST: 2, GE: 3, AU: 2, VE: 1, WA: 2, CH: 1 },
  skills: {
    heimlichkeit: { rank: 2, attribute: 'GE' },
    aufmerksamkeit: { rank: 2, attribute: 'WA' },
    athletik: { rank: 1, attribute: 'ST' },
    akrobatik: { rank: 1, attribute: 'GE' },
    nahkampf: { rank: 2, attribute: 'ST' },
    medizin: { rank: 1, attribute: 'VE' },
  },
};

/** Render a visual guide's live example with real open character stats (or clearly labeled sample). */
export function formatLiveGuideExample(
  guide: VisualRuleGuide,
  character: VisualGuideLiveCharacterSnapshot | null | undefined,
  locale: 'de' | 'en',
): string {
  const hero = character ?? DEFAULT_SNAPSHOT;
  const tpl = guide.liveExampleTemplate;
  const skillKey = tpl.skillKey ?? 'heimlichkeit';
  const skillCtx = hero.skills?.[skillKey];
  const attrKey = skillCtx?.attribute ?? tpl.attributeKey ?? DEFAULT_ATTR_FOR_SKILL[skillKey] ?? 'GE';
  const level = Math.max(1, Math.min(20, Math.round(safeFinite(hero.level, 1))));
  const attrVal = safeFinite(hero.attributes[attrKey] ?? 0);
  const skillRank = Math.max(0, Math.round(safeFinite(skillCtx?.rank ?? 0)));
  const spec = safeFinite(skillCtx?.specializationBonus ?? 0);
  const eb = computeSagaTreeExperienceBonus(level);
  const appliedEb = computeSagaTreeAppliedExperienceBonus(skillRank, level);
  const totalBonus = attrVal + skillRank + appliedEb + spec;
  const safeValue = 10 + totalBonus;
  const st = safeFinite(hero.attributes.ST ?? 0);
  const au = safeFinite(hero.attributes.AU ?? 0);
  const ge = safeFinite(hero.attributes.GE ?? 0);
  const wa = safeFinite(hero.attributes.WA ?? 0);
  const carryCap = hero.maxCarryWeight !== undefined && Number.isFinite(hero.maxCarryWeight)
    ? hero.maxCarryWeight
    : computeCarryCapacity(st);
  const melee = Math.max(0, safeFinite(hero.skills?.nahkampf?.rank ?? 0));
  const acro = Math.max(0, safeFinite(hero.skills?.akrobatik?.rank ?? 0));
  const defense = hero.defense !== undefined && Number.isFinite(hero.defense)
    ? hero.defense
    : 10 + ge + eb + Math.max(melee, acro);
  const health = hero.health !== undefined && Number.isFinite(hero.health)
    ? hero.health
    : 12 + 2 * au + 2 * eb;
  const recovery = au + eb;
  const awareRank = Math.max(0, safeFinite(hero.skills?.aufmerksamkeit?.rank ?? 0));
  const initBonus = computeSagaTreeInitiativeBonus({
    perception: wa,
    awareness: awareRank,
    level,
  });
  const dc = tpl.dc ?? 15;
  const heroName = hero.isExample && !character ? (locale === 'en' ? 'Sample Hero' : 'Beispiel-Held') : hero.name;
  const skillLabel = SKILL_DISPLAY[skillKey]?.[locale] ?? skillKey;
  const heavyArmorNote =
    st >= 4
      ? locale === 'en'
        ? 'meets heavy armor min STR 4 without penalties'
        : 'trägt schwere Rüstung (min. ST 4) ohne Abzüge'
      : locale === 'en'
        ? 'below heavy armor min STR 4: -3 m speed, disadv. Acrobatics/Stealth'
        : 'unter min. ST 4 für schwere Rüstung: -3 m Bewegung, Nachteil Akrobatik/Heimlichkeit';
  const specText =
    spec !== 0
      ? locale === 'en'
        ? ` ${signed(spec)} (Spec)`
        : ` ${signed(spec)} (Spez)`
      : '';

  const safeWorkingNote =
    skillRank <= 0
      ? locale === 'en'
        ? 'unavailable (rank 0 — §2.4 requires training; needs rank ≥ 1)'
        : 'nicht verfügbar (Rang 0 — §2.4 erfordert Training; erst ab Rang ≥ 1)'
      : locale === 'en'
        ? `Safe Value = ${safeValue} (automatically beats up to DC ${safeValue} with zero die risk)`
        : `Sicherheitswert = ${safeValue} (reicht automatisch bis ZW ${safeValue}, ohne Würfelrisiko)`;

  const vars: Record<string, string> = {
    hero: heroName,
    level: String(level),
    eb: signed(eb),
    attr: attrKey,
    attrVal: signed(attrVal),
    skill: skillLabel,
    skillRank: signed(skillRank),
    appliedEb: signed(appliedEb),
    specText,
    totalBonus: signed(totalBonus),
    safeValue: String(safeValue),
    safeWorkingNote,
    carryCap: String(carryCap),
    defense: String(defense),
    health: String(health),
    recovery: String(recovery),
    initBonus: signed(initBonus),
    heavyArmorNote,
    dc: String(dc),
    st: String(st),
    au: signed(au),
    ge: signed(ge),
    ve: signed(safeFinite(hero.attributes.VE ?? 0)),
    wa: signed(wa),
    ch: signed(safeFinite(hero.attributes.CH ?? 0)),
  };

  return tpl[locale].replace(/\{([a-zA-Z]+)\}/g, (match, key: string) => vars[key] ?? match);
}
