/**
 * atlas-three-scene-props — Macro landmark markers & canonical 3D prop/building geometry emitters.
 * Location: src/infrastructure/world/atlas-three/atlas-three-scene-props.ts
 */
import * as THREE from 'three';
import {
  computeSlopeFoundationDrop,
  computeSlopeSink,
  hashAtlasFeatureSeed,
  resolveAtlasPrefabInstanceParams,
  resolveHouseArchitecturalVariant,
  resolveRockFamily,
  resolveVegetationFamily,
  type AtlasGeometryLodTier,
  type AtlasProductGeometryPrimitive,
  type AtlasScatterExclusionRect,
} from '../../../domains/world/atlas';
import {
  UNIT_BOX,
  composeMatrix,
  hashId,
  type AtlasThreeAoDisc,
  type AtlasThreeGeoBuilder,
  type AtlasThreeLook,
  type AtlasThreeSurfaceKey,
} from './atlas-three-scene-surfaces';
import {
  createGableRoofGeometry,
  createGambrelRoofGeometry,
} from './atlas-three-scene-terrain';

type PropPrim = Extract<AtlasProductGeometryPrimitive, { kind: 'prop' | 'building_footprint' }>;

/**
 * Scale-aware cartographic macro landmark abstraction for overview maps (`depth 1..3`)
 * in continuous Shared World Space: renders a compact, low-profile medallion marker instead
 * of giant 34-WE physical houses or 50-WE trees next to real local 4-WE settlements.
 */
function emitMacroLandmarkMarker(
  get: (k: AtlasThreeSurfaceKey) => AtlasThreeGeoBuilder,
  p: PropPrim,
  opts: { readonly groundElevation: number },
): void {
  const x = p.x;
  const z = p.y;
  const elev = Number.isFinite(p.elevation) && p.elevation !== 0 ? p.elevation : opts.groundElevation;
  const id = p.id;
  const isFortress = p.stamp === 'turm' || p.stamp === 'fels';
  const radius = isFortress ? 4.8 : p.stamp === 'haus' ? 5.6 : 3.6;
  const height = isFortress ? 2.6 : p.stamp === 'haus' ? 1.8 : 1.3;

  // Low circular stone base disc + subtle brass/slate cartographic cap
  const baseGeo = new THREE.CylinderGeometry(radius * 0.92, radius * 1.12, height * 0.55, 12);
  get('wall').geometry(
    baseGeo,
    composeMatrix(x, elev + height * 0.275, z, 1, 1, 1),
    id,
  );
  baseGeo.dispose();

  const capKey: AtlasThreeSurfaceKey =
    p.stamp === 'turm' ? 'roof-slate' : p.stamp === 'haus' ? 'gold-accent' : 'rock';
  const capGeo = isFortress
    ? new THREE.ConeGeometry(radius * 0.62, height * 0.95, 8)
    : new THREE.CylinderGeometry(radius * 0.58, radius * 0.72, height * 0.48, 12);
  get(capKey).geometry(
    capGeo,
    composeMatrix(x, elev + height * (isFortress ? 0.98 : 0.74), z, 1, 1, 1),
    id,
  );
  capGeo.dispose();
}

function emitCanonicalProp(
  get: (k: AtlasThreeSurfaceKey) => AtlasThreeGeoBuilder,
  getMid: (k: AtlasThreeSurfaceKey) => AtlasThreeGeoBuilder,
  getNear: (k: AtlasThreeSurfaceKey) => AtlasThreeGeoBuilder,
  p: PropPrim,
  angleDeg: number,
  torches: { id: string; position: THREE.Vector3; radius: number }[],
  aoDiscs: AtlasThreeAoDisc[],
  smokePoints: THREE.Vector3[],
  mistPoints: { position: THREE.Vector3; scale: number }[],
  opts: {
    readonly fullDetail: boolean;
    readonly hideRoofs: boolean;
    readonly warmWindows: boolean;
    readonly groundElevation: number;
    readonly stairRiseTotal?: number;
    readonly sampleGroundY: (x: number, z: number, fallback: number) => number;
    readonly sampleRawGroundY?: (x: number, z: number, fallback: number) => number;
  },
): void {
  const u = Math.min(40, Math.max(0.01, p.size || 1));
  const H = p.height > 0 ? Math.min(10, Math.max(0.1, p.height)) : 1;
  const x = p.x;
  const z = p.y;
  const elev = Number.isFinite(p.elevation) && p.elevation !== 0 ? p.elevation : opts.groundElevation;
  const id = p.id;
  const rotY = (angleDeg * Math.PI) / 180;
  const cosR = Math.cos(rotY);
  const sinR = Math.sin(rotY);
  const sampleAtLocal = (lx: number, lz: number): number =>
    (opts.sampleRawGroundY ?? opts.sampleGroundY)(x + lx * cosR + lz * sinR, z - lx * sinR + lz * cosR, elev);
  const rootM = new THREE.Matrix4().compose(
    new THREE.Vector3(x, elev, z),
    new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), rotY),
    new THREE.Vector3(1, 1, 1),
  );
  const emitBoxTo = (
    target: (k: AtlasThreeSurfaceKey) => AtlasThreeGeoBuilder,
    k: AtlasThreeSurfaceKey,
    lx: number,
    ly: number,
    lz: number,
    sx: number,
    sy: number,
    sz: number,
    localRotY = 0,
  ): void => {
    const m = rootM.clone().multiply(composeMatrix(lx, ly, lz, sx, sy, sz, localRotY));
    target(k).geometry(UNIT_BOX, m, id);
  };
  const emitGeoTo = (
    target: (k: AtlasThreeSurfaceKey) => AtlasThreeGeoBuilder,
    k: AtlasThreeSurfaceKey,
    geo: THREE.BufferGeometry,
    lx: number,
    ly: number,
    lz: number,
    sx = 1,
    sy = 1,
    sz = 1,
    localRotY = 0,
  ): void => {
    const m = rootM.clone().multiply(composeMatrix(lx, ly, lz, sx, sy, sz, localRotY));
    target(k).geometry(geo, m, id);
    geo.dispose();
  };
  const localBox = (
    k: AtlasThreeSurfaceKey,
    lx: number,
    ly: number,
    lz: number,
    sx: number,
    sy: number,
    sz: number,
    localRotY = 0,
  ): void => emitBoxTo(get, k, lx, ly, lz, sx, sy, sz, localRotY);
  const localGeo = (
    k: AtlasThreeSurfaceKey,
    geo: THREE.BufferGeometry,
    lx: number,
    ly: number,
    lz: number,
    sx = 1,
    sy = 1,
    sz = 1,
    localRotY = 0,
  ): void => emitGeoTo(get, k, geo, lx, ly, lz, sx, sy, sz, localRotY);

  const hHash = hashId(id);

  switch (p.stamp) {
    case 'baum':
    case 'tanne': {
      const s = p.stamp === 'tanne' ? 58 : 64;
      const jitter = 0.88 + ((hHash % 25) / 100);
      const sc = s * u * jitter;
      const vegFamily = resolveVegetationFamily(p.stamp, id);
      const sink = computeSlopeSink(elev, [
        sampleAtLocal(-sc * 0.35, -sc * 0.35),
        sampleAtLocal(sc * 0.35, -sc * 0.35),
        sampleAtLocal(-sc * 0.35, sc * 0.35),
        sampleAtLocal(sc * 0.35, sc * 0.35),
      ]);
      const baseOff = -sink;
      const isBirch = vegFamily === 'deciduous-birch';
      localGeo(
        isBirch ? 'bark-birch' : 'wood-dark',
        new THREE.CylinderGeometry(0.055 * sc, 0.12 * sc, 0.36 * sc + sink, 6),
        0,
        (0.17 * sc + baseOff * 0.5),
        0,
      );
      if (vegFamily === 'conifer') {
        localGeo('leaf-pine', new THREE.ConeGeometry(0.58 * sc, 0.88 * sc, 7), 0, baseOff + 0.58 * sc, 0);
        localGeo('leaf-pine', new THREE.ConeGeometry(0.46 * sc, 0.8 * sc, 7), 0, baseOff + 0.94 * sc, 0);
        emitGeoTo(getMid, 'leaf-pine', new THREE.ConeGeometry(0.32 * sc, 0.66 * sc, 6), 0, baseOff + 1.26 * sc, 0);
        emitGeoTo(getNear, 'leaf-sun', new THREE.ConeGeometry(0.18 * sc, 0.44 * sc, 5), 0, baseOff + 1.54 * sc, 0);
        emitGeoTo(
          getNear,
          'wood-dark',
          new THREE.CylinderGeometry(0.13 * sc, 0.2 * sc, 0.1 * sc, 6),
          0,
          baseOff + 0.04 * sc,
          0,
        );
      } else {
        const leafKey: AtlasThreeSurfaceKey = isBirch ? 'leaf-birch' : 'leaf';
        const sunKey: AtlasThreeSurfaceKey = isBirch ? 'leaf-birch' : 'leaf-sun';
        localGeo(leafKey, new THREE.DodecahedronGeometry(0.46 * sc, 1), 0, baseOff + 0.68 * sc, 0);
        emitGeoTo(
          getMid,
          leafKey,
          new THREE.DodecahedronGeometry(0.34 * sc, 0),
          0.25 * sc,
          baseOff + 0.6 * sc,
          0.18 * sc,
        );
        emitGeoTo(
          getMid,
          leafKey,
          new THREE.DodecahedronGeometry(0.31 * sc, 0),
          -0.23 * sc,
          baseOff + 0.64 * sc,
          -0.15 * sc,
        );
        emitGeoTo(
          getNear,
          sunKey,
          new THREE.DodecahedronGeometry(0.3 * sc, 1),
          0.08 * sc,
          baseOff + 0.96 * sc,
          0.04 * sc,
        );
        emitGeoTo(
          getNear,
          sunKey,
          new THREE.DodecahedronGeometry(0.22 * sc, 0),
          -0.16 * sc,
          baseOff + 0.88 * sc,
          0.14 * sc,
        );
      }
      aoDiscs.push({ x, y: elev - sink * 0.25 + 0.16, z, radius: sc * 0.58 });
      break;
    }
    case 'fels': {
      const crag = 24 * u;
      const rockFamily = resolveRockFamily(id);
      const sink = computeSlopeSink(elev, [
        sampleAtLocal(-crag * 0.8, 0),
        sampleAtLocal(crag * 0.8, 0),
        sampleAtLocal(0, -crag * 0.8),
        sampleAtLocal(0, crag * 0.8),
      ]);
      const offY = -sink;
      if (rockFamily === 'stratified-boulder') {
        localGeo(
          'rock',
          new THREE.DodecahedronGeometry(crag * 0.92, 0),
          0,
          offY + crag * 0.36,
          0,
          1.35,
          0.62,
          1.12,
        );
        emitGeoTo(
          getMid,
          'rock',
          new THREE.DodecahedronGeometry(crag * 0.64, 0),
          crag * 0.28,
          offY + crag * 0.56,
          -crag * 0.18,
          1.22,
          0.54,
          0.95,
        );
        emitGeoTo(
          getNear,
          'floor-moss',
          new THREE.DodecahedronGeometry(crag * 0.38, 0),
          -crag * 0.14,
          offY + crag * 0.68,
          crag * 0.1,
          1.45,
          0.26,
          1.15,
        );
        emitGeoTo(
          getNear,
          'rock',
          new THREE.DodecahedronGeometry(crag * 0.3, 0),
          -crag * 0.72,
          offY + crag * 0.16,
          crag * 0.42,
        );
      } else {
        localGeo('rock', new THREE.ConeGeometry(crag * 0.92, crag * 1.15, 7), 0, offY + crag * 0.54, 0, 1.18, 1.0, 1.04);
        emitGeoTo(
          getMid,
          'rock',
          new THREE.ConeGeometry(crag * 0.64, crag * 0.85, 6),
          crag * 0.52,
          offY + crag * 0.4,
          -crag * 0.24,
          1.1,
          1.0,
          0.95,
        );
        emitGeoTo(
          getNear,
          'rock',
          new THREE.ConeGeometry(crag * 0.52, crag * 0.72, 6),
          -crag * 0.46,
          offY + crag * 0.34,
          crag * 0.26,
          1.0,
          0.95,
          1.1,
        );
        if (crag > 11) {
          emitGeoTo(
            getMid,
            'snow',
            new THREE.ConeGeometry(crag * 0.3, crag * 0.44, 7),
            0,
            offY + crag * 0.94,
            0,
            1.08,
            1.0,
            0.96,
          );
          emitGeoTo(
            getNear,
            'snow',
            new THREE.ConeGeometry(crag * 0.2, crag * 0.3, 6),
            crag * 0.52,
            offY + crag * 0.72,
            -crag * 0.24,
          );
          mistPoints.push({ position: new THREE.Vector3(x, elev + offY + crag * 0.78, z), scale: crag * 2.2 });
        }
      }
      aoDiscs.push({ x, y: elev - sink * 0.25 + 0.16, z, radius: crag * 1.15 });
      break;
    }
    case 'haus': {
      const variant = resolveHouseArchitecturalVariant(id);
      const wallKey: AtlasThreeSurfaceKey = variant === 'cross-gable-moss' ? 'wall' : 'plaster';
      const roofKey: AtlasThreeSurfaceKey =
        variant === 'gable-tile'
          ? 'roof-tile'
          : variant === 'hip-slate'
            ? 'roof-slate'
            : variant === 'cross-gable-moss'
              ? 'roof-moss'
              : 'wood-dark';
      // Tiny SWS worldScale (extent≪1000) needs a footprint boost so stamps read as town, not dots.
      const stampBoost = u < 0.55 ? 1.35 : 1;
      const bw = 82 * u * stampBoost;
      const bd = 62 * u * stampBoost;
      const bh = 56 * u * H * stampBoost;
      const foundationDrop = computeSlopeFoundationDrop(elev, [
        sampleAtLocal(-bw * 0.5, -bd * 0.5),
        sampleAtLocal(bw * 0.5, -bd * 0.5),
        sampleAtLocal(-bw * 0.5, bd * 0.5),
        sampleAtLocal(bw * 0.5, bd * 0.5),
      ]);
      const plinthTop = bh * 0.2;
      const plinthH = plinthTop + foundationDrop;
      // Slope-anchored cobblestone foundation plinth extending cleanly below the downhill corner
      localBox('wall', 0, plinthTop - plinthH * 0.5, 0, bw * 1.08, plinthH, bd * 1.08);
      aoDiscs.push({ x, y: elev + 0.14, z, radius: Math.max(bw, bd) * 0.76 });
      if (opts.hideRoofs) {
        localBox('floor-wood', 0, 0.45, 0, bw * 0.96, 0.9, bd * 0.96);
        const wt = Math.max(2, bw * 0.07);
        const lowH = bh * 0.45;
        localBox(wallKey, 0, lowH / 2, -bd / 2 + wt / 2, bw, lowH, wt);
        localBox(wallKey, 0, lowH / 2, bd / 2 - wt / 2, bw, lowH, wt);
        localBox(wallKey, -bw / 2 + wt / 2, lowH / 2, 0, wt, lowH, bd);
        localBox(wallKey, bw / 2 - wt / 2, lowH / 2, 0, wt, lowH, bd);
      } else {
        // Main plaster/stone body
        localBox(wallKey, 0, bh * 0.56, 0, bw, bh * 0.86, bd);
        // 4 distinct architectural roof variants + Mid-LOD chimneys/ridges + Near-LOD filigree!
        if (variant === 'gable-tile') {
          const gable = createGableRoofGeometry(bw * 1.22, bh * 0.74, bd * 1.18);
          localGeo(roofKey, gable, 0, bh * 0.98, 0);
          emitBoxTo(getMid, 'wood-dark', 0, bh * 1.72, 0, bw * 0.07, bh * 0.07, bd * 1.22);
          emitBoxTo(getMid, 'wall', bw * 0.28, bh * 1.38, -bd * 0.16, bw * 0.15, bh * 0.58, bd * 0.17);
          emitBoxTo(getNear, 'wall', bw * 0.28, bh * 1.68, -bd * 0.16, bw * 0.19, bh * 0.06, bd * 0.21);
          smokePoints.push(new THREE.Vector3(x + bw * 0.24, elev + bh * 1.78, z - bd * 0.12));
        } else if (variant === 'hip-slate') {
          const hip = new THREE.ConeGeometry(Math.SQRT1_2, bh * 0.72, 4);
          hip.rotateY(Math.PI / 4);
          localGeo(roofKey, hip, 0, bh * 0.98 + bh * 0.36, 0, bw * 1.22, 1, bd * 1.22);
          emitBoxTo(getMid, 'wall', -bw * 0.22, bh * 1.34, -bd * 0.18, bw * 0.14, bh * 0.5, bd * 0.16);
          emitBoxTo(getMid, 'wall', -bw * 0.49, bh * 0.56, -bd * 0.49, bw * 0.09, bh * 0.86, bd * 0.09);
          emitBoxTo(getMid, 'wall', bw * 0.49, bh * 0.56, bd * 0.49, bw * 0.09, bh * 0.86, bd * 0.09);
          smokePoints.push(new THREE.Vector3(x - bw * 0.2, elev + bh * 1.66, z - bd * 0.15));
        } else if (variant === 'cross-gable-moss') {
          const gable = createGableRoofGeometry(bd * 1.2, bh * 0.68, bw * 1.18);
          localGeo(roofKey, gable, 0, bh * 0.98, 0, 1, 1, 1, Math.PI / 2);
          // Side annex wing + cross-ridge
          localBox(wallKey, bw * 0.36, bh * 0.42, -bd * 0.44, bw * 0.42, bh * 0.58, bd * 0.36);
          localGeo(roofKey, createGableRoofGeometry(bw * 0.46, bh * 0.34, bd * 0.4), bw * 0.36, bh * 0.7, -bd * 0.44);
          emitBoxTo(getMid, 'wood-dark', 0, bh * 1.66, 0, bw * 1.2, bh * 0.07, bd * 0.07);
          emitBoxTo(getMid, 'wall', -bw * 0.26, bh * 1.32, bd * 0.14, bw * 0.15, bh * 0.52, bd * 0.17);
          smokePoints.push(new THREE.Vector3(x - bw * 0.24, elev + bh * 1.64, z + bd * 0.12));
        } else {
          // gambrel-timber: two-slope timber barn/guildhall roof + upper loft dormer
          const gambrel = createGambrelRoofGeometry(bw * 1.2, bh * 0.78, bd * 1.18);
          localGeo('roof-tile', gambrel, 0, bh * 0.98, 0);
          emitBoxTo(getMid, 'wood-dark', 0, bh * 1.76, 0, bw * 0.08, bh * 0.08, bd * 1.22);
          emitBoxTo(getMid, 'plaster', 0, bh * 1.24, bd * 0.36, bw * 0.28, bh * 0.3, bd * 0.22);
          emitGeoTo(getMid, 'roof-slate', createGableRoofGeometry(bw * 0.32, bh * 0.18, bd * 0.26), 0, bh * 1.38, bd * 0.36);
          emitBoxTo(getNear, 'window-warm', 0, bh * 1.24, bd * 0.48, bw * 0.14, bh * 0.15, bd * 0.04);
          emitBoxTo(getMid, 'wall', bw * 0.26, bh * 1.38, -bd * 0.18, bw * 0.14, bh * 0.52, bd * 0.16);
          smokePoints.push(new THREE.Vector3(x + bw * 0.22, elev + bh * 1.72, z - bd * 0.15));
        }
        // Recessed timber door + Mid-LOD wooden awning
        localBox('wood-dark', 0, bh * 0.34, bd * 0.5 + 0.35, bw * 0.2, bh * 0.5, bd * 0.09);
        emitBoxTo(getMid, 'roof-tile', 0, bh * 0.61, bd * 0.56, bw * 0.28, bh * 0.08, bd * 0.18);
        // Near-LOD architectural detail: glowing windows, timber shutters & Fachwerk bracing
        const winKey: AtlasThreeSurfaceKey = opts.warmWindows ? 'window-warm' : 'window';
        if (opts.fullDetail) {
          const wy = bh * 0.56;
          const wh = bh * 0.2;
          const ww = bw * 0.14;
          for (const side of [1, -1]) {
            emitBoxTo(getNear, winKey, -bw * 0.29, wy, side * (bd * 0.5 + 0.38), ww, wh, bd * 0.05);
            emitBoxTo(getNear, winKey, bw * 0.29, wy, side * (bd * 0.5 + 0.38), ww, wh, bd * 0.05);
            emitBoxTo(getNear, 'wood-dark', 0, bh * 0.22, side * (bd * 0.5 + 0.22), bw * 1.03, bh * 0.055, bd * 0.045);
            emitBoxTo(getNear, 'wood-dark', 0, bh * 0.52, side * (bd * 0.5 + 0.22), bw * 1.03, bh * 0.05, bd * 0.045);
            emitBoxTo(getNear, 'wood-dark', 0, bh * 0.88, side * (bd * 0.5 + 0.22), bw * 1.03, bh * 0.055, bd * 0.045);
            emitBoxTo(getNear, 'wood-dark', -bw * 0.48, bh * 0.55, side * (bd * 0.5 + 0.22), bw * 0.055, bh * 0.72, bd * 0.045);
            emitBoxTo(getNear, 'wood-dark', bw * 0.48, bh * 0.55, side * (bd * 0.5 + 0.22), bw * 0.055, bh * 0.72, bd * 0.045);
            emitBoxTo(getNear, 'wood-dark', 0, bh * 0.7, side * (bd * 0.5 + 0.22), bw * 0.05, bh * 0.38, bd * 0.045);
          }
          // Cozy porch lantern glow on larger houses / taverns
          if (u >= 0.48) {
            torches.push({
              id: `${id}:lantern`,
              position: new THREE.Vector3(
                x + Math.sin(rotY) * (bd * 0.62),
                elev + bh * 0.46,
                z + Math.cos(rotY) * (bd * 0.62),
              ),
              radius: Math.max(46, bw * 1.65),
            });
          }
        }
      }
      break;
    }
    case 'turm': {
      const stampBoost = u < 0.55 ? 1.35 : 1;
      const bh = 104 * u * H * stampBoost;
      const bw = 44 * u * stampBoost;
      const foundationDrop = computeSlopeFoundationDrop(elev, [
        sampleAtLocal(-bw * 0.5, -bw * 0.5),
        sampleAtLocal(bw * 0.5, -bw * 0.5),
        sampleAtLocal(-bw * 0.5, bw * 0.5),
        sampleAtLocal(bw * 0.5, bw * 0.5),
      ]);
      aoDiscs.push({ x, y: elev + 0.14, z, radius: bw * 0.92 });
      localGeo(
        'wall',
        new THREE.CylinderGeometry(bw * 0.48, bw * 0.58, bh + foundationDrop, 8),
        0,
        bh * 0.5 - foundationDrop * 0.5,
        0,
      );
      if (!opts.hideRoofs) {
        emitGeoTo(getMid, 'wood-dark', new THREE.CylinderGeometry(bw * 0.6, bw * 0.54, bh * 0.08, 8), 0, bh * 0.91, 0);
        emitGeoTo(getMid, 'wall', new THREE.CylinderGeometry(bw * 0.62, bw * 0.58, bh * 0.1, 8), 0, bh * 0.98, 0);
        localGeo('roof-slate', new THREE.ConeGeometry(bw * 0.7, bh * 0.5, 8), 0, bh * 1.28, 0);
        emitGeoTo(getNear, 'gold-accent', new THREE.OctahedronGeometry(bw * 0.1, 0), 0, bh * 1.55, 0);
      }
      localBox('wood-dark', 0, bh * 0.18, bw * 0.5, bw * 0.22, bh * 0.26, bw * 0.14);
      if (opts.fullDetail) {
        emitBoxTo(getNear, 'window-warm', 0, bh * 0.56, bw * 0.5, bw * 0.14, bh * 0.12, bw * 0.1);
        emitBoxTo(getNear, 'window-warm', 0, bh * 0.76, bw * 0.5, bw * 0.14, bh * 0.12, bw * 0.1);
        localBox('window-warm', bw * 0.5, bh * 0.66, 0, bw * 0.1, bh * 0.12, bw * 0.14);
      }
      break;
    }
    case 'tisch': {
      // Heavy medieval oak trestle table with wooden trencher plates, brass tankards & lit wax candle!
      localBox('wood', 0, 29 * u, 0, 86 * u, 6.5 * u, 50 * u);
      localBox('wood-dark', 0, 25 * u, 0, 74 * u, 3 * u, 42 * u);
      for (const xx of [-32, 32]) {
        localBox('wood-dark', xx * u, 13 * u, -17 * u, 7 * u, 26 * u, 7 * u);
        localBox('wood-dark', xx * u, 13 * u, 17 * u, 7 * u, 26 * u, 7 * u);
        localBox('wood-dark', xx * u, 7 * u, 0, 6 * u, 4 * u, 38 * u);
      }
      localBox('wood-dark', 0, 9 * u, 0, 66 * u, 4 * u, 5 * u);
      // Tabletop dressing: brass candleholder + glowing flame + tankards + wooden plates
      localGeo('gold-accent', new THREE.CylinderGeometry(4.5 * u, 6 * u, 2 * u, 8), 0, 33.2 * u, 0);
      localGeo('plaster', new THREE.CylinderGeometry(1.8 * u, 2.2 * u, 8.5 * u, 8), 0, 38 * u, 0);
      localGeo('flame', new THREE.OctahedronGeometry(2.6 * u, 0), 0, 44 * u, 0);
      localGeo('gold-accent', new THREE.CylinderGeometry(2.8 * u, 3.2 * u, 6.5 * u, 8), -20 * u, 35.5 * u, 8 * u);
      localGeo('gold-accent', new THREE.CylinderGeometry(2.8 * u, 3.2 * u, 6.5 * u, 8), 22 * u, 35.5 * u, -7 * u);
      localGeo('wood-dark', new THREE.CylinderGeometry(7.5 * u, 6.5 * u, 1.4 * u, 10), -18 * u, 33 * u, -8 * u);
      localGeo('wood-dark', new THREE.CylinderGeometry(7.5 * u, 6.5 * u, 1.4 * u, 10), 18 * u, 33 * u, 9 * u);
      torches.push({
        id: `${id}:candle`,
        position: new THREE.Vector3(x, elev + 46 * u, z),
        radius: Math.max(115, 220 * u),
      });
      aoDiscs.push({ x, y: elev + 0.14, z, radius: 58 * u });
      break;
    }
    case 'stuhl': {
      // Carved medieval high-back oak chair with legs, cross-stretchers & slatted back
      localBox('wood', 0, 17 * u, 0, 42 * u, 5 * u, 40 * u);
      for (const xx of [-17, 17]) {
        for (const zz of [-16, 16]) {
          localBox('wood-dark', xx * u, 8.5 * u, zz * u, 5 * u, 17 * u, 5 * u);
        }
      }
      localBox('wood-dark', -17 * u, 35 * u, -17 * u, 5 * u, 36 * u, 5 * u);
      localBox('wood-dark', 17 * u, 35 * u, -17 * u, 5 * u, 36 * u, 5 * u);
      localBox('wood', 0, 48 * u, -17 * u, 40 * u, 8 * u, 5 * u);
      localBox('wood', 0, 32 * u, -17 * u, 34 * u, 6 * u, 4 * u);
      aoDiscs.push({ x, y: elev + 0.14, z, radius: 28 * u });
      break;
    }
    case 'fass': {
      // Iron-banded oak ale barrel + brass spigot + companion small keg
      localGeo('wood', new THREE.CylinderGeometry(23 * u, 25 * u, 50 * u, 12), 0, 25 * u, 0);
      localGeo('iron-dark', new THREE.CylinderGeometry(26 * u, 26 * u, 4.5 * u, 12), 0, 12 * u, 0);
      localGeo('iron-dark', new THREE.CylinderGeometry(26 * u, 26 * u, 4.5 * u, 12), 0, 38 * u, 0);
      localGeo('gold-accent', new THREE.CylinderGeometry(2.2 * u, 2.2 * u, 10 * u, 6), 0, 20 * u, 26 * u);
      localGeo('wood-dark', new THREE.CylinderGeometry(16 * u, 17 * u, 32 * u, 10), 34 * u, 16 * u, 12 * u);
      localGeo('iron-dark', new THREE.CylinderGeometry(18 * u, 18 * u, 3.5 * u, 10), 34 * u, 8 * u, 12 * u);
      localGeo('iron-dark', new THREE.CylinderGeometry(18 * u, 18 * u, 3.5 * u, 10), 34 * u, 24 * u, 12 * u);
      aoDiscs.push({ x, y: elev + 0.14, z, radius: 42 * u });
      break;
    }
    case 'bett':
      localBox('wood-dark', 0, 12 * u, 0, 82 * u, 22 * u, 62 * u);
      localBox('fabric-crimson', 0, 24 * u, 6 * u, 74 * u, 6 * u, 44 * u);
      localBox('plaster', 0, 26 * u, -18 * u, 64 * u, 7 * u, 16 * u);
      localBox('wood-dark', 0, 26 * u, -30 * u, 84 * u, 32 * u, 5 * u);
      break;
    case 'teppich':
      localBox('fabric-crimson', 0, 0.9 * u, 0, 84 * u, 1.6 * u, 52 * u);
      break;
    case 'treppe': {
      // Multi-floor wooden staircase connector (#1315):
      // `*-stair-top` renders as a flush stairwell landing collar (never extruding upward into OG+2),
      // while `*-stair-base` or standalone stairs render the full 8-tread upward flight.
      const stairW = 36 * u;
      const runLen = 68 * u;
      if (id.endsWith('-stair-top')) {
        localBox('wood-dark', 0, 1.2 * u, 0, stairW + 8 * u, 2.4 * u, runLen + 8 * u);
        localBox('wood', 0, 2.6 * u, 0, stairW, 1.2 * u, runLen);
        for (const side of [-1, 1]) {
          localBox('wood-dark', side * (stairW * 0.5 + 2.5 * u), 7 * u, 0, 3 * u, 11 * u, runLen + 4 * u);
        }
        aoDiscs.push({ x, y: elev + 0.14, z, radius: 40 * u });
        break;
      }
      const steps = 8;
      const riseTotal =
        opts.stairRiseTotal && opts.stairRiseTotal > 1 ? opts.stairRiseTotal : 32 * u;
      const treadH = riseTotal / steps;
      const treadD = runLen / steps;
      for (let si = 0; si < steps; si += 1) {
        const sy = (si + 0.5) * treadH;
        const sz = -runLen * 0.5 + (si + 0.5) * treadD;
        localBox('wood', 0, sy, sz, stairW, treadH * 0.95, treadD * 1.06);
      }
      for (const side of [-1, 1]) {
        localBox('wood-dark', side * (stairW * 0.5 + 1.5 * u), riseTotal * 0.5, 0, 3 * u, riseTotal * 0.35, runLen * 1.04);
      }
      aoDiscs.push({ x, y: elev + 0.14, z, radius: 40 * u });
      break;
    }
    case 'lampe': {
      localBox('wood-dark', 0, 20 * u, 0, 6 * u, 40 * u, 6 * u);
      localGeo('flame', new THREE.OctahedronGeometry(5 * u, 0), 0, 44 * u, 0);
      torches.push({
        id,
        position: new THREE.Vector3(x, elev + 46 * u, z),
        radius: Math.max(125, 420 * u),
      });
      break;
    }
    default:
      localBox('wood', 0, 22 * u, 0, 44 * u, 44 * u, 44 * u);
      localBox('wood-dark', 0, 44.5 * u, 0, 46 * u, 2.5 * u, 46 * u);
  }
}

export { emitMacroLandmarkMarker, emitCanonicalProp };
