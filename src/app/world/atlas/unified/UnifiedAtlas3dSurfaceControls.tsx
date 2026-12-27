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
import { useLocale } from '../../../../lib/i18n';

export function UnifiedAtlas3dSurfaceControls(props: {
  readonly canEdit: boolean;
  readonly isLiteFallback: boolean;
  readonly splitView: boolean;
  readonly topDownSurface: boolean;
  readonly cityBlueprintActive?: boolean;
  readonly showCityBlueprintToggle?: boolean;
  readonly graphicsPresetId: AtlasGraphicsPresetId;
  readonly onSelect3d: () => void;
  readonly onToggleSplit: () => void;
  readonly onSelectTopDown: () => void;
  readonly onSelectCityBlueprint?: () => void;
  readonly onGraphicsPresetChange: (next: AtlasGraphicsPresetId) => void;
  readonly surfaceActions?: ReactNode;
}) {
  const { t } = useLocale();
  const is3dActive = !props.splitView && !props.topDownSurface && !props.cityBlueprintActive;
  const presetLabel = (id: AtlasGraphicsPresetId) =>
    id === 'high'
      ? t('editors.atlas.graphicsHigh')
      : id === 'balanced'
        ? t('editors.atlas.graphicsBalanced')
        : t('editors.atlas.graphicsLite');
  return (
    <div className="flex flex-wrap items-center gap-1.5 lg:flex-nowrap">
      {props.canEdit || props.showCityBlueprintToggle ? (
        <div
          className="flex items-center rounded-lg bg-background/60 p-0.5"
          role="group"
          aria-label={t('editors.atlas.viewModeAria')}
        >
          <button
            type="button"
            data-atlas-mode-3d
            aria-pressed={is3dActive}
            className={`min-h-11 rounded-md px-2 text-[11px] font-semibold transition-colors @[84rem]/atlas-stage:px-2.5 @[84rem]/atlas-stage:text-xs ${
              is3dActive
                ? 'bg-primary text-primary-foreground'
                : 'text-muted-foreground hover:text-accent'
            }`}
            onClick={props.onSelect3d}
          >
            {t('editors.atlas.view3d')}
          </button>
          {props.canEdit ? (
            <button
              type="button"
              data-atlas-split-toggle
              aria-pressed={props.splitView}
              className={`min-h-11 rounded-md px-2 text-[11px] font-semibold transition-colors @[84rem]/atlas-stage:px-2.5 @[84rem]/atlas-stage:text-xs ${
                props.splitView
                  ? 'bg-primary text-primary-foreground'
                  : 'text-muted-foreground hover:text-accent'
              }`}
              onClick={props.onToggleSplit}
            >
              {t('editors.atlas.viewSplit')}
            </button>
          ) : null}
          {props.showCityBlueprintToggle && props.onSelectCityBlueprint ? (
            <button
              type="button"
              data-atlas-city-blueprint-toggle
              aria-pressed={Boolean(props.cityBlueprintActive)}
              className={`min-h-11 whitespace-nowrap rounded-md px-2 text-[11px] font-semibold transition-colors @[84rem]/atlas-stage:px-2.5 @[84rem]/atlas-stage:text-xs ${
                props.cityBlueprintActive
                  ? 'bg-primary text-primary-foreground'
                  : 'text-muted-foreground hover:text-accent'
              }`}
              onClick={props.onSelectCityBlueprint}
            >
              {t('editors.atlas.cityPlan2d')}
            </button>
          ) : null}
          {props.canEdit ? (
            <button
              type="button"
              data-atlas-surface-toggle
              aria-pressed={props.topDownSurface && !props.cityBlueprintActive}
              aria-label={t('editors.atlas.topDownAria')}
              className={`min-h-11 rounded-md px-2 text-[11px] font-semibold transition-colors @[84rem]/atlas-stage:px-2.5 @[84rem]/atlas-stage:text-xs ${
                props.topDownSurface && !props.cityBlueprintActive
                  ? 'bg-primary text-primary-foreground'
                  : 'text-muted-foreground hover:text-accent'
              }`}
              onClick={props.onSelectTopDown}
            >
              {t('editors.atlas.topDown')}
            </button>
          ) : null}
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
          aria-label={t('editors.atlas.graphicsQualityAria')}
          title={t('editors.atlas.graphicsQualityTitle')}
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
              {presetLabel(p.id)}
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
