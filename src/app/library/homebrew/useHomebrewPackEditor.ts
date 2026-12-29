/**
 * Stateful editor hook for Homebrew pack authoring, versioning & preview rolls (HB-03).
 * Location: src/app/library/homebrew/useHomebrewPackEditor.ts
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  DEFAULT_TEST_CHARACTERS,
  DEFAULT_TEST_WORLD_PROFILES,
  SAGATREE_CORE_CATALOG_V01,
  cloneCatalogEntryToPack,
  computeHomebrewPackChecksum,
  deriveEntrySupportTier,
  evaluateHomebrewEntryPreview,
  validateHomebrewPack,
  type HomebrewEntry,
  type HomebrewPackRecord,
  type HomebrewPackReleaseRecord,
  type HomebrewPreviewResult,
  type HomebrewTestCharacter,
  type HomebrewTestWorldProfile,
  type HomebrewValidationReport,
} from '../../../domains/homebrew';
import { HomebrewApiError, homebrewService } from '../../../infrastructure/homebrew';
import { createEntryId } from './homebrewUiHelpers';

export interface UseHomebrewPackEditorResult {
  readonly pack: HomebrewPackRecord | null;
  readonly draftName: string;
  readonly draftDescription: string;
  readonly draftEntries: readonly HomebrewEntry[];
  readonly selectedEntryId: string | null;
  readonly selectedEntry: HomebrewEntry | null;
  readonly releases: readonly HomebrewPackReleaseRecord[];
  readonly isLoading: boolean;
  readonly isSaving: boolean;
  readonly isReleasing: boolean;
  readonly isDirty: boolean;
  readonly loadError: string | null;
  readonly saveError: string | null;
  readonly validation: HomebrewValidationReport | null;
  readonly previewCharacterId: string;
  readonly previewWorldId: string;
  readonly previewD20Input: string;
  readonly previewResistanceInput: string;
  readonly previewSituationalConfirmed: boolean;
  readonly previewItemLearned: boolean;
  readonly previewUsesByEntry: Readonly<Record<string, number>>;
  readonly previewResult: HomebrewPreviewResult | null;
  readonly lastExecutedRoll: HomebrewPreviewResult | null;
  readonly setDraftName: (name: string) => void;
  readonly setDraftDescription: (description: string) => void;
  readonly selectEntry: (id: string | null) => void;
  readonly addEntry: (entry: HomebrewEntry) => void;
  readonly copyFromCatalog: (catalogEntry: HomebrewEntry, customName?: string) => HomebrewEntry;
  readonly updateEntry: (entryId: string, updater: (prev: HomebrewEntry) => HomebrewEntry) => void;
  readonly removeEntry: (entryId: string) => void;
  readonly reorderEntry: (entryId: string, direction: 'up' | 'down') => void;
  readonly saveDraft: () => Promise<{ readonly ok: boolean; readonly errorCode?: string }>;
  readonly releaseVersion: (notes: string) => Promise<{ readonly ok: boolean; readonly version?: number; readonly errorCode?: string }>;
  readonly reload: () => Promise<void>;
  readonly setPreviewCharacterId: (id: string) => void;
  readonly setPreviewWorldId: (id: string) => void;
  readonly setPreviewD20Input: (val: string) => void;
  readonly setPreviewResistanceInput: (val: string) => void;
  readonly setPreviewSituationalConfirmed: (val: boolean) => void;
  readonly setPreviewItemLearned: (val: boolean) => void;
  readonly runTestRoll: () => Promise<HomebrewPreviewResult | null>;
  readonly resetSimulatedUses: () => void;
  readonly activeCharacter: HomebrewTestCharacter;
  readonly activeWorld: HomebrewTestWorldProfile;
}

export function useHomebrewPackEditor(packPublicId: string): UseHomebrewPackEditorResult {
  const [pack, setPack] = useState<HomebrewPackRecord | null>(null);
  const [draftName, setDraftNameState] = useState('');
  const [draftDescription, setDraftDescriptionState] = useState('');
  const [draftEntries, setDraftEntries] = useState<readonly HomebrewEntry[]>([]);
  const [selectedEntryId, setSelectedEntryId] = useState<string | null>(null);
  const [releases, setReleases] = useState<readonly HomebrewPackReleaseRecord[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [isReleasing, setIsReleasing] = useState(false);
  const [isDirty, setIsDirty] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);

  const [previewCharacterId, setPreviewCharacterId] = useState(DEFAULT_TEST_CHARACTERS[0]!.id);
  const [previewWorldId, setPreviewWorldId] = useState(DEFAULT_TEST_WORLD_PROFILES[0]!.id);
  const [previewD20Input, setPreviewD20Input] = useState('9');
  const [previewResistanceInput, setPreviewResistanceInput] = useState('');
  const [previewSituationalConfirmed, setPreviewSituationalConfirmed] = useState(true);
  const [previewItemLearned, setPreviewItemLearned] = useState(true);
  const [previewUsesByEntry, setPreviewUsesByEntry] = useState<Record<string, number>>({});
  const [previewResult, setPreviewResult] = useState<HomebrewPreviewResult | null>(null);
  const [lastExecutedRoll, setLastExecutedRoll] = useState<HomebrewPreviewResult | null>(null);
  const editRevisionRef = useRef(0);

  const hydrate = useCallback((loaded: HomebrewPackRecord, loadedReleases: readonly HomebrewPackReleaseRecord[]) => {
    setPack(loaded);
    setDraftNameState(loaded.name);
    setDraftDescriptionState(loaded.description);
    setDraftEntries(loaded.entries);
    setReleases(loadedReleases);
    editRevisionRef.current = 0;
    setIsDirty(false);
    setSaveError(null);
    setSelectedEntryId((current) => {
      if (current && loaded.entries.some((entry) => entry.id === current)) return current;
      return loaded.entries[0]?.id ?? null;
    });
  }, []);

  const reload = useCallback(async () => {
    setIsLoading(true);
    setLoadError(null);
    try {
      const [loadedPack, loadedReleases] = await Promise.all([
        homebrewService.getPack(packPublicId),
        homebrewService.listReleases(packPublicId),
      ]);
      hydrate(loadedPack, loadedReleases);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'load-error');
    } finally {
      setIsLoading(false);
    }
  }, [packPublicId, hydrate]);

  useEffect(() => {
    void reload();
  }, [reload]);

  const setDraftName = useCallback((name: string) => {
    editRevisionRef.current += 1;
    setDraftNameState(name);
    setIsDirty(true);
  }, []);

  const setDraftDescription = useCallback((description: string) => {
    editRevisionRef.current += 1;
    setDraftDescriptionState(description);
    setIsDirty(true);
  }, []);

  const addEntry = useCallback((entry: HomebrewEntry) => {
    editRevisionRef.current += 1;
    setDraftEntries((prev) => [...prev, entry]);
    setSelectedEntryId(entry.id);
    setIsDirty(true);
  }, []);

  const copyFromCatalog = useCallback((catalogEntry: HomebrewEntry, customName?: string): HomebrewEntry => {
    editRevisionRef.current += 1;
    const newId = createEntryId(catalogEntry.id.replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, 18));
    const cloned = cloneCatalogEntryToPack(catalogEntry, {
      id: newId,
      name: customName ?? `${catalogEntry.name} (Kopie)`,
      catalogVersion: SAGATREE_CORE_CATALOG_V01.schemaVersion,
      catalogCommitSha: SAGATREE_CORE_CATALOG_V01.sourceCommitSha,
    });
    setDraftEntries((prev) => [...prev, cloned]);
    setSelectedEntryId(cloned.id);
    setIsDirty(true);
    return cloned;
  }, []);

  const updateEntry = useCallback((entryId: string, updater: (prev: HomebrewEntry) => HomebrewEntry) => {
    editRevisionRef.current += 1;
    setDraftEntries((prev) =>
      prev.map((entry) => {
        if (entry.id !== entryId) return entry;
        const next = updater(entry);
        return { ...next, support: deriveEntrySupportTier(next.effects) };
      }),
    );
    setIsDirty(true);
  }, []);

  const removeEntry = useCallback((entryId: string) => {
    editRevisionRef.current += 1;
    setDraftEntries((prev) => {
      const next = prev.filter((entry) => entry.id !== entryId);
      setSelectedEntryId((current) => (current === entryId ? (next[0]?.id ?? null) : current));
      return next;
    });
    setIsDirty(true);
  }, []);

  const reorderEntry = useCallback((entryId: string, direction: 'up' | 'down') => {
    editRevisionRef.current += 1;
    setDraftEntries((prev) => {
      const index = prev.findIndex((entry) => entry.id === entryId);
      if (index < 0) return prev;
      const targetIndex = direction === 'up' ? index - 1 : index + 1;
      if (targetIndex < 0 || targetIndex >= prev.length) return prev;
      const copy = [...prev];
      const [moved] = copy.splice(index, 1);
      copy.splice(targetIndex, 0, moved!);
      return copy;
    });
    setIsDirty(true);
  }, []);

  const selectedEntry = useMemo(
    () => draftEntries.find((entry) => entry.id === selectedEntryId) ?? null,
    [draftEntries, selectedEntryId],
  );

  const liveManifestAndEntries = useMemo(() => {
    if (!pack) return null;
    const baseManifest = {
      ...pack.manifest,
      name: draftName.trim() || pack.manifest.name,
      description: draftDescription,
    };
    const { checksum: _ignored, ...withoutChecksum } = baseManifest;
    return {
      manifest: {
        ...withoutChecksum,
        checksum: computeHomebrewPackChecksum(withoutChecksum, draftEntries),
      },
      entries: draftEntries,
    };
  }, [pack, draftName, draftDescription, draftEntries]);

  const validation = useMemo(
    () => (liveManifestAndEntries ? validateHomebrewPack(liveManifestAndEntries) : null),
    [liveManifestAndEntries],
  );

  const activeCharacter = useMemo<HomebrewTestCharacter>(() => {
    const base =
      DEFAULT_TEST_CHARACTERS.find((c) => c.id === previewCharacterId) ?? DEFAULT_TEST_CHARACTERS[0]!;
    const learnedIds = previewItemLearned ? draftEntries.map((entry) => entry.id) : [];
    return { ...base, learnedEntryIds: learnedIds };
  }, [previewCharacterId, previewItemLearned, draftEntries]);

  const activeWorld = useMemo<HomebrewTestWorldProfile>(
    () =>
      DEFAULT_TEST_WORLD_PROFILES.find((w) => w.id === previewWorldId) ?? DEFAULT_TEST_WORLD_PROFILES[0]!,
    [previewWorldId],
  );

  // Instant read-only live preview evaluation (zero mutation).
  useEffect(() => {
    if (!liveManifestAndEntries || !selectedEntry) {
      setPreviewResult(null);
      return;
    }
    const parsedD20 = previewD20Input.trim() ? Number.parseInt(previewD20Input, 10) : undefined;
    const parsedRes = previewResistanceInput.trim()
      ? Number.parseInt(previewResistanceInput, 10)
      : undefined;
    const usedCount = previewUsesByEntry[
      selectedEntry.effects.find((effect) => effect.type === 'item_ability_ref')?.type === 'item_ability_ref'
        ? selectedEntry.effects.find((effect) => effect.type === 'item_ability_ref')!.targetEntryId
        : selectedEntry.id
    ] ?? 0;

    setPreviewResult(
      evaluateHomebrewEntryPreview({
        pack: liveManifestAndEntries,
        entryId: selectedEntry.id,
        character: activeCharacter,
        worldProfile: activeWorld,
        targetResistance: Number.isFinite(parsedRes) ? parsedRes : undefined,
        usedCount,
        d20Natural: Number.isFinite(parsedD20) ? parsedD20 : 9,
        situationalConfirmed: previewSituationalConfirmed,
      }),
    );
  }, [
    liveManifestAndEntries,
    selectedEntry,
    activeCharacter,
    activeWorld,
    previewD20Input,
    previewResistanceInput,
    previewSituationalConfirmed,
    previewUsesByEntry,
  ]);

  const saveDraft = useCallback(async () => {
    if (!pack) return { ok: false, errorCode: 'missing-pack' };
    const submittedRevision = editRevisionRef.current;
    setIsSaving(true);
    setSaveError(null);
    try {
      const updated = await homebrewService.updateDraft(pack.publicId, {
        expectedDraftVersion: pack.draftVersion,
        name: draftName.trim() || pack.name,
        description: draftDescription,
        entries: draftEntries,
      });
      // Always advance server revision so subsequent saves stay aligned.
      setPack(updated);
      // Preserve edits typed while the PATCH request was in flight.
      if (editRevisionRef.current === submittedRevision) {
        setDraftNameState(updated.name);
        setDraftDescriptionState(updated.description);
        setDraftEntries(updated.entries);
        setIsDirty(false);
      }
      return { ok: true };
    } catch (err) {
      const code = err instanceof HomebrewApiError ? err.code : 'save-error';
      setSaveError(code);
      return { ok: false, errorCode: code };
    } finally {
      setIsSaving(false);
    }
  }, [pack, draftName, draftDescription, draftEntries]);

  const releaseVersion = useCallback(
    async (notes: string) => {
      if (!pack) return { ok: false, errorCode: 'missing-pack' };
      setIsReleasing(true);
      setSaveError(null);
      try {
        if (isDirty) {
          const saved = await saveDraft();
          if (!saved.ok) return saved;
        }
        const created = await homebrewService.createRelease(pack.publicId, notes);
        const [refreshedPack, refreshedReleases] = await Promise.all([
          homebrewService.getPack(pack.publicId),
          homebrewService.listReleases(pack.publicId),
        ]);
        hydrate(refreshedPack, refreshedReleases);
        return { ok: true, version: created.version };
      } catch (err) {
        const code = err instanceof HomebrewApiError ? err.code : 'release-error';
        setSaveError(code);
        return { ok: false, errorCode: code };
      } finally {
        setIsReleasing(false);
      }
    },
    [pack, isDirty, saveDraft, hydrate],
  );

  // Clear last executed roll when switching target entry or preview inputs (never when consuming a use).
  useEffect(() => {
    setLastExecutedRoll(null);
  }, [
    selectedEntryId,
    previewCharacterId,
    previewWorldId,
    previewD20Input,
    previewResistanceInput,
    previewSituationalConfirmed,
    previewItemLearned,
  ]);

  const runTestRoll = useCallback(async () => {
    if (!liveManifestAndEntries || !selectedEntry) return null;
    const itemRef = selectedEntry.effects.find((effect) => effect.type === 'item_ability_ref');
    const counterKey =
      itemRef && itemRef.type === 'item_ability_ref' && itemRef.shareUsageCounter
        ? itemRef.targetEntryId
        : selectedEntry.id;
    const usedBefore = previewUsesByEntry[counterKey] ?? 0;
    const parsedD20 = previewD20Input.trim() ? Number.parseInt(previewD20Input, 10) : undefined;
    const parsedRes = previewResistanceInput.trim()
      ? Number.parseInt(previewResistanceInput, 10)
      : undefined;

    const result = evaluateHomebrewEntryPreview({
      pack: liveManifestAndEntries,
      entryId: selectedEntry.id,
      character: activeCharacter,
      worldProfile: activeWorld,
      targetResistance: Number.isFinite(parsedRes) ? parsedRes : undefined,
      usedCount: usedBefore,
      d20Natural: Number.isFinite(parsedD20) ? parsedD20 : undefined,
      situationalConfirmed: previewSituationalConfirmed,
    });
    setLastExecutedRoll(result);
    if (!result.blocked && result.usedAfter !== result.usedBefore) {
      setPreviewUsesByEntry((prev) => ({ ...prev, [counterKey]: result.usedAfter }));
    }
    return result;
  }, [
    liveManifestAndEntries,
    selectedEntry,
    activeCharacter,
    activeWorld,
    previewD20Input,
    previewResistanceInput,
    previewSituationalConfirmed,
    previewUsesByEntry,
  ]);

  const resetSimulatedUses = useCallback(() => {
    setPreviewUsesByEntry({});
    setLastExecutedRoll(null);
  }, []);

  return {
    pack,
    draftName,
    draftDescription,
    draftEntries,
    selectedEntryId,
    selectedEntry,
    releases,
    isLoading,
    isSaving,
    isReleasing,
    isDirty,
    loadError,
    saveError,
    validation,
    previewCharacterId,
    previewWorldId,
    previewD20Input,
    previewResistanceInput,
    previewSituationalConfirmed,
    previewItemLearned,
    previewUsesByEntry,
    previewResult,
    lastExecutedRoll,
    setDraftName,
    setDraftDescription,
    selectEntry: setSelectedEntryId,
    addEntry,
    copyFromCatalog,
    updateEntry,
    removeEntry,
    reorderEntry,
    saveDraft,
    releaseVersion,
    reload,
    setPreviewCharacterId,
    setPreviewWorldId,
    setPreviewD20Input,
    setPreviewResistanceInput,
    setPreviewSituationalConfirmed,
    setPreviewItemLearned,
    runTestRoll,
    resetSimulatedUses,
    activeCharacter,
    activeWorld,
  };
}
