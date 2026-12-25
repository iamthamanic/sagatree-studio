/**
 * UnifiedAtlas3dSurfaceControls — 3D / Split / Draufsicht mode toggle and graphics
 * preset selector extracted from UnifiedAtlasEditor.tsx.
 */
import type { ReactNode } from 'react';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '../../../../shared/ui/select';
import {
  ATLAS_GRAPHICS_PRESETS,
  parseAtlasGraphicsPresetId,
  type AtlasGraphicsPresetId,
} from '../../../../domains/world/atlas';

export function UnifiedAtlas3dSurfaceControls(props: {
  readonly canEdit: boolean;
  readonly isLiteFallback: boolean;
  readonly splitView: boolean;
  readonly topDownSurface: boolean;
  readonly graphicsPresetId: AtlasGraphicsPresetId;
  readonly onSelect3d: () => void;
  readonly onToggleSplit: () => void;
  readonly onSelectTopDown: () => void;
  readonly onGraphicsPresetChange: (next: AtlasGraphicsPresetId) => void;
  readonly surfaceActions?: ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-center gap-1.5 lg:flex-nowrap">
      {props.canEdit ? (
        <div
          className="flex items-center rounded-lg bg-background/60 p-0.5"
          role="group"
          aria-label="Kartenansicht"
        >
          <button
            type="button"
            aria-pressed={!props.splitView && !props.topDownSurface}
            className={`min-h-11 rounded-md px-2.5 text-xs font-semibold transition-colors ${
              !props.splitView && !props.topDownSurface
                ? 'bg-primary text-primary-foreground'
                : 'text-muted-foreground hover:text-accent'
            }`}
            onClick={props.onSelect3d}
          >
            3D
          </button>
          <button
            type="button"
            data-atlas-split-toggle
            aria-pressed={props.splitView}
            className={`min-h-11 rounded-md px-2.5 text-xs font-semibold transition-colors ${
              props.splitView
                ? 'bg-primary text-primary-foreground'
                : 'text-muted-foreground hover:text-accent'
            }`}
            onClick={props.onToggleSplit}
          >
            Split
          </button>
          <button
            type="button"
            data-atlas-surface-toggle
            aria-pressed={props.topDownSurface}
            aria-label="Zur Draufsicht wechseln"
            className={`min-h-11 rounded-md px-2.5 text-xs font-semibold transition-colors ${
              props.topDownSurface
                ? 'bg-primary text-primary-foreground'
                : 'text-muted-foreground hover:text-accent'
            }`}
            onClick={props.onSelectTopDown}
          >
            Draufsicht
          </button>
        </div>
      ) : null}
      <Select
        value={props.graphicsPresetId}
        onValueChange={(value) => {
          const next = parseAtlasGraphicsPresetId(value);
          if (next) props.onGraphicsPresetChange(next);
        }}
      >
        <SelectTrigger
          data-atlas-graphics-preset-select
          data-atlas-graphics-preset-value={props.graphicsPresetId}
          aria-label="Grafikqualität der 3D-Ansicht"
          title="Grafikqualität (nur dieses Gerät)"
          className="h-11 w-auto min-w-[5.9rem] gap-1 rounded-lg border-border/80 bg-background/70 px-2 text-xs font-semibold text-foreground hover:border-accent hover:text-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary lg:h-9"
        >
          <SelectValue />
        </SelectTrigger>
        <SelectContent align="end" className="min-w-[8rem]">
          {ATLAS_GRAPHICS_PRESETS.map((p) => (
            <SelectItem
              key={p.id}
              value={p.id}
              data-atlas-graphics-preset-option={p.id}
              className="min-h-11 text-xs font-medium lg:min-h-9"
            >
              {p.labelDe.split(' — ')[0]}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      {props.surfaceActions ? (
        <div className="flex items-center gap-1.5" data-atlas-surface-actions>
          {props.surfaceActions}
        </div>
      ) : null}
    </div>
  );
}
