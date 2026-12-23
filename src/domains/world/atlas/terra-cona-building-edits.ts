/**
 * terra-cona-building-edits — Persistent GM overrides, tombstones, and custom-placed buildings
 * across all 54 Meshopt Terra Cona assets on the World Atlas.
 * Location: src/domains/world/atlas/terra-cona-building-edits.ts
 *
 * Pure domain — NO React, NO Three.js, NO HTTP SDKs.
 * - `overrides`: keyed map of edits/tombstones on procedural buildings (capitals, secondary towns, POIs).
 * - `customBuildings`: GM-placed instances using any of the 54 modular Meshopt assets.
 * - `gmNote`: strictly GM-only; stripped by FE & Host `party-map-projection.ts` for players!
 */

export const TERRA_CONA_EDITS_MAX_OVERRIDES = 2000 as const;
export const TERRA_CONA_EDITS_MAX_CUSTOM_BUILDINGS = 500 as const;
export const TERRA_CONA_BUILDING_ID_RE = /^[a-zA-Z0-9:_-]{1,96}$/;
export const TERRA_CONA_ASSET_ID_RE = /^[a-z0-9-]+$/;

const RESERVED_KEYS: ReadonlySet<string> = new Set([
  '__proto__',
  'constructor',
  'prototype',
  'toString',
  'valueOf',
  'hasOwnProperty',
]);

const CUSTOM_NAME_MAX_LEN = 80;
const GM_NOTE_MAX_LEN = 240;
const REALM_OR_CAPITAL_MAX_LEN = 64;

export type TerraConaBuildingOverride = {
  readonly id: string;
  readonly deleted?: boolean;
  readonly x?: number;
  readonly z?: number;
  readonly rotationRad?: number;
  readonly scale?: number;
  readonly assetId?: string;
  readonly customName?: string;
  readonly gmNote?: string;
};

export type TerraConaCustomBuilding = {
  readonly id: string;
  readonly assetId: string;
  readonly x: number;
  readonly z: number;
  readonly rotationRad: number;
  readonly scale: number;
  readonly capital: string;
  readonly realm: string;
  readonly landmark: boolean;
  readonly customName?: string;
  readonly gmNote?: string;
};

export type TerraConaBuildingEditsState = {
  readonly overrides: Readonly<Record<string, TerraConaBuildingOverride>>;
  readonly customBuildings: readonly TerraConaCustomBuilding[];
};

function isFiniteNum(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v);
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function round3(v: number): number {
  return Math.round(v * 1000) / 1000;
}

function normalizeAngleRad(rad: number): number {
  const twoPi = Math.PI * 2;
  const wrapped = ((((rad + Math.PI) % twoPi) + twoPi) % twoPi) - Math.PI;
  return round3(clamp(wrapped, -Math.PI, Math.PI));
}

function cleanText(raw: unknown, maxLen: number): string {
  if (typeof raw !== 'string') return '';
  return raw
    .trim()
    .replaceAll(/[\x00-\x1f\x7f\u200e\u200f\u202a-\u202e\u2066-\u2069]+/g, ' ')
    .replaceAll(/\s+/g, ' ')
    .slice(0, maxLen);
}

export function isValidTerraConaBuildingId(raw: unknown): raw is string {
  return (
    typeof raw === 'string' &&
    TERRA_CONA_BUILDING_ID_RE.test(raw) &&
    !RESERVED_KEYS.has(raw)
  );
}

export function isValidTerraConaAssetId(raw: unknown): raw is string {
  return typeof raw === 'string' && raw.length >= 1 && raw.length <= 64 && TERRA_CONA_ASSET_ID_RE.test(raw);
}

export function emptyTerraConaBuildingEdits(): TerraConaBuildingEditsState {
  return { overrides: {}, customBuildings: [] };
}

export function isTerraConaBuildingEditsEmpty(
  state: TerraConaBuildingEditsState | null | undefined,
): boolean {
  if (!state) return true;
  return Object.keys(state.overrides).length === 0 && state.customBuildings.length === 0;
}

export function parseTerraConaBuildingOverride(
  rawId: string,
  raw: unknown,
): TerraConaBuildingOverride | null {
  if (!isValidTerraConaBuildingId(rawId)) return null;
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const r = raw as Record<string, unknown>;
  const id = typeof r.id === 'string' && isValidTerraConaBuildingId(r.id) ? r.id : rawId;
  if (id !== rawId) return null;

  const out: {
    id: string;
    deleted?: boolean;
    x?: number;
    z?: number;
    rotationRad?: number;
    scale?: number;
    assetId?: string;
    customName?: string;
    gmNote?: string;
  } = { id };

  if (r.deleted === true) out.deleted = true;
  if (isFiniteNum(r.x)) out.x = round3(clamp(r.x, 0, 1000));
  if (isFiniteNum(r.z)) out.z = round3(clamp(r.z, 0, 1000));
  if (isFiniteNum(r.rotationRad)) out.rotationRad = normalizeAngleRad(r.rotationRad);
  if (isFiniteNum(r.scale)) out.scale = round3(clamp(r.scale, 0.35, 3.5));
  if (isValidTerraConaAssetId(r.assetId)) out.assetId = r.assetId;
  const customName = cleanText(r.customName, CUSTOM_NAME_MAX_LEN);
  if (customName) out.customName = customName;
  const gmNote = cleanText(r.gmNote, GM_NOTE_MAX_LEN);
  if (gmNote) out.gmNote = gmNote;

  // Drop empty no-op overrides
  if (
    out.deleted !== true &&
    out.x === undefined &&
    out.z === undefined &&
    out.rotationRad === undefined &&
    out.scale === undefined &&
    out.assetId === undefined &&
    out.customName === undefined &&
    out.gmNote === undefined
  ) {
    return null;
  }
  return out;
}

export function parseTerraConaCustomBuilding(raw: unknown): TerraConaCustomBuilding | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const r = raw as Record<string, unknown>;
  if (!isValidTerraConaBuildingId(r.id)) return null;
  if (!isValidTerraConaAssetId(r.assetId)) return null;
  if (!isFiniteNum(r.x) || !isFiniteNum(r.z)) return null;

  const capital = cleanText(r.capital, REALM_OR_CAPITAL_MAX_LEN) || 'Terra Cona';
  const realm = cleanText(r.realm, REALM_OR_CAPITAL_MAX_LEN) || capital;
  const customName = cleanText(r.customName, CUSTOM_NAME_MAX_LEN);
  const gmNote = cleanText(r.gmNote, GM_NOTE_MAX_LEN);

  return {
    id: r.id,
    assetId: r.assetId,
    x: round3(clamp(r.x, 0, 1000)),
    z: round3(clamp(r.z, 0, 1000)),
    rotationRad: isFiniteNum(r.rotationRad) ? normalizeAngleRad(r.rotationRad) : 0,
    scale: isFiniteNum(r.scale) ? round3(clamp(r.scale, 0.35, 3.5)) : 1,
    capital,
    realm,
    landmark: r.landmark === true,
    ...(customName ? { customName } : {}),
    ...(gmNote ? { gmNote } : {}),
  };
}

export function parseTerraConaBuildingEdits(raw: unknown): TerraConaBuildingEditsState | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const r = raw as Record<string, unknown>;
  const overrides: Record<string, TerraConaBuildingOverride> = {};
  if (r.overrides && typeof r.overrides === 'object' && !Array.isArray(r.overrides)) {
    const entries = Object.entries(r.overrides as Record<string, unknown>);
    let count = 0;
    for (const [key, val] of entries) {
      if (count >= TERRA_CONA_EDITS_MAX_OVERRIDES) break;
      if (RESERVED_KEYS.has(key)) continue;
      const parsed = parseTerraConaBuildingOverride(key, val);
      if (parsed && !Object.hasOwn(overrides, parsed.id)) {
        overrides[parsed.id] = parsed;
        count += 1;
      }
    }
  }
  const customBuildings: TerraConaCustomBuilding[] = [];
  const seenIds = new Set<string>();
  if (Array.isArray(r.customBuildings)) {
    for (const entry of r.customBuildings) {
      if (customBuildings.length >= TERRA_CONA_EDITS_MAX_CUSTOM_BUILDINGS) break;
      const parsed = parseTerraConaCustomBuilding(entry);
      if (parsed && !seenIds.has(parsed.id)) {
        seenIds.add(parsed.id);
        customBuildings.push(parsed);
      }
    }
  }
  if (Object.keys(overrides).length === 0 && customBuildings.length === 0) {
    return null;
  }
  return { overrides, customBuildings };
}

export function serializeTerraConaBuildingEdits(
  state: TerraConaBuildingEditsState | null | undefined,
): TerraConaBuildingEditsState | undefined {
  if (!state) return undefined;
  const parsed = parseTerraConaBuildingEdits(state);
  return parsed ?? undefined;
}

export function upsertTerraConaBuildingOverride(
  state: TerraConaBuildingEditsState | null | undefined,
  id: string,
  patch: Partial<Omit<TerraConaBuildingOverride, 'id'>>,
): TerraConaBuildingEditsState {
  const base = state ?? emptyTerraConaBuildingEdits();
  if (!isValidTerraConaBuildingId(id) || id.startsWith('cust:')) return base;
  if (base.customBuildings.some((b) => b.id === id)) return base;
  const prev = Object.hasOwn(base.overrides, id) ? base.overrides[id] : undefined;
  const merged = {
    ...(prev ?? { id }),
    ...patch,
    id,
  };
  const nextOverride = parseTerraConaBuildingOverride(id, merged);
  const nextOverrides: Record<string, TerraConaBuildingOverride> = { ...base.overrides };
  if (!nextOverride) {
    delete nextOverrides[id];
  } else if (
    prev ||
    Object.keys(nextOverrides).length < TERRA_CONA_EDITS_MAX_OVERRIDES
  ) {
    nextOverrides[id] = nextOverride;
  }
  return { overrides: nextOverrides, customBuildings: base.customBuildings };
}

export function markTerraConaBuildingDeleted(
  state: TerraConaBuildingEditsState | null | undefined,
  id: string,
): TerraConaBuildingEditsState {
  const base = state ?? emptyTerraConaBuildingEdits();
  if (!isValidTerraConaBuildingId(id)) return base;
  // If it's a custom-placed building, remove it directly (never write a ghost tombstone).
  if (base.customBuildings.some((b) => b.id === id)) {
    return {
      overrides: base.overrides,
      customBuildings: base.customBuildings.filter((b) => b.id !== id),
    };
  }
  if (id.startsWith('cust:')) return base;
  return upsertTerraConaBuildingOverride(base, id, { deleted: true });
}

export function restoreTerraConaBuilding(
  state: TerraConaBuildingEditsState | null | undefined,
  id: string,
): TerraConaBuildingEditsState {
  const base = state ?? emptyTerraConaBuildingEdits();
  if (!isValidTerraConaBuildingId(id) || !Object.hasOwn(base.overrides, id)) return base;
  const nextOverrides = { ...base.overrides };
  delete nextOverrides[id];
  return { overrides: nextOverrides, customBuildings: base.customBuildings };
}

function nextMonotonicCustomId(
  base: TerraConaBuildingEditsState,
  clampedX: number,
  clampedZ: number,
  assetId: string,
): string {
  const usedIds = new Set<string>();
  let maxSeq = 0;
  const scan = (id: string): void => {
    usedIds.add(id);
    const m = /^cust:\d+_\d+_(\d+)_/.exec(id);
    if (m) {
      const n = Number.parseInt(m[1]!, 10);
      if (Number.isFinite(n) && n > maxSeq) maxSeq = n;
    }
  };
  for (const b of base.customBuildings) scan(b.id);
  for (const k of Object.keys(base.overrides)) scan(k);
  const bx = Math.floor(clampedX * 10);
  const bz = Math.floor(clampedZ * 10);
  const slug = assetId.slice(0, 12);
  let seq = maxSeq + 1;
  let candidate = `cust:${bx}_${bz}_${seq}_${slug}`;
  while (usedIds.has(candidate) || !isValidTerraConaBuildingId(candidate)) {
    seq += 1;
    candidate = `cust:${bx}_${bz}_${seq}_${slug}`;
  }
  return candidate;
}

export function addTerraConaCustomBuilding(
  state: TerraConaBuildingEditsState | null | undefined,
  input: Omit<TerraConaCustomBuilding, 'id'> & { readonly id?: string },
): { readonly state: TerraConaBuildingEditsState; readonly building: TerraConaCustomBuilding | null } {
  const base = state ?? emptyTerraConaBuildingEdits();
  if (base.customBuildings.length >= TERRA_CONA_EDITS_MAX_CUSTOM_BUILDINGS) {
    return { state: base, building: null };
  }
  const cx = isFiniteNum(input.x) ? round3(clamp(input.x, 0, 1000)) : 500;
  const cz = isFiniteNum(input.z) ? round3(clamp(input.z, 0, 1000)) : 500;
  const id =
    input.id && isValidTerraConaBuildingId(input.id)
      ? input.id
      : nextMonotonicCustomId(base, cx, cz, input.assetId);
  const parsed = parseTerraConaCustomBuilding({ ...input, x: cx, z: cz, id });
  if (!parsed) return { state: base, building: null };
  if (
    base.customBuildings.some((b) => b.id === parsed.id) ||
    Object.hasOwn(base.overrides, parsed.id)
  ) {
    return { state: base, building: null };
  }
  return {
    state: {
      overrides: base.overrides,
      customBuildings: [...base.customBuildings, parsed],
    },
    building: parsed,
  };
}

export function updateTerraConaCustomBuilding(
  state: TerraConaBuildingEditsState | null | undefined,
  id: string,
  patch: Partial<Omit<TerraConaCustomBuilding, 'id'>>,
): TerraConaBuildingEditsState {
  const base = state ?? emptyTerraConaBuildingEdits();
  const idx = base.customBuildings.findIndex((b) => b.id === id);
  if (idx < 0) return base;
  const current = base.customBuildings[idx]!;
  const parsed = parseTerraConaCustomBuilding({
    ...current,
    ...patch,
    id: current.id,
  });
  if (!parsed) return base;
  const next = [...base.customBuildings];
  next[idx] = parsed;
  return { overrides: base.overrides, customBuildings: next };
}

/** Stable deterministic fingerprint for Three.js `syncKey` invalidation (includes gmNote/capital/realm). */
export function fingerprintTerraConaBuildingEdits(
  state: TerraConaBuildingEditsState | null | undefined,
): string {
  if (!state || isTerraConaBuildingEditsEmpty(state)) return 'none';
  const ovKeys = Object.keys(state.overrides).sort();
  let h = 2166136261;
  const feed = (s: string): void => {
    for (let i = 0; i < s.length; i += 1) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
  };
  feed(`ov\0${ovKeys.length}\n`);
  for (const k of ovKeys) {
    const o = state.overrides[k]!;
    feed(
      `${o.id}\0${o.deleted ? 'D' : ''}\0${o.x ?? ''}\0${o.z ?? ''}\0${o.rotationRad ?? ''}\0${o.scale ?? ''}\0${o.assetId ?? ''}\0${o.customName ?? ''}\0${o.gmNote ?? ''}\n`,
    );
  }
  feed(`cu\0${state.customBuildings.length}\n`);
  for (const b of state.customBuildings) {
    feed(
      `${b.id}\0${b.assetId}\0${b.x}\0${b.z}\0${b.rotationRad}\0${b.scale}\0${b.capital}\0${b.realm}\0${b.landmark ? 'L' : 'F'}\0${b.customName ?? ''}\0${b.gmNote ?? ''}\n`,
    );
  }
  return (h >>> 0).toString(36);
}
