/**
 * GmImproNpcTab — Instant-NPC sub-panel for GmQuickImproToolbox (TOOL-02).
 * Uses canonical Radix Checkbox primitive and readable text-xs labels.
 * Location: src/app/session/playtable/impro/GmImproNpcTab.tsx
 */
import { useId } from 'react';
import { ArrowCounterClockwise, UserPlus } from '@phosphor-icons/react';
import { Badge } from '../../../../shared/ui/badge';
import { Button } from '../../../../shared/ui/button';
import { Checkbox } from '../../../../shared/ui/checkbox';
import { TabsContent } from '../../../../shared/ui/tabs';
import type { InstantNpcDraft } from '../../../../domains/world/live-tools';
import { useLocale } from '../../../../lib/i18n';

export type GmImproNpcTabProps = {
  readonly npcDraft: InstantNpcDraft;
  readonly saveAlsoLore: boolean;
  readonly onSaveAlsoLoreChange: (checked: boolean) => void;
  readonly saveState: 'idle' | 'saving' | 'saved' | 'error';
  readonly saveMessage: string | null;
  readonly npcAlreadySaved: boolean;
  readonly onReroll: () => void;
  readonly onSave: () => void;
};

export function GmImproNpcTab({
  npcDraft,
  saveAlsoLore,
  onSaveAlsoLoreChange,
  saveState,
  saveMessage,
  npcAlreadySaved,
  onReroll,
  onSave,
}: GmImproNpcTabProps) {
  const { t } = useLocale();
  const saveLoreCheckboxId = useId();

  return (
    <TabsContent
      value="npc"
      forceMount
      className="mt-0 space-y-2.5 data-[state=inactive]:hidden"
      data-impro-panel="npc"
    >
      <div className="rounded-md border border-border bg-background p-2.5 text-xs">
        <div className="flex flex-wrap items-center justify-between gap-1.5">
          <p className="text-sm font-bold text-foreground" data-impro-npc-name>
            {npcDraft.name}
          </p>
          <Badge variant="secondary" className="text-xs">
            {npcDraft.namingStyleUsed}
          </Badge>
        </div>
        <p className="mt-0.5 font-medium text-muted-foreground">{npcDraft.roleOrProfession}</p>
        <p className="mt-1.5 text-foreground">
          <span className="font-semibold">{t('common.liveTools.gm.npc.traitLabel')}:</span>{' '}
          {npcDraft.notableTrait}
        </p>
        <p className="mt-1 text-foreground">
          <span className="font-semibold">{t('common.liveTools.gm.npc.quirkLabel')}:</span>{' '}
          {npcDraft.speechQuirk}
        </p>
        {npcDraft.secretMotive ? (
          <p
            className="mt-1.5 rounded border border-accent/50 bg-accent/10 px-2 py-1 text-foreground"
            data-impro-npc-secret
          >
            <span className="font-semibold">{t('common.liveTools.gm.npc.secretLabel')}:</span>{' '}
            {npcDraft.secretMotive}
          </p>
        ) : null}
      </div>

      <label
        htmlFor={saveLoreCheckboxId}
        className="flex min-h-11 cursor-pointer items-center gap-2 rounded-md border border-border bg-background px-2.5 text-xs text-foreground"
      >
        <Checkbox
          id={saveLoreCheckboxId}
          data-impro-save-lore-checkbox
          checked={saveAlsoLore}
          onCheckedChange={(checked) => onSaveAlsoLoreChange(checked === true)}
        />
        <span className="min-w-0 leading-snug">{t('common.liveTools.gm.npc.saveLoreToggle')}</span>
      </label>

      <div className="flex flex-col gap-2 @[240px]:flex-row">
        <Button
          type="button"
          variant="outline"
          className="min-h-11 min-w-0 flex-1 gap-1.5 text-xs"
          data-impro-npc-reroll
          onClick={onReroll}
        >
          <ArrowCounterClockwise className="h-4 w-4 shrink-0" weight="regular" aria-hidden="true" />
          <span className="truncate">{t('common.liveTools.gm.npc.generate')}</span>
        </Button>
        <Button
          type="button"
          className="min-h-11 min-w-0 flex-1 gap-1.5 text-xs"
          disabled={saveState === 'saving' || npcAlreadySaved}
          data-impro-save-npc
          onClick={onSave}
        >
          <UserPlus className="h-4 w-4 shrink-0" weight="regular" aria-hidden="true" />
          <span className="truncate">
            {saveState === 'saving'
              ? t('common.liveTools.gm.npc.saving')
              : t('common.liveTools.gm.npc.saveWorld')}
          </span>
        </Button>
      </div>
      {saveMessage ? (
        <p
          role={saveState === 'error' ? 'alert' : 'status'}
          data-impro-save-status={saveState}
          className={`rounded-md border px-2 py-1.5 text-xs ${
            saveState === 'error'
              ? 'border-destructive/50 bg-destructive/10 text-foreground'
              : 'border-primary/40 bg-primary/10 text-foreground'
          }`}
        >
          {saveMessage}
        </p>
      ) : null}
    </TabsContent>
  );
}
