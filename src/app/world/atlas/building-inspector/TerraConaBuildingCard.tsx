/**
 * TerraConaBuildingCard — Beginner-friendly building inspector inside `#atlas-tools-drawer`:
 * inline-editable header + archetype badge + physical metrics (`Höhe · Grundfläche · X Etagen`),
 * primary Petrol CTA (`Innenraum öffnen`), clickable floor stack, collapsible Appearance & Position,
 * and Delete/Restore controls.
 * Location: src/app/world/atlas/building-inspector/TerraConaBuildingCard.tsx
 */
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  ArrowCounterClockwise,
  DoorOpen,
  Trash,
  X,
} from '@phosphor-icons/react';
import { Button } from '../../../../shared/ui/button';
import { Input } from '../../../../shared/ui/input';
import {
  getTerraConaAssetPhysicalMeta,
  previewTerraConaBuildingInteriorMeta,
  terraConaBuildingKey,
  terraConaBuildingShortLabel,
} from '../../../../domains/world/terra-cona';
import { useLocale } from '../../../../lib/i18n';
import {
  ARCHETYPE_ICON_MAP,
  getArchetypeLabel,
  type TerraConaBuildingCardProps,
} from './building-inspector-meta';
import { TerraConaFloorStack } from './TerraConaFloorStack';
import { TerraConaBuildingAppearanceSection } from './TerraConaBuildingAppearanceSection';

export function TerraConaBuildingCard({
  hit,
  isPersisted,
  persistedSeedOffset,
  canEdit,
  isPlayerView,
  isMoving,
  onClose,
  onEnter,
  onUpdate,
  onDelete,
  onRestore,
  onReforgePersisted,
  onToggleMoveMode,
  onBatchStart,
  onBatchEnd,
  stretchBlockedReason,
}: TerraConaBuildingCardProps) {
  const { t, locale } = useLocale();
  const idPrefix = useId();
  const [draftName, setDraftName] = useState<{ readonly base: string; readonly value: string } | null>(null);

  const sliderBatchActiveRef = useRef(false);
  const onBatchEndRef = useRef(onBatchEnd);
  onBatchEndRef.current = onBatchEnd;
  const endSliderBatch = () => {
    if (!sliderBatchActiveRef.current) return;
    sliderBatchActiveRef.current = false;
    onBatchEndRef.current?.();
  };
  const startSliderBatch = () => {
    if (sliderBatchActiveRef.current) return;
    sliderBatchActiveRef.current = true;
    onBatchStart?.();
  };
  useEffect(() => {
    return () => {
      if (sliderBatchActiveRef.current) {
        sliderBatchActiveRef.current = false;
        onBatchEndRef.current?.();
      }
    };
  }, []);

  const baseName = hit.customName ?? '';
  const displayName = draftName && draftName.base === baseName ? draftName.value : baseName;
  const label = terraConaBuildingShortLabel({
    capital: hit.capital,
    buildingId: hit.buildingId,
    assetId: hit.assetId,
    landmark: hit.landmark,
    customName: hit.customName,
    kind: hit.kind,
    siteName: hit.siteName,
  });
  const showGm = canEdit && !isPlayerView;
  const effectiveSeedOffset =
    isPersisted && persistedSeedOffset !== undefined ? persistedSeedOffset : hit.interiorSeedOffset;
  const isDungeonPoi = hit.kind === 'dungeon_poi';
  const bKey = terraConaBuildingKey({ capital: hit.capital, buildingId: hit.buildingId });

  const physicalMeta = useMemo(() => getTerraConaAssetPhysicalMeta(hit.assetId), [hit.assetId]);
  const ArchetypeIcon = ARCHETYPE_ICON_MAP[physicalMeta.archetype];

  const interiorMeta = useMemo(
    () =>
      previewTerraConaBuildingInteriorMeta({
        capital: hit.capital,
        buildingId: hit.buildingId,
        assetId: hit.assetId,
        landmark: hit.landmark,
        customName: hit.customName,
        kind: hit.kind,
        siteName: hit.siteName,
        scale: hit.scale,
        ...(showGm
          ? {
              interiorUpperFloors: hit.interiorUpperFloors,
              interiorHasCellar: hit.interiorHasCellar,
              interiorHasSecretDungeon: hit.interiorHasSecretDungeon,
              interiorDungeonTheme: hit.interiorDungeonTheme,
              interiorSeedOffset: effectiveSeedOffset,
              interiorSecretForPlayers: hit.interiorSecretForPlayers,
            }
          : {}),
      }),
    [hit, showGm, effectiveSeedOffset],
  );

  const visibleFloorTotal = 1 + interiorMeta.upperFloors + (interiorMeta.hasCellar ? 1 : 0);
  const blockedForPlayer = isPlayerView && (!isPersisted || hit.interiorSecretForPlayers === true);
  const enterLabel = showGm
    ? t('editors.atlas.inspector.openInterior')
    : isDungeonPoi
      ? t('editors.atlas.inspector.enterDungeon')
      : t('editors.atlas.inspector.enterHouse');

  return (
    <section
      role="region"
      aria-label={`${label}`}
      data-terra-cona-building-card
      data-terra-cona-building-id={hit.buildingId}
      data-terra-cona-building-key={bKey}
      data-terra-cona-building-kind={hit.kind}
      className="w-full min-w-0 space-y-3 rounded-xl border border-primary/65 bg-background/75 p-3"
    >
      {/* Header: inline-editable name, archetype badge, physical summary */}
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0 flex-1 space-y-1">
          {showGm && onUpdate ? (
            <Input
              id={`${idPrefix}-name`}
              aria-label={t('editors.atlas.inspector.nameLabel')}
              data-terra-cona-edit-name
              maxLength={80}
              placeholder={label}
              value={displayName}
              onChange={(ev) => {
                const val = ev.target.value;
                setDraftName({ base: baseName, value: val });
                onUpdate(hit, { customName: val });
              }}
              onBlur={() => setDraftName(null)}
              className="min-h-11 w-full text-sm font-bold"
            />
          ) : (
            <span className="block truncate text-sm font-bold text-foreground">{label}</span>
          )}
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="inline-flex items-center gap-1 rounded border border-accent/45 bg-accent/10 px-1.5 py-0.5 text-[10px] font-semibold text-foreground">
              <ArchetypeIcon className="size-3 shrink-0" weight="regular" aria-hidden />
              {getArchetypeLabel(physicalMeta.archetype, locale)}
            </span>
            <span
              className={`rounded border px-1.5 py-0.5 text-[10px] font-semibold ${
                isPersisted
                  ? 'border-primary/60 bg-primary/15 text-primary'
                  : 'border-border bg-muted/60 text-muted-foreground'
              }`}
            >
              {isPersisted ? t('editors.atlas.inspector.persisted') : t('editors.atlas.inspector.onDemand')}
            </span>
          </div>
          <p className="font-mono text-[10px] text-muted-foreground tabular-nums">
            {Math.round(physicalMeta.heightM * hit.scale)} m · {Math.round(physicalMeta.widthM * hit.scale)}×{Math.round(physicalMeta.depthM * hit.scale)} m · {t('editors.atlas.inspector.floorCount', { count: visibleFloorTotal })}
          </p>
          <p className="truncate text-[11px] text-muted-foreground">
            {hit.siteName ? `${hit.siteName} · ` : ''}
            {hit.capital} · {hit.realm}
          </p>
        </div>
        <button
          type="button"
          aria-label={t('editors.atlas.inspector.closeAria')}
          className="flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-lg border border-border bg-card/80 text-foreground transition-colors hover:border-accent hover:text-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          onClick={onClose}
        >
          <X className="size-4" weight="regular" aria-hidden />
        </button>
      </div>

      {/* Primary Petrol CTA */}
      {onEnter && !blockedForPlayer ? (
        <Button
          type="button"
          data-terra-cona-enter-building
          className="min-h-11 w-full gap-2 text-xs font-semibold"
          onClick={() => onEnter(hit)}
        >
          <DoorOpen className="size-4 shrink-0" weight="regular" aria-hidden />
          <span>{enterLabel}</span>
        </Button>
      ) : null}

      {/* Visual Floor Stack & Switches */}
      <TerraConaFloorStack
        idPrefix={idPrefix}
        hit={hit}
        interiorMeta={interiorMeta}
        effectiveSeedOffset={effectiveSeedOffset}
        isPersisted={isPersisted}
        showGm={showGm}
        isPlayerView={isPlayerView}
        isDungeonPoi={isDungeonPoi}
        blockedForPlayer={blockedForPlayer}
        onEnter={onEnter}
        onUpdate={onUpdate}
        onReforgePersisted={onReforgePersisted}
      />

      {/* Appearance & Position (open by default for E2E compatibility) */}
      {showGm && onUpdate ? (
        <TerraConaBuildingAppearanceSection
          idPrefix={idPrefix}
          hit={hit}
          isPersisted={isPersisted}
          isMoving={isMoving}
          stretchBlockedReason={stretchBlockedReason}
          onUpdate={onUpdate}
          onToggleMoveMode={onToggleMoveMode}
          onStartSliderBatch={startSliderBatch}
          onEndSliderBatch={endSliderBatch}
        />
      ) : null}

      {/* Delete / Restore */}
      {showGm && (onDelete || (!hit.isCustom && hit.hasOverride && onRestore)) ? (
        <div className="flex flex-wrap gap-2 border-t border-border/70 pt-2.5">
          {onDelete ? (
            <Button
              type="button"
              variant="destructive"
              data-terra-cona-delete-building
              className="min-h-11 flex-1 gap-1.5 text-xs font-semibold"
              onClick={() => onDelete(hit)}
            >
              <Trash className="size-4 shrink-0" weight="regular" aria-hidden />
              <span>{t('editors.atlas.inspector.deleteBuilding')}</span>
            </Button>
          ) : null}
          {!hit.isCustom && hit.hasOverride && onRestore ? (
            <Button
              type="button"
              variant="outline"
              data-terra-cona-restore-building
              className="min-h-11 gap-1.5 text-xs font-semibold"
              onClick={() => onRestore(hit)}
            >
              <ArrowCounterClockwise className="size-4 shrink-0" weight="regular" aria-hidden />
              <span>{t('editors.atlas.inspector.restoreBuilding')}</span>
            </Button>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}

export const TerraConaBuildingInspectorSection = TerraConaBuildingCard;
