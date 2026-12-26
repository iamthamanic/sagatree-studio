/**
 * LoreCanvasEntityModal — Radix Dialog to link a SagaTree article/place/quest onto the Canvas board.
 * Location: src/app/lorekeeper/workspace/LoreCanvasEntityModal.tsx
 */
import { useEffect, useMemo, useState } from 'react';
import { At, MagnifyingGlass, MapPin, Scroll } from '@phosphor-icons/react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '../../../shared/ui/dialog';
import { Input } from '../../../shared/ui/input';
import { Badge } from '../../../shared/ui/badge';
import type { LoreMentionCandidate } from '../../../domains/lorekeeper';
import * as loreApi from '../../../infrastructure/lorekeeper/lorekeeper-service';
import { useLocale } from '../../../lib/i18n';
import { VisibilityChip } from './lore-visual';

export function LoreCanvasEntityModal({
  open,
  onOpenChange,
  sagaPublicId,
  onPick,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  sagaPublicId: string;
  onPick: (candidate: LoreMentionCandidate) => void;
}) {
  const { t } = useLocale();
  const [candidates, setCandidates] = useState<LoreMentionCandidate[]>([]);
  const [q, setQ] = useState('');

  useEffect(() => {
    if (!open) return;
    setQ('');
    let cancelled = false;
    void loreApi
      .listMentionCandidates(sagaPublicId)
      .then((rows) => { if (!cancelled) setCandidates(rows); })
      .catch(() => { if (!cancelled) setCandidates([]); });
    return () => { cancelled = true; };
  }, [open, sagaPublicId]);

  const filtered = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return candidates
      .filter((c) => !needle || c.label.toLowerCase().includes(needle) || (c.subtitle ?? '').toLowerCase().includes(needle))
      .slice(0, 30);
  }, [candidates, q]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="border-border bg-card sm:max-w-lg" data-testid="lore-canvas-entity-modal">
        <DialogHeader>
          <DialogTitle>{t('workspace.lore.canvas.entityModalTitle')}</DialogTitle>
          <DialogDescription>{t('workspace.lore.canvas.entityModalDesc')}</DialogDescription>
        </DialogHeader>

        <div className="relative">
          <MagnifyingGlass
            className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden
          />
          <Input
            className="min-h-11 pl-9"
            aria-label={t('workspace.lore.canvas.entitySearchPlaceholder')}
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder={t('workspace.lore.canvas.entitySearchPlaceholder')}
            autoFocus
          />
        </div>

        <ul className="max-h-72 space-y-1.5 overflow-y-auto pr-1">
          {filtered.length === 0 ? (
            <li className="rounded-lg border border-dashed border-border p-4 text-center text-sm text-muted-foreground">
              {t('workspace.lore.canvas.entityEmpty')}
            </li>
          ) : (
            filtered.map((opt) => {
              const Icon =
                opt.kind === 'world_place' ? MapPin : opt.kind === 'lore_quest' ? Scroll : At;
              const badgeLabel =
                opt.kind === 'world_place'
                  ? t('workspace.lore.canvas.entityPlace')
                  : opt.kind === 'lore_quest'
                    ? t('workspace.lore.canvas.entityQuest')
                    : t('workspace.lore.canvas.entityArticle');
              return (
                <li key={`${opt.kind}:${opt.id}`}>
                  <button
                    type="button"
                    className="flex min-h-11 w-full items-center gap-2.5 rounded-md border border-border/70 bg-background px-3 py-2 text-left text-sm transition-colors hover:border-accent hover:bg-accent/10"
                    onClick={() => {
                      onPick(opt);
                      onOpenChange(false);
                    }}
                  >
                    <Icon size={16} className="shrink-0 text-primary" aria-hidden />
                    <span className="min-w-0 flex-1 truncate font-medium">{opt.label}</span>
                    {opt.visibility && opt.visibility !== 'party' ? (
                      <VisibilityChip
                        visibility={opt.visibility}
                        labels={{
                          gmOnly: t('common.lore.visibility.gmOnly'),
                          selectedPlayers: t('common.lore.visibility.selectedPlayers'),
                          private: t('common.lore.visibility.private'),
                          party: t('common.lore.visibility.party'),
                        }}
                      />
                    ) : null}
                    <Badge variant="outline" className="shrink-0 text-[10px]">
                      {badgeLabel}
                    </Badge>
                  </button>
                </li>
              );
            })
          )}
        </ul>
      </DialogContent>
    </Dialog>
  );
}
