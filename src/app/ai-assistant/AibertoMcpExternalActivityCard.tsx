/**
 * AibertoMcpExternalActivityCard — marked card for external MCP tool calls (not Aiberto chat).
 * Location: src/app/ai-assistant/AibertoMcpExternalActivityCard.tsx
 */
import { CheckCircle, WarningCircle, SpinnerGap, Prohibit, Plugs } from '@phosphor-icons/react';
import { Badge } from '../../shared/ui/badge';
import type { AibertoMcpActivityDto } from '../../infrastructure/ai/aiberto-mcp-service';

export type AibertoMcpExternalActivityCardProps = {
  readonly event: AibertoMcpActivityDto;
};

function statusIcon(status: string) {
  switch (status) {
    case 'success':
      return <CheckCircle size={16} weight="regular" aria-hidden className="text-primary" />;
    case 'denied':
      return <Prohibit size={16} weight="regular" aria-hidden className="text-destructive" />;
    case 'error':
      return <WarningCircle size={16} weight="regular" aria-hidden className="text-destructive" />;
    default:
      return <SpinnerGap size={16} weight="regular" aria-hidden className="animate-spin text-primary" />;
  }
}

function statusLabel(status: string): string {
  switch (status) {
    case 'success':
      return 'Erfolgreich';
    case 'denied':
      return 'Verweigert';
    case 'error':
      return 'Fehler';
    case 'awaiting_approval':
      return 'Freigabe nötig';
    case 'running':
      return 'Läuft…';
    default:
      return status;
  }
}

export function AibertoMcpExternalActivityCard({ event }: AibertoMcpExternalActivityCardProps) {
  const clientLabel =
    event.claimedClientType && event.claimedClientType !== 'unknown'
      ? event.displayName
      : 'Externer MCP-Client';

  return (
    <div
      className="w-full max-w-[92%] rounded-xl border border-primary/30 bg-muted/30 px-3 py-2 text-xs shadow-sm"
      data-aiberto-mcp-external-activity
      data-mcp-tool-id={event.toolId}
      data-mcp-status={event.status}
      role="status"
      aria-label={`Externes MCP ${event.toolId}: ${statusLabel(event.status)}`}
    >
      <div className="flex items-center gap-2">
        {statusIcon(event.status)}
        <Plugs size={14} weight="regular" aria-hidden className="text-primary" />
        <span className="font-medium text-foreground">{clientLabel}</span>
        <Badge variant="outline" className="ml-auto font-mono text-[10px]">
          MCP · {event.toolId}
        </Badge>
      </div>
      <p className="mt-1 text-muted-foreground">
        Status: {statusLabel(event.status)}
        {event.summary ? ` · ${event.summary}` : ''}
      </p>
      {event.errorCode ? (
        <p className="mt-1 font-mono text-[11px] text-destructive">{event.errorCode}</p>
      ) : null}
      <p className="mt-1 text-[10px] text-muted-foreground">
        {event.transport} · {event.startedAt}
        {event.durationMs != null ? ` · ${event.durationMs} ms` : ''}
      </p>
    </div>
  );
}
