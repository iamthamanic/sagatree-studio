/**
 * bbb-building-compiler — GPU-instanced Three.js compiler for BBB BuildingBlueprintV1 (#1569).
 * Location: src/infrastructure/solavis-engine/bbb-building-compiler.ts
 *
 * Domain-agnostic: zero React, `src/app/**`, `server/**`, or `src/domains/**` imports.
 * External callers must consume via `src/infrastructure/solavis-engine/index.ts`.
 */
import * as THREE from 'three';

export const SOLAVIS_BBB_COMPILE_BUDGET_MS = 30;

export type SolavisBbbVec3 = readonly [number, number, number];

export type SolavisBbbPlacedPieceLike = {
  readonly instanceId: string;
  readonly pieceId: string;
  readonly position: SolavisBbbVec3;
  readonly rotationYDeg: number;
  readonly scale?: SolavisBbbVec3;
  readonly zoneColors?: Readonly<Record<string, string>>;
};

export type SolavisBbbBuildingStoryLike = {
  readonly level: number;
  readonly label?: string;
  readonly heightM: number;
  readonly cutawayGroupId?: string;
  readonly pieces: readonly SolavisBbbPlacedPieceLike[];
};

export type SolavisBbbBuildingRoofLike = {
  readonly eaveHeightM: number;
  readonly peakHeightM: number;
  readonly pieces: readonly SolavisBbbPlacedPieceLike[];
};

export type SolavisBbbBuildingBlueprintLike = {
  readonly schemaVersion: 'BuildingBlueprintV1';
  readonly id: string;
  readonly name?: string;
  readonly styleKitId: string;
  readonly paletteOverrides?: Readonly<Record<string, string>>;
  readonly stories: readonly SolavisBbbBuildingStoryLike[];
  readonly roof?: SolavisBbbBuildingRoofLike;
};

export type SolavisBbbPieceSubmesh = {
  readonly geometry: THREE.BufferGeometry;
  readonly material: THREE.Material | readonly THREE.Material[];
  readonly localMatrix?: THREE.Matrix4;
};

export type SolavisBbbPieceAsset = {
  readonly pieceId: string;
  readonly submeshes: readonly SolavisBbbPieceSubmesh[];
};

export type SolavisBbbGroupingMode = 'by_story' | 'flat';

export type SolavisBbbCompileOptions = {
  readonly blueprint: SolavisBbbBuildingBlueprintLike;
  readonly pieceLibrary: ReadonlyMap<string, SolavisBbbPieceAsset> | Readonly<Record<string, SolavisBbbPieceAsset>>;
  readonly groupingMode?: SolavisBbbGroupingMode;
  readonly allowMissingPieces?: boolean;
  readonly castShadow?: boolean;
  readonly receiveShadow?: boolean;
  readonly defaultTintZone?: string;
  readonly clock?: () => number;
};

export type SolavisBbbCompileStats = {
  readonly compileTimeMs: number;
  readonly budgetMs: number;
  readonly withinBudget: boolean;
  readonly totalPlacedPieces: number;
  readonly skippedMissingPieces: number;
  readonly uniquePieceIds: number;
  readonly drawCalls: number;
  readonly storyCount: number;
  readonly groupingMode: SolavisBbbGroupingMode;
};

export type SolavisBbbCompiledBuilding = {
  readonly blueprintId: string;
  readonly group: THREE.Group;
  readonly storyGroups: ReadonlyMap<number, THREE.Group>;
  readonly roofGroup: THREE.Group | null;
  readonly instancedMeshes: readonly THREE.InstancedMesh[];
  readonly missingPieceIds: readonly string[];
  readonly stats: SolavisBbbCompileStats;
  readonly setVisibleMaxStory: (maxLevel: number | null, showRoof?: boolean) => void;
  readonly dispose: () => void;
};

type BatchEntry = {
  readonly pieceId: string;
  readonly layerKey: string;
  readonly storyLevel: number | null;
  readonly isRoof: boolean;
  readonly pieces: SolavisBbbPlacedPieceLike[];
};

const DEG_TO_RAD = Math.PI / 180;
const scratchPos = new THREE.Vector3();
const scratchScale = new THREE.Vector3();
const scratchQuat = new THREE.Quaternion();
const scratchEuler = new THREE.Euler(0, 0, 0, 'YXZ');
const scratchWorld = new THREE.Matrix4();
const scratchFinal = new THREE.Matrix4();
const scratchColor = new THREE.Color();

function defaultNowMs(): number {
  return typeof performance !== 'undefined' && typeof performance.now === 'function'
    ? performance.now()
    : Date.now();
}

function lookupPieceAsset(
  library: SolavisBbbCompileOptions['pieceLibrary'],
  pieceId: string,
): SolavisBbbPieceAsset | undefined {
  if (library instanceof Map) return library.get(pieceId);
  return Object.prototype.hasOwnProperty.call(library, pieceId)
    ? (library as Readonly<Record<string, SolavisBbbPieceAsset>>)[pieceId]
    : undefined;
}

function assertFiniteVec3(vec: SolavisBbbVec3, label: string, rejectZero: boolean): void {
  if (
    !Array.isArray(vec) ||
    vec.length !== 3 ||
    !Number.isFinite(vec[0]) ||
    !Number.isFinite(vec[1]) ||
    !Number.isFinite(vec[2])
  ) {
    throw new Error(`[solavis-bbb] Invalid ${label}: expected 3 finite numbers`);
  }
  if (rejectZero && (vec[0] === 0 || vec[1] === 0 || vec[2] === 0)) {
    throw new Error(`[solavis-bbb] Invalid ${label}: scale components must be non-zero`);
  }
  if (rejectZero && vec[0] * vec[1] * vec[2] < 0) {
    throw new Error(`[solavis-bbb] Invalid ${label}: reflected scale (negative determinant) inverts single-sided winding`);
  }
}

function resolveTintHex(
  piece: SolavisBbbPlacedPieceLike,
  paletteOverrides: Readonly<Record<string, string>> | undefined,
  defaultTintZone: string | undefined,
): string | null {
  if (defaultTintZone) {
    const direct = piece.zoneColors?.[defaultTintZone];
    if (typeof direct === 'string' && direct.length > 0) return direct;
  }
  if (piece.zoneColors) {
    for (const value of Object.values(piece.zoneColors)) {
      if (typeof value === 'string' && value.length > 0) return value;
    }
  }
  if (defaultTintZone && paletteOverrides?.[defaultTintZone]) {
    return paletteOverrides[defaultTintZone];
  }
  return null;
}

/** Extract normalized submeshes and local transforms from a loaded GLTF root object. */
export function extractSolavisBbbPieceAsset(
  pieceId: string,
  rootObject: THREE.Object3D,
): SolavisBbbPieceAsset {
  if (!pieceId || pieceId.trim().length === 0) {
    throw new Error('[solavis-bbb] pieceId is required');
  }
  rootObject.updateMatrixWorld(true);
  const invRoot = new THREE.Matrix4().copy(rootObject.matrixWorld).invert();
  const submeshes: SolavisBbbPieceSubmesh[] = [];
  rootObject.traverse((child) => {
    if (!(child instanceof THREE.Mesh)) return;
    if (!child.geometry || !child.material) return;
    if (Array.isArray(child.material) && child.material.length === 0) return;
    const mat: THREE.Material | readonly THREE.Material[] = Array.isArray(child.material)
      ? [...child.material]
      : child.material;
    const localMatrix = new THREE.Matrix4().multiplyMatrices(invRoot, child.matrixWorld);
    submeshes.push({ geometry: child.geometry, material: mat, localMatrix });
  });
  if (submeshes.length === 0) {
    throw new Error(`[solavis-bbb] Piece asset "${pieceId}" contains no renderable meshes`);
  }
  return { pieceId, submeshes };
}

/** Compile a BuildingBlueprintV1 into GPU-instanced Three.js groups within the 30 ms budget. */
export function compileSolavisBbbBuilding(
  options: SolavisBbbCompileOptions,
): SolavisBbbCompiledBuilding {
  const {
    blueprint,
    pieceLibrary,
    groupingMode = 'by_story',
    allowMissingPieces = false,
    castShadow = true,
    receiveShadow = true,
    defaultTintZone,
    clock = defaultNowMs,
  } = options;

  if (!blueprint || blueprint.schemaVersion !== 'BuildingBlueprintV1') {
    throw new Error(`[solavis-bbb] Unsupported schemaVersion: ${String(blueprint?.schemaVersion)}`);
  }

  const startMs = clock();
  const group = new THREE.Group();
  group.name = `solavis:bbb:${blueprint.id}`;
  group.userData.bbb = { blueprintId: blueprint.id, styleKitId: blueprint.styleKitId, groupingMode };

  const storyGroups = new Map<number, THREE.Group>();
  let roofGroup: THREE.Group | null = null;
  const batches = new Map<string, BatchEntry>();
  const missingSet = new Set<string>();
  const uniquePieceSet = new Set<string>();
  let totalPlacedPieces = 0;
  let skippedMissingPieces = 0;

  const enqueue = (pieces: readonly SolavisBbbPlacedPieceLike[], storyLevel: number | null, isRoof: boolean): void => {
    for (const piece of pieces) {
      assertFiniteVec3(piece.position, `${piece.instanceId}.position`, false);
      if (!Number.isFinite(piece.rotationYDeg)) {
        throw new Error(`[solavis-bbb] Invalid ${piece.instanceId}.rotationYDeg: expected finite number`);
      }
      if (piece.scale !== undefined) {
        assertFiniteVec3(piece.scale, `${piece.instanceId}.scale`, true);
      }

      const asset = lookupPieceAsset(pieceLibrary, piece.pieceId);
      if (!asset) {
        if (!allowMissingPieces) {
          throw new Error(`[solavis-bbb] Missing kit piece "${piece.pieceId}" for instance "${piece.instanceId}"`);
        }
        missingSet.add(piece.pieceId);
        skippedMissingPieces += 1;
        continue;
      }

      uniquePieceSet.add(piece.pieceId);
      totalPlacedPieces += 1;
      const layerKey = groupingMode === 'flat' ? 'flat' : isRoof ? 'roof' : `story:${String(storyLevel)}`;
      const batchKey = `${layerKey}\0${piece.pieceId}`;
      let batch = batches.get(batchKey);
      if (!batch) {
        batch = { pieceId: piece.pieceId, layerKey, storyLevel, isRoof, pieces: [] };
        batches.set(batchKey, batch);
      }
      batch.pieces.push(piece);
    }
  };

  for (const story of blueprint.stories) {
    if (groupingMode === 'by_story') {
      const sg = new THREE.Group();
      sg.name = `solavis:bbb:${blueprint.id}:${story.cutawayGroupId ?? `story-${story.level}`}`;
      sg.userData.bbbStoryLevel = story.level;
      storyGroups.set(story.level, sg);
      group.add(sg);
    }
    enqueue(story.pieces, story.level, false);
  }

  if (blueprint.roof && blueprint.roof.pieces.length > 0) {
    if (groupingMode === 'by_story') {
      roofGroup = new THREE.Group();
      roofGroup.name = `solavis:bbb:${blueprint.id}:roof`;
      roofGroup.userData.bbbIsRoof = true;
      group.add(roofGroup);
    }
    enqueue(blueprint.roof.pieces, null, true);
  }

  const instancedMeshes: THREE.InstancedMesh[] = [];
  for (const batch of batches.values()) {
    const asset = lookupPieceAsset(pieceLibrary, batch.pieceId);
    if (!asset || batch.pieces.length === 0) continue;

    const targetGroup =
      groupingMode === 'flat'
        ? group
        : batch.isRoof
          ? roofGroup ?? group
          : (batch.storyLevel !== null ? storyGroups.get(batch.storyLevel) : undefined) ?? group;

    const count = batch.pieces.length;
    const anyTint = batch.pieces.some(
      (p) => resolveTintHex(p, blueprint.paletteOverrides, defaultTintZone) !== null,
    );

    for (let sIdx = 0; sIdx < asset.submeshes.length; sIdx += 1) {
      const sub = asset.submeshes[sIdx];
      const matArg: THREE.Material | THREE.Material[] = Array.isArray(sub.material)
        ? Array.from(sub.material)
        : (sub.material as THREE.Material);
      const mesh = new THREE.InstancedMesh(sub.geometry, matArg, count);
      mesh.name = `solavis:bbb:${batch.layerKey}:${batch.pieceId}:${sIdx}`;
      mesh.castShadow = castShadow;
      mesh.receiveShadow = receiveShadow;
      mesh.userData.bbb = {
        blueprintId: blueprint.id,
        pieceId: batch.pieceId,
        layerKey: batch.layerKey,
        storyLevel: batch.storyLevel,
        isRoof: batch.isRoof,
        instanceIds: batch.pieces.map((p) => p.instanceId),
      };

      for (let i = 0; i < count; i += 1) {
        const piece = batch.pieces[i];
        scratchPos.set(piece.position[0], piece.position[1], piece.position[2]);
        scratchEuler.set(0, piece.rotationYDeg * DEG_TO_RAD, 0);
        scratchQuat.setFromEuler(scratchEuler);
        if (piece.scale) {
          scratchScale.set(piece.scale[0], piece.scale[1], piece.scale[2]);
        } else {
          scratchScale.set(1, 1, 1);
        }
        scratchWorld.compose(scratchPos, scratchQuat, scratchScale);
        if (sub.localMatrix) {
          scratchFinal.multiplyMatrices(scratchWorld, sub.localMatrix);
          if (scratchFinal.determinant() < 0) {
            throw new Error(`[solavis-bbb] Invalid ${piece.instanceId}: reflected instance matrix inverts winding`);
          }
          mesh.setMatrixAt(i, scratchFinal);
        } else {
          mesh.setMatrixAt(i, scratchWorld);
        }
        if (anyTint) {
          const hex = resolveTintHex(piece, blueprint.paletteOverrides, defaultTintZone);
          scratchColor.set(hex ?? '#ffffff');
          mesh.setColorAt(i, scratchColor);
        }
      }

      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      mesh.computeBoundingBox();
      mesh.computeBoundingSphere();
      targetGroup.add(mesh);
      instancedMeshes.push(mesh);
    }
  }

  let disposed = false;
  const setVisibleMaxStory = (maxLevel: number | null, showRoof?: boolean): void => {
    if (groupingMode !== 'by_story') return;
    for (const [level, sg] of storyGroups.entries()) {
      sg.visible = maxLevel === null || level <= maxLevel;
    }
    if (roofGroup) {
      roofGroup.visible = showRoof ?? maxLevel === null;
    }
  };

  const dispose = (): void => {
    if (disposed) return;
    disposed = true;
    for (const mesh of instancedMeshes) {
      mesh.removeFromParent();
      mesh.dispose();
    }
    for (const sg of storyGroups.values()) {
      sg.removeFromParent();
    }
    roofGroup?.removeFromParent();
    group.clear();
  };

  const countDrawCalls = (meshes: readonly THREE.InstancedMesh[]): number => {
    let calls = 0;
    for (const mesh of meshes) {
      if (Array.isArray(mesh.material)) {
        const groups = mesh.geometry.groups;
        if (groups.length > 0) {
          for (const g of groups) {
            const idx = g.materialIndex ?? 0;
            if (g.count > 0 && idx >= 0 && idx < mesh.material.length && mesh.material[idx]?.visible !== false) {
              calls += 1;
            }
          }
          continue;
        }
      }
      calls += 1;
    }
    return calls;
  };

  const compileTimeMs = Math.max(0, clock() - startMs);
  const stats: SolavisBbbCompileStats = {
    compileTimeMs,
    budgetMs: SOLAVIS_BBB_COMPILE_BUDGET_MS,
    withinBudget: compileTimeMs <= SOLAVIS_BBB_COMPILE_BUDGET_MS,
    totalPlacedPieces,
    skippedMissingPieces,
    uniquePieceIds: uniquePieceSet.size,
    drawCalls: countDrawCalls(instancedMeshes),
    storyCount: blueprint.stories.length,
    groupingMode,
  };

  return {
    blueprintId: blueprint.id,
    group,
    storyGroups,
    roofGroup,
    instancedMeshes,
    missingPieceIds: [...missingSet],
    stats,
    setVisibleMaxStory,
    dispose,
  };
}

/** Idempotent disposal helper for compiled BBB buildings. */
export function disposeSolavisBbbBuilding(compiled: SolavisBbbCompiledBuilding): void {
  compiled.dispose();
}
