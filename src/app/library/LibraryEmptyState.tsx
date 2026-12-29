/**
 * LibraryEmptyState — Reusable empty state for Library entity tabs.
 * Location: src/app/library/LibraryEmptyState.tsx
 */
import type { ComponentType } from 'react';
import { CircleNotch, Plus } from '@phosphor-icons/react';
import { Button } from '../../shared/ui/button';

export function LibraryTabSpinner() {
  return (
    <div className="flex items-center justify-center py-12">
      <CircleNotch className="h-8 w-8 animate-spin text-muted-foreground" aria-hidden />
    </div>
  );
}

export interface LibraryEmptyStateProps {
  readonly icon: ComponentType<{ className?: string; 'aria-hidden'?: boolean | 'true' | 'false' }>;
  readonly message: string;
  readonly ctaLabel?: string;
  readonly onCta?: () => void;
  readonly ctaButtonClassName?: string;
  readonly ctaDataAttr?: boolean;
}

export function LibraryEmptyState({
  icon: Icon,
  message,
  ctaLabel,
  onCta,
  ctaButtonClassName,
  ctaDataAttr,
}: LibraryEmptyStateProps) {
  return (
    <div className="py-12 text-center">
      <Icon className="mx-auto mb-4 h-12 w-12 text-muted-foreground" aria-hidden />
      <p className="mb-4 text-muted-foreground">{message}</p>
      {ctaLabel && onCta ? (
        <Button
          className={ctaButtonClassName}
          onClick={onCta}
          {...(ctaDataAttr ? { 'data-library-saga-create': true } : {})}
        >
          <Plus className="mr-2 h-4 w-4" aria-hidden />
          {ctaLabel}
        </Button>
      ) : null}
    </div>
  );
}
