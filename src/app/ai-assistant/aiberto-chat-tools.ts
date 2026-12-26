/**
 * aiberto-chat-tools — Imperative helpers for running rulebook.search and app.navigate tools.
 */
import type { Dispatch, SetStateAction } from 'react';
import type { invokeAibertoTool } from '../../infrastructure/ai/aiberto-tools-service';
import type {
  AibertoToolActivity,
  AibertoToolActivityStatus,
} from './AibertoToolActivityCard';
import { setAibertoMotionMode } from './mascot/aiberto-runtime';
import { applyClientNavigate, newId, type ChatMessage } from './aiberto-chat-helpers';

export async function executeAibertoToolSearch({
  query,
  invokeTool,
  setActivities,
  setMessages,
  setBanner,
  setBusy,
}: {
  readonly query: string;
  readonly invokeTool: typeof invokeAibertoTool;
  readonly setActivities: Dispatch<SetStateAction<AibertoToolActivity[]>>;
  readonly setMessages: Dispatch<SetStateAction<ChatMessage[]>>;
  readonly setBanner: Dispatch<SetStateAction<string | null>>;
  readonly setBusy: Dispatch<SetStateAction<boolean>>;
}): Promise<void> {
  const activityId = newId();
  const pendingSearch: AibertoToolActivity = {
    id: activityId,
    toolId: 'rulebook.search',
    labelDe: 'Regelbuch suchen',
    status: 'pending',
  };
  setActivities((prev) => [pendingSearch, ...prev].slice(0, 12));
  setBusy(true);
  setAibertoMotionMode('working');
  const result = await invokeTool('rulebook.search', { query, limit: 5 });
  if (result.status === 'ok') {
    const hits =
      result.data &&
      typeof result.data === 'object' &&
      result.data !== null &&
      'hits' in result.data &&
      Array.isArray((result.data as { hits: unknown }).hits)
        ? (result.data as { hits: readonly { sectionId?: string; title?: string }[] }).hits
        : [];
    setActivities((prev) =>
      prev.map((a) =>
        a.id === activityId
          ? {
              ...a,
              status: 'ok' satisfies AibertoToolActivityStatus,
              detail: `${hits.length} Treffer`,
            }
          : a,
      ),
    );
    setMessages((prev) => [
      ...prev,
      {
        id: newId(),
        role: 'system',
        text:
          hits.length > 0
            ? `Tool rulebook.search: ${hits
                .slice(0, 5)
                .map((h) => h.title || h.sectionId || '?')
                .join(' · ')}`
            : 'Tool rulebook.search: keine Treffer.',
      },
    ]);
  } else {
    const denied = result.status === 'error' && result.code === 'FORBIDDEN';
    const nextStatus: AibertoToolActivityStatus = denied ? 'denied' : 'error';
    setActivities((prev) =>
      prev.map((a) =>
        a.id === activityId
          ? {
              ...a,
              status: nextStatus,
              detail: result.message,
            }
          : a,
      ),
    );
    setBanner(result.message);
    setAibertoMotionMode('error');
    setBusy(false);
    return;
  }
  setAibertoMotionMode('success');
  setBusy(false);
}

export async function executeAibertoToolNavigate({
  route,
  invokeTool,
  navigateToPath,
  setActivities,
  setBanner,
  setBusy,
}: {
  readonly route: string;
  readonly invokeTool: typeof invokeAibertoTool;
  readonly navigateToPath: (path: string) => void;
  readonly setActivities: Dispatch<SetStateAction<AibertoToolActivity[]>>;
  readonly setBanner: Dispatch<SetStateAction<string | null>>;
  readonly setBusy: Dispatch<SetStateAction<boolean>>;
}): Promise<void> {
  const activityId = newId();
  const pendingNav: AibertoToolActivity = {
    id: activityId,
    toolId: 'app.navigate',
    labelDe: 'Navigieren',
    status: 'pending',
  };
  setActivities((prev) => [pendingNav, ...prev].slice(0, 12));
  setBusy(true);
  setAibertoMotionMode('working');
  const result = await invokeTool('app.navigate', { route });
  if (result.status === 'ok' && result.clientAction) {
    setActivities((prev) =>
      prev.map((a) =>
        a.id === activityId
          ? {
              ...a,
              status: 'ok' satisfies AibertoToolActivityStatus,
              detail: result.clientAction?.path,
            }
          : a,
      ),
    );
    applyClientNavigate(result.clientAction.path, navigateToPath);
    setAibertoMotionMode('success');
  } else {
    setActivities((prev) =>
      prev.map((a) =>
        a.id === activityId
          ? {
              ...a,
              status: 'error' satisfies AibertoToolActivityStatus,
              detail: result.status === 'ok' ? 'Keine ClientAction' : result.message,
            }
          : a,
      ),
    );
    if (result.status !== 'ok') setBanner(result.message);
    setAibertoMotionMode('error');
  }
  setBusy(false);
}
