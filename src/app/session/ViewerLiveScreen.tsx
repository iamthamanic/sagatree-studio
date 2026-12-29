/**
 * ViewerLiveScreen — Read-only Program Playtable View + minimal public session context (MP-U01 / #1360, #370).
 * Location: src/app/session/ViewerLiveScreen.tsx
 *
 * Not a player without character. No gameplay mutations, no private knowledge, no GM docks.
 */
import { useMemo } from 'react';
import { Eye } from '@phosphor-icons/react';
import type { RulesetKey } from '../../domains/rules/kernel';
import { readEncounterState } from '../../domains/session/contracts/combat-encounter';
import {
  readActiveGroupCheck,
  readRollFeed,
} from '../../domains/session/contracts/shared-rolls';
import { readBoard2DState } from '../../domains/session/contracts/board-2d';
import { readSessionTurnTimerState } from '../../domains/session/contracts/turn-timer';
import { AdaptiveLiveStage, useAdaptiveBand } from '../../shared/ui/adaptive';
import { Badge } from '../../shared/ui/badge';
import { Button } from '../../shared/ui/button';
import { useLocale } from '../../lib/i18n';
import { KnowledgeFeed } from './knowledge/KnowledgeFeed';
import { ProgramDisplayShell } from './program/ProgramDisplayShell';
import { useProgramPresentation } from './hooks/useProgramPresentation';
import { useSessionKnowledge } from './hooks/useSessionKnowledge';
import { InitiativeBar, PlaytableBoard2D, PlaytableStageSlot, RollFeed, SessionTurnTimerPill } from './playtable';

type ViewerLiveScreenProps = {
  sagaPublicId: string;
  sessionPublicId: string;
  onNavigateHome: () => void;
};

export function ViewerLiveScreen({
  sagaPublicId,
  sessionPublicId,
  onNavigateHome,
}: ViewerLiveScreenProps) {
  const { t } = useLocale();
  const band = useAdaptiveBand();
  const phone = band === 'phone';
  const program = useProgramPresentation({ sagaPublicId, sessionPublicId });
  const knowledge = useSessionKnowledge({
    sagaPublicId,
    sessionPublicId,
    access: { role: 'viewer', capabilities: [], characterId: null },
  });
  const activeRulesetKey: RulesetKey =
    typeof program.shared.rulesetKey === 'string' && program.shared.rulesetKey.trim()
      ? (program.shared.rulesetKey.trim() as RulesetKey)
      : 'sagatree-core';
  const rollFeed = useMemo(
    () =>
      readRollFeed(program.shared, activeRulesetKey, undefined, {
        allowUnredactedSecrets: false,
      }),
    [program.shared, activeRulesetKey],
  );
  const activeGroupCheck = useMemo(
    () =>
      readActiveGroupCheck(program.shared, activeRulesetKey, undefined, {
        includeGmTarget: false,
      }),
    [program.shared, activeRulesetKey],
  );
  const encounter = useMemo(
    () => readEncounterState(program.shared, activeRulesetKey),
    [program.shared, activeRulesetKey],
  );
  const board = useMemo(
    () => readBoard2DState(program.shared, { allowGmOnly: false }),
    [program.shared],
  );
  const turnTimer = useMemo(
    () => readSessionTurnTimerState(program.shared),
    [program.shared],
  );

  const viewerAside = (
    <aside
      className={
        phone
          ? 'flex flex-col gap-3 p-3'
          : 'flex h-full min-h-0 flex-col gap-3 overflow-y-auto p-3'
      }
      data-viewer-context="v1"
    >
      <div className="rounded-xl border border-border bg-card p-3">
        <h2 className="text-sm font-semibold text-foreground">
          {t('sagaSession.session.viewer.title')}
        </h2>
        <p className="mt-1 text-xs text-muted-foreground">
          {t('sagaSession.session.viewer.description')}
        </p>
      </div>
      <div data-viewer-roll-feed="v1">
        <RollFeed
          entries={rollFeed}
          role="spectator"
          activeGroupCheckId={activeGroupCheck?.id ?? null}
          maxHeightClassName={phone ? 'max-h-none' : 'max-h-72'}
          emptyLabel={t('sagaSession.session.viewer.emptyRolls')}
        />
      </div>
      <div className="rounded-xl border border-border bg-card p-3">
        <h3 className="mb-1.5 text-sm font-semibold text-foreground">
          {t('sagaSession.session.viewer.publicContextTitle')}
        </h3>
        {knowledge.error ? (
          <p className="text-xs text-destructive" role="alert">
            {knowledge.error}
          </p>
        ) : (
          <KnowledgeFeed
            projection={knowledge.projection}
            emptyLabel={t('sagaSession.session.viewer.emptyContext')}
          />
        )}
      </div>
      <Button type="button" variant="outline" className="min-h-11" onClick={onNavigateHome}>
        {t('workspace.saga.back')}
      </Button>
    </aside>
  );

  return (
    <div
      className="flex h-full min-h-0 min-w-0 flex-col overflow-x-hidden bg-background text-foreground"
      data-viewer-live-screen="v1"
      data-au-surface="viewer-live"
      data-playtable-effective-role="viewer"
    >
      <div className="flex items-center justify-between gap-2 border-b border-border bg-card/80 px-3 py-2 text-xs text-muted-foreground sm:px-4">
        <span className="flex items-center gap-1.5 truncate">
          <Eye className="h-4 w-4 shrink-0 text-primary" weight="regular" aria-hidden="true" />
          <span className="truncate">
            {t('sagaSession.session.viewer.headerMeta', {
              sagaId: sagaPublicId,
              sessionId: sessionPublicId,
            })}
          </span>
        </span>
        <div className="flex shrink-0 items-center gap-2">
          <SessionTurnTimerPill
            timer={turnTimer}
            serverClockOffsetMs={program.serverClockOffsetMs}
          />
          <Badge variant="outline" className="shrink-0 text-[10px]">
            {t('sagaSession.session.viewer.badge')}
          </Badge>
        </div>
      </div>
      <AdaptiveLiveStage
        className="min-h-0 flex-1"
        stage={
          <div className="flex h-full min-h-0 w-full min-w-0 flex-col gap-2.5 p-2.5 sm:p-3">
            {encounter?.status === 'active' ? (
              <div data-viewer-initiative-strip="v1">
                <InitiativeBar
                  encounter={encounter}
                  role="spectator"
                  rulesetKey={activeRulesetKey}
                />
              </div>
            ) : null}
            <PlaytableStageSlot
              className="min-h-0 flex-1"
              readModel={program.readModel}
              stageOverride={board?.enabled ? 'board-2d' : 'auto'}
              boardContent={<PlaytableBoard2D board={board} role="spectator" />}
              programContent={
                <ProgramDisplayShell
                  readModel={program.readModel}
                  isLoading={program.isLoading}
                  error={program.error}
                  solavisStage={program.solavisStage}
                />
              }
            />
          </div>
        }
        rightRail={phone ? undefined : viewerAside}
        bottomRail={
          phone ? <div className="max-h-[40vh] overflow-y-auto">{viewerAside}</div> : undefined
        }
      />
    </div>
  );
}
