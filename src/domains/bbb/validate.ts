/**
 * Fail-closed deterministic validators for BBB-Engine contracts (#1569).
 * Location: src/domains/bbb/validate.ts
 * Pure domain module: zero React, Three.js, DOM, HTTP, or Host SDK imports.
 */

import { BBB_ASSET_SCHEMA_VERSION, type AssetBlueprintV1 } from './asset-blueprint';
import { BBB_BUILDING_SCHEMA_VERSION, type BuildingBlueprintV1 } from './building-blueprint';
import {
  BBB_CANONICAL_RIG_CONTRACT,
  BBB_GARMENT_SCHEMA_VERSION,
  type GarmentBlueprintV1,
} from './garment-blueprint';
import {
  BBB_GLTF_PIECE_CONTRACT_VERSION,
  BBB_GRID_CONTRACT_V1,
  type BbbGltfPieceExtrasV1,
} from './grid-and-sockets';

export type BbbValidationIssue = {
  readonly path: string;
  readonly code: string;
  readonly message: string;
};

export type BbbValidationResult<T> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly issues: readonly BbbValidationIssue[] };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function isPositiveFinite(value: unknown): value is number {
  return isFiniteNumber(value) && value > 0;
}

function isVec3(value: unknown): value is readonly [number, number, number] {
  return (
    Array.isArray(value) &&
    value.length === 3 &&
    isFiniteNumber(value[0]) &&
    isFiniteNumber(value[1]) &&
    isFiniteNumber(value[2])
  );
}

function push(issues: BbbValidationIssue[], path: string, code: string, message: string): void {
  issues.push({ path, code, message });
}

export function validateBbbGltfPieceExtrasV1(input: unknown): BbbValidationResult<BbbGltfPieceExtrasV1> {
  const issues: BbbValidationIssue[] = [];
  if (!isRecord(input)) {
    return { ok: false, issues: [{ path: '', code: 'NOT_OBJECT', message: 'Expected object' }] };
  }
  if (input.contractVersion !== BBB_GLTF_PIECE_CONTRACT_VERSION) {
    push(issues, 'contractVersion', 'BAD_VERSION', `Expected ${BBB_GLTF_PIECE_CONTRACT_VERSION}`);
  }
  if (!isNonEmptyString(input.pieceId)) push(issues, 'pieceId', 'REQUIRED', 'pieceId is required');
  if (!isNonEmptyString(input.kitId)) push(issues, 'kitId', 'REQUIRED', 'kitId is required');
  if (!isNonEmptyString(input.provenance)) push(issues, 'provenance', 'REQUIRED', 'provenance is required');
  if (!isVec3(input.nominalSizeM) || input.nominalSizeM.some((v) => v <= 0)) {
    push(issues, 'nominalSizeM', 'INVALID_VEC3', 'nominalSizeM must be 3 positive finite numbers');
  }
  if (!isVec3(input.footprintUnits) || input.footprintUnits.some((v) => v <= 0)) {
    push(issues, 'footprintUnits', 'INVALID_VEC3', 'footprintUnits must be 3 positive finite numbers');
  }

  const tol = input.snapToleranceMm;
  const maxTol = BBB_GRID_CONTRACT_V1.toleranceMm;
  if (!isPositiveFinite(tol) || tol > maxTol) {
    push(issues, 'snapToleranceMm', 'OUT_OF_RANGE', `snapToleranceMm must be in (0, ${maxTol}]`);
  }
  const err = input.measuredMaxErrorMm;
  if (!isFiniteNumber(err) || err < 0 || (isPositiveFinite(tol) && err > tol)) {
    push(issues, 'measuredMaxErrorMm', 'TOLERANCE_EXCEEDED', 'measuredMaxErrorMm must be in [0, snapToleranceMm]');
  }

  if (!Array.isArray(input.sockets)) {
    push(issues, 'sockets', 'INVALID_ARRAY', 'sockets must be an array');
  } else {
    const seenIds = new Set<string>();
    input.sockets.forEach((sock, i) => {
      const p = `sockets[${i}]`;
      if (!isRecord(sock)) {
        push(issues, p, 'NOT_OBJECT', 'socket must be an object');
        return;
      }
      if (!isNonEmptyString(sock.id)) {
        push(issues, `${p}.id`, 'REQUIRED', 'socket id is required');
      } else if (seenIds.has(sock.id)) {
        push(issues, `${p}.id`, 'DUPLICATE', `duplicate socket id ${sock.id}`);
      } else {
        seenIds.add(sock.id);
      }
      if (!isVec3(sock.position)) push(issues, `${p}.position`, 'INVALID_VEC3', 'invalid position');
      if (!isVec3(sock.normal)) push(issues, `${p}.normal`, 'INVALID_VEC3', 'invalid normal');
    });
  }

  if (!isRecord(input.lods)) {
    push(issues, 'lods', 'NOT_OBJECT', 'lods metrics object is required');
  } else {
    const { lod0Tris, lod1Tris, maxLod0Tris, maxLod1Tris } = input.lods;
    if (!isPositiveFinite(maxLod0Tris) || !isPositiveFinite(maxLod1Tris)) {
      push(issues, 'lods', 'INVALID_BUDGET', 'maxLod0Tris and maxLod1Tris must be positive');
    } else if (!isFiniteNumber(lod0Tris) || lod0Tris < 0 || !isFiniteNumber(lod1Tris) || lod1Tris < 0) {
      push(issues, 'lods', 'INVALID_TRIS', 'lod0Tris and lod1Tris must be non-negative');
    } else {
      if (lod0Tris > maxLod0Tris) push(issues, 'lods.lod0Tris', 'BUDGET_EXCEEDED', 'lod0Tris exceeds maxLod0Tris');
      if (lod1Tris > maxLod1Tris) push(issues, 'lods.lod1Tris', 'BUDGET_EXCEEDED', 'lod1Tris exceeds maxLod1Tris');
      if (lod1Tris > lod0Tris) push(issues, 'lods.lod1Tris', 'LOD_ORDER', 'lod1Tris must be <= lod0Tris');
    }
  }

  return issues.length === 0 ? { ok: true, value: input as BbbGltfPieceExtrasV1 } : { ok: false, issues };
}

export function validateBuildingBlueprintV1(input: unknown): BbbValidationResult<BuildingBlueprintV1> {
  const issues: BbbValidationIssue[] = [];
  if (!isRecord(input)) {
    return { ok: false, issues: [{ path: '', code: 'NOT_OBJECT', message: 'Expected object' }] };
  }
  if (input.schemaVersion !== BBB_BUILDING_SCHEMA_VERSION) {
    push(issues, 'schemaVersion', 'BAD_VERSION', `Expected ${BBB_BUILDING_SCHEMA_VERSION}`);
  }
  if (!isNonEmptyString(input.id)) push(issues, 'id', 'REQUIRED', 'id is required');
  if (!isNonEmptyString(input.name)) push(issues, 'name', 'REQUIRED', 'name is required');
  if (!isNonEmptyString(input.styleKitId)) push(issues, 'styleKitId', 'REQUIRED', 'styleKitId is required');

  let maxFootprintW = 0;
  let maxFootprintD = 0;
  if (!isRecord(input.grid)) {
    push(issues, 'grid', 'NOT_OBJECT', 'grid object is required');
  } else {
    for (const key of ['wallWidthM', 'storyHeightM', 'wallThicknessM', 'subGridSnapM', 'toleranceMm', 'maxCompileBudgetMs']) {
      if (!isPositiveFinite(input.grid[key])) {
        push(issues, `grid.${key}`, 'INVALID_NUMBER', `${key} must be positive`);
      }
    }
    if (isPositiveFinite(input.grid.wallWidthM) && isRecord(input.footprint)) {
      if (isPositiveFinite(input.footprint.widthCells)) maxFootprintW = input.footprint.widthCells * input.grid.wallWidthM;
      if (isPositiveFinite(input.footprint.depthCells)) maxFootprintD = input.footprint.depthCells * input.grid.wallWidthM;
    }
  }

  if (!isRecord(input.footprint) || !isPositiveFinite(input.footprint.widthCells) || !isPositiveFinite(input.footprint.depthCells)) {
    push(issues, 'footprint', 'INVALID_FOOTPRINT', 'widthCells and depthCells must be positive');
  }

  const allInstanceIds = new Set<string>();
  const pendingBindings: { path: string; ownerId: string; targetId: string }[] = [];
  if (!Array.isArray(input.stories) || input.stories.length === 0) {
    push(issues, 'stories', 'EMPTY', 'at least one story is required');
  } else {
    const levels = new Set<number>();
    const roomIds = new Set<string>();
    input.stories.forEach((story, sIdx) => {
      const sp = `stories[${sIdx}]`;
      if (!isRecord(story)) {
        push(issues, sp, 'NOT_OBJECT', 'story must be an object');
        return;
      }
      if (!isFiniteNumber(story.level)) {
        push(issues, `${sp}.level`, 'INVALID_NUMBER', 'story level must be finite');
      } else if (levels.has(story.level)) {
        push(issues, `${sp}.level`, 'DUPLICATE', `duplicate story level ${story.level}`);
      } else {
        levels.add(story.level);
      }
      if (!Array.isArray(story.rooms)) {
        push(issues, `${sp}.rooms`, 'INVALID_ARRAY', 'story rooms must be an array');
      } else {
        story.rooms.forEach((room, rIdx) => {
          const rp = `${sp}.rooms[${rIdx}]`;
          if (!isRecord(room)) {
            push(issues, rp, 'NOT_OBJECT', 'room entry must be an object');
            return;
          }
          if (!isNonEmptyString(room.id)) {
            push(issues, `${rp}.id`, 'REQUIRED', 'room id is required');
          } else if (roomIds.has(room.id)) {
            push(issues, `${rp}.id`, 'DUPLICATE', `duplicate room id ${room.id}`);
          } else {
            roomIds.add(room.id);
          }
          if (!isPositiveFinite(room.w) || !isPositiveFinite(room.d)) {
            push(issues, rp, 'INVALID_ROOM_SIZE', 'room w and d must be positive');
          } else if (
            !room.polygon &&
            maxFootprintW > 0 &&
            maxFootprintD > 0 &&
            isFiniteNumber(room.x) &&
            isFiniteNumber(room.z)
          ) {
            const eps = 1e-3;
            if (room.x < -eps || room.z < -eps || room.x + room.w > maxFootprintW + eps || room.z + room.d > maxFootprintD + eps) {
              push(issues, rp, 'ROOM_OUT_OF_BOUNDS', 'room rect exceeds building footprint');
            }
          }
        });
      }
      if (!Array.isArray(story.pieces)) {
        push(issues, `${sp}.pieces`, 'INVALID_ARRAY', 'story pieces must be an array');
      } else {
        collectPlacedPieces(story.pieces, `${sp}.pieces`, allInstanceIds, pendingBindings, issues);
      }
    });
  }

  if (input.roof !== undefined) {
    if (!isRecord(input.roof)) {
      push(issues, 'roof', 'NOT_OBJECT', 'roof must be an object');
    } else if (!Array.isArray(input.roof.pieces)) {
      push(issues, 'roof.pieces', 'INVALID_ARRAY', 'roof pieces must be an array');
    } else {
      collectPlacedPieces(input.roof.pieces, 'roof.pieces', allInstanceIds, pendingBindings, issues);
    }
  }

  for (const b of pendingBindings) {
    if (b.targetId === b.ownerId) {
      push(issues, b.path, 'SELF_BINDING', `piece ${b.ownerId} cannot bind to itself`);
    } else if (!allInstanceIds.has(b.targetId)) {
      push(issues, b.path, 'DANGLING_BINDING', `targetInstanceId ${b.targetId} not found`);
    }
  }

  if (!isRecord(input.navigation)) {
    push(issues, 'navigation', 'NOT_OBJECT', 'navigation object is required');
  } else if (input.navigation.walkable === true) {
    if (!Array.isArray(input.navigation.entryPoints) || input.navigation.entryPoints.length === 0) {
      push(issues, 'navigation.entryPoints', 'REQUIRED', 'walkable buildings need >= 1 entryPoint');
    }
  }

  return issues.length === 0 ? { ok: true, value: input as BuildingBlueprintV1 } : { ok: false, issues };
}

function collectPlacedPieces(
  pieces: readonly unknown[],
  basePath: string,
  allInstanceIds: Set<string>,
  pendingBindings: { path: string; ownerId: string; targetId: string }[],
  issues: BbbValidationIssue[],
): void {
  pieces.forEach((piece, idx) => {
    const pp = `${basePath}[${idx}]`;
    if (!isRecord(piece)) {
      push(issues, pp, 'NOT_OBJECT', 'placed piece must be an object');
      return;
    }
    const instId = piece.instanceId;
    if (!isNonEmptyString(instId)) {
      push(issues, `${pp}.instanceId`, 'REQUIRED', 'instanceId is required');
      return;
    }
    if (allInstanceIds.has(instId)) {
      push(issues, `${pp}.instanceId`, 'DUPLICATE', `duplicate instanceId ${instId}`);
    } else {
      allInstanceIds.add(instId);
    }
    if (!isNonEmptyString(piece.pieceId)) push(issues, `${pp}.pieceId`, 'REQUIRED', 'pieceId is required');
    if (!isVec3(piece.position)) push(issues, `${pp}.position`, 'INVALID_VEC3', 'invalid position');
    if (!isFiniteNumber(piece.rotationYDeg)) {
      push(issues, `${pp}.rotationYDeg`, 'INVALID_NUMBER', 'rotationYDeg must be a finite number');
    }
    if (piece.scale !== undefined) {
      if (!isVec3(piece.scale) || piece.scale.some((v) => v === 0)) {
        push(issues, `${pp}.scale`, 'INVALID_SCALE', 'scale must be 3 finite non-zero numbers');
      } else if (piece.scale[0] * piece.scale[1] * piece.scale[2] < 0) {
        push(issues, `${pp}.scale`, 'REFLECTED_SCALE', 'reflected scale (negative determinant) is not allowed');
      }
    }
    if (Array.isArray(piece.socketBindings)) {
      piece.socketBindings.forEach((binding, bIdx) => {
        if (isRecord(binding) && isNonEmptyString(binding.targetInstanceId)) {
          pendingBindings.push({
            path: `${pp}.socketBindings[${bIdx}].targetInstanceId`,
            ownerId: instId,
            targetId: binding.targetInstanceId,
          });
        }
      });
    }
  });
}

export function validateAssetBlueprintV1(input: unknown): BbbValidationResult<AssetBlueprintV1> {
  const issues: BbbValidationIssue[] = [];
  if (!isRecord(input)) {
    return { ok: false, issues: [{ path: '', code: 'NOT_OBJECT', message: 'Expected object' }] };
  }
  if (input.schemaVersion !== BBB_ASSET_SCHEMA_VERSION) {
    push(issues, 'schemaVersion', 'BAD_VERSION', `Expected ${BBB_ASSET_SCHEMA_VERSION}`);
  }
  if (!isNonEmptyString(input.id)) push(issues, 'id', 'REQUIRED', 'id is required');
  if (!isNonEmptyString(input.name)) push(issues, 'name', 'REQUIRED', 'name is required');
  if (!isVec3(input.boundsM) || input.boundsM.some((v) => v <= 0)) {
    push(issues, 'boundsM', 'INVALID_VEC3', 'boundsM must contain 3 positive finite numbers');
  }
  if (!isNonEmptyString(input.rootPartId)) push(issues, 'rootPartId', 'REQUIRED', 'rootPartId is required');

  const partMap = new Map<string, Record<string, unknown>>();
  if (!Array.isArray(input.parts) || input.parts.length === 0) {
    push(issues, 'parts', 'EMPTY', 'at least one part is required');
  } else {
    input.parts.forEach((part, idx) => {
      const pp = `parts[${idx}]`;
      if (!isRecord(part)) {
        push(issues, pp, 'NOT_OBJECT', 'part must be an object');
        return;
      }
      if (!isNonEmptyString(part.partInstanceId)) {
        push(issues, `${pp}.partInstanceId`, 'REQUIRED', 'partInstanceId is required');
        return;
      }
      if (partMap.has(part.partInstanceId)) {
        push(issues, `${pp}.partInstanceId`, 'DUPLICATE', `duplicate partInstanceId ${part.partInstanceId}`);
      } else {
        partMap.set(part.partInstanceId, part);
      }
      if (!isNonEmptyString(part.pieceId)) push(issues, `${pp}.pieceId`, 'REQUIRED', 'pieceId is required');
    });
  }

  if (isNonEmptyString(input.rootPartId)) {
    const root = partMap.get(input.rootPartId);
    if (!root) {
      push(issues, 'rootPartId', 'MISSING_ROOT', `rootPartId ${input.rootPartId} not found in parts`);
    } else if (root.attachTo !== undefined) {
      push(issues, 'rootPartId', 'ROOT_ATTACHED', 'root part must not specify attachTo');
    }
  }

  const parentOf = new Map<string, string>();
  for (const [id, part] of partMap.entries()) {
    if (!isRecord(part.attachTo)) continue;
    const parentId = part.attachTo.parentPartInstanceId;
    if (!isNonEmptyString(parentId) || !partMap.has(parentId)) {
      push(issues, `parts.${id}.attachTo`, 'DANGLING_PARENT', `parent ${String(parentId)} not found`);
    } else {
      parentOf.set(id, parentId);
    }
  }

  const visited = new Set<string>();
  const onStack = new Set<string>();
  for (const id of partMap.keys()) {
    let curr: string | undefined = id;
    const localSeen = new Set<string>();
    while (curr !== undefined) {
      if (localSeen.has(curr)) {
        push(issues, `parts.${curr}.attachTo`, 'CYCLE_DETECTED', `attachment cycle involving ${curr}`);
        break;
      }
      if (visited.has(curr) && !onStack.has(curr)) break;
      localSeen.add(curr);
      visited.add(curr);
      curr = parentOf.get(curr);
    }
  }

  return issues.length === 0 ? { ok: true, value: input as AssetBlueprintV1 } : { ok: false, issues };
}

export function validateGarmentBlueprintV1(input: unknown): BbbValidationResult<GarmentBlueprintV1> {
  const issues: BbbValidationIssue[] = [];
  if (!isRecord(input)) {
    return { ok: false, issues: [{ path: '', code: 'NOT_OBJECT', message: 'Expected object' }] };
  }
  if (input.schemaVersion !== BBB_GARMENT_SCHEMA_VERSION) {
    push(issues, 'schemaVersion', 'BAD_VERSION', `Expected ${BBB_GARMENT_SCHEMA_VERSION}`);
  }
  if (input.rigContract !== BBB_CANONICAL_RIG_CONTRACT) {
    push(issues, 'rigContract', 'BAD_RIG', `Expected ${BBB_CANONICAL_RIG_CONTRACT}`);
  }
  if (!Array.isArray(input.bodyVariants) || input.bodyVariants.length === 0) {
    push(issues, 'bodyVariants', 'EMPTY', 'at least one bodyVariant is required');
  }

  const zoneIds = new Set<string>();
  if (!Array.isArray(input.fabricZones) || input.fabricZones.length === 0) {
    push(issues, 'fabricZones', 'EMPTY', 'at least one fabricZone is required');
  } else {
    input.fabricZones.forEach((zone, zIdx) => {
      const zp = `fabricZones[${zIdx}]`;
      if (!isRecord(zone)) {
        push(issues, zp, 'NOT_OBJECT', 'fabricZone entry must be an object');
        return;
      }
      if (!isNonEmptyString(zone.zoneId)) {
        push(issues, `${zp}.zoneId`, 'REQUIRED', 'zoneId is required');
      } else {
        zoneIds.add(zone.zoneId);
      }
      if (
        !Array.isArray(zone.roughnessRange) ||
        zone.roughnessRange.length !== 2 ||
        !isFiniteNumber(zone.roughnessRange[0]) ||
        !isFiniteNumber(zone.roughnessRange[1]) ||
        zone.roughnessRange[0] < 0 ||
        zone.roughnessRange[1] > 1 ||
        zone.roughnessRange[0] > zone.roughnessRange[1]
      ) {
        push(issues, `${zp}.roughnessRange`, 'INVALID_RANGE', 'roughnessRange must satisfy 0 <= min <= max <= 1');
      }
    });
  }

  if (!Array.isArray(input.patternPieces) || input.patternPieces.length === 0) {
    push(issues, 'patternPieces', 'EMPTY', 'at least one patternPiece is required');
  } else {
    const seen = new Set<string>();
    input.patternPieces.forEach((piece, pIdx) => {
      const pp = `patternPieces[${pIdx}]`;
      if (!isRecord(piece)) {
        push(issues, pp, 'NOT_OBJECT', 'patternPiece entry must be an object');
        return;
      }
      if (!isNonEmptyString(piece.pieceInstanceId)) {
        push(issues, `${pp}.pieceInstanceId`, 'REQUIRED', 'pieceInstanceId is required');
      } else if (seen.has(piece.pieceInstanceId)) {
        push(issues, `${pp}.pieceInstanceId`, 'DUPLICATE', `duplicate pieceInstanceId ${piece.pieceInstanceId}`);
      } else {
        seen.add(piece.pieceInstanceId);
      }
      if (!isFiniteNumber(piece.clearanceMm) || piece.clearanceMm < 0) {
        push(issues, `${pp}.clearanceMm`, 'INVALID_NUMBER', 'clearanceMm must be >= 0');
      }
      if (!isNonEmptyString(piece.fabricZone) || !zoneIds.has(piece.fabricZone)) {
        push(issues, `${pp}.fabricZone`, 'UNKNOWN_ZONE', `fabricZone ${String(piece.fabricZone)} not declared`);
      }
    });
  }

  return issues.length === 0 ? { ok: true, value: input as GarmentBlueprintV1 } : { ok: false, issues };
}

export type AnyBbbBlueprintV1 = BuildingBlueprintV1 | AssetBlueprintV1 | GarmentBlueprintV1;

export function validateBbbBlueprint(input: unknown): BbbValidationResult<AnyBbbBlueprintV1> {
  if (!isRecord(input)) {
    return { ok: false, issues: [{ path: '', code: 'NOT_OBJECT', message: 'Expected blueprint object' }] };
  }
  switch (input.schemaVersion) {
    case BBB_BUILDING_SCHEMA_VERSION:
      return validateBuildingBlueprintV1(input);
    case BBB_ASSET_SCHEMA_VERSION:
      return validateAssetBlueprintV1(input);
    case BBB_GARMENT_SCHEMA_VERSION:
      return validateGarmentBlueprintV1(input);
    default:
      return {
        ok: false,
        issues: [{ path: 'schemaVersion', code: 'UNKNOWN_SCHEMA', message: `Unsupported schemaVersion: ${String(input.schemaVersion)}` }],
      };
  }
}
