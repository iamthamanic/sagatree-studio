/**
 * aiberto-chat-send — Orchestrated send & streaming execution helper for AibertoChatPanel.
 */
import type { Dispatch, MutableRefObject, RefObject, SetStateAction } from 'react';
import type { streamAibertoAsk } from '../../infrastructure/ai/aiberto-ask-service';
import type { getSharedAibertoScholarRuntime } from '../../infrastructure/ai/aiberto-scholar-webgpu-runtime';
import { runAibertoOrchestrator } from '../../infrastructure/ai/aiberto-orchestrator';
import {
  composeNovicePhrase,
  stripStreamingWidgetFences,
  type AibertoTier,
} from '../../domains/ai-providers/aiberto-tiers';
import { getSagaTreeCoreRulebookIndex } from '../../domains/rulebook';
import type { useLocale } from '../../lib/i18n';
import { getAibertoRestMode, setAibertoMotionMode } from './mascot/aiberto-runtime';
import {
  attachmentPromptNote,
  newId,
  type ChatAttachment,
  type ChatMessage,
  type ContextChip,
} from './aiberto-chat-helpers';

export async function executeAibertoSend({
  question,
  attachments,
  contextChips,
  activeTier,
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
  readonly activeTier: AibertoTier;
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

  const isStreamingCandidate =
    activeTier === 'sage'
      ? chatAiEnabled
      : activeTier === 'scholar' && scholarRuntime.getSnapshot().status === 'ready';

  // Attachment-only messages on offline/fallback paths stay local text-only.
  if (!question && attachments.length > 0 && !isStreamingCandidate) {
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

  if (!isStreamingCandidate) {
    try {
      const result = await runAibertoOrchestrator({
        tier: activeTier,
        prompt: question,
        askBody,
        locale,
        index: getSagaTreeCoreRulebookIndex(),
        recentPhraseIds: recentPhraseIdsRef.current,
        tableContext: { activeRoute: pathname },
        chatAiEnabled,
        scholarRuntime,
        streamAskFn,
      });
      if (result.usedPhraseIds && result.usedPhraseIds.length > 0) {
        recentPhraseIdsRef.current = [...result.usedPhraseIds];
      }
      if (result.bannerMessage) setBanner(result.bannerMessage);
      setMessages((prev) => [
        ...prev,
        userMsg,
        {
          id: newId(),
          role: result.status === 'error' ? 'system' : 'assistant',
          text: result.text,
          blocks: result.blocks.length > 0 ? result.blocks : undefined,
          citations: result.citations,
          modeBadge: result.modeBadge,
        },
      ]);
      setAibertoMotionMode(result.status === 'error' ? 'error' : 'success');
    } catch {
      const fallbackPhrase = composeNovicePhrase({
        category: 'context_error',
        locale,
        seed: question,
        recentPhraseIds: recentPhraseIdsRef.current,
        context: { activeRoute: pathname },
        includeOpener: false,
      });
      recentPhraseIdsRef.current = [...fallbackPhrase.usedPhraseIds];
      setMessages((prev) => [
        ...prev,
        userMsg,
        {
          id: newId(),
          role: 'system',
          text: fallbackPhrase.text,
        },
      ]);
      setAibertoMotionMode('error');
    }
    return;
  }

  const assistantId = newId();
  const initialBadge =
    activeTier === 'scholar'
      ? {
          kind: 'scholar' as const,
          modelName: scholarRuntime.getSnapshot().modelId ?? 'WebGPU',
        }
      : { kind: 'sage' as const };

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
    const result = await runAibertoOrchestrator({
      tier: activeTier,
      prompt: question,
      askBody,
      locale,
      index: getSagaTreeCoreRulebookIndex(),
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
