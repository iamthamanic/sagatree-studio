/**
 * WorldLookPreviewPanel — Saga World „Look“ preview / apply / reset (#350).
 * Location: src/app/project/WorldLookPreviewPanel.tsx
 *
 * Temporary preview only until „Anwenden“. No Look Inspector; Library owns authoring.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { useAuth } from '../../lib/auth-context';
import { useLocale } from '../../lib/i18n';
import {
  SYSTEM_DEFAULT_LOOK_PROFILE_ID,
  lookPreviewUri,
  listReservedLookCapabilityMetadata,
  type LookProfileRecord,
  type LookProfileStatus,
  type LookReservedCapability,
} from '../../domains/look';
import { projectService } from '../../infrastructure/project/project-service';
import { isSagaGmRole, normalizeSagaRole } from '../../domains/saga/roles';
import { listLookProfiles, getLookProfile } from '../../infrastructure/look';
import { pathForLookEdit, pathForSagaSection } from '../shell';
import { setLookEditorReturnPath } from '../look';
import { Button } from '../../shared/ui/button';
import { Label } from '../../shared/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '../../shared/ui/select';

const SYSTEM_SENTINEL = '__system_default__';

export type WorldLookPreviewPanelProps = {
  sagaPublicId: string;
  onNavigate?: (path: string) => void;
};

function lookStatusKey(status: LookProfileStatus) {
  return status === 'active'
    ? ('sagaSession.project.look.statusActive' as const)
    : ('sagaSession.project.look.statusArchived' as const);
}

function reservedDomainLabelKey(id: LookReservedCapability | string) {
  switch (id) {
    case 'environment':
      return 'sagaSession.project.worldLook.domains.environment' as const;
    case 'sky':
      return 'sagaSession.project.worldLook.domains.sky' as const;
    case 'water':
      return 'sagaSession.project.worldLook.domains.water' as const;
    case 'vegetation':
      return 'sagaSession.project.worldLook.domains.vegetation' as const;
    case 'terrain':
      return 'sagaSession.project.worldLook.domains.terrain' as const;
    case 'props':
      return 'sagaSession.project.worldLook.domains.props' as const;
    case 'vfx':
      return 'sagaSession.project.worldLook.domains.vfx' as const;
    default:
      return null;
  }
}

function resolveDisplayRecord(
  lookId: string,
  looks: LookProfileRecord[],
): LookProfileRecord | null {
  if (lookId === SYSTEM_SENTINEL) return null;
  return looks.find((row) => row.profile.id === lookId) ?? null;
}

export function WorldLookPreviewPanel({
  sagaPublicId,
  onNavigate,
}: WorldLookPreviewPanelProps) {
  const { user } = useAuth();
  const { t } = useLocale();
  const tRef = useRef(t);
  tRef.current = t;
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [projectId, setProjectId] = useState<string | null>(null);
  const [isGm, setIsGm] = useState(false);
  const [allowOverride, setAllowOverride] = useState(true);
  const [looks, setLooks] = useState<LookProfileRecord[]>([]);
  /** Persisted saga default (SYSTEM_SENTINEL = null). */
  const [savedLookId, setSavedLookId] = useState<string>(SYSTEM_SENTINEL);
  /** Temporary preview selection — not persisted until Apply. */
  const [previewLookId, setPreviewLookId] = useState<string>(SYSTEM_SENTINEL);
  const [archivedNotice, setArchivedNotice] = useState<string | null>(null);

  const dirtyPreview = previewLookId !== savedLookId;

  const previewRecord = useMemo(
    () => resolveDisplayRecord(previewLookId, looks),
    [previewLookId, looks],
  );
  const savedRecord = useMemo(
    () => resolveDisplayRecord(savedLookId, looks),
    [savedLookId, looks],
  );

  const reservedWorldDomains = listReservedLookCapabilityMetadata();
  const previewUri = previewRecord ? lookPreviewUri(previewRecord) : null;

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    void (async () => {
      try {
        const [project, summaries] = await Promise.all([
          projectService.getProjectByPublicId(sagaPublicId),
          projectService.getUserProjectSummaries().catch(() => []),
        ]);
        if (cancelled) return;
        const summary = summaries.find((p) => p.id === project.id);
        const hasActiveGmMember =
          Boolean(user?.id) &&
          project.members.some(
            (m) =>
              m.userId === user?.id &&
              m.status === 'active' &&
              isSagaGmRole(normalizeSagaRole(m.role)),
          );
        setProjectId(project.id);
        setIsGm(
          summary?.selfRole !== undefined
            ? isSagaGmRole(normalizeSagaRole(summary.selfRole))
            : hasActiveGmMember || Boolean(user?.id && project.gmUserId === user.id),
        );
        setAllowOverride(project.allowPlayerCharacterLookOverride);

        const catalog = await listLookProfiles({ includeArchived: false });
        if (cancelled) return;
        const active = catalog.filter((row) => row.status === 'active');
        setLooks(active);

        const savedId = project.defaultLookProfileId;
        if (!savedId) {
          setSavedLookId(SYSTEM_SENTINEL);
          setPreviewLookId(SYSTEM_SENTINEL);
          setArchivedNotice(null);
        } else {
          const owned = active.find((row) => row.profile.id === savedId) ?? null;
          if (owned) {
            setSavedLookId(savedId);
            setPreviewLookId(savedId);
            setArchivedNotice(null);
          } else {
            const maybe = await getLookProfile(savedId);
            if (cancelled) return;
            setSavedLookId(SYSTEM_SENTINEL);
            setPreviewLookId(SYSTEM_SENTINEL);
            if (maybe?.status === 'archived') {
              setArchivedNotice(
                tRef.current('sagaSession.project.worldLook.archivedNotice', {
                  name: maybe.current.displayName,
                }),
              );
            } else {
              setArchivedNotice(tRef.current('sagaSession.project.worldLook.missingNotice'));
            }
          }
        }
      } catch (err) {
        if (!cancelled) {
          setError(
            err instanceof Error ? err.message : tRef.current('sagaSession.project.worldLook.loadFailed'),
          );
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [sagaPublicId, user?.id]);

  const apply = async () => {
    if (!projectId || !isGm || saving || !dirtyPreview) return;
    setSaving(true);
    setError(null);
    setStatusMessage(null);
    try {
      const nextId = previewLookId === SYSTEM_SENTINEL ? null : previewLookId;
      if (nextId) {
        const owned = looks.some((row) => row.profile.id === nextId && row.status === 'active');
        if (!owned) {
          throw new Error(t('sagaSession.project.worldLook.lookRejected'));
        }
        const fresh = await getLookProfile(nextId);
        if (!fresh || fresh.status === 'archived') {
          throw new Error(t('sagaSession.project.worldLook.previewArchived'));
        }
      }
      await projectService.updateProjectLookSettings(projectId, {
        defaultLookProfileId: nextId,
        allowPlayerCharacterLookOverride: allowOverride,
      });
      setSavedLookId(previewLookId);
      setArchivedNotice(null);
      setStatusMessage(t('sagaSession.project.worldLook.applied'));
    } catch (err) {
      setError(err instanceof Error ? err.message : t('sagaSession.project.worldLook.applyFailed'));
    } finally {
      setSaving(false);
    }
  };

  const resetPreview = () => {
    setPreviewLookId(savedLookId);
    setStatusMessage(t('sagaSession.project.worldLook.resetDone'));
    setError(null);
  };

  const openLookEditor = () => {
    const lookId =
      previewLookId !== SYSTEM_SENTINEL
        ? previewLookId
        : savedLookId !== SYSTEM_SENTINEL
          ? savedLookId
          : null;
    if (!lookId) {
      setError(t('sagaSession.project.worldLook.noLookSelected'));
      return;
    }
    const returnPath = pathForSagaSection(sagaPublicId, 'world');
    setLookEditorReturnPath(returnPath);
    const path = pathForLookEdit(lookId);
    if (onNavigate) {
      onNavigate(path);
      return;
    }
    if (typeof window !== 'undefined') {
      window.history.pushState(null, '', path);
      window.dispatchEvent(new PopStateEvent('popstate'));
    }
  };

  if (loading) {
    return (
      <div className="space-y-2" data-world-look-preview="loading">
        <p className="text-sm text-muted-foreground">{t('sagaSession.project.worldLook.loading')}</p>
      </div>
    );
  }

  const systemDefaultLabel = t('sagaSession.project.worldLook.systemDefault', {
    id: SYSTEM_DEFAULT_LOOK_PROFILE_ID,
  });
  const savedLabel =
    savedLookId === SYSTEM_SENTINEL
      ? systemDefaultLabel
      : savedRecord?.current.displayName ?? savedLookId;

  return (
    <section className="space-y-4" data-world-look-preview="v1">
      <div>
        <h2 className="text-lg font-semibold text-foreground">{t('sagaSession.project.worldLook.title')}</h2>
        <p className="text-sm text-muted-foreground">
          {t('sagaSession.project.worldLook.description')}
        </p>
      </div>

      {error ? (
        <p className="text-sm text-destructive" role="alert">
          {error}
        </p>
      ) : null}
      {archivedNotice ? (
        <p className="text-sm text-amber-700 dark:text-amber-400" role="status">
          {archivedNotice}
        </p>
      ) : null}
      {statusMessage ? (
        <p className="text-xs text-muted-foreground" role="status">
          {statusMessage}
        </p>
      ) : null}

      <div
        className="rounded-lg border border-border bg-muted/20 p-3 text-sm"
        data-world-look-current
      >
        <p className="text-xs text-muted-foreground">{t('sagaSession.project.worldLook.currentDefault')}</p>
        <p className="font-medium" data-world-look-saved-name>
          {savedLabel}
        </p>
        {dirtyPreview ? (
          <p className="mt-1 text-xs text-amber-700 dark:text-amber-400" data-world-look-preview-dirty>
            {t('sagaSession.project.worldLook.dirtyPreview')}
          </p>
        ) : (
          <p className="mt-1 text-xs text-muted-foreground">{t('sagaSession.project.worldLook.cleanPreview')}</p>
        )}
      </div>

      <div className="space-y-2">
        <Label htmlFor="world-look-preview-select">{t('sagaSession.project.worldLook.tempPreviewLabel')}</Label>
        <Select
          value={previewLookId}
          onValueChange={(value) => {
            setPreviewLookId(value);
            setStatusMessage(null);
            setError(null);
          }}
          disabled={saving}
        >
          <SelectTrigger
            id="world-look-preview-select"
            className="min-h-11"
            data-world-look-preview-select
          >
            <SelectValue placeholder={t('sagaSession.project.worldLook.selectPlaceholder')} />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={SYSTEM_SENTINEL}>
              {systemDefaultLabel}
            </SelectItem>
            {looks.map((row) => (
              <SelectItem key={row.profile.id} value={row.profile.id}>
                {row.current.displayName}
                {row.status !== 'active' ? ` · ${t(lookStatusKey(row.status))}` : ''}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      <div
        className="space-y-3 rounded-lg border border-dashed border-border bg-[#0B1220] p-4 text-slate-100"
        data-world-look-world-view
      >
        <p className="text-xs uppercase tracking-wide text-slate-400">{t('sagaSession.project.worldLook.contextHeading')}</p>
        <p className="text-sm font-medium" data-world-look-preview-name>
          {previewLookId === SYSTEM_SENTINEL
            ? systemDefaultLabel
            : previewRecord?.current.displayName ?? t('sagaSession.project.worldLook.lookNotLoadable')}
        </p>
        {previewUri ? (
          <p className="truncate text-xs text-slate-400" data-world-look-preview-uri>
            {t('sagaSession.project.worldLook.styleReference', { uri: previewUri })}
          </p>
        ) : (
          <p className="text-xs text-slate-400">{t('sagaSession.project.worldLook.noStyleReference')}</p>
        )}
        <ul className="grid gap-2 text-xs sm:grid-cols-2" data-world-look-domain-grid>
          <li className="rounded border border-slate-700/80 px-2 py-2">{t('sagaSession.project.worldLook.supported.characters')}</li>
          <li className="rounded border border-slate-700/80 px-2 py-2">{t('sagaSession.project.worldLook.supported.lighting')}</li>
          <li className="rounded border border-slate-700/80 px-2 py-2">{t('sagaSession.project.worldLook.supported.postFx')}</li>
          {reservedWorldDomains.map((row) => {
            const labelKey = reservedDomainLabelKey(row.id);
            return (
              <li
                key={row.id}
                className="rounded border border-slate-700/80 px-2 py-2 text-slate-400"
                data-world-look-domain-reserved={row.id}
              >
                {labelKey ? t(labelKey) : row.labelDe}
                {' · '}
                {t('sagaSession.project.worldLook.notYetAvailable')}
              </li>
            );
          })}
        </ul>
      </div>

      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          className="min-h-11"
          disabled={!isGm || saving || !dirtyPreview}
          onClick={() => void apply()}
          data-world-look-apply
        >
          {t('sagaSession.project.worldLook.apply')}
        </Button>
        <Button
          type="button"
          variant="outline"
          className="min-h-11"
          disabled={saving || !dirtyPreview}
          onClick={resetPreview}
          data-world-look-reset
        >
          {t('sagaSession.project.worldLook.reset')}
        </Button>
        <Button
          type="button"
          variant="outline"
          className="min-h-11"
          onClick={openLookEditor}
          data-world-look-edit-link
        >
          {t('sagaSession.project.worldLook.editLook')}
        </Button>
      </div>
      {!isGm ? (
        <p className="text-xs text-muted-foreground" data-world-look-readonly>
          {t('sagaSession.project.worldLook.gmOnlyApply')}
        </p>
      ) : null}
    </section>
  );
}
