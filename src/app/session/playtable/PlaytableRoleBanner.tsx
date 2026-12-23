/**
 * PlaytableRoleBanner — Clear membership role notice when URL exceeds permissions (MP-U01 / #1360).
 * Location: src/app/session/playtable/PlaytableRoleBanner.tsx
 */
import { ShieldWarning } from '@phosphor-icons/react';

type PlaytableRoleBannerProps = {
  readonly message: string;
};

export function PlaytableRoleBanner({ message }: PlaytableRoleBannerProps) {
  return (
    <div
      role="status"
      data-playtable-role-banner="v1"
      className="flex items-center gap-2 border-b border-accent/40 bg-accent/15 px-3 py-2 text-xs font-medium text-foreground sm:px-4"
    >
      <ShieldWarning className="h-4 w-4 shrink-0 text-accent" weight="fill" aria-hidden="true" />
      <span>{message}</span>
    </div>
  );
}
