/**
 * HomebrewRuleSequenceForm — Visual 6-step keyboard-accessible rule chain with icon pickers (HB-03).
 * Location: src/app/library/homebrew/HomebrewRuleSequenceForm.tsx
 */
import {
  ArrowDown,
  Clock,
  Coins,
  Crosshair,
  DiceSix,
  Flame,
  Heart,
  Play,
  type Icon as PhosphorIcon,
} from '@phosphor-icons/react';
import { estimateDiceAverage, type HomebrewEntry } from '../../../domains/homebrew';
import { useLocale } from '../../../lib/i18n';
import { Input } from '../../../shared/ui/input';
import { Label } from '../../../shared/ui/label';
import {
  ActionTypePicker,
  CheckKindPicker,
  ResistancePicker,
  TargetGroupPicker,
} from './HomebrewVisualPickers';

type StepKey = 'trigger' | 'cost' | 'target' | 'check' | 'effects' | 'duration';

const RULE_STEPS = [
  { key: 'trigger' as const, num: 1, icon: Play, shortKey: 'homebrew.stepShort.trigger' as const, activeOnly: false },
  { key: 'cost' as const, num: 2, icon: Coins, shortKey: 'homebrew.stepShort.cost' as const, activeOnly: true },
  { key: 'target' as const, num: 3, icon: Crosshair, shortKey: 'homebrew.stepShort.target' as const, activeOnly: true },
  { key: 'check' as const, num: 4, icon: DiceSix, shortKey: 'homebrew.stepShort.check' as const, activeOnly: false },
  { key: 'effects' as const, num: 5, icon: Flame, shortKey: 'homebrew.stepShort.effects' as const, activeOnly: false },
  { key: 'duration' as const, num: 6, icon: Clock, shortKey: 'homebrew.stepShort.duration' as const, activeOnly: false },
] as const;

export interface HomebrewRuleSequenceFormProps {
  readonly entry: HomebrewEntry;
  readonly isPassive: boolean;
  readonly onPatch: (updater: (prev: HomebrewEntry) => HomebrewEntry) => void;
}

function StepHeading({
  num,
  icon: Icon,
  title,
}: {
  readonly num: number;
  readonly icon: PhosphorIcon;
  readonly title: string;
}) {
  return (
    <legend className="inline-flex items-center gap-2 px-1 text-xs font-bold text-primary">
      <span className="inline-flex size-5 items-center justify-center rounded-full bg-primary font-mono text-[11px] font-bold text-primary-foreground">
        {num}
      </span>
      <Icon className="size-3.5 shrink-0" aria-hidden />
      <span>{title}</span>
    </legend>
  );
}

function StepConnector() {
  return (
    <div className="flex justify-center text-muted-foreground/70" aria-hidden>
      <ArrowDown className="size-4" />
    </div>
  );
}

export function HomebrewRuleSequenceForm({
  entry,
  isPassive,
  onPatch: patch,
}: HomebrewRuleSequenceFormProps) {
  const { t } = useLocale();

  const jumpToStep = (key: StepKey) => {
    const el = document.getElementById(`hb-step-${key}`);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  };

  return (
    <div className="space-y-4 border-t border-border pt-4">
      <div className="space-y-2.5">
        <h3 className="text-sm font-bold">{t('homebrew.editor.sequenceTitle')}</h3>

        <nav
          aria-label={t('homebrew.editor.sequenceTitle')}
          data-homebrew-rule-stepper
          className="grid grid-cols-3 gap-1.5 sm:grid-cols-6"
        >
          {RULE_STEPS.map((step) => {
            const Icon = step.icon;
            const dimmed = isPassive && step.activeOnly;
            return (
              <button
                key={step.key}
                type="button"
                disabled={dimmed}
                data-homebrew-stepper-btn={step.key}
                onClick={() => jumpToStep(step.key)}
                className={`flex min-h-11 flex-col items-center justify-center gap-1 rounded-md border px-1.5 py-1.5 text-center transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                  dimmed
                    ? 'cursor-not-allowed border-border/50 bg-muted/40 text-muted-foreground/60'
                    : 'border-border bg-secondary/40 text-foreground hover:border-accent hover:bg-accent/10 hover:text-[#7F5109] dark:hover:text-accent'
                }`}
              >
                <span className="inline-flex items-center gap-1">
                  <span
                    className={`inline-flex size-4 items-center justify-center rounded-full font-mono text-[10px] font-bold ${
                      dimmed
                        ? 'bg-muted text-muted-foreground'
                        : 'bg-primary text-primary-foreground'
                    }`}
                  >
                    {step.num}
                  </span>
                  <Icon className="size-3.5 shrink-0" aria-hidden />
                </span>
                <span className="truncate text-[11px] font-medium leading-none">
                  {t(step.shortKey)}
                </span>
              </button>
            );
          })}
        </nav>
      </div>

      {isPassive ? (
        <p className="rounded-md border border-primary/30 bg-primary/10 px-3 py-2 text-xs text-primary">
          {t('homebrew.editor.passiveNotice')}
        </p>
      ) : null}

      <div className="space-y-2.5">
        <fieldset
          id="hb-step-trigger"
          className="space-y-2 rounded-lg border border-border bg-secondary/20 p-3.5"
        >
          <StepHeading num={1} icon={Play} title={t('homebrew.editor.stepTrigger')} />
          <Input
            aria-label={t('homebrew.editor.triggerDesc')}
            value={entry.trigger.description}
            onChange={(e) =>
              patch((prev) => ({
                ...prev,
                trigger: { ...prev.trigger, description: e.target.value },
              }))
            }
            className="min-h-11"
          />
        </fieldset>

        {!isPassive ? (
          <>
            <StepConnector />

            <fieldset
              id="hb-step-cost"
              className="space-y-3 rounded-lg border border-border bg-secondary/20 p-3.5"
            >
              <StepHeading num={2} icon={Coins} title={t('homebrew.editor.stepCost')} />
              <div className="space-y-1.5">
                <Label>{t('homebrew.editor.actionType')}</Label>
                <ActionTypePicker
                  value={entry.cost.actionType}
                  ariaLabel={t('homebrew.editor.actionType')}
                  onChange={(actionType) =>
                    patch((prev) => ({
                      ...prev,
                      cost: { ...prev.cost, actionType },
                    }))
                  }
                />
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1">
                  <Label htmlFor="hb-limit-label">{t('homebrew.editor.limitLabel')}</Label>
                  <Input
                    id="hb-limit-label"
                    value={entry.cost.limitLabel}
                    onChange={(e) =>
                      patch((prev) => ({
                        ...prev,
                        cost: { ...prev.cost, limitLabel: e.target.value },
                      }))
                    }
                    className="min-h-11"
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="hb-max-uses">{t('homebrew.editor.maxUsesPerScene')}</Label>
                  <Input
                    id="hb-max-uses"
                    type="number"
                    min={0}
                    max={20}
                    value={entry.cost.maxUsesPerScene ?? ''}
                    onChange={(e) => {
                      const raw = e.target.value.trim();
                      patch((prev) => ({
                        ...prev,
                        cost: {
                          ...prev.cost,
                          maxUsesPerScene: raw ? Math.max(0, Number.parseInt(raw, 10)) : null,
                        },
                      }));
                    }}
                    className="min-h-11 font-mono"
                  />
                </div>
              </div>

              <label className="flex min-h-11 cursor-pointer items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={entry.cost.consumeOnFailure}
                  onChange={(e) =>
                    patch((prev) => ({
                      ...prev,
                      cost: { ...prev.cost, consumeOnFailure: e.target.checked },
                    }))
                  }
                  className="size-4 accent-primary"
                />
                <span>{t('homebrew.editor.consumeOnFailure')}</span>
              </label>
            </fieldset>

            <StepConnector />

            <fieldset
              id="hb-step-target"
              className="space-y-3 rounded-lg border border-border bg-secondary/20 p-3.5"
            >
              <StepHeading num={3} icon={Crosshair} title={t('homebrew.editor.stepTarget')} />
              <div className="space-y-1.5">
                <Label>{t('homebrew.editor.targetGroup')}</Label>
                <TargetGroupPicker
                  value={entry.target.group}
                  ariaLabel={t('homebrew.editor.targetGroup')}
                  onChange={(group) =>
                    patch((prev) => ({
                      ...prev,
                      target: { ...prev.target, group },
                    }))
                  }
                />
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1">
                  <Label htmlFor="hb-target-count">{t('homebrew.editor.targetCount')}</Label>
                  <Input
                    id="hb-target-count"
                    type="number"
                    min={1}
                    max={20}
                    value={entry.target.count}
                    onChange={(e) =>
                      patch((prev) => ({
                        ...prev,
                        target: {
                          ...prev.target,
                          count: Math.max(1, Number.parseInt(e.target.value || '1', 10)),
                        },
                      }))
                    }
                    className="min-h-11 font-mono"
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="hb-range-label">{t('homebrew.editor.rangeLabel')}</Label>
                  <Input
                    id="hb-range-label"
                    value={entry.target.rangeLabel}
                    onChange={(e) =>
                      patch((prev) => ({
                        ...prev,
                        target: { ...prev.target, rangeLabel: e.target.value },
                      }))
                    }
                    className="min-h-11"
                  />
                </div>
              </div>
            </fieldset>
          </>
        ) : null}

        <StepConnector />

        <fieldset
          id="hb-step-check"
          className="space-y-3 rounded-lg border border-border bg-secondary/20 p-3.5"
        >
          <StepHeading num={4} icon={DiceSix} title={t('homebrew.editor.stepCheck')} />
          <div className="space-y-1.5">
            <Label>{t('homebrew.editor.checkKind')}</Label>
            <CheckKindPicker
              value={entry.check.kind}
              ariaLabel={t('homebrew.editor.checkKind')}
              onChange={(kind) =>
                patch((prev) => ({
                  ...prev,
                  check: { ...prev.check, kind },
                }))
              }
            />
          </div>

          {entry.check.kind !== 'none' ? (
            <div className="space-y-1.5">
              <Label>{t('homebrew.editor.checkResistance')}</Label>
              <ResistancePicker
                value={entry.check.resistance ?? 'target_number'}
                ariaLabel={t('homebrew.editor.checkResistance')}
                onChange={(resistance) =>
                  patch((prev) => ({
                    ...prev,
                    check: { ...prev.check, resistance },
                  }))
                }
              />
            </div>
          ) : null}
        </fieldset>

        <StepConnector />

        <fieldset
          id="hb-step-effects"
          className="space-y-2.5 rounded-lg border border-border bg-secondary/20 p-3.5"
        >
          <StepHeading num={5} icon={Flame} title={t('homebrew.editor.stepEffects')} />
          {entry.effects.map((effect, idx) => {
            const isDice = effect.type === 'damage' || effect.type === 'heal';
            const avg = isDice ? estimateDiceAverage(effect.formula) : null;
            return (
              <div
                key={effect.id}
                className="grid gap-2.5 rounded-md border border-border bg-card p-3 sm:grid-cols-2"
              >
                {isDice ? (
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center justify-between gap-1.5">
                      <Label htmlFor={`hb-fx-formula-${idx}`}>
                        {t('homebrew.editor.effectFormula')}
                      </Label>
                      <span className="inline-flex items-center gap-1 rounded border border-border bg-secondary px-1.5 py-0.5 font-mono text-[10px] font-semibold text-foreground">
                        {effect.type === 'heal' ? (
                          <Heart className="size-3 text-primary" aria-hidden />
                        ) : (
                          <DiceSix className="size-3 text-accent" aria-hidden />
                        )}
                        <span>{effect.formula}</span>
                        {avg !== null ? (
                          <span className="text-muted-foreground">
                            · {t('homebrew.chips.avgShort', { avg: avg.toFixed(1) })}
                          </span>
                        ) : null}
                      </span>
                    </div>
                    <Input
                      id={`hb-fx-formula-${idx}`}
                      data-homebrew-effect-formula={idx}
                      value={effect.formula}
                      onChange={(e) => {
                        const formula = e.target.value;
                        patch((prev) => ({
                          ...prev,
                          effects: prev.effects.map((item, itemIdx) =>
                            itemIdx === idx && (item.type === 'damage' || item.type === 'heal')
                              ? { ...item, formula }
                              : item,
                          ),
                        }));
                      }}
                      className="min-h-11 font-mono"
                    />
                  </div>
                ) : null}
                <div className={`space-y-1 ${isDice ? '' : 'sm:col-span-2'}`}>
                  <Label htmlFor={`hb-fx-summary-${idx}`}>
                    {t('homebrew.editor.effectSummary')}
                  </Label>
                  <Input
                    id={`hb-fx-summary-${idx}`}
                    value={effect.summary}
                    onChange={(e) => {
                      const summary = e.target.value;
                      patch((prev) => ({
                        ...prev,
                        effects: prev.effects.map((item, itemIdx) =>
                          itemIdx === idx ? { ...item, summary } : item,
                        ),
                      }));
                    }}
                    className="min-h-11"
                  />
                </div>
              </div>
            );
          })}
        </fieldset>

        <StepConnector />

        <fieldset
          id="hb-step-duration"
          className="grid gap-3 rounded-lg border border-border bg-secondary/20 p-3.5 sm:grid-cols-2 2xl:grid-cols-3"
        >
          <StepHeading num={6} icon={Clock} title={t('homebrew.editor.stepDuration')} />
          <div className="space-y-1 sm:col-span-2 2xl:col-span-1">
            <Label htmlFor="hb-duration-label">{t('homebrew.editor.durationLabel')}</Label>
            <Input
              id="hb-duration-label"
              value={entry.duration.label}
              onChange={(e) =>
                patch((prev) => ({
                  ...prev,
                  duration: { ...prev.duration, label: e.target.value },
                }))
              }
              className="min-h-11"
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="hb-gate-magic">{t('homebrew.editor.magicMin')}</Label>
            <Input
              id="hb-gate-magic"
              type="number"
              min={0}
              max={4}
              value={entry.gates.magicMin}
              onChange={(e) =>
                patch((prev) => ({
                  ...prev,
                  gates: {
                    ...prev.gates,
                    magicMin: Math.max(0, Math.min(4, Number.parseInt(e.target.value || '0', 10))),
                  },
                }))
              }
              className="min-h-11 font-mono"
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="hb-gate-tech">{t('homebrew.editor.techMin')}</Label>
            <Input
              id="hb-gate-tech"
              type="number"
              min={0}
              max={4}
              value={entry.gates.technologyMin}
              onChange={(e) =>
                patch((prev) => ({
                  ...prev,
                  gates: {
                    ...prev.gates,
                    technologyMin: Math.max(0, Math.min(4, Number.parseInt(e.target.value || '0', 10))),
                  },
                }))
              }
              className="min-h-11 font-mono"
            />
          </div>
        </fieldset>
      </div>
    </div>
  );
}
