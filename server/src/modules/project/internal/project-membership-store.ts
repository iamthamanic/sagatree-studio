/**
 * Project join-by-code + set-my-character writes (#874).
 * Private — import only from project public API.
 * Location: server/src/modules/project/internal/project-membership-store.ts
 */
import { randomUUID } from 'node:crypto';
import type { HostDatabase } from '../../../persistence/open-database.ts';
import {
  isSagaGmRole,
  isSagaRole,
  normalizeSagaRole,
  type SagaRole,
} from '../../../../../src/domains/saga/roles.ts';

export type RoleChangeEntry = {
  readonly memberId: string;
  readonly userId: string;
  readonly previousRole: SagaRole;
  readonly role: SagaRole | null;
};

export type AssignMemberRoleResult =
  | {
      readonly ok: true;
      readonly value: {
        readonly memberId: string;
        readonly userId: string;
        readonly role: SagaRole;
        readonly previousRole: SagaRole;
        readonly demotedMemberIds: readonly string[];
        readonly changes: readonly RoleChangeEntry[];
      };
    }
  | { readonly ok: false; readonly error: string };

export type JoinByCodeResult =
  | { readonly ok: true; readonly projectId: string }
  | { readonly ok: false; readonly error: string; readonly detail?: string };

export type SetMyCharacterResult =
  | { readonly ok: true; readonly memberId: string }
  | { readonly ok: false; readonly error: string };

export type CharacterValidateFn = (
  characterId: string,
) => { readonly ok: true } | { readonly ok: false; readonly error: '42501' | '22023' };

function nowIso(): string {
  return new Date().toISOString();
}

function normalizeCode(raw: string): string {
  return raw.trim().toUpperCase();
}

function newMemberId(): string {
  return randomUUID();
}

/** Generate an 8-char uppercase join code (Postgres trigger parity). */
export function generateProjectJoinCode(): string {
  return randomUUID().replace(/-/g, '').slice(0, 8).toUpperCase();
}

export class ProjectMembershipStore {
  readonly #db: HostDatabase;
  readonly #onRoleChange?: (projectId: string, changes: readonly RoleChangeEntry[]) => void;

  constructor(
    db: HostDatabase,
    options?: {
      readonly onRoleChange?: (projectId: string, changes: readonly RoleChangeEntry[]) => void;
    },
  ) {
    this.#db = db;
    this.#onRoleChange = options?.onRoleChange;
  }

  #withImmediateTx<T>(fn: () => T): T {
    this.#db.exec('BEGIN IMMEDIATE');
    try {
      const value = fn();
      this.#db.exec('COMMIT');
      return value;
    } catch (err) {
      try {
        this.#db.exec('ROLLBACK');
      } catch {
        /* ignore */
      }
      throw err;
    }
  }

  setProjectCodeForTests(projectId: string, code: string): void {
    this.#db.prepare(`UPDATE projects SET code = ? WHERE id = ?`).run(normalizeCode(code), projectId);
  }

  /**
   * Source contract order: auth → code required → project lookup → existing membership →
   * optional character ownership → insert. Character validation must not precede P0002/P0001.
   */
  joinByCode(input: {
    readonly actorId: string;
    readonly code: string;
    readonly characterId: string | null;
    readonly validateCharacter?: CharacterValidateFn;
  }): JoinByCodeResult {
    if (!input.actorId) return { ok: false, error: '42501' };
    const normalized = normalizeCode(input.code);
    if (!normalized) return { ok: false, error: '22023' };

    try {
      return this.#withImmediateTx(() => {
        const project = this.#db
          .prepare(
            `SELECT id FROM projects
             WHERE code IS NOT NULL AND UPPER(TRIM(code)) = ? AND status = 'active'`,
          )
          .get(normalized) as { id: string } | undefined;
        if (!project) return { ok: false, error: 'P0002' };

        const existing = this.#db
          .prepare(
            `SELECT active FROM project_members WHERE project_id = ? AND user_id = ?`,
          )
          .get(project.id, input.actorId) as { active: number } | undefined;
        if (existing) {
          const status = existing.active === 1 ? 'active' : 'inactive';
          return { ok: false, error: 'P0001', detail: status };
        }

        if (input.characterId) {
          const validate = input.validateCharacter;
          if (!validate) return { ok: false, error: '42501' };
          const check = validate(input.characterId);
          if (!check.ok) return { ok: false, error: check.error };
        }

        const memberId = newMemberId();
        this.#db
          .prepare(
            `INSERT INTO project_members (
               project_id, user_id, role, active, joined_at, id, character_id
             ) VALUES (?, ?, 'player', 1, ?, ?, ?)`,
          )
          .run(project.id, input.actorId, nowIso(), memberId, input.characterId);

        return { ok: true, projectId: project.id };
      });
    } catch {
      return { ok: false, error: 'P0001' };
    }
  }

  /**
   * Voluntary leave — Postgres parity: DELETE active membership for auth.uid().
   * Project `gm_user_id` ownership is unchanged (GM remains owner without a player row).
   */
  leave(input: {
    readonly actorId: string;
    readonly projectId: string;
  }): { readonly ok: true } | { readonly ok: false; readonly error: string } {
    if (!input.actorId) return { ok: false, error: '42501' };
    const projectId = typeof input.projectId === 'string' ? input.projectId.trim() : '';
    if (!projectId) return { ok: false, error: '22023' };

    try {
      return this.#withImmediateTx(() => {
        const row = this.#db
          .prepare(
            `SELECT id, role FROM project_members
             WHERE project_id = ? AND user_id = ? AND active = 1`,
          )
          .get(projectId, input.actorId) as { id: string | null; role: string } | undefined;
        if (!row) return { ok: false, error: 'P0002' };
        const prevRole = normalizeSagaRole(row.role);
        let remainingGmUserId: string | null = null;
        if (prevRole === 'gm') {
          const otherActiveGms = this.#db
            .prepare(
              `SELECT user_id, role FROM project_members
               WHERE project_id = ? AND active = 1 AND user_id <> ?`,
            )
            .all(projectId, input.actorId) as Array<{ user_id: string; role: string }>;
          const remainingGm = otherActiveGms.find((m) => normalizeSagaRole(m.role) === 'gm');
          if (!remainingGm) {
            return { ok: false, error: 'LAST_GM_REQUIRED' };
          }
          remainingGmUserId = remainingGm.user_id;
        }
        // Cascade governance rows (no FK on member_id) so rejoin cannot revive grants.
        const memberId = typeof row.id === 'string' ? row.id.trim() : '';
        if (memberId) {
          this.#db
            .prepare(`DELETE FROM project_member_saga_grants WHERE member_id = ?`)
            .run(memberId);
          this.#db
            .prepare(`DELETE FROM project_member_saga_bundles WHERE member_id = ?`)
            .run(memberId);
        }
        this.#db
          .prepare(
            `DELETE FROM project_member_saga_grants
             WHERE project_id = ? AND user_id = ?`,
          )
          .run(projectId, input.actorId);
        this.#db
          .prepare(
            `DELETE FROM project_member_saga_bundles
             WHERE project_id = ? AND user_id = ?`,
          )
          .run(projectId, input.actorId);
        this.#db
          .prepare(
            `DELETE FROM project_members
             WHERE project_id = ? AND user_id = ? AND active = 1`,
          )
          .run(projectId, input.actorId);
        if (remainingGmUserId) {
          this.#db
            .prepare(`UPDATE projects SET gm_user_id = ?, updated_at = ? WHERE id = ? AND gm_user_id = ?`)
            .run(remainingGmUserId, nowIso(), projectId, input.actorId);
        }
        if (prevRole !== null) {
          this.#onRoleChange?.(projectId, [
            { memberId, userId: input.actorId, previousRole: prevRole, role: null },
          ]);
        }
        return { ok: true };
      });
    } catch {
      return { ok: false, error: 'P0001' };
    }
  }

  setMyCharacter(input: {
    readonly actorId: string;
    readonly projectId: string;
    readonly characterId: string | null;
  }): SetMyCharacterResult {
    if (!input.actorId) return { ok: false, error: '42501' };

    const row = this.#db
      .prepare(
        `SELECT id FROM project_members
         WHERE project_id = ? AND user_id = ? AND active = 1`,
      )
      .get(input.projectId, input.actorId) as { id: string | null } | undefined;
    if (!row) return { ok: false, error: 'P0002' };

    let memberId = row.id;
    if (!memberId || memberId.trim() === '') {
      memberId = newMemberId();
      this.#db
        .prepare(
          `UPDATE project_members
           SET character_id = ?, id = ?
           WHERE project_id = ? AND user_id = ? AND active = 1`,
        )
        .run(input.characterId, memberId, input.projectId, input.actorId);
    } else {
      this.#db
        .prepare(
          `UPDATE project_members
           SET character_id = ?
           WHERE project_id = ? AND user_id = ? AND active = 1`,
        )
        .run(input.characterId, input.projectId, input.actorId);
    }

    return { ok: true, memberId };
  }

  getMemberForTests(projectId: string, userId: string): {
    readonly id: string | null;
    readonly role: string;
    readonly active: number;
    readonly characterId: string | null;
  } | null {
    const row = this.#db
      .prepare(
        `SELECT id, role, active, character_id AS characterId
         FROM project_members WHERE project_id = ? AND user_id = ?`,
      )
      .get(projectId, userId) as
      | { id: string | null; role: string; active: number; characterId: string | null }
      | undefined;
    return row ?? null;
  }

  resolveByPublicId(publicId: string): { id: string; gmUserId: string; publicId: string } | null {
    const normalized = normalizeCode(publicId);
    if (!normalized) return null;
    return (
      (this.#db
        .prepare(
          `SELECT id, gm_user_id AS gmUserId, public_id AS publicId FROM projects
           WHERE public_id IS NOT NULL AND UPPER(TRIM(public_id)) = ?`,
        )
        .get(normalized) as { id: string; gmUserId: string; publicId: string } | undefined) ?? null
    );
  }

  /** Atlas saga context: project public id scoped to a world (#862). */
  resolveProjectIdForWorldAndPublicId(worldId: string, publicId: string): string | null {
    const normalized = normalizeCode(publicId);
    const wid = typeof worldId === 'string' ? worldId.trim() : '';
    if (!normalized || !wid) return null;
    const row = this.#db
      .prepare(
        `SELECT id FROM projects
         WHERE world_id = ?
           AND public_id IS NOT NULL
           AND UPPER(TRIM(public_id)) = ?
         LIMIT 1`,
      )
      .get(wid, normalized) as { id: string } | undefined;
    return row?.id ?? null;
  }

  #hasAnyActiveGmOrCoGm(projectId: string): boolean {
    const rows = this.#db
      .prepare(`SELECT role FROM project_members WHERE project_id = ? AND active = 1`)
      .all(projectId) as Array<{ role: string }>;
    return rows.some((r) => isSagaGmRole(normalizeSagaRole(r.role)));
  }

  #syncPrimaryGmColumn(projectId: string, preferredGmUserId?: string): void {
    if (preferredGmUserId) {
      const check = this.#db
        .prepare(
          `SELECT role FROM project_members WHERE project_id = ? AND user_id = ? AND active = 1`,
        )
        .get(projectId, preferredGmUserId) as { role: string } | undefined;
      if (check && normalizeSagaRole(check.role) === 'gm') {
        this.#db
          .prepare(`UPDATE projects SET gm_user_id = ?, updated_at = ? WHERE id = ?`)
          .run(preferredGmUserId, nowIso(), projectId);
        return;
      }
    }
    const gms = this.#db
      .prepare(
        `SELECT user_id, role FROM project_members
         WHERE project_id = ? AND active = 1
         ORDER BY joined_at ASC`,
      )
      .all(projectId) as Array<{ user_id: string; role: string }>;
    const firstGm = gms.find((m) => normalizeSagaRole(m.role) === 'gm');
    if (firstGm) {
      this.#db
        .prepare(`UPDATE projects SET gm_user_id = ?, updated_at = ? WHERE id = ?`)
        .run(firstGm.user_id, nowIso(), projectId);
    }
  }

  getMemberRole(projectId: string, actorIds: readonly string[]): SagaRole | null {
    const ids = actorIds.filter((id) => typeof id === 'string' && id.length > 0);
    if (ids.length === 0) return null;
    const placeholders = ids.map(() => '?').join(',');
    const rows = this.#db
      .prepare(
        `SELECT user_id, role, active FROM project_members
         WHERE project_id = ? AND user_id IN (${placeholders})`,
      )
      .all(projectId, ...ids) as Array<{ user_id: string; role: string; active: number }>;
    if (rows.length > 0) {
      const activeRoles = rows
        .filter((r) => r.active === 1)
        .map((r) => normalizeSagaRole(r.role))
        .filter((r): r is SagaRole => r !== null);
      if (activeRoles.includes('gm')) return 'gm';
      if (activeRoles.includes('co_gm')) return 'co_gm';
      if (activeRoles.includes('player')) return 'player';
      if (activeRoles.includes('spectator')) return 'spectator';
      return null;
    }
    // Pure legacy fixture fallback only when no active gm/co_gm row exists in project_members.
    if (this.#hasAnyActiveGmOrCoGm(projectId)) return null;
    const owner = this.#db
      .prepare(
        `SELECT 1 AS ok FROM projects
         WHERE id = ? AND gm_user_id IS NOT NULL AND TRIM(gm_user_id) <> '' AND gm_user_id IN (${placeholders})`,
      )
      .get(projectId, ...ids) as { ok: number } | undefined;
    return owner ? 'gm' : null;
  }

  isStrictPrimaryGm(projectId: string, actorIds: readonly string[]): boolean {
    return this.getMemberRole(projectId, actorIds) === 'gm';
  }

  isProjectGm(projectId: string, actorIds: readonly string[]): boolean {
    return isSagaGmRole(this.getMemberRole(projectId, actorIds));
  }

  assignMemberRole(input: {
    readonly projectId: string;
    readonly actorIds: readonly string[];
    readonly isHostOwner: boolean;
    readonly targetUserId: string;
    readonly nextRole: SagaRole;
    readonly demoteActorToRole?: 'co_gm' | 'player' | 'spectator' | null;
  }): AssignMemberRoleResult {
    const primaryActorId = input.actorIds.find((id) => typeof id === 'string' && id.length > 0) ?? '';
    if (!primaryActorId) return { ok: false, error: '42501' };
    const projectId = typeof input.projectId === 'string' ? input.projectId.trim() : '';
    const targetUserId = typeof input.targetUserId === 'string' ? input.targetUserId.trim() : '';
    if (!projectId || !targetUserId) return { ok: false, error: '22023' };
    if (!isSagaRole(input.nextRole)) return { ok: false, error: '22023' };
    if (
      input.demoteActorToRole !== undefined &&
      input.demoteActorToRole !== null &&
      input.demoteActorToRole !== 'co_gm' &&
      input.demoteActorToRole !== 'player' &&
      input.demoteActorToRole !== 'spectator'
    ) {
      return { ok: false, error: '22023' };
    }

    try {
      return this.#withImmediateTx<AssignMemberRoleResult>(() => {
        const project = this.#db
          .prepare(`SELECT id FROM projects WHERE id = ?`)
          .get(projectId) as { id: string } | undefined;
        if (!project) return { ok: false, error: 'P0002' };

        const canManage =
          input.isHostOwner || this.isStrictPrimaryGm(projectId, input.actorIds);
        if (!canManage) return { ok: false, error: '42501' };

        const targetRow = this.#db
          .prepare(
            `SELECT id, user_id, role, active FROM project_members
             WHERE project_id = ? AND user_id = ?`,
          )
          .get(projectId, targetUserId) as
          | { id: string | null; user_id: string; role: string; active: number }
          | undefined;
        if (!targetRow || targetRow.active !== 1) {
          return { ok: false, error: 'P0002' };
        }

        const previousRole = normalizeSagaRole(targetRow.role) ?? 'spectator';
        const demoteRole = input.demoteActorToRole ?? null;

        const allActive = this.#db
          .prepare(`SELECT id, user_id, role FROM project_members WHERE project_id = ? AND active = 1`)
          .all(projectId) as Array<{ id: string | null; user_id: string; role: string }>;

        // Resolve the actual authorizing membership across linked actorIds (remote + solo).
        let demoteActorRow: { id: string | null; user_id: string; role: string } | undefined;
        if (demoteRole) {
          if (input.nextRole !== 'gm') return { ok: false, error: '22023' };
          demoteActorRow =
            allActive.find(
              (m) => input.actorIds.includes(m.user_id) && normalizeSagaRole(m.role) === 'gm',
            ) ?? allActive.find((m) => input.actorIds.includes(m.user_id));
          if (!demoteActorRow) return { ok: false, error: 'P0002' };
          if (targetUserId === demoteActorRow.user_id) return { ok: false, error: '22023' };
        }

        const beforeGmCount = allActive.filter((m) => normalizeSagaRole(m.role) === 'gm').length;
        const roleAfter = new Map<string, SagaRole>();
        for (const m of allActive) {
          roleAfter.set(m.user_id, normalizeSagaRole(m.role) ?? 'spectator');
        }
        roleAfter.set(targetUserId, input.nextRole);
        if (demoteRole && demoteActorRow) {
          roleAfter.set(demoteActorRow.user_id, demoteRole);
        }
        const afterGmCount = [...roleAfter.values()].filter((r) => r === 'gm').length;
        if (beforeGmCount >= 1 && afterGmCount < 1) {
          return { ok: false, error: 'LAST_GM_REQUIRED' };
        }

        const targetMemberId =
          typeof targetRow.id === 'string' && targetRow.id.trim() !== ''
            ? targetRow.id
            : newMemberId();
        this.#db
          .prepare(
            `UPDATE project_members
             SET role = ?, id = ?, granted_by = ?
             WHERE project_id = ? AND user_id = ? AND active = 1`,
          )
          .run(input.nextRole, targetMemberId, primaryActorId, projectId, targetUserId);

        const changes: RoleChangeEntry[] = [
          {
            memberId: targetMemberId,
            userId: targetUserId,
            previousRole,
            role: input.nextRole,
          },
        ];
        const demotedMemberIds: string[] = [];
        if (isSagaGmRole(previousRole) && !isSagaGmRole(input.nextRole)) {
          demotedMemberIds.push(targetMemberId);
        }

        if (demoteRole && demoteActorRow) {
          const actorPrevRole = normalizeSagaRole(demoteActorRow.role) ?? 'spectator';
          const actorMemberId =
            typeof demoteActorRow.id === 'string' && demoteActorRow.id.trim() !== ''
              ? demoteActorRow.id
              : newMemberId();
          this.#db
            .prepare(
              `UPDATE project_members
               SET role = ?, id = ?, granted_by = ?
               WHERE project_id = ? AND user_id = ? AND active = 1`,
            )
            .run(demoteRole, actorMemberId, primaryActorId, projectId, demoteActorRow.user_id);
          changes.push({
            memberId: actorMemberId,
            userId: demoteActorRow.user_id,
            previousRole: actorPrevRole,
            role: demoteRole,
          });
          if (isSagaGmRole(actorPrevRole) && !isSagaGmRole(demoteRole)) {
            demotedMemberIds.push(actorMemberId);
          }
        }

        this.#syncPrimaryGmColumn(
          projectId,
          input.nextRole === 'gm' ? targetUserId : undefined,
        );
        this.#onRoleChange?.(projectId, changes);

        return {
          ok: true,
          value: {
            memberId: targetMemberId,
            userId: targetUserId,
            role: input.nextRole,
            previousRole,
            demotedMemberIds,
            changes,
          },
        };
      });
    } catch {
      return { ok: false, error: 'P0001' };
    }
  }

  isActiveMember(projectId: string, actorIds: readonly string[]): boolean {
    const ids = actorIds.filter((id) => typeof id === 'string' && id.length > 0);
    if (ids.length === 0) return false;
    const placeholders = ids.map(() => '?').join(',');
    const row = this.#db
      .prepare(
        `SELECT 1 AS ok FROM project_members
         WHERE project_id = ? AND user_id IN (${placeholders}) AND active = 1`,
      )
      .get(projectId, ...ids) as { ok: number } | undefined;
    return Boolean(row);
  }

  listActiveMembers(projectId: string): readonly {
    memberId: string;
    userId: string;
    role: SagaRole;
    status: string;
    joinedAt: string | null;
    grantedBy: string | null;
    characterId: string | null;
  }[] {
    const rows = this.#db
      .prepare(
        `SELECT id AS memberId, user_id AS userId, role,
                CASE WHEN active = 1 THEN 'active' ELSE 'inactive' END AS status,
                joined_at AS joinedAt,
                granted_by AS grantedBy,
                character_id AS characterId
         FROM project_members
         WHERE project_id = ? AND active = 1
         ORDER BY joined_at`,
      )
      .all(projectId) as {
      memberId: string;
      userId: string;
      role: string;
      status: string;
      joinedAt: string | null;
      grantedBy: string | null;
      characterId: string | null;
    }[];
    return rows.map((row) => ({
      ...row,
      role: normalizeSagaRole(row.role) ?? 'spectator',
      grantedBy: row.grantedBy ?? null,
      characterId: row.characterId ?? null,
    }));
  }

  getActiveMemberById(
    projectId: string,
    memberId: string,
  ): { id: string; userId: string } | null {
    return (
      (this.#db
        .prepare(
          `SELECT id, user_id AS userId FROM project_members
           WHERE id = ? AND project_id = ? AND active = 1`,
        )
        .get(memberId, projectId) as { id: string; userId: string } | undefined) ?? null
    );
  }

  /** CUT-09 — memberships bound to a character (active + historical). */
  listMembershipsByCharacter(characterId: string): readonly {
    projectId: string;
    userId: string;
    joinedAt: string | null;
    status: 'active' | 'inactive';
  }[] {
    const trimmed = characterId.trim();
    if (!trimmed) return [];
    return this.#db
      .prepare(
        `SELECT project_id AS projectId, user_id AS userId, joined_at AS joinedAt,
                CASE WHEN active = 1 THEN 'active' ELSE 'inactive' END AS status
         FROM project_members
         WHERE character_id = ?
         ORDER BY joined_at DESC`,
      )
      .all(trimmed) as Array<{
      projectId: string;
      userId: string;
      joinedAt: string | null;
      status: 'active' | 'inactive';
    }>;
  }
}
