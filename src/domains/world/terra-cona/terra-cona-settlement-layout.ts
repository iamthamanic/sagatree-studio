/**
 * terra-cona-settlement-layout — Clean, non-clumped deterministic village/harbor
 * layout planner for secondary settlements (Moraport, Kuusi, etc.).
 * Location: src/domains/world/terra-cona/terra-cona-settlement-layout.ts
 *
 * Pure domain module: zero React, Three.js, DOM, or HTTP imports.
 */

import {
  obbsOverlapStrict,
  type OrientedBox2D,
} from '../city-blueprint/city-world-obb-layout';

export type SettlementBuildingSlot = {
  readonly slotIndex: number;
  readonly wx: number;
  readonly wz: number;
  readonly rotRad: number;
  readonly scale: number;
  readonly halfW: number;
  readonly halfD: number;
  readonly isLandmark: boolean;
  readonly role: 'civic' | 'house' | 'harbor';
};

export type SettlementStreetSegment = {
  readonly ax: number;
  readonly az: number;
  readonly bx: number;
  readonly bz: number;
  readonly widthWu: number;
};

export type CleanSettlementLayout = {
  readonly axisAngleRad: number;
  readonly plazaX: number;
  readonly plazaZ: number;
  readonly plazaRadiusWu: number;
  readonly isCoastalHarbor: boolean;
  readonly streets: readonly SettlementStreetSegment[];
  readonly slots: readonly SettlementBuildingSlot[];
};

function hashText(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i += 1) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/**
 * Detects shoreline normal direction by probing 12 compass points around `(centerX, centerZ)`.
 * Returns the angle pointing FROM land TOWARD open water (for harbor town orientation like Moraport).
 */
function detectCoastalAngle(
  centerX: number,
  centerZ: number,
  sampleY: (x: number, z: number) => number,
  waterLevel: number,
): number | null {
  const probes = 12;
  const radii = [6.5, 11.5, 17.5];
  let waterDirX = 0;
  let waterDirZ = 0;
  let waterHits = 0;
  for (const r of radii) {
    for (let i = 0; i < probes; i += 1) {
      const a = (i / probes) * Math.PI * 2;
      const px = centerX + Math.cos(a) * r;
      const pz = centerZ + Math.sin(a) * r;
      const y = sampleY(px, pz);
      if (Number.isFinite(y) && y <= waterLevel + 0.12) {
        const w = 1 / r;
        waterDirX += Math.cos(a) * w;
        waterDirZ += Math.sin(a) * w;
        waterHits += 1;
      }
    }
  }
  if (waterHits === 0 || Math.hypot(waterDirX, waterDirZ) < 1e-4) return null;
  return Math.atan2(waterDirZ, waterDirX);
}

/**
 * Plans a crisp, zero-overlap village or harbor settlement layout along a main street
 * (plus optional cross-street for medium towns) and central plaza.
 */
export function planCleanSettlementLayout(args: {
  readonly slug: string;
  readonly centerX: number;
  readonly centerZ: number;
  readonly tier: 'capital' | 'medium' | 'small';
  readonly realmId: number;
  readonly sampleY: (x: number, z: number) => number;
  readonly waterLevel?: number;
}): CleanSettlementLayout {
  const { slug, centerX, centerZ, tier, realmId, sampleY } = args;
  const waterLevel = args.waterLevel ?? 0;
  const dryMinY = waterLevel + 0.14;
  const seed = hashText(slug);

  const seaAngle = detectCoastalAngle(centerX, centerZ, sampleY, waterLevel);
  const isCoastalHarbor = seaAngle !== null;
  // Orient main street parallel to coastline when harbor, otherwise deterministic angle.
  const axisAngleRad =
    seaAngle !== null
      ? seaAngle + Math.PI * 0.5
      : ((seed % 360) * Math.PI) / 180;

  const dirX = Math.cos(axisAngleRad);
  const dirZ = Math.sin(axisAngleRad);
  const perpX = -dirZ;
  const perpZ = dirX;

  const isCap = tier === 'capital';
  const isMed = tier === 'medium';
  const streetHalfLen = isCap ? 14.0 : isMed ? 10.5 : 7.0;
  const streetWidthWu = isCap ? 2.4 : isMed ? 1.8 : 1.4;
  const plazaRadiusWu = isCap ? 4.2 : isMed ? 2.8 : 2.1;

  const streets: SettlementStreetSegment[] = [
    {
      ax: centerX - dirX * streetHalfLen,
      az: centerZ - dirZ * streetHalfLen,
      bx: centerX + dirX * streetHalfLen,
      bz: centerZ + dirZ * streetHalfLen,
      widthWu: streetWidthWu,
    },
  ];
  if (isCap || isMed) {
    const crossHalf = isCap ? 10.5 : 7.2;
    streets.push({
      ax: centerX - perpX * crossHalf,
      az: centerZ - perpZ * crossHalf,
      bx: centerX + perpX * crossHalf,
      bz: centerZ + perpZ * crossHalf,
      widthWu: streetWidthWu * 0.82,
    });
  }

  // Deterministic candidate offsets on both sides of the main street (never on the street!).
  const setOff = streetWidthWu * 0.5 + (isCap ? 3.2 : isMed ? 2.4 : 2.0);
  const candidates: Array<{ along: number; across: number; isLandmark: boolean; role: 'civic' | 'house' | 'harbor'; scale: number }> =
    isCap
      ? [
          { along: streetWidthWu * 0.5 + 3.6, across: setOff + 1.4, isLandmark: true, role: 'civic', scale: 1.25 },
          { along: -6.2, across: -setOff, isLandmark: false, role: 'house', scale: 0.78 },
          { along: 6.2, across: -setOff, isLandmark: false, role: 'house', scale: 0.78 },
          { along: -7.5, across: setOff, isLandmark: false, role: 'house', scale: 0.75 },
          { along: 7.5, across: setOff, isLandmark: false, role: 'house', scale: 0.75 },
          { along: -12.4, across: -setOff, isLandmark: false, role: isCoastalHarbor ? 'harbor' : 'house', scale: 0.72 },
          { along: 12.4, across: setOff, isLandmark: false, role: isCoastalHarbor ? 'harbor' : 'house', scale: 0.72 },
        ]
      : isMed
        ? [
            { along: streetWidthWu * 0.5 + 2.6, across: -setOff - 0.8, isLandmark: true, role: 'civic', scale: 0.88 },
            { along: -5.4, across: setOff, isLandmark: false, role: isCoastalHarbor ? 'harbor' : 'house', scale: 0.64 },
            { along: 5.4, across: setOff, isLandmark: false, role: 'house', scale: 0.64 },
            { along: -6.0, across: -setOff, isLandmark: false, role: 'house', scale: 0.62 },
            { along: 6.0, across: -setOff, isLandmark: false, role: isCoastalHarbor ? 'harbor' : 'house', scale: 0.62 },
          ]
        : [
            { along: -3.2, across: setOff, isLandmark: false, role: isCoastalHarbor ? 'harbor' : 'house', scale: 0.58 },
            { along: 3.2, across: -setOff, isLandmark: false, role: 'house', scale: 0.58 },
            { along: 3.6, across: setOff, isLandmark: false, role: 'house', scale: 0.54 },
          ];

  const placedObbs: OrientedBox2D[] = [];
  const slots: SettlementBuildingSlot[] = [];
  const maxSlots = isCap ? 7 : isMed ? 4 : 2;
  const streetAngleRotY = -axisAngleRad;

  for (let i = 0; i < candidates.length && slots.length < maxSlots; i += 1) {
    const c = candidates[i]!;
    const wx = centerX + dirX * c.along + perpX * c.across;
    const wz = centerZ + dirZ * c.along + perpZ * c.across;
    // Rotate house facade strictly toward the main street.
    const rotRad = streetAngleRotY + (c.across > 0 ? Math.PI : 0);
    const halfW = (c.isLandmark ? 2.1 : 1.45) * c.scale;
    const halfD = (c.isLandmark ? 1.8 : 1.25) * c.scale;
    const obb: OrientedBox2D = { id: `${slug}-s${i}`, wx, wz, rotRad, halfW, halfD };

    // Ensure dry land at center and slight spread
    const yC = sampleY(wx, wz);
    const dryOk =
      Number.isFinite(yC) &&
      yC > dryMinY &&
      sampleY(wx + halfW * 0.5, wz) > dryMinY &&
      sampleY(wx - halfW * 0.5, wz) > dryMinY &&
      sampleY(wx, wz + halfD * 0.5) > dryMinY &&
      sampleY(wx, wz - halfD * 0.5) > dryMinY;

    if (!dryOk) {
      // Fallback: nudge inland away from sea along perpendicular axis if coastal
      const nudgeX = seaAngle !== null ? -Math.cos(seaAngle) * 3.8 : perpX * (c.across > 0 ? -3.4 : 3.4);
      const nudgeZ = seaAngle !== null ? -Math.sin(seaAngle) * 3.8 : perpZ * (c.across > 0 ? -3.4 : 3.4);
      const fx = wx + nudgeX;
      const fz = wz + nudgeZ;
      const fy = sampleY(fx, fz);
      if (!(Number.isFinite(fy) && fy > dryMinY)) continue;
      const fObb: OrientedBox2D = { id: `${slug}-s${i}`, wx: fx, wz: fz, rotRad, halfW, halfD };
      if (placedObbs.some((p) => obbsOverlapStrict(fObb, p, 0.45))) continue;
      placedObbs.push(fObb);
      slots.push({
        slotIndex: slots.length,
        wx: fx,
        wz: fz,
        rotRad,
        scale: c.scale,
        halfW,
        halfD,
        isLandmark: c.isLandmark,
        role: c.role,
      });
      continue;
    }

    if (placedObbs.some((p) => obbsOverlapStrict(obb, p, 0.45))) continue;
    placedObbs.push(obb);
    slots.push({
      slotIndex: slots.length,
      wx,
      wz,
      rotRad,
      scale: c.scale,
      halfW,
      halfD,
      isLandmark: c.isLandmark,
      role: c.role,
    });
  }

  // Last-resort guaranteed slot at town center if shoreline ate every candidate
  if (slots.length === 0) {
    const rotRad = streetAngleRotY + (realmId % 2) * Math.PI;
    slots.push({
      slotIndex: 0,
      wx: centerX,
      wz: centerZ,
      rotRad,
      scale: isMed ? 0.72 : 0.56,
      halfW: 1.2,
      halfD: 1.0,
      isLandmark: isMed || isCap,
      role: 'civic',
    });
  }

  return {
    axisAngleRad,
    plazaX: centerX,
    plazaZ: centerZ,
    plazaRadiusWu,
    isCoastalHarbor,
    streets,
    slots,
  };
}
