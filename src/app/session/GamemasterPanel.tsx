/**
 * GamemasterPanel — GM vertical slice with production-honest controls (#201/#300/#493).
 * Location: src/app/session/GamemasterPanel.tsx
 *
 * No unmarked demo roster, no no-op primary CTAs. Deferred tools are disabled + labeled.
 */
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../../shared/ui/card';
import { Button } from '../../shared/ui/button';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '../../shared/ui/tabs';
import {
  SpeakerHigh
} from '@phosphor-icons/react';
import { useAuth } from '../../lib/auth-context';
import { useLocale } from '../../lib/i18n';
import { useProjectSummaries } from '../project';
import { AdventureNpcCreatureInstancesPanel } from './AdventureNpcCreatureInstancesPanel';
import { SessionAvatarStrip } from './SessionAvatarStrip';
import { PlayerAvatarPanel } from '../character';
import { createCharacterStudioAvatar } from '../../domains/character/use-cases/avatar-presets';
import { SharedSceneGmControls } from './SharedSceneGmControls';
import { ProgramGmControls } from './program/ProgramGmControls';
import { KnowledgeGmControls } from './knowledge/KnowledgeGmControls';
import { KnowledgeFeed } from './knowledge/KnowledgeFeed';
import { CombatEncounterGmPanel } from './CombatEncounterGmPanel';
import { useSharedScenePresentation } from './hooks/useSharedScenePresentation';
import { useProgramPresentation } from './hooks/useProgramPresentation';
import { useSessionKnowledge } from './hooks/useSessionKnowledge';
import { useCombatEncounter } from './hooks/useCombatEncounter';
import { GM_DEFERRED_CONTROL_HINT_DE } from '../../domains/session/contracts/production-ux-integrity';
import { isSagaGmRole, normalizeSagaRole } from '../../domains/saga/roles';

type GamemasterPanelProps = {
  sagaPublicId?: string | null;
  sessionPublicId?: string | null;
};

export function GamemasterPanel({
  sagaPublicId = null,
  sessionPublicId = null,
}: GamemasterPanelProps) {
  const { t } = useLocale();
  const { user } = useAuth();
  const { projects } = useProjectSummaries({ enabled: true });
  const gmProjects = projects.filter(
    (project) =>
      isSagaGmRole(normalizeSagaRole(project.selfRole)) ||
      (project.selfRole == null && user !== null && project.gmUserId === user.id),
  );
  const sceneRuntime =
    sagaPublicId && sessionPublicId
      ? { sagaPublicId, sessionPublicId }
      : null;
  const sharedScene = useSharedScenePresentation({
    sagaPublicId: sceneRuntime?.sagaPublicId ?? '',
    sessionPublicId: sceneRuntime?.sessionPublicId ?? '',
  });
  const program = useProgramPresentation({
    sagaPublicId: sceneRuntime?.sagaPublicId ?? '',
    sessionPublicId: sceneRuntime?.sessionPublicId ?? '',
  });
  const knowledge = useSessionKnowledge({
    sagaPublicId: sceneRuntime?.sagaPublicId ?? '',
    sessionPublicId: sceneRuntime?.sessionPublicId ?? '',
    access: { role: 'gamemaster', capabilities: [], characterId: null },
  });
  const combat = useCombatEncounter({
    sagaPublicId: sceneRuntime?.sagaPublicId ?? '',
    sessionPublicId: sceneRuntime?.sessionPublicId ?? '',
  });
  const activeProjectId = gmProjects[0]?.id ?? null;
  const showDevAvatarPreview = import.meta.env.DEV === true;
  const sessionDemoAvatar = showDevAvatarPreview
    ? createCharacterStudioAvatar({
        race: 'human',
        hairStyle: 'short',
        clothing: 'casual',
        hairColor: '#3B2F2F',
        skinTone: '#F5E6D3',
        bodySize: 50,
        height: 50,
      })
    : null;
  const sessionDemoRef = {
    characterId: 'dev-session-player-preview',
    displayName: t('sagaSession.gm.panel.devAvatarTitle'),
  };

  const rosterCharacters = combat.roster
    .filter((r) => Boolean(r.characterId || r.userId))
    .slice(0, 8)
    .map((r) => ({
      characterId: r.characterId ?? r.userId,
      displayName: r.characterId
        ? t('sagaSession.live.pcLabel', { id: r.characterId.slice(0, 8) })
        : t('sagaSession.live.userLabel', { id: r.userId.slice(0, 8) }),
    }));

  const objectTemplates = [
    { id: 'Lagerfeuer', label: t('sagaSession.gm.panel.objects.campfire') },
    { id: 'Schwert', label: t('sagaSession.gm.panel.objects.sword') },
    { id: 'Altar', label: t('sagaSession.gm.panel.objects.altar') },
    { id: 'Truhe', label: t('sagaSession.gm.panel.objects.chest') },
    { id: 'Portal', label: t('sagaSession.gm.panel.objects.portal') },
    { id: 'Schatz', label: t('sagaSession.gm.panel.objects.treasure') },
  ] as const;

  const soundscapes = [
    { id: 'Wald', label: t('sagaSession.gm.panel.soundscapes.forest') },
    { id: 'Kampf', label: t('sagaSession.gm.panel.soundscapes.combat') },
    { id: 'Mystisch', label: t('sagaSession.gm.panel.soundscapes.mystic') },
    { id: 'Taverne', label: t('sagaSession.gm.panel.soundscapes.tavern') },
    { id: 'Gewitter', label: t('sagaSession.gm.panel.soundscapes.thunderstorm') },
    { id: 'Episch', label: t('sagaSession.gm.panel.soundscapes.epic') },
  ] as const;

  return (
    <div className="w-full h-full overflow-y-auto" data-gm-panel="v2" data-au-surface="gamemaster-panel">
      <div className="max-w-7xl mx-auto p-4 md:p-8 space-y-4 md:space-y-6">
        <div>
          <h1 className="text-xl md:text-2xl">{t('sagaSession.gm.panel.title')}</h1>
          <p className="text-muted-foreground text-sm md:text-base">
            {t('sagaSession.gm.panel.subtitle')}
          </p>
        </div>

        <Card data-gm-storytelling-deferred>
          <CardHeader className="pb-3">
            <CardTitle className="text-base md:text-lg">{t('sagaSession.gm.panel.storytellingTitle')}</CardTitle>
            <CardDescription className="text-xs md:text-sm">
              {GM_DEFERRED_CONTROL_HINT_DE}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <p className="text-sm text-muted-foreground">
              {t('sagaSession.gm.panel.storytellingHint')}
            </p>
            <Button type="button" disabled title={GM_DEFERRED_CONTROL_HINT_DE} data-gm-scene-generate-deferred>
              {t('sagaSession.gm.panel.generateSceneDeferred')}
            </Button>
          </CardContent>
        </Card>

        {showDevAvatarPreview && sessionDemoAvatar ? (
          <Card data-gm-dev-avatar-preview>
            <CardHeader className="pb-3">
              <CardTitle className="text-base md:text-lg">{t('sagaSession.gm.panel.devAvatarTitle')}</CardTitle>
              <CardDescription className="text-xs md:text-sm">
                {t('sagaSession.gm.panel.devAvatarHint')}
              </CardDescription>
            </CardHeader>
            <CardContent>
              <PlayerAvatarPanel surfaceRef={sessionDemoRef} avatar={sessionDemoAvatar} />
            </CardContent>
          </Card>
        ) : null}

        <Card>
          <CardContent className="pt-4 md:pt-6">
            <Tabs defaultValue="npcs">
              <TabsList className="grid w-full grid-cols-4 h-auto">
                <TabsTrigger value="npcs" className="text-xs md:text-sm py-2" data-gm-tab-npcs>
                  {t('sagaSession.live.tabs.npcs')}
                </TabsTrigger>
                <TabsTrigger value="combat" className="text-xs md:text-sm py-2" data-gm-tab-combat>
                  {t('sagaSession.gm.panel.tabs.combat')}
                </TabsTrigger>
                <TabsTrigger value="scenes" className="text-xs md:text-sm py-2" data-gm-tab-scenes>
                  {t('sagaSession.live.tabs.scenes')}
                </TabsTrigger>
                <TabsTrigger value="characters" className="text-xs md:text-sm py-2" data-gm-tab-characters>
                  {t('sagaSession.gm.panel.tabs.characters')}
                </TabsTrigger>
              </TabsList>

              <TabsContent value="npcs" className="space-y-3 md:space-y-4">
                <div>
                  <h4 className="mb-3 text-sm md:text-base">{t('sagaSession.gm.panel.npcsHeading')}</h4>
                  <AdventureNpcCreatureInstancesPanel gmProjects={gmProjects} />
                </div>
              </TabsContent>

              <TabsContent value="combat" className="space-y-3 md:space-y-4">
                {sceneRuntime ? (
                  <CombatEncounterGmPanel
                    projectId={activeProjectId}
                    roster={combat.roster}
                    encounter={combat.encounter}
                    combatActive={combat.combatActive}
                    isBusy={combat.isBusy || combat.isLoading}
                    error={combat.error}
                    sessionId={combat.sessionId}
                    access={{ role: 'gamemaster', capabilities: [], characterId: null }}
                    onStart={async (participants) =>
                      combat.runCombat({ action: 'start', participants })
                    }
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
                ) : (
                  <p className="text-sm text-muted-foreground">
                    {t('sagaSession.gm.panel.combatRequiresLiveSession')}
                  </p>
                )}
              </TabsContent>

              <TabsContent value="scenes" className="space-y-3 md:space-y-4">
                {sceneRuntime ? (
                  <>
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
                    <KnowledgeGmControls
                      isBusy={knowledge.isRevealing || knowledge.isLoading}
                      onReveal={knowledge.reveal}
                    />
                    <div className="space-y-2">
                      <h4 className="text-sm font-medium">{t('sagaSession.gm.panel.knowledgeGmHeading')}</h4>
                      <KnowledgeFeed projection={knowledge.projection} />
                    </div>
                  </>
                ) : (
                  <div>
                    <h4 className="mb-3 text-sm md:text-base">{t('sagaSession.gm.panel.scenesHeading')}</h4>
                    <p className="text-sm text-muted-foreground">
                      {t('sagaSession.gm.panel.scenesRequiresLiveSession')}
                    </p>
                  </div>
                )}
              </TabsContent>

              <TabsContent value="characters" className="space-y-3 md:space-y-4">
                <div data-gm-characters-roster>
                  <h4 className="mb-3 text-sm md:text-base">{t('sagaSession.gm.panel.charactersHeading')}</h4>
                  {rosterCharacters.length > 0 ? (
                    <SessionAvatarStrip characters={rosterCharacters} />
                  ) : (
                    <p className="text-sm text-muted-foreground" data-gm-characters-empty>
                      {t('sagaSession.gm.panel.charactersEmpty')}
                    </p>
                  )}
                </div>
              </TabsContent>
            </Tabs>
          </CardContent>
        </Card>

        <Card data-gm-objects-sound-deferred>
          <CardHeader className="pb-3">
            <CardTitle className="text-base md:text-lg">{t('sagaSession.gm.panel.objectsSoundTitle')}</CardTitle>
            <CardDescription className="text-xs md:text-sm">
              {GM_DEFERRED_CONTROL_HINT_DE}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div>
              <h4 className="mb-2 text-sm font-medium">{t('sagaSession.gm.panel.objectTemplatesHeading')}</h4>
              <div className="grid grid-cols-2 md:grid-cols-4 gap-2 md:gap-3">
                {objectTemplates.map((obj) => (
                  <Button
                    key={obj.id}
                    type="button"
                    variant="outline"
                    className="h-16 md:h-20 text-xs md:text-sm"
                    size="sm"
                    disabled
                    title={GM_DEFERRED_CONTROL_HINT_DE}
                    data-gm-object-deferred={obj.id}
                  >
                    {obj.label}
                  </Button>
                ))}
              </div>
            </div>
            <div>
              <h4 className="mb-2 text-sm font-medium">{t('sagaSession.gm.panel.soundscapesHeading')}</h4>
              <div className="grid grid-cols-2 md:grid-cols-3 gap-2 md:gap-3">
                {soundscapes.map((sound) => (
                  <Button
                    key={sound.id}
                    type="button"
                    variant="outline"
                    className="h-14 md:h-16 flex-col gap-1 md:flex-row md:gap-2"
                    size="sm"
                    disabled
                    title={GM_DEFERRED_CONTROL_HINT_DE}
                    data-gm-sound-deferred={sound.id}
                  >
                    <SpeakerHigh className="w-4 h-4" />
                    <span className="text-xs md:text-sm">{sound.label}</span>
                  </Button>
                ))}
              </div>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
