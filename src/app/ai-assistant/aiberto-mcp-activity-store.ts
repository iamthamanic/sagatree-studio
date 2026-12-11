/**
 * aiberto-mcp-activity-store — client mirror of external MCP activity for UI/mascot.
 * Location: src/app/ai-assistant/aiberto-mcp-activity-store.ts
 *
 * Does not invent chat messages. Consumes host SSE/API events only.
 */
import type { AibertoMcpActivityDto } from '../../infrastructure/ai/aiberto-mcp-service';

type Listener = () => void;

let events: AibertoMcpActivityDto[] = [];
let activeExternalOps = 0;
const listeners = new Set<Listener>();

function emit(): void {
  for (const listener of listeners) listener();
}

export function getAibertoMcpActivityEvents(): readonly AibertoMcpActivityDto[] {
  return events;
}

export function getAibertoMcpActiveExternalOps(): number {
  return activeExternalOps;
}

export function subscribeAibertoMcpActivity(listener: Listener): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function replaceAibertoMcpActivity(
  next: readonly AibertoMcpActivityDto[],
  activeOps: number,
): void {
  events = [...next];
  activeExternalOps = Math.max(0, activeOps);
  emit();
}

export function upsertAibertoMcpActivityEvent(event: AibertoMcpActivityDto): void {
  const idx = events.findIndex((e) => e.eventId === event.eventId);
  if (idx >= 0) {
    const copy = [...events];
    copy[idx] = event;
    events = copy;
  } else {
    events = [event, ...events].slice(0, 80);
  }
  const running = events.filter((e) => e.status === 'running' || e.status === 'awaiting_approval');
  activeExternalOps = new Set(running.map((e) => e.runId)).size;
  emit();
}

export function setAibertoMcpActiveExternalOps(count: number): void {
  activeExternalOps = Math.max(0, count);
  emit();
}
