/**
 * PlaytablePlayerDock — Player right-hand character summary + Skills / 6x4 Inventory / Dice & Feed dock (MP-U01 / #1360).
 * Location: src/app/session/playtable/PlaytablePlayerDock.tsx
 */
import * as React from 'react';
import {
  Backpack,
  CircleNotch,
  Coins,
  DiceSix,
  IdentificationCard,
  Shield,
  Sparkle,
  Sword,
  UserCircle,
  Wrench,
} from '@phosphor-icons/react';
import type { SagaTreeSkillKey } from '../../../domains/rules/sagatree/character-creation';
import type {
  PlayerPanelModel,
  PlayerPanelSkillLine,
} from '../../../domains/session/contracts/player-panel';
import {
  buildInventoryGridSlots,
  INVENTORY_GRID_COLS,
  INVENTORY_GRID_ROWS,
} from '../../../domains/session/contracts/playtable-shell';
import { Avatar, AvatarFallback, AvatarImage } from '../../../shared/ui/avatar';
import { Badge } from '../../../shared/ui/badge';
import { Button } from '../../../shared/ui/button';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '../../../shared/ui/tabs';
import { useLocale } from '../../../lib/i18n';

export type PlaytablePlayerDockTab = 'play' | 'skills' | 'inventory' | 'knowledge' | 'roster' | 'tools';

const PLAYTABLE_PLAYER_DOCK_TABS: readonly PlaytablePlayerDockTab[] = [
  'play',
  'skills',
  'inventory',
  'knowledge',
  'roster',
  'tools',
] as const;

function isPlaytablePlayerDockTab(value: string): value is PlaytablePlayerDockTab {
  return (PLAYTABLE_PLAYER_DOCK_TABS as readonly string[]).includes(value);
}

type PlaytablePlayerDockProps = {
  readonly model: PlayerPanelModel;
  readonly activeTab: PlaytablePlayerDockTab;
  readonly onTabChange: (tab: PlaytablePlayerDockTab) => void;
  readonly playPanelSlot: React.ReactNode;
  readonly knowledgeSlot: React.ReactNode;
  readonly rosterSlot: React.ReactNode;
  readonly toolsSlot?: React.ReactNode;
  readonly readOnly?: boolean;
  readonly canRoll?: boolean;
  readonly rollingSkillKey?: string | null;
  readonly onQuickSkillRoll?: (skillKey: SagaTreeSkillKey) => Promise<boolean>;
  readonly onOpenFullSheet?: () => void;
};

export function PlaytablePlayerDock({
  model,
  activeTab,
  onTabChange,
  playPanelSlot,
  knowledgeSlot,
  rosterSlot,
  toolsSlot,
  readOnly = false,
  canRoll = false,
  rollingSkillKey = null,
  onQuickSkillRoll,
  onOpenFullSheet,
}: PlaytablePlayerDockProps) {
  const { t } = useLocale();
  const [sheetModalOpen, setSheetModalOpen] = React.useState(false);

  const skills: readonly PlayerPanelSkillLine[] = model.skills;
  const inventorySlots = buildInventoryGridSlots(model.inventory);
  const compactStats = [
    { key: 'hp', label: t('sagaSession.playtable.common.hpShort'), value: `${model.hpCurrent}/${model.hpMax}` },
    { key: 'defense', label: t('sagaSession.playtable.dock.defense'), value: String(model.defense) },
    { key: 'drive', label: t('sagaSession.playtable.dock.drive'), value: String(model.drive) },
  ] as const;
  const goldDisplay = '0';

  const characterName = model.characterName || t('editors.character.fallbackName');
  const initials = characterName
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? '')
    .join('') || 'PC';

  return (
    <div
      className="flex h-full min-h-0 min-w-0 flex-col bg-card text-card-foreground"
      data-playtable-player-dock="v1"
    >
      {/* Compact Character Profile Card */}
      <div className="border-b border-border p-3" data-player-character-summary="v1">
        <div className="flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2.5">
            <Avatar className="h-10 w-10 shrink-0 border border-primary/40">
              <AvatarImage src={model.portraitUrl ?? undefined} alt={characterName} />
              <AvatarFallback className="bg-primary/15 text-sm font-semibold text-primary">
                {initials}
              </AvatarFallback>
            </Avatar>
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold text-foreground">{characterName}</p>
              <p className="truncate text-xs text-muted-foreground">
                {model.classLabel || model.raceLabel || t('sagaSession.playtable.dock.adventurerFallback')}
                {model.level ? ` · ${t('sagaSession.playtable.dock.levelShort', { level: model.level })}` : ''}
              </p>
            </div>
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="min-h-11 min-w-11 shrink-0 gap-1.5 text-xs"
            aria-label={t('sagaSession.playtable.dock.openFullSheetAria')}
            aria-haspopup="dialog"
            data-full-character-sheet-trigger="mp-u04"
            aria-expanded={onOpenFullSheet ? undefined : sheetModalOpen}
            onClick={() => {
              if (onOpenFullSheet) {
                onOpenFullSheet();
              } else {
                setSheetModalOpen((prev) => !prev);
              }
            }}
          >
            <IdentificationCard className="h-4 w-4" weight="regular" aria-hidden="true" />
            <span className="sr-only sm:not-sr-only">{t('sagaSession.playtable.dock.fullSheetShort')}</span>
          </Button>
        </div>

        {/* Compact stat pills */}
        {compactStats.length > 0 ? (
          <div className="mt-2.5 grid grid-cols-3 gap-1.5">
            {compactStats.map((stat) => (
              <div
                key={stat.key}
                className="rounded-lg border border-border bg-muted/40 px-2 py-1 text-center"
              >
                <p className="truncate text-[10px] uppercase tracking-wide text-muted-foreground">
                  {stat.label}
                </p>
                <p className="text-xs font-semibold text-foreground">{stat.value}</p>
              </div>
            ))}
          </div>
        ) : null}

        {sheetModalOpen ? (
          <div
            className="mt-2.5 rounded-lg border border-primary/35 bg-primary/10 p-2.5 text-xs"
            data-full-character-sheet-slot="mp-u04"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold text-foreground">
                {t('sagaSession.playtable.dock.fullSheetTitle')}
              </span>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="min-h-11 px-3 text-xs"
                onClick={() => setSheetModalOpen(false)}
              >
                {t('common.actions.close')}
              </Button>
            </div>
            <p className="mt-1 text-muted-foreground">
              {t('sagaSession.playtable.dock.fullSheetHint')}
            </p>
          </div>
        ) : null}
      </div>

      {/* Dock Tabs: Würfel & Feed (play) / Skills / Inventar / Wissen / Roster */}
      <Tabs
        value={activeTab}
        onValueChange={(value) => {
          if (isPlaytablePlayerDockTab(value)) {
            onTabChange(value);
          }
        }}
        className="flex min-h-0 flex-1 flex-col"
        data-player-live-private-tabs="v1"
      >
        <TabsList className="mx-2 mt-2 grid h-auto w-auto grid-cols-3 gap-1 p-1">
          <TabsTrigger
            value="play"
            aria-label={t('sagaSession.playtable.dock.tabDice')}
            title={t('sagaSession.playtable.dock.tabDice')}
            className="min-h-11 min-w-11 flex-1 gap-1 px-1.5 text-xs"
            data-player-live-tab="play"
            data-player-dock-tab="dice-feed"
          >
            <DiceSix className="h-4 w-4 shrink-0" weight="regular" aria-hidden="true" />
            <span className="sr-only">{t('sagaSession.playtable.dock.tabDice')}</span>
          </TabsTrigger>
          <TabsTrigger
            value="skills"
            aria-label={t('sagaSession.playtable.dock.tabSkills')}
            title={t('sagaSession.playtable.dock.tabSkills')}
            className="min-h-11 min-w-11 flex-1 gap-1 px-1.5 text-xs"
            data-player-dock-tab="skills"
          >
            <Sparkle className="h-4 w-4 shrink-0" weight="regular" aria-hidden="true" />
            <span className="sr-only">{t('sagaSession.playtable.dock.tabSkills')}</span>
          </TabsTrigger>
          <TabsTrigger
            value="inventory"
            aria-label={t('sagaSession.playtable.dock.tabInventory')}
            title={t('sagaSession.playtable.dock.tabInventory')}
            className="min-h-11 min-w-11 flex-1 gap-1 px-1.5 text-xs"
            data-player-dock-tab="inventory"
          >
            <Backpack className="h-4 w-4 shrink-0" weight="regular" aria-hidden="true" />
            <span className="sr-only">{t('sagaSession.playtable.dock.tabInventory')}</span>
          </TabsTrigger>
          <TabsTrigger
            value="knowledge"
            aria-label={t('sagaSession.playtable.dock.tabKnowledge')}
            title={t('sagaSession.playtable.dock.tabKnowledge')}
            className="min-h-11 min-w-11 flex-1 gap-1 px-1.5 text-xs"
            data-player-live-tab="knowledge"
          >
            <Shield className="h-4 w-4 shrink-0" weight="regular" aria-hidden="true" />
            <span className="sr-only">{t('sagaSession.playtable.dock.tabKnowledge')}</span>
          </TabsTrigger>
          <TabsTrigger
            value="roster"
            aria-label={t('sagaSession.playtable.dock.tabTable')}
            title={t('sagaSession.playtable.dock.tabTable')}
            className="min-h-11 min-w-11 flex-1 gap-1 px-1.5 text-xs"
            data-player-live-tab="roster"
          >
            <UserCircle className="h-4 w-4 shrink-0" weight="regular" aria-hidden="true" />
            <span className="sr-only">{t('sagaSession.playtable.dock.tabTable')}</span>
          </TabsTrigger>
          {toolsSlot ? (
            <TabsTrigger
              value="tools"
              aria-label={t('common.liveTools.player.tabLabel')}
              title={t('common.liveTools.player.tabLabel')}
              className="min-h-11 min-w-11 flex-1 gap-1 px-1.5 text-xs"
              data-player-live-tab="tools"
              data-player-dock-tab="tools"
            >
              <Wrench className="h-4 w-4 shrink-0" weight="regular" aria-hidden="true" />
              <span className="sr-only">{t('common.liveTools.player.tabLabel')}</span>
            </TabsTrigger>
          ) : null}
        </TabsList>

        <TabsContent value="play" className="mt-0 min-h-0 flex-1 overflow-y-auto">
          {readOnly ? (
            <div className="p-3 text-xs text-muted-foreground">
              {t('sagaSession.playtable.dock.readOnlyDiceNotice')}
            </div>
          ) : (
            playPanelSlot
          )}
        </TabsContent>

        <TabsContent value="skills" className="mt-0 min-h-0 flex-1 overflow-y-auto p-3">
          <div className="mb-2 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-foreground">
              {t('sagaSession.playtable.dock.skillsTitle')}
            </h2>
            <Badge variant="outline" className="text-[10px]">
              {t('sagaSession.playtable.dock.skillsActiveCount', { count: skills.length })}
            </Badge>
          </div>
          {skills.length === 0 ? (
            <p className="rounded-lg border border-dashed border-border bg-muted/30 p-3 text-xs text-muted-foreground">
              {t('sagaSession.playtable.dock.skillsEmpty')}
            </p>
          ) : (
            <div className="grid grid-cols-2 gap-2" data-player-skills-grid="v1">
              {skills.map((skill) =>
                onQuickSkillRoll && !readOnly ? (
                  <button
                    key={skill.key}
                    type="button"
                    disabled={!canRoll || rollingSkillKey === skill.key}
                    aria-busy={rollingSkillKey === skill.key || undefined}
                    data-quick-skill-roll={skill.key}
                    aria-label={t('sagaSession.playtable.dock.rollSkillAria', {
                      label: skill.label,
                      rank: skill.rank,
                    })}
                    onClick={() => {
                      void onQuickSkillRoll(skill.key);
                    }}
                    className="flex min-h-11 flex-col justify-between gap-1.5 rounded-lg border border-border bg-background p-2.5 text-left shadow-xs transition-colors hover:border-accent hover:bg-accent/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    <div className="flex w-full items-start justify-between gap-1">
                      {rollingSkillKey === skill.key ? (
                        <CircleNotch className="h-4 w-4 shrink-0 animate-spin text-primary" weight="regular" aria-hidden="true" />
                      ) : (
                        <Sword className="h-4 w-4 shrink-0 text-primary" weight="regular" aria-hidden="true" />
                      )}
                      <Badge variant="secondary" className="px-1.5 py-0 text-[10px] font-semibold tabular-nums">
                        {t('sagaSession.playtable.dock.skillRank', { rank: skill.rank })}
                      </Badge>
                    </div>
                    <span className="w-full truncate text-xs font-semibold text-foreground">{skill.label}</span>
                  </button>
                ) : (
                  <div
                    key={skill.key}
                    className="flex flex-col justify-between gap-1.5 rounded-lg border border-border bg-background p-2.5 shadow-xs transition-colors hover:border-primary/50"
                  >
                    <div className="flex items-start justify-between gap-1">
                      <Sword className="h-4 w-4 shrink-0 text-primary" weight="regular" aria-hidden="true" />
                      <Badge variant="secondary" className="px-1.5 py-0 text-[10px] font-semibold">
                        {t('sagaSession.playtable.dock.skillRank', { rank: skill.rank })}
                      </Badge>
                    </div>
                    <p className="truncate text-xs font-semibold text-foreground">{skill.label}</p>
                  </div>
                ),
              )}
            </div>
          )}
        </TabsContent>

        <TabsContent value="inventory" className="mt-0 min-h-0 flex-1 overflow-y-auto p-3">
          <div className="mb-2.5 flex items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-foreground">
                {t('sagaSession.playtable.dock.tabInventory')}
              </h2>
              <p className="text-[11px] text-muted-foreground">
                {t('sagaSession.playtable.dock.inventorySummary', {
                  cols: INVENTORY_GRID_COLS,
                  rows: INVENTORY_GRID_ROWS,
                  used: Math.min(model.inventory.length, inventorySlots.length),
                  total: inventorySlots.length,
                })}
                {model.inventory.length > inventorySlots.length
                  ? ` · ${t('sagaSession.playtable.dock.inventoryMore', {
                      count: model.inventory.length - inventorySlots.length,
                    })}`
                  : ''}
              </p>
            </div>
            <div
              className="flex items-center gap-1.5 rounded-lg border border-accent/45 bg-accent/15 px-2.5 py-1 text-xs font-semibold text-foreground"
              data-gold-counter="true"
            >
              <Coins className="h-4 w-4 text-accent" weight="fill" aria-hidden="true" />
              <span>{t('sagaSession.playtable.dock.goldAmount', { amount: goldDisplay })}</span>
            </div>
          </div>

          <div
            role="region"
            className="grid grid-cols-6 gap-1.5"
            data-inventory-grid="6x4"
            aria-label={t('sagaSession.playtable.dock.inventoryGridAria')}
          >
            {inventorySlots.map((slot) => (
              <div
                key={slot.index}
                data-inventory-slot={String(slot.index)}
                title={
                  slot.label
                    ? `${slot.slotKind}: ${slot.label}`
                    : t('sagaSession.playtable.dock.emptySlot')
                }
                className={
                  slot.isEmpty
                    ? 'flex aspect-square items-center justify-center rounded-md border border-dashed border-border bg-muted/30 text-[10px] text-muted-foreground'
                    : 'flex aspect-square flex-col items-center justify-center rounded-md border border-primary/40 bg-primary/10 p-1 text-center text-[10px] font-medium text-foreground'
                }
              >
                {slot.isEmpty ? (
                  <span aria-hidden="true">·</span>
                ) : (
                  <span className="line-clamp-2 leading-tight">{slot.label}</span>
                )}
              </div>
            ))}
          </div>
        </TabsContent>

        <TabsContent value="knowledge" className="mt-0 min-h-0 flex-1 overflow-y-auto p-3">
          {knowledgeSlot}
        </TabsContent>

        <TabsContent value="roster" className="mt-0 min-h-0 flex-1 overflow-y-auto p-3">
          {rosterSlot}
        </TabsContent>

        {toolsSlot ? (
          <TabsContent value="tools" className="mt-0 min-h-0 flex-1 overflow-y-auto p-3">
            {toolsSlot}
          </TabsContent>
        ) : null}
      </Tabs>
    </div>
  );
}
