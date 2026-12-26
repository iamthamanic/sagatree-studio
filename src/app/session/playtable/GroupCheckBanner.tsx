/**
 * GroupCheckBanner — Player-facing banner for an active GM group check request (MP-U02 / #1361).
 * Location: src/app/session/playtable/GroupCheckBanner.tsx
 *
 * Security invariant: NEVER renders SG (`prompt.target`). Server enforces `prompt.mode` when
 * `promptId` is submitted, so the requested mode is displayed cleanly as read-only context.
 */
import * as React from 'react';
import {
  CheckCircle,
  CircleNotch,
  DiceSix,
  Flag,
} from '@phosphor-icons/react';
import type { GroupCheckPrompt, RollMode } from '../../../domains/session/contracts/shared-rolls';
import { Badge } from '../../../shared/ui/badge';
import { Button } from '../../../shared/ui/button';
import { Checkbox } from '../../../shared/ui/checkbox';
import { useLocale } from '../../../lib/i18n';

const MODE_OPTIONS: ReadonlyArray<{
  readonly value: RollMode;
  readonly labelKey:
    | 'sagaSession.playtable.dice.modeNormal'
    | 'common.liveTools.player.toggles.advantage'
    | 'common.liveTools.player.toggles.disadvantage';
}> = [
  { value: 'normal', labelKey: 'sagaSession.playtable.dice.modeNormal' },
  { value: 'advantage', labelKey: 'common.liveTools.player.toggles.advantage' },
  { value: 'disadvantage', labelKey: 'common.liveTools.player.toggles.disadvantage' },
] as const;

function findOwnResponse(
  responses: GroupCheckPrompt['responses'],
  candidates: readonly (string | null | undefined)[],
) {
  const keys = Object.keys(responses);
  for (const raw of candidates) {
    const trimmed = typeof raw === 'string' ? raw.trim() : '';
    if (!trimmed) continue;
    if (Object.prototype.hasOwnProperty.call(responses, trimmed)) {
      return responses[trimmed] ?? null;
    }
    const lower = trimmed.toLowerCase();
    const ciKey = keys.find((k) => k.toLowerCase() === lower);
    if (ciKey && Object.prototype.hasOwnProperty.call(responses, ciKey)) {
      return responses[ciKey] ?? null;
    }
  }
  return null;
}

export interface GroupCheckBannerProps {
  readonly prompt: GroupCheckPrompt;
  readonly characterPublicId?: string | null;
  readonly characterId?: string | null;
  readonly selfUserId?: string | null;
  readonly driveAvailable?: number;
  readonly canRoll: boolean;
  readonly errorDetail?: string | null;
  readonly onAnswerGroupCheck: (input: {
    readonly promptId: string;
    readonly skill: string;
    readonly mode: RollMode;
    readonly useDrive: boolean;
  }) => Promise<boolean>;
}

export function GroupCheckBanner({
  prompt,
  characterPublicId = null,
  characterId = null,
  selfUserId = null,
  driveAvailable = 0,
  canRoll,
  errorDetail = null,
  onAnswerGroupCheck,
}: GroupCheckBannerProps) {
  const { t } = useLocale();
  const [useDrive, setUseDrive] = React.useState(false);
  const [isBusy, setIsBusy] = React.useState(false);
  const [errorMessage, setErrorMessage] = React.useState<string | null>(null);
  const activePromptIdRef = React.useRef<string>(prompt.id);
  const inFlightRef = React.useRef<boolean>(false);
  const driveCheckboxId = React.useId();

  React.useEffect(() => {
    activePromptIdRef.current = prompt.id;
    inFlightRef.current = false;
    setUseDrive(false);
    setIsBusy(false);
    setErrorMessage(null);
  }, [prompt.id]);

  const existingResponse = findOwnResponse(prompt.responses, [
    characterPublicId,
    characterId,
    selfUserId,
  ]);

  const handleRoll = async () => {
    if (!canRoll || existingResponse || inFlightRef.current) return;
    const submittedPromptId = prompt.id;
    inFlightRef.current = true;
    setIsBusy(true);
    setErrorMessage(null);
    try {
      const ok = await onAnswerGroupCheck({
        promptId: submittedPromptId,
        skill: prompt.skill,
        mode: prompt.mode,
        useDrive,
      });
      if (activePromptIdRef.current !== submittedPromptId) return;
      if (!ok) {
        setErrorMessage(errorDetail || t('sagaSession.playtable.groupCheck.sendError'));
      } else {
        setUseDrive(false);
      }
    } catch (err) {
      if (activePromptIdRef.current !== submittedPromptId) return;
      setErrorMessage(
        err instanceof Error ? err.message : t('sagaSession.playtable.groupCheck.sendError'),
      );
    } finally {
      if (activePromptIdRef.current === submittedPromptId) {
        inFlightRef.current = false;
        setIsBusy(false);
      }
    }
  };

  return (
    <section
      aria-label={t('sagaSession.playtable.groupCheck.activeAria')}
      data-group-check-banner="v1"
      data-group-check-prompt-id={prompt.id}
      className="w-full min-w-0 space-y-2.5 rounded-xl border border-primary/50 bg-primary/10 p-3 text-foreground"
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0 space-y-0.5">
          <div className="flex items-center gap-1.5">
            <Flag className="h-4 w-4 shrink-0 text-primary" weight="regular" aria-hidden="true" />
            <p className="text-sm font-semibold text-foreground">
              {t('sagaSession.playtable.groupCheck.requested', { skill: prompt.skillLabel })}
            </p>
          </div>
          {prompt.note ? (
            <p className="text-xs text-muted-foreground">{prompt.note}</p>
          ) : null}
        </div>
        <Badge variant="outline" className="shrink-0 text-xs tabular-nums">
          {t('sagaSession.playtable.groupCheck.rolledCount', {
            count: Object.keys(prompt.responses).length,
          })}
        </Badge>
      </div>

      {/* Mode context: neutral badges so "Probe würfeln" remains the single Cyan primary CTA */}
      <div
        className="flex flex-wrap items-center gap-1.5"
        role="group"
        aria-label={t('sagaSession.playtable.groupCheck.modeAria')}
        data-group-check-modes="v1"
      >
        {MODE_OPTIONS.map((opt) => {
          const isSelected = prompt.mode === opt.value;
          const label = t(opt.labelKey);
          return (
            <Badge
              key={opt.value}
              variant={isSelected ? 'secondary' : 'outline'}
              className="px-2.5 py-1 text-xs"
              data-group-check-mode={opt.value}
              data-active={isSelected ? 'true' : 'false'}
            >
              {isSelected
                ? t('sagaSession.playtable.groupCheck.activeMode', { mode: label })
                : label}
            </Badge>
          );
        })}
        <span className="text-xs text-muted-foreground">
          {t('sagaSession.playtable.groupCheck.setByGm')}
        </span>
      </div>

      {existingResponse ? (
        <div
          className="flex items-center gap-2 rounded-lg border border-primary/40 bg-background px-3 py-2 text-xs font-medium text-foreground"
          data-group-check-answered="true"
          role="status"
        >
          <CheckCircle className="h-4 w-4 shrink-0 text-primary" weight="regular" aria-hidden="true" />
          <span className="tabular-nums">
            {t('sagaSession.playtable.groupCheck.rolledResult', { total: existingResponse.total })}
          </span>
        </div>
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <label
            htmlFor={driveCheckboxId}
            className="flex min-h-11 cursor-pointer items-center gap-2 text-xs text-foreground"
          >
            <Checkbox
              id={driveCheckboxId}
              checked={useDrive}
              disabled={!canRoll || driveAvailable < 1 || isBusy}
              onCheckedChange={(checked) => setUseDrive(checked === true)}
              data-group-check-drive="true"
            />
            <span>
              {t('sagaSession.playtable.groupCheck.driveReroll', { count: driveAvailable })}
            </span>
          </label>
          <Button
            type="button"
            className="min-h-11 shrink-0 gap-1.5 px-4 text-xs"
            disabled={!canRoll || isBusy}
            aria-busy={isBusy || undefined}
            data-group-check-roll="true"
            onClick={() => {
              void handleRoll();
            }}
          >
            {isBusy ? (
              <CircleNotch className="h-4 w-4 shrink-0 animate-spin" weight="regular" aria-hidden="true" />
            ) : (
              <DiceSix className="h-4 w-4 shrink-0" weight="regular" aria-hidden="true" />
            )}
            <span>
              {isBusy
                ? t('sagaSession.playtable.dice.rolling')
                : t('sagaSession.playtable.groupCheck.rollCta')}
            </span>
          </Button>
        </div>
      )}

      {errorMessage ? (
        <p role="alert" className="text-xs font-medium text-destructive">
          {errorMessage}
        </p>
      ) : null}
    </section>
  );
}
