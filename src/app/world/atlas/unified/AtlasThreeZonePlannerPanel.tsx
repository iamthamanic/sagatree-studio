/**
 * AtlasThreeZonePlannerPanel — Road-snapped & polygon district zone planner with
 * all 12 `TerraConaStylePackId` packs, density toggle, live parcel counts, and
 * restyle/delete with 100% GM manual-edit protection (#1500 / #1485 Slice 2).
 * Location: src/app/world/atlas/unified/AtlasThreeZonePlannerPanel.tsx
 */
import { ArrowCounterClockwise, Check, PaintRoller, Polygon, Trash, X } from '@phosphor-icons/react';
import {
  ATLAS_DISTRICT_ZONE_DENSITIES,
  ATLAS_DISTRICT_ZONE_MODES,
  ATLAS_STYLE_PACK_IDS,
  type AtlasDistrictZoneDensity,
  type AtlasDistrictZoneMode,
} from '../../../../domains/world/atlas';
import type { TerraConaStylePackId } from '../../../../domains/world/terra-cona';
import type { AtlasThreeZonePropsController } from './useAtlasThreeZoneAndProps';

const STYLE_PACK_LABELS: Readonly<Record<TerraConaStylePackId, string>> = {
  'euro-civic': 'Euro Civic',
  'euro-canal': 'Euro Canal',
  mediterranean: 'Mediterranean',
  'desert-gulf': 'Desert Gulf',
  'japan-harbor': 'Japan Harbor',
  'steppe-slavic': 'Steppe Slavic',
  'latam-colonial': 'LatAm Colonial',
  'west-africa': 'West Africa',
  orkland: 'Orkland',
  'elven-paris': 'Elven Paris',
  'nordic-lakes': 'Nordic Lakes',
  'port-harbor': 'Port Harbor',
};

export function AtlasThreeZonePlannerPanel({
  controller,
  t,
}: {
  readonly controller: AtlasThreeZonePropsController;
  readonly t: (key: string) => string;
}) {
  const modeLabel = (m: AtlasDistrictZoneMode) =>
    m === 'road_strip' ? t('editors.atlas.zone.modeRoadStrip') : t('editors.atlas.zone.modePolygon');
  const densityLabel = (d: AtlasDistrictZoneDensity) =>
    d === 'sparse'
      ? t('editors.atlas.zone.densitySparse')
      : d === 'dense'
        ? t('editors.atlas.zone.densityDense')
        : t('editors.atlas.zone.densityBalanced');

  const minPts = controller.zoneMode === 'polygon' ? 3 : 2;
  const canBuild = controller.zoneDraftPts.length >= minPts;

  return (
    <div
      data-atlas-zone-panel
      className="space-y-2.5 rounded-lg border border-border bg-background/70 p-2.5"
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <Polygon className="size-4 shrink-0 text-primary" weight="regular" aria-hidden />
          <p className="text-xs font-bold">{t('editors.atlas.zone.title')}</p>
        </div>
        <span className="font-mono text-[10px] text-muted-foreground">
          {controller.zoneDraftPts.length} {t('editors.atlas.zone.pointsShort')}
        </span>
      </div>
      <p className="text-[10px] leading-snug text-muted-foreground">{t('editors.atlas.zone.hint')}</p>

      <div className="grid grid-cols-2 gap-1.5">
        {ATLAS_DISTRICT_ZONE_MODES.map((m) => {
          const active = controller.zoneMode === m;
          return (
            <button
              key={m}
              type="button"
              data-atlas-zone-mode={m}
              aria-pressed={active}
              className={`flex min-h-11 items-center justify-center rounded-md border px-2 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
                active
                  ? 'border-primary bg-primary text-primary-foreground'
                  : 'border-border bg-card text-foreground hover:border-accent hover:text-accent'
              }`}
              onClick={() => controller.setZoneMode(m)}
            >
              {modeLabel(m)}
            </button>
          );
        })}
      </div>

      <label className="block space-y-1 text-[11px]">
        <span className="font-semibold text-foreground">{t('editors.atlas.zone.styleLabel')}</span>
        <select
          data-atlas-zone-style
          value={controller.stylePack}
          onChange={(e) => controller.setStylePack(e.target.value as TerraConaStylePackId)}
          className="min-h-11 w-full rounded-md border border-border bg-background px-2 text-xs text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
        >
          {ATLAS_STYLE_PACK_IDS.map((sp) => (
            <option key={sp} value={sp}>{STYLE_PACK_LABELS[sp]}</option>
          ))}
        </select>
      </label>

      <div className="grid grid-cols-3 gap-1">
        {ATLAS_DISTRICT_ZONE_DENSITIES.map((d) => {
          const active = controller.density === d;
          return (
            <button
              key={d}
              type="button"
              data-atlas-zone-density={d}
              aria-pressed={active}
              className={`flex min-h-11 items-center justify-center rounded-md border px-1 text-[11px] font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
                active
                  ? 'border-primary bg-primary text-primary-foreground'
                  : 'border-border bg-card text-foreground hover:border-accent hover:text-accent'
              }`}
              onClick={() => controller.setDensity(d)}
            >
              {densityLabel(d)}
            </button>
          );
        })}
      </div>

      {controller.zonePreview ? (
        <div className="flex items-center justify-between rounded-md border border-border/70 bg-card/60 px-2.5 py-1.5 font-mono text-[11px]">
          <span>{t('editors.atlas.zone.validLots')}: {controller.zonePreview.validCount}</span>
          <span className="text-muted-foreground">
            {t('editors.atlas.zone.rejectedLots')}: {controller.zonePreview.rejectedCount}
          </span>
        </div>
      ) : null}

      <div className="grid grid-cols-3 gap-1.5">
        <button
          type="button"
          data-atlas-zone-commit
          disabled={!canBuild}
          className="col-span-1 flex min-h-11 items-center justify-center gap-1 rounded-md border border-primary bg-primary px-2 text-xs font-semibold text-primary-foreground transition-colors hover:border-accent hover:bg-accent hover:text-accent-foreground disabled:opacity-40"
          onClick={() => controller.commitZone()}
        >
          <Check className="size-4 shrink-0" weight="bold" aria-hidden />
          <span className="truncate">{t('editors.atlas.zone.build')}</span>
        </button>
        <button
          type="button"
          data-atlas-zone-undo
          disabled={controller.zoneDraftPts.length === 0}
          className="flex min-h-11 items-center justify-center gap-1 rounded-md border border-border bg-card px-2 text-xs font-semibold text-foreground hover:border-accent hover:text-accent disabled:opacity-40"
          onClick={controller.undoZonePoint}
        >
          <ArrowCounterClockwise className="size-4 shrink-0" weight="regular" aria-hidden />
          <span className="truncate">{t('editors.atlas.roadUndoPoint')}</span>
        </button>
        <button
          type="button"
          data-atlas-zone-clear
          disabled={controller.zoneDraftPts.length === 0}
          className="flex min-h-11 items-center justify-center gap-1 rounded-md border border-border bg-card px-2 text-xs font-semibold text-foreground hover:border-accent hover:text-accent disabled:opacity-40"
          onClick={controller.clearZoneDraft}
        >
          <X className="size-4 shrink-0" weight="regular" aria-hidden />
          <span className="truncate">{t('editors.atlas.roadCancel')}</span>
        </button>
      </div>

      {controller.zoneFeedback ? (
        <p data-atlas-zone-feedback className="rounded-md border border-border/70 bg-card/80 px-2 py-1 text-[11px] font-mono">
          {controller.zoneFeedback.kind === 'committed'
            ? `${t('editors.atlas.zone.statusBuilt')}: ${controller.zoneFeedback.primaryCount}`
            : controller.zoneFeedback.kind === 'restyled'
              ? `${t('editors.atlas.zone.statusRestyled')}: ${controller.zoneFeedback.primaryCount} (${t('editors.atlas.zone.statusProtected')}: ${controller.zoneFeedback.protectedCount})`
              : controller.zoneFeedback.kind === 'deleted'
                ? `${t('editors.atlas.zone.statusDeleted')}: ${controller.zoneFeedback.primaryCount} (${t('editors.atlas.zone.statusProtected')}: ${controller.zoneFeedback.protectedCount})`
                : t('editors.atlas.zone.statusEmpty')}
        </p>
      ) : null}

      {controller.zones.length > 0 ? (
        <div className="space-y-1.5 border-t border-border/70 pt-2">
          <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
            {t('editors.atlas.zone.existingTitle')} ({controller.zones.length})
          </p>
          {controller.zones.map((z) => {
            const selectedPack = controller.restyleTarget[z.id] ?? z.stylePack;
            return (
              <div key={z.id} data-atlas-zone-item={z.id} className="space-y-1.5 rounded-md border border-border/80 bg-card/60 p-2">
                <div className="flex items-center justify-between gap-2 text-[11px]">
                  <span className="truncate font-semibold">{z.name ?? STYLE_PACK_LABELS[z.stylePack]}</span>
                  <span className="font-mono text-[10px] text-muted-foreground">{z.buildingIds.length}</span>
                </div>
                <div className="flex items-center gap-1">
                  <select
                    aria-label={t('editors.atlas.zone.styleLabel')}
                    data-atlas-zone-restyle-select={z.id}
                    value={selectedPack}
                    onChange={(e) =>
                      controller.setRestyleTarget((prev) => ({ ...prev, [z.id]: e.target.value as TerraConaStylePackId }))
                    }
                    className="min-h-11 min-w-0 flex-1 rounded-md border border-border bg-background px-1.5 text-[11px] text-foreground"
                  >
                    {ATLAS_STYLE_PACK_IDS.map((sp) => (
                      <option key={sp} value={sp}>{STYLE_PACK_LABELS[sp]}</option>
                    ))}
                  </select>
                  <button
                    type="button"
                    data-atlas-zone-restyle={z.id}
                    aria-label={t('editors.atlas.zone.restyle')}
                    title={t('editors.atlas.zone.restyle')}
                    className="flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-md border border-primary bg-primary text-primary-foreground hover:border-accent hover:bg-accent hover:text-accent-foreground"
                    onClick={() => controller.handleRestyleZone(z.id, selectedPack)}
                  >
                    <PaintRoller className="size-4" weight="regular" aria-hidden />
                  </button>
                  <button
                    type="button"
                    data-atlas-zone-delete={z.id}
                    aria-label={t('editors.atlas.zone.delete')}
                    title={t('editors.atlas.zone.delete')}
                    className="flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-md border border-border bg-card text-foreground hover:border-destructive hover:text-destructive"
                    onClick={() => controller.handleDeleteZone(z.id)}
                  >
                    <Trash className="size-4" weight="regular" aria-hidden />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}
