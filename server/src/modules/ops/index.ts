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
  type LanInterfaceCandidate,
  type LanJoinStatus,
  type LanJoinStatusDto,
  type LanOpenOptions,
  type LanOpenResult,
  type LanResolveCodeResult,
} from './lan-access.ts';

export {
  createLanAccessPorts,
  formatLanJoinCode,
  isPrivateRfc1918Ipv4,
  normalizeLanJoinCode,
  selectPrivateLanIpv4Addresses,
  type LanAccessPorts,
  type LanInterfaceCandidate,
  type LanJoinStatus,
  type LanJoinStatusDto,
  type LanOpenOptions,
  type LanOpenResult,
  type LanResolveCodeResult,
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
};

export function createOpsPorts(deps: {
  isReady: () => boolean;
  acceptMutations: () => boolean;
  dataDirFingerprint: string;
  authEnabled: boolean;
  defaultPort?: number;
  lanAccess?: LanAccessPorts;
}): OpsPorts {
  const lanAccess =
    deps.lanAccess ?? createLanAccessPorts({ defaultPort: deps.defaultPort });
  return {
    getHealth: () => ({
      ready: deps.isReady(),
      mode: 'solo',
      dataDirFingerprint: deps.dataDirFingerprint,
      auth: deps.authEnabled ? 'better-auth' : 'off',
    }),
    acceptMutations: deps.acceptMutations,
    lanAccess,
  };
}
