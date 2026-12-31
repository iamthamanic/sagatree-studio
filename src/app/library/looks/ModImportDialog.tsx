/**
 * ModImportDialog — local `.stmod` (ZIP) / JSON import with live server validation preview (#1550).
 * Location: src/app/library/looks/ModImportDialog.tsx
 */
import { useRef, useState, type DragEvent } from 'react';
import {
  CheckCircle,
  CircleNotch,
  UploadSimple,
  WarningCircle,
} from '@phosphor-icons/react';
import type { InstalledModRecord, StmodValidationPreview } from '../../../domains/mods';
import { ModsApiError } from '../../../infrastructure/mods';
import { Badge } from '../../../shared/ui/badge';
import { Button } from '../../../shared/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '../../../shared/ui/dialog';
import { cn } from '../../../shared/ui/utils';
import { useLocale } from '../../../lib/i18n';

export interface ModImportDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onValidate: (file: File) => Promise<StmodValidationPreview>;
  onImport: (file: File) => Promise<InstalledModRecord>;
  onImported: (mod: InstalledModRecord) => void;
}

export function ModImportDialog({
  open,
  onOpenChange,
  onValidate,
  onImport,
  onImported,
}: ModImportDialogProps) {
  const { t } = useLocale();
  const inputRef = useRef<HTMLInputElement | null>(null);
  const validationGenRef = useRef(0);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<StmodValidationPreview | null>(null);
  const [isValidating, setIsValidating] = useState(false);
  const [isImporting, setIsImporting] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const reset = () => {
    validationGenRef.current += 1;
    setSelectedFile(null);
    setPreview(null);
    setIsValidating(false);
    setIsImporting(false);
    setIsDragging(false);
    setErrorMessage(null);
    if (inputRef.current) inputRef.current.value = '';
  };

  const handleOpenChange = (next: boolean) => {
    if (!next) reset();
    onOpenChange(next);
  };

  const inspectFile = async (file: File) => {
    if (isImporting) return;
    const gen = ++validationGenRef.current;
    setSelectedFile(file);
    setPreview(null);
    setErrorMessage(null);
    setIsValidating(true);
    try {
      const result = await onValidate(file);
      if (gen !== validationGenRef.current) return;
      setPreview(result);
    } catch (err) {
      if (gen !== validationGenRef.current) return;
      if (err instanceof ModsApiError && err.preview) {
        setPreview(err.preview);
      } else {
        setErrorMessage(t('libraryItems.mods.import.importFailed'));
      }
    } finally {
      if (gen === validationGenRef.current) {
        setIsValidating(false);
      }
    }
  };

  const handleDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setIsDragging(false);
    if (isImporting) return;
    const file = event.dataTransfer.files?.[0];
    if (file) void inspectFile(file);
  };

  const handleConfirmImport = async () => {
    if (!selectedFile || !preview?.ok) return;
    const gen = validationGenRef.current;
    setIsImporting(true);
    setErrorMessage(null);
    try {
      const saved = await onImport(selectedFile);
      onImported(saved);
      if (gen === validationGenRef.current) {
        handleOpenChange(false);
      }
    } catch (err) {
      if (gen !== validationGenRef.current) return;
      if (err instanceof ModsApiError && err.preview) {
        setPreview(err.preview);
      } else {
        setErrorMessage(t('libraryItems.mods.import.importFailed'));
      }
    } finally {
      if (gen === validationGenRef.current) {
        setIsImporting(false);
      }
    }
  };

  const manifest = preview?.manifest;

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-xl" data-mod-import-dialog>
        <DialogHeader>
          <DialogTitle>{t('libraryItems.mods.import.title')}</DialogTitle>
          <DialogDescription>{t('libraryItems.mods.import.description')}</DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div
            onDragOver={(event) => {
              event.preventDefault();
              if (!isImporting) setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={handleDrop}
            className={cn(
              'flex flex-col items-center justify-center gap-3 rounded-lg border border-dashed border-border bg-muted/30 p-6 text-center transition-colors',
              isDragging && 'border-[#DBA038] bg-muted/60',
            )}
          >
            <UploadSimple className="size-8 text-muted-foreground" aria-hidden="true" />
            <p className="text-sm text-muted-foreground">
              {selectedFile ? selectedFile.name : t('libraryItems.mods.import.dropHint')}
            </p>
            <input
              ref={inputRef}
              type="file"
              disabled={isImporting}
              accept=".stmod,.zip,.json,application/json,application/zip,application/octet-stream"
              className="sr-only"
              data-mod-import-input
              onChange={(event) => {
                const file = event.target.files?.[0];
                if (file) void inspectFile(file);
              }}
            />
            <Button
              type="button"
              variant="outline"
              disabled={isImporting}
              className="h-11 min-h-11 shadow-none hover:border-[#C48828] dark:hover:border-[#DBA038]"
              onClick={() => inputRef.current?.click()}
              data-mod-import-choose
            >
              {t('libraryItems.mods.import.chooseFile')}
            </Button>
          </div>

          {isValidating ? (
            <div className="flex items-center gap-2 text-sm text-muted-foreground" data-mod-import-validating>
              <CircleNotch className="size-4 animate-spin" aria-hidden="true" />
              {t('libraryItems.mods.import.validating')}
            </div>
          ) : null}

          {errorMessage ? (
            <div
              role="alert"
              className="rounded-lg border border-destructive bg-destructive/10 p-3 text-sm text-destructive"
              data-mod-import-error
            >
              {errorMessage}
            </div>
          ) : null}

          {preview ? (
            <div className="space-y-3 rounded-lg border border-border bg-card p-4" data-mod-import-preview>
              <div className="flex items-center justify-between gap-2">
                <h4 className="text-sm font-semibold">
                  {t('libraryItems.mods.import.previewTitle')}
                </h4>
                <Badge
                  variant={preview.ok ? 'default' : 'destructive'}
                  className="gap-1 shadow-none"
                >
                  {preview.ok ? (
                    <CheckCircle className="size-3.5" aria-hidden="true" />
                  ) : (
                    <WarningCircle className="size-3.5" aria-hidden="true" />
                  )}
                  {preview.ok
                    ? t('libraryItems.mods.import.validationOk')
                    : t('libraryItems.mods.import.errorsTitle')}
                </Badge>
              </div>

              {manifest ? (
                <dl className="grid grid-cols-1 gap-2 text-xs sm:grid-cols-2">
                  <div>
                    <dt className="text-muted-foreground">{t('libraryItems.mods.import.idLabel')}</dt>
                    <dd className="truncate font-mono">{manifest.id ?? '—'}</dd>
                  </div>
                  <div>
                    <dt className="text-muted-foreground">{t('libraryItems.mods.import.kindLabel')}</dt>
                    <dd>
                      {manifest.kind ? t(`libraryItems.mods.kind.${manifest.kind}`) : '—'}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-muted-foreground">{t('libraryItems.mods.import.versionLabel')}</dt>
                    <dd className="font-mono">{manifest.version ? `v${manifest.version}` : '—'}</dd>
                  </div>
                  <div>
                    <dt className="text-muted-foreground">{t('libraryItems.mods.import.authorLabel')}</dt>
                    <dd className="truncate">{manifest.author ?? '—'}</dd>
                  </div>
                  <div>
                    <dt className="text-muted-foreground">{t('libraryItems.mods.import.licenseLabel')}</dt>
                    <dd>{manifest.license ?? '—'}</dd>
                  </div>
                  <div>
                    <dt className="text-muted-foreground">{t('libraryItems.mods.import.provenanceLabel')}</dt>
                    <dd>{manifest.provenance ?? '—'}</dd>
                  </div>
                  <div>
                    <dt className="text-muted-foreground">{t('libraryItems.mods.import.entriesLabel')}</dt>
                    <dd className="font-mono">{preview.entryCount}</dd>
                  </div>
                  <div>
                    <dt className="text-muted-foreground">{t('libraryItems.mods.import.shaLabel')}</dt>
                    <dd className="truncate font-mono">{preview.archiveSha256.slice(0, 16)}</dd>
                  </div>
                </dl>
              ) : null}

              {preview.issues.length > 0 ? (
                <ul
                  role="alert"
                  className="space-y-1.5 rounded-md border border-destructive/60 bg-destructive/10 p-3 text-xs text-destructive"
                  data-mod-import-issues
                >
                  {preview.issues.map((issue, idx) => (
                    <li key={`${issue.code}-${idx}`} className="font-medium">
                      <span className="font-mono">[{issue.code}]</span> {issue.message}
                    </li>
                  ))}
                </ul>
              ) : null}

              {preview.warnings.length > 0 ? (
                <div className="space-y-1 rounded-md border border-[#C48828]/60 p-2.5 text-xs text-[#7A510C] dark:border-[#DBA038]/60 dark:text-[#DBA038]">
                  <p className="font-semibold">{t('libraryItems.mods.import.warningsTitle')}</p>
                  {preview.warnings.map((warning, idx) => (
                    <p key={`${warning.code}-${idx}`}>{warning.message}</p>
                  ))}
                </div>
              ) : null}
            </div>
          ) : null}
        </div>

        <DialogFooter className="gap-2 sm:gap-2">
          <Button
            type="button"
            variant="outline"
            className="h-11 min-h-11 shadow-none"
            onClick={() => handleOpenChange(false)}
          >
            {t('libraryItems.mods.import.cancel')}
          </Button>
          <Button
            type="button"
            disabled={!preview?.ok || isImporting || isValidating}
            className="h-11 min-h-11"
            onClick={() => void handleConfirmImport()}
            data-mod-import-submit
          >
            {isImporting
              ? t('libraryItems.mods.import.submitting')
              : t('libraryItems.mods.import.submit')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
