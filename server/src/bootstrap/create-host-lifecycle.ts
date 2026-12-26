/**
 * Log redaction, dataDir fingerprinting, and touch log helpers for host bootstrap.
 * Location: server/src/bootstrap/create-host-lifecycle.ts
 */
import { createHash } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { HostConfig } from '../config/load-config.ts';
import type { WorldPorts } from '../modules/world/index.ts';
import type { AssetPorts } from '../assets/index.ts';
import type { ResumableUploadPorts } from '../assets/uploads/index.ts';
import type { MediaPorts } from '../modules/media/index.ts';
import type { AiPorts } from '../modules/ai/index.ts';
import type { RulesetPorts } from '../modules/rulesets/index.ts';
import type { LookProfilePorts } from '../modules/look/index.ts';
import type { CharacterPorts } from '../modules/character/index.ts';
import type { InventoryPorts } from '../modules/inventory/index.ts';
import type { MarketplacePorts } from '../modules/marketplace/index.ts';
import type { LorekeeperPorts } from '../modules/lorekeeper/index.ts';
import type { SessionInfraPorts } from '../modules/session/session-infra-ports.ts';
import type { NpcCreaturePorts } from '../modules/npc-creature/index.ts';
import type { UserProfilePorts } from '../modules/user-profile/index.ts';
import type { ProjectInfraPorts } from '../application/project-infra/index.ts';
import type { SagaInfraPorts } from '../application/saga-infra/index.ts';
import type { SagaPorts } from '../modules/saga/index.ts';
import type { HostBetterAuth } from '../auth/index.ts';

export type HostInstance = {
  readonly config: HostConfig;
  readonly dataDirFingerprint: string;
  readonly schemaVersion: number;
  readonly world: WorldPorts;
  readonly assets: AssetPorts;
  /** MIG-501 optional resumable large uploads (capability-gated). */
  readonly uploads: ResumableUploadPorts;
  /** MIG-306 media policy ports (browser engines stay client-side). */
  readonly media: MediaPorts;
  /** MIG-402 AI provider credentials + Ollama prefs. */
  readonly ai: AiPorts;
  /** MIG-309 ruleset catalog ports. */
  readonly rulesets: RulesetPorts;
  /** MIG-304 LookProfile repository ports (HTTP cutover → MIG-600). */
  readonly look: LookProfilePorts;
  /** MIG-302 character sheet / membership ports (HTTP cutover → MIG-602). */
  readonly character: CharacterPorts;
  /** MIG-303 inventory + catalog ports (HTTP cutover → MIG-602). */
  readonly inventory: InventoryPorts;
  /** MIG-305 marketplace catalog + download counter ports (HTTP cutover → MIG-600). */
  readonly marketplace: MarketplacePorts;
  /** Lorekeeper worldbuilding / wiki / graph / chronicle / notes / canvas / quests. */
  readonly lorekeeper: LorekeeperPorts;
  /** MIG-311 flat session infra ports for dual-path FE adapter (HTTP cutover → MIG-602). */
  readonly sessionInfra: SessionInfraPorts | null;
  /** MIG-307 NPC/creature definition + instance ports (HTTP cutover → MIG-600). */
  readonly npcCreature: NpcCreaturePorts;
  /** MIG-312 user_profiles + user-avatars ports (HTTP cutover → MIG-600). */
  readonly userProfile: UserProfilePorts;
  /** MIG-308 composed project infra ports — 11 RPCs (HTTP cutover → MIG-600). */
  readonly projectInfra: ProjectInfraPorts;
  /** MIG-310 composed saga infra ports — 11 RPCs (HTTP cutover → MIG-600). */
  readonly sagaInfra: SagaInfraPorts;
  /** RPC-SAGA-AUTHORING saga definition ports (#871). */
  readonly saga: SagaPorts;
  /** Better Auth instance when cookie profile is enabled (tests only). */
  readonly getAuth: () => HostBetterAuth | null;
  start: () => Promise<void>;
  stop: () => Promise<void>;
  isReady: () => boolean;
  acceptMutations: () => boolean;
};

export function fingerprintDataDir(dataDir: string): string {
  return createHash('sha256').update(dataDir).digest('hex').slice(0, 16);
}

export function redactLogMessage(message: string): string {
  return message
    .replace(/\bBearer\s+\S+/gi, 'Bearer [redacted]')
    .replace(/\bsk-[A-Za-z0-9_-]{8,}/g, '[redacted]')
    .replace(/\bmsy_[A-Za-z0-9_-]{6,}/gi, '[redacted]')
    .replace(/\bst_mcp_[A-Za-z0-9_-]+/g, '[redacted]')
    .replace(/\b(token|key|secret|password)=[^\s&;"']+/gi, '$1=[redacted]');
}

export function createTouchRecorders(input: {
  readonly dataDir: string;
  readonly isAcceptingMutations: () => boolean;
}) {
  const pingLogPath = join(input.dataDir, 'ping-log.jsonl');
  const projectTouchPath = join(input.dataDir, 'project-touch.jsonl');
  const worldTouchPath = join(input.dataDir, 'world-touch.jsonl');

  const recordPing = () => {
    if (!input.isAcceptingMutations()) {
      return { ok: false as const, status: 503, error: 'host-shutting-down' };
    }
    writeFileSync(pingLogPath, `${JSON.stringify({ at: new Date().toISOString() })}\n`, {
      flag: 'a',
      encoding: 'utf8',
    });
    return { ok: true as const };
  };

  const tryAuthorizedProjectTouch = (payload: {
    actorId: string;
    projectId: string;
    claimedRole?: unknown;
    claimedOwnerUserId?: unknown;
  }) => {
    if (!input.isAcceptingMutations()) {
      return { ok: false as const, status: 503, error: 'host-shutting-down' };
    }
    // Membership already authorized via Policy Service; claims are never persisted as authority.
    writeFileSync(
      projectTouchPath,
      `${JSON.stringify({
        at: new Date().toISOString(),
        actorId: payload.actorId,
        projectId: payload.projectId,
      })}\n`,
      { flag: 'a', encoding: 'utf8' },
    );
    return { ok: true as const, mutated: true };
  };

  const tryAuthorizedWorldTouch = (payload: { actorId: string; worldId: string }) => {
    if (!input.isAcceptingMutations()) {
      return { ok: false as const, status: 503, error: 'host-shutting-down' };
    }
    writeFileSync(
      worldTouchPath,
      `${JSON.stringify({
        at: new Date().toISOString(),
        actorId: payload.actorId,
        worldId: payload.worldId,
      })}\n`,
      { flag: 'a', encoding: 'utf8' },
    );
    return { ok: true as const, mutated: true };
  };

  return { recordPing, tryAuthorizedProjectTouch, tryAuthorizedWorldTouch };
}
