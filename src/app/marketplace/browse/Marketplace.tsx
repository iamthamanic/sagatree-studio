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

export const SAGATREE_NET_URL = 'https://sagatree.net';

export function Marketplace() {
  const openHub = () => {
    window.open(SAGATREE_NET_URL, '_blank', 'noopener,noreferrer');
  };

  // Honesty gate: Studio never pretends paid in-app checkout is live.
  const samplePaidPrice = 1;
  const paidDeferredLabel = marketplacePaidCtaLabelDe(samplePaidPrice);
  const paidDeferredEnabled = marketplacePaidActionEnabled(samplePaidPrice);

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
          <h1 className="text-2xl font-bold text-foreground">Marktplatz</h1>
          <p className="text-sm text-muted-foreground">
            Vorlagen, Welten und Downloads findest du auf SagaTree.net. Der Handel läuft dort —
            Studio bleibt dein Arbeitsbereich.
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
          SagaTree.net im Browser öffnen
        </Button>
        <Button
          type="button"
          variant="outline"
          className="min-h-11 w-full max-w-sm"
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
