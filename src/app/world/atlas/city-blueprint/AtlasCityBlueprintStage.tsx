/**
 * AtlasCityBlueprintStage — Thin layout wrapper integrating 3D, Split (2D Stadtplan + 3D
 * or existing AtlasSplit2dCanvas), and full-bleed Stadtplan 2D without growing pinned
 * UnifiedAtlasEditor.tsx.
 * Location: src/app/world/atlas/city-blueprint/AtlasCityBlueprintStage.tsx
 */
import { useState, type ReactNode } from 'react';
import type { AtlasMapScale } from '../../../../domains/world/atlas';
import type { CityBlueprintV1 } from '../../../../domains/world/city-blueprint';
import type { TerraConaBuildingPickHit } from '../../../../infrastructure/world/atlas-three';
import { CityBlueprintPanel } from './CityBlueprintPanel';

export function AtlasCityBlueprintStage(props: {
  readonly blueprintMode: boolean;
  readonly splitView: boolean;
  readonly showBlueprintSplit: boolean;
  readonly canEdit: boolean;
  readonly playerView: boolean;
  readonly mapScale: AtlasMapScale;
  readonly originWorld?: string;
  readonly initialSlug?: string;
  readonly toolbarLead?: ReactNode;
  readonly splitFallback: ReactNode;
  readonly onActiveSlugChange?: (slug: string) => void;
  readonly onEnterTerraConaBuilding?: (hit: TerraConaBuildingPickHit) => void;
  readonly children: ReactNode;
}) {
  // Hoist blueprint edits & custom-generated cities above conditional mode mounts
  // so switching between Stadtplan 2D, Split, and 3D never discards user work.
  const [editedBySlug, setEditedBySlug] = useState<Record<string, CityBlueprintV1>>({});

  // Keep the 3D scene mounted at a single stable DOM position across
  // 3D <-> Split <-> Stadtplan 2D <-> Draufsicht so WebGL state, camera framing,
  // and terrain chunks survive mode switches without teardown/remount flashes.
  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden lg:flex-row">
      {props.blueprintMode ? (
        <div className="flex min-h-0 min-w-0 flex-1 overflow-hidden">
          <CityBlueprintPanel
            initialSlug={props.initialSlug}
            originWorld={props.originWorld}
            canEdit={props.canEdit}
            forcedPlayerView={props.playerView}
            editedBySlug={editedBySlug}
            onEditedBySlugChange={setEditedBySlug}
            toolbarLead={props.toolbarLead}
            onActiveSlugChange={props.onActiveSlugChange}
            onEnterTerraConaBuilding={props.onEnterTerraConaBuilding}
          />
        </div>
      ) : props.splitView ? (
        <div className="flex min-h-0 min-w-0 flex-1 border-b border-border lg:border-b-0 lg:border-r">
          {props.showBlueprintSplit && props.mapScale !== 'interior' ? (
            <CityBlueprintPanel
              compact
              initialSlug={props.initialSlug}
              originWorld={props.originWorld}
              canEdit={props.canEdit}
              forcedPlayerView={props.playerView}
              editedBySlug={editedBySlug}
              onEditedBySlugChange={setEditedBySlug}
              onActiveSlugChange={props.onActiveSlugChange}
              onEnterTerraConaBuilding={props.onEnterTerraConaBuilding}
            />
          ) : (
            props.splitFallback
          )}
        </div>
      ) : null}
      <div className={props.blueprintMode ? 'hidden' : 'flex min-h-0 min-w-0 flex-1'}>
        {props.children}
      </div>
    </div>
  );
}
