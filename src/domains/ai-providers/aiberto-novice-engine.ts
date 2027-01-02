/**
 * aiberto-novice-engine — offline bilingual rules, synonym/BM25/fuzzy search & live widgets (AIB-T1).
 * Location: src/domains/ai-providers/aiberto-novice-engine.ts
 *
 * Pure domain module: no React, no DOM/window, no HTTP.
 * Uses the unified cached search index in `src/domains/rulebook/knowledge.ts`.
 */
import type { RulebookIndex, RulebookSearchHit } from '../rulebook';
import { getRulebookSection, sanitizeRulebookExcerpt, tokenizeQuery } from '../rulebook';
import { searchUnifiedKnowledge } from '../rulebook/knowledge';
import {
  buildInteractiveSkillOptions,
  computeExactProbeOdds,
  type BuildCheckArmorItem,
  type BuildCheckContainerSummary,
} from './aiberto-novice-widgets';
import {
  matchCuratedFaqQuery,
  parseNoviceQueryParams,
  synthesizeNoviceKnowledgeReply,
} from './aiberto-novice-synthesizer';
import {
  getSagaTreeAppliedExperienceBonus,
  getSagaTreeExperienceBonus,
} from '../rules/sagatree/skill-progression';
import { carryCapacity } from '../rules/sagatree/items/carry-capacity';
import {
  classifyAibertoIntent,
  type AibertoIntentClassification,
  type AibertoTier,
  type AibertoTierLocale,
} from './aiberto-tier-contract';
import {
  buildStandardDcProbabilities,
  isAllowlistedAibertoNavigateTarget,
  type AibertoReplyBlock,
} from './aiberto-widget-contract';
import {
  composeNovicePhrase,
  detectNoviceConversationalCategory,
  isStandaloneGreeting,
  sanitizeNoviceParam,
  type NoviceTableContext,
} from './novice-phrase-bank';

export type NoviceAttributeKey = 'ST' | 'GE' | 'AU' | 'VE' | 'WA' | 'CH';

export type NoviceCharacterSkillContext = {
  readonly rank: number;
  readonly attribute?: NoviceAttributeKey;
  readonly specializationBonus?: number;
  readonly specializations?: readonly string[];
};

export type NoviceInventoryItemContext = {
  readonly name: string;
  readonly weight: number;
  readonly quantity: number;
};

export type NoviceCharacterContext = {
  readonly id?: string;
  readonly name: string;
  readonly level: number;
  readonly isExample?: boolean;
  readonly attributes: Readonly<Record<NoviceAttributeKey, number>>;
  readonly skills?: Readonly<Record<string, NoviceCharacterSkillContext>>;
  readonly inventoryItems?: readonly NoviceInventoryItemContext[];
  readonly maxCarryWeight?: number;
  readonly archetype?: string;
  readonly archetypeKey?: string;
  readonly essence?: string;
  readonly essenceKey?: string;
  readonly speciesDisplayName?: string;
  readonly equippedArmor?: readonly BuildCheckArmorItem[];
  readonly containers?: readonly BuildCheckContainerSummary[];
  readonly totalLoad?: number;
  readonly abilityIds?: readonly string[];
  readonly validationIssues?: readonly string[];
  readonly unspentAttributePoints?: number;
  readonly unspentSkillPoints?: number;
  readonly unspentSpeciesTraitPoints?: number;
};

export type NoviceEngineInput = {
  readonly prompt: string;
  readonly locale: AibertoTierLocale;
  readonly index: RulebookIndex;
  readonly character?: NoviceCharacterContext | null;
  readonly activeTier?: AibertoTier;
  readonly recentPhraseIds?: readonly string[];
  readonly tableContext?: NoviceTableContext | null;
};

export type NoviceCitation = {
  readonly sectionId: string;
  readonly title: string;
  readonly number: string | null;
};

export type NoviceEngineResult = {
  readonly intent: AibertoIntentClassification;
  readonly summaryText: string;
  readonly blocks: readonly AibertoReplyBlock[];
  readonly citations: readonly NoviceCitation[];
  readonly hits: readonly RulebookSearchHit[];
  readonly usedFallbackCharacter: boolean;
  readonly ruleFactsForRag: string;
  readonly usedPhraseIds: readonly string[];
};

/** Default sample hero shown clearly labeled when no active character context is provided. */
export const DEFAULT_NOVICE_EXAMPLE_CHARACTER: NoviceCharacterContext = Object.freeze({
  name: 'Beispiel-Held (St. 3)',
  level: 3,
  isExample: true,
  attributes: Object.freeze({ ST: 2, GE: 3, AU: 2, VE: 1, WA: 2, CH: 1 }),
  skills: Object.freeze({
    heimlichkeit: Object.freeze({ rank: 2, attribute: 'GE' as const }),
    aufmerksamkeit: Object.freeze({ rank: 2, attribute: 'WA' as const }),
    athletik: Object.freeze({ rank: 1, attribute: 'ST' as const }),
    akrobatik: Object.freeze({ rank: 1, attribute: 'GE' as const }),
    nahkampf: Object.freeze({ rank: 2, attribute: 'ST' as const }),
    fernkampf: Object.freeze({ rank: 1, attribute: 'GE' as const }),
    überzeugen: Object.freeze({ rank: 1, attribute: 'CH' as const }),
    ermitteln: Object.freeze({ rank: 1, attribute: 'VE' as const }),
  }),
  inventoryItems: Object.freeze([
    Object.freeze({ name: 'Kurzschwert / Short Sword', weight: 2, quantity: 1 }),
    Object.freeze({ name: 'Lederrüstung / Leather Armor', weight: 3, quantity: 1 }),
    Object.freeze({ name: 'Reiseproviant / Rations', weight: 1, quantity: 2 }),
    Object.freeze({ name: 'Seil (15m) / Rope', weight: 1, quantity: 1 }),
  ]),
  maxCarryWeight: 9,
});

const ATTR_LABELS: Readonly<Record<NoviceAttributeKey, Readonly<Record<AibertoTierLocale, string>>>> =
  Object.freeze({
    ST: Object.freeze({ de: 'Stärke', en: 'Strength' }),
    GE: Object.freeze({ de: 'Geschicklichkeit', en: 'Dexterity' }),
    AU: Object.freeze({ de: 'Ausdauer', en: 'Endurance' }),
    VE: Object.freeze({ de: 'Verstand', en: 'Intellect' }),
    WA: Object.freeze({ de: 'Wahrnehmung', en: 'Perception' }),
    CH: Object.freeze({ de: 'Charisma', en: 'Charisma' }),
  });

const ATTR_SHORT: Readonly<Record<NoviceAttributeKey, Readonly<Record<AibertoTierLocale, string>>>> =
  Object.freeze({
    ST: Object.freeze({ de: 'ST', en: 'STR' }),
    GE: Object.freeze({ de: 'GE', en: 'DEX' }),
    AU: Object.freeze({ de: 'AU', en: 'END' }),
    VE: Object.freeze({ de: 'VE', en: 'INT' }),
    WA: Object.freeze({ de: 'WA', en: 'PER' }),
    CH: Object.freeze({ de: 'CH', en: 'CHA' }),
  });

/** Bilingual TTRPG synonym clusters used for query expansion & BM25 boosting. */
const SYNONYM_CLUSTERS: readonly (readonly string[])[] = Object.freeze([
  ['crit', 'critical', 'kritisch', 'kritischer', 'nat20', 'nat1', 'erfolgsgrad', 'erfolgsgrade'],
  ['hp', 'hitpoints', 'leben', 'lebenspunkte', 'trefferpunkte', 'ausdauer', 'schaden', 'damage', 'wunden'],
  ['stealth', 'sneak', 'schleichen', 'heimlichkeit', 'verstecken', 'hide', 'unbemerkt'],
  ['probe', 'proben', 'check', 'roll', 'wurfel', 'wurfeln', 'w20', 'd20', 'basischeck'],
  ['initiative', 'reihenfolge', 'turn', 'kampfbeginn', 'aufmerksamkeit', 'perception'],
  ['gelegenheit', 'gelegenheitsangriff', 'opportunity', 'passierschlag', 'reaktion'],
  ['vorteil', 'advantage', 'nachteil', 'disadvantage', 'doppelt'],
  ['sg', 'dc', 'schwierigkeit', 'schwierigkeiten', 'difficulty', 'zielwert', 'target'],
  ['drive', 'momentum', 'antrieb', 'ressource', 'schicksal'],
  ['xp', 'ep', 'erfahrung', 'erfahrungsbonus', 'level', 'stufe', 'stufenaufstieg', 'eb'],
  ['inventar', 'inventory', 'traglast', 'gewicht', 'weight', 'encumbrance', 'ausrustung', 'equipment', 'lastpunkte'],
  ['athletik', 'athletics', 'klettern', 'climb', 'springen', 'schwimmen'],
  ['akrobatik', 'acrobatics', 'ausweichen', 'balancieren'],
  ['fingerfertigkeit', 'sleight', 'taschendiebstahl', 'lockpick', 'schloss'],
  ['nahkampf', 'melee', 'schwert', 'sword', 'attack', 'angriff'],
  ['fernkampf', 'ranged', 'bogen', 'bow', 'schuss'],
  ['uberzeugen', 'persuasion', 'diplomatie', 'verhandeln'],
  ['tauschen', 'deception', 'luge', 'bluff'],
  ['einschuchtern', 'intimidation', 'bedrohen'],
  ['ermitteln', 'investigate', 'investigation', 'suchen', 'hinweis'],
  ['medizin', 'medicine', 'heilen', 'heal', 'stabilisieren'],
  ['uberleben', 'survival', 'spuren', 'wildnis'],
]);

const SKILL_DEFINITIONS: readonly {
  readonly key: string;
  readonly attr: NoviceAttributeKey;
  readonly de: string;
  readonly en: string;
  readonly aliases: readonly string[];
}[] = Object.freeze([
  { key: 'heimlichkeit', attr: 'GE', de: 'Heimlichkeit', en: 'Stealth', aliases: ['heimlichkeit', 'schleichen', 'schleiche', 'stealth', 'sneak', 'verstecken', 'hide'] },
  { key: 'aufmerksamkeit', attr: 'WA', de: 'Aufmerksamkeit', en: 'Perception', aliases: ['aufmerksamkeit', 'wahrnehmung', 'perception', 'initiative', 'spot', 'bemerken'] },
  { key: 'athletik', attr: 'ST', de: 'Athletik', en: 'Athletics', aliases: ['athletik', 'athletics', 'klettern', 'climb', 'schwimmen', 'springen'] },
  { key: 'akrobatik', attr: 'GE', de: 'Akrobatik', en: 'Acrobatics', aliases: ['akrobatik', 'acrobatics', 'balance', 'balancieren'] },
  { key: 'fingerfertigkeit', attr: 'GE', de: 'Fingerfertigkeit', en: 'Sleight of Hand', aliases: ['fingerfertigkeit', 'sleight', 'lockpick', 'taschendiebstahl'] },
  { key: 'nahkampf', attr: 'ST', de: 'Nahkampf', en: 'Melee', aliases: ['nahkampf', 'melee', 'schwert', 'sword', 'angriff', 'attack'] },
  { key: 'fernkampf', attr: 'GE', de: 'Fernkampf', en: 'Ranged', aliases: ['fernkampf', 'ranged', 'bogen', 'bow'] },
  { key: 'überzeugen', attr: 'CH', de: 'Überzeugen', en: 'Persuasion', aliases: ['uberzeugen', 'überzeugen', 'persuasion', 'persuade', 'diplomatie'] },
  { key: 'täuschen', attr: 'CH', de: 'Täuschen', en: 'Deception', aliases: ['tauschen', 'täuschen', 'deception', 'bluff', 'luge'] },
  { key: 'einschüchtern', attr: 'CH', de: 'Einschüchtern', en: 'Intimidation', aliases: ['einschuchtern', 'einschüchtern', 'intimidation', 'intimidate'] },
  { key: 'ermitteln', attr: 'VE', de: 'Ermitteln', en: 'Investigation', aliases: ['ermitteln', 'investigate', 'investigation', 'nachforschen'] },
  { key: 'wissen', attr: 'VE', de: 'Wissen', en: 'Knowledge', aliases: ['wissen', 'knowledge', 'lore', 'history'] },
  { key: 'technik', attr: 'VE', de: 'Technik', en: 'Technology', aliases: ['technik', 'technology', 'craft', 'mechanik'] },
  { key: 'medizin', attr: 'VE', de: 'Medizin', en: 'Medicine', aliases: ['medizin', 'medicine', 'heilen', 'heal', 'stabilisieren'] },
  { key: 'überleben', attr: 'WA', de: 'Überleben', en: 'Survival', aliases: ['uberleben', 'überleben', 'survival', 'spuren'] },
  { key: 'menschenkenntnis', attr: 'WA', de: 'Menschenkenntnis', en: 'Insight', aliases: ['menschenkenntnis', 'insight'] },
  { key: 'auftreten', attr: 'CH', de: 'Auftreten', en: 'Performance', aliases: ['auftreten', 'performance'] },
  { key: 'fortbewegungsmittel', attr: 'GE', de: 'Fortbewegungsmittel', en: 'Vehicles', aliases: ['fortbewegungsmittel', 'vehicles', 'reiten', 'fahren'] },
]);

const NAV_ROUTES: readonly {
  readonly path: string;
  readonly de: string;
  readonly en: string;
  readonly keywords: readonly string[];
}[] = Object.freeze([
  { path: '/', de: 'Dashboard öffnen', en: 'Open Dashboard', keywords: ['dashboard', 'startseite', 'home'] },
  { path: '/library', de: 'Bibliothek öffnen', en: 'Open Library', keywords: ['bibliothek', 'library'] },
  { path: '/library/player-characters', de: 'Charaktere öffnen', en: 'Open Characters', keywords: ['charaktere', 'characters', 'helden'] },
  { path: '/character-editor', de: 'Charakter-Editor öffnen', en: 'Open Character Editor', keywords: ['charakter-editor', 'character-editor', 'charakter editor', 'character editor'] },
  { path: '/library/worlds', de: 'Welten / Atlas öffnen', en: 'Open Worlds / Atlas', keywords: ['welten', 'worlds', 'atlas'] },
  { path: '/sagas', de: 'Sagas öffnen', en: 'Open Sagas', keywords: ['saga', 'sagas'] },
  { path: '/library/items', de: 'Items öffnen', en: 'Open Items', keywords: ['items', 'gegenstände', 'ausrüstung'] },
  { path: '/settings/ai', de: 'KI-Einstellungen öffnen', en: 'Open AI Settings', keywords: ['ki-einstellungen', 'ai-settings', 'ai settings', 'provider', 'ollama', 'byok'] },
  { path: '/settings/profile', de: 'Einstellungen öffnen', en: 'Open Settings', keywords: ['einstellungen', 'settings', 'profil', 'profile'] },
]);

function normalizeToken(value: string): string {
  return value
    .replace(/ß/g, 'ss')
    .replace(/ẞ/g, 'ss')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

const MAX_NOVICE_PROMPT_CHARS = 4_000;
const MAX_EXPANDED_TERMS = 40;
const MAX_SEARCH_LIMIT = 20;

/** Bounded Levenshtein distance (returns > maxDist early for fast fuzzy checks). */
function editDistanceWithin(a: string, b: string, maxDist = 1): number {
  if (Math.abs(a.length - b.length) > maxDist) return maxDist + 1;
  if (a === b) return 0;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i += 1) {
    const curr = [i];
    let rowMin = i;
    for (let j = 1; j <= b.length; j += 1) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      const val = Math.min(prev[j]! + 1, curr[j - 1]! + 1, prev[j - 1]! + cost);
      curr.push(val);
      if (val < rowMin) rowMin = val;
    }
    if (rowMin > maxDist) return maxDist + 1;
    prev = curr;
  }
  return prev[b.length]!;
}

/** Expand query tokens via bilingual TTRPG synonym clusters (bounded to prevent DoS). */
export function expandBilingualSynonyms(query: string): string[] {
  const safeQuery = query.slice(0, MAX_NOVICE_PROMPT_CHARS);
  const baseTokens = tokenizeQuery(safeQuery).map(normalizeToken).slice(0, 16);
  const expanded = new Set<string>(baseTokens);
  for (const token of baseTokens) {
    for (const cluster of SYNONYM_CLUSTERS) {
      if (cluster.some((term) => term === token || (token.length >= 5 && term.length >= 5 && editDistanceWithin(token, term, 1) <= 1))) {
        for (const term of cluster) {
          expanded.add(term);
          if (expanded.size >= MAX_EXPANDED_TERMS) return [...expanded];
        }
      }
    }
  }
  return [...expanded];
}

/**
 * Search the SagaTree rulebook via the unified cached hybrid index (`searchUnifiedKnowledge`),
 * returning rulebook-section hits with sanitized excerpts in < 5 ms.
 */
export function searchRulebookHybrid(
  index: RulebookIndex,
  query: string,
  limit = 4,
): RulebookSearchHit[] {
  const trimmed = query.trim().slice(0, MAX_NOVICE_PROMPT_CHARS);
  if (!trimmed) return [];
  const safeLimit = Math.max(1, Math.min(MAX_SEARCH_LIMIT, Math.floor(Number.isFinite(limit) ? limit : 4)));
  const hits = searchUnifiedKnowledge(trimmed, {
    index,
    limit: safeLimit,
    sources: ['rulebook-section'],
  });
  const out: RulebookSearchHit[] = [];
  for (const hit of hits) {
    if (!hit.sectionId) continue;
    const section = getRulebookSection(index, hit.sectionId);
    if (!section) continue;
    out.push({
      sectionId: section.id,
      title: section.title,
      number: section.number,
      normativity: section.normativity,
      score: hit.score,
      snippet: sanitizeRulebookExcerpt(hit.snippet || section.bodyMarkdown || section.title, tokenizeQuery(trimmed), 220),
      source: section.source,
    });
  }
  return out;
}

/** Canonical SagaTree §4.1/§5.3 global experience bonus (Lv 1–4=+1, 5–8=+2, 9–12=+3, 13–16=+4, 17–20=+5). */
export function computeGlobalExperienceBonus(level: number): number {
  return getSagaTreeExperienceBonus(Number.isFinite(level) ? level : 1);
}

/** Canonical SagaTree §2.1/§5.3 applicable experience bonus: 0 if rank=0, else min(globalEB, rank + 1). */
export function computeApplicableExperienceBonus(globalEb: number, skillRank: number): number {
  if (!Number.isFinite(skillRank) || skillRank <= 0) return 0;
  return Math.min(Math.max(0, globalEb), Math.max(0, Math.round(skillRank)) + 1);
}

function detectSkillFromPrompt(prompt: string): (typeof SKILL_DEFINITIONS)[number] | null {
  const words = normalizeToken(prompt)
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length >= 2);
  for (const def of SKILL_DEFINITIONS) {
    if (def.aliases.some((alias) => {
      const a = normalizeToken(alias);
      return words.includes(a) || (a.length >= 6 && words.some((w) => w.includes(a)));
    })) {
      return def;
    }
  }
  return null;
}

function formatSigned(value: number): string {
  return value >= 0 ? `+${value}` : `${value}`;
}

function stripLeadingSectionNumber(title: string, num: string | null): string {
  if (!num) return title;
  const escaped = num.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return title.replace(new RegExp(`^§?\\s*${escaped}\\s*[-·:.]?\\s*`), '').trim() || title;
}

function buildRuleCards(hits: readonly RulebookSearchHit[]): AibertoReplyBlock[] {
  return hits.slice(0, 2).map((hit) => ({
    type: 'rule-card',
    sectionId: hit.sectionId,
    title: stripLeadingSectionNumber(hit.title, hit.number),
    number: hit.number,
    excerpt: hit.snippet,
    citationId: hit.sectionId,
  }));
}

function formatCitations(hits: readonly RulebookSearchHit[]): NoviceCitation[] {
  return hits.slice(0, 3).map((hit) => ({
    sectionId: hit.sectionId,
    title: stripLeadingSectionNumber(hit.title, hit.number),
    number: hit.number,
  }));
}

function buildRuleFacts(hits: readonly RulebookSearchHit[]): string {
  return hits
    .slice(0, 4)
    .map((h) => `[cite:${h.sectionId}] ${h.title}: ${h.snippet}`)
    .join('\n');
}

function detectNavigateTargets(prompt: string): typeof NAV_ROUTES[number][] {
  const norm = normalizeToken(prompt);
  const words = norm.split(/[^a-z0-9-]+/).filter((w) => w.length >= 2);
  const matches = NAV_ROUTES.filter((route) =>
    route.keywords.some((kw) => {
      const k = normalizeToken(kw);
      return k.includes(' ') ? norm.includes(k) : words.includes(k);
    }),
  );
  // Deduplicate keeping most specific match first (e.g., character-editor over characters).
  return matches.filter((m) => isAllowlistedAibertoNavigateTarget(m.path)).slice(0, 3);
}

function isInventoryQuery(prompt: string): boolean {
  return /\b(?:inventar|inventory|traglast|gewicht|weight|encumbrance|lastpunkte|loadout|ausr[uü]stung)\b/i.test(
    prompt,
  );
}

/**
 * Execute the offline Novice engine for any German or English prompt.
 */
export function runAibertoNoviceEngine(input: NoviceEngineInput): NoviceEngineResult {
  const locale: AibertoTierLocale = input.locale === 'en' ? 'en' : 'de';
  const activeTier = input.activeTier ?? 'novice';
  const prompt = (typeof input.prompt === 'string' ? input.prompt : '').trim().slice(0, MAX_NOVICE_PROMPT_CHARS);
  const intent = classifyAibertoIntent(prompt, activeTier, locale);
  const usedFallbackCharacter = !input.character || input.character.isExample === true;
  const character = input.character ?? DEFAULT_NOVICE_EXAMPLE_CHARACTER;
  const recentPhraseIds = input.recentPhraseIds ?? [];
  const tableContext: NoviceTableContext = {
    sagaName: input.tableContext?.sagaName,
    worldName: input.tableContext?.worldName,
    characterName: input.tableContext?.characterName ?? (usedFallbackCharacter ? null : character.name),
    activeRoute: input.tableContext?.activeRoute,
    query: prompt,
  };

  // 0) Standalone greeting short-circuit (fast, warm, never triggers false rule hits).
  if (isStandaloneGreeting(prompt)) {
    const greet = composeNovicePhrase({
      category: 'greeting',
      locale,
      seed: prompt,
      recentPhraseIds,
      context: tableContext,
      includeOpener: false,
    });
    return {
      intent,
      summaryText: greet.text,
      blocks: [
        { type: 'markdown', text: greet.text },
        {
          type: 'quick-actions',
          title: locale === 'en' ? 'Next steps:' : 'Weiter geht’s:',
          actions: [...greet.followUpActions],
        },
      ],
      citations: [],
      hits: [],
      usedFallbackCharacter,
      ruleFactsForRag: '',
      usedPhraseIds: greet.usedPhraseIds,
    };
  }

  // Search rulebook once using hybrid BM25/synonym/fuzzy search.
  const searchQuery =
    intent.intent === 'roll_calc'
      ? `${prompt} basischeck schwierigkeit`
      : prompt;
  const hits = searchRulebookHybrid(input.index, searchQuery, 4);
  const citations = formatCitations(hits);
  const ruleFactsForRag = buildRuleFacts(hits);

  // 0b) Curated FAQ exact-match routing before generic intent/upgrade fallbacks (keeps write/story gated).
  if (intent.intent !== 'write_action' && intent.intent !== 'story_longform') {
    const faqMatch = matchCuratedFaqQuery({ prompt, locale, index: input.index, character });
    if (faqMatch) {
      return { intent, summaryText: faqMatch.summaryText, blocks: faqMatch.blocks, citations: faqMatch.citations, hits, usedFallbackCharacter, ruleFactsForRag: faqMatch.ragFacts || ruleFactsForRag, usedPhraseIds: recentPhraseIds };
    }
  }

  // 1) Tier upgrade gate when prompt requires Scholar or Sage.
  if (!intent.allowed && intent.upgradeRequired) {
    const req = intent.upgradeRequired.requiredTier;
    const isSage = req === 'sage';
    const title = isSage
      ? locale === 'en'
        ? 'Sage required for this request'
        : 'Weiser erforderlich für diese Anfrage'
      : locale === 'en'
        ? 'Scholar recommended for this request'
        : 'Gelehrter erforderlich für diese Anfrage';
    const explanation = isSage
      ? intent.upgradeRequired.reasonKey === 'aiberto.upgrade.reason.write'
        ? locale === 'en'
          ? 'Confirmed write actions (creating, updating, or adding items) are exclusive to Sage (BYOK/Ollama + confirmation card).'
          : 'Bestätigte Schreib-Aktionen (Anlegen, Ändern oder Hinzufügen von Einträgen) sind erst ab Weiser verfügbar (BYOK/Ollama + Bestätigungskarte).'
        : locale === 'en'
          ? 'Long-form stories, full adventures, and dynamic AI widgets require Sage (BYOK/Ollama).'
          : 'Lange Geschichten, vollständige Abenteuer und dynamische KI-Widgets benötigen Weiser (BYOK/Ollama).'
      : locale === 'en'
        ? 'Freeform explanations and short brainstorming require Scholar (local WebGPU model) or Sage.'
        : 'Freie Erklärungen und kurzes Brainstorming benötigen Gelehrter (lokales WebGPU-Modell) oder Weiser.';
    const ctaLabel = isSage
      ? locale === 'en'
        ? 'Switch to Sage'
        : 'Zu Weiser wechseln'
      : locale === 'en'
        ? 'Switch to Scholar'
        : 'Zu Gelehrter wechseln';

    const upgradePhrase = composeNovicePhrase({
      category: 'llm_upgrade_hint',
      locale,
      seed: prompt,
      recentPhraseIds,
      context: tableContext,
      includeOpener: false,
      requiredTier: req,
    });
    const combinedExplanation = `${explanation} ${upgradePhrase.text}`.slice(0, 600);

    const blocks: AibertoReplyBlock[] = [
      {
        type: 'upgrade-card',
        requiredTier: req,
        title,
        explanation: combinedExplanation,
        ctaLabel,
      },
      ...(hits.length > 0 && intent.intent !== 'write_action' && intent.intent !== 'story_longform'
        ? buildRuleCards(hits.slice(0, 1))
        : []),
    ];
    return {
      intent,
      // Keep summaryText empty when upgrade-card is primary so AibertoChatPanel doesn't duplicate text.
      summaryText: '',
      blocks,
      citations: intent.intent === 'write_action' ? [] : citations.slice(0, 1),
      hits,
      usedFallbackCharacter,
      ruleFactsForRag,
      usedPhraseIds: upgradePhrase.usedPhraseIds,
    };
  }

  // 1b) Direct Build-Check or Armor-Stacking questions (Issue #1566 Slice 2)
  const parsedParams = parseNoviceQueryParams(prompt);
  if (parsedParams.isBuildCheck || parsedParams.isArmorStackQuestion) {
    const synthSpecial = synthesizeNoviceKnowledgeReply({ prompt, locale, index: input.index, character });
    if (synthSpecial) {
      return {
        intent,
        summaryText: synthSpecial.summaryText,
        blocks: synthSpecial.blocks,
        citations: synthSpecial.citations,
        hits,
        usedFallbackCharacter,
        ruleFactsForRag: synthSpecial.ragFacts,
        usedPhraseIds: recentPhraseIds,
      };
    }
  }

  // 2) Live Roll Calculator + SG 8/12/15/18 probability bar chart.
  if (intent.intent === 'roll_calc') {
    const skillDef = detectSkillFromPrompt(prompt);
    const skillKey = skillDef?.key ?? 'heimlichkeit';
    const skillLabel = skillDef ? skillDef[locale] : locale === 'en' ? 'Base Check' : 'Basischeck';
    const charSkill = character.skills?.[skillKey];
    const candidateAttr = charSkill?.attribute ?? skillDef?.attr ?? 'GE';
    const attrKey: NoviceAttributeKey = Object.prototype.hasOwnProperty.call(ATTR_SHORT, candidateAttr)
      ? candidateAttr
      : 'GE';
    const attrValue = Number.isFinite(character.attributes[attrKey]) ? character.attributes[attrKey] : 0;
    const rank = charSkill && Number.isFinite(charSkill.rank) ? Math.max(0, Math.round(charSkill.rank)) : 0;
    const promptNorm = prompt.toLowerCase();
    const matchedSpec = charSkill?.specializations?.find((s) => {
      const needle = s.trim().toLowerCase();
      return needle.length >= 3 && promptNorm.includes(needle);
    });
    const explicitSpecBonus =
      charSkill && Number.isFinite(charSkill.specializationBonus)
        ? charSkill.specializationBonus!
        : 0;
    const specBonus = explicitSpecBonus !== 0 ? explicitSpecBonus : matchedSpec ? 2 : 0;
    const globalEb = computeGlobalExperienceBonus(character.level);
    const appliedEb = getSagaTreeAppliedExperienceBonus(rank, character.level);
    const totalBonus = attrValue + rank + appliedEb + specBonus;

    const dieLabel = locale === 'en' ? 'd20' : 'W20';
    const attrShort = ATTR_SHORT[attrKey][locale];
    const rankLabel = locale === 'en' ? 'Rank' : 'Rang';
    const ebLabel = locale === 'en' ? 'Applied EB' : 'Anwendbarer EB';

    const modifiers = [
      { label: `${attrShort} (${ATTR_LABELS[attrKey][locale]})`, value: attrValue },
      { label: `${rankLabel} (${skillLabel})`, value: rank },
      { label: ebLabel, value: appliedEb },
      ...(specBonus !== 0
        ? [{ label: locale === 'en' ? 'Specialization' : 'Spezialisierung', value: specBonus }]
        : []),
    ];
    const formula = `${dieLabel} ${formatSigned(totalBonus)} (${attrShort} ${formatSigned(attrValue)} + ${rankLabel} ${formatSigned(rank)} + EB ${formatSigned(appliedEb)}${specBonus ? ` + ${locale === 'en' ? 'Spec' : 'Spez'} ${formatSigned(specBonus)}` : ''})`;
    const rollMode = parsedParams.rollMode ?? 'normal';
    const dcProbabilities = buildStandardDcProbabilities(totalBonus, locale).map((d) => ({
      ...d,
      probabilityPct: Math.round(computeExactProbeOdds(totalBonus, d.dc, rollMode, rank > 0).hitPct),
    }));
    const modeTag = rollMode === 'advantage' ? (locale === 'en' ? ' (advantage)' : ' (Vorteil)') : rollMode === 'disadvantage' ? (locale === 'en' ? ' (disadvantage)' : ' (Nachteil)') : '';
    const charName =
      usedFallbackCharacter && character.isExample
        ? locale === 'en'
          ? `Example Hero (Lv. ${character.level})`
          : sanitizeNoviceParam(character.name, 60) || 'Beispiel-Held'
        : sanitizeNoviceParam(character.name, 60) || 'Held';

    const summaryText =
      locale === 'en'
        ? `**${skillLabel} check** for **${charName}**: roll \`${dieLabel} ${formatSigned(totalBonus)}\` (SagaTree §2.1 base check; applicable EB = \`min(${globalEb}, ${rank} + 1)\` = **+${appliedEb}** when trained).`
        : `**${skillLabel}-Probe** für **${charName}**: würfle \`${dieLabel} ${formatSigned(totalBonus)}\` (SagaTree §2.1 Basischeck; anwendbarer EB = \`min(${globalEb}, ${rank} + 1)\` = **+${appliedEb}** bei Rang > 0).`;

    const blocks: AibertoReplyBlock[] = [
      { type: 'markdown', text: summaryText },
      {
        type: 'roll-calculator',
        title:
          locale === 'en'
            ? `${skillLabel} Roll Calculator`
            : `${skillLabel}-Würfelrechner`,
        skillName: skillLabel,
        formula,
        totalBonus,
        modifiers,
        dcProbabilities,
        quickRoll: { die: 20, bonus: totalBonus },
        note: usedFallbackCharacter
          ? locale === 'en'
            ? 'Using example hero values — open a character for live stats.'
            : 'Beispiel-Held aktiv — öffne einen Charakter für deine echten Werte.'
          : undefined,
        interactive: {
          skillKey,
          targetDc: parsedParams.targetDc ?? 15,
          mode: rollMode,
          characterName: charName,
          isExample: usedFallbackCharacter,
          ...(matchedSpec ? { activeSpecialization: matchedSpec } : {}),
          skills: buildInteractiveSkillOptions(character, locale),
        },
      },
      {
        type: 'chart', chartType: 'bar',
        title: locale === 'en' ? `Success Probability (${skillLabel})${modeTag}` : `Trefferwahrscheinlichkeit (${skillLabel})${modeTag}`,
        subtitle: locale === 'en' ? `Total modifier ${formatSigned(totalBonus)} against standard DCs${modeTag}` : `Gesamtbonus ${formatSigned(totalBonus)} gegen Standard-SG${modeTag}`,
        xKey: 'label',
        series: [{ dataKey: 'probabilityPct', label: 'Chance (%)', colorToken: 'cyan' }],
        data: dcProbabilities.map((d) => ({ label: d.label, probabilityPct: d.probabilityPct })),
        unit: '%',
      },
      ...buildRuleCards(hits.slice(0, 1)),
    ];

    return {
      intent,
      summaryText,
      blocks,
      citations,
      hits,
      usedFallbackCharacter,
      ruleFactsForRag,
      usedPhraseIds: recentPhraseIds,
    };
  }

  // 3) Sheet / Inventory inspection → Radar chart (attributes) or Carry-weight bar chart + Table.
  if (intent.intent === 'sheet_inspect') {
    const charName =
      usedFallbackCharacter && character.isExample
        ? locale === 'en'
          ? `Example Hero (Lv. ${character.level})`
          : sanitizeNoviceParam(character.name, 60) || 'Beispiel-Held'
        : sanitizeNoviceParam(character.name, 60) || 'Held';

    if (isInventoryQuery(prompt)) {
      const items = (character.inventoryItems ?? DEFAULT_NOVICE_EXAMPLE_CHARACTER.inventoryItems ?? []).slice(0, 50);
      const maxLoad =
        typeof character.maxCarryWeight === 'number' && Number.isFinite(character.maxCarryWeight)
          ? character.maxCarryWeight
          : carryCapacity(Math.max(0, Number.isFinite(character.attributes.ST) ? character.attributes.ST : 0));
      const totalLoad = items.reduce((sum, item) => {
        const w = Number.isFinite(item.weight) ? Math.max(0, item.weight) : 0;
        const q = Number.isFinite(item.quantity) ? Math.max(0, item.quantity) : 0;
        return sum + w * q;
      }, 0);
      const freeLoad = Math.max(0, maxLoad - totalLoad);
      const summaryText =
        locale === 'en'
          ? `**Inventory load** for **${charName}**: **${totalLoad} / ${maxLoad}** load points (SagaTree §6.7: \`5 + 2 × STR\`).`
          : `**Traglast** für **${charName}**: **${totalLoad} / ${maxLoad}** Lastpunkte (SagaTree §6.7: \`5 + 2 × ST\`).`;

      const blocks: AibertoReplyBlock[] = [
        { type: 'markdown', text: summaryText },
        {
          type: 'chart',
          chartType: 'bar',
          title: locale === 'en' ? 'Carry Weight Overview' : 'Traglast-Übersicht',
          subtitle: `${totalLoad} / ${maxLoad}`,
          xKey: 'bucket',
          series: [
            {
              dataKey: 'load',
              label: locale === 'en' ? 'Load Points' : 'Lastpunkte',
              colorToken: totalLoad > maxLoad ? 'gold' : 'cyan',
            },
          ],
          data: [
            { bucket: locale === 'en' ? 'Carried' : 'Getragen', load: totalLoad },
            { bucket: locale === 'en' ? 'Free' : 'Frei', load: freeLoad },
            { bucket: locale === 'en' ? 'Max Load' : 'Maximum', load: maxLoad },
          ],
        },
        {
          type: 'table',
          title: locale === 'en' ? 'Carried Items' : 'Gegenstände',
          columns: [
            { key: 'name', label: locale === 'en' ? 'Item' : 'Gegenstand', align: 'left' },
            { key: 'qty', label: locale === 'en' ? 'Qty' : 'Anz.', align: 'right' },
            { key: 'weight', label: locale === 'en' ? 'Load' : 'Last', align: 'right' },
          ],
          rows: items.map((item) => ({
            name: item.name,
            qty: item.quantity,
            weight: item.weight * item.quantity,
          })),
        },
        ...buildRuleCards(hits.slice(0, 1)),
      ];

      return {
        intent,
        summaryText,
        blocks,
        citations,
        hits,
        usedFallbackCharacter,
        ruleFactsForRag,
        usedPhraseIds: recentPhraseIds,
      };
    }

    const attrKeys: readonly NoviceAttributeKey[] = ['ST', 'GE', 'AU', 'VE', 'WA', 'CH'];
    const globalEb = computeGlobalExperienceBonus(character.level);
    const radarData = attrKeys.map((key) => ({
      attribute: ATTR_SHORT[key][locale],
      value: character.attributes[key] ?? 0,
    }));
    const skillRows = Object.entries(character.skills ?? {}).slice(0, 50).map(([skillKey, s]) => {
      const def = SKILL_DEFINITIONS.find((d) => d.key === skillKey);
      const candidateAttr = s.attribute ?? def?.attr ?? 'GE';
      const attrKey: NoviceAttributeKey = Object.prototype.hasOwnProperty.call(ATTR_SHORT, candidateAttr)
        ? candidateAttr
        : 'GE';
      const rank = Number.isFinite(s.rank) ? Math.max(0, Math.round(s.rank)) : 0;
      const spec = Number.isFinite(s.specializationBonus) ? s.specializationBonus! : 0;
      const attrVal = Number.isFinite(character.attributes[attrKey]) ? character.attributes[attrKey] : 0;
      const eb = getSagaTreeAppliedExperienceBonus(rank, character.level);
      const total = attrVal + rank + eb + spec;
      return {
        skill: def ? def[locale] : skillKey,
        attr: ATTR_SHORT[attrKey][locale],
        rank,
        total: formatSigned(total),
      };
    });

    const summaryText =
      locale === 'en'
        ? `**Attribute profile** for **${charName}** (Global EB: **+${globalEb}**).${usedFallbackCharacter ? ' Showing example hero values.' : ''}`
        : `**Attribut-Profil** für **${charName}** (Globaler EB: **+${globalEb}**).${usedFallbackCharacter ? ' Zeigt Beispiel-Held-Werte.' : ''}`;

    const blocks: AibertoReplyBlock[] = [
      { type: 'markdown', text: summaryText },
      {
        type: 'chart',
        chartType: 'radar',
        title: locale === 'en' ? 'Character Attributes' : 'Charakter-Attribute',
        subtitle: charName,
        xKey: 'attribute',
        series: [
          {
            dataKey: 'value',
            label: locale === 'en' ? 'Value' : 'Wert',
            colorToken: 'cyan',
          },
        ],
        data: radarData,
      },
      ...(skillRows.length > 0
        ? [
            {
              type: 'table' as const,
              title: locale === 'en' ? 'Skill Modifiers' : 'Fertigkeits-Modifikatoren',
              columns: [
                { key: 'skill', label: locale === 'en' ? 'Skill' : 'Fertigkeit', align: 'left' as const },
                { key: 'attr', label: locale === 'en' ? 'Attr.' : 'Attr.', align: 'left' as const },
                { key: 'rank', label: locale === 'en' ? 'Rank' : 'Rang', align: 'right' as const },
                { key: 'total', label: locale === 'en' ? 'Total' : 'Gesamt', align: 'right' as const },
              ],
              rows: skillRows,
            },
          ]
        : []),
    ];

    return {
      intent,
      summaryText,
      blocks,
      citations,
      hits,
      usedFallbackCharacter,
      ruleFactsForRag,
      usedPhraseIds: recentPhraseIds,
    };
  }

  // 4) Navigation intent → Quick-action allowlisted chips.
  if (intent.intent === 'app_navigate') {
    const targets = detectNavigateTargets(prompt);
    const actions = (targets.length > 0 ? targets : [NAV_ROUTES[0]!]).map((route, idx) => ({
      id: `nav-${idx}`,
      label: route[locale],
      kind: 'navigate' as const,
      target: route.path,
    }));
    const summaryText =
      locale === 'en'
        ? 'Here are the matching SagaTree screens:'
        : 'Hier sind die passenden SagaTree-Bereiche:';
    return {
      intent,
      summaryText,
      blocks: [
        { type: 'markdown', text: summaryText },
        {
          type: 'quick-actions',
          title: locale === 'en' ? 'Quick Navigation' : 'Schnell-Navigation',
          actions,
        },
      ],
      citations: [],
      hits,
      usedFallbackCharacter,
      ruleFactsForRag,
      usedPhraseIds: recentPhraseIds,
    };
  }

  // 4b) Conversational companion intents (tips, smalltalk, builder encouragement).
  // Runs only when no explicit rule/roll/sheet keyword exists so real rule queries are never hijacked.
  const conversationalCategory = detectNoviceConversationalCategory(prompt);
  if (conversationalCategory) {
    const composed = composeNovicePhrase({
      category: conversationalCategory,
      locale,
      seed: prompt,
      recentPhraseIds,
      context: tableContext,
    });
    const blocks: AibertoReplyBlock[] = [
      { type: 'markdown', text: composed.text },
      ...(composed.followUpActions.length > 0
        ? [
            {
              type: 'quick-actions' as const,
              title: locale === 'en' ? 'Next steps:' : 'Weiter geht’s:',
              actions: [...composed.followUpActions],
            },
          ]
        : []),
    ];
    return {
      intent,
      summaryText: composed.text,
      blocks,
      citations: [],
      hits,
      usedFallbackCharacter,
      ruleFactsForRag,
      usedPhraseIds: composed.usedPhraseIds,
    };
  }

  // 5) Unified 5-source knowledge synthesizer (Visual Guides, FAQs, Abilities, Species Traits, Items, Rulebook)
  const synthesized = synthesizeNoviceKnowledgeReply({
    prompt,
    locale,
    index: input.index,
    character,
  });
  if (synthesized) {
    return {
      intent,
      summaryText: synthesized.summaryText,
      blocks: synthesized.blocks,
      citations: synthesized.citations,
      hits,
      usedFallbackCharacter,
      ruleFactsForRag: synthesized.ragFacts || ruleFactsForRag,
      usedPhraseIds: recentPhraseIds,
    };
  }

  if (hits.length === 0) {
    const miss = composeNovicePhrase({
      category: 'no_hit',
      locale,
      seed: prompt,
      recentPhraseIds,
      context: tableContext,
      includeOpener: false,
    });
    return {
      intent,
      summaryText: miss.text,
      blocks: [
        { type: 'markdown', text: miss.text },
        {
          type: 'quick-actions',
          title: locale === 'en' ? 'Try asking:' : 'Beispiel-Fragen:',
          actions: [...miss.followUpActions],
        },
      ],
      citations: [],
      hits: [],
      usedFallbackCharacter,
      ruleFactsForRag: '',
      usedPhraseIds: miss.usedPhraseIds,
    };
  }

  const top = hits[0]!;
  const cleanTopTitle = stripLeadingSectionNumber(top.title, top.number);
  const intro = composeNovicePhrase({
    category: 'rule_intro',
    locale,
    seed: `${prompt}:${top.sectionId}`,
    recentPhraseIds,
    context: tableContext,
    includeOpener: false,
  });
  const summaryText =
    locale === 'en'
      ? `${intro.text} (**${hits.length}** match${hits.length === 1 ? '' : 'es'}, top: **${cleanTopTitle}**${top.number ? ` §${top.number}` : ''})\n\n${top.snippet}`
      : `${intro.text} (**${hits.length}** Treffer, top: **${cleanTopTitle}**${top.number ? ` §${top.number}` : ''})\n\n${top.snippet}`;
  return {
    intent,
    summaryText,
    blocks: [{ type: 'markdown', text: summaryText }, ...buildRuleCards(hits)],
    citations,
    hits,
    usedFallbackCharacter,
    ruleFactsForRag,
    usedPhraseIds: intro.usedPhraseIds,
  };
}
