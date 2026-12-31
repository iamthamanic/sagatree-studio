/**
 * HomebrewPackEditorScreen — `/library/homebrew/:packPublicId/edit` workbench (HB-03).
 * Location: src/app/library/homebrew/HomebrewPackEditorScreen.tsx
 *
 * Uses @container/main width + useAdaptiveContentBand:
 *   - Wide: 3-column workbench (Entry list | Editor | Live Preview)
 *   - Narrow / Mobile: segmented switcher (Inhalt / Bearbeiten / Testen) sharing one draft
 */
import { useRef, useState } from 'react';
import { CircleNotch } from '@phosphor-icons/react';
import { toast } from 'sonner';
import { useLocale } from '../../../lib/i18n';
import { useAdaptiveContentBand } from '../../../shared/ui/adaptive';
import { Button } from '../../../shared/ui/button';
import { HomebrewEditorHeader } from './HomebrewEditorHeader';
import { HomebrewEntryEditorPane } from './HomebrewEntryEditorPane';
import { HomebrewEntryListPane } from './HomebrewEntryListPane';
import { HomebrewPreviewPane } from './HomebrewPreviewPane';
import { useHomebrewPackEditor } from './useHomebrewPackEditor';

export interface HomebrewPackEditorScreenProps {
  readonly packPublicId: string;
  readonly onBack: () => void;
}

type MobilePane = 'content' | 'edit' | 'test';

export function HomebrewPackEditorScreen({
  packPublicId,
  onBack,
}: HomebrewPackEditorScreenProps) {
  const { t } = useLocale();
  const containerRef = useRef<HTMLDivElement>(null);
  const contentBand = useAdaptiveContentBand(containerRef);
  const isWide = contentBand === 'desktop';
  const [mobilePane, setMobilePane] = useState<MobilePane>('content');

  const editor = useHomebrewPackEditor(packPublicId);

  const handleSave = async () => {
    const result = await editor.saveDraft();
    if (result.ok) {
      toast.success(t('homebrew.status.saved'));
    } else if (result.errorCode === 'conflict') {
      toast.error(t('homebrew.status.conflict'));
    } else {
      toast.error(t('homebrew.status.saveError'));
    }
  };

  const handleRelease = async (notes: string) => {
    const result = await editor.releaseVersion(notes);
    if (result.ok && result.version !== undefined) {
      toast.success(t('homebrew.status.releaseSuccess', { version: result.version }));
    } else {
      toast.error(t('homebrew.status.releaseBlocked'));
    }
  };

  return (
    <div ref={containerRef} className="@container/main min-w-0 w-full" data-homebrew-editor-screen>
      <div className="min-w-0 p-3 sm:p-4 lg:p-6">
      {editor.isLoading ? (
        <div className="flex min-h-64 items-center justify-center p-8">
          <CircleNotch className="size-8 animate-spin text-muted-foreground" aria-hidden />
        </div>
      ) : editor.loadError || !editor.pack ? (
        <div className="mx-auto max-w-2xl space-y-4 p-6">
          <div className="rounded-lg border border-destructive bg-destructive/10 p-4 text-sm text-destructive">
            {t('homebrew.error.notFound')}
          </div>
          <div className="flex gap-2">
            <Button type="button" variant="outline" className="min-h-11" onClick={onBack}>
              {t('homebrew.actions.back')}
            </Button>
            <Button type="button" className="min-h-11" onClick={() => void editor.reload()}>
              {t('homebrew.error.retry')}
            </Button>
          </div>
        </div>
      ) : (
      <div className="mx-auto min-w-0 max-w-[1600px] space-y-4">
        <HomebrewEditorHeader
          pack={editor.pack}
          draftName={editor.draftName}
          isDirty={editor.isDirty}
          isSaving={editor.isSaving}
          isReleasing={editor.isReleasing}
          releases={editor.releases}
          validation={editor.validation}
          onBack={onBack}
          onChangeName={editor.setDraftName}
          onSave={() => void handleSave()}
          onRelease={handleRelease}
        />

        {editor.saveError ? (
          <div className="rounded-md border border-destructive bg-destructive/10 px-3 py-2 text-xs text-destructive">
            {editor.saveError === 'conflict'
              ? t('homebrew.status.conflict')
              : t('homebrew.status.saveError')}
          </div>
        ) : null}

        {!isWide ? (
          <div
            role="tablist"
            aria-label={t('homebrew.title')}
            className="grid grid-cols-3 gap-1 rounded-lg border border-border bg-muted p-1"
            data-homebrew-mobile-tabs
          >
            {(['content', 'edit', 'test'] as const).map((pane) => {
              const active = mobilePane === pane;
              return (
                <button
                  key={pane}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  data-homebrew-mobile-tab={pane}
                  onClick={() => setMobilePane(pane)}
                  className={
                    active
                      ? 'min-h-11 rounded-md border border-primary bg-primary px-2 text-sm font-semibold text-primary-foreground'
                      : 'min-h-11 rounded-md border border-transparent px-2 text-sm font-medium text-muted-foreground hover:border-accent/40 hover:bg-accent/10 hover:text-[#7F5109] dark:hover:text-accent'
                  }
                >
                  {t(`homebrew.tabs.${pane}`)}
                </button>
              );
            })}
          </div>
        ) : null}

        <div
          className={
            isWide
              ? 'grid min-w-0 grid-cols-[minmax(210px,245px)_minmax(0,1fr)_minmax(250px,305px)] items-start gap-3 xl:gap-4'
              : 'min-w-0 space-y-4'
          }
        >
          {isWide || mobilePane === 'content' ? (
            <HomebrewEntryListPane
              entries={editor.draftEntries}
              selectedEntryId={editor.selectedEntryId}
              stickyDesktop={isWide}
              onSelectEntry={(id) => {
                editor.selectEntry(id);
                if (!isWide) setMobilePane('edit');
              }}
              onAddEntry={(entry) => {
                editor.addEntry(entry);
                if (!isWide) setMobilePane('edit');
              }}
              onCopyTemplate={(catalogEntry) => {
                const cloned = editor.copyFromCatalog(catalogEntry);
                toast.success(t('homebrew.catalog.copiedToast', { name: cloned.name }));
                if (!isWide) setMobilePane('edit');
              }}
              onRemoveEntry={editor.removeEntry}
              onReorderEntry={editor.reorderEntry}
            />
          ) : null}

          {isWide || mobilePane === 'edit' ? (
            <HomebrewEntryEditorPane
              entry={editor.selectedEntry}
              validation={editor.validation}
              onUpdateEntry={editor.updateEntry}
            />
          ) : null}

          {isWide || mobilePane === 'test' ? (
            <HomebrewPreviewPane
              entry={editor.selectedEntry}
              stickyDesktop={isWide}
              previewCharacterId={editor.previewCharacterId}
              previewWorldId={editor.previewWorldId}
              previewD20Input={editor.previewD20Input}
              previewResistanceInput={editor.previewResistanceInput}
              previewSituationalConfirmed={editor.previewSituationalConfirmed}
              previewItemLearned={editor.previewItemLearned}
              previewResult={editor.previewResult}
              lastExecutedRoll={editor.lastExecutedRoll}
              onChangeCharacter={editor.setPreviewCharacterId}
              onChangeWorld={editor.setPreviewWorldId}
              onChangeD20={editor.setPreviewD20Input}
              onChangeResistance={editor.setPreviewResistanceInput}
              onChangeSituational={editor.setPreviewSituationalConfirmed}
              onChangeItemLearned={editor.setPreviewItemLearned}
              onRunRoll={() => void editor.runTestRoll()}
              onResetUses={editor.resetSimulatedUses}
            />
          ) : null}
        </div>
      </div>
      )}
      </div>
    </div>
  );
}
