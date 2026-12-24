/**
 * TraitCardPicker — card grid for one avatar trait group (live select, local loading/error).
 * Location: src/app/character/avatar/TraitCardPicker.tsx
 *
 * UX: one purpose (pick trait), large targets, selected ≠ color-only (ring + aria-pressed),
 * per-group loading, Retry preserves other editor state.
 */

import { useEffect, useRef, useState } from 'react';
import {
  isAllowedTraitId,
  listTraitOptionsForGroup,
  traitGroupLabel,
  type AvatarTraitGroupId,
  type ContentPackSetting,
} from '../../../domains/character/avatar';
import { hasModular3dAsset } from '../../../infrastructure/character/avatar/trait-asset-allowlist';
import { Button } from '../../../shared/ui/button';

export type TraitGroupLoadState =
  | { status: 'idle' }
  | { status: 'loading'; traitId: string }
  | { status: 'error'; traitId: string; message: string };

interface TraitCardPickerProps {
  groupId: AvatarTraitGroupId;
  value: string;
  onChange: (traitId: string) => void;
  loadState: TraitGroupLoadState;
  onRetry?: (traitId: string) => void;
  settingFilter?: ContentPackSetting | 'all';
}

function traitSwatchClass(groupId: AvatarTraitGroupId, traitId: string): string {
  // Deterministic pastel from id hash — visual thumb without remote images.
  let hash = 0;
  const seed = `${groupId}:${traitId}`;
  for (let i = 0; i < seed.length; i += 1) hash = (hash * 31 + seed.charCodeAt(i)) | 0;
  const hue = Math.abs(hash) % 360;
  return `hsl(${hue} 42% 38%)`;
}

function formatSettingLabel(setting: ContentPackSetting | 'neutral'): string {
  if (setting === 'fantasy') return 'Fantasy';
  if (setting === 'sci-fi') return 'Sci-Fi';
  return 'Neutral';
}

export function TraitCardPicker({
  groupId,
  value,
  onChange,
  loadState,
  onRetry,
  settingFilter = 'all',
}: TraitCardPickerProps) {
  const [localSetting, setLocalSetting] = useState<ContentPackSetting | 'all'>(settingFilter);
  const options = listTraitOptionsForGroup(groupId, { setting: localSetting });
  const label = traitGroupLabel(groupId);
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setLocalSetting(settingFilter);
  }, [settingFilter]);

  useEffect(() => {
    // Keep focus inside group when selection changes via keyboard.
    if (!listRef.current) return;
    const selected = listRef.current.querySelector<HTMLButtonElement>('[aria-pressed="true"]');
    if (selected && document.activeElement?.closest('[data-trait-card-picker]') === listRef.current) {
      selected.focus();
    }
  }, [value]);

  return (
    <div className="space-y-2" data-trait-group={groupId}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm font-medium">{label}</p>
        <div
          className="flex flex-wrap gap-1"
          role="group"
          aria-label={`Setting-Filter für ${label}`}
        >
          {(['all', 'fantasy', 'sci-fi'] as const).map((setting) => (
            <button
              key={setting}
              type="button"
              className={`min-h-11 rounded border px-2.5 py-1 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background ${
                localSetting === setting
                  ? 'border-primary bg-primary text-primary-foreground hover:border-accent'
                  : 'border-border bg-background hover:border-accent hover:text-foreground'
              }`}
              data-content-pack-setting={setting}
              aria-pressed={localSetting === setting}
              onClick={() => setLocalSetting(setting)}
            >
              {setting === 'all' ? 'Alle' : setting === 'fantasy' ? 'Fantasy' : 'Sci-Fi'}
            </button>
          ))}
        </div>
        {loadState.status === 'loading' && (
          <span className="text-xs text-muted-foreground" role="status">
            Lade …
          </span>
        )}
      </div>

      {options.length === 0 ? (
        <p
          className="rounded-md border border-border bg-muted/20 px-3 py-2 text-xs text-muted-foreground"
          data-content-pack-empty
          role="status"
        >
          Keine kompatiblen Assets für diesen Filter.
        </p>
      ) : (
      <div
        ref={listRef}
        data-trait-card-picker
        data-content-pack-picker
        role="group"
        aria-label={label}
        className="grid max-w-full grid-cols-2 gap-2 overflow-x-hidden sm:grid-cols-2"
      >
        {options.map((option) => {
          const selected = option.id === value;
          const isGroupLoading = loadState.status === 'loading';
          const loadingThis =
            isGroupLoading && loadState.traitId === option.id;
          const is3d = hasModular3dAsset(groupId, option.id);
          return (
            <button
              key={option.id}
              type="button"
              data-trait-id={option.id}
              data-trait-asset-kind={is3d ? '3d' : 'tag'}
              aria-pressed={selected}
              aria-busy={loadingThis}
              aria-disabled={isGroupLoading || undefined}
              onClick={() => {
                if (isGroupLoading) return;
                if (!isAllowedTraitId(groupId, option.id)) return;
                onChange(option.id);
              }}
              className={`flex min-h-14 touch-manipulation flex-col items-stretch gap-1 rounded-lg border px-2.5 py-2 text-left transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background aria-disabled:opacity-60 ${
                selected
                  ? 'border-primary ring-2 ring-primary/70 bg-primary/10'
                  : 'border-border bg-card hover:border-accent'
              }`}
            >
              <span
                className="relative h-8 w-full rounded-md"
                style={{ background: traitSwatchClass(groupId, option.id) }}
                aria-hidden
              >
                <span
                  className={`absolute right-1.5 top-1.5 rounded px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wide ${
                    is3d
                      ? 'bg-primary text-primary-foreground'
                      : 'bg-background/85 text-foreground/80'
                  }`}
                >
                  {is3d ? '3D' : 'Tag'}
                </span>
              </span>
              <span className="text-sm font-medium leading-tight">{option.label}</span>
              {option.setting ? (
                <span className="text-[10px] text-muted-foreground">
                  {formatSettingLabel(option.setting)}
                </span>
              ) : null}
              {loadingThis && (
                <span className="text-[10px] text-accent">Wird angewendet …</span>
              )}
            </button>
          );
        })}
      </div>
      )}

      {loadState.status === 'error' && (
        <div
          className="flex flex-wrap items-center gap-2 rounded-md border border-destructive/40 bg-destructive/10 px-2.5 py-2 text-xs text-destructive"
          role="alert"
        >
          <span className="min-w-0 flex-1">{loadState.message}</span>
          {onRetry && (
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="shrink-0"
              onClick={() => onRetry(loadState.traitId)}
            >
              Erneut versuchen
            </Button>
          )}
        </div>
      )}
    </div>
  );
}

/**
 * Local async apply helper — simulates trait load, fails closed on unknown ids.
 * Stale generations are discarded by the caller via generation counter.
 */
export function useTraitApplyController(
  apply: (groupId: AvatarTraitGroupId, traitId: string) => void,
) {
  const [states, setStates] = useState<
    Partial<Record<AvatarTraitGroupId, TraitGroupLoadState>>
  >({});
  const generationRef = useRef<Partial<Record<AvatarTraitGroupId, number>>>({});
  const timersRef = useRef<Partial<Record<AvatarTraitGroupId, number>>>({});

  useEffect(() => {
    const timers = timersRef.current;
    return () => {
      for (const timerId of Object.values(timers)) {
        if (typeof timerId === 'number') window.clearTimeout(timerId);
      }
    };
  }, []);

  const setIdle = (groupId: AvatarTraitGroupId) => {
    setStates((prev) => ({ ...prev, [groupId]: { status: 'idle' } }));
  };

  const requestApply = (groupId: AvatarTraitGroupId, traitId: string) => {
    const prevTimer = timersRef.current[groupId];
    if (typeof prevTimer === 'number') {
      window.clearTimeout(prevTimer);
      delete timersRef.current[groupId];
    }

    if (!isAllowedTraitId(groupId, traitId)) {
      setStates((prev) => ({
        ...prev,
        [groupId]: {
          status: 'error',
          traitId,
          message: 'Dieses Merkmal ist nicht erlaubt.',
        },
      }));
      return;
    }

    const generation = (generationRef.current[groupId] ?? 0) + 1;
    generationRef.current[groupId] = generation;
    setStates((prev) => ({
      ...prev,
      [groupId]: { status: 'loading', traitId },
    }));

    timersRef.current[groupId] = window.setTimeout(() => {
      delete timersRef.current[groupId];
      if (generationRef.current[groupId] !== generation) return;
      try {
        apply(groupId, traitId);
        setIdle(groupId);
      } catch {
        setStates((prev) => ({
          ...prev,
          [groupId]: {
            status: 'error',
            traitId,
            message: 'Merkmal konnte nicht angewendet werden.',
          },
        }));
      }
    }, 120);
  };

  return {
    getState(groupId: AvatarTraitGroupId): TraitGroupLoadState {
      return states[groupId] ?? { status: 'idle' };
    },
    requestApply,
  };
}
