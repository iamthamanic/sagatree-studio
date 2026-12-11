/**
 * SagaAddItemDialog — library item catalog inside a saga modal.
 * Location: src/app/project/SagaAddItemDialog.tsx
 *
 * Same search, filters, and card previews as Bibliothek → Gegenstände.
 * Hinzufügen binds the item to the open saga and does not change the route.
 */
import { useEffect, useState } from 'react';
import type { ItemDefinition } from '../../domains/items';
import { ItemLibraryBrowser } from '../library';
import { sagaPermissionService } from '../../infrastructure/project/saga-permission-service';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '../../shared/ui/dialog';

type SagaAddItemDialogProps = {
  open: boolean;
  projectId: string | null;
  boundIds: ReadonlySet<string>;
  onOpenChange: (open: boolean) => void;
  onAdded: () => void;
};

export function SagaAddItemDialog({
  open,
  projectId,
  boundIds,
  onOpenChange,
  onAdded,
}: SagaAddItemDialogProps) {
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

  const addItem = (item: ItemDefinition) => {
    if (!projectId || pendingId || knownIds.has(item.id)) return;
    setPendingId(item.id);
    setAddError(null);
    void sagaPermissionService
      .bindItem({
        projectId,
        definitionId: item.id,
        name: item.name,
      })
      .then(() => {
        setAddedIds((current) => new Set([...current, item.id]));
        onAdded();
      })
      .catch((err: unknown) => {
        setAddError(
          err instanceof Error ? err.message : 'Gegenstand konnte nicht hinzugefügt werden',
        );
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
            <ItemLibraryBrowser
              enabled={open}
              sagaPicker={{
                boundIds: knownIds,
                pendingId,
                onAdd: addItem,
              }}
            />
          ) : null}
        </div>
      </DialogContent>
    </Dialog>
  );
}
