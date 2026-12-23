/**
 * atlas-collab-presence — ephemeral TTL presence registry for collaborative Atlas editing (#1320).
 * Non-authoritative, owner/editor-only (never exposed to player view).
 * Location: server/src/modules/world/internal/atlas-collab-presence.ts
 */
import { createHash } from 'node:crypto';

export const ATLAS_COLLAB_PRESENCE_TTL_MS = 30_000;
export const ATLAS_COLLAB_MAX_PRESENCE_PER_MAP = 24;
export const ATLAS_COLLAB_MAX_PRESENCE_PER_ACTOR = 4;
export const ATLAS_COLLAB_MAX_MAPS = 256;

const ALLOWED_ACTIVE_TOOLS = new Set([
  'hand',
  'select',
  'move',
  'rotate',
  'scale',
  'height',
  'biome',
  'stamp',
  'token',
  'fog',
  'eraser',
  'brush',
  'area',
  'road',
  'room',
  'wall',
  'door',
  'erase',
  'edit',
]);

export type AtlasPresenceRecord = {
  readonly presenceId: string;
  readonly displayName: string;
  readonly mapId: string;
  readonly activeTool: string;
  readonly selectedEntityId: string | null;
  readonly isSelf: boolean;
  readonly updatedAtMs: number;
};

type InternalPresenceEntry = {
  readonly key: string;
  readonly presenceId: string;
  readonly actorId: string;
  readonly displayName: string;
  readonly mapId: string;
  readonly activeTool: string;
  readonly selectedEntityId: string | null;
  readonly updatedAtMs: number;
};

export type AtlasPresenceHeartbeatInput = {
  readonly worldProfileId: string;
  readonly mapId: string;
  readonly clientId: string;
  readonly actorId: string;
  readonly displayName: string;
  readonly activeTool: string;
  readonly selectedEntityId: string | null;
};

const CONTROL_AND_BIDI_RE = /[\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]+/g;

function sanitizeShort(value: string, maxLen: number, fallback: string): string {
  const cleaned = value.trim().replace(CONTROL_AND_BIDI_RE, ' ').replace(/\s+/g, ' ');
  if (!cleaned) return fallback;
  return cleaned.slice(0, maxLen);
}

function opaquePresenceId(key: string): string {
  return createHash('sha256').update(key).digest('hex').slice(0, 16);
}

function toPublic(entry: InternalPresenceEntry, viewerKey: string): AtlasPresenceRecord {
  return {
    presenceId: entry.presenceId,
    displayName: entry.displayName,
    mapId: entry.mapId,
    activeTool: entry.activeTool,
    selectedEntityId: entry.selectedEntityId,
    isSelf: entry.key === viewerKey,
    updatedAtMs: entry.updatedAtMs,
  };
}

export class AtlasCollabPresenceRegistry {
  readonly #byMap = new Map<string, Map<string, InternalPresenceEntry>>();
  readonly #ttlMs: number;
  readonly #maxPerMap: number;
  readonly #maxPerActor: number;
  readonly #maxMaps: number;
  readonly #now: () => number;

  constructor(options?: {
    readonly ttlMs?: number;
    readonly maxPerMap?: number;
    readonly maxPerActor?: number;
    readonly maxMaps?: number;
    readonly now?: () => number;
  }) {
    this.#ttlMs = options?.ttlMs ?? ATLAS_COLLAB_PRESENCE_TTL_MS;
    this.#maxPerMap = options?.maxPerMap ?? ATLAS_COLLAB_MAX_PRESENCE_PER_MAP;
    this.#maxPerActor = options?.maxPerActor ?? ATLAS_COLLAB_MAX_PRESENCE_PER_ACTOR;
    this.#maxMaps = options?.maxMaps ?? ATLAS_COLLAB_MAX_MAPS;
    this.#now = options?.now ?? (() => Date.now());
  }

  #mapKey(worldProfileId: string, mapId: string): string {
    return JSON.stringify([worldProfileId, mapId]);
  }

  #pruneMap(mapKey: string, nowMs: number): Map<string, InternalPresenceEntry> | undefined {
    const entries = this.#byMap.get(mapKey);
    if (!entries) return undefined;
    for (const [k, rec] of entries) {
      if (nowMs - rec.updatedAtMs >= this.#ttlMs) {
        entries.delete(k);
      }
    }
    if (entries.size === 0) {
      this.#byMap.delete(mapKey);
      return undefined;
    }
    return entries;
  }

  #sweepAllExpired(nowMs: number): void {
    for (const mapKey of [...this.#byMap.keys()]) {
      this.#pruneMap(mapKey, nowMs);
    }
  }

  removeMap(worldProfileId: string, mapId: string): void {
    this.#byMap.delete(this.#mapKey(worldProfileId, mapId));
  }

  removeWorld(worldProfileId: string): void {
    const prefix = `["${worldProfileId.replaceAll('"', '\\"')}",`;
    for (const mapKey of [...this.#byMap.keys()]) {
      if (mapKey.startsWith(prefix)) {
        this.#byMap.delete(mapKey);
      }
    }
  }

  heartbeat(input: AtlasPresenceHeartbeatInput): readonly AtlasPresenceRecord[] {
    const nowMs = this.#now();
    this.#sweepAllExpired(nowMs);
    const mapKey = this.#mapKey(input.worldProfileId, input.mapId);
    let entries = this.#pruneMap(mapKey, nowMs);
    if (!entries) {
      if (this.#byMap.size >= this.#maxMaps) {
        const oldestKey = this.#byMap.keys().next().value;
        if (oldestKey !== undefined) this.#byMap.delete(oldestKey);
      }
      entries = new Map<string, InternalPresenceEntry>();
      this.#byMap.set(mapKey, entries);
    }

    const rawClient = input.clientId.trim();
    if (!rawClient || rawClient.length > 64) {
      return [...entries.values()]
        .sort((a, b) => b.updatedAtMs - a.updatedAtMs)
        .map((e) => toPublic(e, ''));
    }

    const actorId = sanitizeShort(input.actorId, 96, 'gm');
    const entryKey = JSON.stringify([actorId, rawClient]);

    // Enforce per-actor tab cap to prevent one editor evicting everyone else.
    if (!entries.has(entryKey)) {
      const actorEntries = [...entries.values()].filter((e) => e.actorId === actorId);
      if (actorEntries.length >= this.#maxPerActor) {
        actorEntries.sort((a, b) => a.updatedAtMs - b.updatedAtMs);
        entries.delete(actorEntries[0]!.key);
      }
    }

    if (!entries.has(entryKey) && entries.size >= this.#maxPerMap) {
      let oldestKey: string | null = null;
      let oldestMs = Infinity;
      for (const [k, rec] of entries) {
        if (rec.updatedAtMs < oldestMs) {
          oldestMs = rec.updatedAtMs;
          oldestKey = k;
        }
      }
      if (oldestKey) entries.delete(oldestKey);
    }

    const toolClean = sanitizeShort(input.activeTool, 32, 'hand').toLowerCase();
    const activeTool = ALLOWED_ACTIVE_TOOLS.has(toolClean) ? toolClean : 'hand';

    entries.set(entryKey, {
      key: entryKey,
      presenceId: opaquePresenceId(entryKey),
      actorId,
      displayName: sanitizeShort(input.displayName, 64, 'GM'),
      mapId: input.mapId,
      activeTool,
      selectedEntityId:
        typeof input.selectedEntityId === 'string' && input.selectedEntityId.trim().length > 0
          ? sanitizeShort(input.selectedEntityId, 128, '')
          : null,
      updatedAtMs: nowMs,
    });

    return [...entries.values()]
      .sort((a, b) => b.updatedAtMs - a.updatedAtMs)
      .map((e) => toPublic(e, entryKey));
  }

  list(worldProfileId: string, mapId: string, viewerActorId = '', viewerClientId = ''): readonly AtlasPresenceRecord[] {
    const nowMs = this.#now();
    const entries = this.#pruneMap(this.#mapKey(worldProfileId, mapId), nowMs);
    if (!entries) return [];
    const viewerKey = viewerActorId && viewerClientId ? JSON.stringify([viewerActorId, viewerClientId]) : '';
    return [...entries.values()]
      .sort((a, b) => b.updatedAtMs - a.updatedAtMs)
      .map((e) => toPublic(e, viewerKey));
  }
}
