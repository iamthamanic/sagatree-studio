/**
 * knowledge — public barrel for the AIberto Novice 2.0 Visual Rule Lexicon & 5-source
 * hybrid search index (Issue #1566).
 * Location: src/domains/rulebook/knowledge.ts
 */
export {
  VISUAL_RULE_CATEGORIES,
  VISUAL_RULE_CATEGORY_META,
  assertVisualRuleGuides,
  formatLiveGuideExample,
  getVisualRuleGuideById,
  listVisualRuleGuides,
  listVisualRuleGuidesByCategory,
  type LocalizedText,
  type VisualGuideLiveCharacterSnapshot,
  type VisualRuleCategoryId,
  type VisualRuleCategoryMeta,
  type VisualRuleFaq,
  type VisualRuleFaqVerdict,
  type VisualRuleGuide,
  type VisualRuleIconKey,
  type VisualRuleLiveExampleTemplate,
  type VisualRuleStep,
} from './visual-rule-guides';

export {
  getUnifiedKnowledgeStats,
  listRecommendedCoreAbilities,
  searchUnifiedKnowledge,
  type UnifiedKnowledgeSourceKind,
  type UnifiedKnowledgeStats,
  type UnifiedSearchHit,
  type UnifiedSearchOptions,
} from './hybrid-search';
