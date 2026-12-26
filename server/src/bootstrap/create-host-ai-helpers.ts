/**
 * Extracted AI provider resolution, character-lore reference, and Meshy seeding helpers.
 * Location: server/src/bootstrap/create-host-ai-helpers.ts
 */
import type { Actor } from '../modules/identity/index.ts';
import type { AiPorts } from '../modules/ai/index.ts';
import { resolveTextInferenceProviderConfig } from '../modules/ai/index.ts';
import {
  decryptProviderSecret,
  parseCredentialsEncryptionKey,
} from '../modules/ai/internal/crypto.ts';
import { OLLAMA_NONE_SECRET, OLLAMA_PROVIDER_ID } from '../modules/ai/internal/registry.ts';
import { assertSafeOllamaBaseUrl } from '../modules/ai/internal/ollama-url-policy.ts';
import { resolveStoredTextProvider } from '../modules/ai/internal/text-provider-resolve.ts';
import { resolveCharacterLoreProviderConfig } from '../application/character-lore/index.ts';
import { resolveSessionRecapProviderConfig } from '../application/session-recap/index.ts';
import type {
  CharacterLoreProjectRow,
  CharacterLoreReferencePorts,
  CharacterLoreWorldRow,
} from '../modules/character/character-lore.ts';
import type { InventoryPorts } from '../modules/inventory/index.ts';
import {
  createItemThumbnailStore,
  seedItemThumbnailDefinition,
  type ItemThumbnailStore,
} from '../modules/inventory/item-thumbnail.ts';
import {
  createItemModel3dStore,
  seedItemModel3dDefinition,
  type ItemModel3dStore,
} from '../modules/inventory/item-model3d.ts';
import { createCharacterAvatarMeshyStore } from '../modules/character/character-avatar-meshy.ts';
import {
  createItemThumbnailUseCases,
  type ItemThumbnailUseCases,
} from '../application/item-thumbnail/index.ts';
import {
  createItemModel3dUseCases,
  type ItemModel3dUseCases,
} from '../application/item-model3d/index.ts';
import {
  createCharacterAvatarMeshyUseCases,
  type CharacterAvatarMeshyUseCases,
} from '../application/character-avatar-meshy/index.ts';
import type { AssetPorts } from '../assets/index.ts';
import type { WorldPorts } from '../modules/world/index.ts';
import type { HostDatabase } from '../persistence/index.ts';

type ProjectLookupForLore = {
  getProject: (projectId: string) =>
    | {
        readonly ok: true;
        readonly value: {
          readonly id: string;
          readonly title: string;
          readonly description: string | null;
          readonly worldId: string | null;
          readonly gmUserId: string;
        };
      }
    | { readonly ok: false; readonly error: string };
  isActiveMember: (projectId: string, actorIds: readonly string[]) => boolean;
  isProjectGm: (projectId: string, actorIds: readonly string[]) => boolean;
};

export function buildCharacterLoreReferences(
  db: HostDatabase | null,
  project: ProjectLookupForLore,
): CharacterLoreReferencePorts {
  return {
    getProject: async (projectId) => {
      const result = project.getProject(projectId);
      if (!result.ok) return null;
      const value = result.value;
      return {
        id: value.id,
        name: value.title,
        description: value.description,
        worldId: value.worldId,
        gmUserId: value.gmUserId,
      } satisfies CharacterLoreProjectRow;
    },
    isActiveMember: async (projectId, actorIds) =>
      project.isActiveMember(projectId, actorIds) || project.isProjectGm(projectId, actorIds),
    getWorld: async (worldId) => {
      if (!db) return null;
      const row = db
        .prepare(
          `SELECT id, owner_user_id AS ownerUserId, title, payload
           FROM worlds WHERE id = ? LIMIT 1`,
        )
        .get(worldId) as
        | { id: string; ownerUserId: string; title: string; payload: string }
        | undefined;
      if (!row) return null;
      let lore: string | null = null;
      try {
        const payload = JSON.parse(row.payload || '{}') as Record<string, unknown>;
        if (typeof payload.lore === 'string' && payload.lore.trim()) {
          lore = payload.lore.trim();
        } else if (typeof payload.description === 'string' && payload.description.trim()) {
          lore = payload.description.trim();
        } else {
          const modules =
            payload.modules && typeof payload.modules === 'object' && !Array.isArray(payload.modules)
              ? (payload.modules as Record<string, unknown>)
              : null;
          const promoted =
            modules?.promotedLore &&
            typeof modules.promotedLore === 'object' &&
            !Array.isArray(modules.promotedLore)
              ? (modules.promotedLore as Record<string, unknown>)
              : null;
          const facts = Array.isArray(promoted?.facts) ? promoted.facts : [];
          const joined = facts
            .map((f) => {
              if (typeof f === 'string') return f.trim();
              if (f && typeof f === 'object' && typeof (f as { text?: unknown }).text === 'string') {
                return (f as { text: string }).text.trim();
              }
              return '';
            })
            .filter(Boolean)
            .join('\n');
          lore = joined || null;
        }
      } catch {
        lore = null;
      }
      return {
        id: row.id,
        creatorUserId: row.ownerUserId,
        name: row.title,
        lore,
        settingType: null,
        // Host worlds have no public flag — fail closed (GM/owner path only).
        isPublic: false,
      } satisfies CharacterLoreWorldRow;
    },
  };
}

export function createUserTextProviderResolvers(input: {
  readonly ai: AiPorts;
  readonly env: NodeJS.ProcessEnv;
  readonly aiEnv: NodeJS.ProcessEnv;
}) {
  const { ai, env, aiEnv } = input;

  async function resolveCharacterLoreProviderForUser(userId: string) {
    const store = ai.store;
    const row =
      store && typeof store.loadWithSecret === 'function'
        ? store.loadWithSecret(userId, OLLAMA_PROVIDER_ID)
        : null;
    if (row && row.status === 'active') {
      const meta = row.meta;
      const model = typeof meta.model === 'string' ? meta.model.trim() : '';
      if (model) {
        const useCloud = meta.useCloud === true;
        const baseRaw =
          typeof meta.baseUrl === 'string' && meta.baseUrl.trim()
            ? meta.baseUrl.trim()
            : useCloud
              ? 'https://ollama.com/v1'
              : 'http://127.0.0.1:11434';
        const safe = assertSafeOllamaBaseUrl(baseRaw);
        if (safe.ok) {
          let apiKey = '';
          if (row.secretCiphertext && row.secretCiphertext !== OLLAMA_NONE_SECRET) {
            const enc = parseCredentialsEncryptionKey(aiEnv.CREDENTIALS_ENCRYPTION_KEY);
            if (enc) {
              try {
                apiKey = await decryptProviderSecret(row.secretCiphertext, enc);
              } catch {
                apiKey = '';
              }
            }
          }
          if (useCloud) {
            if (apiKey) {
              return {
                provider: 'openai-compatible' as const,
                baseUrl: safe.url,
                model,
                apiKey,
              };
            }
          } else {
            const native = safe.url.replace(/\/v1\/?$/i, '');
            return {
              provider: 'ollama' as const,
              baseUrl: native,
              model,
              ...(apiKey ? { apiKey } : {}),
            };
          }
        }
      }
    }
    return resolveCharacterLoreProviderConfig((key) => env[key]);
  }

  async function resolveAibertoTextProviderForUser(userId: string) {
    // 1) Explicit AIBERTO_AI_* env wins (dedicated companion config).
    const aibertoEnv = resolveTextInferenceProviderConfig((key) => {
      if (key.startsWith('AIBERTO_')) return env[key];
      return undefined;
    });
    if (aibertoEnv) return aibertoEnv;

    // 2) Per-user Organize credentials (API-key cloud LLMs, then Ollama).
    const store = ai.store;
    if (store && typeof store.loadWithSecret === 'function') {
      const stored = await resolveStoredTextProvider({
        store,
        userId,
        encryptionKeyRaw: aiEnv.CREDENTIALS_ENCRYPTION_KEY,
      });
      if (stored.kind === 'config') return stored.config;
    }

    // 3) Shared CHARACTER_/OLLAMA_ env fallback via text-inference resolver.
    return resolveTextInferenceProviderConfig((key) => env[key]);
  }

  async function resolveSessionRecapProviderForUser(userId: string) {
    // Codex P2: honor per-user AI → Organize prefs before server env fallback.
    // Character-lore resolver checks user prefs first, then CHARACTER_AI_*.
    const fromUserOrCharacter = await resolveCharacterLoreProviderForUser(userId);
    if (fromUserOrCharacter) return fromUserOrCharacter;
    // SESSION_RECAP_* env when CHARACTER_* unset.
    return resolveSessionRecapProviderConfig((key) => env[key]);
  }

  return {
    resolveCharacterLoreProviderForUser,
    resolveAibertoTextProviderForUser,
    resolveSessionRecapProviderForUser,
  };
}

export function createMeshyAssetHelpers(input: {
  readonly ai: AiPorts;
  readonly inventory: InventoryPorts;
  readonly world: WorldPorts;
  readonly itemThumbnailStore: ItemThumbnailStore;
  readonly itemModel3dStore: ItemModel3dStore;
}) {
  const { ai, inventory, world, itemThumbnailStore, itemModel3dStore } = input;

  const resolveUserMeshyConfigured = async (actor: Actor) => {
    try {
      // Meshy catalog modalities include image + 3d; null modality returns full catalog.
      const listed = await ai.listCredentials(actor);
      if (!listed.ok || !listed.value?.providers) return false;
      return listed.value.providers.some(
        (p) => p.providerId === 'meshy' && p.configured === true,
      );
    } catch {
      return false;
    }
  };

  function collectActorIds(actor: Actor): string[] {
    const actorIds = [actor.actorId];
    if (actor.kind === 'remote-account' && Array.isArray(actor.linkedSoloActorIds)) {
      for (const id of actor.linkedSoloActorIds) {
        if (typeof id === 'string' && id.length > 0) actorIds.push(id);
      }
    }
    return actorIds;
  }

  const ensureItemThumbnailDefinition = (actor: Actor, definitionId: string): void => {
    if (!definitionId || itemThumbnailStore.definitions.has(definitionId)) return;
    if (!inventory?.getDefinition) return;
    const actorIds = collectActorIds(actor);
    const loaded = inventory.getDefinition(actorIds, definitionId);
    if (!loaded.ok || !loaded.value) return;
    const def = loaded.value;
    if (def.origin === 'standard') return;

    if (def.origin === 'world') {
      // Codex P1: readers must not become world owners — require edit authority.
      // canEditWorld ≡ world owner; pick the linked id that owns the world (never invent).
      if (!def.worldProfileId || !world?.canEditWorld) return;
      if (!world.canEditWorld(actorIds, def.worldProfileId)) return;
      const worldOwner =
        typeof def.ownerUserId === 'string' &&
        def.ownerUserId.length > 0 &&
        actorIds.includes(def.ownerUserId)
          ? def.ownerUserId
          : actorIds.find((id) => world.canEditWorld([id], def.worldProfileId!));
      if (!worldOwner) return;
      seedItemThumbnailDefinition(itemThumbnailStore, {
        id: def.id,
        scope: 'world',
        ownerUserId: worldOwner,
        worldProfileId: def.worldProfileId,
        status: def.status === 'archived' ? 'archived' : 'active',
        payload: {
          assetKey: typeof def.payload.assetKey === 'string' ? def.payload.assetKey : undefined,
          name: def.name,
          description:
            typeof def.payload.description === 'string' ? def.payload.description : undefined,
        },
      });
      return;
    }

    // personal
    if (typeof def.ownerUserId !== 'string' || !actorIds.includes(def.ownerUserId)) {
      return;
    }
    seedItemThumbnailDefinition(itemThumbnailStore, {
      id: def.id,
      scope: 'personal',
      ownerUserId: def.ownerUserId,
      worldProfileId: null,
      status: def.status === 'archived' ? 'archived' : 'active',
      payload: {
        assetKey: typeof def.payload.assetKey === 'string' ? def.payload.assetKey : undefined,
        name: def.name,
        description:
          typeof def.payload.description === 'string' ? def.payload.description : undefined,
      },
    });
  };

  const ensureItemModel3dDefinition = (actor: Actor, definitionId: string): void => {
    if (!definitionId || itemModel3dStore.definitions.has(definitionId)) return;
    if (!inventory?.getDefinition) return;
    const actorIds = collectActorIds(actor);
    const loaded = inventory.getDefinition(actorIds, definitionId);
    if (!loaded.ok || !loaded.value) return;
    const def = loaded.value;
    if (def.origin === 'standard') return;

    if (def.origin === 'world') {
      if (!def.worldProfileId || !world?.canEditWorld) return;
      if (!world.canEditWorld(actorIds, def.worldProfileId)) return;
      const worldOwner =
        typeof def.ownerUserId === 'string' &&
        def.ownerUserId.length > 0 &&
        actorIds.includes(def.ownerUserId)
          ? def.ownerUserId
          : actorIds.find((id) => world.canEditWorld([id], def.worldProfileId!));
      if (!worldOwner) return;
      seedItemModel3dDefinition(itemModel3dStore, {
        id: def.id,
        scope: 'world',
        ownerUserId: worldOwner,
        worldProfileId: def.worldProfileId,
        status: def.status === 'archived' ? 'archived' : 'active',
        payload: {
          model3d: typeof def.payload.model3d === 'string' ? def.payload.model3d : undefined,
          assetKey: typeof def.payload.assetKey === 'string' ? def.payload.assetKey : undefined,
        },
      });
      return;
    }

    if (typeof def.ownerUserId !== 'string' || !actorIds.includes(def.ownerUserId)) {
      return;
    }
    seedItemModel3dDefinition(itemModel3dStore, {
      id: def.id,
      scope: 'personal',
      ownerUserId: def.ownerUserId,
      worldProfileId: null,
      status: def.status === 'archived' ? 'archived' : 'active',
      payload: {
        model3d: typeof def.payload.model3d === 'string' ? def.payload.model3d : undefined,
        assetKey: typeof def.payload.assetKey === 'string' ? def.payload.assetKey : undefined,
      },
    });
  };

  return {
    resolveUserMeshyConfigured,
    ensureItemThumbnailDefinition,
    ensureItemModel3dDefinition,
  };
}

export function createHostMeshyBundle(input: {
  readonly env: NodeJS.ProcessEnv;
  readonly assetPublicOrigin: string;
  readonly ai: AiPorts;
  readonly assets: AssetPorts;
  readonly inventory: InventoryPorts;
  readonly world: WorldPorts;
}): {
  readonly itemThumbnail: ItemThumbnailUseCases;
  readonly itemModel3d: ItemModel3dUseCases;
  readonly characterAvatarMeshy: CharacterAvatarMeshyUseCases;
  readonly ensureItemThumbnailDefinition: (actor: Actor, definitionId: string) => void;
  readonly ensureItemModel3dDefinition: (actor: Actor, definitionId: string) => void;
} {
  const { env, assetPublicOrigin, ai, assets, inventory, world } = input;
  const meshyMockMode =
    env.ITEM_THUMBNAIL_MESHY_MOCK === '1' ||
    env.ITEM_MODEL3D_MESHY_MOCK === '1' ||
    env.CHARACTER_AVATAR_MESHY_MOCK === '1' ||
    env.MESHY_AVATAR_USE_MOCK === '1';
  const meshyEnvConfigured = Boolean(env.MESHY_API_KEY?.trim());
  const meshyConfigured = meshyMockMode || meshyEnvConfigured;
  let itemThumbnailAssetBase = 'http://127.0.0.1/assets';
  try {
    if (env.MESHY_ASSET_BASE_URL?.trim()) {
      itemThumbnailAssetBase = env.MESHY_ASSET_BASE_URL.trim().replace(/\/$/, '');
    }
  } catch {
    itemThumbnailAssetBase = 'http://127.0.0.1/assets';
  }
  const itemThumbnailStore: ItemThumbnailStore = createItemThumbnailStore(meshyConfigured, {
    assetBaseUrl: itemThumbnailAssetBase,
  });
  const itemModel3dStore: ItemModel3dStore = createItemModel3dStore(meshyMockMode);
  const characterAvatarMeshyStore = createCharacterAvatarMeshyStore(meshyMockMode);

  const {
    resolveUserMeshyConfigured,
    ensureItemThumbnailDefinition,
    ensureItemModel3dDefinition,
  } = createMeshyAssetHelpers({
    ai,
    inventory,
    world,
    itemThumbnailStore,
    itemModel3dStore,
  });

  const itemThumbnail = createItemThumbnailUseCases({
    store: itemThumbnailStore,
    assets,
    publicOrigin: assetPublicOrigin,
  });
  const itemModel3d = createItemModel3dUseCases({
    store: itemModel3dStore,
    assets,
    publicOrigin: assetPublicOrigin,
    meshyMockMode,
    meshyEnvConfigured,
    resolveUserMeshyConfigured,
    persistModel3dKey: (actorIds, definitionId, model3d) => {
      if (!inventory?.getDefinition || !inventory?.updateDefinition) return;
      const loaded = inventory.getDefinition(actorIds, definitionId);
      if (!loaded.ok || !loaded.value) return;
      const def = loaded.value;
      const nextPayload = { ...def.payload };
      if (model3d === null) {
        delete nextPayload.model3d;
      } else {
        nextPayload.model3d = model3d;
      }
      inventory.updateDefinition(actorIds, definitionId, {
        name: def.name,
        payload: nextPayload,
      });
    },
  });
  const characterAvatarMeshy = createCharacterAvatarMeshyUseCases({
    store: characterAvatarMeshyStore,
    assets,
    publicOrigin: assetPublicOrigin,
    meshyMockMode,
    meshyEnvConfigured,
    resolveUserMeshyConfigured,
  });

  return {
    itemThumbnail,
    itemModel3d,
    characterAvatarMeshy,
    ensureItemThumbnailDefinition,
    ensureItemModel3dDefinition,
  };
}
