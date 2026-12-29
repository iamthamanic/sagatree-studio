/**
 * HomebrewEditorHeader — Pack header bar with breadcrumb, save status & release dialog (HB-03).
 * Location: src/app/library/homebrew/HomebrewEditorHeader.tsx
 */
import { useState } from 'react';
import {
  ArrowLeft,
  CheckCircle,
  FloppyDisk,
  Tag,
  WarningCircle,
} from '@phosphor-icons/react';
import type { HomebrewPackRecord, HomebrewPackReleaseRecord, HomebrewValidationReport } from '../../../domains/homebrew';
import { useLocale } from '../../../lib/i18n';
import { Button } from '../../../shared/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '../../../shared/ui/dialog';
import { Input } from '../../../shared/ui/input';
import { Label } from '../../../shared/ui/label';
import { Textarea } from '../../../shared/ui/textarea';

export interface HomebrewEditorHeaderProps {
  readonly pack: HomebrewPackRecord;
  readonly draftName: string;
  readonly isDirty: boolean;
  readonly isSaving: boolean;
  readonly isReleasing: boolean;
  readonly releases: readonly HomebrewPackReleaseRecord[];
  readonly validation: HomebrewValidationReport | null;
  readonly onBack: () => void;
  readonly onChangeName: (name: string) => void;
  readonly onSave: () => void;
  readonly onRelease: (notes: string) => Promise<void>;
}

export function HomebrewEditorHeader({
  pack,
  draftName,
  isDirty,
  isSaving,
  isReleasing,
  releases,
  validation,
  onBack,
  onChangeName,
  onSave,
  onRelease,
}: HomebrewEditorHeaderProps) {
  const { t } = useLocale();
  const [releaseOpen, setReleaseOpen] = useState(false);
  const [releaseNotes, setReleaseNotes] = useState('');
  const nextVersion = (pack.latestReleaseVersion ?? 0) + 1;
  const canRelease = validation?.canRelease ?? false;

  const handleConfirmRelease = async () => {
    await onRelease(releaseNotes);
    setReleaseNotes('');
    setReleaseOpen(false);
  };

  return (
    <header className="flex flex-col gap-3 rounded-lg border border-border bg-card p-3 sm:p-4">
      <div className="flex min-w-0 items-center gap-2">
        <Button
          type="button"
          variant="outline"
          className="min-h-11 min-w-11 shrink-0 px-3"
          aria-label={t('homebrew.actions.back')}
          data-homebrew-back
          onClick={onBack}
        >
          <ArrowLeft className="size-4 sm:mr-1.5" aria-hidden />
          <span className="hidden sm:inline">{t('homebrew.actions.back')}</span>
        </Button>
        <Input
          value={draftName}
          onChange={(e) => onChangeName(e.target.value)}
          aria-label={t('homebrew.create.nameLabel')}
          className="min-h-11 min-w-0 flex-1 font-bold sm:max-w-md"
          data-homebrew-pack-name
        />
        <span className="hidden shrink-0 rounded border border-border bg-muted px-2 py-1 font-mono text-xs text-muted-foreground sm:inline-block">
          {pack.publicId}
        </span>
      </div>

      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="rounded border border-border bg-secondary px-2 py-1 font-mono text-xs">
            {pack.rulesetKey}
          </span>
          <span className="rounded border border-border bg-secondary px-2 py-1 text-xs">
            {t('homebrew.status.draft', { version: pack.draftVersion })}
          </span>
          {pack.latestReleaseVersion !== null ? (
            <span className="rounded border border-primary/40 bg-primary/15 px-2 py-1 text-xs text-primary">
              {t('homebrew.status.released', { version: pack.latestReleaseVersion })}
            </span>
          ) : null}
          <span
            className={`inline-flex items-center gap-1 rounded border px-2 py-1 text-xs ${
              isDirty
                ? 'border-accent/50 bg-accent/15 text-accent'
                : 'border-primary/40 bg-primary/10 text-primary'
            }`}
            data-homebrew-save-status
          >
            {isDirty ? (
              <WarningCircle className="size-3.5" aria-hidden />
            ) : (
              <CheckCircle className="size-3.5" aria-hidden />
            )}
            {isSaving
              ? t('homebrew.actions.saving')
              : isDirty
                ? t('homebrew.status.dirty')
                : t('homebrew.status.saved')}
          </span>
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2">
          <Button
            type="button"
            variant="outline"
            className="min-h-11 flex-1 sm:flex-none"
            disabled={!canRelease || isReleasing}
            data-homebrew-release-btn
            onClick={() => setReleaseOpen(true)}
          >
            <Tag className="mr-2 size-4" aria-hidden />
            {t('homebrew.actions.release')}
          </Button>
          <Button
            type="button"
            className="min-h-11 flex-1 sm:flex-none"
            disabled={isSaving}
            data-homebrew-save-btn
            onClick={onSave}
          >
            <FloppyDisk className="mr-2 size-4" aria-hidden />
            {isSaving ? t('homebrew.actions.saving') : t('homebrew.actions.save')}
          </Button>
        </div>
      </div>

      <Dialog open={releaseOpen} onOpenChange={setReleaseOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t('homebrew.release.title')}</DialogTitle>
            <DialogDescription>
              {t('homebrew.release.description', { nextVersion })}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 py-2">
            <div className="space-y-1.5">
              <Label htmlFor="hb-release-notes">{t('homebrew.release.notesLabel')}</Label>
              <Textarea
                id="hb-release-notes"
                value={releaseNotes}
                onChange={(e) => setReleaseNotes(e.target.value)}
                placeholder={t('homebrew.release.notesPlaceholder')}
                rows={3}
              />
            </div>
            {releases.length > 0 ? (
              <div className="space-y-1 rounded border border-border bg-muted p-3">
                <p className="text-xs font-semibold text-muted-foreground">
                  {t('homebrew.release.historyTitle')}
                </p>
                {releases.slice(0, 5).map((rel) => (
                  <div key={rel.id} className="flex items-center justify-between text-xs font-mono">
                    <span>V{rel.version}</span>
                    <span className="truncate text-muted-foreground">{rel.checksum.slice(0, 20)}…</span>
                  </div>
                ))}
              </div>
            ) : null}
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" className="min-h-11" onClick={() => setReleaseOpen(false)}>
              {t('homebrew.actions.cancel')}
            </Button>
            <Button
              type="button"
              className="min-h-11"
              disabled={!canRelease || isReleasing}
              onClick={() => void handleConfirmRelease()}
            >
              {t('homebrew.release.confirm', { nextVersion })}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </header>
  );
}
