/**
 * ProjectJoin — Join an existing Saga by invite code (#489).
 * Location: src/app/project/ProjectJoin.tsx
 *
 * Create/open journeys use /sagas and /sagas/new. This surface is join-only.
 * Internal domain remains project-service / projects table.
 */
import { useState } from 'react';
import {
  ArrowLeft,
  Check,
  Copy,
  SignIn,
  Plus
} from '@phosphor-icons/react';
import { toast } from 'sonner';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../../shared/ui/card';
import { Button } from '../../shared/ui/button';
import { Input } from '../../shared/ui/input';
import { Label } from '../../shared/ui/label';
import { AdaptivePage } from '../../shared/ui/adaptive';
import { pathForSagaNew, pathForSagaSection } from '../shell';
import { projectService } from '../../infrastructure/project/project-service';
import { ENTITY_CACHE_KEYS, entityCache } from '../../lib/entityCache';
import { useLocale } from '../../lib/i18n';
import { useProjectSummaries } from './hooks/useProjectSummaries';

interface ProjectJoinProps {
  onBack: () => void;
  onNavigate: (view: string) => void;
}

export function ProjectJoin({ onBack, onNavigate }: ProjectJoinProps) {
  const { t } = useLocale();
  const { projects, isLoading, refreshProjects } = useProjectSummaries({ enabled: true });
  const [joinCode, setJoinCode] = useState('');
  const [isJoining, setIsJoining] = useState(false);
  const [copiedCode, setCopiedCode] = useState<string | null>(null);

  const activeSagas = projects.filter((p) => p.status === 'active');

  const openSaga = (publicId: string | null | undefined) => {
    const id = publicId?.trim();
    if (!id) {
      toast.error(t('sagaSession.project.join.missingPublicId'));
      return;
    }
    onNavigate(pathForSagaSection(id, 'overview'));
  };

  const handleJoinSaga = async () => {
    if (!joinCode.trim()) {
      toast.error(t('sagaSession.project.join.codeRequired'));
      return;
    }

    setIsJoining(true);
    try {
      const saga = await projectService.joinProject({ code: joinCode.trim() });
      entityCache.invalidate(ENTITY_CACHE_KEYS.projectSummaries);
      void refreshProjects();
      toast.success(t('sagaSession.project.join.joinedSuccess', { name: saga.name }), { duration: 5000 });
      setJoinCode('');
      const publicId = saga.publicId?.trim();
      if (publicId) {
        onNavigate(pathForSagaSection(publicId, 'overview'));
        return;
      }
      toast.error(t('sagaSession.project.join.joinedNoPublicId'));
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t('sagaSession.project.join.joinFailed'));
    } finally {
      setIsJoining(false);
    }
  };

  const handleCopyCode = async (code: string) => {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(code);
      } else {
        const textarea = document.createElement('textarea');
        textarea.value = code;
        textarea.style.position = 'fixed';
        textarea.style.opacity = '0';
        document.body.appendChild(textarea);
        textarea.select();
        document.execCommand('copy');
        document.body.removeChild(textarea);
      }
      setCopiedCode(code);
      toast.success(t('sagaSession.project.join.codeCopied'));
      setTimeout(() => setCopiedCode(null), 2000);
    } catch (error) {
      console.error('Copy failed:', error);
      toast.info(t('sagaSession.project.join.codeInfo', { code }), {
        duration: 5000,
        description: t('sagaSession.project.join.codeCopyManual'),
      });
      setCopiedCode(code);
      setTimeout(() => setCopiedCode(null), 2000);
    }
  };

  return (
    <AdaptivePage data-au-surface="saga-join" className="h-full w-full">
      <div className="mx-auto max-w-4xl space-y-6 p-4 md:p-8">
        <Button variant="ghost" onClick={onBack} className="min-h-11">
          <ArrowLeft className="mr-2 size-4" />
          {t('workspace.saga.back')}
        </Button>

        <div>
          <h1 className="mb-2 text-2xl md:text-3xl">{t('sagaSession.project.join.title')}</h1>
          <p className="text-sm text-muted-foreground md:text-base">
            {t('sagaSession.project.join.subtitle')}
          </p>
        </div>

        <Card data-saga-join-panel>
          <CardHeader>
            <CardTitle>{t('sagaSession.project.join.cardTitle')}</CardTitle>
            <CardDescription>{t('sagaSession.project.join.cardDescription')}</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="saga-join-code">{t('sagaSession.project.join.codeLabel')}</Label>
              <Input
                id="saga-join-code"
                className="min-h-11"
                placeholder="ABC123"
                value={joinCode}
                onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') void handleJoinSaga();
                }}
                maxLength={6}
                disabled={isJoining}
                data-saga-join-code
              />
            </div>
            <Button
              onClick={() => void handleJoinSaga()}
              disabled={isJoining}
              className="min-h-11 w-full"
              data-saga-join-submit
            >
              <SignIn className="mr-2 size-4" />
              {isJoining ? t('sagaSession.project.join.joining') : t('sagaSession.project.join.submit')}
            </Button>
          </CardContent>
        </Card>

        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            className="min-h-11"
            onClick={() => onNavigate(pathForSagaNew())}
            data-saga-join-create-cta
          >
            <Plus className="mr-2 size-4" />
            {t('shell.dashboard.createSaga')}
          </Button>
        </div>

        {isLoading ? (
          <p className="text-sm text-muted-foreground">{t('sagaSession.project.join.loading')}</p>
        ) : null}

        {!isLoading && activeSagas.length > 0 ? (
          <div data-saga-join-list>
            <h2 className="mb-4 text-xl">{t('sagaSession.project.join.yourSagas')}</h2>
            <div className="grid gap-4">
              {activeSagas.map((saga) => (
                <Card key={saga.id}>
                  <CardHeader>
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0 flex-1">
                        <CardTitle className="truncate">{saga.name}</CardTitle>
                        <CardDescription>
                          {saga.description || t('sagaSession.project.common.noDescription')}
                          {saga.publicId ? ` · ${saga.publicId}` : ''}
                        </CardDescription>
                      </div>
                      {saga.code ? (
                        <Button
                          variant="outline"
                          size="sm"
                          className="min-h-11 shrink-0"
                          onClick={() => void handleCopyCode(saga.code)}
                        >
                          {copiedCode === saga.code ? (
                            <Check className="mr-2 size-4" />
                          ) : (
                            <Copy className="mr-2 size-4" />
                          )}
                          {saga.code}
                        </Button>
                      ) : null}
                    </div>
                  </CardHeader>
                  <CardContent className="flex items-center justify-between text-sm">
                    <span className="text-muted-foreground">
                      {t('sagaSession.project.join.counts', {
                        members: saga.memberCount,
                        sessions: saga.sessionCount,
                      })}
                    </span>
                    <Button
                      className="min-h-11"
                      onClick={() => openSaga(saga.publicId)}
                      data-saga-join-open={saga.publicId}
                    >
                      {t('sagaSession.project.common.open')}
                    </Button>
                  </CardContent>
                </Card>
              ))}
            </div>
          </div>
        ) : null}
      </div>
    </AdaptivePage>
  );
}
