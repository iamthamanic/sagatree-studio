/**
 * AbilityIcon & AbilityEmblem — B2-Opt woodcut/stencil RPG ability icons (`viewBox="0 0 96 96"`).
 * Location: src/shared/ui/icons/AbilityIcon.tsx
 *
 * Layered-frontend rule: zero imports from `src/domains/`, `src/infrastructure/`, or `src/app/`.
 * Paths live in `ability-icon-paths.json` (each entry <= 1,024 B gzipped, raw SVG <= 2,200 B).
 */
import { forwardRef, type CSSProperties, type SVGProps } from 'react';
import { cn } from '../utils';
import rawAbilityIconPaths from './ability-icon-paths.json';

export const ABILITY_ICON_PATHS: Readonly<Record<string, string>> = Object.freeze(
  rawAbilityIconPaths as Record<string, string>,
);

/** Vertically centered B2-Opt fallback glyph (faceted rune diamond) used only for unknown custom Homebrew IDs. */
export const FALLBACK_ABILITY_ICON_PATH =
  'm48 12l10 26 26 10-26 10-10 26-10-26-26-10 26-10zm0 16l-6 14-14 6 14 6 6 14 6-14 14-6-14-6zm0 10l4 10-4 10-4-10zm0-29l3 8h-6zm0 78l3-8h-6zm-43-39l8-3v6zm86 0l-8-3v6z';

export type AbilityIconSourceKind = 'archetype' | 'essence' | 'custom';

const ARCHETYPE_SOURCE_KEYS = new Set([
  'fighter',
  'thinker',
  'healer',
  'rebel',
  'diplomat',
  'kämpfer',
  'denker',
  'heiler',
  'rebell',
]);

const ESSENCE_SOURCE_KEYS = new Set([
  'physical',
  'mental',
  'spiritual',
  'technological',
  'bound',
  'körperlich',
  'spirituell',
  'technologisch',
  'gebunden',
]);

/**
 * Classifies an ability source as archetype, essence, or custom.
 * Supports both English catalog keys (`catalog-v01.data.json`) and German keys
 * (`sagatree-core-catalog-v0.1.generated.ts`).
 */
export function resolveAbilitySourceKind(
  source?: string | null,
  sourceType?: AbilityIconSourceKind | string | null,
): AbilityIconSourceKind {
  if (sourceType === 'archetype' || sourceType === 'essence') return sourceType;
  if (source) {
    const normalized = source.trim().toLowerCase();
    if (ARCHETYPE_SOURCE_KEYS.has(normalized)) return 'archetype';
    if (ESSENCE_SOURCE_KEYS.has(normalized)) return 'essence';
  }
  return 'custom';
}

export function getAbilityIconPath(abilityId?: string | null): string | undefined {
  if (!abilityId || !Object.hasOwn(ABILITY_ICON_PATHS, abilityId)) return undefined;
  const path = ABILITY_ICON_PATHS[abilityId];
  return typeof path === 'string' && path.length > 0 ? path : undefined;
}

export function hasAbilityIcon(abilityId?: string | null): boolean {
  return getAbilityIconPath(abilityId) !== undefined;
}

// Outer 7px chamfer, inner 6.41px chamfer compensates for diagonal 1px border offset (7 - 0.59 ≈ 6.41).
const OCTAGON_OUTER_CLIP_STYLE: CSSProperties = {
  clipPath:
    'polygon(7px 0, calc(100% - 7px) 0, 100% 7px, 100% calc(100% - 7px), calc(100% - 7px) 100%, 7px 100%, 0 calc(100% - 7px), 0 7px)',
};

const OCTAGON_INNER_CLIP_STYLE: CSSProperties = {
  clipPath:
    'polygon(6.41px 0, calc(100% - 6.41px) 0, 100% 6.41px, 100% calc(100% - 6.41px), calc(100% - 6.41px) 100%, 6.41px 100%, 0 calc(100% - 6.41px), 0 6.41px)',
};

export interface AbilityIconProps extends Omit<SVGProps<SVGSVGElement>, 'children'> {
  abilityId?: string | null;
}

export const AbilityIcon = forwardRef<SVGSVGElement, AbilityIconProps>(function AbilityIcon(
  { abilityId, className, role, 'aria-hidden': ariaHidden, focusable, ...props },
  ref,
) {
  const customPath = getAbilityIconPath(abilityId);
  const isFallback = customPath === undefined;
  const hasLabel = Boolean(props['aria-label'] || props['aria-labelledby']);

  return (
    <svg
      ref={ref}
      {...props}
      viewBox="0 0 96 96"
      fill="currentColor"
      fillRule="evenodd"
      clipRule="evenodd"
      stroke="none"
      data-saga-icon="true"
      data-ability-icon={abilityId || 'fallback'}
      data-ability-icon-fallback={isFallback ? 'true' : undefined}
      role={hasLabel ? 'img' : role}
      aria-hidden={ariaHidden ?? (hasLabel ? undefined : true)}
      focusable={focusable ?? 'false'}
      className={cn('shrink-0', className)}
    >
      <path d={customPath ?? FALLBACK_ABILITY_ICON_PATH} />
    </svg>
  );
});

export interface AbilityEmblemProps {
  abilityId?: string | null;
  source?: string | null;
  sourceType?: AbilityIconSourceKind | string | null;
  rank?: number;
  selected?: boolean;
  locked?: boolean;
  /** Compact `sm` (36×36) must only sit inside a >= 44px interactive wrapper. */
  size?: 'sm' | 'md';
  className?: string;
  'aria-label'?: string;
}

export function clampAbilityRankPips(rank?: number): number {
  if (typeof rank !== 'number' || !Number.isFinite(rank) || rank <= 0) return 0;
  return Math.min(5, Math.max(1, Math.round(rank)));
}

export function AbilityEmblem({
  abilityId,
  source,
  sourceType,
  rank,
  selected = false,
  locked = false,
  size = 'md',
  className,
  'aria-label': ariaLabel,
}: AbilityEmblemProps) {
  const sourceKind = resolveAbilitySourceKind(source, sourceType);
  const pipCount = clampAbilityRankPips(rank);
  const hasLabel = Boolean(ariaLabel);

  // High-contrast theme-safe glyph colors: Light `#0A7385` / `#7F5109` hover, Dark `#5CD0E3` / `#DBA038` hover.
  const iconColorClass = selected
    ? 'text-primary-foreground'
    : locked
      ? 'text-muted-foreground opacity-70'
      : 'text-primary dark:text-[#5CD0E3] group-hover:text-[#7F5109] dark:group-hover:text-accent group-focus-visible:text-[#7F5109] dark:group-focus-visible:text-accent';

  const sizeClass =
    size === 'sm' ? 'h-9 w-9 min-h-9 min-w-9 shrink-0' : 'h-11 w-11 min-h-11 min-w-11 shrink-0';
  const iconSizeClass = cn(
    size === 'sm' ? 'h-5 w-5' : 'h-[26px] w-[26px]',
    pipCount > 0 && '-translate-y-[2px]',
  );

  const pipSizeClass = pipCount >= 4 ? 'h-[3px] w-[3px]' : 'h-1 w-1';
  const pipGapClass = size === 'sm' && pipCount >= 4 ? 'gap-[1.5px]' : 'gap-[2px]';
  const pipColorClass = selected
    ? 'bg-primary-foreground/90'
    : locked
      ? 'bg-muted-foreground/60'
      : 'bg-[#8A5A0B] dark:bg-accent';
  const pipPositionClass =
    sourceKind === 'archetype'
      ? size === 'sm' && pipCount >= 4
        ? 'bottom-[3px] right-[8px]'
        : 'bottom-[3px] right-[7px]'
      : 'bottom-[3px] right-[4px]';

  const pips =
    pipCount > 0 ? (
      <span
        aria-hidden="true"
        className={cn('pointer-events-none absolute flex items-center', pipGapClass, pipPositionClass)}
      >
        {Array.from({ length: pipCount }, (_, idx) => (
          <span key={idx} className={cn('rounded-[1px]', pipSizeClass, pipColorClass)} />
        ))}
      </span>
    ) : null;

  if (sourceKind === 'archetype') {
    const outerBg = selected
      ? 'bg-primary'
      : locked
        ? 'bg-border/70'
        : 'bg-border group-hover:bg-accent group-focus-visible:bg-accent';
    // Keep inner base surface opaque so outer hover gold border never bleeds through.
    const innerBaseBg = selected ? 'bg-primary' : locked ? 'bg-muted' : 'bg-secondary';
    const innerTintBg =
      !selected && !locked
        ? 'group-hover:bg-accent/10 group-focus-visible:bg-accent/10'
        : '';

    return (
      <span
        data-ability-emblem=""
        data-ability-source-kind={sourceKind}
        data-ability-rank={pipCount || undefined}
        role={hasLabel ? 'img' : undefined}
        aria-label={ariaLabel}
        aria-hidden={hasLabel ? undefined : true}
        style={OCTAGON_OUTER_CLIP_STYLE}
        className={cn(
          'relative inline-flex items-center justify-center p-px transition-colors shadow-none',
          sizeClass,
          outerBg,
          className,
        )}
      >
        <span
          style={OCTAGON_INNER_CLIP_STYLE}
          className={cn('relative flex h-full w-full items-center justify-center', innerBaseBg)}
        >
          <span
            className={cn(
              'relative flex h-full w-full items-center justify-center transition-colors',
              innerTintBg,
              iconColorClass,
            )}
          >
            <AbilityIcon abilityId={abilityId} className={iconSizeClass} />
            {pips}
          </span>
        </span>
      </span>
    );
  }

  const badgeClass =
    sourceKind === 'essence'
      ? selected
        ? 'rounded-[10px] border border-primary bg-primary'
        : locked
          ? 'rounded-[10px] border border-border/70 bg-muted/40'
          : 'rounded-[10px] border border-primary bg-primary/15 group-hover:border-accent group-hover:bg-accent/10 group-focus-visible:border-accent group-focus-visible:bg-accent/10'
      : selected
        ? 'rounded-md border border-primary bg-primary'
        : locked
          ? 'rounded-md border border-border/70 bg-muted/40'
          : 'rounded-md border border-border bg-secondary group-hover:border-accent group-hover:bg-accent/10 group-focus-visible:border-accent group-focus-visible:bg-accent/10';

  return (
    <span
      data-ability-emblem=""
      data-ability-source-kind={sourceKind}
      data-ability-rank={pipCount || undefined}
      role={hasLabel ? 'img' : undefined}
      aria-label={ariaLabel}
      aria-hidden={hasLabel ? undefined : true}
      className={cn(
        'relative inline-flex items-center justify-center transition-colors shadow-none',
        sizeClass,
        badgeClass,
        iconColorClass,
        className,
      )}
    >
      <AbilityIcon abilityId={abilityId} className={iconSizeClass} />
      {pips}
    </span>
  );
}
