/**
 * HomebrewRuleSequenceForm — Keyboard-accessible 6-step linear rule sequence form (HB-03).
 * Location: src/app/library/homebrew/HomebrewRuleSequenceForm.tsx
 */
import { ArrowDown, ArrowRight } from '@phosphor-icons/react';
import type {
  HomebrewActionType,
  HomebrewCheckKind,
  HomebrewEntry,
  HomebrewResistanceKey,
  HomebrewTargetGroup,
} from '../../../domains/homebrew';
import { useLocale } from '../../../lib/i18n';
import { Input } from '../../../shared/ui/input';
import { Label } from '../../../shared/ui/label';

export interface HomebrewRuleSequenceFormProps {
  readonly entry: HomebrewEntry;
  readonly isPassive: boolean;
  readonly selectClassName: string;
  readonly onPatch: (updater: (prev: HomebrewEntry) => HomebrewEntry) => void;
}

export function HomebrewRuleSequenceForm({
  entry,
  isPassive,
  selectClassName,
  onPatch: patch,
}: HomebrewRuleSequenceFormProps) {
  const { t } = useLocale();

  return (
    <div className="space-y-3 border-t border-border pt-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-bold">{t('homebrew.editor.sequenceTitle')}</h3>
        <div
          className="hidden flex-wrap items-center gap-1 text-[10px] text-muted-foreground sm:flex"
          aria-hidden
        >
          <span>{t('homebrew.editor.stepTrigger')}</span>
          <ArrowRight className="size-3" />
          <span>{t('homebrew.editor.stepCost')}</span>
          <ArrowRight className="size-3" />
          <span>{t('homebrew.editor.stepTarget')}</span>
          <ArrowRight className="size-3" />
          <span>{t('homebrew.editor.stepCheck')}</span>
          <ArrowRight className="size-3" />
          <span>{t('homebrew.editor.stepEffects')}</span>
          <ArrowRight className="size-3" />
          <span>{t('homebrew.editor.stepDuration')}</span>
        </div>
      </div>

      {isPassive ? (
        <p className="rounded border border-primary/30 bg-primary/10 px-3 py-2 text-xs text-primary">
          {t('homebrew.editor.passiveNotice')}
        </p>
      ) : null}

      <div className="space-y-2.5">
        <fieldset className="space-y-2 rounded-md border border-border bg-secondary/20 p-3">
          <legend className="px-1 text-xs font-bold text-primary">
            {t('homebrew.editor.stepTrigger')}
          </legend>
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
            <div className="flex justify-center text-muted-foreground" aria-hidden>
              <ArrowDown className="size-4" />
            </div>

            <fieldset className="grid gap-3 rounded-md border border-border bg-secondary/20 p-3 sm:grid-cols-2 2xl:grid-cols-3">
              <legend className="px-1 text-xs font-bold text-primary">
                {t('homebrew.editor.stepCost')}
              </legend>
              <div className="space-y-1">
                <Label htmlFor="hb-action-type">{t('homebrew.editor.actionType')}</Label>
                <select
                  id="hb-action-type"
                  value={entry.cost.actionType}
                  onChange={(e) =>
                    patch((prev) => ({
                      ...prev,
                      cost: { ...prev.cost, actionType: e.target.value as HomebrewActionType },
                    }))
                  }
                  className={selectClassName}
                >
                  <option value="main">{t('homebrew.action.main')}</option>
                  <option value="move">{t('homebrew.action.move')}</option>
                  <option value="interaction">{t('homebrew.action.interaction')}</option>
                  <option value="reaction">{t('homebrew.action.reaction')}</option>
                  <option value="exploration">{t('homebrew.action.exploration')}</option>
                </select>
              </div>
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
              <label className="flex min-h-11 cursor-pointer items-center gap-2 text-sm sm:col-span-2 2xl:col-span-3">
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

            <div className="flex justify-center text-muted-foreground" aria-hidden>
              <ArrowDown className="size-4" />
            </div>

            <fieldset className="grid gap-3 rounded-md border border-border bg-secondary/20 p-3 sm:grid-cols-2 2xl:grid-cols-3">
              <legend className="px-1 text-xs font-bold text-primary">
                {t('homebrew.editor.stepTarget')}
              </legend>
              <div className="space-y-1">
                <Label htmlFor="hb-target-group">{t('homebrew.editor.targetGroup')}</Label>
                <select
                  id="hb-target-group"
                  value={entry.target.group}
                  onChange={(e) =>
                    patch((prev) => ({
                      ...prev,
                      target: { ...prev.target, group: e.target.value as HomebrewTargetGroup },
                    }))
                  }
                  className={selectClassName}
                >
                  <option value="hostile_or_object">hostile_or_object</option>
                  <option value="self_or_trigger">self_or_trigger</option>
                  <option value="willing">willing</option>
                  <option value="ally">ally</option>
                  <option value="declared_plausible_target">declared_plausible_target</option>
                </select>
              </div>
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
            </fieldset>
          </>
        ) : null}

        <div className="flex justify-center text-muted-foreground" aria-hidden>
          <ArrowDown className="size-4" />
        </div>

        <fieldset className="grid gap-3 rounded-md border border-border bg-secondary/20 p-3 sm:grid-cols-2">
          <legend className="px-1 text-xs font-bold text-primary">
            {t('homebrew.editor.stepCheck')}
          </legend>
          <div className="space-y-1">
            <Label htmlFor="hb-check-kind">{t('homebrew.editor.checkKind')}</Label>
            <select
              id="hb-check-kind"
              value={entry.check.kind}
              onChange={(e) =>
                patch((prev) => ({
                  ...prev,
                  check: { ...prev.check, kind: e.target.value as HomebrewCheckKind },
                }))
              }
              className={selectClassName}
            >
              <option value="none">{t('homebrew.editor.checkNone')}</option>
              <option value="power">{t('homebrew.editor.checkPower')}</option>
              <option value="skill">{t('homebrew.editor.checkSkill')}</option>
              <option value="weapon">{t('homebrew.editor.checkWeapon')}</option>
            </select>
          </div>
          {entry.check.kind !== 'none' ? (
            <div className="space-y-1">
              <Label htmlFor="hb-check-resistance">{t('homebrew.editor.checkResistance')}</Label>
              <select
                id="hb-check-resistance"
                value={entry.check.resistance ?? 'target_number'}
                onChange={(e) =>
                  patch((prev) => ({
                    ...prev,
                    check: {
                      ...prev.check,
                      resistance: e.target.value as HomebrewResistanceKey,
                    },
                  }))
                }
                className={selectClassName}
              >
                <option value="defense">{t('homebrew.resistance.defense')}</option>
                <option value="body">{t('homebrew.resistance.body')}</option>
                <option value="reflex">{t('homebrew.resistance.reflex')}</option>
                <option value="mind">{t('homebrew.resistance.mind')}</option>
                <option value="maneuver">{t('homebrew.resistance.maneuver')}</option>
                <option value="target_number">{t('homebrew.resistance.target_number')}</option>
              </select>
            </div>
          ) : null}
        </fieldset>

        <div className="flex justify-center text-muted-foreground" aria-hidden>
          <ArrowDown className="size-4" />
        </div>

        <fieldset className="space-y-2 rounded-md border border-border bg-secondary/20 p-3">
          <legend className="px-1 text-xs font-bold text-primary">
            {t('homebrew.editor.stepEffects')}
          </legend>
          {entry.effects.map((effect, idx) => (
            <div
              key={effect.id}
              className="grid gap-2 rounded border border-border bg-card p-2.5 sm:grid-cols-2"
            >
              {effect.type === 'damage' || effect.type === 'heal' ? (
                <div className="space-y-1">
                  <Label htmlFor={`hb-fx-formula-${idx}`}>{t('homebrew.editor.effectFormula')}</Label>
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
              <div
                className={`space-y-1 ${effect.type === 'damage' || effect.type === 'heal' ? '' : 'sm:col-span-2'}`}
              >
                <Label htmlFor={`hb-fx-summary-${idx}`}>{t('homebrew.editor.effectSummary')}</Label>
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
          ))}
        </fieldset>

        <div className="flex justify-center text-muted-foreground" aria-hidden>
          <ArrowDown className="size-4" />
        </div>

        <fieldset className="grid gap-3 rounded-md border border-border bg-secondary/20 p-3 sm:grid-cols-3">
          <legend className="px-1 text-xs font-bold text-primary">
            {t('homebrew.editor.stepDuration')}
          </legend>
          <div className="space-y-1">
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
