/**
 * useAtlasThreeToolState — sculpt, biome, prefab, token, fog, and atmosphere
 * state extracted from AtlasThreeWorkstation.tsx.
 * Location: src/app/world/atlas/unified/useAtlasThreeToolState.ts
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ATLAS_ATMOSPHERE_BUDGETS,
  ATLAS_SCULPT_STRENGTH_PRESETS,
  ATLAS_TOKEN_DEFAULT_RADIUS,
  defaultAtlasAtmosphereState,
  normalizeAtlasAtmosphere,
  resolveAtlasAtmosphereBudgetTier,
  type AtlasAtmosphereState,
  type AtlasBiomeBrushId,
  type AtlasPrefabCategory,
  type AtlasTerrainBiomeId,
  type AtlasTerrainSculptMode,
  type AtlasTokenKind,
  type UnifiedCanvasDoc,
} from '../../../../domains/world/atlas';
import type { AtlasThreeLightingMode } from '../../../../infrastructure/world/atlas-three';
import type { AtlasSculptCursorBadgeState } from './AtlasThreeSculptCursorBadge';

export function useAtlasThreeToolState({
  doc,
  mapKey,
  graphicsPresetId,
  canEdit,
  isPlayerView,
  onCommitAtmosphere,
  onCommitDoc,
}: {
  readonly doc: UnifiedCanvasDoc;
  readonly mapKey: string;
  readonly graphicsPresetId: 'high' | 'balanced' | 'lite' | undefined;
  readonly canEdit: boolean;
  readonly isPlayerView: boolean;
  readonly onCommitAtmosphere?: (atmosphere: AtlasAtmosphereState) => void;
  readonly onCommitDoc: (doc: UnifiedCanvasDoc, recordHistory: boolean) => void;
}) {
  const [lightingMode, setLightingMode] = useState<AtlasThreeLightingMode>(
    doc.atmosphere?.timeOfDay ?? 'day',
  );
  useEffect(() => {
    setLightingMode(doc.atmosphere?.timeOfDay ?? 'day');
  }, [doc.atmosphere?.timeOfDay, mapKey]);
  const effectiveAtmosphere = useMemo<AtlasAtmosphereState>(
    () =>
      normalizeAtlasAtmosphere({
        ...(doc.atmosphere ?? defaultAtlasAtmosphereState()),
        timeOfDay: doc.atmosphere?.timeOfDay ?? lightingMode,
      }),
    [doc.atmosphere, lightingMode],
  );
  const latestAtmosphereRef = useRef<AtlasAtmosphereState>(effectiveAtmosphere);
  latestAtmosphereRef.current = effectiveAtmosphere;
  const atmosphereBudget = useMemo(
    () => ATLAS_ATMOSPHERE_BUDGETS[resolveAtlasAtmosphereBudgetTier(graphicsPresetId)],
    [graphicsPresetId],
  );
  const updateAtmosphere = useCallback(
    (patch: Partial<Omit<AtlasAtmosphereState, 'authority'>>) => {
      if (!canEdit || isPlayerView) return;
      const next = normalizeAtlasAtmosphere({
        ...latestAtmosphereRef.current,
        ...patch,
      });
      latestAtmosphereRef.current = next;
      setLightingMode(next.timeOfDay);
      if (onCommitAtmosphere) {
        onCommitAtmosphere(next);
      } else {
        onCommitDoc({ ...doc, atmosphere: next }, true);
      }
    },
    [canEdit, isPlayerView, doc, onCommitAtmosphere, onCommitDoc],
  );

  const [showGrid, setShowGrid] = useState(false);
  const [snapEnabled, setSnapEnabled] = useState(false);
  const snapEnabledRef = useRef(snapEnabled);
  snapEnabledRef.current = snapEnabled;
  const [hideRoofs, setHideRoofs] = useState(false);
  const [sculptMode, setSculptMode] = useState<AtlasTerrainSculptMode>('raise');
  const [sculptRadius, setSculptRadius] = useState(64);
  const [sculptStrength, setSculptStrength] = useState<number>(ATLAS_SCULPT_STRENGTH_PRESETS.normal);
  const [showContourLines, setShowContourLines] = useState(true);
  const [sculptCursorBadge, setSculptCursorBadge] = useState<AtlasSculptCursorBadgeState | null>(null);
  const [flattenPlateauRatio, setFlattenPlateauRatio] = useState(0.5);
  const [biomeMode, setBiomeMode] = useState<'mask' | 'stroke'>('mask');
  const [biomeMaskId, setBiomeMaskId] = useState<AtlasTerrainBiomeId>('wald');
  const [biomeMaskRadius, setBiomeMaskRadius] = useState(60);
  const [biomeMaskStrength, setBiomeMaskStrength] = useState(0.85);
  const [biomeId, setBiomeId] = useState<AtlasBiomeBrushId>('gras');
  const [biomeWidth, setBiomeWidth] = useState(26);
  const [conformRoadOnPaint, setConformRoadOnPaint] = useState(true);
  const [prefabSearch, setPrefabSearch] = useState('');
  const [prefabCategory, setPrefabCategory] = useState<AtlasPrefabCategory | 'all'>('all');
  const [selectedPrefabId, setSelectedPrefabId] = useState<string>('house-fachwerk');
  const [prefabVariantId, setPrefabVariantId] = useState<string>('rot-giebel');
  const [prefabSeed, setPrefabSeed] = useState<number>(4101);
  const [prefabAngleDeg, setPrefabAngleDeg] = useState<number>(0);
  const [stampSize, setStampSize] = useState(0.72);
  const [tokenLabel, setTokenLabel] = useState('Held');
  const [tokenKind, setTokenKind] = useState<AtlasTokenKind>('pc');
  const [tokenRadius, setTokenRadius] = useState<number>(ATLAS_TOKEN_DEFAULT_RADIUS);
  const [tokenRefId, setTokenRefId] = useState('');
  const [tokenSecret, setTokenSecret] = useState(false);
  const [fogRevealRadius, setFogRevealRadius] = useState(85);
  const [tokenLabelDraft, setTokenLabelDraft] = useState<string>('');
  const [featureQuery, setFeatureQuery] = useState('');

  return {
    effectiveAtmosphere,
    atmosphereBudget,
    updateAtmosphere,
    showGrid,
    setShowGrid,
    snapEnabled,
    setSnapEnabled,
    snapEnabledRef,
    hideRoofs,
    setHideRoofs,
    sculptMode,
    setSculptMode,
    sculptRadius,
    setSculptRadius,
    sculptStrength,
    setSculptStrength,
    showContourLines,
    setShowContourLines,
    sculptCursorBadge,
    setSculptCursorBadge,
    flattenPlateauRatio,
    setFlattenPlateauRatio,
    biomeMode,
    setBiomeMode,
    biomeMaskId,
    setBiomeMaskId,
    biomeMaskRadius,
    setBiomeMaskRadius,
    biomeMaskStrength,
    setBiomeMaskStrength,
    biomeId,
    setBiomeId,
    biomeWidth,
    setBiomeWidth,
    conformRoadOnPaint,
    setConformRoadOnPaint,
    prefabSearch,
    setPrefabSearch,
    prefabCategory,
    setPrefabCategory,
    selectedPrefabId,
    setSelectedPrefabId,
    prefabVariantId,
    setPrefabVariantId,
    prefabSeed,
    setPrefabSeed,
    prefabAngleDeg,
    setPrefabAngleDeg,
    stampSize,
    setStampSize,
    tokenLabel,
    setTokenLabel,
    tokenKind,
    setTokenKind,
    tokenRadius,
    setTokenRadius,
    tokenRefId,
    setTokenRefId,
    tokenSecret,
    setTokenSecret,
    fogRevealRadius,
    setFogRevealRadius,
    tokenLabelDraft,
    setTokenLabelDraft,
    featureQuery,
    setFeatureQuery,
  };
}
