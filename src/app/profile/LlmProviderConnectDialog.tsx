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
  AiProviderCredentialView,
} from '../../domains/ai-providers';
import { aiProviderCredentialsService } from '../../infrastructure/ai/ai-provider-credentials-service';
import { toast } from 'sonner';
import { CircleNotch, FloppyDisk, MagnifyingGlass } from '@phosphor-icons/react';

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
  const needsUrl = definition.needsBaseUrl || method === 'openai_compatible';
  const canProbeModels =
    Boolean(secret.trim()) && (!needsUrl || Boolean(baseUrl.trim()));

  async function handleSave() {
    const value = secret.trim();
    if (!value) {
      toast.error('Bitte einen API-Key eingeben.');
      return;
    }
    if (needsUrl && !baseUrl.trim()) {
      toast.error('Bitte eine Base-URL eingeben.');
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
          ? `${definition.displayName} aktualisiert.`
          : `${definition.displayName} verbunden.`,
      );
      onOpenChange(false);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Verbindung fehlgeschlagen.');
    } finally {
      if (mounted.current) setBusy(false);
    }
  }

  async function handleCheckModels() {
    if (!canProbeModels) {
      toast.error(
        needsUrl
          ? 'Bitte Base-URL und API-Key eingeben, dann Modelle prüfen.'
          : 'Bitte API-Key eingeben, dann Modelle prüfen.',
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
        toast.message('Keine Modelle gefunden', {
          description: 'Du kannst den Modellnamen weiterhin manuell eintragen.',
        });
        return;
      }
      if (model.trim() && !models.includes(model.trim())) {
        setModel(models[0] ?? '');
      } else if (!model.trim()) {
        setModel(models[0] ?? '');
      }
      toast.success(`${models.length} Modelle geladen.`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Modelle konnten nicht geladen werden.');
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
          <DialogTitle>{definition.displayName} verbinden</DialogTitle>
          <DialogDescription>{definition.blurbDe}</DialogDescription>
        </DialogHeader>

        <div className="space-y-3">
          {needsUrl ? (
            <div className="space-y-1.5">
              <Label htmlFor="llm-base-url">Base-URL *</Label>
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
            <Label htmlFor="llm-secret">API-Key *</Label>
            <Input
              id="llm-secret"
              type="password"
              value={secret}
              onChange={(event) => setSecret(event.target.value)}
              placeholder={existing?.keyHint ? `Hinterlegt: ${existing.keyHint}` : 'sk-… / Key'}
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
                Key bei {definition.displayName} erstellen
              </a>
            ) : null}
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <Label htmlFor="llm-model">Modell (optional)</Label>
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
                Modelle prüfen
              </Button>
            </div>
            {modelOptions.length > 0 ? (
              <Select value={model || undefined} onValueChange={(value) => setModel(value)}>
                <SelectTrigger id="llm-model" className="h-11 w-full" data-aiberto-llm-model-select>
                  <SelectValue placeholder="Modell wählen…" />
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
                placeholder="z. B. gpt-4o-mini / claude-sonnet-4 / gemini-2.0-flash"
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
            Speichern
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
