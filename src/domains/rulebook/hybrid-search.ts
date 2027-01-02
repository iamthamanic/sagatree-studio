/**
 * hybrid-search — deterministic unified search index across all 5 SagaTree knowledge sources
 * (Issue #1566 Slice 2): visual guides, 140 edge-case FAQs, 204 rulebook sections,
 * 155 Core abilities, 14 species traits + 29 sub-options, and Core + built-in items.
 * Location: src/domains/rulebook/hybrid-search.ts
 *
 * Pure TypeScript: zero React, zero DOM/window, zero HTTP, zero LLM.
 */
import type { RulebookIndex } from './contracts';
import { cleanRulebookMarkdownToText, sanitizeRulebookExcerpt } from './excerpt-sanitizer';
import { getSagaTreeCoreRulebookIndex } from './load-index';
import { listVisualRuleGuides, type VisualRuleFaqVerdict } from './visual-rule-guides';
import { listCoreItemDefinitions } from '../character/inventory-v2';
import {
  CONTEMPORARY_BASIC_DEFINITIONS,
  FANTASY_BASIC_DEFINITIONS,
  SCIFI_BASIC_DEFINITIONS,
  TERRA_CONA_STARTER_DEFINITIONS,
} from '../items/packs';
import {
  isSagaTreeArchetypeKey,
  isSagaTreeEssenceKey,
  sagaTreeArchetypeOptions,
  sagaTreeEssenceOptions,
  sagaTreeSpeciesTraitDefinitions,
  type SagaTreeArchetypeKey,
  type SagaTreeEssenceKey,
} from '../rules/sagatree/character-creation';
import {
  getCoreAbilityByArchetype,
  getCoreAbilityById,
  getSelectableAbilityById,
  listPoolAbilitiesForBuild,
} from '../rules/sagatree/abilities/catalog';
import { sagaTreeSpeciesTraitOptionCatalogs } from '../rules/sagatree/species-trait-options';
import abilityCatalogJson from '../rules/sagatree/abilities/catalog-v01.data.json';

export type UnifiedKnowledgeSourceKind =
  | 'visual-guide'
  | 'faq'
  | 'rulebook-section'
  | 'ability'
  | 'species-trait'
  | 'item';

export type UnifiedSearchHit = {
  readonly id: string;
  readonly sourceKind: UnifiedKnowledgeSourceKind;
  readonly title: string;
  readonly snippet: string;
  readonly score: number;
  readonly sectionId?: string;
  readonly sectionNumber?: string | null;
  readonly guideId?: string;
  readonly faqId?: string;
  readonly verdict?: VisualRuleFaqVerdict;
  readonly meta?: Readonly<Record<string, string | number>>;
};

export type UnifiedKnowledgeStats = {
  readonly totalDocuments: number;
  readonly visualGuides: number;
  readonly faqs: number;
  readonly rulebookSections: number;
  readonly abilities: number;
  readonly speciesTraits: number;
  readonly speciesSubOptions: number;
  readonly items: number;
};

export type UnifiedSearchOptions = {
  readonly limit?: number;
  readonly locale?: 'de' | 'en';
  readonly sources?: readonly UnifiedKnowledgeSourceKind[];
};

type IndexedDoc = {
  readonly id: string;
  readonly sourceKind: UnifiedKnowledgeSourceKind;
  readonly titleDe: string;
  readonly titleEn: string;
  readonly snippetDe: string;
  readonly snippetEn: string;
  readonly excerptSource?: string;
  readonly titleNorm: string;
  readonly keywordsNorm: string;
  readonly bodyNorm: string;
  readonly titleTokens: readonly string[];
  readonly keywordTokens: readonly string[];
  readonly allTokens: readonly string[];
  readonly tokenFreq: ReadonlyMap<string, number>;
  readonly trigrams: ReadonlySet<string>;
  readonly length: number;
  readonly sectionId?: string;
  readonly sectionNumber?: string | null;
  readonly guideId?: string;
  readonly faqId?: string;
  readonly verdict?: VisualRuleFaqVerdict;
  readonly meta?: Readonly<Record<string, string | number>>;
};

/** German domain roots for compound-word decompounding (e.g. gelegenheitsangriff -> gelegenheit + angriff). */
const COMPOUND_ROOTS: readonly string[] = [
  'gelegenheit', 'angriff', 'platten', 'platte', 'ruestung', 'ketten', 'kette', 'hemd',
  'tragen', 'trag', 'last', 'punkte', 'schaden', 'schutz', 'reduktion', 'erfahrung',
  'bonus', 'dunkel', 'sicht', 'waerme', 'fern', 'nah', 'kampf', 'heil', 'trank',
  'leben', 'gesundheit', 'aktivierung', 'check', 'probe', 'widerstand', 'koerper',
  'reflex', 'geist', 'manoever', 'spezies', 'merkmal', 'fertigkeit', 'spezialisierung',
  'grund', 'sicherheit', 'wert', 'ziel', 'stufen', 'aufstieg', 'entwicklung',
  'mindest', 'staerke', 'geschick', 'ausdauer', 'verstand', 'wahrnehmung', 'charisma',
  'erschopfung', 'erschoepfung', 'verschnauf', 'pause', 'stabilisierung', 'erste',
  'hilfe', 'verfolgung', 'jagd', 'bedrohung', 'gruppen', 'einzel', 'waffe', 'schild',
  'durchdringung', 'reichweite', 'bewegung', 'inventar', 'platz', 'plaetze', 'slot',
  'kraft', 'essenz', 'archetyp', 'lang', 'kurz', 'schwert', 'bogen', 'hammer', 'dolch',
  'leder', 'brust', 'helm', 'rucksack', 'beutel', 'seil', 'fackel',
];

/** Bilingual TTRPG & D&D/PF2e/DSA -> SagaTree synonym graph. */
const SYNONYM_CLUSTERS: readonly (readonly string[])[] = [
  ['vorteil', 'nachteil', 'advantage', 'disadvantage', '2w20', '2d20'],
  ['sicheres', 'arbeiten', 'sicherheitswert', 'take10', 'take', 'safe', 'working'],
  ['kritisch', 'krit', 'crit', 'critical', 'erfolgsgrad', 'nat20', 'nat1'],
  ['basischeck', 'check', 'probe', 'wuerfeln', 'roll', 'skillcheck', 'd20', 'w20'],
  ['zielwert', 'zw', 'sg', 'dc', 'schwierigkeit', 'difficulty', 'schwierigkeitsgrad'],
  ['erfahrungsbonus', 'eb', 'proficiency', 'uebungsbonus', 'kompetenzbonus'],
  ['verteidigung', 'defense', 'ac', 'rk', 'ruestungsklasse', 'armorclass'],
  ['gesundheit', 'health', 'hp', 'lp', 'lebenspunkte', 'trefferpunkte', 'tp'],
  ['widerstand', 'resistance', 'saving', 'rettungswurf', 'save'],
  ['sterbend', 'dying', 'stabilisieren', 'stabilize', 'deathsave', 'todesrettungswurf', 'tod'],
  ['verschnaufpause', 'breather', 'shortrest', 'kurze', 'rast', 'erholung', 'recovery'],
  ['volleruhe', 'fullrest', 'longrest', 'lange', 'rast', 'schlafen'],
  ['traglast', 'carry', 'encumbrance', 'belastung', 'lastpunkte', 'gewicht', 'ueberladen', 'overload'],
  ['schutz', 'protection', 'ruestung', 'armor', 'damage', 'reduktion'],
  ['kettenhemd', 'chainmail', 'mail', 'mittel', 'medium'],
  ['plattenruestung', 'plate', 'fullplate', 'schwer', 'heavy', 'platte'],
  ['schild', 'shield', 'buckler'],
  ['gelegenheitsangriff', 'opportunity', 'attack', 'aoo', 'reaktion', 'reaction', 'loesen', 'disengage'],
  ['initiative', 'ueberraschung', 'surprise', 'reihenfolge'],
  ['greifen', 'grapple', 'ringkampf', 'festhalten'],
  ['schubsen', 'shove', 'stossen', 'push'],
  ['fallen', 'trip', 'liegend', 'prone', 'niederschlagen'],
  ['entwaffnen', 'disarm'],
  ['drive', 'inspiration', 'benny', 'schicksalspunkt', 'heropoint', 'reroll', 'neuwurf'],
  ['momentum', 'gruppenressource', 'pool', 'synergie'],
  ['dunkelsicht', 'darkvision', 'infravision', 'nachtsicht', 'erweiterte', 'sicht'],
  ['waermesicht', 'thermal', 'thermalvision'],
  ['heimlichkeit', 'stealth', 'sneak', 'schleichen', 'verborgen', 'hidden', 'verstecken'],
  ['aufmerksamkeit', 'awareness', 'perception', 'wahrnehmung', 'entdecken'],
  ['ueberzeugen', 'persuasion', 'diplomatie', 'verhandeln'],
  ['taeuschen', 'deception', 'bluff', 'luegen'],
  ['einschuechtern', 'intimidation', 'drohen'],
  ['ermitteln', 'investigation', 'untersuchen', 'recherche'],
  ['athletik', 'athletics', 'klettern', 'schwimmen', 'springen'],
  ['akrobatik', 'acrobatics', 'ausweichen', 'balancieren'],
  ['medizin', 'medicine', 'erste', 'hilfe', 'firstaid', 'heilen', 'heal'],
  ['magie', 'magic', 'zauber', 'spell', 'kraft', 'power', 'mana', 'zauberslot', 'aktivierungscheck'],
  ['finesse', 'geschick', 'dex'],
  ['durchdringung', 'piercing', 'ruestungsbrechend'],
  ['aufstieg', 'level', 'leveln', 'leveling', 'meilenstein', 'milestone', 'xp', 'entwicklungspunkte'],
  ['essenz', 'essence', 'sekundaer', 'multiclass'],
  ['spezies', 'species', 'rasse', 'race', 'merkmal', 'speziesmerkmale'],
  ['erschopfung', 'erschoepfung', 'exhaustion', 'muede'],
  ['encounter', 'begegnung', 'bedrohungspunkte', 'budget', 'boss', 'elite', 'balancing'],
  ['haertegrad', 'heroisch', 'hart', 'wunde', 'wunden', 'toetlich'],
  ['langschwert', 'longsword', 'schwert', 'sword'],
  ['dolch', 'dagger', 'messer'],
  ['kurzschwert', 'shortsword'],
  ['bogen', 'longbow', 'shortbow', 'langbogen', 'kurzbogen', 'armbrust', 'crossbow'],
  ['heiltrank', 'potion', 'trank', 'healingpotion'],
];

const STOP_WORDS = new Set([
  'wie', 'was', 'wer', 'wo', 'wann', 'warum', 'ist', 'sind', 'bin', 'hat', 'haben', 'kann',
  'ich', 'du', 'er', 'sie', 'es', 'wir', 'ihr', 'mein', 'meine', 'meinem', 'meinen', 'ein',
  'eine', 'einen', 'einem', 'einer', 'der', 'die', 'das', 'dem', 'den', 'des', 'und', 'oder',
  'mit', 'auf', 'fuer', 'bei', 'von', 'zum', 'zur', 'im', 'in', 'am', 'an', 'als', 'auch',
  'noch', 'nur', 'aus', 'über', 'uber', 'wenn', 'dann', 'doch', 'mal', 'mir', 'dir', 'sich',
  'the', 'and', 'for', 'with', 'how', 'what', 'when', 'where', 'why', 'can', 'does', 'are',
  'this', 'that', 'from', 'into', 'your', 'my', 'our', 'about', 'have', 'get',
]);

function normalizeText(value: string): string {
  return value
    .replace(/ß/g, 'ss')
    .replace(/ẞ/g, 'ss')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

function rawTokenize(value: string): string[] {
  return normalizeText(value)
    .split(/[^a-z0-9]+/)
    .map((t) => t.trim())
    .filter((t) => t.length >= 2);
}

function decompoundGermanToken(token: string): string[] {
  if (token.length < 8) return [];
  const parts = new Set<string>();
  for (const root of COMPOUND_ROOTS) {
    if (root.length < 4 || root === token) continue;
    if (token.includes(root)) parts.add(root);
  }
  return [...parts];
}

function buildTrigrams(text: string): Set<string> {
  const padded = ` ${text.slice(0, 180)} `;
  const set = new Set<string>();
  for (let i = 0; i <= padded.length - 3; i += 1) {
    set.add(padded.slice(i, i + 3));
  }
  return set;
}

function editDistanceWithin(a: string, b: string, maxDist: number): number {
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

function expandQueryTokens(query: string): {
  readonly baseTokens: readonly string[];
  readonly expandedTokens: readonly string[];
} {
  const rawTokens = rawTokenize(query).filter((t) => !STOP_WORDS.has(t));
  const baseTokens = rawTokens.length > 0 ? rawTokens.slice(0, 14) : rawTokenize(query).slice(0, 8);
  const expanded = new Set<string>();
  for (const tok of baseTokens) {
    expanded.add(tok);
    for (const part of decompoundGermanToken(tok)) expanded.add(part);
  }
  const seedList = [...expanded];
  for (const tok of seedList) {
    for (const cluster of SYNONYM_CLUSTERS) {
      const matchesCluster = cluster.some(
        (term) =>
          term === tok ||
          (tok.length >= 5 && term.length >= 5 && editDistanceWithin(tok, term, tok.length >= 8 ? 2 : 1) <= (tok.length >= 8 ? 2 : 1)),
      );
      if (!matchesCluster) continue;
      for (const term of cluster) {
        expanded.add(term);
        if (expanded.size >= 48) return { baseTokens, expandedTokens: [...expanded] };
      }
    }
  }
  return { baseTokens, expandedTokens: [...expanded] };
}

function makeDoc(input: {
  id: string;
  sourceKind: UnifiedKnowledgeSourceKind;
  titleDe: string;
  titleEn: string;
  snippetDe: string;
  snippetEn: string;
  excerptSource?: string;
  keywords: string;
  body: string;
  sectionId?: string;
  sectionNumber?: string | null;
  guideId?: string;
  faqId?: string;
  verdict?: VisualRuleFaqVerdict;
  meta?: Readonly<Record<string, string | number>>;
}): IndexedDoc {
  const titleNorm = normalizeText(`${input.titleDe} ${input.titleEn}`);
  const keywordsNorm = normalizeText(input.keywords);
  const bodyNorm = normalizeText(input.body);
  const titleTokens = rawTokenize(titleNorm);
  const keywordTokens = rawTokenize(keywordsNorm);
  const bodyTokens = rawTokenize(bodyNorm);
  const allTokens = [...titleTokens, ...keywordTokens, ...bodyTokens];

  const freq = new Map<string, number>();
  for (const t of titleTokens) freq.set(t, (freq.get(t) ?? 0) + 3.5);
  for (const t of keywordTokens) freq.set(t, (freq.get(t) ?? 0) + 2.8);
  for (const t of bodyTokens) freq.set(t, (freq.get(t) ?? 0) + 1);

  return {
    id: input.id, sourceKind: input.sourceKind,
    titleDe: input.titleDe, titleEn: input.titleEn,
    snippetDe: input.snippetDe, snippetEn: input.snippetEn, excerptSource: input.excerptSource,
    titleNorm, keywordsNorm, bodyNorm, titleTokens, keywordTokens, allTokens,
    tokenFreq: freq, trigrams: buildTrigrams(`${titleNorm} ${keywordsNorm}`),
    length: Math.max(1, allTokens.length),
    sectionId: input.sectionId, sectionNumber: input.sectionNumber,
    guideId: input.guideId, faqId: input.faqId, verdict: input.verdict, meta: input.meta,
  };
}

type RawAbilityEntry = {
  id: string;
  source: string;
  sourceType?: string;
  rank?: number;
  rankName?: string;
  minimumLevel?: number;
  name: string;
  actionType?: string;
  range?: string;
  duration?: string;
  limit?: string;
  checkDescription?: string;
  effect: string;
  failure?: string;
  variants?: Record<string, { name?: string }>;
};

type CachedIndex = {
  readonly docs: readonly IndexedDoc[];
  readonly df: ReadonlyMap<string, number>;
  readonly avgDocLen: number;
  readonly stats: UnifiedKnowledgeStats;
};

const SOURCE_WEIGHT: Readonly<Record<UnifiedKnowledgeSourceKind, number>> = {
  'visual-guide': 1.38,
  faq: 1.32,
  ability: 1.18,
  'species-trait': 1.22,
  item: 1.15,
  'rulebook-section': 0.88,
};

function buildUnifiedIndex(rulebookIndex: RulebookIndex): CachedIndex {
  const docs: IndexedDoc[] = [];

  // 1) Visual Rule Guides + Edge-Case FAQs
  const guides = listVisualRuleGuides();
  let faqCount = 0;
  for (const guide of guides) {
    const stepText = guide.visualSchema.steps
      .map((s) => `${s.label.de} ${s.detail.de} ${s.label.en} ${s.detail.en}`)
      .join(' ');
    docs.push(
      makeDoc({
        id: `guide:${guide.id}`,
        sourceKind: 'visual-guide',
        titleDe: guide.title.de,
        titleEn: guide.title.en,
        snippetDe: guide.plainSummary.de,
        snippetEn: guide.plainSummary.en,
        keywords: guide.keywords.join(' '),
        body: `${guide.plainSummary.de} ${guide.plainSummary.en} ${guide.visualSchema.formula?.de ?? ''} ${guide.visualSchema.formula?.en ?? ''} ${stepText}`,
        guideId: guide.id,
        sectionId: guide.ruleCitations[0],
        meta: { category: guide.category, faqCount: guide.faqs.length },
      }),
    );

    for (const faq of guide.faqs) {
      faqCount += 1;
      docs.push(
        makeDoc({
          id: `faq:${faq.id}`,
          sourceKind: 'faq',
          titleDe: faq.question.de,
          titleEn: faq.question.en,
          snippetDe: faq.answer.de,
          snippetEn: faq.answer.en,
          keywords: `${guide.title.de} ${guide.title.en} ${guide.keywords.join(' ')}`,
          body: `${faq.answer.de} ${faq.answer.en}`,
          guideId: guide.id,
          faqId: faq.id,
          verdict: faq.verdict,
          sectionId: faq.citationId,
          meta: { guideTitleDe: guide.title.de, guideTitleEn: guide.title.en },
        }),
      );
    }
  }

  // 2) All 204 sagatree-core.json rulebook sections
  for (const section of rulebookIndex.sections) {
    const rawBody = section.bodyMarkdown || section.title;
    const cleanBody = cleanRulebookMarkdownToText(section.bodyMarkdown);
    const snippet = sanitizeRulebookExcerpt(rawBody, [], 220);
    docs.push(
      makeDoc({
        id: `section:${section.id}`,
        sourceKind: 'rulebook-section',
        titleDe: section.title,
        titleEn: section.title,
        snippetDe: snippet,
        snippetEn: snippet,
        excerptSource: rawBody,
        keywords: section.number ? `§${section.number} ${section.number}` : '',
        body: cleanBody,
        sectionId: section.id,
        sectionNumber: section.number,
        meta: { normativity: section.normativity },
      }),
    );
  }

  // 3) All 155 Core abilities (5 fixed core + 150 catalog abilities)
  const catalogRaw = abilityCatalogJson as unknown as {
    fixedCoreAbilities: readonly RawAbilityEntry[];
    abilities: readonly RawAbilityEntry[];
  };
  const allAbilities = [...catalogRaw.fixedCoreAbilities, ...catalogRaw.abilities];
  for (const ab of allAbilities) {
    const variantNames = ab.variants
      ? Object.values(ab.variants)
          .map((v) => v?.name ?? '')
          .filter(Boolean)
          .join(' ')
      : '';
    const snippet = sanitizeRulebookExcerpt(ab.effect, [], 210);
    docs.push(
      makeDoc({
        id: `ability:${ab.id}`,
        sourceKind: 'ability',
        titleDe: ab.name,
        titleEn: ab.name,
        snippetDe: snippet,
        snippetEn: snippet,
        keywords: `${ab.source} ${ab.sourceType ?? 'core'} ${ab.rankName ?? ''} ${variantNames}`,
        body: `${ab.effect} ${ab.checkDescription ?? ''} ${ab.failure ?? ''} ${ab.actionType ?? ''} ${ab.range ?? ''} ${ab.limit ?? ''}`,
        sectionId: 'stc-11-2',
        meta: {
          source: ab.source,
          rank: ab.rank ?? 1,
          minLevel: ab.minimumLevel ?? 1,
          actionType: ab.actionType ?? '',
          range: ab.range ?? '',
          limit: ab.limit ?? '',
        },
      }),
    );
  }

  // 4) All 14 species traits + 29 sub-options
  let subOptionCount = 0;
  for (const trait of sagaTreeSpeciesTraitDefinitions) {
    const catalog = sagaTreeSpeciesTraitOptionCatalogs[trait.key];
    const optionTexts = catalog
      ? catalog.options.map((o) => `${o.label} ${o.description}`).join(' ')
      : '';
    const optionLabels = catalog ? catalog.options.map((o) => o.label).join(' ') : '';
    docs.push(
      makeDoc({
        id: `trait:${trait.key}`,
        sourceKind: 'species-trait',
        titleDe: trait.label,
        titleEn: trait.label,
        snippetDe: trait.description,
        snippetEn: trait.description,
        keywords: `speziesmerkmal species trait ${trait.key} ${optionLabels}`,
        body: `${trait.description} ${optionTexts}`,
        sectionId: 'stc-meta-speziesmerkmale-41',
        meta: { cost: trait.cost, optionCount: catalog?.options.length ?? 0 },
      }),
    );
    if (catalog) {
      for (const opt of catalog.options) {
        subOptionCount += 1;
        docs.push(
          makeDoc({
            id: `trait-opt:${trait.key}:${opt.value}`,
            sourceKind: 'species-trait',
            titleDe: `${trait.label}: ${opt.label}`,
            titleEn: `${trait.label}: ${opt.label}`,
            snippetDe: opt.description,
            snippetEn: opt.description,
            keywords: `${trait.label} ${opt.label} ${opt.value} speziesmerkmal species trait`,
            body: opt.description,
            sectionId: 'stc-meta-speziesmerkmale-41',
            meta: { cost: trait.cost, parentTrait: trait.label },
          }),
        );
      }
    }
  }

  // 5) Core archetypes (36) + built-in packs (deduped by id)
  const itemById = new Map<string, ReturnType<typeof listCoreItemDefinitions>[number]>();
  for (const item of [
    ...listCoreItemDefinitions(),
    ...FANTASY_BASIC_DEFINITIONS,
    ...CONTEMPORARY_BASIC_DEFINITIONS,
    ...SCIFI_BASIC_DEFINITIONS,
    ...TERRA_CONA_STARTER_DEFINITIONS,
  ]) {
    if (!itemById.has(item.id)) itemById.set(item.id, item);
  }
  const coreById = new Map(listCoreItemDefinitions().map((i) => [i.id, i]));
  for (const item of itemById.values()) {
    const baseCore =
      'basedOnDefinitionId' in item && typeof item.basedOnDefinitionId === 'string'
        ? coreById.get(item.basedOnDefinitionId)
        : undefined;
    const protection = item.protection ?? baseCore?.protection;
    const minStr = item.requirements?.minimumStrength ?? baseCore?.requirements?.minimumStrength;
    const damage = item.damage ?? baseCore?.damage;
    const load = item.load ?? baseCore?.load ?? 0;
    const traits = item.traits ?? baseCore?.traits ?? [];
    const snippet = sanitizeRulebookExcerpt(item.description || item.name, [], 200);
    docs.push(
      makeDoc({
        id: `item:${item.id}`,
        sourceKind: 'item',
        titleDe: item.name,
        titleEn: item.name,
        snippetDe: snippet,
        snippetEn: snippet,
        keywords: `${item.type} ${item.kindKey ?? ''} ${traits.join(' ')} ${item.equipSlots?.join(' ') ?? ''}`,
        body: `${item.description ?? ''} ${damage ?? ''} ${protection !== undefined ? `schutz ${protection} protection` : ''} ${minStr !== undefined ? `mindeststaerke ${minStr}` : ''}`,
        sectionId: protection !== undefined ? 'stc-8-3' : damage ? 'stc-10-1' : 'stc-10-0-1',
        meta: {
          itemType: item.type,
          load,
          ...(protection !== undefined ? { protection } : {}),
          ...(minStr !== undefined ? { minimumStrength: minStr } : {}),
          ...(damage ? { damage } : {}),
        },
      }),
    );
  }

  // Build document frequency map once
  const df = new Map<string, number>();
  let totalLen = 0;
  for (const doc of docs) {
    totalLen += doc.length;
    const seen = new Set<string>(doc.tokenFreq.keys());
    for (const token of seen) {
      df.set(token, (df.get(token) ?? 0) + 1);
    }
  }

  return {
    docs,
    df,
    avgDocLen: totalLen / Math.max(1, docs.length),
    stats: {
      totalDocuments: docs.length,
      visualGuides: guides.length,
      faqs: faqCount,
      rulebookSections: rulebookIndex.sections.length,
      abilities: allAbilities.length,
      speciesTraits: sagaTreeSpeciesTraitDefinitions.length,
      speciesSubOptions: subOptionCount,
      items: itemById.size,
    },
  };
}

let cachedDefault: CachedIndex | null = null;
const cacheByRevision = new Map<string, CachedIndex>();

const MAX_CACHED_REVISIONS = 8;

function getIndex(rulebookIndex?: RulebookIndex): CachedIndex {
  if (!rulebookIndex) {
    if (!cachedDefault) cachedDefault = buildUnifiedIndex(getSagaTreeCoreRulebookIndex());
    return cachedDefault;
  }
  const rev = rulebookIndex.manifest.revisionHash;
  const hit = cacheByRevision.get(rev);
  if (hit) return hit;
  if (cacheByRevision.size >= MAX_CACHED_REVISIONS) {
    const oldest = cacheByRevision.keys().next().value;
    if (oldest !== undefined) cacheByRevision.delete(oldest);
  }
  const built = buildUnifiedIndex(rulebookIndex);
  cacheByRevision.set(rev, built);
  return built;
}

export function getUnifiedKnowledgeStats(rulebookIndex?: RulebookIndex): UnifiedKnowledgeStats {
  return getIndex(rulebookIndex).stats;
}

/**
 * Search across all 5 SagaTree knowledge sources with BM25 + German compound splitting +
 * D&D->SagaTree synonym graph + prefix + bounded fuzzy/trigram typo tolerance.
 */
export function searchUnifiedKnowledge(
  query: string,
  options: UnifiedSearchOptions & { readonly index?: RulebookIndex } = {},
): UnifiedSearchHit[] {
  const trimmed = query.trim().slice(0, 400);
  if (!trimmed) return [];
  const locale = options.locale === 'en' ? 'en' : 'de';
  const rawLimit = options.limit ?? 8;
  const limit = Math.max(1, Math.min(30, Math.floor(Number.isFinite(rawLimit) ? rawLimit : 8)));
  const sourceFilter = options.sources ? new Set(options.sources) : null;

  const idx = getIndex(options.index);
  const queryNorm = normalizeText(trimmed);
  const { baseTokens, expandedTokens } = expandQueryTokens(trimmed);
  if (expandedTokens.length === 0) return [];
  const baseSet = new Set(baseTokens);
  const queryTrigrams = buildTrigrams(queryNorm);
  const docCount = Math.max(1, idx.docs.length);
  const k1 = 1.5;
  const b = 0.75;

  const hits: UnifiedSearchHit[] = [];
  for (const doc of idx.docs) {
    if (sourceFilter && !sourceFilter.has(doc.sourceKind)) continue;

    let score = 0;
    if (queryNorm.length >= 3) {
      if (doc.titleNorm === queryNorm) score += 90;
      else if (doc.titleNorm.includes(queryNorm)) score += 45;
      if (doc.keywordsNorm.includes(queryNorm)) score += 26;
      if (doc.bodyNorm.includes(queryNorm)) score += 12;
      if (doc.sectionNumber && (queryNorm === doc.sectionNumber || queryNorm === `§${doc.sectionNumber}`)) {
        score += 75;
      }
    }

    let matchedBaseTokens = 0;
    for (const term of expandedTokens) {
      const isBase = baseSet.has(term);
      let tf = doc.tokenFreq.get(term) ?? 0;

      // Token-prefix match for German inflections / compounds
      if (tf === 0 && term.length >= 4) {
        for (const t of doc.titleTokens) {
          if (t.startsWith(term) || (t.length >= 4 && term.startsWith(t))) {
            tf = 2.6;
            break;
          }
        }
      }
      if (tf === 0 && term.length >= 4) {
        for (const t of doc.keywordTokens) {
          if (t.startsWith(term) || (t.length >= 4 && term.startsWith(t))) {
            tf = 2.0;
            break;
          }
        }
      }
      if (tf === 0 && isBase && term.length >= 5) {
        const maxDist = term.length >= 8 ? 2 : 1;
        for (const t of doc.titleTokens) {
          if (t.length >= 5 && editDistanceWithin(term, t, maxDist) <= maxDist) {
            tf = 2.2;
            break;
          }
        }
        if (tf === 0) {
          for (const t of doc.keywordTokens) {
            if (t.length >= 5 && editDistanceWithin(term, t, maxDist) <= maxDist) {
              tf = 1.6;
              break;
            }
          }
        }
      }

      if (tf <= 0) continue;
      if (isBase) matchedBaseTokens += 1;

      const termDf = idx.df.get(term) ?? 0;
      const idf = Math.log(1 + (docCount - termDf + 0.5) / (termDf + 0.5));
      const bm25 = idf * ((tf * (k1 + 1)) / (tf + k1 * (1 - b + b * (doc.length / idx.avgDocLen))));
      score += bm25 * (isBase ? 2.4 : 0.9);
    }

    // Trigram fallback for heavily mistyped single terms
    if (score === 0 && queryNorm.length >= 5 && baseTokens.length <= 2) {
      let overlap = 0;
      for (const tg of queryTrigrams) {
        if (doc.trigrams.has(tg)) overlap += 1;
      }
      const jaccard = overlap / Math.max(1, queryTrigrams.size + doc.trigrams.size - overlap);
      if (jaccard >= 0.24) score += jaccard * 28;
    }

    if (score <= 0) continue;
    if (baseTokens.length >= 2 && matchedBaseTokens >= 2) {
      score *= 1 + Math.min(0.45, matchedBaseTokens * 0.14);
    }
    score *= SOURCE_WEIGHT[doc.sourceKind];

    const snippet = doc.excerptSource
      ? sanitizeRulebookExcerpt(doc.excerptSource, [...baseTokens], 220)
      : locale === 'en' ? doc.snippetEn : doc.snippetDe;
    hits.push({
      id: doc.id, sourceKind: doc.sourceKind,
      title: locale === 'en' ? doc.titleEn : doc.titleDe,
      snippet, score: Math.round(score * 100) / 100,
      sectionId: doc.sectionId, sectionNumber: doc.sectionNumber,
      guideId: doc.guideId, faqId: doc.faqId, verdict: doc.verdict, meta: doc.meta,
    });
  }

  hits.sort((a, bHit) => {
    if (bHit.score !== a.score) return bHit.score - a.score;
    return a.id.localeCompare(bHit.id);
  });

  return hits.slice(0, limit);
}

function resolveArchetypeKey(raw: string | null | undefined): SagaTreeArchetypeKey | undefined {
  const norm = (raw ?? '').trim().toLowerCase();
  if (!norm) return undefined;
  if (isSagaTreeArchetypeKey(norm)) return norm;
  return sagaTreeArchetypeOptions.find((o) => o.label.toLowerCase() === norm)?.value;
}

function resolveEssenceKey(raw: string | null | undefined): SagaTreeEssenceKey | undefined {
  const norm = (raw ?? '').trim().toLowerCase();
  if (!norm) return undefined;
  if (isSagaTreeEssenceKey(norm)) return norm;
  return sagaTreeEssenceOptions.find((o) => o.label.toLowerCase() === norm)?.value;
}

/** Return eligible Core abilities strictly from the character's archetype/essence pool. */
export function listRecommendedCoreAbilities(input: {
  readonly archetypeKey?: string | null;
  readonly essenceKey?: string | null;
  readonly archetype?: string | null;
  readonly essence?: string | null;
  readonly level: number;
  readonly ownedIds?: readonly string[];
  readonly limit?: number;
}): {
  readonly id: string;
  readonly name: string;
  readonly rank: number;
  readonly minimumLevel: number;
  readonly source: string;
  readonly actionType: string;
  readonly effect: string;
}[] {
  const arch = resolveArchetypeKey(input.archetypeKey) ?? resolveArchetypeKey(input.archetype);
  const ess = resolveEssenceKey(input.essenceKey) ?? resolveEssenceKey(input.essence);
  if (!arch && !ess) return [];

  const owned = new Set(input.ownedIds ?? []);
  const priorById = new Map<string, { source: string; rank: number }>();
  const core = arch ? getCoreAbilityByArchetype(arch) : undefined;
  if (core) priorById.set(core.id, { source: core.source, rank: core.rank });
  for (const id of owned) {
    const ab = getSelectableAbilityById(id) ?? getCoreAbilityById(id);
    if (ab) priorById.set(ab.id, { source: ab.source, rank: ab.rank });
  }
  const priorEntries = [...priorById.values()];
  const safeLevel = Number.isFinite(input.level) ? Math.max(1, Math.min(20, Math.round(input.level))) : 1;
  const rawMaxLimit = input.limit ?? 5;
  const maxLimit = Math.max(1, Math.min(10, Math.floor(Number.isFinite(rawMaxLimit) ? rawMaxLimit : 5)));

  const candidates = listPoolAbilitiesForBuild(arch, ess)
    .filter((ab) => {
      if (ab.minimumLevel > safeLevel || owned.has(ab.id)) return false;
      const lowerCount = priorEntries.filter((p) => p.source === ab.source && p.rank < ab.rank).length;
      return lowerCount >= ab.minimumLowerSourceAbilities;
    })
    .map((ab) => ({
      ab,
      priority: ab.minimumLevel + (arch && ab.source === arch ? 100 : ess && ab.source === ess ? 80 : 0),
    }))
    .sort((a, b) => b.priority - a.priority || a.ab.name.localeCompare(b.ab.name));

  return candidates.slice(0, maxLimit).map(({ ab }) => ({
    id: ab.id,
    name: ab.name,
    rank: ab.rank,
    minimumLevel: ab.minimumLevel,
    source: ab.source,
    actionType: ab.actionType,
    effect: sanitizeRulebookExcerpt(ab.effect, [], 150),
  }));
}
