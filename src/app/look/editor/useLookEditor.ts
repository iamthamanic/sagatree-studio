/**
 * useLookEditor — Load/save/duplicate/reset state for Look Editor workspace (#344 / #353).
 * Location: src/app/look/editor/useLookEditor.ts
 */
import { useEffect, useRef, useState } from 'react';
import { useLocale } from '../../../lib/i18n';
import type { LookProfileRecord, LookProfileVersion } from '../../../domains/look/types';
import {
  appendLookProfileVersion,
  createLookProfile,
  duplicateLookProfile,
  getLookProfile,
  listLookProfileVersions,
} from '../../../infrastructure/look';
import {
  defaultLookEditorUiDraft,
  isLookEditorDirty,
  toLookProfileWriteDraft,
  uiDraftFromRecord,
  uiDraftFromVersion,
  type LookEditorUiDraft,
} from './look-editor-draft';

export type LookEditorMode = 'create' | 'edit';

export type UseLookEditorArgs = {
  mode: LookEditorMode;
  lookId: string | null;
  /** Prefill from reference analysis or other create paths (#353). */
  initialDraft?: LookEditorUiDraft | null;
  onCreated?: (lookId: string) => void;
};

export function useLookEditor({
  mode,
  lookId,
  initialDraft = null,
  onCreated,
}: UseLookEditorArgs) {
  const { t } = useLocale();
  const tRef = useRef(t);
  tRef.current = t;
  const [draft, setDraft] = useState<LookEditorUiDraft>(
    () => initialDraft ?? defaultLookEditorUiDraft(t('libraryItems.looks.editor.newLook')),
  );
  const [baseline, setBaseline] = useState<LookEditorUiDraft>(() =>
    initialDraft
      ? defaultLookEditorUiDraft(initialDraft.displayName)
      : defaultLookEditorUiDraft(t('libraryItems.looks.editor.newLook')),
  );
  const [record, setRecord] = useState<LookProfileRecord | null>(null);
  const [versions, setVersions] = useState<LookProfileVersion[]>([]);
  const [loading, setLoading] = useState(mode === 'edit');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(
    initialDraft?.source === 'reference-analysis'
      ? t('libraryItems.looks.editor.analysisLoadedCreate')
      : null,
  );
  const [readOnly, setReadOnly] = useState(false);
  const onCreatedRef = useRef(onCreated);
  onCreatedRef.current = onCreated;

  const dirty = isLookEditorDirty(draft, baseline);

  useEffect(() => {
    if (mode !== 'edit' || !lookId) {
      setLoading(false);
      return;
    }
    let cancelled = false;
    setLoading(true);
    setError(null);
    void (async () => {
      try {
        const loaded = await getLookProfile(lookId);
        if (cancelled) return;
        if (!loaded) {
          setError(tRef.current('libraryItems.looks.editor.notFound'));
          setLoading(false);
          return;
        }
        if (loaded.status === 'archived') {
          setReadOnly(true);
          setStatusMessage(tRef.current('libraryItems.looks.editor.archivedReadOnly'));
        }
        const ui = uiDraftFromRecord(loaded);
        setRecord(loaded);
        setDraft(ui);
        setBaseline(ui);
        const history = await listLookProfileVersions(lookId);
        if (!cancelled) setVersions(history);
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : tRef.current('libraryItems.looks.editor.loadFailed'));
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [mode, lookId]);

  useEffect(() => {
    if (!dirty) return;
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [dirty]);

  const patchDraft = (patch: Partial<LookEditorUiDraft>) => {
    if (readOnly) return;
    setDraft((prev) => ({ ...prev, ...patch }));
    setStatusMessage(null);
  };

  /** Apply a new analysis result without saving (edit → Speichern = neue Version). */
  const applyAnalysisDraft = (next: LookEditorUiDraft) => {
    if (readOnly) return;
    setDraft(next);
    setStatusMessage(
      mode === 'edit'
        ? t('libraryItems.looks.editor.analysisLoadedEdit')
        : t('libraryItems.looks.editor.analysisLoadedCreate'),
    );
  };

  const reset = () => {
    setDraft(baseline);
    setStatusMessage(t('libraryItems.looks.editor.changesReset'));
  };

  const restoreVersion = (version: LookProfileVersion) => {
    if (readOnly) return;
    setDraft(uiDraftFromVersion(version));
    setStatusMessage(
      t('libraryItems.looks.editor.versionLoaded', { version: version.version }),
    );
  };

  const save = async () => {
    if (readOnly || saving) return;
    setSaving(true);
    setError(null);
    try {
      const writeDraft = toLookProfileWriteDraft(draft);
      if (mode === 'create' || !lookId) {
        const created = await createLookProfile({ draft: writeDraft });
        const ui = uiDraftFromRecord(created);
        setRecord(created);
        setDraft(ui);
        setBaseline(ui);
        setStatusMessage(t('libraryItems.looks.editor.saved'));
        onCreatedRef.current?.(created.profile.id);
        return;
      }
      const updated = await appendLookProfileVersion({
        profileId: lookId,
        draft: writeDraft,
      });
      const ui = uiDraftFromRecord(updated);
      setRecord(updated);
      setDraft(ui);
      setBaseline(ui);
      const history = await listLookProfileVersions(lookId);
      setVersions(history);
      setStatusMessage(t('libraryItems.looks.editor.versionSaved', { version: updated.profile.currentVersion }));
    } catch (err) {
      setError(err instanceof Error ? err.message : t('libraryItems.common.saveFailed'));
    } finally {
      setSaving(false);
    }
  };

  const duplicate = async () => {
    if (!lookId || saving) return;
    setSaving(true);
    setError(null);
    try {
      const copy = await duplicateLookProfile({
        sourceProfileId: lookId,
        displayName: t('libraryItems.looks.copySuffix', { name: draft.displayName.trim() || t('libraryItems.looks.fallbackName') }),
      });
      setStatusMessage(t('libraryItems.looks.editor.duplicated'));
      onCreatedRef.current?.(copy.profile.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : t('libraryItems.common.duplicateFailed'));
    } finally {
      setSaving(false);
    }
  };

  return {
    draft,
    baseline,
    patchDraft,
    applyAnalysisDraft,
    record,
    versions,
    loading,
    saving,
    error,
    statusMessage,
    readOnly,
    dirty,
    reset,
    restoreVersion,
    save,
    duplicate,
  };
}
