/**
 * AibertoHatchStep3 — Tier badge helper and Step 3 quick-check panels for AibertoHatchModal.
 */
import type { RefObject } from 'react';
import { CheckCircle, Info, WarningCircle } from '@phosphor-icons/react';
import { Button } from '../../../shared/ui/button';
import {
  getAibertoTierLabel,
  type AibertoTier,
} from '../../../domains/ai-providers/aiberto-tier-contract';
import {
  AIBERTO_LLM_PROVIDERS,
  type AibertoLlmProviderId,
} from '../../../domains/ai-providers';
import type { AibertoHardwareReport } from '../../../infrastructure/ai/aiberto-hardware-probe';
import type { useLocale } from '../../../lib/i18n';
import { AibertoMascot } from './AibertoMascot';
import { AibertoLlmProviderMark } from './AibertoLlmProviderMark';

const HATCH_CONNECT_PROVIDERS = AIBERTO_LLM_PROVIDERS.filter((p) => p.id !== 'ollama');

export function tierStatusBadge(
  tier: AibertoTier,
  report: AibertoHardwareReport | null,
  loading: boolean,
  t: ReturnType<typeof useLocale>['t'],
): { label: string; className: string } {
  if (tier === 'novice') {
    return {
      label: t('aiberto.hardware.statusReady'),
      className: 'border-primary/40 bg-primary/10 text-cyan-800 dark:text-cyan-300',
    };
  }
  if (loading || !report) {
    return {
      label: t('aiberto.hardware.checking'),
      className: 'border-border bg-muted/60 text-muted-foreground',
    };
  }
  if (tier === 'scholar') {
    if (report.scholar.status === 'ready') {
      return {
        label: t('aiberto.hardware.statusReady'),
        className: 'border-primary/40 bg-primary/10 text-cyan-800 dark:text-cyan-300',
      };
    }
    if (report.scholar.status === 'limited') {
      return {
        label: t('aiberto.hardware.statusLimited'),
        className: 'border-amber-600/40 bg-accent/15 text-amber-800 dark:text-accent',
      };
    }
    return {
      label: t('aiberto.hardware.statusUnsupported'),
      className: 'border-destructive/40 bg-destructive/10 text-red-700 dark:text-red-300',
    };
  }
  if (report.sage.status === 'ready') {
    return {
      label: t('aiberto.hardware.statusReady'),
      className: 'border-amber-600/40 bg-accent/15 text-amber-800 dark:text-accent',
    };
  }
  return {
    label: t('aiberto.hardware.statusSetupRequired'),
    className: 'border-border bg-muted/60 text-muted-foreground',
  };
}

function providerChipLabel(
  provider: (typeof AIBERTO_LLM_PROVIDERS)[number],
  t: ReturnType<typeof useLocale>['t'],
): string {
  if (provider.id === 'openai-compatible') return t('aiberto.hatch.chipOpenRouter');
  if (provider.id === 'ollama') return t('aiberto.hatch.chipLocal');
  return t('aiberto.hatch.chipApiKey');
}

export function AibertoHatchStep3Content({
  selectedTier,
  locale,
  t,
  hardwareReport,
  hardwareLoading,
  step3MascotRef,
  onSelectTier,
  onConnectProvider,
}: {
  selectedTier: AibertoTier;
  locale: ReturnType<typeof useLocale>['locale'];
  t: ReturnType<typeof useLocale>['t'];
  hardwareReport: AibertoHardwareReport | null;
  hardwareLoading: boolean;
  step3MascotRef: RefObject<HTMLDivElement | null>;
  onSelectTier: (tier: AibertoTier) => void;
  onConnectProvider: (providerId: AibertoLlmProviderId) => void;
}) {
  return (
    <>
      <div className="flex items-center gap-2">
        <div ref={step3MascotRef} className="shrink-0">
          <AibertoMascot open size="sm" chrome="bare" />
        </div>
        <div>
          <h3 className="text-base font-bold text-foreground">
            {t('aiberto.hatch.step3Title')} — {getAibertoTierLabel(selectedTier, locale)}
          </h3>
        </div>
      </div>

      {selectedTier === 'novice' ? (
        <div className="flex items-start gap-3 rounded-lg border border-primary/40 bg-primary/10 p-4">
          <CheckCircle size={22} weight="regular" className="mt-0.5 shrink-0 text-primary" aria-hidden />
          <div className="space-y-1 text-sm">
            <p className="font-semibold text-foreground">{t('aiberto.hatch.step3NoviceTitle')}</p>
            <p className="text-xs text-muted-foreground">{t('aiberto.hatch.step3NoviceBody')}</p>
          </div>
        </div>
      ) : null}

      {selectedTier === 'scholar' ? (
        <div className="space-y-3 rounded-lg border border-border bg-card p-4">
          <div className="flex items-start gap-2.5">
            {hardwareReport?.scholar.status === 'unsupported' ? (
              <WarningCircle size={20} weight="regular" className="mt-0.5 shrink-0 text-destructive" aria-hidden />
            ) : (
              <Info size={20} weight="regular" className="mt-0.5 shrink-0 text-primary" aria-hidden />
            )}
            <div className="space-y-1">
              <p className="text-sm font-semibold text-foreground">
                {t('aiberto.hatch.step3ScholarTitle')}
              </p>
              <p className="text-xs text-muted-foreground">
                {hardwareLoading || !hardwareReport
                  ? t('aiberto.hardware.checking')
                  : hardwareReport.scholar.status === 'ready'
                    ? t('aiberto.hatch.step3ScholarReady', {
                        model: hardwareReport.scholar.recommendedModel.displayName,
                        sizeMb: hardwareReport.scholar.recommendedModel.sizeMb,
                      })
                    : hardwareReport.scholar.status === 'limited'
                      ? t('aiberto.hatch.step3ScholarLimited', {
                          model: hardwareReport.scholar.recommendedModel.displayName,
                        })
                      : t('aiberto.hatch.step3ScholarUnsupported')}
              </p>
            </div>
          </div>
          {hardwareReport ? (
            <dl className="grid grid-cols-2 gap-2 rounded-md border border-border/70 bg-muted/30 p-2.5 text-xs">
              <div>
                <dt className="text-muted-foreground">{t('aiberto.hardware.gpuLabel')}</dt>
                <dd className="font-semibold text-foreground">
                  {hardwareReport.snapshot.hasWebGpu && hardwareReport.snapshot.hasAdapter
                    ? t('aiberto.hardware.gpuAvailable')
                    : t('aiberto.hardware.gpuMissing')}
                </dd>
              </div>
              <div>
                <dt className="text-muted-foreground">{t('aiberto.hardware.f16Label')}</dt>
                <dd className="font-semibold text-foreground">
                  {hardwareReport.snapshot.shaderF16
                    ? t('aiberto.hardware.yes')
                    : t('aiberto.hardware.no')}
                </dd>
              </div>
            </dl>
          ) : null}
          {hardwareReport?.scholar.status === 'unsupported' ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-10"
              onClick={() => onSelectTier('novice')}
            >
              {t('aiberto.scholar.switchToNovice')}
            </Button>
          ) : null}
        </div>
      ) : null}

      {selectedTier === 'sage' ? (
        <div className="space-y-3">
          <div className="space-y-1">
            <p className="text-sm font-semibold text-foreground">
              {t('aiberto.hatch.step3SageTitle')}
            </p>
            <p className="text-xs text-muted-foreground">
              {t('aiberto.hatch.step3SageBody')}
            </p>
          </div>
          <ul
            className="grid grid-cols-2 gap-2 sm:grid-cols-3"
            aria-label={t('aiberto.hatch.step3ProvidersAria')}
          >
            {HATCH_CONNECT_PROVIDERS.map((provider) => (
              <li key={provider.id} className="flex">
                <button
                  type="button"
                  className="flex min-h-14 w-full flex-col items-center justify-center gap-1 rounded-lg border border-border bg-card p-2 text-center transition-colors hover:border-accent/60 hover:bg-accent/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                  onClick={() => onConnectProvider(provider.id)}
                  data-aiberto-connect-provider={provider.id}
                  aria-label={provider.displayName}
                >
                  <AibertoLlmProviderMark id={provider.id} />
                  <span className="text-xs font-semibold text-foreground">{provider.shortLabel}</span>
                  <span className="text-[10px] text-muted-foreground">
                    {providerChipLabel(provider, t)}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </>
  );
}
