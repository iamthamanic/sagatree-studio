/**
 * aiberto-tools registry-meta — risk / idempotency / timeout metadata (Phase 2).
 * Location: server/src/application/aiberto-tools/registry-meta.ts
 *
 * Kept beside registry IDs so prompt catalogs stay lean (meta is not dumped wholesale).
 */
import type { AibertoToolId } from './registry.ts';

export type AibertoToolRiskClass =
  | 'read'
  | 'navigation'
  | 'write'
  | 'critical-write'
  | 'destructive';

export type AibertoToolMeta = {
  readonly id: AibertoToolId;
  readonly riskClass: AibertoToolRiskClass;
  /** True when retries with same idempotencyKey are safe. */
  readonly idempotent: boolean;
  /** Soft timeout hint for agent budgets (ms). */
  readonly timeoutMs: number;
  /** Server permission surface (never model-supplied). */
  readonly permission: 'authenticated-owner' | 'authenticated-gm' | 'authenticated-read';
};

const WRITE_CREATE: Pick<AibertoToolMeta, 'riskClass' | 'idempotent' | 'timeoutMs' | 'permission'> =
  {
    riskClass: 'critical-write',
    idempotent: true,
    timeoutMs: 15_000,
    permission: 'authenticated-owner',
  };

const WRITE_PATCH: Pick<AibertoToolMeta, 'riskClass' | 'idempotent' | 'timeoutMs' | 'permission'> = {
  riskClass: 'write',
  idempotent: false,
  timeoutMs: 10_000,
  permission: 'authenticated-owner',
};

const READ: Pick<AibertoToolMeta, 'riskClass' | 'idempotent' | 'timeoutMs' | 'permission'> = {
  riskClass: 'read',
  idempotent: true,
  timeoutMs: 8_000,
  permission: 'authenticated-read',
};

const NAV: Pick<AibertoToolMeta, 'riskClass' | 'idempotent' | 'timeoutMs' | 'permission'> = {
  riskClass: 'navigation',
  idempotent: true,
  timeoutMs: 3_000,
  permission: 'authenticated-read',
};

export const AIBERTO_TOOL_META: Readonly<Record<AibertoToolId, AibertoToolMeta>> = {
  'rulebook.search': { id: 'rulebook.search', ...READ },
  'rulebook.get_section': { id: 'rulebook.get_section', ...READ },
  'character.list': { id: 'character.list', ...READ },
  'character.get': { id: 'character.get', ...READ },
  'character.create': { id: 'character.create', ...WRITE_CREATE },
  'character.update': { id: 'character.update', ...WRITE_PATCH },
  'inventory.list': { id: 'inventory.list', ...READ },
  'item.list': { id: 'item.list', ...READ },
  'item.get': { id: 'item.get', ...READ },
  'npc.list': { id: 'npc.list', ...READ },
  'npc.get': { id: 'npc.get', ...READ },
  'look.list': { id: 'look.list', ...READ },
  'look.get': { id: 'look.get', ...READ },
  'world.list': { id: 'world.list', ...READ },
  'world.get': { id: 'world.get', ...READ },
  'project.list': { id: 'project.list', ...READ },
  'project.create': { id: 'project.create', ...WRITE_CREATE },
  'project.update': { id: 'project.update', ...WRITE_PATCH },
  'session.list': { id: 'session.list', ...READ },
  'session.get_state': { id: 'session.get_state', ...READ },
  'session.create': {
    id: 'session.create',
    riskClass: 'critical-write',
    idempotent: true,
    timeoutMs: 15_000,
    permission: 'authenticated-gm',
  },
  'app.navigate': { id: 'app.navigate', ...NAV },
  'lore.search': { id: 'lore.search', ...READ },
  'lore.get_article': { id: 'lore.get_article', ...READ },
};

export function getAibertoToolMeta(id: AibertoToolId): AibertoToolMeta {
  return AIBERTO_TOOL_META[id];
}
