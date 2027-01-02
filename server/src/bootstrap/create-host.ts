/**
 * Composition root — wires modules, use-cases, auth, and HTTP once at start.
 * Location: server/src/bootstrap/create-host.ts
 */
import { createServer, type Server } from 'node:http';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { toNodeHandler } from 'better-auth/node';
import { loadConfig } from '../config/load-config.ts';
import { createIdentityPorts, type AuthRuntimeHolder } from '../modules/identity/index.ts';
import { createPermissionsPorts, isSagaGmRole } from '../modules/permissions/index.ts';
import { createOpsPorts, ensureHostMetadata, getHostMetadata, isHostOwnerActor } from '../modules/ops/index.ts';
import { createWorldPorts, createWorldPortsStub, createSqliteWorldWriteStore, type WorldPorts } from '../modules/world/index.ts';
import { createProjectPorts } from '../modules/project/index.ts';
import { createProjectInfraPorts, createProjectInfraPortsStub, type ProjectInfraPorts } from '../application/project-infra/index.ts';
import { createSagaInfraPorts, createSagaInfraPortsStub, type SagaInfraPorts } from '../application/saga-infra/index.ts';
import { createAssetPorts, createAssetPortsStub, type AssetPorts } from '../assets/index.ts';
import { createResumableUploadPorts, createResumableUploadPortsStub, type ResumableUploadPorts } from '../assets/uploads/index.ts';
import { createMediaPorts, type MediaPorts } from '../modules/media/index.ts';
import { createAiPorts, createAiPortsStub, createAibertoRateLimitStore, fetchOllamaEndpointModels, type AiPorts } from '../modules/ai/index.ts';
import { createRulesetPorts, createRulesetPortsStub, type RulesetPorts } from '../modules/rulesets/index.ts';
import {
  createLookPorts,
  createLookPortsStub,
  analyzeLookReferencesWithVision,
  createLookReferenceMediaStore,
  createLookReferenceRateLimitStore,
  resolveLookRefRateLimit,
  resolveLookRefVisionProviderConfig,
  type LookProfilePorts,
} from '../modules/look/index.ts';
import {
  createNpcCreaturePorts,
  createNpcCreaturePortsStub,
  type NpcCreaturePorts,
} from '../modules/npc-creature/index.ts';
import {
  createUserProfilePorts,
  createUserProfilePortsStub,
  type UserProfilePorts,
} from '../modules/user-profile/index.ts';
import {
  createSagaPorts,
  createSagaPortsStub,
  type SagaPorts,
} from '../modules/saga/index.ts';
import { createCharacterPorts, type CharacterPorts } from '../modules/character/index.ts';
import { createInventoryPorts, type InventoryPorts } from '../modules/inventory/index.ts';
import {
  createMarketplacePorts,
  createMarketplacePortsStub,
  type MarketplacePorts,
} from '../modules/marketplace/index.ts';
import {
  createLorekeeperPorts,
  createLorekeeperPortsStub,
  type LorekeeperPorts,
} from '../modules/lorekeeper/index.ts';
import { createModsPorts, createModsPortsStub, type ModsPorts } from '../modules/mods/index.ts';
import { createSessionInfraPorts, type SessionInfraPorts } from '../modules/session/session-infra-ports.ts';
import { syncProjectMemberSessionWriteAccess } from '../modules/session/index.ts';
import { createSqliteWorldReadStore } from '../repositories/world/sqlite-world-read-store.ts';
import { createHealthUseCase } from '../application/health/index.ts';
import { createTransportUseCase } from '../application/transport/index.ts';
import { createAiProviderCredentialsUseCases } from '../application/ai-provider-credentials/index.ts';
import { createOllamaSettingsUseCases } from '../application/ollama-settings/index.ts';
import {
  createCharacterLoreUseCases,
  generateCharacterLoreStory,
  type CharacterLoreUseCases,
} from '../application/character-lore/index.ts';
import {
  createAibertoAskUseCases,
  resolveAibertoAskRateLimit,
  type AibertoAskUseCases,
} from '../application/aiberto-ask/index.ts';
import {
  createAibertoToolsUseCases,
  resolveAibertoToolsBudget,
  type AibertoToolsUseCases,
} from '../application/aiberto-tools/index.ts';
import {
  createMcpFacadeUseCases,
  type McpFacadeUseCases,
} from '../application/mcp/index.ts';
import { loadLinkedActorIdsForSync, loadLinkedSoloActorIds } from '../auth/solo/index.ts';
import {
  createSessionRecapGenerateUseCases,
  createSqliteSessionRecapGenerateStore,
  generateSessionRecapStory,
  hydrateSessionRecapGenerateStoreFromDb,
  persistSessionRecapGenerateDraft,
  resolveSessionRecapRateLimit,
  type SessionRecapGenerateUseCases,
} from '../application/session-recap/index.ts';
import {
  createSessionMediaTokenUseCases,
  hydrateSessionMediaTokenFromDb,
  type SessionMediaTokenUseCases,
} from '../application/session-media-token/index.ts';
import { createSessionMediaTokenStore } from '../modules/session/session-media-token.ts';
import {
  createLookReferenceAnalysisHttpUseCases,
  type LookReferenceAnalysisUseCases,
} from '../application/look-reference-analysis/index.ts';
import {
  createSqliteCharacterLoreStore,
  resolveCharacterLoreRateLimit,
} from '../modules/character/character-lore.ts';
import {
  createSessionPorts,
  createSessionProjectLookup,
} from '../modules/session/index.ts';
import {
  createLobbyReadyHub,
  createRealtimeSessionRooms,
  createRuntimeStreamHub,
  type RealtimeFanoutMessage,
} from '../realtime/index.ts';
import { createRouteHandler, sendJson } from '../http/route-registry.ts';
import { createHostErrorLogger, handleHttpServerFallbackError } from '../http/host-error-logger.ts';
import {
  bootstrapHostPersistence,
  type HostDatabase,
} from '../persistence/index.ts';
import {
  createAuthRateLimitStore,
  createCookieAuthProfile,
  wrapCookieAuthHandler,
  attachSessionWebSocket,
  ensureSoloIdentityFile,
  type HostBetterAuth,
} from '../auth/index.ts';
import { provision_auenwelt_test_saga } from '../application/commands/provision_auenwelt_test_saga.ts';
import { resolveCredentialsEncryptionKey } from './credentials-encryption-key.ts';
import {
  buildCharacterLoreReferences,
  createHostMeshyBundle,
  createUserTextProviderResolvers,
} from './create-host-ai-helpers.ts';
import {
  createTouchRecorders,
  fingerprintDataDir,
  redactLogMessage,
  type HostInstance,
} from './create-host-lifecycle.ts';

export type { HostInstance } from './create-host-lifecycle.ts';

export function createHost(env: NodeJS.ProcessEnv = process.env): HostInstance | { error: string; code: number } {
  try {
    const loaded = loadConfig(env);
    if ('code' in loaded) {
      return { error: loaded.message, code: 1 };
    }
    const config = loaded;
    const dataDirFingerprint = fingerprintDataDir(config.dataDir);
    const identityResult = ensureSoloIdentityFile(config.dataDir);
    if (!identityResult.ok) {
      return { error: identityResult.error, code: 1 };
    }
    const actorId = identityResult.actorId;

    // B-10 / SC-06: solo may persist a local key once; remote never auto-mints.
    // Env always wins. Invalid/corrupt material fails closed (no hardcoded default).
    const encKeyResult = resolveCredentialsEncryptionKey({
      dataDir: config.dataDir,
      mode: config.mode,
      envRaw: env.CREDENTIALS_ENCRYPTION_KEY,
    });
    if (!encKeyResult.ok) {
      return { error: encKeyResult.error, code: 1 };
    }
    const aiEnv: NodeJS.ProcessEnv = { ...env };
    if (encKeyResult.keyRaw) {
      aiEnv.CREDENTIALS_ENCRYPTION_KEY = encKeyResult.keyRaw;
    }

    const persistence = bootstrapHostPersistence({ dataDir: config.dataDir });
    if (!persistence.ok) {
      const step = persistence.failedStepId ? ` (failed step: ${persistence.failedStepId})` : '';
      return { error: `${persistence.error}${step}`, code: 1 };
    }
    let db: HostDatabase | null = persistence.db;
    const schemaVersion = persistence.schemaVersion;
    if (db) {
      ensureHostMetadata(db, {
        hostOwnerUserId: actorId,
        authMode: config.mode === 'remote' ? 'selfhost-internet' : 'studio-local',
      });
    }
    const hostOwnership = db
      ? {
          isHostOwnerActor: (ids: readonly string[]) => isHostOwnerActor(db!, ids),
          getHostOwnerUserId: () => getHostMetadata(db!)?.hostOwnerUserId ?? null,
        }
      : null;

    // Solo product default: Terra Cona must exist without a separate opt-in.
    if (db) {
      try {
        const seeded = provision_auenwelt_test_saga({ db })(
          { kind: 'solo-local', actorId },
          {},
        );
        if (!seeded.ok) {
          return {
            error: `terra-cona-default-seed-failed: ${seeded.error}`,
            code: 1,
          };
        }
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        return {
          error: `terra-cona-default-seed-failed: ${redactLogMessage(message)}`,
          code: 1,
        };
      }
    }

    let ready = false;
    let acceptingMutations = true;
    let server: Server | null = null;
    let authDbClose: (() => void) | null = null;
    let betterAuth: HostBetterAuth | null = null;
    const authRuntime: AuthRuntimeHolder = {
      auth: null,
      origin: null,
      trustedOrigins: config.auth?.trustedOrigins ?? [],
    };

    const identity = createIdentityPorts(actorId, authRuntime, config.dataDir);
    let permissionsRef: ReturnType<typeof createPermissionsPorts> | null = null;
    const project = createProjectPorts(db ?? undefined, {
      onRoleChange: db
        ? (projectId, changes) => {
            for (const c of changes) {
              if (isSagaGmRole(c.previousRole) && !isSagaGmRole(c.role)) {
                permissionsRef?.sagaGovernance?.syncMemberRoleDemotion(projectId, c.memberId);
              }
              syncProjectMemberSessionWriteAccess(db!, projectId, loadLinkedActorIdsForSync(config.dataDir, c.userId), c.role === null ? 'revoke' : isSagaGmRole(c.role));
            }
          }
        : undefined,
    });
    const permissions = createPermissionsPorts(
      db,
      { actorHasAccessToSaga: project.actorHasAccessToSaga },
      project,
      hostOwnership,
    );
    permissionsRef = permissions;
    const world: WorldPorts = db
      ? createWorldPorts({
          authorize: permissions.authorize,
          store: createSqliteWorldReadStore(db),
          writeStore: createSqliteWorldWriteStore(db),
          db,
          actorCanAccessWorld: project.actorCanAccessWorld,
          resolveSagaProjectForWorld: project.resolveProjectIdForWorldAndPublicId,
          isActiveProjectMember: (projectId, actorIds) =>
            project.isActiveMember(projectId, actorIds) ||
            project.isProjectGm(projectId, actorIds),
          worldHasProjects: project.worldHasProjects,
        })
      : createWorldPortsStub();
    const largeUploadsEnabled = env.SAGATREE_LARGE_UPLOADS === '1';
    const assets: AssetPorts = db
      ? createAssetPorts({
          dataDir: config.dataDir,
          db,
          authorize: permissions.authorize,
          // Elevated finalize only when large-upload capability is on (#939).
          allowElevatedPublish: largeUploadsEnabled,
        })
      : createAssetPortsStub();
    const uploads: ResumableUploadPorts = db
      ? createResumableUploadPorts({
          dataDir: config.dataDir,
          db,
          authorize: permissions.authorize,
          assets,
          enabled: largeUploadsEnabled,
        })
      : createResumableUploadPortsStub(false);
    // Media owns asset-table policy surface; codecs remain in browser optimizer (infra-media).
    const media = createMediaPorts();
    const ai: AiPorts = db
      ? createAiPorts({ db, env: aiEnv, fetchModels: fetchOllamaEndpointModels })
      : createAiPortsStub();
    const aiCredentials = createAiProviderCredentialsUseCases(ai);
    const aiOllama = createOllamaSettingsUseCases(ai);

    const characterLoreReferences = buildCharacterLoreReferences(db, project);
    const {
      resolveCharacterLoreProviderForUser,
      resolveAibertoTextProviderForUser,
      resolveSessionRecapProviderForUser,
    } = createUserTextProviderResolvers({ ai, env, aiEnv });

    const characterLore: CharacterLoreUseCases = createCharacterLoreUseCases({
      store: db ? createSqliteCharacterLoreStore(db) : undefined,
      references: characterLoreReferences,
      resolveProvider: resolveCharacterLoreProviderForUser,
      generateStory: generateCharacterLoreStory,
      rateLimitPerMinute: resolveCharacterLoreRateLimit(
        env.CHARACTER_AI_RATE_LIMIT_PER_MINUTE,
      ),
    });

    const aibertoAsk: AibertoAskUseCases = createAibertoAskUseCases({
      envGet: (key) => env[key],
      authorize: (actor) => permissions.authorize('aiberto.ask', actor, {}),
      resolveProvider: resolveAibertoTextProviderForUser,
      rateLimitStore: createAibertoRateLimitStore(),
      rateLimitPerMinute: resolveAibertoAskRateLimit(
        env.AIBERTO_ASK_RATE_LIMIT_PER_MINUTE ||
          env.AIBERTO_AI_RATE_LIMIT_PER_MINUTE ||
          env.CHARACTER_AI_RATE_LIMIT_PER_MINUTE,
      ),
    });

    const lookVisionConfig = resolveLookRefVisionProviderConfig((key) => env[key]);
    const lookMediaStore = createLookReferenceMediaStore(config.dataDir);
    const lookReferenceAnalysis: LookReferenceAnalysisUseCases =
      createLookReferenceAnalysisHttpUseCases({
        rateLimit: createLookReferenceRateLimitStore(),
        rateLimitPerMinute: resolveLookRefRateLimit(
          env.LOOK_AI_RATE_LIMIT_PER_MINUTE || env.CHARACTER_AI_RATE_LIMIT_PER_MINUTE,
        ),
        providerConfigured: lookVisionConfig !== null,
        fetchStorageBytes: (storagePath, ownerUserId) =>
          lookMediaStore.fetchOwnerBytes(storagePath, ownerUserId),
        analyzeVision: lookVisionConfig
          ? (images, displayNameHint) =>
              analyzeLookReferencesWithVision(lookVisionConfig, images, displayNameHint)
          : undefined,
      });

    const sessionRecapGenerate: SessionRecapGenerateUseCases =
      createSessionRecapGenerateUseCases({
        store: db ? createSqliteSessionRecapGenerateStore(db) : undefined,
        resolveProvider: resolveSessionRecapProviderForUser,
        generateSummary: generateSessionRecapStory,
        rateLimitPerMinute: resolveSessionRecapRateLimit(
          env.SESSION_RECAP_AI_RATE_LIMIT_PER_MINUTE ||
            env.CHARACTER_AI_RATE_LIMIT_PER_MINUTE,
        ),
        hydrateSession: db
          ? (sessionId, store) =>
              hydrateSessionRecapGenerateStoreFromDb(db, store, sessionId)
          : undefined,
        afterDraftPersist: db
          ? (row) => persistSessionRecapGenerateDraft(db, row)
          : undefined, // returns ok/approved-locked for race safety
      });

    // CUT-19 — LiveKit media token. Host SQLite replaces Supabase config flags.
    const livekitApiKey = (env.LIVEKIT_API_KEY ?? '').trim();
    const livekitApiSecret = (env.LIVEKIT_API_SECRET ?? '').trim();
    const livekitUrl = (env.LIVEKIT_URL ?? '').trim();
    const livekitConfig =
      livekitApiKey && livekitApiSecret && livekitUrl
        ? { apiKey: livekitApiKey, apiSecret: livekitApiSecret, url: livekitUrl }
        : null;
    const sessionMediaTokenStore = createSessionMediaTokenStore({
      livekit: livekitConfig,
      supabaseConfigured: Boolean(db),
      membershipLookupConfigured: Boolean(db),
    });
    const sessionMediaToken: SessionMediaTokenUseCases =
      createSessionMediaTokenUseCases({
        store: sessionMediaTokenStore,
        hydrateSession: db
          ? (sessionId) => hydrateSessionMediaTokenFromDb(db, sessionId)
          : undefined,
      });
    const rulesets: RulesetPorts = db
      ? createRulesetPorts({ db, authorize: permissions.authorize })
      : createRulesetPortsStub();
    const look: LookProfilePorts = db ? createLookPorts({ db }) : createLookPortsStub();
    const character = db ? createCharacterPorts(db) : createCharacterPorts();
    const inventory = db
      ? createInventoryPorts({
          db,
          world: {
            canReadWorldProfile: (actorIds, worldProfileId) => {
              if (project.actorCanAccessWorld(actorIds, worldProfileId)) return true;
              return world.canEditWorld(actorIds, worldProfileId);
            },
            canEditWorldProfile: (actorIds, worldProfileId) =>
              world.canEditWorld(actorIds, worldProfileId),
          },
          character: {
            getOwned: (actorId, characterId) =>
              character.getOwnedInventoryColumns(actorId, characterId),
            putOwned: (
              actorId,
              characterId,
              inventoryJson,
              schemaVersion,
              updatedAt,
              revalidateUnderLock,
            ) =>
              character.putOwnedInventoryColumns(
                actorId,
                characterId,
                inventoryJson,
                schemaVersion,
                updatedAt,
                revalidateUnderLock,
              ),
          },
        })
      : createInventoryPorts();
    const marketplace: MarketplacePorts = db
      ? createMarketplacePorts({ db })
      : createMarketplacePortsStub();
    const lorekeeper: LorekeeperPorts = db
      ? createLorekeeperPorts({ db, project, world })
      : createLorekeeperPortsStub();
    const mods: ModsPorts = db ? createModsPorts({ db, authorize: permissions.authorize }) : createModsPortsStub();
    const saga: SagaPorts = db
      ? createSagaPorts({
          db,
          authorize: permissions.authorize,
          project,
          loreAcl: permissions.sagaGovernance,
          world: {
            canEditWorld: (ids, worldId) => world.canEditWorld(ids, worldId),
            appendPromotedLoreFact: (worldId, fact) =>
              world.appendPromotedLoreFact(worldId, fact),
          },
          characterNames: { getDisplayName: (id) => character.getDisplayName(id) },
          hostOwnership,
        })
      : createSagaPortsStub();
    const sessionProjectLookup = db ? createSessionProjectLookup(db) : null;
    const npcCreature: NpcCreaturePorts = db && sessionProjectLookup
      ? createNpcCreaturePorts({
          db,
          project,
          session: {
            sessionProjectId: (sessionId) =>
              sessionProjectLookup.projectIdForSession(sessionId),
            sessionBelongsToProject: (sessionId, projectId) =>
              sessionProjectLookup.projectIdForSession(sessionId) === projectId,
          },
          world: {
            canReadWorldProfile: (actorIds, worldProfileId) => {
              if (project.actorCanAccessWorld(actorIds, worldProfileId)) return true;
              return world.canEditWorld(actorIds, worldProfileId);
            },
            canEditWorldProfile: (actorIds, worldProfileId) =>
              world.canEditWorld(actorIds, worldProfileId),
          },
        })
      : createNpcCreaturePortsStub();
    const userProfile: UserProfilePorts = db
      ? createUserProfilePorts({
          db,
          dataDir: config.dataDir,
          // FE-HOST-08: authenticated display URL for AccountAvatarSection <img>.
          signAvatarUrl: (path) => {
            if (!path) return null;
            const base = config.auth?.baseURL?.replace(/\/$/, '') ?? '';
            if (!base) return null;
            return `${base}/api/v1/user-profile/me/avatar`;
          },
        })
      : createUserProfilePortsStub();
    const ops = createOpsPorts({
      isReady: () => ready,
      acceptMutations: () => acceptingMutations,
      dataDirFingerprint,
      authEnabled: Boolean(config.auth),
      defaultPort: config.port,
      bindHost: config.host,
      trustedOrigins: config.auth?.trustedOrigins,
      db,
    });
    const health = createHealthUseCase(ops);
    const transport = createTransportUseCase({
      permissions,
      acceptMutations: () => acceptingMutations,
    });

    const fanoutLogPath = join(config.dataDir, 'realtime-fanout.jsonl');
    /** MP-A02 (#1355) — role-filtered runtime SSE fan-out hub. */
    const runtimeStreamHub = createRuntimeStreamHub();
    const onFanout = (message: RealtimeFanoutMessage) => {
      writeFileSync(
        fanoutLogPath,
        `${JSON.stringify({
          at: new Date().toISOString(),
          sessionId: message.sessionId,
          roomId: message.roomId,
          actorId: message.actorId,
          revision: message.revision,
          kind: message.kind,
        })}\n`,
        { flag: 'a', encoding: 'utf8' },
      );
      if (message.snapshot) {
        runtimeStreamHub.publish({
          sessionId: message.sessionId,
          actorId: message.actorId,
          revision: message.revision,
          kind: message.kind,
          actorUserId: message.actorUserId ?? '',
          payload: message.payload ?? {},
          snapshot: message.snapshot as unknown as Record<string, unknown>,
        });
      }
    };

    // Session runtime + realtime rooms share one onCommitted publisher (ADR-ST-08).
    // Project ports required for lifecycle/access/recap ACL (create_project_session etc.).
    let realtimeRooms: ReturnType<typeof createRealtimeSessionRooms> | undefined;
    const sessionPorts = db
      ? createSessionPorts({
          db,
          project,
          onCommitted: (event) => {
            realtimeRooms?.onCommitted(event);
          },
        })
      : null;
    realtimeRooms = sessionPorts
      ? createRealtimeSessionRooms({
          session: sessionPorts,
          onFanout,
          onRevoked: (sessionId, actorId) => {
            runtimeStreamHub.revokeActor(sessionId, actorId);
          },
        })
      : undefined;
    /** CUT-04b — ephemeral lobby ready (host realtime fan-out; not durable). */
    const lobbyReadyHub = createLobbyReadyHub();
    const sessionInfraPorts = sessionPorts
      ? createSessionInfraPorts(sessionPorts, { permissions })
      : null;

    // AIB-06 — after character/inventory/world/session ports exist (Owned + policy).
    const aibertoTools: AibertoToolsUseCases = createAibertoToolsUseCases({
      envGet: (key) => env[key],
      authorize: (actor) => permissions.authorize('aiberto.tools', actor, {}),
      authorizeWorldRead: (actor, resource) =>
        permissions.authorize('world.read', actor, resource),
      character,
      inventory,
      world,
      session: sessionPorts,
      npcCreature,
      lorekeeper,
      ...(db ? { db } : {}),
      rateLimitStore: createAibertoRateLimitStore(),
      budgetPerMinute: resolveAibertoToolsBudget(env.AIBERTO_TOOLS_RATE_LIMIT_PER_MINUTE),
    });

    // AIB-08 — MCP facade over the exact same AIBERTO_TOOL_REGISTRY (flag default off).
    const mcp: McpFacadeUseCases = createMcpFacadeUseCases({
      envGet: (key) => env[key],
      hostMode: config.mode,
      db,
      aibertoTools,
      resolveLinkedSoloActorIds: (remoteAccountId) =>
        loadLinkedSoloActorIds(config.dataDir, remoteAccountId),
      rateLimitStore: createAibertoRateLimitStore(),
      budgetPerMinute: resolveAibertoToolsBudget(env.AIBERTO_TOOLS_RATE_LIMIT_PER_MINUTE),
    });

    const projectInfra: ProjectInfraPorts =
      db && sessionPorts
        ? createProjectInfraPorts({
            project,
            character,
            saga,
            world,
            permissions,
            session: sessionPorts,
            db,
          })
        : createProjectInfraPortsStub();

    const sagaInfra: SagaInfraPorts = db
      ? createSagaInfraPorts({ saga, project, world })
      : createSagaInfraPortsStub();

    const { recordPing, tryAuthorizedProjectTouch, tryAuthorizedWorldTouch } =
      createTouchRecorders({
        dataDir: config.dataDir,
        isAcceptingMutations: () => acceptingMutations,
      });

    // Handler is created once; authHandlerRef filled after cookie profile init in start().
    const authHandlerRef: { current: ReturnType<typeof wrapCookieAuthHandler> | null } = {
      current: null,
    };
    // Prefer Better Auth public origin; fall back to same-origin relative asset URLs.
    const assetPublicOrigin =
      config.auth?.baseURL?.replace(/\/$/, '') ||
      (config.host && config.port
        ? `http://${config.host === '0.0.0.0' ? '127.0.0.1' : config.host}:${config.port}`
        : '');
    const {
      itemThumbnail,
      itemModel3d,
      characterAvatarMeshy,
      ensureItemThumbnailDefinition,
      ensureItemModel3dDefinition,
    } = createHostMeshyBundle({
      env,
      assetPublicOrigin,
      ai,
      assets,
      inventory,
      world,
    });

    const errorLogger = createHostErrorLogger({ dataDir: config.dataDir });
    const handler = createRouteHandler({
      health,
      ops,
      permissions,
      identity,
      transport,
      realtime: realtimeRooms,
      runtimeStream: runtimeStreamHub,
      lobbyReady: lobbyReadyHub,
      hostMode: config.mode,
      trustedOrigins: config.auth?.trustedOrigins ?? [],
      recordPing,
      authHandlerRef,
      tryAuthorizedProjectTouch,
      tryAuthorizedWorldTouch,
      aiCredentials,
      aiOllama,
      characterLore,
      aibertoAsk,
      aibertoTools,
      mcp,
      lookReferenceAnalysis,
      characterAvatarMeshy,
      sessionRecapGenerate,
      sessionMediaToken,
      itemThumbnail,
      ensureItemThumbnailDefinition,
      itemModel3d,
      ensureItemModel3dDefinition,
      character,
      world,
      npcCreature,
      look,
      inventory,
      project,
      sessionLookup: sessionProjectLookup,
      sessionInfra: sessionInfraPorts,
      projectInfra,
      sagaInfra,
      assets,
      marketplace,
      rulesets,
      userProfile,
      lorekeeper,
      mods,
      rateLimitStore: createAuthRateLimitStore({ db }),
      errorLogger,
    });

    return {
      config,
      dataDirFingerprint,
      schemaVersion,
      world,
      assets,
      uploads,
      media,
      ai,
      rulesets,
      look,
      character,
      inventory,
      marketplace,
      lorekeeper,
      mods,
      sessionInfra: sessionInfraPorts,
      npcCreature,
      userProfile,
      projectInfra,
      sagaInfra,
      saga,
      getAuth: () => betterAuth,
      isReady: () => ready,
      acceptMutations: () => acceptingMutations,
      async start() {
        if (server) return;

        if (config.auth) {
          const authDbPath = join(config.dataDir, 'auth.sqlite');
          const created = await createCookieAuthProfile({
            databasePath: authDbPath,
            baseURL: config.auth.baseURL,
            secret: config.auth.secret,
            trustedOrigins: config.auth.trustedOrigins,
            cookieSecure: config.auth.cookieSecure,
            allowDemoPasswords: env.SAGATREE_ALLOW_DEMO_PASSWORDS === '1',
          });
          if (!created.ok) {
            throw new Error(created.error);
          }
          betterAuth = created.auth;
          authRuntime.auth = created.auth;
          authRuntime.origin = config.auth.baseURL;
          authRuntime.trustedOrigins = config.auth.trustedOrigins;
          authDbClose = () => {
            try {
              created.db.close();
            } catch {
              /* ignore */
            }
          };
          authHandlerRef.current = wrapCookieAuthHandler(
            toNodeHandler(created.auth),
            config.auth.baseURL,
            { db },
          );
        }

        server = createServer((req, res) => {
          void Promise.resolve(handler(req, res)).catch((err) => {
            handleHttpServerFallbackError(errorLogger, req, res, err, sendJson);
          });
        });

        if (betterAuth && config.auth) {
          attachSessionWebSocket(server, {
            auth: betterAuth,
            origin: config.auth.baseURL,
            trustedOrigins: config.auth.trustedOrigins,
          });
        }

        await new Promise<void>((resolve, reject) => {
          server!.once('error', (err: NodeJS.ErrnoException) => {
            ready = false;
            reject(err);
          });
          server!.listen(config.port, config.host, () => {
            ready = true;
            resolve();
          });
        });
      },
      async stop() {
        acceptingMutations = false;
        ready = false;
        runtimeStreamHub.closeAll();
        const current = server;
        server = null;
        betterAuth = null;
        authRuntime.auth = null;
        authRuntime.origin = null;
        authHandlerRef.current = null;
        if (authDbClose) {
          authDbClose();
          authDbClose = null;
        }
        if (db) {
          try {
            db.close();
          } catch {
            /* ignore */
          }
          db = null;
        }
        if (!current) return;
        await new Promise<void>((resolve, reject) => {
          current.close((err) => (err ? reject(err) : resolve()));
        });
      },
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return { error: redactLogMessage(message), code: 1 };
  }
}
