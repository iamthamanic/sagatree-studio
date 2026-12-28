/**
 * AvatarAnimationPreviewControls — Idle/Walk/Combat/Emote preview switcher (#8).
 * Location: src/app/character/avatar/AvatarAnimationPreviewControls.tsx
 *
 * Only supported actions are activatable; unsupported show a DE explanation.
 * Respects prefers-reduced-motion (no autoplay escalation).
 */

import { useEffect, useState } from 'react';
import {
  AVATAR_ANIMATION_ACTIONS,
  animationActionLabelDe,
  type AvatarAnimationActionId,
  type AvatarAnimationSupportResult,
} from '../../../domains/character/avatar';
import { useLocale } from '../../../lib/i18n';

interface AvatarAnimationPreviewControlsProps {
  support: AvatarAnimationSupportResult | null;
  activeAction: AvatarAnimationActionId | null;
  message?: string;
  onSelect: (actionId: AvatarAnimationActionId) => void;
  disabled?: boolean;
}

export function AvatarAnimationPreviewControls({
  support,
  activeAction,
  message,
  onSelect,
  disabled,
}: AvatarAnimationPreviewControlsProps) {
  const { t } = useLocale();
  const [reducedMotion, setReducedMotion] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const sync = () => setReducedMotion(mq.matches);
    sync();
    mq.addEventListener('change', sync);
    return () => mq.removeEventListener('change', sync);
  }, []);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (disabled || !support || event.defaultPrevented) return;
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      const target = event.target;
      if (target instanceof HTMLElement) {
        const tag = target.tagName;
        if (
          tag === 'INPUT' ||
          tag === 'TEXTAREA' ||
          tag === 'SELECT' ||
          target.isContentEditable ||
          target.closest('[role="application"]') !== null
        ) {
          return;
        }
      }
      const map: Record<string, AvatarAnimationActionId> = {
        '1': 'idle',
        '2': 'walk',
        '3': 'combat',
        '4': 'emote',
      };
      const action = map[event.key];
      if (!action) return;
      if (!support.supported.includes(action)) return;
      onSelect(action);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [disabled, onSelect, support]);

  if (!support) {
    return (
      <div
        className="rounded-md border border-border bg-muted/20 px-3 py-2 text-xs text-muted-foreground"
        data-avatar-animation-status="waiting"
        role="status"
      >
        {t('editors.character.avatar.anim.waiting')}
      </div>
    );
  }

  return (
    <div
      className="space-y-2 rounded-md border border-border bg-muted/20 px-3 py-2 text-xs"
      data-avatar-animation-status="ready"
      data-avatar-animation-reduced-motion={reducedMotion ? 'true' : 'false'}
      role="group"
      aria-label={t('editors.character.avatar.anim.groupAria')}
    >
      <p className="font-medium">Animation</p>
      <div className="flex flex-wrap gap-1.5">
        {AVATAR_ANIMATION_ACTIONS.map((actionId) => {
          const supported = support.supported.includes(actionId);
          const reason = support.unsupportedReasons[actionId];
          const isActive = activeAction === actionId;
          return (
            <button
              key={actionId}
              type="button"
              className={`min-h-11 rounded border px-3 py-1.5 font-medium transition-colors ${
                isActive
                  ? 'border-primary bg-primary text-primary-foreground'
                  : supported
                    ? 'border-border bg-background hover:border-accent'
                    : 'cursor-not-allowed border-border/60 bg-muted/40 text-muted-foreground opacity-70'
              }`}
              data-avatar-animation-action={actionId}
              data-avatar-animation-supported={supported ? 'true' : 'false'}
              aria-pressed={isActive}
              aria-disabled={!supported || disabled}
              title={supported ? animationActionLabelDe(actionId) : reason}
              disabled={disabled || !supported}
              onClick={() => {
                if (!supported || disabled) return;
                onSelect(actionId);
              }}
            >
              {animationActionLabelDe(actionId)}
            </button>
          );
        })}
      </div>
      {message ? (
        <p className="text-muted-foreground" data-avatar-animation-message>
          {(() => {
            const msgMap: Readonly<Record<string, string>> = {
              'AnimationRuntime bereit.': t('editors.character.avatar.anim.ready'),
              'Animation pausiert — LiveAct steuert den Charakter.': t('editors.character.avatar.anim.pausedLiveAct'),
              'Animation pausiert, solange LiveAct läuft.': t('editors.character.avatar.anim.pausedRunning'),
              'Aktion nicht unterstützt.': t('editors.character.avatar.anim.unsupported'),
              'Clip fehlt im Katalog.': t('editors.character.avatar.anim.clipMissing'),
              'Animation gestoppt.': t('editors.character.avatar.anim.stopped'),
            };
            return Object.prototype.hasOwnProperty.call(msgMap, message) ? msgMap[message] : message;
          })()}
        </p>
      ) : null}
      {reducedMotion ? (
        <p className="text-[10px] text-muted-foreground">
          {t('editors.character.avatar.anim.reducedMotion')}
        </p>
      ) : null}
      <p className="text-[10px] text-muted-foreground">
        {t('editors.character.avatar.anim.keysHint', { version: support.contractVersion })}
      </p>
    </div>
  );
}
