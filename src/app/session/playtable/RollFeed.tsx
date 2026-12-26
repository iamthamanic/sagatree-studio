/**
 * RollFeed — Live session roll feed rendered from `gameplay.shared.rollFeed` (MP-U02 / #1361).
 * Location: src/app/session/playtable/RollFeed.tsx
 *
 * Security invariants:
 * - For non-GM roles (`player` / `spectator`), secret entries render strictly as generic
 *   `secret-hint` text with ZERO leaked formula, skill, target, natural, or total.
 * - Secret GM checks never render the inline `"Schaden"` button (prevents leaking correlation ID).
 * - While a group check prompt is active (`activeGroupCheckId`), non-GMs never see SG (`target`)
 *   even on already-resolved responses to that prompt.
 */
import * as React from 'react';
import {
  CheckCircle,
  CircleNotch,
  DiceSix,
  Eye,
  Flag,
  Flame,
  Lightning,
  Skull,
  Sparkle,
  Sword,
  Warning,
} from '@phosphor-icons/react';
import type { RulesetProbeGrade } from '../../../domains/rules/kernel';
import type { RollMode, SharedRollFeedEntry } from '../../../domains/session/contracts/shared-rolls';
import { Badge } from '../../../shared/ui/badge';
import { Button } from '../../../shared/ui/button';
import { useLocale } from '../../../lib/i18n';

export type RollFeedViewerRole = 'gm' | 'player' | 'spectator';

export interface RollFeedProps {
  readonly entries: readonly SharedRollFeedEntry[];
  readonly role: RollFeedViewerRole;
  readonly activeGroupCheckId?: string | null;
  readonly disabled?: boolean;
  readonly onFollowUpDamage?: (rollId: string, formula: string) => Promise<boolean>;
  readonly emptyLabel?: string;
  readonly title?: string;
  readonly maxHeightClassName?: string;
}

function gradeLabelKey(grade: RulesetProbeGrade) {
  if (grade === 'crit-success') return 'sagaSession.playtable.rollFeed.gradeCritSuccess' as const;
  if (grade === 'success') return 'sagaSession.playtable.rollFeed.gradeSuccess' as const;
  if (grade === 'failure') return 'sagaSession.playtable.rollFeed.gradeFailure' as const;
  return 'sagaSession.playtable.rollFeed.gradeCritFailure' as const;
}

function modeLabelKey(mode: RollMode) {
  if (mode === 'advantage') return 'common.liveTools.player.toggles.advantage' as const;
  if (mode === 'disadvantage') return 'common.liveTools.player.toggles.disadvantage' as const;
  return 'sagaSession.playtable.dice.modeNormal' as const;
}

function formatTime(iso: string, locale: string): string | null {
  if (!iso) return null;
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;
  const intlLocale = locale === 'en' ? 'en-US' : 'de-DE';
  return date.toLocaleTimeString(intlLocale, { hour: '2-digit', minute: '2-digit', second: '2-digit' });
}

export function RollFeed({
  entries,
  role,
  activeGroupCheckId = null,
  disabled = false,
  onFollowUpDamage,
  emptyLabel,
  title,
  maxHeightClassName = 'max-h-72',
}: RollFeedProps) {
  const { locale, t } = useLocale();
  const effectiveEmptyLabel = emptyLabel ?? t('sagaSession.playtable.rollFeed.empty');
  const effectiveTitle = title ?? t('sagaSession.playtable.rollFeed.title');
  const [busyRollId, setBusyRollId] = React.useState<string | null>(null);
  const [damageError, setDamageError] = React.useState<string | null>(null);
  const inFlightRef = React.useRef<boolean>(false);
  const headingId = React.useId();

  const newestFirst = React.useMemo(
    () =>
      [...entries].sort((a, b) => {
        if (b.revision !== a.revision) return b.revision - a.revision;
        return 0;
      }),
    [entries],
  );

  const handleDamage = async (rollId: string) => {
    if (!onFollowUpDamage || disabled || inFlightRef.current) return;
    inFlightRef.current = true;
    setBusyRollId(rollId);
    setDamageError(null);
    try {
      const ok = await onFollowUpDamage(rollId, '1d6');
      if (!ok) {
        setDamageError(t('sagaSession.playtable.rollFeed.damageError'));
      }
    } catch (err) {
      setDamageError(
        err instanceof Error ? err.message : t('sagaSession.playtable.rollFeed.damageError'),
      );
    } finally {
      inFlightRef.current = false;
      setBusyRollId(null);
    }
  };

  return (
    <section
      aria-labelledby={headingId}
      data-roll-feed="v1"
      data-roll-feed-role={role}
      className="w-full min-w-0 space-y-2 rounded-xl border border-border bg-card p-3 text-card-foreground"
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-1.5">
          <DiceSix className="h-4 w-4 shrink-0 text-primary" weight="regular" aria-hidden="true" />
          <h3 id={headingId} className="truncate text-sm font-semibold text-foreground">
            {effectiveTitle}
          </h3>
        </div>
        <Badge variant="outline" className="text-xs tabular-nums">
          {newestFirst.length}
        </Badge>
      </div>

      {damageError ? (
        <p role="alert" className="text-xs font-medium text-destructive">
          {damageError}
        </p>
      ) : null}

      {newestFirst.length === 0 ? (
        <p
          className="rounded-lg border border-dashed border-border bg-muted/30 p-3 text-xs text-muted-foreground"
          data-roll-feed-empty="true"
        >
          {effectiveEmptyLabel}
        </p>
      ) : (
        <ul
          className={`space-y-2 overflow-y-auto pr-0.5 ${maxHeightClassName}`}
          role="log"
          aria-live="polite"
          aria-labelledby={headingId}
        >
          {newestFirst.map((entry) => {
            const isRedactedSecret =
              entry.redacted || (entry.isSecret && role !== 'gm') || entry.kind === 'secret-hint';
            const timeLabel = formatTime(entry.createdAt, locale);

            if (isRedactedSecret) {
              return (
                <li
                  key={entry.id}
                  data-roll-feed-entry={entry.id}
                  data-roll-feed-kind="secret-hint"
                  data-secret-roll-hint="true"
                  data-roll-crit="none"
                  className="flex items-center justify-between gap-2 rounded-lg border border-border bg-muted/40 px-3 py-2 text-xs text-muted-foreground"
                >
                  <span className="flex min-w-0 items-center gap-2">
                    <Eye className="h-4 w-4 shrink-0 text-muted-foreground" weight="regular" aria-hidden="true" />
                    <span className="truncate font-medium">
                      {t('sagaSession.playtable.rollFeed.secretHint')}
                    </span>
                  </span>
                  {timeLabel ? (
                    <time
                      dateTime={entry.createdAt}
                      className="shrink-0 font-mono text-xs tabular-nums"
                    >
                      {timeLabel}
                    </time>
                  ) : null}
                </li>
              );
            }

            const isNat20 = entry.critKind === 'nat20';
            const isNat1 = entry.critKind === 'nat1';
            const isGmSecretVisible = role === 'gm' && entry.isSecret && !entry.redacted;
            const isPrompt = entry.kind === 'group-check-prompt';
            const isDamage = entry.kind === 'damage';
            const hideTargetForActiveGroupCheck =
              role !== 'gm' &&
              activeGroupCheckId !== null &&
              entry.promptId !== null &&
              entry.promptId === activeGroupCheckId;
            const showTarget = entry.target !== null && !hideTargetForActiveGroupCheck;

            const containerClass = isNat20
              ? 'border-accent bg-accent/10'
              : isNat1
                ? 'border-destructive bg-destructive/10'
                : isPrompt
                  ? 'border-primary/50 bg-primary/10'
                  : 'border-border bg-background';

            const actorLabel =
              entry.characterName ||
              (entry.isSecret || isPrompt
                ? t('sagaSession.playtable.rollFeed.actorGm')
                : t('sagaSession.playtable.rollFeed.actorTable'));
            const headingText = isPrompt
              ? t('sagaSession.playtable.rollFeed.groupCheckHeading', {
                  skill: entry.skillLabel || entry.skill || t('sagaSession.playtable.rollFeed.checkFallback'),
                })
              : entry.kind === 'check'
                ? `${entry.skillLabel || entry.skill || t('sagaSession.playtable.rollFeed.checkFallback')}`
                : isDamage
                  ? `${entry.label || t('sagaSession.playtable.dice.damage')} (${entry.formula || '—'})`
                  : `${entry.label || entry.formula || t('sagaSession.playtable.rollFeed.rollFallback')}`;

            return (
              <li
                key={entry.id}
                data-roll-feed-entry={entry.id}
                data-roll-feed-kind={entry.kind}
                data-roll-crit={entry.critKind ?? 'none'}
                data-roll-secret-gm={isGmSecretVisible ? 'true' : undefined}
                className={`space-y-1.5 rounded-lg border px-3 py-2 text-xs transition-colors ${containerClass}`}
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {isPrompt ? (
                        <Flag className="h-4 w-4 shrink-0 text-primary" weight="regular" aria-hidden="true" />
                      ) : isNat20 ? (
                        <Sparkle className="h-4 w-4 shrink-0 text-foreground dark:text-accent" weight="fill" aria-hidden="true" />
                      ) : isNat1 ? (
                        <Skull className="h-4 w-4 shrink-0 text-destructive" weight="regular" aria-hidden="true" />
                      ) : isDamage ? (
                        <Sword className="h-4 w-4 shrink-0 text-foreground" weight="regular" aria-hidden="true" />
                      ) : (
                        <DiceSix className="h-4 w-4 shrink-0 text-primary" weight="regular" aria-hidden="true" />
                      )}
                      <span className="font-semibold text-foreground">{actorLabel}</span>
                      <span className="text-muted-foreground">·</span>
                      <span className="truncate font-medium text-foreground">{headingText}</span>
                    </div>
                  </div>

                  {!isPrompt && entry.total !== null ? (
                    <span
                      className={`shrink-0 font-mono text-base font-bold tabular-nums ${
                        isNat20
                          ? 'text-foreground dark:text-accent'
                          : isNat1
                            ? 'text-destructive'
                            : 'text-foreground'
                      }`}
                      data-roll-total={String(entry.total)}
                    >
                      {entry.total}
                    </span>
                  ) : null}
                </div>

                {/* Badges row */}
                <div className="flex flex-wrap items-center gap-1.5">
                  {isGmSecretVisible ? (
                    <Badge variant="outline" className="gap-1 border-primary/50 text-xs text-foreground">
                      <Eye className="h-3 w-3" weight="regular" aria-hidden="true" />
                      {t('sagaSession.playtable.rollFeed.secretGmBadge')}
                    </Badge>
                  ) : null}
                  {isNat20 ? (
                    <Badge variant="accent" className="gap-1 font-bold">
                      <Flame className="h-3 w-3" weight="fill" aria-hidden="true" />
                      Nat 20
                    </Badge>
                  ) : null}
                  {isNat1 ? (
                    <Badge variant="destructive" className="gap-1 font-bold">
                      <Warning className="h-3 w-3" weight="regular" aria-hidden="true" />
                      Nat 1
                    </Badge>
                  ) : null}
                  {entry.grade ? (
                    <Badge
                      variant={
                        entry.grade === 'crit-success' || entry.grade === 'success'
                          ? 'default'
                          : 'outline'
                      }
                      className="gap-1 text-xs"
                    >
                      {entry.grade === 'crit-success' || entry.grade === 'success' ? (
                        <CheckCircle className="h-3 w-3" weight="regular" aria-hidden="true" />
                      ) : null}
                      {t(gradeLabelKey(entry.grade))}
                    </Badge>
                  ) : null}
                  {entry.mode && entry.mode !== 'normal' ? (
                    <Badge variant="secondary" className="text-xs">
                      {t(modeLabelKey(entry.mode))}
                    </Badge>
                  ) : null}
                  {entry.driveSpent > 0 ? (
                    <Badge variant="outline" className="gap-1 text-xs">
                      <Lightning className="h-3 w-3" weight="fill" aria-hidden="true" />
                      Drive
                    </Badge>
                  ) : null}
                  {isDamage ? (
                    <Badge variant="outline" className="text-xs">
                      {t('sagaSession.playtable.dice.damage')}
                    </Badge>
                  ) : null}
                </div>

                {/* Details line */}
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
                  <span className="font-mono tabular-nums">
                    {isPrompt ? (
                      <>
                        {entry.mode
                          ? t(modeLabelKey(entry.mode))
                          : t('sagaSession.playtable.dice.modeNormal')}
                        {role === 'gm' && entry.target !== null
                          ? ` · ${t('sagaSession.playtable.gmGroupCheck.dcValue', { target: entry.target })}`
                          : ''}
                        {entry.note ? ` · ${entry.note}` : ''}
                      </>
                    ) : (
                      <>
                        {entry.formula ? `${entry.formula} ` : ''}
                        {entry.naturals.length > 0 ? `[${entry.naturals.join(', ')}]` : ''}
                        {entry.flatBonus !== null && entry.flatBonus !== 0
                          ? ` ${entry.flatBonus > 0 ? '+' : ''}${entry.flatBonus}`
                          : ''}
                        {showTarget
                          ? ` · ${t('sagaSession.playtable.gmGroupCheck.dcValue', { target: entry.target })}`
                          : ''}
                      </>
                    )}
                  </span>
                  <div className="flex items-center gap-2">
                    {timeLabel ? (
                      <time dateTime={entry.createdAt} className="font-mono text-xs tabular-nums">
                        {timeLabel}
                      </time>
                    ) : null}
                    {onFollowUpDamage &&
                    entry.kind === 'check' &&
                    !entry.isSecret &&
                    role !== 'spectator' ? (
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        className="min-h-11 gap-1 px-2 text-xs"
                        disabled={disabled || busyRollId !== null}
                        aria-busy={busyRollId === entry.id || undefined}
                        data-feed-followup-damage={entry.id}
                        onClick={() => {
                          void handleDamage(entry.id);
                        }}
                      >
                        {busyRollId === entry.id ? (
                          <CircleNotch className="h-4 w-4 animate-spin" weight="regular" aria-hidden="true" />
                        ) : (
                          <Sword className="h-4 w-4" weight="regular" aria-hidden="true" />
                        )}
                        <span>{t('sagaSession.playtable.dice.damage')}</span>
                      </Button>
                    ) : null}
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
