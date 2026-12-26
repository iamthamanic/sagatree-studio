/**
 * OllamaOrganizePanel — Settings → AI → Organize: Aiberto via API-Key / Ollama, or MCP outside.
 * Location: src/app/profile/OllamaOrganizePanel.tsx
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AIBERTO_LLM_PROVIDERS,
  getAibertoLlmProvider,
  type AibertoLlmAuthMethod,
  type AibertoLlmProviderDefinition,
  type AibertoLlmProviderId,
  type AiProviderCredentialView,
  type OllamaSettingsView,
} from '../../domains/ai-providers';
import { aiProviderCredentialsService } from '../../infrastructure/ai/ai-provider-credentials-service';
import { ollamaSettingsService } from '../../infrastructure/ai/ollama-settings-service';
import { resetAibertoHardwareProbeCache } from '../../infrastructure/ai/aiberto-hardware-probe';
import { useLocale } from '../../lib/i18n';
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

type T = ReturnType<typeof useLocale>['t'];

function localizedProviderName(def: AibertoLlmProviderDefinition, t: T): string {
  return def.id === 'openai-compatible' ? t('shellHub.providers.customApiName') : def.displayName;
}

function localizedAuthMethodLabel(method: AibertoLlmAuthMethod | string, t: T): string {
  return method === 'openai_compatible'
    ? t('shellHub.providers.urlAndKeyLabel')
    : t('shellHub.providers.apiKeyLabel');
}

function localizedProviderBlurb(id: AibertoLlmProviderId, t: T): string {
  switch (id) {
    case 'openai':
      return t('shellHub.providers.blurb.openai');
    case 'anthropic':
      return t('shellHub.providers.blurb.anthropic');
    case 'gemini':
      return t('shellHub.providers.blurb.gemini');
    case 'grok':
      return t('shellHub.providers.blurb.grok');
    case 'openai-compatible':
      return t('shellHub.providers.blurb.openaiCompatible');
    case 'ollama':
      return t('shellHub.providers.blurb.ollama');
  }
}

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
  t: T,
): OrganizeProviderRow[] {
  const byId = new Map(credentials.map((row) => [row.providerId, row]));
  return AIBERTO_LLM_PROVIDERS.map((definition) => {
    const displayName = localizedProviderName(definition, t);
    if (definition.id === 'ollama') {
      const configured = ollama?.source === 'user';
      const isCloud = Boolean(ollama?.useCloud);
      const modeLabel = isCloud
        ? t('shellHub.ollamaEdit.modeCloud')
        : t('shellHub.ollamaEdit.modeLocal');
      const model = ollama?.model.trim() || null;
      const keyHint = ollama?.hasApiKey ? ollama.keyHint : null;
      const endpoint = ollama?.baseUrl.trim() || '—';
      return {
        id: definition.id,
        displayName,
        configured: Boolean(configured),
        chips: [modeLabel, 'Aiberto'],
        meta: [
          { label: t('shellHub.organize.endpointLabel'), value: endpoint },
          {
            label: t('shellHub.ollamaEdit.modelLabel'),
            value: model,
            empty: t('shellHub.organize.noModelSelected'),
          },
          {
            label: t('shellHub.providers.apiKeyLabel'),
            value: keyHint,
            empty: isCloud
              ? t('shellHub.organize.missing')
              : t('shellHub.organize.optionalNone'),
          },
        ],
        searchable: [
          definition.id,
          displayName,
          'aiberto',
          'llm',
          modeLabel,
          endpoint,
          model ?? '',
          keyHint ?? '',
          configured
            ? t('shellHub.providers.searchConnected')
            : t('shellHub.providers.searchNotConfigured'),
        ].join(' '),
        definition,
        credential: null,
      };
    }

    const credential = byId.get(definition.id) ?? null;
    return {
      id: definition.id,
      displayName,
      configured: Boolean(credential?.configured),
      chips: [localizedAuthMethodLabel(definition.primaryAuth, t), 'Aiberto'],
      meta: [
        {
          label: t('shellHub.providers.apiKeyLabel'),
          value: credential?.keyHint ?? null,
          empty: t('shellHub.providers.notSet'),
        },
        {
          label: t('shellHub.ollamaEdit.modelLabel'),
          value: credential?.meta.model ?? null,
          empty: '—',
        },
        ...(definition.needsBaseUrl
          ? [
              {
                label: t('shellHub.organize.urlLabel'),
                value: credential?.meta.baseUrl ?? null,
                empty: '—',
              } satisfies ProviderListCardMeta,
            ]
          : []),
      ],
      searchable: [
        definition.id,
        displayName,
        localizedProviderBlurb(definition.id, t),
        'aiberto',
        'api-key',
        credential?.configured
          ? t('shellHub.providers.searchConnected')
          : t('shellHub.providers.searchNotConfigured'),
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
  const { t } = useLocale();
  const tRef = useRef(t);
  tRef.current = t;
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
            error instanceof Error ? error.message : tRef.current('shellHub.organize.loadError'),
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

  const providers = useMemo(
    () => buildRows(credentials, ollama, t),
    [credentials, ollama, t],
  );
  const { query, setQuery, filtered } = useProviderListSearch(providers);
  const editDefinition = editLlmId ? getAibertoLlmProvider(editLlmId) : null;
  const editCredential =
    editLlmId && editLlmId !== 'ollama'
      ? credentials.find((row) => row.providerId === editLlmId) ?? null
      : null;

  if (loading) {
    return <ProviderListLoading label={t('shellHub.organize.loadingLabel')} />;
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
