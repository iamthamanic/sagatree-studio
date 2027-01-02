/**
 * aiberto-novice-synthesizer — deterministic parameter parser & structured answer synthesizer
 * over the unified 5-source SagaTree knowledge index (Issue #1566 Slice 2).
 * Location: src/domains/ai-providers/aiberto-novice-synthesizer.ts
 *
 * Pure domain module: no React, no DOM/window, no HTTP, zero LLM cost.
 */
import {
  getRulebookSection,
  sanitizeRulebookExcerpt,
  type RulebookIndex,
} from '../rulebook';
import {
  getVisualRuleGuideById,
  listVisualRuleGuides,
  searchUnifiedKnowledge,
  type UnifiedSearchHit,
} from '../rulebook/knowledge';
import {
  SAGATREE_FIXED_CORE_ABILITIES,
  SAGATREE_SELECTABLE_ABILITIES,
} from '../rules/sagatree/abilities/catalog';
import type { AibertoReplyBlock } from './aiberto-widget-contract';
import {
  buildCharacterBuildCheckBlock,
  type InteractiveRollMode,
  type NoviceBuildCheckCharacterInput,
} from './aiberto-novice-widgets';

export type ParsedNoviceQueryParams = {
  readonly targetDc: number | null;
  readonly rollMode: InteractiveRollMode | null;
  readonly isArmorStackQuestion: boolean;
  readonly isBuildCheck: boolean;
};

const DC_PARAM_RE = /(?:zw|sg|dc|zielwert|target(?:\s+value)?|gegen|vs\.?)\s*[:=]?\s*(\d{1,2})\b/i;
const ADVANTAGE_RE = /\b(?:vorteil|advantage|2w20|2d20)\b/i;
const DISADVANTAGE_RE = /\b(?:nachteil|disadvantage)\b/i;
const ARMOR_STACK_RE =
  /(?:kettenhemd|chainmail|lederr[uü]stung|leather\s+armor).{0,24}(?:\+|und|and|mit|with|kombinier|stapel).{0,24}(?:plattenr[uü]stung|plate|kettenhemd|chainmail|lederr[uü]stung|leather\s+armor)|(?:plattenr[uü]stung|plate).{0,24}(?:\+|und|and|mit|with|kombinier|stapel).{0,24}(?:kettenhemd|chainmail|lederr[uü]stung|leather\s+armor)|(?:r[uü]stung(?:en)?|armor).{0,20}(?:stapel|stack)/i;
const BUILD_CHECK_RE =
  /(?:build[\s-]?check|charakter[\s-]?check|character[\s-]?check|diagnos(?:e|tic)|schwachstell|weakness|optimier(?:e|ung)|empfehle?\s+f[aä]higkeit|recommended?\s+abilit)/i;

/** Extract numeric DC, roll mode, armor-stacking, and build-check intents deterministically. */
export function parseNoviceQueryParams(prompt: string): ParsedNoviceQueryParams {
  const safe = prompt.slice(0, 1_000);
  const dcMatch = DC_PARAM_RE.exec(safe);
  let targetDc: number | null = null;
  if (dcMatch?.[1]) {
    const parsed = Number.parseInt(dcMatch[1], 10);
    if (Number.isFinite(parsed) && parsed >= 5 && parsed <= 40) targetDc = parsed;
  }
  const hasAdv = ADVANTAGE_RE.test(safe);
  const hasDisadv = DISADVANTAGE_RE.test(safe);
  const rollMode: InteractiveRollMode | null =
    hasAdv && !hasDisadv ? 'advantage' : hasDisadv && !hasAdv ? 'disadvantage' : null;
  return {
    targetDc,
    rollMode,
    isArmorStackQuestion: ARMOR_STACK_RE.test(safe),
    isBuildCheck: BUILD_CHECK_RE.test(safe),
  };
}

function verdictPrefix(verdict: 'yes' | 'no' | 'depends' | undefined, locale: 'de' | 'en'): string {
  if (verdict === 'yes') return locale === 'en' ? '**Yes.** ' : '**Ja.** ';
  if (verdict === 'no') return locale === 'en' ? '**No.** ' : '**Nein.** ';
  if (verdict === 'depends') return locale === 'en' ? '**It depends.** ' : '**Kommt drauf an.** ';
  return '';
}

function buildFollowUpChips(
  topHit: UnifiedSearchHit,
  locale: 'de' | 'en',
): AibertoReplyBlock | null {
  const guide = topHit.guideId ? getVisualRuleGuideById(topHit.guideId) : null;
  const actions: { id: string; label: string; kind: 'prompt' | 'open-section'; target: string }[] = [];

  if (guide) {
    const otherFaq = guide.faqs.find((f) => f.id !== topHit.faqId);
    if (otherFaq) {
      actions.push({
        id: `fu-faq-${otherFaq.id}`.slice(0, 64),
        label: otherFaq.question[locale].slice(0, 64),
        kind: 'prompt',
        target: otherFaq.question[locale].slice(0, 240),
      });
    }
    if (guide.ruleCitations[0]) {
      actions.push({
        id: `fu-sec-${guide.ruleCitations[0]}`.slice(0, 64),
        label: locale === 'en' ? 'Open full rulebook section' : 'Im Regelbuch öffnen',
        kind: 'open-section',
        target: guide.ruleCitations[0],
      });
    }
  } else if (topHit.sectionId) {
    actions.push({
      id: `fu-sec-${topHit.sectionId}`.slice(0, 64),
      label: locale === 'en' ? 'Open full rulebook section' : 'Im Regelbuch öffnen',
      kind: 'open-section',
      target: topHit.sectionId,
    });
  }

  if (actions.length < 2) {
    actions.push({
      id: 'fu-build',
      label: locale === 'en' ? 'Run Build Check' : 'Build-Check starten',
      kind: 'prompt',
      target: locale === 'en' ? 'Run a build check for my character' : 'Starte einen Build-Check für meinen Charakter',
    });
  }

  return actions.length > 0
    ? {
        type: 'quick-actions',
        title: locale === 'en' ? 'Follow-up questions:' : 'Weiterfragen:',
        actions: actions.slice(0, 3),
      }
    : null;
}

export type SynthesizedKnowledgeReply = {
  readonly summaryText: string;
  readonly blocks: readonly AibertoReplyBlock[];
  readonly citations: readonly {
    readonly sectionId: string;
    readonly title: string;
    readonly number: string | null;
  }[];
  readonly hits: readonly UnifiedSearchHit[];
  readonly ragFacts: string;
};

const EXPLAIN_ABILITY_RE = /^(?:erkl[aä]re(?:\s+mir)?\s+(?:die\s+)?f[aä]higkeit|explain\s+(?:the\s+)?ability)\s+(.+?)\??$/i;

function resolveExactAbilityReply(
  prompt: string,
  locale: 'de' | 'en',
): SynthesizedKnowledgeReply | null {
  const match = EXPLAIN_ABILITY_RE.exec(prompt.trim());
  const rawName = match?.[1]?.trim().toLowerCase();
  if (!rawName) return null;

  const selectable = SAGATREE_SELECTABLE_ABILITIES.find((a) => a.name.toLowerCase() === rawName);
  const fixed = selectable ? undefined : SAGATREE_FIXED_CORE_ABILITIES.find((a) => a.name.toLowerCase() === rawName);
  const ab = selectable ?? fixed;
  if (!ab) return null;

  const action = selectable ? `${selectable.actionType}${selectable.range ? ` · ${selectable.range}` : ''}` : locale === 'en' ? 'Core (Fixed)' : 'Kern (Fix)';
  const effect = sanitizeRulebookExcerpt(ab.effect, [], 280);
  const details: string[] = [];
  if (selectable?.checkDescription) details.push(`${locale === 'en' ? 'Check' : 'Probe'}: ${selectable.checkDescription}`);
  if (selectable && selectable.requirements.length > 0) details.push(`${locale === 'en' ? 'Req.' : 'Voraussetzung'}: ${selectable.requirements.join(', ')}`);
  if (selectable?.limit) details.push(`${locale === 'en' ? 'Limit' : 'Limit'}: ${selectable.limit}`);
  if (selectable?.failure) details.push(`${locale === 'en' ? 'On fail' : 'Fehlschlag'}: ${selectable.failure}`);
  const detailSuffix = details.length > 0 ? ` ${details.join(' · ')}.` : '';
  const summaryText =
    locale === 'en'
      ? `**Ability — ${ab.name}** (Rank ${ab.rank}, ${ab.source}, ${action}): ${effect}${detailSuffix}`
      : `**Fähigkeit — ${ab.name}** (Rang ${ab.rank}, ${ab.source}, ${action}): ${effect}${detailSuffix}`;
  const detailRows: Record<string, string | number>[] = [
    { field: locale === 'en' ? 'Action / Range' : 'Aktion / Reichw.', value: action.slice(0, 140) },
    { field: locale === 'en' ? 'Effect' : 'Effekt', value: effect.slice(0, 160) },
  ];
  if (selectable?.checkDescription) {
    detailRows.push({ field: locale === 'en' ? 'Check' : 'Probe', value: selectable.checkDescription.slice(0, 160) });
  }
  if (selectable && selectable.requirements.length > 0) {
    detailRows.push({ field: locale === 'en' ? 'Requirements' : 'Voraussetzungen', value: selectable.requirements.join(', ').slice(0, 160) });
  }
  if (selectable?.limit) {
    detailRows.push({ field: locale === 'en' ? 'Limit' : 'Limit', value: selectable.limit.slice(0, 160) });
  }
  if (selectable?.failure) {
    detailRows.push({ field: locale === 'en' ? 'On failure' : 'Bei Fehlschlag', value: selectable.failure.slice(0, 160) });
  }
  const blocks: AibertoReplyBlock[] = [
    { type: 'markdown', text: summaryText },
    {
      type: 'table',
      title: `${ab.name} (${ab.id})`,
      columns: [
        { key: 'field', label: locale === 'en' ? 'Property' : 'Merkmal' },
        { key: 'value', label: locale === 'en' ? 'Details' : 'Details' },
      ],
      rows: detailRows,
    },
  ];
  return { summaryText, blocks, citations: [], hits: [], ragFacts: summaryText };
}

export function matchCuratedFaqQuery(input: {
  readonly prompt: string;
  readonly locale: 'de' | 'en';
  readonly index: RulebookIndex;
  readonly character: NoviceBuildCheckCharacterInput;
}): SynthesizedKnowledgeReply | null {
  const exactAbility = resolveExactAbilityReply(input.prompt, input.locale);
  if (exactAbility) return exactAbility;

  const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9äöüß]+/g, ' ').trim();
  const qNorm = norm(input.prompt);
  if (qNorm.length < 10) return null;
  for (const guide of listVisualRuleGuides()) {
    for (const faq of guide.faqs) {
      if (norm(faq.question.de) === qNorm || norm(faq.question.en) === qNorm) {
        return synthesizeNoviceKnowledgeReply(input);
      }
    }
  }
  return null;
}

const FAQ_STOP_WORDS = new Set([
  'the', 'a', 'an', 'is', 'are', 'was', 'were', 'do', 'does', 'did', 'can', 'could', 'how', 'what', 'when', 'where', 'why', 'who', 'which', 'i', 'my', 'me', 'you', 'to', 'in', 'on', 'at', 'of', 'for', 'with', 'from', 'if', 'it', 'be', 'or', 'and',
  'der', 'die', 'das', 'ein', 'eine', 'ist', 'sind', 'wie', 'was', 'wann', 'wo', 'warum', 'wer', 'welche', 'ich', 'mein', 'du', 'zu', 'in', 'auf', 'an', 'von', 'für', 'mit', 'aus', 'wenn', 'es', 'oder', 'und', 'kann', 'darf', 'muss', 'bei',
]);

function isSpecificFaqQuestionMatch(prompt: string, faqTitle: string): boolean {
  const tok = (s: string) =>
    s
      .toLowerCase()
      .replace(/[^a-z0-9äöüß]+/g, ' ')
      .split(/\s+/)
      .filter((t) => t.length >= 3 && !FAQ_STOP_WORDS.has(t));
  const qNorm = prompt.toLowerCase().replace(/[^a-z0-9äöüß]+/g, ' ').trim();
  const fNorm = faqTitle.toLowerCase().replace(/[^a-z0-9äöüß]+/g, ' ').trim();
  if (!qNorm || !fNorm) return false;
  if (qNorm === fNorm) return true;
  const qTokens = tok(prompt);
  const fTokens = tok(faqTitle);
  if (qTokens.length === 0 || fTokens.length === 0) return false;
  const matched = qTokens.filter((qt) =>
    fTokens.some((ft) => ft === qt || (qt.length >= 4 && ft.startsWith(qt)) || (ft.length >= 4 && qt.startsWith(ft))),
  ).length;
  const coverage = matched / qTokens.length;
  const faqCoverage = matched / fTokens.length;
  return coverage >= 0.6 && (matched >= 2 || faqCoverage >= 0.5);
}

/**
 * Synthesize a structured, fence-free Novice reply from all 5 SagaTree knowledge sources.
 */
export function synthesizeNoviceKnowledgeReply(input: {
  readonly prompt: string;
  readonly locale: 'de' | 'en';
  readonly index: RulebookIndex;
  readonly character: NoviceBuildCheckCharacterInput;
}): SynthesizedKnowledgeReply | null {
  const { prompt, locale, index, character } = input;
  const params = parseNoviceQueryParams(prompt);

  const exactAbility = resolveExactAbilityReply(prompt, locale);
  if (exactAbility) return exactAbility;

  // Special case 1: Direct Build-Check request
  if (params.isBuildCheck) {
    const buildBlock = buildCharacterBuildCheckBlock(character, locale);
    const summaryText =
      locale === 'en'
        ? `Live **Build Check** for **${character.name}** (Lv. ${character.level}): ${buildBlock.completenessIssues.length === 0 ? 'sheet looks complete' : `${buildBlock.completenessIssues.length} open item(s)`}, Protection **${buildBlock.armorSummary.highestProtection}**${buildBlock.armorSummary.shieldBonus ? ' (+1 Defense shield)' : ''}, Load **${buildBlock.loadSummary.totalLoad}/${buildBlock.loadSummary.carryCapacity}**.`
        : `Live-**Build-Check** für **${character.name}** (St. ${character.level}): ${buildBlock.completenessIssues.length === 0 ? 'Bogen wirkt vollständig' : `${buildBlock.completenessIssues.length} offene(r) Punkt(e)`}, Schutz **${buildBlock.armorSummary.highestProtection}**${buildBlock.armorSummary.shieldBonus ? ' (+1 Vert. Schild)' : ''}, Last **${buildBlock.loadSummary.totalLoad}/${buildBlock.loadSummary.carryCapacity}**.`;
    return {
      summaryText,
      blocks: [{ type: 'markdown', text: summaryText }, buildBlock],
      citations: [
        { sectionId: 'stc-8-3', title: '8.3 Schutz und Rüstung', number: '8.3' },
        { sectionId: 'stc-10-2', title: '10.2 Lastpunkte', number: '10.2' },
      ],
      hits: [],
      ragFacts: summaryText,
    };
  }

  // Special case 2: Armor stacking comparison (e.g. "Kettenhemd + Plattenrüstung?")
  if (params.isArmorStackQuestion) {
    const summaryText =
      locale === 'en'
        ? '**No — armors do not stack.** SagaTree uses **"Highest Protection wins" (§8.3)**: Chainmail (Protection 2) + Plate Armor (Protection 3) still gives **Protection 3**, never 5. A shield adds **+1 Defense** (not Protection).'
        : '**Nein — Rüstungen stapeln sich nicht.** In SagaTree gilt **„Höchster Schutz gewinnt“ (§8.3)**: Kettenhemd (Schutz 2) + Plattenrüstung (Schutz 3) ergibt weiterhin **Schutz 3**, niemals 5. Ein Schild gibt **+1 Verteidigung** (keinen Schutz).';
    const blocks: AibertoReplyBlock[] = [
      { type: 'markdown', text: summaryText },
      {
        type: 'comparison',
        title: locale === 'en' ? 'Armor Comparison (§8.3)' : 'Rüstungs-Vergleich (§8.3)',
        columns:
          locale === 'en'
            ? ['Chainmail (Medium)', 'Plate Armor (Heavy)', 'Combined Result']
            : ['Kettenhemd (Mittel)', 'Plattenrüstung (Schwer)', 'Kombiniert'],
        rows: [
          {
            label: locale === 'en' ? 'Protection (DR)' : 'Schutz (SR)',
            values: ['2', '3', locale === 'en' ? '3 (highest wins)' : '3 (höchster gewinnt)'],
          },
          {
            label: locale === 'en' ? 'Min. Strength' : 'Mindeststärke',
            values: ['2', '4', '4'],
          },
          {
            label: locale === 'en' ? 'Max personal gear' : 'Max. Ausrüstung',
            values: ['3', '3', locale === 'en' ? '3 (abilities up to 5)' : '3 (Fähigkeiten bis 5)'],
          },
        ],
      },
      { type: 'visual-rule-guide', guideId: 'armor-and-protection', highlightFaqId: 'armor-and-protection-faq-1' },
    ];
    return {
      summaryText,
      blocks,
      citations: [{ sectionId: 'stc-8-3', title: '8.3 Schutz und Rüstung', number: '8.3' }],
      hits: searchUnifiedKnowledge(prompt, { locale, index, limit: 4 }),
      ragFacts: summaryText,
    };
  }

  const hits = searchUnifiedKnowledge(prompt, { locale, index, limit: 6 });
  if (hits.length === 0) return null;

  const top = hits[0]!;
  const citations: { sectionId: string; title: string; number: string | null }[] = [];
  const seenCite = new Set<string>();
  for (const h of hits) {
    if (!h.sectionId || seenCite.has(h.sectionId)) continue;
    const sec = getRulebookSection(index, h.sectionId);
    if (!sec) continue;
    seenCite.add(sec.id);
    citations.push({ sectionId: sec.id, title: sec.title, number: sec.number });
    if (citations.length >= 4) break;
  }

  const ragFacts = hits
    .slice(0, 4)
    .map((h) => `[${h.sourceKind}] ${h.title}: ${h.snippet}`)
    .join('\n');

  // Case A: Direct FAQ (only when question specifically matches!) or Visual Rule Guide summary.
  if ((top.sourceKind === 'faq' || top.sourceKind === 'visual-guide') && top.guideId) {
    const parentGuide = getVisualRuleGuideById(top.guideId);
    const faqSpecificallyMatches =
      top.sourceKind === 'faq' && isSpecificFaqQuestionMatch(prompt, top.title);
    const useFaq = faqSpecificallyMatches;
    const summaryText = useFaq
      ? `${verdictPrefix(top.verdict, locale)}${top.snippet}`
      : parentGuide
        ? `**${parentGuide.title[locale]}:** ${parentGuide.plainSummary[locale]}`
        : top.snippet;
    const blocks: AibertoReplyBlock[] = [
      { type: 'markdown', text: summaryText },
      {
        type: 'visual-rule-guide',
        guideId: top.guideId,
        ...(useFaq && top.faqId ? { highlightFaqId: top.faqId } : {}),
      },
    ];
    const followUps = buildFollowUpChips(top, locale);
    if (followUps) blocks.push(followUps);
    return { summaryText, blocks, citations, hits, ragFacts };
  }

  // Case B: Ability / Species Trait / Item hit -> crisp summary + structured table!
  if (top.sourceKind === 'ability' || top.sourceKind === 'species-trait' || top.sourceKind === 'item') {
    const entityHits = hits.filter((h) => h.sourceKind === top.sourceKind).slice(0, 5);
    const kindLabel =
      top.sourceKind === 'ability'
        ? locale === 'en' ? 'Core Ability' : 'Core-Fähigkeit'
        : top.sourceKind === 'species-trait'
          ? locale === 'en' ? 'Species Trait' : 'Speziesmerkmal'
          : locale === 'en' ? 'Equipment / Item' : 'Ausrüstung / Item';
    const summaryText = `**${kindLabel} — ${top.title}:** ${top.snippet}`;
    const columns =
      top.sourceKind === 'ability'
        ? [
            { key: 'name', label: locale === 'en' ? 'Ability' : 'Fähigkeit' },
            { key: 'rank', label: locale === 'en' ? 'Rank' : 'Rang', align: 'right' as const },
            { key: 'action', label: locale === 'en' ? 'Action / Range' : 'Aktion / Reichw.' },
            { key: 'effect', label: locale === 'en' ? 'Effect' : 'Effekt' },
          ]
        : top.sourceKind === 'species-trait'
          ? [
              { key: 'name', label: locale === 'en' ? 'Trait / Option' : 'Merkmal / Option' },
              { key: 'cost', label: locale === 'en' ? 'Cost' : 'Kosten', align: 'right' as const },
              { key: 'effect', label: locale === 'en' ? 'Effect' : 'Wirkung' },
            ]
          : [
              { key: 'name', label: locale === 'en' ? 'Item' : 'Gegenstand' },
              { key: 'type', label: locale === 'en' ? 'Type' : 'Typ' },
              { key: 'load', label: locale === 'en' ? 'Load' : 'Last', align: 'right' as const },
              { key: 'stats', label: locale === 'en' ? 'Stats' : 'Werte' },
            ];
    const rows = entityHits.map((h) => {
      if (top.sourceKind === 'ability') {
        const actPart = [String(h.meta?.actionType ?? '').trim(), String(h.meta?.range ?? '').trim()].filter(Boolean).join(' · ') || '-';
        return {
          name: h.title,
          rank: Number(h.meta?.rank ?? 1),
          action: actPart.slice(0, 60),
          effect: sanitizeRulebookExcerpt(h.snippet, [], 140),
        };
      }
      if (top.sourceKind === 'species-trait') {
        return {
          name: h.title,
          cost: Number(h.meta?.cost ?? 1),
          effect: sanitizeRulebookExcerpt(h.snippet, [], 160),
        };
      }
      const statParts: string[] = [];
      if (h.meta?.protection !== undefined) {
        statParts.push(locale === 'en' ? `Protection ${h.meta.protection}` : `Schutz ${h.meta.protection}`);
      }
      if (h.meta?.minimumStrength !== undefined) {
        statParts.push(locale === 'en' ? `min. STR ${h.meta.minimumStrength}` : `min. ST ${h.meta.minimumStrength}`);
      }
      if (h.meta?.damage) statParts.push(String(h.meta.damage));
      return {
        name: h.title,
        type: String(h.meta?.itemType ?? '-'),
        load: Number(h.meta?.load ?? 0),
        stats: statParts.length > 0 ? statParts.join(' · ') : sanitizeRulebookExcerpt(h.snippet, [], 80),
      };
    });
    const blocks: AibertoReplyBlock[] = [
      { type: 'markdown', text: summaryText },
      {
        type: 'table',
        title: `${kindLabel} (${entityHits.length})`,
        columns,
        rows,
      },
    ];
    const followUps = buildFollowUpChips(top, locale);
    if (followUps) blocks.push(followUps);
    return { summaryText, blocks, citations, hits, ragFacts };
  }

  // Case C: Clean rulebook section fallback (zero ``` fences, clean word boundaries)
  const cleanSnippet = sanitizeRulebookExcerpt(top.snippet, [], 260);
  const summaryText =
    locale === 'en'
      ? `**${top.title}**${top.sectionNumber ? ` (§${top.sectionNumber})` : ''}: ${cleanSnippet}`
      : `**${top.title}**${top.sectionNumber ? ` (§${top.sectionNumber})` : ''}: ${cleanSnippet}`;
  const blocks: AibertoReplyBlock[] = [
    { type: 'markdown', text: summaryText },
    ...hits
      .filter((h) => h.sourceKind === 'rulebook-section' && h.sectionId)
      .slice(0, 3)
      .map((h) => ({
        type: 'rule-card' as const,
        sectionId: h.sectionId!,
        title: h.title,
        number: h.sectionNumber ?? null,
        excerpt: sanitizeRulebookExcerpt(h.snippet, [], 240),
        citationId: h.sectionId!,
      })),
  ];
  const followUps = buildFollowUpChips(top, locale);
  if (followUps) blocks.push(followUps);
  return { summaryText, blocks, citations, hits, ragFacts };
}
