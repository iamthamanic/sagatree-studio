/**
 * Server re-export of canonical per-saga roles (GRP-01 / #1606).
 * Location: server/src/modules/permissions/saga-roles.ts
 */
export {
  SAGA_GM_ROLES,
  SAGA_INVITE_ROLES,
  SAGA_ROLES,
  isSagaGmRole,
  isSagaInviteRole,
  isSagaRole,
  normalizeSagaRole,
  normalizeSagaRoleOrFallback,
  parseSagaInviteRole,
  type SagaGmRole,
  type SagaInviteRole,
  type SagaRole,
} from '../../../../src/domains/saga/roles.ts';
