/**
 * GmActionPalette — Searchable GM Action catalog for freeform TTRPG beats (#371).
 * Location: src/app/session/GmActionPalette.tsx
 *
 * Delegates to existing runtime commands; no raw world_state JSON editor.
 */
import { useId, useRef, useState } from 'react';
import { Eye } from '@phosphor-icons/react';
import { useLocale } from '../../lib/i18n';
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
  type GmActionGroup,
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
  const { t } = useLocale();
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

  const gmActionLabel = (id: GmActionId, fallback?: string): string => {
    switch (id) {
      case 'request-check': return t('sagaSession.gmActions.request-check');
      case 'apply-damage': return t('sagaSession.gmActions.apply-damage');
      case 'apply-heal': return t('sagaSession.gmActions.apply-heal');
      case 'apply-condition': return t('sagaSession.gmActions.apply-condition');
      case 'reveal-knowledge': return t('sagaSession.gmActions.reveal-knowledge');
      case 'give-item': return t('sagaSession.gmActions.give-item');
      case 'remove-item': return t('sagaSession.gmActions.remove-item');
      case 'change-scene': return t('sagaSession.gmActions.change-scene');
      case 'switch-program': return t('sagaSession.gmActions.switch-program');
      case 'start-encounter': return t('sagaSession.gmActions.start-encounter');
      case 'end-encounter': return t('sagaSession.gmActions.end-encounter');
      case 'set-adventure-flag': return t('sagaSession.gmActions.set-adventure-flag');
      case 'trigger-cue': return t('sagaSession.gmActions.trigger-cue');
      default: return fallback ?? id;
    }
  };
  const gmActionDescription = (id: GmActionId, fallback: string): string => {
    switch (id) {
      case 'request-check': return t('sagaSession.gmActionsDesc.request-check');
      case 'apply-damage': return t('sagaSession.gmActionsDesc.apply-damage');
      case 'apply-heal': return t('sagaSession.gmActionsDesc.apply-heal');
      case 'apply-condition': return t('sagaSession.gmActionsDesc.apply-condition');
      case 'reveal-knowledge': return t('sagaSession.gmActionsDesc.reveal-knowledge');
      case 'give-item': return t('sagaSession.gmActionsDesc.give-item');
      case 'remove-item': return t('sagaSession.gmActionsDesc.remove-item');
      case 'change-scene': return t('sagaSession.gmActionsDesc.change-scene');
      case 'switch-program': return t('sagaSession.gmActionsDesc.switch-program');
      case 'start-encounter': return t('sagaSession.gmActionsDesc.start-encounter');
      case 'end-encounter': return t('sagaSession.gmActionsDesc.end-encounter');
      case 'set-adventure-flag': return t('sagaSession.gmActionsDesc.set-adventure-flag');
      case 'trigger-cue': return t('sagaSession.gmActionsDesc.trigger-cue');
      default: return fallback;
    }
  };
  const gmActionGroupLabel = (group: GmActionGroup): string => {
    switch (group) {
      case 'checks': return t('sagaSession.gmActionsGroup.checks');
      case 'effects': return t('sagaSession.gmActionsGroup.effects');
      case 'knowledge': return t('sagaSession.gmActionsGroup.knowledge');
      case 'inventory': return t('sagaSession.gmActionsGroup.inventory');
      case 'presentation': return t('sagaSession.gmActionsGroup.presentation');
      case 'encounter': return t('sagaSession.gmActionsGroup.encounter');
      case 'adventure': return t('sagaSession.gmActionsGroup.adventure');
      default: return group;
    }
  };

  const trimmedQuery = query.trim().toLowerCase();
  const actions = trimmedQuery
    ? listGmActions('').filter(
        (a) =>
          a.label.toLowerCase().includes(trimmedQuery) ||
          a.description.toLowerCase().includes(trimmedQuery) ||
          gmActionLabel(a.id, a.label).toLowerCase().includes(trimmedQuery) ||
          gmActionDescription(a.id, a.description).toLowerCase().includes(trimmedQuery) ||
          gmActionGroupLabel(a.group).toLowerCase().includes(trimmedQuery) ||
          a.group.includes(trimmedQuery) ||
          a.id.includes(trimmedQuery),
      )
    : listGmActions('');
  const selected = selectedId ? getGmAction(selectedId) : null;
  const selectedLabel = selected ? gmActionLabel(selected.id, selected.label) : '';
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
        setMessage(t('sagaSession.gm.actions.pickAtLeastOne'));
        return;
      }
      const needsAmount = selected.id === 'apply-damage' || selected.id === 'apply-heal';
      let parsedAmount = 0;
      if (needsAmount) {
        const trimmedAmount = amount.trim();
        if (!/^\d+$/.test(trimmedAmount)) {
          setMessageIsError(true);
          setMessage(t('sagaSession.gm.actions.invalidAmount'));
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
          t('sagaSession.gm.actions.catalogedLaterSlice', {
            label: selectedLabel,
            kind: resolved.kind,
          }),
        );
        return;
      }
      if (resolved.requiresConfirm) {
        const ok =
          typeof window === 'undefined' ||
          window.confirm(t('sagaSession.gm.actions.confirmExecute', { label: selectedLabel }));
        if (!ok) return;
      }
      const success = await onExecute({
        kind: resolved.kind,
        payload: resolved.payload,
        actionId: selected.id,
      });
      if (success) {
        setMessageIsError(false);
        setMessage(t('sagaSession.gm.actions.sent', { label: selectedLabel }));
        setRecent((prev) => [selected.id, ...prev.filter((id) => id !== selected.id)].slice(0, 5));
        if (isStartEncounter) {
          setSelectedPcs({});
          setSelectedNpcs({});
          setHiddenNpcs({});
        }
      } else {
        setMessageIsError(true);
        setMessage(errorDetailRef.current || t('sagaSession.gm.actions.failedNamed', { label: selectedLabel }));
      }
    } catch (err) {
      setMessageIsError(true);
      setMessage(err instanceof Error ? err.message : t('sagaSession.gm.actions.failed'));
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
          {t('sagaSession.gm.actions.searchLabel')}
        </Label>
        <Input
          id={`${idPrefix}-search`}
          className="min-h-11"
          placeholder={t('sagaSession.gm.actions.searchPlaceholder')}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          data-gm-action-search
        />
      </div>

      <div className="space-y-1">
        <Label htmlFor={`${idPrefix}-beat`} className="text-xs">
          {t('sagaSession.gm.actions.beatLabel')}
        </Label>
        <div className="flex gap-2">
          <Input
            id={`${idPrefix}-beat`}
            className="min-h-11 flex-1"
            placeholder={t('sagaSession.gm.actions.beatPlaceholder')}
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
                  ? t('sagaSession.gm.actions.suggestion', {
                      items: ids.map((id) => gmActionLabel(id, getGmAction(id)?.label)).join(' → '),
                    })
                  : t('sagaSession.gm.actions.noSuggestion'),
              );
            }}
          >
            {t('sagaSession.gm.actions.suggestButton')}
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
              <span className="font-medium">{gmActionLabel(action.id, action.label)}</span>
              <span className="text-muted-foreground">{gmActionGroupLabel(action.group)} · {action.runtimeKind}</span>
            </button>
          </li>
        ))}
      </ul>

      {selected ? (
        <div className="space-y-2 rounded-md border border-border p-2" data-gm-action-preview>
          <p className="text-xs text-muted-foreground">{gmActionDescription(selected.id, selected.description)}</p>
          <div className="grid gap-2 sm:grid-cols-2">
            <div className="space-y-1">
              <Label htmlFor={`${idPrefix}-target`} className="text-xs">
                {t('sagaSession.gm.actions.targetIdLabel')}
              </Label>
              <Input
                id={`${idPrefix}-target`}
                className="min-h-11"
                value={targetId}
                onChange={(e) => setTargetId(e.target.value)}
                placeholder={t('sagaSession.gm.actions.targetIdPlaceholder')}
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor={`${idPrefix}-amount`} className="text-xs">
                {t('sagaSession.gm.actions.amountLabel')}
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
              {t('sagaSession.gm.actions.noteLabel')}
            </Label>
            <Input
              id={`${idPrefix}-note`}
              className="min-h-11"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder={t('sagaSession.gm.actions.notePlaceholder')}
            />
          </div>
          {isStartEncounter ? (
            <div className="space-y-2 rounded-md border border-border bg-muted/30 p-2" data-gm-action-start-picker="v1">
              <p className="text-xs font-medium text-foreground">{t('sagaSession.combat.encounter.pickParticipants')}</p>
              {roster.filter((r) => Boolean(r.characterId)).length === 0 && npcInstances.length === 0 ? (
                <p className="text-xs text-muted-foreground">
                  {t('sagaSession.gm.actions.noParticipantsAvailable')}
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
                          <span className="truncate">{t('sagaSession.live.pcLabel', { id: charId.slice(0, 8) })}</span>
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
                            {t('sagaSession.combat.encounter.npcHpOption', {
                              name: inst.displayName,
                              current: inst.runtime.currentHp,
                              max: inst.snapshot.maxHealth,
                            })}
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
                          <span>{t('sagaSession.combat.encounter.hiddenLabel')}</span>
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
            {busy
              ? t('sagaSession.gm.actions.sending')
              : t('sagaSession.gm.actions.executeNamed', { label: selectedLabel })}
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
          {t('sagaSession.gm.actions.recent', {
            items: recent.map((id) => gmActionLabel(id, getGmAction(id)?.label)).join(' · '),
          })}
        </div>
      ) : null}
    </div>
  );
}
