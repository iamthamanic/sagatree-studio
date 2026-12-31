/**
 * atlas-three-city-scene-terrain — Builds the carved high-res 3D city terrain,
 * depth-shaded animated water surface, dry-clipped PBR streets, tessellated plazas,
 * masonry city walls/towers, and stone quay embankments from a CompiledCity3dScene.
 *
 * Pure Three.js infrastructure module (zero React, zero city hardcodes).
 * Location: src/infrastructure/world/atlas-three/atlas-three-city-scene-terrain.ts
 */

import * as THREE from 'three';
import type {
  CompiledCity3dHeightfield,
  CompiledCity3dPlaza,
  CompiledCity3dQuaySegment,
  CompiledCity3dScene,
  CompiledCity3dWall,
} from '../../../domains/world/city-blueprint';
import type { TerraConaStylePackId } from '../../../domains/world/terra-cona';
import type { AtlasThreePbrMapCache } from './atlas-three-pbr-maps';
import {
  buildMergedTerrainConformingRibbons,
  resolveCityGroundTintHex,
  resolveCityPlinthColorHex,
} from './atlas-three-city-ground-streets';

export type CompiledCityTerrainResult = {
  readonly group: THREE.Group;
  readonly updateWater: (elapsedSec: number) => void;
  readonly dispose: () => void;
};

function createMicroNoiseTexture(size = 128): THREE.DataTexture {
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const h = Math.sin(x * 12.9898 + y * 78.233) * 43758.5453;
      const frac = h - Math.floor(h);
      const wave = 0.5 + 0.5 * Math.sin(x * 0.29 + Math.cos(y * 0.27) * 1.4);
      const v = Math.round(188 + (frac * 0.55 + wave * 0.45) * 52);
      const i = (y * size + x) * 4;
      data[i] = v;
      data[i + 1] = v;
      data[i + 2] = v;
      data[i + 3] = 255;
    }
  }
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(36, 36);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function createWaterRippleNormalTexture(size = 128): THREE.DataTexture {
  const heights = new Float32Array(size * size);
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const u = (x / size) * Math.PI * 2;
      const v = (y / size) * Math.PI * 2;
      heights[y * size + x] =
        Math.sin(u * 3 + Math.cos(v * 2)) * 0.35 +
        Math.cos(v * 5 - Math.sin(u * 4)) * 0.28 +
        Math.sin((u + v) * 6) * 0.16;
    }
  }
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y += 1) {
    const ym = (y - 1 + size) % size;
    const yp = (y + 1) % size;
    for (let x = 0; x < size; x += 1) {
      const xm = (x - 1 + size) % size;
      const xp = (x + 1) % size;
      const dx = (heights[y * size + xp]! - heights[y * size + xm]!) * 0.45;
      const dz = (heights[yp * size + x]! - heights[ym * size + x]!) * 0.45;
      const len = Math.hypot(dx, dz, 1);
      const i = (y * size + x) * 4;
      data[i] = Math.round((-dx / len * 0.5 + 0.5) * 255);
      data[i + 1] = Math.round((-dz / len * 0.5 + 0.5) * 255);
      data[i + 2] = Math.round((1 / len * 0.5 + 0.5) * 255);
      data[i + 3] = 255;
    }
  }
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(22, 22);
  tex.colorSpace = THREE.NoColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function createWaterDepthColorTexture(hf: CompiledCity3dHeightfield): THREE.DataTexture {
  const texSize = 256;
  const res = hf.resolution;
  const data = new Uint8Array(texSize * texSize * 4);
  const shallow = new THREE.Color('#2ea6b5');
  const mid = new THREE.Color('#1a6f92');
  const deep = new THREE.Color('#0f3f63');
  const foam = new THREE.Color('#c8e8ec');
  const tmp = new THREE.Color();

  for (let ty = 0; ty < texSize; ty += 1) {
    const sy = Math.min(res - 1, Math.round((ty / (texSize - 1)) * (res - 1)));
    for (let tx = 0; tx < texSize; tx += 1) {
      const sx = Math.min(res - 1, Math.round((tx / (texSize - 1)) * (res - 1)));
      const idx = sy * res + sx;
      const h = hf.heights[idx]!;
      const depth = Math.max(0, hf.waterLevel - h);

      // Detect shoreline adjacency across a small neighborhood for crisp foam rim.
      let nearDry = false;
      const step = Math.max(1, Math.round(res / 140));
      outer: for (let dy = -step; dy <= step; dy += step) {
        const ny = sy + dy;
        if (ny < 0 || ny >= res) continue;
        for (let dx = -step; dx <= step; dx += step) {
          const nx = sx + dx;
          if (nx < 0 || nx >= res) continue;
          const m = hf.waterMask[ny * res + nx]!;
          if (m === 0 || m === 3) {
            nearDry = true;
            break outer;
          }
        }
      }

      const dT = Math.min(1, depth / 4.8);
      if (dT < 0.45) {
        tmp.copy(shallow).lerp(mid, dT / 0.45);
      } else {
        tmp.copy(mid).lerp(deep, (dT - 0.45) / 0.55);
      }
      if (nearDry && depth < 2.9) {
        tmp.lerp(foam, 0.36);
      }
      const outI = (ty * texSize + tx) * 4;
      data[outI] = Math.round(tmp.r * 255);
      data[outI + 1] = Math.round(tmp.g * 255);
      data[outI + 2] = Math.round(tmp.b * 255);
      data[outI + 3] = 255;
    }
  }
  const tex = new THREE.DataTexture(data, texSize, texSize, THREE.RGBAFormat);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearFilter;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.flipY = true;
  tex.needsUpdate = true;
  return tex;
}

function buildTerrainGeometry(
  hf: CompiledCity3dHeightfield,
  stylePack: TerraConaStylePackId,
  maxMeshRes: number,
): THREE.BufferGeometry {
  const srcRes = hf.resolution;
  const meshRes = Math.min(srcRes, Math.max(128, maxMeshRes));
  const segs = meshRes - 1;
  const geo = new THREE.PlaneGeometry(hf.widthM, hf.heightM, segs, segs);
  geo.rotateX(-Math.PI / 2);

  const pos = geo.getAttribute('position') as THREE.BufferAttribute;
  const colors = new Float32Array(pos.count * 3);
  const halfW = hf.widthM * 0.5;
  const halfH = hf.heightM * 0.5;

  const urbanBase = new THREE.Color(resolveCityGroundTintHex(stylePack));
  urbanBase.lerp(new THREE.Color('#a69984'), 0.35).multiplyScalar(0.8);
  const parkCol = new THREE.Color('#476e37');
  const islandCol = new THREE.Color('#4f783d');
  const cliffCol = new THREE.Color('#666055');
  const shoreCol = new THREE.Color('#b6a27b');
  const bedCol = new THREE.Color('#244652');
  const tmp = new THREE.Color();

  for (let i = 0; i < pos.count; i += 1) {
    const wx = pos.getX(i);
    const wz = pos.getZ(i);
    const y = hf.sampleHeight(wx, wz);
    pos.setY(i, y);

    const gx = Math.max(0, Math.min(srcRes - 1, Math.round(((wx + halfW) / hf.widthM) * (srcRes - 1))));
    const gz = Math.max(0, Math.min(srcRes - 1, Math.round(((wz + halfH) / hf.heightM) * (srcRes - 1))));
    const cIdx = gz * srcRes + gx;
    const wm = hf.waterMask[cIdx]!;
    const sm = hf.surfaceMask[cIdx]!;

    // Micro organic tint variation (zero flat plastic patches)
    const n = (Math.sin(wx * 0.08 + wz * 0.06) * 0.5 + Math.cos(wx * 0.19 - wz * 0.17) * 0.5) * 0.045;
    if (sm === 4 || wm === 1 || wm === 2) {
      tmp.copy(bedCol);
    } else if (wm === 3) {
      tmp.copy(islandCol);
    } else if (sm === 1) {
      tmp.copy(parkCol);
    } else if (sm === 2) {
      tmp.copy(cliffCol);
    } else if (sm === 3) {
      tmp.copy(shoreCol);
    } else {
      tmp.copy(urbanBase);
    }
    const rH = Math.max(0, Math.min(1, (y - hf.baseUrbanY) / 14));
    if (rH > 0.15 && wm !== 1 && wm !== 2) {
      tmp.lerp(cliffCol, (rH - 0.15) * 0.55);
    }
    colors[i * 3] = Math.max(0, Math.min(1, tmp.r + n));
    colors[i * 3 + 1] = Math.max(0, Math.min(1, tmp.g + n));
    colors[i * 3 + 2] = Math.max(0, Math.min(1, tmp.b + n * 0.8));
  }

  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  return geo;
}

function buildPlazaGeometry(
  plaza: CompiledCity3dPlaza,
  sampleY: (wx: number, wz: number) => number,
): THREE.BufferGeometry {
  const rings = Math.max(4, Math.ceil(Math.max(plaza.rx, plaza.rz) / 8));
  const segs = 28;
  const cosR = Math.cos(plaza.rotY);
  const sinR = Math.sin(plaza.rotY);
  const pos: number[] = [];
  const norm: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  const push = (dx: number, dz: number): void => {
    const wx = plaza.cx + dx * cosR + dz * sinR;
    const wz = plaza.cz - dx * sinR + dz * cosR;
    const y = sampleY(wx, wz) + 0.11;
    pos.push(wx, y, wz);
    norm.push(0, 1, 0);
    uvs.push(wx * 0.08, wz * 0.08);
  };
  push(0, 0);
  for (let ri = 1; ri <= rings; ri += 1) {
    const f = ri / rings;
    for (let si = 0; si < segs; si += 1) {
      const a = (si / segs) * Math.PI * 2;
      push(Math.cos(a) * plaza.rx * f, Math.sin(a) * plaza.rz * f);
    }
  }
  for (let si = 0; si < segs; si += 1) {
    const n = (si + 1) % segs;
    indices.push(0, 1 + n, 1 + si);
  }
  for (let ri = 1; ri < rings; ri += 1) {
    const inner = 1 + (ri - 1) * segs;
    const outer = inner + segs;
    for (let si = 0; si < segs; si += 1) {
      const n = (si + 1) % segs;
      indices.push(inner + si, inner + n, outer + si);
      indices.push(inner + n, outer + n, outer + si);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(norm, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeBoundingSphere();
  return geo;
}

function buildQuayWallsGeometry(segments: readonly CompiledCity3dQuaySegment[]): THREE.BufferGeometry | null {
  if (segments.length === 0) return null;
  const pos: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const thickness = 2.5;
  const pushQuad = (
    x0: number, y0: number, z0: number,
    x1: number, y1: number, z1: number,
    x2: number, y2: number, z2: number,
    x3: number, y3: number, z3: number,
    u: number, v: number,
  ): void => {
    const base = pos.length / 3;
    pos.push(x0, y0, z0, x1, y1, z1, x2, y2, z2, x3, y3, z3);
    uvs.push(0, 0, u, 0, u, v, 0, v);
    indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
  };

  for (const s of segments) {
    const dx = s.bx - s.ax;
    const dz = s.bz - s.az;
    const len = Math.hypot(dx, dz);
    if (len < 0.5) continue;
    const nx = (-dz / len) * thickness;
    const nz = (dx / len) * thickness;
    const yTop = s.topY + 0.34;
    const yBot = s.bottomY - 0.8;
    const u = len * 0.14;
    // Duplicate vertices per face for crisp 90-degree coping normals with outward winding
    pushQuad(s.ax, yBot, s.az, s.ax, yTop, s.az, s.bx, yTop, s.bz, s.bx, yBot, s.bz, u, 1);
    pushQuad(s.ax, yTop, s.az, s.ax + nx, yTop, s.az + nz, s.bx + nx, yTop, s.bz + nz, s.bx, yTop, s.bz, u, 0.35);
    pushQuad(s.bx + nx, yBot, s.bz + nz, s.bx + nx, yTop, s.bz + nz, s.ax + nx, yTop, s.az + nz, s.ax + nx, yBot, s.az + nz, u, 1);
  }
  if (pos.length === 0) return null;
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  return geo;
}

function createMasonryCurtainGeometry(): THREE.BufferGeometry {
  // Unit battered stone wall curtain (wider base z=±0.58, narrower parapet top z=±0.42, x=±0.5, y=±0.5).
  const p = new Float32Array([
    -0.5, -0.5,  0.58,   0.5, -0.5,  0.58,   0.5,  0.5,  0.42,  -0.5,  0.5,  0.42, // front
     0.5, -0.5, -0.58,  -0.5, -0.5, -0.58,  -0.5,  0.5, -0.42,   0.5,  0.5, -0.42, // back
    -0.5,  0.5,  0.42,   0.5,  0.5,  0.42,   0.5,  0.5, -0.42,  -0.5,  0.5, -0.42, // top parapet
    -0.5, -0.5, -0.58,  -0.5, -0.5,  0.58,  -0.5,  0.5,  0.42,  -0.5,  0.5, -0.42, // left end
     0.5, -0.5,  0.58,   0.5, -0.5, -0.58,   0.5,  0.5, -0.42,   0.5,  0.5,  0.42, // right end
  ]);
  const uv = new Float32Array([
    0, 0, 1, 0, 1, 1, 0, 1,
    0, 0, 1, 0, 1, 1, 0, 1,
    0, 0, 1, 0, 1, 0.3, 0, 0.3,
    0, 0, 0.3, 0, 0.3, 1, 0, 1,
    0, 0, 0.3, 0, 0.3, 1, 0, 1,
  ]);
  const idx = [
    0, 1, 2, 0, 2, 3,
    4, 5, 6, 4, 6, 7,
    8, 9, 10, 8, 10, 11,
    12, 13, 14, 12, 14, 15,
    16, 17, 18, 16, 18, 19,
  ];
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(p, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  return geo;
}

function buildCityWallsGroup(
  walls: readonly CompiledCity3dWall[],
  sampleY: (wx: number, wz: number) => number,
  wallColorHex: number,
  pbrMapCache: AtlasThreePbrMapCache,
): THREE.Group | null {
  if (walls.length === 0) return null;
  const grp = new THREE.Group();
  grp.name = 'city3d:walls';
  const rock = pbrMapCache.loadSet('rock');
  const mat = new THREE.MeshStandardMaterial({
    color: wallColorHex,
    map: rock?.diff ?? undefined,
    normalMap: rock?.nor ?? undefined,
    roughnessMap: rock?.rough ?? undefined,
    normalScale: rock ? new THREE.Vector2(0.7, 0.7) : undefined,
    roughness: 0.9,
    metalness: 0.04,
  });
  const wallH = 14.5;
  const wallW = 9.0;

  const towerPositions: Array<{ wx: number; wz: number; r: number; h: number }> = [];
  const segMatrices: THREE.Matrix4[] = [];
  const dummy = new THREE.Object3D();

  for (const w of walls) {
    for (let i = 0; i < w.points.length - 1; i += 1) {
      const a = w.points[i]!;
      const b = w.points[i + 1]!;
      const dx = b[0] - a[0];
      const dz = b[1] - a[1];
      const len = Math.hypot(dx, dz);
      if (len < 1) continue;
      const mx = (a[0] + b[0]) * 0.5;
      const mz = (a[1] + b[1]) * 0.5;
      const gy = Math.min(sampleY(a[0], a[1]), sampleY(b[0], b[1]), sampleY(mx, mz));
      if (gy < 0.2) continue;
      dummy.position.set(mx, gy + wallH * 0.5 - 1.2, mz);
      dummy.rotation.set(0, -Math.atan2(dz, dx), 0);
      dummy.scale.set(len + 1.2, wallH, wallW);
      dummy.updateMatrix();
      segMatrices.push(dummy.matrix.clone());
    }
    for (const [tx, tz] of w.towers) {
      towerPositions.push({ wx: tx, wz: tz, r: 4.8, h: wallH + 4.8 });
    }
    for (const g of w.gates) {
      const ox = Math.cos(g.rotY) * 8.2;
      const oz = -Math.sin(g.rotY) * 8.2;
      towerPositions.push({ wx: g.wx + ox, wz: g.wz + oz, r: 5.4, h: wallH + 7.2 });
      towerPositions.push({ wx: g.wx - ox, wz: g.wz - oz, r: 5.4, h: wallH + 7.2 });
    }
  }

  if (segMatrices.length > 0) {
    const segGeo = createMasonryCurtainGeometry();
    const segMesh = new THREE.InstancedMesh(segGeo, mat, segMatrices.length);
    segMesh.name = 'city3d:wall-curtains';
    segMesh.castShadow = true;
    segMesh.receiveShadow = true;
    for (let i = 0; i < segMatrices.length; i += 1) {
      segMesh.setMatrixAt(i, segMatrices[i]!);
    }
    segMesh.instanceMatrix.needsUpdate = true;
    segMesh.computeBoundingSphere();
    grp.add(segMesh);
  }

  if (towerPositions.length > 0) {
    const towGeo = new THREE.CylinderGeometry(0.86, 1.0, 1, 10, 1);
    const towMesh = new THREE.InstancedMesh(towGeo, mat, towerPositions.length);
    towMesh.name = 'city3d:wall-towers';
    towMesh.castShadow = true;
    towMesh.receiveShadow = true;
    for (let i = 0; i < towerPositions.length; i += 1) {
      const t = towerPositions[i]!;
      const gy = sampleY(t.wx, t.wz);
      dummy.position.set(t.wx, gy + t.h * 0.5 - 1.5, t.wz);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(t.r, t.h, t.r);
      dummy.updateMatrix();
      towMesh.setMatrixAt(i, dummy.matrix);
    }
    towMesh.instanceMatrix.needsUpdate = true;
    towMesh.computeBoundingSphere();
    grp.add(towMesh);
  }

  return grp;
}

function wallColorForStyle(wallStyle: 'stone' | 'basalt' | 'kremlin' | 'sandstone'): number {
  if (wallStyle === 'basalt') return 0x5c6068;
  if (wallStyle === 'kremlin') return 0xb25c4b;
  if (wallStyle === 'sandstone') return 0xd4bb92;
  return 0xc9bfb0;
}

export function buildCompiledCityTerrainGroup(args: {
  readonly compiled: CompiledCity3dScene;
  readonly stylePack: TerraConaStylePackId;
  readonly wallStyle: 'stone' | 'basalt' | 'kremlin' | 'sandstone';
  readonly maxTerrainMeshRes: number;
  readonly pbrMapCache: AtlasThreePbrMapCache;
}): CompiledCityTerrainResult {
  const { compiled, stylePack, wallStyle, maxTerrainMeshRes, pbrMapCache } = args;
  const hf = compiled.heightfield;
  const group = new THREE.Group();
  group.name = `city3d:terrain-root:${compiled.slug}`;

  // 1) Carved high-res terrain mesh
  const grainTex = createMicroNoiseTexture(128);
  const terrainGeo = buildTerrainGeometry(hf, stylePack, maxTerrainMeshRes);
  const terrainMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    map: grainTex,
    roughness: 0.94,
    metalness: 0.01,
    envMapIntensity: 0.65,
  });
  const terrainMesh = new THREE.Mesh(terrainGeo, terrainMat);
  terrainMesh.name = 'city3d:terrain-mesh';
  terrainMesh.receiveShadow = true;
  group.add(terrainMesh);

  // 2) Depth-shaded animated water plane spanning the full blueprint + soft outer sea apron
  const waterDepthTex = createWaterDepthColorTexture(hf);
  const rippleNormalTex = createWaterRippleNormalTexture(128);
  const waterGeo = new THREE.PlaneGeometry(hf.widthM, hf.heightM, 1, 1);
  waterGeo.rotateX(-Math.PI / 2);
  const waterMat = new THREE.MeshStandardMaterial({
    map: waterDepthTex,
    normalMap: rippleNormalTex,
    normalScale: new THREE.Vector2(0.32, 0.32),
    roughness: 0.22,
    metalness: 0.1,
    envMapIntensity: 0.65,
  });
  const waterMesh = new THREE.Mesh(waterGeo, waterMat);
  waterMesh.name = 'city3d:water-mesh';
  waterMesh.position.y = hf.waterLevel;
  waterMesh.receiveShadow = true;
  group.add(waterMesh);

  // Seamless outer ocean plane placed well below y=0 (zero Z-fighting with lake/canal water)
  const outerWaterGeo = new THREE.PlaneGeometry(18000, 18000, 1, 1);
  outerWaterGeo.rotateX(-Math.PI / 2);
  const outerWaterMat = new THREE.MeshStandardMaterial({
    color: 0x0f3f63,
    roughness: 0.34,
    metalness: 0.06,
    envMapIntensity: 0.42,
  });
  const outerWaterMesh = new THREE.Mesh(outerWaterGeo, outerWaterMat);
  outerWaterMesh.name = 'city3d:outer-water-plane';
  outerWaterMesh.position.y = hf.waterLevel - 1.4;
  group.add(outerWaterMesh);

  // 3) Dry-clipped PBR streets
  const cobble = pbrMapCache.loadSet('cobble');
  const streetGeo = buildMergedTerrainConformingRibbons({
    ribbons: compiled.streets.map((st) => ({ worldPoints: st.points, widthWu: st.widthM })),
    anchorX: 0,
    anchorZ: 0,
    sampleY: hf.sampleHeight,
    centerYOffset: 0.22,
    curbYOffset: 0.16,
    skirtDrop: 0.45,
    maxSegWu: 9.0,
    uvTileRate: 0.09,
    clipWaterY: hf.waterLevel + 0.15,
  });
  if (streetGeo) {
    const streetMat = new THREE.MeshStandardMaterial({
      color: 0xc2b39c,
      map: cobble?.diff ?? undefined,
      normalMap: cobble?.nor ?? undefined,
      roughnessMap: cobble?.rough ?? undefined,
      normalScale: cobble ? new THREE.Vector2(0.8, 0.8) : undefined,
      roughness: 0.92,
      metalness: 0.02,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    const streetMesh = new THREE.Mesh(streetGeo, streetMat);
    streetMesh.name = 'city3d:streets';
    streetMesh.receiveShadow = true;
    group.add(streetMesh);
  }

  // 4) Tessellated terrain-conforming plazas
  if (compiled.plazas.length > 0) {
    const plazaMat = new THREE.MeshStandardMaterial({
      color: 0xe3d9c8,
      map: cobble?.diff ?? undefined,
      normalMap: cobble?.nor ?? undefined,
      roughnessMap: cobble?.rough ?? undefined,
      normalScale: cobble ? new THREE.Vector2(0.65, 0.65) : undefined,
      roughness: 0.88,
      metalness: 0.02,
      polygonOffset: true,
      polygonOffsetFactor: -3,
      polygonOffsetUnits: -3,
    });
    for (const p of compiled.plazas) {
      const pGeo = buildPlazaGeometry(p, hf.sampleHeight);
      const pMesh = new THREE.Mesh(pGeo, plazaMat);
      pMesh.name = `city3d:plaza:${p.id}`;
      pMesh.receiveShadow = true;
      group.add(pMesh);
    }
  }

  // 5) Stone quay walls along carved canals & lakes
  const quayGeo = buildQuayWallsGeometry(compiled.quaySegments);
  if (quayGeo) {
    const quayMat = new THREE.MeshStandardMaterial({
      color: resolveCityPlinthColorHex(stylePack),
      map: cobble?.diff ?? undefined,
      normalMap: cobble?.nor ?? undefined,
      roughness: 0.9,
      metalness: 0.04,
    });
    const quayMesh = new THREE.Mesh(quayGeo, quayMat);
    quayMesh.name = 'city3d:quay-walls';
    quayMesh.castShadow = true;
    quayMesh.receiveShadow = true;
    group.add(quayMesh);
  }

  // 6) Masonry city walls, bastions & twin gate towers
  const wallsGrp = buildCityWallsGroup(
    compiled.walls,
    hf.sampleHeight,
    wallColorForStyle(wallStyle),
    pbrMapCache,
  );
  if (wallsGrp) group.add(wallsGrp);

  return {
    group,
    updateWater: (elapsedSec: number) => {
      rippleNormalTex.offset.x = (elapsedSec * 0.022) % 1;
      rippleNormalTex.offset.y = (elapsedSec * 0.015) % 1;
    },
    dispose: () => {
      // Dispose owned geometries, materials, and the 3 procedural textures ONLY;
      // NEVER dispose shared cobble/rock textures owned by pbrMapCache.
      const geos = new Set<THREE.BufferGeometry>();
      const mats = new Set<THREE.Material>();
      group.traverse((obj) => {
        if (obj instanceof THREE.Mesh || obj instanceof THREE.InstancedMesh) {
          geos.add(obj.geometry);
          const m = obj.material;
          if (Array.isArray(m)) m.forEach((mm) => mats.add(mm));
          else if (m) mats.add(m);
        }
        if (obj instanceof THREE.InstancedMesh) {
          obj.dispose();
        }
      });
      for (const g of geos) g.dispose();
      for (const m of mats) m.dispose();
      grainTex.dispose();
      waterDepthTex.dispose();
      rippleNormalTex.dispose();
      group.clear();
    },
  };
}
