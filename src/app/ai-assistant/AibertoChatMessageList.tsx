/**
 * AibertoChatMessageList — Scrollable chat log with empty-state starters, attachments,
 * safe markdown rendering, dynamic widgets, and citations.
 */
import { lazy, Suspense, useEffect, useRef, type ReactNode, type RefObject } from 'react';
import { Badge } from '../../shared/ui/badge';
import { Button } from '../../shared/ui/button';
import { ScrollArea } from '../../shared/ui/scroll-area';
import {
  stripStreamingWidgetFences,
  type AibertoTier,
} from '../../domains/ai-providers/aiberto-tiers';
import type { useLocale } from '../../lib/i18n';
import { readAibertoPrefs } from './aiberto-prefs';
import { prefersReducedMotion } from './aiberto-novice-stream';
import { AibertoModeBadge } from './AibertoTierHeader';
import type { ChatMessage } from './aiberto-chat-helpers';

const AibertoWidgetRenderer = lazy(() =>
  import('./widgets/AibertoWidgetRenderer').then((m) => ({ default: m.AibertoWidgetRenderer })),
);

export function AibertoChatMessageList({
  messages,
  activeTier,
  t,
  bottomRef,
  renderMarkdown,
  onSendPrompt,
  onOpenSection,
  onNavigate,
  onSelectTier,
}: {
  readonly messages: readonly ChatMessage[];
  readonly activeTier: AibertoTier;
  readonly t: ReturnType<typeof useLocale>['t'];
  readonly bottomRef: RefObject<HTMLLIElement | null>;
  readonly renderMarkdown: (text: string) => ReactNode;
  readonly onSendPrompt: (prompt: string) => void;
  readonly onOpenSection: (sectionId: string) => void;
  readonly onNavigate: (path: string) => void;
  readonly onSelectTier: (tier: AibertoTier) => void;
}) {
  const scrollWrapRef = useRef<HTMLDivElement | null>(null);
  const nearBottomRef = useRef(true);
  const lastCountRef = useRef(messages.length);

  useEffect(() => {
    const viewport = scrollWrapRef.current?.querySelector<HTMLElement>(
      '[data-radix-scroll-area-viewport], [data-slot="scroll-area-viewport"]',
    );
    if (!viewport) return;
    const updateNearBottom = () => {
      const distance = viewport.scrollHeight - viewport.scrollTop - viewport.clientHeight;
      nearBottomRef.current = distance <= 56;
    };
    updateNearBottom();
    viewport.addEventListener('scroll', updateNearBottom, { passive: true });
    return () => viewport.removeEventListener('scroll', updateNearBottom);
  }, []);

  const lastMessage = messages[messages.length - 1];
  const lastTextLen = lastMessage?.text.length ?? 0;
  const isStreaming = Boolean(lastMessage?.streaming);

  useEffect(() => {
    const prevCount = lastCountRef.current;
    const countChanged = messages.length !== prevCount;
    lastCountRef.current = messages.length;
    const addedMessages = messages.length > prevCount ? messages.slice(prevCount) : [];
    const hasNewUserMessage = addedMessages.some((m) => m.role === 'user');
    if (!hasNewUserMessage && !nearBottomRef.current) return;
    if (hasNewUserMessage) nearBottomRef.current = true;
    const viewport = scrollWrapRef.current?.querySelector<HTMLElement>(
      '[data-radix-scroll-area-viewport], [data-slot="scroll-area-viewport"]',
    );
    if (viewport) {
      viewport.scrollTop = viewport.scrollHeight;
      return;
    }
    const reduce = prefersReducedMotion(readAibertoPrefs().reduceMotion);
    bottomRef.current?.scrollIntoView({
      behavior: reduce || isStreaming ? 'auto' : 'smooth',
      block: 'end',
    });
  }, [bottomRef, isStreaming, lastTextLen, messages]);

  const reduceMotion = prefersReducedMotion(readAibertoPrefs().reduceMotion);
  const srAnnouncement = isStreaming
    ? t('aiberto.composer.answering')
    : lastMessage && lastMessage.role !== 'user' && lastMessage.text.trim()
      ? lastMessage.text.trim().slice(0, 800)
      : '';

  return (
    <div ref={scrollWrapRef} className="flex min-h-0 flex-1 flex-col">
    <p className="sr-only" role="status" aria-live="polite" aria-atomic="true">
      {srAnnouncement}
    </p>
    <ScrollArea className="min-h-0 flex-1 overflow-hidden rounded-xl bg-muted/20">
      <ul
        className="flex flex-col gap-2 p-3"
        role="log"
        aria-live="off"
        aria-busy={isStreaming}
        data-aiberto-chat-messages
      >
        {messages.length === 0 ? (
          <li className="space-y-3 rounded-xl border border-dashed border-border bg-card/60 px-4 py-5 text-center text-sm text-muted-foreground">
            <p>{t('aiberto.composer.emptyTitle')}</p>
            <span className="block text-xs">{t('aiberto.composer.emptyHint')}</span>
            {activeTier === 'novice' ? (
              <div className="flex flex-wrap justify-center gap-1.5 pt-1" data-aiberto-starters>
                {(
                  [
                    t('aiberto.widgets.noviceStarterStealth'),
                    t('aiberto.widgets.noviceStarterStats'),
                    t('aiberto.widgets.noviceStarterInventory'),
                  ] as const
                ).map((starter) => (
                  <Button
                    key={starter}
                    type="button"
                    variant="outline"
                    className="min-h-11 whitespace-normal text-xs"
                    onClick={() => onSendPrompt(starter)}
                  >
                    {starter}
                  </Button>
                ))}
              </div>
            ) : null}
          </li>
        ) : null}
        {messages.map((message) => {
          const isUser = message.role === 'user';
          return (
            <li
              key={message.id}
              className={`flex w-full ${isUser ? 'justify-end' : 'justify-start'}`}
              data-aiberto-chat-role={message.role}
            >
              <div
                className={`${
                  message.blocks && message.blocks.length > 0 ? 'w-full max-w-full' : 'max-w-[92%]'
                } min-w-0 rounded-2xl px-3 py-2 text-sm shadow-sm ${
                  isUser
                    ? 'rounded-br-md bg-primary text-primary-foreground'
                    : message.role === 'system'
                      ? 'rounded-bl-md border border-border bg-muted/50 text-muted-foreground'
                      : 'rounded-bl-md border border-border bg-card text-foreground'
                }`}
              >
                {!isUser && message.modeBadge ? (
                  <AibertoModeBadge info={message.modeBadge} />
                ) : null}
                {message.attachments && message.attachments.length > 0 ? (
                  <div className="mb-2 space-y-2">
                    {message.attachments.map((att) =>
                      att.kind === 'image' ? (
                        <a
                          key={att.id}
                          href={att.url}
                          target="_blank"
                          rel="noreferrer"
                          className="block overflow-hidden rounded-xl"
                        >
                          <img
                            src={att.url}
                            alt={att.name}
                            className="max-h-56 w-full object-cover"
                          />
                        </a>
                      ) : (
                        <div key={att.id} className="rounded-xl bg-black/10 p-2 dark:bg-white/10">
                          <audio controls src={att.url} className="w-full" preload="metadata">
                            Sprachnachricht
                          </audio>
                          <p className="mt-1 truncate text-[11px] opacity-80">{att.name}</p>
                        </div>
                      ),
                    )}
                  </div>
                ) : null}
                {(() => {
                  const hasBlocks = Boolean(message.blocks && message.blocks.length > 0);
                  const hasLeadingMarkdownBlock = Boolean(
                    hasBlocks && message.blocks?.[0]?.type === 'markdown',
                  );
                  if (isUser) {
                    return message.text ? (
                      <p className="whitespace-pre-wrap">{message.text}</p>
                    ) : null;
                  }
                  const streamSafe = message.streaming
                    ? stripStreamingWidgetFences(message.text)
                    : { displayText: message.text, pendingWidget: false };
                  return (
                    <>
                      {!hasLeadingMarkdownBlock && (streamSafe.displayText || message.streaming) ? (
                        <div data-aiberto-safe-markdown className="space-y-1.5">
                          {streamSafe.displayText ? renderMarkdown(streamSafe.displayText) : null}
                          {message.streaming ? (
                            <span
                              aria-hidden
                              data-aiberto-streaming-cursor
                              className={`ml-0.5 inline-block h-3.5 w-1.5 rounded-xs bg-primary align-middle ${
                                reduceMotion ? '' : 'animate-pulse motion-reduce:animate-none'
                              }`}
                            />
                          ) : null}
                        </div>
                      ) : null}
                      {streamSafe.pendingWidget ? (
                        <p className="mt-1.5 inline-flex items-center gap-1.5 rounded-md border border-primary/40 bg-primary/10 px-2 py-1 text-[11px] font-medium text-cyan-800 dark:text-cyan-300">
                          {t('aiberto.widgets.buildingWidget')}
                        </p>
                      ) : null}
                      {hasBlocks && message.blocks ? (
                        <div className={!hasLeadingMarkdownBlock && streamSafe.displayText ? 'mt-2' : undefined}>
                          <Suspense fallback={<span role="status" className="text-xs text-muted-foreground">…</span>}>
                            <AibertoWidgetRenderer
                              blocks={message.blocks}
                              onOpenSection={onOpenSection}
                              onNavigate={onNavigate}
                              onPrompt={onSendPrompt}
                              onSelectTier={onSelectTier}
                            />
                          </Suspense>
                        </div>
                      ) : null}
                    </>
                  );
                })()}
                {message.streaming ? (
                  <p className="mt-1 text-xs opacity-70">{t('aiberto.composer.answering')}</p>
                ) : null}
                {message.citations && message.citations.length > 0 ? (
                  <div className="mt-2 flex flex-wrap gap-2" data-aiberto-citations>
                    {message.citations.map((cite) => (
                      <button
                        key={cite.sectionId}
                        type="button"
                        className="inline-flex min-h-11 items-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                        onClick={() => onOpenSection(cite.sectionId)}
                        aria-label={t('aiberto.composer.openSectionAria', {
                          sectionId: cite.sectionId,
                        })}
                      >
                        <Badge
                          variant="outline"
                          className="cursor-pointer hover:border-accent hover:bg-accent/15 hover:text-amber-800 dark:hover:text-accent"
                        >
                          {cite.number ? `§${cite.number}` : cite.sectionId}
                          {cite.title ? ` · ${cite.title}` : ''}
                        </Badge>
                      </button>
                    ))}
                  </div>
                ) : null}
              </div>
            </li>
          );
        })}
        <li aria-hidden="true" ref={bottomRef} className="list-none" />
      </ul>
    </ScrollArea>
    </div>
  );
}
