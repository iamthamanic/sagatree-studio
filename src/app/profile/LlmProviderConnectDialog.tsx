/**
 * LlmProviderConnectDialog — Connect ChatGPT/Claude/Gemini/Custom via Abo or API-Key.
 * Hermes/OpenClaw-style subscription paths + classic BYOK. Secrets stay on the host.
 * Location: src/app/profile/LlmProviderConnectDialog.tsx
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
  authMethodLabelDe,
  type AibertoLlmAuthMethod,
  type AibertoLlmProviderDefinition,
  type AiProviderCredentialView,
} from '../../domains/ai-providers';
import { aiProviderCredentialsService } from '../../infrastructure/ai/ai-provider-credentials-service';
import { toast } from 'sonner';
import { CircleNotch, FloppyDisk, Key, SignIn } from '@phosphor-icons/react';

export type LlmProviderConnectDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  definition: AibertoLlmProviderDefinition | null;
  existing: AiProviderCredentialView | null;
  onSaved: (provider: AiProviderCredentialView) => void;
};

function defaultMethod(def: AibertoLlmProviderDefinition): AibertoLlmAuthMethod {
  return def.primaryAuth;
}

export function LlmProviderConnectDialog({
  open,
  onOpenChange,
  definition,
  existing,
  onSaved,
}: LlmProviderConnectDialogProps) {
  const [method, setMethod] = useState<AibertoLlmAuthMethod>('api_key');
  const [secret, setSecret] = useState('');
  const [baseUrl, setBaseUrl] = useState('');
  const [model, setModel] = useState('');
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
    setMethod(defaultMethod(definition));
    setSecret('');
    setBaseUrl(existing?.meta.baseUrl ?? '');
    setModel(existing?.meta.model ?? '');
    setBusy(false);
  }, [open, definition, existing?.meta.baseUrl, existing?.meta.model, existing?.providerId]);

  if (!definition) return null;

  const needsUrl = definition.needsBaseUrl || method === 'openai_compatible';
  const isSubscription =
    method === 'oauth_subscription' || method === 'setup_token' || method === 'cli_reuse';

  async function handleSave() {
    const value = secret.trim();
    if (!value) {
      toast.error(
        method === 'setup_token'
          ? 'Bitte das Setup-Token einfügen (claude setup-token).'
          : method === 'oauth_subscription'
            ? 'OAuth-Client fehlt noch auf dem Host — nutze API-Key oder Setup-Token.'
            : 'Bitte Secret / API-Key eingeben.',
      );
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

  function handleOAuthStart() {
    // Host OAuth client registration (SIWC / Codex) is env-gated — fail closed with guidance.
    toast.message('Abo-Login', {
      description:
        'ChatGPT-Abo braucht SAGATREE_OPENAI_OAUTH_CLIENT_ID auf dem Host (wie OpenClaw SIWC/Codex). Bis dahin: API-Key. Claude: Setup-Token aus `claude setup-token`.',
    });
    if (definition.id === 'anthropic') {
      setMethod('setup_token');
    } else {
      setMethod('api_key');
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

        <div className="flex flex-wrap gap-2">
          {definition.supportedAuth.map((id) => (
            <Button
              key={id}
              type="button"
              size="sm"
              variant={method === id ? 'default' : 'outline'}
              className="h-9"
              onClick={() => setMethod(id)}
              data-auth-method={id}
            >
              {authMethodLabelDe(id)}
            </Button>
          ))}
        </div>

        {method === 'oauth_subscription' ? (
          <div className="space-y-3 rounded-lg border border-foreground/10 bg-muted/20 p-3">
            <p className="text-sm text-muted-foreground">
              Abo-Login wie bei Hermes/OpenClaw: Browser-OAuth (ChatGPT SIWC/Codex) bzw. Google
              OAuth. Der Host speichert Refresh-Tokens verschlüsselt.
            </p>
            <Button
              type="button"
              className="h-11 w-full"
              onClick={handleOAuthStart}
              data-aiberto-oauth-start
            >
              <SignIn className="size-4" aria-hidden />
              Mit {definition.shortLabel}-Abo anmelden
            </Button>
            <p className="text-xs text-muted-foreground">
              Noch kein OAuth-Client konfiguriert? Wechsle auf API-Key oder (Claude) Setup-Token.
            </p>
          </div>
        ) : null}

        {method === 'cli_reuse' ? (
          <p className="text-sm text-muted-foreground">
            Self-Host: Claude Code muss auf dem Host eingeloggt sein. Bis der CLI-Bridge-Pfad live
            ist, nutze Setup-Token.
          </p>
        ) : null}

        {method === 'setup_token' || method === 'api_key' || method === 'openai_compatible' ? (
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
              <Label htmlFor="llm-secret">
                {method === 'setup_token' ? 'Setup-Token *' : 'API-Key / Secret *'}
              </Label>
              <Input
                id="llm-secret"
                type="password"
                value={secret}
                onChange={(event) => setSecret(event.target.value)}
                placeholder={
                  method === 'setup_token'
                    ? 'Ausgabe von: claude setup-token'
                    : existing?.keyHint
                      ? `Hinterlegt: ${existing.keyHint}`
                      : 'sk-… / Token'
                }
                className="min-h-11 font-mono text-sm"
                autoComplete="off"
                spellCheck={false}
              />
              {method === 'setup_token' ? (
                <p className="text-xs text-muted-foreground">
                  Auf einem Rechner mit Claude Code: <code>claude setup-token</code> ausführen und
                  hier einfügen (Abo-Nutzung wie OpenClaw).
                </p>
              ) : null}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="llm-model">Modell (optional)</Label>
              <Input
                id="llm-model"
                value={model}
                onChange={(event) => setModel(event.target.value)}
                placeholder="z. B. gpt-4.1-mini / claude-sonnet-4 / gemini-2.0-flash"
                className="min-h-11"
                autoComplete="off"
                spellCheck={false}
              />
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
              ) : isSubscription ? (
                <Key className="size-4" aria-hidden />
              ) : (
                <FloppyDisk className="size-4" aria-hidden />
              )}
              Speichern
            </Button>
          </div>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
