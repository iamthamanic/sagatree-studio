/**
 * UnifiedAtlasToolAndZoomRails2d — Floating collapsible tool rail and bottom zoom
 * controls for the 2D Unified Atlas editor extracted from UnifiedAtlasEditor.tsx.
 */
import type { ComponentType } from 'react';
import { CaretDown, Wrench, type IconProps } from '@phosphor-icons/react';
import { Button } from '../../../../shared/ui/button';
import type { UnifiedCanvasTool } from '../../../../domains/world/atlas';

export type UnifiedAtlasToolItem = {
  readonly id: UnifiedCanvasTool;
  readonly label: string;
  readonly Icon: ComponentType<IconProps>;
};

export function UnifiedAtlasToolRail2d(props: {
  readonly toolsExpanded: boolean;
  readonly onToggleExpanded: () => void;
  readonly tools: readonly UnifiedAtlasToolItem[];
  readonly activeTool: UnifiedCanvasTool;
  readonly canEdit: boolean;
  readonly onSelectTool: (tool: UnifiedCanvasTool) => void;
}) {
  return (
    <div
      className="absolute right-3 top-3 z-[2] flex max-h-[min(75%,32rem)] flex-col gap-1 overflow-hidden rounded-lg border border-border bg-card/95 p-1 shadow"
      data-unified-chrome
      data-atlas-tool-rail
      data-atlas-tools-expanded={props.toolsExpanded ? 'true' : 'false'}
      role="toolbar"
      aria-label="Kartenwerkzeuge"
    >
      <button
        type="button"
        className="flex min-h-11 min-w-11 shrink-0 flex-col items-center justify-center gap-0.5 rounded-md hover:bg-muted"
        aria-expanded={props.toolsExpanded}
        aria-controls="atlas-tool-rail-list"
        data-atlas-tools-toggle
        title={props.toolsExpanded ? 'Werkzeuge einklappen' : 'Werkzeuge ausklappen'}
        onClick={props.onToggleExpanded}
      >
        <Wrench className="size-4" aria-hidden />
        <CaretDown
          className={`size-3.5 text-muted-foreground transition-transform duration-300 ease-in-out motion-reduce:transition-none ${
            props.toolsExpanded ? 'rotate-180' : 'rotate-0'
          }`}
          aria-hidden
        />
        <span className="sr-only">
          {props.toolsExpanded ? 'Werkzeugleiste einklappen' : 'Werkzeugleiste ausklappen'}
        </span>
      </button>
      <div
        id="atlas-tool-rail-list"
        className={`grid transition-[grid-template-rows,opacity] duration-300 ease-in-out motion-reduce:transition-none ${
          props.toolsExpanded
            ? 'grid-rows-[1fr] opacity-100'
            : 'pointer-events-none grid-rows-[0fr] opacity-0'
        }`}
      >
        <div className="min-h-0 overflow-hidden">
          <div
            className={`flex flex-col gap-1 border-t border-border pt-1 transition-transform duration-300 ease-in-out motion-reduce:transition-none ${
              props.toolsExpanded ? 'translate-y-0' : '-translate-y-1'
            }`}
          >
            {props.tools.map((t) => {
              const Icon = t.Icon;
              return (
                <button
                  key={t.id}
                  type="button"
                  tabIndex={props.toolsExpanded ? 0 : -1}
                  disabled={!props.canEdit && t.id !== 'hand'}
                  className={`flex min-h-11 min-w-11 shrink-0 flex-col items-center justify-center gap-0.5 rounded-md px-1 text-[10px] font-semibold ${
                    props.activeTool === t.id
                      ? 'bg-primary text-primary-foreground'
                      : 'hover:bg-muted'
                  }`}
                  aria-label={t.label}
                  aria-pressed={props.activeTool === t.id}
                  title={t.label}
                  onClick={() => props.onSelectTool(t.id)}
                >
                  <Icon className="size-4" aria-hidden />
                  <span className="leading-none">{t.label}</span>
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}

export function UnifiedAtlasZoomRail2d(props: {
  readonly zoomPct: string;
  readonly onZoomOut: () => void;
  readonly onZoomIn: () => void;
  readonly onFitWorld: () => void;
}) {
  return (
    <div
      className="absolute bottom-3 left-1/2 z-[2] flex -translate-x-1/2 items-center gap-1 rounded-lg border border-border bg-card/95 p-1"
      data-unified-chrome
      data-atlas-zoom-rail
    >
      <Button
        type="button"
        variant="ghost"
        className="min-h-11 min-w-11"
        aria-label="Verkleinern"
        onClick={props.onZoomOut}
      >
        −
      </Button>
      <span className="min-w-[3rem] text-center font-mono text-xs">{props.zoomPct}</span>
      <Button
        type="button"
        variant="ghost"
        className="min-h-11 min-w-11"
        aria-label="Vergrößern"
        onClick={props.onZoomIn}
      >
        +
      </Button>
      <Button
        type="button"
        variant="ghost"
        className="min-h-11 min-w-11"
        aria-label="Welt zeigen"
        onClick={props.onFitWorld}
      >
        ⌗
      </Button>
    </div>
  );
}
