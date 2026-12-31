/**
 * AtlasCityBlueprintStage — Thin layout wrapper integrating 3D, Split (2D Stadtplan + 3D
 * or existing AtlasSplit2dCanvas), 3D-Stadt, and full-bleed Stadtplan 2D without growing
 * pinned UnifiedAtlasEditor.tsx.
 * Location: src/app/world/atlas/city-blueprint/AtlasCityBlueprintStage.tsx
 */
import { useEffect, useState, type ReactNode } from 'react';
import type { AtlasGraphicsPresetId, AtlasMapScale } from '../../../../domains/world/atlas';
import type { CityBlueprintV1 } from '../../../../domains/world/city-blueprint';
import { terraConaBlueprintPlaceBySlug } from '../../../../domains/world/terra-cona';
import type { TerraConaBuildingPickHit } from '../../../../infrastructure/world/atlas-three';
import { cityBlueprintLoader } from '../../../../infrastructure/world/city-blueprint';
import { CityBlueprint3dPanel } from './CityBlueprint3dPanel';
import { CityBlueprintPanel } from './CityBlueprintPanel';

export function AtlasCityBlueprintStage(props: {
  readonly blueprintMode: boolean;
  readonly city3dMode?: boolean;
  readonly splitView: boolean;
  readonly showBlueprintSplit: boolean;
  readonly canEdit: boolean;
  readonly playerView: boolean;
  readonly mapScale: AtlasMapScale;
  readonly graphicsPresetId?: AtlasGraphicsPresetId;
  readonly originWorld?: string;
  readonly initialSlug?: string;
  readonly toolbarLead?: ReactNode;
  readonly splitFallback: ReactNode;
  readonly onActiveSlugChange?: (slug: string) => void;
  readonly onOpen3dCity?: (slug: string) => void;
  readonly onToggleExpand2d?: () => void;
  readonly onEnterTerraConaBuilding?: (hit: TerraConaBuildingPickHit) => void;
  readonly children: ReactNode;
}) {
  // Hoist blueprint edits & custom-generated cities above conditional mode mounts
  // so switching between Stadtplan 2D, 3D-Stadt, Split, and Welt-3D never discards user work.
  const [editedBySlug, setEditedBySlug] = useState<Record<string, CityBlueprintV1>>({});
  useEffect(() => {
    cityBlueprintLoader.setEditedBlueprints(editedBySlug);
  }, [editedBySlug]);
  useEffect(() => () => {
    cityBlueprintLoader.setEditedBlueprints({});
  }, []);
  const isCustomEditedSlug = Boolean(
    props.initialSlug &&
      props.initialSlug in editedBySlug &&
      !terraConaBlueprintPlaceBySlug(props.initialSlug),
  );
  const showCustomCity3dInSplit = Boolean(
    props.splitView && !props.blueprintMode && !props.city3dMode && isCustomEditedSlug,
  );
  const hideContinent = props.blueprintMode || Boolean(props.city3dMode) || showCustomCity3dInSplit;

  // Keep the Continent 3D scene mounted at a single stable DOM position across
  // 3D <-> Split <-> Stadtplan 2D <-> 3D-Stadt <-> Draufsicht so WebGL state, camera
  // framing, and terrain chunks survive mode switches without teardown/remount flashes.
  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden lg:flex-row">
      {props.city3dMode ? (
        <>
          {props.splitView ? (
            <div key="split2d" className="flex min-h-0 min-w-0 flex-1 border-b border-border lg:border-b-0 lg:border-r">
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
            </div>
          ) : null}
          <div key="city3d" className="flex min-h-0 min-w-0 flex-1 overflow-hidden">
            <CityBlueprint3dPanel
              initialSlug={props.initialSlug}
              originWorld={props.originWorld}
              canEdit={props.canEdit}
              forcedPlayerView={props.playerView}
              graphicsPresetId={props.graphicsPresetId}
              editedBySlug={editedBySlug}
              onEditedBySlugChange={setEditedBySlug}
              toolbarLead={props.toolbarLead}
              onActiveSlugChange={props.onActiveSlugChange}
              onEnterTerraConaBuilding={props.onEnterTerraConaBuilding}
            />
          </div>
        </>
      ) : props.blueprintMode ? (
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
            expanded2d
            onToggleExpand2d={props.onToggleExpand2d}
            onEnterTerraConaBuilding={props.onEnterTerraConaBuilding}
          />
        </div>
      ) : props.splitView ? (
        <>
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
                expanded2d={false}
                onToggleExpand2d={props.onToggleExpand2d}
                onEnterTerraConaBuilding={props.onEnterTerraConaBuilding}
              />
            ) : (
              props.splitFallback
            )}
          </div>
          {showCustomCity3dInSplit ? (
            <div key="custom-city3d" className="flex min-h-0 min-w-0 flex-1 overflow-hidden">
              <CityBlueprint3dPanel
                initialSlug={props.initialSlug}
                originWorld={props.originWorld}
                canEdit={props.canEdit}
                forcedPlayerView={props.playerView}
                graphicsPresetId={props.graphicsPresetId}
                editedBySlug={editedBySlug}
                onEditedBySlugChange={setEditedBySlug}
                toolbarLead={props.toolbarLead}
                onActiveSlugChange={props.onActiveSlugChange}
                onEnterTerraConaBuilding={props.onEnterTerraConaBuilding}
              />
            </div>
          ) : null}
        </>
      ) : null}
      <div className={hideContinent ? 'hidden' : 'flex min-h-0 min-w-0 flex-1'}>
        {props.children}
      </div>
    </div>
  );
}
