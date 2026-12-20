/**
 * usePlaytableMembership — Resolves authoritative Session membership for Playtable Shell (MP-U01 / #1360).
 * Location: src/app/session/playtable/usePlaytableMembership.ts
 *
 * URL alone never grants Gamemaster or Player controls.
 */
import { useEffect, useMemo, useState } from 'react';
import { useAuth } from '../../../lib/auth-context';
import { projectService } from '../../../infrastructure/project/project-service';
import { sessionService } from '../../../infrastructure/session/session-service';
import type { SessionRole } from '../../../domains/session/contracts/live-session-access';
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
};

export function usePlaytableMembership(input: {
  readonly sagaPublicId: string;
  readonly sessionPublicId: string;
  readonly requestedView: PlaytableViewId;
}): PlaytableMembershipState {
  const { user } = useAuth();
  const [isLoading, setIsLoading] = useState(true);
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [projectId, setProjectId] = useState<string | null>(null);
  const [membershipRole, setMembershipRole] = useState<SessionRole | null>(null);
  const [hasMembership, setHasMembership] = useState(false);
  const [assignedCharacterId, setAssignedCharacterId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;

    if (!user) {
      setIsLoading(false);
      setHasMembership(false);
      setMembershipRole(null);
      setSessionId(null);
      setProjectId(null);
      setAssignedCharacterId(null);
      setError(null);
      return;
    }

    setIsLoading(true);
    setError(null);

    void (async () => {
      try {
        const { session, project } = await projectService.getSessionByPublicIds(
          input.sagaPublicId,
          input.sessionPublicId,
        );
        const detail = await sessionService.getSessionById(session.id);
        if (cancelled) return;

        const selfPlayer = detail.players.find((p) => p.userId === user.id);
        const isGm = detail.gmUserId === user.id || project.gmUserId === user.id;

        let role: SessionRole | null = null;
        if (isGm) {
          role = 'gamemaster';
        } else if (selfPlayer) {
          role = 'player';
        } else {
          role = null;
        }

        setSessionId(session.id);
        setProjectId(project.id);
        setMembershipRole(role);
        setHasMembership(role !== null);
        setAssignedCharacterId(selfPlayer?.characterId ?? null);
        setIsLoading(false);
      } catch (err) {
        if (cancelled) return;
        setHasMembership(false);
        setMembershipRole(null);
        setSessionId(null);
        setProjectId(null);
        setAssignedCharacterId(null);
        setError(err instanceof Error ? err.message : 'Mitgliedschaft konnte nicht geprüft werden.');
        setIsLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [input.sagaPublicId, input.sessionPublicId, user]);

  const decision = useMemo(
    () =>
      resolvePlaytableShellAccess({
        requestedView: input.requestedView,
        membershipRole,
        hasMembership,
        characterId: assignedCharacterId,
      }),
    [input.requestedView, membershipRole, hasMembership, assignedCharacterId],
  );

  return {
    decision,
    isLoading,
    sessionId,
    projectId,
    assignedCharacterId,
    error,
  };
}
