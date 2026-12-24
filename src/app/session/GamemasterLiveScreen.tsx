/**
 * GamemasterLiveScreen — Playtable Shell GM Regie-Pult (MP-U01 / #1360, #369).
 * Location: src/app/session/GamemasterLiveScreen.tsx
 *
 * Reuses SharedScene/Program/Knowledge/Combat/MediaPlane GM controls.
 * Route grants no rights: GM Regie-Docks render only when Session membership confirms Gamemaster role.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { DiceSix, Eye, Flag } from '@phosphor-icons/react';
import { AdaptiveLiveStage, useAdaptiveBand } from '../../shared/ui/adaptive';
import { Button } from '../../shared/ui/button';
import { Input } from '../../shared/ui/input';
import { Label } from '../../shared/ui/label';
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
import type {
  GmOverlayOption,
  PlaytableParticipantTileModel,
  StageSlotOverride,
} from '../../domains/session/contracts/playtable-shell';
import type { RulesetKey } from '../../domains/rules/kernel';
import type { NpcCreatureInstance } from '../../domains/npc-creature';
import { currentEncounterActor } from '../../domains/session/contracts/combat-encounter';
import {
  readActiveGroupCheck,
  readRollFeed,
} from '../../domains/session/contracts/shared-rolls';
import { readBoard2DState } from '../../domains/session/contracts/board-2d';
import { listNpcCreatureInstances } from '../../infrastructure/npc-creature/npc-creature-service';
import {
  listSessionCharacterSheets,
  type SessionCharacterSheetEntry,
} from '../../infrastructure/session/session-character-sheets';
import {
  DiceConsole,
  FullCharacterSheetOverlay,
  GmGroupCheckPromptCard,
  GmQuickImproToolbox,
  InitiativeBar,
  PlaytableBoard2D,
  PlaytableGmCarousel,
  PlaytableGmOverlayControls,
  PlaytableGmRecordingCard,
  PlaytableGmWorldFactsCard,
  PlaytableParticipantTile,
  PlaytableRoleBanner,
  PlaytableStageSlot,
  RollFeed,
  usePlaytableMembership,
  type BoardAddTokenInput,
  type DiceConsoleRollInput,
  type GmGroupCheckPromptInput,
} from './playtable';

type GamemasterLiveScreenProps = {
  sagaPublicId: string;
  sessionPublicId: string;
  onNavigateHome: () => void;
};

type NavTab = 'scenes' | 'npcs' | 'knowledge' | 'items' | 'world' | 'impro';
const NAV_TABS: readonly NavTab[] = ['scenes', 'npcs', 'knowledge', 'items', 'world', 'impro'] as const;
function isNavTab(value: string): value is NavTab {
  return (NAV_TABS as readonly string[]).includes(value);
}
type ViewAsMode = 'gm' | 'player';

const DEFAULT_OVERLAY_COUNTDOWN_SECONDS = 10;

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
  const [stageOverride, setStageOverride] = useState<StageSlotOverride>('auto');
  const [selectedEntityId, setSelectedEntityId] = useState<string | null>(null);
  const [focusEntityLabel, setFocusEntityLabel] = useState<string | null>(null);
  const [worldFactsSearch, setWorldFactsSearch] = useState<string>('');
  const [gmDiceDrawer, setGmDiceDrawer] = useState<'none' | 'group-check' | 'secret-roll'>('none');
  const [gmSecretRollMode, setGmSecretRollMode] = useState<boolean>(true);
  const [gmNpcInstances, setGmNpcInstances] = useState<NpcCreatureInstance[]>([]);
  const [gmSheets, setGmSheets] = useState<readonly SessionCharacterSheetEntry[]>([]);
  const [gmOpenSheetCharacterId, setGmOpenSheetCharacterId] = useState<string | null>(null);
  const [boardBusy, setBoardBusy] = useState<boolean>(false);
  const boardInFlightRef = useRef(false);
  const [mobileSection, setMobileSection] = useState<'dice' | 'nav' | 'actions'>('dice');
  const groupCheckTriggerRef = useRef<HTMLButtonElement | null>(null);
  const secretRollTriggerRef = useRef<HTMLButtonElement | null>(null);
  const lastDrawerTriggerRef = useRef<'group-check' | 'secret-roll' | null>(null);

  const { user } = useAuth();
  const membership = usePlaytableMembership({
    sagaPublicId,
    sessionPublicId,
    requestedView: 'gamemaster',
  });
  const mediaPlane = useSessionMediaPlane({ preferMemory: true });

  const { projects } = useProjectSummaries({ enabled: true });
  const gmProjects = projects.filter(
    (project) => user !== null && project.gmUserId === user.id,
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
  const combat = useCombatEncounter({
    sagaPublicId,
    sessionPublicId,
    enabled: canUseGmControls,
  });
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

  // Countdown tick for GM Einblendungsoptionen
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
    return () => {
      controller.abort();
    };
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

  const gmBoard = useMemo(
    () =>
      readBoard2DState(runtime.state?.gameplay.shared ?? program.shared, {
        allowGmOnly: canUseGmControls,
      }),
    [runtime.state?.gameplay.shared, program.shared, canUseGmControls],
  );
  const effectiveStageOverride: StageSlotOverride =
    stageOverride === 'auto' && gmBoard?.enabled ? 'board-2d' : stageOverride;

  const runBoardCommand = async (payload: Record<string, unknown>, prefix: string): Promise<boolean> => {
    if (!canUseGmControls || !runtimeSessionId || boardInFlightRef.current) return false;
    boardInFlightRef.current = true;
    setBoardBusy(true);
    try {
      const next = await runtime.applyCommand({
        kind: 'scene',
        payload,
        idempotencyKey: `gm-board:${prefix}:${crypto.randomUUID()}`,
      });
      return next !== null;
    } finally {
      boardInFlightRef.current = false;
      setBoardBusy(false);
    }
  };

  const handleGmInitBoard = async (): Promise<boolean> => {
    const seenIds = new Set<string>();
    const rawList =
      gmSheets.length > 0
        ? gmSheets.map((s, idx) => ({
            id: `pc-${s.id}`,
            label: s.name || `SC ${idx + 1}`,
            kind: 'pc' as const,
            characterId: s.id,
          }))
        : combat.roster
            .filter((r) => typeof r.characterId === 'string' && r.characterId.trim())
            .map((r, idx) => ({
              id: `pc-${r.characterId}`,
              label: `SC ${idx + 1}`,
              kind: 'pc' as const,
              characterId: r.characterId,
            }));
    const initialTokens = rawList
      .filter((t) => {
        if (seenIds.has(t.id)) return false;
        seenIds.add(t.id);
        return true;
      })
      .map((t, idx) => ({
        ...t,
        x: idx % 8,
        y: Math.min(5, 4 + Math.floor(idx / 8)),
        gmOnly: false,
        visibility: 'public' as const,
      }));
    return runBoardCommand(
      {
        boardAction: 'initBoard',
        enabled: true,
        cols: 8,
        rows: 6,
        gridLabel: 'Taktisches 2D-Brett',
        ...(initialTokens.length > 0 ? { tokens: initialTokens } : {}),
      },
      'init',
    );
  };

  const handleGmAddBoardToken = (input: BoardAddTokenInput): Promise<boolean> =>
    runBoardCommand(
      {
        boardAction: 'addToken',
        label: input.label,
        kind: input.kind,
        x: input.x,
        y: input.y,
        gmOnly: input.gmOnly,
        ...(input.characterId ? { characterId: input.characterId } : {}),
      },
      'add',
    );

  const handleGmMoveBoardToken = (tokenId: string, x: number, y: number): Promise<boolean> =>
    runBoardCommand({ boardAction: 'moveToken', tokenId, x, y }, 'move');

  const handleGmRemoveBoardToken = (tokenId: string): Promise<boolean> =>
    runBoardCommand({ boardAction: 'removeToken', tokenId }, 'remove');

  const handleGmToggleBoardGmOnly = (tokenId: string, gmOnly: boolean): Promise<boolean> =>
    runBoardCommand({ boardAction: 'toggleGmOnly', tokenId, gmOnly }, 'toggle');

  const handleStageOverrideChange = (nextOverride: StageSlotOverride) => {
    setStageOverride(nextOverride);
    if (!canUseGmControls || !runtimeSessionId) return;
    if (nextOverride === 'board-2d') {
      if (!gmBoard) {
        void handleGmInitBoard();
      } else if (!gmBoard.enabled) {
        void runBoardCommand({ boardAction: 'setBoardMode', enabled: true }, 'mode-on');
      }
    } else if (nextOverride === 'auto' || nextOverride === 'scene-image') {
      if (gmBoard?.enabled) {
        void runBoardCommand({ boardAction: 'setBoardMode', enabled: false }, 'mode-off');
      }
    }
  };

  const handleOverlayChange = (option: GmOverlayOption) => {
    setActiveOverlay(option);
    setCountdownSeconds(DEFAULT_OVERLAY_COUNTDOWN_SECONDS);
    if (option === 'map') {
      handleStageOverrideChange('board-2d');
    } else if (option === 'live') {
      handleStageOverrideChange('auto');
    }
  };

  const webcamParticipants = useMemo<readonly PlaytableParticipantTileModel[]>(() => {
    const presenceParticipants = mediaPlane.presence?.participants ?? [];
    if (combat.roster.length === 0) {
      return [
        {
          id: 'gm-seat-1',
          displayName: 'Spieler 1',
          characterName: 'Wartet auf Beitritt',
          roleLabel: 'Spieler',
          avatarUrl: null,
          characterPortraitUrl: null,
          isOnline: false,
          isSelf: false,
          isSpeaking: false,
          micActive: false,
          cameraActive: false,
          isPlaceholder: true,
        },
        {
          id: 'gm-seat-2',
          displayName: 'Spieler 2',
          characterName: 'Freier Sitz',
          roleLabel: 'Spieler',
          avatarUrl: null,
          characterPortraitUrl: null,
          isOnline: false,
          isSelf: false,
          isSpeaking: false,
          micActive: false,
          cameraActive: false,
          isPlaceholder: true,
        },
      ];
    }
    return combat.roster.map((entry, idx) => {
      const mediaMatch = presenceParticipants.find((p) => p.identity === entry.userId);
      const published = mediaMatch?.published ?? [];
      return {
        id: entry.userId,
        displayName: `Spieler ${idx + 1}`,
        characterName: entry.characterId
          ? `PC ${entry.characterId.slice(0, 6)}`
          : `Sitz ${idx + 1}`,
        roleLabel: 'Spieler',
        avatarUrl: null,
        characterPortraitUrl: null,
        isOnline: entry.isOnline,
        isSelf: false,
        isSpeaking: false,
        micActive: published.includes('microphone'),
        cameraActive: published.includes('camera'),
        isPlaceholder: false,
      };
    });
  }, [combat.roster, mediaPlane.presence]);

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

  useEffect(() => {
    if (gmDiceDrawer === 'none') return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      const last = lastDrawerTriggerRef.current;
      setGmDiceDrawer('none');
      requestAnimationFrame(() => {
        if (last === 'group-check') groupCheckTriggerRef.current?.focus();
        else if (last === 'secret-roll') secretRollTriggerRef.current?.focus();
      });
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [gmDiceDrawer]);

  const closeDiceDrawerAndRestoreFocus = () => {
    const last = lastDrawerTriggerRef.current;
    setGmDiceDrawer('none');
    requestAnimationFrame(() => {
      if (last === 'group-check') groupCheckTriggerRef.current?.focus();
      else if (last === 'secret-roll') secretRollTriggerRef.current?.focus();
    });
  };

  const lastGmCheckEntry = useMemo(
    () => [...gmRollFeed].reverse().find((entry) => entry.kind === 'check' && !entry.isSecret) ?? null,
    [gmRollFeed],
  );

  const makeGmRollKey = (prefix: string): string => {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      return `${prefix}:${crypto.randomUUID()}`;
    }
    return `${prefix}:${Date.now()}:${performance.now()}`;
  };

  const handleGmRollFormula = async (input: DiceConsoleRollInput): Promise<boolean> => {
    if (!canUseGmControls) return false;
    const payload: Record<string, unknown> = {
      intent: 'dice-formula',
      formula: input.formula.trim(),
      mode: input.mode,
    };
    if (input.gmOnly) payload.gmOnly = true;
    if (input.label) payload.label = input.label;
    if (input.followUpToRollId) payload.followUpToRollId = input.followUpToRollId;
    const next = await runtime.applyCommand({
      kind: 'roll',
      payload,
      idempotencyKey: makeGmRollKey('gm-dice'),
    });
    return next !== null;
  };

  const handleGmPromptGroupCheck = async (input: GmGroupCheckPromptInput): Promise<boolean> => {
    if (!canUseGmControls) return false;
    const next = await runtime.applyCommand({
      kind: 'roll',
      payload: {
        action: 'promptGroupCheck',
        skill: input.skill,
        target: input.target,
        mode: input.mode,
        note: input.note,
      },
      idempotencyKey: makeGmRollKey('gm-group-check'),
    });
    return next !== null;
  };

  const handleGmClearGroupCheck = async (): Promise<boolean> => {
    if (!canUseGmControls) return false;
    const next = await runtime.applyCommand({
      kind: 'roll',
      payload: { action: 'clearGroupCheck' },
      idempotencyKey: makeGmRollKey('gm-group-check-clear'),
    });
    return next !== null;
  };

  const gmDiceError = runtime.commandError ?? runtime.error;

  const leftNav = (
    <div className="flex h-full min-h-0 flex-col p-2" data-gm-live-navigator="v1">
      <p className="px-1 pb-2 text-xs font-medium text-muted-foreground">Abenteuer</p>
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
              ['scenes', 'Szenen'],
              ['npcs', 'NPCs'],
              ['knowledge', 'Wissen'],
              ['items', 'Items'],
              ['world', 'World'],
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
          <ProgramGmControls
            isSwitching={program.isSwitching}
            onSwitch={program.switchProgram}
          />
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
          Item-Steuerung über GM-Aktionen und Inventar-Verwaltung.
          <div data-gm-generic-action-slot="items" className="mt-2 min-h-11 rounded-md border border-dashed border-border p-2 text-xs">
            Keine Schnellaktion ausgewählt.
          </div>
        </TabsContent>
        <TabsContent value="world" className="mt-2 min-h-0 flex-1 space-y-2 overflow-y-auto p-1">
          <SessionLookSettings
            sagaPublicId={sagaPublicId}
            sessionPublicId={sessionPublicId}
          />
          <AuenweltProvisionPanel />
          <GoldenAdventureDornhainPanel
            sessionId={runtimeSessionId}
            access={gmAccess}
          />
          <AdventureRuntimeControls
            sessionId={runtimeSessionId}
            access={gmAccess}
          />
          <SagaSimulationGmPanel
            sessionId={runtimeSessionId}
            access={gmAccess}
          />
          <SagaPartyLocationGmPanel
            sessionId={runtimeSessionId}
            access={gmAccess}
          />
          {worldProfileId ? (
            <div data-gm-party-map className="space-y-2">
              <p className="text-xs text-muted-foreground">Gruppe auf der Karte verschieben</p>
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
            sagaPublicId={sagaPublicId}
            worldProfileId={worldProfileId}
            onRevealToParty={knowledge.reveal}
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
      {/* Right-top: GM Dice & Live Feed (MP-U02 / #1361) */}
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
            title="GM-Würfel-Konsole"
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
              label: 'Schaden',
              followUpToRollId: rollId,
            })
          }
        />
      </div>

      {/* Right-mid: Search + Fakten zur Welt + Create Charakter / Create Item */}
      <PlaytableGmWorldFactsCard
        searchQuery={worldFactsSearch}
        onSearchQueryChange={setWorldFactsSearch}
        factsContent={
          <div className="space-y-2">
            {worldFactsSearch.trim() ? (
              <p className="text-[11px] text-muted-foreground">
                Filter aktiv: „{worldFactsSearch.trim()}“
              </p>
            ) : null}
            <KnowledgeFeed
              projection={filteredWorldFactsProjection}
              emptyLabel={
                worldFactsSearch.trim()
                  ? 'Keine Weltfakten passen zur Suche.'
                  : 'Noch keine Weltfakten freigegeben.'
              }
            />
          </div>
        }
      />

      {/* View-as-Player toggle */}
      <div className="space-y-2 rounded-xl border border-border bg-card p-3" data-gm-view-as-player="v1">
        <Label className="text-xs font-semibold">Ansicht</Label>
        <div className="flex gap-2" role="group" aria-label="Vorschau-Rolle">
          <Button
            type="button"
            size="sm"
            className="min-h-11 flex-1"
            variant={viewAs === 'gm' ? 'default' : 'outline'}
            aria-pressed={viewAs === 'gm'}
            onClick={() => setViewAs('gm')}
          >
            GM
          </Button>
          <Button
            type="button"
            size="sm"
            className="min-h-11 flex-1"
            variant={viewAs === 'player' ? 'default' : 'outline'}
            aria-pressed={viewAs === 'player'}
            onClick={() => setViewAs('player')}
          >
            View-as-Player
          </Button>
        </div>
        {viewAs === 'player' ? (
          <div className="space-y-1">
            <Label htmlFor="view-as-character" className="text-xs">
              Character ID (Read Projection)
            </Label>
            <Input
              id="view-as-character"
              className="min-h-11 w-full min-w-0 text-xs"
              value={viewAsCharacterId}
              onChange={(e) => setViewAsCharacterId(e.target.value.trim())}
              placeholder="Charakter-ID"
              data-gm-view-as-character
            />
            <p className="text-[10px] text-muted-foreground">
              Ändert keine Membership — nur Knowledge-Projektion.
            </p>
          </div>
        ) : null}
      </div>

      {/* Right-bottom: Recordingübersicht (● REC + 4 Mic-VU-Meter) */}
      <PlaytableGmRecordingCard
        participants={recordingParticipants}
        mediaHealth={mediaPlane.status.health}
      />

      {runtimeSessionId ? (
        <SessionInviteShareButton sessionId={runtimeSessionId} />
      ) : null}

      <Button type="button" variant="outline" className="min-h-11" onClick={onNavigateHome}>
        Zurück
      </Button>
    </div>
  );

  const actionRail = (
    <div
      className="max-h-[40vh] overflow-y-auto border-t border-border p-2 md:max-h-[38vh]"
      data-gm-live-action-rail="v1"
    >
      <p className="mb-2 px-1 text-xs font-medium text-muted-foreground">
        Actions & Encounter-Steuerung
      </p>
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
    </div>
  );

  const gmCenterStage = (
    <div className="flex h-full min-h-0 min-w-0 flex-col gap-3 overflow-y-auto p-3">
      {/* Top: Horizontal strip of all player webcams (always with character avatar inset) */}
      <section
        aria-label="Spieler-Webcams"
        data-gm-webcam-strip="v1"
        className="space-y-2 rounded-xl border border-border bg-card p-2.5"
      >
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            Spieler-Webcams (mit Charakter-Avatar-Inset)
          </span>
          <SessionAvatarStrip
            characters={combat.roster
              .filter((r) => Boolean(r.characterId))
              .slice(0, 8)
              .map((r) => ({
                characterId: r.characterId ?? r.userId,
                displayName: r.characterId
                  ? `PC ${r.characterId.slice(0, 8)}`
                  : `User ${r.userId.slice(0, 8)}`,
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
                <span>Bogen: {entry.name}</span>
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

      {/* Active Encounter Initiative Bar (MP-U03 / #1362) */}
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

      {/* Bottom-left & Center split: Large "Live Bild vom Geschehen" + Spieler/Encounter Carousel */}
      <div
        className={
          effectiveStageOverride === 'board-2d'
            ? 'grid shrink-0 grid-cols-1 gap-3 xl:grid-cols-12'
            : 'grid min-h-0 flex-1 grid-cols-1 gap-3 xl:grid-cols-12'
        }
      >
        <div
          className={
            effectiveStageOverride === 'board-2d'
              ? 'flex shrink-0 min-w-0 flex-col xl:col-span-7'
              : 'flex min-h-0 min-w-0 flex-col xl:col-span-7'
          }
        >
          <PlaytableStageSlot
            className={effectiveStageOverride === 'board-2d' ? 'shrink-0' : 'min-h-0 flex-1'}
            readModel={program.readModel}
            stageOverride={effectiveStageOverride}
            focusLabel={focusEntityLabel}
            boardContent={
              <PlaytableBoard2D
                board={gmBoard}
                role="gm"
                actorUserId={user?.id ?? null}
                isBusy={boardBusy}
                errorDetail={runtime.commandError}
                onInitBoard={handleGmInitBoard}
                onAddToken={handleGmAddBoardToken}
                onMoveToken={handleGmMoveBoardToken}
                onRemoveToken={handleGmRemoveBoardToken}
                onToggleGmOnly={handleGmToggleBoardGmOnly}
              />
            }
            programContent={
              <ProgramDisplayShell
                readModel={program.readModel}
                isLoading={program.isLoading}
                error={program.error}
              />
            }
            footerSlot={
              <PlaytableGmOverlayControls
                automaticMode={automaticMode}
                onAutomaticModeChange={setAutomaticMode}
                activeOverlay={activeOverlay}
                onOverlayChange={handleOverlayChange}
                countdownSeconds={countdownSeconds}
                stageOverride={effectiveStageOverride}
                onStageOverrideChange={handleStageOverrideChange}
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
          Live Gamemaster · Regie-Pult · {sagaPublicId} / {sessionPublicId} — URL gewährt keine Rechte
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
              <span>Probe an Gruppe</span>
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
              <span>Verdeckter Wurf</span>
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
                title={gmSecretRollMode ? 'Verdeckter GM-Wurf' : 'GM-Würfel-Konsole'}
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
                  ? 'Der SG bleibt ausschließlich für die Spielleitung sichtbar.'
                  : gmSecretRollMode
                    ? 'Spieler sehen nur den Hinweis „Verdeckter Wurf der Spielleitung“.'
                    : 'Öffentlicher Wurf — für alle sichtbar.'}
              </span>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="min-h-11 px-3 text-xs"
                onClick={closeDiceDrawerAndRestoreFocus}
              >
                Schließen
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
          Session-Mitgliedschaft wird geprüft…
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
                Erneut versuchen
              </Button>
            </div>
          ) : (
            <PlaytableRoleBanner
              message={
                membership.decision.roleMismatchBanner ??
                'Kein GM-Zugriff: Deine Session-Mitgliedschaft erlaubt keine GM-Regie-Steuerung.'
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
                  error={program.error}
                />
              }
            />
            <div className="flex justify-end">
              <Button type="button" variant="outline" className="min-h-11" onClick={onNavigateHome}>
                Zurück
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
              <div className="max-h-[55vh] overflow-y-auto" data-gm-mobile-bottom-rail="v1">
                <div
                  className="sticky top-0 z-10 flex flex-wrap gap-1 border-b border-border bg-card p-2"
                  role="group"
                  aria-label="Mobile GM-Bereiche"
                >
                  {(
                    [
                      ['dice', 'Würfel & Feed'],
                      ['nav', 'Abenteuer'],
                      ['actions', 'Aktionen'],
                    ] as const
                  ).map(([key, label]) => (
                    <Button
                      key={key}
                      type="button"
                      size="sm"
                      variant={mobileSection === key ? 'default' : 'outline'}
                      className="min-h-11 flex-1 basis-[5.5rem] text-xs"
                      aria-pressed={mobileSection === key}
                      onClick={() => setMobileSection(key)}
                    >
                      {label}
                    </Button>
                  ))}
                </div>
                {mobileSection === 'dice'
                  ? rightRail
                  : mobileSection === 'nav'
                    ? leftNav
                    : actionRail}
              </div>
            ) : (
              actionRail
            )
          }
        />
      )}

      {canUseGmControls && gmOpenSheetCharacterId ? (() => {
        const entry = gmSheets.find((s) => s.id === gmOpenSheetCharacterId) ?? null;
        if (!entry) return null;
        const notesMap =
          sharedGameplay?.gmNotesByCharacter && typeof sharedGameplay.gmNotesByCharacter === 'object' && !Array.isArray(sharedGameplay.gmNotesByCharacter)
            ? (sharedGameplay.gmNotesByCharacter as Record<string, unknown>)
            : {};
        const liveNote =
          Object.hasOwn(notesMap, entry.id) && typeof notesMap[entry.id] === 'string'
            ? (notesMap[entry.id] as string)
            : (entry.gmNotes ?? '');
        const resMap =
          sharedGameplay?.resourcesByCharacter && typeof sharedGameplay.resourcesByCharacter === 'object' && !Array.isArray(sharedGameplay.resourcesByCharacter)
            ? (sharedGameplay.resourcesByCharacter as Record<string, unknown>)
            : {};
        const driveMap =
          sharedGameplay?.driveByCharacter && typeof sharedGameplay.driveByCharacter === 'object' && !Array.isArray(sharedGameplay.driveByCharacter)
            ? (sharedGameplay.driveByCharacter as Record<string, unknown>)
            : {};
        const liveResRaw = Object.hasOwn(resMap, entry.id) ? resMap[entry.id] : null;
        const liveRes =
          liveResRaw && typeof liveResRaw === 'object' && !Array.isArray(liveResRaw)
            ? (liveResRaw as Record<string, unknown>)
            : {};
        const liveDrive = Object.hasOwn(driveMap, entry.id) ? driveMap[entry.id] : liveRes.drive;
        const encounterPc =
          combat.encounter?.status === 'active'
            ? (combat.encounter.participants.find((p) => p.kind === 'pc' && p.refId === entry.id) ?? null)
            : null;
        const encounterNpcs =
          combat.encounter?.status === 'active'
            ? combat.encounter.participants.filter((p) => p.kind === 'npc')
            : [];
        return (
          <FullCharacterSheetOverlay
            open
            onOpenChange={(nextOpen) => {
              if (!nextOpen) setGmOpenSheetCharacterId(null);
            }}
            role="gm"
            characterId={entry.id}
            publicId={entry.publicId}
            name={entry.name}
            level={entry.level}
            sheet={entry.sheet}
            resources={{
              tempHp: typeof liveRes.tempHp === 'number' ? liveRes.tempHp : entry.resources.tempHp,
              drive: typeof liveDrive === 'number' ? liveDrive : entry.resources.drive,
              driveMax: typeof liveRes.driveMax === 'number' ? liveRes.driveMax : entry.resources.driveMax,
              lastRest: typeof liveRes.lastRest === 'string' ? liveRes.lastRest : entry.resources.lastRest,
            }}
            encounterHp={
              encounterPc && !encounterPc.hpRedacted
                ? { hpCurrent: encounterPc.hpCurrent, hpMax: encounterPc.hpMax }
                : null
            }
            gmNotes={liveNote}
            sceneVisible={sharedGameplay?.sceneVisible !== false}
            encounterNpcs={encounterNpcs}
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
              encounterPc
                ? async (amount, mode) =>
                    combat.applyDamage({ participantId: encounterPc.id, amount, mode })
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
        );
      })() : null}
    </div>
  );
}
