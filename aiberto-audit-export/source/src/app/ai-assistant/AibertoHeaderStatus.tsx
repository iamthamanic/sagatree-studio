/**
 * AibertoHeaderStatus — compact title + clickable session popover (provider/model/context).
 * Location: src/app/ai-assistant/AibertoHeaderStatus.tsx
 */
import { useEffect, useState } from 'react';
import { CaretDown } from '@phosphor-icons/react';
import { AIBERTO_LLM_PROVIDERS } from '../../domains/ai-providers';
import { aiProviderCredentialsService } from '../../infrastructure/ai/ai-provider-credentials-service';
import { ollamaSettingsService } from '../../infrastructure/ai/ollama-settings-service';
import { Popover, PopoverContent, PopoverTrigger } from '../../shared/ui/popover';
import {
  contextFillRatio,
  estimateModelContextWindow,
  formatTokenCount,
  getAibertoSessionMetrics,
  providerLabelDe,
  setAibertoSessionProvider,
  subscribeAibertoSessionMetrics,
  type AibertoSessionMetrics,
} from './aiberto-session-metrics';

function useSessionMetrics(): AibertoSessionMetrics {
  const [m, setM] = useState(getAibertoSessionMetrics);
  useEffect(() => subscribeAibertoSessionMetrics(() => setM(getAibertoSessionMetrics())), []);
  return m;
}

const DEFAULT_MODELS: Record<string, string> = {
  openai: 'gpt-4o-mini',
  anthropic: 'claude-sonnet-4-20250514',
  gemini: 'gemini-2.5-flash',
  grok: 'grok-3',
};

async function hydrateFromOrganize(): Promise<void> {
  try {
    const [credentials, ollama] = await Promise.all([
      aiProviderCredentialsService.list('text').catch(() => []),
      ollamaSettingsService.get().catch(() => null),
    ]);

    for (const definition of AIBERTO_LLM_PROVIDERS) {
      if (definition.id === 'ollama') {
        const configured = ollama?.source === 'user';
        const model = ollama?.model?.trim() || '';
        if (configured && model) {
          setAibertoSessionProvider('ollama', model, {
            contextWindow: estimateModelContextWindow(model, 'ollama'),
            resolved: true,
          });
          return;
        }
        continue;
      }
      const row = credentials.find((c) => c.providerId === definition.id);
      if (!row?.configured) continue;
      const model = row.meta.model?.trim() || DEFAULT_MODELS[definition.id] || '';
      if (!model) continue;
      setAibertoSessionProvider(definition.id, model, {
        contextWindow: estimateModelContextWindow(model, definition.id),
        resolved: true,
      });
      return;
    }

    if (!getAibertoSessionMetrics().resolved) {
      setAibertoSessionProvider(null, null, { resolved: true });
    }
  } catch {
    if (!getAibertoSessionMetrics().resolved) {
      setAibertoSessionProvider(null, null, { resolved: true });
    }
  }
}

export function AibertoHeaderStatus({ className = '' }: { readonly className?: string }) {
  const metrics = useSessionMetrics();
  const fill = contextFillRatio(metrics);
  const fillPct = Math.round(fill * 100);
  const provider = providerLabelDe(metrics.provider);
  const model = metrics.model?.trim() || '';
  const connected = Boolean(metrics.provider && metrics.model);
  const loading = !metrics.resolved;
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (getAibertoSessionMetrics().resolved && getAibertoSessionMetrics().provider) return;
    void hydrateFromOrganize();
  }, []);

  const summary = loading
    ? 'Lädt…'
    : connected
      ? `${provider} · ${model}`
      : 'Nicht verbunden';

  return (
    <div
      className={`flex min-w-0 flex-1 items-center gap-2 ${className}`.trim()}
      data-aiberto-header-status
      data-aiberto-provider={metrics.provider ?? 'none'}
    >
      <span className="shrink-0 text-sm font-semibold tracking-tight text-foreground">Aiberto</span>
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <button
            type="button"
            className="inline-flex h-8 max-w-full min-w-0 items-center gap-1 rounded-full border border-border/70 bg-muted/40 px-2.5 text-left text-[11px] font-medium text-muted-foreground transition-colors hover:border-primary/40 hover:bg-primary/10 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            aria-label="KI-Status und Kontextfenster anzeigen"
            data-aiberto-status-trigger
          >
            <span
              className={`size-1.5 shrink-0 rounded-full ${
                connected ? 'bg-primary shadow-[0_0_6px_currentColor] text-primary' : 'bg-amber-500'
              }`}
              aria-hidden
            />
            <span className="min-w-0 truncate">{summary}</span>
            <CaretDown size={12} weight="bold" className="shrink-0 opacity-60" aria-hidden />
          </button>
        </PopoverTrigger>
        <PopoverContent
          align="start"
          className="z-[80] w-72 space-y-3 p-3"
          data-aiberto-status-popover
        >
          <div>
            <p className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
              Provider
            </p>
            <p className="text-sm font-medium text-foreground">
              {loading ? 'Lädt…' : connected ? provider : 'Nicht verbunden'}
            </p>
          </div>
          <div>
            <p className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
              Modell
            </p>
            <p className="font-mono text-sm text-foreground">{connected ? model : '—'}</p>
          </div>
          <div className="space-y-1.5">
            <div className="flex items-baseline justify-between gap-2">
              <p className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
                Kontextfenster
              </p>
              <p className="font-mono text-[11px] tabular-nums text-muted-foreground">
                {formatTokenCount(metrics.tokensUsed)}/{formatTokenCount(metrics.contextWindow)}
                <span className="ml-1 opacity-70">(~{fillPct}%)</span>
              </p>
            </div>
            <div
              className="h-2 overflow-hidden rounded-full bg-muted ring-1 ring-inset ring-border/60"
              role="progressbar"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={fillPct}
              aria-label={`Kontextfenster etwa ${fillPct} Prozent belegt`}
            >
              <div
                className="h-full rounded-full bg-gradient-to-r from-primary/80 to-primary transition-[width] duration-300"
                style={{ width: `${fillPct}%` }}
                data-aiberto-context-fill
              />
            </div>
            <p className="text-[10px] text-muted-foreground">
              Session-Schätzung · Modellfenster {metrics.contextWindow.toLocaleString('de-DE')} Token
            </p>
          </div>
        </PopoverContent>
      </Popover>
    </div>
  );
}
