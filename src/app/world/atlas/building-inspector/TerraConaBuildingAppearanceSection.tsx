/**
 * TerraConaBuildingAppearanceSection — Collapsible `Aussehen & Position` section with
 * 3D model swap (WebP thumbnails + grouped Select), physical hint, direct map-drag tip,
 * X/Z inputs, rotation/scale sliders, and GM note. Open by default for E2E compatibility.
 * Location: src/app/world/atlas/building-inspector/TerraConaBuildingAppearanceSection.tsx
 */
import { useMemo, useState } from 'react';
import { ArrowsOutCardinal, Buildings } from '@phosphor-icons/react';
import { Button } from '../../../../shared/ui/button';
import { Input } from '../../../../shared/ui/input';
import { Label } from '../../../../shared/ui/label';
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from '../../../../shared/ui/select';
import {
  TERRA_CONA_ASSET_BY_ID,
  TERRA_CONA_ASSET_CATALOG,
  type TerraConaAssetDef,
  type TerraConaAssetStyleGroup,
} from '../../../../domains/world/terra-cona';
import type { TerraConaBuildingPickHit } from '../../../../infrastructure/world/atlas-three';
import { useLocale } from '../../../../lib/i18n';
import {
  formatTerraConaAssetLabel,
  getAssetRoleLabel,
  getStyleGroupLabel,
  type TerraConaBuildingEditPatch,
} from './building-inspector-meta';

type DraftEntry = { readonly base: string; readonly value: string };

export type TerraConaBuildingAppearanceSectionProps = {
  readonly idPrefix: string;
  readonly hit: TerraConaBuildingPickHit;
  readonly isPersisted: boolean;
  readonly isMoving: boolean;
  readonly stretchBlockedReason?: 'road' | 'water' | null;
  readonly onUpdate: (hit: TerraConaBuildingPickHit, patch: TerraConaBuildingEditPatch) => void;
  readonly onToggleMoveMode?: (buildingId: string | null) => void;
  readonly onStartSliderBatch: () => void;
  readonly onEndSliderBatch: () => void;
};

export function TerraConaBuildingAppearanceSection({
  idPrefix,
  hit,
  isPersisted,
  isMoving,
  stretchBlockedReason,
  onUpdate,
  onToggleMoveMode,
  onStartSliderBatch,
  onEndSliderBatch,
}: TerraConaBuildingAppearanceSectionProps) {
  const { t, locale } = useLocale();
  const [draftNote, setDraftNote] = useState<DraftEntry | null>(null);
  const [draftX, setDraftX] = useState<DraftEntry | null>(null);
  const [draftZ, setDraftZ] = useState<DraftEntry | null>(null);
  const [failedPreviewId, setFailedPreviewId] = useState<string | null>(null);

  const baseNote = hit.gmNote ?? '';
  const baseX = String(Math.round(hit.worldX * 10) / 10);
  const baseZ = String(Math.round(hit.worldZ * 10) / 10);
  const displayNote = draftNote && draftNote.base === baseNote ? draftNote.value : baseNote;
  const displayX = draftX && draftX.base === baseX ? draftX.value : baseX;
  const displayZ = draftZ && draftZ.base === baseZ ? draftZ.value : baseZ;
  const rotDeg = Math.round((hit.rotationRad * 180) / Math.PI);

  const groupedAssets = useMemo(() => {
    const groups = new Map<TerraConaAssetStyleGroup, TerraConaAssetDef[]>();
    for (const def of TERRA_CONA_ASSET_CATALOG) {
      const list = groups.get(def.styleGroup) ?? [];
      list.push(def);
      groups.set(def.styleGroup, list);
    }
    return [...groups.entries()];
  }, []);

  const currentDef = TERRA_CONA_ASSET_BY_ID.get(hit.assetId);

  return (
    <details open className="border-t border-border/70 pt-2.5" data-terra-cona-building-editor>
      <summary className="flex min-h-11 cursor-pointer select-none items-center text-[11px] font-bold uppercase tracking-wider text-muted-foreground hover:text-accent">
        {t('editors.atlas.inspector.appearanceTitle')}
      </summary>
      <div className="mt-2 space-y-2.5">
        <div>
          <Label htmlFor={`${idPrefix}-asset`} className="text-[11px]">
            {t('editors.atlas.inspector.modelLabel')} ({TERRA_CONA_ASSET_CATALOG.length})
          </Label>
          <div className="mt-1 flex items-center gap-2">
            {!currentDef || failedPreviewId === currentDef.id ? (
              <div aria-hidden className="flex size-12 shrink-0 items-center justify-center rounded-md border border-border bg-secondary text-muted-foreground">
                <Buildings className="size-5" weight="regular" />
              </div>
            ) : (
              <img
                src={currentDef.thumbnailUrl}
                alt={formatTerraConaAssetLabel(currentDef.id)}
                width={48}
                height={48}
                decoding="async"
                onError={() => setFailedPreviewId(currentDef.id)}
                className="size-12 shrink-0 rounded-md border border-border bg-[#1E293B] object-cover"
              />
            )}
            <Select value={hit.assetId} onValueChange={(value) => onUpdate(hit, { assetId: value })}>
              <SelectTrigger
                id={`${idPrefix}-asset`}
                data-terra-cona-edit-asset
                data-terra-cona-asset-value={hit.assetId}
                className="min-h-11 min-w-0 flex-1 rounded-md border border-border bg-background px-2 text-xs text-foreground"
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent className="max-h-72">
                {!TERRA_CONA_ASSET_BY_ID.has(hit.assetId) ? (
                  <SelectItem value={hit.assetId} className="min-h-11 text-xs">
                    {formatTerraConaAssetLabel(hit.assetId)} ({t('editors.atlas.inspector.customStyle')})
                  </SelectItem>
                ) : null}
                {groupedAssets.map(([group, defs]) => (
                  <SelectGroup key={group}>
                    <SelectLabel>{getStyleGroupLabel(group, locale)}</SelectLabel>
                    {defs.map((def) => (
                      <SelectItem key={def.id} value={def.id} className="min-h-11 text-xs">
                        {formatTerraConaAssetLabel(def.id)} ({getAssetRoleLabel(def.role, locale)})
                      </SelectItem>
                    ))}
                  </SelectGroup>
                ))}
              </SelectContent>
            </Select>
          </div>
          {isPersisted ? (
            <p className="mt-1 text-[10px] leading-snug text-muted-foreground">
              {t('editors.atlas.inspector.modelSwapHint')}
            </p>
          ) : null}
        </div>

        <p className="text-[11px] text-muted-foreground">
          {t('editors.atlas.inspector.dragHint')}
        </p>

        {onToggleMoveMode ? (
          <Button
            type="button"
            variant={isMoving ? 'default' : 'outline'}
            data-terra-cona-move-mode
            className="min-h-11 w-full gap-1.5 text-xs font-semibold"
            onClick={() => onToggleMoveMode(isMoving ? null : hit.buildingId)}
          >
            <ArrowsOutCardinal className="size-4 shrink-0" weight="regular" aria-hidden />
            <span>
              {isMoving
                ? t('editors.atlas.inspector.movingOnMap')
                : t('editors.atlas.inspector.moveOnMap')}
            </span>
          </Button>
        ) : null}

        <div className="grid grid-cols-2 gap-2">
          <div>
            <Label htmlFor={`${idPrefix}-x`} className="text-[11px]">X</Label>
            <Input
              id={`${idPrefix}-x`}
              data-terra-cona-edit-x
              type="number"
              step="0.5"
              value={displayX}
              onChange={(ev) => {
                const raw = ev.target.value;
                setDraftX({ base: baseX, value: raw });
                if (raw.trim() === '') return;
                const val = Number(raw);
                if (Number.isFinite(val)) onUpdate(hit, { x: val });
              }}
              onBlur={() => setDraftX(null)}
              className="min-h-11 w-full text-xs"
            />
          </div>
          <div>
            <Label htmlFor={`${idPrefix}-z`} className="text-[11px]">Z</Label>
            <Input
              id={`${idPrefix}-z`}
              data-terra-cona-edit-z
              type="number"
              step="0.5"
              value={displayZ}
              onChange={(ev) => {
                const raw = ev.target.value;
                setDraftZ({ base: baseZ, value: raw });
                if (raw.trim() === '') return;
                const val = Number(raw);
                if (Number.isFinite(val)) onUpdate(hit, { z: val });
              }}
              onBlur={() => setDraftZ(null)}
              className="min-h-11 w-full text-xs"
            />
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <div>
            <Label htmlFor={`${idPrefix}-rot`} className="text-[11px]">
              {t('editors.atlas.inspector.rotation')} ({rotDeg}°)
            </Label>
            <input
              id={`${idPrefix}-rot`}
              data-terra-cona-edit-rotation
              type="range"
              min={-180}
              max={180}
              step={5}
              value={rotDeg}
              onPointerDown={onStartSliderBatch}
              onPointerUp={onEndSliderBatch}
              onPointerCancel={onEndSliderBatch}
              onBlur={onEndSliderBatch}
              onChange={(ev) => onUpdate(hit, { rotationRad: (Number(ev.target.value) * Math.PI) / 180 })}
              className="min-h-11 w-full accent-primary"
            />
          </div>
          <div>
            <Label htmlFor={`${idPrefix}-scale`} className="text-[11px]">
              {t('editors.atlas.inspector.scale')} ({hit.scale.toFixed(2)}×)
            </Label>
            <input
              id={`${idPrefix}-scale`}
              data-terra-cona-edit-scale
              type="range"
              min={40}
              max={300}
              step={5}
              value={Math.round(hit.scale * 100)}
              onPointerDown={onStartSliderBatch}
              onPointerUp={onEndSliderBatch}
              onPointerCancel={onEndSliderBatch}
              onBlur={onEndSliderBatch}
              onChange={(ev) => onUpdate(hit, { scale: Number(ev.target.value) / 100 })}
              className="min-h-11 w-full accent-primary"
            />
          </div>
        </div>

        <div className="space-y-1.5 rounded-md border border-border/70 bg-background/50 p-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-semibold text-foreground">{t('editors.atlas.inspector.stretchTitle')}</span>
            <button
              type="button"
              data-terra-cona-edit-stretch-reset
              className="min-h-11 min-w-11 rounded border border-border px-2 text-[10px] font-semibold hover:border-accent hover:text-accent"
              onClick={() => onUpdate(hit, { scaleX: 1, scaleZ: 1 })}
            >
              {t('editors.atlas.inspector.stretchReset')}
            </button>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <Label htmlFor={`${idPrefix}-scalex`} className="text-[11px]">
                {t('editors.atlas.inspector.stretchX')} ({(hit.scaleX ?? 1).toFixed(2)}×)
              </Label>
              <input
                id={`${idPrefix}-scalex`}
                data-terra-cona-edit-scale-x
                type="range"
                min={55}
                max={220}
                step={5}
                value={Math.round((hit.scaleX ?? 1) * 100)}
                onPointerDown={onStartSliderBatch}
                onPointerUp={onEndSliderBatch}
                onPointerCancel={onEndSliderBatch}
                onBlur={onEndSliderBatch}
                onChange={(ev) => onUpdate(hit, { scaleX: Number(ev.target.value) / 100 })}
                className="min-h-11 w-full accent-primary"
              />
            </div>
            <div>
              <Label htmlFor={`${idPrefix}-scalez`} className="text-[11px]">
                {t('editors.atlas.inspector.stretchZ')} ({(hit.scaleZ ?? 1).toFixed(2)}×)
              </Label>
              <input
                id={`${idPrefix}-scalez`}
                data-terra-cona-edit-scale-z
                type="range"
                min={55}
                max={220}
                step={5}
                value={Math.round((hit.scaleZ ?? 1) * 100)}
                onPointerDown={onStartSliderBatch}
                onPointerUp={onEndSliderBatch}
                onPointerCancel={onEndSliderBatch}
                onBlur={onEndSliderBatch}
                onChange={(ev) => onUpdate(hit, { scaleZ: Number(ev.target.value) / 100 })}
                className="min-h-11 w-full accent-primary"
              />
            </div>
          </div>
          {stretchBlockedReason ? (
            <p role="alert" data-terra-cona-stretch-warning className="rounded border border-destructive/60 bg-destructive/15 px-2 py-1 text-[10px] font-semibold text-foreground">
              {stretchBlockedReason === 'road' ? t('editors.atlas.inspector.stretchBlockedRoad') : t('editors.atlas.inspector.stretchBlockedWater')}
            </p>
          ) : null}
          <p className="text-[10px] leading-snug text-muted-foreground">{t('editors.atlas.inspector.stretchClipHint')}</p>
        </div>

        <div>
          <Label htmlFor={`${idPrefix}-note`} className="text-[11px]">
            {t('editors.atlas.inspector.gmNote')}
          </Label>
          <Input
            id={`${idPrefix}-note`}
            data-terra-cona-edit-note
            maxLength={240}
            placeholder={t('editors.atlas.inspector.gmNotePlaceholder')}
            value={displayNote}
            onChange={(ev) => {
              const val = ev.target.value;
              setDraftNote({ base: baseNote, value: val });
              onUpdate(hit, { gmNote: val });
            }}
            onBlur={() => setDraftNote(null)}
            className="min-h-11 w-full text-xs"
          />
        </div>
      </div>
    </details>
  );
}
