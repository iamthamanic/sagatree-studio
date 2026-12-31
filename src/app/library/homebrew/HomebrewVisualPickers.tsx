/**
 * HomebrewVisualPickers — Accessible matte visual radio-group pickers replacing native dropdowns (HB-03).
 * Location: src/app/library/homebrew/HomebrewVisualPickers.tsx
 */
import {
  ArrowsClockwise,
  BookOpen,
  Brain,
  CheckCircle,
  Compass,
  Crosshair,
  Flask,
  Footprints,
  GraduationCap,
  Hand,
  Heart,
  Lightning,
  Prohibit,
  Shield,
  ShieldWarning,
  Sparkle,
  Sword,
  Target,
  TreasureChest,
  User,
  Users,
  type Icon as PhosphorIcon,
} from '@phosphor-icons/react';
import type {
  HomebrewActionType,
  HomebrewCheckKind,
  HomebrewEntryKind,
  HomebrewResistanceKey,
  HomebrewTargetGroup,
} from '../../../domains/homebrew';
import { useLocale } from '../../../lib/i18n';
import { RANK_MIN_LEVELS, RANK_ROMAN } from './homebrewUiHelpers';

const RANK_OPTIONS = [1, 2, 3, 4, 5] as const;

function cardClasses(active: boolean): string {
  return active
    ? 'border-primary bg-primary text-primary-foreground'
    : 'border-border bg-secondary/40 text-foreground hover:border-accent hover:bg-accent/10 hover:text-[#7F5109] dark:hover:text-accent';
}

function pillClasses(active: boolean): string {
  return active
    ? 'border-primary bg-primary text-primary-foreground'
    : 'border-border bg-card text-foreground hover:border-accent hover:bg-accent/10 hover:text-[#7F5109] dark:hover:text-accent';
}

const ENTRY_KIND_OPTIONS: ReadonlyArray<{
  readonly value: 'ability' | 'specialization' | 'item_rule';
  readonly icon: PhosphorIcon;
}> = [
  { value: 'ability', icon: Sparkle },
  { value: 'specialization', icon: GraduationCap },
  { value: 'item_rule', icon: TreasureChest },
];

export function EntryKindPicker({
  value,
  ariaLabel,
  onChange,
}: {
  readonly value: HomebrewEntryKind;
  readonly ariaLabel: string;
  readonly onChange: (next: HomebrewEntryKind) => void;
}) {
  const { t } = useLocale();
  return (
    <div className="@container">
      <div
        role="radiogroup"
        aria-label={ariaLabel}
        className="grid grid-cols-1 gap-2 @[34rem]:grid-cols-3"
      >
        {ENTRY_KIND_OPTIONS.map(({ value: opt, icon: Icon }) => {
          const active = value === opt;
          return (
            <button
              key={opt}
              type="button"
              role="radio"
              aria-checked={active}
              data-homebrew-kind-option={opt}
              onClick={() => onChange(opt)}
              className={`flex min-h-11 min-w-0 items-start gap-2.5 overflow-hidden rounded-md border px-3 py-2 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${cardClasses(active)}`}
            >
              <Icon className="mt-0.5 size-4 shrink-0" aria-hidden />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-bold leading-tight">
                  {t(`homebrew.kind.${opt}`)}
                </span>
                <span
                  className={`block break-words text-[11px] leading-snug ${
                    active ? 'text-primary-foreground/85' : 'text-muted-foreground'
                  }`}
                >
                  {t(`homebrew.kindSub.${opt}`)}
                </span>
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

export function RankTierPicker({
  value,
  ariaLabel,
  onChange,
}: {
  readonly value: number;
  readonly ariaLabel: string;
  readonly onChange: (rank: number) => void;
}) {
  const { t } = useLocale();
  return (
    <div className="@container">
      <div
        role="radiogroup"
        aria-label={ariaLabel}
        className="grid grid-cols-2 gap-1.5 @[19rem]:grid-cols-5"
      >
        {RANK_OPTIONS.map((rank) => {
          const active = value === rank;
          const minLv = RANK_MIN_LEVELS[rank] ?? 1;
          return (
            <button
              key={rank}
              type="button"
              role="radio"
              aria-checked={active}
              data-homebrew-rank-option={rank}
              onClick={() => onChange(rank)}
              className={`flex min-h-11 min-w-0 flex-col items-center justify-center gap-1 rounded-md border px-1 py-1.5 text-center transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${cardClasses(active)}`}
            >
              <span className="text-sm font-bold leading-none">{RANK_ROMAN[rank] ?? rank}</span>
              <span className="max-w-full truncate text-[11px] font-medium leading-tight">
                {t(`homebrew.rankName.${rank}`)}
              </span>
              <span
                className={`whitespace-nowrap rounded px-1.5 py-0.5 font-mono text-[10px] leading-none ${
                  active
                    ? 'bg-primary-foreground/20 text-primary-foreground'
                    : 'bg-muted text-muted-foreground'
                }`}
              >
                {t('homebrew.rankMinLevelShort', { level: minLv })}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

const ACTION_TYPE_OPTIONS: ReadonlyArray<{
  readonly value: Exclude<HomebrewActionType, 'passive'>;
  readonly icon: PhosphorIcon;
}> = [
  { value: 'main', icon: Lightning },
  { value: 'move', icon: Footprints },
  { value: 'interaction', icon: Hand },
  { value: 'reaction', icon: ShieldWarning },
  { value: 'exploration', icon: Compass },
];

export function ActionTypePicker({
  value,
  ariaLabel,
  onChange,
}: {
  readonly value: HomebrewActionType;
  readonly ariaLabel: string;
  readonly onChange: (next: HomebrewActionType) => void;
}) {
  const { t } = useLocale();
  return (
    <div role="radiogroup" aria-label={ariaLabel} className="flex flex-wrap gap-1.5">
      {ACTION_TYPE_OPTIONS.map(({ value: opt, icon: Icon }) => {
        const active = value === opt;
        return (
          <button
            key={opt}
            type="button"
            role="radio"
            aria-checked={active}
            data-homebrew-action-option={opt}
            onClick={() => onChange(opt)}
            className={`inline-flex min-h-11 items-center gap-1.5 rounded-md border px-3 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${pillClasses(active)}`}
          >
            <Icon className="size-4 shrink-0" aria-hidden />
            <span>{t(`homebrew.actionShort.${opt}`)}</span>
          </button>
        );
      })}
    </div>
  );
}

const TARGET_GROUP_OPTIONS: ReadonlyArray<{
  readonly value: HomebrewTargetGroup;
  readonly icon: PhosphorIcon;
}> = [
  { value: 'hostile_or_object', icon: Crosshair },
  { value: 'self_or_trigger', icon: User },
  { value: 'willing', icon: CheckCircle },
  { value: 'ally', icon: Users },
  { value: 'declared_plausible_target', icon: Target },
];

export function TargetGroupPicker({
  value,
  ariaLabel,
  onChange,
}: {
  readonly value: HomebrewTargetGroup;
  readonly ariaLabel: string;
  readonly onChange: (next: HomebrewTargetGroup) => void;
}) {
  const { t } = useLocale();
  return (
    <div role="radiogroup" aria-label={ariaLabel} className="flex flex-wrap gap-1.5">
      {TARGET_GROUP_OPTIONS.map(({ value: opt, icon: Icon }) => {
        const active = value === opt;
        return (
          <button
            key={opt}
            type="button"
            role="radio"
            aria-checked={active}
            data-homebrew-target-option={opt}
            onClick={() => onChange(opt)}
            className={`inline-flex min-h-11 items-center gap-1.5 rounded-md border px-3 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${pillClasses(active)}`}
          >
            <Icon className="size-4 shrink-0" aria-hidden />
            <span>{t(`homebrew.targetGroup.${opt}`)}</span>
          </button>
        );
      })}
    </div>
  );
}

const CHECK_KIND_OPTIONS: ReadonlyArray<{
  readonly value: HomebrewCheckKind;
  readonly icon: PhosphorIcon;
}> = [
  { value: 'none', icon: Prohibit },
  { value: 'power', icon: Sparkle },
  { value: 'skill', icon: BookOpen },
  { value: 'weapon', icon: Sword },
];

export function CheckKindPicker({
  value,
  ariaLabel,
  onChange,
}: {
  readonly value: HomebrewCheckKind;
  readonly ariaLabel: string;
  readonly onChange: (next: HomebrewCheckKind) => void;
}) {
  const { t } = useLocale();
  return (
    <div role="radiogroup" aria-label={ariaLabel} className="flex flex-wrap gap-1.5">
      {CHECK_KIND_OPTIONS.map(({ value: opt, icon: Icon }) => {
        const active = value === opt;
        return (
          <button
            key={opt}
            type="button"
            role="radio"
            aria-checked={active}
            data-homebrew-check-option={opt}
            onClick={() => onChange(opt)}
            className={`inline-flex min-h-11 items-center gap-1.5 rounded-md border px-3 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${pillClasses(active)}`}
          >
            <Icon className="size-4 shrink-0" aria-hidden />
            <span>{t(`homebrew.checkShort.${opt}`)}</span>
          </button>
        );
      })}
    </div>
  );
}

const RESISTANCE_OPTIONS: ReadonlyArray<{
  readonly value: HomebrewResistanceKey;
  readonly icon: PhosphorIcon;
}> = [
  { value: 'defense', icon: Shield },
  { value: 'body', icon: Heart },
  { value: 'reflex', icon: Lightning },
  { value: 'mind', icon: Brain },
  { value: 'maneuver', icon: ArrowsClockwise },
  { value: 'target_number', icon: Target },
];

export function ResistancePicker({
  value,
  ariaLabel,
  onChange,
}: {
  readonly value: HomebrewResistanceKey;
  readonly ariaLabel: string;
  readonly onChange: (next: HomebrewResistanceKey) => void;
}) {
  const { t } = useLocale();
  return (
    <div role="radiogroup" aria-label={ariaLabel} className="flex flex-wrap gap-1.5">
      {RESISTANCE_OPTIONS.map(({ value: opt, icon: Icon }) => {
        const active = value === opt;
        return (
          <button
            key={opt}
            type="button"
            role="radio"
            aria-checked={active}
            data-homebrew-resistance-option={opt}
            onClick={() => onChange(opt)}
            className={`inline-flex min-h-11 items-center gap-1.5 rounded-md border px-3 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${pillClasses(active)}`}
          >
            <Icon className="size-4 shrink-0" aria-hidden />
            <span>{t(`homebrew.resistanceShort.${opt}`)}</span>
          </button>
        );
      })}
    </div>
  );
}

export function StarterPackPicker({
  value,
  ariaLabel,
  onChange,
}: {
  readonly value: 'blank' | 'geisterjaeger';
  readonly ariaLabel: string;
  readonly onChange: (next: 'blank' | 'geisterjaeger') => void;
}) {
  const { t } = useLocale();
  const options = [
    {
      id: 'blank' as const,
      icon: Flask,
      titleKey: 'homebrew.create.starterBlank' as const,
      descKey: 'homebrew.create.starterBlankDesc' as const,
    },
    {
      id: 'geisterjaeger' as const,
      icon: Sparkle,
      titleKey: 'homebrew.create.starterGeisterjaeger' as const,
      descKey: 'homebrew.create.starterGeisterjaegerDesc' as const,
    },
  ] as const;
  return (
    <div role="radiogroup" aria-label={ariaLabel} className="grid gap-2 sm:grid-cols-2">
      {options.map(({ id, icon: Icon, titleKey, descKey }) => {
        const active = value === id;
        return (
          <button
            key={id}
            type="button"
            role="radio"
            aria-checked={active}
            data-homebrew-starter-option={id}
            onClick={() => onChange(id)}
            className={`flex min-h-11 items-start gap-2.5 rounded-lg border p-3 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${cardClasses(active)}`}
          >
            <Icon className="mt-0.5 size-5 shrink-0" aria-hidden />
            <span className="min-w-0 space-y-0.5">
              <span className="block text-sm font-bold leading-snug">{t(titleKey)}</span>
              <span
                className={`block text-xs leading-snug ${
                  active ? 'text-primary-foreground/85' : 'text-muted-foreground'
                }`}
              >
                {t(descKey)}
              </span>
            </span>
          </button>
        );
      })}
    </div>
  );
}
