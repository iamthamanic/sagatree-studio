/**
 * AuenweltProvisionPanel — Terra Cona starter / re-provision UI.
 * Location: src/app/project/AuenweltProvisionPanel.tsx
 *
 * First-run already seeds Terra Cona. This panel re-runs the idempotent provision.
 */
import { useState } from 'react';
import { AUENWELT_JOURNEY, AUENWELT_PACKAGE_ID } from '../../domains/world/auenwelt';
import { projectService } from '../../infrastructure/project/project-service';
import { Button } from '../../shared/ui/button';

export type AuenweltProvisionPanelProps = {
  readonly onProvisioned?: () => void;
};

export function AuenweltProvisionPanel({ onProvisioned }: AuenweltProvisionPanelProps) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const provision = async () => {
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      const result = await projectService.provisionAuenweltTestSaga(false);
      const journey = result.journey.length > 0 ? result.journey.join(' → ') : AUENWELT_JOURNEY.join(' → ');
      setMessage(
        result.created
          ? `Terra Cona angelegt · ${result.projectPublicId || result.projectId} · ${journey}`
          : `Terra Cona bereits vorhanden · ${result.projectPublicId || result.projectId} (idempotent)`,
      );
      onProvisioned?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Terra-Cona-Provision fehlgeschlagen');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="space-y-2 rounded-md border border-border/70 p-3"
      data-auenwelt-provision="v1"
    >
      <h3 className="text-sm font-medium">Terra Cona — Standard-Saga</h3>
      <p className="text-xs text-muted-foreground">
        Standard-Welt und Standard-Saga für neue Sitzungen. Dornhain bleibt nur für Golden Reset und CI.
      </p>
      <p className="text-xs text-muted-foreground" data-auenwelt-package-id>
        {AUENWELT_PACKAGE_ID} · {AUENWELT_JOURNEY.join(' → ')}
      </p>
      <Button
        type="button"
        size="sm"
        className="min-h-11"
        disabled={busy}
        data-auenwelt-provision-run
        onClick={() => void provision()}
      >
        {busy ? 'Provisioniert…' : 'Terra Cona provisionieren'}
      </Button>
      {message ? (
        <p className="text-xs text-muted-foreground" data-auenwelt-provision-message>
          {message}
        </p>
      ) : null}
      {error ? (
        <p className="text-xs text-destructive" role="alert" data-auenwelt-provision-error>
          {error}
        </p>
      ) : null}
    </div>
  );
}
