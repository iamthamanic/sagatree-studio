/**
 * atlas-three-play-objects — Deterministic Three.js meshes for interactive doors, tokens & Fog-of-War (#1316).
 * Location: src/infrastructure/world/atlas-three/atlas-three-play-objects.ts
 *
 * Infrastructure only — no React, no Host SDKs.
 * Disposes every temporary THREE.BufferGeometry built during scene emission.
 */
import * as THREE from 'three';
import type {
  AtlasDoorState,
  AtlasFogOfWarState,
  AtlasGraphicsPresetId,
  AtlasTokenKind,
  UnifiedCanvasToken,
} from '../../../domains/world/atlas';
import type { AtlasThreeAoDisc, AtlasThreeGeoBuilder, AtlasThreeSurfaceKey } from './atlas-three-scene';

const PLAY_UNIT_BOX = new THREE.BoxGeometry(1, 1, 1);

function composePlayMatrix(
  cx: number,
  cy: number,
  cz: number,
  sx: number,
  sy: number,
  sz: number,
  rotY = 0,
): THREE.Matrix4 {
  return new THREE.Matrix4().compose(
    new THREE.Vector3(cx, cy, cz),
    new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), rotY),
    new THREE.Vector3(sx, sy, sz),
  );
}

export function tokenSurfaceKeyForKind(kind: AtlasTokenKind): AtlasThreeSurfaceKey {
  switch (kind) {
    case 'pc':
      return 'token-pc';
    case 'npc':
      return 'token-npc';
    case 'creature':
      return 'token-creature';
    case 'marker':
      return 'token-marker';
  }
}

export interface EmitAtlasThreeDoorLeafInput {
  readonly id: string;
  readonly doorState: AtlasDoorState;
  readonly centerX: number;
  readonly centerZ: number;
  readonly hingeX: number;
  readonly hingeZ: number;
  readonly baseY: number;
  readonly doorH: number;
  readonly spanW: number;
  readonly thick: number;
  readonly wallRotY: number;
  readonly presetId: AtlasGraphicsPresetId;
  readonly allowMid: boolean;
}

/**
 * Emit 3D door panel + hardware geometry matching `doorState` (`closed` | `open` | `locked`).
 * Tag every triangle with `id` so Three.js `pickCanonicalId` selects the door directly.
 */
export function emitAtlasThreeDoorLeaf(
  get: (k: AtlasThreeSurfaceKey) => AtlasThreeGeoBuilder,
  getMid: (k: AtlasThreeSurfaceKey) => AtlasThreeGeoBuilder,
  input: EmitAtlasThreeDoorLeafInput,
): void {
  const leafThick = Math.max(0.28, input.thick * 0.42);
  const leafH = Math.max(0.5, input.doorH * 0.96);
  const leafW = Math.max(0.3, input.spanW * 0.94);

  if (input.doorState === 'open') {
    // Pivot door panel ~82° around hinge jamb so the opening is visibly passable.
    const swingAngle = input.wallRotY + (82 * Math.PI) / 180;
    const pivotM = composePlayMatrix(input.hingeX, input.baseY + leafH * 0.5, input.hingeZ, 1, 1, 1, swingAngle);
    const localLeaf = composePlayMatrix(leafW * 0.5, 0, 0, leafW, leafH, leafThick);
    get('wood').geometry(PLAY_UNIT_BOX, pivotM.clone().multiply(localLeaf), input.id);
    if (input.allowMid) {
      const knobM = composePlayMatrix(leafW * 0.84, 0, leafThick * 0.65, 1.4, 2.2, 0.8);
      getMid('gold-accent').geometry(PLAY_UNIT_BOX, pivotM.clone().multiply(knobM), input.id);
    }
    return;
  }

  const centerY = input.baseY + leafH * 0.5;
  const leafMat = composePlayMatrix(
    input.centerX,
    centerY,
    input.centerZ,
    leafW,
    leafH,
    leafThick,
    input.wallRotY,
  );
  get(input.doorState === 'locked' ? 'wood-dark' : 'wood').geometry(PLAY_UNIT_BOX, leafMat, input.id);

  if (input.doorState === 'locked') {
    const strapMat = composePlayMatrix(
      input.centerX,
      centerY + leafH * 0.12,
      input.centerZ,
      leafW * 0.96,
      Math.max(1.2, leafH * 0.14),
      leafThick * 1.38,
      input.wallRotY,
    );
    get('iron-dark').geometry(PLAY_UNIT_BOX, strapMat, input.id);

    const lockMat = composePlayMatrix(
      input.centerX,
      centerY,
      input.centerZ,
      Math.max(2.2, leafW * 0.24),
      Math.max(2.8, leafH * 0.24),
      leafThick * 1.56,
      input.wallRotY,
    );
    get('gold-accent').geometry(PLAY_UNIT_BOX, lockMat, input.id);
  } else if (input.allowMid) {
    const handleMat = composePlayMatrix(
      input.centerX,
      centerY,
      input.centerZ,
      Math.max(1.2, leafW * 0.14),
      Math.max(2.0, leafH * 0.14),
      leafThick * 1.48,
      input.wallRotY,
    );
    getMid('iron-dark').geometry(PLAY_UNIT_BOX, handleMat, input.id);
  }
}

export interface EmitAtlasThreeTokensOptions {
  readonly presetId: AtlasGraphicsPresetId;
  readonly fullDetail: boolean;
  readonly sampleGroundY: (x: number, z: number, fallbackY: number) => number;
  readonly floorElevationY: (floorLevel: number) => number;
  readonly floorVisible: (floorLevel: number) => boolean;
}

/**
 * Emit 3D miniature pawns for canonical `UnifiedCanvasToken[]` with monotonic LOD (`lite <= balanced <= high`).
 */
export function emitAtlasThreeTokens(
  get: (k: AtlasThreeSurfaceKey) => AtlasThreeGeoBuilder,
  getMid: (k: AtlasThreeSurfaceKey) => AtlasThreeGeoBuilder,
  getNear: (k: AtlasThreeSurfaceKey) => AtlasThreeGeoBuilder,
  tokens: readonly UnifiedCanvasToken[],
  ids: Set<string>,
  aoDiscs: AtlasThreeAoDisc[],
  opts: EmitAtlasThreeTokensOptions,
): void {
  const allowMid = opts.presetId !== 'lite';
  const allowHigh = allowMid && (opts.presetId === 'high' || opts.fullDetail);

  for (const tk of tokens) {
    const fl = tk.floorLevel ?? 0;
    if (!opts.floorVisible(fl)) continue;
    ids.add(tk.id);

    const floorY = opts.floorElevationY(fl);
    const groundY = (fl === 0 ? opts.sampleGroundY(tk.x, tk.y, 0) : floorY) + (tk.z ?? 0);
    const r = Math.max(6, Math.min(80, tk.radius));
    const totalH = r * 1.85;
    const rotY = ((tk.angle ?? 0) * Math.PI) / 180;
    const surf = tokenSurfaceKeyForKind(tk.kind);

    aoDiscs.push({ x: tk.x, y: groundY + 0.18, z: tk.y, radius: r * 1.15 });

    // Base plinth
    const baseGeo = new THREE.CylinderGeometry(r * 0.88, r * 0.98, totalH * 0.18, allowMid ? 14 : 8);
    get('iron-dark').geometry(
      baseGeo,
      composePlayMatrix(tk.x, groundY + totalH * 0.09, tk.y, 1, 1, 1, rotY),
      tk.id,
    );
    baseGeo.dispose();

    // Kind-colored miniature body / cone / pedestal
    if (tk.kind === 'marker') {
      const markerGeo = new THREE.ConeGeometry(r * 0.56, totalH * 0.72, allowMid ? 8 : 6);
      get(surf).geometry(
        markerGeo,
        composePlayMatrix(tk.x, groundY + totalH * 0.54, tk.y, 1, 1, 1, rotY),
        tk.id,
      );
      markerGeo.dispose();
    } else {
      const torsoGeo = new THREE.CylinderGeometry(r * 0.42, r * 0.62, totalH * 0.52, allowMid ? 12 : 6);
      get(surf).geometry(
        torsoGeo,
        composePlayMatrix(tk.x, groundY + totalH * 0.44, tk.y, 1, 1, 1, rotY),
        tk.id,
      );
      torsoGeo.dispose();

      const headGeo = new THREE.DodecahedronGeometry(r * (tk.kind === 'creature' ? 0.42 : 0.36), 0);
      get(surf).geometry(
        headGeo,
        composePlayMatrix(tk.x, groundY + totalH * 0.84, tk.y, 1, 1, 1, rotY),
        tk.id,
      );
      headGeo.dispose();
    }

    if (allowMid) {
      // Gold directional facing indicator pointing forward along local +Z
      const cosR = Math.cos(rotY);
      const sinR = Math.sin(rotY);
      const fwdDist = r * 0.72;
      const fx = tk.x + fwdDist * sinR;
      const fz = tk.y + fwdDist * cosR;
      const facingGeo = new THREE.ConeGeometry(r * 0.22, r * 0.36, 4);
      facingGeo.rotateX(Math.PI / 2);
      getMid('gold-accent').geometry(
        facingGeo,
        composePlayMatrix(fx, groundY + totalH * 0.22, fz, 1, 1, 1, rotY),
        tk.id,
      );
      facingGeo.dispose();
    }

    if (allowHigh) {
      const collarGeo = new THREE.CylinderGeometry(r * 0.94, r * 0.94, totalH * 0.06, 16);
      getNear(surf).geometry(
        collarGeo,
        composePlayMatrix(tk.x, groundY + totalH * 0.2, tk.y, 1, 1, 1, rotY),
        tk.id,
      );
      collarGeo.dispose();
    }
  }
}

export interface AtlasThreeFogOverlayHandle {
  readonly mesh: THREE.Mesh;
  readonly geometry: THREE.BufferGeometry;
  readonly material: THREE.MeshBasicMaterial;
  readonly texture: THREE.CanvasTexture;
  dispose: () => void;
}

/**
 * Build a 3D Fog-of-War shroud overlay mesh covering [minX..maxX, minY..maxY] using an
 * alpha-masked CanvasTexture with crisp soft-edged revealed holes.
 * Returns `null` when DOM canvas is unavailable (e.g. headless Node self-tests) or Fog is off.
 */
export function createAtlasThreeFogOverlay(input: {
  readonly fogOfWar: AtlasFogOfWarState;
  readonly bounds?: { readonly minX: number; readonly minY: number; readonly maxX: number; readonly maxY: number };
  readonly activeFloorLevel: number;
  readonly elevationY: number;
  readonly isPlayerView: boolean;
}): AtlasThreeFogOverlayHandle | null {
  if (!input.fogOfWar.enabled || !input.fogOfWar.defaultHidden) return null;
  if (typeof document === 'undefined') return null;

  const b = input.bounds ?? { minX: 0, minY: 0, maxX: 1000, maxY: 1000 };
  const spanW = Math.max(100, b.maxX - b.minX);
  const spanH = Math.max(100, b.maxY - b.minY);
  const res = 512;

  const canvas = document.createElement('canvas');
  canvas.width = res;
  canvas.height = res;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  const fogFill = input.isPlayerView ? 'rgba(6, 10, 18, 0.96)' : 'rgba(15, 23, 42, 0.44)';
  ctx.clearRect(0, 0, res, res);
  ctx.fillStyle = fogFill;
  ctx.fillRect(0, 0, res, res);

  ctx.globalCompositeOperation = 'destination-out';
  const activeFl = Math.round(input.activeFloorLevel);
  for (const z of input.fogOfWar.revealedZones) {
    if ((z.floorLevel ?? 0) !== activeFl) continue;
    if (z.shape === 'circle') {
      const px = ((z.x - b.minX) / spanW) * res;
      const py = ((z.y - b.minY) / spanH) * res;
      const prX = Math.max(2, ((z.radius ?? 0) / spanW) * res);
      const prY = Math.max(2, ((z.radius ?? 0) / spanH) * res);
      ctx.save();
      ctx.translate(px, py);
      ctx.scale(prX, prY);
      const grad = ctx.createRadialGradient(0, 0, 0.72, 0, 0, 1);
      grad.addColorStop(0, 'rgba(0, 0, 0, 1)');
      grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(0, 0, 1, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    } else if (z.shape === 'rect') {
      const px = ((z.x - b.minX) / spanW) * res;
      const py = ((z.y - b.minY) / spanH) * res;
      const pw = ((z.w ?? 0) / spanW) * res;
      const ph = ((z.h ?? 0) / spanH) * res;
      ctx.fillStyle = 'rgba(0, 0, 0, 1)';
      ctx.fillRect(px, py, pw, ph);
    } else if (z.shape === 'polygon' && z.points && z.points.length >= 3) {
      ctx.fillStyle = 'rgba(0, 0, 0, 1)';
      ctx.beginPath();
      z.points.forEach((pt, idx) => {
        const px = ((pt[0] - b.minX) / spanW) * res;
        const py = ((pt[1] - b.minY) / spanH) * res;
        if (idx === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      });
      ctx.closePath();
      ctx.fill();
    }
  }
  ctx.globalCompositeOperation = 'source-over';

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.needsUpdate = true;

  const geometry = new THREE.PlaneGeometry(spanW, spanH);
  geometry.rotateX(-Math.PI / 2);

  const material = new THREE.MeshBasicMaterial({
    map: texture,
    transparent: true,
    depthWrite: false,
  });

  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.set(b.minX + spanW * 0.5, input.elevationY, b.minY + spanH * 0.5);
  mesh.renderOrder = 14;
  mesh.name = 'atlas3:fog-of-war';
  // Never intercept pointer picking — GM clicks & picks through the fog shroud cleanly.
  mesh.raycast = () => {};

  return {
    mesh,
    geometry,
    material,
    texture,
    dispose: () => {
      mesh.removeFromParent();
      geometry.dispose();
      material.dispose();
      texture.dispose();
    },
  };
}
