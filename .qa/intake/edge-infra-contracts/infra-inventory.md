# Infrastructure contract: inventory

**Status: SPEC; current branch source verified.** Implementation issue: **#802**.

Source baseline: `3c6c97bdeac822b8c4d1489ec4b1ef5825d6f248`. **Live backend verified: false. Successor parity verified: false.** Required acceptance tests below are specifications, not executed test results. No architecture gate is approved by this contract.

Exact AST snapshot: [infra-inventory.json](source-contracts/infra-inventory.json) (SHA-256 `46f5d7db9fe27fbb92b7066feeabbaa6d0be8d44990953c02d49df0195b21060`). The snapshot includes complete source declarations and operation expressions; no list is truncated.

## Facade behavior and authorization boundary

Persists inventory arrays on character and item-definition catalog, signs item thumbnail/model assets, handles asynchronous generation jobs.

Personal definitions owner-only; world definitions use world-profile ownership; archived mutations blocked; asset resolve follows existing owner/world policy.

The adapter establishes request/filter behavior. Server permission and rollback guarantees require the linked effective SQL/RLS contracts and backend fixtures; a source-only adapter review does not prove a live RLS policy.

## Complete backend inventory

RPCs (0): none.

Tables (0): none.

Storage buckets (0): none.

Edge invokes (0): none.

Realtime call sites: 0. Direct fetch sites: 2. Explicit auth/helper sites: 2.

## Complete implementation dependencies

| Kind | Contract dependency | Implementation issue | Additional policy/group |
|---|---|---|---|
| auth | `authenticated account/session transport` | #793 |  |
| infra | `character` | #801 |  |
| infra | `media` | #805 |  |
| infra | `project` | #807 |  |

## Acceptance and negative tests (required, not executed)

- Inventory add/equip/consume persistence survives reload and cross-owner updates fail.
- Definition thumbnail and model upload/generate/status/resolve/remove preserve payload.assetKey/model3d and signed URL expiry.
- Catalog list/search includes allowed standard/personal/world items without promoting client-supplied origins.

## Observed source defects and explicit successor decisions

None in the reviewed source.

## All backend calls, arguments, filters and result handling

### auth-helper: session identity

`src/infrastructure/inventory/inventory-persistence.ts:115` — dynamic-expression.

Exact call/query chain:
```ts
getAuthenticatedUserId()
```

Enclosing operation: `src/infrastructure/inventory/inventory-persistence.ts:110`; complete request/default/result/error logic is in the declarations below and the snapshot.
### auth-helper: session identity

`src/infrastructure/inventory/item-catalog-service.ts:407` — dynamic-expression.

Exact call/query chain:
```ts
getAuthenticatedUserId()
```

Enclosing operation: `src/infrastructure/inventory/item-catalog-service.ts:394`; complete request/default/result/error logic is in the declarations below and the snapshot.
### fetch: `${base}/api/v1/items/model3d`

`src/infrastructure/inventory/item-model3d-service.ts:102` — dynamic-expression.

Exact call/query chain:
```ts
fetch(`${base}/api/v1/items/model3d`, {
      method: 'POST',
      credentials: 'include',
      headers: { Accept: 'application/json', 'content-type': 'application/json' },
      body: JSON.stringify(body),
    })
```

Enclosing operation: `src/infrastructure/inventory/item-model3d-service.ts:92`; complete request/default/result/error logic is in the declarations below and the snapshot.
### fetch: requestUrl

`src/infrastructure/inventory/item-thumbnail-service.ts:161` — dynamic-expression.

Exact call/query chain:
```ts
fetch(requestUrl, {
      method: 'POST',
      credentials: 'include',
      headers: { Accept: 'application/json', 'content-type': 'application/json' },
      body: JSON.stringify(body),
    })
```

Enclosing operation: `src/infrastructure/inventory/item-thumbnail-service.ts:149`; complete request/default/result/error logic is in the declarations below and the snapshot.

## Complete public declarations and facade operation contracts

### src/infrastructure/inventory/host-inventory-adapter.ts:10

```ts
export type HostInventoryAdapter = HostInventoryPorts & {
  readonly transport: 'host';
  readonly ops: typeof HOST_INVENTORY_OPS;
};
```

### src/infrastructure/inventory/host-inventory-adapter.ts:15

```ts
export function createHostInventoryAdapter(ports: HostInventoryPorts): HostInventoryAdapter {
  return {
    transport: 'host',
    ops: HOST_INVENTORY_OPS,
    getOwnedInventory: (actorId, characterId) => ports.getOwnedInventory(actorId, characterId),
    putOwnedInventory: (actorId, characterId, inventory) =>
      ports.putOwnedInventory(actorId, characterId, inventory),
    listCatalog: (actorId, options) => ports.listCatalog(actorId, options),
    createDefinition: (actorId, draft) => ports.createDefinition(actorId, draft),
  };
}
```

### src/infrastructure/inventory/host-inventory-ports.contract.ts:9

```ts
export type HostInventoryResult<T> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly error: string };
```

### src/infrastructure/inventory/host-inventory-ports.contract.ts:13

```ts
export type HostInventoryStateRecord = {
  readonly characterId: string;
  readonly schemaVersion: number;
  readonly inventory: Readonly<Record<string, unknown>>;
  readonly updatedAt: string;
};
```

### src/infrastructure/inventory/host-inventory-ports.contract.ts:20

```ts
export type HostInventoryDefinitionRecord = {
  readonly id: string;
  readonly publicId: string;
  readonly origin: 'standard' | 'personal' | 'world';
  readonly ownerUserId: string | null;
  readonly worldProfileId: string | null;
  readonly status: 'active' | 'archived';
  readonly name: string;
  readonly payload: Readonly<Record<string, unknown>>;
};
```

### src/infrastructure/inventory/host-inventory-ports.contract.ts:31

```ts
export type HostInventoryDefinitionDraft = {
  readonly name?: unknown;
  readonly origin?: unknown;
  readonly worldProfileId?: unknown;
  readonly payload?: unknown;
};
```

### src/infrastructure/inventory/host-inventory-ports.contract.ts:38

```ts
export type HostInventoryPorts = {
  readonly getOwnedInventory: (
    actorId: string,
    characterId: string,
  ) => Promise<HostInventoryResult<HostInventoryStateRecord | null>>;
  readonly putOwnedInventory: (
    actorId: string,
    characterId: string,
    inventory: unknown,
  ) => Promise<HostInventoryResult<HostInventoryStateRecord>>;
  readonly listCatalog: (
    actorId: string,
    options?: {
      readonly worldProfileId?: string | null;
      readonly query?: string;
      readonly includeArchived?: boolean;
      readonly origins?: readonly ('standard' | 'personal' | 'world')[];
    },
  ) => Promise<HostInventoryResult<readonly HostInventoryDefinitionRecord[]>>;
  readonly createDefinition: (
    actorId: string,
    draft: HostInventoryDefinitionDraft,
  ) => Promise<HostInventoryResult<HostInventoryDefinitionRecord>>;
};
```

### src/infrastructure/inventory/host-inventory-ports.contract.ts:63

```ts
export const HOST_INVENTORY_OPS = [
  'getOwnedInventory',
  'putOwnedInventory',
  'listCatalog',
  'createDefinition',
] as const;
```

### src/infrastructure/inventory/inventory-persistence.ts:32

```ts
export interface CharacterInventoryRead {
  state: InventoryState;
  authoritativeV2: boolean;
  legacyFallback: boolean;
}
```

### src/infrastructure/inventory/inventory-persistence.ts:38

```ts
export function readCharacterInventory(
  dto: Pick<CharacterDto, 'inventory' | 'inventory_v2' | 'inventory_schema_version'>,
): CharacterInventoryRead {
  if (dto.inventory_schema_version === 2 && isInventoryV2State(dto.inventory_v2)) {
    return {
      state: migrateLegacyEquipmentSlots(dto.inventory_v2),
      authoritativeV2: true,
      legacyFallback: false,
    };
  }

  if (dto.inventory_schema_version === 2) {
    console.warn(
      '[inventory-v2] inventory_schema_version=2 but inventory_v2 payload is invalid; falling back to legacy ItemDto[] without overwriting.',
    );
  }

  const migrated = migrateLegacyInventory(dto.inventory as ItemDto[] | undefined);
  return {
    state: migrated.state,
    authoritativeV2: false,
    legacyFallback: true,
  };
}
```

### src/infrastructure/inventory/inventory-persistence.ts:63

```ts
export async function assertWritableInventoryV2(
  state: unknown,
  characterId: string | null,
): Promise<InventoryState> {
  if (!isHostLibraryEnabled()) {
    throw new Error('Host-Anmeldung nicht konfiguriert (VITE_SAGATREE_HOST_AUTH_URL fehlt).');
  }
  return catalogAssertWritableInventoryV2(state, characterId);
}
```

### src/infrastructure/inventory/inventory-persistence.ts:73

```ts
export async function persistMigratedInventory(
  characterId: string,
  migration: LegacyMigrationResult,
): Promise<InventoryState> {
  if (!isHostLibraryEnabled()) {
    throw new Error('Host-Anmeldung nicht konfiguriert (VITE_SAGATREE_HOST_AUTH_URL fehlt).');
  }

  const fingerprintToId = new Map<string, string>();
  for (const draft of migration.personalDrafts) {
    const stableId = await ensurePersonalDefinition(draft);
    fingerprintToId.set(draft.fingerprint, stableId);
  }

  const bound = bindPendingDefinitions(migration.state, fingerprintToId);

  const current = await fetchHostLibraryCharacter(characterId);
  const sheet = { ...(current.sheet ?? {}) } as Record<string, unknown>;
  const schemaVersion =
    typeof sheet.inventory_schema_version === 'number' ? sheet.inventory_schema_version : 1;
  if (schemaVersion !== 1) {
    throw new Error(
      'Inventar-Migration kollidierte mit einer anderen Speicherung. Bitte erneut versuchen.',
    );
  }

  const nextSheet = {
    ...sheet,
    inventory_v2: bound,
    inventory_schema_version: 2,
  };

  await updateHostLibraryCharacter(characterId, { sheet: nextSheet });

  return bound;
}
```

### src/infrastructure/inventory/inventory-persistence.ts:136

```ts
export function migrationDefinitionId(fingerprint: string): string {
  return `personal:mig-${fnv1aHex(fingerprint, 32)}`;
}
```

### src/infrastructure/inventory/item-catalog-service.ts:50

```ts
export type ForkDefinitionTarget =
  | { scope: 'personal' }
  | { scope: 'world'; worldProfileId: string };
```

### src/infrastructure/inventory/item-catalog-service.ts:55

```ts
export type ItemDefinitionDraft = ItemDefinitionWriteDraft;
```

### src/infrastructure/inventory/item-catalog-service.ts:125

```ts
export async function resolveEffectiveWorldProfileId(characterId: string): Promise<string | null> {
  assertHost();
  const trimmed = characterId.trim();
  if (!trimmed) return null;

  const row = await fetchHostLibraryCharacter(trimmed);
  const sheet = isRecord(row.sheet) ? row.sheet : {};
  const characterWorldRaw =
    (typeof sheet.world_profile_id === 'string' ? sheet.world_profile_id : null) ??
    (typeof sheet.worldProfileId === 'string' ? sheet.worldProfileId : null);

  let adventureWorldProfileId: string | null = null;
  const arcs = await fetchHostLibraryAdventureArcs(trimmed);
  for (const arc of arcs) {
    if (!isRecord(arc)) continue;
    if (arc.status !== 'active' && arc.status !== undefined) continue;
    const projectId = typeof arc.project_id === 'string' ? arc.project_id : '';
    if (!projectId) continue;
    try {
      const project = await projectService.getProjectById(projectId);
      if (project.worldProfileId) {
        adventureWorldProfileId = project.worldProfileId;
        break;
      }
    } catch {
      /* ignore missing project */
    }
  }

  return resolveEffectiveWorldProfileIdFromBinding({
    adventureWorldProfileId,
    characterWorldProfileId: typeof characterWorldRaw === 'string' ? characterWorldRaw : null,
  });
}
```

### src/infrastructure/inventory/item-catalog-service.ts:172

```ts
export interface CharacterItemCatalog {
  effectiveWorldProfileId: string | null;
  addable: ItemDefinition[];
  lookup: ItemDefinitionLookup;
  records: CatalogDefinitionRecord[];
}
```

### src/infrastructure/inventory/item-catalog-service.ts:179

```ts
export interface LibraryItemCatalog {
  definitions: ItemDefinition[];
  persistedRecords: CatalogDefinitionRecord[];
}
```

### src/infrastructure/inventory/item-catalog-service.ts:184

```ts
export async function loadCharacterItemCatalog(
  characterId: string | null,
  userId: string,
): Promise<CharacterItemCatalog> {
  assertHost();
  const effectiveWorldProfileId = characterId ? await resolveEffectiveWorldProfileId(characterId) : null;
  const records = await listCatalogRecordsForEffectiveWorld(effectiveWorldProfileId, userId);
  const context = { userId, effectiveWorldProfileId };

  // Host world `modules` parity (#1159): defaults until host exposes modules JSON.
  const modules = null;
  const { config } = getItemCatalogModuleConfig(modules);

  const worldDefinitions = records
    .filter(
      (record) =>
        record.status === 'active' &&
        record.definition.scope === 'world' &&
        isDefinitionVisible(record, context),
    )
    .map((record) => record.definition);

  const personalDefinitions = records
    .filter(
      (record) =>
        record.status === 'active' &&
        record.definition.scope === 'personal' &&
        isDefinitionVisible(record, context),
    )
    .map((record) => record.definition);

  const resolveDefinition = (definitionId: string): ItemDefinition | undefined => {
    const builtin = getBuiltinStandardDefinition(definitionId);
    if (builtin) return builtin;
    const core = getCoreItemDefinition(definitionId);
    if (core) return core;
    const heroModular = getHeroModularItemDefinition(definitionId);
    if (heroModular) return heroModular;
    const match = records.find((record) => record.definition.id === definitionId);
    return match?.definition;
  };

  const composed = composeCharacterInventoryAddCatalog({
    effectiveWorldProfileId,
    config,
    coreDefinitions: listCoreItemDefinitions(),
    resolveDefinition,
    worldDefinitions,
    personalDefinitions,
  });

  const baseLookup = createDefinitionLookup(records, context);
  const lookup: ItemDefinitionLookup = (definitionId) =>
    baseLookup(definitionId) ?? getBuiltinStandardDefinition(definitionId) ?? getHeroModularItemDefinition(definitionId);

  return {
    effectiveWorldProfileId,
    addable: [...composed.definitions, ...listHeroModularItemDefinitions()],
    lookup,
    records,
  };
}
```

### src/infrastructure/inventory/item-catalog-service.ts:247

```ts
export async function loadLibraryItemCatalog(): Promise<LibraryItemCatalog> {
  assertHost();
  const persistedRecords = await fetchHostItemRecords();
  const byId = new Map<string, ItemDefinition>();

  for (const definition of listCoreItemDefinitions()) {
    byId.set(definition.id, withCatalogPublicId(normalizeItemDefinition(definition)));
  }
  for (const definition of listBuiltinStandardDefinitions()) {
    byId.set(definition.id, withCatalogPublicId(normalizeItemDefinition(definition)));
  }
  for (const record of persistedRecords) {
    if (record.status !== 'active') continue;
    const normalized = normalizeItemDefinition(record.definition);
    byId.set(
      record.definition.id,
      record.publicId ? { ...normalized, publicId: record.publicId } : normalized,
    );
  }

  const definitions = [...byId.values()].sort(compareLibraryItemDefinitions);
  return { definitions, persistedRecords };
}
```

### src/infrastructure/inventory/item-catalog-service.ts:271

```ts
export async function loadWorldProfileItemCatalog(
  worldProfileId: string,
): Promise<CatalogDefinitionRecord[]> {
  assertHost();
  const wid = worldProfileId.trim();
  if (!wid) return [];
  // CUT-06b: host world-scoped list including archived; ACL fail-closed (403).
  return fetchHostItemRecords({
    worldProfileId: wid,
    includeArchived: true,
    origins: ['world'],
  });
}
```

### src/infrastructure/inventory/item-catalog-service.ts:285

```ts
export async function getItemDefinitionById(definitionId: string): Promise<{
  definition: ItemDefinition;
  record: CatalogDefinitionRecord | null;
} | null> {
  assertHost();
  const hostItem = await fetchHostLibraryItem(definitionId);
  const record = mapHostLibraryItemRecord(hostItem);
  if (record) return { definition: record.definition, record };
  const core = getCoreItemDefinition(definitionId);
  if (core) return { definition: withCatalogPublicId(core), record: null };
  const builtin = getBuiltinStandardDefinition(definitionId);
  if (builtin) return { definition: withCatalogPublicId(builtin), record: null };
  return null;
}
```

### src/infrastructure/inventory/item-catalog-service.ts:318

```ts
export async function createPersonalDefinition(
  draft: ItemDefinitionDraft,
): Promise<CatalogDefinitionRecord> {
  assertHost();
  return createHostCatalogDefinition('personal', draft, null);
}
```

### src/infrastructure/inventory/item-catalog-service.ts:325

```ts
export async function createWorldDefinition(
  worldProfileId: string,
  draft: ItemDefinitionDraft,
): Promise<CatalogDefinitionRecord> {
  assertHost();
  return createHostCatalogDefinition('world', draft, worldProfileId);
}
```

### src/infrastructure/inventory/item-catalog-service.ts:333

```ts
export async function updateDefinition(
  definitionId: string,
  draft: ItemDefinitionDraft,
): Promise<CatalogDefinitionRecord> {
  assertHost();
  const payload = toDefinitionPayload({
    ...draft,
    id: definitionId,
    scope: 'personal',
  });
  const updated = await updateHostLibraryItem(definitionId, {
    name: draft.name,
    payload,
  });
  const record = mapHostLibraryItemRecord(updated);
  if (!record) throw new Error('Host-Item speichern: ungültige Antwort');
  return record;
}
```

### src/infrastructure/inventory/item-catalog-service.ts:352

```ts
export async function archiveDefinition(definitionId: string): Promise<CatalogDefinitionRecord> {
  assertHost();
  const archived = await archiveHostLibraryItem(definitionId);
  const record = mapHostLibraryItemRecord(archived);
  if (!record) throw new Error('Host-Item archivieren: ungültige Antwort');
  return record;
}
```

### src/infrastructure/inventory/item-catalog-service.ts:360

```ts
export async function restoreDefinition(definitionId: string): Promise<CatalogDefinitionRecord> {
  assertHost();
  const restored = await restoreHostLibraryItem(definitionId);
  const record = mapHostLibraryItemRecord(restored);
  if (!record) throw new Error('Host-Item wiederherstellen: ungültige Antwort');
  return record;
}
```

### src/infrastructure/inventory/item-catalog-service.ts:368

```ts
export async function forkDefinition(
  sourceDefinitionId: string,
  target: ForkDefinitionTarget,
): Promise<CatalogDefinitionRecord> {
  assertHost();
  const origin = target.scope === 'world' ? 'world' : 'personal';
  const worldProfileId = target.scope === 'world' ? target.worldProfileId : null;
  const localSource =
    getCoreItemDefinition(sourceDefinitionId) ?? getBuiltinStandardDefinition(sourceDefinitionId);
  if (localSource) {
    const draft = buildForkedItemDefinitionDraft(localSource, origin);
    return createHostCatalogDefinition(origin, draft, worldProfileId);
  }
  const forked = await forkHostLibraryItem(sourceDefinitionId, {
    origin,
    worldProfileId,
  });
  const record = mapHostLibraryItemRecord(forked);
  if (!record) throw new Error('Host-Item forken: ungültige Antwort');
  return record;
}
```

### src/infrastructure/inventory/item-catalog-service.ts:394

```ts
export async function assertWritableInventoryV2(
  state: unknown,
  characterId: string | null,
): Promise<InventoryState> {
  assertHost();
  if (!isInventoryV2State(state)) {
    throw new Error('Inventar-Zustand ist ungültig.');
  }
  const definitionIds = new Set(
    Object.values(state.instances).map((instance) => instance.definitionId),
  );
  if (definitionIds.size === 0) return state;

  const userId = await getAuthenticatedUserId();
  const effectiveWorldProfileId = characterId
    ? await resolveEffectiveWorldProfileId(characterId)
    : null;
  const catalog = await listCatalogRecordsForEffectiveWorld(effectiveWorldProfileId, userId);
  const visible = new Set(catalog.map((record) => record.definition.id));
  // Builtin-standard ids resolve locally (#137/#143). Owned pack instances must
  // remain writable after the world excludes them from the add-catalog.
  const missing = [...definitionIds].filter((id) => {
    if (visible.has(id)) return false;
    return getBuiltinStandardDefinition(id) === undefined;
  });
  if (missing.length > 0) {
    throw new Error(
      `Unbekannte oder nicht sichtbare Gegenstandsdefinitionen: ${missing.slice(0, 5).join(', ')}`,
    );
  }
  return state;
}
```

### src/infrastructure/inventory/item-catalog.persistence.ts:16

```ts
export type PersistedDefinitionScope = 'world' | 'personal';
```

### src/infrastructure/inventory/item-catalog.persistence.ts:19

```ts
export interface ItemDefinitionDto {
  id: string;
  public_id?: string | null;
  scope: PersistedDefinitionScope;
  world_profile_id: string | null;
  owner_user_id: string;
  payload: unknown;
  status: CatalogDefinitionStatus;
  created_at: string;
  updated_at: string;
}
```

### src/infrastructure/inventory/item-catalog.persistence.ts:32

```ts
export const ITEM_DEFINITION_COLUMNS =
  'id, public_id, scope, world_profile_id, owner_user_id, payload, status, created_at, updated_at';
```

### src/infrastructure/inventory/item-catalog.persistence.ts:43

```ts
export function mapDefinitionRow(dto: ItemDefinitionDto): CatalogDefinitionRecord | null {
  const definition = parseItemDefinition(dto.id, dto.scope, dto.payload);
  if (!definition) return null;
  const publicId =
    typeof dto.public_id === 'string' && dto.public_id.trim()
      ? dto.public_id.trim().toUpperCase()
      : null;
  return {
    definition: publicId ? { ...definition, publicId } : definition,
    status: dto.status === 'archived' ? 'archived' : 'active',
    publicId,
    worldProfileId: dto.world_profile_id,
    ownerUserId: dto.owner_user_id,
  };
}
```

### src/infrastructure/inventory/item-catalog.persistence.ts:66

```ts
export function toDefinitionPayload(definition: ItemDefinition): Record<string, unknown> {
  const { id: _id, scope: _scope, publicId: _publicId, ...payload } = definition;
  return {
    ...payload,
    payloadVersion: ITEM_DEFINITION_PAYLOAD_VERSION,
  };
}
```

### src/infrastructure/inventory/item-model3d-service.ts:20

```ts
export type ItemModel3dJobUiStatus =
  | 'idle'
  | 'waiting'
  | 'generating'
  | 'succeeded'
  | 'failed'
  | 'canceled';
```

### src/infrastructure/inventory/item-model3d-service.ts:28

```ts
export interface ItemModel3dConfig {
  meshyConfigured: boolean;
  maxBytes: number;
  allowedMime: readonly string[];
}
```

### src/infrastructure/inventory/item-model3d-service.ts:34

```ts
export interface ItemModel3dUploadResult {
  model3d: string;
  signedUrl: string;
  mime: ItemModel3dMime;
  byteSize: number;
}
```

### src/infrastructure/inventory/item-model3d-service.ts:41

```ts
export interface ItemModel3dJobSnapshot {
  jobId: string;
  jobStatus: ItemModel3dJobUiStatus;
  progress: number;
  errorMessage?: string;
  model3d?: string;
  signedUrl?: string;
}
```

### src/infrastructure/inventory/item-model3d-service.ts:146

```ts
export async function validateModel3dFileClient(file: File): Promise<ItemModel3dMime> {
  if (file.size > ITEM_MODEL3D_MAX_BYTES) {
    throw new Error('Datei zu groß (max. 50 MB).');
  }
  const nameOk = file.name.toLowerCase().endsWith('.glb');
  const mimeOk = isAllowedItemModel3dMime(file.type) || file.type === '' || nameOk;
  if (!mimeOk) {
    throw new Error('Nur GLB-Dateien sind erlaubt.');
  }
  const magic = await readFileMagic(file);
  if (!sniffItemModel3dGlb(magic)) {
    throw new Error('Datei ist kein gültiges GLB (glTF Binary).');
  }
  return ITEM_MODEL3D_MIME;
}
```

### src/infrastructure/inventory/item-model3d-service.ts:290

```ts
export const itemModel3dService = new ItemModel3dService();
```

### src/infrastructure/inventory/item-thumbnail-service.ts:19

```ts
export type PrepareItemThumbnailOptions = {
  readonly alreadyOptimized?: boolean;
  readonly signal?: AbortSignal;
};
```

### src/infrastructure/inventory/item-thumbnail-service.ts:28

```ts
export async function prepareItemThumbnailFile(
  file: File,
  signal?: AbortSignal,
): Promise<File> {
  const mime = validateThumbnailFileClient(file);
  const { optimizeMedia } = await import('../media/optimizer');
  let optimizedBytes: Uint8Array | undefined;
  const result = await optimizeMedia({
    kind: 'image',
    profileId: 'item-thumbnail',
    mimeType: mime,
    byteSize: file.size,
    bytes: file,
    signal,
    onOptimizedBytes: (bytes) => {
      optimizedBytes = bytes;
    },
  });

  if (result.status === 'unchanged') {
    return file;
  }

  if (result.status === 'optimized') {
    if (!optimizedBytes || optimizedBytes.byteLength === 0) {
      throw new Error('Thumbnail-Optimierung lieferte keine Bytes (kein stilles Original).');
    }
    if (!isAllowedItemThumbnailMime(result.outputMimeType)) {
      throw new Error(`Optimiertes MIME ${result.outputMimeType} ist nicht erlaubt.`);
    }
    const copy = new Uint8Array(optimizedBytes.byteLength);
    copy.set(optimizedBytes);
    const base = file.name.replace(/\.[^.]+$/, '') || 'thumbnail';
    const ext =
      result.outputMimeType === 'image/webp'
        ? 'webp'
        : result.outputMimeType === 'image/png'
          ? 'png'
          : 'jpg';
    return new File([copy], `${base}.${ext}`, { type: result.outputMimeType });
  }

  if (result.status === 'aborted') {
    throw new Error(result.message || 'Thumbnail-Optimierung abgebrochen.');
  }

  const message =
    'message' in result && typeof result.message === 'string'
      ? result.message
      : 'Thumbnail-Optimierung fehlgeschlagen.';
  throw new Error(message);
}
```

### src/infrastructure/inventory/item-thumbnail-service.ts:81

```ts
export type ItemThumbnailJobUiStatus =
  | 'idle'
  | 'waiting'
  | 'generating'
  | 'succeeded'
  | 'failed'
  | 'canceled';
```

### src/infrastructure/inventory/item-thumbnail-service.ts:89

```ts
export interface ItemThumbnailConfig {
  meshyConfigured: boolean;
  maxBytes: number;
  allowedMime: readonly string[];
}
```

### src/infrastructure/inventory/item-thumbnail-service.ts:95

```ts
export interface ItemThumbnailUploadResult {
  assetKey: string;
  signedUrl: string;
  mime: ItemThumbnailMime;
  byteSize: number;
}
```

### src/infrastructure/inventory/item-thumbnail-service.ts:102

```ts
export interface ItemThumbnailJobSnapshot {
  jobId: string;
  jobStatus: ItemThumbnailJobUiStatus;
  progress: number;
  errorMessage?: string;
  assetKey?: string;
  signedUrl?: string;
}
```

### src/infrastructure/inventory/item-thumbnail-service.ts:200

```ts
export function validateThumbnailFileClient(file: File): ItemThumbnailMime {
  if (!isAllowedItemThumbnailMime(file.type)) {
    throw new Error('Nur PNG, JPEG oder WebP sind erlaubt.');
  }
  if (file.size > ITEM_THUMBNAIL_MAX_BYTES) {
    throw new Error('Datei zu groß (max. 10 MB).');
  }
  return file.type;
}
```

### src/infrastructure/inventory/item-thumbnail-service.ts:347

```ts
export const itemThumbnailService = new ItemThumbnailService();
```


## Remaining backend helper operations

### src/infrastructure/inventory/inventory-persistence.ts:110

```ts
async function ensurePersonalDefinition(draft: MigratedPersonalDefinitionDraft): Promise<string> {
  const id = migrationDefinitionId(draft.fingerprint);
  const existing = await fetchHostLibraryItem(id);
  if (existing) return id;

  await getAuthenticatedUserId();
  const payload = toDefinitionPayload({
    ...toItemDefinitionDraft(draft),
    id,
    scope: 'personal',
  });

  const created = await createHostLibraryItem({
    name: draft.name,
    origin: 'personal',
    worldProfileId: null,
    payload,
  });
  if (!created || typeof created !== 'object') {
    throw new Error('Persönliche Definition konnte nicht angelegt werden.');
  }
  const row = created as Record<string, unknown>;
  const newId = typeof row.id === 'string' ? row.id : id;
  return newId;
}
```

### src/infrastructure/inventory/item-model3d-service.ts:92

```ts
async function invokeHost(body: Record<string, unknown>): Promise<FunctionResponse> {
  if (!isHostLibraryEnabled()) {
    return { status: 'error', message: '3D-Modell-Dienst nicht erreichbar.' };
  }
  const base = getHostAuthBaseUrl()?.replace(/\/$/, '') ?? '';
  if (!base) {
    return { status: 'error', message: '3D-Modell-Dienst nicht erreichbar.' };
  }
  let response: Response;
  try {
    response = await fetch(`${base}/api/v1/items/model3d`, {
      method: 'POST',
      credentials: 'include',
      headers: { Accept: 'application/json', 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });
  } catch {
    return { status: 'error', message: '3D-Modell-Dienst nicht erreichbar.' };
  }
  let data: unknown;
  try {
    data = await response.json();
  } catch {
    return { status: 'error', message: '3D-Modell-Dienst nicht erreichbar.' };
  }
  return parseResponse(data);
}
```

### src/infrastructure/inventory/item-thumbnail-service.ts:149

```ts
async function invokeHost(body: Record<string, unknown>): Promise<FunctionResponse> {
  if (!isHostLibraryEnabled()) {
    return { status: 'error', message: 'Thumbnail-Dienst nicht erreichbar.' };
  }
  const base = getHostAuthBaseUrl();
  if (base === null) {
    return { status: 'error', message: 'Thumbnail-Dienst nicht erreichbar.' };
  }
  const requestUrl =
    base === '' ? '/api/v1/items/thumbnail' : `${base}/api/v1/items/thumbnail`;
  let response: Response;
  try {
    response = await fetch(requestUrl, {
      method: 'POST',
      credentials: 'include',
      headers: { Accept: 'application/json', 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });
  } catch {
    return { status: 'error', message: 'Thumbnail-Dienst nicht erreichbar.' };
  }
  let data: unknown;
  try {
    data = await response.json();
  } catch {
    return { status: 'error', message: 'Thumbnail-Dienst nicht erreichbar.' };
  }
  return parseResponse(data);
}
```


## Verification source manifest

| Path | SHA-256 |
|---|---|
| `src/domains/character/avatar/base-body-contract.ts` | `d2715d053f03ebe68a72cc2c96ce3911af07d11ee82d09f58d9eaeb8c4234333` |
| `src/domains/character/avatar/creator-style-catalog.ts` | `4bb6a399f518a7b4c8e9debe954f18428ac612a3ccebf71987aab729c0c07a37` |
| `src/domains/character/avatar/creator-style-contract.ts` | `24747032a4fbf250ed426b1fcd8b6ee0580d535c4249678d11a0500569324076` |
| `src/domains/character/avatar/equipment-visual-contract.ts` | `fe87ab08eee117b3dbaa88cc03cd8fa4221b6b5e809a519c5da88223e411bcce` |
| `src/domains/character/avatar/face-anchor-contract.ts` | `e302f0b6ab5827217a8bd30aa0a77fa8b0147c429b32a48b15c312f4cd778b5a` |
| `src/domains/character/avatar/fit-range-contract.ts` | `a81ded1d49b3b35da6e0efe4f68bf3c4bbc822d382612da141741734fb622775` |
| `src/domains/character/avatar/inventory-avatar-bridge.ts` | `5539751173395591eac645ff6db40abb4329bb759886519d818d86dd644f4f84` |
| `src/domains/character/avatar/modular-wardrobe-contract.ts` | `3001181117357ac5f2a21c05a5c4604c4dddbb9873091c8ba2e94f085e432021` |
| `src/domains/character/avatar/morph-contract.ts` | `5b630c4d4cd2017b12102827785bcec22a909957d448c613008dffc1a6e0668b` |
| `src/domains/character/avatar/morph-sculptor-catalog.ts` | `d2b14ffaff9c449d8347dd32fd2a758e633d885f74926e383c5d5cead2491749` |
| `src/domains/character/avatar/piercing-contract.ts` | `620a108c2b0ecbf63ba885d593690065bf00e2e1ec72cb18830f6b39653ee455` |
| `src/domains/character/avatar/rig-contract.ts` | `8fdf89af0d124517928f96b037d865833c2636911cc67590fa684a5a3104bcbb` |
| `src/domains/character/domain/character.entity.ts` | `2c6031358c3628cb43a7d2b1c26937a2b09751e5f1b88942c545a14459a8e0e4` |
| `src/domains/character/domain/sagatree-profile.entity.ts` | `9f8865fb212aa85ab894613996fdc37eab3056544528f76dd0784af825f67ec4` |
| `src/domains/character/inventory-v2/catalog.ts` | `60d8dcc83bf535993ce4e7a515db45dc1326e238a6d7405eb02f937b994a4ed9` |
| `src/domains/character/inventory-v2/core-catalog.ts` | `9af9481e0768ba85b95aad21926f1ac132e461fcf43b0a00dea9fe1ef300452b` |
| `src/domains/character/inventory-v2/hero-modular-catalog.ts` | `5090f310d58536d13db0bd9040283fc28baae5fb91180f3837af3d58b3043975` |
| `src/domains/character/inventory-v2/index.ts` | `19057539453468dd0a36440cadb39cfcd4b3879f817da4a2da747bf5069a0764` |
| `src/domains/character/inventory-v2/migrate-legacy.ts` | `f0a0058affc819a4a5ce6cead392567b872584a86de661ad0c2b2bf4974f41b6` |
| `src/domains/character/inventory-v2/operations.ts` | `a2e704b8a6c9d0f734d0c2f8db4fd5fcd7f419ddf2468ad7ac210d5c4d5c62d9` |
| `src/domains/character/inventory-v2/primitives.ts` | `7b86d9aadbc7c89dca6633dce3ad034d6981193b0000de644a1b99942af52143` |
| `src/domains/character/inventory-v2/state.ts` | `ae78277b9feed71056ce0b42132456fd42665ad3998fd347b09f0f444fb2026d` |
| `src/domains/character/inventory-v2/types.ts` | `24e3be0b0c5937966984f8585686c09dc93767e7c00fc4af24f0b0377b972cd5` |
| `src/domains/character/inventory-v2/validation.ts` | `5bbaf60a343688c5fe13c5a3a152c1cb818cb748f29aeb25014498c1ca8ead02` |
| `src/domains/items/assets.ts` | `531258cd09a5e29affafb2d52d7154400cd17a19a7e4a0e1f05dffa26461ae24` |
| `src/domains/items/definition.ts` | `d32629e228c9fc2644fed22dead05cbfa3f3137b7c01175fb80ca43b29dc9c17` |
| `src/domains/items/fork.ts` | `6440d39ce6dd7b350936e7683b31094b5699c16d8375c8b53758053394660e38` |
| `src/domains/items/icon-assets.ts` | `afa9813b79e9cbd36e56c0ab1b378a07e055f531cac8091ccdb93f45230c0079` |
| `src/domains/items/index.ts` | `554c17a0e8e0674e038f7653823490e6fd10295c75ce27e371b6606991dc23d1` |
| `src/domains/items/library-query.ts` | `57f4db7917e453ce007afac8b34a32d821f254d0673e33f01f9ff10b71642580` |
| `src/domains/items/model3d-assets.ts` | `389043b61b7b9cea94ccc7e2c14a871b6e755d3bf428a205b3a3a278fe5fef2c` |
| `src/domains/items/normalize.ts` | `fb2f502996447402758c8258e29d042eaacd8f65e9f2603482c0210ebc1d8d04` |
| `src/domains/items/pack.ts` | `3214e2a3cbe1db088fb0eaca3d52503911f3c3601c6b01ed08bb75ef2707d975` |
| `src/domains/items/packs/build-standard-item.ts` | `2a1e5d1be8c243ca648cc0d93a182cddaac5fb95f1b69bfcd16defeca9e19127` |
| `src/domains/items/packs/contemporary-basic.ts` | `784cedfa4648b1e8392efdb96b5323c0b56f27439ca6b987e97e2704cfbefffe` |
| `src/domains/items/packs/context-packs.ts` | `768e1cf834ea03ecb0b6b3e2335da8e4356682da34bf045df5ba18a1dd9df6fb` |
| `src/domains/items/packs/core-snapshots.ts` | `2d57884388dd3e79b8e181173f37ca8e29c1489b87129d6d582af3c2b4af42f4` |
| `src/domains/items/packs/fantasy-basic.ts` | `afc389722e734df2bfe7d756387eb221a2d7137c4d9acea0244c291c436e43d5` |
| `src/domains/items/packs/index.ts` | `6c3277a688e4efe73ab6c1c3cd18b6707d8e07824d41fc5d30e24cbd581eae29` |
| `src/domains/items/packs/scifi-basic.ts` | `c23c12957c30563e47f98e972d8e3225cc74ddc1e8f714af1001be8c01586be3` |
| `src/domains/items/packs/terra-cona-starter.ts` | `ddc0265da09b611eb87d0c9b661e410cd1c29e357472e9f9a3be057060a4c4d6` |
| `src/domains/items/payload.ts` | `cca377861fecbee054a248d6df16baa630a1cedc496fac0fd34b0dc58e575efc` |
| `src/domains/items/taxonomy.ts` | `bcb214621ad07ec084ad6eae6a3f204a0388a4514d013d31a7ad77e2fd02510b` |
| `src/domains/items/validate.ts` | `9f0ec890c76e5d0207463ded01fe9d007370b374eaed35155003093f30eb6928` |
| `src/domains/items/world-catalog.ts` | `fc39966cc6290f6c59bfdef799cd9e972e7799978299b8fe83a6a8b4b1162941` |
| `src/domains/media/index.ts` | `768ded2d0f0fd1d510d660924e787817673955dbeff021d7de9e0a8d8e38bdec` |
| `src/domains/media/optimization-contract.ts` | `ba9216dab79a9c03f66a16b77dedf1c26d4d00d6ae2693cc5a68919d1647846d` |
| `src/domains/media/optimization-policy.ts` | `6145574bc08d1eb94f54d488ebc1f8bc030c2a956e3e3fd24cb15a7c8e50c5ec` |
| `src/domains/project/contracts/project.types.ts` | `df16159b7839f496da9a0356ded67ef2008761d0f8bda2e6721ac5da82e0ad8a` |
| `src/domains/resource-id/index.ts` | `0ba8da924c8d9d62250e0428d4acfed48b0055205d3e256808a3f6ac4d045c0b` |
| `src/domains/resource-id/public-resource-id.ts` | `6df4fbe9cc3c7c1705ab88c1fba8baea8e7daef9b3869b96dcef8ce1e547a9ca` |
| `src/domains/resource-id/screen-vs-modal.ts` | `3a4b3a3cbfba83eccd410cb08fdbe73c02c9b911effb3ff7918fdf703816ecb1` |
| `src/domains/resource-id/session-routing.ts` | `b36b3a720eedba1fde950205a6a73d876ffb84f00a3d26ec18736747948bc045` |
| `src/domains/rules/sagatree/abilities/catalog.ts` | `862ddd04f83553be069ef79f8384e272d4af5bad305eac7038ed3df12dfea794` |
| `src/domains/rules/sagatree/abilities/index.ts` | `362fdd9d91de45e97e0e639526a3af75683ba6b934f5a81470331b358d6aae01` |
| `src/domains/rules/sagatree/abilities/resolver.ts` | `908255c5ca8416fd624a932f82f7a094c3c57a3f561a42ae3a306664b7585ee9` |
| `src/domains/rules/sagatree/abilities/types.ts` | `0216183e5d2467ffea33798ebe0065149e1f9685bdb96aff38ac4ecd05f1a5d6` |
| `src/domains/rules/sagatree/character-creation/index.ts` | `9e032fe110c4665ec6744e0750d07c57a5d6b083fb292b2bd6441e21db7cdb07` |
| `src/domains/rules/sagatree/items/carry-capacity.ts` | `1ea1910d07cbfcbbe5373a78a9256e79a746273f16a3c2e2e82693f1a17037df` |
| `src/domains/rules/sagatree/items/index.ts` | `ab296a0e5462aecb9c94a1e5b530a1afac2b1556d793c09eab631cad6bd62822` |
| `src/domains/rules/sagatree/items/resource-affordability.ts` | `ed42c8faa66a711bd8c7be240df38530bb2d02fff435d1f3aa200538f9388a09` |
| `src/domains/rules/sagatree/items/tool-rules.ts` | `3026c3797388370309b0ea33d1366969abc05b803654cf99c68c4eff42832f18` |
| `src/domains/rules/sagatree/items/types.ts` | `af76e6a5ebcec4a5e8acc3d3fd6461abfe083065c025080ef0b2ca851fdc6ff2` |
| `src/domains/rules/sagatree/items/validators.ts` | `257732bceab776a0afc34f01340eb7e47a94b5c9d984ebf3fff8e0bb7c8ff543` |
| `src/domains/rules/sagatree/skill-progression/index.ts` | `7b4f5f109d49785497b4639a154b6e3856d58e52421befa7fa0ba0a278967cb7` |
| `src/domains/rules/sagatree/species-trait-options/index.ts` | `b21687494d66c5e5b3e1b791eadf3aa1ecabb9094695768a7961bba8b36730c4` |
| `src/domains/saga/roles.ts` | `e544fa7b1576b974374cd8d1e339aee9ee89f2730f426eb7f46e457f01774a23` |
| `src/domains/session/contracts/session-lifecycle.ts` | `c70eb365aa31906dc8cd8f7a3cc2c5ed1141b5bab8489a1d56ced8a41c1ce5be` |
| `src/infrastructure/character/character.persistence.ts` | `5ed5f363555b9c4a3922507e01a227f74aee706764065641eb27ac9510024bd5` |
| `src/infrastructure/host/host-library-assets-http.ts` | `a0e00943d53279f4679d1257f72bc0f407d6e98e2c9a14edb6fd6d90fa9f954b` |
| `src/infrastructure/host/host-library-http-core.ts` | `f458452461d6472158ea16b2c397196cfd5928eab8566153301e0d137dfce037` |
| `src/infrastructure/host/host-library-http.ts` | `375ba0562ead3f0bf08ef8d1a1728b000fe49b62ff43341bd66ad9c2a102efe9` |
| `src/infrastructure/host/host-library-npcs-http.ts` | `f572ebf558947a638d958108113287b87bdc0a3beb8b0864b16fe8a5f64fffb4` |
| `src/infrastructure/host/host-library-presets-avatars-http.ts` | `cce953554c01e253b066d7eeb8ace9e8017f24b8d61ac6ec02b0f8e7623d775f` |
| `src/infrastructure/host/host-project-http.ts` | `7c82794e233e9cc3fef618b44d85ae98908bb514366bf21e0f3597c7cc0ffb0a` |
| `src/infrastructure/host/host-session-http.ts` | `f0e603ecf93151669c7b809cb63aea3d0a98ed2ca17ae8f2768a5444bb9cab56` |
| `src/infrastructure/inventory/host-inventory-adapter.ts` | `705ee213e4ffa49ea7b0d89583a01b5ae78bcd6a990464dd5104d88abc83b6b2` |
| `src/infrastructure/inventory/host-inventory-ports.contract.ts` | `cca3f64ca3e2aead63b30f1c4b62aeae27cdf9dbd41f6f7791294f8d722cb915` |
| `src/infrastructure/inventory/inventory-persistence.ts` | `5f2a560d1538ab72f24fb4a6742709444b8a0a13a26cc0a301b735569cc958b8` |
| `src/infrastructure/inventory/item-catalog-service.ts` | `736b6c08aba7a76c02cf2528f108d3faa718c0a962e6c21e5377c072db010f32` |
| `src/infrastructure/inventory/item-catalog.persistence.ts` | `a68903ba909af8030e81d28555a65798800c9a32a790a4281e96f52b1550c566` |
| `src/infrastructure/inventory/item-model3d-service.ts` | `78ea9163f36e15ce80fa6fb6da215f097c88b46d9bcae3bc78e5e3652d71cfe7` |
| `src/infrastructure/inventory/item-thumbnail-service.ts` | `5725377b8fcb3ff8b95ecaab949c561aab4837fe7d5b966c305a9c6ca9eb6a2f` |
| `src/infrastructure/media/optimizer/engines/audio/index.ts` | `7585190a705085692bff0896e08b4d78f791895b47e24d57deeaaa10bb669d4e` |
| `src/infrastructure/media/optimizer/engines/image/image.worker.ts` | `d34793b4de682556d9306194cfbcd05fdafdf215da25393f955d2669c7499276` |
| `src/infrastructure/media/optimizer/engines/image/index.ts` | `4944001b7e0f7784d487da2e60d06d845aa564e9ddd7516ff50633af1591a322` |
| `src/infrastructure/media/optimizer/engines/image/optimize-image.ts` | `bf73e826651227f704aff5ed584546a087f22f26c68a4c45ba918dfefbe7ce3e` |
| `src/infrastructure/media/optimizer/engines/image/raster-decode.ts` | `8ba5eda07565b10d1fb3d4090d068d12b1415399088c6c6b4a2aadc3fe4d290c` |
| `src/infrastructure/media/optimizer/engines/image/resource-limits.ts` | `1178fc226c85aee4f4989a7bd650d0b9830b37657c7499c1cec174b4aa9af364` |
| `src/infrastructure/media/optimizer/engines/image/types.ts` | `501095579c8bf1cc3af3a93147f4ab9fe1f280909c02e759d3d95c0f7151d45d` |
| `src/infrastructure/media/optimizer/engines/image/webp-budget.ts` | `7e7a1669b42c38b713f35952517260a61ca636cc6f84f29c76b949e3bcc2f70c` |
| `src/infrastructure/media/optimizer/engines/image/webp-worker-client.ts` | `718b74e3146c6723862f0a4639eb5b7905a35f70a8c0e3c6e33d530a4ef80b84` |
| `src/infrastructure/media/optimizer/engines/model3d/index.ts` | `bcc13ca0c9f7bfa1a68e6c893509b21e682fe2c44732945fba85215042ac6d62` |
| `src/infrastructure/media/optimizer/engines/video/index.ts` | `d8c6aaaabb2ad762d4c15f9ef4aa9bc016f5968b2512cfe52f71cb09655dd842` |
| `src/infrastructure/media/optimizer/index.ts` | `c1b162af47239195707de742a8991bea14d85f2238108968613c3bad3d91cf02` |
| `src/infrastructure/media/optimizer/media-optimizer.ts` | `7d58424f12b7855ccb3c0153270628850e03afc15c285b1fc2b47218918255d9` |
| `src/infrastructure/project/project-member-service.ts` | `40fc648e091c11dcdcf4535747d9db0cd6dc5da9e475663c3ff60dff9a53e594` |
| `src/infrastructure/project/project-service.ts` | `77882fa2667494b9a9cf50498418a31da37b33bf1d2472a9725f017f00778527` |
| `src/lib/authenticatedUser.ts` | `1f43db6ca10752b282e52649876cac78400672cfb998ec41a3ee77c23e93617b` |
| `src/lib/hostAuthBridge.ts` | `83145595ddfda4a835910eda38614cf05fcec6a024bc1d63a67a345cbcb13e0f` |
| `src/lib/localAdmin.ts` | `103feaea892b0582022557ff81cef61105f3d9ed4eb421a20d8b0b415c2de498` |
| `src/lib/networkTimeout.ts` | `835466d4cd28abcdd579116b13a14e23b50f7308cd1e9aedf114d851f6aef851` |
| `src/lib/supabase.ts` | `839e17a14a542d976711340a32179c445c0ac170df628b6adbd21e1e289e195d` |

