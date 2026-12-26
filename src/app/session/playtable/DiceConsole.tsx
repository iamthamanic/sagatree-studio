/**
 * DiceConsole — Authoritative host-side dice quickbar (d4–d100), custom formula,
 * Normal/Vorteil/Nachteil toggle, optional GM secret toggle & damage follow-up (MP-U02 / #1361).
 * Location: src/app/session/playtable/DiceConsole.tsx
 *
 * ZERO client-side RNG: every click dispatches a server command via `onRollFormula`.
 * Uses container-safe wrapping so narrow tablet/desktop rails never overflow horizontally.
 */
import * as React from 'react';
import {
  CircleNotch,
  DiceSix,
  Eye,
  Sword,
} from '@phosphor-icons/react';
import { MAX_DICE_FORMULA_LENGTH, parseDiceFormula } from '../../../domains/rules/kernel';
import type { RollMode } from '../../../domains/session/contracts/shared-rolls';
import { Badge } from '../../../shared/ui/badge';
import { Button } from '../../../shared/ui/button';
import { Input } from '../../../shared/ui/input';
import { Label } from '../../../shared/ui/label';
import { useLocale } from '../../../lib/i18n';

const QUICK_DICE = [
  { key: 'd4', formula: '1d4', labelKey: 'sagaSession.playtable.dice.d4', supportsAdvDis: false },
  { key: 'd6', formula: '1d6', labelKey: 'sagaSession.playtable.dice.d6', supportsAdvDis: false },
  { key: 'd8', formula: '1d8', labelKey: 'sagaSession.playtable.dice.d8', supportsAdvDis: false },
  { key: 'd10', formula: '1d10', labelKey: 'sagaSession.playtable.dice.d10', supportsAdvDis: false },
  { key: 'd12', formula: '1d12', labelKey: 'sagaSession.playtable.dice.d12', supportsAdvDis: false },
  { key: 'd20', formula: '1d20', labelKey: 'sagaSession.playtable.dice.d20', supportsAdvDis: true },
  { key: 'd100', formula: '1d100', labelKey: 'sagaSession.playtable.dice.d100', supportsAdvDis: false },
] as const;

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

export interface DiceConsoleRollInput {
  readonly formula: string;
  readonly mode: RollMode;
  readonly gmOnly?: boolean;
  readonly label?: string;
  readonly followUpToRollId?: string | null;
}

export interface DiceConsoleProps {
  readonly disabled?: boolean;
  readonly allowSecretToggle?: boolean;
  readonly defaultGmOnly?: boolean;
  readonly gmOnlyOverride?: boolean;
  readonly onGmOnlyChange?: (gmOnly: boolean) => void;
  readonly lastCheckRollId?: string | null;
  readonly lastCheckLabel?: string | null;
  readonly errorDetail?: string | null;
  readonly onRollFormula: (input: DiceConsoleRollInput) => Promise<boolean>;
  readonly title?: string;
  readonly compact?: boolean;
}

function validateFormulaClient(
  raw: string,
  mode: RollMode,
  t: ReturnType<typeof useLocale>['t'],
):
  | { readonly ok: true; readonly formula: string; readonly supportsAdvDis: boolean }
  | { readonly ok: false; readonly message: string } {
  const trimmed = raw.trim();
  if (!trimmed) {
    return { ok: false, message: t('sagaSession.playtable.dice.errorEmpty') };
  }
  if (trimmed.length > MAX_DICE_FORMULA_LENGTH) {
    return {
      ok: false,
      message: t('sagaSession.playtable.dice.errorTooLong', { max: MAX_DICE_FORMULA_LENGTH }),
    };
  }
  try {
    const parsed = parseDiceFormula(trimmed);
    const supportsAdvDis =
      parsed.sides === 20 &&
      parsed.count === 1 &&
      parsed.keepHighest === undefined &&
      parsed.keepLowest === undefined;
    if (mode !== 'normal' && !supportsAdvDis) {
      return {
        ok: false,
        message: t('sagaSession.playtable.dice.errorAdvDisOnly'),
      };
    }
    return { ok: true, formula: trimmed, supportsAdvDis };
  } catch (err) {
    return {
      ok: false,
      message: err instanceof Error ? err.message : t('sagaSession.playtable.dice.errorInvalid'),
    };
  }
}

export function DiceConsole({
  disabled = false,
  allowSecretToggle = false,
  defaultGmOnly = false,
  gmOnlyOverride,
  onGmOnlyChange,
  lastCheckRollId = null,
  lastCheckLabel = null,
  errorDetail = null,
  onRollFormula,
  title,
  compact = false,
}: DiceConsoleProps) {
  const { t } = useLocale();
  const effectiveTitle = title ?? t('sagaSession.playtable.dice.title');
  const [mode, setMode] = React.useState<RollMode>('normal');
  const [formula, setFormula] = React.useState<string>('1d20');
  const [damageFormula, setDamageFormula] = React.useState<string>('1d6');
  const [internalGmOnly, setInternalGmOnly] = React.useState<boolean>(defaultGmOnly);
  const [isBusy, setIsBusy] = React.useState<boolean>(false);
  const [busyAction, setBusyAction] = React.useState<string | null>(null);
  const [feedback, setFeedback] = React.useState<string | null>(null);
  const [feedbackIsError, setFeedbackIsError] = React.useState<boolean>(false);
  const [formulaInvalid, setFormulaInvalid] = React.useState<boolean>(false);
  const [damageInvalid, setDamageInvalid] = React.useState<boolean>(false);
  const inFlightRef = React.useRef<boolean>(false);

  const formulaInputId = React.useId();
  const damageInputId = React.useId();

  const effectiveGmOnly = allowSecretToggle
    ? (gmOnlyOverride ?? internalGmOnly)
    : false;

  const setGmOnly = (next: boolean) => {
    if (!allowSecretToggle) return;
    if (gmOnlyOverride === undefined) {
      setInternalGmOnly(next);
    }
    onGmOnlyChange?.(next);
  };

  const executeRoll = async (
    actionKey: string,
    input: DiceConsoleRollInput,
    successText: string,
    isDamage = false,
  ) => {
    if (inFlightRef.current || disabled) return;
    const check = validateFormulaClient(input.formula, input.mode, t);
    if (check.ok === false) {
      setFeedbackIsError(true);
      setFeedback(check.message);
      if (isDamage) setDamageInvalid(true);
      else setFormulaInvalid(true);
      return;
    }
    inFlightRef.current = true;
    setIsBusy(true);
    setBusyAction(actionKey);
    setFeedback(null);
    setFeedbackIsError(false);
    setFormulaInvalid(false);
    setDamageInvalid(false);
    try {
      const ok = await onRollFormula({
        formula: check.formula,
        mode: input.mode,
        ...(allowSecretToggle && input.gmOnly ? { gmOnly: true } : {}),
        ...(input.label ? { label: input.label } : {}),
        ...(input.followUpToRollId ? { followUpToRollId: input.followUpToRollId } : {}),
      });
      if (ok) {
        setFeedbackIsError(false);
        setFeedback(successText);
      } else {
        setFeedbackIsError(true);
        setFeedback(errorDetail || t('sagaSession.playtable.dice.rollFailed'));
      }
    } catch (err) {
      setFeedbackIsError(true);
      setFeedback(
        err instanceof Error ? err.message : t('sagaSession.playtable.dice.rollFailedConnection'),
      );
    } finally {
      inFlightRef.current = false;
      setIsBusy(false);
      setBusyAction(null);
    }
  };

  const controlsDisabled = disabled || isBusy;

  return (
    <section
      aria-label={effectiveTitle}
      data-dice-console="v1"
      className={
        compact
          ? 'w-full min-w-0 space-y-2 rounded-lg border border-border bg-card p-2.5 text-card-foreground'
          : 'w-full min-w-0 space-y-3 rounded-xl border border-border bg-card p-3 text-card-foreground'
      }
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-1.5">
          <DiceSix className="h-4 w-4 shrink-0 text-primary" weight="regular" aria-hidden="true" />
          <h3 className="truncate text-sm font-semibold text-foreground">{effectiveTitle}</h3>
        </div>
        {allowSecretToggle ? (
          <Button
            type="button"
            size="sm"
            variant={effectiveGmOnly ? 'default' : 'outline'}
            className="min-h-11 shrink-0 gap-1.5 px-3 text-xs"
            aria-pressed={effectiveGmOnly}
            disabled={controlsDisabled}
            data-gm-secret-roll-toggle="true"
            onClick={() => setGmOnly(!effectiveGmOnly)}
          >
            <Eye className="h-4 w-4 shrink-0" weight="regular" aria-hidden="true" />
            <span>
              {effectiveGmOnly
                ? t('sagaSession.playtable.dice.secretActive')
                : t('sagaSession.playtable.dice.secret')}
            </span>
          </Button>
        ) : (
          <Badge variant="outline" className="text-xs">
            Host-RNG
          </Badge>
        )}
      </div>

      {/* Mode toggle: wraps cleanly in narrow rails without clipping German labels */}
      <div
        className="flex flex-wrap gap-1"
        role="group"
        aria-label={t('sagaSession.playtable.dice.modeAria')}
        data-dice-console-modes="v1"
      >
        {MODE_OPTIONS.map((opt) => (
          <Button
            key={opt.value}
            type="button"
            size="sm"
            variant={mode === opt.value ? 'default' : 'outline'}
            className="min-h-11 flex-1 basis-[5.25rem] px-2 text-xs"
            aria-pressed={mode === opt.value}
            disabled={controlsDisabled}
            data-dice-mode={opt.value}
            onClick={() => {
              setMode(opt.value);
              setFormulaInvalid(false);
            }}
          >
            {t(opt.labelKey)}
          </Button>
        ))}
      </div>

      {mode !== 'normal' ? (
        <p className="text-xs text-muted-foreground" data-dice-mode-hint="true">
          {t('sagaSession.playtable.dice.modeHint')}
        </p>
      ) : null}

      {/* Quickbar d4–d100: container-aware auto-fit grid */}
      <div
        className="grid grid-cols-[repeat(auto-fit,minmax(2.75rem,1fr))] gap-1.5"
        role="group"
        aria-label={t('sagaSession.playtable.dice.quickbarAria')}
        data-dice-quickbar="v1"
      >
        {QUICK_DICE.map((die) => {
          const dieLabel = t(die.labelKey);
          const appliedMode: RollMode = die.supportsAdvDis ? mode : 'normal';
          const isThisBusy = busyAction === die.key;
          return (
            <Button
              key={die.key}
              type="button"
              size="sm"
              variant="outline"
              className="min-h-11 min-w-11 px-1 text-xs font-semibold tabular-nums"
              disabled={controlsDisabled}
              aria-busy={isThisBusy || undefined}
              data-quick-die={die.key}
              aria-label={t('sagaSession.playtable.dice.rollDieAria', { die: dieLabel })}
              onClick={() => {
                void executeRoll(
                  die.key,
                  {
                    formula: die.formula,
                    mode: appliedMode,
                    gmOnly: effectiveGmOnly,
                    label: effectiveGmOnly ? undefined : dieLabel,
                  },
                  effectiveGmOnly
                    ? t('sagaSession.playtable.dice.secretDieSent', { die: dieLabel })
                    : t('sagaSession.playtable.dice.dieRolled', { die: dieLabel }),
                );
              }}
            >
              {isThisBusy ? (
                <CircleNotch className="h-4 w-4 animate-spin" weight="regular" aria-hidden="true" />
              ) : (
                dieLabel
              )}
            </Button>
          );
        })}
      </div>

      {/* Custom formula input */}
      <form
        className="flex flex-wrap items-end gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          void executeRoll(
            'formula',
            {
              formula,
              mode,
              gmOnly: effectiveGmOnly,
            },
            effectiveGmOnly
              ? t('sagaSession.playtable.dice.secretFormulaSent')
              : t('sagaSession.playtable.dice.formulaRolled', { formula: formula.trim() }),
          );
        }}
      >
        <div className="min-w-[7rem] flex-1 space-y-1">
          <Label htmlFor={formulaInputId} className="text-xs text-muted-foreground">
            {t('sagaSession.playtable.dice.customFormulaLabel')}
          </Label>
          <Input
            id={formulaInputId}
            maxLength={MAX_DICE_FORMULA_LENGTH}
            className="min-h-11 w-full min-w-0 font-mono text-xs"
            value={formula}
            disabled={controlsDisabled}
            aria-invalid={formulaInvalid || undefined}
            placeholder={t('sagaSession.playtable.dice.formulaPlaceholder')}
            data-dice-formula-input="true"
            onChange={(event) => {
              setFormula(event.target.value);
              if (formulaInvalid) setFormulaInvalid(false);
            }}
          />
        </div>
        <Button
          type="submit"
          className="min-h-11 shrink-0 gap-1.5 px-4 text-xs"
          disabled={controlsDisabled || formula.trim().length === 0}
          aria-busy={busyAction === 'formula' || undefined}
          data-dice-formula-submit="true"
        >
          {busyAction === 'formula' ? (
            <CircleNotch className="h-4 w-4 shrink-0 animate-spin" weight="regular" aria-hidden="true" />
          ) : (
            <DiceSix className="h-4 w-4 shrink-0" weight="regular" aria-hidden="true" />
          )}
          <span>
            {busyAction === 'formula'
              ? t('sagaSession.playtable.dice.rolling')
              : effectiveGmOnly
                ? t('sagaSession.playtable.dice.rollSecret')
                : t('sagaSession.playtable.dice.roll')}
          </span>
        </Button>
      </form>

      {/* Damage follow-up button (neutral surface — Gold reserved for hover/crits) */}
      {lastCheckRollId ? (
        <div
          className="space-y-2 rounded-lg border border-border bg-muted/30 p-2.5"
          data-damage-followup-bar="v1"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="truncate text-xs font-medium text-foreground">
              {t('sagaSession.playtable.dice.followUpTo', {
                label: lastCheckLabel || t('sagaSession.playtable.dice.lastCheck'),
              })}
            </span>
            <Badge variant="outline" className="shrink-0 text-xs">
              {t('sagaSession.playtable.dice.damage')}
            </Badge>
          </div>
          <div className="flex flex-wrap items-end gap-2">
            <div className="min-w-[6rem] flex-1 space-y-1">
              <Label htmlFor={damageInputId} className="text-xs text-muted-foreground">
                {t('sagaSession.playtable.dice.damageFormulaLabel')}
              </Label>
              <Input
                id={damageInputId}
                maxLength={MAX_DICE_FORMULA_LENGTH}
                className="min-h-11 w-full min-w-0 font-mono text-xs"
                value={damageFormula}
                disabled={controlsDisabled}
                aria-invalid={damageInvalid || undefined}
                placeholder="1d6"
                data-damage-followup-input="true"
                onChange={(event) => {
                  setDamageFormula(event.target.value);
                  if (damageInvalid) setDamageInvalid(false);
                }}
              />
            </div>
            <Button
              type="button"
              variant="outline"
              className="min-h-11 shrink-0 gap-1.5 px-3 text-xs"
              disabled={controlsDisabled || damageFormula.trim().length === 0}
              aria-busy={busyAction === 'damage' || undefined}
              data-damage-followup-trigger="true"
              onClick={() => {
                void executeRoll(
                  'damage',
                  {
                    formula: damageFormula,
                    mode: 'normal',
                    gmOnly: effectiveGmOnly,
                    label: t('sagaSession.playtable.dice.damage'),
                    followUpToRollId: lastCheckRollId,
                  },
                  t('sagaSession.playtable.dice.damageFollowUpRolled'),
                  true,
                );
              }}
            >
              {busyAction === 'damage' ? (
                <CircleNotch className="h-4 w-4 shrink-0 animate-spin" weight="regular" aria-hidden="true" />
              ) : (
                <Sword className="h-4 w-4 shrink-0" weight="regular" aria-hidden="true" />
              )}
              <span>{t('sagaSession.playtable.dice.rollDamageFollowUp')}</span>
            </Button>
          </div>
        </div>
      ) : null}

      {feedback ? (
        <p
          role={feedbackIsError ? 'alert' : 'status'}
          className={
            feedbackIsError
              ? 'text-xs font-medium text-destructive'
              : 'text-xs text-muted-foreground'
          }
          data-dice-console-feedback="true"
        >
          {feedback}
        </p>
      ) : errorDetail ? (
        <p role="alert" className="text-xs font-medium text-destructive">
          {errorDetail}
        </p>
      ) : null}
    </section>
  );
}
