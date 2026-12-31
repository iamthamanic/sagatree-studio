/**
 * HomebrewPreviewPane — Right pane: Radix pickers, Live Action Card, dice chips & test roll (HB-03).
 * Location: src/app/library/homebrew/HomebrewPreviewPane.tsx
 */
import {
  ArrowCounterClockwise,
  DiceFive,
  GlobeHemisphereWest,
  Prohibit,
  ShieldCheck,
  UserCircle,
  WarningCircle,
} from '@phosphor-icons/react';
import {
  DEFAULT_TEST_CHARACTERS,
  DEFAULT_TEST_WORLD_PROFILES,
  type HomebrewEntry,
  type HomebrewPreviewResult,
} from '../../../domains/homebrew';
import { useLocale } from '../../../lib/i18n';
import { Button } from '../../../shared/ui/button';
import { Input } from '../../../shared/ui/input';
import { Label } from '../../../shared/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectItemText,
  SelectTrigger,
  SelectValue,
} from '../../../shared/ui/select';
import {
  HomebrewActionChip,
  HomebrewEntryIconSlot,
  HomebrewRuleChips,
  HomebrewSupportChip,
} from './HomebrewVisualWidgets';
import { getRankRoman } from './homebrewUiHelpers';

export interface HomebrewPreviewPaneProps {
  readonly entry: HomebrewEntry | null;
  readonly stickyDesktop?: boolean;
  readonly previewCharacterId: string;
  readonly previewWorldId: string;
  readonly previewD20Input: string;
  readonly previewResistanceInput: string;
  readonly previewSituationalConfirmed: boolean;
  readonly previewItemLearned: boolean;
  readonly previewResult: HomebrewPreviewResult | null;
  readonly lastExecutedRoll?: HomebrewPreviewResult | null;
  readonly onChangeCharacter: (id: string) => void;
  readonly onChangeWorld: (id: string) => void;
  readonly onChangeD20: (val: string) => void;
  readonly onChangeResistance: (val: string) => void;
  readonly onChangeSituational: (val: boolean) => void;
  readonly onChangeItemLearned: (val: boolean) => void;
  readonly onRunRoll: () => void;
  readonly onResetUses: () => void;
}

export function HomebrewPreviewPane({
  entry,
  stickyDesktop = false,
  previewCharacterId,
  previewWorldId,
  previewD20Input,
  previewResistanceInput,
  previewSituationalConfirmed,
  previewItemLearned,
  previewResult,
  lastExecutedRoll,
  onChangeCharacter,
  onChangeWorld,
  onChangeD20,
  onChangeResistance,
  onChangeSituational,
  onChangeItemLearned,
  onRunRoll,
  onResetUses,
}: HomebrewPreviewPaneProps) {
  const { t, locale } = useLocale();

  const shownRoll =
    lastExecutedRoll && !lastExecutedRoll.blocked && lastExecutedRoll.roll
      ? lastExecutedRoll
      : previewResult && !previewResult.blocked
        ? previewResult
        : null;

  return (
    <aside
      className={`flex min-w-0 flex-col gap-3 rounded-lg border border-border bg-card p-4 ${
        stickyDesktop ? 'lg:sticky lg:top-4 lg:max-h-[calc(100vh-2rem)] lg:overflow-y-auto' : ''
      }`}
      data-homebrew-preview-pane
    >
      <div className="space-y-1">
        <h2 className="text-base font-bold">{t('homebrew.preview.title')}</h2>
        <p className="inline-flex items-center gap-1 rounded border border-primary/30 bg-primary/10 px-2 py-0.5 text-[11px] font-medium text-primary">
          <ShieldCheck className="size-3.5 shrink-0" aria-hidden />
          {t('homebrew.preview.testOnlyBadge')}
        </p>
      </div>

      <div className="space-y-2.5">
        <div className="space-y-1">
          <Label htmlFor="hb-preview-char">{t('homebrew.preview.characterLabel')}</Label>
          <Select value={previewCharacterId} onValueChange={onChangeCharacter}>
            <SelectTrigger
              id="hb-preview-char"
              data-homebrew-preview-char
              className="min-h-11 bg-input"
            >
              <span className="flex min-w-0 items-center gap-2 truncate">
                <UserCircle className="size-4 shrink-0 text-primary" aria-hidden />
                <SelectValue />
              </span>
            </SelectTrigger>
            <SelectContent>
              {DEFAULT_TEST_CHARACTERS.map((char) => (
                <SelectItem
                  key={char.id}
                  value={char.id}
                  data-homebrew-preview-char-option={char.id}
                >
                  <UserCircle className="size-4 text-primary" aria-hidden />
                  <SelectItemText>{char.name}</SelectItemText>
                  <span className="ml-auto rounded border border-border bg-muted px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground">
                    {t('homebrew.preview.levelShort', { level: char.level })} ·{' '}
                    {t('homebrew.preview.ebShort', { eb: char.globalExperienceBonus })}
                  </span>
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="space-y-1">
          <Label htmlFor="hb-preview-world">{t('homebrew.preview.worldLabel')}</Label>
          <Select value={previewWorldId} onValueChange={onChangeWorld}>
            <SelectTrigger
              id="hb-preview-world"
              data-homebrew-preview-world
              className="min-h-11 bg-input"
            >
              <span className="flex min-w-0 items-center gap-2 truncate">
                <GlobeHemisphereWest className="size-4 shrink-0 text-primary" aria-hidden />
                <SelectValue />
              </span>
            </SelectTrigger>
            <SelectContent>
              {DEFAULT_TEST_WORLD_PROFILES.map((world) => (
                <SelectItem
                  key={world.id}
                  value={world.id}
                  data-homebrew-preview-world-option={world.id}
                >
                  <GlobeHemisphereWest className="size-4 text-primary" aria-hidden />
                  <SelectItemText>
                    {locale === 'de' ? world.nameDe : world.nameEn}
                  </SelectItemText>
                  <span className="ml-auto rounded border border-border bg-muted px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground">
                    {t('homebrew.preview.magicTechShort', {
                      magic: world.magic,
                      tech: world.technology,
                    })}
                  </span>
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <div className="space-y-1">
            <Label htmlFor="hb-preview-d20">{t('homebrew.preview.d20Label')}</Label>
            <Input
              id="hb-preview-d20"
              data-homebrew-preview-d20
              type="number"
              min={1}
              max={20}
              value={previewD20Input}
              placeholder={t('homebrew.preview.d20Placeholder')}
              onChange={(e) => onChangeD20(e.target.value)}
              className="min-h-11 font-mono"
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="hb-preview-res">{t('homebrew.preview.resistanceLabel')}</Label>
            <Input
              id="hb-preview-res"
              type="number"
              min={1}
              max={40}
              value={previewResistanceInput}
              placeholder="Auto"
              onChange={(e) => onChangeResistance(e.target.value)}
              className="min-h-11 font-mono"
            />
          </div>
        </div>

        {entry?.kind === 'specialization' ? (
          <label className="flex min-h-11 cursor-pointer items-center gap-2 text-xs">
            <input
              type="checkbox"
              checked={previewSituationalConfirmed}
              onChange={(e) => onChangeSituational(e.target.checked)}
              className="size-4 accent-primary"
            />
            <span>{t('homebrew.preview.situationalToggle')}</span>
          </label>
        ) : null}

        {entry?.kind === 'item_rule' ? (
          <label className="flex min-h-11 cursor-pointer items-center gap-2 text-xs">
            <input
              type="checkbox"
              checked={previewItemLearned}
              onChange={(e) => onChangeItemLearned(e.target.checked)}
              className="size-4 accent-primary"
            />
            <span>{t('homebrew.preview.itemLearnedToggle')}</span>
          </label>
        ) : null}
      </div>

      {/* Live Action Card */}
      {entry && previewResult ? (
        <div
          className="space-y-3 rounded-lg border border-border bg-secondary/40 p-3.5"
          data-homebrew-action-card
        >
          <div className="flex items-start gap-2.5">
            <HomebrewEntryIconSlot entry={entry} size="md" />
            <div className="min-w-0 flex-1 space-y-1">
              <div className="flex items-start justify-between gap-2">
                <h3 className="truncate text-base font-bold leading-tight">{entry.name}</h3>
                <span className="shrink-0 rounded border border-border bg-card px-1.5 py-0.5 font-mono text-[10px] font-bold">
                  R{getRankRoman(entry.rank)}
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <HomebrewActionChip actionType={entry.cost.actionType} />
                <HomebrewSupportChip support={previewResult.support} compact />
              </div>
            </div>
          </div>

          <HomebrewRuleChips entry={entry} compact />

          {entry.visualDescription?.trim() ? (
            <p
              className="rounded border border-border/70 bg-card/70 px-2.5 py-2 text-xs italic leading-relaxed text-foreground/90"
              data-homebrew-preview-visual
            >
              {entry.visualDescription.trim()}
            </p>
          ) : null}

          {entry.narrativeText ? (
            <p className="text-xs leading-relaxed text-muted-foreground">{entry.narrativeText}</p>
          ) : null}

          {previewResult.blocked ? (
            <div
              className="space-y-1.5 rounded-md border border-destructive/60 bg-destructive/10 p-3"
              data-homebrew-preview-blocked
            >
              <p className="flex items-center gap-1.5 text-xs font-bold text-destructive">
                <Prohibit className="size-4 shrink-0" aria-hidden />
                {t('homebrew.preview.blockedTitle')}
              </p>
              {previewResult.blockReasons.map((reason, idx) => (
                <p key={`${reason.code}-${idx}`} className="text-xs text-foreground">
                  {locale === 'de' ? reason.messageDe : reason.messageEn}
                </p>
              ))}
            </div>
          ) : null}

          {shownRoll?.roll ? (
            <div
              className="space-y-2 rounded-md border border-border bg-card p-3"
              data-homebrew-preview-result
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-muted-foreground">
                  {t('homebrew.preview.resultTitle')}
                </span>
                <span
                  className={`rounded px-2 py-0.5 text-xs font-bold ${
                    shownRoll.roll.grade === 'crit-success' || shownRoll.roll.grade === 'success'
                      ? 'bg-primary text-primary-foreground'
                      : 'bg-destructive text-destructive-foreground'
                  }`}
                >
                  {t(`homebrew.preview.grade.${shownRoll.roll.grade}`)}
                </span>
              </div>
              <p className="font-mono text-lg font-bold" data-homebrew-roll-total>
                {shownRoll.roll.total} vs {shownRoll.roll.target}{' '}
                <span className="text-xs font-normal text-muted-foreground">
                  ({t('homebrew.chips.diePrefix')}={shownRoll.roll.natural}, +
                  {shownRoll.roll.flatBonus})
                </span>
              </p>
              <div className="space-y-1 border-t border-border pt-2">
                <p className="text-[11px] font-semibold text-muted-foreground">
                  {t('homebrew.preview.breakdownTitle')}
                </p>
                {shownRoll.roll.breakdown.map((item, idx) => (
                  <div
                    key={`${item.source}-${idx}`}
                    className="flex justify-between font-mono text-[11px]"
                  >
                    <span>{locale === 'de' ? item.labelDe : item.labelEn}</span>
                    <span>{item.value >= 0 ? `+${item.value}` : item.value}</span>
                  </div>
                ))}
              </div>
              {shownRoll.damage ? (
                <div className="border-t border-border pt-2 text-xs">
                  <span className="font-semibold">{t('homebrew.preview.damageLabel')}: </span>
                  <span className="font-mono font-bold">
                    {shownRoll.damage.total} ({shownRoll.damage.appliedFormula})
                  </span>
                  {shownRoll.damage.doubledDiceForCrit ? (
                    <p className="mt-0.5 text-[11px] text-accent">
                      {t('homebrew.preview.critDoubledNote', {
                        formula: shownRoll.damage.appliedFormula,
                      })}
                    </p>
                  ) : null}
                </div>
              ) : null}
            </div>
          ) : null}

          {previewResult.gmDecisionTasks.length > 0 ? (
            <div className="space-y-1 rounded border border-accent/50 bg-accent/10 p-2.5 text-xs">
              <p className="flex items-center gap-1 font-bold text-accent">
                <WarningCircle className="size-3.5 shrink-0" aria-hidden />
                {t('homebrew.preview.gmTasksTitle')}
              </p>
              {previewResult.gmDecisionTasks.map((task, idx) => (
                <p key={idx} className="text-foreground">
                  {task}
                </p>
              ))}
            </div>
          ) : null}

          <div className="flex items-center justify-between text-xs text-muted-foreground">
            <span>
              {previewResult.maxUsesPerScene !== null
                ? t('homebrew.preview.usageCounter', {
                    used: previewResult.usedBefore,
                    max: previewResult.maxUsesPerScene,
                  })
                : t('homebrew.preview.usageUnlimited', { used: previewResult.usedBefore })}
            </span>
          </div>

          <div className="flex gap-2">
            <Button
              type="button"
              className="min-h-11 flex-1"
              data-homebrew-run-roll
              disabled={previewResult.blocked}
              onClick={onRunRoll}
            >
              <DiceFive className="mr-1.5 size-4" aria-hidden />
              {t('homebrew.actions.runTestRoll')}
            </Button>
            <Button
              type="button"
              variant="outline"
              size="icon"
              className="min-h-11 min-w-11"
              aria-label={t('homebrew.actions.resetUses')}
              onClick={onResetUses}
            >
              <ArrowCounterClockwise className="size-4" aria-hidden />
            </Button>
          </div>
        </div>
      ) : null}
    </aside>
  );
}
