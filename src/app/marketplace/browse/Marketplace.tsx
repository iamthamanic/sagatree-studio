/**
 * Marketplace — Studio hub to SagaTree.net (external commerce).
 * Location: src/app/marketplace/browse/Marketplace.tsx
 *
 * Embedding sagatree.net is blocked (frame-ancestors none / X-Frame-Options DENY).
 * Studio keeps chrome + Aiberto; commerce opens in the system browser.
 * In-app paid purchase stays honesty-deferred (#493).
 */
import { ArrowSquareOut, Storefront } from '@phosphor-icons/react';
import { Button } from '../../../shared/ui/button';
import {
  marketplacePaidActionEnabled,
  marketplacePaidCtaLabelDe,
} from '../../../domains/session/contracts/production-ux-integrity';
import { useLocale } from '../../../lib/i18n';

export const SAGATREE_NET_URL = 'https://sagatree.net';

export function Marketplace() {
  const { locale, t } = useLocale();
  const openHub = () => {
    window.open(SAGATREE_NET_URL, '_blank', 'noopener,noreferrer');
  };

  // Honesty gate: Studio never pretends paid in-app checkout is live.
  const samplePaidPrice = 1;
  const paidDeferredEnabled = marketplacePaidActionEnabled(samplePaidPrice);
  const paidDeferredLabel = !paidDeferredEnabled
    ? locale === 'de'
      ? marketplacePaidCtaLabelDe(samplePaidPrice)
      : t('library.marketplace.paidDeferred')
    : t('library.marketplace.openHub');

  return (
    <div
      className="flex h-full min-h-0 w-full items-center justify-center p-6"
      data-marketplace-hub
      data-au-surface="marketplace"
    >
      <div className="flex w-full max-w-lg flex-col items-center gap-6 text-center">
        <div
          className="flex size-16 items-center justify-center rounded-xl border border-border bg-card text-primary"
          aria-hidden
        >
          <Storefront className="size-8" weight="regular" />
        </div>
        <div className="space-y-2">
          <h1 className="text-2xl font-bold text-foreground">{t('library.marketplace.title')}</h1>
          <p className="text-sm text-muted-foreground">
            {t('library.marketplace.subtitle')}
          </p>
        </div>
        <Button
          type="button"
          size="lg"
          className="min-h-12 w-full max-w-sm gap-2 text-base"
          onClick={openHub}
          data-marketplace-open-hub
        >
          <ArrowSquareOut className="size-5 shrink-0" aria-hidden />
          {t('library.marketplace.openHub')}
        </Button>
        <Button
          type="button"
          variant="outline"
          className="h-auto min-h-11 w-full max-w-sm whitespace-normal py-2.5 text-center"
          disabled={!paidDeferredEnabled}
          data-paid-deferred
          aria-disabled={!paidDeferredEnabled}
          title={paidDeferredLabel}
        >
          {paidDeferredLabel}
        </Button>
        <p className="text-xs text-muted-foreground" data-marketplace-hub-url>
          {SAGATREE_NET_URL}
        </p>
      </div>
    </div>
  );
}
