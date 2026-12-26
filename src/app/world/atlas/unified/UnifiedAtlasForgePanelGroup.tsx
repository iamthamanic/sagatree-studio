/**
 * UnifiedAtlasForgePanelGroup — renders Dungeon, Floor, and Settlement forge
 * panels plus the 3D toolsSlot accordion extracted from UnifiedAtlasEditor.tsx.
 * Location: src/app/world/atlas/unified/UnifiedAtlasForgePanelGroup.tsx
 */
import type { ReactNode } from 'react';
import { CaretDown } from '@phosphor-icons/react';
import type {
  DungeonGeneratorMeta,
  SettlementGeneratorMeta,
} from '../../../../domains/world/atlas';
import {
  UnifiedAtlasDungeonForgePanel,
  UnifiedAtlasFloorSwitcherPanel,
  UnifiedAtlasSettlementForgePanel,
} from './UnifiedAtlasForges';
import type { useUnifiedAtlasForges } from './useUnifiedAtlasForges';

type ForgesState = ReturnType<typeof useUnifiedAtlasForges>;

export function buildUnifiedAtlasForgePanels({
  canEdit,
  mapScale,
  dungeonMeta,
  settlementMeta,
  forges,
}: {
  readonly canEdit: boolean;
  readonly mapScale: string;
  readonly dungeonMeta: DungeonGeneratorMeta | null;
  readonly settlementMeta: SettlementGeneratorMeta | null;
  readonly forges: ForgesState;
}): {
  readonly dungeonForgePanel: ReactNode;
  readonly floorSwitcherPanel: ReactNode;
  readonly settlementForgePanel: ReactNode;
  readonly toolsSlot3d: ReactNode;
} {
  const dungeonForgePanel = canEdit ? (
    <UnifiedAtlasDungeonForgePanel
      dungeonSeed={forges.dungeonSeed}
      onDungeonSeedChange={forges.setDungeonSeed}
      dungeonTheme={forges.dungeonTheme}
      onDungeonThemeChange={forges.setDungeonTheme}
      dungeonRooms={forges.dungeonRooms}
      onDungeonRoomsChange={forges.setDungeonRooms}
      dungeonMeta={dungeonMeta}
      dungeonError={forges.dungeonError}
      previewStats={
        forges.dungeonPreview?.payload
          ? {
              roomCount: forges.dungeonPreview.generate.stats.roomCount,
              doorwayCount: forges.dungeonPreview.raster.doorwayCount,
              genMs: forges.dungeonPreview.generate.stats.genMs,
            }
          : null
      }
      onGenerate={forges.runDungeonGenerate}
      onCommit={forges.commitDungeonPreview}
      onCancel={forges.cancelDungeonPreview}
    />
  ) : null;

  const floorSwitcherPanel =
    mapScale === 'interior' || forges.docFloors.length > 1 ? (
      <UnifiedAtlasFloorSwitcherPanel
        docFloors={forges.docFloors}
        activeFloorLevel={forges.activeFloorLevel}
        canEdit={canEdit}
        canAddNextFloor={forges.canAddNextFloor}
        onSelectFloorLevel={forges.handleSelectFloorLevel}
        onAddNextFloor={forges.handleAddNextFloor}
      />
    ) : null;

  const settlementForgePanel =
    canEdit && mapScale === 'settlement' ? (
      <UnifiedAtlasSettlementForgePanel
        settlementProfile={forges.settlementProfile}
        onProfileChange={(next) => {
          forges.setSettlementProfile(next);
          if (next === 'vlonvhel') forges.setSettlementBiome('temperate');
          forges.setSettlementPreview(null);
          forges.setSettlementError(null);
        }}
        effectiveSettlementBiome={forges.effectiveSettlementBiome}
        onBiomeChange={(next) => {
          forges.setSettlementBiome(next);
          forges.setSettlementPreview(null);
          forges.setSettlementError(null);
        }}
        settlementSeed={forges.settlementSeed}
        onSeedChange={(value) => {
          forges.setSettlementSeed(value);
          forges.setSettlementPreview(null);
          forges.setSettlementError(null);
        }}
        settlementMeta={settlementMeta}
        settlementError={forges.settlementError}
        settlementSummaryDe={forges.settlementSummaryDe}
        settlementPreview={forges.settlementPreview}
        onGenerate={forges.runSettlementPreview}
        onCommit={forges.commitSettlementPreview}
        onCancel={forges.cancelSettlementPreview}
      />
    ) : null;

  const toolsSlot3d = canEdit ? (
    <div className="mt-3 space-y-3 border-t border-border pt-3" data-atlas-dungeon-forge-3d>
      {settlementForgePanel ? (
        <details
          className="group"
          open={forges.settlementSectionOpen || Boolean(forges.settlementPreview)}
          onToggle={(e) => forges.setSettlementSectionOpen(e.currentTarget.open)}
        >
          <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between rounded-md px-2 text-xs font-semibold text-foreground hover:bg-muted">
            <span>Siedlungs-Generator</span>
            <CaretDown
              className="size-3.5 text-muted-foreground transition-transform group-open:rotate-180"
              aria-hidden
            />
          </summary>
          <div className="pt-2">{settlementForgePanel}</div>
        </details>
      ) : null}
      <details className="group" open={mapScale === 'interior' || Boolean(forges.dungeonPreview)}>
        <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between rounded-md px-2 text-xs font-semibold text-foreground hover:bg-muted">
          <span>Dungeon-Generator</span>
          <CaretDown
            className="size-3.5 text-muted-foreground transition-transform group-open:rotate-180"
            aria-hidden
          />
        </summary>
        <div className="pt-2">{dungeonForgePanel}</div>
      </details>
    </div>
  ) : null;

  return { dungeonForgePanel, floorSwitcherPanel, settlementForgePanel, toolsSlot3d };
}
