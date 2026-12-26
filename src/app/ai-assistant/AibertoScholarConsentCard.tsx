/**
 * AibertoScholarConsentCard — explicit download consent, progress, cancel & cache clear (AIB-T2).
 * Location: src/app/ai-assistant/AibertoScholarConsentCard.tsx
 */
import { Cpu, DownloadSimple, Prohibit, Trash, Warning, X } from '@phosphor-icons/react';
import type { AibertoHardwareReport } from '../../infrastructure/ai/aiberto-hardware-probe';
import type { ScholarProgressSnapshot } from '../../infrastructure/ai/aiberto-scholar-webgpu-runtime';
import { useLocale } from '../../lib/i18n';
import { Button } from '../../shared/ui/button';
import { Progress } from '../../shared/ui/progress';

export function AibertoScholarConsentCard({
  hardware,
  snapshot,
  onConfirmDownload,
  onCancelDownload,
  onClearCache,
  onSwitchToNovice,
  onOpenSageSetup,
}: {
  readonly hardware: AibertoHardwareReport | null;
  readonly snapshot: ScholarProgressSnapshot;
  readonly onConfirmDownload: () => void;
  readonly onCancelDownload: () => void;
  readonly onClearCache: () => void;
  readonly onSwitchToNovice: () => void;
  readonly onOpenSageSetup: () => void;
}) {
  const { t } = useLocale();

  if (!hardware) {
    return (
      <div
        className="mb-2 shrink-0 rounded-xl border border-border bg-muted/40 p-3 text-xs text-muted-foreground"
        role="status"
      >
        {t('aiberto.hardware.checking')}
      </div>
    );
  }

  if (hardware.scholar.status === 'unsupported') {
    const reasonText =
      hardware.scholar.reason === 'no-webgpu'
        ? t('aiberto.hardware.reasonNoWebgpu')
        : hardware.scholar.reason === 'no-adapter'
          ? t('aiberto.hardware.reasonNoAdapter')
          : hardware.scholar.reason === 'software-adapter'
            ? t('aiberto.hardware.reasonSoftwareAdapter')
            : t('aiberto.hardware.reasonProbeError');

    return (
      <div
        className="mb-2 shrink-0 space-y-2.5 rounded-xl border border-destructive/40 bg-destructive/10 p-3"
        role="alert"
        data-aiberto-scholar-unsupported
      >
        <div className="flex items-start gap-2">
          <Prohibit
            size={18}
            weight="regular"
            className="mt-0.5 shrink-0 text-red-700 dark:text-destructive"
            aria-hidden
          />
          <div className="min-w-0 flex-1 space-y-1">
            <h4 className="text-xs font-bold text-foreground">
              {t('aiberto.scholar.unsupportedTitle')}
            </h4>
            <p className="text-xs leading-snug text-foreground/90">{reasonText}</p>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            className="min-h-11 whitespace-normal text-xs"
            onClick={onSwitchToNovice}
            data-aiberto-scholar-fallback-novice
          >
            {t('aiberto.scholar.switchToNovice')}
          </Button>
          <Button
            type="button"
            variant="outline"
            className="min-h-11 whitespace-normal text-xs"
            onClick={onOpenSageSetup}
            data-aiberto-scholar-setup-sage
          >
            {t('aiberto.scholar.openSageSetup')}
          </Button>
        </div>
      </div>
    );
  }

  const model = hardware.scholar.recommendedModel;

  if (snapshot.status === 'ready' || snapshot.status === 'generating') {
    const modelLabel = model.displayName || snapshot.modelId;
    return (
      <div
        className="relative z-10 mb-2 flex shrink-0 items-center justify-between gap-2 rounded-xl border border-primary/40 bg-card px-3 py-1.5 text-xs"
        role="status"
        data-aiberto-scholar-ready
      >
        <span
          className="flex min-w-0 flex-1 items-center gap-1.5 font-semibold text-cyan-800 dark:text-cyan-300"
          title={snapshot.modelId ?? modelLabel}
        >
          <Cpu size={15} weight="regular" className="shrink-0" aria-hidden />
          <span className="truncate">
            {t('aiberto.scholar.readyStatus', { model: modelLabel })}
          </span>
        </span>
        <Button
          type="button"
          variant="outline"
          className="min-h-11 shrink-0 gap-1.5 whitespace-nowrap px-2.5 text-xs"
          onClick={onClearCache}
          disabled={snapshot.status === 'generating'}
          data-aiberto-scholar-clear-cache
        >
          <Trash size={14} weight="regular" aria-hidden />
          {t('aiberto.scholar.clearCache')}
        </Button>
      </div>
    );
  }

  if (snapshot.status === 'downloading') {
    const label =
      snapshot.phase === 'checking'
        ? t('aiberto.scholar.checking')
        : snapshot.phase === 'compiling'
          ? t('aiberto.scholar.compiling', { percent: snapshot.percent })
          : t('aiberto.scholar.downloading', {
              percent: snapshot.percent,
              loadedMb: snapshot.loadedMb,
              totalMb: snapshot.totalMb || model.sizeMb,
            });
    return (
      <div
        className="mb-2 shrink-0 space-y-2 rounded-xl border border-primary/40 bg-card p-3"
        data-aiberto-scholar-progress
      >
        <div className="flex items-center justify-between gap-2 text-xs">
          <span className="min-w-0 truncate font-semibold text-foreground" title={snapshot.detailText ?? label}>
            {label}
          </span>
          <span className="shrink-0 font-mono font-bold text-cyan-800 dark:text-cyan-300">
            {snapshot.percent}%
          </span>
        </div>
        <Progress value={snapshot.percent} className="h-2" aria-label={label} />
        {snapshot.detailText ? (
          <p className="truncate font-mono text-[10px] text-muted-foreground" title={snapshot.detailText}>
            {snapshot.detailText}
          </p>
        ) : null}
        <div className="flex justify-end">
          <Button
            type="button"
            variant="outline"
            className="min-h-11 gap-1.5 whitespace-normal text-xs"
            onClick={onCancelDownload}
            data-aiberto-scholar-cancel
          >
            <X size={14} weight="regular" aria-hidden />
            {t('aiberto.scholar.cancelButton')}
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div
      className="mb-2 shrink-0 space-y-2.5 rounded-xl border border-primary/45 bg-card p-3"
      data-aiberto-scholar-consent
    >
      <div className="flex items-start gap-2">
        <Cpu
          size={18}
          weight="regular"
          className="mt-0.5 shrink-0 text-cyan-800 dark:text-primary"
          aria-hidden
        />
        <div className="min-w-0 flex-1 space-y-1">
          <h4 className="text-xs font-bold text-foreground">
            {t('aiberto.scholar.consentTitle')}
          </h4>
          <p className="text-xs leading-snug text-muted-foreground">
            {t('aiberto.scholar.consentBody', {
              model: model.displayName,
              sizeMb: model.sizeMb,
            })}
          </p>
          <p className="text-[11px] leading-snug text-muted-foreground">
            {t('aiberto.scholar.previewNote')}
          </p>
          {hardware.scholar.status === 'limited' ? (
            <p className="flex items-center gap-1 text-[11px] font-medium text-amber-800 dark:text-accent">
              <Warning size={13} weight="regular" className="shrink-0" aria-hidden />
              {t('aiberto.scholar.limitedNote')}
            </p>
          ) : null}
          {snapshot.errorMessage ? (
            <p
              className="text-[11px] font-medium text-red-700 dark:text-destructive"
              role="alert"
            >
              {snapshot.errorMessage}
            </p>
          ) : null}
        </div>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          className="min-h-11 gap-1.5 whitespace-normal text-xs"
          onClick={onConfirmDownload}
          data-aiberto-scholar-confirm
        >
          <DownloadSimple size={16} weight="regular" aria-hidden />
          {t('aiberto.scholar.downloadButton')}
        </Button>
        <Button
          type="button"
          variant="outline"
          className="min-h-11 whitespace-normal text-xs"
          onClick={onSwitchToNovice}
        >
          {t('aiberto.scholar.switchToNovice')}
        </Button>
      </div>
    </div>
  );
}
