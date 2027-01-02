/**
 * SagaRoleBadges — canonical per-saga role badge + separate host-device badge (GRP-01 / #1606).
 * Location: src/app/project/SagaRoleBadges.tsx
 */
import { Crown, EyeSlash, HardDrives, UserCircle } from '@phosphor-icons/react';
import { normalizeSagaRole, type SagaRole } from '../../domains/saga/roles';
import { useLocale } from '../../lib/i18n';
import { Badge } from '../../shared/ui/badge';

export type SagaRoleBadgesProps = {
  readonly role?: SagaRole | string | null;
  readonly isHost?: boolean;
  readonly className?: string;
};

function rolePresentation(role: SagaRole) {
  switch (role) {
    case 'gm':
      return {
        labelKey: 'sagaSession.project.roles.gm' as const,
        className: 'border-[#DBA038]/60 bg-[#DBA038]/15 text-[#9A6A16] dark:text-[#DBA038]',
        Icon: Crown,
      };
    case 'co_gm':
      return {
        labelKey: 'sagaSession.project.roles.coGm' as const,
        className: 'border-primary/60 bg-transparent text-primary',
        Icon: Crown,
      };
    case 'player':
      return {
        labelKey: 'sagaSession.project.roles.player' as const,
        className: 'border-border bg-muted/60 text-foreground',
        Icon: UserCircle,
      };
    case 'spectator':
      return {
        labelKey: 'sagaSession.project.roles.spectator' as const,
        className: 'border-border bg-transparent text-muted-foreground',
        Icon: EyeSlash,
      };
  }
}

export function SagaRoleBadges({ role, isHost = false, className }: SagaRoleBadgesProps) {
  const { t } = useLocale();
  const normalized = normalizeSagaRole(role);
  if (!normalized && !isHost) return null;

  const pres = normalized ? rolePresentation(normalized) : null;
  const RoleIcon = pres?.Icon;

  return (
    <span className={`inline-flex flex-wrap items-center gap-1.5 ${className ?? ''}`.trim()}>
      {normalized && pres && RoleIcon ? (
        <Badge
          variant="outline"
          className={`gap-1 border font-semibold ${pres.className}`}
          title={t('sagaSession.project.roles.perSagaHint')}
          data-saga-role-badge={normalized}
        >
          <RoleIcon className="size-3.5 shrink-0" aria-hidden />
          {t(pres.labelKey)}
        </Badge>
      ) : null}
      {isHost ? (
        <Badge
          variant="outline"
          className="gap-1 border-border bg-card text-muted-foreground"
          title={t('sagaSession.project.roles.hostHint')}
          data-saga-host-badge
        >
          <HardDrives className="size-3.5 shrink-0" aria-hidden />
          {t('sagaSession.project.roles.host')}
        </Badge>
      ) : null}
    </span>
  );
}
