/**
 * AiConnectionChoice — Aiberto in the app vs external chat via MCP.
 * Location: src/app/profile/AiConnectionChoice.tsx
 */
import { useEffect, useState } from 'react';
import { PlugsConnected, Sparkle } from '@phosphor-icons/react';
import {
  AI_ROUTE_EVENT,
  readAiRoute,
  writeAiRoute,
  type AiRoute,
} from '../ai-assistant/ai-route-preference';

const MCP_STEPS = [
  'Aiberto bekommt hier keine KI. Er bleibt in der App still.',
  'Öffne ChatGPT, Claude oder ein anderes Programm, das MCP kann.',
  'Verbinde dort SagaTree. Das Programm stellt die Fragen. SagaTree gibt Regeln und deine Figuren zurück.',
] as const;

function routeButtonClass(selected: boolean): string {
  return [
    'flex min-h-11 w-full flex-col items-start gap-1 rounded-lg border p-3 text-left',
    'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary',
    selected
      ? 'border-primary bg-primary/10'
      : 'border-foreground/15 bg-card hover:border-accent',
  ].join(' ');
}

export function AiConnectionChoice() {
  const [route, setRoute] = useState<AiRoute>(() => readAiRoute());

  useEffect(() => {
    const sync = () => setRoute(readAiRoute());
    window.addEventListener(AI_ROUTE_EVENT, sync);
    window.addEventListener('storage', sync);
    return () => {
      window.removeEventListener(AI_ROUTE_EVENT, sync);
      window.removeEventListener('storage', sync);
    };
  }, []);

  function choose(next: AiRoute) {
    writeAiRoute(next);
    setRoute(next);
  }

  return (
    <section className="space-y-3" data-ai-connection-choice aria-label="KI-Weg">
      <div className="grid gap-2 sm:grid-cols-2">
        <button
          type="button"
          className={routeButtonClass(route === 'aiberto')}
          aria-pressed={route === 'aiberto'}
          onClick={() => choose('aiberto')}
          data-ai-route="aiberto"
        >
          <span className="flex items-center gap-2 text-sm font-medium">
            <Sparkle className="size-4 text-primary" aria-hidden="true" />
            Aiberto in der App
          </span>
          <span className="text-xs leading-snug text-muted-foreground">
            Ollama oder API-Key. Aiberto antwortet hier. Ein Chat-Abo zahlt das nicht.
          </span>
        </button>
        <button
          type="button"
          className={routeButtonClass(route === 'external')}
          aria-pressed={route === 'external'}
          onClick={() => choose('external')}
          data-ai-route="external"
        >
          <span className="flex items-center gap-2 text-sm font-medium">
            <PlugsConnected className="size-4 text-primary" aria-hidden="true" />
            Extern per MCP
          </span>
          <span className="text-xs leading-snug text-muted-foreground">
            ChatGPT oder Claude bleibt die KI. SagaTree liefert die Inhalte.
          </span>
        </button>
      </div>

      {route === 'aiberto' ? (
        <p className="text-sm text-muted-foreground" data-ai-route-aiberto-note>
          Die Karten darunter sind nur API-Keys und Ollama — kein Abo-Login. Wer sein
          Chat-Abo nutzen will, wählt „Extern per MCP“.
        </p>
      ) : (
        <div
          className="space-y-3 rounded-lg border border-foreground/10 bg-muted/20 p-3 sm:p-4"
          data-ai-route-mcp
        >
          <p className="text-sm font-medium text-foreground">So funktioniert der externe Weg</p>
          <ol className="space-y-3">
            {MCP_STEPS.map((step, index) => (
              <li key={step} className="flex items-start gap-3">
                <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-primary/15 text-xs font-medium text-primary">
                  {index + 1}
                </span>
                <p className="pt-0.5 text-sm leading-snug text-foreground">{step}</p>
              </li>
            ))}
          </ol>
          <p className="text-xs leading-snug text-muted-foreground">
            Die MCP-Schnittstelle von SagaTree ist noch nicht angeschlossen. Bis dahin
            spricht nur Aiberto, und nur mit Ollama oder einem API-Key.
          </p>
        </div>
      )}
    </section>
  );
}
