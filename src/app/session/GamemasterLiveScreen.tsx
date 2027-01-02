/**
 * GamemasterLiveScreen — Playtable Shell GM Regie-Pult (MP-U01 / #1360, #369).
 * Location: src/app/session/GamemasterLiveScreen.tsx
 *
 * Reuses SharedScene/Program/Knowledge/Combat/MediaPlane GM controls.
 * Route grants no rights: GM Regie-Docks render only when Session membership confirms Gamemaster role.
 */
import { useEffect, useMemo, useState } from 'react';
import { DiceSix, Eye, Flag } from '@phosphor-icons/react';
import { AdaptiveLiveStage, useAdaptiveBand } from '../../shared/ui/adaptive';
import { Button } from '../../shared/ui/button';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '../../shared/ui/tabs';
import { useAuth } from '../../lib/auth-context';
import { useLocale } from '../../lib/i18n';
import { AuenweltProvisionPanel, useProjectSummaries } from '../project';
import { AdventureNpcCreatureInstancesPanel } from './AdventureNpcCreatureInstancesPanel';
import { AdventureRuntimeControls } from './AdventureRuntimeControls';
import { SagaPartyLocationGmPanel } from './SagaPartyLocationGmPanel';
import { SagaSimulationGmPanel } from './SagaSimulationGmPanel';
import { WorldMapPlayerView } from '../world';
import { useAdventureRuntime } from './hooks/useAdventureRuntime';
import { upgradeAdventureRuntimeV1toV2 } from '../../domains/session/contracts/adventure-runtime-state';
import { isSagaGmRole, normalizeSagaRole } from '../../domains/saga/roles';
import { SessionLookSettings } from './SessionLookSettings';
import { SessionInviteShareButton } from './SessionInviteShareButton';
import { GoldenAdventureDornhainPanel } from './GoldenAdventureDornhainPanel';
import { CombatEncounterGmPanel } from './CombatEncounterGmPanel';
import { GmActionPalette } from './GmActionPalette';
import { KnowledgeFeed } from './knowledge/KnowledgeFeed';
import { KnowledgeGmControls } from './knowledge/KnowledgeGmControls';
import { ProgramDisplayShell } from './program/ProgramDisplayShell';
import { ProgramGmControls } from './program/ProgramGmControls';
import { SharedSceneGmControls } from './SharedSceneGmControls';
import { SessionAvatarStrip } from './SessionAvatarStrip';
import { useCombatEncounter } from './hooks/useCombatEncounter';
import { useProgramPresentation } from './hooks/useProgramPresentation';
import { useSessionKnowledge } from './hooks/useSessionKnowledge';
import { useSessionRuntime } from './hooks/useSessionRuntime';
import { useSharedScenePresentation } from './hooks/useSharedScenePresentation';
import { useSessionMediaPlane } from './media/useSessionMediaPlane';
import type { GmOverlayOption } from '../../domains/session/contracts/playtable-shell';
import type { RulesetKey } from '../../domains/rules/kernel';
import type { NpcCreatureInstance } from '../../domains/npc-creature';
import { currentEncounterActor } from '../../domains/session/contracts/combat-encounter';
import {
  readActiveGroupCheck,
  readRollFeed,
} from '../../domains/session/contracts/shared-rolls';
import { listNpcCreatureInstances } from '../../infrastructure/npc-creature/npc-creature-service';
import {
  listSessionCharacterSheets,
  type SessionCharacterSheetEntry,
} from '../../infrastructure/session/session-character-sheets';
import {
  DiceConsole, FullCharacterSheetOverlay, GmGroupCheckPromptCard, GmQuickImproToolbox,
  InitiativeBar, PlaytableBoard2D, PlaytableGmCarousel, PlaytableGmOverlayControls,
  PlaytableGmRecordingCard, PlaytableGmWorldFactsCard, PlaytableParticipantTile,
  PlaytableRoleBanner, PlaytableStageSlot, RollFeed, SessionTurnTimerPill,
  usePlaytableMembership,
} from './playtable';
import {
  buildGmWebcamParticipants, DEFAULT_OVERLAY_COUNTDOWN_SECONDS, isNavTab,
  makeGmRollKey, resolveGmOpenSheetState, type NavTab, type ViewAsMode,
} from './gm-live-helpers';
import { useGamemasterLiveBoard } from './useGamemasterLiveBoard';
import { useGamemasterTurnTimer } from './useGamemasterTurnTimer';
import { useGamemasterLiveDice } from './useGamemasterLiveDice';
import { GamemasterLiveActionRail } from './GamemasterLiveActionRail';
import { GamemasterLiveViewAsCard } from './GamemasterLiveViewAsCard';
import { GamemasterLiveMobileRail } from './GamemasterLiveMobileRail';

type GamemasterLiveScreenProps = {
  sagaPublicId: string;
  sessionPublicId: string;
  onNavigateHome: () => void;
};

export function GamemasterLiveScreen({
  sagaPublicId,
  sessionPublicId,
  onNavigateHome,
}: GamemasterLiveScreenProps) {
  const band = useAdaptiveBand();
  const { t } = useLocale();
  const phone = band === 'phone';
  const [navTab, setNavTab] = useState<NavTab>('scenes');
  const [viewAs, setViewAs] = useState<ViewAsMode>('gm');
  const [viewAsCharacterId, setViewAsCharacterId] = useState<string>('');
  const [automaticMode, setAutomaticMode] = useState<boolean>(true);
  const [activeOverlay, setActiveOverlay] = useState<GmOverlayOption>('live');
  const [countdownSeconds, setCountdownSeconds] = useState<number>(
    DEFAULT_OVERLAY_COUNTDOWN_SECONDS,
  );
  const [selectedEntityId, setSelectedEntityId] = useState<string | null>(null);
  const [focusEntityLabel, setFocusEntityLabel] = useState<string | null>(null);
  const [worldFactsSearch, setWorldFactsSearch] = useState<string>('');
  const [gmNpcInstances, setGmNpcInstances] = useState<NpcCreatureInstance[]>([]);
  const [gmSheets, setGmSheets] = useState<readonly SessionCharacterSheetEntry[]>([]);
  const [gmOpenSheetCharacterId, setGmOpenSheetCharacterId] = useState<string | null>(null);
  const [mobileSection, setMobileSection] = useState<'dice' | 'nav' | 'actions'>('dice');

  const { user } = useAuth();
  const membership = usePlaytableMembership({
    sagaPublicId,
    sessionPublicId,
    requestedView: 'gamemaster',
  });
  const mediaPlane = useSessionMediaPlane({ preferMemory: true });
  const { projects } = useProjectSummaries({ enabled: true });
  const gmProjects = projects.filter(
    (project) =>
      isSagaGmRole(normalizeSagaRole(project.selfRole)) ||
      (project.selfRole == null && user !== null && project.gmUserId === user.id),
  );
  const activeProjectId = membership.projectId;
  const sharedScene = useSharedScenePresentation({ sagaPublicId, sessionPublicId });
  const program = useProgramPresentation({ sagaPublicId, sessionPublicId });
  const knowledge = useSessionKnowledge({
    sagaPublicId,
    sessionPublicId,
    access:
      !membership.decision.canUseGmControls
        ? { role: 'viewer', capabilities: [], characterId: null }
        : viewAs === 'player' && viewAsCharacterId
          ? { role: 'player', capabilities: [], characterId: viewAsCharacterId }
          : { role: 'gamemaster', capabilities: [], characterId: null },
  });
  const canUseGmControls = !membership.isLoading && membership.decision.canUseGmControls;
  const combat = useCombatEncounter({ sagaPublicId, sessionPublicId, enabled: canUseGmControls });
  const runtimeSessionId = membership.sessionId;
  const runtime = useSessionRuntime(canUseGmControls ? runtimeSessionId : null);
  const gmAccess = useMemo(
    () => ({
      role: canUseGmControls ? ('gamemaster' as const) : ('viewer' as const),
      capabilities: [] as const,
      characterId: null,
    }),
    [canUseGmControls],
  );
  const adventure = useAdventureRuntime({
    sessionId: canUseGmControls ? runtimeSessionId : null,
    access: gmAccess,
  });
  const partyLocationRef = upgradeAdventureRuntimeV1toV2(adventure.state).partyLocationRef;
  const normalizedSagaId = sagaPublicId.trim().toUpperCase();
  const activeProject =
    projects.find((p) => (p.publicId ?? '').trim().toUpperCase() === normalizedSagaId) ?? null;
  const worldProfileId = activeProject?.worldProfileId ?? null;

  useEffect(() => {
    if (!automaticMode || !canUseGmControls) return;
    const timer = setInterval(() => {
      setCountdownSeconds((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(timer);
  }, [automaticMode, canUseGmControls]);

  useEffect(() => {
    setSelectedEntityId(null);
    setFocusEntityLabel(null);
    setGmSheets([]);
    setGmOpenSheetCharacterId(null);
  }, [runtimeSessionId]);

  useEffect(() => {
    if (!canUseGmControls || !runtimeSessionId) return;
    const controller = new AbortController();
    void listSessionCharacterSheets(runtimeSessionId, { signal: controller.signal })
      .then((res) => {
        if (!controller.signal.aborted) setGmSheets(res.sheets);
      })
      .catch(() => {
        if (!controller.signal.aborted) setGmSheets([]);
      });
    return () => controller.abort();
  }, [canUseGmControls, runtimeSessionId, combat.roster.length]);

  useEffect(() => {
    if (!canUseGmControls || !activeProjectId) {
      setGmNpcInstances([]);
      return;
    }
    let cancelled = false;
    void listNpcCreatureInstances(activeProjectId)
      .then((rows) => {
        if (!cancelled) {
          setGmNpcInstances(
            rows.filter(
              (inst) => !runtimeSessionId || !inst.sessionId || inst.sessionId === runtimeSessionId,
            ),
          );
        }
      })
      .catch(() => {
        if (!cancelled) setGmNpcInstances([]);
      });
    return () => {
      cancelled = true;
    };
  }, [canUseGmControls, activeProjectId, runtimeSessionId]);

  const board = useGamemasterLiveBoard({
    canUseGmControls, runtimeSessionId,
    sharedSource: runtime.state?.gameplay.shared ?? program.shared,
    applySceneCommand: async (payload, idempotencyKey, onError) =>
      (await runtime.applyCommand({ kind: 'scene', payload, idempotencyKey, onError })) !== null,
    gmSheets, roster: combat.roster, setActiveOverlay, setCountdownSeconds,
  });
  const gmTimer = useGamemasterTurnTimer({
    canUseGmControls, runtimeSessionId,
    sharedSource: runtime.state?.gameplay.shared ?? program.shared,
    serverClockOffsetMs: runtime.serverClockOffsetMs,
    applyGameplayCommand: async (payload, idempotencyKey) =>
      (await runtime.applyCommand({ kind: 'gameplay', payload, idempotencyKey })) !== null,
  });

  const webcamParticipants = useMemo(
    () => buildGmWebcamParticipants(combat.roster, mediaPlane.presence?.participants ?? [], t),
    [combat.roster, mediaPlane.presence, t],
  );

  const filteredWorldFactsProjection = useMemo(() => {
    if (!knowledge.projection) return null;
    const query = worldFactsSearch.trim().toLowerCase();
    if (!query) return knowledge.projection;
    return {
      ...knowledge.projection,
      facts: knowledge.projection.facts.filter((fact) => {
        const title = fact.title.toLowerCase();
        const body = (fact.body ?? '').toLowerCase();
        return title.includes(query) || body.includes(query);
      }),
    };
  }, [knowledge.projection, worldFactsSearch]);

  const recordingParticipants = useMemo(
    () =>
      webcamParticipants.map((p) => ({
        id: p.id,
        name: p.characterName,
        micActive: p.micActive,
      })),
    [webcamParticipants],
  );

  const sharedGameplay = runtime.state?.gameplay.shared;
  const activeRulesetKey: RulesetKey =
    typeof sharedGameplay?.rulesetKey === 'string' && sharedGameplay.rulesetKey.trim()
      ? (sharedGameplay.rulesetKey.trim() as RulesetKey)
      : 'sagatree-core';

  const gmRollFeed = useMemo(
    () =>
      readRollFeed(sharedGameplay ?? {}, activeRulesetKey, undefined, {
        allowUnredactedSecrets: canUseGmControls,
      }),
    [sharedGameplay, activeRulesetKey, canUseGmControls],
  );

  const gmActiveGroupCheck = useMemo(
    () =>
      readActiveGroupCheck(sharedGameplay ?? {}, activeRulesetKey, undefined, {
        includeGmTarget: canUseGmControls,
      }),
    [sharedGameplay, activeRulesetKey, canUseGmControls],
  );

  const {
    gmDiceDrawer,
    setGmDiceDrawer,
    gmSecretRollMode,
    setGmSecretRollMode,
    groupCheckTriggerRef,
    secretRollTriggerRef,
    lastDrawerTriggerRef,
    closeDiceDrawerAndRestoreFocus,
    handleGmRollFormula,
    handleGmPromptGroupCheck,
    handleGmClearGroupCheck,
  } = useGamemasterLiveDice({
    canUseGmControls,
    applyRollCommand: async (payload, idempotencyKey) => {
      const next = await runtime.applyCommand({ kind: 'roll', payload, idempotencyKey });
      return next !== null;
    },
  });

  const lastGmCheckEntry = useMemo(
    () => [...gmRollFeed].reverse().find((entry) => entry.kind === 'check' && !entry.isSecret) ?? null,
    [gmRollFeed],
  );

  const gmDiceError = runtime.commandError ?? runtime.error;

  const leftNav = (
    <div className="flex h-full min-h-0 flex-col p-2" data-gm-live-navigator="v1">
      <p className="px-1 pb-2 text-xs font-medium text-muted-foreground">{t('sagaSession.live.adventureHeading')}</p>
      <Tabs
        value={navTab}
        onValueChange={(value) => {
          if (isNavTab(value)) setNavTab(value);
        }}
        className="flex min-h-0 flex-1 flex-col"
      >
        <TabsList className="grid h-auto w-full grid-cols-2 gap-1 p-1 lg:grid-cols-1">
          {(
            [
              ['scenes', t('sagaSession.live.tabs.scenes')],
              ['npcs', t('sagaSession.live.tabs.npcs')],
              ['knowledge', t('sagaSession.live.tabs.knowledge')],
              ['items', t('sagaSession.live.tabs.items')],
              ['world', t('sagaSession.live.tabs.world')],
              ['impro', t('common.liveTools.gm.tabLabel')],
            ] as const
          ).map(([id, label]) => (
            <TabsTrigger
              key={id}
              value={id}
              data-gm-nav-tab={id}
              className="min-h-11 justify-start text-xs"
            >
              {label}
            </TabsTrigger>
          ))}
        </TabsList>
        <TabsContent value="scenes" className="mt-2 min-h-0 flex-1 space-y-3 overflow-y-auto">
          <SharedSceneGmControls
            presentation={sharedScene.presentation}
            isBusy={sharedScene.isPublishing || sharedScene.isLoading}
            error={sharedScene.error}
            onPublish={sharedScene.publishScene}
          />
          <ProgramGmControls sessionKey={`${sagaPublicId}/${sessionPublicId}`} isSwitching={program.isSwitching} onSwitch={program.switchProgram} solavisStage={program.solavisStage} onPublishSolavisStage={program.publishSolavisStage} />
        </TabsContent>
        <TabsContent value="npcs" className="mt-2 min-h-0 flex-1 overflow-y-auto">
          <AdventureNpcCreatureInstancesPanel gmProjects={gmProjects} />
        </TabsContent>
        <TabsContent value="knowledge" className="mt-2 min-h-0 flex-1 space-y-3 overflow-y-auto">
          <KnowledgeGmControls
            isBusy={knowledge.isRevealing || knowledge.isLoading}
            onReveal={knowledge.reveal}
          />
          <KnowledgeFeed projection={knowledge.projection} />
        </TabsContent>
        <TabsContent value="items" className="mt-2 min-h-0 flex-1 overflow-y-auto p-2 text-sm text-muted-foreground">
          {t('sagaSession.live.itemsHint')}
          <div data-gm-generic-action-slot="items" className="mt-2 min-h-11 rounded-md border border-dashed border-border p-2 text-xs">
            {t('sagaSession.live.itemsEmptySlot')}
          </div>
        </TabsContent>
        <TabsContent value="world" className="mt-2 min-h-0 flex-1 space-y-2 overflow-y-auto p-1">
          <SessionLookSettings sagaPublicId={sagaPublicId} sessionPublicId={sessionPublicId} />
          <AuenweltProvisionPanel />
          <GoldenAdventureDornhainPanel sessionId={runtimeSessionId} access={gmAccess} />
          <AdventureRuntimeControls sessionId={runtimeSessionId} access={gmAccess} />
          <SagaSimulationGmPanel sessionId={runtimeSessionId} access={gmAccess} />
          <SagaPartyLocationGmPanel sessionId={runtimeSessionId} access={gmAccess} />
          {worldProfileId ? (
            <div data-gm-party-map className="space-y-2">
              <p className="text-xs text-muted-foreground">{t('sagaSession.live.movePartyOnMap')}</p>
              <WorldMapPlayerView
                worldProfileId={worldProfileId}
                partyLocationRef={partyLocationRef}
                canMoveParty
                onPartyLocationChange={async (locationRef) => {
                  await adventure.run({ op: 'set_party_location', locationRef });
                }}
              />
            </div>
          ) : null}
          <div data-gm-generic-action-slot="world" className="min-h-11">
            <GmActionPalette
              access={gmAccess}
              isBusy={runtime.isLoading}
              errorDetail={gmDiceError}
              roster={combat.roster}
              npcInstances={gmNpcInstances}
              onExecute={async (command) => {
                const next = await runtime.applyCommand({
                  kind: command.kind,
                  payload: command.payload,
                  idempotencyKey: makeGmRollKey(`gm-world:${command.actionId}`),
                });
                return next !== null;
              }}
            />
          </div>
        </TabsContent>
        <TabsContent
          value="impro"
          forceMount
          className="mt-2 min-h-0 flex-1 overflow-y-auto p-1 data-[state=inactive]:hidden"
        >
          <GmQuickImproToolbox
            sagaPublicId={sagaPublicId} worldProfileId={worldProfileId}
            turnTimer={gmTimer.turnTimer} serverClockOffsetMs={gmTimer.serverClockOffsetMs}
            timerBusy={gmTimer.timerBusy} timerError={gmTimer.timerError}
            onTimerCommand={gmTimer.sendTimerCommand} onRevealToParty={knowledge.reveal}
          />
        </TabsContent>
      </Tabs>
    </div>
  );

  const rightRail = (
    <div
      className={
        phone
          ? 'flex flex-col gap-3 p-3'
          : 'flex h-full min-h-0 flex-col gap-3 overflow-y-auto p-3'
      }
      data-gm-live-session-rail="v1"
    >
      <div className="space-y-2.5" data-gm-dice-and-feed-rail="v1">
        {gmDiceError ? (
          <p
            role="alert"
            className="rounded-lg border border-destructive/40 bg-destructive/10 px-2.5 py-2 text-xs font-medium text-foreground"
          >
            {gmDiceError}
          </p>
        ) : null}
        {gmDiceDrawer !== 'group-check' ? (
          <GmGroupCheckPromptCard
            rulesetKey={activeRulesetKey}
            activePrompt={gmActiveGroupCheck}
            disabled={!canUseGmControls || runtime.isLoading}
            errorDetail={gmDiceError}
            onPromptGroupCheck={handleGmPromptGroupCheck}
            onClearGroupCheck={handleGmClearGroupCheck}
          />
        ) : null}
        {gmDiceDrawer !== 'secret-roll' ? (
          <DiceConsole
            title={t('sagaSession.live.gmDiceConsoleTitle')}
            compact
            disabled={!canUseGmControls || runtime.isLoading}
            errorDetail={gmDiceError}
            allowSecretToggle
            gmOnlyOverride={gmSecretRollMode}
            onGmOnlyChange={setGmSecretRollMode}
            lastCheckRollId={lastGmCheckEntry?.id ?? null}
            lastCheckLabel={lastGmCheckEntry?.skillLabel ?? lastGmCheckEntry?.skill ?? null}
            onRollFormula={handleGmRollFormula}
          />
        ) : null}
        <RollFeed
          entries={gmRollFeed}
          role="gm"
          disabled={!canUseGmControls || runtime.isLoading}
          maxHeightClassName={phone ? 'max-h-none' : 'max-h-72'}
          onFollowUpDamage={(rollId, dmgFormula) =>
            handleGmRollFormula({
              formula: dmgFormula,
              mode: 'normal',
              gmOnly: gmSecretRollMode,
              label: t('sagaSession.live.damageLabel'),
              followUpToRollId: rollId,
            })
          }
        />
      </div>

      <PlaytableGmWorldFactsCard
        searchQuery={worldFactsSearch}
        onSearchQueryChange={setWorldFactsSearch}
        factsContent={
          <div className="space-y-2">
            {worldFactsSearch.trim() ? (
              <p className="text-[11px] text-muted-foreground">
                {t('sagaSession.live.worldFactsFilterActive', { query: worldFactsSearch.trim() })}
              </p>
            ) : null}
            <KnowledgeFeed
              projection={filteredWorldFactsProjection}
              emptyLabel={
                worldFactsSearch.trim()
                  ? t('sagaSession.live.worldFactsNoMatch')
                  : t('sagaSession.live.worldFactsEmpty')
              }
            />
          </div>
        }
      />

      <div data-gm-view-as-player="v1">
        <GamemasterLiveViewAsCard
          viewAs={viewAs}
          viewAsCharacterId={viewAsCharacterId}
          onViewAsChange={setViewAs}
          onCharacterIdChange={setViewAsCharacterId}
        />
      </div>

      <PlaytableGmRecordingCard
        participants={recordingParticipants}
        mediaHealth={mediaPlane.status.health}
      />

      {runtimeSessionId ? <SessionInviteShareButton sessionId={runtimeSessionId} /> : null}

      <Button type="button" variant="outline" className="min-h-11" onClick={onNavigateHome}>
        {t('workspace.saga.back')}
      </Button>
    </div>
  );

  const actionRail = (
    <div
      className="max-h-[40vh] overflow-y-auto border-t border-border p-2 md:max-h-[38vh]"
      data-gm-live-action-rail="v1"
    >
      <GamemasterLiveActionRail
      paletteSlot={
        <div data-gm-generic-action-slot="primary" className="mb-3">
          <GmActionPalette
            access={gmAccess}
            isBusy={runtime.isLoading}
            errorDetail={gmDiceError}
            roster={combat.roster}
            npcInstances={gmNpcInstances}
            onExecute={async (command) => {
              const next = await runtime.applyCommand({
                kind: command.kind,
                payload: command.payload,
                idempotencyKey: makeGmRollKey(`gm-action:${command.actionId}`),
              });
              return next !== null;
            }}
          />
        </div>
      }
      encounterSlot={
        <CombatEncounterGmPanel
          projectId={activeProjectId}
          roster={combat.roster}
          encounter={combat.encounter}
          combatActive={combat.combatActive}
          isBusy={combat.isBusy || combat.isLoading}
          error={combat.error}
          sessionId={combat.sessionId ?? runtimeSessionId}
          access={gmAccess}
          rulesetKey={activeRulesetKey}
          instances={gmNpcInstances}
          selectedEntityId={selectedEntityId}
          onSelectEntity={(participant) => {
            setSelectedEntityId(participant.id);
            setFocusEntityLabel(participant.name);
          }}
          onStart={async (participants) => combat.runCombat({ action: 'start', participants })}
          onEnd={async () => combat.runCombat({ action: 'end' })}
          onNextTurn={async () => combat.runCombat({ action: 'nextTurn' })}
          onDamage={async (participantId, amount, mode) =>
            combat.applyDamage({ participantId, amount, mode })
          }
          onCondition={async (participantId, op, condition) =>
            combat.applyCondition({ participantId, op, condition })
          }
          onSpendAction={async (participantId, slot) =>
            combat.runCombat({ action: 'spendAction', participantId, slot })
          }
        />
      }
      />
    </div>
  );

  const gmCenterStage = (
    <div className="flex h-full min-h-0 min-w-0 flex-col gap-3 overflow-y-auto p-3">
      <section
        aria-label={t('sagaSession.live.playerWebcamsAria')}
        data-gm-webcam-strip="v1"
        className="space-y-2 rounded-xl border border-border bg-card p-2.5"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            {t('sagaSession.live.playerWebcamsHeading')}
          </span>
          <SessionTurnTimerPill timer={gmTimer.turnTimer} serverClockOffsetMs={gmTimer.serverClockOffsetMs} />
          <SessionAvatarStrip
            characters={combat.roster
              .filter((r) => Boolean(r.characterId))
              .slice(0, 8)
              .map((r) => ({
                characterId: r.characterId ?? r.userId,
                displayName: r.characterId
                  ? t('sagaSession.live.pcLabel', { id: r.characterId.slice(0, 8) })
                  : t('sagaSession.live.userLabel', { id: r.userId.slice(0, 8) }),
              }))}
          />
        </div>
        {gmSheets.length > 0 ? (
          <div className="flex flex-wrap items-center gap-1.5" data-gm-character-sheets-bar="v1">
            {gmSheets.map((entry) => (
              <Button
                key={entry.id}
                type="button"
                size="sm"
                variant="outline"
                className="min-h-11 gap-1.5 text-xs"
                data-gm-open-sheet={entry.id}
                onClick={() => setGmOpenSheetCharacterId(entry.id)}
              >
                <span>{t('sagaSession.live.sheetButton', { name: entry.name })}</span>
              </Button>
            ))}
          </div>
        ) : null}
        <div className="flex gap-2.5 overflow-x-auto pb-1">
          {webcamParticipants.map((participant) => (
            <PlaytableParticipantTile
              key={participant.id}
              participant={participant}
              mode="player"
              compact
              selected={selectedEntityId === participant.id}
              onSelect={() => {
                setSelectedEntityId(participant.id);
                setFocusEntityLabel(participant.characterName);
              }}
            />
          ))}
        </div>
      </section>

      {combat.encounter?.status === 'active' ? (
        <InitiativeBar
          encounter={combat.encounter}
          role="gm"
          rulesetKey={activeRulesetKey}
          selectedParticipantId={selectedEntityId}
          isBusy={combat.isBusy || combat.isLoading}
          errorDetail={combat.error}
          onSelectParticipant={(participant) => {
            setSelectedEntityId(participant.id);
            setFocusEntityLabel(participant.name);
          }}
          onNextTurn={async () => combat.runCombat({ action: 'nextTurn' })}
        />
      ) : null}

      <div
        className={
          board.effectiveStageOverride === 'board-2d'
            ? 'grid shrink-0 grid-cols-1 gap-3 xl:grid-cols-12'
            : 'grid min-h-0 flex-1 grid-cols-1 gap-3 xl:grid-cols-12'
        }
      >
        <div
          className={
            board.effectiveStageOverride === 'board-2d'
              ? 'flex shrink-0 min-w-0 flex-col xl:col-span-7'
              : 'flex min-h-0 min-w-0 flex-col xl:col-span-7'
          }
        >
          <PlaytableStageSlot
            className={board.effectiveStageOverride === 'board-2d' ? 'shrink-0' : 'min-h-0 flex-1'}
            readModel={program.readModel}
            stageOverride={board.effectiveStageOverride}
            focusLabel={focusEntityLabel}
            boardContent={
              <PlaytableBoard2D
                board={board.gmBoard}
                role="gm"
                actorUserId={user?.id ?? null}
                isBusy={board.boardBusy}
                errorDetail={runtime.commandError}
                onInitBoard={board.handleGmInitBoard}
                onAddToken={board.handleGmAddBoardToken}
                onMoveToken={board.handleGmMoveBoardToken}
                onRemoveToken={board.handleGmRemoveBoardToken}
                onToggleGmOnly={board.handleGmToggleBoardGmOnly}
              />
            }
            programContent={
              <ProgramDisplayShell
                readModel={program.readModel}
                isLoading={program.isLoading}
                error={program.error} solavisStage={program.solavisStage}
              />
            }
            footerSlot={
              <PlaytableGmOverlayControls
                automaticMode={automaticMode}
                onAutomaticModeChange={setAutomaticMode}
                activeOverlay={activeOverlay}
                onOverlayChange={board.handleOverlayChange}
                countdownSeconds={countdownSeconds}
                stageOverride={board.effectiveStageOverride}
                onStageOverrideChange={board.handleStageOverrideChange}
              />
            }
          />
        </div>
        <div className="flex min-h-0 min-w-0 flex-col gap-3 xl:col-span-5">
          <PlaytableGmCarousel
            players={webcamParticipants}
            encounterParticipants={combat.encounter?.participants ?? []}
            currentTurnParticipantId={
              combat.encounter ? (currentEncounterActor(combat.encounter)?.id ?? null) : null
            }
            selectedEntityId={selectedEntityId}
            rulesetKey={activeRulesetKey}
            combatBusy={combat.isBusy || combat.isLoading}
            errorDetail={combat.error}
            onSelectEntity={(id, label) => {
              setSelectedEntityId(id);
              setFocusEntityLabel(label);
            }}
            onQuickDamage={async (participantId, amount, mode) =>
              combat.applyDamage({ participantId, amount, mode })
            }
            onOpenCharacterSheet={(charId) => setGmOpenSheetCharacterId(charId)}
          />
        </div>
      </div>
    </div>
  );

  const openSheetState =
    canUseGmControls && gmOpenSheetCharacterId
      ? resolveGmOpenSheetState(gmSheets, gmOpenSheetCharacterId, sharedGameplay, combat.encounter)
      : null;

  return (
    <div
      className="flex h-full min-h-0 min-w-0 flex-col overflow-x-hidden bg-background text-foreground"
      data-gm-live-screen="v2"
      data-au-surface="gamemaster-live"
      data-playtable-effective-role={membership.decision.effectiveView}
      data-playtable-gm-controls-allowed={canUseGmControls ? 'true' : 'false'}
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-card/80 px-3 py-2 text-xs text-muted-foreground sm:px-4">
        <span className="truncate">
          {t('sagaSession.live.topbarLabel', { sagaId: sagaPublicId, sessionId: sessionPublicId })}
        </span>
        {canUseGmControls ? (
          <div className="flex flex-wrap items-center gap-1.5" data-gm-topbar-dice-actions="v1">
            <Button
              ref={groupCheckTriggerRef}
              type="button"
              size="sm"
              variant={gmDiceDrawer === 'group-check' ? 'default' : 'outline'}
              className="min-h-11 gap-1.5 px-3 text-xs"
              aria-pressed={gmDiceDrawer === 'group-check'}
              data-gm-topbar-group-check="true"
              onClick={() => {
                lastDrawerTriggerRef.current = 'group-check';
                setGmDiceDrawer((prev) => (prev === 'group-check' ? 'none' : 'group-check'));
              }}
            >
              <Flag className="h-4 w-4 shrink-0" weight="regular" aria-hidden="true" />
              <span>{t('sagaSession.live.groupCheckButton')}</span>
            </Button>
            <Button
              ref={secretRollTriggerRef}
              type="button"
              size="sm"
              variant={gmDiceDrawer === 'secret-roll' ? 'default' : 'outline'}
              className="min-h-11 gap-1.5 px-3 text-xs"
              aria-pressed={gmDiceDrawer === 'secret-roll'}
              data-gm-topbar-secret-roll="true"
              onClick={() => {
                lastDrawerTriggerRef.current = 'secret-roll';
                setGmSecretRollMode(true);
                setGmDiceDrawer((prev) => (prev === 'secret-roll' ? 'none' : 'secret-roll'));
              }}
            >
              <Eye className="h-4 w-4 shrink-0" weight="regular" aria-hidden="true" />
              <span>{t('sagaSession.live.secretRollButton')}</span>
            </Button>
          </div>
        ) : null}
      </div>

      {canUseGmControls && gmDiceDrawer !== 'none' ? (
        <div
          className="border-b border-border bg-card px-3 py-2.5 sm:px-4"
          data-gm-topbar-dice-drawer={gmDiceDrawer}
        >
          <div className="mx-auto max-w-2xl">
            {gmDiceDrawer === 'group-check' ? (
              <GmGroupCheckPromptCard
                rulesetKey={activeRulesetKey}
                activePrompt={gmActiveGroupCheck}
                disabled={runtime.isLoading}
                errorDetail={gmDiceError}
                onPromptGroupCheck={async (input) => {
                  const ok = await handleGmPromptGroupCheck(input);
                  if (ok) closeDiceDrawerAndRestoreFocus();
                  return ok;
                }}
                onClearGroupCheck={handleGmClearGroupCheck}
              />
            ) : (
              <DiceConsole
                title={gmSecretRollMode ? t('sagaSession.live.secretGmRollTitle') : t('sagaSession.live.gmDiceConsoleTitle')}
                compact
                disabled={runtime.isLoading}
                errorDetail={gmDiceError}
                allowSecretToggle
                gmOnlyOverride={gmSecretRollMode}
                onGmOnlyChange={setGmSecretRollMode}
                lastCheckRollId={lastGmCheckEntry?.id ?? null}
                lastCheckLabel={lastGmCheckEntry?.skillLabel ?? lastGmCheckEntry?.skill ?? null}
                onRollFormula={handleGmRollFormula}
              />
            )}
            <div className="mt-2 flex items-center justify-between gap-2">
              <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
                <DiceSix className="h-4 w-4 shrink-0 text-primary" weight="regular" aria-hidden="true" />
                {gmDiceDrawer === 'group-check'
                  ? t('sagaSession.live.groupCheckHint')
                  : gmSecretRollMode
                    ? t('sagaSession.live.secretRollHint')
                    : t('sagaSession.live.publicRollHint')}
              </span>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="min-h-11 px-3 text-xs"
                onClick={closeDiceDrawerAndRestoreFocus}
              >
                {t('common.actions.close')}
              </Button>
            </div>
          </div>
        </div>
      ) : null}

      {membership.isLoading ? (
        <div
          className="flex min-h-0 flex-1 items-center justify-center p-6 text-sm text-muted-foreground"
          data-playtable-membership-loading="true"
          role="status"
        >
          {t('sagaSession.live.checkingMembership')}
        </div>
      ) : !canUseGmControls ? (
        <div className="flex min-h-0 flex-1 flex-col">
          {membership.error ? (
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
          ) : (
            <PlaytableRoleBanner
              message={
                membership.decision.roleMismatchBanner ??
                t('sagaSession.live.noGmAccessBanner')
              }
            />
          )}
          <div className="flex min-h-0 flex-1 flex-col gap-3 p-3 sm:p-4">
            <PlaytableStageSlot
              className="min-h-0 flex-1"
              readModel={program.readModel}
              programContent={
                <ProgramDisplayShell
                  readModel={program.readModel}
                  isLoading={program.isLoading}
                  error={program.error} solavisStage={program.solavisStage}
                />
              }
            />
            <div className="flex justify-end">
              <Button type="button" variant="outline" className="min-h-11" onClick={onNavigateHome}>
                {t('workspace.saga.back')}
              </Button>
            </div>
          </div>
        </div>
      ) : (
        <AdaptiveLiveStage
          className="min-h-0 flex-1"
          leftRail={phone ? undefined : leftNav}
          stage={gmCenterStage}
          rightRail={phone ? undefined : rightRail}
          bottomRail={
            phone ? (
              <GamemasterLiveMobileRail
                mobileSection={mobileSection}
                onSelectSection={setMobileSection}
                rightRail={rightRail}
                leftNav={leftNav}
                actionRail={actionRail}
              />
            ) : (
              actionRail
            )
          }
        />
      )}

      {openSheetState ? (
        <FullCharacterSheetOverlay
          open
          onOpenChange={(nextOpen) => {
            if (!nextOpen) setGmOpenSheetCharacterId(null);
          }}
          role="gm"
          characterId={openSheetState.entry.id}
          publicId={openSheetState.entry.publicId}
          name={openSheetState.entry.name}
          level={openSheetState.entry.level}
          sheet={openSheetState.entry.sheet}
          resources={openSheetState.resources}
          encounterHp={
            openSheetState.encounterPc && !openSheetState.encounterPc.hpRedacted
              ? {
                  hpCurrent: openSheetState.encounterPc.hpCurrent,
                  hpMax: openSheetState.encounterPc.hpMax,
                }
              : null
          }
          gmNotes={openSheetState.liveNote}
          sceneVisible={sharedGameplay?.sceneVisible !== false}
          encounterNpcs={openSheetState.encounterNpcs}
          errorDetail={gmDiceError ?? combat.error}
          onRollFormula={handleGmRollFormula}
          onSheetAction={async (action, extra) => {
            const next = await runtime.applyCommand({
              kind: 'gameplay',
              payload: { ...extra, sheetAction: action },
              idempotencyKey: makeGmRollKey(`gm-sheet:${action}`),
            });
            return next !== null;
          }}
          onDamage={
            openSheetState.encounterPc
              ? async (amount, mode) =>
                  combat.applyDamage({
                    participantId: openSheetState.encounterPc!.id,
                    amount,
                    mode,
                  })
              : undefined
          }
          onToggleNpcHidden={async (participantId, hidden) => {
            const next = await runtime.applyCommand({
              kind: 'combat',
              payload: { action: 'setHidden', participantId, hidden },
              idempotencyKey: makeGmRollKey('gm-npc-hidden'),
            });
            return next !== null;
          }}
        />
      ) : null}
    </div>
  );
}
