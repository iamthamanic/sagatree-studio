/**
 * SessionJoin — Create/join play sessions via server-issued codes (#296 / #484 adaptive).
 * Location: src/app/session/SessionJoin.tsx
 *
 * Library → Teilnehmen may deep-link with:
 *   /session-join?project_id=<uuid>&saga=<SA-…>&intent=join
 * so the clicked adventure and participant intent are preserved.
 */
import { useEffect, useMemo, useState } from 'react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../../shared/ui/card';
import { Button } from '../../shared/ui/button';
import { Input } from '../../shared/ui/input';
import { Label } from '../../shared/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectItemText,
  SelectTrigger,
  SelectValue,
} from '../../shared/ui/select';
import {
  ArrowLeft,
  Users,
  GameController,
  CircleNotch,
  ClockCounterClockwise
} from '@phosphor-icons/react';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '../../shared/ui/tabs';
import { AdaptiveJourneyColumn, AdaptivePage } from '../../shared/ui/adaptive';
import { useProjectSummaries } from '../project';
import { useCharacterSummaries } from '../character';
import { useSessions } from './hooks/useSessions';
import { SessionPastSessionsPanel } from './SessionPastSessionsPanel';
import { nextEpisodeSessionName } from '../../domains/session/contracts/session-episode-name';
import {
  assertOwnedCharacterId,
  resolveCharacterAssignmentPick,
} from '../../domains/session/contracts/player-character-assignment';
import { toast } from 'sonner';
import { useAuth } from '../../lib/auth-context';
import { useLocale } from '../../lib/i18n';

type SessionJoinTab = 'create' | 'join' | 'past';

function parseSessionJoinTab(value: string): SessionJoinTab {
  if (value === 'join' || value === 'past') return value;
  return 'create';
}

export type SessionJoinSurfaceMeta = {
  sagaPublicId: string | null;
  sessionPublicId: string | null;
  characterPublicId?: string | null;
};

interface SessionJoinProps {
  initialJoinCode?: string;
  onBack: () => void;
  onJoinAsGM: (sessionId: string, meta?: SessionJoinSurfaceMeta) => void;
  onJoinAsPlayer: (sessionId: string, code: string, meta?: SessionJoinSurfaceMeta) => void;
  onNavigateToCharacterEditor?: () => void;
}

function readSessionJoinSearch() {
  if (typeof window === 'undefined') {
    return { projectId: '', sagaPublicId: '', intentJoin: false, code: '' };
  }
  const params = new URLSearchParams(window.location.search);
  const intent = (params.get('intent') || '').toLowerCase();
  const code = (params.get('code') || '').trim().toUpperCase();
  return {
    projectId: params.get('project_id') || params.get('adventure_id') || '',
    sagaPublicId: (params.get('saga') || params.get('saga_public_id') || '').trim().toUpperCase(),
    intentJoin: intent === 'join' || intent === 'participant' || intent === 'teilnehmen' || code.length > 0,
    code,
  };
}

export function SessionJoin({
  initialJoinCode,
  onBack,
  onJoinAsGM,
  onJoinAsPlayer,
  onNavigateToCharacterEditor,
}: SessionJoinProps) {
  const initialSearch = readSessionJoinSearch();
  const prefilledCode = (initialJoinCode || initialSearch.code || '').trim().toUpperCase();
  const [sessionCode, setSessionCode] = useState(prefilledCode);
  const [selectedProjectId, setSelectedProjectId] = useState(initialSearch.projectId);
  const [sagaPublicId, setSagaPublicId] = useState(initialSearch.sagaPublicId);
  const [activeTab, setActiveTab] = useState<SessionJoinTab>(
    initialSearch.intentJoin || prefilledCode.length > 0 ? 'join' : 'create',
  );
  const [isCreating, setIsCreating] = useState(false);
  const [isJoining, setIsJoining] = useState(false);
  const [selectedCharacterId, setSelectedCharacterId] = useState<string>('');
  const [sessionName, setSessionName] = useState('');
  const [sessionNameDirty, setSessionNameDirty] = useState(false);

  const { user } = useAuth();
  const { t } = useLocale();
  const { sessions, isLoading: sessionsLoading, createSession, joinSession } = useSessions();
  const { projects } = useProjectSummaries({ enabled: true });
  const { characters, isLoading: charactersLoading } = useCharacterSummaries({ enabled: true });
  const assignable = characters
    .filter((c) => Boolean(c.id) && Boolean(c.publicId))
    .map((c) => ({
      id: c.id,
      publicId: c.publicId ?? null,
      name: c.name || t('editors.character.fallbackName'),
    }));
  const pick = resolveCharacterAssignmentPick({ owned: assignable });
  const gmProjects = projects.filter(
    (project) => project.status === 'active' || project.status === 'paused',
  );
  const selectedProject = gmProjects.find((project) => project.id === selectedProjectId) ?? null;
  const sagaNameByProjectId = useMemo(() => {
    const map: Record<string, string> = {};
    for (const project of projects) {
      map[project.id] = project.name;
    }
    return map;
  }, [projects]);
  const suggestedSessionName = useMemo(() => {
    if (!selectedProject) return '';
    const namesForSaga = sessions
      .filter((session) => session.projectId === selectedProject.id)
      .map((session) => session.name);
    return nextEpisodeSessionName(selectedProject.name, namesForSaga);
  }, [selectedProject, sessions]);

  useEffect(() => {
    const next = readSessionJoinSearch();
    if (next.projectId) {
      setSelectedProjectId(next.projectId);
      setSessionNameDirty(false);
    }
    if (next.sagaPublicId) setSagaPublicId(next.sagaPublicId);
    const nextCode = (initialJoinCode || next.code || '').trim().toUpperCase();
    if (nextCode) {
      setSessionCode(nextCode);
      setActiveTab('join');
    } else if (next.intentJoin) {
      setActiveTab('join');
    }
  }, [initialJoinCode]);

  useEffect(() => {
    if (selectedProjectId || gmProjects.length === 0) return;
    const dornhain =
      gmProjects.find((p) => p.sagaOrigin === 'native' && /dornhain/i.test(p.name))
      ?? gmProjects.find((p) => p.sagaOrigin === 'native')
      ?? gmProjects[0];
    setSelectedProjectId(dornhain.id);
    setSessionNameDirty(false);
  }, [gmProjects, selectedProjectId]);

  useEffect(() => {
    if (sessionNameDirty || !suggestedSessionName) return;
    setSessionName(suggestedSessionName);
  }, [suggestedSessionName, sessionNameDirty]);

  useEffect(() => {
    if (!selectedProjectId) return;
    const match = projects.find((project) => project.id === selectedProjectId);
    if (match?.publicId) setSagaPublicId(match.publicId.trim().toUpperCase());
  }, [projects, selectedProjectId]);

  useEffect(() => {
    if (pick.kind === 'single') {
      setSelectedCharacterId(pick.character.id);
    } else if (pick.kind === 'choose' && !selectedCharacterId) {
      setSelectedCharacterId(pick.characters[0]?.id ?? '');
    }
  }, [pick, selectedCharacterId]);

  const resolveSurfaceMeta = (session: {
    publicId: string | null;
    projectId: string | null;
  }): SessionJoinSurfaceMeta => {
    // Prefer the session's project — create-form / URL saga selection must not
    // override participant routing for a different joined session (P1).
    const fromSessionProject = session.projectId
      ? projects.find((project) => project.id === session.projectId)?.publicId
      : null;
    return {
      sagaPublicId:
        (fromSessionProject || sagaPublicId || '').trim().toUpperCase() || null,
      sessionPublicId: session.publicId ? session.publicId.trim().toUpperCase() : null,
    };
  };

  const handleCreateSession = async () => {
    if (!selectedProjectId || !selectedProject) {
      toast.error(t('sagaSession.session.join.selectSagaError'));
      return;
    }
    const nameToCreate =
      sessionName.trim() ||
      suggestedSessionName ||
      nextEpisodeSessionName(selectedProject.name, []);
    if (!nameToCreate.trim()) {
      toast.error(t('sagaSession.session.join.enterNameError'));
      return;
    }

    setIsCreating(true);
    try {
      const session = await createSession({
        name: nameToCreate,
        project_id: selectedProjectId,
      });

      if (session) {
        toast.success(t('sagaSession.session.join.createdToast'));
        // Direct lobby entry: join code lives on the lobby surface (no interstitial).
        onJoinAsGM(session.id, resolveSurfaceMeta(session));
      }
    } catch (err) {
      const message =
        err instanceof Error ? err.message : t('sagaSession.session.join.createError');
      toast.error(message);
    } finally {
      setIsCreating(false);
    }
  };

  const resolveSelectedCharacter = () => {
    if (pick.kind === 'none') {
      throw new Error(pick.reason);
    }
    const characterId =
      pick.kind === 'single' ? pick.character.id : selectedCharacterId;
    if (!characterId) {
      throw new Error(t('sagaSession.session.join.selectCharacterError'));
    }
    assertOwnedCharacterId(
      assignable.map((c) => c.id),
      characterId,
    );
    const option = assignable.find((c) => c.id === characterId);
    if (!option?.publicId) {
      throw new Error(t('sagaSession.session.join.characterNoPublicId'));
    }
    return option;
  };

  const handleJoinSession = async () => {
    if (sessionCode.length < 6) {
      toast.error(t('sagaSession.session.join.invalidCodeError'));
      return;
    }

    setIsJoining(true);
    try {
      const character = resolveSelectedCharacter();
      const session = await joinSession({
        code: sessionCode,
        character_id: character.id,
      });

      if (session) {
        toast.success(
          t('sagaSession.session.join.joinedToast', { name: character.name }),
        );
        onJoinAsPlayer(session.id, session.code, {
          ...resolveSurfaceMeta(session),
          characterPublicId: character.publicId,
        });
      }
    } catch (err) {
      const raw =
        err instanceof Error ? err.message : t('sagaSession.session.join.joinError');
      const message = raw.includes('LAN_JOIN_REVOKED')
        ? t('sagaSession.session.lanJoin.errorRevoked')
        : raw.includes('LAN_JOIN_EXPIRED')
          ? t('sagaSession.session.lanJoin.errorExpired')
          : raw;
      toast.error(message);
    } finally {
      setIsJoining(false);
    }
  };

  return (
    <AdaptivePage data-au-surface="session-join" className="h-full w-full">
      <AdaptiveJourneyColumn className="space-y-4 md:space-y-6">
        {/* Back Button */}
        <Button 
          variant="ghost" 
          onClick={onBack}
          className="mb-2 min-h-11"
        >
          <ArrowLeft className="w-4 h-4 mr-2" />
          {t('workspace.saga.back')}
        </Button>

        {/* Header */}
        <div>
          <h1 className="text-xl md:text-2xl">{t('sagaSession.session.common.sessionLabel')}</h1>
          <p className="text-muted-foreground text-sm md:text-base">
            {t('sagaSession.session.join.subtitle')}
          </p>
        </div>

        <Tabs
          value={activeTab}
          onValueChange={(v) => setActiveTab(parseSessionJoinTab(v))}
          className="w-full"
        >
          <TabsList className="grid h-auto w-full grid-cols-3 gap-1 p-1">
            <TabsTrigger value="create" className="min-h-11 px-2" data-session-join-tab="create">
              <GameController className="w-4 h-4 mr-1 sm:mr-2" />
              <span className="hidden sm:inline">{t('sagaSession.session.join.tabCreate')}</span>
              <span className="sm:hidden">{t('sagaSession.session.join.tabCreateShort')}</span>
            </TabsTrigger>
            <TabsTrigger value="join" className="min-h-11 px-2" data-session-join-tab="join">
              <Users className="w-4 h-4 mr-1 sm:mr-2" />
              <span className="hidden sm:inline">{t('shell.dashboard.joinSession')}</span>
              <span className="sm:hidden">{t('sagaSession.session.join.tabJoinShort')}</span>
            </TabsTrigger>
            <TabsTrigger value="past" className="min-h-11 px-2" data-session-join-tab="past">
              <ClockCounterClockwise className="w-4 h-4 mr-1 sm:mr-2" />
              <span className="hidden sm:inline">{t('sagaSession.session.past.title')}</span>
              <span className="sm:hidden">{t('sagaSession.session.join.tabPastShort')}</span>
            </TabsTrigger>
          </TabsList>

          {/* Create Session — success lands in Lobby (code shown there). */}
          <TabsContent value="create" className="space-y-4">
              <Card>
                <CardHeader className="pb-3">
                  <CardTitle className="text-base md:text-lg">
                    {t('sagaSession.session.join.createTitle')}
                  </CardTitle>
                  <CardDescription className="text-xs md:text-sm">
                    {t('sagaSession.session.join.createDescription')}
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div className="space-y-2">
                    <Label htmlFor="project">{t('sagaSession.session.join.sagaRequiredLabel')}</Label>
                    <Select
                      value={selectedProjectId || undefined}
                      onValueChange={(value) => {
                        setSelectedProjectId(value);
                        setSessionNameDirty(false);
                      }}
                      disabled={isCreating || gmProjects.length === 0}
                    >
                      <SelectTrigger
                        id="project"
                        data-session-join-project
                        data-selected-project={selectedProjectId || ''}
                        className="min-h-11 w-full justify-between gap-3 pr-3 text-sm md:text-base *:data-[slot=select-value]:line-clamp-none"
                        aria-label={t('sagaSession.session.join.sagaSelectAria')}
                      >
                        <SelectValue placeholder={t('sagaSession.session.join.sagaSelectPlaceholder')} />
                      </SelectTrigger>
                      <SelectContent>
                        {gmProjects.map((project) => (
                          <SelectItem key={project.id} value={project.id}>
                            <SelectItemText>
                              <span className="flex min-w-0 items-center gap-2">
                                <span className="truncate font-medium">{project.name}</span>
                                {project.publicId ? (
                                  <span className="shrink-0 text-muted-foreground">
                                    ({project.publicId})
                                  </span>
                                ) : null}
                              </span>
                            </SelectItemText>
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    {gmProjects.length === 0 ? (
                      <p className="text-xs text-muted-foreground">
                        {t('sagaSession.session.join.noSagasHint')}
                      </p>
                    ) : null}
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="session-name">
                      {t('sagaSession.session.join.sessionNameLabel')}
                    </Label>
                    <Input
                      id="session-name"
                      value={sessionName}
                      onChange={(e) => {
                        setSessionNameDirty(true);
                        setSessionName(e.target.value);
                      }}
                      placeholder={
                        suggestedSessionName || t('sagaSession.session.join.sessionNamePlaceholder')
                      }
                      className="text-sm md:text-base font-medium"
                      disabled={isCreating || !selectedProjectId}
                      data-session-auto-name
                      aria-describedby="session-name-hint"
                    />
                    <p id="session-name-hint" className="text-xs text-muted-foreground">
                      {t('sagaSession.session.join.sessionNameHint')}
                    </p>
                  </div>

                  <Button 
                    className="min-h-11 w-full" 
                    onClick={handleCreateSession}
                    disabled={!sessionName.trim() || !selectedProjectId || isCreating}
                  >
                    {isCreating ? (
                      <>
                        <CircleNotch className="w-4 h-4 mr-2 animate-spin" />
                        {t('sagaSession.session.join.creating')}
                      </>
                    ) : (
                      t('sagaSession.session.join.tabCreate')
                    )}
                  </Button>
                </CardContent>
              </Card>
          </TabsContent>

          {/* Join Session */}
          <TabsContent value="join" className="space-y-4">
            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="text-base md:text-lg">
                  {t('shell.dashboard.joinSession')}
                </CardTitle>
                <CardDescription className="text-xs md:text-sm">
                  {t('sagaSession.session.join.joinDescription')}
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="space-y-2">
                  <Label htmlFor="code">{t('sagaSession.session.join.codeLabel')}</Label>
                  <Input
                    id="code"
                    placeholder={t('sagaSession.session.join.codePlaceholder')}
                    value={sessionCode}
                    onChange={(e) => setSessionCode(e.target.value.toUpperCase())}
                    maxLength={12}
                    className="text-lg md:text-xl text-center font-mono tracking-wider"
                  />
                  <p className="text-xs text-muted-foreground">
                    {t('sagaSession.session.join.codeHint')}
                  </p>
                </div>

                <div className="space-y-2" data-character-assignment="v1">
                  <Label htmlFor="join-character">{t('editors.character.fallbackName')}</Label>
                  {charactersLoading ? (
                    <p className="text-xs text-muted-foreground">
                      {t('sagaSession.session.join.loadingCharacters')}
                    </p>
                  ) : pick.kind === 'none' ? (
                    <div className="space-y-2">
                      <p className="text-sm text-destructive">{pick.reason}</p>
                      {onNavigateToCharacterEditor ? (
                        <Button
                          type="button"
                          variant="outline"
                          className="min-h-11"
                          onClick={onNavigateToCharacterEditor}
                        >
                          {t('sagaSession.session.join.createCharacter')}
                        </Button>
                      ) : null}
                    </div>
                  ) : (
                    <select
                      id="join-character"
                      className="select select-bordered min-h-11 w-full"
                      value={selectedCharacterId}
                      onChange={(e) => setSelectedCharacterId(e.target.value)}
                      data-character-select
                      disabled={pick.kind === 'single'}
                    >
                      {(pick.kind === 'single'
                        ? [pick.character]
                        : pick.kind === 'choose'
                          ? pick.characters
                          : []
                      ).map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                  )}
                </div>

                <Button 
                  className="min-h-11 w-full" 
                  onClick={handleJoinSession}
                  disabled={
                    sessionCode.length < 6 ||
                    isJoining ||
                    pick.kind === 'none' ||
                    !selectedCharacterId
                  }
                  data-join-with-character
                >
                  {isJoining ? (
                    <>
                      <CircleNotch className="w-4 h-4 mr-2 animate-spin" />
                      {t('sagaSession.session.join.joining')}
                    </>
                  ) : selectedCharacterId ? (
                    t('sagaSession.session.join.joinWithCharacter', {
                      name:
                        assignable.find((c) => c.id === selectedCharacterId)?.name ??
                        t('editors.character.fallbackName'),
                    })
                  ) : (
                    t('sagaSession.session.join.joinAsPlayer')
                  )}
                </Button>
              </CardContent>
            </Card>

          </TabsContent>

          <TabsContent value="past" className="space-y-4">
            <SessionPastSessionsPanel
              sessions={sessions}
              isLoading={sessionsLoading}
              currentUserId={user?.id ?? null}
              sagaNameByProjectId={sagaNameByProjectId}
              onOpenAsGm={(session) => {
                onJoinAsGM(session.id, resolveSurfaceMeta(session));
              }}
              onJoinAsPlayer={(session) => {
                void (async () => {
                  try {
                    const character = resolveSelectedCharacter();
                    const joined = await joinSession({
                      code: session.code,
                      character_id: character.id,
                    });
                    if (!joined) return;
                    onJoinAsPlayer(joined.id, joined.code, {
                      ...resolveSurfaceMeta(joined),
                      characterPublicId: character.publicId,
                    });
                  } catch (err) {
                    toast.error(
                      err instanceof Error ? err.message : t('sagaSession.session.join.pastJoinError'),
                    );
                  }
                })();
              }}
            />
          </TabsContent>
        </Tabs>
      </AdaptiveJourneyColumn>
    </AdaptivePage>
  );
}
