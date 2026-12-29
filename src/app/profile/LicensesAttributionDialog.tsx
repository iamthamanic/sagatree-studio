/**
 * LicensesAttributionDialog — Visible in-app license & CC-BY-4.0 SRD 5.2.1 attribution (#1366).
 * Location: src/app/profile/LicensesAttributionDialog.tsx
 */
import { ArrowSquareOut, Scales } from '@phosphor-icons/react';
import {
  SRD_5_2_ATTRIBUTION_TEXT,
  SRD_5_2_LICENSE,
  SRD_5_2_LICENSE_URL,
  SRD_5_2_SOURCE_URL,
  SRD_5_2_VERSION,
} from '../../domains/rules/dnd5e';
import { useLocale } from '../../lib/i18n';
import { Badge } from '../../shared/ui/badge';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '../../shared/ui/dialog';
import { Separator } from '../../shared/ui/separator';

export interface LicensesAttributionDialogProps {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
}

export function LicensesAttributionDialog({
  open,
  onOpenChange,
}: LicensesAttributionDialogProps) {
  const { t } = useLocale();

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className="max-h-[85vh] overflow-y-auto sm:max-w-xl"
        data-licenses-attribution-dialog
      >
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-lg">
            <Scales className="size-5 shrink-0 text-primary" aria-hidden />
            <span>{t('shellHub.licenses.dialogTitle')}</span>
          </DialogTitle>
          <DialogDescription>
            {t('shellHub.licenses.dialogDescription')}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <section className="space-y-2.5" aria-labelledby="srd-52-attribution-heading">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3
                id="srd-52-attribution-heading"
                className="text-sm font-semibold text-foreground md:text-base"
              >
                {t('shellHub.licenses.srdHeading')}
              </h3>
              <Badge variant="outline" className="font-mono text-xs">
                {t('shellHub.licenses.srdBadge', {
                  version: SRD_5_2_VERSION,
                  license: SRD_5_2_LICENSE,
                })}
              </Badge>
            </div>
            <p className="text-xs leading-relaxed text-muted-foreground md:text-sm">
              {t('shellHub.licenses.srdSummary')}
            </p>
            <div className="space-y-1.5">
              <p className="text-xs font-medium text-foreground">
                {t('shellHub.licenses.srdNoticeLabel')}
              </p>
              <blockquote
                className="rounded-lg border border-border bg-muted/40 p-3 text-xs leading-relaxed text-foreground break-words"
                data-srd52-attribution-text
              >
                {SRD_5_2_ATTRIBUTION_TEXT}
              </blockquote>
            </div>
            <div className="flex flex-wrap gap-2">
              <a
                href={SRD_5_2_SOURCE_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-11 min-w-0 items-center gap-1.5 rounded-md border border-border bg-card px-3 py-2 text-xs font-medium text-foreground transition-colors hover:border-accent hover:text-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
              >
                <span className="truncate">{t('shellHub.licenses.srdSourceLink')}</span>
                <ArrowSquareOut className="size-4 shrink-0" aria-hidden />
              </a>
              <a
                href={SRD_5_2_LICENSE_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-11 min-w-0 items-center gap-1.5 rounded-md border border-border bg-card px-3 py-2 text-xs font-medium text-foreground transition-colors hover:border-accent hover:text-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
              >
                <span className="truncate">{t('shellHub.licenses.srdLicenseLink')}</span>
                <ArrowSquareOut className="size-4 shrink-0" aria-hidden />
              </a>
            </div>
          </section>

          <Separator />

          <section className="space-y-1">
            <h3 className="text-sm font-semibold text-foreground">
              {t('shellHub.licenses.platformHeading')}
            </h3>
            <p className="text-xs leading-relaxed text-muted-foreground">
              {t('shellHub.licenses.platformSummary')}
            </p>
          </section>

          <section className="space-y-1">
            <h3 className="text-sm font-semibold text-foreground">
              {t('shellHub.licenses.sagatreeRulesHeading')}
            </h3>
            <p className="text-xs leading-relaxed text-muted-foreground">
              {t('shellHub.licenses.sagatreeRulesSummary')}
            </p>
          </section>
        </div>
      </DialogContent>
    </Dialog>
  );
}
