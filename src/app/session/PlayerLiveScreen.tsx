/**
 * PlayerLiveScreen — Playtable Shell Player View: 2x2 OBS Grid + Character Dock (MP-U01 / #1360, #368).
 * Location: src/app/session/PlayerLiveScreen.tsx
 *
 * Reuses PlayerPanel / Program / Knowledge / MediaPlane contracts. Private controls never enter Program.
 * Effective role is resolved from Session membership — URL alone grants no rights.
 */
import { useEffect, useMemo, useState } from 'react';
import {
  Camera,
  MaskHappy,
  UsersThree,
} from '@phosphor-icons/react';
import { AdaptiveLiveStage, useAdaptiveBand } from '../../shared/ui/adaptive';
import { Badge } from '../../shared/ui/badge';
import { Button } from '../../shared/ui/button';
import type { LiveSessionAccess } from '../../domains/session/contracts/live-session-access';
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
  PlaytableParticipantTile,
  PlaytablePlayerDock,
  PlaytableRoleBanner,
  PlaytableStageSlot,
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
  const band = useAdaptiveBand();
  const phone = band === 'phone';
  const [tab, setTab] = useState<PlaytablePlayerDockTab>('play');
  const [cameraMode, setCameraMode] = useState<PlayerCameraDisplayMode>('player');
  const [mobileSection, setMobileSection] = useState<'table' | 'dock'>('table');
  const [access, setAccess] = useState<LiveSessionAccess | null>(null);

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
  const knowledge = useSessionKnowledge({
    sagaPublicId,
    sessionPublicId,
    access,
  });

  useEffect(() => {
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
        displayName: entry.isSelf ? 'Du' : `Spieler ${idx + 1}`,
        characterName: entry.isSelf
          ? panel.model.characterName || 'Dein Charakter'
          : entry.characterId
            ? `Charakter ${entry.characterId.slice(0, 6)}`
            : `Mitspieler ${idx + 1}`,
        roleLabel: entry.isSelf ? 'Aktiver Spieler' : 'Mitspieler',
        avatarUrl: null,
        characterPortraitUrl: null,
        isOnline: entry.isOnline,
        isSelf: entry.isSelf,
        isSpeaking: false,
        micActive: published.includes('microphone') || entry.isOnline,
        cameraActive: published.includes('camera'),
        isPlaceholder: false,
      };
    });
    return buildObsGridParticipants(mapped);
  }, [panel.model.roster, panel.model.characterName, mediaPlane.presence]);

  const isReadOnly = !membership.isLoading && !membership.decision.canUsePlayerControls;

  const dockElement = (
    <PlaytablePlayerDock
      model={panel.model}
      activeTab={tab}
      onTabChange={setTab}
      readOnly={isReadOnly}
      playPanelSlot={
        <PlayerPanel
          sagaPublicId={sagaPublicId}
          sessionPublicId={sessionPublicId}
          characterPublicId={characterPublicId}
          onNavigateHome={onNavigateHome}
          embedMode="rail"
        />
      }
      knowledgeSlot={
        <div>
          <h2 className="mb-2 text-sm font-semibold text-foreground">Freigegebenes Wissen</h2>
          {knowledge.error ? (
            <p className="text-sm text-destructive" role="alert">
              {knowledge.error}
            </p>
          ) : (
            <KnowledgeFeed
              projection={knowledge.projection}
              emptyLabel="Noch keine freigegebenen Informationen für dich."
            />
          )}
        </div>
      }
      rosterSlot={
        <div>
          <h2 className="mb-2 text-sm font-semibold text-foreground">Am Spieltisch</h2>
          <p className="mb-2 text-xs text-muted-foreground">
            {sagaPublicId} / {sessionPublicId}
            {characterPublicId ? ` · ${characterPublicId}` : ''}
            {' — '}
            URL gewährt keine Rechte
          </p>
          <ul className="space-y-1.5 text-sm" data-player-live-roster="v1">
            {panel.model.roster.length === 0 ? (
              <li className="text-muted-foreground">Noch keine Mitspieler.</li>
            ) : (
              panel.model.roster.map((entry) => (
                <li
                  key={entry.userId}
                  className="flex items-center justify-between gap-2 rounded-md border border-border bg-background px-2.5 py-1.5"
                >
                  <span className="truncate text-xs font-medium text-foreground">
                    {entry.isSelf ? 'Du' : entry.userId.slice(0, 8)}
                    {entry.characterId ? ` · ${entry.characterId.slice(0, 8)}` : ''}
                  </span>
                  <span className="shrink-0 text-[11px] text-muted-foreground">
                    {entry.isOnline ? 'online' : 'offline'}
                  </span>
                </li>
              ))
            )}
          </ul>
          <Button type="button" variant="outline" className="mt-4 min-h-11 w-full" onClick={onNavigateHome}>
            Zurück
          </Button>
        </div>
      }
    />
  );

  const stageElement = (
    <div className="flex h-full min-h-0 min-w-0 flex-col gap-2.5 overflow-y-auto p-2.5 sm:p-3">
      {/* Top OBS mode bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-card px-3 py-2">
        <div className="flex items-center gap-2">
          <UsersThree className="h-4 w-4 text-primary" weight="duotone" aria-hidden="true" />
          <span className="text-xs font-semibold text-foreground">Spieltisch · 2×2 OBS-Ansicht</span>
          <Badge variant="outline" className="hidden text-[10px] sm:inline-flex">
            Media: {mediaPlane.status.health}
          </Badge>
        </div>

        {/* Spielermodus vs. Charaktermodus */}
        <div
          className="flex items-center gap-1"
          data-player-mode-toggle="v1"
          role="group"
          aria-label="Ansichtsmodus der Teilnehmerkacheln"
        >
          <Button
            type="button"
            size="sm"
            variant={cameraMode === 'player' ? 'default' : 'outline'}
            className="min-h-11 gap-1.5 px-2.5 text-xs"
            data-player-mode="player"
            onClick={() => setCameraMode('player')}
          >
            <Camera className="h-4 w-4" weight={cameraMode === 'player' ? 'fill' : 'regular'} aria-hidden="true" />
            <span>Spielermodus</span>
          </Button>
          <Button
            type="button"
            size="sm"
            variant={cameraMode === 'character' ? 'default' : 'outline'}
            className="min-h-11 gap-1.5 px-2.5 text-xs"
            data-player-mode="character"
            onClick={() => setCameraMode('character')}
          >
            <MaskHappy className="h-4 w-4" weight={cameraMode === 'character' ? 'fill' : 'regular'} aria-hidden="true" />
            <span>Charaktermodus</span>
          </Button>
        </div>
      </div>

      {/* 2x2 OBS Grid: 3 participant tiles + 1 "Live Bild vom Geschehen" stage tile */}
      <div
        className="grid min-h-0 flex-1 grid-cols-1 gap-2.5 sm:grid-cols-2"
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
          compact
          programContent={
            <ProgramDisplayShell
              readModel={program.readModel}
              isLoading={program.isLoading}
              error={program.error}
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
          Live Spieler · Spieltisch-Shell
          {characterPublicId ? ` · ${characterPublicId}` : ''}
        </span>
        {phone ? (
          <div className="flex items-center gap-1" data-player-mobile-switcher="v1">
            <Button
              type="button"
              size="sm"
              variant={mobileSection === 'table' ? 'default' : 'outline'}
              className="min-h-11 px-2.5 text-xs"
              onClick={() => setMobileSection('table')}
            >
              Spieltisch
            </Button>
            <Button
              type="button"
              size="sm"
              variant={mobileSection === 'dock' ? 'default' : 'outline'}
              className="min-h-11 px-2.5 text-xs"
              onClick={() => setMobileSection('dock')}
            >
              Charakter & Docks
            </Button>
          </div>
        ) : null}
      </div>

      {!membership.isLoading && membership.decision.roleMismatchBanner ? (
        <PlaytableRoleBanner message={membership.decision.roleMismatchBanner} />
      ) : null}

      <AdaptiveLiveStage
        className="min-h-0 flex-1"
        stage={phone && mobileSection === 'dock' ? dockElement : stageElement}
        rightRail={
          phone ? undefined : (
            <div className="flex h-full min-h-0 flex-col" data-player-live-rail="desktop">
              {dockElement}
            </div>
          )
        }
        bottomRail={
          phone ? (
            <div className="max-h-[45vh] overflow-hidden" data-player-live-rail="mobile">
              {mobileSection === 'table' ? dockElement : null}
            </div>
          ) : undefined
        }
      />
    </div>
  );
}
