/**
 * AibertoToolActivityCard — Inline harness tool-call UI (Cursor-like).
 * Location: src/app/ai-assistant/AibertoToolActivityCard.tsx
 *
 * Shows tool id, DE label, args/result preview. Plain text only (no HTML).
 */
import { CheckCircle, WarningCircle, SpinnerGap, Prohibit, Wrench } from '@phosphor-icons/react';
import { Badge } from '../../shared/ui/badge';

export type AibertoToolActivityStatus = 'pending' | 'ok' | 'denied' | 'error';

export type AibertoToolActivity = {
  readonly id: string;
  readonly toolId: string;
  readonly labelDe: string;
  readonly status: AibertoToolActivityStatus;
  readonly argsPreview?: string;
  readonly detail?: string;
  readonly clientPath?: string;
};

export type AibertoToolActivityCardProps = {
  readonly activity: AibertoToolActivity;
};

function statusIcon(status: AibertoToolActivityStatus) {
  switch (status) {
    case 'ok':
      return <CheckCircle size={16} weight="regular" aria-hidden className="text-primary" />;
    case 'denied':
      return <Prohibit size={16} weight="regular" aria-hidden className="text-destructive" />;
    case 'error':
      return <WarningCircle size={16} weight="regular" aria-hidden className="text-destructive" />;
    default:
      return <SpinnerGap size={16} weight="regular" aria-hidden className="animate-spin text-primary" />;
  }
}

function statusLabel(status: AibertoToolActivityStatus): string {
  switch (status) {
    case 'ok':
      return 'Erfolgreich';
    case 'denied':
      return 'Verweigert';
    case 'error':
      return 'Fehler';
    default:
      return 'Läuft…';
  }
}

export function AibertoToolActivityCard({ activity }: AibertoToolActivityCardProps) {
  return (
    <div
      className="w-full max-w-[92%] rounded-xl border border-border bg-muted/40 px-3 py-2 text-xs shadow-sm"
      data-aiberto-tool-activity
      data-aiberto-tool-id={activity.toolId}
      data-aiberto-tool-status={activity.status}
      role="status"
      aria-label={`Tool ${activity.labelDe}: ${statusLabel(activity.status)}`}
    >
      <div className="flex items-center gap-2">
        {statusIcon(activity.status)}
        <Wrench size={14} weight="regular" aria-hidden className="text-muted-foreground" />
        <span className="font-medium text-foreground">{activity.labelDe}</span>
        <Badge variant="outline" className="ml-auto font-mono text-[10px]">
          {activity.toolId}
        </Badge>
      </div>
      {activity.argsPreview ? (
        <p className="mt-1 font-mono text-[11px] text-muted-foreground" data-aiberto-tool-args>
          {activity.argsPreview}
        </p>
      ) : null}
      {activity.detail ? (
        <p className="mt-1 text-muted-foreground" data-aiberto-tool-detail>
          {activity.detail}
        </p>
      ) : null}
      {activity.clientPath ? (
        <p className="mt-1 text-primary" data-aiberto-tool-nav>
          Navigiert zu {activity.clientPath}
        </p>
      ) : null}
    </div>
  );
}

export function AibertoToolActivityList({
  activities,
}: {
  readonly activities: readonly AibertoToolActivity[];
}) {
  if (activities.length === 0) return null;
  return (
    <ul className="space-y-2" data-aiberto-tool-activity-list>
      {activities.map((activity) => (
        <li key={activity.id}>
          <AibertoToolActivityCard activity={activity} />
        </li>
      ))}
    </ul>
  );
}
