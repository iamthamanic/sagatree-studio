/**
 * AibertoHardwarePopover — live WebGPU/memory/provider diagnostics popover & AI settings card (AIB-T2).
 * Location: src/app/ai-assistant/AibertoHardwarePopover.tsx
 */
import { useEffect, useState } from 'react';
import {
  CheckCircle,
  Cpu,
  Prohibit,
  Warning,
  Wrench,
} from '@phosphor-icons/react';
import {
  probeAibertoHardware,
  type AibertoHardwareReport,
  type AibertoScholarUnsupportedReason,
} from '../../infrastructure/ai/aiberto-hardware-probe';
import { useLocale } from '../../lib/i18n';
import { Badge } from '../../shared/ui/badge';
import { Button } from '../../shared/ui/button';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '../../shared/ui/popover';

function unsupportedReasonText(
  reason: AibertoScholarUnsupportedReason,
  t: ReturnType<typeof useLocale>['t'],
): string {
  switch (reason) {
    case 'no-webgpu':
      return t('aiberto.hardware.reasonNoWebgpu');
    case 'no-adapter':
      return t('aiberto.hardware.reasonNoAdapter');
    case 'software-adapter':
      return t('aiberto.hardware.reasonSoftwareAdapter');
    default:
      return t('aiberto.hardware.reasonProbeError');
  }
}

export function AibertoHardwareDiagnosticBody({
  report,
  loading,
}: {
  readonly report: AibertoHardwareReport | null;
  readonly loading: boolean;
}) {
  const { t } = useLocale();

  if (loading || !report) {
    return (
      <p className="text-xs text-muted-foreground" role="status">
        {t('aiberto.hardware.checking')}
      </p>
    );
  }

  const scholarStatus = report.scholar.status;
  const rows = [
    {
      id: 'novice',
      label: t('aiberto.tiers.novice'),
      status: 'ready' as const,
      statusText: t('aiberto.hardware.statusReady'),
    },
    {
      id: 'scholar',
      label: t('aiberto.tiers.scholar'),
      status: scholarStatus,
      statusText:
        scholarStatus === 'ready'
          ? t('aiberto.hardware.statusReady')
          : scholarStatus === 'limited'
            ? t('aiberto.hardware.statusLimited')
            : t('aiberto.hardware.statusUnsupported'),
    },
    {
      id: 'sage',
      label: t('aiberto.tiers.sage'),
      status: report.sage.status,
      statusText:
        report.sage.status === 'ready'
          ? t('aiberto.hardware.statusReady')
          : t('aiberto.hardware.statusSetupRequired'),
    },
  ];

  return (
    <div className="space-y-2.5 text-xs" data-aiberto-hardware-report>
      <div className="space-y-1.5">
        {rows.map((row) => (
          <div
            key={row.id}
            className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-card/70 px-2.5 py-1.5"
            data-aiberto-hw-tier={row.id}
            data-aiberto-hw-status={row.status}
          >
            <span className="font-semibold text-foreground">{row.label}</span>
            <Badge
              variant="outline"
              className={`gap-1 text-[11px] ${
                row.status === 'ready'
                  ? 'border-primary/40 bg-primary/10 text-cyan-800 dark:text-primary'
                  : row.status === 'limited' || row.status === 'setup-required'
                    ? 'border-accent/50 bg-accent/10 text-amber-800 dark:text-accent'
                    : 'border-destructive/50 bg-destructive/10 text-red-700 dark:text-destructive'
              }`}
            >
              {row.status === 'ready' ? (
                <CheckCircle size={12} weight="regular" aria-hidden />
              ) : row.status === 'limited' ? (
                <Warning size={12} weight="regular" aria-hidden />
              ) : row.status === 'setup-required' ? (
                <Wrench size={12} weight="regular" aria-hidden />
              ) : (
                <Prohibit size={12} weight="regular" aria-hidden />
              )}
              {row.statusText}
            </Badge>
          </div>
        ))}
      </div>

      <dl className="grid grid-cols-2 gap-1.5 rounded-lg border border-border/70 bg-muted/30 p-2 text-[11px]">
        <dt className="text-muted-foreground">{t('aiberto.hardware.gpuLabel')}</dt>
        <dd className="text-right font-mono font-medium text-foreground">
          {report.snapshot.hasWebGpu && report.snapshot.hasAdapter && !report.snapshot.isSoftwareAdapter
            ? t('aiberto.hardware.gpuAvailable')
            : t('aiberto.hardware.gpuMissing')}
        </dd>
        <dt className="text-muted-foreground">{t('aiberto.hardware.f16Label')}</dt>
        <dd className="text-right font-mono font-medium text-foreground">
          {report.snapshot.shaderF16 ? t('aiberto.hardware.yes') : t('aiberto.hardware.no')}
        </dd>
        <dt className="text-muted-foreground">{t('aiberto.hardware.memoryLabel')}</dt>
        <dd className="text-right font-mono font-medium text-foreground">
          {report.snapshot.deviceMemoryGb !== null ? `${report.snapshot.deviceMemoryGb} GB` : '—'}
        </dd>
      </dl>

      {report.scholar.status === 'unsupported' ? (
        <p className="text-[11px] leading-snug text-muted-foreground">
          {unsupportedReasonText(report.scholar.reason, t)}
        </p>
      ) : (
        <p className="text-[11px] leading-snug text-muted-foreground">
          {t('aiberto.hardware.recommendedModel')}:{' '}
          <span className="font-mono text-foreground">
            {report.scholar.recommendedModel.displayName} (~{report.scholar.recommendedModel.sizeMb} MB)
          </span>
        </p>
      )}
    </div>
  );
}

export function AibertoHardwarePopover({
  report,
  loading,
}: {
  readonly report: AibertoHardwareReport | null;
  readonly loading: boolean;
}) {
  const { t } = useLocale();
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="h-11 w-11 shrink-0"
          aria-label={t('aiberto.hardware.triggerLabel')}
          data-aiberto-hardware-trigger
        >
          <Cpu size={18} weight="regular" aria-hidden />
        </Button>
      </PopoverTrigger>
      <PopoverContent
        align="end"
        collisionPadding={8}
        className="z-[70] w-72 max-w-[calc(100vw-1rem)] space-y-2 p-3"
        data-aiberto-hardware-popover
      >
        <div>
          <h3 className="text-sm font-bold text-foreground">{t('aiberto.hardware.title')}</h3>
          <p className="text-xs text-muted-foreground">{t('aiberto.hardware.description')}</p>
        </div>
        <AibertoHardwareDiagnosticBody report={report} loading={loading} />
      </PopoverContent>
    </Popover>
  );
}

export function AibertoHardwareDiagnosticCard() {
  const { t } = useLocale();
  const [report, setReport] = useState<AibertoHardwareReport | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    void probeAibertoHardware()
      .then((res) => {
        if (active) setReport(res);
      })
      .catch(() => {
        // leave null — UI displays neutral checking state safely
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  return (
    <div
      className="space-y-2.5 rounded-xl border border-border bg-card/60 p-3"
      data-aiberto-settings-hardware-card
    >
      <div className="flex items-center gap-2">
        <Cpu size={18} weight="regular" className="shrink-0 text-primary" aria-hidden />
        <div>
          <h4 className="text-sm font-bold text-foreground">{t('aiberto.hardware.title')}</h4>
          <p className="text-xs text-muted-foreground">{t('aiberto.hardware.description')}</p>
        </div>
      </div>
      <AibertoHardwareDiagnosticBody report={report} loading={loading} />
    </div>
  );
}
