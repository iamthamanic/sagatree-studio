/**
 * world-atlas-service — Host HTTP for world atlas maps (CUT-20).
 * Location: src/infrastructure/world/world-atlas-service.ts
 */
import {
  parseWorldAtlasMapList,
  parseWorldAtlasMapVm,
  validateReferenceImageFile,
  type AtlasCollabPresenceEntry,
  type WorldAtlasFeatureCollection,
  type WorldAtlasMapKind,
  type WorldAtlasMapSummary,
  type WorldAtlasMapVm,
  type WorldAtlasBounds,
} from '../../domains/world/atlas';
import {
  HostAtlasRevisionConflictError,
  deleteHostWorldAtlasMap,
  ensureHostWorldAtlasRoot,
  fetchHostWorldAtlasMap,
  heartbeatHostAtlasPresence,
  isHostLibraryEnabled,
  listHostAtlasPresence,
  listHostWorldAtlasMaps,
  publishHostWorldAsset,
  resolveHostWorldAssetUrl,
  upsertHostWorldAtlasMap,
} from '../host/host-world-http';

export class AtlasRevisionConflictError extends Error {
  readonly currentRevision: number | null;
  readonly serverMap: WorldAtlasMapVm | null;

  constructor(currentRevision: number | null, serverMap: WorldAtlasMapVm | null) {
    super('Die Karte wurde inzwischen geändert. Bitte neu laden und erneut speichern.');
    this.name = 'AtlasRevisionConflictError';
    this.currentRevision = currentRevision;
    this.serverMap = serverMap;
  }
}

function parsePresenceList(raw: unknown): AtlasCollabPresenceEntry[] {
  if (!raw || typeof raw !== 'object') return [];
  const rows = (raw as { presence?: unknown }).presence;
  if (!Array.isArray(rows)) return [];
  const out: AtlasCollabPresenceEntry[] = [];
  for (const row of rows) {
    if (!row || typeof row !== 'object') continue;
    const rec = row as Record<string, unknown>;
    if (
      typeof rec.presenceId !== 'string' ||
      typeof rec.displayName !== 'string' ||
      typeof rec.mapId !== 'string' ||
      typeof rec.activeTool !== 'string' ||
      typeof rec.updatedAtMs !== 'number'
    ) {
      continue;
    }
    out.push({
      presenceId: rec.presenceId,
      displayName: rec.displayName,
      mapId: rec.mapId,
      activeTool: rec.activeTool,
      selectedEntityId: typeof rec.selectedEntityId === 'string' ? rec.selectedEntityId : null,
      isSelf: rec.isSelf === true,
      updatedAtMs: rec.updatedAtMs,
    });
  }
  return out;
}

/** Azgaar .map / zip ceiling — aligned with host DEFAULT_ASSET_MAX_BYTES. */
const AZGAAR_MAX_BYTES = 16 * 1024 * 1024;

function assertHost(): void {
  if (!isHostLibraryEnabled()) {
    throw new Error('Host-Anmeldung nicht konfiguriert (VITE_SAGATREE_HOST_AUTH_URL fehlt).');
  }
}

export type UpsertWorldAtlasMapInput = {
  readonly worldProfileId: string;
  readonly mapId?: string | null;
  readonly parentMapId?: string | null;
  readonly kind: WorldAtlasMapKind;
  readonly title: string;
  readonly sortOrder?: number;
  readonly bounds: WorldAtlasBounds;
  readonly layers: WorldAtlasFeatureCollection;
  readonly basemapStoragePath?: string | null;
  readonly azgaarMapStoragePath?: string | null;
  readonly generatorMeta?: Readonly<Record<string, unknown>>;
  readonly expectedRevision?: number | null;
};

class WorldAtlasService {
  async listMaps(
    worldProfileId: string,
    options: { readonly playerView?: boolean; readonly sagaPublicId?: string | null } = {},
  ): Promise<WorldAtlasMapSummary[]> {
    assertHost();
    const id = worldProfileId.trim();
    if (!id) throw new Error('Weltprofil fehlt');
    const data = await listHostWorldAtlasMaps(id, options);
    return parseWorldAtlasMapList(data);
  }

  async ensureRoot(worldProfileId: string): Promise<WorldAtlasMapSummary[]> {
    assertHost();
    const id = worldProfileId.trim();
    if (!id) throw new Error('Weltprofil fehlt');
    const data = await ensureHostWorldAtlasRoot(id);
    return parseWorldAtlasMapList(data);
  }

  async getMap(
    mapId: string,
    playerView = false,
    sagaPublicId?: string | null,
  ): Promise<WorldAtlasMapVm> {
    assertHost();
    const id = mapId.trim();
    if (!id) throw new Error('Karten-ID fehlt');
    const data = await fetchHostWorldAtlasMap(id, playerView, sagaPublicId);
    return parseWorldAtlasMapVm(data);
  }

  async upsertMap(input: UpsertWorldAtlasMapInput): Promise<WorldAtlasMapVm> {
    assertHost();
    try {
      const data = await upsertHostWorldAtlasMap({
        worldProfileId: input.worldProfileId.trim(),
        mapId: input.mapId ?? null,
        parentMapId: input.parentMapId ?? null,
        kind: input.kind,
        title: input.title,
        sortOrder: input.sortOrder ?? 0,
        bounds: input.bounds,
        layers: input.layers,
        basemapStoragePath: input.basemapStoragePath ?? null,
        azgaarMapStoragePath: input.azgaarMapStoragePath ?? null,
        generatorMeta: input.generatorMeta ?? {},
        expectedRevision: input.expectedRevision ?? null,
      });
      return parseWorldAtlasMapVm(data);
    } catch (err) {
      if (err instanceof HostAtlasRevisionConflictError) {
        let serverMap: WorldAtlasMapVm | null = null;
        if (err.serverMap) {
          try {
            serverMap = parseWorldAtlasMapVm(err.serverMap);
          } catch {
            serverMap = null;
          }
        }
        throw new AtlasRevisionConflictError(err.currentRevision, serverMap);
      }
      throw err;
    }
  }

  async heartbeatPresence(input: {
    readonly worldProfileId: string;
    readonly mapId: string;
    readonly clientId: string;
    readonly displayName: string;
    readonly activeTool: string;
    readonly selectedEntityId: string | null;
  }): Promise<AtlasCollabPresenceEntry[]> {
    assertHost();
    const raw = await heartbeatHostAtlasPresence(input);
    return parsePresenceList(raw);
  }

  async listPresence(worldProfileId: string, mapId: string): Promise<AtlasCollabPresenceEntry[]> {
    assertHost();
    const raw = await listHostAtlasPresence(worldProfileId, mapId);
    return parsePresenceList(raw);
  }

  /** ATL2-E01 — Sekundärkarte löschen (Primär-/Wurzelkarte fail-closed). */
  async deleteMap(worldProfileId: string, mapId: string): Promise<{ deletedMapId: string }> {
    assertHost();
    const worldId = worldProfileId.trim();
    const id = mapId.trim();
    if (!worldId) throw new Error('Weltprofil fehlt');
    if (!id) throw new Error('Karten-ID fehlt');
    const data = (await deleteHostWorldAtlasMap(worldId, id)) as {
      deletedMapId?: unknown;
    };
    const deleted =
      typeof data?.deletedMapId === 'string' ? data.deletedMapId.trim() : '';
    if (!deleted) throw new Error('Atlas-Karte konnte nicht gelöscht werden');
    return { deletedMapId: deleted };
  }

  /**
   * CUT-10b (#1161): Azgaar .map/.zip via world-scoped host assets (world.edit).
   * Returns owner-scoped storagePath for azgaarMapStoragePath persistence.
   */
  async uploadAzgaarMapFile(worldProfileId: string, file: File): Promise<string> {
    assertHost();
    const id = worldProfileId.trim();
    if (!id) throw new Error('Weltprofil fehlt');
    if (file.size <= 0) throw new Error('Azgaar-Datei ist leer.');
    if (file.size > AZGAAR_MAX_BYTES) {
      throw new Error('Azgaar-Datei ist zu groß. Maximum 16 MB');
    }
    const published = await publishHostWorldAsset(id, file, 'azgaar');
    return published.storagePath;
  }

  /**
   * ATL2-P01 (#1238): Upload an optional non-canonical reference map image (PNG/JPEG/WebP, <= 10 MB)
   * via the owner-scoped Host world asset store (`world.edit`).
   */
  async uploadReferenceImageFile(worldProfileId: string, file: File): Promise<string> {
    assertHost();
    const id = worldProfileId.trim();
    if (!id) throw new Error('Weltprofil fehlt');
    const valid = validateReferenceImageFile(file);
    if (valid.ok === false) throw new Error(valid.reasonDe);
    const published = await publishHostWorldAsset(id, file, 'reference-image');
    return published.storagePath;
  }

  /**
   * CUT-10b (#1161): credentialed host asset URL successor of Storage signed URL.
   * Cookie media GET on /api/v1/assets/:id — expiresSec retained for API parity only.
   */
  async createSignedUrl(storagePath: string, expiresSec = 3600): Promise<string> {
    void expiresSec;
    assertHost();
    return resolveHostWorldAssetUrl(storagePath);
  }
}

export const worldAtlasService = new WorldAtlasService();
