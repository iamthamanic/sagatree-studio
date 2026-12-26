/**
 * atlas-three-scene — Productive Three.js scene builder (ATL3 R02/G01/D01/I01).
 * Location: src/infrastructure/world/atlas-three/atlas-three-scene.ts
 *
 * Builds canonical meshes (1:1 ID parity with `UnifiedCanvasDoc` via
 * `buildAtlasProductGeometryPlan`), smooth biome-blended heightfield terrain,
 * multi-variant procedural buildings (3 roof shapes × 3 materials + cutaway),
 * multi-silhouette trees/mountains, instanced door frames, and deterministic
 * suggestive scenery scatter (`buildAtlasSceneScatter`) via `InstancedMesh`.
 */
import * as THREE from 'three';
import {
  ATLAS_HEIGHTFIELD_FORMAT, ATLAS_HEIGHTFIELD_VERSION, buildAtlasProductGeometryPlan, buildAtlasSceneScatter,
  computeSlopeFoundationDrop, computeSlopeSink, evaluateAtlasTerrainMaterialBlend, floorElevationY,
  hashAtlasFeatureSeed, pointInPolygon, resolveAtlasGeometryLodTier, resolveAtlasMaterialVariant,
  resolveDocFloors, resolveHouseArchitecturalVariant, resolveRockFamily, resolveVegetationFamily,
  sampleAtlasBiomeBlend, sampleHeightfield, type AtlasBiomeBlendSample, type AtlasDungeonMaterialVariant,
  type AtlasFogOfWarState, type AtlasGeometryLodTier, type AtlasGraphicsPresetId, type AtlasHeightfield,
  type AtlasMapScale, type AtlasProductGeometryPrimitive, type AtlasScatterKind, type AtlasTerrainMaterialVariant,
  type UnifiedCanvasDoc,
} from '../../../domains/world/atlas';
import type { AtlasPbrKind } from './pbr-textures';
import { emitAtlasThreeDoorLeaf, emitAtlasThreeTokens } from './atlas-three-play-objects';
import { emitAtlasPrefabGeometry } from './atlas-three-prefabs';
import {
  ATLAS_THREE_SURFACES, AtlasThreeGeoBuilder, UNIT_BOX, atlasThreeFloorSurface,
  composeMatrix, hashId, resolveDungeonSurfaceKeys, type AtlasThreeAoDisc,
  type AtlasThreeContentBounds, type AtlasThreeLook, type AtlasThreeScatterBatch, type AtlasThreeScenePlan,
  type AtlasThreeSurfaceKey, type AtlasThreeSurfaceSpec, type BuildAtlasThreeSceneOptions, type SharedWorldTerrainBinding,
} from './atlas-three-scene-surfaces';
import {
  blendTerrainVertexColor, buildBlendedTerrain, buildRibbon, createGableRoofGeometry,
  createGambrelRoofGeometry, distPointToSeg, fbm2D, hash2D,
  terrainColorAt, terrainStride, valueNoise2D, wallBox,
} from './atlas-three-scene-terrain';
import { emitCanonicalProp, emitMacroLandmarkMarker } from './atlas-three-scene-props';

export {
  ATLAS_THREE_SURFACES, AtlasThreeGeoBuilder, atlasThreeFloorSurface, resolveDungeonSurfaceKeys,
  type AtlasThreeAoDisc, type AtlasThreeContentBounds, type AtlasThreeLook, type AtlasThreeScatterBatch,
  type AtlasThreeScenePlan, type AtlasThreeSurfaceKey, type AtlasThreeSurfaceSpec, type BuildAtlasThreeSceneOptions,
  type SharedWorldTerrainBinding,
} from './atlas-three-scene-surfaces';
export { blendTerrainVertexColor, terrainColorAt } from './atlas-three-scene-terrain';
export { buildAtlasScatterGeometry, scatterKindHasTierGeometry } from './atlas-three-scene-scatter';

function synthesizeWorldReliefHeightfield(
  doc: UnifiedCanvasDoc,
  seedStr: string,
): AtlasHeightfield | null {
  const landRooms = doc.rooms.filter(
    (r) => r.id !== 'w.ocean' && r.id !== 'g.ocean' && r.material !== 'wasser',
  );
  if (landRooms.length === 0) return null;

  const lakeRooms = doc.rooms.filter(
    (r) => r.id !== 'w.ocean' && r.id !== 'g.ocean' && r.material === 'wasser',
  );
  const riverStrokes = doc.strokes.filter((s) => s.material === 'wasser');
  const ridgeStrokes = doc.strokes.filter((s) => s.material === 'stein');
  const buildings = doc.objects.filter((o) => o.type === 'haus' || o.type === 'turm');

  const toPoly = (r: UnifiedCanvasDoc['rooms'][number]): readonly (readonly [number, number])[] =>
    r.points && r.points.length >= 3
      ? r.points
      : [
        [r.x, r.y],
        [r.x + r.w, r.y],
        [r.x + r.w, r.y + r.h],
        [r.x, r.y + r.h],
      ];

  const landPolys = landRooms.map((r) => ({
    material: r.material,
    pts: toPoly(r),
  }));
  const lakePolys = lakeRooms.map((r) => toPoly(r));

  const seed = hashId(seedStr);
  const cols = 81;
  const rows = 81;
  const cellSize = 1000 / (cols - 1);
  const rawH = new Float32Array(cols * rows);

  for (let r = 0; r < rows; r += 1) {
    const z = r * cellSize;
    for (let c = 0; c < cols; c += 1) {
      const x = c * cellSize;
      // Subtle organic coastline warp so straight polygon edges read as natural bays & capes.
      const wx = x + (fbm2D(x * 0.0085, z * 0.0085, seed + 17) - 0.5) * 34;
      const wz = z + (fbm2D(x * 0.0085 + 19, z * 0.0085 + 11, seed + 53) - 0.5) * 34;

      let mat: string | null = null;
      for (const lp of landPolys) {
        if (pointInPolygon(wx, wz, lp.pts)) {
          mat = lp.material;
        }
      }
      const inLake = lakePolys.some((lp) => pointInPolygon(wx, wz, lp));
      const idx = r * cols + c;
      if (!mat || inLake) {
        rawH[idx] = inLake ? -3.4 : -7.5;
        continue;
      }
      const n = fbm2D(x * 0.011, z * 0.011, seed);
      const ridge = 1 - Math.abs(fbm2D(x * 0.017 + 7, z * 0.017 - 5, seed + 99) * 2 - 1);
      if (mat === 'sand') {
        rawH[idx] = 1.9 + n * 3.8;
      } else if (mat === 'stein') {
        rawH[idx] = 20 + n * 16 + ridge * ridge * 24;
      } else if (mat === 'erde') {
        rawH[idx] = 10.5 + n * 13 + ridge * 6;
      } else if (mat === 'holz') {
        rawH[idx] = 7.5 + n * 9;
      } else if (mat === 'pflaster') {
        rawH[idx] = 5.2 + n * 1.2;
      } else {
        rawH[idx] = 4.8 + n * 9.5 + ridge * 3.2;
      }
    }
  }

  // Smooth coastline shelves & biome transitions (2 quick box-filter passes).
  const smooth = new Float32Array(rawH);
  const tmp = new Float32Array(rawH.length);
  for (let pass = 0; pass < 2; pass += 1) {
    for (let r = 0; r < rows; r += 1) {
      for (let c = 0; c < cols; c += 1) {
        let acc = 0;
        let weight = 0;
        for (let dr = -1; dr <= 1; dr += 1) {
          const rr = Math.max(0, Math.min(rows - 1, r + dr));
          for (let dc = -1; dc <= 1; dc += 1) {
            const cc = Math.max(0, Math.min(cols - 1, c + dc));
            const w = dr === 0 && dc === 0 ? 4 : dr === 0 || dc === 0 ? 2 : 1;
            acc += smooth[rr * cols + cc]! * w;
            weight += w;
          }
        }
        tmp[r * cols + c] = acc / weight;
      }
    }
    smooth.set(tmp);
  }

  // Apply mountain ridges, carved river valleys, and flat settlement plateaus.
  const heights: number[] = new Array(cols * rows);
  for (let r = 0; r < rows; r += 1) {
    const z = r * cellSize;
    for (let c = 0; c < cols; c += 1) {
      const x = c * cellSize;
      const idx = r * cols + c;
      let h = smooth[idx]!;

      for (const rs of ridgeStrokes) {
        let bestD = Infinity;
        for (let i = 0; i + 1 < rs.points.length; i += 1) {
          const a = rs.points[i]!;
          const b = rs.points[i + 1]!;
          bestD = Math.min(bestD, distPointToSeg(x, z, a[0], a[1], b[0], b[1]));
        }
        const spanR = Math.max(42, rs.width * 3.8);
        if (bestD < spanR) {
          const t = 1 - bestD / spanR;
          const peakNoise = 0.72 + fbm2D(x * 0.025, z * 0.025, seed + 211) * 0.6;
          h = Math.max(h, h + t * t * 30 * peakNoise);
        }
      }

      for (const rv of riverStrokes) {
        let bestD = Infinity;
        for (let i = 0; i + 1 < rv.points.length; i += 1) {
          const a = rv.points[i]!;
          const b = rv.points[i + 1]!;
          bestD = Math.min(bestD, distPointToSeg(x, z, a[0], a[1], b[0], b[1]));
        }
        const riverW = Math.max(12, rv.width * 1.45);
        if (bestD < riverW * 2.2) {
          const t = Math.max(0, 1 - bestD / (riverW * 2.2));
          h = h * (1 - t * t) + -2.2 * (t * t);
        }
      }

      for (const b of buildings) {
        const d = Math.hypot(x - b.x, z - b.y);
        const flatR = Math.max(26, b.size * 54);
        if (d < flatR && h > 1.2) {
          const t = 1 - d / flatR;
          const target = Math.min(11, Math.max(4.5, h * 0.75));
          h = h * (1 - t * 0.55) + target * (t * 0.55);
        }
      }

      // Smoothly taper outer 5% edge underwater so zero rectangular seam ever appears in the infinite ocean.
      const edgeDist = Math.min(x, 1000 - x, z, 1000 - z);
      if (edgeDist < 55) {
        const et = Math.max(0, edgeDist / 55);
        const smoothEdge = et * et * (3 - 2 * et);
        h = -13 * (1 - smoothEdge) + h * smoothEdge;
      }

      heights[idx] = Math.round(h * 10) / 10;
    }
  }

  return {
    format: ATLAS_HEIGHTFIELD_FORMAT,
    version: ATLAS_HEIGHTFIELD_VERSION,
    assetRef: { kind: 'inline', version: ATLAS_HEIGHTFIELD_VERSION },
    originX: 0,
    originZ: 0,
    cellSize,
    cols,
    rows,
    heights,
    waterLevel: 0,
  };
}

export function buildAtlasThreeScenePlan(
  doc: UnifiedCanvasDoc,
  opts: BuildAtlasThreeSceneOptions,
): AtlasThreeScenePlan {
  const plan = buildAtlasProductGeometryPlan(doc, { mapScale: opts.mapScale });
  const builders = new Map<AtlasThreeSurfaceKey, AtlasThreeGeoBuilder>();
  const midDetailBuilders = new Map<AtlasThreeSurfaceKey, AtlasThreeGeoBuilder>();
  const nearDetailBuilders = new Map<AtlasThreeSurfaceKey, AtlasThreeGeoBuilder>();
  const initialLodTier = resolveAtlasGeometryLodTier(opts.span, opts.mapScale, opts.presetId);
  const ensureBuilder = (
    map: Map<AtlasThreeSurfaceKey, AtlasThreeGeoBuilder>,
    k: AtlasThreeSurfaceKey,
  ): AtlasThreeGeoBuilder => {
    let b = map.get(k);
    if (!b) {
      b = new AtlasThreeGeoBuilder(ATLAS_THREE_SURFACES[k].tile);
      map.set(k, b);
    }
    return b;
  };
  const get = (k: AtlasThreeSurfaceKey): AtlasThreeGeoBuilder => ensureBuilder(builders, k);
  const getMid = (k: AtlasThreeSurfaceKey): AtlasThreeGeoBuilder =>
    ensureBuilder(midDetailBuilders, k);
  const getNear = (k: AtlasThreeSurfaceKey): AtlasThreeGeoBuilder =>
    ensureBuilder(nearDetailBuilders, k);
  const water = new AtlasThreeGeoBuilder(56);
  const ids = new Set<string>();
  const torches: { id: string; position: THREE.Vector3; radius: number }[] = [];
  const aoDiscs: AtlasThreeAoDisc[] = [];
  const smokePoints: THREE.Vector3[] = [];
  const mistPoints: { position: THREE.Vector3; scale: number }[] = [];
  const doorInstances: { matrices: THREE.Matrix4[]; ids: string[] } = { matrices: [], ids: [] };
  const up = new THREE.Vector3(0, 1, 0);

  // Phase 1.3: When shared world terrain is active on outdoor Multi-Map maps, sample
  // directly from the ONE chunked world heightfield and NEVER build a per-map terrain mesh!
  const hasAuthoredElevation = Boolean(doc.heightfield && !doc.heightfield.biomeOnly);
  const sharedTerrain = opts.look === 'outdoor' ? opts.sharedWorldTerrain ?? null : null;
  const syntheticRelief =
    !sharedTerrain && opts.look === 'outdoor' && !hasAuthoredElevation && doc.layers.terrain !== false
      ? synthesizeWorldReliefHeightfield(doc, opts.seed)
      : null;
  const activeTerrainHf = sharedTerrain
    ? null
    : hasAuthoredElevation
      ? doc.heightfield!
      : opts.look === 'outdoor'
        ? (syntheticRelief ?? doc.heightfield ?? null)
        : null;
  const activeBiomeHf = doc.heightfield?.biomeMask ? doc.heightfield : activeTerrainHf;
  const waterLevel = sharedTerrain
    ? sharedTerrain.waterLevel
    : activeTerrainHf
      ? activeTerrainHf.waterLevel
      : -0.52;
  const sampleGroundY = (x: number, z: number, fallback: number, clampMin = true): number => {
    if (sharedTerrain) {
      const [wx, wz] = sharedTerrain.mapToWorld(x, z);
      const worldY = sharedTerrain.sampleElevationWorld(wx, wz);
      if (!Number.isFinite(worldY)) return fallback;
      const safeScale = Math.max(1e-4, sharedTerrain.verticalScale);
      return (worldY - sharedTerrain.depthLiftY) / safeScale;
    }
    if (!activeTerrainHf) return fallback;
    const sampled = sampleHeightfield(activeTerrainHf, x, z);
    if (sampled === null || !Number.isFinite(sampled)) return fallback;
    if (!clampMin) return sampled;
    return syntheticRelief ? Math.max(0.2, sampled) : sampled > fallback ? sampled : fallback;
  };
  const terrainDrivenElevation =
    opts.look !== 'indoor' && Boolean(sharedTerrain || activeTerrainHf);

  // NOTE: Infinite ocean / infinite meadow / infinite dark cavern horizon surround is rendered
  // by AtlasThreeRuntime (camera-following 28k×28k plane + sky dome + FogExp2) so zero
  // rectangular edges ever appear when zooming out!

  const maxFloorLevel =
    typeof opts.activeFloorLevel === 'number' && Number.isFinite(opts.activeFloorLevel)
      ? Math.round(opts.activeFloorLevel)
      : null;
  const floorVisible = (lvl: number): boolean => {
    if (maxFloorLevel === null) return true;
    if (maxFloorLevel >= 0) return lvl >= 0 && lvl <= maxFloorLevel;
    return lvl === maxFloorLevel;
  };
  const dungeonKeys = opts.look === 'indoor' ? resolveDungeonSurfaceKeys(opts.seed) : null;

  const rooms = plan.primitives.filter(
    (q): q is Extract<AtlasProductGeometryPrimitive, { kind: 'area' | 'room' }> =>
      (q.kind === 'area' || q.kind === 'room') && floorVisible(q.floorLevel),
  );
  const dyR = Math.min(0.075, 0.3 / Math.max(1, rooms.length));
  const roomMaterial = new Map(doc.rooms.map((r) => [r.id, r.material] as const));
  rooms.forEach((rm, i) => {
    ids.add(rm.id);
    const matName = roomMaterial.get(rm.id);
    // Skip ocean backdrop polygons — handled seamlessly by the infinite camera-following surround.
    if (rm.id === 'g.ocean' || rm.id === 'w.ocean') {
      return;
    }
    // When shared chunked world terrain (or standalone suggestive relief) renders the ground,
    // skip landmass/biome polygons so zero stacked island slabs ever appear.
    // On settlement maps, preserve built architectural ground surfaces (`pflaster`, `holz`, `stein`)
    // such as paved plazas, timber docks/platforms, and stone courtyards!
    const isBuiltSettlementSurface =
      opts.mapScale === 'settlement' &&
      (matName === 'pflaster' || matName === 'holz' || matName === 'stein');
    const isIndoorRoom = opts.look === 'indoor' || opts.mapScale === 'interior';
    const keepOverlaySurface = matName === 'pflaster' || isBuiltSettlementSurface;
    if (terrainDrivenElevation && !keepOverlaySurface && !isIndoorRoom && rm.floorLevel <= 0) {
      return;
    }
    const cx = rm.points.reduce((a, p) => a + p[0], 0) / Math.max(1, rm.points.length);
    const cz = rm.points.reduce((a, p) => a + p[1], 0) / Math.max(1, rm.points.length);
    const baseY =
      terrainDrivenElevation && !isIndoorRoom && (keepOverlaySurface || rm.floorLevel > 0)
        ? sampleGroundY(cx, cz, 4.5) +
        (sharedTerrain
          ? (0.04 + i * 0.004) / Math.max(1e-4, sharedTerrain.verticalScale)
          : 0.38 + i * dyR)
        : -0.45 + i * dyR;
    const y = baseY + rm.floorElevationY;
    const rawSurface: AtlasThreeSurfaceKey | 'water' = atlasThreeFloorSurface(matName, opts.mapScale);
    const surface: AtlasThreeSurfaceKey | 'water' =
      dungeonKeys && rawSurface === 'floor-stone' ? dungeonKeys.floor : rawSurface;
    const b = surface === 'water' ? water : get(surface);
    for (const [ia, ib, ic] of rm.triangles) {
      const a = rm.points[ia];
      const c = rm.points[ib];
      const d = rm.points[ic];
      if (!a || !c || !d) continue;
      const va = new THREE.Vector3(a[0], y, a[1]);
      const vb = new THREE.Vector3(c[0], y, c[1]);
      const vc = new THREE.Vector3(d[0], y, d[1]);
      const n = new THREE.Vector3().subVectors(vb, va).cross(new THREE.Vector3().subVectors(vc, va));
      if (n.y >= 0) b.tri(va, vb, vc, rm.id, up);
      else b.tri(va, vc, vb, rm.id, up);
      if (rm.floorLevel > 0 && surface !== 'water') {
        const slabY = y - 1.4;
        const ua = new THREE.Vector3(a[0], slabY, a[1]);
        const ub = new THREE.Vector3(c[0], slabY, c[1]);
        const uc = new THREE.Vector3(d[0], slabY, d[1]);
        const down = new THREE.Vector3(0, -1, 0);
        if (n.y >= 0) get('wood-dark').tri(ua, uc, ub, rm.id, down);
        else get('wood-dark').tri(ua, ub, uc, rm.id, down);
      }
    }

    // V7/V8 Dornhain touch: stone village fountain, glowing corner lanterns, striped market stall & fences on plazas!
    if (opts.mapScale === 'settlement' && matName === 'pflaster' && opts.presetId !== 'lite') {
      const minX = Math.min(...rm.points.map((p) => p[0]));
      const maxX = Math.max(...rm.points.map((p) => p[0]));
      const minZ = Math.min(...rm.points.map((p) => p[1]));
      const maxZ = Math.max(...rm.points.map((p) => p[1]));
      if (maxX - minX >= 100 && maxZ - minZ >= 80) {
        const fx = (minX + maxX) * 0.5;
        const fz = (minZ + maxZ) * 0.5;
        const rimGeo = new THREE.CylinderGeometry(12, 13.8, 5, 14);
        get('wall').geometry(rimGeo, composeMatrix(fx, y + 2.5, fz, 1, 1, 1), '__fountain');
        rimGeo.dispose();
        const spireGeo = new THREE.CylinderGeometry(2.3, 3.8, 11.5, 8);
        get('wall').geometry(spireGeo, composeMatrix(fx, y + 5.7, fz, 1, 1, 1), '__fountain');
        spireGeo.dispose();
        const capGeo = new THREE.CylinderGeometry(5.8, 2.5, 2.6, 12);
        get('wall').geometry(capGeo, composeMatrix(fx, y + 10.2, fz, 1, 1, 1), '__fountain');
        capGeo.dispose();
        const poolGeo = new THREE.CylinderGeometry(10.2, 10.2, 0.7, 14);
        water.geometry(poolGeo, composeMatrix(fx, y + 4.3, fz, 1, 1, 1), '__fountain-water');
        poolGeo.dispose();
        aoDiscs.push({ x: fx, y: y + 0.14, z: fz, radius: 19 });

        // Warm medieval wooden street lanterns at plaza corners (V7/V8 evening magic!)
        const lampCorners: readonly [number, number][] = [
          [minX + 12, minZ + 12],
          [maxX - 12, minZ + 12],
          [minX + 12, maxZ - 12],
          [maxX - 12, maxZ - 12],
        ];
        for (let lc = 0; lc < lampCorners.length; lc += 1) {
          const [lx, lz] = lampCorners[lc]!;
          get('wood-dark').geometry(UNIT_BOX, composeMatrix(lx, y + 11, lz, 2.6, 22, 2.6), '__streetlamp');
          get('iron-dark').geometry(UNIT_BOX, composeMatrix(lx + 2.2, y + 21, lz, 6, 1.4, 1.8), '__streetlamp');
          get('flame').geometry(UNIT_BOX, composeMatrix(lx + 4.2, y + 19, lz, 3.2, 4, 3.2), '__streetlamp');
          torches.push({
            id: `__streetlamp-${lc}`,
            position: new THREE.Vector3(lx + 4.2, y + 19.5, lz),
            radius: 68,
          });
        }

        // Festive crimson & oak market stall tucked near the northeast plaza edge
        const sx = maxX - 30;
        const sz = minZ + 22;
        get('wood').geometry(UNIT_BOX, composeMatrix(sx, y + 5.5, sz, 24, 11, 12), '__market-stall');
        for (const px of [-11, 11]) {
          for (const pz of [-5, 5]) {
            get('wood-dark').geometry(UNIT_BOX, composeMatrix(sx + px, y + 13, sz + pz, 2, 16, 2), '__market-stall');
          }
        }
        get('fabric-crimson').geometry(UNIT_BOX, composeMatrix(sx, y + 21.5, sz, 28, 2.6, 16), '__market-stall');
        aoDiscs.push({ x: sx, y: y + 0.14, z: sz, radius: 18 });
      }
    }

    // Dungeon-Alchemist Interior Dressing: transform bare wooden/stone ground-floor rooms into rich cozy taverns!
    if (opts.mapScale === 'interior' && opts.presetId !== 'lite' && rm.floorLevel === 0) {
      const minX = Math.min(...rm.points.map((p) => p[0]));
      const maxX = Math.max(...rm.points.map((p) => p[0]));
      const minZ = Math.min(...rm.points.map((p) => p[1]));
      const maxZ = Math.max(...rm.points.map((p) => p[1]));
      const rw = maxX - minX;
      const rh = maxZ - minZ;

      // 1) Main wooden tavern hall: grand stone fireplace, crimson hearth rug, oak benches, bookshelves, wall sconces & entrance double door!
      if (matName === 'holz' && rw >= 180 && rh >= 160) {
        // Grand stone hearth fireplace on the east-north wall
        const hx = maxX - 18;
        const hz = minZ + rh * 0.48;
        get('wall-indoor').geometry(UNIT_BOX, composeMatrix(hx + 6, y + 16, hz, 24, 32, 64), '__hearth');
        get('iron-dark').geometry(UNIT_BOX, composeMatrix(hx - 2, y + 9, hz, 12, 17, 36), '__hearth');
        get('wood-dark').geometry(UNIT_BOX, composeMatrix(hx - 2, y + 21, hz, 18, 4, 72), '__hearth');
        get('wood-dark').geometry(UNIT_BOX, composeMatrix(hx - 4, y + 3, hz, 8, 5, 22), '__hearth-logs');
        get('flame').geometry(UNIT_BOX, composeMatrix(hx - 4, y + 8, hz, 7, 10, 20), '__hearth-fire');
        // Mantlepiece candles
        for (const mz of [-22, 22]) {
          get('gold-accent').geometry(UNIT_BOX, composeMatrix(hx - 4, y + 24, hz + mz, 3.5, 2, 3.5), '__hearth');
          get('plaster').geometry(UNIT_BOX, composeMatrix(hx - 4, y + 27.5, hz + mz, 2.2, 6, 2.2), '__hearth');
          get('flame').geometry(UNIT_BOX, composeMatrix(hx - 4, y + 31.5, hz + mz, 2.4, 3, 2.4), '__hearth');
        }
        torches.push({
          id: '__hearth-light',
          position: new THREE.Vector3(hx - 14, y + 18, hz),
          radius: 290,
        });

        // Cozy woven crimson-gold hearth rug in front of fireplace + central hall runner
        get('fabric-crimson').geometry(
          UNIT_BOX,
          composeMatrix(hx - 54, y + 0.7, hz, 64, 1.2, 92),
          '__tavern-rug',
        );
        get('fabric-crimson').geometry(
          UNIT_BOX,
          composeMatrix(minX + rw * 0.44, y + 0.65, maxZ - 64, 118, 1.1, 46),
          '__tavern-runner',
        );

        // Second cozy tavern booth (oak trestle table + dual wooden benches + glowing candle) in southeast corner
        const bx = maxX - 88;
        const bz = maxZ - 68;
        const boothClear = !doc.objects.some((o) => Math.hypot(o.x - bx, o.y - bz) < 75);
        if (boothClear) {
          get('wood').geometry(UNIT_BOX, composeMatrix(bx, y + 18, bz, 62, 4.5, 34), '__booth');
          get('wood-dark').geometry(UNIT_BOX, composeMatrix(bx - 22, y + 9, bz, 5, 18, 28), '__booth');
          get('wood-dark').geometry(UNIT_BOX, composeMatrix(bx + 22, y + 9, bz, 5, 18, 28), '__booth');
          get('wood').geometry(UNIT_BOX, composeMatrix(bx, y + 10.5, bz - 28, 56, 3.5, 12), '__booth');
          get('wood').geometry(UNIT_BOX, composeMatrix(bx, y + 10.5, bz + 28, 56, 3.5, 12), '__booth');
          get('gold-accent').geometry(UNIT_BOX, composeMatrix(bx + 12, y + 22.5, bz + 4, 4, 5, 4), '__booth');
          get('plaster').geometry(UNIT_BOX, composeMatrix(bx - 4, y + 23.5, bz, 2.4, 7, 2.4), '__booth');
          get('flame').geometry(UNIT_BOX, composeMatrix(bx - 4, y + 28, bz, 2.8, 3.4, 2.8), '__booth');
          torches.push({
            id: '__booth-candle',
            position: new THREE.Vector3(bx - 4, y + 30, bz),
            radius: 175,
          });
          aoDiscs.push({ x: bx, y: y + 0.14, z: bz, radius: 46 });
        }

        // Tall oak wall bookshelf / trophy cabinet along the north wall (east of bar)
        const sx = maxX - 96;
        const sz = minZ + 14;
        get('wood-dark').geometry(UNIT_BOX, composeMatrix(sx, y + 15, sz, 66, 30, 14), '__shelf');
        get('wood').geometry(UNIT_BOX, composeMatrix(sx, y + 8, sz + 3, 58, 2, 10), '__shelf');
        get('wood').geometry(UNIT_BOX, composeMatrix(sx, y + 17, sz + 3, 58, 2, 10), '__shelf');
        get('bottle-emerald').geometry(UNIT_BOX, composeMatrix(sx - 18, y + 12.5, sz + 3, 4.5, 8, 4.5), '__shelf');
        get('fabric-crimson').geometry(UNIT_BOX, composeMatrix(sx + 4, y + 12.5, sz + 3, 14, 7.5, 8), '__shelf');
        get('gold-accent').geometry(UNIT_BOX, composeMatrix(sx + 20, y + 21, sz + 3, 5, 6, 5), '__shelf');

        // Heavy carved oak tavern double entrance doors on south wall
        const dxDoor = minX + rw * 0.44;
        get('wood-dark').geometry(UNIT_BOX, composeMatrix(dxDoor, y + 13, maxZ - 3, 52, 26, 11), '__tavern-door');
        get('iron-dark').geometry(UNIT_BOX, composeMatrix(dxDoor, y + 8, maxZ - 8.5, 48, 2.2, 1.2), '__tavern-door');
        get('iron-dark').geometry(UNIT_BOX, composeMatrix(dxDoor, y + 19, maxZ - 8.5, 48, 2.2, 1.2), '__tavern-door');
        get('gold-accent').geometry(UNIT_BOX, composeMatrix(dxDoor - 4, y + 13, maxZ - 9, 2.4, 2.4, 2.4), '__tavern-door');
        get('gold-accent').geometry(UNIT_BOX, composeMatrix(dxDoor + 4, y + 13, maxZ - 9, 2.4, 2.4, 2.4), '__tavern-door');

        // Warm wrought-iron wall sconces around perimeter for rich golden-amber ambiance
        const sconces: readonly [number, number][] = [
          [minX + 12, minZ + rh * 0.52],
          [minX + 12, maxZ - 48],
          [minX + rw * 0.55, minZ + 12],
          [maxX - 48, maxZ - 12],
        ];
        for (let sc = 0; sc < sconces.length; sc += 1) {
          const [scx, scz] = sconces[sc]!;
          get('iron-dark').geometry(UNIT_BOX, composeMatrix(scx, y + 17, scz, 4, 8, 4), '__sconce');
          get('flame').geometry(UNIT_BOX, composeMatrix(scx, y + 22, scz, 3.6, 4.5, 3.6), '__sconce');
          torches.push({
            id: `__sconce-${sc}`,
            position: new THREE.Vector3(scx, y + 24, scz),
            radius: 195,
          });
        }
      }

      // 2) Tavern stone bar corner (e.g. `g.tav.bar`): carved L-shaped oak counter, tap kegs, bottle shelf & barstools!
      if (matName === 'stein' && rw >= 80 && rw <= 200 && rh >= 50 && rh <= 130) {
        const hasWoodHall = doc.rooms.some((r) => r.material === 'holz' && r.w >= 180);
        if (hasWoodHall) {
          // Main front bar counter along south edge + return along east edge
          get('wood-dark').geometry(UNIT_BOX, composeMatrix(minX + rw * 0.5, y + 10, maxZ - 6, rw - 8, 20, 14), '__bar-counter');
          get('wood').geometry(UNIT_BOX, composeMatrix(minX + rw * 0.5, y + 20.8, maxZ - 6, rw - 2, 3, 18), '__bar-counter');
          get('gold-accent').geometry(UNIT_BOX, composeMatrix(minX + rw * 0.5, y + 3.5, maxZ + 3, rw - 10, 1.8, 1.8), '__bar-counter');
          get('wood-dark').geometry(UNIT_BOX, composeMatrix(maxX - 6, y + 10, minZ + rh * 0.5, 14, 20, rh - 10), '__bar-counter');
          get('wood').geometry(UNIT_BOX, composeMatrix(maxX - 6, y + 20.8, minZ + rh * 0.5, 18, 3, rh - 4), '__bar-counter');

          // 3 brass-tapped ale kegs + emerald bottles along the back bar
          for (let k = 0; k < 3; k += 1) {
            const kx = minX + 26 + k * 34;
            const kz = minZ + 18;
            const kegGeo = new THREE.CylinderGeometry(8.5, 9, 18, 10);
            get('wood').geometry(kegGeo, composeMatrix(kx, y + 11, kz, 1, 1, 1), '__bar-keg');
            kegGeo.dispose();
            const hoopGeo = new THREE.CylinderGeometry(9.4, 9.4, 2, 10);
            get('iron-dark').geometry(hoopGeo, composeMatrix(kx, y + 16, kz, 1, 1, 1), '__bar-keg');
            hoopGeo.dispose();
            get('bottle-emerald').geometry(UNIT_BOX, composeMatrix(kx + 14, y + 25.5, maxZ - 6, 3.2, 8.5, 3.2), '__bar-bottle');
          }
          // 3 carved oak barstools along the front of the bar
          for (let s = 0; s < 3; s += 1) {
            const stx = minX + 28 + s * 38;
            const stz = maxZ + 18;
            const seatGeo = new THREE.CylinderGeometry(8, 8, 2.5, 10);
            get('wood').geometry(seatGeo, composeMatrix(stx, y + 14, stz, 1, 1, 1), '__barstool');
            seatGeo.dispose();
            const legGeo = new THREE.CylinderGeometry(2.4, 4.5, 13, 6);
            get('wood-dark').geometry(legGeo, composeMatrix(stx, y + 7, stz, 1, 1, 1), '__barstool');
            legGeo.dispose();
            aoDiscs.push({ x: stx, y: y + 0.14, z: stz, radius: 11 });
          }
          // Warm bar lantern
          get('gold-accent').geometry(UNIT_BOX, composeMatrix(maxX - 8, y + 25, maxZ - 6, 5, 6, 5), '__bar-lamp');
          get('flame').geometry(UNIT_BOX, composeMatrix(maxX - 8, y + 29, maxZ - 6, 3.5, 4, 3.5), '__bar-lamp');
          torches.push({
            id: '__bar-lantern',
            position: new THREE.Vector3(maxX - 8, y + 31, maxZ - 6),
            radius: 210,
          });
        }
      }
    }
  });

  if (doc.layers.roads !== false) {
    const paths = plan.primitives.filter(
      (q): q is Extract<AtlasProductGeometryPrimitive, { kind: 'path' }> =>
        q.kind === 'path' && floorVisible(q.floorLevel),
    );
    const dyS = Math.min(0.03, 0.12 / Math.max(1, paths.length));
    const strokeMaterial = new Map(doc.strokes.map((s) => [s.id, s.material] as const));
    const hideRoadWires = Boolean(opts.hideRoads);
    paths.forEach((pt, i) => {
      ids.add(pt.id);
      const matName = strokeMaterial.get(pt.id);
      // Rivers & mountain ridges are already sculpted directly into the suggestive 3D terrain!
      if (syntheticRelief && (matName === 'wasser' || matName === 'stein')) {
        return;
      }
      const surface = atlasThreeFloorSurface(matName, opts.mapScale);
      // Play mode: drop world path/border wire clutter; keep settlement streets + water.
      if (hideRoadWires && opts.mapScale !== 'settlement' && surface !== 'water') {
        return;
      }
      // World shared terrain: political stein borders are cartography, not 3D wire fences.
      if (sharedTerrain && opts.mapScale === 'world' && matName === 'stein') {
        return;
      }
      const isSharedMacroStroke = Boolean(sharedTerrain && opts.mapScale === 'world');
      const effectiveWidth = isSharedMacroStroke
        ? Math.min(pt.width, surface === 'water' ? 3.2 : 4.8)
        : pt.width;
      // Skip hairline strokes that read as debug wires even in edit mode.
      if (effectiveWidth < 2.4 && surface !== 'water') {
        return;
      }
      const lift = 0.55 + i * dyS;
      const strokeBaseY = -0.14 + i * dyS + pt.floorElevationY;
      buildRibbon(
        surface === 'water' ? water : get(surface),
        pt.points,
        effectiveWidth,
        strokeBaseY,
        pt.id,
        terrainDrivenElevation && pt.floorElevationY === 0
          ? (rx, rz) =>
            sampleGroundY(
              rx,
              rz,
              sharedTerrain ? 4.5 : hasAuthoredElevation ? 0 : 4.5,
              !hasAuthoredElevation,
            ) +
            (sharedTerrain
              ? (0.18 + i * 0.015) / Math.max(1e-4, sharedTerrain.verticalScale)
              : hasAuthoredElevation
                ? 0.38 + i * dyS
                : lift)
          : undefined,
      );
    });
  }

  const defaultWallH = opts.mapScale === 'interior' ? 24 : opts.mapScale === 'settlement' ? 9 : 4;
  const doorsByWall = new Map<string, Extract<AtlasProductGeometryPrimitive, { kind: 'door' }>[]>();
  for (const q of plan.primitives) {
    if (q.kind !== 'door' || !floorVisible(q.floorLevel)) continue;
    const list = doorsByWall.get(q.wallId) ?? [];
    list.push(q);
    doorsByWall.set(q.wallId, list);
  }
  const wallKey: AtlasThreeSurfaceKey = dungeonKeys ? dungeonKeys.wall : 'wall';
  for (const q of plan.primitives) {
    if (q.kind !== 'wall' || !floorVisible(q.floorLevel)) continue;
    ids.add(q.id);
    const wallH = typeof q.height === 'number' && q.height > 0 ? q.height : defaultWallH;
    const wallBaseY = -0.42 + q.floorElevationY;
    const dx = q.end[0] - q.start[0];
    const dz = q.end[1] - q.start[1];
    const length = Math.hypot(dx, dz);
    if (length < 0.02) continue;
    const thick = Math.max(0.4, q.width);
    const doors = (doorsByWall.get(q.id) ?? []).slice().sort((a, b) => a.t - b.t);
    const pt = (t: number): readonly [number, number] => [
      q.start[0] + dx * t,
      q.start[1] + dz * t,
    ];
    let cursor = 0;
    for (const dr of doors) {
      ids.add(dr.id);
      const half = Math.min(0.45, Math.max(0.2, dr.width) / (2 * length));
      const a = Math.max(cursor, dr.t - half);
      const b = Math.min(1, dr.t + half);
      if (a - cursor > 1e-3) wallBox(get(wallKey), pt(cursor), pt(a), thick, wallBaseY, wallH, q.id);
      const rot = Math.atan2(-dz, dx);
      const jambW = Math.max(0.25, thick * 0.45);
      const [mx, mz] = pt((a + b) / 2);
      const spanW = Math.max(0.2, (b - a) * length);

      if (dr.openingKind === 'window') {
        const sillH = wallH * 0.34;
        const winTop = wallH * 0.78;
        const lintelH = wallH - winTop;
        wallBox(get(wallKey), pt(a), pt(b), thick, wallBaseY, sillH, q.id);
        if (lintelH > 0.2) wallBox(get(wallKey), pt(a), pt(b), thick, wallBaseY + winTop, lintelH, q.id);
        const winH = winTop - sillH;
        const winCenterY = wallBaseY + sillH + winH * 0.5;
        get(opts.warmWindows ? 'window-warm' : 'window').geometry(
          UNIT_BOX,
          composeMatrix(mx, winCenterY, mz, spanW, winH * 0.88, Math.max(0.2, thick * 0.28), rot),
          dr.id,
        );
        get('wood-dark').geometry(
          UNIT_BOX,
          composeMatrix(mx, winCenterY, mz, jambW, winH, thick * 1.15, rot),
          dr.id,
        );
        get('wood-dark').geometry(
          UNIT_BOX,
          composeMatrix(mx, wallBaseY + sillH, mz, spanW + jambW, jambW, thick * 1.24, rot),
          dr.id,
        );
      } else {
        const doorH = dr.openingKind === 'arch' ? wallH * 0.84 : wallH * 0.72;
        const lintelH = wallH - doorH;
        if (lintelH > 0.2) wallBox(get(wallKey), pt(a), pt(b), thick, wallBaseY + doorH, lintelH, q.id);
        for (const endT of [a, b]) {
          const [jx, jz] = pt(endT);
          doorInstances.matrices.push(
            composeMatrix(jx, wallBaseY + doorH / 2, jz, jambW, doorH, thick * 1.18, rot),
          );
          doorInstances.ids.push(dr.id);
        }
        doorInstances.matrices.push(
          composeMatrix(mx, wallBaseY + doorH, mz, spanW, jambW, thick * 1.2, rot),
        );
        doorInstances.ids.push(dr.id);
        if (dr.openingKind === 'door') {
          const [hx, hz] = pt(a);
          emitAtlasThreeDoorLeaf(get, getMid, {
            id: dr.id,
            doorState: dr.doorState ?? 'closed',
            centerX: mx,
            centerZ: mz,
            hingeX: hx,
            hingeZ: hz,
            baseY: wallBaseY,
            doorH,
            spanW,
            thick,
            wallRotY: rot,
            presetId: opts.presetId,
            allowMid: opts.presetId !== 'lite',
          });
        }
      }
      cursor = Math.max(cursor, b);
    }
    if (1 - cursor > 1e-3) wallBox(get(wallKey), pt(cursor), pt(1), thick, wallBaseY, wallH, q.id);

    // Architectural interior detailing: oak wainscoting baseboard, beveled capstone & corner timber pilasters!
    if (opts.mapScale === 'interior' && opts.presetId !== 'lite') {
      const capKey: AtlasThreeSurfaceKey = doc.rooms.some((r) => r.material === 'holz') ? 'wood-dark' : 'rock';
      wallBox(get(capKey), q.start, q.end, thick * 1.24, wallBaseY + wallH, 1.8, '__wall-cap');
      wallBox(get(capKey), q.start, q.end, thick * 1.22, wallBaseY, 4.2, '__wall-base');
      const postCount = Math.max(2, Math.round(length / 95) + 1);
      for (let pi = 0; pi < postCount; pi += 1) {
        const [px, pz] = pt(pi / Math.max(1, postCount - 1));
        get(capKey).geometry(
          UNIT_BOX,
          composeMatrix(px, wallBaseY + wallH * 0.5, pz, thick * 1.45, wallH + 2.4, thick * 1.45),
          '__wall-pilaster',
        );
      }
    }
  }

  const objAngles = new Map(doc.objects.map((o) => [o.id, o.angle ?? 0] as const));
  const resolvedFloors = resolveDocFloors(doc);
  // Settlement outdoor must keep full fachwerk stamps even when localSpan is inflated by tiny world scale.
  const fullDetail =
    opts.presetId === 'high' || opts.span < 380 || opts.mapScale === 'settlement';
  const showCanonicalObjects =
    opts.mapScale === 'world' ? doc.layers.terrain !== false : doc.layers.objects !== false;
  if (showCanonicalObjects) {
    for (const q of plan.primitives) {
      if (q.kind !== 'prop' && q.kind !== 'building_footprint') continue;
      if (!floorVisible(q.floorLevel)) continue;
      if (sharedTerrain && opts.mapScale === 'world') {
        const [wx, wz] = sharedTerrain.mapToWorld(q.x, q.y);
        const worldElev = sharedTerrain.sampleElevationWorld(wx, wz);
        // Prevent legacy world-overview landmarks from floating in open deep ocean
        if (worldElev < sharedTerrain.waterLevel - 0.6) continue;
      }
      ids.add(q.id);
      const groundElevation = sampleGroundY(q.x, q.y, -0.35) + q.floorElevationY;
      if (sharedTerrain && opts.mapScale === 'world') {
        emitMacroLandmarkMarker(get, q, { groundElevation });
      } else {
        let stairRiseTotal: number | undefined;
        if (q.stamp === 'treppe' && !q.id.endsWith('-stair-top')) {
          const upperFloor = resolvedFloors.find((fl) => fl.level > q.floorLevel);
          if (upperFloor) {
            const span = floorElevationY(resolvedFloors, upperFloor.level) - q.floorElevationY;
            if (span > 1) stairRiseTotal = span;
          }
        }
        const propAngle = objAngles.get(q.id) ?? 0;
        const commonPropOpts = {
          presetId: opts.presetId,
          fullDetail,
          hideRoofs: Boolean(opts.hideRoofs),
          warmWindows: Boolean(opts.warmWindows),
          groundElevation,
          stairRiseTotal,
          sampleGroundY,
          sampleRawGroundY: (rx: number, rz: number, fallback: number) => sampleGroundY(rx, rz, fallback, false),
        };
        const handledByPrefab =
          q.prefab != null &&
          emitAtlasPrefabGeometry(
            get,
            getMid,
            getNear,
            q,
            q.prefab,
            propAngle,
            torches,
            aoDiscs,
            smokePoints,
            mistPoints,
            commonPropOpts,
          );
        if (!handledByPrefab) {
          emitCanonicalProp(get, getMid, getNear, q, propAngle, torches, aoDiscs, smokePoints, mistPoints, commonPropOpts);
        }
      }
    }
  }

  if (doc.tokens && doc.tokens.length > 0 && doc.layers.objects !== false) {
    emitAtlasThreeTokens(get, getMid, getNear, doc.tokens, ids, aoDiscs, {
      presetId: opts.presetId,
      fullDetail,
      sampleGroundY: (tx, tz, fb) => sampleGroundY(tx, tz, fb),
      floorElevationY: (fl) => floorElevationY(resolvedFloors, fl),
      floorVisible,
    });
  }

  const terrain =
    !sharedTerrain && doc.layers.terrain !== false && activeTerrainHf
      ? buildBlendedTerrain(
          activeTerrainHf,
          opts.span,
          activeBiomeHf?.biomeSeed ?? hashAtlasFeatureSeed(opts.seed),
          activeBiomeHf,
        )
      : null;

  // Suggestive scenery scatter (ATL3-D01 #1327) grouped by kind for InstancedMesh rendering.
  // On macro world/continent/country maps in continuous Shared World Space, skip giant macro
  // scatter trees/mountains completely so real 4-WE settlements never sit beside 40-WE macro props.
  const scatter =
    sharedTerrain && opts.mapScale === 'world'
      ? { format: 'atl3-d01-scatter-plan-v1' as const, seed: opts.seed, presetId: opts.presetId, maxBudget: 0, instances: [] }
      : buildAtlasSceneScatter({
          doc,
          seed: opts.seed,
          mapScale: opts.mapScale,
          presetId: opts.presetId,
          elevationSampler:
            sharedTerrain || activeTerrainHf ? (x, y) => sampleGroundY(x, y, 0, false) : undefined,
          exclusionRects: opts.exclusionRects,
          isPlayerView: opts.isPlayerView,
        });
  const scatterByGroup = new Map<string, {
    readonly kind: AtlasScatterKind;
    readonly minLodTier: AtlasGeometryLodTier;
    readonly matrices: THREE.Matrix4[];
  }>();
  for (const inst of scatter.instances) {
    const minLodTier = inst.minLodTier ?? 'far';
    const groupKey = `${inst.kind}|${minLodTier}`;
    let group = scatterByGroup.get(groupKey);
    if (!group) {
      group = { kind: inst.kind, minLodTier, matrices: [] };
      scatterByGroup.set(groupKey, group);
    }
    group.matrices.push(
      composeMatrix(
        inst.x,
        inst.elevation,
        inst.y,
        inst.scale,
        inst.scale,
        inst.scale,
        inst.rotationRad,
      ),
    );
    if (inst.kind === 'oak' || inst.kind === 'birch' || inst.kind === 'pine' || inst.kind === 'mountain') {
      aoDiscs.push({
        x: inst.x,
        y: inst.elevation + 0.14,
        z: inst.y,
        radius: inst.kind === 'mountain' ? inst.scale * 46 : inst.scale * 24,
      });
    }
    if (inst.kind === 'mountain' && mistPoints.length < 18) {
      mistPoints.push({
        position: new THREE.Vector3(inst.x, inst.elevation + inst.scale * 36, inst.y),
        scale: inst.scale * 72,
      });
    }
  }
  const scatterBatches: AtlasThreeScatterBatch[] = [];
  for (const group of scatterByGroup.values()) {
    if (group.matrices.length > 0) scatterBatches.push(group);
  }

  // Compute exact content bounding box so every map (e.g. Taverne at 200..600) frames dead-center!
  let minCX = Infinity;
  let maxCX = -Infinity;
  let minCZ = Infinity;
  let maxCZ = -Infinity;
  for (const r of doc.rooms) {
    if (r.id === 'w.ocean' || r.id === 'g.ocean') continue;
    const pts = r.points && r.points.length >= 3
      ? r.points
      : [
        [r.x, r.y],
        [r.x + r.w, r.y + r.h],
      ];
    for (const [px, pz] of pts) {
      if (px < minCX) minCX = px;
      if (px > maxCX) maxCX = px;
      if (pz < minCZ) minCZ = pz;
      if (pz > maxCZ) maxCZ = pz;
    }
  }
  for (const o of doc.objects) {
    if (o.x < minCX) minCX = o.x;
    if (o.x > maxCX) maxCX = o.x;
    if (o.y < minCZ) minCZ = o.y;
    if (o.y > maxCZ) maxCZ = o.y;
  }
  const hasBounds = Number.isFinite(minCX) && Number.isFinite(maxCX) && maxCX > minCX;
  const contentBounds: AtlasThreeContentBounds = hasBounds
    ? {
      centerX: (minCX + maxCX) * 0.5,
      centerZ: (minCZ + maxCZ) * 0.5,
      fitSpan:
        opts.mapScale === 'world'
          ? Math.max(360, Math.min(500, Math.max(maxCX - minCX, maxCZ - minCZ) * 0.54))
          : opts.mapScale === 'settlement'
            ? Math.max(175, Math.min(280, Math.max(maxCX - minCX, maxCZ - minCZ) * 0.58))
            : // Interior: prefer a room-scale frame (not the entire 0..1000 floor plate).
              Math.max(95, Math.min(165, Math.max(maxCX - minCX, maxCZ - minCZ) * 0.28)),
    }
    : {
      centerX: 500,
      centerZ: 500,
      fitSpan: opts.mapScale === 'world' ? 430 : opts.mapScale === 'settlement' ? 210 : 130,
    };

  const fogFloorLevel = opts.activeFloorLevel ?? 0;
  const maxVisibleFloorLevel =
    opts.activeFloorLevel !== null && opts.activeFloorLevel !== undefined
      ? opts.activeFloorLevel
      : Math.max(0, ...resolvedFloors.map((f) => f.level));
  const fogBaseY =
    opts.look === 'indoor' || fogFloorLevel !== 0 || maxVisibleFloorLevel > 0
      ? floorElevationY(resolvedFloors, maxVisibleFloorLevel) + 34
      : sampleGroundY(500, 500, 0) + 46;

  return {
    builders,
    midDetailBuilders,
    nearDetailBuilders,
    initialLodTier,
    water,
    terrain,
    waterLevel,
    contentBounds,
    doorInstances,
    scatterBatches,
    aoDiscs,
    smokePoints,
    mistPoints,
    torches,
    ids,
    look: opts.look,
    mapScale: opts.mapScale,
    ...(doc.fogOfWar?.enabled
      ? {
          fogOverlay: {
            fogOfWar: doc.fogOfWar,
            activeFloorLevel: fogFloorLevel,
            floorY: fogBaseY,
          },
        }
      : {}),
  };
}

