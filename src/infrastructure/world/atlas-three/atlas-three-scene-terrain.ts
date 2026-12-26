/**
 * atlas-three-scene-terrain — Terrain vertex coloring, 2D noise/FBM, ribbons, walls & roof geometries.
 * Location: src/infrastructure/world/atlas-three/atlas-three-scene-terrain.ts
 */
import * as THREE from 'three';
import {
  evaluateAtlasTerrainMaterialBlend,
  sampleAtlasBiomeBlend,
  type AtlasBiomeBlendSample,
  type AtlasHeightfield,
  type AtlasTerrainMaterialVariant,
  type UnifiedCanvasMaterial,
} from '../../../domains/world/atlas';
import {
  UNIT_BOX,
  composeMatrix,
  type AtlasThreeGeoBuilder,
} from './atlas-three-scene-surfaces';

export function terrainColorAt(
  height: number,
  waterLevel: number,
  slope: number,
  variant: AtlasTerrainMaterialVariant = 'temperate-meadow',
): THREE.Color {
  const { rgb } = evaluateAtlasTerrainMaterialBlend({
    elevation: height,
    waterLevel,
    slope,
    variant,
  });
  return new THREE.Color().setRGB(rgb[0] / 255, rgb[1] / 255, rgb[2] / 255, THREE.SRGBColorSpace);
}

/** Blend procedural terrain vertex color with persisted seeded biome mask palette (#1310). */
export function blendTerrainVertexColor(
  baseColor: THREE.Color,
  biomeSample: AtlasBiomeBlendSample | null | undefined,
): THREE.Color {
  if (!biomeSample || biomeSample.weight <= 0.005) return baseColor;
  const biomeColor = new THREE.Color().setRGB(
    biomeSample.rgb[0] / 255,
    biomeSample.rgb[1] / 255,
    biomeSample.rgb[2] / 255,
    THREE.SRGBColorSpace,
  );
  return baseColor.clone().lerp(biomeColor, Math.max(0, Math.min(1, biomeSample.weight)));
}

function hash2D(ix: number, iz: number, seed: number): number {
  let h = (ix * 374761393 + iz * 668265263 + seed * 1442695041) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function valueNoise2D(x: number, z: number, seed: number): number {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fz = z - iz;
  const u = fx * fx * (3 - 2 * fx);
  const v = fz * fz * (3 - 2 * fz);
  const a = hash2D(ix, iz, seed);
  const b = hash2D(ix + 1, iz, seed);
  const c = hash2D(ix, iz + 1, seed);
  const d = hash2D(ix + 1, iz + 1, seed);
  return a * (1 - u) * (1 - v) + b * u * (1 - v) + c * (1 - u) * v + d * u * v;
}

function fbm2D(x: number, z: number, seed: number): number {
  let sum = 0;
  let amp = 0.52;
  let freq = 1;
  for (let i = 0; i < 4; i += 1) {
    sum += valueNoise2D(x * freq, z * freq, seed + i * 31) * amp;
    freq *= 2.05;
    amp *= 0.48;
  }
  return sum;
}

function distPointToSeg(
  px: number,
  pz: number,
  ax: number,
  az: number,
  bx: number,
  bz: number,
): number {
  const dx = bx - ax;
  const dz = bz - az;
  const len2 = dx * dx + dz * dz;
  if (len2 <= 1e-6) return Math.hypot(px - ax, pz - az);
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / len2));
  return Math.hypot(px - (ax + dx * t), pz - (az + dz * t));
}

/**
 * Deterministic suggestive 3D fantasy terrain synthesizer for outdoor maps
 * without a stored canonical heightfield (e.g. Weltkarte, Kontinent Westmark,
 * Nordreich). Preserves 100% of canonical land/water/mountain/river geography
 * while sculpting organic coastlines, hills, mountain ranges, and river valleys.
 */

function terrainStride(span: number, cols: number, rows: number): number {
  const preferred = span >= 550 ? 2 : 1;
  const maxTris = span >= 550 ? 3600 : 12000;
  let stride = preferred;
  const estimate = (s: number): number =>
    Math.ceil((cols - 1) / s) * Math.ceil((rows - 1) / s) * 2;
  while (estimate(stride) > maxTris && stride < Math.max(cols, rows)) stride += 1;
  return stride;
}

function buildBlendedTerrain(
  hf: AtlasHeightfield,
  span: number,
  biomeSeed?: number,
  biomeSourceHf?: AtlasHeightfield | null,
): THREE.BufferGeometry | null {
  if (hf.cols < 2 || hf.rows < 2) return null;
  const stride = terrainStride(span, hf.cols, hf.rows);
  const colsL: number[] = [];
  for (let c = 0; c < hf.cols - 1; c += stride) colsL.push(c);
  colsL.push(hf.cols - 1);
  const rowsL: number[] = [];
  for (let r = 0; r < hf.rows - 1; r += stride) rowsL.push(r);
  rowsL.push(hf.rows - 1);

  const h = (c: number, r: number): number => Number(hf.heights[r * hf.cols + c]) || 0;
  const positions: number[] = [];
  const uvs: number[] = [];
  const colors: number[] = [];

  for (let j = 0; j < rowsL.length; j += 1) {
    const r = rowsL[j]!;
    for (let i = 0; i < colsL.length; i += 1) {
      const c = colsL[i]!;
      const x = hf.originX + c * hf.cellSize;
      const z = hf.originZ + r * hf.cellSize;
      const elev = h(c, r);
      const hL = h(Math.max(0, c - 1), r);
      const hR = h(Math.min(hf.cols - 1, c + 1), r);
      const hU = h(c, Math.max(0, r - 1));
      const hD = h(c, Math.min(hf.rows - 1, r + 1));
      const slope = Math.hypot(hR - hL, hD - hU) / Math.max(1, hf.cellSize * 2);
      const biomeSource = biomeSourceHf ?? hf;
      const col = blendTerrainVertexColor(
        terrainColorAt(elev, hf.waterLevel, slope),
        biomeSource.biomeMask ? sampleAtlasBiomeBlend(biomeSource, x, z, biomeSeed) : null,
      );
      positions.push(x, elev, z);
      uvs.push(x / 74, z / 74);
      colors.push(col.r, col.g, col.b);
    }
  }

  const w = colsL.length;
  const index: number[] = [];
  for (let j = 0; j + 1 < rowsL.length; j += 1) {
    for (let i = 0; i + 1 < colsL.length; i += 1) {
      const i00 = j * w + i;
      const i10 = j * w + i + 1;
      const i01 = (j + 1) * w + i;
      const i11 = (j + 1) * w + i + 1;
      index.push(i00, i11, i10, i00, i01, i11);
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  geometry.computeBoundingSphere();
  return geometry;
}

function buildRibbon(
  b: AtlasThreeGeoBuilder,
  points: readonly (readonly [number, number])[],
  width: number,
  y: number,
  id: string,
  sampleY?: (x: number, z: number) => number,
): void {
  const r = Math.max(0.2, width) / 2;
  const up = new THREE.Vector3(0, 1, 0);
  const yAt = (px: number, pz: number): number => (sampleY ? sampleY(px, pz) : y);
  const kept: (readonly [number, number])[] = [];
  const maxStep = sampleY ? Math.max(8, Math.min(18, width * 0.9)) : Infinity;
  for (const p of points) {
    const last = kept[kept.length - 1];
    if (last) {
      const dist = Math.hypot(p[0] - last[0], p[1] - last[1]);
      if (dist < r * 0.35) continue;
      if (Number.isFinite(maxStep) && dist > maxStep) {
        const steps = Math.min(64, Math.ceil(dist / maxStep));
        for (let s = 1; s < steps; s += 1) {
          const t = s / steps;
          kept.push([last[0] + (p[0] - last[0]) * t, last[1] + (p[1] - last[1]) * t]);
        }
      }
    }
    kept.push(p);
  }
  kept.forEach(([x, z], i) => {
    const cy = yAt(x, z);
    for (let k = 0; k < 10; k += 1) {
      const a = (k * Math.PI) / 5;
      const c = ((k + 1) * Math.PI) / 5;
      const ax = x + Math.cos(a) * r;
      const az = z + Math.sin(a) * r;
      const cx = x + Math.cos(c) * r;
      const cz = z + Math.sin(c) * r;
      b.tri(
        new THREE.Vector3(x, cy, z),
        new THREE.Vector3(cx, yAt(cx, cz), cz),
        new THREE.Vector3(ax, yAt(ax, az), az),
        id,
        up,
      );
    }
    if (i === 0) return;
    const [px, pz] = kept[i - 1]!;
    const len = Math.hypot(x - px, z - pz) || 1;
    const nx = (-(z - pz) / len) * r;
    const nz = ((x - px) / len) * r;
    const q0 = new THREE.Vector3(px + nx, yAt(px + nx, pz + nz), pz + nz);
    const q1 = new THREE.Vector3(x + nx, yAt(x + nx, z + nz), z + nz);
    const q2 = new THREE.Vector3(x - nx, yAt(x - nx, z - nz), z - nz);
    const q3 = new THREE.Vector3(px - nx, yAt(px - nx, pz - nz), pz - nz);
    b.tri(q0, q1, q2, id, up);
    b.tri(q0, q2, q3, id, up);
  });
}

function wallBox(
  b: AtlasThreeGeoBuilder,
  s: readonly [number, number],
  e: readonly [number, number],
  thick: number,
  baseY: number,
  height: number,
  id: string,
): void {
  const dx = e[0] - s[0];
  const dz = e[1] - s[1];
  const len = Math.hypot(dx, dz);
  if (len < 0.02) return;
  b.geometry(
    UNIT_BOX,
    composeMatrix(
      (s[0] + e[0]) / 2,
      baseY + height / 2,
      (s[1] + e[1]) / 2,
      len,
      height,
      thick,
      Math.atan2(-dz, dx),
    ),
    id,
  );
}

/** Build a true pitched gable roof (Satteldach) prism geometry. */
function createGableRoofGeometry(w: number, h: number, d: number): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(-w / 2, 0);
  shape.lineTo(w / 2, 0);
  shape.lineTo(0, h);
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, { depth: d, bevelEnabled: false, steps: 1 });
  geo.translate(0, 0, -d / 2);
  return geo;
}

/** Build a classic gambrel / mansard timber barn roof profile. */
function createGambrelRoofGeometry(w: number, h: number, d: number): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(-w / 2, 0);
  shape.lineTo(w / 2, 0);
  shape.lineTo(w * 0.3, h * 0.62);
  shape.lineTo(0, h);
  shape.lineTo(-w * 0.3, h * 0.62);
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, { depth: d, bevelEnabled: false, steps: 1 });
  geo.translate(0, 0, -d / 2);
  return geo;
}

export {
  hash2D,
  valueNoise2D,
  fbm2D,
  distPointToSeg,
  terrainStride,
  buildBlendedTerrain,
  buildRibbon,
  wallBox,
  createGableRoofGeometry,
  createGambrelRoofGeometry,
};
