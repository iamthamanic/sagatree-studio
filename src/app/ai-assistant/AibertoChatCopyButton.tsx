/**
 * AibertoChatCopyButton — copy chat bubble text (same pattern as Library CopySimple).
 * Location: src/app/ai-assistant/AibertoChatCopyButton.tsx
 */
import { useState } from 'react';
import { Check, CopySimple } from '@phosphor-icons/react';
import { toast } from 'sonner';

export type AibertoChatCopyButtonProps = {
  readonly text: string;
  readonly label?: string;
  /** User bubbles use light-on-cyan; assistants use muted card chrome. */
  readonly tone?: 'user' | 'assistant';
};

export function AibertoChatCopyButton({
  text,
  label = 'Nachricht',
  tone = 'assistant',
}: AibertoChatCopyButtonProps) {
  const [copied, setCopied] = useState(false);
  const trimmed = text.trim();
  if (!trimmed) return null;

  const onCopy = async () => {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(trimmed);
      } else {
        const ta = document.createElement('textarea');
        ta.value = trimmed;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
      }
      setCopied(true);
      toast.success(`${label} kopiert`);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      toast.error(`${label} konnte nicht kopiert werden`);
    }
  };

  const toneClass =
    tone === 'user'
      ? 'border-white/30 bg-black/15 text-white hover:bg-black/25 hover:text-amber-200 focus-visible:ring-white/70'
      : 'border-border bg-background/80 text-muted-foreground hover:border-accent hover:text-accent focus-visible:ring-primary';

  return (
    <button
      type="button"
      className={`inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md border transition-colors focus-visible:outline-none focus-visible:ring-2 ${toneClass}`}
      onClick={() => void onCopy()}
      aria-label={`${label} kopieren`}
      title={copied ? 'Kopiert' : 'Kopieren'}
    >
      {copied ? (
        <Check size={16} weight="regular" aria-hidden />
      ) : (
        <CopySimple size={16} weight="regular" aria-hidden />
      )}
    </button>
  );
}
