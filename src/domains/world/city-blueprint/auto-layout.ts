/**
 * CityBlueprintV1 — Deterministic street-snapping, manual authoring & custom city generator.
 * Location: src/domains/world/city-blueprint/auto-layout.ts
 *
 * Pure domain module: deterministic seeded PRNG.
 */

import type {
  AddManualLandmarkInput,
  AddManualLotInput,
  CityBlueprintDistrict,
  CityBlueprintLandmark,
  CityBlueprintLot,
  CityBlueprintPalette,
  CityBlueprintPoint2D,
  CityBlueprintSizeTier,
  CityBlueprintSnapResult,
  CityBlueprintStreet,
  CityBlueprintV1,
  CloneCityBlueprintPresetInput,
  GenerateCustomCityBlueprintInput,
} from './types.ts';

const DEFAULT_CUSTOM_PALETTE: CityBlueprintPalette = {
  res: '#C4956A',
  civic: '#B8A98E',
  market: '#CA8A47',
  west: '#B36F52',
  lm: '#8C3B30',
  park: '#9FB07A',
};

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

function hashSeed(seed: number | string | undefined): number {
  if (typeof seed === 'number' && Number.isFinite(seed)) {
    return (Math.abs(Math.floor(seed)) % 2147483646) + 1;
  }
  const text = String(seed ?? 'sagatree-city-blueprint');
  let h = 2166136261;
  for (let i = 0; i < text.length; i += 1) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return ((h >>> 0) % 2147483646) + 1;
}

function createSeededRandom(seed: number | string | undefined): () => number {
  let state = hashSeed(seed);
  return () => {
    // 2147483646 * 48271 = ~1.037e14, well within Number.MAX_SAFE_INTEGER.
    state = (state * 48271) % 2147483647;
    return (state - 1) / 2147483646;
  };
}

function slugifyName(name: string): string {
  const cleaned = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return cleaned || 'custom-city';
}

function nextUniqueId(existing: Iterable<string>, prefix: string): string {
  const used = new Set(existing);
  let n = 1;
  while (used.has(`${prefix}-${n}`)) n += 1;
  return `${prefix}-${n}`;
}

export function nearestDistrictName(bp: CityBlueprintV1, x: number, y: number): string {
  if (!bp.districts.length) return 'Ortskern';
  let best = bp.districts[0];
  let bestDistSq = Number.POSITIVE_INFINITY;
  for (const district of bp.districts) {
    const dx = x - district.x;
    const dy = y - district.y;
    const dSq = dx * dx + dy * dy;
    if (dSq < bestDistSq) {
      bestDistSq = dSq;
      best = district;
    }
  }
  return best.name;
}

export function snapBuildingToNearestStreet(
  bp: CityBlueprintV1,
  x: number,
  y: number,
  options?: { buildingDepth?: number; snapMaxDistance?: number },
): CityBlueprintSnapResult {
  const buildingDepth = options?.buildingDepth ?? 12;
  const snapMaxDistance = options?.snapMaxDistance ?? 48;

  let bestDist = Number.POSITIVE_INFINITY;
  let bestAngleDeg = 0;
  let bestStreetId: string | null = null;
  let bestStreetName = 'Freifläche';
  let bestStreetWidth = 0;
  let bestProjX = x;
  let bestProjY = y;
  let bestNormalX = 0;
  let bestNormalY = 1;

  for (const street of bp.streets) {
    const pts = street.points;
    for (let i = 0; i < pts.length - 1; i += 1) {
      const [ax, ay] = pts[i];
      const [bx, by] = pts[i + 1];
      const vx = bx - ax;
      const vy = by - ay;
      const lenSq = vx * vx + vy * vy || 1e-9;
      const t = Math.max(0, Math.min(1, ((x - ax) * vx + (y - ay) * vy) / lenSq));
      const px = ax + t * vx;
      const py = ay + t * vy;
      const dx = x - px;
      const dy = y - py;
      const dist = Math.hypot(dx, dy);

      if (dist < bestDist) {
        bestDist = dist;
        bestAngleDeg = round1((Math.atan2(vy, vx) * 180) / Math.PI);
        bestStreetId = street.id;
        bestStreetName = street.name;
        bestStreetWidth = street.width;
        bestProjX = px;
        bestProjY = py;
        const segLen = Math.sqrt(lenSq);
        if (dist > 1e-6) {
          bestNormalX = dx / dist;
          bestNormalY = dy / dist;
        } else {
          bestNormalX = -vy / segLen;
          bestNormalY = vx / segLen;
        }
      }
    }
  }

  let snappedX = round1(x);
  let snappedY = round1(y);
  const minCurbOffset = bestStreetWidth * 0.5 + buildingDepth * 0.5 + 2;

  if (bestStreetId !== null && bestDist <= snapMaxDistance && bestDist < minCurbOffset) {
    snappedX = round1(bestProjX + bestNormalX * minCurbOffset);
    snappedY = round1(bestProjY + bestNormalY * minCurbOffset);
  }

  return {
    x: round1(x),
    y: round1(y),
    snappedX,
    snappedY,
    angleDeg: bestAngleDeg,
    distance: Number.isFinite(bestDist) ? round1(bestDist) : 0,
    streetId: bestStreetId,
    streetName: bestStreetName,
    streetWidth: bestStreetWidth,
    district: nearestDistrictName(bp, snappedX, snappedY),
  };
}

export function addManualLot(
  bp: CityBlueprintV1,
  input: AddManualLotInput,
): { blueprint: CityBlueprintV1; lot: CityBlueprintLot } {
  const scaleFactor = bp.bounds.width / 1000;
  const w = input.w ?? Math.max(8, Math.round(14 * scaleFactor));
  const d = input.d ?? Math.max(6, Math.round(11 * scaleFactor));
  const snap = snapBuildingToNearestStreet(bp, input.x, input.y, {
    buildingDepth: d,
    snapMaxDistance: input.snapMaxDistance,
  });

  const useSnap = input.snapPosition !== false;
  const lotId = nextUniqueId(
    bp.lots.map((l) => l.id),
    'man-lot',
  );
  const defaultGlb = bp.lots[0]?.glb ?? 'euro-brick-townhouse';

  const lot: CityBlueprintLot = {
    id: lotId,
    x: useSnap ? snap.snappedX : round1(input.x),
    y: useSnap ? snap.snappedY : round1(input.y),
    w: round1(w),
    d: round1(d),
    rot: input.rot !== undefined ? round1(input.rot) : snap.angleDeg,
    role: input.role ?? 'residential',
    ...(input.styleZone !== undefined ? { styleZone: input.styleZone } : {}),
    district: input.district ?? snap.district,
    glb: input.glb ?? defaultGlb,
    floors: input.floors ?? 3,
    manual: true,
    ...(input.gmOnly === true ? { gmOnly: true } : {}),
    ...(input.name !== undefined ? { name: input.name } : {}),
    ...(input.note !== undefined ? { note: input.note } : {}),
  };

  return {
    blueprint: {
      ...bp,
      lots: [...bp.lots, lot],
    },
    lot,
  };
}

export function addManualLandmark(
  bp: CityBlueprintV1,
  input: AddManualLandmarkInput,
): { blueprint: CityBlueprintV1; landmark: CityBlueprintLandmark } {
  const scaleFactor = bp.bounds.width / 1000;
  const w = input.w ?? Math.max(16, Math.round(28 * scaleFactor));
  const d = input.d ?? Math.max(12, Math.round(20 * scaleFactor));
  const snap = snapBuildingToNearestStreet(bp, input.x, input.y, { buildingDepth: d });
  const maxPin = bp.landmarks.reduce((acc, lm) => Math.max(acc, lm.pin), 0);
  const pin = maxPin + 1;
  const id = nextUniqueId(
    bp.landmarks.map((lm) => lm.id),
    'man-lm',
  );

  const landmark: CityBlueprintLandmark = {
    id,
    pin,
    name: input.name,
    role: input.role ?? 'landmark',
    district: input.district ?? snap.district,
    x: round1(input.x),
    y: round1(input.y),
    w: round1(w),
    d: round1(d),
    rot: input.rot !== undefined ? round1(input.rot) : snap.angleDeg,
    glb: input.glb ?? 'euro-rathaus-bavaria-v1',
    gmOnly: input.gmOnly ?? false,
    note: input.note ?? `Ausgerichtet an „${snap.streetName}“.`,
    shape: input.shape ?? 'rect',
    manual: true,
  };

  return {
    blueprint: {
      ...bp,
      landmarks: [...bp.landmarks, landmark],
    },
    landmark,
  };
}

export function cloneCityBlueprintAsPreset(
  template: CityBlueprintV1,
  overrides: CloneCityBlueprintPresetInput,
): CityBlueprintV1 {
  return {
    ...template,
    id: overrides.id,
    slug: overrides.slug,
    name: overrides.name,
    originWorld: overrides.originWorld,
    realm: overrides.realm ?? template.realm,
    tagline: overrides.tagline ?? template.tagline,
    isCapital: overrides.isCapital ?? template.isCapital,
    palette: overrides.palette ? { ...overrides.palette } : { ...template.palette },
    ...(template.zonePalettes ? { zonePalettes: { ...template.zonePalettes } } : {}),
    ...(template.worldScaleHint ? { worldScaleHint: { ...template.worldScaleHint } } : {}),
    ...(template.osm ? { osm: { ...template.osm } } : {}),
    bounds: { ...template.bounds },
    water: {
      lakes: template.water.lakes.map((lake) => ({
        ...lake,
        points: lake.points.map((pt) => [pt[0], pt[1]] as const),
        ...(lake.islands
          ? {
              islands: lake.islands.map((island) => ({
                ...island,
                points: island.points.map((pt) => [pt[0], pt[1]] as const),
              })),
            }
          : {}),
      })),
      canals: template.water.canals.map((canal) => ({
        ...canal,
        points: canal.points.map((pt) => [pt[0], pt[1]] as const),
      })),
    },
    parks: template.parks.map((park) => ({
      ...park,
      points: park.points.map((pt) => [pt[0], pt[1]] as const),
    })),
    cliffs: template.cliffs.map((cliff) => ({
      ...cliff,
      points: cliff.points.map((pt) => [pt[0], pt[1]] as const),
    })),
    plazas: template.plazas.map((plaza) => ({ ...plaza })),
    walls: template.walls.map((wall) => ({
      ...wall,
      points: wall.points.map((pt) => [pt[0], pt[1]] as const),
      ...(wall.gates ? { gates: wall.gates.map((gate) => ({ ...gate })) } : {}),
      ...(wall.towers ? { towers: wall.towers.map((pt) => [pt[0], pt[1]] as const) } : {}),
    })),
    bridges: template.bridges.map((bridge) => ({ ...bridge })),
    streets: template.streets.map((street) => ({
      ...street,
      points: street.points.map((pt) => [pt[0], pt[1]] as const),
    })),
    districts: template.districts.map((district) => ({ ...district })),
    landmarks: template.landmarks.map((landmark) => ({ ...landmark })),
    lots: template.lots.map((lot) => ({ ...lot })),
  };
}

function boundsForSizeTier(tier: CityBlueprintSizeTier): number {
  if (tier === 'large') return 2000;
  if (tier === 'medium') return 1200;
  return 800;
}

function ringPoints(cx: number, cy: number, radius: number, segments: number): CityBlueprintPoint2D[] {
  const pts: CityBlueprintPoint2D[] = [];
  for (let i = 0; i <= segments; i += 1) {
    const a = (i / segments) * Math.PI * 2;
    pts.push([round1(cx + Math.cos(a) * radius), round1(cy + Math.sin(a) * radius)] as const);
  }
  return pts;
}

export function generateCustomCityBlueprint(
  input: GenerateCustomCityBlueprintInput,
): CityBlueprintV1 {
  const sizeTier: CityBlueprintSizeTier = input.sizeTier ?? 'medium';
  const size = boundsForSizeTier(sizeTier);
  const half = size * 0.5;
  const sf = size / 1000;
  const slug = input.slug ?? slugifyName(input.name);
  const id = input.id ?? `cb-${slug}`;
  const rand = createSeededRandom(input.seed ?? `${input.originWorld}:${slug}`);
  const palette: CityBlueprintPalette = input.palette
    ? { ...input.palette }
    : { ...DEFAULT_CUSTOM_PALETTE };

  const hasWater = input.hasWater ?? true;
  const hasWalls = input.hasWalls ?? sizeTier !== 'small';
  const includeSecretPin = input.includeSecretPin ?? true;

  const ringRadius = size * 0.24;
  const outerRadius = size * 0.36;

  const streets: CityBlueprintStreet[] = [
    {
      id: 'st-main-ew',
      name: 'Große Handelsstraße',
      kind: 'boulevard',
      width: round1(18 * sf),
      source: 'procedural-custom',
      points: [
        [round1(size * 0.08), round1(half)],
        [round1(size * 0.92), round1(half)],
      ],
    },
    {
      id: 'st-main-ns',
      name: 'Königsachse',
      kind: 'boulevard',
      width: round1(16 * sf),
      source: 'procedural-custom',
      points: [
        [round1(half), round1(size * 0.08)],
        [round1(half), round1(size * 0.92)],
      ],
    },
    {
      id: 'st-ring-inner',
      name: 'Innerer Ring',
      kind: 'avenue',
      width: round1(12 * sf),
      source: 'procedural-custom',
      points: ringPoints(half, half, ringRadius, 24),
    },
  ];

  const districts: CityBlueprintDistrict[] = [
    { id: 'd-core', name: 'Stadtkern', x: round1(half), y: round1(half - size * 0.04), style: 'civic' },
    { id: 'd-market', name: 'Marktviertel', x: round1(half + size * 0.2), y: round1(half + size * 0.14), style: 'market' },
    { id: 'd-west', name: 'Weststadt', x: round1(half - size * 0.22), y: round1(half + size * 0.12), style: 'residential' },
  ];

  const canals = hasWater
    ? [
        {
          id: 'cn-river-1',
          name: 'Stadtfluss',
          kind: 'river',
          width: round1(34 * sf),
          points: [
            [round1(size * 0.15), round1(size * 0.98)],
            [round1(size * 0.34), round1(size * 0.72)],
            [round1(size * 0.52), round1(size * 0.62)],
            [round1(size * 0.78), round1(size * 0.74)],
            [round1(size * 0.98), round1(size * 0.86)],
          ] as CityBlueprintPoint2D[],
        },
      ]
    : [];

  const bridges = hasWater
    ? [
        {
          id: 'br-south',
          name: 'Flussbrücke',
          x: round1(half),
          y: round1(size * 0.63),
          len: round1(48 * sf),
          width: round1(18 * sf),
          rot: 90,
        },
      ]
    : [];

  const walls = hasWalls
    ? [
        {
          id: 'wa-outer',
          name: 'Stadtmauer',
          points: ringPoints(half, half, outerRadius, 16),
          towers: ringPoints(half, half, outerRadius, 8).slice(0, 8),
          gates: [
            { name: 'Nordtor', x: round1(half), y: round1(half - outerRadius) },
            { name: 'Südtor', x: round1(half), y: round1(half + outerRadius) },
            { name: 'Osttor', x: round1(half + outerRadius), y: round1(half) },
            { name: 'Westtor', x: round1(half - outerRadius), y: round1(half) },
          ],
        },
      ]
    : [];

  const parks = [
    {
      id: 'pk-north',
      name: 'Stadtpark',
      kind: 'park',
      points: [
        [round1(half - size * 0.14), round1(half - size * 0.31)],
        [round1(half + size * 0.14), round1(half - size * 0.31)],
        [round1(half + size * 0.1), round1(half - size * 0.18)],
        [round1(half - size * 0.1), round1(half - size * 0.18)],
      ] as CityBlueprintPoint2D[],
    },
  ];

  const lots: CityBlueprintLot[] = [];
  const targetLots = sizeTier === 'large' ? 120 : sizeTier === 'medium' ? 72 : 36;
  const ringStep = Math.max(2, Math.floor(targetLots / 2));

  for (let i = 0; i < targetLots; i += 1) {
    const isOuter = i >= ringStep;
    const idx = isOuter ? i - ringStep : i;
    const count = isOuter ? targetLots - ringStep : ringStep;
    const angle = (idx / count) * Math.PI * 2 + (rand() - 0.5) * 0.04;
    const radius = isOuter
      ? ringRadius + (18 + rand() * 14) * sf
      : ringRadius - (18 + rand() * 10) * sf;
    const lx = round1(half + Math.cos(angle) * radius);
    const ly = round1(half + Math.sin(angle) * radius);
    const rot = round1(((angle * 180) / Math.PI) + 90);
    const w = round1((14 + rand() * 8) * sf);
    const d = round1((10 + rand() * 5) * sf);
    const role = idx % 7 === 0 ? 'market' : idx % 11 === 0 ? 'civic' : 'residential';
    const floors = role === 'civic' ? 3 : 1 + Math.floor(rand() * 3);
    const idStr = `lot-${String(lots.length + 1).padStart(4, '0')}`;
    lots.push({
      id: idStr,
      x: lx,
      y: ly,
      w,
      d,
      rot,
      role,
      district: idx < count / 2 ? 'Marktviertel' : 'Weststadt',
      glb: role === 'civic' ? 'euro-rathaus-bavaria-v1' : 'euro-brick-townhouse',
      floors,
    });
  }

  const landmarks: CityBlueprintLandmark[] = [
    {
      id: 'lm-1',
      pin: 1,
      name: `Rathaus von ${input.name}`,
      role: 'civic',
      district: 'Stadtkern',
      x: round1(half),
      y: round1(half - 28 * sf),
      w: round1(34 * sf),
      d: round1(26 * sf),
      rot: 0,
      glb: 'euro-rathaus-bavaria-v1',
      gmOnly: false,
      note: `Verwaltungssitz von ${input.name}.`,
      shape: 'rect',
    },
    {
      id: 'lm-2',
      pin: 2,
      name: `Markthalle von ${input.name}`,
      role: 'market',
      district: 'Marktviertel',
      x: round1(half + 68 * sf),
      y: round1(half + 24 * sf),
      w: round1(30 * sf),
      d: round1(22 * sf),
      rot: 0,
      glb: 'euro-market-hall-v1',
      gmOnly: false,
      note: 'Zentraler Handelsplatz und Treffpunkt.',
      shape: 'dome',
    },
  ];

  if (includeSecretPin) {
    landmarks.push({
      id: 'lm-3',
      pin: 3,
      name: 'Geheimer Schmugglerkeller',
      role: 'secret',
      district: 'Weststadt',
      x: round1(half - 78 * sf),
      y: round1(half + 32 * sf),
      w: round1(22 * sf),
      d: round1(18 * sf),
      rot: 15,
      glb: 'euro-brick-townhouse',
      gmOnly: true,
      note: 'Verborgener Zugang unter dem alten Lagerhaus (nur SL).',
      shape: 'rect',
    });
  }

  return {
    schemaVersion: 'CityBlueprintV1',
    blueprintEngine: 'custom-procedural-v1',
    isCapital: sizeTier === 'large',
    isPilot6040: false,
    id,
    slug,
    name: input.name,
    realm: input.realm ?? input.originWorld,
    sizeTier,
    originWorld: input.originWorld,
    reusableAsPreset: true,
    culture: input.culture ?? 'custom',
    tagline: input.tagline ?? `Eigenständige Stadt in ${input.originWorld}`,
    palette,
    bounds: {
      width: size,
      height: size,
      unit: 'cu',
      scaleHint: sizeTier === 'large' ? '1 cu ≈ 2.0 m' : sizeTier === 'medium' ? '1 cu ≈ 1.4 m' : '1 cu ≈ 1.1 m',
    },
    worldScaleHint: {
      worldMultiplier: sizeTier === 'large' ? 5 : sizeTier === 'medium' ? 2 : 1,
      recommendedWorldMode: 'world-silhouette-plus-city-level',
      cityDiameterKm: sizeTier === 'large' ? 4 : sizeTier === 'medium' ? 1.7 : 0.9,
    },
    water: {
      lakes: [],
      canals: canals,
    },
    parks,
    cliffs: [],
    plazas: [
      {
        id: 'pl-core',
        name: 'Zentraler Platz',
        cx: round1(half),
        cy: round1(half),
        rx: round1(54 * sf),
        ry: round1(44 * sf),
        rot: 0,
      },
    ],
    walls,
    bridges,
    streets,
    districts,
    landmarks,
    lots,
  };
}
