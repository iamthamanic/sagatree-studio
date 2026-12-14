/**
 * ai-route-preference — which door the user picked for AI (local only, no secrets).
 * Location: src/app/ai-assistant/ai-route-preference.ts
 *
 * `aiberto` feeds the in-app companion via Ollama or an API key.
 * `external` means another app (ChatGPT, Claude, …) talks to SagaTree over MCP.
 */

export const AI_ROUTE_KEY = 'sagatree-ai-route';
export const AI_ROUTE_EVENT = 'sagatree-ai-route';

export type AiRoute = 'aiberto' | 'external';

export function parseAiRoute(value: string | null): AiRoute {
  return value === 'external' ? 'external' : 'aiberto';
}

export function readAiRoute(): AiRoute {
  try {
    return parseAiRoute(localStorage.getItem(AI_ROUTE_KEY));
  } catch {
    return 'aiberto';
  }
}

export function writeAiRoute(route: AiRoute): void {
  try {
    localStorage.setItem(AI_ROUTE_KEY, route);
  } catch {
    /* private mode / blocked storage */
  }
  window.dispatchEvent(new Event(AI_ROUTE_EVENT));
}
