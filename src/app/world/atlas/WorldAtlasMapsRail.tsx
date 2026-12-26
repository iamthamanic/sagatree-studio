/**
 * WorldAtlasMapsRail — collapsible left-side Weltstruktur / Karten rail
 * extracted from WorldAtlasWorkbench.tsx.
 * Location: src/app/world/atlas/WorldAtlasMapsRail.tsx
 */
import { CaretDown, MapTrifold as MapIcon } from '@phosphor-icons/react';
import type { WorldAtlasMapSummary } from '../../../domains/world/atlas';
import type { AtlasPlaceNavItem } from '../../../domains/world/places';

export function WorldAtlasMapsRail({
  placeNav,
  summaries,
  activeMapId,
  breadcrumb,
  expanded,
  onToggleExpanded,
  onOpenMap,
}: {
  readonly placeNav: readonly AtlasPlaceNavItem[];
  readonly summaries: readonly WorldAtlasMapSummary[];
  readonly activeMapId: string | null;
  readonly breadcrumb: readonly WorldAtlasMapSummary[];
  readonly expanded: boolean;
  readonly onToggleExpanded: () => void;
  readonly onOpenMap: (mapId: string, mode: 'child' | 'ancestor' | 'raw') => void;
}) {
  return (
    <div
      className="absolute left-3 top-3 z-[2] flex max-h-[min(75%,32rem)] flex-col gap-1 overflow-hidden rounded-lg border border-border bg-card/95 p-1 shadow"
      data-unified-chrome
      data-atlas-maps-rail
      data-atlas-maps-expanded={expanded ? 'true' : 'false'}
      role="navigation"
      aria-label={placeNav.length > 0 ? 'Weltstruktur' : 'Karten'}
    >
      <button
        type="button"
        className="flex min-h-11 min-w-11 shrink-0 flex-col items-center justify-center gap-0.5 rounded-md hover:bg-muted"
        aria-expanded={expanded}
        aria-controls="atlas-maps-rail-list"
        data-atlas-maps-toggle
        title={expanded ? 'Weltstruktur einklappen' : 'Weltstruktur ausklappen'}
        onClick={onToggleExpanded}
      >
        <MapIcon className="size-4" aria-hidden />
        <CaretDown
          className={`size-3.5 text-muted-foreground transition-transform duration-300 ease-in-out motion-reduce:transition-none ${expanded ? 'rotate-180' : 'rotate-0'}`}
          aria-hidden
        />
        <span className="sr-only">
          {expanded ? 'Weltstruktur einklappen' : 'Weltstruktur ausklappen'}
        </span>
      </button>
      <div
        id="atlas-maps-rail-list"
        className={`grid transition-[grid-template-rows,opacity] duration-300 ease-in-out motion-reduce:transition-none ${
          expanded ? 'grid-rows-[1fr] opacity-100' : 'pointer-events-none grid-rows-[0fr] opacity-0'
        }`}
      >
        <div className="min-h-0 overflow-hidden">
          <div
            className={`flex w-[11rem] flex-col gap-1 border-t border-border pt-1 transition-transform duration-300 ease-in-out motion-reduce:transition-none ${
              expanded ? 'translate-y-0' : '-translate-y-1'
            }`}
          >
            <p className="px-2 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
              {placeNav.length > 0 ? 'Weltstruktur' : 'Karten'}
            </p>
            <ul
              className="max-h-[min(60%,24rem)] space-y-0.5 overflow-auto"
              data-world-atlas-hierarchy
              data-atlas-weltstruktur={placeNav.length > 0 ? 'true' : 'false'}
            >
              {placeNav.length > 0
                ? placeNav.map((item) => (
                    <li key={item.placeId}>
                      <button
                        type="button"
                        tabIndex={expanded ? 0 : -1}
                        className={`flex min-h-11 w-full items-center rounded-md px-2 text-left text-xs font-semibold ${
                          item.mapId && item.mapId === activeMapId
                            ? 'bg-primary text-primary-foreground'
                            : 'hover:bg-muted'
                        }`}
                        data-atlas-place-nav={item.placeId}
                        onClick={() => {
                          if (!item.mapId) return;
                          const crumb = breadcrumb.some((c) => c.id === item.mapId);
                          const summary = summaries.find((s) => s.id === item.mapId);
                          const isDirect = !!activeMapId && summary?.parentMapId === activeMapId;
                          onOpenMap(item.mapId, crumb ? 'ancestor' : isDirect ? 'child' : 'raw');
                        }}
                      >
                        <span className="truncate">{item.name}</span>
                        {!item.located ? (
                          <span className="ml-1 shrink-0 text-[10px] font-normal opacity-80">
                            unverortet
                          </span>
                        ) : null}
                      </button>
                    </li>
                  ))
                : summaries.map((item) => (
                    <li key={item.id}>
                      <button
                        type="button"
                        tabIndex={expanded ? 0 : -1}
                        className={`flex min-h-11 w-full items-center rounded-md px-2 text-left text-xs font-semibold ${
                          item.id === activeMapId
                            ? 'bg-primary text-primary-foreground'
                            : 'hover:bg-muted'
                        }`}
                        onClick={() => {
                          const crumb = breadcrumb.some((c) => c.id === item.id);
                          const isDirect = !!activeMapId && item.parentMapId === activeMapId;
                          onOpenMap(item.id, crumb ? 'ancestor' : isDirect ? 'child' : 'raw');
                        }}
                      >
                        <span className="truncate">{item.title}</span>
                      </button>
                    </li>
                  ))}
              {placeNav.length === 0 && summaries.length === 0 ? (
                <li className="px-2 py-2 text-xs text-muted-foreground">Keine Karte.</li>
              ) : null}
            </ul>
          </div>
        </div>
      </div>
    </div>
  );
}
