/**
 * useSessionPrepareRecap — Load Prepare/Recap lifecycle product data (#492 / #572).
 * Location: src/app/session/hooks/useSessionPrepareRecap.ts
 *
 * Session + membership + audience-projected adventure consequences.
 * Completed sessions prefer persisted session_recaps; next session hydrate is server-side.
 */
import { useCallback, useEffect, useState } from 'react';
import { useAuth } from '../../../lib/auth-context';
import { useLocale } from '../../../lib/i18n';
import { projectService } from '../../../infrastructure/project/project-service';
import { sessionService } from '../../../infrastructure/session/session-service';
import { sessionRecapService } from '../../../infrastructure/session/session-recap-service';
import { characterService } from '../../../infrastructure/character/character-service';
import type { SessionRole } from '../../../domains/session/contracts/live-session-access';
import { isSagaGmRole, normalizeSagaRole } from '../../../domains/saga/roles';
import {
  buildPreparePrimaryCta,
  buildRecapHighlightLines,
  buildRecapPrimaryCta,
  nextSessionDefaultName,
  sessionStatusLabelDe,
  type RecapHighlightLine,
  type SessionLifecycleSummary,
} from '../../../domains/session/contracts/session-prepare-recap';
import {
  projectAdventureRuntimeForAudience,
  readAdventureRuntime,
  readAdventureRuntimeV2,
} from '../../../domains/session/contracts/adventure-runtime-state';
import {
  buildBoteLines,
  listOpenDeadlines,
  type BoteLine,
  type OpenDeadlineLine,
} from '../../../domains/session/contracts/bote-lines';
import { useSessionRuntime } from './useSessionRuntime';

export type PrepareRecapRosterMember = {
  readonly userId: string;
  readonly displayName: string;
  readonly role: SessionRole;
  readonly characterName: string | null;
  readonly isSelf: boolean;
};

export type PrepareRecapViewModel = {
  readonly summary: SessionLifecycleSummary;
  readonly selfRole: SessionRole;
  readonly status: string;
  readonly projectId: string;
  readonly sessionNumber: number;
  readonly roster: readonly PrepareRecapRosterMember[];
  readonly prepareCta: { readonly kind: 'lobby' | 'invite' | 'live-resume' | 'back'; readonly labelDe: string };
  readonly recapCta: { readonly kind: 'next-session' | 'saga' | 'home'; readonly labelDe: string };
  readonly highlights: readonly RecapHighlightLine[];
  /** Manual summary from session_recaps when present (#572). */
  readonly summaryText: string | null;
  readonly highlightsSource: 'persisted' | 'runtime';
  readonly flagCount: number;
  readonly definitionRef: string | null;
  /** #578 Der Bote — public/shared sim news (domain-built). */
  readonly boteLines: readonly BoteLine[];
  /** #578 open deadlines for Zeigarnik (audience-safe). */
  readonly openDeadlines: readonly OpenDeadlineLine[];
  /** Calendar day from adventure runtime v2. */
  readonly worldDay: number;
};

type UseSessionPrepareRecapInput = {
  readonly sagaPublicId: string;
  readonly sessionPublicId: string;
};

export type UseSessionPrepareRecapResult = {
  readonly model: PrepareRecapViewModel | null;
  readonly isLoading: boolean;
  readonly error: string | null;
  readonly isCreatingNext: boolean;
  readonly createNextSession: () => Promise<{
    readonly sagaPublicId: string;
    readonly sessionPublicId: string;
  } | null>;
  readonly refresh: () => Promise<void>;
};

export function useSessionPrepareRecap(
  input: UseSessionPrepareRecapInput,
): UseSessionPrepareRecapResult {
  const { user } = useAuth();
  const { t } = useLocale();
  const [model, setModel] = useState<PrepareRecapViewModel | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [isCreatingNext, setIsCreatingNext] = useState(false);
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [projectId, setProjectId] = useState<string | null>(null);
  const [baseMeta, setBaseMeta] = useState<{
    selfRole: SessionRole;
    status: string;
    sessionNumber: number;
    summary: SessionLifecycleSummary;
    roster: PrepareRecapRosterMember[];
  } | null>(null);
  const [persistedHighlights, setPersistedHighlights] = useState<readonly RecapHighlightLine[] | null>(
    null,
  );
  const [persistedSummaryText, setPersistedSummaryText] = useState<string | null>(null);

  const runtime = useSessionRuntime(sessionId);

  const loadBase = useCallback(async () => {
    if (!user) {
      setError(t('sagaSession.hooks.authRequired'));
      setIsLoading(false);
      return;
    }
    setIsLoading(true);
    try {
      const { session, project } = await projectService.getSessionByPublicIds(
        input.sagaPublicId.trim().toUpperCase(),
        input.sessionPublicId.trim().toUpperCase(),
      );
      setSessionId(session.id);
      setProjectId(project.id);
      const detail = await sessionService.getSessionById(session.id);
      const selfPlayer = detail.players.find((p) => p.userId === user.id);
      const sagaRole = normalizeSagaRole(detail.selfRole);
      const hasAuthoritativeRole =
        detail.selfRole !== undefined || detail.isProjectGm !== undefined;
      const isGm =
        detail.isProjectGm === true ||
        isSagaGmRole(sagaRole) ||
        (!hasAuthoritativeRole && detail.gmUserId === user.id);
      const isSpectator = !isGm && sagaRole === 'spectator';
      const selfRole: SessionRole = selfPlayer?.characterId
        ? 'player'
        : isGm
          ? 'gamemaster'
          : selfPlayer
            ? 'player'
            : 'viewer';

      if (!selfPlayer && !isGm && !isSpectator) {
        setError(t('sagaSession.hooks.prepareRecap.noMembership'));
        setBaseMeta(null);
        setIsLoading(false);
        return;
      }

      const roster: PrepareRecapRosterMember[] = [];
      if (detail.gmUserId) {
        roster.push({
          userId: detail.gmUserId,
          displayName:
            detail.gmUserId === user.id
              ? t('sagaSession.hooks.prepareRecap.youGamemaster')
              : t('sagaSession.session.common.roleGamemaster'),
          role: 'gamemaster',
          characterName: null,
          isSelf: detail.gmUserId === user.id,
        });
      }
      if (isGm && user.id !== detail.gmUserId && !detail.players.some((p) => p.userId === user.id)) {
        roster.push({
          userId: user.id,
          displayName: t('sagaSession.hooks.prepareRecap.youGamemaster'),
          role: 'gamemaster',
          characterName: null,
          isSelf: true,
        });
      }
      for (const p of detail.players) {
        let characterName: string | null = null;
        if (p.characterId) {
          try {
            const ch = await characterService.getCharacterById(p.characterId);
            characterName = ch.name;
          } catch {
            characterName = null;
          }
        }
        roster.push({
          userId: p.userId,
          displayName:
            p.userId === user.id
              ? t('sagaSession.session.common.you')
              : t('sagaSession.session.common.rolePlayer'),
          role: 'player',
          characterName,
          isSelf: p.userId === user.id,
        });
      }

      const summary: SessionLifecycleSummary = {
        sessionId: session.id,
        sessionPublicId: session.publicId,
        sagaPublicId: project.publicId,
        sessionName: detail.name || session.name || `Session ${session.sessionNumber}`,
        sagaName: project.name,
        statusLabelDe: sessionStatusLabelDe(session.status),
        code: detail.code ?? '',
        playerCount: detail.players.length,
        startedAtIso: session.startedAt ?? null,
        endedAtIso: session.endedAt ?? null,
      };

      setBaseMeta({
        selfRole,
        status: session.status,
        sessionNumber: session.sessionNumber,
        summary,
        roster,
      });

      if (session.status === 'completed' || session.status === 'cancelled') {
        try {
          const recap = await sessionRecapService.getBySessionId(session.id);
          if (recap) {
            setPersistedHighlights(recap.highlights);
            setPersistedSummaryText(recap.summaryText);
          } else {
            setPersistedHighlights(null);
            setPersistedSummaryText(null);
          }
        } catch {
          setPersistedHighlights(null);
          setPersistedSummaryText(null);
        }
      } else {
        setPersistedHighlights(null);
        setPersistedSummaryText(null);
      }

      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : t('sagaSession.hooks.prepareRecap.loadError'));
      setBaseMeta(null);
      setPersistedHighlights(null);
      setPersistedSummaryText(null);
    } finally {
      setIsLoading(false);
    }
  }, [user, input.sagaPublicId, input.sessionPublicId, t]);

  useEffect(() => {
    void loadBase();
  }, [loadBase]);

  useEffect(() => {
    if (!baseMeta) {
      setModel(null);
      return;
    }
    const audience =
      baseMeta.selfRole === 'gamemaster'
        ? 'gamemaster'
        : baseMeta.selfRole === 'player'
          ? 'player'
          : 'viewer';
    const shared = runtime.state?.gameplay.shared ?? {};
    const projected = projectAdventureRuntimeForAudience(
      readAdventureRuntime(shared),
      audience,
    );
    const v2 = readAdventureRuntimeV2(shared);
    const openDeadlines = listOpenDeadlines({
      deadlines:
        audience === 'gamemaster'
          ? v2.deadlines
          : v2.deadlines.filter(
              (d) => d.visibility === 'public' || d.visibility === 'shared',
            ),
    });
    const consequenceInputs = projected.consequences.map((c) => ({
      id: c.id,
      kind: c.kind,
      summary: c.summary,
      createdAt: c.createdAt,
      visibility: c.visibility,
    }));
    const usePersisted =
      (baseMeta.status === 'completed' || baseMeta.status === 'cancelled')
      && persistedHighlights != null;
    const highlights = usePersisted
      ? persistedHighlights
      : buildRecapHighlightLines({
          consequences: consequenceInputs,
          sessionStartedAtIso: baseMeta.summary.startedAtIso,
          sessionEndedAtIso: baseMeta.summary.endedAtIso,
        });
    const boteLines = buildBoteLines({
      consequences: consequenceInputs,
      // Between sessions: prefer news after previous episode ended when known.
      sinceIso: baseMeta.summary.endedAtIso,
    });
    setModel({
      summary: baseMeta.summary,
      selfRole: baseMeta.selfRole,
      status: baseMeta.status,
      projectId: projectId ?? '',
      sessionNumber: baseMeta.sessionNumber,
      roster: baseMeta.roster,
      prepareCta: buildPreparePrimaryCta({
        role: baseMeta.selfRole,
        status: baseMeta.status,
      }),
      recapCta: buildRecapPrimaryCta({ role: baseMeta.selfRole }),
      highlights,
      summaryText: usePersisted ? persistedSummaryText : null,
      highlightsSource: usePersisted ? 'persisted' : 'runtime',
      flagCount: Object.keys(projected.flags).length,
      definitionRef: projected.definitionRef,
      boteLines,
      openDeadlines,
      worldDay: v2.time.day,
    });
  }, [baseMeta, runtime.state, projectId, persistedHighlights, persistedSummaryText]);

  const createNextSession = useCallback(async () => {
    if (!projectId || !baseMeta || baseMeta.selfRole !== 'gamemaster') {
      setError(t('sagaSession.hooks.prepareRecap.gmOnlyNext'));
      return null;
    }
    setIsCreatingNext(true);
    try {
      const created = await projectService.createProjectSession({
        projectId,
        name: nextSessionDefaultName(baseMeta.summary.sessionName, baseMeta.sessionNumber),
      });
      if (!created.publicId) {
        throw new Error(t('sagaSession.hooks.prepareRecap.nextNoPublicId'));
      }
      return {
        sagaPublicId: input.sagaPublicId.trim().toUpperCase(),
        sessionPublicId: created.publicId.trim().toUpperCase(),
      };
    } catch (err) {
      setError(
        err instanceof Error ? err.message : t('sagaSession.hooks.prepareRecap.nextFailed'),
      );
      return null;
    } finally {
      setIsCreatingNext(false);
    }
  }, [projectId, baseMeta, input.sagaPublicId, t]);

  return {
    model,
    // Do not block shell paint on realtime runtime subscribe.
    isLoading,
    error: error ?? (runtime.error && !model ? runtime.error : null),
    isCreatingNext,
    createNextSession,
    refresh: loadBase,
  };
}
