/**
 * cloth-capsule-colliders — Humanoid capsule collider rig for the 55-bone VRM-1.0 skeleton (CC-12, #1588).
 * Location: src/infrastructure/solavis-engine/cloth-capsule-colliders.ts
 *
 * Defines 13 stature-scaled capsules spanning 15 named bones (incl. knee joint spheres).
 * Zero React, zero `src/app/**`, zero `server/**` imports. Zero per-frame heap allocations.
 */
import * as THREE from 'three';

export type SolavisClothCapsuleId =
  | 'pelvis'
  | 'spine'
  | 'chest'
  | 'leftUpperLeg'
  | 'leftLowerLeg'
  | 'leftKnee'
  | 'rightUpperLeg'
  | 'rightLowerLeg'
  | 'rightKnee'
  | 'leftUpperArm'
  | 'leftLowerArm'
  | 'rightUpperArm'
  | 'rightLowerArm';

export interface SolavisClothCapsuleSpec {
  readonly id: SolavisClothCapsuleId;
  readonly startBone: string;
  readonly endBone: string | null;
  readonly radiusAt170Cm: number;
  readonly minRadiusM: number;
  readonly maxRadiusM: number;
  readonly startOffsetLocal?: readonly [number, number, number];
  readonly endOffsetLocal?: readonly [number, number, number];
  readonly isJointSphere?: boolean;
}

export interface SolavisClothCapsule {
  readonly id: SolavisClothCapsuleId;
  ax: number;
  ay: number;
  az: number;
  bx: number;
  by: number;
  bz: number;
  radius: number;
  active: boolean;
}

export interface SolavisClothCapsuleRigOptions {
  readonly radiusMarginM?: number;
  readonly heightScaleOverride?: number;
  readonly includeArms?: boolean;
  readonly customSpecs?: readonly SolavisClothCapsuleSpec[];
}

export const SOLAVIS_HUMANOID_CLOTH_CAPSULE_SPECS: readonly SolavisClothCapsuleSpec[] = Object.freeze([
  { id: 'pelvis', startBone: 'hips', endBone: 'spine', radiusAt170Cm: 0.142, minRadiusM: 0.09, maxRadiusM: 0.22 },
  { id: 'spine', startBone: 'spine', endBone: 'chest', radiusAt170Cm: 0.132, minRadiusM: 0.085, maxRadiusM: 0.21 },
  { id: 'chest', startBone: 'chest', endBone: 'upperChest', radiusAt170Cm: 0.145, minRadiusM: 0.095, maxRadiusM: 0.23 },
  { id: 'leftUpperLeg', startBone: 'leftUpperLeg', endBone: 'leftLowerLeg', radiusAt170Cm: 0.088, minRadiusM: 0.055, maxRadiusM: 0.145 },
  { id: 'leftLowerLeg', startBone: 'leftLowerLeg', endBone: 'leftFoot', radiusAt170Cm: 0.064, minRadiusM: 0.04, maxRadiusM: 0.11 },
  { id: 'leftKnee', startBone: 'leftLowerLeg', endBone: null, radiusAt170Cm: 0.072, minRadiusM: 0.046, maxRadiusM: 0.12, isJointSphere: true },
  { id: 'rightUpperLeg', startBone: 'rightUpperLeg', endBone: 'rightLowerLeg', radiusAt170Cm: 0.088, minRadiusM: 0.055, maxRadiusM: 0.145 },
  { id: 'rightLowerLeg', startBone: 'rightLowerLeg', endBone: 'rightFoot', radiusAt170Cm: 0.064, minRadiusM: 0.04, maxRadiusM: 0.11 },
  { id: 'rightKnee', startBone: 'rightLowerLeg', endBone: null, radiusAt170Cm: 0.072, minRadiusM: 0.046, maxRadiusM: 0.12, isJointSphere: true },
  { id: 'leftUpperArm', startBone: 'leftUpperArm', endBone: 'leftLowerArm', radiusAt170Cm: 0.052, minRadiusM: 0.032, maxRadiusM: 0.09 },
  { id: 'leftLowerArm', startBone: 'leftLowerArm', endBone: 'leftHand', radiusAt170Cm: 0.044, minRadiusM: 0.028, maxRadiusM: 0.078 },
  { id: 'rightUpperArm', startBone: 'rightUpperArm', endBone: 'rightLowerArm', radiusAt170Cm: 0.052, minRadiusM: 0.032, maxRadiusM: 0.09 },
  { id: 'rightLowerArm', startBone: 'rightLowerArm', endBone: 'rightHand', radiusAt170Cm: 0.044, minRadiusM: 0.028, maxRadiusM: 0.078 },
]);

const ARM_CAPSULE_IDS: ReadonlySet<SolavisClothCapsuleId> = new Set([
  'leftUpperArm',
  'leftLowerArm',
  'rightUpperArm',
  'rightLowerArm',
]);

const STATURE_CHAINS: ReadonlyArray<readonly string[]> = [
  ['hips', 'spine', 'chest', 'upperChest', 'head'],
  ['hips', 'leftUpperLeg', 'leftLowerLeg', 'leftFoot'],
];

interface BoundCapsuleEntry {
  readonly capsule: SolavisClothCapsule;
  readonly spec: SolavisClothCapsuleSpec;
  readonly baseRadius: number;
  readonly bindScale: number;
  readonly startNode: THREE.Object3D;
  readonly endNode: THREE.Object3D | null;
}

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function finiteOr(v: number | undefined, fallback: number): number {
  return typeof v === 'number' && Number.isFinite(v) ? v : fallback;
}

interface ClosestHit {
  cx: number;
  cy: number;
  cz: number;
  dx: number;
  dy: number;
  dz: number;
  abx: number;
  aby: number;
  abz: number;
  abLenSq: number;
  distSq: number;
  effRadius: number;
}

const SCRATCH_HIT: ClosestHit = {
  cx: 0, cy: 0, cz: 0,
  dx: 0, dy: 0, dz: 0,
  abx: 0, aby: 0, abz: 0,
  abLenSq: 0, distSq: 0, effRadius: 0,
};

function evalClosest(
  px: number,
  py: number,
  pz: number,
  capsule: SolavisClothCapsule,
  marginM: number,
): boolean {
  if (!capsule.active) return false;
  if (!Number.isFinite(px) || !Number.isFinite(py) || !Number.isFinite(pz)) return false;
  if (
    !Number.isFinite(capsule.ax) || !Number.isFinite(capsule.ay) || !Number.isFinite(capsule.az)
    || !Number.isFinite(capsule.bx) || !Number.isFinite(capsule.by) || !Number.isFinite(capsule.bz)
    || !Number.isFinite(capsule.radius) || !Number.isFinite(marginM)
  ) {
    return false;
  }
  const abx = capsule.bx - capsule.ax;
  const aby = capsule.by - capsule.ay;
  const abz = capsule.bz - capsule.az;
  const abLenSq = abx * abx + aby * aby + abz * abz;
  let t = 0;
  if (Number.isFinite(abLenSq) && abLenSq > 1e-10) {
    const rawT = ((px - capsule.ax) * abx + (py - capsule.ay) * aby + (pz - capsule.az) * abz) / abLenSq;
    if (!Number.isFinite(rawT)) return false;
    t = clamp(rawT, 0, 1);
  }
  const cx = capsule.ax + abx * t;
  const cy = capsule.ay + aby * t;
  const cz = capsule.az + abz * t;
  const dx = px - cx;
  const dy = py - cy;
  const dz = pz - cz;
  const distSq = dx * dx + dy * dy + dz * dz;
  const effRadius = Math.max(0, capsule.radius + marginM);
  if (!Number.isFinite(distSq) || !Number.isFinite(effRadius)) return false;
  SCRATCH_HIT.cx = cx; SCRATCH_HIT.cy = cy; SCRATCH_HIT.cz = cz;
  SCRATCH_HIT.dx = dx; SCRATCH_HIT.dy = dy; SCRATCH_HIT.dz = dz;
  SCRATCH_HIT.abx = abx; SCRATCH_HIT.aby = aby; SCRATCH_HIT.abz = abz;
  SCRATCH_HIT.abLenSq = abLenSq; SCRATCH_HIT.distSq = distSq; SCRATCH_HIT.effRadius = effRadius;
  return true;
}

export function computeCapsulePenetrationDepth(
  px: number,
  py: number,
  pz: number,
  capsule: SolavisClothCapsule,
  marginM = 0,
): number {
  if (!evalClosest(px, py, pz, capsule, marginM)) return 0;
  const { distSq, effRadius } = SCRATCH_HIT;
  if (distSq >= effRadius * effRadius) return 0;
  return effRadius - Math.sqrt(distSq);
}

/** Zero-allocation outward projection onto capsule surface with perpendicular centerline fallback. */
export function projectPointOutsideCapsule(
  px: number,
  py: number,
  pz: number,
  capsule: SolavisClothCapsule,
  marginM: number,
  out: { x: number; y: number; z: number },
): boolean {
  if (!evalClosest(px, py, pz, capsule, marginM)) {
    if (Number.isFinite(px) && Number.isFinite(py) && Number.isFinite(pz)) {
      out.x = px;
      out.y = py;
      out.z = pz;
    }
    return false;
  }
  const { cx, cy, cz, dx, dy, dz, abx, aby, abz, abLenSq, distSq, effRadius } = SCRATCH_HIT;
  if (distSq >= effRadius * effRadius) {
    out.x = px;
    out.y = py;
    out.z = pz;
    return false;
  }
  if (distSq < 1e-16) {
    let nx = 0;
    let ny = 0;
    let nz = 1;
    if (Number.isFinite(abLenSq) && abLenSq > 1e-10) {
      const abLen = Math.sqrt(abLenSq);
      const refX = Math.abs(aby) < 0.9 * abLen ? 0 : 1;
      const refY = Math.abs(aby) < 0.9 * abLen ? 1 : 0;
      nx = -abz * refY;
      ny = abz * refX;
      nz = abx * refY - aby * refX;
      const nLen = Math.hypot(nx, ny, nz) || 1;
      nx /= nLen;
      ny /= nLen;
      nz /= nLen;
    }
    out.x = cx + nx * effRadius;
    out.y = cy + ny * effRadius;
    out.z = cz + nz * effRadius;
    return true;
  }
  const invDist = 1 / Math.sqrt(distSq);
  out.x = cx + dx * invDist * effRadius;
  out.y = cy + dy * invDist * effRadius;
  out.z = cz + dz * invDist * effRadius;
  return true;
}

interface BoneLookup {
  exact: Map<string, THREE.Object3D>;
  lower: Map<string, THREE.Object3D>;
}

function collectBoneLookup(rootOrSkeleton: THREE.Object3D | THREE.Skeleton): BoneLookup {
  const exact = new Map<string, THREE.Object3D>();
  const lower = new Map<string, THREE.Object3D>();
  const addNode = (node: THREE.Object3D | null | undefined): void => {
    if (!node?.name) return;
    const isBone = node instanceof THREE.Bone;
    const prev = exact.get(node.name);
    if (!prev || (isBone && !(prev instanceof THREE.Bone))) {
      exact.set(node.name, node);
    }
    const key = node.name.toLowerCase();
    const prevL = lower.get(key);
    if (!prevL || (isBone && !(prevL instanceof THREE.Bone))) {
      lower.set(key, node);
    }
  };
  if (rootOrSkeleton instanceof THREE.Skeleton) {
    for (const bone of rootOrSkeleton.bones) addNode(bone);
  } else {
    rootOrSkeleton.traverse(addNode);
  }
  return { exact, lower };
}

function findBone(lookup: BoneLookup, name: string): THREE.Object3D | null {
  return lookup.exact.get(name) ?? lookup.lower.get(name.toLowerCase()) ?? null;
}

function writeOffsetWorldPoint(
  node: THREE.Object3D,
  offset: readonly [number, number, number] | undefined,
  outCapsule: SolavisClothCapsule,
  isEnd: boolean,
): void {
  const e = node.matrixWorld.elements;
  let x = e[12];
  let y = e[13];
  let z = e[14];
  if (offset) {
    const ox = finiteOr(offset[0], 0);
    const oy = finiteOr(offset[1], 0);
    const oz = finiteOr(offset[2], 0);
    x += e[0] * ox + e[4] * oy + e[8] * oz;
    y += e[1] * ox + e[5] * oy + e[9] * oz;
    z += e[2] * ox + e[6] * oy + e[10] * oz;
  }
  if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) {
    outCapsule.active = false;
    return;
  }
  if (isEnd) {
    outCapsule.bx = x;
    outCapsule.by = y;
    outCapsule.bz = z;
  } else {
    outCapsule.ax = x;
    outCapsule.ay = y;
    outCapsule.az = z;
  }
}

export class SolavisClothCapsuleRig {
  private readonly entries: BoundCapsuleEntry[] = [];
  private readonly capsules: SolavisClothCapsule[] = [];
  private readonly updateRoots: THREE.Object3D[] = [];
  private radiusMarginM = 0;
  private heightScale = 1;
  private readonly scratchPoint = { x: 0, y: 0, z: 0 };

  bind(
    rootOrSkeleton: THREE.Object3D | THREE.Skeleton,
    options: SolavisClothCapsuleRigOptions = {},
  ): number {
    this.dispose();
    const lookup = collectBoneLookup(rootOrSkeleton);

    if (rootOrSkeleton instanceof THREE.Skeleton) {
      const seen = new Set<THREE.Object3D>();
      for (const bone of rootOrSkeleton.bones) {
        if (!bone) continue;
        let top: THREE.Object3D = bone;
        while (top.parent) top = top.parent;
        if (!seen.has(top)) {
          seen.add(top);
          this.updateRoots.push(top);
        }
      }
    } else {
      this.updateRoots.push(rootOrSkeleton);
    }
    for (let i = 0; i < this.updateRoots.length; i += 1) {
      this.updateRoots[i].updateMatrixWorld(true);
    }

    this.radiusMarginM = clamp(finiteOr(options.radiusMarginM, 0), 0, 1.0);
    this.heightScale = this.computePoseIndependentHeightScale(lookup, options.heightScaleOverride);
    const includeArms = options.includeArms ?? true;
    const specs = options.customSpecs ?? SOLAVIS_HUMANOID_CLOTH_CAPSULE_SPECS;

    for (const spec of specs) {
      if (!includeArms && ARM_CAPSULE_IDS.has(spec.id)) continue;
      const startNode = findBone(lookup, spec.startBone);
      if (!startNode) continue;
      const endNode = spec.isJointSphere || !spec.endBone ? null : findBone(lookup, spec.endBone);
      if (!spec.isJointSphere && spec.endBone && !endNode) continue;
      const minR = Math.max(0.001, finiteOr(spec.minRadiusM, 0.01));
      const maxR = Math.max(minR, finiteOr(spec.maxRadiusM, 0.5));
      const baseR = Math.max(0.001, finiteOr(spec.radiusAt170Cm, minR));
      const scaledRadius = clamp(baseR * this.heightScale, minR, maxR);
      const capsule: SolavisClothCapsule = {
        id: spec.id,
        ax: 0, ay: 0, az: 0,
        bx: 0, by: 0, bz: 0,
        radius: scaledRadius,
        active: true,
      };
      const se = startNode.matrixWorld.elements;
      const bindWs = Math.hypot(se[0], se[1], se[2]);
      const bindScale = Number.isFinite(bindWs) && bindWs > 1e-4 ? bindWs : 1;
      this.entries.push({ capsule, spec, baseRadius: scaledRadius, bindScale, startNode, endNode });
      this.capsules.push(capsule);
    }

    this.updateWorldCapsules(true);
    return this.entries.length;
  }

  /** Sum Euclidean bone segment lengths along spine/leg chains so crouching/sitting never skews stature. */
  private computePoseIndependentHeightScale(lookup: BoneLookup, override?: number): number {
    if (typeof override === 'number' && Number.isFinite(override) && override > 0) {
      return clamp(override, 0.65, 1.35);
    }
    let total = 0;
    let segments = 0;
    for (const chain of STATURE_CHAINS) {
      let prev: THREE.Object3D | null = null;
      for (const name of chain) {
        const node = findBone(lookup, name);
        if (!node) continue;
        if (prev) {
          const pe = prev.matrixWorld.elements;
          const ne = node.matrixWorld.elements;
          const d = Math.hypot(ne[12] - pe[12], ne[13] - pe[13], ne[14] - pe[14]);
          if (Number.isFinite(d) && d > 1e-4) {
            total += d;
            segments += 1;
          }
        }
        prev = node;
      }
    }
    // Reference summed spine+head (0.70 m) + hip-to-ankle (0.94 m) chain length at 1.70 m stature
    if (segments >= 4 && total > 0.5) {
      return clamp(total / 1.64, 0.65, 1.35);
    }
    return 1;
  }

  getHeightScale(): number {
    return this.heightScale;
  }

  updateWorldCapsules(skipMatrixUpdate = false): number {
    if (this.entries.length === 0) return 0;
    if (!skipMatrixUpdate) {
      for (let i = 0; i < this.updateRoots.length; i += 1) {
        this.updateRoots[i].updateMatrixWorld(true);
      }
    }
    let activeCount = 0;
    for (let i = 0; i < this.entries.length; i += 1) {
      const entry = this.entries[i];
      const cap = entry.capsule;
      cap.active = true;
      const se = entry.startNode.matrixWorld.elements;
      const ws = Math.hypot(se[0], se[1], se[2]);
      const relScale = Number.isFinite(ws) && ws > 1e-4 ? ws / entry.bindScale : 1;
      cap.radius = entry.baseRadius * relScale;
      writeOffsetWorldPoint(entry.startNode, entry.spec.startOffsetLocal, cap, false);
      if (entry.endNode) {
        writeOffsetWorldPoint(entry.endNode, entry.spec.endOffsetLocal, cap, true);
      } else {
        cap.bx = cap.ax;
        cap.by = cap.ay;
        cap.bz = cap.az;
      }
      if (cap.active) activeCount += 1;
    }
    return activeCount;
  }

  getActiveCapsules(): readonly SolavisClothCapsule[] {
    return this.capsules;
  }

  projectPoint(
    px: number,
    py: number,
    pz: number,
    out: { x: number; y: number; z: number },
    extraMarginM = 0,
  ): boolean {
    if (!Number.isFinite(px) || !Number.isFinite(py) || !Number.isFinite(pz)) return false;
    let x = px;
    let y = py;
    let z = pz;
    let moved = false;
    const totalMargin = this.radiusMarginM + Math.max(0, finiteOr(extraMarginM, 0));
    for (let pass = 0; pass < 4; pass += 1) {
      let hitAny = false;
      for (let i = 0; i < this.capsules.length; i += 1) {
        const cap = this.capsules[i];
        if (!cap.active) continue;
        if (projectPointOutsideCapsule(x, y, z, cap, totalMargin, this.scratchPoint)) {
          x = this.scratchPoint.x;
          y = this.scratchPoint.y;
          z = this.scratchPoint.z;
          moved = true;
          hitAny = true;
        }
      }
      if (!hitAny) break;
    }
    out.x = x;
    out.y = y;
    out.z = z;
    return moved;
  }

  dispose(): void {
    this.entries.length = 0;
    this.capsules.length = 0;
    this.updateRoots.length = 0;
    this.radiusMarginM = 0;
    this.heightScale = 1;
  }
}
