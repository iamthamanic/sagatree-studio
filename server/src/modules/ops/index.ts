/**
 * ops module public API — host lifecycle, health & opt-in LAN join ports.
 * Location: server/src/modules/ops/index.ts
 */
import {
  createLanAccessPorts,
  formatLanJoinCode,
  isPrivateRfc1918Ipv4,
  normalizeLanJoinCode,
  selectPrivateLanIpv4Addresses,
  type LanAccessPorts,
  type LanFrontendProtocol,
  type LanInterfaceCandidate,
  type LanJoinStatus,
  type LanJoinStatusDto,
  type LanOpenOptions,
  type LanOpenResult,
  type LanResolveCodeResult,
  type LanUnavailableReason,
} from './lan-access.ts';

import {
  ensureHostMetadata,
  getHostMetadata,
  isHostOwnerActor,
  setHostOwnerForTests,
  type HostAuthMode,
  type HostMetadataRow,
} from './internal/host-metadata-store.ts';
import type { HostDatabase } from '../../persistence/open-database.ts';

export {
  createLanAccessPorts,
  ensureHostMetadata,
  formatLanJoinCode,
  getHostMetadata,
  isHostOwnerActor,
  isPrivateRfc1918Ipv4,
  normalizeLanJoinCode,
  selectPrivateLanIpv4Addresses,
  setHostOwnerForTests,
  type HostAuthMode,
  type HostMetadataRow,
  type LanAccessPorts,
  type LanFrontendProtocol,
  type LanInterfaceCandidate,
  type LanJoinStatus,
  type LanJoinStatusDto,
  type LanOpenOptions,
  type LanOpenResult,
  type LanResolveCodeResult,
  type LanUnavailableReason,
};

export type HostHealth = {
  readonly ready: boolean;
  readonly mode: 'solo';
  readonly dataDirFingerprint: string;
  /** Fail-visible: FE cookie login needs Better Auth mounted. */
  readonly auth: 'better-auth' | 'off';
};

export type OpsPorts = {
  readonly getHealth: () => HostHealth;
  readonly acceptMutations: () => boolean;
  readonly lanAccess: LanAccessPorts;
  readonly getHostMetadata: () => HostMetadataRow | null;
  readonly isHostOwnerActor: (actorIds: readonly string[]) => boolean;
};

export function createOpsPorts(deps: {
  isReady: () => boolean;
  acceptMutations: () => boolean;
  dataDirFingerprint: string;
  authEnabled: boolean;
  defaultPort?: number;
  bindHost?: string;
  trustedOrigins?: readonly string[];
  lanAccess?: LanAccessPorts;
  db?: HostDatabase | null;
}): OpsPorts {
  const lanAccess =
    deps.lanAccess ??
    createLanAccessPorts({
      defaultPort: deps.defaultPort,
      bindHost: deps.bindHost,
      trustedOrigins: deps.trustedOrigins,
    });
  return {
    getHealth: () => ({
      ready: deps.isReady(),
      mode: 'solo',
      dataDirFingerprint: deps.dataDirFingerprint,
      auth: deps.authEnabled ? 'better-auth' : 'off',
    }),
    acceptMutations: deps.acceptMutations,
    lanAccess,
    getHostMetadata: () => (deps.db ? getHostMetadata(deps.db) : null),
    isHostOwnerActor: (actorIds) => (deps.db ? isHostOwnerActor(deps.db, actorIds) : false),
  };
}
