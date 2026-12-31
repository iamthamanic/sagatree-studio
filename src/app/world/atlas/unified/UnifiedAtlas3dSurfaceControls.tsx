/**
 * UnifiedAtlas3dSurfaceControls — 3D / Split / Draufsicht mode toggle and graphics
 * preset selector extracted from UnifiedAtlasEditor.tsx.
 */
import type { ReactNode } from 'react';
import { Buildings, Columns, Cube, MapTrifold } from '@phosphor-icons/react';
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
  readonly city3dActive?: boolean;
  readonly showCityBlueprintToggle?: boolean;
  readonly graphicsPresetId: AtlasGraphicsPresetId;
  readonly onSelect3d: () => void;
  readonly onToggleSplit: () => void;
  readonly onSelectTopDown: () => void;
  readonly onSelectCityBlueprint?: () => void;
  readonly onSelectCity3d?: () => void;
  readonly onGraphicsPresetChange: (next: AtlasGraphicsPresetId) => void;
  readonly surfaceActions?: ReactNode;
}) {
  const { t } = useLocale();
  const is3dActive =
    !props.splitView && !props.topDownSurface && !props.cityBlueprintActive && !props.city3dActive;
  const hasCityBlueprint = Boolean(props.showCityBlueprintToggle && props.onSelectCityBlueprint);
  const presetLabel = (id: AtlasGraphicsPresetId) =>
    id === 'high'
      ? t('editors.atlas.graphicsHigh')
      : id === 'balanced'
        ? t('editors.atlas.graphicsBalanced')
        : t('editors.atlas.graphicsLite');
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {props.canEdit || hasCityBlueprint ? (
        <div
          className="flex items-center rounded-lg border border-border bg-background p-0.5"
          role="group"
          aria-label={t('editors.atlas.viewModeAria')}
        >
          <button
            type="button"
            data-atlas-mode-3d
            aria-pressed={is3dActive}
            className={`flex min-h-11 items-center gap-1 rounded-md px-2 text-[11px] font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary @[84rem]/atlas-stage:px-2.5 @[84rem]/atlas-stage:text-xs ${
              is3dActive
                ? 'bg-primary text-primary-foreground hover:bg-accent hover:text-accent-foreground'
                : 'text-foreground/80 hover:bg-accent hover:text-accent-foreground'
            }`}
            onClick={props.onSelect3d}
          >
            <Cube className="size-3.5 shrink-0" weight="regular" aria-hidden />
            <span>{t('editors.atlas.view3d')}</span>
          </button>
          {props.canEdit ? (
            <button
              type="button"
              data-atlas-split-toggle
              aria-pressed={props.splitView}
              className={`flex min-h-11 items-center gap-1 rounded-md px-2 text-[11px] font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary @[84rem]/atlas-stage:px-2.5 @[84rem]/atlas-stage:text-xs ${
                props.splitView
                  ? 'bg-primary text-primary-foreground hover:bg-accent hover:text-accent-foreground'
                  : 'text-foreground/80 hover:bg-accent hover:text-accent-foreground'
              }`}
              onClick={props.onToggleSplit}
            >
              <Columns className="size-3.5 shrink-0" weight="regular" aria-hidden />
              <span>{t('editors.atlas.viewSplit')}</span>
            </button>
          ) : null}
          {hasCityBlueprint && props.onSelectCityBlueprint ? (
            <>
              {props.onSelectCity3d ? (
                <button
                  type="button"
                  data-atlas-city-3d-toggle
                  aria-pressed={Boolean(props.city3dActive)}
                  className={`flex min-h-11 items-center gap-1 whitespace-nowrap rounded-md px-2 text-[11px] font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary @[84rem]/atlas-stage:px-2.5 @[84rem]/atlas-stage:text-xs ${
                    props.city3dActive
                      ? 'bg-primary text-primary-foreground hover:bg-accent hover:text-accent-foreground'
                      : 'text-foreground/80 hover:bg-accent hover:text-accent-foreground'
                  }`}
                  onClick={props.onSelectCity3d}
                >
                  <Buildings className="size-3.5 shrink-0" weight="regular" aria-hidden />
                  <span>{t('editors.atlas.viewCity3d')}</span>
                </button>
              ) : null}
              <button
                type="button"
                data-atlas-city-blueprint-toggle
                aria-pressed={Boolean(props.cityBlueprintActive)}
                className={`flex min-h-11 items-center gap-1 whitespace-nowrap rounded-md px-2 text-[11px] font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary @[84rem]/atlas-stage:px-2.5 @[84rem]/atlas-stage:text-xs ${
                  props.cityBlueprintActive
                    ? 'bg-primary text-primary-foreground hover:bg-accent hover:text-accent-foreground'
                    : 'text-foreground/80 hover:bg-accent hover:text-accent-foreground'
                }`}
                onClick={props.onSelectCityBlueprint}
              >
                <MapTrifold className="size-3.5 shrink-0" weight="regular" aria-hidden />
                <span>{t('editors.atlas.cityPlan2d')}</span>
              </button>
            </>
          ) : null}
          {props.canEdit && (props.isLiteFallback || !hasCityBlueprint) ? (
            <button
              type="button"
              data-atlas-surface-toggle
              aria-pressed={props.topDownSurface && !props.cityBlueprintActive && !props.city3dActive}
              aria-label={t('editors.atlas.topDownAria')}
              className={`flex min-h-11 items-center gap-1 rounded-md px-2 text-[11px] font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary @[84rem]/atlas-stage:px-2.5 @[84rem]/atlas-stage:text-xs ${
                props.topDownSurface && !props.cityBlueprintActive && !props.city3dActive
                  ? 'bg-primary text-primary-foreground hover:bg-accent hover:text-accent-foreground'
                  : 'text-foreground/80 hover:bg-accent hover:text-accent-foreground'
              }`}
              onClick={props.onSelectTopDown}
            >
              <MapTrifold className="size-3.5 shrink-0" weight="regular" aria-hidden />
              <span>{t('editors.atlas.view2d')}</span>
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
          className="h-11 w-auto min-w-[5.9rem] gap-1 rounded-lg border-border bg-background px-2 text-xs font-semibold text-foreground hover:border-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
        >
          <SelectValue />
        </SelectTrigger>
        <SelectContent align="end" className="min-w-[8rem]">
          {ATLAS_GRAPHICS_PRESETS.map((p) => (
            <SelectItem
              key={p.id}
              value={p.id}
              data-atlas-graphics-preset-option={p.id}
              className="min-h-11 text-xs font-medium"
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
