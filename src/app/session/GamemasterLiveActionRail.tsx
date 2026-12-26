/**
 * GamemasterLiveActionRail — Bottom actions and encounter controls rail for GM Live.
 */
import type { ReactNode } from 'react';

export function GamemasterLiveActionRail({
  paletteSlot,
  encounterSlot,
}: {
  readonly paletteSlot: ReactNode;
  readonly encounterSlot: ReactNode;
}) {
  return (
    <>
      <p className="mb-2 px-1 text-xs font-medium text-muted-foreground">
        Actions & Encounter-Steuerung
      </p>
      {paletteSlot}
      {encounterSlot}
    </>
  );
}
