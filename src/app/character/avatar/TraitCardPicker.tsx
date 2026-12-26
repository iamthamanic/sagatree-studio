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
  type AvatarTraitOption,
  type ContentPackSetting,
} from '../../../domains/character/avatar';
import { hasModular3dAsset } from '../../../infrastructure/character/avatar/trait-asset-allowlist';
import { Button } from '../../../shared/ui/button';

export type TraitGroupLoadState =
  | { status: 'idle' }
  | { status: 'loading'; traitId: string }
  | { status: 'error'; traitId: string; message: string; retryable?: boolean };

const REAL_EAR_MORPH_IDS = new Set(['round', 'elf-long', 'orc-pointed']);

function hasReal3dEffect(groupId: AvatarTraitGroupId, optionId: string): boolean {
  if (optionId === 'none' || optionId === 'bald') return true;
  if (groupId === 'ears' && REAL_EAR_MORPH_IDS.has(optionId)) return true;
  return hasModular3dAsset(groupId, optionId);
}

interface TraitCardPickerProps {
  groupId: AvatarTraitGroupId;
  value: string;
  onChange: (traitId: string) => void;
  loadState: TraitGroupLoadState;
  onRetry?: (traitId: string) => void;
  settingFilter?: ContentPackSetting | 'all';
  labelOverride?: string;
  optionsOverride?: readonly AvatarTraitOption[];
  groupDataAttrOverride?: string;
  allowOptionIds?: readonly string[];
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
  labelOverride,
  optionsOverride,
  groupDataAttrOverride,
  allowOptionIds,
}: TraitCardPickerProps) {
  const [localSetting, setLocalSetting] = useState<ContentPackSetting | 'all'>(settingFilter);
  const rawOptions = optionsOverride
    ? optionsOverride.filter(
        (opt) => localSetting === 'all' || opt.setting === localSetting || opt.setting === 'neutral',
      )
    : listTraitOptionsForGroup(groupId, { setting: localSetting });
  const options = rawOptions.filter((opt) => hasReal3dEffect(groupId, opt.id));
  const label = labelOverride ?? traitGroupLabel(groupId);
  const listRef = useRef<HTMLDivElement>(null);
  const prevStatusRef = useRef(loadState.status);
  const retryInitiatedRef = useRef(false);

  useEffect(() => {
    setLocalSetting(settingFilter);
  }, [settingFilter]);

  useEffect(() => {
    const prev = prevStatusRef.current;
    prevStatusRef.current = loadState.status;
    if (prev !== 'idle' && loadState.status === 'idle' && retryInitiatedRef.current) {
      retryInitiatedRef.current = false;
      const selected = listRef.current?.querySelector<HTMLButtonElement>('[aria-pressed="true"]');
      selected?.focus();
    }
  }, [loadState.status]);

  useEffect(() => {
    // Keep focus inside group when selection changes via keyboard.
    if (!listRef.current) return;
    const selected = listRef.current.querySelector<HTMLButtonElement>('[aria-pressed="true"]');
    if (selected && document.activeElement?.closest('[data-trait-card-picker]') === listRef.current) {
      selected.focus();
    }
  }, [value]);

  return (
    <div className="space-y-2" data-trait-group={groupDataAttrOverride ?? groupId}>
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
          const isEarMorph = groupId === 'ears' && REAL_EAR_MORPH_IDS.has(option.id);
          const isBaseNone = option.id === 'none' || option.id === 'bald';
          const badgeLabel = is3d ? '3D' : isEarMorph ? 'Morph' : null;
          const badgeKind = is3d ? '3d' : isEarMorph ? 'morph' : 'base';
          return (
            <button
              key={option.id}
              type="button"
              data-trait-id={option.id}
              data-trait-asset-kind={badgeKind}
              aria-pressed={selected}
              aria-busy={loadingThis}
              aria-disabled={isGroupLoading || undefined}
              onClick={() => {
                if (isGroupLoading) return;
                const explicitlyAllowed = allowOptionIds?.includes(option.id) ?? false;
                if (!explicitlyAllowed && !isAllowedTraitId(groupId, option.id)) return;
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
                {badgeLabel ? (
                  <span
                    className={`absolute right-1.5 top-1.5 rounded px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wide ${
                      is3d || isEarMorph
                        ? 'bg-primary text-primary-foreground'
                        : 'bg-background/85 text-foreground/80'
                    }`}
                  >
                    {badgeLabel}
                  </span>
                ) : isBaseNone ? (
                  <span className="absolute right-1.5 top-1.5 rounded bg-background/85 px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wide text-foreground/80">
                    Basis
                  </span>
                ) : null}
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
          {onRetry && loadState.retryable !== false && (
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="min-h-11 shrink-0"
              onClick={() => {
                retryInitiatedRef.current = true;
                onRetry(loadState.traitId);
              }}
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
 * Synchronous trait apply controller — validates allowlist, applies immediately,
 * and surfaces live GLB loading/error states reported by AvatarModularTraitsRuntime.
 */
export function useTraitApplyController(
  apply: (groupId: AvatarTraitGroupId, traitId: string) => void,
  runtimeLoadStates?: Partial<Record<AvatarTraitGroupId, TraitGroupLoadState>>,
) {
  const [localErrors, setLocalErrors] = useState<
    Partial<Record<AvatarTraitGroupId, TraitGroupLoadState>>
  >({});

  const clearLocalError = (groupId: AvatarTraitGroupId) => {
    setLocalErrors((prev) => {
      if (!(groupId in prev)) return prev;
      const next = { ...prev };
      delete next[groupId];
      return next;
    });
  };

  const requestApply = (groupId: AvatarTraitGroupId, traitId: string) => {
    if (!isAllowedTraitId(groupId, traitId)) {
      setLocalErrors((prev) => ({
        ...prev,
        [groupId]: {
          status: 'error',
          traitId,
          message: 'Dieses Merkmal ist nicht erlaubt.',
          retryable: false,
        },
      }));
      return;
    }

    clearLocalError(groupId);
    try {
      apply(groupId, traitId);
    } catch {
      setLocalErrors((prev) => ({
        ...prev,
        [groupId]: {
          status: 'error',
          traitId,
          message: 'Merkmal konnte nicht angewendet werden.',
          retryable: true,
        },
      }));
    }
  };

  return {
    getState(groupId: AvatarTraitGroupId): TraitGroupLoadState {
      return localErrors[groupId] ?? runtimeLoadStates?.[groupId] ?? { status: 'idle' };
    },
    clearLocalError,
    requestApply,
  };
}
