/**
 * GamemasterLiveActionRail — Bottom actions and encounter controls rail for GM Live.
 */
import type { ReactNode } from 'react';
import { useLocale } from '../../lib/i18n';

export function GamemasterLiveActionRail({
  paletteSlot,
  encounterSlot,
}: {
  readonly paletteSlot: ReactNode;
  readonly encounterSlot: ReactNode;
}) {
  const { t } = useLocale();
  return (
    <>
      <p className="mb-2 px-1 text-xs font-medium text-muted-foreground">
        {t('sagaSession.live.actionRailHeading')}
      </p>
      {paletteSlot}
      {encounterSlot}
    </>
  );
}
