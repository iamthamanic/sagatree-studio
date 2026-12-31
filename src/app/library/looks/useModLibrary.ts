/**
 * useModLibrary — owner-scoped installed `.stmod` packages merged with Look profiles (#1550).
 * Location: src/app/library/looks/useModLibrary.ts
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  type InstalledModRecord,
  type ModLibraryFilterKind,
  type StmodValidationPreview,
} from '../../../domains/mods';
import {
  ModsApiError,
  deleteInstalledMod,
  importStmodFile,
  listInstalledMods,
  setInstalledModEnabled,
  validateStmodFile,
} from '../../../infrastructure/mods';
import { useLocale } from '../../../lib/i18n';

export interface UseModLibraryOptions {
  enabled?: boolean;
  canMutate?: boolean;
}

export interface UseModLibraryResult {
  installedMods: InstalledModRecord[];
  isLoading: boolean;
  error: string | null;
  kindFilter: ModLibraryFilterKind;
  setKindFilter: (next: ModLibraryFilterKind) => void;
  refresh: () => void;
  toggleModEnabled: (modId: string, enabled: boolean) => Promise<boolean>;
  removeMod: (modId: string) => Promise<boolean>;
  validateFile: (file: File) => Promise<StmodValidationPreview>;
  importFile: (file: File) => Promise<InstalledModRecord>;
}

export function useModLibrary(options: UseModLibraryOptions = {}): UseModLibraryResult {
  const { enabled = true, canMutate = true } = options;
  const { t } = useLocale();
  const [installedMods, setInstalledMods] = useState<InstalledModRecord[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [kindFilter, setKindFilter] = useState<ModLibraryFilterKind>('all');
  const [reloadToken, setReloadToken] = useState(0);
  const requestIdRef = useRef(0);

  useEffect(() => {
    if (!enabled) return;
    const requestId = requestIdRef.current + 1;
    requestIdRef.current = requestId;
    setIsLoading(true);
    setError(null);

    void listInstalledMods()
      .then((rows) => {
        if (requestIdRef.current !== requestId) return;
        setInstalledMods(rows);
      })
      .catch((err) => {
        if (requestIdRef.current !== requestId) return;
        if (err instanceof ModsApiError && err.status === 401) {
          setInstalledMods([]);
          return;
        }
        setError(t('libraryItems.mods.browser.loadFailed'));
        setInstalledMods([]);
      })
      .finally(() => {
        if (requestIdRef.current === requestId) setIsLoading(false);
      });
  }, [enabled, reloadToken, t]);

  const refresh = useCallback(() => setReloadToken((n) => n + 1), []);

  const invalidatePendingReads = useCallback(() => {
    requestIdRef.current += 1;
    setIsLoading(false);
  }, []);

  const toggleModEnabled = useCallback(
    async (modId: string, nextEnabled: boolean): Promise<boolean> => {
      if (!canMutate) return false;
      try {
        const updated = await setInstalledModEnabled(modId, nextEnabled);
        invalidatePendingReads();
        setInstalledMods((prev) => prev.map((entry) => (entry.id === modId ? updated : entry)));
        return true;
      } catch {
        return false;
      }
    },
    [canMutate, invalidatePendingReads],
  );

  const removeMod = useCallback(
    async (modId: string): Promise<boolean> => {
      if (!canMutate) return false;
      try {
        const deleted = await deleteInstalledMod(modId);
        if (deleted) {
          invalidatePendingReads();
          setInstalledMods((prev) => prev.filter((entry) => entry.id !== modId));
        }
        return deleted;
      } catch {
        return false;
      }
    },
    [canMutate, invalidatePendingReads],
  );

  const validateFile = useCallback(async (file: File): Promise<StmodValidationPreview> => {
    return validateStmodFile(file);
  }, []);

  const importFile = useCallback(
    async (file: File): Promise<InstalledModRecord> => {
      const saved = await importStmodFile(file);
      invalidatePendingReads();
      setInstalledMods((prev) => {
        const without = prev.filter((entry) => entry.id !== saved.id);
        return [saved, ...without];
      });
      return saved;
    },
    [invalidatePendingReads],
  );

  return {
    installedMods,
    isLoading,
    error,
    kindFilter,
    setKindFilter,
    refresh,
    toggleModEnabled,
    removeMod,
    validateFile,
    importFile,
  };
}
