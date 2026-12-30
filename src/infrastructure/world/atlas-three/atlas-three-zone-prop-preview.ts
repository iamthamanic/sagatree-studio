/**
 * atlas-three-zone-prop-preview — Thin Atlas adapter delegating all zone previews,
 * street-prop placement markers, and committed street-prop meshes exclusively to
 * the public Solavis Engine barrel (`../../solavis-engine`).
 * Location: src/infrastructure/world/atlas-three/atlas-three-zone-prop-preview.ts
 */
import type * as THREE from 'three';
import {
  isValidAtlasStreetPropKind,
  type AtlasGraphicsPresetId,
  type UnifiedCanvasDoc,
} from '../../../domains/world/atlas';
import {
  SolavisZonePropPreview,
  buildSolavisCommittedStreetPropsGroup,
  disposeSolavisCommittedStreetPropsGroup,
  type SolavisCommittedStreetPropInput,
  type SolavisZonePropPreviewSpec,
} from '../../solavis-engine';
import {
  buildBranchedTreeTrunk,
  buildFoliageCardCrown,
  createFoliageMaterial,
} from './atlas-three-nature-kit';

export type AtlasThreeZonePropPreviewSpec = SolavisZonePropPreviewSpec;

export { SolavisZonePropPreview as AtlasThreeZonePropPreview };

export function buildCommittedStreetPropsGroup(input: {
  readonly doc: UnifiedCanvasDoc;
  readonly sampleY: (wx: number, wz: number) => number;
  readonly presetId: AtlasGraphicsPresetId;
  readonly isNight?: boolean;
  readonly isPlayerView?: boolean;
  readonly activeFloorLevel?: number | null;
  readonly hideProps?: boolean;
}): THREE.Group | null {
  if (input.hideProps) return null;
  const activeFl = typeof input.activeFloorLevel === 'number' ? Math.round(input.activeFloorLevel) : null;
  const props: SolavisCommittedStreetPropInput[] = [];
  for (const obj of input.doc.objects) {
    if (!isValidAtlasStreetPropKind(obj.streetPropKind)) continue;
    if (input.isPlayerView && obj.secret === true) continue;
    if (activeFl !== null && (typeof obj.floorLevel === 'number' ? Math.round(obj.floorLevel) : 0) !== activeFl) {
      continue;
    }
    props.push({
      id: obj.id,
      kind: obj.streetPropKind,
      x: obj.x,
      z: obj.y,
      angleDeg: typeof obj.angle === 'number' && Number.isFinite(obj.angle) ? obj.angle : 0,
      size: typeof obj.size === 'number' && Number.isFinite(obj.size) ? obj.size : 2,
    });
  }
  if (props.length === 0) return null;

  return buildSolavisCommittedStreetPropsGroup({
    props,
    sampleY: input.sampleY,
    castShadows: input.presetId === 'high',
    isNight: input.isNight === true,
    createTreeAssets: () => ({
      trunkGeo: buildBranchedTreeTrunk('broadleaf'),
      crownGeo: buildFoliageCardCrown('broadleaf'),
      crownMat: createFoliageMaterial('broadleaf', 0xdde6c8),
    }),
    groupName: 'atlas3:committed-street-props',
  });
}

export function disposeCommittedStreetPropsGroup(group: THREE.Group | null): void {
  disposeSolavisCommittedStreetPropsGroup(group);
}
