/**
 * SagaAddNpcDialog — library NPC catalog inside a saga modal.
 * Location: src/app/project/SagaAddNpcDialog.tsx
 *
 * Same search, filters, and card previews as Bibliothek → NPCs & Kreaturen.
 * Hinzufügen binds the figure to the open saga and does not change the route.
 */
import { useEffect, useState } from 'react';
import type { NpcCreatureCatalogRecord } from '../../domains/npc-creature';
import { NpcCreatureLibraryBrowser } from '../library';
import { sagaPermissionService } from '../../infrastructure/project/saga-permission-service';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '../../shared/ui/dialog';

type SagaAddNpcDialogProps = {
  open: boolean;
  projectId: string | null;
  boundIds: ReadonlySet<string>;
  onOpenChange: (open: boolean) => void;
  onAdded: () => void;
};

export function SagaAddNpcDialog({
  open,
  projectId,
  boundIds,
  onOpenChange,
  onAdded,
}: SagaAddNpcDialogProps) {
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [addedIds, setAddedIds] = useState<ReadonlySet<string>>(() => new Set());
  const [addError, setAddError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setAddedIds(new Set());
    setAddError(null);
    setPendingId(null);
  }, [open]);

  const knownIds = new Set<string>([...boundIds, ...addedIds]);

  const addNpc = (record: NpcCreatureCatalogRecord) => {
    if (!projectId || pendingId || knownIds.has(record.definition.id)) return;
    setPendingId(record.definition.id);
    setAddError(null);
    void sagaPermissionService
      .bindNpc({
        projectId,
        definitionId: record.definition.id,
        name: record.definition.name,
      })
      .then(() => {
        setAddedIds((current) => new Set([...current, record.definition.id]));
        onAdded();
      })
      .catch((err: unknown) => {
        setAddError(err instanceof Error ? err.message : 'NPC konnte nicht hinzugefügt werden');
      })
      .finally(() => {
        setPendingId(null);
      });
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[min(52rem,calc(100dvh-2rem))] w-[min(72rem,calc(100vw-1.5rem))] max-w-[min(72rem,calc(100vw-1.5rem))] flex-col gap-4 overflow-hidden p-4 sm:p-6">
        <DialogHeader>
          <DialogTitle>Aus Bibliothek hinzufügen</DialogTitle>
          <DialogDescription>
            Dieselbe Bibliothek mit Suche, Filtern und Vorschau. Die Saga bleibt offen.
          </DialogDescription>
        </DialogHeader>
        {addError ? (
          <p className="text-sm text-destructive" role="alert">
            {addError}
          </p>
        ) : null}
        <div className="min-h-0 flex-1 overflow-y-auto">
          {open ? (
            <NpcCreatureLibraryBrowser
              enabled={open}
              sagaPicker={{
                boundIds: knownIds,
                pendingId,
                onAdd: addNpc,
              }}
            />
          ) : null}
        </div>
      </DialogContent>
    </Dialog>
  );
}
