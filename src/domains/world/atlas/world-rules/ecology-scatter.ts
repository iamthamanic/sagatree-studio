/**
 * world-rules/ecology-scatter — Pure deterministic world ecology scatter implementing:
 *  - Zero trees in water/rivers/lakes, on overland roads, inside settlements, or on steep cliffs
 *  - Continuous forest density field with tall old-growth cores (1.45–2.35×) and feathered
 *    sapling transition edges (0.55–0.95×) + shrubs & mossy/scree boulders
 *  - Roadside tree avenues flanking imperial trade & realm roads
 *  - Spatial trunk-spacing grid preventing overlapping trunks
 * Location: src/domains/world/atlas/world-rules/ecology-scatter.ts
 *
 * Pure domain — NO React, NO Three.js, NO HTTP SDKs, NO Math.random().
 */
import { queryNearestWorldRoad } from './road-network';
import type {
  WorldBoulderScatterItem,
  WorldEcologyScatterInput,
  WorldEcologyScatterResult,
  WorldFarmlandPatch,
  WorldShrubScatterItem,
  WorldShrubVariant,
  WorldTreeScatterItem,
} from './types';

function hash2(ix: number, iz: number, salt: number): number {
  let h = (Math.imul(ix, 374761393) + Math.imul(iz, 668265263) + Math.imul(salt, 1442695041)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function valueNoise2d(x: number, z: number, freq: number, salt: number): number {
  const sx = x * freq;
  const sz = z * freq;
  const ix = Math.floor(sx);
  const iz = Math.floor(sz);
  const fx = sx - ix;
  const fz = sz - iz;
  const ux = fx * fx * (3 - 2 * fx);
  const uz = fz * fz * (3 - 2 * fz);
  const a = hash2(ix, iz, salt);
  const b = hash2(ix + 1, iz, salt);
  const c = hash2(ix, iz + 1, salt);
  const d = hash2(ix + 1, iz + 1, salt);
  return a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz;
}

/**
 * Deterministic `[0..1]` canopy density field producing dense old-growth cores (`> 0.62`),
 * feathered transition edges (`0.26..0.62`), and open clearings (`<= 0.26`).
 */
export function sampleForestCanopyDensity(x: number, z: number, biomeCode: number): number {
  const nMacro = valueNoise2d(x, z, 0.014, 17);
  const nMid = valueNoise2d(x, z, 0.036, 43);
  const nMicro = valueNoise2d(x, z, 0.092, 89);
  const fbm = nMacro * 0.58 + nMid * 0.28 + nMicro * 0.14;
  if (biomeCode === 2) {
    return Math.max(0, Math.min(1, fbm * 1.18 + 0.08));
  }
  if (biomeCode === 1) {
    return Math.max(0, Math.min(1, (fbm - 0.30) * 1.25));
  }
  if (biomeCode === 5 || biomeCode === 6) {
    return Math.max(0, Math.min(1, (fbm - 0.56) * 1.15));
  }
  return 0;
}

function isInsideFarmland(farmlands: readonly WorldFarmlandPatch[], x: number, z: number): boolean {
  for (let i = 0; i < farmlands.length; i += 1) {
    const f = farmlands[i]!;
    const dx = x - f.x;
    const dz = z - f.z;
    const maxR = Math.max(f.rx, f.rz) + 1.2;
    if (Math.abs(dx) > maxR || Math.abs(dz) > maxR) continue;
    const cos = Math.cos(-f.angleRad);
    const sin = Math.sin(-f.angleRad);
    const lx = (dx * cos - dz * sin) / (f.rx + 0.8);
    const lz = (dx * sin + dz * cos) / (f.rz + 0.8);
    if (lx * lx + lz * lz <= 1) return true;
  }
  return false;
}

class TrunkSpacingGrid {
  private readonly cellSize: number;
  private maxInsertedMinR = 0;
  private readonly buckets = new Map<string, Array<{ x: number; z: number; minR: number }>>();

  constructor(cellSize = 4.0) {
    this.cellSize = Math.max(0.5, cellSize);
  }

  canPlace(x: number, z: number, minDist: number): boolean {
    const cx = Math.floor(x / this.cellSize);
    const cz = Math.floor(z / this.cellSize);
    const span = Math.max(1, Math.ceil(Math.max(minDist, this.maxInsertedMinR) / this.cellSize));
    for (let dz = -span; dz <= span; dz += 1) {
      for (let dx = -span; dx <= span; dx += 1) {
        const list = this.buckets.get(`${cx + dx}:${cz + dz}`);
        if (!list) continue;
        for (let i = 0; i < list.length; i += 1) {
          const item = list[i]!;
          const req = Math.max(minDist, item.minR);
          const ex = x - item.x;
          const ez = z - item.z;
          if (ex * ex + ez * ez < req * req) return false;
        }
      }
    }
    return true;
  }

  insert(x: number, z: number, minDist: number): void {
    if (minDist > this.maxInsertedMinR) this.maxInsertedMinR = minDist;
    const key = `${Math.floor(x / this.cellSize)}:${Math.floor(z / this.cellSize)}`;
    const list = this.buckets.get(key) ?? [];
    list.push({ x, z, minR: minDist });
    this.buckets.set(key, list);
  }
}

export function buildWorldEcologyScatter<TKind extends string = string>(
  input: WorldEcologyScatterInput<TKind>,
): WorldEcologyScatterResult<TKind> {
  const cellSize = Math.max(2, input.cellSizeWu ?? 14);
  const minElev = input.minElevationWu ?? 0.75;
  const maxElev = input.maxElevationWu ?? 18.5;
  const maxSlope = input.maxSlope ?? 0.34;
  const waterBuf = input.waterBufferWu ?? 2.6;
  const roadBuf = input.roadBufferWu ?? 1.85;
  const maxShrubs = input.maxShrubs ?? Math.round(input.maxTrees * 0.45);
  const maxBoulders = input.maxBoulders ?? Math.round(input.maxTrees * 0.16);
  const canopyDensityFn = input.resolveCanopyDensity ?? sampleForestCanopyDensity;
  const slopeEps = 2.0;

  const exclusionsSq = input.exclusions.map((e) => ({
    x: e.x,
    z: e.z,
    rSq: e.radiusWu * e.radiusWu,
  }));

  const isBlockedByExclusion = (x: number, z: number): boolean => {
    for (let i = 0; i < exclusionsSq.length; i += 1) {
      const ex = exclusionsSq[i]!;
      const dx = x - ex.x;
      const dz = z - ex.z;
      if (dx * dx + dz * dz < ex.rSq) return true;
    }
    return false;
  };

  const sampleLocalSlope = (x: number, z: number): number => {
    const dx = (input.sampleElevation(x + slopeEps, z) - input.sampleElevation(x - slopeEps, z)) / (2 * slopeEps);
    const dz = (input.sampleElevation(x, z + slopeEps) - input.sampleElevation(x, z - slopeEps)) / (2 * slopeEps);
    return Math.hypot(dx, dz);
  };

  const isStrictValidTreeSpot = (x: number, z: number): { readonly ok: boolean; readonly slope: number; readonly elev: number } => {
    const elev = input.sampleElevation(x, z);
    if (elev < minElev || elev > maxElev) return { ok: false, slope: 0, elev };
    if (input.isWaterOrBuffer(x, z, waterBuf)) return { ok: false, slope: 0, elev };
    if (isBlockedByExclusion(x, z)) return { ok: false, slope: 0, elev };
    const slope = sampleLocalSlope(x, z);
    if (slope > maxSlope) return { ok: false, slope, elev };
    const roadHit = queryNearestWorldRoad(input.roadNetwork, x, z);
    if (roadHit.distance < roadHit.halfWidth + roadBuf) return { ok: false, slope, elev };
    return { ok: true, slope, elev };
  };

  const trees: WorldTreeScatterItem<TKind>[] = [];
  const shrubs: WorldShrubScatterItem[] = [];
  const boulders: WorldBoulderScatterItem[] = [];
  const trunkGrid = new TrunkSpacingGrid(4.0);
  const reachSq = input.reachWu * input.reachWu;

  // 1) Roadside tree avenues & hedgerows along imperial_trade & realm_road segments within camera reach.
  const maxRoadside = Math.min(Math.floor(input.maxTrees * 0.14), 220);
  for (let ri = 0; ri < input.roadNetwork.roads.length && trees.length < maxRoadside; ri += 1) {
    const road = input.roadNetwork.roads[ri]!;
    if (road.tier === 'village_track') continue;
    if (
      input.cameraX < road.minX - input.reachWu ||
      input.cameraX > road.maxX + input.reachWu ||
      input.cameraZ < road.minZ - input.reachWu ||
      input.cameraZ > road.maxZ + input.reachWu
    ) {
      continue;
    }
    const pts = road.points;
    const roadHalfW = road.widthWu * 0.5;
    for (let s = 0; s + 1 < pts.length && trees.length < maxRoadside; s += 1) {
      const a = pts[s]!;
      const b = pts[s + 1]!;
      const segDx = b[0] - a[0];
      const segDz = b[1] - a[1];
      const segLen = Math.hypot(segDx, segDz);
      if (segLen < 3) continue;
      const nx = -segDz / segLen;
      const nz = segDx / segLen;
      const steps = Math.max(1, Math.floor(segLen / 11));
      for (let k = 0; k < steps && trees.length < maxRoadside; k += 1) {
        const f = (k + 0.5) / steps;
        const mx = a[0] + segDx * f;
        const mz = a[1] + segDz * f;
        if ((mx - input.cameraX) ** 2 + (mz - input.cameraZ) ** 2 > reachSq) continue;
        const rSeed = hash2(Math.round(mx), Math.round(mz), 201 + ri * 7 + k);
        if (rSeed < 0.34) continue;
        const side = (s + k) % 2 === 0 ? 1 : -1;
        const offset = roadHalfW + roadBuf + 1.45 + hash2(Math.round(mx), Math.round(mz), 307 + k) * 1.9;
        const wx = mx + nx * side * offset;
        const wz = mz + nz * side * offset;
        const check = isStrictValidTreeSpot(wx, wz);
        if (!check.ok || check.slope > 0.24 || isInsideFarmland(input.roadNetwork.farmlands, wx, wz)) continue;
        const minSpacing = 4.6;
        if (!trunkGrid.canPlace(wx, wz, minSpacing)) continue;
        trunkGrid.insert(wx, wz, minSpacing);
        const biome = input.sampleBiomeCode(wx, wz);
        const kind = input.resolveTreeKind(wx, wz, hash2(Math.round(wx), Math.round(wz), 409), biome);
        trees.push({
          id: `rs:${ri}:${s}:${k}`,
          x: wx,
          z: wz,
          kind,
          scale: 0.88 + hash2(Math.round(wx), Math.round(wz), 419) * 0.44,
          zone: 'roadside',
        });
      }
    }
  }

  // 2) Radially sorted candidate cells around camera (zero NW bias) for stratified old-growth + feathered edges.
  const minCellX = Math.floor((input.cameraX - input.reachWu) / cellSize);
  const maxCellX = Math.ceil((input.cameraX + input.reachWu) / cellSize);
  const minCellZ = Math.floor((input.cameraZ - input.reachWu) / cellSize);
  const maxCellZ = Math.ceil((input.cameraZ + input.reachWu) / cellSize);

  const cells: Array<{ gx: number; gz: number; baseX: number; baseZ: number; dSq: number }> = [];
  for (let gz = minCellZ; gz <= maxCellZ; gz += 1) {
    for (let gx = minCellX; gx <= maxCellX; gx += 1) {
      const baseX = (gx + 0.5) * cellSize;
      const baseZ = (gz + 0.5) * cellSize;
      const dSq = (baseX - input.cameraX) ** 2 + (baseZ - input.cameraZ) ** 2;
      if (dSq <= reachSq) cells.push({ gx, gz, baseX, baseZ, dSq });
    }
  }
  cells.sort((a, b) => a.dSq - b.dSq);

  const shrubVariants: readonly WorldShrubVariant[] = ['fern', 'bush', 'heather', 'reed'];

  for (let c = 0; c < cells.length && trees.length < input.maxTrees; c += 1) {
    const { gx, gz, baseX, baseZ } = cells[c]!;
    const biome = input.sampleBiomeCode(baseX, baseZ);
    const cellDensity = canopyDensityFn(baseX, baseZ, biome);
    if (cellDensity <= 0.22) continue;

    const isCoreCell = cellDensity > 0.62;
    const targetAttempts = isCoreCell
      ? 4 + Math.floor(hash2(gx, gz, 1) * 4)
      : 1 + Math.floor(hash2(gx, gz, 2) * 3);

    for (let k = 0; k < targetAttempts && trees.length < input.maxTrees; k += 1) {
      const wx = baseX + (hash2(gx, gz, 10 + k * 5) - 0.5) * cellSize * 0.92;
      const wz = baseZ + (hash2(gx, gz, 11 + k * 5) - 0.5) * cellSize * 0.92;
      const localBiome = input.sampleBiomeCode(wx, wz);
      const density = canopyDensityFn(wx, wz, localBiome);
      if (density <= 0.26) continue;
      if (isInsideFarmland(input.roadNetwork.farmlands, wx, wz)) continue;

      const check = isStrictValidTreeSpot(wx, wz);
      if (!check.ok) continue;

      const isCore = density > 0.62;
      const minSpacing = isCore ? 3.85 : 2.55;
      if (!trunkGrid.canPlace(wx, wz, minSpacing)) continue;
      trunkGrid.insert(wx, wz, minSpacing);

      const scaleRand = hash2(gx, gz, 12 + k * 5);
      const edgeT = Math.max(0, Math.min(1, (density - 0.26) / 0.36));
      const scale = isCore
        ? 1.45 + scaleRand * 0.90
        : 0.55 + (edgeT * 0.24 + scaleRand * 0.16);
      const kind = input.resolveTreeKind(wx, wz, hash2(gx, gz, 13 + k * 5), localBiome);
      trees.push({
        id: `eco:${gx}:${gz}:${k}`,
        x: wx,
        z: wz,
        kind,
        scale,
        zone: isCore ? 'core' : 'edge',
      });

      if (!isCore && shrubs.length < maxShrubs && hash2(gx, gz, 14 + k * 5) > 0.35) {
        const sAng = hash2(gx, gz, 80 + k) * Math.PI * 2;
        const sRad = 1.6 + hash2(gx, gz, 90 + k) * 2.2;
        const sx = wx + Math.cos(sAng) * sRad;
        const sz = wz + Math.sin(sAng) * sRad;
        const sCheck = isStrictValidTreeSpot(sx, sz);
        if (sCheck.ok && !isInsideFarmland(input.roadNetwork.farmlands, sx, sz)) {
          const variant =
            sCheck.elev < 1.8 ? 'reed' : shrubVariants[Math.floor(hash2(gx, gz, 100 + k) * 3)]!;
          shrubs.push({
            id: `sh:${gx}:${gz}:${k}`,
            x: sx,
            z: sz,
            scale: 0.55 + hash2(gx, gz, 110 + k) * 0.65,
            variant,
          });
        }
      }
      if (!isCore && boulders.length < maxBoulders && check.slope > 0.14 && hash2(gx, gz, 120 + k) > 0.68) {
        const bx = wx + (hash2(gx, gz, 130 + k) - 0.5) * 3.0;
        const bz = wz + (hash2(gx, gz, 140 + k) - 0.5) * 3.0;
        const bCheck = isStrictValidTreeSpot(bx, bz);
        if (bCheck.ok && !isInsideFarmland(input.roadNetwork.farmlands, bx, bz)) {
          boulders.push({
            id: `bd:${gx}:${gz}:${k}`,
            x: bx,
            z: bz,
            scale: 0.65 + hash2(gx, gz, 150 + k) * 0.85,
            variant: bCheck.slope > 0.24 ? 'scree' : 'mossy',
          });
        }
      }
    }
  }

  return { trees, shrubs, boulders };
}
