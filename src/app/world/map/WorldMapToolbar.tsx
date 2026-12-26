/**
 * WorldMapToolbar — Tools, size, zoom, save for map editor (#580).
 * Location: src/app/world/map/WorldMapToolbar.tsx
 */
import { Button } from '../../../shared/ui/button';
import { Label } from '../../../shared/ui/label';
import { useLocale } from '../../../lib/i18n';
import type { WorldMapTileType, WorldMapTool } from '../../../domains/world/map';

const TOOLS: readonly {
  id: WorldMapTool;
  labelKey:
    | 'worldTools.map.toolbar.tools.brush'
    | 'worldTools.map.toolbar.tools.eraser'
    | 'worldTools.map.toolbar.tools.pin'
    | 'worldTools.map.toolbar.tools.pan';
}[] = [
  { id: 'brush', labelKey: 'worldTools.map.toolbar.tools.brush' },
  { id: 'eraser', labelKey: 'worldTools.map.toolbar.tools.eraser' },
  { id: 'pin', labelKey: 'worldTools.map.toolbar.tools.pin' },
  { id: 'pan', labelKey: 'worldTools.map.toolbar.tools.pan' },
];

const BRUSHES: readonly {
  id: WorldMapTileType;
  labelKey:
    | 'worldTools.map.toolbar.brushes.grass'
    | 'worldTools.map.toolbar.brushes.forest'
    | 'worldTools.map.toolbar.brushes.water'
    | 'worldTools.map.toolbar.brushes.mountain'
    | 'worldTools.map.toolbar.brushes.road'
    | 'worldTools.map.toolbar.brushes.city';
}[] = [
  { id: 'grass', labelKey: 'worldTools.map.toolbar.brushes.grass' },
  { id: 'forest', labelKey: 'worldTools.map.toolbar.brushes.forest' },
  { id: 'water', labelKey: 'worldTools.map.toolbar.brushes.water' },
  { id: 'mountain', labelKey: 'worldTools.map.toolbar.brushes.mountain' },
  { id: 'road', labelKey: 'worldTools.map.toolbar.brushes.road' },
  { id: 'city', labelKey: 'worldTools.map.toolbar.brushes.city' },
];

type Props = {
  tool: WorldMapTool;
  brushType: WorldMapTileType;
  size: number;
  maxSize: number;
  zoom: number;
  isSaving: boolean;
  isDirty: boolean;
  onTool: (t: WorldMapTool) => void;
  onBrush: (t: WorldMapTileType) => void;
  onSize: (n: number) => void;
  onZoom: (n: number) => void;
  onUndo: () => void;
  onRedo: () => void;
  onSave: () => void;
};

export function WorldMapToolbar({
  tool,
  brushType,
  size,
  maxSize,
  zoom,
  isSaving,
  isDirty,
  onTool,
  onBrush,
  onSize,
  onZoom,
  onUndo,
  onRedo,
  onSave,
}: Props) {
  const { t } = useLocale();
  return (
    <div
      className="flex flex-col gap-3 border-b border-border/60 pb-3"
      data-world-map-toolbar
    >
      <div className="flex flex-wrap gap-2">
        {TOOLS.map((toolItem) => (
          <Button
            key={toolItem.id}
            type="button"
            variant={tool === toolItem.id ? 'default' : 'outline'}
            className="min-h-11"
            data-world-map-tool={toolItem.id}
            onClick={() => onTool(toolItem.id)}
          >
            {t(toolItem.labelKey)}
          </Button>
        ))}
      </div>
      {tool === 'brush' ? (
        <div className="flex flex-wrap gap-2">
          {BRUSHES.map((b) => (
            <Button
              key={b.id}
              type="button"
              variant={brushType === b.id ? 'secondary' : 'outline'}
              className="min-h-11"
              data-world-map-brush={b.id}
              onClick={() => onBrush(b.id)}
            >
              {t(b.labelKey)}
            </Button>
          ))}
        </div>
      ) : null}
      <div className="flex flex-wrap items-end gap-3">
        <Button
          type="button"
          variant="secondary"
          className="min-h-11"
          disabled={size >= maxSize}
          data-world-map-expand
          onClick={() => onSize(Math.min(maxSize, size + 4))}
        >
          {t('worldTools.map.toolbar.expand')}
        </Button>
        <div className="space-y-1">
          <Label htmlFor="world-map-size">{t('worldTools.map.toolbar.sizeLabel', { max: maxSize })}</Label>
          <input
            id="world-map-size"
            type="number"
            min={1}
            max={maxSize}
            className="flex h-11 w-20 rounded-md border border-input bg-background px-2 text-sm"
            value={size}
            onChange={(e) => onSize(Number(e.target.value))}
            data-world-map-size
          />
        </div>
        <div className="space-y-1">
          <Label htmlFor="world-map-zoom">{t('worldTools.map.toolbar.zoomLabel')}</Label>
          <input
            id="world-map-zoom"
            type="range"
            min={0.5}
            max={2}
            step={0.1}
            className="h-11 w-32"
            value={zoom}
            onChange={(e) => onZoom(Number(e.target.value))}
            data-world-map-zoom
          />
        </div>
        <Button type="button" variant="outline" className="min-h-11" onClick={onUndo}>
          {t('editors.atlas.undo')}
        </Button>
        <Button type="button" variant="outline" className="min-h-11" onClick={onRedo}>
          {t('editors.atlas.redo')}
        </Button>
        <Button
          type="button"
          className="min-h-11 min-w-[8rem]"
          disabled={isSaving}
          onClick={onSave}
          data-world-map-save
        >
          {isSaving
            ? t('workspace.saga.saving')
            : isDirty
              ? t('common.actions.save')
              : t('worldTools.map.toolbar.saved')}
        </Button>
      </div>
    </div>
  );
}
