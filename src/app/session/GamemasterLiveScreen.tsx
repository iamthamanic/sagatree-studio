/**
 * GamemasterLiveScreen — Playtable Shell GM Regie-Pult (MP-U01 / #1360, #369).
 * Location: src/app/session/GamemasterLiveScreen.tsx
 *
 * Reuses SharedScene/Program/Knowledge/Combat/MediaPlane GM controls.
 * Route grants no rights: GM Regie-Docks render only when Session membership confirms Gamemaster role.
 */
import { useEffect, useMemo, useState } from 'react';
import { AdaptiveLiveStage, useAdaptiveBand } from '../../shared/ui/adaptive';
import { Button } from '../../shared/ui/button';
import { Input } from '../../shared/ui/input';
import { Label } from '../../shared/ui/label';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '../../shared/ui/tabs';
import { useAuth } from '../../lib/auth-context';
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
import {
  PlaytableGmCarousel,
  PlaytableGmOverlayControls,
  PlaytableGmRecordingCard,
  PlaytableGmWorldFactsCard,
  PlaytableParticipantTile,
  PlaytableRoleBanner,
  PlaytableStageSlot,
  usePlaytableMembership,
} from './playtable';

type GamemasterLiveScreenProps = {
  sagaPublicId: string;
  sessionPublicId: string;
  onNavigateHome: () => void;
};

type NavTab = 'scenes' | 'npcs' | 'knowledge' | 'items' | 'world';
const NAV_TABS: readonly NavTab[] = ['scenes', 'npcs', 'knowledge', 'items', 'world'] as const;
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
  const combat = useCombatEncounter({ sagaPublicId, sessionPublicId });
  const canUseGmControls = !membership.isLoading && membership.decision.canUseGmControls;
  const runtimeSessionId = membership.sessionId;
  const runtime = useSessionRuntime(runtimeSessionId);
  const gmAccess = useMemo(
    () => ({ role: 'gamemaster' as const, capabilities: [] as const, characterId: null }),
    [],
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

  const handleOverlayChange = (option: GmOverlayOption) => {
    setActiveOverlay(option);
    setCountdownSeconds(DEFAULT_OVERLAY_COUNTDOWN_SECONDS);
    if (option === 'map') {
      setStageOverride('board-2d');
    } else if (option === 'live') {
      setStageOverride('auto');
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
            ] as const
          ).map(([id, label]) => (
            <TabsTrigger key={id} value={id} className="min-h-11 justify-start text-xs">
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
              onExecute={async (command) => {
                const next = await runtime.applyCommand({
                  kind: command.kind,
                  payload: command.payload,
                  idempotencyKey: `gm-world:${command.actionId}:${Date.now()}`,
                });
                return next !== null;
              }}
            />
          </div>
        </TabsContent>
      </Tabs>
    </div>
  );

  const rightRail = (
    <div className="flex h-full min-h-0 flex-col gap-3 overflow-y-auto p-3" data-gm-live-session-rail="v1">
      {/* Right-top: Search + Fakten zur Welt + Create Charakter / Create Item */}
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
      className="max-h-[40vh] overflow-y-auto border-t border-border p-2 md:max-h-none"
      data-gm-live-action-rail="v1"
    >
      <p className="mb-2 px-1 text-xs font-medium text-muted-foreground">
        Actions & Encounter-Steuerung
      </p>
      <div data-gm-generic-action-slot="primary" className="mb-3">
        <GmActionPalette
          access={gmAccess}
          isBusy={runtime.isLoading}
          onExecute={async (command) => {
            const next = await runtime.applyCommand({
              kind: command.kind,
              payload: command.payload,
              idempotencyKey: `gm-action:${command.actionId}:${Date.now()}`,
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

      {/* Bottom-left & Center split: Large "Live Bild vom Geschehen" + Spieler/Encounter Carousel */}
      <div className="grid min-h-0 flex-1 grid-cols-1 gap-3 xl:grid-cols-12">
        <div className="flex min-h-0 min-w-0 flex-col xl:col-span-7">
          <PlaytableStageSlot
            className="min-h-0 flex-1"
            readModel={program.readModel}
            stageOverride={stageOverride}
            focusLabel={focusEntityLabel}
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
                stageOverride={stageOverride}
                onStageOverrideChange={setStageOverride}
              />
            }
          />
        </div>
        <div className="flex min-h-0 min-w-0 flex-col gap-3 xl:col-span-5">
          <PlaytableGmCarousel
            players={webcamParticipants}
            encounterParticipants={combat.encounter?.participants ?? []}
            selectedEntityId={selectedEntityId}
            onSelectEntity={(id, label) => {
              setSelectedEntityId(id);
              setFocusEntityLabel(label);
            }}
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
      <div className="border-b border-border bg-card/80 px-3 py-2 text-xs text-muted-foreground sm:px-4">
        Live Gamemaster · Regie-Pult · {sagaPublicId} / {sessionPublicId} — URL gewährt keine Rechte
      </div>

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
              <div className="max-h-[50vh] overflow-y-auto">
                {leftNav}
                {rightRail}
                {actionRail}
              </div>
            ) : (
              actionRail
            )
          }
        />
      )}
    </div>
  );
}
