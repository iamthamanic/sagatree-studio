/**
 * atlas-three-road-spline-preview — Thin Atlas adapter delegating all spline-road
 * preview meshes, ribbons, handles, verges, instanced alley trees, and water bridges
 * exclusively to the public Solavis Engine barrel (`../../solavis-engine`).
 * Location: src/infrastructure/world/atlas-three/atlas-three-road-spline-preview.ts
 */
import type * as THREE from 'three';
import type {
  AtlasGraphicsPresetId,
  UnifiedCanvasDoc,
} from '../../../domains/world/atlas';
import {
  SolavisRoadSplinePreview,
  buildSolavisCommittedSplineRoadsGroup,
  disposeSolavisCommittedSplineRoadsGroup,
  type SolavisCommittedSplineRoadInput,
  type SolavisRoadSplinePreviewSpec,
} from '../../solavis-engine';
import {
  buildBranchedTreeTrunk,
  buildFoliageCardCrown,
  createFoliageMaterial,
} from './atlas-three-nature-kit';

export type AtlasThreeRoadSplinePreviewSpec = SolavisRoadSplinePreviewSpec;

export { SolavisRoadSplinePreview as AtlasThreeRoadSplinePreview };

/**
 * Renders committed spline-road decks, verges (cobble/green/alley_trees), and delegates
 * all detected water-crossing bridges strictly to Solavis (`buildSolavisCommittedSplineRoadsGroup`).
 */
export function buildCommittedSplineRoadExtrasGroup(input: {
  readonly doc: UnifiedCanvasDoc;
  readonly sampleY: (wx: number, wz: number) => number;
  readonly presetId: AtlasGraphicsPresetId;
  readonly waterLevel: number;
  readonly cobbleTexture?: THREE.Texture | null;
  readonly activeFloorLevel?: number | null;
  readonly hideRoads?: boolean;
}): THREE.Group | null {
  if (input.hideRoads) return null;
  const activeFl = typeof input.activeFloorLevel === 'number' ? Math.round(input.activeFloorLevel) : null;
  const roads: SolavisCommittedSplineRoadInput[] = [];
  for (const s of input.doc.strokes) {
    if (!s.roadMeta || s.points.length < 2) continue;
    if (activeFl !== null && (typeof s.floorLevel === 'number' ? Math.round(s.floorLevel) : 0) !== activeFl) {
      continue;
    }
    roads.push({
      id: s.id,
      points: s.points,
      widthWu: s.width,
      verge: s.roadMeta.verge,
      bridgeSpans: s.roadMeta.bridgeSpans,
    });
  }
  if (roads.length === 0) return null;

  return buildSolavisCommittedSplineRoadsGroup({
    roads,
    sampleY: input.sampleY,
    waterLevel: input.waterLevel,
    castShadows: input.presetId === 'high',
    enableAlleyTrees: input.presetId !== 'lite',
    createAlleyTreeAssets: () => ({
      trunkGeo: buildBranchedTreeTrunk('broadleaf'),
      crownGeo: buildFoliageCardCrown('broadleaf'),
      crownMat: createFoliageMaterial('broadleaf', 0xdde6c8),
    }),
    cobbleTexture: input.cobbleTexture ?? null,
    groupName: 'atlas3:committed-spline-road-extras',
  });
}

export function disposeCommittedSplineRoadExtrasGroup(group: THREE.Group | null): void {
  disposeSolavisCommittedSplineRoadsGroup(group);
}
