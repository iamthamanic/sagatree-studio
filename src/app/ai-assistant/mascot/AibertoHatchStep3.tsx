/**
 * AibertoHatchStep3 — Tier badge helper and plain-language Step 3 quick-check panels for AibertoHatchModal.
 * Technical details (WebGPU, shader-f16, model ID) live inside a collapsed disclosure.
 */
import { useEffect, useState, type RefObject } from 'react';
import { CaretDown, CheckCircle, DownloadSimple, Info, WarningCircle } from '@phosphor-icons/react';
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
import {
  getSharedAibertoScholarRuntime,
  type ScholarProgressSnapshot,
} from '../../../infrastructure/ai/aiberto-scholar-webgpu-runtime';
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
  const [scholarSnap, setScholarSnap] = useState<ScholarProgressSnapshot>(() =>
    getSharedAibertoScholarRuntime().getSnapshot(),
  );

  useEffect(() => {
    const rt = getSharedAibertoScholarRuntime();
    setScholarSnap(rt.getSnapshot());
    return rt.subscribe(setScholarSnap);
  }, []);

  const scholarSupported =
    hardwareReport?.scholar.status === 'ready' || hardwareReport?.scholar.status === 'limited';
  const scholarDownloading = scholarSnap.status === 'downloading';
  const scholarReady = scholarSnap.status === 'ready' || scholarSnap.status === 'generating';
  const scholarError = scholarSnap.status === 'error';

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
              <p className="text-xs leading-relaxed text-muted-foreground">
                {hardwareLoading || !hardwareReport
                  ? t('aiberto.hardware.checking')
                  : hardwareReport.scholar.status === 'ready'
                    ? t('aiberto.hatch.step3ScholarReady')
                    : hardwareReport.scholar.status === 'limited'
                      ? t('aiberto.hatch.step3ScholarLimited')
                      : t('aiberto.hatch.step3ScholarUnsupported')}
              </p>
              {scholarSupported ? (
                <p className="text-[11px] leading-snug text-muted-foreground/90">
                  {t('aiberto.scholar.previewNote')}
                </p>
              ) : null}
            </div>
          </div>

          {scholarSupported && hardwareReport ? (
            <div className="flex flex-wrap items-center gap-2" aria-live="polite">
              {scholarReady ? (
                <div
                  role="status"
                  className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-primary/40 bg-primary/10 px-3 text-xs font-semibold text-cyan-800 dark:text-cyan-300"
                  data-aiberto-hatch-scholar-ready
                >
                  <CheckCircle size={16} weight="fill" aria-hidden />
                  <span>{t('aiberto.hatch.step3ScholarReadyBadge')}</span>
                </div>
              ) : (
                <Button
                  type="button"
                  className="min-h-11 gap-2"
                  disabled={scholarDownloading}
                  data-aiberto-hatch-scholar-download
                  onClick={() => {
                    if (hardwareReport.scholar.status === 'unsupported') return;
                    void getSharedAibertoScholarRuntime().confirmDownload(
                      hardwareReport.scholar.recommendedModel,
                    );
                  }}
                >
                  <DownloadSimple size={16} weight="regular" aria-hidden />
                  <span>
                    {scholarDownloading
                      ? t('aiberto.hatch.step3ScholarInitializing', {
                          percent: scholarSnap.percent,
                        })
                      : t('aiberto.hatch.step3ScholarDownloadButton')}
                  </span>
                </Button>
              )}
              {scholarDownloading ? (
                <Button
                  type="button"
                  variant="outline"
                  className="min-h-11"
                  onClick={() => getSharedAibertoScholarRuntime().cancelDownload()}
                >
                  {t('aiberto.scholar.cancelButton')}
                </Button>
              ) : null}
              {scholarError ? (
                <p role="alert" className="w-full text-xs font-medium text-destructive">
                  {t('aiberto.hatch.step3ScholarError')}
                </p>
              ) : null}
            </div>
          ) : null}

          {hardwareReport?.scholar.status === 'unsupported' ? (
            <Button
              type="button"
              variant="outline"
              className="min-h-11"
              onClick={() => onSelectTier('novice')}
            >
              {t('aiberto.scholar.switchToNovice')}
            </Button>
          ) : null}

          {hardwareReport ? (
            <details
              className="group rounded-md border border-border/70 bg-muted/25 text-xs"
              data-aiberto-hatch-scholar-details
            >
              <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 rounded-md px-3 font-medium text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary [&::-webkit-details-marker]:hidden">
                <span>{t('aiberto.hatch.step3ScholarTechDetails')}</span>
                <CaretDown
                  size={14}
                  weight="regular"
                  className="transition-transform group-open:rotate-180"
                  aria-hidden
                />
              </summary>
              <dl className="grid grid-cols-2 gap-2 border-t border-border/60 p-2.5">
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
                {hardwareReport.scholar.status !== 'unsupported' ? (
                  <div className="col-span-2">
                    <dt className="text-muted-foreground">{t('aiberto.hardware.recommendedModel')}</dt>
                    <dd className="font-mono text-[11px] font-semibold text-foreground">
                      {hardwareReport.scholar.recommendedModel.displayName} (~
                      {hardwareReport.scholar.recommendedModel.sizeMb} MB)
                    </dd>
                  </div>
                ) : null}
              </dl>
            </details>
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
