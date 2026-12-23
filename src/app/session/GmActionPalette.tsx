/**
 * GmActionPalette — Searchable GM Action catalog for freeform TTRPG beats (#371).
 * Location: src/app/session/GmActionPalette.tsx
 *
 * Delegates to existing runtime commands; no raw world_state JSON editor.
 */
import { useId, useRef, useState } from 'react';
import { Eye } from '@phosphor-icons/react';
import type { NpcCreatureInstance } from '../../domains/npc-creature';
import type { SessionPresenceEntry } from '../../domains/session/contracts/session-runtime';
import { Button } from '../../shared/ui/button';
import { Checkbox } from '../../shared/ui/checkbox';
import { Input } from '../../shared/ui/input';
import { Label } from '../../shared/ui/label';
import {
  assertGmActionAllowed,
  composeUnexpectedBeat,
  getGmAction,
  isExecutableGmRuntimeKind,
  listGmActions,
  resolveGmActionCommand,
  type GmActionId,
} from '../../domains/session/contracts/generic-gm-actions';
import type { LiveSessionAccess } from '../../domains/session/contracts/live-session-access';

type GmActionPaletteProps = {
  access: LiveSessionAccess;
  isBusy?: boolean;
  errorDetail?: string | null;
  roster?: readonly SessionPresenceEntry[];
  npcInstances?: readonly NpcCreatureInstance[];
  onExecute: (command: {
    kind: string;
    payload: Record<string, unknown>;
    actionId: GmActionId;
  }) => Promise<boolean>;
};

export function GmActionPalette({
  access,
  isBusy = false,
  errorDetail = null,
  roster = [],
  npcInstances = [],
  onExecute,
}: GmActionPaletteProps) {
  const idPrefix = useId();
  const [query, setQuery] = useState('');
  const [selectedId, setSelectedId] = useState<GmActionId | null>('request-check');
  const [targetId, setTargetId] = useState('');
  const [amount, setAmount] = useState('1');
  const [note, setNote] = useState('');
  const [beat, setBeat] = useState('');
  const [selectedPcs, setSelectedPcs] = useState<Record<string, boolean>>({});
  const [selectedNpcs, setSelectedNpcs] = useState<Record<string, boolean>>({});
  const [hiddenNpcs, setHiddenNpcs] = useState<Record<string, boolean>>({});
  const [message, setMessage] = useState<string | null>(null);
  const [messageIsError, setMessageIsError] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [recent, setRecent] = useState<GmActionId[]>([]);
  const inFlightRef = useRef(false);
  const errorDetailRef = useRef(errorDetail);
  errorDetailRef.current = errorDetail;

  const actions = listGmActions(query);
  const selected = selectedId ? getGmAction(selectedId) : null;
  const isStartEncounter = selected?.id === 'start-encounter';
  const busy = isBusy || isSubmitting;

  const pickedParticipants = [
    ...roster
      .filter((r) => typeof r.characterId === 'string' && r.characterId && selectedPcs[r.characterId])
      .map((r) => ({ kind: 'pc' as const, refId: r.characterId as string })),
    ...npcInstances
      .filter((inst) => selectedNpcs[inst.id])
      .map((inst) => ({
        kind: 'npc' as const,
        refId: inst.id,
        name: inst.displayName,
        ...(hiddenNpcs[inst.id] ? { hidden: true } : {}),
      })),
  ];

  const run = async () => {
    if (!selected || inFlightRef.current || busy) return;
    setMessage(null);
    setMessageIsError(false);
    inFlightRef.current = true;
    setIsSubmitting(true);
    try {
      assertGmActionAllowed(access, selected);
      if (isStartEncounter && pickedParticipants.length === 0) {
        setMessageIsError(true);
        setMessage('Wähle mindestens einen PC oder NPC für den Encounter-Start.');
        return;
      }
      const needsAmount = selected.id === 'apply-damage' || selected.id === 'apply-heal';
      let parsedAmount = 0;
      if (needsAmount) {
        const trimmedAmount = amount.trim();
        if (!/^\d+$/.test(trimmedAmount)) {
          setMessageIsError(true);
          setMessage('Bitte eine ganze Zahl zwischen 0 und 9999 eingeben.');
          return;
        }
        parsedAmount = Number.parseInt(trimmedAmount, 10);
      }
      const resolved = resolveGmActionCommand({
        actionId: selected.id,
        targetId: targetId || null,
        amount: needsAmount ? parsedAmount : Number(amount),
        note: note || null,
        ...(isStartEncounter ? { participants: pickedParticipants } : {}),
      });
      if (!isExecutableGmRuntimeKind(resolved.kind)) {
        setMessageIsError(false);
        setMessage(
          `${selected.label} ist katalogisiert; Runtime-Kind „${resolved.kind}“ folgt in späterem Slice.`,
        );
        return;
      }
      if (resolved.requiresConfirm) {
        const ok =
          typeof window === 'undefined' ||
          window.confirm(`„${selected.label}“ wirklich ausführen?`);
        if (!ok) return;
      }
      const success = await onExecute({
        kind: resolved.kind,
        payload: resolved.payload,
        actionId: selected.id,
      });
      if (success) {
        setMessageIsError(false);
        setMessage(`${selected.label} gesendet.`);
        setRecent((prev) => [selected.id, ...prev.filter((id) => id !== selected.id)].slice(0, 5));
        if (isStartEncounter) {
          setSelectedPcs({});
          setSelectedNpcs({});
          setHiddenNpcs({});
        }
      } else {
        setMessageIsError(true);
        setMessage(errorDetailRef.current || `${selected.label} fehlgeschlagen.`);
      }
    } catch (err) {
      setMessageIsError(true);
      setMessage(err instanceof Error ? err.message : 'Action fehlgeschlagen');
    } finally {
      inFlightRef.current = false;
      setIsSubmitting(false);
    }
  };

  const toggleNpc = (instanceId: string) => {
    setSelectedNpcs((prev) => {
      const nextChecked = !prev[instanceId];
      if (!nextChecked) {
        setHiddenNpcs((hPrev) => {
          if (!hPrev[instanceId]) return hPrev;
          const next = { ...hPrev };
          delete next[instanceId];
          return next;
        });
      }
      return { ...prev, [instanceId]: nextChecked };
    });
  };

  return (
    <div className="w-full min-w-0 space-y-3" data-gm-action-palette="v1">
      <div className="space-y-1">
        <Label htmlFor={`${idPrefix}-search`} className="text-xs">
          GM Actions
        </Label>
        <Input
          id={`${idPrefix}-search`}
          className="min-h-11"
          placeholder="Suchen… z.B. Schaden, Reveal, Szene"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          data-gm-action-search
        />
      </div>

      <div className="space-y-1">
        <Label htmlFor={`${idPrefix}-beat`} className="text-xs">
          Unerwarteter Spieler-Moment
        </Label>
        <div className="flex gap-2">
          <Input
            id={`${idPrefix}-beat`}
            className="min-h-11 flex-1"
            placeholder="z.B. Spieler klettert über das Dach"
            value={beat}
            onChange={(e) => setBeat(e.target.value)}
          />
          <Button
            type="button"
            variant="outline"
            className="min-h-11 shrink-0"
            onClick={() => {
              const ids = composeUnexpectedBeat(beat);
              if (ids[0]) setSelectedId(ids[0]);
              setMessageIsError(false);
              setMessage(
                ids.length
                  ? `Vorschlag: ${ids.map((id) => getGmAction(id)?.label ?? id).join(' → ')}`
                  : 'Kein Vorschlag',
              );
            }}
          >
            Vorschlagen
          </Button>
        </div>
      </div>

      <ul className="max-h-40 space-y-1 overflow-y-auto" data-gm-action-list>
        {actions.map((action) => (
          <li key={action.id}>
            <button
              type="button"
              aria-pressed={selectedId === action.id}
              className={`flex min-h-11 w-full flex-col items-start rounded-md border px-2 py-1.5 text-left text-xs transition-colors hover:border-accent hover:bg-accent/10 focus-visible:border-ring focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 ${
                selectedId === action.id ? 'border-primary bg-primary/10' : 'border-border'
              }`}
              onClick={() => setSelectedId(action.id)}
              data-gm-action-id={action.id}
            >
              <span className="font-medium">{action.label}</span>
              <span className="text-muted-foreground">{action.group} · {action.runtimeKind}</span>
            </button>
          </li>
        ))}
      </ul>

      {selected ? (
        <div className="space-y-2 rounded-md border border-border p-2" data-gm-action-preview>
          <p className="text-xs text-muted-foreground">{selected.description}</p>
          <div className="grid gap-2 sm:grid-cols-2">
            <div className="space-y-1">
              <Label htmlFor={`${idPrefix}-target`} className="text-xs">
                Target ID
              </Label>
              <Input
                id={`${idPrefix}-target`}
                className="min-h-11"
                value={targetId}
                onChange={(e) => setTargetId(e.target.value)}
                placeholder="character / participant / scene"
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor={`${idPrefix}-amount`} className="text-xs">
                Betrag
              </Label>
              <Input
                id={`${idPrefix}-amount`}
                className="min-h-11"
                type="number"
                min={0}
                max={9999}
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
              />
            </div>
          </div>
          <div className="space-y-1">
            <Label htmlFor={`${idPrefix}-note`} className="text-xs">
              Notiz
            </Label>
            <Input
              id={`${idPrefix}-note`}
              className="min-h-11"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="optional"
            />
          </div>
          {isStartEncounter ? (
            <div className="space-y-2 rounded-md border border-border bg-muted/30 p-2" data-gm-action-start-picker="v1">
              <p className="text-xs font-medium text-foreground">Teilnehmer wählen</p>
              {roster.filter((r) => Boolean(r.characterId)).length === 0 && npcInstances.length === 0 ? (
                <p className="text-xs text-muted-foreground">
                  Keine Charaktere oder NPC-Instanzen verfügbar.
                </p>
              ) : (
                <div className="space-y-1">
                  {roster
                    .filter((r) => Boolean(r.characterId))
                    .map((r) => {
                      const charId = r.characterId as string;
                      const checkboxId = `${idPrefix}-pc-${r.userId}`;
                      return (
                        <Label
                          key={r.userId}
                          htmlFor={checkboxId}
                          className="flex min-h-11 cursor-pointer items-center gap-2 text-xs font-normal"
                        >
                          <Checkbox
                            id={checkboxId}
                            checked={Boolean(selectedPcs[charId])}
                            disabled={busy}
                            onCheckedChange={() =>
                              setSelectedPcs((prev) => ({ ...prev, [charId]: !prev[charId] }))
                            }
                            data-gm-action-pick-pc={charId}
                          />
                          <span className="truncate">PC {charId.slice(0, 8)}</span>
                        </Label>
                      );
                    })}
                  {npcInstances.map((inst) => {
                    const pickId = `${idPrefix}-npc-${inst.id}`;
                    const hideId = `${idPrefix}-hide-${inst.id}`;
                    return (
                      <div key={inst.id} className="flex flex-wrap items-center justify-between gap-2 text-xs">
                        <Label
                          htmlFor={pickId}
                          className="flex min-h-11 cursor-pointer items-center gap-2 font-normal"
                        >
                          <Checkbox
                            id={pickId}
                            checked={Boolean(selectedNpcs[inst.id])}
                            disabled={busy}
                            onCheckedChange={() => toggleNpc(inst.id)}
                            data-gm-action-pick-npc={inst.id}
                          />
                          <span className="truncate">
                            {inst.displayName} ({inst.runtime.currentHp}/{inst.snapshot.maxHealth} TP)
                          </span>
                        </Label>
                        <Label
                          htmlFor={hideId}
                          className="flex min-h-11 cursor-pointer items-center gap-1.5 font-normal text-muted-foreground"
                        >
                          <Checkbox
                            id={hideId}
                            checked={Boolean(hiddenNpcs[inst.id])}
                            disabled={busy || !selectedNpcs[inst.id]}
                            onCheckedChange={() =>
                              setHiddenNpcs((prev) => ({ ...prev, [inst.id]: !prev[inst.id] }))
                            }
                            data-gm-action-hide-npc={inst.id}
                          />
                          <Eye className="h-4 w-4 shrink-0" weight="regular" aria-hidden="true" />
                          <span>Verdeckt</span>
                        </Label>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          ) : null}
          <Button
            type="button"
            className="min-h-11 w-full"
            disabled={busy || !selected || (isStartEncounter && pickedParticipants.length === 0)}
            aria-busy={busy || undefined}
            onClick={() => {
              void run();
            }}
            data-gm-action-execute
          >
            {busy ? 'Senden…' : `${selected.label} ausführen`}
          </Button>
        </div>
      ) : null}

      {message ? (
        <p
          className={
            messageIsError
              ? 'text-xs font-medium text-destructive'
              : 'text-xs text-muted-foreground'
          }
          role={messageIsError ? 'alert' : 'status'}
          data-gm-action-status
        >
          {message}
        </p>
      ) : null}

      {recent.length > 0 ? (
        <div className="text-xs text-muted-foreground" data-gm-action-recent>
          Zuletzt: {recent.map((id) => getGmAction(id)?.label ?? id).join(' · ')}
        </div>
      ) : null}
    </div>
  );
}
