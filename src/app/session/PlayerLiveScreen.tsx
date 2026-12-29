/**
 * PlayerLiveScreen — Playtable Shell Player View: 2x2 OBS Grid + Character Dock (MP-U01 / #1360, #368).
 * Location: src/app/session/PlayerLiveScreen.tsx
 *
 * Reuses PlayerPanel / Program / Knowledge / MediaPlane contracts. Private controls never enter Program.
 * Effective role is resolved from Session membership — URL alone grants no rights.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Camera,
  MaskHappy,
  UsersThree,
} from '@phosphor-icons/react';
import { AdaptiveLiveStage, useAdaptiveBand } from '../../shared/ui/adaptive';
import { Badge } from '../../shared/ui/badge';
import { Button } from '../../shared/ui/button';
import { useLocale } from '../../lib/i18n';
import type { LiveSessionAccess } from '../../domains/session/contracts/live-session-access';
import type { SagaTreeSkillKey } from '../../domains/rules/sagatree/character-creation';
import { findPcParticipantByCharacterId } from '../../domains/session/contracts/combat-encounter';
import { readSessionTurnTimerState } from '../../domains/session/contracts/turn-timer';
import {
  buildObsGridParticipants,
  type PlayerCameraDisplayMode,
  type PlaytableParticipantTileModel,
} from '../../domains/session/contracts/playtable-shell';
import { KnowledgeFeed } from './knowledge/KnowledgeFeed';
import { PlayerPanel } from './PlayerPanel';
import { ProgramDisplayShell } from './program/ProgramDisplayShell';
import { useProgramPresentation } from './hooks/useProgramPresentation';
import { useSessionKnowledge } from './hooks/useSessionKnowledge';
import { usePlayerPanel } from './hooks/usePlayerPanel';
import { useSessionMediaPlane } from './media/useSessionMediaPlane';
import {
  listSessionCharacterSheets,
  type SessionCharacterSheetEntry,
} from '../../infrastructure/session/session-character-sheets';
import {
  CombatActionBar,
  FullCharacterSheetOverlay,
  GroupCheckBanner,
  InitiativeBar,
  PlaytableBoard2D,
  PlaytableParticipantTile,
  PlaytablePlayerDock,
  PlaytableRoleBanner,
  PlaytableStageSlot,
  PlayerQuickToolsPanel,
  SessionTurnTimerPill,
  usePlaytableMembership,
  type PlaytablePlayerDockTab,
} from './playtable';

type PlayerLiveScreenProps = {
  sagaPublicId: string;
  sessionPublicId: string;
  characterPublicId: string | null;
  onNavigateHome: () => void;
};

export function PlayerLiveScreen({
  sagaPublicId,
  sessionPublicId,
  characterPublicId,
  onNavigateHome,
}: PlayerLiveScreenProps) {
  const { t } = useLocale();
  const band = useAdaptiveBand();
  const phone = band === 'phone';
  const [tab, setTab] = useState<PlaytablePlayerDockTab>('play');
  const [cameraMode, setCameraMode] = useState<PlayerCameraDisplayMode>('player');
  const [mobileSection, setMobileSection] = useState<'table' | 'dock'>('table');
  const [rollingSkillKey, setRollingSkillKey] = useState<string | null>(null);
  const [quickSkillError, setQuickSkillError] = useState<string | null>(null);
  const [access, setAccess] = useState<LiveSessionAccess | null>(null);
  const [fullSheetOpen, setFullSheetOpen] = useState(false);
  const [ownSheetEntry, setOwnSheetEntry] = useState<SessionCharacterSheetEntry | null>(null);
  const commandErrorRef = useRef<string | null>(null);

  const membership = usePlaytableMembership({
    sagaPublicId,
    sessionPublicId,
    requestedView: 'player',
  });
  const mediaPlane = useSessionMediaPlane({ preferMemory: true });

  const program = useProgramPresentation({
    sagaPublicId,
    sessionPublicId,
  });
  const panel = usePlayerPanel({
    sagaPublicId,
    sessionPublicId,
    characterPublicId,
  });
  commandErrorRef.current = panel.commandError;
  const knowledge = useSessionKnowledge({
    sagaPublicId,
    sessionPublicId,
    access,
  });

  useEffect(() => {
    if (membership.isLoading) {
      setAccess(null);
      return;
    }
    const characterId = panel.model.characterId ?? membership.assignedCharacterId;
    if (!characterId || !membership.decision.canUsePlayerControls) {
      setAccess(
        membership.decision.isReadOnly
          ? { role: 'viewer', capabilities: [], characterId: null }
          : null,
      );
      return;
    }
    setAccess({
      role: 'player',
      capabilities: [],
      characterId,
    });
  }, [
    membership.isLoading,
    panel.model.characterId,
    membership.assignedCharacterId,
    membership.decision.canUsePlayerControls,
    membership.decision.isReadOnly,
  ]);

  const obsParticipants = useMemo<readonly PlaytableParticipantTileModel[]>(() => {
    const presenceParticipants = mediaPlane.presence?.participants ?? [];
    const mapped: PlaytableParticipantTileModel[] = panel.model.roster.map((entry, idx) => {
      const mediaMatch = presenceParticipants.find((p) => p.identity === entry.userId);
      const published = mediaMatch?.published ?? [];
      return {
        id: entry.userId,
        displayName: entry.isSelf
          ? t('sagaSession.session.common.you')
          : t('sagaSession.session.playerLive.playerNumber', { num: idx + 1 }),
        characterName: entry.isSelf
          ? panel.model.characterName || t('sagaSession.session.playerLive.yourCharacter')
          : entry.characterId
            ? t('sagaSession.session.playerLive.characterShort', {
                id: entry.characterId.slice(0, 6),
              })
            : t('sagaSession.session.playerLive.teammateNumber', { num: idx + 1 }),
        roleLabel: entry.isSelf
          ? t('sagaSession.session.playerLive.activePlayer')
          : t('sagaSession.session.playerLive.teammate'),
        avatarUrl: null,
        characterPortraitUrl: null,
        isOnline: entry.isOnline,
        isSelf: entry.isSelf,
        isSpeaking: false,
        micActive: published.includes('microphone'),
        cameraActive: published.includes('camera'),
        isPlaceholder: false,
      };
    });
    return buildObsGridParticipants(mapped);
  }, [panel.model.roster, panel.model.characterName, mediaPlane.presence, t]);

  const isReadOnly = membership.isLoading || !membership.decision.canUsePlayerControls;
  const showPlayerDock = !membership.isLoading && membership.decision.canUsePlayerControls;

  useEffect(() => {
    setOwnSheetEntry(null);
    setFullSheetOpen(false);
  }, [panel.sessionId, characterPublicId, isReadOnly]);

  useEffect(() => {
    if (!fullSheetOpen || isReadOnly || !panel.sessionId) return;
    const controller = new AbortController();
    void listSessionCharacterSheets(panel.sessionId, { signal: controller.signal })
      .then((res) => {
        if (!controller.signal.aborted) setOwnSheetEntry(res.sheets[0] ?? null);
      })
      .catch(() => {
        if (!controller.signal.aborted) setOwnSheetEntry(null);
      });
    return () => {
      controller.abort();
    };
  }, [fullSheetOpen, isReadOnly, panel.sessionId, panel.model.characterId]);
  const ownEncounterParticipant = useMemo(() => {
    const enc = panel.model.encounter;
    const charId = panel.model.characterId ?? membership.assignedCharacterId;
    if (!enc || enc.status !== 'active' || !charId) return null;
    return findPcParticipantByCharacterId(enc, charId);
  }, [panel.model.encounter, panel.model.characterId, membership.assignedCharacterId]);

  const handleQuickSkillRoll = async (skillKey: SagaTreeSkillKey): Promise<boolean> => {
    if (isReadOnly || !panel.model.canAttemptCheck) return false;
    setRollingSkillKey(skillKey);
    setQuickSkillError(null);
    try {
      const ok = await panel.requestCheck(skillKey, { mode: 'normal', useDrive: false });
      if (ok) {
        setTab('play');
      } else {
        setQuickSkillError(
          commandErrorRef.current || t('sagaSession.session.playerLive.skillRollFailed'),
        );
      }
      return ok;
    } catch (err) {
      setQuickSkillError(
        err instanceof Error
          ? err.message
          : t('sagaSession.session.playerLive.skillRollFailed'),
      );
      return false;
    } finally {
      setRollingSkillKey(null);
    }
  };

  const dockElement = (
    <PlaytablePlayerDock
      model={panel.model}
      activeTab={tab}
      onTabChange={setTab}
      readOnly={isReadOnly}
      canRoll={panel.model.canAttemptCheck && !isReadOnly}
      rollingSkillKey={rollingSkillKey}
      onQuickSkillRoll={handleQuickSkillRoll}
      onOpenFullSheet={() => setFullSheetOpen(true)}
      playPanelSlot={
        <PlayerPanel
          sagaPublicId={sagaPublicId}
          sessionPublicId={sessionPublicId}
          characterPublicId={characterPublicId}
          onNavigateHome={onNavigateHome}
          embedMode="rail"
          externalPanel={panel}
          hideGroupCheckBanner
        />
      }
      knowledgeSlot={
        <div>
          <h2 className="mb-2 text-sm font-semibold text-foreground">
            {t('sagaSession.session.playerLive.knowledgeTitle')}
          </h2>
          {knowledge.error ? (
            <p className="text-sm text-destructive" role="alert">
              {knowledge.error}
            </p>
          ) : (
            <KnowledgeFeed
              projection={knowledge.projection}
              emptyLabel={t('sagaSession.session.playerLive.knowledgeEmpty')}
            />
          )}
        </div>
      }
      rosterSlot={
        <div>
          <h2 className="mb-2 text-sm font-semibold text-foreground">
            {t('sagaSession.session.common.atTable')}
          </h2>
          <p className="mb-2 text-xs text-muted-foreground">
            {characterPublicId
              ? t('sagaSession.session.playerLive.rosterMetaWithCharacter', {
                  sagaId: sagaPublicId,
                  sessionId: sessionPublicId,
                  characterId: characterPublicId,
                })
              : t('sagaSession.session.playerLive.rosterMeta', {
                  sagaId: sagaPublicId,
                  sessionId: sessionPublicId,
                })}
          </p>
          <ul className="space-y-1.5 text-sm" data-player-live-roster="v1">
            {panel.model.roster.length === 0 ? (
              <li className="text-muted-foreground">
                {t('sagaSession.session.common.noTeammates')}
              </li>
            ) : (
              panel.model.roster.map((entry) => (
                <li
                  key={entry.userId}
                  className="flex items-center justify-between gap-2 rounded-md border border-border bg-background px-2.5 py-1.5"
                >
                  <span className="truncate text-xs font-medium text-foreground">
                    {entry.isSelf ? t('sagaSession.session.common.you') : entry.userId.slice(0, 8)}
                    {entry.characterId ? ` · ${entry.characterId.slice(0, 8)}` : ''}
                  </span>
                  <span className="shrink-0 text-[11px] text-muted-foreground">
                    {entry.isOnline
                      ? t('sagaSession.session.common.onlineLower')
                      : t('sagaSession.session.common.offlineLower')}
                  </span>
                </li>
              ))
            )}
          </ul>
          <Button type="button" variant="outline" className="mt-4 min-h-11 w-full" onClick={onNavigateHome}>
            {t('workspace.saga.back')}
          </Button>
        </div>
      }
      toolsSlot={
        <PlayerQuickToolsPanel
          sessionName={sessionPublicId}
          locationName={program.readModel?.scene?.locationLabel ?? program.readModel?.scene?.title ?? null}
          characterLevel={panel.model.level ?? 1}
          characterStrength={(() => {
            const attrLine = panel.model.attributes.find((a) => {
              const k = String(a.key).toLowerCase();
              return k === 'strength' || k === 'staerke' || k === 'koerper';
            });
            if (attrLine && Number.isFinite(attrLine.value)) return attrLine.value;
            const sheetAttrs = ownSheetEntry?.sheet?.attributes;
            if (sheetAttrs && typeof sheetAttrs === 'object' && !Array.isArray(sheetAttrs)) {
              const rec = sheetAttrs as Record<string, unknown>;
              const raw = rec.strength ?? rec.staerke ?? rec.koerper;
              if (typeof raw === 'number' && Number.isFinite(raw)) return raw;
            }
            return 2;
          })()}
          currentLoad={(() => {
            const rawInv = ownSheetEntry?.sheet?.inventory;
            if (rawInv && typeof rawInv === 'object' && !Array.isArray(rawInv)) {
              const items = (rawInv as Record<string, unknown>).items;
              if (Array.isArray(items)) {
                let totalWeight = 0;
                let hasWeight = false;
                for (const item of items) {
                  if (!item || typeof item !== 'object') continue;
                  const rec = item as Record<string, unknown>;
                  if (typeof rec.weight === 'number' && Number.isFinite(rec.weight)) {
                    const qty =
                      typeof rec.quantity === 'number' && Number.isFinite(rec.quantity)
                        ? rec.quantity
                        : 1;
                    totalWeight += Math.max(0, rec.weight) * Math.max(0, qty);
                    hasWeight = true;
                  }
                }
                if (hasWeight) return Math.round(totalWeight * 10) / 10;
              }
            }
            return panel.model.inventory.length;
          })()}
          rulesetKey={panel.rulesetKey}
          visibleKnowledgeItems={(knowledge.projection?.facts ?? []).map((fact) => ({
            id: fact.id,
            summary: fact.title,
            visibility: 'party',
          }))}
          visibleRollsCount={panel.rollFeed.length}
        />
      }
    />
  );

  const turnTimer = useMemo(
    () => readSessionTurnTimerState(program.shared),
    [program.shared],
  );

  const stageElement = (
    <div className="flex h-full min-h-0 min-w-0 flex-col gap-2.5 overflow-y-auto p-2.5 sm:p-3">
      {/* Top OBS mode bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-card px-3 py-2">
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <UsersThree className="h-4 w-4 shrink-0 text-primary" weight="regular" aria-hidden="true" />
          <span className="text-xs font-semibold text-foreground">
            {t('sagaSession.session.playerLive.obsBarTitle')}
          </span>
          <Badge variant="outline" className="hidden text-[10px] sm:inline-flex">
            {t('sagaSession.session.playerLive.mediaHealth', {
              health: mediaPlane.status.health,
            })}
          </Badge>
          <SessionTurnTimerPill
            timer={turnTimer}
            serverClockOffsetMs={program.serverClockOffsetMs}
          />
        </div>

        {/* Spielermodus vs. Charaktermodus */}
        <div
          className="flex items-center gap-1"
          data-player-mode-toggle="v1"
          role="group"
          aria-label={t('sagaSession.session.playerLive.viewModeAria')}
        >
          <Button
            type="button"
            size="sm"
            variant={cameraMode === 'player' ? 'default' : 'outline'}
            className="min-h-11 gap-1.5 px-2.5 text-xs"
            data-player-mode="player"
            aria-pressed={cameraMode === 'player'}
            onClick={() => setCameraMode('player')}
          >
            <Camera className="h-4 w-4" weight="regular" aria-hidden="true" />
            <span>{t('sagaSession.session.playerLive.playerMode')}</span>
          </Button>
          <Button
            type="button"
            size="sm"
            variant={cameraMode === 'character' ? 'default' : 'outline'}
            className="min-h-11 gap-1.5 px-2.5 text-xs"
            data-player-mode="character"
            aria-pressed={cameraMode === 'character'}
            onClick={() => setCameraMode('character')}
          >
            <MaskHappy className="h-4 w-4" weight="regular" aria-hidden="true" />
            <span>{t('sagaSession.session.playerLive.characterMode')}</span>
          </Button>
        </div>
      </div>

      {quickSkillError ? (
        <div
          role="alert"
          className="rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs font-medium text-foreground"
        >
          {quickSkillError}
        </div>
      ) : null}

      {/* Active GM Group Check Banner — single authoritative banner on stage */}
      {!isReadOnly && panel.activeGroupCheck ? (
        <GroupCheckBanner
          key={panel.activeGroupCheck.id}
          prompt={panel.activeGroupCheck}
          characterPublicId={panel.model.characterPublicId}
          characterId={panel.model.characterId}
          selfUserId={panel.selfUserId}
          driveAvailable={panel.model.drive}
          canRoll={panel.model.canAttemptCheck}
          errorDetail={panel.commandError}
          onAnswerGroupCheck={panel.answerGroupCheck}
        />
      ) : null}

      {/* Active Encounter Initiative & Combat Action Bar (MP-U03 / #1362) */}
      {panel.model.encounter?.status === 'active' ? (
        <div className="w-full min-w-0 space-y-2" data-player-combat-strip="v1">
          <InitiativeBar
            encounter={panel.model.encounter}
            role={isReadOnly ? 'spectator' : 'player'}
            selfCharacterId={panel.model.characterId ?? membership.assignedCharacterId}
            rulesetKey={panel.rulesetKey}
          />
          {!isReadOnly && ownEncounterParticipant ? (
            <CombatActionBar
              encounter={panel.model.encounter}
              participant={ownEncounterParticipant}
              rulesetKey={panel.rulesetKey}
              readOnly={isReadOnly}
              disabled={!panel.model.canAttemptCheck}
              errorDetail={panel.commandError}
              onSpendAction={panel.spendAction}
              onAttackRoll={(skill) => panel.requestCheck(skill)}
              onDamageRoll={(formula, label) => panel.rollFormula({ formula, label })}
            />
          ) : null}
        </div>
      ) : null}

      {/* 2x2 OBS Grid: 3 participant tiles + 1 "Live Bild vom Geschehen" stage tile */}
      <div
        className="grid min-h-0 flex-1 grid-cols-1 gap-2.5 md:grid-cols-2"
        data-obs-grid="2x2"
      >
        {obsParticipants.map((participant) => (
          <PlaytableParticipantTile
            key={participant.id}
            participant={participant}
            mode={cameraMode}
          />
        ))}
        <PlaytableStageSlot
          readModel={program.readModel}
          stageOverride={panel.board?.enabled ? 'board-2d' : 'auto'}
          compact
          boardContent={
            <PlaytableBoard2D
              board={panel.board}
              role={isReadOnly ? 'spectator' : 'player'}
              actorUserId={panel.selfUserId}
              actorCharacterId={panel.model.characterId ?? membership.assignedCharacterId}
              errorDetail={panel.commandError}
              onMoveToken={isReadOnly ? undefined : panel.moveBoardToken}
            />
          }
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
    </div>
  );

  return (
    <div
      className="flex h-full min-h-0 min-w-0 flex-col overflow-x-hidden bg-background text-foreground"
      data-player-live-screen="v2"
      data-au-surface="player-live"
      data-playtable-effective-role={membership.decision.effectiveView}
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-card/80 px-3 py-2 text-xs text-muted-foreground sm:px-4">
        <span className="truncate">
          {t('sagaSession.session.playerLive.headerTitle')}
          {characterPublicId ? ` · ${characterPublicId}` : ''}
        </span>
        {phone ? (
          <div
            className="flex items-center gap-1"
            data-player-mobile-switcher="v1"
            role="group"
            aria-label={t('sagaSession.session.playerLive.mobileSwitcherAria')}
          >
            <Button
              type="button"
              size="sm"
              variant={mobileSection === 'table' ? 'default' : 'outline'}
              className="min-h-11 px-2.5 text-xs"
              aria-pressed={mobileSection === 'table'}
              onClick={() => setMobileSection('table')}
            >
              {t('sagaSession.session.playerLive.mobileTable')}
            </Button>
            <Button
              type="button"
              size="sm"
              variant={mobileSection === 'dock' ? 'default' : 'outline'}
              className="min-h-11 px-2.5 text-xs"
              aria-pressed={mobileSection === 'dock'}
              onClick={() => setMobileSection('dock')}
            >
              {t('sagaSession.session.playerLive.mobileDock')}
            </Button>
          </div>
        ) : null}
      </div>

      {!membership.isLoading && membership.error ? (
        <div
          role="alert"
          data-playtable-membership-error="true"
          className="flex flex-wrap items-center justify-between gap-2 border-b border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-foreground sm:px-4"
        >
          <span>{membership.error}</span>
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="min-h-11 px-3 text-xs"
            data-playtable-membership-retry="true"
            onClick={membership.retry}
          >
            {t('common.actions.retry')}
          </Button>
        </div>
      ) : !membership.isLoading && membership.decision.roleMismatchBanner ? (
        <PlaytableRoleBanner message={membership.decision.roleMismatchBanner} />
      ) : null}

      <AdaptiveLiveStage
        className="min-h-0 flex-1"
        stageClassName="min-h-0 flex-1"
        stage={
          membership.isLoading ? (
            <div
              className="flex h-full min-h-0 flex-col items-center justify-center p-6 text-sm text-muted-foreground"
              data-playtable-membership-loading="true"
              role="status"
            >
              {t('sagaSession.session.playerLive.checkingMembership')}
            </div>
          ) : (
            stageElement
          )
        }
        rightRail={
          phone || !showPlayerDock ? undefined : (
            <div className="flex h-full min-h-0 flex-col" data-player-live-rail="desktop">
              {dockElement}
            </div>
          )
        }
        bottomRail={
          phone && showPlayerDock ? (
            <div
              className={
                mobileSection === 'dock'
                  ? 'h-[58vh] overflow-y-auto'
                  : 'max-h-[38vh] overflow-y-auto'
              }
              data-player-live-rail="mobile"
            >
              {dockElement}
            </div>
          ) : undefined
        }
      />
      {!isReadOnly && fullSheetOpen && ownSheetEntry ? (
        <FullCharacterSheetOverlay
          open={fullSheetOpen}
          onOpenChange={setFullSheetOpen}
          role="player"
          characterId={ownSheetEntry.id}
          publicId={ownSheetEntry.publicId}
          name={ownSheetEntry.name}
          level={ownSheetEntry.level}
          portraitUrl={panel.model.portraitUrl}
          sheet={ownSheetEntry.sheet}
          resources={panel.sheetResources}
          encounterHp={
            ownEncounterParticipant && !ownEncounterParticipant.hpRedacted
              ? {
                  hpCurrent: ownEncounterParticipant.hpCurrent,
                  hpMax: ownEncounterParticipant.hpMax,
                }
              : null
          }
          disabled={!panel.model.canAttemptCheck}
          errorDetail={panel.commandError}
          onRollCheck={(skill) => panel.requestCheck(skill)}
          onRollFormula={(rollInput) => panel.rollFormula(rollInput)}
          onSheetAction={(action, extra) => panel.runSheetAction(action, extra)}
        />
      ) : null}
    </div>
  );
}
