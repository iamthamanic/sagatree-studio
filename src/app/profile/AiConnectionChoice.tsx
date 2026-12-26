/**
 * AiConnectionChoice — Aiberto in the app vs external chat via MCP.
 * Location: src/app/profile/AiConnectionChoice.tsx
 */
import { useEffect, useState } from 'react';
import { PlugsConnected, Sparkle } from '@phosphor-icons/react';
import { useLocale } from '../../lib/i18n';
import {
  AI_ROUTE_EVENT,
  readAiRoute,
  writeAiRoute,
  type AiRoute,
} from '../ai-assistant';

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
  const { t } = useLocale();
  const [route, setRoute] = useState<AiRoute>(() => readAiRoute());
  const mcpSteps = [
    { id: 'step1', text: t('shellHub.aiChoice.mcpStep1') },
    { id: 'step2', text: t('shellHub.aiChoice.mcpStep2') },
    { id: 'step3', text: t('shellHub.aiChoice.mcpStep3') },
  ] as const;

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
    <section
      className="space-y-3"
      data-ai-connection-choice
      aria-label={t('shellHub.aiChoice.sectionAria')}
    >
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
            {t('shellHub.aiChoice.inAppTitle')}
          </span>
          <span className="text-xs leading-snug text-muted-foreground">
            {t('shellHub.aiChoice.inAppDesc')}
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
            {t('shellHub.aiChoice.externalTitle')}
          </span>
          <span className="text-xs leading-snug text-muted-foreground">
            {t('shellHub.aiChoice.externalDesc')}
          </span>
        </button>
      </div>

      {route === 'aiberto' ? (
        <p className="text-sm text-muted-foreground" data-ai-route-aiberto-note>
          {t('shellHub.aiChoice.aibertoNote')}
        </p>
      ) : (
        <div
          className="space-y-3 rounded-lg border border-foreground/10 bg-muted/20 p-3 sm:p-4"
          data-ai-route-mcp
        >
          <p className="text-sm font-medium text-foreground">
            {t('shellHub.aiChoice.mcpHeading')}
          </p>
          <ol className="space-y-3">
            {mcpSteps.map((step, index) => (
              <li key={step.id} className="flex items-start gap-3">
                <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-primary/15 text-xs font-medium text-primary">
                  {index + 1}
                </span>
                <p className="pt-0.5 text-sm leading-snug text-foreground">{step.text}</p>
              </li>
            ))}
          </ol>
          <p className="text-xs leading-snug text-muted-foreground">
            {t('shellHub.aiChoice.mcpPendingNote')}
          </p>
        </div>
      )}
    </section>
  );
}
