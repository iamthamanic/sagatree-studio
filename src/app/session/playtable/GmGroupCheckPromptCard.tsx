/**
 * GmGroupCheckPromptCard — GM controls to request a group skill check with secret SG (MP-U02 / #1361).
 * Location: src/app/session/playtable/GmGroupCheckPromptCard.tsx
 *
 * SG (`target`) is persisted server-side inside `gmOnlyTarget` and never sent to players/spectators.
 */
import * as React from 'react';
import {
  CircleNotch,
  Flag,
  Trash,
} from '@phosphor-icons/react';
import { defaultRulesetRegistry, type RulesetKey } from '../../../domains/rules/kernel';
import type { GroupCheckPrompt, RollMode } from '../../../domains/session/contracts/shared-rolls';
import { Badge } from '../../../shared/ui/badge';
import { Button } from '../../../shared/ui/button';
import { Input } from '../../../shared/ui/input';
import { Label } from '../../../shared/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../../../shared/ui/select';

const MODE_OPTIONS: ReadonlyArray<{ readonly value: RollMode; readonly label: string }> = [
  { value: 'normal', label: 'Normal' },
  { value: 'advantage', label: 'Vorteil' },
  { value: 'disadvantage', label: 'Nachteil' },
] as const;

export interface GmGroupCheckPromptInput {
  readonly skill: string;
  readonly target: number;
  readonly mode: RollMode;
  readonly note: string | null;
}

export interface GmGroupCheckPromptCardProps {
  readonly rulesetKey?: RulesetKey;
  readonly activePrompt: GroupCheckPrompt | null;
  readonly disabled?: boolean;
  readonly errorDetail?: string | null;
  readonly onPromptGroupCheck: (input: GmGroupCheckPromptInput) => Promise<boolean>;
  readonly onClearGroupCheck: () => Promise<boolean>;
}

export function GmGroupCheckPromptCard({
  rulesetKey = 'sagatree-core',
  activePrompt,
  disabled = false,
  errorDetail = null,
  onPromptGroupCheck,
  onClearGroupCheck,
}: GmGroupCheckPromptCardProps) {
  const skillOptions = React.useMemo(() => {
    const pkg = defaultRulesetRegistry.find(rulesetKey) ?? defaultRulesetRegistry.get('sagatree-core');
    return pkg.character.skills;
  }, [rulesetKey]);

  const [skill, setSkill] = React.useState<string>(skillOptions[0]?.key ?? 'athletics');
  const [targetRaw, setTargetRaw] = React.useState<string>('15');
  const [mode, setMode] = React.useState<RollMode>('normal');
  const [note, setNote] = React.useState<string>('');
  const [isBusy, setIsBusy] = React.useState(false);
  const [busyAction, setBusyAction] = React.useState<'submit' | 'clear' | null>(null);
  const [feedback, setFeedback] = React.useState<string | null>(null);
  const [feedbackIsError, setFeedbackIsError] = React.useState(false);
  const [targetInvalid, setTargetInvalid] = React.useState(false);
  const inFlightRef = React.useRef(false);

  const skillTriggerId = React.useId();
  const targetInputId = React.useId();
  const noteInputId = React.useId();

  React.useEffect(() => {
    if (skillOptions.length > 0 && !skillOptions.some((s) => s.key === skill)) {
      setSkill(skillOptions[0].key);
    }
  }, [skillOptions, skill]);

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (inFlightRef.current || disabled) return;
    const trimmedTarget = targetRaw.trim();
    const parsedTarget = Number(trimmedTarget);
    if (
      trimmedTarget === '' ||
      !Number.isFinite(parsedTarget) ||
      parsedTarget < -100 ||
      parsedTarget > 100
    ) {
      setTargetInvalid(true);
      setFeedbackIsError(true);
      setFeedback('SG muss eine Zahl zwischen -100 und 100 sein.');
      return;
    }
    inFlightRef.current = true;
    setIsBusy(true);
    setBusyAction('submit');
    setTargetInvalid(false);
    setFeedback(null);
    setFeedbackIsError(false);
    try {
      const ok = await onPromptGroupCheck({
        skill,
        target: Math.round(parsedTarget),
        mode,
        note: note.trim() || null,
      });
      if (ok) {
        setFeedback('Gruppenprobe an alle Spieler gesendet.');
        setNote('');
      } else {
        setFeedbackIsError(true);
        setFeedback(errorDetail || 'Gruppenprobe konnte nicht gesendet werden.');
      }
    } catch (err) {
      setFeedbackIsError(true);
      setFeedback(
        err instanceof Error ? err.message : 'Gruppenprobe konnte nicht gesendet werden.',
      );
    } finally {
      inFlightRef.current = false;
      setIsBusy(false);
      setBusyAction(null);
    }
  };

  const handleClear = async () => {
    if (inFlightRef.current || disabled) return;
    inFlightRef.current = true;
    setIsBusy(true);
    setBusyAction('clear');
    setFeedback(null);
    setFeedbackIsError(false);
    try {
      const ok = await onClearGroupCheck();
      if (ok) {
        setFeedback('Aktive Gruppenprobe aufgehoben.');
      } else {
        setFeedbackIsError(true);
        setFeedback(errorDetail || 'Gruppenprobe konnte nicht aufgehoben werden.');
      }
    } catch (err) {
      setFeedbackIsError(true);
      setFeedback(
        err instanceof Error ? err.message : 'Gruppenprobe konnte nicht aufgehoben werden.',
      );
    } finally {
      inFlightRef.current = false;
      setIsBusy(false);
      setBusyAction(null);
    }
  };

  const responses = activePrompt ? Object.values(activePrompt.responses) : [];
  const controlsDisabled = disabled || isBusy;

  return (
    <section
      aria-label="Probe an Gruppe anfordern"
      data-gm-group-check-card="v1"
      className="w-full min-w-0 space-y-3 rounded-xl border border-border bg-card p-3 text-card-foreground"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-1.5">
          <Flag className="h-4 w-4 shrink-0 text-primary" weight="regular" aria-hidden="true" />
          <h3 className="truncate text-sm font-semibold text-foreground">Probe an Gruppe</h3>
        </div>
        <Badge variant="outline" className="text-xs">
          SG nur GM
        </Badge>
      </div>

      {activePrompt ? (
        <div
          className="space-y-2 rounded-lg border border-primary/40 bg-primary/10 p-2.5 text-xs"
          data-gm-active-group-check="true"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-semibold text-foreground">
              Aktiv: {activePrompt.skillLabel}
            </span>
            {activePrompt.target !== null ? (
              <Badge variant="secondary" className="text-xs tabular-nums" data-gm-group-check-sg="true">
                SG {activePrompt.target}
              </Badge>
            ) : null}
          </div>
          {responses.length > 0 ? (
            <ul className="space-y-1">
              {responses.map((res) => (
                <li
                  key={res.rollId}
                  className="flex items-center justify-between gap-2 rounded bg-background px-2 py-1"
                >
                  <span className="truncate font-medium text-foreground">
                    {res.characterName || 'Spieler'}
                  </span>
                  <span className="font-mono font-semibold tabular-nums text-foreground">
                    {res.total}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-muted-foreground">Wartet auf Spielerwürfe…</p>
          )}
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="min-h-11 w-full gap-1.5 text-xs"
            disabled={controlsDisabled}
            aria-busy={busyAction === 'clear' || undefined}
            data-gm-group-check-clear="true"
            onClick={() => {
              void handleClear();
            }}
          >
            {busyAction === 'clear' ? (
              <CircleNotch className="h-4 w-4 shrink-0 animate-spin" weight="regular" aria-hidden="true" />
            ) : (
              <Trash className="h-4 w-4 shrink-0" weight="regular" aria-hidden="true" />
            )}
            <span>Aufheben</span>
          </Button>
        </div>
      ) : null}

      <form className="space-y-2.5" onSubmit={(event) => { void handleSubmit(event); }}>
        {/* Container-safe stacking so SG input is never crushed in narrow rails */}
        <div className="grid grid-cols-1 gap-2">
          <div className="space-y-1">
            <Label htmlFor={skillTriggerId} className="text-xs text-muted-foreground">
              Fertigkeit
            </Label>
            <Select value={skill} onValueChange={setSkill} disabled={controlsDisabled}>
              <SelectTrigger
                id={skillTriggerId}
                className="min-h-11 w-full min-w-0 text-xs"
                data-gm-group-check-skill="true"
              >
                <SelectValue placeholder="Fertigkeit wählen" />
              </SelectTrigger>
              <SelectContent>
                {skillOptions.map((s) => (
                  <SelectItem key={s.key} value={s.key} className="min-h-11">
                    {s.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1">
            <Label htmlFor={targetInputId} className="text-xs text-muted-foreground">
              SG (nur GM)
            </Label>
            <Input
              id={targetInputId}
              type="number"
              min={-100}
              max={100}
              className="min-h-11 w-full min-w-0 font-mono text-xs tabular-nums"
              value={targetRaw}
              disabled={controlsDisabled}
              aria-invalid={targetInvalid || undefined}
              data-gm-group-check-target="true"
              onChange={(event) => {
                setTargetRaw(event.target.value);
                if (targetInvalid) setTargetInvalid(false);
              }}
            />
          </div>
        </div>

        <div className="flex flex-wrap gap-1" role="group" aria-label="Modus für Gruppenprobe">
          {MODE_OPTIONS.map((opt) => (
            <Button
              key={opt.value}
              type="button"
              size="sm"
              variant={mode === opt.value ? 'default' : 'outline'}
              className="min-h-11 flex-1 basis-[5.25rem] px-2 text-xs"
              aria-pressed={mode === opt.value}
              disabled={controlsDisabled}
              onClick={() => setMode(opt.value)}
            >
              {opt.label}
            </Button>
          ))}
        </div>

        <div className="space-y-1">
          <Label htmlFor={noteInputId} className="text-xs text-muted-foreground">
            Hinweis (optional, für Spieler sichtbar)
          </Label>
          <Input
            id={noteInputId}
            maxLength={200}
            className="min-h-11 w-full min-w-0 text-xs"
            value={note}
            disabled={controlsDisabled}
            placeholder="z. B. Über das morsche Brückengeländer balancieren"
            data-gm-group-check-note="true"
            onChange={(event) => setNote(event.target.value)}
          />
        </div>

        <Button
          type="submit"
          className="min-h-11 w-full gap-1.5 text-xs"
          disabled={controlsDisabled}
          aria-busy={busyAction === 'submit' || undefined}
          data-gm-group-check-submit="true"
        >
          {busyAction === 'submit' ? (
            <CircleNotch className="h-4 w-4 shrink-0 animate-spin" weight="regular" aria-hidden="true" />
          ) : (
            <Flag className="h-4 w-4 shrink-0" weight="regular" aria-hidden="true" />
          )}
          <span>{busyAction === 'submit' ? 'Sendet…' : 'Probe an Gruppe anfordern'}</span>
        </Button>
      </form>

      {feedback ? (
        <p
          role={feedbackIsError ? 'alert' : 'status'}
          className={
            feedbackIsError
              ? 'text-xs font-medium text-destructive'
              : 'text-xs text-muted-foreground'
          }
        >
          {feedback}
        </p>
      ) : null}
    </section>
  );
}
