/**
 * SagaAddCharacterDialog — pick an owned library character and bind it to the saga.
 * Location: src/app/project/SagaAddCharacterDialog.tsx
 *
 * Stays on the saga screen. Search filters the same library list the Bibliothek shows.
 */
import { useEffect, useMemo, useState } from 'react';
import { CircleNotch, MagnifyingGlass } from '@phosphor-icons/react';
import type { CharacterSummaryVm } from '../../domains/character/contracts/character.views';
import { characterService } from '../../infrastructure/character/character-service';
import { sagaPermissionService } from '../../infrastructure/project/saga-permission-service';
import { Button } from '../../shared/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '../../shared/ui/dialog';
import { Input } from '../../shared/ui/input';

type SagaAddCharacterDialogProps = {
  open: boolean;
  projectId: string | null;
  boundCharacterIds: ReadonlySet<string>;
  onOpenChange: (open: boolean) => void;
  onAdded: () => void;
};

export function SagaAddCharacterDialog({
  open,
  projectId,
  boundCharacterIds,
  onOpenChange,
  onAdded,
}: SagaAddCharacterDialogProps) {
  const [characters, setCharacters] = useState<CharacterSummaryVm[]>([]);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [addError, setAddError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setLoading(true);
    setLoadError(null);
    setAddError(null);
    setQuery('');
    void characterService
      .getUserCharacterSummaries()
      .then((rows) => {
        if (!cancelled) setCharacters(rows);
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setCharacters([]);
          setLoadError(err instanceof Error ? err.message : 'Charaktere konnten nicht geladen werden');
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open]);

  const visible = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return characters;
    return characters.filter((character) => character.name.toLowerCase().includes(needle));
  }, [characters, query]);

  const addCharacter = (characterId: string) => {
    if (!projectId || pendingId) return;
    setPendingId(characterId);
    setAddError(null);
    void sagaPermissionService
      .bindCharacter({ projectId, characterId })
      .then(() => {
        onAdded();
      })
      .catch((err: unknown) => {
        setAddError(err instanceof Error ? err.message : 'Charakter konnte nicht hinzugefügt werden');
      })
      .finally(() => {
        setPendingId(null);
      });
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[min(32rem,calc(100dvh-2rem))] w-[min(32rem,calc(100vw-2rem))] flex-col gap-4 overflow-hidden sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Aus Bibliothek hinzufügen</DialogTitle>
          <DialogDescription>
            Charaktere aus deiner Bibliothek. Die Saga bleibt offen.
          </DialogDescription>
        </DialogHeader>
        <div className="relative">
          <MagnifyingGlass
            className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden
          />
          <Input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Charakter suchen…"
            aria-label="Charaktere durchsuchen"
            className="pl-9"
          />
        </div>
        {loadError ? (
          <p className="text-sm text-destructive" role="alert">
            {loadError}
          </p>
        ) : null}
        {addError ? (
          <p className="text-sm text-destructive" role="alert">
            {addError}
          </p>
        ) : null}
        <ul className="min-h-0 flex-1 space-y-2 overflow-y-auto pr-1" aria-label="Bibliothek">
          {loading ? (
            <li className="flex items-center gap-2 text-sm text-muted-foreground">
              <CircleNotch className="size-4 animate-spin" aria-hidden />
              Charaktere werden geladen…
            </li>
          ) : null}
          {!loading && visible.length === 0 ? (
            <li className="text-sm text-muted-foreground">
              {characters.length === 0
                ? 'In der Bibliothek liegen noch keine Charaktere.'
                : 'Kein Charakter passt zur Suche.'}
            </li>
          ) : null}
          {visible.map((character) => {
            const already = boundCharacterIds.has(character.id);
            const busy = pendingId === character.id;
            return (
              <li
                key={character.id}
                className="flex min-w-0 items-center justify-between gap-3 rounded-lg border border-border px-3 py-2"
              >
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium">{character.name}</p>
                  <p className="truncate text-xs text-muted-foreground">
                    {[character.race, character.class].filter(Boolean).join(' · ') || 'Charakter'}
                    {character.level ? ` · Stufe ${character.level}` : ''}
                  </p>
                </div>
                <Button
                  type="button"
                  size="sm"
                  variant={already ? 'outline' : 'default'}
                  className="min-h-11 shrink-0"
                  disabled={already || busy || !projectId}
                  onClick={() => addCharacter(character.id)}
                >
                  {busy ? 'Wird hinzugefügt…' : already ? 'In der Saga' : 'Hinzufügen'}
                </Button>
              </li>
            );
          })}
        </ul>
      </DialogContent>
    </Dialog>
  );
}
