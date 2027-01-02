/**
 * usePlaytableMembership — Resolves authoritative Session membership for Playtable Shell (MP-U01 / #1360).
 * Location: src/app/session/playtable/usePlaytableMembership.ts
 *
 * URL alone never grants Gamemaster or Player controls.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useAuth } from '../../../lib/auth-context';
import { useLocale } from '../../../lib/i18n';
import { projectService } from '../../../infrastructure/project/project-service';
import { sessionService } from '../../../infrastructure/session/session-service';
import type { SessionRole } from '../../../domains/session/contracts/live-session-access';
import { isSagaGmRole, normalizeSagaRole } from '../../../domains/saga/roles';
import {
  resolvePlaytableShellAccess,
  type PlaytableShellAccessDecision,
  type PlaytableViewId,
} from '../../../domains/session/contracts/playtable-shell';

export type PlaytableMembershipState = {
  readonly decision: PlaytableShellAccessDecision;
  readonly isLoading: boolean;
  readonly sessionId: string | null;
  readonly projectId: string | null;
  readonly assignedCharacterId: string | null;
  readonly error: string | null;
  readonly retry: () => void;
};

type ResolvedMembership = {
  readonly sessionId: string;
  readonly projectId: string;
  readonly role: SessionRole | null;
  readonly assignedCharacterId: string | null;
};

const inflightLookups = new Map<string, Promise<ResolvedMembership>>();

function fetchMembershipDeduped(
  sagaPublicId: string,
  sessionPublicId: string,
  userId: string,
  bypassCache: boolean,
): Promise<ResolvedMembership> {
  const key = `${userId}::${sagaPublicId.trim().toUpperCase()}::${sessionPublicId.trim().toUpperCase()}`;
  if (!bypassCache) {
    const existing = inflightLookups.get(key);
    if (existing) return existing;
  }

  const task = (async (): Promise<ResolvedMembership> => {
    const { session, project } = await projectService.getSessionByPublicIds(
      sagaPublicId,
      sessionPublicId,
    );
    const detail = await sessionService.getSessionById(session.id);
    const selfPlayer = detail.players.find((p) => p.userId === userId);
    const sagaRole = normalizeSagaRole(detail.selfRole);
    const hasAuthoritativeRole =
      detail.selfRole !== undefined || detail.isProjectGm !== undefined;
    const isGm =
      detail.isProjectGm === true ||
      isSagaGmRole(sagaRole) ||
      (!hasAuthoritativeRole && (detail.gmUserId === userId || project.gmUserId === userId));

    let role: SessionRole | null = null;
    if (isGm) {
      role = 'gamemaster';
    } else if (
      sagaRole === 'spectator' &&
      (detail.hasRuntimeMembership === undefined || detail.hasRuntimeMembership === true)
    ) {
      role = 'viewer';
    } else if (selfPlayer || sagaRole === 'player') {
      role = 'player';
    }

    return {
      sessionId: session.id,
      projectId: project.id,
      role,
      assignedCharacterId: selfPlayer?.characterId ?? null,
    };
  })().finally(() => {
    if (inflightLookups.get(key) === task) {
      inflightLookups.delete(key);
    }
  });

  inflightLookups.set(key, task);
  return task;
}

type MembershipSnapshot = {
  readonly resolvedKey: string | null;
  readonly isLoading: boolean;
  readonly sessionId: string | null;
  readonly projectId: string | null;
  readonly membershipRole: SessionRole | null;
  readonly hasMembership: boolean;
  readonly assignedCharacterId: string | null;
  readonly error: string | null;
};

const EMPTY_SNAPSHOT: MembershipSnapshot = {
  resolvedKey: null,
  isLoading: true,
  sessionId: null,
  projectId: null,
  membershipRole: null,
  hasMembership: false,
  assignedCharacterId: null,
  error: null,
};

export function usePlaytableMembership(input: {
  readonly sagaPublicId: string;
  readonly sessionPublicId: string;
  readonly requestedView: PlaytableViewId;
}): PlaytableMembershipState {
  const { user, isLoading: authLoading } = useAuth();
  const { t } = useLocale();
  const verifyErrorRef = useRef('');
  verifyErrorRef.current = t('sagaSession.playtable.membership.verifyError');
  const userId = user?.id ?? null;
  const currentKey = `${userId ?? ''}::${input.sagaPublicId.trim().toUpperCase()}::${input.sessionPublicId.trim().toUpperCase()}`;
  const [reloadKey, setReloadKey] = useState(0);
  const [snapshot, setSnapshot] = useState<MembershipSnapshot>(EMPTY_SNAPSHOT);

  const retry = useCallback(() => {
    setReloadKey((prev) => prev + 1);
  }, []);

  useEffect(() => {
    let cancelled = false;

    if (authLoading) {
      return;
    }

    if (!userId || !input.sagaPublicId.trim() || !input.sessionPublicId.trim()) {
      setSnapshot({
        resolvedKey: currentKey,
        isLoading: false,
        sessionId: null,
        projectId: null,
        membershipRole: null,
        hasMembership: false,
        assignedCharacterId: null,
        error: null,
      });
      return;
    }

    setSnapshot({ ...EMPTY_SNAPSHOT });

    void (async () => {
      try {
        const resolved = await fetchMembershipDeduped(
          input.sagaPublicId,
          input.sessionPublicId,
          userId,
          reloadKey > 0,
        );
        if (cancelled) return;

        setSnapshot({
          resolvedKey: currentKey,
          isLoading: false,
          sessionId: resolved.sessionId,
          projectId: resolved.projectId,
          membershipRole: resolved.role,
          hasMembership: resolved.role !== null,
          assignedCharacterId: resolved.assignedCharacterId,
          error: null,
        });
      } catch (err) {
        if (cancelled) return;
        setSnapshot({
          resolvedKey: currentKey,
          isLoading: false,
          sessionId: null,
          projectId: null,
          membershipRole: null,
          hasMembership: false,
          assignedCharacterId: null,
          error: err instanceof Error ? err.message : verifyErrorRef.current,
        });
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [authLoading, currentKey, input.sagaPublicId, input.sessionPublicId, userId, reloadKey]);

  const isStaleOrLoading = authLoading || snapshot.isLoading || snapshot.resolvedKey !== currentKey;
  const effectiveMembershipRole = isStaleOrLoading ? null : snapshot.membershipRole;
  const effectiveHasMembership = isStaleOrLoading ? false : snapshot.hasMembership;
  const effectiveAssignedCharacterId = isStaleOrLoading ? null : snapshot.assignedCharacterId;

  const decision = useMemo(
    () =>
      resolvePlaytableShellAccess({
        requestedView: input.requestedView,
        membershipRole: effectiveMembershipRole,
        hasMembership: effectiveHasMembership,
        characterId: effectiveAssignedCharacterId,
      }),
    [input.requestedView, effectiveMembershipRole, effectiveHasMembership, effectiveAssignedCharacterId],
  );

  return {
    decision,
    isLoading: isStaleOrLoading,
    sessionId: isStaleOrLoading ? null : snapshot.sessionId,
    projectId: isStaleOrLoading ? null : snapshot.projectId,
    assignedCharacterId: effectiveAssignedCharacterId,
    error: isStaleOrLoading ? null : snapshot.error,
    retry,
  };
}
