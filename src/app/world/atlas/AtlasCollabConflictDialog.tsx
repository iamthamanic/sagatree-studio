/**
 * AtlasCollabConflictDialog — Explicit conflict resolution UI for concurrent GM edits (#1320).
 * Location: src/app/world/atlas/AtlasCollabConflictDialog.tsx
 *
 * Built on shared Radix Dialog & Button primitives for focus trap, Escape handling, portal,
 * visible Cyan focus rings, Light/Dark WCAG AA contrast, >= 44px touch targets & AU-* safety.
 */
import { useEffect, useId, useState } from 'react';
import { ArrowCounterClockwise, Check, GitMerge, Warning } from '@phosphor-icons/react';
import { Button } from '../../../shared/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '../../../shared/ui/dialog';
import {
  atlasCollabCollectionLabelDe,
  atlasCollabConflictKindLabelDe,
  coercePgBoolean,
  type AtlasCollabConflictItem,
  type AtlasCollabConflictResolution,
  type AtlasCollabMergeResult,
} from '../../../domains/world/atlas';

export type AtlasCollabConflictDialogProps = {
  readonly serverRevision: number;
  readonly localBaseRevision: number;
  readonly mergeResult: AtlasCollabMergeResult;
  readonly saving?: boolean;
  readonly onResolve: (choices: Readonly<Record<string, AtlasCollabConflictResolution>>) => void;
  readonly onReloadServer: () => void;
};

function summarizeValue(item: AtlasCollabConflictItem, val: unknown): string {
  if (val === null || val === undefined) return 'Gelöscht / nicht vorhanden';
  if (typeof val !== 'object') return String(val);
  const rec = val as Record<string, unknown>;
  if (item.collection === 'meta') {
    if (item.entityId === 'layers') {
      const visible = Object.entries(rec)
        .filter(([, v]) => v === true)
        .map(([k]) => k);
      const hidden = Object.entries(rec)
        .filter(([, v]) => v === false)
        .map(([k]) => k);
      return hidden.length > 0
        ? `Ausgeblendet: ${hidden.join(', ')}`
        : `Alle sichtbar (${visible.length})`;
    }
    if (item.entityId === 'layerLocks') {
      const locked = Object.entries(rec)
        .filter(([, v]) => v === true)
        .map(([k]) => k);
      return locked.length > 0 ? `Gesperrt: ${locked.join(', ')}` : 'Keine Sperren';
    }
    if (item.entityId === 'fogOfWar') {
      const revealed = Array.isArray(rec.revealedCells) ? rec.revealedCells.length : null;
      return revealed !== null ? `Fog of War (${revealed} aufgedeckt)` : 'Fog-of-War-Maske geändert';
    }
    if (item.entityId === 'atmosphere') {
      const time = typeof rec.timeOfDay === 'string' ? rec.timeOfDay : 'angepasst';
      const weather = typeof rec.weather === 'string' ? rec.weather : '';
      return weather ? `Atmosphäre: ${time}, ${weather}` : `Atmosphäre: ${time}`;
    }
  }
  const parts: string[] = [];
  if (typeof rec.type === 'string') parts.push(rec.type);
  if (typeof rec.label === 'string') parts.push(rec.label);
  if (typeof rec.material === 'string') parts.push(rec.material);
  if (typeof rec.x === 'number' && typeof rec.y === 'number') {
    parts.push(`(${Math.round(rec.x)}, ${Math.round(rec.y)})`);
  }
  if (typeof rec.x1 === 'number' && typeof rec.y1 === 'number') {
    parts.push(`(${Math.round(rec.x1)}, ${Math.round(rec.y1)})`);
  }
  if (coercePgBoolean(rec.secret, false)) parts.push('GM-geheim');
  return parts.length > 0 ? parts.join(' · ') : 'Geändert';
}

export function AtlasCollabConflictDialog({
  serverRevision,
  localBaseRevision,
  mergeResult,
  saving = false,
  onResolve,
  onReloadServer,
}: AtlasCollabConflictDialogProps) {
  const baseId = useId();
  const [choices, setChoices] = useState<Record<string, AtlasCollabConflictResolution>>(() => {
    const initial: Record<string, AtlasCollabConflictResolution> = {};
    for (const c of mergeResult.conflicts) {
      initial[c.key] = 'remote';
    }
    return initial;
  });

  useEffect(() => {
    setChoices((prev) => {
      const next: Record<string, AtlasCollabConflictResolution> = {};
      for (const c of mergeResult.conflicts) {
        next[c.key] = prev[c.key] ?? 'remote';
      }
      return next;
    });
  }, [mergeResult]);

  const setAll = (value: AtlasCollabConflictResolution) => {
    const next: Record<string, AtlasCollabConflictResolution> = {};
    for (const c of mergeResult.conflicts) {
      next[c.key] = value;
    }
    setChoices(next);
  };

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !saving) onReloadServer();
      }}
    >
      <DialogContent
        className="flex max-h-[min(90dvh,42rem)] w-[calc(100%-1.5rem)] max-w-2xl flex-col gap-0 overflow-hidden p-0"
        data-atlas-collab-conflict-dialog
      >
        <DialogHeader className="border-b border-border px-4 py-3 text-left">
          <div className="flex items-start gap-2.5 pr-8">
            <Warning className="mt-0.5 size-6 shrink-0 text-destructive" aria-hidden />
            <div className="min-w-0 flex-1">
              <DialogTitle className="text-lg font-bold leading-tight">
                Revisionskonflikt lösen
              </DialogTitle>
              <DialogDescription className="mt-1 text-xs leading-relaxed">
                Deine Basis war Revision <span className="font-mono font-semibold">r{localBaseRevision}</span>,
                auf dem Server liegt <span className="font-mono font-semibold">r{serverRevision}</span>.{' '}
                {mergeResult.conflicts.length}{' '}
                {mergeResult.conflicts.length === 1 ? 'Element wurde' : 'Elemente wurden'} gleichzeitig
                unterschiedlich geändert.
                {mergeResult.autoMergedLocalCount + mergeResult.autoMergedRemoteCount > 0 ? (
                  <>
                    {' '}Unabhängige Änderungen ({mergeResult.autoMergedLocalCount} lokal /{' '}
                    {mergeResult.autoMergedRemoteCount} Server) bleiben automatisch erhalten.
                  </>
                ) : null}
              </DialogDescription>
            </div>
          </div>
        </DialogHeader>

        <div className="flex flex-wrap items-center gap-2 border-b border-border/70 bg-background/40 px-4 py-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={saving}
            onClick={() => setAll('local')}
            data-atlas-conflict-all-local
            className="min-h-11 text-xs font-semibold"
          >
            Alle lokal behalten
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={saving}
            onClick={() => setAll('remote')}
            data-atlas-conflict-all-remote
            className="min-h-11 text-xs font-semibold"
          >
            Alle Server übernehmen
          </Button>
        </div>

        <div className="min-h-0 flex-1 space-y-2.5 overflow-y-auto p-4">
          {mergeResult.conflicts.map((item) => {
            const active = choices[item.key] ?? 'remote';
            const legendId = `${baseId}-${item.key}`;
            return (
              <fieldset
                key={item.key}
                data-atlas-conflict-item={item.key}
                className="min-w-0 rounded-lg border border-border bg-background/60 p-3"
              >
                <legend id={legendId} className="sr-only">
                  Konflikt für {atlasCollabCollectionLabelDe(item.collection)} {item.entityId}
                </legend>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="min-w-0 text-sm font-bold text-foreground">
                    {atlasCollabCollectionLabelDe(item.collection)}:{' '}
                    <span className="break-all font-mono text-xs font-semibold">{item.entityId}</span>
                  </span>
                  <span className="rounded border border-destructive/40 bg-destructive/10 px-2 py-0.5 text-xs font-semibold text-destructive">
                    {atlasCollabConflictKindLabelDe(item.kind)}
                  </span>
                </div>
                <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <Button
                    type="button"
                    variant={active === 'local' ? 'default' : 'outline'}
                    disabled={saving}
                    aria-pressed={active === 'local'}
                    aria-describedby={legendId}
                    data-atlas-conflict-choice={`${item.key}:local`}
                    onClick={() => setChoices((prev) => ({ ...prev, [item.key]: 'local' }))}
                    className="flex h-auto min-h-11 flex-col items-start justify-start gap-0.5 whitespace-normal p-2.5 text-left"
                  >
                    <span className="flex items-center gap-1.5 text-xs font-bold">
                      {active === 'local' ? <Check className="size-3.5 shrink-0" aria-hidden /> : null}
                      Lokal behalten
                    </span>
                    <span className="break-words font-mono text-xs font-normal opacity-90">
                      {summarizeValue(item, item.local)}
                    </span>
                  </Button>
                  <Button
                    type="button"
                    variant={active === 'remote' ? 'default' : 'outline'}
                    disabled={saving}
                    aria-pressed={active === 'remote'}
                    aria-describedby={legendId}
                    data-atlas-conflict-choice={`${item.key}:remote`}
                    onClick={() => setChoices((prev) => ({ ...prev, [item.key]: 'remote' }))}
                    className="flex h-auto min-h-11 flex-col items-start justify-start gap-0.5 whitespace-normal p-2.5 text-left"
                  >
                    <span className="flex items-center gap-1.5 text-xs font-bold">
                      {active === 'remote' ? <Check className="size-3.5 shrink-0" aria-hidden /> : null}
                      Server übernehmen (r{serverRevision})
                    </span>
                    <span className="break-words font-mono text-xs font-normal opacity-90">
                      {summarizeValue(item, item.remote)}
                    </span>
                  </Button>
                </div>
              </fieldset>
            );
          })}
        </div>

        <DialogFooter className="flex-row flex-wrap justify-end gap-2 border-t border-border bg-background/40 px-4 py-3">
          <Button
            type="button"
            variant="outline"
            disabled={saving}
            onClick={onReloadServer}
            data-atlas-conflict-reload
            className="min-h-11 gap-1.5 text-xs font-semibold"
          >
            <ArrowCounterClockwise className="size-4" aria-hidden />
            Verwerfen &amp; Server laden
          </Button>
          <Button
            type="button"
            disabled={saving}
            onClick={() => onResolve(choices)}
            data-atlas-conflict-apply
            className="min-h-11 gap-1.5 text-xs font-bold"
          >
            <GitMerge className="size-4" aria-hidden />
            {saving ? 'Speichere…' : 'Konflikte lösen & speichern'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
