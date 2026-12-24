/**
 * aiberto-tiers — dedicated public barrel for Aiberto 3-tier contracts, widgets & Novice engine (AIB-T1).
 * Location: src/domains/ai-providers/aiberto-tiers.ts
 *
 * Kept separate from `index.ts` to preserve the frozen `infra-ai` migration source contract hash
 * and avoid pulling the rulebook index into lightweight consumers like `aiberto-prefs.ts`.
 */
export {
  AIBERTO_CAPABILITIES,
  AIBERTO_TIERS,
  AIBERTO_TIER_CAPABILITIES,
  AIBERTO_TIER_LABELS,
  AIBERTO_TIER_ORDER,
  classifyAibertoIntent,
  getAibertoTierLabel,
  parseAibertoTier,
  requiredTierForCapability,
  tierHasCapability,
  type AibertoCapability,
  type AibertoIntentClassification,
  type AibertoIntentKind,
  type AibertoTier,
  type AibertoTierLocale,
  type AibertoUpgradeRequired,
} from './aiberto-tier-contract';
export {
  AIBERTO_STANDARD_DCS,
  AIBERTO_WIDGET_MAX_ACTIONS,
  AIBERTO_WIDGET_MAX_COLUMNS,
  AIBERTO_WIDGET_MAX_LABEL_CHARS,
  AIBERTO_WIDGET_MAX_ROWS,
  AIBERTO_WIDGET_MAX_SERIES,
  AIBERTO_WIDGET_MAX_TEXT_CHARS,
  buildStandardDcProbabilities,
  computeD20SuccessProbabilityPct,
  isAllowlistedAibertoNavigateTarget,
  normalizeAibertoNavigateTarget,
  validateAibertoReplyBlock,
  validateAibertoReplyBlocks,
  type AibertoChartColorToken,
  type AibertoChartSeries,
  type AibertoChartType,
  type AibertoDcProbability,
  type AibertoQuickAction,
  type AibertoReplyBlock,
  type AibertoRollModifier,
  type AibertoTableColumn,
} from './aiberto-widget-contract';
export {
  DEFAULT_NOVICE_EXAMPLE_CHARACTER,
  computeApplicableExperienceBonus,
  computeGlobalExperienceBonus,
  expandBilingualSynonyms,
  runAibertoNoviceEngine,
  searchRulebookHybrid,
  type NoviceAttributeKey,
  type NoviceCharacterContext,
  type NoviceCharacterSkillContext,
  type NoviceCitation,
  type NoviceEngineInput,
  type NoviceEngineResult,
  type NoviceInventoryItemContext,
} from './aiberto-novice-engine';
