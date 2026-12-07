/**
 * atlas-three-prefabs — #1312 Deterministic Parametric Three.js Prefab Geometry Generator.
 * Location: src/infrastructure/world/atlas-three/atlas-three-prefabs.ts
 *
 * Emits Three.js geometries into `AtlasThreeGeoBuilder` buckets directly from a canonical
 * `AtlasPrefabInstanceRef`, honoring `seed`, `variantId`, `overrides` (`heightScale`,
 * `widthScale`, `roofStyle`, `materialStyle`, `stories`), `presetId` LOD budgets, and
 * terrain slope foundation anchoring. Zero duplicate canonical storage.
 */
import * as THREE from 'three';
import {
  computeSlopeFoundationDrop,
  computeSlopeSink,
  resolveAtlasPrefabInstanceParams,
  type AtlasGraphicsPresetId,
  type AtlasPrefabInstanceRef,
  type AtlasPrefabMaterialStyle,
  type AtlasPrefabRoofStyle,
  type AtlasProductGeometryPrimitive,
} from '../../../domains/world/atlas';
import type {
  AtlasThreeAoDisc,
  AtlasThreeGeoBuilder,
  AtlasThreeSurfaceKey,
} from './atlas-three-scene';

type PrefabPropPrim = Extract<
  AtlasProductGeometryPrimitive,
  { readonly kind: 'prop' | 'building_footprint' }
>;

const PREFAB_UNIT_BOX = new THREE.BoxGeometry(1, 1, 1);

function composePrefabMatrix(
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
    new THREE.Vector3(Math.max(1e-3, sx), Math.max(1e-3, sy), Math.max(1e-3, sz)),
  );
}

function createPrefabGableRoofGeometry(w: number, h: number, d: number): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(-w / 2, 0);
  shape.lineTo(w / 2, 0);
  shape.lineTo(0, h);
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, { depth: d, bevelEnabled: false, steps: 1 });
  geo.translate(0, 0, -d / 2);
  return geo;
}

function seededFraction(seed: number, salt: number): number {
  let h = (Math.imul(seed | 0, 374761393) + Math.imul(salt | 0, 668265263)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function resolveRoofSurface(style: AtlasPrefabRoofStyle): AtlasThreeSurfaceKey {
  if (style === 'slate') return 'roof-slate';
  if (style === 'thatch') return 'wood';
  return 'roof-tile';
}

function resolveBodySurface(style: AtlasPrefabMaterialStyle): AtlasThreeSurfaceKey {
  if (style === 'stone') return 'wall';
  if (style === 'moss') return 'floor-moss';
  if (style === 'dark-wood') return 'wood-dark';
  return 'plaster';
}

function resolveWoodSurface(style: AtlasPrefabMaterialStyle): AtlasThreeSurfaceKey {
  return style === 'dark-wood' ? 'wood-dark' : 'wood';
}

function resolveStoneSurface(style: AtlasPrefabMaterialStyle): AtlasThreeSurfaceKey {
  if (style === 'moss') return 'rock';
  if (style === 'timber' || style === 'dark-wood') return 'wood-dark';
  return 'wall';
}

export type EmitAtlasPrefabOptions = {
  readonly presetId: AtlasGraphicsPresetId;
  readonly fullDetail: boolean;
  readonly hideRoofs: boolean;
  readonly warmWindows: boolean;
  readonly groundElevation: number;
  readonly stairRiseTotal?: number;
  readonly sampleGroundY: (x: number, z: number, fallback: number) => number;
  readonly sampleRawGroundY?: (x: number, z: number, fallback: number) => number;
};

/**
 * Emit deterministic parametric Three.js geometry for an object with a `prefab` reference (#1312).
 * Returns `false` if the `prefabId` is unrecognized so the caller can fall back safely.
 */
export function emitAtlasPrefabGeometry(
  get: (k: AtlasThreeSurfaceKey) => AtlasThreeGeoBuilder,
  getMid: (k: AtlasThreeSurfaceKey) => AtlasThreeGeoBuilder,
  getNear: (k: AtlasThreeSurfaceKey) => AtlasThreeGeoBuilder,
  p: PrefabPropPrim,
  prefabRef: AtlasPrefabInstanceRef,
  angleDeg: number,
  torches: { id: string; position: THREE.Vector3; radius: number }[],
  aoDiscs: AtlasThreeAoDisc[],
  smokePoints: THREE.Vector3[],
  mistPoints: { position: THREE.Vector3; scale: number }[],
  opts: EmitAtlasPrefabOptions,
): boolean {
  const resolved = resolveAtlasPrefabInstanceParams(prefabRef);
  if (!resolved) return false;

  const { def, seed, heightScale, widthScale, roofStyle, materialStyle, stories } = resolved;
  const allowMid = opts.presetId !== 'lite';
  const allowHigh = allowMid && (opts.presetId === 'high' || opts.fullDetail);

  const u = Math.min(40, Math.max(0.01, p.size || def.defaultSize || 1));
  const H = p.height > 0 ? Math.min(10, Math.max(0.1, p.height)) : 1;
  const x = p.x;
  const z = p.y;
  const elev = Number.isFinite(p.elevation) && p.elevation !== 0 ? p.elevation : opts.groundElevation;
  const id = p.id;
  const rotY = (angleDeg * Math.PI) / 180;
  const cosR = Math.cos(rotY);
  const sinR = Math.sin(rotY);

  const sampleAtLocal = (lx: number, lz: number): number =>
    (opts.sampleRawGroundY ?? opts.sampleGroundY)(
      x + lx * cosR + lz * sinR,
      z - lx * sinR + lz * cosR,
      elev,
    );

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
    const m = rootM.clone().multiply(composePrefabMatrix(lx, ly, lz, sx, sy, sz, localRotY));
    target(k).geometry(PREFAB_UNIT_BOX, m, id);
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
    const m = rootM.clone().multiply(composePrefabMatrix(lx, ly, lz, sx, sy, sz, localRotY));
    target(k).geometry(geo, m, id);
    geo.dispose();
  };

  const baseBox = (
    k: AtlasThreeSurfaceKey,
    lx: number,
    ly: number,
    lz: number,
    sx: number,
    sy: number,
    sz: number,
    localRotY = 0,
  ): void => emitBoxTo(get, k, lx, ly, lz, sx, sy, sz, localRotY);

  const baseGeo = (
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

  const jScale = 0.92 + seededFraction(seed, 11) * 0.16;
  const winKey: AtlasThreeSurfaceKey = opts.warmWindows ? 'window-warm' : 'window';

  switch (def.previewKind) {
    case 'house': {
      const stampBoost = u < 0.55 ? 1.35 : 1;
      const storyBoost = 1 + (stories - 1) * 0.42;
      const bw = 82 * u * stampBoost * widthScale;
      const bd = 62 * u * stampBoost * (0.94 + seededFraction(seed, 17) * 0.12);
      const bh = 56 * u * H * stampBoost * heightScale * storyBoost;
      const bodyKey = resolveBodySurface(materialStyle);
      const roofKey = resolveRoofSurface(roofStyle);
      const foundationDrop = computeSlopeFoundationDrop(elev, [
        sampleAtLocal(-bw * 0.5, -bd * 0.5),
        sampleAtLocal(bw * 0.5, -bd * 0.5),
        sampleAtLocal(-bw * 0.5, bd * 0.5),
        sampleAtLocal(bw * 0.5, bd * 0.5),
      ]);
      const plinthTop = bh * 0.18;
      const plinthH = plinthTop + foundationDrop;
      baseBox('wall', 0, plinthTop - plinthH * 0.5, 0, bw * 1.07, plinthH, bd * 1.07);
      aoDiscs.push({ x, y: elev + 0.14, z, radius: Math.max(bw, bd) * 0.76 });

      if (opts.hideRoofs) {
        baseBox('floor-wood', 0, 0.45, 0, bw * 0.96, 0.9, bd * 0.96);
        const wt = Math.max(2, bw * 0.07);
        const lowH = bh * 0.42;
        baseBox(bodyKey, 0, lowH / 2, -bd / 2 + wt / 2, bw, lowH, wt);
        baseBox(bodyKey, 0, lowH / 2, bd / 2 - wt / 2, bw, lowH, wt);
        baseBox(bodyKey, -bw / 2 + wt / 2, lowH / 2, 0, wt, lowH, bd);
        baseBox(bodyKey, bw / 2 - wt / 2, lowH / 2, 0, wt, lowH, bd);
        return true;
      }

      if (stories >= 3) {
        baseBox(bodyKey, 0, bh * 0.26, 0, bw, bh * 0.34, bd);
        baseBox(bodyKey, 0, bh * 0.54, 0, bw * 1.04, bh * 0.28, bd * 1.04);
        baseBox('wood-dark', 0, bh * 0.4, 0, bw * 1.06, bh * 0.04, bd * 1.06);
        baseBox(bodyKey, 0, bh * 0.81, 0, bw * 1.07, bh * 0.26, bd * 1.07);
        baseBox('wood-dark', 0, bh * 0.67, 0, bw * 1.09, bh * 0.04, bd * 1.09);
      } else if (stories === 2) {
        baseBox(bodyKey, 0, bh * 0.34, 0, bw, bh * 0.44, bd);
        baseBox(bodyKey, 0, bh * 0.72, 0, bw * 1.05, bh * 0.38, bd * 1.05);
        baseBox('wood-dark', 0, bh * 0.54, 0, bw * 1.08, bh * 0.05, bd * 1.08);
      } else {
        baseBox(bodyKey, 0, bh * 0.54, 0, bw, bh * 0.82, bd);
      }

      const roofY = bh * 0.92;
      const roofH = bh * (0.62 + (seededFraction(seed, 23) - 0.5) * 0.1);
      baseGeo(roofKey, createPrefabGableRoofGeometry(bw * 1.2, roofH, bd * 1.18), 0, roofY, 0);
      baseBox('wood-dark', 0, bh * 0.3, bd * 0.51, bw * 0.2, bh * 0.42, bd * 0.08);

      if (allowMid) {
        emitBoxTo(getMid, 'wood-dark', 0, roofY + roofH, 0, bw * 0.07, bh * 0.06, bd * 1.22);
        emitBoxTo(getMid, 'wall', bw * 0.26, roofY + roofH * 0.45, -bd * 0.18, bw * 0.15, bh * 0.48, bd * 0.16);
        emitBoxTo(getMid, roofKey, 0, bh * 0.54, bd * 0.56, bw * 0.28, bh * 0.07, bd * 0.18);
        if (def.id === 'house-tavern' || def.id === 'house-smithy') {
          emitBoxTo(getMid, bodyKey, bw * 0.4, bh * 0.42, -bd * 0.36, bw * 0.38, bh * 0.58, bd * 0.38);
          emitGeoTo(
            getMid,
            roofKey,
            createPrefabGableRoofGeometry(bw * 0.42, roofH * 0.48, bd * 0.42),
            bw * 0.4,
            bh * 0.7,
            -bd * 0.36,
          );
        }
        const smokeLx = bw * 0.26;
        const smokeLz = -bd * 0.18;
        smokePoints.push(
          new THREE.Vector3(
            x + smokeLx * cosR + smokeLz * sinR,
            elev + roofY + roofH * 0.88,
            z - smokeLx * sinR + smokeLz * cosR,
          ),
        );
      }

      if (allowHigh) {
        const wy = bh * 0.52;
        for (const side of [1, -1]) {
          emitBoxTo(getNear, winKey, -bw * 0.29, wy, side * (bd * 0.5 + 0.36), bw * 0.14, bh * 0.18, bd * 0.05);
          emitBoxTo(getNear, winKey, bw * 0.29, wy, side * (bd * 0.5 + 0.36), bw * 0.14, bh * 0.18, bd * 0.05);
          emitBoxTo(getNear, 'wood-dark', -bw * 0.48, bh * 0.54, side * (bd * 0.5 + 0.22), bw * 0.05, bh * 0.68, bd * 0.045);
          emitBoxTo(getNear, 'wood-dark', bw * 0.48, bh * 0.54, side * (bd * 0.5 + 0.22), bw * 0.05, bh * 0.68, bd * 0.045);
        }
        torches.push({
          id: `${id}:lantern`,
          position: new THREE.Vector3(
            x + Math.sin(rotY) * (bd * 0.62),
            elev + bh * 0.42,
            z + Math.cos(rotY) * (bd * 0.62),
          ),
          radius: Math.max(48, bw * 1.6),
        });
      }
      return true;
    }

    case 'tower': {
      const stampBoost = u < 0.55 ? 1.35 : 1;
      const bh = 98 * u * H * stampBoost * heightScale * (0.85 + stories * 0.15);
      const bw = 44 * u * stampBoost * widthScale * jScale;
      const bodyKey = materialStyle === 'moss' ? 'rock' : 'wall';
      const roofKey = resolveRoofSurface(roofStyle);
      const drop = computeSlopeFoundationDrop(elev, [
        sampleAtLocal(-bw * 0.5, -bw * 0.5),
        sampleAtLocal(bw * 0.5, -bw * 0.5),
        sampleAtLocal(-bw * 0.5, bw * 0.5),
        sampleAtLocal(bw * 0.5, bw * 0.5),
      ]);
      aoDiscs.push({ x, y: elev + 0.14, z, radius: bw * 0.92 });
      if (opts.hideRoofs) {
        const cutH = bh * 0.38;
        baseGeo(bodyKey, new THREE.CylinderGeometry(bw * 0.52, bw * 0.58, cutH + drop, 8), 0, cutH * 0.5 - drop * 0.5, 0);
        baseGeo('floor-wood', new THREE.CylinderGeometry(bw * 0.44, bw * 0.44, 0.9, 8), 0, cutH * 0.92, 0);
        baseBox('wood-dark', 0, bh * 0.16, bw * 0.5, bw * 0.22, bh * 0.22, bw * 0.14);
        return true;
      }
      baseGeo(bodyKey, new THREE.CylinderGeometry(bw * 0.48, bw * 0.58, bh + drop, 8), 0, bh * 0.5 - drop * 0.5, 0);
      baseBox('wood-dark', 0, bh * 0.18, bw * 0.5, bw * 0.22, bh * 0.26, bw * 0.14);

      baseGeo(roofKey, new THREE.ConeGeometry(bw * 0.72, bh * 0.46, 8), 0, bh * 1.24, 0);
      if (allowMid && !opts.hideRoofs) {
        emitGeoTo(getMid, 'wood-dark', new THREE.CylinderGeometry(bw * 0.6, bw * 0.54, bh * 0.08, 8), 0, bh * 0.91, 0);
        emitGeoTo(getMid, bodyKey, new THREE.CylinderGeometry(bw * 0.62, bw * 0.58, bh * 0.1, 8), 0, bh * 0.98, 0);
      }
      if (allowHigh) {
        emitBoxTo(getNear, winKey, 0, bh * 0.55, bw * 0.5, bw * 0.14, bh * 0.12, bw * 0.1);
        emitBoxTo(getNear, winKey, 0, bh * 0.76, bw * 0.5, bw * 0.14, bh * 0.12, bw * 0.1);
        if (!opts.hideRoofs) {
          emitGeoTo(getNear, 'gold-accent', new THREE.OctahedronGeometry(bw * 0.11, 0), 0, bh * 1.5, 0);
        }
      }
      return true;
    }

    case 'wall': {
      const len = 96 * u * widthScale;
      const wh = 42 * u * H * heightScale;
      const thick = 18 * u;
      const drop = computeSlopeFoundationDrop(elev, [
        sampleAtLocal(-len * 0.45, 0),
        sampleAtLocal(len * 0.45, 0),
      ]);
      aoDiscs.push({ x, y: elev + 0.14, z, radius: len * 0.52 });

      if (def.id === 'wall-timber-palisade') {
        const postKey = resolveWoodSurface(materialStyle);
        const count = Math.max(4, Math.round(5 * widthScale));
        for (let i = 0; i < count; i += 1) {
          const px = -len * 0.45 + (len * 0.9 * i) / Math.max(1, count - 1);
          const jitterH = 0.92 + seededFraction(seed, i + 3) * 0.16;
          const postH = wh * jitterH + drop;
          baseBox(postKey, px, wh * jitterH * 0.5 - drop * 0.5, 0, len / (count * 1.25), postH, thick * 0.85);
          if (allowMid) {
            emitGeoTo(
              getMid,
              'wood-dark',
              new THREE.ConeGeometry((len / (count * 2.1)), wh * 0.24, 5),
              px,
              wh * jitterH + wh * 0.12,
              0,
            );
          }
        }
        if (allowMid) {
          emitBoxTo(getMid, 'wood-dark', 0, wh * 0.38, thick * 0.46, len * 0.96, wh * 0.12, thick * 0.22);
          emitBoxTo(getMid, 'wood-dark', 0, wh * 0.72, -thick * 0.46, len * 0.96, wh * 0.12, thick * 0.22);
        }
        if (allowHigh) {
          emitBoxTo(getNear, 'iron-dark', -len * 0.35, wh * 0.56, thick * 0.56, thick * 0.35, wh * 0.2, thick * 0.2);
          emitBoxTo(getNear, 'iron-dark', len * 0.35, wh * 0.56, thick * 0.56, thick * 0.35, wh * 0.2, thick * 0.2);
        }
        return true;
      }

      const wallKey = resolveStoneSurface(materialStyle);
      baseBox(wallKey, 0, wh * 0.5 - drop * 0.5, 0, len, wh + drop, thick);
      if (allowMid) {
        emitBoxTo(getMid, wallKey, 0, 2.5 * u, 0, len * 1.04, 5 * u, thick * 1.25);
        const merlons = Math.max(3, Math.round(4 * widthScale));
        for (let i = 0; i < merlons; i += 1) {
          const mx = -len * 0.4 + (len * 0.8 * i) / Math.max(1, merlons - 1);
          emitBoxTo(getMid, wallKey, mx, wh + wh * 0.12, thick * 0.25, len / (merlons * 1.8), wh * 0.24, thick * 0.35);
        }
      }
      if (allowHigh) {
        emitBoxTo(getNear, 'floor-moss', -len * 0.2, wh * 1.01, -thick * 0.1, len * 0.28, wh * 0.05, thick * 0.7);
        emitBoxTo(getNear, 'iron-dark', 0, wh * 0.58, thick * 0.55, thick * 0.4, wh * 0.18, thick * 0.25);
      }
      return true;
    }

    case 'gate': {
      const span = 104 * u * widthScale;
      const gh = 68 * u * H * heightScale;
      const tw = span * 0.24;
      const stoneKey = resolveStoneSurface(materialStyle);
      const roofKey = resolveRoofSurface(roofStyle);
      const drop = computeSlopeFoundationDrop(elev, [
        sampleAtLocal(-span * 0.45, 0),
        sampleAtLocal(span * 0.45, 0),
      ]);
      aoDiscs.push({ x, y: elev + 0.14, z, radius: span * 0.6 });
      for (const side of [-1, 1]) {
        baseBox(stoneKey, side * span * 0.36, gh * 0.5 - drop * 0.5, 0, tw, gh + drop, tw);
        if (allowMid && !opts.hideRoofs) {
          emitGeoTo(getMid, roofKey, new THREE.ConeGeometry(tw * 0.78, gh * 0.35, 4), side * span * 0.36, gh * 1.17, 0, 1, 1, 1, Math.PI / 4);
        }
      }
      // Arch lintel spanning between twin towers
      baseBox(stoneKey, 0, gh * 0.78, 0, span * 0.6, gh * 0.28, tw * 0.85);
      if (allowMid) {
        emitBoxTo(getMid, 'wood-dark', 0, gh * 0.55, 0, span * 0.44, gh * 0.12, tw * 0.22);
        emitBoxTo(getMid, 'iron-dark', -span * 0.1, gh * 0.42, 0, span * 0.04, gh * 0.42, tw * 0.14);
        emitBoxTo(getMid, 'iron-dark', span * 0.1, gh * 0.42, 0, span * 0.04, gh * 0.42, tw * 0.14);
      }
      if (allowHigh) {
        emitBoxTo(getNear, winKey, -span * 0.36, gh * 0.56, tw * 0.52, tw * 0.25, gh * 0.16, tw * 0.08);
        emitBoxTo(getNear, winKey, span * 0.36, gh * 0.56, tw * 0.52, tw * 0.25, gh * 0.16, tw * 0.08);
        torches.push({
          id: `${id}:gate-lamp`,
          position: new THREE.Vector3(x, elev + gh * 0.52, z),
          radius: Math.max(70, span * 1.3),
        });
      }
      return true;
    }

    case 'tree':
    case 'pine': {
      const isBirch = def.id === 'tree-birch';
      const isPine = def.previewKind === 'pine';
      const sc = (isPine ? 58 : 62) * u * jScale;
      const sx = sc * widthScale;
      const sy = sc * heightScale;
      const sink = computeSlopeSink(elev, [
        sampleAtLocal(-sx * 0.35, -sx * 0.35),
        sampleAtLocal(sx * 0.35, -sx * 0.35),
        sampleAtLocal(-sx * 0.35, sx * 0.35),
        sampleAtLocal(sx * 0.35, sx * 0.35),
      ]);
      const baseOff = -sink;
      aoDiscs.push({ x, y: elev - sink * 0.25 + 0.16, z, radius: sx * 0.58 });
      baseGeo(
        isBirch ? 'bark-birch' : 'wood-dark',
        new THREE.CylinderGeometry(0.055 * sx, 0.12 * sx, 0.38 * sy + sink, 6),
        0,
        0.18 * sy + baseOff * 0.5,
        0,
      );
      if (isPine) {
        baseGeo('leaf-pine', new THREE.ConeGeometry(0.58 * sx, 0.88 * sy, 7), 0, baseOff + 0.58 * sy, 0);
        if (allowMid) {
          emitGeoTo(getMid, 'leaf-pine', new THREE.ConeGeometry(0.45 * sx, 0.78 * sy, 7), 0, baseOff + 0.94 * sy, 0);
          emitGeoTo(getMid, 'leaf-pine', new THREE.ConeGeometry(0.32 * sx, 0.64 * sy, 6), 0, baseOff + 1.26 * sy, 0);
        }
        if (allowHigh) {
          emitGeoTo(getNear, 'leaf-sun', new THREE.ConeGeometry(0.18 * sx, 0.44 * sy, 5), 0, baseOff + 1.54 * sy, 0);
        }
      } else {
        const leafKey: AtlasThreeSurfaceKey = isBirch ? 'leaf-birch' : 'leaf';
        const sunKey: AtlasThreeSurfaceKey = isBirch ? 'leaf-birch' : 'leaf-sun';
        baseGeo(leafKey, new THREE.DodecahedronGeometry(0.46 * sc, 1), 0, baseOff + 0.68 * sy, 0, widthScale, heightScale, widthScale);
        if (allowMid) {
          emitGeoTo(getMid, leafKey, new THREE.DodecahedronGeometry(0.33 * sx, 0), 0.24 * sx, baseOff + 0.62 * sy, 0.16 * sx);
          emitGeoTo(getMid, leafKey, new THREE.DodecahedronGeometry(0.3 * sx, 0), -0.22 * sx, baseOff + 0.66 * sy, -0.15 * sx);
        }
        if (allowHigh) {
          emitGeoTo(getNear, sunKey, new THREE.DodecahedronGeometry(0.28 * sx, 0), 0.08 * sx, baseOff + 0.96 * sy, 0.05 * sx);
          emitGeoTo(getNear, sunKey, new THREE.DodecahedronGeometry(0.2 * sx, 0), -0.15 * sx, baseOff + 0.9 * sy, 0.12 * sx);
        }
      }
      return true;
    }

    case 'rock': {
      const crag = 24 * u;
      const sink = computeSlopeSink(elev, [
        sampleAtLocal(-crag * 0.8, 0),
        sampleAtLocal(crag * 0.8, 0),
        sampleAtLocal(0, -crag * 0.8),
        sampleAtLocal(0, crag * 0.8),
      ]);
      const offY = -sink;
      aoDiscs.push({ x, y: elev - sink * 0.25 + 0.16, z, radius: crag * 1.15 * widthScale });
      if (heightScale > 1.15) {
        baseGeo('rock', new THREE.ConeGeometry(crag * 0.9 * widthScale, crag * 1.25 * heightScale, 7), 0, offY + crag * 0.58 * heightScale, 0);
      } else {
        baseGeo(
          'rock',
          new THREE.DodecahedronGeometry(crag * 0.92, 0),
          0,
          offY + crag * 0.36 * heightScale,
          0,
          1.3 * widthScale,
          0.62 * heightScale,
          1.12 * widthScale,
        );
      }
      if (allowMid) {
        emitGeoTo(
          getMid,
          'rock',
          new THREE.DodecahedronGeometry(crag * 0.6 * widthScale, 0),
          crag * 0.28 * widthScale,
          offY + crag * 0.52 * heightScale,
          -crag * 0.18,
        );
      }
      if (allowHigh) {
        const capKey: AtlasThreeSurfaceKey = materialStyle === 'moss' ? 'floor-moss' : 'snow';
        emitGeoTo(getNear, capKey, new THREE.DodecahedronGeometry(crag * 0.34, 0), -crag * 0.1, offY + crag * 0.72 * heightScale, crag * 0.08, 1.4 * widthScale, 0.3, 1.1);
      }
      return true;
    }

    case 'pillar': {
      const pw = 24 * u * widthScale;
      const ph = 74 * u * H * heightScale;
      const stoneKey = resolveStoneSurface(materialStyle === 'timber' ? 'stone' : materialStyle);
      aoDiscs.push({ x, y: elev + 0.14, z, radius: pw * 1.2 });
      baseBox(stoneKey, 0, 5 * u, 0, pw * 1.35, 10 * u, pw * 1.35);
      if (def.id === 'rock-ruin-arch') {
        baseGeo(stoneKey, new THREE.CylinderGeometry(pw * 0.38, pw * 0.44, ph * 0.85, 8), -pw * 0.75, ph * 0.45, 0);
        baseGeo(stoneKey, new THREE.CylinderGeometry(pw * 0.38, pw * 0.44, ph * 0.68, 8), pw * 0.75, ph * 0.36, 0);
        if (allowMid) {
          emitBoxTo(getMid, stoneKey, -pw * 0.12, ph * 0.86, 0, pw * 1.7, ph * 0.14, pw * 0.75, -0.08);
        }
      } else {
        baseGeo(stoneKey, new THREE.CylinderGeometry(pw * 0.4, pw * 0.48, ph * 0.85, 8), 0, ph * 0.46, 0);
        if (allowMid) {
          emitBoxTo(getMid, stoneKey, 0, ph * 0.9, 0, pw * 1.28, ph * 0.12, pw * 1.28);
        }
      }
      if (allowHigh) {
        const accentKey: AtlasThreeSurfaceKey = def.id === 'rock-standing-stone' ? 'gold-accent' : 'floor-moss';
        emitGeoTo(getNear, accentKey, new THREE.CylinderGeometry(pw * 0.49, pw * 0.49, ph * 0.08, 8), 0, ph * 0.56, 0);
      }
      return true;
    }

    case 'table': {
      const woodMain = resolveWoodSurface(materialStyle);
      const tw = 86 * u * widthScale;
      const th = 30 * u * heightScale;
      const td = 50 * u;
      baseBox(woodMain, 0, th * 0.96, 0, tw, 6.5 * u, td);
      for (const xx of [-0.38, 0.38]) {
        baseBox('wood-dark', xx * tw, th * 0.44, -16 * u, 7 * u, th * 0.88, 7 * u);
        baseBox('wood-dark', xx * tw, th * 0.44, 16 * u, 7 * u, th * 0.88, 7 * u);
      }
      aoDiscs.push({ x, y: elev + 0.14, z, radius: tw * 0.68 });
      if (allowMid) {
        emitBoxTo(getMid, 'wood-dark', 0, th * 0.32, 0, tw * 0.78, 4 * u, 5 * u);
        emitGeoTo(getMid, 'gold-accent', new THREE.CylinderGeometry(4.5 * u, 6 * u, 2 * u, 8), 0, th + 2 * u, 0);
      }
      if (allowHigh) {
        emitGeoTo(getNear, 'plaster', new THREE.CylinderGeometry(1.8 * u, 2.2 * u, 8.5 * u, 8), 0, th + 7 * u, 0);
        emitGeoTo(getNear, 'flame', new THREE.OctahedronGeometry(2.6 * u, 0), 0, th + 13 * u, 0);
        torches.push({
          id: `${id}:candle`,
          position: new THREE.Vector3(x, elev + th + 15 * u, z),
          radius: Math.max(110, 210 * u),
        });
      }
      return true;
    }

    case 'chair': {
      const woodMain = resolveWoodSurface(materialStyle);
      const chH = heightScale;
      baseBox(woodMain, 0, 17 * u, 0, 42 * u * widthScale, 5 * u, 40 * u);
      for (const xx of [-17, 17]) {
        for (const zz of [-16, 16]) {
          baseBox('wood-dark', xx * u * widthScale, 8.5 * u, zz * u, 5 * u, 17 * u, 5 * u);
        }
      }
      baseBox('wood-dark', -17 * u * widthScale, 35 * u * chH, -17 * u, 5 * u, 36 * u * chH, 5 * u);
      baseBox('wood-dark', 17 * u * widthScale, 35 * u * chH, -17 * u, 5 * u, 36 * u * chH, 5 * u);
      if (allowMid) {
        emitBoxTo(getMid, woodMain, 0, 48 * u * chH, -17 * u, 40 * u * widthScale, 8 * u, 5 * u);
        emitBoxTo(getMid, woodMain, 0, 32 * u * chH, -17 * u, 34 * u * widthScale, 6 * u, 4 * u);
      }
      aoDiscs.push({ x, y: elev + 0.14, z, radius: 28 * u });
      return true;
    }

    case 'barrel': {
      const woodMain = resolveWoodSurface(materialStyle);
      const bw = 24 * u * widthScale;
      const bh = 50 * u * heightScale;
      baseGeo(woodMain, new THREE.CylinderGeometry(bw * 0.94, bw, bh, 12), 0, bh * 0.5, 0);
      aoDiscs.push({ x, y: elev + 0.14, z, radius: 42 * u * widthScale });
      if (allowMid) {
        emitGeoTo(getMid, 'iron-dark', new THREE.CylinderGeometry(bw * 1.06, bw * 1.06, 4.5 * u, 12), 0, bh * 0.25, 0);
        emitGeoTo(getMid, 'iron-dark', new THREE.CylinderGeometry(bw * 1.06, bw * 1.06, 4.5 * u, 12), 0, bh * 0.76, 0);
        emitGeoTo(getMid, 'wood-dark', new THREE.CylinderGeometry(bw * 0.66, bw * 0.7, bh * 0.64, 10), 32 * u * widthScale, bh * 0.32, 12 * u);
      }
      if (allowHigh) {
        emitGeoTo(getNear, 'gold-accent', new THREE.CylinderGeometry(2.2 * u, 2.2 * u, 10 * u, 6), 0, bh * 0.4, bw * 1.08);
      }
      return true;
    }

    case 'bed': {
      const woodMain = resolveWoodSurface(materialStyle);
      const bw = 82 * u * widthScale;
      const bh = 22 * u * heightScale;
      baseBox(woodMain, 0, bh * 0.55, 0, bw, bh, 62 * u);
      baseBox('fabric-crimson', 0, bh * 1.08, 6 * u, bw * 0.9, 6 * u, 44 * u);
      if (allowMid) {
        emitBoxTo(getMid, 'plaster', 0, bh * 1.18, -18 * u, bw * 0.78, 7 * u, 16 * u);
        emitBoxTo(getMid, woodMain, 0, bh * 1.2, -30 * u, bw * 1.02, 30 * u, 5 * u);
      }
      return true;
    }

    case 'chest': {
      const woodMain = resolveWoodSurface(materialStyle);
      const metalKey: AtlasThreeSurfaceKey =
        resolved.variant?.id === 'reisekiste' ? 'iron-dark' : 'gold-accent';
      const cw = 52 * u * widthScale;
      const ch = 28 * u * heightScale;
      const cd = 34 * u;
      baseBox(woodMain, 0, ch * 0.46, 0, cw, ch * 0.78, cd);
      if (allowMid) {
        emitBoxTo(getMid, woodMain, 0, ch * 0.92, 0, cw * 1.02, ch * 0.24, cd * 1.02);
        emitBoxTo(getMid, metalKey, -cw * 0.32, ch * 0.56, 0, 4.5 * u, ch * 0.92, cd * 1.06);
        emitBoxTo(getMid, metalKey, cw * 0.32, ch * 0.56, 0, 4.5 * u, ch * 0.92, cd * 1.06);
      }
      if (allowHigh) {
        emitBoxTo(getNear, metalKey, 0, ch * 0.74, cd * 0.52, 8 * u, 9 * u, 3 * u);
      }
      aoDiscs.push({ x, y: elev + 0.14, z, radius: cw * 0.65 });
      return true;
    }

    case 'rug': {
      const rw = 86 * u * widthScale;
      const rd = 54 * u;
      baseBox('fabric-crimson', 0, 0.9 * u, 0, rw, 1.8 * u, rd);
      if (allowMid) {
        emitBoxTo(getMid, 'gold-accent', 0, 1.3 * u, 0, rw * 0.88, 1.2 * u, rd * 0.84);
      }
      return true;
    }

    case 'lamp': {
      const lh = 42 * u * heightScale;
      const colKey = resolveStoneSurface(materialStyle);
      baseBox(colKey, 0, lh * 0.45, 0, 8 * u * widthScale, lh * 0.9, 8 * u * widthScale);
      baseGeo('flame', new THREE.OctahedronGeometry(5.5 * u, 0), 0, lh + 4 * u, 0);
      if (allowMid) {
        emitBoxTo(getMid, 'iron-dark', 0, lh * 0.92, 0, 14 * u * widthScale, 5 * u, 14 * u * widthScale);
      }
      if (allowHigh) {
        emitBoxTo(getNear, colKey, 0, 3 * u, 0, 14 * u * widthScale, 6 * u, 14 * u * widthScale);
      }
      torches.push({
        id,
        position: new THREE.Vector3(x, elev + lh + 6 * u, z),
        radius: Math.max(130, 420 * u),
      });
      return true;
    }

    case 'stairs': {
      const stairW = 36 * u * widthScale;
      const runLen = 68 * u;
      const treadKey: AtlasThreeSurfaceKey = materialStyle === 'timber' ? 'wood' : 'wall';
      const trimKey: AtlasThreeSurfaceKey = materialStyle === 'timber' ? 'wood-dark' : 'rock';
      const steps = allowMid ? 8 : 4;
      const riseTotal =
        (opts.stairRiseTotal && opts.stairRiseTotal > 1 ? opts.stairRiseTotal : 32 * u) *
        heightScale;
      const treadH = riseTotal / steps;
      const treadD = runLen / steps;
      for (let si = 0; si < steps; si += 1) {
        const sy = (si + 0.5) * treadH;
        const sz = -runLen * 0.5 + (si + 0.5) * treadD;
        baseBox(treadKey, 0, sy, sz, stairW, treadH * 0.95, treadD * 1.06);
      }
      if (allowMid) {
        for (const side of [-1, 1]) {
          emitBoxTo(
            getMid,
            trimKey,
            side * (stairW * 0.5 + 1.5 * u),
            riseTotal * 0.5,
            0,
            3 * u,
            riseTotal * 0.35,
            runLen * 1.04,
          );
        }
      }
      aoDiscs.push({ x, y: elev + 0.14, z, radius: 40 * u * widthScale });
      return true;
    }

    case 'altar': {
      const aw = 68 * u * widthScale;
      const ah = 26 * u * heightScale;
      const stoneKey = resolveStoneSurface(materialStyle);
      baseBox(stoneKey, 0, 5 * u, 0, aw * 1.24, 10 * u, 50 * u);
      baseBox('wall', 0, ah * 0.65, 0, aw, ah * 0.72, 34 * u);
      aoDiscs.push({ x, y: elev + 0.14, z, radius: aw * 0.75 });
      if (allowMid) {
        emitGeoTo(getMid, 'iron-dark', new THREE.CylinderGeometry(8 * u, 5 * u, 8 * u, 8), 0, ah + 6 * u, 0);
        emitGeoTo(getMid, 'flame', new THREE.OctahedronGeometry(4.8 * u, 0), 0, ah + 13 * u, 0);
      }
      if (allowHigh) {
        emitBoxTo(getNear, 'gold-accent', 0, ah * 1.02, 16 * u, aw * 0.84, 3 * u, 3 * u);
        emitBoxTo(getNear, 'fabric-crimson', 0, ah * 1.04, 0, aw * 0.36, 2 * u, 36 * u);
        torches.push({
          id: `${id}:altar`,
          position: new THREE.Vector3(x, elev + ah + 15 * u, z),
          radius: Math.max(120, 260 * u),
        });
      }
      return true;
    }
  }
}
