/**
 * SagaPermissionSettings — Settings → Host & Spielleitung + Rechte (#617, GRP-01 / #1606).
 * Location: src/app/project/SagaPermissionSettings.tsx
 *
 * Host owner / primary GM manages per-saga roles (gm, co_gm, player, spectator);
 * GM with saga.members.set_bundle assigns Gamemaster / Spieler bundles.
 */
import { useEffect, useRef, useState } from 'react';
import {
  CircleNotch,
  Crown,
  HardDrives,
  Swap,
  WarningCircle,
} from '@phosphor-icons/react';
import { useAuth } from '../../lib/auth-context';
import { useLocale } from '../../lib/i18n';
import {
  isSagaRole,
  SAGA_ROLES,
  type SagaRole,
} from '../../domains/saga/roles';
import {
  hasSagaPermission,
  type SagaBundleId,
} from '../../domains/saga/permissions';
import {
  sagaPermissionService,
  type SagaMemberPermissionStateVm,
  type SagaMyPermissionsVm,
} from '../../infrastructure/project/saga-permission-service';
import { Alert, AlertDescription } from '../../shared/ui/alert';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '../../shared/ui/alert-dialog';
import { Button } from '../../shared/ui/button';
import { Checkbox } from '../../shared/ui/checkbox';
import { Label } from '../../shared/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '../../shared/ui/select';
import { SagaRoleBadges } from './SagaRoleBadges';

export type SagaPermissionSettingsProps = {
  sagaPublicId: string;
};

function bundleLabelKey(bundleId: SagaBundleId) {
  return bundleId === 'bundle.saga.gm'
    ? ('sagaSession.project.permissions.bundleGm' as const)
    : ('sagaSession.project.permissions.bundlePlayer' as const);
}

function roleLabelKey(role: SagaRole) {
  switch (role) {
    case 'gm':
      return 'sagaSession.project.roles.gm' as const;
    case 'co_gm':
      return 'sagaSession.project.roles.coGm' as const;
    case 'player':
      return 'sagaSession.project.roles.player' as const;
    case 'spectator':
      return 'sagaSession.project.roles.spectator' as const;
  }
}

export function SagaPermissionSettings({ sagaPublicId }: SagaPermissionSettingsProps) {
  const { user } = useAuth();
  const { t } = useLocale();
  const tRef = useRef(t);
  tRef.current = t;
  const [loading, setLoading] = useState(true);
  const [savingId, setSavingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [projectId, setProjectId] = useState<string | null>(null);
  const [mine, setMine] = useState<SagaMyPermissionsVm | null>(null);
  const [members, setMembers] = useState<SagaMemberPermissionStateVm[]>([]);
  const [handoverOpen, setHandoverOpen] = useState(false);
  const [handoverTarget, setHandoverTarget] = useState<string>('');
  const [demoteSelfToPlayer, setDemoteSelfToPlayer] = useState(true);

  const canSetBundle =
    Boolean(mine?.isGm)
    || hasSagaPermission(mine?.keys, 'saga.members.set_bundle');
  const canManageRoles = Boolean(mine?.canManageRoles);

  const [reloadToken, setReloadToken] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    void (async () => {
      try {
        const perms = await sagaPermissionService.getMyPermissions(sagaPublicId);
        if (cancelled) return;
        setProjectId(perms.projectId);
        setMine(perms);
        if (
          perms.isGm
          || perms.canManageRoles
          || hasSagaPermission(perms.keys, 'saga.members.read')
        ) {
          const list = await sagaPermissionService.listMemberPermissionState(sagaPublicId);
          if (!cancelled) setMembers(list);
        } else if (!cancelled) {
          setMembers([]);
        }
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : tRef.current('sagaSession.project.permissions.loadFailed'));
          setMembers([]);
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [sagaPublicId, reloadToken]);

  const formatRoleError = (err: unknown): string => {
    const raw = err instanceof Error ? err.message : '';
    if (raw.includes('LAST_GM_REQUIRED')) {
      return t('sagaSession.project.hostGm.lastGmError');
    }
    return raw || t('sagaSession.project.hostGm.roleSaveFailed');
  };

  const onBundleChange = async (member: SagaMemberPermissionStateVm, bundleId: SagaBundleId) => {
    if (!projectId || !canSetBundle) return;
    setSavingId(member.memberId);
    setError(null);
    setStatusMessage(null);
    try {
      await sagaPermissionService.setMemberBundle({
        projectId,
        memberId: member.memberId,
        bundleId,
      });
      setStatusMessage(
        t('sagaSession.project.permissions.bundleSaved', { bundle: t(bundleLabelKey(bundleId)) }),
      );
      setReloadToken((n) => n + 1);
    } catch (err) {
      setError(err instanceof Error ? err.message : t('sagaSession.project.permissions.bundleSaveFailed'));
    } finally {
      setSavingId(null);
    }
  };

  const onRoleChange = async (member: SagaMemberPermissionStateVm, nextRole: SagaRole) => {
    if (!projectId || !canManageRoles || nextRole === member.role) return;
    setSavingId(member.memberId);
    setError(null);
    setStatusMessage(null);
    try {
      await sagaPermissionService.assignMemberRole({
        projectId,
        userId: member.userId,
        role: nextRole,
      });
      setStatusMessage(
        t('sagaSession.project.hostGm.roleSaved', {
          user: member.userId,
          role: t(roleLabelKey(nextRole)),
        }),
      );
      setReloadToken((n) => n + 1);
    } catch (err) {
      setError(formatRoleError(err));
    } finally {
      setSavingId(null);
    }
  };

  const onConfirmHandover = async () => {
    if (!projectId || !canManageRoles || !handoverTarget) return;
    setSavingId(handoverTarget);
    setError(null);
    setStatusMessage(null);
    try {
      await sagaPermissionService.assignMemberRole({
        projectId,
        userId: handoverTarget,
        role: 'gm',
        demoteActorToRole: demoteSelfToPlayer ? 'player' : null,
      });
      setStatusMessage(
        t('sagaSession.project.hostGm.handoverSaved', { user: handoverTarget }),
      );
      setHandoverOpen(false);
      setHandoverTarget('');
      setReloadToken((n) => n + 1);
    } catch (err) {
      setError(formatRoleError(err));
    } finally {
      setSavingId(null);
    }
  };

  const currentGms = members.filter((m) => m.role === 'gm' || m.role === 'co_gm');
  const handoverCandidates = members.filter((m) => m.userId !== user?.id && m.role !== 'gm');

  if (loading) {
    return (
      <div className="flex items-center gap-2 text-sm text-muted-foreground" data-saga-rechte-loading>
        <CircleNotch className="size-4 animate-spin" aria-hidden />
        {t('sagaSession.project.permissions.loading')}
      </div>
    );
  }

  return (
    <section className="space-y-6" data-saga-rechte>
      <div className="space-y-3 rounded-lg border border-border bg-card p-4" data-saga-host-gm-section>
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <h2 className="text-lg font-semibold text-foreground">
              {t('sagaSession.project.hostGm.title')}
            </h2>
            <p className="text-sm text-muted-foreground">
              {t('sagaSession.project.hostGm.description')}
            </p>
          </div>
          {canManageRoles && handoverCandidates.length > 0 ? (
            <Button
              type="button"
              variant="outline"
              className="min-h-11 gap-1.5"
              onClick={() => {
                setHandoverTarget(handoverCandidates[0]?.userId ?? '');
                setHandoverOpen(true);
              }}
              data-saga-gm-handover-open
            >
              <Swap className="size-4" aria-hidden />
              {t('sagaSession.project.hostGm.handoverAction')}
            </Button>
          ) : null}
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <div className="rounded-md border border-border bg-background p-3">
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              <HardDrives className="size-4 shrink-0" aria-hidden />
              {t('sagaSession.project.hostGm.hostCardTitle')}
            </div>
            <p className="mt-1 truncate font-mono text-xs text-foreground">
              {mine?.hostOwnerUserId || '—'}
            </p>
            <p className="mt-1 text-xs text-muted-foreground">
              {t('sagaSession.project.hostGm.hostCardBody')}
            </p>
          </div>
          <div className="rounded-md border border-border bg-background p-3">
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              <Crown className="size-4 shrink-0 text-[#DBA038]" aria-hidden />
              {t('sagaSession.project.hostGm.gmCardTitle')}
            </div>
            <p className="mt-1 truncate text-xs font-medium text-foreground">
              {currentGms.length > 0
                ? currentGms.map((g) => g.userId).join(', ')
                : t('sagaSession.project.hostGm.noGmAssigned')}
            </p>
            <p className="mt-1 text-xs text-muted-foreground">
              {t('sagaSession.project.hostGm.gmCardBody')}
            </p>
          </div>
        </div>

        <Alert className="border-border bg-background" data-saga-host-db-notice>
          <WarningCircle className="size-4 !text-[#DBA038]" aria-hidden />
          <AlertDescription className="text-xs text-muted-foreground">
            {t('sagaSession.project.hostGm.dbNotice')}
          </AlertDescription>
        </Alert>
      </div>

      <div>
        <h2 className="text-lg font-semibold text-foreground">{t('sagaSession.project.permissions.title')}</h2>
        <p className="text-sm text-muted-foreground">
          {t('sagaSession.project.permissions.description')}
        </p>
      </div>

      {mine ? (
        <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground" data-saga-rechte-self>
          <SagaRoleBadges role={mine.selfRole} isHost={mine.isHostOwner} />
          <span>
            {t('sagaSession.project.permissions.yourBundle')}{' '}
            <span className="font-medium text-foreground">
              {mine.bundleId ? t(bundleLabelKey(mine.bundleId)) : '—'}
            </span>
            {user?.id ? ` · ${t('sagaSession.project.permissions.rightsCount', { count: mine.keys.length })}` : null}
          </span>
        </div>
      ) : null}

      {error ? (
        <p className="text-sm text-destructive" role="alert">
          {error}
        </p>
      ) : null}
      {statusMessage ? (
        <p className="text-sm text-muted-foreground" role="status">
          {statusMessage}
        </p>
      ) : null}

      {members.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          {t('sagaSession.project.permissions.emptyMembers')}
        </p>
      ) : (
        <ul className="space-y-3" data-saga-rechte-members>
          {members.map((m) => (
            <li
              key={m.memberId}
              className="flex flex-col gap-3 rounded-lg border border-border bg-card px-3 py-3 lg:flex-row lg:items-center lg:justify-between"
            >
              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="truncate text-sm font-medium text-foreground">{m.userId}</p>
                  <SagaRoleBadges
                    role={m.role}
                    isHost={Boolean(
                      (mine?.hostOwnerUserId && mine.hostOwnerUserId === m.userId)
                      || (mine?.isHostOwner && user?.id && m.userId === user.id),
                    )}
                  />
                </div>
                <p className="text-xs text-muted-foreground">
                  {t('sagaSession.project.permissions.roleLabel', { role: t(roleLabelKey(m.role)) })}
                  {m.bundleId ? ` · ${t(bundleLabelKey(m.bundleId))}` : ''}
                </p>
              </div>
              <div className="flex flex-wrap gap-3">
                {canManageRoles ? (
                  <div className="flex min-w-[11rem] flex-col gap-1">
                    <Label htmlFor={`role-${m.memberId}`} className="text-xs">
                      {t('sagaSession.project.hostGm.roleSelectLabel')}
                    </Label>
                    <Select
                      value={m.role}
                      disabled={savingId === m.memberId}
                      onValueChange={(value) => {
                        if (isSagaRole(value)) {
                          void onRoleChange(m, value);
                        }
                      }}
                    >
                      <SelectTrigger
                        id={`role-${m.memberId}`}
                        className="min-h-11"
                        data-saga-member-role={m.memberId}
                      >
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {SAGA_ROLES.map((role) => (
                          <SelectItem key={role} value={role}>
                            {t(roleLabelKey(role))}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                ) : null}
                <div className="flex min-w-[11rem] flex-col gap-1">
                  <Label htmlFor={`bundle-${m.memberId}`} className="text-xs">
                    {t('sagaSession.project.permissions.bundleLabel')}
                  </Label>
                  <Select
                    value={m.bundleId ?? undefined}
                    disabled={!canSetBundle || savingId === m.memberId}
                    onValueChange={(value) => {
                      if (value === 'bundle.saga.gm' || value === 'bundle.saga.player') {
                        void onBundleChange(m, value);
                      }
                    }}
                  >
                    <SelectTrigger
                      id={`bundle-${m.memberId}`}
                      className="min-h-11"
                      data-saga-rechte-bundle={m.memberId}
                    >
                      <SelectValue placeholder={t('sagaSession.project.permissions.bundlePlaceholder')} />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="bundle.saga.gm">{t('sagaSession.project.permissions.bundleGm')}</SelectItem>
                      <SelectItem value="bundle.saga.player">{t('sagaSession.project.permissions.bundlePlayer')}</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}

      {!canSetBundle && !canManageRoles ? (
        <p className="text-xs text-muted-foreground">
          {t('sagaSession.project.permissions.gmOnlyNote')}
        </p>
      ) : (
        <Button
          type="button"
          variant="outline"
          className="min-h-11"
          onClick={() => setReloadToken((n) => n + 1)}
        >
          {t('sagaSession.project.permissions.refresh')}
        </Button>
      )}

      <AlertDialog open={handoverOpen} onOpenChange={setHandoverOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t('sagaSession.project.hostGm.handoverTitle')}</AlertDialogTitle>
            <AlertDialogDescription>
              {t('sagaSession.project.hostGm.handoverDescription')}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <div className="space-y-3 py-2">
            <div className="space-y-1">
              <Label htmlFor="handover-target">{t('sagaSession.project.hostGm.handoverTargetLabel')}</Label>
              <Select value={handoverTarget} onValueChange={setHandoverTarget}>
                <SelectTrigger id="handover-target" className="min-h-11">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {handoverCandidates.map((c) => (
                    <SelectItem key={c.memberId} value={c.userId}>
                      {c.userId}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <label className="flex min-h-11 cursor-pointer items-center gap-2 text-sm text-foreground">
              <Checkbox
                checked={demoteSelfToPlayer}
                onCheckedChange={(checked) => setDemoteSelfToPlayer(checked === true)}
                data-saga-gm-handover-demote-self
              />
              {t('sagaSession.project.hostGm.handoverDemoteSelf')}
            </label>
          </div>
          <AlertDialogFooter>
            <AlertDialogCancel className="min-h-11">
              {t('common.actions.cancel')}
            </AlertDialogCancel>
            <AlertDialogAction
              className="min-h-11"
              disabled={!handoverTarget || savingId === handoverTarget}
              onClick={() => {
                void onConfirmHandover();
              }}
              data-saga-gm-handover-confirm
            >
              {t('sagaSession.project.hostGm.handoverConfirm')}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  );
}
