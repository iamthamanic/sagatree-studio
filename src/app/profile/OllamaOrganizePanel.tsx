/**
 * OllamaOrganizePanel — Settings → AI → Organize: Aiberto via API-Key / Ollama, or MCP outside.
 * Location: src/app/profile/OllamaOrganizePanel.tsx
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AIBERTO_LLM_PROVIDERS,
  authMethodLabelDe,
  getAibertoLlmProvider,
  type AibertoLlmProviderDefinition,
  type AibertoLlmProviderId,
  type AiProviderCredentialView,
  type OllamaSettingsView,
} from '../../domains/ai-providers';
import { aiProviderCredentialsService } from '../../infrastructure/ai/ai-provider-credentials-service';
import { ollamaSettingsService } from '../../infrastructure/ai/ollama-settings-service';
import { resetAibertoHardwareProbeCache } from '../../infrastructure/ai/aiberto-hardware-probe';
import {
  ProviderChip,
  ProviderListCard,
  ProviderListLoading,
  ProviderListSearch,
  ProviderListShell,
  type ProviderListCardMeta,
} from './AiProviderListUx';
import { useProviderListSearch } from './useProviderListSearch';
import { OllamaOrganizeEditDialog } from './OllamaOrganizeEditDialog';
import { LlmProviderConnectDialog } from './LlmProviderConnectDialog';
import { AiConnectionChoice } from './AiConnectionChoice';
import {
  AI_ROUTE_EVENT,
  AibertoHardwareDiagnosticCard,
  readAiRoute,
  type AiRoute,
} from '../ai-assistant';
import { toast } from 'sonner';

interface OrganizeProviderRow {
  id: AibertoLlmProviderId;
  displayName: string;
  configured: boolean;
  chips: string[];
  meta: ProviderListCardMeta[];
  searchable: string;
  definition: AibertoLlmProviderDefinition;
  credential: AiProviderCredentialView | null;
}

function buildRows(
  credentials: AiProviderCredentialView[],
  ollama: OllamaSettingsView | null,
): OrganizeProviderRow[] {
  const byId = new Map(credentials.map((row) => [row.providerId, row]));
  return AIBERTO_LLM_PROVIDERS.map((definition) => {
    if (definition.id === 'ollama') {
      const configured = ollama?.source === 'user';
      const modeLabel = ollama?.useCloud ? 'Cloud' : 'Lokal';
      const model = ollama?.model.trim() || null;
      const keyHint = ollama?.hasApiKey ? ollama.keyHint : null;
      const endpoint = ollama?.baseUrl.trim() || '—';
      return {
        id: definition.id,
        displayName: definition.displayName,
        configured: Boolean(configured),
        chips: [modeLabel, 'Aiberto'],
        meta: [
          { label: 'Endpoint', value: endpoint },
          { label: 'Modell', value: model, empty: 'Kein Modell gewählt' },
          {
            label: 'API-Key',
            value: keyHint,
            empty: modeLabel === 'Cloud' ? 'Fehlt' : 'Optional / keiner',
          },
        ],
        searchable: [
          definition.id,
          definition.displayName,
          'aiberto',
          'llm',
          modeLabel,
          endpoint,
          model ?? '',
          keyHint ?? '',
          configured ? 'verbunden' : 'nicht konfiguriert',
        ].join(' '),
        definition,
        credential: null,
      };
    }

    const credential = byId.get(definition.id) ?? null;
    return {
      id: definition.id,
      displayName: definition.displayName,
      configured: Boolean(credential?.configured),
      chips: [authMethodLabelDe(definition.primaryAuth), 'Aiberto'],
      meta: [
        {
          label: 'API-Key',
          value: credential?.keyHint ?? null,
          empty: 'Nicht hinterlegt',
        },
        {
          label: 'Modell',
          value: credential?.meta.model ?? null,
          empty: '—',
        },
        ...(definition.needsBaseUrl
          ? [
              {
                label: 'URL',
                value: credential?.meta.baseUrl ?? null,
                empty: '—',
              } satisfies ProviderListCardMeta,
            ]
          : []),
      ],
      searchable: [
        definition.id,
        definition.displayName,
        definition.blurbDe,
        'aiberto',
        'api-key',
        credential?.configured ? 'verbunden' : 'nicht konfiguriert',
        credential?.keyHint ?? '',
        credential?.meta.model ?? '',
        credential?.meta.baseUrl ?? '',
      ].join(' '),
      definition,
      credential,
    };
  });
}

export function OllamaOrganizePanel() {
  const [credentials, setCredentials] = useState<AiProviderCredentialView[]>([]);
  const [ollama, setOllama] = useState<OllamaSettingsView | null>(null);
  const [loading, setLoading] = useState(true);
  const [editOllama, setEditOllama] = useState(false);
  const [editLlmId, setEditLlmId] = useState<AibertoLlmProviderId | null>(null);
  const [route, setRoute] = useState<AiRoute>(() => readAiRoute());
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  useEffect(() => {
    const sync = () => setRoute(readAiRoute());
    window.addEventListener(AI_ROUTE_EVENT, sync);
    window.addEventListener('storage', sync);
    return () => {
      window.removeEventListener(AI_ROUTE_EVENT, sync);
      window.removeEventListener('storage', sync);
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    void (async () => {
      try {
        const [textProviders, ollamaSettings] = await Promise.all([
          aiProviderCredentialsService.list('text'),
          ollamaSettingsService.get(),
        ]);
        if (cancelled || !mounted.current) return;
        setCredentials(textProviders);
        setOllama(ollamaSettings);
      } catch (error) {
        if (!cancelled) {
          toast.error(
            error instanceof Error
              ? error.message
              : 'Aiberto-Provider konnten nicht geladen werden.',
          );
        }
      } finally {
        if (!cancelled && mounted.current) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const providers = useMemo(() => buildRows(credentials, ollama), [credentials, ollama]);
  const { query, setQuery, filtered } = useProviderListSearch(providers);
  const editDefinition = editLlmId ? getAibertoLlmProvider(editLlmId) : null;
  const editCredential =
    editLlmId && editLlmId !== 'ollama'
      ? credentials.find((row) => row.providerId === editLlmId) ?? null
      : null;

  if (loading) {
    return <ProviderListLoading label="Aiberto-KI-Provider werden geladen…" />;
  }

  return (
    <div className="space-y-3" data-ollama-organize-panel data-aiberto-organize-panel>
      <AibertoHardwareDiagnosticCard />
      <AiConnectionChoice />

      {route === 'external' ? null : (
        <>
          <ProviderListSearch
            id="organize-provider-search"
            value={query}
            onChange={setQuery}
          />

          <ProviderListShell empty={filtered.length === 0}>
            {filtered.map((row) => (
              <ProviderListCard
                key={row.id}
                id={row.id}
                displayName={row.displayName}
                configured={row.configured}
                chips={
                  <>
                    {row.chips.map((chip) => (
                      <ProviderChip key={chip}>{chip}</ProviderChip>
                    ))}
                  </>
                }
                meta={row.meta}
                onEdit={() => {
                  if (row.id === 'ollama') setEditOllama(true);
                  else setEditLlmId(row.id);
                }}
              />
            ))}
          </ProviderListShell>
        </>
      )}

      {ollama ? (
        <OllamaOrganizeEditDialog
          open={editOllama}
          onOpenChange={setEditOllama}
          initial={ollama}
          onSaved={(next) => {
            resetAibertoHardwareProbeCache();
            setOllama(next);
          }}
        />
      ) : null}

      <LlmProviderConnectDialog
        open={Boolean(editDefinition && editLlmId && editLlmId !== 'ollama')}
        onOpenChange={(next) => {
          if (!next) setEditLlmId(null);
        }}
        definition={editDefinition && editLlmId !== 'ollama' ? editDefinition : null}
        existing={editCredential}
        onSaved={(provider) => {
          resetAibertoHardwareProbeCache();
          setCredentials((prev) => {
            const without = prev.filter((row) => row.providerId !== provider.providerId);
            return [...without, provider];
          });
          setEditLlmId(null);
        }}
      />
    </div>
  );
}
