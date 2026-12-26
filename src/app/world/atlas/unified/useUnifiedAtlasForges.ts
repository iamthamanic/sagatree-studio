/**
 * useUnifiedAtlasForges — Dungeon Forge, Settlement Forge, and Multi-Floor
 * preview/commit state extracted from UnifiedAtlasEditor.tsx.
 * Location: src/app/world/atlas/unified/useUnifiedAtlasForges.ts
 */
import { useCallback, useEffect, useMemo, useRef, useState, type MutableRefObject } from 'react';
import {
  MAX_BUILDING_FLOOR_LEVEL,
  addFloorToDoc,
  atlasHierarchyLodLayerFlags,
  buildDungeonGeneratorMeta,
  buildHerbergeMultiFloorTemplate,
  commitDungeonFeaturesToDoc,
  dungeonNeedsReforgeConfirm,
  filterDocForActiveFloor,
  generateSettlementExterior,
  isHerbergeInteriorContext,
  mergeDungeonPreviewIntoDoc,
  mergeSettlementPreviewIntoDoc,
  resolveDocFloors,
  type AtlasHierarchyLodBand,
  type DungeonCommitPayload,
  type DungeonGenerateResult,
  type DungeonGeneratorMeta,
  type DungeonRasterizeResult,
  type DungeonThemeKey,
  type SettlementBiomeKind,
  type SettlementGenerateResult,
  type SettlementGeneratorMeta,
  type SettlementProfileId,
  type UnifiedCanvasDoc,
} from '../../../../domains/world/atlas';
import type { AtlasRect } from '../../../../domains/world/map';
import { CITY_RECT } from './eldoria-scene';
import {
  buildDungeonPreviewResult,
  buildSettlementPreviewResult,
  commitSettlementPreviewOutcome,
} from './unifiedAtlasForgeOps';
import { fingerprintSettlementHeightfield } from './unifiedAtlasTypes';

export function useUnifiedAtlasForges({
  mapKey,
  mapScale,
  mapTitle,
  canEdit,
  workingDoc,
  docRef,
  dungeonMeta,
  settlementMeta,
  settlementMetaRef,
  hierarchyLodBand,
  surfaceMode,
  onDocChange,
  onDungeonMetaChange,
  onSettlementMetaChange,
  pushHistory,
  commit,
  goToRect,
  setSelectedIds,
  resetSettlementMetaHistory,
}: {
  readonly mapKey: string;
  readonly mapScale: string;
  readonly mapTitle: string | null;
  readonly canEdit: boolean;
  readonly workingDoc: UnifiedCanvasDoc;
  readonly docRef: MutableRefObject<UnifiedCanvasDoc>;
  readonly dungeonMeta: DungeonGeneratorMeta | null;
  readonly settlementMeta: SettlementGeneratorMeta | null;
  readonly settlementMetaRef: MutableRefObject<SettlementGeneratorMeta | null>;
  readonly hierarchyLodBand: AtlasHierarchyLodBand | null;
  readonly surfaceMode: '3d' | '2d';
  readonly onDocChange: (next: UnifiedCanvasDoc) => void;
  readonly onDungeonMetaChange?: (meta: DungeonGeneratorMeta | null) => void;
  readonly onSettlementMetaChange?: (meta: SettlementGeneratorMeta | null) => void;
  readonly pushHistory: (prev: UnifiedCanvasDoc) => void;
  readonly commit: (next: UnifiedCanvasDoc, recordHistory: boolean) => void;
  readonly goToRect: (rect: AtlasRect) => void;
  readonly setSelectedIds: (updater: (prev: readonly string[]) => readonly string[]) => void;
  readonly resetSettlementMetaHistory: () => void;
}) {
  const [dungeonSeed, setDungeonSeed] = useState('4242');
  const [dungeonRooms, setDungeonRooms] = useState(16);
  const [dungeonTheme, setDungeonTheme] = useState<DungeonThemeKey>('ancient');
  const [dungeonPreview, setDungeonPreview] = useState<{
    generate: DungeonGenerateResult;
    raster: DungeonRasterizeResult;
    payload: DungeonCommitPayload;
  } | null>(null);
  const dungeonPreviewRef = useRef(dungeonPreview);
  dungeonPreviewRef.current = dungeonPreview;
  const [dungeonError, setDungeonError] = useState<string | null>(null);
  const [activeFloorLevel, setActiveFloorLevel] = useState<number | null>(null);
  const activeFloorLevelRef = useRef(activeFloorLevel);
  activeFloorLevelRef.current = activeFloorLevel;
  const [threeMountFailed, setThreeMountFailed] = useState(false);

  const [settlementProfile, setSettlementProfile] = useState<SettlementProfileId>(
    () => settlementMeta?.profile ?? 'village',
  );
  const [settlementSeed, setSettlementSeed] = useState(() => String(settlementMeta?.seed ?? 1604));
  const [settlementBiome, setSettlementBiome] = useState<SettlementBiomeKind>(() =>
    settlementMeta?.profile === 'vlonvhel' ? 'temperate' : (settlementMeta?.biome ?? 'temperate'),
  );
  const effectiveSettlementBiome: SettlementBiomeKind =
    settlementProfile === 'vlonvhel' ? 'temperate' : settlementBiome;
  const [settlementPreview, setSettlementPreview] = useState<SettlementGenerateResult | null>(null);
  const [settlementPreviewBiome, setSettlementPreviewBiome] =
    useState<SettlementBiomeKind>('temperate');
  const settlementPreviewRef = useRef(settlementPreview);
  settlementPreviewRef.current = settlementPreview;
  const settlementPreviewHeightfieldRef = useRef<string>('none');
  const [settlementError, setSettlementError] = useState<string | null>(null);
  const [settlementSummaryDe, setSettlementSummaryDe] = useState<string | null>(null);
  const [settlementSectionOpen, setSettlementSectionOpen] = useState(false);

  useEffect(() => {
    setActiveFloorLevel(null);
    setThreeMountFailed(false);
    setSettlementPreview(null);
    setSettlementError(null);
    setSettlementSummaryDe(null);
    resetSettlementMetaHistory();
  }, [mapKey, resetSettlementMetaHistory]);

  const settlementMetaProfile = settlementMeta?.profile ?? null;
  const settlementMetaSeed = settlementMeta?.seed ?? null;
  const settlementMetaBiome = settlementMeta?.biome ?? null;
  useEffect(() => {
    if (settlementMetaProfile !== null && settlementMetaSeed !== null) {
      setSettlementProfile(settlementMetaProfile);
      setSettlementSeed(String(settlementMetaSeed));
      setSettlementBiome(
        settlementMetaProfile === 'vlonvhel'
          ? 'temperate'
          : (settlementMetaBiome ?? 'temperate'),
      );
    } else {
      setSettlementProfile('village');
      setSettlementSeed('1604');
      setSettlementBiome('temperate');
    }
  }, [settlementMetaProfile, settlementMetaSeed, settlementMetaBiome, mapKey]);

  useEffect(() => {
    if (
      settlementPreview &&
      settlementPreviewHeightfieldRef.current !==
        fingerprintSettlementHeightfield(workingDoc.heightfield)
    ) {
      setSettlementPreview(null);
    }
  }, [settlementPreview, workingDoc.heightfield]);

  const docFloors = useMemo(() => resolveDocFloors(workingDoc), [workingDoc]);
  const activeFloorWorkingDoc = useMemo(
    () =>
      activeFloorLevel !== null
        ? filterDocForActiveFloor(workingDoc, activeFloorLevel, 'active-only')
        : workingDoc,
    [activeFloorLevel, workingDoc],
  );
  const settlementBaselineSignatures = settlementMeta?.baselineSignatures ?? null;
  const settlementBaseline = useMemo(
    () =>
      settlementMeta && !settlementMeta.baselineSignatures
        ? generateSettlementExterior({
            seed: settlementMeta.seed,
            profile: settlementMeta.profile,
            biome: settlementMeta.biome ?? 'temperate',
            ...(settlementMeta.population !== undefined
              ? { population: settlementMeta.population }
              : {}),
            heightfield: workingDoc.heightfield ?? null,
          })
        : null,
    [settlementMeta, workingDoc.heightfield],
  );
  const settlementKnownGeneratedIds = useMemo(
    () => (settlementMeta?.generatedIds ? new Set(settlementMeta.generatedIds) : null),
    [settlementMeta?.generatedIds],
  );
  const forgeDisplayDoc = useMemo(() => {
    let next = workingDoc;
    if (dungeonPreview?.payload) {
      next = mergeDungeonPreviewIntoDoc(next, dungeonPreview.payload);
    }
    if (settlementPreview) {
      next = mergeSettlementPreviewIntoDoc(next, settlementPreview, {
        baseline: settlementBaseline,
        protectedIds: new Set(settlementMeta?.lockedIds ?? []),
        knownGeneratedIds: settlementKnownGeneratedIds,
        baselineSignatures: settlementBaselineSignatures,
      });
    }
    return next;
  }, [
    workingDoc,
    dungeonPreview,
    settlementPreview,
    settlementBaseline,
    settlementMeta?.lockedIds,
    settlementKnownGeneratedIds,
    settlementBaselineSignatures,
  ]);
  const forgePreviewActive = Boolean(dungeonPreview?.payload || settlementPreview);
  const lodAwareDisplayDoc = useMemo(() => {
    if (!hierarchyLodBand) return forgeDisplayDoc;
    const lodFlags = atlasHierarchyLodLayerFlags(hierarchyLodBand, {
      terrain: forgeDisplayDoc.layers.terrain,
      region: forgeDisplayDoc.layers.region,
      city: forgeDisplayDoc.layers.city,
      interior: forgeDisplayDoc.layers.interior,
      objects: forgeDisplayDoc.layers.objects,
      grid: forgeDisplayDoc.layers.grid,
    });
    return {
      ...forgeDisplayDoc,
      layers: { ...forgeDisplayDoc.layers, ...lodFlags },
    };
  }, [forgeDisplayDoc, hierarchyLodBand]);

  const runDungeonGenerate = useCallback(() => {
    setDungeonError(null);
    if (dungeonNeedsReforgeConfirm(dungeonMeta)) {
      if (
        !window.confirm(
          'Dungeon neu generieren? Bestätigte oder manuell geänderte Generator-Geometrie wird erst beim Bestätigen ersetzt — handgezeichnete Räume bleiben.',
        )
      ) {
        return;
      }
    }
    const built = buildDungeonPreviewResult({
      seedRaw: dungeonSeed,
      roomCount: dungeonRooms,
      themeKey: dungeonTheme,
    });
    if (built.ok === false) {
      setDungeonPreview(null);
      setDungeonError(built.errorDe);
      return;
    }
    setDungeonPreview({ generate: built.generate, raster: built.raster, payload: built.payload });
  }, [dungeonMeta, dungeonRooms, dungeonSeed, dungeonTheme]);

  const cancelDungeonPreview = useCallback(() => {
    setDungeonPreview(null);
    setDungeonError(null);
  }, []);

  const commitDungeonPreview = useCallback(() => {
    if (!dungeonPreview?.payload || !dungeonPreview.generate.valid) return;
    if (
      !window.confirm(
        'Dungeon als editierbare Räume/Wände/Türen übernehmen? Vorherige Generator-Geometrie wird ersetzt; handgezeichnete Features bleiben.',
      )
    ) {
      return;
    }
    const meta = buildDungeonGeneratorMeta(dungeonPreview.generate, true);
    onDungeonMetaChange?.(meta);
    pushHistory(docRef.current);
    const next = commitDungeonFeaturesToDoc(workingDoc, dungeonPreview.payload, true);
    onDocChange(next);
    setDungeonPreview(null);
    setDungeonError(null);
    if (surfaceMode === '2d') {
      goToRect({ x: CITY_RECT.x + 4, y: CITY_RECT.y + CITY_RECT.height, width: 48, height: 36 });
    }
  }, [docRef, dungeonPreview, goToRect, onDocChange, onDungeonMetaChange, pushHistory, surfaceMode, workingDoc]);

  const maxFloorLevel = useMemo(
    () => (docFloors.length > 0 ? Math.max(...docFloors.map((f) => f.level)) : 0),
    [docFloors],
  );
  const canAddNextFloor = maxFloorLevel < MAX_BUILDING_FLOOR_LEVEL;

  const handleSelectFloorLevel = useCallback(
    (nextLevel: number | null) => {
      setActiveFloorLevel(nextLevel);
      if (nextLevel === null) return;
      const filtered = filterDocForActiveFloor(docRef.current, nextLevel, 'active-only');
      const visibleIds = new Set<string>([
        ...filtered.rooms.map((r) => r.id),
        ...filtered.walls.map((w) => w.id),
        ...(filtered.doors ?? []).map((d) => d.id),
        ...filtered.strokes.map((s) => s.id),
        ...filtered.objects.map((o) => o.id),
        ...(filtered.tokens ?? []).map((t) => t.id),
      ]);
      setSelectedIds((prev) => prev.filter((id) => visibleIds.has(id)));
    },
    [docRef, setSelectedIds],
  );

  const handleAddNextFloor = useCallback(() => {
    if (!canEdit || !canAddNextFloor) return;
    const current = workingDoc;
    const nextLevel = Math.min(MAX_BUILDING_FLOOR_LEVEL, maxFloorLevel + 1);
    const next =
      nextLevel === 1 &&
      mapScale === 'interior' &&
      !current.rooms.some((r) => (r.floorLevel ?? 0) === 1) &&
      isHerbergeInteriorContext(current, mapTitle)
        ? buildHerbergeMultiFloorTemplate(current)
        : addFloorToDoc(current, {
            level: nextLevel,
            clonePerimeterFromLevel: Math.max(0, maxFloorLevel),
            addStairFromLevel: Math.max(0, maxFloorLevel),
          });
    commit(next, true);
    handleSelectFloorLevel(nextLevel);
  }, [canAddNextFloor, canEdit, commit, handleSelectFloorLevel, mapScale, mapTitle, maxFloorLevel, workingDoc]);

  const runSettlementPreview = useCallback(() => {
    setSettlementError(null);
    setSettlementSummaryDe(null);
    const built = buildSettlementPreviewResult({
      seedRaw: settlementSeed,
      profile: settlementProfile,
      biome: effectiveSettlementBiome,
      population: settlementMeta?.population,
      heightfield: workingDoc.heightfield,
    });
    if (built.ok === false) {
      setSettlementPreview(null);
      setSettlementError(built.errorDe);
      return;
    }
    settlementPreviewHeightfieldRef.current = fingerprintSettlementHeightfield(
      workingDoc.heightfield,
    );
    setSettlementPreview(built.result);
    setSettlementPreviewBiome(effectiveSettlementBiome);
  }, [effectiveSettlementBiome, settlementMeta?.population, settlementProfile, settlementSeed, workingDoc.heightfield]);

  const cancelSettlementPreview = useCallback(() => {
    setSettlementPreview(null);
    setSettlementError(null);
  }, []);

  const commitSettlementPreview = useCallback(() => {
    if (!settlementPreview) return;
    const { nextDoc, nextMeta, summaryDe } = commitSettlementPreviewOutcome({
      workingDoc,
      settlementPreview,
      settlementPreviewBiome,
      settlementMeta,
      settlementBaseline,
      settlementKnownGeneratedIds,
      settlementBaselineSignatures,
    });
    pushHistory(docRef.current);
    settlementMetaRef.current = nextMeta;
    onSettlementMetaChange?.(nextMeta);
    onDocChange(nextDoc);
    setSettlementPreview(null);
    setSettlementError(null);
    setSettlementSummaryDe(summaryDe);
  }, [
    docRef,
    onDocChange,
    onSettlementMetaChange,
    pushHistory,
    settlementBaseline,
    settlementBaselineSignatures,
    settlementKnownGeneratedIds,
    settlementMeta,
    settlementMetaRef,
    settlementPreview,
    settlementPreviewBiome,
    workingDoc,
  ]);

  return {
    dungeonSeed,
    setDungeonSeed,
    dungeonRooms,
    setDungeonRooms,
    dungeonTheme,
    setDungeonTheme,
    dungeonPreview,
    dungeonPreviewRef,
    dungeonError,
    activeFloorLevel,
    activeFloorLevelRef,
    threeMountFailed,
    setThreeMountFailed,
    settlementProfile,
    setSettlementProfile,
    settlementSeed,
    setSettlementSeed,
    setSettlementBiome,
    effectiveSettlementBiome,
    settlementPreview,
    setSettlementPreview,
    settlementPreviewBiome,
    settlementPreviewRef,
    settlementError,
    setSettlementError,
    settlementSummaryDe,
    settlementSectionOpen,
    setSettlementSectionOpen,
    docFloors,
    activeFloorWorkingDoc,
    forgeDisplayDoc,
    forgePreviewActive,
    lodAwareDisplayDoc,
    runDungeonGenerate,
    cancelDungeonPreview,
    commitDungeonPreview,
    canAddNextFloor,
    handleSelectFloorLevel,
    handleAddNextFloor,
    runSettlementPreview,
    cancelSettlementPreview,
    commitSettlementPreview,
  };
}
