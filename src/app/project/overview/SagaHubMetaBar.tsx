/**
 * SagaHubMetaBar — Lobby-style cover/meta chrome above saga workspace tabs.
 * Left card: SAGA + public id / title with cover flush right (same as SessionLobby).
 * Right card: role + leave.
 * Location: src/app/project/overview/SagaHubMetaBar.tsx
 */
import { Crown, EyeSlash, HardDrives, UserCircle } from '@phosphor-icons/react';
import type { SagaRole } from '../../../domains/saga/roles';
import { Button } from '../../../shared/ui/button';
import { useLocale } from '../../../lib/i18n';

export type SagaHubMetaBarProps = {
  sagaTitle: string;
  sagaPublicId: string;
  coverUrl: string | null;
  roleLabel: string;
  roleKey?: SagaRole | null;
  isHost?: boolean;
  onLeave: () => void;
};

function roleBadgeClasses(roleKey: SagaRole | null | undefined): string {
  switch (roleKey) {
    case 'gm':
      return 'border border-[#DBA038]/60 bg-[#DBA038]/15 text-[#9A6A16] dark:text-[#DBA038]';
    case 'co_gm':
      return 'border border-primary/60 bg-transparent text-primary';
    case 'spectator':
      return 'border border-border bg-transparent text-muted-foreground';
    default:
      return 'border border-border bg-muted/60 text-foreground';
  }
}

export function SagaHubMetaBar({
  sagaTitle,
  sagaPublicId,
  coverUrl,
  roleLabel,
  roleKey,
  isHost = false,
  onLeave,
}: SagaHubMetaBarProps) {
  const { t } = useLocale();
  const title = sagaTitle.trim() || t('sagaSession.project.common.sagaFallback');
  const RoleIcon =
    roleKey === 'gm' || roleKey === 'co_gm'
      ? Crown
      : roleKey === 'spectator'
        ? EyeSlash
        : UserCircle;

  return (
    <div
      className="grid min-w-0 grid-cols-1 items-stretch gap-2 pb-1 sm:grid-cols-[minmax(0,1fr)_auto]"
      data-saga-hub-cover-meta
    >
      <div className="flex min-w-0 items-center gap-3 rounded-lg border border-border bg-card/80 px-3 py-2">
        <div className="min-w-0 flex-1">
          <p className="flex min-w-0 items-baseline gap-2 truncate text-[0.7rem] uppercase tracking-wide text-muted-foreground">
            <span>{t('sagaSession.project.common.sagaFallback')}</span>
            <span
              className="font-mono tracking-[0.14em] text-muted-foreground"
              data-saga-hub-public-id
              translate="no"
            >
              {sagaPublicId}
            </span>
          </p>
          <h1
            id="saga-overview-title"
            className="truncate text-sm font-semibold leading-tight text-foreground sm:text-base"
          >
            {title}
          </h1>
        </div>
        <div
          className="relative aspect-video h-12 w-auto shrink-0 overflow-hidden rounded-md border border-border bg-muted sm:h-14"
          data-saga-hub-saga-cover-frame
        >
          {coverUrl ? (
            <img
              src={coverUrl}
              alt={t('sagaSession.project.metaBar.coverAlt', { title })}
              className="absolute inset-0 size-full object-cover object-center"
              data-saga-hub-saga-cover
            />
          ) : (
            <div
              className="absolute inset-0 flex items-center justify-center bg-gradient-to-br from-muted to-card text-sm font-semibold text-muted-foreground"
              data-saga-hub-saga-cover-fallback
              aria-hidden
            >
              {title.slice(0, 1)}
            </div>
          )}
        </div>
      </div>

      <section
        className="flex h-full min-w-0 flex-wrap items-center gap-2 self-stretch rounded-lg border border-border bg-card/80 px-2.5 py-2"
        data-saga-hub-meta-actions
        aria-label={t('sagaSession.project.metaBar.actionsAria')}
      >
        <span
          className={`inline-flex min-h-8 shrink-0 items-center gap-1 rounded-full px-2.5 text-[13px] font-semibold ${roleBadgeClasses(roleKey)}`}
          title={t('sagaSession.project.roles.perSagaHint')}
          data-saga-hub-role
          data-saga-role-badge={roleKey ?? undefined}
        >
          <RoleIcon className="size-3.5 shrink-0" aria-hidden />
          {roleLabel}
        </span>
        {isHost ? (
          <span
            className="inline-flex min-h-8 shrink-0 items-center gap-1 rounded-full border border-border bg-card px-2.5 text-[13px] font-medium text-muted-foreground"
            title={t('sagaSession.project.roles.hostHint')}
            data-saga-host-badge
          >
            <HardDrives className="size-3.5 shrink-0" aria-hidden />
            {t('sagaSession.project.roles.host')}
          </span>
        ) : null}
        <Button
          type="button"
          variant="outline"
          className="h-11 min-h-11 shrink-0 px-3 text-xs font-semibold sm:text-sm"
          onClick={onLeave}
          data-saga-hub-leave
        >
          {t('workspace.saga.back')}
        </Button>
      </section>
    </div>
  );
}
