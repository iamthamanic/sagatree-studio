/**
 * Atlas Tool-Pack handlers — Read + reversible Proposal/Confirm Write tools.
 * Location: server/src/application/aiberto-tools/atlas-tools.ts
 *
 * Security & correctness invariants:
 * - Uses ONLY public `WorldPorts` (`server/src/modules/world/index.ts`); zero internal imports.
 * - Read tools pass straight through `WorldAtlasStore`/`WorldPlacesStore` party projection:
 *   `partyOnly = !canEdit || playerView === true`, so players never leak GM secrets even with `playerView: false`.
 * - Missing, cross-world, and unauthorized `mapId` return identical non-disclosing 403 FORBIDDEN.
 * - `upsertWorldAtlasMap` OVERWRITES (does NOT merge) kind/title/layers/bounds/generatorMeta/parentMapId;
 *   every write builder preserves ALL existing fields from `currentMap` and pins `expectedRevision`.
 * - Reserved prototype-pollution keys are rejected anywhere in args.
 * - Write tools are strictly world-owner only and reversible (soft `deleted` flag only, never destructive delete).
 */
import type { Actor } from '../../modules/identity/index.ts';
import { actorIdsForGovernance } from '../../modules/permissions/index.ts';
import type {
  UpsertWorldAtlasMapInput,
  WorldAtlasMapVm,
  WorldPorts,
} from '../../modules/world/index.ts';
import type { AibertoToolId } from './registry.ts';
import type { AibertoWriteProposalStore } from './write-proposals.ts';
import {
  buildAtlasWriteArgsHash,
  parseAtlasWriteArgs,
} from './atlas-tools-parse.ts';
import {
  FORBIDDEN_OBJECT_KEYS,
  MAX_LAYERS_BYTES,
  NON_DISCLOSING_MAP_FORBIDDEN_MSG,
  NON_DISCLOSING_WORLD_FORBIDDEN_MSG,
  TERRA_CONA_EDITS_MAX_OVERRIDES,
  cleanStringId,
  hasForbiddenKeyRecursive,
  isRecord,
  mapWorldReadError,
  parseOptionalBoolean,
  parseOptionalSagaPublicId,
  type AtlasReadDispatchResult,
  type AtlasReadToolId,
  type AtlasWriteToolId,
  type ParsedAtlasWriteArgs,
} from './atlas-tools-shared.ts';

export {
  ATLAS_READ_TOOL_IDS,
  ATLAS_WRITE_TOOL_IDS,
  FORBIDDEN_OBJECT_KEYS,
  NON_DISCLOSING_MAP_FORBIDDEN_MSG,
  hasForbiddenKeyRecursive,
  isAtlasWriteToolId,
  type AtlasReadDispatchResult,
  type AtlasReadToolId,
  type AtlasWriteToolId,
  type FogZone,
  type ParsedAtlasBuildingOverrideArgs,
  type ParsedAtlasFogArgs,
  type ParsedAtlasMetadataArgs,
  type ParsedAtlasPinArgs,
  type ParsedAtlasWriteArgs,
} from './atlas-tools-shared.ts';
export { buildAtlasWriteArgsHash, parseAtlasWriteArgs } from './atlas-tools-parse.ts';

export function dispatchAtlasReadTool(
  world: WorldPorts,
  toolId: AtlasReadToolId,
  actor: Actor,
  args: Record<string, unknown>,
): AtlasReadDispatchResult {
  if (hasForbiddenKeyRecursive(args)) {
    return {
      status: 'error',
      code: 'INVALID_ARGS',
      message: 'Ungültige reservierte Schlüssel in den Argumenten.',
      httpStatus: 400,
      toolId,
    };
  }

  const pv = parseOptionalBoolean(args.playerView, 'playerView');
  if (!pv.ok) {
    return { status: 'error', code: 'INVALID_ARGS', message: pv.message, httpStatus: 400, toolId };
  }
  const saga = parseOptionalSagaPublicId(args.sagaPublicId);
  if (!saga.ok) {
    return { status: 'error', code: 'INVALID_ARGS', message: saga.message, httpStatus: 400, toolId };
  }
  const playerView = pv.value ?? false;

  switch (toolId) {
    case 'atlas.list_maps': {
      const worldProfileId = cleanStringId(args.worldProfileId);
      if (!worldProfileId) {
        return {
          status: 'error',
          code: 'INVALID_ARGS',
          message: 'atlas.list_maps erfordert worldProfileId.',
          httpStatus: 400,
          toolId,
        };
      }
      const res = world.listWorldAtlasMaps(actor, worldProfileId, playerView, saga.value);
      if (!res.ok) {
        return mapWorldReadError(toolId, res.error, NON_DISCLOSING_WORLD_FORBIDDEN_MSG);
      }
      return { status: 'ok', toolId, data: { worldProfileId, maps: res.value } };
    }
    case 'atlas.get_map': {
      const mapId = cleanStringId(args.mapId);
      if (!mapId) {
        return {
          status: 'error',
          code: 'INVALID_ARGS',
          message: 'atlas.get_map erfordert mapId.',
          httpStatus: 400,
          toolId,
        };
      }
      const res = world.getWorldAtlasMap(actor, mapId, playerView, saga.value);
      if (!res.ok) {
        // Normalize BOTH P0002 (missing/unrevealed) and 42501 (unauthorized) to identical 403.
        return mapWorldReadError(toolId, res.error, NON_DISCLOSING_MAP_FORBIDDEN_MSG);
      }
      return { status: 'ok', toolId, data: { map: res.value } };
    }
    case 'atlas.list_places': {
      const worldProfileId = cleanStringId(args.worldProfileId);
      if (!worldProfileId) {
        return {
          status: 'error',
          code: 'INVALID_ARGS',
          message: 'atlas.list_places erfordert worldProfileId.',
          httpStatus: 400,
          toolId,
        };
      }
      const res = world.listWorldPlaces(actor, worldProfileId, playerView, saga.value);
      if (!res.ok) {
        return mapWorldReadError(toolId, res.error, NON_DISCLOSING_WORLD_FORBIDDEN_MSG);
      }
      // Defense-in-depth: WorldPlacesStore filters status <> 'archived', so enforce canonical-only on party view here.
      const partyOnly = playerView || !world.canEditWorld(actorIdsForGovernance(actor), worldProfileId);
      const places = partyOnly ? res.value.filter((p) => p.status === 'canonical') : res.value;
      return { status: 'ok', toolId, data: { worldProfileId, places } };
    }
  }
}

function buildBaseUpsertInput(currentMap: WorldAtlasMapVm): UpsertWorldAtlasMapInput {
  return {
    worldProfileId: currentMap.worldProfileId,
    mapId: currentMap.id,
    parentMapId: currentMap.parentMapId,
    kind: currentMap.kind,
    title: currentMap.title,
    sortOrder: currentMap.sortOrder,
    bounds: structuredClone(currentMap.bounds),
    layers: structuredClone(currentMap.layers),
    basemapStoragePath: currentMap.basemapStoragePath,
    azgaarMapStoragePath: currentMap.azgaarMapStoragePath,
    generatorMeta: structuredClone(currentMap.generatorMeta),
    expectedRevision: currentMap.revision,
  };
}

function featureHasPinId(feat: unknown, pinId: string): boolean {
  if (!isRecord(feat)) return false;
  if (feat.id === pinId) return true;
  if (isRecord(feat.properties) && feat.properties.id === pinId) return true;
  return false;
}

export function buildAtlasUpsertPayload(
  currentMap: WorldAtlasMapVm,
  parsed: ParsedAtlasWriteArgs,
):
  | { readonly ok: true; readonly input: UpsertWorldAtlasMapInput; readonly resultMeta: Record<string, unknown> }
  | { readonly ok: false; readonly code: 'INVALID_ARGS'; readonly message: string; readonly httpStatus: number } {
  const base = buildBaseUpsertInput(currentMap);

  switch (parsed.kindTag) {
    case 'atlas.upsert_map_metadata': {
      return {
        ok: true,
        input: {
          ...base,
          title: parsed.title ?? currentMap.title,
          kind: parsed.kind ?? currentMap.kind,
          sortOrder: parsed.sortOrder ?? currentMap.sortOrder,
        },
        resultMeta: {
          worldProfileId: currentMap.worldProfileId,
          mapId: currentMap.id,
          updatedTitle: parsed.title ?? currentMap.title,
          updatedKind: parsed.kind ?? currentMap.kind,
          updatedSortOrder: parsed.sortOrder ?? currentMap.sortOrder,
        },
      };
    }

    case 'atlas.update_fog_of_war': {
      const nextMeta = base.generatorMeta ?? {};
      if (nextMeta.unifiedCanvas !== undefined && !isRecord(nextMeta.unifiedCanvas)) {
        return {
          ok: false,
          code: 'INVALID_ARGS',
          message: 'Bestehende unifiedCanvas-Struktur ist ungültig.',
          httpStatus: 409,
        };
      }
      const existingCanvas = isRecord(nextMeta.unifiedCanvas) ? structuredClone(nextMeta.unifiedCanvas) : {};
      if (existingCanvas.fogOfWar !== undefined && !isRecord(existingCanvas.fogOfWar)) {
        return {
          ok: false,
          code: 'INVALID_ARGS',
          message: 'Bestehende fogOfWar-Struktur ist ungültig.',
          httpStatus: 409,
        };
      }
      const safeExistingFog: Record<string, unknown> = {};
      if (isRecord(existingCanvas.fogOfWar)) {
        for (const [k, v] of Object.entries(existingCanvas.fogOfWar)) {
          if (!FORBIDDEN_OBJECT_KEYS.has(k)) safeExistingFog[k] = structuredClone(v);
        }
      }
      if (safeExistingFog.revealedZones !== undefined && !Array.isArray(safeExistingFog.revealedZones)) {
        return {
          ok: false,
          code: 'INVALID_ARGS',
          message: 'Bestehende revealedZones-Struktur ist ungültig.',
          httpStatus: 409,
        };
      }
      const defaultHidden =
        parsed.defaultHidden !== undefined
          ? parsed.defaultHidden
          : typeof safeExistingFog.defaultHidden === 'boolean'
            ? safeExistingFog.defaultHidden
            : true;
      const revealedZones =
        parsed.revealedZones !== undefined
          ? structuredClone(parsed.revealedZones)
          : Array.isArray(safeExistingFog.revealedZones)
            ? structuredClone(safeExistingFog.revealedZones)
            : [];
      existingCanvas.fogOfWar = {
        ...safeExistingFog,
        enabled: parsed.enabled,
        defaultHidden,
        revealedZones,
      };
      nextMeta.unifiedCanvas = existingCanvas;
      return {
        ok: true,
        input: { ...base, generatorMeta: nextMeta },
        resultMeta: {
          worldProfileId: currentMap.worldProfileId,
          mapId: currentMap.id,
          fogEnabled: parsed.enabled,
          defaultHidden,
          revealedZoneCount: revealedZones.length,
        },
      };
    }

    case 'atlas.upsert_building_override': {
      const nextMeta = base.generatorMeta ?? {};
      if (nextMeta.unifiedCanvas !== undefined && !isRecord(nextMeta.unifiedCanvas)) {
        return {
          ok: false,
          code: 'INVALID_ARGS',
          message: 'Bestehende unifiedCanvas-Struktur ist ungültig.',
          httpStatus: 409,
        };
      }
      const existingCanvas = isRecord(nextMeta.unifiedCanvas) ? structuredClone(nextMeta.unifiedCanvas) : {};
      if (existingCanvas.terraConaEdits !== undefined && !isRecord(existingCanvas.terraConaEdits)) {
        return {
          ok: false,
          code: 'INVALID_ARGS',
          message: 'Bestehende terraConaEdits-Struktur ist ungültig.',
          httpStatus: 409,
        };
      }
      const existingTc = isRecord(existingCanvas.terraConaEdits) ? structuredClone(existingCanvas.terraConaEdits) : {};
      if (
        Array.isArray(existingTc.customBuildings) &&
        existingTc.customBuildings.some((cb) => isRecord(cb) && cb.id === parsed.buildingId)
      ) {
        return {
          ok: false,
          code: 'INVALID_ARGS',
          message: `buildingId '${parsed.buildingId}' gehört zu customBuildings und kann nicht als Override überschrieben werden.`,
          httpStatus: 400,
        };
      }
      if (existingTc.overrides !== undefined && !isRecord(existingTc.overrides)) {
        return {
          ok: false,
          code: 'INVALID_ARGS',
          message: 'Bestehende terraConaEdits.overrides-Struktur ist ungültig.',
          httpStatus: 409,
        };
      }
      const rawOverrides = isRecord(existingTc.overrides) ? existingTc.overrides : {};
      const safeOverrides: Record<string, unknown> = Object.create(null) as Record<string, unknown>;
      for (const [k, v] of Object.entries(rawOverrides)) {
        if (!FORBIDDEN_OBJECT_KEYS.has(k)) safeOverrides[k] = structuredClone(v);
      }
      const isNewOverride = !(parsed.buildingId in safeOverrides);
      if (isNewOverride && Object.keys(safeOverrides).length >= TERRA_CONA_EDITS_MAX_OVERRIDES) {
        return {
          ok: false,
          code: 'INVALID_ARGS',
          message: `Maximale Anzahl von ${TERRA_CONA_EDITS_MAX_OVERRIDES} Gebäude-Overrides erreicht.`,
          httpStatus: 409,
        };
      }
      const existingEntryRaw = safeOverrides[parsed.buildingId];
      const prevEntry: Record<string, unknown> = isRecord(existingEntryRaw)
        ? { ...existingEntryRaw }
        : {};
      const nextEntry: Record<string, unknown> = {
        ...prevEntry,
        id: parsed.buildingId,
        ...(parsed.deleted !== undefined ? { deleted: parsed.deleted } : {}),
        ...(parsed.x !== undefined ? { x: parsed.x } : {}),
        ...(parsed.z !== undefined ? { z: parsed.z } : {}),
        ...(parsed.rotationRad !== undefined ? { rotationRad: parsed.rotationRad } : {}),
        ...(parsed.scale !== undefined ? { scale: parsed.scale } : {}),
        ...(parsed.assetId !== undefined ? { assetId: parsed.assetId } : {}),
        ...(parsed.customName !== undefined ? { customName: parsed.customName } : {}),
      };
      safeOverrides[parsed.buildingId] = nextEntry;
      existingTc.overrides = safeOverrides;
      existingCanvas.terraConaEdits = existingTc;
      nextMeta.unifiedCanvas = existingCanvas;
      return {
        ok: true,
        input: { ...base, generatorMeta: nextMeta },
        resultMeta: {
          worldProfileId: currentMap.worldProfileId,
          mapId: currentMap.id,
          buildingId: parsed.buildingId,
          deleted: nextEntry.deleted === true,
        },
      };
    }

    case 'atlas.add_pin_or_poi': {
      const nextLayers = base.layers ?? { type: 'FeatureCollection', features: [] };
      if (nextLayers.type !== 'FeatureCollection' || (nextLayers.features !== undefined && !Array.isArray(nextLayers.features))) {
        return {
          ok: false,
          code: 'INVALID_ARGS',
          message: 'Aktuelle Karten-Layer sind keine gültige FeatureCollection.',
          httpStatus: 409,
        };
      }
      const features = Array.isArray(nextLayers.features) ? [...nextLayers.features] : [];
      if (features.some((f) => featureHasPinId(f, parsed.pinId))) {
        return {
          ok: false,
          code: 'INVALID_ARGS',
          message: `Pin-ID '${parsed.pinId}' existiert bereits auf dieser Karte.`,
          httpStatus: 409,
        };
      }
      features.push({
        type: 'Feature',
        id: parsed.pinId,
        geometry: {
          type: 'Point',
          coordinates: [parsed.x, parsed.y],
        },
        properties: {
          id: parsed.pinId,
          name: parsed.name,
          label: parsed.name,
          category: parsed.category,
          ...(parsed.description !== undefined ? { description: parsed.description } : {}),
          discovered: parsed.discovered,
          secret: parsed.secret,
        },
      });
      nextLayers.type = 'FeatureCollection';
      nextLayers.features = features;
      if (Buffer.byteLength(JSON.stringify(nextLayers), 'utf8') > MAX_LAYERS_BYTES) {
        return {
          ok: false,
          code: 'INVALID_ARGS',
          message: 'Karten-Layer überschreiten die Maximalgröße (1,5 MB).',
          httpStatus: 409,
        };
      }
      return {
        ok: true,
        input: { ...base, layers: nextLayers },
        resultMeta: {
          worldProfileId: currentMap.worldProfileId,
          mapId: currentMap.id,
          pinId: parsed.pinId,
          name: parsed.name,
          secret: parsed.secret,
          discovered: parsed.discovered,
          featureCount: features.length,
        },
      };
    }
  }
}

export function buildAtlasProposalSummary(
  currentMap: WorldAtlasMapVm,
  parsed: ParsedAtlasWriteArgs,
): { readonly summaryDe: string; readonly preview: Record<string, unknown> } {
  switch (parsed.kindTag) {
    case 'atlas.upsert_map_metadata': {
      const changes: string[] = [];
      if (parsed.title !== undefined) changes.push(`Titel → „${parsed.title}“`);
      if (parsed.kind !== undefined) changes.push(`Typ → ${parsed.kind}`);
      if (parsed.sortOrder !== undefined) changes.push(`Sortierung → ${parsed.sortOrder}`);
      return {
        summaryDe: `Metadaten von „${currentMap.title}“ ändern (${changes.join(', ')})`,
        preview: {
          worldProfileId: parsed.worldProfileId,
          mapId: parsed.mapId,
          currentTitle: currentMap.title,
          currentKind: currentMap.kind,
          currentSortOrder: currentMap.sortOrder,
          currentRevision: currentMap.revision,
          ...(parsed.title !== undefined ? { title: parsed.title } : {}),
          ...(parsed.kind !== undefined ? { kind: parsed.kind } : {}),
          ...(parsed.sortOrder !== undefined ? { sortOrder: parsed.sortOrder } : {}),
        },
      };
    }
    case 'atlas.update_fog_of_war': {
      const stateLabel = parsed.enabled ? 'aktivieren' : 'deaktivieren';
      const zoneInfo =
        parsed.revealedZones !== undefined
          ? `, ${parsed.revealedZones.length} aufgedeckte Zone(n)`
          : ', bestehende Zonen beibehalten';
      return {
        summaryDe: `Fog-of-War auf „${currentMap.title}“ ${stateLabel}${zoneInfo}`,
        preview: {
          worldProfileId: parsed.worldProfileId,
          mapId: parsed.mapId,
          mapTitle: currentMap.title,
          currentRevision: currentMap.revision,
          enabled: parsed.enabled,
          ...(parsed.defaultHidden !== undefined ? { defaultHidden: parsed.defaultHidden } : {}),
          ...(parsed.revealedZones !== undefined
            ? { revealedZoneCount: parsed.revealedZones.length }
            : { preserveExistingZones: true }),
        },
      };
    }
    case 'atlas.upsert_building_override': {
      const softDeleteNote =
        parsed.deleted === true
          ? ' (weich ausblenden — reversibel, kein endgültiges Löschen)'
          : parsed.deleted === false
            ? ' (wieder einblenden)'
            : '';
      return {
        summaryDe: `Gebäude-Override „${parsed.buildingId}“ auf „${currentMap.title}“ setzen${softDeleteNote}`,
        preview: {
          worldProfileId: parsed.worldProfileId,
          mapId: parsed.mapId,
          mapTitle: currentMap.title,
          currentRevision: currentMap.revision,
          buildingId: parsed.buildingId,
          reversible: true,
          ...(parsed.deleted !== undefined ? { deleted: parsed.deleted } : {}),
          ...(parsed.x !== undefined ? { x: parsed.x } : {}),
          ...(parsed.z !== undefined ? { z: parsed.z } : {}),
          ...(parsed.rotationRad !== undefined ? { rotationRad: parsed.rotationRad } : {}),
          ...(parsed.scale !== undefined ? { scale: parsed.scale } : {}),
          ...(parsed.assetId !== undefined ? { assetId: parsed.assetId } : {}),
          ...(parsed.customName !== undefined ? { customName: parsed.customName } : {}),
        },
      };
    }
    case 'atlas.add_pin_or_poi': {
      const visLabel = parsed.secret ? ' (GM-geheim)' : parsed.discovered ? ' (sichtbar)' : ' (unentdeckt)';
      return {
        summaryDe: `Pin „${parsed.name}“${visLabel} auf „${currentMap.title}“ bei (${parsed.x}, ${parsed.y}) hinzufügen`,
        preview: {
          worldProfileId: parsed.worldProfileId,
          mapId: parsed.mapId,
          mapTitle: currentMap.title,
          currentRevision: currentMap.revision,
          pinId: parsed.pinId,
          name: parsed.name,
          x: parsed.x,
          y: parsed.y,
          category: parsed.category,
          ...(parsed.description !== undefined ? { description: parsed.description } : {}),
          discovered: parsed.discovered,
          secret: parsed.secret,
        },
      };
    }
  }
}

export function loadEditableAtlasMapForActor(
  world: WorldPorts,
  actor: Actor,
  worldProfileId: string,
  mapId: string,
): { readonly ok: true; readonly map: WorldAtlasMapVm } | { readonly ok: false; readonly code: 'FORBIDDEN' | 'INTERNAL'; readonly httpStatus: number } {
  const actorIds = actorIdsForGovernance(actor);
  if (!world.canEditWorld(actorIds, worldProfileId)) {
    return { ok: false, code: 'FORBIDDEN', httpStatus: 403 };
  }
  const mapRes = world.getWorldAtlasMap(actor, mapId, false, null);
  if (!mapRes.ok) {
    if (mapRes.error === 'store-unavailable') {
      return { ok: false, code: 'INTERNAL', httpStatus: 503 };
    }
    return { ok: false, code: 'FORBIDDEN', httpStatus: 403 };
  }
  if (mapRes.value.worldProfileId !== worldProfileId) {
    return { ok: false, code: 'FORBIDDEN', httpStatus: 403 };
  }
  return { ok: true, map: mapRes.value };
}

export function proposeAtlasWriteTool(deps: {
  readonly world: WorldPorts;
  readonly proposalStore: AibertoWriteProposalStore;
  readonly actor: Actor;
  readonly userId: string;
  readonly sessionId: string | null;
  readonly toolId: AtlasWriteToolId;
  readonly args: Record<string, unknown>;
  readonly nowMs: number;
}):
  | {
      readonly status: 'proposed';
      readonly proposal: {
        readonly proposalId: string;
        readonly toolId: AibertoToolId;
        readonly argsHash: string;
        readonly expectedRevision: string;
        readonly nonce: string;
        readonly summaryDe: string;
        readonly preview: Record<string, unknown>;
        readonly status: 'pending';
        readonly expiresAt: string;
        readonly createdAt: string;
      };
    }
  | {
      readonly status: 'error';
      readonly code: 'INVALID_ARGS' | 'FORBIDDEN' | 'INTERNAL';
      readonly message: string;
      readonly httpStatus: number;
      readonly toolId: AtlasWriteToolId;
    } {
  const parsedRes = parseAtlasWriteArgs(deps.toolId, deps.args, { generatePinId: true });
  if (!parsedRes.ok) {
    return {
      status: 'error',
      code: 'INVALID_ARGS',
      message: parsedRes.message,
      httpStatus: 400,
      toolId: deps.toolId,
    };
  }
  const parsed = parsedRes.value;
  const { argsJson, argsHash } = buildAtlasWriteArgsHash(parsed);
  const editable = loadEditableAtlasMapForActor(
    deps.world,
    deps.actor,
    parsed.worldProfileId,
    parsed.mapId,
  );
  if (!editable.ok) {
    deps.proposalStore.recordAudit({
      proposalId: null,
      actorId: deps.userId,
      toolId: deps.toolId,
      action: editable.code === 'FORBIDDEN' ? 'denied' : 'failed',
      argsHash,
      targetResourceType: 'world_atlas_map',
      targetResourceId: parsed.mapId,
      outcomeCode: editable.code,
      nowMs: deps.nowMs,
    });
    return {
      status: 'error',
      code: editable.code,
      message:
        editable.code === 'FORBIDDEN'
          ? NON_DISCLOSING_MAP_FORBIDDEN_MSG
          : 'Atlas-Speicher ist nicht verfügbar.',
      httpStatus: editable.httpStatus,
      toolId: deps.toolId,
    };
  }

  // Dry-run payload validation at propose time (catches duplicate pinId / corrupt FeatureCollection early).
  const dryRun = buildAtlasUpsertPayload(editable.map, parsed);
  if (!dryRun.ok) {
    return {
      status: 'error',
      code: dryRun.code,
      message: dryRun.message,
      httpStatus: dryRun.httpStatus,
      toolId: deps.toolId,
    };
  }

  const { summaryDe, preview } = buildAtlasProposalSummary(editable.map, parsed);
  const expectedRevision = String(editable.map.revision);
  const created = deps.proposalStore.createProposal({
    actorId: deps.userId,
    sessionId: deps.sessionId,
    toolId: deps.toolId,
    argsJson,
    argsHash,
    expectedRevision,
    summaryDe,
    previewJson: JSON.stringify(preview),
    targetResourceType: 'world_atlas_map',
    targetResourceId: parsed.mapId,
    nowMs: deps.nowMs,
  });
  return {
    status: 'proposed',
    proposal: {
      proposalId: created.record.id,
      toolId: deps.toolId,
      argsHash: created.record.argsHash,
      expectedRevision: created.record.expectedRevision,
      nonce: created.plaintextNonce,
      summaryDe: created.record.summaryDe,
      preview,
      status: 'pending',
      expiresAt: created.record.expiresAt,
      createdAt: created.record.createdAt,
    },
  };
}
