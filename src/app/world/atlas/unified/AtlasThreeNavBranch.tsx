import type { ReactNode } from 'react';
import { MapPin, PencilSimple, Plus } from '@phosphor-icons/react';
import type {
  AtlasWorldFocusIntent,
  AtlasZoomLayerState,
} from '../../../../domains/world/atlas';
import type { AtlasWebglNavNode, AtlasWebglNavTree } from '../../../../domains/world/places';
import type { AtlasThreeWorkstationProps } from './atlasThreeWorkstationTypes';
import { NEXT_CHILD_KIND } from './atlasThreeWorkstationTypes';

export interface AtlasThreeNavBranchProps {
  readonly parentId: string;
  readonly depth: number;
  readonly externalNav: AtlasWebglNavTree | null | undefined;
  readonly navSearch: string;
  readonly zoomLayerState: AtlasZoomLayerState;
  readonly zoomAncestorPlaceSet: ReadonlySet<string>;
  readonly focusIntent: AtlasWorldFocusIntent | null;
  readonly zoomActiveMapId: string | null;
  readonly activePlaceId: string | null | undefined;
  readonly worldSceneGraph: AtlasThreeWorkstationProps['worldSceneGraph'];
  readonly canEdit: boolean;
  readonly onNavAdd: AtlasThreeWorkstationProps['onNavAdd'];
  readonly focusNodeInWorld: (payload: {
    readonly mapId: string | null;
    readonly placeId: string | null;
    readonly labelDe: string;
    readonly worldRoot: boolean;
    readonly kind?: string | null;
    readonly sub?: string | null;
  }) => void;
  readonly openMapForEditing: (mapId: string, placeId: string | null) => void;
}

export function AtlasThreeNavBranch(props: AtlasThreeNavBranchProps): ReactNode {
  const {
    parentId,
    depth,
    externalNav,
    navSearch,
    zoomLayerState,
    zoomAncestorPlaceSet,
    focusIntent,
    zoomActiveMapId,
    activePlaceId,
    worldSceneGraph,
    canEdit,
    onNavAdd,
    focusNodeInWorld,
    openMapForEditing,
  } = props;

  const renderNavBranch = (curParentId: string, curDepth: number): ReactNode => {
    if (!externalNav) return null;
    const childIds = externalNav.childrenByParentId[curParentId] ?? [];
    if (childIds.length === 0) return null;
    const byId = new Map<string, AtlasWebglNavNode>(externalNav.nodes.map((n) => [n.id, n]));
    const q = navSearch.trim().toLowerCase();
    return childIds.map((cid) => {
      const node = byId.get(cid);
      if (!node) return null;
      const matches = !q || node.label.toLowerCase().includes(q) || node.sub.toLowerCase().includes(q);
      const branch = renderNavBranch(node.id, curDepth + 1);
      if (!matches && !branch) return null;
      const isZoomActive = zoomLayerState.activePlaceId === node.id;
      const isZoomAncestor = !isZoomActive && zoomAncestorPlaceSet.has(node.id);
      const isFocusRequested = Boolean(
        focusIntent && focusIntent.phase === 'flying' && focusIntent.targetPlaceId === node.id,
      );
      const active = isZoomActive || (!zoomActiveMapId && activePlaceId === node.id);
      const addSpec = NEXT_CHILD_KIND[node.kind];
      const worldMapMeta =
        worldSceneGraph && node.primaryMapId
          ? worldSceneGraph.maps.find((m) => m.id === node.primaryMapId)
          : undefined;
      const isUnlocatedInWorld = Boolean(
        worldSceneGraph &&
        node.primaryMapId &&
        worldMapMeta &&
        (worldMapMeta.status === 'unlocated' ||
          (worldMapMeta.parentAnchor === null &&
            node.primaryMapId !== externalNav.worldPrimaryMapId)),
      );
      return (
        <div key={node.id} className="space-y-0.5">
          {matches ? (
            <div className="flex items-center gap-1" style={{ paddingLeft: `${curDepth * 10}px` }}>
              <button
                type="button"
                data-atlas-nav-node={node.id}
                data-atlas-nav-unlocated={isUnlocatedInWorld ? 'true' : undefined}
                data-atlas-zoom-active={isZoomActive ? 'true' : undefined}
                data-atlas-zoom-ancestor={isZoomAncestor ? 'true' : undefined}
                aria-current={active ? 'location' : undefined}
                className={`flex min-h-11 min-w-0 flex-1 items-center gap-2 rounded-md border px-2 text-left text-xs ${active
                  ? 'border-[#0E7490] bg-[#0E7490] text-white font-bold shadow-sm transition-none dark:border-primary dark:bg-primary dark:text-primary-foreground'
                  : isFocusRequested
                    ? 'border-accent bg-accent/15 text-foreground font-semibold transition-colors'
                    : isZoomAncestor
                      ? 'border-primary/45 bg-primary/10 text-foreground font-medium transition-colors hover:border-accent'
                      : 'border-transparent text-foreground transition-colors hover:border-accent hover:bg-muted/70'
                  }`}
                onClick={() =>
                  focusNodeInWorld({
                    placeId: node.id,
                    mapId: node.primaryMapId,
                    labelDe: node.label,
                    worldRoot: false,
                    kind: node.kind,
                    sub: node.sub,
                  })
                }
              >
                <MapPin className="size-3.5 shrink-0" weight={active ? 'fill' : 'regular'} aria-hidden />
                <span className="min-w-0 flex-1 truncate">
                  <span className="block truncate">{node.label}</span>
                  <span
                    className={`block truncate text-[10px] ${active ? 'font-medium text-white dark:text-primary-foreground' : 'text-muted-foreground'
                      }`}
                  >
                    {isUnlocatedInWorld ? `${node.sub} · Unverortet` : node.sub}
                  </span>
                </span>
              </button>
              {canEdit && node.primaryMapId ? (
                <button
                  type="button"
                  data-atlas-edit-map={node.primaryMapId}
                  className="flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-md border border-border text-muted-foreground transition-colors hover:border-accent hover:text-accent"
                  title={`${node.label} bearbeiten`}
                  aria-label={`${node.label} bearbeiten`}
                  onClick={() => openMapForEditing(node.primaryMapId!, node.id)}
                >
                  <PencilSimple className="size-4" aria-hidden />
                </button>
              ) : null}
              {canEdit && onNavAdd && addSpec ? (
                <button
                  type="button"
                  className="flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-md border border-border text-muted-foreground hover:border-accent hover:text-accent"
                  title={`${addSpec.label} unter ${node.label} anlegen`}
                  aria-label={`${addSpec.label} anlegen`}
                  onClick={() => onNavAdd({ uiKind: addSpec.uiKind, parentId: node.id })}
                >
                  <Plus className="size-3.5" aria-hidden />
                </button>
              ) : null}
            </div>
          ) : null}
          {branch}
        </div>
      );
    });
  };

  return renderNavBranch(parentId, depth);
}
