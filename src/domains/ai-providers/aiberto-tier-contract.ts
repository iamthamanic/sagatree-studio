/**
 * aiberto-tier-contract — canonical 3-tier capability matrix & bilingual intent classifier (AIB-T1).
 * Location: src/domains/ai-providers/aiberto-tier-contract.ts
 *
 * Pure domain module: no React, no DOM/window, no HTTP.
 */

export const AIBERTO_TIERS = Object.freeze(['novice', 'scholar', 'sage'] as const);

export type AibertoTier = (typeof AIBERTO_TIERS)[number];

export type AibertoTierLocale = 'de' | 'en';

export const AIBERTO_TIER_ORDER: Readonly<Record<AibertoTier, number>> = Object.freeze({
  novice: 0,
  scholar: 1,
  sage: 2,
});

export const AIBERTO_TIER_LABELS: Readonly<
  Record<AibertoTier, Readonly<Record<AibertoTierLocale, string>>>
> = Object.freeze({
  novice: Object.freeze({ de: 'Novize', en: 'Novice' }),
  scholar: Object.freeze({ de: 'Gelehrter', en: 'Scholar' }),
  sage: Object.freeze({ de: 'Weiser', en: 'Sage' }),
});

export const AIBERTO_CAPABILITIES = Object.freeze([
  'rulebook.lookup',
  'character.roll_calc',
  'sheet.inspect',
  'app.navigate',
  'widgets.deterministic',
  'chat.freeform_explain',
  'brainstorm.short',
  'story.longform',
  'tools.write_confirmed',
  'widgets.ai_dynamic',
] as const);

export type AibertoCapability = (typeof AIBERTO_CAPABILITIES)[number];

export const AIBERTO_TIER_CAPABILITIES: Readonly<
  Record<AibertoTier, readonly AibertoCapability[]>
> = Object.freeze({
  novice: Object.freeze([
    'rulebook.lookup',
    'character.roll_calc',
    'sheet.inspect',
    'app.navigate',
    'widgets.deterministic',
  ] as const),
  scholar: Object.freeze([
    'rulebook.lookup',
    'character.roll_calc',
    'sheet.inspect',
    'app.navigate',
    'widgets.deterministic',
    'chat.freeform_explain',
    'brainstorm.short',
  ] as const),
  sage: Object.freeze([
    'rulebook.lookup',
    'character.roll_calc',
    'sheet.inspect',
    'app.navigate',
    'widgets.deterministic',
    'chat.freeform_explain',
    'brainstorm.short',
    'story.longform',
    'tools.write_confirmed',
    'widgets.ai_dynamic',
  ] as const),
});

export function parseAibertoTier(raw: unknown): AibertoTier {
  if (raw === 'novice' || raw === 'scholar' || raw === 'sage') return raw;
  return 'novice';
}

export function getAibertoTierLabel(tier: AibertoTier, locale: AibertoTierLocale): string {
  const safeTier = parseAibertoTier(tier);
  return AIBERTO_TIER_LABELS[safeTier][locale === 'en' ? 'en' : 'de'];
}

export function tierHasCapability(tier: AibertoTier, capability: AibertoCapability): boolean {
  const safeTier = parseAibertoTier(tier);
  return AIBERTO_TIER_CAPABILITIES[safeTier].includes(capability);
}

export function requiredTierForCapability(capability: AibertoCapability): AibertoTier {
  if (AIBERTO_TIER_CAPABILITIES.novice.includes(capability)) return 'novice';
  if (AIBERTO_TIER_CAPABILITIES.scholar.includes(capability)) return 'scholar';
  return 'sage';
}

export type AibertoIntentKind =
  | 'roll_calc'
  | 'sheet_inspect'
  | 'app_navigate'
  | 'rulebook_lookup'
  | 'brainstorm_or_explain'
  | 'story_longform'
  | 'write_action';

export type AibertoUpgradeRequired = {
  readonly requiredTier: 'scholar' | 'sage';
  readonly capability: AibertoCapability;
  readonly reasonKey:
    | 'aiberto.upgrade.reason.freeform'
    | 'aiberto.upgrade.reason.story'
    | 'aiberto.upgrade.reason.write';
};

export type AibertoIntentClassification = {
  readonly intent: AibertoIntentKind;
  readonly requiredCapability: AibertoCapability;
  readonly requiredTier: AibertoTier;
  readonly allowed: boolean;
  readonly upgradeRequired?: AibertoUpgradeRequired;
};

const MAX_CLASSIFY_PROMPT_CHARS = 4_000;

const WRITE_ACTION_RE =
  /(?:^|[\s,.;:!?()'"-])(?:f[uü]g(?:e)?\s+.{0,48}\bhinzu|add\s+(?:an?\s+|the\s+|my\s+)?(?:[a-z]+\s+)?(?:item|sword|potion|weapon|shield|gold|skill|spell|schwert|trank|gegenstand)|pack(?:e)?\s+.{0,32}(?:ins|in\s+mein)\s+inventar|erstell(?:e|en)?\s+(?:ein(?:en|e)?\s+neue[sn]?\s+(?:charakter|held|item|gegenstand|saga|session|npc))|create\s+(?:a|an|new)\s+(?:character|item|saga|session|npc)|l[oö]sch(?:e|en)?\s+(?:den|die|das|meinen?|meine)|delete\s+(?:the|my|this)|entfern(?:e|en)?\s+.{0,32}(?:aus|vom)\s+inventar|[aä]nder(?:e|n)?\s+(?:meinen?|den|die|das)\s+(?:charakter|attribut|fertigkeit|inventar|name|stufe|level)|update\s+my\s+(?:character|sheet|inventory|stats)|gib\s+mir\s+(?:ein(?:en|e)?\s+)?(?:schwert|langschwert|trank|gegenstand|gold|item)|give\s+me\s+(?:a|an|\d+)\s+(?:sword|potion|gold|item|weapon))(?=$|[\s,.;:!?()'"-])/i;

const STORY_LONGFORM_RE =
  /(?:^|[\s,.;:!?()'"-])(?:schreib(?:e)?\s+(?:mir\s+)?(?:eine\s+|ein\s+)?(?:lange[sn]?\s+)?[a-zäöüß]*(?:geschichte|story|abenteuer|kampagne|kapitel|szene|dialog|vorgeschichte|backstory)|write\s+(?:me\s+)?(?:a\s+)?(?:long\s+|full\s+|epic\s+)?[a-z]*(?:story|campaign|adventure|chapter|scene|dialogue|backstory|lore)|formulie(?:r|re)\s+.{0,24}aus|erz[aä]hl(?:e)?\s+(?:mir\s+)?(?:eine\s+)?[a-zäöüß]*(?:geschichte|story)|komplett(?:e|es)\s+(?:abenteuer|kampagne)|full\s+adventure\s+arc)(?=$|[\s,.;:!?()'"-])/i;

const BRAINSTORM_RE =
  /(?:^|[\s,.;:!?()'"-])(?:brainstorm(?:e|en|ing)?|ideen\s+f[uü]r|gib\s+mir\s+\d*\s*ideen|npc[- ]?ideen|plot[- ]?hooks?|give\s+me\s+\d*\s*ideas|ideas\s+for|erkl[aä]r(?:e)?\s+(?:mir\s+)?ausf[uü]hrlich|explain\s+(?:freely|in\s+detail)|vergleich(?:e)?\s+taktik(?:en)?|compare\s+tactics|improvisier(?:e)?|rollenspiel[- ]?tipps?|roleplay\s+tips?|kreativ(?:e|er)?\s+vorschl[aä]g(?:e)?)(?=$|[\s,.;:!?()'"-])/i;

const ROLL_CALC_RE =
  /(?:^|[\s,.;:!?()'"-])(?:w[uü]rfl(?:e|n|el)|w[uü]rfel(?:n|probe|wurf)?|probe|proben|check|roll(?:ing)?|w20|d20|chance|wahrscheinlichkeit|probability|odds|erfolgschance|modifikator|modifier|bonus|sg\s*\d*|dc\s*\d*|schleich(?:en|e)?|stealth|heimlichkeit|fingerfertigkeit|sleight|akrobatik|acrobatics|athletik|athletics|aufmerksamkeit|perception|wahrnehmung|[uü]berzeugen|persuasion|t[aä]uschen|deception|einsch[uü]chtern|intimidation|ermitteln|investigat\w*|nahkampf|melee|fernkampf|ranged|[uü]berleben|survival|medizin|medicine|wissen|knowledge|technik|tech)(?=$|[\s,.;:!?()'"-])/i;

const SHEET_INSPECT_RE =
  /(?:^|[\s,.;:!?()'"-])(?:charakter(?:bogen|werte|status)?|character(?:\s+sheet|\s+stats)?|mein(?:e)?\s+(?:attribute|werte|stats|fertigkeiten|skills|inventar|ausr[uü]stung|traglast)|attribut(?:e|werte)?|attributes?|stats|fertigkeiten|skills|inventar|inventory|traglast|encumbrance|carry\s+weight|gewicht|weight|loadout|ausr[uü]stung|equipment|my\s+(?:sheet|stats|attributes|inventory|skills|weight))(?=$|[\s,.;:!?()'"-])/i;

const NAVIGATE_VERB_RE =
  /(?:^|[\s,.;:!?()'"-])(?:[oö]ffn(?:e|en)?|geh(?:e)?\s+(?:zu|zur|zum|auf)|navigier(?:e)?|zeig(?:e)?\s+mir\s+(?:die|den|das)|bring\s+mich\s+(?:zu|zur|zum)|open|go\s+to|navigate(?:\s+to)?|take\s+me\s+to|show\s+me\s+the)(?=$|[\s,.;:!?()'"-])/i;

const NAVIGATE_TARGET_RE =
  /(?:^|[\s,.;:!?()'"-])(?:dashboard|startseite|home|bibliothek|library|charakter[- ]?editor|character[- ]?editor|charaktere|characters|einstellungen|settings|profil|profile|sagas?|welten|worlds|atlas|items?|gegenst[aä]nde|looks?|regelbuch|rulebook|ai[- ]?settings|ki[- ]?einstellungen|providers?)(?=$|[\s,.;:!?()'"-])/i;

const RULEBOOK_LOOKUP_RE =
  /(?:^|[\s,.;:!?()'"-])(?:regel(?:n|buch|erk[aä]rung)?|rule(?:s|book)?|wie\s+funktioniert|how\s+does|was\s+ist|what\s+is|was\s+sind|what\s+are|kritisch(?:e[rn]?)?|crit(?:ical)?|nat\s*20|nat\s*1|erfolgsgrad(?:e)?|degrees?\s+of\s+success|initiative|gelegenheit(?:sangriff)?|opportunity\s+attack|vorteil|nachteil|advantage|disadvantage|drive|momentum|schwierigkeit(?:en)?|difficulty|basischeck|base\s+check|erfahrungsbonus|experience\s+bonus|eb|xp|ep|erfahrung|hp|leben(?:spunkte)?|ausdauer|stamina|hit\s*points|traglast|carry\s+weight|schaden|damage|§\s*\d+)(?=$|[\s,.;:!?()'"-])/i;

function reasonKeyForCapability(
  capability: AibertoCapability,
): AibertoUpgradeRequired['reasonKey'] {
  if (capability === 'tools.write_confirmed') return 'aiberto.upgrade.reason.write';
  if (capability === 'story.longform') return 'aiberto.upgrade.reason.story';
  return 'aiberto.upgrade.reason.freeform';
}

function buildResult(
  intent: AibertoIntentKind,
  requiredCapability: AibertoCapability,
  activeTier: AibertoTier,
): AibertoIntentClassification {
  const requiredTier = requiredTierForCapability(requiredCapability);
  const allowed = tierHasCapability(activeTier, requiredCapability);
  if (allowed || requiredTier === 'novice') {
    return { intent, requiredCapability, requiredTier, allowed: true };
  }
  return {
    intent,
    requiredCapability,
    requiredTier,
    allowed: false,
    upgradeRequired: {
      requiredTier,
      capability: requiredCapability,
      reasonKey: reasonKeyForCapability(requiredCapability),
    },
  };
}

/**
 * Classify a German or English user prompt and check whether `activeTier` permits it.
 */
export function classifyAibertoIntent(
  prompt: string,
  activeTier: AibertoTier,
  _locale: AibertoTierLocale = 'de',
): AibertoIntentClassification {
  const text = prompt.trim().slice(0, MAX_CLASSIFY_PROMPT_CHARS);
  if (!text) {
    return buildResult('rulebook_lookup', 'rulebook.lookup', activeTier);
  }

  // Highest-privilege explicit intents first (fail-closed gating).
  if (WRITE_ACTION_RE.test(text)) {
    return buildResult('write_action', 'tools.write_confirmed', activeTier);
  }
  if (STORY_LONGFORM_RE.test(text)) {
    return buildResult('story_longform', 'story.longform', activeTier);
  }
  if (BRAINSTORM_RE.test(text)) {
    return buildResult('brainstorm_or_explain', 'brainstorm.short', activeTier);
  }

  // Deterministic Novice intents.
  if (NAVIGATE_VERB_RE.test(text) && NAVIGATE_TARGET_RE.test(text)) {
    return buildResult('app_navigate', 'app.navigate', activeTier);
  }
  const isRuleExplanationQuestion =
    /(?:^|[\s,.;:!?()'"-])(?:wie\s+funktioniert|was\s+ist|was\s+sind|what\s+is|what\s+are|how\s+does)(?=$|[\s,.;:!?()'"-])/i.test(
      text,
    );
  if (!isRuleExplanationQuestion && ROLL_CALC_RE.test(text)) {
    if (
      /(?:^|[\s,.;:!?()'"-])(?:w[uü]rfl(?:e|n)?|w[uü]rfel(?:probe|wurf)?|roll(?:ing)?|probe|check|w20|d20|chance|wahrscheinlichkeit|probability|odds|schleich(?:en|e)?|stealth|heimlichkeit|bonus|sg\s*\d+|dc\s*\d+)(?=$|[\s,.;:!?()'"-])/i.test(
        text,
      )
    ) {
      return buildResult('roll_calc', 'character.roll_calc', activeTier);
    }
  }
  if (SHEET_INSPECT_RE.test(text)) {
    return buildResult('sheet_inspect', 'sheet.inspect', activeTier);
  }
  if (RULEBOOK_LOOKUP_RE.test(text)) {
    return buildResult('rulebook_lookup', 'rulebook.lookup', activeTier);
  }
  if (ROLL_CALC_RE.test(text)) {
    return buildResult('roll_calc', 'character.roll_calc', activeTier);
  }

  // Short ambiguous queries default to offline rulebook lookup (so Novice remains useful).
  // Longer open-ended prompts with no rules/sheet signal recommend Scholar freeform explanation.
  const wordCount = text.split(/\s+/).filter(Boolean).length;
  if (wordCount >= 10) {
    return buildResult('brainstorm_or_explain', 'chat.freeform_explain', activeTier);
  }
  return buildResult('rulebook_lookup', 'rulebook.lookup', activeTier);
}

const STRONG_RULE_TERM_RE =
  /(?:^|[\s,.;:!?()'"-])(?:regel(?:n|buch|erk[aä]rung)?|rule(?:s|book)?|§\s*\d+|w20|d20|w[uü]rfl(?:e|n|el)|w[uü]rfel(?:n|probe|wurf)?|probe|proben|schleich(?:en|e)?|stealth|heimlichkeit|initiative|kritisch(?:e[rn]?)?|crit(?:ical)?|nat\s*20|nat\s*1|erfolgsgrad(?:e)?|degrees?\s+of\s+success|vorteil|nachteil|advantage|disadvantage|momentum|schaden|damage|traglast|encumbrance|inventar|inventory|attribut(?:e|werte)?|attributes?|fertigkeit(?:en)?|bonuses?|modifikator|modifier|sg\s*\d+|dc\s*\d+|gelegenheit(?:sangriff)?|opportunity\s+attack|charakterbogen|character\s+sheet|erfahrungsbonus|experience\s+bonus|xp|ep|hp|leben(?:spunkte)?|ausdauer|stamina|hit\s*points|carry\s+weight|schwierigkeit(?:en)?|difficulty|basischeck|base\s+check)(?=$|[\s,.;:!?()'"-])/i;

/**
 * Selective RAG gate for Scholar: attach SagaTree rulebook excerpts and deterministic widgets
 * only when the prompt genuinely asks about rules, rolls/checks, character sheet, or navigation.
 */
export function shouldAttachRulebookRag(
  prompt: string,
  locale: AibertoTierLocale = 'de',
): boolean {
  const trimmed = prompt.trim().slice(0, MAX_CLASSIFY_PROMPT_CHARS);
  if (!trimmed) return false;
  const classification = classifyAibertoIntent(trimmed, 'scholar', locale);
  if (
    classification.intent === 'write_action' ||
    classification.intent === 'story_longform' ||
    classification.intent === 'brainstorm_or_explain'
  ) {
    return false;
  }
  if (classification.intent === 'app_navigate') return true;
  if (classification.intent === 'sheet_inspect') return true;
  if (STRONG_RULE_TERM_RE.test(trimmed)) return true;
  return false;
}
