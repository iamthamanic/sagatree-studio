/**
 * TraitCardPicker — card grid for one avatar trait group (live select, local loading/error).
 * Location: src/app/character/avatar/TraitCardPicker.tsx
 *
 * UX: one purpose (pick trait), large targets, selected ≠ color-only (ring + aria-pressed),
 * per-group loading, Retry preserves other editor state.
 */

import { useEffect, useRef, useState } from 'react';
import {
  getStarterOutfitGearStat,
  isAllowedTraitId,
  listTraitOptionsForGroup,
  traitGroupLabel,
  type AvatarTraitGroupId,
  type AvatarTraitOption,
  type ContentPackSetting,
} from '../../../domains/character/avatar';
import {
  hasModular3dAsset,
  resolveTraitThumbnailUrl,
  type TraitThumbnailGroup,
} from '../../../infrastructure/character/avatar/trait-asset-allowlist';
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
  thumbnailGroup?: TraitThumbnailGroup;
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
  thumbnailGroup,
}: TraitCardPickerProps) {
  const [localSetting, setLocalSetting] = useState<ContentPackSetting | 'all'>(settingFilter);
  const [failedThumbUrls, setFailedThumbUrls] = useState<Record<string, true>>({});
  const allOptions = (optionsOverride ?? listTraitOptionsForGroup(groupId, { setting: 'all' })).filter(
    (opt) => hasReal3dEffect(groupId, opt.id),
  );
  const hasFilterableSettings = allOptions.some((opt) => opt.setting === 'fantasy' || opt.setting === 'sci-fi');
  const rawOptions = optionsOverride
    ? optionsOverride.filter(
        (opt) => localSetting === 'all' || opt.setting === localSetting || opt.setting === 'neutral',
      )
    : listTraitOptionsForGroup(groupId, { setting: localSetting });
  const options = rawOptions.filter((opt) => hasReal3dEffect(groupId, opt.id));
  const label = labelOverride ?? traitGroupLabel(groupId);
  const activeGearStat = groupId === 'clothing' ? getStarterOutfitGearStat(value) : null;
  const activeGearLabel = groupId === 'clothing' ? allOptions.find((opt) => opt.id === value)?.label ?? value : null;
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
        {hasFilterableSettings ? (
          <div
            className="flex flex-wrap gap-1"
            role="group"
            aria-label={`Setting-Filter für ${label}`}
          >
            {(['all', 'fantasy', 'sci-fi'] as const).map((setting) => (
              <button
                key={setting}
                type="button"
                className={`min-h-11 min-w-11 rounded-md border px-2.5 py-1 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background ${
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
        ) : null}
        {loadState.status === 'loading' && (
          <span className="text-xs text-muted-foreground" role="status">
            Lade …
          </span>
        )}
      </div>

      {activeGearStat ? (
        <div
          className="flex flex-wrap items-center gap-1.5 rounded-md border border-border bg-card px-2.5 py-1.5 text-xs"
          data-testid="starter-gear-stat-summary"
          role="status"
          aria-live="polite"
        >
          {activeGearLabel ? <span className="font-semibold text-foreground">{activeGearLabel}:</span> : null}
          <span className="font-semibold text-foreground">{activeGearStat.armorClassLabel}</span>
          <span className="rounded-md bg-muted px-1.5 py-0.5 text-muted-foreground">{activeGearStat.categoryDe}</span>
          <span className="rounded-md bg-muted px-1.5 py-0.5 font-mono text-muted-foreground">
            {activeGearStat.weightKg.toFixed(1).replace('.', ',')} kg
          </span>
          <span className="text-muted-foreground">· Nur Vorschau (kein Einfluss auf Kampfwerte)</span>
        </div>
      ) : null}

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
          const thumbUrl = thumbnailGroup ? resolveTraitThumbnailUrl(thumbnailGroup, option.id) : null;
          const showThumb = Boolean(thumbUrl && !failedThumbUrls[thumbUrl]);
          const gearStat = groupId === 'clothing' ? getStarterOutfitGearStat(option.id) : null;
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
              className={`flex min-h-14 min-w-0 touch-manipulation flex-col items-stretch gap-1 rounded-lg border px-2.5 py-2 text-left transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background aria-disabled:cursor-not-allowed aria-disabled:opacity-60 ${
                selected
                  ? 'border-primary ring-2 ring-primary/70 bg-primary/10'
                  : 'border-border bg-card hover:border-accent'
              }`}
            >
              <span
                className={`relative w-full overflow-hidden rounded-md ${groupId === 'clothing' ? 'h-24 bg-[#181B21]' : 'h-16 bg-muted/40'}`}
                style={showThumb ? undefined : { background: traitSwatchClass(groupId, option.id) }}
                aria-hidden
              >
                {showThumb && thumbUrl ? (
                  <img
                    src={thumbUrl}
                    alt=""
                    loading="lazy"
                    className={`h-full w-full ${groupId === 'clothing' ? 'object-contain' : 'object-cover'}`}
                    onError={() =>
                      setFailedThumbUrls((prev) => (prev[thumbUrl] ? prev : { ...prev, [thumbUrl]: true }))
                    }
                  />
                ) : null}
                {badgeLabel ? (
                  <span
                    className={`absolute right-1.5 top-1.5 rounded-md px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${
                      is3d || isEarMorph
                        ? 'bg-primary text-primary-foreground'
                        : 'bg-background text-foreground'
                    }`}
                  >
                    {badgeLabel}
                  </span>
                ) : isBaseNone ? (
                  <span className="absolute right-1.5 top-1.5 rounded-md bg-background px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-foreground">
                    Basis
                  </span>
                ) : null}
              </span>
              <span className="min-w-0 break-words text-sm font-medium leading-tight">{option.label}</span>
              {gearStat ? (
                <span className="flex min-w-0 flex-wrap gap-1 text-[10px] leading-tight text-muted-foreground" data-gear-stat-chips={option.id}>
                  <span className="rounded-md bg-muted px-1 py-0.5 font-semibold text-foreground">{gearStat.armorClassLabel}</span>
                  <span className="rounded-md bg-muted px-1 py-0.5">{gearStat.categoryDe}</span>
                  <span className="rounded-md bg-muted px-1 py-0.5 font-mono">{gearStat.weightKg.toFixed(1).replace('.', ',')} kg</span>
                </span>
              ) : null}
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
