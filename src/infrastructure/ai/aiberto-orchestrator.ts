/**
 * aiberto-orchestrator — unified 3-tier facade (Novice / Scholar / Sage) with Smart-Fallback (AIB-T3).
 * Location: src/infrastructure/ai/aiberto-orchestrator.ts
 *
 * Routes:
 * - `novice`: offline deterministic rules/widgets (`runAibertoNoviceEngine`).
 * - `scholar`: Hybrid-RAG local WebGPU worker (`AibertoScholarRuntime`), falling back honestly when not ready.
 * - `sage`: Host streaming Q&A (`streamAibertoAsk`) with `locale` forwarding, fail-closed `ui.render_widget`
 *   extraction (prose kept outside markdown-block length cap), Gold mode badge, and Smart-Fallback
 *   exclusively on genuine provider unavailability (never masking 400/401/403/429 or admin-disabled flags).
 */
import {
  classifyAibertoIntent,
  extractDynamicWidgetsFromText,
  runAibertoNoviceEngine,
  stripStreamingWidgetFences,
  type AibertoReplyBlock,
  type AibertoTier,
  type AibertoTierLocale,
  type NoviceCharacterContext,
  type NoviceCitation,
  type NoviceTableContext,
} from '../../domains/ai-providers/aiberto-tiers';
import type { RulebookIndex } from '../../domains/rulebook';
import {
  streamAibertoAsk,
  type AibertoAskCitation,
  type AibertoAskFinal,
} from './aiberto-ask-service';
import type { AibertoScholarRuntime } from './aiberto-scholar-webgpu-runtime';

export type AibertoOrchestratorBadge =
  | { readonly kind: 'novice' }
  | { readonly kind: 'novice-fallback' }
  | { readonly kind: 'scholar'; readonly modelName?: string }
  | { readonly kind: 'sage'; readonly provider?: string; readonly model?: string };

export type AibertoOrchestratorResult = {
  readonly status: 'ok' | 'aborted' | 'error';
  readonly text: string;
  readonly blocks: readonly AibertoReplyBlock[];
  readonly citations: readonly AibertoAskCitation[];
  readonly modeBadge?: AibertoOrchestratorBadge;
  readonly bannerMessage?: string;
  readonly droppedWidgetCount?: number;
  readonly usedPhraseIds?: readonly string[];
};

export type AibertoOrchestratorInput = {
  readonly tier: AibertoTier;
  readonly prompt: string;
  readonly askBody: string;
  readonly locale: AibertoTierLocale;
  readonly index: RulebookIndex;
  readonly character?: NoviceCharacterContext | null;
  readonly history?: readonly { readonly role: 'user' | 'assistant'; readonly content: string }[];
  readonly recentPhraseIds?: readonly string[];
  readonly tableContext?: NoviceTableContext | null;
  readonly chatAiEnabled: boolean;
  readonly scholarRuntime: AibertoScholarRuntime;
  readonly signal?: AbortSignal;
  readonly streamAskFn?: typeof streamAibertoAsk;
  readonly onMeta?: (meta: { readonly provider?: string; readonly model?: string }) => void;
  readonly onToken?: (chunk: string) => void;
};

function mapCitations(citations: readonly NoviceCitation[]): AibertoAskCitation[] {
  return citations.map((c) => ({
    sectionId: c.sectionId,
    title: c.title,
    number: c.number,
  }));
}

function dedupeCitationsAgainstRuleCards(
  blocks: readonly AibertoReplyBlock[],
  citations: readonly AibertoAskCitation[],
): AibertoAskCitation[] {
  const cardSectionIds = new Set(
    blocks
      .filter((b): b is Extract<AibertoReplyBlock, { type: 'rule-card' }> => b.type === 'rule-card')
      .map((b) => b.sectionId.trim().toLowerCase()),
  );
  const seen = new Set<string>();
  const out: AibertoAskCitation[] = [];
  for (const cite of citations) {
    const key = cite.sectionId.trim().toLowerCase();
    if (!key || cardSectionIds.has(key) || seen.has(key)) continue;
    seen.add(key);
    out.push(cite);
  }
  return out;
}

const NON_RETRYABLE_ERROR_CODES = new Set([
  'AUTH_DENIED',
  'RATE_LIMITED',
  'INVALID_REQUEST',
  'INTERNAL',
]);

const NON_RETRYABLE_HTTP_STATUSES = new Set([400, 401, 403, 413, 415, 429]);

function isProviderUnavailableFailure(data: AibertoAskFinal): boolean {
  if (data.status === 'not-configured') return true;
  if (data.status === 'disabled') return false;
  if (data.status !== 'error') return false;
  if (NON_RETRYABLE_ERROR_CODES.has(data.code)) return false;
  if (data.httpStatus !== undefined && NON_RETRYABLE_HTTP_STATUSES.has(data.httpStatus)) {
    return false;
  }
  return (
    data.code === 'HOST_UNAVAILABLE' ||
    data.code === 'PROVIDER_UNAVAILABLE' ||
    data.code === 'TIMEOUT' ||
    data.httpStatus === 502 ||
    data.httpStatus === 503 ||
    data.httpStatus === 504
  );
}

function buildSmartFallbackNotice(locale: AibertoTierLocale, canHandleOffline: boolean): string {
  if (canHandleOffline) {
    return locale === 'en'
      ? 'No Sage AI provider is currently available — answered offline via the Novice rules engine.'
      : 'Kein Weiser-KI-Provider erreichbar — sofortige Offline-Antwort über die Novize-Regel-Engine.';
  }
  return locale === 'en'
    ? 'Sage requires a configured AI provider (BYOK API key or Ollama). Open AI settings to enable longform stories, dynamic AI widgets, and confirmed write actions.'
    : 'Weiser benötigt einen konfigurierten KI-Provider (BYOK-API-Key oder Ollama). Öffne die KI-Einstellungen für lange Texte, dynamische KI-Widgets und bestätigte Schreib-Aktionen.';
}

function buildDroppedWidgetNotice(locale: AibertoTierLocale): string {
  return locale === 'en'
    ? 'The response contained invalid widget data and was safely discarded.'
    : 'Die Antwort enthielt ungültige Widget-Daten und wurde sicher verworfen.';
}

function buildSageFallbackResult(input: AibertoOrchestratorInput): AibertoOrchestratorResult {
  const classification = classifyAibertoIntent(input.prompt, 'novice', input.locale);
  const setupAction: AibertoReplyBlock = {
    type: 'quick-actions',
    title: input.locale === 'en' ? 'Set up Sage' : 'Weiser einrichten',
    actions: [
      {
        id: 'open-ai-settings',
        label: input.locale === 'en' ? 'Open AI settings' : 'KI-Einstellungen öffnen',
        kind: 'navigate',
        target: '/settings/ai',
      },
      ...(!classification.allowed
        ? [
            {
              id: 'try-novice-rules',
              label:
                input.locale === 'en'
                  ? 'Ask a rule question offline'
                  : 'Regelfrage offline stellen',
              kind: 'prompt' as const,
              target:
                input.locale === 'en'
                  ? 'How do I roll stealth?'
                  : 'Wie würfle ich auf Schleichen?',
            },
          ]
        : []),
    ],
  };

  if (classification.allowed) {
    const novice = runAibertoNoviceEngine({
      prompt: input.prompt,
      locale: input.locale,
      index: input.index,
      character: input.character,
      activeTier: 'novice',
      recentPhraseIds: input.recentPhraseIds,
      tableContext: input.tableContext,
    });
    const notice = buildSmartFallbackNotice(input.locale, true);
    const blocks: AibertoReplyBlock[] = [{ type: 'markdown', text: notice }, ...novice.blocks, setupAction];
    return {
      status: 'ok',
      text: novice.summaryText,
      blocks,
      citations: dedupeCitationsAgainstRuleCards(blocks, mapCitations(novice.citations)),
      modeBadge: { kind: 'novice-fallback' },
      usedPhraseIds: novice.usedPhraseIds,
    };
  }

  const notice = buildSmartFallbackNotice(input.locale, false);
  return {
    status: 'ok',
    text: notice,
    blocks: [{ type: 'markdown', text: notice }, setupAction],
    citations: [],
    modeBadge: { kind: 'novice-fallback' },
  };
}

export async function runAibertoOrchestrator(
  input: AibertoOrchestratorInput,
): Promise<AibertoOrchestratorResult> {
  // Tier 1: Novice (100% offline, deterministic, zero API key required)
  if (input.tier === 'novice') {
    const novice = runAibertoNoviceEngine({
      prompt: input.prompt,
      locale: input.locale,
      index: input.index,
      character: input.character,
      activeTier: 'novice',
      recentPhraseIds: input.recentPhraseIds,
      tableContext: input.tableContext,
    });
    return {
      status: 'ok',
      text: novice.summaryText,
      blocks: novice.blocks,
      citations: dedupeCitationsAgainstRuleCards(novice.blocks, mapCitations(novice.citations)),
      modeBadge: { kind: 'novice' },
      usedPhraseIds: novice.usedPhraseIds,
    };
  }

  // Tier 2: Scholar (Hybrid-RAG lazy WebGPU worker; falls back honestly when not ready)
  if (input.tier === 'scholar') {
    const snap = input.scholarRuntime.getSnapshot();
    if (snap.status !== 'ready') {
      const noviceFallback = runAibertoNoviceEngine({
        prompt: input.prompt,
        locale: input.locale,
        index: input.index,
        character: input.character,
        activeTier: 'scholar',
        recentPhraseIds: input.recentPhraseIds,
        tableContext: input.tableContext,
      });
      const safeBlocks = noviceFallback.blocks.filter(
        (b) => !(b.type === 'upgrade-card' && b.requiredTier === 'scholar'),
      );
      const scholarNotice =
        input.locale === 'en'
          ? 'Local Scholar model is not loaded yet — answered offline via Novice.'
          : 'Das lokale Gelehrter-Modell ist noch nicht geladen — sofortige Offline-Antwort über Novize.';
      const blocks: AibertoReplyBlock[] = [{ type: 'markdown', text: scholarNotice }, ...safeBlocks];
      return {
        status: 'ok',
        text: noviceFallback.summaryText,
        blocks,
        citations: dedupeCitationsAgainstRuleCards(blocks, mapCitations(noviceFallback.citations)),
        modeBadge: { kind: 'novice-fallback' },
        usedPhraseIds: noviceFallback.usedPhraseIds,
      };
    }

    let hybrid;
    try {
      hybrid = await input.scholarRuntime.askScholarHybrid({
        prompt: input.prompt,
        locale: input.locale,
        index: input.index,
        character: input.character,
        history: input.history,
        signal: input.signal,
        onToken: input.onToken,
      });
    } catch {
      return {
        status: input.signal?.aborted ? 'aborted' : 'error',
        text:
          input.locale === 'en'
            ? 'Local Scholar runtime failed unexpectedly.'
            : 'Die lokale Gelehrter-Laufzeit ist unerwartet fehlgeschlagen.',
        blocks: [],
        citations: [],
      };
    }

    if (hybrid.status === 'ok') {
      const blocks = hybrid.blocks;
      return {
        status: 'ok',
        text: hybrid.text,
        blocks,
        citations: dedupeCitationsAgainstRuleCards(blocks, mapCitations(hybrid.citations)),
        modeBadge: { kind: 'scholar', modelName: hybrid.modelName },
      };
    }

    if (hybrid.status === 'aborted') {
      return {
        status: 'aborted',
        text: '',
        blocks: [],
        citations: [],
        modeBadge: { kind: 'scholar', modelName: snap.modelId ?? 'WebGPU' },
      };
    }

    return {
      status: 'error',
      text: hybrid.message,
      blocks: hybrid.fallbackBlocks,
      citations: dedupeCitationsAgainstRuleCards(
        hybrid.fallbackBlocks,
        mapCitations(hybrid.citations),
      ),
      modeBadge: { kind: 'novice-fallback' },
      bannerMessage: hybrid.message,
    };
  }

  // Tier 3: Sage (BYOK / Ollama streaming Q&A + dynamic ui.render_widget + Smart-Fallback)
  if (!input.chatAiEnabled) {
    return buildSageFallbackResult(input);
  }

  const streamFn = input.streamAskFn ?? streamAibertoAsk;
  let streamed = '';
  let outcome: AibertoOrchestratorResult | null = null;

  try {
    await streamFn(
      input.askBody,
      {
        onMeta: (meta) => {
          if (input.signal?.aborted) return;
          const provider = typeof meta.provider === 'string' ? meta.provider : undefined;
          const model = typeof meta.model === 'string' ? meta.model : undefined;
          if (provider || model) input.onMeta?.({ provider, model });
        },
        onToken: (chunk) => {
          if (input.signal?.aborted) return;
          streamed += chunk;
          input.onToken?.(chunk);
        },
        onFinal: (data) => {
          if (input.signal?.aborted) return;
          if (data.status === 'ok') {
            const rawAnswer = data.answer || streamed;
            const extracted = extractDynamicWidgetsFromText(rawAnswer);
            const fallbackText =
              !extracted.cleanText && extracted.blocks.length === 0 && extracted.droppedCount > 0
                ? buildDroppedWidgetNotice(input.locale)
                : '';
            outcome = {
              status: 'ok',
              text: extracted.cleanText || fallbackText,
              // Keep Sage prose outside markdown-block validation so >4,000-char stories
              // and HTML-literal prose render cleanly through renderSafeChatMarkdown.
              blocks: extracted.blocks,
              citations: dedupeCitationsAgainstRuleCards(extracted.blocks, data.citations),
              modeBadge: {
                kind: 'sage',
                provider: data.provider,
                model: data.model,
              },
              droppedWidgetCount: extracted.droppedCount,
            };
            return;
          }
          if (data.status === 'unanswered') {
            outcome = {
              status: 'ok',
              text: data.message,
              blocks: [],
              citations: [],
              modeBadge: { kind: 'novice-fallback' },
            };
            return;
          }
          if (data.status === 'disabled') {
            outcome = {
              status: 'error',
              text: data.message,
              blocks: [],
              citations: [],
              bannerMessage: data.message,
            };
            return;
          }
          if (isProviderUnavailableFailure(data)) {
            outcome = buildSageFallbackResult(input);
            return;
          }
          outcome = {
            status: 'error',
            text: data.message,
            blocks: [],
            citations: [],
            bannerMessage: data.message,
          };
        },
        onError: (data) => {
          if (input.signal?.aborted) return;
          if (data.status === 'disabled') {
            outcome = {
              status: 'error',
              text: data.message,
              blocks: [],
              citations: [],
              bannerMessage: data.message,
            };
            return;
          }
          if (isProviderUnavailableFailure(data)) {
            outcome = buildSageFallbackResult(input);
            return;
          }
          const errMessage = data.status === 'ok' ? data.answer : data.message;
          outcome = {
            status: 'error',
            text: errMessage,
            blocks: [],
            citations: [],
            bannerMessage: errMessage,
          };
        },
      },
      { locale: input.locale, signal: input.signal },
    );
  } catch {
    if (input.signal?.aborted) {
      return {
        status: 'aborted',
        text: stripStreamingWidgetFences(streamed).displayText,
        blocks: [],
        citations: [],
        modeBadge: { kind: 'sage' },
      };
    }
    const errMsg =
      input.locale === 'en' ? 'Sage response failed.' : 'Weiser-Antwort fehlgeschlagen.';
    return {
      status: 'error',
      text: errMsg,
      blocks: [],
      citations: [],
      bannerMessage: errMsg,
    };
  }

  if (input.signal?.aborted) {
    return {
      status: 'aborted',
      text: stripStreamingWidgetFences(streamed).displayText,
      blocks: [],
      citations: [],
      modeBadge: { kind: 'sage' },
    };
  }

  if (outcome) return outcome;

  const fallbackErr =
    input.locale === 'en' ? 'Sage response failed.' : 'Weiser-Antwort fehlgeschlagen.';
  return {
    status: 'error',
    text: stripStreamingWidgetFences(streamed).displayText || fallbackErr,
    blocks: [],
    citations: [],
    bannerMessage: fallbackErr,
  };
}
