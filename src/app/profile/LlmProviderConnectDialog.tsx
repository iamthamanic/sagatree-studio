/**
 * LlmProviderConnectDialog — store an API key (or custom URL+key) for Aiberto.
 * No Abo / OAuth / Setup-Token UI. Location: src/app/profile/LlmProviderConnectDialog.tsx
 */
import { useEffect, useRef, useState } from 'react';
import { Button } from '../../shared/ui/button';
import { Input } from '../../shared/ui/input';
import { Label } from '../../shared/ui/label';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '../../shared/ui/dialog';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '../../shared/ui/select';
import type {
  AibertoLlmAuthMethod,
  AibertoLlmProviderDefinition,
  AibertoLlmProviderId,
  AiProviderCredentialView,
} from '../../domains/ai-providers';
import { aiProviderCredentialsService } from '../../infrastructure/ai/ai-provider-credentials-service';
import { useLocale } from '../../lib/i18n';
import { toast } from 'sonner';
import { CircleNotch, FloppyDisk, MagnifyingGlass } from '@phosphor-icons/react';

type T = ReturnType<typeof useLocale>['t'];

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

export type LlmProviderConnectDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  definition: AibertoLlmProviderDefinition | null;
  existing: AiProviderCredentialView | null;
  onSaved: (provider: AiProviderCredentialView) => void;
};

function resolveMethod(def: AibertoLlmProviderDefinition): AibertoLlmAuthMethod {
  return def.primaryAuth === 'openai_compatible' ? 'openai_compatible' : 'api_key';
}

export function LlmProviderConnectDialog({
  open,
  onOpenChange,
  definition,
  existing,
  onSaved,
}: LlmProviderConnectDialogProps) {
  const { t } = useLocale();
  const [secret, setSecret] = useState('');
  const [baseUrl, setBaseUrl] = useState('');
  const [model, setModel] = useState('');
  const [modelOptions, setModelOptions] = useState<string[]>([]);
  const [modelsBusy, setModelsBusy] = useState(false);
  const [busy, setBusy] = useState(false);
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  useEffect(() => {
    if (!open || !definition) return;
    setSecret('');
    setBaseUrl(existing?.meta.baseUrl ?? '');
    setModel(existing?.meta.model ?? '');
    setModelOptions([]);
    setModelsBusy(false);
    setBusy(false);
  }, [open, definition, existing?.meta.baseUrl, existing?.meta.model, existing?.providerId]);

  if (!definition) return null;

  const method = resolveMethod(definition);
  const displayName =
    definition.id === 'openai-compatible'
      ? t('shellHub.providers.customApiName')
      : definition.displayName;
  const blurb = localizedProviderBlurb(definition.id, t);
  const needsUrl = definition.needsBaseUrl || method === 'openai_compatible';
  const canProbeModels =
    Boolean(secret.trim()) && (!needsUrl || Boolean(baseUrl.trim()));

  async function handleSave() {
    const value = secret.trim();
    if (!value) {
      toast.error(t('workspace.provider.apiKeyMissing'));
      return;
    }
    if (needsUrl && !baseUrl.trim()) {
      toast.error(t('workspace.provider.baseUrlMissing'));
      return;
    }
    setBusy(true);
    try {
      const updated = await aiProviderCredentialsService.upsert(definition.id, value, {
        authKind: method,
        ...(needsUrl ? { baseUrl: baseUrl.trim() } : {}),
        ...(model.trim() ? { model: model.trim() } : {}),
      });
      if (!mounted.current) return;
      onSaved(updated);
      toast.success(
        existing?.configured
          ? t('workspace.provider.updated', { name: displayName })
          : t('workspace.provider.connected', { name: displayName }),
      );
      onOpenChange(false);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t('workspace.provider.connectFailed'));
    } finally {
      if (mounted.current) setBusy(false);
    }
  }

  async function handleCheckModels() {
    if (!canProbeModels) {
      toast.error(
        needsUrl
          ? t('workspace.provider.probeModelsMissingUrl')
          : t('workspace.provider.probeModelsMissingKey'),
      );
      return;
    }
    setModelsBusy(true);
    try {
      const models = await aiProviderCredentialsService.listModels(definition.id, secret.trim(), {
        ...(needsUrl ? { baseUrl: baseUrl.trim() } : {}),
      });
      if (!mounted.current) return;
      setModelOptions(models);
      if (models.length === 0) {
        toast.message(t('workspace.provider.noModelsFound'), {
          description: t('workspace.provider.manualModelHint'),
        });
        return;
      }
      if (model.trim() && !models.includes(model.trim())) {
        setModel(models[0] ?? '');
      } else if (!model.trim()) {
        setModel(models[0] ?? '');
      }
      toast.success(t('workspace.provider.modelsLoaded', { count: models.length }));
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t('workspace.provider.modelsLoadFailed'));
    } finally {
      if (mounted.current) setModelsBusy(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className="z-[90] sm:max-w-lg"
        data-aiberto-llm-connect-dialog
        data-provider={definition.id}
      >
        <DialogHeader>
          <DialogTitle>{t('workspace.provider.title', { name: displayName })}</DialogTitle>
          <DialogDescription>{blurb}</DialogDescription>
        </DialogHeader>

        <div className="space-y-3">
          {needsUrl ? (
            <div className="space-y-1.5">
              <Label htmlFor="llm-base-url">{t('workspace.provider.baseUrlLabel')}</Label>
              <Input
                id="llm-base-url"
                value={baseUrl}
                onChange={(event) => setBaseUrl(event.target.value)}
                placeholder="https://api.example.com/v1"
                className="min-h-11"
                autoComplete="off"
                spellCheck={false}
              />
            </div>
          ) : null}

          <div className="space-y-1.5">
            <Label htmlFor="llm-secret">{t('workspace.provider.apiKeyLabel')}</Label>
            <Input
              id="llm-secret"
              type="password"
              value={secret}
              onChange={(event) => setSecret(event.target.value)}
              placeholder={
                existing?.keyHint
                  ? t('workspace.provider.keyHintPlaceholder', { hint: existing.keyHint })
                  : 'sk-… / Key'
              }
              className="min-h-11 font-mono text-sm"
              autoComplete="off"
              spellCheck={false}
            />
            {definition.docsUrl ? (
              <a
                href={definition.docsUrl}
                target="_blank"
                rel="noreferrer"
                className="text-xs text-primary underline-offset-2 hover:underline"
              >
                {t('workspace.provider.createKeyLink', { name: displayName })}
              </a>
            ) : null}
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <Label htmlFor="llm-model">{t('workspace.provider.modelLabel')}</Label>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-9"
                disabled={modelsBusy || busy || !canProbeModels}
                onClick={() => void handleCheckModels()}
                data-aiberto-llm-check-models
              >
                {modelsBusy ? (
                  <CircleNotch className="size-4 animate-spin" aria-hidden />
                ) : (
                  <MagnifyingGlass className="size-4" aria-hidden />
                )}
                {t('workspace.provider.checkModels')}
              </Button>
            </div>
            {modelOptions.length > 0 ? (
              <Select value={model || undefined} onValueChange={(value) => setModel(value)}>
                <SelectTrigger id="llm-model" className="h-11 w-full" data-aiberto-llm-model-select>
                  <SelectValue placeholder={t('workspace.provider.selectModelPlaceholder')} />
                </SelectTrigger>
                <SelectContent className="z-[100] max-h-72">
                  {modelOptions.map((id) => (
                    <SelectItem key={id} value={id}>
                      {id}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            ) : (
              <Input
                id="llm-model"
                value={model}
                onChange={(event) => setModel(event.target.value)}
                placeholder={t('workspace.provider.modelPlaceholder')}
                className="min-h-11"
                autoComplete="off"
                spellCheck={false}
              />
            )}
          </div>

          <Button
            type="button"
            className="h-11 w-full"
            disabled={busy}
            onClick={() => void handleSave()}
            data-aiberto-llm-save
          >
            {busy ? (
              <CircleNotch className="size-4 animate-spin" aria-hidden />
            ) : (
              <FloppyDisk className="size-4" aria-hidden />
            )}
            {t('workspace.provider.save')}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
