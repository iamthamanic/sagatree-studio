/**
 * aiberto-chat-send — Orchestrated send & live streaming execution helper for AibertoChatPanel.
 * Streams tokens smoothly in ALL 3 tiers (Novice chunk stream, Scholar WebLLM, Sage SSE).
 */
import type { Dispatch, MutableRefObject, RefObject, SetStateAction } from 'react';
import type { streamAibertoAsk } from '../../infrastructure/ai/aiberto-ask-service';
import type {
  getSharedAibertoScholarRuntime,
  ScholarHistoryTurn,
} from '../../infrastructure/ai/aiberto-scholar-webgpu-runtime';
import { runAibertoOrchestrator } from '../../infrastructure/ai/aiberto-orchestrator';
import {
  composeNovicePhrase,
  stripStreamingWidgetFences,
  type AibertoTier,
  type NoviceCharacterContext,
} from '../../domains/ai-providers/aiberto-tiers';
import { getSagaTreeCoreRulebookIndex } from '../../domains/rulebook';
import type { useLocale } from '../../lib/i18n';
import { getAibertoRestMode, setAibertoMotionMode } from './mascot/aiberto-runtime';
import { readAibertoPrefs } from './aiberto-prefs';
import { prefersReducedMotion, streamTextChunks } from './aiberto-novice-stream';
import {
  attachmentPromptNote,
  newId,
  type ChatAttachment,
  type ChatMessage,
  type ContextChip,
} from './aiberto-chat-helpers';

const MAX_HISTORY_MESSAGES = 8;
const MAX_HISTORY_ITEM_CHARS = 1_200;
const MAX_SCHOLAR_PROMPT_CHARS = 4_000;

export function buildConversationHistory(messages: readonly ChatMessage[]): ScholarHistoryTurn[] {
  const out: ScholarHistoryTurn[] = [];
  for (const msg of messages) {
    if (msg.role !== 'user' && msg.role !== 'assistant') continue;
    const content = msg.text.trim().slice(0, MAX_HISTORY_ITEM_CHARS);
    if (!content) continue;
    out.push({ role: msg.role, content });
  }
  const tail = out.slice(-MAX_HISTORY_MESSAGES);
  while (tail.length > 0 && tail[0]?.role === 'assistant') tail.shift();
  while (tail.length > 0 && tail[tail.length - 1]?.role === 'user') tail.pop();
  return tail;
}

export async function executeAibertoSend({
  question,
  attachments,
  contextChips,
  history = [],
  activeTier,
  character = null,
  chatAiEnabled,
  locale,
  pathname,
  t,
  streamAskFn,
  createAbortController,
  scholarRuntime,
  recentPhraseIdsRef,
  abortRef,
  composerRef,
  setMessages,
  setBanner,
  setBusy,
}: {
  readonly question: string;
  readonly attachments: readonly ChatAttachment[];
  readonly contextChips: readonly ContextChip[];
  readonly history?: readonly ScholarHistoryTurn[];
  readonly activeTier: AibertoTier;
  readonly character?: NoviceCharacterContext | null;
  readonly chatAiEnabled: boolean;
  readonly locale: ReturnType<typeof useLocale>['locale'];
  readonly pathname: string;
  readonly t: ReturnType<typeof useLocale>['t'];
  readonly streamAskFn: typeof streamAibertoAsk;
  readonly createAbortController: () => AbortController;
  readonly scholarRuntime: ReturnType<typeof getSharedAibertoScholarRuntime>;
  readonly recentPhraseIdsRef: MutableRefObject<string[]>;
  readonly abortRef: MutableRefObject<AbortController | null>;
  readonly composerRef: RefObject<HTMLTextAreaElement | null>;
  readonly setMessages: Dispatch<SetStateAction<ChatMessage[]>>;
  readonly setBanner: Dispatch<SetStateAction<string | null>>;
  readonly setBusy: Dispatch<SetStateAction<boolean>>;
}): Promise<void> {
  const contextPrefix =
    contextChips.length > 0
      ? `Kontext: ${contextChips.map((c) => `${c.kind}:${c.id} (${c.label})`).join('; ')}\n\n`
      : '';
  const note = attachmentPromptNote(attachments);
  const displayText = question || (attachments.length > 0 ? note : '');
  const askBody = [contextPrefix.trim(), note, question]
    .filter(Boolean)
    .join('\n\n')
    .slice(0, 2_000);

  const userMsg: ChatMessage = {
    id: newId(),
    role: 'user',
    text: displayText,
    attachments,
  };

  const isLiveStreamingTier =
    activeTier === 'sage'
      ? chatAiEnabled
      : activeTier === 'scholar' && scholarRuntime.getSnapshot().status === 'ready';

  // Attachment-only messages on offline/fallback paths stay local text-only.
  if (!question && attachments.length > 0 && !isLiveStreamingTier) {
    setMessages((prev) => [
      ...prev,
      userMsg,
      {
        id: newId(),
        role: 'assistant',
        text:
          locale === 'en'
            ? 'Attachments are stored locally in this tab. Offline mode is text-only — switch to Sage with an active provider to analyze attachments.'
            : 'Anhänge bleiben lokal in diesem Tab. Der Offline-Modus arbeitet textbasiert — wechsle zu Weiser mit aktivem Provider für Anhänge.',
        modeBadge: { kind: activeTier === 'novice' ? 'novice' : 'novice-fallback' },
      },
    ]);
    setAibertoMotionMode('success');
    return;
  }

  const assistantId = newId();
  const initialBadge =
    activeTier === 'scholar' && isLiveStreamingTier
      ? {
          kind: 'scholar' as const,
          modelName: scholarRuntime.getSnapshot().modelId ?? 'WebGPU',
        }
      : activeTier === 'sage' && isLiveStreamingTier
        ? { kind: 'sage' as const }
        : { kind: activeTier === 'novice' ? ('novice' as const) : ('novice-fallback' as const) };

  setMessages((prev) => [
    ...prev,
    userMsg,
    {
      id: assistantId,
      role: 'assistant',
      text: '',
      streaming: true,
      citations: [],
      modeBadge: initialBadge,
    },
  ]);
  setBusy(true);
  setAibertoMotionMode('thinking');
  const controller = createAbortController();
  abortRef.current = controller;
  let sawToken = false;

  try {
    if (!isLiveStreamingTier) {
      const safePrompt = question.slice(0, MAX_SCHOLAR_PROMPT_CHARS);
      const result = await runAibertoOrchestrator({
        tier: activeTier,
        prompt: safePrompt,
        askBody,
        locale,
        index: getSagaTreeCoreRulebookIndex(),
        character,
        history,
        recentPhraseIds: recentPhraseIdsRef.current,
        tableContext: { activeRoute: pathname },
        chatAiEnabled,
        scholarRuntime,
        signal: controller.signal,
        streamAskFn,
      });
      if (controller.signal.aborted || result.status === 'aborted') {
        setMessages((prev) =>
          prev.map((m) =>
            m.id === assistantId
              ? {
                  ...m,
                  role: 'system',
                  text: t('aiberto.composer.aborted'),
                  blocks: undefined,
                  citations: [],
                  modeBadge: undefined,
                  streaming: false,
                }
              : m,
          ),
        );
        if (abortRef.current === controller) setAibertoMotionMode(getAibertoRestMode());
        return;
      }
      if (result.usedPhraseIds && result.usedPhraseIds.length > 0) {
        recentPhraseIdsRef.current = [...result.usedPhraseIds];
      }
      if (result.bannerMessage) {
        setBanner(result.bannerMessage);
      }

      let leadingMarkdownCount = 0;
      const leadingMarkdownParts: string[] = [];
      for (const block of result.blocks) {
        if (block.type !== 'markdown') break;
        leadingMarkdownCount += 1;
        if (block.text.trim()) leadingMarkdownParts.push(block.text.trim());
      }
      const hasLeadingMarkdownBlocks = leadingMarkdownCount > 0;
      const streamableText = hasLeadingMarkdownBlocks
        ? leadingMarkdownParts.join('\n\n')
        : result.text;
      const deferredBlocks = hasLeadingMarkdownBlocks
        ? result.blocks.slice(leadingMarkdownCount)
        : result.blocks;

      setMessages((prev) =>
        prev.map((m) =>
          m.id === assistantId
            ? {
                ...m,
                modeBadge: result.status === 'error' ? undefined : result.modeBadge,
              }
            : m,
        ),
      );

      let partialEmitted = '';
      if (streamableText && result.status === 'ok') {
        setAibertoMotionMode('speaking');
        const streamed = await streamTextChunks({
          text: streamableText,
          signal: controller.signal,
          reducedMotion: prefersReducedMotion(readAibertoPrefs().reduceMotion),
          onToken: (chunk) => {
            if (abortRef.current !== controller || controller.signal.aborted) return;
            partialEmitted += chunk;
            setMessages((prev) =>
              prev.map((m) =>
                m.id === assistantId ? { ...m, text: `${m.text}${chunk}` } : m,
              ),
            );
          },
        });
        if (streamed.aborted || controller.signal.aborted) {
          setMessages((prev) =>
            prev.map((m) =>
              m.id === assistantId
                ? {
                    ...m,
                    role: partialEmitted ? 'assistant' : 'system',
                    text: partialEmitted || t('aiberto.composer.aborted'),
                    blocks: undefined,
                    citations: [],
                    modeBadge: partialEmitted ? result.modeBadge : undefined,
                    streaming: false,
                  }
                : m,
            ),
          );
          if (abortRef.current === controller) setAibertoMotionMode(getAibertoRestMode());
          return;
        }
      }

      setMessages((prev) =>
        prev.map((m) =>
          m.id === assistantId
            ? {
                ...m,
                role: result.status === 'error' ? 'system' : 'assistant',
                text: streamableText || result.text,
                blocks: deferredBlocks.length > 0 ? deferredBlocks : undefined,
                citations: result.citations,
                modeBadge: result.status === 'error' ? undefined : result.modeBadge,
                streaming: false,
              }
            : m,
        ),
      );
      if (abortRef.current === controller) {
        setAibertoMotionMode(result.status === 'error' ? 'error' : 'success');
      }
      return;
    }

    const result = await runAibertoOrchestrator({
      tier: activeTier,
      prompt: question.slice(0, MAX_SCHOLAR_PROMPT_CHARS),
      askBody,
      locale,
      index: getSagaTreeCoreRulebookIndex(),
      character,
      history,
      recentPhraseIds: recentPhraseIdsRef.current,
      tableContext: { activeRoute: pathname },
      chatAiEnabled,
      scholarRuntime,
      signal: controller.signal,
      streamAskFn,
      onMeta: (meta) => {
        if (abortRef.current !== controller || controller.signal.aborted) return;
        setMessages((prev) =>
          prev.map((m) =>
            m.id === assistantId
              ? {
                  ...m,
                  modeBadge: {
                    kind: 'sage',
                    provider: meta.provider,
                    model: meta.model,
                  },
                }
              : m,
          ),
        );
      },
      onToken: (chunk) => {
        if (abortRef.current !== controller || controller.signal.aborted) return;
        if (!sawToken) {
          sawToken = true;
          setAibertoMotionMode('speaking');
        }
        setMessages((prev) =>
          prev.map((m) =>
            m.id === assistantId ? { ...m, text: `${m.text}${chunk}` } : m,
          ),
        );
      },
    });

    const wasAborted = controller.signal.aborted || result.status === 'aborted';
    if (result.usedPhraseIds && result.usedPhraseIds.length > 0 && !wasAborted) {
      recentPhraseIdsRef.current = [...result.usedPhraseIds];
    }
    if (result.bannerMessage && !wasAborted) setBanner(result.bannerMessage);
    setMessages((prev) =>
      prev.map((m) => {
        if (m.id !== assistantId) return m;
        if (wasAborted) {
          const cleaned = stripStreamingWidgetFences(result.text || m.text).displayText;
          return {
            ...m,
            role: cleaned ? 'assistant' : 'system',
            text: cleaned || t('aiberto.composer.aborted'),
            blocks: undefined,
            citations: [],
            modeBadge: cleaned ? result.modeBadge : undefined,
            streaming: false,
          };
        }
        const nextText =
          !result.text && result.blocks.length === 0 && (result.droppedWidgetCount ?? 0) > 0
            ? t('aiberto.widgets.droppedNotice')
            : result.text;
        return {
          ...m,
          role: result.status === 'error' ? 'system' : 'assistant',
          text: nextText,
          blocks: result.blocks.length > 0 ? result.blocks : undefined,
          citations: result.citations,
          modeBadge: result.status === 'error' ? undefined : result.modeBadge,
          streaming: false,
        };
      }),
    );
    if (abortRef.current === controller) {
      setAibertoMotionMode(
        wasAborted ? getAibertoRestMode() : result.status === 'error' ? 'error' : 'success',
      );
    }
  } catch {
    if (!isLiveStreamingTier) {
      if (!controller.signal.aborted && abortRef.current === controller) {
        const fallbackPhrase = composeNovicePhrase({
          category: 'context_error',
          locale,
          seed: question,
          recentPhraseIds: recentPhraseIdsRef.current,
          context: { activeRoute: pathname },
          includeOpener: false,
        });
        recentPhraseIdsRef.current = [...fallbackPhrase.usedPhraseIds];
        setMessages((prev) =>
          prev.map((m) =>
            m.id === assistantId
              ? {
                  ...m,
                  role: 'system',
                  text: fallbackPhrase.text,
                  blocks: undefined,
                  citations: [],
                  modeBadge: undefined,
                  streaming: false,
                }
              : m,
          ),
        );
      }
    } else {
      setMessages((prev) =>
        prev.map((m) => {
          if (m.id !== assistantId) return m;
          const partial = stripStreamingWidgetFences(m.text).displayText;
          return {
            ...m,
            role: partial ? 'assistant' : 'system',
            text: partial || t('aiberto.composer.aborted'),
            blocks: undefined,
            citations: [],
            modeBadge: partial ? m.modeBadge : undefined,
            streaming: false,
          };
        }),
      );
    }
    if (abortRef.current === controller) {
      setAibertoMotionMode('error');
    }
  } finally {
    if (abortRef.current === controller) {
      abortRef.current = null;
      setBusy(false);
      if (typeof requestAnimationFrame === 'function') {
        requestAnimationFrame(() => composerRef.current?.focus());
      }
    }
  }
}
