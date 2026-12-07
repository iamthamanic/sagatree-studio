/**
 * atlas-play-objects — Pure domain contracts for interactive 3D doors, tokens & Fog-of-War (#1316 / ATL4-X01).
 * Location: src/domains/world/atlas/atlas-play-objects.ts
 *
 * Pure TS — NO React, NO Three.js, NO host SDKs.
 * Note: Tokens hold spatial identity + encounter/character reference (`refId`), NEVER combat HP/turn state.
 */
import { isFinitePoint, pointInPolygon, sanitizePolygonPoints } from './canvas-polygon';

export type AtlasDoorState = 'closed' | 'open' | 'locked';

const VALID_DOOR_STATES: ReadonlySet<string> = new Set(['closed', 'open', 'locked']);

export function parseAtlasDoorState(raw: unknown): AtlasDoorState | undefined {
  if (typeof raw !== 'string') return undefined;
  return VALID_DOOR_STATES.has(raw) ? (raw as AtlasDoorState) : undefined;
}

export type AtlasTokenKind = 'pc' | 'npc' | 'creature' | 'marker';

const VALID_TOKEN_KINDS: ReadonlySet<string> = new Set(['pc', 'npc', 'creature', 'marker']);

export function parseAtlasTokenKind(raw: unknown): AtlasTokenKind | undefined {
  if (typeof raw !== 'string') return undefined;
  return VALID_TOKEN_KINDS.has(raw) ? (raw as AtlasTokenKind) : undefined;
}

export const ATLAS_TOKEN_MIN_RADIUS = 6 as const;
export const ATLAS_TOKEN_MAX_RADIUS = 80 as const;
export const ATLAS_TOKEN_DEFAULT_RADIUS = 18 as const;

export const ATLAS_TOKEN_DEFAULT_COLORS: Readonly<Record<AtlasTokenKind, string>> = {
  pc: '#06b6d4',
  npc: '#f59e0b',
  creature: '#ef4444',
  marker: '#94a3b8',
};

export interface UnifiedCanvasToken {
  readonly id: string;
  readonly label: string;
  readonly kind: AtlasTokenKind;
  readonly x: number;
  readonly y: number;
  readonly z?: number;
  readonly radius: number;
  readonly angle?: number;
  readonly colorHex?: string;
  readonly floorLevel?: number;
  readonly refId?: string;
  readonly secret?: boolean;
}

function isFiniteNum(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v);
}

export function normalizeTokenAngleDeg(angle: number): number {
  if (!Number.isFinite(angle)) return 0;
  return angle >= 0 && angle < 360 ? angle : ((angle % 360) + 360) % 360;
}

export function clampTokenRadius(radius: number): number {
  if (!Number.isFinite(radius)) return ATLAS_TOKEN_DEFAULT_RADIUS;
  return Math.min(ATLAS_TOKEN_MAX_RADIUS, Math.max(ATLAS_TOKEN_MIN_RADIUS, Math.round(radius * 100) / 100));
}

function parseFloorLevel(raw: unknown): number | undefined {
  if (!isFiniteNum(raw)) return undefined;
  const rounded = Math.round(raw);
  const clamped = Math.max(-5, Math.min(10, rounded));
  return clamped !== 0 ? clamped : undefined;
}

function parseColorHex(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  return /^#[0-9a-fA-F]{6}$/.test(trimmed) ? trimmed.toLowerCase() : undefined;
}

export function parseUnifiedCanvasToken(raw: unknown): UnifiedCanvasToken | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const r = raw as Record<string, unknown>;
  const id = typeof r.id === 'string' ? r.id.trim() : '';
  if (id.length === 0 || id.length > 128) return null;
  const label = typeof r.label === 'string' ? r.label.trim().slice(0, 80) : '';
  if (label.length === 0) return null;
  if (typeof r.kind !== 'string' || !VALID_TOKEN_KINDS.has(r.kind)) return null;
  if (!isFiniteNum(r.x) || !isFiniteNum(r.y)) return null;
  if (!isFiniteNum(r.radius) || r.radius <= 0) return null;

  const floorLevel = parseFloorLevel(r.floorLevel);
  const colorHex = parseColorHex(r.colorHex);
  const refId =
    typeof r.refId === 'string' && r.refId.trim().length > 0
      ? r.refId.trim().slice(0, 128)
      : undefined;
  const angle = isFiniteNum(r.angle) ? normalizeTokenAngleDeg(r.angle) : undefined;

  return {
    id,
    label,
    kind: r.kind as AtlasTokenKind,
    x: r.x,
    y: r.y,
    ...(isFiniteNum(r.z) ? { z: r.z } : {}),
    radius: clampTokenRadius(r.radius),
    ...(angle !== undefined && angle !== 0 ? { angle } : {}),
    ...(colorHex ? { colorHex } : {}),
    ...(floorLevel !== undefined ? { floorLevel } : {}),
    ...(refId ? { refId } : {}),
    ...(r.secret === true ? { secret: true } : {}),
  };
}

export function serializeUnifiedCanvasToken(token: UnifiedCanvasToken): UnifiedCanvasToken {
  const floorLevel = parseFloorLevel(token.floorLevel);
  const angle = isFiniteNum(token.angle) ? normalizeTokenAngleDeg(token.angle) : 0;
  const colorHex = parseColorHex(token.colorHex);
  const refId =
    typeof token.refId === 'string' && token.refId.trim().length > 0
      ? token.refId.trim().slice(0, 128)
      : undefined;
  return {
    id: token.id.trim().slice(0, 128),
    label: token.label.trim().slice(0, 80) || 'Token',
    kind: token.kind,
    x: token.x,
    y: token.y,
    ...(isFiniteNum(token.z) ? { z: token.z } : {}),
    radius: clampTokenRadius(token.radius),
    ...(angle !== 0 ? { angle } : {}),
    ...(colorHex ? { colorHex } : {}),
    ...(floorLevel !== undefined ? { floorLevel } : {}),
    ...(refId ? { refId } : {}),
    ...(token.secret === true ? { secret: true } : {}),
  };
}

export function createAtlasToken(input: {
  readonly id: string;
  readonly label: string;
  readonly kind: AtlasTokenKind;
  readonly x: number;
  readonly y: number;
  readonly z?: number;
  readonly radius?: number;
  readonly angle?: number;
  readonly colorHex?: string;
  readonly floorLevel?: number;
  readonly refId?: string;
  readonly secret?: boolean;
}): UnifiedCanvasToken | null {
  const id = typeof input.id === 'string' ? input.id.trim() : '';
  const label = typeof input.label === 'string' ? input.label.trim().slice(0, 80) : '';
  if (!id || id.length > 128 || !label) return null;
  if (!isFiniteNum(input.x) || !isFiniteNum(input.y)) return null;
  if (!VALID_TOKEN_KINDS.has(input.kind)) return null;
  return serializeUnifiedCanvasToken({
    id,
    label,
    kind: input.kind,
    x: input.x,
    y: input.y,
    ...(isFiniteNum(input.z) ? { z: input.z } : {}),
    radius: clampTokenRadius(input.radius ?? ATLAS_TOKEN_DEFAULT_RADIUS),
    ...(isFiniteNum(input.angle) ? { angle: normalizeTokenAngleDeg(input.angle) } : {}),
    ...(input.colorHex ? { colorHex: input.colorHex } : {}),
    ...(input.floorLevel !== undefined ? { floorLevel: input.floorLevel } : {}),
    ...(input.refId ? { refId: input.refId } : {}),
    ...(input.secret === true ? { secret: true } : {}),
  });
}

/**
 * Project encounter participants into map-token seeds without duplicating HP, initiative, or turns.
 */
export function projectEncounterParticipantsToTokenSeeds(
  participants: readonly {
    readonly id: string;
    readonly kind: 'pc' | 'npc';
    readonly refId: string;
    readonly name: string;
  }[],
): readonly { readonly label: string; readonly kind: AtlasTokenKind; readonly refId: string }[] {
  return participants.map((p) => ({
    label: (p.name || p.refId).trim().slice(0, 80) || 'Token',
    kind: p.kind === 'pc' ? 'pc' : 'npc',
    refId: (p.refId || p.id).trim().slice(0, 128),
  }));
}

export type AtlasFogZoneShape = 'circle' | 'rect' | 'polygon';

export interface AtlasFogRevealZone {
  readonly id: string;
  readonly shape: AtlasFogZoneShape;
  readonly x: number;
  readonly y: number;
  readonly radius?: number;
  readonly w?: number;
  readonly h?: number;
  readonly points?: readonly (readonly [number, number])[];
  readonly floorLevel?: number;
}

export interface AtlasFogOfWarState {
  readonly enabled: boolean;
  readonly defaultHidden: boolean;
  readonly revealedZones: readonly AtlasFogRevealZone[];
}

export function defaultAtlasFogOfWarState(): AtlasFogOfWarState {
  return {
    enabled: false,
    defaultHidden: true,
    revealedZones: [],
  };
}

export function parseAtlasFogRevealZone(raw: unknown): AtlasFogRevealZone | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const r = raw as Record<string, unknown>;
  const id = typeof r.id === 'string' ? r.id.trim() : '';
  if (!id || id.length > 128) return null;
  if (!isFiniteNum(r.x) || !isFiniteNum(r.y)) return null;
  const floorLevel = parseFloorLevel(r.floorLevel);

  if (r.shape === 'circle') {
    if (!isFiniteNum(r.radius) || r.radius <= 0) return null;
    return {
      id,
      shape: 'circle',
      x: r.x,
      y: r.y,
      radius: Math.min(20_000, r.radius),
      ...(floorLevel !== undefined ? { floorLevel } : {}),
    };
  }
  if (r.shape === 'rect') {
    if (!isFiniteNum(r.w) || !isFiniteNum(r.h) || r.w <= 0 || r.h <= 0) return null;
    return {
      id,
      shape: 'rect',
      x: r.x,
      y: r.y,
      w: Math.min(40_000, r.w),
      h: Math.min(40_000, r.h),
      ...(floorLevel !== undefined ? { floorLevel } : {}),
    };
  }
  if (r.shape === 'polygon') {
    if (!Array.isArray(r.points) || !r.points.every(isFinitePoint)) return null;
    const pts = sanitizePolygonPoints(r.points);
    if (!pts || pts.length < 3) return null;
    return {
      id,
      shape: 'polygon',
      x: r.x,
      y: r.y,
      points: pts,
      ...(floorLevel !== undefined ? { floorLevel } : {}),
    };
  }
  return null;
}

export function parseAtlasFogOfWarState(raw: unknown): AtlasFogOfWarState | undefined {
  if (raw === undefined || raw === null) return undefined;
  if (typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const r = raw as Record<string, unknown>;
  if (typeof r.enabled !== 'boolean') return undefined;
  const defaultHidden = typeof r.defaultHidden === 'boolean' ? r.defaultHidden : true;
  const rawZones = Array.isArray(r.revealedZones) ? r.revealedZones : [];
  const revealedZones: AtlasFogRevealZone[] = [];
  for (const entry of rawZones) {
    const parsed = parseAtlasFogRevealZone(entry);
    if (parsed) revealedZones.push(parsed);
  }
  return {
    enabled: r.enabled,
    defaultHidden,
    revealedZones,
  };
}

export function serializeAtlasFogOfWarState(state: AtlasFogOfWarState): AtlasFogOfWarState {
  return {
    enabled: state.enabled === true,
    defaultHidden: state.defaultHidden !== false,
    revealedZones: state.revealedZones
      .map((z) => parseAtlasFogRevealZone(z))
      .filter((z): z is AtlasFogRevealZone => z !== null),
  };
}

function pointInZone(zone: AtlasFogRevealZone, x: number, y: number): boolean {
  if (zone.shape === 'circle') {
    const r = zone.radius ?? 0;
    const dx = x - zone.x;
    const dy = y - zone.y;
    return dx * dx + dy * dy <= r * r;
  }
  if (zone.shape === 'rect') {
    const w = zone.w ?? 0;
    const h = zone.h ?? 0;
    return x >= zone.x && x <= zone.x + w && y >= zone.y && y <= zone.y + h;
  }
  if (zone.shape === 'polygon' && zone.points && zone.points.length >= 3) {
    return pointInPolygon(x, y, zone.points);
  }
  return false;
}

export function isPointRevealedByFog(
  fog: AtlasFogOfWarState | null | undefined,
  x: number,
  y: number,
  floorLevel = 0,
): boolean {
  if (!fog || !fog.enabled || !fog.defaultHidden) return true;
  const targetFloor = Math.round(floorLevel);
  for (const z of fog.revealedZones) {
    const zFloor = z.floorLevel ?? 0;
    if (zFloor !== targetFloor) continue;
    if (pointInZone(z, x, y)) return true;
  }
  return false;
}

export function isBoundsRevealedByFog(
  fog: AtlasFogOfWarState | null | undefined,
  minX: number,
  minY: number,
  maxX: number,
  maxY: number,
  floorLevel = 0,
): boolean {
  if (!fog || !fog.enabled || !fog.defaultHidden) return true;
  const targetFloor = Math.round(floorLevel);
  const cx = (minX + maxX) * 0.5;
  const cy = (minY + maxY) * 0.5;
  for (const z of fog.revealedZones) {
    const zFloor = z.floorLevel ?? 0;
    if (zFloor !== targetFloor) continue;
    if (z.shape === 'circle') {
      const r = z.radius ?? 0;
      const closestX = Math.max(minX, Math.min(z.x, maxX));
      const closestY = Math.max(minY, Math.min(z.y, maxY));
      const dx = z.x - closestX;
      const dy = z.y - closestY;
      if (dx * dx + dy * dy <= r * r) return true;
    } else if (z.shape === 'rect') {
      const zx2 = z.x + (z.w ?? 0);
      const zy2 = z.y + (z.h ?? 0);
      if (minX <= zx2 && maxX >= z.x && minY <= zy2 && maxY >= z.y) return true;
    } else if (z.shape === 'polygon' && z.points && z.points.length >= 3) {
      if (
        pointInZone(z, cx, cy) ||
        pointInZone(z, minX, minY) ||
        pointInZone(z, maxX, minY) ||
        pointInZone(z, maxX, maxY) ||
        pointInZone(z, minX, maxY)
      ) {
        return true;
      }
      for (const pt of z.points) {
        if (pt[0] >= minX && pt[0] <= maxX && pt[1] >= minY && pt[1] <= maxY) {
          return true;
        }
      }
    }
  }
  return false;
}

export function atlasPlayObjectsFingerprint(
  tokens: readonly UnifiedCanvasToken[] | undefined,
  fogOfWar: AtlasFogOfWarState | null | undefined,
): string {
  const tokenParts =
    tokens && tokens.length > 0
      ? tokens.map(
          (t) =>
            `tok:${t.id}:${t.kind}:${t.x.toFixed(1)},${t.y.toFixed(1)}${t.z !== undefined ? `,${t.z.toFixed(1)}` : ''}:r=${t.radius}:a=${Math.round(t.angle ?? 0)}@${t.floorLevel ?? 0}`,
        )
      : [];
  const fogPart = fogOfWar
    ? [
        `fog:${fogOfWar.enabled ? 1 : 0}:${fogOfWar.defaultHidden ? 1 : 0}:${fogOfWar.revealedZones
          .map((z) => {
            const dim =
              z.shape === 'circle'
                ? `r=${Math.round(z.radius ?? 0)}`
                : z.shape === 'rect'
                  ? `w=${Math.round(z.w ?? 0)},h=${Math.round(z.h ?? 0)}`
                  : `pts=${(z.points ?? []).map((p) => `${Math.round(p[0])},${Math.round(p[1])}`).join(';')}`;
            return `${z.id}:${z.shape}:${Math.round(z.x)},${Math.round(z.y)}:${dim}@${z.floorLevel ?? 0}`;
          })
          .join(',')}`,
      ]
    : [];
  const all = [...tokenParts, ...fogPart];
  return all.length > 0 ? all.join('|') : '';
}
