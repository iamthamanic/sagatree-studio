# Infrastructure contract: project

**Status: SPEC; current branch source verified.** Implementation issue: **#807**.

Source baseline: `3c6c97bdeac822b8c4d1489ec4b1ef5825d6f248`. **Live backend verified: false. Successor parity verified: false.** Required acceptance tests below are specifications, not executed test results. No architecture gate is approved by this contract.

Exact AST snapshot: [infra-project.json](source-contracts/infra-project.json) (SHA-256 `3a92b7b1e1ed273b323a3f6efac5690d65147d7f135bb4a557826d4b7e60596e`). The snapshot includes complete source declarations and operation expressions; no list is truncated.

## Facade behavior and authorization boundary

Project creation/membership, default starter, join codes, selected character, saga permissions/bindings/overview/lore timeline span11 RPCs and direct project table operations.

Project owner, projects.gm_user_id, active member and delegated capabilities are distinct; codes and public IDs do not grant capabilities beyond joining contract.

The adapter establishes request/filter behavior. Server permission and rollback guarantees require the linked effective SQL/RLS contracts and backend fixtures; a source-only adapter review does not prove a live RLS policy.

## Complete backend inventory

RPCs (0): none.

Tables (0): none.

Storage buckets (0): none.

Edge invokes (0): none.

Realtime call sites: 0. Direct fetch sites: 0. Explicit auth/helper sites: 1.

## Complete implementation dependencies

| Kind | Contract dependency | Implementation issue | Additional policy/group |
|---|---|---|---|
| auth | `authenticated account/session transport` | #793 |  |

## Acceptance and negative tests (required, not executed)

- Create project/session,join by code,assign own eligible character and reload overview.
- All11 RPC dependencies must be available before facade swap, including permission bundles and reveal bindings.
- Wrong GM/member/cross-owner requests denied; reveal/permission changes alter player projection only as specified.

## Observed source defects and explicit successor decisions

None in the reviewed source.

## All backend calls, arguments, filters and result handling

### auth-helper: session identity

`src/infrastructure/project/project-service.ts:403` — dynamic-expression.

Exact call/query chain:
```ts
getAuthenticatedUserId()
```

Enclosing operation: `src/infrastructure/project/project-service.ts:401`; complete request/default/result/error logic is in the declarations below and the snapshot.

## Complete public declarations and facade operation contracts

### src/infrastructure/project/host-project-adapter.ts:12

```ts
export type HostProjectAdapter = HostProjectPorts & {
  readonly transport: 'host';
  readonly ops: typeof HOST_PROJECT_OPS;
  readonly rpcNames: typeof HOST_PROJECT_RPC_NAMES;
};
```

### src/infrastructure/project/host-project-adapter.ts:22

```ts
export function createHostProjectAdapter(ports: HostProjectPorts): HostProjectAdapter {
  return {
    transport: 'host',
    ops: HOST_PROJECT_OPS,
    rpcNames: HOST_PROJECT_RPC_NAMES,
    createProjectSession: (actorId, projectId, name, notes) =>
      ports.createProjectSession(actorId, projectId, name, notes),
    ensureNativeStarterProject: (actorId, slug) =>
      ports.ensureNativeStarterProject(actorId, slug),
    provisionAuenweltTestSaga: (actorId, input) =>
      ports.provisionAuenweltTestSaga(actorId, input),
    getMySagaPermissions: (actorId, publicId) =>
      ports.getMySagaPermissions(actorId, publicId),
    getSagaLoreTimeline: (actorId, publicId) =>
      ports.getSagaLoreTimeline(actorId, publicId),
    getSagaOverview: (actorId, publicId) => ports.getSagaOverview(actorId, publicId),
    joinProjectByCode: (actorId, code, characterId) =>
      ports.joinProjectByCode(actorId, code, characterId),
    leaveProjectMembership: (actorId, projectId) =>
      ports.leaveProjectMembership(actorId, projectId),
    listSagaBindings: (actorId, publicId, assetKind) =>
      ports.listSagaBindings(actorId, publicId, assetKind),
    listSagaMemberPermissionState: (actorId, publicId) =>
      ports.listSagaMemberPermissionState(actorId, publicId),
    setMyProjectCharacter: (actorId, projectId, characterId) =>
      ports.setMyProjectCharacter(actorId, projectId, characterId),
    setSagaBindingReveal: (actorId, projectId, bindingId, reveal) =>
      ports.setSagaBindingReveal(actorId, projectId, bindingId, reveal),
    setSagaMemberBundle: (actorId, projectId, memberId, bundleId) =>
      ports.setSagaMemberBundle(actorId, projectId, memberId, bundleId),
  };
}
```

### src/infrastructure/project/host-project-ports.contract.ts:10

```ts
export type HostProjectResult<T> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly error: string; readonly detail?: string };
```

### src/infrastructure/project/host-project-ports.contract.ts:15

```ts
export type HostProjectSessionVm = Readonly<Record<string, unknown>> & {
  readonly id: string;
  readonly projectId: string;
};
```

### src/infrastructure/project/host-project-ports.contract.ts:20

```ts
export type HostStarterProjectVm = Readonly<Record<string, unknown>> & {
  readonly id: string;
  readonly publicId: string;
  readonly created: boolean;
};
```

### src/infrastructure/project/host-project-ports.contract.ts:26

```ts
export type HostAuenweltProvisionVm = Readonly<Record<string, unknown>> & {
  readonly created: boolean;
  readonly worldId: string;
  readonly worldPublicId: string;
  readonly projectId: string;
  readonly projectPublicId: string;
  readonly journey: readonly string[];
};
```

### src/infrastructure/project/host-project-ports.contract.ts:35

```ts
export type HostSagaPermissionsVm = Readonly<Record<string, unknown>> & {
  readonly projectId: string;
  readonly isGm: boolean;
  readonly keys: readonly string[];
};
```

### src/infrastructure/project/host-project-ports.contract.ts:41

```ts
export type HostSagaOverviewVm = Readonly<Record<string, unknown>>;
```

### src/infrastructure/project/host-project-ports.contract.ts:42

```ts
export type HostSagaLoreTimelineVm = Readonly<Record<string, unknown>>;
```

### src/infrastructure/project/host-project-ports.contract.ts:43

```ts
export type HostSagaBindingVm = Readonly<Record<string, unknown>> & {
  readonly id: string;
};
```

### src/infrastructure/project/host-project-ports.contract.ts:46

```ts
export type HostSagaMemberPermissionStateVm = Readonly<Record<string, unknown>> & {
  readonly memberId: string;
  readonly userId: string;
};
```

### src/infrastructure/project/host-project-ports.contract.ts:55

```ts
export type HostProjectPorts = {
  readonly createProjectSession: (
    actorId: string,
    projectId: string,
    name?: string | null,
    notes?: string | null,
  ) => Promise<HostProjectResult<HostProjectSessionVm>>;
  readonly ensureNativeStarterProject: (
    actorId: string,
    slug?: string | null,
  ) => Promise<HostProjectResult<HostStarterProjectVm>>;
  readonly provisionAuenweltTestSaga: (
    actorId: string,
    input?: { readonly dryRun?: boolean },
  ) => Promise<HostProjectResult<HostAuenweltProvisionVm>>;
  readonly getMySagaPermissions: (
    actorId: string,
    publicId: string,
  ) => Promise<HostProjectResult<HostSagaPermissionsVm>>;
  readonly getSagaLoreTimeline: (
    actorId: string,
    publicId: string,
  ) => Promise<HostProjectResult<HostSagaLoreTimelineVm>>;
  readonly getSagaOverview: (
    actorId: string,
    publicId: string,
  ) => Promise<HostProjectResult<HostSagaOverviewVm>>;
  readonly joinProjectByCode: (
    actorId: string,
    code: string,
    characterId?: string | null,
  ) => Promise<HostProjectResult<{ readonly projectId: string }>>;
  readonly leaveProjectMembership: (
    actorId: string,
    projectId: string,
  ) => Promise<HostProjectResult<{ readonly ok: true }>>;
  readonly listSagaBindings: (
    actorId: string,
    publicId: string,
    assetKind?: string | null,
  ) => Promise<HostProjectResult<readonly HostSagaBindingVm[]>>;
  readonly listSagaMemberPermissionState: (
    actorId: string,
    publicId: string,
  ) => Promise<HostProjectResult<readonly HostSagaMemberPermissionStateVm[]>>;
  readonly setMyProjectCharacter: (
    actorId: string,
    projectId: string,
    characterId?: string | null,
  ) => Promise<HostProjectResult<{ readonly memberId: string }>>;
  readonly setSagaBindingReveal: (
    actorId: string,
    projectId: string,
    bindingId: string,
    reveal: string,
  ) => Promise<HostProjectResult<HostSagaBindingVm>>;
  readonly setSagaMemberBundle: (
    actorId: string,
    projectId: string,
    memberId: string,
    bundleId: string,
  ) => Promise<HostProjectResult<Readonly<Record<string, unknown>>>>;
};
```

### src/infrastructure/project/host-project-ports.contract.ts:120

```ts
export const HOST_PROJECT_RPC_NAMES = [
  'create_project_session',
  'ensure_native_starter_project',
  'provision_auenwelt_test_saga',
  'get_my_saga_permissions',
  'get_saga_lore_timeline',
  'get_saga_overview',
  'join_project_by_code',
  'leave_project_membership',
  'list_saga_bindings',
  'list_saga_member_permission_state',
  'set_my_project_character',
  'set_saga_binding_reveal',
  'set_saga_member_bundle',
] as const;
```

### src/infrastructure/project/host-project-ports.contract.ts:136

```ts
export type HostProjectRpcName = (typeof HOST_PROJECT_RPC_NAMES)[number];
```

### src/infrastructure/project/host-project-ports.contract.ts:139

```ts
export const HOST_PROJECT_OPS = [
  'createProjectSession',
  'ensureNativeStarterProject',
  'provisionAuenweltTestSaga',
  'getMySagaPermissions',
  'getSagaLoreTimeline',
  'getSagaOverview',
  'joinProjectByCode',
  'leaveProjectMembership',
  'listSagaBindings',
  'listSagaMemberPermissionState',
  'setMyProjectCharacter',
  'setSagaBindingReveal',
  'setSagaMemberBundle',
] as const;
```

### src/infrastructure/project/host-project-ports.contract.ts:155

```ts
export type HostProjectOp = (typeof HOST_PROJECT_OPS)[number];
```

### src/infrastructure/project/project-member-service.ts:29

```ts
export const projectMemberService = {
  async getMembers(projectId: string): Promise<ProjectMemberDto[]> {
    assertHost();
    const rows = await listHostProjectMembers(projectId);
    return rows.map((row) => ({
      id: row.id,
      project_id: row.projectId,
      user_id: row.userId,
      character_id: row.characterId,
      role: row.role,
      status: row.status === 'active' ? 'active' : 'inactive',
      joined_at: row.joinedAt ?? new Date(0).toISOString(),
    }));
  },

  async joinByCode(dto: JoinProjectDto): Promise<ProjectMemberDto> {
    assertHost();
    const joined = await joinHostProjectByCode(dto.code.toUpperCase(), dto.character_id || null);
    const projectId = requireUuid(joined.projectId, 'join_project_by_code');
    const userId = requireUuid(joined.userId, 'join_project_by_code.userId');
    return {
      id: projectId,
      project_id: projectId,
      user_id: userId,
      role: 'player',
      status: 'active',
      character_id: dto.character_id || null,
      joined_at: new Date().toISOString(),
    } as ProjectMemberDto;
  },

  async updateCharacter(projectId: string, characterId: string): Promise<ProjectMemberDto> {
    assertHost();
    const updated = await setHostMyProjectCharacter(projectId, characterId);
    const memberId = requireUuid(updated.memberId, 'set_my_project_character');
    const userId = requireUuid(updated.userId, 'set_my_project_character.userId');
    return {
      id: memberId,
      project_id: projectId,
      user_id: userId,
      role: 'player',
      status: 'active',
      character_id: characterId,
      joined_at: new Date().toISOString(),
    } as ProjectMemberDto;
  },

  /** Leave saga membership — host POST /api/v1/projects/:id/leave (CUT-23). */
  async leave(projectId: string, _userId: string): Promise<void> {
    void _userId;
    assertHost();
    await leaveHostProject(projectId);
  },

  /** Unused in product after CUT-20 — retained for contract stability. */
  async getMyProjects(_userId: string): Promise<ProjectMemberDto[]> {
    void _userId;
    return [];
  },
};
```

### src/infrastructure/project/project-service.ts:489

```ts
export const projectService = new ProjectService();
```

### src/infrastructure/project/saga-overview-service.ts:35

```ts
export const sagaOverviewService = new SagaOverviewService();
```

### src/infrastructure/project/saga-permission-service.ts:33

```ts
export type SagaMyPermissionsVm = {
  readonly projectId: string;
  readonly bundleId: SagaBundleId | null;
  readonly isGm: boolean;
  readonly selfRole: SagaRole | null;
  readonly isHostOwner: boolean;
  readonly hostOwnerUserId: string | null;
  readonly canManageRoles: boolean;
  readonly keys: readonly SagaPermissionKey[];
};
```

### src/infrastructure/project/saga-permission-service.ts:44

```ts
export type SagaMemberPermissionStateVm = {
  readonly memberId: string;
  readonly userId: string;
  readonly role: SagaRole;
  readonly status: string;
  readonly bundleId: SagaBundleId | null;
  readonly canSetBundle: boolean;
};
```

### src/infrastructure/project/saga-permission-service.ts:53

```ts
export type SagaAssetBindingVm = {
  readonly id: string;
  readonly assetKind: SagaAssetKind;
  readonly assetId: string;
  readonly reveal: SagaRevealStatus;
  readonly label: string;
  readonly worldPlaceId?: string | null;
};
```

### src/infrastructure/project/saga-permission-service.ts:147

```ts
export const sagaPermissionService = {
  async getMyPermissions(sagaPublicId: string): Promise<SagaMyPermissionsVm> {
    assertHost();
    const publicId = sagaPublicId.trim().toUpperCase();
    const data = await fetchHostMySagaPermissions(publicId);
    return parseMyPermissions(data);
  },

  async listMemberPermissionState(
    sagaPublicId: string,
  ): Promise<SagaMemberPermissionStateVm[]> {
    assertHost();
    const publicId = sagaPublicId.trim().toUpperCase();
    const data = await listHostSagaMemberPermissionState(publicId);
    const members =
      data && typeof data === 'object' && Array.isArray((data as { members?: unknown }).members)
        ? (data as { members: unknown[] }).members
        : Array.isArray(data)
          ? data
          : [];
    return parseMemberState(members);
  },

  async setMemberBundle(input: {
    projectId: string;
    memberId: string;
    bundleId: SagaBundleId;
  }): Promise<void> {
    assertHost();
    await setHostSagaMemberBundle(input.projectId, input.memberId, input.bundleId);
  },

  async assignMemberRole(input: {
    projectId: string;
    userId: string;
    role: SagaRole;
    demoteActorToRole?: 'co_gm' | 'player' | 'spectator' | null;
  }): Promise<{
    readonly memberId: string;
    readonly userId: string;
    readonly role: SagaRole;
    readonly previousRole: SagaRole;
  }> {
    assertHost();
    return assignHostProjectMemberRole(input.projectId, {
      userId: input.userId,
      role: input.role,
      demoteActorToRole: input.demoteActorToRole ?? null,
    });
  },

  async listBindings(
    sagaPublicId: string,
    assetKind?: SagaAssetKind | null,
  ): Promise<SagaAssetBindingVm[]> {
    assertHost();
    const publicId = sagaPublicId.trim().toUpperCase();
    const data = await listHostSagaBindings(publicId, assetKind ?? null);
    const bindings =
      data && typeof data === 'object' && Array.isArray((data as { bindings?: unknown }).bindings)
        ? (data as { bindings: unknown[] }).bindings
        : Array.isArray(data)
          ? data
          : [];
    return parseBindings(bindings);
  },

  async setBindingReveal(input: {
    projectId: string;
    bindingId: string;
    reveal: SagaRevealStatus;
  }): Promise<SagaAssetBindingVm> {
    assertHost();
    const data = await setHostSagaBindingReveal(
      input.projectId,
      input.bindingId,
      input.reveal,
    );
    const parsed = parseBindings([data]);
    if (parsed.length === 0) {
      throw new Error('Sichtbarkeit konnte nicht gelesen werden');
    }
    return parsed[0]!;
  },

  async getLoreTimeline(sagaPublicId: string): Promise<SagaLoreTimelineVm> {
    assertHost();
    const publicId = sagaPublicId.trim().toUpperCase();
    const data = await fetchHostSagaLoreTimeline(publicId);
    return parseSagaLoreTimeline(data);
  },
};
```


## Remaining backend helper operations

### src/infrastructure/project/project-service.ts:401

```ts
async leaveProject(projectId: string): Promise<void> {
    assertHost();
    const userId = await getAuthenticatedUserId();
    await projectMemberService.leave(projectId, userId);
  }
```


## Verification source manifest

| Path | SHA-256 |
|---|---|
| `src/domains/project/contracts/project.types.ts` | `df16159b7839f496da9a0356ded67ef2008761d0f8bda2e6721ac5da82e0ad8a` |
| `src/domains/project/contracts/saga-overview.ts` | `f7d1d8fd39797198e4a0cdad595075180cd6cfd83efb90b685288d296608698b` |
| `src/domains/saga/permissions/catalog.ts` | `fa18a08f5e4fd9db4886aa51e89858769d2fa84853d3109df36a1db8913ee3c7` |
| `src/domains/saga/permissions/index.ts` | `27ab6076d9afb89c5dc6d0bf11b9a0e3502efade690cd7dba2973e2acad24bba` |
| `src/domains/saga/permissions/lore-timeline.ts` | `f245a4b02ce971d772808ddcdb70944992ba7f8cb0fbc1d012e5f6c93e11b48b` |
| `src/domains/saga/roles.ts` | `e544fa7b1576b974374cd8d1e339aee9ee89f2730f426eb7f46e457f01774a23` |
| `src/domains/session/contracts/session-lifecycle.ts` | `c70eb365aa31906dc8cd8f7a3cc2c5ed1141b5bab8489a1d56ced8a41c1ce5be` |
| `src/infrastructure/host/host-library-assets-http.ts` | `a0e00943d53279f4679d1257f72bc0f407d6e98e2c9a14edb6fd6d90fa9f954b` |
| `src/infrastructure/host/host-library-http-core.ts` | `f458452461d6472158ea16b2c397196cfd5928eab8566153301e0d137dfce037` |
| `src/infrastructure/host/host-library-http.ts` | `375ba0562ead3f0bf08ef8d1a1728b000fe49b62ff43341bd66ad9c2a102efe9` |
| `src/infrastructure/host/host-library-npcs-http.ts` | `f572ebf558947a638d958108113287b87bdc0a3beb8b0864b16fe8a5f64fffb4` |
| `src/infrastructure/host/host-library-presets-avatars-http.ts` | `cce953554c01e253b066d7eeb8ace9e8017f24b8d61ac6ec02b0f8e7623d775f` |
| `src/infrastructure/host/host-project-http.ts` | `7c82794e233e9cc3fef618b44d85ae98908bb514366bf21e0f3597c7cc0ffb0a` |
| `src/infrastructure/host/host-session-http.ts` | `b1a82343998a49454cef91bbd20232c5b76cd14e511795c95822fa930e348980` |
| `src/infrastructure/project/host-project-adapter.ts` | `eb2284fe72bf5df691a618f0a2ca81612b6316f400dcefb9e53ee03a39a36f61` |
| `src/infrastructure/project/host-project-ports.contract.ts` | `535f6293d3585e6f3fd63770ce2b5dd2710f36e8a1f76e284587abe5cc5ffe3f` |
| `src/infrastructure/project/project-member-service.ts` | `40fc648e091c11dcdcf4535747d9db0cd6dc5da9e475663c3ff60dff9a53e594` |
| `src/infrastructure/project/project-service.ts` | `77882fa2667494b9a9cf50498418a31da37b33bf1d2472a9725f017f00778527` |
| `src/infrastructure/project/saga-overview-service.ts` | `29f68ebd797d4fc19e5aaede3860e9bd2984bc7123fb37e4557f4a5ea5407a28` |
| `src/infrastructure/project/saga-permission-service.ts` | `5d992590d34b2dd24b0eb7f9baa4b32c2d755f1632ece056c104f9420c44274b` |
| `src/lib/authenticatedUser.ts` | `1f43db6ca10752b282e52649876cac78400672cfb998ec41a3ee77c23e93617b` |
| `src/lib/hostAuthBridge.ts` | `83145595ddfda4a835910eda38614cf05fcec6a024bc1d63a67a345cbcb13e0f` |
| `src/lib/localAdmin.ts` | `103feaea892b0582022557ff81cef61105f3d9ed4eb421a20d8b0b415c2de498` |
| `src/lib/networkTimeout.ts` | `835466d4cd28abcdd579116b13a14e23b50f7308cd1e9aedf114d851f6aef851` |

