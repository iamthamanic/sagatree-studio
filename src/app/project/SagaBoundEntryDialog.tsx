/**
 * SagaBoundEntryDialog — open a saga-bound NPC or item without leaving the saga.
 * Location: src/app/project/SagaBoundEntryDialog.tsx
 */
import { useEffect, useState } from 'react';
import { CircleNotch } from '@phosphor-icons/react';
import type { ItemDefinition } from '../../domains/items';
import {
  listBuiltinNpcCreatureDefinitions,
  listCoreNpcCreatureDefinitions,
  type NpcCreatureDefinition,
} from '../../domains/npc-creature';
import { getItemDefinitionById } from '../../infrastructure/inventory/item-catalog-service';
import { listNpcCreatureDefinitions } from '../../infrastructure/npc-creature/npc-creature-service';
import type { SagaAssetBindingVm } from '../../infrastructure/project/saga-permission-service';
import { ItemLibraryCard, NpcCreatureStatblockView } from '../library';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '../../shared/ui/dialog';

type SagaBoundEntryDialogProps = {
  binding: SagaAssetBindingVm | null;
  onOpenChange: (open: boolean) => void;
};

export function SagaBoundEntryDialog({ binding, onOpenChange }: SagaBoundEntryDialogProps) {
  const open = binding !== null;
  const [npc, setNpc] = useState<NpcCreatureDefinition | null>(null);
  const [item, setItem] = useState<ItemDefinition | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!binding) {
      setNpc(null);
      setItem(null);
      setError(null);
      return;
    }
    let cancelled = false;
    setLoading(true);
    setError(null);
    setNpc(null);
    setItem(null);
    const load = async () => {
      if (binding.assetKind === 'npc') {
        const persisted = await listNpcCreatureDefinitions();
        const byId = new Map<string, NpcCreatureDefinition>();
        for (const definition of [
          ...listCoreNpcCreatureDefinitions(),
          ...listBuiltinNpcCreatureDefinitions(),
        ]) {
          byId.set(definition.id, definition);
        }
        for (const record of persisted) {
          byId.set(record.definition.id, record.definition);
        }
        return { npc: byId.get(binding.assetId) ?? null, item: null };
      }
      if (binding.assetKind === 'item') {
        const found = await getItemDefinitionById(binding.assetId);
        return { npc: null, item: found?.definition ?? null };
      }
      return { npc: null, item: null };
    };
    void load()
      .then((result) => {
        if (cancelled) return;
        setNpc(result.npc);
        setItem(result.item);
        if (!result.npc && !result.item) {
          setError('Der Eintrag ist in der Bibliothek nicht mehr vorhanden.');
        }
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Eintrag konnte nicht geladen werden');
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [binding]);

  if (binding?.assetKind === 'npc' && npc) {
    return (
      <NpcCreatureStatblockView
        definition={npc}
        open={open}
        onOpenChange={onOpenChange}
      />
    );
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[min(40rem,calc(100dvh-2rem))] w-[min(36rem,calc(100vw-1.5rem))] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{binding?.label.trim() || 'Eintrag'}</DialogTitle>
          <DialogDescription>
            {binding?.assetKind === 'item' ? 'Gegenstand aus der Bibliothek.' : 'Eintrag aus der Bibliothek.'}
          </DialogDescription>
        </DialogHeader>
        {loading ? (
          <p className="flex items-center gap-2 text-sm text-muted-foreground">
            <CircleNotch className="size-4 animate-spin" aria-hidden />
            Wird geladen…
          </p>
        ) : null}
        {error ? (
          <p className="text-sm text-destructive" role="alert">
            {error}
          </p>
        ) : null}
        {item ? (
          <div className="space-y-3">
            <ItemLibraryCard definition={item} viewMode="grid" onOpen={() => undefined} />
            {item.description ? (
              <p className="text-sm text-muted-foreground">{item.description}</p>
            ) : null}
          </div>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
