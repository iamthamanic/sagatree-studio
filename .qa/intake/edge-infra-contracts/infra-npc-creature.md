# Infrastructure contract: npc-creature

**Status: SPEC; current branch source verified.** Implementation issue: **#806**.

Source baseline: `3c6c97bdeac822b8c4d1489ec4b1ef5825d6f248`. **Live backend verified: false. Successor parity verified: false.** Required acceptance tests below are specifications, not executed test results. No architecture gate is approved by this contract.

Exact AST snapshot: [infra-npc-creature.json](source-contracts/infra-npc-creature.json) (SHA-256 `82e29a16f115717dae303db79c7582d0b3f94edaca1caed1f15d9086fbb088a8`). The snapshot includes complete source declarations and operation expressions; no list is truncated.

## Facade behavior and authorization boundary

Catalog definitions, controller assignments and session instances use repositories and five RPC operations; preserve promotion/demotion and temp-controller lifecycle.

Definition owner and project GM/controller are distinct. Instance runtime update RPC is GM-only, replaces runtime object and leaves snapshot unchanged; permanent or temporary controller assignment does not itself authorize mutation. Exact effective RPC guards and adapter casts are linked.

The adapter establishes request/filter behavior. Server permission and rollback guarantees require the linked effective SQL/RLS contracts and backend fixtures; a source-only adapter review does not prove a live RLS policy.

## Complete backend inventory

RPCs (0): none.

Tables (0): none.

Storage buckets (0): none.

Edge invokes (0): none.

Realtime call sites: 0. Direct fetch sites: 0. Explicit auth/helper sites: 3.

## Complete implementation dependencies

| Kind | Contract dependency | Implementation issue | Additional policy/group |
|---|---|---|---|
| auth | `authenticated account/session transport` | #793 |  |

## Acceptance and negative tests (required, not executed)

- Create/read/update allowed definitions; spawn/update/remove session instance through documented RPC and reload.
- Assign/revoke controller and clear only session-scoped temporary controllers; wrong owner/player mutation denied.

## Observed source defects and explicit successor decisions

None in the reviewed source.

## All backend calls, arguments, filters and result handling

### auth-helper: session identity

`src/infrastructure/npc-creature/npc-creature-service.ts:361` — dynamic-expression.

Exact call/query chain:
```ts
getAuthenticatedUserId()
```

Enclosing operation: `src/infrastructure/npc-creature/npc-creature-service.ts:355`; complete request/default/result/error logic is in the declarations below and the snapshot.
### auth-helper: session identity

`src/infrastructure/npc-creature/npc-creature-service.ts:447` — dynamic-expression.

Exact call/query chain:
```ts
getAuthenticatedUserId()
```

Enclosing operation: `src/infrastructure/npc-creature/npc-creature-service.ts:439`; complete request/default/result/error logic is in the declarations below and the snapshot.
### auth-helper: session identity

`src/infrastructure/npc-creature/npc-creature-service.ts:499` — dynamic-expression.

Exact call/query chain:
```ts
getAuthenticatedUserId()
```

Enclosing operation: `src/infrastructure/npc-creature/npc-creature-service.ts:494`; complete request/default/result/error logic is in the declarations below and the snapshot.

## Complete public declarations and facade operation contracts

### src/infrastructure/npc-creature/host-npc-creature-adapter.ts:12

```ts
export type HostNpcCreatureAdapter = HostNpcCreaturePorts & {
  readonly transport: 'host';
  readonly ops: typeof HOST_NPC_CREATURE_OPS;
};
```

### src/infrastructure/npc-creature/host-npc-creature-adapter.ts:21

```ts
export function createHostNpcCreatureAdapter(
  ports: HostNpcCreaturePorts,
): HostNpcCreatureAdapter {
  return {
    transport: 'host',
    ops: HOST_NPC_CREATURE_OPS,
    listDefinitions: (actorId, options) => ports.listDefinitions(actorId, options),
    getDefinition: (actorId, definitionId) => ports.getDefinition(actorId, definitionId),
    createDefinition: (actorId, input) => ports.createDefinition(actorId, input),
    updateDefinition: (actorId, definitionId, draft) =>
      ports.updateDefinition(actorId, definitionId, draft),
    archiveDefinition: (actorId, definitionId) =>
      ports.archiveDefinition(actorId, definitionId),
    restoreDefinition: (actorId, definitionId) =>
      ports.restoreDefinition(actorId, definitionId),
    duplicateDefinition: (actorId, sourceDefinitionId) =>
      ports.duplicateDefinition(actorId, sourceDefinitionId),
    getControllerAssignment: (actorId, projectId, definitionId) =>
      ports.getControllerAssignment(actorId, projectId, definitionId),
    assignController: (actorId, projectId, definitionId, controllerUserId) =>
      ports.assignController(actorId, projectId, definitionId, controllerUserId),
    listInstances: (actorId, projectId) => ports.listInstances(actorId, projectId),
    spawnInstance: (actorId, input) => ports.spawnInstance(actorId, input),
    updateRuntime: (actorId, instanceId, runtime) =>
      ports.updateRuntime(actorId, instanceId, runtime),
    removeInstance: (actorId, instanceId) => ports.removeInstance(actorId, instanceId),
    clearTempControllersForSession: (actorId, sessionId) =>
      ports.clearTempControllersForSession(actorId, sessionId),
  };
}
```

### src/infrastructure/npc-creature/host-npc-creature-ports.contract.ts:9

```ts
export type HostNpcCreatureResult<T> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly error: string };
```

### src/infrastructure/npc-creature/host-npc-creature-ports.contract.ts:13

```ts
export type HostNpcDefinitionRecord = {
  readonly id: string;
  readonly publicId: string;
  readonly scope: 'personal' | 'world' | 'core' | 'builtin';
  readonly worldProfileId: string | null;
  readonly ownerUserId: string | null;
  readonly status: 'active' | 'archived';
  readonly payload: Readonly<Record<string, unknown>>;
  readonly payloadVersion: number;
  readonly createdAt: string;
  readonly updatedAt: string;
};
```

### src/infrastructure/npc-creature/host-npc-creature-ports.contract.ts:26

```ts
export type HostNpcInstanceRow = {
  readonly id: string;
  readonly projectId: string;
  readonly sessionId: string | null;
  readonly definitionId: string;
  readonly displayName: string;
  readonly instanceKind: string;
  readonly sequenceNumber: number;
  readonly snapshot: Readonly<Record<string, unknown>>;
  readonly runtime: Readonly<Record<string, unknown>>;
  readonly createdBy: string;
  readonly createdAt: string;
  readonly updatedAt: string;
};
```

### src/infrastructure/npc-creature/host-npc-creature-ports.contract.ts:41

```ts
export type HostNpcControllerAssignmentRow = {
  readonly projectId: string;
  readonly definitionId: string;
  readonly controllerUserId: string | null;
  readonly assignedBy: string;
  readonly updatedAt: string;
};
```

### src/infrastructure/npc-creature/host-npc-creature-ports.contract.ts:53

```ts
export type HostNpcCreaturePorts = {
  readonly listDefinitions: (
    actorId: string,
    options?: {
      readonly scope?: 'personal' | 'world' | 'core' | 'builtin';
      readonly worldProfileId?: string | null;
      readonly includeArchived?: boolean;
    },
  ) => Promise<HostNpcCreatureResult<readonly HostNpcDefinitionRecord[]>>;
  readonly getDefinition: (
    actorId: string,
    definitionId: string,
  ) => Promise<HostNpcCreatureResult<HostNpcDefinitionRecord | null>>;
  readonly createDefinition: (
    actorId: string,
    input: {
      readonly scope: 'personal' | 'world';
      readonly worldProfileId?: string | null;
      readonly draft: unknown;
    },
  ) => Promise<HostNpcCreatureResult<HostNpcDefinitionRecord>>;
  readonly updateDefinition: (
    actorId: string,
    definitionId: string,
    draft: unknown,
  ) => Promise<HostNpcCreatureResult<HostNpcDefinitionRecord>>;
  readonly archiveDefinition: (
    actorId: string,
    definitionId: string,
  ) => Promise<HostNpcCreatureResult<HostNpcDefinitionRecord>>;
  readonly restoreDefinition: (
    actorId: string,
    definitionId: string,
  ) => Promise<HostNpcCreatureResult<HostNpcDefinitionRecord>>;
  readonly duplicateDefinition: (
    actorId: string,
    sourceDefinitionId: string,
  ) => Promise<HostNpcCreatureResult<HostNpcDefinitionRecord>>;
  readonly getControllerAssignment: (
    actorId: string,
    projectId: string,
    definitionId: string,
  ) => Promise<HostNpcCreatureResult<HostNpcControllerAssignmentRow | null>>;
  readonly assignController: (
    actorId: string,
    projectId: string,
    definitionId: string,
    controllerUserId: string | null,
  ) => Promise<HostNpcCreatureResult<HostNpcControllerAssignmentRow>>;
  readonly listInstances: (
    actorId: string,
    projectId: string,
  ) => Promise<HostNpcCreatureResult<readonly HostNpcInstanceRow[]>>;
  readonly spawnInstance: (
    actorId: string,
    input: {
      readonly projectId: string;
      readonly definitionId: string;
      readonly instanceKind: string;
      readonly snapshot: unknown;
      readonly runtime: unknown;
      readonly displayName: string;
      readonly sequenceNumber: number;
      readonly sessionId?: string | null;
    },
  ) => Promise<HostNpcCreatureResult<HostNpcInstanceRow>>;
  readonly updateRuntime: (
    actorId: string,
    instanceId: string,
    runtime: unknown,
  ) => Promise<HostNpcCreatureResult<HostNpcInstanceRow>>;
  readonly removeInstance: (
    actorId: string,
    instanceId: string,
  ) => Promise<HostNpcCreatureResult<{ readonly id: string }>>;
  readonly clearTempControllersForSession: (
    actorId: string,
    sessionId: string,
  ) => Promise<HostNpcCreatureResult<{ readonly cleared: number }>>;
};
```

### src/infrastructure/npc-creature/host-npc-creature-ports.contract.ts:135

```ts
export const HOST_NPC_CREATURE_OPS = [
  'listDefinitions',
  'getDefinition',
  'createDefinition',
  'updateDefinition',
  'archiveDefinition',
  'restoreDefinition',
  'duplicateDefinition',
  'getControllerAssignment',
  'assignController',
  'listInstances',
  'spawnInstance',
  'updateRuntime',
  'removeInstance',
  'clearTempControllersForSession',
] as const;
```

### src/infrastructure/npc-creature/host-npc-creature-ports.contract.ts:152

```ts
export type HostNpcCreatureOp = (typeof HOST_NPC_CREATURE_OPS)[number];
```

### src/infrastructure/npc-creature/npc-creature-controller.persistence.ts:7

```ts
export interface NpcControllerAssignmentRow {
  project_id: string;
  definition_id: string;
  controller_user_id: string | null;
  assigned_by: string;
  updated_at: string;
}
```

### src/infrastructure/npc-creature/npc-creature-controller.persistence.ts:15

```ts
export function toNpcControllerAssignment(
  row: NpcControllerAssignmentRow,
): NpcControllerAssignment {
  return {
    projectId: row.project_id,
    definitionId: row.definition_id,
    controllerUserId: row.controller_user_id,
  };
}
```

### src/infrastructure/npc-creature/npc-creature-instance.persistence.ts:13

```ts
export interface NpcCreatureInstanceRow {
  id: string;
  project_id: string;
  session_id: string | null;
  definition_id: string;
  display_name: string;
  instance_kind: string;
  sequence_number: number;
  snapshot: unknown;
  runtime: unknown;
  created_by?: string;
  created_at?: string;
  updated_at?: string;
}
```

### src/infrastructure/npc-creature/npc-creature-instance.persistence.ts:75

```ts
export function toNpcCreatureInstance(row: NpcCreatureInstanceRow): NpcCreatureInstance {
  const kind: NpcCreatureInstanceKind =
    row.instance_kind === 'persistent' ? 'persistent' : 'generic';
  return {
    id: row.id,
    projectId: row.project_id,
    sessionId: row.session_id,
    definitionId: row.definition_id,
    displayName: row.display_name,
    instanceKind: kind,
    sequenceNumber: row.sequence_number,
    snapshot: parseSnapshot(row.snapshot),
    runtime: parseRuntime(row.runtime),
  };
}
```

### src/infrastructure/npc-creature/npc-creature-instance.persistence.ts:91

```ts
export function toInstanceRuntimePayload(
  runtime: NpcCreatureInstanceRuntime,
): Record<string, unknown> {
  return {
    currentHp: runtime.currentHp,
    conditions: [...runtime.conditions],
    temporaryControllerUserId: runtime.temporaryControllerUserId,
    encounterNotes: runtime.encounterNotes,
  };
}
```

### src/infrastructure/npc-creature/npc-creature-instance.persistence.ts:102

```ts
export function toInstanceSnapshotPayload(
  snapshot: NpcCreatureDefinitionSnapshot,
): Record<string, unknown> {
  return {
    name: snapshot.name,
    kind: snapshot.kind,
    category: snapshot.category,
    sheetMode: snapshot.sheetMode,
    level: snapshot.level,
    combatProfile: snapshot.combatProfile,
    combatRole: snapshot.combatRole,
    tags: [...snapshot.tags],
    portraitAssetKey: snapshot.portraitAssetKey ?? null,
    notes: snapshot.notes ?? null,
    maxHealth: snapshot.maxHealth,
    capturedAt: snapshot.capturedAt,
  };
}
```

### src/infrastructure/npc-creature/npc-creature-service.ts:102

```ts
export async function listNpcCreatureDefinitions(options?: {
  scope?: NpcCreatureScope;
  worldProfileId?: string | null;
  includeArchived?: boolean;
}): Promise<NpcCreatureCatalogRecord[]> {
  assertHost();
  const rows = await fetchHostLibraryNpcCreatures({
    scope: options?.scope,
    worldProfileId: options?.worldProfileId,
    includeArchived: options?.includeArchived === true,
  });
  return rows
    .map(mapHostLibraryNpcRecord)
    .filter((record): record is NpcCreatureCatalogRecord => record !== null);
}
```

### src/infrastructure/npc-creature/npc-creature-service.ts:118

```ts
export async function getNpcCreatureDefinition(
  definitionId: string,
): Promise<NpcCreatureCatalogRecord | null> {
  const pack =
    getCoreNpcCreatureDefinition(definitionId) ??
    getBuiltinNpcCreatureDefinition(definitionId);
  if (pack) {
    const record = {
      definition: pack,
      status: 'active' as const,
      worldProfileId: null,
      publicId: null,
    } as NpcCreatureCatalogRecord;
    record.ownerUserId = '';
    return record;
  }
  assertHost();
  const raw = await fetchHostLibraryNpcCreatureById(definitionId);
  return raw ? mapHostLibraryNpcRecord(raw) : null;
}
```

### src/infrastructure/npc-creature/npc-creature-service.ts:145

```ts
export async function createNpcCreatureDefinition(
  input: CreateNpcCreatureDefinitionInput,
): Promise<NpcCreatureCatalogRecord> {
  assertHost();
  const created = await createHostLibraryNpcCreature({
    scope: input.target.scope,
    worldProfileId:
      input.target.scope === 'world' ? input.target.worldProfileId : null,
    draft: input.draft,
  });
  return requireHostNpcRecord(created, 'Host-NPC anlegen: ungültige Antwort');
}
```

### src/infrastructure/npc-creature/npc-creature-service.ts:158

```ts
export async function updateNpcCreatureDefinition(
  input: UpdateNpcCreatureDefinitionInput,
): Promise<NpcCreatureCatalogRecord> {
  assertHost();
  const updated = await updateHostLibraryNpcCreature(
    input.definitionId,
    input.draft,
  );
  return requireHostNpcRecord(updated, 'Host-NPC speichern: ungültige Antwort');
}
```

### src/infrastructure/npc-creature/npc-creature-service.ts:169

```ts
export async function archiveNpcCreatureDefinition(
  definitionId: string,
): Promise<NpcCreatureCatalogRecord> {
  assertHost();
  const archived = await archiveHostLibraryNpcCreature(definitionId);
  return requireHostNpcRecord(archived, 'Host-NPC archivieren: ungültige Antwort');
}
```

### src/infrastructure/npc-creature/npc-creature-service.ts:188

```ts
export async function duplicateNpcCreatureDefinition(
  definitionId: string,
  sourceDefinition?: NpcCreatureDefinition,
): Promise<NpcCreatureCatalogRecord> {
  assertHost();
  // Packs are core-scoped (builtins live under core packs — no `builtin` scope).
  const pack =
    getCoreNpcCreatureDefinition(definitionId) ??
    getBuiltinNpcCreatureDefinition(definitionId) ??
    (sourceDefinition?.scope === 'core' ? sourceDefinition : null);
  if (pack) {
    const { id: _id, scope: _scope, ...rest } = pack;
    return createNpcCreatureDefinition({
      target: { scope: 'personal' },
      draft: { ...rest, name: personalCopyName(rest.name) },
    });
  }
  const duplicated = await duplicateHostLibraryNpcCreature(definitionId);
  return requireHostNpcRecord(duplicated, 'Host-NPC duplizieren: ungültige Antwort');
}
```

### src/infrastructure/npc-creature/npc-creature-service.ts:210

```ts
export async function restoreNpcCreatureDefinition(
  definitionId: string,
): Promise<NpcCreatureCatalogRecord> {
  assertHost();
  const restored = await restoreHostLibraryNpcCreature(definitionId);
  return requireHostNpcRecord(restored, 'Host-NPC wiederherstellen: ungültige Antwort');
}
```

### src/infrastructure/npc-creature/npc-creature-service.ts:219

```ts
export function toNpcCreatureDefinitionSummaries(
  records: readonly NpcCreatureCatalogRecord[],
): NpcCreatureDefinitionSummary[] {
  return records.map((record) => {
    const derived = deriveNpcCreaturePower(record.definition);
    return {
      definition: record.definition,
      machtgradLabel: derived.machtgradLabel,
      status: record.status,
      scope: record.definition.scope,
      worldProfileId: record.worldProfileId,
    };
  });
}
```

### src/infrastructure/npc-creature/npc-creature-service.ts:238

```ts
export async function loadWorldProfileNpcCreatureCatalog(
  worldProfileId: string,
): Promise<NpcCreatureCatalogRecord[]> {
  return listNpcCreatureDefinitions({
    scope: 'world',
    worldProfileId,
    includeArchived: true,
  });
}
```

### src/infrastructure/npc-creature/npc-creature-service.ts:248

```ts
export interface WorldNpcCreatureAvailability {
  config: NpcCreatureCatalogModuleConfig;
  resolved: ResolvedWorldNpcCreatureCatalog;
  worldRecords: NpcCreatureCatalogRecord[];
}
```

### src/infrastructure/npc-creature/npc-creature-service.ts:259

```ts
export async function loadWorldNpcCreatureAvailability(
  worldProfileId: string,
): Promise<WorldNpcCreatureAvailability> {
  assertHost();
  const modules = null;
  const [worldRecords, personalRecords] = await Promise.all([
    loadWorldProfileNpcCreatureCatalog(worldProfileId),
    listNpcCreatureDefinitions({
      scope: 'personal',
      includeArchived: false,
    }),
  ]);
  const { config } = getNpcCreatureCatalogModuleConfig(modules);
  const worldDefinitions = worldRecords
    .filter((record) => record.status === 'active')
    .map((record) => record.definition);
  const personalDefinitions = personalRecords.map((record) => record.definition);

  const resolveDefinition = (
    definitionId: string,
  ): NpcCreatureDefinition | undefined => {
    const builtin = getBuiltinNpcCreatureDefinition(definitionId);
    if (builtin) return builtin;
    const core = getCoreNpcCreatureDefinition(definitionId);
    if (core) return core;
    const world = worldDefinitions.find((entry) => entry.id === definitionId);
    if (world) return world;
    return personalDefinitions.find((entry) => entry.id === definitionId);
  };

  const resolved = resolveWorldNpcCreatureCatalog({
    config,
    coreDefinitions: listCoreNpcCreatureDefinitions(),
    resolveDefinition,
    worldDefinitions,
    personalDefinitions,
  });

  return { config, resolved, worldRecords };
}
```

### src/infrastructure/npc-creature/npc-creature-service.ts:304

```ts
export async function promoteNpcCreatureCompactToFull(input: {
  definitionId: string;
  fullSheet: Readonly<Record<string, unknown>>;
}): Promise<NpcCreatureCatalogRecord> {
  const attrsCheck = assertFullSheetHasNoSilentIllegalAttributes(input.fullSheet);
  if (attrsCheck.ok === false) {
    throw new Error(attrsCheck.message);
  }

  assertHost();
  const existing = await getNpcCreatureDefinition(input.definitionId);
  if (!existing) {
    throw new Error('Figur wurde nicht gefunden.');
  }

  const draft = buildCompactToFullWriteDraft(existing.definition, input.fullSheet);
  if (!draft) {
    throw new Error('Compact→Full-Entwurf ungültig — Full Sheet fehlt oder ist leer.');
  }

  return updateNpcCreatureDefinition({
    definitionId: input.definitionId,
    draft,
  });
}
```

### src/infrastructure/npc-creature/npc-creature-service.ts:341

```ts
export async function getNpcCreatureControllerAssignment(
  projectId: string,
  definitionId: string,
): Promise<NpcControllerAssignment | null> {
  assertHost();
  const assignment = await fetchHostNpcCreatureControllerAssignment(projectId, definitionId);
  return assignment ? mapHostControllerAssignment(assignment) : null;
}
```

### src/infrastructure/npc-creature/npc-creature-service.ts:355

```ts
export async function assignNpcCreatureController(input: {
  projectId: string;
  definitionId: string;
  controllerUserId: string | null;
  activeMemberUserIds: readonly string[];
}): Promise<NpcControllerAssignment> {
  const actorUserId = await getAuthenticatedUserId();
  const record = await getNpcCreatureDefinition(input.definitionId);
  if (!record) {
    throw new Error('Figur wurde nicht gefunden.');
  }

  const planned = planNpcControllerAssignment(
    record.definition,
    {
      projectId: input.projectId,
      definitionId: input.definitionId,
      controllerUserId: input.controllerUserId,
    },
    {
      actorUserId,
      actorRole: 'gm',
      activeMemberUserIds: input.activeMemberUserIds,
    },
  );
  if (planned.ok === false) {
    throw new Error(planned.message);
  }

  assertHost();
  const assignment = await assignHostNpcCreatureController({
    projectId: planned.assignment.projectId,
    definitionId: planned.assignment.definitionId,
    controllerUserId: planned.assignment.controllerUserId,
  });
  return mapHostControllerAssignment(assignment);
}
```

### src/infrastructure/npc-creature/npc-creature-service.ts:427

```ts
export async function listNpcCreatureInstances(
  projectId: string,
): Promise<NpcCreatureInstance[]> {
  assertHost();
  const rows = await fetchHostNpcInstances(projectId);
  return rows.map(mapHostInstanceDto);
}
```

### src/infrastructure/npc-creature/npc-creature-service.ts:439

```ts
export async function spawnNpcCreatureInstance(input: {
  projectId: string;
  sessionId?: string | null;
  definitionId: string;
  instanceKind: NpcCreatureInstanceKind;
  displayName?: string | null;
  activeMemberUserIds: readonly string[];
}): Promise<NpcCreatureInstance> {
  const actorUserId = await getAuthenticatedUserId();
  const definition = await resolveDefinitionForInstance(input.definitionId);
  if (!definition) {
    throw new Error('Figuren-Vorlage wurde nicht gefunden.');
  }

  const existing = await listNpcCreatureInstances(input.projectId);
  const definitionReadable =
    isBuiltinOrCoreDefinitionId(definition.id) ||
    Boolean(await getNpcCreatureDefinition(definition.id));

  const planned = planNpcCreatureInstanceSpawn(
    definition,
    {
      projectId: input.projectId,
      sessionId: input.sessionId ?? null,
      definitionId: input.definitionId,
      instanceKind: input.instanceKind,
      displayName: input.displayName ?? null,
    },
    {
      actorUserId,
      actorRole: 'gm',
      activeMemberUserIds: input.activeMemberUserIds,
      existingInstances: existing,
      definitionReadable,
    },
  );
  if (planned.ok === false) {
    throw new Error(planned.message);
  }

  assertHost();
  const instance = await spawnHostNpcInstance({
    projectId: planned.instance.projectId,
    definitionId: planned.instance.definitionId,
    instanceKind: planned.instance.instanceKind,
    snapshot: toInstanceSnapshotPayload(planned.instance.snapshot),
    runtime: toInstanceRuntimePayload(planned.instance.runtime),
    displayName: planned.instance.displayName,
    sequenceNumber: planned.instance.sequenceNumber,
    sessionId: planned.instance.sessionId,
  });
  return mapHostInstanceDto(instance);
}
```

### src/infrastructure/npc-creature/npc-creature-service.ts:494

```ts
export async function updateNpcCreatureInstanceRuntime(input: {
  instance: NpcCreatureInstance;
  patch: NpcCreatureInstanceRuntimeUpdate;
  activeMemberUserIds: readonly string[];
}): Promise<NpcCreatureInstance> {
  const actorUserId = await getAuthenticatedUserId();
  const planned = planNpcCreatureInstanceRuntimeUpdate(
    input.instance,
    input.patch,
    {
      actorUserId,
      actorRole: 'gm',
      activeMemberUserIds: input.activeMemberUserIds,
    },
  );
  if (planned.ok === false) {
    throw new Error(planned.message);
  }

  assertHost();
  const instance = await updateHostNpcInstanceRuntime(
    planned.instance.id!,
    toInstanceRuntimePayload(planned.instance.runtime),
  );
  return mapHostInstanceDto(instance);
}
```

### src/infrastructure/npc-creature/npc-creature-service.ts:522

```ts
export async function removeNpcCreatureInstance(instanceId: string): Promise<void> {
  assertHost();
  await removeHostNpcInstance(instanceId);
}
```

### src/infrastructure/npc-creature/npc-creature-service.ts:531

```ts
export async function clearNpcCreatureInstanceTempControllersForSession(
  sessionId: string,
): Promise<number> {
  assertHost();
  return clearHostNpcTempControllersForSession(sessionId);
}
```

### src/infrastructure/npc-creature/npc-creature.persistence.ts:18

```ts
export type PersistedNpcCreatureScope = Extract<NpcCreatureScope, 'world' | 'personal'>;
```

### src/infrastructure/npc-creature/npc-creature.persistence.ts:21

```ts
export interface NpcCreatureDefinitionDto {
  id: string;
  public_id?: string | null;
  scope: PersistedNpcCreatureScope;
  world_profile_id: string | null;
  owner_user_id: string;
  payload: unknown;
  status: NpcCreatureStatus;
  payload_version: number;
  created_at: string;
  updated_at: string;
}
```

### src/infrastructure/npc-creature/npc-creature.persistence.ts:34

```ts
export const NPC_CREATURE_DEFINITION_COLUMNS =
  'id, public_id, scope, world_profile_id, owner_user_id, payload, status, payload_version, created_at, updated_at';
```

### src/infrastructure/npc-creature/npc-creature.persistence.ts:41

```ts
export function mapNpcCreatureDefinitionRow(
  dto: NpcCreatureDefinitionDto,
): NpcCreatureCatalogRecord | null {
  const definition = parseNpcCreatureDefinition(dto.id, dto.scope, dto.payload);
  if (!definition) return null;
  const publicId =
    typeof dto.public_id === 'string' && dto.public_id.trim()
      ? dto.public_id.trim().toUpperCase()
      : null;
  return {
    definition,
    status: dto.status === 'archived' ? 'archived' : 'active',
    worldProfileId: dto.world_profile_id,
    ownerUserId: dto.owner_user_id,
    publicId,
  };
}
```

### src/infrastructure/npc-creature/npc-creature.persistence.ts:60

```ts
export function toPersistedNpcCreatureWrite(
  definition: NpcCreatureDefinition,
): { payload: Record<string, unknown>; payload_version: number } {
  return {
    payload: toNpcCreatureDefinitionPayload(definition),
    payload_version: NPC_CREATURE_DEFINITION_PAYLOAD_VERSION,
  };
}
```


## Remaining backend helper operations

All backend operations are included in the public declarations above.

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
| `src/domains/npc-creature/contracts.ts` | `0939d59a22bc21b04d1de19429f8d3541f4f3df22a2fb14b7b7db8bb8ff9738f` |
| `src/domains/npc-creature/controller-assignment.ts` | `0c572faa9709ff00fbb5c1a183271b4c4f53a664ad0f2db2d87bd69c7694c37a` |
| `src/domains/npc-creature/core-catalog.ts` | `ab597ca223259ec07cdb0c954dc647d296d255bd744e0033737028b0546df6ba` |
| `src/domains/npc-creature/definition.ts` | `c5cfbd3e9b937142fd04b2d9d8ef1470382062ae1565d4cf3622eb6053c05a45` |
| `src/domains/npc-creature/derived.ts` | `13a0113281e9def92d1ac9658b181a890bfcd05dd3cbfe3049ef670e9b0c500c` |
| `src/domains/npc-creature/icon-assets.ts` | `d786c058900713946c0578b46c1f444418b2a19db04ce77b4b1bec87eea82035` |
| `src/domains/npc-creature/index.ts` | `f2a5a026df813bb828e68e0c672eebd95e3a9627f1b1cf25d6cb7c6a2db5cc9e` |
| `src/domains/npc-creature/instance.ts` | `4a4371ccf0efab85cd867355c387331ab815b58c2ef40c57179300d2639552c0` |
| `src/domains/npc-creature/library-query.ts` | `f33a123fd69281685c654e4fcd322d697cbad5544ada723c021ba2335b62f273` |
| `src/domains/npc-creature/pack.ts` | `401d1450f6060c6984ec3a937ad4a5127602ce34f0e169fe008b860392892e25` |
| `src/domains/npc-creature/packs/animals.ts` | `728cbea35f072058db6974ce5dd3c80686012a9bd00e4de85c80e0d9f969b021` |
| `src/domains/npc-creature/packs/build-builtin.ts` | `ce343c3558c918920fd328fa1891d5085d00cf4c7fd3360709f749a3fe0c20c7` |
| `src/domains/npc-creature/packs/context-packs.ts` | `a95d23684c4c3687a02b4c98c3437155ef3a1eb01b02e39e8db50d8cf4b36ec6` |
| `src/domains/npc-creature/packs/fantasy-basics.ts` | `81ca439a786d0fcb2fa3bf28d801f68f068d7ff201831c157c2cec876f78561b` |
| `src/domains/npc-creature/packs/index.ts` | `7bb8adddd9ea09409db03785cfcce0656338fe948a86a2f5b4aa14f6a986aeb7` |
| `src/domains/npc-creature/parse.ts` | `29986eb9251451da88c70e6f127f8dd21007a1d61f232da6100872a9be7b2e02` |
| `src/domains/npc-creature/payload.ts` | `935c5f24af7e47173315ba80661767fe0b7acb2f890227c2062b333f3394f1fa` |
| `src/domains/npc-creature/policy.ts` | `c864eecb3fff0e0c7fc5c64ae3090ab7b45e0dfb134280583dd732b66d1ecb05` |
| `src/domains/npc-creature/promotion.ts` | `bf49060eeb671c84102d35471568f2497bb60865310851e247bbcbc230cc7f92` |
| `src/domains/npc-creature/taxonomy.ts` | `3dbc3aaed85858710186551bb41eeaac7475bcb573e1b980a9e64e63852936bc` |
| `src/domains/npc-creature/validate.ts` | `5cedac40b675972a2c617212d86603cdfec39692f17afe6a96d19d2270d33fd0` |
| `src/domains/npc-creature/world-catalog.ts` | `6f87522e1d00aa2ed1b9e1e0310d47f8bb25506fc33d6bee9048f98705ddba2f` |
| `src/domains/rules/sagatree/attribute-progression/index.ts` | `1f7ef073a45fd01150c4a90c7b711953f9e0c9efe4ba235bb2cf93e5b6523ae3` |
| `src/domains/rules/sagatree/character-creation/index.ts` | `9e032fe110c4665ec6744e0750d07c57a5d6b083fb292b2bd6441e21db7cdb07` |
| `src/domains/rules/sagatree/items/carry-capacity.ts` | `1ea1910d07cbfcbbe5373a78a9256e79a746273f16a3c2e2e82693f1a17037df` |
| `src/domains/rules/sagatree/items/index.ts` | `ab296a0e5462aecb9c94a1e5b530a1afac2b1556d793c09eab631cad6bd62822` |
| `src/domains/rules/sagatree/items/resource-affordability.ts` | `ed42c8faa66a711bd8c7be240df38530bb2d02fff435d1f3aa200538f9388a09` |
| `src/domains/rules/sagatree/items/tool-rules.ts` | `3026c3797388370309b0ea33d1366969abc05b803654cf99c68c4eff42832f18` |
| `src/domains/rules/sagatree/items/types.ts` | `af76e6a5ebcec4a5e8acc3d3fd6461abfe083065c025080ef0b2ca851fdc6ff2` |
| `src/domains/rules/sagatree/items/validators.ts` | `257732bceab776a0afc34f01340eb7e47a94b5c9d984ebf3fff8e0bb7c8ff543` |
| `src/domains/rules/sagatree/npc-creature-power/benchmarks.ts` | `d102fe585bfec2eb44e556fc133d67086fb9915da4ba65497c83869fa82eb54d` |
| `src/domains/rules/sagatree/npc-creature-power/combat-roles.ts` | `28a1ddccaf3a34292e919a768bac20a226e9a4fbb423f17ab7c3cf70be27f512` |
| `src/domains/rules/sagatree/npc-creature-power/compute.ts` | `8085e6151a610bc1465cf129ea22845850042d6cff3c93aa052055039ead49f8` |
| `src/domains/rules/sagatree/npc-creature-power/damage-steps.ts` | `8bc739457eeeb77336b6124153d3f3a3642877c50c23fa7dab1f82b075c26a58` |
| `src/domains/rules/sagatree/npc-creature-power/index.ts` | `ff26d6741c491b687d01d8eaa87722a89df1fe25251794625d98e35a0f3fb5c6` |
| `src/domains/rules/sagatree/npc-creature-power/machtgrad.ts` | `19d4daafb9580b890ed2337feccffed19122a01dfb23c2eeb2dadd2523778f7a` |
| `src/domains/rules/sagatree/npc-creature-power/profiles.ts` | `aa3d450842ddce7548f6e8e826225cdbdeae6de7660e09798fe43663dc9ce1fa` |
| `src/domains/rules/sagatree/npc-creature-power/types.ts` | `de25ba46549bab20e0e55a513fb0745e722449d8f1b61bb51887d986653c4eab` |
| `src/domains/saga/roles.ts` | `e544fa7b1576b974374cd8d1e339aee9ee89f2730f426eb7f46e457f01774a23` |
| `src/infrastructure/host/host-library-assets-http.ts` | `a0e00943d53279f4679d1257f72bc0f407d6e98e2c9a14edb6fd6d90fa9f954b` |
| `src/infrastructure/host/host-library-http-core.ts` | `f458452461d6472158ea16b2c397196cfd5928eab8566153301e0d137dfce037` |
| `src/infrastructure/host/host-library-http.ts` | `375ba0562ead3f0bf08ef8d1a1728b000fe49b62ff43341bd66ad9c2a102efe9` |
| `src/infrastructure/host/host-library-npcs-http.ts` | `f572ebf558947a638d958108113287b87bdc0a3beb8b0864b16fe8a5f64fffb4` |
| `src/infrastructure/host/host-library-presets-avatars-http.ts` | `cce953554c01e253b066d7eeb8ace9e8017f24b8d61ac6ec02b0f8e7623d775f` |
| `src/infrastructure/host/host-session-http.ts` | `b1a82343998a49454cef91bbd20232c5b76cd14e511795c95822fa930e348980` |
| `src/infrastructure/npc-creature/host-npc-creature-adapter.ts` | `1f3bd51bb9b9f05b4a04d27c5107fd4ee78189f96d67323694c42cea2606470a` |
| `src/infrastructure/npc-creature/host-npc-creature-ports.contract.ts` | `5115ac6e4829356cee014436c464e361c2486d928caa2d8121dd6a896bf7996b` |
| `src/infrastructure/npc-creature/npc-creature-controller.persistence.ts` | `9832d02675fdfc5a7d9520ff68c60a3636e25de2ed497e523218e7c8985fe530` |
| `src/infrastructure/npc-creature/npc-creature-instance.persistence.ts` | `00aaa3e07b5cdc72305da5381e0c8e0754b2a159df623a4a6355748cb269776f` |
| `src/infrastructure/npc-creature/npc-creature-service.ts` | `f85a652361f7d0943b139693473f103ca55aaaefd6393b293bd67fd6a4496c4c` |
| `src/infrastructure/npc-creature/npc-creature.persistence.ts` | `2823d44f52887026e5e5bac5120bb7d2def738e29e1354686d06f670e0d33420` |
| `src/lib/authenticatedUser.ts` | `1f43db6ca10752b282e52649876cac78400672cfb998ec41a3ee77c23e93617b` |
| `src/lib/hostAuthBridge.ts` | `83145595ddfda4a835910eda38614cf05fcec6a024bc1d63a67a345cbcb13e0f` |
| `src/lib/localAdmin.ts` | `103feaea892b0582022557ff81cef61105f3d9ed4eb421a20d8b0b415c2de498` |
| `src/lib/networkTimeout.ts` | `835466d4cd28abcdd579116b13a14e23b50f7308cd1e9aedf114d851f6aef851` |

