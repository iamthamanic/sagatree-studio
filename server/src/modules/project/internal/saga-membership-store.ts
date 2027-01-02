/**
 * Project-owned saga membership reads (RPC-SAGA-VERSION-READ / #872).
 * Private — import only from project public API.
 * Location: server/src/modules/project/internal/saga-membership-store.ts
 */
import type { HostDatabase } from '../../../persistence/open-database.ts';
import { isSagaGmRole, normalizeSagaRole } from '../../../../../src/domains/saga/roles.ts';

export class SagaMembershipStore {
  readonly #db: HostDatabase;

  constructor(db: HostDatabase) {
    this.#db = db;
  }

  /** Active player member or project GM on any project bound to this saga. */
  actorHasAccessToSaga(actorId: string, sagaId: string): boolean {
    const row = this.#db
      .prepare(
        `SELECT 1 AS ok
         FROM projects p
         WHERE p.saga_id = ?
           AND (
             p.gm_user_id = ?
             OR EXISTS (
               SELECT 1 FROM project_members pm
               WHERE pm.project_id = p.id AND pm.user_id = ? AND pm.active = 1
             )
           )
         LIMIT 1`,
      )
      .get(sagaId, actorId, actorId) as { ok: number } | undefined;
    return Boolean(row);
  }

  /** True when actor has active gm/co_gm role for a project bound to this saga (legacy fallback only if no member rows). */
  actorIsGmOnSaga(actorId: string, sagaId: string): boolean {
    const projects = this.#db
      .prepare(`SELECT id, gm_user_id FROM projects WHERE saga_id = ?`)
      .all(sagaId) as Array<{ id: string; gm_user_id: string }>;
    for (const p of projects) {
      const members = this.#db
        .prepare(`SELECT user_id, role, active FROM project_members WHERE project_id = ?`)
        .all(p.id) as Array<{ user_id: string; role: string; active: number }>;
      const own = members.find((m) => m.user_id === actorId);
      if (own) {
        if (own.active === 1 && isSagaGmRole(normalizeSagaRole(own.role))) return true;
        continue;
      }
      const hasAnyActiveGm = members.some(
        (m) => m.active === 1 && isSagaGmRole(normalizeSagaRole(m.role)),
      );
      if (!hasAnyActiveGm && p.gm_user_id === actorId) return true;
    }
    return false;
  }

  /**
   * Actor (or linked solo ids) is GM or active member on any project bound to this world.
   * Used by world-map ACL without foreign SQL from the world module (#861).
   */
  actorCanAccessWorld(actorIds: readonly string[], worldId: string): boolean {
    const ids = actorIds.filter((id) => typeof id === 'string' && id.length > 0);
    if (ids.length === 0) return false;
    const placeholders = ids.map(() => '?').join(',');
    const row = this.#db
      .prepare(
        `SELECT 1 AS ok
         FROM projects p
         WHERE p.world_id = ?
           AND (
             p.gm_user_id IN (${placeholders})
             OR EXISTS (
               SELECT 1 FROM project_members pm
               WHERE pm.project_id = p.id
                 AND pm.user_id IN (${placeholders})
                 AND pm.active = 1
             )
           )
         LIMIT 1`,
      )
      .get(worldId, ...ids, ...ids) as { ok: number } | undefined;
    return Boolean(row);
  }
}
