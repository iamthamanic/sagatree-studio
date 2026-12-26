/**
 * useSessions — App-slice hook for session create/join/leave.
 * Location: src/app/session/hooks/useSessions.ts
 */
import { useState, useEffect, useCallback, useRef } from 'react';
import { useLocale } from '../../../lib/i18n';
import { sessionService } from '../../../infrastructure/session/session-service';
import type { SessionVm, CreateSessionDto, JoinSessionDto } from '../../../domains/session/contracts/session.types';

interface UseSessionsReturn {
  sessions: SessionVm[];
  isLoading: boolean;
  error: string | null;
  createSession: (data: CreateSessionDto) => Promise<SessionVm | null>;
  joinSession: (data: JoinSessionDto) => Promise<SessionVm | null>;
  leaveSession: (sessionId: string) => Promise<boolean>;
  refreshSessions: () => Promise<void>;
}

/**
 * Custom hook for managing sessions
 */
export function useSessions(): UseSessionsReturn {
  const { t } = useLocale();
  const tRef = useRef(t);
  tRef.current = t;
  const [sessions, setSessions] = useState<SessionVm[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchSessions = useCallback(async () => {
    try {
      setIsLoading(true);
      setError(null);
      const data = await sessionService.getUserSessions();
      setSessions(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : tRef.current('sagaSession.hooks.sessions.fetchFailed'));
      console.error('Error fetching sessions:', err);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchSessions();
  }, [fetchSessions]);

  const createSession = useCallback(async (data: CreateSessionDto): Promise<SessionVm | null> => {
    try {
      setError(null);
      const newSession = await sessionService.createSession(data);
      setSessions(prev => [newSession, ...prev]);
      return newSession;
    } catch (err) {
      setError(err instanceof Error ? err.message : t('sagaSession.hooks.sessions.createFailed'));
      console.error('Error creating session:', err);
      return null;
    }
  }, [t]);

  const joinSession = useCallback(async (data: JoinSessionDto): Promise<SessionVm | null> => {
    try {
      setError(null);
      const session = await sessionService.joinSession(data);
      setSessions(prev => {
        const exists = prev.find(s => s.id === session.id);
        if (exists) return prev;
        return [session, ...prev];
      });
      return session;
    } catch (err) {
      setError(err instanceof Error ? err.message : t('sagaSession.hooks.sessions.joinFailed'));
      console.error('Error joining session:', err);
      return null;
    }
  }, [t]);

  const leaveSession = useCallback(async (sessionId: string): Promise<boolean> => {
    try {
      setError(null);
      await sessionService.leaveSession(sessionId);
      setSessions(prev => prev.filter(s => s.id !== sessionId));
      return true;
    } catch (err) {
      setError(err instanceof Error ? err.message : t('sagaSession.hooks.sessions.leaveFailed'));
      console.error('Error leaving session:', err);
      return false;
    }
  }, [t]);

  return {
    sessions,
    isLoading,
    error,
    createSession,
    joinSession,
    leaveSession,
    refreshSessions: fetchSessions,
  };
}

/**
 * Hook for single session
 */
export function useSession(id: string | null) {
  const { t } = useLocale();
  const tRef = useRef(t);
  tRef.current = t;
  const [session, setSession] = useState<SessionVm | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!id) {
      setSession(null);
      return;
    }

    const fetchSession = async () => {
      try {
        setIsLoading(true);
        setError(null);
        const data = await sessionService.getSessionById(id);
        setSession(data);
      } catch (err) {
        setError(
          err instanceof Error ? err.message : tRef.current('sagaSession.hooks.sessions.fetchOneFailed'),
        );
        console.error('Error fetching session:', err);
      } finally {
        setIsLoading(false);
      }
    };

    fetchSession();
  }, [id]);

  return { session, isLoading, error };
}
