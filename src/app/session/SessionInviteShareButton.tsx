/**
 * SessionInviteShareButton — Copy absolute invite URL for a session (#490).
 * Location: src/app/session/SessionInviteShareButton.tsx
 */
import { useState } from 'react';
import {
  Check,
  Link
} from '@phosphor-icons/react';
import { toast } from 'sonner';
import { Button } from '../../shared/ui/button';
import { useLocale } from '../../lib/i18n';
import { buildSessionInviteAbsoluteUrl } from '../../domains/session/contracts/session-invite';
import { sessionService } from '../../infrastructure/session/session-service';

type SessionInviteShareButtonProps = {
  sessionId: string;
  className?: string;
  label?: string;
};

async function copyText(text: string): Promise<void> {
  if (navigator.clipboard?.writeText) {
    await navigator.clipboard.writeText(text);
    return;
  }
  const textarea = document.createElement('textarea');
  textarea.value = text;
  textarea.style.position = 'fixed';
  textarea.style.opacity = '0';
  document.body.appendChild(textarea);
  textarea.select();
  document.execCommand('copy');
  document.body.removeChild(textarea);
}

export function SessionInviteShareButton({
  sessionId,
  className,
  label,
}: SessionInviteShareButtonProps) {
  const { t } = useLocale();
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const effectiveLabel = label ?? t('sagaSession.session.invite.copyButton');

  const handleCopy = async () => {
    if (!sessionId.trim()) {
      toast.error(t('sagaSession.session.invite.missingSession'));
      return;
    }
    setBusy(true);
    try {
      const invite = await sessionService.createSessionInvite(sessionId);
      const origin =
        typeof window !== 'undefined' && window.location?.origin
          ? window.location.origin
          : '';
      if (!origin) {
        throw new Error(t('sagaSession.session.invite.originUnavailable'));
      }
      const url = buildSessionInviteAbsoluteUrl(invite.token, origin);
      await copyText(url);
      setCopied(true);
      toast.success(t('sagaSession.session.invite.copiedTitle'), {
        description: t('sagaSession.session.invite.copiedDescription'),
      });
      setTimeout(() => setCopied(false), 2500);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t('sagaSession.session.invite.copyFailed'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Button
      type="button"
      variant="outline"
      className={className ?? 'min-h-11 w-full'}
      disabled={busy}
      onClick={() => void handleCopy()}
      data-session-invite-copy
    >
      {copied ? <Check className="mr-2 size-4" /> : <Link className="mr-2 size-4" />}
      {busy ? t('sagaSession.session.invite.generating') : effectiveLabel}
    </Button>
  );
}
