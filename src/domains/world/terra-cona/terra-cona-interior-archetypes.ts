/**
 * terra-cona-interior-archetypes — Researched multi-room architectural floor plans
 * for all 14 TerraConaBuildingArchetype values (vertically aligned stair core,
 * deterministic per-building seed variation, zero orphan doors, zero sealed rooms).
 * Location: src/domains/world/terra-cona/terra-cona-interior-archetypes.ts
 *
 * Pure domain — no React / Three.js / Host SDKs / Math.random / Date.now.
 */

import type { UnifiedCanvasMaterial } from '../atlas/unified-canvas-doc';
import type { TerraConaBuildingArchetype } from './terra-cona-asset-metadata';
import {
  FloorBuilder,
  footprintFromPhysicalMeta,
  toBuiltFloor,
  type BuiltFloorGeometry,
  type InteriorFootprint,
} from './terra-cona-interior-rooms';

export type ArchetypeFloorInput = {
  readonly archetype: TerraConaBuildingArchetype;
  readonly widthM: number;
  readonly depthM: number;
  readonly scale?: number;
  readonly upperFloors: number;
  readonly hasCellar: boolean;
  readonly seed: number;
  readonly egMaterial: UnifiedCanvasMaterial;
  readonly upperMaterial: UnifiedCanvasMaterial;
  readonly cellarMaterial: UnifiedCanvasMaterial;
};

export type ArchetypeFloorPlanResult = {
  readonly floors: BuiltFloorGeometry[];
  readonly stairX: number;
  readonly stairY: number;
  readonly footprint: InteriorFootprint;
};

function makeRng(seed: number): () => number {
  let t = seed >>> 0;
  return () => {
    t += 0x6d2b79f5;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r ^= r + Math.imul(r ^ (r >>> 7), 61 | r);
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

function jitter(rng: () => number, base: number, spread = 0.05): number {
  return Math.max(0.28, Math.min(0.72, base + (rng() - 0.5) * 2 * spread));
}

function prefixForLevel(level: number): string {
  return level === 0 ? 'eg' : `og${level}`;
}

function buildTavernFloor(
  b: FloorBuilder, fp: InteriorFootprint, level: number, rng: () => number,
  egMat: UnifiedCanvasMaterial, upMat: UnifiedCanvasMaterial,
): string {
  const per = b.addPerimeter(fp, 7);
  if (level === 0) {
    const splitY = Math.round(fp.minY + fp.h * jitter(rng, 0.34, 0.04));
    const pantryX = Math.round(fp.minX + fp.w * jitter(rng, 0.68, 0.04));
    b.addRoom('taproom', fp.minX, splitY, fp.w, fp.maxY - splitY, egMat);
    b.addRoom('kitchen', fp.minX, fp.minY, pantryX - fp.minX, splitY - fp.minY, 'stein');
    b.addRoom('pantry', pantryX, fp.minY, fp.maxX - pantryX, splitY - fp.minY, 'holz');
    const wBar = b.addWall('bar-div', fp.minX, splitY, fp.maxX, splitY, 5);
    const wPan = b.addWall('pantry-div', pantryX, fp.minY, pantryX, splitY, 5);
    b.addOpening('entry', per.s, 0.5, 42, 'door');
    b.addOpening('win-s1', per.s, 0.22, 30, 'window');
    b.addOpening('win-s2', per.s, 0.78, 30, 'window');
    b.addOpening('win-e', per.e, 0.62, 30, 'window');
    b.addOpening('bar-pass', wBar, 0.32, 38, 'arch');
    b.addOpening('pantry-d', wPan, 0.5, 28, 'door');
    b.addProp('teppich', fp.minX + fp.w * 0.5, splitY + (fp.maxY - splitY) * 0.55, 1.5, 0);
    b.addTableSet(fp.minX + fp.w * 0.28, splitY + (fp.maxY - splitY) * 0.45, 4, 0.95);
    b.addTableSet(fp.minX + fp.w * 0.68, splitY + (fp.maxY - splitY) * 0.45, 4, 0.95);
    b.addTableSet(fp.minX + fp.w * 0.48, splitY + (fp.maxY - splitY) * 0.74, 2, 0.88);
    b.addProp('tisch', fp.minX + (pantryX - fp.minX) * 0.5, fp.minY + (splitY - fp.minY) * 0.55, 1.05, 0);
    b.addProp('lampe', fp.minX + fp.w * 0.18, splitY + 34, 0.9, 0);
    b.addProp('lampe', fp.minX + fp.w * 0.82, splitY + 34, 0.9, 0);
    b.addBarrelRow(pantryX + 26, fp.minY + 32, 3, 24, 0);
    return 'Erdgeschoss (Schankraum & Küche)';
  }
  const hallY = Math.round(fp.minY + fp.h * 0.52);
  const hallH = 44;
  const colCount = fp.w >= 260 ? 3 : 2;
  const colW = fp.w / colCount;
  b.addRoom('hall', fp.minX, hallY, fp.w, hallH, upMat);
  b.addOpening('win-w', per.w, 0.25, 28, 'window');
  b.addOpening('win-e', per.e, 0.75, 28, 'window');
  const wTop = b.addWall('hall-n', fp.minX, hallY, fp.maxX, hallY, 5);
  const wBot = b.addWall('hall-s', fp.minX, hallY + hallH, fp.maxX, hallY + hallH, 5);
  for (let i = 0; i < colCount; i += 1) {
    const rx = Math.round(fp.minX + i * colW);
    const rw = i === colCount - 1 ? fp.maxX - rx : Math.round(colW);
    b.addRoom(`gn-${i}`, rx, fp.minY, rw, hallY - fp.minY, upMat);
    b.addRoom(`gs-${i}`, rx, hallY + hallH, rw, fp.maxY - (hallY + hallH), upMat);
    if (i > 0) {
      b.addWall(`vn-${i}`, rx, fp.minY, rx, hallY, 5);
      b.addWall(`vs-${i}`, rx, hallY + hallH, rx, fp.maxY, 5);
    }
    const t = (i + 0.5) / colCount;
    b.addOpening(`dn-${i}`, wTop, t, 28, 'door');
    b.addOpening(`ds-${i}`, wBot, t, 28, 'door');
    b.addBedNook(rx + Math.min(36, rw * 0.38), fp.minY + 34, 0);
    if (i < colCount - 1 || level === 1) {
      b.addBedNook(rx + Math.min(36, rw * 0.38), fp.maxY - 38, 180);
    } else {
      b.addTableSet(rx + rw * 0.5, hallY + hallH + (fp.maxY - hallY - hallH) * 0.5, 2, 0.86);
    }
  }
  return `${level}. OG (Gästezimmer & Wirtskammer)`;
}

function buildSmithyFloor(
  b: FloorBuilder, fp: InteriorFootprint, level: number, rng: () => number,
  upMat: UnifiedCanvasMaterial,
): string {
  const per = b.addPerimeter(fp, 8);
  if (level === 0) {
    const splitX = Math.round(fp.minX + fp.w * jitter(rng, 0.58, 0.04));
    const splitY = Math.round(fp.minY + fp.h * 0.5);
    b.addRoom('forge', fp.minX, fp.minY, splitX - fp.minX, fp.h, 'stein');
    b.addRoom('armory', splitX, fp.minY, fp.maxX - splitX, splitY - fp.minY, 'pflaster');
    b.addRoom('shop', splitX, splitY, fp.maxX - splitX, fp.maxY - splitY, 'holz');
    const wForge = b.addWall('forge-div', splitX, fp.minY, splitX, fp.maxY, 6);
    const wShop = b.addWall('shop-div', splitX, splitY, fp.maxX, splitY, 5);
    b.addOpening('forge-gate', per.s, 0.28, 52, 'arch');
    b.addOpening('shop-door', per.s, 0.8, 34, 'door');
    b.addOpening('armory-d', wForge, 0.28, 32, 'door');
    b.addOpening('shop-pass', wForge, 0.74, 34, 'arch');
    b.addOpening('stock-d', wShop, 0.5, 28, 'door');
    b.addProp('lampe', fp.minX + 42, fp.minY + 42, 1.15, 0);
    b.addProp('lampe', fp.minX + 46, fp.minY + fp.h * 0.45, 1.05, 0);
    b.addBarrelRow(fp.minX + 34, fp.maxY - 40, 2, 26, 0);
    b.addProp('tisch', fp.minX + (splitX - fp.minX) * 0.56, fp.minY + fp.h * 0.48, 1.0, 0);
    b.addCrateCluster(splitX + 28, fp.minY + 28, 4);
    b.addTableSet(splitX + (fp.maxX - splitX) * 0.52, splitY + (fp.maxY - splitY) * 0.52, 2, 0.9);
    return 'Erdgeschoss (Esse, Waffenlager & Laden)';
  }
  const splitX = Math.round(fp.minX + fp.w * 0.52);
  b.addRoom('living', fp.minX, fp.minY, splitX - fp.minX, fp.h, upMat);
  b.addRoom('bedroom', splitX, fp.minY, fp.maxX - splitX, fp.h, upMat);
  const wMid = b.addWall('mid', splitX, fp.minY, splitX, fp.maxY, 5);
  b.addOpening('mid-d', wMid, 0.52, 32, 'door');
  b.addOpening('win-s', per.s, 0.28, 30, 'window');
  b.addOpening('win-n', per.n, 0.72, 30, 'window');
  b.addTableSet(fp.minX + (splitX - fp.minX) * 0.5, fp.minY + fp.h * 0.5, 3, 0.9);
  b.addBedNook(splitX + 44, fp.minY + 42, 0);
  b.addBedNook(splitX + 44, fp.maxY - 46, 180);
  return `${level}. OG (Meisterwohnung & Gesellenkammer)`;
}

function buildCathedralFloor(
  b: FloorBuilder, fp: InteriorFootprint, level: number,
  egMat: UnifiedCanvasMaterial, upMat: UnifiedCanvasMaterial,
): string {
  const per = b.addPerimeter(fp, 9);
  if (level === 0) {
    const narthexY = Math.round(fp.maxY - fp.h * 0.18);
    const choirY = Math.round(fp.minY + fp.h * 0.24);
    const aisleW = Math.round(fp.w * 0.22);
    const naveX1 = fp.minX + aisleW;
    const naveX2 = fp.maxX - aisleW;
    b.addRoom('narthex', fp.minX, narthexY, fp.w, fp.maxY - narthexY, egMat);
    b.addRoom('nave', naveX1, choirY, naveX2 - naveX1, narthexY - choirY, egMat);
    b.addRoom('aisle-w', fp.minX, choirY, aisleW, narthexY - choirY, 'stein');
    b.addRoom('aisle-e', naveX2, choirY, aisleW, narthexY - choirY, 'stein');
    b.addRoom('choir', fp.minX, fp.minY, naveX2 - fp.minX, choirY - fp.minY, 'pflaster');
    b.addRoom('sacristy', naveX2, fp.minY, aisleW, choirY - fp.minY, 'stein');
    const wNar = b.addWall('nar', fp.minX, narthexY, fp.maxX, narthexY, 6);
    const wChoir = b.addWall('choir', fp.minX, choirY, fp.maxX, choirY, 5);
    const wAw = b.addWall('aw', naveX1, choirY, naveX1, narthexY, 5);
    const wAe = b.addWall('ae', naveX2, choirY, naveX2, narthexY, 5);
    const wSac = b.addWall('sac', naveX2, fp.minY, naveX2, choirY, 5);
    b.addOpening('portal', per.s, 0.5, 56, 'arch');
    b.addOpening('nar-a', wNar, 0.5, 48, 'arch');
    b.addOpening('ch-a', wChoir, 0.42, 52, 'arch');
    b.addOpening('sac-d', wSac, 0.55, 28, 'door');
    b.addOpening('aw-1', wAw, 0.3, 42, 'arch');
    b.addOpening('aw-2', wAw, 0.72, 42, 'arch');
    b.addOpening('ae-1', wAe, 0.3, 42, 'arch');
    b.addOpening('ae-2', wAe, 0.72, 42, 'arch');
    b.addOpening('win-n', per.n, 0.42, 44, 'window');
    b.addOpening('win-w', per.w, 0.5, 34, 'window');
    b.addOpening('win-e', per.e, 0.5, 34, 'window');
    b.addProp('teppich', (naveX1 + naveX2) * 0.5, (choirY + narthexY) * 0.5, 2.2, 0);
    b.addProp('tisch', (fp.minX + naveX2) * 0.5, fp.minY + (choirY - fp.minY) * 0.48, 1.25, 0);
    b.addProp('lampe', naveX1 + 24, choirY + 26, 0.95, 0);
    b.addProp('lampe', naveX2 - 24, choirY + 26, 0.95, 0);
    b.addProp('kiste', naveX2 + 30, fp.minY + 34, 0.9, 0);
    for (let r = 0; r < 3; r += 1) {
      const py = choirY + 56 + r * Math.max(38, (narthexY - choirY - 90) / 3);
      b.addProp('stuhl', naveX1 + 28, py, 0.92, 0);
      b.addProp('stuhl', naveX2 - 28, py, 0.92, 0);
    }
    return 'Erdgeschoss (Vorhalle, Schiff, Altar & Sakristei)';
  }
  const galleryY = Math.round(fp.minY + fp.h * (level === 1 ? 0.62 : 0.45));
  b.addRoom('gallery', fp.minX, galleryY, fp.w, fp.maxY - galleryY, upMat);
  b.addRoom('treasury', fp.minX, fp.minY, fp.w, galleryY - fp.minY, 'stein');
  const wGal = b.addWall('gal', fp.minX, galleryY, fp.maxX, galleryY, 5);
  b.addOpening('gal-a', wGal, 0.5, 44, 'arch');
  b.addOpening('win-s', per.s, 0.5, 42, 'window');
  b.addProp('teppich', fp.minX + fp.w * 0.5, galleryY + (fp.maxY - galleryY) * 0.5, 1.4, 0);
  b.addProp('lampe', fp.minX + fp.w * 0.25, fp.minY + 46, 0.95, 0);
  b.addProp('kiste', fp.minX + fp.w * 0.72, fp.minY + 46, 1.0, 0);
  return level === 1 ? '1. OG (Empore & Orgelgalerie)' : `${level}. OG (Glockenturm & Schatzkammer)`;
}

function buildFortressGateFloor(
  b: FloorBuilder, fp: InteriorFootprint, level: number,
  egMat: UnifiedCanvasMaterial, upMat: UnifiedCanvasMaterial,
): string {
  const per = b.addPerimeter(fp, 10);
  if (level === 0) {
    const laneX1 = Math.round(fp.minX + fp.w * 0.34);
    const laneX2 = Math.round(fp.minX + fp.w * 0.66);
    const cellY = Math.round(fp.minY + fp.h * 0.52);
    b.addRoom('guard', fp.minX, fp.minY, laneX1 - fp.minX, fp.h, egMat);
    b.addRoom('gate', laneX1, fp.minY, laneX2 - laneX1, fp.h, 'pflaster');
    b.addRoom('armory', laneX2, fp.minY, fp.maxX - laneX2, cellY - fp.minY, 'stein');
    b.addRoom('cells', laneX2, cellY, fp.maxX - laneX2, fp.maxY - cellY, 'stein');
    const w1 = b.addWall('lane-w', laneX1, fp.minY, laneX1, fp.maxY, 8);
    const w2 = b.addWall('lane-e', laneX2, fp.minY, laneX2, fp.maxY, 8);
    const wCell = b.addWall('cell-div', laneX2, cellY, fp.maxX, cellY, 6);
    b.addOpening('gate-n', per.n, 0.5, 58, 'arch');
    b.addOpening('gate-s', per.s, 0.5, 58, 'arch');
    b.addOpening('guard-d', w1, 0.5, 32, 'door');
    b.addOpening('arm-d', w2, 0.28, 30, 'door');
    b.addOpening('cell-d', w2, 0.74, 28, 'door');
    b.addOpening('cell-hatch', wCell, 0.5, 26, 'door');
    b.addTableSet(fp.minX + (laneX1 - fp.minX) * 0.5, fp.minY + fp.h * 0.45, 3, 0.9);
    b.addCrateCluster(laneX2 + 22, fp.minY + 26, 4);
    b.addProp('bett', laneX2 + 34, cellY + 34, 0.85, 0);
    b.addProp('fass', laneX2 + 32, fp.maxY - 30, 0.85, 0);
    b.addProp('lampe', laneX1 + 24, fp.minY + 30, 0.95, 0);
    b.addProp('lampe', laneX2 - 24, fp.maxY - 30, 0.95, 0);
    return 'Erdgeschoss (Torhalle, Wache, Waffenkammer & Zellen)';
  }
  const splitX = Math.round(fp.minX + fp.w * 0.62);
  b.addRoom('barracks', fp.minX, fp.minY, splitX - fp.minX, fp.h, upMat);
  b.addRoom('commander', splitX, fp.minY, fp.maxX - splitX, fp.h, upMat);
  const wMid = b.addWall('cmd-div', splitX, fp.minY, splitX, fp.maxY, 6);
  b.addOpening('cmd-d', wMid, 0.5, 32, 'door');
  b.addOpening('win-n', per.n, 0.3, 30, 'window');
  b.addOpening('win-s', per.s, 0.78, 30, 'window');
  b.addBedNook(fp.minX + 42, fp.minY + 38, 0);
  b.addBedNook(fp.minX + 42, fp.maxY - 42, 180);
  b.addTableSet(splitX + (fp.maxX - splitX) * 0.5, fp.minY + fp.h * 0.5, 2, 0.95);
  return `${level}. OG (Kaserne, Kommandant & Wehrgang)`;
}

function buildGenericSplitFloor(
  b: FloorBuilder, fp: InteriorFootprint, level: number, archetype: TerraConaBuildingArchetype,
  rng: () => number, egMat: UnifiedCanvasMaterial, upMat: UnifiedCanvasMaterial,
): string {
  const per = b.addPerimeter(fp, archetype === 'palace_civic' ? 8 : 7);
  const mat = level === 0 ? egMat : upMat;
  if (archetype === 'market_hall' || archetype === 'warehouse') {
    const offY = Math.round(fp.minY + fp.h * 0.28);
    b.addRoom('hall', fp.minX, offY, fp.w, fp.maxY - offY, mat);
    b.addRoom('office', fp.minX, fp.minY, fp.w, offY - fp.minY, level === 0 ? 'holz' : mat);
    const wOff = b.addWall('off-div', fp.minX, offY, fp.maxX, offY, 5);
    b.addOpening('gate-s', per.s, 0.5, 56, 'arch');
    if (archetype === 'market_hall') b.addOpening('gate-n', per.n, 0.5, 48, 'arch');
    b.addOpening('off-d', wOff, 0.26, 32, 'door');
    b.addTableSet(fp.minX + fp.w * 0.3, fp.minY + (offY - fp.minY) * 0.5, 2, 0.9);
    const bays = archetype === 'market_hall' ? 4 : 3;
    for (let i = 0; i < bays; i += 1) {
      const bx = fp.minX + 36 + (i / Math.max(1, bays - 1)) * Math.max(60, fp.w - 92);
      if (archetype === 'warehouse') b.addCrateCluster(bx - 12, offY + 34 + (i % 2) * 34, 4);
      else b.addProp('tisch', bx, offY + (fp.maxY - offY) * 0.5, 0.92, 0);
    }
    b.addBarrelRow(fp.minX + 34, fp.maxY - 36, 3, 24, 0);
    if (archetype === 'market_hall') {
      return level === 0 ? 'Erdgeschoss (Marktkojen & Schreibstube)' : `${level}. OG (Kontorgalerie & Archiv)`;
    }
    return level === 0 ? 'Erdgeschoss (Ladezone, Lager & Zollbüro)' : `${level}. OG (Speicherboden)`;
  }
  if (archetype === 'cottage' || archetype === 'harbor_infra') {
    const splitX = Math.round(fp.minX + fp.w * jitter(rng, 0.62, 0.04));
    b.addRoom(archetype === 'cottage' ? 'hearth' : 'dock', fp.minX, fp.minY, splitX - fp.minX, fp.h, mat);
    b.addRoom(archetype === 'cottage' ? 'bedroom' : 'customs', splitX, fp.minY, fp.maxX - splitX, fp.h, archetype === 'cottage' ? 'holz' : 'stein');
    const wDiv = b.addWall('div', splitX, fp.minY, splitX, fp.maxY, 5);
    b.addOpening('entry', per.s, 0.34, 34, 'door');
    b.addOpening('win-n', per.n, 0.3, 28, 'window');
    b.addOpening('nook-d', wDiv, 0.5, 28, 'door');
    if (archetype === 'cottage') {
      b.addTableSet(fp.minX + (splitX - fp.minX) * 0.45, fp.minY + fp.h * 0.48, 2, 0.88);
      b.addBedNook(splitX + 34, fp.minY + 40, 0);
      b.addBarrelRow(fp.minX + 28, fp.maxY - 34, 2, 24, 0);
      return level === 0 ? 'Erdgeschoss (Wohnstube & Schlafnische)' : `${level}. OG (Dachkammer)`;
    }
    b.addCrateCluster(fp.minX + 34, fp.minY + 34, 4);
    b.addBarrelRow(splitX + 26, fp.minY + 40, 2, 0, 26);
    b.addProp('lampe', fp.minX + 42, fp.maxY - 36, 0.95, 0);
    return 'Erdgeschoss (Zollhaus & Ladefläche)';
  }
  if (archetype === 'tower') {
    const nookY = Math.round(fp.minY + fp.h * 0.34);
    b.addRoom('chamber', fp.minX, nookY, fp.w, fp.maxY - nookY, mat);
    b.addRoom('alcove', fp.minX, fp.minY, fp.w, nookY - fp.minY, 'stein');
    const wNook = b.addWall('nook', fp.minX, nookY, fp.maxX, nookY, 5);
    b.addOpening('arch', wNook, 0.5, 36, 'arch');
    if (level === 0) b.addOpening('entry', per.s, 0.5, 36, 'door');
    else b.addOpening('win-n', per.n, 0.5, 28, 'window');
    b.addOpening('win-e', per.e, 0.55, 26, 'window');
    b.addOpening('win-w', per.w, 0.55, 26, 'window');
    b.addProp('teppich', fp.minX + fp.w * 0.5, nookY + (fp.maxY - nookY) * 0.5, 1.15, 0);
    b.addProp('lampe', fp.minX + fp.w * 0.25, fp.minY + 34, 0.9, 0);
    if (level === 1) b.addBedNook(fp.minX + 46, fp.minY + 36, 0);
    else b.addTableSet(fp.minX + fp.w * 0.5, nookY + (fp.maxY - nookY) * 0.52, 2, 0.9);
    const names = ['Erdgeschoss (Eingangshalle)', '1. OG (Schlafkammer)', '2. OG (Bibliothek)', '3. OG (Alchemie-Studio)', '4. OG (Observatorium)'];
    return names[level] ?? `${level}. OG (Turmzimmer)`;
  }
  // townhouse, canal_house, palace_civic, manor, academy_guild
  const frontY = Math.round(fp.minY + fp.h * jitter(rng, archetype === 'canal_house' ? 0.58 : archetype === 'palace_civic' ? 0.4 : 0.46, 0.05));
  const sideX = Math.round(fp.minX + fp.w * jitter(rng, archetype === 'canal_house' ? 0.28 : archetype === 'academy_guild' ? 0.56 : 0.5, 0.05));
  const roomTags: Readonly<Record<string, readonly [string, string, string]>> = {
    canal_house: ['passage', 'storeroom', 'comptoir'],
    palace_civic: ['chancery', 'archive', 'council'],
    manor: ['dining', 'kitchen', 'salon'],
    academy_guild: ['library', 'workshop', 'lecture'],
    townhouse: ['kitchen', 'study', 'parlor'],
  };
  const [tagA, tagB, tagF] = roomTags[archetype] ?? roomTags.townhouse!;
  b.addRoom(tagA, fp.minX, fp.minY, sideX - fp.minX, frontY - fp.minY, mat);
  b.addRoom(tagB, sideX, fp.minY, fp.maxX - sideX, frontY - fp.minY, level === 0 ? 'stein' : mat);
  b.addRoom(tagF, fp.minX, frontY, fp.w, fp.maxY - frontY, mat);
  const wFront = b.addWall('front-div', fp.minX, frontY, fp.maxX, frontY, 5);
  const wSide = b.addWall('side-div', sideX, fp.minY, sideX, frontY, 5);
  if (level === 0) b.addOpening('entry', per.s, 0.5, 38, 'door');
  b.addOpening('win-s', per.s, 0.24, 30, 'window');
  b.addOpening('win-n', per.n, 0.72, 30, 'window');
  b.addOpening('d-a', wFront, 0.25, 32, 'door');
  b.addOpening('d-b', wFront, 0.75, 34, archetype === 'palace_civic' || archetype === 'academy_guild' ? 'arch' : 'door');
  b.addOpening('d-side', wSide, 0.52, 28, 'door');
  if (level === 0) {
    b.addProp('teppich', fp.minX + fp.w * 0.5, frontY + (fp.maxY - frontY) * 0.52, archetype === 'palace_civic' ? 1.75 : 1.3, 0);
    b.addTableSet(fp.minX + fp.w * 0.5, frontY + (fp.maxY - frontY) * 0.48, archetype === 'palace_civic' ? 4 : 3, 0.96);
    b.addProp('kiste', fp.minX + 34, fp.minY + 34, 0.9, 0);
    b.addProp('lampe', sideX + 32, fp.minY + 34, 0.9, 0);
  } else {
    b.addBedNook(fp.minX + 42, fp.minY + 38, 0);
    b.addTableSet(sideX + (fp.maxX - sideX) * 0.5, fp.minY + (frontY - fp.minY) * 0.5, 2, 0.88);
    b.addProp('lampe', fp.minX + fp.w * 0.5, frontY + 42, 0.9, 0);
  }
  const mapLabels: Readonly<Record<string, readonly [string, string]>> = {
    canal_house: ['Erdgeschoss (Kontor, Flur & Lager)', 'OG (Wohnzimmer & Dachspeicher)'],
    palace_civic: ['Erdgeschoss (Foyer, Ratssaal & Kanzlei)', 'OG (Prunkgalerie & Gemächer)'],
    manor: ['Erdgeschoss (Salon, Speisesaal & Küche)', 'OG (Herrschaftsgemach & Bibliothek)'],
    academy_guild: ['Erdgeschoss (Empfang, Hörsaal & Bibliothek)', 'OG (Studierzimmer & Archiv)'],
    townhouse: ['Erdgeschoss (Diele, Stube & Küche)', 'OG (Schlaf- & Studierzimmer)'],
  };
  const pair = mapLabels[archetype] ?? mapLabels.townhouse!;
  return level === 0 ? pair[0] : `${level}. ${pair[1]}`;
}

export function buildTypedBuildingFloors(input: ArchetypeFloorInput): ArchetypeFloorPlanResult {
  const rng = makeRng(input.seed);
  const flipX = rng() > 0.5;
  const footprint = footprintFromPhysicalMeta(input.widthM, input.depthM, input.scale ?? 1);
  // Canonical circulation stair position mirrored once so ALL floors share exact (stairX, stairY).
  const rawStairX = footprint.maxX - 38;
  const rawStairY =
    input.archetype === 'tavern'
      ? Math.round(footprint.minY + footprint.h * 0.52 + 22)
      : footprint.minY + 40;
  const stairX = flipX ? 1000 - rawStairX : rawStairX;
  const stairY = rawStairY;
  const needStair = input.upperFloors > 0 || input.hasCellar;
  const floors: BuiltFloorGeometry[] = [];

  for (let level = 0; level <= input.upperFloors; level += 1) {
    const b = new FloorBuilder(prefixForLevel(level), level, flipX);
    let label: string;
    if (input.archetype === 'tavern') {
      label = buildTavernFloor(b, footprint, level, rng, input.egMaterial, input.upperMaterial);
    } else if (input.archetype === 'smithy') {
      label = buildSmithyFloor(b, footprint, level, rng, input.upperMaterial);
    } else if (input.archetype === 'temple_cathedral') {
      label = buildCathedralFloor(b, footprint, level, input.egMaterial, input.upperMaterial);
    } else if (input.archetype === 'fortress_gate') {
      label = buildFortressGateFloor(b, footprint, level, input.egMaterial, input.upperMaterial);
    } else {
      label = buildGenericSplitFloor(b, footprint, level, input.archetype, rng, input.egMaterial, input.upperMaterial);
    }
    if (needStair) {
      b.addStair(stairX, stairY, level === 0 ? 'stair-core' : 'stair-up');
    }
    floors.push(toBuiltFloor(b, label, input.archetype === 'temple_cathedral' && level === 0 ? 44 : 34));
  }
  return { floors, stairX, stairY, footprint };
}
