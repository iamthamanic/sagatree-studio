/**
 * SpeciesTraitIcons — B2-Opt woodcut/stencil SVG icons for all 14 species traits & 29 sub-options.
 * Location: src/shared/ui/icons/SpeciesTraitIcons.tsx
 *
 * Layered-frontend rule: zero imports from `src/domains/`, `src/infrastructure/`, or `src/app/`.
 * Paths live in `species-trait-icon-paths.json` (each entry <= 1,024 B gzipped, raw SVG <= 2,200 B).
 */
import { forwardRef, type SVGProps } from 'react';
import { cn } from '../utils';
import rawSpeciesTraitIconPaths from './species-trait-icon-paths.json';

export const SPECIES_TRAIT_ICON_PATHS: Readonly<Record<string, string>> = Object.freeze(
  rawSpeciesTraitIconPaths as Record<string, string>,
);

/** Clean B2-Opt geometric rune-diamond fallback used only for unknown custom trait/option keys. */
export const FALLBACK_SPECIES_TRAIT_ICON_PATH =
  'm48 12l10 26 26 10-26 10-10 26-10-26-26-10 26-10zm0 16l-6 14-14 6 14 6 6 14 6-14 14-6-14-6zm0 10l4 10-4 10-4-10zm0-29l3 8h-6zm0 78l3-8h-6zm-43-39l8-3v6zm86 0l-8-3v6z';

export function getSpeciesTraitIconPath(iconKey?: string | null): string | undefined {
  if (!iconKey || !Object.hasOwn(SPECIES_TRAIT_ICON_PATHS, iconKey)) return undefined;
  const path = SPECIES_TRAIT_ICON_PATHS[iconKey];
  return typeof path === 'string' && path.length > 0 ? path : undefined;
}

export function hasSpeciesTraitIcon(iconKey?: string | null): boolean {
  return getSpeciesTraitIconPath(iconKey) !== undefined;
}

export interface SpeciesTraitSvgIconProps extends Omit<SVGProps<SVGSVGElement>, 'children'> {
  iconKey?: string | null;
}

export const SpeciesTraitSvgIcon = forwardRef<SVGSVGElement, SpeciesTraitSvgIconProps>(
  function SpeciesTraitSvgIcon(
    { iconKey, className, role, 'aria-hidden': ariaHidden, focusable, ...props },
    ref,
  ) {
    const customPath = getSpeciesTraitIconPath(iconKey);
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
        data-species-trait-icon={iconKey || 'fallback'}
        data-species-trait-icon-fallback={isFallback ? 'true' : undefined}
        role={hasLabel ? 'img' : role}
        aria-hidden={ariaHidden ?? (hasLabel ? undefined : true)}
        focusable={focusable ?? 'false'}
        className={cn('shrink-0', className)}
      >
        <path d={customPath ?? FALLBACK_SPECIES_TRAIT_ICON_PATH} />
      </svg>
    );
  },
);

export interface SpeciesTraitEmblemProps {
  traitKey?: string | null;
  selected?: boolean;
  unavailable?: boolean;
  size?: 'sm' | 'md';
  className?: string;
  'aria-label'?: string;
}

export function SpeciesTraitEmblem({
  traitKey,
  selected = false,
  unavailable = false,
  size = 'md',
  className,
  'aria-label': ariaLabel,
}: SpeciesTraitEmblemProps) {
  const hasLabel = Boolean(ariaLabel);
  const sizeClass =
    size === 'sm' ? 'h-9 w-9 min-h-9 min-w-9 shrink-0' : 'h-10 w-10 min-h-10 min-w-10 shrink-0';
  const iconSizeClass = size === 'sm' ? 'h-5 w-5' : 'h-6 w-6';

  const stateClass = selected
    ? 'border-primary bg-primary text-primary-foreground'
    : unavailable
      ? 'border-border/70 bg-muted/40 text-muted-foreground opacity-70'
      : 'border-border bg-secondary text-primary dark:text-[#5CD0E3] group-hover:border-accent group-hover:bg-accent/15 group-hover:text-[#8A5A0B] dark:group-hover:text-accent group-focus-visible:border-accent group-focus-visible:bg-accent/15 group-focus-visible:text-[#8A5A0B] dark:group-focus-visible:text-accent';

  return (
    <span
      data-species-trait-emblem=""
      role={hasLabel ? 'img' : undefined}
      aria-label={ariaLabel}
      aria-hidden={hasLabel ? undefined : true}
      className={cn(
        'inline-flex items-center justify-center rounded-md border transition-colors shadow-none',
        sizeClass,
        stateClass,
        className,
      )}
    >
      <SpeciesTraitSvgIcon iconKey={traitKey} className={iconSizeClass} />
    </span>
  );
}

export interface SpeciesTraitOptionEmblemProps {
  optionKey?: string | null;
  selected?: boolean;
  className?: string;
  'aria-label'?: string;
}

export function SpeciesTraitOptionEmblem({
  optionKey,
  selected = false,
  className,
  'aria-label': ariaLabel,
}: SpeciesTraitOptionEmblemProps) {
  const hasLabel = Boolean(ariaLabel);

  return (
    <span
      data-species-trait-option-emblem=""
      role={hasLabel ? 'img' : undefined}
      aria-label={ariaLabel}
      aria-hidden={hasLabel ? undefined : true}
      className={cn(
        'inline-flex h-5 w-5 shrink-0 items-center justify-center transition-colors',
        selected
          ? 'text-primary dark:text-[#5CD0E3]'
          : 'text-primary dark:text-[#5CD0E3] group-hover/option:text-[#8A5A0B] dark:group-hover/option:text-accent group-focus/option:text-[#8A5A0B] dark:group-focus/option:text-accent group-data-[highlighted]/option:text-[#8A5A0B] dark:group-data-[highlighted]/option:text-accent',
        className,
      )}
    >
      <SpeciesTraitSvgIcon iconKey={optionKey} className="size-[18px] text-current" />
    </span>
  );
}
