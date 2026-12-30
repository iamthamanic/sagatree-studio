/**
 * HomebrewVisualWidgets — Icon slot, status/origin chips, balance gauge & dice/probe chips (HB-03).
 * Location: src/app/library/homebrew/HomebrewVisualWidgets.tsx
 */
import type { ReactNode } from 'react';
import {
  Brain,
  CheckCircle,
  Clock,
  Compass,
  Copy,
  Crosshair,
  DiceSix,
  Eye,
  Flame,
  Footprints,
  Gear,
  GraduationCap,
  Hand,
  Heart,
  Lightning,
  LockSimple,
  Scales,
  Shield,
  ShieldWarning,
  Sparkle,
  Sword,
  Target,
  TreasureChest,
  Warning,
  WarningCircle,
  type Icon as PhosphorIcon,
} from '@phosphor-icons/react';
import type {
  HomebrewActionType,
  HomebrewEntry,
  HomebrewSupportTier,
} from '../../../domains/homebrew';
import { useLocale } from '../../../lib/i18n';
import { AbilityEmblem, resolveAbilitySourceKind } from '../../../shared/ui';
import {
  computeEntryBalanceMetrics,
  getRankRoman,
  resolveHomebrewAbilityIconId,
  supportBadgeClasses,
  supportDotClass,
} from './homebrewUiHelpers';

function resolveEntryFallbackIcon(entry: Pick<HomebrewEntry, 'kind' | 'icon'>): PhosphorIcon {
  const hint = (entry.icon ?? '').toLowerCase();
  if (hint.includes('sword') || hint.includes('blade') || hint.includes('weapon')) return Sword;
  if (hint.includes('shield') || hint.includes('guard')) return Shield;
  if (hint.includes('fire') || hint.includes('flame') || hint.includes('burn')) return Flame;
  if (hint.includes('compass') || hint.includes('track') || hint.includes('scout')) return Compass;
  if (hint.includes('brain') || hint.includes('mind') || hint.includes('psy')) return Brain;
  if (hint.includes('eye') || hint.includes('sense') || hint.includes('moon')) return Eye;
  if (hint.includes('heart') || hint.includes('heal')) return Heart;
  if (hint.includes('bolt') || hint.includes('shock') || hint.includes('light')) return Lightning;
  if (entry.kind === 'specialization') return GraduationCap;
  if (entry.kind === 'item_rule') return TreasureChest;
  return Sparkle;
}

export function HomebrewEntryIconSlot({
  entry,
  size = 'md',
  selected = false,
  renderEmblem,
}: {
  readonly entry: Pick<
    HomebrewEntry,
    'id' | 'kind' | 'icon' | 'origin' | 'source' | 'sourceType' | 'rank'
  >;
  readonly size?: 'sm' | 'md' | 'lg';
  readonly selected?: boolean;
  /** Optional override for custom icon rendering inside the slot. */
  readonly renderEmblem?: (iconKey: string) => ReactNode;
}) {
  if (!renderEmblem && entry.kind === 'ability') {
    const abilityIconId = resolveHomebrewAbilityIconId(entry);
    return (
      <span className="inline-flex shrink-0" data-homebrew-icon-slot={abilityIconId}>
        <AbilityEmblem
          abilityId={abilityIconId}
          source={entry.source}
          sourceType={resolveAbilitySourceKind(entry.source, entry.sourceType)}
          rank={entry.rank}
          size={size === 'sm' ? 'sm' : 'md'}
          selected={selected}
        />
      </span>
    );
  }

  const Icon = resolveEntryFallbackIcon(entry);
  const iconKey = entry.icon || entry.kind;
  const boxCls =
    size === 'lg'
      ? 'size-12 rounded-lg'
      : size === 'sm'
        ? 'size-8 rounded-md'
        : 'size-10 rounded-md';
  const iconCls = size === 'lg' ? 'size-6' : size === 'sm' ? 'size-4' : 'size-5';
  const toneCls =
    entry.kind === 'specialization'
      ? 'border-accent/40 bg-accent/15 text-accent'
      : entry.kind === 'item_rule'
        ? 'border-primary/40 bg-primary/15 text-primary'
        : 'border-primary/35 bg-primary/10 text-primary';

  return (
    <span
      className={`inline-flex shrink-0 items-center justify-center border ${boxCls} ${toneCls}`}
      data-homebrew-icon-slot={iconKey}
      aria-hidden
    >
      {renderEmblem ? renderEmblem(iconKey) : <Icon className={iconCls} aria-hidden />}
    </span>
  );
}

export function HomebrewSupportChip({
  support,
  compact = false,
}: {
  readonly support: HomebrewSupportTier;
  readonly compact?: boolean;
}) {
  const { t } = useLocale();
  return (
    <span
      className={`inline-flex shrink-0 items-center gap-1.5 rounded border px-1.5 py-0.5 text-[11px] font-medium leading-none ${supportBadgeClasses(support)}`}
    >
      <span className={`size-1.5 shrink-0 rounded-full ${supportDotClass(support)}`} aria-hidden />
      <span className={compact ? 'max-w-[9rem] truncate' : ''}>
        {t(`homebrew.support.${support}`)}
      </span>
    </span>
  );
}

export function actionTypeIcon(actionType: HomebrewActionType): PhosphorIcon {
  switch (actionType) {
    case 'main':
      return Lightning;
    case 'move':
      return Footprints;
    case 'interaction':
      return Hand;
    case 'reaction':
      return ShieldWarning;
    case 'exploration':
      return Compass;
    case 'passive':
      return Clock;
  }
}

export function HomebrewActionChip({ actionType }: { readonly actionType: HomebrewActionType }) {
  const { t } = useLocale();
  const Icon = actionTypeIcon(actionType);
  return (
    <span className="inline-flex shrink-0 items-center gap-1 rounded border border-border bg-secondary px-1.5 py-0.5 text-[11px] font-medium leading-none text-foreground">
      <Icon className="size-3 shrink-0 text-primary" aria-hidden />
      <span>{t(`homebrew.actionShort.${actionType}`)}</span>
    </span>
  );
}

export function HomebrewOriginChip({
  entry,
}: {
  readonly entry: Pick<HomebrewEntry, 'origin' | 'readOnlyBuiltin'>;
}) {
  const { t } = useLocale();
  if (entry.readOnlyBuiltin || entry.origin.kind === 'core_catalog') {
    return (
      <span className="inline-flex shrink-0 items-center gap-1 rounded border border-border bg-muted px-1.5 py-0.5 text-[10px] font-medium leading-none text-muted-foreground">
        <LockSimple className="size-3 shrink-0" aria-hidden />
        {t('homebrew.origin.core')}
      </span>
    );
  }
  if (entry.origin.kind === 'template_copy') {
    return (
      <span className="inline-flex shrink-0 items-center gap-1 rounded border border-primary/35 bg-primary/10 px-1.5 py-0.5 text-[10px] font-medium leading-none text-primary">
        <Copy className="size-3 shrink-0" aria-hidden />
        {t('homebrew.origin.template')}
      </span>
    );
  }
  return (
    <span className="inline-flex shrink-0 items-center gap-1 rounded border border-border bg-card px-1.5 py-0.5 text-[10px] font-medium leading-none text-muted-foreground">
      <Sparkle className="size-3 shrink-0" aria-hidden />
      {t('homebrew.origin.original')}
    </span>
  );
}

export function HomebrewBalanceScale({ entry }: { readonly entry: HomebrewEntry }) {
  const { t } = useLocale();
  const metrics = computeEntryBalanceMetrics(entry);
  if (!metrics) return null;

  const roman = getRankRoman(entry.rank);
  const scaleMax = Math.max(metrics.guidance * 2, metrics.expected * 1.15, 1);
  const actualPct = Math.min(100, Math.max(4, (metrics.expected / scaleMax) * 100));
  const guidancePct = Math.min(96, Math.max(10, (metrics.guidance / scaleMax) * 100));

  const tone =
    metrics.status === 'ok'
      ? {
          border: 'border-primary/40 bg-primary/10',
          bar: 'bg-primary',
          text: 'text-primary',
          Icon: CheckCircle,
          label: t('homebrew.balance.statusOk'),
        }
      : metrics.status === 'warning'
        ? {
            border: 'border-accent/50 bg-accent/10',
            bar: 'bg-accent',
            text: 'text-accent',
            Icon: Warning,
            label: t('homebrew.balance.statusWarning'),
          }
        : {
            border: 'border-destructive/50 bg-destructive/10',
            bar: 'bg-destructive',
            text: 'text-destructive',
            Icon: WarningCircle,
            label: t('homebrew.balance.statusOutlier'),
          };
  const StatusIcon = tone.Icon;

  return (
    <div
      className={`space-y-2.5 rounded-lg border p-3.5 text-xs ${tone.border}`}
      data-homebrew-balance-bar
      data-homebrew-balance-status={metrics.status}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 font-bold text-foreground">
          <Scales className="size-4 text-primary" aria-hidden />
          {t('homebrew.editor.balanceTitle')}
        </span>
        <span
          className={`inline-flex items-center gap-1 rounded border border-current/30 bg-card/60 px-2 py-0.5 text-[11px] font-bold ${tone.text}`}
        >
          <StatusIcon className="size-3.5" aria-hidden />
          {tone.label}
        </span>
      </div>

      <div className="space-y-1.5">
        <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-[11px]">
          <span className="font-bold text-foreground">
            {t('homebrew.balance.expectedLabel', { value: metrics.expected.toFixed(1) })} (
            {metrics.formula})
          </span>
          <span className="text-muted-foreground">
            {t('homebrew.balance.guidanceLabel', {
              roman,
              value: metrics.guidance.toFixed(1),
            })}
            {metrics.delta > 0 ? ` (+${metrics.delta.toFixed(1)})` : ''}
          </span>
        </div>

        <div className="relative h-3 w-full overflow-hidden rounded-full border border-border bg-card">
          <div
            className={`h-full rounded-full transition-[width] duration-200 ${tone.bar}`}
            style={{ width: `${actualPct}%` }}
          />
          <div
            className="absolute inset-y-0 w-0.5 bg-foreground"
            style={{ left: `${guidancePct}%` }}
            aria-hidden
          />
        </div>
      </div>

      <p className="text-[11px] text-muted-foreground">
        {metrics.status === 'ok'
          ? t('homebrew.balance.okNote', { roman })
          : t('homebrew.editor.balanceText', {
              actual: metrics.expected.toFixed(1),
              delta: metrics.delta.toFixed(1),
              guidance: metrics.guidance.toFixed(1),
              rank: entry.rank,
            })}{' '}
        {t('homebrew.balance.nonBlockingHint')}
      </p>
    </div>
  );
}

export function HomebrewRuleChips({
  entry,
  compact = false,
  showLimit = false,
}: {
  readonly entry: HomebrewEntry;
  readonly compact?: boolean;
  readonly showLimit?: boolean;
}) {
  const { t } = useLocale();
  const primaryDamage = entry.effects.find((fx) => fx.type === 'damage');
  const primaryHeal = entry.effects.find((fx) => fx.type === 'heal');
  const diePrefix = t('homebrew.chips.diePrefix');
  const resKey = entry.check.resistance ?? 'target_number';
  const targetText =
    resKey === 'target_number' && entry.check.targetNumber !== undefined
      ? t('homebrew.chips.tnShort', { tn: entry.check.targetNumber })
      : t(`homebrew.resistanceShort.${resKey}`);

  const isPowerCheck = entry.check.kind === 'power';
  const skillKey = !isPowerCheck ? (entry.skillKey ?? entry.check.skill) : undefined;
  const modifyProbeEffect = entry.effects.find((fx) => fx.type === 'modify_probe');
  const specBonus =
    entry.check.specializationAllowed && modifyProbeEffect?.type === 'modify_probe'
      ? Math.min(2, Math.max(0, modifyProbeEffect.bonus))
      : 0;
  const checkTerms: string[] = [diePrefix];
  if (entry.check.attribute) {
    checkTerms.push(entry.check.attribute);
  }
  if (skillKey) {
    checkTerms.push(skillKey);
  }
  checkTerms.push(
    isPowerCheck ? t('homebrew.chips.globalEbShort') : t('homebrew.chips.ebShort'),
  );
  if (specBonus > 0 && modifyProbeEffect?.type === 'modify_probe') {
    checkTerms.push(
      modifyProbeEffect.situational
        ? t('homebrew.chips.specBonusSituationalShort', { bonus: specBonus })
        : t('homebrew.chips.specBonusShort', { bonus: specBonus }),
    );
  }
  const checkFormula = `${checkTerms.join(' + ')} ${t('homebrew.chips.vs')} ${targetText}`;
  const limitText = entry.cost.limitLabel.trim();

  return (
    <div className="flex min-w-0 flex-wrap gap-1.5" data-homebrew-rule-chips>
      {showLimit && limitText ? (
        <span className="inline-flex max-w-full items-center gap-1 rounded border border-border bg-secondary px-2 py-1 font-mono text-[11px] font-medium leading-snug text-foreground">
          <Clock className="size-3.5 shrink-0 text-primary" aria-hidden />
          <span className="min-w-0 whitespace-normal break-words">{limitText}</span>
        </span>
      ) : null}

      {entry.check.kind !== 'none' ? (
        <span className="inline-flex max-w-full items-start gap-1 rounded border border-primary/35 bg-primary/10 px-2 py-1 font-mono text-[11px] font-semibold leading-snug text-foreground">
          <DiceSix className="mt-0.5 size-3.5 shrink-0 text-primary" aria-hidden />
          <span className="min-w-0 whitespace-normal break-words">{checkFormula}</span>
        </span>
      ) : null}

      {primaryDamage && primaryDamage.type === 'damage' ? (
        <span className="inline-flex max-w-full items-center gap-1 rounded border border-accent/40 bg-accent/10 px-2 py-1 font-mono text-[11px] font-semibold leading-snug text-foreground">
          <Flame className="size-3.5 shrink-0 text-accent" aria-hidden />
          <span className="min-w-0 whitespace-normal break-words">{primaryDamage.formula}</span>
          {!compact && primaryDamage.doubleDiceOnlyOnCrit ? (
            <span className="text-[10px] text-accent">· {t('homebrew.chips.critDice')}</span>
          ) : null}
        </span>
      ) : null}

      {primaryHeal && primaryHeal.type === 'heal' ? (
        <span className="inline-flex max-w-full items-center gap-1 rounded border border-primary/40 bg-primary/10 px-2 py-1 font-mono text-[11px] font-semibold leading-snug text-foreground">
          <Heart className="size-3.5 shrink-0 text-primary" aria-hidden />
          <span className="min-w-0 whitespace-normal break-words">+{primaryHeal.formula}</span>
        </span>
      ) : null}

      {!compact ? (
        <span className="inline-flex max-w-full items-center gap-1 rounded border border-border bg-card px-2 py-1 font-mono text-[11px] leading-snug text-muted-foreground">
          <Crosshair className="size-3.5 shrink-0" aria-hidden />
          <span className="min-w-0 whitespace-normal break-words">
            {t(`homebrew.targetGroup.${entry.target.group}`)} · {entry.target.rangeLabel}
          </span>
        </span>
      ) : (
        <span className="inline-flex max-w-full items-center gap-1 rounded border border-border bg-card px-2 py-1 font-mono text-[11px] leading-snug text-muted-foreground">
          <Target className="size-3.5 shrink-0" aria-hidden />
          <span className="min-w-0 whitespace-normal break-words">{entry.target.rangeLabel}</span>
        </span>
      )}

      {entry.gates.magicMin > 0 ? (
        <span className="inline-flex max-w-full items-center gap-1 rounded border border-border bg-muted px-2 py-1 font-mono text-[11px] leading-snug text-muted-foreground">
          <Sparkle className="size-3 shrink-0" aria-hidden />
          <span>{t('homebrew.chips.magicGate', { min: entry.gates.magicMin })}</span>
        </span>
      ) : null}

      {entry.gates.technologyMin > 0 ? (
        <span className="inline-flex max-w-full items-center gap-1 rounded border border-border bg-muted px-2 py-1 font-mono text-[11px] leading-snug text-muted-foreground">
          <Gear className="size-3 shrink-0" aria-hidden />
          <span>{t('homebrew.chips.techGate', { min: entry.gates.technologyMin })}</span>
        </span>
      ) : null}
    </div>
  );
}
