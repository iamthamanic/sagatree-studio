/**
 * GamemasterLiveMobileRail — Phone-width bottom rail switcher for GM Live rails.
 */
import type { ReactNode } from 'react';
import { useLocale } from '../../lib/i18n';
import { Button } from '../../shared/ui/button';

export function GamemasterLiveMobileRail({
  mobileSection,
  onSelectSection,
  rightRail,
  leftNav,
  actionRail,
}: {
  readonly mobileSection: 'dice' | 'nav' | 'actions';
  readonly onSelectSection: (section: 'dice' | 'nav' | 'actions') => void;
  readonly rightRail: ReactNode;
  readonly leftNav: ReactNode;
  readonly actionRail: ReactNode;
}) {
  const { t } = useLocale();
  return (
    <div className="max-h-[55vh] overflow-y-auto" data-gm-mobile-bottom-rail="v1">
      <div
        className="sticky top-0 z-10 flex flex-wrap gap-1 border-b border-border bg-card p-2"
        role="group"
        aria-label={t('sagaSession.live.mobileSectionsAria')}
      >
        {(
          [
            ['dice', t('sagaSession.live.mobileDiceTab')],
            ['nav', t('sagaSession.live.adventureHeading')],
            ['actions', t('sagaSession.live.mobileActionsTab')],
          ] as const
        ).map(([key, label]) => (
          <Button
            key={key}
            type="button"
            size="sm"
            variant={mobileSection === key ? 'default' : 'outline'}
            className="min-h-11 flex-1 basis-[5.5rem] text-xs"
            aria-pressed={mobileSection === key}
            onClick={() => onSelectSection(key)}
          >
            {label}
          </Button>
        ))}
      </div>
      {mobileSection === 'dice'
        ? rightRail
        : mobileSection === 'nav'
          ? leftNav
          : actionRail}
    </div>
  );
}
