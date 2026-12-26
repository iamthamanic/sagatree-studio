/**
 * PreparedAdventureFixturePanel — One-click player-test adventure prepare (#302).
 * Location: src/app/session/PreparedAdventureFixturePanel.tsx
 * Lists fixture pregens/NPCs/beats and spawns NPC instances for a selected project (GM).
 */
import { useEffect, useState } from 'react';
import {
  CircleNotch,
  Sparkle,
  UserPlus
} from '@phosphor-icons/react';
import { toast } from 'sonner';
import { Button } from '../../shared/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../../shared/ui/card';
import { Label } from '../../shared/ui/label';
import { useLocale } from '../../lib/i18n';
import {
  assertPreparedAdventureFixtureIntegrity,
  getPreparedAdventureFixture,
  listPreparedAdventureNpcSpawnPlan,
  listPreparedAdventurePregens,
  VOICE_VIDEO_EXTERNAL_NOTE,
  type PreparedAdventurePregenDescriptor,
} from '../../domains/session/contracts/prepared-adventure-fixture';
import { projectService } from '../../infrastructure/project/project-service';
import { spawnNpcCreatureInstance } from '../../infrastructure/npc-creature/npc-creature-service';
import { useProjectSummaries } from '../project';
import { useWorldProfiles } from '../world';
import { setCharacterEditorBootstrap } from '../character';

type PreparedAdventureFixturePanelProps = {
  /** Prefill project when opened from a saga context. */
  initialProjectId?: string | null;
  onNavigateToCharacterEditor?: () => void;
};

export function PreparedAdventureFixturePanel({
  initialProjectId = null,
  onNavigateToCharacterEditor,
}: PreparedAdventureFixturePanelProps) {
  const { t } = useLocale();
  const fixture = getPreparedAdventureFixture();
  const pregens = listPreparedAdventurePregens();
  const npcPlan = listPreparedAdventureNpcSpawnPlan();
  const { projects } = useProjectSummaries({ enabled: true });
  const { worlds } = useWorldProfiles({ enabled: true });
  const gmProjects = projects.filter(
    (project) => project.status === 'active' || project.status === 'paused',
  );
  const [projectId, setProjectId] = useState(initialProjectId ?? '');
  const [preparing, setPreparing] = useState(false);

  useEffect(() => {
    if (initialProjectId) setProjectId(initialProjectId);
  }, [initialProjectId]);

  const selectedProject =
    gmProjects.find((project) => project.id === projectId) ?? null;

  const handleAdoptPregen = (pregen: PreparedAdventurePregenDescriptor) => {
    setCharacterEditorBootstrap({
      kind: 'fixture-seed',
      characterName: pregen.displayName,
      level: pregen.level,
      classLabel: pregen.classLabel,
    });
    toast.success(
      t('sagaSession.session.fixture.pregenOpenedToast', {
        name: pregen.displayName,
        level: pregen.level,
      }),
    );
    onNavigateToCharacterEditor?.();
  };

  const handlePrepare = async () => {
    if (!projectId) {
      toast.error(t('sagaSession.session.fixture.selectProjectError'));
      return;
    }
    setPreparing(true);
    try {
      assertPreparedAdventureFixtureIntegrity(fixture);

      let project = await projectService.getProjectById(projectId);
      if (!project.worldProfileId) {
        const fallbackWorld = worlds[0] ?? null;
        if (!fallbackWorld) {
          toast.error(t('sagaSession.session.fixture.noWorldProfileError'));
          return;
        }
        project = await projectService.updateProjectWorldProfile(projectId, fallbackWorld.id);
        toast.message(
          t('sagaSession.session.fixture.worldProfileBoundToast', {
            name: fallbackWorld.name,
          }),
        );
      }

      const activeMemberUserIds = project.members
        .filter((member) => member.status === 'active')
        .map((member) => member.userId);

      let spawned = 0;
      for (const entry of npcPlan) {
        await spawnNpcCreatureInstance({
          projectId,
          definitionId: entry.definitionId,
          instanceKind: entry.instanceKind,
          displayName: entry.displayName,
          activeMemberUserIds,
        });
        spawned += 1;
      }

      toast.success(
        t('sagaSession.session.fixture.preparedSuccessToast', {
          count: spawned,
          name: project.name,
        }),
      );
    } catch (err) {
      console.error('Prepare fixture failed:', err);
      toast.error(
        err instanceof Error ? err.message : t('sagaSession.session.fixture.prepareError'),
      );
    } finally {
      setPreparing(false);
    }
  };

  return (
    <Card data-prepared-adventure-fixture="v1" data-dev-only-fixture="true">
      <CardHeader className="pb-3">
        <CardTitle className="flex items-center gap-2 text-base md:text-lg">
          <Sparkle className="size-5" aria-hidden="true" />
          DEV · {fixture.adventureName}
        </CardTitle>
        <CardDescription className="text-xs md:text-sm">
          {t('sagaSession.session.fixture.description', {
            adventureDescription: fixture.adventureDescription,
            packId: fixture.worldModulePackId,
            level: fixture.level,
          })}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <p className="text-xs text-muted-foreground" data-voice-video-note>
          {VOICE_VIDEO_EXTERNAL_NOTE}
        </p>

        <div className="space-y-2">
          <Label htmlFor="fixture-project">
            {t('sagaSession.session.fixture.projectLabel')}
          </Label>
          <select
            id="fixture-project"
            value={projectId}
            onChange={(event) => setProjectId(event.target.value)}
            className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm"
            disabled={preparing}
            data-fixture-project-select
          >
            <option value="">{t('sagaSession.session.fixture.projectPlaceholder')}</option>
            {gmProjects.map((project) => (
              <option key={project.id} value={project.id}>
                {project.name}
                {project.worldProfileId
                  ? ''
                  : ` ${t('sagaSession.session.fixture.noWorldProfileSuffix')}`}
              </option>
            ))}
          </select>
          {selectedProject?.worldProfileId ? (
            <p className="text-xs text-muted-foreground">
              {t('sagaSession.session.fixture.worldProfileBound')}
            </p>
          ) : (
            <p className="text-xs text-muted-foreground">
              {t('sagaSession.session.fixture.worldProfileFallbackHint')}
            </p>
          )}
        </div>

        <div className="space-y-2">
          <h3 className="text-sm font-medium">
            {t('sagaSession.session.fixture.pregensHeading', { count: pregens.length })}
          </h3>
          <ul className="space-y-2" data-fixture-pregens>
            {pregens.map((pregen) => (
              <li
                key={pregen.id}
                className="flex flex-col gap-2 rounded-lg border border-border/60 p-3 sm:flex-row sm:items-center sm:justify-between"
              >
                <div>
                  <p className="text-sm font-medium">{pregen.displayName}</p>
                  <p className="text-xs text-muted-foreground">
                    {t('sagaSession.session.fixture.pregenMeta', {
                      classLabel: pregen.classLabel,
                      level: pregen.level,
                    })}
                  </p>
                </div>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-10 min-h-10"
                  onClick={() => handleAdoptPregen(pregen)}
                  data-fixture-adopt-pregen={pregen.id}
                >
                  <UserPlus className="mr-2 size-4" aria-hidden="true" />
                  {t('sagaSession.session.fixture.adoptPregen')}
                </Button>
              </li>
            ))}
          </ul>
        </div>

        <div className="space-y-2">
          <h3 className="text-sm font-medium">
            {t('sagaSession.session.fixture.npcPlanHeading', { count: npcPlan.length })}
          </h3>
          <ul className="list-inside list-disc text-xs text-muted-foreground" data-fixture-npc-plan>
            {npcPlan.map((entry) => (
              <li key={entry.id}>
                {entry.displayName}
                {' '}
                (
                {entry.definitionId}
                ,
                {' '}
                {entry.role}
                )
              </li>
            ))}
          </ul>
        </div>

        <div className="space-y-2">
          <h3 className="text-sm font-medium">
            {t('sagaSession.session.fixture.beatsHeading', { count: fixture.beats.length })}
          </h3>
          <ol className="list-inside list-decimal text-xs text-muted-foreground" data-fixture-beats>
            {fixture.beats.map((beat) => (
              <li key={beat.id}>
                {beat.title}
                {' '}
                (
                {beat.kind}
                {beat.scenePresetId ? ` · ${beat.scenePresetId}` : ''}
                )
              </li>
            ))}
          </ol>
        </div>

        <Button
          type="button"
          className="w-full h-11 min-h-11"
          onClick={() => void handlePrepare()}
          disabled={preparing || !projectId}
          data-fixture-prepare
        >
          {preparing ? (
            <>
              <CircleNotch className="mr-2 size-4 animate-spin" aria-hidden="true" />
              {t('sagaSession.session.fixture.preparing')}
            </>
          ) : (
            t('sagaSession.session.fixture.prepareButton')
          )}
        </Button>
      </CardContent>
    </Card>
  );
}
