/**
 * atlas-three-terra-cona-meshes — Terrain-conforming city meshes (plazas, roads, aprons, canals, walls, rings & trees).
 * Location: src/infrastructure/world/atlas-three/atlas-three-terra-cona-meshes.ts
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type {
  TerraConaCanalSegment,
  TerraConaCityApronStyle,
  TerraConaCityBlueprint,
  TerraConaCityWall,
  TerraConaRoadSegment,
  TerraConaTreeKind,
} from '../../../domains/world/auenwelt';

function buildTerrainConformingPlaza(
  blueprint: TerraConaCityBlueprint,
  anchorX: number,
  anchorZ: number,
  scale: number,
  sampleY: (wx: number, wz: number) => number,
  material: THREE.Material,
): THREE.Mesh {
  const r = blueprint.plaza.radius * scale;
  const rings = 3;
  const segs = 28;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  const cy0 = sampleY(anchorX, anchorZ) + 0.22 * scale;
  positions.push(0, cy0, 0);
  uvs.push(0.5, 0.5);

  for (let ri = 1; ri <= rings; ri += 1) {
    const rr = (ri / rings) * r;
    for (let si = 0; si < segs; si += 1) {
      const a = (si / segs) * Math.PI * 2;
      const lx = Math.cos(a) * rr;
      const lz = Math.sin(a) * rr;
      const wy = sampleY(anchorX + lx, anchorZ + lz) + (ri === rings ? 0.02 : 0.21) * scale;
      positions.push(lx, wy, lz);
      uvs.push(0.5 + (lx / (r * 2)) * 4, 0.5 + (lz / (r * 2)) * 4);
    }
  }
  for (let si = 0; si < segs; si += 1) {
    const n = (si + 1) % segs;
    indices.push(0, 1 + n, 1 + si);
  }
  for (let ri = 1; ri < rings; ri += 1) {
    const prevBase = 1 + (ri - 1) * segs;
    const currBase = 1 + ri * segs;
    for (let si = 0; si < segs; si += 1) {
      const n = (si + 1) % segs;
      indices.push(prevBase + si, prevBase + n, currBase + n);
      indices.push(prevBase + si, currBase + n, currBase + si);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  geo.computeBoundingSphere();

  const mesh = new THREE.Mesh(geo, material);
  mesh.name = `atlas3:terra-cona-plaza:${blueprint.capital}`;
  mesh.receiveShadow = true;
  mesh.renderOrder = 2;
  return mesh;
}

function subdivideRoadPoints(
  pts: readonly { readonly x: number; readonly z: number }[],
): Array<{ x: number; z: number }> {
  const out: Array<{ x: number; z: number }> = [];
  for (let i = 0; i < pts.length; i += 1) {
    const cur = pts[i]!;
    out.push({ x: cur.x, z: cur.z });
    if (i + 1 < pts.length) {
      const next = pts[i + 1]!;
      out.push({ x: (cur.x + next.x) * 0.5, z: (cur.z + next.z) * 0.5 });
    }
  }
  return out;
}

function buildTerrainConformingRoadMesh(
  road: TerraConaRoadSegment,
  anchorX: number,
  anchorZ: number,
  scale: number,
  sampleY: (wx: number, wz: number) => number,
  material: THREE.Material,
): THREE.Mesh | null {
  const pts = subdivideRoadPoints(road.points);
  if (pts.length < 2) return null;
  const halfW = road.width * 0.5 * scale;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  let accLen = 0;

  for (let i = 0; i < pts.length; i += 1) {
    const cur = pts[i]!;
    const prev = pts[Math.max(0, i - 1)]!;
    const next = pts[Math.min(pts.length - 1, i + 1)]!;
    if (i > 0) {
      accLen += Math.hypot(cur.x - prev.x, cur.z - prev.z) * scale;
    }
    const tx = next.x - prev.x;
    const tz = next.z - prev.z;
    const tLen = Math.hypot(tx, tz) || 1;
    const nx = -tz / tLen;
    const nz = tx / tLen;

    const lxL = (cur.x + nx * (road.width * 0.5)) * scale;
    const lzL = (cur.z + nz * (road.width * 0.5)) * scale;
    const lxR = (cur.x - nx * (road.width * 0.5)) * scale;
    const lzR = (cur.z - nz * (road.width * 0.5)) * scale;
    const yL = sampleY(anchorX + lxL, anchorZ + lzL) + 0.19 * scale;
    const yR = sampleY(anchorX + lxR, anchorZ + lzR) + 0.19 * scale;
    const yC = sampleY(anchorX + cur.x * scale, anchorZ + cur.z * scale) + 0.22 * scale;

    positions.push(lxL, yL, lzL);
    positions.push(cur.x * scale, yC, cur.z * scale);
    positions.push(lxR, yR, lzR);
    const v = accLen / Math.max(2, halfW * 3);
    uvs.push(0, v, 0.5, v, 1, v);
  }
  for (let i = 0; i + 1 < pts.length; i += 1) {
    const b0 = i * 3;
    const b1 = (i + 1) * 3;
    indices.push(b0, b1, b1 + 1, b0, b1 + 1, b0 + 1);
    indices.push(b0 + 1, b1 + 1, b1 + 2, b0 + 1, b1 + 2, b0 + 2);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  geo.computeBoundingSphere();

  const mesh = new THREE.Mesh(geo, material);
  mesh.name = `atlas3:terra-cona-road:${road.id}`;
  mesh.receiveShadow = true;
  mesh.renderOrder = 3;
  return mesh;
}

function apronColorForStyle(style: TerraConaCityApronStyle): number {
  switch (style) {
    case 'sandstone':
      return 0xb69c77;
    case 'slate':
      return 0x5c6068;
    case 'terracotta':
      return 0x9f755d;
    case 'earth':
      return 0x7c664e;
    default:
      return 0x7a7367;
  }
}

function buildTerrainConformingApron(
  blueprint: TerraConaCityBlueprint,
  anchorX: number,
  anchorZ: number,
  scale: number,
  sampleY: (wx: number, wz: number) => number,
  material: THREE.Material,
): THREE.Mesh | null {
  const maxR = blueprint.apronRadius * scale;
  if (maxR < 4) return null;
  const rings = 4;
  const segs = 32;
  const positions: number[] = [];
  const uvs: number[] = [];
  const alphas: number[] = [];
  const indices: number[] = [];
  const ringAlphas = [1.0, 0.88, 0.62, 0.28, 0.0];
  const probeStep = Math.max(0.5, scale);

  const isDryFlat = (wx: number, wz: number): boolean => {
    const y = sampleY(wx, wz);
    if (!Number.isFinite(y) || y < 0.55) return false;
    const dx = Math.abs(sampleY(wx + probeStep, wz) - sampleY(wx - probeStep, wz)) / (2 * probeStep);
    const dz = Math.abs(sampleY(wx, wz + probeStep) - sampleY(wx, wz - probeStep)) / (2 * probeStep);
    return dx + dz <= 0.34;
  };

  // Clamp each angular sector strictly to dry, flat land so the apron never overhangs cliffs or water.
  const safeRadii: number[] = [];
  for (let si = 0; si < segs; si += 1) {
    const a = (si / segs) * Math.PI * 2;
    const wobble = 1 + 0.08 * Math.sin(a * 3 + blueprint.seed * 0.001) + 0.05 * Math.cos(a * 2);
    const targetR = maxR * wobble;
    let safeR = 0;
    const steps = 8;
    for (let st = 1; st <= steps; st += 1) {
      const candR = (st / steps) * targetR;
      const wx = anchorX + Math.cos(a) * candR;
      const wz = anchorZ + Math.sin(a) * candR;
      if (isDryFlat(wx, wz)) {
        safeR = candR;
      } else {
        break;
      }
    }
    safeRadii.push(safeR);
  }

  const centerLift = 0.08 * scale;
  positions.push(0, sampleY(anchorX, anchorZ) + centerLift, 0);
  uvs.push(0.5, 0.5);
  alphas.push(ringAlphas[0]!);
  for (let ri = 1; ri <= rings; ri += 1) {
    const frac = ri / rings;
    const alpha = ringAlphas[ri] ?? 0;
    for (let si = 0; si < segs; si += 1) {
      const a = (si / segs) * Math.PI * 2;
      const rr = frac * safeRadii[si]!;
      const lx = Math.cos(a) * rr;
      const lz = Math.sin(a) * rr;
      // Uniform positive lift avoids brown/green Z-fighting on the outer rim.
      positions.push(lx, sampleY(anchorX + lx, anchorZ + lz) + 0.08 * scale, lz);
      uvs.push(0.5 + (lx / (maxR * 2)) * 8, 0.5 + (lz / (maxR * 2)) * 8);
      alphas.push(alpha);
    }
  }
  for (let si = 0; si < segs; si += 1) {
    const n = (si + 1) % segs;
    indices.push(0, 1 + n, 1 + si);
  }
  for (let ri = 1; ri < rings; ri += 1) {
    const prevBase = 1 + (ri - 1) * segs;
    const currBase = 1 + ri * segs;
    for (let si = 0; si < segs; si += 1) {
      const n = (si + 1) % segs;
      indices.push(prevBase + si, prevBase + n, currBase + n);
      indices.push(prevBase + si, currBase + n, currBase + si);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setAttribute('aApronAlpha', new THREE.Float32BufferAttribute(alphas, 1));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  const mesh = new THREE.Mesh(geo, material);
  mesh.name = `atlas3:terra-cona-apron:${blueprint.capital}`;
  mesh.receiveShadow = true;
  mesh.renderOrder = 1;
  return mesh;
}

function buildTerrainConformingCanalMesh(
  canal: TerraConaCanalSegment,
  anchorX: number,
  anchorZ: number,
  scale: number,
  sampleY: (wx: number, wz: number) => number,
  material: THREE.Material,
): THREE.Mesh | null {
  const pts = subdivideRoadPoints(canal.points);
  if (pts.length < 2) return null;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const halfW = canal.width * 0.5 * scale;
  let accLen = 0;
  for (let i = 0; i < pts.length; i += 1) {
    const cur = pts[i]!;
    const prev = pts[Math.max(0, i - 1)]!;
    const next = pts[Math.min(pts.length - 1, i + 1)]!;
    if (i > 0) accLen += Math.hypot(cur.x - prev.x, cur.z - prev.z) * scale;
    const tx = next.x - prev.x;
    const tz = next.z - prev.z;
    const tLen = Math.hypot(tx, tz) || 1;
    const nx = -tz / tLen;
    const nz = tx / tLen;
    const lxL = (cur.x + nx * (canal.width * 0.5)) * scale;
    const lzL = (cur.z + nz * (canal.width * 0.5)) * scale;
    const lxR = (cur.x - nx * (canal.width * 0.5)) * scale;
    const lzR = (cur.z - nz * (canal.width * 0.5)) * scale;
    const yL = sampleY(anchorX + lxL, anchorZ + lzL) + 0.26 * scale;
    const yR = sampleY(anchorX + lxR, anchorZ + lzR) + 0.26 * scale;
    positions.push(lxL, yL, lzL, lxR, yR, lzR);
    const v = accLen / Math.max(2, halfW * 4);
    uvs.push(0, v, 1, v);
  }
  for (let i = 0; i + 1 < pts.length; i += 1) {
    const b0 = i * 2;
    const b1 = (i + 1) * 2;
    indices.push(b0, b1, b1 + 1, b0, b1 + 1, b0 + 1);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  const mesh = new THREE.Mesh(geo, material);
  mesh.name = `atlas3:terra-cona-canal:${canal.id}`;
  mesh.receiveShadow = true;
  mesh.renderOrder = 4;
  return mesh;
}

function buildTerrainConformingWallMesh(
  capital: string,
  wall: TerraConaCityWall,
  anchorX: number,
  anchorZ: number,
  scale: number,
  sampleY: (wx: number, wz: number) => number,
  material: THREE.Material,
): THREE.Mesh | null {
  const parts: THREE.BufferGeometry[] = [];
  for (const seg of wall.segments) {
    const pts = seg.points;
    if (pts.length < 2) continue;
    const hw = seg.width * 0.5 * scale;
    const hh = seg.height * scale;
    const positions: number[] = [];
    const uvs: number[] = [];
    const indices: number[] = [];
    let accLen = 0;
    const uvScale = Math.max(2.5, 4.2 * scale);
    for (let i = 0; i < pts.length; i += 1) {
      const cur = pts[i]!;
      const prev = pts[Math.max(0, i - 1)]!;
      const next = pts[Math.min(pts.length - 1, i + 1)]!;
      if (i > 0) accLen += Math.hypot(cur.x - prev.x, cur.z - prev.z) * scale;
      const tx = next.x - prev.x;
      const tz = next.z - prev.z;
      const tLen = Math.hypot(tx, tz) || 1;
      const nx = -tz / tLen;
      const nz = tx / tLen;
      const lxL = cur.x * scale + nx * hw;
      const lzL = cur.z * scale + nz * hw;
      const lxR = cur.x * scale - nx * hw;
      const lzR = cur.z * scale - nz * hw;
      const yBase = Math.min(
        sampleY(anchorX + lxL, anchorZ + lzL),
        sampleY(anchorX + lxR, anchorZ + lzR),
      ) - 0.35 * scale;
      const yTop = Math.max(
        sampleY(anchorX + lxL, anchorZ + lzL),
        sampleY(anchorX + lxR, anchorZ + lzR),
      ) + hh;
      positions.push(
        lxL, yBase, lzL,
        lxL, yTop, lzL,
        lxR, yTop, lzR,
        lxR, yBase, lzR,
      );
      const u = accLen / uvScale;
      const vTop = (yTop - yBase) / uvScale;
      uvs.push(u, 0, u, vTop, u, vTop + (hw * 2) / uvScale, u, 0);
    }
    for (let i = 0; i + 1 < pts.length; i += 1) {
      const a = i * 4;
      const b = (i + 1) * 4;
      // Verified outward CCW winding for left outer, top walkway, and right inner faces
      indices.push(a, b + 1, a + 1, a, b, b + 1);
      indices.push(a + 1, b + 2, a + 2, a + 1, b + 1, b + 2);
      indices.push(a + 2, b + 3, a + 3, a + 2, b + 2, b + 3);
    }
    // End caps at gate openings so ramparts are watertight
    const last = (pts.length - 1) * 4;
    indices.push(0, 1, 2, 0, 2, 3);
    indices.push(last, last + 2, last + 1, last, last + 3, last + 2);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    g.setIndex(indices);
    g.computeVertexNormals();
    parts.push(g);
  }
  if (parts.length === 0) return null;
  const merged = mergeGeometries(parts, false) ?? parts[0]!;
  for (const p of parts) {
    if (p !== merged) p.dispose();
  }
  merged.computeBoundingSphere();
  const mesh = new THREE.Mesh(merged, material);
  mesh.name = `atlas3:terra-cona-wall:${capital}`;
  mesh.castShadow = false;
  mesh.receiveShadow = true;
  return mesh;
}

const SELECTION_RING_SEGMENTS = 48;
const WATER_RING_FLOOR_Y = 0.18;

/**
 * Terrain-conforming world-space ring ribbon clamped above water level so selection/hover
 * rings never clip into sloped hills or turn into buried half-circles (S6).
 */
function buildTerrainConformingRingGeometry(
  centerX: number,
  centerZ: number,
  innerRadius: number,
  outerRadius: number,
  sampleY: (wx: number, wz: number) => number,
  liftY: number,
  fallbackY = 0,
): THREE.BufferGeometry {
  const safeCx = Number.isFinite(centerX) ? centerX : 0;
  const safeCz = Number.isFinite(centerZ) ? centerZ : 0;
  const safeInner = Math.max(0.1, Number.isFinite(innerRadius) ? innerRadius : 1.0);
  const safeOuter = Math.max(safeInner + 0.15, Number.isFinite(outerRadius) ? outerRadius : safeInner + 0.25);
  const safeFallbackY = Number.isFinite(fallbackY) ? fallbackY : 0;
  const sampleSafe = (wx: number, wz: number): number => {
    const v = sampleY(wx, wz);
    return Number.isFinite(v) ? v : safeFallbackY;
  };
  const segs = SELECTION_RING_SEGMENTS;
  const positions = new Float32Array((segs + 1) * 2 * 3);
  const indices: number[] = [];
  for (let i = 0; i <= segs; i += 1) {
    const theta = i === segs ? 0 : (i / segs) * Math.PI * 2;
    const cos = Math.cos(theta);
    const sin = Math.sin(theta);
    const ix = safeCx + cos * safeInner;
    const iz = safeCz + sin * safeInner;
    const ox = safeCx + cos * safeOuter;
    const oz = safeCz + sin * safeOuter;
    const iy = Math.max(WATER_RING_FLOOR_Y, sampleSafe(ix, iz) + liftY);
    const oy = Math.max(WATER_RING_FLOOR_Y, sampleSafe(ox, oz) + liftY);
    const base = i * 6;
    positions[base] = ix;
    positions[base + 1] = iy;
    positions[base + 2] = iz;
    positions[base + 3] = ox;
    positions[base + 4] = oy;
    positions[base + 5] = oz;
    if (i < segs) {
      const a = i * 2;
      const b = a + 1;
      const c = a + 2;
      const d = a + 3;
      indices.push(a, c, b, b, c, d);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.computeBoundingSphere();
  return geo;
}

function crownColorForTree(kind: TerraConaTreeKind): number {
  switch (kind) {
    case 'pine':
      return 0x2b5531;
    case 'cypress':
      return 0x2f5e36;
    case 'palm':
      return 0x4f8434;
    case 'autumn':
      return 0xc67428;
    case 'cherry':
      return 0xe69eb9;
    default:
      return 0x427539;
  }
}

function applyCrownVerticalShading(geo: THREE.BufferGeometry): void {
  const pos = geo.getAttribute('position');
  if (!pos) return;
  let minY = Infinity;
  let maxY = -Infinity;
  for (let i = 0; i < pos.count; i += 1) {
    const y = pos.getY(i);
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  }
  const span = Math.max(0.001, maxY - minY);
  const colors = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i += 1) {
    const t = Math.max(0, Math.min(1, (pos.getY(i) - minY) / span));
    // Gentle canopy shading (0.86 base → 1.06 sunlit top) so dark conifers stay rich green, never black
    const shade = 0.86 + t * 0.20;
    const o = i * 3;
    colors[o] = shade;
    colors[o + 1] = shade;
    colors[o + 2] = shade;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
}

function buildStylizedTreeCrown(kind: TerraConaTreeKind): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  if (kind === 'pine') {
    // 5 stacked flared spruce tiers with slight rotational offsets for soft conifer silhouette
    const tiers: readonly (readonly [number, number, number, number])[] = [
      [0.94, 0.88, 0.84, 0.0],
      [0.80, 0.90, 1.28, 0.48],
      [0.64, 0.86, 1.72, 0.95],
      [0.46, 0.84, 2.16, 1.41],
      [0.28, 0.78, 2.58, 1.92],
    ];
    for (const [r, h, y, rot] of tiers) {
      const cone = new THREE.ConeGeometry(r, h, 8);
      cone.rotateY(rot);
      cone.translate(0, y, 0);
      parts.push(cone);
    }
  } else if (kind === 'cypress') {
    const t1 = new THREE.ConeGeometry(0.44, 1.35, 8);
    t1.translate(0, 1.22, 0);
    const t2 = new THREE.ConeGeometry(0.38, 1.40, 8);
    t2.rotateY(0.5);
    t2.translate(0, 1.94, 0);
    const t3 = new THREE.ConeGeometry(0.24, 1.08, 7);
    t3.translate(0, 2.66, 0);
    parts.push(t1, t2, t3);
  } else if (kind === 'palm') {
    // 7 arching tapered radiating palm fronds
    const frondCount = 7;
    for (let i = 0; i < frondCount; i += 1) {
      const angle = (i / frondCount) * Math.PI * 2 + (i % 2) * 0.14;
      const frond = new THREE.ConeGeometry(0.22, 1.55, 4);
      frond.scale(1.0, 1.0, 0.24);
      frond.translate(0, 0.72, 0);
      frond.rotateZ(-(1.05 + (i % 3) * 0.16));
      frond.rotateY(angle);
      frond.translate(0.14, 1.58, 0);
      parts.push(frond);
    }
  } else if (kind === 'cherry') {
    // Airy spreading sakura blossom clusters
    const clusters: readonly (readonly [number, number, number, number, number])[] = [
      [0.0, 1.55, 0.0, 0.62, 0.56],
      [0.44, 1.38, 0.22, 0.50, 0.45],
      [-0.42, 1.42, 0.26, 0.48, 0.44],
      [0.18, 1.34, -0.45, 0.46, 0.42],
      [-0.30, 1.62, -0.26, 0.44, 0.40],
      [0.36, 1.68, -0.10, 0.36, 0.34],
    ];
    for (const [x, y, z, rx, ry] of clusters) {
      const lobe = new THREE.IcosahedronGeometry(rx, 1);
      lobe.scale(1.08, ry / rx, 1.04);
      lobe.translate(x, y, z);
      parts.push(lobe);
    }
  } else {
    // Sculpted 7-lobe organic oak/beech/maple cluster
    const lobes: readonly (readonly [number, number, number, number])[] = [
      [0.0, 1.62, 0.0, 0.60],
      [0.44, 1.34, 0.26, 0.46],
      [-0.40, 1.38, -0.20, 0.48],
      [-0.26, 1.42, 0.40, 0.44],
      [0.32, 1.48, -0.36, 0.42],
      [0.16, 1.88, 0.14, 0.38],
      [-0.18, 1.80, -0.16, 0.36],
    ];
    for (const [x, y, z, r] of lobes) {
      const lobe = new THREE.IcosahedronGeometry(r, 1);
      lobe.scale(1.04, 0.88, 1.02);
      lobe.translate(x, y, z);
      parts.push(lobe);
    }
  }
  const merged = mergeGeometries(parts, false) ?? parts[0]!;
  for (const p of parts) {
    if (p !== merged) p.dispose();
  }
  merged.computeVertexNormals();
  applyCrownVerticalShading(merged);
  return merged;
}

export {
  buildTerrainConformingPlaza,
  subdivideRoadPoints,
  buildTerrainConformingRoadMesh,
  apronColorForStyle,
  buildTerrainConformingApron,
  buildTerrainConformingCanalMesh,
  buildTerrainConformingWallMesh,
  SELECTION_RING_SEGMENTS,
  WATER_RING_FLOOR_Y,
  buildTerrainConformingRingGeometry,
  crownColorForTree,
  applyCrownVerticalShading,
  buildStylizedTreeCrown,
};
