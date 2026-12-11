/**
 * AibertoOpenUiMessage — Open Intelligent UI or safe markdown in Aiberto chat.
 * Location: src/app/ai-assistant/AibertoOpenUiMessage.tsx
 *
 * OpenUI is lazy-loaded only when the answer looks like openui-lang, so a dual-React
 * / CSS leak from @openuidev cannot blank the whole app on boot.
 */
import { lazy, Suspense } from 'react';
import { looksLikeOpenUiLang } from './openui/looks-like-openui';
import { renderSafeChatMarkdown } from './safe-chat-markdown';

const AibertoOpenUiRenderer = lazy(() => import('./openui/AibertoOpenUiRenderer'));

export type AibertoOpenUiMessageProps = {
  readonly text: string;
  readonly streaming?: boolean;
};

export function AibertoOpenUiMessage({ text, streaming = false }: AibertoOpenUiMessageProps) {
  const content = text || (streaming ? '' : '');
  if (!content.trim()) {
    return (
      <p className="text-xs text-muted-foreground" role="status">
        …
      </p>
    );
  }

  if (!looksLikeOpenUiLang(content)) {
    return (
      <div data-aiberto-safe-markdown>
        {renderSafeChatMarkdown(content || (streaming ? '…' : ''))}
      </div>
    );
  }

  return (
    <Suspense
      fallback={
        <div data-aiberto-safe-markdown>
          {renderSafeChatMarkdown(content)}
        </div>
      }
    >
      <AibertoOpenUiRenderer text={content} streaming={streaming} />
    </Suspense>
  );
}
