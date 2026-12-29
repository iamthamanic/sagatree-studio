/**
 * world-roads — Reusable world-agnostic Solavis Engine renderer for terrain-conforming
 * overland road ribbons, bank-fitted sloped stone arch bridges, terrain-tilted farmland
 * aprons, and crossed leaf-card forest-edge shrubs.
 * Location: src/infrastructure/solavis-engine/world-roads.ts
 *
 * Zero React, zero `src/app/**`, zero `server/**`, zero `src/domains/**`, zero Atlas/Terra-Cona imports.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export type SolavisRoadTier = 'imperial_trade' | 'realm_road' | 'village_track';
export type SolavisFarmlandStyle = 'wheat' | 'pasture' | 'orchard' | 'terraced';
export type SolavisShrubVariant = 'fern' | 'bush' | 'heather' | 'reed';

export type SolavisRoadSegmentInput = {
  readonly tier: SolavisRoadTier;
  readonly widthWu: number;
  readonly points: readonly (readonly [number, number])[];
};

export type SolavisBridgePlacementInput = {
  readonly x: number;
  readonly z: number;
  readonly angleRad: number;
  readonly spanWu: number;
  readonly widthWu: number;
};

export type SolavisFarmlandPatchInput = {
  readonly x: number;
  readonly z: number;
  readonly rx: number;
  readonly rz: number;
  readonly angleRad: number;
  readonly style: SolavisFarmlandStyle;
};

export type SolavisShrubScatterInput = {
  readonly x: number;
  readonly z: number;
  readonly scale: number;
  readonly variant: SolavisShrubVariant;
};

export type SolavisWorldRoadsGroupInput = {
  readonly roads: readonly SolavisRoadSegmentInput[];
  readonly bridges: readonly SolavisBridgePlacementInput[];
  readonly farmlands: readonly SolavisFarmlandPatchInput[];
  readonly castBridgeShadows: boolean;
  readonly sampleY: (wx: number, wz: number) => number;
  readonly cobbleTexture?: THREE.Texture | null;
  readonly groupName?: string;
};

const FARMLAND_COLORS: Readonly<Record<SolavisFarmlandStyle, number>> = {
  wheat: 0xc2aa68,
  pasture: 0x869a58,
  orchard: 0x6f874c,
  terraced: 0xa49669,
};

const ROAD_COLORS: Readonly<Record<SolavisRoadTier, number>> = {
  imperial_trade: 0xb1a48a,
  realm_road: 0x9c8b68,
  village_track: 0x8c7d5f,
};

const SHRUB_COLORS: Readonly<Record<SolavisShrubVariant, number>> = {
  fern: 0x456f38,
  bush: 0x4e793e,
  heather: 0x776b55,
  reed: 0x74854d,
};

function markOwned<T extends THREE.Object3D>(obj: T, ownsGeo: boolean, ownsMat: boolean): T {
  obj.userData.ownsGeometry = ownsGeo;
  obj.userData.ownsMaterial = ownsMat;
  return obj;
}

function buildRoadRibbonGeometry(
  roads: readonly SolavisRoadSegmentInput[],
  sampleY: (wx: number, wz: number) => number,
): THREE.BufferGeometry | null {
  const parts: THREE.BufferGeometry[] = [];
  for (let r = 0; r < roads.length; r += 1) {
    const road = roads[r]!;
    const pts = road.points;
    if (pts.length < 2) continue;

    // Dense subdivision (<= 3.5 wu) so road ribbons hug ridges & valleys with zero clipping.
    const dense: Array<[number, number]> = [];
    for (let i = 0; i < pts.length; i += 1) {
      const cur = pts[i]!;
      dense.push([cur[0], cur[1]]);
      if (i + 1 < pts.length) {
        const nxt = pts[i + 1]!;
        const segLen = Math.hypot(nxt[0] - cur[0], nxt[1] - cur[1]);
        const sub = Math.max(1, Math.ceil(segLen / 3.5));
        for (let k = 1; k < sub; k += 1) {
          const f = k / sub;
          dense.push([cur[0] + (nxt[0] - cur[0]) * f, cur[1] + (nxt[1] - cur[1]) * f]);
        }
      }
    }

    const halfW = road.widthWu * 0.5;
    const positions: number[] = [];
    const uvs: number[] = [];
    const indices: number[] = [];
    let accLen = 0;

    for (let i = 0; i < dense.length; i += 1) {
      const cur = dense[i]!;
      const prev = dense[Math.max(0, i - 1)]!;
      const next = dense[Math.min(dense.length - 1, i + 1)]!;
      if (i > 0) accLen += Math.hypot(cur[0] - prev[0], cur[1] - prev[1]);
      const tx = next[0] - prev[0];
      const tz = next[1] - prev[1];
      const tLen = Math.hypot(tx, tz) || 1;
      const nx = -tz / tLen;
      const nz = tx / tLen;

      const lx = cur[0] + nx * halfW;
      const lz = cur[1] + nz * halfW;
      const rx = cur[0] - nx * halfW;
      const rz = cur[1] - nz * halfW;
      const lift = road.tier === 'imperial_trade' ? 0.24 : road.tier === 'realm_road' ? 0.20 : 0.16;
      const yC = Math.max(0.28, sampleY(cur[0], cur[1])) + lift;
      const yL = Math.max(0.22, sampleY(lx, lz)) + lift * 0.85;
      const yR = Math.max(0.22, sampleY(rx, rz)) + lift * 0.85;

      positions.push(lx, yL, lz, cur[0], yC, cur[1], rx, yR, rz);
      const v = accLen / Math.max(3, road.widthWu * 2.0);
      uvs.push(0, v, 0.5, v, 1, v);
    }

    for (let i = 0; i + 1 < dense.length; i += 1) {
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
    parts.push(geo);
  }
  if (parts.length === 0) return null;
  if (parts.length === 1) return parts[0]!;
  const merged = mergeGeometries(parts, false);
  for (const p of parts) p.dispose();
  return merged;
}

function appendBoxPart(
  parts: THREE.BufferGeometry[],
  w: number,
  h: number,
  d: number,
  cx: number,
  cy: number,
  cz: number,
  yawRad: number,
  pitchRad: number,
): void {
  const g = new THREE.BoxGeometry(w, h, d);
  if (pitchRad !== 0) g.rotateZ(pitchRad);
  if (yawRad !== 0) g.rotateY(yawRad);
  g.translate(cx, cy, cz);
  parts.push(g);
}

/**
 * Builds a single merged BufferGeometry containing all bank-fitted, sloped stone arch bridges.
 * Each bridge ramps cleanly from `yA` (bank A) to `yB` (bank B) with a gentle arch camber and
 * vertical abutment piers anchored deep below `min(yA, yB)` so neither high nor low bank floats or buries.
 */
function buildBankFittedBridgesGeometry(
  bridges: readonly SolavisBridgePlacementInput[],
  sampleY: (wx: number, wz: number) => number,
): THREE.BufferGeometry | null {
  const parts: THREE.BufferGeometry[] = [];
  const segs = 6;

  for (let i = 0; i < bridges.length; i += 1) {
    const b = bridges[i]!;
    const ux = Math.cos(b.angleRad);
    const uz = Math.sin(b.angleRad);
    const nx = -uz;
    const nz = ux;
    const halfSpan = b.spanWu * 0.5;
    const bankA = sampleY(b.x - ux * halfSpan, b.z - uz * halfSpan);
    const bankB = sampleY(b.x + ux * halfSpan, b.z + uz * halfSpan);
    if (Math.max(bankA, bankB) < 0.05) continue;

    const yA = Math.max(0.35, bankA) + 0.16;
    const yB = Math.max(0.35, bankB) + 0.16;
    const camber = Math.min(0.65, b.spanWu * 0.032);
    const deckAt = (t: number): number => yA + (yB - yA) * t + camber * Math.sin(Math.PI * t);
    const yaw = -b.angleRad;
    const deckThick = 0.24;
    const parapetH = 0.28;
    const parapetW = Math.max(0.18, b.widthWu * 0.09);
    const parapetOff = b.widthWu * 0.46;

    for (let s = 0; s < segs; s += 1) {
      const t0 = s / segs;
      const t1 = (s + 1) / segs;
      const tMid = (t0 + t1) * 0.5;
      const d0 = (t0 - 0.5) * b.spanWu;
      const d1 = (t1 - 0.5) * b.spanWu;
      const dMid = (tMid - 0.5) * b.spanWu;
      const segDx = d1 - d0;
      const y0 = deckAt(t0);
      const y1 = deckAt(t1);
      const segDy = y1 - y0;
      const segLen = Math.hypot(segDx, segDy) * 1.04;
      const pitch = Math.atan2(segDy, segDx);
      const yMid = (y0 + y1) * 0.5;
      const cx = b.x + ux * dMid;
      const cz = b.z + uz * dMid;

      appendBoxPart(parts, segLen, deckThick, b.widthWu, cx, yMid - deckThick * 0.5, cz, yaw, pitch);
      appendBoxPart(
        parts,
        segLen,
        parapetH,
        parapetW,
        cx + nx * parapetOff,
        yMid + parapetH * 0.45,
        cz + nz * parapetOff,
        yaw,
        pitch,
      );
      appendBoxPart(
        parts,
        segLen,
        parapetH,
        parapetW,
        cx - nx * parapetOff,
        yMid + parapetH * 0.45,
        cz - nz * parapetOff,
        yaw,
        pitch,
      );
    }

    // Deep vertical bank abutment piers anchoring both ends below the lower bank / riverbed.
    const pierBottom = Math.min(yA, yB) - 5.5;
    const pierW = Math.max(0.75, b.spanWu * 0.08);
    for (const tPier of [0.06, 0.94]) {
      const dPier = (tPier - 0.5) * b.spanWu;
      const px = b.x + ux * dPier;
      const pz = b.z + uz * dPier;
      const pierTop = deckAt(tPier) - 0.05;
      const pierH = Math.max(1.2, pierTop - pierBottom);
      appendBoxPart(parts, pierW, pierH, b.widthWu * 1.08, px, pierBottom + pierH * 0.5, pz, yaw, 0);
    }
  }

  if (parts.length === 0) return null;
  if (parts.length === 1) return parts[0]!;
  const merged = mergeGeometries(parts, false);
  for (const p of parts) p.dispose();
  if (!merged) return null;
  merged.computeVertexNormals();
  return merged;
}

function buildShrubUnitGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const angles = [0, Math.PI / 3, (2 * Math.PI) / 3];
  for (const ang of angles) {
    const plane = new THREE.PlaneGeometry(0.95, 0.62);
    plane.translate(0, 0.28, 0);
    plane.rotateY(ang);
    parts.push(plane);
  }
  const merged = mergeGeometries(parts, false);
  for (const p of parts) p.dispose();
  if (!merged) return new THREE.PlaneGeometry(0.8, 0.6);
  merged.computeVertexNormals();
  return merged;
}

function buildFarmlandPatchMesh(
  patches: readonly SolavisFarmlandPatchInput[],
  sampleY: (wx: number, wz: number) => number,
): THREE.Group | null {
  if (patches.length === 0) return null;
  const grp = new THREE.Group();
  grp.name = 'solavis:world-farmlands';

  // Build subdivided terrain-conforming elliptical discs (single merged draw call per group)
  // so patches hug curved slopes with zero buried or floating rims.
  const parts: THREE.BufferGeometry[] = [];
  const radSteps = 2;
  const angSteps = 12;

  for (let i = 0; i < patches.length; i += 1) {
    const p = patches[i]!;
    // Forward transform uses +angleRad so rendered ellipse matches isInsideFarmland inverse (-angleRad).
    const cosA = Math.cos(p.angleRad);
    const sinA = Math.sin(p.angleRad);
    const col = new THREE.Color(FARMLAND_COLORS[p.style]);
    const positions: number[] = [];
    const colors: number[] = [];
    const indices: number[] = [];

    const pushVert = (wx: number, wz: number): void => {
      const wy = Math.max(0.28, sampleY(wx, wz)) + 0.14;
      positions.push(wx, wy, wz);
      colors.push(col.r, col.g, col.b);
    };

    pushVert(p.x, p.z);
    for (let r = 1; r <= radSteps; r += 1) {
      const frac = r / radSteps;
      for (let a = 0; a < angSteps; a += 1) {
        const theta = (a / angSteps) * Math.PI * 2;
        const lx = Math.cos(theta) * p.rx * frac;
        const lz = Math.sin(theta) * p.rz * frac;
        const wx = p.x + lx * cosA - lz * sinA;
        const wz = p.z + lx * sinA + lz * cosA;
        pushVert(wx, wz);
      }
    }

    for (let a = 0; a < angSteps; a += 1) {
      const nxt = (a + 1) % angSteps;
      indices.push(0, 1 + nxt, 1 + a);
    }
    for (let r = 1; r < radSteps; r += 1) {
      const base0 = 1 + (r - 1) * angSteps;
      const base1 = 1 + r * angSteps;
      for (let a = 0; a < angSteps; a += 1) {
        const nxt = (a + 1) % angSteps;
        indices.push(base0 + a, base0 + nxt, base1 + nxt, base0 + a, base1 + nxt, base1 + a);
      }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    parts.push(geo);
  }

  const merged = parts.length === 1 ? parts[0]! : mergeGeometries(parts, false);
  if (parts.length > 1) {
    for (const part of parts) part.dispose();
  }
  if (!merged) return null;

  const mat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    vertexColors: true,
    roughness: 0.96,
    metalness: 0.0,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
    transparent: true,
    opacity: 0.38,
    depthWrite: false,
  });

  const mesh = markOwned(new THREE.Mesh(merged, mat), true, true);
  mesh.name = 'solavis:world-farmland-patches';
  mesh.receiveShadow = true;
  mesh.castShadow = false;
  mesh.renderOrder = 0;
  grp.add(mesh);
  return grp;
}

export function buildSolavisWorldRoadsGroup(input: SolavisWorldRoadsGroupInput): THREE.Group | null {
  if (input.roads.length === 0 && input.bridges.length === 0 && input.farmlands.length === 0) {
    return null;
  }

  const group = new THREE.Group();
  group.name = input.groupName ?? 'solavis:world-roads';

  // 1) Terrain-conforming road ribbons grouped by tier (at most 3 draw calls).
  for (const tier of ['imperial_trade', 'realm_road', 'village_track'] as const) {
    const list = input.roads.filter((rd) => rd.tier === tier);
    if (list.length === 0) continue;
    const geo = buildRoadRibbonGeometry(list, input.sampleY);
    if (!geo) continue;
    const mat = new THREE.MeshStandardMaterial({
      color: ROAD_COLORS[tier],
      map: tier === 'imperial_trade' ? (input.cobbleTexture ?? null) : null,
      roughness: 0.96,
      metalness: 0.0,
      transparent: tier !== 'imperial_trade',
      opacity: tier === 'imperial_trade' ? 1.0 : tier === 'realm_road' ? 0.65 : 0.55,
      depthWrite: tier === 'imperial_trade',
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    const mesh = markOwned(new THREE.Mesh(geo, mat), true, true);
    mesh.name = `solavis:world-roads:${tier}`;
    mesh.receiveShadow = true;
    mesh.castShadow = false;
    mesh.renderOrder = 2;
    group.add(mesh);
  }

  // 2) Single merged mesh of bank-fitted, sloped 3D stone arch bridges.
  if (input.bridges.length > 0) {
    const bridgeGeo = buildBankFittedBridgesGeometry(input.bridges, input.sampleY);
    if (bridgeGeo) {
      const bridgeMat = new THREE.MeshStandardMaterial({
        color: 0xa79f91,
        map: input.cobbleTexture ?? null,
        roughness: 0.88,
        metalness: 0.02,
      });
      const mesh = markOwned(new THREE.Mesh(bridgeGeo, bridgeMat), true, true);
      mesh.name = 'solavis:world-river-bridges';
      mesh.castShadow = input.castBridgeShadows;
      mesh.receiveShadow = true;
      mesh.renderOrder = 3;
      group.add(mesh);
    }
  }

  // 3) Subtle terrain-tilted farmland aprons around settlements.
  const farmGrp = buildFarmlandPatchMesh(input.farmlands, input.sampleY);
  if (farmGrp) group.add(farmGrp);

  return group.children.length > 0 ? group : null;
}

export function buildSolavisShrubsMesh(
  shrubs: readonly SolavisShrubScatterInput[],
  sampleY: (wx: number, wz: number) => number,
  meshName = 'solavis:world-edge-shrubs',
): THREE.InstancedMesh | null {
  if (shrubs.length === 0) return null;
  const geo = buildShrubUnitGeometry();
  const mat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.92,
    metalness: 0.0,
    side: THREE.DoubleSide,
  });
  const inst = markOwned(new THREE.InstancedMesh(geo, mat, shrubs.length), true, true);
  inst.name = meshName;
  inst.castShadow = false;
  inst.receiveShadow = true;
  inst.frustumCulled = true;
  const dummy = new THREE.Object3D();
  const col = new THREE.Color();
  for (let i = 0; i < shrubs.length; i += 1) {
    const s = shrubs[i]!;
    const gy = sampleY(s.x, s.z);
    dummy.position.set(s.x, gy - 0.03, s.z);
    dummy.rotation.set(0, (((i * 2654435761) >>> 0) % 360) * (Math.PI / 180), 0);
    dummy.scale.set(s.scale, s.variant === 'reed' ? s.scale * 1.45 : s.scale, s.scale);
    dummy.updateMatrix();
    inst.setMatrixAt(i, dummy.matrix);
    col.setHex(SHRUB_COLORS[s.variant]);
    inst.setColorAt(i, col);
  }
  inst.instanceMatrix.needsUpdate = true;
  if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
  inst.computeBoundingSphere();
  return inst;
}

/** Disposes every InstancedMesh and every owned Mesh geometry/material under a world roads/forest group. */
export function disposeSolavisWorldRoadsGroup(group: THREE.Group | null): void {
  if (!group) return;
  group.traverse((obj) => {
    if (obj instanceof THREE.InstancedMesh) {
      if (obj.userData.ownsGeometry) obj.geometry.dispose();
      if (obj.userData.ownsMaterial) {
        const mat = obj.material;
        if (Array.isArray(mat)) mat.forEach((m) => m.dispose());
        else mat.dispose();
      }
      obj.dispose();
    } else if (obj instanceof THREE.Mesh) {
      if (obj.userData.ownsGeometry) obj.geometry.dispose();
      if (obj.userData.ownsMaterial) {
        const mat = obj.material;
        if (Array.isArray(mat)) mat.forEach((m) => m.dispose());
        else mat.dispose();
      }
    }
  });
}
