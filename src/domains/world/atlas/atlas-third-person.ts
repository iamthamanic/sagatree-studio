/**
 * atlas-third-person — Pure domain math for Third-Person walk mode (`Spaziergang`):
 * spawn resolution, camera-relative WASD + Shift sprint, bridge deck & terrain height,
 * soft circle-vs-OBB wall sliding, and deep-water blocking.
 * Location: src/domains/world/atlas/atlas-third-person.ts
 *
 * Pure domain module: zero React, Three.js, DOM, or HTTP imports.
 */

import type { OrientedBox2D } from '../city-blueprint/city-world-obb-layout.ts';

export type ThirdPersonBridgeDeck = {
  readonly wx: number;
  readonly wz: number;
  readonly rotRad: number;
  readonly halfLen: number;
  readonly halfWidth: number;
  readonly deckY: number;
};

export type ThirdPersonWalkState = {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly yawRad: number;
  readonly speed: number;
  readonly cameraYawRad: number;
  readonly cameraPitchRad: number;
  readonly cameraDist: number;
  readonly animPhase: number;
  readonly moving: boolean;
  readonly sprinting: boolean;
  readonly onBridge: boolean;
};

export type ThirdPersonWalkInput = {
  readonly forward: number;
  readonly right: number;
  readonly sprint: boolean;
};

export const THIRD_PERSON_ACTOR_RADIUS = 0.22;
export const THIRD_PERSON_WALK_SPEED = 6.0;
export const THIRD_PERSON_SPRINT_SPEED = 10.5;
export const THIRD_PERSON_MAX_WATER_DEPTH = 0.52;
export const THIRD_PERSON_DEFAULT_DIST = 3.4;
export const THIRD_PERSON_MIN_DIST = 1.6;
export const THIRD_PERSON_MAX_DIST = 12.0;
export const THIRD_PERSON_DEFAULT_PITCH = 0.34;

export function sampleBridgeDeckY(
  wx: number,
  wz: number,
  decks: readonly ThirdPersonBridgeDeck[],
): number | null {
  for (const d of decks) {
    const dx = wx - d.wx;
    const dz = wz - d.wz;
    const c = Math.cos(d.rotRad);
    const s = Math.sin(d.rotRad);
    const along = Math.abs(dx * c - dz * s);
    const across = Math.abs(dx * s + dz * c);
    if (along <= d.halfLen * 1.05 && across <= d.halfWidth * 1.1) {
      return d.deckY;
    }
  }
  return null;
}

export function resolveWalkSurfaceHeight(
  wx: number,
  wz: number,
  sampleGroundY: (x: number, z: number) => number,
  decks: readonly ThirdPersonBridgeDeck[],
): { readonly y: number; readonly onBridge: boolean } {
  const bridgeY = sampleBridgeDeckY(wx, wz, decks);
  const rawG = sampleGroundY(wx, wz);
  const groundY = Number.isFinite(rawG) ? rawG : 0;
  if (bridgeY !== null && bridgeY >= groundY - 0.15) {
    return { y: bridgeY, onBridge: true };
  }
  return { y: groundY, onBridge: false };
}

/** Resolves circle-vs-OBB push-out in 2D XZ space for smooth sliding along building facades. */
function pushCircleOutOfObb(
  cx: number,
  cz: number,
  radius: number,
  obb: OrientedBox2D,
): { readonly x: number; readonly z: number; readonly hit: boolean } {
  const c = Math.cos(obb.rotRad);
  const s = Math.sin(obb.rotRad);
  const dx = cx - obb.wx;
  const dz = cz - obb.wz;
  // World -> OBB local (inverse of Three.js Y rotation)
  const lx = dx * c - dz * s;
  const lz = dx * s + dz * c;
  const clampedX = Math.max(-obb.halfW, Math.min(obb.halfW, lx));
  const clampedZ = Math.max(-obb.halfD, Math.min(obb.halfD, lz));
  const diffX = lx - clampedX;
  const diffZ = lz - clampedZ;
  const distSq = diffX * diffX + diffZ * diffZ;
  if (distSq >= radius * radius) {
    return { x: cx, z: cz, hit: false };
  }
  let pushLx = 0;
  let pushLz = 0;
  if (distSq > 1e-8) {
    const dist = Math.sqrt(distSq);
    const pen = radius - dist;
    pushLx = (diffX / dist) * pen;
    pushLz = (diffZ / dist) * pen;
  } else {
    // Circle center is inside OBB — push out along shallowest axis
    const penX = obb.halfW - Math.abs(lx) + radius;
    const penZ = obb.halfD - Math.abs(lz) + radius;
    if (penX < penZ) pushLx = lx >= 0 ? penX : -penX;
    else pushLz = lz >= 0 ? penZ : -penZ;
  }
  // OBB local -> World
  return {
    x: cx + pushLx * c + pushLz * s,
    z: cz - pushLx * s + pushLz * c,
    hit: true,
  };
}

function isBlockedPosition(
  wx: number,
  wz: number,
  radius: number,
  sampleGroundY: (x: number, z: number) => number,
  waterLevel: number,
  decks: readonly ThirdPersonBridgeDeck[],
  obbs: readonly OrientedBox2D[],
): boolean {
  const surf = resolveWalkSurfaceHeight(wx, wz, sampleGroundY, decks);
  if (!surf.onBridge && surf.y < waterLevel - THIRD_PERSON_MAX_WATER_DEPTH) {
    return true;
  }
  for (const obb of obbs) {
    if (pushCircleOutOfObb(wx, wz, radius, obb).hit) return true;
  }
  return false;
}

/**
 * Finds the nearest dry, collision-free spawn spot near the camera focus point
 * (so starting `Spaziergang` never drops the hero inside a house wall or deep river).
 */
export function findNearestDryWalkSpawn(args: {
  readonly worldX: number;
  readonly worldZ: number;
  readonly sampleGroundY: (x: number, z: number) => number;
  readonly waterLevel: number;
  readonly obstacleObbs: readonly OrientedBox2D[];
  readonly bridgeDecks: readonly ThirdPersonBridgeDeck[];
  readonly radius?: number;
}): { readonly x: number; readonly y: number; readonly z: number; readonly onBridge: boolean } {
  const radius = args.radius ?? THIRD_PERSON_ACTOR_RADIUS;
  const { worldX, worldZ, sampleGroundY, waterLevel, obstacleObbs, bridgeDecks } = args;

  if (!isBlockedPosition(worldX, worldZ, radius, sampleGroundY, waterLevel, bridgeDecks, obstacleObbs)) {
    const surf = resolveWalkSurfaceHeight(worldX, worldZ, sampleGroundY, bridgeDecks);
    return { x: worldX, y: surf.y, z: worldZ, onBridge: surf.onBridge };
  }

  for (let r = 1.0; r <= 32.0; r += 1.2) {
    const steps = Math.max(8, Math.round(r * 6));
    for (let i = 0; i < steps; i += 1) {
      const ang = (i / steps) * Math.PI * 2;
      const cx = worldX + Math.cos(ang) * r;
      const cz = worldZ + Math.sin(ang) * r;
      if (!isBlockedPosition(cx, cz, radius, sampleGroundY, waterLevel, bridgeDecks, obstacleObbs)) {
        const surf = resolveWalkSurfaceHeight(cx, cz, sampleGroundY, bridgeDecks);
        return { x: cx, y: surf.y, z: cz, onBridge: surf.onBridge };
      }
    }
  }

  const fallback = resolveWalkSurfaceHeight(worldX, worldZ, sampleGroundY, bridgeDecks);
  return { x: worldX, y: Math.max(waterLevel, fallback.y), z: worldZ, onBridge: fallback.onBridge };
}

function lerpAngle(a: number, b: number, t: number): number {
  let diff = ((b - a + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return a + diff * t;
}

/**
 * Advances Third-Person walk state by `dtSec` with camera-relative movement,
 * smooth sliding against building OBBs, bridge deck height following, and deep-water blocking.
 */
export function stepThirdPersonWalk(args: {
  readonly state: ThirdPersonWalkState;
  readonly input: ThirdPersonWalkInput;
  readonly dtSec: number;
  readonly sampleGroundY: (x: number, z: number) => number;
  readonly waterLevel: number;
  readonly obstacleObbs: readonly OrientedBox2D[];
  readonly bridgeDecks: readonly ThirdPersonBridgeDeck[];
  readonly radius?: number;
}): ThirdPersonWalkState {
  const { state, input, sampleGroundY, waterLevel, obstacleObbs, bridgeDecks } = args;
  const radius = args.radius ?? THIRD_PERSON_ACTOR_RADIUS;
  const dt = Math.max(0, Math.min(0.1, args.dtSec));

  const mag = Math.hypot(input.forward, input.right);
  const moving = mag > 0.01;
  const maxSpeed = input.sprint ? THIRD_PERSON_SPRINT_SPEED : THIRD_PERSON_WALK_SPEED;

  let nextX = state.x;
  let nextZ = state.z;
  let nextYaw = state.yawRad;
  let speed = 0;

  if (moving && dt > 0) {
    const nf = input.forward / Math.max(1, mag);
    const nr = input.right / Math.max(1, mag);
    // Camera looks toward (-sin(cameraYaw), -cos(cameraYaw)); right is (cos, -sin).
    const fwdX = -Math.sin(state.cameraYawRad);
    const fwdZ = -Math.cos(state.cameraYawRad);
    const rightX = Math.cos(state.cameraYawRad);
    const rightZ = -Math.sin(state.cameraYawRad);
    const moveX = fwdX * nf + rightX * nr;
    const moveZ = fwdZ * nf + rightZ * nr;
    const moveLen = Math.hypot(moveX, moveZ) || 1;
    const vx = (moveX / moveLen) * maxSpeed;
    const vz = (moveZ / moveLen) * maxSpeed;

    // Substep when sprint step exceeds half-radius so thin obstacles cannot be tunneled.
    const substeps = Math.max(1, Math.min(8, Math.ceil((maxSpeed * dt) / (radius * 0.5))));
    const subDt = dt / substeps;
    for (let st = 0; st < substeps; st += 1) {
      let candX = nextX + vx * subDt;
      let candZ = nextZ + vz * subDt;

      // Two relaxation passes keep corner sliding rock-solid against packed townhouses.
      for (let pass = 0; pass < 2; pass += 1) {
        for (const obb of obstacleObbs) {
          const res = pushCircleOutOfObb(candX, candZ, radius, obb);
          if (res.hit) {
            candX = res.x;
            candZ = res.z;
          }
        }
      }

      const candSurf = resolveWalkSurfaceHeight(candX, candZ, sampleGroundY, bridgeDecks);
      if (!candSurf.onBridge && candSurf.y < waterLevel - THIRD_PERSON_MAX_WATER_DEPTH) {
        // Re-check OBBs on single-axis shoreline slides so players never slide into walls.
        if (!isBlockedPosition(candX, nextZ, radius, sampleGroundY, waterLevel, bridgeDecks, obstacleObbs)) {
          nextX = candX;
        } else if (!isBlockedPosition(nextX, candZ, radius, sampleGroundY, waterLevel, bridgeDecks, obstacleObbs)) {
          nextZ = candZ;
        }
      } else {
        nextX = candX;
        nextZ = candZ;
      }
    }

    const actualDist = Math.hypot(nextX - state.x, nextZ - state.z);
    speed = actualDist / dt;
    const targetYaw = Math.atan2(moveX, moveZ);
    nextYaw = lerpAngle(state.yawRad, targetYaw, Math.min(1, dt * 12));
  }

  const surf = resolveWalkSurfaceHeight(nextX, nextZ, sampleGroundY, bridgeDecks);
  const animRate = speed > 0.2 ? (input.sprint ? 11.5 : 7.8) * Math.min(1.25, speed / THIRD_PERSON_WALK_SPEED) : 1.6;
  const animPhase = (state.animPhase + dt * animRate) % (Math.PI * 2);

  return {
    ...state,
    x: nextX,
    y: surf.y,
    z: nextZ,
    yawRad: nextYaw,
    speed,
    animPhase,
    moving: speed > 0.25,
    sprinting: input.sprint && speed > THIRD_PERSON_WALK_SPEED * 0.9,
    onBridge: surf.onBridge,
  };
}
